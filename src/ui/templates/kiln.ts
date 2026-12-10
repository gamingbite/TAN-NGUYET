// V04-02 Lò Cường Hóa and coin exchange templates. Pure string builders;
// DemoUI binds events. Every quote previews the real transaction on a copy.
import type { GameState, ItemId } from '../../game/model/types';
import { ITEMS } from '../../game/model/catalog';
import { ENHANCEMENT, isEnhanceable, itemLabel, itemPower, previewEnhancement } from '../../game/model/enhancement';
import { COPPER_PER_SILVER, SILVER_PER_GOLD, exchangeCoins, type CoinId } from '../../game/model/wallet';
import { escape, itemIcon, quantity, type TemplateContext } from './shared';

export const EXCHANGES: readonly { id: string; from: CoinId; to: CoinId; label: string }[] = [
  { id: 'copper:silver', from: 'copper', to: 'silver', label: `${COPPER_PER_SILVER} Đồng → 1 Bạc` },
  { id: 'silver:copper', from: 'silver', to: 'copper', label: `1 Bạc → ${COPPER_PER_SILVER} Đồng` },
  { id: 'silver:gold', from: 'silver', to: 'gold', label: `${SILVER_PER_GOLD} Bạc → 1 Vàng` },
  { id: 'gold:silver', from: 'gold', to: 'silver', label: `1 Vàng → ${SILVER_PER_GOLD} Bạc` },
];

const previewLabel = '<span class="recipe-station">THỬ NGHIỆM v0.4 · chỉ số playtest</span>';

/** `confirmSlot` is the bag index awaiting the second step of a risky attempt. */
/** `preview` marks the labelled town slice; the real kiln at Bến Lau passes false. */
export function kilnPanel(ctx: TemplateContext, state: GameState, confirmSlot: number | undefined, lastResult: string | undefined,
  preview: boolean): string {
  const options = { kilnOverride: preview };
  const rows = state.inventory.map((slot, index) => ({ slot, index })).filter(({ slot }) => isEnhanceable(slot.itemId)).map(({ slot, index }) => {
    const level = slot.enhancement ?? 0, item = ITEMS[slot.itemId];
    const preview = previewEnhancement(state, index, options);
    const kind = item.kind === 'armor' ? 'Giảm sát thương' : 'Sức mạnh';
    if (level >= ENHANCEMENT.maxLevel || !preview.step) {
      return `<article class="recipe-card kiln-row" data-kiln-slot="${index}">${itemIcon(ctx.actions, item)}<div class="recipe-details"><h3>${escape(itemLabel(slot.itemId, level))}</h3><p>${kind} ${itemPower(slot.itemId, level)}. ${escape(preview.message)}</p></div><div class="recipe-action"><span class="known-recipe">Cấp tối đa</span></div></article>`;
    }
    const step = preview.step;
    const costs = preview.free
      ? '<span class="ingredient">Lượt miễn phí <b>1/1</b></span>'
      : `<span class="ingredient ${state.coins.copper < step.copper ? 'missing' : ''}">Đồng <b>${state.coins.copper}/${step.copper}</b></span>${(Object.entries(step.materials) as [ItemId, number][]).map(([id, needed]) => {
        const have = quantity(state, id);
        return `<span class="ingredient ${have < needed ? 'missing' : ''}">${escape(ITEMS[id].name)} <b>${have}/${needed}</b></span>`;
      }).join('')}`;
    const failure = step.chance >= 1 ? 'Không thể thất bại.'
      : preview.risksDowngrade ? `Thất bại: mất tiền và nguyên liệu, tụt xuống +${step.failLevel}. Không mất vật phẩm.`
        : 'Thất bại: mất tiền và nguyên liệu, giữ nguyên cấp. Không mất vật phẩm.';
    const disabled = !preview.ok || ctx.inCombat;
    const reason = ctx.inCombat ? 'Đang giao tranh' : preview.ok ? '' : preview.message;
    const confirming = confirmSlot === index && preview.ok && !!preview.risksDowngrade;
    const buttons = confirming
      ? `<button class="demo-button primary small" data-action="enhance-confirm" data-id="${index}" type="button" ${disabled ? 'disabled' : ''}>Xác nhận, chấp nhận tụt cấp</button><button class="demo-button small" data-action="enhance-cancel" data-id="${index}" type="button">Hủy</button>`
      : `<button class="demo-button small" data-action="enhance" data-id="${index}" type="button" ${disabled ? 'disabled' : ''}>Cường hóa lên +${level + 1}</button>`;
    return `<article class="recipe-card kiln-row" data-kiln-slot="${index}">${itemIcon(ctx.actions, item)}<div class="recipe-details"><h3>${escape(itemLabel(slot.itemId, level))}</h3><p>${kind} ${itemPower(slot.itemId, level)} → ${itemPower(slot.itemId, level + 1)} · Tỷ lệ thành công ${Math.round(step.chance * 100)}%. ${failure}</p><div class="ingredients">${costs}</div></div><div class="recipe-action">${buttons}<small>${escape(reason)}</small></div></article>`;
  }).join('');
  const samples = preview
    ? '<p class="panel-note kiln-samples">Vùng đầm chưa chơi được nên chưa có nguồn nguyên liệu trong game. Nút này chỉ có ở chế độ thử nghiệm: <button class="demo-button small" data-action="kiln-samples" type="button">Nhận nguyên liệu thử (5 Bùn Trăng, 5 Vảy Đầm, 2 Mảnh Trăng Lắng)</button></p>'
    : '';
  const status = lastResult ? `<p class="panel-note kiln-result" role="status">${escape(lastResult)}</p>` : '';
  return `<section class="kiln-panel" aria-label="Lò Cường Hóa"><h3 class="section-title">Lò Cường Hóa</h3>${preview ? previewLabel : '<span class="recipe-station">chỉ số playtest</span>'}${state.marsh.freeEnhance ? '<p class="panel-note kiln-free">Bạn có một lượt cường hóa +1 miễn phí cho món chưa cường hóa.</p>' : ''}<p class="panel-note">Cường hóa vũ khí và giáp tới +${ENHANCEMENT.maxLevel}. Thất bại mất tiền và nguyên liệu nhưng không bao giờ mất vật phẩm; thất bại ở +4 tụt một cấp. Ví: ${state.coins.copper} Đồng.</p>${status}${samples}<div class="recipe-list">${rows || '<p class="quiet-note">Hành trang chưa có vũ khí hoặc giáp để cường hóa.</p>'}</div></section>`;
}

export function exchangePanel(ctx: TemplateContext, state: GameState, preview: boolean): string {
  const buttons = EXCHANGES.map(exchange => {
    const result = ctx.inCombat ? { ok: false, message: 'Thoát giao tranh trước khi đổi tiền.' }
      : exchangeCoins({ coins: { ...state.coins } }, exchange.from, exchange.to, 1);
    return `<article class="trade-row"><div><h4>${exchange.label}</h4><p>${result.ok ? 'Đổi một lần mỗi lượt bấm, không phí.' : escape(result.message)}</p></div><button class="demo-button small" data-action="exchange" data-id="${exchange.id}" type="button" ${result.ok ? '' : 'disabled'}>Đổi</button></article>`;
  }).join('');
  return `<section class="exchange-panel" aria-label="Đổi tiền"><h3 class="section-title">Đổi tiền</h3>${preview ? previewLabel : '<span class="recipe-station">tỷ lệ playtest</span>'}<p class="merchant-wallet">Ví của bạn: <strong>${state.coins.copper} Đồng · ${state.coins.silver} Bạc · ${state.coins.gold} Vàng</strong></p><p class="panel-note">Tỷ lệ tạm thời để thử nghiệm. Giá mua bán vẫn tính bằng Đồng; số dư không tự quy đổi.</p><div class="trade-list">${buttons}</div></section>`;
}
