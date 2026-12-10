import type { RectDefinition, ZoneDefinition } from '../model/types';
import { CHAPTER_BOSS_ID } from '../model/chapter';

// V03-04 blockout, authored in docs/v03-layout.json. These are floor regions,
// not decorative bounds; the full complement is solid so no exterior bypass
// can skip a room. All three connecting doorways remain at least 64 px wide.
export const WATCHTOWER_WALK_REGIONS: readonly RectDefinition[] = [
  { x: 32, y: 400, width: 240, height: 192 },
  { x: 272, y: 464, width: 80, height: 64 },
  { x: 352, y: 288, width: 224, height: 272 },
  { x: 496, y: 192, width: 64, height: 96 },
  { x: 496, y: 192, width: 144, height: 64 },
  { x: 640, y: 48, width: 288, height: 304 },
];

export const WATCHTOWER_ZONE: ZoneDefinition = {
  id: 'watchtower', name: 'Tháp Vọng Nguyệt', subtitle: 'Ba phòng đá sau những khe sương đã khép · hình tạm',
  width: 960, height: 640, spawn: { x: 96, y: 500 }, background: 0x18212b,
  paths: WATCHTOWER_WALK_REGIONS.map(region => ({ ...region })),
  // Adjacent exterior strips are merged without changing their union. This
  // keeps the exact planned floor and uses only thirteen static bodies.
  obstacles: [
    { x: 0, y: 0, width: 960, height: 48 },
    { x: 0, y: 48, width: 640, height: 144 },
    { x: 928, y: 48, width: 32, height: 304 },
    { x: 0, y: 192, width: 496, height: 96 },
    { x: 560, y: 256, width: 80, height: 32 },
    { x: 0, y: 288, width: 352, height: 112 },
    { x: 576, y: 288, width: 64, height: 64 },
    { x: 576, y: 352, width: 384, height: 208 },
    { x: 0, y: 400, width: 32, height: 192 },
    { x: 272, y: 400, width: 80, height: 64 },
    { x: 272, y: 528, width: 80, height: 32 },
    { x: 272, y: 560, width: 688, height: 32 },
    { x: 0, y: 592, width: 960, height: 48 },
  ],
  // Existing dungeon props only. Pillar feet sit on the solid outer rim;
  // neither pillar art nor torch glow adds a new interior collider.
  decorations: [
    { kind: 'pillar', x: 48, y: 382 }, { kind: 'pillar', x: 256, y: 382 },
    { kind: 'pillar', x: 368, y: 270 }, { kind: 'pillar', x: 576, y: 544 },
    { kind: 'pillar', x: 656, y: 30 }, { kind: 'pillar', x: 912, y: 30 },
    { kind: 'pillar', x: 656, y: 352 }, { kind: 'pillar', x: 912, y: 352 },
    { kind: 'torch', x: 64, y: 424 }, { kind: 'torch', x: 240, y: 568 },
    { kind: 'torch', x: 376, y: 320 }, { kind: 'torch', x: 552, y: 536 },
    { kind: 'torch', x: 520, y: 216 }, { kind: 'torch', x: 672, y: 304 },
    { kind: 'torch', x: 704, y: 72 }, { kind: 'torch', x: 864, y: 72 },
  ],
  objects: [
    { id: 'watchtower-mistlands', kind: 'exit', name: 'Trở về trại Tro Sương',
      x: 48, y: 552, target: 'mistlands', spawnX: 800, spawnY: 160 },
  ],
  enemies: [
    { id: 'watchtower-room1-dasher', kind: 'wolf', variant: 'dasher', x: 248, y: 416 },
    { id: 'watchtower-room2-dasher', kind: 'wolf', variant: 'dasher', x: 432, y: 400 },
    { id: 'watchtower-room2-caster', kind: 'wraith', variant: 'caster', x: 528, y: 336 },
    { id: CHAPTER_BOSS_ID, kind: 'boss', variant: 'weaver', x: 784, y: 176 },
  ],
};
