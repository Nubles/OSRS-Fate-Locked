/**
 * Chunked mode counts content only when the exact chunk it is in is owned
 * (and reached). These pin the Journal, the Doable tab (which Fate's Mercy
 * reads), the diary and combat-achievement checks, the advisors and the
 * Strategy Guide to that rule, and Vanilla to its old answers.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import full from '../public/chunk-content.json';
import { chunkContentService } from '../services/ChunkContentService';
import { createFreshState } from '../context/GameContext';
import { QUEST_DATA } from '../data/questData';
import { ALL_DIARY_TASKS } from '../data/diaryTasks';
import { ALL_CA_TASKS } from '../data/caTasks';
import { SKILLS_LIST } from '../data/items';
import type { UnlockState } from '../types';
import { evaluateDiaryTaskEligibility, evaluateQuestEligibility } from './journalStatus';
import { chunkedQuestRows } from '../components/QuestDoabilityPanel';
import { doableCATasks } from '../components/JournalSummaryCard';
import { analyzeRequirement } from '../components/StrategyGuide';
import { STRATEGY_DATABASE } from '../data/requirements';
import { computeAreaRoutes } from './areaRoutes';
import { buildDiaryIndex, chunkedChunkOpen, createChunkedChecks } from './chunkedContentChecks';
import { ALL_CHUNK_KEYS, getChunkFrontier, chunkKey } from './chunkAdjacency';
import { classifyShop } from './shopClassification';
import { MERCHANT_SERVICES } from '../data/merchantServices';
import { PANDEMONIUM_ROUTE } from './pandemoniumRoute';
import { planForTarget } from './goalPlanner';
import { rankFrontierChunks } from './frontierAdvisor';
import { chunkedTrainingTiers } from './chunkedSkillPool';
import { calculateSupplyChain, isItemAvailable } from './supplyChain';
import { analyzeQuestPreparation, questItemsObtainableNow } from './questRoutes/analyzeQuest';
import { materializeQuestRouteSnapshot, materializeRuneProofAccount } from './questRoutes/goalPlannerRuneProof';
import { CHUNK_CONTENT_DATA_VERSION } from '../services/ChunkContentService';
import { setStartArea } from './freeAreas';
import { namedAreaChunks } from './reachability';

beforeAll(async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => structuredClone(full) })));
  await chunkContentService.init();
  setStartArea('none');
});

const fresh = (patch: Partial<UnlockState> = {}): UnlockState => ({ ...createFreshState().unlocks, chunks: [], ...patch } as UnlockState);
const maxed = (chunks: string[], patch: Partial<UnlockState> = {}): UnlockState => {
  const base = createFreshState().unlocks;
  return {
    ...base, chunks,
    skills: Object.fromEntries(SKILLS_LIST.map(skill => [skill, 10])),
    levels: Object.fromEntries(SKILLS_LIST.map(skill => [skill, 99])),
    equipment: Object.fromEntries(Object.keys(base.equipment ?? {}).map(slot => [slot, 10])),
    quests: [], ...patch,
  } as UnlockState;
};
// A seeded random walk out from the start chunk, as Chunked rolls grow a run.
const walk = (seed: number, n: number): string[] => {
  let s = seed;
  const next = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const chunks: string[] = [];
  while (chunks.length < n) {
    const frontier = getChunkFrontier(chunks, { quests: [] } as never).map(chunkKey).filter(key => !chunks.includes(key));
    if (!frontier.length) break;
    chunks.push(frontier[Math.floor(next() * frontier.length)]);
  }
  return chunks;
};
const journalReady = (unlocks: UnlockState, mode = 'chunked') => {
  const routes = computeAreaRoutes(chunkContentService.connectGraph(), unlocks, mode);
  return Object.values(QUEST_DATA)
    .filter(quest => evaluateQuestEligibility(quest, unlocks, mode, routes).eligible)
    .map(quest => quest.id).sort();
};
const doableNow = (unlocks: UnlockState) => chunkedQuestRows(unlocks, 'chunked')
  .filter(row => row.bucket === 'DOABLE').map(row => row.id).sort();

describe('Chunked quests count only in their own chunks', () => {
  it('checks the same lair and all three Arceuus stops after loading Bear Your Soul markers', () => {
    const quest = QUEST_DATA['Bear Your Soul'];
    const stops = ['25,59', '28,60', '26,59', '45,53'];
    for (const missing of stops) {
      const account = maxed(stops.filter(key => key !== missing));
      const result = evaluateQuestEligibility(quest, account, 'chunked');
      expect(result.blockers.some(b => b.kind === 'region' &&
        b.location?.chunks.some(({ cx, cy }) => `${cx},${cy}` === missing)), missing).toBe(true);
    }
    const result = evaluateQuestEligibility(quest, maxed(stops), 'chunked');
    expect(result.blockers.filter(b => b.kind === 'region' && b.location?.chunks.length)).toEqual([]);
    expect(result.manualChecks).toContain(quest.manualRequirements![0]);
  });

  it('accepts all eleven treasure sites without a visit to Jorral to start The Enchanted Key', () => {
    const digs = ['42,56', '40,50', '37,52', '38,53', '47,53', '46,51', '47,49', '49,49', '51,50', '51,52', '49,54'];
    const checks = createChunkedChecks(chunkContentService);
    const markers = checks.questChunks('The Enchanted Key')!;
    expect(markers.length).toBeGreaterThan(0);
    expect(markers.every(marker => digs.includes(marker.key))).toBe(true);
    expect(checks.quest(QUEST_DATA['The Enchanted Key'], maxed(digs, { quests: Object.keys(QUEST_DATA) }))?.blockers).toEqual([]);
  });
  it('a fresh run has only Learning the Ropes ready, in the Journal and the Doable tab alike', () => {
    const unlocks = fresh();
    expect(journalReady(unlocks)).toEqual(['Learning the Ropes']);
    expect(doableNow(unlocks)).toEqual(['Learning the Ropes']);
  });

  it.each([
    ['The Ides of Milk', ['Lumbridge (49, 51)']],
    ['Vampyre Slayer', ['Draynor Village (48, 51)', 'Varrock (50, 53)']],
    ['X Marks the Spot', ['Port Sarim (47, 50)']],
    ['Sheep Shearer', ['Lumbridge (49, 51)']],
    ['Imp Catcher', ["Wizards' Tower (48, 49)"]],
  ])('%s is not "Can do now" on a fresh run and names the chunks it needs', (id, chunks) => {
    const unlocks = fresh();
    const journal = evaluateQuestEligibility(QUEST_DATA[id], unlocks, 'chunked');
    expect(journal.eligible).toBe(false);
    const labels = journal.blockers.filter(blocker => blocker.kind === 'region').map(blocker => blocker.label);
    for (const chunk of chunks) expect(labels).toContain(chunk);
    const row = chunkedQuestRows(unlocks, 'chunked').find(r => r.id === id)!;
    expect(row.bucket).not.toBe('DOABLE');
    for (const chunk of chunks) expect(row.lockedAreas).toContain(chunk);
  });

  it("names a quest item with no source in the run's chunks (Cook's Assistant's milk)", () => {
    const unlocks = fresh();
    const journal = evaluateQuestEligibility(QUEST_DATA["Cook's Assistant"], unlocks, 'chunked');
    expect(journal.eligible).toBe(false);
    expect(journal.blockers.map(blocker => blocker.label)).toContain('Bucket of milk (no source in your chunks yet)');
    const row = chunkedQuestRows(unlocks, 'chunked').find(r => r.id === "Cook's Assistant")!;
    expect(row.bucket).not.toBe('DOABLE');
  });

  it("counts an unlocked boss's drops as an item source (Doric's Quest iron ore from Duke Sucellus)", () => {
    // One checker, so the second answer must not come from the first one's cached verdict.
    const checks = createChunkedChecks(chunkContentService);
    const doric = QUEST_DATA["Doric's Quest"];
    // Ghorrock Prison, where the Duke is fought, opens with these two quests; the boss unlock is the only difference.
    const quests = ['Secrets of the North', 'Desert Treasure II'];
    expect(checks.questItems(doric, fresh({ chunks: ['44,61'], quests })).map(blocker => blocker.label))
      .toEqual(['Iron ore (no source in your chunks yet)']);
    expect(checks.questItems(doric, fresh({ chunks: ['44,61'], quests, bosses: ['Duke Sucellus'] }))).toEqual([]);
    // Without the quests the lair stays shut, so the unlocked boss alone gives no source.
    expect(checks.questItems(doric, fresh({ chunks: ['44,61'], bosses: ['Duke Sucellus'] })).map(blocker => blocker.label))
      .toEqual(['Iron ore (no source in your chunks yet)']);
  });

  // A player's report (8 November 2026): Lumbridge and the swamp chunk south
  // of it, and the tracker found Cook's Assistant's milk at Zanaris's dairy
  // cow, whose way in (the shed in that chunk) needs Lost City and a Dramen staff.
  it("does not count Zanaris's dairy cow for Cook's Assistant before Lost City", () => {
    const unlocks = fresh({ chunks: ['50,49'] });
    const journal = evaluateQuestEligibility(QUEST_DATA["Cook's Assistant"], unlocks, 'chunked');
    expect(journal.eligible).toBe(false);
    expect(journal.blockers.map(blocker => blocker.label)).toContain('Bucket of milk (no source in your chunks yet)');
    const row = chunkedQuestRows(unlocks, 'chunked').find(r => r.id === "Cook's Assistant")!;
    expect(row.bucket).not.toBe('DOABLE');
  });

  it("still finds Groats' Farm's open-air cows, which share a chunk with Brutus' arena", () => {
    const snapshot = materializeQuestRouteSnapshot(
      "Cook's Assistant", materializeRuneProofAccount(fresh({ chunks: ['50,51'] }), 'chunked'),
      chunkContentService, CHUNK_CONTENT_DATA_VERSION,
    );
    expect(questItemsObtainableNow("Cook's Assistant", snapshot).missing).not.toContain('Bucket of milk');
  });

  it.each([
    ["Cook's Assistant", 'Dairy cow', '50,49', 'Lost City'],
    ["Cook's Assistant", 'Hopper', '50,49', 'Lost City'],
    ["Cook's Assistant", 'Wheat', '50,49', 'Lost City'],
    ["Doric's Quest", 'Iron rocks', '47,52', '60 Mining'],
    ["Doric's Quest", 'Copper rocks', '43,58', 'Started The Giant Dwarf'],
  ])('%s: a %s inside an interior entered from %s needs its way in (%s)', (questId, name, chunk, needs) => {
    const snapshot = materializeQuestRouteSnapshot(
      questId, materializeRuneProofAccount(fresh(), 'chunked'), chunkContentService, CHUNK_CONTENT_DATA_VERSION,
    );
    const copies = snapshot.stationRequirements.filter(station => station.name === name && station.chunk === chunk);
    expect(copies.length).toBeGreaterThan(0);
    expect(copies.some(copy => copy.rawRequirements.some(requirement => requirement.raw === needs))).toBe(true);
  });

  it('the Journal and the Doable tab agree on grown runs', () => {
    for (let i = 1; i <= 6; i++) {
      const unlocks = maxed(walk(i * 7919, 30));
      expect(journalReady(unlocks)).toEqual(doableNow(unlocks));
    }
  });

  it("opens Pandemonium's sea route from Port Sarim without naming the open sea", () => {
    const unlocks = fresh({ chunks: ['49,50', '48,50', '47,50'] });
    for (const key of PANDEMONIUM_ROUTE) {
      const [cx, cy] = key.split(',').map(Number);
      expect(chunkedChunkOpen({ cx, cy }, unlocks)).toBe(true);
    }
    const row = chunkedQuestRows(unlocks, 'chunked').find(r => r.id === 'Pandemonium')!;
    const journal = evaluateQuestEligibility(QUEST_DATA.Pandemonium, unlocks, 'chunked');
    const named = [...row.lockedAreas, ...journal.blockers.map(blocker => blocker.label)];
    for (const key of PANDEMONIUM_ROUTE) expect(named.join('|')).not.toContain(`(${key.replace(',', ', ')})`);
    // Done, the route closes again.
    const done = fresh({ chunks: ['49,50', '48,50', '47,50'], quests: ['Pandemonium'] });
    const sea = [...PANDEMONIUM_ROUTE].find(key => !['47,50', '47,49'].includes(key))!;
    const [cx, cy] = sea.split(',').map(Number);
    expect(chunkedChunkOpen({ cx, cy }, done)).toBe(false);
  });

  it('leaves Vanilla on its named areas', () => {
    const unlocks = fresh({ regions: ['Misthalin'] });
    const before = evaluateQuestEligibility(QUEST_DATA['The Ides of Milk'], unlocks, 'vanilla');
    expect(before.blockers.some(blocker => blocker.kind === 'region' && /\(\d+, \d+\)/.test(blocker.label))).toBe(false);
  });
});

describe('Chunked diary tasks use the Chunk Picker task refs', () => {
  it('maps a tier\'s task refs by their place in the tier', () => {
    const doc = chunkContentService.rawDocument()!;
    const index = buildDiaryIndex(doc.chunks, doc.interiors as never);
    expect(index.get('lum_easy_2')?.chunkOptions).toContainEqual({ cx: 49, cy: 49 });
    expect(index.get('var_easy_1')?.chunkOptions).toContainEqual({ cx: 50, cy: 53 });
    expect(index.size).toBeGreaterThan(200);
  });

  it.each(['lum_easy_2', 'lum_easy_4', 'lum_easy_12', 'lum_elite_5'])('%s is not doable from the start chunk alone', id => {
    const task = ALL_DIARY_TASKS.find(t => t.id === id)!;
    const unlocks = maxed([]);
    const result = evaluateDiaryTaskEligibility(task, unlocks, 'chunked');
    expect(result.eligible).toBe(false);
    expect(result.blockers.some(blocker => blocker.kind === 'region' || blocker.kind === 'alternative')).toBe(true);
  });

  it('a task becomes doable once its own chunk is owned', () => {
    const task = ALL_DIARY_TASKS.find(t => t.id === 'lum_easy_2')!;
    const result = evaluateDiaryTaskEligibility(task, maxed(['49,49', '49,50']), 'chunked');
    expect(result.blockers.filter(blocker => blocker.kind === 'region')).toEqual([]);
  });
});

describe("Chunked diary tasks with no chunk code use the export's own chunks (content audit fix 4)", () => {
  const doc = () => chunkContentService.rawDocument()!;
  const fallbackCount = (index: Map<string, unknown>) => ALL_DIARY_TASKS.filter(task => !index.has(task.id) && [
    ...(task.regions ?? []), ...(task.anyOfRegions ?? []), ...(task.oneOf ?? []).flatMap(o => o.regions ?? []),
  ].length > 0).length;

  it('leaves 29 of 492 tasks on their areas, down from 106', () => {
    expect(ALL_DIARY_TASKS).toHaveLength(492);
    expect(fallbackCount(buildDiaryIndex(doc().chunks, doc().interiors as never))).toBe(106);
    // 22 November 2026: des_med_9 moved to the Bandit Camp, which holds the export's chunk for it (49,45).
    expect(fallbackCount(buildDiaryIndex(doc().chunks, doc().interiors as never, doc().diaryChunks))).toBe(29);
  });

  it('"Kill a Sandcrab" needs a sand crab chunk, not any chunk of Hosidius', () => {
    const task = ALL_DIARY_TASKS.find(t => t.id === 'kou_easy_2')!;
    const crabs = buildDiaryIndex(doc().chunks, doc().interiors as never, doc().diaryChunks).get(task.id)!.chunkOptions
      .map(({ cx, cy }) => `${cx},${cy}`);
    expect(crabs).toContain('26,54');
    const elsewhere = namedAreaChunks('Hosidius').map(({ cx, cy }) => `${cx},${cy}`).filter(key => !crabs.includes(key));
    expect(elsewhere.length).toBeGreaterThan(5);
    expect(evaluateDiaryTaskEligibility(task, maxed(elsewhere), 'chunked').eligible).toBe(false);
    expect(evaluateDiaryTaskEligibility(task, maxed(['26,54']), 'chunked').eligible).toBe(true);
  });

  it("places the Emblem Trader in Edgeville, where the stale chunk code didn't", () => {
    const place = buildDiaryIndex(doc().chunks, doc().interiors as never, doc().diaryChunks).get('wilderness_med_9');
    expect(place?.chunkOptions).toContainEqual({ cx: 48, cy: 54 });
  });
});

describe('Chunked diary tasks with several ways check each way where it is (content audit fix 5)', () => {
  const task = (id: string) => ALL_DIARY_TASKS.find(t => t.id === id)!;

  it('keeps the north gate separate from the two mapped swamp entrances', () => {
    const enter = task('mor_easy_6');
    const at = (chunk: string, quests = ['Priest in Peril', 'The Restless Ghost']) =>
      evaluateDiaryTaskEligibility(enter, maxed([chunk], { quests }), 'chunked');
    expect(at('53,54').confirmable).toBe(true);
    expect(at('53,54', ['Priest in Peril']).machineEligible).toBe(false);
    expect(at('54,54').machineEligible).toBe(false);
    for (const chunk of ['53,52', '53,53']) expect(at(chunk, ['Priest in Peril']).eligible).toBe(true);
  });

  it('uses the actual Piscatoris hunting chunk and a single snare source', () => {
    const bird = task('west_easy_1');
    const catchAt = (chunk: string) => evaluateDiaryTaskEligibility(bird, maxed([chunk], {
      merchants: ['Hunter Shops'],
    }), 'chunked');
    expect(catchAt('36,56').eligible).toBe(true);
    expect(catchAt('36,57').eligible).toBe(false);
  });

  it('"Chop some Redwood logs" keeps its Farming Guild way', () => {
    const redwood = task('kou_elite_2');
    expect(evaluateDiaryTaskEligibility(redwood, maxed(['19,58'], { guilds: ['Farming Guild'], farming: ['Redwood'] }), 'chunked').eligible).toBe(true);
    expect(evaluateDiaryTaskEligibility(redwood, maxed(['24,54'], { guilds: ['Woodcutting Guild'] }), 'chunked').eligible).toBe(true);
    // The Woodcutting Guild way still needs the redwoods' own chunk, not any of the guild's.
    expect(evaluateDiaryTaskEligibility(redwood, maxed(['25,54'], { guilds: ['Woodcutting Guild'] }), 'chunked').eligible).toBe(false);
  });

  it('the Dorgesh-Kaan train needs Keldagrim\'s chunk and still a way in', () => {
    const train = task('lum_hard_6');
    const checks = createChunkedChecks(chunkContentService);
    // The part both ways share is Keldagrim's own chunk...
    expect(checks.diaryTask(train.id, train)?.locations?.flatMap(place => place.chunkOptions)).toEqual([{ cx: 43, cy: 58 }]);
    // ...and neither way is swapped for it: each keeps its own areas.
    for (const way of train.oneOf!) expect(checks.diaryTask(train.id, way)).toBeNull();
    expect(evaluateDiaryTaskEligibility(train, maxed(['50,49'], { quests: ['Another Slice of H.A.M.'] }), 'chunked').eligible).toBe(false);
    expect(evaluateDiaryTaskEligibility(train, maxed(['43,58'], { quests: ['Another Slice of H.A.M.'] }), 'chunked').eligible).toBe(true);
  });

  it('gives a way the chunks beside its own areas', () => {
    // Edgeville dungeon's pipe: Edgeville's way at 48,54 only; Varrock's way at 50,54 (and 48,54, beside Varrock).
    const pipe = task('var_hard_10');
    const checks = createChunkedChecks(chunkContentService);
    const chunksOf = (way: number) => checks.diaryTask(pipe.id, pipe.oneOf![way])?.locations?.flatMap(place => place.chunkOptions);
    expect(pipe.oneOf!.map(way => way.regions)).toEqual([['Edgeville'], ['Varrock']]);
    expect(chunksOf(0)).toEqual([{ cx: 48, cy: 54 }]);
    expect(chunksOf(1)).toContainEqual({ cx: 50, cy: 54 });
  });
});

describe('Chunked diary tasks that need several places need a chunk of each (diary-b.d2[0])', () => {
  const task = (id: string) => ALL_DIARY_TASKS.find(t => t.id === id)!;
  const ready = (id: string, chunks: string[], patch: Partial<UnlockState> = {}) => (
    evaluateDiaryTaskEligibility(task(id), maxed(chunks, patch), 'chunked')
  );
  const blockerText = (id: string, chunks: string[]) => JSON.stringify(ready(id, chunks).blockers);

  it("teleporting to all five Kourend cities needs a chunk in each of them", () => {
    const memoirs: Partial<UnlockState> = {
      mobility: ["Kharedst's Memoirs"],
      quests: ['The Depths of Despair', 'The Queen of Thieves', 'Tale of the Righteous', 'The Forsaken Tower', 'The Ascent of Arceuus'],
    };
    const checks = createChunkedChecks(chunkContentService);
    const t = task('kou_med_3');
    expect(checks.diaryTask(t.id, t)?.locations).toHaveLength(5);
    expect(ready('kou_med_3', ['26,56'], memoirs).eligible).toBe(false);
    expect(ready('kou_med_3', ['23,55', '24,58', '26,56', '26,58'], memoirs).eligible).toBe(false);
    expect(ready('kou_med_3', ['23,55', '24,58', '26,56', '26,58', '28,58'], memoirs).eligible).toBe(true);
  });

  it('the Trollheim shortcut needs both ends', () => {
    const quests: Partial<UnlockState> = { quests: ['Death Plateau', 'Troll Stronghold'] };
    expect(ready('wild_hard_8', ['45,57'], quests).machineEligible).toBe(false);
    expect(ready('wild_hard_8', ['46,57'], quests).machineEligible).toBe(false);
    expect(ready('wild_hard_8', ['45,57', '46,57'], quests).machineEligible).toBe(true);
  });

  it("the boat to Land's End needs Land's End and one of its ports", () => {
    expect(ready('kou_easy_6', ['47,50']).eligible).toBe(false);
    expect(ready('kou_easy_6', ['23,53']).eligible).toBe(false);
    expect(ready('kou_easy_6', ['23,53', '47,50']).eligible).toBe(true);
  });

  it("keeps a port the task's chunks miss as a way to go (Veos from Port Piscarilius)", () => {
    // The task's only port chunk is Port Sarim's; the boat also leaves from Piscarilius.
    expect(ready('kou_easy_6', ['28,58']).eligible).toBe(false);
    expect(ready('kou_easy_6', ['23,53', '28,58']).eligible).toBe(true);
    expect(ready('kou_easy_6', ['23,53', '27,57']).eligible).toBe(true);
  });

  it('keeps an area with no chunk of the task as an area to own', () => {
    // var_hard_1's only chunk is the Fancy Dress Seller's; the dashing kebbits are in Piscatoris.
    expect(ready('var_hard_1', ['51,53']).machineEligible).toBe(false);
    expect(blockerText('var_hard_1', ['51,53'])).toContain('Piscatoris Fishing Colony');
    // lum_hard_4's only chunk is Lumbridge's canoe station; the canoe still has to reach Edgeville.
    expect(blockerText('lum_hard_4', ['50,50'])).toContain('Edgeville');
  });
});

describe('Chunked quests buy only from shops in the run\'s chunks (dead-ends item 9)', () => {
  it("Prince Ali Rescue's Clothes Shops counts once a clothes shop is in the run's chunks", () => {
    // Clothes shops, and Tenzing, who sells climbing boots as one.
    const clothes = [
      ...chunkContentService.entitiesOfKind('shop').filter(hit => classifyShop(hit.name) === 'Clothes Shops'),
      ...chunkContentService.entitiesOfKind('npc').filter(hit => MERCHANT_SERVICES[hit.name]?.category === 'Clothes Shops'),
    ].flatMap(hit => hit.locations.map(({ cx, cy }) => `${cx},${cy}`));
    expect(clothes).toContain('50,53');
    const elsewhere = ALL_CHUNK_KEYS.filter(key => !clothes.includes(key));
    const merchants = ['Clothes Shops', 'Bars & Inns'];
    const quest = QUEST_DATA['Prince Ali Rescue'];
    const without = maxed(elsewhere, { merchants });
    const blocked = evaluateQuestEligibility(quest, without, 'chunked');
    expect(blocked.eligible).toBe(false);
    expect(blocked.blockers.map(blocker => blocker.label)).toEqual(['Clothes Shops (no shop in your chunks yet)']);
    expect(chunkedQuestRows(without, 'chunked').find(row => row.id === quest.id)!.bucket).not.toBe('DOABLE');
    // Thessalia's in Varrock.
    const withShop = maxed([...elsewhere, '50,53'], { merchants });
    expect(evaluateQuestEligibility(quest, withShop, 'chunked').blockers).toEqual([]);
    expect(chunkedQuestRows(withShop, 'chunked').find(row => row.id === quest.id)!.bucket).toBe('DOABLE');
    // Vanilla keeps the merchant unlock alone.
    expect(evaluateQuestEligibility(quest, { ...without, regions: ['Kharidian Desert', 'Misthalin', 'Al Kharid', 'Draynor Village'] }, 'vanilla')
      .blockers.some(blocker => blocker.label.includes('no shop'))).toBe(false);
  });
});

describe('Chunked combat achievements follow boss reachability', () => {
  it("counts no Obor task until Obor's chunk is reached", () => {
    const tasks = ALL_CA_TASKS.filter(task => task.monster === 'Obor');
    const unlocks = fresh({ bosses: ['Obor'] });
    expect(doableCATasks(tasks, unlocks, 'chunked')).toEqual([]);
    // Vanilla asks for Obor's area, Edgeville, instead of the chunk.
    expect(doableCATasks(tasks, unlocks, 'vanilla')).toEqual([]);
    expect(doableCATasks(tasks, { ...unlocks, regions: ['Edgeville'] }, 'vanilla').length).toBe(tasks.length);
  });

  it('counts the Mimic task once an Omni-Key unlocks the Mimic (content audit fix 2)', () => {
    const tasks = ALL_CA_TASKS.filter(task => task.id === 'ca_176');
    expect(doableCATasks(tasks, fresh(), 'chunked')).toEqual([]);
    expect(doableCATasks(tasks, fresh({ bosses: ['Mimic'] }), 'chunked').map(task => task.id)).toEqual(['ca_176']);
  });

  it('counts no Barrows task before Priest in Peril (content audit fix 1)', () => {
    const tasks = ALL_CA_TASKS.filter(task => task.monster === 'Barrows Brothers' || task.monster === 'Barrows');
    expect(tasks.length).toBeGreaterThan(0);
    const owned = fresh({ bosses: ['Barrows Brothers'], chunks: ['55,51'] });
    expect(doableCATasks(tasks, owned, 'chunked')).toEqual([]);
    const done = fresh({ bosses: ['Barrows Brothers'], chunks: ['55,51'], quests: ['Priest in Peril'] });
    expect(doableCATasks(tasks, done, 'chunked').length).toBe(tasks.length);
  });
});

describe('Chunked advisors and guides', () => {
  it('credits a chunk that makes a skill trainable', () => {
    // Needs the chunk content (utils/chunkedContentChecks.ts).
    // chunkedTrainingTiers is what Skills Keys roll on: a skill whose first
    // method only this chunk holds becomes trainable once it is owned.
    const ranked = rankFrontierChunks(fresh(), 'chunked');
    const before = chunkedTrainingTiers([]);
    const opener = ranked.find(r => r.newSkills.length > 0);
    expect(opener).toBeDefined();
    const after = chunkedTrainingTiers([opener!.key]);
    for (const skill of opener!.newSkills) {
      expect((before.get(skill) ?? 99) > 1).toBe(true);
      expect(after.get(skill)).toBeLessThanOrEqual(1);
    }
    expect(opener!.sortScore).toBeGreaterThanOrEqual(opener!.newSkills.length * 3);
    // A skill already trainable from the start chunk is never "new".
    for (const r of ranked) for (const skill of r.newSkills) expect((before.get(skill) ?? 99) > 1).toBe(true);
  });

  it('the Goal Planner says to roll chunks, not to pick one', () => {
    const plan = planForTarget('region', 'Falador', maxed([]), 'chunked')!;
    expect(plan.regionSteps[0].detail).toBe('Roll chunks toward this area');
    const quest = planForTarget('quest', "Cook's Assistant", maxed([]), 'chunked')!;
    const steps = [...quest.regionSteps, ...quest.manualSteps];
    expect(steps.map(step => step.detail).join('|')).not.toMatch(/Unlock any chunk/);
  });

  it("the Strategy Guide does not count one desert chunk as Nardah's", () => {
    const req = STRATEGY_DATABASE['Nardah Bank'];
    const alKharid = maxed(['51,49', '51,50'], { merchants: ['Nardah Bank'] });
    const chunked = analyzeRequirement(req, alKharid, 'chunked');
    expect(chunked.isFullyPlayable).toBe(false);
    expect(chunked.missingChecks).toContain('Check it is in your chunks: Kharidian Desert');
    // Vanilla: owning the area is enough, as before.
    const vanilla = analyzeRequirement(req, { ...alKharid, regions: ['Kharidian Desert'] }, 'vanilla');
    expect(vanilla.missingChecks).not.toContain('Check it is in your chunks: Kharidian Desert');
  });

  it('the supply chain places a source by its own chunk', () => {
    // The Leviathan drops its lure in one chunk (48,49); the start chunk is
    // in Misthalin too, but that no longer counts.
    const state = (unlocks: UnlockState, gameModeId = 'chunked') => ({ ...createFreshState(), gameModeId, unlocks }) as never;
    const bosses = ['The Leviathan'];
    const quests = ['Desert Treasure II'];
    expect(isItemAvailable("Leviathan's Lure", state(maxed([], { bosses, quests })))).toBe(false);
    expect(calculateSupplyChain("Leviathan's Lure", state(maxed([], { bosses, quests })))!.sources[0].status.missing)
      .toContain('Not in your chunks: The Leviathan');
    expect(isItemAvailable("Leviathan's Lure", state(maxed(['49,50', '48,49'], { bosses, quests })))).toBe(true);
    expect(isItemAvailable("Leviathan's Lure", state(maxed([], { bosses, quests, regions: ['Misthalin'] }), 'vanilla'))).toBe(true);
  });
});

describe("RuneProof's current-only item check", () => {
  it('agrees with the full preparation analysis on what is missing now', () => {
    for (const id of ["Cook's Assistant", 'Sheep Shearer', 'Imp Catcher']) {
      for (const chunks of [[], ['49,51', '50,51', '48,51'], walk(31, 40)]) {
        const unlocks = maxed(chunks);
        const snapshot = {
          ...materializeQuestRouteSnapshot(id, materializeRuneProofAccount(unlocks, 'chunked'), chunkContentService, CHUNK_CONTENT_DATA_VERSION),
          ...materializeRuneProofAccount(unlocks, 'chunked'),
        };
        const now = questItemsObtainableNow(id, snapshot);
        const full = analyzeQuestPreparation(id, snapshot);
        expect(now.status === 'CANNOT_COMPLETE_YET').toBe(full.status === 'CANNOT_COMPLETE_YET');
      }
    }
  });
});

describe('Chunked diary tasks that name an NPC (deep audit diary-b d2[1])', () => {
  it('needs Captain Ginea\'s chunk and a gang-meeting chunk for kou_med_8', () => {
    // OSRS Wiki 'Intelligence Gathering': meetings are found by talking to Captain Ginea in the tent, and
    // intelligence is turned in to her. chunk-content places her at 23,56 (South Shayzien Encampment); the
    // export's diaryChunks for MD8 hold only the rotating meeting chunks.
    const task = ALL_DIARY_TASKS.find(t => t.id === 'kou_med_8')!;
    const meetings = (full as unknown as { diaryChunks: Record<string, string[]> }).diaryChunks['Kourend & Kebos|MD8'];
    expect(meetings).not.toContain(String(23 * 256 + 56));
    expect(meetings).toContain(String(26 * 256 + 55));
    const ready = (chunks: string[]) =>
      evaluateDiaryTaskEligibility(task, maxed(chunks, { minigames: ['Intelligence Gathering'] }), 'chunked').eligible;
    expect(ready(['26,55'])).toBe(false); // a Hosidius meeting chunk alone
    expect(ready(['23,53'])).toBe(false); // a Land's End meeting chunk alone
    expect(ready(['23,56'])).toBe(false); // Ginea, but no meeting chunk
    expect(ready(['23,56', '26,55'])).toBe(true);
    const placed = createChunkedChecks(chunkContentService).diaryTask(task.id, task)!;
    expect(placed.locations?.map(location => location.label)).toEqual(['Captain Ginea', 'Shayzien: one of 23 chunks']);
  });
});
