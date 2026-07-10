import { describe, expect, it, vi } from 'vitest';
import { createInitialState } from '@claudescape/core';
import { LocalSim, TICK_MS } from '../src/sim';

describe('LocalSim', () => {
  it('advances state when stepped and fires onTick', () => {
    const sim = new LocalSim(createInitialState(7), { persistEvery: 1000 });
    const cb = vi.fn();
    sim.onTick(cb);
    const before = sim.state.tick;
    sim.step();
    expect(sim.state.tick).toBe(before + 1);
    expect(cb).toHaveBeenCalled();
  });

  it('applies enqueued commands on the next step', () => {
    const sim = new LocalSim(createInitialState(7));
    sim.enqueue({ type: 'openBank' });
    sim.step();
    expect(sim.state.player.action?.type).toBe('bank');
  });

  it('calls onPersist on the configured cadence', () => {
    const onPersist = vi.fn();
    const sim = new LocalSim(createInitialState(7), { onPersist, persistEvery: 3 });
    for (let i = 0; i < 3; i++) sim.step();
    expect(onPersist).toHaveBeenCalledTimes(1);
  });

  it('pump advances ticks by wall clock and tracks alpha', () => {
    const sim = new LocalSim(createInitialState(7), { persistEvery: 1000 });
    sim.pump(0);            // baseline
    sim.pump(TICK_MS);      // one full tick elapsed
    expect(sim.state.tick).toBe(1);
    sim.pump(TICK_MS + TICK_MS / 2); // half a tick into the next
    expect(sim.alpha()).toBeGreaterThan(0.4);
    expect(sim.alpha()).toBeLessThan(0.6);
  });

  it('keeps prevState one tick behind for interpolation', () => {
    const sim = new LocalSim(createInitialState(7), { persistEvery: 1000 });
    sim.step();
    const prevTick = sim.prevState.tick;
    sim.step();
    expect(sim.state.tick).toBe(prevTick + 2);
    expect(sim.prevState.tick).toBe(prevTick + 1);
  });
});
