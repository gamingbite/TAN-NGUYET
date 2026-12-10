import type { GameState, ItemId, QuestId, RecipeId } from '../model/types';
import { isRuntimeZone } from '../world/maps';

/** The save schema precedes the playable chapter. Open these one verified slice at a time. */
export function isRuntimeQuest(id: QuestId): boolean {
  return id === 'work' || id === 'seal' || id === 'boss' || id === 'trail' || id === 'eclipse'
    || id === 'echoes' || id === 'marks' || id === 'beacons' || id === 'weaver' || id === 'kiln' || id === 'nets' || id === 'leech';
}

export function isRuntimeRecipe(id: RecipeId): boolean {
  return id === 'sword' || id === 'staff' || id === 'bow' || id === 'focus' || id === 'armor'
    || id === 'ward-armor' || id === 'hp-potion' || id === 'mp-potion'
    || id === 'might-tonic' || id === 'swift-tonic' || id === 'guard-tonic';
}

export function isRuntimeItem(id: ItemId): boolean {
  return id === 'ore' || id === 'herb' || id === 'wood' || id === 'fang' || id === 'moon-shard'
    || id === 'sword' || id === 'staff' || id === 'bow' || id === 'focus' || id === 'armor'
    || id === 'ward-armor' || id === 'hp-potion' || id === 'mp-potion'
    || id === 'moon-mud' || id === 'marsh-scale' || id === 'still-shard'
    || id === 'might-tonic' || id === 'swift-tonic' || id === 'guard-tonic';
}

/** Pure preflight: reading a future save must never relocate or rewrite it. */
export function runtimeAvailabilityError(state: GameState): string | null {
  const hold = state.companion?.hold;
  const unavailable = !isRuntimeZone(state.world.zone) || !isRuntimeZone(state.checkpoint.zone)
    || state.world.visited.some(zone => !isRuntimeZone(zone))
    || state.chapter.secretFound
    || (hold !== null && hold !== undefined && !isRuntimeZone(hold.zone))
    || (Object.keys(state.quests) as QuestId[]).some(id => !isRuntimeQuest(id) && state.quests[id] !== 'locked')
    || state.inventory.some(slot => !isRuntimeItem(slot.itemId))
    || Object.values(state.equipped).some(id => id !== null && !isRuntimeItem(id))
    || state.learnedRecipes.some(id => !isRuntimeRecipe(id));
  return unavailable
    ? 'Bản lưu có tiến độ chương Dư âm Tàn Nguyệt đang phát triển. Chưa thể tiếp tục hoặc khôi phục trong bản chơi hiện tại. Bạn vẫn có thể xem trước và xuất bản sao; dữ liệu được giữ nguyên.'
    : null;
}
