import { cardView } from '../engine/combat';
import type { CardInst, Content, Effect, IntentKind, StatusId } from '../engine/types';

export const STATUS_NAME: Record<StatusId, string> = {
  str: '출력', dex: '결정', weak: '둔화', vuln: '균열', corrode: '부식', thorns: '가시', reflux: '순환 방벽', catalyst: '촉매', philo: '현자의 증기', grow: '증식',
};

export const STATUS_HELP: Record<StatusId, string> = {
  str: '공격 피해 +n',
  dex: '카드로 얻는 방어막 +n',
  weak: 'n턴 동안 주는 공격 피해 25% 감소',
  vuln: 'n턴 동안 받는 공격 피해 50% 증가',
  corrode: '자기 턴 시작에 HP n 잃고 1 줄어듦',
  thorns: '공격받을 때마다 공격자에게 n 피해',
  reflux: '턴 시작마다 방어막 n',
  catalyst: '부식을 걸 때마다 n 더 걸기',
  philo: '턴마다 에너지 +n',
  grow: '턴이 끝날 때마다 출력 +n',
};

/** full explanations shown on hover; `n` is the current amount when known */
export function statusDesc(s: StatusId, n?: number): string {
  const v = n ?? 0;
  switch (s) {
    case 'str':
      return n === undefined ? '공격할 때마다 피해가 출력만큼 늘어납니다. 전투가 끝날 때까지 유지됩니다.' : `공격할 때마다 피해가 ${v} 늘어납니다. 전투가 끝날 때까지 유지됩니다.`;
    case 'dex':
      return n === undefined ? '카드로 얻는 방어막이 결정만큼 늘어납니다. 전투가 끝날 때까지 유지됩니다.' : `카드로 얻는 방어막이 ${v} 늘어납니다. 전투가 끝날 때까지 유지됩니다.`;
    case 'weak':
      return `주는 공격 피해가 25% 줄어듭니다(소수점 버림). 자기 턴이 끝날 때마다 1씩 줄어듭니다.${n === undefined ? '' : ` 지금 ${v}턴 남았습니다.`}`;
    case 'vuln':
      return `받는 공격 피해가 50% 늘어납니다(소수점 버림). 자기 턴이 끝날 때마다 1씩 줄어듭니다.${n === undefined ? '' : ` 지금 ${v}턴 남았습니다.`}`;
    case 'corrode':
      return n === undefined
        ? '자기 턴이 시작될 때 부식만큼 HP를 잃고, 부식이 1 줄어듭니다. 방어막으로 막을 수 없습니다.'
        : `자기 턴이 시작될 때 HP를 ${v} 잃고, 부식이 1 줄어듭니다. 방어막으로 막을 수 없습니다. 이대로면 모두 ${(v * (v + 1)) / 2} 피해입니다.`;
    case 'thorns':
      return `공격을 받을 때마다 공격한 쪽이 ${n === undefined ? '가시만큼' : v} 피해를 받습니다. 여러 번 때리는 공격이면 맞을 때마다 받습니다. 전투가 끝날 때까지 유지됩니다.`;
    case 'reflux':
      return `턴이 시작될 때마다 방어막을 ${n === undefined ? '그만큼' : v} 얻습니다. 전투가 끝날 때까지 유지됩니다.`;
    case 'catalyst':
      return `적에게 부식을 걸 때마다 ${n === undefined ? '그만큼' : v} 더 겁니다. 전투가 끝날 때까지 유지됩니다.`;
    case 'philo':
      return `턴이 시작될 때마다 에너지를 ${n === undefined ? '그만큼' : v} 더 얻습니다. 전투가 끝날 때까지 유지됩니다.`;
    case 'grow':
      return `자기 턴이 끝날 때마다 출력이 ${n === undefined ? '그만큼' : v} 늘어납니다. 시간이 지날수록 세게 때립니다.`;
  }
}

/** non-status words that appear on cards */
export const KEYWORDS: Record<string, string> = {
  block: '방어막: 받는 피해를 먼저 막아 줍니다. 내 방어막은 다음 내 턴이 시작될 때, 적의 방어막은 그 적의 다음 턴이 시작될 때 사라집니다.',
  exhaust: '소멸: 내고 나면 이번 전투가 끝날 때까지 덱에서 빠집니다.',
  power: '능력: 내면 전투가 끝날 때까지 효과가 계속됩니다. 버린 카드 더미로 가지 않습니다.',
  junk: '찌꺼기: 낼 수 없고 손만 차지합니다. 이번 전투가 끝나면 사라집니다.',
};

const kw = (s: StatusId) => `<span class="kw" data-kw="${s}">${STATUS_NAME[s]}</span>`;

export const TYPE_NAME = { attack: '공격', skill: '기술', power: '능력', junk: '찌꺼기' } as const;
export const RARITY_NAME = { starter: '기본', common: '일반', uncommon: '고급', rare: '희귀', special: '특수' } as const;

function fxText(fx: Effect, target: string): string {
  const all = target === 'all' ? '모든 적에게 ' : '';
  switch (fx.k) {
    case 'dmg':
      return `${all}<b>${fx.n}</b> 피해${fx.times && fx.times > 1 ? ` × ${fx.times}` : ''}`;
    case 'block':
      return `<span class="kw" data-kw="block">방어막</span> <b>${fx.n}</b>`;
    case 'draw':
      return `카드 <b>${fx.n}</b>장 뽑기`;
    case 'energy':
      return `에너지 <b>${fx.n}</b>`;
    case 'apply':
      return `${all}${kw(fx.s)} <b>${fx.n}</b>`;
    case 'self':
      if (fx.s === 'reflux') return `턴 시작마다 <span class="kw" data-kw="block">방어막</span> <b>${fx.n}</b>`;
      if (fx.s === 'catalyst') return `${kw('corrode')}을 걸 때마다 <b>${fx.n}</b> 더`;
      if (fx.s === 'philo') return `턴마다 에너지 <b>+${fx.n}</b>`;
      return `${kw(fx.s)} <b>${fx.n}</b> 얻기`;
    case 'heal':
      return `HP <b>${fx.n}</b> 회복`;
    case 'loseHp':
      return `HP ${fx.n} 잃기`;
    case 'dmgPer':
      return `${kw(fx.s)} 1당 <b>${fx.per}</b> 추가 피해`;
    case 'dmgBlock':
      return `<span class="kw" data-kw="block">방어막</span>${fx.pct === 100 ? '' : ` ${fx.pct}%`}만큼 피해`;
    case 'double':
      return `${kw(fx.s)} 두 배`;
  }
}

export function cardText(content: Content, inst: CardInst) {
  const v = cardView(content, inst);
  if (v.def.type === 'junk') return '낼 수 없습니다. 손을 차지합니다.';
  const parts = v.fx.map((f) => fxText(f, v.def.target));
  let text = parts.join('. ') + '.';
  if (v.exhaust) text += ' <i class="kw" data-kw="exhaust">소멸</i>.';
  return text;
}

export const INTENT_NAME: Record<IntentKind, string> = {
  attack: '공격', defend: '방어', buff: '강화', debuff: '약화', attackDefend: '공격 + 방어', attackDebuff: '공격 + 약화', curse: '찌꺼기',
};

/** every keyword on a card, as "이름: 설명" lines (for the card's hover box) */
export function cardTip(content: Content, inst: CardInst) {
  const v = cardView(content, inst);
  const lines: string[] = [];
  const seen = new Set<string>();
  const add = (key: string, line: string) => {
    if (seen.has(key)) return;
    seen.add(key);
    lines.push(line);
  };
  if (v.def.type === 'junk') add('junk', KEYWORDS.junk);
  if (v.def.type === 'power') add('power', KEYWORDS.power);
  for (const f of v.fx) {
    if (f.k === 'block' || f.k === 'dmgBlock' || (f.k === 'self' && f.s === 'reflux')) add('block', KEYWORDS.block);
    if (f.k === 'apply' || f.k === 'self' || f.k === 'dmgPer' || f.k === 'double') add(f.s, `${STATUS_NAME[f.s]}: ${statusDesc(f.s)}`);
    if (f.k === 'self' && f.s === 'catalyst') add('corrode', `${STATUS_NAME.corrode}: ${statusDesc('corrode')}`);
  }
  if (v.exhaust) add('exhaust', KEYWORDS.exhaust);
  return lines;
}

/** what an enemy's next move will do, with the numbers it will actually deal */
export function moveTip(content: Content, enemyDef: string, moveId: string, perHit: number) {
  const def = content.enemies[enemyDef];
  const mv = def.moves[moveId];
  const out: string[] = [`${def.name}의 다음 행동: ${mv.name}`];
  for (const f of mv.fx) {
    if (f.k === 'atk') out.push(`공격: ${perHit} 피해${f.times && f.times > 1 ? ` × ${f.times}번` : ''} (출력·둔화·균열을 반영한 값, 방어막이 먼저 막음)`);
    if (f.k === 'block') out.push(`방어막 ${f.n}을 얻습니다.`);
    if (f.k === 'blockAll') out.push(`모든 적이 방어막 ${f.n}을 얻습니다.`);
    if (f.k === 'buff') out.push(`자신에게 ${STATUS_NAME[f.s]} ${f.n}: ${statusDesc(f.s)}`);
    if (f.k === 'debuff') out.push(`나에게 ${STATUS_NAME[f.s]} ${f.n}: ${statusDesc(f.s)}`);
    if (f.k === 'junk') out.push(`내 버린 카드 더미에 ${content.cards[f.id]?.name ?? f.id} ${f.n}장을 넣습니다. ${KEYWORDS.junk.replace(/^찌꺼기: /, '')}`);
    if (f.k === 'heal') out.push(`HP를 ${f.n} 회복합니다.`);
  }
  return out;
}

/** attribute-safe text for data-tip (lines separated by newlines) */
export function tipAttr(lines: string[]) {
  return lines.map((l) => l.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')).join('&#10;');
}
