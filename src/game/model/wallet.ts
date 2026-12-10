import type { ActionResult, GameState } from './types';

// Keep currency receipts within the existing v4 save limit. This is a storage
// bound, not an exchange rate or a change to the game's economy.
export const MAX_WALLET_BALANCE = 1_000_000_000;

export function copperAfterCredit(state: Pick<GameState, 'coins'>, amount: number): number | null {
  const current = state.coins.copper;
  if (!Number.isSafeInteger(current) || current < 0 || current > MAX_WALLET_BALANCE
    || !Number.isSafeInteger(amount) || amount < 0) return null;
  const candidate = current + amount;
  return Number.isSafeInteger(candidate) && candidate <= MAX_WALLET_BALANCE ? candidate : null;
}

export function creditCopper(state: Pick<GameState, 'coins'>, amount: number): ActionResult {
  const candidate = copperAfterCredit(state, amount);
  if (candidate === null) return { ok: false, message: 'Ví Đồng không đủ chỗ hoặc số tiền không hợp lệ. Tiền được giữ nguyên.' };
  state.coins.copper = candidate;
  return { ok: true, message: `Nhận ${amount} Đồng.` };
}

// Decision of 08/11/2026, temporary for playtest. Balances stay separate:
// nothing converts automatically and prices remain in Copper.
export const COPPER_PER_SILVER = 100;
export const SILVER_PER_GOLD = 100;
export type CoinId = 'copper' | 'silver' | 'gold';
const COIN_NAMES: Record<CoinId, string> = { copper: 'Đồng', silver: 'Bạc', gold: 'Vàng' };
const COIN_ORDER: readonly CoinId[] = ['copper', 'silver', 'gold'];

/**
 * Explicit exchange between neighbouring coins. `amount` counts units of the
 * larger coin: 2 means 200 Copper <-> 2 Silver. All-or-nothing.
 */
export function exchangeCoins(state: Pick<GameState, 'coins'>, from: CoinId, to: CoinId, amount: number): ActionResult {
  const fromRank = COIN_ORDER.indexOf(from); const toRank = COIN_ORDER.indexOf(to);
  if (fromRank < 0 || toRank < 0 || Math.abs(fromRank - toRank) !== 1) return { ok: false, message: 'Chỉ đổi được giữa hai loại tiền liền kề.' };
  if (!Number.isSafeInteger(amount) || amount <= 0) return { ok: false, message: 'Số lượng đổi không hợp lệ.' };
  const up = toRank > fromRank;
  const rate = (up ? from : to) === 'copper' ? COPPER_PER_SILVER : SILVER_PER_GOLD;
  const small = amount * rate;
  const cost = up ? small : amount; const gain = up ? amount : small;
  const balances = state.coins;
  if (![balances.copper, balances.silver, balances.gold].every(value => Number.isSafeInteger(value) && value >= 0 && value <= MAX_WALLET_BALANCE)
    || !Number.isSafeInteger(small)) return { ok: false, message: 'Ví không hợp lệ. Tiền được giữ nguyên.' };
  if (balances[from] < cost) return { ok: false, message: `Không đủ ${COIN_NAMES[from]}: cần ${cost}. Tiền được giữ nguyên.` };
  if (balances[to] + gain > MAX_WALLET_BALANCE) return { ok: false, message: `Ví ${COIN_NAMES[to]} không đủ chỗ. Tiền được giữ nguyên.` };
  balances[from] -= cost; balances[to] += gain;
  return { ok: true, message: `Đổi ${cost} ${COIN_NAMES[from]} lấy ${gain} ${COIN_NAMES[to]}.` };
}
