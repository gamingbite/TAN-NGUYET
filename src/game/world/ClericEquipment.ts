import type Phaser from 'phaser';

export type ClericRGB = readonly [number, number, number];
export interface ClericPoint { x: number; y: number }
export interface ClericFocusOptions {
  /** Rotation from the source's upright focus. Zero keeps its tassel down. */
  angle?: number;
  protectPixel?: (x: number, y: number) => boolean;
}

/** A Forge-finished detail over the unchanged B2 body, not a new body sheet.
 * Grip is (4,7) on a native 9×9 canvas. The retained source's long decorative
 * tassel is shortened in the crop so its crescent stays readable at game size. */
export const CLERIC_FOCUS_ART = {
  key: 'art-source-cleric-focus-forge', path: 'assets/equipment/cleric_focus_forge.png',
  width: 9, height: 9, grip: { x: 4, y: 7 },
} as const;
interface FocusPixel { x: number; y: number; color: ClericRGB }
let focusPixels: FocusPixel[] | undefined;
let pending: Promise<void> | undefined;

function installFocusPixels(image: CanvasImageSource): boolean {
  const canvas = document.createElement('canvas');
  canvas.width = CLERIC_FOCUS_ART.width; canvas.height = CLERIC_FOCUS_ART.height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return false;
  context.imageSmoothingEnabled = false;
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
  const pixels: FocusPixel[] = [];
  for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
    const offset = (y * canvas.width + x) * 4;
    if (data[offset + 3] < 160) continue;
    pixels.push({ x, y, color: [data[offset], data[offset + 1], data[offset + 2]] });
  }
  if (pixels.length < 4) return false;
  focusPixels = pixels; return true;
}

export function loadClericEquipment(scene: Phaser.Scene): void {
  if (!scene.textures.exists(CLERIC_FOCUS_ART.key)) scene.load.image(CLERIC_FOCUS_ART.key, CLERIC_FOCUS_ART.path);
}
export function installClericEquipment(scene: Phaser.Scene): boolean {
  if (!scene.textures.exists(CLERIC_FOCUS_ART.key)) return false;
  try { return installFocusPixels(scene.textures.get(CLERIC_FOCUS_ART.key).getSourceImage() as HTMLImageElement | HTMLCanvasElement); }
  catch { return false; }
}
/** Phaser-free path so portraits use the same actual equipped focus. Missing
 * art retains the native fallback; it does not change character/save data. */
export function preloadClericEquipment(): Promise<void> {
  return pending ??= (async () => {
    try {
      const image = new Image(); image.src = CLERIC_FOCUS_ART.path; await image.decode();
      installFocusPixels(image);
    } catch { /* Native crescent equipment remains available. */ }
  })();
}

/** Existing renderer's code-native fallback, explicitly distinct from the
 * generated PNG. Used only when that optional detail could not be loaded. */
const FALLBACK_FOCUS: readonly FocusPixel[] = (() => {
  const pixels: FocusPixel[] = [];
  const ink: ClericRGB = [23, 28, 43], gold: ClericRGB = [214, 172, 89];
  for (let y = 0; y < 7; y++) for (let x = 0; x < 9; x++) {
    const radius = Math.hypot(x - 4, y - 3);
    if (radius > 3.55 || radius < 2.15) continue;
    pixels.push({ x, y, color: radius > 3.10 ? ink : x < 4 ? [227, 215, 181] : gold });
  }
  for (const [x, y] of [[3, 2], [3, 3], [3, 4], [4, 5], [5, 5], [4, 1], [5, 1]]) pixels.push({ x, y, color: gold });
  pixels.push({ x: 4, y: 6, color: ink }, { x: 4, y: 7, color: [106, 139, 112] },
    { x: 4, y: 8, color: [143, 213, 163] });
  return pixels;
})();

/** Plot accepted source pixels on a fixed canvas through a shared grip. All
 * coordinates stay integer-aligned, with one transparent pixel of padding. */
export function paintClericFocus(
  plot: (x: number, y: number, color: ClericRGB) => void,
  width: number, height: number, grip: ClericPoint, options: ClericFocusOptions = {},
): void {
  const angle = options.angle ?? 0, cos = Math.cos(angle), sin = Math.sin(angle);
  for (const pixel of focusPixels ?? FALLBACK_FOCUS) {
    const dx = pixel.x - CLERIC_FOCUS_ART.grip.x, dy = pixel.y - CLERIC_FOCUS_ART.grip.y;
    const x = Math.round(grip.x + dx * cos - dy * sin), y = Math.round(grip.y + dx * sin + dy * cos);
    if (x <= 0 || x >= width - 1 || y <= 0 || y >= height - 1 || options.protectPixel?.(x, y)) continue;
    plot(x, y, pixel.color);
  }
}
export function drawClericFocus(context: CanvasRenderingContext2D, grip: ClericPoint,
  options: ClericFocusOptions = {}): void {
  paintClericFocus((x, y, color) => {
    context.fillStyle = `rgb(${color.join(',')})`; context.fillRect(x, y, 1, 1);
  }, context.canvas.width, context.canvas.height, grip, options);
}
