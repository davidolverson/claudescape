import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { deserialize, serialize, type GameState } from '@claudescape/core';

function fileFor(dir: string, sessionId: string): string {
  // sessionId is validated file-safe at the protocol boundary (SESSION_ID_RE);
  // strip defensively anyway, and never allow an empty basename.
  const safe = sessionId.replace(/[^a-zA-Z0-9_-]/g, '') || '_';
  return join(dir, `${safe}.json`);
}

async function renameWithRetry(from: string, to: string, attempts = 5): Promise<void> {
  for (let i = 0; ; i++) {
    try { await rename(from, to); return; }
    catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      // Windows throws EPERM/EACCES/EBUSY when the target is momentarily locked
      // (AV/indexer, or a concurrent replace). Back off and retry a few times.
      if (i >= attempts - 1 || (code !== 'EPERM' && code !== 'EACCES' && code !== 'EBUSY')) throw e;
      await new Promise((r) => setTimeout(r, 10 * (i + 1)));
    }
  }
}

export async function saveState(dir: string, sessionId: string, state: GameState): Promise<void> {
  await mkdir(dir, { recursive: true });
  const path = fileFor(dir, sessionId);
  // Unique tmp per write: overlapping saves of the same session never share a
  // temp file, so they can't interleave-corrupt it or ENOENT each other's rename.
  const tmp = `${path}.${randomUUID()}.tmp`;
  await writeFile(tmp, serialize(state), 'utf8');
  await renameWithRetry(tmp, path); // atomic swap; last-writer-wins on the final path
}

export async function loadState(dir: string, sessionId: string): Promise<GameState | null> {
  const path = fileFor(dir, sessionId);
  let raw: string;
  try { raw = await readFile(path, 'utf8'); } catch { return null; }
  const state = deserialize(raw);
  if (state === null) {
    // File exists but is unparseable / from an incompatible schema. Preserve it
    // (for later migration) rather than letting the next persist overwrite it.
    try { await rename(path, `${path}.corrupt-${Date.now()}.bak`); } catch { /* best effort */ }
    return null;
  }
  return state;
}
