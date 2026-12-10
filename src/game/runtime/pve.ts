import type { EnemyDefinition } from '../model/types';
import { BALANCE } from './balance';
import { isWeaver, WEAVER_BALANCE } from './weaver';

// V02-05 playtest tuning. Existing encounters keep their original values.
export const PVE_BALANCE = {
  mutant: { hp: 56, damage: 10, speed: 88, detection: 155, reach: 38, xp: 16 },
  eclipse: { hp: 360, damage: 18, speed: 49, detection: 225, reach: 65, xp: 80 },
} as const;

export function enemyTuning(definition: EnemyDefinition) {
  if (isWeaver(definition)) return WEAVER_BALANCE;
  if (definition.kind === 'wolf' && definition.variant === 'mutant') return PVE_BALANCE.mutant;
  if (definition.kind === 'boss' && definition.variant === 'eclipse') return PVE_BALANCE.eclipse;
  return BALANCE.enemies[definition.kind];
}

export function enemyArtBase(definition: EnemyDefinition): string {
  if (definition.kind === 'wolf' && definition.variant === 'mutant') return 'mutant-wolf';
  if (definition.kind === 'boss' && definition.variant === 'eclipse') return 'eclipse-warden';
  return definition.kind;
}

export function bossName(definition: EnemyDefinition): string {
  return definition.variant === 'weaver' ? 'Kẻ Dệt Sương' : definition.variant === 'leech-mother' ? 'Mẹ Đỉa Trăng'
    : definition.variant === 'eclipse' ? 'Kẻ Giữ Nguyệt Thực' : 'Người Canh Tàn Nguyệt';
}

export function enemyStrike(definition: EnemyDefinition, phase: number) {
  if (definition.kind === 'boss') {
    if (definition.variant === 'eclipse') return {
      radius: phase === 2 ? 84 : 62, windup: phase === 2 ? .85 : 1.05,
      cooldown: phase === 2 ? 1.4 : 1.8, range: 190,
      fan: [-.7, -.35, 0, .35, .7],
    };
    return { radius: phase === 2 ? 78 : 57, windup: phase === 2 ? .65 : .95,
      cooldown: phase === 2 ? 1.1 : 1.7, range: 190, fan: [-.45, 0, .45] };
  }
  const mutant = definition.variant === 'mutant';
  return { radius: enemyTuning(definition).reach + 9, windup: mutant ? .65 : .5,
    cooldown: mutant ? 1.4 : 1.25, range: enemyTuning(definition).reach, fan: [] };
}
