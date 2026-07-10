import { describe, expect, it } from 'vitest';
import { createInitialState, tick } from '../src/tick';
import type { GameState } from '../src/types';

function findNode(s: GameState, kind: string) {
  return s.nodes.find((n) => n.kind === kind)!;
}

/** Teleport the player next to a node (test setup only — core never does this). */
function standBeside(s: GameState, tile: { x: number; y: number }) {
  s.player.tile = { x: tile.x + 1, y: tile.y };
}

function tickUntil(s: GameState, done: (s: GameState) => boolean, max = 200): GameState {
  for (let i = 0; i < max && !done(s); i++) s = tick(s, []);
  return s;
}

describe('gathering', () => {
  it('walks to the node then gathers until an item lands', () => {
    let s = createInitialState(7);
    const tree = findNode(s, 'greenoak');
    s = tick(s, [{ type: 'interact', nodeId: tree.id }]);
    expect(s.player.action).toEqual({ type: 'gather', nodeId: tree.id });
    s = tickUntil(s, (st) => st.player.inventory.includes('greenoak_timber'));
    expect(s.player.inventory).toContain('greenoak_timber');
    expect(s.player.xp.forestry).toBeGreaterThan(0);
  });

  it('refuses nodes above your level', () => {
    let s = createInitialState(7);
    const pine = findNode(s, 'silverpine');
    standBeside(s, pine.tile);
    s = tick(s, [{ type: 'interact', nodeId: pine.id }]);
    expect(s.events).toContainEqual({
      type: 'message',
      text: 'You need Forestry level 15 for that.',
    });
    expect(s.player.action).toBeNull();
  });

  it('emits levelUp when xp crosses a threshold', () => {
    let s = createInitialState(7);
    const tree = findNode(s, 'greenoak');
    standBeside(s, tree.tile);
    s.player.xp.forestry = 39; // one greenoak (25xp) away from level 2 (40xp)
    s = tick(s, [{ type: 'interact', nodeId: tree.id }]);
    s = tickUntil(s, (st) => st.player.xp.forestry > 39);
    const last = s.events;
    expect(last).toContainEqual({ type: 'levelUp', skill: 'forestry', level: 2 });
  });

  it('single-harvest nodes deplete, refuse gathering, then respawn', () => {
    let s = createInitialState(7);
    const tree = findNode(s, 'greenoak');
    standBeside(s, tree.tile);
    s = tick(s, [{ type: 'interact', nodeId: tree.id }]);
    s = tickUntil(s, (st) => findNode(st, 'greenoak').depletedUntilTick > st.tick);
    // Depleted: action cleared, gathering refused.
    expect(s.player.action).toBeNull();
    s = tick(s, [{ type: 'interact', nodeId: tree.id }]);
    expect(s.events).toContainEqual({ type: 'message', text: "It's been picked clean." });
    // After respawn it works again.
    s = tickUntil(s, (st) => st.tick >= findNode(st, 'greenoak').depletedUntilTick);
    const before = s.player.inventory.filter((i) => i === 'greenoak_timber').length;
    s = tick(s, [{ type: 'interact', nodeId: tree.id }]);
    s = tickUntil(
      s,
      (st) => st.player.inventory.filter((i) => i === 'greenoak_timber').length > before,
    );
    expect(s.player.inventory.filter((i) => i === 'greenoak_timber').length).toBe(before + 1);
  });

  it('stops with a message when the pack is full', () => {
    let s = createInitialState(7);
    const tree = findNode(s, 'greenoak');
    standBeside(s, tree.tile);
    s.player.inventory = s.player.inventory.map(() => 'river_dace');
    s = tick(s, [{ type: 'interact', nodeId: tree.id }]);
    expect(s.events).toContainEqual({ type: 'message', text: 'Your pack is full.' });
    expect(s.player.action).toBeNull();
  });

  it('moveTo cancels gathering', () => {
    let s = createInitialState(7);
    const tree = findNode(s, 'greenoak');
    standBeside(s, tree.tile);
    s = tick(s, [{ type: 'interact', nodeId: tree.id }]);
    expect(s.player.action).not.toBeNull();
    s = tick(s, [{ type: 'moveTo', tile: { x: s.player.tile.x, y: s.player.tile.y + 1 } }]);
    expect(s.player.action).toBeNull();
  });

  it('fishing spots relocate and interrupt the angler', () => {
    let s = createInitialState(7);
    const spot = findNode(s, 'dace');
    const originalTile = { ...spot.tile };
    // Stand on the bank tile just west of the anchor (anchors sit on water).
    s.player.tile = { x: spot.tile.x - 1, y: spot.tile.y };
    spot.nextMoveTick = s.tick + 1;
    s = tick(s, [{ type: 'interact', nodeId: spot.id }]);
    const moved = findNode(s, 'dace');
    expect(moved.tile).not.toEqual(originalTile);
    expect(s.events).toContainEqual({ type: 'message', text: 'The fish stop biting.' });
    expect(s.player.action).toBeNull();
    expect(moved.nextMoveTick).toBeGreaterThan(s.tick);
  });
});
