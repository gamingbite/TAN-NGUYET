import type Phaser from 'phaser';

/**
 * Code-rigged motion frames for monsters and Bosses, cut from the accepted native art at load time (no AI
 * generation, no new PNG). Every output keeps the source canvas size and ground anchor, so the sprite, its foot
 * body and the scene's timing are untouched; only the selected texture changes.
 *
 * Pixel-perfect only: parts move by whole pixels, rows shear as whole rows and squash inserts/removes single
 * rows or columns, so the hand-drawn clusters are never resampled into noise.
 *
 *  - `${base}-run1..8`: the four hand-drawn walk poses, each held for two frames and brought to life with
 *    secondary motion — quadrupeds lift through the stride with a lagging head and a flicking tail, bipeds sink
 *    on each heavy footfall with a shoulder sway and a lagging head, slimes squash, stretch and hop, wraiths bob
 *    with a rippling tail. Played at 16 fps, one loop takes the same half-second as the native walk.
 *  - `${base}-strike1..6`: an attack in six beats built from the native attack poses — anticipation sink,
 *    wind-up lean with a gathering aura, a charged rim, the strike with a family-coloured slash arc and a tinted
 *    motion trail, the impact with a fading arc, recovery. Beats 1–3 belong to the telegraph (no hit yet), 4–6 to
 *    the release, matching where the scene resolves damage.
 *  - `${base}-flinch1..4`: being hit inside the existing .22 s hurt window — a white flash on the struck side,
 *    a knock-back with the head snapping away, a squash, a rebound.
 *  - `${base}-fall1..8`: dying inside the existing .4 s death window — a hit flash and knock-back through the
 *    native collapse poses, then the body burns away from the top in a dithered dissolve with a glowing,
 *    family-coloured edge and embers lifting off it. The scene still owns removal and rewards.
 */

type Family = 'quadruped' | 'biped' | 'blob' | 'ghost';
type Slash = 'claw' | 'heavy' | 'thin' | 'splash';
interface RigSpec { family: Family; color: number; slash: Slash }

const SPECS: Record<string, RigSpec> = {
  slime: { family: 'blob', color: 0xa8f06a, slash: 'splash' },
  wolf: { family: 'quadruped', color: 0xe6eeff, slash: 'claw' },
  'mutant-wolf': { family: 'quadruped', color: 0xff6f8e, slash: 'claw' },
  wraith: { family: 'ghost', color: 0xc49bff, slash: 'thin' },
  boss: { family: 'biped', color: 0xffc46a, slash: 'heavy' },
  'boss-phase2': { family: 'biped', color: 0x86d8ff, slash: 'heavy' },
  'eclipse-warden': { family: 'biped', color: 0xffdf86, slash: 'heavy' },
  'eclipse-warden-phase2': { family: 'biped', color: 0xd28cff, slash: 'heavy' },
};
export const RIG_BASES: readonly [string, Family][] = Object.entries(SPECS).map(([base, spec]) => [base, spec.family]);
export const RUN_FRAMES = 8;
/** Locomotion frame rate: eight frames at 16 fps loop in the native walk's half-second. */
export const RUN_FPS = 16;
export const STRIKE_FRAMES = 6;
export const FLINCH_FRAMES = 4;
export const FALL_FRAMES = 8;

interface Img { w: number; h: number; data: Uint8ClampedArray }
interface Box { minX: number; minY: number; maxX: number; maxY: number }

function read(scene: Phaser.Scene, key: string): Img | null {
  if (!scene.textures.exists(key)) return null;
  const frame = scene.textures.getFrame(key);
  const w = frame.cutWidth, h = frame.cutHeight;
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(frame.source.image as CanvasImageSource, frame.cutX, frame.cutY, w, h, 0, 0, w, h);
  return { w, h, data: context.getImageData(0, 0, w, h).data };
}

const blank = (w: number, h: number): Img => ({ w, h, data: new Uint8ClampedArray(w * h * 4) });
const clone = (img: Img): Img => ({ w: img.w, h: img.h, data: new Uint8ClampedArray(img.data) });
const alphaAt = (img: Img, x: number, y: number): number => x < 0 || y < 0 || x >= img.w || y >= img.h ? 0 : img.data[(y * img.w + x) * 4 + 3]!;
const solid = (img: Img, x: number, y: number): boolean => alphaAt(img, x, y) > 8;

function bounds(img: Img): Box {
  let minX = img.w, minY = img.h, maxX = -1, maxY = -1;
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) if (solid(img, x, y)) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  return maxX < 0 ? { minX: 0, minY: 0, maxX: img.w - 1, maxY: img.h - 1 } : { minX, minY, maxX, maxY };
}

function put(dst: Img, x: number, y: number, src: Img, sx: number, sy: number): void {
  if (x < 0 || y < 0 || x >= dst.w || y >= dst.h || sx < 0 || sy < 0 || sx >= src.w || sy >= src.h) return;
  const s = (sy * src.w + sx) * 4, d = (y * dst.w + x) * 4;
  if (src.data[s + 3]! <= 8) return;
  dst.data[d] = src.data[s]!; dst.data[d + 1] = src.data[s + 1]!; dst.data[d + 2] = src.data[s + 2]!; dst.data[d + 3] = src.data[s + 3]!;
}

/** Alpha-blend one colour into a pixel. */
function blend(dst: Img, x: number, y: number, color: number, alpha: number): void {
  if (x < 0 || y < 0 || x >= dst.w || y >= dst.h || alpha <= 0) return;
  const d = (y * dst.w + x) * 4, a0 = dst.data[d + 3]! / 255, a = Math.min(1, alpha);
  const r = color >> 16 & 255, g = color >> 8 & 255, b = color & 255;
  const out = a + a0 * (1 - a);
  if (out <= 0) return;
  dst.data[d] = Math.round((r * a + dst.data[d]! * a0 * (1 - a)) / out);
  dst.data[d + 1] = Math.round((g * a + dst.data[d + 1]! * a0 * (1 - a)) / out);
  dst.data[d + 2] = Math.round((b * a + dst.data[d + 2]! * a0 * (1 - a)) / out);
  dst.data[d + 3] = Math.round(out * 255);
}

const mix = (a: number, b: number, t: number): number => {
  const c = (shift: number) => Math.round((a >> shift & 255) * (1 - t) + (b >> shift & 255) * t);
  return c(16) << 16 | c(8) << 8 | c(0);
};

/**
 * Move labelled parts by whole pixels. `part(x, y)` labels each source pixel (-1 = static); parts are drawn in
 * `order` (back to front) after the static pixels. Interior seams opened by the moves are closed from the source.
 */
function compose(src: Img, part: (x: number, y: number) => number, offsets: [number, number][], order: number[]): Img {
  const out = blank(src.w, src.h);
  const labels = new Int8Array(src.w * src.h);
  for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
    labels[y * src.w + x] = solid(src, x, y) ? part(x, y) : -2;
    if (labels[y * src.w + x] === -1) put(out, x, y, src, x, y);
  }
  for (const index of order) {
    const [dx, dy] = offsets[index] ?? [0, 0];
    for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) if (labels[y * src.w + x] === index) put(out, x + dx, y + dy, src, x, y);
  }
  // Seams up to two pixels wide (big Bosses move two pixels at a time) are closed from the source.
  const near = (x: number, y: number, dx: number, dy: number) => solid(out, x + dx, y + dy) || solid(out, x + dx * 2, y + dy * 2);
  const filled: number[] = [];
  for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
    if (solid(out, x, y) || !solid(src, x, y)) continue;
    if ((near(x, y, -1, 0) && near(x, y, 1, 0)) || (near(x, y, 0, -1) && near(x, y, 0, 1))) filled.push(x, y);
  }
  for (let i = 0; i < filled.length; i += 2) put(out, filled[i]!, filled[i + 1]!, src, filled[i]!, filled[i + 1]!);
  return out;
}

/** Shear whole rows above `pivotY`: the top row moves `amount` px, rows nearer the pivot proportionally less. */
function shear(src: Img, box: Box, amount: number, pivotY = box.maxY): Img {
  if (!amount) return src;
  const out = blank(src.w, src.h), span = Math.max(1, pivotY - box.minY);
  for (let y = 0; y < src.h; y++) {
    const dx = y >= pivotY ? 0 : Math.round(amount * Math.min(1, (pivotY - y) / span));
    for (let x = 0; x < src.w; x++) put(out, x + dx, y, src, x, y);
  }
  return out;
}

/** Bottom-anchored vertical squash/stretch by whole rows at `waist`: < 0 removes rows, > 0 repeats the waist row. */
function waist(src: Img, waistY: number, delta: number): Img {
  if (!delta) return src;
  const out = blank(src.w, src.h);
  for (let y = 0; y < src.h; y++) {
    // Destination row y samples a source row: below the waist unchanged; above it, shifted by delta.
    let sy: number;
    if (y >= waistY) sy = y;
    else if (delta > 0) sy = y + delta >= waistY ? waistY : y + delta;
    else sy = y + delta;
    for (let x = 0; x < src.w; x++) put(out, x, y, src, x, sy);
  }
  return out;
}

/** Horizontal squash/stretch about the centre column by whole columns. */
function widen(src: Img, centerX: number, delta: number): Img {
  if (!delta) return src;
  const out = blank(src.w, src.h), cx = Math.round(centerX);
  const left = Math.floor(delta / 2), right = delta - left;
  for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
    let sx: number;
    if (delta > 0) sx = x < cx - left ? x + left : x > cx + right ? x - right : cx;
    else sx = x < cx ? x + left : x - right; // left/right are negative: pull the halves together
    put(out, x, y, src, sx, y);
  }
  return out;
}

function shift(src: Img, dx: number, dy: number): Img {
  if (!dx && !dy) return src;
  const out = blank(src.w, src.h);
  for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) put(out, x + dx, y + dy, src, x, y);
  return out;
}

/** A soft aura hugging the silhouette (one or two rings outside it). */
function aura(src: Img, color: number, alpha: number, rings = 1): Img {
  const out = clone(src);
  for (let ring = 1; ring <= rings; ring++) {
    const level = alpha / ring;
    const mark: number[] = [];
    for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
      if (solid(src, x, y)) continue;
      let near = false;
      for (let oy = -ring; oy <= ring && !near; oy++) for (let ox = -ring; ox <= ring; ox++) {
        if (Math.abs(ox) + Math.abs(oy) <= ring && solid(src, x + ox, y + oy)) { near = true; break; }
      }
      if (near && alphaAt(out, x, y) <= 8) mark.push(x, y);
    }
    for (let i = 0; i < mark.length; i += 2) blend(out, mark[i]!, mark[i + 1]!, color, level);
  }
  return out;
}

/** Brighten the leading (right-facing) and top edge pixels: light catching the creature as it commits. */
function rim(src: Img, color: number, strength: number): Img {
  const out = clone(src);
  for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
    if (!solid(src, x, y)) continue;
    if (!solid(src, x + 1, y)) blend(out, x, y, mix(color, 0xffffff, .45), strength);
    else if (!solid(src, x, y - 1)) blend(out, x, y, color, strength * .55);
  }
  return out;
}

/** Tinted afterimages behind the strike (sprites face right, so the trail runs left), only outside the body. */
function trail(src: Img, color: number, steps: number[], alphas: number[]): Img {
  const out = blank(src.w, src.h);
  steps.forEach((step, index) => {
    for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
      if (!solid(src, x, y) || solid(src, x - step, y)) continue;
      blend(out, x - step, y, color, alphas[index]!);
    }
  });
  for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) put(out, x, y, src, x, y);
  return out;
}

/**
 * A crescent slash in front of the creature. Thick and white-hot at the head of the swing (down-front),
 * thinning and fading towards its tail; over the body only the core shows, at half strength.
 */
function slashArc(dst: Img, body: Img, box: Box, color: number, kind: Slash, fade: number): Img {
  const out = clone(dst);
  const bw = box.maxX - box.minX + 1, bh = box.maxY - box.minY + 1;
  const arcs: { cx: number; cy: number; r: number; t: number; a0: number; a1: number }[] = [];
  const midY = box.minY + bh * .5;
  switch (kind) {
    case 'heavy': arcs.push({ cx: box.maxX - bw * .55, cy: midY - bh * .02, r: bh * .5, t: Math.max(2.4, bh * .055), a0: -105, a1: 72 }); break;
    case 'thin': arcs.push({ cx: box.maxX - bw * .45, cy: midY - bh * .06, r: bh * .44, t: 1.4, a0: -100, a1: 62 }); break;
    case 'splash': arcs.push({ cx: box.maxX - bw * .3, cy: midY + bh * .05, r: bh * .5, t: 1.7, a0: -80, a1: 55 }); break;
    case 'claw':
      for (let i = 0; i < 3; i++) arcs.push({ cx: box.maxX - bw * .3, cy: midY - bh * .12, r: bh * .5 - i * 2.6, t: .95, a0: -70, a1: 50 });
      break;
  }
  // Keep every arc inside the canvas: shrink the radius to the room in front of its centre.
  for (const arc of arcs) arc.r = Math.max(4, Math.min(arc.r, out.w - 1.5 - arc.cx - arc.t * .6, arc.cy - 1 + arc.t));
  const hot = mix(color, 0xffffff, .72);
  for (let y = 0; y < out.h; y++) for (let x = 0; x < out.w; x++) {
    for (const arc of arcs) {
      const dx = x + .5 - arc.cx, dy = y + .5 - arc.cy;
      if (dx < -1) continue; // the slash lives in front of the arc centre
      const angle = Math.atan2(dy, dx) * 180 / Math.PI;
      if (angle < arc.a0 || angle > arc.a1) continue;
      const t = (angle - arc.a0) / (arc.a1 - arc.a0); // 0 = tail, 1 = head of the swing
      const width = arc.t * (.25 + .75 * Math.sin(Math.PI * Math.min(1, .15 + t * .95)));
      const off = Math.abs(Math.hypot(dx, dy) - arc.r);
      if (off > width) continue;
      const core = off < width * .45;
      let alpha = (.45 + .55 * t) * fade * (core ? 1 : .82);
      if (solid(body, x, y)) { if (!core) continue; alpha *= .55; }
      blend(out, x, y, core ? hot : color, alpha);
      break;
    }
  }
  if (kind === 'splash' || kind === 'thin') {
    // A few droplets / sparks flung past the head of the swing.
    const head = arcs[0]!;
    for (let i = 0; i < 4; i++) {
      const angle = (head.a1 - 10 - i * 22) * Math.PI / 180, r = head.r + 2 + (i % 2) * 2;
      const px = Math.round(head.cx + Math.cos(angle) * r), py = Math.round(head.cy + Math.sin(angle) * r);
      if (!solid(body, px, py)) blend(out, px, py, i % 2 ? color : hot, .85 * fade);
    }
  }
  return out;
}

/** Wash every body pixel towards a colour (the white of a fresh hit). */
function flash(src: Img, color: number, amount: number): Img {
  const out = clone(src);
  for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) if (solid(src, x, y)) {
    const d = (y * src.w + x) * 4, a = out.data[d + 3]!;
    blend(out, x, y, color, amount); out.data[d + 3] = a;
  }
  return out;
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/**
 * Burn the body away from the top: an ordered-dither dissolve. Pixels just ahead of the front glow in the
 * family colour (white-hot nearest the front); a share of the pixels already gone rise as embers.
 */
function dissolve(src: Img, color: number, amount: number): Img {
  const box = bounds(src), bh = box.maxY - box.minY + 1;
  const out = blank(src.w, src.h), hot = mix(color, 0xffffff, .6);
  const threshold = (x: number, y: number) => BAYER[(y & 3) * 4 + (x & 3)]! / 16 * .55 + (y - box.minY) / bh * .45;
  for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
    if (!solid(src, x, y)) continue;
    const t = threshold(x, y);
    if (t >= amount) {
      put(out, x, y, src, x, y);
      const edge = (t - amount) / .14;
      if (edge < 1) blend(out, x, y, edge < .45 ? hot : color, .85 * (1 - edge * .6));
    }
  }
  // Embers: recently burnt pixels drift up a few pixels as single sparks.
  for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
    if (!solid(src, x, y)) continue;
    const t = threshold(x, y);
    if (t >= amount || t < amount - .3 || BAYER[(x * 7 + y * 3) & 15]! > 4) continue;
    const rise = 1 + Math.round((amount - t) * 12), ey = y - rise;
    if (ey >= 0 && !solid(out, x, ey)) blend(out, x, ey, (x + y) & 1 ? hot : color, .9 - (amount - t) * 2);
  }
  return out;
}

function flinchBeats(spec: RigSpec, h1: Img, h2: Img): Img[] {
  const b1 = bounds(h1), b2 = bounds(h2);
  const big = spec.family === 'biped' && b1.maxY - b1.minY >= 54 ? 2 : 1;
  const sinkAt = (box: Box) => Math.round(box.maxY - (box.maxY - box.minY) * .35);
  // Sprites face right, so the blow comes from the right: the body is knocked left, the head snaps back.
  const struck = shift(shear(h1, b1, -2 * big), -2 * big, 0);
  return [
    rim(flash(struck, 0xffffff, .4), 0xffffff, .85),                              // 1 impact flash
    shift(shear(waist(h1, sinkAt(b1), -big), b1, -1 * big), -2 * big, 0),          // 2 squashed recoil
    shift(shear(h2, b2, big), -big, 0),                                            // 3 rebound
    h2,                                                                            // 4 settle
  ];
}

function fallBeats(spec: RigSpec, d: Img[]): Img[] {
  const [d1, d2, d3, d4] = d as [Img, Img, Img, Img];
  const box = bounds(d1);
  const big = spec.family === 'biped' && box.maxY - box.minY >= 54 ? 2 : 1;
  const back = -2 * big;
  return [
    rim(flash(shift(d1, -big, 0), 0xffffff, .5), 0xffffff, .85),  // 1 killing blow
    flash(shift(d2, back, 0), 0xffffff, .15),                     // 2 knocked back
    shift(d3, back, 0),                                           // 3 collapsing
    rim(shift(d4, back, 0), spec.color, .35),                     // 4 down, the light catches it
    dissolve(shift(d4, back, 0), spec.color, .1),                 // 5 starts to burn away
    dissolve(shift(d4, back, 0), spec.color, .3),
    dissolve(shift(d4, back, 0), spec.color, .55),
    dissolve(shift(d4, back, 0), spec.color, .8),                 // 8 last embers
  ];
}

function write(scene: Phaser.Scene, key: string, img: Img): void {
  if (scene.textures.exists(key)) return;
  const texture = scene.textures.createCanvas(key, img.w, img.h);
  if (!texture) return;
  texture.getContext().putImageData(new ImageData(new Uint8ClampedArray(img.data), img.w, img.h), 0, 0);
  texture.refresh();
  texture.setFilter(0); // NEAREST
}

// Per-frame secondary motion tables (eight frames, two per hand-drawn pose).
const QUAD_BODY = [0, -1, -1, 0, 0, -1, -1, 0];
const QUAD_TAIL: [number, number][] = [[0, 0], [0, -1], [-1, -1], [-1, 0], [0, 0], [0, 1], [0, 1], [0, 0]];
const BIPED_BODY = [1, 0, -1, 0, 1, 0, -1, 0];
const BIPED_SWAY = [0, 1, 1, 0, 0, -1, -1, 0];
/** Slime beats: [extra columns, extra rows, hop]. */
const BLOB_BEATS: [number, number, number][] = [[2, -2, 0], [1, -1, 0], [-1, 1, 1], [-2, 2, 2], [-1, 1, 3], [0, 0, 2], [1, -1, 1], [2, -1, 0]];

function runFrame(family: Family, pose: Img, index: number): Img {
  const box = bounds(pose);
  const bw = box.maxX - box.minX + 1, bh = box.maxY - box.minY + 1;
  const room = box.minY; // empty rows above the art
  const prev = (index + RUN_FRAMES - 1) % RUN_FRAMES;
  switch (family) {
    case 'quadruped': {
      const legTop = box.maxY - Math.round(bh * .36);
      const headX = box.minX + bw * .64, tailX = box.minX + bw * .22, tailY = box.minY + bh * .62;
      const lift = Math.max(-room, QUAD_BODY[index]!);
      const head = Math.max(-room, QUAD_BODY[prev]!);
      const [tailDx, tailDy] = QUAD_TAIL[index]!;
      // Labels: 0 body, 1 head, 2 tail; legs stay planted (static).
      return compose(pose, (x, y) => y >= legTop ? -1 : x >= headX ? 1 : x <= tailX && y <= tailY ? 2 : 0,
        [[0, lift], [0, head], [tailDx, Math.max(-room, lift + tailDy)]], [2, 0, 1]);
    }
    case 'biped': {
      const legTop = box.maxY - Math.round(bh * .28), scale = bh >= 54 ? 2 : 1;
      const swayed = shear(pose, box, BIPED_SWAY[index]! * scale, legTop);
      const headY = box.minY + bh * .24;
      // The head trails the body by at most one pixel, so the neck never opens.
      const sink = Math.max(-room, BIPED_BODY[index]! * scale);
      const head = Math.max(-room, sink + Math.sign(BIPED_BODY[prev]! - BIPED_BODY[index]!));
      return compose(swayed, (_x, y) => y >= legTop ? -1 : y < headY ? 1 : 0, [[0, sink], [0, head]], [0, 1]);
    }
    case 'blob': {
      const [dw, dh, hop] = BLOB_BEATS[index]!;
      const midY = Math.round(box.minY + bh * .55);
      return shift(waist(widen(pose, (box.minX + box.maxX) / 2, dw), midY, dh), 0, -Math.min(hop, room));
    }
    case 'ghost': {
      const phase = index / RUN_FRAMES * Math.PI * 2;
      const tailTop = box.minY + Math.round(bh * .55), bob = Math.max(-room, Math.round(Math.sin(phase) * 1.4));
      const out = blank(pose.w, pose.h);
      for (let y = 0; y < pose.h; y++) {
        const k = y < tailTop ? 0 : (y - tailTop) / Math.max(1, box.maxY - tailTop);
        const dx = Math.round(Math.sin(phase * 2 + y * .5) * 1.6 * k);
        for (let x = 0; x < pose.w; x++) put(out, x + dx, y + bob, pose, x, y);
      }
      return out;
    }
  }
}

function strikeBeats(spec: RigSpec, a: Img[]): Img[] {
  const [a1, a2, a3, a4] = a as [Img, Img, Img, Img];
  const b1 = bounds(a1), b2 = bounds(a2), b3 = bounds(a3), b4 = bounds(a4);
  const sinkAt = (box: Box) => Math.round(box.maxY - (box.maxY - box.minY) * .35);
  const heavy = spec.family === 'biped';
  const big = heavy && b1.maxY - b1.minY >= 54 ? 2 : 1;
  // 1 anticipation: sink into the legs, a hair back.
  const beat1 = shear(waist(a1, sinkAt(b1), -1), b1, -1);
  // 2 wind-up: rear back, aura gathering.
  const windup = shear(waist(a2, sinkAt(b2), -big), b2, (heavy ? -3 : -2) * big);
  const beat2 = aura(windup, spec.color, .2);
  // 3 charged: fully coiled, bright rim and a doubled aura.
  const coiled = shear(waist(a2, sinkAt(b2), -big), b2, (heavy ? -4 : -3) * big);
  const beat3 = rim(aura(coiled, spec.color, .46, 2), spec.color, .6);
  // 4 strike: lunge forward through a slash arc with a tinted trail.
  const lunge = shift(shear(a3, b3, (heavy ? 3 : 2) * big), big, 0);
  const lungeBox = bounds(lunge);
  const beat4 = slashArc(trail(lunge, spec.color, [2 * big, 4 * big], [.32, .14]), lunge, lungeBox, spec.color, spec.slash, 1);
  // 5 impact: held forward, the arc fading, leading edge flashing.
  const follow = shift(shear(a3, b3, (heavy ? 2 : 1) * big), big, 0);
  const beat5 = slashArc(rim(follow, 0xffffff, .5), follow, bounds(follow), spec.color, spec.slash, .5);
  // 6 recover: settle back to guard.
  const beat6 = shear(a4, b4, heavy ? 1 : 0);
  return [beat1, beat2, beat3, beat4, beat5, beat6];
}

/** Build every rig frame once; textures are shared across zone restarts. */
export function installEnemyRig(scene: Phaser.Scene): number {
  let made = 0;
  for (const [base, spec] of Object.entries(SPECS)) {
    if (scene.textures.exists(`${base}-run1`) && scene.textures.exists(`${base}-strike1`) && scene.textures.exists(`${base}-fall1`)) continue;
    const idle = read(scene, base);
    if (!idle) continue;
    // Hand-drawn walk poses as keys; the idle stands in for any that are missing.
    const poses = [1, 2, 3, 4].map(index => read(scene, `${base}-walk${index}`) ?? idle);
    for (let index = 0; index < RUN_FRAMES; index++) {
      write(scene, `${base}-run${index + 1}`, runFrame(spec.family, poses[index >> 1]!, index)); made++;
    }
    const attacks = [1, 2, 3, 4].map(index => read(scene, `${base}-attack${index}`));
    if (attacks.every(Boolean)) {
      strikeBeats(spec, attacks as Img[]).forEach((frame, index) => { write(scene, `${base}-strike${index + 1}`, frame); made++; });
    }
    const hurt = [1, 2].map(index => read(scene, `${base}-hurt${index}`));
    if (hurt.every(Boolean)) {
      flinchBeats(spec, hurt[0]!, hurt[1]!).forEach((frame, index) => { write(scene, `${base}-flinch${index + 1}`, frame); made++; });
    }
    const death = [1, 2, 3, 4].map(index => read(scene, `${base}-death${index}`));
    if (death.every(Boolean)) {
      fallBeats(spec, death as Img[]).forEach((frame, index) => { write(scene, `${base}-fall${index + 1}`, frame); made++; });
    }
  }
  return made;
}
