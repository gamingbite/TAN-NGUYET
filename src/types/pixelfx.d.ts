// Minimal typings for the parts of pixelfx (github:patch-gg/pixelfx, MIT) the game uses.
declare module 'pixelfx' {
  export interface PixelFrame { w: number; h: number; ox: number; oy: number; color: Uint32Array; light: Uint32Array }
  export interface PixelFxMeta {
    name?: string; size?: [number, number]; origin?: [number, number];
    duration?: number; loop?: boolean; fps?: number; options?: Record<string, unknown>; actor?: number;
  }
  export interface PixelFxModule { meta?: PixelFxMeta }
  export interface PixelFxInstance {
    readonly meta: PixelFxMeta;
    readonly t: number;
    update(dt: number): void;
    draw(frame: PixelFrame, layer?: 'back' | 'front'): void;
    stop(): void;
    done(): boolean;
  }
  export function createFrame(w: number, h: number, ox?: number, oy?: number): PixelFrame;
  export function clearFrame(frame: PixelFrame): PixelFrame;
  export function createFx(mod: PixelFxModule, options?: Record<string, unknown>): PixelFxInstance;
  export function composite(frame: PixelFrame, out: Uint8ClampedArray, bg?: number | Uint32Array | null, lightK?: number): Uint8ClampedArray;
  /** The pixel painter every effect draws with (one per frame). Only `line` is wrapped by the game. */
  export class Painter {
    line(x0: number, y0: number, x1: number, y1: number, color: unknown, alpha?: unknown): void;
  }
}

declare module 'pixelfx/fx/*' {
  import type { PixelFxMeta } from 'pixelfx';
  export const meta: PixelFxMeta;
}
