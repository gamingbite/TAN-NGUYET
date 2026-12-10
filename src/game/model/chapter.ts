import type { ChapterMarkId, ChapterProgress, ChapterRiftId, GameState, QuestId, ZoneId } from './types';

// Authored identities are stable across zone recreation and save/Continue.
// This module contains only chapter data and pure predicates, never transactions.
export const CHAPTER_QUEST_IDS = ['echoes', 'marks', 'beacons', 'weaver'] as const;
export type ChapterQuestId = typeof CHAPTER_QUEST_IDS[number];
export const CHAPTER_MARK_IDS: readonly ChapterMarkId[] = ['mark-west', 'mark-north', 'mark-east'];
export const CHAPTER_RIFT_IDS: readonly ChapterRiftId[] = ['rift-north', 'rift-south'];
export const CHAPTER_BOSS_ID = 'watchtower-boss';
export const CHAPTER_RIFT_ENEMIES: Readonly<Record<ChapterRiftId, readonly string[]>> = {
  'rift-north': ['rift-north-dasher', 'rift-north-caster'],
  'rift-south': ['rift-south-dasher', 'rift-south-caster'],
};

export function emptyChapterProgress(): ChapterProgress {
  return { metResearcher: false, marks: [], closedRifts: [], bossDefeated: false, secretFound: false };
}

export function isChapterQuest(id: QuestId): id is ChapterQuestId {
  return CHAPTER_QUEST_IDS.some(questId => questId === id);
}

export function chapterPrerequisiteMet(state: GameState, id: ChapterQuestId): boolean {
  if (id === 'echoes') return state.quests.eclipse === 'done';
  if (id === 'marks') return state.quests.echoes === 'done';
  if (id === 'beacons') return state.quests.marks === 'done';
  return state.quests.beacons === 'done';
}

export function chapterQuestGoalMet(state: GameState, id: ChapterQuestId): boolean {
  if (id === 'echoes') return state.chapter.metResearcher;
  if (id === 'marks') return CHAPTER_MARK_IDS.every(mark => state.chapter.marks.includes(mark));
  if (id === 'beacons') return CHAPTER_RIFT_IDS.every(rift => state.chapter.closedRifts.includes(rift));
  return state.chapter.bossDefeated;
}

export function chapterQuestAcceptZone(id: ChapterQuestId): ZoneId {
  return id === 'echoes' ? 'town' : 'mistlands';
}

export function chapterQuestHandInZone(id: ChapterQuestId): ZoneId {
  return id === 'weaver' ? 'town' : 'mistlands';
}

export function wardArmorUnlocked(state: GameState): boolean {
  return state.quests.marks === 'done' && state.learnedRecipes.includes('ward-armor');
}
