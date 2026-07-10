import { isWalkable, tileIndex, type Tile, type WorldMap } from './world';

/** Chebyshev adjacency — the 8 surrounding tiles. */
export function isAdjacent(a: Tile, b: Tile): boolean {
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  return Math.max(dx, dy) === 1;
}

/** Deterministic neighbor order: N, NE, E, SE, S, SW, W, NW. */
const DIRS: ReadonlyArray<readonly [number, number]> = [
  [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1],
];

/** A diagonal step is only legal when both orthogonal companions are walkable (no corner cutting). */
function canStep(world: WorldMap, from: Tile, dx: number, dy: number): Tile | null {
  const to = { x: from.x + dx, y: from.y + dy };
  if (!isWalkable(world, to)) return null;
  if (dx !== 0 && dy !== 0) {
    if (!isWalkable(world, { x: from.x + dx, y: from.y })) return null;
    if (!isWalkable(world, { x: from.x, y: from.y + dy })) return null;
  }
  return to;
}

export function adjacentWalkable(world: WorldMap, tile: Tile): Tile[] {
  const out: Tile[] = [];
  for (const [dx, dy] of DIRS) {
    const n = { x: tile.x + dx, y: tile.y + dy };
    if (isWalkable(world, n)) out.push(n);
  }
  return out;
}

/**
 * BFS flood from `from` (uniform step cost, so BFS is optimal). If `to` is
 * blocked or unreachable, walks to the reachable tile minimizing Chebyshev
 * distance to `to` (ties: lower BFS distance, then lower tile index).
 *
 * Returns the tiles to step through (excluding `from`), `[]` when already
 * there, or `null` when no reachable tile improves on the current one.
 */
export function findPath(world: WorldMap, from: Tile, to: Tile): Tile[] | null {
  if (from.x === to.x && from.y === to.y) return [];

  const size = world.width * world.height;
  const dist = new Int32Array(size).fill(-1);
  const parent = new Int32Array(size).fill(-1);
  const startIdx = tileIndex(world, from);
  dist[startIdx] = 0;

  const queue = new Int32Array(size);
  let head = 0;
  let tail = 0;
  queue[tail++] = startIdx;

  const targetIdx = isWalkable(world, to) ? tileIndex(world, to) : -1;

  while (head < tail) {
    const idx = queue[head++]!;
    if (idx === targetIdx) break;
    const cur = { x: idx % world.width, y: Math.floor(idx / world.width) };
    for (const [dx, dy] of DIRS) {
      const next = canStep(world, cur, dx, dy);
      if (!next) continue;
      const nIdx = tileIndex(world, next);
      if (dist[nIdx] !== -1) continue;
      dist[nIdx] = dist[idx]! + 1;
      parent[nIdx] = idx;
      queue[tail++] = nIdx;
    }
  }

  // Pick the destination: the target itself if reached, else nearest reachable.
  let destIdx = -1;
  if (targetIdx !== -1 && dist[targetIdx] !== -1) {
    destIdx = targetIdx;
  } else {
    let bestCheb = Math.max(Math.abs(from.x - to.x), Math.abs(from.y - to.y));
    let bestDist = 0;
    for (let idx = 0; idx < size; idx++) {
      if (dist[idx] === -1) continue;
      const x = idx % world.width;
      const y = Math.floor(idx / world.width);
      const cheb = Math.max(Math.abs(x - to.x), Math.abs(y - to.y));
      if (
        cheb < bestCheb ||
        (cheb === bestCheb && destIdx !== -1 && dist[idx]! < bestDist)
      ) {
        bestCheb = cheb;
        bestDist = dist[idx]!;
        destIdx = idx;
      }
    }
    if (destIdx === -1) return null; // nothing reachable improves on where we stand
  }

  const path: Tile[] = [];
  let idx = destIdx;
  while (idx !== startIdx) {
    path.push({ x: idx % world.width, y: Math.floor(idx / world.width) });
    idx = parent[idx]!;
  }
  path.reverse();
  return path;
}
