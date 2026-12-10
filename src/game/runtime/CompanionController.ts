import type Phaser from 'phaser';
import type { ActionResult, CompanionCommand, GameSession, ZoneDefinition } from '../model/types';
import { dismissCompanion, setCompanionCommand } from '../model/companion';
import { BALANCE } from './balance';
import { NavigationGrid, segmentBlocked, type Point } from './navigation';
import { companionFrameKey, ensureCompanionFallback, setCompanionVisual } from '../world/CompanionArt';

export const COMPANION_FEET_OFFSET = 14;
const CLEARANCE = 8;
const ATTACK_DURATION = .4;
const HIT_AT = .22;
const HURT_DURATION = .22;
const DEATH_DURATION = .4;
const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

export interface CompanionEnemy {
  id: string;
  sprite: Phaser.Physics.Arcade.Sprite;
  hp: number;
  alive: boolean;
  /** Defend reacts only to an enemy already pursuing or winding up. */
  threatening?: boolean;
}
export interface CompanionContext {
  scene: Phaser.Scene;
  session: GameSession;
  obstacles: Phaser.Physics.Arcade.StaticGroup;
  zone: ZoneDefinition;
  player: Phaser.Physics.Arcade.Sprite;
  getEnemies: () => readonly CompanionEnemy[];
  hurtEnemy: (id: string, damage: number) => void;
  notify?: (message: string, tone?: 'info' | 'success' | 'danger') => void;
}
export interface CompanionStatus {
  hp: number;
  maxHp: number;
  command: CompanionCommand | null;
  state: 'following' | 'attacking' | 'defending' | 'retreating' | 'holding' | 'hurt' | 'down' | 'inactive' | 'blocked';
  targetId: string | null;
  position: Point | null;
}

/** All navigation coordinates are collider/feet coordinates, not sprite centres. */
export function companionFeet(position: Point): Point {
  return { x: position.x, y: position.y + COMPANION_FEET_OFFSET };
}
export function companionPointOpen(zone: ZoneDefinition, point: Point): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y)
    && point.x >= 18 + CLEARANCE && point.y >= 18 + CLEARANCE
    && point.x <= zone.width - 18 - CLEARANCE && point.y <= zone.height - 18 - CLEARANCE
    && !segmentBlocked(point, point, zone.obstacles, CLEARANCE);
}

/** A nearby spawn must share an unobstructed side with the player. Saved Hold
 * may be farther away, but must remain in the same reachable component. */
export function findCompanionSpawn(zone: ZoneDefinition, playerFeet: Point,
  hold?: { zone: string; x: number; y: number } | null): Point | null {
  const grid = new NavigationGrid(zone, CLEARANCE);
  if (hold?.zone === zone.id && companionPointOpen(zone, hold)
    && grid.route(playerFeet, hold).length > 0) return { x: hold.x, y: hold.y };
  for (const radius of [24, 36, 48, 64]) {
    for (const [dx, dy] of [[0, 1], [-1, 0], [1, 0], [0, -1], [-.707, .707], [.707, .707], [-.707, -.707], [.707, -.707]]) {
      const point = { x: Math.round(playerFeet.x + dx * radius), y: Math.round(playerFeet.y + dy * radius) };
      if (companionPointOpen(zone, point) && !segmentBlocked(playerFeet, point, zone.obstacles, 6)
        && grid.route(playerFeet, point).length > 0) return point;
    }
  }
  return null;
}

/** One local companion, no Scene import, event listeners, wall teleport, or
 * reward branch. DemoScene owns hostile targeting and the single kill gate. */
export class CompanionController {
  private actor: Phaser.Physics.Arcade.Sprite | null = null;
  private healthBar: Phaser.GameObjects.Graphics | null = null;
  private collider: Phaser.Physics.Arcade.Collider | null = null;
  private readonly navigation: NavigationGrid;
  private path: Point[] = [];
  private routeTimer = 0;
  private routeGoal: Point | null = null;
  private targetId: string | null = null;
  private strikeTargetId: string | null = null;
  private attackRemaining = 0;
  private attackCooldown = 0;
  private hurtRemaining = 0;
  private invulnerable = 0;
  private deathElapsed: number | null = null;
  private spawnTimer = 0;
  private destroyed = false;
  private direction = { x: 0, y: 1 };
  private state: CompanionStatus['state'] = 'inactive';

  constructor(private readonly context: CompanionContext) {
    this.navigation = new NavigationGrid(context.zone, CLEARANCE);
    this.spawn();
  }

  get sprite(): Phaser.Physics.Arcade.Sprite | null { return this.actor; }
  get position(): Point | null { return this.actor ? { x: this.actor.x, y: this.actor.y } : null; }
  active(): boolean {
    const contract = this.context.session.state.companion;
    return !this.destroyed && this.deathElapsed === null && Boolean(contract && contract.hp > 0
      && this.actor?.active && this.context.session.state.world.zone === this.context.zone.id);
  }
  getAllyTarget(): { kind: 'companion'; sprite: Phaser.Physics.Arcade.Sprite; alive: true } | null {
    return this.active() && this.actor ? { kind: 'companion', sprite: this.actor, alive: true } : null;
  }
  status(): CompanionStatus {
    const contract = this.context.session.state.companion;
    return { hp: contract?.hp ?? 0, maxHp: BALANCE.companion.maxHp, command: contract?.command ?? null,
      state: this.state, targetId: this.targetId, position: this.position };
  }

  command(command: CompanionCommand): ActionResult {
    if (!this.active() || !this.actor) return { ok: false, message: 'Chưa có Hộ vệ đang đồng hành.' };
    const point = companionFeet(this.actor);
    const result = setCompanionCommand(this.context.session.state, command,
      command === 'hold' ? { zone: this.context.zone.id, ...point } : undefined);
    if (!result.ok) return result;
    this.targetId = null; this.strikeTargetId = null; this.attackRemaining = 0;
    this.path = []; this.routeGoal = null; this.routeTimer = 0;
    this.actor.setVelocity(0);
    this.context.session.changed();
    return result;
  }

  /** Root must call update even after active() turns false so death visuals can
   * finish. Physics and all timers remain frozen while session.paused. */
  update(dt: number, time: number): void {
    if (this.destroyed || this.context.session.paused) return;
    if (!Number.isFinite(dt) || dt <= 0) return;
    dt = Math.min(dt, .1);
    if (this.deathElapsed !== null) {
      this.deathElapsed += dt;
      if (this.actor) setCompanionVisual(this.actor, 'death', this.deathElapsed);
      if (this.deathElapsed >= DEATH_DURATION) this.clearActor();
      return;
    }
    const { session, player, zone } = this.context;
    const contract = session.state.companion;
    if (!contract || contract.hp <= 0 || session.state.world.zone !== zone.id || session.state.hp <= 0) {
      this.state = 'inactive'; this.clearActor(); return;
    }
    if (!this.actor) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) { this.spawnTimer = .5; this.spawn(); }
      if (!this.actor) { this.state = 'blocked'; return; }
    }
    const actor = this.actor;
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.invulnerable = Math.max(0, this.invulnerable - dt);
    this.hurtRemaining = Math.max(0, this.hurtRemaining - dt);
    const velocity = (player.body as Phaser.Physics.Arcade.Body | null)?.velocity;
    if (velocity && Math.hypot(velocity.x, velocity.y) > 1) {
      const length = Math.hypot(velocity.x, velocity.y); this.direction = { x: velocity.x / length, y: velocity.y / length };
    }
    const enemies = this.context.getEnemies();
    const eligible = enemies.filter(enemy => enemy.alive && enemy.hp > 0 && enemy.sprite.active
      && (contract.command === 'hold' || distance(enemy.sprite, player) <= (contract.command === 'defend' ? BALANCE.companion.defendRange : BALANCE.companion.leash))
      && !segmentBlocked(actor, enemy.sprite, zone.obstacles));
    const tooFar = contract.command !== 'hold' && distance(actor, player) > BALANCE.companion.leash;
    if (tooFar) { this.strikeTargetId = null; this.attackRemaining = 0; }
    const candidates = contract.command === 'retreat' || tooFar ? [] : eligible.filter(enemy => {
      if (contract.command === 'hold') return distance(actor, enemy.sprite) <= BALANCE.companion.attackRange;
      if (contract.command === 'follow') return distance(enemy.sprite, player) <= BALANCE.companion.aggroRange;
      if (contract.command === 'defend') return enemy.threatening === true;
      return true;
    });
    const existing = candidates.find(enemy => enemy.id === this.targetId);
    const target = existing ?? [...candidates].sort((a, b) => distance(a.sprite, actor) - distance(b.sprite, actor))[0] ?? null;
    this.targetId = target?.id ?? null;
    const playerFeet = companionFeet(player);
    const follow = { x: playerFeet.x - this.direction.x * BALANCE.companion.followDistance,
      y: playerFeet.y - this.direction.y * BALANCE.companion.followDistance };
    actor.setVelocity(0);
    if (this.hurtRemaining > 0) {
      this.state = 'hurt'; setCompanionVisual(actor, 'hurt', HURT_DURATION - this.hurtRemaining);
    } else if (this.attackRemaining > 0) {
      const before = ATTACK_DURATION - this.attackRemaining;
      this.attackRemaining = Math.max(0, this.attackRemaining - dt);
      const elapsed = ATTACK_DURATION - this.attackRemaining;
      if (before < HIT_AT && elapsed >= HIT_AT) this.resolveStrike();
      this.state = 'attacking'; setCompanionVisual(actor, 'attack', elapsed, target ? target.sprite.x - actor.x : 0, target ? target.sprite.y - actor.y : 0);
    } else if (target && distance(actor, target.sprite) <= BALANCE.companion.attackRange && this.attackCooldown <= 0) {
      this.attackRemaining = ATTACK_DURATION; this.attackCooldown = BALANCE.companion.attackCooldown;
      this.strikeTargetId = target.id; this.state = 'attacking';
      setCompanionVisual(actor, 'attack', 0, target.sprite.x - actor.x, target.sprite.y - actor.y);
    } else if (contract.command === 'hold') {
      this.state = 'holding'; setCompanionVisual(actor, 'idle', time);
    } else {
      const goal = target ? this.enemyFeet(target) : follow;
      const stop = target ? BALANCE.companion.attackRange * .65 : 8;
      const moving = distance(companionFeet(actor), goal) > stop
        && this.move(goal, dt, contract.command === 'retreat' ? BALANCE.companion.retreatSpeed : BALANCE.companion.speed);
      this.state = moving ? contract.command === 'retreat' ? 'retreating' : contract.command === 'defend' ? 'defending' : 'following'
        : distance(companionFeet(actor), goal) > stop ? 'blocked' : contract.command === 'retreat' ? 'retreating' : contract.command === 'defend' ? 'defending' : 'following';
      const velocity = (actor.body as Phaser.Physics.Arcade.Body).velocity;
      setCompanionVisual(actor, moving ? 'walk' : 'idle', time, velocity.x, velocity.y);
    }
    actor.setAlpha(this.hurtRemaining > 0 ? .6 : 1).setDepth(actor.y + 40);
    this.paintBar();
  }

  hurt(damage: number): boolean {
    if (!this.active() || this.context.session.paused || !Number.isFinite(damage) || damage <= 0 || this.invulnerable > 0) return false;
    const contract = this.context.session.state.companion!;
    const amount = Math.max(1, Math.round(damage) - BALANCE.companion.armor);
    contract.hp = Math.max(0, contract.hp - amount);
    this.hurtRemaining = HURT_DURATION; this.invulnerable = BALANCE.companion.hurtInvulnerability;
    this.strikeTargetId = null; this.attackRemaining = 0;
    if (contract.hp <= 0) {
      dismissCompanion(this.context.session.state, 'down');
      this.deathElapsed = 0; this.state = 'down'; this.targetId = null;
      this.actor?.setVelocity(0).setAlpha(1).disableBody(false, false);
      if (this.actor) setCompanionVisual(this.actor, 'death', 0);
      this.healthBar?.clear();
      this.notify('Hộ vệ bị hạ và đã trở về quán trọ. Hợp đồng kết thúc.', 'danger');
    }
    this.context.session.changed(); this.paintBar();
    return true;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true; this.clearActor();
    this.path = []; this.targetId = null; this.strikeTargetId = null;
    this.state = 'inactive';
  }

  private spawn(): void {
    const { scene, session, player, zone } = this.context;
    const contract = session.state.companion;
    if (this.destroyed || this.actor || !contract || contract.hp <= 0 || session.state.world.zone !== zone.id) return;
    const savedHold = contract.command === 'hold' ? contract.hold : null;
    const point = findCompanionSpawn(zone, companionFeet(player), savedHold);
    if (!point) { this.state = 'blocked'; return; }
    if (savedHold && (point.x !== savedHold.x || point.y !== savedHold.y || savedHold.zone !== zone.id)) {
      setCompanionCommand(session.state, 'follow');
      this.notify('Điểm giữ chỗ không còn đi được. Hộ vệ trở về chế độ Theo sau.');
      session.changed();
    }
    const key = companionFrameKey('idle', 0);
    const texture = scene.textures.exists(key) ? key : ensureCompanionFallback(scene);
    const actor = scene.physics.add.sprite(point.x, point.y - COMPANION_FEET_OFFSET, texture);
    actor.setCollideWorldBounds(true).setDepth(actor.y + 40);
    const body = actor.body as Phaser.Physics.Arcade.Body;
    body.setSize(12, 12).setOffset(10, 29);
    this.actor = actor;
    this.collider = scene.physics.add.collider(actor, this.context.obstacles);
    this.healthBar = scene.add.graphics();
    this.state = contract.command === 'hold' ? 'holding' : 'following';
    this.paintBar();
  }

  private enemyFeet(enemy: CompanionEnemy): Point {
    const body = enemy.sprite.body as Phaser.Physics.Arcade.Body | null;
    return body?.center ? { x: body.center.x, y: body.center.y } : { x: enemy.sprite.x, y: enemy.sprite.y };
  }
  private move(goal: Point, dt: number, speed: number): boolean {
    const actor = this.actor!;
    const origin = companionFeet(actor);
    if (!segmentBlocked(origin, goal, this.context.zone.obstacles, CLEARANCE)) {
      this.path = []; this.routeGoal = null;
      return this.velocityTo(goal, speed);
    }
    this.routeTimer -= dt;
    if (this.routeTimer <= 0 || !this.routeGoal || distance(goal, this.routeGoal) > 24) {
      this.path = this.navigation.route(origin, goal);
      this.routeGoal = { ...goal }; this.routeTimer = BALANCE.companion.routeInterval;
    }
    while (this.path.length && distance(origin, this.path[0]) < 3) this.path.shift();
    const waypoint = this.path[0];
    if (!waypoint || segmentBlocked(origin, waypoint, this.context.zone.obstacles, CLEARANCE)) return false;
    return this.velocityTo(waypoint, speed);
  }
  private velocityTo(goal: Point, speed: number): boolean {
    const origin = companionFeet(this.actor!);
    const dx = goal.x - origin.x, dy = goal.y - origin.y, length = Math.hypot(dx, dy);
    if (length < 1) return false;
    this.actor!.setVelocity(dx / length * speed, dy / length * speed);
    return true;
  }
  private resolveStrike(): void {
    const id = this.strikeTargetId; this.strikeTargetId = null;
    if (!id || !this.active() || !this.actor || this.context.session.state.companion?.command === 'retreat') return;
    const target = this.context.getEnemies().find(enemy => enemy.id === id && enemy.alive && enemy.hp > 0 && enemy.sprite.active);
    if (!target || distance(this.actor, target.sprite) > BALANCE.companion.attackRange
      || segmentBlocked(this.actor, target.sprite, this.context.zone.obstacles)) return;
    this.context.hurtEnemy(id, BALANCE.companion.damage);
  }
  private paintBar(): void {
    if (!this.healthBar || !this.actor) return;
    const contract = this.context.session.state.companion;
    this.healthBar.clear();
    if (!contract || contract.hp <= 0) return;
    this.healthBar.setPosition(this.actor.x, this.actor.y - 25).setDepth(this.actor.y + 42)
      .fillStyle(0x171c2b, .95).fillRect(-14, -2, 28, 4)
      .fillStyle(0x8fd5a3, 1).fillRect(-13, -1, 26 * contract.hp / BALANCE.companion.maxHp, 2);
  }
  private clearActor(): void {
    this.collider?.destroy(); this.collider = null;
    this.actor?.destroy(); this.actor = null;
    this.healthBar?.destroy(); this.healthBar = null;
    this.path = []; this.routeGoal = null;
  }
  private notify(message: string, tone: 'info' | 'success' | 'danger' = 'info'): void {
    (this.context.notify ?? this.context.session.notify)(message, tone);
  }
}
