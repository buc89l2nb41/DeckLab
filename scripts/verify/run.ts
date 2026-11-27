// npm run verify
// 1) rules-engine tests  2) Node speed (1 thread, worker_threads)  3) browser speed (Chrome, Web Workers)
// 4) random bot vs greedy bot  5) balance change before/after on the same seeds
// Writes docs/verify/results.json and docs/verify/results.md.
import { spawn, execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import type { BotId } from '../../src/engine/bots';
import { buildContent } from '../../src/engine/content';
import type { Patch } from '../../src/engine/content';
import { simulate, summarize } from '../../src/sim/sim';
import type { Summary } from '../../src/sim/sim';
import { fieldsToPatch, suggestFields } from '../../src/sim/suggest';
import { defaultThreads, runParallel } from '../nodePool';
import { runTests } from './tests';

const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = path.join(ROOT, 'docs', 'verify');
const RUNS = Number(process.env.VERIFY_RUNS ?? 10000);
const skipBrowser = process.argv.includes('--no-browser');
const content = buildContent();
const log = (...a: unknown[]) => console.log(...a);

// ---------------------------------------------------------------------------
log('1) rules-engine tests');
const tests = runTests();
for (const t of tests) if (!t.pass) log(`  FAIL [${t.group}] ${t.name}: ${t.detail}`);
log(`  ${tests.filter((t) => t.pass).length}/${tests.length} passed`);

// ---------------------------------------------------------------------------
log('2) Node speed');
function single(bot: BotId, runs: number) {
  simulate([], bot, 500000, 200); // warm-up
  const times: number[] = [];
  for (let k = 0; k < 3; k++) times.push(simulate([], bot, 1 + k * runs, runs).ms);
  times.sort((a, b) => a - b);
  return { runs, ms: times[1], perSec: (runs / times[1]) * 1000 };
}
const nodeSingle = { greedy: single('greedy', 2000), random: single('random', 5000) };
log(`  single thread: greedy ${nodeSingle.greedy.perSec.toFixed(0)}/s, random ${nodeSingle.random.perSec.toFixed(0)}/s`);
const threads = defaultThreads();
const par = { greedy: await runParallel([], 'greedy', 1, RUNS, threads), random: await runParallel([], 'random', 1, RUNS, threads) };
const nodeMulti = {
  threads,
  greedy: { runs: RUNS, ms: par.greedy.wallMs, perSec: (RUNS / par.greedy.wallMs) * 1000 },
  random: { runs: RUNS, ms: par.random.wallMs, perSec: (RUNS / par.random.wallMs) * 1000 },
};
log(`  ${threads} threads: greedy ${nodeMulti.greedy.perSec.toFixed(0)}/s (${(par.greedy.wallMs / 1000).toFixed(2)}s), random ${nodeMulti.random.perSec.toFixed(0)}/s`);

// ---------------------------------------------------------------------------
log('3) bots');
const sumG = summarize(content, par.greedy.agg);
const sumR = summarize(content, par.random.agg);
const bots = {
  greedy: { winRate: sumG.winRate, avgFloors: sumG.avgFloors, avgTurns: sumG.avgTurns, survival: sumG.survival },
  random: { winRate: sumR.winRate, avgFloors: sumR.avgFloors, avgTurns: sumR.avgTurns, survival: sumR.survival },
};
log(`  greedy win ${(sumG.winRate * 100).toFixed(2)}% floors ${sumG.avgFloors.toFixed(2)} | random win ${(sumR.winRate * 100).toFixed(2)}% floors ${sumR.avgFloors.toFixed(2)}`);

// ---------------------------------------------------------------------------
log('4) balance change (same seeds)');
const fields = suggestFields(sumG);
const patch: Patch = fieldsToPatch(fields, fields.map((f) => f.suggest));
const after = await runParallel(patch, 'greedy', 1, RUNS, threads);
const sumA = summarize(buildContent(patch), after.agg);
function flagView(b: Summary, a: Summary) {
  const fc = b.flagCard!;
  const fe = b.flagEnemy!;
  const ac = a.cards.find((c) => c.id === fc.id)!;
  const ae = a.enemies.find((e) => e.id === fe.id)!;
  const normals = (s: Summary) => {
    const xs = s.enemies.filter((e) => e.tier === 'normal').map((e) => e.dmgPerFight).sort((x, y) => x - y);
    return xs[Math.floor(xs.length / 2)];
  };
  const topAfter = a.cards.filter((c) => c.rarity !== 'starter' && c.inDeck >= a.runs * 0.03).sort((x, y) => y.delta - x.delta)[0];
  return {
    card: { id: fc.id, name: fc.name, deltaBefore: fc.delta, deltaAfter: ac.delta, pickBefore: fc.pickRate, pickAfter: ac.pickRate, inDeckBefore: fc.inDeck, inDeckAfter: ac.inDeck },
    enemy: { id: fe.id, name: fe.name, dmgBefore: fe.dmgPerFight, dmgAfter: ae.dmgPerFight, killShareBefore: fe.killShare, killShareAfter: ae.killShare, medianNormalBefore: normals(b), medianNormalAfter: normals(a) },
    nextTopCard: { id: topAfter.id, name: topAfter.name, delta: topAfter.delta },
  };
}
const change = {
  fields: fields.map((f) => ({ label: f.label, from: f.value, to: f.suggest })),
  patch,
  before: { winRate: sumG.winRate, avgTurns: sumG.avgTurns, avgFloors: sumG.avgFloors, survival: sumG.survival },
  after: { winRate: sumA.winRate, avgTurns: sumA.avgTurns, avgFloors: sumA.avgFloors, survival: sumA.survival },
  ...flagView(sumG, sumA),
};
log(`  ${change.card.name}: ${change.card.deltaBefore.toFixed(1)} -> ${change.card.deltaAfter.toFixed(1)} %p; ${change.enemy.name}: ${change.enemy.dmgBefore.toFixed(2)} -> ${change.enemy.dmgAfter.toFixed(2)}`);
log(`  win ${(sumG.winRate * 100).toFixed(2)}% -> ${(sumA.winRate * 100).toFixed(2)}%, turns ${sumG.avgTurns.toFixed(2)} -> ${sumA.avgTurns.toFixed(2)}`);

// ---------------------------------------------------------------------------
type BrowserBench = { runs: number; wallMs: number; workers: number; winRate: number; avgTurns: number; hw: number; ua: string };
let browser: null | { chrome: string; headless: boolean; one: BrowserBench; many: BrowserBench; randomMany: BrowserBench } = null;
if (!skipBrowser) {
  log('5) browser speed (vite build + preview + Chrome)');
  execSync('npx vite build --logLevel error', { cwd: ROOT, stdio: 'inherit' });
  const port = 4191;
  const server = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort'], { cwd: ROOT, shell: true, stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 2500));
  try {
    const b = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await b.newPage();
    await page.goto(`http://localhost:${port}/?seed=1&view=lab`);
    await page.waitForFunction('window.__dl !== undefined');
    const bench = (runs: number, bot: BotId, workers: number) =>
      page.evaluate(([r, bt, w]) => (window as unknown as { __dl: { bench: (a: number, b: string, c: number) => Promise<BrowserBench> } }).__dl.bench(r as number, bt as string, w as number), [runs, bot, workers] as const);
    const one = await bench(2000, 'greedy', 1);
    const many = await bench(RUNS, 'greedy', Math.max(1, (await page.evaluate('navigator.hardwareConcurrency')) as number - 1));
    const randomMany = await bench(RUNS, 'random', many.workers);
    browser = { chrome: b.version(), headless: true, one, many, randomMany };
    await b.close();
    log(`  1 worker greedy ${((one.runs / one.wallMs) * 1000).toFixed(0)}/s; ${many.workers} workers greedy ${((many.runs / many.wallMs) * 1000).toFixed(0)}/s (${(many.wallMs / 1000).toFixed(2)}s), random ${((randomMany.runs / randomMany.wallMs) * 1000).toFixed(0)}/s`);
    log(`  browser win rate ${(many.winRate * 100).toFixed(2)}% vs Node ${(sumG.winRate * 100).toFixed(2)}%`);
  } finally {
    if (server.pid) {
      if (process.platform === 'win32') execSync(`taskkill /F /T /PID ${server.pid}`, { stdio: 'ignore' });
      else server.kill();
    }
  }
}

// ---------------------------------------------------------------------------
const cpu = os.cpus();
const env = {
  date: new Date().toLocaleDateString('sv-SE'), // local date, YYYY-MM-DD
  cpu: cpu[0].model.trim(),
  threads: cpu.length,
  ramGB: Math.round(os.totalmem() / 1024 ** 3),
  os: `${os.type()} ${os.release()}`,
  node: process.version,
  chrome: browser?.chrome ?? null,
};
const results = { env, runs: RUNS, tests, nodeSingle, nodeMulti, bots, change, browser };
mkdirSync(OUT, { recursive: true });
writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));

const p = (v: number, d = 1) => `${(v * 100).toFixed(d)}%`;
const n0 = (v: number) => Math.round(v).toLocaleString('en-US');
const md: string[] = [];
md.push('# 검증 결과', '');
md.push(`측정: ${env.date}, ${env.cpu} (${env.threads} 스레드), RAM ${env.ramGB}GB, ${env.os}, Node ${env.node}${env.chrome ? `, Chrome ${env.chrome} (headless)` : ''}`, '');
md.push(`## 1. 규칙 엔진 테스트: ${tests.filter((t) => t.pass).length}/${tests.length} 통과`, '');
md.push('| 묶음 | 테스트 | 결과 |', '|---|---|---|');
for (const t of tests) md.push(`| ${t.group} | ${t.name} | ${t.pass ? '통과' : `**실패** ${t.detail}`} |`);
md.push('', '## 2. 시뮬레이션 속도 (초당 판 수)', '');
md.push('| 환경 | 탐욕 봇 | 무작위 봇 |', '|---|---|---|');
md.push(`| Node, 단일 스레드 | ${n0(nodeSingle.greedy.perSec)} | ${n0(nodeSingle.random.perSec)} |`);
md.push(`| Node, worker_threads ${threads}개 (${n0(RUNS)}판) | ${n0(nodeMulti.greedy.perSec)} (${(nodeMulti.greedy.ms / 1000).toFixed(2)}초) | ${n0(nodeMulti.random.perSec)} |`);
if (browser) {
  md.push(`| Chrome, Web Worker 1개 | ${n0((browser.one.runs / browser.one.wallMs) * 1000)} | – |`);
  md.push(`| Chrome, Web Worker ${browser.many.workers}개 (${n0(RUNS)}판) | ${n0((browser.many.runs / browser.many.wallMs) * 1000)} (${(browser.many.wallMs / 1000).toFixed(2)}초) | ${n0((browser.randomMany.runs / browser.randomMany.wallMs) * 1000)} |`);
  md.push('', `같은 시드 1~${n0(RUNS)}에서 브라우저 승률 ${p(browser.many.winRate, 2)}, Node 승률 ${p(sumG.winRate, 2)}입니다(같은 엔진 코드).`);
}
md.push('', `## 3. 봇 비교 (시드 1~${n0(RUNS)})`, '');
md.push('| 봇 | 승률 | 평균 도달 층 (13층 중) | 평균 전투 턴 |', '|---|---|---|---|');
md.push(`| 무작위 봇 | ${p(bots.random.winRate, 2)} | ${bots.random.avgFloors.toFixed(2)} | ${bots.random.avgTurns.toFixed(1)} |`);
md.push(`| 탐욕 봇 | ${p(bots.greedy.winRate, 2)} | ${bots.greedy.avgFloors.toFixed(2)} | ${bots.greedy.avgTurns.toFixed(1)} |`);
md.push('', '층별 생존(그 층에 들어간 판의 비율):', '');
md.push(`| 층 | ${sumG.survival.map((_, i) => i + 1).join(' | ')} | 클리어 |`, `|---|${sumG.survival.map(() => '---').join('|')}|---|`);
md.push(`| 무작위 | ${bots.random.survival.map((v) => p(v, 0)).join(' | ')} | ${p(bots.random.winRate, 1)} |`);
md.push(`| 탐욕 | ${bots.greedy.survival.map((v) => p(v, 0)).join(' | ')} | ${p(bots.greedy.winRate, 1)} |`);
md.push('', `## 4. 조정 전후 (탐욕 봇, 같은 시드 1~${n0(RUNS)})`, '');
md.push('바꾼 수치(시뮬레이터 제안값 그대로):', '');
for (const f of change.fields) md.push(`- ${f.label}: ${f.from} → ${f.to}`);
md.push('', '| 지표 | 조정 전 | 조정 후 |', '|---|---|---|');
md.push(`| 승률 | ${p(change.before.winRate, 2)} | ${p(change.after.winRate, 2)} |`);
md.push(`| 평균 판 길이 (전투 턴 합) | ${change.before.avgTurns.toFixed(2)} | ${change.after.avgTurns.toFixed(2)} |`);
md.push(`| 평균 도달 층 | ${change.before.avgFloors.toFixed(2)} | ${change.after.avgFloors.toFixed(2)} |`);
md.push(`| ${change.card.name}: 덱에 있을 때 승률 차이 | ${change.card.deltaBefore >= 0 ? '+' : ''}${change.card.deltaBefore.toFixed(1)}%p | ${change.card.deltaAfter >= 0 ? '+' : ''}${change.card.deltaAfter.toFixed(1)}%p |`);
md.push(`| ${change.card.name}: 보상에서 선택률 | ${p(change.card.pickBefore, 0)} | ${p(change.card.pickAfter, 0)} |`);
md.push(`| ${change.enemy.name}: 전투당 피해 | ${change.enemy.dmgBefore.toFixed(2)} | ${change.enemy.dmgAfter.toFixed(2)} |`);
md.push(`| ${change.enemy.name}: 사망 원인 비율 | ${p(change.enemy.killShareBefore)} | ${p(change.enemy.killShareAfter)} |`);
md.push(`| 일반 적 전투당 피해 중앙값 | ${change.enemy.medianNormalBefore.toFixed(2)} | ${change.enemy.medianNormalAfter.toFixed(2)} |`);
md.push('', `조정 후 승률 차이가 가장 큰 카드: ${change.nextTopCard.name} (+${change.nextTopCard.delta.toFixed(1)}%p)`);
writeFileSync(path.join(OUT, 'results.md'), md.join('\n') + '\n');
log(`wrote ${path.relative(ROOT, path.join(OUT, 'results.md'))}`);
if (tests.some((t) => !t.pass)) process.exit(1);
