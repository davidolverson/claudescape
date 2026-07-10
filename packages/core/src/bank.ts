import type { ItemId } from './items';

/** Maximum number of DISTINCT item ids the bank holds. Stacks are unbounded. */
export const BANK_CAP = 200;

export type Bank = Partial<Record<ItemId, number>>;

/** Returns false (unchanged) when the bank is at cap and itemId is new. */
export function bankDeposit(bank: Bank, itemId: ItemId): boolean {
  const current = bank[itemId];
  if (current === undefined && Object.keys(bank).length >= BANK_CAP) return false;
  bank[itemId] = (current ?? 0) + 1;
  return true;
}

/** Removes up to `count`; returns how many actually came out. Deletes the key at zero. */
export function bankWithdraw(bank: Bank, itemId: ItemId, count: number): number {
  const current = bank[itemId] ?? 0;
  const taken = Math.max(0, Math.min(current, count));
  if (taken === 0) return 0;
  const left = current - taken;
  if (left === 0) delete bank[itemId];
  else bank[itemId] = left;
  return taken;
}
