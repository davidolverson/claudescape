/**
 * Deterministic mulberry32 PRNG. State is a plain uint32 carried inside
 * GameState — never module-level — so runs are exactly reproducible.
 */
export function rngNext(s: number): { state: number; value: number } {
  const state = (s + 0x6d2b79f5) >>> 0;
  let r = state;
  r = Math.imul(r ^ (r >>> 15), r | 1);
  r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
  return { state, value: (r ^ (r >>> 14)) >>> 0 };
}

/** Roll against a chance expressed per-1000 (e.g. 300 = 30%). */
export function roll1000(s: number, chance1000: number): { state: number; success: boolean } {
  const { state, value } = rngNext(s);
  return { state, success: value % 1000 < chance1000 };
}
