import type { EnemyDefinition, RectDefinition } from '../model/types';
import type { Point } from './navigation';

// V04-04 playtest configuration, not final balance. Old enemies keep their
// tuning; marsh creatures reuse slime/wolf frames until V04-06 brings art.
export const MARSH_BALANCE = {
  leechling: { hp: 70, damage: 10, speed: 46, detection: 130, reach: 26, xp: 16, windup: .55, cooldown: 1.3 },
  reedstalker: { hp: 84, damage: 13, speed: 80, detection: 150, reach: 110, xp: 22,
    windup: .8, distance: 108, duration: .34, width: 28, recovery: 1.4 },
  /** Chance that a leechling leaves a Vảy Đầm. A reedstalker always does. */
  leechlingScaleChance: .5,
} as const;

export const MARSH_ENEMY_TINT = { leechling: 0x9fe0d0, reedstalker: 0xc4d68a } as const;

type Variant = Pick<EnemyDefinition, 'variant'>;

export function isReedstalker(definition: Variant): boolean {
  return definition.variant === 'reedstalker';
}

export function isMarshEnemy(definition: Variant): boolean {
  return definition.variant === 'leechling' || definition.variant === 'reedstalker';
}

export function marshEnemyTuning(definition: Variant) {
  return definition.variant === 'leechling' ? MARSH_BALANCE.leechling
    : definition.variant === 'reedstalker' ? MARSH_BALANCE.reedstalker : null;
}

export function marshEnemyName(definition: Variant): string {
  return definition.variant === 'reedstalker' ? 'Kẻ rình lau' : 'Đỉa con';
}

/** `roll` is one uniform sample in [0, 1). Anything else drops nothing. */
export function marshDropsScale(variant: EnemyDefinition['variant'], roll: number): boolean {
  if (variant === 'reedstalker') return true;
  return variant === 'leechling' && Number.isFinite(roll) && roll >= 0 && roll < MARSH_BALANCE.leechlingScaleChance;
}

export function rectContains(rect: RectDefinition, point: Point): boolean {
  return point.x >= rect.x && point.x <= rect.x + rect.width && point.y >= rect.y && point.y <= rect.y + rect.height;
}
