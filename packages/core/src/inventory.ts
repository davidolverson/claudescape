import type { ItemId } from './items';

export const INV_SIZE = 24;

export type Inventory = (ItemId | null)[];

export function invCreate(): Inventory {
  return new Array<ItemId | null>(INV_SIZE).fill(null);
}

/** Adds to the first empty slot. Returns false (unchanged) when full. */
export function invAdd(inv: Inventory, itemId: ItemId): boolean {
  const slot = inv.indexOf(null);
  if (slot === -1) return false;
  inv[slot] = itemId;
  return true;
}

export function invRemoveAt(inv: Inventory, slot: number): ItemId | null {
  if (slot < 0 || slot >= inv.length) return null;
  const item = inv[slot] ?? null;
  inv[slot] = null;
  return item;
}

export function invIsFull(inv: Inventory): boolean {
  return !inv.includes(null);
}

export function invCountFree(inv: Inventory): number {
  return inv.filter((s) => s === null).length;
}
