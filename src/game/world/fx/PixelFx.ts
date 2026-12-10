import Phaser from 'phaser';
import { clearFrame, composite, createFrame, createFx, Painter, type PixelFrame, type PixelFxInstance, type PixelFxModule } from 'pixelfx';

/** pixelfx 0.3.1 draws a line with an open Bresenham loop that stops only when
 * it lands exactly on the end cell. A non-finite end point never does, so the
 * loop never ends and the whole game freezes. shadow-tendrils produces NaN for
 * some seeds (a tentacle tip that is the first point above its pool has a NaN
 * width), and the Bosses play it on every shock and dash (seed 1504 of the
 * library reproduces it). Such a line has nothing to draw, so it is skipped;
 * every finite line is drawn exactly as before. */
const LINE_GUARD = Symbol.for('tan-nguyet.pixelfx.line-guard');
type GuardedLine = Painter['line'] & { [LINE_GUARD]?: true };
if (!(Painter.prototype.line as GuardedLine)[LINE_GUARD]) {
  const drawLine = Painter.prototype.line;
  const guarded: GuardedLine = function (this: Painter, x0, y0, x1, y1, color, alpha) {
    // A line longer than any effect frame is just as wrong and nearly as slow.
    if (!Number.isFinite(x0) || !Number.isFinite(y0) || !Number.isFinite(x1) || !Number.isFinite(y1)
      || Math.abs(x1 - x0) + Math.abs(y1 - y0) > 4096) return;
    drawLine.call(this, x0, y0, x1, y1, color, alpha);
  };
  guarded[LINE_GUARD] = true;
  Painter.prototype.line = guarded;
}
import * as hitSpark from 'pixelfx/fx/impacts/hit-spark';
import * as critHit from 'pixelfx/fx/impacts/crit-hit';
import * as bluntHit from 'pixelfx/fx/impacts/blunt-hit';
import * as groundSlam from 'pixelfx/fx/impacts/ground-slam';
import * as heavyLanding from 'pixelfx/fx/impacts/heavy-landing';
import * as swordSlash from 'pixelfx/fx/melee/sword-slash';
import * as doubleSlash from 'pixelfx/fx/melee/double-slash';
import * as thrust from 'pixelfx/fx/melee/thrust';
import * as spinSlash from 'pixelfx/fx/melee/spin-slash';
import * as manaBurst from 'pixelfx/fx/arcane/mana-burst';
import * as magicCircleCast from 'pixelfx/fx/arcane/magic-circle-cast';
import * as runeCircle from 'pixelfx/fx/arcane/rune-circle';
import * as smite from 'pixelfx/fx/holy/smite';
import * as healAoe from 'pixelfx/fx/holy/heal-aoe';
import * as holyHeal from 'pixelfx/fx/holy/heal';
import * as halo from 'pixelfx/fx/holy/halo';
import * as featherBurst from 'pixelfx/fx/holy/feather-burst';
import * as zapHit from 'pixelfx/fx/lightning/zap-hit';
import * as poof from 'pixelfx/fx/spawn/poof';
import * as darkExplosion from 'pixelfx/fx/shadow/dark-explosion';
import * as levelUp from 'pixelfx/fx/ui/level-up';
import * as chargeUp from 'pixelfx/fx/lightning/charge-up';
import * as acidSplash from 'pixelfx/fx/nature/acid-splash';
import * as eclipse from 'pixelfx/fx/shadow/eclipse';
import * as shadowTendrils from 'pixelfx/fx/shadow/shadow-tendrils';
import * as butterfly from 'pixelfx/fx/critters/butterfly';
import * as bird from 'pixelfx/fx/critters/bird';
import * as bat from 'pixelfx/fx/critters/bat';
import * as wisp from 'pixelfx/fx/critters/wisp';
import * as frog from 'pixelfx/fx/critters/frog';
import * as ripples from 'pixelfx/fx/water/ripples';
import * as drip from 'pixelfx/fx/water/drip';
import * as spiritFlame from 'pixelfx/fx/fire/spirit-flame';

/** pixelfx effects (github:patch-gg/pixelfx, MIT) the game can play by name. */
export const PIXEL_FX = {
  // Combat
  hit: hitSpark, crit: critHit, hurt: bluntHit, slam: groundSlam, dust: heavyLanding,
  slash: swordSlash, crossSlash: doubleSlash, thrust, spin: spinSlash,
  arcane: manaBurst, arcaneCircle: magicCircleCast, runeCircle, zap: zapHit,
  smite, heal: healAoe, healBody: holyHeal, halo, feathers: featherBurst,
  poof, bossDeath: darkExplosion, levelUp,
  // Monster and Boss skills
  chargeUp, acidSplash, eclipse, shadowTendrils,
  // Ambient life
  butterfly, bird, bat, wisp, frog, ripples, drip, spiritFlame,
} satisfies Record<string, PixelFxModule>;
export type PixelFxName = keyof typeof PIXEL_FX;

/** Something an effect can ride on: a sprite, or any object with a position and an active flag. */
export interface PixelFxAnchor { x: number; y: number; active: boolean; depth?: number }

export interface PixelFxOptions {
  /** Mirror horizontally (directional effects face right by default). */
  flip?: boolean;
  /** Rotation in radians around the effect's origin, applied after the mirror. */
  angle?: number;
  /** Uniform display scale (1 = one effect pixel per world unit). */
  scale?: number;
  depth?: number;
  alpha?: number;
  /** Dark-to-bright ramp of hex colours, recolours the effect. */
  palette?: string[];
  seed?: number;
  /** Playback rate (1 = authored speed); lets a long wind-up effect fit a short telegraph. */
  speed?: number;
  /** Ride on a moving object at an offset; the effect fades out when the object goes away. */
  follow?: { target: PixelFxAnchor; dx?: number; dy?: number; depthOffset?: number };
  /** Any other effect-specific option. */
  extra?: Record<string, unknown>;
}

/** A playing effect. hold() freezes it for a moment (hit-stop); stop() lets a loop fade out. */
export interface PixelFxHandle {
  hold(seconds: number): void;
  stop(): void;
  setPosition(x: number, y: number): void;
  readonly alive: boolean;
}

interface Slot { key: string; w: number; h: number; texture: Phaser.Textures.CanvasTexture; frame: PixelFrame; image: ImageData; busy: boolean }
interface Live extends PixelFxHandle {
  fx: PixelFxInstance; slot: Slot; sprite: Phaser.GameObjects.Image; acc: number; held: number; speed: number;
  loop: boolean; follow?: PixelFxOptions['follow']; finished: boolean;
}

const STEP = 1 / 30; // pixelfx effects are authored at 30 fps
const QUANT = 16; // frame sizes round up to this so rotated effects still share pooled textures
const CULL_MARGIN = 48;
let nextId = 0;

/** Moonlit steel: the swordsman's blade colour across the whole combo. */
const MOON_BLADE = ['#141a3a', '#24346e', '#3c5fae', '#79a6e0', '#c4d8f4', '#eef4ff', '#ffffff'];
const MOON_SPARKS = ['#ffffff', '#eef4ff', '#c4d8f4', '#79a6e0'];
const MOON_FINISH = ['#1c1530', '#3d3270', '#6d6bb8', '#b9b3e8', '#f3e6b6', '#fff8dc', '#ffffff'];

/** One colour ramp (plus a spark ramp) per fighting style, used by casts, impacts and stances. */
export const FX_PALETTES = {
  blade: { palette: MOON_BLADE, sparks: MOON_SPARKS },
  arcane: { palette: ['#170d2e', '#352066', '#5f3fa8', '#a78dce', '#d9c8ff', '#f4eeff', '#ffffff'],
    sparks: ['#ffffff', '#f4eeff', '#d9c8ff', '#a78dce'] },
  holy: { palette: ['#2a1d0e', '#6b4a1e', '#b8863a', '#d6ac59', '#f3e2a6', '#fff8dc', '#ffffff'],
    sparks: ['#ffffff', '#fff8dc', '#f3e2a6', '#d6ac59'] },
  arrow: { palette: ['#16200f', '#33502a', '#5f8a3e', '#a8c86e', '#e6f0b8', '#fbfde8', '#ffffff'],
    sparks: ['#ffffff', '#fbfde8', '#e6f0b8', '#a8c86e'] },
  guard: { palette: ['#22160c', '#4f3420', '#8a5f34', '#c49556', '#e9cf95', '#fff3d6', '#ffffff'],
    sparks: ['#ffffff', '#fff3d6', '#e9cf95', '#c49556'] },
} as const;
export type FxStyle = keyof typeof FX_PALETTES;

/** Colours of a style as plain options for an effect. */
export function styleOptions(style: FxStyle, more: Record<string, unknown> = {}): Record<string, unknown> {
  const { palette, sparks } = FX_PALETTES[style];
  return { palette: [...palette], sparks: [...sparks], ...more };
}

export interface MeleeSwing {
  name: PixelFxName; flip: boolean; angle: number; extra: Record<string, unknown>;
  /** Hit-stop on contact, seconds. */ stop: number;
  /** Camera shake on contact. */ shake: { duration: number; intensity: number };
}

/** Mirror + rotation that points a right-facing directional effect along (dx, dy) without turning it upside down. */
export function aimAlong(dx: number, dy: number): { flip: boolean; angle: number } {
  const flip = dx < 0;
  return { flip, angle: flip ? Math.atan2(-dy, -dx) : Math.atan2(dy, dx) }; // angle within [-π/2, π/2]
}

/**
 * The swordsman's three-step combo, aimed along (dx, dy): a moonlit crescent, a crossing X, then a piercing
 * finisher. Crescents keep within ~55° of horizontal so they still read as swings; the thrust aims freely.
 */
export function meleeSwing(dx: number, dy: number, step: number): MeleeSwing {
  const { flip, angle: aim } = aimAlong(dx, dy);
  const s = ((step % 3) + 3) % 3;
  if (s === 2) return { name: 'thrust', flip, angle: aim, stop: .09, shake: { duration: 120, intensity: .004 },
    extra: { palette: MOON_FINISH, sparks: MOON_SPARKS, reach: 52 } };
  const angle = Phaser.Math.Clamp(aim, -.95, .95);
  return s === 0
    ? { name: 'slash', flip, angle, stop: .05, shake: { duration: 60, intensity: .0018 },
      extra: { palette: MOON_BLADE, sparks: MOON_SPARKS, radius: 48 } }
    : { name: 'crossSlash', flip, angle, stop: .06, shake: { duration: 80, intensity: .0025 },
      extra: { palette: MOON_BLADE, sparks: MOON_SPARKS } };
}

/** What lands on an enemy when a given style hits it. */
export function impactFx(style: FxStyle, boss: boolean): { name: PixelFxName; scale: number; extra: Record<string, unknown> } {
  switch (style) {
    case 'arcane': return { name: 'zap', scale: boss ? .5 : .38, extra: styleOptions('arcane') };
    case 'holy': return { name: boss ? 'crit' : 'hit', scale: boss ? .8 : .7, extra: styleOptions('holy') };
    case 'arrow': return { name: boss ? 'crit' : 'hit', scale: boss ? .75 : .6, extra: styleOptions('arrow') };
    case 'guard': return { name: 'hurt', scale: boss ? .6 : .5, extra: styleOptions('guard') };
    default: return { name: boss ? 'crit' : 'hit', scale: boss ? .8 : .7, extra: {} };
  }
}

/**
 * Plays pixelfx effects in a Phaser scene: each effect simulates in its own small pixel frame, which is
 * composited into a pooled CanvasTexture at 30 fps and shown as an Image anchored at the effect's origin.
 * Effects outside the camera keep simulating but skip the costly redraw.
 */
export class PixelFxLayer {
  private readonly slots: Slot[] = [];
  private readonly live: Live[] = [];
  private destroyed = false;

  constructor(private readonly scene: Phaser.Scene, private readonly enabled = true, private readonly maxLive = 10,
    private readonly prefix = 'pixelfx') {}

  get count(): number { return this.live.length; }

  play(name: PixelFxName, x: number, y: number, options: PixelFxOptions = {}): PixelFxHandle | null {
    if (!this.enabled || this.destroyed) return null;
    if (this.live.length >= this.maxLive) this.finish(this.live.find(entry => !entry.loop) ?? this.live[0]);
    const mod = PIXEL_FX[name] as PixelFxModule;
    const [w, h] = mod.meta?.size ?? [96, 96];
    const [ox, oy] = mod.meta?.origin ?? [w / 2, h / 2];
    const flip = Boolean(options.flip), angle = options.angle ?? 0;
    // Bounds of the authored canvas once mirrored and rotated about its origin.
    const cos = Math.cos(angle), sin = Math.sin(angle), f = flip ? -1 : 1;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [cx, cy] of [[-ox, -oy], [w - ox, -oy], [-ox, h - oy], [w - ox, h - oy]]) {
      const rx = cx * f * cos - cy * sin, ry = cx * f * sin + cy * cos;
      minX = Math.min(minX, rx); maxX = Math.max(maxX, rx); minY = Math.min(minY, ry); maxY = Math.max(maxY, ry);
    }
    const fw = Math.ceil((maxX - minX + 2) / QUANT) * QUANT, fh = Math.ceil((maxY - minY + 2) / QUANT) * QUANT;
    const px = Math.round(-minX + (fw - (maxX - minX)) / 2), py = Math.round(-minY + (fh - (maxY - minY)) / 2);
    const slot = this.acquire(fw, fh);
    if (!slot) return null;
    const fx = createFx(mod, { ...options.extra, x: px, y: py, flip, angle,
      ...(options.palette ? { palette: options.palette } : {}),
      seed: options.seed ?? Math.floor(Math.random() * 1e6) });
    const sprite = this.scene.add.image(x, y, slot.key)
      .setOrigin(px / fw, py / fh).setScale(options.scale ?? 1).setDepth(options.depth ?? 1600).setAlpha(options.alpha ?? 1);
    const entry: Live = {
      fx, slot, sprite, acc: 0, held: 0, speed: Math.max(.1, options.speed ?? 1), loop: Boolean(mod.meta?.loop), follow: options.follow, finished: false,
      hold(seconds: number) { entry.held = Math.max(entry.held, seconds); },
      stop() { entry.fx.stop(); },
      setPosition(nx: number, ny: number) { entry.sprite.setPosition(nx, ny); },
      get alive() { return !entry.finished; },
    };
    this.track(entry);
    if (this.visible(entry)) this.render(entry);
    this.live.push(entry);
    return entry;
  }

  update(dt: number): void {
    if (this.destroyed) return;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const entry = this.live[i];
      this.track(entry);
      if (entry.held > 0) { entry.held = Math.max(0, entry.held - dt); continue; }
      // A long frame (tab switch, stall) must not turn into thousands of 120 Hz sub-steps inside the effect.
      entry.fx.update(Math.min(dt, .1) * entry.speed);
      if (entry.fx.done()) { this.finish(entry); continue; }
      entry.acc += dt;
      if (entry.acc < STEP) continue;
      entry.acc %= STEP;
      if (this.visible(entry)) this.render(entry);
    }
  }

  /** Lets every looping effect fade out (one-shots finish on their own). */
  stopLoops(): void { for (const entry of this.live) if (entry.loop) entry.fx.stop(); }

  destroy(): void {
    if (this.destroyed) return;
    for (const entry of [...this.live]) this.finish(entry);
    for (const slot of this.slots) if (this.scene.textures.exists(slot.key)) this.scene.textures.remove(slot.key);
    this.slots.length = 0;
    this.destroyed = true;
  }

  private track(entry: Live): void {
    const follow = entry.follow;
    if (!follow) return;
    if (!follow.target.active) { entry.follow = undefined; entry.fx.stop(); return; }
    entry.sprite.setPosition(follow.target.x + (follow.dx ?? 0), follow.target.y + (follow.dy ?? 0));
    if (follow.depthOffset !== undefined) entry.sprite.setDepth((follow.target.depth ?? 0) + follow.depthOffset);
  }

  /** Whether the effect overlaps the camera view; hides it when it does not. */
  private visible(entry: Live): boolean {
    const view = this.scene.cameras.main?.worldView;
    if (!view || view.width <= 0) return true;
    const { sprite } = entry;
    const left = sprite.x - sprite.displayOriginX * sprite.scaleX, top = sprite.y - sprite.displayOriginY * sprite.scaleY;
    const visible = left + sprite.displayWidth >= view.x - CULL_MARGIN && left <= view.right + CULL_MARGIN
      && top + sprite.displayHeight >= view.y - CULL_MARGIN && top <= view.bottom + CULL_MARGIN;
    sprite.setVisible(visible);
    return visible;
  }

  private render(entry: Live): void {
    const { frame, image, texture } = entry.slot;
    clearFrame(frame);
    entry.fx.draw(frame);
    composite(frame, image.data, null);
    texture.context.putImageData(image, 0, 0);
    texture.refresh();
  }

  private finish(entry: Live | undefined): void {
    if (!entry || entry.finished) return;
    entry.finished = true;
    const index = this.live.indexOf(entry);
    if (index >= 0) this.live.splice(index, 1);
    entry.sprite.destroy();
    entry.slot.busy = false;
  }

  private acquire(w: number, h: number): Slot | null {
    const free = this.slots.find(slot => !slot.busy && slot.w === w && slot.h === h);
    if (free) { free.busy = true; return free; }
    const key = `${this.prefix}-${nextId++}`;
    const texture = this.scene.textures.createCanvas(key, w, h);
    if (!texture) return null;
    texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
    const slot: Slot = { key, w, h, texture, frame: createFrame(w, h), image: texture.context.createImageData(w, h), busy: true };
    this.slots.push(slot);
    return slot;
  }
}
