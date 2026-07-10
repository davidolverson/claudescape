import { describe, expect, it } from 'vitest';
import { adjacentWalkable, findPath, isAdjacent } from '../src/path';
import type { WorldMap } from '../src/world';

/** Build a bare WorldMap from rows of '.' (walkable) and '#' (blocked). */
function makeWorld(rows: string[]): WorldMap {
  const height = rows.length;
  const width = rows[0]!.length;
  const walkable = new Array<boolean>(width * height).fill(false);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (rows[y]![x] === '.') walkable[y * width + x] = true;
    }
  }
  return {
    width, height, walkable,
    terrain: new Array(width * height).fill('grass'),
    nodeSpawns: [], anchors: [], shrines: [],
    bankTile: { x: 0, y: 0 }, spawnTile: { x: 0, y: 0 }, campfireTile: { x: 0, y: 0 },
  };
}

describe('isAdjacent', () => {
  it('is Chebyshev distance 1', () => {
    expect(isAdjacent({ x: 3, y: 3 }, { x: 4, y: 4 })).toBe(true);
    expect(isAdjacent({ x: 3, y: 3 }, { x: 3, y: 4 })).toBe(true);
    expect(isAdjacent({ x: 3, y: 3 }, { x: 3, y: 3 })).toBe(false);
    expect(isAdjacent({ x: 3, y: 3 }, { x: 5, y: 3 })).toBe(false);
  });
});

describe('findPath', () => {
  it('walks straight lines diagonally', () => {
    const w = makeWorld(['....', '....', '....', '....']);
    const path = findPath(w, { x: 0, y: 0 }, { x: 3, y: 3 })!;
    expect(path).toHaveLength(3);
    expect(path[2]).toEqual({ x: 3, y: 3 });
  });

  it('returns [] when already at the target', () => {
    const w = makeWorld(['..', '..']);
    expect(findPath(w, { x: 1, y: 1 }, { x: 1, y: 1 })).toEqual([]);
  });

  it('detours around walls', () => {
    const w = makeWorld([
      '.....',
      '.###.',
      '.....',
    ]);
    const path = findPath(w, { x: 0, y: 0 }, { x: 4, y: 0 })!;
    expect(path[path.length - 1]).toEqual({ x: 4, y: 0 });
    expect(path.length).toBe(4); // along the top row
  });

  it('refuses to cut corners', () => {
    // Diagonal gap between two blocked tiles: must go around, not through.
    const w = makeWorld([
      '.#.',
      '#..',
      '...',
    ]);
    const path = findPath(w, { x: 0, y: 0 }, { x: 2, y: 2 });
    // (0,0) is sealed off: E blocked, S blocked, SE diagonal requires both.
    expect(path).toBeNull();
  });

  it('walks to nearest adjacent tile when target is blocked', () => {
    const w = makeWorld([
      '.....',
      '..#..',
      '.....',
    ]);
    const path = findPath(w, { x: 0, y: 1 }, { x: 2, y: 1 })!;
    const last = path[path.length - 1]!;
    expect(Math.max(Math.abs(last.x - 2), Math.abs(last.y - 1))).toBe(1);
  });

  it('walks toward an unreachable pocket and stops at the wall', () => {
    const w = makeWorld([
      '...#.',
      '...#.',
      '...#.',
    ]);
    const path = findPath(w, { x: 0, y: 1 }, { x: 4, y: 1 })!;
    const last = path[path.length - 1]!;
    expect(last.x).toBe(2); // as close as the wall allows
  });

  it('returns null when nothing reachable improves on standing still', () => {
    const w = makeWorld([
      '.#.',
      '##.',
      '...',
    ]);
    expect(findPath(w, { x: 0, y: 0 }, { x: 2, y: 2 })).toBeNull();
  });
});

describe('adjacentWalkable', () => {
  it('lists walkable 8-neighbors in deterministic order', () => {
    const w = makeWorld([
      '.#.',
      '...',
      '.#.',
    ]);
    const tiles = adjacentWalkable(w, { x: 1, y: 1 });
    expect(tiles).toEqual([
      { x: 2, y: 0 }, // NE
      { x: 2, y: 1 }, // E
      { x: 2, y: 2 }, // SE
      { x: 0, y: 2 }, // SW
      { x: 0, y: 1 }, // W
      { x: 0, y: 0 }, // NW
    ]);
  });
});
