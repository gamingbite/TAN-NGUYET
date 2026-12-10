import Phaser from 'phaser';
import type { DecorationDefinition, RectDefinition, ZoneDefinition } from '../../model/types';
import type { LightSource } from './WorldAtmosphere';
import { ZoneMood } from './ZoneMood';

/**
 * Presentation-only dressing for props and ground. Nothing here owns a body,
 * input, save data or gameplay timing, and no prop is moved: trees and bushes
 * sway about the same ground anchor, chimneys smoke, windows glow at night and
 * the open ground gets small
 * baked details (grass, flowers, pebbles, leaves, reeds, cracks).
 *
 * Depth bands: ground details -82 (above terrain edges -82.5, below static
 * prop shadows -80.5); chimney smoke 1530 (above actors and roofs, below the
 * flying critters at 1540 and the dusk overlay at 1900, so night darkens it).
 */

/** Chimney top and lit windows of each prepared house, as offsets from the
 * frame centre (the decoration anchor) of the unflipped 112×96 frame. */
const HOUSES: Record<string, { chimney: [number, number]; windows: [number, number][] }> = {
  'house-warm': { chimney: [20, -44], windows: [[-21, -11], [11, -4], [-21, 14], [-36, 10]] },
  'house-sage': { chimney: [20, -42], windows: [[-23, 13], [-12, 12], [20, 11]] },
  'house-stone': { chimney: [22, -43], windows: [[-22, -11], [-24, 11], [-6, 13], [27, 9]] },
  'house-worn': { chimney: [27, -44], windows: [[-19, 12], [-8, 10], [25, 13]] },
};

const SMOKE_DEPTH = 1530;
const SMOKE_KEY = 'env-smoke-puff';

/** A 10 px pixel-art puff: grey rim, pale body, bright top-left; read on paving and grass alike. */
function ensureSmokeTexture(scene: Phaser.Scene): boolean {
  if (scene.textures.exists(SMOKE_KEY)) return true;
  const texture = scene.textures.createCanvas(SMOKE_KEY, 10, 10);
  if (!texture) return false;
  const context = texture.getContext();
  const rows = ['...####...', '..#hhbb#..', '.#hhbbbb#.', '#hhbbbbbs#', '#hbbbbbbs#', '#bbbbbbss#', '#bbbbbss#.', '.#bbsss#..', '..####....', '..........'];
  const colors: Record<string, string> = { '#': '#7d7972', h: '#fbf8f1', b: '#d9d5cc', s: '#aaa69e' };
  rows.forEach((row, y) => [...row].forEach((cell, x) => {
    const color = colors[cell];
    if (color) { context.fillStyle = color; context.fillRect(x, y, 1, 1); }
  }));
  texture.refresh();
  return true;
}
const DETAIL_DEPTH = -82;

/** Same flip rule as the decoration image in DemoScene.drawTerrain. */
function flipped(decoration: DecorationDefinition): boolean { return !!decoration.variant && decoration.variant % 2 === 1; }

/** Warm window light for the prepared house kit; empty for fallback art. */
export function houseWindowLights(decoration: DecorationDefinition, textureKey: string): LightSource[] {
  const house = HOUSES[textureKey];
  if (!house) return [];
  const side = flipped(decoration) ? -1 : 1;
  return house.windows.map(([dx, dy]) => ({ x: decoration.x + dx * side, y: decoration.y + dy, color: 0xffb860, radius: 24, strength: .55 }));
}

function seeded(text: string): () => number {
  let state = [...text].reduce((hash, char) => Math.imul(hash ^ char.charCodeAt(0), 16777619), 2166136261) >>> 0;
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
}


function within(rect: RectDefinition, x: number, y: number, pad: number): boolean {
  return x >= rect.x - pad && x <= rect.x + rect.width + pad && y >= rect.y - pad && y <= rect.y + rect.height + pad;
}

type Dot = (x: number, y: number, width: number, height: number, color: string) => void;
type Painter = (dot: Dot, x: number, y: number, random: () => number) => void;

const grassTuft = (dark: string, light: string): Painter => (dot, x, y, random) => {
  dot(x, y - 2, 1, 3, dark); dot(x + 2, y - 3, 1, 4, light); dot(x + 4, y - 2, 1, 3, dark);
  if (random() < .4) dot(x + 1, y - 4, 1, 2, light);
};
const flower = (petal: string, stem: string): Painter => (dot, x, y) => {
  dot(x + 1, y - 2, 1, 3, stem); dot(x, y - 3, 3, 1, petal); dot(x + 1, y - 4, 1, 3, petal); dot(x + 1, y - 3, 1, 1, '#fff2c4');
};
const pebble = (base: string, light: string, dark: string): Painter => (dot, x, y, random) => {
  const width = random() < .5 ? 3 : 2;
  dot(x, y, width, 2, base); dot(x, y, 1, 1, light); dot(x, y + 2, width, 1, dark);
};
const leaf = (colors: string[]): Painter => (dot, x, y, random) => {
  const color = colors[Math.floor(random() * colors.length)]!;
  if (random() < .5) { dot(x, y, 2, 1, color); dot(x + 1, y + 1, 2, 1, color); }
  else { dot(x + 1, y, 1, 2, color); dot(x, y + 1, 2, 1, color); }
};
const mushroom: Painter = (dot, x, y) => {
  dot(x + 1, y - 1, 1, 2, '#e8dcc0'); dot(x, y - 3, 3, 2, '#b8432f'); dot(x + 1, y - 3, 1, 1, '#f4e6c8');
};
const reed = (dark: string, light: string, tip: string): Painter => (dot, x, y, random) => {
  const tall = 5 + Math.floor(random() * 4);
  dot(x, y - tall, 1, tall, dark); dot(x + 2, y - tall + 2, 1, tall - 2, light);
  if (random() < .5) dot(x, y - tall - 2, 1, 2, tip);
};
const crack = (color: string): Painter => (dot, x, y, random) => {
  let cx = x;
  for (let step = 0; step < 4 + Math.floor(random() * 4); step++) { dot(cx, y + (step % 2), 2, 1, color); cx += 2; }
};
const moss = (dark: string, light: string): Painter => (dot, x, y) => {
  dot(x, y, 4, 2, dark); dot(x + 1, y - 1, 2, 1, light); dot(x + 3, y + 1, 2, 1, light);
};

/** Weighted painter mix per zone, coloured from the zone's own ground. */
function painters(zone: ZoneDefinition): [Painter, number][] {
  // Hand-picked against each zone's terrain tiles (the zone background colour is darker than the tiles).
  const pebbles = pebble('#8f9184', '#c4c4b2', '#4a4c44');
  switch (zone.id) {
    case 'town':
      return [[grassTuft('#3e6a32', '#86b456'), 6], [flower('#ee9cc4', '#3e6a32'), 1.2], [flower('#f4d660', '#3e6a32'), 1.2],
        [flower('#c4b2f4', '#3e6a32'), .8], [flower('#f4f0e4', '#3e6a32'), .6], [pebble('#a39c86', '#d2cab0', '#5e5848'), 1.4]];
    case 'forest':
      return [[grassTuft('#1e4a2c', '#4e8c40'), 5], [leaf(['#b06a2c', '#d0923a', '#84502a', '#c0a640']), 2.6], [mushroom, .55],
        [pebbles, 1], [flower('#ece6f8', '#1e4a2c'), .6]];
    case 'ruins':
      return [[grassTuft('#24482e', '#5a8c4a'), 4], [pebbles, 2.4], [leaf(['#946e3a', '#76603a']), 1.4],
        [moss('#2c5434', '#5e9248'), 1], [mushroom, .3]];
    case 'mistlands':
      return [[grassTuft('#46564a', '#7e8e78'), 3], [pebble('#7a7a74', '#acaca4', '#3e3e3a'), 2.6], [leaf(['#76705e', '#948c76', '#56524a']), 2]];
    case 'marsh':
      return [[reed('#2c5238', '#6a9c56', '#94703e'), 3.4], [grassTuft('#2a4e38', '#5e9450'), 3], [flower('#dcf2f6', '#2a4e38'), .7],
        [moss('#2a4c36', '#5a8a48'), 1.2], [pebbles, .8]];
    case 'dungeon': case 'watchtower':
      return [[crack('#141c22'), 2], [pebble('#5e6a70', '#909ca0', '#262e34'), 3], [moss('#2c4a3a', '#46705a'), .8]];
    case 'mudcave':
      return [[crack('#1e1812'), 1.6], [pebble('#6a5c4a', '#9a8a70', '#2e261c'), 2.4], [moss('#3a3226', '#5a4a34'), 1.6]];
    default:
      return [[grassTuft('#2e5236', '#5e8c4e'), 1]];
  }
}

interface SwayProp { image: Phaser.GameObjects.Image; amplitude: number; phase: number; speed: number }

export class EnvironmentDressing {
  private readonly sway: SwayProp[] = [];
  private readonly mood: ZoneMood;
  private readonly smoke: Phaser.GameObjects.Particles.ParticleEmitter[] = [];
  private readonly owned: Phaser.GameObjects.GameObject[] = [];
  private time = 0;
  private destroyed = false;

  constructor(private readonly scene: Phaser.Scene, private readonly zone: ZoneDefinition, private readonly motion = true) {
    this.paintGround();
    this.mood = new ZoneMood(scene, zone, motion);
    if (motion) for (const fern of this.mood.ferns) {
      const grass = fern.getData('zone-mood') === 'tall-grass';
      this.sway.push({ image: fern, amplitude: grass ? 5 : 3, phase: (fern.x * .05 + fern.y * .03) % (Math.PI * 2), speed: grass ? 2.1 : 1.7 });
    }
  }

  /** Register a decoration image just created by DemoScene.drawTerrain. */
  addProp(image: Phaser.GameObjects.Image, decoration: DecorationDefinition, textureKey: string): void {
    if (this.destroyed) return;
    const tree = decoration.kind === 'tree', bush = decoration.kind === 'bush', house = decoration.kind === 'house';
    if (this.motion && (tree || bush)) {
      // Pivot at the ground so the trunk stays planted; the drawn pixels do not move at rest.
      const base = image.y + image.height * (1 - image.originY);
      image.setOrigin(.5, 1).setY(base);
      this.sway.push({ image, amplitude: tree ? 1.1 : 1.8, phase: (decoration.x * .031 + decoration.y * .017) % (Math.PI * 2),
        speed: 1.3 + ((decoration.x * 7 + decoration.y * 3) % 10) * .04 });
    }
    if (this.motion && house) this.chimney(decoration, textureKey);
  }

  update(dt: number, night = false): void {
    if (this.destroyed) return;
    this.mood.update(dt, night);
    if (!this.motion) return;
    this.time += dt;
    for (const prop of this.sway) {
      // A slow gust travels across the zone and swells the sway it passes.
      const gust = .55 + .45 * Math.sin(this.time * .45 - prop.image.x * .008);
      prop.image.setAngle(Math.sin(this.time * prop.speed + prop.phase) * prop.amplitude * gust);
    }
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.mood.destroy();
    for (const emitter of this.smoke) emitter.destroy();
    for (const object of this.owned) object.destroy();
    this.smoke.length = 0; this.owned.length = 0; this.sway.length = 0;
  }

  private chimney(decoration: DecorationDefinition, textureKey: string): void {
    const house = HOUSES[textureKey];
    if (!house || !ensureSmokeTexture(this.scene)) return;
    const side = flipped(decoration) ? -1 : 1;
    const x = decoration.x + house.chimney[0] * side, y = decoration.y + house.chimney[1];
    // Pixel puffs: about 6 px at the lip, swelling to 20 px as they thin out and drift with the wind.
    const emitter = this.scene.add.particles(x, y, SMOKE_KEY, {
      frequency: 420 + (Math.abs(decoration.x * 3 + decoration.y) % 5) * 30, lifespan: { min: 2400, max: 3200 },
      speedX: { min: 2, max: 7 }, speedY: { min: -16, max: -10 }, accelerationX: 2.5,
      scale: { start: .6, end: 2 }, alpha: { start: .9, end: 0 },
    }).setDepth(SMOKE_DEPTH);
    // Pre-warm so a zone opens with smoke already rising instead of a first puff.
    emitter.fastForward(2600);
    this.smoke.push(emitter);
  }

  /** Bake every small ground detail of the zone into one canvas texture. */
  private paintGround(): void {
    const zone = this.zone;
    const key = `env-detail-${zone.id}`;
    if (!this.scene.textures.exists(key)) {
      const texture = this.scene.textures.createCanvas(key, zone.width, zone.height);
      if (!texture) return;
      const context = texture.getContext();
      const dot: Dot = (x, y, width, height, color) => { context.fillStyle = color; context.fillRect(x, y, width, height); };
      const random = seeded(`dressing-${zone.id}`);
      const mix = painters(zone);
      const total = mix.reduce((sum, [, weight]) => sum + weight, 0);
      // Outdoors the obstacles are prop footprints already excluded below (trees, houses), so grass may grow
      // right up to them; indoors and in the marsh they are walls and pools and stay bare.
      const solid = zone.id === 'dungeon' || zone.id === 'watchtower' || zone.id === 'mudcave' || zone.id === 'marsh';
      const blocked = (x: number, y: number): boolean => zone.paths.some(rect => within(rect, x, y, 3))
        || (solid && zone.obstacles.some(rect => within(rect, x, y, 3)))
        || zone.objects.some(object => Math.abs(object.x - x) < 20 && Math.abs(object.y - y) < 22)
        || zone.decorations.some(decoration => decoration.kind === 'house'
          ? Math.abs(decoration.x - x) < 58 && y > decoration.y - 50 && y < decoration.y + 50
          : decoration.kind === 'water' ? Math.abs(decoration.x - x) < 80 && Math.abs(decoration.y - y) < 52
          : Math.abs(decoration.x - x) < 14 && Math.abs(decoration.y - y) < 16);
      // Keep sampling until the zone holds its share of clumps, however much of it is road or wall.
      const target = Math.min(1200, Math.round(zone.width * zone.height / 760));
      let placed = 0;
      for (let attempt = 0; attempt < target * 6 && placed < target; attempt++) {
        // Clumps read more natural than an even scatter: a few items around each seed point.
        const cx = 8 + random() * (zone.width - 16), cy = 8 + random() * (zone.height - 16);
        const clump = 1 + Math.floor(random() * 3);
        for (let item = 0; item < clump; item++) {
          const x = Math.round(cx + (random() - .5) * 18), y = Math.round(cy + (random() - .5) * 10);
          if (x < 4 || y < 6 || x > zone.width - 8 || y > zone.height - 4 || blocked(x, y)) continue;
          placed++;
          let pick = random() * total;
          const painter = mix.find(([, weight]) => (pick -= weight) <= 0)?.[0] ?? mix[0]![0];
          context.globalAlpha = .85 + random() * .15;
          painter(dot, x, y, random);
        }
      }
      context.globalAlpha = 1;
      texture.refresh();
    }
    this.owned.push(this.scene.add.image(0, 0, key).setOrigin(0).setDepth(DETAIL_DEPTH).setData('environment-detail', zone.id));
  }
}
