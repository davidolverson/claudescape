import { describe, expect, it } from 'vitest';
import { rngNext, roll1000 } from '../src/rng';

describe('rngNext', () => {
  it('is deterministic for the same input state', () => {
    expect(rngNext(42)).toEqual(rngNext(42));
    expect(rngNext(0)).toEqual(rngNext(0));
  });

  it('advances state on every draw', () => {
    let s = 42;
    const seen = new Set<number>();
    for (let i = 0; i < 1000; i++) {
      const { state } = rngNext(s);
      expect(state).not.toBe(s);
      expect(seen.has(state)).toBe(false);
      seen.add(state);
      s = state;
    }
  });

  it('produces uint32 integers', () => {
    let s = 7;
    for (let i = 0; i < 100; i++) {
      const { state, value } = rngNext(s);
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(2 ** 32);
      s = state;
    }
  });
});

describe('roll1000', () => {
  it('always succeeds at 1000 and never at 0', () => {
    let s = 1234;
    for (let i = 0; i < 200; i++) {
      const yes = roll1000(s, 1000);
      expect(yes.success).toBe(true);
      const no = roll1000(s, 0);
      expect(no.success).toBe(false);
      s = yes.state;
    }
  });

  it('advances state identically to rngNext', () => {
    expect(roll1000(99, 500).state).toBe(rngNext(99).state);
  });
});
