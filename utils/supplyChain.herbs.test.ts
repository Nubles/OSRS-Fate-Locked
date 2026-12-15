import { describe, expect, it } from 'vitest';
import { createFreshState } from '../context/GameContext';
import { RESOURCE_MAP } from '../data/resourceData';
import { HERB_PATCH_AREAS } from '../data/resourceFacilities';
import { HERB_PATCHES, type ResourceRun } from './resourceFacilities';
import { calculateSupplyChain } from './supplyChain';

const state = (chunks: string[] = [], mode = 'chunked'): ResourceRun => {
  const gs = createFreshState();
  gs.gameModeId = mode;
  gs.unlocks.chunks = chunks;
  gs.unlocks.regions = [];
  gs.unlocks.farming = ['Herb'];
  gs.unlocks.skills = { Farming: 10, Smithing: 10, Agility: 10, Slayer: 10 };
  gs.unlocks.levels = { Farming: 99, Smithing: 99, Agility: 99, Slayer: 99 };
  return gs;
};

const route = (item: string, name: string, gs: ResourceRun, owned: Record<string, number> = {}, qty = 1) =>
  calculateSupplyChain(item, gs, owned, qty)!.sources.find(({ source }) => source.name === name && !source.requirementsUnverified)!.status;

describe('Herb patches and the Sinister chest', () => {
  const crops = Object.entries(RESOURCE_MAP).flatMap(([item, sources]) =>
    sources.filter(s => s.variableHarvest && !s.requirementsUnverified).map(s => [item, Object.keys(s.inputs!).find(i => i.endsWith(' Seed'))!] as const));
  it('covers all 15 herb crops and all ten herb patches in the shipped map', () => {
    expect(crops).toHaveLength(15);
    expect(HERB_PATCHES.map(p => p.chunk).sort()).toEqual(Object.keys(HERB_PATCH_AREAS).sort());
  });
  it.each(crops)('%s needs a usable patch and its own %s; one planting has a variable harvest', (item, seed) => {
    const supplies = { [seed]: 1, Spade: 1, 'Seed Dibber': 1 };
    expect(route(item, 'Herb Patch', state(['50,50']), supplies).isAvailable).toBe(false);
    const farm = state(['47,51']);
    expect(route(item, 'Herb Patch', farm).missing).toContain('Ingredient: ' + seed);
    expect(route(item, 'Herb Patch', farm, supplies, 1).isAvailable).toBe(true);
    expect(route(item, 'Herb Patch', farm, supplies, 100)).toMatchObject({ isAvailable: false, harvestQuantityUncertain: true });
    expect(route(item, 'Herb Patch', farm, { ...supplies, [seed]: 34 }, 100).isAvailable).toBe(true);
    farm.unlocks.farming = [];
    expect(route(item, 'Herb Patch', farm, supplies).missing).toContain('Unlock: Herb');
  });
  it('separates cleaning a grimy herb from having it cleaned in Nardah', () => {
    const gs = state([], 'vanilla');
    const owned = { 'Grimy Irit Leaf': 1 };
    gs.unlocks.skills.Herblore = 5;
    gs.unlocks.levels.Herblore = 40;
    expect(route('Irit Leaf', 'Clean herb', gs, owned).missing).toContain('Quest: Druidic Ritual');
    gs.unlocks.quests = ['Druidic Ritual'];
    expect(route('Irit Leaf', 'Clean herb', gs, owned).isAvailable).toBe(true);
    gs.unlocks.levels.Herblore = 39;
    expect(route('Irit Leaf', 'Clean herb', gs, owned).isAvailable).toBe(false);
    gs.unlocks.quests = [];
    gs.unlocks.regions = ['Nardah'];
    expect(route('Irit Leaf', 'Zahur', gs, owned).missing).toContain('Merchant: Decanters');
    gs.unlocks.merchants = ['Decanters'];
    expect(route('Irit Leaf', 'Zahur', gs, owned).isAvailable).toBe(true);
  });
  it('requires Yanille in Vanilla and consumes one key per chest', () => {
    const gs = state([], 'vanilla');
    const owned = { Knife: 1, 'Sinister Key': 1 };
    const chest = (qty: number) => route('Grimy Ranarr Weed', 'Sinister Chest', gs, owned, qty);
    expect(chest(1).isAvailable).toBe(false);
    gs.unlocks.regions = ['Yanille'];
    expect(chest(3).isAvailable).toBe(true);
    expect(chest(4).isAvailable).toBe(false);
  });
  it('checks the gates on the owned patch and accepts another accessible patch', () => {
    const crop = (gs: ResourceRun) => route('Grimy Guam Leaf', 'Herb Patch', gs, { 'Guam Seed': 1, Spade: 1, 'Seed Dibber': 1 });
    const roof = state(['44,57']);
    expect(crop(roof).missing.join(' ')).toContain("My Arm's Big Adventure");
    roof.unlocks.quests = ["My Arm's Big Adventure"];
    expect(crop(roof).isAvailable).toBe(true);
    const guild = state(['19,58']); guild.unlocks.guilds = ['Farming Guild']; guild.unlocks.levels.Farming = 64;
    expect(crop(guild).missing.join(' ')).toContain('65');
    guild.unlocks.levels.Farming = 65;
    expect(crop(guild).isAvailable).toBe(true);
    const weiss = state(['44,61']); weiss.unlocks.quests = ['Making Friends with My Arm'];
    expect(crop(weiss).confirmations).toContain('Built the Fire of Nourishment at the Weiss herb patch');
    weiss.resourceConfirmations = new Set(crop(weiss).confirmations);
    expect(crop(weiss).isAvailable).toBe(true);
    const island = state(['59,44']); island.unlocks.quests = ['The Great Brain Robbery', 'Priest in Peril', 'Cabin Fever'];
    expect(crop(island).missing.join(' ')).toContain('Morytania Elite');
    island.unlocks.chunks!.push('47,51');
    expect(crop(island).isAvailable).toBe(true);
  });
  it.each([['Grimy Ranarr Weed', 3], ['Grimy Torstol', 1], ['Grimy Irit Leaf', 1], ['Grimy Avantoe', 1], ['Grimy Kwuarm', 1], ['Grimy Harralander', 2]] as const)('%s from the chest requires Agility 49 and one key per %s', (item, qty) => {
    const gs = state(['40,48']); gs.unlocks.levels.Agility = 48;
    const supplies = { Knife: 1, 'Sinister Key': 1 };
    expect(route(item, 'Sinister Chest', gs, supplies).missing).toContain('Agility 48/49');
    gs.unlocks.levels.Agility = 49;
    expect(route(item, 'Sinister Chest', gs, supplies, qty).isAvailable).toBe(true);
    expect(route(item, 'Sinister Chest', gs, supplies, qty + 1).missing).toContain('Ingredient: Sinister Key');
    expect(route(item, 'Sinister Chest', state(['50,50']), supplies).isAvailable).toBe(false);
  });
});
