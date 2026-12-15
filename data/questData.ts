
import { DropSource } from '../types';
import type { QuestProgressRequirement } from './questProgress';

export interface QuestLocationRequirement {
  id: string;
  label: string;
  standardAreas: string[];
  chunkOptions: Array<{ cx: number; cy: number }>;
}

export interface QuestRequirementOption {
  regions?: string[];
  /** Any one of these areas will do, as on a Diary task: one of several places to get an item. */
  anyOfRegions?: string[];
  guilds?: string[];
  locations?: QuestLocationRequirement[];
  /** Skill levels the route needs, such as a guild's entry requirement. */
  skills?: Record<string, number>;
  /** Quests the route needs done first, such as Enter the Abyss for the Abyss. */
  quests?: string[];
  /** Merchant categories the route buys from, as a Diary task's `merchants`. */
  merchants?: string[];
}

export type QuestKind = 'quest' | 'miniquest';
export type QuestAccessPolicy = 'regions' | 'locations' | 'regions-and-locations';

export type EquipmentSlot = 'Head' | 'Cape' | 'Neck' | 'Ammo' | 'Weapon' | 'Body' | 'Shield' | 'Legs' | 'Gloves' | 'Boots' | 'Ring';

/** Fate permission to wear an item during a mandatory quest step, not item ownership. */
export interface QuestEquipmentRequirement {
  slot: EquipmentSlot;
  tier: number;
  reason: string;
}

export interface QuestData {
  id: string;
  name: string;
  kind: QuestKind;
  accessPolicy: QuestAccessPolicy;
  regions: string[];
  locations?: QuestLocationRequirement[];
  skills: Record<string, number>;
  /** Kept separate from official OSRS level requirements and inventory-only items. */
  equipmentRequirements?: QuestEquipmentRequirement[];
  /** A preparation method can be replaced by confirming supplies obtained elsewhere. */
  preparationRequirements?: Array<{
    skill: string;
    level: number;
    action: string;
    alternative: string;
    alternateRoute?: QuestRequirementOption;
  }>;
  combatLevel?: number;
  manualRequirements?: string[];
  questProgress?: QuestProgressRequirement[];
  /** A manually confirmed route that can replace the named skill gate. */
  skillAlternatives?: Array<{ skill: string; quests: string[]; manualRequirements: string[] }>;
  /**
   * Merchant categories the run must own, as on Diary tasks: the quest needs an
   * item that, where the quest goes, only a shop of that kind sells (Prince Ali
   * Rescue's pink skirt). Common tools such as a hammer are never listed.
   */
  merchants?: string[];
  /** Mobility unlocks the quest must use, as on Diary tasks (Fairy Rings for code BLQ). */
  mobility?: string[];
  prereqs: string[];
  points: number;
  series?: string;
  difficulty: DropSource;
  oneOf?: QuestRequirementOption[];
}

export const questAccessPolicyStructureErrors = (
  quest: Pick<QuestData, 'accessPolicy' | 'regions' | 'locations'>,
): string[] => {
  if (quest.accessPolicy === 'locations') {
    return quest.locations?.length
      ? []
      : ['locations policy requires at least one base location'];
  }
  if (quest.accessPolicy === 'regions-and-locations') {
    const errors: string[] = [];
    if (!quest.regions?.length) {
      errors.push('regions-and-locations policy requires at least one region');
    }
    if (!quest.locations?.length) {
      errors.push('regions-and-locations policy requires at least one base location');
    }
    return errors;
  }
  return [];
};

const LOCATIONS = {
  edgevilleDitch: { id: 'edgeville-ditch', label: 'Edgeville ditch', standardAreas: ['Edgeville'], chunkOptions: [{ cx: 48, cy: 55 }] },
  varrockSouthGate: { id: 'varrock-south-gate', label: 'Varrock south gate', standardAreas: ['Varrock'], chunkOptions: [{ cx: 50, cy: 52 }] },
  lavaMazeEntrance: { id: 'lava-maze-entrance', label: 'Lava Maze entrance', standardAreas: ['Lava Maze'], chunkOptions: [{ cx: 47, cy: 59 }] },
  draynorVillage: { id: 'draynor-village', label: 'Draynor Village', standardAreas: ['Draynor Village'], chunkOptions: [{ cx: 48, cy: 50 }] },
  southFaladorFarm: { id: 'south-falador-farm', label: 'South Falador Farm', standardAreas: ['Falador'], chunkOptions: [{ cx: 47, cy: 51 }] },
  civitas: { id: 'civitas-illa-fortis', label: 'Civitas illa Fortis', standardAreas: ['Civitas illa Fortis'], chunkOptions: [{ cx: 26, cy: 48 }] },
  portSarim: { id: 'port-sarim', label: 'Port Sarim', standardAreas: ['Port Sarim'], chunkOptions: [{ cx: 47, cy: 50 }] },
  varrockMuseum: { id: 'varrock-museum', label: 'Varrock Museum', standardAreas: ['Varrock'], chunkOptions: [{ cx: 50, cy: 53 }] },
  pandemonium: { id: 'the-pandemonium', label: 'The Pandemonium', standardAreas: ['The Pandemonium'], chunkOptions: [{ cx: 47, cy: 46 }] },
  barbarianOutpost: { id: 'barbarian-outpost', label: 'Barbarian Outpost', standardAreas: ['Barbarian Outpost'], chunkOptions: [{ cx: 39, cy: 55 }] },
  blueMoonInn: { id: 'blue-moon-inn', label: 'Blue Moon Inn', standardAreas: ['Varrock'], chunkOptions: [{ cx: 50, cy: 53 }] },
  grandTreeBar: { id: 'grand-tree-bar', label: 'Blurberry Bar in the Grand Tree', standardAreas: ['Tree Gnome Stronghold'], chunkOptions: [{ cx: 38, cy: 54 }] },
  brimhavenBar: { id: 'brimhaven-bar', label: "Dead Man's Chest in Brimhaven", standardAreas: ['Brimhaven'], chunkOptions: [{ cx: 43, cy: 49 }] },
  yanilleBar: { id: 'yanille-bar', label: 'Dragon Inn in Yanille', standardAreas: ['Yanille'], chunkOptions: [{ cx: 39, cy: 48 }] },
  eastArdougneBar: { id: 'east-ardougne-bar', label: 'Flying Horse Inn in East Ardougne', standardAreas: ['East Ardougne'], chunkOptions: [{ cx: 40, cy: 51 }] },
  seersVillageBar: { id: 'seers-village-bar', label: "Forester's Arms in Seers' Village", standardAreas: ["Seers' Village"], chunkOptions: [{ cx: 42, cy: 54 }] },
  jollyBoarInn: { id: 'jolly-boar-inn', label: 'Jolly Boar Inn', standardAreas: ['Varrock'], chunkOptions: [{ cx: 51, cy: 54 }] },
  musaPointBar: { id: 'musa-point-bar', label: 'Karamja Spirits Bar at Musa Point', standardAreas: ['Musa Point'], chunkOptions: [{ cx: 45, cy: 49 }] },
  faladorBar: { id: 'falador-bar', label: 'Rising Sun Inn in Falador', standardAreas: ['Falador'], chunkOptions: [{ cx: 46, cy: 52 }] },
  portSarimBar: { id: 'port-sarim-bar', label: 'Rusty Anchor in Port Sarim', standardAreas: ['Port Sarim'], chunkOptions: [{ cx: 47, cy: 50 }] },
  varrockPalace: { id: 'varrock-palace', label: "Marlo at Varrock's Estate Agent", standardAreas: ['Varrock'], chunkOptions: [{ cx: 50, cy: 54 }] },
  varrockCenter: { id: 'varrock-center', label: "Old Man Yarlo's house in Varrock", standardAreas: ['Varrock'], chunkOptions: [{ cx: 50, cy: 53 }] },
  lumberYard: { id: 'lumber-yard', label: 'Lumber Yard', standardAreas: ['Varrock'], chunkOptions: [{ cx: 51, cy: 54 }] },
  eastVarrockGate: { id: 'east-varrock-gate', label: "Dimintheis's house in south-east Varrock", standardAreas: ['Varrock'], chunkOptions: [{ cx: 51, cy: 53 }] },
  alKharidMine: { id: 'al-kharid-mine', label: 'Al Kharid mine', standardAreas: ['Al Kharid'], chunkOptions: [{ cx: 51, cy: 51 }] },
  eastCatherby: { id: 'east-catherby', label: "Caleb's house in Catherby", standardAreas: ['Catherby'], chunkOptions: [{ cx: 44, cy: 53 }] },
  barrows: { id: 'barrows', label: 'Barrows', standardAreas: ['Barrows'], chunkOptions: [{ cx: 55, cy: 51 }] },
  necropolisMainTemple: { id: 'necropolis-main-temple', label: 'Necropolis main temple', standardAreas: ['Sophanem'], chunkOptions: [{ cx: 52, cy: 42 }] },
  abandonedMine: { id: 'abandoned-mine', label: "Haunted Mine and Tarn's Lair", standardAreas: ['Haunted Mine'], chunkOptions: [{ cx: 53, cy: 50 }] },
  skippysCamp: { id: 'skippys-camp', label: "Skippy's camp south-east of Rimmington", standardAreas: ['Port Sarim'], chunkOptions: [{ cx: 46, cy: 49 }] },
  // Jorral's Outpost (38,52) belongs to East Ardougne; it is on the road out of East Ardougne (39,52).
  jorralsOutpost: { id: 'jorrals-outpost', label: "Jorral's Outpost", standardAreas: ['East Ardougne'], chunkOptions: [{ cx: 38, cy: 52 }] },
  // The elemental altars' ruins.
  airAltar: { id: 'air-altar', label: 'Air altar', standardAreas: ['Falador'], chunkOptions: [{ cx: 46, cy: 51 }] },
  fireAltar: { id: 'fire-altar', label: 'Fire altar', standardAreas: ['Al Kharid'], chunkOptions: [{ cx: 51, cy: 50 }] },
  waterAltar: { id: 'water-altar', label: 'Water altar', standardAreas: ['Lumbridge'], chunkOptions: [{ cx: 49, cy: 49 }] },
  earthAltar: { id: 'earth-altar', label: 'Earth altar', standardAreas: ['Varrock'], chunkOptions: [{ cx: 51, cy: 54 }] },
} satisfies Record<string, QuestLocationRequirement>;

export const QUEST_DATA: Record<string, QuestData> = {
  // --- F2P Quests ---
  'Learning the Ropes': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Learning the Ropes', name: 'Learning the Ropes',
    regions: [],
    skills: {}, prereqs: [], points: 1,
    difficulty: DropSource.QUEST_NOVICE
  },
  'Cook\'s Assistant': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Cook\'s Assistant', name: 'Cook\'s Assistant',
    regions: ["Misthalin"],
    locations: [
      { id: "lumbridge-castle", label: "Lumbridge Castle", standardAreas: ["Lumbridge"], chunkOptions: [{ cx: 50, cy: 50 }] },
    ],
    skills: {}, prereqs: [], points: 1,
    difficulty: DropSource.QUEST_NOVICE
  },
  'Demon Slayer': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Demon Slayer', name: 'Demon Slayer',
    equipmentRequirements: [{ slot: 'Weapon', tier: 2, reason: 'Wield Silverlight to defeat Delrith' }],
    regions: ["Misthalin"],
    locations: [
      { id: "varrock-square", label: "Varrock square", standardAreas: ["Varrock"], chunkOptions: [{ cx: 50, cy: 53 }] },
      { id: "varrock-palace", label: "Varrock Palace", standardAreas: ["Varrock"], chunkOptions: [{ cx: 50, cy: 54 }] },
      { id: "wizards-tower", label: "Wizards' Tower", standardAreas: ["Wizards' Tower"], chunkOptions: [{ cx: 48, cy: 49 }] },
      { id: "varrock-south-gate", label: "Varrock south gate", standardAreas: ["Varrock"], chunkOptions: [{ cx: 50, cy: 52 }] },
    ],
    skills: {}, prereqs: [], points: 3, series: 'Demon Slayer',
    difficulty: DropSource.QUEST_NOVICE
  },
  'The Restless Ghost': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'The Restless Ghost', name: 'The Restless Ghost',
    regions: ['Lumbridge', 'Wizards\' Tower'],
    skills: {}, prereqs: [], points: 1,
    equipmentRequirements: [{ slot: 'Neck', tier: 1, reason: 'Wear the ghostspeak amulet to speak to the ghost' }],
    difficulty: DropSource.QUEST_NOVICE
  },
  'Romeo & Juliet': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Romeo & Juliet', name: 'Romeo & Juliet',
    regions: ['Misthalin'],
    locations: [
      { id: 'varrock-square', label: 'Varrock square', standardAreas: ['Varrock'], chunkOptions: [{ cx: 50, cy: 53 }] },
      { id: 'juliets-house', label: "Juliet's house in west Varrock", standardAreas: ['Varrock'], chunkOptions: [{ cx: 49, cy: 53 }] },
      { id: 'varrock-church', label: 'Varrock church', standardAreas: ['Varrock'], chunkOptions: [{ cx: 50, cy: 54 }] },
    ],
    skills: {}, prereqs: [], points: 5,
    difficulty: DropSource.QUEST_NOVICE
  },
  'Sheep Shearer': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Sheep Shearer', name: 'Sheep Shearer',
    regions: ['Lumbridge'],
    skills: {}, prereqs: [], points: 1,
    preparationRequirements: [{
      skill: 'Crafting', level: 1, action: 'spin wool',
      alternative: '20 unnoted balls of wool obtained from a permitted source',
    }],
    difficulty: DropSource.QUEST_NOVICE
  },
  'Shield of Arrav': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Shield of Arrav', name: 'Shield of Arrav',
    regions: ['Varrock'],
    manualRequirements: ['A trustworthy partner in the opposite gang'],
    skills: {}, prereqs: [], points: 1,
    difficulty: DropSource.QUEST_NOVICE
  },
  'Ernest the Chicken': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Ernest the Chicken', name: 'Ernest the Chicken',
    regions: ["Misthalin"],
    locations: [
      { id: "draynor-manor", label: "Draynor Manor", standardAreas: ["Draynor Village"], chunkOptions: [{ cx: 48, cy: 52 }] },
    ],
    skills: {}, prereqs: [], points: 4,
    difficulty: DropSource.QUEST_NOVICE
  },
  'Vampyre Slayer': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Vampyre Slayer', name: 'Vampyre Slayer',
    regions: ['Draynor Village', 'Varrock'],
    skills: {}, prereqs: [], points: 3,
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Imp Catcher': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Imp Catcher', name: 'Imp Catcher',
    regions: ['Misthalin'],
    locations: [
      { id: 'wizards-tower', label: "Wizards' Tower", standardAreas: ["Wizards' Tower"], chunkOptions: [{ cx: 48, cy: 49 }] },
    ],
    skills: {}, prereqs: [], points: 1,
    difficulty: DropSource.QUEST_NOVICE
  },
  'Prince Ali Rescue': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Prince Ali Rescue', name: 'Prince Ali Rescue',
    regions: ['Kharidian Desert', 'Misthalin'],
    locations: [
      { id: 'al-kharid-palace', label: 'Al Kharid Palace', standardAreas: ['Al Kharid'], chunkOptions: [{ cx: 51, cy: 49 }] },
      { id: 'draynor-village-and-jail', label: 'Draynor Village and the jail', standardAreas: ['Draynor Village'], chunkOptions: [{ cx: 48, cy: 50 }] },
    ],
    skills: {}, prereqs: [], points: 3, series: 'Kharidian',
    // Only clothes shops sell the pink skirt (Thessalia), and Joe's three beers are bought at a bar.
    merchants: ['Clothes Shops', 'Bars & Inns'],
    difficulty: DropSource.QUEST_NOVICE
  },
  'Doric\'s Quest': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Doric\'s Quest', name: 'Doric\'s Quest',
    regions: ["Asgarnia"],
    locations: [
      { id: "dorics-hut", label: "Doric's hut", standardAreas: ["Falador"], chunkOptions: [{ cx: 46, cy: 53 }] },
    ],
    skills: {}, prereqs: [], points: 1,
    difficulty: DropSource.QUEST_NOVICE
  },
  'Black Knights\' Fortress': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Black Knights\' Fortress', name: 'Black Knights\' Fortress',
    equipmentRequirements: [
      { slot: 'Head', tier: 1, reason: 'Wear the bronze med helm for the guard disguise' },
      { slot: 'Body', tier: 1, reason: 'Wear the iron chainbody for the guard disguise' },
    ],
    regions: ["Asgarnia"],
    locations: [
      { id: "west-falador", label: "West Falador", standardAreas: ["Falador"], chunkOptions: [{ cx: 46, cy: 52 }] },
      { id: "black-knights-fortress", label: "Black Knights' Fortress", standardAreas: ["Edgeville"], chunkOptions: [{ cx: 47, cy: 54 }] },
    ],
    skills: { 'Quest Points': 12 }, prereqs: [], points: 3,
    // Items checked on the Wiki: Iron chainbody.
    oneOf: [
      { skills: { 'Smithing': 26 } },
      { merchants: ['Chainbody Shops'] },
      { merchants: ['Platebody Shops'] },
      { quests: ['The Lost Tribe'] },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE,
    // Alternatives rechecked on the Wiki (13 Oct): iron chainbody also drops from cave goblin guards after The Lost Tribe.
  },
  'Witch\'s Potion': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Witch\'s Potion', name: 'Witch\'s Potion',
    regions: ['Asgarnia'],
    locations: [{
      id: 'rimmington', label: 'Rimmington',
      standardAreas: ['Rimmington'],
      chunkOptions: [{ cx: 46, cy: 50 }],
    }],
    skills: {}, prereqs: [], points: 1,
    // Items checked on the Wiki: Eye of newt.
    oneOf: [
      { merchants: ['Magic Shops'] },
      { merchants: ['Herblore Shops'] },
    ],
    difficulty: DropSource.QUEST_NOVICE
  },
  'The Knight\'s Sword': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'The Knight\'s Sword', name: 'The Knight\'s Sword',
    regions: ['Falador', 'Port Sarim', 'Asgarnian Ice Dungeon', 'Varrock'],
    skills: { 'Mining': 10, 'Smithing': 15 }, prereqs: [], points: 1,
    // Items checked on the Wiki: 2 iron bars; Redberry pie.
    oneOf: [
      { skills: { 'Mining': 15, 'Cooking': 10 } },
      { skills: { 'Mining': 15 }, merchants: ['Food Shops'], regions: ['Cam Torum'] },
      { skills: { 'Cooking': 10 }, merchants: ['Ore Merchants'] },
      { merchants: ['Ore Merchants', 'Food Shops'], regions: ['Cam Torum'] },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Goblin Diplomacy': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Goblin Diplomacy', name: 'Goblin Diplomacy',
    regions: ['Asgarnia'],
    locations: [
      { id: 'goblin-village', label: 'Goblin Village', standardAreas: ['Goblin Village'], chunkOptions: [{ cx: 46, cy: 54 }] },
    ],
    skills: {}, prereqs: [], points: 5,
    difficulty: DropSource.QUEST_NOVICE
  },
  'Pirate\'s Treasure': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Pirate\'s Treasure', name: 'Pirate\'s Treasure',
    equipmentRequirements: [{ slot: 'Body', tier: 1, reason: 'Wear a white apron to enter the grocery storeroom' }],
    regions: ['Port Sarim', 'Falador', 'Varrock', 'Musa Point'],
    skills: {}, prereqs: [], points: 2,
    // The Karamjan rum: Zembo's wine shop at Musa Point, or the Dead Man's Chest bar in Brimhaven.
    oneOf: [{ merchants: ['Wine Traders'] }, { regions: ['Brimhaven'], merchants: ['Bars & Inns'] }],
    difficulty: DropSource.QUEST_NOVICE
  },
  'Dragon Slayer I': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Dragon Slayer I', name: 'Dragon Slayer I',
    regions: ['Varrock', 'Edgeville', 'Draynor Village', 'Lumbridge', 'Rimmington', 'Port Sarim', 'Crandor', 'Dwarven Mine'],
    skills: { 'Quest Points': 32, 'Crafting': 8 }, prereqs: [], points: 2, series: 'Dragonkin',
    // Items checked on the Wiki: Unfired bowl; Wizard's mind bomb; 90 steel nails; Silk; Anti-dragon shield. The only
    // General Store with silk is Durrik's Goods in the Deepfin Mine (Sailing 67, 23 Nov), and the only General Store
    // with the mind bomb is the Lighthouse store (Horror from the Deep); every other mind bomb seller is an inn.
    equipmentRequirements: [
      { slot: 'Shield', tier: 1, reason: "Equip the anti-dragon shield against Elvarg's dragonfire" },
    ],
    oneOf: [
      { skills: { 'Smithing': 34 }, merchants: ['Bars & Inns', 'Clothes Shops'] },
      { skills: { 'Smithing': 34 }, merchants: ['Bars & Inns', 'Silk Shops'] },
      { skills: { 'Smithing': 34, 'Thieving': 20 }, merchants: ['Bars & Inns'] },
      { skills: { 'Smithing': 34 }, merchants: ['Bars & Inns'], regions: ['Civitas illa Fortis'] },
      { skills: { 'Smithing': 34, 'Sailing': 67 }, merchants: ['Bars & Inns', 'General Stores'], regions: ['Deepfin Point'], quests: ['Pandemonium'] },
      { skills: { 'Smithing': 34, 'Sailing': 67 }, merchants: ['General Stores'], regions: ['Deepfin Point', 'Lighthouse'], quests: ['Pandemonium', 'Horror from the Deep'] },
      { merchants: ['Sawmill Operators', 'Bars & Inns', 'Clothes Shops'] },
      { merchants: ['Sawmill Operators', 'Bars & Inns', 'Silk Shops'] },
      { skills: { 'Thieving': 20 }, merchants: ['Sawmill Operators', 'Bars & Inns'] },
      { merchants: ['Sawmill Operators', 'Bars & Inns'], regions: ['Civitas illa Fortis'] },
      { skills: { 'Sailing': 67 }, merchants: ['Sawmill Operators', 'Bars & Inns', 'General Stores'], regions: ['Deepfin Point'], quests: ['Pandemonium'] },
      { skills: { 'Sailing': 67 }, merchants: ['Sawmill Operators', 'General Stores'], regions: ['Deepfin Point', 'Lighthouse'], quests: ['Pandemonium', 'Horror from the Deep'] },
    ],
    difficulty: DropSource.QUEST_EXPERIENCED,
    // Alternatives rechecked on the Wiki (13 Oct): silk also spawns in Civitas illa Fortis.
  },
  'Rune Mysteries': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Rune Mysteries', name: 'Rune Mysteries',
    regions: ['Misthalin'],
    locations: [
      { id: 'lumbridge-castle', label: 'Lumbridge Castle', standardAreas: ['Lumbridge'], chunkOptions: [{ cx: 50, cy: 50 }] },
      { id: 'wizards-tower', label: "Wizards' Tower", standardAreas: ["Wizards' Tower"], chunkOptions: [{ cx: 48, cy: 49 }] },
      { id: 'auburys-rune-shop', label: "Aubury's rune shop in Varrock", standardAreas: ['Varrock'], chunkOptions: [{ cx: 50, cy: 53 }] },
    ],
    skills: {}, prereqs: [], points: 1, series: 'Order of Wizards',
    difficulty: DropSource.QUEST_NOVICE
  },
  'Misthalin Mystery': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Misthalin Mystery', name: 'Misthalin Mystery',
    equipmentRequirements: [{ slot: 'Weapon', tier: 1, reason: "Wield the killer's knife to attack Abigale" }],
    regions: ['Misthalin'],
    locations: [
      { id: 'misthalin-mystery-island', label: "Abigail and Hewey's island", standardAreas: ['Lumbridge'], chunkOptions: [{ cx: 50, cy: 49 }] },
    ],
    skills: {}, prereqs: [], points: 1,
    difficulty: DropSource.QUEST_NOVICE
  },
  'Below Ice Mountain': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Below Ice Mountain', name: 'Below Ice Mountain',
    regions: ["Asgarnia","Misthalin"],
    locations: [
      { id: "west-falador", label: "West Falador", standardAreas: ["Falador"], chunkOptions: [{ cx: 46, cy: 52 }] },
      { id: "falador-north-gate", label: "Falador north gate", standardAreas: ["Falador"], chunkOptions: [{ cx: 46, cy: 53 }] },
      { id: "goblin-village", label: "Goblin Village", standardAreas: ["Goblin Village"], chunkOptions: [{ cx: 46, cy: 54 }] },
      { id: "edgeville", label: "Edgeville", standardAreas: ["Edgeville"], chunkOptions: [{ cx: 48, cy: 54 }] },
      { id: "barbarian-village", label: "Checkal in Barbarian Village", standardAreas: ["Barbarian Village"], chunkOptions: [{ cx: 48, cy: 53 }] },
      { id: "varrock-south-gate", label: "Varrock south gate", standardAreas: ["Varrock"], chunkOptions: [{ cx: 50, cy: 52 }] },
      { id: "varrock-square", label: "Varrock square", standardAreas: ["Varrock"], chunkOptions: [{ cx: 50, cy: 53 }] },
    ],
    skills: { 'Quest Points': 16 }, prereqs: [], points: 1,
    difficulty: DropSource.QUEST_NOVICE
  },
  'The Corsair Curse': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'The Corsair Curse', name: 'The Corsair Curse',
    regions: ['Rimmington', 'Falador', 'Corsair Cove'],
    skills: {}, prereqs: [], points: 2,
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'X Marks the Spot': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'X Marks the Spot', name: 'X Marks the Spot',
    regions: ['Lumbridge', 'Draynor Village', 'Port Sarim'],
    skills: {}, prereqs: [], points: 1, series: 'Great Kourend',
    difficulty: DropSource.QUEST_NOVICE
  },
  'Mudfoot\'s Big Adventure': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Mudfoot\'s Big Adventure', name: 'Mudfoot\'s Big Adventure',
    regions: ['Misthalin'],
    // The walkthrough pins Mudfoot south of the cow field, then three outdoor outlaw fights.
    locations: [
      { id: 'lumbridge-general-store', label: "Lumbridge General Store and Lozar's house", standardAreas: ['Lumbridge'], chunkOptions: [{ cx: 50, cy: 50 }] },
      { id: 'lumbridge-chicken-field', label: 'Chicken field south of the windmill', standardAreas: ['Lumbridge'], chunkOptions: [{ cx: 49, cy: 51 }] },
      { id: 'ham-hideout', label: 'Outside the H.A.M. hideout', standardAreas: ['Lumbridge'], chunkOptions: [{ cx: 49, cy: 50 }] },
      { id: 'lumbridge-graveyard', label: 'Warrior outlaw in Lumbridge Graveyard', standardAreas: ['Lumbridge'], chunkOptions: [{ cx: 50, cy: 49 }] },
    ],
    skills: {}, prereqs: [], points: 1,
    difficulty: DropSource.QUEST_NOVICE
  },
  // A members' quest (3 Nov 2026), left here so the order of QUEST_DATA does not move.
  'The Writing\'s on the Wall': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'The Writing\'s on the Wall', name: 'The Writing\'s on the Wall',
    regions: ['Piscarilius'],
    // Released 3 Nov 2026: starts with Betty at Land's End, then (Wiki rev 15412011) her uncle's
    // house by the Tithe Farm (27,55), Captain Jensen's body upstairs in Port Piscarilius (1755,3780),
    // the War Tent (23,56) and the commissioner's house with Kyle (22,56) in Shayzien, and the
    // island west of Watson's house (1615,3582, 25,55).
    locations: [
      { id: 'lands-end', label: "Land's End", standardAreas: ["Land's End"], chunkOptions: [{ cx: 23, cy: 53 }] },
      { id: 'bettys-uncles-house', label: "Betty's uncle's house by the Tithe Farm", standardAreas: ['Hosidius'], chunkOptions: [{ cx: 27, cy: 55 }] },
      { id: 'captain-jensens-bed', label: "Captain Jensen's top-floor bed", standardAreas: ['Piscarilius'], chunkOptions: [{ cx: 27, cy: 58 }] },
      { id: 'captain-jensens-house', label: "Captain Jensen's body and the Piscarilius jail cell", standardAreas: ['Arceuus'], chunkOptions: [{ cx: 27, cy: 59 }] },
      { id: 'shayzien-war-tent', label: 'War Tent in the Shayzien Encampment', standardAreas: ['Shayzien'], chunkOptions: [{ cx: 23, cy: 56 }] },
      { id: 'shayzien-commissioners-house', label: "The commissioner's house in Shayzien", standardAreas: ['Shayzien'], chunkOptions: [{ cx: 22, cy: 56 }] },
      { id: 'river-hos-island', label: "Island west of Watson's house", standardAreas: ['Hosidius'], chunkOptions: [{ cx: 25, cy: 55 }] },
    ],
    skills: { 'Agility': 22, 'Thieving': 20 }, prereqs: [], points: 1, series: 'Twisted Tales',
    difficulty: DropSource.QUEST_INTERMEDIATE
  },

  // --- P2P Quests ---
  'Druidic Ritual': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Druidic Ritual', name: 'Druidic Ritual',
    regions: ["Asgarnia"],
    locations: [
      { id: "north-taverley", label: "North Taverley", standardAreas: ["Taverley"], chunkOptions: [{ cx: 45, cy: 54 }] },
      { id: "south-taverley", label: "South Taverley", standardAreas: ["Taverley"], chunkOptions: [{ cx: 45, cy: 53 }] },
    ],
    skills: {}, prereqs: [], points: 4,
    difficulty: DropSource.QUEST_NOVICE
  },
  'Lost City': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Lost City', name: 'Lost City',
    equipmentRequirements: [{ slot: 'Weapon', tier: 1, reason: 'Wield the dramen staff to enter Zanaris' }],
    regions: ['Lumbridge', 'Zanaris', 'Entrana'],
    skills: { 'Crafting': 31, 'Woodcutting': 36 }, prereqs: [], points: 3,
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Witch\'s House': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Witch\'s House', name: 'Witch\'s House',
    regions: ['Taverley'],
    skills: {}, prereqs: [], points: 4,
    // Items checked on the Wiki: Leather gloves (worn).
    equipmentRequirements: [
      { slot: 'Gloves', tier: 1, reason: 'Equip leather gloves (or listed gloves) to go through the gate' },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Merlin\'s Crystal': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Merlin\'s Crystal', name: 'Merlin\'s Crystal',
    regions: ['Camelot', 'Seers\' Village', 'Catherby', 'Taverley', 'Port Sarim', 'Varrock'],
    skills: {}, prereqs: [], points: 6, series: 'Camelot',
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Heroes\' Quest': {
    kind: 'quest', accessPolicy: 'regions-and-locations',
    id: 'Heroes\' Quest', name: 'Heroes\' Quest',
    regions: ['Taverley', 'Port Sarim', 'Entrana', 'Varrock', 'Brimhaven'],
    locations: [LOCATIONS.lavaMazeEntrance],
    skills: { 'Quest Points': 55, 'Cooking': 53, 'Fishing': 53, 'Herblore': 25, 'Mining': 50 }, prereqs: ['Shield of Arrav', 'Lost City', 'Merlin\'s Crystal', 'Dragon Slayer I'], points: 1,
    // Slots checked on the Wiki (23 Oct): ice gloves.
    equipmentRequirements: [
      { slot: 'Gloves', tier: 1, reason: 'Wear the ice gloves to pick up the fire feather' },
    ],
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'Scorpion Catcher': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Scorpion Catcher', name: 'Scorpion Catcher',
    regions: ['Barbarian Outpost', 'Seers\' Village', 'Taverley', 'Edgeville'],
    skills: { 'Prayer': 31 }, prereqs: ['Alfred Grimhand\'s Barcrawl'], points: 1,
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Family Crest': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Family Crest', name: 'Family Crest',
    regions: ["Asgarnia","Kandarin","Misthalin","Kharidian Desert"],
    locations: [
      { id: "dimintheis-house", label: "Dimintheis's house in south-east Varrock", standardAreas: ["Varrock"], chunkOptions: [{ cx: 51, cy: 53 }] },
      { id: "witchaven", label: "Witchaven", standardAreas: ["Witchaven"], chunkOptions: [{ cx: 42, cy: 51 }] },
      { id: "catherby", label: "Caleb's house in Catherby", standardAreas: ["Catherby"], chunkOptions: [{ cx: 44, cy: 53 }] },
      { id: "dwarven-mine-boot", label: "Boot in the Dwarven Mine", standardAreas: ["Dwarven Mine"], chunkOptions: [{ cx: 47, cy: 53 }, { cx: 47, cy: 52 }] },
      { id: "edgeville-dungeon-chronozon", label: "Chronozon in Edgeville Dungeon", standardAreas: ["Edgeville"], chunkOptions: [{ cx: 48, cy: 54 }] },
      { id: "north-al-kharid", label: "North Al Kharid", standardAreas: ["Al Kharid"], chunkOptions: [{ cx: 51, cy: 50 }] },
      { id: "al-kharid-mine", label: "Al Kharid mine", standardAreas: ["Al Kharid"], chunkOptions: [{ cx: 51, cy: 51 }] },
      { id: "jolly-boar-inn", label: "Jolly Boar Inn", standardAreas: ["Varrock"], chunkOptions: [{ cx: 51, cy: 54 }] },
    ],
    skills: { 'Mining': 40, 'Smithing': 40, 'Magic': 59, 'Crafting': 40 }, prereqs: [], points: 1,
    // Items checked on the Wiki: Cooked shrimps, salmon, tuna, bass, swordfish. No shop sells cooked
    // shrimps, so Food Shops alone is no route (23 Nov).
    oneOf: [
      { skills: { 'Fishing': 50, 'Cooking': 45 } },
      { skills: { 'Cooking': 45 }, merchants: ['Fishing Shops', 'General Stores'] },
    ],
    difficulty: DropSource.QUEST_EXPERIENCED,
    // Alternatives rechecked on the Wiki (13 Oct): raw fish also from Fishing Shops, cooked at 45 Cooking.
  },
  'Tribal Totem': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Tribal Totem', name: 'Tribal Totem',
    regions: ['Brimhaven', 'East Ardougne'],
    skills: { 'Thieving': 21 }, prereqs: [], points: 1,
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Fishing Contest': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Fishing Contest', name: 'Fishing Contest',
    regions: ['Hemenster', 'Taverley', 'Seers\' Village'],
    skills: { 'Fishing': 10 }, prereqs: [], points: 1,
    difficulty: DropSource.QUEST_NOVICE
  },
  'Monk\'s Friend': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Monk\'s Friend', name: 'Monk\'s Friend',
    regions: ['Kandarin'],
    locations: [
      { id: 'ardougne-monastery', label: 'Ardougne Monastery', standardAreas: ['East Ardougne'], chunkOptions: [{ cx: 40, cy: 50 }] },
    ],
    skills: {}, prereqs: [], points: 1,
    difficulty: DropSource.QUEST_NOVICE
  },
  'Temple of Ikov': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Temple of Ikov', name: 'Temple of Ikov',
    regions: ['Hemenster', 'East Ardougne', 'Edgeville'],
    skills: { 'Thieving': 42 }, prereqs: [], points: 1, series: 'Mahjarrat',
    // Items checked on the Wiki: Ranged weapon, Pendant of Lucien, Boots of lightness.
    equipmentRequirements: [
      { slot: 'Weapon', tier: 1, reason: 'Bow (yew+) or thrown weapon e.g. iron darts must be equipped vs Fire Warrior' },
      { slot: 'Ammo', tier: 1, reason: 'Ice arrows (given in quest) must be equipped' },
      { slot: 'Neck', tier: 1, reason: 'Pendant of Lucien must be equipped to open the north door/cross bridge' },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Clock Tower': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Clock Tower', name: 'Clock Tower',
    regions: ['East Ardougne'],
    skills: {}, prereqs: [], points: 1,
    difficulty: DropSource.QUEST_NOVICE
  },
  'Holy Grail': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Holy Grail', name: 'Holy Grail',
    regions: ['Camelot', 'Seers\' Village', 'Entrana', 'Goblin Village', 'Draynor Village', 'Brimhaven'],
    skills: { 'Attack': 20 }, prereqs: ['Merlin\'s Crystal'], points: 2, series: 'Camelot',
    // Items checked on the Wiki: Excalibur (wielded).
    equipmentRequirements: [
      { slot: 'Weapon', tier: 3, reason: 'Wield Excalibur (20 Attack) for the killing blow on the Black Knight Titan' },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Tree Gnome Village': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Tree Gnome Village', name: 'Tree Gnome Village',
    regions: ['Gnome Village', 'Khazard Battlefield', 'West Ardougne'],
    skills: {}, prereqs: [], points: 2, series: 'Gnome',
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Fight Arena': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Fight Arena', name: 'Fight Arena',
    regions: ['Fight Arena'],
    skills: {}, prereqs: [], points: 2, series: 'Mahjarrat',
    // Items checked on the Wiki: Khazard armour (worn).
    equipmentRequirements: [
      { slot: 'Head', tier: 1, reason: 'Wear Khazard helmet to enter the prison' },
      { slot: 'Body', tier: 1, reason: 'Wear Khazard platebody to enter the prison' },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Hazeel Cult': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Hazeel Cult', name: 'Hazeel Cult',
    regions: ['East Ardougne'],
    skills: {}, prereqs: [], points: 1, series: 'Mahjarrat',
    difficulty: DropSource.QUEST_NOVICE
  },
  'Sheep Herder': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Sheep Herder', name: 'Sheep Herder',
    regions: ['East Ardougne'],
    skills: {}, prereqs: [], points: 4,
    // Slots checked on the Wiki (23 Oct): plague suit and cattleprod.
    equipmentRequirements: [
      { slot: 'Body', tier: 1, reason: 'Wear the plague jacket in the sheep enclosure' },
      { slot: 'Legs', tier: 1, reason: 'Wear the plague trousers in the sheep enclosure' },
      { slot: 'Weapon', tier: 1, reason: 'Wield the cattleprod to herd the sheep' },
    ],
    difficulty: DropSource.QUEST_NOVICE
  },
  'Plague City': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Plague City', name: 'Plague City',
    equipmentRequirements: [{ slot: 'Head', tier: 1, reason: 'Wear the gas mask when entering West Ardougne from the sewer' }],
    regions: ['Kandarin'],
    locations: [
      { id: 'east-ardougne-edmond', label: "Edmond's house in East Ardougne", standardAreas: ['East Ardougne'], chunkOptions: [{ cx: 40, cy: 52 }] },
      { id: 'west-ardougne', label: 'West Ardougne', standardAreas: ['West Ardougne'], chunkOptions: [{ cx: 39, cy: 51 }] },
    ],
    skills: {}, prereqs: [], points: 1, series: 'Elf',
    // Items checked on the Wiki: Chocolate bar; Snape grass.
    oneOf: [
      { merchants: ['Food Shops'], anyOfRegions: ['Rimmington', 'Hosidius', 'Karamja', 'Waterbirth Island'] },
      { skills: { 'Farming': 61 }, merchants: ['Food Shops'] },
      { merchants: ['Cooking Shops'], anyOfRegions: ['Rimmington', 'Hosidius', 'Karamja', 'Waterbirth Island'] },
      { skills: { 'Farming': 61 }, merchants: ['Cooking Shops'] },
      { regions: ['Zanaris'], quests: ['Lost City'], anyOfRegions: ['Rimmington', 'Hosidius', 'Karamja', 'Waterbirth Island'] },
      { skills: { 'Farming': 61 }, regions: ['Zanaris'], quests: ['Lost City'] },
      { skills: { 'Cooking': 32 }, anyOfRegions: ['Rimmington', 'Hosidius', 'Karamja', 'Waterbirth Island'], guilds: ["Cooks' Guild"] },
      { skills: { 'Farming': 61, 'Cooking': 32 }, guilds: ["Cooks' Guild"] },
    ],
    difficulty: DropSource.QUEST_NOVICE,
    // Alternatives rechecked on the Wiki (13 Oct): snape grass also spawns on Waterbirth Island; chocolate bars also spawn in the Cooks' Guild
    // (entered at Cooking 32, 23 Nov; the chef's hat is the Head T1 above).
  },
  'Sea Slug': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Sea Slug', name: 'Sea Slug',
    regions: ['Kandarin'],
    locations: [
      { id: 'witchaven-coast', label: 'Witchaven coast', standardAreas: ['Witchaven'], chunkOptions: [{ cx: 42, cy: 51 }] },
      { id: 'fishing-platform', label: 'Fishing Platform', standardAreas: ['Witchaven'], chunkOptions: [{ cx: 43, cy: 51 }] },
    ],
    skills: { 'Firemaking': 30 }, prereqs: [], points: 1, series: 'Temple Knight',
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Waterfall Quest': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Waterfall Quest', name: 'Waterfall Quest',
    regions: ['Gnome Village', 'Baxtorian Falls'],
    skills: {}, prereqs: [], points: 1,
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Biohazard': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Biohazard', name: 'Biohazard',
    equipmentRequirements: [
      { slot: 'Head', tier: 1, reason: 'Wear the gas mask for the plague-sample route' },
      { slot: 'Body', tier: 1, reason: 'Wear the medical gown to enter the Mourner headquarters' },
      { slot: 'Legs', tier: 1, reason: 'Wear the priest gown to see Guidor in Varrock' },
    ],
    regions: ['East Ardougne', 'West Ardougne', 'Rimmington', 'Varrock'],
    skills: {}, prereqs: ['Plague City'], points: 3, series: 'Elf',
    difficulty: DropSource.QUEST_NOVICE
  },
  'Jungle Potion': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Jungle Potion', name: 'Jungle Potion',
    regions: ['Tai Bwo Wannai', 'Shilo Village'],
    skills: { 'Herblore': 3 }, prereqs: ['Druidic Ritual'], points: 1,
    difficulty: DropSource.QUEST_NOVICE
  },
  'The Grand Tree': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'The Grand Tree', name: 'The Grand Tree',
    regions: ['Tree Gnome Stronghold', 'Yanille', 'Ship Yard'],
    skills: { 'Agility': 25 }, prereqs: [], points: 5, series: 'Gnome',
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Shilo Village': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Shilo Village', name: 'Shilo Village',
    regions: ['Shilo Village', 'Tai Bwo Wannai'],
    skills: { 'Crafting': 20, 'Agility': 32, 'Smithing': 4 }, prereqs: ['Jungle Potion'], points: 2,
    // Slots checked on the Wiki (23 Oct): Beads of the Dead.
    equipmentRequirements: [
      { slot: 'Neck', tier: 1, reason: "Wear the Beads of the Dead to enter Rashiliyia's tomb" },
    ],
    // Items checked on the Wiki: Bronze wire.
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Underground Pass': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Underground Pass', name: 'Underground Pass',
    regions: ['East Ardougne', 'West Ardougne'],
    skills: { 'Ranged': 25 }, prereqs: ['Biohazard'], points: 5, series: 'Elf',
    // Slots checked on the Wiki (23 Oct): Klank's gauntlets (the Zamorak robes need Body and Legs, which Biohazard already needs).
    // Items checked on the Wiki (23 Nov): Bow and arrows, equipped to shoot the bridge guide rope (Regicide inherits these).
    equipmentRequirements: [
      { slot: 'Gloves', tier: 2, reason: "Wear Klank's gauntlets to take Iban's dove" },
      { slot: 'Weapon', tier: 1, reason: 'Wield a bow to fire the lit arrow at the bridge guide rope' },
      { slot: 'Ammo', tier: 1, reason: 'Equip the lit fire arrow to shoot the bridge guide rope' },
    ],
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'Observatory Quest': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Observatory Quest', name: 'Observatory Quest',
    regions: ['Kandarin'],
    locations: [
      { id: 'observatory', label: 'Observatory and Observatory Dungeon', standardAreas: ['Observatory'], chunkOptions: [{ cx: 38, cy: 49 }] },
    ],
    skills: {}, prereqs: [], points: 2,
    // Items checked on the Wiki (23 Nov): Molten glass (no shop sells it).
    preparationRequirements: [{
      skill: 'Crafting', level: 1, action: 'make molten glass',
      alternative: 'molten glass from the Thermonuclear smoke devil, the Phantom Muspah or the Monumental chest',
    }],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'The Tourist Trap': {
    kind: 'quest', accessPolicy: 'regions-and-locations',
    id: 'The Tourist Trap', name: 'The Tourist Trap',
    equipmentRequirements: [
      { slot: 'Body', tier: 1, reason: 'Wear the slave shirt inside the mining camp' },
      { slot: 'Legs', tier: 1, reason: 'Wear the slave robe inside the mining camp' },
      { slot: 'Boots', tier: 1, reason: 'Wear the slave boots inside the mining camp' },
    ],
    regions: ['Bedabin Camp', 'Shantay Pass'],
    locations: [
      // The Desert Mining Camp (51,47) belongs to Shantay Pass; it is just south of the Shantay Pass (51,48).
      { id: 'desert-mining-camp', label: 'Desert Mining Camp', standardAreas: ['Shantay Pass'], chunkOptions: [{ cx: 51, cy: 47 }] },
    ],
    skills: { 'Fletching': 10, 'Smithing': 20 }, prereqs: [], points: 2,
    // The desert clothes: the Shantay Pass and Bandit Camp general stores, or Raetul's cloth store in Sophanem.
    oneOf: [{ merchants: ['General Stores'] }, { regions: ['Sophanem'], merchants: ['Clothes Shops'] }],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Watchtower': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Watchtower', name: 'Watchtower',
    regions: ['Yanille', 'Feldip Hills'],
    skills: { 'Magic': 14, 'Thieving': 15, 'Agility': 25, 'Herblore': 14, 'Mining': 40 }, prereqs: [], points: 4,
    // Items checked on the Wiki: Gold bar.
    oneOf: [
      { skills: { 'Smithing': 40 } },
      { skills: { 'Magic': 33 }, regions: ['Varrock'] },
      { quests: ['Dragon Slayer I'], regions: ['Corsair Cove'] },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Dwarf Cannon': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Dwarf Cannon', name: 'Dwarf Cannon',
    regions: ["Kandarin","Asgarnia"],
    locations: [
      { id: "coal-truck-mine", label: "Coal Truck Mine", standardAreas: ["Seers' Village"], chunkOptions: [{ cx: 40, cy: 54 }] },
      { id: "baxtorian-falls", label: "Baxtorian Falls", standardAreas: ["Baxtorian Falls"], chunkOptions: [{ cx: 39, cy: 54 }] },
      { id: "asgarnian-road", label: "Asgarnian road by the Dwarven Mine", standardAreas: ["Dwarven Mine"], chunkOptions: [{ cx: 47, cy: 53 }] },
      // Gilob's remains on the watchtower and the Goblin Cave's mouth, both in 40,53.
      { id: "fishing-guild-watchtower", label: "Watchtower and Goblin Cave by the Fishing Guild", standardAreas: ["Fishing Guild"], chunkOptions: [{ cx: 40, cy: 53 }] },
    ],
    skills: {}, prereqs: [], points: 1,
    difficulty: DropSource.QUEST_NOVICE
  },
  'Murder Mystery': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Murder Mystery', name: 'Murder Mystery',
    regions: ['Kandarin'],
    locations: [{
      id: 'sinclair-mansion', label: 'Sinclair Mansion',
      standardAreas: ["Seers' Village"],
      chunkOptions: [{ cx: 42, cy: 55 }],
    }, {
      id: 'seers-village', label: "Seers' Village",
      standardAreas: ["Seers' Village"],
      chunkOptions: [{ cx: 42, cy: 54 }],
    }],
    skills: {}, prereqs: [], points: 3,
    difficulty: DropSource.QUEST_NOVICE
  },
  'The Dig Site': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'The Dig Site', name: 'The Dig Site',
    regions: ['Varrock', 'Digsite'],
    skills: { 'Agility': 10, 'Herblore': 10, 'Thieving': 25 }, prereqs: [], points: 2, series: 'Mahjarrat',
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Gertrude\'s Cat': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Gertrude\'s Cat', name: 'Gertrude\'s Cat',
    regions: ['Misthalin'],
    locations: [
      { id: 'west-varrock', label: "Gertrude's house in west Varrock", standardAreas: ['Varrock'], chunkOptions: [{ cx: 49, cy: 53 }] },
      { id: 'varrock-square', label: 'Varrock square', standardAreas: ['Varrock'], chunkOptions: [{ cx: 50, cy: 53 }] },
      LOCATIONS.lumberYard,
    ],
    skills: {}, prereqs: [], points: 1,
    // The raw sardine: bought from a fishing shop such as Gerrant's Fishy
    // Business, or caught at 5 Fishing with a rod (it spawns) and bait (men,
    // women and muggers drop it).
    oneOf: [{ merchants: ['Fishing Shops'] }, { skills: { Fishing: 5 } }],
    difficulty: DropSource.QUEST_NOVICE
  },
  'Legends\' Quest': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Legends\' Quest', name: 'Legends\' Quest',
    regions: ['Legends\' Guild', 'Kharazi Jungle', 'Tai Bwo Wannai'],
    skills: { 'Quest Points': 107, 'Herblore': 45, 'Prayer': 42, 'Strength': 50, 'Agility': 50, 'Thieving': 50, 'Crafting': 50, 'Smithing': 50, 'Mining': 52, 'Woodcutting': 50, 'Magic': 56 }, 
    prereqs: ['Family Crest', 'Heroes\' Quest', 'Shilo Village', 'Underground Pass', 'Waterfall Quest'], points: 4,
    // Items checked on the Wiki: Rune, dragon or infernal axe; Soul rune; Lockpicks.
    oneOf: [
      { skills: { 'Smithing': 86 }, merchants: ['Magic Shops'] },
      { skills: { 'Smithing': 86, 'Runecraft': 90 } },
      { skills: { 'Smithing': 86 }, regions: ['Mage Training Arena'] },
      { merchants: ['Axe Shops', 'Magic Shops'] },
      { skills: { 'Runecraft': 90 }, merchants: ['Axe Shops'] },
      { merchants: ['Axe Shops'], regions: ['Mage Training Arena'] },
    ],
    difficulty: DropSource.QUEST_MASTER,
    // Alternatives rechecked on the Wiki (13 Oct): lockpicks are pickpocketed from rogues and bandits, so they are no longer gated; soul runes also from the Mage Training Arena.
  },
  'Big Chompy Bird Hunting': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Big Chompy Bird Hunting', name: 'Big Chompy Bird Hunting',
    regions: ['Feldip Hills'],
    skills: { 'Fletching': 5, 'Cooking': 30, 'Ranged': 30 }, prereqs: [], points: 2,
    // Items checked on the Wiki: Ogre bow.
    equipmentRequirements: [
      { slot: 'Weapon', tier: 1, reason: 'Wield the ogre bow with ogre arrows to hunt the chompy' },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Elemental Workshop I': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Elemental Workshop I', name: 'Elemental Workshop I',
    regions: ["Kandarin"],
    locations: [
      { id: "elemental-workshop", label: "Elemental Workshop in Seers' Village", standardAreas: ["Seers' Village"], chunkOptions: [{ cx: 42, cy: 54 }] },
    ],
    skills: { 'Mining': 20, 'Smithing': 20, 'Crafting': 20 }, prereqs: [], points: 1, series: 'Elemental Workshop',
    difficulty: DropSource.QUEST_NOVICE
  },
  'Priest in Peril': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Priest in Peril', name: 'Priest in Peril',
    regions: ['Misthalin', 'Morytania'],
    locations: [
      { id: 'varrock-palace', label: 'Varrock Palace', standardAreas: ['Varrock'], chunkOptions: [{ cx: 50, cy: 54 }] },
      { id: 'paterdomus', label: 'Paterdomus Temple and mausoleum', standardAreas: ['Paterdomus'], chunkOptions: [{ cx: 53, cy: 54 }] },
    ],
    skills: {}, prereqs: [], points: 1,
    // Items checked on the Wiki: 50 rune or pure essence.
    difficulty: DropSource.QUEST_NOVICE,
    // Alternatives rechecked on the Wiki (13 Oct): essence is no longer gated: minotaurs in the Stronghold of Security (Misthalin) drop it.
  },
  'Nature Spirit': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Nature Spirit', name: 'Nature Spirit',
    regions: ['Morytania'],
    locations: [
      { id: 'paterdomus', label: 'Paterdomus and Drezel', standardAreas: ['Paterdomus'], chunkOptions: [{ cx: 53, cy: 54 }] },
      { id: 'nature-grotto', label: 'Nature Grotto in Mort Myre Swamp', standardAreas: ['Mort Myre Swamp'], chunkOptions: [{ cx: 53, cy: 52 }] },
    ],
    skills: {}, prereqs: ['Priest in Peril', 'The Restless Ghost'], points: 2,
    // Items checked on the Wiki: Silver sickle; Ghostspeak amulet (worn).
    equipmentRequirements: [
      { slot: 'Neck', tier: 1, reason: 'Equip amulet of ghostspeak to talk to Filliman' },
    ],
    // The sickle is crafted at Crafting 18 from a silver bar. The only shops that sell one (Ivan's,
    // Efaritay's and Old Man Ral's Supplies) open after Sins of the Father or The Blood Moon Rises,
    // which both need Nature Spirit, so Weapon Shops is no route (23 Nov).
    oneOf: [
      { skills: { 'Crafting': 18 } },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Death Plateau': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Death Plateau', name: 'Death Plateau',
    regions: ["Asgarnia"],
    locations: [
      { id: "burthorpe", label: "Burthorpe", standardAreas: ["Burthorpe"], chunkOptions: [{ cx: 45, cy: 55 }] },
      { id: "warriors-guild", label: "Warriors' Guild", standardAreas: ["Warriors' Guild"], chunkOptions: [{ cx: 44, cy: 55 }] },
      { id: "death-plateau", label: "Death Plateau", standardAreas: ["Burthorpe"], chunkOptions: [{ cx: 44, cy: 56 }] },
    ],
    skills: {}, prereqs: [], points: 1, series: 'Troll',
    // Items checked on the Wiki: 10 cooked trout.
    oneOf: [
      { skills: { 'Fishing': 20, 'Cooking': 15 } },
      { merchants: ['Food Shops'] },
      { skills: { 'Cooking': 15 }, merchants: ['Fishing Shops'], anyOfRegions: ['Port Roberts', 'The Summer Shore'] },
    ],
    difficulty: DropSource.QUEST_NOVICE,
    // Alternatives rechecked on the Wiki (13 Oct): raw trout also sold by Fishing Shops in Port Roberts and The Summer Shore.
  },
  'Troll Stronghold': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Troll Stronghold', name: 'Troll Stronghold',
    regions: ['Burthorpe'],
    skills: { 'Agility': 15 }, prereqs: ['Death Plateau'], points: 1, series: 'Troll',
    // Slots checked on the Wiki (23 Oct): climbing boots.
    equipmentRequirements: [
      { slot: 'Boots', tier: 1, reason: 'Wear climbing boots to climb the rocks to the arena' },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Tai Bwo Wannai Trio': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Tai Bwo Wannai Trio', name: 'Tai Bwo Wannai Trio',
    regions: ['Tai Bwo Wannai', 'Shilo Village', 'Brimhaven', 'Musa Point'],
    skills: { 'Agility': 15, 'Cooking': 30, 'Fishing': 5, 'Herblore': 34 }, prereqs: ['Jungle Potion'], points: 2,
    // The Karamjan rum: Zembo's wine shop at Musa Point, or the Dead Man's Chest bar in Brimhaven.
    oneOf: [{ merchants: ['Wine Traders'] }, { merchants: ['Bars & Inns'] }],
    // Items checked on the Wiki: Agility potion.
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Regicide': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Regicide', name: 'Regicide',
    regions: ['Tyras Camp', 'Iorwerth Camp', 'Isafdar', 'Arandar', 'East Ardougne', 'West Ardougne', 'Rimmington', 'Poison Waste'],
    skills: { 'Agility': 56, 'Crafting': 10 }, prereqs: ['Underground Pass'], points: 3, series: 'Elf',
    // Items checked on the Wiki: Limestone; Gloves. Limestone is sold only by Razmire Builders Merchants
    // in Mort'ton, which opens after Shades of Mort'ton (23 Nov).
    equipmentRequirements: [
      { slot: 'Gloves', tier: 1, reason: 'Gloves must be worn when using limestone on a furnace and grinding quicklime' },
    ],
    oneOf: [
      { skills: { 'Mining': 10 } },
      { merchants: ['Real Estate Agents'], regions: ["Mort'ton"], quests: ["Shades of Mort'ton"] },
    ],
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'Eadgar\'s Ruse': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Eadgar\'s Ruse', name: 'Eadgar\'s Ruse',
    regions: ['Burthorpe', 'Taverley', 'East Ardougne'],
    skills: { 'Herblore': 31 }, prereqs: ['Druidic Ritual', 'Troll Stronghold'], points: 1, series: 'Troll',
    // Items checked on the Wiki: Vodka (the only General Store with vodka is the Lighthouse store, open
    // after Horror from the Deep, 23 Nov).
    oneOf: [
      { merchants: ['Bars & Inns'] },
      { merchants: ['Food Shops'] },
      { merchants: ['General Stores'], regions: ['Lighthouse'], quests: ['Horror from the Deep'] },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Shades of Mort\'ton': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Shades of Mort\'ton', name: 'Shades of Mort\'ton',
    regions: ['Morytania'],
    locations: [
      { id: 'mortton', label: "Mort'ton and the Flamtaer Temple", standardAreas: ["Mort'ton"], chunkOptions: [{ cx: 54, cy: 51 }] },
    ],
    skills: { 'Crafting': 20, 'Firemaking': 5, 'Herblore': 15 }, prereqs: ['Priest in Peril'], points: 3,
    // Razmire sells the olive oil (his general store) and the timber beams (his builders' merchant).
    merchants: ['General Stores', 'Real Estate Agents'],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'The Fremennik Trials': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'The Fremennik Trials', name: 'The Fremennik Trials',
    regions: ['Rellekka'],
    skills: {}, prereqs: [], points: 3, series: 'Fremennik',
    // Items checked on the Wiki: Raw shark, manta ray or sea turtle (the only fishmonger with
    // raw shark is Frankie's Fishing Emporium in Port Piscarilius, 23 Nov).
    oneOf: [
      { skills: { 'Fishing': 76 } },
      { merchants: ['Food Shops'], regions: ['Canifis'] },
      { merchants: ['Fishing Shops'], regions: ['Piscarilius'] },
      { skills: { 'Thieving': 72 }, regions: ['East Ardougne'] },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE,
    // Alternatives rechecked on the Wiki (13 Oct): raw shark also from the Ardougne Castle chest (72 Thieving).
  },
  'Horror from the Deep': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Horror from the Deep', name: 'Horror from the Deep',
    regions: ['Lighthouse'],
    skills: { 'Agility': 35 }, prereqs: ["Alfred Grimhand's Barcrawl"], points: 2,
    // Items checked on the Wiki (23 Nov): Molten glass (no shop sells it).
    preparationRequirements: [{
      skill: 'Crafting', level: 1, action: 'make molten glass',
      alternative: 'molten glass from the Thermonuclear smoke devil, the Phantom Muspah or the Monumental chest',
    }],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Throne of Miscellania': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Throne of Miscellania', name: 'Throne of Miscellania',
    regions: ['Miscellania & Etceteria'],
    skills: {}, prereqs: ['The Fremennik Trials', 'Heroes\' Quest'], points: 1, series: 'Miscellania',
    // Items checked on the Wiki: Iron bar.
    difficulty: DropSource.QUEST_EXPERIENCED,
    // Alternatives rechecked on the Wiki (13 Oct): the iron bar is no longer gated: dwarves drop them.
  },
  'Monkey Madness I': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Monkey Madness I', name: 'Monkey Madness I',
    regions: ['Tree Gnome Stronghold', 'Ship Yard', 'Ape Atoll', 'East Ardougne'],
    skills: {}, prereqs: ['The Grand Tree', 'Tree Gnome Village'], points: 3, series: 'Gnome',
    // Items checked on the Wiki: Monkey greegree, M'speak amulet, 10th squad sigil (worn); Gold bar.
    equipmentRequirements: [
      { slot: 'Weapon', tier: 1, reason: 'Wield monkey greegree to become a monkey' },
      { slot: 'Neck', tier: 1, reason: "Wear M'speak amulet / 10th squad sigil" },
    ],
    oneOf: [
      { skills: { 'Smithing': 40 } },
      { quests: ['Goblin Diplomacy'] },
      { quests: ['Waterfall Quest'] },
      { quests: ['The Dig Site'] },
      { skills: { 'Magic': 33 }, regions: ['Varrock'] },
      { regions: ['Corsair Cove'], quests: ['Dragon Slayer I'] },
    ],
    difficulty: DropSource.QUEST_MASTER,
    // Alternatives rechecked on the Wiki (13 Oct): gold bar also by Telekinetic Grab in Varrock or the Corsair Cove spawn.
  },
  'Haunted Mine': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Haunted Mine', name: 'Haunted Mine',
    regions: ['Morytania'],
    locations: [
      LOCATIONS.abandonedMine,
    ],
    skills: { 'Crafting': 35 }, prereqs: ['Priest in Peril'], points: 2,
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'Troll Romance': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Troll Romance', name: 'Troll Romance',
    regions: ['Burthorpe', 'Warriors\' Guild', 'Mountain Camp'],
    skills: { 'Agility': 28, 'Smithing': 15 }, prereqs: ['Troll Stronghold'], points: 2,
    // Slots checked on the Wiki (23 Oct): sled.
    equipmentRequirements: [
      { slot: 'Weapon', tier: 1, reason: 'Wield the sled to ride down the mountain' },
    ],
    // Items checked on the Wiki: Iron bar; Maple logs; Bucket of wax.
    oneOf: [
      { skills: { 'Mining': 15, 'Woodcutting': 45 }, regions: ['Catherby', "Seers' Village"] },
      { skills: { 'Mining': 15, 'Firemaking': 50 }, regions: ['Catherby', "Seers' Village", 'Wintertodt Camp'] },
      { skills: { 'Woodcutting': 45 }, merchants: ['Ore Merchants'], regions: ['Catherby', "Seers' Village"] },
      { skills: { 'Firemaking': 50 }, merchants: ['Ore Merchants'], regions: ['Catherby', "Seers' Village", 'Wintertodt Camp'] },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE,
    // Alternatives rechecked on the Wiki (13 Oct): maple logs also from the Wintertodt reward cart.
  },
  'In Search of the Myreque': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'In Search of the Myreque', name: 'In Search of the Myreque',
    regions: ['Canifis', 'Mort Myre Swamp', 'Barrows'],
    skills: { 'Agility': 25 }, prereqs: ['Nature Spirit'], points: 2, series: 'Myreque',
    // Items checked on the Wiki: Steel longsword, 2 steel shortswords, steel mace, steel warhammer, steel dagger; 225 steel nails.
    oneOf: [
      { skills: { 'Smithing': 39 } },
      { skills: { 'Smithing': 34 }, merchants: ['Weapon Shops'] },
      { merchants: ['Weapon Shops', 'Sawmill Operators'] },
      { skills: { 'Smithing': 34 }, merchants: ['Sword Shops', 'Mace Shops', 'Warhammer Shops'] },
      { merchants: ['Sword Shops', 'Mace Shops', 'Warhammer Shops', 'Sawmill Operators'] },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Creature of Fenkenstrain': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Creature of Fenkenstrain', name: 'Creature of Fenkenstrain',
    regions: ['Canifis', 'Fenkenstrain\'s Castle', 'Haunted Woods'],
    skills: { 'Crafting': 20, 'Thieving': 25, 'Smithing': 4 }, prereqs: ["Priest in Peril"],
    questProgress: [{ quest: 'The Restless Ghost', label: 'Started The Restless Ghost' }], points: 2,
    // Slots checked on the Wiki (23 Oct): ghostspeak amulet.
    equipmentRequirements: [
      { slot: 'Neck', tier: 1, reason: 'Wear the ghostspeak amulet to talk to the Gardener Ghost' },
    ],
    // Items checked on the Wiki: 3 bronze wire; Silver bar.
    oneOf: [
      { skills: { 'Mining': 20, 'Smithing': 20 } },
      { merchants: ['Silver Shops'] },
      { skills: { 'Thieving': 50 }, regions: ['East Ardougne'] },
      { regions: ['Barbarian Village'] },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE,
    // Alternatives rechecked on the Wiki (13 Oct): silver bar also from the East Ardougne silver stall (50 Thieving) or Stronghold of Security flesh crawlers.
  },
  'Roving Elves': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Roving Elves', name: 'Roving Elves',
    regions: ['Isafdar', 'Baxtorian Falls'],
    skills: { Agility: 56 }, prereqs: ['Regicide', 'Waterfall Quest'], points: 1, series: 'Elf',
    skillAlternatives: [{
      skill: 'Agility', quests: [],
      manualRequirements: ['Can reach Islwyn in Isafdar using a permitted charter ship to Port Tyras or an Iorwerth camp teleport'],
    }],
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'Ghosts Ahoy': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Ghosts Ahoy', name: 'Ghosts Ahoy',
    equipmentRequirements: [
      { slot: 'Neck', tier: 1, reason: 'Wear the enchanted ghostspeak amulet to command Necrovarus' },
      { slot: 'Head', tier: 1, reason: 'Wear the bedsheet disguise to gather signatures' },
      { slot: 'Gloves', tier: 1, reason: 'Wear gloves to pick nettles for the nettle tea' },
    ],
    regions: ['Port Phasmatys', 'Fenkenstrain\'s Castle', 'Dragontooth Island'],
    skills: { 'Agility': 25, 'Cooking': 20 }, prereqs: ['Priest in Peril', 'The Restless Ghost'], points: 2,
    // Items checked on the Wiki: Oak longbow; Silk; Nettle tea (nettles are picked wearing gloves, 23 Nov).
    // The only General Store with silk is Durrik's Goods in the Deepfin Mine (Sailing 67, 23 Nov).
    oneOf: [
      { skills: { 'Fletching': 25, 'Thieving': 20 } },
      { skills: { 'Fletching': 25 }, merchants: ['Clothes Shops'] },
      { skills: { 'Fletching': 25 }, merchants: ['Silk Shops'] },
      { skills: { 'Fletching': 25, 'Sailing': 67 }, merchants: ['General Stores'], regions: ['Deepfin Point'], quests: ['Pandemonium'] },
      { skills: { 'Thieving': 20 }, merchants: ['Archery Shops'] },
      { merchants: ['Archery Shops', 'Clothes Shops'] },
      { merchants: ['Archery Shops', 'Silk Shops'] },
      { skills: { 'Sailing': 67 }, merchants: ['Archery Shops', 'General Stores'], regions: ['Deepfin Point'], quests: ['Pandemonium'] },
      { skills: { 'Fletching': 25 }, regions: ['Civitas illa Fortis'] },
      { merchants: ['Archery Shops'], regions: ['Civitas illa Fortis'] },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE,
    // Alternatives rechecked on the Wiki (13 Oct): silk also spawns in Civitas illa Fortis.
  },
  'One Small Favour': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'One Small Favour', name: 'One Small Favour',
    regions: ['Feldip Hills', 'Port Khazard', 'East Ardougne', 'Seers\' Village', 'Catherby', 'Kharazi Jungle', 'Shilo Village', 'Taverley', 'Port Sarim', 'Falador', 'Draynor Village', 'Lumbridge', 'Varrock', 'Dwarven Mine', 'Barbarian Village'],
    // Petra and the Slagilith are in the Goblin Cave, whose mouth is between the Fishing Guild (40,53) and Hemenster (41,53).
    oneOf: [{ regions: ['Fishing Guild'] }, { regions: ['Hemenster'] }],
    skills: { 'Agility': 36, 'Crafting': 25, 'Herblore': 18, 'Smithing': 30 }, prereqs: ['Rune Mysteries', 'Shilo Village'], points: 2,
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'Mountain Daughter': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Mountain Daughter', name: 'Mountain Daughter',
    regions: ['Mountain Camp', 'Rellekka'],
    oneOf: [{ regions: ['Taverley'] }, { regions: ['Catherby'] }],
    skills: { 'Agility': 20 }, prereqs: [], points: 2,
    // Items checked on the Wiki: Gloves (worn).
    equipmentRequirements: [
      { slot: 'Gloves', tier: 1, reason: 'Wear gloves to pick the fruit without taking damage and to get the seed' },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Between a Rock...': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Between a Rock...', name: 'Between a Rock...',
    equipmentRequirements: [{ slot: 'Head', tier: 1, reason: 'Wear the gold helmet to enter the cannon' }],
    regions: ['Keldagrim', 'Dwarven Mine', 'Taverley'],
    skills: { 'Defence': 30, 'Mining': 40, 'Smithing': 50 }, prereqs: ['Dwarf Cannon', 'Fishing Contest'], points: 2,
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'The Feud': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'The Feud', name: 'The Feud',
    regions: ['Al Kharid', 'Pollnivneach'],
    skills: { 'Thieving': 30 }, prereqs: [], points: 1,
    // The Kharidian headpiece and fake beard are sold by Ali Morrisane or the Pollnivneach general store.
    merchants: ['General Stores'],
    // Items checked on the Wiki: Desert disguise and gloves.
    equipmentRequirements: [
      { slot: 'Head', tier: 1, reason: 'Desert disguise (Kharidian headpiece + fake beard) must be equipped' },
      { slot: 'Gloves', tier: 1, reason: 'Gloves must be equipped for the villa job' },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'The Golem': {
    kind: 'quest', accessPolicy: 'regions-and-locations',
    id: 'The Golem', name: 'The Golem',
    regions: ['Ruins of Uzer', 'Varrock', 'Digsite'],
    locations: [
      // The desert phoenix's clay mine (53,49) belongs to Ruins of Uzer; it is just north-west of the Ruins of Uzer.
      { id: 'desert-phoenix', label: 'Desert phoenix north of Uzer', standardAreas: ['Ruins of Uzer'], chunkOptions: [{ cx: 53, cy: 49 }] },
    ],
    skills: { 'Crafting': 20, 'Thieving': 25 }, prereqs: [], points: 1,
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Desert Treasure I': {
    kind: 'quest', accessPolicy: 'regions-and-locations',
    id: 'Desert Treasure I', name: 'Desert Treasure I',
    skillAlternatives: [{ skill: 'Slayer', quests: ['Plague City'], manualRequirements: ['Have a gas mask from Plague City for the smoke dungeon (alternative to Slayer 10)'] }],
    regions: ['Bandit Camp', 'Bedabin Camp', 'Pollnivneach', 'Entrana', 'Burthorpe', 'Baxtorian Falls', 'Canifis', 'Mort Myre Swamp', 'Mountain Camp', 'Digsite', 'Draynor Village'],
    locations: [
      // The Jaldraocht Pyramid (50,45) belongs to Bandit Camp; it is reached on foot from the Bandit Camp (49,46).
      { id: 'jaldraocht-pyramid', label: 'Jaldraocht Pyramid', standardAreas: ['Bandit Camp'], chunkOptions: [{ cx: 50, cy: 45 }] },
    ],
    skills: { 'Thieving': 53, 'Firemaking': 50, 'Slayer': 10, 'Magic': 50 }, prereqs: ['The Dig Site', 'Temple of Ikov', 'The Tourist Trap', 'Troll Stronghold', 'Priest in Peril', 'Waterfall Quest'], points: 3, series: 'Mahjarrat',
    // Items checked on the Wiki: Spice; 20-50+ lockpicks; Facemask, ring of visibility, spiked boots; 12 magic logs; 6 steel bars; 6 molten glass (23 Nov).
    // The only General Store with spice is Durrik's Goods in the Deepfin Mine (Sailing 67, 23 Nov).
    preparationRequirements: [{
      skill: 'Crafting', level: 1, action: 'make molten glass',
      alternative: 'molten glass from the Thermonuclear smoke devil, the Phantom Muspah or the Monumental chest',
    }, {
      skill: 'Smithing', level: 30, action: 'smelt six steel bars',
      alternative: 'six steel bars from a permitted source',
    }, {
      skill: 'Woodcutting', level: 75, action: 'cut twelve magic logs',
      alternateRoute: { skills: { Firemaking: 50, Woodcutting: 50 }, regions: ['Wintertodt Camp'] },
      alternative: 'twelve magic logs from a permitted source',
    }],
    equipmentRequirements: [
      { slot: 'Head', tier: 1, reason: 'Wear a facemask/gas mask/slayer helmet in the Smoke Dungeon' },
      { slot: 'Ring', tier: 1, reason: 'Wear the ring of visibility for the Damis fight' },
      { slot: 'Boots', tier: 1, reason: 'Wear spiked boots to climb the ice ledge' },
    ],
    oneOf: [
      { merchants: ['Spice Shops'] },
      { merchants: ['Food Shops'] },
      { skills: { Sailing: 67 }, merchants: ['General Stores'], regions: ['Deepfin Point'], quests: ['Pandemonium'] },
      { skills: { Thieving: 65 }, anyOfRegions: ['East Ardougne', 'Civitas illa Fortis', 'Port Roberts', 'Prifddinas'] },
    ],
    difficulty: DropSource.QUEST_MASTER,
    // Alternatives rechecked on the Wiki (13 Oct): lockpicks are pickpocketed from bandits (53 Thieving); spice also from a spice stall (65 Thieving); Wintertodt gives magic logs at 50 Woodcutting.
  },
  'Icthlarin\'s Little Helper': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Icthlarin\'s Little Helper', name: 'Icthlarin\'s Little Helper',
    regions: ['Sophanem'],
    skills: {}, prereqs: ['Gertrude\'s Cat'], points: 2, series: 'Kharidian',
    // The linen is sold only by Raetul's cloth store in Sophanem.
    merchants: ['Clothes Shops'],
    // Items checked on the Wiki (23 Nov): Willow log. No shop sells one: cut it at Woodcutting 30, or
    // Vampyre Juvinates (In Aid of the Myreque) or swamp crabs (Priest in Peril) drop it.
    oneOf: [
      { skills: { 'Woodcutting': 30 } },
      { quests: ['In Aid of the Myreque'] },
      { quests: ['Priest in Peril'] },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Tears of Guthix': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Tears of Guthix', name: 'Tears of Guthix',
    regions: ['Misthalin'],
    locations: [{
      id: 'lumbridge-swamp-caves', label: 'Lumbridge Swamp Caves', standardAreas: ['Lumbridge'],
      chunkOptions: [{ cx: 49, cy: 49 }, { cx: 50, cy: 50 }]
    }],
    skills: { 'Firemaking': 49, 'Crafting': 20, 'Mining': 20, 'Quest Points': 43 }, prereqs: [], points: 1,
    // Items checked on the Wiki (23 Nov): Bullseye lantern or bullseye lantern (unf) for the sapphire lantern.
    // Ironman routes: smith the unf lantern, the Darkmeyer spawn, cave goblin pickpockets, wall beasts in
    // the Lumbridge Swamp Caves, Tarn's Lair skeletons, or Miltog's Lamps after Death to the Dorgeshuun.
    oneOf: [
      { skills: { 'Smithing': 49 } },
      { quests: ['Sins of the Father'], regions: ['Darkmeyer'] },
      { skills: { 'Thieving': 36 }, quests: ['Death to the Dorgeshuun'] },
      { skills: { 'Slayer': 35 } },
      { quests: ['Haunted Mine'] },
      { merchants: ['Candle Shops'], quests: ['Death to the Dorgeshuun'] },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Zogre Flesh Eaters': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Zogre Flesh Eaters', name: 'Zogre Flesh Eaters',
    regions: ['Feldip Hills', 'Yanille'],
    skills: { 'Smithing': 4, 'Herblore': 8, 'Ranged': 30 }, prereqs: ['Big Chompy Bird Hunting', 'Jungle Potion'], points: 1,
    // Items checked on the Wiki: Brutal arrows or Crumble Undead.
    difficulty: DropSource.QUEST_INTERMEDIATE,
    // Alternatives rechecked on the Wiki (13 Oct): brutal arrows or Crumble Undead only speed up the fight, so they are no longer gated.
  },
  'The Lost Tribe': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'The Lost Tribe', name: 'The Lost Tribe',
    regions: ['Lumbridge', 'Varrock', 'Goblin Village'],
    skills: { 'Agility': 13, 'Mining': 17, 'Thieving': 13 }, prereqs: ['Goblin Diplomacy', 'Rune Mysteries'], points: 1, series: 'Dorgeshuun',
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'The Giant Dwarf': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'The Giant Dwarf', name: 'The Giant Dwarf',
    regions: ['Keldagrim', 'Varrock', 'Port Sarim'],
    skills: { 'Crafting': 12, 'Firemaking': 16, 'Magic': 33, 'Thieving': 14, 'Smithing': 15 }, prereqs: [], points: 2, series: 'Red Axe',
    // Items checked on the Wiki: 3 cut sapphires; Iron bar; Redberry pie (23 Nov: the pies from The
    // Knight's Sword and Prying Times do not count). The pie is baked at Cooking 10 or bought from Yarnio
    // in Cam Torum; the Cooks' Guild pie shop needs Cooking 32.
    oneOf: [
      { skills: { 'Crafting': 20, 'Mining': 15, 'Cooking': 10 } },
      { skills: { 'Crafting': 20, 'Mining': 15 }, merchants: ['Food Shops'], regions: ['Cam Torum'] },
      { skills: { 'Crafting': 20, 'Cooking': 10 }, merchants: ['Ore Merchants'] },
      { skills: { 'Crafting': 20 }, merchants: ['Ore Merchants', 'Food Shops'], regions: ['Cam Torum'] },
      { skills: { 'Mining': 15, 'Cooking': 10 }, merchants: ['Gem Shops'] },
      { skills: { 'Mining': 15 }, merchants: ['Gem Shops', 'Food Shops'], regions: ['Cam Torum'] },
      { skills: { 'Cooking': 10 }, merchants: ['Gem Shops', 'Ore Merchants'] },
      { merchants: ['Gem Shops', 'Ore Merchants', 'Food Shops'], regions: ['Cam Torum'] },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Recruitment Drive': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Recruitment Drive', name: 'Recruitment Drive',
    regions: ['Asgarnia'],
    locations: [
      { id: 'west-falador', label: 'White Knights\' Castle and Falador Park', standardAreas: ['Falador'], chunkOptions: [{ cx: 46, cy: 52 }] },
    ],
    skills: {}, prereqs: ['Black Knights\' Fortress', 'Druidic Ritual'], points: 1, series: 'Temple Knight',
    difficulty: DropSource.QUEST_NOVICE
  },
  'Mourning\'s End Part I': {
    kind: 'quest', accessPolicy: 'regions-and-locations',
    id: 'Mourning\'s End Part I', name: 'Mourning\'s End Part I',
    regions: ['Lletya', 'Tyras Camp', 'Isafdar', 'Arandar', 'West Ardougne', 'Taverley', 'Rimmington', 'East Ardougne', 'Feldip Hills'],
    locations: [
      // The orchard by Jorral's Outpost (38,52) belongs to East Ardougne; it is on the road out of East Ardougne (39,52).
      { id: 'jorrals-orchard', label: "Apple orchard by Jorral's Outpost", standardAreas: ['East Ardougne'], chunkOptions: [{ cx: 38, cy: 52 }] },
    ],
    skills: { 'Ranged': 60, 'Thieving': 50 }, prereqs: ['Roving Elves', 'Big Chompy Bird Hunting', 'Sheep Herder'], points: 2, series: 'Elf',
    // Items checked on the Wiki: Leather; Magic logs; Dyes; Toad crunchies; Mourner outfit (worn).
    oneOf: [
      { skills: { 'Woodcutting': 75 }, merchants: ['Tanners', 'Clothes Shops', 'Food Shops'], regions: ['Tree Gnome Stronghold'] },
      { skills: { 'Woodcutting': 75 }, merchants: ['Tanners', 'Dye Shops', 'Food Shops'], regions: ['Tree Gnome Stronghold'] },
      { skills: { 'Woodcutting': 75, 'Magic': 78 }, merchants: ['Clothes Shops', 'Food Shops'], regions: ['Tree Gnome Stronghold'], quests: ['Lunar Diplomacy'] },
      { skills: { 'Woodcutting': 75, 'Magic': 78 }, merchants: ['Dye Shops', 'Food Shops'], regions: ['Tree Gnome Stronghold'], quests: ['Lunar Diplomacy'] },
      { skills: { 'Firemaking': 50, 'Woodcutting': 50 }, merchants: ['Tanners', 'Clothes Shops', 'Food Shops'], regions: ['Wintertodt Camp', 'Tree Gnome Stronghold'] },
      { skills: { 'Firemaking': 50, 'Woodcutting': 50 }, merchants: ['Tanners', 'Dye Shops', 'Food Shops'], regions: ['Wintertodt Camp', 'Tree Gnome Stronghold'] },
      { skills: { 'Firemaking': 50, 'Woodcutting': 50, 'Magic': 78 }, merchants: ['Clothes Shops', 'Food Shops'], regions: ['Wintertodt Camp', 'Tree Gnome Stronghold'], quests: ['Lunar Diplomacy'] },
      { skills: { 'Firemaking': 50, 'Woodcutting': 50, 'Magic': 78 }, merchants: ['Dye Shops', 'Food Shops'], regions: ['Wintertodt Camp', 'Tree Gnome Stronghold'], quests: ['Lunar Diplomacy'] },
    ],
    equipmentRequirements: [
      { slot: 'Head', tier: 1, reason: 'Wear the mourner gas mask to get into the Mourner headquarters' },
      { slot: 'Body', tier: 1, reason: 'Wear the mourner top to get into the Mourner headquarters' },
      { slot: 'Legs', tier: 1, reason: 'Wear the mourner trousers to get into the Mourner headquarters' },
      { slot: 'Gloves', tier: 1, reason: 'Wear the mourner gloves to get into the Mourner headquarters' },
      { slot: 'Boots', tier: 1, reason: 'Wear the mourner boots to get into the Mourner headquarters' },
      { slot: 'Cape', tier: 1, reason: 'Wear the mourner cloak to get into the Mourner headquarters' },
    ],
    difficulty: DropSource.QUEST_MASTER,
    // Alternatives rechecked on the Wiki (13 Oct): Wintertodt magic logs need 50 Woodcutting; Tan Leather needs Lunar Diplomacy.
  },
  'Forgettable Tale...': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Forgettable Tale...', name: 'Forgettable Tale of a Drunken Dwarf',
    regions: ['Keldagrim', 'Taverley'],
    skills: { 'Cooking': 22, 'Farming': 17 }, prereqs: ['The Giant Dwarf', 'Fishing Contest'], points: 2, series: 'Red Axe',
    // Items checked on the Wiki: Kebab and 2 beers.
    difficulty: DropSource.QUEST_INTERMEDIATE,
    // Alternatives rechecked on the Wiki (13 Oct): beer is no longer gated: it spawns in Barbarian Village and goblins drop it.
  },
  'Garden of Tranquillity': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Garden of Tranquillity', name: 'Garden of Tranquillity',
    regions: ['Varrock', 'Draynor Village', 'Edgeville', 'Falador', 'Burthorpe', 'East Ardougne', 'Catherby', 'Port Phasmatys', 'Taverley'],
    skills: { 'Farming': 25 }, prereqs: ['Creature of Fenkenstrain'], points: 2,
    // The plant cure, plant pot, trowel, secateurs and watering can come from farming shops.
    merchants: ['Farming Shops'],
    // Items checked on the Wiki: Ring of Charos (worn).
    equipmentRequirements: [
      { slot: 'Ring', tier: 1, reason: 'Wear the Ring of Charos for charm dialogue' },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'A Tail of Two Cats': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'A Tail of Two Cats', name: 'A Tail of Two Cats',
    regions: ['Burthorpe', 'Varrock', 'Sophanem'],
    skills: {}, prereqs: ['Icthlarin\'s Little Helper'], points: 2, series: 'Dragonkin',
    // Items checked on the Wiki: 4 potato seeds; Disguise and catspeak amulet; Seed dibber; Chocolate cake.
    equipmentRequirements: [
      { slot: 'Head', tier: 1, reason: "Wear the doctor's/nurse hat for the disguise" },
      { slot: 'Body', tier: 1, reason: "Wear the desert shirt/druid's robe top for the disguise" },
      { slot: 'Legs', tier: 1, reason: "Wear the desert robe/druid's robe for the disguise" },
      { slot: 'Neck', tier: 1, reason: 'Wear the catspeak amulet' },
    ],
    oneOf: [
      { skills: { 'Cooking': 50 }, merchants: ['Farming Shops'] },
      { merchants: ['Farming Shops'], quests: ["Gertrude's Cat"] },
      { skills: { 'Cooking': 50 }, quests: ['Barbarian Training'] },
      { quests: ['Barbarian Training', "Gertrude's Cat"] },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE,
    // Alternatives rechecked on the Wiki (13 Oct): seed dibber from Farming Shops or Barbarian Training; chocolate cake needs 50 Cooking or the Gertrude's Cat reward; potato seeds are a common drop.
  },
  'Wanted!': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Wanted!', name: 'Wanted!',
    regions: ['Falador', 'Taverley', 'Varrock', 'Canifis'],
    skills: { 'Quest Points': 32 }, prereqs: ['Recruitment Drive', 'The Lost Tribe', 'Priest in Peril', 'Enter the Abyss'], points: 1, series: 'Temple Knight',
    // Wiki ====Random items====: the 2nd, 4th and 6th chase stops are drawn at random per player, so
    // they are a check the player confirms, not a gate (24 Nov).
    manualRequirements: [
      "Access to all three random Solus chase stops, drawn from Rellekka, Musa Point, the Wizards' Tower, Ardougne Market (East Ardougne), Castle Wars, the Grand Tree (Tree Gnome Stronghold), the Slayer Tower, the Brimhaven pub, Ali Morrisane (Al Kharid), the Lumbridge Swamp Caves, Goblin Village, the Dragon Inn (Yanille), McGrubor's Wood (Seers' Village), Diango (Draynor Village) and the Shrine of Scorpius (Ourania Altar)",
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Mourning\'s End Part II': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Mourning\'s End Part II', name: 'Mourning\'s End Part II',
    regions: ['Lletya', 'West Ardougne'],
    skills: {}, prereqs: ['Mourning\'s End Part I'], points: 2, series: 'Elf',
    // Items checked on the Wiki: Full mourner outfit (worn).
    equipmentRequirements: [
      { slot: 'Head', tier: 1, reason: 'Mourner gas mask' },
      { slot: 'Body', tier: 1, reason: 'Mourner top' },
      { slot: 'Legs', tier: 1, reason: 'Mourner trousers' },
      { slot: 'Gloves', tier: 1, reason: 'Mourner gloves' },
      { slot: 'Boots', tier: 1, reason: 'Mourner boots' },
      { slot: 'Cape', tier: 1, reason: 'Mourner cloak' },
    ],
    difficulty: DropSource.QUEST_MASTER
  },
  'Rum Deal': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Rum Deal', name: 'Rum Deal',
    regions: ['Port Phasmatys', 'Braindeath Island'],
    skills: { 'Farming': 40, 'Prayer': 47, 'Slayer': 42, 'Crafting': 42, 'Fishing': 50 }, prereqs: ['Zogre Flesh Eaters', 'Priest in Peril'], points: 2, series: 'Pirate',
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'Shadow of the Storm': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Shadow of the Storm', name: 'Shadow of the Storm',
    regions: ['Al Kharid', 'Ruins of Uzer'],
    skills: { 'Crafting': 30 }, prereqs: ['Demon Slayer', 'The Golem'], points: 1, series: 'Demon Slayer',
    // Items checked on the Wiki: Silver bar.
    oneOf: [
      { skills: { 'Mining': 20, 'Smithing': 20 } },
      { merchants: ['Silver Shops'] },
      { skills: { 'Thieving': 50 }, regions: ['East Ardougne'] },
      { regions: ['Barbarian Village'] },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE,
    // Alternatives rechecked on the Wiki (13 Oct): silver bar also from the East Ardougne silver stall (50 Thieving) or Stronghold of Security flesh crawlers.
  },
  'Making History': {
    kind: 'quest', accessPolicy: 'regions-and-locations',
    id: 'Making History', name: 'Making History',
    regions: ['Observatory', 'East Ardougne', 'Rellekka', 'Port Phasmatys'],
    locations: [LOCATIONS.jorralsOutpost],
    skills: { 'Crafting': 24 }, prereqs: ['Priest in Peril', 'The Restless Ghost'], points: 3,
    // Items checked on the Wiki: Sapphire amulet (strung).
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Ratcatchers': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Ratcatchers', name: 'Ratcatchers',
    regions: ['Varrock', 'East Ardougne', 'Pollnivneach', 'Keldagrim', 'Port Sarim'],
    questProgress: [{ quest: 'The Giant Dwarf', label: 'Started The Giant Dwarf to access Keldagrim' }],
    skills: {}, prereqs: ['Icthlarin\'s Little Helper'], points: 2,
    // Slots checked on the Wiki (23 Oct): catspeak amulet.
    equipmentRequirements: [
      { slot: 'Neck', tier: 1, reason: "Wear the catspeak amulet for Smokin' Joe (not needed after Dragon Slayer II)" },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Spirits of the Elid': {
    kind: 'quest', accessPolicy: 'regions-and-locations',
    id: 'Spirits of the Elid', name: 'Spirits of the Elid',
    regions: ['Nardah'],
    locations: [
      // The Water Ravine (52,48) belongs to Nardah; you walk to it up the River Elid from Nardah.
      { id: 'water-ravine', label: 'Water Ravine at the source of the River Elid', standardAreas: ['Nardah'], chunkOptions: [{ cx: 52, cy: 48 }] },
      // The genie's cave (52,45) belongs to Nardah; it is across the River Elid from Nardah.
      { id: 'genie-cave', label: "Genie's cave", standardAreas: ['Nardah'], chunkOptions: [{ cx: 52, cy: 45 }] },
    ],
    skills: { 'Magic': 33, 'Ranged': 37, 'Mining': 37, 'Thieving': 37 }, prereqs: [], points: 2,
    // Slots checked on the Wiki (23 Oct): robes of Elidinis.
    equipmentRequirements: [
      { slot: 'Body', tier: 1, reason: 'Wear the robe of Elidinis top to open the shrine door' },
      { slot: 'Legs', tier: 1, reason: 'Wear the robe of Elidinis bottom to open the shrine door' },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Devious Minds': {
    kind: 'quest', accessPolicy: 'regions-and-locations',
    id: 'Devious Minds', name: 'Devious Minds',
    regions: ['Paterdomus', 'Entrana', 'Falador'],
    locations: [LOCATIONS.edgevilleDitch],
    skills: { 'Smithing': 65, 'Runecraft': 50, 'Fletching': 50 }, prereqs: ['Wanted!', 'Troll Stronghold', 'Doric\'s Quest'], points: 1, series: 'Mahjarrat',
    // Items checked on the Wiki: Bow string. The only shop with one is Uglug's in Jiggig, opened by selling
    // him a relicym's balm (Herblore 8, which Zogre Flesh Eaters itself needs) after starting Zogre Flesh Eaters (23 Nov).
    oneOf: [
      { skills: { 'Crafting': 10 } },
      { merchants: ['Archery Shops'], regions: ['Feldip Hills'], quests: ['Zogre Flesh Eaters'] },
    ],
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'The Hand in the Sand': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'The Hand in the Sand', name: 'The Hand in the Sand',
    regions: ['Yanille', 'Brimhaven', 'Entrana', 'Port Sarim'],
    skills: { 'Thieving': 17, 'Crafting': 49 }, prereqs: [], points: 1,
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Enakhra\'s Lament': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Enakhra\'s Lament', name: 'Enakhra\'s Lament',
    regions: ["Kharidian Desert"],
    locations: [
      { id: "desert-quarry-and-temple", label: "Desert Quarry and Enakhra's Temple", standardAreas: ["Bandit Camp"], chunkOptions: [{ cx: 49, cy: 45 }] },
    ],
    skills: { 'Crafting': 50, 'Magic': 39, 'Prayer': 43, 'Mining': 45 }, prereqs: [],
    manualRequirements: ["Must be on the standard spellbook"], points: 2, series: 'Mahjarrat',
    preparationRequirements: [{
      skill: 'Woodcutting', level: 45, action: 'cut the four types of logs',
      alternative: 'you have normal, oak, willow and maple logs from sources permitted by your run',
    }],
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'Cabin Fever': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Cabin Fever', name: 'Cabin Fever',
    regions: ['Port Phasmatys', 'Mos Le\'Harmless'],
    skills: { 'Ranged': 40, 'Smithing': 50, 'Crafting': 45, 'Agility': 42 }, prereqs: ['Pirate\'s Treasure', 'Rum Deal'], points: 2, series: 'Pirate',
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'Fairytale I - Growing Pains': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Fairytale I - Growing Pains', name: 'Fairytale I - Growing Pains',
    regions: ['Draynor Village', 'Falador', 'Mort Myre Swamp', 'Zanaris'],
    skills: {}, prereqs: ['Lost City', 'Nature Spirit'], points: 2, series: 'Fairytale',
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'RFD: The Cook': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'RFD: The Cook', name: 'RFD: Start (The Cook)',
    // The cook's items, for an ironman: Greenman's ale from the Dragon Inn bar
    // in Yanille, a rotten tomato from a Pelters' Veg Stall or the Shop of
    // Distaste, the fruit blast from Hudo's fruit and the cocktail gear in
    // the Gnome Stronghold, and an eye of newt from Betty in Port Sarim or a
    // herblore shop.
    regions: ['Lumbridge'],
    skills: { 'Cooking': 10 }, prereqs: ['Cook\'s Assistant'], points: 1, series: 'Recipe for Disaster',
    merchants: ['Vegetable Shops'],
    oneOf: [
      { merchants: ['Bars & Inns', 'Food Shops', 'Magic Shops'], regions: ['Yanille', 'Tree Gnome Stronghold', 'Port Sarim'] },
      { merchants: ['Bars & Inns', 'Food Shops', 'Herblore Shops'], regions: ['Yanille', 'Tree Gnome Stronghold'] },
      { merchants: ['Bars & Inns', 'Magic Shops'], regions: ['Yanille', 'Varrock', 'Port Sarim'], quests: ['The Dig Site'] },
      { merchants: ['Bars & Inns', 'Herblore Shops'], regions: ['Yanille', 'Varrock'], quests: ['The Dig Site'] },
      { merchants: ['Bars & Inns', 'Food Shops', 'Magic Shops'], regions: ['Aldarin', 'Tree Gnome Stronghold', 'Port Sarim'] },
      { merchants: ['Bars & Inns', 'Food Shops', 'Herblore Shops'], regions: ['Aldarin', 'Tree Gnome Stronghold'] },
      { merchants: ['Bars & Inns', 'Magic Shops'], regions: ['Aldarin', 'Varrock', 'Port Sarim'], quests: ['The Dig Site'] },
      { merchants: ['Bars & Inns', 'Herblore Shops'], regions: ['Aldarin', 'Varrock'], quests: ['The Dig Site'] },
      { merchants: ['General Stores', 'Food Shops', 'Magic Shops'], regions: ['Tree Gnome Stronghold', 'Port Sarim'], anyOfRegions: ['Lighthouse', 'Baxtorian Falls'] },
      { merchants: ['General Stores', 'Food Shops', 'Herblore Shops'], regions: ['Tree Gnome Stronghold'], anyOfRegions: ['Lighthouse', 'Baxtorian Falls'] },
      { merchants: ['General Stores', 'Magic Shops'], regions: ['Varrock', 'Port Sarim'], anyOfRegions: ['Lighthouse', 'Baxtorian Falls'], quests: ['The Dig Site'] },
      { merchants: ['General Stores', 'Herblore Shops'], regions: ['Varrock'], anyOfRegions: ['Lighthouse', 'Baxtorian Falls'], quests: ['The Dig Site'] },
    ],
    difficulty: DropSource.QUEST_NOVICE,
    // Alternatives rechecked on the Wiki (13 Oct): Greenman's ale also sold in Aldarin, the Lighthouse and by Rasolo; the fruit blast also comes from the Dig Site certificate reward.
  },
  'RFD: Dwarf': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'RFD: Dwarf', name: 'RFD: Dwarf',
    regions: ['Taverley', 'Falador'],
    skills: {}, prereqs: ['RFD: The Cook', 'Fishing Contest'], points: 1, series: 'Recipe for Disaster',
    // Items checked on the Wiki: Asgarnian ale (x4).
    oneOf: [
      { merchants: ['Bars & Inns'] },
      { skills: { 'Cooking': 24 } },
      { regions: ['Burthorpe'] },
    ],
    difficulty: DropSource.QUEST_NOVICE,
    // Alternatives rechecked on the Wiki (13 Oct): Asgarnian ale also spawns in the Burthorpe pub.
  },
  'RFD: Goblins': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'RFD: Goblins', name: 'RFD: Goblins',
    regions: ['Goblin Village'],
    skills: {}, prereqs: ['RFD: The Cook', 'Goblin Diplomacy'], points: 1, series: 'Recipe for Disaster',
    // Items checked on the Wiki: Spice or gnome spice; Orange.
    oneOf: [
      { merchants: ['Food Shops'] },
      { merchants: ['Spice Shops', 'Vegetable Shops'] },
      { merchants: ['Spice Shops', 'General Stores'] },
      { skills: { 'Farming': 39 }, merchants: ['Spice Shops'] },
      { merchants: ['Spice Shops', 'Bars & Inns'] },
      { skills: { 'Thieving': 65 }, merchants: ['Vegetable Shops'], anyOfRegions: ['East Ardougne', 'Civitas illa Fortis', 'Port Roberts', 'Prifddinas'] },
      { skills: { 'Thieving': 65 }, merchants: ['General Stores'], anyOfRegions: ['East Ardougne', 'Civitas illa Fortis', 'Port Roberts', 'Prifddinas'] },
      { skills: { 'Thieving': 65, 'Farming': 39 }, anyOfRegions: ['East Ardougne', 'Civitas illa Fortis', 'Port Roberts', 'Prifddinas'] },
      { skills: { 'Thieving': 65 }, merchants: ['Bars & Inns'], anyOfRegions: ['East Ardougne', 'Civitas illa Fortis', 'Port Roberts', 'Prifddinas'] },
    ],
    difficulty: DropSource.QUEST_NOVICE,
    // Alternatives rechecked on the Wiki (13 Oct): spice also from a spice stall (65 Thieving); oranges also from Bars & Inns.
  },
  'RFD: Pirate Pete': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'RFD: Pirate Pete', name: 'RFD: Pirate Pete',
    regions: ['Port Khazard'],
    skills: { 'Cooking': 31, 'Smithing': 4 }, prereqs: ['RFD: The Cook'], points: 1, series: 'Recipe for Disaster',
    // Items checked on the Wiki: Bronze wire (x3); Raw cod; Fishbowl helmet / diving apparatus (worn); Empty fishbowl.
    equipmentRequirements: [
      { slot: 'Head', tier: 1, reason: 'Wear fishbowl helmet to dive' },
    ],
    oneOf: [
      { skills: { 'Fishing': 23, 'Crafting': 42 } },
      { skills: { 'Fishing': 23 }, quests: ['Rum Deal'] },
      { skills: { 'Crafting': 42 }, merchants: ['Fishing Shops'] },
      { merchants: ['Fishing Shops'], quests: ['Rum Deal'] },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'RFD: Lumbridge Guide': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'RFD: Lumbridge Guide', name: 'RFD: Lumbridge Guide',
    regions: ['Wizards\' Tower'],
    skills: { 'Cooking': 40 }, prereqs: ['RFD: The Cook', 'Big Chompy Bird Hunting', 'Biohazard', 'Demon Slayer', 'Murder Mystery', 'Nature Spirit', 'Priest in Peril', 'The Restless Ghost', 'Witch\'s House'], points: 1, series: 'Recipe for Disaster',
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'RFD: Evil Dave': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'RFD: Evil Dave', name: 'RFD: Evil Dave',
    regions: ['Edgeville'],
    skills: {}, prereqs: ['RFD: The Cook', 'Gertrude\'s Cat', 'Shadow of the Storm'], points: 1, series: 'Recipe for Disaster',
    // Items checked on the Wiki: Stews (up to 9).
    oneOf: [
      { skills: { 'Cooking': 25 } },
      { merchants: ['Bars & Inns'] },
      { merchants: ['Food Shops'], regions: ['Prifddinas'] },
      { merchants: ['Food Shops'], guilds: ["Warriors' Guild"] },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE,
    // Alternatives rechecked on the Wiki (13 Oct): stew also sold by the food shops in Prifddinas and the Warriors' Guild.
  },
  'RFD: Skrach Uglogwee': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'RFD: Skrach Uglogwee', name: 'RFD: Skrach Uglogwee',
    regions: ['Feldip Hills', 'Tai Bwo Wannai'],
    skills: { 'Cooking': 41, 'Firemaking': 20 }, prereqs: ['RFD: The Cook', 'Big Chompy Bird Hunting'], points: 1, series: 'Recipe for Disaster',
    // Items checked on the Wiki: Iron spit.
    oneOf: [
      { skills: { 'Smithing': 17 } },
      { regions: ['Weiss'] },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'RFD: Sir Amik Varze': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'RFD: Sir Amik Varze', name: 'RFD: Sir Amik Varze',
    regions: ['Kharazi Jungle', 'Draynor Village', 'Zanaris'],
    questProgress: [{ quest: "Legends' Quest", label: "Started Legends' Quest and gained access to the Kharazi Jungle" }],
    skills: { 'Quest Points': 107 }, prereqs: ['RFD: The Cook', "Family Crest", "Heroes' Quest", 'Shilo Village', 'Underground Pass', 'Waterfall Quest'], points: 1, series: 'Recipe for Disaster',
    // Items checked on the Wiki: Sweetcorn.
    oneOf: [
      { skills: { 'Farming': 20 } },
      { regions: ['Civitas illa Fortis'] },
      { regions: ['Cam Torum'] },
    ],
    difficulty: DropSource.QUEST_MASTER,
    // Alternatives rechecked on the Wiki (13 Oct): sweetcorn also spawns at Cam Torum.
  },
  'RFD: King Awowogei': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'RFD: King Awowogei', name: 'RFD: King Awowogei',
    regions: ['Ape Atoll'],
    skills: { 'Cooking': 70, 'Agility': 48 }, prereqs: ['RFD: The Cook', 'Monkey Madness I'], points: 1, series: 'Recipe for Disaster',
    // The monkey nuts are sold only by Solihib's food stall on Ape Atoll.
    merchants: ['Food Shops'],
    // Items checked on the Wiki: Greegrees and M'speak amulet (worn).
    equipmentRequirements: [
      { slot: 'Weapon', tier: 1, reason: 'Wield greegrees (enter Ape Atoll, ninja/gorilla/zombie steps)' },
      { slot: 'Neck', tier: 1, reason: "Equip M'speak amulet to talk to the Elder Guard and Awowogei" },
    ],
    difficulty: DropSource.QUEST_MASTER
  },
  'RFD: Finale': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'RFD: Finale', name: 'RFD: Finale',
    regions: ['Lumbridge'],
    skills: { 'Quest Points': 175 }, prereqs: ['RFD: The Cook', 'RFD: Dwarf', 'RFD: Goblins', 'RFD: Pirate Pete', 'RFD: Lumbridge Guide', 'RFD: Evil Dave', 'RFD: Skrach Uglogwee', 'RFD: Sir Amik Varze', 'RFD: King Awowogei', 'Desert Treasure I', 'Horror from the Deep'], points: 1, series: 'Recipe for Disaster',
    difficulty: DropSource.QUEST_GRANDMASTER
  },
  'In Aid of the Myreque': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'In Aid of the Myreque', name: 'In Aid of the Myreque',
    regions: ['Burgh de Rott', 'Paterdomus'],
    skills: { 'Agility': 25, 'Crafting': 25, 'Magic': 7, 'Mining': 15 },
    prereqs: ['In Search of the Myreque'],
    points: 2,
    series: 'Myreque',
    // Slots checked on the Wiki (23 Oct): silver weapon.
    equipmentRequirements: [
      { slot: 'Weapon', tier: 1, reason: "Wield a silver weapon (or any weapon with Efaritay's aid) to fight the vampyres" },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'A Soul\'s Bane': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'A Soul\'s Bane', name: 'A Soul\'s Bane',
    regions: ["Misthalin"],
    locations: [
      { id: "soul-bane-rift", label: "Rift east of Varrock", standardAreas: ["Varrock"], chunkOptions: [{ cx: 51, cy: 53 }] },
    ],
    equipmentRequirements: [{ slot: 'Weapon', tier: 1, reason: 'Wield the anger weapons from the rack in the rage room' }],
    skills: {}, prereqs: [], points: 1,
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Rag and Bone Man I': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Rag and Bone Man I', name: 'Rag and Bone Man I',
    regions: ['Draynor Village', 'Silvarea'],
    // A monkey paw: Musa Point, by fairy ring CKR in south Karamja (Shilo
    // Village's chunk), or the Ardougne Zoo with Telekinetic Grab. A giant bat
    // wing: the Karamja Volcano, Keep Le Faye, the coal trucks, the Yanille
    // dungeon or the mine west of the Tithe Farm. The Heroes' Guild basement's
    // bats are left out, as only guild members get in.
    oneOf: [
      { regions: ['Musa Point'] },
      { regions: ['Shilo Village'], anyOfRegions: ['Catherby', 'Seers\' Village', 'Yanille', 'Hosidius'] },
      { regions: ['East Ardougne'], anyOfRegions: ['Catherby', 'Seers\' Village', 'Yanille', 'Hosidius'], skills: { Magic: 33 } },
    ],
    skills: {}, prereqs: [], points: 1, series: 'Rag and Bone Man',
    // The jugs of vinegar are bought from Fortunato's wine shop in Draynor.
    merchants: ['Wine Traders'],
    difficulty: DropSource.QUEST_NOVICE
  },
  'Swan Song': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Swan Song', name: 'Swan Song',
    regions: ['Piscatoris Fishing Colony', 'Yanille', 'Draynor Village', 'Falador', 'Crafting Guild'],
    skills: { 'Quest Points': 100, 'Magic': 66, 'Cooking': 62, 'Fishing': 62, 'Smithing': 45, 'Firemaking': 42, 'Crafting': 40 },
    prereqs: ['One Small Favour', 'Garden of Tranquillity'], points: 2,
    // Items checked on the Wiki: Mist, lava and blood runes.
    oneOf: [
      { skills: { 'Runecraft': 23 }, merchants: ['Magic Shops'] },
      { skills: { 'Runecraft': 77 } },
      { regions: ['Mage Training Arena'] },
    ],
    difficulty: DropSource.QUEST_MASTER,
    // Alternatives rechecked on the Wiki (13 Oct): mist, lava and blood runes also from the Mage Training Arena.
  },
  'Royal Trouble': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Royal Trouble', name: 'Royal Trouble',
    regions: ['Fremennik'],
    locations: [
      { id: 'miscellania', label: 'Miscellania and its dungeon', standardAreas: ['Miscellania & Etceteria'], chunkOptions: [{ cx: 39, cy: 60 }] },
      { id: 'etceteria', label: 'Etceteria', standardAreas: ['Miscellania & Etceteria'], chunkOptions: [{ cx: 40, cy: 60 }] },
    ],
    skills: { 'Agility': 40, 'Slayer': 40 }, prereqs: ['Throne of Miscellania'], points: 1, series: 'Miscellania',
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'Death to the Dorgeshuun': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Death to the Dorgeshuun', name: 'Death to the Dorgeshuun',
    equipmentRequirements: [
      { slot: 'Head', tier: 1, reason: 'Wear the H.A.M. hood for the council meeting disguise' },
      { slot: 'Cape', tier: 1, reason: 'Wear the H.A.M. cloak for the council meeting disguise' },
      { slot: 'Neck', tier: 1, reason: 'Wear the H.A.M. logo for the council meeting disguise' },
      { slot: 'Body', tier: 1, reason: 'Wear the H.A.M. shirt for the council meeting disguise' },
      { slot: 'Legs', tier: 1, reason: 'Wear the H.A.M. robe for the council meeting disguise' },
      { slot: 'Gloves', tier: 1, reason: 'Wear the H.A.M. gloves for the council meeting disguise' },
      { slot: 'Boots', tier: 1, reason: 'Wear the H.A.M. boots for the council meeting disguise' },
    ],
    regions: ['Lumbridge'],
    skills: { 'Thieving': 23, 'Agility': 23 }, prereqs: ['The Lost Tribe'], points: 1, series: 'Dorgeshuun',
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Fairytale II - Cure a Queen': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Fairytale II - Cure a Queen', name: 'Fairytale II - Cure a Queen',
    regions: ["Islands & Others","Misthalin","Kandarin","Tirannwn"],
    locations: [
      { id: "draynor-village", label: "Draynor Village", standardAreas: ["Draynor Village"], chunkOptions: [{ cx: 48, cy: 50 }] },
      { id: "zanaris", label: "Zanaris", standardAreas: ["Zanaris"], chunkOptions: [{ cx: 50, cy: 49 }] },
      { id: "poison-waste", label: "Poison Waste", standardAreas: ["Poison Waste"], chunkOptions: [{ cx: 34, cy: 48 }] },
      { id: "horseshoe-mine", label: "Horseshoe Mine", standardAreas: ["Brimhaven"], chunkOptions: [{ cx: 42, cy: 50 }] },
    ],
    skills: { 'Thieving': 40, 'Farming': 49, 'Herblore': 57 }, prereqs: ['Fairytale I - Growing Pains'], points: 2, series: 'Fairytale',
    // The Fairy Queen's hideout (AIR, DLR, DJQ, AJS), the cosmic plane (CKP) and the gorak plane (DIR) are reached only by fairy ring.
    mobility: ['Fairy Rings'],
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'Lunar Diplomacy': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Lunar Diplomacy', name: 'Lunar Diplomacy',
    regions: ['Lunar Isle', 'Pirates\' Cove', 'Rellekka'],
    // The dramen staff is used on the Air, Fire, Water and Earth altars, at
    // their ruins or through the Abyss. Guardians of the Rift needs Temple of
    // the Eye, and so Enter the Abyss: the Abyss route covers it.
    oneOf: [
      { locations: [LOCATIONS.airAltar, LOCATIONS.fireAltar, LOCATIONS.waterAltar, LOCATIONS.earthAltar] },
      { locations: [LOCATIONS.edgevilleDitch], quests: ['Enter the Abyss'] },
    ],
    skills: { 'Herblore': 5, 'Crafting': 61, 'Defence': 40, 'Firemaking': 49, 'Magic': 65, 'Mining': 60, 'Woodcutting': 55 }, prereqs: ['The Fremennik Trials', 'Lost City', 'Rune Mysteries', 'Shilo Village'], points: 2, series: 'Fremennik',
    // Items checked on the Wiki: Lunar outfit and staff (worn).
    equipmentRequirements: [
      { slot: 'Head', tier: 1, reason: 'Equip the lunar helm to enter the Dream World' },
      { slot: 'Body', tier: 1, reason: 'Equip the lunar torso to enter the Dream World' },
      { slot: 'Legs', tier: 1, reason: 'Equip the lunar legs to enter the Dream World' },
      { slot: 'Gloves', tier: 1, reason: 'Equip the lunar gloves to enter the Dream World' },
      { slot: 'Boots', tier: 1, reason: 'Equip the lunar boots to enter the Dream World' },
      { slot: 'Cape', tier: 1, reason: 'Equip the lunar cape to enter the Dream World' },
      { slot: 'Neck', tier: 1, reason: 'Equip the lunar amulet to enter the Dream World' },
      { slot: 'Ring', tier: 1, reason: 'Equip the lunar ring to enter the Dream World' },
      { slot: 'Weapon', tier: 1, reason: 'Equip the lunar staff to enter the Dream World' },
    ],
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'The Eyes of Glouphrie': {
    kind: 'quest', accessPolicy: 'regions-and-locations',
    id: 'The Eyes of Glouphrie', name: 'The Eyes of Glouphrie',
    regions: ['Tree Gnome Stronghold', 'Yanille'],
    locations: [
      // The giant tortoises' pen (37,55) belongs to Tree Gnome Stronghold; it is inside the Gnome Stronghold's walls.
      { id: 'giant-tortoises', label: 'Giant tortoises in the Gnome Stronghold', standardAreas: ['Tree Gnome Stronghold'], chunkOptions: [{ cx: 37, cy: 55 }] },
    ],
    skills: { 'Construction': 5, 'Magic': 46 }, prereqs: ['The Grand Tree'], points: 2, series: 'Gnome',
    // Items checked on the Wiki: Mud rune; Maple logs.
    difficulty: DropSource.QUEST_INTERMEDIATE,
    // Alternatives rechecked on the Wiki (13 Oct): mud runes also from the Mage Training Arena; maple logs also from Managing Miscellania.
    oneOf: [
      { skills: { 'Runecraft': 13, 'Woodcutting': 45 } },
      { skills: { 'Runecraft': 13 }, regions: ['Miscellania & Etceteria'], quests: ['Throne of Miscellania'] },
      { skills: { 'Woodcutting': 45 }, regions: ['Mage Training Arena'] },
      { regions: ['Mage Training Arena', 'Miscellania & Etceteria'], quests: ['Throne of Miscellania'] },
    ],
  },
  'Darkness of Hallowvale': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Darkness of Hallowvale', name: 'Darkness of Hallowvale',
    regions: ['Burgh de Rott', 'Darkmeyer', 'Meiyerditch', 'Varrock', 'Paterdomus'],
    skills: { 'Construction': 5, 'Mining': 20, 'Thieving': 22, 'Agility': 26, 'Crafting': 32, 'Magic': 33, 'Strength': 40 }, prereqs: ['In Aid of the Myreque'], points: 2, series: 'Myreque',
    // Items checked on the Wiki: 8 nails.
    oneOf: [
      { skills: { 'Smithing': 4 } },
      { merchants: ['Sawmill Operators'] },
      { merchants: ['General Stores'] },
    ],
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'The Slug Menace': {
    kind: 'quest', accessPolicy: 'regions-and-locations',
    id: 'The Slug Menace', name: 'The Slug Menace',
    regions: ['Witchaven', 'Falador'],
    locations: [LOCATIONS.jorralsOutpost],
    manualRequirements: ['Access to all required elemental altars through one route: surface altars with Misthalin and Kharidian Desert; the Abyss through Edgeville with Enter the Abyss completed; or Guardians of the Rift with Misthalin and Temple of the Eye completed'],
    skills: { 'Crafting': 30, 'Runecraft': 30, 'Slayer': 30, 'Thieving': 30 }, prereqs: ['Sea Slug', 'Wanted!'], points: 1, series: 'Temple Knight',
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Elemental Workshop II': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Elemental Workshop II', name: 'Elemental Workshop II',
    regions: ['Seers\' Village', 'Digsite'],
    skills: { 'Magic': 20, 'Smithing': 30 }, prereqs: ['Elemental Workshop I'], points: 1, series: 'Elemental Workshop',
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'My Arm\'s Big Adventure': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'My Arm\'s Big Adventure', name: 'My Arm\'s Big Adventure',
    regions: ['Burthorpe', 'East Ardougne', 'Tai Bwo Wannai'],
    manualRequirements: ['60% Tai Bwo Wannai favour before starting the quest'],
    skills: { 'Woodcutting': 10, 'Farming': 29 }, prereqs: ['Eadgar\'s Ruse', 'The Feud', 'Jungle Potion'], points: 1, series: 'Troll',
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'Enlightened Journey': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Enlightened Journey', name: 'Enlightened Journey',
    regions: ["Asgarnia","Kandarin","Misthalin"],
    locations: [
      { id: "west-entrana", label: "West Entrana", standardAreas: ["Entrana"], chunkOptions: [{ cx: 43, cy: 52 }] },
      { id: "south-taverley", label: "South Taverley", standardAreas: ["Taverley"], chunkOptions: [{ cx: 45, cy: 53 }] },
    ],
    skills: {"Firemaking":20,"Farming":30,"Crafting":36,"Quest Points":20}, prereqs: [], points: 1,
    // Items checked on the Wiki: 10 silk (the only General Store with silk is Durrik's Goods in the
    // Deepfin Mine, Sailing 67, 23 Nov).
    oneOf: [
      { skills: { 'Thieving': 20 } },
      { merchants: ['Clothes Shops'] },
      { merchants: ['Silk Shops'] },
      { skills: { 'Sailing': 67 }, merchants: ['General Stores'], regions: ['Deepfin Point'], quests: ['Pandemonium'] },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Eagles\' Peak': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Eagles\' Peak', name: 'Eagles\' Peak',
    regions: ['Eagles\' Peak', 'Varrock', 'East Ardougne'],
    skills: { 'Hunter': 27 }, prereqs: [], points: 2,
    // Items checked on the Wiki: Eagle disguise (fake beak + eagle cape).
    equipmentRequirements: [
      { slot: 'Head', tier: 1, reason: 'Wear fake beak (eagle disguise)' },
      { slot: 'Cape', tier: 1, reason: 'Wear eagle cape (eagle disguise)' },
    ],
    difficulty: DropSource.QUEST_NOVICE
  },
  'Animal Magnetism': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Animal Magnetism', name: 'Animal Magnetism',
    equipmentRequirements: [{ slot: 'Neck', tier: 1, reason: 'Wear the ghostspeak amulet when speaking to the old crone' }],
    regions: ['Draynor Village', 'Burthorpe', 'Fenkenstrain\'s Castle', 'Port Phasmatys', 'Rimmington'],
    skills: { 'Slayer': 18, 'Crafting': 19, 'Ranged': 30, 'Woodcutting': 35, 'Prayer': 31 }, prereqs: ['The Restless Ghost', 'Ernest the Chicken', 'Priest in Peril'], points: 1,
    // Items checked on the Wiki: Mithril axe; Hard leather; Holy symbol (silver bar, blessed by Brother
    // Jered upstairs in the Edgeville Monastery, so Prayer 31; a god book needs Prayer 50; 23 Nov). The
    // mithril axe shop is Lunami's in Auburnvale (Perry's needs Woodcutting 60 for the Woodcutting Guild).
    merchants: ['Tanners'],
    oneOf: [
      { skills: { 'Mining': 20, 'Smithing': 51 } },
      { skills: { 'Mining': 20, 'Smithing': 20 }, merchants: ['Axe Shops'], regions: ['Auburnvale'] },
      { skills: { 'Smithing': 51 }, merchants: ['Silver Shops'] },
      { merchants: ['Silver Shops', 'Axe Shops'], regions: ['Auburnvale'] },
      { skills: { 'Thieving': 50, 'Smithing': 51 }, regions: ['East Ardougne'] },
      { skills: { 'Thieving': 50 }, merchants: ['Axe Shops'], regions: ['East Ardougne', 'Auburnvale'] },
      { skills: { 'Smithing': 51 }, regions: ['Barbarian Village'] },
      { merchants: ['Axe Shops'], regions: ['Barbarian Village', 'Auburnvale'] },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE,
    // Alternatives rechecked on the Wiki (13 Oct): silver bar also from the East Ardougne silver stall (50 Thieving) or Stronghold of Security flesh crawlers.
  },
  'Contact!': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Contact!', name: 'Contact!',
    regions: ["Kharidian Desert"],
    locations: [
      { id: "sophanem", label: "Sophanem", standardAreas: ["Sophanem"], chunkOptions: [{ cx: 51, cy: 43 }] },
      { id: "al-kharid-palace", label: "Al Kharid Palace", standardAreas: ["Al Kharid"], chunkOptions: [{ cx: 51, cy: 49 }] },
    ],
    skills: {}, prereqs: ['Prince Ali Rescue', 'Icthlarin\'s Little Helper'], points: 1, series: 'Kharidian',
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'Cold War': {
    kind: 'quest', accessPolicy: 'regions-and-locations',
    id: 'Cold War', name: 'Cold War',
    regions: ['Rellekka', 'East Ardougne', 'Lumbridge'],
    locations: [
      // The icebergs (41,62) belong to Rellekka; Larry's boat to them leaves from Rellekka's dock.
      { id: 'south-iceberg', label: 'South iceberg', standardAreas: ['Rellekka'], chunkOptions: [{ cx: 41, cy: 62 }] },
      // The icebergs (41,63) belong to Rellekka; Larry's boat to them leaves from Rellekka's dock.
      { id: 'north-iceberg', label: 'North iceberg', standardAreas: ['Rellekka'], chunkOptions: [{ cx: 41, cy: 63 }] },
    ],
    skills: { 'Hunter': 10, 'Agility': 30, 'Crafting': 30, 'Construction': 34, 'Thieving': 15, 'Woodcutting': 50 }, prereqs: [],
    manualRequirements: ["Access to a crafting table 3"], points: 1, series: 'Penguin',
    // Items checked on the Wiki: 10 steel nails; Silk; Oak and mahogany planks; Leather.
    // The only General Store with silk is Durrik's Goods in the Deepfin Mine (Sailing 67, 23 Nov).
    oneOf: [
      { merchants: ['Silk Shops'] },
      { merchants: ['Clothes Shops'] },
      { skills: { 'Sailing': 67 }, merchants: ['General Stores'], regions: ['Deepfin Point'], quests: ['Pandemonium'] },
      { skills: { 'Thieving': 20 } },
      { regions: ['Civitas illa Fortis'] },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE,
    // Alternatives rechecked on the Wiki (13 Oct): planks need a sawmill and leather a tanner; silk from shops, the Ardougne stall or the Civitas illa Fortis spawn.
    merchants: ['Sawmill Operators', 'Tanners'],
  },
  'The Fremennik Isles': {
    kind: 'quest', accessPolicy: 'regions-and-locations',
    id: 'The Fremennik Isles', name: 'The Fremennik Isles',
    regions: ['Rellekka', 'Neitiznot', 'Jatizso'],
    locations: [
      // The ice trolls' land (36,60) belongs to Neitiznot; its bridges cross from Neitiznot.
      { id: 'ice-troll-lands', label: 'Ice troll lands north of Neitiznot', standardAreas: ['Neitiznot'], chunkOptions: [{ cx: 36, cy: 60 }] },
    ],
    skills: { 'Construction': 20, 'Woodcutting': 56, 'Crafting': 46 }, prereqs: ['The Fremennik Trials'], points: 1, series: 'Fremennik',
    // Items checked on the Wiki (23 Nov): Split logs and the Neitiznot shield (Woodcutting 56, even for dropped arctic pine logs); yak-hide armour (Crafting 46).
    // Slots checked on the Wiki (23 Oct): jester costume.
    equipmentRequirements: [
      { slot: 'Head', tier: 1, reason: 'Wear the jester hat to entertain the Burgher' },
      { slot: 'Body', tier: 1, reason: 'Wear the jester top to entertain the Burgher' },
      { slot: 'Legs', tier: 1, reason: 'Wear the jester tights to entertain the Burgher' },
      { slot: 'Boots', tier: 1, reason: 'Wear the jester boots to entertain the Burgher' },
    ],
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'Tower of Life': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Tower of Life', name: 'Tower of Life',
    equipmentRequirements: [
      { slot: 'Head', tier: 1, reason: 'Wear the hard hat as part of the builder outfit' },
      { slot: 'Body', tier: 1, reason: 'Wear the builder shirt to enter the tower' },
      { slot: 'Legs', tier: 1, reason: 'Wear the builder trousers to enter the tower' },
      { slot: 'Boots', tier: 1, reason: 'Wear the builder boots to enter the tower' },
    ],
    regions: ['East Ardougne'],
    skills: { 'Construction': 10 }, prereqs: [], points: 2,
    difficulty: DropSource.QUEST_NOVICE
  },
  'The Great Brain Robbery': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'The Great Brain Robbery', name: 'The Great Brain Robbery',
    regions: ['Canifis', 'Mos Le\'Harmless', 'Harmony Island', 'Edgeville'],
    manualRequirements: ['Access to a player-owned house workshop and crafting table'],
    skills: { 'Crafting': 16, 'Construction': 30, 'Prayer': 50 }, prereqs: ['Creature of Fenkenstrain', 'Cabin Fever', 'RFD: Pirate Pete'], points: 2, series: 'Pirate',
    // Items checked on the Wiki: Fishbowl helmet, diving apparatus, holy symbol, Ring of Charos (worn); Planks (about 22 normal planks).
    equipmentRequirements: [
      { slot: 'Head', tier: 1, reason: 'Wear fishbowl helmet underwater' },
      { slot: 'Cape', tier: 1, reason: 'Wear diving apparatus underwater' },
      { slot: 'Neck', tier: 1, reason: 'Equip holy symbol to use the prayer book' },
      { slot: 'Ring', tier: 1, reason: 'Wear Ring of Charos when talking to Rufus' },
    ],
    difficulty: DropSource.QUEST_EXPERIENCED,
    // Alternatives rechecked on the Wiki (13 Oct): planks also spawn at the Barbarian Outpost, or Plank Make.
    oneOf: [
      { merchants: ['Sawmill Operators'] },
      { regions: ['Barbarian Outpost'] },
      { skills: { 'Magic': 86 }, quests: ['Dream Mentor'] },
    ],
  },
  'What Lies Below': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'What Lies Below', name: 'What Lies Below',
    regions: ['Edgeville', 'Varrock'],
    // The way to the Chaos Altar: the Tunnel of Chaos statue east of Varrock (Mining 42), the
    // Wilderness ruins, or the Abyss. Guardians of the Rift needs Temple of the Eye, and so Enter
    // the Abyss: the Abyss route covers it.
    oneOf: [
      { skills: { Mining: 42 } },
      { locations: [{ id: 'chaos-temple-ruins', label: 'Chaos Temple ruins', standardAreas: ["Dark Warriors' Fortress"], chunkOptions: [{ cx: 47, cy: 56 }] }] },
      { locations: [LOCATIONS.edgevilleDitch], quests: ['Enter the Abyss'] },
    ],
    skills: { 'Runecraft': 35 }, prereqs: ['Rune Mysteries'], points: 1,
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Olaf\'s Quest': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Olaf\'s Quest', name: 'Olaf\'s Quest',
    regions: ['Fremennik'],
    locations: [
      { id: 'olafs-camp-and-cavern', label: "Olaf's camp and the Brine Rat Cavern", standardAreas: ['Rellekka'], chunkOptions: [{ cx: 42, cy: 58 }] },
      { id: 'rellekka', label: 'Rellekka', standardAreas: ['Rellekka'], chunkOptions: [{ cx: 41, cy: 57 }] },
    ],
    skills: { 'Firemaking': 40, 'Woodcutting': 50 }, prereqs: ['The Fremennik Trials'], points: 1,
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Another Slice of H.A.M.': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Another Slice of H.A.M.', name: 'Another Slice of H.A.M.',
    regions: ['Lumbridge', 'Goblin Village'],
    skills: { 'Attack': 15, 'Prayer': 25 }, prereqs: ['Death to the Dorgeshuun', 'The Dig Site', 'The Giant Dwarf'], points: 1, series: 'Dorgeshuun',
    // Slots checked on the Wiki (23 Oct): ancient mace.
    equipmentRequirements: [
      { slot: 'Weapon', tier: 2, reason: 'Wield the ancient mace (15 Attack) to use its special attack on Sigmund' },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Dream Mentor': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Dream Mentor', name: 'Dream Mentor',
    regions: ['Lunar Isle'],
    skills: {}, combatLevel: 85, prereqs: ['Lunar Diplomacy', 'Eadgar\'s Ruse'], points: 2,
    // Items checked on the Wiki: Astral rune.
    oneOf: [
      { skills: { 'Runecraft': 40 } },
      { merchants: ['Magic Shops'] },
    ],
    difficulty: DropSource.QUEST_MASTER
  },
  'Grim Tales': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Grim Tales', name: 'Grim Tales',
    regions: ['Taverley', 'Goblin Village'],
    skills: { 'Farming': 45, 'Herblore': 52, 'Thieving': 58, 'Agility': 59, 'Woodcutting': 71 }, prereqs: ['Witch\'s House'], points: 1,
    difficulty: DropSource.QUEST_MASTER
  },
  'King\'s Ransom': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'King\'s Ransom', name: 'King\'s Ransom',
    regions: ['East Ardougne', 'Seers\' Village', 'Camelot', 'Edgeville'],
    skills: { 'Magic': 45, 'Defence': 65, 'Mining': 45 }, prereqs: ['Black Knights\' Fortress', 'Holy Grail', 'Murder Mystery', 'One Small Favour'], points: 1, series: 'Camelot',
    // Items checked on the Wiki: Full black armour (worn); Granite (any size).
    merchants: ['Platebody Shops'],
    equipmentRequirements: [
      { slot: 'Head', tier: 2, reason: 'Wear black full helm to push the wall' },
      { slot: 'Body', tier: 2, reason: 'Wear black platebody to push the wall' },
      { slot: 'Legs', tier: 2, reason: 'Wear black platelegs/plateskirt to push the wall' },
    ],
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'Monkey Madness II': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Monkey Madness II', name: 'Monkey Madness II',
    regions: ['Ape Atoll', 'Tree Gnome Stronghold', 'Entrana', 'Burthorpe', 'Feldip Hills'],
    manualRequirements: ['Unlocked the Gnome Stronghold balloon route'],
    skills: { 'Slayer': 69, 'Crafting': 70, 'Hunter': 60, 'Agility': 55, 'Thieving': 55, 'Firemaking': 60 }, prereqs: ['Monkey Madness I', 'Enlightened Journey', 'The Eyes of Glouphrie', 'Troll Stronghold', 'Watchtower', 'RFD: King Awowogei'], points: 4, series: 'Gnome',
    // Items checked on the Wiki: M'speak amulet + greegree (worn); Lemon.
    equipmentRequirements: [
      { slot: 'Neck', tier: 1, reason: "Equip M'speak amulet to talk to Garkor" },
      { slot: 'Weapon', tier: 1, reason: 'Wield greegree (ninja/gorilla, Kruk) to talk to Garkor and ride the rowboat' },
    ],
    oneOf: [
      { merchants: ['Food Shops'] },
      { merchants: ['Bars & Inns'] },
      { merchants: ['Vegetable Shops'] },
      { skills: { 'Thieving': 25 }, regions: ['Hosidius'] },
      { skills: { 'Thieving': 25 }, regions: ['Kourend Castle'] },
    ],
    difficulty: DropSource.QUEST_GRANDMASTER,
    // Alternatives rechecked on the Wiki (13 Oct): lemon also from the Kourend Castle fruit stall.
  },
  'Client of Kourend': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Client of Kourend', name: 'Client of Kourend',
    regions: ['Shayzien', 'Lovakengj', 'Arceuus', 'Hosidius', 'Piscarilius'],
    skills: {}, prereqs: ["X Marks the Spot"], points: 1, series: 'Great Kourend',
    difficulty: DropSource.QUEST_NOVICE
  },
  'Rag and Bone Man II': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Rag and Bone Man II', name: 'Rag and Bone Man II',
    // Mudskipper Point (mogre), Port Phasmatys (undead cow) and Paterdomus (ghoul) are each the
    // only place for a wish-list bone. Bat wings come from the Silvarea bats by the limestone
    // quarry (52,54), so the Slayer Tower and the Haunted Woods are not needed; Port Phasmatys is
    // walked to through Fenkenstrain's Castle (55,55).
    // QuestData has one oneOf list, so each either-or bone below is a check the player confirms.
    regions: ['Silvarea', 'Draynor Village', 'Taverley', 'Tree Gnome Stronghold', 'Feldip Hills', 'Nardah', 'Rellekka', 'Canifis', 'Fenkenstrain\'s Castle', 'Mudskipper Point', 'Port Phasmatys', 'Paterdomus'],
    manualRequirements: [
      "Reached dagannoths at the Lighthouse after Horror from the Deep, Waterbirth Island after starting The Fremennik Trials, the Catacombs of Kourend or Jormungand's Prison after The Fremennik Exiles",
      'Reached an experiment after starting Creature of Fenkenstrain or completing Grim Tales',
      'Reached a listed fire giant source after partially completing Waterfall Quest or by an alternative route',
      'Reached vultures north of Sophanem, the Agility Pyramid or Menaphos',
      'Reached trolls in Burthorpe (Death Plateau, Trollheim, Troll Stronghold), Mountain Camp (the Keldagrim entrance), Mount Quidamortem or Wyrmscraig Cavern',
      "Reached basilisks in the Fremennik Slayer Dungeon (Mountain Camp) or Jormungand's Prison after The Fremennik Exiles",
      'Reached jogres in Tai Bwo Wannai, Shilo Village, the God Wars Dungeon or the Ardougne Zoo in East Ardougne (with Telekinetic Grab)',
    ],
    skills: { 'Slayer': 40 }, prereqs: ['Rag and Bone Man I', 'Skippy and the Mogres'], points: 1, series: 'Rag and Bone Man',
    // The jugs of vinegar are bought from Fortunato's wine shop in Draynor.
    merchants: ['Wine Traders', 'Slayer Equipment'],
    // Items checked on the Wiki: Ice coolers, fishing explosives, mirror shield.
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'Bone Voyage': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Bone Voyage', name: 'Bone Voyage',
    regions: ['Varrock', 'Fossil Island', 'Port Sarim', 'Woodcutting Guild', 'Digsite', 'Silvarea'],
    skills: {}, prereqs: ['The Dig Site'],
    manualRequirements: ["100 Kudos"], points: 1,
    // Items checked on the Wiki: 2 Vodka (the only General Store with vodka is the Lighthouse store, open
    // after Horror from the Deep, 23 Nov).
    oneOf: [
      { merchants: ['Bars & Inns'] },
      { merchants: ['Food Shops'] },
      { merchants: ['General Stores'], regions: ['Lighthouse'], quests: ['Horror from the Deep'] },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'The Queen of Thieves': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'The Queen of Thieves', name: 'The Queen of Thieves',
    regions: ['Hosidius', 'Piscarilius'],
    skills: { 'Thieving': 20 }, prereqs: ['Client of Kourend'], points: 1, series: 'Great Kourend',
    // Items checked on the Wiki: Stew (in Food Shops only Prifddinas Foodstuffs and the Warriors' Guild
    // food shop sell it, 23 Nov).
    oneOf: [
      { skills: { 'Cooking': 25 } },
      { merchants: ['Bars & Inns'] },
      { merchants: ['Food Shops'], regions: ['Prifddinas'] },
      { merchants: ['Food Shops'], guilds: ["Warriors' Guild"] },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'The Depths of Despair': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'The Depths of Despair', name: 'The Depths of Despair',
    regions: ['Hosidius', 'Arceuus'],
    skills: { 'Agility': 18 }, prereqs: ['Client of Kourend'], points: 1, series: 'Great Kourend',
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Dragon Slayer II': {
    kind: 'quest', accessPolicy: 'regions-and-locations',
    id: 'Dragon Slayer II', name: 'Dragon Slayer II',
    regions: ['Draynor Village', 'Varrock', 'Falador', 'Baxtorian Falls', 'Corsair Cove', 'Lunar Isle', 'Rellekka', 'Shayzien', 'Crandor', 'Kharazi Jungle', 'Musa Point', 'Sophanem', 'Port Phasmatys', 'Fossil Island', 'Lithkren', 'Mort Myre Swamp', 'East Ardougne'],
    locations: [
      // Ungael (35,63) belongs to Rellekka; Torfinn's boat to it leaves from Rellekka.
      { id: 'ungael', label: 'Ungael', standardAreas: ['Rellekka'], chunkOptions: [{ cx: 35, cy: 63 }] },
    ],
    skills: { 'Magic': 75, 'Smithing': 70, 'Mining': 68, 'Crafting': 62, 'Agility': 60, 'Thieving': 60, 'Construction': 50, 'Hitpoints': 50, 'Quest Points': 200 }, prereqs: ['Legends\' Quest', 'Dream Mentor', 'A Tail of Two Cats', 'Animal Magnetism', 'Ghosts Ahoy', 'Bone Voyage', 'Client of Kourend'],
    questProgress: [{ quest: 'Barbarian Training', label: 'Started the pyre ship portion of Barbarian Training' }], points: 5, series: 'Dragonkin',
    // Items checked on the Wiki: Machete; Astral rune.
    oneOf: [
      { skills: { 'Runecraft': 40 } },
      { merchants: ['Magic Shops'] },
    ],
    difficulty: DropSource.QUEST_GRANDMASTER,
    // Alternatives rechecked on the Wiki (13 Oct): the machete is no longer gated: Legends' Quest, which it needs, gives one.
  },
  'Tale of the Righteous': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Tale of the Righteous', name: 'Tale of the Righteous',
    regions: ['Mount Quidamortem', 'Shayzien', 'Arceuus'],
    skills: { 'Strength': 16, 'Mining': 10 }, prereqs: ['Client of Kourend'], points: 1, series: 'Great Kourend',
    // Slots checked on the Wiki (23 Oct): melee weapon.
    equipmentRequirements: [
      { slot: 'Weapon', tier: 1, reason: 'Wield a melee weapon to attack the south-side device' },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'A Taste of Hope': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'A Taste of Hope', name: 'A Taste of Hope',
    regions: ['Meiyerditch', 'Ver Sinhaza'],
    skills: { 'Crafting': 48, 'Agility': 45, 'Attack': 40, 'Herblore': 40, 'Slayer': 38, 'Magic': 27 }, prereqs: ['Darkness of Hallowvale'], points: 1, series: 'Myreque',
    // Slots checked on the Wiki (23 Oct): Ivandis flail.
    equipmentRequirements: [
      { slot: 'Weapon', tier: 5, reason: 'Wield the Ivandis flail (40 Attack) to harm Ranis Drakan' },
    ],
    // Items checked on the Wiki: Lvl-2 Enchant on the emerald sickle.
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'Making Friends with My Arm': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Making Friends with My Arm', name: 'Making Friends with My Arm',
    regions: ['Burthorpe', 'Rellekka', 'Weiss', 'Draynor Village', 'Varrock'],
    skills: { 'Firemaking': 66, 'Mining': 72, 'Construction': 35, 'Agility': 68 }, prereqs: ['My Arm\'s Big Adventure', 'Swan Song', 'Cold War', 'Romeo & Juliet'], points: 2, series: 'Troll',
    // The bolt of cloth comes from the Varrock sawmill.
    merchants: ['Sawmill Operators'],
    difficulty: DropSource.QUEST_MASTER
  },
  'The Forsaken Tower': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'The Forsaken Tower', name: 'The Forsaken Tower',
    regions: ['Lovakengj', 'Wintertodt Camp'],
    skills: {}, prereqs: ['Client of Kourend'], points: 1, series: 'Great Kourend',
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'The Ascent of Arceuus': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'The Ascent of Arceuus', name: 'The Ascent of Arceuus',
    regions: ['Arceuus', 'Kourend Castle', 'Mount Karuulm', 'Lovakengj'],
    skills: { 'Hunter': 12 }, prereqs: ['Client of Kourend'], points: 1, series: 'Great Kourend',
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Song of the Elves': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Song of the Elves', name: 'Song of the Elves',
    regions: ['Lletya', 'Zul-Andra', 'Poison Waste', 'Iorwerth Camp', 'Isafdar', 'Prifddinas', 'Arandar', 'East Ardougne', 'West Ardougne', 'Baxtorian Falls'],
    skills: { 'Agility': 70, 'Construction': 70, 'Farming': 70, 'Herblore': 70, 'Hunter': 70, 'Mining': 70, 'Smithing': 70, 'Woodcutting': 70 },
    prereqs: ['Mourning\'s End Part II', 'Making History', 'Druidic Ritual'], points: 4, series: 'Elf',
    // Items checked on the Wiki: Adamant chainbody; Limestone brick x8; Silk; Ardougne knight disguise and mourner gear.
    equipmentRequirements: [
      { slot: 'Head', tier: 2, reason: 'Wear steel full helm (dyed) as Ardougne knight disguise' },
      { slot: 'Body', tier: 2, reason: 'Wear steel platebody + tabard as Ardougne knight disguise' },
      { slot: 'Legs', tier: 2, reason: 'Wear steel platelegs (Edmond can polish for pures)' },
      { slot: 'Gloves', tier: 1, reason: 'Full mourner outfit worn in West Ardougne' },
      { slot: 'Boots', tier: 1, reason: 'Full mourner outfit worn in West Ardougne' },
    ],
    oneOf: [
      { skills: { 'Crafting': 12 }, merchants: ['Chainbody Shops', 'Clothes Shops'] },
      { skills: { 'Crafting': 12, 'Thieving': 20 }, merchants: ['Chainbody Shops'] },
      { skills: { 'Crafting': 12 }, merchants: ['Chainbody Shops', 'Silk Shops'] },
      { merchants: ['Chainbody Shops', 'Stonemasons', 'Clothes Shops'] },
      { skills: { 'Thieving': 20 }, merchants: ['Chainbody Shops', 'Stonemasons'] },
      { merchants: ['Chainbody Shops', 'Stonemasons', 'Silk Shops'] },
      { merchants: ['Chainbody Shops', 'Real Estate Agents', 'Clothes Shops'] },
      { skills: { 'Thieving': 20 }, merchants: ['Chainbody Shops', 'Real Estate Agents'] },
      { merchants: ['Chainbody Shops', 'Real Estate Agents', 'Silk Shops'] },
      { skills: { 'Smithing': 81, 'Crafting': 12 }, merchants: ['Clothes Shops'] },
      { skills: { 'Smithing': 81, 'Crafting': 12, 'Thieving': 20 } },
      { skills: { 'Smithing': 81, 'Crafting': 12 }, merchants: ['Silk Shops'] },
      { skills: { 'Smithing': 81 }, merchants: ['Stonemasons', 'Clothes Shops'] },
      { skills: { 'Smithing': 81, 'Thieving': 20 }, merchants: ['Stonemasons'] },
      { skills: { 'Smithing': 81 }, merchants: ['Stonemasons', 'Silk Shops'] },
      { skills: { 'Smithing': 81 }, merchants: ['Real Estate Agents', 'Clothes Shops'] },
      { skills: { 'Smithing': 81, 'Thieving': 20 }, merchants: ['Real Estate Agents'] },
      { skills: { 'Smithing': 81 }, merchants: ['Real Estate Agents', 'Silk Shops'] },
    ],
    difficulty: DropSource.QUEST_GRANDMASTER,
    // Alternatives rechecked on the Wiki (13 Oct): silk also from Silk Shops; limestone bricks also from Real Estate Agents.
  },
  'The Fremennik Exiles': {
    kind: 'quest', accessPolicy: 'regions-and-locations',
    id: 'The Fremennik Exiles', name: 'The Fremennik Exiles',
    regions: ['Rellekka', 'Lunar Isle'],
    locations: [
      // The Fremennik Forest (42,56) belongs to Rellekka; Brundt waits just south of Rellekka.
      { id: 'brundt-outside-rellekka', label: 'Brundt outside Rellekka', standardAreas: ['Rellekka'], chunkOptions: [{ cx: 42, cy: 56 }] },
      // Fossegrimen's lake (41,56) belongs to Rellekka; it is just south of Rellekka.
      { id: 'fossegrimen', label: "Fossegrimen's lake", standardAreas: ['Rellekka'], chunkOptions: [{ cx: 41, cy: 56 }] },
      // The Island of Stone (38,62) belongs to Rellekka; the boat to it leaves from Rellekka.
      { id: 'island-of-stone', label: 'Island of Stone', standardAreas: ['Rellekka'], chunkOptions: [{ cx: 38, cy: 62 }] },
    ],
    skills: { 'Crafting': 65, 'Slayer': 60, 'Smithing': 60, 'Fishing': 60, 'Mining': 60, 'Runecraft': 55 }, prereqs: ['The Fremennik Isles', 'Lunar Diplomacy', 'Mountain Daughter', 'Heroes\' Quest'], points: 2, series: 'Fremennik',
    // Items checked on the Wiki: Mirror shield.
    merchants: ['Slayer Equipment'],
    equipmentRequirements: [
      { slot: 'Shield', tier: 1, reason: 'Mirror shield must be equipped vs Basilisk Youngling' },
      { slot: 'Gloves', tier: 1, reason: 'Ice gloves must be worn when submerging the pet rock in the geyser' },
    ],
    difficulty: DropSource.QUEST_MASTER
  },
  'Sins of the Father': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Sins of the Father', name: 'Sins of the Father',
    regions: ['Paterdomus', 'Burgh de Rott', 'Meiyerditch', 'Darkmeyer', 'Slepe', 'Icyene Graveyard', 'Haunted Woods'],
    skills: { 'Agility': 52, 'Attack': 50, 'Crafting': 56, 'Fletching': 60, 'Magic': 49, 'Slayer': 50, 'Woodcutting': 62 },
    prereqs: ['A Taste of Hope', 'Vampyre Slayer'], points: 2, series: 'Myreque',
    // Slots checked on the Wiki (23 Oct): flails and vyre noble disguise.
    equipmentRequirements: [
      { slot: 'Weapon', tier: 5, reason: 'Wield the Ivandis and blisterwood flails (50 Attack) to harm the vampyres' },
      { slot: 'Body', tier: 1, reason: 'Wear the vyre noble top as a disguise in Darkmeyer' },
      { slot: 'Legs', tier: 1, reason: 'Wear the vyre noble legs as a disguise in Darkmeyer' },
      { slot: 'Boots', tier: 1, reason: 'Wear the vyre noble shoes as a disguise in Darkmeyer' },
    ],
    difficulty: DropSource.QUEST_MASTER
  },
  'A Porcine of Interest': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'A Porcine of Interest', name: 'A Porcine of Interest',
    regions: ["Misthalin","Asgarnia"],
    locations: [
      { id: "draynor-village", label: "Draynor Village", standardAreas: ["Draynor Village"], chunkOptions: [{ cx: 48, cy: 50 }] },
      { id: "south-falador-farm", label: "South Falador Farm", standardAreas: ["Falador"], chunkOptions: [{ cx: 47, cy: 51 }] },
      { id: "sourhog-cave", label: "Sourhog Cave by the River Lum", standardAreas: ["Varrock"], chunkOptions: [{ cx: 49, cy: 52 }] },
      { id: "spria", label: "Spria in north Draynor", standardAreas: ["Draynor Village"], chunkOptions: [{ cx: 48, cy: 51 }] },
    ],
    skills: {}, prereqs: [], points: 1,
    // Slots checked in game (24 Oct, player report): the reinforced goggles are worn in the sourhog cave.
    equipmentRequirements: [
      { slot: 'Head', tier: 1, reason: 'Wear the reinforced goggles in the sourhog cave' },
    ],
    difficulty: DropSource.QUEST_NOVICE
  },
  'Getting Ahead': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Getting Ahead', name: 'Getting Ahead',
    regions: ['Kebos Lowlands', 'Molch'],
    skills: { 'Construction': 26, 'Crafting': 30 }, prereqs: [], points: 1, series: 'Twisted Tales',
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'A Night at the Theatre': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'A Night at the Theatre', name: 'A Night at the Theatre',
    regions: ['Mort Myre Swamp', 'Ver Sinhaza', 'Slepe'],
    skills: {}, prereqs: ['A Taste of Hope'], points: 2,
    // Items checked on the Wiki: Ivandis/Blisterwood flail.
    equipmentRequirements: [
      { slot: 'Weapon', tier: 1, reason: 'Wield the Ivandis/Blisterwood flail to kill a vyrewatch' },
    ],
    difficulty: DropSource.QUEST_MASTER
  },
  'The Blood Moon Rises': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'The Blood Moon Rises', name: 'The Blood Moon Rises',
    regions: ['Paterdomus', 'Icyene Graveyard', 'Meiyerditch', 'Darkmeyer', 'Slepe', 'Ver Sinhaza', 'Burgh de Rott', 'Barrows'],
    skills: { 'Slayer': 74, 'Woodcutting': 74, 'Smithing': 72, 'Cooking': 72, 'Fletching': 70, 'Mining': 66, 'Hunter': 65, 'Crafting': 64, 'Herblore': 64, 'Magic': 57 },
    prereqs: ['A Night at the Theatre', 'Sins of the Father'],
    points: 4, series: 'Myreque',
    difficulty: DropSource.QUEST_GRANDMASTER
  },
  'A Kingdom Divided': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'A Kingdom Divided', name: 'A Kingdom Divided',
    regions: ['Shayzien', 'Lovakengj', 'Hosidius', 'Arceuus', 'Piscarilius', 'Kourend Castle', 'Molch', 'Kebos Lowlands', 'Mount Karuulm', 'Wintertodt Camp'],
    skills: { 'Agility': 54, 'Thieving': 52, 'Woodcutting': 52, 'Herblore': 50, 'Mining': 42, 'Crafting': 38, 'Magic': 35 }, prereqs: ['The Depths of Despair', 'The Queen of Thieves', 'Tale of the Righteous', 'The Forsaken Tower', 'The Ascent of Arceuus'], points: 2, series: 'Great Kourend',
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'Land of the Goblins': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Land of the Goblins', name: 'Land of the Goblins',
    regions: ['Hemenster', 'Lumbridge', 'Crafting Guild', 'Draynor Village'],
    skills: { 'Agility': 38, 'Thieving': 45, 'Fishing': 40, 'Herblore': 48 }, prereqs: ['Another Slice of H.A.M.', 'Fishing Contest'], points: 2, series: 'Dorgeshuun',
    // Items checked on the Wiki: Goblin mail (worn disguise); Blue and red dyes.
    equipmentRequirements: [
      { slot: 'Body', tier: 1, reason: 'Wear (dyed) goblin mail as a goblin disguise in the Goblin Temple' },
    ],
    oneOf: [
      { merchants: ['Dye Shops'] },
      { merchants: ['Clothes Shops'], regions: ['Lletya'] },
      { regions: ['Falador', 'Varrock'] },
      { skills: { 'Farming': 25 } },
      { regions: ['Falador', "Land's End"] },
    ],
    difficulty: DropSource.QUEST_EXPERIENCED,
    // Alternatives rechecked on the Wiki (13 Oct): redberries also grow at Land's End.
  },
  'Temple of the Eye': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Temple of the Eye', name: 'Temple of the Eye',
    regions: ['Al Kharid', 'Wizards\' Tower', 'Varrock'],
    skills: { 'Runecraft': 10 }, prereqs: ['Enter the Abyss'], points: 1, series: 'Order of Wizards',
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Beneath Cursed Sands': {
    kind: 'quest', accessPolicy: 'regions-and-locations',
    id: 'Beneath Cursed Sands', name: 'Beneath Cursed Sands',
    regions: ['Sophanem', 'Nardah'],
    locations: [
      // The Ruins of Ullek (53,43) belong to Sophanem; the path to them runs round the cliffs from Maisa's camp by Sophanem.
      { id: 'ullek-swamp', label: 'Ullek swamp, where the chest is buried', standardAreas: ['Sophanem'], chunkOptions: [{ cx: 53, cy: 43 }] },
      // The Ruins of Ullek (53,44) belong to Sophanem; the path to them runs round the cliffs from Maisa's camp by Sophanem.
      { id: 'ruins-of-ullek', label: 'Ruins of Ullek', standardAreas: ['Sophanem'], chunkOptions: [{ cx: 53, cy: 44 }] },
      // The lily island in the River Elid (52,45) belongs to Nardah; Zahur sends you west to it from Nardah.
      { id: 'lily-of-the-elid', label: 'Lily of the Elid island', standardAreas: ['Nardah'], chunkOptions: [{ cx: 52, cy: 45 }] },
    ],
    skills: { 'Agility': 62, 'Crafting': 55, 'Firemaking': 55 }, prereqs: ['Contact!'], points: 2, series: 'Kharidian',
    difficulty: DropSource.QUEST_MASTER
  },
  'Sleeping Giants': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Sleeping Giants', name: 'Sleeping Giants',
    regions: ['Kharidian Desert'],
    locations: [
      { id: 'giants-plateau-foundry', label: "Giants' Plateau and Giants' Foundry", standardAreas: ["Giants' Plateau"], chunkOptions: [{ cx: 52, cy: 49 }] },
    ],
    skills: { 'Smithing': 15 }, prereqs: [], points: 1,
    // Items checked on the Wiki (23 Nov): 3 oak logs. No shop sells them: chop them at Woodcutting 15,
    // sort small salvage at Sailing 15, or kill Brutus after The Ides of Milk.
    oneOf: [
      { skills: { 'Woodcutting': 15 } },
      { skills: { 'Sailing': 15 }, quests: ['Pandemonium'] },
      { quests: ['The Ides of Milk'] },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'The Garden of Death': {
    kind: 'quest', accessPolicy: 'regions-and-locations',
    id: 'The Garden of Death', name: 'The Garden of Death',
    regions: ['Molch', 'Mount Quidamortem'],
    locations: [
      // The Ruins of Morra (22,54) belong to Mount Quidamortem; they are beside Mount Quidamortem (21,54).
      { id: 'ruins-of-morra', label: 'Ruins of Morra', standardAreas: ['Mount Quidamortem'], chunkOptions: [{ cx: 22, cy: 54 }] },
    ],
    skills: { 'Farming': 20 }, prereqs: [], points: 1, series: 'Twisted Tales',
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Secrets of the North': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Secrets of the North', name: 'Secrets of the North',
    regions: ['East Ardougne', 'Weiss', 'Fight Arena'],
    skills: { 'Agility': 69, 'Thieving': 64, 'Hunter': 56 },
    prereqs: ['Hazeel Cult', 'The General\'s Shadow', 'Making Friends with My Arm', 'Devious Minds'], points: 2, series: 'Mahjarrat',
    difficulty: DropSource.QUEST_MASTER
  },
  'Desert Treasure II': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Desert Treasure II', name: 'Desert Treasure II - The Fallen Empire',
    regions: ['Nardah', 'Goblin Village', 'Weiss', 'The Stranglewood', 'Digsite', 'Lovakengj', 'Hosidius', 'Wizards\' Tower'],
    skills: { 'Magic': 75, 'Firemaking': 75, 'Thieving': 70, 'Herblore': 62, 'Runecraft': 60, 'Construction': 60 }, prereqs: ['Desert Treasure I', 'Secrets of the North', 'Enakhra\'s Lament', 'Temple of the Eye', 'The Garden of Death', 'Below Ice Mountain', 'His Faithful Servants'], points: 5, series: 'Mahjarrat',
    // Items checked on the Wiki: Facemask or Slayer helm; Ring of visibility; 2 soul runes.
    equipmentRequirements: [
      { slot: 'Head', tier: 1, reason: 'Wear a facemask or slayer helm' },
      { slot: 'Ring', tier: 1, reason: 'Wear the ring of visibility' },
    ],
    oneOf: [
      { merchants: ['Slayer Equipment', 'Magic Shops'] },
      { skills: { 'Runecraft': 90 }, merchants: ['Slayer Equipment'] },
      { merchants: ['Slayer Equipment'], regions: ['Mage Training Arena'] },
      { merchants: ['Magic Shops'], regions: ['Kourend Castle'] },
      { skills: { 'Runecraft': 90 }, regions: ['Kourend Castle'] },
      { regions: ['Kourend Castle', 'Mage Training Arena'] },
    ],
    difficulty: DropSource.QUEST_GRANDMASTER,
    // Alternatives rechecked on the Wiki (13 Oct): facemask also spawns in Kourend Castle (Telekinetic Grab); soul runes also from the Mage Training Arena.
  },
  'The Path of Glouphrie': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'The Path of Glouphrie', name: 'The Path of Glouphrie',
    regions: ['Gnome Village', 'Castle Wars', 'Yanille'],
    skills: { 'Strength': 60, 'Slayer': 56, 'Thieving': 56, 'Ranged': 47, 'Agility': 45 }, prereqs: ['The Eyes of Glouphrie', 'Waterfall Quest', 'Tree Gnome Village'], points: 2, series: 'Gnome',
    // Items checked on the Wiki: Mith grapple.
    equipmentRequirements: [
      { slot: 'Weapon', tier: 1, reason: 'Equip a crossbow to fire the grapple' },
      { slot: 'Ammo', tier: 3, reason: 'Equip the mith grapple' },
    ],
    oneOf: [
      { skills: { 'Fletching': 59, 'Smithing': 59 } },
      { skills: { 'Firemaking': 35 }, quests: ['Barbarian Training'] },
    ],
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'Children of the Sun': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Children of the Sun', name: 'Children of the Sun',
    regions: ["Misthalin"],
    locations: [
      { id: "varrock-square", label: "Varrock square", standardAreas: ["Varrock"], chunkOptions: [{ cx: 50, cy: 53 }] },
      { id: "varrock-palace", label: "Varrock Palace", standardAreas: ["Varrock"], chunkOptions: [{ cx: 50, cy: 54 }] },
    ],
    skills: {}, prereqs: [], points: 1, series: 'Twilight Emissaries',
    difficulty: DropSource.QUEST_NOVICE
  },
  'Defender of Varrock': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Defender of Varrock', name: 'Defender of Varrock',
    regions: ['Varrock', 'Goblin Village', 'Silvarea'],
    skills: { 'Smithing': 55, 'Hunter': 52 }, prereqs: ['Shield of Arrav', 'Romeo & Juliet', 'Demon Slayer', 'Temple of Ikov', 'Below Ice Mountain', 'Family Crest', 'Garden of Tranquillity', 'What Lies Below'], points: 2, series: 'Mahjarrat',
    // Items checked on the Wiki: Shield of Arrav.
    equipmentRequirements: [
      { slot: 'Shield', tier: 1, reason: 'Equip the Shield of Arrav for the Dimintheis step' },
    ],
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'Twilight\'s Promise': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Twilight\'s Promise', name: 'Twilight\'s Promise',
    regions: ['Ralos\' Rise', 'Civitas illa Fortis'],
    skills: {}, prereqs: ['Children of the Sun'], points: 1, series: 'Twilight Emissaries',
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'At First Light': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'At First Light', name: 'At First Light',
    regions: ['Hunter\'s Guild', 'Avium Savannah', 'Civitas illa Fortis'],
    skills: { 'Hunter': 46, 'Herblore': 30, 'Construction': 27 }, prereqs: ["Children of the Sun","Eagles' Peak"], points: 1,
    // The OSRS Wiki rates it Intermediate; Quest Helper's snapshot says Novice (owner call, 7 October 2026).
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Perilous Moons': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Perilous Moons', name: 'Perilous Moons',
    regions: ['Varlamore'],
    locations: [
      { id: 'cam-torum-and-neypotzli', label: 'Cam Torum and Neypotzli', standardAreas: ['Cam Torum'], chunkOptions: [{ cx: 22, cy: 48 }] },
    ],
    skills: { 'Slayer': 48, 'Hunter': 20, 'Fishing': 20, 'Runecraft': 20, 'Construction': 10 },
    prereqs: ['Twilight\'s Promise'], points: 2,
    difficulty: DropSource.QUEST_MASTER
  },
  'The Ribbiting Tale': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'The Ribbiting Tale', name: 'The Ribbiting Tale of a Lily Pad Labour Dispute',
    regions: ['Avium Savannah'],
    skills: { 'Woodcutting': 15 }, prereqs: ['Children of the Sun'], points: 1,
    difficulty: DropSource.QUEST_NOVICE
  },
  'While Guthix Sleeps': {
    kind: 'quest', accessPolicy: 'regions-and-locations',
    id: 'While Guthix Sleeps', name: 'While Guthix Sleeps',
    regions: ['Edgeville', 'Draynor Village', 'Warriors\' Guild', 'Taverley', 'Falador', 'Port Sarim', 'Fight Arena', 'Feldip Hills', 'Khazard Battlefield', 'Seers\' Village', 'Chaos Altar'],
    locations: [
      // Stand-in: Lucien's camp (45,59) belongs to no area; you reach it by teleorb and leave by the Chaos Temple ledge (46,59).
      { id: 'luciens-camp', label: "Lucien's camp", standardAreas: ['Chaos Altar'], chunkOptions: [{ cx: 45, cy: 59 }] },
    ],
    skills: { 'Quest Points': 180, 'Thieving': 72, 'Magic': 67, 'Agility': 66, 'Farming': 65, 'Herblore': 65, 'Hunter': 62, 'Firemaking': 49 },
    manualRequirements: ["Warriors' Guild access with Attack + Strength at least 130, or 99 Attack, or 99 Strength"],
    prereqs: [
      'Defender of Varrock', 'The Path of Glouphrie', 'Fight Arena', 'Dream Mentor',
      'The Hand in the Sand', 'Wanted!', 'Temple of the Eye', 'Tears of Guthix',
      'Nature Spirit', 'A Tail of Two Cats'
    ],
    points: 5, series: 'Mahjarrat',
    // Items checked on the Wiki: Lit sapphire lantern; Bronze med helm, iron chainbody / Dark Squall robes (worn disguise).
    equipmentRequirements: [
      { slot: 'Head', tier: 1, reason: "Wear disguise helm/hood to enter Black Knights' Fortress" },
      { slot: 'Body', tier: 1, reason: 'Wear disguise body (iron chainbody / Dark Squall robe)' },
      { slot: 'Legs', tier: 1, reason: 'Wear Dark Squall robe bottom as disguise' },
    ],
    difficulty: DropSource.QUEST_GRANDMASTER
  },
  'The Heart of Darkness': {
    kind: 'quest', accessPolicy: 'regions-and-locations',
    id: 'The Heart of Darkness', name: 'The Heart of Darkness',
    regions: ['Ralos\' Rise', 'Civitas illa Fortis'],
    locations: [
      // The Quetzacalli Gorge (23,50) belongs to Ralos' Rise; it is beside Ralos' Rise (22,49).
      { id: 'quetzacalli-gorge', label: 'Quetzacalli Gorge', standardAreas: ["Ralos' Rise"], chunkOptions: [{ cx: 23, cy: 50 }] },
      // The Twilight Trialist Tower (25,50) belongs to Ralos' Rise; it is beside Ralos' Rise and the Twilight Temple (26,50).
      { id: 'twilight-trialist-tower', label: 'Twilight Trialist Tower', standardAreas: ["Ralos' Rise"], chunkOptions: [{ cx: 25, cy: 50 }] },
    ],
    skills: { 'Mining': 55, 'Thieving': 48, 'Slayer': 48, 'Agility': 46 }, prereqs: ['Twilight\'s Promise'], points: 2, series: 'Twilight Emissaries',
    // Items checked on the Wiki: Twilight Emissary robes (worn).
    equipmentRequirements: [
      { slot: 'Head', tier: 1, reason: 'Wear Twilight Emissary hood' },
      { slot: 'Body', tier: 1, reason: 'Wear Twilight Emissary robe top' },
      { slot: 'Legs', tier: 1, reason: 'Wear Twilight Emissary robe bottom' },
      { slot: 'Boots', tier: 1, reason: 'Wear Twilight Emissary sandals' },
    ],
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'Death on the Isle': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Death on the Isle', name: 'Death on the Isle',
    regions: ["Varlamore"],
    locations: [
      { id: "villa-lucens", label: "Villa Lucens", standardAreas: ["Aldarin"], chunkOptions: [{ cx: 22, cy: 45 }] },
      { id: "aldarin-mansion", label: "Northern Aldarin mansion", standardAreas: ["Aldarin"], chunkOptions: [{ cx: 21, cy: 46 }] },
      { id: "villa-lucens-theatre", label: "Villa Lucens Theatre", standardAreas: ["Aldarin"], chunkOptions: [{ cx: 23, cy: 45 }] },
    ],
    skills: { 'Thieving': 34, 'Agility': 32 }, prereqs: ['Children of the Sun'], points: 2,
    // Items checked on the Wiki: Butler's uniform.
    equipmentRequirements: [
      { slot: 'Body', tier: 1, reason: "Wear the butler's uniform (top)" },
      { slot: 'Legs', tier: 1, reason: "Wear the butler's uniform (bottom)" },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Meat and Greet': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Meat and Greet', name: 'Meat and Greet',
    regions: ['Civitas illa Fortis', 'Cam Torum'],
    skills: {}, prereqs: ['Children of the Sun'], points: 1,
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'Ethically Acquired Antiquities': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Ethically Acquired Antiquities', name: 'Ethically Acquired Antiquities',
    regions: ["Varlamore","Asgarnia","Misthalin"],
    locations: [
      { id: "grand-museum", label: "Grand Museum in Civitas illa Fortis", standardAreas: ["Civitas illa Fortis"], chunkOptions: [{ cx: 26, cy: 49 }] },
      { id: "fortis-cothon", label: "Fortis Cothon", standardAreas: ["Civitas illa Fortis"], chunkOptions: [{ cx: 27, cy: 48 }] },
      { id: "port-sarim-jail", label: "Port Sarim jail", standardAreas: ["Port Sarim"], chunkOptions: [{ cx: 47, cy: 49 }] },
      { id: "port-sarim-betty", label: "Betty's shop in Port Sarim", standardAreas: ["Port Sarim"], chunkOptions: [{ cx: 47, cy: 50 }] },
      { id: "varrock-museum", label: "Varrock Museum", standardAreas: ["Varrock"], chunkOptions: [{ cx: 50, cy: 53 }] },
      { id: "diadem-crate", label: "Diadem crate in east Varrock", standardAreas: ["Varrock"], chunkOptions: [{ cx: 51, cy: 53 }, { cx: 51, cy: 54 }] },
    ],
    skills: { 'Thieving': 25 }, prereqs: ['Children of the Sun', 'Shield of Arrav'], points: 1,
    difficulty: DropSource.QUEST_NOVICE
  },
  'The Curse of Arrav': {
    kind: 'quest', accessPolicy: 'regions-and-locations',
    id: 'The Curse of Arrav', name: 'The Curse of Arrav',
    regions: ['Varrock', 'Ruins of Uzer', 'Mountain Camp', 'Silvarea'],
    locations: [
      // Trollweiss Mountain (43,60) belongs to Mountain Camp; its path climbs from Mountain Camp (43,59).
      { id: 'trollweiss-mountain', label: 'Cave on Trollweiss Mountain', standardAreas: ['Mountain Camp'], chunkOptions: [{ cx: 43, cy: 60 }] },
      // Zemouregal's Fortress (44,60) belongs to Mountain Camp; the Trollweiss cave from Mountain Camp leads to it.
      { id: 'zemouregals-fortress', label: "Zemouregal's Fortress", standardAreas: ['Mountain Camp'], chunkOptions: [{ cx: 44, cy: 60 }] },
    ],
    skills: { 'Agility': 61, 'Ranged': 62, 'Strength': 58, 'Thieving': 62, 'Mining': 64, 'Slayer': 37 }, prereqs: ['Defender of Varrock', 'Troll Romance'], points: 2, series: 'Mahjarrat',
    // Slots checked on the Wiki (23 Oct): insulated boots, crossbow and mith grapple.
    equipmentRequirements: [
      { slot: 'Boots', tier: 1, reason: 'Wear insulated boots in the sewer pipe' },
      { slot: 'Weapon', tier: 1, reason: 'Equip a crossbow to fire the grapple' },
      { slot: 'Ammo', tier: 3, reason: 'Equip the mith grapple' },
    ],
    // Items checked on the Wiki: Insulated boots; Mith grapple; Ring of life.
    merchants: ['Slayer Equipment'],
    oneOf: [
      { skills: { 'Magic': 57, 'Crafting': 43, 'Fletching': 59, 'Smithing': 59 } },
      { skills: { 'Magic': 57, 'Crafting': 43, 'Firemaking': 35 }, quests: ['Barbarian Training'] },
      { skills: { 'Hunter': 65, 'Fletching': 59, 'Smithing': 59 } },
      { skills: { 'Hunter': 65, 'Firemaking': 35 }, quests: ['Barbarian Training'] },
      { skills: { 'Fletching': 59, 'Smithing': 59 }, quests: ['The Lost Tribe'] },
      { skills: { 'Firemaking': 35 }, quests: ['The Lost Tribe', 'Barbarian Training'] },
    ],
    difficulty: DropSource.QUEST_MASTER,
    // Alternatives rechecked on the Wiki (13 Oct): ring of life also from The Lost Tribe reward.
  },
  'The Final Dawn': {
    kind: 'quest', accessPolicy: 'regions-and-locations',
    id: 'The Final Dawn', name: 'The Final Dawn',
    regions: ['Tlati Rainforest', 'Civitas illa Fortis', 'Ralos\' Rise'],
    locations: [
      // The Crypt of Tonali (20,47) belongs to Tlati Rainforest; its entrance is just south of the Tlati Rainforest (20,48).
      { id: 'crypt-of-tonali', label: 'Crypt of Tonali', standardAreas: ['Tlati Rainforest'], chunkOptions: [{ cx: 20, cy: 47 }] },
    ],
    skills: { 'Thieving': 66, 'Fletching': 52, 'Runecraft': 52 }, prereqs: ['The Heart of Darkness', 'Perilous Moons'], points: 3, series: 'Twilight Emissaries',
    difficulty: DropSource.QUEST_MASTER
  },
  'Shadows of Custodia': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Shadows of Custodia', name: 'Shadows of Custodia',
    regions: ['Auburnvale'],
    skills: { 'Slayer': 54, 'Fishing': 45, 'Construction': 41, 'Hunter': 36 }, prereqs: ['Children of the Sun'], points: 2,
    // Items checked on the Wiki: Four maple logs.
    difficulty: DropSource.QUEST_EXPERIENCED,
    // Alternatives rechecked on the Wiki (13 Oct): maple logs also from the Wintertodt reward cart.
    oneOf: [
      { skills: { 'Woodcutting': 45 } },
      { skills: { 'Firemaking': 50 }, regions: ['Wintertodt Camp'] },
    ],
  },
  'Scrambled!': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Scrambled!', name: 'Scrambled!',
    regions: ['Varlamore'],
    locations: [
      { id: 'tal-teklan-dock', label: 'Tal Teklan dock', standardAreas: ['Tlati Rainforest'], chunkOptions: [{ cx: 18, cy: 48 }] },
      { id: 'tal-teok', label: 'Tal Teok', standardAreas: ['Tlati Rainforest'], chunkOptions: [{ cx: 19, cy: 49 }] },
      { id: 'tal-teklan', label: 'Tal Teklan', standardAreas: ['Tlati Rainforest'], chunkOptions: [{ cx: 19, cy: 48 }] },
      { id: 'tlati-rainforest', label: 'Central Tlati Rainforest', standardAreas: ['Tlati Rainforest'], chunkOptions: [{ cx: 20, cy: 48 }] },
      { id: 'dragon-nest', label: 'Dragon nest by the river crossing', standardAreas: ['Tlati Rainforest'], chunkOptions: [{ cx: 20, cy: 49 }] },
    ],
    skills: { 'Construction': 38, 'Cooking': 36, 'Smithing': 35 }, prereqs: ['Children of the Sun'], points: 1,
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'A Ruff Situation': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'A Ruff Situation', name: 'A Ruff Situation',
    regions: ['Edgeville', 'Varrock'],
    locations: [
      { id: 'dog-shelter', label: 'Dog Shelter', standardAreas: ['Edgeville'], chunkOptions: [{ cx: 47, cy: 54 }] },
      { id: 'gertrudes-house', label: "Gertrude's house and Cooks' Guild", standardAreas: ['Varrock'], chunkOptions: [{ cx: 49, cy: 53 }] },
      { id: 'outlaw-camp', label: 'Outlaw Camp', standardAreas: ['Edgeville'], chunkOptions: [{ cx: 48, cy: 54 }] },
      { id: 'shelter-road', label: 'Barbarian Village crossing', standardAreas: ['Barbarian Village'], chunkOptions: [{ cx: 48, cy: 53 }] },
    ],
    skills: { Crafting: 15 }, prereqs: [], points: 1,
    difficulty: DropSource.QUEST_NOVICE
  },
  'Crab Quest': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Crab Quest', name: 'Crab Quest',
    regions: ['Dognose Island'],
    skills: { Sailing: 40, Fishing: 30 }, prereqs: ['Pandemonium'], points: 1,
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Pandemonium': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Pandemonium', name: 'Pandemonium',
    regions: [],
    locations: [LOCATIONS.portSarim],
    skills: {}, prereqs: [], points: 1,
    difficulty: DropSource.QUEST_NOVICE
  },
  'Prying Times': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Prying Times', name: 'Prying Times',
    regions: ['The Open Seas'],
    locations: [
      { id: 'the-pandemonium', label: 'The Pandemonium', standardAreas: ['The Pandemonium'], chunkOptions: [{ cx: 47, cy: 46 }] },
      { id: 'port-sarim-docks', label: 'Port Sarim docks', standardAreas: ['Port Sarim'], chunkOptions: [{ cx: 47, cy: 49 }] },
      { id: 'thurgos-hut', label: "Thurgo's hut south of Port Sarim", standardAreas: ['Port Sarim'], chunkOptions: [{ cx: 46, cy: 49 }] },
    ],
    skills: { 'Smithing': 30, 'Sailing': 12 }, prereqs: ['Pandemonium', 'The Knight\'s Sword'],
    manualRequirements: ['One open Sailing task slot'], points: 1,
    // Items checked on the Wiki: Redberry pie (Yarnio in Cam Torum is the only pie shop without Cooking 32).
    oneOf: [
      { skills: { 'Cooking': 10 } },
      { merchants: ['Food Shops'], regions: ['Cam Torum'] },
    ],
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Current Affairs': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Current Affairs', name: 'Current Affairs',
    regions: ['Catherby'],
    skills: { 'Sailing': 22, 'Fishing': 10 }, prereqs: ['Pandemonium'], points: 1,
    difficulty: DropSource.QUEST_NOVICE
  },
  'Troubled Tortugans': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'Troubled Tortugans', name: 'Troubled Tortugans',
    regions: ['Remote Island', 'The Summer Shore', 'The Great Conch', 'The Little Pearl'],
    skills: { 'Slayer': 51, 'Construction': 48, 'Sailing': 45, 'Hunter': 45, 'Woodcutting': 40, 'Crafting': 34 }, prereqs: ['Pandemonium'], points: 1, series: 'Tortugan',
    // Slots checked on the Wiki (23 Oct): Tortugan shield.
    equipmentRequirements: [
      { slot: 'Cape', tier: 1, reason: 'Wear the Tortugan shield (cape slot) for the shellbane gryphon fight' },
    ],
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'The Red Reef': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'The Red Reef', name: 'The Red Reef',
    regions: ['Last Light', 'Red Rock'],
    skills: { Sailing: 52, Smithing: 48 }, prereqs: ['Troubled Tortugans'], points: 2, series: 'Tortugan',
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  // Free-to-play (25 Feb 2026), left here so the order of QUEST_DATA does not move.
  'The Ides of Milk': {
    kind: 'quest', accessPolicy: 'regions',
    id: 'The Ides of Milk', name: 'The Ides of Milk',
    regions: ['Lumbridge'],
    skills: {}, prereqs: [], points: 1,
    difficulty: DropSource.QUEST_NOVICE
  },
  'Fallen From Grace': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Fallen From Grace', name: 'Fallen From Grace',
    regions: ['The Open Seas'],
    locations: [
      { id: 'auchrie', label: 'Auchrie', standardAreas: ['Wyrmscraig'], chunkOptions: [{ cx: 40, cy: 35 }] },
      { id: 'wyrmscraig-goat-pasture', label: 'Wyrmscraig Goat Pasture', standardAreas: ['Wyrmscraig'], chunkOptions: [{ cx: 40, cy: 34 }] },
      { id: 'ardeaglais', label: 'Ardeaglais', standardAreas: ['Wyrmscraig'], chunkOptions: [{ cx: 39, cy: 34 }] },
    ],
    skills: { Sailing: 62, Crafting: 60, Runecraft: 47, Mining: 53 }, prereqs: ['Pandemonium'], points: 2,
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'The Birds and the Wasps': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'The Birds and the Wasps', name: 'The Birds and the Wasps',
    regions: ['Misthalin'],
    // Released 11 Nov 2026. Starts with Farmer Bea at Bea's farm, on the ridge
    // east of the south-east Varrock mine, and fetches a box of bees from the
    // bee dealer inside the Grand Exchange's east entrance.
    locations: [
      { id: 'beas-farm', label: "Bea's farm, between Varrock and the Digsite", standardAreas: ['Varrock'], chunkOptions: [{ cx: 51, cy: 52 }] },
      { id: 'grand-exchange', label: 'Grand Exchange', standardAreas: ['Varrock'], chunkOptions: [{ cx: 49, cy: 54 }] },
    ],
    skills: {}, prereqs: [], points: 1,
    // Slots checked on the Wiki (12 Nov): both come from the crate by Farmer Bea.
    equipmentRequirements: [
      { slot: 'Head', tier: 1, reason: "Wear the bee hunter's hat to catch the swarms of wasps" },
      { slot: 'Weapon', tier: 1, reason: 'Wield the insect net to catch the swarms of wasps' },
    ],
    difficulty: DropSource.QUEST_NOVICE
  },
  'A Shell of a Friend': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'A Shell of a Friend', name: 'A Shell of a Friend',
    regions: ['Morytania'],
    // Released 11 Nov 2026: helps a juvenile snail on the island by fairy ring
    // ALQ in the Haunted Woods and stays there. The axe spawns nearby.
    locations: [
      { id: 'haunted-woods-snail-island', label: 'Snail island in the Haunted Woods', standardAreas: ['Haunted Woods'], chunkOptions: [{ cx: 55, cy: 54 }] },
    ],
    skills: { 'Herblore': 16, 'Construction': 15 }, prereqs: ['Priest in Peril'], points: 2,
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'A New Leaf': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'A New Leaf', name: 'A New Leaf',
    regions: ['Kourend & Kebos', 'Asgarnia', 'Kandarin', 'Morytania', 'Kharidian Desert'],
    // Released 18 Nov 2026. Starts by eating a cabbage from the field in south
    // Hosidius (1747,3551), then works for Dishop Dennis by the Farming Guild: stew
    // for Jane, Mary, a sergeant and Konar, a potion from Allanna's book, and a
    // sprout spy on five ranges around the world.
    locations: [
      { id: 'hosidius-cabbage-field', label: 'Cabbage field in south Hosidius', standardAreas: ['Hosidius'], chunkOptions: [{ cx: 27, cy: 55 }] },
      { id: 'dishop-dennis-farm', label: "Dishop Dennis's farm, south-east of the Farming Guild", standardAreas: ['Mount Karuulm'], chunkOptions: [{ cx: 20, cy: 58 }] },
      { id: 'farming-guild', label: 'Farming Guild', standardAreas: ['Farming Guild'], chunkOptions: [{ cx: 19, cy: 58 }] },
      { id: 'kebos-farm-mary', label: "Mary's farm, south of the Farming Guild", standardAreas: ['Molch'], chunkOptions: [{ cx: 19, cy: 57 }] },
      { id: 'mount-karuulm-konar', label: 'Konar on top of Mount Karuulm', standardAreas: ['Mount Karuulm'], chunkOptions: [{ cx: 20, cy: 59 }] },
      { id: 'white-knights-castle-range', label: "Range in the White Knights' Castle", standardAreas: ['Falador'], chunkOptions: [{ cx: 46, cy: 52 }] },
      { id: 'hosidius-mess-hall', label: 'Hosidius Mess Hall', standardAreas: ['Hosidius'], chunkOptions: [{ cx: 25, cy: 56 }] },
      { id: 'gnome-restaurant-range', label: 'Gnome Restaurant range in the Tree Gnome Stronghold', standardAreas: ['Tree Gnome Stronghold'], chunkOptions: [{ cx: 38, cy: 54 }] },
      { id: 'port-phasmatys-range', label: 'Range in Port Phasmatys', standardAreas: ['Port Phasmatys'], chunkOptions: [{ cx: 57, cy: 54 }] },
      { id: 'al-kharid-kebab-shop', label: 'Kebab shop in Al Kharid', standardAreas: ['Al Kharid'], chunkOptions: [{ cx: 51, cy: 49 }] },
    ],
    // Allanna only hands over her book once a farming contract from Guildmaster
    // Jane is done, and both are inside the guild.
    oneOf: [{ guilds: ['Farming Guild'], regions: ['Farming Guild'] }],
    manualRequirements: ['Completed at least one farming contract'],
    skills: { 'Farming': 45, 'Cooking': 35, 'Herblore': 32 }, prereqs: ['Priest in Peril'], points: 2,
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Rag and Bone Man III': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'Rag and Bone Man III', name: 'Rag and Bone Man III',
    regions: ['Misthalin'],
    // Released 18 Nov 2026. Starts with the Odd Old Man in Silvarea. Any two
    // wish-list bones will do; the nearest (armoured zombies round the
    // mountain, angry giant rats in Tolna's rift) sit behind the required
    // Defender of Varrock and A Soul's Bane. The death loop and the asylum
    // are reached through him.
    locations: [
      { id: 'odd-old-man-house', label: "Odd Old Man's house in Silvarea", standardAreas: ['Silvarea'], chunkOptions: [{ cx: 52, cy: 54 }] },
    ],
    manualRequirements: ['Can obtain two different bones on the Odd Old Man’s wish list from permitted sources'],
    skills: { 'Slayer': 58 }, prereqs: ['Rag and Bone Man II', 'Dragon Slayer I', 'The Great Brain Robbery', 'Defender of Varrock', 'Tower of Life', "A Soul's Bane"], points: 3, series: 'Rag and Bone Man',
    // Slots checked on the Wiki (22 Nov): the earmuffs are on a desk in the asylum.
    equipmentRequirements: [
      { slot: 'Head', tier: 1, reason: 'Wear earmuffs or a Slayer helmet to fight the ancient banshee' },
      { slot: 'Weapon', tier: 1, reason: "Wield Sedridor's staff to kill Tolna's heads" },
    ],
    difficulty: DropSource.QUEST_EXPERIENCED
  },

  'The Graveyard': {
    kind: 'quest', accessPolicy: 'locations',
    id: 'The Graveyard', name: 'The Graveyard', series: 'Fremennik',
    regions: ['Rellekka'],
    locations: [
      { id: 'olafs-camp', label: "Olaf Hradson's camp", standardAreas: ['Rellekka'], chunkOptions: [{ cx: 42, cy: 58 }] },
      { id: 'rellekka', label: 'Rellekka longhall and harbour', standardAreas: ['Rellekka'], chunkOptions: [{ cx: 41, cy: 57 }] },
      { id: 'fossegrimen', label: "Fossegrimen's lake", standardAreas: ['Rellekka'], chunkOptions: [{ cx: 41, cy: 56 }] },
      { id: 'graveyard-mooring', label: 'Graveyard mooring in Weissmere', standardAreas: ['Rellekka'], chunkOptions: [{ cx: 43, cy: 62 }] },
    ],
    skills: { Sailing: 65, Agility: 65, Woodcutting: 56, Fletching: 54 },
    prereqs: ["Olaf's Quest", 'The Fremennik Exiles', 'Pandemonium'],
    // Both voyages depart from Rellekka and use the same open-sea mooring.
    manualRequirements: [
      "Can reach the Graveyard in Weissmere on your own ice-ready boat or with Volf for 5,000 coins",
      'Can make the seven binding stakes with 7 arctic pine logs, 21 soul runes and a usable runic altar',
    ],
    points: 3, difficulty: DropSource.QUEST_MASTER,
  },

  // --- Miniquests ---
  'Alfred Grimhand\'s Barcrawl': {
    kind: 'miniquest', accessPolicy: 'locations',
    id: 'Alfred Grimhand\'s Barcrawl', name: 'Alfred Grimhand\'s Barcrawl',
    regions: ['Kandarin', 'Misthalin', 'Karamja', 'Asgarnia'],
    locations: [
      LOCATIONS.barbarianOutpost, LOCATIONS.blueMoonInn, LOCATIONS.grandTreeBar,
      LOCATIONS.brimhavenBar, LOCATIONS.yanilleBar, LOCATIONS.eastArdougneBar,
      LOCATIONS.seersVillageBar, LOCATIONS.jollyBoarInn, LOCATIONS.musaPointBar,
      LOCATIONS.faladorBar, LOCATIONS.portSarimBar,
    ],
    skills: {}, prereqs: [], points: 0,
    // Every drink on the card is bought from a barkeeper.
    merchants: ['Bars & Inns'],
    difficulty: DropSource.QUEST_NOVICE
  },
  'Barbarian Training': {
    kind: 'miniquest', accessPolicy: 'regions',
    id: 'Barbarian Training', name: 'Barbarian Training',
    regions: ['Baxtorian Falls'],
    skills: { 'Fishing': 55, 'Firemaking': 35, 'Strength': 35, 'Agility': 15, 'Farming': 15, 'Crafting': 11, 'Smithing': 5, 'Herblore': 4 },
    prereqs: ['Tai Bwo Wannai Trio'], points: 0,
    // Items checked on the Wiki: Any sapling.
    merchants: ['Farming Shops'],
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'Bear Your Soul': {
    kind: 'miniquest', accessPolicy: 'locations',
    id: 'Bear Your Soul', name: 'Bear Your Soul',
    regions: ['Arceuus', 'Taverley'],
    locations: [
      { id: 'arceuus-library', label: 'Arceuus Library', standardAreas: ['Arceuus'], chunkOptions: [{ cx: 25, cy: 59 }] },
      { id: 'aretha-soul-altar', label: 'Aretha near the Soul Altar', standardAreas: ['Arceuus'], chunkOptions: [{ cx: 28, cy: 60 }] },
      { id: 'arceuus-church', label: 'Arceuus church crypt', standardAreas: ['Arceuus'], chunkOptions: [{ cx: 26, cy: 59 }] },
      { id: 'key-master', label: "Key Master in Cerberus' Lair", standardAreas: ['Taverley'], chunkOptions: [{ cx: 45, cy: 53 }] },
    ],
    manualRequirements: ["Can reach the Key Master in Cerberus' Lair using a dusty key, an Agility shortcut or a key master teleport"],
    skills: {}, prereqs: [], points: 0, series: 'Great Kourend',
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Curse of the Empty Lord': {
    kind: 'miniquest', accessPolicy: 'regions',
    id: 'Curse of the Empty Lord', name: 'Curse of the Empty Lord',
    regions: ['Baxtorian Falls'],
    oneOf: [
      // Sequence 1's Kharrim stands at the Chaos Temple (church) altar, 2950,3820 (46,59, Chaos Altar).
      { regions: ['Wilderness Agility Course', 'Chaos Altar', "Rogues' Castle", 'Entrana', "Wizards' Tower"] },
      { regions: ['Wilderness Bandit Camp', 'Graveyard of Shadows', 'Port Sarim', 'Edgeville', 'Slayer Tower'], skills: { Prayer: 31 } },
      { regions: ['Bandit Camp', 'Lava Maze', 'Tree Gnome Stronghold', 'Falador', 'Edgeville'] },
    ],
    skills: { 'Thieving': 53 }, prereqs: [],
    questProgress: [
      { quest: 'Desert Treasure I', label: 'Started Desert Treasure I' },
      { quest: 'The Restless Ghost', label: 'Started The Restless Ghost' },
    ],
    points: 0, series: 'Mahjarrat',
    manualRequirements: [
      'Can reach the ghosts in the sequence Valdez assigned, including the upstairs monastery for sequence 2',
      'Can wear a ghostspeak amulet, or Morytania legs 2 or better outside the Entrana sequence',
    ],
    equipmentRequirements: [
      { slot: 'Ring', tier: 1, reason: 'Wear the ring of visibility while speaking to the ghosts' },
    ],
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  // A quest, not a miniquest, since 3 Nov 2026; left here so the order of QUEST_DATA does not move.
  'Daddy\'s Home': {
    // A quest worth 1 quest point since 3 Nov 2026 (it was a miniquest).
    kind: 'quest', accessPolicy: 'locations',
    id: 'Daddy\'s Home', name: 'Daddy\'s Home',
    regions: ['Misthalin'],
    locations: [LOCATIONS.varrockPalace, LOCATIONS.varrockCenter, LOCATIONS.lumberYard],
    skills: {}, prereqs: [], points: 1,
    // The bolts of cloth and planks come from the Varrock sawmill.
    merchants: ['Sawmill Operators'],
    difficulty: DropSource.QUEST_NOVICE
  },
  'The Enchanted Key': {
    kind: 'miniquest', accessPolicy: 'locations',
    id: 'The Enchanted Key', name: 'The Enchanted Key',
    // The areas of the Wiki's 11 treasure sites (rev 15336907); none is at the Observatory.
    regions: ['Rellekka', 'Tree Gnome Stronghold', 'East Ardougne', 'Arandar', 'Port Sarim', 'Falador', 'Lumbridge', 'Varrock', 'Al Kharid'],
    locations: [
      { id: 'rellekka-dig', label: 'South of Rellekka', standardAreas: ['Rellekka'], chunkOptions: [{ cx: 42, cy: 56 }] },
      { id: 'ardougne-dig', label: 'South of Ardougne', standardAreas: ['East Ardougne'], chunkOptions: [{ cx: 40, cy: 50 }] },
      { id: 'arandar-dig', label: 'South of the Gnome Stronghold', standardAreas: ['Arandar'], chunkOptions: [{ cx: 37, cy: 52 }] },
      { id: 'stronghold-dig', label: 'Inside the Gnome Stronghold', standardAreas: ['Tree Gnome Stronghold'], chunkOptions: [{ cx: 38, cy: 53 }] },
      { id: 'body-altar-dig', label: 'Near the Body Altar', standardAreas: ['Falador'], chunkOptions: [{ cx: 47, cy: 53 }] },
      { id: 'falador-dig', label: 'South of Falador', standardAreas: ['Falador'], chunkOptions: [{ cx: 46, cy: 51 }] },
      { id: 'mudskipper-dig', label: 'Mudskipper Point', standardAreas: ['Port Sarim'], chunkOptions: [{ cx: 47, cy: 49 }] },
      { id: 'swamp-dig', label: 'Lumbridge Swamp', standardAreas: ['Lumbridge'], chunkOptions: [{ cx: 49, cy: 49 }] },
      { id: 'al-kharid-dig', label: 'Al Kharid', standardAreas: ['Al Kharid'], chunkOptions: [{ cx: 51, cy: 50 }] },
      { id: 'varrock-mine-dig', label: 'South-east Varrock mine', standardAreas: ['Varrock'], chunkOptions: [{ cx: 51, cy: 52 }] },
      { id: 'ge-dig', label: 'Grand Exchange', standardAreas: ['Varrock'], chunkOptions: [{ cx: 49, cy: 54 }] },
    ],
    skills: {}, prereqs: ['Making History'], points: 0,
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Enter the Abyss': {
    kind: 'miniquest', accessPolicy: 'locations',
    id: 'Enter the Abyss', name: 'Enter the Abyss',
    regions: ['Misthalin', 'Wilderness'],
    locations: [LOCATIONS.edgevilleDitch, LOCATIONS.varrockSouthGate],
    oneOf: [
      { regions: ['East Ardougne'] },
      { regions: ['Tree Gnome Stronghold'] },
      // Entering the Wizards' Guild needs 66 Magic.
      { guilds: ["Wizards' Guild"], skills: { Magic: 66 } },
    ],
    skills: {}, prereqs: ['Rune Mysteries'], points: 0, series: 'Order of Wizards',
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'Family Pest': {
    kind: 'miniquest', accessPolicy: 'locations',
    id: 'Family Pest', name: 'Family Pest',
    regions: ['Misthalin', 'Kharidian Desert', 'Kandarin'],
    locations: [
      LOCATIONS.eastVarrockGate, LOCATIONS.alKharidMine,
      LOCATIONS.eastCatherby, LOCATIONS.jollyBoarInn,
    ],
    skills: {}, prereqs: ['Family Crest'], points: 0,
    difficulty: DropSource.QUEST_INTERMEDIATE
  },
  'The Frozen Door': {
    kind: 'miniquest', accessPolicy: 'regions',
    id: 'The Frozen Door', name: 'The Frozen Door',
    regions: ['Burthorpe'],
    skills: { 'Agility': 70, 'Strength': 70, 'Ranged': 70, 'Hitpoints': 70 },
    prereqs: ['Desert Treasure I'], points: 0,
    // Items checked on the Wiki (23 Nov): Mith grapple and a crossbow, to reach Kree'arra.
    equipmentRequirements: [
      { slot: 'Weapon', tier: 1, reason: 'Equip a crossbow to fire the grapple' },
      { slot: 'Ammo', tier: 3, reason: 'Equip the mith grapple' },
    ],
    difficulty: DropSource.QUEST_MASTER
  },
  'The General\'s Shadow': {
    kind: 'miniquest', accessPolicy: 'regions-and-locations',
    id: 'The General\'s Shadow', name: 'The General\'s Shadow',
    // The Gnomish scout (38,52) and the Falador scout (48,52) stand outside the Tree Gnome Stronghold and
    // Falador, in East Ardougne and Draynor Village, so neither of those two areas is asked for.
    regions: ['Rellekka', 'Seers\' Village', 'Shilo Village', 'Draynor Village', 'Shantay Pass'],
    // Bouncer's ghost is in the Goblin Cave, whose mouth is between the Fishing Guild (40,53) and Hemenster (41,53).
    oneOf: [{ regions: ['Fishing Guild'] }, { regions: ['Hemenster'] }],
    locations: [
      // General Khazard's spot (42,56) belongs to Rellekka; it is just south-east of Rellekka.
      { id: 'general-khazard', label: 'General Khazard south-east of Rellekka', standardAreas: ['Rellekka'], chunkOptions: [{ cx: 42, cy: 56 }] },
      // The Gnomish scout stands at the Gnome Stronghold's gate, in 38,52, which belongs to East Ardougne.
      { id: 'gnomish-scout', label: 'Gnomish scout outside the Gnome Stronghold', standardAreas: ['East Ardougne'], chunkOptions: [{ cx: 38, cy: 52 }] },
    ],
    skills: {}, prereqs: ['Fight Arena', 'Curse of the Empty Lord'], points: 0, series: 'Mahjarrat',
    // Items checked on the Wiki: Ghostly robes set, ring of visibility, ghostspeak amulet (worn).
    equipmentRequirements: [
      { slot: 'Head', tier: 1, reason: 'Wear ghostly hood' },
      { slot: 'Body', tier: 1, reason: 'Wear ghostly robe top' },
      { slot: 'Legs', tier: 1, reason: 'Wear ghostly robe bottom' },
      { slot: 'Gloves', tier: 1, reason: 'Wear ghostly gloves' },
      { slot: 'Boots', tier: 1, reason: 'Wear ghostly boots' },
      { slot: 'Cape', tier: 1, reason: 'Wear ghostly cloak' },
      { slot: 'Ring', tier: 1, reason: 'Wear ring of visibility' },
      { slot: 'Neck', tier: 1, reason: 'Wear ghostspeak amulet' },
    ],
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'His Faithful Servants': {
    kind: 'miniquest', accessPolicy: 'locations',
    id: 'His Faithful Servants', name: 'His Faithful Servants',
    regions: ['Morytania'], locations: [LOCATIONS.barrows],
    skills: {}, prereqs: ['Priest in Peril'], points: 0, series: 'Mahjarrat',
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'Hopespear\'s Will': {
    kind: 'miniquest', accessPolicy: 'regions',
    id: 'Hopespear\'s Will', name: 'Hopespear\'s Will',
    regions: ['Hemenster'],
    skills: { 'Prayer': 50 },
    prereqs: ['Desert Treasure I', 'Fairytale II - Cure a Queen', 'Land of the Goblins'],
    questProgress: [{ quest: 'The Restless Ghost', label: 'Started The Restless Ghost' }], points: 0,
    // Yu'biusk is reached only by fairy ring BLQ.
    mobility: ['Fairy Rings'],
    // Items checked on the Wiki: Ghostspeak amulet and Ring of visibility (worn).
    equipmentRequirements: [
      { slot: 'Ring', tier: 1, reason: 'Equip ring of visibility or ring of shadows inside the temple' },
      { slot: 'Neck', tier: 1, reason: 'Equip ghostspeak amulet inside the temple (Morytania legs 2+ in Legs slot also works)' },
    ],
    difficulty: DropSource.QUEST_MASTER
  },
  'In Search of Knowledge': {
    kind: 'miniquest', accessPolicy: 'regions',
    id: 'In Search of Knowledge', name: 'In Search of Knowledge',
    regions: ['Hosidius', 'Arceuus'],
    skills: {}, prereqs: [], points: 0,
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'Into the Tombs': {
    kind: 'miniquest', accessPolicy: 'locations',
    id: 'Into the Tombs', name: 'Into the Tombs',
    regions: ['Kharidian Desert'], locations: [LOCATIONS.necropolisMainTemple],
    skills: {}, prereqs: ['Beneath Cursed Sands'], points: 0, series: 'Kharidian',
    difficulty: DropSource.QUEST_MASTER
  },
  'Lair of Tarn Razorlor': {
    kind: 'miniquest', accessPolicy: 'regions',
    id: 'Lair of Tarn Razorlor', name: 'Lair of Tarn Razorlor',
    regions: ['Haunted Mine'],
    skills: { 'Slayer': 40 }, prereqs: ['Haunted Mine'], points: 0,
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'Mage Arena I': {
    kind: 'miniquest', accessPolicy: 'regions',
    id: 'Mage Arena I', name: 'Mage Arena I',
    regions: ['Mage Arena'],
    skills: { 'Magic': 60 }, prereqs: [], points: 0,
    difficulty: DropSource.QUEST_EXPERIENCED
  },
  'Mage Arena II': {
    kind: 'miniquest', accessPolicy: 'regions',
    id: 'Mage Arena II', name: 'Mage Arena II',
    regions: ['Mage Arena'],
    skills: { 'Magic': 75 }, prereqs: ['Mage Arena I'],
    manualRequirements: [
      'Cast Claws of Guthix, Flames of Zamorak, and Saradomin Strike 100 times each inside the Mage Arena',
      'Access to all three assigned demonic follower locations in the Wilderness',
    ],
    points: 0,
    // Items checked on the Wiki: God staff (wielded).
    equipmentRequirements: [
      { slot: 'Weapon', tier: 1, reason: 'Wield your god staff to cast the god spells' },
    ],
    difficulty: DropSource.QUEST_MASTER
  },
  'Skippy and the Mogres': {
    kind: 'miniquest', accessPolicy: 'locations',
    id: 'Skippy and the Mogres', name: 'Skippy and the Mogres',
    regions: ['Asgarnia'], locations: [LOCATIONS.skippysCamp],
    skills: { 'Cooking': 20 }, prereqs: [], points: 0,
    // Items checked on the Wiki: Chocolate bar (for chocolate dust); Nettle tea (nettles are picked wearing gloves, 23 Nov).
    equipmentRequirements: [
      { slot: 'Gloves', tier: 1, reason: 'Wear gloves to pick nettles for the nettle tea' },
    ],
    difficulty: DropSource.QUEST_NOVICE,
    // Alternatives rechecked on the Wiki (13 Oct): chocolate bars also spawn in the Cooks' Guild and Zanaris.
    oneOf: [
      { merchants: ['Food Shops'] },
      { skills: { 'Cooking': 32 }, guilds: ["Cooks' Guild"] },
      { regions: ['Zanaris'], quests: ['Lost City'] },
    ],
  },
  'Vale Totems': {
    kind: 'miniquest', accessPolicy: 'regions',
    id: 'Vale Totems', name: 'Vale Totems',
    regions: ['Auburnvale'],
    skills: { 'Fletching': 20, 'Woodcutting': 15 }, prereqs: ['Children of the Sun'], points: 0,
    // Items checked on the Wiki: Oak logs.
    difficulty: DropSource.QUEST_NOVICE
  },
  'The Fractured Archive': {
    kind: 'miniquest', accessPolicy: 'locations',
    id: 'The Fractured Archive', name: 'The Fractured Archive',
    regions: ['Misthalin'],
    // The lantern and scroll meet in 63,71. The cave entrances are the
    // interior's Fate permissions. While Guthix Sleeps already requires The Lost Tribe.
    locations: [{
      id: 'archive-entrance', label: 'Fractured Archive entrance in the Chasm of Tears', standardAreas: ['Lumbridge'],
      chunkOptions: [{ cx: 49, cy: 49 }, { cx: 50, cy: 50 }]
    }],
    manualRequirements: ['Can reach the Archive entrance by light creature with a lit sapphire lantern or by a Guthixian temple teleport'],
    skills: {}, prereqs: ['While Guthix Sleeps'], points: 0,
    difficulty: DropSource.QUEST_GRANDMASTER
  }
};
/** Canonical quest-point-cape membership: quests award points; optional miniquests do not. */
export const QUEST_CAPE_QUEST_IDS: readonly string[] = Object.freeze(
  Object.values(QUEST_DATA)
    .filter(quest => quest.kind === 'quest')
    .map(quest => quest.id),
);

export const hasCompletedQuestCapeRequirements = (
  completedQuestIds: readonly string[],
): boolean => {
  const completed = new Set(completedQuestIds);
  return QUEST_CAPE_QUEST_IDS.every(id => completed.has(id));
};

// The journal tracks each Recipe for Disaster stage. The game counts all ten together as one quest.
const recipeStages = QUEST_CAPE_QUEST_IDS.filter(id => QUEST_DATA[id].series === 'Recipe for Disaster');
const standaloneQuestIds = QUEST_CAPE_QUEST_IDS.filter(id => QUEST_DATA[id].series !== 'Recipe for Disaster');
export const OFFICIAL_QUEST_COUNT = standaloneQuestIds.length + 1;

export function completedOfficialQuestCount(completedIds: readonly string[]): number {
  const completed = new Set(completedIds);
  return standaloneQuestIds.filter(id => completed.has(id)).length
    + Number(recipeStages.every(id => completed.has(id)));
}
