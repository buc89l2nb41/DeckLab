// Deck families: what a card mainly does. Used to describe strategies ("부식 덱") and by bots
// whose genome likes to stay inside one family.

import type { CardDef } from './types';

export type Family = 'poison' | 'guard' | 'power' | 'tempo' | 'strike';

export const FAMILIES: Family[] = ['poison', 'guard', 'power', 'tempo', 'strike'];

export const FAMILY_NAME: Record<Family, string> = {
  poison: '부식',
  guard: '방벽',
  power: '출력',
  tempo: '순환',
  strike: '연타',
};

/** first match wins: poison > guard > power > tempo > strike */
export function cardFamily(c: CardDef): Family {
  const fx = [...c.fx, ...(c.up?.fx ?? [])];
  const has = (pred: (f: (typeof fx)[number]) => boolean) => fx.some(pred);
  if (has((f) => (f.k === 'apply' || f.k === 'dmgPer' || f.k === 'double') && f.s === 'corrode') || has((f) => f.k === 'self' && f.s === 'catalyst')) return 'poison';
  if (has((f) => f.k === 'dmgBlock') || has((f) => f.k === 'self' && (f.s === 'dex' || f.s === 'reflux' || f.s === 'thorns')) || has((f) => f.k === 'block' && f.n >= 8)) return 'guard';
  if (has((f) => f.k === 'self' && (f.s === 'str' || f.s === 'philo'))) return 'power';
  if (has((f) => f.k === 'draw' || f.k === 'energy')) return 'tempo';
  return 'strike';
}
