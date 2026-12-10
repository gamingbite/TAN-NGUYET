import type Phaser from 'phaser';
import type { RasterArtSheet } from './ArtManifest';

/** Four generated effect phases per action, Forge registered/pixel-finished.
 * These are VFX sheets, not character animation or AI video. Gameplay still
 * owns the bolt's 12×12 body, swept contacts and the judgment warning radius. */
export const CLERIC_SPELL_ART_SHEETS: readonly RasterArtSheet[] = [
  ['holy-bolt', 16], ['cleric-heal', 64], ['cleric-judgment', 96],
].map(([name, size]) => ({
  id: `${name}-forge-v3`, path: `assets/atlases/${String(name).replaceAll('-', '_')}_forge_v3.png`,
  columns: 4, rows: 1,
  frames: Array.from({ length: 4 }, (_, stateFrame) => ({
    key: `${name}${stateFrame}`, column: stateFrame, row: 0, width: Number(size), height: Number(size),
    state: 'attack', stateFrame, nativeFrame: true, paletteSnap: false,
  })),
}));

export const CLERIC_SPELL_VISUAL = {
  boltFps: 12, healDuration: .48, judgmentDuration: .36,
  // Forge common source scales produce ground-ring roots at (32,40) and
  // (48,64.08). Anchor these roots over the real player foot/cast center;
  // centering the whole glow/shaft canvas would move the floor seal.
  healOrigin: { x: .5, y: .625 }, judgmentOrigin: { x: .5, y: .6675 },
} as const;

export function holyBoltArtKey(elapsedSeconds: number): string {
  return `holy-bolt${Math.floor(Math.max(0, elapsedSeconds) * CLERIC_SPELL_VISUAL.boltFps) % 4}`;
}

/** A missing first phase can begin on the old 12px projectile and recover on
 * a later loaded phase. Apply its whole visual registration on either path,
 * preserving the original body center when the image canvas becomes 16px. */
export function applyHolyBoltArt(sprite: Phaser.Physics.Arcade.Image, elapsedSeconds: number): boolean {
  const key = holyBoltArtKey(elapsedSeconds);
  if (!sprite.scene.textures.exists(key)) return false;
  const body = sprite.body as Phaser.Physics.Arcade.Body;
  sprite.setTexture(key).clearTint().setRotation(Math.atan2(body.velocity.y, body.velocity.x));
  body.setSize(12, 12).setOffset(2, 2);
  return true;
}

interface SpellVisual {
  image: Phaser.GameObjects.Image; action: 'cleric-heal' | 'cleric-judgment';
  elapsed: number; duration: number; follow?: Phaser.GameObjects.Sprite;
}

/** Local visual objects advance only when the world supplies its game-clock
 * dt. No browser timers, damage callbacks, physics bodies or save data. */
export class ClericSpellVisuals {
  private active: SpellVisual[] = [];
  constructor(private readonly scene: Phaser.Scene) {}

  heal(player: Phaser.GameObjects.Sprite): boolean {
    if (!this.scene.textures.exists('cleric-heal0')) return false;
    const image = this.scene.add.image(player.x, player.y + 13, 'cleric-heal0')
      .setOrigin(CLERIC_SPELL_VISUAL.healOrigin.x, CLERIC_SPELL_VISUAL.healOrigin.y)
      .setDepth(player.y + 55).setAlpha(.9).setData('cleric-spell-effect', 'heal');
    this.active.push({ image, action: 'cleric-heal', elapsed: 0,
      duration: CLERIC_SPELL_VISUAL.healDuration, follow: player });
    return true;
  }

  seal(x: number, y: number): Phaser.GameObjects.Image | null {
    if (!this.scene.textures.exists('cleric-judgment0')) return null;
    return this.scene.add.image(x, y, 'cleric-judgment0')
      .setOrigin(CLERIC_SPELL_VISUAL.judgmentOrigin.x, CLERIC_SPELL_VISUAL.judgmentOrigin.y)
      .setDepth(1449).setAlpha(.4).setData('cleric-spell-effect', 'judgment-seal');
  }

  judgment(x: number, y: number): boolean {
    if (!this.scene.textures.exists('cleric-judgment1')) return false;
    const image = this.scene.add.image(x, y, 'cleric-judgment1')
      .setOrigin(CLERIC_SPELL_VISUAL.judgmentOrigin.x, CLERIC_SPELL_VISUAL.judgmentOrigin.y)
      .setDepth(1700).setAlpha(.9).setData('cleric-spell-effect', 'judgment-impact');
    this.active.push({ image, action: 'cleric-judgment', elapsed: 0,
      duration: CLERIC_SPELL_VISUAL.judgmentDuration });
    return true;
  }

  update(dt: number): void {
    this.active = this.active.filter(effect => {
      if (!effect.image.active) return false;
      effect.elapsed += Math.max(0, dt);
      if (effect.elapsed >= effect.duration || effect.follow && !effect.follow.active) {
        effect.image.destroy(); return false;
      }
      const progress = effect.elapsed / effect.duration;
      // Judgment's first phase stays on the warning until the real cast has
      // resolved. Its impact begins at phase1, avoiding a second preparation.
      const frame = effect.action === 'cleric-judgment'
        ? 1 + Math.min(2, Math.floor(progress * 3)) : Math.min(3, Math.floor(progress * 4));
      const key = `${effect.action}${frame}`;
      if (this.scene.textures.exists(key)) effect.image.setTexture(key);
      effect.image.setAlpha(.9 * (1 - Math.max(0, progress - .6) / .4));
      if (effect.follow) effect.image.setPosition(effect.follow.x, effect.follow.y + 13).setDepth(effect.follow.y + 55);
      return true;
    });
  }

  destroy(): void {
    for (const effect of this.active) effect.image.destroy();
    this.active = [];
  }
}
