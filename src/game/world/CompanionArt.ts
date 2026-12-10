import type Phaser from 'phaser';
import type { RasterArtSheet } from './ArtManifest';
import { directionalGuardFrame, guardDirectionalAvailable, guardFacing, type GuardFacing } from './MotionFinishArt';

const facingBySprite = new WeakMap<Phaser.GameObjects.Sprite, GuardFacing>();

/** Lossless source rectangles from the existing Forge Aseprite export.
 * 18 frame keys share 10 stored poses; one authored down facing, cut-out rig.
 * No new image, independent directional drawing, or AI video is claimed. */
const SOURCE_SIZE = { width: 146, height: 140 } as const;
const CLIPS = {
  idle: [[3, 3, 200], [39, 3, 200], [3, 3, 200], [39, 3, 200]],
  walk: [[3, 3, 125], [75, 3, 125], [3, 3, 125], [111, 3, 125]],
  attack: [[3, 3, 110], [3, 49, 110], [3, 3, 90], [3, 3, 90]],
  hurt: [[39, 49, 110], [3, 3, 110]],
  death: [[75, 49, 100], [111, 49, 100], [3, 95, 100], [39, 95, 100]],
} as const;
export type CompanionVisualState = keyof typeof CLIPS;
export const COMPANION_PORTRAIT = 'assets/future/pve_v02/native/companion-portrait.png';
export const COMPANION_ART_SIZE = { width: 32, height: 42, anchorX: 16, groundY: 36 } as const;
export const COMPANION_ART_SHEETS: readonly RasterArtSheet[] = [{
  id: 'companion-forge-v02',
  path: 'assets/future/pve_v02/actors/companion/engine/aseprite/engine.png',
  columns: 1, rows: 1,
  animation: { walkFps: 8, attackHitFrame: 2, damageTiming: 'scene-logic' },
  frames: (Object.keys(CLIPS) as CompanionVisualState[]).flatMap(state =>
    CLIPS[state].map(([x, y], stateFrame) => ({
      key: `companion-${state}${stateFrame + 1}`, column: 0, row: 0,
      width: 32, height: 42, state, direction: 'down' as const, stateFrame,
      nativeFrame: true, paletteSnap: false,
      sourceRect: { x: x / SOURCE_SIZE.width, y: y / SOURCE_SIZE.height,
        width: 32 / SOURCE_SIZE.width, height: 42 / SOURCE_SIZE.height },
    }))),
}];

/** Seconds on the paused scene clock. One-shot clips clamp at the last frame. */
export function companionFrameKey(state: CompanionVisualState, elapsedSeconds: number): string {
  const clip = CLIPS[state];
  const duration = clip.reduce((sum, frame) => sum + frame[2], 0);
  const raw = Math.max(0, Number.isFinite(elapsedSeconds) ? elapsedSeconds * 1000 : 0);
  let elapsed = state === 'idle' || state === 'walk' ? raw % duration : Math.min(raw, duration - .001);
  let index = 0;
  while (index < clip.length - 1 && elapsed >= clip[index][2]) elapsed -= clip[index++][2];
  return `companion-${state}${index + 1}`;
}

/** Preserve an existing NPC raster/procedural fallback on a 32×42 canvas.
 * This is padding accepted pixels, not generating a substitute character. */
export function ensureCompanionFallback(scene: Phaser.Scene): string {
  const key = 'companion-fallback';
  if (scene.textures.exists(key)) return key;
  const existing = ['npc-trainer', 'npc-elder'].find(candidate => scene.textures.exists(candidate));
  if (!existing) return '__MISSING';
  const frame = scene.textures.getFrame(existing);
  const texture = scene.textures.createCanvas(key, 32, 42);
  if (!texture || !frame) return existing;
  const context = texture.getContext();
  context.imageSmoothingEnabled = false;
  context.drawImage(frame.source.image as CanvasImageSource, frame.cutX, frame.cutY, frame.cutWidth, frame.cutHeight,
    Math.round(16 - frame.cutWidth / 2), 36 - frame.cutHeight, frame.cutWidth, frame.cutHeight);
  texture.refresh();
  return key;
}

export function setCompanionVisual(sprite: Phaser.Physics.Arcade.Sprite, state: CompanionVisualState,
  elapsedSeconds: number, horizontalDirection = 0, verticalDirection = 0): void {
  const facing = guardFacing(horizontalDirection, verticalDirection, facingBySprite.get(sprite) ?? 'down');
  facingBySprite.set(sprite, facing);
  const legacy = companionFrameKey(state, elapsedSeconds);
  // Keep one complete identity when original down-facing art is unavailable.
  const legacyAvailable = COMPANION_ART_SHEETS[0].frames.every(frame => sprite.scene.textures.exists(frame.key));
  const directional = legacyAvailable && guardDirectionalAvailable(key => sprite.scene.textures.exists(key));
  const requested = directional ? directionalGuardFrame(legacy, facing) : legacy;
  const key = legacyAvailable && sprite.scene.textures.exists(requested) ? requested : ensureCompanionFallback(sprite.scene);
  if (sprite.texture.key !== key) sprite.setTexture(key);
  if (directional) sprite.setFlipX(facing === 'left');
  // Fallback retains the old single-facing horizontal reuse exactly.
  else if (Math.abs(horizontalDirection) > .001) sprite.setFlipX(horizontalDirection < 0);
}
