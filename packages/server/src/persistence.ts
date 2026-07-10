import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { deserialize, serialize, type GameState } from '@claudescape/core';

function fileFor(dir: string, sessionId: string): string {
  // sessionId is server-generated (uuid) — safe, but strip path separators defensively.
  const safe = sessionId.replace(/[^a-zA-Z0-9_-]/g, '');
  return join(dir, `${safe}.json`);
}

export async function saveState(dir: string, sessionId: string, state: GameState): Promise<void> {
  await mkdir(dir, { recursive: true });
  const path = fileFor(dir, sessionId);
  const tmp = `${path}.tmp`;
  await writeFile(tmp, serialize(state), 'utf8');
  await rename(tmp, path); // atomic swap
}

export async function loadState(dir: string, sessionId: string): Promise<GameState | null> {
  let raw: string;
  try { raw = await readFile(fileFor(dir, sessionId), 'utf8'); } catch { return null; }
  return deserialize(raw);
}
