import { BAG_CAPACITY, ITEMS } from './catalog';
import { bagWithItem, updateQuests } from './state';
import type { ActionResult, EquipmentSlotId, GameState, InventorySlot } from './types';

// V05-02 inn stash (GDD câu 38: túi giới hạn ô, có kho). Playtest capacity.
// Moves are whole slots and atomic. The caller checks the player is at the inn.
export const STASH_CAPACITY = 24;
const EQUIPMENT_SLOTS: readonly EquipmentSlotId[] = ['swordsman', 'mage', 'archer', 'cleric', 'armor'];

const ok = (message: string): ActionResult => ({ ok: true, message });
const fail = (message: string): ActionResult => ({ ok: false, message });
export const slotLabel = (slot: InventorySlot): string =>
  `${slot.quantity} ${ITEMS[slot.itemId].name}${slot.enhancement ? ` +${slot.enhancement}` : ''}`;

/** Every equipped copy (item and level) must stay in the bag after a move. */
function keepsEquippedCopies(state: GameState, bag: readonly InventorySlot[]): boolean {
  const needed = new Map<string, number>();
  for (const slot of EQUIPMENT_SLOTS) {
    const id = state.equipped[slot];
    if (id !== null) needed.set(`${id}:${state.enhancements[slot]}`, (needed.get(`${id}:${state.enhancements[slot]}`) ?? 0) + 1);
  }
  return [...needed].every(([key, count]) =>
    bag.reduce((sum, slot) => sum + (`${slot.itemId}:${slot.enhancement ?? 0}` === key ? slot.quantity : 0), 0) >= count);
}

/** Stash merge: plain stacks fill existing stash stacks; enhanced copies keep their own slot. */
function stashWith(stash: readonly InventorySlot[], moved: InventorySlot): InventorySlot[] | null {
  const next = stash.map(slot => ({ ...slot }));
  if (moved.enhancement) return next.length < STASH_CAPACITY ? [...next, { ...moved }] : null;
  const stack = ITEMS[moved.itemId].stack;
  let remaining = moved.quantity;
  for (const slot of next) {
    if (slot.itemId !== moved.itemId || slot.enhancement) continue;
    const taken = Math.min(stack - slot.quantity, remaining);
    slot.quantity += taken; remaining -= taken;
  }
  while (remaining > 0) {
    if (next.length >= STASH_CAPACITY) return null;
    const quantity = Math.min(stack, remaining);
    next.push({ itemId: moved.itemId, quantity }); remaining -= quantity;
  }
  return next;
}

/** Bag merge reuses the bag's own stacking rules; an enhanced copy needs a free slot. */
function bagWith(bag: readonly InventorySlot[], moved: InventorySlot): InventorySlot[] | null {
  if (moved.enhancement) return bag.length < BAG_CAPACITY ? [...bag.map(slot => ({ ...slot })), { ...moved }] : null;
  return bagWithItem([...bag], moved.itemId, moved.quantity);
}

export function depositItem(state: GameState, bagIndex: number): ActionResult {
  const slot = Number.isSafeInteger(bagIndex) ? state.inventory[bagIndex] : undefined;
  if (!slot) return fail('Không có vật phẩm ở ô này.');
  const bag = state.inventory.filter((_, index) => index !== bagIndex).map(owned => ({ ...owned }));
  if (!keepsEquippedCopies(state, bag)) return fail('Hãy tháo vật phẩm khỏi bộ trang bị trước khi cất vào kho.');
  const stash = stashWith(state.stash, slot);
  if (!stash) return fail('Kho đã đầy. Vật phẩm được giữ nguyên trong túi.');
  state.inventory = bag;
  state.stash = stash;
  updateQuests(state);
  return ok(`Đã cất ${slotLabel(slot)} vào kho.`);
}

export function withdrawItem(state: GameState, stashIndex: number): ActionResult {
  const slot = Number.isSafeInteger(stashIndex) ? state.stash[stashIndex] : undefined;
  if (!slot) return fail('Không có vật phẩm ở ô kho này.');
  const bag = bagWith(state.inventory, slot);
  if (!bag) return fail('Túi không đủ chỗ. Vật phẩm được giữ nguyên trong kho.');
  state.inventory = bag;
  state.stash = state.stash.filter((_, index) => index !== stashIndex).map(owned => ({ ...owned }));
  updateQuests(state);
  return ok(`Đã lấy ${slotLabel(slot)} khỏi kho.`);
}
