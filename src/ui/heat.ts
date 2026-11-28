// "Where 10,000 runs fell": the current run's map, with each node coloured by the measured
// share of runs that died on a node of that floor and type. Dots flow up the pipes while the
// simulation runs; a dot drops out at a node with that node's measured death rate (a picture
// of the numbers, not a replay of individual runs).

import type { MapData } from '../engine/types';
import type { Agg } from '../sim/sim';
import { NODE_TYPES } from '../sim/sim';
import { icon, NODE_COLOR, NODE_ICON, NODE_NAME } from './art';
import { notebook } from './theme';

const W = 620;
const STEP = 92;

function geom(m: MapData) {
  const H = 110 + STEP * (m.cols - 1);
  return {
    H,
    px: (row: number) => 110 + (row * (W - 180)) / (m.rows - 1),
    py: (col: number) => H - 60 - col * STEP,
  };
}

interface Dot {
  from: number; // node id or -1 for the entrance
  to: number;
  t: number;
  speed: number;
  wobble: number;
}

interface Burst {
  x: number;
  y: number;
  t: number;
  kind: 'die' | 'win';
}

export function deathRate(a: Agg | null, col: number, type: string) {
  if (!a) return 0;
  const k = col * NODE_TYPES.length + NODE_TYPES.indexOf(type as (typeof NODE_TYPES)[number]);
  return a.nodeEnter[k] ? a.nodeDeath[k] / a.nodeEnter[k] : 0;
}

/** cool teal (safe) → amber → red (deadly) */
function heatColor(p: number) {
  const t = Math.min(1, p / 0.15);
  if (notebook) return `hsl(${38 - 30 * t} ${35 + 40 * t}% ${86 - 38 * t}%)`; // paper → ochre → vermilion
  const h = 175 - 175 * t;
  return `hsl(${h} 85% ${52 + 6 * t}%)`;
}

export class HeatView {
  el: HTMLDivElement;
  private map: MapData | null = null;
  private before: Agg | null = null;
  private after: Agg | null = null;
  private running = false;
  private pending = 0;
  private dots: Dot[] = [];
  private bursts: Burst[] = [];
  private raf = 0;
  private lastT = 0;
  private cv!: HTMLCanvasElement;
  onClose: (() => void) | null = null;

  /** host: a positioned container; anchor: the element to cover (the game column) */
  constructor(host: HTMLElement, private anchor: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'heatpane hidden';
    host.appendChild(this.el);
    this.el.addEventListener('click', (ev) => {
      if ((ev.target as HTMLElement).closest('[data-heat="close"]')) this.hide();
    });
  }

  get visible() {
    return !this.el.classList.contains('hidden');
  }

  show(map: MapData) {
    this.map = map;
    this.dots = [];
    this.bursts = [];
    this.el.style.width = `${this.anchor.getBoundingClientRect().width}px`;
    this.el.classList.remove('hidden');
    this.build();
    this.paint();
    if (!this.raf) {
      this.lastT = performance.now();
      this.raf = requestAnimationFrame((t) => this.frame(t));
    }
  }

  hide() {
    this.el.classList.add('hidden');
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.onClose?.();
  }

  /** new numbers from the lab: before (and after, once a change has been rerun) */
  update(before: Agg | null, after: Agg | null, running: boolean) {
    const cur = after ?? before;
    if (!cur) return;
    const prevRuns = this.after ? this.after.runs : this.before ? this.before.runs : 0;
    const isNewPass = (after && !this.after) || (!after && before && this.before && before.runs < this.before.runs);
    this.before = before;
    this.after = after;
    this.running = running;
    const delta = isNewPass ? cur.runs : Math.max(0, cur.runs - prevRuns);
    this.pending += delta / 9;
    if (this.visible) this.paint();
  }

  private build() {
    const m = this.map!;
    const { H, px, py } = geom(m);
    let edges = '';
    for (const n of m.nodes) {
      for (const id of n.next) {
        const b = m.nodes[id];
        const x1 = px(n.row), y1 = py(n.col), x2 = px(b.row), y2 = py(b.col);
        const my = (y1 + y2) / 2;
        edges += `<path d="M${x1} ${y1} C${x1} ${my} ${x2} ${my} ${x2} ${y2}" class="hpipe"/>`;
      }
    }
    let nodes = '';
    for (const n of m.nodes) {
      const x = px(n.row), y = py(n.col);
      const r = n.type === 'boss' ? 40 : n.type === 'elite' ? 27 : 23;
      const ic = icon(NODE_ICON[n.type], NODE_COLOR[n.type]).replace('<svg ', `<svg x="${x - r * 0.62}" y="${y - r * 0.62}" width="${r * 1.24}" height="${r * 1.24}" `);
      nodes += `<g class="hnode" data-n="${n.id}"><circle cx="${x}" cy="${y}" r="${r + 10}" class="hglow"/><circle cx="${x}" cy="${y}" r="${r}" class="hbg"/>${ic}<text x="${x}" y="${y + r + 17}" class="hpct"></text></g>`;
    }
    const floors = Array.from({ length: m.cols }, (_, c) => `<text x="34" y="${py(c) + 5}" class="hfloor" data-f="${c}">${c === m.cols - 1 ? '보스' : `${c + 1}층`}</text><text x="34" y="${py(c) + 21}" class="hsurv" data-s="${c}"></text>`).join('');
    const legend = `<div class="hlegend"><span>안전</span><i></i><span>15%+</span></div>`;
    this.el.innerHTML = `<div class="hhead">
        <div><h2>1만 판이 쓰러진 곳</h2><p>칸 색과 숫자 = 그 층·그 종류 칸에 들어간 판 중 거기서 쓰러진 비율 (시뮬레이션에서 잰 값). 흐르는 점은 이 비율대로 움직이는 표시입니다.</p></div>
        <div class="hright">${legend}<div class="hstat" id="h-stat"></div><button class="ghost" data-heat="close">게임으로 돌아가기</button></div>
      </div>
      <div class="hstage"><div class="hwrap" style="aspect-ratio:${W}/${H}"><svg viewBox="0 0 ${W} ${H}">${edges}${nodes}${floors}</svg><canvas></canvas></div></div>`;
    this.cv = this.el.querySelector('canvas')!;
    void NODE_NAME;
  }

  private paint() {
    const m = this.map;
    if (!m) return;
    const b = this.before;
    const a = this.after;
    const cur = a ?? b;
    for (const n of m.nodes) {
      const g = this.el.querySelector<SVGGElement>(`[data-n="${n.id}"]`);
      if (!g) continue;
      const p = deathRate(cur, n.col, n.type);
      const entered = cur ? cur.nodeEnter[n.col * NODE_TYPES.length + NODE_TYPES.indexOf(n.type)] : 0;
      const col = heatColor(p);
      (g.querySelector('.hbg') as SVGCircleElement).style.fill = entered ? col : '#16252c';
      (g.querySelector('.hglow') as SVGCircleElement).style.stroke = col;
      (g.querySelector('.hglow') as SVGCircleElement).style.opacity = entered ? String(Math.min(1, 0.25 + p * 4)) : '0';
      g.classList.toggle('deadly', p >= 0.2);
      const txt = g.querySelector('.hpct') as SVGTextElement;
      const pb = deathRate(b, n.col, n.type);
      if (!entered || (p === 0 && (!a || pb === 0))) txt.textContent = entered ? '0%' : '';
      else if (a && b) {
        txt.textContent = `${(pb * 100).toFixed(1)}→${(p * 100).toFixed(1)}%`;
        txt.classList.toggle('down', p < pb - 0.003);
        txt.classList.toggle('up', p > pb + 0.003);
      } else txt.textContent = `${(p * 100).toFixed(1)}%`;
    }
    if (cur) {
      for (let c = 0; c < m.cols; c++) {
        const t = this.el.querySelector(`[data-s="${c}"]`);
        if (t) t.textContent = cur.runs ? `${Math.round((cur.reach[c] / cur.runs) * 100)}%` : '';
      }
      const st = this.el.querySelector('#h-stat');
      if (st) st.innerHTML = `<b>${cur.runs.toLocaleString()}</b>판 ${this.running ? '진행 중' : '완료'} · 클리어 <b>${((cur.wins / Math.max(1, cur.runs)) * 100).toFixed(1)}%</b>${a && b ? ` <span class="was">(조정 전 ${((b.wins / Math.max(1, b.runs)) * 100).toFixed(1)}%)</span>` : ''}`;
    }
  }

  // ---------------------------------------------------------------------------
  // flowing dots (canvas)

  private frame(t: number) {
    this.raf = requestAnimationFrame((tt) => this.frame(tt));
    const dt = Math.min(0.05, (t - this.lastT) / 1000);
    this.lastT = t;
    const m = this.map;
    const cv = this.cv;
    if (!m || !cv || !this.visible) return;
    const wrap = cv.parentElement!;
    const dpr = window.devicePixelRatio || 1;
    const rw = wrap.clientWidth;
    const rh = wrap.clientHeight;
    if (cv.width !== Math.round(rw * dpr)) {
      cv.width = Math.round(rw * dpr);
      cv.height = Math.round(rh * dpr);
    }
    const { H, px, py } = geom(m);
    const s = rw / W;
    const g = cv.getContext('2d')!;
    g.setTransform(dpr * s, 0, 0, dpr * s, 0, 0);
    // fade the previous frame instead of clearing it: dots leave short trails
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = 'rgba(0,0,0,0.28)';
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'source-over';
    const cur = this.after ?? this.before;
    // spawn
    if (!this.running && cur) this.pending += dt * 14; // gentle flow after the run
    const spawn = Math.min(Math.floor(this.pending), 24);
    this.pending -= spawn;
    const firsts = m.nodes.filter((n) => n.col === 0);
    for (let i = 0; i < spawn && this.dots.length < 1100; i++) {
      const to = firsts[Math.floor(Math.random() * firsts.length)].id;
      this.dots.push({ from: -1, to, t: 0, speed: 0.9 + Math.random() * 0.8, wobble: Math.random() * 6 - 3 });
    }
    const pos = (id: number) => (id < 0 ? { x: px(1.5), y: H - 6 } : { x: px(m.nodes[id].row), y: py(m.nodes[id].col) });
    const keep: Dot[] = [];
    for (const d of this.dots) {
      d.t += dt * d.speed;
      const a = pos(d.from);
      const b = pos(d.to);
      if (d.t >= 1) {
        const n = m.nodes[d.to];
        const p = deathRate(cur, n.col, n.type);
        if (Math.random() < p) {
          this.bursts.push({ x: b.x, y: b.y, t: 0, kind: 'die' });
          continue;
        }
        if (!n.next.length) {
          this.bursts.push({ x: b.x, y: b.y, t: 0, kind: 'win' });
          continue;
        }
        d.from = d.to;
        d.to = n.next[Math.floor(Math.random() * n.next.length)];
        d.t = 0;
      }
      const tt = d.t;
      const my = (a.y + b.y) / 2;
      // cubic bezier like the pipes
      const x = (1 - tt) ** 3 * a.x + 3 * (1 - tt) ** 2 * tt * a.x + 3 * (1 - tt) * tt ** 2 * b.x + tt ** 3 * b.x;
      const y = (1 - tt) ** 3 * a.y + 3 * (1 - tt) ** 2 * tt * my + 3 * (1 - tt) * tt ** 2 * my + tt ** 3 * b.y;
      g.fillStyle = notebook ? 'rgba(43, 33, 24, 0.85)' : 'rgba(190, 250, 255, 0.95)';
      g.shadowColor = '#4fd8e8';
      g.shadowBlur = notebook ? 0 : 8;
      g.beginPath();
      g.arc(x + d.wobble * 0.6, y, 3.6, 0, Math.PI * 2);
      g.fill();
      keep.push(d);
    }
    this.dots = keep;
    g.shadowBlur = 0;
    const live: Burst[] = [];
    for (const b of this.bursts) {
      b.t += dt * 2.2;
      if (b.t >= 1) continue;
      g.strokeStyle = b.kind === 'die' ? (notebook ? `rgba(194, 65, 45, ${1 - b.t})` : `rgba(255, 90, 80, ${1 - b.t})`) : notebook ? `rgba(176, 125, 43, ${1 - b.t})` : `rgba(255, 210, 100, ${1 - b.t})`;
      g.lineWidth = b.kind === 'die' ? 3 : 4;
      g.beginPath();
      g.arc(b.x, b.y, 8 + b.t * (b.kind === 'die' ? 26 : 50), 0, Math.PI * 2);
      g.stroke();
      live.push(b);
    }
    this.bursts = live;
  }
}
