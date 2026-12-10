import type Phaser from 'phaser';

/**
 * Pixel-art town furniture painted once into canvas textures: street lamp, bench, crate, barrel, grain sacks,
 * market annex stall, weapon rack, potion table and flower planter. Each prop is drawn in flat shaded shapes and
 * then gets an automatic 1 px dark outline, the same ink colour as the rest of the town art. Presentation only:
 * no body, no input, no save data. Keys are stable so zone restarts reuse the cached textures.
 */

const INK = '#171c2b';
const C = {
  ink: INK, iron: '#2a3448', ironLight: '#4c5a74', gold: '#d6ac59', goldLight: '#f4d68e', glow: '#f2bd70', glowHot: '#ffe6a8',
  glowWhite: '#fff8e2', wood: '#ae7548', woodDark: '#674533', woodLight: '#cf9862', woodDeep: '#4e3226', stone: '#586579',
  stoneLight: '#a0abb4', cream: '#e3d7b5', creamDark: '#b9a982', purple: '#8778c6', purpleLight: '#a99ae0', purpleDark: '#5f5296',
  red: '#e47770', redDark: '#ac4b46', green: '#a1bd73', greenDark: '#5b8b54', leaf: '#3f6a3a', teal: '#6fc4cf', tealLight: '#c0f0f2',
  orange: '#e3954a', orangeDark: '#b36a2c', sack: '#a8865a', sackLight: '#ccad7c', sackDark: '#7a5c3a', white: '#fffaf0', pink: '#ee9cc4',
} as const;

export type Painter = {
  rect(x: number, y: number, width: number, height: number, color: string): Painter;
  px(x: number, y: number, color: string): Painter;
};

export function paint(scene: Phaser.Scene, key: string, width: number, height: number, draw: (p: Painter) => void): void {
  if (scene.textures.exists(key)) return;
  const cells: (string | null)[] = new Array(width * height).fill(null);
  const set = (x: number, y: number, color: string): void => {
    if (x >= 0 && y >= 0 && x < width && y < height) cells[y * width + x] = color;
  };
  const painter: Painter = {
    rect(x, y, w, h, color) { for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) set(xx, yy, color); return painter; },
    px(x, y, color) { set(x, y, color); return painter; },
  };
  draw(painter);
  // Automatic outline: every empty cell touching a painted one (4-neighbour) becomes ink.
  const outline = cells.slice();
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (cells[y * width + x]) continue;
    const touches = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
      const nx = x + dx!, ny = y + dy!;
      return nx >= 0 && ny >= 0 && nx < width && ny < height && !!cells[ny * width + nx] && cells[ny * width + nx] !== INK;
    });
    if (touches) outline[y * width + x] = INK;
  }
  const texture = scene.textures.createCanvas(key, width, height);
  if (!texture) return;
  const context = texture.getContext();
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const color = outline[y * width + x];
    if (color) { context.fillStyle = color; context.fillRect(x, y, 1, 1); }
  }
  texture.refresh();
  texture.setFilter(0); // NEAREST; numeric so node tests can import this module.
}

export const TOWN_PROP_KEYS = {
  lamp: 'town-prop-lamp', bench: 'town-prop-bench', crate: 'town-prop-crate', crateApples: 'town-prop-crate-apples',
  barrel: 'town-prop-barrel', sacks: 'town-prop-sacks', stall: 'town-prop-stall', rack: 'town-prop-rack', gatePier: 'town-prop-gate-pier',
  potions: 'town-prop-potions', planterRed: 'town-prop-planter-red', planterGold: 'town-prop-planter-gold',
  planterViolet: 'town-prop-planter-violet',
} as const;

function lamp(p: Painter): void {
  // Lantern head: finial, cap, glowing glass in an iron frame, gold rims.
  p.px(7, 1, C.goldLight).rect(6, 2, 3, 1, C.gold);
  p.rect(5, 3, 5, 1, C.gold).px(5, 3, C.goldLight).px(6, 3, C.goldLight);
  p.rect(3, 4, 9, 1, C.iron).rect(4, 4, 3, 1, C.ironLight);
  p.rect(4, 5, 7, 6, C.iron);
  p.rect(5, 5, 5, 6, C.glow).rect(6, 6, 3, 4, C.glowHot).rect(7, 7, 1, 2, C.glowWhite);
  p.rect(7, 5, 1, 1, C.iron).rect(7, 10, 1, 1, C.iron);
  p.rect(3, 11, 9, 1, C.gold).rect(3, 11, 3, 1, C.goldLight);
  p.rect(5, 12, 5, 1, C.iron);
  // Pole with two collars, a small scroll arm and a stepped stone plinth.
  p.rect(6, 13, 3, 21, C.iron).rect(6, 13, 1, 21, C.ironLight);
  p.rect(5, 18, 5, 2, C.gold).px(5, 18, C.goldLight).px(6, 18, C.goldLight);
  p.rect(5, 28, 5, 1, C.gold).px(5, 28, C.goldLight);
  p.rect(9, 15, 2, 1, C.iron).px(11, 14, C.iron).px(11, 13, C.ironLight);
  p.rect(4, 33, 7, 2, C.iron).rect(4, 33, 2, 1, C.ironLight);
  p.rect(2, 35, 11, 2, C.stone).rect(2, 35, 11, 1, C.stoneLight).px(12, 36, C.iron);
}

function bench(p: Painter): void {
  // Backrest planks with grain, iron end frames with scrolled arms, seat planks.
  p.rect(2, 1, 26, 3, C.wood).rect(2, 1, 26, 1, C.woodLight).rect(2, 4, 26, 2, C.woodDark).rect(3, 4, 24, 1, C.wood);
  for (const x of [7, 15, 22]) p.px(x, 2, C.woodDark);
  p.rect(3, 6, 2, 4, C.iron).rect(25, 6, 2, 4, C.iron).px(3, 6, C.ironLight).px(25, 6, C.ironLight);
  p.rect(1, 8, 3, 2, C.iron).rect(26, 8, 3, 2, C.iron).px(1, 8, C.ironLight).px(26, 8, C.ironLight);
  p.rect(1, 10, 28, 2, C.wood).rect(1, 10, 28, 1, C.woodLight).rect(1, 12, 28, 2, C.wood).rect(1, 12, 28, 1, C.woodLight)
    .rect(1, 14, 28, 1, C.woodDark);
  for (const x of [5, 12, 19, 24]) p.px(x, 11, C.woodDark).px(x + 2, 13, C.woodDark);
  p.rect(3, 15, 2, 4, C.iron).rect(25, 15, 2, 4, C.iron).rect(2, 18, 4, 1, C.iron).rect(24, 18, 4, 1, C.iron)
    .px(3, 15, C.ironLight).px(25, 15, C.ironLight);
}

function crate(p: Painter, apples: boolean): void {
  const top = apples ? 4 : 1;
  if (apples) {
    // A heap of apples and pears above the rim.
    const fruit: [number, number, string][] = [[3, 2, C.red], [6, 1, C.red], [9, 2, C.green], [12, 1, C.red], [5, 3, C.green],
      [8, 3, C.red], [11, 3, C.red], [14, 3, C.green], [2, 3, C.red]];
    for (const [x, y, color] of fruit) p.rect(x, y, 2, 2, color).px(x, y, C.white);
    p.px(7, 0, C.greenDark).px(13, 0, C.greenDark);
  }
  p.rect(1, top, 16, 2, C.woodLight).rect(1, top + 1, 16, 1, C.wood);
  p.rect(1, top + 2, 16, 9, C.wood);
  p.rect(1, top + 6, 16, 1, C.woodDark).rect(1, top + 10, 16, 1, C.woodDark);
  p.rect(4, top + 2, 1, 9, C.woodDark).rect(13, top + 2, 1, 9, C.woodDark);
  // Nailed cross slats on the front boards.
  p.rect(5, top + 3, 8, 1, C.woodLight).rect(5, top + 8, 8, 1, C.woodLight);
  for (const x of [5, 12]) p.px(x, top + 3, C.ironLight).px(x, top + 8, C.ironLight);
  for (const [x, y] of [[1, top], [16, top], [1, top + 10], [16, top + 10]]) p.px(x!, y!, C.gold);
  p.rect(2, top + 2, 2, 1, C.woodLight);
}

function barrel(p: Painter): void {
  // Bulging staves, two iron hoops with highlights, dark lid with rim.
  for (let y = 1; y < 18; y++) {
    const bulge = y > 3 && y < 15 ? 1 : 0;
    p.rect(2 - bulge, y, 12 + bulge * 2, 1, C.wood);
  }
  p.rect(3, 1, 10, 2, C.woodDark).rect(4, 1, 8, 1, C.woodDeep).rect(3, 3, 10, 1, C.woodLight);
  for (const x of [5, 9]) p.rect(x, 4, 1, 13, C.woodDark);
  p.rect(3, 4, 1, 12, C.woodLight).rect(12, 4, 1, 12, C.woodDark);
  for (const y of [5, 13]) {
    p.rect(1, y, 14, 2, C.iron).rect(2, y, 4, 1, C.ironLight);
  }
  p.rect(3, 17, 10, 1, C.woodDark);
}

function sacks(p: Painter): void {
  // Two tied grain sacks, one opened with grain heaped on top.
  const sack = (x: number, open: string | null): void => {
    p.rect(x + 1, 4, 7, 7, C.sack).rect(x, 6, 9, 4, C.sack).rect(x + 1, 4, 2, 5, C.sackLight).rect(x + 6, 7, 2, 3, C.sackDark);
    p.rect(x + 2, 2, 5, 2, C.sackDark).rect(x + 3, 3, 3, 1, C.cream);
    if (open) p.rect(x + 2, 1, 5, 2, open).px(x + 3, 1, C.white).px(x + 5, 0, open);
    p.rect(x + 1, 11, 7, 1, C.sackDark);
  };
  sack(1, C.gold); sack(9, null);
  p.rect(12, 2, 3, 2, C.sackDark).px(13, 1, C.sackDark);
}

function stall(p: Painter): void {
  // Striped awning with a scalloped hem, two posts, a counter heaped with produce and a planked front.
  for (let row = 0; row < 8; row++) {
    const inset = Math.max(0, 3 - row);
    for (let x = 1 + inset; x < 33 - inset; x++) {
      const stripe = Math.floor((x - 1) / 4) % 2;
      p.px(x, row + 1, stripe ? (row === 0 ? C.white : C.cream) : (row === 0 ? C.purpleLight : C.purple));
    }
  }
  for (let x = 1; x < 33; x++) {
    const stripe = Math.floor((x - 1) / 4) % 2, phase = (x - 1) % 4;
    if (phase === 1 || phase === 2) p.px(x, 9, stripe ? C.creamDark : C.purpleDark);
    p.px(x, 8, stripe ? C.creamDark : C.purpleDark);
  }
  p.rect(2, 10, 2, 26, C.woodDark).rect(30, 10, 2, 26, C.woodDark).rect(2, 10, 1, 26, C.wood).rect(30, 10, 1, 26, C.wood);
  // Produce: apples, cabbages, carrots, pumpkins, loaves.
  const produce: [number, number, number, string, string][] = [[5, 20, 3, C.red, C.white], [8, 21, 3, C.red, C.white],
    [11, 20, 4, C.greenDark, C.green], [15, 19, 4, C.orange, C.goldLight], [19, 20, 3, C.green, C.white],
    [22, 20, 4, C.gold, C.goldLight], [26, 21, 3, C.orangeDark, C.orange]];
  for (const [x, y, size, color, shine] of produce) p.rect(x, y, size, 24 - y, color).px(x, y, shine);
  p.rect(16, 18, 1, 1, C.greenDark).px(12, 19, C.leaf);
  p.rect(3, 24, 28, 2, C.woodLight).rect(3, 26, 28, 2, C.wood);
  p.rect(4, 28, 26, 7, C.woodDark);
  for (const x of [9, 16, 23]) p.rect(x, 28, 1, 7, C.woodDeep);
  p.rect(4, 28, 26, 1, C.woodDeep);
  // A little chalk price board hung on the front.
  p.rect(13, 29, 8, 4, C.iron).rect(14, 30, 2, 1, C.cream).rect(17, 31, 3, 1, C.cream);
}

function rack(p: Painter): void {
  // Two posts and crossbars holding a sword, an axe and a spear.
  p.rect(1, 2, 2, 30, C.woodDark).rect(18, 2, 2, 30, C.woodDark).px(1, 2, C.wood).px(18, 2, C.wood);
  p.rect(1, 5, 19, 2, C.wood).rect(1, 5, 19, 1, C.woodLight).rect(1, 25, 19, 2, C.wood).rect(1, 25, 19, 1, C.woodLight);
  // Sword: blade with bright edge, gold guard, wrapped grip.
  p.rect(5, 3, 2, 17, C.stoneLight).rect(5, 3, 1, 17, C.white).px(5, 2, C.stoneLight);
  p.rect(3, 20, 6, 1, C.gold).px(3, 20, C.goldLight);
  p.rect(5, 21, 2, 4, C.woodDeep).px(5, 22, C.woodLight).rect(5, 25, 2, 1, C.gold);
  // Axe on a long haft.
  p.rect(10, 4, 1, 26, C.wood).rect(10, 4, 1, 26, C.woodLight);
  p.rect(11, 6, 3, 6, C.stone).rect(13, 5, 2, 8, C.stoneLight).px(14, 5, C.white).px(14, 12, C.white);
  // Spear.
  p.rect(16, 3, 1, 27, C.woodDark).rect(15, 1, 3, 2, C.stoneLight).px(16, 0, C.white).px(16, 3, C.gold);
}

function potions(p: Painter): void {
  // A small table with three flasks: round red, tall teal, squat green; corks and glints.
  p.rect(1, 11, 21, 2, C.woodLight).rect(1, 13, 21, 1, C.wood).rect(2, 14, 2, 3, C.woodDark).rect(18, 14, 2, 3, C.woodDark);
  p.rect(4, 4, 2, 2, C.cream).rect(4, 3, 2, 1, C.woodDark);
  p.rect(2, 6, 6, 5, C.red).rect(3, 6, 4, 1, C.redDark).px(3, 7, C.white).px(4, 7, C.white).rect(2, 10, 6, 1, C.redDark);
  p.rect(10, 2, 2, 2, C.cream).rect(10, 1, 2, 1, C.woodDark);
  p.rect(9, 4, 4, 7, C.teal).px(9, 5, C.tealLight).px(9, 6, C.tealLight).rect(9, 4, 4, 1, C.tealLight);
  p.rect(16, 6, 2, 1, C.woodDark).rect(16, 7, 2, 1, C.cream);
  p.rect(14, 8, 6, 3, C.green).px(15, 8, C.white).rect(14, 10, 6, 1, C.greenDark);
}

function planter(p: Painter, bloom: string, bloomDark: string): void {
  // Leafy bed of four flower heads in a banded wooden box.
  for (let i = 0; i < 5; i++) p.rect(2 + i * 3, 5 + (i % 2), 2, 4, i % 2 ? C.greenDark : C.leaf);
  p.rect(1, 7, 18, 2, C.greenDark).px(4, 6, C.green).px(13, 6, C.green);
  for (let i = 0; i < 4; i++) {
    const x = 2 + i * 4, y = 1 + (i % 2);
    p.rect(x, y + 1, 3, 2, bloom).rect(x + 1, y, 1, 4, bloom).px(x + 1, y + 1, C.goldLight).px(x + 2, y + 2, bloomDark);
  }
  p.rect(1, 9, 18, 2, C.woodLight).rect(1, 11, 18, 5, C.woodDark).rect(2, 11, 16, 1, C.wood);
  for (const x of [6, 13]) p.rect(x, 11, 1, 5, C.woodDeep);
  p.px(1, 9, C.gold).px(18, 9, C.gold);
}

function lanternHead(p: Painter, cx: number, top: number): void {
  p.px(cx, top, C.goldLight).rect(cx - 1, top + 1, 3, 1, C.gold);
  p.rect(cx - 2, top + 2, 5, 1, C.gold).px(cx - 2, top + 2, C.goldLight);
  p.rect(cx - 4, top + 3, 9, 1, C.iron).rect(cx - 3, top + 3, 3, 1, C.ironLight);
  p.rect(cx - 3, top + 4, 7, 6, C.iron);
  p.rect(cx - 2, top + 4, 5, 6, C.glow).rect(cx - 1, top + 5, 3, 4, C.glowHot).rect(cx, top + 6, 1, 2, C.glowWhite);
  p.rect(cx - 4, top + 10, 9, 1, C.gold).rect(cx - 4, top + 10, 3, 1, C.goldLight);
}

function gatePier(p: Painter): void {
  // A lantern on the capstone, a dressed-stone shaft with mortar courses and moss, a hanging Moon banner.
  lanternHead(p, 11, 0);
  p.rect(9, 11, 5, 2, C.iron);
  p.rect(1, 13, 21, 3, C.stone).rect(1, 13, 21, 1, C.stoneLight).rect(1, 16, 21, 1, C.gold).rect(1, 16, 6, 1, C.goldLight);
  p.rect(2, 17, 19, 40, C.stone);
  for (let row = 0; row < 5; row++) {
    const y = 17 + row * 8;
    p.rect(2, y + 7, 19, 1, C.iron);
    for (const x of row % 2 ? [8, 15] : [5, 12, 18]) p.rect(x, y, 1, 7, C.iron);
  }
  p.rect(2, 17, 2, 40, C.stoneLight).rect(18, 17, 3, 40, '#46526a');
  p.rect(2, 50, 4, 3, C.greenDark).rect(3, 49, 2, 1, C.green).rect(17, 53, 3, 2, C.greenDark).px(18, 52, C.green);
  // Banner: purple cloth, gold hem, crescent emblem, swallowtail.
  p.rect(6, 18, 11, 1, C.gold).px(6, 18, C.goldLight);
  p.rect(7, 19, 9, 18, C.purple).rect(7, 19, 2, 18, C.purpleLight).rect(15, 19, 1, 18, C.purpleDark);
  p.rect(7, 37, 3, 2, C.purple).rect(13, 37, 3, 2, C.purple).px(7, 37, C.purpleLight);
  p.rect(10, 23, 2, 6, C.goldLight).px(12, 22, C.gold).px(12, 29, C.gold).px(13, 22, C.gold).px(13, 29, C.gold).px(9, 25, C.gold).px(9, 26, C.gold);
  p.rect(7, 33, 9, 1, C.gold);
  p.rect(0, 57, 23, 4, C.stone).rect(0, 57, 23, 1, C.stoneLight).rect(0, 60, 23, 1, C.iron).px(22, 58, C.iron);
}

const hex = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;

/** Wooden shop sign board of a given inner width; the text stays a Phaser Text above it. */
export function ensureSignTexture(scene: Phaser.Scene, width: number, accent: number): string {
  const key = `town-prop-sign-${width}-${accent.toString(16)}`;
  const w = width + 4, h = 23;
  paint(scene, key, w, h, p => {
    p.px(5, 0, C.iron).px(w - 6, 0, C.iron);
    p.rect(1, 1, w - 2, h - 3, C.woodDark).rect(2, 1, w - 4, 1, C.gold).rect(2, 1, 6, 1, C.goldLight);
    p.rect(3, 3, w - 6, h - 8, C.wood).rect(3, 3, w - 6, 1, C.woodLight);
    for (const y of [9, 14]) p.rect(3, y, w - 6, 1, '#9b6640');
    for (let x = 9; x < w - 6; x += 13) p.px(x, 6, '#9b6640').px(x + 4, 12, '#9b6640');
    p.rect(3, h - 5, w - 6, 1, hex(accent)).rect(3, h - 6, w - 6, 1, C.woodDeep);
    for (const [x, y] of [[2, 2], [w - 3, 2], [2, h - 4], [w - 3, h - 4]]) p.px(x!, y!, C.ironLight);
  });
  return key;
}

/** Small triangular pennants for the market garland. */
export function ensurePennantTexture(scene: Phaser.Scene, color: string, light: string, dark: string): string {
  const key = `town-prop-pennant-${color.slice(1)}`;
  paint(scene, key, 9, 11, p => {
    for (let row = 0; row < 8; row++) {
      const half = Math.max(0, 3 - Math.floor(row / 2));
      p.rect(4 - half, row + 1, half * 2 + 1, 1, color);
      p.px(4 - half, row + 1, light);
      if (half > 0) p.px(4 + half, row + 1, dark);
    }
    p.rect(1, 1, 7, 1, light);
  });
  return key;
}

export const PENNANT_COLORS: [string, string, string][] = [[C.gold, C.goldLight, C.orangeDark], [C.purple, C.purpleLight, C.purpleDark],
  [C.cream, C.white, C.creamDark], [C.red, '#f4a6a0', C.redDark]];

/** Paint every town prop texture once (cached across zone restarts). */
export function ensureTownPropTextures(scene: Phaser.Scene): void {
  paint(scene, TOWN_PROP_KEYS.lamp, 15, 38, lamp);
  paint(scene, TOWN_PROP_KEYS.bench, 30, 20, bench);
  paint(scene, TOWN_PROP_KEYS.crate, 18, 13, p => crate(p, false));
  paint(scene, TOWN_PROP_KEYS.crateApples, 18, 16, p => crate(p, true));
  paint(scene, TOWN_PROP_KEYS.barrel, 16, 19, barrel);
  paint(scene, TOWN_PROP_KEYS.sacks, 19, 13, sacks);
  paint(scene, TOWN_PROP_KEYS.stall, 34, 37, stall);
  paint(scene, TOWN_PROP_KEYS.rack, 21, 33, rack);
  paint(scene, TOWN_PROP_KEYS.gatePier, 23, 62, gatePier);
  paint(scene, TOWN_PROP_KEYS.potions, 23, 18, potions);
  paint(scene, TOWN_PROP_KEYS.planterRed, 20, 17, p => planter(p, C.red, C.redDark));
  paint(scene, TOWN_PROP_KEYS.planterGold, 20, 17, p => planter(p, C.gold, C.orangeDark));
  paint(scene, TOWN_PROP_KEYS.planterViolet, 20, 17, p => planter(p, C.purpleLight, C.purpleDark));
}
