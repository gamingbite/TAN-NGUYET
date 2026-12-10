import type Phaser from 'phaser';
import type { ZoneDefinition } from '../model/types';
import { BALANCE } from '../runtime/balance';
import { getProfessionAmbientKey } from './WorldExpansionArt';
import { PENNANT_COLORS, TOWN_PROP_KEYS, ensurePennantTexture, ensureSignTexture, ensureTownPropTextures } from './TownProps';

/** Town-only art. Coordinates are ground anchors; no body, interaction or save.
 * The existing map owns every road, obstacle and gameplay object. */
export const TOWN_LAMPS = [
  { x: 420, y: 201 }, { x: 541, y: 201 }, { x: 366, y: 370 },
  { x: 632, y: 468 }, { x: 242, y: 445 }, { x: 813, y: 203 },
] as const;

export interface TownVisuals {
  update(elapsedSeconds: number): void;
  destroy(): void;
}

export function createTownVisuals(scene: Phaser.Scene, zone: ZoneDefinition, initialTime = 0): TownVisuals {
  if (zone.id !== 'town') return { update: () => undefined, destroy: () => undefined };
  const owned: Phaser.GameObjects.GameObject[] = [];
  const lights: { graphic: Phaser.GameObjects.Graphics; x: number; y: number }[] = [];
  let lastEffectTick = -1;
  let destroyed = false;
  const graphic = (name: string, depth: number): Phaser.GameObjects.Graphics => {
    const item = scene.add.graphics().setDepth(depth).setData('town-visual', name);
    owned.push(item);
    return item;
  };
  // Bake the many static paving clusters once, then render a single nearest
  // texture. It is shared across zone restarts; no per-frame ground geometry.
  const forgePaving = scene.textures.exists('art-source-terrain-tiles-forge-v2') && scene.textures.exists('tile-cobble');
  const pavingKey = forgePaving ? 'town-paving-forge-v2' : 'town-paving-p0';
  if (!scene.textures.exists(pavingKey)) {
  const ground = scene.make.graphics({ x: 0, y: 0 });
  const onRoad = (x: number, y: number): boolean => zone.paths.some(path =>
    x >= path.x && x < path.x + path.width && y >= path.y && y < path.y + path.height);

  // A single paving surface over the union of the original roads. Quiet large
  // stones replace the busy repeating texture without changing walkable space.
  for (let y = 16; y < zone.height - 16; y += 8) for (let x = 16; x < zone.width - 16; x += 8) {
    if (!onRoad(x + 4, y + 4)) continue;
    const tone = ((x / 8) * 7 + (y / 8) * 3) % 5;
    if (!forgePaving) {
      ground.fillStyle(tone === 0 ? 0xb5aa8e : tone === 1 ? 0x8e8c79 : 0xa19a80, .68).fillRect(x, y, 8, 8);
      ground.fillStyle(0xd6c8a1, .18).fillRect(x + 1, y + 1, 6, 1);
      ground.fillStyle(0x674533, .15).fillRect(x, y + 7, 8, 1);
    }
    // Curb only at outside edges: overlapping path rectangles have no seams.
    ground.fillStyle(0x586579, .6);
    if (!onRoad(x + 4, y - 4)) ground.fillRect(x, y, 8, 2);
    if (!onRoad(x + 4, y + 12)) ground.fillRect(x, y + 6, 8, 2);
    if (!onRoad(x - 4, y + 4)) ground.fillRect(x, y, 2, 8);
    if (!onRoad(x + 12, y + 4)) ground.fillRect(x + 6, y, 2, 8);
  }

  // Flat octagonal plaza. The mosaic is made of hard 2 px clusters, never a
  // fountain/blocker. Spawn (480,400) and all approaches remain open.
  const cx = 488, cy = 350;
  for (let dy = -64; dy <= 64; dy += 4) for (let dx = -80; dx <= 80; dx += 4) {
    const edge = Math.max(Math.abs(dx) / 80, Math.abs(dy) / 64, (Math.abs(dx) + Math.abs(dy)) / 112);
    if (edge > 1) continue;
    const border = edge > .91 || edge > .77 && edge < .82;
    ground.fillStyle(border ? 0x674533 : (dx / 4 + dy / 4) % 3 === 0 ? 0xb4b19b : 0xa4a58f, border ? .85 : .9).fillRect(cx + dx, cy + dy, 4, 4);
    if (edge > .94) ground.fillStyle(0xd6ac59, .65).fillRect(cx + dx, cy + dy, 3, 2);
  }
  for (let dy = -28; dy <= 28; dy += 2) for (let dx = -28; dx <= 28; dx += 2) {
    const outer = dx * dx + dy * dy <= 28 * 28;
    const inner = (dx - 12) ** 2 + (dy + 5) ** 2 < 24 * 24;
    if (outer && !inner) ground.fillStyle(dy < 0 ? 0xd6ac59 : 0x877c61, .9).fillRect(cx + dx, cy + dy, 2, 2);
  }
  ground.fillStyle(0x586579, .65).fillRect(cx - 3, cy - 25, 4, 16).fillRect(cx - 3, cy + 9, 4, 16);
  // Four diamond inlays make the centre readable from every approach.
  for (const [x, y] of [[cx, cy - 47], [cx, cy + 47], [cx - 60, cy], [cx + 60, cy]]) {
    for (let row = -3; row <= 3; row++) ground.fillStyle(0xd6ac59, .55).fillRect(x - (3 - Math.abs(row)) * 2, y + row * 2, (3 - Math.abs(row)) * 4 + 2, 2);
  }
  const detailsKey = forgePaving ? `${pavingKey}-details` : pavingKey;
  ground.generateTexture(detailsKey, zone.width, zone.height);
  ground.destroy();
  if (forgePaving) {
    // Repeat prepared native cobble through the union of the original roads.
    // A single cache keeps joins, curbs and plaza below actors without adding
    // bodies, map rectangles or per-frame geometry.
    const canvas = document.createElement('canvas');
    canvas.width = zone.width; canvas.height = zone.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Không tạo được canvas đường lát đá.');
    context.imageSmoothingEnabled = false;
    context.save();
    context.beginPath();
    for (const path of zone.paths) context.rect(path.x, path.y, path.width, path.height);
    context.clip();
    const nativeTile = scene.textures.get('tile-cobble').getSourceImage() as HTMLCanvasElement | HTMLImageElement;
    const pattern = context.createPattern(nativeTile, 'repeat');
    if (pattern) {
      context.fillStyle = pattern; context.globalAlpha = .68;
      context.fillRect(0, 0, zone.width, zone.height);
    }
    context.restore();
    context.drawImage(scene.textures.get(detailsKey).getSourceImage() as HTMLCanvasElement | HTMLImageElement, 0, 0);
    scene.textures.addCanvas(pavingKey, canvas);
  }
  // Phaser FilterMode.NEAREST = 0; keep this module importable by node tests.
  scene.textures.get(pavingKey).setFilter(0);
  }
  owned.push(scene.add.image(0, 0, pavingKey).setOrigin(0).setDepth(-83).setData('town-visual', 'paving'));

  // Shaded pixel-art furniture (TownProps.ts) replaces the earlier flat blocks at the same ground anchors and
  // depths; every prop stays scenery with no body or input. A soft contact shadow grounds each one.
  ensureTownPropTextures(scene);
  const prop = (name: string, key: string, x: number, bottom: number, depth: number, shadow = .8): Phaser.GameObjects.Image => {
    const item = scene.add.image(x, bottom, key).setOrigin(.5, 1).setDepth(depth).setData('town-visual', name);
    owned.push(item);
    if (shadow > 0 && scene.textures.exists('fx-shadow')) {
      const width = Math.max(10, item.width * shadow);
      owned.push(scene.add.image(x, bottom - 2, 'fx-shadow').setDisplaySize(width, Math.max(5, width * .32))
        .setDepth(-80.5).setAlpha(.75).setData('town-visual', `${name}-shadow`));
    }
    return item;
  };

  const lamp = (x: number, y: number): void => {
    prop('lantern', TOWN_PROP_KEYS.lamp, x, y + 1, y + 46, .7);
    lights.push({ graphic: graphic('lantern-light', -81), x, y });
  };
  for (const { x, y } of TOWN_LAMPS) lamp(x, y);

  const sign = (x: number, y: number, text: string, color: number, width = 64): void => {
    prop('sign', ensureSignTexture(scene, width, color), x, y + 3, y + 47, 0);
    const label = scene.add.text(x, y - 8, text, { fontFamily: 'Segoe UI, sans-serif', fontSize: '12px', fontStyle: 'bold', color: '#f4eed9', stroke: '#171c2b', strokeThickness: 2 })
      .setOrigin(.5).setResolution(2).setDepth(y + 48).setData('town-visual', 'sign-text');
    owned.push(label);
  };
  sign(620, 276, 'CHỢ', 0xd6ac59, 40);
  sign(171, 445, 'LÒ RÈN', 0xf2bd70);
  sign(772, 180, 'GIẢ KIM', 0x6fc4cf);
  sign(510, 544, 'QUÁN TRỌ', 0xd6ac59, 80);

  // Market annex fits the narrow grass pocket beyond the residents' loop.
  // Reuse the existing full-size merchant stall; these are supporting wares.
  prop('market-wares', TOWN_PROP_KEYS.stall, 682, 394, 436, .85);
  const crate = (x: number, y: number, apples = false): void => {
    prop('goods-crate', apples ? TOWN_PROP_KEYS.crateApples : TOWN_PROP_KEYS.crate, x, y + 2, y + 46);
  };
  crate(580, 281, true); crate(653, 281, true);
  for (const x of [568, 665]) prop('market-baskets', TOWN_PROP_KEYS.sacks, x, 283, 328);
  // Garland: a rope sagging between the stalls and pennants that flutter on it.
  const rope = graphic('market-pennants', 325);
  const ropeY = (x: number): number => 256 + Math.round(4 * (1 - ((x - 613) / 50) ** 2));
  for (let x = 563; x <= 663; x++) rope.fillStyle(0x674533).fillRect(x, ropeY(x), 1, 1);
  rope.fillStyle(0xd6ac59).fillRect(562, 255, 2, 2).fillRect(662, 255, 2, 2);
  const pennants: Phaser.GameObjects.Image[] = [];
  for (let i = 0; i < 8; i++) {
    const [color, light, dark] = PENNANT_COLORS[i % PENNANT_COLORS.length]!;
    const x = 569 + i * 12;
    const item = scene.add.image(x, ropeY(x), ensurePennantTexture(scene, color, light, dark)).setOrigin(.5, .08).setDepth(325)
      .setData('town-visual', 'market-pennant');
    owned.push(item); pennants.push(item);
  }

  // Forge annex: equipment on the grass beside the workshop, not on its
  // approach from the road. All weapons are painted scenery, never loot.
  prop('forge-rack', TOWN_PROP_KEYS.rack, 251, 438, 482, .7);
  prop('forge-barrel', TOWN_PROP_KEYS.barrel, 126, 503, 548);
  const forgeLight = graphic('forge-light', -80);
  const forgeSparks = graphic('forge-sparks', 510);
  const ambientSprite = (kind: 'forge' | 'alchemy', x: number, y: number, depth: number): Phaser.GameObjects.Image | undefined => {
    if (![0, 1].every(frame => scene.textures.exists(getProfessionAmbientKey(kind, frame / 5)))) return undefined;
    const item = scene.add.image(x, y, getProfessionAmbientKey(kind, initialTime)).setOrigin(.5, 1).setDepth(depth)
      .setData('town-visual', `profession-${kind}-ambient`).setData('profession-ambient', kind);
    owned.push(item);
    return item;
  };
  // These two-frame raster loops dress the existing furnace/cauldron. They
  // do not imply a worker route, crafting input or NPC activity simulation.
  const forgeFlame = ambientSprite('forge', 186, 466, 510);

  prop('alchemy-tray', TOWN_PROP_KEYS.potions, 806, 213, 257);
  const alchemyLight = graphic('alchemy-rune', -80);
  const alchemyMist = graphic('alchemy-mist', 254);
  const alchemyVapor = ambientSprite('alchemy', 761, 205, 254);

  prop('inn-bench', TOWN_PROP_KEYS.bench, 580, 537, 580, .9);
  crate(545, 550);
  const welcome = graphic('inn-welcome', -82);
  welcome.fillStyle(0x674533, .8).fillRect(495, 560, 30, 12);
  welcome.fillStyle(0xd6ac59, .65).fillRect(497, 561, 26, 1).fillRect(497, 570, 26, 1);
  welcome.fillStyle(0x8778c6, .45).fillRect(500, 564, 20, 4);

  // East gate stays beside the original portal (916,320). Two side piers,
  // never a crossbar across the street or a new collision rectangle.
  for (const y of [278, 376]) {
    prop('east-gate-pier', TOWN_PROP_KEYS.gatePier, 932, y + 1, y + 46, .8);
    lights.push({ graphic: graphic('lantern-light', -81), x: 932, y });
  }
  sign(887, 281, 'RỪNG →', 0x8fd5a3, 74);
  const threshold = graphic('east-threshold', -82);
  for (let row = 0; row < 8; row++) {
    threshold.fillStyle(row % 2 ? 0x586579 : 0xa0abb4, .5).fillRect(907, 288 + row * 8, 8, 7);
    threshold.fillStyle(0xd6ac59, .55).fillRect(915, 288 + row * 8, 2, 7);
  }
  // Ground inlays keep the outgoing lane legible without creating a second
  // interactive marker that could be confused with the real exit.
  threshold.fillStyle(0xd6ac59, .4).fillRect(886, 317, 9, 3).fillRect(893, 315, 3, 7);

  const planter = (x: number, y: number, key: string): void => { prop('roadside-planter', key, x, y + 2, y + 46); };
  planter(370, 449, TOWN_PROP_KEYS.planterRed);
  planter(699, 385, TOWN_PROP_KEYS.planterGold);
  planter(904, 400, TOWN_PROP_KEYS.planterViolet);

  const art: TownVisuals = {
    update(elapsedSeconds) {
      if (destroyed) return;
      const tick = Math.floor(elapsedSeconds * 10);
      if (tick === lastEffectTick) return;
      lastEffectTick = tick;
      const night = elapsedSeconds % BALANCE.dayLength >= BALANCE.dayLength * .65;
      for (const { graphic: light, x, y } of lights) {
        const flicker = 1 + Math.sin(elapsedSeconds * 2 + x) * .06;
        light.clear().fillStyle(0xf2bd70, (night ? .11 : .025) * flicker)
          .fillRect(x - 18, y - 10, 36, 15).fillRect(x - 12, y - 15, 24, 25);
        light.fillStyle(0xf2bd70, night ? .12 : .025).fillRect(x - 7, y - 3, 14, 7);
      }
      for (const [index, pennant] of pennants.entries()) pennant.setAngle(Math.sin(elapsedSeconds * 2.6 + index * .9) * 9);
      const pulse = 1 + Math.sin(elapsedSeconds * 3) * .12;
      forgeLight.clear().fillStyle(0xf2bd70, (night ? .18 : .07) * pulse).fillRect(165, 456, 42, 28);
      forgeLight.fillStyle(0xf2bd70, night ? .16 : .06).fillRect(173, 463, 26, 15);
      forgeSparks.clear();
      forgeFlame?.setTexture(getProfessionAmbientKey('forge', elapsedSeconds));
      for (let i = 0; !forgeFlame && i < 4; i++) {
        const rise = (elapsedSeconds * 14 + i * 7) % 25;
        forgeSparks.fillStyle(i % 2 ? 0xd6ac59 : 0xf2bd70, .8 * (1 - rise / 27))
          .fillRect(185 + Math.round(Math.sin(i * 3 + elapsedSeconds) * 7), 464 - Math.round(rise), 2, 2);
      }
      alchemyLight.clear().lineStyle(1, 0x8778c6, night ? .5 : .25).strokeRect(739, 257, 34, 13);
      alchemyLight.fillStyle(0x6fc4cf, (night ? .12 : .035) * pulse).fillRect(742, 255, 28, 17);
      for (const x of [742, 755, 768]) alchemyLight.fillStyle(0x6fc4cf, .45).fillRect(x, 260, 2, 4);
      alchemyMist.clear();
      alchemyVapor?.setTexture(getProfessionAmbientKey('alchemy', elapsedSeconds));
      for (let i = 0; !alchemyVapor && i < 2; i++) {
        const rise = (elapsedSeconds * 4 + i * 8) % 16;
        alchemyMist.fillStyle(0x8fd5a3, .28 * (1 - rise / 18)).fillRect(760 + i * 3, 205 - Math.round(rise), 3, 2);
      }
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      for (const item of owned) if (item.active) item.destroy();
    },
  };
  art.update(initialTime);
  return art;
}
