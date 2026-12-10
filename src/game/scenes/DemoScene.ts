import Phaser from 'phaser';
import type { ActionResult, ChapterMarkId, ChapterRiftId, CompanionCommand, GameSession, WorldObject, ZoneId, EnemyDefinition, ItemId, RectDefinition } from '../model/types';
import { companionEnteredZone, dismissCompanion } from '../model/companion';
import { CompanionController } from '../runtime/CompanionController';
import { companionFrameKey, ensureCompanionFallback } from '../world/CompanionArt';
import { ITEMS } from '../model/catalog';
import { equippedPower } from '../model/enhancement';
import { damageMultiplier, speedMultiplier, takenMultiplier, tickBuff } from '../model/buffs';
import { addItem, gainXp, healedLivingHp, maxHp, maxMp, recordChapterBossDefeat, recordChapterMark, recordChapterRiftClosed, recordMarshBossDefeat, recordMarshKill, recordPveKill, respawn, updateQuests } from '../model/state';
import { CHAPTER_MARK_IDS, CHAPTER_RIFT_IDS } from '../model/chapter';
import { copperAfterCredit, creditCopper } from '../model/wallet';
import { getZone, isRuntimeZone, ZONES, ZONE_NAMES } from '../world/maps';
import { MARSH_HUB, MARSH_POOLS } from '../world/marsh';
import { MUDCAVE_ARENA, MUDCAVE_TUNNEL } from '../world/mudcave';
import { generateWorldTextures, generatePlayerTexture } from '../world/textures';
import { armorAppearanceId } from '../world/ArmorAppearance';
import { updateActorVisual } from '../world/ActorVisuals';
import { chapterEnemyArtBase, chapterNpcArtBase, chapterObjectArtKey, chapterRiftPresentation } from '../world/ChapterArt';
import { ACTOR_VISUAL_TIMING } from '../world/ActorAnimationArt';
import { chapterEnemyMotionAvailable, isChapterEnemyMotionBase } from '../world/ChapterEnemyMotion';
import { ClericSpellVisuals, applyHolyBoltArt } from '../world/ClericSpellArt';
import { getDecorationArtKey } from '../world/WorldExpansionArt';
import { loadWorldArt, installWorldArt, paintTerrainArt } from '../world/RasterArt';
import { WorldAtmosphere, prefersReducedMotion, type LightSource } from '../world/fx/WorldAtmosphere';
import { PixelFxLayer, aimAlong, impactFx, meleeSwing, styleOptions, type FxStyle, type PixelFxHandle } from '../world/fx/PixelFx';
import { AmbientFx } from '../world/fx/AmbientFx';
import { EnvironmentDressing, houseWindowLights } from '../world/fx/EnvironmentDressing';
import { EnemyFx } from '../world/fx/EnemyFx';
import { installEnemyRig } from '../world/EnemyRig';
import { TOWN_LAMPS } from '../world/TownVisuals';
import { loadPlayerArt, installPlayerArt } from '../world/PlayerArt';
import { playerAnimationPose } from '../world/PlayerAnimation';
import { createVillageLife, type VillageLife } from '../world/VillageLife';
import { NavigationGrid, segmentBlocked, type Point } from '../runtime/navigation';
import { circleEntryFraction, firstWallFraction } from '../runtime/archer';
import { getGuidanceWaypoint, getQuestGuidance, type QuestGuidance } from '../runtime/questGuidance';
import { DEFAULT_SETTINGS, type GameSettings } from '../model/settings';
import { BALANCE } from '../runtime/balance';
import { bossName, enemyArtBase, enemyStrike, enemyTuning } from '../runtime/pve';
import { CHAPTER_BALANCE, CHAPTER_RIFT_SPAWNS, ChapterEncounter, chapterDashStep, chapterEnemyTuning, isChapterEnemy } from '../runtime/chapter';
import { isMarshEnemy, isReedstalker, MARSH_BALANCE, MARSH_ENEMY_TINT, marshDropsScale, marshEnemyName, marshEnemyTuning,
  rectContains } from '../runtime/marshEnemies';
import { isLeechMother, LEECH_MOTHER_BALANCE, LEECH_MOTHER_TINT, leechMotherCue, leechMotherMove, leechMotherTuning,
  type LeechMotherMove } from '../runtime/leechMother';
import { TOWER_ROOMS, towerEnemyRoom, towerRoomBoundaries, towerRoomContains } from '../runtime/tower';
import { isWeaver, WEAVER_BALANCE, weaverFanPaths, weaverMaximumHp, weaverMove, type WeaverAttackState } from '../runtime/weaver';
import { ensurePveFallbacks } from '../world/PveArt';
import type { SoundFeedback } from '../audio/SoundFeedback';

const sceneEnemyTuning = (definition: EnemyDefinition) => chapterEnemyTuning(definition) ?? marshEnemyTuning(definition) ?? leechMotherTuning(definition) ?? enemyTuning(definition);
const CHAPTER_SAFE_CAMP = { x: 32, y: 400, width: 224, height: 176 };
/** Same 4px bar geometry as before, framed so it reads on any ground:
 * 1px dark outline, empty track, fill with a 1px highlight and shade. */
function paintEnemyBar(bar: Phaser.GameObjects.Graphics, width: number, y: number, ratio: number, color: number): Phaser.GameObjects.Graphics {
  const left = -width / 2, fill = Math.round(width * Phaser.Math.Clamp(ratio, 0, 1));
  bar.clear().fillStyle(0x0a1012, .9).fillRect(left - 1, y - 1, width + 2, 6)
    .fillStyle(0x2b1f1d, .95).fillRect(left, y, width, 4);
  if (fill > 0) bar.fillStyle(color, 1).fillRect(left, y, fill, 4)
    .fillStyle(0xffffff, .3).fillRect(left, y, fill, 1)
    .fillStyle(0x000000, .25).fillRect(left, y + 3, fill, 1);
  return bar;
}
const PANEL_KEYS = [['I', 'inventory'], ['J', 'quests'], ['C', 'craft'], ['M', 'map'], ['H', 'help'], ['ESC', 'pause']] as const;

export interface DemoSceneCallbacks {
  interaction: (object: WorldObject) => void;
  nearby: (text: string, progress?: number) => void;
  ready: () => void;
  potion: (id: ItemId) => void;
  panel: (panel: 'inventory' | 'quests' | 'craft' | 'map' | 'help' | 'pause') => void;
  /** Visible page HUD/notice boxes over the canvas (CSS px); rift labels keep clear of them. */
  screenOverlays?: () => readonly DOMRectReadOnly[];
}

interface ObjectActor {
  definition: WorldObject;
  sprite: Phaser.GameObjects.Sprite;
  label: Phaser.GameObjects.Text;
  remaining: number;
}
interface EnemyActor {
  definition: EnemyDefinition;
  sprite: Phaser.Physics.Arcade.Sprite;
  bar: Phaser.GameObjects.Graphics;
  label: Phaser.GameObjects.Text | null;
  hp: number;
  maxHp: number;
  phase: number;
  mode: 'idle' | 'chase' | 'telegraph' | 'dead' | 'dash' | 'burst' | 'recovery' | 'transition';
  cooldown: number;
  windup: number;
  strikeVisual: number;
  hurtVisual: number;
  deathVisual: number | null;
  windupDuration: number;
  targetX: number;
  targetY: number;
  targetKind: 'player' | 'companion';
  aggroKind: 'player' | 'companion';
  aimX: number;
  aimY: number;
  respawn: number;
  warning: Phaser.GameObjects.Graphics | null;
  /** Rift label's resting y from the enemy update; layout places text from here each frame. */
  labelHomeY?: number;
  leechMove?: LeechMotherMove | null;
  path: Point[];
  routeTimer: number;
  chapterAttack?: { direction: Point; remaining: number; distance: number; hit: boolean };
  weaverAttack?: WeaverAttackState;
}
interface ProjectileActor {
  sprite: Phaser.Physics.Arcade.Image;
  damage: number;
  friendly: boolean;
  life: number;
  arrow?: boolean;
  holy?: boolean;
  remainingHits?: number;
  hitTargets?: Set<EnemyActor>;
  previous?: Point;
  visualElapsed?: number;
  chapter?: boolean;
  arena?: RectDefinition;
  weaver?: boolean;
}
type LootActor = { sprite: Phaser.GameObjects.Sprite; quantity: number; warned: boolean } & (
  { kind: 'item'; itemId: ItemId } | { kind: 'copper'; label: Phaser.GameObjects.Text }
);
interface ClericArea {
  origin: Point; center: Point; zone: ZoneId; remaining: number; damage: number;
  warning: Phaser.GameObjects.Graphics;
  seal?: Phaser.GameObjects.Image | null;
  /** pixelfx rune ring turning under the pending judgment (presentation only). */
  rune?: PixelFxHandle | null;
}
/** Spark tint of the atmosphere burst that accompanies each impact style. */
const IMPACT_SPARK: Record<FxStyle, number> = {
  blade: 0xffe2a8, arrow: 0xd8ecaa, arcane: 0xc9b3ff, holy: 0xffecb0, guard: 0xf0c890,
};
export type QuestGuidanceStatus =QuestGuidance & { near: boolean; reachable: boolean };
type Keys = Record<'W' | 'A' | 'S' | 'D' | 'E' | 'SPACE' | 'SHIFT' | 'ONE' | 'TWO' | 'Q' | 'R' | 'I' | 'J' | 'C' | 'M' | 'H' | 'ESC', Phaser.Input.Keyboard.Key>;

export class DemoScene extends Phaser.Scene {
  private player!: Phaser.Physics.Arcade.Sprite;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keys!: Keys;
  private obstacles!: Phaser.Physics.Arcade.StaticGroup;
  private projectiles!: Phaser.Physics.Arcade.Group;
  private actors: ObjectActor[] = [];
  private enemies: EnemyActor[] = [];
  private chapterEncounter = new ChapterEncounter();
  private marshEnemiesSpawned = false;
  private shots: ProjectileActor[] = [];
  private clericArea: ClericArea | null = null;
  private clericSpellVisuals: ClericSpellVisuals | null = null;
  private companion: CompanionController | null = null;
  private loot: LootActor[] = [];
  private fog!: Phaser.GameObjects.Graphics;
  private atmosphere!: WorldAtmosphere;
  private pixelFx!: PixelFxLayer;
  /** Zone critters, combat stance ring, cleric halo and footstep dust (presentation only). */
  private ambientFx!: AmbientFx;
  private dressing!: EnvironmentDressing;
  private enemyFx!: EnemyFx;
  /** Swordsman swing visuals: which combo step played last, and how long the chain stays open. */
  private meleeCombo = 0;
  private meleeComboTimer = 0;
  /** Per-frame scratch vectors; values are rebuilt every update. */
  private readonly inputDirection = new Phaser.Math.Vector2();
  private readonly labelOrder: ObjectActor[] = [];
  private readonly labelDistances = new Map<ObjectActor, number>();
  private screenOverlayRead = -Infinity;
  private screenOverlayRects: readonly DOMRectReadOnly[] = [];
  private canvasRect: DOMRect | null = null;
  /** Discovery cache for the current zone entry; rebuilt whenever the saved
   * array is replaced elsewhere (load, migration, tests). */
  private revealCache: { atmosphere: WorldAtmosphere; zone: ZoneId; source: string[]; cells: Set<string>; column: number; row: number } | null = null;
  private readonly reducedMotion = prefersReducedMotion();
  private readonly flashTimers = new Map<Phaser.GameObjects.Sprite, Phaser.Time.TimerEvent>();
  private readonly movementScratch = new Phaser.Math.Vector2();
  private playerGround!: Phaser.GameObjects.Ellipse;
  private dusk!: Phaser.GameObjects.Rectangle;
  private pickaxe!: Phaser.GameObjects.Graphics;
  private facing = new Phaser.Math.Vector2(0, 1);
  private attackTimer = 0;
  private skillTimers = [0, 0];
  private dodgeTimer = 0;
  private dodgeCooldown = 0;
  private retreatTimer = 0;
  private retreatDirection = new Phaser.Math.Vector2();
  private invulnerable = 0;
  private combatTimer = 0;
  private mining = 0;
  private miningId = '';
  private miningBlocked = false;
  private hudTimer = 0;
  private fogTimer = 0;
  private lastTexture = '';
  private deathPending = false;
  private transitionPending = false;
  private lastDayPeriod = '';
  private animationTime = 0;
  private attackPose = 0;
  private attackPoseDuration = .18;
  private attackPoseStartedFrame = -1;
  private hurtPose = 0;
  private deathElapsed: number | null = null;
  private villageLife: VillageLife | null = null;
  private settings: GameSettings = { ...DEFAULT_SETTINGS };
  private navigation!: NavigationGrid;
  private bossNavigation!: NavigationGrid;
  private guideNavigation!: NavigationGrid;
  private guideArrow!: Phaser.GameObjects.Graphics;
  private guideMarker!: Phaser.GameObjects.Graphics;
  private guidePath: Point[] = [];
  private guideTarget = '';
  private guideGoal: Point | null = null;
  private guideTimer = 0;
  private guideReachable = true;
  private artStatus = { worldFrames: 0, playerFrames: 0, missing: 0, warnings: 0 };

  constructor(private session: GameSession, private callbacks: DemoSceneCallbacks, private feedback: SoundFeedback) {
    super('world');
  }

  preload(): void {
    loadWorldArt(this);
    loadPlayerArt(this);
  }

  getArtStatus(): Readonly<typeof this.artStatus> { return this.artStatus; }

  create(): void {
    const state = this.session.state;
    const zone = getZone(state.world.zone);
    const keyboard = this.input.keyboard;
    if (!keyboard) throw new Error('Không thể khởi tạo bàn phím.');
    this.actors = []; this.enemies = []; this.shots = []; this.loot = [];
    this.chapterEncounter.reset();
    this.clericArea = null;
    this.mining = 0; this.miningId = ''; this.miningBlocked = false;
    this.attackTimer = 0; this.skillTimers = [0, 0];
    this.attackPose = 0; this.attackPoseDuration = .18; this.animationTime = 0;
    this.attackPoseStartedFrame = -1;
    this.hurtPose = 0; this.deathElapsed = null;
    this.dodgeTimer = 0; this.dodgeCooldown = 0;
    this.retreatTimer = 0; this.retreatDirection.set(0, 0);
    this.hudTimer = 0; this.fogTimer = 0;
    this.guidePath = []; this.guideTarget = ''; this.guideGoal = null; this.guideTimer = 0; this.guideReachable = true;
    this.deathPending = false; this.transitionPending = false; this.combatTimer = 0; this.invulnerable = 1;
    this.session.inCombat = false; this.lastDayPeriod = '';
    this.cursors = keyboard.createCursorKeys();
    this.keys = keyboard.addKeys('W,A,S,D,E,SPACE,SHIFT,ONE,TWO,Q,R,I,J,C,M,H,ESC') as Keys;
    const worldArt = installWorldArt(this);
    const playerArt = installPlayerArt(this);
    this.artStatus = { worldFrames: worldArt.installed.length, playerFrames: playerArt.installed,
      missing: worldArt.missing.length, warnings: worldArt.warnings.length + playerArt.warnings.length };
    generateWorldTextures(this);
    ensurePveFallbacks(this);
    // Code-rigged six-frame run and strike cycles cut from the native enemy art (presentation only).
    installEnemyRig(this);
    this.clericSpellVisuals = new ClericSpellVisuals(this);
    this.companion = null;
    this.navigation = new NavigationGrid(zone, 9);
    this.bossNavigation = new NavigationGrid(zone, 14);
    this.guideNavigation = new NavigationGrid(zone, 7);
    this.atmosphere = new WorldAtmosphere(this, zone, this.zoneLights(zone));
    this.pixelFx = new PixelFxLayer(this, !this.reducedMotion);
    this.ambientFx = new AmbientFx(this, zone, !this.reducedMotion);
    this.dressing = new EnvironmentDressing(this, zone, !this.reducedMotion);
    this.enemyFx = new EnemyFx(this, this.atmosphere, !this.reducedMotion);
    this.drawTerrain();
    this.villageLife = createVillageLife(this, zone, state.world.elapsedSeconds);
    this.obstacles = this.physics.add.staticGroup();
    for (const obstacle of zone.obstacles) {
      const rectangle = this.add.rectangle(obstacle.x + obstacle.width / 2, obstacle.y + obstacle.height / 2, obstacle.width, obstacle.height).setVisible(false);
      this.physics.add.existing(rectangle, true);
      this.obstacles.add(rectangle);
    }
    this.physics.world.setBounds(18, 18, zone.width - 36, zone.height - 36);
    this.lastTexture = this.playerTexture();
    this.player = this.physics.add.sprite(state.world.x, state.world.y, this.lastTexture);
    this.playerGround = this.add.ellipse(state.world.x, state.world.y + 16, 28, 10, 0x0b1719, .16)
      .setStrokeStyle(1, 0xe3d7b5, .38).setDepth(state.world.y + 59);
    this.atmosphere.trackShadow(this.player, .62, .75);
    this.player.setCollideWorldBounds(true);
    const playerBody = this.player.body as Phaser.Physics.Arcade.Body;
    playerBody.setSize(12, 12).setOffset((this.player.width - 12) / 2, this.player.height - 13);
    this.physics.add.collider(this.player, this.obstacles);
    this.projectiles = this.physics.add.group();
    this.physics.add.collider(this.projectiles, this.obstacles, (object) => object.destroy());
    for (const object of zone.objects) this.createObject(object);
    let eventIndex = 0;
    this.marshEnemiesSpawned = false;
    for (const definition of zone.enemies) {
      // Marsh creatures arrive with Q6; updateEnemies spawns them once it is accepted.
      if (isMarshEnemy(definition)) continue;
      if (isLeechMother(definition) && state.quests.leech === 'locked') continue;
      if (definition.variant === 'eclipse' && state.quests.eclipse === 'locked') continue;
      if (definition.eventEnemy) {
        if (!state.progress.sealBroken || state.progress.sealResolved || eventIndex++ < state.progress.sealKills) continue;
      }
      this.createEnemy(definition);
    }
    this.cameras.main.setBounds(0, 0, zone.width, zone.height);
    this.syncCompanion();
    this.cameras.main.setZoom(1.2).startFollow(this.player, true, .12, .12);
    this.cameras.main.roundPixels = true;
    // Follow updates after the camera has calculated this frame's world view.
    // Layout here also keeps names inside the canvas when a paused game resizes.
    this.cameras.main.on(Phaser.Cameras.Scene2D.Events.FOLLOW_UPDATE, this.layoutObjectLabels, this);
    this.cameras.main.fadeIn(230, 10, 20, 17);
    // Object alpha controls the clock tint in every zone. A transparent fill
    // multiplied by night alpha would leave the forest and ruins unchanged.
    this.dusk = this.add.rectangle(zone.width / 2, zone.height / 2, zone.width, zone.height, 0x071124, 1)
      .setAlpha(0).setDepth(1900);
    this.fog = this.add.graphics().setDepth(2000);
    this.pickaxe = this.add.graphics().setDepth(1700);
    this.guideMarker = this.add.graphics().setDepth(1650);
    this.guideArrow = this.add.graphics().setDepth(2010);
    this.revealMap();
    const attack = (pointer: Phaser.Input.Pointer): void => {
      if (pointer.leftButtonDown() && !this.session.paused) {
        const point = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
        this.facing.set(point.x - this.player.x, point.y - this.player.y).normalize();
        this.attack();
      }
    };
    this.input.on('pointerdown', attack);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.off('pointerdown', attack);
      // CameraManager has already destroyed the camera and its listeners here.
      this.clearClericArea();
      this.clericSpellVisuals?.destroy(); this.clericSpellVisuals = null;
      this.companion?.destroy(); this.companion = null;
      this.villageLife?.destroy(); this.villageLife = null;
      this.atmosphere?.destroy();
      this.pixelFx?.destroy();
      this.ambientFx?.destroy();
      this.dressing?.destroy();
      this.enemyFx?.destroy();
      this.flashTimers.clear();
    });
    this.updateNpcSchedule();
    this.atmosphere.update(0, this.isNight());
    this.updateQuestGuidance(0);
    this.callbacks.nearby('');
    this.callbacks.ready();
    this.session.changed();
  }

  update(_time: number, delta: number): void {
    if (this.session.paused || this.transitionPending) return;
    const dt = Math.min(delta / 1000, .05);
    // The existing respawn delay stays unchanged. Only the falling sprite
    // advances while combat/world updates are stopped after lethal damage.
    if (this.deathPending) {
      this.deathElapsed = (this.deathElapsed ?? 0) + dt;
      this.updateAppearance();
      return;
    }
    this.clericSpellVisuals?.update(dt);
    this.syncCompanion();
    this.companion?.update(dt, this.animationTime);
    this.animationTime += dt;
    // A pointer action may start before this update in the same render frame.
    // Its new visual must not consume the preceding frame's elapsed time.
    if (this.attackPoseStartedFrame !== this.game.loop.frame)
      this.attackPose = Math.max(0, this.attackPose - dt);
    this.hurtPose = Math.max(0, this.hurtPose - dt);
    const state = this.session.state;
    state.world.elapsedSeconds += dt;
    this.villageLife?.update(dt, state.world.elapsedSeconds);
    this.atmosphere.update(dt, this.isNight());
    this.pixelFx.update(dt);
    this.dressing.update(dt, this.isNight());
    const playerBody = this.player.body as Phaser.Physics.Arcade.Body | null;
    this.ambientFx.update(dt, this.isNight(), { sprite: this.player, style: this.classStyle(), inCombat: this.session.inCombat,
      halo: state.classId === 'cleric' && state.equipped.cleric === 'focus' && state.hp > 0,
      moving: !!playerBody && playerBody.velocity.lengthSq() > 400 && this.dodgeTimer <= 0 });
    this.meleeComboTimer = Math.max(0, this.meleeComboTimer - dt);
    state.potionCooldown = Math.max(0, state.potionCooldown - dt);
    const expiredBuff = tickBuff(state, dt);
    if (expiredBuff) { this.session.notify(`Hiệu ứng ${expiredBuff.name} đã hết.`, 'info'); this.session.changed(); }
    state.mp = Math.min(maxMp(state), state.mp + dt * 2.4);
    this.attackTimer = Math.max(0, this.attackTimer - dt);
    for (let index = 0; index < this.skillTimers.length; index++) this.skillTimers[index] = Math.max(0, this.skillTimers[index] - dt);
    this.dodgeTimer = Math.max(0, this.dodgeTimer - dt);
    this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    this.retreatTimer = Math.max(0, this.retreatTimer - dt);
    this.invulnerable = Math.max(0, this.invulnerable - dt);
    this.combatTimer = Math.max(0, this.combatTimer - dt);
    this.player.setAlpha(this.invulnerable > 0 ? .65 + Math.sin(state.world.elapsedSeconds * 30) * .25 : 1);
    const direction = this.inputDirection.set(
      Number(this.cursors.right.isDown || this.keys.D.isDown) - Number(this.cursors.left.isDown || this.keys.A.isDown),
      Number(this.cursors.down.isDown || this.keys.S.isDown) - Number(this.cursors.up.isDown || this.keys.W.isDown),
    ).normalize();
    if (direction.lengthSq() && this.dodgeTimer <= 0 && this.retreatTimer <= 0) this.facing.copy(direction);
    if (Phaser.Input.Keyboard.JustDown(this.keys.SHIFT) && this.dodgeCooldown <= 0 && this.retreatTimer <= 0) {
      this.dodgeTimer = BALANCE.dodgeDuration;
      this.dodgeCooldown = BALANCE.dodgeCooldown;
      this.invulnerable = Math.max(this.invulnerable, BALANCE.dodgeDuration);
      this.feedback.play('dodge');
      this.particle(this.player.x, this.player.y, 0xa6c7c2, 24);
      this.pixelFx.play('dust', this.player.x, this.player.y + 16, { scale: .32, depth: this.player.depth - 1 });
      // Trail of three fading silhouettes across the existing dodge window.
      for (let index = 0; index < 3; index++)
        this.time.delayedCall(index * BALANCE.dodgeDuration * 1000 / 3, () => { if (this.player?.active) this.atmosphere.afterimage(this.player, 0xa6c7c2); });
    }
    const movement = this.dodgeTimer > 0 ? this.movementScratch.copy(this.facing).scale(BALANCE.dodgeSpeed)
      : this.retreatTimer > 0 ? this.movementScratch.copy(this.retreatDirection).scale(BALANCE.archer.secondary.retreatSpeed)
      : direction.scale(BALANCE.playerSpeed * speedMultiplier(state));
    this.player.setVelocity(movement.x, movement.y).setDepth(this.player.y + 60);
    this.playerGround.setPosition(this.player.x, this.player.y + 16).setDepth(this.player.y + 59);
    this.updateAppearance();
    const pointer = this.input.activePointer;
    if (state.classId !== 'civilian' && (this.keys.SPACE.isDown || (pointer.isDown && pointer.leftButtonDown()))) {
      if (pointer.isDown && pointer.leftButtonDown()) {
        const target = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
        this.facing.set(target.x - this.player.x, target.y - this.player.y).normalize();
      }
      this.attack();
    } else if (Phaser.Input.Keyboard.JustDown(this.keys.SPACE)) this.attack();
    if (Phaser.Input.Keyboard.JustDown(this.keys.ONE)) this.skill(0);
    if (Phaser.Input.Keyboard.JustDown(this.keys.TWO)) this.skill(1);
    if (Phaser.Input.Keyboard.JustDown(this.keys.Q)) this.callbacks.potion('hp-potion');
    if (Phaser.Input.Keyboard.JustDown(this.keys.R)) this.callbacks.potion('mp-potion');
    for (const [key, panel] of PANEL_KEYS) {
      if (Phaser.Input.Keyboard.JustDown(this.keys[key])) { this.clearInput(); this.callbacks.panel(panel); return; }
    }
    this.updateObjects(dt);
    if (this.transitionPending || this.session.paused) return;
    this.updateEnemies(dt);
    if (this.deathPending) return;
    // Presentation only: watches enemy state transitions and plays their skill effects.
    this.enemyFx.update(dt, this.enemies, this.shots);
    this.updateClericArea(dt);
    this.updateProjectiles(dt);
    if (this.deathPending) return;
    this.collectLoot();
    this.session.inCombat = this.combatTimer > 0;
    state.world.x = this.player.x;
    state.world.y = this.player.y;
    this.hudTimer += dt; this.fogTimer += dt;
    if (this.fogTimer >= .25) { this.revealMap(); this.updateNpcSchedule(); this.fogTimer = 0; }
    this.updateQuestGuidance(dt);
    if (this.hudTimer >= .15) { this.session.changed(); this.hudTimer = 0; }
  }

  clearInput(): void {
    this.input.keyboard?.resetKeys();
    if (this.player?.body) this.player.setVelocity(0);
    this.mining = 0;
    this.pickaxe?.clear();
  }

  nearbyNpc(role: WorldObject['role'], strict = false): boolean {
    return this.actors.some(actor => actor.definition.role === role
      && Phaser.Math.Distance.Between(this.player.x, this.player.y, actor.sprite.x, actor.sprite.y) <= BALANCE.interactDistance + (strict ? 0 : 12)
      && (!strict || actor.definition.kind === 'npc' && !segmentBlocked(
        { x: this.player.x, y: this.player.y + 14 }, { x: actor.sprite.x, y: actor.sprite.y + 14 },
        getZone(this.session.state.world.zone).obstacles, 0)));
  }

  getQuestGuidanceStatus(): QuestGuidanceStatus | null {
    const chapter = this.chapterEncounter.snapshot();
    const target = getQuestGuidance(this.session.state, {
      objects: this.actors.map(actor => ({ id: actor.definition.id, x: actor.sprite.x, y: actor.sprite.y, remaining: actor.remaining })),
      enemies: this.enemies.map(enemy => ({ id: enemy.definition.id, x: enemy.sprite.x, y: enemy.sprite.y, alive: enemy.hp > 0 })),
      chapterRift: chapter.activeRift ? { id: chapter.activeRift, defeatedCount: chapter.defeatedIds.length } : undefined,
    });
    if (!target) return null;
    const distance = Math.hypot(this.player.x - target.x, this.player.y - target.y);
    // Crowded night-time NPCs still require approaching the intended speaker.
    const nearest = target.kind === 'enemy' ? undefined : this.actors.reduce<ObjectActor | undefined>((closest, actor) =>
      !closest || Math.hypot(this.player.x - actor.sprite.x, this.player.y - actor.sprite.y)
        < Math.hypot(this.player.x - closest.sprite.x, this.player.y - closest.sprite.y) ? actor : closest, undefined);
    return { ...target, near: target.travelRequired === false || distance < BALANCE.interactDistance - 4 && (!nearest || nearest.definition.id === target.id),
      action: this.session.inCombat && (target.kind === 'npc' || target.kind === 'exit')
        ? target.travelRequired === false ? 'Thoát giao tranh rồi mở Hành trang (I) để đổi Class' : 'Thoát giao tranh trước khi tương tác (E)' : target.action,
      reachable: this.guideTarget !== target.id || this.guideReachable };
  }

  private updateQuestGuidance(dt: number): void {
    this.guideArrow.clear(); this.guideMarker.clear();
    const target = this.getQuestGuidanceStatus();
    if (!target) { this.guideTarget = ''; this.guidePath = []; return; }
    if (target.travelRequired === false) { this.guideTarget = ''; this.guidePath = []; return; }
    const state = this.session.state;
    const from = { x: this.player.x, y: this.player.y + 14 };
    const goal = { x: target.x, y: target.y + 14 };
    this.guideTimer -= dt;
    if (this.guideTimer <= 0 || this.guideTarget !== target.id || !this.guideGoal
      || Math.hypot(goal.x - this.guideGoal.x, goal.y - this.guideGoal.y) > 48) {
      this.guideTarget = target.id;
      this.guideGoal = goal;
      this.guideTimer = .25;
      this.guidePath = this.guideNavigation.route(from, goal);
      this.guideReachable = this.guidePath.length > 0;
    }
    // The destination ring stays beneath fog; it does not reveal undiscovered tiles.
    if (state.world.discovered[state.world.zone].includes(`${Math.floor(target.x / 32)},${Math.floor(target.y / 32)}`)) {
      const pulse = 1 + Math.sin(this.animationTime * 4) * .08;
      this.guideMarker.lineStyle(2, 0x1a211d, .9).strokeEllipse(goal.x, goal.y, 38 * pulse, 20 * pulse);
      this.guideMarker.lineStyle(1.5, 0xf1d58c, .95).strokeEllipse(goal.x, goal.y, 34 * pulse, 16 * pulse);
    }
    if (target.near) return;
    // Aim at the furthest visible waypoint, so the arrow turns through doorways.
    const waypoint = getGuidanceWaypoint(from, this.guidePath, getZone(state.world.zone).obstacles);
    this.guideReachable = waypoint !== undefined;
    if (!waypoint) return;
    const angle = Math.atan2(waypoint.y - from.y, waypoint.x - from.x);
    // Leave space above the taller head silhouette when pointing north.
    const radius = 32 + Math.max(0, -Math.sin(angle)) * 18 + Math.sin(this.animationTime * 4) * 2;
    this.guideArrow.setPosition(from.x + Math.cos(angle) * radius, from.y + Math.sin(angle) * radius).setRotation(angle);
    this.guideArrow.fillStyle(0x17231d, .95).fillRect(-10, -4, 13, 8).fillTriangle(12, 0, -3, -10, -3, 10);
    this.guideArrow.fillStyle(0xf1d58c, 1).fillRect(-8, -2, 10, 4).fillTriangle(9, 0, -2, -6, -2, 6);
  }

  enterZone(zoneId: ZoneId, x: number, y: number): void {
    if (!isRuntimeZone(zoneId)) {
      this.session.notify(`${ZONE_NAMES[zoneId]} đang phát triển; chưa thể vào khu vực này.`);
      return;
    }
    if (zoneId === 'mistlands' && (this.session.inCombat || this.session.state.quests.eclipse !== 'done'
      || this.session.state.quests.echoes === 'locked')) {
      this.session.notify('Nộp Trái tim Nguyệt Thực rồi nhận Dư âm trong tro tại Trưởng làng; thoát giao tranh trước khi sang Tro Sương.');
      return;
    }
    if (zoneId === 'watchtower' && (this.session.inCombat || this.session.state.quests.beacons !== 'done'
      || this.session.state.quests.weaver === 'locked')) {
      this.session.notify('Nộp Khép những khe trăng rồi nhận Kẻ Dệt Sương tại An Nhiên; thoát giao tranh trước khi vào tháp.');
      return;
    }
    if (zoneId === 'marsh' && (this.session.inCombat || this.session.state.quests.weaver !== 'done'
      || this.session.state.quests.kiln === 'locked')) {
      this.session.notify('Nộp Kẻ Dệt Sương rồi nhận Lò nguội ở Bến Lau tại Trưởng làng; thoát giao tranh trước khi xuống đầm.');
      return;
    }
    if (zoneId === 'mudcave' && (this.session.inCombat || this.session.state.quests.nets !== 'done'
      || this.session.state.quests.leech === 'locked')) {
      this.session.notify('Nộp Lưới rách rồi nhận Mẹ Đỉa Trăng tại người chài; thoát giao tranh trước khi vào hang.');
      return;
    }
    this.clearInput();
    this.clearClericArea();
    this.resetChapterEncounter();
    this.clericSpellVisuals?.destroy();
    if (companionEnteredZone(this.session.state, zoneId)) {
      this.session.notify('Chuyến đi kết thúc. Hộ vệ đã trở về quán trọ.');
    }
    this.companion?.destroy(); this.companion = null;
    this.transitionPending = true;
    this.session.state.world.zone = zoneId;
    this.session.state.world.x = x; this.session.state.world.y = y;
    if (!this.session.state.world.visited.includes(zoneId)) this.session.state.world.visited.push(zoneId);
    const spawn = getZone(zoneId).spawn;
    this.session.state.checkpoint = { zone: zoneId, ...spawn };
    this.session.inCombat = false; this.session.paused = false;
    this.scene.restart();
    this.session.notify(`${getZone(zoneId).name} — ${getZone(zoneId).subtitle}`);
  }

  private isNight(): boolean {
    return this.session.state.world.elapsedSeconds % BALANCE.dayLength >= BALANCE.dayLength * .65;
  }

  /** Presentation only: where lamps, torches and glowing stones cast light. */
  private zoneLights(zone: ReturnType<typeof getZone>): LightSource[] {
    const cold = zone.id === 'dungeon' || zone.id === 'watchtower' || zone.id === 'mudcave';
    const lights: LightSource[] = [];
    for (const decoration of zone.decorations) if (decoration.kind === 'torch')
      lights.push({ x: decoration.x, y: decoration.y - 14, color: cold ? 0x8bd5e0 : 0xffca72, radius: 58 });
    // Lit windows of the prepared house kit glow as night falls.
    for (const decoration of zone.decorations) if (decoration.kind === 'house')
      lights.push(...houseWindowLights(decoration, getDecorationArtKey(zone.id, decoration, 'house', key => this.textures.exists(key))));
    if (zone.id === 'town') for (const lamp of TOWN_LAMPS) lights.push({ x: lamp.x, y: lamp.y - 24, color: 0xffc978, radius: 64 });
    for (const object of zone.objects) {
      if (object.kind === 'seal' || object.kind === 'travel') lights.push({ x: object.x, y: object.y, color: 0x9fd8ff, radius: 46, strength: .7 });
      else if (object.role === 'forge') lights.push({ x: object.x, y: object.y - 34, color: 0xff9a4a, radius: 52, strength: .9 });
    }
    return lights;
  }

  private drawTerrain(): void {
    const zone = getZone(this.session.state.world.zone);
    const graphic = this.add.graphics().setDepth(-100);
    paintTerrainArt(this, zone);
    graphic.fillStyle(zone.background).fillRect(0, 0, zone.width, zone.height);
    const dungeon = zone.id === 'dungeon' || zone.id === 'watchtower' || zone.id === 'mudcave';
    for (let y = 0; y < zone.height; y += 16) {
      for (let x = 0; x < zone.width; x += 16) {
        const mix = (x * 13 + y * 7) % 31;
        if (dungeon) {
          graphic.lineStyle(1, 0x647378, .11).strokeRect(x, y, 16, 16);
          if (mix < 4) graphic.fillStyle(0x3d4c52, .24).fillRect(x + 3, y + 3, 8, 6);
        } else if (mix < 11) {
          graphic.fillStyle(zone.id === 'town' ? 0x62845a : 0x3c6550, .36).fillRect(x + 4, y + 8, 2, 4).fillRect(x + 7, y + 10, 2, 2);
        }
      }
    }
    for (const path of zone.paths) {
      graphic.fillStyle(dungeon ? 0x435157 : zone.id === 'town' ? 0x9a906d : 0x797861).fillRect(path.x, path.y, path.width, path.height);
      for (let y = path.y + 4; y < path.y + path.height - 5; y += 22) {
        for (let x = path.x + 4; x < path.x + path.width - 5; x += 28) {
          if ((x + y) % 3 !== 0) graphic.fillStyle(dungeon ? 0x65767c : 0xb0a280, .23).fillRect(x, y, 11, 6);
        }
      }
    }
    if (zone.id === 'marsh') {
      // Shallow pools: drawn exactly on their solid footprints (fallback art).
      for (const pool of MARSH_POOLS) {
        graphic.fillStyle(0x16303a).fillRect(pool.x, pool.y, pool.width, pool.height);
        graphic.fillStyle(0x2c5560, .9).fillRect(pool.x + 3, pool.y + 3, pool.width - 6, pool.height - 6);
        for (let x = pool.x + 10; x < pool.x + pool.width - 14; x += 26) graphic.fillStyle(0x9fd6e6, .18).fillRect(x, pool.y + 10 + (x % 3) * 9, 10, 2);
      }
    }
    for (const decoration of zone.decorations) {
      if (decoration.kind === 'water') {
        const water = this.add.graphics().setDepth(-85);
        water.fillStyle(0x325f69).fillEllipse(decoration.x, decoration.y, 150, 95);
        water.lineStyle(2, 0x76a2a0, .4).strokeEllipse(decoration.x, decoration.y, 120, 74);
        continue;
      }
      const fallbackTexture = dungeon && decoration.kind === 'torch' ? 'torch-blue'
        : zone.id === 'forest' && decoration.kind === 'tree' && this.textures.exists('forest-tree') ? 'forest-tree' : decoration.kind;
      const texture = getDecorationArtKey(zone.id, decoration, fallbackTexture, key => this.textures.exists(key));
      const image = this.add.image(decoration.x, decoration.y, texture).setDepth(decoration.y);
      if (decoration.variant) image.setFlipX(decoration.variant % 2 === 1);
      if (decoration.kind === 'tree' || decoration.kind === 'rock' || decoration.kind === 'bush' || decoration.kind === 'pillar')
        this.atmosphere.staticShadow(image);
      this.dressing.addProp(image, decoration, texture);
      // Torch light comes from WorldAtmosphere (additive, flickering, eased by day/night).
    }
    // V03-07 visual landmark only: accepted map, navigation and collision stay
    // unchanged. The canvas ends before the researcher and the camp spawn.
    if (zone.id === 'mistlands' && this.textures.exists('chapter-camp-tent')) {
      this.add.image(128, 448, 'chapter-camp-tent').setOrigin(.5, 1).setDepth(448);
    }
    if (dungeon) {
      for (const rectangle of zone.obstacles) {
        graphic.fillStyle(0x26323d).fillRect(rectangle.x, rectangle.y, rectangle.width, rectangle.height);
        graphic.lineStyle(2, 0x788281, .3).strokeRect(rectangle.x, rectangle.y, rectangle.width, rectangle.height);
      }
    }
  }

  private createObject(definition: WorldObject): void {
    const portal = definition.kind === 'exit' && definition.target === 'dungeon' && this.textures.exists('dungeon-portal');
    const availableGuard = companionFrameKey('idle', 0);
    const texture = definition.kind === 'inn' ? this.textures.exists(availableGuard) ? availableGuard : ensureCompanionFallback(this)
      : definition.kind === 'npc' ? chapterNpcArtBase(definition.role!, key => this.textures.exists(key))
        : portal ? 'dungeon-portal' : definition.kind === 'exit' ? 'travel'
          : definition.kind === 'chapter-mark' ? 'pillar' : definition.kind === 'chapter-rift' ? 'seal'
            // Fallback art: Bùn Trăng reuses the herb sprite, tinted, until V04-06.
            : definition.kind === 'mud' ? 'herb' : definition.kind;
    const station = definition.role === 'forge' || definition.role === 'kiln-smith' ? 'forge-station' : definition.role === 'alchemy' ? 'alchemy-station'
      : definition.role === 'merchant' ? 'merchant-stall' : '';
    if (station && this.textures.exists(station)) {
      this.add.image(definition.x, definition.y - 38, station).setDepth(definition.y - 38);
    }
    if (definition.id === 'forest-ruins' || definition.id === 'ruins-forest'
      || definition.id === 'ruins-mistlands' || definition.id === 'mistlands-ruins'
      || definition.id === 'mistlands-watchtower' || definition.id === 'watchtower-mistlands'
      || definition.id === 'mistlands-marsh' || definition.id === 'marsh-mistlands'
      || definition.id === 'marsh-mudcave' || definition.id === 'mudcave-marsh') {
      const gateway = definition.id === 'mistlands-watchtower' && this.textures.exists('chapter-tower-door')
        ? 'chapter-tower-door' : 'pve-gateway';
      if (this.textures.exists(gateway)) this.add.image(definition.x, definition.y - 16, gateway)
        .setOrigin(.5, 1).setDepth(definition.y - 16);
    }
    const objectTexture = definition.kind === 'chapter-mark' || definition.kind === 'chapter-rift'
      ? chapterObjectArtKey(definition, texture, key => this.textures.exists(key)) : texture;
    const sprite = this.add.sprite(definition.x, definition.y, objectTexture).setDepth(definition.y + 1);
    if (definition.kind === 'npc') this.atmosphere.trackShadow(sprite, .7);
    if (definition.kind === 'mud') sprite.setTint(0x9fd6e6);
    if (definition.kind === 'chapter-rift') sprite.setVisible(this.session.state.chapter.marks.length === 3);
    if (definition.kind === 'inn') sprite.setVisible(!this.session.state.companion);
    if (definition.kind === 'exit') sprite.setAlpha(.8).setScale(portal ? 1 : .7);
    if (definition.kind === 'travel' || definition.kind === 'seal') {
      this.tweens.add({ targets: sprite, alpha: .6, duration: 1000, yoyo: true, repeat: -1 });
    }
    const label = this.add.text(definition.x, definition.y - (definition.kind === 'npc' ? 25 : 20), definition.name, {
      fontFamily: 'Segoe UI, sans-serif', fontSize: '12px', fontStyle: 'bold', color: '#fff0c9',
      stroke: '#15231e', strokeThickness: 3,
    }).setResolution(2).setOrigin(.5).setDepth(1700);
    this.actors.push({ definition: { ...definition }, sprite, label, remaining: 0 });
  }

  private layoutObjectLabels(): void {
    const camera = this.cameras.main;
    // The extra world pixel absorbs camera rounding at every integer zoom.
    const inset = 8 / camera.zoom + 1;
    const left = camera.worldView.left + inset, right = camera.worldView.right - inset;
    const top = camera.worldView.top + inset, bottom = camera.worldView.bottom - inset;
    const wrapWidth = Math.max(1, Math.floor(Math.min(220, right - left)));
    const occupiedLabels: Phaser.Geom.Rectangle[] = [];
    // Distances are measured once per frame into reused storage (same stable
    // nearest-first order as before, without a fresh array and N·log N hypots).
    const order = this.labelOrder, distances = this.labelDistances;
    order.length = 0; distances.clear();
    for (const actor of this.actors) {
      order.push(actor);
      distances.set(actor, Phaser.Math.Distance.Between(this.player.x, this.player.y, actor.sprite.x, actor.sprite.y));
    }
    order.sort((a, b) => distances.get(a)! - distances.get(b)!);
    for (const actor of order) {
      const distance = distances.get(actor)!;
      if (actor.definition.kind === 'chapter-rift' && !actor.sprite.visible) { actor.label.setVisible(false); continue; }
      if (actor.definition.id === 'ruins-mistlands') {
        const unlocked = this.session.state.quests.eclipse === 'done' && this.session.state.quests.echoes !== 'locked';
        actor.label.setText(unlocked ? 'Sang Tro Sương' : 'Tro Sương · cần nhận Dư âm trong tro');
      }
      const label = actor.label;
      label.setVisible(distance < 120 && (actor.definition.kind !== 'secret' || distance < 50));
      if (!label.visible) continue;
      if (label.style.wordWrapWidth !== wrapWidth) label.setWordWrapWidth(wrapWidth, true);
      label.setPosition(
        Math.round(Phaser.Math.Clamp(actor.sprite.x, left + label.width / 2, right - label.width / 2)),
        Math.round(Phaser.Math.Clamp(actor.definition.kind === 'chapter-rift'
          ? actor.sprite.getBounds().top - label.height / 2 - 4
          : actor.sprite.y - (actor.definition.kind === 'npc' ? 25 : 20),
          top + label.height / 2, bottom - label.height / 2)),
      );
      // Keep the nearest readable name when NPCs meet at night or ores cluster.
      const bounds = label.getBounds();
      if (occupiedLabels.some(other => Phaser.Geom.Intersects.RectangleToRectangle(bounds, other))) label.setVisible(false);
      else occupiedLabels.push(bounds);
    }
    this.layoutRiftEnemyLabels();
  }

  /** Only place text: the encounter, silhouettes and warning paths stay put. */
  private layoutRiftEnemyLabels(): void {
    if (this.session.state.world.zone !== 'mistlands') return;
    const enemies = this.enemies.filter(enemy => isChapterEnemy(enemy.definition) && enemy.mode !== 'dead'
      && enemy.sprite.visible && enemy.label?.visible);
    if (!enemies.length) return;
    const rifts = this.actors.filter(actor => actor.definition.kind === 'chapter-rift' && actor.sprite.visible);
    const silhouettes = [this.player, ...enemies.map(enemy => enemy.sprite), ...rifts.map(actor => actor.sprite)]
      .map(sprite => sprite.getBounds());
    const occupied = rifts.filter(actor => actor.label.visible).map(actor => actor.label.getBounds());
    const overlays = this.screenOverlayBounds();
    const view = this.cameras.main.worldView;
    const meets = (bounds: Phaser.Geom.Rectangle, others: Phaser.Geom.Rectangle[]): boolean =>
      others.some(other => Phaser.Geom.Intersects.RectangleToRectangle(bounds, other));
    const hidden = (bounds: Phaser.Geom.Rectangle): boolean => meets(bounds, overlays)
      || bounds.left < view.left || bounds.right > view.right || bounds.top < view.top || bounds.bottom > view.bottom;
    for (const enemy of enemies.sort((a, b) => a.sprite.y - b.sprite.y)) {
      const label = enemy.label!;
      // Always start from the update's resting place, so a paused frame lays
      // out the same text again instead of pushing it further each frame.
      const homeX = enemy.sprite.x, home = enemy.labelHomeY ?? label.y, step = label.height + 4;
      const at = (row: number, dx = 0): Phaser.Geom.Rectangle => {
        label.setPosition(homeX + dx, home + row * step); return label.getBounds();
      };
      // The nearest row below the silhouettes, as before…
      let row = 0;
      while (row < 6 && meets(at(row), [...silhouettes, ...occupied])) row++;
      // …unless a HUD panel or notice on the page covers it. Then take the
      // nearest clear place: beside that row, further down, or above.
      if (overlays.length && hidden(at(row))) {
        // A whole label width (plus a gap) to either side clears a label of
        // the same size centred on the enemy, so neighbours can share a row.
        const shift = Math.ceil(label.width) + 8;
        const rows = Array.from({ length: 13 }, (_, index) => index - 6)
          .sort((a, b) => Math.abs(a - row) - Math.abs(b - row) || b - a);
        const places = rows.flatMap(candidate => [[candidate, 0], [candidate, -shift], [candidate, shift]] as const);
        const clear = places.find(([candidate, dx]) => {
          const bounds = at(candidate, dx); return !hidden(bounds) && !meets(bounds, [...silhouettes, ...occupied]);
        });
        if (clear) at(clear[0], clear[1]); else at(row);
      } else at(row);
      occupied.push(label.getBounds());
    }
  }

  /** Page HUD and notices drawn over the canvas, in world coordinates. The DOM
   * is read at most every 50ms; the camera projection is current each frame. */
  private screenOverlayBounds(): Phaser.Geom.Rectangle[] {
    const now = performance.now();
    if (now - this.screenOverlayRead > 50) {
      this.screenOverlayRead = now;
      this.screenOverlayRects = this.callbacks.screenOverlays?.() ?? [];
      this.canvasRect = this.screenOverlayRects.length ? this.game.canvas.getBoundingClientRect() : null;
    }
    const canvas = this.canvasRect;
    if (!canvas || !canvas.width || !canvas.height) return [];
    const camera = this.cameras.main, scaleX = this.scale.width / canvas.width, scaleY = this.scale.height / canvas.height;
    return this.screenOverlayRects.map(rect => {
      const from = camera.getWorldPoint((rect.left - canvas.left) * scaleX, (rect.top - canvas.top) * scaleY);
      const to = camera.getWorldPoint((rect.right - canvas.left) * scaleX, (rect.bottom - canvas.top) * scaleY);
      // One world pixel of margin absorbs camera rounding at every zoom.
      return new Phaser.Geom.Rectangle(from.x - 1, from.y - 1, to.x - from.x + 2, to.y - from.y + 2);
    });
  }

  private syncCompanion(): void {
    if (!this.session.state.companion) return;
    if (this.companion && this.companion.status().state !== 'down') return;
    this.companion?.destroy();
    this.companion = new CompanionController({ scene: this, session: this.session,
      obstacles: this.obstacles, zone: getZone(this.session.state.world.zone), player: this.player,
      getEnemies: () => this.enemies.map(enemy => ({ id: enemy.definition.id, sprite: enemy.sprite,
        hp: enemy.hp, alive: enemy.mode !== 'dead' && enemy.sprite.active,
        threatening: enemy.mode === 'chase' || enemy.mode === 'telegraph' || enemy.mode === 'dash' || enemy.mode === 'burst' })),
      hurtEnemy: (id, damage) => {
        const enemy = this.enemies.find(candidate => candidate.definition.id === id);
        if (enemy && enemy.mode !== 'dead') {
          enemy.aggroKind = 'companion';
          this.hurtEnemy(enemy, damage, 'guard');
        }
      }, notify: (message, tone) => this.session.notify(message, tone),
    });
  }

  nearbyInn(): boolean {
    return this.session.state.world.zone === 'town' && this.actors.some(actor => actor.definition.kind === 'inn'
      && Phaser.Math.Distance.Between(this.player.x, this.player.y, actor.sprite.x, actor.sprite.y) < BALANCE.interactDistance);
  }

  commandCompanion(command: CompanionCommand): ActionResult {
    if (this.transitionPending || this.deathPending || this.session.state.hp <= 0) {
      return { ok: false, message: 'Chờ kết thúc chuyển khu hoặc hồi sinh trước khi ra lệnh.' };
    }
    this.syncCompanion();
    return this.companion?.command(command) ?? { ok: false, message: 'Bạn chưa thuê đồng hành.' };
  }

  getCompanionStatus() { return this.companion?.status() ?? null; }

  private enemyTarget(enemy: EnemyActor): { kind: 'player' | 'companion'; sprite: Phaser.Physics.Arcade.Sprite } {
    const ally = this.companion?.getAllyTarget();
    const player = { kind: 'player' as const, sprite: this.player };
    // Preserve the old solo chase exactly. In a party, keep a living visible
    // target until it leaves the chase envelope; a companion hit draws aggro
    // without changing a telegraph's already captured target/ground position.
    if (!ally) { enemy.aggroKind = 'player'; return player; }
    const distance = (sprite: Phaser.GameObjects.Sprite): number => Phaser.Math.Distance.Between(enemy.sprite.x, enemy.sprite.y, sprite.x, sprite.y);
    const current = enemy.aggroKind === 'companion' ? ally : player;
    const envelope = sceneEnemyTuning(enemy.definition).detection + 90;
    const sameRoom = (sprite: Point): boolean => this.session.state.world.zone !== 'watchtower'
      || !isChapterEnemy(enemy.definition) && !isWeaver(enemy.definition) || this.chapterTargetInArena(enemy, sprite);
    if (enemy.mode !== 'idle' && sameRoom(current.sprite) && distance(current.sprite) < envelope && this.canHit(enemy.sprite, current.sprite)) return current;
    const visible = [player, ally].filter(target => sameRoom(target.sprite) && this.canHit(enemy.sprite, target.sprite));
    const choice = visible.sort((a, b) => distance(a.sprite) - distance(b.sprite))[0] ?? player;
    enemy.aggroKind = choice.kind;
    return choice;
  }

  private hurtCompanion(damage: number): void {
    if (this.companion?.hurt(damage)) {
      this.combatTimer = Math.max(this.combatTimer, BALANCE.combatGrace);
      this.feedback.play('hurt');
    }
  }

  private enemyTextureBase(definition: EnemyDefinition): string {
    return chapterEnemyArtBase(definition, key => this.textures.exists(key)) ?? enemyArtBase(definition);
  }

  private createEnemy(definition: EnemyDefinition): void {
    const tuning = sceneEnemyTuning(definition);
    // Difficulty is fixed when this encounter is created. Losing or dismissing
    // a companion mid-fight never removes health from a living Boss.
    const maximumHp = isWeaver(definition) ? weaverMaximumHp(this.session.state.companion)
      : Math.round(tuning.hp * (definition.kind === 'boss' && this.session.state.companion
        ? BALANCE.companion.bossHpScale : 1));
    const artKey = this.enemyTextureBase(definition);
    const sprite = this.physics.add.sprite(definition.x, definition.y, this.textures.exists(artKey) ? artKey : definition.kind).setCollideWorldBounds(true);
    const body = sprite.body as Phaser.Physics.Arcade.Body;
    const size = definition.kind === 'boss' ? 24 : 14;
    body.setSize(size, size).setOffset((sprite.width - size) / 2, sprite.height - size - 2);
    this.physics.add.collider(sprite, this.obstacles);
    this.atmosphere.trackShadow(sprite, definition.kind === 'boss' ? .75 : .7);
    // Fallback art: slime/wolf frames, tinted so marsh creatures read as their own kind.
    if (definition.variant === 'leechling' || definition.variant === 'reedstalker') sprite.setTint(MARSH_ENEMY_TINT[definition.variant]);
    if (isLeechMother(definition)) sprite.setTint(LEECH_MOTHER_TINT);
    if (definition.kind === 'boss') {
      const owner = (): EnemyActor | undefined => this.enemies.find(enemy => enemy.sprite === sprite);
      this.atmosphere.trackAura(sprite, Math.max(72, sprite.width * 1.6),
        () => owner()?.phase === 2 ? 0x9d6bff : isWeaver(definition) ? 0x7fd3e6 : isLeechMother(definition) ? 0x6fd0b8 : 0xff7448);
    }
    const label = definition.kind === 'boss' || isChapterEnemy(definition) || isMarshEnemy(definition) ? this.add.text(sprite.x, sprite.y - 45,
      isLeechMother(definition) ? '' : definition.kind === 'boss' ? `${bossName(definition)} · Giai đoạn 1` : '', {
      fontFamily: 'Segoe UI, sans-serif', fontSize: '12px', fontStyle: 'bold', color: '#fff0c9', stroke: '#111b24', strokeThickness: 3,
    }).setResolution(2).setOrigin(.5).setDepth(1700).setVisible(false) : null;
    this.enemies.push({ definition, sprite, label, bar: this.add.graphics().setDepth(1700), hp: maximumHp,
      maxHp: maximumHp, phase: 1, mode: 'idle', cooldown: .8, windup: 0, strikeVisual: 0,
      hurtVisual: 0, deathVisual: null, windupDuration: .5,
      targetX: 0, targetY: 0, targetKind: 'player', aggroKind: 'player', aimX: 0, aimY: 0,
      respawn: 0, warning: null, path: [], routeTimer: 0,
      ...(isChapterEnemy(definition) || isMarshEnemy(definition) || isLeechMother(definition) ? { chapterAttack: { direction: { x: 0, y: 1 }, remaining: 0, distance: 0, hit: false } } : {}),
      ...(isWeaver(definition) ? { weaverAttack: { move: null, index: 0, transitionCount: 0,
        direction: { x: 0, y: 1 }, remaining: 0, distance: 0, hit: false } } : {}) });
  }

  private updateObjects(dt: number): void {
    let nearest: ObjectActor | null = null;
    let nearestDistance: number = BALANCE.interactDistance;
    const riftEvent = this.chapterEncounter.snapshot();
    for (const actor of this.actors) {
      if (actor.definition.kind === 'chapter-rift') {
        const visible = CHAPTER_MARK_IDS.every(id => this.session.state.chapter.marks.includes(id));
        actor.sprite.setVisible(visible);
        if (!visible) { actor.label.setVisible(false); continue; }
      }
      const distance = Phaser.Math.Distance.Between(this.player.x, this.player.y, actor.sprite.x, actor.sprite.y);
      if (actor.definition.kind === 'npc') updateActorVisual(actor.sprite,
        chapterNpcArtBase(actor.definition.role!, key => this.textures.exists(key)), this.animationTime);
      if (actor.definition.kind === 'inn') {
        actor.sprite.setVisible(!this.session.state.companion);
        const key = companionFrameKey('idle', this.animationTime);
        if (this.textures.exists(key)) actor.sprite.setTexture(key);
      }
      actor.remaining = Math.max(0, actor.remaining - dt);
      if (actor.definition.kind === 'ore' && this.textures.exists('ore-depleted')) {
        actor.sprite.setTexture(actor.remaining > 0 ? 'ore-depleted' : 'ore');
      } else if (actor.definition.kind === 'ore' || actor.definition.kind === 'herb' || actor.definition.kind === 'mud') actor.sprite.setAlpha(actor.remaining > 0 ? .35 : 1);
      if (actor.definition.kind === 'chapter-mark') actor.sprite.setTint(
        this.session.state.chapter.marks.includes(actor.definition.id as ChapterMarkId) ? 0xe9c46f : 0xffffff);
      if (actor.definition.kind === 'chapter-rift') {
        const id = actor.definition.id as ChapterRiftId;
        const presentation = chapterRiftPresentation(actor.definition.name, {
          closed: this.session.state.chapter.closedRifts.includes(id),
          questActive: this.session.state.quests.beacons === 'active', active: riftEvent.activeRift === id,
          otherActive: riftEvent.activeRift !== null && riftEvent.activeRift !== id,
          canClose: this.chapterEncounter.canClose(id), defeated: riftEvent.defeatedIds.length,
        });
        actor.sprite.setAlpha(presentation.alpha).setTint(presentation.tint);
        if (actor.label.text !== presentation.label) actor.label.setText(presentation.label);
        if (actor.label.style.color !== presentation.color) actor.label.setColor(presentation.color);
      }
      if (distance < nearestDistance) { nearest = actor; nearestDistance = distance; }
      if (actor.definition.kind === 'travel' && distance < 75 && !this.session.state.world.travelUnlocked) {
        this.session.state.world.travelUnlocked = true;
        this.session.notify('Đã mở điểm dịch chuyển Rừng Vọng Nguyệt.', 'success');
        this.feedback.play('quest');
      }
    }
    if (!this.keys.E.isDown) { this.mining = 0; this.miningBlocked = false; this.miningId = ''; }
    if (nearest?.definition.kind !== 'ore' || nearest.definition.id !== this.miningId) {
      this.mining = 0; this.miningId = ''; this.miningBlocked = false;
    }
    this.pickaxe.clear();
    if (!nearest) { this.callbacks.nearby(''); return; }
    const object = nearest.definition;
    if (nearest.remaining > 0) { this.callbacks.nearby(`${object.name} tái sinh sau ${Math.ceil(nearest.remaining)}s`); return; }
    if (object.kind === 'ore') {
      if (this.keys.E.isDown && !this.miningBlocked) {
        if (this.miningId !== object.id) { this.miningId = object.id; this.mining = 0; }
        this.mining += dt;
        this.player.setVelocity(0);
        const angle = Math.sin(this.mining * 14);
        this.pickaxe.lineStyle(3, 0x977149).lineBetween(this.player.x + 7, this.player.y, this.player.x + 15 + angle * 4, this.player.y - 16);
        this.pickaxe.lineStyle(3, 0xc5d2c4).lineBetween(this.player.x + 8 + angle * 4, this.player.y - 17, this.player.x + 23 + angle * 4, this.player.y - 15);
        if (Math.floor(this.mining * 3) !== Math.floor((this.mining - dt) * 3)) this.feedback.play('mine');
        if (this.mining >= BALANCE.mineDuration) {
          const result = addItem(this.session.state, 'ore', 1);
          if (result.ok) {
            this.session.state.progress.oreMined += 1;
            nearest.remaining = BALANCE.oreRespawn;
            this.feedback.play('pickup'); this.particle(nearest.sprite.x, nearest.sprite.y, 0xc6b777, 18);
            this.session.notify('Khai thác +1 Quặng sắt', 'success');
            updateQuests(this.session.state);
          } else { this.session.notify(result.message, 'danger'); this.miningBlocked = true; }
          this.mining = 0;
          this.session.changed();
        }
      }
      this.callbacks.nearby('Giữ E · Khai thác quặng', this.mining / BALANCE.mineDuration);
      return;
    }
    const lockedCamp = object.id === 'ruins-mistlands'
      && (this.session.state.quests.eclipse !== 'done' || this.session.state.quests.echoes === 'locked');
    const chapterHint = object.kind === 'chapter-mark' ? this.session.state.chapter.marks.includes(object.id as ChapterMarkId)
      ? 'Dấu khắc đã ghi nhận' : this.session.state.quests.marks === 'active' ? `E · Khảo cứu ${object.name.toLowerCase()}` : 'Nhận Dấu khắc trong sương tại An Nhiên để khảo cứu'
      : object.kind === 'chapter-rift' ? this.chapterRiftHint(object.id as ChapterRiftId) : null;
    const lockedMarsh = object.id === 'mistlands-marsh'
      && (this.session.state.quests.weaver !== 'done' || this.session.state.quests.kiln === 'locked');
    const lockedCave = object.id === 'marsh-mudcave'
      && (this.session.state.quests.nets !== 'done' || this.session.state.quests.leech === 'locked');
    this.callbacks.nearby(chapterHint ?? (object.kind === 'mud' ? 'E · Thu Bùn Trăng'
      : lockedMarsh ? 'Lối xuống đầm · Nộp Kẻ Dệt Sương rồi nhận Lò nguội ở Bến Lau'
      : lockedCave ? 'Cửa hang · Nộp Lưới rách rồi nhận Mẹ Đỉa Trăng tại người chài'
      : lockedCamp ? 'Cổng Tro Sương · Nộp Trái tim Nguyệt Thực rồi nhận Dư âm trong tro'
      : `E · ${object.kind === 'npc' ? 'Trò chuyện: ' : ''}${object.name}`));
    if (!Phaser.Input.Keyboard.JustDown(this.keys.E)) return;
    if (object.kind === 'npc' || object.kind === 'inn') {
      if (this.session.inCombat) { this.session.notify('Hãy thoát giao tranh trước khi trò chuyện.'); return; }
      if (object.role === 'researcher' && !this.nearbyNpc('researcher', true)) {
        this.session.notify('Hãy tới gần An Nhiên theo lối trống để trò chuyện.'); return;
      }
      this.clearInput(); this.callbacks.interaction(object);
    } else if (object.kind === 'herb') {
      const result = addItem(this.session.state, 'herb', 2);
      if (result.ok) { nearest.remaining = BALANCE.herbRespawn; this.feedback.play('pickup'); }
      this.session.notify(result.ok ? 'Thu hái +2 Thảo dược' : result.message, result.ok ? 'success' : 'danger');
      this.session.changed();
    } else if (object.kind === 'mud') {
      const result = addItem(this.session.state, 'moon-mud', 1);
      if (result.ok) { nearest.remaining = BALANCE.oreRespawn; this.feedback.play('pickup'); updateQuests(this.session.state); }
      this.session.notify(result.ok ? 'Thu +1 Bùn Trăng' : result.message, result.ok ? 'success' : 'danger');
      this.session.changed();
    } else if (object.kind === 'exit') this.useExit(object);
    else if (object.kind === 'seal') this.breakSeal();
    else if (object.kind === 'travel') this.session.notify('Điểm dịch chuyển đã mở. Nhấn M để đi nhanh ngoài giao tranh.');
    else if (object.kind === 'secret') this.findSecret(nearest);
    else if (object.kind === 'chapter-mark' || object.kind === 'chapter-rift') this.interactChapterObject(nearest);
  }

  private useExit(object: WorldObject): void {
    if (!object.target) return;
    if (!isRuntimeZone(object.target)) {
      this.session.notify(`${ZONE_NAMES[object.target]} đang phát triển; chưa thể vào khu vực này.`);
      return;
    }
    if (this.session.inCombat) { this.session.notify('Hãy thoát giao tranh trước khi chuyển khu.'); return; }
    if (object.id === 'ruins-mistlands' || object.id === 'mistlands-ruins'
      || object.id === 'mistlands-watchtower' || object.id === 'watchtower-mistlands'
      || object.id === 'mistlands-marsh' || object.id === 'marsh-mistlands'
      || object.id === 'marsh-mudcave' || object.id === 'mudcave-marsh') {
      const actor = this.actors.find(candidate => candidate.definition.id === object.id);
      if (!actor || Phaser.Math.Distance.Between(this.player.x, this.player.y, actor.sprite.x, actor.sprite.y) > BALANCE.interactDistance
        || segmentBlocked({ x: this.player.x, y: this.player.y + 14 }, { x: actor.sprite.x, y: actor.sprite.y + 14 },
          getZone(this.session.state.world.zone).obstacles, 0)) {
        this.session.notify('Hãy tới gần cổng theo lối trống trước khi chuyển khu.'); return;
      }
    }
    if (object.target === 'mistlands' && (this.session.state.quests.eclipse !== 'done' || this.session.state.quests.echoes === 'locked')) {
      this.session.notify('Nộp Trái tim Nguyệt Thực rồi nhận Dư âm trong tro tại Trưởng làng để mở đường sang Tro Sương.'); return;
    }
    if (object.target === 'watchtower' && (this.session.state.quests.beacons !== 'done'
      || this.session.state.quests.weaver === 'locked')) {
      this.session.notify('Nộp Khép những khe trăng rồi nhận Kẻ Dệt Sương tại An Nhiên để mở cổng tháp.'); return;
    }
    if (object.target === 'marsh' && (this.session.state.quests.weaver !== 'done' || this.session.state.quests.kiln === 'locked')) {
      this.session.notify('Nộp Kẻ Dệt Sương rồi nhận Lò nguội ở Bến Lau tại Trưởng làng để mở lối xuống đầm.'); return;
    }
    if (object.target === 'mudcave' && (this.session.state.quests.nets !== 'done' || this.session.state.quests.leech === 'locked')) {
      this.session.notify('Nộp Lưới rách rồi nhận Mẹ Đỉa Trăng tại người chài để mở cửa hang.'); return;
    }
    if (object.target === 'forest' && this.session.state.classId === 'civilian') {
      this.session.notify('Hãy chế tạo vũ khí rồi học Class tại người huấn luyện trước khi vào rừng.'); return;
    }
    if (object.target === 'dungeon' && this.session.state.quests.seal !== 'done') {
      this.session.notify('Cửa hầm mộ đang khóa. Giải quyết phong ấn rồi về trưởng làng nộp nhiệm vụ.'); return;
    }
    if (object.target === 'ruins' && object.id !== 'mistlands-ruins') {
      const state = this.session.state;
      if (!state.progress.demoCompleted || state.quests.trail === 'locked') {
        this.session.notify('Nộp nhiệm vụ Boss cũ rồi nhận Dấu chân lệch trăng tại Trưởng làng để mở di tích.'); return;
      }
      if (state.classId === 'civilian') { this.session.notify('Hãy đổi sang Class chiến đấu trước khi vào di tích.'); return; }
    }
    const spawn = getZone(object.target).spawn;
    this.enterZone(object.target, object.spawnX ?? spawn.x, object.spawnY ?? spawn.y);
  }

  private chapterRiftHint(id: ChapterRiftId): string {
    if (this.session.state.chapter.closedRifts.includes(id)) return 'Khe sương đã khép';
    const event = this.chapterEncounter.snapshot();
    if (event.activeRift === id) return this.chapterEncounter.canClose(id)
      ? 'E · Khép khe sương đã dọn sạch' : `Hạ nhóm canh giữ ${event.defeatedIds.length}/2 · Khe chưa khép`;
    if (event.activeRift) return 'Hoàn tất và khép khe đang làm trước';
    return this.session.state.quests.beacons === 'active' ? 'E · Chạm khe sương: gọi hai kẻ canh giữ'
      : 'Nộp ba dấu khắc rồi nhận nhiệm vụ khép khe tại An Nhiên';
  }

  private interactChapterObject(actor: ObjectActor): void {
    const state = this.session.state, object = actor.definition;
    if (this.deathPending || state.hp <= 0 || state.world.zone !== 'mistlands'
      || !actor.sprite.visible || this.session.inCombat || this.combatTimer > 0) {
      this.session.notify('Hãy thoát giao tranh trước khi khảo cứu hoặc khép khe.'); return;
    }
    if (Phaser.Math.Distance.Between(this.player.x, this.player.y, actor.sprite.x, actor.sprite.y) > BALANCE.interactDistance
      || segmentBlocked({ x: this.player.x, y: this.player.y + 14 },
        { x: actor.sprite.x, y: actor.sprite.y + 14 }, getZone(state.world.zone).obstacles, 0)) {
      this.session.notify('Hãy tới gần theo lối trống trước khi tương tác.'); return;
    }
    if (object.kind === 'chapter-mark') {
      const result = recordChapterMark(state, object.id);
      this.session.notify(result.message, result.ok ? 'success' : 'info');
      if (result.ok) {
        this.feedback.play('quest'); this.session.changed();
        if (CHAPTER_MARK_IDS.every(id => state.chapter.marks.includes(id))) {
          for (const rift of this.actors.filter(candidate => candidate.definition.kind === 'chapter-rift')) rift.sprite.setVisible(true);
          this.session.notify('Ba dấu khắc đã thức giấc, hai khe sương lộ ra. Trở về An Nhiên nộp kết quả; chưa có quái xuất hiện.', 'success');
        }
      }
      return;
    }
    const id = CHAPTER_RIFT_IDS.find(rift => rift === object.id);
    if (!id) return;
    if (this.chapterEncounter.canClose(id)) {
      const result = recordChapterRiftClosed(state, id, this.chapterEncounter.snapshot().defeatedIds);
      this.session.notify(result.message, result.ok ? 'success' : 'info');
      if (result.ok) { this.resetChapterEncounter(); this.feedback.play('quest'); this.session.changed(); }
      return;
    }
    if (!this.chapterEncounter.start(state, id)) { this.session.notify(this.chapterRiftHint(id)); return; }
    for (const definition of CHAPTER_RIFT_SPAWNS[id]) this.createEnemy({ ...definition });
    this.feedback.play('magic'); this.session.changed();
    this.session.notify('Kẻ lao tro: né vệt lao. Kẻ gọi sương: né hai đạn. Hạ cả hai rồi E tại khe.', 'danger');
  }

  private resetChapterEncounter(): void {
    this.chapterEncounter.reset();
    this.enemies = this.enemies.filter(enemy => {
      if (!isChapterEnemy(enemy.definition) && !isWeaver(enemy.definition)) return true;
      enemy.warning?.destroy(); enemy.bar.destroy(); enemy.label?.destroy(); enemy.sprite.destroy(); return false;
    });
    this.shots = this.shots.filter(shot => { if (!shot.chapter) return true; shot.sprite.destroy(); return false; });
  }

  getChapterEncounterSnapshot() {
    return { ...this.chapterEncounter.snapshot(),
      enemies: this.enemies.filter(enemy => isChapterEnemy(enemy.definition)).map(enemy => ({
        id: enemy.definition.id, variant: enemy.definition.variant, mode: enemy.mode, hp: Math.max(0, enemy.hp),
        maxHp: enemy.maxHp, x: enemy.sprite.x, y: enemy.sprite.y, cooldown: enemy.cooldown,
        windup: enemy.windup, windupDuration: enemy.windupDuration, targetX: enemy.targetX, targetY: enemy.targetY,
        aimX: enemy.aimX, aimY: enemy.aimY, attackRemaining: enemy.chapterAttack?.remaining ?? 0,
        dashDistance: enemy.chapterAttack?.distance ?? 0, warning: Boolean(enemy.warning),
      })),
      projectiles: this.shots.filter(shot => shot.chapter && shot.sprite.active)
        .map(shot => ({ x: shot.sprite.x, y: shot.sprite.y, life: shot.life, damage: shot.damage })),
    };
  }

  getTowerEncounterSnapshot() {
    return { zone: this.session.state.world.zone, ...this.getChapterEncounterSnapshot(),
      rooms: this.enemies.filter(enemy => isChapterEnemy(enemy.definition)).map(enemy => ({
        id: enemy.definition.id, room: towerEnemyRoom(enemy.definition), respawn: enemy.respawn,
      })) };
  }

  getWeaverEncounterSnapshot() {
    const enemy = this.enemies.find(candidate => isWeaver(candidate.definition));
    if (!enemy?.weaverAttack) return null;
    const attack = enemy.weaverAttack;
    return { id: enemy.definition.id, hp: Math.max(0, enemy.hp), maxHp: enemy.maxHp,
      phase: enemy.phase, mode: enemy.mode, move: attack.move, x: enemy.sprite.x, y: enemy.sprite.y,
      aimX: enemy.aimX, aimY: enemy.aimY, targetX: enemy.targetX, targetY: enemy.targetY,
      windup: enemy.windup, windupDuration: enemy.windupDuration, cooldown: enemy.cooldown,
      transitionCount: attack.transitionCount, attackRemaining: attack.remaining, dashDistance: attack.distance,
      projectiles: this.shots.filter(shot => shot.weaver && shot.sprite.active).map(shot => ({
        x: shot.sprite.x, y: shot.sprite.y, vx: (shot.sprite.body as Phaser.Physics.Arcade.Body).velocity.x,
        vy: (shot.sprite.body as Phaser.Physics.Arcade.Body).velocity.y, life: shot.life,
      })),
    };
  }

  private breakSeal(): void {
    const state = this.session.state;
    if (state.progress.sealResolved) { this.session.notify('Phong ấn đã được ổn định. Khu rừng an toàn trở lại.'); return; }
    if (state.progress.sealBroken) {
      if (state.progress.sealKills >= 3) {
        state.progress.sealResolved = true;
        this.session.notify('Bạn đã khép vết nứt. Phong ấn ổn định! Về trưởng làng nộp nhiệm vụ.', 'success');
        this.feedback.play('quest'); updateQuests(state); this.session.changed();
      } else this.session.notify(`Hạ các linh thể quanh phong ấn: ${state.progress.sealKills}/3.`);
      return;
    }
    if (state.quests.seal !== 'active') { this.session.notify('Trưởng làng có nhiệm vụ điều tra phong ấn sau khi bạn nộp nhiệm vụ đầu.'); return; }
    state.progress.sealBroken = true;
    for (const definition of ZONES.forest.enemies.filter(enemy => enemy.eventEnemy)) this.createEnemy(definition);
    this.shake(300, .006);
    this.feedback.play('magic');
    this.session.notify('Bạn đã phá phong ấn! Ba linh thể thoát ra. Hạ chúng để khôi phục khu rừng.', 'danger');
    updateQuests(state); this.session.changed();
  }

  private findSecret(actor: ObjectActor): void {
    const state = this.session.state;
    if (state.progress.secretFound) { this.session.notify('Hốc cây đã trống. Mảnh thư vẫn nhắc: “Ánh trăng không phải lời nguyền…”'); return; }
    const copper = copperAfterCredit(state, 25);
    if (copper === null) { this.session.notify('Ví Đồng đã đầy. Bí mật và toàn bộ phần thưởng được giữ nguyên; hãy tiêu bớt Đồng rồi quay lại.', 'info'); return; }
    const result = addItem(state, 'moon-shard', 1);
    if (!result.ok) { this.session.notify(result.message, 'danger'); return; }
    state.progress.secretFound = true;
    state.coins.copper = copper;
    gainXp(state, 15);
    actor.sprite.setTint(0x6a745f);
    this.feedback.play('quest');
    this.session.notify('Bí mật: mảnh thư cũ và Mảnh Nguyệt. “Ánh trăng không phải lời nguyền…” +25 Đồng.', 'success');
    this.session.changed();
  }

  private updateEnemies(dt: number): void {
    const state = this.session.state;
    if (!this.marshEnemiesSpawned && state.world.zone === 'marsh' && state.quests.nets !== 'locked') {
      this.marshEnemiesSpawned = true;
      for (const definition of getZone('marsh').enemies) this.createEnemy(definition);
    }
    for (const enemy of this.enemies) {
      if (enemy.mode === 'dead') {
        if (enemy.deathVisual !== null) {
          enemy.deathVisual += dt;
          updateActorVisual(enemy.sprite, this.enemyTextureBase(enemy.definition), this.animationTime, {
            deathElapsed: enemy.deathVisual, phase: enemy.phase === 2 ? 2 : 1,
          });
          if (enemy.deathVisual >= ACTOR_VISUAL_TIMING.death) {
            enemy.sprite.disableBody(true, true); enemy.deathVisual = null;
          }
        }
        if (enemy.definition.kind === 'boss' || enemy.definition.eventEnemy) continue;
        enemy.respawn -= dt;
        if (enemy.respawn <= 0) {
          enemy.hp = enemy.maxHp; enemy.mode = 'idle'; enemy.cooldown = 1;
          enemy.hurtVisual = 0; enemy.deathVisual = null; enemy.strikeVisual = 0;
          if (isChapterEnemy(enemy.definition) || isMarshEnemy(enemy.definition)) {
            enemy.windup = 0; enemy.path = []; enemy.routeTimer = 0;
            enemy.chapterAttack = { direction: { x: 0, y: 1 }, remaining: 0, distance: 0, hit: false };
          }
          enemy.sprite.enableBody(true, enemy.definition.x, enemy.definition.y, true, true);
          const key = this.enemyTextureBase(enemy.definition);
          enemy.sprite.setAlpha(1).setTexture(this.textures.exists(key) ? key : enemy.definition.kind);
        }
        continue;
      }
      if (!enemy.sprite.active) continue;
      if (isWeaver(enemy.definition)) {
        this.updateWeaver(enemy, dt); if (this.deathPending) return; continue;
      }
      if (isChapterEnemy(enemy.definition)) {
        this.updateChapterEnemy(enemy, dt); if (this.deathPending) return; continue;
      }
      if (isMarshEnemy(enemy.definition)) {
        this.updateMarshEnemy(enemy, dt); if (this.deathPending) return; continue;
      }
      if (isLeechMother(enemy.definition)) {
        this.updateLeechMother(enemy, dt); if (this.deathPending) return; continue;
      }
      if (enemy.definition.eventEnemy && state.progress.sealResolved) { this.hideEnemy(enemy); continue; }
      const target = this.enemyTarget(enemy);
      const distance = Phaser.Math.Distance.Between(target.sprite.x, target.sprite.y, enemy.sprite.x, enemy.sprite.y);
      const tuning = sceneEnemyTuning(enemy.definition);
      enemy.cooldown = Math.max(0, enemy.cooldown - dt);
      enemy.strikeVisual = Math.max(0, enemy.strikeVisual - dt);
      enemy.hurtVisual = Math.max(0, enemy.hurtVisual - dt);
      // A new Boss must finish the warning already painted before switching
      // phase; otherwise a phase-one ring could resolve with phase-two reach.
      const finishingEclipseWarning = enemy.definition.variant === 'eclipse' && enemy.mode === 'telegraph';
      if (enemy.definition.kind === 'boss' && enemy.phase === 1 && enemy.hp <= enemy.maxHp * .5 && !finishingEclipseWarning) {
        enemy.phase = 2;
        enemy.sprite.setTint(0xcbb5ff);
        this.session.notify('Boss bước vào giai đoạn 2! Phạm vi đòn đánh lớn hơn, hãy né vùng báo hiệu.', 'danger');
        this.shake(200, .005);
        this.feedback.play('magic');
      }
      const strike = enemyStrike(enemy.definition, enemy.phase);
      if (enemy.mode === 'telegraph') {
        enemy.sprite.setVelocity(0);
        enemy.windup -= dt;
        enemy.warning?.setAlpha(.5 + Math.sin(enemy.windup * 18) * .2);
        if (enemy.windup <= 0) {
          enemy.strikeVisual = .18;
          enemy.warning?.destroy(); enemy.warning = null;
          if (enemy.definition.kind === 'wraith') {
            const currentAlly = this.companion?.getAllyTarget();
            const aim = enemy.targetKind === 'companion' ? currentAlly?.sprite : this.player;
            if (aim && this.canHit(enemy.sprite, aim)) this.spawnProjectile(enemy.sprite.x, enemy.sprite.y, aim.x - enemy.sprite.x, aim.y - enemy.sprite.y, tuning.damage, false, 140);
          }
          else {
            const radius = strike.radius;
            this.particle(enemy.targetX, enemy.targetY, enemy.phase === 2 ? 0xa994ef : 0xd09076, radius);
            if (Phaser.Math.Distance.Between(this.player.x, this.player.y, enemy.targetX, enemy.targetY) < radius && this.canHit(enemy.sprite, this.player)) this.hurtPlayer(tuning.damage + (enemy.phase === 2 ? 7 : 0));
            const ally = this.companion?.getAllyTarget();
            if (ally && Phaser.Math.Distance.Between(ally.sprite.x, ally.sprite.y, enemy.targetX, enemy.targetY) < radius
              && this.canHit(enemy.sprite, ally.sprite)) this.hurtCompanion(tuning.damage + (enemy.phase === 2 ? 7 : 0));
            if (enemy.definition.kind === 'boss' && enemy.phase === 2) {
              const aim = new Phaser.Math.Vector2(enemy.targetX - enemy.sprite.x, enemy.targetY - enemy.sprite.y).normalize();
              for (const angle of strike.fan) {
                const direction = aim.clone().rotate(angle);
                this.spawnProjectile(enemy.sprite.x, enemy.sprite.y, direction.x, direction.y, 10, false, 160);
              }
            }
          }
          enemy.mode = 'chase';
          enemy.cooldown = strike.cooldown;
        }
      } else if (distance < tuning.detection || enemy.hp < enemy.maxHp) {
        if (distance < tuning.detection + 90) {
          enemy.mode = 'chase'; this.combatTimer = Math.max(this.combatTimer, 1.1);
          const reach = strike.range;
          if (distance < reach && enemy.cooldown <= 0 && this.canHit(enemy.sprite, target.sprite)) {
            enemy.mode = 'telegraph';
            enemy.windup = strike.windup;
            enemy.windupDuration = enemy.windup;
            enemy.targetKind = target.kind;
            enemy.aimX = target.sprite.x; enemy.aimY = target.sprite.y;
            enemy.targetX = enemy.definition.kind === 'boss' ? target.sprite.x : enemy.sprite.x;
            enemy.targetY = enemy.definition.kind === 'boss' ? target.sprite.y : enemy.sprite.y;
            enemy.warning = this.add.graphics().setDepth(1600);
            const radius = strike.radius;
            enemy.warning.lineStyle(2, enemy.phase === 2 ? 0xd1a5ff : 0xf1a078, .9).fillStyle(0xc25455, .25)
              .fillCircle(enemy.targetX, enemy.targetY, radius).strokeCircle(enemy.targetX, enemy.targetY, radius);
            this.atmosphere.telegraphGlow(enemy.warning, enemy.targetX, enemy.targetY, radius, enemy.phase === 2 ? 0xb07cff : 0xff6a4a);
          } else {
            const waypoint = this.chaseTarget(enemy, dt, target.sprite);
            const vector = new Phaser.Math.Vector2(waypoint.x - enemy.sprite.x, waypoint.y - enemy.sprite.y).normalize().scale(tuning.speed * (enemy.phase === 2 ? 1.25 : 1));
            enemy.sprite.setVelocity(vector.x, vector.y);
          }
        } else { enemy.mode = 'idle'; enemy.sprite.setVelocity(0); }
      } else {
        enemy.mode = 'idle';
        const seed = enemy.definition.x * .013 + enemy.definition.y * .021;
        const targetX = enemy.definition.x + Math.cos(state.world.elapsedSeconds * .4 + seed) * 26;
        const targetY = enemy.definition.y + Math.sin(state.world.elapsedSeconds * .4 + seed) * 22;
        const vector = new Phaser.Math.Vector2(targetX - enemy.sprite.x, targetY - enemy.sprite.y).normalize().scale(tuning.speed * .35);
        enemy.sprite.setVelocity(vector.x, vector.y);
      }
      enemy.sprite.setDepth(enemy.sprite.y + 40);
      const enemyBody = enemy.sprite.body as Phaser.Physics.Arcade.Body;
      updateActorVisual(enemy.sprite, this.enemyTextureBase(enemy.definition), this.animationTime, {
        moving: enemyBody.velocity.lengthSq() > 1, attacking: enemy.strikeVisual > 0 || enemy.mode === 'telegraph',
        attackProgress: enemy.mode === 'telegraph' ? (1 - enemy.windup / enemy.windupDuration) * .5 : .5 + (1 - enemy.strikeVisual / .18) * .5,
        hurtRemaining: enemy.hurtVisual, phase: enemy.phase === 2 ? 2 : 1,
      });
      if (enemy.sprite.body && (enemy.sprite.body as Phaser.Physics.Arcade.Body).velocity.x) enemy.sprite.setFlipX((enemy.sprite.body as Phaser.Physics.Arcade.Body).velocity.x < 0);
      const width = enemy.definition.kind === 'boss' ? 64 : 23;
      const y = enemy.definition.kind === 'boss' ? -38 : -18;
      paintEnemyBar(enemy.bar, width, y, enemy.hp / enemy.maxHp, enemy.phase === 2 ? 0xb594db : 0xd0644f)
        .setPosition(enemy.sprite.x, enemy.sprite.y)
        .setVisible(enemy.definition.kind !== 'boss' && (enemy.hp < enemy.maxHp || enemy.mode !== 'idle' || distance < 140));
      // The HUD owns Boss name/HP/phase. Keep the world label for the actual
      // danger cue so a second long title never paints across the arena/HUD.
      enemy.label?.setPosition(enemy.sprite.x, enemy.sprite.y - 49).setText('NÉ ĐÒN!')
        .setColor('#ffd3a0').setVisible(enemy.mode === 'telegraph');
    }
  }

  private marshSheltered(point: Point): boolean {
    return this.session.state.world.zone === 'marsh' && rectContains(MARSH_HUB, point);
  }

  // V04-04. Marsh creatures never pursue or hit a target sheltering in Bến
  // Lau, and walk home by route once they lose it. The leechling keeps the
  // slime's ring strike; the reedstalker paints a lane, then lunges along it.
  private updateMarshEnemy(enemy: EnemyActor, dt: number): void {
    const tuning = marshEnemyTuning(enemy.definition)!;
    const stalker = isReedstalker(enemy.definition);
    const lunge = MARSH_BALANCE.reedstalker, bite = MARSH_BALANCE.leechling;
    const attack = enemy.chapterAttack!;
    const target = this.enemyTarget(enemy);
    const distance = Phaser.Math.Distance.Between(target.sprite.x, target.sprite.y, enemy.sprite.x, enemy.sprite.y);
    const body = enemy.sprite.body as Phaser.Physics.Arcade.Body;
    const offset = enemy.sprite.height / 2 - 9;
    // The village is a wall for a lunge, so a lane can never cross into it.
    const obstacles = [...getZone('marsh').obstacles, MARSH_HUB];
    const victims = () => {
      const ally = this.companion?.getAllyTarget();
      return [{ kind: 'player' as const, sprite: this.player }, ...(ally ? [ally] : [])]
        .filter(candidate => !this.marshSheltered(candidate.sprite) && this.canHit(enemy.sprite, candidate.sprite));
    };
    enemy.cooldown = Math.max(0, enemy.cooldown - dt);
    enemy.strikeVisual = Math.max(0, enemy.strikeVisual - dt);
    enemy.hurtVisual = Math.max(0, enemy.hurtVisual - dt);
    enemy.sprite.setVelocity(0);
    if (enemy.mode === 'telegraph') {
      this.combatTimer = Math.max(this.combatTimer, 1.1);
      enemy.windup = Math.max(0, enemy.windup - dt);
      enemy.warning?.setAlpha(.6 + Math.sin(enemy.windup * 18) * .2);
      if (enemy.windup <= 0) {
        enemy.strikeVisual = .18;
        if (stalker) {
          enemy.mode = 'dash'; attack.remaining = lunge.duration; attack.distance = 0; attack.hit = false;
        } else {
          enemy.warning?.destroy(); enemy.warning = null;
          const radius = bite.reach + 9;
          this.particle(enemy.targetX, enemy.targetY, 0x8fd0c0, radius);
          for (const victim of victims()) {
            if (Phaser.Math.Distance.Between(victim.sprite.x, victim.sprite.y, enemy.targetX, enemy.targetY) >= radius) continue;
            if (victim.kind === 'player') this.hurtPlayer(tuning.damage); else this.hurtCompanion(tuning.damage);
            if (this.deathPending) return;
          }
          enemy.mode = 'chase'; enemy.cooldown = bite.cooldown;
        }
      }
    } else if (enemy.mode === 'dash') {
      this.combatTimer = Math.max(this.combatTimer, 1.1);
      const stepTime = Math.min(dt, attack.remaining);
      const from = { x: enemy.sprite.x, y: enemy.sprite.y };
      const step = chapterDashStep(from, attack.direction, lunge.distance / lunge.duration * stepTime, obstacles, offset);
      body.reset(step.end.x, step.end.y);
      attack.distance += step.distance; attack.remaining = Math.max(0, attack.remaining - stepTime);
      if (!attack.hit) {
        const first = victims()
          .map(victim => ({ ...victim, entry: circleEntryFraction(from, step.end, victim.sprite, lunge.width / 2) }))
          .filter((victim): victim is typeof victim & { entry: number } => victim.entry !== null)
          .sort((a, b) => a.entry - b.entry)[0];
        if (first) {
          attack.hit = true;
          if (first.kind === 'player') this.hurtPlayer(tuning.damage); else this.hurtCompanion(tuning.damage);
          if (this.deathPending) return;
        }
      }
      if (step.blocked || attack.remaining <= 0 || attack.distance >= lunge.distance - .01) {
        enemy.warning?.destroy(); enemy.warning = null;
        enemy.mode = 'recovery'; enemy.cooldown = lunge.recovery;
      }
    } else if (enemy.mode === 'recovery' && enemy.cooldown > 0) {
      // Stationary counterattack window after a lunge.
    } else if (!this.marshSheltered(target.sprite) && (distance < tuning.detection || enemy.hp < enemy.maxHp)
      && distance < tuning.detection + 90) {
      enemy.mode = 'chase'; this.combatTimer = Math.max(this.combatTimer, 1.1);
      if (distance <= tuning.reach && enemy.cooldown <= 0 && this.canHit(enemy.sprite, target.sprite)) {
        // Cancel the pending chase step so the warning and the attack share one origin.
        body.reset(enemy.sprite.x, enemy.sprite.y);
        enemy.mode = 'telegraph';
        enemy.windup = stalker ? lunge.windup : bite.windup; enemy.windupDuration = enemy.windup;
        enemy.targetKind = target.kind; enemy.aimX = target.sprite.x; enemy.aimY = target.sprite.y;
        enemy.warning = this.add.graphics().setDepth(6).lineStyle(2, 0xffd48a, .95).fillStyle(0xc25455, .35);
        if (stalker) {
          const vector = new Phaser.Math.Vector2(target.sprite.x - enemy.sprite.x, target.sprite.y - enemy.sprite.y).normalize();
          if (!vector.lengthSq()) vector.set(0, 1);
          attack.direction = { x: vector.x, y: vector.y };
          const endpoint = chapterDashStep(enemy.sprite, attack.direction, lunge.distance, obstacles, offset).end;
          enemy.targetX = endpoint.x; enemy.targetY = endpoint.y;
          const side = { x: -vector.y * lunge.width / 2, y: vector.x * lunge.width / 2 };
          const lane = [
            { x: enemy.sprite.x + side.x, y: enemy.sprite.y + side.y }, { x: endpoint.x + side.x, y: endpoint.y + side.y },
            { x: endpoint.x - side.x, y: endpoint.y - side.y }, { x: enemy.sprite.x - side.x, y: enemy.sprite.y - side.y },
          ];
          enemy.warning.fillPoints(lane, true).strokePoints(lane, true)
            .fillCircle(endpoint.x, endpoint.y, lunge.width / 2).strokeCircle(endpoint.x, endpoint.y, lunge.width / 2);
        } else {
          enemy.targetX = enemy.sprite.x; enemy.targetY = enemy.sprite.y;
          enemy.warning.fillCircle(enemy.targetX, enemy.targetY, bite.reach + 9).strokeCircle(enemy.targetX, enemy.targetY, bite.reach + 9);
        }
      } else {
        const waypoint = this.chaseTarget(enemy, dt, target.sprite);
        const vector = new Phaser.Math.Vector2(waypoint.x - enemy.sprite.x, waypoint.y - enemy.sprite.y).normalize().scale(tuning.speed);
        enemy.sprite.setVelocity(vector.x, vector.y);
      }
    } else {
      enemy.mode = 'idle';
      const home = { x: enemy.definition.x, y: enemy.definition.y };
      if (Phaser.Math.Distance.Between(enemy.sprite.x, enemy.sprite.y, home.x, home.y) > 5) {
        const origin = { x: enemy.sprite.x, y: enemy.sprite.y + offset };
        const next = this.navigation.route(origin, { x: home.x, y: home.y + offset })
          .find(point => Phaser.Math.Distance.Between(origin.x, origin.y, point.x, point.y) >= 3);
        if (next) {
          const vector = new Phaser.Math.Vector2(next.x - origin.x, next.y - origin.y).normalize().scale(tuning.speed * .6);
          enemy.sprite.setVelocity(vector.x, vector.y);
        }
      } else if (this.marshSheltered(target.sprite)) {
        // Back in the reeds with nobody to fight: wounds close, so the village is not a firing post.
        enemy.hp = enemy.maxHp;
      }
    }
    enemy.sprite.setDepth(enemy.sprite.y + 40);
    const attacking = enemy.mode === 'telegraph' || enemy.mode === 'dash';
    updateActorVisual(enemy.sprite, this.enemyTextureBase(enemy.definition), this.animationTime, {
      moving: body.velocity.lengthSq() > 1 || enemy.mode === 'dash', attacking: attacking || enemy.strikeVisual > 0,
      attackProgress: enemy.mode === 'telegraph' ? (1 - enemy.windup / enemy.windupDuration) * .5
        : enemy.mode === 'dash' ? .5 + (1 - attack.remaining / lunge.duration) * .5 : .5 + (1 - enemy.strikeVisual / .18) * .5,
      hurtRemaining: enemy.hurtVisual,
    });
    if (body.velocity.x) enemy.sprite.setFlipX(body.velocity.x < 0);
    paintEnemyBar(enemy.bar, 26, -19, enemy.hp / enemy.maxHp, 0x6fbfa8)
      .setPosition(enemy.sprite.x, enemy.sprite.y).setVisible(enemy.hp < enemy.maxHp || enemy.mode !== 'idle' || distance < 140);
    const name = marshEnemyName(enemy.definition);
    enemy.label?.setPosition(enemy.sprite.x, enemy.sprite.y - 33)
      .setText(enemy.mode === 'telegraph' ? `${name} · ${stalker ? 'LAO!' : 'NÉ!'}` : name)
      .setColor(enemy.mode === 'telegraph' ? '#ffd38e' : '#d9eee2').setVisible(distance < 200 || attacking);
  }

  // V04-05. One phase, two warned moves. She fights only inside her chamber:
  // a target in the tunnel is left alone, and once she is home again with
  // nobody in the chamber her wounds close, so the tunnel is not a firing post.
  private updateLeechMother(enemy: EnemyActor, dt: number): void {
    const tuning = LEECH_MOTHER_BALANCE, slam = tuning.slam, lunge = tuning.lunge;
    const attack = enemy.chapterAttack!;
    const target = this.enemyTarget(enemy);
    const distance = Phaser.Math.Distance.Between(target.sprite.x, target.sprite.y, enemy.sprite.x, enemy.sprite.y);
    const body = enemy.sprite.body as Phaser.Physics.Arcade.Body;
    const offset = enemy.sprite.height / 2 - 14;
    // The tunnel is a wall for a lunge, so a lane can never follow anyone out.
    const obstacles = [...getZone('mudcave').obstacles, MUDCAVE_TUNNEL];
    const inChamber = (point: Point): boolean => rectContains(MUDCAVE_ARENA, point);
    const victims = () => {
      const ally = this.companion?.getAllyTarget();
      return [{ kind: 'player' as const, sprite: this.player }, ...(ally ? [ally] : [])]
        .filter(candidate => inChamber(candidate.sprite) && this.canHit(enemy.sprite, candidate.sprite));
    };
    enemy.cooldown = Math.max(0, enemy.cooldown - dt);
    enemy.strikeVisual = Math.max(0, enemy.strikeVisual - dt);
    enemy.hurtVisual = Math.max(0, enemy.hurtVisual - dt);
    enemy.sprite.setVelocity(0);
    if (enemy.mode === 'telegraph') {
      this.combatTimer = Math.max(this.combatTimer, 1.1);
      enemy.windup = Math.max(0, enemy.windup - dt);
      enemy.warning?.setAlpha(.6 + Math.sin(enemy.windup * 18) * .2);
      if (enemy.windup <= 0) {
        enemy.strikeVisual = .18;
        if (enemy.leechMove === 'lunge') {
          enemy.mode = 'dash'; attack.remaining = lunge.duration; attack.distance = 0; attack.hit = false;
        } else {
          enemy.warning?.destroy(); enemy.warning = null;
          this.particle(enemy.targetX, enemy.targetY, 0x8fd0c0, slam.radius); this.shake(140, .004);
          for (const victim of victims()) {
            if (Phaser.Math.Distance.Between(victim.sprite.x, victim.sprite.y, enemy.targetX, enemy.targetY) >= slam.radius) continue;
            if (victim.kind === 'player') this.hurtPlayer(tuning.damage); else this.hurtCompanion(tuning.damage);
            if (this.deathPending) return;
          }
          enemy.mode = 'recovery'; enemy.cooldown = slam.recovery; enemy.leechMove = null;
        }
      }
    } else if (enemy.mode === 'dash') {
      this.combatTimer = Math.max(this.combatTimer, 1.1);
      const stepTime = Math.min(dt, attack.remaining);
      const from = { x: enemy.sprite.x, y: enemy.sprite.y };
      const step = chapterDashStep(from, attack.direction, lunge.distance / lunge.duration * stepTime, obstacles, offset, 14);
      body.reset(step.end.x, step.end.y);
      attack.distance += step.distance; attack.remaining = Math.max(0, attack.remaining - stepTime);
      if (!attack.hit) {
        const first = victims()
          .map(victim => ({ ...victim, entry: circleEntryFraction(from, step.end, victim.sprite, lunge.width / 2) }))
          .filter((victim): victim is typeof victim & { entry: number } => victim.entry !== null)
          .sort((a, b) => a.entry - b.entry)[0];
        if (first) {
          attack.hit = true;
          if (first.kind === 'player') this.hurtPlayer(tuning.damage); else this.hurtCompanion(tuning.damage);
          if (this.deathPending) return;
        }
      }
      if (step.blocked || attack.remaining <= 0 || attack.distance >= lunge.distance - .01) {
        enemy.warning?.destroy(); enemy.warning = null;
        enemy.mode = 'recovery'; enemy.cooldown = lunge.recovery; enemy.leechMove = null;
      }
    } else if (enemy.mode === 'recovery' && enemy.cooldown > 0) {
      // Stationary counterattack window after either move.
    } else if (inChamber(target.sprite)) {
      enemy.mode = 'chase'; this.combatTimer = Math.max(this.combatTimer, 1.1);
      const ready = distance <= tuning.reach && enemy.cooldown <= 0 && this.canHit(enemy.sprite, target.sprite);
      const move = ready ? leechMotherMove(distance) : null;
      // A lunge lane is wider than the sight line. When a pillar corner leaves
      // the target in sight but stops the lane before it clears her own width,
      // the lunge would happen in place, again and again for as long as the
      // target stays put, with neither side able to land a hit. She walks
      // around the cover instead (the chase below routes past it).
      const lungeVector = move === 'lunge'
        ? new Phaser.Math.Vector2(target.sprite.x - enemy.sprite.x, target.sprite.y - enemy.sprite.y).normalize() : null;
      if (lungeVector && !lungeVector.lengthSq()) lungeVector.set(0, 1);
      const lungeEnd = lungeVector
        ? chapterDashStep(enemy.sprite, { x: lungeVector.x, y: lungeVector.y }, lunge.distance, obstacles, offset, 14).end : null;
      const lungeBlocked = !!lungeEnd
        && Phaser.Math.Distance.Between(enemy.sprite.x, enemy.sprite.y, lungeEnd.x, lungeEnd.y) < lunge.width;
      if (move && !lungeBlocked) {
        // Cancel the pending chase step so the warning and the attack share one origin.
        body.reset(enemy.sprite.x, enemy.sprite.y);
        enemy.mode = 'telegraph'; enemy.leechMove = move;
        enemy.windup = move === 'slam' ? slam.windup : lunge.windup; enemy.windupDuration = enemy.windup;
        enemy.targetKind = target.kind; enemy.aimX = target.sprite.x; enemy.aimY = target.sprite.y;
        enemy.warning = this.add.graphics().setDepth(6).lineStyle(2, 0xffd48a, .95).fillStyle(0xc25455, .35);
        if (move === 'lunge' && lungeVector && lungeEnd) {
          const vector = lungeVector;
          attack.direction = { x: vector.x, y: vector.y };
          const endpoint = lungeEnd;
          enemy.targetX = endpoint.x; enemy.targetY = endpoint.y;
          const side = { x: -vector.y * lunge.width / 2, y: vector.x * lunge.width / 2 };
          const lane = [
            { x: enemy.sprite.x + side.x, y: enemy.sprite.y + side.y }, { x: endpoint.x + side.x, y: endpoint.y + side.y },
            { x: endpoint.x - side.x, y: endpoint.y - side.y }, { x: enemy.sprite.x - side.x, y: enemy.sprite.y - side.y },
          ];
          enemy.warning.fillPoints(lane, true).strokePoints(lane, true)
            .fillCircle(endpoint.x, endpoint.y, lunge.width / 2).strokeCircle(endpoint.x, endpoint.y, lunge.width / 2);
        } else {
          enemy.targetX = enemy.sprite.x; enemy.targetY = enemy.sprite.y;
          enemy.warning.fillCircle(enemy.targetX, enemy.targetY, slam.radius).strokeCircle(enemy.targetX, enemy.targetY, slam.radius);
          this.atmosphere.telegraphGlow(enemy.warning, enemy.targetX, enemy.targetY, slam.radius, 0xff6a4a);
        }
      } else {
        const waypoint = this.chaseTarget(enemy, dt, target.sprite);
        const vector = new Phaser.Math.Vector2(waypoint.x - enemy.sprite.x, waypoint.y - enemy.sprite.y).normalize().scale(tuning.speed);
        enemy.sprite.setVelocity(vector.x, vector.y);
      }
    } else {
      enemy.mode = 'idle'; enemy.leechMove = null;
      const home = { x: enemy.definition.x, y: enemy.definition.y };
      if (Phaser.Math.Distance.Between(enemy.sprite.x, enemy.sprite.y, home.x, home.y) > 5) {
        const origin = { x: enemy.sprite.x, y: enemy.sprite.y + offset };
        const next = this.bossNavigation.route(origin, { x: home.x, y: home.y + offset })
          .find(point => Phaser.Math.Distance.Between(origin.x, origin.y, point.x, point.y) >= 3);
        if (next) {
          const vector = new Phaser.Math.Vector2(next.x - origin.x, next.y - origin.y).normalize().scale(tuning.speed);
          enemy.sprite.setVelocity(vector.x, vector.y);
        }
      } else if (enemy.hp < enemy.maxHp) {
        enemy.hp = enemy.maxHp;
      }
    }
    enemy.sprite.setDepth(enemy.sprite.y + 40);
    const attacking = enemy.mode === 'telegraph' || enemy.mode === 'dash';
    updateActorVisual(enemy.sprite, this.enemyTextureBase(enemy.definition), this.animationTime, {
      moving: body.velocity.lengthSq() > 1 || enemy.mode === 'dash', attacking: attacking || enemy.strikeVisual > 0,
      attackProgress: enemy.mode === 'telegraph' ? (1 - enemy.windup / enemy.windupDuration) * .5
        : enemy.mode === 'dash' ? .5 + (1 - attack.remaining / lunge.duration) * .5 : .5 + (1 - enemy.strikeVisual / .18) * .5,
      hurtRemaining: enemy.hurtVisual, phase: 1,
    });
    if (body.velocity.x) enemy.sprite.setFlipX(body.velocity.x < 0);
    // The HUD owns her name and HP; the world label is only the live cue.
    enemy.bar.clear();
    enemy.label?.setPosition(enemy.sprite.x, enemy.sprite.y - 49).setText(leechMotherCue(enemy.leechMove ?? null))
      .setColor('#ffd3a0').setVisible(enemy.mode === 'telegraph');
  }

  private chapterSafeCampContains(point: Point): boolean {
    return this.session.state.world.zone === 'mistlands'
      && point.x >= CHAPTER_SAFE_CAMP.x && point.x <= CHAPTER_SAFE_CAMP.x + CHAPTER_SAFE_CAMP.width
      && point.y >= CHAPTER_SAFE_CAMP.y && point.y <= CHAPTER_SAFE_CAMP.y + CHAPTER_SAFE_CAMP.height;
  }

  private chapterAttackObstacles(arena?: RectDefinition | null): RectDefinition[] {
    const zone = getZone(this.session.state.world.zone);
    return [...zone.obstacles,
      ...(zone.id === 'mistlands' ? [CHAPTER_SAFE_CAMP] : []),
      ...(zone.id === 'watchtower' && arena ? towerRoomBoundaries(arena, zone.width, zone.height) : []),
    ];
  }

  private chapterTargetInArena(enemy: EnemyActor, point: Point): boolean {
    if (this.session.state.world.zone === 'watchtower') {
      const room = towerEnemyRoom(enemy.definition);
      return Boolean(room && towerRoomContains(room, enemy.sprite) && towerRoomContains(room, point));
    }
    const riftId = this.chapterEncounter.snapshot().activeRift;
    const rift = this.actors.find(actor => actor.definition.id === riftId)?.definition;
    return this.session.state.world.zone === 'mistlands' && Boolean(rift && !this.chapterSafeCampContains(point)
      && Phaser.Math.Distance.Between(point.x, point.y, rift.x, rift.y) <= 224);
  }

  private paintWeaverLane(warning: Phaser.GameObjects.Graphics, from: Point, to: Point, radius: number): void {
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const side = length ? { x: -(to.y - from.y) / length * radius, y: (to.x - from.x) / length * radius }
      : { x: radius, y: 0 };
    const corners = [
      { x: from.x + side.x, y: from.y + side.y }, { x: to.x + side.x, y: to.y + side.y },
      { x: to.x - side.x, y: to.y - side.y }, { x: from.x - side.x, y: from.y - side.y },
    ];
    warning.fillPoints(corners, true).strokePoints(corners, true)
      .fillCircle(from.x, from.y, radius).strokeCircle(from.x, from.y, radius)
      .fillCircle(to.x, to.y, radius).strokeCircle(to.x, to.y, radius);
  }

  private updateWeaver(enemy: EnemyActor, dt: number): void {
    const tuning = WEAVER_BALANCE, attack = enemy.weaverAttack!;
    const body = enemy.sprite.body as Phaser.Physics.Arcade.Body;
    const arena = TOWER_ROOMS.arena;
    const obstacles = this.chapterAttackObstacles(arena);
    const target = this.enemyTarget(enemy);
    const distance = Math.hypot(target.sprite.x - enemy.sprite.x, target.sprite.y - enemy.sprite.y);
    const footOffset = enemy.sprite.height / 2 - 14;
    enemy.cooldown = Math.max(0, enemy.cooldown - dt);
    enemy.strikeVisual = Math.max(0, enemy.strikeVisual - dt);
    enemy.hurtVisual = Math.max(0, enemy.hurtVisual - dt);
    enemy.sprite.setVelocity(0);

    if (enemy.phase === 1 && enemy.hp <= enemy.maxHp * tuning.phaseThreshold) {
      // Cancel Arcade's pending chase step before a stationary transition, as
      // for a locked warning. HP/maxHP remain the encounter's original values.
      body.reset(enemy.sprite.x, enemy.sprite.y);
      enemy.phase = 2; enemy.mode = 'transition'; attack.transitionCount += 1;
      attack.move = null; attack.index = 0; attack.distance = 0; attack.hit = false;
      attack.remaining = tuning.transition;
      enemy.windup = tuning.transition; enemy.windupDuration = tuning.transition;
      enemy.warning?.destroy();
      enemy.warning = this.add.graphics().setDepth(1600).lineStyle(3, 0xe2c4ff, .95)
        .strokeCircle(enemy.sprite.x, enemy.sprite.y, 38)
        .strokePoints([{ x: enemy.sprite.x, y: enemy.sprite.y - 48 },
          { x: enemy.sprite.x + 38, y: enemy.sprite.y }, { x: enemy.sprite.x, y: enemy.sprite.y + 48 },
          { x: enemy.sprite.x - 38, y: enemy.sprite.y }], true);
      enemy.sprite.setTint(0xcbb5ff);
      this.session.notify('Kẻ Dệt Sương chuyển giai đoạn 2! Năm luồng sương sẽ xuất hiện sau đòn chấn động và lao.', 'danger');
      this.feedback.play('magic'); this.shake(180, .004);
    } else if (enemy.mode === 'transition') {
      this.combatTimer = Math.max(this.combatTimer, 1.1);
      attack.remaining = Math.max(0, attack.remaining - dt); enemy.windup = attack.remaining;
      enemy.warning?.setAlpha(.65 + Math.sin(attack.remaining * 20) * .25);
      if (attack.remaining <= 0) {
        enemy.warning?.destroy(); enemy.warning = null; enemy.mode = 'chase'; enemy.cooldown = 0;
      }
    } else if (enemy.mode === 'telegraph') {
      this.combatTimer = Math.max(this.combatTimer, 1.1);
      enemy.windup = Math.max(0, enemy.windup - dt);
      enemy.warning?.setAlpha(.65 + Math.sin(enemy.windup * 18) * .2);
      if (enemy.windup <= 0) {
        enemy.strikeVisual = .18;
        if (attack.move === 'dash') {
          enemy.mode = 'dash'; attack.remaining = tuning.dash.duration;
          attack.distance = 0; attack.hit = false;
        } else {
          enemy.warning?.destroy(); enemy.warning = null;
          if (attack.move === 'shock') {
            this.particle(enemy.targetX, enemy.targetY, enemy.phase === 2 ? 0xc5a3f2 : 0xdca789, tuning.shock.radius);
            const ally = this.companion?.getAllyTarget();
            const targets = [{ kind: 'player' as const, sprite: this.player }, ...(ally ? [ally] : [])];
            for (const candidate of targets) {
              if (!this.chapterTargetInArena(enemy, candidate.sprite)
                || Math.hypot(candidate.sprite.x - enemy.targetX, candidate.sprite.y - enemy.targetY) > tuning.shock.radius
                || !this.canHit(enemy.sprite, candidate.sprite)
                || segmentBlocked({ x: enemy.targetX, y: enemy.targetY }, candidate.sprite, obstacles, 0)) continue;
              if (candidate.kind === 'player') this.hurtPlayer(tuning.damage); else this.hurtCompanion(tuning.damage);
              if (this.deathPending) return;
            }
          } else if (attack.move === 'fan' && towerRoomContains(arena, enemy.sprite)) {
            for (const path of weaverFanPaths(enemy.sprite, attack.direction, obstacles)) {
              this.spawnProjectile(enemy.sprite.x, enemy.sprite.y, path.direction.x, path.direction.y,
                tuning.damage, false, tuning.fan.speed, { life: tuning.fan.life, chapter: true, weaver: true, arena });
            }
          }
          enemy.mode = 'recovery'; enemy.cooldown = attack.move === 'fan' ? tuning.fan.recovery : tuning.shock.recovery;
        }
      }
    } else if (enemy.mode === 'dash') {
      this.combatTimer = Math.max(this.combatTimer, 1.1);
      const stepTime = Math.min(dt, attack.remaining), from = { x: enemy.sprite.x, y: enemy.sprite.y };
      const step = chapterDashStep(from, attack.direction, tuning.dash.distance / tuning.dash.duration * stepTime,
        obstacles, footOffset, 14);
      body.reset(step.end.x, step.end.y);
      attack.distance += step.distance; attack.remaining = Math.max(0, attack.remaining - stepTime);
      if (!attack.hit) {
        const ally = this.companion?.getAllyTarget();
        const candidates = [{ kind: 'player' as const, sprite: this.player }, ...(ally ? [ally] : [])]
          .filter(candidate => this.chapterTargetInArena(enemy, candidate.sprite) && this.canHit(enemy.sprite, candidate.sprite))
          .map(candidate => ({ ...candidate, entry: circleEntryFraction(from, step.end, candidate.sprite, tuning.dash.width / 2) }))
          .filter((candidate): candidate is typeof candidate & { entry: number } => candidate.entry !== null)
          .sort((a, b) => a.entry - b.entry);
        if (candidates[0]) {
          attack.hit = true;
          if (candidates[0].kind === 'player') this.hurtPlayer(tuning.damage); else this.hurtCompanion(tuning.damage);
          if (this.deathPending) return;
        }
      }
      if (step.blocked || attack.remaining <= 0 || attack.distance >= tuning.dash.distance - .01) {
        enemy.warning?.destroy(); enemy.warning = null;
        enemy.mode = 'recovery'; enemy.cooldown = tuning.dash.recovery;
      }
    } else if (enemy.mode === 'recovery' && enemy.cooldown > 0) {
      // Each move has a stationary counterattack window at the authored speed.
    } else if (this.chapterTargetInArena(enemy, target.sprite)
      && (distance < tuning.detection || enemy.hp < enemy.maxHp) && distance < tuning.detection + 90) {
      enemy.mode = 'chase'; this.combatTimer = Math.max(this.combatTimer, 1.1);
      if (distance <= tuning.reach && enemy.cooldown <= 0 && this.canHit(enemy.sprite, target.sprite)) {
        body.reset(enemy.sprite.x, enemy.sprite.y);
        attack.move = weaverMove(enemy.phase, attack.index++);
        const move = tuning[attack.move];
        enemy.mode = 'telegraph'; enemy.windup = move.windup; enemy.windupDuration = move.windup;
        enemy.targetKind = target.kind; enemy.aimX = target.sprite.x; enemy.aimY = target.sprite.y;
        const vector = new Phaser.Math.Vector2(target.sprite.x - enemy.sprite.x, target.sprite.y - enemy.sprite.y).normalize();
        if (!vector.lengthSq()) vector.set(0, 1);
        attack.direction = { x: vector.x, y: vector.y }; attack.distance = 0; attack.remaining = 0;
        enemy.warning = this.add.graphics().setDepth(1600).lineStyle(2, enemy.phase === 2 ? 0xe2c4ff : 0xffd48a, .95)
          .fillStyle(0xc25455, .3);
        if (attack.move === 'shock') {
          enemy.targetX = target.sprite.x; enemy.targetY = target.sprite.y;
          enemy.warning.fillCircle(enemy.targetX, enemy.targetY, tuning.shock.radius)
            .strokeCircle(enemy.targetX, enemy.targetY, tuning.shock.radius);
        } else if (attack.move === 'dash') {
          const endpoint = chapterDashStep(enemy.sprite, attack.direction, tuning.dash.distance, obstacles, footOffset, 14).end;
          enemy.targetX = endpoint.x; enemy.targetY = endpoint.y;
          this.paintWeaverLane(enemy.warning, enemy.sprite, endpoint, tuning.dash.width / 2);
        } else {
          const paths = weaverFanPaths(enemy.sprite, attack.direction, obstacles);
          enemy.targetX = paths[2]?.end.x ?? enemy.sprite.x; enemy.targetY = paths[2]?.end.y ?? enemy.sprite.y;
          for (const path of paths) this.paintWeaverLane(enemy.warning, path.start, path.end, tuning.fan.hitRadius);
        }
      } else {
        const waypoint = this.chaseTarget(enemy, dt, target.sprite);
        const vector = new Phaser.Math.Vector2(waypoint.x - enemy.sprite.x, waypoint.y - enemy.sprite.y).normalize().scale(tuning.speed);
        enemy.sprite.setVelocity(vector.x, vector.y);
      }
    } else {
      enemy.mode = 'idle';
      const home = { x: enemy.definition.x, y: enemy.definition.y };
      if (Math.hypot(enemy.sprite.x - home.x, enemy.sprite.y - home.y) > 5) {
        const vector = new Phaser.Math.Vector2(home.x - enemy.sprite.x, home.y - enemy.sprite.y).normalize().scale(tuning.speed * .6);
        enemy.sprite.setVelocity(vector.x, vector.y);
      }
    }
    enemy.sprite.setDepth(enemy.sprite.y + 40);
    updateActorVisual(enemy.sprite, this.enemyTextureBase(enemy.definition), this.animationTime, {
      moving: body.velocity.lengthSq() > 1 || enemy.mode === 'dash',
      attacking: enemy.mode === 'telegraph' || enemy.mode === 'dash' || enemy.strikeVisual > 0,
      attackProgress: enemy.mode === 'telegraph' ? (1 - enemy.windup / enemy.windupDuration) * .5
        : enemy.mode === 'dash' ? .5 + (1 - attack.remaining / tuning.dash.duration) * .5
          : .5 + (1 - enemy.strikeVisual / .18) * .5,
      attackMove: attack.move ?? undefined,
      transitionProgress: enemy.mode === 'transition' ? 1 - enemy.windup / tuning.transition : undefined,
      hurtRemaining: enemy.hurtVisual, phase: enemy.phase === 2 ? 2 : 1,
    });
    if (body.velocity.x) enemy.sprite.setFlipX(body.velocity.x < 0);
    enemy.bar.clear();
    // The HUD carries the same live warning without a duplicate label over
    // the Boss silhouette or its ground telegraph.
    enemy.label?.setVisible(false);
  }

  private updateChapterEnemy(enemy: EnemyActor, dt: number): void {
    const tuning = chapterEnemyTuning(enemy.definition)!;
    const attack = enemy.chapterAttack!;
    const target = this.enemyTarget(enemy);
    const distance = Phaser.Math.Distance.Between(target.sprite.x, target.sprite.y, enemy.sprite.x, enemy.sprite.y);
    enemy.cooldown = Math.max(0, enemy.cooldown - dt);
    enemy.strikeVisual = Math.max(0, enemy.strikeVisual - dt);
    enemy.hurtVisual = Math.max(0, enemy.hurtVisual - dt);
    enemy.sprite.setVelocity(0);
    const arena = this.session.state.world.zone === 'watchtower' ? towerEnemyRoom(enemy.definition) : null;
    const targetInArena = this.chapterTargetInArena(enemy, target.sprite);
    if (enemy.mode === 'telegraph') {
      this.combatTimer = Math.max(this.combatTimer, 1.1);
      enemy.windup = Math.max(0, enemy.windup - dt);
      enemy.warning?.setAlpha(.65 + Math.sin(enemy.windup * 18) * .2);
      if (enemy.windup <= 0) {
        enemy.strikeVisual = .18;
        if (enemy.definition.variant === 'dasher') {
          enemy.mode = 'dash'; attack.remaining = CHAPTER_BALANCE.dasher.duration;
          attack.distance = 0; attack.hit = false;
        } else {
          enemy.warning?.destroy(); enemy.warning = null;
          this.fireChapterShot(enemy); enemy.mode = 'burst'; attack.remaining = CHAPTER_BALANCE.caster.interval;
        }
      }
    } else if (enemy.mode === 'dash') {
      this.combatTimer = Math.max(this.combatTimer, 1.1);
      const stepTime = Math.min(dt, attack.remaining);
      const from = { x: enemy.sprite.x, y: enemy.sprite.y };
      const offset = enemy.sprite.height / 2 - 9;
      const step = chapterDashStep(from, attack.direction,
        CHAPTER_BALANCE.dasher.distance / CHAPTER_BALANCE.dasher.duration * stepTime,
        this.chapterAttackObstacles(arena), offset);
      (enemy.sprite.body as Phaser.Physics.Arcade.Body).reset(step.end.x, step.end.y);
      attack.distance += step.distance; attack.remaining = Math.max(0, attack.remaining - stepTime);
      if (!attack.hit) {
        const ally = this.companion?.getAllyTarget();
        const targets = [{ kind: 'player' as const, sprite: this.player }, ...(ally ? [ally] : [])]
          .filter(candidate => !this.chapterSafeCampContains(candidate.sprite)
            && (this.session.state.world.zone !== 'watchtower' || this.chapterTargetInArena(enemy, candidate.sprite))
            && this.canHit(enemy.sprite, candidate.sprite))
          .map(candidate => ({ ...candidate, entry: circleEntryFraction(from, step.end, candidate.sprite, CHAPTER_BALANCE.dasher.width / 2) }))
          .filter((candidate): candidate is typeof candidate & { entry: number } => candidate.entry !== null)
          .sort((a, b) => a.entry - b.entry);
        if (targets[0]) {
          attack.hit = true;
          if (targets[0].kind === 'player') this.hurtPlayer(tuning.damage); else this.hurtCompanion(tuning.damage);
          if (this.deathPending) return;
        }
      }
      if (step.blocked || attack.remaining <= 0 || attack.distance >= CHAPTER_BALANCE.dasher.distance - .01) {
        enemy.warning?.destroy(); enemy.warning = null;
        enemy.mode = 'recovery'; enemy.cooldown = CHAPTER_BALANCE.dasher.recovery;
      }
    } else if (enemy.mode === 'burst') {
      this.combatTimer = Math.max(this.combatTimer, 1.1);
      attack.remaining = Math.max(0, attack.remaining - dt);
      if (attack.remaining <= 0) {
        this.fireChapterShot(enemy); enemy.mode = 'recovery'; enemy.cooldown = CHAPTER_BALANCE.caster.recovery;
      }
    } else if (enemy.mode === 'recovery' && enemy.cooldown > 0) {
      // Recovery is a visible stationary counterattack window.
    } else if (targetInArena && (distance < tuning.detection || enemy.hp < enemy.maxHp)
      && distance < tuning.detection + 90) {
      enemy.mode = 'chase'; this.combatTimer = Math.max(this.combatTimer, 1.1);
      if (distance <= tuning.reach && enemy.cooldown <= 0 && this.canHit(enemy.sprite, target.sprite)) {
        // Arcade integrates chase before Scene.update and applies it to the
        // sprite afterward. Cancel that pending step before locking a warning
        // so the stationary windup and the actual attack share one origin.
        (enemy.sprite.body as Phaser.Physics.Arcade.Body).reset(enemy.sprite.x, enemy.sprite.y);
        enemy.mode = 'telegraph';
        enemy.windup = tuning.windup; enemy.windupDuration = tuning.windup;
        enemy.targetKind = target.kind; enemy.aimX = target.sprite.x; enemy.aimY = target.sprite.y;
        const vector = new Phaser.Math.Vector2(target.sprite.x - enemy.sprite.x, target.sprite.y - enemy.sprite.y).normalize();
        if (!vector.lengthSq()) vector.set(0, 1);
        attack.direction = { x: vector.x, y: vector.y };
        const maximum = enemy.definition.variant === 'dasher' ? CHAPTER_BALANCE.dasher.distance
          : CHAPTER_BALANCE.caster.projectileSpeed * CHAPTER_BALANCE.caster.projectileLife + 16;
        const endpoint = chapterDashStep(enemy.sprite, attack.direction, maximum,
          this.chapterAttackObstacles(arena),
          enemy.definition.variant === 'dasher' ? enemy.sprite.height / 2 - 9 : 0,
          enemy.definition.variant === 'dasher' ? 7 : 3).end;
        enemy.targetX = endpoint.x; enemy.targetY = endpoint.y;
        const width = enemy.definition.variant === 'dasher' ? CHAPTER_BALANCE.dasher.width : CHAPTER_BALANCE.caster.hitRadius * 2;
        const side = { x: -vector.y * width / 2, y: vector.x * width / 2 };
        // This is a ground warning: retain its exact path/timing while drawing
        // below the native actors rather than tinting over their silhouettes.
        enemy.warning = this.add.graphics().setDepth(6).lineStyle(2, 0xffd48a, .95).fillStyle(0xc25455, .35);
        enemy.warning.fillPoints([
          { x: enemy.sprite.x + side.x, y: enemy.sprite.y + side.y },
          { x: endpoint.x + side.x, y: endpoint.y + side.y },
          { x: endpoint.x - side.x, y: endpoint.y - side.y },
          { x: enemy.sprite.x - side.x, y: enemy.sprite.y - side.y },
        ], true).strokePoints([
          { x: enemy.sprite.x + side.x, y: enemy.sprite.y + side.y },
          { x: endpoint.x + side.x, y: endpoint.y + side.y },
          { x: endpoint.x - side.x, y: endpoint.y - side.y },
          { x: enemy.sprite.x - side.x, y: enemy.sprite.y - side.y },
        ], true);
        enemy.warning
          .fillCircle(enemy.sprite.x, enemy.sprite.y, width / 2).strokeCircle(enemy.sprite.x, enemy.sprite.y, width / 2)
          .fillCircle(endpoint.x, endpoint.y, width / 2).strokeCircle(endpoint.x, endpoint.y, width / 2);
      } else {
        const waypoint = this.chaseTarget(enemy, dt, target.sprite);
        const vector = new Phaser.Math.Vector2(waypoint.x - enemy.sprite.x, waypoint.y - enemy.sprite.y).normalize().scale(tuning.speed);
        enemy.sprite.setVelocity(vector.x, vector.y);
      }
    } else {
      enemy.mode = 'idle';
      // Leash only changes pursuit. Rift evidence stays live until E/lifecycle;
      // ordinary tower enemies return to their authored room without quest data.
      const home = { x: enemy.definition.x, y: enemy.definition.y };
      if (Phaser.Math.Distance.Between(enemy.sprite.x, enemy.sprite.y, home.x, home.y) > 5) {
        const offset = enemy.sprite.height / 2 - 9;
        const origin = { x: enemy.sprite.x, y: enemy.sprite.y + offset };
        const path = this.navigation.route(origin, { x: home.x, y: home.y + offset });
        const next = path.find(point => Phaser.Math.Distance.Between(origin.x, origin.y, point.x, point.y) >= 3);
        if (next) {
          const vector = new Phaser.Math.Vector2(next.x - origin.x, next.y - origin.y).normalize().scale(tuning.speed * .6);
          enemy.sprite.setVelocity(vector.x, vector.y);
        }
      }
    }
    enemy.sprite.setDepth(enemy.sprite.y + 40);
    const body = enemy.sprite.body as Phaser.Physics.Arcade.Body;
    const attacking = enemy.mode === 'telegraph' || enemy.mode === 'dash' || enemy.mode === 'burst';
    updateActorVisual(enemy.sprite, this.enemyTextureBase(enemy.definition), this.animationTime, {
      moving: body.velocity.lengthSq() > 1 || enemy.mode === 'dash', attacking,
      attackProgress: enemy.mode === 'telegraph' ? (1 - enemy.windup / enemy.windupDuration) * .5
        : enemy.mode === 'dash' ? .5 + (1 - attack.remaining / CHAPTER_BALANCE.dasher.duration) * .5
          : .5 + (1 - enemy.strikeVisual / .18) * .5,
      hurtRemaining: enemy.hurtVisual,
    });
    if (body.velocity.x) enemy.sprite.setFlipX(body.velocity.x < 0);
    paintEnemyBar(enemy.bar, 28, -20, enemy.hp / enemy.maxHp, 0xd99a5b)
      .setPosition(enemy.sprite.x, enemy.sprite.y).setVisible(enemy.hp < enemy.maxHp || enemy.mode !== 'idle' || distance < 140);
    const name = enemy.definition.variant === 'dasher' ? 'Kẻ lao tro' : 'Kẻ gọi sương';
    // Keep the still silhouette and its ground warning clear. Motion status
    // belongs in help, while the live label describes the actual threat.
    const inRift = this.session.state.world.zone === 'mistlands';
    enemy.labelHomeY = inRift ? enemy.sprite.y + enemy.sprite.height / 2 + 18 : enemy.sprite.y - 33;
    enemy.label?.setOrigin(.5, inRift ? 0 : .5)
      .setPosition(enemy.sprite.x, enemy.labelHomeY)
      .setText(enemy.mode === 'telegraph' ? `${name} · ${enemy.definition.variant === 'dasher' ? 'LAO!' : '2 ĐẠN!'}` : name)
      .setColor(enemy.mode === 'telegraph' ? '#ffd38e' : '#e7dbbe').setVisible(distance < 220 || attacking);
  }

  private fireChapterShot(enemy: EnemyActor): void {
    const ally = this.companion?.getAllyTarget();
    const target = enemy.targetKind === 'companion' ? ally?.sprite : this.player;
    if (!target || !this.chapterTargetInArena(enemy, target)
      || !this.canHit(enemy.sprite, target)
      || segmentBlocked(enemy.sprite, { x: enemy.aimX, y: enemy.aimY }, getZone(this.session.state.world.zone).obstacles, 3)) return;
    const tuning = CHAPTER_BALANCE.caster;
    const arena = this.session.state.world.zone === 'watchtower' ? towerEnemyRoom(enemy.definition) : null;
    this.spawnProjectile(enemy.sprite.x, enemy.sprite.y, enemy.chapterAttack!.direction.x, enemy.chapterAttack!.direction.y,
      tuning.damage, false, tuning.projectileSpeed, { life: tuning.projectileLife, chapter: true, ...(arena ? { arena } : {}) });
  }

  private startAttackVisual(duration: number): void {
    this.attackPose = duration; this.attackPoseDuration = duration;
    this.attackPoseStartedFrame = this.game.loop.frame;
    this.updateAppearance();
  }

  private attack(): void {
    const state = this.session.state;
    if (this.attackTimer > 0 || this.deathPending || this.session.paused || this.transitionPending) return;
    this.attackTimer = state.classId === 'archer' ? BALANCE.archer.attackCooldown
      : state.classId === 'cleric' ? BALANCE.cleric.attackCooldown : BALANCE.attackCooldown;
    if (state.classId === 'civilian') { this.session.notify('Dân thường chưa có đòn chiến đấu. Học Class tại người huấn luyện.'); return; }
    if (state.classId === 'archer' && !state.equipped.archer) { this.session.notify('Hãy trang bị Cung nguyệt trong Hành trang để bắn tên.'); return; }
    if (state.classId === 'cleric' && !state.equipped.cleric) { this.session.notify('Hãy trang bị Pháp ấn nguyệt trong Hành trang để dùng đạn thánh.'); return; }
    const damage = this.playerDamage();
    if (state.classId === 'mage' && state.mp < 2) {
      this.session.notify('Thiếu năng lượng. Dùng thuốc MP bằng R.'); return;
    }
    this.startAttackVisual(.18);
    if (state.classId === 'mage') {
      state.mp -= 2;
      this.spawnProjectile(this.player.x, this.player.y, this.facing.x, this.facing.y, damage, true, 300);
      this.castFlash('arcane');
      this.feedback.play('magic');
    } else if (state.classId === 'cleric') {
      this.spawnProjectile(this.player.x, this.player.y, this.facing.x, this.facing.y,
        damage * BALANCE.cleric.boltDamage, true, BALANCE.cleric.boltSpeed,
        { holy: true, life: BALANCE.cleric.boltLife });
      this.castFlash('holy');
      this.feedback.play('magic');
    } else if (state.classId === 'archer') {
      this.spawnProjectile(this.player.x, this.player.y, this.facing.x, this.facing.y, damage, true, BALANCE.archer.arrowSpeed,
        { arrow: true, life: BALANCE.archer.arrowLife });
      this.castFlash('arrow', .38);
      this.feedback.play('attack');
    } else {
      // Visual-only combo: chained swings (within the window) cycle slash -> cross -> thrust; damage is unchanged.
      this.meleeCombo = this.meleeComboTimer > 0 ? (this.meleeCombo + 1) % 3 : 0;
      this.meleeComboTimer = .75;
      const swing = meleeSwing(this.facing.x, this.facing.y, this.meleeCombo);
      // An upward swing passes behind the body; every other direction is drawn in front.
      // Pivot at the feet for side swings, sliding up to mid-body as the aim turns vertical.
      const slash = this.pixelFx.play(swing.name, this.player.x, this.player.y + 16 - 12 * Math.abs(this.facing.y), { flip: swing.flip, angle: swing.angle,
        extra: swing.extra, depth: this.facing.y < -.55 ? this.player.depth - .5 : 1700 });
      if (!slash) {
        const arc = this.add.graphics().setDepth(1700);
        const angle = this.facing.angle();
        arc.lineStyle(4, 0xe4d4a0, .9).beginPath().arc(this.player.x, this.player.y, 42, angle - .9, angle + .9).strokePath();
        this.tweens.add({ targets: arc, alpha: 0, duration: 150, onComplete: () => arc.destroy() });
      }
      let connected = false;
      for (const enemy of this.enemies) {
        if (enemy.mode === 'dead') continue;
        const vector = new Phaser.Math.Vector2(enemy.sprite.x - this.player.x, enemy.sprite.y - this.player.y);
        if (vector.length() < 62 && vector.normalize().dot(this.facing) > -.1 && this.canHit(this.player, enemy.sprite)) {
          this.hurtEnemy(enemy, damage); connected = true;
        }
      }
      if (connected && slash) { slash.hold(swing.stop); this.shake(swing.shake.duration, swing.shake.intensity); }
      this.feedback.play('attack');
    }
    this.session.changed();
  }

  /** The player's fighting style for effects, or null for a civilian. */
  private classStyle(): FxStyle | null {
    switch (this.session.state.classId) {
      case 'swordsman': return 'blade';
      case 'mage': return 'arcane';
      case 'archer': return 'arrow';
      case 'cleric': return 'holy';
      default: return null;
    }
  }

  /** A burst of class-coloured sparks at the hand / bow / focus as a shot or spell leaves it. */
  private castFlash(style: FxStyle, scale = .45): void {
    const { flip, angle } = aimAlong(this.facing.x, this.facing.y);
    this.pixelFx.play('hit', this.player.x + this.facing.x * 14, this.player.y + 6 + this.facing.y * 10,
      { flip, angle, scale, extra: styleOptions(style), depth: this.facing.y < -.55 ? this.player.depth - .5 : 1700 });
  }

  private skill(index: number): void {
    const state = this.session.state;
    if (this.deathPending || this.session.paused || this.transitionPending) return;
    if (index !== 0 && index !== 1) return;
    if (state.classId === 'cleric') { this.clericSkill(index); return; }
    if (state.classId === 'civilian') { this.session.notify('Học một Class để mở kỹ năng.'); return; }
    if (state.classId === 'archer' && !state.equipped.archer) { this.session.notify('Hãy trang bị Cung nguyệt trong Hành trang để dùng kỹ năng.'); return; }
    const tuning = state.classId === 'archer'
      ? index === 0 ? BALANCE.archer.primary : BALANCE.archer.secondary
      : index === 0 ? BALANCE.skills.primary : BALANCE.skills.secondary;
    if (this.skillTimers[index] > 0) { this.session.notify(`Kỹ năng hồi lại sau ${Math.ceil(this.skillTimers[index])}s.`); return; }
    if (state.mp < tuning.mp) { this.session.notify('Không đủ năng lượng cho kỹ năng.'); return; }
    if (state.classId === 'archer' && index === 1 && (this.dodgeTimer > 0 || this.retreatTimer > 0)) {
      this.session.notify('Chờ kết thúc động tác né trước khi dùng Thoái tiễn.'); return;
    }
    state.mp -= tuning.mp; this.skillTimers[index] = tuning.cooldown;
    const damage = this.playerDamage() * (index === 0 ? 1.8 : 2.4);
    if (state.classId === 'archer') {
      if (!this.facing.lengthSq()) this.facing.set(0, 1);
      const arrow = index === 0 ? BALANCE.archer.primary : BALANCE.archer.secondary;
      this.spawnProjectile(this.player.x, this.player.y, this.facing.x, this.facing.y,
        this.playerDamage() * arrow.damage, true, arrow.speed,
        { arrow: true, life: arrow.life, pierce: index === 0 ? BALANCE.archer.primary.pierce : 1 });
      this.castFlash('arrow', .5);
      if (index === 0) {
        // Piercing shot: a long leaf-green streak along the aim, drawn like the swordsman's thrust.
        const { flip, angle } = aimAlong(this.facing.x, this.facing.y);
        this.pixelFx.play('thrust', this.player.x, this.player.y + 16 - 12 * Math.abs(this.facing.y),
          { flip, angle, extra: styleOptions('arrow', { reach: 72 }), depth: this.facing.y < -.55 ? this.player.depth - .5 : 1700 });
      } else {
        this.pixelFx.play('dust', this.player.x, this.player.y + 16, { scale: .4, depth: this.player.depth - 1 });
      }
      if (index === 1) {
        this.retreatDirection.copy(this.facing).negate();
        this.retreatTimer = BALANCE.archer.secondary.retreatDuration;
        this.player.setVelocity(this.retreatDirection.x * BALANCE.archer.secondary.retreatSpeed,
          this.retreatDirection.y * BALANCE.archer.secondary.retreatSpeed);
        this.feedback.play('dodge');
      }
    } else if (state.classId === 'mage' && index === 0) {
      for (const angle of [-.18, 0, .18]) {
        const vector = this.facing.clone().rotate(angle);
        this.spawnProjectile(this.player.x, this.player.y, vector.x, vector.y, damage * .65, true, 340);
      }
      this.castFlash('arcane', .55);
      this.pixelFx.play('arcaneCircle', this.player.x, this.player.y + 16, { scale: .3, depth: this.player.depth - 1 });
    } else {
      const radius = index === 0 ? 78 : 112, mage = state.classId === 'mage';
      // Mage: a rune circle flares and bursts. Swordsman: a moonlit spin (1) or a ground slam with rolling dust (2).
      const played = mage
        ? this.pixelFx.play('arcane', this.player.x, this.player.y + 16, { scale: radius / 96 })
        : index === 0
          ? this.pixelFx.play('spin', this.player.x, this.player.y + 16, { scale: radius / 100, extra: styleOptions('blade'), depth: 1700 })
          : this.pixelFx.play('slam', this.player.x, this.player.y + 16, { scale: radius / 130, extra: styleOptions('blade') });
      if (played && mage) this.pixelFx.play('arcaneCircle', this.player.x, this.player.y + 16, { scale: radius / 130, depth: this.player.depth - 1 });
      if (played && !mage && index === 1) {
        this.pixelFx.play('dust', this.player.x, this.player.y + 16, { scale: radius / 88, depth: this.player.depth - 1 });
        this.shake(140, .004);
      }
      if (!played) this.particle(this.player.x, this.player.y, mage ? 0xa78dce : 0xddc283, radius);
      for (const enemy of this.enemies) {
        if (enemy.mode !== 'dead' && Phaser.Math.Distance.Between(this.player.x, this.player.y, enemy.sprite.x, enemy.sprite.y) <= radius
          && this.canHit(this.player, enemy.sprite)) this.hurtEnemy(enemy, damage, mage ? 'arcane' : 'blade');
      }
    }
    this.startAttackVisual(.22);
    this.feedback.play(state.classId === 'mage' ? 'magic' : 'attack');
    this.session.changed();
  }

  private clericSkill(index: 0 | 1): void {
    const state = this.session.state;
    if (state.hp <= 0 || state.classId !== 'cleric') return;
    if (state.equipped.cleric !== 'focus') {
      this.session.notify('Hãy trang bị Pháp ấn nguyệt trong Hành trang để dùng kỹ năng.'); return;
    }
    const tuning = index === 0 ? BALANCE.cleric.primary : BALANCE.cleric.secondary;
    if (this.skillTimers[index] > 0) { this.session.notify(`Kỹ năng hồi lại sau ${Math.ceil(this.skillTimers[index])}s.`); return; }
    if (state.mp < tuning.mp) { this.session.notify('Không đủ năng lượng cho kỹ năng.'); return; }
    if (index === 0) {
      // V02-03 has a single valid healing target: the living player. A later
      // companion slice can reuse the capped helper without adding revival.
      const healed = healedLivingHp(state.hp, maxHp(state), BALANCE.cleric.primary.heal);
      if (healed === null || healed === state.hp) { this.session.notify('HP đã đầy hoặc không có mục tiêu hồi phục hợp lệ.'); return; }
      const amount = healed - state.hp;
      state.hp = healed;
      this.floating(this.player.x, this.player.y - 20, `+${amount}`, '#b8ddb3');
      this.pixelFx.play('heal', this.player.x, this.player.y + 16, { scale: .45, depth: this.player.depth - 1 });
      this.pixelFx.play('healBody', this.player.x, this.player.y + 16,
        { scale: .6, extra: styleOptions('holy'), follow: { target: this.player, dy: 16 } });
      if (!this.clericSpellVisuals?.heal(this.player)) this.particle(this.player.x, this.player.y, 0xb8ddb3, 38);
    } else {
      if (this.clericArea) return;
      if (!this.facing.lengthSq()) this.facing.set(0, 1);
      const origin = { x: this.player.x, y: this.player.y };
      const zone = getZone(state.world.zone), spell = BALANCE.cleric.secondary;
      const center = {
        x: Phaser.Math.Clamp(origin.x + this.facing.x * spell.range, 18, zone.width - 18),
        y: Phaser.Math.Clamp(origin.y + this.facing.y * spell.range, 18, zone.height - 18),
      };
      if (segmentBlocked(origin, center, zone.obstacles, 3)) {
        this.session.notify('Vật cản che vị trí đặt Nguyệt phán. Hãy đổi hướng ngắm.'); return;
      }
      this.clericArea = { origin, center, zone: state.world.zone, remaining: spell.delay,
        damage: this.playerDamage() * spell.damage, warning: this.add.graphics().setDepth(1450),
        seal: this.clericSpellVisuals?.seal(center.x, center.y),
        rune: this.pixelFx.play('runeCircle', center.x, center.y + spell.radius * .25,
          { scale: spell.radius / 60, alpha: .85, extra: styleOptions('holy'), depth: 1451 }) };
      // Smite's bolt lands 0.54 s in; start it so the strike meets the delayed damage.
      const pending = this.clericArea;
      this.time.delayedCall(Math.max(0, (spell.delay - .54) * 1000), () => {
        if (this.clericArea === pending) this.pixelFx.play('smite', center.x, center.y, { scale: spell.radius / 90 });
      });
      this.paintClericArea();
      this.combatTimer = Math.max(this.combatTimer, BALANCE.combatGrace);
      this.session.inCombat = true;
    }
    state.mp -= tuning.mp; this.skillTimers[index] = tuning.cooldown;
    this.startAttackVisual(.22);
    this.feedback.play('magic'); this.session.changed();
  }

  private paintClericArea(): void {
    const area = this.clericArea;
    if (!area) return;
    const spell = BALANCE.cleric.secondary, progress = 1 - area.remaining / spell.delay;
    area.seal?.setAlpha(.3 + progress * .25);
    area.warning.clear().fillStyle(0xe3d7b5, .12 + progress * .12)
      .fillCircle(area.center.x, area.center.y, spell.radius)
      .lineStyle(2, 0xd6ac59, .9).strokeCircle(area.center.x, area.center.y, spell.radius)
      .lineStyle(2, 0xe3d7b5, .8).strokeCircle(area.center.x, area.center.y, 6 + progress * (spell.radius - 6));
  }

  private clearClericArea(): void {
    this.clericArea?.seal?.destroy();
    this.clericArea?.rune?.stop();
    this.clericArea?.warning.destroy(); this.clericArea = null;
  }

  private updateClericArea(dt: number): void {
    const area = this.clericArea;
    if (!area) return;
    const state = this.session.state;
    if (state.hp <= 0 || this.deathPending || this.transitionPending || area.zone !== state.world.zone
      || state.classId !== 'cleric' || state.equipped.cleric !== 'focus') { this.clearClericArea(); return; }
    area.remaining = Math.max(0, area.remaining - dt);
    this.paintClericArea();
    if (area.remaining > 0) return;
    // Remove the pending cast before applying damage: one resolution, even
    // when a kill changes quests/level or causes a UI refresh in hurtEnemy.
    this.clearClericArea();
    if (!this.clericSpellVisuals?.judgment(area.center.x, area.center.y))
      this.particle(area.center.x, area.center.y, 0xe3d7b5, BALANCE.cleric.secondary.radius);
    this.pixelFx.play('feathers', area.center.x, area.center.y - 10, { scale: .4, extra: styleOptions('holy') });
    const obstacles = getZone(area.zone).obstacles;
    for (const enemy of this.enemies) {
      if (enemy.mode === 'dead' || enemy.hp <= 0) continue;
      if (Phaser.Math.Distance.Between(area.center.x, area.center.y, enemy.sprite.x, enemy.sprite.y) <= BALANCE.cleric.secondary.radius
        && !segmentBlocked(area.center, enemy.sprite, obstacles) && !segmentBlocked(area.origin, enemy.sprite, obstacles)) {
        this.hurtEnemy(enemy, area.damage, 'holy');
      }
    }
    this.session.changed();
  }

  private playerDamage(): number {
    const state = this.session.state;
    const base = 8 + state.level * 2 + (state.classId === 'civilian' ? 0 : equippedPower(state, state.classId));
    const multiplier = damageMultiplier(state);
    return multiplier === 1 ? base : Math.round(base * multiplier);
  }

  private spawnProjectile(x: number, y: number, dx: number, dy: number, damage: number, friendly: boolean, speed: number,
    options: { arrow?: boolean; holy?: boolean; pierce?: number; life?: number; chapter?: boolean; arena?: RectDefinition; weaver?: boolean } = {}): void {
    const vector = new Phaser.Math.Vector2(dx, dy).normalize();
    const swept = options.arrow || options.holy;
    if (swept && !vector.lengthSq()) vector.set(0, 1);
    const start = { x: x + vector.x * 16, y: y + vector.y * 16 };
    if ((swept || options.chapter) && segmentBlocked({ x, y }, start,
      options.chapter ? this.chapterAttackObstacles(options.arena) : getZone(this.session.state.world.zone).obstacles, 3)) return;
    const sprite = this.physics.add.image(start.x, start.y, options.arrow ? 'arrow' : 'projectile');
    // Arrows and holy bolts resolve wall/target contacts in their swept segment.
    // Keep the existing physics collider for Mage and hostile projectiles.
    if (!swept && !options.chapter) this.projectiles.add(sprite);
    sprite.setVelocity(vector.x * speed, vector.y * speed).setTint(friendly ? 0xe5bf91 : 0xd29be6).setDepth(1500);
    // New fan movement consumes game dt exactly once, including its final
    // partial lifetime step. Its physics velocity remains available to probes.
    if (options.weaver) (sprite.body as Phaser.Physics.Arcade.Body).moves = false;
    if (options.arrow) {
      sprite.setRotation(vector.angle());
      (sprite.body as Phaser.Physics.Arcade.Body).setSize(6, 6).setOffset(5, 0);
    } else if (options.holy) {
      // The 16px visual is centered over the original 12px physics body.
      // Swept wall/target contacts still use the unchanged start/end points.
      applyHolyBoltArt(sprite, 0);
    }
    this.shots.push({ sprite, damage, friendly, life: options.life ?? (friendly ? 1.25 : 2.4),
      ...(options.chapter ? { chapter: true, previous: start } : {}),
      ...(options.weaver ? { weaver: true } : {}),
      ...(options.arena ? { arena: options.arena } : {}),
      ...(swept ? { arrow: options.arrow, holy: options.holy, remainingHits: options.pierce ?? 1, hitTargets: new Set<EnemyActor>(), previous: start,
        ...(options.holy ? { visualElapsed: 0 } : {}) } : {}) });
  }

  private updateProjectiles(dt: number): void {
    this.shots = this.shots.filter(shot => {
      if (!shot.sprite.active) return false;
      if (shot.holy) {
        shot.visualElapsed = (shot.visualElapsed ?? 0) + dt;
        applyHolyBoltArt(shot.sprite, shot.visualElapsed);
      }
      if (shot.weaver && shot.previous) {
        const body = shot.sprite.body as Phaser.Physics.Arcade.Body;
        const vx = body.velocity.x, vy = body.velocity.y, stepTime = Math.min(dt, shot.life);
        const from = shot.previous, end = { x: from.x + vx * stepTime, y: from.y + vy * stepTime };
        const obstacles = this.chapterAttackObstacles(shot.arena);
        const wall = firstWallFraction(from, end, obstacles, 3);
        const to = wall === null ? end : { x: from.x + (end.x - from.x) * wall, y: from.y + (end.y - from.y) * wall };
        const ally = this.companion?.getAllyTarget();
        const candidates = [{ kind: 'player' as const, sprite: this.player }, ...(ally ? [ally] : [])]
          .filter(target => !shot.arena || towerRoomContains(shot.arena, target.sprite))
          .map(target => ({ ...target, entry: circleEntryFraction(from, to, target.sprite, WEAVER_BALANCE.fan.hitRadius) }))
          .filter((target): target is typeof target & { entry: number } => target.entry !== null
            && !segmentBlocked(from, target.sprite, obstacles, 0)).sort((a, b) => a.entry - b.entry);
        shot.life = Math.max(0, shot.life - stepTime);
        body.reset(to.x, to.y); shot.sprite.setVelocity(vx, vy);
        if (wall !== 0 && candidates[0]) {
          if (candidates[0].kind === 'player') this.hurtPlayer(shot.damage); else this.hurtCompanion(shot.damage);
          shot.sprite.destroy(); return false;
        }
        if (wall !== null || shot.life <= 0) { shot.sprite.destroy(); return false; }
        shot.previous = to; return true;
      }
      shot.life -= dt;
      if (shot.life <= 0) { shot.sprite.destroy(); return false; }
      if (shot.chapter && shot.previous) {
        const from = shot.previous, end = { x: shot.sprite.x, y: shot.sprite.y };
        const obstacles = this.chapterAttackObstacles(shot.arena);
        const wall = firstWallFraction(from, end, obstacles, 3);
        const to = wall === null ? end : { x: from.x + (end.x - from.x) * wall, y: from.y + (end.y - from.y) * wall };
        const ally = this.companion?.getAllyTarget();
        const candidates = [{ kind: 'player' as const, sprite: this.player }, ...(ally ? [ally] : [])]
          .map(target => ({ ...target, entry: circleEntryFraction(from, to, target.sprite, CHAPTER_BALANCE.caster.hitRadius) }))
          .filter((target): target is typeof target & { entry: number } => target.entry !== null
            && !segmentBlocked(from, target.sprite, obstacles, 0)).sort((a, b) => a.entry - b.entry);
        if (wall !== 0 && candidates[0]) {
          if (candidates[0].kind === 'player') this.hurtPlayer(shot.damage); else this.hurtCompanion(shot.damage);
          shot.sprite.destroy(); return false;
        }
        if (wall !== null) { shot.sprite.destroy(); return false; }
        shot.previous = to; return true;
      }
      if ((shot.arrow || shot.holy) && shot.previous) {
        const from = shot.previous, end = { x: shot.sprite.x, y: shot.sprite.y };
        const obstacles = getZone(this.session.state.world.zone).obstacles;
        const wall = firstWallFraction(from, end, obstacles);
        if (wall === 0) { shot.sprite.destroy(); return false; }
        const to = wall === null ? end : { x: from.x + (end.x - from.x) * wall, y: from.y + (end.y - from.y) * wall };
        const targets = this.enemies.filter(enemy => enemy.mode !== 'dead' && !shot.hitTargets!.has(enemy))
          .map(enemy => {
            const entry = circleEntryFraction(from, to, enemy.sprite, enemy.definition.kind === 'boss' ? 27 : 18);
            return { enemy, entry, distance: Math.hypot(enemy.sprite.x - from.x, enemy.sprite.y - from.y) };
          }).filter((hit): hit is typeof hit & { entry: number } => hit.entry !== null && !segmentBlocked(from, hit.enemy.sprite, obstacles))
          .sort((a, b) => a.entry - b.entry || a.distance - b.distance);
        for (const { enemy } of targets) {
          shot.hitTargets!.add(enemy); this.hurtEnemy(enemy, shot.damage, shot.holy ? 'holy' : 'arrow');
          shot.remainingHits! -= 1;
          if (shot.remainingHits! <= 0) { shot.sprite.destroy(); return false; }
        }
        if (wall !== null) { shot.sprite.setPosition(to.x, to.y); shot.sprite.destroy(); return false; }
        shot.previous = to;
        return true;
      }
      if (shot.friendly) {
        for (const enemy of this.enemies) {
          if (enemy.mode !== 'dead' && Phaser.Math.Distance.Between(shot.sprite.x, shot.sprite.y, enemy.sprite.x, enemy.sprite.y) < (enemy.definition.kind === 'boss' ? 27 : 18)) {
            this.hurtEnemy(enemy, shot.damage, 'arcane'); shot.sprite.destroy(); return false;
          }
        }
      } else {
        const ally = this.companion?.getAllyTarget();
        const playerDistance = Phaser.Math.Distance.Between(shot.sprite.x, shot.sprite.y, this.player.x, this.player.y);
        const allyDistance = ally ? Phaser.Math.Distance.Between(shot.sprite.x, shot.sprite.y, ally.sprite.x, ally.sprite.y) : Infinity;
        if (ally && allyDistance < 17 && allyDistance < playerDistance) {
          this.hurtCompanion(shot.damage); shot.sprite.destroy(); return false;
        }
        if (playerDistance < 17) { this.hurtPlayer(shot.damage); shot.sprite.destroy(); return false; }
      }
      return true;
    });
  }

  /** `style` only picks the impact effect (blade, arrow, arcane, holy or the guard's shield bash). */
  private hurtEnemy(enemy: EnemyActor, damage: number, style: FxStyle = 'blade'): void {
    if (enemy.mode === 'dead') return;
    enemy.hp -= Math.round(damage); this.combatTimer = BALANCE.combatGrace;
    enemy.hurtVisual = ACTOR_VISUAL_TIMING.hurt;
    this.floating(enemy.sprite.x, enemy.sprite.y - 16, `-${Math.round(damage)}`, '#eee0b0');
    this.atmosphere.impact(enemy.sprite.x, enemy.sprite.y - 4, IMPACT_SPARK[style], enemy.definition.kind === 'boss' ? 12 : 8);
    const impact = impactFx(style, enemy.definition.kind === 'boss');
    this.pixelFx.play(impact.name, enemy.sprite.x, enemy.sprite.y + 10,
      { flip: enemy.sprite.x < this.player.x, scale: impact.scale, extra: impact.extra });
    this.feedback.play('hit');
    this.hitFlash(enemy);
    if (enemy.hp > 0) return;
    // Close the damage gate before UI/audio callbacks can re-enter this code.
    this.hideEnemy(enemy, true);
    this.atmosphere.dissolve(enemy.sprite.x, enemy.sprite.y, enemy.definition.kind === 'wraith' ? 0xb9a4ff : 0xcfe6d8,
      enemy.definition.kind === 'boss' ? 36 : 16);
    this.pixelFx.play(enemy.definition.kind === 'boss' ? 'bossDeath' : 'poof', enemy.sprite.x, enemy.sprite.y + 14,
      { scale: enemy.definition.kind === 'boss' ? 1 : .6, depth: 1650 });
    if (enemy.definition.kind === 'boss') { this.atmosphere.impact(enemy.sprite.x, enemy.sprite.y - 10, 0xffe9b8, 28); this.shake(260, .006); }
    enemy.respawn = BALANCE.enemyRespawn;
    const state = this.session.state;
    const oldLevel = state.level;
    gainXp(state, sceneEnemyTuning(enemy.definition).xp);
    state.progress.kills += 1;
    recordPveKill(state, enemy.definition.id, enemy.definition.variant);
    recordMarshKill(state, enemy.definition.variant);
    const copperAmount = enemy.definition.kind === 'boss' ? 35 : 3;
    const copperReward = creditCopper(state, copperAmount);
    // Marsh creatures leave Vảy Đầm (a leechling only sometimes) instead of herb/fang.
    const itemId: ItemId | null = isMarshEnemy(enemy.definition)
      ? marshDropsScale(enemy.definition.variant, Math.random()) ? 'marsh-scale' : null
      : isLeechMother(enemy.definition) ? 'still-shard'
      : enemy.definition.kind === 'boss' ? 'moon-shard' : enemy.definition.kind === 'wolf' ? 'fang' : 'herb';
    if (itemId) {
      const drop = this.add.sprite(enemy.sprite.x, enemy.sprite.y, 'drop').setDepth(enemy.sprite.y + 10);
      this.atmosphere.trackAura(drop, 30, () => 0xbfe6ff, .7);
      this.loot.push({ kind: 'item', sprite: drop, itemId, quantity: 1, warned: false });
    }
    if (!copperReward.ok) this.dropCopper(enemy.sprite.x, enemy.sprite.y, copperAmount);
    if (isChapterEnemy(enemy.definition)) {
      this.chapterEncounter.defeatedEnemy(enemy.definition.id);
      const event = this.chapterEncounter.snapshot();
      if (event.activeRift && this.chapterEncounter.canClose(event.activeRift)) {
        this.session.notify('Cả hai kẻ canh giữ đã tan. Thoát giao tranh rồi E tại khe để khép; khe chưa được ghi vào hành trình.', 'success');
      }
    } else if (enemy.definition.eventEnemy) {
      state.progress.sealKills = Math.min(3, state.progress.sealKills + 1);
      if (state.progress.sealKills >= 3) {
        this.session.notify('Ba linh thể đã tan biến. Tương tác phong ấn bằng E để khép vết nứt.', 'success');
      }
    }
    if (enemy.definition.kind === 'boss') {
      if (isWeaver(enemy.definition)) recordChapterBossDefeat(state, enemy.definition.id);
      else if (isLeechMother(enemy.definition)) recordMarshBossDefeat(state, enemy.definition.id);
      else if (enemy.definition.variant !== 'eclipse') state.progress.bossDefeated = true;
      this.session.notify(isLeechMother(enemy.definition)
        ? `Bạn đã hạ ${bossName(enemy.definition)}! Trở về Bến Lau báo người chài.`
        : `Bạn đã hạ ${bossName(enemy.definition)}! Trở về thị trấn và nộp nhiệm vụ cho trưởng làng.`, 'success');
      this.feedback.play('quest');
    }
    if (state.level > oldLevel) {
      this.pixelFx.play('levelUp', this.player.x, this.player.y + 16, { depth: 1750 });
      this.feedback.play('level'); this.session.notify(`Lên cấp ${state.level}! Giới hạn HP và MP tăng lên.`, 'success'); }
    updateQuests(state); this.session.changed();
    if (!copperReward.ok) this.session.notify(`Ví Đồng đã đầy. ${copperAmount} Đồng rơi tại chỗ; tiền chưa nhặt không giữ khi rời khu, hồi sinh hoặc tải lại.`, 'info');
  }

  private hideEnemy(enemy: EnemyActor, animateDeath = false): void {
    enemy.mode = 'dead';
    // Rewards and combat removal happen immediately. Only the disabled-body
    // visual lasts another .4 game seconds; pausing freezes its progression.
    const base = this.enemyTextureBase(enemy.definition);
    const showDeath = animateDeath && (isChapterEnemyMotionBase(base)
      ? chapterEnemyMotionAvailable(base, key => this.textures.exists(key))
      : this.textures.exists(`${enemy.definition.kind === 'boss' && enemy.phase === 2 ? `${base}-phase2` : base}-death1`));
    enemy.deathVisual = showDeath ? 0 : null;
    this.tweens.killTweensOf(enemy.sprite);
    enemy.sprite.setVelocity(0).setAlpha(1).disableBody(!showDeath, !showDeath);
    if (showDeath) updateActorVisual(enemy.sprite, base, this.animationTime, { deathElapsed: 0, phase: enemy.phase === 2 ? 2 : 1 });
    enemy.bar.clear(); enemy.label?.setVisible(false);
    enemy.warning?.destroy(); enemy.warning = null;
    if (isWeaver(enemy.definition)) {
      if (enemy.weaverAttack) enemy.weaverAttack.remaining = 0;
      for (const shot of this.shots) if (shot.weaver && shot.sprite.active) shot.sprite.destroy();
    }
  }

  private hurtPlayer(damage: number): void {
    if (this.invulnerable > 0 || this.deathPending) return;
    const state = this.session.state;
    const armor = equippedPower(state, 'armor');
    const taken = takenMultiplier(state);
    const total = Math.max(1, taken === 1 ? damage - armor : Math.round((damage - armor) * taken));
    state.hp = Math.max(0, state.hp - total);
    this.hurtPose = .24;
    this.invulnerable = BALANCE.invulnerabilityAfterHit; this.combatTimer = BALANCE.combatGrace;
    this.floating(this.player.x, this.player.y - 20, `-${total}`, '#eea295');
    this.atmosphere.impact(this.player.x, this.player.y - 6, 0xff8f7a, 7);
    this.pixelFx.play('hurt', this.player.x, this.player.y + 14, { scale: .6 });
    this.feedback.play('hurt'); this.shake(90, .003);
    this.session.changed();
    if (state.hp > 0) { this.updateAppearance(); return; }
    this.deathPending = true;
    this.resetChapterEncounter();
    this.playerGround.setVisible(false);
    dismissCompanion(state, 'Hộ vệ kết thúc chuyến khi bạn bị hạ gục.');
    this.companion?.destroy(); this.companion = null;
    this.clearClericArea();
    this.clericSpellVisuals?.destroy();
    this.deathElapsed = 0; this.updateAppearance();
    this.player.setVelocity(0); this.cameras.main.fadeOut(300, 12, 14, 23);
    this.time.delayedCall(350, () => {
      respawn(state);
      this.session.inCombat = false;
      this.session.notify('Bạn hồi sinh tại checkpoint. Vật phẩm, cấp và tiến độ được giữ nguyên.', 'info');
      this.scene.restart();
    });
  }

  private dropCopper(x: number, y: number, quantity: number): void {
    // Uncollected currency has the same scene-local lifetime as item drops.
    // Never clamp the owned wallet or turn overflow into another denomination.
    const sprite = this.add.sprite(x, y, 'drop').setTint(0xe5bd65).setDepth(y + 10);
    this.atmosphere.trackAura(sprite, 26, () => 0xffd27a, .6);
    const label = this.add.text(x, y - 16, `${quantity} Đồng`, {
      fontFamily: 'Segoe UI, sans-serif', fontSize: '11px', fontStyle: 'bold',
      color: '#f1d48a', stroke: '#111f19', strokeThickness: 3,
    }).setResolution(2).setOrigin(.5, 1).setDepth(y + 11);
    this.loot.push({ kind: 'copper', sprite, label, quantity, warned: false });
  }

  private collectLoot(): void {
    this.loot = this.loot.filter(loot => {
      if (Phaser.Math.Distance.Between(loot.sprite.x, loot.sprite.y, this.player.x, this.player.y) > 25) return true;
      const result = loot.kind === 'copper'
        ? creditCopper(this.session.state, loot.quantity)
        : addItem(this.session.state, loot.itemId, loot.quantity);
      if (!result.ok) {
        if (!loot.warned) {
          this.session.notify(loot.kind === 'copper'
            ? 'Ví Đồng đã đầy. Tiền vẫn dưới đất trong khu hiện tại; không giữ khi rời khu, hồi sinh hoặc tải lại.'
            : 'Túi đầy. Vật phẩm vẫn ở dưới đất.', 'info');
          loot.warned = true;
        }
        return true;
      }
      this.session.notify(loot.kind === 'copper' ? `Nhặt ${loot.quantity} Đồng` : `Nhặt ${ITEMS[loot.itemId].name}`, 'success');
      if (loot.kind === 'copper') loot.label.destroy();
      // A picked-up material can complete a "show me N" objective (Q6).
      if (loot.kind === 'item') updateQuests(this.session.state);
      this.feedback.play('pickup'); loot.sprite.destroy(); this.session.changed();
      return false;
    });
  }

  /** Records discovery at the current position now instead of at the next
   * 0.25s fog tick, so a save made right after moving includes it and a
   * later save from the same spot (e.g. on page unload) records nothing new. */
  syncDiscovery(): void {
    if (this.transitionPending || !this.player?.active || !(this.sys.isActive() || this.sys.isPaused())) return;
    this.revealMap();
  }

  private revealMap(): void {
    const state = this.session.state;
    const zone = getZone(state.world.zone);
    const column = Math.floor(this.player.x / 32); const row = Math.floor(this.player.y / 32);
    let cache = this.revealCache;
    const source = state.world.discovered[state.world.zone];
    if (!cache || cache.atmosphere !== this.atmosphere || cache.zone !== state.world.zone || cache.source !== source
      || source.length !== cache.cells.size) {
      cache = this.revealCache = { atmosphere: this.atmosphere, zone: state.world.zone, source, cells: new Set(source), column: NaN, row: NaN };
    } else if (cache.column === column && cache.row === row) return;
    cache.column = column; cache.row = row;
    const discovered = cache.cells, before = discovered.size;
    for (let y = row - 4; y <= row + 4; y++) {
      for (let x = column - 4; x <= column + 4; x++) {
        if (x >= 0 && y >= 0 && x < zone.width / 32 && y < zone.height / 32 && Math.hypot(x - column, y - row) <= 4.6) discovered.add(`${x},${y}`);
      }
    }
    // Same insertion-ordered array as before; replaced only when a cell is new.
    if (discovered.size !== before || source.length !== discovered.size) {
      cache.source = state.world.discovered[state.world.zone] = [...discovered];
    }
    // The Graphics stays as the scene's fog handle; the soft canvas layer draws it.
    this.fog.clear();
    this.atmosphere.paintFog(discovered);
  }

  private updateNpcSchedule(): void {
    const time = this.session.state.world.elapsedSeconds % BALANCE.dayLength;
    const night = time >= BALANCE.dayLength * .65;
    this.dusk.setAlpha(this.session.state.world.zone === 'dungeon' || this.session.state.world.zone === 'watchtower'
      || this.session.state.world.zone === 'mudcave' ? .04 : night ? .18 : 0);
    const period = night ? 'night' : 'day';
    if (this.lastDayPeriod === period) return;
    this.lastDayPeriod = period;
    for (const actor of this.actors) {
      if (actor.definition.kind !== 'npc') continue;
      const definition = actor.definition;
      const x = night ? definition.nightX ?? definition.x : definition.x;
      const y = night ? definition.nightY ?? definition.y : definition.y;
      actor.sprite.setPosition(x, y).setDepth(y + 1);
      actor.label.setPosition(x, y - 25);
    }
  }

  private updateAppearance(): void {
    const texture = this.playerTexture();
    if (texture !== this.lastTexture) { this.player.setTexture(texture); this.lastTexture = texture; }
  }

  private playerTexture(): string {
    const state = this.session.state;
    const armed = state.classId !== 'civilian' && Boolean(state.equipped[state.classId]);
    const direction = Math.abs(this.facing.x) > Math.abs(this.facing.y) ? this.facing.x < 0 ? 'left' : 'right' : this.facing.y < 0 ? 'up' : 'down';
    const moving = this.player?.body && (this.player.body as Phaser.Physics.Arcade.Body).velocity.lengthSq() > 1;
    const pose = playerAnimationPose({ time: this.animationTime, moving: Boolean(moving),
      attackRemaining: this.attackPose, attackDuration: this.attackPoseDuration, hurtRemaining: this.hurtPose,
      dodgeRemaining: Math.max(this.dodgeTimer, this.retreatTimer),
      dodgeDuration: this.retreatTimer > 0 ? BALANCE.archer.secondary.retreatDuration : BALANCE.dodgeDuration, deathElapsed: this.deathElapsed });
    return generatePlayerTexture(this, state.character, state.classId, armorAppearanceId(state.equipped.armor), armed, direction, pose);
  }

  private floating(x: number, y: number, text: string, color: string): void {
    if (!this.settings.showDamageNumbers) return;
    // Depth 1905: above the night overlay (1900) and FX, below fog (2000).
    const label = this.add.text(x, y, text, { fontFamily: 'Segoe UI, sans-serif', fontSize: '13px', fontStyle: 'bold', color, stroke: '#111f19', strokeThickness: 3 }).setResolution(2).setOrigin(.5).setDepth(1905);
    // Pop then drift: same 650 ms lifetime and single tween as before.
    if (!this.reducedMotion) label.setScale(1.35);
    this.tweens.add({ targets: label, y: y - 24, alpha: 0, scale: 1, duration: 650, ease: 'Cubic.easeOut', onComplete: () => label.destroy() });
  }

  /** White silhouette for ~70 ms on a hit. Restores the phase-two tint the
   * Boss/Weaver owns; never touches alpha, scale or the physics body. */
  private hitFlash(enemy: EnemyActor): void {
    const sprite = enemy.sprite;
    this.flashTimers.get(sprite)?.remove(false);
    sprite.setTintFill(0xffffff);
    this.flashTimers.set(sprite, this.time.delayedCall(70, () => {
      this.flashTimers.delete(sprite);
      // Restore even when the enemy died mid-flash (body disabled, inactive):
      // a respawn re-enables the same sprite and must not come back white.
      if (!sprite.scene) return;
      if (enemy.phase === 2 && enemy.definition.kind === 'boss') sprite.setTint(0xcbb5ff);
      else if (enemy.definition.variant === 'leechling' || enemy.definition.variant === 'reedstalker') sprite.setTint(MARSH_ENEMY_TINT[enemy.definition.variant]);
      else if (isLeechMother(enemy.definition)) sprite.setTint(LEECH_MOTHER_TINT);
      else sprite.clearTint();
    }));
  }

  private particle(x: number, y: number, color: number, radius: number): void {
    const circle = this.add.circle(x, y, radius * .25, color, .25).setStrokeStyle(2, color, .8).setDepth(1500);
    this.tweens.add({ targets: circle, radius, alpha: 0, duration: 380, onComplete: () => circle.destroy() });
  }

  getMarshEnemies() {
    return this.enemies.filter(enemy => isMarshEnemy(enemy.definition)).map(enemy => ({
      id: enemy.definition.id, variant: enemy.definition.variant, mode: enemy.mode, hp: Math.max(0, enemy.hp),
      maxHp: enemy.maxHp, x: enemy.sprite.x, y: enemy.sprite.y, warning: Boolean(enemy.warning),
      targetX: enemy.targetX, targetY: enemy.targetY }));
  }

  getPosition(): { x: number; y: number; zone: ZoneId } {
    return { x: this.player.x, y: this.player.y, zone: this.session.state.world.zone };
  }

  getVitals(): { hp: number; mp: number } {
    return { hp: this.session.state.hp / maxHp(this.session.state), mp: this.session.state.mp / maxMp(this.session.state) };
  }

  getBossStatus(): { phase: number; hp: number; warning: boolean } | null {
    const boss = this.enemies.find(enemy => enemy.definition.kind === 'boss');
    return boss ? { phase: boss.phase, hp: Math.max(0, boss.hp), warning: boss.mode === 'telegraph' } : null;
  }

  setSettings(settings: GameSettings): void { this.settings = { ...settings }; }

  /** Read the existing attack state for the HUD without changing its clocks. */
  private weaverCue(enemy: EnemyActor): string {
    if (!enemy.weaverAttack) return '';
    if (enemy.mode === 'transition') return 'CHUYỂN GIAI ĐOẠN 2';
    if (enemy.mode !== 'telegraph') return '';
    return enemy.weaverAttack.move === 'shock' ? 'NÉ VÒNG CHẤN ĐỘNG!'
      : enemy.weaverAttack.move === 'dash' ? 'TRÁNH ĐƯỜNG LAO!' : 'TRÁNH NĂM LUỒNG SƯƠNG!';
  }

  getCombatStatus(): { attack: number; dodge: number; skills: [number, number]; riftEncounter: boolean; boss: { name: string; hp: number; maxHp: number; phase: number; warning: boolean; cue?: string; inArena?: boolean; singlePhase?: boolean } | null } {
    const boss = this.enemies.find(enemy => enemy.definition.kind === 'boss' && enemy.mode !== 'dead');
    return { attack: this.attackTimer, dodge: this.dodgeCooldown, skills: [this.skillTimers[0], this.skillTimers[1]],
      riftEncounter: this.session.state.world.zone === 'mistlands' && !this.deathPending
        && this.chapterEncounter.snapshot().activeRift !== null,
      boss: boss ? { name: bossName(boss.definition), hp: boss.hp, maxHp: boss.maxHp, phase: boss.phase,
        warning: boss.mode === 'telegraph', ...(boss.weaverAttack ? { cue: this.weaverCue(boss) } : {}),
        ...(isWeaver(boss.definition) ? { inArena: towerRoomContains(TOWER_ROOMS.arena, this.player) } : {}),
        ...(isLeechMother(boss.definition) ? { singlePhase: true, inArena: rectContains(MUDCAVE_ARENA, this.player),
          cue: boss.mode === 'telegraph' ? leechMotherCue(boss.leechMove ?? null) : '' } : {}) } : null };
  }

  private shake(duration: number, intensity: number): void {
    if (this.settings.screenShake) this.cameras.main.shake(duration, intensity);
  }

  private canHit(from: Phaser.GameObjects.Sprite, to: Phaser.GameObjects.Sprite): boolean {
    return !segmentBlocked(from, to, getZone(this.session.state.world.zone).obstacles);
  }

  private chaseTarget(enemy: EnemyActor, dt: number, victim = this.player): Point {
    const offset = enemy.sprite.height / 2 - (enemy.definition.kind === 'boss' ? 12 : 7) - 2;
    const origin = { x: enemy.sprite.x, y: enemy.sprite.y + offset };
    const goal = { x: victim.x, y: victim.y + 14 };
    const clearance = enemy.definition.kind === 'boss' ? 14 : 9;
    if (!segmentBlocked(origin, goal, getZone(this.session.state.world.zone).obstacles, clearance)) {
      enemy.path = []; return { x: goal.x, y: goal.y - offset };
    }
    enemy.routeTimer -= dt;
    if (enemy.routeTimer <= 0) {
      const grid = enemy.definition.kind === 'boss' ? this.bossNavigation : this.navigation;
      enemy.path = grid.route(origin, goal); enemy.routeTimer = .6;
    }
    while (enemy.path.length && Phaser.Math.Distance.Between(origin.x, origin.y, enemy.path[0].x, enemy.path[0].y) < 2) enemy.path.shift();
    const target = enemy.path[0];
    return target ? { x: target.x, y: target.y - offset } : { x: enemy.sprite.x, y: enemy.sprite.y };
  }
}
