import { describe, expect, it } from 'vitest';
import {
  alignedSuccessBonus1000, doubleYield1000, FACTION_RANKS, nextTaskIndex,
  offeringRep, rankForRep, verdantGrace1000,
} from '../src/gods';
import { EMBERBROOK } from '../src/map-emberbrook';
import { createInitialState, tick } from '../src/tick';
import type { GameState } from '../src/types';
import type { GodId } from '../src/gods';

// ---------------------------------------------------------------------------
// Pure faction math
// ---------------------------------------------------------------------------

describe('rank ladder', () => {
  it('matches the Pantheon thresholds', () => {
    expect(rankForRep(0)).toBe(0); // Initiate
    expect(rankForRep(499)).toBe(0);
    expect(rankForRep(500)).toBe(1); // Devotee
    expect(rankForRep(2_000)).toBe(2); // Zealot
    expect(rankForRep(5_000)).toBe(3); // Champion
    expect(rankForRep(15_000)).toBe(4); // Avatar
    expect(rankForRep(50_000)).toBe(5); // Exalted
    expect(rankForRep(9_999_999)).toBe(5);
    expect(FACTION_RANKS[5]!.name).toBe('Exalted');
  });
});

describe('offerings', () => {
  it('values aligned items by tier and everything else at 1', () => {
    expect(offeringRep('vaelor', 'greenoak_timber')).toBe(3);
    expect(offeringRep('vaelor', 'silverpine_timber')).toBe(6);
    expect(offeringRep('vaelor', 'emberwillow_timber')).toBe(10);
    expect(offeringRep('vaelor', 'river_dace')).toBe(1);
    expect(offeringRep('drumgar', 'deepslate_core')).toBe(10);
    expect(offeringRep('maris', 'duskfin_trout')).toBe(10);
    expect(offeringRep('maris', 'rough_copperstone')).toBe(1);
  });
});

describe('divine task rotation', () => {
  it('skips tasks above the player level and cycles', () => {
    expect(nextTaskIndex('vaelor', 0, 1)).toBe(0);
    expect(nextTaskIndex('vaelor', 1, 1)).toBe(0); // tier 2 needs 15
    expect(nextTaskIndex('vaelor', 1, 15)).toBe(1);
    expect(nextTaskIndex('vaelor', 2, 30)).toBe(2);
    expect(nextTaskIndex('vaelor', 3, 30)).toBe(0);
  });
});

describe('perk scaling', () => {
  it('scales with rank and stays in sane per-1000 bounds', () => {
    expect(alignedSuccessBonus1000(0)).toBe(0);
    expect(alignedSuccessBonus1000(5)).toBe(50);
    expect(verdantGrace1000(5)).toBe(100);
    expect(doubleYield1000(5)).toBe(125);
  });
});

// ---------------------------------------------------------------------------
// In-sim behavior
// ---------------------------------------------------------------------------

function shrineTile(god: GodId) {
  return EMBERBROOK.shrines.find((s) => s.god === god)!.tile;
}

/** Stand next to a god's shrine and open it (1 tick). */
function atOpenShrine(s: GameState, god: GodId): GameState {
  const t = shrineTile(god);
  s.player.tile = { x: t.x + 1, y: t.y };
  return tick(s, [{ type: 'openShrine', god }]);
}

function worshipAt(s: GameState, god: GodId): GameState {
  s = atOpenShrine(s, god);
  return tick(s, [{ type: 'worship' }]);
}

describe('worship', () => {
  it('joins a god at their shrine and assigns the first divine task', () => {
    let s = createInitialState(11);
    s = worshipAt(s, 'vaelor');
    expect(s.player.faction).toEqual({
      god: 'vaelor', rep: 0, taskIndex: 0, taskProgress: 0, tasksCompleted: 0,
    });
    expect(s.events.some((e) => e.type === 'message' && e.text.includes('pledge yourself to Vaelor'))).toBe(true);
  });

  it('walks to a distant shrine before opening', () => {
    let s = createInitialState(11);
    s = tick(s, [{ type: 'openShrine', god: 'drumgar' }]);
    expect(s.player.action).toEqual({ type: 'shrine', god: 'drumgar', open: false });
    for (let i = 0; i < 80 && !(s.player.action as { open?: boolean } | null)?.open; i++) s = tick(s, []);
    expect(s.player.action).toEqual({ type: 'shrine', god: 'drumgar', open: true });
  });

  it('switching gods resets reputation', () => {
    let s = createInitialState(11);
    s = worshipAt(s, 'vaelor');
    s.player.faction!.rep = 1234;
    s = worshipAt(s, 'maris');
    expect(s.player.faction!.god).toBe('maris');
    expect(s.player.faction!.rep).toBe(0);
  });

  it('refuses offerings at another god\'s shrine', () => {
    let s = createInitialState(11);
    s = worshipAt(s, 'vaelor');
    s.player.inventory[0] = 'greenoak_timber';
    s = atOpenShrine(s, 'drumgar');
    s = tick(s, [{ type: 'offer', slot: 0 }]);
    expect(s.player.inventory[0]).toBe('greenoak_timber'); // not consumed
    expect(s.events.some((e) => e.type === 'message' && e.text.includes('does not accept'))).toBe(true);
  });
});

describe('offerings in-sim', () => {
  it('offer consumes the item and grants rep', () => {
    let s = createInitialState(11);
    s = worshipAt(s, 'vaelor');
    s.player.inventory[0] = 'emberwillow_timber';
    s = tick(s, [{ type: 'offer', slot: 0 }]);
    expect(s.player.inventory[0]).toBeNull();
    expect(s.player.faction!.rep).toBe(10);
    expect(s.events).toContainEqual({ type: 'rep', amount: 10 });
  });

  it('offerAll empties the pack and rankUp fires at Devotee', () => {
    let s = createInitialState(11);
    s = worshipAt(s, 'vaelor');
    s.player.faction!.rep = 495;
    s.player.inventory = s.player.inventory.map(() => 'emberwillow_timber'); // 24 × 10 rep
    s = tick(s, [{ type: 'offerAll' }]);
    expect(s.player.faction!.rep).toBe(495 + 240);
    expect(s.player.inventory.every((i) => i === null)).toBe(true);
    expect(s.events).toContainEqual({ type: 'rankUp', rank: 'Devotee' });
  });
});

describe('divine tasks in-sim', () => {
  it('gathering task items advances and completes the task', () => {
    let s = createInitialState(11);
    s = worshipAt(s, 'vaelor');
    s.player.faction!.taskProgress = 14; // one greenoak from done
    const tree = s.nodes.find((n) => n.kind === 'greenoak')!;
    s.player.tile = { x: tree.tile.x + 1, y: tree.tile.y };
    s = tick(s, [{ type: 'interact', nodeId: tree.id }]);
    for (let i = 0; i < 100 && s.player.faction!.tasksCompleted === 0; i++) s = tick(s, []);
    expect(s.player.faction!.tasksCompleted).toBe(1);
    expect(s.player.faction!.rep).toBeGreaterThanOrEqual(60);
    expect(s.player.faction!.taskIndex).toBe(0); // level 1: tier-2 task skipped, cycles back
    expect(s.player.faction!.taskProgress).toBe(0);
  });
});

describe('perks in-sim', () => {
  it("Verdant Grace preserves trees for Vaelor's Exalted", () => {
    let s = createInitialState(21);
    s = worshipAt(s, 'vaelor');
    s.player.faction!.rep = 50_000;
    const tree = s.nodes.find((n) => n.kind === 'greenoak')!;
    s.player.tile = { x: tree.tile.x + 1, y: tree.tile.y };
    let graced = false;
    for (let i = 0; i < 400 && !graced; i++) {
      if (s.player.action?.type !== 'gather') s = tick(s, [{ type: 'interact', nodeId: tree.id }]);
      else s = tick(s, []);
      if (s.player.inventory.every((slot) => slot !== null)) {
        s.player.inventory = s.player.inventory.map(() => null); // keep gathering
      }
      graced = s.events.some((e) => e.type === 'message' && e.text.includes("Vaelor's grace"));
    }
    expect(graced).toBe(true);
  });

  it("Deepfather's Bounty doubles ore for Drumgar's Exalted", () => {
    let s = createInitialState(31);
    s = worshipAt(s, 'drumgar');
    s.player.faction!.rep = 50_000;
    const rock = s.nodes.find((n) => n.kind === 'copperstone')!;
    s.player.tile = { x: rock.tile.x + 1, y: rock.tile.y };
    let doubled = false;
    for (let i = 0; i < 600 && !doubled; i++) {
      if (s.player.action?.type !== 'gather') s = tick(s, [{ type: 'interact', nodeId: rock.id }]);
      else s = tick(s, []);
      if (s.player.inventory.every((slot) => slot !== null)) {
        s.player.inventory = s.player.inventory.map(() => null);
      }
      doubled = s.events.some((e) => e.type === 'message' && e.text.includes('gather twice'));
    }
    expect(doubled).toBe(true);
  });

  it('perks never fire on unaligned skills', () => {
    let s = createInitialState(41);
    s = worshipAt(s, 'maris'); // angling god…
    s.player.faction!.rep = 50_000; // …at Exalted
    const tree = s.nodes.find((n) => n.kind === 'greenoak')!;
    s.player.tile = { x: tree.tile.x + 1, y: tree.tile.y };
    for (let i = 0; i < 200; i++) {
      s = s.player.action?.type !== 'gather' ? tick(s, [{ type: 'interact', nodeId: tree.id }]) : tick(s, []);
      if (s.player.inventory.every((slot) => slot !== null)) {
        s.player.inventory = s.player.inventory.map(() => null);
      }
      const perkMsg = s.events.some(
        (e) => e.type === 'message' && (e.text.includes('gather twice') || e.text.includes('grace')),
      );
      expect(perkMsg).toBe(false);
    }
  });
});
