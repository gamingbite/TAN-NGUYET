import Phaser from 'phaser';
import type { RectDefinition, ZoneDefinition } from '../../model/types';
import { paint, type Painter } from '../TownProps';

/**
 * Presentation-only mood for the forest and the crypt (dungeon). Nothing here owns a body, input, save data or
 * gameplay timing, and every shape stays inside the accepted map: walls are shaded on their own rectangles,
 * decals sit on room floors, ferns sit on tree footprints.
 *
 * Forest: daylight shafts through the canopy that turn to faint blue moonlight at night, shimmering sun flecks
 * where they reach the ground, slow drifting canopy shade, ground mist that thickens after dark, fern clumps and
 * tall grass that sway with the wind, glowing mushroom clusters that light up at night, and fireflies by night.
 * Dungeon: raised walls (lit top rim, a brick south face, floor shadow at their foot) hung with chains, cobwebs in
 * room corners, bones, skulls, puddles, rubble, blood and claw marks on the floors, cold flickering light pools
 * under the torches, pale moonlight through ceiling cracks, creeping floor mist, a vignette that closes the dark in
 * around the view, and red eyes that open and blink out in the unlit void beyond the rooms. No glowing floor runes:
 * rings on the floor are reserved for real attack telegraphs.
 *
 * Depths: wall shading -86 (above wall tiles -88/-87, below decals), floor decals -82.2, canopy shade -80.6,
 * ferns at their ground y, shafts 1890 (under the dusk overlay 1900 and the fog 2000), embers 1902, light pools,
 * mist and eyes -80.4…-80.2 (under every actor), vignette 1950 (screen space, above the dusk overlay).
 */

const RAY_KEY = 'mood-light-shaft';
const VIGNETTE_KEY = 'mood-vignette';
const EYES_KEY = 'mood-eyes';
const FERN_KEY = 'mood-fern';
const GLOWSHROOM_KEY = 'mood-glowshroom';
const GRASS_KEY = 'mood-tall-grass';

function seeded(text: string): () => number {
  let state = [...text].reduce((hash, char) => Math.imul(hash ^ char.charCodeAt(0), 16777619), 2166136261) >>> 0;
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
}

const inside = (rect: RectDefinition, x: number, y: number): boolean =>
  x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height;

function shaftTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(RAY_KEY)) return;
  const width = 48, height = 256;
  const texture = scene.textures.createCanvas(RAY_KEY, width, height);
  if (!texture) return;
  const context = texture.getContext();
  // Soft across the beam, brightest high up and fading to nothing at the floor.
  const across = context.createLinearGradient(0, 0, width, 0);
  across.addColorStop(0, 'rgba(255,255,255,0)'); across.addColorStop(.5, 'rgba(255,255,255,1)'); across.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = across; context.fillRect(0, 0, width, height);
  context.globalCompositeOperation = 'destination-in';
  const along = context.createLinearGradient(0, 0, 0, height);
  along.addColorStop(0, 'rgba(0,0,0,.9)'); along.addColorStop(.55, 'rgba(0,0,0,.45)'); along.addColorStop(1, 'rgba(0,0,0,0)');
  context.fillStyle = along; context.fillRect(0, 0, width, height);
  texture.refresh();
  texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
}

function glowshroom(p: Painter): void {
  // Three pale stems with luminous teal caps, the tallest in the middle.
  const caps: [number, number, number][] = [[1, 4, 3], [4, 1, 4], [8, 5, 3]];
  for (const [x, y, width] of caps) {
    p.rect(x + Math.floor(width / 2), y + 2, 1, 8 - y, '#d8e6dc');
    p.rect(x, y, width, 2, '#5fd8c8').rect(x, y, width, 1, '#b8fff0').px(x + width - 1, y + 1, '#2f9a96');
  }
  p.rect(1, 10, 10, 1, '#2f5e34');
}

function tallGrass(p: Painter): void {
  const blades: [number, number, string][] = [[1, 6, '#3e7438'], [3, 9, '#4a8a3e'], [5, 11, '#6aa84a'], [7, 8, '#4a8a3e'], [9, 6, '#3e7438']];
  for (const [x, height, color] of blades) {
    for (let step = 0; step < height; step++) p.px(x + (step > height - 3 ? (x < 5 ? -1 : x > 5 ? 1 : 0) : 0), 12 - step, color);
  }
  p.px(5, 1, '#9ad06a').px(3, 3, '#86c25a').px(7, 4, '#86c25a');
}

function fern(p: Painter): void {
  const fronds: [number, number, number][] = [[-1, -.5, 7], [-.55, -1, 8], [.05, -1, 9], [.6, -.95, 8], [1, -.45, 7]];
  for (const [dx, dy, length] of fronds) {
    for (let step = 0; step <= length; step++) {
      const x = Math.round(9 + dx * step), y = Math.round(13 + dy * step);
      p.px(x, y, step > length - 2 ? '#86c25a' : '#4a8a3e');
      if (step > 1 && step < length) {
        // Leaflets on both sides of the rib, light on top, dark underneath.
        p.px(x + Math.round(-dy), y + Math.round(dx), step % 2 ? '#2f5e34' : '#3e7438');
        p.px(x - Math.round(-dy), y - Math.round(dx), step % 2 ? '#6aa84a' : '#4a8a3e');
      }
    }
  }
  p.rect(8, 12, 3, 2, '#2f5e34');
}

export class ZoneMood {
  private readonly owned: Phaser.GameObjects.GameObject[] = [];
  private readonly shafts: { image: Phaser.GameObjects.Image; phase: number; base: number; indoor?: boolean }[] = [];
  private readonly pools: { image: Phaser.GameObjects.Image; phase: number; size: number }[] = [];
  private readonly mists: { image: Phaser.GameObjects.Image; x: number; y: number; phase: number }[] = [];
  private readonly eyes: { image: Phaser.GameObjects.Image; next: number; open: number; scale: number }[] = [];
  private vignette: Phaser.GameObjects.Image | null = null;
  /** Forest night grade: a blue multiply wash under the dusk overlay so glows and fireflies stand out. */
  private grade: Phaser.GameObjects.Image | null = null;
  private readonly flecks: { image: Phaser.GameObjects.Image; phase: number; base: number }[] = [];
  private readonly glows: { image: Phaser.GameObjects.Image; phase: number }[] = [];
  private fireflies: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private readonly shades: { image: Phaser.GameObjects.Image; x: number; y: number; phase: number }[] = [];
  private readonly emitters: Phaser.GameObjects.Particles.ParticleEmitter[] = [];
  /** Ferns registered with the caller's sway list. */
  readonly ferns: Phaser.GameObjects.Image[] = [];
  private time = 0;
  private daylight = -1;
  private destroyed = false;

  constructor(private readonly scene: Phaser.Scene, private readonly zone: ZoneDefinition, private readonly motion: boolean) {
    if (zone.id === 'forest') this.forest();
    if (zone.id === 'dungeon') this.dungeon();
  }

  update(dt: number, night: boolean): void {
    if (this.destroyed) return;
    this.time += dt;
    // Shafts ease in and out with the day instead of popping.
    const target = night ? 0 : 1;
    this.daylight = this.daylight < 0 ? target : this.daylight + (target - this.daylight) * Math.min(1, dt * 1.5);
    for (const shaft of this.shafts) {
      const pulse = this.motion ? .75 + .25 * Math.sin(this.time * .35 + shaft.phase) : 1;
      if (shaft.indoor) { shaft.image.setAlpha(shaft.base * pulse); continue; }
      // Outdoors the beam never switches off: warm sun by day eases into a thin blue moonbeam at night.
      const light = .3 + .7 * this.daylight;
      shaft.image.setAlpha(shaft.base * pulse * light).setTint(this.daylight > .5 ? 0xfff1c4 : 0xa8c4ff);
    }
    for (const fleck of this.flecks) {
      const shimmer = this.motion ? .65 + .35 * Math.sin(this.time * 1.9 + fleck.phase) * Math.sin(this.time * .7 + fleck.phase * 3) : 1;
      fleck.image.setAlpha(fleck.base * shimmer * this.daylight);
    }
    for (const glow of this.glows) {
      const pulse = this.motion ? .8 + .2 * Math.sin(this.time * 1.4 + glow.phase) : 1;
      glow.image.setAlpha((.12 + .5 * (1 - this.daylight)) * pulse);
    }
    if (this.fireflies) this.fireflies.emitting = this.daylight < .5;
    // Screen-space images: camera zoom scales them about the view centre, so size them to the unzoomed view.
    const camera = this.scene.cameras.main;
    for (const screen of [this.vignette, this.grade]) {
      screen?.setPosition(camera.width / 2, camera.height / 2).setDisplaySize(camera.width / camera.zoom + 4, camera.height / camera.zoom + 4);
    }
    this.grade?.setAlpha(.5 * (1 - this.daylight)).setVisible(this.daylight < .99);
    for (const pool of this.pools) {
      // Irregular flicker: two detuned waves, so the cold flames never pulse in step.
      const flicker = this.motion ? .82 + Math.sin(this.time * 7.3 + pool.phase) * .08 + Math.sin(this.time * 12.9 + pool.phase * 2) * .06 : 1;
      pool.image.setAlpha(.52 * flicker).setDisplaySize(pool.size * (.97 + flicker * .03), pool.size * .62 * (.97 + flicker * .03));
    }
    if (!this.motion) return;
    for (const mist of this.mists) {
      const t = this.time * .07 + mist.phase;
      const thick = this.zone.id === 'forest' ? .05 + .09 * (1 - this.daylight) : .1;
      mist.image.setPosition(mist.x + Math.sin(t) * 60, mist.y + Math.sin(t * 1.7) * 10).setAlpha(thick + Math.sin(t * 2.3) * .03);
    }
    for (const eye of this.eyes) {
      // Closed most of the time; now and then a pair fades open, blinks once and fades away.
      if (eye.open <= 0 && this.time >= eye.next) eye.open = 3.2;
      if (eye.open > 0) {
        eye.open -= Math.min(dt, .1);
        const age = 3.2 - eye.open;
        const fade = Math.min(1, age / .8, Math.max(0, eye.open) / .8);
        const blink = age > 1.5 && age < 1.62 ? .15 : 1;
        eye.image.setAlpha(.85 * fade).setScale(eye.scale, eye.scale * blink);
        if (eye.open <= 0) { eye.image.setAlpha(0); eye.next = this.time + 5 + Math.random() * 9; }
      }
    }
    for (const shade of this.shades) {
      const t = this.time * .05 + shade.phase;
      shade.image.setPosition(shade.x + Math.sin(t) * 40, shade.y + Math.sin(t * 1.3) * 14);
    }
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    for (const emitter of this.emitters) emitter.destroy();
    for (const object of this.owned) object.destroy();
    this.owned.length = 0; this.emitters.length = 0; this.shafts.length = 0; this.shades.length = 0; this.ferns.length = 0;
    this.pools.length = 0; this.mists.length = 0; this.eyes.length = 0; this.vignette = null; this.grade = null;
    this.flecks.length = 0; this.glows.length = 0; this.fireflies = null;
  }

  private forest(): void {
    const zone = this.zone, random = seeded('mood-forest');
    shaftTexture(this.scene);
    // Daylight shafts slanting in from the upper left through gaps in the canopy.
    for (let index = 0; index < 7; index++) {
      const x = 90 + (index + random() * .6) * (zone.width - 160) / 7, y = 60 + random() * (zone.height - 260);
      const image = this.scene.add.image(x, y, RAY_KEY).setOrigin(.5, 0).setAngle(-24 + random() * 8)
        .setDisplaySize(44 + random() * 30, 220 + random() * 80).setBlendMode(Phaser.BlendModes.ADD)
        .setTint(0xfff1c4).setDepth(1890).setAlpha(0).setData('zone-mood', 'light-shaft');
      this.owned.push(image);
      this.shafts.push({ image, phase: random() * Math.PI * 2, base: .26 + random() * .12 });
    }
    // Canopy shade: large soft blotches drifting slowly over the floor.
    if (this.scene.textures.exists('fx-shadow')) {
      for (let index = 0; index < 9; index++) {
        const x = random() * zone.width, y = random() * zone.height;
        const image = this.scene.add.image(x, y, 'fx-shadow').setDisplaySize(130 + random() * 90, 60 + random() * 40)
          .setAlpha(.5).setDepth(-80.6).setData('zone-mood', 'canopy-shade');
        this.owned.push(image);
        this.shades.push({ image, x, y, phase: random() * Math.PI * 2 });
      }
    }
    // Sun flecks: shimmering warm spots where each shaft reaches the floor, a few more scattered under the canopy.
    const open = (x: number, y: number): boolean => x > 8 && y > 8 && x < zone.width - 8 && y < zone.height - 8
      && !zone.obstacles.some(rect => inside(rect, x, y));
    if (this.scene.textures.exists('fx-glow')) {
      const feet = this.shafts.map(shaft => {
        const angle = Phaser.Math.DegToRad(shaft.image.angle), length = shaft.image.displayHeight * .85;
        return { x: shaft.image.x - Math.sin(angle) * length, y: shaft.image.y + Math.cos(angle) * length };
      });
      const spots = [...feet.flatMap(foot => [0, 1, 2].map(() => ({ x: foot.x + (random() - .5) * 50, y: foot.y + (random() - .5) * 24 }))),
        ...Array.from({ length: 10 }, () => ({ x: random() * zone.width, y: random() * zone.height }))];
      for (const spot of spots.filter(candidate => open(candidate.x, candidate.y))) {
        const size = 14 + random() * 22;
        const image = this.scene.add.image(spot.x, spot.y, 'fx-glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffe7a0)
          .setDisplaySize(size, size * .55).setDepth(-80.5).setAlpha(0).setData('zone-mood', 'sun-fleck');
        this.owned.push(image); this.flecks.push({ image, phase: random() * Math.PI * 2, base: .22 + random() * .16 });
      }
      // Ground mist banks drifting between the trees.
      for (let index = 0; index < 8; index++) {
        const x = random() * zone.width, y = random() * zone.height;
        const image = this.scene.add.image(x, y, 'fx-glow').setTint(0xc4dcd0).setDisplaySize(170 + random() * 90, 44 + random() * 22)
          .setDepth(-80.3).setAlpha(.05).setData('zone-mood', 'floor-mist');
        this.owned.push(image); this.mists.push({ image, x, y, phase: random() * Math.PI * 2 });
      }
    }
    // Glowing mushroom clusters at the foot of trees and rocks; their teal glow wakes as night falls.
    paint(this.scene, GLOWSHROOM_KEY, 13, 13, glowshroom);
    const hosts = zone.decorations.filter(decoration => decoration.kind === 'tree' || decoration.kind === 'rock');
    let shrooms = 0;
    for (const host of hosts) {
      if (shrooms >= 12 || random() < .55) continue;
      const x = host.x + (random() < .5 ? -1 : 1) * (10 + Math.round(random() * 6)), y = host.y + (host.kind === 'tree' ? 30 : 12);
      if (zone.paths.some(rect => inside(rect, x, y - 3))) continue;
      const image = this.scene.add.image(x, y, GLOWSHROOM_KEY).setOrigin(.5, 1).setDepth(y).setData('zone-mood', 'glow-shroom');
      this.owned.push(image);
      if (this.scene.textures.exists('fx-glow')) {
        const glow = this.scene.add.image(x, y - 5, 'fx-glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0x6ff0d8)
          .setDisplaySize(46, 30).setDepth(1901).setAlpha(.12).setData('zone-mood', 'shroom-glow');
        this.owned.push(glow); this.glows.push({ image: glow, phase: random() * Math.PI * 2 });
      }
      shrooms++;
    }
    // Tall grass clumps in the open, off the trails, swaying with the ferns.
    paint(this.scene, GRASS_KEY, 12, 14, tallGrass);
    for (let attempt = 0, placed = 0; attempt < 300 && placed < 46; attempt++) {
      const x = Math.round(random() * zone.width), y = Math.round(random() * zone.height);
      if (!open(x, y) || zone.paths.some(rect => inside({ x: rect.x - 6, y: rect.y - 6, width: rect.width + 12, height: rect.height + 12 }, x, y))
        || zone.decorations.some(decoration => Math.abs(decoration.x - x) < 16 && Math.abs(decoration.y - y) < 20)
        || zone.objects.some(object => Math.abs(object.x - x) < 22 && Math.abs(object.y - y) < 22)) continue;
      const image = this.scene.add.image(x, y, GRASS_KEY).setOrigin(.5, 1).setFlipX(random() < .5).setDepth(y).setData('zone-mood', 'tall-grass');
      this.owned.push(image); this.ferns.push(image);
      placed++;
    }
    // Fireflies by night: a few blinking motes drifting in the view, above the dusk overlay.
    if (this.motion && this.scene.textures.exists('fx-mote')) {
      const camera = this.scene.cameras.main;
      this.fireflies = this.scene.add.particles(0, 0, 'fx-mote', {
        x: { onEmit: () => camera.worldView.x + Math.random() * Math.max(1, camera.worldView.width) },
        y: { onEmit: () => camera.worldView.y + Math.random() * Math.max(1, camera.worldView.height) },
        lifespan: { min: 3000, max: 5200 }, frequency: 180, maxAliveParticles: 22, emitting: false,
        speedX: { min: -10, max: 10 }, speedY: { min: -8, max: 6 }, scale: { min: .45, max: .75 }, tint: [0xe0ff7a, 0xc8f060, 0xfff3a0],
        alpha: { onUpdate: (particle: Phaser.GameObjects.Particles.Particle, _key: string, t: number) =>
          Math.sin(t * Math.PI) * (.55 + .45 * Math.sin(t * 40 + particle.x)) },
        blendMode: Phaser.BlendModes.ADD,
      }).setDepth(1902).setData('zone-mood', 'fireflies');
      this.emitters.push(this.fireflies);
    }
    // A gentle vignette by day and night, and a moonlit blue wash that deepens after dusk.
    this.addVignette(.55);
    if (!this.scene.textures.exists('mood-solid')) {
      const texture = this.scene.textures.createCanvas('mood-solid', 4, 4);
      if (texture) { const context = texture.getContext(); context.fillStyle = '#fff'; context.fillRect(0, 0, 4, 4); texture.refresh(); }
    }
    if (this.scene.textures.exists('mood-solid')) {
      this.grade = this.scene.add.image(0, 0, 'mood-solid').setScrollFactor(0).setTint(0x2c3f72).setBlendMode(Phaser.BlendModes.MULTIPLY)
        .setDepth(1895).setAlpha(0).setVisible(false).setData('zone-mood', 'night-grade');
      this.owned.push(this.grade);
    }
    // Ferns at the base of every tree, either side of the trunk footprint, never on a path.
    paint(this.scene, FERN_KEY, 19, 15, fern);
    for (const tree of zone.decorations.filter(decoration => decoration.kind === 'tree')) {
      for (const side of [-1, 1]) {
        if (random() < .3) continue;
        const x = tree.x + side * (13 + Math.round(random() * 4)), y = tree.y + 32;
        if (zone.paths.some(rect => inside(rect, x, y - 4))) continue;
        const image = this.scene.add.image(x, y, FERN_KEY).setOrigin(.5, 1).setFlipX(side < 0).setDepth(y)
          .setData('zone-mood', 'fern');
        this.owned.push(image); this.ferns.push(image);
      }
    }
  }

  private dungeonLight(random: () => number, floor: (x: number, y: number) => boolean, wall: (x: number, y: number) => boolean): void {
    const zone = this.zone, scene = this.scene;
    // Cold light pools spilling on the floor under each torch (the actors stay unlit above them).
    if (scene.textures.exists('fx-glow')) {
      for (const torch of zone.decorations.filter(decoration => decoration.kind === 'torch')) {
        const size = 160 + random() * 40;
        const image = scene.add.image(torch.x, torch.y + 10, 'fx-glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0x6ad8f0)
          .setDisplaySize(size, size * .62).setDepth(-80.4).setAlpha(.52).setData('zone-mood', 'torch-pool');
        this.owned.push(image); this.pools.push({ image, phase: random() * 10, size });
      }
      // Creeping mist over the room floors.
      for (let index = 0; index < 10; index++) {
        const rect = zone.paths[index % zone.paths.length]!;
        const x = rect.x + random() * rect.width, y = rect.y + random() * rect.height;
        const image = scene.add.image(x, y, 'fx-glow').setTint(0x7f9aa8).setDisplaySize(150 + random() * 90, 46 + random() * 26)
          .setDepth(-80.3).setAlpha(.1).setData('zone-mood', 'floor-mist');
        this.owned.push(image); this.mists.push({ image, x, y, phase: random() * Math.PI * 2 });
      }
    }
    // Pale moonlight falling through cracks in the vault onto three rooms.
    shaftTexture(scene);
    for (const rect of zone.paths.filter(path => path.width >= 200).slice(0, 3)) {
      const x = rect.x + rect.width * (.3 + random() * .4), y = rect.y - 40;
      const image = scene.add.image(x, y, RAY_KEY).setOrigin(.5, 0).setAngle(-14 + random() * 10).setDisplaySize(58 + random() * 20, rect.height * .95)
        .setBlendMode(Phaser.BlendModes.ADD).setTint(0xbcd4ff).setDepth(1890).setAlpha(0).setData('zone-mood', 'moon-shaft');
      this.owned.push(image); this.shafts.push({ image, phase: random() * Math.PI * 2, base: .36, indoor: true });
    }
    // Eyes in the void: unlit stretches outside every room and wall.
    if (!scene.textures.exists(EYES_KEY)) {
      const texture = scene.textures.createCanvas(EYES_KEY, 13, 5);
      if (texture) {
        const context = texture.getContext();
        for (const x of [0, 8]) {
          context.fillStyle = 'rgba(160,20,24,.6)'; context.fillRect(x, 1, 5, 3); context.fillRect(x + 1, 0, 3, 5);
          context.fillStyle = '#ff3b30'; context.fillRect(x + 1, 1, 3, 3);
          context.fillStyle = '#ffd2a0'; context.fillRect(x + 2, 2, 1, 1);
        }
        texture.refresh();
      }
    }
    const void_ = (x: number, y: number): boolean => !floor(x, y) && !wall(x, y)
      && [[-20, 0], [20, 0], [0, -14], [0, 14]].every(([dx, dy]) => !floor(x + dx!, y + dy!) && !wall(x + dx!, y + dy!));
    let eyes = 0;
    for (let attempt = 0; attempt < 400 && eyes < 6; attempt++) {
      const x = 20 + random() * (zone.width - 40), y = 20 + random() * (zone.height - 40);
      if (!void_(x, y)) continue;
      const image = scene.add.image(Math.round(x), Math.round(y), EYES_KEY).setDepth(-80.2).setAlpha(0)
        .setScale(random() < .5 ? 1.3 : 1).setData('zone-mood', 'void-eyes');
      this.owned.push(image); this.eyes.push({ image, next: 1 + random() * 8, open: 0, scale: image.scaleX });
      eyes++;
    }
    // The dark closes in around the view.
    this.addVignette(1);
  }

  /** Screen-space darkening towards the view edges; strength scales its opacity. */
  private addVignette(strength: number): void {
    const scene = this.scene;
    if (!scene.textures.exists(VIGNETTE_KEY)) {
      const size = 256, texture = scene.textures.createCanvas(VIGNETTE_KEY, size, size);
      if (texture) {
        const context = texture.getContext();
        const gradient = context.createRadialGradient(size / 2, size / 2, size * .17, size / 2, size / 2, size * .68);
        gradient.addColorStop(0, 'rgba(2,4,8,0)'); gradient.addColorStop(.5, 'rgba(2,4,8,.5)'); gradient.addColorStop(1, 'rgba(1,2,5,.93)');
        context.fillStyle = gradient; context.fillRect(0, 0, size, size);
        texture.refresh(); texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
      }
    }
    if (scene.textures.exists(VIGNETTE_KEY)) {
      this.vignette = scene.add.image(0, 0, VIGNETTE_KEY).setScrollFactor(0).setDepth(1950).setAlpha(strength).setData('zone-mood', 'vignette');
      this.owned.push(this.vignette);
    }
  }

  private dungeon(): void {
    const zone = this.zone, random = seeded('mood-dungeon');
    const wall = (x: number, y: number): boolean => zone.obstacles.some(rect => inside(rect, x, y));
    const floor = (x: number, y: number): boolean => !wall(x, y) && zone.paths.some(rect => inside(rect, x, y));
    // Raised walls: shading drawn per 4 px segment so joins between overlapping wall rectangles stay seamless.
    const shading = this.scene.add.graphics().setDepth(-86).setData('zone-mood', 'wall-shading');
    this.owned.push(shading);
    for (const rect of zone.obstacles) {
      for (let x = rect.x; x < rect.x + rect.width; x += 4) {
        const w = Math.min(4, rect.x + rect.width - x);
        if (!wall(x + 1, rect.y - 2)) shading.fillStyle(0x9aa6b8, .55).fillRect(x, rect.y, w, 2);
        if (!wall(x + 1, rect.y + rect.height + 2)) {
          // South face: a short course of bricks, then a soft shadow cast onto the floor below.
          const face = Math.min(8, Math.max(4, Math.floor(rect.height / 2)));
          const top = rect.y + rect.height - face;
          shading.fillStyle(0x1a222c, .85).fillRect(x, top, w, face);
          shading.fillStyle(0x3a4656, .9).fillRect(x, top, w, 1);
          const brick = Math.floor((x - rect.x) / 4);
          if (brick % 3 === 0) shading.fillStyle(0x0c1116, .9).fillRect(x, top + 1, 1, face - 1);
          shading.fillStyle(0x0c1116, .9).fillRect(x, top + Math.floor(face / 2), w, 1);
          for (let step = 0; step < 6; step++) shading.fillStyle(0x05080b, .34 * (1 - step / 6)).fillRect(x, rect.y + rect.height + step * 2, w, 2);
        }
      }
      for (let y = rect.y; y < rect.y + rect.height; y += 4) {
        const h = Math.min(4, rect.y + rect.height - y);
        if (!wall(rect.x - 2, y + 1)) for (let step = 0; step < 3; step++) shading.fillStyle(0x05080b, .2 * (1 - step / 3)).fillRect(rect.x - 2 - step * 2, y, 2, h);
        if (!wall(rect.x + rect.width + 2, y + 1)) for (let step = 0; step < 3; step++) shading.fillStyle(0x05080b, .2 * (1 - step / 3)).fillRect(rect.x + rect.width + step * 2, y, 2, h);
      }
    }
    // Rusted chains with shackles hanging down a few south wall faces.
    let chains = 0;
    for (const rect of zone.obstacles) {
      if (rect.width < 40 || chains >= 9) continue;
      const baseY = rect.y + rect.height;
      for (let x = rect.x + 14; x < rect.x + rect.width - 10 && chains < 9; x += 34 + Math.round(random() * 40)) {
        if (wall(x, baseY + 2) || random() < .4) continue;
        const length = 6 + Math.round(random() * 5), top = baseY - Math.min(8, Math.max(4, Math.floor(rect.height / 2)));
        for (let link = 0; link < length; link++) shading.fillStyle(link % 2 ? 0x6a6458 : 0x8c8474, 1).fillRect(x, top + link, link % 2 ? 2 : 1, 1);
        shading.fillStyle(0x8c8474, 1).fillRect(x - 1, top + length, 4, 1).fillRect(x - 1, top + length + 1, 1, 2).fillRect(x + 2, top + length + 1, 1, 2);
        shading.fillStyle(0x5a3a2a, .9).fillRect(x, top + 1, 1, 1);
        chains++;
      }
    }
    // Floor decals baked into one texture.
    const key = 'mood-dungeon-floor';
    if (!this.scene.textures.exists(key)) {
      const texture = this.scene.textures.createCanvas(key, zone.width, zone.height);
      if (texture) {
        const context = texture.getContext();
        const dot = (x: number, y: number, w: number, h: number, color: string): void => { context.fillStyle = color; context.fillRect(x, y, w, h); };
        const spot = (pad: number): { x: number; y: number } | null => {
          for (let attempt = 0; attempt < 60; attempt++) {
            const x = Math.round(random() * zone.width), y = Math.round(random() * zone.height);
            if ([[0, 0], [pad, 0], [-pad, 0], [0, pad], [0, -pad]].every(([dx, dy]) => floor(x + dx!, y + dy!))
              && !zone.objects.some(object => Math.abs(object.x - x) < 24 && Math.abs(object.y - y) < 24)) return { x, y };
          }
          return null;
        };
        // Cobwebs fanning out of inner corners where a wall meets the room's top wall.
        let webs = 0;
        for (let y = 0; y < zone.height && webs < 12; y += 4) for (let x = 0; x < zone.width && webs < 12; x += 4) {
          if (!floor(x, y) || !wall(x, y - 3)) continue;
          const side = wall(x - 3, y) ? 1 : wall(x + 3, y) ? -1 : 0;
          if (!side || random() < .35) continue;
          context.strokeStyle = 'rgba(214,224,232,.42)'; context.lineWidth = 1;
          for (const [ex, ey] of [[14, 2], [12, 8], [6, 13], [1, 15]]) {
            context.beginPath(); context.moveTo(x + .5, y + .5); context.lineTo(x + .5 + ex! * side, y + .5 + ey!); context.stroke();
          }
          for (const radius of [5, 9, 13]) {
            context.beginPath();
            for (let step = 0; step <= 6; step++) {
              const angle = (step / 6) * Math.PI / 2, px = x + .5 + Math.cos(angle) * radius * side, py = y + .5 + Math.sin(angle) * radius;
              if (step === 0) context.moveTo(px, py); else context.lineTo(px, py);
            }
            context.stroke();
          }
          webs++;
        }
        const bone = (x: number, y: number): void => {
          dot(x, y, 7, 1, '#d8d2c0'); dot(x - 1, y - 1, 2, 3, '#e8e2d0'); dot(x + 6, y - 1, 2, 3, '#e8e2d0'); dot(x, y + 1, 7, 1, '#8c8676');
        };
        const skull = (x: number, y: number): void => {
          dot(x, y, 6, 5, '#e2dccb'); dot(x + 1, y + 5, 4, 2, '#cfc8b5'); dot(x + 1, y + 2, 1, 2, '#1c1e22'); dot(x + 4, y + 2, 1, 2, '#1c1e22');
          dot(x + 2, y + 5, 1, 1, '#1c1e22'); dot(x, y, 2, 1, '#fffaf0'); dot(x, y + 4, 6, 1, '#9a9382');
        };
        const puddle = (x: number, y: number): void => {
          const w = 14 + Math.round(random() * 14), h = 5 + Math.round(random() * 4);
          context.fillStyle = 'rgba(34,74,92,.7)'; context.beginPath(); context.ellipse(x, y, w / 2, h / 2, 0, 0, Math.PI * 2); context.fill();
          context.strokeStyle = 'rgba(150,210,226,.3)'; context.lineWidth = 1; context.stroke();
          context.fillStyle = 'rgba(190,236,246,.55)'; context.fillRect(x - w / 4, y - 1, w / 3, 1); context.fillRect(x + 1, y + 1, w / 5, 1);
        };
        const rubble = (x: number, y: number): void => {
          for (let index = 0; index < 5; index++) {
            const rx = x + Math.round((random() - .5) * 12), ry = y + Math.round((random() - .5) * 6), size = 2 + Math.round(random() * 2);
            dot(rx, ry, size, size - 1, '#5e6a70'); dot(rx, ry, 1, 1, '#909ca0'); dot(rx, ry + size - 1, size, 1, '#262e34');
          }
        };
        const place = (count: number, pad: number, draw: (x: number, y: number) => void): void => {
          for (let index = 0; index < count; index++) { const at = spot(pad); if (at) draw(at.x, at.y); }
        };
        const blood = (x: number, y: number): void => {
          // A dark dried splatter with satellite drops and a dragged smear.
          context.fillStyle = 'rgba(84,10,16,.62)'; context.beginPath(); context.ellipse(x, y, 5 + random() * 4, 3 + random() * 2, 0, 0, Math.PI * 2); context.fill();
          for (let drop = 0; drop < 6; drop++) dot(x + Math.round((random() - .5) * 22), y + Math.round((random() - .5) * 10), 1 + Math.round(random()), 1, 'rgba(110,16,22,.7)');
          if (random() < .6) { context.fillStyle = 'rgba(70,8,12,.4)'; context.fillRect(x + 3, y - 1, 10 + Math.round(random() * 10), 2); }
          dot(x - 2, y - 1, 2, 1, 'rgba(150,40,40,.55)');
        };
        const claws = (x: number, y: number): void => {
          for (let line = 0; line < 3; line++) for (let step = 0; step < 9; step++) {
            dot(x + step + line * 3, y + step - Math.floor(step / 3) + line, 1, 1, step % 4 === 3 ? 'rgba(10,12,16,.5)' : 'rgba(8,10,14,.8)');
            dot(x + step + line * 3 + 1, y + step - Math.floor(step / 3) + line, 1, 1, 'rgba(140,150,160,.25)');
          }
        };
        place(9, 8, bone); place(5, 8, skull); place(6, 14, puddle); place(8, 8, rubble);
        place(7, 10, blood); place(4, 12, claws);
        texture.refresh();
      }
    }
    if (this.scene.textures.exists(key)) {
      this.owned.push(this.scene.add.image(0, 0, key).setOrigin(0).setDepth(-82.2).setData('zone-mood', 'dungeon-floor'));
    }
    this.dungeonLight(random, floor, wall);
    // Embers drifting up off each cold torch flame.
    if (this.motion && this.scene.textures.exists('fx-mote')) {
      for (const torch of zone.decorations.filter(decoration => decoration.kind === 'torch')) {
        const emitter = this.scene.add.particles(torch.x, torch.y - 16, 'fx-mote', {
          frequency: 260, lifespan: { min: 700, max: 1300 }, speedX: { min: -6, max: 6 }, speedY: { min: -26, max: -12 },
          scale: { start: .5, end: 0 }, alpha: { start: .95, end: 0 }, tint: [0x9fe8ff, 0xd8f8ff, 0x6fc4cf],
          blendMode: Phaser.BlendModes.ADD, maxAliveParticles: 6,
        }).setDepth(1902);
        this.emitters.push(emitter);
      }
    }
  }
}
