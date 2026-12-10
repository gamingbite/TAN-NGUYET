import Phaser from 'phaser';
import type { GameSession } from './model/types';
import type { SoundFeedback } from './audio/SoundFeedback';
import { DemoScene, type DemoSceneCallbacks } from './scenes/DemoScene';

export function createDemoGame(parent: HTMLElement, session: GameSession, callbacks: DemoSceneCallbacks, sound: SoundFeedback): Phaser.Game {
  let game: Phaser.Game;
  // Integer camera magnification keeps every source pixel the same size.
  // Desktop framing stays near the original view; narrow windows use 1× so
  // distant enemies and their warnings remain visible beside the player.
  const resizeCamera = (): void => {
    if (!world.cameras?.main) return;
    const zoom = Math.max(1, Math.round(1.2 * Math.max(1, Math.min(game.scale.width / 800, game.scale.height / 450))));
    world.cameras.main.setZoom(zoom);
  };
  const world = new DemoScene(session, { ...callbacks, ready: () => { resizeCamera(); callbacks.ready(); } }, sound);
  game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: parent.clientWidth,
    height: parent.clientHeight,
    backgroundColor: '#152a21',
    pixelArt: true,
    antialias: false,
    scale: { mode: Phaser.Scale.RESIZE, autoCenter: Phaser.Scale.CENTER_BOTH },
    physics: { default: 'arcade', arcade: { gravity: { x: 0, y: 0 }, debug: false } },
    scene: [world],
    audio: { noAudio: true },
    // The game never uses Phaser's built-in Pre/Post FX (glow, bloom, blur…);
    // compiling those shader pipelines cost ~250ms of every game start.
    disablePreFX: true,
    disablePostFX: true,
    // Load PNGs straight into <img> elements instead of XHR → Blob → object
    // URL → <img>: no second in-memory copy per sheet, and sheets the title
    // screen already fetched (B2 bodies) come from the browser's cache.
    loader: { imageLoadType: 'HTMLImageElement' },
  });
  // Phaser installs ScaleManager during boot, after the constructor returns.
  game.events.once(Phaser.Core.Events.READY, () => { game.scale.on(Phaser.Scale.Events.RESIZE, resizeCamera); });
  game.events.once(Phaser.Core.Events.DESTROY, () => {
    game.scale.off(Phaser.Scale.Events.RESIZE, resizeCamera);
  });
  return game;
}
