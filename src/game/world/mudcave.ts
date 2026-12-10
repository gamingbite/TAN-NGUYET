import type { RectDefinition, ZoneDefinition } from '../model/types';

// V04-05 blockout of Hang Bùn Trăng: a short tunnel from the cave mouth into
// one chamber. Checkpoint and spawn are the mouth, never the Boss floor.
export const MUDCAVE_TUNNEL: RectDefinition = { x: 16, y: 240, width: 400, height: 160 };
/** The Boss fights only inside this chamber; the tunnel is always a way out. */
export const MUDCAVE_ARENA: RectDefinition = { x: 416, y: 64, width: 496, height: 512 };
/** Cover inside the chamber: they block sight, shots and a lunge. */
export const MUDCAVE_PILLARS: readonly RectDefinition[] = [
  { x: 560, y: 176, width: 48, height: 48 },
  { x: 560, y: 416, width: 48, height: 48 },
];

export const MUDCAVE_ZONE: ZoneDefinition = {
  id: 'mudcave', name: 'Hang Bùn Trăng', subtitle: 'Ổ của Mẹ Đỉa Trăng dưới Đầm Nguyệt Lắng · hình tạm',
  width: 960, height: 640, spawn: { x: 96, y: 320 }, background: 0x1b2729,
  paths: [{ ...MUDCAVE_TUNNEL }, { ...MUDCAVE_ARENA }],
  obstacles: [
    { x: 0, y: 0, width: 960, height: 16 }, { x: 0, y: 624, width: 960, height: 16 },
    { x: 0, y: 16, width: 16, height: 608 }, { x: 944, y: 16, width: 16, height: 608 },
    // Rock above and below the tunnel.
    { x: 16, y: 16, width: 400, height: 224 }, { x: 16, y: 400, width: 400, height: 224 },
    // Chamber rim.
    { x: 416, y: 16, width: 528, height: 48 }, { x: 416, y: 576, width: 528, height: 48 },
    { x: 912, y: 64, width: 32, height: 512 },
    ...MUDCAVE_PILLARS.map(pillar => ({ ...pillar })),
  ],
  // Existing props only; none adds collision beyond the obstacles above.
  decorations: [
    { kind: 'torch', x: 136, y: 256 }, { kind: 'torch', x: 328, y: 256 },
    { kind: 'torch', x: 440, y: 96 }, { kind: 'torch', x: 888, y: 96 },
    { kind: 'torch', x: 440, y: 544 }, { kind: 'torch', x: 888, y: 544 },
    { kind: 'pillar', x: 584, y: 200 }, { kind: 'pillar', x: 584, y: 440 },
  ],
  objects: [
    { id: 'mudcave-marsh', kind: 'exit', name: 'Lối lên Đầm Nguyệt Lắng', x: 48, y: 320, target: 'marsh', spawnX: 816, spawnY: 528 },
  ],
  // Fallback art: the old Boss frames, tinted, until V04-06.
  enemies: [
    { id: 'leech-mother', kind: 'boss', variant: 'leech-mother', x: 760, y: 320 },
  ],
};
