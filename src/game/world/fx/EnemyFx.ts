import Phaser from 'phaser';
import { PixelFxLayer, aimAlong, type PixelFxHandle, type PixelFxName } from './PixelFx';
import type { WorldAtmosphere } from './WorldAtmosphere';

/**
 * Presentation-only skill effects for every monster and Boss. It never touches damage, timing, warnings or
 * movement: each frame it only watches the state the scene already keeps (mode, phase, target point, current move)
 * and plays effects on the transitions —
 *  - telegraph starts: energy gathers into the attacker (charge-up, timed to land on the release);
 *  - telegraph ends: the strike lands at the locked target point (acid, claws, ground slam, shadow tendrils,
 *    a casting flash for shooters), or a lunge starts with a burst of dust;
 *  - while lunging: fading afterimages; when the lunge stops: a skid of dust;
 *  - Boss enters phase two: an eclipse flares over it with a violet blast;
 *  - hostile projectiles leave a glowing trail;
 *  - movement: every family gets its own gait drawn only with rotation (never scale or origin, so the physics body
 *    and hit box stay exactly as they were) plus footfall effects — slimes waddle and leave goo, wolves lean into
 *    the run and kick up dust, wraiths float and sway with ghostly wisps, Bosses stomp with dust and a shock ring,
 *    the leech mother slithers in a slime trail; a wind-up leans back, a lunge leans in, a hit makes it flinch.
 * Effects run on their own small layer so they never evict the player's own skill effects.
 */

type Family = 'slime' | 'wolf' | 'wraith' | 'boss' | 'eclipse' | 'leechling' | 'reedstalker' | 'leech' | 'weaver' | 'dasher' | 'caster';

export interface EnemyFxView {
  definition: { kind: string; variant?: string };
  sprite: Phaser.GameObjects.Sprite & { body: unknown };
  mode: string;
  phase: number;
  hp: number;
  hurtVisual?: number;
  windup: number;
  windupDuration: number;
  targetX: number; targetY: number;
  aimX: number; aimY: number;
  leechMove?: string | null;
  weaverAttack?: { move: string | null; direction: { x: number; y: number } } | undefined;
  chapterAttack?: { direction: { x: number; y: number } } | undefined;
}

export interface EnemyFxShot { sprite: Phaser.GameObjects.Image; friendly: boolean; weaver?: boolean; chapter?: boolean }

const PALETTES: Record<Family | 'phase2', { palette: string[]; sparks: string[]; tint: number }> = {
  slime: { palette: ['#0e1f12', '#1f4a26', '#3f8a3a', '#7cc85a', '#c4f08a', '#effcd0', '#ffffff'], sparks: ['#ffffff', '#effcd0', '#c4f08a', '#7cc85a'], tint: 0x9ce070 },
  wolf: { palette: ['#1f0e08', '#4a2010', '#8a3f1e', '#d0764a', '#f4b080', '#ffe4c8', '#ffffff'], sparks: ['#ffffff', '#ffe4c8', '#f4b080', '#d0764a'], tint: 0xf4a070 },
  wraith: { palette: ['#120a22', '#2c1650', '#5a2f96', '#9a6ad6', '#d2b4ff', '#f2e6ff', '#ffffff'], sparks: ['#ffffff', '#f2e6ff', '#d2b4ff', '#9a6ad6'], tint: 0xc09aff },
  boss: { palette: ['#1e0608', '#4a1016', '#8e2430', '#d04a4a', '#f49a7a', '#ffe0c8', '#ffffff'], sparks: ['#ffffff', '#ffe0c8', '#f49a7a', '#d04a4a'], tint: 0xff7a5a },
  eclipse: { palette: ['#1e0608', '#4a1016', '#8e2430', '#d04a4a', '#f49a7a', '#ffe0c8', '#ffffff'], sparks: ['#ffffff', '#ffe0c8', '#f49a7a', '#d04a4a'], tint: 0xff7a5a },
  phase2: { palette: ['#100822', '#2a1452', '#52309a', '#8e6ad8', '#c9b3ff', '#f1eaff', '#ffffff'], sparks: ['#ffffff', '#f1eaff', '#c9b3ff', '#8e6ad8'], tint: 0xb48cff },
  leechling: { palette: ['#061a1c', '#0f3a3e', '#1f6a6a', '#4fb0a4', '#9fe6d4', '#e2fff6', '#ffffff'], sparks: ['#ffffff', '#e2fff6', '#9fe6d4', '#4fb0a4'], tint: 0x7fe0cc },
  reedstalker: { palette: ['#0f160a', '#26361a', '#4a6a2e', '#86a454', '#c8d890', '#f0f6d6', '#ffffff'], sparks: ['#ffffff', '#f0f6d6', '#c8d890', '#86a454'], tint: 0xb8d070 },
  leech: { palette: ['#1a0610', '#3e0e26', '#76204a', '#b8487a', '#e88aae', '#ffd8e6', '#ffffff'], sparks: ['#ffffff', '#ffd8e6', '#e88aae', '#b8487a'], tint: 0xf08ab0 },
  weaver: { palette: ['#100822', '#2a1452', '#52309a', '#8e6ad8', '#c9b3ff', '#f1eaff', '#ffffff'], sparks: ['#ffffff', '#f1eaff', '#c9b3ff', '#8e6ad8'], tint: 0xc8a8ff },
  dasher: { palette: ['#1a0a06', '#40180c', '#7e3214', '#c8642a', '#f4a454', '#ffe2b0', '#ffffff'], sparks: ['#ffffff', '#ffe2b0', '#f4a454', '#c8642a'], tint: 0xffa860 },
  caster: { palette: ['#081420', '#12304a', '#245a84', '#4f96c4', '#9fd0ec', '#e2f4ff', '#ffffff'], sparks: ['#ffffff', '#e2f4ff', '#9fd0ec', '#4f96c4'], tint: 0x9fd8ff },
};

function family(definition: EnemyFxView['definition']): Family {
  const variant = definition.variant ?? '';
  if (variant === 'weaver' || variant === 'leechling' || variant === 'reedstalker' || variant === 'dasher' || variant === 'caster'
    || variant === 'eclipse') return variant;
  if (definition.kind === 'boss') return variant.includes('leech') || variant === 'mother' ? 'leech' : 'boss';
  if (definition.kind === 'slime' || definition.kind === 'wolf' || definition.kind === 'wraith') return definition.kind;
  return 'boss';
}

interface Watch {
  mode: string; phase: number; active: boolean; trail: number; charge: PixelFxHandle | null; aura: PixelFxHandle | null; auraTime: number;
  /** Gait: cycle phase, eased movement amount, last position, time to the next footfall, current lean. */
  gait: number; move: number; lastX: number; lastY: number; step: number; angle: number;
}

type Footfall = 'dust' | 'goo' | 'wisp' | 'stomp' | 'slither';
interface Gait {
  /** Lean into the direction of travel, degrees at full speed. */ lean: number;
  /** Rock/sway amplitude while moving, degrees. */ rock: number;
  /** Gait cycles per second at full speed. */ rate: number;
  /** Float sway kept even while standing (ghosts). */ hover: number;
  /** Seconds between footfall effects at full speed. */ step: number;
  footfall: Footfall; color: number;
}
const GAITS: Record<Family, Gait> = {
  slime: { lean: 4, rock: 8, rate: 1.6, hover: 0, step: .34, footfall: 'goo', color: 0x7cc85a },
  leechling: { lean: 4, rock: 8, rate: 1.7, hover: 0, step: .32, footfall: 'goo', color: 0x4fb0a4 },
  wolf: { lean: 7, rock: 4, rate: 2.6, hover: 0, step: .17, footfall: 'dust', color: 0x9a8a68 },
  reedstalker: { lean: 7, rock: 3, rate: 2.4, hover: 0, step: .19, footfall: 'dust', color: 0x6a5a3a },
  // Rift enemies keep angle 0: the Mistlands label layout reads their sprite bounds every frame.
  dasher: { lean: 0, rock: 0, rate: 2.6, hover: 0, step: .16, footfall: 'dust', color: 0x8a6a5a },
  wraith: { lean: 5, rock: 5, rate: .55, hover: 2.5, step: .12, footfall: 'wisp', color: 0xb48cff },
  caster: { lean: 0, rock: 0, rate: .55, hover: 0, step: .14, footfall: 'wisp', color: 0x9fd8ff },
  weaver: { lean: 3, rock: 3, rate: .45, hover: 1.6, step: .16, footfall: 'wisp', color: 0xc8a8ff },
  boss: { lean: 3, rock: 3.5, rate: 1.1, hover: 0, step: .44, footfall: 'stomp', color: 0x8a8070 },
  eclipse: { lean: 3, rock: 3.5, rate: 1.1, hover: 0, step: .44, footfall: 'stomp', color: 0x8a8070 },
  leech: { lean: 3, rock: 5, rate: .7, hover: 0, step: .22, footfall: 'slither', color: 0xb8487a },
};

export class EnemyFx {
  private readonly layer: PixelFxLayer;
  private readonly watched = new Map<EnemyFxView, Watch>();
  private trails: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private dust: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private wisps: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private souls: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  /** Deaths waiting for the rigged burn-away to finish before the soul rises. */
  private readonly releases: { x: number; y: number; height: number; tint: number; boss: boolean; wait: number }[] = [];
  private readonly scene: Phaser.Scene;
  private time = 0;
  private destroyed = false;

  constructor(scene: Phaser.Scene, private readonly atmosphere: WorldAtmosphere, private readonly enabled: boolean) {
    this.scene = scene;
    this.layer = new PixelFxLayer(scene, enabled, 5, 'enemyfx');
    if (enabled && scene.textures.exists('fx-mote')) {
      // Kicked-up dust (normal blend, sinks back) and ghost wisps (additive, rising).
      this.dust = scene.add.particles(0, 0, 'fx-mote', {
        emitting: false, lifespan: { min: 320, max: 560 }, speedX: { min: -18, max: 18 }, speedY: { min: -16, max: -4 }, gravityY: 30,
        scale: { start: 1.1, end: 2.2 }, alpha: { start: .55, end: 0 },
      });
      this.wisps = scene.add.particles(0, 0, 'fx-mote', {
        emitting: false, lifespan: { min: 420, max: 760 }, speedX: { min: -6, max: 6 }, speedY: { min: -18, max: -6 },
        scale: { start: 1.2, end: 0 }, alpha: { start: .7, end: 0 }, blendMode: Phaser.BlendModes.ADD,
      }).setDepth(1498);
      // Released souls and ash: slow, rising, additive motes that sway as they climb.
      this.souls = scene.add.particles(0, 0, 'fx-mote', {
        emitting: false, lifespan: { min: 700, max: 1300 }, speedX: { min: -10, max: 10 }, speedY: { min: -34, max: -12 },
        accelerationY: -10, scale: { start: 1.5, end: 0 }, alpha: { start: .95, end: 0 }, blendMode: Phaser.BlendModes.ADD,
      }).setDepth(1660);
    }
    if (enabled && scene.textures.exists('fx-mote')) {
      this.trails = scene.add.particles(0, 0, 'fx-mote', {
        emitting: false, lifespan: 300, speed: { min: 0, max: 8 }, scale: { start: .8, end: 0 }, alpha: { start: .9, end: 0 },
        blendMode: Phaser.BlendModes.ADD,
      }).setDepth(1499);
    }
  }

  /** Effects alive on the enemy layer (for probes). */
  get count(): number { return this.layer.count; }

  update(dt: number, enemies: readonly EnemyFxView[], shots: readonly EnemyFxShot[]): void {
    if (this.destroyed) return;
    this.time += dt;
    if (this.enabled) {
      for (const enemy of enemies) this.watch(enemy, dt);
      for (const shot of shots) {
        if (shot.friendly || !shot.sprite.active) continue;
        this.trails?.setParticleTint(shot.weaver ? PALETTES.weaver.tint : shot.chapter ? PALETTES.caster.tint : PALETTES.wraith.tint);
        this.trails?.emitParticleAt(shot.sprite.x, shot.sprite.y, 1);
      }
      this.releaseSouls(dt);
    }
    this.layer.update(dt);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.trails?.destroy(); this.trails = null;
    this.dust?.destroy(); this.dust = null; this.wisps?.destroy(); this.wisps = null;
    this.souls?.destroy(); this.souls = null; this.releases.length = 0;
    this.layer.destroy();
    this.watched.clear();
  }

  private releaseSouls(dt: number): void {
    for (let index = this.releases.length - 1; index >= 0; index--) {
      const item = this.releases[index]!;
      if ((item.wait -= dt) > 0) continue;
      this.releases.splice(index, 1);
      const view = this.scene.cameras.main.worldView;
      if (item.x < view.x - 40 || item.x > view.right + 40 || item.y < view.y - 40 || item.y > view.bottom + 40) continue;
      const feet = item.y + item.height * .32;
      this.souls?.setParticleTint(item.tint);
      this.souls?.emitParticleAt(item.x, item.y, item.boss ? 26 : 9);
      this.wisps?.setParticleTint(0xffffff);
      this.wisps?.emitParticleAt(item.x, item.y - item.height * .1, item.boss ? 8 : 3);
      this.dust?.setDepth(1530).setParticleTint(0x6a6258);
      this.dust?.emitParticleAt(item.x, feet, item.boss ? 10 : 4);
      // A soft ground glow where it fell, and for a Boss a wide ring of released light.
      const glow = this.scene.add.ellipse(item.x, feet, item.boss ? 34 : 18, item.boss ? 12 : 7, item.tint, .5)
        .setBlendMode(Phaser.BlendModes.ADD).setDepth(-80.1);
      this.scene.tweens.add({ targets: glow, alpha: 0, scaleX: 1.6, scaleY: 1.6, duration: 700, ease: 'Sine.easeOut', onComplete: () => glow.destroy() });
      if (item.boss) {
        const ring = this.scene.add.ellipse(item.x, feet, 26, 10).setStrokeStyle(2, item.tint, .85).setDepth(-80.1);
        this.scene.tweens.add({ targets: ring, scaleX: 4, scaleY: 4, alpha: 0, duration: 900, ease: 'Cubic.easeOut', onComplete: () => ring.destroy() });
        this.atmosphere.impact(item.x, item.y - 8, item.tint, 18);
      }
    }
  }

  private colors(enemy: EnemyFxView): { palette: string[]; sparks: string[]; tint: number } {
    const kind = family(enemy.definition);
    return enemy.phase === 2 && (kind === 'boss' || kind === 'eclipse') ? PALETTES.phase2 : PALETTES[kind];
  }

  private play(name: PixelFxName, x: number, y: number, enemy: EnemyFxView, scale: number,
    more: { angle?: number; flip?: boolean; depth?: number; speed?: number; follow?: boolean; dy?: number } = {}): PixelFxHandle | null {
    const { palette, sparks } = this.colors(enemy);
    return this.layer.play(name, x, y, {
      scale, angle: more.angle, flip: more.flip, depth: more.depth ?? 1650, palette, speed: more.speed,
      extra: { sparks: [...sparks] },
      ...(more.follow ? { follow: { target: enemy.sprite, dy: more.dy ?? 0, depthOffset: 2 } } : {}),
    });
  }

  private watch(enemy: EnemyFxView, dt: number): void {
    const active = enemy.sprite.active && enemy.mode !== 'dead' && enemy.hp > 0;
    let state = this.watched.get(enemy);
    if (!state) {
      state = { mode: enemy.mode, phase: enemy.phase, active, trail: 0, charge: null, aura: null, auraTime: 0,
        gait: Math.random() * Math.PI * 2, move: 0, lastX: enemy.sprite.x, lastY: enemy.sprite.y, step: 0, angle: 0 };
      this.watched.set(enemy, state);
      return;
    }
    if (!active) {
      // Killed just now: once the rigged fall has burnt the body away, its soul and ash rise from the spot.
      if (state.active && enemy.mode === 'dead') {
        this.releases.push({ x: enemy.sprite.x, y: enemy.sprite.y, height: enemy.sprite.displayHeight,
          tint: this.colors(enemy).tint, boss: enemy.definition.kind === 'boss', wait: .34 });
      }
      state.charge?.stop(); state.charge = null; state.aura?.stop(); state.aura = null;
      Object.assign(state, { mode: enemy.mode, phase: enemy.phase, active, move: 0, angle: 0, lastX: enemy.sprite.x, lastY: enemy.sprite.y });
      if (enemy.sprite.angle !== 0) enemy.sprite.setAngle(0);
      return;
    }
    const boss = enemy.definition.kind === 'boss';
    const kind = family(enemy.definition);
    // Phase two: an eclipse flares over the Boss and a violet blast rolls off it.
    if (enemy.phase === 2 && state.phase !== 2) {
      this.play('arcane', enemy.sprite.x, enemy.sprite.y, enemy, .9);
      state.aura = this.play('eclipse', enemy.sprite.x, enemy.sprite.y - 30, enemy, .55, { follow: true, dy: -30, depth: 1660 });
      state.auraTime = 2.4;
      this.atmosphere.impact(enemy.sprite.x, enemy.sprite.y, PALETTES.phase2.tint, 18);
    }
    if (state.aura && (state.auraTime -= dt) <= 0) { state.aura.stop(); state.aura = null; }
    // Telegraph begins: energy gathers into the attacker, timed so its burst lands on the release.
    if (enemy.mode === 'telegraph' && state.mode !== 'telegraph') {
      const windup = Math.max(.35, enemy.windupDuration || enemy.windup);
      state.charge = this.play('chargeUp', enemy.sprite.x, enemy.sprite.y - (boss ? 10 : 4), enemy, boss ? .5 : .28,
        { follow: true, dy: boss ? -10 : -4, speed: Math.min(4, 1.9 / windup) });
    }
    // Telegraph ends: the strike lands (or a lunge begins).
    if (state.mode === 'telegraph' && enemy.mode !== 'telegraph') {
      state.charge = null;
      if (enemy.mode === 'dash') {
        this.play('dust', enemy.sprite.x, enemy.sprite.y + enemy.sprite.height * .3, enemy, boss ? .55 : .35);
      } else this.release(enemy, kind, boss);
    }
    // Lunging: fading afterimages in the attacker's colour.
    if (enemy.mode === 'dash') {
      state.trail -= dt;
      if (state.trail <= 0) { state.trail = .045; this.atmosphere.afterimage(enemy.sprite, this.colors(enemy).tint); }
    }
    if (state.mode === 'dash' && enemy.mode !== 'dash') {
      this.play('dust', enemy.sprite.x, enemy.sprite.y + enemy.sprite.height * .3, enemy, boss ? .45 : .3);
    }
    this.gait(enemy, state, kind, dt);
    state.mode = enemy.mode; state.phase = enemy.phase; state.active = active;
  }

  /** Rotation-only gait and footfall effects; the sprite's position, scale, origin and body are never touched. */
  private gait(enemy: EnemyFxView, state: Watch, kind: Family, dt: number): void {
    const gait = GAITS[kind], sprite = enemy.sprite;
    const dx = sprite.x - state.lastX, dy = sprite.y - state.lastY;
    state.lastX = sprite.x; state.lastY = sprite.y;
    const speed = dt > 0 ? Math.hypot(dx, dy) / dt : 0;
    // Teleports (respawn, zone placement) are not movement.
    const moving = speed > 6 && speed < 900;
    state.move += ((moving ? Math.min(1, speed / 70) : 0) - state.move) * Math.min(1, dt * 8);
    state.gait += dt * Math.PI * 2 * gait.rate * (.35 + state.move);
    const heading = moving ? Phaser.Math.Clamp(dx / Math.max(1, Math.hypot(dx, dy)), -1, 1) : 0;
    let target: number;
    if (enemy.mode === 'telegraph') {
      // Wind-up: rear back away from the target.
      target = -Math.sign(enemy.aimX - sprite.x || 1) * (gait.lean + 3);
    } else if (enemy.mode === 'dash') {
      target = heading * (gait.lean * 1.7 + 4);
    } else {
      const sway = Math.sin(state.gait) * gait.rock * state.move;
      const hover = Math.sin(this.time * 1.6 + state.gait * .2) * gait.hover;
      target = heading * gait.lean * state.move + sway + hover;
    }
    // A fresh hit makes it flinch.
    const still = gait.lean === 0 && gait.rock === 0 && gait.hover === 0;
    if (still) target = 0;
    else if ((enemy.hurtVisual ?? 0) > 0) target += Math.sin(this.time * 70) * 5;
    state.angle += (target - state.angle) * Math.min(1, dt * 14);
    const angle = Math.round(state.angle * 10) / 10;
    if (sprite.angle !== angle) sprite.setAngle(angle);
    // Footfalls, only on screen.
    if (!moving || enemy.mode === 'telegraph') { state.step = Math.min(state.step, gait.step * .5); return; }
    state.step -= dt * (.5 + state.move);
    if (state.step > 0) return;
    state.step = gait.step;
    const view = this.scene.cameras.main.worldView;
    if (!Phaser.Geom.Rectangle.Contains(Phaser.Geom.Rectangle.Inflate(Phaser.Geom.Rectangle.Clone(view), 40, 40), sprite.x, sprite.y)) return;
    const feetY = sprite.y + sprite.displayHeight * .38, backX = sprite.x - Math.sign(dx || 1) * sprite.displayWidth * .25;
    switch (gait.footfall) {
      case 'dust':
        this.dust?.setDepth(sprite.depth - 1).setParticleTint(gait.color);
        this.dust?.emitParticleAt(backX, feetY, 3);
        break;
      case 'wisp':
        this.wisps?.setParticleTint(gait.color);
        this.wisps?.emitParticleAt(sprite.x + (Math.random() - .5) * sprite.displayWidth * .5, feetY - 4, 2);
        if (Math.random() < .35) this.atmosphere.afterimage(sprite, gait.color);
        break;
      case 'goo': case 'slither':
        this.decal(gait.footfall === 'goo' ? sprite.x : backX, feetY + 1, gait.color, gait.footfall === 'goo' ? 9 : 14);
        break;
      case 'stomp': {
        this.dust?.setDepth(sprite.depth - 1).setParticleTint(gait.color);
        this.dust?.emitParticleAt(sprite.x, feetY, 6);
        // A shock ring rolls out from the heavy footfall.
        const ring = this.scene.add.ellipse(sprite.x, feetY, 18, 7).setStrokeStyle(1.5, 0xd8cdb8, .6).setDepth(-80.2);
        this.scene.tweens.add({ targets: ring, scaleX: 3.2, scaleY: 3.2, alpha: 0, duration: 420, ease: 'Sine.easeOut', onComplete: () => ring.destroy() });
        break;
      }
    }
  }

  /** A glistening blot left on the ground that fades away. */
  private decal(x: number, y: number, color: number, width: number): void {
    const blot = this.scene.add.ellipse(x, y, width, width * .42, color, .45).setDepth(-80.2);
    const shine = this.scene.add.ellipse(x - width * .18, y - 1, width * .3, 1.5, 0xffffff, .35).setDepth(-80.1);
    this.scene.tweens.add({ targets: [blot, shine], alpha: 0, scaleX: 1.25, duration: 1600, ease: 'Sine.easeIn',
      onComplete: () => { blot.destroy(); shine.destroy(); } });
  }

  private release(enemy: EnemyFxView, kind: Family, boss: boolean): void {
    const { x, y } = enemy.sprite, tx = enemy.targetX, ty = enemy.targetY;
    const tint = this.colors(enemy).tint;
    const aim = aimAlong(enemy.aimX - x, enemy.aimY - y);
    switch (kind) {
      case 'slime': case 'leechling':
        this.play('acidSplash', tx, ty + 4, enemy, .32, { speed: 1.5 });
        break;
      case 'wolf': case 'reedstalker':
        this.play('crossSlash', tx, ty, enemy, .5, aim);
        break;
      case 'wraith': case 'caster': {
        // Casting flash at the hand, pointed at the target.
        const dx = enemy.aimX - x, dy = enemy.aimY - y, length = Math.hypot(dx, dy) || 1;
        this.play('zap', x + dx / length * 12, y + dy / length * 12, enemy, .4, aim);
        break;
      }
      case 'weaver': {
        const move = enemy.weaverAttack?.move;
        if (move === 'fan') this.play('arcane', x, y, enemy, .55);
        else { this.play('shadowTendrils', tx, ty + 6, enemy, .5, { speed: 1.6 }); this.play('slam', tx, ty, enemy, .5); }
        break;
      }
      case 'leech':
        this.play('acidSplash', tx, ty + 6, enemy, .6, { speed: 1.5 }); this.play('slam', tx, ty, enemy, .55);
        break;
      default: {
        // Moon-cursed Bosses: a ground slam with dust, and shadow tendrils once they reach phase two.
        this.play('slam', tx, ty, enemy, enemy.phase === 2 ? .7 : .55);
        this.play('dust', tx, ty + 4, enemy, .5);
        if (enemy.phase === 2) this.play('shadowTendrils', tx, ty + 6, enemy, .5, { speed: 1.6 });
      }
    }
    this.atmosphere.impact(tx, ty, tint, boss ? 14 : 6);
  }
}
