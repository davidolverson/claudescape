import type { GameState } from './types';

export function serialize(state: GameState): string {
  return JSON.stringify(state);
}

/** Returns null on parse failure or schema mismatch — callers reset to a fresh world. */
export function deserialize(json: string): GameState | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const s = parsed as Partial<GameState>;
  if (s.schemaVersion !== 2) return null;
  if (typeof s.tick !== 'number' || typeof s.rngState !== 'number') return null;
  if (!s.player || !Array.isArray(s.nodes) || !Array.isArray(s.player.inventory)) return null;
  return s as GameState;
}
