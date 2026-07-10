import type { Bank } from './bank';
import type { Inventory } from './inventory';
import type { ItemId } from './items';
import type { NodeKindId, SkillId } from './nodes';
import type { Tile } from './world';

export type { Tile };

export type PlayerAction =
  | { type: 'gather'; nodeId: number }
  | { type: 'bank'; open: boolean }
  | null;

export interface NodeState {
  id: number;
  kind: NodeKindId;
  tile: Tile;
  /** Node is active when state.tick >= depletedUntilTick. */
  depletedUntilTick: number;
  /** Angling only: tick at which the spot hops to another anchor. */
  nextMoveTick: number;
}

export interface PlayerState {
  tile: Tile;
  /** Remaining tiles to step through, one per tick. */
  path: Tile[];
  action: PlayerAction;
  inventory: Inventory;
  bank: Bank;
  xp: Record<SkillId, number>;
}

export type Command =
  | { type: 'moveTo'; tile: Tile }
  | { type: 'interact'; nodeId: number }
  | { type: 'openBank' }
  | { type: 'deposit'; slot: number | 'all' }
  | { type: 'withdraw'; itemId: ItemId; count: number }
  | { type: 'drop'; slot: number };

export type GameEvent =
  | { type: 'message'; text: string }
  | { type: 'xp'; skill: SkillId; amount: number }
  | { type: 'levelUp'; skill: SkillId; level: number }
  | { type: 'item'; itemId: ItemId };

export interface GameState {
  schemaVersion: 1;
  tick: number;
  rngState: number;
  player: PlayerState;
  nodes: NodeState[];
  /** Events emitted during the most recent tick only. */
  events: GameEvent[];
}
