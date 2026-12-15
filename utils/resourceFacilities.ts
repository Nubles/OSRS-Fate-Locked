import { HERB_PATCH_AREAS } from '../data/resourceFacilities';
import { CHUNK_FARMING_PATCHES } from '../data/chunkSkillNodes';
import type { ResourceSource } from '../data/resourceData';
import type { GameState } from '../types';
import { chunkUnlocked } from './chunkLocations';
import { chunkContentBlocker, chunkPatchBlocker, chunkPatches } from './chunkedSkillPool';
import { isAreaReachable } from './reachability';
import { effectiveSkillLevel } from './slayerReach';

export interface ResourceRun extends GameState {
  /** Local observations for this planning session, e.g. partial quest progress. */
  resourceConfirmations?: ReadonlySet<string>;
}

export const FARMING_TRAINING = 'Completed Barbarian Farming training to plant without a seed dibber';
const WEISS_FIRE = 'Built the Fire of Nourishment at the Weiss herb patch';
export const HERB_PATCHES = Object.keys(CHUNK_FARMING_PATCHES).flatMap(chunk => {
  const herb = chunkPatches(chunk).find(([type]) => type === 'Herb');
  return herb ? [{ chunk, level: herb[2] }] : [];
});

const owns = (chunk: string, run: ResourceRun) => {
  const [cx, cy] = chunk.split(',').map(Number);
  return chunkUnlocked(cx, cy, run.unlocks, run.gameModeId);
};

interface FacilityAccess { blocker?: string; confirmations?: string[] }
/** A reached alternative wins over an incomplete one. Preserve which observation the player can provide. */
const choose = (ways: FacilityAccess[], missing: string): FacilityAccess =>
  ways.find(way => !way.blocker && !way.confirmations?.length) ?? ways.find(way => way.confirmations?.length) ?? { blocker: ways.map(way => way.blocker).filter(Boolean).join(' or ') || missing };

export function facilityAccess(facility: NonNullable<ResourceSource['facility']>, run: ResourceRun): FacilityAccess {
  const { unlocks: u, gameModeId: mode } = run;
  if (facility === 'Herb patch') {
    const ways = HERB_PATCHES.filter(({ chunk }) => mode === 'chunked' ? owns(chunk, run) : isAreaReachable(HERB_PATCH_AREAS[chunk], u, mode))
      .map(({ chunk, level }): FacilityAccess => {
        const blocker = chunkContentBlocker(chunk, '@herb', u) ?? chunkPatchBlocker(chunk, 'Herb', u);
        if (blocker) return { blocker };
        if (effectiveSkillLevel(u, 'Farming') < level) return { blocker: `Farming ${level} for this herb patch` };
        return chunk === '44,61' ? { confirmations: [WEISS_FIRE] } : {};
      });
    return choose(ways, 'Reach an unlocked herb patch');
  }
  const reached = mode === 'chunked' ? owns('40,48', run) : isAreaReachable('Yanille', u, mode);
  return reached ? {} : { blocker: 'Reach the Yanille Agility Dungeon entrance' };
}
