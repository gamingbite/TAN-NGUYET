import type { ChapterRiftId, EnemyDefinition, GameState, RectDefinition } from '../model/types';
import { CHAPTER_MARK_IDS, CHAPTER_RIFT_ENEMIES } from '../model/chapter';
import { firstWallFraction } from './archer';
import type { Point } from './navigation';

// V03-03 playtest configuration. Old enemies and their tuning stay unchanged.
export const CHAPTER_BALANCE = {
  dasher: { hp: 64, damage: 11, speed: 82, detection: 160, reach: 116, xp: 18,
    windup: .85, distance: 112, duration: .35, width: 28, recovery: 1.3 },
  caster: { hp: 58, damage: 9, speed: 54, detection: 180, reach: 176, xp: 18,
    windup: .9, interval: .2, projectileSpeed: 190, projectileLife: 1.1, hitRadius: 17, recovery: 1.6 },
} as const;

export function chapterEnemyTuning(definition: EnemyDefinition) {
  return definition.variant === 'dasher' ? CHAPTER_BALANCE.dasher
    : definition.variant === 'caster' ? CHAPTER_BALANCE.caster : null;
}

export function isChapterEnemy(definition: EnemyDefinition): boolean {
  return definition.variant === 'dasher' || definition.variant === 'caster';
}

export const CHAPTER_RIFT_SPAWNS: Readonly<Record<ChapterRiftId, readonly EnemyDefinition[]>> = {
  'rift-north': [
    { id: 'rift-north-dasher', kind: 'wolf', variant: 'dasher', x: 608, y: 288, eventEnemy: true },
    { id: 'rift-north-caster', kind: 'wraith', variant: 'caster', x: 672, y: 304, eventEnemy: true },
  ],
  'rift-south': [
    { id: 'rift-south-dasher', kind: 'wolf', variant: 'dasher', x: 624, y: 512, eventEnemy: true },
    { id: 'rift-south-caster', kind: 'wraith', variant: 'caster', x: 688, y: 528, eventEnemy: true },
  ],
};

/** Scene-local evidence. Nothing here belongs in a save or migration. */
export class ChapterEncounter {
  private active: ChapterRiftId | null = null;
  private defeated = new Set<string>();

  snapshot(): { activeRift: ChapterRiftId | null; defeatedIds: string[] } {
    return { activeRift: this.active, defeatedIds: [...this.defeated] };
  }

  start(state: GameState, id: ChapterRiftId): boolean {
    if (this.active || !Object.hasOwn(CHAPTER_RIFT_ENEMIES, id) || state.world.zone !== 'mistlands'
      || !state.world.visited.includes('mistlands') || state.quests.beacons !== 'active'
      || state.quests.marks !== 'done' || state.chapter.closedRifts.includes(id)
      || !CHAPTER_MARK_IDS.every(mark => state.chapter.marks.includes(mark))) return false;
    this.active = id; this.defeated.clear(); return true;
  }

  defeatedEnemy(id: string): boolean {
    if (!this.active || !CHAPTER_RIFT_ENEMIES[this.active].includes(id) || this.defeated.has(id)) return false;
    this.defeated.add(id); return true;
  }

  canClose(id: ChapterRiftId): boolean {
    return this.active === id && CHAPTER_RIFT_ENEMIES[id].every(enemyId => this.defeated.has(enemyId));
  }

  reset(): void { this.active = null; this.defeated.clear(); }
}

/** Dasher movement and warning share this exact wall-clipped segment. */
export function chapterDashStep(from: Point, direction: Point, distance: number,
  obstacles: readonly RectDefinition[], footOffset: number, clearance = 7): { end: Point; distance: number; blocked: boolean } {
  const length = Math.hypot(direction.x, direction.y);
  const dx = length ? direction.x / length : 0, dy = length ? direction.y / length : 1;
  const to = { x: from.x + dx * distance, y: from.y + dy * distance };
  const wall = firstWallFraction({ x: from.x, y: from.y + footOffset },
    { x: to.x, y: to.y + footOffset }, obstacles, clearance);
  // Stay just outside contact so a following step cannot start inside a wall.
  const travelled = wall === null ? distance : Math.max(0, distance * wall - .05);
  return { end: { x: from.x + dx * travelled, y: from.y + dy * travelled },
    distance: travelled, blocked: wall !== null };
}
