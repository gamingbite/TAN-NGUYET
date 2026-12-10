// Menu panel templates: character, inventory, skills, crafting, classes,
// merchant, companion, map and help. Pure string builders; DemoUI binds events.
import type { ActionResult, GameState, ItemId } from '../../game/model/types';
import { ITEMS, RECIPES, CLASS_NAMES, RACE_NAMES, BALANCE } from '../../game/model/catalog';
import { maxHp, maxMp, xpToNext, craftItem, buyItem, sellItem, usePotion, equipItem } from '../../game/model/state';
import { getZone, ZONE_NAMES } from '../../game/world/maps';
import { isRuntimeRecipe } from '../../game/runtime/contentAvailability';
import { wardArmorUnlocked } from '../../game/model/chapter';
import { itemLabel, itemPower } from '../../game/model/enhancement';
import type { InventorySlot } from '../../game/model/types';
import { BALANCE as RUNTIME_BALANCE } from '../../game/runtime/balance';
import { depositItem, slotLabel, STASH_CAPACITY, withdrawItem } from '../../game/model/stash';
import {
  COMPANION_COMMANDS, FIXED_SKILLS, armorDetails, escape, itemIcon, portrait, quantity, skillIcon,
  type BagFilter, type CompanionConfirmation, type TemplateContext, type TradeConfirmation,
} from './shared';

/** True when an equipment slot points at exactly this owned copy's item and level. */
export function copyEquipped(state: GameState, slot: InventorySlot): boolean {
  return (['swordsman', 'mage', 'archer', 'cleric', 'armor'] as const).some(key => state.equipped[key] === slot.itemId
    && state.enhancements[key] === (slot.enhancement ?? 0));
}

export function equipmentList(ctx: TemplateContext, state: GameState): string {
  return `<div class="equipment-list loadout-strip">${(['swordsman', 'mage', 'archer', 'cleric', 'armor'] as const).map(slot => {
    const id = state.equipped[slot];
    return `<div class="equipment-row"><small>${slot === 'armor' ? 'Giáp dùng chung' : CLASS_NAMES[slot]}</small>${id ? `${itemIcon(ctx.actions, ITEMS[id])}<span>${escape(itemLabel(id, state.enhancements[slot]))}</span>` : '<span>Chưa trang bị</span>'}</div>`;
  }).join('')}</div>`;
}

export function characterSheet(ctx: TemplateContext, state: GameState): string {
  return `<div class="character-sheet"><div class="sheet-portrait">${portrait(state.character, '', state)}</div><div><h3>${escape(state.character.name)}</h3><p>${escape(RACE_NAMES[state.character.race])} · ${escape(CLASS_NAMES[state.classId])}</p><dl class="sheet-values"><div><dt>Cấp</dt><dd>${state.level}</dd></div><div><dt>Kinh nghiệm</dt><dd>${state.xp} / ${xpToNext(state.level)}</dd></div><div><dt>HP</dt><dd>${Math.ceil(state.hp)} / ${maxHp(state)}</dd></div><div><dt>MP</dt><dd>${Math.ceil(state.mp)} / ${maxMp(state)}</dd></div></dl></div></div>${equipmentList(ctx, state)}<p class="panel-note">Trang phục phản ánh trang bị thật. Đổi Class đã học ngoài giao tranh trong Hành trang; cấp nhân vật được giữ nguyên.</p>`;
}

/** Inventory panel (I). Returns the slot selection the view settled on so the caller keeps it. */
export function inventoryPanel(ctx: TemplateContext, state: GameState, bagFilter: BagFilter, selectedBagSlot: number): { html: string; selectedBagSlot: number } {
  const filters: readonly [BagFilter, string][] = [['all', 'Tất cả'], ['equipment', 'Trang bị'], ['potion', 'Tiêu hao'], ['material', 'Nguyên liệu']];
  const visible = state.inventory.map((slot, index) => ({ slot, index })).filter(({ slot }) => bagFilter === 'all'
    || bagFilter === 'equipment' && ['weapon', 'armor'].includes(ITEMS[slot.itemId].kind)
    || ITEMS[slot.itemId].kind === bagFilter);
  if (!visible.some(({ index }) => index === selectedBagSlot)) selectedBagSlot = visible[0]?.index ?? -1;
  const selected = state.inventory[selectedBagSlot];
  const item = selected ? ITEMS[selected.itemId] : undefined;
  const selectedLevel = selected?.enhancement ?? 0;
  const equipped = !!selected && copyEquipped(state, selected);
  const actionPreview = item?.kind === 'potion' ? usePotion(structuredClone(state), item.id)
    : item && (item.kind === 'weapon' || item.kind === 'armor') ? equipItem(structuredClone(state), item.id, selectedLevel) : undefined;
  const selectedAction = actionPreview && !actionPreview.ok ? `<p class="quiet-note">${escape(actionPreview.message)}</p>` : '';
  const slots = visible.map(({ slot, index }) => {
    const definition = ITEMS[slot.itemId], level = slot.enhancement ?? 0, isEquipped = copyEquipped(state, slot);
    const name = itemLabel(slot.itemId, level);
    const detail = `${name} · ×${slot.quantity}. ${definition.description}${definition.power !== undefined ? ` Sức mạnh ${itemPower(slot.itemId, level)}.` : ''}${definition.classId ? ` Vũ khí ${CLASS_NAMES[definition.classId]}.` : ''}${isEquipped ? ' Đang trang bị.' : ''}`;
    const action = definition.kind === 'potion' ? 'potion' : definition.kind === 'weapon' || definition.kind === 'armor' ? 'equip' : undefined;
    const label = action === 'potion' ? 'Sử dụng' : isEquipped ? 'Tháo' : 'Trang bị';
    const result = action === 'potion' ? usePotion(structuredClone(state), definition.id)
      : action === 'equip' ? equipItem(structuredClone(state), definition.id, level) : undefined;
    const quickAction = action ? `<button class="demo-button small item-quick-action" data-action="${action}" data-id="${definition.id}"${action === 'equip' ? ` data-level="${level}"` : ''} type="button" aria-label="${label} ${escape(name)}" title="${result?.ok ? `${label} ${escape(name)}` : escape(result?.message ?? '')}" ${result?.ok ? '' : 'disabled'}>${label}</button>` : '';
    return `<div class="inventory-slot bag-cell ${isEquipped ? 'equipped-slot' : ''}"><button class="bag-item-select" data-inventory-item="${index}" aria-pressed="${index === selectedBagSlot}" aria-label="${escape(detail)}" title="${escape(detail)}" type="button">${itemIcon(ctx.actions, definition)}<span class="item-quantity">${level > 0 ? `+${level}` : `×${slot.quantity}`}</span><span class="item-name-accessible">${escape(name)}</span>${isEquipped ? '<span class="equipped-mark" aria-hidden="true">✓</span>' : ''}</button>${quickAction}</div>`;
  });
  while (slots.length < BALANCE.inventorySlots) slots.push('<div class="inventory-slot empty-slot" aria-hidden="true"><span>◇</span></div>');
  const html = `<div class="inventory-layout"><aside class="inventory-equipment"><div class="sheet-portrait">${portrait(state.character, '', state)}</div><h3>${escape(state.character.name)}</h3><p>${escape(CLASS_NAMES[state.classId])} · Cấp ${state.level}</p>${equipmentList(ctx, state)}<p class="inventory-wallet">${state.coins.copper} Đồng · ${state.coins.silver} Bạc · ${state.coins.gold} Vàng</p></aside><section class="inventory-bag"><div class="panel-intro"><p>Vật phẩm</p><span class="capacity-label">${state.inventory.length} / ${BALANCE.inventorySlots} ô</span></div><div class="filter-buttons" role="group" aria-label="Lọc hành trang">${filters.map(([id, name]) => `<button type="button" data-bag-filter="${id}" aria-pressed="${bagFilter === id}">${name}</button>`).join('')}</div><div class="inventory-grid">${slots.join('')}</div>${!visible.length ? '<p class="quiet-note">Chưa có vật phẩm thuộc nhóm này.</p>' : ''}<section class="item-detail" aria-label="Chi tiết vật phẩm" aria-live="polite">${item && selected ? `<h3>${escape(itemLabel(item.id, selectedLevel))} <small>×${selected.quantity}</small></h3><p>${escape(item.description)}</p>${armorDetails(item, selectedLevel)}${item.kind === 'weapon' ? `<p>Vũ khí ${escape(CLASS_NAMES[item.classId!])} · sức mạnh +${itemPower(item.id, selectedLevel)}</p>` : ''}${equipped ? '<span class="item-equipped">Đang trang bị</span>' : ''}${selectedAction}` : '<p>Chọn vật phẩm để xem chi tiết.</p>'}</section></section></div>${classesPanel(ctx, state, false)}`;
  return { html, selectedBagSlot };
}

export function skillsPanel(ctx: TemplateContext, state: GameState): string {
  return `<p class="panel-note">Kỹ năng cố định theo Class, mặc định phím 1 và 2. Học và đổi Class theo cơ chế hiện có.</p>${(['swordsman', 'mage', 'archer', 'cleric'] as const).map(id => `<section class="fixed-skills"><h3>${CLASS_NAMES[id]} <small>${state.classId === id ? 'Đang dùng' : state.unlockedClasses.includes(id) ? 'Đã học Class' : 'Chưa học Class'}</small></h3>${FIXED_SKILLS[id].map((skill, index) => `<article class="skill-card">${skillIcon(ctx.actions, skill.id)}<div><h4>${escape(skill.name)} <kbd>${index + 1}</kbd></h4><p>${escape(skill.description)}</p><span>${skill.mp} MP · hồi ${skill.cooldown} giây</span></div></article>`).join('')}</section>`).join('')}`;
}

export function craftPanel(ctx: TemplateContext, state: GameState, station?: 'forge' | 'alchemy'): string {
  const recipes = Object.values(RECIPES).filter((recipe) => isRuntimeRecipe(recipe.id)
    && (recipe.id !== 'ward-armor' || wardArmorUnlocked(state)) && (!station || recipe.station === station));
  const wardRecipeNote = station !== 'alchemy'
    ? wardArmorUnlocked(state)
      ? '<p class="panel-note ward-recipe-note">Giáp hộ ấn dùng chung cho mọi Class. Rèn tại Thợ Rèn rồi trang bị trong Hành trang; Giáp lữ hành vẫn dùng được cho cả chương. Chỉ số và giá đang playtest; hình giáp tái sử dụng lớp hiện có.</p>'
      : '<p class="panel-note ward-recipe-note">Nộp nhiệm vụ Dấu khắc trong sương cho An Nhiên để nhận công thức Giáp hộ ấn. Thợ Rèn không bán công thức này.</p>'
    : '';
  return `<p class="panel-note profession-note"><span class="profession-art" aria-hidden="true">${skillIcon(ctx.actions, station ?? 'forge')}${!station ? skillIcon(ctx.actions, 'alchemy') : ''}</span>Chế tạo tại đúng nơi: đứng cạnh Thợ Rèn hoặc Nhà Giả Kim. Công thức và đủ nguyên liệu tạo ra thành phẩm xác định, không có mini-game.</p><div class="recipe-list">${recipes.map((recipe) => {
    const known = state.learnedRecipes.includes(recipe.id);
    const output = ITEMS[recipe.output];
    // Preview the existing transaction on an isolated copy; no live inventory,
    // progress, storage, sound or quest event is changed by this quote.
    const preview = craftItem(structuredClone(state), recipe.id);
    const craftDisabled = !preview.ok || ctx.inCombat;
    const craftReason = ctx.inCombat ? 'Đang giao tranh' : !preview.ok ? preview.message
      : !station ? `Đứng cạnh ${recipe.station === 'forge' ? 'Thợ Rèn' : 'Nhà Giả Kim'} để chế tạo.` : '';
    const ingredients = Object.entries(recipe.ingredients).map(([key, needed]) => {
      const id = key as ItemId; const have = quantity(state, id);
      return `<span class="ingredient ${have < needed! ? 'missing' : ''}">${escape(ITEMS[id].name)} <b>${have}/${needed}</b></span>`;
    }).join('');
    return `<article class="recipe-card">${itemIcon(ctx.actions, output)}<div class="recipe-details"><span class="recipe-station">${recipe.station === 'forge' ? 'THỢ RÈN' : 'NHÀ GIẢ KIM'}</span><h3>${escape(recipe.name)}</h3><p>${escape(output.description)}</p>${armorDetails(output)}<div class="ingredients">${ingredients}</div></div><div class="recipe-action">${known ? '<span class="known-recipe">✓ Đã biết công thức</span><button class="demo-button small" data-action="craft" data-id="' + recipe.id + '" type="button" ' + (craftDisabled ? 'disabled' : '') + '>Chế tạo</button><small>' + craftReason + '</small>' : station ? '<span class="unknown-recipe">Chưa học công thức</span><button class="demo-button small" data-action="recipe" data-id="' + recipe.id + '" type="button">Học công thức</button>' : '<span class="unknown-recipe">Gặp NPC để học</span>'}</div></article>`;
  }).join('')}</div>${wardRecipeNote}`;
}

export function classesPanel(ctx: TemplateContext, state: GameState, canLearn: boolean): string {
  return `<div class="class-section"><h3>Class của bạn</h3><p class="quiet-note">Đổi Class đã học ngoài giao tranh; cấp nhân vật và hành trang được giữ nguyên.</p><div class="class-grid">${(['swordsman', 'mage', 'archer', 'cleric'] as const).map((id) => {
    const learned = state.unlockedClasses.includes(id); const active = state.classId === id;
    return `<article class="class-card ${active ? 'active' : ''}"><span class="class-icon" aria-hidden="true">${id === 'swordsman' ? '⚔' : id === 'archer' ? itemIcon(ctx.actions, ITEMS.bow) : id === 'cleric' ? itemIcon(ctx.actions, ITEMS.focus) : '✧'}</span><h4>${CLASS_NAMES[id]}</h4><p>${id === 'swordsman' ? 'Cận chiến · chém xoáy · trảm nguyệt' : id === 'archer' ? 'Cung tên · xuyên nguyệt · thoái tiễn' : id === 'cleric' ? 'Đạn thánh · hồi quang · nguyệt phán' : 'Tầm xa · tam nguyệt tiễn · nguyệt bùng nổ'}</p>${active ? '<span class="known-recipe">Class hiện tại</span>' : learned ? `<button class="demo-button small" data-action="class" data-id="${id}" type="button" ${ctx.inCombat ? 'disabled' : ''}>Đổi Class</button>` : canLearn ? `<button class="demo-button small" data-action="learnClass" data-id="${id}" type="button">Học ${CLASS_NAMES[id]}</button>` : '<span class="unknown-recipe">Chưa học</span>'}</article>`;
  }).join('')}</div><p class="quiet-note">Trang bị Cung nguyệt trong Hành trang để bắn tên và sử dụng kỹ năng Cung Thủ.</p>${canLearn && (!state.progress.craftedEquipment || state.progress.oreMined < BALANCE.workOreGoal) ? `<p class="panel-note">Điều kiện học Class: tự khai thác ${BALANCE.workOreGoal} quặng (${state.progress.oreMined}/${BALANCE.workOreGoal}) và tự chế tạo một vũ khí tại Thợ Rèn (${state.progress.craftedEquipment ? 'đã xong' : 'chưa xong'}).</p>` : ''}</div>`;
}

export function merchantPanel(ctx: TemplateContext, state: GameState, tradeConfirmation: TradeConfirmation | undefined): string {
  const products = Object.values(ITEMS).filter((item) => item.buy > 0);
  const inventory = [...new Set(state.inventory.map((slot) => slot.itemId))];
  const confirmation = tradeConfirmation;
  const preview = (action: 'buy' | 'sell', id: ItemId): ActionResult => ctx.inCombat
    ? { ok: false, message: 'Thoát giao tranh trước khi mua bán.' }
    : action === 'buy' ? buyItem(structuredClone(state), id) : sellItem(structuredClone(state), id);
  const quote = confirmation ? preview(confirmation.action, confirmation.id) : undefined;
  const tradeQuote = confirmation ? `<section class="trade-confirmation" role="group" aria-label="Xác nhận giao dịch"><h3>${confirmation.action === 'buy' ? 'Mua' : 'Bán'} một ${escape(ITEMS[confirmation.id].name)}?</h3><p>${confirmation.action === 'buy' ? ITEMS[confirmation.id].buy : ITEMS[confirmation.id].sell} Đồng · giá cố định</p>${quote && !quote.ok ? `<p role="status">${escape(quote.message)}</p>` : ''}<button class="demo-button primary small" data-confirm-trade type="button" ${quote?.ok ? '' : 'disabled'}>Xác nhận ${confirmation.action === 'buy' ? 'mua' : 'bán'}</button><button class="demo-button small" data-cancel-trade type="button">Hủy</button></section>` : '';
  return `${tradeQuote}<div class="merchant-wallet">Ví của bạn: <strong>${state.coins.copper} Đồng · ${state.coins.silver} Bạc · ${state.coins.gold} Vàng</strong> <span>· Giá cố định / mỗi món; không tự quy đổi</span></div><h3 class="section-title">Mua vật phẩm</h3><div class="trade-list">${products.map(item => {
    const result = preview('buy', item.id);
    return `<article class="trade-row">${itemIcon(ctx.actions, item)}<div><h4>${escape(item.name)}</h4><p>${escape(item.description)}</p>${armorDetails(item)}${!result.ok ? `<p class="quiet-note">${escape(result.message)}</p>` : ''}</div><button class="demo-button small" data-action="buy" data-id="${item.id}" type="button" ${result.ok ? '' : 'disabled'}>Mua · ${item.buy} Đồng</button></article>`;
  }).join('')}</div><h3 class="section-title">Bán từ hành trang</h3><div class="trade-list">${inventory.map(id => {
    const result = preview('sell', id);
    return `<article class="trade-row">${itemIcon(ctx.actions, ITEMS[id])}<div><h4>${escape(ITEMS[id].name)} <small>×${quantity(state, id)}</small></h4><p>${result.ok ? 'Bán một món mỗi lần.' : escape(result.message)}</p></div><button class="demo-button small" data-action="sell" data-id="${id}" type="button" ${result.ok ? '' : 'disabled'}>Bán · ${ITEMS[id].sell} Đồng</button></article>`;
  }).join('') || '<p class="quiet-note">Hành trang chưa có vật phẩm để bán.</p>'}</div>`;
}

/** V05-02 inn stash: whole-slot moves between the bag and the town stash. */
export function stashPanel(ctx: TemplateContext, state: GameState): string {
  const row = (slot: InventorySlot, index: number, action: 'stash-deposit' | 'stash-withdraw'): string => {
    const preview = action === 'stash-deposit' ? depositItem(structuredClone(state), index) : withdrawItem(structuredClone(state), index);
    const verb = action === 'stash-deposit' ? 'Cất' : 'Lấy';
    const name = slotLabel(slot);
    return `<article class="trade-row stash-row">${itemIcon(ctx.actions, ITEMS[slot.itemId])}<div><h4>${escape(name)}</h4>${preview.ok ? '' : `<p class="quiet-note">${escape(preview.message)}</p>`}</div><button class="demo-button small" data-action="${action}" data-id="${index}" type="button" aria-label="${verb} ${escape(name)}" ${preview.ok ? '' : 'disabled'}>${verb}</button></article>`;
  };
  const bag = state.inventory.map((slot, index) => row(slot, index, 'stash-deposit')).join('') || '<p class="quiet-note">Túi đang trống.</p>';
  const stash = state.stash.map((slot, index) => row(slot, index, 'stash-withdraw')).join('') || '<p class="quiet-note">Kho chưa có vật phẩm.</p>';
  return `<section class="stash-panel" aria-label="Kho đồ quán trọ"><h3 class="section-title">Kho đồ quán trọ</h3><span class="recipe-station">sức chứa playtest</span><p class="panel-note">Cất cả ô vật phẩm để giải phóng túi. Kho chỉ dùng được tại quán trọ thị trấn, ngoài giao tranh. Món đang trang bị phải tháo trước khi cất.</p><div class="stash-columns"><div><h4 class="stash-heading">Túi · ${state.inventory.length}/${BALANCE.inventorySlots} ô</h4><div class="trade-list" data-stash-list="bag">${bag}</div></div><div><h4 class="stash-heading">Kho · ${state.stash.length}/${STASH_CAPACITY} ô</h4><div class="trade-list" data-stash-list="stash">${stash}</div></div></div></section>`;
}

export function companionPanel(ctx: TemplateContext, state: GameState, companionConfirmation: CompanionConfirmation, atInn = false): string {
  const ally = state.companion, tuning = RUNTIME_BALANCE.companion;
  const trained = state.classId !== 'civilian';
  const blocked = ally ? 'Bạn đang có một Hộ vệ trong chuyến đi.'
    : state.hp <= 0 ? 'Chờ hồi sinh trước khi thuê Hộ vệ.'
      : !trained ? 'Học một Class chiến đấu tại Sư phụ Dạ trước khi thuê.'
        : ctx.inCombat ? 'Thoát giao tranh trước khi thuê Hộ vệ.'
          : state.coins.copper < tuning.hireCopper ? `Cần đủ ${tuning.hireCopper} Đồng để thuê Hộ vệ.` : '';
  const canCommand = !!ally && ally.hp > 0 && state.hp > 0;
  const commands = `<div class="companion-commands" role="group" aria-label="Năm lệnh đồng hành">${COMPANION_COMMANDS.map(command => `<button class="companion-command" data-action="companion-command" data-id="${command.id}" type="button" aria-pressed="${ally?.command === command.id}" ${canCommand ? '' : 'disabled'}><span class="companion-command-icon" aria-hidden="true">${skillIcon(ctx.actions, command.icon)}</span><span><strong>${command.name}</strong><small>${command.description}</small></span></button>`).join('')}</div>`;
  let contract: string;
  if (ally) {
    contract = `<p class="companion-contract-note">${ally.departed ? 'Đã xuất phát. Trở về thị trấn sẽ kết thúc chuyến đi.' : 'Chưa xuất phát. Mở bảng, lưu game hoặc tiếp tục ở thị trấn vẫn giữ Hộ vệ.'} Lưu rồi Tiếp tục giữ HP và lệnh, không trả phí lần nữa.</p>`;
    contract += companionConfirmation === 'dismiss'
      ? '<section class="companion-confirmation" role="group" aria-labelledby="companion-confirm-title"><h3 id="companion-confirm-title">Cho Hộ vệ nghỉ?</h3><p>Hợp đồng kết thúc ngay, không hoàn phí. Muốn đi cùng lần sau cần trở lại quán trọ và thuê một chuyến mới.</p><div class="companion-confirm-buttons"><button id="companion-confirm-dismiss" class="demo-button" data-action="companion-confirm-dismiss" type="button">Xác nhận cho nghỉ</button><button class="demo-button" data-action="companion-cancel" type="button">Giữ hợp đồng</button></div></section>'
      : '<button id="companion-dismiss" class="demo-button" data-action="companion-dismiss" type="button">Cho Hộ vệ nghỉ</button>';
  } else if (atInn) {
    contract = `<p class="companion-contract-note">Thuê một Hộ vệ cho một chuyến. Trả trước ${tuning.hireCopper} Đồng; không hoàn phí khi cho nghỉ, Hộ vệ bị hạ hoặc bạn hồi sinh. Sau khi rời thị trấn, chuyến kết thúc khi trở về.</p><p class="merchant-wallet">Ví của bạn: <strong>${state.coins.copper} Đồng</strong></p>`;
    contract += companionConfirmation === 'hire'
      ? `<section class="companion-confirmation" role="group" aria-labelledby="companion-confirm-title"><h3 id="companion-confirm-title">Xác nhận thuê Hộ vệ?</h3><p>Trả ${tuning.hireCopper} Đồng ngay cho chuyến đi này.</p><div class="companion-confirm-buttons"><button id="companion-confirm-hire" class="demo-button primary" data-action="companion-confirm-hire" type="button" ${blocked ? 'disabled' : ''}>Xác nhận thuê · ${tuning.hireCopper} Đồng</button><button class="demo-button" data-action="companion-cancel" type="button">Chưa thuê</button></div></section>`
      : `<button id="companion-hire" class="demo-button primary" data-action="companion-hire" type="button" ${blocked ? 'disabled' : ''}>Thuê Hộ vệ · ${tuning.hireCopper} Đồng</button>`;
    if (blocked) contract += `<p class="panel-note" role="status">${blocked}</p>`;
  } else {
    contract = '<p class="panel-note">Chưa có đồng hành. Đến quán trọ phía nam quảng trường Tro Tàn, đứng gần cửa và bấm E để thuê Hộ vệ. Cần học một Class chiến đấu trước.</p>';
  }
  return `<div class="companion-panel"><section class="companion-profile"><img class="companion-portrait" src="assets/future/pve_v02/native/companion-portrait.png" alt="Hộ vệ" width="64" height="64"><div><p class="demo-eyebrow">KIẾM SĨ · CẤP 1</p><h3>Hộ vệ</h3><p>Kiếm, khiên và giáp cố định.</p></div></section><dl class="companion-stats"><div><dt>HP</dt><dd>${Math.ceil(ally?.hp ?? tuning.maxHp)} / ${tuning.maxHp}</dd></div><div><dt>Sát thương</dt><dd>${tuning.damage}</dd></div><div><dt>Giáp</dt><dd>${tuning.armor}</dd></div><div><dt>Phí một chuyến</dt><dd>${tuning.hireCopper} Đồng</dd></div></dl><p class="quiet-note companion-tuning-note">Giá và chỉ số đang thử nghiệm.</p>${contract}<h3 class="section-title">Lệnh đồng hành</h3>${commands}<p class="quiet-note">Lệnh áp dụng sau khi đóng bảng. Rút lui giữ hợp đồng; Giữ vị trí trở về Theo sau khi chuyển khu. Hồi quang của Tu Sĩ hiện chỉ hồi bản thân.</p></div>`;
}

export function mapPanel(ctx: TemplateContext, state: GameState): string {
  const campGuide = state.quests.echoes !== 'locked'
    ? `<li>Tro Sương: từ cổng phía nam Di tích Nguyệt Thực tới trại ở góc tây nam. An Nhiên ở trại cả ngày lẫn đêm; gặp cô ấy bằng E để ghi mục tiêu, nhận và nộp nhiệm vụ. Cổng phía tây trại luôn có đường về di tích.${state.quests.echoes === 'done' ? ' Ba dấu khắc ở phía tây, bắc và đông; đọc bằng E sau khi nhận nhiệm vụ khảo cứu.' : ''}${state.chapter.marks.length === 3 ? ' Hai khe ở bãi phía bắc và đông nam đã lộ diện. Nhận nhiệm vụ khép khe, điều tra từng khe bằng E rồi hạ nhóm canh giữ và E lần nữa để khép.' : ''} Tháp Vọng Nguyệt ở đông bắc: nộp khép khe rồi nhận riêng Kẻ Dệt Sương tại An Nhiên trước khi vào. Ba phòng nối liên tục; cửa về luôn mở. Hạ Boss rồi về thị trấn nộp cho Trưởng làng.</li>`
    : state.quests.eclipse === 'done' ? '<li>Tro Sương: nhận Dư âm trong tro tại Trưởng làng trước khi theo cổng phía nam di tích tới trại.</li>' : '';
  return `<div class="map-layout"><div class="map-canvas-wrap"><canvas id="discovery-map" width="560" height="350" aria-label="Bản đồ vùng hiện tại; phần tối chưa được khám phá"></canvas><div class="map-legend"><span><i class="legend-player"></i> Bạn</span><span><i class="legend-explored"></i> Đã khám phá</span><span><i class="legend-fog"></i> Chưa tới</span></div></div><div class="map-guide"><span class="demo-eyebrow">${escape(getZone(state.world.zone).name)}</span><h3>Lần đầu, hãy tự bước đi.</h3><p>Điểm dịch chuyển chỉ mở sau khi bạn tự đến bia đá trong rừng. Sương mù mở theo những nơi đã đi qua và được giữ trong bản lưu.</p><ul><li>Thị trấn: Trưởng làng tại quảng trường; mỏ quặng phía đông nam.</li><li>Rừng: bia đá ở phía tây; phong ấn giữa rừng; cửa hầm ngục ở phía đông bắc.</li><li>Hầm ngục: mở sau khi xử lý sự kiện phong ấn; vượt các phòng tới Boss.</li>${state.progress.demoCompleted ? '<li>Di tích Nguyệt Thực: nhận nhiệm vụ tại Trưởng làng, rồi đi qua cổng phía bắc Rừng Vọng Nguyệt. Trở về qua cùng lối.</li>' : ''}${campGuide}</ul><div class="travel-card"><strong>${state.world.travelUnlocked ? '✧ Bia dịch chuyển đã mở' : '◇ Bia dịch chuyển chưa mở'}</strong><p>${state.world.travelUnlocked ? 'Dịch chuyển giữa thị trấn và bia đá trong rừng, ngoài giao tranh. Từ các khu khác, hãy đi qua cổng để trở về rừng.' : 'Tự đi tới gần bia đá trong rừng để mở khóa.'}</p>${state.world.travelUnlocked ? `<button class="demo-button small" data-action="travel" type="button" ${ctx.inCombat || !['town', 'forest'].includes(state.world.zone) ? 'disabled' : ''}>${state.world.zone === 'forest' ? 'Về thị trấn Tro Tàn' : 'Tới bia đá Rừng Vọng Nguyệt'}</button>` : ''}</div><p class="quiet-note">Đã đến: ${state.world.visited.map((id) => ZONE_NAMES[id]).join(' · ')}</p></div></div>`;
}

export function helpPanel(state: GameState | undefined): string {
  const campGuide = state?.quests.eclipse === 'done'
    ? '<section><h3>Tro Sương · khảo cứu v0.3</h3><p>Nhận Dư âm trong tro tại Trưởng làng sau khi nộp Trái tim Nguyệt Thực. Đi từ thị trấn qua rừng vào di tích, rồi theo cổng phía nam tới Tro Sương. An Nhiên ở trại tây nam cả ngày lẫn đêm; đứng gần, trong tầm nhìn và bấm E để ghi nhận cuộc gặp. Nộp nhiệm vụ cho chính An Nhiên. Không có dịch chuyển nhanh ở trại; trở về di tích qua cổng phía tây rồi theo lối cũ về thị trấn. Có thể lưu và Tiếp tục tại trại.</p><p>Nhận riêng Dấu khắc trong sương tại An Nhiên rồi bấm E ở ba mốc phía tây, bắc và đông, theo bất kỳ thứ tự nào. Mốc thứ ba làm lộ hai khe nhưng không tự gọi quái. Nộp ghi chép để nhận công thức Giáp hộ ấn; sau khi nhận công thức, mang 4 quặng, 2 gỗ và 1 Mảnh Tàn Nguyệt về Thợ Rèn để rèn. Trang bị trong Hành trang để dùng giáp chung cho mọi Class; không cần mua công thức.</p><p>Nhận riêng Khép những khe trăng, bấm E ở một khe để gọi hai quái canh giữ. Hạ cả hai rồi bấm E lại tại khe để khép; mỗi lần chỉ làm một khe. Hộ vệ hạ quái cũng được tính. Khe dang dở reset khi rời khu, chết hoặc Tiếp tục; các mốc và ID khe đã khép vẫn được giữ. Khép đủ hai khe rồi trở về An Nhiên nộp báo cáo. Sau khi nộp báo cáo, nhận riêng Kẻ Dệt Sương tại An Nhiên để mở cửa Tháp Vọng Nguyệt ở đông bắc.</p><p>Tháp Vọng Nguyệt có ba phòng nối bằng hành lang; cửa về Tro Sương luôn mở. Kẻ Dệt Sương có hai giai đoạn với chấn động, lao và quạt đạn sau khi chuyển giai đoạn; né vùng báo trước rồi phản công trong nhịp nghỉ. Khi chết, rời tháp hoặc Tiếp tục, quái, HP Boss và đòn dang dở bắt đầu lại; mục tiêu Boss đã hạ vẫn được giữ. Hạ Boss chưa nhận thưởng: trở về Trưởng làng tại thị trấn, nộp Kẻ Dệt Sương để khép chương v0.3. Sau đó có thể lưu, tiếp tục khám phá hoặc xem lại tổng kết từ J mà không nhận thưởng thêm. Giáp lữ hành vẫn đủ dùng qua chương; Giáp hộ ấn là lựa chọn rèn thêm khi bạn đã nhận công thức từ nhiệm vụ Dấu khắc trong sương.</p></section>' : '';
  return `<div class="help-layout">
      <section><h3>Điều khiển</h3><dl class="controls-list"><div><dt><kbd>WASD</kbd> / phím mũi tên</dt><dd>Di chuyển</dd></div><div><dt><kbd>Space</kbd> / chuột trái trên vùng chơi</dt><dd>Đánh thường theo hướng nhìn / hướng trỏ; giữ để đánh liên tục theo hồi chiêu</dd></div><div><dt><kbd>Shift</kbd></dt><dd>Né / lướt theo hướng di chuyển</dd></div><div><dt><kbd>1</kbd> <kbd>2</kbd></dt><dd>Kỹ năng Class đã học; cần MP và hết hồi chiêu</dd></div><div><dt><kbd>E</kbd></dt><dd>Tương tác NPC, cửa, vật thể; giữ cạnh mỏ để khai thác quặng</dd></div><div><dt><kbd>Q</kbd> <kbd>R</kbd></dt><dd>Thuốc HP / MP, dùng chung hồi chiêu</dd></div><div><dt><kbd>I</kbd> <kbd>J</kbd> <kbd>K</kbd> <kbd>C</kbd> <kbd>M</kbd></dt><dd>Hành trang / nhiệm vụ / kỹ năng / chế tạo / bản đồ</dd></div><div><dt><kbd>H</kbd></dt><dd>Mở mục Hướng dẫn này</dd></div><div><dt><kbd>Esc</kbd></dt><dd>Đóng bảng hoặc tạm dừng / tiếp tục</dd></div></dl><p class="panel-note">Đứng gần vật thể để thấy lời nhắc tương tác. Thế giới tạm dừng khi mở bảng hoặc rời cửa sổ. Trong Cài đặt, bạn có thể chỉnh âm lượng, rung, số sát thương và mở toàn màn hình.</p></section>
      <section><h3>Hành trình đầu tiên</h3><ol class="first-journey"><li>Gặp Trưởng làng An phía bắc quảng trường, bấm E và nhận <strong>Từ đôi bàn tay</strong>.</li><li>Tới mỏ phía đông nam thị trấn, giữ E cạnh mỏ để tự đào đủ ba quặng.</li><li>Gặp Thợ rèn Lâm phía tây nam, học công thức và tự rèn kiếm, trượng, cung hoặc pháp ấn. Trở lại Trưởng làng nộp nhiệm vụ nghề.</li><li>Gặp Sư phụ Dạ phía tây quảng trường để học Kiếm Sĩ, Pháp Sư, Cung Thủ hoặc Tu Sĩ; mở Hành trang kiểm tra vũ khí đúng Class. Nhận <strong>Vết nứt dưới trăng</strong> tại Trưởng làng.</li><li>Qua cửa phía đông thị trấn vào rừng, bấm E ở phong ấn giữa rừng. Hạ cả ba quái sự kiện, rồi <strong>bấm E vào phong ấn lần nữa để khép vết nứt</strong>.</li><li>Về Trưởng làng nộp nhiệm vụ phong ấn và nhận nhiệm vụ Boss. Chuẩn bị thuốc, qua cửa đông bắc rừng để vào hầm mộ.</li><li>Vượt các phòng và hạ Boss hai giai đoạn. Né vùng cảnh báo và đạn tỏa; dùng thuốc khi cần.</li><li><strong>Trở về thị trấn nộp nhiệm vụ Boss</strong> tại Trưởng làng để kết thúc nội dung demo. Sau đó vẫn tự do làm nghề, khám phá và chơi lại hầm ngục.</li></ol><p class="panel-note">Khi chết, bạn hồi sinh đầy HP/MP tại checkpoint, giữ đồ, tiền, cấp và nhiệm vụ. NPC nghỉ ở phía nam thị trấn vào ban đêm nhưng vẫn tiếp chuyện; bản đồ phản ánh vị trí của họ.</p></section>
      <section><h3>Cung Thủ</h3><p>Rèn Cung nguyệt tại Thợ rèn, học Class ở Sư phụ Dạ rồi kiểm tra bộ trang bị. Space hoặc chuột trái bắn tên theo hướng nhìn/ngắm, không tiêu hao tên hay MP. Phím 1: Xuyên nguyệt, xuyên tối đa ba mục tiêu khác nhau và dừng tại tường (10 MP, hồi 4 giây). Phím 2: Thoái tiễn, bắn và lùi khỏi hướng ngắm, bị vật cản chặn (12 MP, hồi 6 giây). Shift vẫn né bình thường. Chỉ số đang thử nghiệm. Kiểm tra cung đang trang bị trong Hành trang trước khi chiến đấu.</p></section><section><h3>Tu Sĩ</h3><p>Rèn Pháp ấn nguyệt tại Thợ rèn và học Tu Sĩ tại Sư phụ Dạ. Trang bị pháp ấn để dùng đạn thánh bằng Space hoặc chuột trái; đạn bị tường chặn, không tốn MP. Phím 1: Hồi quang, tự hồi tối đa 32 HP cho bản thân còn sống, không vượt HP tối đa (18 MP, hồi 8 giây); HP đầy thì không tiêu hao. Phím 2: Nguyệt phán, đặt vùng trước hướng nhìn, báo hiệu 0,65 giây rồi gây sát thương một lần; vật cản chặn phép (18 MP, hồi 5,5 giây). Hồi quang hiện chỉ hồi bản thân, chưa chọn hoặc hồi Hộ vệ. Không hồi sinh. Chỉ số đang thử nghiệm. Tu Sĩ mặc áo kem/sage và cầm Pháp ấn nguyệt; chân dung thể hiện đúng ngoại hình và trang bị.</p></section><section><h3>Đồng hành</h3><p>Đến quán trọ phía nam quảng trường Tro Tàn, đứng gần cửa và bấm E. Hộ vệ là Kiếm Sĩ cấp 1, dùng kiếm, khiên và giáp cố định; trả trước ${RUNTIME_BALANCE.companion.hireCopper} Đồng cho mỗi chuyến. Học một Class chiến đấu trước khi thuê. Menu → Đồng hành có năm lệnh: Theo sau, Tấn công, Phòng thủ, Rút lui và Giữ vị trí. Rút lui chỉ ngừng đánh và theo về bạn. Khi đã rời thị trấn, trở về sẽ kết thúc chuyến; cho nghỉ, Hộ vệ bị hạ hoặc bạn hồi sinh cũng kết thúc hợp đồng, không hoàn phí. Lưu và Tiếp tục giữ HP/lệnh, không thu phí thêm. Bạn vẫn có thể chơi solo.</p></section>${state?.progress.demoCompleted ? '<section><h3>Di tích Nguyệt Thực</h3><p>Gặp Trưởng làng sau khi nộp nhiệm vụ Boss cũ để nhận Dấu chân lệch trăng. Từ cổng phía bắc Rừng Vọng Nguyệt, vào di tích và hạ ba sói biến dị khác nhau, rồi trở về nộp. Nhận Trái tim Nguyệt Thực để đối mặt Kẻ Giữ Nguyệt Thực hai giai đoạn. Dùng Shift để né vùng báo trước, chuẩn bị thuốc tại thị trấn và có thể thuê Hộ vệ trước chuyến đi. Di tích không có dịch chuyển nhanh; đi qua cổng để về rừng. Thưởng quặng, thảo mộc và thuốc chỉ nhận một lần khi nộp, nhưng vẫn có thể trở lại chiến đấu.</p></section>' : ''}${campGuide}<section class="help-save"><h3>Lưu game và giữ một bản riêng</h3><p>Bấm <strong>Lưu game</strong> ngoài giao tranh và chờ thông báo thành công trước khi rời. Menu <strong>Lưu và về màn hình đầu</strong> chỉ rời phiên sau khi lưu được. Lần sau mở đúng trình duyệt, hồ sơ và địa chỉ, chọn <strong>Tiếp tục hành trình</strong>.</p><p>Game có một ô lưu đang dùng. Tạo nhân vật mới chưa thay bản cũ; lưu thủ công nhân vật mới sẽ thay bản lưu hợp lệ cũ. Nhân vật mới chưa lưu không tự ghi đè khi đóng hoặc tải lại trang. Lưu tự động lúc rời trang chỉ được thử cho phiên Tiếp tục hoặc sau lần lưu thủ công thành công, và khi trạng thái chơi an toàn.</p><p>Bản lưu thuộc trình duyệt và địa chỉ hiện tại. Cổng 5173, 4173 và hostname localhost có vùng lưu riêng. Không xóa dữ liệu trình duyệt nếu muốn giữ tiến độ; không có đồng bộ tài khoản.</p><p>Trong <strong>Bản lưu & sao lưu</strong>, <strong>Tải bản lưu JSON</strong> xuất ô đã ghi, không chứa thay đổi chưa lưu của phiên hiện tại. Chọn file JSON tối đa 200 KB để xem trước; dữ liệu chỉ được thay sau khi bạn bấm <strong>Khôi phục bản lưu này</strong> và file hợp lệ.</p><p>Bản lưu từ demo cũ có thể tiếp tục chơi. Đọc hoặc xem trước không thay bản lưu; lần đầu lưu bằng định dạng mới, game giữ nguyên bản cũ trong bản dự phòng local riêng. Trước khi khôi phục thay một ô lưu đang có, game cũng giữ nguyên nội dung cũ, kể cả dữ liệu lỗi. Nếu không tạo được bản dự phòng thì không thay ô lưu. Danh sách <strong>Bản lưu dự phòng</strong> cho xem trước hoặc tải từng bản; khôi phục một mốc vẫn giữ các mốc cũ. Hãy tải file JSON riêng để giữ lâu dài; bản dự phòng trình duyệt cũng mất khi xóa dữ liệu trình duyệt.</p><p class="panel-note">Cài đặt âm thanh/hiệu ứng được giữ riêng, không nằm trong file nhân vật. Snapshot source trong .local-backups chỉ sao lưu code và tài liệu, không chứa tiến độ chơi ở trình duyệt.</p></section>
    </div>`;
}
