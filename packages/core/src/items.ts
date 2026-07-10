export type ItemId =
  | 'greenoak_timber'
  | 'silverpine_timber'
  | 'emberwillow_timber'
  | 'rough_copperstone'
  | 'ironvein_chunk'
  | 'deepslate_core'
  | 'river_dace'
  | 'silver_perch'
  | 'duskfin_trout';

export interface ItemDef {
  id: ItemId;
  name: string;
}

export const ITEMS: Record<ItemId, ItemDef> = {
  greenoak_timber: { id: 'greenoak_timber', name: 'Greenoak timber' },
  silverpine_timber: { id: 'silverpine_timber', name: 'Silverpine timber' },
  emberwillow_timber: { id: 'emberwillow_timber', name: 'Emberwillow timber' },
  rough_copperstone: { id: 'rough_copperstone', name: 'Rough copperstone' },
  ironvein_chunk: { id: 'ironvein_chunk', name: 'Ironvein chunk' },
  deepslate_core: { id: 'deepslate_core', name: 'Deepslate core' },
  river_dace: { id: 'river_dace', name: 'River dace' },
  silver_perch: { id: 'silver_perch', name: 'Silver perch' },
  duskfin_trout: { id: 'duskfin_trout', name: 'Duskfin trout' },
};
