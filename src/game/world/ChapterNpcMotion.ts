import type { RasterArtSheet } from './ArtManifest';
import { ACTOR_VISUAL_TIMING } from './ActorAnimationArt';

/** Local cut-out rig of An Nhien's own still, enabled by the user's 25/10 choice.
 * These are derived poses, not AI video or separately drawn character frames.
 * The rest PNG and every frame retain the same 24x32 canvas and ground root. */
export const RESEARCHER_MOTION_KEYS = [
  ...Array.from({ length: 4 }, (_, frame) => `npc-researcher-idle${frame + 1}`),
  ...Array.from({ length: 3 }, (_, frame) => `npc-researcher-gesture${frame + 1}`),
] as const;

export const RESEARCHER_MOTION_TIMING = {
  idleFrameMs: 400,
  gestureDurationMs: ACTOR_VISUAL_TIMING.gesture * 1000,
  gestureStartMs: 4000,
  periodMs: 8000,
} as const;

export const CHAPTER_NPC_MOTION_SHEETS: readonly RasterArtSheet[] = [{
  id: 'chapter-researcher-motion-rig-v1',
  path: 'assets/chapter/v03/motion/researcher-rig-v1.png',
  columns: 4, rows: 2,
  frames: [
    ...Array.from({ length: 4 }, (_, stateFrame) => ({
      key: RESEARCHER_MOTION_KEYS[stateFrame], column: stateFrame, row: 0,
      width: 24, height: 32, state: 'idle' as const, direction: 'down' as const,
      stateFrame, nativeFrame: true, paletteSnap: false,
    })),
    ...Array.from({ length: 3 }, (_, stateFrame) => ({
      key: RESEARCHER_MOTION_KEYS[stateFrame + 4], column: stateFrame, row: 1,
      width: 24, height: 32, state: 'gesture' as const, direction: 'down' as const,
      stateFrame, nativeFrame: true, paletteSnap: false,
    })),
  ],
}];

export interface ResearcherMotionState {
  moving?: boolean;
  attacking?: boolean;
  hurtRemaining?: number;
  deathElapsed?: number | null;
}

/** Read the paused simulation clock only: idle loops every 1.6s; a 480ms
 * acknowledgement starts at 4s of each 8s period. No timer, event or game state
 * is created. The original still aliases idle frame 0, whose pixels match it.
 * A partial motion pack or unsupported action leaves the existing complete-
 * family still selector in charge, never borrowing another actor's poses. */
export function chapterResearcherMotionKey(
  baseKey: string,
  elapsedSeconds: number,
  state: Readonly<ResearcherMotionState>,
  hasTexture: (key: string) => boolean,
): string | null {
  if (baseKey !== 'npc-researcher' || state.moving || state.attacking
    || (state.hurtRemaining ?? 0) > 0
    || state.deathElapsed !== undefined && state.deathElapsed !== null) return null;
  if (!hasTexture('npc-researcher') || !hasTexture('chapter-researcher-portrait')
    || !RESEARCHER_MOTION_KEYS.every(hasTexture)) return null;

  const seconds = Number.isFinite(elapsedSeconds) ? Math.max(0, elapsedSeconds) : 0;
  // Convert normal game clocks before taking the remainder: e.g. 9.2s is
  // exactly 9200ms, avoiding a false previous frame from (9.2 % 8) * 1000.
  // Huge finite clocks use a reduced fallback so conversion cannot overflow.
  const milliseconds = seconds * 1000;
  const phaseMs = Number.isFinite(milliseconds) ? milliseconds % RESEARCHER_MOTION_TIMING.periodMs
    : (seconds % (RESEARCHER_MOTION_TIMING.periodMs / 1000)) * 1000;
  const gestureMs = phaseMs - RESEARCHER_MOTION_TIMING.gestureStartMs;
  if (gestureMs >= 0 && gestureMs < RESEARCHER_MOTION_TIMING.gestureDurationMs) {
    const frame = Math.min(2, Math.floor(gestureMs / (RESEARCHER_MOTION_TIMING.gestureDurationMs / 3)));
    return RESEARCHER_MOTION_KEYS[frame + 4];
  }
  const frame = Math.floor(phaseMs / RESEARCHER_MOTION_TIMING.idleFrameMs) % 4;
  return frame === 0 ? 'npc-researcher' : RESEARCHER_MOTION_KEYS[frame];
}
