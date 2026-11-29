import { describe, expect, it } from 'vitest';
import { REGIONS_LIST } from '../data/items';
import { ALL_CHUNK_KEYS } from './chunkAdjacency';
import { COMPLETION_DENOMINATOR, completionDenominator, playerUnlockPoints } from './completion';

describe('canonical area completion accounting', () => {
  it('pins physical-overlap area count in the global denominator', () => {
    expect(REGIONS_LIST).toHaveLength(178);
    expect(REGIONS_LIST).not.toContain('Elf Camp');
    expect(COMPLETION_DENOMINATOR).toBe(973); // Archive lobby bank added (November 2026); Rat Pits and Spice Pouch retired (7 October 2026); Pete Kayer's Challenges and The Fractured Archive added (October 2026); Falador west deposit box merged into West Falador (24 October 2026)
  });

  it('does not award completion for pending overlap refund markers', () => {
    const points = playerUnlockPoints({
      regions: ['Baxtorian Falls', "Otto's Grotto", 'Taverley', "Heroes' Guild"],
      skills: {}, equipment: {}, mobility: [], arcana: [], housing: [], merchants: [],
      minigames: [], bosses: [], storage: [], guilds: [], farming: [], slayerUnlocks: [],
    } as any);

    expect(points).toBe(2);
  });

  it('does not count retired housing toward Vanilla completion', () => {
    const base = {
      regions: [], skills: {}, equipment: {}, mobility: [], arcana: [],
      housing: ['Aquarium'], merchants: [], minigames: [], bosses: [],
      storage: [], guilds: [], farming: [], slayerUnlocks: [], banks: [],
    } as any;

    expect(playerUnlockPoints(base, 'vanilla')).toBe(0);
    expect(playerUnlockPoints({ ...base, housing: ['Aquarium', 'Kitchen', 'Kitchen'] }, 'vanilla')).toBe(1);
    expect(base.housing).toEqual(['Aquarium']);
  });
});

describe('completion total per mode', () => {
  it("counts legacy Xtreme's eight locked Misthalin areas", () => {
    expect(completionDenominator('vanilla')).toBe(COMPLETION_DENOMINATOR);
    expect(completionDenominator('xtreme')).toBe(COMPLETION_DENOMINATOR + 8);
    expect(completionDenominator('chunked')).toBe(COMPLETION_DENOMINATOR + ALL_CHUNK_KEYS.length - 1 - REGIONS_LIST.length);
  });
});
