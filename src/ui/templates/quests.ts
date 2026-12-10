// Journal and NPC quest-list templates.
import type { GameState, ItemId, QuestId } from '../../game/model/types';
import { ITEMS, QUESTS } from '../../game/model/catalog';
import { questObjective } from '../../game/model/state';
import { QUEST_LABELS, escape, type NPCRole } from './shared';
import { journeySteps, questTracker, trackedQuestIds, visibleQuests } from './hud';

/** "30 Đồng", "2 Bạc" or both; a Silver-only quest does not print "0 Đồng". */
function rewardCoins(quest: { rewardCopper: number; rewardSilver?: number }): string {
  return [quest.rewardCopper > 0 || !quest.rewardSilver ? `${quest.rewardCopper} Đồng` : '',
    quest.rewardSilver ? `${quest.rewardSilver} Bạc` : ''].filter(Boolean).join(' · ');
}

/** Journal panel (J). Returns the selection the view settled on so the caller keeps it. */
export function journalPanel(state: GameState, journalTab: 'active' | 'done', selectedQuest: QuestId | undefined,
  trackingChosen: boolean, trackedQuests: QuestId[]): { html: string; selectedQuest: QuestId | undefined } {
  const all = visibleQuests(state);
  const quests = all.filter(id => journalTab === 'done' ? state.quests[id] === 'done' : state.quests[id] !== 'done');
  if (!quests.includes(selectedQuest!)) selectedQuest = quests[0];
  const id = selectedQuest, quest = id ? QUESTS[id] : undefined;
  const active = id && (state.quests[id] === 'active' || state.quests[id] === 'ready');
  const tracked = trackedQuestIds(state, trackingChosen, trackedQuests);
  const rewards = quest ? Object.entries(quest.rewardItems ?? {}).map(([itemId, amount]) => `${amount} ${ITEMS[itemId as ItemId].name}`).join(' · ') : '';
  const groups = (['active', 'done'] as const).map(tab => {
    const entries = all.filter(questId => tab === 'done' ? state.quests[questId] === 'done' : state.quests[questId] !== 'done');
    return `<div class="journal-tab-group" ${journalTab === tab ? '' : 'hidden'}>${entries.map(questId => `<button class="quest-card" data-quest="${questId}" data-status="${state.quests[questId]}" data-journal-quest="${questId}" type="button" aria-current="${id === questId}"><strong>${escape(QUESTS[questId].name)}</strong><small>${QUEST_LABELS[state.quests[questId]]}</small></button>`).join('') || '<p>Chưa có nhiệm vụ trong nhóm này.</p>'}</div>`;
  }).join('');
  const html = `<div class="filter-buttons" role="group" aria-label="Nhóm nhiệm vụ"><button data-journal-tab="active" type="button" aria-pressed="${journalTab === 'active'}">Đang làm</button><button data-journal-tab="done" type="button" aria-pressed="${journalTab === 'done'}">Hoàn thành</button></div><div class="journal-layout"><nav aria-label="Danh sách nhiệm vụ">${groups}</nav><section class="quest-detail">${id && quest ? `<h3>${escape(quest.name)}</h3><span class="quest-status ${state.quests[id]}">${QUEST_LABELS[state.quests[id]]}</span><p>${escape(quest.description)}</p><p class="quest-objective">${state.quests[id] === 'locked' ? 'Tiếp tục chuỗi nhiệm vụ để mở bước này.' : escape(questObjective(state, id))}</p><p class="quest-reward">Thưởng ${rewardCoins(quest)} · ${quest.rewardXp} XP${rewards ? `<br>${escape(rewards)}` : ''}${id === 'marks' ? '<br>Công thức Giáp hộ ấn · rèn tại Thợ Rèn' : ''}</p>${active ? `<button data-track-quest="${id}" class="demo-button small" aria-pressed="${tracked.includes(id)}" type="button">${tracked.includes(id) ? 'Ngừng theo dõi' : 'Theo dõi'}</button>` : ''}` : '<p>Chọn nhiệm vụ để xem chi tiết.</p>'}</section></div><details class="journal-history"><summary>Các bước hành trình</summary><div class="journey-steps" id="journey-steps">${journeySteps(state)}</div></details><p class="panel-note">Nhận và nộp tại đúng NPC; nhiệm vụ chỉ thưởng một lần. Kẻ Dệt Sương nhận ở An Nhiên, nộp ở Trưởng làng.</p>${state.quests.eclipse === 'done' ? '<button class="demo-button small" data-action="pve-summary" type="button">Xem lại tổng kết PvE v0.2</button>' : ''}${state.quests.weaver === 'done' ? '<button class="demo-button small" data-action="chapter-summary" type="button">Xem lại tổng kết Dư âm Tàn Nguyệt v0.3</button>' : ''}${state.quests.leech === 'done' ? '<button class="demo-button small" data-action="marsh-summary" type="button">Xem lại tổng kết Đầm Nguyệt Lắng v0.4</button>' : ''}`;
  return { html, selectedQuest };
}

/** Quest list for an NPC conversation (the interactive branch of the former DemoUI.quests). */
export function questList(state: GameState, interactive: boolean, speaker: NPCRole = 'elder'): string {
  const overview = interactive ? '' : `<div class="quest-overview"><div class="quest-tracker" id="quest-tracker" aria-live="polite">${questTracker(state)}</div><div class="journey-steps" id="journey-steps">${journeySteps(state)}</div></div>`;
  const quests = visibleQuests(state).filter(id => {
    if (!interactive) return true;
    if (speaker === 'researcher') return id === 'echoes' || id === 'marks' || id === 'beacons' || id === 'weaver';
    if (speaker === 'kiln-smith') return id === 'kiln';
    if (speaker === 'fisher') return id === 'nets' || id === 'leech';
    return id !== 'marks' && id !== 'beacons' && id !== 'nets' && id !== 'leech';
  });
  const summary = !interactive && state.quests.eclipse === 'done'
    ? '<section class="pve-summary-link"><p>Bạn đã hoàn thành nhánh PvE v0.2 hiện có.</p><button class="demo-button small" data-action="pve-summary" type="button">Xem lại tổng kết PvE v0.2</button></section>' : '';
  const chapterSummary = !interactive && state.quests.weaver === 'done'
    ? '<section class="pve-summary-link chapter-summary-link"><p>Đã hoàn thành chương Dư âm Tàn Nguyệt v0.3 hiện có; toàn truyện còn tiếp tục.</p><button class="demo-button small" data-action="chapter-summary" type="button">Xem lại tổng kết Dư âm Tàn Nguyệt v0.3</button></section>' : '';
  const chapterStatus = state.quests.weaver === 'done'
    ? 'Đã nộp Kẻ Dệt Sương cho Trưởng làng, khép chương Dư âm Tàn Nguyệt v0.3. Thế giới vẫn mở để khám phá.'
    : state.quests.weaver === 'ready' ? 'Kẻ Dệt Sương đã bị hạ. Về thị trấn nộp cho Trưởng làng; An Nhiên không nhận báo cáo cuối.'
    : state.quests.weaver === 'active' ? 'Vượt ba phòng Tháp Vọng Nguyệt, hạ Kẻ Dệt Sương rồi về thị trấn báo Trưởng làng. Cửa về luôn mở.'
    : state.quests.beacons === 'done' ? 'Đã khép hai khe và báo An Nhiên. Nhận riêng Kẻ Dệt Sương tại cô ấy trước khi vào Tháp Vọng Nguyệt.'
    : state.quests.beacons === 'ready' ? 'Đã khép hai khe. Trở về trại nộp báo cáo cho An Nhiên.'
    : state.quests.beacons === 'active' ? 'Điều tra từng khe bằng E, hạ cả hai quái rồi E lần nữa để khép. Khe đã khép được giữ khi rời khu, chết hoặc Tiếp tục.'
    : state.quests.marks === 'done' ? 'Đã khảo cứu ba dấu khắc. Nhận riêng nhiệm vụ khép hai khe tại An Nhiên.'
    : state.quests.marks === 'ready' ? 'Đã đọc đủ ba dấu khắc, hai khe đã lộ diện. Nộp ghi chép cho An Nhiên trước khi nhận nhiệm vụ khép khe.'
    : state.quests.marks === 'active' ? 'Đọc ba dấu khắc phía tây, bắc và đông bằng E rồi trở về An Nhiên. Mốc đã đọc được ghi lại; mốc thứ ba làm lộ hai khe.'
    : 'Nhận riêng nhiệm vụ khảo cứu ba dấu khắc tại An Nhiên.';
  // Keep new objectives within reach after the old story; the journey above stays chronological.
  if (state.progress.demoCompleted) quests.sort((a, b) => Number(state.quests[a] === 'done') - Number(state.quests[b] === 'done'));
  return `${overview}${chapterSummary}${summary}<div class="quest-list">${quests.map((id) => {
    const quest = QUESTS[id]; const status = state.quests[id];
    const firstAvailable = id === 'work' || id === 'seal' && state.quests.work === 'done' || id === 'boss' && state.quests.seal === 'done'
      || id === 'trail' && state.progress.demoCompleted || id === 'eclipse' && state.quests.trail === 'done'
      || id === 'echoes' && state.quests.eclipse === 'done' || id === 'marks' && state.quests.echoes === 'done'
      || id === 'beacons' && state.quests.marks === 'done' || id === 'weaver' && state.quests.beacons === 'done'
      || id === 'kiln' && state.quests.weaver === 'done' || id === 'nets' && state.quests.kiln === 'done' || id === 'leech' && state.quests.nets === 'done';
    const researcherQuest = id === 'echoes' || id === 'marks' || id === 'beacons';
    const rightHandIn = id === 'kiln' ? speaker === 'kiln-smith' : id === 'nets' || id === 'leech' ? speaker === 'fisher' : researcherQuest ? speaker === 'researcher' : speaker === 'elder';
    const rightAcceptance = id === 'nets' || id === 'leech' ? speaker === 'fisher'
      : id === 'marks' || id === 'beacons' || id === 'weaver' ? speaker === 'researcher' : speaker === 'elder';
    const chapterAvailable = (id === 'marks' || id === 'beacons' || id === 'weaver' || id === 'kiln' || id === 'nets' || id === 'leech') && status === 'locked'
      && firstAvailable && (!interactive || rightAcceptance);
    const viewStatus = chapterAvailable ? 'available' : status;
    const badgeStatus = chapterAvailable ? 'active' : status;
    const statusLabel = chapterAvailable ? 'Có thể nhận' : QUEST_LABELS[status];
    const action = interactive && status === 'ready' && rightHandIn ? `<button class="demo-button primary small" data-action="quest" data-id="${id}" type="button">Nộp nhiệm vụ · nhận thưởng</button>` : interactive && status === 'locked' && firstAvailable && rightAcceptance ? `<button class="demo-button small" data-action="quest" data-id="${id}" type="button">Nhận nhiệm vụ</button>` : interactive && researcherQuest && status === 'ready' ? '<span class="quiet-note">Nộp cho An Nhiên tại trại Tro Sương.</span>' : interactive && id === 'weaver' && status === 'ready' ? '<span class="quiet-note">Về thị trấn nộp cho Trưởng làng.</span>' : '';
    const rewardItems = Object.entries(quest.rewardItems ?? {}).map(([itemId, amount]) => `${amount} ${ITEMS[itemId as ItemId].name}`).join(' · ');
    return `<article class="quest-card" data-quest="${id}" data-status="${viewStatus}"><div class="quest-card-heading"><h3>${escape(quest.name)}</h3><span class="quest-status ${badgeStatus}">${statusLabel}</span></div><p>${escape(quest.description)}</p>${status !== 'locked' ? `<p class="quest-objective">${escape(questObjective(state, id))}</p>` : chapterAvailable ? `<p class="quiet-note">Nhận nhiệm vụ tại ${id === 'kiln' ? 'Trưởng làng ở thị trấn' : id === 'nets' || id === 'leech' ? 'người chài ở Bến Lau' : 'An Nhiên'}.</p>` : '<p class="quiet-note">Tiếp tục chuỗi nhiệm vụ để mở bước này.</p>'}<div class="quest-reward"><span>Thưởng ${rewardCoins(quest)} · ${quest.rewardXp} XP${rewardItems ? `<br>${escape(rewardItems)}` : ''}${id === 'marks' ? '<br>Công thức Giáp hộ ấn · rèn tại Thợ Rèn' : ''}</span>${action}</div></article>`;
  }).join('')}</div>${state.quests.echoes === 'done' && speaker !== 'kiln-smith' && speaker !== 'fisher' ? `<p class="panel-note chapter-slice-status">${chapterStatus} ${state.learnedRecipes.includes('ward-armor') ? 'Công thức Giáp hộ ấn đã ghi nhận; mang nguyên liệu về Thợ Rèn để chế tạo. ' : ''}Có thể lưu, trở về thị trấn hoặc tiếp tục khám phá các khu đã mở.</p>` : ''}${!interactive ? `<p class="panel-note">${state.quests.eclipse === 'done' ? 'Dư âm trong tro nhận ở Trưởng làng và nộp cho An Nhiên tại trại Tro Sương. Dấu khắc trong sương và Khép những khe trăng nhận, nộp tại An Nhiên. Kẻ Dệt Sương nhận tại An Nhiên, nộp cho Trưởng làng ở thị trấn. ' : 'Gặp Trưởng làng tại thị trấn để nhận và nộp nhiệm vụ. '}Nhật ký chỉ theo dõi hành động của bạn.</p>` : ''}`;
}
