import { SAVE_V4_IDS, SAVE_V4_RULES } from './saveSchemaV4';

// The v5 contract extends, but never changes, the frozen historical v4 schema.
// It deliberately does not consult gameplay catalogs or runtime availability.
export const SAVE_V5_IDS = Object.freeze({
  ...SAVE_V4_IDS,
  items: Object.freeze([...SAVE_V4_IDS.items, 'ward-armor'] as const),
  recipes: Object.freeze([...SAVE_V4_IDS.recipes, 'ward-armor'] as const),
  quests: Object.freeze([...SAVE_V4_IDS.quests, 'echoes', 'marks', 'beacons', 'weaver'] as const),
  zones: Object.freeze([...SAVE_V4_IDS.zones, 'mistlands', 'watchtower'] as const),
  marks: Object.freeze(['mark-west', 'mark-north', 'mark-east'] as const),
  rifts: Object.freeze(['rift-north', 'rift-south'] as const),
});

export const SAVE_V5_RULES = Object.freeze({
  ...SAVE_V4_RULES,
  stack: Object.freeze({ ...SAVE_V4_RULES.stack, 'ward-armor': 1 }),
});
