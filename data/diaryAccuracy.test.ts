import { describe, expect, it } from 'vitest';
import chunkContent from '../public/chunk-content.json';
import diarySource from './sources/achievement-diary-tasks.json';
import { namedAreaChunks } from '../utils/reachability';
import { SUB_AREA_CHUNKS } from './subAreaChunks';
import { ALL_DIARY_TASKS, type DiaryTask, type DiaryTaskRequirementOption } from './diaryTasks';
import { ACTIVITY_ACCESS_AREAS } from './activityAccess';
import { QUEST_DATA } from './questData';
import { MERCHANT_SERVICES } from './merchantServices';
import { FARMING_PATCH_LIST, GUILDS_LIST, ROLLABLE_POH_ITEMS, SLAYER_UNLOCKS_LIST } from './items';
import type { UnlockState } from '../types';
import { evaluateDiaryTaskEligibility } from '../utils/journalStatus';

/**
 * Players reported wrong Achievement Diary data, so every task was checked
 * against the game: the OSRS Wiki's diary pages and the app's own map. The
 * owner approved the fixes on 2 October 2026. Each block below pins its
 * fixes, and most also check every task for the same kind of mistake: map
 * quest gates, desert areas, Barbarian Training, service NPCs and quests
 * that are only partly needed.
 */

const task = (id: string): DiaryTask => {
  const found = ALL_DIARY_TASKS.find(row => row.id === id);
  if (!found) throw new Error(`No Diary task ${id}`);
  return found;
};

/** An account with nothing unlocked but what a check names. */
const account = (overrides: Partial<UnlockState> = {}): UnlockState => ({
  equipment: {}, skills: {}, levels: {}, regions: [], mobility: [], arcana: [],
  housing: [], merchants: [], minigames: [], bosses: [], storage: [], guilds: [],
  farming: [], slayerUnlocks: [], quests: [], diaries: [], cas: [],
  completedTasks: [], collectionLog: {}, ...overrides,
});

it('lists the tools needed to catch a snowy knight and black salamander and chop yew logs from an Ent', () => {
  expect(task('frem_med_6').oneOf?.find(route => route.label === 'Insect net')?.items).toEqual(['Insect net']);
  expect(task('wild_hard_3').items).toEqual(['Net trap']);
  expect(task('wilderness_med_2').items).toEqual(['Mithril axe or better']);
});

describe('Diary tasks are in the areas the game has them in', () => {
  it('puts the Jaldraocht Pyramid altar beside the pyramid, not in Sophanem', () => {
    // The pyramid's chunk (50,45) has been a Bandit Camp chunk since the map change of 8 October 2026;
    // Pollnivneach only borders it. In Chunked the chunk itself counts too (diaryPlaceAudit.test.ts).
    expect(SUB_AREA_CHUNKS['Bandit Camp']).toContainEqual({ cx: 50, cy: 45 });
    expect(task('des_hard_7').oneOf).toEqual([
      { regions: ['Bandit Camp'] },
      { locations: [{ label: 'Jaldraocht Pyramid', chunkOptions: [{ cx: 50, cy: 45 }] }] },
    ]);
    expect(task('des_hard_7').regions).toBeUndefined();
  });

  it('puts the Shadow Dungeon at Baxtorian Falls, where it is entered', () => {
    expect(task('kan_hard_7').regions).toEqual(['Baxtorian Falls']);
  });

  it('puts the Nature Altar in Shilo Village’s chunk, or through the Abyss', () => {
    // The ruins are at (2868, 3018), in Shilo Village's chunk 44,47, far from Tai Bwo Wannai's
    // chunks; the place audit of 4 October 2026 dropped Tai Bwo Wannai (diaryPlaceAudit.test.ts).
    for (const id of ['kar_hard_4', 'kar_elite_1']) {
      // Each way of getting essence is crossed with the two ways to the altar.
      const routes = task(id).oneOf ?? [];
      const viaAbyss = routes.filter(route => route.label?.startsWith('The Abyss'));
      const viaRuins = routes.filter(route => !route.label?.startsWith('The Abyss'));
      expect(viaRuins.length, id).toBeGreaterThan(0);
      for (const route of viaRuins) expect(route.regions, id).toContain('Shilo Village');
      expect(viaAbyss.length, id).toBeGreaterThan(0);
      for (const route of viaAbyss) expect(route, id).toMatchObject({ quests: ['Enter the Abyss'] });
      expect(task(id).regions, id).toBeUndefined();
      expect(task(id).anyOfRegions, id).toBeUndefined();
    }
  });

  it('puts the Thermonuclear Smoke Devil, and its roll, in the Feldip Hills', () => {
    // The Smoke Devil Dungeon is entered in Jiggig Swamp (37,47), not at Castle Wars.
    expect(task('west_elite_2')).toMatchObject({
      regions: ['Feldip Hills'], bosses: ['Thermonuclear Smoke Devil'],
    });
    expect(ACTIVITY_ACCESS_AREAS['Thermonuclear Smoke Devil']).toEqual(['Feldip Hills']);
  });

  it('needs the Kharazi Jungle to eat an oomlie wrap, as for its palm leaves', () => {
    expect(task('kar_hard_3')).toMatchObject({
      regions: ['Kharazi Jungle'],
      questProgress: [expect.objectContaining({ quest: "Legends' Quest" })],
    });
    expect(task('kar_hard_8')).toMatchObject({
      regions: ['Kharazi Jungle'],
      questProgress: [expect.objectContaining({ quest: "Legends' Quest" })],
    });
  });

  it('needs Falador to buy the Isafdar painting from Sir Renitee', () => {
    expect(task('west_hard_10').regions).toEqual(['Falador']);
  });
});

describe('Diary tasks name the area that owns their chunk on the map', () => {
  // The owner kept the map and moved the tasks: each place is in a chunk the
  // map gives to the area beside the one the task names.
  it.each([
    ['kan_med_8', 'Camelot', 'the Catherby farming patches are in 43,54'],
    ['kan_elite_2', 'Camelot', 'the Catherby herb patch is in 43,54'],
    ['kar_easy_4', 'Port Sarim', 'the dock east of Musa Point is in 46,49'],
    ['ard_hard_11', 'East Ardougne', 'the anvil near West Ardougne is in 39,52'],
    ['lum_hard_10', 'Mage Training Arena', 'the altar at Emir’s Arena is in 52,51'],
  ])('tags %s with %s, because %s', (id, area) => {
    expect(task(id).regions).toEqual([area]);
  });

  it('still needs Plague City progress to smith the shield in West Ardougne', () => {
    expect(task('ard_hard_11').questProgress).toEqual([expect.objectContaining({ quest: 'Plague City' })]);
  });
});

describe('Diary trips need the place you leave from and the place you arrive in', () => {
  // The owner's rule: a travel task needs both ends of the trip.
  it.each([
    ['des_med_5', 'the magic carpet to Uzer', ['Shantay Pass', 'Ruins of Uzer']],
    ['des_easy_11', 'the magic carpet to Pollnivneach', ['Shantay Pass', 'Pollnivneach']],
    ['fal_easy_8', 'the boat to Entrana', ['Port Sarim', 'Entrana']],
    ['kar_easy_5', 'the boat from Brimhaven to Ardougne', ['Brimhaven', 'East Ardougne']],
    ['ard_easy_8', 'the Ardougne lever to the Deserted Keep (49,61)', ['East Ardougne', 'Mage Arena']],
    ['frem_med_8', 'the walk from Waterbirth Island to the Lighthouse', ['Lighthouse', 'Waterbirth Island']],
    ['kan_med_4', 'the Water Obelisk grapple, reached through Taverley Dungeon', ['Catherby', 'Taverley']],
    ['kan_hard_5', 'the Water Obelisk, reached through Taverley Dungeon', ['Catherby', 'Taverley']],
  ] as const)('tags %s with each area %s passes through', (id, _trip, areas) => {
    expect(task(id).regions).toEqual(areas);
  });

  it('takes the boat to Land’s End from Port Sarim or Port Piscarilius', () => {
    expect(task('kou_easy_6')).toMatchObject({
      regions: ["Land's End"], anyOfRegions: ['Port Sarim', 'Piscarilius'],
    });
  });

  it('lands either Wilderness lever at the Deserted Keep', () => {
    expect(task('wilderness_easy_2')).toMatchObject({
      regions: ['Mage Arena'], anyOfRegions: ['East Ardougne', 'Edgeville'],
    });
  });
});

/** North of the Shantay Pass: no desert heat, and the Desert Diary's areas leave them out. */
const NOT_DESERT = ['Al Kharid', 'Duel Arena / PvP Arena', 'Mage Training Arena'];
/** The areas a task names, and the areas its location chunks belong to. */
const AREA_OF_CHUNK = new Map<string, string>(Object.entries(SUB_AREA_CHUNKS as Record<string, { cx: number; cy: number }[]>)
  .flatMap(([area, chunks]) => chunks.map(({ cx, cy }) => [`${cx},${cy}`, area] as const)));
const locationChunks = (row: DiaryTask): string[] => [row, ...(row.oneOf ?? [])]
  .flatMap(requirement => requirement.locations ?? [])
  .flatMap(group => group.chunkOptions.map(({ cx, cy }) => `${cx},${cy}`));
const placesOf = (row: DiaryTask): string[] => [
  ...(row.regions ?? []), ...(row.anyOfRegions ?? []), ...(row.oneOf ?? []).flatMap(option => option.regions ?? []),
  ...locationChunks(row).flatMap(chunk => AREA_OF_CHUNK.get(chunk) ?? []),
];

describe('Desert Diary tasks done in the desert', () => {
  it('accept any desert area for a combat potion, Humidify and Ice Barrage, and the open sand between', () => {
    const areas = [
      'Shantay Pass', 'Pollnivneach', 'Nardah', 'Sophanem', 'Menaphos', 'Bandit Camp', 'Bedabin Camp',
      'Ruins of Uzer', 'Agility Pyramid', "Giants' Plateau", 'Kalphite Lair', 'Ruins of Unkah',
    ];
    for (const id of ['des_med_8', 'des_hard_3', 'des_elite_2']) {
      // One group of chunks: every chunk of those areas, and the desert chunks that have no area
      // (the place audit of 4 October 2026, so Chunked runs can do them on open sand).
      const chunks = locationChunks(task(id));
      for (const area of areas) {
        expect(namedAreaChunks(area).every(({ cx, cy }) => chunks.includes(`${cx},${cy}`)), `${id}: ${area}`).toBe(true);
      }
      expect(chunks, id).toEqual(expect.arrayContaining(['50,45', '53,48', '53,49']));
      expect(task(id).anyOfRegions, id).toBeUndefined();
    }
  });

  it('never accept Al Kharid, the Duel Arena or the Mage Training Arena', () => {
    // The Desert Diary's areas are "Kharidian Desert (not including Al Kharid)" (wiki rev 15280543).
    const inTheDesert = ALL_DIARY_TASKS.filter(row => row.tierId.startsWith('Desert') && /\bdesert\b/i.test(row.description));
    expect(inTheDesert.map(row => row.id)).toEqual(expect.arrayContaining(['des_med_8', 'des_hard_3', 'des_elite_2']));
    for (const row of inTheDesert) {
      expect(placesOf(row).filter(area => NOT_DESERT.includes(area)), row.id).toEqual([]);
    }
  });
});

/** The quests the map makes you finish before you may enter a chunk, by chunk id (cx * 256 + cy). */
const MAP_QUEST_GATES = (chunkContent as { questSections: Record<string, string[]> }).questSections;
type Chunk = { cx: number; cy: number };

/** Every quest that must be done before `quest`, by QUEST_DATA's prerequisites. */
const prerequisitesOf = (quest: string, into = new Set<string>()): Set<string> => {
  for (const before of QUEST_DATA[quest]?.prereqs ?? []) {
    if (into.has(before)) continue;
    into.add(before);
    prerequisitesOf(before, into);
  }
  return into;
};

/** A chunk's gate quests, each with the quests it needs first. */
const gatesOfChunk = ({ cx, cy }: Chunk): Set<string> => {
  const gates = new Set<string>();
  for (const quest of MAP_QUEST_GATES[String(cx * 256 + cy)] ?? []) {
    gates.add(quest);
    prerequisitesOf(quest, gates);
  }
  return gates;
};

/** What every one of several places needs: one place is enough, so only the quests all of them need. */
const commonTo = (sets: readonly Set<string>[]): Set<string> => (sets.length
  ? new Set([...sets[0]].filter(quest => sets.every(set => set.has(quest))))
  : new Set());

/** The quests an area needs: the gate on any of its chunks. (No area a task names is only partly gated.) */
const areaGates = (area: string): Set<string> => new Set(namedAreaChunks(area).flatMap(chunk => [...gatesOfChunk(chunk)]));

/** The quests a requirement's areas and places need. */
const gatesNeeded = (requirement: DiaryTaskRequirementOption & { anyOfRegions?: string[] }): Set<string> => {
  const needed = new Set<string>();
  const add = (set: Set<string>) => set.forEach(quest => needed.add(quest));
  for (const area of requirement.regions ?? []) add(areaGates(area));
  if (requirement.anyOfRegions?.length) add(commonTo(requirement.anyOfRegions.map(areaGates)));
  for (const location of requirement.locations ?? []) add(commonTo(location.chunkOptions.map(gatesOfChunk)));
  return needed;
};

/** The quests a requirement shows are done: those it lists, what they need first, and what a quest in progress needed first. */
const questsDone = (...requirements: (DiaryTaskRequirementOption | undefined)[]): Set<string> => {
  const done = new Set<string>();
  for (const requirement of requirements) {
    for (const quest of requirement?.quests ?? []) {
      done.add(quest);
      prerequisitesOf(quest, done);
    }
    for (const { quest } of requirement?.questProgress ?? []) prerequisitesOf(quest, done);
  }
  return done;
};

/** Gate quests a task's areas need but no route of it shows are done. */
const missingGates = (row: DiaryTask): string[] => {
  if (row.allQuests) return [];
  const missing = new Set<string>();
  const routes = row.oneOf?.length ? row.oneOf : [undefined];
  for (const route of routes) {
    if (route?.allQuests) continue;
    const done = questsDone(row, route);
    const needed = new Set([...gatesNeeded(row), ...(route ? gatesNeeded(route) : [])]);
    needed.forEach(quest => { if (!done.has(quest)) missing.add(quest); });
  }
  return [...missing].sort();
};

describe('Diary tasks behind a quest gate on the map', () => {
  it('ask for Priest in Peril wherever Morytania’s map gate needs it', () => {
    // The map puts 40 Morytania chunks, Paterdomus's among them, behind Priest in Peril.
    for (const id of [
      'mor_easy_1', 'mor_easy_2', 'mor_easy_4', 'mor_easy_5', 'mor_easy_6', 'mor_easy_7', 'mor_easy_8',
      'mor_easy_9', 'mor_easy_10', 'mor_med_1', 'mor_med_2', 'mor_med_3', 'mor_med_4', 'mor_med_8',
      'mor_hard_2', 'mor_hard_7', 'mor_hard_9', 'mor_elite_3', 'mor_elite_4', 'mor_elite_5', 'mor_elite_6',
    ]) {
      expect(task(id).quests, id).toContain('Priest in Peril');
    }
    // Killing a ghoul and the Salve bridge shortcut are tagged Paterdomus, whose chunk is behind the gate.
    expect(task('mor_easy_7')).toMatchObject({ regions: ['Paterdomus'], quests: ['Priest in Peril'] });
    expect(task('mor_hard_9')).toMatchObject({ regions: ['Paterdomus'], quests: ['Priest in Peril'] });
  });

  it('keep the quests they had before Priest in Peril', () => {
    expect(task('mor_med_8').quests).toEqual(['Dwarf Cannon', 'Priest in Peril']);
    expect(task('mor_elite_3').quests).toEqual(['Lunar Diplomacy', 'Priest in Peril']);
  });

  it('enter Port Phasmatys for the furnace with Ghosts Ahoy, ecto-tokens or a charter ship', () => {
    // Wiki Port Phasmatys rev 15381748: entry through the energy barriers needs two ecto-tokens unless Ghosts Ahoy is
    // done, or a charter ship; the furnace is inside the town. Same wording as the range task (mor_easy_2).
    expect(task('mor_med_8').oneOf).toEqual([
      { label: 'Ghosts Ahoy', quests: ['Ghosts Ahoy'] },
      { label: 'Ecto-tokens or charter ship', manualRequirements: ['Ecto-tokens or charter ship'] },
    ]);
    expect(task('mor_easy_2').oneOf?.map(route => route.manualRequirements ?? route.quests))
      .toContainEqual(['Ecto-tokens or charter ship']);
  });

  it('list the quest that opens every area they need, or a quest that needs it first', () => {
    const gated = ALL_DIARY_TASKS.filter(row => [...gatesNeeded(row), ...(row.oneOf ?? []).flatMap(option => [...gatesNeeded(option)])].length);
    // The check covers the Morytania tasks, Mos Le'Harmless and Harmony Island.
    expect(gated.length).toBeGreaterThan(30);
    const missing = Object.fromEntries(gated.map(row => [row.id, missingGates(row)]).filter(([, quests]) => quests.length));
    expect(missing).toEqual({});
  });

  it('finds a missing gate quest, so the check can fail', () => {
    expect(missingGates({ id: 'probe', tierId: 'Morytania Easy', description: 'Kill a Ghoul.', regions: ['Paterdomus'] }))
      .toEqual(['Priest in Peril']);
    expect(missingGates({ id: 'probe', tierId: 'Morytania Easy', description: 'Kill a Ghoul.', regions: ['Paterdomus'], quests: ['Nature Spirit'] }))
      .toEqual([]);
    expect(missingGates({ id: 'probe', tierId: 'Morytania Hard', description: 'Visit Mos Le’Harmless.', anyOfRegions: ["Mos Le'Harmless", 'Harmony Island'] }))
      .toEqual(expect.arrayContaining(['Cabin Fever', 'Priest in Peril']));
  });
});

/** The source rows, for what the wiki says each task needs (`sourceRequirements`). */
const SOURCE_REQUIREMENTS = new Map((diarySource as { tasks: { id: string; sourceRequirements?: string }[] }).tasks
  .map(row => [row.id, row.sourceRequirements ?? '']));
const barbarianProgress = (row: DiaryTask): string[] => [row, ...(row.oneOf ?? [])]
  .flatMap(requirement => requirement.questProgress ?? [])
  .filter(progress => progress.quest === 'Barbarian Training')
  .map(progress => progress.label);

describe('Diary tasks that use a barbarian skill', () => {
  // Barbarian Training (wiki rev 15359145): Tai Bwo Wannai Trio is "not required to start"; only Otto's
  // spear and hasta smithing needs it. Each task needs its own part of the miniquest, not all of it.
  it.each([
    ['kan_hard_1', 'Learned heavy rod fishing in Barbarian Training'],
    ['kan_hard_6', 'Learned to light fires with a bow in Barbarian Training'],
    ['kan_hard_8', 'Finished bow firemaking in Barbarian Training, which opens the Ancient Cavern'],
    ['kan_hard_11', 'Learned to smith spears in Barbarian Training'],
    ['kan_elite_3', 'Learned barehanded fishing in Barbarian Training'],
    ['kan_elite_4', 'Finished the Herblore part of Barbarian Training'],
    ['kan_elite_5', 'Learned to smith hastae in Barbarian Training'],
    ['kan_elite_6', 'Learned to build pyre ships in Barbarian Training'],
    ['mor_elite_1', 'Learned barehanded fishing in Barbarian Training'],
  ])('asks %s for its part of Barbarian Training: %s', (id, label) => {
    expect(barbarianProgress(task(id))).toEqual([label]);
  });

  it('asks for Tai Bwo Wannai Trio only where Otto teaches smithing', () => {
    expect(task('kan_hard_11').quests).toEqual(['Tai Bwo Wannai Trio']);
    expect(task('kan_elite_5').quests).toEqual(['Tai Bwo Wannai Trio']);
    for (const id of ['kan_hard_1', 'kan_hard_6', 'kan_hard_8', 'kan_elite_3', 'kan_elite_4', 'kan_elite_6', 'mor_elite_1']) {
      expect(task(id).quests ?? [], id).not.toContain('Tai Bwo Wannai Trio');
    }
  });

  it('use the bare-handed route on the Catherby sharks, and no item stands for the training', () => {
    const bareHanded = task('kan_elite_3').oneOf?.find(option => option.label === 'Bare-handed fishing');
    expect(bareHanded).toMatchObject({ skills: { Fishing: 96, Strength: 76 } });
    expect(bareHanded?.items).toBeUndefined();
    expect(task('mor_elite_1').items).toBeUndefined();
  });

  it('ask every task the wiki gives a barbarian skill for Barbarian Training progress, never the whole miniquest', () => {
    const barbarian = ALL_DIARY_TASKS.filter(row => /Access to Barbarian|or Barbarian Fishing/.test(SOURCE_REQUIREMENTS.get(row.id) ?? ''));
    expect(barbarian.map(row => row.id).sort()).toEqual([
      'kan_elite_3', 'kan_elite_4', 'kan_elite_5', 'kan_elite_6', 'kan_hard_1', 'kan_hard_11', 'kan_hard_6', 'kan_hard_8', 'mor_elite_1',
    ]);
    for (const row of barbarian) {
      expect(barbarianProgress(row), row.id).toHaveLength(1);
      for (const requirement of [row, ...(row.oneOf ?? [])]) {
        expect(requirement.quests ?? [], row.id).not.toContain('Barbarian Training');
        expect((requirement.items ?? []).filter(item => /Barbarian/.test(item)), row.id).toEqual([]);
      }
    }
  });
});

/** How task descriptions name the service NPCs in data/merchantServices.ts, when not by name. */
const SERVICE_NAMES: Readonly<Record<string, string>> = { Sawmill: 'Sawmill Operator', 'Nardah Herbalist': 'Zahur' };
const merchantsOf = (row: DiaryTask): string[] => [row, ...(row.oneOf ?? [])].flatMap(requirement => requirement.merchants ?? []);

describe('Diary tasks that use a shop or a service', () => {
  it('takes mahogany logs from Managing Miscellania for Plank Make, as for the other mahogany plank tasks', () => {
    // Varrock Diary rev 15404243, Elite 2 names 20 mahogany logs, not a Woodcutting level. Etceteria's hardwood
    // labour (after Royal Trouble) cuts mahogany (Wiki Managing Miscellania).
    const miscellania = { label: 'Managing Miscellania', regions: ['Miscellania & Etceteria'], quests: ['Royal Trouble'] };
    expect(task('var_elite_2')).toMatchObject({ skills: { Magic: 86 }, quests: ['Dream Mentor'], arcana: ['Lunar Spellbook'] });
    expect(task('var_elite_2').oneOf).toEqual([{ skills: { Woodcutting: 50 } }, miscellania]);
    expect(task('var_med_10').oneOf).toEqual([{ skills: { Woodcutting: 50 } }, miscellania]);
  });

  it.each([
    ['mor_easy_5', 'Tanners', 'Sbott tans a hide'],
    ['var_easy_4', 'Sawmill Operators', 'the Sawmill makes a plank'],
    ['var_med_10', 'Sawmill Operators', 'the Sawmill makes 20 mahogany planks'],
    ['kan_hard_10', 'Real Estate Agents', 'the Seers’ estate agent redecorates'],
    ['var_hard_7', 'Real Estate Agents', 'the Varrock estate agent redecorates'],
    ['des_med_11', 'Real Estate Agents', 'the house moves to Pollnivneach'],
    ['var_med_3', 'Pet Shops', 'Gertrude colours the kitten'],
    ['ard_easy_9', 'Hunter Shops', 'it views Aleck’s Hunter Emporium'],
    ['ard_easy_3', 'Silk Shops', 'the silk trader buys the silk'],
    ['des_easy_6', 'Decanters', 'Zahur, the Nardah Herbalist, cleans the herb'],
  ])('asks %s for %s, because %s', (id, merchant) => {
    expect(task(id).merchants).toEqual([merchant]);
  });

  it('buys the dragon sq shield right half in the Legends\' Guild or the Myths\' Guild', () => {
    // Shield right half rev 15184183: "can be bought in the Legends' Guild or the Myths' Guild"; nothing drops it.
    // The tracker files the Legends' Guild shop under General Stores and the Myths' Guild Armoury under Platebody Shops.
    expect(task('ard_hard_11').oneOf).toEqual([
      expect.objectContaining({ quests: ["Legends' Quest"], guilds: ["Legends' Guild"], merchants: ['General Stores'] }),
      expect.objectContaining({ quests: ['Dragon Slayer II'], guilds: ["Myths' Guild"], merchants: ['Platebody Shops'] }),
    ]);
    const smith = account({ skills: { Smithing: 10 }, levels: { Smithing: 99 }, regions: ['East Ardougne'] });
    expect(evaluateDiaryTaskEligibility(task('ard_hard_11'), smith).machineEligible).toBe(false);
    expect(evaluateDiaryTaskEligibility(task('ard_hard_11'), {
      ...smith, regions: ['East Ardougne', "Legends' Guild"], quests: ["Legends' Quest"], merchants: ['General Stores'], guilds: ["Legends' Guild"],
    }).machineEligible).toBe(true);
    expect(evaluateDiaryTaskEligibility(task('ard_hard_11'), {
      ...smith, regions: ['East Ardougne', 'Corsair Cove'], quests: ['Dragon Slayer II'], merchants: ['Platebody Shops'], guilds: ["Myths' Guild"],
    }).machineEligible).toBe(true);
  });

  it('asks des_elite_4 for Taxidermists, because the Canifis taxidermist stuffs the KQ head, and Stonemasons for the gold leaves', () => {
    expect(task('des_elite_4').merchants).toEqual(['Taxidermists', 'Stonemasons']);
  });

  it('lets an ironman reach Pollnivneach through the house portal, without teleport tablets', () => {
    // "Ironmen must instead enter their house via the Pollnivneach house portal" (wiki rev 15280543).
    expect(task('des_med_11')).toMatchObject({ skills: { Construction: 20 }, regions: ['Pollnivneach'] });
    expect(task('des_med_11').mobility).toBeUndefined();
  });

  it('needs Canifis, where the taxidermist stuffs the KQ head', () => {
    expect(task('des_elite_4')).toMatchObject({ regions: ['Canifis'], quests: ['Priest in Peril'] });
  });

  it('need the category of any service NPC they name', () => {
    const named: string[] = [];
    for (const row of ALL_DIARY_TASKS) {
      for (const [name, service] of [...Object.keys(MERCHANT_SERVICES).map(key => [key, key]), ...Object.entries(SERVICE_NAMES)]) {
        const npc = name.replace(/\s*\(.*\)$/, '');
        if (!new RegExp(`\\b${npc}\\b`, 'i').test(row.description)) continue;
        named.push(row.id);
        expect(merchantsOf(row), `${row.id} names ${npc}`).toContain(MERCHANT_SERVICES[service].category);
      }
    }
    expect([...new Set(named)].sort()).toEqual(['ard_easy_3', 'des_easy_6', 'kan_hard_10', 'mor_easy_5', 'var_easy_4', 'var_hard_7']);
  });
});

describe('Diary tasks that need a minigame’s or a boss’s loot', () => {
  // The owner's rule of 2 October 2026: loot counts like playing, on the route that uses it.
  it('needs Intelligence Gathering to deliver intelligence to Captain Ginea', () => {
    expect(task('kou_med_8')).toMatchObject({ regions: ['Shayzien'], minigames: ['Intelligence Gathering'] });
  });

  it('needs the TzHaar Fight Cave for a fire cape, and the Kalphite Queen for her head', () => {
    expect(task('kar_elite_4').bosses).toEqual(['TzHaar Fight Cave']);
    expect(task('des_elite_4').bosses).toEqual(['Kalphite Queen']);
  });

  it('needs Tai Bwo Wannai Cleanup only on the routes that use its trading sticks or gem rocks', () => {
    for (const [id, cleanupRoute] of [['kar_med_8', 'Hardwood Grove'], ['kar_med_9', 'Hardwood Grove'], ['kar_med_19', 'Tai Bwo Wannai Cleanup']]) {
      const row = task(id);
      expect(row.minigames, id).toBeUndefined();
      for (const option of row.oneOf ?? []) {
        expect(option.minigames, `${id} ${option.label}`).toEqual(option.label === cleanupRoute ? ['Tai Bwo Wannai Cleanup'] : undefined);
      }
    }
  });
});

describe('Diary tasks in Zanaris', () => {
  // Zanaris is entered "by wielding a dramen staff or lunar staff" (wiki rev 15351742). The Lumbridge
  // Elite reward, fairy rings without a staff, comes after these tiers, so it never waives the staff here.
  const STAFF = {
    slot: 'Weapon', tier: 1, reason: 'Dramen or lunar staff to enter Zanaris',
    manualCheck: 'Have Dramen or lunar staff to enter Zanaris and confirm that the specific item is permitted by your equipment tier',
  };

  it('needs a wielded dramen or lunar staff to get a Slayer task from Chaeldar', () => {
    expect(task('lum_med_10')).toMatchObject({
      quests: ['Lost City'], regions: ['Zanaris'], equipmentRequirements: [STAFF],
    });
    expect(task('lum_med_10').equipmentRequirements?.[0].unlessDiary).toBeUndefined();
  });

  it('reaches the cosmic altar with the staff or through the Abyss, after Lost City either way', () => {
    expect(task('lum_hard_2')).toMatchObject({
      quests: ['Lost City'], regions: ['Zanaris'],
      oneOf: [
        { label: 'Zanaris', equipmentRequirements: [STAFF] },
        { label: 'The Abyss', quests: ['Enter the Abyss'], regions: ['Edgeville'] },
      ],
    });
    // The altar takes a cosmic or catalytic talisman or tiara, unless you arrive through the Abyss,
    // whose rift skips Zanaris. Essence for it comes from Rune Mysteries, minotaurs, Daeyalt or Temple Trekking.
    expect(task('lum_hard_3')).toMatchObject({ quests: ['Lost City'] });
    expect(task('lum_hard_3').regions ?? []).toEqual([]);
    const routes = task('lum_hard_3').oneOf ?? [];
    expect(routes.map(route => route.label)).toEqual([
      'Zanaris + Mine pure essence', 'Zanaris + Minotaur drops', 'Zanaris + Daeyalt essence', 'Zanaris + Temple Trekking',
      'The Abyss + Mine pure essence', 'The Abyss + Minotaur drops', 'The Abyss + Temple Trekking',
    ]);
    expect(routes[0]).toMatchObject({ quests: ['Rune Mysteries'], skills: { Mining: 30 } });
    for (const route of routes.slice(0, 4)) {
      expect(route).toMatchObject({ items: ['Cosmic or catalytic talisman or tiara'], equipmentRequirements: [STAFF], regions: expect.arrayContaining(['Zanaris']) });
    }
    for (const route of routes.slice(4)) {
      expect(route).toMatchObject({ quests: ['Enter the Abyss'], regions: expect.arrayContaining(['Edgeville']) });
      expect(route.items).toBeUndefined();
      expect(route.regions).not.toContain('Zanaris');
    }
  });
});

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

describe('Diary tasks that need only part of a quest', () => {
  it.each(['frem_easy_9', 'frem_elite_5', 'frem_elite_6', 'wild_hard_8'])(
    'accepts %s with Troll Stronghold under way, or the Easy Combat Achievements', id => {
      // "Partial completion of the Troll Stronghold": it needs Death Plateau done, not Troll Stronghold.
      expect(task(id).oneOf).toEqual([
        {
          label: 'Troll Stronghold progress',
          quests: ['Death Plateau'],
          questProgress: [{ quest: 'Troll Stronghold', label: expect.stringContaining('Troll Stronghold') }],
        },
        { cas: ['Easy'] },
      ]);
      expect(task(id).quests ?? []).not.toContain('Troll Stronghold');
    },
  );

  it('needs 60 Strength or 60 Agility to enter the God Wars Dungeon for the Spiritual mage', () => {
    // God Wars Dungeon rev 15384639: entry needs "either 60 Strength or 60 Agility", as the Wilderness
    // God Wars Dungeon tasks already ask; the generals' task asks 70 of both.
    expect(task('frem_elite_6').anyOfSkillsLevel).toEqual({ skills: ['Strength', 'Agility'], level: 60 });
    const slayer = account({ skills: { Slayer: 10 }, levels: { Slayer: 99 }, regions: ['Burthorpe'], cas: ['Easy'] });
    expect(evaluateDiaryTaskEligibility(task('frem_elite_6'), slayer).machineEligible).toBe(false);
    expect(evaluateDiaryTaskEligibility(task('frem_elite_6'), {
      ...slayer, skills: { Slayer: 10, Agility: 10 }, levels: { Slayer: 99, Agility: 60 },
    }).machineEligible).toBe(true);
  });

  it('smelts in The Forsaken Tower partway through the quest, after Client of Kourend', () => {
    // The pinned wiki text said completion; the current page says "Partial completion" (rev 15357910).
    expect(task('kou_hard_2')).toMatchObject({
      quests: ['Client of Kourend'],
      questProgress: [expect.objectContaining({ quest: 'The Forsaken Tower' })],
    });
  });

  it('catches the Burgh de Rott shark once In Aid of the Myreque is started', () => {
    // The pinned wiki text said completion; the current page says "Partial completion" (rev 15409170), and
    // Burgh de Rott needs only the quest started.
    expect(task('mor_elite_1').quests ?? []).not.toContain('In Aid of the Myreque');
    expect(task('mor_elite_1').questProgress).toEqual(expect.arrayContaining([
      { quest: 'In Aid of the Myreque', label: 'Started In Aid of the Myreque' },
    ]));
    // Starting the quest still needs what the quest page marks for the start: In Search of the Myreque done, and
    // 25 Agility, 25 Crafting, 15 Mining and 7 Magic (In Aid of the Myreque, Questreqstart).
    expect(task('mor_elite_1')).toMatchObject({
      quests: ['In Search of the Myreque'],
      skills: { Fishing: 96, Strength: 76, Agility: 25, Crafting: 25, Mining: 15, Magic: 7 },
    });
  });

  it('boards the Swampy boat once Nature Spirit is started', () => {
    expect(task('mor_med_7')).toMatchObject({
      quests: ['Priest in Peril', 'The Restless Ghost'],
      questProgress: [{ quest: 'Nature Spirit', label: 'Started Nature Spirit' }],
    });
  });

  it('keep what a started quest needs before it can be started', () => {
    // A quest in progress is only a check the player confirms, so the quests it needs first are hard gates on the
    // same route (the rule of the Burgh de Rott shark repair). Prerequisites come from QUEST_DATA. These are the
    // tasks checked against the quest pages on 23 Nov 2026; tasks of other diaries are not yet reviewed this way.
    const reviewed = new Set([
      'mor_easy_6', 'mor_elite_1', 'mor_med_7', 'mor_med_9', 'mor_med_11', 'mor_hard_3', 'kou_hard_2', 'wild_hard_8',
      'west_med_4', 'west_med_5', 'west_hard_1', 'west_hard_5', 'west_hard_6', 'west_hard_7', 'west_hard_8',
      'west_hard_11', 'west_elite_1', 'west_elite_7', 'wilderness_med_10', 'var_med_3', 'western_med_7',
      'kou_med_1', 'lum_med_4',
    ]);
    const missing: string[] = [];
    for (const row of ALL_DIARY_TASKS.filter(candidate => reviewed.has(candidate.id))) {
      for (const route of row.oneOf?.length ? row.oneOf : [undefined]) {
        const done = new Set<string>();
        for (const quest of [...(row.quests ?? []), ...(route?.quests ?? [])]) {
          done.add(quest);
          prerequisitesOf(quest, done);
        }
        for (const { quest } of [...(row.questProgress ?? []), ...(route?.questProgress ?? [])]) {
          // Barbarian Training starts without Tai Bwo Wannai Trio (Questreqstart=no); only its smithing part needs it.
          if (quest === 'Barbarian Training') continue;
          for (const before of QUEST_DATA[quest]?.prereqs ?? []) {
            if (!done.has(before)) missing.push(`${row.id}${route?.label ? ` (${route.label})` : ''}: ${before} for ${quest}`);
          }
        }
      }
    }
    expect([...new Set(missing)]).toEqual([]);
  });

  it('asks for the start gates of each quest a task needs only started', () => {
    // Quest pages (23 Nov 2026), Quest details: the quests needed first, and the skills marked Questreqstart=yes.
    expect(task('mor_med_11')).toMatchObject({
      quests: ['In Search of the Myreque'], skills: { Herblore: 22, Agility: 25, Crafting: 25, Mining: 15, Magic: 7 },
    });
    expect(task('mor_med_9')).toMatchObject({ quests: ['Zogre Flesh Eaters', 'Priest in Peril'], skills: { Slayer: 42 } });
    expect(task('mor_hard_3').quests).toEqual(['Creature of Fenkenstrain', 'Cabin Fever', 'RFD: Pirate Pete']);
    for (const id of ['west_med_4', 'west_med_5', 'west_hard_5', 'west_hard_6']) {
      expect(task(id).quests, id).toEqual(['The Grand Tree', 'Tree Gnome Village']);
    }
    for (const id of ['west_hard_7', 'west_hard_11', 'west_elite_1']) expect(task(id).quests, id).toEqual(['Underground Pass']);
    expect(task('west_hard_8')).toMatchObject({
      quests: ['Roving Elves', 'Big Chompy Bird Hunting', 'Sheep Herder'], skills: { Farming: 68, Ranged: 60, Thieving: 50 },
    });
    expect(task('west_elite_7')).toMatchObject({
      quests: ['Roving Elves', 'Big Chompy Bird Hunting', 'Sheep Herder'], skills: { Thieving: 85, Ranged: 60 },
    });
    expect(task('west_hard_1').oneOf?.[0]).toMatchObject({
      regions: ['Lletya'], quests: ['Big Chompy Bird Hunting', 'Sheep Herder'], skills: { Thieving: 50 },
    });
    expect(task('west_hard_1').oneOf?.[1]).toEqual({ regions: ['Iorwerth Camp'] });
    expect(task('wilderness_med_10').quests).toEqual(['Dwarf Cannon', 'Fishing Contest']);
    expect(task('var_med_3')).toMatchObject({ quests: ["Gertrude's Cat", 'Creature of Fenkenstrain'], skills: { Farming: 25 } });
    expect(task('western_med_7').quests).toEqual(['The Grand Tree', 'Rune Mysteries', 'Shilo Village']);
    for (const id of ['kou_med_1', 'lum_med_4']) expect(task(id).quests, id).toEqual(['Fairytale I - Growing Pains']);
  });

  it('never ask for the whole quest where the wiki asks for part of it', () => {
    const quests = Object.keys(QUEST_DATA);
    const partial: string[] = [];
    for (const row of ALL_DIARY_TASKS) {
      const text = SOURCE_REQUIREMENTS.get(row.id) ?? '';
      for (const quest of quests) {
        const named = new RegExp(`(partial completion of|quest start of|started) (the )?${escapeRegExp(quest)}(?!\\w)`, 'i');
        if (!named.test(text)) continue;
        partial.push(row.id);
        for (const requirement of [row, ...(row.oneOf ?? [])]) {
          expect(requirement.quests ?? [], `${row.id} needs only part of ${quest}`).not.toContain(quest);
        }
      }
    }
    expect(partial).toEqual(expect.arrayContaining(['frem_easy_9', 'frem_elite_5', 'frem_elite_6', 'wild_hard_8', 'mor_med_7']));
  });
});

describe('Diary tasks in the Karuulm Slayer Dungeon', () => {
  const BOOTS = {
    slot: 'Boots', tier: 1, reason: 'Boots of stone, brimstone or granite', unlessDiary: 'Kourend Elite',
    manualCheck: 'Have Boots of stone, brimstone or granite and confirm that the specific item is permitted by your equipment tier',
  };

  it('needs boots of stone, brimstone or granite to kill a wyrm, unless the Kourend Elite reward is claimed', () => {
    expect(task('kou_hard_9')).toMatchObject({ regions: ['Mount Karuulm'], equipmentRequirements: [BOOTS] });
    const wyrmHunter = account({
      regions: ['Mount Karuulm'], merchants: ['Slayer Equipment'], skills: { Slayer: 10 }, levels: { Slayer: 62 },
    });
    expect(evaluateDiaryTaskEligibility(task('kou_hard_9'), wyrmHunter).blockers)
      .toEqual([expect.objectContaining({ kind: 'equipment', slot: 'Boots', tier: 1 })]);
    expect(evaluateDiaryTaskEligibility(task('kou_hard_9'), { ...wyrmHunter, equipment: { Boots: 1 } }))
      .toMatchObject({ machineEligible: true, manualChecks: [BOOTS.manualCheck] });
    expect(evaluateDiaryTaskEligibility(task('kou_hard_9'), { ...wyrmHunter, diaries: ['Kourend Elite'] }))
      .toMatchObject({ eligible: true, blockers: [] });
  });

  it('needs the same boots to reach the hydras, which are past the entrance chamber', () => {
    // Karuulm Slayer Dungeon (Wiki, 20 September 2026 revision): the boots are needed beyond the entrance
    // chamber. The Kourend Elite reward cannot help here, as this task is part of it.
    const { unlessDiary: _reward, ...boots } = BOOTS;
    expect(task('kou_elite_5')).toMatchObject({ regions: ['Mount Karuulm'], equipmentRequirements: [boots], merchants: ['Slayer Equipment'] });
    const hydraHunter = account({
      regions: ['Mount Karuulm'], merchants: ['Slayer Equipment'], skills: { Slayer: 10 }, levels: { Slayer: 95 },
    });
    expect(evaluateDiaryTaskEligibility(task('kou_elite_5'), hydraHunter).blockers)
      .toEqual([expect.objectContaining({ kind: 'equipment', slot: 'Boots', tier: 1 })]);
    expect(evaluateDiaryTaskEligibility(task('kou_elite_5'), { ...hydraHunter, equipment: { Boots: 1 } }))
      .toMatchObject({ machineEligible: true, manualChecks: [BOOTS.manualCheck] });
  });
});

describe('Diary tasks with Raiments of the Eye routes', () => {
  it.each([
    // Lumbridge & Draynor Diary rev 15399339: "57 Runecraft with 3 Raiments of the Eye pieces, (2 pieces with Abyssal
    // lantern lit with magic logs)". Varrock Diary rev 15404243: "52 Runecraft with 2+ Raiments of the Eye (1 piece
    // with Abyssal lantern lit with magic logs)". Abyssal lantern rev 15393758: lighting it with magic logs takes
    // 75 Firemaking, and that level cannot be boosted.
    ['lum_elite_5', 57, 2, 12, { regions: ['Lumbridge'], quests: ['Rune Mysteries'] }],
    ['var_elite_5', 52, 1, 16, { regions: ['Varrock'], quests: ['Rune Mysteries'] }],
  ] as const)('%s takes %i Runecraft with %i Raiments piece(s) and a lit abyssal lantern', (id, level, pieces, count, place) => {
    const lantern = (task(id).oneOf ?? []).filter(route => route.label?.includes('abyssal lantern'));
    expect(lantern).toHaveLength(count);
    for (const route of lantern) {
      expect(route.skills?.Runecraft).toBe(level);
      expect(route.skills?.Firemaking).toBe(75);
      expect(route.items).toContain('Abyssal lantern lit with magic logs');
      const slots = route.equipmentRequirements?.map(requirement => requirement.slot) ?? [];
      expect(slots.filter(slot => slot !== 'Shield')).toHaveLength(pieces);
      expect(slots).toContain('Shield');
    }
    const head: Record<string, number> = pieces === 2 ? { Head: 1, Body: 1 } : { Head: 1 };
    const crafter = account({
      skills: { Runecraft: 10, Firemaking: 10 }, levels: { Runecraft: level, Firemaking: 75 },
      regions: [...place.regions], quests: [...place.quests], equipment: head,
    });
    expect(evaluateDiaryTaskEligibility(task(id), crafter).machineEligible).toBe(false);
    expect(evaluateDiaryTaskEligibility(task(id), { ...crafter, equipment: { ...head, Shield: 1 } }).machineEligible).toBe(true);
    // One Firemaking level short of lighting the lantern with magic logs: the lantern routes are closed.
    expect(evaluateDiaryTaskEligibility(task(id), {
      ...crafter, levels: { Runecraft: level, Firemaking: 74 }, equipment: { ...head, Shield: 1 },
    }).machineEligible).toBe(false);
  });

  it('crafts 252 air runes at 77 Runecraft with one Raiments piece and a lit abyssal lantern', () => {
    // Falador Diary rev 15404232: "77 Runecraft with 2 Raiments of the Eye pieces or 1 Raiments of the Eye
    // piece and abyssal lantern (with willow, magic, or redwood logs)". The lantern is worn in the shield slot.
    const lantern = (task('fal_elite_1').oneOf ?? []).filter(route => route.label?.includes('abyssal lantern'));
    expect(lantern).toHaveLength(8);
    for (const route of lantern) {
      expect(route.skills).toEqual({ Runecraft: 77, Firemaking: 30 });
      expect(route.equipmentRequirements?.map(requirement => requirement.slot)).toContain('Shield');
    }
    const crafter = account({
      skills: { Runecraft: 10, Firemaking: 10 }, levels: { Runecraft: 77, Firemaking: 30 }, regions: ['Falador'], quests: ['Rune Mysteries'], equipment: { Head: 1 },
    });
    expect(evaluateDiaryTaskEligibility(task('fal_elite_1'), crafter).machineEligible).toBe(false);
    expect(evaluateDiaryTaskEligibility(task('fal_elite_1'), {
      ...crafter, levels: { Runecraft: 77, Firemaking: 29 }, equipment: { Head: 1, Shield: 1 },
    }).machineEligible).toBe(false);
    expect(evaluateDiaryTaskEligibility(task('fal_elite_1'), { ...crafter, equipment: { Head: 1, Shield: 1 } }).machineEligible)
      .toBe(true);
  });
});

describe('Diary tasks an ironman does the ironman way', () => {
  it('needs 69 Hunter for the spottier cape, as an ironman catches the dashing kebbits', () => {
    // "Catching dashing kebbits at the Piscatoris falconry area requires 69 Hunter" (Spottier cape rev 15183240).
    expect(task('var_hard_1')).toMatchObject({
      skills: { Hunter: 69 }, items: ['800 coins'], regions: ['Varrock', 'Piscatoris Fishing Colony'],
      equipmentRequirements: [
        expect.objectContaining({ slot: 'Cape', tier: 1, reason: 'Spottier cape' }),
        expect.objectContaining({ slot: 'Weapon', tier: 1, reason: "Falconer's glove for falconry" }),
      ],
    });
    expect(task('var_hard_1').oneOf).toBeUndefined();
  });

  it.each(['fal_med_4', 'mor_easy_8'])('checks the gryphon route for the %s scarecrow’s watermelon', id => {
    // Gryphons need 51 Slayer, live on the Great Conch, and need Troubled Tortugans and 45 Sailing to
    // reach (Gryphon rev 15352305); they drop watermelons.
    expect(task(id).oneOf).toEqual([
      { label: 'Grow watermelons', skills: { Farming: 47 }, farming: ['Allotment'] },
      {
        label: 'Obtain a watermelon from gryphons',
        skills: { Sailing: 45, Slayer: 51 }, quests: ['Troubled Tortugans'], regions: ['The Great Conch'],
      },
    ]);
    // The scarecrow goes in the flower patch, a Farming Patches unlock, on either route.
    const farmer = account({
      skills: { Farming: 10 }, levels: { Farming: 23 }, farming: ['Flower'],
      regions: [...(task(id).regions ?? [])], quests: [...(task(id).quests ?? [])],
    });
    expect(evaluateDiaryTaskEligibility(task(id), farmer).machineEligible).toBe(false);
    expect(evaluateDiaryTaskEligibility(task(id), {
      ...farmer,
      skills: { Farming: 10, Sailing: 10, Slayer: 10 },
      levels: { Farming: 23, Sailing: 45, Slayer: 51 },
      quests: [...farmer.quests, 'Pandemonium', 'Troubled Tortugans'],
      regions: [...farmer.regions, 'The Great Conch'],
    }).eligible).toBe(true);
  });

  it('keeps the Ultimate Ironman route for Bert’s sand as a confirmation', () => {
    expect(task('ard_med_6').oneOf).toEqual([
      { label: 'Ultimate Ironman exemption', manualRequirements: [expect.stringContaining('Ultimate Ironman')] },
      { quests: ['The Hand in the Sand'] },
    ]);
  });
});

describe('Diary tasks done inside a guild', () => {
  // The owner's call D2: a guild is a rolled unlock, so a task inside one names it.
  it.each([
    ['ard_hard_1', "Legends' Guild"],
    ['ard_hard_2', "Wizards' Guild"],
    ['fal_med_10', 'Crafting Guild'],
    ['fal_hard_6', 'Mining Guild'],
    ['fal_hard_7', "Heroes' Guild"],
    ['fal_hard_8', "Rogues' Den"],
    ['fal_hard_10', "Warriors' Guild"],
    ['kan_med_3', 'Ranging Guild'],
    ['kou_med_5', 'Farming Guild'],
    ['kou_elite_8', 'Farming Guild'],
    ['kou_hard_1', 'Woodcutting Guild'],
    ['var_med_2', "Champions' Guild"],
    ['var_elite_3', "Cooks' Guild"],
  ])('tags %s with %s', (id, guild) => {
    expect(task(id).guilds).toEqual([guild]);
  });

  it('let the redwoods be chopped in the Woodcutting Guild or grown in the Farming Guild', () => {
    // The owner's call (2 October 2026), as the game allows: a redwood sapling goes in the
    // Farming Guild's redwood patch at 90 Farming (wiki "Farming Guild" rev 15274002).
    expect(task('kou_elite_2').guilds).toBeUndefined();
    expect(task('kou_elite_2').oneOf).toEqual([
      { label: 'Woodcutting Guild redwoods', regions: ['Woodcutting Guild'], guilds: ['Woodcutting Guild'] },
      { label: 'Grow a redwood in the Farming Guild', skills: { Farming: 90 }, regions: ['Farming Guild'], guilds: ['Farming Guild'], farming: ['Redwood'] },
    ]);
  });

  it('tag the guild for every route of a task done inside it', () => {
    for (const id of ['fal_med_10', 'fal_hard_10', 'var_elite_3']) {
      expect(task(id).guilds, id).toHaveLength(1);
      expect((task(id).oneOf ?? []).flatMap(option => option.guilds ?? []), id).toEqual([]);
    }
  });
});

describe('Diary unlock names', () => {
  it('use only names their unlock tables can roll', () => {
    const tables: Record<string, readonly string[]> = {
      guilds: GUILDS_LIST, farming: FARMING_PATCH_LIST, housing: ROLLABLE_POH_ITEMS, slayerUnlocks: SLAYER_UNLOCKS_LIST,
    };
    const used: string[] = [];
    for (const row of ALL_DIARY_TASKS) {
      for (const requirement of [row, ...(row.oneOf ?? [])] as Record<string, unknown>[]) {
        for (const [field, table] of Object.entries(tables)) {
          for (const name of (requirement[field] as string[] | undefined) ?? []) {
            used.push(field);
            expect(table, `${row.id} ${field}`).toContain(name);
          }
        }
      }
    }
    expect(new Set(used)).toEqual(new Set(['guilds', 'farming', 'housing', 'slayerUnlocks']));
  });
});

describe('Diary tasks that use a farming patch', () => {
  // The owner's call D3: a farming patch is a rolled unlock, by its kind on the Farming Patches table.
  it.each([
    ['ard_med_3', 'Allotment'], ['mor_hard_3', 'Allotment'],
    ['ard_hard_7', 'Fruit Tree'], ['kar_med_13', 'Fruit Tree'], ['kar_elite_2', 'Fruit Tree'], ['west_hard_8', 'Fruit Tree'],
    ['ard_hard_8', 'Bush'],
    ['ard_elite_6', 'Herb'], ['kan_elite_2', 'Herb'], ['mor_elite_3', 'Herb'],
    ['fal_med_4', 'Flower'], ['kan_med_8', 'Flower'], ['mor_easy_8', 'Flower'],
    ['fal_elite_3', 'Wood Tree'], ['var_hard_8', 'Wood Tree'], ['west_elite_3', 'Wood Tree'],
    // Willow branch rev 15366185: cut with secateurs from a willow grown in a tree patch, and nowhere else.
    ['fal_med_13', 'Wood Tree'],
    ['kan_easy_5', 'Hops'],
    ['karamja_elite_5', 'Calquat'],
    ['kou_elite_8', 'Celastrus'],
    ['lum_hard_8', 'Belladonna'],
    ['mor_hard_7', 'Mushroom'],
  ])('tags %s with the %s patch', (id, patch) => {
    expect(task(id).farming).toEqual([patch]);
  });

  it.each(['fal_med_4', 'mor_easy_8'])('grows the %s scarecrow’s watermelon in an allotment, unless a gryphon drops one', id => {
    // The scarecrow goes in the flower patch on either route.
    expect(task(id).oneOf).toEqual([
      { label: 'Grow watermelons', skills: { Farming: 47 }, farming: ['Allotment'] },
      expect.objectContaining({ label: 'Obtain a watermelon from gryphons' }),
    ]);
    expect(task(id).oneOf?.[1].farming).toBeUndefined();
  });
});

describe('Diary tasks that use a house room or a Slayer reward', () => {
  // The owner's call D6: house rooms and Slayer rewards are rolled unlocks too.
  it('needs the Menagerie for the pet rock, and a portal chamber or nexus for the Kharyrll portal', () => {
    expect(task('frem_med_7').housing).toEqual(['Menagerie']);
    expect(task('mor_hard_1').oneOf).toEqual([{ housing: ['Portal Chamber'] }, { housing: ['Portal Nexus'] }]);
  });

  it('needs the mounted talisman or pendant only on the routes that use your house’s', () => {
    expect(task('kou_hard_7').oneOf).toEqual([
      { label: 'Held Xeric talisman', items: ["Charged Xeric's talisman"] },
      { label: 'Mounted Xeric talisman', items: ["Mounted Xeric's talisman in your house"], housing: ["Mounted Xeric's Talisman"] },
    ]);
    expect(task('var_med_7').oneOf).toEqual([
      { label: 'Existing Digsite pendant', items: ['Digsite pendant'] },
      { label: 'Mounted Digsite pendant', items: ['Mounted Digsite pendant in your house'], housing: ['Mounted Digsite Pendant'] },
      expect.objectContaining({ label: 'Craft a Digsite pendant' }),
    ]);
    expect(task('var_med_7').oneOf?.[2].housing).toBeUndefined();
  });

  it('needs the Workshop for the tool store routes', () => {
    // Wiki Tool store 3 (level 35, brown aprons) and Tool store 4 (level 44, amulet moulds) are built in the Workshop.
    expect(ROLLABLE_POH_ITEMS).toContain('Workshop Tools');
    expect(task('lum_hard_11').oneOf?.find(route => route.label === 'House tool store'))
      .toEqual({ label: 'House tool store', skills: { Construction: 44 }, housing: ['Workshop Tools'] });
    expect(task('fal_med_10').oneOf?.find(route => route.label === 'Wear an apron (tool store)'))
      .toMatchObject({ skills: { Construction: 35 }, housing: ['Workshop Tools'] });
    const builder = account({ skills: { Construction: 10, Crafting: 10, Magic: 10 }, levels: { Construction: 99, Crafting: 99, Magic: 99 }, regions: ['Lumbridge'] });
    expect(evaluateDiaryTaskEligibility(task('lum_hard_11'), builder).machineEligible).toBe(false);
    expect(evaluateDiaryTaskEligibility(task('lum_hard_11'), { ...builder, housing: ['Workshop Tools'] }).machineEligible).toBe(true);
  });

  it('needs the Malevolent Masquerade reward to make the Slayer helmet', () => {
    expect(task('des_hard_6').slayerUnlocks).toEqual(['Malevolent Masquerade']);
  });

  it('needs an estate agent to move the house for every task that enters it from somewhere new', () => {
    for (const id of ['ard_hard_10', 'kou_easy_9', 'des_med_11']) {
      expect(task(id).merchants, id).toEqual(['Real Estate Agents']);
    }
  });
});
