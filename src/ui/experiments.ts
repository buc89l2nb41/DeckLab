// Goal-driven experiments in the balance lab:
//  - goal: find the value of one number that hits a target (bisection, a few thousand runs per try)
//  - tiers: give every run one extra card (or relic) and rank them by the change in win rate
//  - map: how often a card appears × how strong it is, as a 5×5 heat map
// Every try uses the same seeds (1..N), so differences come from the change, not from luck of the draw.

import type { BotId } from '../engine/bots';
import { buildContent } from '../engine/content';
import type { Patch } from '../engine/content';
import type { Content, CustomSet, Effect, PlayerDef } from '../engine/types';
import type { SimPool } from '../sim/pool';
import { summarize } from '../sim/sim';
import type { Agg, Summary } from '../sim/sim';
import { ciDiff, ciProp } from '../sim/stats';
import { icon } from './art';
import { C } from './charts';
import { INK, notebook } from './theme';
import { RARITY_NAME } from './text';

export interface LabHost {
  ensurePool(): SimPool;
  bot: BotId;
  set: CustomSet;
  onPatch: ((patch: Patch) => void) | null;
  running: boolean;
}

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const pp = (v: number, d = 1) => `${v >= 0 ? '+' : ''}${v.toFixed(d)}%p`;
const pc = (v: number, d = 1) => `${(v * 100).toFixed(d)}%`;

// ---------------------------------------------------------------------------
// knobs: numbers an experiment may change

interface Knob {
  id: string;
  group: string;
  label: string;
  value: number;
  min: number;
  max: number;
  /** patch (cards/enemies) and/or a changed set (player) for a value */
  make(v: number, set: CustomSet): { patch: Patch; set: CustomSet };
}

function knobs(content: Content, set: CustomSet): Knob[] {
  const out: Knob[] = [];
  const player = set.player;
  const pHp = content.params.startHp;
  const withPlayer = (s: CustomSet, change: Partial<PlayerDef>): CustomSet => {
    const base: PlayerDef = player ?? {
      name: content.params.playerName, hp: content.params.startHp, energy: content.params.energy, handSize: content.params.handSize, gold: content.params.startGold,
      relic: content.params.startRelic, restHealPct: content.params.restHealPct, hue: content.params.playerHue,
      deck: Object.entries(content.params.starterDeck.reduce<Record<string, number>>((m, id) => ((m[id] = (m[id] ?? 0) + 1), m), {})).map(([id, n]) => ({ id, n })),
    };
    return { ...s, player: { ...base, ...change } };
  };
  out.push({ id: 'p.hp', group: '플레이어', label: '최대 HP', value: pHp, min: Math.max(10, Math.round(pHp * 0.4)), max: Math.round(pHp * 1.8), make: (v, s) => ({ patch: [], set: withPlayer(s, { hp: Math.round(v) }) }) });
  out.push({ id: 'p.gold', group: '플레이어', label: '시작 골드', value: content.params.startGold, min: 0, max: 400, make: (v, s) => ({ patch: [], set: withPlayer(s, { gold: Math.round(v) }) }) });
  out.push({ id: 'p.heal', group: '플레이어', label: '휴식 회복 %', value: content.params.restHealPct, min: 0, max: 80, make: (v, s) => ({ patch: [], set: withPlayer(s, { restHealPct: Math.round(v) }) }) });
  for (const id of content.enemyIds) {
    const e = content.enemies[id];
    const spread = e.hp[1] - e.hp[0];
    out.push({
      id: `e.${id}.hp`, group: `적: ${e.name}`, label: `${e.name} HP (최대)`, value: e.hp[1], min: Math.max(2, Math.round(e.hp[1] * 0.4)), max: Math.round(e.hp[1] * 2),
      make: (v, s) => ({ patch: [{ path: ['enemies', id, 'hp', 0], value: Math.max(1, Math.round(v) - spread) }, { path: ['enemies', id, 'hp', 1], value: Math.round(v) }], set: s }),
    });
    for (const [mid, mv] of Object.entries(e.moves)) {
      mv.fx.forEach((fx, i) => {
        if (fx.k !== 'atk' && fx.k !== 'block' && fx.k !== 'heal') return;
        const word = fx.k === 'atk' ? '공격' : fx.k === 'block' ? '방어' : '회복';
        out.push({ id: `e.${id}.${mid}.${i}`, group: `적: ${e.name}`, label: `${e.name}: ${mv.name} ${word}`, value: fx.n, min: 0, max: Math.max(4, fx.n * 2 + 4), make: (v, s) => ({ patch: [{ path: ['enemies', id, 'moves', mid, 'fx', i, 'n'], value: Math.round(v) }], set: s }) });
      });
    }
  }
  for (const id of content.cardIds) {
    const c = content.cards[id];
    if (c.type === 'junk') continue;
    c.fx.forEach((fx, i) => {
      const key = 'n' in fx ? 'n' : 'per' in fx ? 'per' : null;
      if (!key) return;
      const v = (fx as unknown as Record<string, number>)[key];
      const upV = (c.up?.fx?.[i] as unknown as Record<string, number> | undefined)?.[key];
      out.push({
        id: `c.${id}.${i}`, group: `카드: ${c.name}`, label: `${c.name}: ${fxWord(fx)}`, value: v, min: 0, max: Math.max(4, v * 3),
        make: (nv, s) => {
          const patch: Patch = [{ path: ['cards', id, 'fx', i, key], value: Math.round(nv) }];
          if (upV !== undefined) patch.push({ path: ['cards', id, 'up', 'fx', i, key], value: Math.max(0, Math.round(nv) + (upV - v)) });
          return { patch, set: s };
        },
      });
    });
    out.push({ id: `c.${id}.cost`, group: `카드: ${c.name}`, label: `${c.name}: 비용`, value: c.cost, min: 0, max: 5, make: (v, s) => ({ patch: [{ path: ['cards', id, 'cost'], value: Math.round(v) }], set: s }) });
  }
  return out;
}

function fxWord(fx: Effect) {
  const map: Record<string, string> = { dmg: '피해', block: '방어막', draw: '뽑기', energy: '에너지', apply: '상태', self: '자기 상태', heal: '회복', loseHp: 'HP 잃기', dmgPer: '추가 피해', dmgBlock: '방어막 비율', double: '두 배' };
  return map[fx.k] ?? fx.k;
}

// ---------------------------------------------------------------------------

type Metric = 'win' | 'enemyKill' | 'cardDelta';

interface Probe {
  x: number;
  y: number;
  ci: number;
  runs: number;
  done: boolean;
}

interface TierItem {
  id: string;
  name: string;
  kind: 'card' | 'relic';
  iconName: string;
  delta: number;
  ci: number;
  win: number;
}

export class ExperimentsUI {
  running = false;
  stopFlag = false;
  // goal seek
  metric: Metric = 'win';
  metricTarget = 'boss';
  target = 35;
  knobId = 'e.crucible.hp';
  lo = 0;
  hi = 0;
  perTry = 2000;
  probes: Probe[] = [];
  best: Probe | null = null;
  goalNote = '';
  // tiers
  tierKind: 'card' | 'relic' = 'card';
  tierRuns = 1000;
  tierBase: { win: number; n: number } | null = null;
  tierItems: TierItem[] = [];
  tierTotal = 0;
  // map
  mapCard = 'concentrate';
  mapRuns = 1000;
  mapMetric: 'win' | 'delta' | 'deck' = 'win';
  mapCells: (Summary | null)[] = [];
  mapRunning = -1;
  static W = [0.25, 0.5, 1, 2, 4];
  static S = [0.6, 0.8, 1, 1.25, 1.5];

  constructor(public root: HTMLElement, private host: LabHost) {
    root.addEventListener('click', (ev) => {
      const t = (ev.target as HTMLElement).closest('[data-x]') as HTMLElement | null;
      if (!t) return;
      const a = t.dataset.x!;
      if (a === 'goal-run') void this.runGoal();
      if (a === 'tier-run') void this.runTiers();
      if (a === 'map-run') void this.runMap();
      if (a === 'stop') this.stop();
      if (a === 'goal-apply') this.applyBest();
      if (a.startsWith('mm-')) {
        this.mapMetric = a.slice(3) as ExperimentsUI['mapMetric'];
        this.render();
      }
    });
    root.addEventListener('change', (ev) => this.onChange(ev.target as HTMLInputElement | HTMLSelectElement));
    window.addEventListener('resize', () => this.drawCanvases());
  }

  private content() {
    return buildContent([], this.host.set);
  }

  private onChange(t: HTMLInputElement | HTMLSelectElement) {
    const k = t.dataset.k;
    if (!k) return;
    if (k === 'metric') {
      this.metric = t.value as Metric;
      this.metricTarget = this.metric === 'enemyKill' ? 'crucible' : this.metric === 'cardDelta' ? 'concentrate' : 'boss';
      this.target = this.metric === 'win' ? 35 : this.metric === 'enemyKill' ? 15 : 4;
    } else if (k === 'metricTarget') this.metricTarget = t.value;
    else if (k === 'target') this.target = Number(t.value);
    else if (k === 'knob') {
      this.knobId = t.value;
      this.lo = 0;
      this.hi = 0;
    } else if (k === 'lo') this.lo = Number(t.value);
    else if (k === 'hi') this.hi = Number(t.value);
    else if (k === 'perTry') this.perTry = Number(t.value);
    else if (k === 'tierKind') this.tierKind = t.value as 'card' | 'relic';
    else if (k === 'tierRuns') this.tierRuns = Number(t.value);
    else if (k === 'mapCard') this.mapCard = t.value;
    else if (k === 'mapRuns') this.mapRuns = Number(t.value);
    this.render();
  }

  stop() {
    this.stopFlag = true;
    this.host.ensurePool().cancel();
  }

  /** runs one batch on seeds 1..runs and reports progress */
  private async batch(patch: Patch, set: CustomSet, runs: number, onUpdate?: (agg: Agg) => void) {
    const pool = this.host.ensurePool();
    const r = await pool.run({ patch, bot: this.host.bot, seedStart: 1, runs, set }, (agg) => onUpdate?.(agg));
    return r.agg;
  }

  // ---------------------------------------------------------------------------
  // 1) goal seek

  private measure(sum: Summary, agg: Agg): { y: number; ci: number } {
    if (this.metric === 'win') return { y: sum.winRate * 100, ci: ciProp(sum.winRate, agg.runs) * 100 };
    if (this.metric === 'enemyKill') {
      const e = sum.enemies.find((x) => x.id === this.metricTarget);
      const p = e ? e.kills / Math.max(1, agg.runs) : 0;
      return { y: p * 100, ci: ciProp(p, agg.runs) * 100 };
    }
    const c = sum.cards.find((x) => x.id === this.metricTarget);
    if (!c || !c.inDeck || c.inDeck === agg.runs) return { y: 0, ci: 100 };
    return { y: c.delta, ci: ciDiff(c.winWith, c.inDeck, c.winWithout, agg.runs - c.inDeck) * 100 };
  }

  async runGoal() {
    if (this.running || this.host.running) return;
    const content = this.content();
    const knob = knobs(content, this.host.set).find((k) => k.id === this.knobId);
    if (!knob) return;
    let lo = this.lo || knob.min;
    let hi = this.hi || knob.max;
    if (lo > hi) [lo, hi] = [hi, lo];
    this.running = true;
    this.stopFlag = false;
    this.probes = [];
    this.best = null;
    this.goalNote = '';
    this.render();
    const evalAt = async (x: number) => {
      const p: Probe = { x, y: 0, ci: 0, runs: 0, done: false };
      this.probes.push(p);
      const { patch, set } = knob.make(x, this.host.set);
      const c = buildContent(patch, set);
      const agg = await this.batch(patch, set, this.perTry, (a) => {
        const m = this.measure(summarize(c, a), a);
        p.y = m.y;
        p.ci = m.ci;
        p.runs = a.runs;
        this.drawGoal();
      });
      const m = this.measure(summarize(c, agg), agg);
      Object.assign(p, { y: m.y, ci: m.ci, runs: agg.runs, done: true });
      this.render();
      return p;
    };
    try {
      const pl = await evalAt(lo);
      if (this.stopFlag) throw new Error('stop');
      const ph = await evalAt(hi);
      if (this.stopFlag) throw new Error('stop');
      const inc = ph.y >= pl.y;
      const t = this.target;
      const outside = inc ? t < pl.y || t > ph.y : t > pl.y || t < ph.y;
      if (outside) {
        this.goalNote = `이 범위(${lo}~${hi})에서는 목표 ${t}에 닿지 않습니다. 범위를 넓혀 다시 돌려 보세요.`;
      } else {
        let a = lo;
        let b = hi;
        let guard = 0;
        while (b - a > 1 && guard++ < 9 && !this.stopFlag) {
          const mid = Math.round((a + b) / 2);
          const pm = await evalAt(mid);
          if ((pm.y < t) === inc) a = mid;
          else b = mid;
        }
      }
      const done = this.probes.filter((p) => p.done);
      this.best = done.reduce((x, y) => (Math.abs(y.y - this.target) < Math.abs(x.y - this.target) ? y : x));
    } catch {
      this.goalNote = '멈췄습니다.';
    }
    this.running = false;
    this.render();
  }

  private applyBest() {
    if (!this.best) return;
    const knob = knobs(this.content(), this.host.set).find((k) => k.id === this.knobId);
    if (!knob) return;
    const { patch } = knob.make(this.best.x, this.host.set);
    if (patch.length) this.host.onPatch?.(patch);
    this.goalNote = patch.length ? `${knob.label} = ${this.best.x}을 게임의 다음 새 판에 적용했습니다.` : `플레이어 수치는 "편집·공유 > 플레이어"에서 ${this.best.x}(으)로 바꿉니다.`;
    this.render();
  }

  // ---------------------------------------------------------------------------
  // 2) tier list

  async runTiers() {
    if (this.running || this.host.running) return;
    const content = this.content();
    this.running = true;
    this.stopFlag = false;
    this.tierItems = [];
    this.tierBase = null;
    const base = this.host.set;
    const baseAgg = await this.batch([], base, this.tierRuns, () => {});
    const baseSum = summarize(content, baseAgg);
    this.tierBase = { win: baseSum.winRate, n: baseAgg.runs };
    const player: PlayerDef = base.player ?? {
      name: content.params.playerName, hp: content.params.startHp, energy: content.params.energy, handSize: content.params.handSize, gold: content.params.startGold,
      relic: content.params.startRelic, restHealPct: content.params.restHealPct, hue: content.params.playerHue,
      deck: Object.entries(content.params.starterDeck.reduce<Record<string, number>>((m, id) => ((m[id] = (m[id] ?? 0) + 1), m), {})).map(([id, n]) => ({ id, n })),
    };
    const list =
      this.tierKind === 'card'
        ? content.cardIds.filter((id) => ['common', 'uncommon', 'rare'].includes(content.cards[id].rarity)).map((id) => ({ id, name: content.cards[id].name, iconName: content.cards[id].icon }))
        : Object.values(content.relics).filter((r) => r.id !== player.relic).map((r) => ({ id: r.id, name: r.name, iconName: r.icon }));
    this.tierTotal = list.length;
    this.render();
    for (const it of list) {
      if (this.stopFlag) break;
      const set: CustomSet =
        this.tierKind === 'card'
          ? { ...base, player: { ...player, deck: [...player.deck.filter((d) => d.id !== it.id), { id: it.id, n: (player.deck.find((d) => d.id === it.id)?.n ?? 0) + 1 }] } }
          : { ...base, player: { ...player, extraRelics: [it.id] } };
      const agg = await this.batch([], set, this.tierRuns);
      const win = agg.wins / Math.max(1, agg.runs);
      this.tierItems.push({ ...it, kind: this.tierKind, win, delta: (win - this.tierBase.win) * 100, ci: ciDiff(win, agg.runs, this.tierBase.win, this.tierBase.n) * 100 });
      this.render();
    }
    this.running = false;
    this.render();
  }

  // ---------------------------------------------------------------------------
  // 3) appearance × strength map

  private mapPatch(content: Content, wi: number, si: number): Patch {
    const id = this.mapCard;
    const c = content.cards[id];
    const w = ExperimentsUI.W[wi];
    const s = ExperimentsUI.S[si];
    const patch: Patch = [{ path: ['cards', id, 'weight'], value: w }];
    const scale = (list: Effect[] | undefined, root: (string | number)[]) =>
      list?.forEach((fx, i) => {
        for (const key of ['n', 'per'] as const) {
          const v = (fx as unknown as Record<string, number>)[key];
          if (typeof v === 'number' && fx.k !== 'loseHp') patch.push({ path: [...root, i, key], value: Math.max(1, Math.round(v * s)) });
        }
      });
    scale(c.fx, ['cards', id, 'fx']);
    scale(c.up?.fx, ['cards', id, 'up', 'fx']);
    return patch;
  }

  async runMap() {
    if (this.running || this.host.running) return;
    const content = this.content();
    this.running = true;
    this.stopFlag = false;
    this.mapCells = new Array(25).fill(null);
    this.render();
    const order: [number, number][] = [];
    for (let si = 4; si >= 0; si--) for (let wi = 0; wi < 5; wi++) order.push([wi, si]);
    for (const [wi, si] of order) {
      if (this.stopFlag) break;
      this.mapRunning = si * 5 + wi;
      this.drawMap();
      const patch = this.mapPatch(content, wi, si);
      const c = buildContent(patch, this.host.set);
      const agg = await this.batch(patch, this.host.set, this.mapRuns);
      this.mapCells[si * 5 + wi] = summarize(c, agg);
      this.render();
    }
    this.mapRunning = -1;
    this.running = false;
    this.render();
  }

  // ---------------------------------------------------------------------------
  // rendering

  render() {
    const content = this.content();
    const goal = this.goalView(content);
    const tiers = this.tierView(content);
    const map = this.mapView(content);
    this.root.innerHTML = `${goal}${tiers}${map}`;
    this.drawCanvases();
  }

  /** each pane is rendered, CSS shows the active one */
  private goalView(content: Content) {
    const ks = knobs(content, this.host.set);
    const knob = ks.find((k) => k.id === this.knobId) ?? ks[0];
    if (knob && knob.id !== this.knobId) this.knobId = knob.id;
    const groups = new Map<string, Knob[]>();
    for (const k of ks) groups.set(k.group, [...(groups.get(k.group) ?? []), k]);
    const knobSel = [...groups].map(([g, list]) => `<optgroup label="${esc(g)}">${list.map((k) => `<option value="${k.id}" ${k.id === this.knobId ? 'selected' : ''}>${esc(k.label)} (지금 ${k.value})</option>`).join('')}</optgroup>`).join('');
    const enemySel = content.enemyIds.map((id) => `<option value="${id}" ${id === this.metricTarget ? 'selected' : ''}>${esc(content.enemies[id].name)}</option>`).join('');
    const cardSel = content.cardIds.filter((id) => ['common', 'uncommon', 'rare'].includes(content.cards[id].rarity)).map((id) => `<option value="${id}" ${id === this.metricTarget ? 'selected' : ''}>${esc(content.cards[id].name)}</option>`).join('');
    const unit = this.metric === 'cardDelta' ? '%p' : '%';
    const metricName = this.metric === 'win' ? '전체 승률' : this.metric === 'enemyKill' ? `${content.enemies[this.metricTarget]?.name ?? ''}에게 쓰러진 판` : `${content.cards[this.metricTarget]?.name ?? ''}이 덱에 있을 때 승률 차이`;
    const result = this.best
      ? `<div class="xresult"><span class="xbadge">추천</span><b>${esc(knob?.label)} = ${this.best.x}</b> → ${metricName} <b>${this.best.y.toFixed(1)}${unit}</b> <span class="muted">±${this.best.ci.toFixed(1)} (95%, ${this.best.runs.toLocaleString()}판)</span>
          <span class="sp"></span><button class="primary" data-x="goal-apply">이 값 적용</button></div>`
      : '';
    return `<div class="xpane" data-pane="goal">
      <p class="xlead">목표 숫자를 정하고 바꿀 수치 하나를 고르면, 범위를 반씩 좁혀 가며 목표에 가장 가까운 값을 찾습니다. 매번 같은 시드로 돌립니다.</p>
      <div class="xform">
        <label>목표 <select data-k="metric">${(['win', 'enemyKill', 'cardDelta'] as const).map((m) => `<option value="${m}" ${m === this.metric ? 'selected' : ''}>${{ win: '전체 승률 (%)', enemyKill: '특정 적에게 쓰러진 판 (%)', cardDelta: '카드가 덱에 있을 때 승률 차이 (%p)' }[m]}</option>`).join('')}</select></label>
        ${this.metric === 'enemyKill' ? `<label>적 <select data-k="metricTarget">${enemySel}</select></label>` : this.metric === 'cardDelta' ? `<label>카드 <select data-k="metricTarget">${cardSel}</select></label>` : ''}
        <label>목표값 <input type="number" data-k="target" value="${this.target}" step="0.5" style="width:80px"> ${unit}</label>
        <label class="wide">바꿀 수치 <select data-k="knob">${knobSel}</select></label>
        <label>범위 <span class="inline"><input type="number" data-k="lo" value="${this.lo || knob?.min || 0}" style="width:70px"> ~ <input type="number" data-k="hi" value="${this.hi || knob?.max || 0}" style="width:70px"></span></label>
        <label>한 번에 <select data-k="perTry">${[1000, 2000, 5000].map((n) => `<option value="${n}" ${n === this.perTry ? 'selected' : ''}>${n.toLocaleString()}판</option>`).join('')}</select></label>
        <div class="xbtns">${this.running ? '<button class="ghost danger" data-x="stop">멈추기</button>' : '<button class="primary big" data-x="goal-run">▶ 목표 맞추기</button>'}</div>
      </div>
      <div class="xchart"><canvas id="x-goal"></canvas></div>
      ${result}${this.goalNote ? `<p class="xnote">${esc(this.goalNote)}</p>` : ''}
      <div class="xprobes">${this.probes.map((p, i) => `<span class="${p === this.best ? 'best' : ''}"><b>${i + 1}</b> ${p.x} → ${p.y.toFixed(1)}${unit} <i>±${p.ci.toFixed(1)}</i></span>`).join('')}</div>
    </div>`;
  }

  private tierView(content: Content) {
    const tiers: [string, (d: number) => boolean][] = [
      ['S', (d) => d >= 5],
      ['A', (d) => d >= 2.5 && d < 5],
      ['B', (d) => d >= 1 && d < 2.5],
      ['C', (d) => d > -1 && d < 1],
      ['D', (d) => d <= -1],
    ];
    const items = this.tierItems.slice().sort((a, b) => b.delta - a.delta);
    const rows = tiers
      .map(([t, test]) => {
        const chips = items
          .filter((it) => test(it.delta))
          .map((it) => {
            const unsure = Math.abs(it.delta) < it.ci;
            const r = it.kind === 'card' ? content.cards[it.id]?.rarity : '';
            return `<div class="tchip ${unsure ? 'unsure' : ''} ${r ? `r-${r}` : ''}" title="${esc(it.name)}: 승률 ${pc(it.win)} (${pp(it.delta)} ±${it.ci.toFixed(1)})${unsure ? ' — 오차 범위 안이라 우연일 수 있음' : ''}">
              <span class="ti">${icon(it.iconName, it.kind === 'card' ? '#6bc8ff' : '#f2b84b')}</span><b>${esc(it.name)}</b><em>${pp(it.delta)}</em>${r ? `<small>${RARITY_NAME[r as 'common']}</small>` : ''}</div>`;
          })
          .join('');
        return `<div class="trow t-${t}"><div class="tlabel">${t}</div><div class="tchips">${chips || '<span class="muted">—</span>'}</div></div>`;
      })
      .join('');
    const prog = this.running && this.tierTotal ? `<div class="xprog"><i style="width:${(this.tierItems.length / this.tierTotal) * 100}%"></i><span>${this.tierItems.length} / ${this.tierTotal}</span></div>` : '';
    return `<div class="xpane" data-pane="tiers">
      <p class="xlead">모든 판을 그 ${this.tierKind === 'card' ? '카드 1장을 시작 덱에 더 넣은' : '유물을 처음부터 가진'} 채로 돌려, 아무것도 더하지 않은 판보다 승률이 얼마나 오르는지로 줄을 세웁니다. 흐린 칸은 차이가 오차 범위 안이라 우연일 수 있는 것입니다.</p>
      <div class="xform">
        <label>대상 <select data-k="tierKind"><option value="card" ${this.tierKind === 'card' ? 'selected' : ''}>카드</option><option value="relic" ${this.tierKind === 'relic' ? 'selected' : ''}>유물</option></select></label>
        <label>항목마다 <select data-k="tierRuns">${[500, 1000, 2000].map((n) => `<option value="${n}" ${n === this.tierRuns ? 'selected' : ''}>${n.toLocaleString()}판</option>`).join('')}</select></label>
        <div class="xbtns">${this.running ? '<button class="ghost danger" data-x="stop">멈추기</button>' : '<button class="primary big" data-x="tier-run">▶ 티어표 만들기</button>'}</div>
      </div>
      ${prog}
      ${this.tierBase ? `<p class="xnote">기준(아무것도 더하지 않음) 승률 ${pc(this.tierBase.win)} · S ≥ +5%p · A ≥ +2.5 · B ≥ +1 · C ±1 · D ≤ −1</p>` : ''}
      <div class="tiers">${rows}</div>
    </div>`;
  }

  private mapView(content: Content) {
    const cards = content.cardIds.filter((id) => ['common', 'uncommon', 'rare'].includes(content.cards[id].rarity));
    if (!cards.includes(this.mapCard)) this.mapCard = cards[0];
    const c = content.cards[this.mapCard];
    return `<div class="xpane" data-pane="map">
      <p class="xlead">카드 하나를 골라 <b>등장 빈도</b>(같은 희귀도 카드 대비 보상·상점에 나오는 비율)와 <b>강도</b>(효과 수치 배율)를 5단계씩 바꿔 25가지를 돌립니다. 테두리 친 칸은 "덱에 있을 때 승률 차이"가 ±4%p 안인 건강한 구역입니다.</p>
      <div class="xform">
        <label>카드 <select data-k="mapCard">${cards.map((id) => `<option value="${id}" ${id === this.mapCard ? 'selected' : ''}>${esc(content.cards[id].name)} (${RARITY_NAME[content.cards[id].rarity]})</option>`).join('')}</select></label>
        <label>칸마다 <select data-k="mapRuns">${[500, 1000, 2000].map((n) => `<option value="${n}" ${n === this.mapRuns ? 'selected' : ''}>${n.toLocaleString()}판</option>`).join('')}</select></label>
        <div class="seg">${(['win', 'delta', 'deck'] as const).map((m) => `<button class="${this.mapMetric === m ? 'on' : ''}" data-x="mm-${m}">${{ win: '전체 승률', delta: '승률 차이', deck: '덱에 든 비율' }[m]}</button>`).join('')}</div>
        <div class="xbtns">${this.running ? '<button class="ghost danger" data-x="stop">멈추기</button>' : '<button class="primary big" data-x="map-run">▶ 지도 만들기</button>'}</div>
      </div>
      <div class="xchart square"><canvas id="x-map"></canvas></div>
      <p class="xnote">${esc(c?.name ?? '')} 지금 값: 등장 ×1, 강도 ×1 (가운데 칸) · 가로 = 등장 빈도, 세로 = 강도</p>
    </div>`;
  }

  drawCanvases() {
    this.drawGoal();
    this.drawMap();
  }

  private setup(cv: HTMLCanvasElement | null) {
    if (!cv || !cv.clientWidth) return null;
    const dpr = window.devicePixelRatio || 1;
    const w = cv.clientWidth;
    const h = cv.clientHeight;
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    const g = cv.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.font = '12px Pretendard, "Malgun Gothic", sans-serif';
    g.textBaseline = 'middle';
    return { g, w, h };
  }

  private drawGoal() {
    const s = this.setup(this.root.querySelector<HTMLCanvasElement>('#x-goal'));
    if (!s) return;
    const { g, w, h } = s;
    const knob = knobs(this.content(), this.host.set).find((k) => k.id === this.knobId);
    const lo = this.lo || knob?.min || 0;
    const hi = this.hi || knob?.max || 1;
    const L = 46, R = 16, T = 14, B = 28;
    const ys = [this.target, ...this.probes.flatMap((p) => [p.y - p.ci, p.y + p.ci])];
    let ymin = Math.min(...ys);
    let ymax = Math.max(...ys);
    const pad = Math.max(2, (ymax - ymin) * 0.15);
    ymin = Math.max(this.metric === 'cardDelta' ? -100 : 0, ymin - pad);
    ymax = ymax + pad;
    const x = (v: number) => L + ((v - Math.min(lo, hi)) / Math.max(1, Math.abs(hi - lo))) * (w - L - R);
    const y = (v: number) => T + (1 - (v - ymin) / Math.max(1e-6, ymax - ymin)) * (h - T - B);
    g.strokeStyle = C.grid;
    g.fillStyle = C.muted;
    g.textAlign = 'right';
    for (let i = 0; i <= 4; i++) {
      const v = ymin + ((ymax - ymin) * i) / 4;
      g.beginPath();
      g.moveTo(L, y(v));
      g.lineTo(w - R, y(v));
      g.stroke();
      g.fillText(v.toFixed(0), L - 8, y(v));
    }
    g.textAlign = 'center';
    for (let i = 0; i <= 5; i++) {
      const v = Math.min(lo, hi) + (Math.abs(hi - lo) * i) / 5;
      g.fillText(String(Math.round(v)), x(v), h - 10);
    }
    // target band
    g.fillStyle = notebook ? 'rgba(176,125,43,0.12)' : 'rgba(242,184,75,0.10)';
    g.fillRect(L, y(this.target + 1), w - L - R, y(this.target - 1) - y(this.target + 1));
    g.strokeStyle = C.amber;
    g.setLineDash([6, 5]);
    g.beginPath();
    g.moveTo(L, y(this.target));
    g.lineTo(w - R, y(this.target));
    g.stroke();
    g.setLineDash([]);
    g.fillStyle = C.amber;
    g.textAlign = 'left';
    g.fillText(`목표 ${this.target}`, L + 6, y(this.target) - 10);
    // curve through finished probes
    const done = this.probes.filter((p) => p.done).sort((a, b) => a.x - b.x);
    if (done.length > 1) {
      g.strokeStyle = notebook ? 'rgba(63,127,116,0.5)' : 'rgba(79,216,232,0.45)';
      g.lineWidth = 2;
      g.beginPath();
      done.forEach((p, i) => (i ? g.lineTo(x(p.x), y(p.y)) : g.moveTo(x(p.x), y(p.y))));
      g.stroke();
    }
    this.probes.forEach((p, i) => {
      if (!p.runs) return;
      const best = p === this.best;
      g.strokeStyle = best ? C.amber : p.done ? C.after : notebook ? INK.faded : 'rgba(255,255,255,0.6)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x(p.x), y(p.y - p.ci));
      g.lineTo(x(p.x), y(p.y + p.ci));
      g.stroke();
      g.fillStyle = best ? C.amber : p.done ? C.after : notebook ? INK.ink : '#fff';
      g.beginPath();
      g.arc(x(p.x), y(p.y), best ? 7 : 5, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = notebook ? INK.paper2 : '#04161a';
      g.textAlign = 'center';
      g.font = 'bold 10px Pretendard, sans-serif';
      g.fillText(String(i + 1), x(p.x), y(p.y) + 0.5);
      g.font = '12px Pretendard, "Malgun Gothic", sans-serif';
    });
  }

  private drawMap() {
    const s = this.setup(this.root.querySelector<HTMLCanvasElement>('#x-map'));
    if (!s) return;
    const { g, w, h } = s;
    const L = 74, B = 44, T = 10, R = 10;
    const cw = (w - L - R) / 5;
    const ch = (h - T - B) / 5;
    const base = this.mapCells[2 * 5 + 2];
    const val = (sum: Summary) => {
      const c = sum.cards.find((x) => x.id === this.mapCard);
      if (this.mapMetric === 'win') return sum.winRate * 100;
      if (this.mapMetric === 'delta') return c?.delta ?? 0;
      return c ? (c.inDeck / Math.max(1, sum.runs)) * 100 : 0;
    };
    const color = (sum: Summary) => {
      const v = val(sum);
      if (this.mapMetric === 'deck') return notebook ? `hsl(38 ${30 + Math.min(1, v / 60) * 45}% ${90 - Math.min(1, v / 60) * 40}%)` : `hsl(190 70% ${14 + Math.min(1, v / 60) * 46}%)`;
      const ref = this.mapMetric === 'win' ? (base ? val(base) : v) : 0;
      const d = Math.max(-1, Math.min(1, (v - ref) / (this.mapMetric === 'win' ? 8 : 12)));
      if (notebook) return d >= 0 ? `hsl(8 ${35 + d * 35}% ${90 - d * 42}%)` : `hsl(168 ${25 - d * 20}% ${90 + d * 42}%)`;
      return d >= 0 ? `hsl(${8} ${30 + d * 60}% ${16 + d * 34}%)` : `hsl(${190} ${30 - d * 50}% ${16 - d * 26}%)`;
    };
    g.textAlign = 'center';
    for (let si = 0; si < 5; si++) {
      for (let wi = 0; wi < 5; wi++) {
        const sum = this.mapCells[si * 5 + wi];
        const x0 = L + wi * cw;
        const y0 = T + (4 - si) * ch;
        g.fillStyle = sum ? color(sum) : notebook ? '#e6dabf' : '#101c22';
        g.fillRect(x0 + 2, y0 + 2, cw - 4, ch - 4);
        if (this.mapRunning === si * 5 + wi) {
          g.strokeStyle = C.after;
          g.lineWidth = 2;
          g.setLineDash([5, 4]);
          g.strokeRect(x0 + 3, y0 + 3, cw - 6, ch - 6);
          g.setLineDash([]);
        }
        if (sum) {
          const c = sum.cards.find((x) => x.id === this.mapCard);
          const healthy = c && Math.abs(c.delta) <= 4;
          if (healthy) {
            g.strokeStyle = notebook ? INK.verdigris : '#7ee08a';
            g.lineWidth = 3;
            g.strokeRect(x0 + 3, y0 + 3, cw - 6, ch - 6);
          }
          g.fillStyle = notebook ? INK.ink : '#f2f7f8';
          g.font = 'bold 16px Pretendard, sans-serif';
          const v = val(sum);
          g.fillText(this.mapMetric === 'delta' ? `${v >= 0 ? '+' : ''}${v.toFixed(1)}` : `${v.toFixed(1)}%`, x0 + cw / 2, y0 + ch / 2 - 7);
          g.font = '11px Pretendard, sans-serif';
          g.fillStyle = notebook ? 'rgba(43,33,24,0.65)' : 'rgba(230,240,242,0.7)';
          g.fillText(this.mapMetric === 'win' ? `차이 ${c ? `${c.delta >= 0 ? '+' : ''}${c.delta.toFixed(1)}` : '-'}` : `승률 ${(sum.winRate * 100).toFixed(1)}%`, x0 + cw / 2, y0 + ch / 2 + 12);
        }
        if (si === 2 && wi === 2) {
          g.strokeStyle = notebook ? INK.ink : 'rgba(255,255,255,0.8)';
          g.lineWidth = 1;
          g.strokeRect(x0 + 1, y0 + 1, cw - 2, ch - 2);
        }
      }
    }
    g.fillStyle = C.muted;
    g.font = '12px Pretendard, "Malgun Gothic", sans-serif';
    ExperimentsUI.W.forEach((v, i) => g.fillText(`×${v}`, L + i * cw + cw / 2, h - B + 16));
    g.fillText('등장 빈도 →', L + (w - L - R) / 2, h - 8);
    g.textAlign = 'right';
    ExperimentsUI.S.forEach((v, i) => g.fillText(`×${v}`, L - 10, T + (4 - i) * ch + ch / 2));
    g.save();
    g.translate(16, T + (h - T - B) / 2);
    g.rotate(-Math.PI / 2);
    g.textAlign = 'center';
    g.fillText('강도 →', 0, 0);
    g.restore();
  }
}
