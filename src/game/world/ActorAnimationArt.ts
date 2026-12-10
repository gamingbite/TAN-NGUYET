import type { RasterArtSheet } from './ArtManifest';

/** Forge cut-out rig motion from the previously accepted native enemy/NPC art.
 * NPC attack/hurt/death remain asset-library clips; town NPCs are invulnerable.
 * All body canvases/anchors stay unchanged. Damage remains owned by DemoScene.
 * No AI video was generated: video media routing returned no-route. */
export const ACTOR_VISUAL_TIMING = { hurt: .22, death: .4, gesture: .48 } as const;
export const ACTOR_ANIMATION_SHEETS: readonly RasterArtSheet[] = [
  ['slime', 28, 24], ['wolf', 32, 28], ['wraith', 28, 36],
  ['boss', 48, 56], ['boss-phase2', 48, 56],
  ['npc-elder', 24, 32], ['npc-trainer', 24, 32], ['npc-forge', 24, 32],
  ['npc-alchemy', 24, 32], ['npc-merchant', 24, 32],
].map(([name, w, h]) => {
  const base = String(name), width = Number(w), height = Number(h);
  const actions = base.startsWith('npc-') ? ['attack', 'hurt', 'death', 'gesture'] as const : ['attack', 'hurt', 'death'] as const;
  return {
    id: `${base}-motion-forge-v3`, path: `assets/atlases/${base.replaceAll('-', '_')}_forge_v3.png`,
    columns: 4, rows: actions.length,
    animation: { walkFps: 8, attackHitFrame: 2, damageTiming: 'scene-logic' },
    frames: actions.flatMap((state, row) => Array.from({ length: state === 'hurt' ? 2 : state === 'gesture' ? 3 : 4 }, (_, stateFrame) => ({
      key: `${base}-${state}${stateFrame + 1}`, column: stateFrame, row, width, height,
      state, direction: base.startsWith('npc-') ? 'down' as const : 'right' as const, stateFrame,
      nativeFrame: true, paletteSnap: false,
    }))),
  };
});

/** Key selection uses an explicit elapsed one-shot progress. It never emits a
 * hit/loot event, and retrying an art update cannot repeat a gameplay action. */
export function actorActionPose(state: 'attack' | 'hurt' | 'death' | 'gesture', progress: number): string {
  const count = state === 'hurt' ? 2 : state === 'gesture' ? 3 : 4;
  const frame = Math.max(0, Math.min(count - 1, Math.floor(Math.max(0, progress) * count)));
  return `${state}${frame + 1}`;
}

export function actorGestureProgress(base: string, elapsedSeconds: number): number | null {
  const offset = ['npc-elder', 'npc-trainer', 'npc-forge', 'npc-alchemy', 'npc-merchant'].indexOf(base);
  if (offset < 0) return null;
  const phase = (Math.max(0, elapsedSeconds) + offset * 1.3) % 8;
  return phase < ACTOR_VISUAL_TIMING.gesture ? phase / ACTOR_VISUAL_TIMING.gesture : null;
}
