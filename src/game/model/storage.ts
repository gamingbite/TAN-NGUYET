import { SAVE_V4_IDS, SAVE_V4_RULES } from './saveSchemaV4';
import { SAVE_V5_IDS, SAVE_V5_RULES } from './saveSchemaV5';
import { SAVE_V6_IDS, SAVE_V6_RULES } from './saveSchemaV6';
import { SAVE_V7_IDS, SAVE_V7_RULES } from './saveSchemaV7';
import type { ActionResult, GameState } from './types';

// These are stable storage addresses, independent of the JSON payload version.
export const SAVE_KEY = 'tan-nguyet-save-v1';
export const SAVE_BACKUP_PREFIX = 'tan-nguyet-save-backup-v1-';
const MAX_SAVE_LENGTH = 200_000;
const MAX_COUNTER = 1_000_000_000;
const STATUSES = ['locked', 'active', 'ready', 'done'] as const;
// Do not accept future catalog IDs inside a file claiming to be v1.
const V1_IDS = {
  races: ['human', 'elf', 'dwarf', 'beast'],
  classes: ['civilian', 'swordsman', 'mage'],
  items: ['ore', 'herb', 'wood', 'fang', 'moon-shard', 'sword', 'staff', 'armor', 'hp-potion', 'mp-potion'],
  recipes: ['sword', 'staff', 'armor', 'hp-potion', 'mp-potion'],
  quests: ['work', 'seal', 'boss'],
  zones: ['town', 'forest', 'dungeon'],
} as const;
// V2 is a complete historical schema. Future content must not become valid
// merely because the live catalog grows.
const V2_IDS = {
  races: ['human', 'elf', 'dwarf', 'beast'],
  classes: ['civilian', 'swordsman', 'mage', 'archer', 'cleric'],
  items: ['ore', 'herb', 'wood', 'fang', 'moon-shard', 'sword', 'staff', 'bow', 'focus', 'armor', 'hp-potion', 'mp-potion'],
  recipes: ['sword', 'staff', 'bow', 'focus', 'armor', 'hp-potion', 'mp-potion'],
  quests: ['work', 'seal', 'boss'],
  zones: ['town', 'forest', 'dungeon'],
} as const;
// V3 added the fixed guard contract, but no catalog IDs or PvE fields.
const V3_IDS = {
  races: ['human', 'elf', 'dwarf', 'beast'],
  classes: ['civilian', 'swordsman', 'mage', 'archer', 'cleric'],
  items: ['ore', 'herb', 'wood', 'fang', 'moon-shard', 'sword', 'staff', 'bow', 'focus', 'armor', 'hp-potion', 'mp-potion'],
  recipes: ['sword', 'staff', 'bow', 'focus', 'armor', 'hp-potion', 'mp-potion'],
  quests: ['work', 'seal', 'boss'],
  zones: ['town', 'forest', 'dungeon'],
} as const;
const V3_COMPANION_COMMANDS = ['follow', 'attack', 'defend', 'retreat', 'hold'] as const;
const V1_EQUIPMENT_KEYS = ['swordsman', 'mage', 'armor'] as const;
const V2_EQUIPMENT_KEYS = ['swordsman', 'mage', 'archer', 'cleric', 'armor'] as const;
type SaveVersion = 1 | 2 | 3 | 4 | 5 | 6 | 7;
const CURRENT_VERSION = 7;
interface ParsedStoredSave {
  state: GameState | null;
  error: string | null;
  sourceVersion: SaveVersion | null;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function integer(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}
function number(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}
function member(value: unknown, options: readonly string[]): value is string {
  return typeof value === 'string' && options.includes(value);
}
function uniqueList(value: unknown, options: readonly string[]): value is string[] {
  return Array.isArray(value) && value.length <= options.length && value.every((entry) => member(entry, options)) && new Set(value).size === value.length;
}
function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}
function position(value: unknown, zones: readonly string[]): value is Record<string, unknown> {
  return record(value) && member(value.zone, zones) && number(value.x, 0, 960) && number(value.y, 0, 640);
}

function validSlot(slot: unknown, version: SaveVersion, items: readonly string[], stacks: Readonly<Record<string, number>>): boolean {
  return record(slot) && member(slot.itemId, items) && integer(slot.quantity, 1, stacks[slot.itemId])
    && (Object.hasOwn(slot, 'enhancement')
      ? version >= 6 && exactKeys(slot, ['itemId', 'quantity', 'enhancement']) && member(slot.itemId, SAVE_V6_IDS.enhanceable)
        && integer(slot.enhancement, 1, SAVE_V6_RULES.maxEnhancement) && slot.quantity === 1
      : version < 6 || exactKeys(slot, ['itemId', 'quantity']));
}

// JSON is untrusted input. Validate every field before a scene or UI consumes it.
function validateState(value: unknown, version: SaveVersion): string | null {
  if (!record(value)) return 'Bản lưu không phải dữ liệu nhân vật hợp lệ.';
  if (value.version !== version) return 'Phiên bản bản lưu chưa được hỗ trợ. Bản lưu cũ được giữ nguyên.';
  const historicalIds = version === 1 ? V1_IDS : version === 2 ? V2_IDS : version === 3 ? V3_IDS : version === 4 ? SAVE_V4_IDS : version === 5 ? SAVE_V5_IDS : version === 6 ? SAVE_V6_IDS : SAVE_V7_IDS;
  const { races, classes, items, recipes, quests: questIds, zones } = historicalIds;
  const rules = version === 7 ? SAVE_V7_RULES : version === 6 ? SAVE_V6_RULES : version === 5 ? SAVE_V5_RULES : SAVE_V4_RULES;
  const stacks: Readonly<Record<string, number>> = rules.stack;
  // Reserved v5 chapter data must never be smuggled under a historical label.
  // Reserved v6 enhancement/marsh data is equally invalid in older payloads.
  // Reserved v7 tonic data is invalid in every older payload.
  if (version < 7 && (Object.hasOwn(value, 'buff') || Object.hasOwn(value, 'stash'))) return 'Bản lưu cũ không hỗ trợ thuốc tăng lực v0.5.';
  if (version < 6 && (Object.hasOwn(value, 'marsh') || Object.hasOwn(value, 'enhancements'))) return 'Bản lưu cũ không hỗ trợ dữ liệu cường hóa v0.4.';
  if (version < 5 && Object.hasOwn(value, 'chapter')) return 'Bản lưu cũ không hỗ trợ tiến độ chương v0.3.';
  if (version < 3 && Object.hasOwn(value, 'companion')) return 'Bản lưu cũ không hỗ trợ dữ liệu đồng hành.';
  if (version < 4 && Object.hasOwn(value, 'pve')) return 'Bản lưu cũ không hỗ trợ tiến độ nhánh PvE.';
  const character = value.character;
  if (!record(character) || typeof character.name !== 'string' || character.name.trim().length < 1 || character.name.length > 24 || /[\u0000-\u001f\u007f]/.test(character.name)
    || !member(character.race, races) || !member(character.gender, ['female', 'male']) || !member(character.hair, ['short', 'long', 'braid'])
    || typeof character.hairColor !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(character.hairColor)
    || typeof character.skinColor !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(character.skinColor)) return 'Ngoại hình hoặc tên trong bản lưu không hợp lệ.';
  if (!member(value.classId, classes) || !uniqueList(value.unlockedClasses, classes) || !value.unlockedClasses.includes('civilian') || !value.unlockedClasses.includes(value.classId)) return 'Class trong bản lưu không hợp lệ.';
  if (!integer(value.level, 1, rules.maxLevel) || !integer(value.xp, 0, rules.firstLevelXp + (value.level - 1) * rules.xpStep - 1)
    || (value.level === rules.maxLevel && value.xp !== 0)) return 'Cấp hoặc XP trong bản lưu không hợp lệ.';
  // Class and level are validated before indexing the frozen historical stats.
  const classId = value.classId as keyof typeof rules.baseHp;
  const hpLimit = rules.baseHp[classId] + (value.level - 1) * rules.hpPerLevel;
  const mpLimit = rules.baseMp[classId] + (value.level - 1) * rules.mpPerLevel;
  if (!number(value.hp, 0, hpLimit) || !number(value.mp, 0, mpLimit) || !number(value.potionCooldown, 0, rules.potionCooldown)) return 'HP, MP hoặc hồi chiêu trong bản lưu không hợp lệ.';
  if (!Array.isArray(value.inventory) || value.inventory.length > rules.bagCapacity
    || !value.inventory.every((slot: unknown) => validSlot(slot, version, items, stacks))) return 'Túi đồ trong bản lưu không hợp lệ.';
  const equipped = value.equipped;
  if (!record(equipped) || !exactKeys(equipped, version === 1 ? V1_EQUIPMENT_KEYS : V2_EQUIPMENT_KEYS)
    || ![null, 'sword'].includes(equipped.swordsman as string | null) || ![null, 'staff'].includes(equipped.mage as string | null)
    || !(version >= 5 ? [null, 'armor', 'ward-armor'] : [null, 'armor']).includes(equipped.armor as string | null)
    || (version !== 1 && (![null, 'bow'].includes(equipped.archer as string | null) || ![null, 'focus'].includes(equipped.cleric as string | null)))) return 'Trang bị trong bản lưu không hợp lệ.';
  for (const id of Object.values(equipped)) {
    if (id !== null && !value.inventory.some((slot) => record(slot) && slot.itemId === id)) return 'Bản lưu thiếu vật phẩm đang trang bị.';
  }
  if ((equipped.swordsman !== null && !value.unlockedClasses.includes('swordsman')) || (equipped.mage !== null && !value.unlockedClasses.includes('mage'))
    || (version !== 1 && ((equipped.archer !== null && !value.unlockedClasses.includes('archer'))
      || (equipped.cleric !== null && !value.unlockedClasses.includes('cleric'))))) return 'Bộ trang bị yêu cầu Class chưa học.';
  if (!uniqueList(value.learnedRecipes, recipes)) return 'Công thức trong bản lưu không hợp lệ.';
  const coins = value.coins;
  const walletLimit = version >= 4 ? rules.maxWalletBalance : MAX_COUNTER;
  if (!record(coins) || !integer(coins.copper, 0, walletLimit) || !integer(coins.silver, 0, walletLimit) || !integer(coins.gold, 0, walletLimit)) return 'Tiền trong bản lưu không hợp lệ.';
  const quests = value.quests;
  if (!record(quests) || !exactKeys(quests, questIds) || !questIds.every((id) => member(quests[id], STATUSES))) return 'Nhiệm vụ trong bản lưu không hợp lệ.';
  const progress = value.progress;
  if (!record(progress) || !['oreMined', 'sealKills', 'kills'].every((key) => integer(progress[key], 0, MAX_COUNTER))
    || !['craftedEquipment', 'brewedPotion', 'learnedClass', 'sealBroken', 'sealResolved', 'bossDefeated', 'demoCompleted', 'secretFound'].every((key) => typeof progress[key] === 'boolean')) return 'Tiến độ trong bản lưu không hợp lệ.';
  if (progress.learnedClass !== (value.unlockedClasses.length > 1)) return 'Trạng thái học Class không nhất quán.';
  if (progress.sealResolved && (!progress.sealBroken || (progress.sealKills as number) < rules.sealKillGoal)) return 'Trạng thái phong ấn không nhất quán.';
  if ((quests.work === 'ready' || quests.work === 'done') && ((progress.oreMined as number) < rules.workOreGoal || !progress.craftedEquipment)) return 'Mục tiêu nghề nghiệp trong bản lưu chưa hoàn thành.';
  if (quests.seal !== 'locked' && quests.work !== 'done') return 'Chuỗi nhiệm vụ trong bản lưu không nhất quán.';
  if ((quests.seal === 'ready' || quests.seal === 'done') && (!progress.sealBroken || !progress.sealResolved || (progress.sealKills as number) < rules.sealKillGoal)) return 'Mục tiêu phong ấn trong bản lưu chưa hoàn thành.';
  if (quests.boss !== 'locked' && quests.seal !== 'done') return 'Nhiệm vụ Boss chưa được mở hợp lệ.';
  if ((quests.boss === 'ready' || quests.boss === 'done') && !progress.bossDefeated) return 'Mục tiêu Boss trong bản lưu chưa hoàn thành.';
  if (progress.demoCompleted !== (quests.boss === 'done')) return 'Trạng thái kết thúc demo không nhất quán.';
  const world = value.world;
  if (!position(world, zones) || !number(world.elapsedSeconds, 0, MAX_COUNTER) || !uniqueList(world.visited, zones) || !world.visited.includes('town') || !world.visited.includes(world.zone as string)
    || typeof world.travelUnlocked !== 'boolean' || (world.travelUnlocked && !world.visited.includes('forest'))) return 'Vị trí hoặc khám phá trong bản lưu không hợp lệ.';
  if (!record(world.discovered) || !exactKeys(world.discovered, zones) || !zones.every((zone) => {
    const cells = (world.discovered as Record<string, unknown>)[zone];
    return Array.isArray(cells) && cells.length <= 600 && new Set(cells).size === cells.length && cells.every((cell) => {
      if (typeof cell !== 'string' || !/^\d{1,2},\d{1,2}$/.test(cell)) return false;
      const [col, row] = cell.split(',').map(Number);
      return col >= 0 && col < 30 && row >= 0 && row < 20;
    });
  })) return 'Sương mù khám phá trong bản lưu không hợp lệ.';
  if (!position(value.checkpoint, zones) || !world.visited.includes(value.checkpoint.zone as string)) return 'Checkpoint trong bản lưu không hợp lệ.';
  if (version >= 4) {
    const pve = value.pve;
    if (!record(pve) || !exactKeys(pve, ['wolfKills', 'bossDefeated']) || !uniqueList(pve.wolfKills, SAVE_V4_IDS.wolves)
      || typeof pve.bossDefeated !== 'boolean') return 'Tiến độ Di tích Nguyệt Thực không hợp lệ.';
    if (quests.trail !== 'locked' && !progress.demoCompleted) return 'Nhánh PvE chỉ mở sau khi nộp Boss cũ.';
    if (quests.trail === 'locked' && pve.wolfKills.length > 0) return 'Chưa nhận nhiệm vụ sói biến dị.';
    if ((quests.trail === 'ready' || quests.trail === 'done') && pve.wolfKills.length !== SAVE_V4_IDS.wolves.length) return 'Chưa hạ đủ ba sói biến dị khác nhau.';
    if (quests.eclipse !== 'locked' && quests.trail !== 'done') return 'Nhiệm vụ Nguyệt Thực chưa được mở hợp lệ.';
    if (pve.bossDefeated && quests.eclipse === 'locked') return 'Chưa nhận nhiệm vụ Boss Nguyệt Thực.';
    if ((quests.eclipse === 'ready' || quests.eclipse === 'done') && !pve.bossDefeated) return 'Mục tiêu Boss Nguyệt Thực chưa hoàn thành.';
    if ((pve.wolfKills.length > 0 || pve.bossDefeated) && !world.visited.includes('ruins')) return 'Tiến độ di tích chưa có lần tới hợp lệ.';
    const discoveries = world.discovered as Record<string, string[]>;
    const checkpoint = value.checkpoint as Record<string, unknown>;
    const ruinsReached = world.zone === 'ruins' || world.visited.includes('ruins') || checkpoint.zone === 'ruins'
      || discoveries.ruins.length > 0;
    if (ruinsReached && (!progress.demoCompleted || quests.trail === 'locked')) return 'Di tích Nguyệt Thực chưa được mở hợp lệ.';
    if (discoveries.ruins.length > 0 && !world.visited.includes('ruins')) return 'Khám phá di tích chưa có lần tới hợp lệ.';
  }
  if (version >= 3) {
    if (!Object.hasOwn(value, 'companion')) return 'Bản lưu thiếu trạng thái đồng hành.';
    const companion = value.companion;
    if (companion !== null) {
      if (!record(companion) || !exactKeys(companion, ['id', 'hp', 'command', 'departed', 'hold'])
        || companion.id !== 'guard' || !number(companion.hp, Number.MIN_VALUE, rules.companionMaxHp)
        || !member(companion.command, version === 3 ? V3_COMPANION_COMMANDS : SAVE_V4_IDS.companionCommands) || typeof companion.departed !== 'boolean') return 'Hợp đồng đồng hành trong bản lưu không hợp lệ.';
      if (companion.departed !== (world.zone !== 'town')) return 'Trạng thái chuyến đồng hành không nhất quán.';
      if (companion.command === 'hold') {
        if (!position(companion.hold, zones) || !exactKeys(companion.hold, ['zone', 'x', 'y'])
          || companion.hold.zone !== world.zone) return 'Điểm giữ vị trí đồng hành không hợp lệ.';
      } else if (companion.hold !== null) return 'Chỉ lệnh Giữ vị trí mới có điểm giữ chỗ.';
    }
  }
  if (version >= 5) {
    const chapterError = validateChapter(value, quests, world);
    if (chapterError) return chapterError;
  }
  if (version >= 6) {
    const marshError = validateMarsh(value, quests, world);
    if (marshError) return marshError;
  }
  if (version >= 7) {
    const buff = value.buff;
    if (!Object.hasOwn(value, 'buff')) return 'Bản lưu thiếu trạng thái thuốc tăng lực.';
    if (!Array.isArray(value.stash) || value.stash.length > SAVE_V7_RULES.stashCapacity || !value.stash.every((slot: unknown) => validSlot(slot, version, items, stacks))) return 'Kho đồ trong bản lưu không hợp lệ.';
    if ((value.stash as { itemId: string }[]).some(slot => slot.itemId === 'ward-armor') && quests.marks !== 'done') return 'Giáp hộ ấn trong kho yêu cầu công thức đã được mở qua nhiệm vụ.';
    if (buff !== null && (!record(buff) || !exactKeys(buff, ['id', 'remaining']) || !member(buff.id, SAVE_V7_IDS.buffs)
      || !number(buff.remaining, Number.MIN_VALUE, SAVE_V7_RULES.maxBuffSeconds))) return 'Thuốc tăng lực trong bản lưu không hợp lệ.';
  }
  return null;
}

function validateMarsh(value: Record<string, unknown>, quests: Record<string, unknown>, world: Record<string, unknown>): string | null {
  const enhancements = value.enhancements;
  const slots = SAVE_V6_IDS.equipmentSlots;
  if (!record(enhancements) || !exactKeys(enhancements, slots)
    || !slots.every(slot => integer(enhancements[slot], 0, SAVE_V6_RULES.maxEnhancement))) return 'Cấp cường hóa của bộ trang bị không hợp lệ.';
  const inventory = value.inventory as { itemId: string; enhancement?: number }[];
  const equipped = value.equipped as Record<string, string | null>;
  // The level belongs to an owned copy: the equipped slot only points at it.
  for (const slot of slots) {
    const id = equipped[slot]; const level = enhancements[slot] as number;
    if (id === null ? level !== 0 : !inventory.some(owned => owned.itemId === id && (owned.enhancement ?? 0) === level)) return 'Bản lưu thiếu đúng bản trang bị đã cường hóa đang dùng.';
  }
  const marsh = value.marsh;
  if (!record(marsh) || !exactKeys(marsh, ['kilnOpen', 'freeEnhance', 'kills', 'bossDefeated'])
    || typeof marsh.kilnOpen !== 'boolean' || typeof marsh.freeEnhance !== 'boolean' || typeof marsh.bossDefeated !== 'boolean'
    || !integer(marsh.kills, 0, SAVE_V6_RULES.marshKillGoal)) return 'Tiến độ Đầm Nguyệt Lắng không hợp lệ.';
  const visited = world.visited as string[];
  const discovered = world.discovered as Record<string, string[]>;
  const readyOrDone = (id: string): boolean => quests[id] === 'ready' || quests[id] === 'done';
  if (quests.kiln !== 'locked' && quests.weaver !== 'done') return 'Chương Đầm Nguyệt Lắng chỉ mở sau khi nộp Kẻ Dệt Sương.';
  if (readyOrDone('kiln') && !visited.includes('marsh')) return 'Chưa có lần tới Bến Lau hợp lệ.';
  if (marsh.kilnOpen !== (quests.kiln === 'done')) return 'Trạng thái Lò Cường Hóa không khớp nhiệm vụ.';
  if (marsh.freeEnhance && quests.kiln !== 'done') return 'Lượt cường hóa miễn phí chưa được mở hợp lệ.';
  if (quests.nets !== 'locked' && quests.kiln !== 'done') return 'Nhiệm vụ Lưới rách chưa được mở hợp lệ.';
  if (marsh.kills > 0 && (quests.nets === 'locked' || !visited.includes('marsh'))) return 'Số quái đầm chưa có nhiệm vụ hoặc lần tới hợp lệ.';
  if (readyOrDone('nets') && marsh.kills !== SAVE_V6_RULES.marshKillGoal) return 'Chưa hạ đủ quái đầm cho Lưới rách.';
  if (quests.leech !== 'locked' && quests.nets !== 'done') return 'Nhiệm vụ Mẹ Đỉa Trăng chưa được mở hợp lệ.';
  if (marsh.bossDefeated && (quests.leech === 'locked' || !visited.includes('mudcave'))) return 'Chưa có lần hạ Mẹ Đỉa Trăng hợp lệ.';
  if (readyOrDone('leech') && !marsh.bossDefeated) return 'Mục tiêu Mẹ Đỉa Trăng chưa hoàn thành.';
  const checkpoint = value.checkpoint as Record<string, unknown>;
  for (const zone of ['marsh', 'mudcave']) {
    const reached = world.zone === zone || checkpoint.zone === zone || visited.includes(zone) || discovered[zone].length > 0;
    const unlocked = zone === 'marsh' ? quests.weaver === 'done' && quests.kiln !== 'locked'
      : quests.nets === 'done' && quests.leech !== 'locked';
    if (reached && !unlocked) return 'Khu vực Đầm Nguyệt Lắng chưa được mở hợp lệ.';
    if (discovered[zone].length > 0 && !visited.includes(zone)) return 'Khám phá Đầm Nguyệt Lắng chưa có lần tới hợp lệ.';
  }
  return null;
}

function validateChapter(value: Record<string, unknown>, quests: Record<string, unknown>, world: Record<string, unknown>): string | null {
  const chapter = value.chapter;
  if (!record(chapter) || !exactKeys(chapter, ['metResearcher', 'marks', 'closedRifts', 'bossDefeated', 'secretFound'])
    || typeof chapter.metResearcher !== 'boolean' || typeof chapter.bossDefeated !== 'boolean'
    || chapter.secretFound !== false || !uniqueList(chapter.marks, SAVE_V5_IDS.marks)
    || !uniqueList(chapter.closedRifts, SAVE_V5_IDS.rifts)) return 'Tiến độ chương Dư âm Tàn Nguyệt không hợp lệ.';
  const visited = world.visited as string[];
  const discovered = world.discovered as Record<string, string[]>;
  const readyOrDone = (id: string): boolean => quests[id] === 'ready' || quests[id] === 'done';
  if (quests.echoes !== 'locked' && quests.eclipse !== 'done') return 'Chương mới chỉ mở sau khi nộp Trái tim Nguyệt Thực.';
  if (chapter.metResearcher && (quests.echoes === 'locked' || !visited.includes('mistlands'))) return 'Chưa có lần gặp người khảo cứu hợp lệ.';
  if (readyOrDone('echoes') && !chapter.metResearcher) return 'Chưa gặp người khảo cứu để hoàn thành Dư âm trong tro.';
  if (quests.marks !== 'locked' && quests.echoes !== 'done') return 'Nhiệm vụ dấu khắc chưa được mở hợp lệ.';
  if (chapter.marks.length > 0 && (quests.marks === 'locked' || !visited.includes('mistlands'))) return 'Dấu khắc chưa có nhiệm vụ hoặc lần tới hợp lệ.';
  if (readyOrDone('marks') && chapter.marks.length !== SAVE_V5_IDS.marks.length) return 'Chưa đọc đủ ba dấu khắc khác nhau.';
  if (quests.beacons !== 'locked' && quests.marks !== 'done') return 'Nhiệm vụ khe nứt chưa được mở hợp lệ.';
  if (chapter.closedRifts.length > 0 && (quests.beacons === 'locked' || !visited.includes('mistlands'))) return 'Khe nứt chưa có nhiệm vụ hoặc lần tới hợp lệ.';
  if (readyOrDone('beacons') && chapter.closedRifts.length !== SAVE_V5_IDS.rifts.length) return 'Chưa khép đủ hai khe nứt khác nhau.';
  if (quests.weaver !== 'locked' && quests.beacons !== 'done') return 'Nhiệm vụ Kẻ Dệt Sương chưa được mở hợp lệ.';
  if (chapter.bossDefeated && (quests.weaver === 'locked' || !visited.includes('watchtower'))) return 'Chưa có lần hạ Kẻ Dệt Sương hợp lệ.';
  if (readyOrDone('weaver') && !chapter.bossDefeated) return 'Mục tiêu Kẻ Dệt Sương chưa hoàn thành.';
  for (const zone of ['mistlands', 'watchtower']) {
    const checkpoint = value.checkpoint as Record<string, unknown>;
    const reached = world.zone === zone || checkpoint.zone === zone || visited.includes(zone) || discovered[zone].length > 0;
    const unlocked = zone === 'mistlands' ? quests.eclipse === 'done' && quests.echoes !== 'locked'
      : quests.beacons === 'done' && quests.weaver !== 'locked';
    if (reached && !unlocked) return 'Khu vực chương mới chưa được mở hợp lệ.';
    if (discovered[zone].length > 0 && !visited.includes(zone)) return 'Khám phá chương mới chưa có lần tới hợp lệ.';
  }
  const recipes = value.learnedRecipes as string[];
  if (recipes.includes('ward-armor') !== (quests.marks === 'done')) return 'Công thức Giáp hộ ấn không khớp nhiệm vụ dấu khắc.';
  if ((value.inventory as { itemId: string }[]).some(slot => slot.itemId === 'ward-armor') && quests.marks !== 'done') return 'Giáp hộ ấn yêu cầu công thức đã được mở qua nhiệm vụ.';
  return null;
}

function parseStoredSave(raw: string): ParsedStoredSave {
  if (raw.length > MAX_SAVE_LENGTH) return { state: null, sourceVersion: null, error: 'Bản lưu quá lớn hoặc đã bị sửa. Dữ liệu được giữ nguyên.' };
  try {
    const value: unknown = JSON.parse(raw);
    const sourceVersion: SaveVersion | null = record(value) && (value.version === 1 || value.version === 2 || value.version === 3 || value.version === 4 || value.version === 5 || value.version === 6 || value.version === 7)
      ? value.version : null;
    if (sourceVersion === null) return { state: null, sourceVersion: null, error: 'Phiên bản bản lưu chưa được hỗ trợ. Bản lưu cũ được giữ nguyên.' };
    const error = validateState(value, sourceVersion);
    if (error) return { state: null, error, sourceVersion: null };
    // JSON.parse owns a fresh object tree. Migration changes only the version
    // and absent historical fields; it never writes storage or alters raw bytes.
    const legacy = value as unknown as GameState;
    const state: GameState = sourceVersion === CURRENT_VERSION ? legacy : sourceVersion === 6 ? {
      // v0.5: a v6 save keeps every enhancement and marsh field; it only gains no buff and an empty stash.
      ...legacy, version: CURRENT_VERSION, buff: null, stash: [],
    } : {
      ...legacy, version: CURRENT_VERSION, buff: null, stash: [],
      equipped: sourceVersion === 1 ? { ...legacy.equipped, archer: null, cleric: null } : legacy.equipped,
      companion: sourceVersion < 3 ? null : legacy.companion,
      quests: { ...legacy.quests, ...(sourceVersion < 4 ? { trail: 'locked' as const, eclipse: 'locked' as const } : {}),
        ...(sourceVersion < 5 ? { echoes: 'locked' as const, marks: 'locked' as const, beacons: 'locked' as const, weaver: 'locked' as const } : {}),
        kiln: 'locked', nets: 'locked', leech: 'locked' },
      pve: sourceVersion < 4 ? { wolfKills: [], bossDefeated: false } : legacy.pve,
      chapter: sourceVersion < 5 ? { metResearcher: false, marks: [], closedRifts: [], bossDefeated: false, secretFound: false } : legacy.chapter,
      // v0.4: migration enhances and opens nothing; position, items and guard are untouched.
      enhancements: { swordsman: 0, mage: 0, archer: 0, cleric: 0, armor: 0 },
      marsh: { kilnOpen: false, freeEnhance: false, kills: 0, bossDefeated: false },
      world: { ...legacy.world, discovered: { ...legacy.world.discovered, ...(sourceVersion < 4 ? { ruins: [] } : {}),
        ...(sourceVersion < 5 ? { mistlands: [], watchtower: [] } : {}), marsh: [], mudcave: [] } },
    };
    const migratedError = sourceVersion !== CURRENT_VERSION ? validateState(state, CURRENT_VERSION) : null;
    return migratedError
      ? { state: null, error: migratedError, sourceVersion: null }
      : { state, error: null, sourceVersion };
  } catch {
    return { state: null, sourceVersion: null, error: 'Bản lưu bị lỗi JSON. Dữ liệu được giữ nguyên, chưa ghi đè.' };
  }
}

export function parseSave(raw: string): { state: GameState | null; error: string | null } {
  const { state, error } = parseStoredSave(raw);
  return { state, error };
}

function getStorage(storage?: Storage): Storage {
  return storage ?? globalThis.localStorage;
}

export function loadGame(storage?: Storage): { state: GameState | null; error: string | null } {
  try {
    const raw = getStorage(storage).getItem(SAVE_KEY);
    return raw === null ? { state: null, error: null } : parseSave(raw);
  } catch {
    return { state: null, error: 'Trình duyệt không cho đọc bản lưu local. Hãy kiểm tra quyền lưu trữ.' };
  }
}

export function hasSave(storage?: Storage): boolean {
  try { return getStorage(storage).getItem(SAVE_KEY) !== null; }
  catch { return false; }
}

export function getSaveBackupKeys(storage?: Storage): string[] {
  try {
    const target = getStorage(storage);
    const keys: string[] = [];
    for (let index = 0; index < target.length; index += 1) {
      const key = target.key(index);
      if (key?.startsWith(SAVE_BACKUP_PREFIX)) keys.push(key);
    }
    return keys.sort().reverse();
  } catch {
    return [];
  }
}

function newBackupKey(target: Storage): string {
  const timestamp = new Date().toISOString().replace(/[.:]/g, '-');
  // Check the key before every write. Even a repeated clock/random value must
  // not replace an earlier backup.
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const random = Math.random().toString(36).slice(2, 12);
    const key = `${SAVE_BACKUP_PREFIX}${timestamp}-${random}-${attempt}`;
    if (target.getItem(key) === null) return key;
  }
  throw new Error('Cannot create a unique local save backup key.');
}

// This explicit restore operation is allowed to replace an unreadable current
// save, unlike ordinary saveGame. Preserve its exact bytes before replacing it.
export function importGame(raw: string, storage?: Storage): ActionResult {
  const parsed = parseSave(raw);
  if (parsed.error || !parsed.state) return { ok: false, message: `Không thể nhập: ${parsed.error ?? 'Bản lưu không hợp lệ.'}` };
  try {
    const target = getStorage(storage);
    const existing = target.getItem(SAVE_KEY);
    if (existing !== null) {
      const backupKey = newBackupKey(target);
      try {
        target.setItem(backupKey, existing);
      } catch {
        return { ok: false, message: 'Không tạo được bản sao lưu an toàn. Bản lưu hiện có được giữ nguyên; chưa nhập dữ liệu.' };
      }
    }
    target.setItem(SAVE_KEY, raw);
    return {
      ok: true,
      message: existing === null
        ? 'Đã khôi phục bản lưu.'
        : 'Đã khôi phục bản lưu và giữ bản cũ trong sao lưu local.',
    };
  } catch {
    return { ok: false, message: 'Không nhập được: trình duyệt chặn lưu trữ hoặc đã hết dung lượng. Bản lưu trước và các bản sao lưu được giữ nguyên.' };
  }
}

export function saveGame(state: GameState, storage?: Storage): ActionResult {
  const error = validateState(state, CURRENT_VERSION);
  if (error) return { ok: false, message: `Không thể lưu: ${error}` };
  try {
    const target = getStorage(storage);
    const existing = target.getItem(SAVE_KEY);
    const previous = existing === null ? null : parseStoredSave(existing);
    if (previous?.error) return { ok: false, message: 'Bản lưu hiện có bị lỗi hoặc khác phiên bản. Đã giữ nguyên để bạn có thể sao lưu; chưa ghi đè.' };
    const raw = JSON.stringify(state);
    if (raw.length > MAX_SAVE_LENGTH) return { ok: false, message: 'Bản lưu vượt giới hạn dung lượng; chưa ghi đè.' };
    const serialized = parseStoredSave(raw);
    if (serialized.error || serialized.sourceVersion !== CURRENT_VERSION) return { ok: false, message: 'Dữ liệu JSON của bản lưu không hợp lệ. Bản lưu trước được giữ nguyên; chưa ghi đè.' };
    if (existing !== null && previous?.sourceVersion !== CURRENT_VERSION) {
      try {
        target.setItem(newBackupKey(target), existing);
      } catch {
        return { ok: false, message: 'Không tạo được bản sao lưu phiên bản cũ an toàn. Bản lưu cũ được giữ nguyên; chưa ghi định dạng mới.' };
      }
    }
    target.setItem(SAVE_KEY, raw);
    return { ok: true, message: 'Đã lưu tiến độ trên trình duyệt này.' };
  } catch {
    return { ok: false, message: 'Không lưu được: trình duyệt chặn lưu trữ hoặc đã hết dung lượng. Bản lưu trước được giữ nguyên.' };
  }
}
