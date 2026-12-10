import type { RasterArtSheet } from './ArtManifest';

/** Native icons for existing actions and a library of future companion
 * commands. Library artwork does not enable an unimplemented command. */
export const SKILL_ICON_IDS = [
  'sword-spin', 'sword-cleave', 'mage-bolts', 'mage-nova',
  'archer-pierce', 'archer-retreat', 'cleric-heal', 'cleric-judgment',
  'attack', 'dodge', 'hp-potion', 'mp-potion',
  'mining', 'forge', 'alchemy', 'follow',
  'companion-attack', 'companion-defend', 'companion-retreat', 'companion-hold',
] as const;

export const SKILL_ART_SHEETS: readonly RasterArtSheet[] = [{
  id: 'skill-icons-forge-v3', path: 'assets/atlases/skill_icons_forge_v3.png', columns: 4, rows: 5,
  frames: SKILL_ICON_IDS.map((id, index) => ({
    key: `skill-${id}`, column: index % 4, row: Math.floor(index / 4), width: 32, height: 32,
    state: 'static', stateFrame: 0, nativeFrame: true, paletteSnap: false,
  })),
}];
