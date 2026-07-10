import { GODS, type GodId } from './gods';
import { NODE_KINDS, type NodeKindId } from './nodes';

export interface Tile {
  x: number;
  y: number;
}

export type TerrainId = 'grass' | 'water' | 'cliff';

export interface WorldMap {
  width: number;
  height: number;
  /** index = y * width + x */
  walkable: boolean[];
  /** index = y * width + x — what the client should draw under everything */
  terrain: TerrainId[];
  nodeSpawns: { kind: NodeKindId; tile: Tile }[];
  /** Fishing anchor tiles ('f'); angling nodes hop between these. */
  anchors: Tile[];
  /** God shrine obelisks ('V'/'D'/'M'), blocked tiles. */
  shrines: { god: GodId; tile: Tile }[];
  bankTile: Tile;
  spawnTile: Tile;
  campfireTile: Tile;
}

const CHAR_TO_KIND = new Map<string, NodeKindId>();
for (const kind of Object.values(NODE_KINDS)) {
  if (kind.mapChar !== null) CHAR_TO_KIND.set(kind.mapChar, kind.id);
}

const CHAR_TO_GOD = new Map<string, GodId>();
for (const god of Object.values(GODS)) {
  CHAR_TO_GOD.set(god.mapChar, god.id);
}

export function parseMap(ascii: string): WorldMap {
  const rows = ascii
    .split('\n')
    .map((r) => r.trimEnd())
    .filter((r) => r.length > 0);
  if (rows.length === 0) throw new Error('map: empty');
  const height = rows.length;
  const first = rows[0]!;
  const width = first.length;

  const walkable: boolean[] = new Array(width * height).fill(false);
  const terrain: TerrainId[] = new Array(width * height).fill('grass');
  const nodeSpawns: WorldMap['nodeSpawns'] = [];
  const anchors: Tile[] = [];
  const shrines: WorldMap['shrines'] = [];
  let bankTile: Tile | null = null;
  let spawnTile: Tile | null = null;
  let campfireTile: Tile | null = null;

  for (let y = 0; y < height; y++) {
    const row = rows[y]!;
    if (row.length !== width) {
      throw new Error(`map: row ${y} has length ${row.length}, expected ${width}`);
    }
    for (let x = 0; x < width; x++) {
      const ch = row[x]!;
      const i = y * width + x;
      switch (ch) {
        case '.':
          walkable[i] = true;
          terrain[i] = 'grass';
          break;
        case '@':
          if (spawnTile) throw new Error('map: multiple player spawns');
          spawnTile = { x, y };
          walkable[i] = true;
          terrain[i] = 'grass';
          break;
        case '~':
          terrain[i] = 'water';
          break;
        case '#':
          terrain[i] = 'cliff';
          break;
        case 'f':
          anchors.push({ x, y });
          terrain[i] = 'water';
          break;
        case 'B':
          if (bankTile) throw new Error('map: multiple bank chests');
          bankTile = { x, y };
          terrain[i] = 'grass';
          break;
        case 'F':
          if (campfireTile) throw new Error('map: multiple campfires');
          campfireTile = { x, y };
          terrain[i] = 'grass';
          break;
        default: {
          const kind = CHAR_TO_KIND.get(ch);
          if (kind) {
            nodeSpawns.push({ kind, tile: { x, y } });
            terrain[i] = 'grass';
            break;
          }
          const god = CHAR_TO_GOD.get(ch);
          if (god) {
            shrines.push({ god, tile: { x, y } });
            terrain[i] = 'grass';
            break;
          }
          throw new Error(`map: unknown char '${ch}' at ${x},${y}`);
        }
      }
    }
  }

  if (!spawnTile) throw new Error('map: missing player spawn (@)');
  if (!bankTile) throw new Error('map: missing bank chest (B)');
  if (!campfireTile) throw new Error('map: missing campfire (F)');

  return { width, height, walkable, terrain, nodeSpawns, anchors, shrines, bankTile, spawnTile, campfireTile };
}

export function tileIndex(world: { width: number }, tile: Tile): number {
  return tile.y * world.width + tile.x;
}

export function inBounds(world: WorldMap, tile: Tile): boolean {
  return tile.x >= 0 && tile.y >= 0 && tile.x < world.width && tile.y < world.height;
}

export function isWalkable(world: WorldMap, tile: Tile): boolean {
  return inBounds(world, tile) && world.walkable[tileIndex(world, tile)] === true;
}
