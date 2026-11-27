import { cloneRng, rand, randInt, shuffle, weighted } from './rng';
import type { CardDef, CardInst, CombatState, Content, Effect, EnemyAi, EnemyDef, EnemyState, Fighter, RunState, StatusId } from './types';

export const MAX_TURNS = 60;
export const HAND_LIMIT = 10;
/** stops endless zero-cost loops from edited cards */
export const CARDS_PER_TURN = 60;

export function cardView(content: Content, inst: CardInst) {
  const def = content.cards[inst.id];
  if (!inst.up || !def.up) return { def, cost: def.cost, fx: def.fx, exhaust: !!def.exhaust };
  return {
    def,
    cost: def.up.cost ?? def.cost,
    fx: def.up.fx ?? def.fx,
    exhaust: def.up.exhaust ?? !!def.exhaust,
  };
}

function st(f: Fighter, s: StatusId) {
  return f.st[s] ?? 0;
}

function addSt(f: Fighter, s: StatusId, n: number) {
  const v = (f.st[s] ?? 0) + n;
  if (v <= 0) delete f.st[s];
  else f.st[s] = v;
}

function log(c: CombatState, text: string) {
  if (c.log) c.log.push(text);
}

/** attack damage after strength, weak, vulnerable (before block) */
export function attackDamage(base: number, attacker: Fighter, defender: Fighter) {
  let n = base + st(attacker, 'str');
  if (st(attacker, 'weak') > 0) n = Math.floor(n * 0.75);
  if (st(defender, 'vuln') > 0) n = Math.floor(n * 1.5);
  return Math.max(0, n);
}

/** applies damage through block, returns HP lost */
function hurt(target: Fighter, n: number) {
  const absorbed = Math.min(target.block, n);
  target.block -= absorbed;
  const lost = Math.min(target.hp, n - absorbed);
  target.hp -= lost;
  return lost;
}

function relicHooks(run: RunState) {
  return run.relics.map((id) => run.content.relics[id].hook);
}

export function maxEnergy(run: RunState) {
  let e = run.content.params.energy;
  for (const h of relicHooks(run)) if (h.k === 'maxEnergy') e += h.n;
  return e;
}

function makeEnemy(run: RunState, def: EnemyDef, c: CombatState): EnemyState {
  const hp = randInt(c.ai, def.hp[0], def.hp[1]);
  const e: EnemyState = { def: def.id, hp, maxHp: hp, block: 0, st: { ...(def.start ?? {}) }, intent: '', last: '', cycleIdx: 0, phase2: false, dmgDealt: 0 };
  void run;
  return e;
}

function chooseIntent(content: Content, c: CombatState, e: EnemyState, first: boolean) {
  const def = content.enemies[e.def];
  if (first && def.first) {
    e.intent = def.first;
    return;
  }
  const ai: EnemyAi = e.phase2 && def.phase2 ? def.phase2.ai : def.ai;
  if (ai.kind === 'cycle') {
    e.intent = ai.seq[e.cycleIdx % ai.seq.length];
    e.cycleIdx++;
  } else {
    e.intent = weighted(c.ai, ai.w, ai.noRepeat ? e.last : undefined);
  }
}

export function startCombat(run: RunState, encounterId: string): CombatState {
  const content = run.content;
  const enc = content.encounters.find((x) => x.id === encounterId)!;
  const c: CombatState = {
    enemies: [],
    player: { hp: run.hp, maxHp: run.maxHp, block: 0, st: {} },
    energy: 0,
    turn: 0,
    hand: [],
    draw: shuffle(run.rngShuffle, run.deck.map((d) => ({ id: d.id, up: d.up }))),
    discard: [],
    exhaust: [],
    cardsThisTurn: 0,
    attacksThisTurn: 0,
    over: null,
    encounter: encounterId,
    rng: run.rngShuffle,
    ai: run.rngAi,
    log: run.log ? [] : null,
    events: run.log ? [] : null,
  };
  for (const id of enc.enemies) c.enemies.push(makeEnemy(run, content.enemies[id], c));
  for (const e of c.enemies) chooseIntent(content, c, e, true);
  for (const h of relicHooks(run)) {
    if (h.k === 'combatStartCorrodeAll') for (const e of c.enemies) addSt(e, 'corrode', h.n);
    if (h.k === 'combatStartVulnAll') for (const e of c.enemies) addSt(e, 'vuln', h.n);
    if (h.k === 'combatStartBlock') c.player.block += h.n;
    if (h.k === 'combatStartStr') addSt(c.player, 'str', h.n);
  }
  startPlayerTurn(run, c, true);
  return c;
}

function drawCards(c: CombatState, n: number) {
  for (let i = 0; i < n; i++) {
    if (c.hand.length >= HAND_LIMIT) return;
    if (c.draw.length === 0) {
      if (c.discard.length === 0) return;
      c.draw = shuffle(c.rng, c.discard);
      c.discard = [];
    }
    c.hand.push(c.draw.pop()!);
  }
}

function startPlayerTurn(run: RunState, c: CombatState, firstBlockKept = false) {
  c.turn++;
  if (c.log) log(c, `— ${c.turn}턴 —`);
  if (!firstBlockKept) c.player.block = 0;
  const p = c.player;
  // corrode on the player
  const cor = st(p, 'corrode');
  if (cor > 0) {
    p.hp -= Math.min(p.hp, cor);
    addSt(p, 'corrode', -1);
    if (p.hp <= 0) {
      c.over = 'lost';
      return;
    }
  }
  if (st(p, 'reflux') > 0) p.block += st(p, 'reflux');
  c.energy = maxEnergy(run) + st(p, 'philo');
  let draw = run.content.params.handSize;
  for (const h of relicHooks(run)) {
    if (h.k === 'firstTurnDraw' && c.turn === 1) draw += h.n;
    if (h.k === 'everyNthTurnEnergy' && c.turn % h.nth === 0) c.energy += h.n;
  }
  c.cardsThisTurn = 0;
  c.attacksThisTurn = 0;
  drawCards(c, draw);
  if (c.turn > MAX_TURNS) c.over = 'lost';
}

export function canPlay(content: Content, c: CombatState, handIdx: number) {
  const inst = c.hand[handIdx];
  if (!inst) return false;
  const v = cardView(content, inst);
  return v.cost >= 0 && v.cost <= c.energy && c.over === null && c.cardsThisTurn < CARDS_PER_TURN;
}

export function needsTarget(content: Content, inst: CardInst) {
  return content.cards[inst.id].target === 'enemy';
}

function checkDeaths(c: CombatState) {
  if (c.enemies.every((e) => e.hp <= 0)) c.over = 'won';
  if (c.player.hp <= 0) c.over = 'lost';
}

function applyStatus(c: CombatState, e: EnemyState, s: StatusId, n: number) {
  if (e.hp <= 0) return;
  let amount = n;
  if (s === 'corrode' && st(c.player, 'catalyst') > 0) amount += st(c.player, 'catalyst');
  addSt(e, s, amount);
}

function resolveEffect(run: RunState, c: CombatState, def: CardDef, fx: Effect, target: number, bonus: { first: number }) {
  const p = c.player;
  const targets = def.target === 'all' ? c.enemies.filter((e) => e.hp > 0) : def.target === 'enemy' ? [c.enemies[target]].filter((e) => e && e.hp > 0) : [];
  switch (fx.k) {
    case 'dmg': {
      const times = fx.times ?? 1;
      for (let t = 0; t < times; t++) {
        for (const e of targets) {
          if (e.hp <= 0) continue;
          const extra = bonus.first;
          const lost = hurt(e, attackDamage(fx.n + extra, p, e));
          if (c.log) log(c, `${run.content.enemies[e.def].name}에게 ${lost} 피해`);
        }
        bonus.first = 0;
      }
      break;
    }
    case 'dmgPer':
    case 'dmgBlock': {
      for (const e of targets) {
        if (e.hp <= 0) continue;
        const base = fx.k === 'dmgPer' ? st(e, fx.s) * fx.per : Math.floor((p.block * fx.pct) / 100);
        hurt(e, attackDamage(base + bonus.first, p, e));
      }
      bonus.first = 0;
      break;
    }
    case 'block':
      p.block += Math.max(0, fx.n + st(p, 'dex'));
      break;
    case 'draw':
      drawCards(c, fx.n);
      break;
    case 'energy':
      c.energy += fx.n;
      break;
    case 'apply':
      for (const e of targets) applyStatus(c, e, fx.s, fx.n);
      break;
    case 'self':
      addSt(p, fx.s, fx.n);
      break;
    case 'heal':
      p.hp = Math.min(p.maxHp, p.hp + fx.n);
      break;
    case 'loseHp':
      p.hp -= Math.min(p.hp, fx.n);
      break;
    case 'double':
      for (const e of targets) if (st(e, fx.s) > 0) applyStatus(c, e, fx.s, st(e, fx.s));
      break;
  }
  checkDeaths(c);
}

export function playCard(run: RunState, c: CombatState, handIdx: number, target: number) {
  const content = run.content;
  if (!canPlay(content, c, handIdx)) return false;
  const inst = c.hand[handIdx];
  const v = cardView(content, inst);
  if (v.def.target === 'enemy') {
    const e = c.enemies[target];
    if (!e || e.hp <= 0) {
      const alive = c.enemies.findIndex((x) => x.hp > 0);
      if (alive < 0) return false;
      target = alive;
    }
  }
  c.energy -= v.cost;
  c.hand.splice(handIdx, 1);
  c.cardsThisTurn++;
  const hooks = relicHooks(run);
  const bonus = { first: 0 };
  if (v.def.type === 'attack') {
    c.attacksThisTurn++;
    if (c.attacksThisTurn === 1) for (const h of hooks) if (h.k === 'firstAttackBonus') bonus.first += h.n;
  }
  if (c.log) log(c, `카드: ${v.def.name}${inst.up ? '+' : ''}`);
  if (c.events) c.events.push({ k: 'card', id: inst.id, target, all: v.def.target === 'all' });
  for (const fx of v.fx) {
    resolveEffect(run, c, v.def, fx, target, bonus);
    if (c.over) break;
  }
  if (v.def.type === 'power') {
    // powers leave the deck for this combat
  } else if (v.exhaust) c.exhaust.push(inst);
  else c.discard.push(inst);
  for (const h of hooks) {
    if (h.k === 'everyNthCardEnergy' && c.cardsThisTurn % h.nth === 0) c.energy += h.n;
    if (h.k === 'attackPing' && v.def.type === 'attack' && !c.over) {
      const alive = c.enemies.filter((e) => e.hp > 0);
      if (alive.length) {
        hurt(alive[Math.floor(rand(c.rng) * alive.length)], h.n);
        checkDeaths(c);
      }
    }
  }
  return true;
}

function enemyAct(run: RunState, c: CombatState, e: EnemyState) {
  const content = run.content;
  const def = content.enemies[e.def];
  const move = def.moves[e.intent];
  const p = c.player;
  if (c.log) log(c, `${def.name}: ${move.name}`);
  if (c.events) c.events.push({ k: 'enemy', i: c.enemies.indexOf(e), move: e.intent });
  for (const fx of move.fx) {
    if (c.over) break;
    switch (fx.k) {
      case 'atk': {
        const times = fx.times ?? 1;
        for (let t = 0; t < times; t++) {
          const lost = hurt(p, attackDamage(fx.n, e, p));
          e.dmgDealt += lost;
          if (c.log) log(c, lost > 0 ? `  나에게 ${lost} 피해` : '  방어막으로 막음');
          if (st(p, 'thorns') > 0) hurt(e, st(p, 'thorns'));
          if (p.hp <= 0) {
            c.over = 'lost';
            run.killer = e.def;
            return;
          }
          if (e.hp <= 0) break;
        }
        break;
      }
      case 'block':
        e.block += fx.n;
        break;
      case 'blockAll':
        for (const o of c.enemies) if (o.hp > 0) o.block += fx.n;
        break;
      case 'buff':
        addSt(e, fx.s, fx.n);
        break;
      case 'debuff':
        addSt(p, fx.s, fx.n);
        break;
      case 'junk':
        for (let i = 0; i < fx.n; i++) c.discard.push({ id: fx.id, up: false });
        break;
      case 'heal':
        e.hp = Math.min(e.maxHp, e.hp + fx.n);
        break;
    }
  }
  e.last = e.intent;
  checkDeaths(c);
}

export function endTurn(run: RunState, c: CombatState) {
  if (c.over) return;
  const content = run.content;
  // discard hand
  for (const inst of c.hand) c.discard.push(inst);
  c.hand = [];
  // player end-of-turn: duration debuffs tick down
  addSt(c.player, 'weak', -1);
  addSt(c.player, 'vuln', -1);
  // enemies act
  for (const e of c.enemies) {
    if (e.hp <= 0) continue;
    e.block = 0;
    const cor = st(e, 'corrode');
    if (cor > 0) {
      e.hp -= Math.min(e.hp, cor);
      addSt(e, 'corrode', -1);
      checkDeaths(c);
      if (c.over) return;
      if (e.hp <= 0) continue;
    }
    enemyAct(run, c, e);
    if (c.over) return;
    if (st(e, 'grow') > 0) addSt(e, 'str', st(e, 'grow'));
    addSt(e, 'weak', -1);
    addSt(e, 'vuln', -1);
  }
  // next intents (phase changes first)
  for (const e of c.enemies) {
    if (e.hp <= 0) continue;
    const def = content.enemies[e.def];
    if (def.phase2 && !e.phase2 && e.hp <= e.maxHp * def.phase2.below) {
      e.phase2 = true;
      e.cycleIdx = 0;
      if (def.phase2.enter) {
        e.intent = def.phase2.enter;
        continue;
      }
    }
    chooseIntent(content, c, e, false);
  }
  startPlayerTurn(run, c);
}

/** intent damage the player would take from one enemy this coming enemy turn (before block) */
export function intentDamage(content: Content, c: CombatState, e: EnemyState) {
  if (e.hp <= 0) return { per: 0, times: 0, total: 0 };
  const move = content.enemies[e.def].moves[e.intent];
  let per = 0;
  let times = 0;
  let total = 0;
  for (const fx of move.fx) {
    if (fx.k === 'atk') {
      per = attackDamage(fx.n, e, c.player);
      times = fx.times ?? 1;
      total += per * times;
    }
  }
  return { per, times, total };
}

export function cloneCombat(c: CombatState): CombatState {
  return {
    enemies: c.enemies.map((e) => ({ ...e, st: { ...e.st } })),
    player: { ...c.player, st: { ...c.player.st } },
    energy: c.energy,
    turn: c.turn,
    hand: c.hand.slice(),
    draw: c.draw.slice(),
    discard: c.discard.slice(),
    exhaust: c.exhaust.slice(),
    cardsThisTurn: c.cardsThisTurn,
    attacksThisTurn: c.attacksThisTurn,
    over: c.over,
    encounter: c.encounter,
    rng: cloneRng(c.rng),
    ai: cloneRng(c.ai),
    log: null,
    events: null,
  };
}
