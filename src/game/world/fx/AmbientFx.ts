import Phaser from 'phaser';
import type { RectDefinition, ZoneDefinition } from '../../model/types';
import { MARSH_POOLS } from '../marsh';
import { PixelFxLayer, styleOptions, type FxStyle, type PixelFxAnchor, type PixelFxHandle, type PixelFxName } from './PixelFx';

/** When an ambient creature shows: by day, by night, or always. */
type Period = 'day' | 'night' | 'always';

interface Spot {
  name: PixelFxName; x: number; y: number; scale: number; period: Period;
  /** Sits on the ground (depth sorts with actors) or floats above them. */
  ground: boolean; depth?: number; alpha?: number; extra?: Record<string, unknown>;
  /** Figure-eight wander around the home point, world units and radians per second. */
  drift?: { rx: number; ry: number; speed: number };
}

interface Running { spot: Spot; handle: PixelFxHandle; phase: number; anchor: { x: number; y: number; active: boolean } }

const FLYING_DEPTH = 1540; // above actors, below combat effects (1600+)
const STEP_INTERVAL = .26;

/** Deterministic per-zone placement so a zone always feels the same. */
function seeded(zoneId: string): () => number {
  let state = [...zoneId].reduce((hash, char) => Math.imul(hash ^ char.charCodeAt(0), 16777619), 2166136261) >>> 0;
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
}

function inside(rect: RectDefinition, x: number, y: number, pad = 0): boolean {
  return x >= rect.x - pad && x <= rect.x + rect.width + pad && y >= rect.y - pad && y <= rect.y + rect.height + pad;
}

/** Which creatures live in each zone. Purely decorative: no colliders, no gameplay state. */
export function planAmbient(zone: ZoneDefinition): Spot[] {
  const random = seeded(zone.id);
  const open = (pad: number): { x: number; y: number } => {
    for (let attempt = 0; attempt < 40; attempt++) {
      const x = 60 + random() * (zone.width - 120), y = 60 + random() * (zone.height - 120);
      if (!zone.obstacles.some(rect => inside(rect, x, y, pad))
        && !zone.objects.some(object => Math.hypot(object.x - x, object.y - y) < 40)) return { x, y };
    }
    return { x: zone.width / 2, y: zone.height / 2 };
  };
  const air = (name: PixelFxName, count: number, period: Period, scale: number, drift: Spot['drift'], extra?: Record<string, unknown>): Spot[] =>
    Array.from({ length: count }, () => ({ name, ...open(0), scale, period, ground: false, drift, extra }));
  const ground = (name: PixelFxName, count: number, period: Period, scale: number): Spot[] =>
    Array.from({ length: count }, () => ({ name, ...open(14), scale, period, ground: true }));
  const flutter = { rx: 46, ry: 22, speed: .55 }, swoop = { rx: 70, ry: 26, speed: .7 }, hover = { rx: 26, ry: 14, speed: .4 };

  switch (zone.id) {
    case 'town':
      return [...air('butterfly', 3, 'day', .34, flutter), ...air('bat', 1, 'night', .3, swoop)];
    case 'forest':
      return [...air('butterfly', 4, 'day', .34, flutter), ...air('wisp', 2, 'night', .32, hover), ...air('bat', 1, 'night', .3, swoop)];
    case 'ruins':
      return [...air('butterfly', 2, 'day', .32, flutter), ...air('wisp', 2, 'always', .3, hover), ...air('bat', 2, 'night', .3, swoop)];
    case 'mistlands':
      return [...air('wisp', 3, 'always', .3, hover), ...air('bat', 2, 'night', .3, swoop)];
    case 'marsh':
      return [...MARSH_POOLS.map(pool => ({ name: 'ripples' as const, x: pool.x + pool.width / 2, y: pool.y + pool.height / 2,
        scale: Math.min(.6, pool.width / 200), period: 'always' as const, ground: true, depth: -80, alpha: .9 })),
      ...ground('frog', 3, 'always', .3), ...air('butterfly', 2, 'day', .3, flutter), ...air('wisp', 2, 'night', .3, hover)];
    case 'dungeon': case 'watchtower':
      return [...ground('drip', 3, 'always', .4), ...air('bat', 2, 'always', .3, swoop), ...air('wisp', 1, 'always', .28, hover)];
    case 'mudcave':
      return [...ground('drip', 4, 'always', .4), ...air('bat', 3, 'always', .3, swoop)];
    default:
      return [];
  }
}

export interface AmbientActor {
  sprite: PixelFxAnchor & { depth: number };
  /** Fighting style for the combat stance ring, or null for a civilian. */
  style: FxStyle | null;
  inCombat: boolean;
  /** Cleric with a focus equipped wears a halo. */
  halo: boolean;
  moving: boolean;
}

/**
 * Presentation-only life for a zone: butterflies, birds, bats, wisps, frogs and water drawn with pixelfx, plus the
 * player's combat stance ring, the cleric's halo and footstep dust. Nothing here touches gameplay state.
 */
export class AmbientFx {
  private readonly layer: PixelFxLayer;
  private readonly spots: Spot[];
  private running: Running[] = [];
  private night: boolean | null = null;
  private time = 0;
  private stance: { handle: PixelFxHandle; style: FxStyle } | null = null;
  private halo: PixelFxHandle | null = null;
  private stepTimer = 0;
  private destroyed = false;

  constructor(private readonly scene: Phaser.Scene, private readonly zone: ZoneDefinition, private readonly enabled = true) {
    this.layer = new PixelFxLayer(scene, enabled, 24, 'ambientfx');
    this.spots = enabled ? planAmbient(zone) : [];
  }

  /** Ambient effects currently alive (for probes). */
  get count(): number { return this.layer.count; }

  update(dt: number, night: boolean, actor?: AmbientActor): void {
    if (this.destroyed || !this.enabled) return;
    this.time += dt;
    if (night !== this.night) this.populate(night);
    for (const run of this.running) {
      const drift = run.spot.drift;
      if (!drift) continue;
      const t = this.time * drift.speed + run.phase;
      run.anchor.x = run.spot.x + Math.sin(t) * drift.rx;
      run.anchor.y = run.spot.y + Math.sin(t * 2) * drift.ry;
    }
    if (actor) this.updateActor(dt, actor);
    this.layer.update(dt);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    for (const run of this.running) run.anchor.active = false;
    this.layer.destroy();
  }

  private populate(night: boolean): void {
    const wanted = this.spots.filter(spot => spot.period === 'always' || (spot.period === 'night') === night);
    // Keep what still belongs, let the rest fade out, start the newcomers.
    const keep = this.running.filter(run => wanted.includes(run.spot));
    for (const run of this.running) if (!keep.includes(run)) { run.anchor.active = false; run.handle.stop(); }
    this.running = keep;
    for (const spot of wanted) {
      if (keep.some(run => run.spot === spot)) continue;
      const anchor = { x: spot.x, y: spot.y, active: true };
      const handle = this.layer.play(spot.name, spot.x, spot.y, {
        scale: spot.scale, alpha: spot.alpha ?? 1, extra: spot.extra, flip: Math.random() < .5,
        depth: spot.depth ?? (spot.ground ? spot.y + 58 : FLYING_DEPTH),
        ...(spot.drift ? { follow: { target: anchor } } : {}),
      });
      if (handle) this.running.push({ spot, handle, phase: Math.random() * Math.PI * 2, anchor });
    }
    this.night = night;
  }

  private updateActor(dt: number, actor: AmbientActor): void {
    const sprite = actor.sprite;
    // Combat stance: a slow rune ring under the feet in the class colour while fighting.
    const style = actor.inCombat ? actor.style : null;
    if (this.stance && (this.stance.style !== style || !this.stance.handle.alive)) {
      this.stance.handle.stop(); this.stance = null;
    }
    if (style && !this.stance) {
      const handle = this.layer.play('runeCircle', sprite.x, sprite.y + 16, {
        scale: .34, alpha: .75, extra: styleOptions(style), follow: { target: sprite, dy: 16, depthOffset: -2 } });
      if (handle) this.stance = { handle, style };
    }
    if (this.halo && (!actor.halo || !this.halo.alive)) { this.halo.stop(); this.halo = null; }
    if (actor.halo && !this.halo) {
      this.halo = this.layer.play('halo', sprite.x, sprite.y + 18, {
        scale: .9, alpha: .95, extra: styleOptions('holy'), follow: { target: sprite, dy: 18, depthOffset: 1 } });
    }
    // Footstep dust while walking.
    this.stepTimer = actor.moving ? this.stepTimer - dt : 0;
    if (actor.moving && this.stepTimer <= 0) {
      this.stepTimer = STEP_INTERVAL;
      this.footstep(sprite.x + (Math.random() - .5) * 6, sprite.y + 18, sprite.depth - 1);
    }
  }

  private footstep(x: number, y: number, depth: number): void {
    const color = this.zone.id === 'marsh' || this.zone.id === 'mudcave' ? 0x5c4a36
      : this.zone.id === 'dungeon' || this.zone.id === 'watchtower' ? 0x8c8fa0 : 0xc8b48a;
    const puff = this.scene.add.ellipse(x, y, 7, 3, color, .45).setDepth(depth);
    this.scene.tweens.add({ targets: puff, scaleX: 2.2, scaleY: 1.8, y: y - 3, alpha: 0, duration: 380, ease: 'Sine.easeOut',
      onComplete: () => puff.destroy() });
  }
}
