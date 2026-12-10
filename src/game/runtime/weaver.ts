import type { CompanionContract, EnemyDefinition, RectDefinition } from '../model/types';
import { firstWallFraction } from './archer';
import type { Point } from './navigation';

// V03-05 playtest values. Native swordsman samples took 22.13s at 480 HP and
// 41.42s at 1800 HP. At 3200 HP, mage55.66s/cleric87.13s informed4000 HP,
// now being measured against the 60–120s target for all four Classes.
// Existing Class/enemies/Boss and kill XP/coin/material convention stay the same.
export const WEAVER_BALANCE = {
  hp: 4000, damage: 18, speed: 48, detection: 210, reach: 190, xp: 80,
  guardHpScale: 1.25, phaseThreshold: .5, transition: .9,
  shock: { radius: 64, windup: 1.1, recovery: 1.5 },
  dash: { distance: 144, width: 28, windup: 1, duration: .4, recovery: 1.6 },
  fan: { angles: [-.8, -.4, 0, .4, .8], speed: 160, life: 1.4, hitRadius: 17,
    windup: 1.15, recovery: 1.8 },
} as const;

export type WeaverMove = 'shock' | 'dash' | 'fan';
export interface WeaverAttackState {
  move: WeaverMove | null;
  index: number;
  transitionCount: number;
  direction: Point;
  remaining: number;
  distance: number;
  hit: boolean;
}

export function isWeaver(definition: EnemyDefinition): boolean {
  return definition.kind === 'boss' && definition.variant === 'weaver';
}

export function weaverMaximumHp(contract: CompanionContract | null): number {
  const validGuard = contract?.id === 'guard' && Number.isFinite(contract.hp) && contract.hp > 0;
  return Math.round(WEAVER_BALANCE.hp * (validGuard ? WEAVER_BALANCE.guardHpScale : 1));
}

export function weaverMove(phase: number, index: number): WeaverMove {
  const moves: readonly WeaverMove[] = phase === 2 ? ['shock', 'dash', 'fan'] : ['shock', 'dash'];
  return moves[index % moves.length];
}

export function weaverFanDirections(direction: Point): Point[] {
  const length = Math.hypot(direction.x, direction.y);
  const x = length ? direction.x / length : 0, y = length ? direction.y / length : 1;
  return WEAVER_BALANCE.fan.angles.map(angle => ({
    x: x * Math.cos(angle) - y * Math.sin(angle),
    y: x * Math.sin(angle) + y * Math.cos(angle),
  }));
}

export interface WeaverFanPath {
  direction: Point;
  start: Point;
  end: Point;
}

/** The warning and the live fan share the same muzzle, lifetime and walls. */
export function weaverFanPaths(origin: Point, direction: Point, obstacles: readonly RectDefinition[]): WeaverFanPath[] {
  return weaverFanDirections(direction).flatMap(vector => {
    const start = { x: origin.x + vector.x * 16, y: origin.y + vector.y * 16 };
    if (firstWallFraction(origin, start, obstacles, 3) !== null) return [];
    const destination = { x: start.x + vector.x * WEAVER_BALANCE.fan.speed * WEAVER_BALANCE.fan.life,
      y: start.y + vector.y * WEAVER_BALANCE.fan.speed * WEAVER_BALANCE.fan.life };
    const fraction = firstWallFraction(start, destination, obstacles, 3) ?? 1;
    return [{ direction: vector, start,
      end: { x: start.x + (destination.x - start.x) * fraction,
        y: start.y + (destination.y - start.y) * fraction } }];
  });
}
