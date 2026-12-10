import type { EnemyDefinition, ItemId, WorldObject } from '../model/types';
import type { RasterArtSheet } from './ArtManifest';

/** V03-07 masters keep the native canvases used by the accepted encounters.
 * These are single stills, not animation clips. Missing art selects the whole
 * historical actor family; it must never borrow an old actor's moving poses. */
export const CHAPTER_ACTORS = [
  { key: 'npc-researcher', source: 'researcher', width: 24, height: 32, fallback: 'npc-alchemy' },
  { key: 'chapter-dasher', source: 'ash-dasher', width: 32, height: 28, fallback: 'wolf' },
  { key: 'chapter-caster', source: 'mist-caller', width: 28, height: 36, fallback: 'wraith' },
  { key: 'chapter-weaver', source: 'weaver-phase1', width: 48, height: 56, fallback: 'boss' },
  { key: 'chapter-weaver-phase2', source: 'weaver-phase2', width: 48, height: 56, fallback: 'boss-phase2' },
] as const;

export const CHAPTER_PROPS = [
  { key: 'chapter-camp-tent', source: 'camp-tent', width: 96, height: 64 },
  { key: 'chapter-mark', source: 'chapter-mark', width: 32, height: 48 },
  { key: 'chapter-rift', source: 'chapter-rift', width: 64, height: 48 },
  { key: 'chapter-tower-door', source: 'tower-door', width: 64, height: 80 },
] as const;

export const CHAPTER_UI_ART = [
  { key: 'item-ward-armor', source: 'ward-armor', width: 32, height: 32 },
  { key: 'chapter-researcher-portrait', source: 'researcher-portrait', width: 64, height: 64 },
] as const;

/** Import into the world manifest only after the actual PNGs have been
 * generated, inspected and finished to these exact native dimensions. */
export const CHAPTER_ART_SHEETS: readonly RasterArtSheet[] = [
  ...CHAPTER_ACTORS, ...CHAPTER_PROPS, ...CHAPTER_UI_ART,
].map(asset => ({
  id: `${asset.key}-v03`, path: `assets/chapter/v03/native/${asset.source}.png`,
  columns: 1, rows: 1,
  frames: [{ key: asset.key, column: 0, row: 0, width: asset.width, height: asset.height,
    state: 'static', stateFrame: 0, nativeFrame: true, paletteSnap: false }],
}));

type HasTexture = (key: string) => boolean;
type NPCRole = NonNullable<WorldObject['role']>;

export function isChapterActorArtBase(key: string): boolean {
  return CHAPTER_ACTORS.some(actor => actor.key === key);
}

/** Missing or incomplete local motion keeps the original master pose the same
 * through idle, movement, attack, hurt and death; scene effects retain their
 * existing timing. Never fall through to another identity's animation poses. */
export function chapterActorStillKey(baseKey: string, phase: 1 | 2,
  hasTexture: HasTexture): string | null {
  const actor = CHAPTER_ACTORS.find(candidate => candidate.key === baseKey);
  if (!actor) return null;
  if (baseKey === 'npc-researcher') return chapterNpcArtBase('researcher', hasTexture);
  if (baseKey === 'chapter-weaver' || baseKey === 'chapter-weaver-phase2') {
    const dedicated = hasTexture('chapter-weaver') && hasTexture('chapter-weaver-phase2');
    return dedicated ? phase === 2 ? 'chapter-weaver-phase2' : 'chapter-weaver'
      : phase === 2 ? 'boss-phase2' : 'boss';
  }
  return hasTexture(baseKey) ? baseKey : actor.fallback;
}

/** Return null for nonchapter enemies so callers keep their existing routing.
 * Both Boss masters must exist before using the dedicated Boss family. */
export function chapterEnemyArtBase(definition: Pick<EnemyDefinition, 'kind' | 'variant'>,
  hasTexture: HasTexture): string | null {
  if (definition.kind === 'wolf' && definition.variant === 'dasher') {
    return hasTexture('chapter-dasher') ? 'chapter-dasher' : 'wolf';
  }
  if (definition.kind === 'wraith' && definition.variant === 'caster') {
    return hasTexture('chapter-caster') ? 'chapter-caster' : 'wraith';
  }
  if (definition.kind === 'boss' && definition.variant === 'weaver') {
    return hasTexture('chapter-weaver') && hasTexture('chapter-weaver-phase2') ? 'chapter-weaver' : 'boss';
  }
  return null;
}

export function chapterNpcArtBase(role: NPCRole, hasTexture: HasTexture): string {
  if (role === 'researcher') return hasTexture('npc-researcher') && hasTexture('chapter-researcher-portrait')
    ? 'npc-researcher' : 'npc-alchemy';
  // v0.4 Bến Lau NPCs reuse town bodies until V04-06 art (labelled fallback).
  if (role === 'kiln-smith') return 'npc-forge';
  if (role === 'changer') return 'npc-merchant';
  if (role === 'fisher') return 'npc-elder';
  return `npc-${role}`;
}

/** Portrait/body share one identity choice even when only one file fails. */
export function chapterNpcPortraitKey(role: NPCRole, hasTexture: HasTexture): string | null {
  return role === 'researcher' && chapterNpcArtBase(role, hasTexture) === 'npc-researcher'
    ? 'chapter-researcher-portrait' : null;
}

/** Visual selection only. Read/closed/gate conditions remain scene/model data;
 * the art route adds no collision, interaction or persistent state. */
export function chapterObjectArtKey(definition: Pick<WorldObject, 'kind' | 'id'>,
  fallback: string, hasTexture: HasTexture): string {
  const dedicated = definition.kind === 'chapter-mark' ? 'chapter-mark'
    : definition.kind === 'chapter-rift' ? 'chapter-rift' : null;
  return dedicated && hasTexture(dedicated) ? dedicated : fallback;
}

/** A missing dedicated icon retains the existing traveling-armor fallback. */
export function itemArtKey(id: ItemId, hasTexture: HasTexture): string {
  return id === 'ward-armor'
    ? hasTexture('item-ward-armor') ? 'item-ward-armor' : 'item-armor'
    : `item-${id}`;
}

export interface ChapterRiftPresentationInput {
  closed: boolean;
  questActive: boolean;
  active: boolean;
  otherActive?: boolean;
  canClose: boolean;
  defeated: number;
}

export interface ChapterRiftPresentation {
  state: 'closed' | 'locked' | 'open' | 'guarded' | 'cleared';
  alpha: number;
  tint: number;
  label: string;
  color: string;
}

/** Describe the existing rift state without changing encounter eligibility or
 * persistent evidence. The scene/model still owns every interaction gate.
 * canClose is supplied by the encounter; the displayed count never grants it. */
export function chapterRiftPresentation(name: string,
  input: Readonly<ChapterRiftPresentationInput>): ChapterRiftPresentation {
  if (input.closed) return { state: 'closed', alpha: .4, tint: 0xffffff,
    label: `${name} · Đã khép`, color: '#c5d4d0' };
  if (input.active) {
    if (input.canClose) return { state: 'cleared', alpha: 1, tint: 0xa7edb8,
      label: `${name} · E khép`, color: '#b4f2c3' };
    const defeated = Number.isFinite(input.defeated) ? Math.max(0, Math.min(2, Math.trunc(input.defeated))) : 0;
    return { state: 'guarded', alpha: 1, tint: 0xffc18d,
      label: `${name} · Đã hạ ${defeated}/2`, color: '#ffcc96' };
  }
  if (input.otherActive) return { state: 'locked', alpha: 1, tint: 0xffffff,
    label: `${name} · Chờ khe đang mở`, color: '#e7dbbe' };
  if (input.questActive) return { state: 'open', alpha: 1, tint: 0xb0e9ed,
    label: `${name} · Mở · E điều tra`, color: '#b0edf0' };
  return { state: 'locked', alpha: 1, tint: 0xffffff,
    label: `${name} · Chưa nhận nhiệm vụ`, color: '#e7dbbe' };
}
