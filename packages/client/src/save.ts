import { deserialize, serialize, type GameState } from '@claudescape/core';

const KEY = 'claudescape-save';

/** Returns the saved state, or null when absent/corrupt/outdated (key is cleared). */
export function loadSave(): { state: GameState | null; hadStaleSave: boolean } {
  const raw = localStorage.getItem(KEY);
  if (raw === null) return { state: null, hadStaleSave: false };
  const state = deserialize(raw);
  if (state === null) {
    localStorage.removeItem(KEY);
    return { state: null, hadStaleSave: true };
  }
  return { state, hadStaleSave: false };
}

export function saveNow(state: GameState): void {
  localStorage.setItem(KEY, serialize(state));
}
