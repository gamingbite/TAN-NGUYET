import type { MarshProgress, QuestId } from './types';

// v0.4 chapter identities. Data and pure predicates only; transactions for the
// quests themselves arrive with their playable content (V04-04/05).
export const MARSH_QUEST_IDS = ['kiln', 'nets', 'leech'] as const;
export type MarshQuestId = typeof MARSH_QUEST_IDS[number];
export const MARSH_KILL_GOAL = 5;
/** Bùn Trăng the kiln smith asks to see for Q5. It is shown, not taken. */
export const MARSH_MUD_GOAL = 3;
/** Vảy Đầm the fisher asks to see for Q6. Shown, not taken. */
export const MARSH_SCALE_GOAL = 3;
/** Creatures whose defeat counts toward Q6. */
export const MARSH_ENEMY_VARIANTS = ['leechling', 'reedstalker'] as const;
/** Authored identity of Mẹ Đỉa Trăng in Hang Bùn Trăng. */
export const MARSH_BOSS_ID = 'leech-mother';
/** Quests whose playable content exists: all three since V04-05. */
export const PLAYABLE_MARSH_QUESTS: readonly MarshQuestId[] = ['kiln', 'nets', 'leech'];

export function emptyMarshProgress(): MarshProgress {
  return { kilnOpen: false, freeEnhance: false, kills: 0, bossDefeated: false };
}

export function isMarshQuest(id: QuestId): id is MarshQuestId {
  return MARSH_QUEST_IDS.some(questId => questId === id);
}
