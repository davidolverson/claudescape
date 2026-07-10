import { describe, expect, it } from 'vitest';
import { EMBERBROOK } from '../src/map-emberbrook';
import { createInitialState, tick } from '../src/tick';
import type { GameState } from '../src/types';

function openAtChest(seed = 5): GameState {
  let s = createInitialState(seed);
  // Spawn is beside the chest by design; open and resolve in one tick.
  s = tick(s, [{ type: 'openBank' }]);
  expect(s.player.action).toEqual({ type: 'bank', open: true });
  return s;
}

describe('banking', () => {
  it('walks to the chest from afar, then opens', () => {
    let s = createInitialState(5);
    s.player.tile = { x: 35, y: 35 };
    s = tick(s, [{ type: 'openBank' }]);
    expect(s.player.action).toEqual({ type: 'bank', open: false });
    for (let i = 0; i < 60 && !(s.player.action as { open?: boolean } | null)?.open; i++) {
      s = tick(s, []);
    }
    expect(s.player.action).toEqual({ type: 'bank', open: true });
    expect(s.events).toContainEqual({ type: 'message', text: 'You open the bank chest.' });
  });

  it('deposits a single slot', () => {
    let s = openAtChest();
    s.player.inventory[0] = 'greenoak_timber';
    s = tick(s, [{ type: 'deposit', slot: 0 }]);
    expect(s.player.inventory[0]).toBeNull();
    expect(s.player.bank.greenoak_timber).toBe(1);
  });

  it('deposit all empties the pack', () => {
    let s = openAtChest();
    s.player.inventory[0] = 'greenoak_timber';
    s.player.inventory[3] = 'greenoak_timber';
    s.player.inventory[7] = 'river_dace';
    s = tick(s, [{ type: 'deposit', slot: 'all' }]);
    expect(s.player.inventory.every((slot) => slot === null)).toBe(true);
    expect(s.player.bank.greenoak_timber).toBe(2);
    expect(s.player.bank.river_dace).toBe(1);
  });

  it('withdraw clamps to free inventory space', () => {
    let s = openAtChest();
    s.player.bank.silver_perch = 30;
    s = tick(s, [{ type: 'withdraw', itemId: 'silver_perch', count: 30 }]);
    expect(s.player.inventory.filter((i) => i === 'silver_perch')).toHaveLength(24);
    expect(s.player.bank.silver_perch).toBe(6);
  });

  it('rejects bank commands away from the chest', () => {
    let s = createInitialState(5);
    s = tick(s, [{ type: 'deposit', slot: 'all' }]);
    expect(s.events).toContainEqual({ type: 'message', text: "You aren't at the bank." });
    s = tick(s, [{ type: 'withdraw', itemId: 'river_dace', count: 1 }]);
    expect(s.events).toContainEqual({ type: 'message', text: "You aren't at the bank." });
  });

  it('walking away closes the bank', () => {
    let s = openAtChest();
    s = tick(s, [{ type: 'moveTo', tile: { x: s.player.tile.x - 2, y: s.player.tile.y } }]);
    expect(s.player.action).toBeNull();
  });

  it('drop discards an item with a message', () => {
    let s = createInitialState(5);
    s.player.inventory[2] = 'deepslate_core';
    s = tick(s, [{ type: 'drop', slot: 2 }]);
    expect(s.player.inventory[2]).toBeNull();
    expect(s.events).toContainEqual({ type: 'message', text: 'You discard the Deepslate core.' });
  });

  it('spawn tile really is adjacent to the chest (level design invariant)', () => {
    const dx = Math.abs(EMBERBROOK.spawnTile.x - EMBERBROOK.bankTile.x);
    const dy = Math.abs(EMBERBROOK.spawnTile.y - EMBERBROOK.bankTile.y);
    expect(Math.max(dx, dy)).toBe(1);
  });
});
