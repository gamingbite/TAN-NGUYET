// Quest tracker and journey templates shown in the HUD and journal.
import type { GameState, QuestId } from '../../game/model/types';
import { QUESTS } from '../../game/model/catalog';
import { questObjective } from '../../game/model/state';
import { QUEST_LABELS, QUEST_ORDER, escape } from './shared';

export function trackedQuestIds(state: GameState, trackingChosen: boolean, trackedQuests: QuestId[]): QuestId[] {
  const available = QUEST_ORDER.filter(id => state.quests[id] === 'active' || state.quests[id] === 'ready');
  return (trackingChosen ? trackedQuests.filter(id => available.includes(id)) : available).slice(0, 3);
}

export function hudTracker(state: GameState, trackingChosen: boolean, trackedQuests: QuestId[]): string {
  const tracked = trackedQuestIds(state, trackingChosen, trackedQuests);
  return tracked.length ? tracked.map(id => `<article><strong>${escape(QUESTS[id].name)}</strong><small>${QUEST_LABELS[state.quests[id]]}</small><p>${escape(questObjective(state, id))}</p></article>`).join('')
    : trackingChosen ? '<p>Mở Nhật ký để chọn nhiệm vụ theo dõi.</p>' : questTracker(state);
}

export function questTracker(state: GameState): string {
  const active = QUEST_ORDER.find((id) => state.quests[id] === 'active' || state.quests[id] === 'ready');
  if (!active && state.quests.leech === 'done') return '<span class="tracker-status">Chương v0.4 hoàn tất</span><h3>Tự do khám phá</h3><p>Bến Lau đã yên. Lò Cường Hóa, người đổi tiền, đầm và hang vẫn mở; đây chưa phải kết thúc toàn truyện.</p>';
  if (!active && state.quests.nets === 'done') return '<span class="tracker-status">Việc ở Bến Lau</span><h3>Mẹ Đỉa Trăng</h3><p>Gặp người chài ở Bến Lau để nhận việc.</p>';
  if (!active && state.quests.kiln === 'done') return '<span class="tracker-status">Việc ở Bến Lau</span><h3>Lưới rách</h3><p>Gặp người chài ở Bến Lau để nhận việc.</p>';
  if (state.quests.weaver === 'done') return '<span class="tracker-status">Chương v0.3 hoàn tất</span><h3>Tự do khám phá</h3><p>Đã báo Trưởng làng và khép chương Dư âm Tàn Nguyệt. Có thể làm nghề, khám phá hoặc trở lại tháp; đây chưa phải kết thúc toàn truyện.</p>';
  if (!active && state.quests.beacons === 'done') return '<span class="tracker-status">Tín hiệu từ tháp</span><h3>Kẻ Dệt Sương</h3><p>Gặp An Nhiên tại trại để nhận riêng nhiệm vụ trước khi vào Tháp Vọng Nguyệt.</p>';
  if (!active && state.quests.marks === 'done') return '<span class="tracker-status">Hai khe đã lộ diện</span><h3>Khép những khe trăng</h3><p>Trở về An Nhiên tại trại để nhận nhiệm vụ khép hai khe.</p>';
  if (!active && state.quests.echoes === 'done') return '<span class="tracker-status">Lời khảo cứu tiếp theo</span><h3>Dấu khắc trong sương</h3><p>Nhận nhiệm vụ tại An Nhiên rồi bấm E ở ba mốc phía tây, bắc và đông Tro Sương.</p>';
  if (!active && state.quests.eclipse === 'done') return '<span class="tracker-status">Một tín hiệu còn sót lại</span><h3>Dư âm Tàn Nguyệt</h3><p>Gặp Trưởng làng để nhận chuyến đi tới trại Tro Sương.</p>';
  return active ? `<span class="tracker-status">${QUEST_LABELS[state.quests[active]]}</span><h3>${escape(QUESTS[active].name)}</h3><p>${escape(questObjective(state, active))}</p>` : state.progress.demoCompleted && state.quests.eclipse !== 'done' ? `<span class="tracker-status">Hành trình tiếp tục</span><h3>${state.quests.trail === 'done' ? 'Trái tim Nguyệt Thực' : 'Dấu chân lệch trăng'}</h3><p>Gặp Trưởng làng để nhận lời điều tra tiếp theo.</p>` : state.progress.demoCompleted ? '<span class="tracker-status">Hành trình tiếp tục</span><h3>Tự do khám phá</h3><p>Đào quặng, pha thuốc hoặc trở lại hầm ngục và di tích cho một lượt phiêu lưu mới.</p>' : '<span class="tracker-status">Bước đầu tiên</span><h3>Một cuộc gặp dưới trăng</h3><p>Tới gặp Trưởng làng An ở phía bắc quảng trường.</p>';
}

export function visibleQuests(state: GameState): QuestId[] {
  return QUEST_ORDER.filter(id => id === 'echoes' ? state.quests.eclipse === 'done' || state.quests.echoes !== 'locked'
    : id === 'marks' ? state.quests.echoes === 'done' || state.quests.marks !== 'locked'
    : id === 'beacons' ? state.quests.marks === 'done' || state.quests.beacons !== 'locked'
    : id === 'weaver' ? state.quests.beacons === 'done' || state.quests.weaver !== 'locked'
    : id === 'kiln' ? state.quests.weaver === 'done' || state.quests.kiln !== 'locked'
    : id === 'nets' ? state.quests.kiln === 'done' || state.quests.nets !== 'locked'
    : id === 'leech' ? state.quests.nets === 'done' || state.quests.leech !== 'locked'
    : state.progress.demoCompleted || id !== 'trail' && id !== 'eclipse');
}

export function journeySteps(state: GameState): string {
  const active = QUEST_ORDER.find((id) => state.quests[id] === 'active' || state.quests[id] === 'ready');
  return visibleQuests(state).map((id, i) => `<div class="journey-step ${state.quests[id] === 'done' ? 'done' : active === id ? 'active' : ''}"><span>${state.quests[id] === 'done' ? '✓' : `0${i + 1}`}</span><div><strong>${escape(QUESTS[id].name)}</strong><small>${QUEST_LABELS[state.quests[id]]}</small></div></div>`).join('');
}
