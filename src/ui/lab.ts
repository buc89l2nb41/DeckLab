import type { BotId } from '../engine/bots';
import { buildContent } from '../engine/content';
import type { Patch } from '../engine/content';
import { fieldsToPatch, suggestFields } from '../sim/suggest';
import type { Field } from '../sim/suggest';
import type { Content, CustomSet } from '../engine/types';
import { SimPool } from '../sim/pool';
import { summarize, TURN_BIN_W } from '../sim/sim';
import type { Agg, Summary } from '../sim/sim';
import { barChart, C, histChart, lineChart } from './charts';
import { ExperimentsUI } from './experiments';
import type { BarRow, Series } from './charts';

interface Result {
  patch: Patch;
  agg: Agg;
  sum: Summary;
  wallMs: number;
  done: boolean;
}


const pct = (v: number, d = 1) => `${(v * 100).toFixed(d)}%`;
const num = (v: number) => v.toLocaleString('ko-KR');

export class LabUI {
  pool: SimPool | null = null;
  before: Result | null = null;
  after: Result | null = null;
  running = false;
  bot: BotId = 'greedy';
  runs = 10000;
  seedStart = 1;
  fields: Field[] = [];
  onPatch: ((patch: Patch) => void) | null = null;
  /** every redraw: raw numbers for the map heat view */
  onResults: ((before: Agg | null, after: Agg | null, running: boolean) => void) | null = null;
  onShowHeat: (() => void) | null = null;
  /** content from the editor ({} = built-in) */
  set: CustomSet = {};
  private raf = 0;
  exp: ExperimentsUI;
  tab: 'basic' | 'goal' | 'tiers' | 'map' = 'basic';

  constructor(public root: HTMLElement) {
    root.innerHTML = this.skeleton();
    root.dataset.tab = this.tab;
    this.exp = new ExperimentsUI(root.querySelector('#xroot')!, this);
    this.exp.render();
    root.addEventListener('click', (ev) => {
      const t = (ev.target as HTMLElement).closest('[data-lab]') as HTMLElement | null;
      if (!t) return;
      if (t.dataset.lab === 'run') this.runBaseline();
      if (t.dataset.lab === 'rerun') this.runAfter();
      if (t.dataset.lab === 'reset') this.reset();
      if (t.dataset.lab === 'heat') this.onShowHeat?.();
      if (t.dataset.lab?.startsWith('tab-')) this.setTab(t.dataset.lab.slice(4) as LabUI['tab']);
    });
    root.querySelector<HTMLSelectElement>('#lab-bot')!.addEventListener('change', (ev) => {
      this.bot = (ev.target as HTMLSelectElement).value as BotId;
    });
    root.querySelector<HTMLSelectElement>('#lab-runs')!.addEventListener('change', (ev) => {
      this.runs = Number((ev.target as HTMLSelectElement).value);
      this.updateButton();
    });
    window.addEventListener('resize', () => this.draw());
    this.draw();
  }

  private skeleton() {
    return `<div class="labhead">
        <div><span class="eyebrow">Balance Lab</span><h2>밸런스 실험실</h2><p>같은 규칙 엔진을 봇이 수천 판 돌려 숫자로 봅니다.</p></div>
        <div class="labctl">
          <label>봇 <select id="lab-bot"><option value="greedy">탐욕 봇</option><option value="random">무작위 봇</option></select></label>
          <label class="basic-only">판 수 <select id="lab-runs"><option value="1000">1,000</option><option value="10000" selected>10,000</option><option value="50000">50,000</option></select></label>
          <div class="runrow basic-only"><button class="ghost" data-lab="heat" title="쓰러진 곳을 왼쪽 지도에 다시 표시합니다">지도로 보기</button><button class="primary big" id="lab-run" data-lab="run">▶ 시뮬레이션 10,000판</button></div>
        </div>
      </div>
      <div class="xtabs">
        <button data-lab="tab-basic" class="on">기본 시뮬레이션<small>1만 판 · 전후 비교</small></button>
        <button data-lab="tab-goal">목표 맞추기<small>수치 하나 자동 찾기</small></button>
        <button data-lab="tab-tiers">티어표<small>카드·유물 순위</small></button>
        <button data-lab="tab-map">등장×강도 지도<small>25가지 조합</small></button>
      </div>
      <div class="basicpane">
      <div class="tiles">
        <div class="tile"><span>진행</span><b id="t-prog">—</b><em id="t-prog2">시드 1부터</em></div>
        <div class="tile"><span>승률 (봇)</span><b id="t-win">—</b><em id="t-win2"></em></div>
        <div class="tile"><span>평균 판 길이</span><b id="t-len">—</b><em id="t-len2"></em></div>
        <div class="tile"><span>속도</span><b id="t-speed">—</b><em id="t-speed2"></em></div>
      </div>
      <div class="charts">
        <div class="chart"><h4>층별 생존 곡선 <small id="leg-surv"></small></h4><canvas id="c-surv"></canvas></div>
        <div class="chart"><h4>판 길이 분포 (전투 턴 합계)</h4><canvas id="c-len"></canvas></div>
        <div class="chart tall"><h4>카드: 덱에 있을 때 승률 차이 (%p)</h4><canvas id="c-cards"></canvas></div>
        <div class="chart tall"><h4>일반 적: 전투당 준 피해</h4><canvas id="c-enemies"></canvas></div>
      </div>
      <div class="flags" id="flags"><p class="muted">시뮬레이션을 돌리면 너무 센 카드와 적을 여기에 표시합니다.</p></div>
      </div>
      <div id="xroot"></div>`;
  }

  setTab(t: LabUI['tab']) {
    this.tab = t;
    this.root.dataset.tab = t;
    this.root.querySelectorAll<HTMLElement>('[data-lab^="tab-"]').forEach((b) => b.classList.toggle('on', b.dataset.lab === `tab-${t}`));
    if (t === 'basic') this.draw();
    else this.exp.render();
  }

  ensurePool() {
    if (!this.pool) this.pool = new SimPool();
    return this.pool;
  }

  private updateButton() {
    const b = this.root.querySelector<HTMLButtonElement>('#lab-run')!;
    b.textContent = `▶ 시뮬레이션 ${num(this.runs)}판`;
    b.disabled = this.running;
  }

  /** new content: old results no longer match, so they are cleared */
  setContent(set: CustomSet) {
    this.set = set;
    this.exp?.render();
    this.before = null;
    this.after = null;
    this.fields = [];
    this.draw();
  }

  reset() {
    this.before = null;
    this.after = null;
    this.fields = [];
    this.onPatch?.([]);
    this.draw();
  }

  async runBaseline() {
    if (this.running || this.exp.running) return;
    this.after = null;
    this.before = await this.runWith([], (r) => (this.before = r));
    this.fields = this.makeFields(this.before.sum);
    this.draw();
  }

  async runAfter() {
    if (this.running || this.exp.running || !this.before) return;
    const patch = this.readPatch();
    this.onPatch?.(patch);
    this.after = await this.runWith(patch, (r) => (this.after = r));
    this.draw();
  }

  private runWith(patch: Patch, set: (r: Result) => void): Promise<Result> {
    this.running = true;
    this.updateButton();
    const content = buildContent(patch, this.set);
    const pool = this.ensurePool();
    this.root.classList.add('running');
    this.onResults?.(this.before?.agg ?? null, this.after?.agg ?? null, true); // open the map view right away
    return pool
      .run({ patch, bot: this.bot, seedStart: this.seedStart, runs: this.runs, set: this.set }, (agg, wallMs) => {
        set({ patch, agg, sum: summarize(content, agg), wallMs, done: false });
        this.schedule();
      })
      .then(({ agg, wallMs }) => {
        const r: Result = { patch, agg, sum: summarize(content, agg), wallMs, done: true };
        set(r);
        this.running = false;
        this.root.classList.remove('running');
        this.updateButton();
        this.draw();
        return r;
      });
  }

  private schedule() {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.draw();
    });
  }

  // ---------------------------------------------------------------------------
  // patch editing

  private makeFields(sum: Summary): Field[] {
    return suggestFields(sum, buildContent([], this.set));
  }

  private readPatch(): Patch {
    const values = this.fields.map((f) => f.value);
    this.root.querySelectorAll<HTMLInputElement>('input[data-field]').forEach((inp) => {
      values[Number(inp.dataset.field)] = Number(inp.value);
    });
    return fieldsToPatch(this.fields, values, buildContent([], this.set));
  }

  // ---------------------------------------------------------------------------
  // drawing

  draw() {
    const b = this.before;
    const a = this.after;
    const cur = a ?? b;
    const $ = (id: string) => this.root.querySelector<HTMLElement>(`#${id}`)!;
    if (!cur) {
      $('t-prog').textContent = '—';
      $('t-win').textContent = '—';
      $('t-len').textContent = '—';
      $('t-speed').textContent = '—';
      $('t-win2').textContent = '';
      $('t-len2').textContent = '';
      $('t-speed2').textContent = '';
    } else {
      $('t-prog').textContent = `${num(cur.agg.runs)} / ${num(this.runs)}`;
      $('t-prog2').textContent = `시드 ${this.seedStart}~${this.seedStart + this.runs - 1}${a ? ' · 같은 시드' : ''}`;
      const s = cur.sum;
      if (a && b) {
        $('t-win').innerHTML = `${pct(b.sum.winRate)} <i>→</i> ${pct(s.winRate)}`;
        $('t-len').innerHTML = `${b.sum.avgTurns.toFixed(1)} <i>→</i> ${s.avgTurns.toFixed(1)}`;
      } else {
        $('t-win').textContent = pct(s.winRate);
        $('t-len').textContent = `${s.avgTurns.toFixed(1)}턴`;
      }
      $('t-win2').textContent = `${num(cur.agg.wins)}판 클리어`;
      $('t-len2').textContent = `평균 ${s.avgFloors.toFixed(1)}층 도달`;
      const rps = cur.wallMs > 0 ? (cur.agg.runs / cur.wallMs) * 1000 : 0;
      $('t-speed').textContent = `${num(Math.round(rps))}판/초`;
      $('t-speed2').textContent = `Web Worker ${this.pool?.size ?? 0}개${cur.done ? ` · ${(cur.wallMs / 1000).toFixed(2)}초` : ''}`;
    }
    this.drawCharts();
    this.drawFlags();
    this.onResults?.(b?.agg ?? null, a?.agg ?? null, this.running);
  }

  private drawCharts() {
    const b = this.before;
    const a = this.after;
    const content: Content = buildContent([], this.set);
    const floors = content.params.floors;
    const surv = (r: Result | null) => (r ? [...r.sum.survival, r.sum.winRate] : []);
    const series: Series[] = [];
    if (b) series.push({ values: surv(b), color: a ? C.before : C.after, dash: a ? [5, 4] : undefined, label: '조정 전', fill: !a });
    if (a) series.push({ values: surv(a), color: C.amber, label: '조정 후', fill: true });
    this.root.querySelector('#leg-surv')!.innerHTML = a ? `<span class="lgb">┅ 조정 전</span> <span class="lga">━ 조정 후</span>` : '';
    lineChart(this.root.querySelector('#c-surv')!, series.length ? series : [{ values: [], color: C.after, label: '' }], {
      xLabel: (i) => (i === floors ? '승' : String(i + 1)),
      yMax: 1,
      yFmt: (v) => `${Math.round(v * 100)}%`,
      n: floors + 1,
    });
    const hs: Series[] = [];
    if (b) hs.push({ values: b.agg.turnHist, color: a ? C.before : C.after, label: '전' });
    if (a) hs.push({ values: a.agg.turnHist, color: C.amber, label: '후' });
    histChart(this.root.querySelector('#c-len')!, hs.length ? hs : [{ values: new Array(24).fill(0), color: C.after, label: '' }], { xLabel: (i) => String(i * TURN_BIN_W), every: 3 });

    // cards
    const ref = b?.sum;
    let cardRows: BarRow[] = [];
    if (ref) {
      const bFlag = b!.sum.flagCard?.id;
      const list = ref.cards.filter((c) => c.rarity !== 'starter' && c.inDeck >= ref.runs * 0.03).sort((x, y) => y.delta - x.delta);
      const top = list.slice(0, 11);
      cardRows = top.map((c) => {
        const after = a?.sum.cards.find((x) => x.id === c.id);
        return {
          label: c.name,
          before: a ? c.delta : undefined,
          after: a ? after?.delta ?? 0 : c.delta,
          flagged: c.id === bFlag,
        };
      });
    }
    barChart(this.root.querySelector('#c-cards')!, cardRows, { fmt: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}`, signed: true, maxAbs: 20 });
    // pick-rate annotations live in the flag box; enemies chart
    let enemyRows: BarRow[] = [];
    if (ref) {
      const flagE = b!.sum.flagEnemy?.id;
      enemyRows = ref.enemies
        .filter((e) => e.tier === 'normal')
        .sort((x, y) => y.dmgPerFight - x.dmgPerFight)
        .map((e) => {
          const after = a?.sum.enemies.find((x) => x.id === e.id);
          return { label: e.name, before: a ? e.dmgPerFight : undefined, after: a ? after?.dmgPerFight ?? 0 : e.dmgPerFight, flagged: e.id === flagE };
        });
    }
    barChart(this.root.querySelector('#c-enemies')!, enemyRows, { fmt: (v) => v.toFixed(1), signed: false });
  }

  private drawFlags() {
    const box = this.root.querySelector<HTMLElement>('#flags')!;
    const b = this.before;
    if (!b) {
      box.innerHTML = '<p class="muted">시뮬레이션을 돌리면 너무 센 카드와 적을 여기에 표시합니다.</p>';
      return;
    }
    if (!b.done) {
      box.innerHTML = `<p class="muted">돌리는 중… ${num(b.agg.runs)}판</p>`;
      return;
    }
    const a = this.after;
    const fc = b.sum.flagCard;
    const fe = b.sum.flagEnemy;
    const normals = b.sum.enemies.filter((e) => e.tier === 'normal' && e.fights > 0).map((e) => e.dmgPerFight).sort((x, y) => x - y);
    const med = normals.length ? normals[Math.floor(normals.length / 2)] : 1;
    const ac = a && fc ? a.sum.cards.find((c) => c.id === fc.id) : null;
    const ae = a && fe ? a.sum.enemies.find((e) => e.id === fe.id) : null;
    const lines: string[] = [];
    if (fc)
      lines.push(`<div class="flag"><span class="warn">너무 센 카드</span><b>${fc.name}</b> 덱에 있으면 승률 <b class="w">${fc.delta >= 0 ? '+' : ''}${fc.delta.toFixed(1)}%p</b>${ac ? ` → <b class="a">${ac.delta >= 0 ? '+' : ''}${ac.delta.toFixed(1)}%p</b>` : ''} · 보상에 나오면 ${pct(fc.pickRate, 0)}가 고름${ac ? ` → ${pct(ac.pickRate, 0)}` : ''}</div>`);
    if (fe)
      lines.push(`<div class="flag"><span class="warn">너무 센 적</span><b>${fe.name}</b> 전투당 피해 <b class="w">${fe.dmgPerFight.toFixed(1)}</b>${ae ? ` → <b class="a">${ae.dmgPerFight.toFixed(1)}</b>` : ''} (일반 적 중앙값 ${med.toFixed(1)}의 ${(fe.dmgPerFight / med).toFixed(1)}배) · 사망 원인 ${pct(fe.killShare, 0)}${ae ? ` → ${pct(ae.killShare, 0)}` : ''}</div>`);
    if (a && a.done && fc) {
      const next = a.sum.cards.filter((c) => c.rarity !== 'starter' && c.inDeck >= a.sum.runs * 0.03).sort((x, y) => y.delta - x.delta)[0];
      if (next && next.id !== fc.id) lines.push(`<div class="flag"><span class="next">다음 후보</span><b>${next.name}</b> 조정 후 승률 차이가 가장 큰 카드 (+${next.delta.toFixed(1)}%p)</div>`);
    }
    const fields = this.fields
      .map((f, i) => {
        const cur = a ? (a.patch.find((p) => p.path.join('.') === f.path.join('.'))?.value ?? f.value) : f.suggest;
        return `<label class="field"><span>${f.label}</span><em>${f.value}</em>→<input type="number" min="0" max="99" value="${cur}" data-field="${i}" ${this.running ? 'disabled' : ''}></label>`;
      })
      .join('');
    box.innerHTML = `${lines.join('')}
      <div class="patch"><div class="fields">${fields}</div>
        <div class="patchbtns"><button class="primary" data-lab="rerun" ${this.running ? 'disabled' : ''}>조정 적용 → 같은 시드로 다시 ${num(this.runs)}판</button>${a ? '<button class="ghost" data-lab="reset">처음 값으로</button>' : ''}</div>
      </div>`;
  }
}
