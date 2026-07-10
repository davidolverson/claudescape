import { describe, expect, it } from 'vitest';
import { levelForXp, MAX_LEVEL, xpToReach } from '../src/xp';

describe('xpToReach', () => {
  it('anchors the curve', () => {
    expect(xpToReach(1)).toBe(0);
    expect(xpToReach(2)).toBe(40);
    expect(xpToReach(50)).toBe(96040);
  });

  it('is strictly increasing', () => {
    for (let level = 2; level <= MAX_LEVEL; level++) {
      expect(xpToReach(level)).toBeGreaterThan(xpToReach(level - 1));
    }
  });
});

describe('levelForXp', () => {
  it('maps xp to levels around boundaries', () => {
    expect(levelForXp(0)).toBe(1);
    expect(levelForXp(39)).toBe(1);
    expect(levelForXp(40)).toBe(2);
    expect(levelForXp(96039)).toBe(49);
    expect(levelForXp(96040)).toBe(50);
  });

  it('caps at MAX_LEVEL', () => {
    expect(levelForXp(10_000_000)).toBe(50);
  });
});
