import type { RasterArtFrame, RasterArtSheet } from './ArtManifest';

/** Integrated local integer cutout rig from selected AI-assisted stills.
 * 56 outputs reuse 48 unique pixel poses across seven source masters; not AI video.
 * The down-facing Guard and old world families remain available for fallback.
 * Runtime verification and user aesthetic approval are tracked separately. */
const GUARD_ACTIONS = ['idle', 'walk', 'attack', 'hurt', 'death'] as const;
const guardFrames = (action: typeof GUARD_ACTIONS[number]): number => action === 'hurt' ? 2 : 4;
const GUARD_FAMILIES = ['up', 'right'] as const;
export type GuardFacing = 'down' | 'up' | 'left' | 'right';
export const GUARD_DIRECTIONAL_KEYS: readonly string[] = GUARD_FAMILIES.flatMap(direction =>
  GUARD_ACTIONS.flatMap(action => Array.from({ length: guardFrames(action) }, (_, frame) =>
    `companion-${direction}-${action}${frame + 1}`)));

const IDLE_SPECS = [
  ['slime', 28, 24], ['wolf', 32, 28], ['wraith', 28, 36],
  ['boss', 48, 56], ['boss-phase2', 48, 56],
] as const;
const idleKeys = new Map<string, readonly string[]>(IDLE_SPECS.map(([base]) =>
  [base, Array.from({ length: 4 }, (_, frame) => `${base}-idle${frame + 1}`)]));
const oldBossIdleKeys = [...idleKeys.get('boss')!, ...idleKeys.get('boss-phase2')!];

export const MOTION_FINISH_SHEETS: readonly RasterArtSheet[] = [
  ...GUARD_FAMILIES.map(direction => ({
    id: `companion-${direction}-local-v1`,
    path: `assets/atlases/companion_${direction}_local_v1.png`, columns: 4, rows: 5,
    animation: { walkFps: 8, attackHitFrame: 2, damageTiming: 'scene-logic' as const },
    frames: GUARD_ACTIONS.flatMap((state, row) =>
      Array.from({ length: guardFrames(state) }, (_, stateFrame): RasterArtFrame => ({
        key: `companion-${direction}-${state}${stateFrame + 1}`, column: stateFrame, row,
        width: 32, height: 42, state, direction, stateFrame, nativeFrame: true, paletteSnap: false,
      }))),
  })),
  ...IDLE_SPECS.map(([base, width, height]) => ({
    id: `${base}-idle-local-v1`, path: `assets/atlases/${base.replaceAll('-', '_')}_idle_local_v1.png`,
    columns: 4, rows: 1,
    frames: Array.from({ length: 4 }, (_, stateFrame): RasterArtFrame => ({
      key: `${base}-idle${stateFrame + 1}`, column: stateFrame, row: 0, width, height,
      state: 'idle', direction: 'right', stateFrame, nativeFrame: true, paletteSnap: false,
    })),
  })),
];

/** Direction follows real velocity or the real strike target, and remains on
 * the sprite's last facing while held/hurt/down. No saved gameplay state. */
export function guardFacing(dx: number, dy: number, previous: GuardFacing): GuardFacing {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || Math.hypot(dx, dy) <= .001) return previous;
  return Math.abs(dx) > Math.abs(dy) ? dx < 0 ? 'left' : 'right' : dy < 0 ? 'up' : 'down';
}

/** All-or-nothing: a missing frame in either new direction retains the accepted
 * down-facing/mirrored family through every state, including hurt/death.
 * The fixed key list avoids allocating a family every frame. No permanent
 * availability cache: tests and fallback paths may remove/reinstall textures. */
export function guardDirectionalAvailable(hasTexture: (key: string) => boolean): boolean {
  return GUARD_DIRECTIONAL_KEYS.every(hasTexture);
}

/** Reuse the exact existing companionFrameKey timing and boundaries. The
 * controller still resolves its one real hit at220ms of the400ms attack. */
export function directionalGuardFrame(legacyKey: string, facing: GuardFacing): string {
  if (facing === 'down') return legacyKey;
  const direction = facing === 'left' ? 'right' : facing;
  return `companion-${direction}-${legacyKey.slice('companion-'.length)}`;
}

/** Only ordinary enemies and the two old Boss phases get this idle extension.
 * Existing walk/attack/hurt/death routing and V02/V03 identities keep ownership.
 * Both old Boss idle phases are required to prevent a partial phase family. */
export function ordinaryIdleFrameKey(base: string, elapsedSeconds: number,
  hasTexture: (key: string) => boolean): string | null {
  const keys = idleKeys.get(base);
  if (!keys || !hasTexture(base)) return null;
  const required = base === 'boss' || base === 'boss-phase2' ? oldBossIdleKeys : keys;
  if (!required.every(hasTexture)) return null;
  const seconds = Number.isFinite(elapsedSeconds) ? Math.max(0, elapsedSeconds) : 0;
  return keys[Math.floor(seconds * 5) % keys.length];
}
