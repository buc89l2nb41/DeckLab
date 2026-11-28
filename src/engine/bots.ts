import { cardView, cloneCombat, intentDamage, playCard } from './combat';
import { makeRng, rand } from './rng';
import type { Rng } from './rng';
import { legalActions, reachableNodes, restCanHeal, upgradable } from './run';
import type { Action, CardDef, CombatState, Content, Effect, RunState } from './types';
import { cardFamily } from './families';

export type BotId = 'greedy' | 'random';

export interface Bot {
  id: BotId;
  decide(run: RunState): Action;
}

// ---------------------------------------------------------------------------
// Random bot: plays random playable cards until it can't (it never ends a turn early),
// takes random paths, random card picks (or skips), random shop/rest choices.
// ---------------------------------------------------------------------------

export function randomBot(seed: number): Bot {
  const r = makeRng(seed, 'bot-random');
  return {
    id: 'random',
    decide(run) {
      const acts = legalActions(run);
      if (run.phase === 'combat') {
        const plays = acts.filter((a) => a.t === 'play');
        if (plays.length) return plays[Math.floor(rand(r) * plays.length)];
        return { t: 'end' };
      }
      return acts[Math.floor(rand(r) * acts.length)];
    },
  };
}

// ---------------------------------------------------------------------------
// Greedy bot: one-step lookahead in combat with a state score function,
// heuristic card values for rewards/shop, simple path rules.
// ---------------------------------------------------------------------------

export function scoreCombat(content: Content, c: CombatState) {
  const p = c.player;
  if (c.over === 'lost' || p.hp <= 0) return -1e6;
  if (c.over === 'won') return 1e5 + p.hp * 10;
  let incoming = 0;
  let enemyHp = 0;
  let s = 0;
  for (const e of c.enemies) {
    if (e.hp <= 0) continue;
    incoming += intentDamage(content, c, e).total;
    enemyHp += e.hp;
    const cor = e.st.corrode ?? 0;
    s += Math.min(cor * (cor + 1) * 0.5, e.hp) * 0.9;
    s += (e.st.vuln ?? 0) * 2.2 + (e.st.weak ?? 0) * 1.6;
    s -= (e.st.str ?? 0) * 2.5;
    s -= e.block * 0.3;
  }
  const alive = c.enemies.filter((e) => e.hp > 0).length;
  const loss = Math.max(0, incoming - p.block);
  s -= loss * 1.6;
  s += p.hp * 1.4;
  s -= enemyHp * 1.0;
  s -= alive * 8;
  const st = p.st;
  s += (st.str ?? 0) * 5 + (st.dex ?? 0) * 4 + (st.reflux ?? 0) * 3.5 + (st.philo ?? 0) * 14 + (st.catalyst ?? 0) * 5 + (st.thorns ?? 0) * 1.5;
  s -= (st.weak ?? 0) * 1.5 + (st.vuln ?? 0) * 2 + (st.corrode ?? 0) * 1.5;
  // energy is worth something only if there are cards to spend it on
  let handCost = 0;
  let playable = 0;
  for (const inst of c.hand) {
    const v = cardView(content, inst);
    if (v.cost >= 0) {
      handCost += v.cost;
      playable++;
    }
  }
  s += Math.min(c.energy, handCost) * 3 + playable * 1.2;
  return s;
}

function bestCombatAction(run: RunState): Action {
  const c = run.combat!;
  const content = run.content;
  let best: Action = { t: 'end' };
  let bestScore = scoreCombat(content, c) + 0.01;
  const fake = { ...run, killer: null } as RunState;
  for (let i = 0; i < c.hand.length; i++) {
    const v = cardView(content, c.hand[i]);
    if (v.cost < 0 || v.cost > c.energy) continue;
    const targets = v.def.target === 'enemy' ? c.enemies.map((e, j) => (e.hp > 0 ? j : -1)).filter((j) => j >= 0) : [-1];
    for (const t of targets) {
      const sim = cloneCombat(c);
      fake.combat = sim;
      playCard(fake, sim, i, t);
      // a draw inside the clone reveals hidden cards; score uses it anyway (small cheat, same for every option)
      const sc = scoreCombat(content, sim);
      if (sc > bestScore) {
        bestScore = sc;
        best = { t: 'play', hand: i, target: t };
      }
    }
  }
  return best;
}

function fxValue(fx: Effect, target: CardDef['target']) {
  const aoe = target === 'all' ? 1.7 : 1;
  switch (fx.k) {
    case 'dmg':
      return fx.n * (fx.times ?? 1) * aoe * (1 + (fx.times ?? 1) * 0.04);
    case 'block':
      return fx.n * 1.1;
    case 'draw':
      return fx.n * 4.5;
    case 'energy':
      return fx.n * 6;
    case 'apply':
      if (fx.s === 'corrode') return fx.n * 1.7 * aoe;
      if (fx.s === 'vuln') return fx.n * 3 * aoe;
      if (fx.s === 'weak') return fx.n * 2.4 * aoe;
      return fx.n;
    case 'self':
      if (fx.s === 'str') return fx.n * 9;
      if (fx.s === 'dex') return fx.n * 8;
      if (fx.s === 'reflux') return fx.n * 4.5;
      if (fx.s === 'philo') return 30;
      if (fx.s === 'catalyst') return 12;
      if (fx.s === 'thorns') return fx.n * 2;
      return fx.n;
    case 'heal':
      return fx.n * 1.2;
    case 'loseHp':
      return -fx.n * 1.2;
    case 'dmgPer':
      return fx.per * 4;
    case 'dmgBlock':
      return 9;
    case 'double':
      return 10;
  }
}

export function cardValue(content: Content, id: string, up = false) {
  const v = cardView(content, { id, up });
  if (v.cost < 0) return -20;
  let raw = 0;
  for (const fx of v.fx) raw += fxValue(fx, v.def.target);
  if (v.exhaust && v.def.type !== 'power') raw *= 0.75;
  const cost = Math.max(v.cost, 0.5);
  return raw / cost + (v.cost === 0 ? 2 : 0);
}

function deckNeeds(run: RunState, id: string) {
  const content = run.content;
  const def = content.cards[id];
  let block = 0;
  let attack = 0;
  for (const d of run.deck) {
    const t = content.cards[d.id];
    if (t.fx.some((f) => f.k === 'block')) block++;
    if (t.type === 'attack') attack++;
  }
  let bonus = 0;
  if (def.fx.some((f) => f.k === 'block') && block / run.deck.length < 0.3) bonus += 1.5;
  if (def.type === 'attack' && attack / run.deck.length < 0.4) bonus += 1.5;
  if (def.type === 'power') bonus += run.deck.filter((d) => content.cards[d.id].type === 'power').length < 3 ? 1 : -2;
  return bonus;
}

const PICK_THRESHOLD = 6.5;

/**
 * Deckbuilding taste for the greedy bot (the jar evolves these).
 * card / relic: extra value per id; risk: liking for elites; skip: pickiness;
 * focus: bonus for cards of a family the deck already leans to.
 */
export interface Genome {
  card: Record<string, number>;
  relic: Record<string, number>;
  risk: number;
  skip: number;
  focus: number;
}

function familyBonus(run: RunState, id: string, focus: number) {
  if (!focus) return 0;
  const content = run.content;
  const fam = cardFamily(content.cards[id]);
  let same = 0;
  let total = 0;
  for (const d of run.deck) {
    const c = content.cards[d.id];
    if (c.rarity === 'starter' || c.type === 'junk') continue;
    total++;
    if (cardFamily(c) === fam) same++;
  }
  return total ? (focus * same) / Math.max(3, total) * 3 : 0;
}

export function greedyBot(seed: number, g?: Genome): Bot {
  const r: Rng = makeRng(seed, 'bot-greedy');
  const taste = (run: RunState, id: string) => (g ? (g.card[id] ?? 0) + familyBonus(run, id, g.focus) : 0);
  return {
    id: 'greedy',
    decide(run) {
      const content = run.content;
      switch (run.phase) {
        case 'combat':
          return bestCombatAction(run);
        case 'map': {
          const ratio = run.hp / run.maxHp;
          let best = -Infinity;
          let pickNode = reachableNodes(run)[0];
          for (const id of reachableNodes(run)) {
            const n = run.map.nodes[id];
            let s = rand(r) * 0.5;
            if (n.type === 'fight') s += 3;
            if (n.type === 'elite') s += (ratio > 0.7 ? 6 : -6) + (g?.risk ?? 0);
            if (n.type === 'rest') s += (1 - ratio) * 12;
            if (n.type === 'shop') s += run.gold >= 140 ? 5 : run.gold >= 80 ? 2 : -1;
            if (n.type === 'treasure') s += 8;
            if (s > best) {
              best = s;
              pickNode = id;
            }
          }
          return { t: 'travel', node: pickNode };
        }
        case 'reward': {
          const cards = run.reward!.cards;
          let best = -1;
          let bestV = PICK_THRESHOLD + Math.max(0, run.deck.length - 18) * 0.4 + (g?.skip ?? 0);
          cards.forEach((id, i) => {
            const v = cardValue(content, id) + deckNeeds(run, id) + taste(run, id);
            if (v > bestV) {
              bestV = v;
              best = i;
            }
          });
          return best >= 0 ? { t: 'pick', i: best } : { t: 'skip' };
        }
        case 'rest': {
          if (restCanHeal(run) && run.hp / run.maxHp < 0.6) return { t: 'heal' };
          let best = -1;
          let gain = -Infinity;
          run.deck.forEach((d, i) => {
            if (!upgradable(run, d)) return;
            const g = cardValue(content, d.id, true) - cardValue(content, d.id, false);
            if (g > gain) {
              gain = g;
              best = i;
            }
          });
          if (best >= 0) return { t: 'upgrade', deck: best };
          return restCanHeal(run) ? { t: 'heal' } : { t: 'leave' };
        }
        case 'shop': {
          const s = run.shop!;
          // relic first, then card removal of a basic attack, then a good card
          let relic = s.items.findIndex((it) => it.kind === 'relic' && !it.sold && it.price <= run.gold);
          if (g && relic >= 0) {
            // with a genome: the most liked affordable relic, unless all are disliked
            let bestR = -Infinity;
            relic = -1;
            s.items.forEach((it, i) => {
              if (it.kind !== 'relic' || it.sold || it.price > run.gold) return;
              const v = g.relic[it.id] ?? 0;
              if (v > -2 && v > bestR) {
                bestR = v;
                relic = i;
              }
            });
          }
          if (relic >= 0) return { t: 'buy', i: relic };
          if (!s.removeUsed && run.gold >= run.removeCost) {
            const idx = run.deck.findIndex((d) => !d.up && content.cards[d.id].rarity === 'starter' && content.cards[d.id].type === 'attack');
            if (idx >= 0) return { t: 'remove', deck: idx };
          }
          let best = -1;
          let bestV = PICK_THRESHOLD + 1.5;
          s.items.forEach((it, i) => {
            if (it.kind !== 'card' || it.sold || it.price > run.gold) return;
            const v = cardValue(content, it.id) + deckNeeds(run, it.id) + taste(run, it.id);
            if (v > bestV) {
              bestV = v;
              best = i;
            }
          });
          return best >= 0 ? { t: 'buy', i: best } : { t: 'leave' };
        }
        case 'treasure':
          return { t: 'leave' };
        default:
          return { t: 'leave' };
      }
    },
  };
}

export function makeBot(id: BotId, seed: number, genome?: Genome): Bot {
  return id === 'greedy' ? greedyBot(seed, genome) : randomBot(seed);
}
