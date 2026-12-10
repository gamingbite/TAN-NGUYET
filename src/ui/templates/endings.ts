// Menu, pause and ending panel bodies.
import type { GameState, ItemId } from '../../game/model/types';
import { ITEMS, QUESTS } from '../../game/model/catalog';
import { escape } from './shared';

/** Game menu navigation; `fullscreen` mirrors `document.fullscreenElement`. */
export function menuBody(fullscreen: boolean): string {
  return `<nav class="game-menu-navigation" aria-label="Các chức năng trong game"><button data-panel="inventory" type="button"><span aria-hidden="true">▣</span>Hành trang<kbd>I</kbd></button><button data-panel="quests" type="button"><span aria-hidden="true">✧</span>Nhiệm vụ<kbd>J</kbd></button><button data-panel="character" type="button"><span aria-hidden="true">☾</span>Nhân vật</button><button data-panel="skills" type="button"><span aria-hidden="true">✧</span>Kỹ năng<kbd>K</kbd></button><button data-panel="craft" type="button"><span aria-hidden="true">⚒</span>Nghề & chế tạo<kbd>C</kbd></button><button data-panel="map" type="button"><span aria-hidden="true">◇</span>Bản đồ<kbd>M</kbd></button><button data-panel="companion" type="button"><span aria-hidden="true">♧</span>Đồng hành</button><button data-panel="help" type="button"><span aria-hidden="true">?</span>Hướng dẫn<kbd>H</kbd></button><button data-panel="settings" type="button"><span aria-hidden="true">⚙</span>Cài đặt</button><button data-panel="save-data" type="button"><span aria-hidden="true">⇅</span>Bản lưu & sao lưu</button><button id="save-button" type="button"><span aria-hidden="true">↓</span>Lưu game</button><button id="menu-fullscreen-button" type="button"><span aria-hidden="true">⛶</span>${fullscreen ? 'Thoát toàn màn hình' : 'Mở toàn màn hình'}</button><button id="pause-button" type="button"><span aria-hidden="true">Ⅱ</span>Tạm dừng<kbd>Esc</kbd></button></nav><button class="demo-button primary menu-resume" data-action="resume" type="button">Tiếp tục chơi</button>`;
}

export function pauseBody(state: GameState): string {
  return `<div class="pause-body"><span class="large-moon" aria-hidden="true">☾</span><p>Hành trình của ${escape(state.character.name)} vẫn đang chờ.</p><button class="demo-button primary" data-action="resume" type="button">Tiếp tục hành trình <kbd>Esc</kbd></button><button class="demo-button" data-action="save" type="button">Lưu tiến độ</button><button class="demo-button" data-action="title" type="button">Lưu và về màn hình đầu</button><p class="quiet-note">Bản lưu thuộc trình duyệt và địa chỉ hiện tại.<br>Game chỉ trở về màn hình đầu khi lưu thành công.</p></div>`;
}

/** Demo v0.1 story ending. */
export function demoEndingBody(state: GameState): string {
  return `<div class="ending-body"><div class="ending-symbol" aria-hidden="true">☾</div><p class="ending-text">Kết thúc nội dung cốt truyện của Demo v0.1 – thế giới vẫn có thể tự do khám phá.</p><p>Từ một dân thường, bạn đã tự chế tạo trang bị, học Class và bước qua bóng tối. Đây là điểm dừng của câu chuyện thử nghiệm; hành trình của bạn còn tiếp tục.</p><p>Gặp lại Trưởng làng để nhận Dấu chân lệch trăng, mở lối từ Rừng Vọng Nguyệt tới Di tích Nguyệt Thực.</p><div class="ending-stats"><span><b>${state.level}</b>Cấp nhân vật</span><span><b>${state.progress.kills}</b>Quái đã hạ</span><span><b>${state.progress.oreMined}</b>Quặng đã đào</span></div><button class="demo-button primary" data-action="resume" type="button">Tiếp tục khám phá <span>→</span></button><button class="demo-button" data-action="save" type="button">Lưu hành trình</button></div>`;
}

export function pveEnding(): string {
  const quest = QUESTS.eclipse;
  const rewards = [`${quest.rewardCopper} Đồng`, `${quest.rewardXp} XP`,
    ...Object.entries(quest.rewardItems ?? {}).map(([id, amount]) => `${amount} ${ITEMS[id as ItemId].name}`)];
  return `<div class="ending-body pve-ending-body"><div class="ending-symbol" aria-hidden="true">☾</div><p class="pve-ending-text">Bạn đã hoàn thành nội dung PvE hiện có của Demo v0.2.</p><section class="pve-ending-rewards" aria-labelledby="pve-rewards-title"><h3 id="pve-rewards-title">Đã nhận khi nộp nhiệm vụ</h3><p>${escape(quest.name)}</p><ul>${rewards.map(reward => `<li>${escape(reward)}</li>`).join('')}</ul></section><p>Thế giới vẫn mở: làm nghề, chế tạo, khám phá và chơi lại hầm ngục, di tích. Nhiệm vụ chỉ thưởng một lần; xem lại không nhận thêm quà.</p><p class="quiet-note">Lưu để giữ tiến độ trên trình duyệt này.</p><button class="demo-button primary" data-action="resume" type="button">Tiếp tục khám phá <span aria-hidden="true">→</span></button><button class="demo-button" data-action="save" type="button">Lưu hành trình</button><p class="pve-ending-status" role="status" aria-live="polite" aria-atomic="true" hidden></p></div>`;
}

/** v0.4 summary. Reuses the chapter-ending layout; the status line keeps its own class. */
export function marshEnding(): string {
  const quest = QUESTS.leech;
  const rewards = [`${quest.rewardSilver ?? 0} Bạc`, `${quest.rewardXp} XP`,
    ...Object.entries(quest.rewardItems ?? {}).map(([id, amount]) => `${amount} ${ITEMS[id as ItemId].name}`)];
  return `<div class="ending-body chapter-ending-body marsh-ending-body"><div class="ending-symbol" aria-hidden="true">☾</div><p class="chapter-ending-text">Bạn đã hoàn thành chương Đầm Nguyệt Lắng của Demo v0.4.</p><section class="pve-ending-rewards chapter-ending-rewards" aria-labelledby="marsh-rewards-title"><h3 id="marsh-rewards-title">Đã nhận khi nộp nhiệm vụ</h3><p>${escape(quest.name)}</p><ul>${rewards.map(reward => `<li>${escape(reward)}</li>`).join('')}</ul></section><p>Bến Lau đã yên: Lò Cường Hóa đỏ lửa, lưới được vá và Mẹ Đỉa Trăng đã chìm. Đây là điểm dừng của chương hiện có; toàn truyện chưa kết thúc.</p><p>Lò, người đổi tiền, đầm và hang vẫn mở. Nhiệm vụ chỉ thưởng một lần; xem lại không nhận thêm quà.</p><p class="quiet-note">Lưu để giữ tiến độ trên trình duyệt này. Hình ảnh riêng của chương còn tạm; chỉ số quái và Boss là cấu hình thử nghiệm.</p><button class="demo-button primary" data-action="resume" type="button">Tiếp tục khám phá <span aria-hidden="true">→</span></button><button class="demo-button" data-action="save" type="button">Lưu hành trình</button><p class="chapter-ending-status" role="status" aria-live="polite" aria-atomic="true" hidden></p></div>`;
}

export function chapterEnding(): string {
  const quest = QUESTS.weaver;
  const rewards = [`${quest.rewardCopper} Đồng`, `${quest.rewardXp} XP`,
    ...Object.entries(quest.rewardItems ?? {}).map(([id, amount]) => `${amount} ${ITEMS[id as ItemId].name}`)];
  return `<div class="ending-body chapter-ending-body"><div class="ending-symbol" aria-hidden="true">☾</div><p class="chapter-ending-text">Bạn đã hoàn thành chương Dư âm Tàn Nguyệt của Demo v0.3.</p><section class="pve-ending-rewards chapter-ending-rewards" aria-labelledby="chapter-rewards-title"><h3 id="chapter-rewards-title">Đã nhận khi nộp nhiệm vụ</h3><p>${escape(quest.name)}</p><ul>${rewards.map(reward => `<li>${escape(reward)}</li>`).join('')}</ul></section><p>Tro Sương đã yên, nhưng nguồn Tàn Nguyệt vẫn còn là một manh mối. Đây là điểm dừng của chương hiện có; toàn truyện chưa kết thúc.</p><p>Tiếp tục làm nghề, khám phá sáu khu đã mở hoặc chơi lại tháp. Nhiệm vụ chỉ thưởng một lần; xem lại không nhận thêm quà.</p><p class="quiet-note">Lưu để giữ tiến độ trên trình duyệt này. Có thể rèn Giáp hộ ấn tại Thợ Rèn sau khi nhận công thức từ An Nhiên. Hình ảnh riêng của chương còn tạm.</p><button class="demo-button primary" data-action="resume" type="button">Tiếp tục khám phá <span aria-hidden="true">→</span></button><button class="demo-button" data-action="save" type="button">Lưu hành trình</button><p class="chapter-ending-status" role="status" aria-live="polite" aria-atomic="true" hidden></p></div>`;
}
