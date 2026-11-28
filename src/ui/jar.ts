// The jar: watch a population of deckbuilding bots evolve, see which strategies take over,
// catch combos as they are discovered, and poke the jar (change a card, ban it, toughen the
// boss, hand everyone a relic) to see how the meta reacts.

import type { Genome } from '../engine/bots';
import { buildContent } from '../engine/content';
import type { Patch } from '../engine/content';
import { cardFamily, FAMILIES, FAMILY_NAME } from '../engine/families';
import type { Family } from '../engine/families';
import type { Content, CustomSet, Effect } from '../engine/types';
import { ELITE, emptyPairs, findCombos, itemList, jarRng, mergePairs, nextGeneration, POP, randomGenome, seedBaseFor } from '../sim/evolve';
import type { Combo, GenomeResult, PairStats } from '../sim/evolve';
import type { SimPool } from '../sim/pool';
import { INK, notebook } from './theme';

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export const FAM_COLOR: Record<Family, string> = notebook
  ? { poison: '#6a8c3a', guard: '#3f6f8f', power: INK.vermilion, tempo: INK.ochre, strike: '#7a6450' }
  : { poison: '#9be06b', guard: '#6bc8ff', power: '#ff8a6b', tempo: '#ffd36b', strike: '#c9b6a5' };


interface GenStat {
  gen: number;
  share: number[]; // per family, fraction of the population
  best: number;
  avg: number;
}

interface Member {
  g: Genome;
  res: GenomeResult | null;
  fam: Family;
  win: number;
}

export type Discovery = Combo;

interface Intervention {
  gen: number;
  label: string;
  before: number[] | null;
  after: number[] | null;
}

export class JarUI {
  running = false;
  gen = 0;
  runsEach = 40;
  seed = 1;
  pop: Member[] = [];
  history: GenStat[] = [];
  pairs: PairStats;
  discoveries: Discovery[] = [];
  interventions: Intervention[] = [];
  champion: Member | null = null;
  /** the generation that just played (for the strip), best first */
  lastPop: Member[] = [];
  totalRuns = 0;
  lastMs = 0;
  patch: Patch = [];
  set: CustomSet = {};
  private items: string[] = [];
  private r = jarRng(1);
  private toastT = 0;
  onChampion: ((g: Genome) => void) | null = null;

  constructor(public root: HTMLElement, private pool: () => SimPool) {
    this.pairs = emptyPairs(0);
    this.reset();
    root.addEventListener('click', (ev) => {
      const t = (ev.target as HTMLElement).closest('[data-j]') as HTMLElement | null;
      if (!t) return;
      const a = t.dataset.j!;
      if (a === 'go') void this.start();
      if (a === 'pause') this.running = false;
      if (a === 'reset') {
        this.running = false;
        this.seed++;
        this.reset();
        this.render();
      }
      if (a.startsWith('iv-')) this.intervene(a.slice(3));
    });
    root.addEventListener('change', (ev) => {
      const t = ev.target as HTMLSelectElement;
      if (t.dataset.k === 'runsEach') this.runsEach = Number(t.value);
    });
    window.addEventListener('resize', () => this.drawCharts());
  }

  private content(): Content {
    return buildContent(this.patch, this.set);
  }

  /** content from the editor; the jar starts over with it */
  setContent(set: CustomSet) {
    this.running = false;
    this.set = { ...set };
    this.patch = [];
    this.reset();
    this.render();
  }

  reset() {
    const content = this.content();
    this.items = itemList(content);
    this.r = jarRng(this.seed);
    this.pop = Array.from({ length: POP }, () => ({ g: randomGenome(this.r, this.items), res: null, fam: 'strike' as Family, win: 0 }));
    this.gen = 0;
    this.history = [];
    this.pairs = emptyPairs(this.items.length);
    this.discoveries = [];
    this.interventions = [];
    this.champion = null;
    this.lastPop = [];
    this.totalRuns = 0;
  }

  async start() {
    if (this.running) return;
    this.running = true;
    this.render();
    while (this.running) {
      await this.step();
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    }
    this.render();
  }

  /** one generation: play, score, record, discover, breed */
  async step() {
    const content = this.content();
    const out = await this.pool().runPop({ patch: this.patch, set: this.set, genomes: this.pop.map((m) => m.g), runsEach: this.runsEach, seedBase: seedBaseFor(this.seed, this.gen) });
    this.lastMs = out.wallMs;
    this.pop.forEach((m, i) => {
      const res = out.results[i];
      m.res = res;
      m.win = res.wins / Math.max(1, res.runs);
      const mx = Math.max(...res.fam);
      m.fam = mx > 0 ? FAMILIES[res.fam.indexOf(mx)] : 'strike';
    });
    mergePairs(this.pairs, out.pairs);
    this.totalRuns += POP * this.runsEach;
    const share = FAMILIES.map((f) => this.pop.filter((m) => m.fam === f).length / POP);
    const sorted = this.pop.slice().sort((a, b) => b.win - a.win || (b.res?.floorSum ?? 0) - (a.res?.floorSum ?? 0));
    this.history.push({ gen: this.gen, share, best: sorted[0].win, avg: this.pop.reduce((s, m) => s + m.win, 0) / POP });
    this.champion = { ...sorted[0] };
    this.lastPop = sorted.map((m) => ({ ...m }));
    this.onChampion?.(sorted[0].g);
    this.discover(content);
    this.updateInterventions();
    // next generation: keep the best, fill with children of the top half
    const next: Member[] = nextGeneration(this.r, sorted.map((m) => ({ g: m.g, res: m.res!, win: m.win }))).map((g) => ({ g, res: null, fam: 'strike' as Family, win: 0 }));
    this.pop = next;
    this.gen++;
    this.render();
  }


  // ---------------------------------------------------------------------------
  // combos

  private itemName(content: Content, id: string) {
    if (id.startsWith('r:')) return content.relics[id.slice(2)]?.name ?? id;
    return content.cards[id]?.name ?? id;
  }

  private discover(content: Content) {
    const fresh = findCombos(this.pairs, this.items, this.discoveries, this.gen);
    if (fresh.length) this.toast(content, fresh.slice().sort((x, y) => y.lift - x.lift)[0], fresh.length);
  }

  private toast(content: Content, d: Discovery, count: number) {
    const el = document.createElement('div');
    el.className = `jartoast ${d.hidden ? 'hidden-combo' : ''}`;
    el.innerHTML = `<span class="stamp">${d.hidden ? '숨은 조합 발견' : '조합 발견'}</span><b>${esc(this.itemName(content, d.a))} + ${esc(this.itemName(content, d.b))}</b><em>기대보다 +${d.lift.toFixed(1)}%p · ${d.n}판 · ${d.gen}세대</em>${count > 1 ? `<small>외 ${count - 1}개</small>` : ''}`;
    document.body.appendChild(el);
    clearTimeout(this.toastT);
    this.toastT = window.setTimeout(() => el.classList.add('out'), 2600);
    window.setTimeout(() => el.remove(), 3200);
  }

  // ---------------------------------------------------------------------------
  // poking the jar

  private scaleCard(content: Content, id: string, s: number): Patch {
    const c = content.cards[id];
    const out: Patch = [];
    const scale = (list: Effect[] | undefined, root: (string | number)[]) =>
      list?.forEach((fx, i) => {
        for (const key of ['n', 'per'] as const) {
          const v = (fx as unknown as Record<string, number>)[key];
          if (typeof v === 'number' && fx.k !== 'loseHp') out.push({ path: [...root, i, key], value: Math.max(1, Math.round(v * s)) });
        }
      });
    scale(c.fx, ['cards', id, 'fx']);
    scale(c.up?.fx, ['cards', id, 'up', 'fx']);
    return out;
  }

  private intervene(kind: string) {
    const content = this.content();
    const card = (this.root.querySelector<HTMLSelectElement>('#j-card')?.value ?? '') as string;
    const relic = (this.root.querySelector<HTMLSelectElement>('#j-relic')?.value ?? '') as string;
    let label = '';
    const add = (p: Patch) => {
      const keys = new Set(p.map((e) => e.path.join('.')));
      this.patch = [...this.patch.filter((e) => !keys.has(e.path.join('.'))), ...p];
    };
    if (kind === 'up' && card) {
      add(this.scaleCard(content, card, 1.3));
      label = `${content.cards[card].name} 강화 ×1.3`;
    } else if (kind === 'down' && card) {
      add(this.scaleCard(content, card, 0.7));
      label = `${content.cards[card].name} 약화 ×0.7`;
    } else if (kind === 'ban' && card) {
      add([{ path: ['cards', card, 'weight'], value: 0 }]);
      label = `${content.cards[card].name} 금지`;
    } else if (kind === 'boss') {
      const b = content.enemies.crucible;
      if (b) add([{ path: ['enemies', 'crucible', 'hp', 0], value: Math.round(b.hp[0] * 1.25) }, { path: ['enemies', 'crucible', 'hp', 1], value: Math.round(b.hp[1] * 1.25) }]);
      label = '보스 HP +25%';
    } else if (kind === 'relic' && relic) {
      const p = this.set.player;
      const base = p ?? { name: content.params.playerName, hp: content.params.startHp, energy: content.params.energy, handSize: content.params.handSize, gold: content.params.startGold, relic: content.params.startRelic, restHealPct: content.params.restHealPct, hue: content.params.playerHue, deck: Object.entries(content.params.starterDeck.reduce<Record<string, number>>((m, id) => ((m[id] = (m[id] ?? 0) + 1), m), {})).map(([id, n]) => ({ id, n })) };
      this.set = { ...this.set, player: { ...base, extraRelics: [...new Set([...(base.extraRelics ?? []), relic])] } };
      label = `모든 봇에게 ${content.relics[relic].name}`;
    }
    if (!label) return;
    this.interventions.push({ gen: this.gen, label, before: this.avgShare(this.gen - 5, this.gen), after: null });
    this.render();
  }

  private avgShare(from: number, to: number) {
    const rows = this.history.filter((h) => h.gen >= from && h.gen < to);
    if (!rows.length) return null;
    return FAMILIES.map((_, i) => rows.reduce((s, h) => s + h.share[i], 0) / rows.length);
  }

  private updateInterventions() {
    for (const iv of this.interventions) {
      if (this.gen - iv.gen >= 3) iv.after = this.avgShare(Math.max(iv.gen + 1, this.gen - 4), this.gen + 1);
    }
  }

  // ---------------------------------------------------------------------------
  // rendering

  render() {
    const content = this.content();
    const last = this.history[this.history.length - 1];
    const rps = this.lastMs ? (POP * this.runsEach) / (this.lastMs / 1000) : 0;
    const cards = content.cardIds.filter((id) => ['common', 'uncommon', 'rare'].includes(content.cards[id].rarity));
    const relics = Object.values(content.relics).filter((r) => r.rarity !== 'start');
    const champ = this.champion;
    const champHtml = champ?.res?.example
      ? (() => {
          const counts = new Map<string, number>();
          for (const id of champ.res!.example!.cards) counts.set(id, (counts.get(id) ?? 0) + 1);
          const rows = [...counts]
            .sort((a, b) => FAMILIES.indexOf(cardFamily(content.cards[a[0]])) - FAMILIES.indexOf(cardFamily(content.cards[b[0]])))
            .map(([id, n]) => `<li><i style="background:${FAM_COLOR[cardFamily(content.cards[id])]}"></i>${esc(content.cards[id].name)}${n > 1 ? ` <em>×${n}</em>` : ''}</li>`)
            .join('');
          const likes = Object.entries(champ.g.card).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id]) => esc(content.cards[id]?.name ?? id)).join(', ');
          return `<div class="champhead"><span class="fam" style="--fc:${FAM_COLOR[champ.fam]}">${FAMILY_NAME[champ.fam]} 덱</span><b>승률 ${(champ.win * 100).toFixed(0)}%</b><span class="muted">${champ.res!.runs}판 중 ${champ.res!.wins}승</span></div>
            <ul class="champdeck">${rows || '<li class="muted">기본 카드만</li>'}</ul>
            <p class="champrel">${champ.res!.example!.relics.length ? `유물: ${champ.res!.example!.relics.map((id) => esc(content.relics[id]?.name ?? id)).join(', ')}` : '추가 유물 없음'}</p>
            <p class="muted small">좋아하는 카드: ${likes}</p>`;
        })()
      : '<p class="muted">진화를 시작하면 가장 많이 이긴 봇의 덱이 여기에 나옵니다.</p>';
    const codex = this.discoveries
      .slice()
      .sort((a, b) => b.lift - a.lift)
      .map((d) => `<li class="${d.hidden ? 'hid' : ''} ${d.lift < 8 ? 'faded' : ''}" title="${d.lift < 8 ? '판이 더 쌓이면서 처음 발견했을 때보다 차이가 줄었습니다' : ''}"><div><b>${esc(this.itemName(content, d.a))}</b> + <b>${esc(this.itemName(content, d.b))}</b>${d.hidden ? '<span class="hidtag">숨은 조합</span>' : ''}</div><div class="cx"><em>+${d.lift.toFixed(1)}%p</em> <span>±${d.ci.toFixed(1)}</span> · 함께 있을 때 승률 ${(d.wr * 100).toFixed(0)}% · ${d.n.toLocaleString()}판 · ${d.gen}세대 발견</div></li>`)
      .join('');
    const ivs = this.interventions
      .slice()
      .reverse()
      .map((iv) => {
        const change = iv.before && iv.after
          ? FAMILIES.map((f, i) => ({ f, d: iv.after![i] - iv.before![i] })).filter((x) => Math.abs(x.d) >= 0.06).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 3)
              .map((x) => `<span style="color:${FAM_COLOR[x.f]}">${FAMILY_NAME[x.f]} ${Math.round(iv.before![FAMILIES.indexOf(x.f)] * 100)}→${Math.round(iv.after![FAMILIES.indexOf(x.f)] * 100)}%</span>`).join(' · ') || '<span class="muted">점유율 변화 작음</span>'
          : '<span class="muted">지켜보는 중…</span>';
        return `<li><b>${iv.gen}세대</b> ${esc(iv.label)}<div>${change}</div></li>`;
      })
      .join('');
    const strip = (this.lastPop.length ? this.lastPop : this.pop)
      .map((m) => (m.res ? `<i style="--fc:${FAM_COLOR[m.fam]};--w:${m.win}" title="${FAMILY_NAME[m.fam]} · 승률 ${(m.win * 100).toFixed(0)}%"><span>${Math.round(m.win * 100)}</span></i>` : '<i class="empty"></i>'))
      .join('');
    this.root.innerHTML = `
      <div class="jarhead">
        <div><span class="eyebrow">Deck Ecosystem</span><h2>덱 생태계 수조</h2><p>덱을 짜는 취향이 서로 다른 봇 ${POP}마리가 세대마다 판을 돌고, 많이 이긴 봇의 취향이 다음 세대로 이어집니다. 어떤 전략이 퍼지고 어떤 조합이 발견되는지 지켜보고, 수조를 건드려 메타가 어떻게 바뀌는지 봅니다.</p></div>
        <div class="jarctl">
          <label>봇마다 <select data-k="runsEach">${[20, 40, 80].map((n) => `<option value="${n}" ${n === this.runsEach ? 'selected' : ''}>${n}판</option>`).join('')}</select></label>
          ${this.running ? '<button class="ghost" data-j="pause">일시정지</button>' : `<button class="primary big" data-j="go">${this.gen ? '▶ 계속' : '▶ 진화 시작'}</button>`}
          <button class="ghost" data-j="reset" ${this.running ? 'disabled' : ''}>새 수조</button>
        </div>
      </div>
      <div class="jarstats">
        <div><span>세대</span><b>${this.gen}</b></div>
        <div><span>누적 판 수</span><b>${this.totalRuns.toLocaleString()}</b></div>
        <div><span>최고 / 평균 승률</span><b>${last ? `${Math.round(last.best * 100)}% / ${(last.avg * 100).toFixed(1)}%` : '—'}</b></div>
        <div><span>발견한 조합</span><b>${this.discoveries.length}<small> (숨은 ${this.discoveries.filter((d) => d.hidden).length})</small></b></div>
        <div><span>속도</span><b>${rps ? `${Math.round(rps).toLocaleString()}판/초` : '—'}</b></div>
      </div>
      <div class="jarbody">
        <div class="jarleft">
          <section class="jpanel"><h4>전략 점유율 <small>세대별로 어떤 덱 계열 봇이 많은지 · 세로선은 개입</small></h4><canvas id="j-share"></canvas>
            <div class="famlegend">${FAMILIES.map((f) => `<span><i style="background:${FAM_COLOR[f]}"></i>${FAMILY_NAME[f]}</span>`).join('')}</div></section>
          <section class="jpanel"><h4>승률 <small>세대 최고(진한 선) · 평균</small></h4><canvas id="j-win"></canvas></section>
          <section class="jpanel"><h4>방금 세대의 봇 ${POP}마리 <small>승률 순 · 색 = 덱 계열, 숫자 = 승률 % · 앞의 ${ELITE}마리가 그대로 남고 나머지는 위쪽 절반의 자식으로 바뀝니다</small></h4><div class="jstrip">${strip}</div></section>
        </div>
        <div class="jarright">
          <section class="jpanel"><h4>챔피언 <small>이번 세대에 가장 많이 이긴 봇의 덱</small></h4>${champHtml}</section>
          <section class="jpanel"><h4>수조 건드리기 <small>다음 세대부터 적용</small></h4>
            <div class="ivrow"><select id="j-card">${cards.map((id) => `<option value="${id}">${esc(content.cards[id].name)}</option>`).join('')}</select>
              <button class="ghost small" data-j="iv-up">강화</button><button class="ghost small" data-j="iv-down">약화</button><button class="ghost small" data-j="iv-ban">금지</button></div>
            <div class="ivrow"><select id="j-relic">${relics.map((r) => `<option value="${r.id}">${esc(r.name)}</option>`).join('')}</select><button class="ghost small" data-j="iv-relic">모두에게 지급</button><button class="ghost small" data-j="iv-boss">보스 HP +25%</button></div>
            <ul class="ivlog">${ivs || '<li class="muted">아직 건드리지 않았습니다.</li>'}</ul></section>
          <section class="jpanel grow"><h4>조합 도감 <small>함께 있을 때 따로 있을 때보다 승률이 8%p 넘게 높은 짝 · 숨은 조합 = 둘 다 혼자서는 평범</small></h4><ul class="codex">${codex || '<li class="muted">아직 발견한 조합이 없습니다. 판이 쌓이면 나타납니다.</li>'}</ul></section>
        </div>
      </div>`;
    this.drawCharts();
  }

  drawCharts() {
    this.drawShare();
    this.drawWin();
  }

  private setup(id: string) {
    const cv = this.root.querySelector<HTMLCanvasElement>(`#${id}`);
    if (!cv || !cv.clientWidth) return null;
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(cv.clientWidth * dpr);
    cv.height = Math.round(cv.clientHeight * dpr);
    const g = cv.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.font = notebook ? '12px "IBM Plex Mono", monospace' : '12px Pretendard, sans-serif';
    g.textBaseline = 'middle';
    return { g, w: cv.clientWidth, h: cv.clientHeight };
  }

  private drawShare() {
    const s = this.setup('j-share');
    if (!s) return;
    const { g, w, h } = s;
    const L = 36, R = 8, T = 8, B = 22;
    const H = this.history;
    const n = Math.max(H.length, 2);
    const x = (i: number) => L + ((w - L - R) * i) / (n - 1);
    const y = (v: number) => T + (h - T - B) * (1 - v);
    const ink = notebook ? INK.ink2 : '#7f98a1';
    g.strokeStyle = notebook ? '#e0d3b8' : '#21313a';
    g.fillStyle = ink;
    g.textAlign = 'right';
    for (const v of [0, 0.5, 1]) {
      g.beginPath();
      g.moveTo(L, y(v));
      g.lineTo(w - R, y(v));
      g.stroke();
      g.fillText(`${v * 100}%`, L - 6, y(v));
    }
    if (H.length) {
      const acc = H.map(() => 0);
      for (let f = 0; f < FAMILIES.length; f++) {
        g.beginPath();
        H.forEach((row, i) => (i ? g.lineTo(x(i), y(acc[i] + row.share[f])) : g.moveTo(x(i), y(acc[i] + row.share[f]))));
        for (let i = H.length - 1; i >= 0; i--) g.lineTo(x(i), y(acc[i]));
        g.closePath();
        g.fillStyle = FAM_COLOR[FAMILIES[f]];
        g.globalAlpha = notebook ? 0.85 : 0.8;
        g.fill();
        g.globalAlpha = 1;
        H.forEach((row, i) => (acc[i] += row.share[f]));
      }
    }
    g.textAlign = 'center';
    g.fillStyle = ink;
    const step = Math.max(1, Math.ceil(n / 12));
    for (let i = 0; i < n; i += step) g.fillText(String(i), x(i), h - 9);
    for (const iv of this.interventions) {
      if (iv.gen >= n) continue;
      g.strokeStyle = notebook ? INK.ink : '#fff';
      g.setLineDash([4, 4]);
      g.beginPath();
      g.moveTo(x(iv.gen), T);
      g.lineTo(x(iv.gen), h - B);
      g.stroke();
      g.setLineDash([]);
    }
  }

  private drawWin() {
    const s = this.setup('j-win');
    if (!s) return;
    const { g, w, h } = s;
    const L = 36, R = 8, T = 8, B = 18;
    const H = this.history;
    const n = Math.max(H.length, 2);
    const max = Math.max(0.6, ...H.map((r) => r.best)) * 1.05;
    const x = (i: number) => L + ((w - L - R) * i) / (n - 1);
    const y = (v: number) => T + (h - T - B) * (1 - v / max);
    g.strokeStyle = notebook ? '#e0d3b8' : '#21313a';
    g.fillStyle = notebook ? INK.ink2 : '#7f98a1';
    g.textAlign = 'right';
    for (const v of [0, 0.25, 0.5]) {
      g.beginPath();
      g.moveTo(L, y(v));
      g.lineTo(w - R, y(v));
      g.stroke();
      g.fillText(`${v * 100}%`, L - 6, y(v));
    }
    const line = (vals: number[], color: string, width: number) => {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.beginPath();
      vals.forEach((v, i) => (i ? g.lineTo(x(i), y(v)) : g.moveTo(x(i), y(v))));
      g.stroke();
      g.lineWidth = 1;
    };
    if (H.length) {
      line(H.map((r) => r.avg), notebook ? INK.faded : '#7d8f98', 1.6);
      line(H.map((r) => r.best), notebook ? INK.vermilion : '#4fd8e8', 2.4);
    }
  }
}
