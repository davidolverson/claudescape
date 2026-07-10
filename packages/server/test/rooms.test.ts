import { afterAll, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RoomManager } from '../src/rooms';

const dataDir = await mkdtemp(join(tmpdir(), 'cscape-rm-'));
afterAll(() => rm(dataDir, { recursive: true, force: true }));

describe('RoomManager', () => {
  it('keeps two sessions isolated', async () => {
    const mgr = new RoomManager({ dataDir });
    const a = await mgr.acquire(undefined);
    const b = await mgr.acquire(undefined);
    expect(a.sessionId).not.toBe(b.sessionId);
    a.enqueue({ type: 'openBank' });
    mgr.tickAll();
    // b never got the command; its state diverges only by the shared tick count.
    expect(a.state.player.action).not.toEqual(b.state.player.action);
  });

  it('resumes a session from disk after eviction', async () => {
    let now = 0;
    const mgr = new RoomManager({ dataDir, now: () => now });
    const room = await mgr.acquire(undefined);
    const sid = room.sessionId;
    for (let i = 0; i < 30; i++) mgr.tickAll();
    await mgr.persistDue();
    mgr.release(sid);
    now += 10 * 60_000; // advance past idle window
    await mgr.evictIdle();
    expect(mgr.liveCount).toBe(0);
    const resumed = await mgr.acquire(sid);
    expect(resumed.state.tick).toBeGreaterThanOrEqual(25);
  });

  it('does not evict a room re-acquired past the idle cutoff', async () => {
    let now = 0;
    const mgr = new RoomManager({ dataDir, now: () => now });
    const room = await mgr.acquire(undefined);
    const sid = room.sessionId;
    mgr.release(sid);
    now += 10 * 60_000; // past the idle window
    // Player reconnects before eviction runs -> idleSince reset to null.
    await mgr.acquire(sid);
    await mgr.evictIdle();
    expect(mgr.liveCount).toBe(1); // live session survived the eviction pass
  });
});
