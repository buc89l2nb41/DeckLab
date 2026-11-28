import { makeBot } from '../engine/bots';
import type { BotId } from '../engine/bots';
import { buildContent } from '../engine/content';
import type { Patch } from '../engine/content';
import { act, isOver, newRun } from '../engine/run';
import type { Content, CustomSet, RunState } from '../engine/types';

export const MAX_STEPS = 6000;
export const TURN_BINS = 24; // histogram of total combat turns, bin width 4
export const TURN_BIN_W = 4;

export interface Agg {
  runs: number;
  wins: number;
  floors: number; // number of floors (columns)
  reach: number[]; // runs that entered floor f
  deaths: number[]; // runs that died on floor f
  turnHist: number[];
  turnSum: number;
  turnSumWin: number;
  floorSum: number;
  hpLeftWinSum: number;
  // per card (content.cardIds order)
  offered: number[];
  picked: number[];
  inDeck: number[];
  inDeckWins: number[];
  // per enemy (content.enemyIds order)
  fights: number[];
  dmg: number[];
  kills: number[];
  /** per floor and node type (index floor * NODE_TYPES.length + type): runs that entered / died there */
  nodeEnter: number[];
  nodeDeath: number[];
  ms: number;
}

export const NODE_TYPES = ['fight', 'elite', 'rest', 'shop', 'treasure', 'boss'] as const;

export function emptyAgg(content: Content): Agg {
  const nc = content.cardIds.length;
  const ne = content.enemyIds.length;
  const f = content.params.floors;
  const z = (n: number) => new Array(n).fill(0);
  return {
    runs: 0, wins: 0, floors: f, reach: z(f), deaths: z(f), turnHist: z(TURN_BINS), turnSum: 0, turnSumWin: 0, floorSum: 0, hpLeftWinSum: 0,
    offered: z(nc), picked: z(nc), inDeck: z(nc), inDeckWins: z(nc), fights: z(ne), dmg: z(ne), kills: z(ne), nodeEnter: z(f * NODE_TYPES.length), nodeDeath: z(f * NODE_TYPES.length), ms: 0,
  };
}

export function mergeAgg(into: Agg, a: Agg) {
  into.runs += a.runs;
  into.wins += a.wins;
  into.turnSum += a.turnSum;
  into.turnSumWin += a.turnSumWin;
  into.floorSum += a.floorSum;
  into.hpLeftWinSum += a.hpLeftWinSum;
  into.ms += a.ms;
  const keys = ['reach', 'deaths', 'turnHist', 'offered', 'picked', 'inDeck', 'inDeckWins', 'fights', 'dmg', 'kills', 'nodeEnter', 'nodeDeath'] as const;
  for (const k of keys) for (let i = 0; i < a[k].length; i++) into[k][i] += a[k][i];
}

export function playRun(content: Content, seed: number, bot: BotId, log = false): RunState {
  const run = newRun(seed, content, { log });
  const b = makeBot(bot, seed);
  let steps = 0;
  while (!isOver(run) && steps++ < MAX_STEPS) {
    const a = b.decide(run);
    if (!act(run, a)) {
      // a bot proposed an illegal action: count as a loss to keep the run finite
      run.phase = 'lost';
      break;
    }
  }
  if (!isOver(run)) run.phase = 'lost';
  return run;
}

export function addRun(agg: Agg, content: Content, run: RunState) {
  const cardIdx = new Map(content.cardIds.map((id, i) => [id, i]));
  const enemyIdx = new Map(content.enemyIds.map((id, i) => [id, i]));
  const win = run.phase === 'won';
  agg.runs++;
  if (win) agg.wins++;
  const last = Math.max(0, run.floor);
  for (let f = 0; f <= last && f < agg.floors; f++) agg.reach[f]++;
  if (!win) agg.deaths[last]++;
  const nt = NODE_TYPES.length;
  for (const id of run.path) {
    const n = run.map.nodes[id];
    agg.nodeEnter[n.col * nt + NODE_TYPES.indexOf(n.type)]++;
  }
  if (!win && run.path.length) {
    const n = run.map.nodes[run.path[run.path.length - 1]];
    agg.nodeDeath[n.col * nt + NODE_TYPES.indexOf(n.type)]++;
  }
  agg.turnHist[Math.min(TURN_BINS - 1, Math.floor(run.turns / TURN_BIN_W))]++;
  agg.turnSum += run.turns;
  if (win) {
    agg.turnSumWin += run.turns;
    agg.hpLeftWinSum += run.hp;
  }
  agg.floorSum += last + 1;
  for (const id of run.offered) agg.offered[cardIdx.get(id)!]++;
  for (const id of run.picked) agg.picked[cardIdx.get(id)!]++;
  const seen = new Set(run.deck.map((d) => d.id));
  for (const id of seen) {
    const i = cardIdx.get(id)!;
    agg.inDeck[i]++;
    if (win) agg.inDeckWins[i]++;
  }
  for (const fight of run.fights) {
    fight.enemies.forEach((id, k) => {
      const i = enemyIdx.get(id)!;
      agg.fights[i]++;
      agg.dmg[i] += fight.dmg[k];
    });
  }
  if (!win && run.killer) agg.kills[enemyIdx.get(run.killer)!]++;
}

export function simulate(patch: Patch, bot: BotId, seedStart: number, count: number, onProgress?: (agg: Agg) => void, every = 100, set?: CustomSet): Agg {
  const content = buildContent(patch, set);
  const agg = emptyAgg(content);
  const t0 = performance.now();
  for (let i = 0; i < count; i++) {
    const run = playRun(content, seedStart + i, bot);
    addRun(agg, content, run);
    if (onProgress && (i + 1) % every === 0) {
      agg.ms = performance.now() - t0;
      onProgress(agg);
    }
  }
  agg.ms = performance.now() - t0;
  return agg;
}

// ---------------------------------------------------------------------------
// Analysis: derived numbers and outlier flags
// ---------------------------------------------------------------------------

export interface CardStat {
  id: string;
  name: string;
  rarity: string;
  inDeck: number;
  winWith: number;
  winWithout: number;
  delta: number; // percentage points
  pickRate: number;
  offered: number;
}

export interface EnemyStat {
  id: string;
  name: string;
  tier: string;
  fights: number;
  dmgPerFight: number;
  killShare: number; // share of all deaths
  kills: number;
}

export interface Summary {
  runs: number;
  winRate: number;
  avgTurns: number;
  avgFloors: number;
  survival: number[]; // fraction reaching floor f
  cards: CardStat[];
  enemies: EnemyStat[];
  flagCard: CardStat | null;
  flagEnemy: EnemyStat | null;
}

export function summarize(content: Content, a: Agg): Summary {
  const runs = Math.max(1, a.runs);
  const cards: CardStat[] = content.cardIds.map((id, i) => {
    const def = content.cards[id];
    const withN = a.inDeck[i];
    const withoutN = a.runs - withN;
    const winWith = withN ? a.inDeckWins[i] / withN : 0;
    const winWithout = withoutN ? (a.wins - a.inDeckWins[i]) / withoutN : 0;
    return {
      id, name: def.name, rarity: def.rarity, inDeck: withN, winWith, winWithout,
      delta: withN && withoutN ? (winWith - winWithout) * 100 : 0,
      pickRate: a.offered[i] ? a.picked[i] / a.offered[i] : 0,
      offered: a.offered[i],
    };
  }).filter((c) => c.rarity !== 'special');
  const deaths = Math.max(1, a.runs - a.wins);
  const enemies: EnemyStat[] = content.enemyIds.map((id, i) => ({
    id, name: content.enemies[id].name, tier: content.enemies[id].tier, fights: a.fights[i],
    dmgPerFight: a.fights[i] ? a.dmg[i] / a.fights[i] : 0,
    killShare: a.kills[i] / deaths,
    kills: a.kills[i],
  }));
  const minDeck = a.runs * 0.03;
  const candidates = cards.filter((c) => c.rarity !== 'starter' && c.inDeck >= minDeck);
  const flagCard = candidates.length ? candidates.reduce((x, y) => (y.delta > x.delta ? y : x)) : null;
  // enemy flag: normal enemy whose damage per fight is furthest above the normal-tier median
  const normals = enemies.filter((e) => e.tier === 'normal' && e.fights > 0);
  const med = median(normals.map((e) => e.dmgPerFight));
  const flagEnemy = normals.length ? normals.reduce((x, y) => (y.dmgPerFight / med > x.dmgPerFight / med ? y : x)) : null;
  return {
    runs: a.runs,
    winRate: a.wins / runs,
    avgTurns: a.turnSum / runs,
    avgFloors: a.floorSum / runs,
    survival: a.reach.map((n) => n / runs),
    cards,
    enemies,
    flagCard: flagCard && flagCard.delta > 0 ? flagCard : null,
    flagEnemy,
  };
}

function median(xs: number[]) {
  if (!xs.length) return 1;
  const s = xs.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
