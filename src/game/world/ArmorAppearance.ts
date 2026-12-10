import type { ItemId } from '../model/types';

/** Visual equipment only. Historical boolean callers keep the traveling armor;
 * live callers pass the equipped item ID, without changing save/model data. */
export type ArmorAppearance = boolean | 'armor' | 'ward-armor' | null;

export function armorAppearanceId(value: ItemId | boolean | null | undefined): 'armor' | 'ward-armor' | null {
  return value === 'ward-armor' ? value : value === true || value === 'armor' ? 'armor' : null;
}
