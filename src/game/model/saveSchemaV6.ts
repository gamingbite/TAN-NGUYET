import { SAVE_V5_IDS, SAVE_V5_RULES } from './saveSchemaV5';

// The v6 contract extends, but never changes, the frozen historical v5 schema.
// It deliberately does not consult gameplay catalogs or runtime availability.
export const SAVE_V6_IDS = Object.freeze({
  ...SAVE_V5_IDS,
  items: Object.freeze([...SAVE_V5_IDS.items, 'moon-mud', 'marsh-scale', 'still-shard'] as const),
  quests: Object.freeze([...SAVE_V5_IDS.quests, 'kiln', 'nets', 'leech'] as const),
  zones: Object.freeze([...SAVE_V5_IDS.zones, 'marsh', 'mudcave'] as const),
  /** Only equipment may carry an enhancement level. */
  enhanceable: Object.freeze(['sword', 'staff', 'bow', 'focus', 'armor', 'ward-armor'] as const),
  equipmentSlots: Object.freeze(['swordsman', 'mage', 'archer', 'cleric', 'armor'] as const),
});

export const SAVE_V6_RULES = Object.freeze({
  ...SAVE_V5_RULES,
  stack: Object.freeze({ ...SAVE_V5_RULES.stack, 'moon-mud': 20, 'marsh-scale': 20, 'still-shard': 20 }),
  maxEnhancement: 5,
  marshKillGoal: 5,
});
