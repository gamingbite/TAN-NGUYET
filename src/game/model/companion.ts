import { BALANCE } from '../runtime/balance';
import type { ActionResult, CompanionCommand, CompanionHoldPoint, GameState, ZoneId } from './types';

export const COMPANION_COMMANDS: readonly CompanionCommand[] = ['follow', 'attack', 'defend', 'retreat', 'hold'];
const ZONES: readonly ZoneId[] = ['town', 'forest', 'dungeon', 'ruins', 'mistlands', 'watchtower', 'marsh', 'mudcave'];
const result = (ok: boolean, message: string): ActionResult => ({ ok, message });
const livingPlayer = (state: GameState): boolean => Number.isFinite(state.hp) && state.hp > 0;

// The scene/UI bridge additionally checks inn proximity and combat. The model
// owns the atomic fee + contract transaction; it never respawns an active NPC.
export function hireCompanion(state: GameState): ActionResult {
  if (!livingPlayer(state)) return result(false, 'Chờ hồi sinh trước khi thuê đồng hành.');
  if (state.world.zone !== 'town') return result(false, 'Hãy tới quán trọ ở thị trấn để thuê Hộ vệ.');
  if (!['swordsman', 'mage', 'archer', 'cleric'].includes(state.classId)) return result(false, 'Hãy học một Class chiến đấu trước khi thuê Hộ vệ.');
  if (state.companion !== null) return result(false, 'Bạn đang có một hợp đồng đồng hành.');
  if (!Number.isSafeInteger(state.coins.copper) || state.coins.copper < BALANCE.companion.hireCopper) return result(false, `Cần ${BALANCE.companion.hireCopper} Đồng để thuê Hộ vệ cho một chuyến.`);
  const contract = { id: 'guard' as const, hp: BALANCE.companion.maxHp, command: 'follow' as const, departed: false, hold: null };
  state.coins.copper -= BALANCE.companion.hireCopper;
  state.companion = contract;
  return result(true, 'Hộ vệ đã nhận chuyến. Trở về thị trấn sau khi khởi hành sẽ kết thúc hợp đồng.');
}

export function dismissCompanion(state: GameState, reason = 'Hộ vệ đã trở về quán trọ.'): ActionResult {
  if (!state.companion) return result(false, 'Bạn chưa thuê đồng hành.');
  state.companion = null;
  return result(true, reason);
}

function validHold(point: CompanionHoldPoint | undefined, zone: ZoneId): point is CompanionHoldPoint {
  return !!point && Object.keys(point).length === 3 && ['zone', 'x', 'y'].every(key => Object.hasOwn(point, key))
    && point.zone === zone && ZONES.includes(point.zone)
    && Number.isFinite(point.x) && point.x >= 0 && point.x <= 960
    && Number.isFinite(point.y) && point.y >= 0 && point.y <= 640;
}

export function setCompanionCommand(state: GameState, command: CompanionCommand, holdPoint?: CompanionHoldPoint): ActionResult {
  const contract = state.companion;
  if (!contract || !Number.isFinite(contract.hp) || contract.hp <= 0) return result(false, 'Không có đồng hành đang sống để nhận lệnh.');
  if (!livingPlayer(state)) return result(false, 'Chờ hồi sinh trước khi ra lệnh.');
  if (!COMPANION_COMMANDS.includes(command)) return result(false, 'Lệnh đồng hành không hợp lệ.');
  if (command === 'hold' && !validHold(holdPoint, state.world.zone)) return result(false, 'Điểm giữ vị trí phải hợp lệ trong khu hiện tại.');
  contract.command = command;
  contract.hold = command === 'hold' ? { zone: holdPoint!.zone, x: holdPoint!.x, y: holdPoint!.y } : null;
  return result(true, 'Đã cập nhật lệnh đồng hành.');
}

// Called for a real zone entry. The caller updates world.zone in the same
// transition before save/refresh. Returns true only when the paid trip ends.
export function companionEnteredZone(state: GameState, destination: ZoneId): boolean {
  const contract = state.companion;
  if (!contract || !ZONES.includes(destination)) return false;
  if (destination === 'town' && contract.departed) {
    state.companion = null;
    return true;
  }
  if (destination !== 'town') contract.departed = true;
  if (contract.command === 'hold' && contract.hold?.zone !== destination) {
    contract.command = 'follow'; contract.hold = null;
  }
  return false;
}
