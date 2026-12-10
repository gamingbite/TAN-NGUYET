import type Phaser from 'phaser';
import { ACTOR_VISUAL_TIMING, actorActionPose, actorGestureProgress } from './ActorAnimationArt';
import { chapterActorStillKey } from './ChapterArt';
import { chapterResearcherMotionKey } from './ChapterNpcMotion';
import { chapterEnemyMotionKey, type ChapterBossVisualMove } from './ChapterEnemyMotion';
import { ordinaryIdleFrameKey } from './MotionFinishArt';
import { FALL_FRAMES, FLINCH_FRAMES, RUN_FPS, RUN_FRAMES, STRIKE_FRAMES } from './EnemyRig';

export interface ActorAnimationState {
  moving?: boolean;
  attacking?: boolean;
  phase?: 1 | 2;
  /** Telegraph occupies anticipation frames 1/2; actual strike frames 3/4. */
  attackProgress?: number;
  /** Existing Weaver move and transition progress; presentation only. */
  attackMove?: ChapterBossVisualMove;
  transitionProgress?: number;
  hurtRemaining?: number;
  deathElapsed?: number | null;
}

/**
 * Selects raster or procedural frames without moving/scaling an actor or changing tint.
 * Every frame keeps the original native size; foot hitboxes and hit flashes
 * remain owned by the scene. elapsedSeconds should be the paused game clock.
 */
export function updateActorVisual(
  sprite: Phaser.GameObjects.Sprite,
  baseKey: string,
  elapsedSeconds: number,
  state: ActorAnimationState = {},
): void {
  if (!sprite.active || !sprite.visible) return;
  const enemyMotion = chapterEnemyMotionKey(baseKey, elapsedSeconds, state,
    key => sprite.scene.textures.exists(key));
  if (enemyMotion) {
    if (sprite.texture.key !== enemyMotion) sprite.setTexture(enemyMotion);
    return;
  }
  const motion = chapterResearcherMotionKey(baseKey, elapsedSeconds, state,
    key => sprite.scene.textures.exists(key));
  if (motion) {
    if (sprite.texture.key !== motion) sprite.setTexture(motion);
    return;
  }
  const still = chapterActorStillKey(baseKey, state.phase ?? 1, key => sprite.scene.textures.exists(key));
  if (still) {
    if (sprite.texture.key !== still) sprite.setTexture(still);
    return;
  }
  const pve = ['mutant-wolf', 'eclipse-warden', 'eclipse-warden-phase2'].includes(baseKey);
  const boss = baseKey === 'boss' || baseKey === 'eclipse-warden';
  const npc = baseKey.startsWith('npc-');
  if (!boss && !npc && !pve && !['slime', 'wolf', 'wraith'].includes(baseKey)) return;

  const base = boss && state.phase === 2
    ? baseKey === 'eclipse-warden' ? 'eclipse-warden-phase2' : 'boss-phase2' : baseKey;
  let pose = '';
  const step = (progress: number, count: number) => Math.min(count, Math.floor(Math.max(0, progress) * count) + 1);
  if (state.deathElapsed !== undefined && state.deathElapsed !== null) {
    // Rigged eight-frame fall and burn-away when available, else the four native poses (same .4 s window).
    const progress = state.deathElapsed / ACTOR_VISUAL_TIMING.death;
    pose = !npc && sprite.scene.textures.exists(`${base}-fall1`) ? `fall${step(progress, FALL_FRAMES)}` : actorActionPose('death', progress);
  } else if ((state.hurtRemaining ?? 0) > 0) {
    // Rigged four-frame flinch when available, else the two native poses (same .22 s window).
    const progress = 1 - state.hurtRemaining! / ACTOR_VISUAL_TIMING.hurt;
    pose = !npc && sprite.scene.textures.exists(`${base}-flinch1`) ? `flinch${step(progress, FLINCH_FRAMES)}` : actorActionPose('hurt', progress);
  } else if (state.attacking) {
    // Rigged six-beat strike when available (beats 1-3 telegraph, 4-6 release), else the four native poses.
    if (!npc && sprite.scene.textures.exists(`${base}-strike1`)) {
      pose = `strike${Math.min(STRIKE_FRAMES, Math.floor(Math.max(0, state.attackProgress ?? .5) * STRIKE_FRAMES) + 1)}`;
    } else if (!npc) pose = actorActionPose('attack', state.attackProgress ?? .5);
  } else if (state.moving && !npc && sprite.scene.textures.exists(`${base}-run1`)) {
    // Rigged eight-frame locomotion cycle (hand-drawn walk poses plus secondary motion).
    pose = `run${Math.floor(Math.max(0, elapsedSeconds) * RUN_FPS) % RUN_FRAMES + 1}`;
  } else if (state.moving) {
    const frame = Math.floor(Math.max(0, elapsedSeconds) * 8) % 4;
    const fullWalk = sprite.scene.textures.exists(`${base}-walk3`) && sprite.scene.textures.exists(`${base}-walk4`);
    pose = fullWalk ? `walk${frame + 1}` : frame === 1 ? 'walk1' : frame === 3 ? 'walk2' : '';
  } else if (!npc && !pve) {
    const idleKey = ordinaryIdleFrameKey(base, elapsedSeconds, key => sprite.scene.textures.exists(key));
    if (idleKey) pose = idleKey.slice(base.length + 1);
  } else if (pve) {
    pose = `idle${Math.floor(Math.max(0, elapsedSeconds) * 5) % 4 + 1}`;
  } else if (npc) {
    const progress = actorGestureProgress(baseKey, elapsedSeconds);
    if (progress !== null && sprite.scene.textures.exists(`${base}-gesture1`)) pose = actorActionPose('gesture', progress);
    else if (Math.floor(Math.max(0, elapsedSeconds) * 8) % 29 === 28) pose = 'blink';
  }

  const requested = pose ? `${base}-${pose}` : base;
  const legacyAttack = pose.startsWith('attack') ? `${base}-attack` : base;
  const key = sprite.scene.textures.exists(requested) ? requested : sprite.scene.textures.exists(legacyAttack) ? legacyAttack : baseKey;
  if (sprite.texture.key !== key) sprite.setTexture(key);
}
