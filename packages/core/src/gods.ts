import type { ItemId } from './items';
import type { NodeKindId, SkillId } from './nodes';

export type GodId = 'vaelor' | 'drumgar' | 'maris';

export interface GodDef {
  id: GodId;
  name: string;
  title: string;
  domain: string;
  skill: SkillId;
  /** Map character for this god's shrine. */
  mapChar: string;
  perkName: string;
  perkDesc: string;
  blurb: string;
}

export const GODS: Record<GodId, GodDef> = {
  vaelor: {
    id: 'vaelor',
    name: 'Vaelor',
    title: 'the Verdant Warden',
    domain: 'Growth, forests, patient strength',
    skill: 'forestry',
    mapChar: 'V',
    perkName: 'Verdant Grace',
    perkDesc: 'Chance that trees are not exhausted by your harvest',
    blurb:
      'Vaelor tends every root and bough. Those who fell trees with reverence find the grove regrows behind them.',
  },
  drumgar: {
    id: 'drumgar',
    name: 'Drumgar',
    title: 'the Deepfather',
    domain: 'Stone, ore, the underearth',
    skill: 'prospecting',
    mapChar: 'D',
    perkName: "Deepfather's Bounty",
    perkDesc: 'Chance to strike double ore',
    blurb:
      'Drumgar sleeps beneath the cliffs and dreams in seams of metal. His faithful hear the richest veins singing.',
  },
  maris: {
    id: 'maris',
    name: 'Maris',
    title: 'the Tidecaller',
    domain: 'Rivers, tides, fortune',
    skill: 'angling',
    mapChar: 'M',
    perkName: "Tide's Gift",
    perkDesc: 'Chance to land two fish at once',
    blurb:
      'Maris carries luck downstream. Cast where she wills it and the river gives twice.',
  },
};

// ---------------------------------------------------------------------------
// Ranks — the Pantheon ladder
// ---------------------------------------------------------------------------

export interface FactionRank {
  name: string;
  reputation: number;
}

export const FACTION_RANKS: FactionRank[] = [
  { name: 'Initiate', reputation: 0 },
  { name: 'Devotee', reputation: 500 },
  { name: 'Zealot', reputation: 2_000 },
  { name: 'Champion', reputation: 5_000 },
  { name: 'Avatar', reputation: 15_000 },
  { name: 'Exalted', reputation: 50_000 },
];

/** 0-based rank index for a reputation total. */
export function rankForRep(rep: number): number {
  for (let i = FACTION_RANKS.length - 1; i >= 0; i--) {
    if (rep >= FACTION_RANKS[i]!.reputation) return i;
  }
  return 0;
}

// ---------------------------------------------------------------------------
// Perk scaling (per-1000 chances, by rank index 0-5)
// ---------------------------------------------------------------------------

export function alignedSuccessBonus1000(rankIndex: number): number {
  return rankIndex * 10; // max +50‰ (+5%) at Exalted
}

export function verdantGrace1000(rankIndex: number): number {
  return rankIndex * 20; // up to 100‰ = 10%
}

export function doubleYield1000(rankIndex: number): number {
  return rankIndex * 25; // up to 125‰ = 12.5%
}

// ---------------------------------------------------------------------------
// Offerings — rep value per sacrificed item
// ---------------------------------------------------------------------------

/** Tier index (0/1/2) of each gatherable item within its skill. */
const ITEM_TIER: Record<ItemId, number> = {
  greenoak_timber: 0,
  silverpine_timber: 1,
  emberwillow_timber: 2,
  rough_copperstone: 0,
  ironvein_chunk: 1,
  deepslate_core: 2,
  river_dace: 0,
  silver_perch: 1,
  duskfin_trout: 2,
};

const ITEM_SKILL: Record<ItemId, SkillId> = {
  greenoak_timber: 'forestry',
  silverpine_timber: 'forestry',
  emberwillow_timber: 'forestry',
  rough_copperstone: 'prospecting',
  ironvein_chunk: 'prospecting',
  deepslate_core: 'prospecting',
  river_dace: 'angling',
  silver_perch: 'angling',
  duskfin_trout: 'angling',
};

const ALIGNED_REP_BY_TIER = [3, 6, 10] as const;
const UNALIGNED_REP = 1;

export function offeringRep(god: GodId, itemId: ItemId): number {
  if (ITEM_SKILL[itemId] === GODS[god].skill) {
    return ALIGNED_REP_BY_TIER[ITEM_TIER[itemId]]!;
  }
  return UNALIGNED_REP;
}

// ---------------------------------------------------------------------------
// Divine Tasks — one active, rotating through the god's resource tiers
// ---------------------------------------------------------------------------

export interface DivineTask {
  nodeKind: NodeKindId;
  itemId: ItemId;
  count: number;
  rep: number;
  reqLevel: number;
}

const TASK_COUNTS = [15, 10, 8] as const;
const TASK_REP = [60, 90, 120] as const;

const GOD_TASK_TABLE: Record<GodId, DivineTask[]> = {
  vaelor: [
    { nodeKind: 'greenoak', itemId: 'greenoak_timber', count: 15, rep: 60, reqLevel: 1 },
    { nodeKind: 'silverpine', itemId: 'silverpine_timber', count: 10, rep: 90, reqLevel: 15 },
    { nodeKind: 'emberwillow', itemId: 'emberwillow_timber', count: 8, rep: 120, reqLevel: 30 },
  ],
  drumgar: [
    { nodeKind: 'copperstone', itemId: 'rough_copperstone', count: 15, rep: 60, reqLevel: 1 },
    { nodeKind: 'ironvein', itemId: 'ironvein_chunk', count: 10, rep: 90, reqLevel: 20 },
    { nodeKind: 'deepslate', itemId: 'deepslate_core', count: 8, rep: 120, reqLevel: 35 },
  ],
  maris: [
    { nodeKind: 'dace', itemId: 'river_dace', count: 15, rep: 60, reqLevel: 1 },
    { nodeKind: 'perch', itemId: 'silver_perch', count: 10, rep: 90, reqLevel: 15 },
    { nodeKind: 'duskfin', itemId: 'duskfin_trout', count: 8, rep: 120, reqLevel: 30 },
  ],
};

export function godTasks(god: GodId): DivineTask[] {
  return GOD_TASK_TABLE[god];
}

/**
 * Deterministic task assignment: cycle by completed count, skipping tasks the
 * player's level can't gather yet. Always resolves (tier-1 tasks are level 1).
 */
export function nextTaskIndex(god: GodId, tasksCompleted: number, skillLevel: number): number {
  const tasks = GOD_TASK_TABLE[god];
  for (let i = 0; i < tasks.length; i++) {
    const idx = (tasksCompleted + i) % tasks.length;
    if (tasks[idx]!.reqLevel <= skillLevel) return idx;
  }
  return 0;
}

export { TASK_COUNTS, TASK_REP };
