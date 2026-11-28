// The jar: a population of greedy bots with different deckbuilding tastes (genomes).
// A worker plays `runsEach` runs per genome and returns, per genome, wins and the families
// of the decks it ended with, plus co-occurrence counts of items (reward cards and relics)
// in final decks, from which combos are found.

import { greedyBot } from '../engine/bots';
import type { Genome } from '../engine/bots';
import { buildContent } from '../engine/content';
import type { Patch } from '../engine/content';
import { cardFamily, FAMILIES } from '../engine/families';
import { makeRng, rand } from '../engine/rng';
import type { Rng } from '../engine/rng';
import { act, isOver, newRun } from '../engine/run';
import type { Content, CustomSet } from '../engine/types';
import { MAX_STEPS } from './sim';

export interface GenomeResult {
  runs: number;
  wins: number;
  floorSum: number;
  /** sum over runs of non-starter cards per family in the final deck */
  fam: number[];
  /** a deck it won with (or the last deck it had) */
  example: { cards: string[]; relics: string[]; win: boolean } | null;
}

export interface PairStats {
  n: number;
  runs: number;
  wins: number;
  itemRuns: number[];
  itemWins: number[];
  pairRuns: number[];
  pairWins: number[];
}

/** items that can make combos: cards that appear as rewards, and relics other than the starting one */
export function itemList(content: Content): string[] {
  const cards = content.cardIds.filter((id) => ['common', 'uncommon', 'rare'].includes(content.cards[id].rarity));
  const relics = Object.keys(content.relics).filter((id) => content.relics[id].rarity !== 'start');
  return [...cards, ...relics.map((id) => `r:${id}`)];
}

export function pairIndex(n: number, i: number, j: number) {
  if (i > j) [i, j] = [j, i];
  return i * n - (i * (i + 1)) / 2 + (j - i - 1);
}

export function emptyPairs(n: number): PairStats {
  const z = (k: number) => new Array(k).fill(0);
  return { n, runs: 0, wins: 0, itemRuns: z(n), itemWins: z(n), pairRuns: z((n * (n - 1)) / 2), pairWins: z((n * (n - 1)) / 2) };
}

export function mergePairs(into: PairStats, a: PairStats) {
  into.runs += a.runs;
  into.wins += a.wins;
  for (let i = 0; i < a.n; i++) {
    into.itemRuns[i] += a.itemRuns[i];
    into.itemWins[i] += a.itemWins[i];
  }
  for (let k = 0; k < a.pairRuns.length; k++) {
    into.pairRuns[k] += a.pairRuns[k];
    into.pairWins[k] += a.pairWins[k];
  }
}

export interface PopJob {
  patch: Patch;
  set: CustomSet;
  genomes: Genome[];
  runsEach: number;
  seedBase: number;
  /** index of genomes[0] in the whole population (for seeds) */
  offset: number;
}

export function simulatePopulation(job: PopJob) {
  const content = buildContent(job.patch, job.set);
  const items = itemList(content);
  const idx = new Map(items.map((id, i) => [id, i]));
  const pairs = emptyPairs(items.length);
  const results: GenomeResult[] = [];
  job.genomes.forEach((g, gi) => {
    const res: GenomeResult = { runs: 0, wins: 0, floorSum: 0, fam: FAMILIES.map(() => 0), example: null };
    for (let k = 0; k < job.runsEach; k++) {
      const seed = job.seedBase + (job.offset + gi) * job.runsEach + k;
      const run = newRun(seed, content);
      const bot = greedyBot(seed, g);
      let steps = 0;
      while (!isOver(run) && steps++ < MAX_STEPS) if (!act(run, bot.decide(run))) break;
      const win = run.phase === 'won';
      res.runs++;
      if (win) res.wins++;
      res.floorSum += Math.max(0, run.floor) + 1;
      const cards = run.deck.filter((d) => idx.has(d.id)).map((d) => d.id);
      for (const id of cards) res.fam[FAMILIES.indexOf(cardFamily(content.cards[id]))]++;
      const relics = run.relics.filter((id) => idx.has(`r:${id}`));
      if (!res.example || (win && !res.example.win)) res.example = { cards, relics, win };
      // co-occurrence: each distinct item counted once per run
      const present = [...new Set([...cards.map((id) => idx.get(id)!), ...relics.map((id) => idx.get(`r:${id}`)!)])].sort((a, b) => a - b);
      pairs.runs++;
      if (win) pairs.wins++;
      for (let a = 0; a < present.length; a++) {
        pairs.itemRuns[present[a]]++;
        if (win) pairs.itemWins[present[a]]++;
        for (let b = a + 1; b < present.length; b++) {
          const p = pairIndex(items.length, present[a], present[b]);
          pairs.pairRuns[p]++;
          if (win) pairs.pairWins[p]++;
        }
      }
    }
    results.push(res);
  });
  return { results, pairs };
}

// ---------------------------------------------------------------------------
// genome operations (deterministic, from a seeded stream)

function gauss(r: Rng) {
  const u = Math.max(1e-9, rand(r));
  const v = rand(r);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function randomGenome(r: Rng, items: string[]): Genome {
  const g: Genome = { card: {}, relic: {}, risk: gauss(r) * 2, skip: gauss(r), focus: rand(r) * 2 };
  for (const id of items) {
    if (id.startsWith('r:')) g.relic[id.slice(2)] = gauss(r) * 1.5;
    else g.card[id] = gauss(r) * 1.8;
  }
  return g;
}

export function childOf(r: Rng, a: Genome, b: Genome, rate = 0.22, size = 1.1): Genome {
  const mix = (x: number, y: number) => {
    let v = rand(r) < 0.5 ? x : y;
    if (rand(r) < rate) v += gauss(r) * size;
    return v;
  };
  const g: Genome = { card: {}, relic: {}, risk: clamp(mix(a.risk, b.risk), -8, 8), skip: clamp(mix(a.skip, b.skip), -4, 4), focus: clamp(mix(a.focus, b.focus), 0, 3) };
  for (const k of Object.keys(a.card)) g.card[k] = clamp(mix(a.card[k] ?? 0, b.card[k] ?? 0), -8, 8);
  for (const k of Object.keys(a.relic)) g.relic[k] = clamp(mix(a.relic[k] ?? 0, b.relic[k] ?? 0), -8, 8);
  return g;
}

export function jarRng(seed: number) {
  return makeRng(seed, 'jar');
}

// ---------------------------------------------------------------------------
// shared by the jar screen and scripts/jar.ts (so Node reproduces the browser's numbers)

import { ciProp } from './stats';

export const POP = 32;
export const ELITE = 6;

export interface Scored {
  g: Genome;
  res: GenomeResult;
  win: number;
}

/** best first; ties broken by floors reached */
export function rank(genomes: Genome[], results: GenomeResult[]): Scored[] {
  return genomes
    .map((g, i) => ({ g, res: results[i], win: results[i].wins / Math.max(1, results[i].runs) }))
    .sort((a, b) => b.win - a.win || b.res.floorSum - a.res.floorSum);
}

/** keep the best ELITE, fill the rest with children of two random parents from the top half */
export function nextGeneration(r: Rng, ranked: Scored[]): Genome[] {
  const top = ranked.slice(0, ranked.length / 2).map((s) => s.g);
  const next = ranked.slice(0, ELITE).map((s) => s.g);
  while (next.length < ranked.length) {
    const a = top[Math.floor(rand(r) * top.length)];
    const b = top[Math.floor(rand(r) * top.length)];
    next.push(childOf(r, a, b));
  }
  return next;
}

export interface Combo {
  a: string;
  b: string;
  lift: number; // %p above what the two items give separately (additive expectation)
  ci: number;
  wr: number;
  n: number;
  gen: number;
  hidden: boolean; // both items alone are within +1%p of the average
}

export const COMBO_MIN_RUNS = 60;
export const COMBO_LIFT = 8;

/** updates known combos in place and returns the newly found ones */
export function findCombos(p: PairStats, items: string[], known: Combo[], gen: number): Combo[] {
  if (p.runs < 200) return [];
  const base = p.wins / p.runs;
  const n = items.length;
  const byKey = new Map(known.map((d) => [`${d.a}|${d.b}`, d]));
  const fresh: Combo[] = [];
  for (let i = 0; i < n; i++) {
    if (p.itemRuns[i] < COMBO_MIN_RUNS) continue;
    const wa = p.itemWins[i] / p.itemRuns[i];
    for (let j = i + 1; j < n; j++) {
      if (p.itemRuns[j] < COMBO_MIN_RUNS) continue;
      const k = pairIndex(n, i, j);
      const runs = p.pairRuns[k];
      if (runs < COMBO_MIN_RUNS) continue;
      const wr = p.pairWins[k] / runs;
      const wb = p.itemWins[j] / p.itemRuns[j];
      const lift = (wr - (wa + wb - base)) * 100;
      const ci = ciProp(wr, runs) * 100;
      const hidden = (wa - base) * 100 <= 1 && (wb - base) * 100 <= 1;
      const old = byKey.get(`${items[i]}|${items[j]}`);
      if (old) Object.assign(old, { lift, ci, wr, n: runs, hidden });
      else if (lift >= COMBO_LIFT && lift - ci > 0) {
        const d: Combo = { a: items[i], b: items[j], lift, ci, wr, n: runs, gen, hidden };
        known.push(d);
        fresh.push(d);
      }
    }
  }
  return fresh;
}

export function seedBaseFor(jarSeed: number, gen: number) {
  return 1_000_000 * jarSeed + gen * 10_000;
}
