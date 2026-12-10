// Historical v4 storage contract. Never derive this from live catalogs, combat
// tuning or stat helpers: new content belongs to a new payload version.
// v1–v3 had the same numeric bounds; storage.ts retains their narrower ID sets.
export const SAVE_V4_IDS = Object.freeze({
  races: Object.freeze(['human', 'elf', 'dwarf', 'beast'] as const),
  classes: Object.freeze(['civilian', 'swordsman', 'mage', 'archer', 'cleric'] as const),
  items: Object.freeze(['ore', 'herb', 'wood', 'fang', 'moon-shard', 'sword', 'staff', 'bow', 'focus', 'armor', 'hp-potion', 'mp-potion'] as const),
  recipes: Object.freeze(['sword', 'staff', 'bow', 'focus', 'armor', 'hp-potion', 'mp-potion'] as const),
  quests: Object.freeze(['work', 'seal', 'boss', 'trail', 'eclipse'] as const),
  zones: Object.freeze(['town', 'forest', 'dungeon', 'ruins'] as const),
  wolves: Object.freeze(['ruins-wolf-1', 'ruins-wolf-2', 'ruins-wolf-3'] as const),
  companionCommands: Object.freeze(['follow', 'attack', 'defend', 'retreat', 'hold'] as const),
});

export const SAVE_V4_RULES = Object.freeze({
  bagCapacity: 12,
  maxLevel: 100,
  baseHp: Object.freeze({ civilian: 100, swordsman: 120, mage: 96, archer: 108, cleric: 104 }),
  baseMp: Object.freeze({ civilian: 60, swordsman: 60, mage: 110, archer: 80, cleric: 100 }),
  hpPerLevel: 12,
  mpPerLevel: 8,
  firstLevelXp: 40,
  xpStep: 25,
  potionCooldown: 5,
  workOreGoal: 3,
  sealKillGoal: 3,
  companionMaxHp: 90,
  maxWalletBalance: 1_000_000_000,
  stack: Object.freeze({ ore: 20, herb: 20, wood: 20, fang: 20, 'moon-shard': 20,
    sword: 1, staff: 1, bow: 1, focus: 1, armor: 1, 'hp-potion': 10, 'mp-potion': 10 }),
});
