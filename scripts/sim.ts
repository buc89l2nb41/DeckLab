// CLI: npm run sim -- --runs 10000 --bot greedy --threads 11 [--patch patch.json] [--seed 1] [--out result.json]
import { readFileSync, writeFileSync } from 'node:fs';
import type { BotId } from '../src/engine/bots';
import { buildContent } from '../src/engine/content';
import type { Patch } from '../src/engine/content';
import { summarize } from '../src/sim/sim';
import { defaultThreads, runParallel } from './nodePool';

const args = process.argv.slice(2);
const opt = (name: string, def: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
const runs = Number(opt('runs', '10000'));
const bot = opt('bot', 'greedy') as BotId;
const threads = Number(opt('threads', String(defaultThreads())));
const seed = Number(opt('seed', '1'));
const patchFile = opt('patch', '');
const patch: Patch = patchFile ? JSON.parse(readFileSync(patchFile, 'utf8')) : [];
const out = opt('out', '');

const { agg, wallMs } = await runParallel(patch, bot, seed, runs, threads);
const s = summarize(buildContent(patch), agg);
console.log(`${runs} runs, bot=${bot}, threads=${threads}, seeds ${seed}..${seed + runs - 1}`);
console.log(`time ${(wallMs / 1000).toFixed(2)}s  (${Math.round((runs / wallMs) * 1000)} runs/s)`);
console.log(`win ${(s.winRate * 100).toFixed(2)}%  avg turns ${s.avgTurns.toFixed(2)}  avg floors ${s.avgFloors.toFixed(2)}`);
console.log(`survival ${s.survival.map((v) => (v * 100).toFixed(0)).join(' ')}`);
console.log('top cards (win-rate delta %p / pick rate):');
for (const c of s.cards.filter((c) => c.rarity !== 'starter' && c.inDeck > runs * 0.03).sort((a, b) => b.delta - a.delta).slice(0, 8))
  console.log(`  ${c.id.padEnd(16)} ${c.delta.toFixed(1).padStart(6)}  ${(c.pickRate * 100).toFixed(0).padStart(3)}%  in ${c.inDeck}`);
console.log('enemies (damage per fight / share of deaths):');
for (const e of s.enemies) console.log(`  ${e.id.padEnd(16)} ${e.dmgPerFight.toFixed(1).padStart(6)}  ${(e.killShare * 100).toFixed(1).padStart(5)}%`);
console.log(`flags: card=${s.flagCard?.id} enemy=${s.flagEnemy?.id}`);
if (out) writeFileSync(out, JSON.stringify({ runs, bot, threads, seed, wallMs, summary: s, agg }, null, 2));
