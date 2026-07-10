import { bankDeposit, bankWithdraw } from './bank';
import { invAdd, invCountFree, invCreate, invIsFull, invRemoveAt } from './inventory';
import { ITEMS } from './items';
import { EMBERBROOK } from './map-emberbrook';
import { NODE_KINDS, SKILL_NAMES } from './nodes';
import { findPath, isAdjacent } from './path';
import { rngNext, roll1000 } from './rng';
import type { Command, GameEvent, GameState, NodeState, PlayerAction } from './types';
import type { Tile } from './world';
import { levelForXp } from './xp';

const world = EMBERBROOK;

export function createInitialState(seed: number): GameState {
  let rngState = seed >>> 0;
  const nodes: NodeState[] = [];
  let id = 0;

  for (const spawn of world.nodeSpawns) {
    nodes.push({ id: id++, kind: spawn.kind, tile: spawn.tile, depletedUntilTick: 0, nextMoveTick: 0 });
  }

  const anglingKinds = ['dace', 'perch', 'duskfin'] as const;
  const usedAnchors = new Set<number>();
  for (const kind of anglingKinds) {
    let anchorIdx: number;
    do {
      const draw = rngNext(rngState);
      rngState = draw.state;
      anchorIdx = draw.value % world.anchors.length;
    } while (usedAnchors.has(anchorIdx));
    usedAnchors.add(anchorIdx);
    const move = rngNext(rngState);
    rngState = move.state;
    nodes.push({
      id: id++, kind, tile: world.anchors[anchorIdx]!,
      depletedUntilTick: 0, nextMoveTick: 100 + (move.value % 101),
    });
  }

  return {
    schemaVersion: 1,
    tick: 0,
    rngState,
    player: {
      tile: { ...world.spawnTile },
      path: [],
      action: null,
      inventory: invCreate(),
      bank: {},
      xp: { forestry: 0, prospecting: 0, angling: 0 },
    },
    nodes,
    events: [],
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function sameTile(a: Tile, b: Tile): boolean {
  return a.x === b.x && a.y === b.y;
}

/** Pure tick reducer: never mutates the input state. */
export function tick(state: GameState, commands: Command[]): GameState {
  const s: GameState = structuredClone(state);
  s.tick += 1;
  const events: GameEvent[] = [];
  s.events = events;
  const p = s.player;

  const say = (text: string) => events.push({ type: 'message', text });

  const walkTo = (target: Tile): boolean => {
    const path = findPath(world, p.tile, target);
    if (path === null) {
      say("You can't reach that.");
      return false;
    }
    p.path = path;
    return true;
  };

  // ---- 1. Commands, in order -------------------------------------------
  for (const cmd of commands) {
    switch (cmd.type) {
      case 'moveTo': {
        p.action = null;
        if (!walkTo(cmd.tile)) p.path = [];
        break;
      }
      case 'interact': {
        const node = s.nodes.find((n) => n.id === cmd.nodeId);
        if (!node) break;
        const kind = NODE_KINDS[node.kind];
        const level = levelForXp(p.xp[kind.skill]);
        if (level < kind.reqLevel) {
          say(`You need ${SKILL_NAMES[kind.skill]} level ${kind.reqLevel} for that.`);
          break;
        }
        p.action = { type: 'gather', nodeId: node.id };
        if (isAdjacent(p.tile, node.tile)) {
          p.path = [];
        } else if (!walkTo(node.tile)) {
          p.path = [];
          p.action = null;
        }
        break;
      }
      case 'openBank': {
        p.action = { type: 'bank', open: false };
        if (isAdjacent(p.tile, world.bankTile)) {
          p.path = [];
        } else if (!walkTo(world.bankTile)) {
          p.path = [];
          p.action = null;
        }
        break;
      }
      case 'deposit': {
        if (p.action?.type !== 'bank' || !p.action.open) {
          say("You aren't at the bank.");
          break;
        }
        const slots = cmd.slot === 'all' ? p.inventory.map((_, i) => i) : [cmd.slot];
        for (const slot of slots) {
          const item = p.inventory[slot] ?? null;
          if (item === null) continue;
          if (bankDeposit(p.bank, item)) {
            invRemoveAt(p.inventory, slot);
          } else {
            say('The bank is full.');
            break;
          }
        }
        break;
      }
      case 'withdraw': {
        if (p.action?.type !== 'bank' || !p.action.open) {
          say("You aren't at the bank.");
          break;
        }
        const want = Math.min(cmd.count, invCountFree(p.inventory));
        const taken = bankWithdraw(p.bank, cmd.itemId, want);
        for (let i = 0; i < taken; i++) invAdd(p.inventory, cmd.itemId);
        break;
      }
      case 'drop': {
        const item = invRemoveAt(p.inventory, cmd.slot);
        if (item !== null) say(`You discard the ${ITEMS[item].name}.`);
        break;
      }
    }
  }

  // ---- 2. Movement: one tile per tick ----------------------------------
  if (p.path.length > 0) {
    p.tile = p.path.shift()!;
  }

  // ---- 3. Action resolution (only while standing still) ----------------
  if (p.path.length === 0 && p.action !== null) {
    p.action = resolveAction(s, p.action, events, say);
  }

  // ---- 4. Node timers: fishing spots hop between anchors ---------------
  for (const node of s.nodes) {
    const kind = NODE_KINDS[node.kind];
    if (!kind.relocates || s.tick < node.nextMoveTick) continue;
    const occupied = new Set(
      s.nodes.filter((n) => n !== node && NODE_KINDS[n.kind].relocates).map((n) => `${n.tile.x},${n.tile.y}`),
    );
    const candidates = world.anchors.filter(
      (a) => !sameTile(a, node.tile) && !occupied.has(`${a.x},${a.y}`),
    );
    if (candidates.length > 0) {
      const pick = rngNext(s.rngState);
      s.rngState = pick.state;
      node.tile = { ...candidates[pick.value % candidates.length]! };
      if (p.action?.type === 'gather' && p.action.nodeId === node.id) {
        say('The fish stop biting.');
        p.action = null;
      }
    }
    const next = rngNext(s.rngState);
    s.rngState = next.state;
    node.nextMoveTick = s.tick + 100 + (next.value % 101);
  }

  return s;
}

function resolveAction(
  s: GameState,
  action: NonNullable<PlayerAction>,
  events: GameEvent[],
  say: (text: string) => void,
): PlayerAction {
  const p = s.player;

  if (action.type === 'bank') {
    if (action.open) return action;
    if (!isAdjacent(p.tile, world.bankTile)) {
      say("You can't reach that.");
      return null;
    }
    say('You open the bank chest.');
    return { type: 'bank', open: true };
  }

  // gather
  const node = s.nodes.find((n) => n.id === action.nodeId);
  if (!node) return null;
  if (!isAdjacent(p.tile, node.tile)) {
    say("You can't reach that.");
    return null;
  }
  if (s.tick < node.depletedUntilTick) {
    say("It's been picked clean.");
    return null;
  }
  if (invIsFull(p.inventory)) {
    say('Your pack is full.');
    return null;
  }

  const kind = NODE_KINDS[node.kind];
  const level = levelForXp(p.xp[kind.skill]);
  const chance = clamp(
    kind.base1000 + (level - kind.reqLevel) * kind.perLevel1000,
    kind.min1000,
    kind.max1000,
  );
  const roll = roll1000(s.rngState, chance);
  s.rngState = roll.state;
  if (!roll.success) return action;

  invAdd(p.inventory, kind.itemId);
  events.push({ type: 'item', itemId: kind.itemId });
  const before = level;
  p.xp[kind.skill] += kind.xp;
  events.push({ type: 'xp', skill: kind.skill, amount: kind.xp });
  const after = levelForXp(p.xp[kind.skill]);
  if (after > before) {
    events.push({ type: 'levelUp', skill: kind.skill, level: after });
    say(`Congratulations! Your ${SKILL_NAMES[kind.skill]} level is now ${after}.`);
  }

  if (kind.deplete1000 > 0) {
    const dep = roll1000(s.rngState, kind.deplete1000);
    s.rngState = dep.state;
    if (dep.success) {
      node.depletedUntilTick = s.tick + kind.respawnTicks;
      say(`The ${kind.name.toLowerCase()} is exhausted.`);
      return null;
    }
  }
  return action;
}
