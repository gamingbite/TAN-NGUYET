import type { ClassId, ItemDefinition, ItemId, QuestDefinition, QuestId, RaceId, RecipeDefinition, RecipeId } from './types';

// All quantities, prices and stats are temporary v0.1/v0.2/v0.3 playtest values.
// Copper, silver and gold remain separate; no conversion rate is assumed.
export const BAG_CAPACITY = 12;
export const BALANCE = {
  inventorySlots: BAG_CAPACITY,
  daySeconds: 300,
  maxLevel: 100,
  baseHp: { civilian: 100, swordsman: 120, mage: 96, archer: 108, cleric: 104 },
  baseMp: { civilian: 60, swordsman: 60, mage: 110, archer: 80, cleric: 100 },
  hpPerLevel: 12,
  mpPerLevel: 8,
  firstLevelXp: 40,
  xpStep: 25,
  potionCooldown: 5,
  hpPotionRestore: 65,
  mpPotionRestore: 60,
  workOreGoal: 3,
  sealKillGoal: 3,
} as const;

// Authored encounter identities, independent of how often a zone is recreated.
export const PVE_WOLF_IDS = ['ruins-wolf-1', 'ruins-wolf-2', 'ruins-wolf-3'] as const;
export const PVE_BOSS_ID = 'ruins-boss';

export const RACES: Record<RaceId, string> = {
  human: 'Con Người', elf: 'Tinh Linh', dwarf: 'Người Lùn', beast: 'Thú Nhân',
};
export const CLASSES: Record<ClassId, string> = {
  civilian: 'Dân thường', swordsman: 'Kiếm Sĩ', mage: 'Pháp Sư', archer: 'Cung Thủ', cleric: 'Tu Sĩ',
};
export const CLASS_NAMES = CLASSES;
export const RACE_NAMES = RACES;

export const ITEMS: Record<ItemId, ItemDefinition> = {
  ore: { id: 'ore', name: 'Quặng sắt', description: 'Khai thác tại mỏ. Nguyên liệu cho nghề rèn.', icon: '◆', kind: 'material', stack: 20, buy: 5, sell: 2 },
  herb: { id: 'herb', name: 'Nguyệt thảo', description: 'Thảo dược mọc trong rừng, dùng pha thuốc.', icon: '✿', kind: 'material', stack: 20, buy: 4, sell: 1 },
  wood: { id: 'wood', name: 'Gỗ khô', description: 'Làm cán vũ khí và phụ kiện áo giáp. Thương nhân có bán.', icon: '▰', kind: 'material', stack: 20, buy: 3, sell: 1 },
  fang: { id: 'fang', name: 'Nanh sói', description: 'Chiến lợi phẩm có thể bán cho thương nhân.', icon: '⌁', kind: 'material', stack: 20, buy: 8, sell: 4 },
  'moon-shard': { id: 'moon-shard', name: 'Mảnh Tàn Nguyệt', description: 'Mảnh tinh thể từ bóng ma và di tích. Có thể bán.', icon: '◈', kind: 'material', stack: 20, buy: 15, sell: 8 },
  sword: { id: 'sword', name: 'Kiếm sắt', description: 'Vũ khí cơ bản của Kiếm Sĩ. Tăng sức mạnh đòn đánh.', icon: '⚔', kind: 'weapon', stack: 1, buy: 30, sell: 12, classId: 'swordsman', power: 8 },
  staff: { id: 'staff', name: 'Trượng nguyệt', description: 'Vũ khí cơ bản của Pháp Sư. Tăng sức mạnh phép thuật.', icon: '⚚', kind: 'weapon', stack: 1, buy: 30, sell: 12, classId: 'mage', power: 8 },
  bow: { id: 'bow', name: 'Cung nguyệt', description: 'Vũ khí cơ bản của Cung Thủ. Tăng sức mạnh mũi tên; không cần đạn tiêu hao.', icon: '➶', kind: 'weapon', stack: 1, buy: 30, sell: 12, classId: 'archer', power: 8 },
  focus: { id: 'focus', name: 'Pháp ấn nguyệt', description: 'Pháp khí cơ bản của Tu Sĩ. Dẫn đạn thánh và sức mạnh hồi phục.', icon: '☾', kind: 'weapon', stack: 1, buy: 30, sell: 12, classId: 'cleric', power: 8 },
  armor: { id: 'armor', name: 'Giáp lữ hành', description: 'Giáp dùng chung cho mọi Class. Giảm sát thương nhận vào.', icon: '▣', kind: 'armor', stack: 1, buy: 24, sell: 10, power: 4 },
  'ward-armor': { id: 'ward-armor', name: 'Giáp hộ ấn', description: 'Giáp dùng chung được mở qua khảo cứu dấu khắc. Chỉ số v0.3 đang playtest.', icon: '▣', kind: 'armor', stack: 1, buy: 0, sell: 14, power: 6 },
  'hp-potion': { id: 'hp-potion', name: 'Thuốc hồi HP', description: 'Hồi 65 HP. Thuốc HP/MP dùng chung hồi chiêu 5 giây.', icon: '♥', kind: 'potion', stack: 10, buy: 9, sell: 3, power: 65 },
  'mp-potion': { id: 'mp-potion', name: 'Thuốc hồi MP', description: 'Hồi 60 MP. Thuốc HP/MP dùng chung hồi chiêu 5 giây.', icon: '✦', kind: 'potion', stack: 10, buy: 9, sell: 3, power: 60 },
  // v0.4 enhancement materials (playtest values). Not sold by the merchant.
  'moon-mud': { id: 'moon-mud', name: 'Bùn Trăng', description: 'Bùn lắng ánh trăng ở Đầm Nguyệt Lắng. Chất xúc tác cho các bước cường hóa đầu.', icon: '◒', kind: 'material', stack: 20, buy: 0, sell: 3 },
  'marsh-scale': { id: 'marsh-scale', name: 'Vảy Đầm', description: 'Vảy cứng của sinh vật đầm lầy. Dùng cho cường hóa từ +2.', icon: '◗', kind: 'material', stack: 20, buy: 0, sell: 6 },
  'still-shard': { id: 'still-shard', name: 'Mảnh Trăng Lắng', description: 'Tinh thể trăng đã lắng. Cần cho cường hóa +4 và +5.', icon: '❖', kind: 'material', stack: 20, buy: 0, sell: 20 },
  // V05-01 tonics (playtest values). Brewed only, never sold by the merchant.
  'might-tonic': { id: 'might-tonic', name: 'Thuốc Cường lực', description: '+25% sát thương gây ra trong 60 giây. Mỗi lúc chỉ giữ một thuốc tăng lực; uống loại khác sẽ thay thế.', icon: '⚡', kind: 'potion', stack: 10, buy: 0, sell: 5 },
  'swift-tonic': { id: 'swift-tonic', name: 'Thuốc Phong hành', description: '+20% tốc độ đi bộ trong 60 giây. Mỗi lúc chỉ giữ một thuốc tăng lực; uống loại khác sẽ thay thế.', icon: '»', kind: 'potion', stack: 10, buy: 0, sell: 5 },
  'guard-tonic': { id: 'guard-tonic', name: 'Thuốc Thiết bì', description: '−25% sát thương nhận vào trong 60 giây. Mỗi lúc chỉ giữ một thuốc tăng lực; uống loại khác sẽ thay thế.', icon: '◘', kind: 'potion', stack: 10, buy: 0, sell: 5 },
};

export const RECIPES: Record<RecipeId, RecipeDefinition> = {
  sword: { id: 'sword', name: 'Rèn Kiếm sắt', station: 'forge', ingredients: { ore: 3, wood: 2 }, output: 'sword' },
  staff: { id: 'staff', name: 'Rèn Trượng nguyệt', station: 'forge', ingredients: { ore: 3, wood: 2 }, output: 'staff' },
  bow: { id: 'bow', name: 'Rèn Cung nguyệt', station: 'forge', ingredients: { ore: 3, wood: 2 }, output: 'bow' },
  focus: { id: 'focus', name: 'Rèn Pháp ấn nguyệt', station: 'forge', ingredients: { ore: 3, herb: 1, wood: 1 }, output: 'focus' },
  armor: { id: 'armor', name: 'Rèn Giáp lữ hành', station: 'forge', ingredients: { ore: 2, wood: 2 }, output: 'armor' },
  'ward-armor': { id: 'ward-armor', name: 'Rèn Giáp hộ ấn', station: 'forge', ingredients: { ore: 4, wood: 2, 'moon-shard': 1 }, output: 'ward-armor' },
  'hp-potion': { id: 'hp-potion', name: 'Pha thuốc HP', station: 'alchemy', ingredients: { herb: 2 }, output: 'hp-potion' },
  'mp-potion': { id: 'mp-potion', name: 'Pha thuốc MP', station: 'alchemy', ingredients: { herb: 2 }, output: 'mp-potion' },
  'might-tonic': { id: 'might-tonic', name: 'Pha thuốc Cường lực', station: 'alchemy', ingredients: { herb: 2, fang: 1 }, output: 'might-tonic' },
  'swift-tonic': { id: 'swift-tonic', name: 'Pha thuốc Phong hành', station: 'alchemy', ingredients: { herb: 2, wood: 1 }, output: 'swift-tonic' },
  'guard-tonic': { id: 'guard-tonic', name: 'Pha thuốc Thiết bì', station: 'alchemy', ingredients: { herb: 2, ore: 1 }, output: 'guard-tonic' },
};

export const QUESTS: Record<QuestId, QuestDefinition> = {
  work: {
    id: 'work', name: 'Từ đôi bàn tay',
    description: 'Giữ E tại mỏ gần thị trấn để tự đào 3 quặng. Gặp Thợ Rèn học công thức và rèn Kiếm sắt, Trượng nguyệt, Cung nguyệt hoặc Pháp ấn nguyệt, rồi trở lại Trưởng làng. Sau đó học Class tại Người hướng dẫn.',
    rewardCopper: 20, rewardXp: 40,
  },
  seal: {
    id: 'seal', name: 'Vết nứt dưới trăng',
    description: 'Tự đi vào rừng phía đông. Tương tác phong ấn cổ, đánh bại 3 bóng ma vừa thoát ra rồi chạm phong ấn lần nữa để khép vết nứt. Trở về báo Trưởng làng.',
    rewardCopper: 30, rewardXp: 70,
  },
  boss: {
    id: 'boss', name: 'Người canh Tàn Nguyệt',
    description: 'Đi qua cổng phía bắc rừng, vượt các phòng hầm ngục và hạ Người Canh Tàn Nguyệt. Quay về thị trấn nộp nhiệm vụ cho Trưởng làng để kết thúc nội dung demo.',
    rewardCopper: 60, rewardXp: 120,
  },
  trail: {
    id: 'trail', name: 'Dấu chân lệch trăng',
    description: 'Sau khi nộp nhiệm vụ Boss cũ, theo cổng mới phía bắc rừng tới Di tích Nguyệt Thực. Hạ ba sói biến dị khác nhau rồi về báo Trưởng làng. Quà quặng và nguyệt thảo dùng để rèn và pha thuốc.',
    rewardCopper: 24, rewardXp: 35, rewardItems: { ore: 4, herb: 4 },
  },
  eclipse: {
    id: 'eclipse', name: 'Trái tim Nguyệt Thực',
    description: 'Sau khi báo tin về ba sói biến dị, trở lại Di tích Nguyệt Thực và hạ Kẻ Giữ Nguyệt Thực hai giai đoạn. Quay về nộp cho Trưởng làng để nhận thuốc cho chuyến tiếp theo.',
    rewardCopper: 40, rewardXp: 90, rewardItems: { 'hp-potion': 2, 'mp-potion': 2 },
  },
  echoes: {
    id: 'echoes', name: 'Dư âm trong tro',
    description: 'Sau khi báo tin Nguyệt Thực, theo tín hiệu tới trại Tro Sương và gặp nhà khảo cứu An Nhiên.',
    rewardCopper: 20, rewardXp: 40,
  },
  marks: {
    id: 'marks', name: 'Dấu khắc trong sương',
    description: 'Đọc ba dấu khắc khác nhau tại Tro Sương rồi trở về báo An Nhiên để mở công thức Giáp hộ ấn.',
    rewardCopper: 30, rewardXp: 60,
  },
  beacons: {
    id: 'beacons', name: 'Khép những khe trăng',
    description: 'Chủ động điều tra hai khe, hạ từng nhóm canh giữ rồi tương tác lần nữa để khép khe. Trở về báo An Nhiên.',
    rewardCopper: 40, rewardXp: 80, rewardItems: { 'hp-potion': 2, 'mp-potion': 1 },
  },
  weaver: {
    id: 'weaver', name: 'Kẻ Dệt Sương',
    description: 'Vào Tháp Vọng Nguyệt, hạ Kẻ Dệt Sương rồi trở về thị trấn báo Trưởng làng.',
    rewardCopper: 60, rewardXp: 140, rewardItems: { 'hp-potion': 2, 'mp-potion': 2 },
  },
  // v0.4 quests: saved by schema v6; their runtime content opens in later stages.
  kiln: {
    id: 'kiln', name: 'Lò nguội ở Bến Lau',
    description: 'Theo tin từ Bến Lau, tới làng chài ở Đầm Nguyệt Lắng, gặp thợ lò và mang về 3 Bùn Trăng để nhóm lại Lò Cường Hóa.',
    rewardCopper: 30, rewardXp: 80,
  },
  nets: {
    id: 'nets', name: 'Lưới rách',
    description: 'Hạ 5 sinh vật trong đầm và mang 3 Vảy Đầm về cho người Bến Lau.',
    rewardCopper: 0, rewardXp: 110, rewardSilver: 2, rewardItems: { 'moon-mud': 2, 'marsh-scale': 2 },
  },
  leech: {
    id: 'leech', name: 'Mẹ Đỉa Trăng',
    description: 'Vào Hang Bùn Trăng, hạ Mẹ Đỉa Trăng rồi trở về Bến Lau báo tin.',
    rewardCopper: 0, rewardXp: 180, rewardSilver: 5, rewardItems: { 'still-shard': 2 },
  },
};
