import type { Bank } from './bank';
import type { GodId } from './gods';
import type { Inventory } from './inventory';
import type { ItemId } from './items';
import type { NodeKindId, SkillId } from './nodes';
import type { Tile } from './world';

export type { Tile };

export type PlayerAction =
  | { type: 'gather'; nodeId: number }
  | { type: 'bank'; open: boolean }
  | { type: 'shrine'; god: GodId; open: boolean }
  | null;

export interface FactionState {
  god: GodId;
  rep: number;
  taskIndex: number;
  taskProgress: number;
  tasksCompleted: number;
}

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
  faction: FactionState | null;
}

export type Command =
  | { type: 'moveTo'; tile: Tile }
  | { type: 'interact'; nodeId: number }
  | { type: 'openBank' }
  | { type: 'deposit'; slot: number | 'all' }
  | { type: 'withdraw'; itemId: ItemId; count: number }
  | { type: 'drop'; slot: number }
  | { type: 'openShrine'; god: GodId }
  | { type: 'worship' }
  | { type: 'offer'; slot: number }
  | { type: 'offerAll' };

export type GameEvent =
  | { type: 'message'; text: string }
  | { type: 'xp'; skill: SkillId; amount: number }
  | { type: 'levelUp'; skill: SkillId; level: number }
  | { type: 'item'; itemId: ItemId }
  | { type: 'rep'; amount: number }
  | { type: 'rankUp'; rank: string };

export interface GameState {
  schemaVersion: 2;
  tick: number;
  rngState: number;
  player: PlayerState;
  nodes: NodeState[];
  /** Events emitted during the most recent tick only. */
  events: GameEvent[];
}
