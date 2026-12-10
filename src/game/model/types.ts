export type RaceId = 'human' | 'elf' | 'dwarf' | 'beast';
export type ClassId = 'civilian' | 'swordsman' | 'mage' | 'archer' | 'cleric';
export type RuntimeZoneId = 'town' | 'forest' | 'dungeon' | 'ruins' | 'mistlands' | 'watchtower' | 'marsh' | 'mudcave';
/** Every zone of the save schema is playable since V04-05; the two names are kept for future schema-first zones. */
export type ZoneId = RuntimeZoneId;
export type QuestId = 'work' | 'seal' | 'boss' | 'trail' | 'eclipse' | 'echoes' | 'marks' | 'beacons' | 'weaver' | 'kiln' | 'nets' | 'leech';
export type QuestStatus = 'locked' | 'active' | 'ready' | 'done';
export type ItemId = 'ore' | 'herb' | 'wood' | 'fang' | 'moon-shard' | 'sword' | 'staff' | 'bow' | 'focus' | 'armor' | 'ward-armor' | 'hp-potion' | 'mp-potion'
  | 'moon-mud' | 'marsh-scale' | 'still-shard' | 'might-tonic' | 'swift-tonic' | 'guard-tonic';
export type RecipeId = 'sword' | 'staff' | 'bow' | 'focus' | 'armor' | 'ward-armor' | 'hp-potion' | 'mp-potion'
  | 'might-tonic' | 'swift-tonic' | 'guard-tonic';
/** The single main alchemy buff a character may carry at a time (GDD 4.1, câu 57). */
export type BuffId = 'might' | 'swift' | 'guard';
export interface ActiveBuff { id: BuffId; remaining: number }
export type ChapterMarkId = 'mark-west' | 'mark-north' | 'mark-east';
export type ChapterRiftId = 'rift-north' | 'rift-south';
export interface ChapterProgress {
  metResearcher: boolean;
  marks: ChapterMarkId[];
  closedRifts: ChapterRiftId[];
  bossDefeated: boolean;
  secretFound: boolean;
}
export type CompanionCommand = 'follow' | 'attack' | 'defend' | 'retreat' | 'hold';
export interface CompanionHoldPoint { zone: ZoneId; x: number; y: number }
export interface CompanionContract {
  id: 'guard';
  hp: number;
  command: CompanionCommand;
  departed: boolean;
  hold: CompanionHoldPoint | null;
}

export interface CharacterAppearance {
  name: string;
  race: RaceId;
  gender: 'female' | 'male';
  hair: 'short' | 'long' | 'braid';
  hairColor: string;
  skinColor: string;
}

export type EnhancementLevel = 1 | 2 | 3 | 4 | 5;
export type EquipmentSlotId = 'swordsman' | 'mage' | 'archer' | 'cleric' | 'armor';
/** An enhanced copy is its own single-item slot and never stacks. */
export interface InventorySlot { itemId: ItemId; quantity: number; enhancement?: EnhancementLevel }
export interface MarshProgress { kilnOpen: boolean; freeEnhance: boolean; kills: number; bossDefeated: boolean }
export interface ItemDefinition {
  id: ItemId;
  name: string;
  description: string;
  icon: string;
  kind: 'material' | 'weapon' | 'armor' | 'potion';
  stack: number;
  buy: number;
  sell: number;
  classId?: ClassId;
  power?: number;
}
export interface RecipeDefinition {
  id: RecipeId;
  name: string;
  station: 'forge' | 'alchemy';
  ingredients: Partial<Record<ItemId, number>>;
  output: ItemId;
}
export interface QuestDefinition {
  id: QuestId;
  name: string;
  description: string;
  rewardCopper: number;
  rewardXp: number;
  rewardSilver?: number;
  rewardItems?: Partial<Record<ItemId, number>>;
}

export interface GameState {
  version: 7;
  /** Active alchemy tonic, or null. Only one main buff exists at a time. */
  buff: ActiveBuff | null;
  chapter: ChapterProgress;
  marsh: MarshProgress;
  /** Enhancement level (0–5) of the copy equipped in each slot. */
  enhancements: Record<EquipmentSlotId, number>;
  pve: { wolfKills: string[]; bossDefeated: boolean };
  companion: CompanionContract | null;
  character: CharacterAppearance;
  classId: ClassId;
  unlockedClasses: ClassId[];
  level: number;
  xp: number;
  hp: number;
  mp: number;
  inventory: InventorySlot[];
  /** V05-02 inn stash in town; same slot rules as the bag, never holds an equipped copy. */
  stash: InventorySlot[];
  equipped: { swordsman: ItemId | null; mage: ItemId | null; archer: ItemId | null; cleric: ItemId | null; armor: ItemId | null };
  learnedRecipes: RecipeId[];
  coins: { copper: number; silver: number; gold: number };
  quests: Record<QuestId, QuestStatus>;
  progress: {
    oreMined: number;
    craftedEquipment: boolean;
    brewedPotion: boolean;
    learnedClass: boolean;
    sealBroken: boolean;
    sealKills: number;
    sealResolved: boolean;
    bossDefeated: boolean;
    demoCompleted: boolean;
    secretFound: boolean;
    kills: number;
  };
  world: {
    zone: ZoneId;
    x: number;
    y: number;
    elapsedSeconds: number;
    discovered: Record<ZoneId, string[]>;
    visited: ZoneId[];
    travelUnlocked: boolean;
  };
  checkpoint: { zone: ZoneId; x: number; y: number };
  potionCooldown: number;
}

export interface ActionResult { ok: boolean; message: string }
export interface GameSession {
  state: GameState;
  inCombat: boolean;
  paused: boolean;
  notify: (message: string, tone?: 'info' | 'success' | 'danger') => void;
  changed: () => void;
}

export interface RectDefinition { x: number; y: number; width: number; height: number }
export interface WorldObject {
  id: string;
  kind: 'npc' | 'inn' | 'ore' | 'herb' | 'mud' | 'seal' | 'travel' | 'secret' | 'exit' | 'chapter-mark' | 'chapter-rift';
  name: string;
  x: number;
  y: number;
  role?: 'elder' | 'trainer' | 'forge' | 'alchemy' | 'merchant' | 'researcher' | 'kiln-smith' | 'changer' | 'fisher';
  nightX?: number;
  nightY?: number;
  target?: ZoneId;
  spawnX?: number;
  spawnY?: number;
}
export interface EnemyDefinition {
  id: string;
  kind: 'slime' | 'wolf' | 'wraith' | 'boss';
  x: number;
  y: number;
  eventEnemy?: boolean;
  variant?: 'mutant' | 'eclipse' | 'dasher' | 'caster' | 'weaver' | 'leechling' | 'reedstalker' | 'leech-mother';
}
export interface DecorationDefinition {
  kind: 'tree' | 'house' | 'rock' | 'bush' | 'water' | 'pillar' | 'torch' | 'flower' | 'fence';
  x: number;
  y: number;
  variant?: number;
}
export interface ZoneDefinition {
  id: ZoneId;
  name: string;
  subtitle: string;
  width: number;
  height: number;
  spawn: { x: number; y: number };
  background: number;
  paths: RectDefinition[];
  obstacles: RectDefinition[];
  decorations: DecorationDefinition[];
  objects: WorldObject[];
  enemies: EnemyDefinition[];
}
