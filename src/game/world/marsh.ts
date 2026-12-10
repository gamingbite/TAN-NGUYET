import type { RectDefinition, ZoneDefinition } from '../model/types';

// V04-03 blockout of Đầm Nguyệt Lắng with the Bến Lau hub. Shallow pools are
// solid detours, not slow terrain, so combat timing is untouched. Every lane
// between pools, and between a pool and the border, is at least 64 px wide.
export const MARSH_POOLS: readonly RectDefinition[] = [
  { x: 96, y: 272, width: 160, height: 96 },
  { x: 336, y: 288, width: 96, height: 112 },
  { x: 528, y: 272, width: 128, height: 64 },
  { x: 560, y: 400, width: 96, height: 112 },
  { x: 240, y: 464, width: 144, height: 80 },
  { x: 784, y: 400, width: 64, height: 96 },
];

/** Safe hub: no enemy may spawn inside or within detection range of it. */
export const MARSH_HUB: RectDefinition = { x: 336, y: 64, width: 288, height: 176 };

export const MARSH_ZONE: ZoneDefinition = {
  id: 'marsh', name: 'Đầm Nguyệt Lắng', subtitle: 'Làng chài Bến Lau trên vùng trũng sương lắng · hình tạm',
  width: 960, height: 640, spawn: { x: 480, y: 112 }, background: 0x24393a,
  // Plank walks: hub floor, a central spine and three branches.
  paths: [
    { ...MARSH_HUB },
    { x: 448, y: 240, width: 64, height: 352 },
    { x: 112, y: 384, width: 400, height: 64 },
    { x: 448, y: 336, width: 320, height: 64 },
    { x: 704, y: 336, width: 64, height: 256 },
    { x: 704, y: 528, width: 192, height: 64 },
  ],
  obstacles: [
    { x: 0, y: 0, width: 960, height: 16 }, { x: 0, y: 624, width: 960, height: 16 },
    { x: 0, y: 16, width: 16, height: 608 }, { x: 944, y: 16, width: 16, height: 608 },
    ...MARSH_POOLS.map(pool => ({ ...pool })),
  ],
  // Existing props only; none adds collision beyond the obstacles above.
  decorations: [
    { kind: 'torch', x: 352, y: 88 }, { kind: 'torch', x: 608, y: 88 },
    { kind: 'fence', x: 368, y: 232 }, { kind: 'fence', x: 592, y: 232 },
    { kind: 'bush', x: 72, y: 248 }, { kind: 'bush', x: 280, y: 560 }, { kind: 'bush', x: 680, y: 264 },
    { kind: 'bush', x: 880, y: 384 }, { kind: 'bush', x: 160, y: 520 }, { kind: 'bush', x: 824, y: 200 },
    { kind: 'flower', x: 420, y: 216 }, { kind: 'flower', x: 536, y: 216 },
  ],
  objects: [
    // V04-06 brings dedicated art. Until then these three reuse town NPC
    // bodies (smith, merchant, elder) and are labelled as fallback art.
    { id: 'kiln-smith', kind: 'npc', role: 'kiln-smith', name: 'Thợ lò Bến Lau', x: 400, y: 144, nightX: 400, nightY: 144 },
    { id: 'changer', kind: 'npc', role: 'changer', name: 'Người đổi tiền', x: 480, y: 192, nightX: 480, nightY: 192 },
    { id: 'fisher', kind: 'npc', role: 'fisher', name: 'Người chài Bến Lau', x: 560, y: 144, nightX: 560, nightY: 144 },
    { id: 'marsh-mistlands', kind: 'exit', name: 'Trở về Tro Sương', x: 480, y: 48, target: 'mistlands', spawnX: 784, spawnY: 528 },
    { id: 'mud-west', kind: 'mud', name: 'Bùn Trăng phía tây', x: 176, y: 400 },
    { id: 'mud-mid', kind: 'mud', name: 'Bùn Trăng giữa đầm', x: 464, y: 480 },
    { id: 'mud-east', kind: 'mud', name: 'Bùn Trăng phía đông', x: 720, y: 352 },
    // V04-05. Opens once Q7 is accepted; lands at the cave mouth, never on the Boss floor.
    { id: 'marsh-mudcave', kind: 'exit', name: 'Cửa Hang Bùn Trăng', x: 864, y: 560, target: 'mudcave', spawnX: 96, spawnY: 320 },
  ],
  // V04-04. The scene spawns these only once Q6 has been accepted, so Q5
  // stays peaceful. Each home is farther from the hub than its detection range.
  enemies: [
    { id: 'marsh-leech-1', kind: 'slime', variant: 'leechling', x: 160, y: 496 },
    { id: 'marsh-leech-2', kind: 'slime', variant: 'leechling', x: 432, y: 576 },
    { id: 'marsh-leech-3', kind: 'slime', variant: 'leechling', x: 880, y: 320 },
    { id: 'marsh-stalker-1', kind: 'wolf', variant: 'reedstalker', x: 288, y: 416 },
    { id: 'marsh-stalker-2', kind: 'wolf', variant: 'reedstalker', x: 720, y: 384 },
    { id: 'marsh-stalker-3', kind: 'wolf', variant: 'reedstalker', x: 608, y: 568 },
  ],
};
