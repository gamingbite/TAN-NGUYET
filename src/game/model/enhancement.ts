import { ITEMS } from './catalog';
import { countItem, removeItem } from './state';
import type { ActionResult, EnhancementLevel, EquipmentSlotId, GameState, ItemId } from './types';

// Decisions of 08/11 and 11/11/2026: maximum +5, failure never destroys the
// item, failure at +4 or above drops one level. Every number below is a
// playtest value kept in this one table.
export interface EnhancementStep {
  chance: number;
  copper: number;
  materials: Partial<Record<ItemId, number>>;
  /** Level the item holds after a failed attempt. */
  failLevel: number;
}
export const ENHANCEMENT = {
  maxLevel: 5,
  /** Index = current level. */
  steps: [
    { chance: 1, copper: 20, materials: { 'moon-mud': 1 }, failLevel: 0 },
    { chance: .9, copper: 40, materials: { 'moon-mud': 2, 'marsh-scale': 1 }, failLevel: 1 },
    { chance: .75, copper: 80, materials: { 'moon-mud': 3, 'marsh-scale': 2 }, failLevel: 2 },
    { chance: .6, copper: 150, materials: { 'marsh-scale': 3, 'still-shard': 1 }, failLevel: 3 },
    { chance: .45, copper: 250, materials: { 'marsh-scale': 4, 'still-shard': 2 }, failLevel: 3 },
  ] as readonly EnhancementStep[],
  /** Flat power added at each level; index = level. */
  weaponBonus: [0, 1, 2, 3, 4, 5] as readonly number[],
  armorBonus: [0, 1, 1, 2, 2, 3] as readonly number[],
} as const;

export interface EnhancementPreview extends ActionResult {
  itemId?: ItemId;
  level?: number;
  step?: EnhancementStep;
  free?: boolean;
  /** True when a failed attempt would lower the level. */
  risksDowngrade?: boolean;
}
export interface EnhancementResult extends ActionResult {
  outcome?: 'success' | 'failed' | 'downgraded';
  level?: number;
}
export interface EnhancementOptions {
  /** Development slice only: use the kiln before the marsh chapter is playable. */
  kilnOverride?: boolean;
}

const fail = (message: string): ActionResult => ({ ok: false, message });

export function isEnhanceable(id: ItemId): boolean {
  return ITEMS[id]?.kind === 'weapon' || ITEMS[id]?.kind === 'armor';
}

export function enhancementBonus(id: ItemId, level: number): number {
  if (!isEnhanceable(id)) return 0;
  return (ITEMS[id].kind === 'armor' ? ENHANCEMENT.armorBonus : ENHANCEMENT.weaponBonus)[level] ?? 0;
}

/** Power of an owned copy at a level, as combat reads it. */
export function itemPower(id: ItemId, level: number): number {
  return (ITEMS[id]?.power ?? 0) + enhancementBonus(id, level);
}

/** Power of whatever the slot has equipped; 0 for an empty slot. */
export function equippedPower(state: Pick<GameState, 'equipped' | 'enhancements'>, slot: EquipmentSlotId): number {
  const id = state.equipped[slot];
  return id ? itemPower(id, state.enhancements[slot]) : 0;
}

export function itemLabel(id: ItemId, level: number): string {
  return `${ITEMS[id].name}${level > 0 ? ` +${level}` : ''}`;
}

export function previewEnhancement(state: GameState, slotIndex: number, options: EnhancementOptions = {}): EnhancementPreview {
  if (!state.marsh.kilnOpen && !options.kilnOverride) return fail('Lò Cường Hóa chưa được nhóm lại.');
  const slot = Number.isSafeInteger(slotIndex) ? state.inventory[slotIndex] : undefined;
  if (!slot) return fail('Không có vật phẩm này trong túi.');
  if (!isEnhanceable(slot.itemId)) return fail('Chỉ vũ khí và giáp mới cường hóa được.');
  const level = slot.enhancement ?? 0;
  if (level >= ENHANCEMENT.maxLevel) return { ...fail(`${itemLabel(slot.itemId, level)} đã đạt cấp tối đa.`), itemId: slot.itemId, level };
  const step = ENHANCEMENT.steps[level];
  const free = level === 0 && state.marsh.freeEnhance;
  const detail = { itemId: slot.itemId, level, step, free, risksDowngrade: step.failLevel < level };
  if (!free) {
    if (state.coins.copper < step.copper) return { ...fail(`Thiếu ${step.copper - state.coins.copper} Đồng.`), ...detail };
    const missing = (Object.entries(step.materials) as [ItemId, number][])
      .filter(([id, quantity]) => countItem(state, id) < quantity)
      .map(([id, quantity]) => `${quantity - countItem(state, id)} ${ITEMS[id].name}`);
    if (missing.length > 0) return { ...fail(`Thiếu nguyên liệu: ${missing.join(', ')}.`), ...detail };
  }
  return { ok: true, message: `Cường hóa ${itemLabel(slot.itemId, level)} lên +${level + 1}.`, ...detail };
}

// Atomic: the candidate is complete before anything is committed. The roll is
// injected so tests are deterministic; it is not stored in the save, so a
// reload may retry (decision of 11/11/2026).
export function enhanceItem(state: GameState, slotIndex: number, rng: () => number = Math.random,
  options: EnhancementOptions = {}): EnhancementResult {
  const preview = previewEnhancement(state, slotIndex, options);
  if (!preview.ok || !preview.step || preview.itemId === undefined || preview.level === undefined) return { ok: false, message: preview.message };
  const { itemId, level, step, free } = preview;
  const roll = rng();
  if (!Number.isFinite(roll) || roll < 0 || roll >= 1) return fail('Kết quả ngẫu nhiên không hợp lệ. Vật phẩm và nguyên liệu được giữ nguyên.');
  const success = roll < step.chance;
  const nextLevel = success ? level + 1 : step.failLevel;
  const candidate: GameState = { ...state, inventory: state.inventory.map(slot => ({ ...slot })), coins: { ...state.coins },
    marsh: { ...state.marsh }, enhancements: { ...state.enhancements } };
  const target = candidate.inventory[slotIndex];
  if (nextLevel > 0) target.enhancement = nextLevel as EnhancementLevel; else delete target.enhancement;
  // An equipment slot follows its copy when no other owned copy keeps the old level.
  if (nextLevel !== level && !candidate.inventory.some(slot => slot.itemId === itemId && (slot.enhancement ?? 0) === level)) {
    for (const slot of Object.keys(candidate.equipped) as EquipmentSlotId[]) {
      if (candidate.equipped[slot] === itemId && candidate.enhancements[slot] === level) candidate.enhancements[slot] = nextLevel;
    }
  }
  if (free) candidate.marsh.freeEnhance = false;
  else {
    candidate.coins.copper -= step.copper;
    for (const [id, quantity] of Object.entries(step.materials) as [ItemId, number][]) {
      if (!removeItem(candidate, id, quantity)) return fail('Không thể dùng nguyên liệu. Vật phẩm và tiền được giữ nguyên.');
    }
  }
  Object.assign(state, candidate);
  if (success) return { ok: true, outcome: 'success', level: nextLevel, message: `Thành công! ${itemLabel(itemId, nextLevel)}.` };
  return nextLevel < level
    ? { ok: true, outcome: 'downgraded', level: nextLevel, message: `Thất bại. ${ITEMS[itemId].name} tụt xuống +${nextLevel}; nguyên liệu đã mất.` }
    : { ok: true, outcome: 'failed', level: nextLevel, message: `Thất bại. ${itemLabel(itemId, nextLevel)} giữ nguyên cấp; nguyên liệu đã mất.` };
}
