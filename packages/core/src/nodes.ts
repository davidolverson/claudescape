import type { ItemId } from './items';

export type SkillId = 'forestry' | 'prospecting' | 'angling';

export const SKILL_NAMES: Record<SkillId, string> = {
  forestry: 'Forestry',
  prospecting: 'Prospecting',
  angling: 'Angling',
};

export type NodeKindId =
  | 'greenoak'
  | 'silverpine'
  | 'emberwillow'
  | 'copperstone'
  | 'ironvein'
  | 'deepslate'
  | 'dace'
  | 'perch'
  | 'duskfin';

export interface NodeKindDef {
  id: NodeKindId;
  name: string;
  skill: SkillId;
  reqLevel: number;
  xp: number;
  itemId: ItemId;
  /** Success roll: clamp(base + (level - req) * perLevel, min, max), per-1000. */
  base1000: number;
  perLevel1000: number;
  min1000: number;
  max1000: number;
  /** Chance the node depletes per successful harvest, per-1000. 1000 = single-harvest. */
  deplete1000: number;
  /** Ticks until a depleted node returns. 0 for angling (never depletes). */
  respawnTicks: number;
  /** Angling spots hop between anchor tiles instead of depleting. */
  relocates: boolean;
  /** ASCII map character for land nodes; angling kinds spawn on shared 'f' anchors. */
  mapChar: string | null;
}

const ROLL = { base1000: 300, perLevel1000: 15, min1000: 150, max1000: 900 };

export const NODE_KINDS: Record<NodeKindId, NodeKindDef> = {
  greenoak: {
    id: 'greenoak', name: 'Greenoak tree', skill: 'forestry', reqLevel: 1, xp: 25,
    itemId: 'greenoak_timber', ...ROLL, deplete1000: 1000, respawnTicks: 15,
    relocates: false, mapChar: 'T',
  },
  silverpine: {
    id: 'silverpine', name: 'Silverpine tree', skill: 'forestry', reqLevel: 15, xp: 68,
    itemId: 'silverpine_timber', ...ROLL, deplete1000: 250, respawnTicks: 25,
    relocates: false, mapChar: 'S',
  },
  emberwillow: {
    id: 'emberwillow', name: 'Emberwillow tree', skill: 'forestry', reqLevel: 30, xp: 135,
    itemId: 'emberwillow_timber', ...ROLL, deplete1000: 167, respawnTicks: 40,
    relocates: false, mapChar: 'W',
  },
  copperstone: {
    id: 'copperstone', name: 'Copperstone outcrop', skill: 'prospecting', reqLevel: 1, xp: 30,
    itemId: 'rough_copperstone', ...ROLL, deplete1000: 1000, respawnTicks: 20,
    relocates: false, mapChar: 'c',
  },
  ironvein: {
    id: 'ironvein', name: 'Ironvein outcrop', skill: 'prospecting', reqLevel: 20, xp: 80,
    itemId: 'ironvein_chunk', ...ROLL, deplete1000: 1000, respawnTicks: 30,
    relocates: false, mapChar: 'i',
  },
  deepslate: {
    id: 'deepslate', name: 'Deepslate outcrop', skill: 'prospecting', reqLevel: 35, xp: 160,
    itemId: 'deepslate_core', ...ROLL, deplete1000: 1000, respawnTicks: 50,
    relocates: false, mapChar: 'd',
  },
  dace: {
    id: 'dace', name: 'Rippling fishing spot', skill: 'angling', reqLevel: 1, xp: 22,
    itemId: 'river_dace', ...ROLL, deplete1000: 0, respawnTicks: 0,
    relocates: true, mapChar: null,
  },
  perch: {
    id: 'perch', name: 'Glinting fishing spot', skill: 'angling', reqLevel: 15, xp: 60,
    itemId: 'silver_perch', ...ROLL, deplete1000: 0, respawnTicks: 0,
    relocates: true, mapChar: null,
  },
  duskfin: {
    id: 'duskfin', name: 'Shadowed fishing spot', skill: 'angling', reqLevel: 30, xp: 120,
    itemId: 'duskfin_trout', ...ROLL, deplete1000: 0, respawnTicks: 0,
    relocates: true, mapChar: null,
  },
};
