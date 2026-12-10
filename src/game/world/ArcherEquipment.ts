/** Code-native equipment, matching the existing B2 sword/staff layer pipeline.
 * These pixels are composed over reused B2 bodies, not newly authored bodies. */
export type ArcherRGB = readonly [number, number, number];
export interface ArcherPoint { x: number; y: number }
export interface NativeBowOptions {
  halfLength?: number;
  /** String pull, from resting (0) to fully drawn (1). */
  draw?: number;
  arrow?: boolean;
  handColor?: ArcherRGB;
  protectPixel?: (x: number, y: number) => boolean;
}

const INK: ArcherRGB = [23, 28, 43];
const WOOD: ArcherRGB = [174, 117, 72];
const HIGHLIGHT: ArcherRGB = [214, 172, 89];
const STRING: ArcherRGB = [227, 215, 181];

/** Pure pixel plotter shared with the Phaser fallback and item icon. Every
 * coordinate is rounded and retains one transparent pixel of frame padding. */
export function paintNativeBow(
  plot: (x: number, y: number, color: ArcherRGB) => void,
  width: number, height: number, grip: ArcherPoint, aim: ArcherPoint,
  options: NativeBowOptions = {},
): void {
  const magnitude = Math.hypot(aim.x, aim.y) || 1;
  const forward = magnitude === 1 && !aim.x && !aim.y ? { x: 1, y: 0 }
    : { x: aim.x / magnitude, y: aim.y / magnitude };
  const side = { x: -forward.y, y: forward.x };
  const half = Math.max(4, Math.min(9, options.halfLength ?? 7));
  const pull = Math.max(0, Math.min(1, options.draw ?? 0));
  const point = (f: number, s: number): ArcherPoint => ({
    x: grip.x + forward.x * f + side.x * s,
    y: grip.y + forward.y * f + side.y * s,
  });
  const pixel = (x: number, y: number, color: ArcherRGB): void => {
    x = Math.round(x); y = Math.round(y);
    if (x < 1 || y < 1 || x >= width - 1 || y >= height - 1 || options.protectPixel?.(x, y)) return;
    plot(x, y, color);
  };
  const line = (a: ArcherPoint, b: ArcherPoint, color: ArcherRGB, outline = false): void => {
    const count = Math.max(1, Math.ceil(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y))));
    for (let step = 0; step <= count; step++) {
      const x = Math.round(a.x + (b.x - a.x) * step / count);
      const y = Math.round(a.y + (b.y - a.y) * step / count);
      if (outline) {
        pixel(x - 1, y, color); pixel(x + 1, y, color);
        pixel(x, y - 1, color); pixel(x, y + 1, color);
      }
      pixel(x, y, color);
    }
  };
  const limbs = [point(-2, -half), point(0, -half + 2), point(1, -2),
    point(1, 2), point(0, half - 2), point(-2, half)];
  for (let i = 1; i < limbs.length; i++) line(limbs[i - 1], limbs[i], INK, true);
  for (let i = 1; i < limbs.length; i++) line(limbs[i - 1], limbs[i], WOOD);
  for (const s of [-half + 1, -3, 3, half - 1]) {
    const p = point(s > -half + 2 && s < half - 2 ? 1 : -1, s); pixel(p.x, p.y, HIGHLIGHT);
  }
  const nock = point(-2 - pull * 4, 0);
  line(limbs[0], nock, STRING); line(nock, limbs[limbs.length - 1], STRING);
  line(point(0, -1), point(0, 1), [103, 69, 51]);
  if (options.arrow) {
    const tail = point(-3 - pull * 4, 0), tip = point(7, 0);
    line(tail, tip, INK, true); line(tail, point(5, 0), [174, 117, 72]);
    line(point(5, 0), tip, [211, 226, 218]);
    line(point(5, -1), tip, [211, 226, 218]); line(point(5, 1), tip, [211, 226, 218]);
    line(point(-3 - pull * 4, -1), point(-1 - pull * 4, 0), STRING);
    line(point(-3 - pull * 4, 1), point(-1 - pull * 4, 0), STRING);
  }
  if (options.handColor) {
    const p = point(0, 0);
    pixel(p.x, p.y, options.handColor); pixel(p.x, p.y + 1, options.handColor);
  }
}

export function drawNativeBow(context: CanvasRenderingContext2D, grip: ArcherPoint,
  aim: ArcherPoint, options: NativeBowOptions = {}): void {
  paintNativeBow((x, y, color) => {
    context.fillStyle = `rgb(${color.join(',')})`; context.fillRect(x, y, 1, 1);
  }, context.canvas.width, context.canvas.height, grip, aim, options);
}
