import type { EnemyDefinition } from '../model/types';

// V04-05 playtest configuration, not final balance. One phase, two warned
// moves: a ring around herself and a lunge along a painted lane.
export const LEECH_MOTHER_BALANCE = {
  hp: 2200, damage: 18, speed: 52, detection: 340, reach: 170, xp: 90,
  slam: { radius: 84, windup: 1.05, recovery: 1.4 },
  lunge: { distance: 200, width: 40, windup: 1.1, duration: .5, recovery: 1.8 },
} as const;

export const LEECH_MOTHER_TINT = 0x8fd6c4;
export type LeechMotherMove = 'slam' | 'lunge';

export function isLeechMother(definition: Pick<EnemyDefinition, 'kind' | 'variant'>): boolean {
  return definition.kind === 'boss' && definition.variant === 'leech-mother';
}

export function leechMotherTuning(definition: Pick<EnemyDefinition, 'kind' | 'variant'>) {
  return isLeechMother(definition) ? LEECH_MOTHER_BALANCE : null;
}

/** A target standing well inside the ring is slammed; anyone farther is lunged at. */
export function leechMotherMove(distance: number): LeechMotherMove {
  return Number.isFinite(distance) && distance <= LEECH_MOTHER_BALANCE.slam.radius - 16 ? 'slam' : 'lunge';
}

export function leechMotherCue(move: LeechMotherMove | null): string {
  return move === 'slam' ? 'NÉ VÒNG QUẬT!' : move === 'lunge' ? 'TRÁNH ĐƯỜNG LAO!' : '';
}
