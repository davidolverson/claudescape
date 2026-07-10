import { describe, expect, it } from 'vitest';
import { createInitialState, tick } from '../src/tick';
import { EMBERBROOK } from '../src/map-emberbrook';

describe('createInitialState', () => {
  it('spawns the player at the map spawn with empty kit', () => {
    const s = createInitialState(42);
    expect(s.player.tile).toEqual(EMBERBROOK.spawnTile);
    expect(s.player.inventory.every((slot) => slot === null)).toBe(true);
    expect(s.player.xp).toEqual({ forestry: 0, prospecting: 0, angling: 0 });
    expect(s.tick).toBe(0);
  });

  it('spawns land nodes plus one fishing node per angling tier on distinct anchors', () => {
    const s = createInitialState(42);
    expect(s.nodes.filter((n) => n.kind === 'dace')).toHaveLength(1);
    expect(s.nodes.filter((n) => n.kind === 'perch')).toHaveLength(1);
    expect(s.nodes.filter((n) => n.kind === 'duskfin')).toHaveLength(1);
    const fishTiles = s.nodes
      .filter((n) => ['dace', 'perch', 'duskfin'].includes(n.kind))
      .map((n) => `${n.tile.x},${n.tile.y}`);
    expect(new Set(fishTiles).size).toBe(3);
    expect(s.nodes.length).toBe(EMBERBROOK.nodeSpawns.length + 3);
  });
});

describe('tick movement', () => {
  it('walks one tile per tick along the path', () => {
    let s = createInitialState(1);
    const start = { ...s.player.tile };
    s = tick(s, [{ type: 'moveTo', tile: { x: start.x + 3, y: start.y } }]);
    expect(s.player.tile).toEqual({ x: start.x + 1, y: start.y });
    s = tick(s, []);
    expect(s.player.tile).toEqual({ x: start.x + 2, y: start.y });
    s = tick(s, []);
    expect(s.player.tile).toEqual({ x: start.x + 3, y: start.y });
    expect(s.player.path).toHaveLength(0);
  });

  it('repaths from the current tile on a new moveTo mid-walk', () => {
    let s = createInitialState(1);
    const start = { ...s.player.tile };
    s = tick(s, [{ type: 'moveTo', tile: { x: start.x + 5, y: start.y } }]);
    const mid = { ...s.player.tile };
    s = tick(s, [{ type: 'moveTo', tile: start }]);
    expect(s.player.tile).toEqual(start);
    expect(mid).not.toEqual(start);
  });

  it("says you can't reach a sealed target", () => {
    let s = createInitialState(1);
    // Stand next to a tree, then click the tree tile itself via moveTo:
    // no reachable tile improves on where we already stand.
    const tree = s.nodes.find((n) => n.kind === 'greenoak')!;
    s.player.tile = { x: tree.tile.x + 1, y: tree.tile.y };
    s = tick(s, [{ type: 'moveTo', tile: tree.tile }]);
    expect(s.events).toContainEqual({ type: 'message', text: "You can't reach that." });
    expect(s.player.path).toHaveLength(0);
  });

  it('never mutates the input state', () => {
    const s = createInitialState(1);
    const frozen = structuredClone(s);
    tick(s, [{ type: 'moveTo', tile: { x: s.player.tile.x + 2, y: s.player.tile.y } }]);
    expect(s).toEqual(frozen);
  });
});
