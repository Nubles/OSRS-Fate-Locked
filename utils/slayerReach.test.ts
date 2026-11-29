import { describe, it, expect } from 'vitest';
import { slayerReachability, combatLevel, SlayerStatus } from './slayerReach';
import { SlayerMasters } from '../services/ChunkContentService';
import { UnlockState } from '../types';

const base = (over: Partial<UnlockState> = {}): UnlockState => ({
  equipment: {}, skills: {}, levels: {}, regions: [], mobility: [], arcana: [],
  housing: [], merchants: [], minigames: [], bosses: [], storage: [], guilds: [],
  farming: [], slayerUnlocks: [], quests: [], diaries: [], cas: [],
  completedTasks: [], collectionLog: {},
  ...over,
});

const MASTERS: SlayerMasters = {
  'Test Master': {
    Crawling: { weight: 8, slayer: 5 },                         // low slayer
    Banshees: { weight: 8, slayer: 15, req: ['Priest in Peril Complete the quest'] },
    Bigfella: { weight: 5, combat: 80 },                         // combat gate
  },
};

// Mortimer's individual assignments start below his own access requirement.
// These deliberately low task requirements ensure the tests catch a missing
// master gate rather than an assignment-level lock.
const MORTIMER: SlayerMasters = {
  Mortimer: {
    Crawling: { weight: 10, slayer: 5 },
    Bigfella: { weight: 10, slayer: 15 },
  },
};

const COMBAT_LEVELS = {
  Attack: 99,
  Strength: 99,
  Defence: 99,
  Hitpoints: 99,
  Prayer: 99,
  Ranged: 99,
  Magic: 99,
};

const COMBAT_TIERS = {
  Attack: 10,
  Strength: 10,
  Defence: 10,
  Hitpoints: 10,
  Prayer: 10,
  Ranged: 10,
  Magic: 10,
};

const mortimerUnlocks = (over: Partial<UnlockState> = {}): UnlockState => base({
  ...over,
  skills: { ...COMBAT_TIERS, Slayer: 10, ...over.skills },
  levels: { ...COMBAT_LEVELS, Slayer: 99, ...over.levels },
  regions: over.regions ?? ['Wyrmscraig'],
  quests: over.quests ?? ['Fallen From Grace'],
});

// A locate fn that knows where two monsters live and their unlock state.
const locate = (name: string) => {
  if (name === 'Crawling') return { cx: 1, cy: 1, unlocked: true };
  if (name === 'Banshees') return { cx: 2, cy: 2, unlocked: false };
  if (name === 'Bigfella') return { cx: 3, cy: 3, unlocked: true };
  return null;
};

const statusOf = (r: ReturnType<typeof slayerReachability>, m: string): SlayerStatus =>
  r.masters[0].rows.find(x => x.monster === m)!.status;

const mortimerReach = (unlocks: UnlockState, gameModeId?: string) =>
  slayerReachability(MORTIMER, unlocks, locate, gameModeId);

const standardMasterReach = (
  master: string,
  unlocks: UnlockState,
  gameModeId?: string,
) => slayerReachability({
  [master]: { Crawling: { weight: 10 } },
}, unlocks, locate, gameModeId);

describe('slayerReachability', () => {
  it('combat level uses the standard formula', () => {
    expect(combatLevel({ Attack: 1, Strength: 1, Defence: 1, Hitpoints: 10 })).toBe(3);
    expect(combatLevel({ Attack: 99, Strength: 99, Defence: 99, Hitpoints: 99, Prayer: 99, Ranged: 99, Magic: 99 })).toBe(126);
  });

  it('gates on Slayer skill being unlocked at all', () => {
    const r = slayerReachability(MASTERS, base({ levels: { Slayer: 50 } }), locate);
    // Slayer skill tier 0 → everything slayer-locked
    expect(statusOf(r, 'Crawling')).toBe('slayer-locked');
  });

  it('classifies each task by its binding requirement', () => {
    const u = base({ skills: { Slayer: 5 }, levels: { Slayer: 20, Attack: 40, Strength: 40, Defence: 40, Hitpoints: 40 } });
    const r = slayerReachability(MASTERS, u, locate);
    expect(statusOf(r, 'Crawling')).toBe('ready');         // slayer 5 met, unlocked chunk
    expect(statusOf(r, 'Banshees')).toBe('quest-locked');  // needs Priest in Peril
    expect(statusOf(r, 'Bigfella')).toBe('combat-locked'); // combat < 80
  });

  it('an unlocked quest clears the quest gate but area lock remains', () => {
    const u = base({ skills: { Slayer: 5 }, levels: { Slayer: 20 }, quests: ['Priest in Peril'] });
    const r = slayerReachability(MASTERS, u, locate);
    expect(statusOf(r, 'Banshees')).toBe('area-locked');   // chunk not unlocked
  });

  it('reports ready counts per master', () => {
    const u = base({ skills: { Slayer: 10, Attack: 10, Strength: 10, Defence: 10, Hitpoints: 10 }, levels: { Slayer: 99, Attack: 99, Strength: 99, Defence: 99, Hitpoints: 99 }, quests: ['Priest in Peril'] });
    const r = slayerReachability(MASTERS, u, locate);
    // Crawling + Bigfella ready (unlocked chunks); Banshees area-locked
    expect(r.masters[0].ready).toBe(2);
  });

  it('uses real combat levels for assignment minimums despite lower method tiers', () => {
    const r = slayerReachability(MASTERS, base({
      skills: {
        Slayer: 5,
        Attack: 1, Strength: 1, Defence: 1, Hitpoints: 1,
        Prayer: 1, Ranged: 1, Magic: 1,
      },
      levels: { Slayer: 20, ...COMBAT_LEVELS },
    }), locate);

    expect(r.combatLevel).toBe(126);
    expect(statusOf(r, 'Bigfella')).toBe('ready');
  });

  it('blocks every Mortimer assignment until Wyrmscraig is reachable in the active mode', () => {
    const r = mortimerReach(mortimerUnlocks({ regions: ['Wyrmscraig'], chunks: [] }), 'chunked');

    expect(r.masters[0]).toMatchObject({
      masterBlocker: { status: 'area-locked', label: 'Master: Wyrmscraig (39, 34)' },
    });
    expect(r.masters[0].rows.map(row => row.status)).toEqual(['area-locked', 'area-locked']);
  });

  // own.d1[3]: a plainly unmet quest wins over a line that can only be asked, as places read (routeStatus).
  it('reads quest-locked when a definite quest blocker sits beside a question', () => {
    const konar: SlayerMasters = { 'Test Master': {
      'Blue dragons - Ruins of Tapoyauik': { weight: 0.67, combat: 65, req: ['Dragon Slayer I 1', 'The Heart of Darkness Complete the quest'] },
      'Dark beasts - Iorwerth Dungeon': { weight: 2.5, combat: 90, slayer: 90, req: ["Mourning's End Part II 2", 'Song of the Elves Complete the quest'] },
    } };
    const strong = { Slayer: 99, Attack: 99, Strength: 99, Defence: 99, Hitpoints: 99, Prayer: 99, Ranged: 99, Magic: 99 };
    const unlocks = (quests: string[]) => base({ skills: { Slayer: 10 }, levels: strong, quests });
    const without = slayerReachability(konar, unlocks([]), locate);
    expect(statusOf(without, 'Blue dragons - Ruins of Tapoyauik')).toBe('quest-locked');
    expect(statusOf(without, 'Dark beasts - Iorwerth Dungeon')).toBe('quest-locked');
    // With the quest done only the progress line is open: still a question.
    const done = slayerReachability(konar, unlocks(['The Heart of Darkness', 'Song of the Elves']), locate);
    expect(statusOf(done, 'Blue dragons - Ruins of Tapoyauik')).toBe('access-unknown');
    expect(statusOf(done, 'Dark beasts - Iorwerth Dungeon')).toBe('access-unknown');
  });

  it('asks for Mortimer quest progress without demanding full completion', () => {
    const r = mortimerReach(mortimerUnlocks({ quests: [] }));

    expect(r.masters[0]).toMatchObject({
      masterBlocker: { status: 'access-unknown', label: 'Confirm you reached Mortimer during Fallen From Grace (full completion is not required)' },
    });
    expect(r.masters[0].rows.map(row => row.status)).toEqual(['access-unknown', 'access-unknown']);
  });

  it('uses the effective Slayer cap for Mortimer before low-level assignments', () => {
    const r = mortimerReach(mortimerUnlocks({ skills: { ...COMBAT_TIERS, Slayer: 6 } }));

    expect(r.masters[0]).toMatchObject({
      masterBlocker: {
        status: 'slayer-locked',
        label: 'Master: Slayer cape (99 Slayer) or Slayer 70 + Combat 100',
      },
    });
    expect(r.masters[0].rows.map(row => row.status)).toEqual(['slayer-locked', 'slayer-locked']);
  });

  it('uses real combat levels for Mortimer after effective Slayer 70 is met', () => {
    const r = mortimerReach(mortimerUnlocks({
      skills: { Attack: 7, Strength: 7, Defence: 7, Hitpoints: 7, Prayer: 7, Ranged: 7, Magic: 7, Slayer: 7 },
      levels: { ...COMBAT_LEVELS, Slayer: 70 },
    }));

    expect(r.combatLevel).toBe(126);
    expect(r.masters[0]).not.toHaveProperty('masterBlocker');
    expect(r.masters[0].rows.map(row => row.status)).toEqual(['ready', 'ready']);
  });

  it('accepts Mortimer at exactly effective Slayer 70 and real Combat 100', () => {
    const r = mortimerReach(mortimerUnlocks({
      skills: { Attack: 8, Strength: 8, Defence: 8, Hitpoints: 8, Prayer: 8, Ranged: 8, Magic: 8, Slayer: 7 },
      levels: { Attack: 79, Strength: 79, Defence: 79, Hitpoints: 79, Prayer: 79, Ranged: 1, Magic: 1, Slayer: 70 },
    }));

    expect(r.slayerLevel).toBe(70);
    expect(r.combatLevel).toBe(100);
    expect(r.masters[0]).not.toHaveProperty('masterBlocker');
    expect(r.masters[0].rows.map(row => row.status)).toEqual(['ready', 'ready']);
  });

  it('asks about the cape when effective Slayer 99 can bypass Combat 100', () => {
    const r = mortimerReach(mortimerUnlocks({
      skills: { Attack: 1, Strength: 1, Defence: 1, Hitpoints: 1, Prayer: 1, Ranged: 1, Magic: 1, Slayer: 10 },
      levels: { Attack: 1, Strength: 1, Defence: 1, Hitpoints: 10, Prayer: 1, Ranged: 1, Magic: 1, Slayer: 99 },
    }));

    expect(r.slayerLevel).toBe(99);
    expect(r.combatLevel).toBeLessThan(100);
    expect(r.masters[0].masterBlocker).toEqual({ status: 'access-unknown', label: 'Confirm you showed this master your Slayer cape' });
    expect(r.masters[0].rows.map(row => row.status)).toEqual(['access-unknown', 'access-unknown']);
  });

  it("uses Mortimer's own chunk in Chunked mode, not any chunk of Wyrmscraig", () => {
    const foothold = mortimerReach(mortimerUnlocks({ regions: [], chunks: ['40,35'] }), 'chunked');
    expect(foothold.masters[0].masterBlocker).toEqual({ status: 'area-locked', label: 'Master: Wyrmscraig (39, 34)' });

    const r = mortimerReach(mortimerUnlocks({ regions: [], chunks: ['39,34'] }), 'chunked');
    expect(r.masters[0]).not.toHaveProperty('masterBlocker');
    expect(r.masters[0].rows.map(row => row.status)).toEqual(['ready', 'ready']);
  });

  it('needs the exact chunk of Krystilia and Vannaka in Chunked (content review finding 7)', () => {
    // Edgeville owned around 48,54 but not 48,54 itself: 48,53 is only the brass-key door.
    const chunks = ['50,51', '50,52', '50,53', '49,53', '48,53', '47,53', '47,54'];
    for (const master of ['Krystilia', 'Vannaka']) {
      const blocked = standardMasterReach(master, base({
        skills: { Slayer: 10 }, levels: { Slayer: 99 }, chunks,
      }), 'chunked');
      // Vannaka is also reached through the 51 Agility pipe from the Varrock Sewers (area-access.d3[1]).
      const label = master === 'Vannaka' ? 'Master: Edgeville (48, 54) or Varrock (50, 54) with Agility level 51' : 'Master: Edgeville (48, 54)';
      expect(blocked.masters[0].masterBlocker).toEqual({ status: 'area-locked', label });

      const ready = standardMasterReach(master, base({
        skills: { Slayer: 10 }, levels: { ...COMBAT_LEVELS, Slayer: 99 }, chunks: [...chunks, '48,54'],
      }), 'chunked');
      expect(ready.masters[0]).not.toHaveProperty('masterBlocker');
    }
  });

  it('counts the 51 Agility pipe to Vannaka only at 51 Agility (area-access.d3[1])', () => {
    const at = (agility: number) => standardMasterReach('Vannaka', base({
      skills: { Slayer: 10, Agility: 6 }, levels: { ...COMBAT_LEVELS, Slayer: 99, Agility: agility }, chunks: ['50,51', '50,52', '50,53', '50,54'],
    }), 'chunked').masters[0];
    expect(at(51)).not.toHaveProperty('masterBlocker');
    expect(at(50).masterBlocker).toEqual({ status: 'area-locked', label: 'Master: Edgeville (48, 54) or Varrock (50, 54) with Agility level 51' });
  });

  it('keeps the named-area master rule outside Chunked', () => {
    const r = standardMasterReach('Krystilia', base({
      skills: { Slayer: 1 }, levels: { Slayer: 1 }, regions: ['Edgeville'],
    }), 'vanilla');
    expect(r.masters[0]).not.toHaveProperty('masterBlocker');
  });

  it('allows a real combat-51 account to use Vannaka despite low combat method tiers', () => {
    const combatSkills = ['Attack', 'Strength', 'Defence', 'Hitpoints', 'Prayer', 'Ranged', 'Magic'];
    const r = standardMasterReach('Vannaka', base({
      skills: {
        Slayer: 1,
        ...Object.fromEntries(combatSkills.map(skill => [skill, 1])),
      },
      levels: {
        Slayer: 1,
        ...Object.fromEntries(combatSkills.map(skill => [skill, 40])),
      },
      regions: ['Edgeville'],
    }));

    expect(r.combatLevel).toBe(51);
    expect(r.masters[0]).not.toHaveProperty('masterBlocker');
    expect(r.masters[0].rows[0].status).toBe('ready');
  });

  it.each([
    ['Mazchna', 'Canifis', ['Priest in Peril'], 20, 1],
    ['Vannaka', 'Edgeville', [], 40, 1],
    ['Chaeldar', 'Zanaris', ['Lost City'], 70, 1],
    ['Konar quo Maten', 'Mount Karuulm', [], 75, 1],
    ['Nieve', 'Tree Gnome Stronghold', [], 85, 1],
    ['Duradel', 'Shilo Village', ['Shilo Village'], 100, 50],
  ] as const)(
    'enforces %s master combat and flags the Slayer cape alternative for confirmation',
    (master, area, quests, combatRequirement, slayerLevel) => {
      const common = {
        regions: [area],
        quests: [...quests],
      };
      const belowCombat = standardMasterReach(master, base({
        ...common,
        skills: { Slayer: 10 },
        levels: { Slayer: slayerLevel },
      }));

      expect(belowCombat.combatLevel).toBeLessThan(combatRequirement);
      expect(belowCombat.masters[0].masterBlocker?.status).toBe('combat-locked');

      const cape = standardMasterReach(master, base({
        ...common,
        skills: { Slayer: 10 },
        levels: { Slayer: 99 },
      }));
      expect(cape.masters[0].masterBlocker?.label).toBe('Confirm you showed this master your Slayer cape');
      expect(cape.masters[0].rows[0].status).toBe('access-unknown');
    },
  );

  it('enforces Spria\'s quest requirement across every assignment', () => {
    const blocked = standardMasterReach('Spria', base({
      skills: { Slayer: 1 },
      levels: { Slayer: 1 },
      regions: ['Draynor Village'],
    }));
    expect(blocked.masters[0].masterBlocker).toEqual({
      status: 'quest-locked',
      label: 'Master: A Porcine of Interest',
    });

    const ready = standardMasterReach('Spria', base({
      skills: { Slayer: 1 },
      levels: { Slayer: 1 },
      quests: ['A Porcine of Interest'],
      regions: ['Draynor Village'],
    }));
    expect(ready.masters[0]).not.toHaveProperty('masterBlocker');
    expect(ready.masters[0].rows[0].status).toBe('ready');
  });

  it.each([
    ['Turael', 'Burthorpe', '45,55', []],
    ['Spria', 'Draynor Village', '48,51', ['A Porcine of Interest']],
    ['Krystilia', 'Edgeville', '48,54', []],
  ] as const)('requires access to %s at the master location', (master, area, chunk, quests) => {
    const blocked = standardMasterReach(master, base({
      skills: { Slayer: 1 },
      levels: { Slayer: 1 },
      quests: [...quests],
    }), 'chunked');
    const [cx, cy] = chunk.split(',');
    expect(blocked.masters[0].masterBlocker).toEqual({
      status: 'area-locked',
      label: `Master: ${area} (${cx}, ${cy})`,
    });
    const atMaster = standardMasterReach(master, base({
      skills: { Slayer: 1 },
      levels: { Slayer: 1 },
      quests: [...quests],
      chunks: [chunk],
    }), 'chunked');
    expect(atMaster.masters[0]).not.toHaveProperty('masterBlocker');

    const ready = standardMasterReach(master, base({
      skills: { Slayer: 1 },
      levels: { Slayer: 1 },
      quests: [...quests],
      regions: [area],
    }));
    expect(ready.masters[0]).not.toHaveProperty('masterBlocker');
  });
});
