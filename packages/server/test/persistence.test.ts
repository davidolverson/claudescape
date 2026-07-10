import { afterAll, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInitialState, tick } from '@claudescape/core';
import { loadState, saveState } from '../src/persistence';

const dir = await mkdtemp(join(tmpdir(), 'cscape-'));
afterAll(() => rm(dir, { recursive: true, force: true }));

describe('persistence', () => {
  it('saves and loads a state losslessly', async () => {
    let s = createInitialState(999);
    for (let i = 0; i < 5; i++) s = tick(s, []);
    await saveState(dir, 'sess-a', s);
    const loaded = await loadState(dir, 'sess-a');
    expect(loaded).not.toBeNull();
    expect(loaded!.tick).toBe(s.tick);
    expect(loaded!.rngState).toBe(s.rngState);
  });

  it('returns null for an unknown session', async () => {
    expect(await loadState(dir, 'nope')).toBeNull();
  });

  it('never corrupts the file under overlapping saves of one session (unique tmp + rename retry)', async () => {
    let s = createInitialState(555);
    const saves: Promise<void>[] = [];
    for (let i = 0; i < 8; i++) { s = tick(s, []); saves.push(saveState(dir, 'concurrent', s)); }
    // Unique tmp + retrying rename means no save escapes as a rejection and the
    // final file is always a complete state, never a half-written one.
    const results = await Promise.allSettled(saves);
    expect(results.every((r) => r.status === 'fulfilled')).toBe(true);
    const loaded = await loadState(dir, 'concurrent');
    expect(loaded).not.toBeNull();
    expect(loaded!.tick).toBeGreaterThan(0);
  });

  it('sequential saves to one session are lossless (atomic replace)', async () => {
    let s = createInitialState(42);
    for (let i = 0; i < 5; i++) { s = tick(s, []); await saveState(dir, 'seq', s); }
    const loaded = await loadState(dir, 'seq');
    expect(loaded!.tick).toBe(s.tick);
  });

  it('backs up an unparseable save instead of returning it', async () => {
    const { writeFile, readdir } = await import('node:fs/promises');
    const { join: pathJoin } = await import('node:path');
    await writeFile(pathJoin(dir, 'busted.json'), '{ not valid json', 'utf8');
    expect(await loadState(dir, 'busted')).toBeNull();
    const files = await readdir(dir);
    expect(files.some((f) => f.startsWith('busted.json.corrupt-'))).toBe(true);
  });
});
