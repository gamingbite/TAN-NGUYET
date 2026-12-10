import { BALANCE, BAG_CAPACITY, CLASSES, ITEMS, PVE_BOSS_ID, PVE_WOLF_IDS, QUESTS, RECIPES } from './catalog';
import type { ActionResult, CharacterAppearance, ClassId, EnemyDefinition, EquipmentSlotId, GameState, InventorySlot, ItemId, QuestId, RecipeId } from './types';
import { emptyMarshProgress, isMarshQuest, MARSH_BOSS_ID, MARSH_ENEMY_VARIANTS, MARSH_KILL_GOAL, MARSH_MUD_GOAL, MARSH_SCALE_GOAL,
  PLAYABLE_MARSH_QUESTS } from './marsh';
import { copperAfterCredit, MAX_WALLET_BALANCE } from './wallet';
import { BUFFS, tonicBuff } from './buffs';
import { CHAPTER_BOSS_ID, CHAPTER_MARK_IDS, CHAPTER_RIFT_ENEMIES, CHAPTER_RIFT_IDS, chapterPrerequisiteMet,
  chapterQuestAcceptZone, chapterQuestGoalMet, chapterQuestHandInZone, emptyChapterProgress, isChapterQuest, wardArmorUnlocked } from './chapter';

const ok = (message: string): ActionResult => ({ ok: true, message });
const fail = (message: string): ActionResult => ({ ok: false, message });
const isQuantity = (quantity: number): boolean => Number.isSafeInteger(quantity) && quantity > 0;

export function createNewState(appearance: CharacterAppearance): GameState {
  const state: GameState = {
    version: 7, buff: null, companion: null, pve: { wolfKills: [], bossDefeated: false }, chapter: emptyChapterProgress(),
    marsh: emptyMarshProgress(), enhancements: { swordsman: 0, mage: 0, archer: 0, cleric: 0, armor: 0 },
    character: { ...appearance, name: appearance.name.trim().slice(0, 24) || 'Lữ khách' },
    classId: 'civilian', unlockedClasses: ['civilian'], level: 1, xp: 0, hp: 100, mp: 60,
    inventory: [{ itemId: 'wood', quantity: 4 }, { itemId: 'herb', quantity: 4 }], stash: [],
    equipped: { swordsman: null, mage: null, archer: null, cleric: null, armor: null }, learnedRecipes: [],
    coins: { copper: 20, silver: 0, gold: 0 },
    quests: { work: 'locked', seal: 'locked', boss: 'locked', trail: 'locked', eclipse: 'locked',
      echoes: 'locked', marks: 'locked', beacons: 'locked', weaver: 'locked', kiln: 'locked', nets: 'locked', leech: 'locked' },
    progress: {
      oreMined: 0, craftedEquipment: false, brewedPotion: false, learnedClass: false,
      sealBroken: false, sealKills: 0, sealResolved: false, bossDefeated: false,
      demoCompleted: false, secretFound: false, kills: 0,
    },
    world: {
      zone: 'town', x: 480, y: 400, elapsedSeconds: 0,
      discovered: { town: [], forest: [], dungeon: [], ruins: [], mistlands: [], watchtower: [], marsh: [], mudcave: [] }, visited: ['town'], travelUnlocked: false,
    },
    checkpoint: { zone: 'town', x: 480, y: 400 }, potionCooldown: 0,
  };
  return state;
}

export function maxHp(state: GameState): number {
  return BALANCE.baseHp[state.classId] + (state.level - 1) * BALANCE.hpPerLevel;
}
export function maxMp(state: GameState): number {
  return BALANCE.baseMp[state.classId] + (state.level - 1) * BALANCE.mpPerLevel;
}

// Pure HP calculation: callers validate the living target and commit resources
// together. Healing cannot revive a defeated target or grant other rewards.
export function healedLivingHp(currentHp: number, maximumHp: number, amount: number): number | null {
  if (![currentHp, maximumHp, amount].every(Number.isFinite)
    || maximumHp <= 0 || currentHp <= 0 || currentHp > maximumHp || amount < 0) return null;
  return currentHp + Math.min(amount, maximumHp - currentHp);
}

export function xpToNext(level: number): number {
  return BALANCE.firstLevelXp + Math.max(0, level - 1) * BALANCE.xpStep;
}
export function countItem(state: GameState, id: ItemId): number {
  return state.inventory.reduce((count, slot) => count + (slot.itemId === id ? slot.quantity : 0), 0);
}

// Build a complete candidate bag before committing: no partial loot or lost money.
export function bagWithItem(inventory: InventorySlot[], id: ItemId, count: number): InventorySlot[] | null {
  const item = ITEMS[id];
  if (!item || !isQuantity(count)) return null;
  const bag = inventory.map((slot) => ({ ...slot }));
  let remaining = count;
  for (const slot of bag) {
    if (slot.itemId !== id) continue;
    const taken = Math.min(item.stack - slot.quantity, remaining);
    slot.quantity += taken;
    remaining -= taken;
    if (remaining === 0) return bag;
  }
  if (Math.ceil(remaining / item.stack) > BAG_CAPACITY - bag.length) return null;
  while (remaining > 0) {
    const quantity = Math.min(item.stack, remaining);
    bag.push({ itemId: id, quantity });
    remaining -= quantity;
  }
  return bag;
}

export function addItem(state: GameState, id: ItemId, count: number): ActionResult {
  if (id === 'ward-armor' && !wardArmorUnlocked(state)) return fail('Hãy nộp nhiệm vụ dấu khắc để mở Giáp hộ ấn trước.');
  const bag = bagWithItem(state.inventory, id, count);
  if (!bag) return fail('Túi không đủ chỗ hoặc số lượng vật phẩm không hợp lệ.');
  state.inventory = bag;
  return ok(`Nhận ${count} ${ITEMS[id].name}.`);
}

function equippedCount(state: GameState, id: ItemId): number {
  return Object.values(state.equipped).filter((equipped) => equipped === id).length;
}

const EQUIPMENT_SLOTS: readonly EquipmentSlotId[] = ['swordsman', 'mage', 'archer', 'cleric', 'armor'];

/** Highest enhancement among owned copies, or null when none is owned. */
export function bestOwnedLevel(state: Pick<GameState, 'inventory'>, id: ItemId): number | null {
  let best: number | null = null;
  for (const slot of state.inventory) if (slot.itemId === id) best = Math.max(best ?? 0, slot.enhancement ?? 0);
  return best;
}

// Materials leave the bag in slot order as before. Equipment leaves lowest
// enhancement first, and the exact copy an equipment slot points at is never taken.
export function removeItem(state: GameState, id: ItemId, count: number): boolean {
  if (!isQuantity(count) || countItem(state, id) - count < equippedCount(state, id)) return false;
  const kept = EQUIPMENT_SLOTS.filter(slot => state.equipped[slot] === id).map(slot => state.enhancements[slot]);
  const order = state.inventory.map((slot, index) => ({ slot, index })).filter(entry => entry.slot.itemId === id)
    .sort((a, b) => (a.slot.enhancement ?? 0) - (b.slot.enhancement ?? 0) || a.index - b.index);
  const taken = new Map<number, number>();
  let remaining = count;
  for (const { slot, index } of order) {
    let available = slot.quantity;
    const keptIndex = kept.indexOf(slot.enhancement ?? 0);
    if (keptIndex >= 0) { kept.splice(keptIndex, 1); available -= 1; }
    const quantity = Math.min(available, remaining);
    if (quantity > 0) { taken.set(index, quantity); remaining -= quantity; }
  }
  if (remaining > 0) return false;
  state.inventory = state.inventory.flatMap((slot, index): InventorySlot[] => {
    const quantity = taken.get(index) ?? 0;
    return slot.quantity > quantity ? [{ ...slot, quantity: slot.quantity - quantity }] : [];
  });
  return true;
}

export function gainXp(state: GameState, amount: number): void {
  if (!Number.isSafeInteger(amount) || amount <= 0 || state.level >= BALANCE.maxLevel) return;
  state.xp += amount;
  const oldHp = maxHp(state);
  const oldMp = maxMp(state);
  while (state.level < BALANCE.maxLevel && state.xp >= xpToNext(state.level)) {
    state.xp -= xpToNext(state.level);
    state.level += 1;
  }
  if (state.level === BALANCE.maxLevel) state.xp = 0;
  // Level rewards grow current resources by the new capacity, rather than healing fully.
  state.hp = Math.min(maxHp(state), state.hp + maxHp(state) - oldHp);
  state.mp = Math.min(maxMp(state), state.mp + maxMp(state) - oldMp);
}

export function learnRecipe(state: GameState, recipeId: RecipeId): ActionResult {
  if (!RECIPES[recipeId]) return fail('Không có công thức này.');
  if (state.learnedRecipes.includes(recipeId)) return fail('Bạn đã biết công thức này.');
  if (recipeId === 'ward-armor') return fail('Công thức Giáp hộ ấn chỉ được trao khi nộp nhiệm vụ dấu khắc cho An Nhiên.');
  state.learnedRecipes.push(recipeId);
  return ok(`Đã học: ${RECIPES[recipeId].name}.`);
}

export function craftItem(state: GameState, recipeId: RecipeId): ActionResult {
  const recipe = RECIPES[recipeId];
  if (!recipe || !state.learnedRecipes.includes(recipeId)) return fail('Hãy học công thức từ NPC trước.');
  if (recipeId === 'ward-armor' && !wardArmorUnlocked(state)) return fail('Hãy nộp nhiệm vụ dấu khắc để mở công thức Giáp hộ ấn.');
  const ingredients = Object.entries(recipe.ingredients) as [ItemId, number][];
  const missing = ingredients.filter(([id, quantity]) => countItem(state, id) < quantity);
  if (missing.length > 0) return fail(`Thiếu nguyên liệu: ${missing.map(([id, quantity]) => `${quantity - countItem(state, id)} ${ITEMS[id].name}`).join(', ')}.`);
  const candidate = { ...state, inventory: state.inventory.map((slot) => ({ ...slot })) };
  for (const [id, quantity] of ingredients) {
    if (!removeItem(candidate, id, quantity)) return fail('Không thể dùng nguyên liệu đang trang bị.');
  }
  const bag = bagWithItem(candidate.inventory, recipe.output, 1);
  if (!bag) return fail('Túi không đủ chỗ cho thành phẩm. Nguyên liệu được giữ nguyên.');
  state.inventory = bag;
  if (ITEMS[recipe.output].kind === 'weapon') state.progress.craftedEquipment = true;
  if (ITEMS[recipe.output].kind === 'potion') state.progress.brewedPotion = true;
  updateQuests(state);
  return ok(`Đã chế tạo ${ITEMS[recipe.output].name}.`);
}

export function buyItem(state: GameState, id: ItemId, quantity = 1): ActionResult {
  const item = ITEMS[id];
  if (!item || !isQuantity(quantity)) return fail('Số lượng mua không hợp lệ.');
  if (!Number.isSafeInteger(item.buy) || item.buy <= 0) return fail('Vật phẩm này không được bán tại thương nhân.');
  const cost = item.buy * quantity;
  if (!Number.isSafeInteger(cost) || state.coins.copper < cost) return fail('Không đủ Đồng. Bạc và Vàng không tự đổi.');
  const bag = bagWithItem(state.inventory, id, quantity);
  if (!bag) return fail('Túi không đủ chỗ. Tiền được giữ nguyên.');
  state.inventory = bag;
  state.coins.copper -= cost;
  return ok(`Mua ${quantity} ${item.name} với ${cost} Đồng.`);
}

export function sellItem(state: GameState, id: ItemId, quantity = 1): ActionResult {
  const item = ITEMS[id];
  if (!item || !isQuantity(quantity)) return fail('Số lượng bán không hợp lệ.');
  if (countItem(state, id) < quantity) return fail('Bạn không có đủ vật phẩm để bán.');
  if (countItem(state, id) - quantity < equippedCount(state, id)) return fail('Hãy tháo vật phẩm khỏi bộ trang bị trước khi bán chiếc cuối cùng.');
  const proceeds = item.sell * quantity;
  const copper = copperAfterCredit(state, proceeds);
  if (copper === null) return fail('Ví Đồng không đủ chỗ nhận toàn bộ tiền bán. Vật phẩm và tiền được giữ nguyên.');
  if (!removeItem(state, id, quantity)) return fail('Không thể bán vật phẩm này.');
  state.coins.copper = copper;
  return ok(`Bán ${quantity} ${item.name}, nhận ${proceeds} Đồng.`);
}

// `level` names which owned copy to use. Omitted, the strongest owned copy is
// chosen, which is the only copy for every save that has no enhanced items.
export function equipItem(state: GameState, id: ItemId, level?: number): ActionResult {
  const item = ITEMS[id];
  if (!item || countItem(state, id) < 1) return fail('Bạn không sở hữu vật phẩm này.');
  if (id === 'ward-armor' && !wardArmorUnlocked(state)) return fail('Hãy mở công thức Giáp hộ ấn qua nhiệm vụ dấu khắc trước.');
  let slot: EquipmentSlotId;
  if (item.kind === 'armor') slot = 'armor';
  else {
    if (item.kind !== 'weapon' || (item.classId !== 'swordsman' && item.classId !== 'mage' && item.classId !== 'archer' && item.classId !== 'cleric')) return fail('Vật phẩm này không phải trang bị.');
    if (state.classId !== item.classId) return fail(`Vũ khí này dành cho ${CLASSES[item.classId]}. Hãy đổi Class trước.`);
    slot = item.classId;
  }
  const chosen = level ?? bestOwnedLevel(state, id) ?? 0;
  if (!state.inventory.some(owned => owned.itemId === id && (owned.enhancement ?? 0) === chosen)) return fail('Bạn không sở hữu bản trang bị ở cấp cường hóa này.');
  const removing = state.equipped[slot] === id && state.enhancements[slot] === chosen;
  state.equipped[slot] = removing ? null : id;
  state.enhancements[slot] = removing ? 0 : chosen;
  const label = `${item.name}${chosen > 0 ? ` +${chosen}` : ''}`;
  return ok(`${removing ? 'Tháo' : 'Trang bị'} ${label}.`);
}

export function learnClass(state: GameState, classId: ClassId): ActionResult {
  if (classId !== 'swordsman' && classId !== 'mage' && classId !== 'archer' && classId !== 'cleric') return fail('Hãy chọn Kiếm Sĩ, Pháp Sư, Cung Thủ hoặc Tu Sĩ.');
  if (!state.progress.craftedEquipment || state.progress.oreMined < BALANCE.workOreGoal) return fail('Trước tiên hãy tự đào 3 quặng và rèn một vũ khí cơ bản.');
  if (state.unlockedClasses.includes(classId)) return fail('Bạn đã học Class này. Hãy chọn đổi Class.');
  state.unlockedClasses.push(classId);
  state.classId = classId;
  state.progress.learnedClass = true;
  state.hp = Math.min(state.hp, maxHp(state));
  state.mp = Math.min(state.mp, maxMp(state));
  const weapon: ItemId = classId === 'swordsman' ? 'sword' : classId === 'mage' ? 'staff' : classId === 'archer' ? 'bow' : 'focus';
  const owned = bestOwnedLevel(state, weapon);
  if (owned !== null) { state.equipped[classId] = weapon; state.enhancements[classId] = owned; }
  return ok(`Đã học ${CLASSES[classId]}. Space/chuột trái: đánh · 1/2: kỹ năng · Shift: né.`);
}

export function changeClass(state: GameState, classId: ClassId, inCombat: boolean): ActionResult {
  if (inCombat) return fail('Không thể đổi Class trong giao tranh.');
  if (!state.unlockedClasses.includes(classId)) return fail('Hãy học Class này từ NPC trước.');
  if (state.classId === classId) return fail('Bạn đang dùng Class này.');
  state.classId = classId;
  state.hp = Math.min(state.hp, maxHp(state));
  state.mp = Math.min(state.mp, maxMp(state));
  return ok(`Đã chuyển sang ${CLASSES[classId]}. Cấp và XP nhân vật được giữ nguyên.`);
}

export function acceptQuest(state: GameState, id: QuestId): ActionResult {
  if (!QUESTS[id]) return fail('Không có nhiệm vụ này.');
  if (state.quests[id] !== 'locked') return fail('Nhiệm vụ này đã được nhận hoặc hoàn thành.');
  // Schema v6 knows these quests; their playable content opens in a later stage.
  if (isMarshQuest(id)) {
    if (!PLAYABLE_MARSH_QUESTS.includes(id)) return fail('Chương Đầm Nguyệt Lắng đang phát triển; chưa thể nhận nhiệm vụ này.');
    if (id === 'kiln') {
      if (state.quests.weaver !== 'done') return fail('Hãy nộp Kẻ Dệt Sương cho Trưởng làng trước.');
      if (state.world.zone !== 'town') return fail('Hãy gặp Trưởng làng ở thị trấn để nhận tin từ Bến Lau.');
    } else {
      if (id === 'nets' && state.quests.kiln !== 'done') return fail('Hãy giúp thợ lò nhóm lại Lò Cường Hóa trước.');
      if (id === 'leech' && state.quests.nets !== 'done') return fail('Hãy nộp Lưới rách cho người chài trước.');
      if (state.world.zone !== 'marsh') return fail('Hãy gặp người chài ở Bến Lau để nhận việc này.');
    }
  }
  if (isChapterQuest(id)) {
    if (!chapterPrerequisiteMet(state, id)) return fail('Hãy hoàn thành và nộp nhiệm vụ trước trong chuỗi Dư âm Tàn Nguyệt.');
    if (state.world.zone !== chapterQuestAcceptZone(id)) return fail(id === 'echoes'
      ? 'Hãy gặp Trưởng làng ở thị trấn để nhận lời điều tra.' : 'Hãy gặp An Nhiên tại trại Tro Sương để nhận nhiệm vụ.');
  }
  if (id === 'seal' && state.quests.work !== 'done') return fail('Hãy nộp nhiệm vụ nghề nghiệp trước.');
  if (id === 'boss' && state.quests.seal !== 'done') return fail('Hãy xử lý phong ấn và báo Trưởng làng trước.');
  if (id === 'trail' && (!state.progress.demoCompleted || state.quests.boss !== 'done')) return fail('Hãy hạ Boss cũ và về nộp cho Trưởng làng trước.');
  if (id === 'eclipse' && state.quests.trail !== 'done') return fail('Hãy hạ đủ ba sói biến dị và về báo Trưởng làng trước.');
  state.quests[id] = 'active';
  updateQuests(state);
  return ok(`Đã nhận nhiệm vụ: ${QUESTS[id].name}.`);
}

function questGoalMet(state: GameState, id: QuestId): boolean {
  if (id === 'kiln') return state.world.visited.includes('marsh') && countItem(state, 'moon-mud') >= MARSH_MUD_GOAL;
  if (id === 'nets') return state.marsh.kills >= MARSH_KILL_GOAL && countItem(state, 'marsh-scale') >= MARSH_SCALE_GOAL;
  if (id === 'leech') return state.marsh.bossDefeated;
  if (isMarshQuest(id)) return false;
  if (isChapterQuest(id)) return chapterQuestGoalMet(state, id);
  if (id === 'work') return state.progress.oreMined >= BALANCE.workOreGoal && state.progress.craftedEquipment;
  if (id === 'seal') return state.progress.sealBroken && state.progress.sealKills >= BALANCE.sealKillGoal && state.progress.sealResolved;
  if (id === 'boss') return state.progress.bossDefeated;
  if (id === 'trail') return PVE_WOLF_IDS.every(wolfId => state.pve.wolfKills.includes(wolfId));
  return id === 'eclipse' && state.pve.bossDefeated;
}

// Called only from the scene's single guarded death/reward path. Persistent
// authored IDs prevent Continue or zone replay from counting a wolf twice.
export function recordPveKill(state: GameState, id: string, variant: EnemyDefinition['variant']): void {
  if (state.world.zone !== 'ruins' || !state.progress.demoCompleted || state.quests.boss !== 'done') return;
  if (variant === 'mutant' && (state.quests.trail === 'active' || state.quests.trail === 'ready')
    && PVE_WOLF_IDS.some(wolfId => wolfId === id) && !state.pve.wolfKills.includes(id)) state.pve.wolfKills.push(id);
  if (variant === 'eclipse' && id === PVE_BOSS_ID && state.quests.trail === 'done'
    && state.quests.eclipse !== 'locked') state.pve.bossDefeated = true;
  updateQuests(state);
}

// Called from the scene's single guarded death path, so a companion's kill
// counts too. Only kills after Q6 was accepted count; the total stops at 5.
export function recordMarshKill(state: GameState, variant: EnemyDefinition['variant']): void {
  if (state.world.zone !== 'marsh' || !MARSH_ENEMY_VARIANTS.some(known => known === variant)
    || state.quests.nets !== 'active' && state.quests.nets !== 'ready') return;
  state.marsh.kills = Math.min(MARSH_KILL_GOAL, state.marsh.kills + 1);
  updateQuests(state);
}

// Scene death path only. Replays after the hand-in find the flag already set.
export function recordMarshBossDefeat(state: GameState, id: string): ActionResult {
  if (id !== MARSH_BOSS_ID || state.world.zone !== 'mudcave' || !state.world.visited.includes('mudcave')
    || state.quests.nets !== 'done' || state.quests.leech === 'locked') return fail('Chưa thể ghi nhận Mẹ Đỉa Trăng.');
  state.marsh.bossDefeated = true;
  updateQuests(state);
  return ok('Mẹ Đỉa Trăng đã bị hạ. Trở về Bến Lau báo người chài.');
}

// The scene must additionally guard proximity, combat and the live event. These
// transactions accept only authored identities in a received objective's zone.
export function recordResearcherMeeting(state: GameState): ActionResult {
  if (state.world.zone !== 'mistlands' || !state.world.visited.includes('mistlands')
    || state.quests.echoes !== 'active' || state.quests.eclipse !== 'done') return fail('Chưa thể ghi nhận cuộc gặp An Nhiên.');
  state.chapter.metResearcher = true;
  updateQuests(state);
  return ok('Đã gặp An Nhiên tại trại Tro Sương.');
}

export function recordChapterMark(state: GameState, id: string): ActionResult {
  const mark = CHAPTER_MARK_IDS.find(markId => markId === id);
  if (!mark || state.world.zone !== 'mistlands' || !state.world.visited.includes('mistlands')
    || state.quests.marks !== 'active' || state.quests.echoes !== 'done') return fail('Chưa thể khảo cứu dấu khắc này.');
  if (state.chapter.marks.includes(mark)) return fail('Dấu khắc này đã được ghi nhận.');
  state.chapter.marks.push(mark);
  updateQuests(state);
  return ok(`Đã khảo cứu dấu khắc ${state.chapter.marks.length}/${CHAPTER_MARK_IDS.length}.`);
}

export function recordChapterRiftClosed(state: GameState, id: string, defeatedEnemyIds: readonly string[]): ActionResult {
  const rift = CHAPTER_RIFT_IDS.find(riftId => riftId === id);
  if (!rift || state.world.zone !== 'mistlands' || !state.world.visited.includes('mistlands')
    || state.quests.beacons !== 'active' || state.quests.marks !== 'done'
    || !chapterQuestGoalMet(state, 'marks')) return fail('Chưa thể khép khe này.');
  if (state.chapter.closedRifts.includes(rift)) return fail('Khe này đã được khép.');
  const required = CHAPTER_RIFT_ENEMIES[rift];
  if (defeatedEnemyIds.length !== required.length || new Set(defeatedEnemyIds).size !== required.length
    || !required.every(enemyId => defeatedEnemyIds.includes(enemyId))) return fail('Hãy hạ đủ nhóm canh giữ trước khi khép khe.');
  state.chapter.closedRifts.push(rift);
  updateQuests(state);
  return ok(`Đã khép khe ${state.chapter.closedRifts.length}/${CHAPTER_RIFT_IDS.length}.`);
}

export function recordChapterBossDefeat(state: GameState, id: string): ActionResult {
  if (id !== CHAPTER_BOSS_ID || state.world.zone !== 'watchtower' || !state.world.visited.includes('watchtower')
    || state.quests.weaver !== 'active' || state.quests.beacons !== 'done') return fail('Chưa thể ghi nhận Kẻ Dệt Sương.');
  state.chapter.bossDefeated = true;
  updateQuests(state);
  return ok('Kẻ Dệt Sương đã bị hạ. Trở về báo Trưởng làng để nhận thưởng.');
}

export function updateQuests(state: GameState): void {
  for (const id of Object.keys(QUESTS) as QuestId[]) {
    if (state.quests[id] === 'active' || state.quests[id] === 'ready') state.quests[id] = questGoalMet(state, id) ? 'ready' : 'active';
  }
}

export function questObjective(state: GameState, id: QuestId): string {
  if (state.quests[id] === 'done') return 'Đã nộp và nhận thưởng.';
  if (state.quests[id] === 'locked') return id === 'work' ? 'Gặp Trưởng làng ở thị trấn để nhận nhiệm vụ.' : 'Hoàn thành và nộp nhiệm vụ trước để mở.';
  if (id === 'kiln') return questGoalMet(state, id) ? 'Đủ Bùn Trăng! Mang tới thợ lò ở Bến Lau.'
    : !state.world.visited.includes('marsh') ? 'Theo cổng ở mép nam Tro Sương xuống Đầm Nguyệt Lắng và tìm Bến Lau.'
      : `Thu Bùn Trăng trong đầm ${Math.min(countItem(state, 'moon-mud'), MARSH_MUD_GOAL)}/${MARSH_MUD_GOAL} rồi gặp thợ lò.`;
  if (id === 'nets') return questGoalMet(state, id) ? 'Đủ mục tiêu! Trở về Bến Lau báo người chài.'
    : `Hạ sinh vật trong đầm ${Math.min(state.marsh.kills, MARSH_KILL_GOAL)}/${MARSH_KILL_GOAL} · Giữ Vảy Đầm ${Math.min(countItem(state, 'marsh-scale'), MARSH_SCALE_GOAL)}/${MARSH_SCALE_GOAL} rồi báo người chài ở Bến Lau.`;
  if (id === 'leech') return questGoalMet(state, id) ? 'Mẹ Đỉa Trăng đã bị hạ! Trở về Bến Lau báo người chài.'
    : !state.world.visited.includes('mudcave') ? 'Theo cửa hang ở góc đông nam Đầm Nguyệt Lắng vào Hang Bùn Trăng.'
      : 'Hạ Mẹ Đỉa Trăng trong Hang Bùn Trăng rồi trở về Bến Lau báo người chài.';
  if (questGoalMet(state, id)) return isChapterQuest(id) && id !== 'weaver'
    ? 'Đủ mục tiêu! Trở về trại Tro Sương nộp cho An Nhiên.' : 'Đủ mục tiêu! Trở về thị trấn nộp cho Trưởng làng.';
  if (id === 'work') return `Tự đào quặng ${Math.min(state.progress.oreMined, BALANCE.workOreGoal)}/${BALANCE.workOreGoal} · Rèn kiếm, trượng, cung hoặc pháp ấn ${state.progress.craftedEquipment ? '✓' : '0/1'}`;
  if (id === 'seal') return `Phá phong ấn ${state.progress.sealBroken ? '✓' : '0/1'} · Bóng ma ${Math.min(state.progress.sealKills, BALANCE.sealKillGoal)}/${BALANCE.sealKillGoal} · Khép vết nứt ${state.progress.sealResolved ? '✓' : '0/1'}`;
  if (id === 'trail') return `Sói biến dị khác nhau ${state.pve.wolfKills.length}/${PVE_WOLF_IDS.length} · Qua cổng mới ở phía bắc rừng tới Di tích Nguyệt Thực.`;
  if (id === 'eclipse') return 'Trở lại Di tích Nguyệt Thực, hạ Kẻ Giữ Nguyệt Thực rồi về báo Trưởng làng.';
  if (id === 'echoes') return 'Theo cổng phía nam Di tích Nguyệt Thực tới trại Tro Sương và gặp An Nhiên.';
  if (id === 'marks') return `Khảo cứu dấu khắc khác nhau ${state.chapter.marks.length}/${CHAPTER_MARK_IDS.length} tại Tro Sương.`;
  if (id === 'beacons') return `Khép khe khác nhau ${state.chapter.closedRifts.length}/${CHAPTER_RIFT_IDS.length} · Hạ nhóm canh giữ rồi tương tác lại tại mỗi khe.`;
  if (id === 'weaver') return 'Vào Tháp Vọng Nguyệt, hạ Kẻ Dệt Sương rồi trở về thị trấn báo Trưởng làng.';
  return 'Vào hầm ngục phía bắc rừng và hạ Người Canh Tàn Nguyệt.';
}

export function completeQuest(state: GameState, id: QuestId): ActionResult {
  if (!QUESTS[id]) return fail('Không có nhiệm vụ này.');
  if (isMarshQuest(id) && !PLAYABLE_MARSH_QUESTS.includes(id)) return fail('Chương Đầm Nguyệt Lắng đang phát triển; chưa thể nộp nhiệm vụ này.');
  const handInZone = isMarshQuest(id) ? 'marsh' : isChapterQuest(id) ? chapterQuestHandInZone(id) : 'town';
  if (state.world.zone !== handInZone) return fail(handInZone === 'marsh' ? `Hãy tới Bến Lau gặp ${id === 'kiln' ? 'thợ lò' : 'người chài'} để nộp nhiệm vụ.`
    : handInZone === 'mistlands'
    ? 'Hãy trở về trại Tro Sương gặp An Nhiên để nộp nhiệm vụ.' : 'Hãy trở về thị trấn gặp Trưởng làng để nộp nhiệm vụ.');
  if (state.quests[id] === 'done') return fail('Nhiệm vụ đã nhận thưởng; không thể nhận lần nữa.');
  if (!['active', 'ready'].includes(state.quests[id]) || !questGoalMet(state, id)) return fail('Chưa đạt đủ mục tiêu nhiệm vụ.');
  const quest = QUESTS[id];
  if (!Number.isSafeInteger(quest.rewardXp) || quest.rewardXp < 0
    || !Number.isSafeInteger(state.level) || state.level < 1 || state.level > BALANCE.maxLevel
    || !Number.isSafeInteger(state.xp) || state.xp < 0
    || (state.level === BALANCE.maxLevel ? state.xp !== 0 : state.xp >= xpToNext(state.level))
    || !Number.isSafeInteger(state.xp + quest.rewardXp)) return fail('XP nhiệm vụ hoặc tiến độ cấp không hợp lệ. Phần thưởng và nhiệm vụ được giữ nguyên.');
  const copper = copperAfterCredit(state, quest.rewardCopper);
  if (copper === null) return fail('Ví Đồng đã đầy; phần thưởng và nhiệm vụ được giữ nguyên.');
  // Silver is paid straight into its own balance; nothing converts.
  const silverReward = quest.rewardSilver ?? 0;
  const silver = state.coins.silver + silverReward;
  if (!Number.isSafeInteger(silverReward) || silverReward < 0 || !Number.isSafeInteger(state.coins.silver)
    || state.coins.silver < 0 || silver > MAX_WALLET_BALANCE) return fail('Ví Bạc đã đầy; phần thưởng và nhiệm vụ được giữ nguyên.');
  let bag = state.inventory.map(slot => ({ ...slot }));
  for (const [itemId, quantity] of Object.entries(quest.rewardItems ?? {}) as [ItemId, number][]) {
    const candidate = bagWithItem(bag, itemId, quantity);
    if (!candidate) return fail('Túi không đủ chỗ nhận toàn bộ phần thưởng. Hãy dọn túi rồi quay lại; nhiệm vụ và quà được giữ nguyên.');
    bag = candidate;
  }
  const candidate: GameState = { ...state, inventory: bag, coins: { ...state.coins, copper, silver },
    quests: { ...state.quests, [id]: 'done' }, learnedRecipes: [...state.learnedRecipes] };
  if (id === 'marks' && !candidate.learnedRecipes.includes('ward-armor')) candidate.learnedRecipes.push('ward-armor');
  // Q5 relights the kiln and grants one free +1; the mud stays with the player.
  if (id === 'kiln') candidate.marsh = { ...state.marsh, kilnOpen: true, freeEnhance: true };
  gainXp(candidate, quest.rewardXp);
  if (id === 'boss') candidate.progress = { ...state.progress, demoCompleted: true };
  Object.assign(state, candidate);
  if (id === 'boss') {
    return ok('Kết thúc nội dung cốt truyện của Demo v0.1 – thế giới vẫn có thể tự do khám phá.');
  }
  const gifts = Object.entries(quest.rewardItems ?? {}).map(([itemId, quantity]) => `${quantity} ${ITEMS[itemId as ItemId].name}`).join(', ');
  return ok(`Hoàn thành ${quest.name}: ${quest.rewardCopper > 0 || !silverReward ? `+${quest.rewardCopper} Đồng, ` : ''}${silverReward ? `+${silverReward} Bạc, ` : ''}+${quest.rewardXp} XP${gifts ? `, ${gifts}` : ''}${id === 'marks' ? ', công thức Giáp hộ ấn' : ''}${id === 'kiln' ? '. Lò Cường Hóa đã mở, kèm một lượt cường hóa +1 miễn phí' : ''}.`);
}

// One main buff at a time (GDD câu 57). Tonics do not share the recovery
// cooldown; drinking another kind replaces the current buff, the same kind refreshes it.
function drinkTonic(state: GameState, id: ItemId): ActionResult {
  const buff = tonicBuff(id);
  if (!buff) return fail('Đây không phải thuốc tăng lực.');
  if (state.hp <= 0) return fail('Không thể uống thuốc khi đã bị hạ gục.');
  if (countItem(state, id) < 1) return fail('Bạn không có thuốc này.');
  if (!removeItem(state, id, 1)) return fail('Không thể dùng thuốc này.');
  const previous = state.buff && state.buff.remaining > 0 ? BUFFS[state.buff.id] : null;
  state.buff = { id: buff.id, remaining: buff.duration };
  const note = !previous ? '' : previous.id === buff.id ? ' Thời gian hiệu lực được làm mới.' : ` Thay thế hiệu ứng ${previous.name}.`;
  return ok(`Đã uống ${ITEMS[id].name}: ${buff.summary} trong ${buff.duration} giây.${note}`);
}

export function usePotion(state: GameState, id: ItemId): ActionResult {
  if (tonicBuff(id)) return drinkTonic(state, id);
  if (id !== 'hp-potion' && id !== 'mp-potion') return fail('Đây không phải thuốc hồi phục.');
  if (state.hp <= 0) return fail('Không thể uống thuốc khi đã bị hạ gục.');
  if (state.potionCooldown > 0) return fail(`Thuốc còn hồi chiêu ${Math.ceil(state.potionCooldown)} giây.`);
  if (countItem(state, id) < 1) return fail('Bạn không có thuốc này.');
  const hp = id === 'hp-potion';
  if (hp ? state.hp >= maxHp(state) : state.mp >= maxMp(state)) return fail(`${hp ? 'HP' : 'MP'} đã đầy; thuốc được giữ nguyên.`);
  if (!removeItem(state, id, 1)) return fail('Không thể dùng thuốc này.');
  if (hp) state.hp = Math.min(maxHp(state), state.hp + BALANCE.hpPotionRestore);
  else state.mp = Math.min(maxMp(state), state.mp + BALANCE.mpPotionRestore);
  state.potionCooldown = BALANCE.potionCooldown;
  return ok(`Đã uống ${ITEMS[id].name}.`);
}

export function respawn(state: GameState): void {
  // A defeated player ends the current paid trip before creating a new scene.
  state.companion = null;
  state.hp = maxHp(state);
  state.mp = maxMp(state);
  state.potionCooldown = 0;
  // The light loss for being defeated: an active tonic wears off. Items stay.
  state.buff = null;
  state.world.zone = state.checkpoint.zone;
  state.world.x = state.checkpoint.x;
  state.world.y = state.checkpoint.y;
}
