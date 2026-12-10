// Shared, DOM-free helpers and constants for the DemoUI HTML templates.
import type { CharacterAppearance, ClassId, CompanionCommand, GameState, ItemDefinition, ItemId, QuestId } from '../../game/model/types';
import { BALANCE } from '../../game/model/catalog';
import { itemPower } from '../../game/model/enhancement';
import { getB2Portrait } from '../../game/world/B2Portrait';
import { armorAppearanceId } from '../../game/world/ArmorAppearance';
import { BALANCE as RUNTIME_BALANCE } from '../../game/runtime/balance';

export type NPCRole = 'elder' | 'trainer' | 'forge' | 'alchemy' | 'merchant' | 'researcher' | 'kiln-smith' | 'changer' | 'fisher';
export type BagFilter = 'all' | 'equipment' | 'potion' | 'material';
export type CombatClassId = Exclude<ClassId, 'civilian'>;
export interface FixedSkill { id: string; name: string; description: string; mp: number; cooldown: number }
export type TradeConfirmation = { action: 'buy' | 'sell'; id: ItemId };
export type CompanionConfirmation = 'hire' | 'dismiss' | undefined;
export const FIXED_SKILLS: Record<CombatClassId, readonly [FixedSkill, FixedSkill]> = {
  swordsman: [
    { id: 'sword-spin', name: 'Chém xoáy', description: 'Đánh các mục tiêu trong tầm gần và tầm nhìn.', ...RUNTIME_BALANCE.skills.primary },
    { id: 'sword-cleave', name: 'Trảm nguyệt', description: 'Đòn mạnh trong tầm gần, bị vật cản chặn.', ...RUNTIME_BALANCE.skills.secondary },
  ],
  mage: [
    { id: 'mage-bolts', name: 'Tam nguyệt tiễn', description: 'Phóng ba luồng phép theo hướng nhìn.', ...RUNTIME_BALANCE.skills.primary },
    { id: 'mage-nova', name: 'Nguyệt bùng nổ', description: 'Phép diện rộng trong tầm nhìn.', ...RUNTIME_BALANCE.skills.secondary },
  ],
  archer: [
    { id: 'archer-pierce', name: 'Xuyên nguyệt', description: 'Cần Cung nguyệt; xuyên tối đa ba mục tiêu, dừng ở tường.', ...RUNTIME_BALANCE.archer.primary },
    { id: 'archer-retreat', name: 'Thoái tiễn', description: 'Cần Cung nguyệt; bắn và lùi khỏi hướng ngắm, chờ kết thúc động tác né.', ...RUNTIME_BALANCE.archer.secondary },
  ],
  cleric: [
    { id: 'cleric-heal', name: 'Hồi quang', description: `Cần Pháp ấn nguyệt; hồi tối đa ${RUNTIME_BALANCE.cleric.primary.heal} HP cho bản thân còn sống. HP đầy không tiêu hao.`, ...RUNTIME_BALANCE.cleric.primary },
    { id: 'cleric-judgment', name: 'Nguyệt phán', description: `Cần Pháp ấn nguyệt; báo trước ${RUNTIME_BALANCE.cleric.secondary.delay} giây rồi gây sát thương một lần. Vật cản chặn vị trí đặt.`, ...RUNTIME_BALANCE.cleric.secondary },
  ],
};
export const QUEST_ORDER: QuestId[] = ['work', 'seal', 'boss', 'trail', 'eclipse', 'echoes', 'marks', 'beacons', 'weaver', 'kiln', 'nets', 'leech'];
export const NPC_NAMES: Record<NPCRole, string> = { elder: 'Trưởng làng', trainer: 'Người dạy Class', forge: 'Thợ Rèn', alchemy: 'Nhà Giả Kim', merchant: 'Thương nhân', researcher: 'An Nhiên · Nhà khảo cứu',
  'kiln-smith': 'Thợ lò Bến Lau', changer: 'Người đổi tiền', fisher: 'Người chài Bến Lau' };
export const QUEST_LABELS = { locked: 'Chưa mở', active: 'Đang thực hiện', ready: 'Sẵn sàng nộp', done: 'Hoàn thành' };
export const COMPANION_COMMANDS: readonly { id: CompanionCommand; name: string; icon: string; description: string }[] = [
  { id: 'follow', name: 'Theo sau', icon: 'follow', description: 'Theo bạn và hỗ trợ khi có kẻ địch đe dọa ở gần.' },
  { id: 'attack', name: 'Tấn công', icon: 'companion-attack', description: 'Chủ động tìm và đánh kẻ địch gần bạn, trong tầm nhìn.' },
  { id: 'defend', name: 'Phòng thủ', icon: 'companion-defend', description: 'Theo sát, chỉ đánh kẻ địch đang đe dọa đồng minh gần đó.' },
  { id: 'retreat', name: 'Rút lui', icon: 'companion-retreat', description: 'Ngừng đánh và chạy về phía sau bạn. Hợp đồng vẫn tiếp tục.' },
  { id: 'hold', name: 'Giữ vị trí', icon: 'companion-hold', description: 'Giữ chỗ hiện tại, chỉ đánh trong tầm gần và không đuổi theo.' },
];

/** The icon lookups the templates need from DemoUIActions. */
export interface TemplateActions {
  getItemIcon: (id: ItemId) => string | undefined;
  getNpcPortrait?: (role: 'researcher') => string | undefined;
  getSkillIcon?: (id: string) => string | undefined;
}

/** Read-only UI values shared by several templates. */
export interface TemplateContext {
  readonly actions: TemplateActions;
  readonly inCombat: boolean;
  /** `?v04=kiln` development slice; false in normal play. */
  readonly kilnPreview: boolean;
}

export function escape(value: unknown): string {
  return String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
}

export function quantity(state: GameState, id: ItemId): number {
  return state.inventory.reduce((total, slot) => total + (slot.itemId === id ? slot.quantity : 0), 0);
}

export function portrait(appearance: CharacterAppearance, extraClass = '', state?: GameState): string {
  const classId = state?.classId ?? 'civilian';
  const armorId = armorAppearanceId(state?.equipped.armor);
  const source = getB2Portrait(appearance, classId, armorId,
    classId !== 'civilian' && Boolean(state?.equipped[classId]));
  if (source) return `<img class="b2-portrait ${extraClass}" data-armor="${armorId ?? 'cloth'}" data-race="${appearance.race}" data-gender="${appearance.gender}" data-hair="${appearance.hair}" src="${escape(source)}" alt="" width="32" height="42" aria-hidden="true">`;
  // The image-free fallback keeps the active Class and its actual loadout.
  const armed = classId !== 'civilian' && Boolean(state?.equipped[classId]);
  const clothing = classId === 'civilian' ? '' : '<span class="portrait-class-layer"></span>';
  const weapon = armed ? '<span class="portrait-weapon"></span>' : '';
  return `<div class="pixel-portrait ${extraClass}" data-class="${classId}" data-armed="${armed}" data-armor="${armorId ?? 'cloth'}" data-race="${appearance.race}" data-gender="${appearance.gender}" data-hair="${appearance.hair}" style="--skin:${escape(appearance.skinColor)};--hair:${escape(appearance.hairColor)}" aria-hidden="true"><span class="portrait-shadow"></span><span class="portrait-ears"></span><span class="portrait-hair-back"></span><span class="portrait-body"></span>${clothing}<span class="portrait-head"></span><span class="portrait-hair"></span><span class="portrait-eyes"></span><span class="portrait-arms"></span><span class="portrait-belt"></span><span class="portrait-feet"></span>${weapon}</div>`;
}

export function itemIcon(actions: TemplateActions, item: ItemDefinition): string {
  const source = actions.getItemIcon(item.id);
  const variant = item.id === 'ward-armor'
    ? ` ward-armor-icon${!source || source === actions.getItemIcon('armor') ? ' ward-armor-fallback' : ''}` : '';
  return source ? `<span class="item-icon${variant}" aria-hidden="true"><img src="${escape(source)}" alt="" width="32" height="32"></span>`
    : `<span class="item-icon${variant}" aria-hidden="true">${escape(item.icon)}</span>`;
}

export function armorDetails(item: ItemDefinition, level = 0): string {
  return item.kind === 'armor'
    ? `<p class="armor-details">Giảm ${itemPower(item.id, level)} sát thương mỗi đòn nhận vào, tối thiểu còn 1. Giáp dùng chung cho mọi Class.</p>` : '';
}

export function skillIcon(actions: TemplateActions, id: string): string {
  const source = actions.getSkillIcon?.(id);
  return source ? `<img src="${escape(source)}" alt="" width="32" height="32" aria-hidden="true">` : '';
}

export function isNight(state: GameState): boolean { return state.world.elapsedSeconds % BALANCE.daySeconds >= BALANCE.daySeconds * 0.65; }
