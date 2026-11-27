// Suggested numeric changes for the flagged card and enemy (used by the lab UI and verify).
import { buildContent, getPatchValue } from '../engine/content';
import type { Patch } from '../engine/content';
import type { Summary } from './sim';
import type { Content } from '../engine/types';

const STATUS_LABEL: Record<string, string> = { str: '출력', dex: '결정', weak: '둔화', vuln: '균열', corrode: '부식', thorns: '가시', reflux: '순환 방벽', catalyst: '촉매', philo: '현자의 증기', grow: '증식' };
const FX_LABEL: Record<string, string> = { dmg: '피해', block: '방어막', draw: '뽑기', energy: '에너지', heal: '회복', loseHp: 'HP 잃기', dmgPer: '추가 피해', dmgBlock: '방어막 비율', double: '두 배' };

export interface Field {
  label: string;
  path: (string | number)[];
  upPath?: (string | number)[];
  value: number;
  suggest: number;
}

export const CARD_FACTOR = 0.75;
export const ENEMY_FACTOR = 0.8;

export function suggestFields(sum: Summary, content: Content = buildContent()): Field[] {
  const out: Field[] = [];
  const card = sum.flagCard;
  if (card) {
    const def = content.cards[card.id];
    def.fx.forEach((fx, i) => {
      const key = 'n' in fx ? 'n' : 'per' in fx ? 'per' : null;
      if (!key) return;
      const value = (fx as unknown as Record<string, number>)[key];
      const s = 's' in fx ? STATUS_LABEL[fx.s] : FX_LABEL[fx.k];
      const upFx = def.up?.fx?.[i];
      out.push({ label: `${def.name}: ${s}`, path: ['cards', card.id, 'fx', i, key], upPath: upFx ? ['cards', card.id, 'up', 'fx', i, key] : undefined, value, suggest: Math.max(1, Math.round(value * CARD_FACTOR)) });
    });
  }
  const enemy = sum.flagEnemy;
  if (enemy) {
    const def = content.enemies[enemy.id];
    for (const [mid, mv] of Object.entries(def.moves)) {
      mv.fx.forEach((fx, i) => {
        if (fx.k !== 'atk' && fx.k !== 'block') return;
        out.push({ label: `${def.name}: ${mv.name} ${fx.k === 'atk' ? '공격' : '방어'}`, path: ['enemies', enemy.id, 'moves', mid, 'fx', i, 'n'], value: fx.n, suggest: Math.max(1, Math.round(fx.n * ENEMY_FACTOR)) });
      });
    }
  }
  return out;
}

/** builds a patch from field values; upgraded versions keep their difference to the base value */
export function fieldsToPatch(fields: Field[], values: number[], base: Content = buildContent()): Patch {
  const patch: Patch = [];
  fields.forEach((f, i) => {
    const v = values[i];
    if (!Number.isFinite(v) || v === f.value) return;
    patch.push({ path: f.path, value: v });
    if (f.upPath) patch.push({ path: f.upPath, value: Math.max(1, v + (getPatchValue(base, f.upPath) - f.value)) });
  });
  return patch;
}
