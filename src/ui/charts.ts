// Small Canvas 2D charts. Each call redraws the whole chart.

import { INK, notebook } from './theme';

export const C = notebook
  ? { bg: INK.paper2, grid: '#e0d3b8', axis: INK.faded, text: INK.ink, muted: '#7a6a55', before: '#b3a68f', after: INK.verdigris, warn: INK.vermilion, good: '#4f7a3a', amber: INK.ochre }
  : { bg: '#111c22', grid: '#21313a', axis: '#5d7781', text: '#c9d8dd', muted: '#7f98a1', before: '#7d8f98', after: '#4fd8e8', warn: '#ff6b5e', good: '#7ee08a', amber: '#f2b84b' };

const FONT = notebook ? '"IBM Plex Mono", "Pretendard Variable", monospace' : '"Pretendard", "Malgun Gothic", sans-serif';

function setup(cv: HTMLCanvasElement) {
  const dpr = window.devicePixelRatio || 1;
  const w = cv.clientWidth;
  const h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
  }
  const g = cv.getContext('2d')!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  g.font = `12px ${FONT}`;
  g.textBaseline = 'middle';
  return { g, w, h };
}

export interface Series {
  values: number[];
  color: string;
  dash?: number[];
  label: string;
  fill?: boolean;
}

export function lineChart(cv: HTMLCanvasElement, series: Series[], opts: { xLabel: (i: number) => string; yMax: number; yFmt: (v: number) => string; yTicks?: number[]; n?: number }) {
  const { g, w, h } = setup(cv);
  const L = 40, R = 10, T = 10, B = 24;
  const pw = w - L - R, ph = h - T - B;
  const n = Math.max(...series.map((s) => s.values.length), opts.n ?? 2);
  const x = (i: number) => L + (pw * i) / (n - 1);
  const y = (v: number) => T + ph - (ph * v) / opts.yMax;
  const ticks = opts.yTicks ?? [0, 0.25, 0.5, 0.75, 1].map((t) => t * opts.yMax);
  g.strokeStyle = C.grid;
  g.lineWidth = 1;
  g.fillStyle = C.muted;
  g.textAlign = 'right';
  for (const t of ticks) {
    g.beginPath();
    g.moveTo(L, y(t));
    g.lineTo(L + pw, y(t));
    g.stroke();
    g.fillText(opts.yFmt(t), L - 6, y(t));
  }
  g.textAlign = 'center';
  for (let i = 0; i < n; i++) if (n <= 14 || i % 2 === 0) g.fillText(opts.xLabel(i), x(i), h - 10);
  for (const s of series) {
    if (!s.values.length) continue;
    if (s.fill) {
      g.beginPath();
      g.moveTo(x(0), y(0));
      s.values.forEach((v, i) => g.lineTo(x(i), y(v)));
      g.lineTo(x(s.values.length - 1), y(0));
      g.closePath();
      g.fillStyle = s.color + '22';
      g.fill();
    }
    g.beginPath();
    s.values.forEach((v, i) => (i ? g.lineTo(x(i), y(v)) : g.moveTo(x(i), y(v))));
    g.strokeStyle = s.color;
    g.lineWidth = 2.5;
    g.setLineDash(s.dash ?? []);
    g.stroke();
    g.setLineDash([]);
    g.fillStyle = s.color;
    s.values.forEach((v, i) => {
      g.beginPath();
      g.arc(x(i), y(v), 2.6, 0, Math.PI * 2);
      g.fill();
    });
  }
}

export function histChart(cv: HTMLCanvasElement, series: Series[], opts: { xLabel: (i: number) => string; every?: number }) {
  const { g, w, h } = setup(cv);
  const L = 40, R = 10, T = 10, B = 24;
  const pw = w - L - R, ph = h - T - B;
  const n = Math.max(...series.map((s) => s.values.length), 1);
  const norm = series.map((s) => {
    const sum = s.values.reduce((a, b) => a + b, 0) || 1;
    return s.values.map((v) => v / sum);
  });
  const maxV = Math.max(0.05, ...norm.flat()) * 1.1;
  const bw = pw / n;
  g.strokeStyle = C.grid;
  g.fillStyle = C.muted;
  g.textAlign = 'right';
  for (let t = 0; t <= 4; t++) {
    const v = (maxV * t) / 4;
    const yy = T + ph - (ph * t) / 4;
    g.beginPath();
    g.moveTo(L, yy);
    g.lineTo(L + pw, yy);
    g.stroke();
    g.fillText(`${Math.round(v * 100)}%`, L - 6, yy);
  }
  const k = series.length;
  norm.forEach((vals, si) => {
    const s = series[si];
    g.fillStyle = s.color;
    vals.forEach((v, i) => {
      const bh = (ph * v) / maxV;
      const bx = L + i * bw + 1 + (k > 1 ? ((bw - 2) / k) * si : 0);
      const bwi = k > 1 ? (bw - 2) / k : bw - 2;
      g.globalAlpha = si === 0 && k > 1 ? 0.7 : 1;
      g.fillRect(bx, T + ph - bh, Math.max(1, bwi), bh);
    });
    g.globalAlpha = 1;
  });
  g.fillStyle = C.muted;
  g.textAlign = 'center';
  const every = opts.every ?? 2;
  for (let i = 0; i < n; i += every) g.fillText(opts.xLabel(i), L + i * bw + bw / 2, h - 10);
}

export interface BarRow {
  label: string;
  before?: number;
  after: number;
  flagged?: boolean;
  note?: string;
}

/** horizontal bars around zero (or from zero for non-negative data) */
export function barChart(cv: HTMLCanvasElement, rows: BarRow[], opts: { fmt: (v: number) => string; signed: boolean; maxAbs?: number }) {
  const { g, w, h } = setup(cv);
  const L = 92, T = 4, B = 4;
  const R = rows.some((r) => r.before !== undefined) ? 96 : 52;
  const pw = w - L - R;
  const rh = (h - T - B) / Math.max(rows.length, 1);
  const all = rows.flatMap((r) => [r.after, r.before ?? 0]).map(Math.abs);
  const maxAbs = opts.maxAbs ?? Math.max(1, ...all) * 1.08;
  const zero = opts.signed ? L + pw / 2 : L;
  const scale = opts.signed ? pw / 2 / maxAbs : pw / maxAbs;
  if (opts.signed) {
    g.strokeStyle = C.axis;
    g.beginPath();
    g.moveTo(zero, T);
    g.lineTo(zero, h - B);
    g.stroke();
  }
  rows.forEach((r, i) => {
    const yc = T + rh * i + rh / 2;
    const barH = Math.min(14, rh * 0.62);
    if (r.flagged) {
      g.fillStyle = notebook ? 'rgba(194,65,45,0.10)' : 'rgba(255,107,94,0.14)';
      g.fillRect(0, T + rh * i + 1, w, rh - 2);
    }
    g.fillStyle = r.flagged ? C.warn : C.text;
    g.textAlign = 'right';
    g.font = `${r.flagged ? 'bold ' : ''}12px ${notebook ? '"Pretendard Variable", sans-serif' : FONT}`;
    g.fillText(r.label, L - 8, yc);
    g.font = `12px ${FONT}`;
    const hasBefore = r.before !== undefined;
    const draw = (v: number, color: string, off: number, hh: number) => {
      const len = v * scale;
      g.fillStyle = color;
      if (len >= 0) g.fillRect(zero, yc - hh / 2 + off, len, hh);
      else g.fillRect(zero + len, yc - hh / 2 + off, -len, hh);
    };
    if (hasBefore) {
      draw(r.before!, C.before, -barH / 4, barH / 2);
      draw(r.after, r.flagged ? C.warn : C.after, barH / 4, barH / 2);
    } else draw(r.after, r.flagged ? C.warn : C.after, 0, barH);
    g.fillStyle = r.flagged ? C.warn : C.text;
    g.textAlign = 'left';
    const tx = opts.signed ? L + pw + 6 : Math.min(L + pw + 6, zero + Math.max(r.after, r.before ?? 0) * scale + 6);
    g.fillText(hasBefore ? `${opts.fmt(r.before!)}→${opts.fmt(r.after)}` : opts.fmt(r.after), tx, yc);
  });
}
