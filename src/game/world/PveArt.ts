import type Phaser from 'phaser';
import type { EnemyDefinition } from '../model/types';
import type { RasterArtSheet } from './ArtManifest';

/** Existing Forge exports, unchanged: one authored right facing per creature.
 * Each atlas has 18 timed keys plus an idle alias; source rectangles deliberately
 * reuse the same stored poses. Motion is cut-out rigging, not generated video. */
const ACTIONS = ['idle', 'walk', 'attack', 'hurt', 'death'] as const;
const CLIPS = {
  wolf: {
    idle: [[3, 3], [39, 3], [3, 3], [39, 3]],
    walk: [[3, 3], [75, 3], [3, 3], [111, 3]],
    attack: [[3, 3], [3, 35], [39, 35], [3, 3]],
    hurt: [[75, 35], [3, 3]],
    death: [[111, 35], [3, 67], [39, 67], [75, 67]],
  },
  boss: {
    idle: [[3, 3], [71, 3], [3, 3], [71, 3]],
    walk: [[3, 3], [139, 3], [3, 3], [207, 3]],
    attack: [[3, 3], [3, 79], [3, 3], [3, 3]],
    hurt: [[71, 79], [3, 3]],
    death: [[139, 79], [207, 79], [3, 155], [71, 155]],
  },
} as const;

export const PVE_ACTORS = [
  { key: 'mutant-wolf', source: 'wolf-corrupted', width: 32, height: 28,
    anchorX: 16, groundY: 27, sheetWidth: 146, sheetHeight: 98, clip: 'wolf', fallback: 'wolf' },
  { key: 'eclipse-warden', source: 'boss-branch-phase1', width: 64, height: 72,
    anchorX: 32, groundY: 71, sheetWidth: 274, sheetHeight: 230, clip: 'boss', fallback: 'boss' },
  { key: 'eclipse-warden-phase2', source: 'boss-branch-phase2', width: 64, height: 72,
    anchorX: 32, groundY: 71, sheetWidth: 274, sheetHeight: 230, clip: 'boss', fallback: 'boss-phase2' },
] as const;

export const PVE_LANDMARKS = [
  { key: 'pve-gateway', source: 'branch-gateway', width: 64, height: 80, fallback: 'dungeon-portal' },
  { key: 'pve-altar', source: 'moon-altar', width: 64, height: 48, fallback: 'seal' },
  { key: 'pve-pillar', source: 'rune-pillar', width: 32, height: 48, fallback: 'pillar' },
] as const;

export const PVE_ART_SHEETS: readonly RasterArtSheet[] = [
  ...PVE_ACTORS.map(actor => {
    const frame = (key: string, x: number, y: number, state: typeof ACTIONS[number], stateFrame: number) => ({
      key, column: 0, row: 0, width: actor.width, height: actor.height, state,
      direction: 'right' as const, stateFrame, nativeFrame: true, paletteSnap: false,
      sourceRect: { x: x / actor.sheetWidth, y: y / actor.sheetHeight,
        width: actor.width / actor.sheetWidth, height: actor.height / actor.sheetHeight },
    });
    return {
      id: `${actor.key}-forge-v02`,
      path: `assets/future/pve_v02/actors/${actor.source}/engine/aseprite/engine.png`,
      columns: 1, rows: 1,
      animation: { walkFps: 8, attackHitFrame: 2, damageTiming: 'scene-logic' as const },
      frames: [frame(actor.key, 3, 3, 'idle', 0), ...ACTIONS.flatMap(state =>
        CLIPS[actor.clip][state].map(([x, y], index) => frame(`${actor.key}-${state}${index + 1}`, x, y, state, index)))],
    };
  }),
  ...PVE_LANDMARKS.map(landmark => ({
    id: `${landmark.key}-forge-v02`, path: `assets/future/pve_v02/native/${landmark.source}.png`,
    columns: 1, rows: 1,
    frames: [{ key: landmark.key, column: 0, row: 0, width: landmark.width, height: landmark.height,
      state: 'static' as const, stateFrame: 0, nativeFrame: true, paletteSnap: false }],
  })),
];

/** A variant changes appearance; the scene still owns all damage and timing. */
export function pveEnemyArtKey(definition: Pick<EnemyDefinition, 'kind' | 'variant'>, phase: 1 | 2 = 1): string {
  return definition.variant === 'mutant' ? 'mutant-wolf' : definition.variant === 'eclipse'
    ? phase === 2 ? 'eclipse-warden-phase2' : 'eclipse-warden' : definition.kind === 'boss' && phase === 2
      ? 'boss-phase2' : definition.kind;
}

/** Missing sources retain accepted pixels at their original scale. Padding the
 * old Boss to64×72 keeps the new encounter's body and feet offsets invariant. */
export function ensurePveFallbacks(scene: Phaser.Scene): void {
  for (const asset of [...PVE_ACTORS, ...PVE_LANDMARKS]) {
    if (scene.textures.exists(asset.key)) continue;
    const source = scene.textures.getFrame(asset.fallback);
    if (!source || !scene.textures.exists(asset.fallback)) continue;
    const texture = scene.textures.createCanvas(asset.key, asset.width, asset.height);
    if (!texture) continue;
    const context = texture.getContext();
    context.imageSmoothingEnabled = false;
    context.drawImage(source.source.image as CanvasImageSource,
      source.cutX, source.cutY, source.cutWidth, source.cutHeight,
      Math.round((asset.width - source.cutWidth) / 2), asset.height - source.cutHeight,
      source.cutWidth, source.cutHeight);
    texture.refresh(); texture.setFilter(0);
  }
}
