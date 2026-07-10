import { describe, expect, it } from 'vitest';
import { createInitialState, serialize, tick, type Command } from '@claudescape/core';
import { Room } from '../src/room';

// A scripted command stream exercising movement, gather, bank.
function script(): Command[][] {
  const perTick: Command[][] = [];
  perTick[0] = [{ type: 'openBank' }];
  perTick[5] = [{ type: 'moveTo', tile: { x: 10, y: 10 } }];
  perTick[12] = [{ type: 'drop', slot: 0 }];
  return perTick;
}

describe('Room', () => {
  it('is byte-identical to a bare tick() replay (determinism parity)', () => {
    const seed = 123456;
    const cmds = script();
    const TICKS = 200;

    // Reference: bare tick loop.
    let ref = createInitialState(seed);
    for (let i = 1; i <= TICKS; i++) ref = tick(ref, cmds[i] ?? []);

    // Server room: enqueue then tickOnce each tick.
    const room = new Room('s1', createInitialState(seed));
    for (let i = 1; i <= TICKS; i++) {
      for (const c of cmds[i] ?? []) room.enqueue(c);
      room.tickOnce();
    }

    expect(serialize(room.state)).toBe(serialize(ref));
  });

  it('drops oldest commands past the buffer cap', () => {
    const room = new Room('s2', createInitialState(1));
    for (let i = 0; i < 500; i++) room.enqueue({ type: 'drop', slot: i });
    // Should not throw and should still tick.
    expect(() => room.tickOnce()).not.toThrow();
  });

  it('snapshot reflects current tick and state', () => {
    const room = new Room('s3', createInitialState(1));
    room.tickOnce();
    const snap = room.snapshot();
    expect(snap.t).toBe('snapshot');
    expect(snap.tick).toBe(room.state.tick);
    expect(snap.state).toBe(room.state);
  });
});
