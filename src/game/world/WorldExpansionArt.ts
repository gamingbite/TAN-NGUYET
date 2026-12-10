import type Phaser from 'phaser';
import type { DecorationDefinition, ZoneDefinition, ZoneId } from '../model/types';
import type { RasterArtSheet } from './ArtManifest';

/** Prepared native canvases from the generated prop kit. Packing cells are
 * 128 px; every object retains the dimensions of the existing decoration. */
export const WORLD_EXPANSION_PROPS = [
  ['house-warm', 112, 96], ['house-sage', 112, 96], ['house-stone', 112, 96], ['house-worn', 112, 96],
  ['tree-round', 48, 64], ['tree-autumn', 48, 64], ['forest-tree-pine', 48, 64], ['forest-tree-gnarled', 48, 64],
  ['rock-moss', 36, 28], ['rock-cracked', 36, 28], ['bush-bloom', 30, 24], ['flower-clump', 16, 18],
  ['profession-forge-flame0', 32, 40], ['profession-forge-flame1', 32, 40],
  ['profession-alchemy-vapor0', 32, 40], ['profession-alchemy-vapor1', 32, 40],
] as const;

/** NESW bits mark the outside edge of a road, never neighbouring rectangles
 * within the road union. The 45 masks reuse the existing AI terrain pixels. */
export const TERRAIN_EDGE_FAMILIES = ['town', 'forest', 'dungeon'] as const;
/** Ruins reuses the accepted forest terrain rather than inventing tile keys. */
export function terrainArtFamily(zone: ZoneId): typeof TERRAIN_EDGE_FAMILIES[number] {
  return zone === 'town' ? 'town' : zone === 'dungeon' || zone === 'watchtower' || zone === 'mudcave' ? 'dungeon' : 'forest';
}
export const TERRAIN_EDGE_WIDTH = 8;
const EDGE_DIRECTIONS = [[0, -1, 1], [1, 0, 2], [0, 1, 4], [-1, 0, 8]] as const;
export const WORLD_EXPANSION_SHEETS: readonly RasterArtSheet[] = [{
  id: 'world-expansion-forge-v3', path: 'assets/atlases/world_expansion_forge_v3.png', columns: 4, rows: 4,
  frames: WORLD_EXPANSION_PROPS.map(([key, width, height], index) => ({
    key, width, height, column: index % 4, row: Math.floor(index / 4),
    state: 'static', nativeFrame: true, paletteSnap: false, bottomPadding: 1,
    sourceRect: { x: (index % 4) / 4, y: Math.floor(index / 4) / 4, width: width / 512, height: height / 512 },
  })),
}, {
  id: 'terrain-edges-forge-v3', path: 'assets/atlases/terrain_edges_forge_v3.png', columns: 15, rows: 3,
  frames: TERRAIN_EDGE_FAMILIES.flatMap((family, row) => Array.from({ length: 15 }, (_, index) => ({
    key: `terrain-edge-${family}-${index + 1}`, column: index, row, width: 32, height: 32,
    tile: true, state: 'static' as const, nativeFrame: true, paletteSnap: false,
  }))),
}];

export function getDecorationArtKey(zone: ZoneId, decoration: DecorationDefinition, fallback: string,
  hasTexture: (key: string) => boolean): string {
  if (zone === 'ruins') {
    const landmark = decoration.kind === 'pillar' ? 'pve-pillar'
      : decoration.kind === 'rock' && decoration.variant === 77 ? 'pve-altar' : '';
    if (landmark && hasTexture(landmark)) return landmark;
  }
  const pick = Math.abs(Math.round(decoration.x * 17 + decoration.y * 13 + (decoration.variant ?? 0) * 7));
  const variants = decoration.kind === 'house' ? ['house-warm', 'house-sage', 'house-stone', 'house-worn']
    : decoration.kind === 'tree' ? terrainArtFamily(zone) === 'forest'
      ? ['forest-tree', 'forest-tree-pine', 'forest-tree-gnarled'] : ['tree', 'tree-round', 'tree-autumn']
      : decoration.kind === 'rock' ? ['rock', 'rock-moss', 'rock-cracked']
        : decoration.kind === 'bush' ? ['bush-bloom'] : decoration.kind === 'flower' ? ['flower-clump'] : [];
  if (!variants.length) return fallback;
  const key = variants[pick % variants.length];
  return key && hasTexture(key) ? key : fallback;
}

export function getProfessionAmbientKey(kind: 'forge' | 'alchemy', elapsedSeconds: number): string {
  const frame = Math.floor(Math.max(0, elapsedSeconds) * 5) % 2;
  return `profession-${kind === 'forge' ? 'forge-flame' : 'alchemy-vapor'}${frame}`;
}

/** Pixel coverage belongs to the original road rectangles. The mask is a
 * rendering tool only; navigation, collision, interaction and save ignore it. */
export function getPathCoverage(zone: Pick<ZoneDefinition, 'width' | 'height' | 'paths'>): Uint8Array {
  const coverage = new Uint8Array(zone.width * zone.height);
  for (const path of zone.paths) {
    for (let y = Math.max(0, Math.ceil(path.y)); y < Math.min(zone.height, path.y + path.height); y++) {
      coverage.fill(1, y * zone.width + Math.max(0, Math.ceil(path.x)),
        y * zone.width + Math.min(zone.width, Math.ceil(path.x + path.width)));
    }
  }
  return coverage;
}

/** Distances to the road union's exterior. Overlapping road rectangles are
 * measured as one surface, preventing false lines across their joins. */
export function getPathEdgeSample(coverage: Uint8Array, width: number, height: number, x: number, y: number):
  { mask: number; sourceX: number; sourceY: number } {
  if (!coverage[y * width + x]) return { mask: 0, sourceX: 0, sourceY: 0 };
  let mask = 0, sourceX = x % 32, sourceY = y % 32;
  for (const [dx, dy, bit] of EDGE_DIRECTIONS) {
    for (let distance = 0; distance < TERRAIN_EDGE_WIDTH; distance++) {
      const px = x + dx * (distance + 1), py = y + dy * (distance + 1);
      if (px >= 0 && px < width && py >= 0 && py < height && coverage[py * width + px] === 1) continue;
      mask |= bit;
      if (bit === 1) sourceY = distance;
      else if (bit === 2) sourceX = 31 - distance;
      else if (bit === 4) sourceY = 31 - distance;
      else sourceX = distance;
      break;
    }
  }
  return { mask, sourceX, sourceY };
}

export function paintTerrainEdgeArt(scene: Phaser.Scene, zone: ZoneDefinition): boolean {
  const keys = Array.from({ length: 15 }, (_, index) => `terrain-edge-${terrainArtFamily(zone.id)}-${index + 1}`);
  // Derivatives match the Forge v2 terrain only. Older terrain/procedural
  // remains complete when either prepared source sheet is unavailable.
  if (!scene.textures.exists('art-source-terrain-tiles-forge-v2') || keys.some(key => !scene.textures.exists(key))) return false;
  const signature = JSON.stringify([zone.width, zone.height, zone.paths]);
  let hash = 2166136261;
  for (let index = 0; index < signature.length; index++) hash = Math.imul(hash ^ signature.charCodeAt(index), 16777619);
  const textureKey = `terrain-edge-cache-forge-v3-${zone.id}-${hash >>> 0}`;
  if (!scene.textures.exists(textureKey)) {
    const sourcePixels = keys.map(key => {
      const image = scene.textures.get(key).getSourceImage() as HTMLCanvasElement | HTMLImageElement;
      const canvas = document.createElement('canvas'); canvas.width = 32; canvas.height = 32;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('Không tạo được canvas chuyển tiếp terrain.');
      context.drawImage(image, 0, 0); return context.getImageData(0, 0, 32, 32).data;
    });
    const canvas = document.createElement('canvas'); canvas.width = zone.width; canvas.height = zone.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Không tạo được canvas biên đường.');
    const pixels = context.createImageData(zone.width, zone.height);
    const coverage = getPathCoverage(zone);
    for (let y = 0; y < zone.height; y++) for (let x = 0; x < zone.width; x++) {
      const { mask, sourceX, sourceY } = getPathEdgeSample(coverage, zone.width, zone.height, x, y);
      if (!mask) continue;
      const source = sourcePixels[mask - 1];
      const sourceIndex = (sourceY * 32 + sourceX) * 4, targetIndex = (y * zone.width + x) * 4;
      pixels.data.set(source.subarray(sourceIndex, sourceIndex + 4), targetIndex);
    }
    context.putImageData(pixels, 0, 0);
    scene.textures.addCanvas(textureKey, canvas)?.setFilter(0);
  }
  scene.add.image(0, 0, textureKey).setOrigin(0).setDepth(zone.id === 'town' ? -82.5 : -88.5)
    .setAlpha(zone.id === 'town' ? .4 : .48).setData('terrain-edge-overlay', zone.id);
  return true;
}
