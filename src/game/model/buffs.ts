import type { BuffId, GameState, ItemId } from './types';

// V05-01 alchemy tonics (GDD 4.1, câu 56/57): a character carries at most one
// main buff. Every number here is a temporary playtest value, not a GDD rule.
export interface BuffDefinition {
  id: BuffId;
  item: ItemId;
  name: string;
  /** Seconds of game time the tonic lasts. */
  duration: number;
  /** Multiplier on the player's outgoing damage. */
  damage: number;
  /** Multiplier on walking speed (dodge and retreat dashes are unchanged). */
  speed: number;
  /** Multiplier on damage taken after armor; the 1-damage minimum stays. */
  taken: number;
  summary: string;
}

export const BUFFS: Readonly<Record<BuffId, BuffDefinition>> = Object.freeze({
  might: { id: 'might', item: 'might-tonic', name: 'Cường lực', duration: 60, damage: 1.25, speed: 1, taken: 1, summary: '+25% sát thương gây ra' },
  swift: { id: 'swift', item: 'swift-tonic', name: 'Phong hành', duration: 60, damage: 1, speed: 1.2, taken: 1, summary: '+20% tốc độ đi bộ' },
  guard: { id: 'guard', item: 'guard-tonic', name: 'Thiết bì', duration: 60, damage: 1, speed: 1, taken: .75, summary: '−25% sát thương nhận vào' },
});

export const BUFF_IDS = Object.keys(BUFFS) as BuffId[];

export function tonicBuff(id: ItemId): BuffDefinition | null {
  return BUFF_IDS.map(buffId => BUFFS[buffId]).find(buff => buff.item === id) ?? null;
}

export function isTonic(id: ItemId): boolean {
  return tonicBuff(id) !== null;
}

function active(state: Pick<GameState, 'buff'>): BuffDefinition | null {
  return state.buff && state.buff.remaining > 0 ? BUFFS[state.buff.id] : null;
}

export function damageMultiplier(state: Pick<GameState, 'buff'>): number {
  return active(state)?.damage ?? 1;
}
export function speedMultiplier(state: Pick<GameState, 'buff'>): number {
  return active(state)?.speed ?? 1;
}
export function takenMultiplier(state: Pick<GameState, 'buff'>): number {
  return active(state)?.taken ?? 1;
}

/** Advance the active buff by game time; it ends exactly once, at zero. Returns the expired buff. */
export function tickBuff(state: Pick<GameState, 'buff'>, dt: number): BuffDefinition | null {
  if (!state.buff || !Number.isFinite(dt) || dt <= 0) return null;
  const remaining = state.buff.remaining - dt;
  if (remaining > 0) { state.buff.remaining = remaining; return null; }
  const expired = BUFFS[state.buff.id];
  state.buff = null;
  return expired;
}
