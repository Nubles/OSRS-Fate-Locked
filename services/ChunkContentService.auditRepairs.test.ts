import { beforeAll, describe, expect, it, vi } from 'vitest';
import full from '../public/chunk-content.json';
import { ChunkContentService } from './ChunkContentService';
import { resolveQuest } from '../utils/contentIdentity';

const service = new ChunkContentService();
beforeAll(async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => full })));
  expect(await service.init()).toBe(true);
  vi.unstubAllGlobals();
});
const first = (name: string) => [...new Set(service.entityLocations(name, ['quest'])?.locations
  .filter(loc => loc.role === 'first').map(loc => `${loc.cx},${loc.cy}`))].sort();

describe('reviewed second-audit content repairs', () => {
  it('reconciles the source region stand-ins with game-map rooms and quest gates', () => {
    expect(full.interiors).not.toHaveProperty('11170');
    expect(full.interiors).not.toHaveProperty('12691');
    expect(full.interiors['12690'].content.i).toEqual(['Potato cactus']);
    expect(full.interiors['The Fractured Archive'].entrances).toEqual(['12593', '12850'].map(chunkId =>
      expect.objectContaining({ chunkId, requirements: ['While Guthix Sleeps Complete the quest'] })));
    expect(full.interiors['12937'].requirements.monster.Gryphon).toContain('Current Slayer assignment: Gryphon');
    expect(full.interiors['12426'].requirements).not.toHaveProperty('monster.Gryphon');
    expect(full.chunks['12598'].s).toContain('Leagues Reward Shop');
  });

  it('keeps Archive spawns and Prison course rewards on the verified interior routes', () => {
    expect(service.contentFor(43, 62)?.quests['The Graveyard']).toBe('step');
    expect(service.taskRequirements('Chest (The Graveyard)', 'object', 43, 62)).toContain('The Graveyard: reached the island with Volf or an ice-ready boat');
    for (const item of ['Mithril pickaxe', 'Jug of wine']) {
      const rows = service.itemSourceRecords(item).filter(r => r.sourceId === '16470');
      expect(rows.map(r => [r.cx, r.cy])).toEqual(expect.arrayContaining([[49, 49], [50, 50]]));
      for (const row of rows) expect(row.rawRequirements.map(r => r.raw)).toContain('While Guthix Sleeps Complete the quest');
    }
    for (const [chest, sourceId] of [['Chest (Ghostly sail fabric)', '10915'], ['Chest (Prison of Ræun)', '10660']]) {
      const requirements = service.entityRequirementOptions(chest, 'object', 43, 62, sourceId).flat().map(r => r.raw);
      expect(requirements).toEqual(expect.arrayContaining(['The Graveyard Complete the quest', '65 Agility', '65 Thieving', expect.stringContaining('lockpick')]));
      expect(requirements.some(r => r.includes('ring of visibility'))).toBe(sourceId === '10915');
    }
  });

  it('keeps quest-locked stock separate from ordinary wares at the same shop', () => {
    for (const [shop, item, requirement] of [
      ['Temple Supplies', 'Law talisman', 'Troll Stronghold Complete the quest'],
      ['Temple Supplies', 'Death talisman', "Mourning's End Part II Complete the quest"],
      ['Temple Supplies', 'Blood talisman', 'Sins of the Father Complete the quest'],
      ["Zaff's Superior Staffs!", 'Battlestaff', 'What Lies Below 9'],
      ["Raetul and Co's Cloth Store", 'Desert boots', 'Contact! Complete the quest'],
    ]) {
      const rows = service.itemSourceRecords(item).filter(row => row.hostName === shop);
      expect(rows.length, shop).toBeGreaterThan(0);
      for (const row of rows) expect(row.rawRequirements.map(req => req.raw)).toContain(requirement);
    }
    const robes = service.itemSourceRecords('Desert robe').filter(row => row.hostName === "Raetul and Co's Cloth Store");
    expect(robes.length).toBeGreaterThan(0);
    for (const row of robes) expect(row.rawRequirements.map(req => req.raw)).not.toContain('Contact! Complete the quest');
    const shop = "Justine's stuff for the Last Shopper Standing";
    const eligibility = "Win a game of Last Man Standing or complete Pete Kayer's final challenge";
    for (const item of ['Rune pouch note', 'Guthixian icon']) {
      expect(service.shopItemRequirements(shop, item, 49, 56)).toContain(eligibility);
    }
    expect(service.shopItemRequirements(shop, 'Rune pouch', 49, 56)).toEqual([]);
    expect(service.shopItemRequirements(shop, "Victor's cape (500)", 49, 56)).toEqual(['Win 500 competitive Last Man Standing games']);
  });

  it('retains diary and clue evidence from named interiors without duplicate diary refs', () => {
    expect(service.contentFor(46, 51)?.diaries.Falador.split(',').map(s => s.trim())).toContain('HD3');
    expect(service.contentFor(47, 52)?.diaries.Falador.split(',').map(s => s.trim())).toContain('EA9');
    expect(service.contentFor(20, 59)?.diaries['Kourend & Kebos'].split(',').map(s => s.trim())).toEqual(expect.arrayContaining(['HD9', 'EL5']));
    expect(service.contentFor(45, 55)?.clues.easy).toBeGreaterThan(0);
    for (const refs of Object.values(service.aggregate(service.allChunkCoords()).diaries)) {
      const list = refs.split(',').map(s => s.trim());
      expect(new Set(list).size).toBe(list.length);
    }
  });

  it('projects every Catacombs physical section to each reviewed entrance without duplicating counts', () => {
    for (const [cx, cy] of [[25, 57], [24, 59], [22, 57], [26, 60], [26, 55], [22, 56]]) {
      const sources = service.entityLocations('Ankou', ['monster'])!.locations
        .filter(loc => loc.cx === cx && loc.cy === cy && loc.locationName === 'Catacombs of Kourend');
      expect(sources.reduce((sum, loc) => sum + (loc.count ?? 0), 0)).toBe(10);
      expect(service.entityLocations('King Sand Crab', ['monster'])!.locations.some(loc => loc.cx === cx && loc.cy === cy)).toBe(true);
      const requirements = service.entityRequirementOptions('Ankou', 'monster', cx, cy, '6556').flat();
      expect(requirements.some(req => req.raw.includes('vine'))).toBe(!(cx === 25 && cy === 57));
    }
    const total = service.aggregate([{ cx: 25, cy: 57 }, { cx: 22, cy: 57 }]);
    expect(total.monsters.find(mon => mon.name === 'Ankou')?.count).toBe(10);
  });

  it('indexes reviewed permanent omissions and retains their entry conditions', () => {
    expect(service.itemSourceRecords('Potato cactus').some(record => record.kind === 'spawn' && record.sourceId === '12690')).toBe(true);
    expect(service.itemSourceChunks('Potato cactus')).toContainEqual(expect.objectContaining({ cx: 50, cy: 48, sourceId: '12690' }));
    for (const name of ['Ektheme', 'Imerominia', 'Istoria', 'Krato', 'Logios', 'Meleti', 'Pagida']) {
      expect(service.entityLocations(name, ['npc'])?.locations).toContainEqual(expect.objectContaining({ cx: 25, cy: 59, sourceId: '6303' }));
    }
    const lizards = service.entityLocations('Sulphur Lizard', ['monster'])!.locations;
    expect([...new Map(lizards.map(loc => [loc.sourceId, loc.count])).values()].reduce((sum, count) => sum! + count!, 0)).toBe(13);
    expect(service.entityRequirementOptions('Sulphur Lizard', 'monster', 20, 59, '5278').flat().some(req => req.raw.includes('boots'))).toBe(true);
    const titan = service.entityLocations('Black Knight Titan', ['monster'])!.locations;
    expect(titan).toContainEqual(expect.objectContaining({ cx: 42, cy: 50, sourceId: '11081' }));
    expect(service.entityRequirementOptions('Black Knight Titan', 'monster', 42, 50, '11081').flat().map(req => req.raw))
      .toEqual(expect.arrayContaining([expect.stringContaining('before restoring'), expect.stringContaining('whistle')]));
  });

  it('resolves every generated quest identity, including the ice-dungeon sword step', () => {
    expect(service.entitiesOfKind('quest').filter(quest => !resolveQuest(quest.name))).toEqual([]);
    expect(service.contentFor(47, 49)?.quests["The Knight's Sword"]).toBe('step');
  });

  it('uses reviewed quest starts and preserves legitimate elven alternatives', () => {
    expect(first('Ratcatchers')).toEqual(['49,53']);
    expect(service.contentFor(50, 54)?.quests.Ratcatchers).toBe('step');
    for (const name of ['RFD: The Cook', 'RFD: Goblins', 'RFD: Dwarf', 'RFD: Evil Dave', 'RFD: Pirate Pete', 'RFD: Lumbridge Guide', 'RFD: Sir Amik Varze', 'RFD: King Awowogei', 'RFD: Skrach Uglogwee', 'RFD: Finale']) {
      expect(first(name)).toContain('50,50');
    }
    expect(first('Roving Elves')).toEqual(['34,49', '35,49']);
    expect(first("Mourning's End Part I")).toEqual(['34,49', '35,49']);
  });

  it('locates Chase at the reviewed dog shelter', () => {
    expect(service.entityLocations('Chase', ['npc'])?.locations).toContainEqual(expect.objectContaining({ cx: 47, cy: 54 }));
    expect(service.taskRequirements('Chase', 'npc', 47, 54)).toContain('A Ruff Situation Complete the quest');
  });

  it('keeps the indexed interior name with each exact source access alternative', () => {
    const main = service.entityAccessOptions('Ankou', 'monster', 25, 57, '6556');
    const west = service.entityAccessOptions('Ankou', 'monster', 22, 57, '6556');
    expect(main).toEqual([{ area: 'Catacombs of Kourend', requirements: [] }]);
    expect(west).toEqual([{ area: 'Catacombs of Kourend', requirements: [expect.objectContaining({ raw: expect.stringContaining('west vine'), origin: 'CHUNK_ENTRY' })] }]);
    expect(service.entityAccessOptions('Ankou', 'monster', 25, 57, 'missing-source')).toEqual([]);
    expect(service.entityAccessOptions('Chase', 'npc', 47, 54)[0]).not.toHaveProperty('area');
  });
});
