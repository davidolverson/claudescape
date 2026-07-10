import { describe, expect, it } from 'vitest';
import { invAdd, invCountFree, invCreate, invIsFull, invRemoveAt, INV_SIZE } from '../src/inventory';

describe('inventory', () => {
  it('has 24 slots, all empty at creation', () => {
    const inv = invCreate();
    expect(inv).toHaveLength(INV_SIZE);
    expect(invCountFree(inv)).toBe(24);
    expect(invIsFull(inv)).toBe(false);
  });

  it('fills the first empty slot', () => {
    const inv = invCreate();
    invAdd(inv, 'greenoak_timber');
    invRemoveAt(inv, 0);
    invAdd(inv, 'river_dace');
    expect(inv[0]).toBe('river_dace');
  });

  it('rejects adds when full', () => {
    const inv = invCreate();
    for (let i = 0; i < INV_SIZE; i++) {
      expect(invAdd(inv, 'greenoak_timber')).toBe(true);
    }
    expect(invIsFull(inv)).toBe(true);
    expect(invAdd(inv, 'greenoak_timber')).toBe(false);
    expect(invCountFree(inv)).toBe(0);
  });

  it('removeAt returns the item and empties the slot', () => {
    const inv = invCreate();
    invAdd(inv, 'ironvein_chunk');
    expect(invRemoveAt(inv, 0)).toBe('ironvein_chunk');
    expect(inv[0]).toBeNull();
    expect(invRemoveAt(inv, 0)).toBeNull();
    expect(invRemoveAt(inv, 99)).toBeNull();
  });
});
