import { describe, expect, it } from 'vitest';
import { ITEMS } from '../src/items';
import { NODE_KINDS } from '../src/nodes';

const kinds = Object.values(NODE_KINDS);

describe('content tables', () => {
  it('every node kind awards a real item', () => {
    for (const kind of kinds) {
      expect(ITEMS[kind.itemId], `${kind.id} item`).toBeDefined();
    }
  });

  it('land-node map characters are unique', () => {
    const chars = kinds.filter((k) => k.mapChar !== null).map((k) => k.mapChar);
    expect(new Set(chars).size).toBe(chars.length);
  });

  it('angling kinds relocate and never deplete; land kinds respawn', () => {
    for (const kind of kinds) {
      if (kind.skill === 'angling') {
        expect(kind.relocates).toBe(true);
        expect(kind.respawnTicks).toBe(0);
        expect(kind.mapChar).toBeNull();
      } else {
        expect(kind.relocates).toBe(false);
        expect(kind.respawnTicks).toBeGreaterThan(0);
        expect(kind.deplete1000).toBeGreaterThan(0);
      }
    }
  });

  it('roll constants are sane per-1000 values', () => {
    for (const kind of kinds) {
      expect(kind.min1000).toBeGreaterThan(0);
      expect(kind.max1000).toBeLessThanOrEqual(1000);
      expect(kind.min1000).toBeLessThanOrEqual(kind.max1000);
      expect(kind.reqLevel).toBeGreaterThanOrEqual(1);
      expect(kind.xp).toBeGreaterThan(0);
    }
  });
});
