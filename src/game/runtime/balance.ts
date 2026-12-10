// All numbers are tuning values for the demo, not finalized GDD rules.
export const BALANCE = {
  playerSpeed: 145,
  dodgeSpeed: 390,
  dodgeDuration: .19,
  dodgeCooldown: 1.2,
  invulnerabilityAfterHit: .8,
  combatGrace: 3.5,
  attackCooldown: .35,
  mineDuration: 1.6,
  oreRespawn: 15,
  herbRespawn: 12,
  enemyRespawn: 18,
  interactDistance: 46,
  dayLength: 300,
  skills: { primary: { mp: 8, cooldown: 3 }, secondary: { mp: 15, cooldown: 6 } },
  archer: {
    attackCooldown: .45, arrowSpeed: 420, arrowLife: .9,
    primary: { mp: 10, cooldown: 4, damage: 1.8, speed: 480, life: .95, pierce: 3 },
    secondary: { mp: 12, cooldown: 6, damage: 1.3, speed: 460, life: .9, retreatSpeed: 320, retreatDuration: .16 },
  },
  cleric: {
    attackCooldown: .5, boltSpeed: 330, boltLife: 1.1, boltDamage: 1,
    primary: { mp: 18, cooldown: 8, heal: 32 },
    secondary: { mp: 18, cooldown: 5.5, damage: 2.2, range: 64, radius: 72, delay: .65 },
  },
  // Temporary V02-04 playtest values, not finalized companion GDD rules.
  companion: {
    hireCopper: 12, maxHp: 90, damage: 9, armor: 2, speed: 130,
    attackCooldown: .8, followDistance: 48, attackRange: 42,
    aggroRange: 180, leash: 260, retreatSpeed: 165, bossHpScale: 1.25,
    defendRange: 96, routeInterval: .45, hurtInvulnerability: .45,
  },
  enemies: {
    slime: { hp: 28, damage: 5, speed: 48, detection: 135, reach: 26, xp: 8 },
    wolf: { hp: 40, damage: 8, speed: 83, detection: 155, reach: 29, xp: 12 },
    wraith: { hp: 48, damage: 9, speed: 60, detection: 165, reach: 90, xp: 15 },
    boss: { hp: 300, damage: 17, speed: 53, detection: 225, reach: 65, xp: 65 },
  },
} as const;
