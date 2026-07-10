import { describe, expect, it } from 'vitest';
import { EMBERBROOK } from '../src/map-emberbrook';
import { isWalkable, parseMap, type Tile, type WorldMap } from '../src/world';

function neighbors8(tile: Tile): Tile[] {
  const out: Tile[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      out.push({ x: tile.x + dx, y: tile.y + dy });
    }
  }
  return out;
}

function hasWalkableNeighbor(world: WorldMap, tile: Tile): boolean {
  return neighbors8(tile).some((n) => isWalkable(world, n));
}

describe('parseMap validation', () => {
  it('throws on ragged rows', () => {
    expect(() => parseMap('###\n##')).toThrow(/row 1/);
  });

  it('throws on unknown characters', () => {
    expect(() => parseMap('#?#\n#@#\n#B#\n#F#')).toThrow(/unknown char/);
  });

  it('throws when spawn/bank/campfire are missing', () => {
    expect(() => parseMap('###\n#.#\n###')).toThrow(/spawn/);
  });
});

describe('Emberbrook Grove', () => {
  const w = EMBERBROOK;

  it('is 64x64', () => {
    expect(w.width).toBe(64);
    expect(w.height).toBe(64);
  });

  it('has a fully blocked border', () => {
    for (let x = 0; x < w.width; x++) {
      expect(isWalkable(w, { x, y: 0 })).toBe(false);
      expect(isWalkable(w, { x, y: w.height - 1 })).toBe(false);
    }
    for (let y = 0; y < w.height; y++) {
      expect(isWalkable(w, { x: 0, y })).toBe(false);
      expect(isWalkable(w, { x: w.width - 1, y })).toBe(false);
    }
  });

  it('meets minimum content counts', () => {
    const count = (kind: string) => w.nodeSpawns.filter((n) => n.kind === kind).length;
    expect(count('greenoak')).toBeGreaterThanOrEqual(3);
    expect(count('silverpine')).toBeGreaterThanOrEqual(3);
    expect(count('emberwillow')).toBeGreaterThanOrEqual(3);
    expect(count('copperstone')).toBeGreaterThanOrEqual(2);
    expect(count('ironvein')).toBeGreaterThanOrEqual(2);
    expect(count('deepslate')).toBeGreaterThanOrEqual(2);
    expect(w.anchors.length).toBeGreaterThanOrEqual(6);
  });

  it('has one shrine per god, each blocked with a walkable neighbor', () => {
    const gods = w.shrines.map((s) => s.god).sort();
    expect(gods).toEqual(['drumgar', 'maris', 'vaelor']);
    for (const shrine of w.shrines) {
      expect(isWalkable(w, shrine.tile)).toBe(false);
      expect(hasWalkableNeighbor(w, shrine.tile), `shrine ${shrine.god}`).toBe(true);
    }
  });

  it('every node, anchor and the bank are reachable from an adjacent tile', () => {
    for (const spawn of w.nodeSpawns) {
      expect(hasWalkableNeighbor(w, spawn.tile), `node ${spawn.kind}@${spawn.tile.x},${spawn.tile.y}`).toBe(true);
    }
    for (const anchor of w.anchors) {
      expect(hasWalkableNeighbor(w, anchor), `anchor@${anchor.x},${anchor.y}`).toBe(true);
    }
    expect(hasWalkableNeighbor(w, w.bankTile)).toBe(true);
  });

  it('node/bank/campfire tiles are blocked, spawn is walkable', () => {
    expect(isWalkable(w, w.spawnTile)).toBe(true);
    expect(isWalkable(w, w.bankTile)).toBe(false);
    expect(isWalkable(w, w.campfireTile)).toBe(false);
    for (const spawn of w.nodeSpawns) {
      expect(isWalkable(w, spawn.tile)).toBe(false);
    }
  });
});
