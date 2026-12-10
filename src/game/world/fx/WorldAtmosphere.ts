import Phaser from 'phaser';
import type { ZoneDefinition } from '../../model/types';

/** Presentation only. Soft exploration fog, light pools, contact shadows,
 * auras, telegraph glows and ambient motes. Nothing here owns a body, input,
 * save data or gameplay timing; every object is created once per zone entry
 * and released with the scene (or earlier through destroy()).
 *
 * Depth bands (world space):
 *   -80.5        static prop shadows (below every actor)
 *   actor - .5   tracked contact shadows / auras
 *   1900         dusk overlay (owned by DemoScene, value is a test contract)
 *   1901–1905    lights, motes, hit sparks, death wisps — above dusk so they
 *                read at night, below fog so undiscovered areas stay hidden
 *   2000         exploration fog */

const FOG_SCALE = 4;
const FOG_COLOR = '11,23,25';
const KEYS = { glow: 'fx-glow', shadow: 'fx-shadow', mote: 'fx-mote', fog: 'fx-fog', ring: 'fx-ring', leaf: 'fx-leaf' } as const;
const LINEAR = Phaser.Textures.FilterMode.LINEAR;
const DEPTH = { light: 1901, mote: 1902, spark: 1903, wisp: 1904 } as const;

interface Light { image: Phaser.GameObjects.Image; phase: number; strength: number }
interface TrackedShadow { image: Phaser.GameObjects.Image; target: Phaser.GameObjects.Sprite; width: number; height: number; phase: number }
interface Aura { image: Phaser.GameObjects.Image; target: Phaser.GameObjects.Sprite; size: number; color: () => number; phase: number; strength: number }
interface Glow { image: Phaser.GameObjects.Image; phase: number; base: number }

export interface LightSource { x: number; y: number; color: number; radius: number; strength?: number }

function radialTexture(scene: Phaser.Scene, key: string, width: number, height: number,
  stops: [number, string][]): void {
  if (scene.textures.exists(key)) return;
  const texture = scene.textures.createCanvas(key, width, height);
  if (!texture) return;
  const context = texture.getContext();
  context.save();
  context.scale(width / 2, height / 2);
  const gradient = context.createRadialGradient(1, 1, 0, 1, 1, 1);
  for (const [offset, color] of stops) gradient.addColorStop(offset, color);
  context.fillStyle = gradient;
  context.fillRect(0, 0, 2, 2);
  context.restore();
  texture.refresh();
  texture.setFilter(LINEAR);
}

function ensureTextures(scene: Phaser.Scene): void {
  radialTexture(scene, KEYS.glow, 64, 64, [[0, 'rgba(255,255,255,.95)'], [.25, 'rgba(255,255,255,.5)'],
    [.6, 'rgba(255,255,255,.14)'], [1, 'rgba(255,255,255,0)']]);
  radialTexture(scene, KEYS.shadow, 32, 16, [[0, 'rgba(5,12,14,.62)'], [.55, 'rgba(5,12,14,.36)'], [1, 'rgba(5,12,14,0)']]);
  radialTexture(scene, KEYS.mote, 8, 8, [[0, 'rgba(255,255,255,1)'], [.4, 'rgba(255,255,255,.55)'], [1, 'rgba(255,255,255,0)']]);
  // Soft ring: bright band near the rim, used for telegraph halos.
  radialTexture(scene, KEYS.ring, 64, 64, [[0, 'rgba(255,255,255,0)'], [.62, 'rgba(255,255,255,.06)'],
    [.86, 'rgba(255,255,255,.55)'], [.94, 'rgba(255,255,255,.3)'], [1, 'rgba(255,255,255,0)']]);
}

export function prefersReducedMotion(): boolean {
  try { return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true; }
  catch { return false; }
}

export class WorldAtmosphere {
  private readonly lights: Light[] = [];
  private readonly tracked: TrackedShadow[] = [];
  private readonly auras: Aura[] = [];
  private readonly glows: Glow[] = [];
  private readonly alwaysDark: boolean;
  private readonly reducedMotion = prefersReducedMotion();
  private fogTexture: Phaser.Textures.CanvasTexture | null = null;
  private fogStamp: HTMLCanvasElement | null = null;
  private readonly stamped = new Set<string>();
  private fogOpacity = 0;
  private motes: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private weather: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private sparks: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private wisps: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private time = 0;
  /** 0 = full day, 1 = full night; eased so lamps fade in instead of popping. */
  private darkness = -1;
  private destroyed = false;

  constructor(private readonly scene: Phaser.Scene, private readonly zone: ZoneDefinition, lights: readonly LightSource[]) {
    ensureTextures(scene);
    this.alwaysDark = zone.id === 'dungeon' || zone.id === 'watchtower' || zone.id === 'mudcave';
    for (const [index, light] of lights.entries()) {
      const image = scene.add.image(light.x, light.y, KEYS.glow).setBlendMode(Phaser.BlendModes.ADD)
        .setTint(light.color).setDisplaySize(light.radius * 2, light.radius * 2).setDepth(DEPTH.light).setAlpha(0);
      this.lights.push({ image, phase: index * 1.618 + light.x * .01, strength: light.strength ?? 1 });
    }
    this.createFog();
    this.createMotes();
    this.createWeather();
    this.createBursts();
  }

  /** One emitter per kind, created with the zone; bursts reuse its particle pool. */
  private createBursts(): void {
    this.sparks = this.scene.add.particles(0, 0, KEYS.mote, {
      emitting: false, lifespan: { min: 180, max: 340 }, speed: { min: 40, max: 120 },
      scale: { start: .9, end: 0 }, alpha: { start: 1, end: 0 }, blendMode: Phaser.BlendModes.ADD,
    }).setDepth(DEPTH.spark);
    this.wisps = this.scene.add.particles(0, 0, KEYS.mote, {
      emitting: false, lifespan: { min: 500, max: 900 }, speedX: { min: -18, max: 18 }, speedY: { min: -46, max: -14 },
      scale: { start: 1.3, end: .2 }, alpha: { start: .85, end: 0 }, blendMode: Phaser.BlendModes.ADD,
    }).setDepth(DEPTH.wisp);
  }

  private burstCount(count: number): number { return this.reducedMotion ? Math.ceil(count / 3) : count; }

  impact(x: number, y: number, color: number, count = 8): void {
    if (!this.sparks || this.destroyed) return;
    this.sparks.setParticleTint(color);
    this.sparks.explode(this.burstCount(count), x, y);
  }

  dissolve(x: number, y: number, color: number, count = 16): void {
    if (!this.wisps || this.destroyed) return;
    this.wisps.setParticleTint(color);
    this.wisps.explode(this.burstCount(count), x, y);
  }

  /** Soft ground shadow for a static prop; sits below every actor. */
  staticShadow(target: Phaser.GameObjects.Image, widthScale = .8): void {
    const width = Math.max(10, target.width * widthScale);
    this.scene.add.image(target.x, target.y + target.height * (1 - target.originY) - 3, KEYS.shadow)
      .setDisplaySize(width, Math.max(6, width * .34)).setDepth(-80.5).setAlpha(.8);
  }

  /** Contact shadow that follows a moving actor and hides with it. The
   * shadow breathes a few percent so idle actors read as alive; the sprite
   * itself (and its physics body) is never scaled. */
  trackShadow(target: Phaser.GameObjects.Sprite, widthScale = .8, alpha = .7): Phaser.GameObjects.Image {
    const width = Math.max(12, target.width * widthScale), height = Math.max(6, width * .36);
    const image = this.scene.add.image(target.x, target.y, KEYS.shadow).setDisplaySize(width, height).setAlpha(alpha);
    const shadow = { image, target, width, height, phase: (target.x * .37 + target.y * .11) % (Math.PI * 2) };
    this.tracked.push(shadow);
    this.place(shadow);
    return image;
  }

  /** Additive glow under a Boss. Colour comes from a getter so a phase change
   * recolours it without the scene having to remember the aura. */
  trackAura(target: Phaser.GameObjects.Sprite, size: number, color: () => number, strength = 1): void {
    if (this.destroyed) return;
    const image = this.scene.add.image(target.x, target.y, KEYS.glow).setBlendMode(Phaser.BlendModes.ADD)
      .setDisplaySize(size, size * .55).setAlpha(0);
    const aura = { image, target, size, color, phase: target.x * .01, strength };
    this.auras.push(aura);
    // Loot sprites are destroyed on pickup; drop their glow at the same moment.
    target.once(Phaser.GameObjects.Events.DESTROY, () => {
      image.destroy();
      const index = this.auras.indexOf(aura);
      if (index >= 0) this.auras.splice(index, 1);
    });
  }

  /** Short fading copies of a sprite's current frame (dodge trail). */
  afterimage(source: Phaser.GameObjects.Sprite, tint: number): void {
    if (this.destroyed || this.reducedMotion) return;
    const ghost = this.scene.add.image(source.x, source.y, source.texture.key, source.frame.name)
      .setOrigin(source.originX, source.originY).setFlip(source.flipX, source.flipY)
      .setTintFill(tint).setAlpha(.38).setDepth(source.depth - .7);
    this.scene.tweens.add({ targets: ghost, alpha: 0, duration: 200, onComplete: () => ghost.destroy() });
  }

  /** Pulsing halo for a ground warning. It is destroyed together with the
   * warning Graphics, so every existing warning lifetime path still applies. */
  telegraphGlow(owner: Phaser.GameObjects.GameObject, x: number, y: number, radius: number, color: number): void {
    if (this.destroyed) return;
    const size = radius * 2 + 10;
    const image = this.scene.add.image(x, y, KEYS.ring).setBlendMode(Phaser.BlendModes.ADD).setTint(color)
      .setDisplaySize(size, size).setDepth(1599).setAlpha(.34);
    const glow = { image, phase: 0, base: .34 };
    this.glows.push(glow);
    owner.once(Phaser.GameObjects.Events.DESTROY, () => {
      image.destroy();
      const index = this.glows.indexOf(glow);
      if (index >= 0) this.glows.splice(index, 1);
    });
  }

  private place(shadow: TrackedShadow): void {
    const { image, target } = shadow;
    const visible = target.visible && target.active;
    image.setVisible(visible);
    if (!visible) return;
    const breathe = this.reducedMotion ? 1 : 1 + Math.sin(this.time * 2.4 + shadow.phase) * .05;
    image.setPosition(target.x, target.y + target.height * (1 - target.originY) - 2).setDepth(target.depth - .5)
      .setDisplaySize(shadow.width * breathe, shadow.height * breathe);
  }

  private createFog(): void {
    const width = this.zone.width / FOG_SCALE, height = this.zone.height / FOG_SCALE;
    const existing = this.scene.textures.exists(KEYS.fog) ? this.scene.textures.get(KEYS.fog) as Phaser.Textures.CanvasTexture : null;
    if (existing && (existing.width !== width || existing.height !== height)) { this.scene.textures.remove(KEYS.fog); }
    this.fogTexture = this.scene.textures.exists(KEYS.fog)
      ? this.scene.textures.get(KEYS.fog) as Phaser.Textures.CanvasTexture
      : this.scene.textures.createCanvas(KEYS.fog, width, height);
    if (!this.fogTexture) return;
    this.fogTexture.setFilter(LINEAR);
    this.fogTexture.getContext().clearRect(0, 0, width, height);
    this.fogTexture.refresh();
    this.scene.add.image(0, 0, KEYS.fog).setOrigin(0).setScale(FOG_SCALE).setDepth(2000);
    // One reusable eraser: opaque over the discovered cell, feathered beyond it.
    const radius = 14, stamp = document.createElement('canvas');
    stamp.width = stamp.height = radius * 2;
    const context = stamp.getContext('2d');
    if (!context) return;
    const gradient = context.createRadialGradient(radius, radius, 0, radius, radius, radius);
    gradient.addColorStop(0, 'rgba(0,0,0,1)'); gradient.addColorStop(.42, 'rgba(0,0,0,1)');
    gradient.addColorStop(.7, 'rgba(0,0,0,.45)'); gradient.addColorStop(1, 'rgba(0,0,0,0)');
    context.fillStyle = gradient; context.fillRect(0, 0, radius * 2, radius * 2);
    this.fogStamp = stamp;
  }

  /** Same saved 32px discovery cells and opacity as before; only the edge is
   * soft. Discovery only grows within a zone entry, so after the first full
   * paint only newly discovered cells are erased (destination-out of the
   * same stamp gives identical pixels to a full redraw). */
  paintFog(discovered: ReadonlySet<string>): void {
    const texture = this.fogTexture, stamp = this.fogStamp;
    if (!texture || !stamp || this.destroyed) return;
    const opacity = this.zone.id === 'town' ? .42 : this.zone.id === 'forest' || this.zone.id === 'ruins' ? .64 : .68;
    let full = opacity !== this.fogOpacity || discovered.size < this.stamped.size;
    if (!full) for (const key of this.stamped) if (!discovered.has(key)) { full = true; break; }
    const context = texture.getContext(), cell = 32 / FOG_SCALE, half = stamp.width / 2;
    if (full) {
      this.fogOpacity = opacity; this.stamped.clear();
      context.globalCompositeOperation = 'source-over';
      context.clearRect(0, 0, texture.width, texture.height);
      context.fillStyle = `rgba(${FOG_COLOR},${opacity})`;
      context.fillRect(0, 0, texture.width, texture.height);
    }
    let changed = full;
    context.globalCompositeOperation = 'destination-out';
    for (const key of discovered) {
      if (this.stamped.has(key)) continue;
      this.stamped.add(key); changed = true;
      const comma = key.indexOf(',');
      const column = Number(key.slice(0, comma)), row = Number(key.slice(comma + 1));
      context.drawImage(stamp, (column + .5) * cell - half, (row + .5) * cell - half);
    }
    context.globalCompositeOperation = 'source-over';
    if (changed) texture.refresh();
  }

  private createMotes(): void {
    if (this.reducedMotion) return;
    const id = this.zone.id;
    const tint = this.alwaysDark ? [0x9fe3ee, 0x7fb6d8] : id === 'mistlands' ? [0xd9f0e6, 0xbfe3c8]
      : id === 'town' ? [0xffe7a0, 0xf7c873] : [0xd6f59a, 0xa9e8b0];
    const rising = this.alwaysDark;
    // Spawn inside the camera view so the few live motes are actually seen.
    const camera = this.scene.cameras.main;
    this.motes = this.scene.add.particles(0, 0, KEYS.mote, {
      x: { onEmit: () => camera.worldView.x + Math.random() * Math.max(1, camera.worldView.width) },
      y: { onEmit: () => camera.worldView.y + Math.random() * Math.max(1, camera.worldView.height) },
      lifespan: { min: 4200, max: 7600 }, frequency: 220, quantity: 1, maxAliveParticles: 36,
      speedX: { min: -7, max: 7 }, speedY: rising ? { min: -9, max: -2 } : { min: -5, max: 5 },
      scale: { min: .35, max: .8 }, tint,
      alpha: { onUpdate: (_particle: Phaser.GameObjects.Particles.Particle, _key: string, t: number) => Math.sin(t * Math.PI) * .85 },
      blendMode: Phaser.BlendModes.ADD,
    }).setDepth(DEPTH.mote);
  }

  /** One small zone-flavoured emitter, spawned in view and capped:
   * forest leaves, ruin embers, drifting mist in the Mistlands. */
  private createWeather(): void {
    if (this.reducedMotion) return;
    const camera = this.scene.cameras.main, id = this.zone.id;
    const inView = {
      x: { onEmit: () => camera.worldView.x + Math.random() * Math.max(1, camera.worldView.width) },
      y: { onEmit: () => camera.worldView.y + Math.random() * Math.max(1, camera.worldView.height) },
    };
    if (id === 'forest') {
      if (!this.scene.textures.exists(KEYS.leaf)) {
        const leaf = this.scene.textures.createCanvas(KEYS.leaf, 3, 2);
        if (leaf) { const c = leaf.getContext(); c.fillStyle = '#fff'; c.fillRect(0, 0, 3, 1); c.fillRect(1, 1, 2, 1); leaf.refresh(); }
      }
      this.weather = this.scene.add.particles(0, 0, KEYS.leaf, {
        ...inView, lifespan: { min: 3800, max: 6200 }, frequency: 420, maxAliveParticles: 14,
        speedX: { min: 6, max: 18 }, speedY: { min: 10, max: 22 }, rotate: { start: 0, end: 360 },
        tint: [0x9fbf5a, 0xc9a24a, 0x7f9d4a], alpha: { onUpdate: (_p: Phaser.GameObjects.Particles.Particle, _k: string, t: number) => Math.sin(t * Math.PI) * .9 },
      }).setDepth(DEPTH.mote);
    } else if (id === 'ruins') {
      this.weather = this.scene.add.particles(0, 0, KEYS.mote, {
        ...inView, lifespan: { min: 1800, max: 3200 }, frequency: 300, maxAliveParticles: 16,
        speedX: { min: -6, max: 6 }, speedY: { min: -26, max: -10 }, scale: { start: .45, end: .1 },
        tint: [0xffa45a, 0xff7a3c], alpha: { start: .9, end: 0 }, blendMode: Phaser.BlendModes.ADD,
      }).setDepth(DEPTH.mote);
    } else if (id === 'mistlands') {
      this.weather = this.scene.add.particles(0, 0, KEYS.glow, {
        ...inView, lifespan: { min: 7000, max: 11000 }, frequency: 900, maxAliveParticles: 9,
        speedX: { min: 4, max: 10 }, speedY: { min: -2, max: 2 }, scale: { min: 2.4, max: 3.6 },
        tint: 0xcfe3dc, alpha: { onUpdate: (_p: Phaser.GameObjects.Particles.Particle, _k: string, t: number) => Math.sin(t * Math.PI) * .07 },
      }).setDepth(DEPTH.light);
    }
  }

  update(dt: number, night: boolean): void {
    if (this.destroyed) return;
    this.time += dt;
    const target = night || this.alwaysDark ? 1 : 0;
    // Snap on the first frame of a zone entry, then ease over ~1.5 s.
    this.darkness = this.darkness < 0 ? target : this.darkness + (target - this.darkness) * Math.min(1, dt * 1.6);
    const base = .13 + (.5 - .13) * this.darkness;
    for (const light of this.lights) {
      const flicker = this.reducedMotion ? 1
        : 1 + Math.sin(this.time * 6.3 + light.phase) * .07 + Math.sin(this.time * 14.1 + light.phase * 2.3) * .035;
      light.image.setAlpha(base * light.strength * flicker);
    }
    for (const shadow of this.tracked) this.place(shadow);
    for (const aura of this.auras) {
      const { image, target: sprite } = aura;
      const visible = sprite.visible && sprite.active;
      image.setVisible(visible);
      if (!visible) continue;
      const pulse = this.reducedMotion ? 1 : 1 + Math.sin(this.time * 2.2 + aura.phase) * .12;
      image.setTint(aura.color()).setPosition(sprite.x, sprite.y + sprite.height * (1 - sprite.originY) - 6)
        .setDisplaySize(aura.size * pulse, aura.size * .55 * pulse).setDepth(sprite.depth - .6)
        .setAlpha((.32 + .18 * this.darkness) * sprite.alpha * aura.strength);
    }
    for (const glow of this.glows) {
      glow.phase += dt;
      glow.image.setAlpha(this.reducedMotion ? glow.base : glow.base + Math.sin(glow.phase * 12) * .12);
    }
    this.motes?.setAlpha(.4 + .6 * this.darkness);
  }

  /** Releases everything this layer created for the current zone entry. The
   * shared canvas textures stay in the TextureManager for the next entry. */
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    for (const light of this.lights) light.image.destroy();
    for (const shadow of this.tracked) shadow.image.destroy();
    for (const aura of this.auras) aura.image.destroy();
    for (const glow of this.glows) glow.image.destroy();
    this.lights.length = 0; this.tracked.length = 0; this.auras.length = 0; this.glows.length = 0;
    this.motes?.destroy(); this.weather?.destroy(); this.sparks?.destroy(); this.wisps?.destroy();
    this.motes = this.weather = this.sparks = this.wisps = null;
    this.fogStamp = null; this.fogTexture = null; this.stamped.clear();
  }
}
