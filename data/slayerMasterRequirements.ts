/**
 * Curated Slayer-master access rules that are not represented by the
 * generated assignment tables. Assignment requirements remain in the Chunk
 * Picker data; these rules determine whether a master can assign any task.
 */
import type { QuestProgressRequirement } from './questProgress';

export interface SlayerMasterRequirementOption {
  label: string;
  skills?: Record<string, number>;
  combatLevel?: number;
  manualCheck?: string;
}

// The Wiki Slayer Master table (rev. 15390346) requires showing the cape.
// The run tracks Slayer level, while possession and presentation are in-game.
const SLAYER_CAPE: SlayerMasterRequirementOption = {
  label: 'Slayer cape (99 Slayer)',
  skills: { Slayer: 99 },
  manualCheck: 'Confirm you showed this master your Slayer cape',
};

export interface SlayerMasterRequirement {
  areas?: string[];
  quests?: string[];
  questProgress?: QuestProgressRequirement[];
  oneOf?: SlayerMasterRequirementOption[];
}

export const SLAYER_MASTER_REQUIREMENTS: Record<string, SlayerMasterRequirement> = {
  Turael: {
    areas: ['Burthorpe'],
  },
  Spria: {
    areas: ['Draynor Village'],
    quests: ['A Porcine of Interest'],
  },
  Krystilia: {
    areas: ['Edgeville'],
  },
  Mazchna: {
    areas: ['Canifis'],
    quests: ['Priest in Peril'],
    oneOf: [
      SLAYER_CAPE,
      { label: 'Combat level 20', combatLevel: 20 },
    ],
  },
  Vannaka: {
    areas: ['Edgeville'],
    oneOf: [
      SLAYER_CAPE,
      { label: 'Combat level 40', combatLevel: 40 },
    ],
  },
  Chaeldar: {
    areas: ['Zanaris'],
    quests: ['Lost City'],
    oneOf: [
      SLAYER_CAPE,
      { label: 'Combat level 70', combatLevel: 70 },
    ],
  },
  'Konar quo Maten': {
    areas: ['Mount Karuulm'],
    oneOf: [
      SLAYER_CAPE,
      { label: 'Combat level 75', combatLevel: 75 },
    ],
  },
  Nieve: {
    areas: ['Tree Gnome Stronghold'],
    oneOf: [
      SLAYER_CAPE,
      { label: 'Combat level 85', combatLevel: 85 },
    ],
  },
  Duradel: {
    areas: ['Shilo Village'],
    quests: ['Shilo Village'],
    oneOf: [
      SLAYER_CAPE,
      { label: 'Slayer 50 + Combat level 100', skills: { Slayer: 50 }, combatLevel: 100 },
    ],
  },
  Mortimer: {
    areas: ['Wyrmscraig'],
    questProgress: [{ quest: 'Fallen From Grace', label: 'Confirm you reached Mortimer during Fallen From Grace (full completion is not required)' }],
    oneOf: [
      SLAYER_CAPE,
      { label: 'Slayer 70 + Combat 100', skills: { Slayer: 70 }, combatLevel: 100 },
    ],
  },
};
