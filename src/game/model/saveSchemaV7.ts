import { SAVE_V6_IDS, SAVE_V6_RULES } from './saveSchemaV6';

// The v7 contract extends, but never changes, the frozen historical v6 schema.
// It deliberately does not consult gameplay catalogs or runtime availability.
export const SAVE_V7_IDS = Object.freeze({
  ...SAVE_V6_IDS,
  items: Object.freeze([...SAVE_V6_IDS.items, 'might-tonic', 'swift-tonic', 'guard-tonic'] as const),
  recipes: Object.freeze([...SAVE_V6_IDS.recipes, 'might-tonic', 'swift-tonic', 'guard-tonic'] as const),
  buffs: Object.freeze(['might', 'swift', 'guard'] as const),
});

export const SAVE_V7_RULES = Object.freeze({
  ...SAVE_V6_RULES,
  stack: Object.freeze({ ...SAVE_V6_RULES.stack, 'might-tonic': 10, 'swift-tonic': 10, 'guard-tonic': 10 }),
  /** Longest tonic duration a v7 payload may hold, in seconds. */
  maxBuffSeconds: 60,
  /** Inn stash slots (V05-02). */
  stashCapacity: 24,
});
