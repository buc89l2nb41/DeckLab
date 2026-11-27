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

export const TYPE_NAME = { attack: '공격', skill: '기술', power: '능력', junk: '찌꺼기' } as const;
export const RARITY_NAME = { starter: '기본', common: '일반', uncommon: '고급', rare: '희귀', special: '특수' } as const;

function fxText(fx: Effect, target: string): string {
  const all = target === 'all' ? '모든 적에게 ' : '';
  switch (fx.k) {
    case 'dmg':
      return `${all}<b>${fx.n}</b> 피해${fx.times && fx.times > 1 ? ` × ${fx.times}` : ''}`;
    case 'block':
      return `방어막 <b>${fx.n}</b>`;
    case 'draw':
      return `카드 <b>${fx.n}</b>장 뽑기`;
    case 'energy':
      return `에너지 <b>${fx.n}</b>`;
    case 'apply':
      return `${all}${STATUS_NAME[fx.s]} <b>${fx.n}</b>`;
    case 'self':
      if (fx.s === 'reflux') return `턴 시작마다 방어막 <b>${fx.n}</b>`;
      if (fx.s === 'catalyst') return `부식을 걸 때마다 <b>${fx.n}</b> 더`;
      if (fx.s === 'philo') return `턴마다 에너지 <b>+${fx.n}</b>`;
      return `${STATUS_NAME[fx.s]} <b>${fx.n}</b> 얻기`;
    case 'heal':
      return `HP <b>${fx.n}</b> 회복`;
    case 'loseHp':
      return `HP ${fx.n} 잃기`;
    case 'dmgPer':
      return `${STATUS_NAME[fx.s]} 1당 <b>${fx.per}</b> 추가 피해`;
    case 'dmgBlock':
      return `방어막${fx.pct === 100 ? '' : ` ${fx.pct}%`}만큼 피해`;
    case 'double':
      return `${STATUS_NAME[fx.s]} 두 배`;
  }
}

export function cardText(content: Content, inst: CardInst) {
  const v = cardView(content, inst);
  if (v.def.type === 'junk') return '낼 수 없습니다. 손을 차지합니다.';
  const parts = v.fx.map((f) => fxText(f, v.def.target));
  let text = parts.join('. ') + '.';
  if (v.exhaust) text += ' <i>소멸</i>.';
  return text;
}

export const INTENT_NAME: Record<IntentKind, string> = {
  attack: '공격', defend: '방어', buff: '강화', debuff: '약화', attackDefend: '공격 + 방어', attackDebuff: '공격 + 약화', curse: '찌꺼기',
};
