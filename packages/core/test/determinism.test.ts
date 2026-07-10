import { describe, expect, it } from 'vitest';
import { serialize, deserialize } from '../src/serialize';
import { createInitialState, tick } from '../src/tick';
import type { Command, GameState } from '../src/types';

/**
 * A ~200-tick scripted session mixing walking, gathering, and banking.
 * Command indices are tick numbers (before that tick runs).
 */
function script(s: GameState, atTick: number): Command[] {
  const greenoak = s.nodes.find((n) => n.kind === 'greenoak')!;
  const copper = s.nodes.find((n) => n.kind === 'copperstone')!;
  const dace = s.nodes.find((n) => n.kind === 'dace')!;
  switch (atTick) {
    case 0: return [{ type: 'interact', nodeId: greenoak.id }];
    case 40: return [{ type: 'interact', nodeId: copper.id }];
    case 90: return [{ type: 'openBank' }];
    case 130: return [{ type: 'deposit', slot: 'all' }];
    case 131: return [{ type: 'withdraw', itemId: 'greenoak_timber', count: 2 }];
    case 135: return [{ type: 'interact', nodeId: dace.id }];
    case 150: return [{ type: 'openShrine', god: 'vaelor' }];
    case 175: return [{ type: 'worship' }];
    case 180: return [{ type: 'offerAll' }];
    default: return [];
  }
}

function run(seed: number, ticks: number): string[] {
  let s = createInitialState(seed);
  const snapshots: string[] = [];
  for (let t = 0; t < ticks; t++) {
    s = tick(s, script(s, t));
    snapshots.push(serialize(s));
  }
  return snapshots;
}

describe('determinism', () => {
  it('two identical runs produce byte-identical state at every tick', () => {
    const a = run(1234, 200);
    const b = run(1234, 200);
    for (let t = 0; t < 200; t++) {
      expect(b[t], `tick ${t + 1}`).toBe(a[t]);
    }
  });

  it('the scripted session actually plays the game', () => {
    const finalState = deserialize(run(1234, 200)[199]!)!;
    const totalXp =
      finalState.player.xp.forestry + finalState.player.xp.prospecting + finalState.player.xp.angling;
    expect(totalXp).toBeGreaterThan(0);
    expect(Object.keys(finalState.player.bank).length).toBeGreaterThan(0);
    expect(finalState.player.faction?.god).toBe('vaelor');
  });

  it('resuming from a mid-run snapshot continues identically', () => {
    const full = run(1234, 200);
    // Replay: restore tick-100 snapshot and run the remaining script.
    let s = deserialize(full[99]!)!;
    for (let t = 100; t < 200; t++) {
      s = tick(s, script(s, t));
      expect(serialize(s), `resumed tick ${t + 1}`).toBe(full[t]);
    }
  });
});
