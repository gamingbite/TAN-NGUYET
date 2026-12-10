import type { RasterArtFrame, RasterArtSheet } from './ArtManifest';
import { ACTOR_VISUAL_TIMING } from './ActorAnimationArt';

/** Cut-out poses made from each chapter actor's own native pixels. This is
 * local code-rig animation, not AI video or independently drawn new frames.
 * The scene still owns movement, tells, impacts, death and rewards. */
export const CHAPTER_ENEMY_ACTIONS = ['idle', 'walk', 'attack', 'hurt', 'death'] as const;
export const CHAPTER_BOSS_ACTIONS = ['idle', 'walk', 'shock', 'dash', 'fan', 'transition', 'hurt', 'death'] as const;
type MotionAction = typeof CHAPTER_ENEMY_ACTIONS[number] | typeof CHAPTER_BOSS_ACTIONS[number];
export type ChapterBossVisualMove = 'shock' | 'dash' | 'fan';
export interface ChapterEnemyMotionState {
  moving?: boolean;
  attacking?: boolean;
  phase?: 1 | 2;
  attackProgress?: number;
  attackMove?: ChapterBossVisualMove;
  transitionProgress?: number;
  hurtRemaining?: number;
  deathElapsed?: number | null;
}

const frameCount = (action: MotionAction) => action === 'hurt' ? 2 : 4;
export const CHAPTER_ENEMY_MOTION_SPECS = [
  { base: 'chapter-dasher', width: 32, height: 28, actions: CHAPTER_ENEMY_ACTIONS },
  { base: 'chapter-caster', width: 28, height: 36, actions: CHAPTER_ENEMY_ACTIONS },
  { base: 'chapter-weaver', width: 48, height: 56, actions: CHAPTER_BOSS_ACTIONS },
  { base: 'chapter-weaver-phase2', width: 48, height: 56, actions: CHAPTER_BOSS_ACTIONS },
] as const;

export const CHAPTER_ENEMY_MOTION_SHEETS: readonly RasterArtSheet[] = CHAPTER_ENEMY_MOTION_SPECS.map(spec => ({
  id: `${spec.base}-local-rig-v1`,
  path: `assets/chapter/v03/motion/${spec.base}-rig-v1.png`,
  columns: 4, rows: spec.actions.length,
  animation: { walkFps: 8, attackHitFrame: 2, damageTiming: 'scene-logic' },
  frames: spec.actions.flatMap((action, row) => Array.from({ length: frameCount(action) }, (_, stateFrame): RasterArtFrame => ({
    key: `${spec.base}-${action}${stateFrame + 1}`, column: stateFrame, row,
    width: spec.width, height: spec.height,
    state: action === 'shock' || action === 'dash' || action === 'fan' ? 'attack'
      : action === 'transition' ? 'gesture' : action,
    direction: 'right', stateFrame, nativeFrame: true, paletteSnap: false,
  }))),
}));

const keysByBase = new Map(CHAPTER_ENEMY_MOTION_SPECS.map(spec => [spec.base as string,
  spec.actions.flatMap(action => Array.from({ length: frameCount(action) }, (_, index) => `${spec.base}-${action}${index + 1}`))]));
const bossBases = ['chapter-weaver', 'chapter-weaver-phase2'] as const;
const bossMotionKeys = bossBases.flatMap(base => keysByBase.get(base)!);

export function isChapterEnemyMotionBase(base: string): boolean { return keysByBase.has(base); }

/** Missing either Boss master or any frame disables the entire two-phase rig.
 * A partial enemy atlas likewise retains its dedicated still family. */
export function chapterEnemyMotionAvailable(base: string, hasTexture: (key: string) => boolean): boolean {
  const keys = keysByBase.get(base);
  if (!keys) return false;
  if (base === 'chapter-weaver' || base === 'chapter-weaver-phase2')
    return bossBases.every(hasTexture) && bossMotionKeys.every(hasTexture);
  return hasTexture(base) && keys.every(hasTexture);
}

const progress = (value: number | undefined, fallback = 0): number =>
  Number.isFinite(value) ? Math.max(0, Math.min(1, value!)) : fallback;
const oneShot = (action: MotionAction, value: number): string =>
  `${action}${Math.min(frameCount(action) - 1, Math.floor(progress(value) * frameCount(action))) + 1}`;
function loopFrame(seconds: number, stepMs: number): number {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const milliseconds = safe * 1000, period = stepMs * 4;
  const phase = Number.isFinite(milliseconds) ? milliseconds % period : (safe % (period / 1000)) * 1000;
  return Math.floor(phase / stepMs);
}

/** Read-only selection from the paused simulation clock and existing action
 * progress. No timer, state write, impact callback or new gameplay duration. */
export function chapterEnemyMotionKey(base: string, elapsedSeconds: number,
  state: Readonly<ChapterEnemyMotionState>, hasTexture: (key: string) => boolean): string | null {
  if (!chapterEnemyMotionAvailable(base, hasTexture)) return null;
  const boss = base === 'chapter-weaver' || base === 'chapter-weaver-phase2';
  const phase = state.phase ?? (base === 'chapter-weaver-phase2' ? 2 : 1);
  const activeBase = boss ? phase === 2 ? 'chapter-weaver-phase2' : 'chapter-weaver' : base;
  let pose: string;
  if (state.deathElapsed !== undefined && state.deathElapsed !== null) {
    pose = oneShot('death', state.deathElapsed / ACTOR_VISUAL_TIMING.death);
  } else if (boss && state.transitionProgress !== undefined) {
    pose = oneShot('transition', state.transitionProgress);
  } else if ((state.hurtRemaining ?? 0) > 0) {
    pose = oneShot('hurt', 1 - state.hurtRemaining! / ACTOR_VISUAL_TIMING.hurt);
  } else if (state.attacking) {
    pose = oneShot(boss ? state.attackMove ?? 'shock' : 'attack', progress(state.attackProgress, .5));
  } else if (state.moving) {
    pose = `walk${loopFrame(elapsedSeconds, 125) + 1}`;
  } else {
    const frame = loopFrame(elapsedSeconds, 200);
    // Frame zero is pixel-exact to the original native PNG. Its existing key
    // remains an explicit neutral alias; exported idle1 is the same pose.
    if (frame === 0) return activeBase;
    pose = `idle${frame + 1}`;
  }
  return `${activeBase}-${pose}`;
}
