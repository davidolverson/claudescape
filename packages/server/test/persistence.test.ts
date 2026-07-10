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
});
