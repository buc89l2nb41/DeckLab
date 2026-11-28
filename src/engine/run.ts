import { canPlay, endTurn, playCard, startCombat } from './combat';
import { generateMap } from './map';
import { makeRng, pick, pickWeighted, randInt, weighted } from './rng';
import type { Action, CardInst, Content, EncounterDef, RunState } from './types';

export function newRun(seed: number, content: Content, opts: { log?: boolean } = {}): RunState {
  const p = content.params;
  const rngMap = makeRng(seed, 'map');
  const run: RunState = {
    seed,
    content,
    phase: 'map',
    hp: p.startHp,
    maxHp: p.startHp,
    gold: p.startGold,
    deck: p.starterDeck.map((id) => ({ id, up: false })),
    relics: [],
    map: generateMap(rngMap, p.floors),
    node: -1,
    floor: -1,
    combat: null,
    reward: null,
    shop: null,
    treasure: null,
    removeCost: p.removeCost,
    rngMap,
    rngReward: makeRng(seed, 'reward'),
    rngShuffle: makeRng(seed, 'shuffle'),
    rngAi: makeRng(seed, 'ai'),
    rngMisc: makeRng(seed, 'misc'),
    turns: 0,
    fights: [],
    killer: null,
    path: [],
    lastEnc: '',
    offered: [],
    picked: [],
    bought: [],
    log: opts.log ? [] : null,
  };
  if (p.startRelic) gainRelic(run, p.startRelic);
  for (const id of p.extraRelics) if (run.content.relics[id] && !run.relics.includes(id)) gainRelic(run, id);
  return run;
}

function note(run: RunState, text: string) {
  if (run.log) run.log.push(text);
}

export function gainRelic(run: RunState, id: string) {
  run.relics.push(id);
  const h = run.content.relics[id].hook;
  if (h.k === 'maxHp') {
    run.maxHp += h.n;
    run.hp += h.n;
  }
  note(run, `유물: ${run.content.relics[id].name}`);
}

export function reachableNodes(run: RunState): number[] {
  if (run.node < 0) return run.map.nodes.filter((n) => n.col === 0).map((n) => n.id);
  return run.map.nodes[run.node].next;
}

function relicPool(run: RunState) {
  return Object.values(run.content.relics)
    .filter((r) => r.rarity !== 'start' && !run.relics.includes(r.id))
    .map((r) => r.id);
}

function randomRelic(run: RunState) {
  const pool = relicPool(run);
  if (!pool.length) return null;
  const weights: Record<string, number> = {};
  for (const id of pool) {
    const r = run.content.relics[id].rarity;
    weights[id] = r === 'common' ? 6 : r === 'rare' ? 3 : 1;
  }
  return weighted(run.rngMisc, weights);
}

function chooseEncounter(run: RunState, pool: EncounterDef['pool']) {
  const list = run.content.encounters.filter((e) => e.pool === pool && e.id !== run.lastEnc);
  const enc = pick(run.rngMisc, list.length ? list : run.content.encounters.filter((e) => e.pool === pool));
  run.lastEnc = enc.id;
  return enc.id;
}

function rollCards(run: RunState, n: number, elite: boolean) {
  const pool = run.content.rewardPool;
  const out: string[] = [];
  let guard = 0;
  while (out.length < n && guard++ < 100) {
    const rarity = weighted(run.rngReward, elite ? { common: 40, uncommon: 45, rare: 15 } : { common: 62, uncommon: 32, rare: 6 });
    const id = pickWeighted(run.rngReward, pool[rarity], (c) => run.content.cards[c].weight ?? 1);
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

function enterNode(run: RunState, nodeId: number) {
  const node = run.map.nodes[nodeId];
  run.node = nodeId;
  run.floor = node.col;
  run.path.push(nodeId);
  note(run, `${node.col + 1}층: ${node.type}`);
  switch (node.type) {
    case 'fight':
    case 'elite':
    case 'boss': {
      const pool = node.type === 'boss' ? 'boss' : node.type === 'elite' ? 'elite' : node.col < 3 ? 'easy' : 'hard';
      run.combat = startCombat(run, chooseEncounter(run, pool));
      run.phase = 'combat';
      break;
    }
    case 'rest':
      run.phase = 'rest';
      break;
    case 'treasure':
      run.treasure = randomRelic(run);
      run.phase = 'treasure';
      break;
    case 'shop': {
      const items: NonNullable<RunState['shop']>['items'] = [];
      const pool = run.content.rewardPool;
      const used = new Set<string>();
      const add = (rarity: 'common' | 'uncommon' | 'rare', lo: number, hi: number) => {
        const w = (c: string) => run.content.cards[c].weight ?? 1;
        let id = pickWeighted(run.rngMisc, pool[rarity], w);
        let guard = 0;
        while (used.has(id) && guard++ < 20) id = pickWeighted(run.rngMisc, pool[rarity], w);
        used.add(id);
        items.push({ kind: 'card', id, price: randInt(run.rngMisc, lo, hi), sold: false });
      };
      add('common', 48, 56);
      add('common', 48, 56);
      add('uncommon', 70, 80);
      add('uncommon', 70, 80);
      add('rare', 140, 160);
      for (let i = 0; i < 2; i++) {
        const id = randomRelic(run);
        if (id && !items.some((x) => x.id === id)) items.push({ kind: 'relic', id, price: randInt(run.rngMisc, 140, 170), sold: false });
      }
      run.shop = { items, removeUsed: false };
      run.phase = 'shop';
      break;
    }
  }
}

function finishCombat(run: RunState) {
  const c = run.combat!;
  const node = run.map.nodes[run.node];
  run.turns += c.turn;
  run.fights.push({ enemies: c.enemies.map((e) => e.def), dmg: c.enemies.map((e) => e.dmgDealt), floor: node.col, type: node.type });
  run.hp = Math.max(0, c.player.hp);
  if (c.over === 'lost') {
    run.phase = 'lost';
    if (!run.killer) run.killer = c.enemies.find((e) => e.hp > 0)?.def ?? c.enemies[0].def;
    run.combat = null;
    return;
  }
  for (const id of run.relics) {
    const h = run.content.relics[id].hook;
    if (h.k === 'healAfterCombat') run.hp = Math.min(run.maxHp, run.hp + h.n);
  }
  run.combat = null;
  if (node.type === 'boss') {
    run.phase = 'won';
    return;
  }
  const elite = node.type === 'elite';
  let gold = elite ? randInt(run.rngReward, 28, 36) : randInt(run.rngReward, 12, 20);
  for (const id of run.relics) {
    const h = run.content.relics[id].hook;
    if (h.k === 'goldPct') gold = Math.floor((gold * (100 + h.pct)) / 100);
  }
  run.gold += gold;
  const relic = elite ? randomRelic(run) : null;
  if (relic) gainRelic(run, relic);
  const cards = rollCards(run, 3, elite);
  run.offered.push(...cards);
  run.reward = { cards, gold, relic };
  run.phase = 'reward';
}

export function upgradable(run: RunState, inst: CardInst) {
  return !inst.up && !!run.content.cards[inst.id].up;
}

export function restCanHeal(run: RunState) {
  return !run.relics.some((id) => {
    const h = run.content.relics[id].hook;
    return h.k === 'maxEnergy' && h.noRestHeal;
  });
}

export function legalActions(run: RunState): Action[] {
  const out: Action[] = [];
  switch (run.phase) {
    case 'map':
      for (const node of reachableNodes(run)) out.push({ t: 'travel', node });
      break;
    case 'combat': {
      const c = run.combat!;
      for (let i = 0; i < c.hand.length; i++) {
        if (!canPlay(run.content, c, i)) continue;
        if (run.content.cards[c.hand[i].id].target === 'enemy') {
          c.enemies.forEach((e, j) => {
            if (e.hp > 0) out.push({ t: 'play', hand: i, target: j });
          });
        } else out.push({ t: 'play', hand: i, target: -1 });
      }
      out.push({ t: 'end' });
      break;
    }
    case 'reward':
      run.reward!.cards.forEach((_, i) => out.push({ t: 'pick', i }));
      out.push({ t: 'skip' });
      break;
    case 'rest':
      if (restCanHeal(run)) out.push({ t: 'heal' });
      run.deck.forEach((d, i) => {
        if (upgradable(run, d)) out.push({ t: 'upgrade', deck: i });
      });
      out.push({ t: 'leave' });
      break;
    case 'shop': {
      const s = run.shop!;
      s.items.forEach((it, i) => {
        if (!it.sold && it.price <= run.gold) out.push({ t: 'buy', i });
      });
      if (!s.removeUsed && run.gold >= run.removeCost) run.deck.forEach((_, i) => out.push({ t: 'remove', deck: i }));
      out.push({ t: 'leave' });
      break;
    }
    case 'treasure':
      out.push({ t: 'leave' });
      break;
  }
  return out;
}

export function act(run: RunState, a: Action) {
  switch (a.t) {
    case 'travel':
      if (run.phase !== 'map' || !reachableNodes(run).includes(a.node)) return false;
      enterNode(run, a.node);
      return true;
    case 'play': {
      if (run.phase !== 'combat') return false;
      const ok = playCard(run, run.combat!, a.hand, a.target);
      if (run.combat!.over) finishCombat(run);
      return ok;
    }
    case 'end':
      if (run.phase !== 'combat') return false;
      endTurn(run, run.combat!);
      if (run.combat!.over) finishCombat(run);
      return true;
    case 'pick': {
      if (run.phase !== 'reward') return false;
      const id = run.reward!.cards[a.i];
      run.deck.push({ id, up: false });
      run.picked.push(id);
      note(run, `카드 획득: ${run.content.cards[id].name}`);
      run.reward = null;
      run.phase = 'map';
      return true;
    }
    case 'skip':
      if (run.phase !== 'reward') return false;
      run.reward = null;
      run.phase = 'map';
      return true;
    case 'heal':
      if (run.phase !== 'rest' || !restCanHeal(run)) return false;
      run.hp = Math.min(run.maxHp, run.hp + Math.floor((run.maxHp * run.content.params.restHealPct) / 100));
      run.phase = 'map';
      return true;
    case 'upgrade': {
      if (run.phase !== 'rest') return false;
      const d = run.deck[a.deck];
      if (!d || !upgradable(run, d)) return false;
      d.up = true;
      run.phase = 'map';
      return true;
    }
    case 'buy': {
      if (run.phase !== 'shop') return false;
      const it = run.shop!.items[a.i];
      if (!it || it.sold || it.price > run.gold) return false;
      run.gold -= it.price;
      it.sold = true;
      if (it.kind === 'card') {
        run.deck.push({ id: it.id, up: false });
        run.bought.push(it.id);
      } else gainRelic(run, it.id);
      return true;
    }
    case 'remove': {
      if (run.phase !== 'shop' || run.shop!.removeUsed || run.gold < run.removeCost) return false;
      if (!run.deck[a.deck]) return false;
      run.gold -= run.removeCost;
      run.removeCost += 25;
      run.deck.splice(a.deck, 1);
      run.shop!.removeUsed = true;
      return true;
    }
    case 'leave':
      if (run.phase === 'rest' || run.phase === 'shop') {
        run.shop = null;
        run.phase = 'map';
        return true;
      }
      if (run.phase === 'treasure') {
        if (run.treasure) gainRelic(run, run.treasure);
        run.treasure = null;
        run.phase = 'map';
        return true;
      }
      return false;
  }
  return false;
}

export function isOver(run: RunState) {
  return run.phase === 'won' || run.phase === 'lost';
}
