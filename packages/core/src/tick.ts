import { bankDeposit, bankWithdraw } from './bank';
import {
  alignedSuccessBonus1000, doubleYield1000, FACTION_RANKS, GODS, godTasks,
  nextTaskIndex, offeringRep, rankForRep, verdantGrace1000, type GodId,
} from './gods';
import { invAdd, invCountFree, invCreate, invIsFull, invRemoveAt } from './inventory';
import { ITEMS, type ItemId } from './items';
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
    schemaVersion: 2,
    tick: 0,
    rngState,
    player: {
      tile: { ...world.spawnTile },
      path: [],
      action: null,
      inventory: invCreate(),
      bank: {},
      xp: { forestry: 0, prospecting: 0, angling: 0 },
      faction: null,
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
      case 'openShrine': {
        const shrine = world.shrines.find((sh) => sh.god === cmd.god);
        if (!shrine) break;
        p.action = { type: 'shrine', god: cmd.god, open: false };
        if (isAdjacent(p.tile, shrine.tile)) {
          p.path = [];
        } else if (!walkTo(shrine.tile)) {
          p.path = [];
          p.action = null;
        }
        break;
      }
      case 'worship': {
        if (p.action?.type !== 'shrine' || !p.action.open) {
          say('You must stand before a shrine.');
          break;
        }
        const god = GODS[p.action.god];
        if (p.faction?.god === god.id) {
          say(`You already serve ${god.name} ${god.title}.`);
          break;
        }
        if (p.faction) {
          say(`You forsake ${GODS[p.faction.god].name}. Your standing is lost.`);
        }
        const level = levelForXp(p.xp[god.skill]);
        p.faction = {
          god: god.id,
          rep: 0,
          taskIndex: nextTaskIndex(god.id, 0, level),
          taskProgress: 0,
          tasksCompleted: 0,
        };
        say(`You pledge yourself to ${god.name} ${god.title}.`);
        const task = godTasks(god.id)[p.faction.taskIndex]!;
        say(`Divine task: gather ${task.count} × ${ITEMS[task.itemId].name}.`);
        break;
      }
      case 'offer': {
        if (!requireOwnShrine(s, say)) break;
        offerSlot(s, cmd.slot, events, say);
        break;
      }
      case 'offerAll': {
        if (!requireOwnShrine(s, say)) break;
        let total = 0;
        for (let slot = 0; slot < p.inventory.length; slot++) {
          total += offerSlot(s, slot, events, say, true);
        }
        if (total > 0) say(`Your offerings please ${GODS[p.faction!.god].name}. (+${total} reputation)`);
        else say('You have nothing to offer.');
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

  if (action.type === 'shrine') {
    if (action.open) return action;
    const shrine = world.shrines.find((sh) => sh.god === action.god);
    if (!shrine || !isAdjacent(p.tile, shrine.tile)) {
      say("You can't reach that.");
      return null;
    }
    const god = GODS[action.god];
    say(`You stand before the shrine of ${god.name} ${god.title}.`);
    return { type: 'shrine', god: action.god, open: true };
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
  const faction = p.faction;
  const god = faction ? GODS[faction.god] : null;
  const aligned = god !== null && god.skill === kind.skill;
  const rank = faction ? rankForRep(faction.rep) : 0;

  let chance = clamp(
    kind.base1000 + (level - kind.reqLevel) * kind.perLevel1000,
    kind.min1000,
    kind.max1000,
  );
  if (aligned) chance = Math.min(chance + alignedSuccessBonus1000(rank), 975);

  const roll = roll1000(s.rngState, chance);
  s.rngState = roll.state;
  if (!roll.success) return action;

  invAdd(p.inventory, kind.itemId);
  events.push({ type: 'item', itemId: kind.itemId });
  let gathered = 1;

  // Deepfather's Bounty / Tide's Gift — double yield on the aligned skill.
  if (aligned && god!.id !== 'vaelor' && rank > 0) {
    const dbl = roll1000(s.rngState, doubleYield1000(rank));
    s.rngState = dbl.state;
    if (dbl.success && !invIsFull(p.inventory)) {
      invAdd(p.inventory, kind.itemId);
      events.push({ type: 'item', itemId: kind.itemId });
      gathered = 2;
      say(`${god!.perkName}! You gather twice.`);
    }
  }

  const before = level;
  p.xp[kind.skill] += kind.xp;
  events.push({ type: 'xp', skill: kind.skill, amount: kind.xp });
  const after = levelForXp(p.xp[kind.skill]);
  if (after > before) {
    events.push({ type: 'levelUp', skill: kind.skill, level: after });
    say(`Congratulations! Your ${SKILL_NAMES[kind.skill]} level is now ${after}.`);
  }

  if (faction) advanceTask(s, kind.itemId, gathered, events, say);

  if (kind.deplete1000 > 0) {
    // Verdant Grace — Vaelor's faithful may spare the tree entirely.
    if (aligned && god!.id === 'vaelor' && rank > 0) {
      const grace = roll1000(s.rngState, verdantGrace1000(rank));
      s.rngState = grace.state;
      if (grace.success) {
        say("Vaelor's grace preserves the tree.");
        return action;
      }
    }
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

// ---------------------------------------------------------------------------
// Faction helpers
// ---------------------------------------------------------------------------

function requireOwnShrine(s: GameState, say: (t: string) => void): boolean {
  const p = s.player;
  if (p.action?.type !== 'shrine' || !p.action.open) {
    say('You must stand before a shrine.');
    return false;
  }
  if (!p.faction) {
    say('Pledge yourself first — worship at this shrine.');
    return false;
  }
  if (p.faction.god !== p.action.god) {
    say(`${GODS[p.action.god].name} does not accept offerings from ${GODS[p.faction.god].name}'s faithful.`);
    return false;
  }
  return true;
}

/** Sacrifice one inventory slot; returns rep gained (0 if slot empty/refused). */
function offerSlot(
  s: GameState,
  slot: number,
  events: GameEvent[],
  say: (t: string) => void,
  quiet = false,
): number {
  const p = s.player;
  const item = invRemoveAt(p.inventory, slot);
  if (item === null) return 0;
  const rep = offeringRep(p.faction!.god, item);
  awardRep(s, rep, events, say);
  if (!quiet) say(`You offer the ${ITEMS[item].name}. (+${rep} reputation)`);
  return rep;
}

function awardRep(s: GameState, amount: number, events: GameEvent[], say: (t: string) => void): void {
  const faction = s.player.faction;
  if (!faction || amount <= 0) return;
  const before = rankForRep(faction.rep);
  faction.rep += amount;
  events.push({ type: 'rep', amount });
  const after = rankForRep(faction.rep);
  if (after > before) {
    const rankName = FACTION_RANKS[after]!.name;
    events.push({ type: 'rankUp', rank: rankName });
    say(`You have risen to ${rankName} of ${GODS[faction.god].name}.`);
  }
}

function advanceTask(
  s: GameState,
  itemId: ItemId,
  gathered: number,
  events: GameEvent[],
  say: (t: string) => void,
): void {
  const faction = s.player.faction!;
  const tasks = godTasks(faction.god);
  const task = tasks[faction.taskIndex]!;
  if (task.itemId !== itemId) return;
  faction.taskProgress += gathered;
  if (faction.taskProgress < task.count) return;

  faction.tasksCompleted += 1;
  say(`Divine task complete: ${task.count} × ${ITEMS[task.itemId].name}. (+${task.rep} reputation)`);
  awardRep(s, task.rep, events, say);
  const god = GODS[faction.god];
  const level = levelForXp(s.player.xp[god.skill]);
  faction.taskIndex = nextTaskIndex(faction.god, faction.tasksCompleted, level);
  faction.taskProgress = 0;
  const next = tasks[faction.taskIndex]!;
  say(`New divine task: gather ${next.count} × ${ITEMS[next.itemId].name}.`);
}
