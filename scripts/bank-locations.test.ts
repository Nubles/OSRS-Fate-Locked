import { describe, expect, it } from 'vitest';
import { BANKS } from '../data/banks';
import { readPinnedChunkSource } from './chunk-source.mjs';
import {
  bankLocationLabels,
  bankVirtualLocations,
  readBankLocationRegistry,
  validateBankLocationRegistry,
} from './bank-locations.mjs';

const ADDITION_IDS = [
  '12593',
  '5678', '6454', '6458', '6711', '6712', '6961', '7225', '8499',
  '8508', '8751', '8756', '8757', '8999', '9274', '10553', '11047',
  '11056', '11062', '11066', '11572', '11578', '12082', '12337', '12838',
  '12849', '14132',
];

const EXCLUSIONS = [
  { name: 'Tutorial Island bank', reason: 'Onboarding-only and absent from the walkable chunk registry.' },
  { name: 'The Node bank', reason: 'Group Ironman onboarding-only and absent from the walkable chunk registry.' },
  { name: 'Gravedigger Mausoleum', reason: 'Random-event-only internal service without a stable surface entrance.' },
  { name: 'Tool leprechauns', reason: 'Produce-noting service, not a bank or deposit facility.' },
  { name: 'Player-owned house servants', reason: 'Variable-location fetching service, not a fixed bank or deposit facility.' },
  { name: 'Ferox Enclave mercenary', reason: 'Unnoting and token exchange service, not a deposit facility.' },
  { name: 'Removed banks', reason: 'No longer accessible in normal play.' },
];

// validBankIds holds every label override's target, so each rejection test
// below fails on the check it names rather than on an unknown override id.
const TEST_VALIDATION_OPTIONS = {
  validChunkIds: new Set([...ADDITION_IDS, '12850']),
  validBankIds: new Set(['10275', '11830', '10292', '10547', '13361', '14638', '13618', '11313', '14644']),
};

describe('reviewed bank-location registry', () => {
  it('contains the reviewed virtual Woodcutting Leprechaun unlock outside the physical registry', () => {
    const registry = readBankLocationRegistry();

    expect(registry.virtualLocations).toEqual([
      expect.objectContaining({
        id: 'woodcutting-leprechaun',
        cx: null,
        cy: null,
        name: 'Woodcutting Leprechaun (Forestry)',
        referenceKind: 'virtual',
        accessVia: 'Variable Forestry woodcutting area; no fixed chunk',
        facilities: ['Woodcutting Leprechaun'],
        wiki: ['https://oldschool.runescape.wiki/w/Forestry_event'],
      }),
    ]);
    expect(registry.locations.some((location: { id: string }) => location.id === 'woodcutting-leprechaun')).toBe(false);
    expect(registry.exclusions.some((exclusion: { name: string }) => exclusion.name === 'Woodcutting Leprechaun')).toBe(false);
  });

  it('exposes virtual bank locations without adding them to physical labels', () => {
    const registry = readBankLocationRegistry();

    expect(bankVirtualLocations(registry)).toHaveLength(1);
    expect(bankVirtualLocations(registry)[0].id).toBe('woodcutting-leprechaun');
    expect(bankLocationLabels(registry).has('woodcutting-leprechaun')).toBe(false);
  });

  it('contains the exact reviewed addition set and validates against walkable chunks', async () => {
    const registry = readBankLocationRegistry();
    const { data } = await readPinnedChunkSource();
    const validChunkIds = new Set((data.walkableChunks ?? []).map(String));
    const validBankIds = new Set((data.rollingChunks?.bank ?? []).map(String));

    expect(() => validateBankLocationRegistry(registry, { validChunkIds, validBankIds })).not.toThrow();
    expect(registry.locations.map(({ id }: { id: string }) => id).sort((a: string, b: string) => +a - +b))
      .toEqual([...ADDITION_IDS].sort((a, b) => +a - +b));
    expect(new Set(registry.locations.map(({ id }: { id: string }) => id)).size).toBe(27);
  });

  it('keeps canonical coordinates, unique names, reviewed labels, and exclusions explicit', () => {
    const registry = readBankLocationRegistry();
    const labels = bankLocationLabels(registry);

    for (const location of registry.locations) {
      expect(location.id).toBe(String(location.cx * 256 + location.cy));
    }
    expect(new Set(registry.locations.map(({ name }: { name: string }) => name))).toHaveLength(27);
    expect(labels.get('10275')).toBe('Wyrmscraig bank chest');
    expect(labels.get('11830')).toBe('Ruins of Camdozaal (via Ice Mountain)');
    expect(labels.get('10292')).toBe('Ardougne north bank');
    expect(labels.get('10547')).toBe('Ardougne south bank');
    expect(registry.exclusions).toEqual(EXCLUSIONS);

    const locationNames = registry.locations.map(({ name }: { name: string }) => name);
    const facilityNames = registry.locations.flatMap(({ facilities }: { facilities: string[] }) => facilities);
    const generatedLabels = BANKS.map(({ name }) => name);
    for (const { name } of EXCLUSIONS) {
      expect(locationNames).not.toContain(name);
      expect(facilityNames).not.toContain(name);
      expect(generatedLabels).not.toContain(name);
    }
  });

  it('rejects duplicate ids and coordinate mismatches', () => {
    const registry = readBankLocationRegistry();
    const duplicate = structuredClone(registry);
    duplicate.locations.push(structuredClone(duplicate.locations[0]));
    expect(() => validateBankLocationRegistry(duplicate, TEST_VALIDATION_OPTIONS))
      .toThrow(/duplicate bank location id/i);

    const mismatch = structuredClone(registry);
    mismatch.locations[0].cx += 1;
    expect(() => validateBankLocationRegistry(mismatch, TEST_VALIDATION_OPTIONS))
      .toThrow(/canonical chunk id mismatch/i);
  });

  it('rejects a label override with a non-canonical chunk id', () => {
    const registry = structuredClone(readBankLocationRegistry());
    registry.labelOverrides[0].id = '010275';

    expect(() => validateBankLocationRegistry(registry, TEST_VALIDATION_OPTIONS))
      .toThrow(/canonical chunk id/i);
  });

  it('rejects duplicate label override ids before labels can be overwritten', () => {
    const registry = structuredClone(readBankLocationRegistry());
    registry.labelOverrides.push({
      id: '10275',
      name: 'Replacement Wyrmscraig label',
      wiki: [''],
    });

    expect(() => validateBankLocationRegistry(registry, TEST_VALIDATION_OPTIONS))
      .toThrow(/duplicate bank label override id/i);
  });

  it('rejects a label override that does not target a known bank', () => {
    const registry = structuredClone(readBankLocationRegistry());
    registry.labelOverrides[0].id = '999999';

    expect(() => validateBankLocationRegistry(registry, TEST_VALIDATION_OPTIONS))
      .toThrow(/does not target a valid bank/i);
  });

  it('rejects blank facility evidence', () => {
    const registry = structuredClone(readBankLocationRegistry());
    registry.locations[0].facilities = [''];

    expect(() => validateBankLocationRegistry(registry, TEST_VALIDATION_OPTIONS))
      .toThrow(/facility must be a non-empty string/i);
  });

  it('rejects blank location Wiki evidence', () => {
    const registry = structuredClone(readBankLocationRegistry());
    registry.locations[0].wiki = [''];

    expect(() => validateBankLocationRegistry(registry, TEST_VALIDATION_OPTIONS))
      .toThrow(/Wiki evidence must be a non-empty string/i);
  });

  it('rejects blank label override Wiki evidence', () => {
    const registry = structuredClone(readBankLocationRegistry());
    registry.labelOverrides[0].wiki = [''];

    expect(() => validateBankLocationRegistry(registry, TEST_VALIDATION_OPTIONS))
      .toThrow(/Wiki evidence must be a non-empty string/i);
  });

  it('rejects location Wiki evidence absent from the reviewed source revisions', () => {
    const registry = structuredClone(readBankLocationRegistry());
    registry.locations[0].wiki = ['https://oldschool.runescape.wiki/w/Unreviewed_location'];

    expect(() => validateBankLocationRegistry(registry, TEST_VALIDATION_OPTIONS))
      .toThrow(/Wiki evidence is not covered by source revisions/i);
  });

  it('rejects label override Wiki evidence absent from the reviewed source revisions', () => {
    const registry = structuredClone(readBankLocationRegistry());
    registry.labelOverrides[0].wiki = ['https://oldschool.runescape.wiki/w/Unreviewed_override'];

    expect(() => validateBankLocationRegistry(registry, TEST_VALIDATION_OPTIONS))
      .toThrow(/Wiki evidence is not covered by source revisions/i);
  });

  it('rejects a numeric virtual id', () => {
    const registry = structuredClone(readBankLocationRegistry());
    registry.virtualLocations[0].id = '12345';

    expect(() => validateBankLocationRegistry(registry, TEST_VALIDATION_OPTIONS))
      .toThrow(/stable virtual bank id/i);
  });

  it.each(['cx', 'cy'])('rejects a non-null virtual %s coordinate', (coordinate) => {
    const registry = structuredClone(readBankLocationRegistry());
    registry.virtualLocations[0][coordinate] = 1;

    expect(() => validateBankLocationRegistry(registry, TEST_VALIDATION_OPTIONS))
      .toThrow(/virtual bank coordinates must be null/i);
  });

  it('rejects duplicate virtual ids', () => {
    const registry = structuredClone(readBankLocationRegistry());
    registry.virtualLocations.push(structuredClone(registry.virtualLocations[0]));

    expect(() => validateBankLocationRegistry(registry, TEST_VALIDATION_OPTIONS))
      .toThrow(/duplicate virtual bank id/i);
  });

  it('rejects virtual ids that collide with physical location ids', () => {
    const registry = structuredClone(readBankLocationRegistry());
    registry.virtualLocations[0].id = registry.locations[0].id;

    expect(() => validateBankLocationRegistry(registry, TEST_VALIDATION_OPTIONS))
      .toThrow(/stable virtual bank id|collides with a physical location/i);
  });

  it('rejects a blank virtual access route', () => {
    const registry = structuredClone(readBankLocationRegistry());
    registry.virtualLocations[0].accessVia = '';

    expect(() => validateBankLocationRegistry(registry, TEST_VALIDATION_OPTIONS))
      .toThrow(/accessVia must be a non-empty string/i);
  });

  it('rejects blank virtual facilities', () => {
    const registry = structuredClone(readBankLocationRegistry());
    registry.virtualLocations[0].facilities = [''];

    expect(() => validateBankLocationRegistry(registry, TEST_VALIDATION_OPTIONS))
      .toThrow(/facility must be a non-empty string/i);
  });

  it('rejects blank virtual Wiki evidence', () => {
    const registry = structuredClone(readBankLocationRegistry());
    registry.virtualLocations[0].wiki = [''];

    expect(() => validateBankLocationRegistry(registry, TEST_VALIDATION_OPTIONS))
      .toThrow(/Wiki evidence must be a non-empty string/i);
  });

  it('rejects virtual Wiki evidence absent from the reviewed source revisions', () => {
    const registry = structuredClone(readBankLocationRegistry());
    registry.virtualLocations[0].wiki = ['https://oldschool.runescape.wiki/w/Unreviewed_virtual'];

    expect(() => validateBankLocationRegistry(registry, TEST_VALIDATION_OPTIONS))
      .toThrow(/Wiki evidence is not covered by source revisions/i);
  });
});

describe('bank access gates (accuracy audit B1, B2)', () => {
  // Every bank id the app has, and the merged ones, so each rejection below fails on its own check.
  const options = () => {
    const registry = readBankLocationRegistry();
    return {
      validChunkIds: new Set<string>([...registry.locations.map(({ id }: { id: string }) => id), '12850']),
      validBankIds: new Set<string>([...BANKS.map(({ id }) => id), ...registry.merges.map(({ id }: { id: string }) => id)]),
    };
  };
  const gatesOf = (registry: { accessGates: Array<{ id: string; accessOptions: unknown[] }> }) =>
    Object.fromEntries(registry.accessGates.map(({ id, accessOptions }) => [id, accessOptions]));

  // The Sailing islands' bank chests (Bank chest (amenity), oldid 15402269).
  const BUILT = [{ skills: ['Construction 70'], manual: ['Confirm you have built the bank chest here'] }];
  it('gate the guild banks by their guild and the town banks by their quest', () => {
    const registry = readBankLocationRegistry();
    expect(() => validateBankLocationRegistry(registry, options())).not.toThrow();
    expect(gatesOf(registry)).toEqual({
      12593: [{ quests: ['While Guthix Sleeps'] }],
      10293: [{ guilds: ['Fishing Guild'] }], 4922: [{ guilds: ['Farming Guild'] }],
      11571: [{ guilds: ['Crafting Guild'], diaries: ['Falador Hard'] }, { guilds: ['Crafting Guild'], skills: ['Crafting 99'] }],
      11319: [{ guilds: ["Warriors' Guild"] }],
      10804: [{ guilds: ["Legends' Guild"] }], 9772: [{ guilds: ["Myths' Guild"] }],
      6198: [{ guilds: ['Woodcutting Guild'] }], 6454: [{ guilds: ['Woodcutting Guild'] }],
      11310: [{ quests: ['Shilo Village'] }], 13099: [{ quests: ['Contact!'] }],
      9265: [{ quests: ["Mourning's End Part I"] }, { manual: ["Confirm you have started Mourning's End Part I"] }],
      10284: [{ quests: ['The Corsair Curse'] }], 10300: [{ quests: ['The Fremennik Trials'] }],
      9275: [{ quests: ['The Fremennik Isles'] }, { quests: ['The Fremennik Trials'], manual: ['Confirm you have started The Fremennik Isles'] }],
      9531: [{ quests: ['The Fremennik Isles'] }, { quests: ['The Fremennik Trials'], manual: ['Confirm you have started The Fremennik Isles'] }],
      9274: [{ quests: ['The Fremennik Isles'] }, { quests: ['The Fremennik Trials'], manual: ['Confirm you have started The Fremennik Isles'] }],
      13874: [{ quests: ['In Aid of the Myreque'] }, { quests: ['Priest in Peril'], manual: ['Confirm you have repaired the Burgh de Rott bank in In Aid of the Myreque'] }],
      14388: [{ quests: ['Sins of the Father'] }], 9273: [{ quests: ['Swan Song'] }],
      12337: [{ quests: ['Temple of the Eye'] }],
      8253: [{ quests: ['Dream Mentor'] }, { manual: ['Confirm you have started Lunar Diplomacy and carry a Seal of Passage'] }],
      8508: [{ quests: ['Lunar Diplomacy'] }, { manual: ['Confirm you have progressed Lunar Diplomacy far enough to reach Lunar Isle'] }],
      12581: [{ quests: ['Troubled Tortugans'] }, { manual: ['Confirm you have started Troubled Tortugans'] }],
      12838: [{ quests: ['Troubled Tortugans'] }, { manual: ['Confirm you have started Troubled Tortugans'] }],
      11047: [{ quests: ['The Red Reef'] }, { manual: ['Confirm you have partly completed The Red Reef'] }],
      8757: [{ quests: ['Song of the Elves'] }], 8499: [{ quests: ['Song of the Elves'] }],
      7216: [{ manual: ['Confirm you have earned 2,000 Glory in one Fortis Colosseum attempt'] }],
      5678: [{ quests: ['Children of the Sun'] }], 13618: [{ quests: ['Haunted Mine'] }],
      11051: [{ quests: ['Monkey Madness II'] }], 11056: [{ quests: ['Jungle Potion'] }],
      14908: [{ quests: ['Bone Voyage'] }],
      8751: [{ quests: ['Regicide'], manual: ['Confirm you have volunteered as a sacrifice to Zulrah with High Priestess Zul-Harcinqa'] }],
      14907: [{ quests: ['Bone Voyage'], skills: ['Construction 21'], manual: ['Confirm you have built the bank chest from the chest pieces'] }],
      11811: BUILT, 10533: BUILT, 8740: BUILT, 8249: BUILT,
      10275: [{ quests: ['Fallen From Grace'], skills: ['Construction 48'], manual: ['Confirm you have built the bank chest from the chest pieces'] }],
    });
  });

  it('reject a gate with an unknown kind of requirement', () => {
    const registry = structuredClone(readBankLocationRegistry());
    registry.accessGates[0].accessOptions = [{ bosses: ['Fortis Colosseum'] }];
    expect(() => validateBankLocationRegistry(registry, options())).toThrow(/invalid bosses requirements/i);
  });

  it('reject a skill requirement that is not a skill and a level', () => {
    const registry = structuredClone(readBankLocationRegistry());
    registry.accessGates[0].accessOptions = [{ skills: ['99 Crafting'] }];
    expect(() => validateBankLocationRegistry(registry, options())).toThrow(/must read like/i);
  });

  it('reject two gates on one bank', () => {
    const registry = structuredClone(readBankLocationRegistry());
    registry.accessGates.push(structuredClone(registry.accessGates[0]));
    expect(() => validateBankLocationRegistry(registry, options())).toThrow(/duplicate bank access gate/i);
  });

  it('reject a gate on a chunk that holds no bank, or on a merged bank', () => {
    const unknown = structuredClone(readBankLocationRegistry());
    unknown.accessGates[0].id = '12345';
    expect(() => validateBankLocationRegistry(unknown, options())).toThrow(/is not on a bank/i);
    const merged = structuredClone(readBankLocationRegistry());
    merged.accessGates[0].id = merged.merges[0].id;
    expect(() => validateBankLocationRegistry(merged, options())).toThrow(/on a merged bank/i);
  });

  it('reject a gate on a reviewed location that has its own access alternatives', () => {
    const registry = structuredClone(readBankLocationRegistry());
    registry.accessGates[0].id = '10553';
    expect(() => validateBankLocationRegistry(registry, options())).toThrow(/access alternatives in two places/i);
  });

  it('reject gate Wiki evidence absent from the reviewed source revisions', () => {
    const registry = structuredClone(readBankLocationRegistry());
    registry.accessGates[0].wiki = ['https://oldschool.runescape.wiki/w/Unreviewed_gate'];
    expect(() => validateBankLocationRegistry(registry, options())).toThrow(/Wiki evidence is not covered by source revisions/i);
  });
});
