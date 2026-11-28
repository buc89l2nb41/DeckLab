// Deterministic RNG (sfc32) with independent streams per purpose.
// The state is four uint32 numbers so it can be copied cheaply (bots clone combat states).

export interface Rng {
  a: number;
  b: number;
  c: number;
  d: number;
}

function splitmix(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
    return (z ^ (z >>> 16)) >>> 0;
  };
}

function hashString(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function makeRng(seed: number, stream: string): Rng {
  const next = splitmix((seed >>> 0) ^ hashString(stream));
  const r: Rng = { a: next(), b: next(), c: next(), d: next() };
  for (let i = 0; i < 12; i++) nextU32(r);
  return r;
}

export function nextU32(r: Rng) {
  const t = (((r.a + r.b) >>> 0) + r.d) >>> 0;
  r.d = (r.d + 1) >>> 0;
  r.a = r.b ^ (r.b >>> 9);
  r.b = (r.c + (r.c << 3)) >>> 0;
  r.c = ((r.c << 21) | (r.c >>> 11)) >>> 0;
  r.c = (r.c + t) >>> 0;
  return t;
}

/** float in [0, 1) */
export function rand(r: Rng) {
  return nextU32(r) / 4294967296;
}

/** integer in [lo, hi] inclusive */
export function randInt(r: Rng, lo: number, hi: number) {
  return lo + Math.floor(rand(r) * (hi - lo + 1));
}

export function pick<T>(r: Rng, items: readonly T[]): T {
  return items[Math.floor(rand(r) * items.length)];
}

/** like pick, but by weight (equal weights give exactly the same choice as pick) */
export function pickWeighted<T>(r: Rng, items: readonly T[], w: (t: T) => number): T {
  let total = 0;
  for (const t of items) total += Math.max(0, w(t));
  if (total <= 0) return pick(r, items);
  let x = rand(r) * total;
  for (const t of items) {
    x -= Math.max(0, w(t));
    if (x < 0) return t;
  }
  return items[items.length - 1];
}

export function shuffle<T>(r: Rng, items: T[]) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rand(r) * (i + 1));
    const tmp = items[i];
    items[i] = items[j];
    items[j] = tmp;
  }
  return items;
}

export function weighted<T extends string>(r: Rng, weights: Partial<Record<T, number>>, exclude?: T): T {
  let total = 0;
  for (const k in weights) if (k !== exclude) total += weights[k as T] ?? 0;
  let x = rand(r) * total;
  let last = '' as T;
  for (const k in weights) {
    if (k === exclude) continue;
    last = k as T;
    x -= weights[k as T] ?? 0;
    if (x < 0) return k as T;
  }
  return last;
}

export function cloneRng(r: Rng): Rng {
  return { a: r.a, b: r.b, c: r.c, d: r.d };
}
