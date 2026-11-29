
import { UnlockState, TableType } from '../types';
import { usesActivityKeyReserves } from '../config/gameModes';
import { SKILLS_LIST, EQUIPMENT_SLOTS, MOBILITY_LIST, ARCANA_LIST, POH_LIST, MERCHANTS_LIST, MINIGAMES_LIST, BOSSES_LIST, GUILDS_LIST, FARMING_PATCH_LIST, SLAYER_UNLOCKS_LIST } from '../data/items';
import { EQUIPMENT_TIER_MAX } from '../config/rules';
import { ALL_CHUNK_KEYS, CHUNKED_START_KEY, isFrontierChunk } from './chunkAdjacency';
import { BANK_IDS } from '../data/banks';
import type { SeededRun } from './seededRng';
import { VANILLA_RANDOM_ACCESS_POLICY, type VanillaRandomAccessPolicy } from '../data/activityAccess';
import { chunkedBankOwned, getActivityAccess, randomKeyActivityAccess } from './activityAccess';
import { canonicalAreaName } from '../data/areaMapPolicy';
import { bankLocksActive, isAreaReachable } from './reachability';
import { unlockableAreas } from './freeAreas';
import type { GameModeRules } from '../config/gameModes';
import { ROLLABLE_POH_ITEMS, ROLLABLE_STORAGE_ITEMS } from '../data/items';
import { chunkedSkillRollable } from './chunkedSkillPool';

/** The same tables and eligible entries drive rolls and their displayed odds. */
export const randomUnlockTables = (mode?: string, custom?: GameModeRules): TableType[] => [
    TableType.EQUIPMENT, TableType.SKILLS,
    mode === 'chunked' ? TableType.CHUNKS : TableType.REGIONS,
    TableType.MOBILITY, TableType.ARCANA, TableType.POH, TableType.MERCHANTS,
    TableType.MINIGAMES, TableType.BOSSES, TableType.STORAGE, TableType.GUILDS,
    TableType.FARMING_LAYERS, TableType.SLAYER_UNLOCKS,
    ...(bankLocksActive(mode, custom) ? [TableType.BANKS] : []),
];

export const randomUnlockPool = (unlocks: UnlockState, mode = 'vanilla', costType: 'key' | 'chaosKey' = 'key', table?: TableType, custom?: GameModeRules, run?: SeededRun): RandomUnlockCandidate[] => {
    const eligible = randomUnlockTables(mode, custom).filter(t => table === undefined || t === table).flatMap(t =>
        getPoolAndStateKey(t, mode, custom).pool.filter(item => isRandomUnlockEligible(t, item, unlocks, mode, costType)).map(item => ({ table: t, item })));
    if (!run?.rngSeed || (run.rngVersion ?? 1) >= 4) return eligible;
    // The Archive bank was appended in v4. Including it early changes every index-scaled
    // draw in older seeds. It can still be drawn when this pool's original entries run out.
    const original = eligible.filter(entry => entry.table !== TableType.BANKS || entry.item !== '12593');
    return original.length ? original : eligible;
};

export const rollDice = (max: number = 100) => Math.floor(Math.random() * max) + 1;

export const checkUnlockAvailability = (unlocks: UnlockState, mode?: string, custom?: GameModeRules) => {
    const totalSkillTiers = (Object.values(unlocks.skills) as number[]).reduce((a, b) => a + b, 0);
    const totalEquipTiers = (Object.values(unlocks.equipment) as number[]).reduce((a, b) => a + b, 0);
    return {
        equipment: totalEquipTiers < (EQUIPMENT_SLOTS.length * EQUIPMENT_TIER_MAX),
        skills: totalSkillTiers < (SKILLS_LIST.length * 10),
        regions: unlockableAreas(mode, custom).some(area => !isAreaReachable(area, unlocks)),
        chunks: ALL_CHUNK_KEYS.some(key => isFrontierChunk(key, unlocks.chunks ?? [], unlocks)),
        mobility: unlocks.mobility.length < MOBILITY_LIST.length,
        arcana: unlocks.arcana.length < ARCANA_LIST.length,
        poh: ROLLABLE_POH_ITEMS.some(item => !unlocks.housing.includes(item)),
        merchants: unlocks.merchants.length < MERCHANTS_LIST.length,
        minigames: unlocks.minigames.length < MINIGAMES_LIST.length,
        bosses: unlocks.bosses.length < BOSSES_LIST.length,
        storage: ROLLABLE_STORAGE_ITEMS.some(item => !unlocks.storage.includes(item)),
        guilds: unlocks.guilds.length < GUILDS_LIST.length,
        farming: unlocks.farming.length < FARMING_PATCH_LIST.length,
        slayerUnlocks: unlocks.slayerUnlocks.length < SLAYER_UNLOCKS_LIST.length,
        banks: (unlocks.banks ?? []).length < BANK_IDS.length,
    };
};

export const isValidUnlock = (table: TableType, item: string, unlocks: UnlockState): boolean => {
    if (table === TableType.SKILLS) {
        const currentTier = unlocks.skills[item] || 0;
        if (currentTier >= 10) return false;
        return true;
    }
    if (table === TableType.EQUIPMENT) return (unlocks.equipment[item] || 0) < EQUIPMENT_TIER_MAX;
    if (table === TableType.REGIONS) return !isAreaReachable(canonicalAreaName(item), unlocks);
    if (table === TableType.MOBILITY) return !unlocks.mobility.includes(item);
    if (table === TableType.ARCANA) return !unlocks.arcana.includes(item);
    if (table === TableType.POH) return !unlocks.housing.includes(item);
    if (table === TableType.MERCHANTS) return !unlocks.merchants.includes(item);
    if (table === TableType.MINIGAMES) return !unlocks.minigames.includes(item);
    if (table === TableType.BOSSES) return !unlocks.bosses.includes(item);
    if (table === TableType.STORAGE) return !unlocks.storage.includes(item);
    if (table === TableType.GUILDS) return !unlocks.guilds.includes(item);
    if (table === TableType.FARMING_LAYERS) return !unlocks.farming.includes(item);
    if (table === TableType.SLAYER_UNLOCKS) return !unlocks.slayerUnlocks.includes(item);
    if (table === TableType.CHUNKS) return isFrontierChunk(item, unlocks.chunks ?? [], unlocks);
    if (table === TableType.BANKS) return !(unlocks.banks ?? []).includes(item);
    return true;
};

/** A table item considered while building a random Standard or Chaos pool. */
export interface RandomUnlockCandidate {
    table: TableType;
    item: string;
}

/**
 * Applies Chunked's trainable-skill rule to random Skills unlocks, and lands
 * Chunked's random Bosses, Minigames, Guilds and Banks only on places whose own
 * chunk is owned. Vanilla follows the shared random-access policy, which no
 * longer keeps any random cost to reachable places (October 2026). All other
 * modes and tables retain their existing validity rules.
 */
export const isRandomUnlockEligible = (
    table: TableType,
    item: string,
    unlocks: UnlockState,
    modeId: string,
    randomCost: 'key' | 'chaosKey' = 'key',
    policy: VanillaRandomAccessPolicy = VANILLA_RANDOM_ACCESS_POLICY,
): boolean => {
    if (!isValidUnlock(table, item, unlocks)) return false;
    // Chunked: random Skills rolls only land on skills the run's chunks can train.
    if (modeId === 'chunked' && table === TableType.SKILLS) return chunkedSkillRollable(item, unlocks);
    if (!usesActivityKeyReserves(modeId)) return true;
    // Chunked: a random boss, minigame, bank or guild counts only in a chunk the run owns.
    if (modeId === 'chunked') {
        if (table === TableType.BANKS) return chunkedBankOwned(item, unlocks);
        if (table === TableType.GUILDS || table === TableType.BOSSES || table === TableType.MINIGAMES) {
            return randomKeyActivityAccess(item, unlocks, modeId).eligible;
        }
        return true;
    }
    if (!policy.randomCosts.includes(randomCost)) return true;
    if (!policy.filteredTables.some(candidate => candidate === table)) return true;
    if (!policy.requiresTrackedHardGeography) return true;
    return randomKeyActivityAccess(item, unlocks, modeId).eligible;
};

/** Whether an Omni direct selection may be confirmed under the shared Vanilla policy. */
export const isOmniDirectUnlockAvailable = (
    table: TableType,
    item: string,
    unlocks: UnlockState,
    modeId: string,
    policy: VanillaRandomAccessPolicy = VANILLA_RANDOM_ACCESS_POLICY,
): boolean => {
    if (!usesActivityKeyReserves(modeId)) return true;
    if (!policy.filteredTables.some(candidate => candidate === table)) return true;
    if (!policy.requiresTrackedHardGeography || policy.omniDirect.allowsLocationIneligible) return true;
    return getActivityAccess(item, unlocks, modeId).eligible;
};

/** Draw from a non-empty random pool without touching RNG for an empty pool. */
export const pickRandomPoolEntry = <T>(pool: readonly T[], nextFloat: () => number): T | undefined => {
    if (pool.length === 0) return undefined;
    return pool[Math.floor(nextFloat() * pool.length)];
};

/**
 * A Chaos Key's draw: fate first picks one of the tables that still has an
 * eligible entry, each table equally likely, then one entry in that table.
 * So Skills and Equipment come up as often as Areas or Banks, however many
 * entries each holds. Tables with nothing eligible are skipped; an empty pool
 * draws nothing and never touches RNG. `draw(0)` picks the table, `draw(1)`
 * the entry.
 */
export const pickChaosEntry = <T extends { table: TableType }>(pool: readonly T[], draw: (index: number) => number): T | undefined => {
    const byTable = new Map<TableType, T[]>();
    for (const candidate of pool) {
        const entries = byTable.get(candidate.table);
        if (entries) entries.push(candidate);
        else byTable.set(candidate.table, [candidate]);
    }
    const table = pickRandomPoolEntry([...byTable.values()], () => draw(0));
    return table && pickRandomPoolEntry(table, () => draw(1));
};

/**
 * How a random spend picks from its pool. A Standard Key draws one entry of its
 * table. A Chaos Key picks a table first (pickChaosEntry), except on a seeded
 * run started before that rule (rngVersion below 3): those keep the old single
 * draw over every table's entries, so their seed replays the same fate.
 */
export const pickRandomUnlock = <T extends { table: TableType }>(
    pool: readonly T[],
    costType: 'key' | 'chaosKey',
    chaosTableFirst: boolean,
    nextFloat: (purpose: string, index?: number) => number,
): T | undefined => {
    if (costType === 'chaosKey' && chaosTableFirst) return pickChaosEntry(pool, index => nextFloat('chaos', index));
    return pickRandomPoolEntry(pool, () => nextFloat(costType === 'key' ? 'gacha' : 'chaos'));
};

/** Each table's pool; the Areas pool depends on which areas the run's mode frees. */
export const getPoolAndStateKey = (table: TableType, mode?: string, custom?: GameModeRules) => {
    switch (table) {
        case TableType.SKILLS: return { pool: SKILLS_LIST, stateKey: 'skill' };
        case TableType.EQUIPMENT: return { pool: EQUIPMENT_SLOTS, stateKey: 'equipment' };
        case TableType.REGIONS: return { pool: unlockableAreas(mode, custom), stateKey: 'region' };
        case TableType.MOBILITY: return { pool: MOBILITY_LIST, stateKey: 'mobility' };
        case TableType.ARCANA: return { pool: ARCANA_LIST, stateKey: 'arcana' };
        case TableType.POH: return { pool: ROLLABLE_POH_ITEMS, stateKey: 'housing' };
        case TableType.MERCHANTS: return { pool: MERCHANTS_LIST, stateKey: 'merchants' };
        case TableType.MINIGAMES: return { pool: MINIGAMES_LIST, stateKey: 'minigame' };
        case TableType.BOSSES: return { pool: BOSSES_LIST, stateKey: 'boss' };
        case TableType.STORAGE: return { pool: ROLLABLE_STORAGE_ITEMS, stateKey: 'storage' };
        case TableType.GUILDS: return { pool: GUILDS_LIST, stateKey: 'guild' };
        case TableType.FARMING_LAYERS: return { pool: FARMING_PATCH_LIST, stateKey: 'farming' };
        case TableType.SLAYER_UNLOCKS: return { pool: SLAYER_UNLOCKS_LIST, stateKey: 'slayerUnlocks' };
        case TableType.CHUNKS: return { pool: ALL_CHUNK_KEYS, stateKey: 'chunks' };
        case TableType.BANKS: return { pool: BANK_IDS, stateKey: 'banks' };
        default: return { pool: [], stateKey: '' };
    }
};

// Unlock cost is a flat 1 key for all content types
export const UNLOCK_COST = 1;
