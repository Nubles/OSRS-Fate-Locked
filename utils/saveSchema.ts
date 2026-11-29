import { CUSTOM_RULE_BOUNDS, resolveModeRules, type GameModeRules } from '../config/gameModes';
import { EQUIPMENT_TIER_MAX } from '../config/rules';
import { EQUIPMENT_SLOTS, SKILLS_LIST, RETIRED_BOSSES, RETIRED_MINIGAMES, RETIRED_POH_ITEMS, RETIRED_STORAGE_ITEMS } from '../data/items';
import { CHUNK_SKILL_FACTS } from '../data/chunkSkillNodes';
import { migrateAreaUnlocks } from './areaUnlockMigration';
import { migrateFreeHitpoints } from './hitpointsMigration';
import { mergedBankId, settleMergedBanks } from './bankUnlockMerges';
import { settleCanonicalAreaUnlocks } from '../data/areaMapPolicy';
import type { CollectionLogIdentity, FateCompensationState, FateMark, FateSite, GameState, PetCompensationState, LogEntry, PendingUnlock, RivalState, RuneProofProgress, SyncBaseline, SyncScores, UnlockState } from '../types';
import { captureCollectionLogIdentity } from '../services/CollectionLogSyncService';
import { TableType } from '../types';
import { getPoolAndStateKey } from './gameEngine';
import { CLOG_ID_MIGRATIONS, migrateClogIds } from './clogIdMigrations';
import { migrateCompletedTaskIds } from './taskIdMigrations';
import {
  isKnownVanillaBoss,
  normalizeBossStandardKeysAwarded,
  normalizeClueStandardKeysAwarded,
} from './vanillaKeyProgress';
import { isKnownVanillaMinigame, normalizeMinigameStandardKeysAwarded, vanillaBossKeyStage, vanillaMinigameKeyStage } from '../config/vanillaKeyEconomy';

import { calculateLegacyFateCompensation, LEGACY_FATE_COMPENSATION_ID } from './fateCompensation';
import { PET_COMPENSATION_ID, petCompensationOffer } from './petCompensation';
import { isPetId, PET_IDS } from '../data/petIds';
import { BARROWS_BROTHERS, BARROWS_ROLLS, CHUNK_EXPLORE_ROLLS, FATE_MARK_CLOUDED_ROLLS, FATE_MARK_CURSED_ROLLS, FATE_MARK_FORTUNATE_ROLLS, FATE_SEAL_BOON_FACTOR, FATE_SITE_COUNT, FATE_WAYSTONE_DRAWS, INVOCATION_ROLLS, INVOCATIONS, PACT_DEBT, PACT_ROLLS, SACRIFICE_USES_PER_RUN, TEARS_FAILS, WARD_COOLDOWN_ROLLS, type Invocation } from '../config/economy';
import { tidyRituals, type RitualState } from './ritualEffects';
import { FREE_RITUAL_IDS } from './achievementRewards';
import { CARTOGRAPHER_OFFER_SIZE } from './cartographerOffer';
import { FATE_MARKS, FATE_SITES } from './fateLand';
import { legacyRunSalt } from './seededRng';
import { MAX_HOPES } from './hopeKey';
import { migrateQuestCapeAchievementIds, migrateQuestCapeTitle } from './questCapeAchievement';
import { REGION_CHUNKS } from '../data/regionChunks';

/** The regions a Chunked run's seals name (utils/fateLand.ts). */
const REGION_NAMES: ReadonlySet<string> = new Set(Object.keys(REGION_CHUNKS));

/** Version 5 freezes the one-time pet offer and stores claimed pets and owed Keys. */
export const CURRENT_SAVE_VERSION = 5;
/**
 * The save version that introduced weighted Fate and stores its one-time
 * compensation offer. Fixed to that release: raising CURRENT_SAVE_VERSION
 * must never offer the compensation again to saves that already hold one.
 */
export const WEIGHTED_FATE_SAVE_VERSION = 4;
/** Start of the day weighted Fate shipped (2 Aug 2026, UTC). */
export const WEIGHTED_FATE_RELEASED_AT = Date.UTC(2026, 7, 2);
/** Only saves from before weighted Fate have their offer calculated on load. */
export const calculatesLegacyFateCompensation = (sourceVersion: number): boolean =>
  sourceVersion < WEIGHTED_FATE_SAVE_VERSION;
/**
 * The save version from which a new pet gives an Omni-Key and the run stores
 * its pet offer. Fixed to that release, as WEIGHTED_FATE_SAVE_VERSION is.
 */
export const PET_OMNI_SAVE_VERSION = 5;
/** Only saves from before pets gave an Omni-Key have their pet offer calculated on load. */
export const calculatesPetCompensation = (sourceVersion: number): boolean =>
  sourceVersion < PET_OMNI_SAVE_VERSION;
const MIN_SUPPORTED_SAVE_VERSION = 1;
export const MAX_SAVE_BYTES = 5 * 1024 * 1024;
/**
 * Written into every save this tracker stores or exports (gamePersistence's
 * serializeCurrent). Other apps share this tracker's address and storage, so a
 * save stamped with a different app is refused. Saves from before the stamp
 * have none and still load.
 */
export const SAVE_APP_ID = 'osrs-fate-locked';
export const MAX_HISTORY_ENTRIES = 100_000;
export const MAX_IDENTIFIER_ARRAY = 25_000;
export const MAX_COLLECTION_LOG_ENTRIES = 25_000;
export const MAX_USER_NOTES = 5_000;
export const MAX_NOTE_CHARS = 20_000;
/** The most free Rituals of Clarity the preview achievement build could grant (eight achievements, one each). */
export const LEGACY_FREE_CLARITY_MAX = 8;

/**
 * Keeps a run note within MAX_NOTE_CHARS. The note editor, the reducer and the
 * loader all go through this, so nothing the app writes is refused by its own
 * validator, and an older save that already holds a longer note keeps its text
 * up to the limit instead of failing to load. A cut never splits a surrogate pair.
 */
export const clampNoteText = (text: string): string => {
  if (text.length <= MAX_NOTE_CHARS) return text;
  let end = MAX_NOTE_CHARS;
  const last = text.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff) end -= 1;
  return text.slice(0, end);
};
export const MAX_IDENTIFIER_CHARS = 512;
export const MAX_HISTORY_DETAILS_CHARS = 20_000;
export const MAX_SEED_CHARS = 256;
export const MAX_COUNTER = 2_147_483_647;

export type SaveErrorCode =
  | 'too_large'
  | 'invalid_json'
  | 'invalid_root'
  | 'unsupported_version'
  | 'invalid_field'
  | 'invalid_number'
  | 'invalid_history'
  | 'invalid_unlocks'
  | 'decode_failed'
  | 'foreign_app';

export type SaveWarning = {
  code: 'migrated' | 'storage_warning';
  message: string;
};

export type SaveValidationResult =
  | { ok: true; state: GameState; sourceVersion: number; warnings: SaveWarning[] }
  | { ok: false; code: SaveErrorCode; message: string; path?: string };

type Failure = Extract<SaveValidationResult, { ok: false }>;
type Outcome<T> = { ok: true; value: T } | Failure;

const DANGEROUS_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const LOADOUT_SLOTS = new Set<string>(EQUIPMENT_SLOTS);
const own = (record: object, key: PropertyKey): boolean =>
  Object.prototype.hasOwnProperty.call(record, key);

const isPlainRecord = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

const messageFor = (code: SaveErrorCode, path?: string): string => {
  const suffix = path ? ` at ${path}` : '';
  switch (code) {
    case 'too_large': return 'Save data exceeds the allowed size.';
    case 'invalid_json': return 'Save data is not valid JSON.';
    case 'invalid_root': return 'Save data must be a plain object.';
    case 'unsupported_version': return 'This save version is not supported.';
    case 'invalid_number': return `Save data contains an invalid number${suffix}.`;
    case 'invalid_history': return `Save history is invalid${suffix}.`;
    case 'invalid_unlocks': return `Save unlock data is invalid${suffix}.`;
    case 'decode_failed': return 'Save data could not be decoded.';
    case 'foreign_app': return 'This save was made by a different app, not the OSRS Fate Locked tracker.';
    default: return `Save data contains an invalid field${suffix}.`;
  }
};

const invalid = (code: SaveErrorCode, path?: string): Failure => ({
  ok: false,
  code,
  message: messageFor(code, path),
  ...(path ? { path } : {}),
});

const pathOf = (base: string, key: string): string => base ? `${base}.${key}` : key;

const readOwn = (record: Record<string, unknown>, key: string): unknown =>
  Object.getOwnPropertyDescriptor(record, key)?.value;

const inspectRecord = (
  value: unknown,
  allowed: ReadonlySet<string> | null,
  code: SaveErrorCode,
  path: string,
): Outcome<Record<string, unknown>> => {
  if (!isPlainRecord(value)) return invalid(code, path || undefined);
  if (Object.getOwnPropertySymbols(value).length > 0) return invalid('invalid_field', path || undefined);
  for (const key of Object.getOwnPropertyNames(value)) {
    const fieldPath = pathOf(path, key);
    if (DANGEROUS_KEYS.has(key)) return invalid('invalid_field', fieldPath);
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor?.enumerable || !('value' in descriptor)) return invalid(code, fieldPath);
    if (allowed && !allowed.has(key)) return invalid(code, fieldPath);
  }
  return { ok: true, value };
};

const inspectArray = (
  value: unknown,
  code: SaveErrorCode,
  path: string,
  limit: number,
): Outcome<unknown[]> => {
  if (!Array.isArray(value)) return invalid(code, path);
  if (value.length > limit) return invalid(code, path);
  if (Object.getOwnPropertySymbols(value).length > 0) return invalid('invalid_field', path);
  for (const name of Object.getOwnPropertyNames(value)) {
    if (name === 'length') continue;
    if (DANGEROUS_KEYS.has(name)) return invalid('invalid_field', pathOf(path, name));
    if (!/^(0|[1-9]\d*)$/.test(name) || Number(name) >= value.length) {
      return invalid(code, pathOf(path, name));
    }
    const descriptor = Object.getOwnPropertyDescriptor(value, name);
    if (!descriptor?.enumerable || !('value' in descriptor)) return invalid(code, `${path}[${name}]`);
  }
  for (let index = 0; index < value.length; index += 1) {
    if (!own(value, index)) return invalid(code, `${path}[${index}]`);
  }
  return { ok: true, value };
};

const stringValue = (
  value: unknown,
  path: string,
  max: number,
  code: SaveErrorCode = 'invalid_field',
): Outcome<string> => typeof value === 'string' && value.length <= max
  ? { ok: true, value }
  : invalid(code, path);

const booleanValue = (value: unknown, path: string): Outcome<boolean> =>
  typeof value === 'boolean' ? { ok: true, value } : invalid('invalid_field', path);

const boundedInteger = (
  value: unknown,
  path: string,
  min: number,
  max: number,
  code: SaveErrorCode = 'invalid_number',
): Outcome<number> => typeof value === 'number'
  && Number.isSafeInteger(value)
  && value >= min
  && value <= max
  ? { ok: true, value }
  : invalid(code, path);

const boundedFinite = (
  value: unknown,
  path: string,
  min: number,
  max: number,
  code: SaveErrorCode = 'invalid_number',
): Outcome<number> => typeof value === 'number'
  && Number.isFinite(value)
  && value >= min
  && value <= max
  ? { ok: true, value }
  : invalid(code, path);

const identifierArray = (
  value: unknown,
  path: string,
  code: SaveErrorCode,
): Outcome<string[]> => {
  const inspected = inspectArray(value, code, path, MAX_IDENTIFIER_ARRAY);
  if (inspected.ok === false) return inspected;
  const out: string[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < inspected.value.length; index += 1) {
    const item = stringValue(inspected.value[index], `${path}[${index}]`, MAX_IDENTIFIER_CHARS, code);
    if (item.ok === false) return item;
    if (!seen.has(item.value)) {
      seen.add(item.value);
      out.push(item.value);
    }
  }
  return { ok: true, value: out };
};

const readPreferred = (
  input: Record<string, unknown>,
  defaults: Record<string, unknown>,
  key: string,
): { present: boolean; value: unknown } => {
  if (own(input, key)) return { present: true, value: readOwn(input, key) };
  if (own(defaults, key)) return { present: true, value: readOwn(defaults, key) };
  return { present: false, value: undefined };
};

const dynamicRecord = (
  value: unknown,
  code: SaveErrorCode,
  path: string,
  maxEntries: number,
): Outcome<Record<string, unknown>> => {
  const inspected = inspectRecord(value, null, code, path);
  if (inspected.ok === false) return inspected;
  const keys = Object.getOwnPropertyNames(inspected.value);
  if (keys.length > maxEntries) return invalid(code, path);
  for (const key of keys) {
    const checked = stringValue(key, pathOf(path, key), MAX_IDENTIFIER_CHARS, code);
    if (checked.ok === false) return checked;
  }
  return inspected;
};

const mergeBoundedIntegerRecord = (
  defaults: unknown,
  input: unknown,
  path: string,
  min: number,
  max: number,
  requireDefaultKeys = false,
): Outcome<Record<string, number>> => {
  const base = dynamicRecord(defaults, 'invalid_unlocks', path, MAX_IDENTIFIER_ARRAY);
  if (base.ok === false) return base;
  const overlay = input === undefined
    ? { ok: true as const, value: Object.create(null) as Record<string, unknown> }
    : dynamicRecord(input, 'invalid_unlocks', path, MAX_IDENTIFIER_ARRAY);
  if (overlay.ok === false) return overlay;
  const keys = new Set([
    ...Object.getOwnPropertyNames(base.value),
    ...Object.getOwnPropertyNames(overlay.value),
  ]);
  if (keys.size > MAX_IDENTIFIER_ARRAY) return invalid('invalid_unlocks', path);
  const out: Record<string, number> = {};
  for (const key of keys) {
    const source = own(overlay.value, key) ? overlay.value : base.value;
    const value = boundedInteger(readOwn(source, key), pathOf(path, key), min, max);
    if (value.ok === false) return value;
    out[key] = value.value;
  }
  if (requireDefaultKeys) {
    for (const key of Object.getOwnPropertyNames(base.value)) {
      if (!own(overlay.value, key)) return invalid('invalid_unlocks', pathOf(path, key));
    }
  }
  return { ok: true, value: out };
};

const mergeCollectionLog = (
  defaults: unknown,
  input: unknown,
  savedIdentity?: CollectionLogIdentity,
): Outcome<{ value: Record<number, number>; migrated: boolean; identity?: CollectionLogIdentity }> => {
  const path = 'unlocks.collectionLog';
  const base = dynamicRecord(defaults, 'invalid_unlocks', path, MAX_COLLECTION_LOG_ENTRIES);
  if (base.ok === false) return base;
  const overlay = input === undefined
    ? { ok: true as const, value: Object.create(null) as Record<string, unknown> }
    : dynamicRecord(input, 'invalid_unlocks', path, MAX_COLLECTION_LOG_ENTRIES);
  if (overlay.ok === false) return overlay;
  const keys = new Set([
    ...Object.getOwnPropertyNames(base.value),
    ...Object.getOwnPropertyNames(overlay.value),
  ]);
  if (keys.size > MAX_COLLECTION_LOG_ENTRIES) return invalid('invalid_unlocks', path);
  const validated: Record<number, number> = {};
  for (const key of keys) {
    const itemId = Number(key);
    if (!Number.isSafeInteger(itemId) || itemId < 0 || itemId > MAX_COUNTER || String(itemId) !== key) {
      return invalid('invalid_unlocks', pathOf(path, key));
    }
    const source = own(overlay.value, key) ? overlay.value : base.value;
    const count = boundedInteger(readOwn(source, key), pathOf(path, key), 0, MAX_COUNTER);
    if (count.ok === false) return count;
    validated[itemId] = count.value;
  }
  // Review raw IDs before a static migration can discard the historical cache key.
  // Known aliases are compared against their intended target; conflicting evidence
  // and an existing quarantine always preserve the original count and identity.
  const identity = savedIdentity ?? captureCollectionLogIdentity(validated, CLOG_ID_MIGRATIONS);
  const blockedIds = new Set(identity?.quarantinedIds);
  const retained: Record<number, number> = {};
  const eligible: Record<number, number> = {};
  for (const [rawId, count] of Object.entries(validated)) {
    const id = Number(rawId);
    const target = CLOG_ID_MIGRATIONS[id];
    if (blockedIds.has(id) || (target !== undefined && (blockedIds.has(target) || identity === undefined))) {
      retained[id] = count;
      if (identity !== undefined) blockedIds.add(id);
    } else {
      eligible[id] = count;
    }
  }
  const migratedValue = { ...migrateClogIds(eligible), ...retained };
  const reviewedIdentity = identity === undefined ? undefined
    : { version: 1 as const, quarantinedIds: [...blockedIds].sort((a, b) => a - b) };
  const migrated = Object.getOwnPropertyNames(validated).some(key => !own(migratedValue, key))
    || Object.getOwnPropertyNames(migratedValue).some(key => validated[Number(key)] !== migratedValue[Number(key)]);
  return { ok: true, value: { value: migratedValue, migrated, identity: reviewedIdentity } };
};

const UNLOCK_ARRAY_KEYS = [
  'regions', 'chunks', 'mobility', 'arcana', 'housing', 'merchants', 'minigames',
  'bosses', 'storage', 'guilds', 'farming', 'slayerUnlocks', 'banks', 'quests',
  'diaries', 'cas', 'completedTasks',
] as const;

const CURRENT_UNLOCK_KEYS = new Set([
  'equipment', 'skills', 'levels', ...UNLOCK_ARRAY_KEYS, 'collectionLog',
]);

/**
 * What a saved reveal may cost: 1 Key or 1 Chaos Key, or nothing for Chunked's
 * free fate draws (Fate's Mercy draws a chunk, a skill tier, or the patch type
 * or guild a skill needs to train; a Breakthrough a skill tier). Saves from
 * before the free draws stored Mercy as 1 Key; those stay valid.
 */
const MERCY_TABLES: readonly unknown[] = [TableType.CHUNKS, TableType.SKILLS, TableType.FARMING_LAYERS, TableType.GUILDS, TableType.MERCHANTS, TableType.EQUIPMENT];
const pendingUnlockCostValid = (costType: unknown, cost: unknown, table: unknown): boolean =>
  ((costType === 'key' || costType === 'chaosKey') && cost === 1)
  || (costType === 'mercy' && cost === 0 && MERCY_TABLES.includes(table))
  || (costType === 'breakthrough' && cost === 0 && table === TableType.SKILLS);

const normalizeUnlocks = (
  value: unknown,
  defaults: UnlockState,
  sourceVersion: number,
  regularKeyRefundCapacity: number,
  collectionLogIdentity?: CollectionLogIdentity,
): Outcome<{ value: UnlockState; migrated: boolean; regularKeyRefunds: number; collectionLogIdentity?: CollectionLogIdentity }> => {
  const allowed = new Set(CURRENT_UNLOCK_KEYS);
  if (sourceVersion === 0) {
    allowed.add('power');
    allowed.add('poh');
  }
  const inspected = inspectRecord(value, allowed, 'invalid_unlocks', 'unlocks');
  if (inspected.ok === false) return inspected;
  if (sourceVersion >= 3) {
    for (const key of CURRENT_UNLOCK_KEYS) {
      if (!own(inspected.value, key)) {
        return invalid('invalid_unlocks', `unlocks.${key}`);
      }
    }
  }
  const defaultRecord = defaults as unknown as Record<string, unknown>;
  const equipment = mergeBoundedIntegerRecord(
    readOwn(defaultRecord, 'equipment'),
    own(inspected.value, 'equipment') ? readOwn(inspected.value, 'equipment') : undefined,
    'unlocks.equipment',
    0,
    EQUIPMENT_TIER_MAX,
    sourceVersion >= 3,
  );
  if (equipment.ok === false) return equipment;
  const skills = mergeBoundedIntegerRecord(
    readOwn(defaultRecord, 'skills'),
    own(inspected.value, 'skills') ? readOwn(inspected.value, 'skills') : undefined,
    'unlocks.skills',
    0,
    10,
    sourceVersion >= 3,
  );
  if (skills.ok === false) return skills;
  const levels = mergeBoundedIntegerRecord(
    readOwn(defaultRecord, 'levels'),
    own(inspected.value, 'levels') ? readOwn(inspected.value, 'levels') : undefined,
    'unlocks.levels',
    1,
    99,
    sourceVersion >= 3,
  );
  if (levels.ok === false) return levels;

  const arrays: Record<string, string[]> = {};
  let migrated = sourceVersion === 0;
  for (const key of UNLOCK_ARRAY_KEYS) {
    const selected = own(inspected.value, key)
      ? readOwn(inspected.value, key)
      : readOwn(defaultRecord, key);
    const normalized = identifierArray(selected, `unlocks.${key}`, 'invalid_unlocks');
    if (normalized.ok === false) return normalized;
    arrays[key] = normalized.value;
  }
  const settledRegions = settleCanonicalAreaUnlocks(arrays.regions, regularKeyRefundCapacity);
  arrays.regions = settledRegions.regions;
  migrated ||= settledRegions.migrated;
  const settledBanks = settleMergedBanks(arrays.banks, regularKeyRefundCapacity - settledRegions.duplicateAliasRefunds);
  arrays.banks = settledBanks.banks;
  migrated ||= settledBanks.migrated;

  if (sourceVersion === 0 && own(inspected.value, 'power')) {
    const power = identifierArray(readOwn(inspected.value, 'power'), 'unlocks.power', 'invalid_unlocks');
    if (power.ok === false) return power;
    const seen = new Set(arrays.arcana);
    for (const id of power.value) if (!seen.has(id)) {
      seen.add(id);
      arrays.arcana.push(id);
    }
  }
  if (sourceVersion === 0 && own(inspected.value, 'poh')) {
    const poh = identifierArray(readOwn(inspected.value, 'poh'), 'unlocks.poh', 'invalid_unlocks');
    if (poh.ok === false) return poh;
    const seen = new Set(arrays.housing);
    for (const id of poh.value) if (!seen.has(id)) {
      seen.add(id);
      arrays.housing.push(id);
    }
  }
  const beforeTaskMigration = arrays.completedTasks;
  arrays.completedTasks = migrateCompletedTaskIds(beforeTaskMigration);
  if (arrays.completedTasks.length !== beforeTaskMigration.length
    || arrays.completedTasks.some((id, index) => id !== beforeTaskMigration[index])) migrated = true;

  const collection = mergeCollectionLog(
    readOwn(defaultRecord, 'collectionLog'),
    own(inspected.value, 'collectionLog') ? readOwn(inspected.value, 'collectionLog') : undefined,
    collectionLogIdentity,
  );
  if (collection.ok === false) return collection;
  migrated ||= collection.value.migrated;

  const unlocks: UnlockState = {
    equipment: equipment.value,
    skills: skills.value,
    levels: levels.value,
    regions: arrays.regions,
    chunks: arrays.chunks,
    mobility: arrays.mobility,
    arcana: arrays.arcana,
    housing: arrays.housing,
    merchants: arrays.merchants,
    minigames: arrays.minigames,
    bosses: arrays.bosses,
    storage: arrays.storage,
    guilds: arrays.guilds,
    farming: arrays.farming,
    slayerUnlocks: arrays.slayerUnlocks,
    banks: arrays.banks,
    quests: arrays.quests,
    diaries: arrays.diaries,
    cas: arrays.cas,
    completedTasks: arrays.completedTasks,
    collectionLog: collection.value.value,
  };
  return {
    ok: true,
    value: {
      value: unlocks,
      migrated,
      regularKeyRefunds: settledRegions.duplicateAliasRefunds + settledBanks.refunds,
      collectionLogIdentity: collection.value.identity,
    },
  };
};


const HISTORY_KEYS = new Set([
  'id', 'timestamp', 'type', 'source', 'result', 'rollValue', 'baseThreshold', 'threshold',
  'message', 'details', 'meta', 'prevHash', 'hash',
]);
const HISTORY_TYPES = new Set([
  'UNLOCK', 'PITY', 'ALTAR', 'ROLL_SUCCESS', 'ROLL_FAIL', 'ROLL_OMNI',
  'LEVEL_UP', 'XTREME_MILESTONE', 'COMPENSATION', 'PET', 'ACHIEVEMENT', 'FATE',
]);
const HISTORY_RESULTS = new Set(['SUCCESS', 'FAIL']);
const MAX_METADATA_DEPTH = 16;

const cloneMetadata = (
  value: unknown,
  path: string,
  depth: number,
  visiting: Set<object>,
): Outcome<unknown> => {
  if (value === null || typeof value === 'boolean') return { ok: true, value };
  if (typeof value === 'string') {
    return stringValue(value, path, MAX_HISTORY_DETAILS_CHARS, 'invalid_history');
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) && Math.abs(value) <= MAX_COUNTER
      ? { ok: true, value }
      : invalid('invalid_history', path);
  }
  if (depth > MAX_METADATA_DEPTH) return invalid('invalid_history', path);
  if (typeof value !== 'object') return invalid('invalid_history', path);
  if (visiting.has(value)) return invalid('invalid_history', path);
  visiting.add(value);
  if (Array.isArray(value)) {
    const inspected = inspectArray(value, 'invalid_history', path, MAX_IDENTIFIER_ARRAY);
    if (inspected.ok === false) {
      visiting.delete(value);
      return inspected;
    }
    const out: unknown[] = [];
    for (let index = 0; index < inspected.value.length; index += 1) {
      const item = cloneMetadata(inspected.value[index], `${path}[${index}]`, depth + 1, visiting);
      if (item.ok === false) {
        visiting.delete(value);
        return item;
      }
      out.push(item.value);
    }
    visiting.delete(value);
    return { ok: true, value: out };
  }
  const inspected = inspectRecord(value, null, 'invalid_history', path);
  if (inspected.ok === false) {
    visiting.delete(value);
    return inspected;
  }
  const keys = Object.getOwnPropertyNames(inspected.value);
  if (keys.length > MAX_IDENTIFIER_ARRAY) {
    visiting.delete(value);
    return invalid('invalid_history', path);
  }
  const out: Record<string, unknown> = {};
  for (const key of keys) {
    const keyCheck = stringValue(key, pathOf(path, key), MAX_IDENTIFIER_CHARS, 'invalid_history');
    if (keyCheck.ok === false) {
      visiting.delete(value);
      return keyCheck;
    }
    const item = cloneMetadata(readOwn(inspected.value, key), pathOf(path, key), depth + 1, visiting);
    if (item.ok === false) {
      visiting.delete(value);
      return item;
    }
    out[key] = item.value;
  }
  visiting.delete(value);
  return { ok: true, value: out };
};

const normalizeHistoryEntry = (value: unknown, index: number): Outcome<LogEntry> => {
  const path = `history[${index}]`;
  const inspected = inspectRecord(value, HISTORY_KEYS, 'invalid_history', path);
  if (inspected.ok === false) return inspected;
  for (const required of ['id', 'timestamp', 'type', 'message']) {
    if (!own(inspected.value, required)) return invalid('invalid_history', pathOf(path, required));
  }
  const id = stringValue(readOwn(inspected.value, 'id'), `${path}.id`, MAX_IDENTIFIER_CHARS, 'invalid_history');
  if (id.ok === false) return id;
  const timestamp = boundedInteger(
    readOwn(inspected.value, 'timestamp'),
    `${path}.timestamp`,
    0,
    Number.MAX_SAFE_INTEGER,
    'invalid_history',
  );
  if (timestamp.ok === false) return timestamp;
  const rawType = readOwn(inspected.value, 'type');
  if (typeof rawType !== 'string' || !HISTORY_TYPES.has(rawType)) return invalid('invalid_history', `${path}.type`);
  const message = stringValue(readOwn(inspected.value, 'message'), `${path}.message`, MAX_HISTORY_DETAILS_CHARS, 'invalid_history');
  if (message.ok === false) return message;
  const entry: LogEntry = {
    id: id.value,
    timestamp: timestamp.value,
    type: rawType as LogEntry['type'],
    message: message.value,
  };
  for (const key of ['source', 'details', 'prevHash', 'hash'] as const) {
    if (!own(inspected.value, key)) continue;
    const max = key === 'details' ? MAX_HISTORY_DETAILS_CHARS : MAX_IDENTIFIER_CHARS;
    const text = stringValue(readOwn(inspected.value, key), `${path}.${key}`, max, 'invalid_history');
    if (text.ok === false) return text;
    entry[key] = text.value;
  }
  if (own(inspected.value, 'result')) {
    const result = readOwn(inspected.value, 'result');
    if (typeof result !== 'string' || !HISTORY_RESULTS.has(result)) return invalid('invalid_history', `${path}.result`);
    entry.result = result as LogEntry['result'];
  }
  for (const key of ['rollValue', 'baseThreshold', 'threshold'] as const) {
    if (!own(inspected.value, key)) continue;
    const number = boundedFinite(readOwn(inspected.value, key), `${path}.${key}`, 0, MAX_COUNTER, 'invalid_history');
    if (number.ok === false) return number;
    entry[key] = number.value;
  }
  if (own(inspected.value, 'meta')) {
    const meta = cloneMetadata(readOwn(inspected.value, 'meta'), `${path}.meta`, 0, new Set<object>());
    if (meta.ok === false) return meta;
    if (!isPlainRecord(meta.value)) return invalid('invalid_history', `${path}.meta`);
    entry.meta = meta.value;
  }
  return { ok: true, value: entry };
};

const normalizeHistory = (value: unknown): Outcome<LogEntry[]> => {
  const inspected = inspectArray(value, 'invalid_history', 'history', MAX_HISTORY_ENTRIES);
  if (inspected.ok === false) return inspected;
  const out: LogEntry[] = new Array(inspected.value.length);
  for (let index = 0; index < inspected.value.length; index += 1) {
    const entry = normalizeHistoryEntry(inspected.value[index], index);
    if (entry.ok === false) return entry;
    out[index] = entry.value;
  }
  return { ok: true, value: out };
};

const normalizeNotes = (value: unknown): Outcome<Record<string, string>> => {
  const inspected = dynamicRecord(value, 'invalid_field', 'userNotes', MAX_USER_NOTES);
  if (inspected.ok === false) return inspected;
  const out: Record<string, string> = {};
  for (const key of Object.getOwnPropertyNames(inspected.value)) {
    const raw = readOwn(inspected.value, key);
    if (typeof raw !== 'string') return invalid('invalid_field', pathOf('userNotes', key));
    out[key] = clampNoteText(raw);
  }
  return { ok: true, value: out };
};

const normalizeLoadout = (value: unknown): Outcome<Record<string, number>> => {
  const inspected = dynamicRecord(value, 'invalid_field', 'loadout', MAX_IDENTIFIER_ARRAY);
  if (inspected.ok === false) return inspected;
  const out: Record<string, number> = {};
  for (const key of Object.getOwnPropertyNames(inspected.value)) {
    if (!LOADOUT_SLOTS.has(key)) return invalid('invalid_field', pathOf('loadout', key));
    const itemId = boundedInteger(readOwn(inspected.value, key), pathOf('loadout', key), 0, MAX_COUNTER);
    if (itemId.ok === false) return itemId;
    out[key] = itemId.value;
  }
  return { ok: true, value: out };
};


const CUSTOM_MODE_KEYS = new Set([
  'pityEnabled', 'pityThreshold', 'omniChanceBase', 'ritualCostMultiplier',
  'regionModifiers', 'startArea', 'chunkGranularity', 'bankLocks',
]);

const normalizeCustomMode = (value: unknown): Outcome<GameModeRules> => {
  const inspected = inspectRecord(value, CUSTOM_MODE_KEYS, 'invalid_field', 'customMode');
  if (inspected.ok === false) return inspected;
  for (const required of [
    'pityEnabled', 'pityThreshold', 'omniChanceBase', 'ritualCostMultiplier', 'regionModifiers',
  ]) {
    if (!own(inspected.value, required)) return invalid('invalid_field', `customMode.${required}`);
  }
  const pityEnabled = booleanValue(readOwn(inspected.value, 'pityEnabled'), 'customMode.pityEnabled');
  if (pityEnabled.ok === false) return pityEnabled;
  const pityThreshold = boundedInteger(readOwn(inspected.value, 'pityThreshold'), 'customMode.pityThreshold', CUSTOM_RULE_BOUNDS.pityThreshold.min, CUSTOM_RULE_BOUNDS.pityThreshold.max);
  if (pityThreshold.ok === false) return pityThreshold;
  const omniChanceBase = boundedFinite(readOwn(inspected.value, 'omniChanceBase'), 'customMode.omniChanceBase', CUSTOM_RULE_BOUNDS.omniChanceBase.min, CUSTOM_RULE_BOUNDS.omniChanceBase.max);
  if (omniChanceBase.ok === false) return omniChanceBase;
  const ritualCostMultiplier = boundedFinite(readOwn(inspected.value, 'ritualCostMultiplier'), 'customMode.ritualCostMultiplier', CUSTOM_RULE_BOUNDS.ritualCostMultiplier.min, CUSTOM_RULE_BOUNDS.ritualCostMultiplier.max);
  if (ritualCostMultiplier.ok === false) return ritualCostMultiplier;
  const regionModifiers = booleanValue(readOwn(inspected.value, 'regionModifiers'), 'customMode.regionModifiers');
  if (regionModifiers.ok === false) return regionModifiers;
  const out: GameModeRules = {
    pityEnabled: pityEnabled.value,
    pityThreshold: pityThreshold.value,
    omniChanceBase: omniChanceBase.value,
    ritualCostMultiplier: ritualCostMultiplier.value,
    regionModifiers: regionModifiers.value,
  };
  if (own(inspected.value, 'startArea')) {
    const startArea = readOwn(inspected.value, 'startArea');
    if (startArea !== 'misthalin' && startArea !== 'lumbridge' && startArea !== 'none') {
      return invalid('invalid_field', 'customMode.startArea');
    }
    out.startArea = startArea;
  }
  for (const key of ['chunkGranularity', 'bankLocks'] as const) {
    if (!own(inspected.value, key)) continue;
    const checked = booleanValue(readOwn(inspected.value, key), `customMode.${key}`);
    if (checked.ok === false) return checked;
    out[key] = checked.value;
  }
  return { ok: true, value: out };
};

const RIVAL_KEYS = new Set([
  'mode', 'personaId', 'name', 'emoji', 'keysPerDay', 'seed', 'startedAt',
  'lastSeenLead', 'friendPct', 'friendName',
]);

const normalizeRival = (value: unknown): Outcome<RivalState> => {
  const inspected = inspectRecord(value, RIVAL_KEYS, 'invalid_field', 'rival');
  if (inspected.ok === false) return inspected;
  for (const required of ['mode', 'personaId', 'name', 'emoji', 'keysPerDay', 'seed', 'startedAt']) {
    if (!own(inspected.value, required)) return invalid('invalid_field', `rival.${required}`);
  }
  const mode = readOwn(inspected.value, 'mode');
  if (mode !== 'sim' && mode !== 'friend') return invalid('invalid_field', 'rival.mode');
  const personaId = stringValue(readOwn(inspected.value, 'personaId'), 'rival.personaId', MAX_IDENTIFIER_CHARS);
  if (personaId.ok === false) return personaId;
  const name = stringValue(readOwn(inspected.value, 'name'), 'rival.name', MAX_IDENTIFIER_CHARS);
  if (name.ok === false) return name;
  const emoji = stringValue(readOwn(inspected.value, 'emoji'), 'rival.emoji', MAX_IDENTIFIER_CHARS);
  if (emoji.ok === false) return emoji;
  const keysPerDay = boundedFinite(readOwn(inspected.value, 'keysPerDay'), 'rival.keysPerDay', 0, MAX_COUNTER);
  if (keysPerDay.ok === false) return keysPerDay;
  const seed = boundedInteger(readOwn(inspected.value, 'seed'), 'rival.seed', 0, MAX_COUNTER);
  if (seed.ok === false) return seed;
  const startedAt = boundedInteger(readOwn(inspected.value, 'startedAt'), 'rival.startedAt', 0, Number.MAX_SAFE_INTEGER);
  if (startedAt.ok === false) return startedAt;
  const out: RivalState = {
    mode,
    personaId: personaId.value,
    name: name.value,
    emoji: emoji.value,
    keysPerDay: keysPerDay.value,
    seed: seed.value,
    startedAt: startedAt.value,
  };
  if (own(inspected.value, 'lastSeenLead')) {
    const lastSeenLead = boundedFinite(readOwn(inspected.value, 'lastSeenLead'), 'rival.lastSeenLead', -MAX_COUNTER, MAX_COUNTER);
    if (lastSeenLead.ok === false) return lastSeenLead;
    out.lastSeenLead = lastSeenLead.value;
  }
  if (own(inspected.value, 'friendPct')) {
    const friendPct = boundedFinite(readOwn(inspected.value, 'friendPct'), 'rival.friendPct', 0, 100);
    if (friendPct.ok === false) return friendPct;
    out.friendPct = friendPct.value;
  }
  if (own(inspected.value, 'friendName')) {
    const friendName = stringValue(readOwn(inspected.value, 'friendName'), 'rival.friendName', MAX_IDENTIFIER_CHARS);
    if (friendName.ok === false) return friendName;
    out.friendName = friendName.value;
  }
  return { ok: true, value: out };
};


const FATE_COMPENSATION_KEYS = new Set([
  'releaseId', 'status', 'chaosKeys', 'pityKeys', 'fatePoints', 'choice',
]);
const FATE_COMPENSATION_STATUSES = new Set([
  'pending', 'not_eligible', 'none', 'chaos', 'full',
]);
const FATE_COMPENSATION_CHOICES = new Set(['none', 'chaos', 'full']);
const PET_COMPENSATION_KEYS = new Set(['releaseId', 'status', 'keyOnlyPets', 'omniPets']);
const PET_COMPENSATION_STATUSES = new Set(['pending', 'not_eligible', 'owe', 'gamble', 'free']);

const normalizePetCompensation = (value: unknown): Outcome<PetCompensationState> => {
  const path = 'petCompensation';
  const inspected = inspectRecord(value, PET_COMPENSATION_KEYS, 'invalid_field', path);
  if (inspected.ok === false) return inspected;
  for (const required of PET_COMPENSATION_KEYS) {
    if (!own(inspected.value, required)) return invalid('invalid_field', pathOf(path, required));
  }
  if (readOwn(inspected.value, 'releaseId') !== PET_COMPENSATION_ID) {
    return invalid('invalid_field', `${path}.releaseId`);
  }
  const status = readOwn(inspected.value, 'status');
  if (typeof status !== 'string' || !PET_COMPENSATION_STATUSES.has(status)) {
    return invalid('invalid_field', `${path}.status`);
  }
  const keyOnlyPets = boundedInteger(
    readOwn(inspected.value, 'keyOnlyPets'), `${path}.keyOnlyPets`, 0, MAX_COUNTER,
  );
  if (keyOnlyPets.ok === false) return keyOnlyPets;
  const omniPets = boundedInteger(
    readOwn(inspected.value, 'omniPets'), `${path}.omniPets`, 0, MAX_COUNTER,
  );
  if (omniPets.ok === false) return omniPets;
  return {
    ok: true,
    value: {
      releaseId: PET_COMPENSATION_ID,
      status: status as PetCompensationState['status'],
      keyOnlyPets: keyOnlyPets.value,
      omniPets: omniPets.value,
    },
  };
};

/** Settled achievement ids: short strings, each once. Unknown ids stay, for saves from a newer version. */
const MAX_ACHIEVEMENT_IDS = 2_000;
const normalizeAchievementsClaimed = (value: unknown): Outcome<string[]> => {
  if (!Array.isArray(value) || value.length > MAX_ACHIEVEMENT_IDS) return invalid('invalid_field', 'achievementsClaimed');
  const seen = new Set<string>();
  for (const id of value) {
    if (typeof id !== 'string' || id.length === 0 || id.length > MAX_IDENTIFIER_CHARS) {
      return invalid('invalid_field', 'achievementsClaimed');
    }
    seen.add(id);
  }
  return { ok: true, value: [...seen] };
};

const RITUAL_KEYS = new Set(['ward', 'wardCooldown', 'tearsFailsLeft', 'tearsSpent', 'pactRollsLeft', 'pactDebt', 'invocations', 'barrows', 'sacrificesUsed', 'cursedRollsLeft', 'fortunateRollsLeft', 'cloudedRollsLeft']);

/** The newer Void Altar rituals still running: each field bounded by what the rituals can set. */
const normalizeRituals = (value: unknown): Outcome<RitualState | undefined> => {
  const path = 'rituals';
  const inspected = inspectRecord(value, RITUAL_KEYS, 'invalid_field', path);
  if (inspected.ok === false) return inspected;
  const raw = inspected.value;
  const out: RitualState = {};
  for (const key of ['ward', 'tearsSpent'] as const) {
    if (!own(raw, key)) continue;
    const checked = booleanValue(readOwn(raw, key), `${path}.${key}`);
    if (checked.ok === false) return checked;
    out[key] = checked.value;
  }
  for (const [key, max] of [['tearsFailsLeft', TEARS_FAILS], ['pactRollsLeft', PACT_ROLLS], ['pactDebt', PACT_DEBT], ['sacrificesUsed', SACRIFICE_USES_PER_RUN], ['wardCooldown', WARD_COOLDOWN_ROLLS], ['cursedRollsLeft', FATE_MARK_CURSED_ROLLS], ['fortunateRollsLeft', FATE_MARK_FORTUNATE_ROLLS * FATE_SEAL_BOON_FACTOR], ['cloudedRollsLeft', FATE_MARK_CLOUDED_ROLLS]] as const) {
    if (!own(raw, key)) continue;
    const checked = boundedInteger(readOwn(raw, key), `${path}.${key}`, 0, max);
    if (checked.ok === false) return checked;
    out[key] = checked.value;
  }
  if (own(raw, 'invocations')) {
    const sub = inspectRecord(readOwn(raw, 'invocations'), new Set(['ids', 'rollsLeft']), 'invalid_field', `${path}.invocations`);
    if (sub.ok === false) return sub;
    const ids = inspectArray(readOwn(sub.value, 'ids'), 'invalid_field', `${path}.invocations.ids`, INVOCATIONS.length);
    if (ids.ok === false) return ids;
    if (ids.value.length === 0 || new Set(ids.value).size !== ids.value.length
      || !ids.value.every(id => INVOCATIONS.some(i => i.id === id))) return invalid('invalid_field', `${path}.invocations.ids`);
    const left = boundedInteger(readOwn(sub.value, 'rollsLeft'), `${path}.invocations.rollsLeft`, 0, INVOCATION_ROLLS);
    if (left.ok === false) return left;
    out.invocations = { ids: ids.value as Invocation['id'][], rollsLeft: left.value };
  }
  if (own(raw, 'barrows')) {
    const sub = inspectRecord(readOwn(raw, 'barrows'), new Set(['brother', 'rollsLeft', 'failed', 'fateCost']), 'invalid_field', `${path}.barrows`);
    if (sub.ok === false) return sub;
    const brother = BARROWS_BROTHERS.find(b => b.id === readOwn(sub.value, 'brother'));
    if (!brother) return invalid('invalid_field', `${path}.barrows.brother`);
    const left = boundedInteger(readOwn(sub.value, 'rollsLeft'), `${path}.barrows.rollsLeft`, 0, BARROWS_ROLLS);
    if (left.ok === false) return left;
    const failed = boundedInteger(readOwn(sub.value, 'failed'), `${path}.barrows.failed`, 0, BARROWS_ROLLS);
    if (failed.ok === false) return failed;
    const fateCost = boundedInteger(readOwn(sub.value, 'fateCost'), `${path}.barrows.fateCost`, 0, MAX_COUNTER);
    if (fateCost.ok === false) return fateCost;
    out.barrows = { brother: brother.id, rollsLeft: left.value, failed: failed.value, fateCost: fateCost.value };
  }
  return { ok: true, value: tidyRituals(out) };
};

/** Claimed pets: known pet ids, each once. */
const normalizePetsClaimed = (value: unknown): Outcome<number[]> => {
  if (!Array.isArray(value) || value.length > PET_IDS.length) return invalid('invalid_field', 'petsClaimed');
  const seen = new Set<number>();
  for (const id of value) {
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || !isPetId(id) || seen.has(id)) {
      return invalid('invalid_field', 'petsClaimed');
    }
    seen.add(id);
  }
  return { ok: true, value: [...seen] };
};

const normalizeFateCompensation = (value: unknown): Outcome<FateCompensationState> => {
  const path = 'fateCompensation';
  const inspected = inspectRecord(value, FATE_COMPENSATION_KEYS, 'invalid_field', path);
  if (inspected.ok === false) return inspected;
  for (const required of ['releaseId', 'status', 'chaosKeys', 'pityKeys', 'fatePoints']) {
    if (!own(inspected.value, required)) return invalid('invalid_field', pathOf(path, required));
  }

  const releaseId = readOwn(inspected.value, 'releaseId');
  if (releaseId !== LEGACY_FATE_COMPENSATION_ID) {
    return invalid('invalid_field', `${path}.releaseId`);
  }
  const status = readOwn(inspected.value, 'status');
  if (typeof status !== 'string' || !FATE_COMPENSATION_STATUSES.has(status)) {
    return invalid('invalid_field', `${path}.status`);
  }
  const chaosKeys = boundedInteger(
    readOwn(inspected.value, 'chaosKeys'), `${path}.chaosKeys`, 0, MAX_COUNTER,
  );
  if (chaosKeys.ok === false) return chaosKeys;
  const pityKeys = boundedInteger(
    readOwn(inspected.value, 'pityKeys'), `${path}.pityKeys`, 0, MAX_COUNTER,
  );
  if (pityKeys.ok === false) return pityKeys;
  const fatePoints = boundedInteger(
    readOwn(inspected.value, 'fatePoints'), `${path}.fatePoints`, 0, MAX_COUNTER,
  );
  if (fatePoints.ok === false) return fatePoints;

  const rawChoice = own(inspected.value, 'choice')
    ? readOwn(inspected.value, 'choice')
    : undefined;
  if (rawChoice !== undefined
    && (typeof rawChoice !== 'string' || !FATE_COMPENSATION_CHOICES.has(rawChoice))) {
    return invalid('invalid_field', `${path}.choice`);
  }
  if ((status === 'pending' || status === 'not_eligible') && rawChoice !== undefined) {
    return invalid('invalid_field', `${path}.choice`);
  }
  if ((status === 'none' || status === 'chaos' || status === 'full')
    && rawChoice !== status) {
    return invalid('invalid_field', `${path}.choice`);
  }

  return {
    ok: true,
    value: {
      releaseId,
      status: status as FateCompensationState['status'],
      chaosKeys: chaosKeys.value,
      pityKeys: pityKeys.value,
      fatePoints: fatePoints.value,
      ...(rawChoice === undefined
        ? {}
        : { choice: rawChoice as FateCompensationState['choice'] }),
    },
  };
};

const notEligibleFateCompensation = (): FateCompensationState => ({
  releaseId: LEGACY_FATE_COMPENSATION_ID,
  status: 'not_eligible',
  chaosKeys: 0,
  pityKeys: 0,
  fatePoints: 0,
});

/**
 * Freeze the one-time offer for a save from before weighted Fate, under its own mode's pity rule.
 * A run with anything recorded on or after the update's day was played under
 * weighted Fate and already got its milestone Chaos Keys; its save only reads
 * as old because another app rewrote it (the RS3 tracker on the same site
 * stamps its own lower version), so it gets no offer.
 */
const legacyFateCompensationOffer = (
  state: Pick<GameState, 'unlocks' | 'history' | 'fatePoints' | 'gameModeId' | 'customMode'>,
): FateCompensationState => {
  if (state.history.some(entry => entry.timestamp >= WEIGHTED_FATE_RELEASED_AT)) {
    return notEligibleFateCompensation();
  }
  const calculated = calculateLegacyFateCompensation(
    state,
    resolveModeRules(state.gameModeId, state.customMode),
  );
  const eligible = calculated.chaosKeys > 0
    || calculated.pityKeys > 0
    || calculated.fatePoints !== state.fatePoints;
  return eligible
    ? {
      releaseId: LEGACY_FATE_COMPENSATION_ID,
      status: 'pending',
      ...calculated,
    }
    : notEligibleFateCompensation();
};

const RFC_4122_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const normalizeRuneProofProgress = (value: unknown): Outcome<RuneProofProgress> => {
  const path = 'runeProofProgress';
  const root = inspectRecord(value, new Set(['version', 'items', 'actions']), 'invalid_field', path);
  if (root.ok === false) return root;
  if (root.value.version !== 1) return invalid('invalid_field', `${path}.version`);
  const result: RuneProofProgress = { version: 1, items: {}, actions: {} };
  for (const kind of ['items', 'actions'] as const) {
    const entries = inspectRecord(root.value[kind], null, 'invalid_field', `${path}.${kind}`);
    if (entries.ok === false) return entries;
    if (Object.keys(entries.value).length > 250) return invalid('invalid_field', `${path}.${kind}`);
    for (const [questId, entry] of Object.entries(entries.value)) {
      const entryPath = `${path}.${kind}.${questId}`;
      if (!questId || questId.length > MAX_IDENTIFIER_CHARS) return invalid('invalid_field', entryPath);
      let idsValue = entry;
      let revision: string | null = null;
      if (kind === 'actions') {
        const action = inspectRecord(entry, new Set(['revision', 'ids']), 'invalid_field', entryPath);
        if (action.ok === false) return action;
        const rawRevision = action.value.revision;
        if (rawRevision !== null && (typeof rawRevision !== 'string' || !rawRevision || rawRevision.length > MAX_IDENTIFIER_CHARS)) {
          return invalid('invalid_field', `${entryPath}.revision`);
        }
        revision = rawRevision as string | null;
        idsValue = action.value.ids;
      }
      const bounded = inspectArray(idsValue, 'invalid_field', entryPath, 1000);
      if (bounded.ok === false) return bounded;
      const ids = identifierArray(bounded.value, entryPath, 'invalid_field');
      if (ids.ok === false) return ids;
      if (kind === 'items') result.items[questId] = ids.value;
      else result.actions[questId] = { revision, ids: ids.value };
    }
  }
  return { ok: true, value: result };
};

const normalizeCollectionLogIdentity = (value: unknown): Outcome<CollectionLogIdentity> => {
  const path = 'collectionLogIdentity';
  const root = inspectRecord(value, new Set(['version', 'quarantinedIds']), 'invalid_field', path);
  if (root.ok === false) return root;
  if (root.value.version !== 1) return invalid('invalid_field', `${path}.version`);
  const ids = inspectArray(root.value.quarantinedIds, 'invalid_field', `${path}.quarantinedIds`, 2 * MAX_COLLECTION_LOG_ENTRIES);
  if (ids.ok === false) return ids;
  const quarantinedIds = new Set<number>();
  for (let index = 0; index < ids.value.length; index++) {
    const checked = boundedInteger(ids.value[index], `${path}.quarantinedIds[${index}]`, 0, MAX_COUNTER);
    if (checked.ok === false) return checked;
    quarantinedIds.add(checked.value);
  }
  return { ok: true, value: { version: 1, quarantinedIds: [...quarantinedIds].sort((a, b) => a - b) } };
};

const normalizeSyncBaseline = (value: unknown): Outcome<SyncBaseline> => {
  const path = 'syncBaseline';
  const root = inspectRecord(value, new Set(['account', 'levels', 'takenAt']), 'invalid_field', path);
  if (root.ok === false) return root;
  const account = stringValue(readOwn(root.value, 'account'), `${path}.account`, MAX_IDENTIFIER_CHARS);
  if (account.ok === false) return account;
  const out: SyncBaseline = { account: account.value };
  if (own(root.value, 'takenAt')) {
    const takenAt = boundedInteger(readOwn(root.value, 'takenAt'), `${path}.takenAt`, 0, Number.MAX_SAFE_INTEGER);
    if (takenAt.ok === false) return takenAt;
    out.takenAt = takenAt.value;
  }
  if (own(root.value, 'levels')) {
    const levelsPath = `${path}.levels`;
    const record = inspectRecord(readOwn(root.value, 'levels'), null, 'invalid_field', levelsPath);
    if (record.ok === false) return record;
    const levels: Record<string, number | null> = {};
    for (const skill of Object.getOwnPropertyNames(record.value)) {
      if (!SKILLS_LIST.includes(skill)) return invalid('invalid_field', pathOf(levelsPath, skill));
      const raw = readOwn(record.value, skill);
      if (raw === null) { levels[skill] = null; continue; }
      const level = boundedInteger(raw, pathOf(levelsPath, skill), 1, 99);
      if (level.ok === false) return level;
      levels[skill] = level.value;
    }
    out.levels = levels;
  }
  return { ok: true, value: out };
};

/** Wise Old Man metric names (utils/syncActivity.ts SCORE_METRICS), checked by shape so the schema needn't load that list. */
const SCORE_METRIC_NAME = /^[a-z][a-z_]{0,63}$/;
const MAX_SCORE_METRICS = 200;

const normalizeSyncScores = (value: unknown): Outcome<SyncScores> => {
  const path = 'syncScores';
  const root = inspectRecord(value, new Set(['account', 'scores', 'takenAt']), 'invalid_field', path);
  if (root.ok === false) return root;
  const account = stringValue(readOwn(root.value, 'account'), `${path}.account`, MAX_IDENTIFIER_CHARS);
  if (account.ok === false) return account;
  const takenAt = boundedInteger(readOwn(root.value, 'takenAt'), `${path}.takenAt`, 0, Number.MAX_SAFE_INTEGER);
  if (takenAt.ok === false) return takenAt;
  const scoresPath = `${path}.scores`;
  const record = inspectRecord(readOwn(root.value, 'scores'), null, 'invalid_field', scoresPath);
  if (record.ok === false) return record;
  const names = Object.getOwnPropertyNames(record.value);
  if (names.length > MAX_SCORE_METRICS) return invalid('invalid_field', scoresPath);
  const scores: Record<string, number | null> = {};
  for (const metric of names) {
    if (!SCORE_METRIC_NAME.test(metric)) return invalid('invalid_field', pathOf(scoresPath, metric));
    const raw = readOwn(record.value, metric);
    if (raw === null) { scores[metric] = null; continue; }
    const count = boundedInteger(raw, pathOf(scoresPath, metric), 0, MAX_COUNTER);
    if (count.ok === false) return count;
    scores[metric] = count.value;
  }
  return { ok: true, value: { account: account.value, scores, takenAt: takenAt.value } };
};

const TOP_LEVEL_KEYS = new Set([
  'app',
  'collectionLogIdentity',
  'runeProofProgress',
  'version', 'runId', 'runRevision', 'keys', 'specialKeys', 'chaosKeys', 'fatePoints', 'activeBuff',
  'bossStandardKeysAwarded', 'clueStandardKeysAwarded', 'minigameStandardKeysAwarded',
  'unlocks', 'history', 'animationsEnabled', 'advisorsEnabled', 'revealAllFeatures',
  'hasSeenOnboarding', 'pinnedGoals', 'userNotes', 'gameModeId', 'customMode',
  'gameModeLocked', 'rngSeed', 'rngVersion', 'rngSalt', 'restoreCount', 'loadout', 'rival', 'linkedAccount', 'syncBaseline', 'syncScores', 'pendingUnlock', 'areaUnlockRevision', 'hitpointsRevision',
  'xtremeMilestoneClaimed', 'chunkedMilestoneClaimed', 'chunkedBreakthroughs', 'chunkExplore', 'cartographerOffer', 'chunkedProgressAt', 'fateLand', 'fateCompensation',
  'petCompensation', 'petsClaimed', 'keysOwed', 'rituals',
  'achievementsClaimed', 'achievementTitle', 'freeRituals', 'freeClarity', 'hopes',
]);

export const parseAndMigrateSave = (
  json: string,
  defaults: GameState,
): SaveValidationResult => {
  if (typeof json !== 'string') return invalid('invalid_json');
  if (new TextEncoder().encode(json).byteLength > MAX_SAVE_BYTES) return invalid('too_large');
  try {
    return validateAndMigrateSave(JSON.parse(json) as unknown, defaults);
  } catch {
    return invalid('invalid_json');
  }
};

export const validateAndMigrateSave = (
  input: unknown,
  defaults: GameState,
): SaveValidationResult => {
  if (!isPlainRecord(input)) return invalid('invalid_root');
  const inspected = inspectRecord(input, TOP_LEVEL_KEYS, 'invalid_field', '');
  if (inspected.ok === false) return inspected;
  if (own(input, 'app') && readOwn(input, 'app') !== SAVE_APP_ID) return invalid('foreign_app', 'app');
  const hasVersion = own(input, 'version');
  const rawVersion = hasVersion ? readOwn(input, 'version') : undefined;
  let sourceVersion = 0;
  if (hasVersion) {
    if (typeof rawVersion !== 'number' || !Number.isSafeInteger(rawVersion)) {
      return invalid('invalid_number', 'version');
    }
    if (rawVersion < MIN_SUPPORTED_SAVE_VERSION || rawVersion > CURRENT_SAVE_VERSION) {
      return invalid('unsupported_version', 'version');
    }
    sourceVersion = rawVersion;
  }
  return normalizeAndRevalidate(input, defaults, sourceVersion);
};

const normalizeState = (
  input: Record<string, unknown>,
  defaults: GameState,
  sourceVersion: number,
): Outcome<{ state: GameState; migrated: boolean }> => {
  if (sourceVersion >= MIN_SUPPORTED_SAVE_VERSION) {
    const required = [
      'keys', 'specialKeys', 'chaosKeys', 'fatePoints', 'activeBuff',
      'unlocks', 'history', 'pinnedGoals', 'userNotes',
    ];
    // Versions 1 and 2 are permissive migration formats; v3+ require these
    // counters at the strict save boundary, while v4+ also require the offer.
    if (sourceVersion >= 3) {
      required.push('bossStandardKeysAwarded', 'clueStandardKeysAwarded');
    }
    if (!calculatesLegacyFateCompensation(sourceVersion)) {
      required.push('fateCompensation');
    }
    if (!calculatesPetCompensation(sourceVersion)) {
      required.push('petCompensation');
    }
    for (const key of required) {
      if (!own(input, key)) return invalid('invalid_field', key);
    }
  }
  const defaultRecord = defaults as unknown as Record<string, unknown>;
  const counter = (key: 'keys' | 'specialKeys' | 'chaosKeys' | 'fatePoints'): Outcome<number> => {
    const selected = readPreferred(input, defaultRecord, key);
    return selected.present
      ? boundedInteger(selected.value, key, 0, MAX_COUNTER)
      : invalid('invalid_number', key);
  };
  const keys = counter('keys');
  if (keys.ok === false) return keys;
  const specialKeys = counter('specialKeys');
  if (specialKeys.ok === false) return specialKeys;
  const chaosKeys = counter('chaosKeys');
  if (chaosKeys.ok === false) return chaosKeys;
  const fatePoints = counter('fatePoints');
  if (fatePoints.ok === false) return fatePoints;

  const selectedBossProgress = readPreferred(input, defaultRecord, 'bossStandardKeysAwarded');
  if (!selectedBossProgress.present) return invalid('invalid_field', 'bossStandardKeysAwarded');
  const selectedClueProgress = readPreferred(input, defaultRecord, 'clueStandardKeysAwarded');
  if (!selectedClueProgress.present) return invalid('invalid_field', 'clueStandardKeysAwarded');

  let bossStandardKeysAwarded: Record<string, number>;
  let clueStandardKeysAwarded: number;
  let retiredBossCounters = false;
  if (sourceVersion >= 3) {
    const strictBossProgress = inspectRecord(
      selectedBossProgress.value,
      null,
      'invalid_field',
      'bossStandardKeysAwarded',
    );
    if (strictBossProgress.ok === false) return strictBossProgress;

    bossStandardKeysAwarded = {};
    for (const bossName of Object.getOwnPropertyNames(strictBossProgress.value)) {
      const path = pathOf('bossStandardKeysAwarded', bossName);
      // A retired boss has no reserve left to count; the Keys it paid stay in the history.
      if (RETIRED_BOSSES.includes(bossName)) {
        retiredBossCounters = true;
        continue;
      }
      if (!isKnownVanillaBoss(bossName)) return invalid('invalid_field', path);
      const awarded = boundedInteger(
        readOwn(strictBossProgress.value, bossName),
        path,
        0,
        vanillaBossKeyStage(bossName, 0).cap,
      );
      if (awarded.ok === false) return awarded;
      bossStandardKeysAwarded[bossName] = awarded.value;
    }

    const strictClueProgress = boundedInteger(
      selectedClueProgress.value,
      'clueStandardKeysAwarded',
      0,
      MAX_COUNTER,
    );
    if (strictClueProgress.ok === false) return strictClueProgress;
    clueStandardKeysAwarded = strictClueProgress.value;
  } else {
    // Versions 1 and 2 were permissive import formats. Keep their documented
    // migration behavior, then persist the sanitized result as strict v4.
    bossStandardKeysAwarded = normalizeBossStandardKeysAwarded(selectedBossProgress.value);
    clueStandardKeysAwarded = Math.min(
      normalizeClueStandardKeysAwarded(selectedClueProgress.value),
      MAX_COUNTER,
    );
  }

  // Added after save v5 without a version bump: a save without it starts every
  // minigame's reserve full.
  const selectedMinigameProgress = readPreferred(input, defaultRecord, 'minigameStandardKeysAwarded');
  let minigameStandardKeysAwarded: Record<string, number> = {};
  if (selectedMinigameProgress.present && sourceVersion >= 3) {
    const strictMinigameProgress = inspectRecord(
      selectedMinigameProgress.value,
      null,
      'invalid_field',
      'minigameStandardKeysAwarded',
    );
    if (strictMinigameProgress.ok === false) return strictMinigameProgress;
    for (const name of Object.getOwnPropertyNames(strictMinigameProgress.value)) {
      const path = pathOf('minigameStandardKeysAwarded', name);
      // A minigame that leaves the list has no reserve left to count.
      if (!isKnownVanillaMinigame(name)) continue;
      const awarded = boundedInteger(
        readOwn(strictMinigameProgress.value, name),
        path,
        0,
        vanillaMinigameKeyStage(name, 0).cap,
      );
      if (awarded.ok === false) return awarded;
      minigameStandardKeysAwarded[name] = awarded.value;
    }
  } else if (selectedMinigameProgress.present) {
    minigameStandardKeysAwarded = normalizeMinigameStandardKeysAwarded(selectedMinigameProgress.value);
  }

  const selectedBuff = readPreferred(input, defaultRecord, 'activeBuff');
  if (!selectedBuff.present
    || (selectedBuff.value !== 'NONE' && selectedBuff.value !== 'LUCK' && selectedBuff.value !== 'GREED')) {
    return invalid('invalid_field', 'activeBuff');
  }
  const selectedUnlocks = readPreferred(input, defaultRecord, 'unlocks');
  if (!selectedUnlocks.present) return invalid('invalid_unlocks', 'unlocks');
  let savedCollectionIdentity: CollectionLogIdentity | undefined;
  if (own(input, 'collectionLogIdentity')) {
    const checked = normalizeCollectionLogIdentity(readOwn(input, 'collectionLogIdentity'));
    if (checked.ok === false) return checked;
    savedCollectionIdentity = checked.value;
  }
  const unlocks = normalizeUnlocks(selectedUnlocks.value, defaults.unlocks, sourceVersion, MAX_COUNTER - keys.value, savedCollectionIdentity);
  if (unlocks.ok === false) return unlocks;
  const selectedHistory = readPreferred(input, defaultRecord, 'history');
  if (!selectedHistory.present) return invalid('invalid_history', 'history');
  const history = normalizeHistory(selectedHistory.value);
  if (history.ok === false) return history;
  // Older saves have no stored offer; theirs is calculated once the run's
  // mode is read below, because the mode's pity rule shapes it.
  let storedCompensation: FateCompensationState | undefined;
  if (!calculatesLegacyFateCompensation(sourceVersion)) {
    const checked = normalizeFateCompensation(readOwn(input, 'fateCompensation'));
    if (checked.ok === false) return checked;
    storedCompensation = checked.value;
  }
  // Saves from before pets gave an Omni-Key have no pet offer; theirs is read from their history below.
  let storedPetCompensation: PetCompensationState | undefined;
  if (!calculatesPetCompensation(sourceVersion)) {
    const checked = normalizePetCompensation(readOwn(input, 'petCompensation'));
    if (checked.ok === false) return checked;
    storedPetCompensation = checked.value;
  }

  const selectedGoals = readPreferred(input, defaultRecord, 'pinnedGoals');
  if (!selectedGoals.present) return invalid('invalid_field', 'pinnedGoals');
  const pinnedGoals = identifierArray(selectedGoals.value, 'pinnedGoals', 'invalid_field');
  if (pinnedGoals.ok === false) return pinnedGoals;
  const selectedNotes = readPreferred(input, defaultRecord, 'userNotes');
  if (!selectedNotes.present) return invalid('invalid_field', 'userNotes');
  const userNotes = normalizeNotes(selectedNotes.value);
  if (userNotes.ok === false) return userNotes;
  const selectedRunId = readPreferred(input, defaultRecord, 'runId');
  if (!selectedRunId.present) return invalid('invalid_field', 'runId');
  const runId = stringValue(selectedRunId.value, 'runId', MAX_IDENTIFIER_CHARS);
  if (runId.ok === false || !RFC_4122_V4.test(runId.value)) {
    return invalid('invalid_field', 'runId');
  }
  const selectedRunRevision = readPreferred(input, defaultRecord, 'runRevision');
  if (!selectedRunRevision.present) return invalid('invalid_number', 'runRevision');
  const runRevision = boundedInteger(selectedRunRevision.value, 'runRevision', 0, MAX_COUNTER);
  if (runRevision.ok === false) return runRevision;

  const state: GameState = {
    version: CURRENT_SAVE_VERSION,
    runId: runId.value,
    runRevision: runRevision.value,
    keys: Math.min(
      MAX_COUNTER,
      keys.value + unlocks.value.regularKeyRefunds,
    ),
    specialKeys: specialKeys.value,
    chaosKeys: chaosKeys.value,
    fatePoints: fatePoints.value,
    // Replaced below for saves without a stored offer, once the mode is known.
    fateCompensation: storedCompensation ?? notEligibleFateCompensation(),
    petCompensation: storedPetCompensation ?? petCompensationOffer(history.value),
    bossStandardKeysAwarded,
    minigameStandardKeysAwarded,
    clueStandardKeysAwarded,
    activeBuff: selectedBuff.value,
    unlocks: unlocks.value.value,
    history: history.value,
    pinnedGoals: pinnedGoals.value,
    userNotes: userNotes.value,
  };

  if (unlocks.value.collectionLogIdentity !== undefined) {
    state.collectionLogIdentity = unlocks.value.collectionLogIdentity;
  }

  // Absence remains meaningful only for a local legacy migration. Import and
  // restore stamp an explicit empty value before replacement is persisted.
  if (own(input, 'runeProofProgress')) {
    const checked = normalizeRuneProofProgress(readOwn(input, 'runeProofProgress'));
    if (checked.ok === false) return checked;
    state.runeProofProgress = checked.value;
  }

  for (const key of [
    'animationsEnabled', 'advisorsEnabled', 'revealAllFeatures',
    'hasSeenOnboarding', 'gameModeLocked',
  ] as const) {
    const selected = readPreferred(input, defaultRecord, key);
    if (!selected.present) continue;
    const checked = booleanValue(selected.value, key);
    if (checked.ok === false) return checked;
    state[key] = checked.value;
  }
  for (const key of ['gameModeId', 'linkedAccount'] as const) {
    const selected = readPreferred(input, defaultRecord, key);
    if (!selected.present) continue;
    const checked = stringValue(selected.value, key, MAX_IDENTIFIER_CHARS);
    if (checked.ok === false) return checked;
    state[key] = checked.value;
  }
  const selectedSeed = readPreferred(input, defaultRecord, 'rngSeed');
  if (selectedSeed.present) {
    const checked = stringValue(selectedSeed.value, 'rngSeed', MAX_SEED_CHARS);
    if (checked.ok === false) return checked;
    state.rngSeed = checked.value;
  }
  const selectedCustom = readPreferred(input, defaultRecord, 'customMode');
  if (selectedCustom.present) {
    const checked = normalizeCustomMode(selectedCustom.value);
    if (checked.ok === false) return checked;
    state.customMode = checked.value;
  }
  if (own(input, 'rngVersion')) {
    const version = readOwn(input, 'rngVersion');
    if (version !== 1 && version !== 2 && version !== 3 && version !== 4) return invalid('invalid_field', 'rngVersion');
    state.rngVersion = version;
  }
  // Every run has a hidden salt (GameState.rngSalt). A save from before
  // salts takes one from its first history entry, so every copy of the run
  // agrees; a run with no history yet takes the fresh state's.
  if (own(input, 'rngSalt')) {
    const checked = stringValue(readOwn(input, 'rngSalt'), 'rngSalt', MAX_IDENTIFIER_CHARS);
    if (checked.ok === false || checked.value.length === 0) return invalid('invalid_field', 'rngSalt');
    state.rngSalt = checked.value;
  } else {
    const salt = legacyRunSalt(state.history) ?? defaultRecord.rngSalt;
    if (typeof salt === 'string' && salt.length > 0) state.rngSalt = salt;
  }
  if (own(input, 'restoreCount')) {
    const checked = boundedInteger(readOwn(input, 'restoreCount'), 'restoreCount', 0, MAX_COUNTER);
    if (checked.ok === false) return checked;
    if (checked.value > 0) state.restoreCount = checked.value;
  }
  // A reveal is an acknowledgement of an existing award, never a new award.
  let pendingMerged = false;
  if (own(input, 'pendingUnlock')) {
    const inspected = inspectRecord(readOwn(input, 'pendingUnlock'), new Set(['id', 'table', 'item', 'costType', 'cost']), 'invalid_field', 'pendingUnlock');
    if (inspected.ok === false) return inspected;
    const p = inspected.value;
    // A bank unlock merged into another reveals the bank it leads to.
    const item = p.table === TableType.BANKS && typeof p.item === 'string' ? mergedBankId(p.item) : p.item;
    if (typeof p.id !== 'string' || p.id.length === 0 || p.id.length > 200
      || typeof item !== 'string' || !Object.values(TableType).includes(p.table as TableType)
      || (!getPoolAndStateKey(p.table as TableType, state.gameModeId, state.customMode).pool.includes(item)
        && !(p.table === TableType.REGIONS && item === 'Tutorial Island')
        // Already paid before Aquarium left the roll pool; retired items stay
        // valid in older saves, so the reveal must still load and complete.
        && !(p.table === TableType.POH && RETIRED_POH_ITEMS.includes(item))
        && !(p.table === TableType.STORAGE && RETIRED_STORAGE_ITEMS.includes(item))
        // A retired boss's or minigame's reveal loads so its refund can settle it.
        && !(p.table === TableType.BOSSES && RETIRED_BOSSES.includes(item))
        && !(p.table === TableType.MINIGAMES && RETIRED_MINIGAMES.includes(item)))
      || !pendingUnlockCostValid(p.costType, p.cost, p.table)) return invalid('invalid_field', 'pendingUnlock');
    state.pendingUnlock = { id: p.id, table: p.table as TableType, item, costType: p.costType as PendingUnlock['costType'], cost: p.cost as number };
    pendingMerged = item !== p.item;
  }
  if (storedCompensation === undefined) {
    state.fateCompensation = legacyFateCompensationOffer(state);
  }
  const selectedLoadout = readPreferred(input, defaultRecord, 'loadout');
  if (selectedLoadout.present) {
    const checked = normalizeLoadout(selectedLoadout.value);
    if (checked.ok === false) return checked;
    state.loadout = checked.value;
  }
  const selectedRival = readPreferred(input, defaultRecord, 'rival');
  if (selectedRival.present) {
    const checked = normalizeRival(selectedRival.value);
    if (checked.ok === false) return checked;
    state.rival = checked.value;
  }
  if (own(input, 'petsClaimed')) {
    const checked = normalizePetsClaimed(readOwn(input, 'petsClaimed'));
    if (checked.ok === false) return checked;
    if (checked.value.length > 0) state.petsClaimed = checked.value;
  }
  // Absent means the run predates achievement rewards (see GameState), so an
  // empty list is kept rather than dropped.
  if (own(input, 'achievementsClaimed') && readOwn(input, 'achievementsClaimed') !== undefined) {
    const checked = normalizeAchievementsClaimed(readOwn(input, 'achievementsClaimed'));
    if (checked.ok === false) return checked;
    state.achievementsClaimed = migrateQuestCapeAchievementIds(checked.value);
  }
  if (own(input, 'achievementTitle') && readOwn(input, 'achievementTitle') !== undefined) {
    const checked = stringValue(readOwn(input, 'achievementTitle'), 'achievementTitle', MAX_IDENTIFIER_CHARS);
    if (checked.ok === false) return checked;
    if (checked.value.length > 0) state.achievementTitle = migrateQuestCapeTitle(checked.value);
  }
  if (own(input, 'freeRituals') && readOwn(input, 'freeRituals') !== undefined) {
    const raw = readOwn(input, 'freeRituals');
    if (!Array.isArray(raw) || raw.length > MAX_COUNTER
      || !raw.every((id) => typeof id === 'string' && (FREE_RITUAL_IDS as readonly string[]).includes(id))) {
      return invalid('invalid_field', 'freeRituals');
    }
    if (raw.length > 0) state.freeRituals = [...raw];
  }
  if (own(input, 'hopes') && readOwn(input, 'hopes') !== undefined) {
    const checked = identifierArray(readOwn(input, 'hopes'), 'hopes', 'invalid_field');
    if (checked.ok === false) return checked;
    if (checked.value.length > 0) state.hopes = checked.value.slice(-MAX_HOPES);
  }
  // A preview build of achievement rewards gave free Rituals of Clarity as a count.
  // Only its eight biggest achievements gave one each, so no honest save holds
  // more than LEGACY_FREE_CLARITY_MAX; a larger count is cut to that.
  if (own(input, 'freeClarity') && readOwn(input, 'freeClarity') !== undefined) {
    const checked = boundedInteger(readOwn(input, 'freeClarity'), 'freeClarity', 0, MAX_COUNTER);
    if (checked.ok === false) return checked;
    const count = Math.min(checked.value, LEGACY_FREE_CLARITY_MAX);
    if (count > 0) state.freeRituals = [...(state.freeRituals ?? []), ...Array<string>(count).fill('LUCK')];
  }
  if (own(input, 'rituals')) {
    const checked = normalizeRituals(readOwn(input, 'rituals'));
    if (checked.ok === false) return checked;
    if (checked.value) state.rituals = checked.value;
  }
  if (own(input, 'keysOwed')) {
    const checked = boundedInteger(readOwn(input, 'keysOwed'), 'keysOwed', 0, MAX_COUNTER);
    if (checked.ok === false) return checked;
    if (checked.value > 0) state.keysOwed = checked.value;
  }
  if (own(input, 'chunkedProgressAt')) {
    const checked = boundedInteger(readOwn(input, 'chunkedProgressAt'), 'chunkedProgressAt', 0, Number.MAX_SAFE_INTEGER);
    if (checked.ok === false) return checked;
    if (checked.value > 0) state.chunkedProgressAt = checked.value;
  }
  // Sync & Roll's baseline (utils/syncBaseline.ts). A run linked before
  // baselines has none and keeps rolling as it did; an invalid one is refused
  // rather than dropped, since dropping it would pay out the account's levels.
  if (own(input, 'syncBaseline')) {
    const checked = normalizeSyncBaseline(readOwn(input, 'syncBaseline'));
    if (checked.ok === false) return checked;
    state.syncBaseline = checked.value;
  }
  // Sync & Roll's kill and casket baseline (utils/syncActivity.ts): refused
  // when invalid for the same reason.
  if (own(input, 'syncScores')) {
    const checked = normalizeSyncScores(readOwn(input, 'syncScores'));
    if (checked.ok === false) return checked;
    state.syncScores = checked.value;
  }
  if (own(input, 'chunkedBreakthroughs')) {
    const inspected = inspectRecord(readOwn(input, 'chunkedBreakthroughs'), null, 'invalid_field', 'chunkedBreakthroughs');
    if (inspected.ok === false) return inspected;
    const breakthroughs: Record<string, number> = {};
    for (const skill of Object.getOwnPropertyNames(inspected.value)) {
      if (!SKILLS_LIST.includes(skill)) return invalid('invalid_field', pathOf('chunkedBreakthroughs', skill));
      const tier = boundedInteger(readOwn(inspected.value, skill), pathOf('chunkedBreakthroughs', skill), 2, 10);
      if (tier.ok === false) return tier;
      breakthroughs[skill] = tier.value;
    }
    if (Object.keys(breakthroughs).length > 0) state.chunkedBreakthroughs = breakthroughs;
  }
  if (own(input, 'chunkExplore')) {
    const inspected = inspectRecord(readOwn(input, 'chunkExplore'), new Set(['from', 'done']), 'invalid_field', 'chunkExplore');
    if (inspected.ok === false) return inspected;
    const from = boundedInteger(readOwn(inspected.value, 'from'), 'chunkExplore.from', 0, MAX_COUNTER);
    if (from.ok === false) return from;
    const doneRecord = inspectRecord(readOwn(inspected.value, 'done'), null, 'invalid_field', 'chunkExplore.done');
    if (doneRecord.ok === false) return doneRecord;
    const done: Record<string, string[]> = {};
    for (const chunk of Object.getOwnPropertyNames(doneRecord.value)) {
      const path = pathOf('chunkExplore.done', chunk);
      const facts = readOwn(doneRecord.value, chunk);
      if (!/^\d{1,3},\d{1,3}$/.test(chunk) || !Array.isArray(facts) || facts.length > CHUNK_EXPLORE_ROLLS
        || facts.some(fact => typeof fact !== 'string' || !CHUNK_SKILL_FACTS.includes(fact))
        || new Set(facts).size !== facts.length) return invalid('invalid_field', path);
      done[chunk] = [...facts as string[]];
    }
    // A start past the run's chunk count would silently turn exploring off;
    // clamp it so the run's next chunks still pay.
    state.chunkExplore = { from: Math.min(from.value, state.unlocks.chunks?.length ?? 0), done };
  }
  if (own(input, 'fateLand') && readOwn(input, 'fateLand') !== undefined) {
    const inspected = inspectRecord(readOwn(input, 'fateLand'), new Set(['thread', 'fulfilled', 'marks', 'gilded', 'tangled', 'sites', 'seals', 'pull']), 'invalid_field', 'fateLand');
    if (inspected.ok === false) return inspected;
    const isChunk = (key: unknown): key is string => typeof key === 'string' && /^\d{1,3},\d{1,3}$/.test(key);
    const thread = readOwn(inspected.value, 'thread');
    if (thread !== undefined && !isChunk(thread)) return invalid('invalid_field', 'fateLand.thread');
    const fulfilled = boundedInteger(readOwn(inspected.value, 'fulfilled'), 'fateLand.fulfilled', 0, MAX_COUNTER);
    if (fulfilled.ok === false) return fulfilled;
    const marksRecord = inspectRecord(readOwn(inspected.value, 'marks'), null, 'invalid_field', 'fateLand.marks');
    if (marksRecord.ok === false) return marksRecord;
    const marks: Record<string, FateMark> = {};
    for (const chunk of Object.getOwnPropertyNames(marksRecord.value)) {
      const mark = readOwn(marksRecord.value, chunk);
      if (!isChunk(chunk) || !FATE_MARKS.includes(mark as FateMark)) return invalid('invalid_field', pathOf('fateLand.marks', chunk));
      marks[chunk] = mark as FateMark;
    }
    // A chunk that broke a region's seal can hold FATE_SEAL_BOON_FACTOR free Gilded rolls.
    const gilded = readOwn(inspected.value, 'gilded');
    if (!Array.isArray(gilded) || !gilded.every(key => isChunk(key) && marks[key as string] === 'GILDED')
      || gilded.some(key => gilded.filter(k => k === key).length > FATE_SEAL_BOON_FACTOR)) return invalid('invalid_field', 'fateLand.gilded');
    const tangled = readOwn(inspected.value, 'tangled');
    if (tangled !== undefined && typeof tangled !== 'boolean') return invalid('invalid_field', 'fateLand.tangled');
    let sites: Record<string, FateSite> | undefined;
    if (readOwn(inspected.value, 'sites') !== undefined) {
      const sitesRecord = inspectRecord(readOwn(inspected.value, 'sites'), null, 'invalid_field', 'fateLand.sites');
      if (sitesRecord.ok === false) return sitesRecord;
      const names = Object.getOwnPropertyNames(sitesRecord.value);
      if (names.length > FATE_SITE_COUNT) return invalid('invalid_field', 'fateLand.sites');
      sites = {};
      for (const chunk of names) {
        const site = readOwn(sitesRecord.value, chunk);
        if (!isChunk(chunk) || !FATE_SITES.includes(site as FateSite)) return invalid('invalid_field', pathOf('fateLand.sites', chunk));
        sites[chunk] = site as FateSite;
      }
    }
    let seals: Record<string, string> | undefined;
    if (readOwn(inspected.value, 'seals') !== undefined) {
      const sealsRecord = inspectRecord(readOwn(inspected.value, 'seals'), null, 'invalid_field', 'fateLand.seals');
      if (sealsRecord.ok === false) return sealsRecord;
      seals = {};
      for (const region of Object.getOwnPropertyNames(sealsRecord.value)) {
        const chunk = readOwn(sealsRecord.value, region);
        if (!REGION_NAMES.has(region) || (chunk !== '' && !isChunk(chunk))) return invalid('invalid_field', pathOf('fateLand.seals', region));
        seals[region] = chunk as string;
      }
    }
    const pull = readOwn(inspected.value, 'pull');
    let pullValue = 0;
    if (pull !== undefined) {
      const bounded = boundedInteger(pull, 'fateLand.pull', 0, FATE_WAYSTONE_DRAWS);
      if (bounded.ok === false) return bounded;
      pullValue = bounded.value;
    }
    state.fateLand = {
      ...(typeof thread === 'string' ? { thread } : {}), fulfilled: fulfilled.value, marks, gilded: [...gilded as string[]], ...(tangled ? { tangled: true } : {}),
      ...(sites ? { sites } : {}), ...(seals ? { seals } : {}), ...(pullValue > 0 ? { pull: pullValue } : {}),
    };
  }
  if (own(input, 'cartographerOffer') && readOwn(input, 'cartographerOffer') !== undefined) {
    const raw = readOwn(input, 'cartographerOffer');
    if (!Array.isArray(raw) || raw.length > CARTOGRAPHER_OFFER_SIZE
      || !raw.every(key => typeof key === 'string' && /^\d{1,3},\d{1,3}$/.test(key))
      || new Set(raw).size !== raw.length) return invalid('invalid_field', 'cartographerOffer');
    if (raw.length > 0) state.cartographerOffer = [...raw as string[]];
  }
  for (const key of ['xtremeMilestoneClaimed', 'chunkedMilestoneClaimed'] as const) {
    const selected = readPreferred(input, defaultRecord, key);
    if (!selected.present) continue;
    const checked = boundedInteger(selected.value, key, 0, MAX_COUNTER);
    if (checked.ok === false) return checked;
    state[key] = checked.value;
  }

  if (own(input, 'areaUnlockRevision') && readOwn(input, 'areaUnlockRevision') !== 1) {
    return invalid('invalid_field', 'areaUnlockRevision');
  }
  state.areaUnlockRevision = own(input, 'areaUnlockRevision') ? 1 : undefined;
  const areaMigrated = migrateAreaUnlocks(state, MAX_COUNTER);
  if (own(input, 'hitpointsRevision') && readOwn(input, 'hitpointsRevision') !== 1) {
    return invalid('invalid_field', 'hitpointsRevision');
  }
  state.hitpointsRevision = own(input, 'hitpointsRevision') ? 1 : undefined;
  const hitpointsMigrated = migrateFreeHitpoints(state, MAX_COUNTER);

  return {
    ok: true,
    value: {
      state,
      migrated: areaMigrated || hitpointsMigrated || pendingMerged || retiredBossCounters || sourceVersion < CURRENT_SAVE_VERSION
        || unlocks.value.migrated
        || !own(input, 'runId')
        || !own(input, 'runRevision')
        || !own(input, 'bossStandardKeysAwarded')
        || !own(input, 'clueStandardKeysAwarded'),
    },
  };
};

// Re-validating the freshly built current object keeps the schema boundary
// honest if a migration or default adapter is changed later.
const normalizeAndRevalidate = (
  input: Record<string, unknown>,
  defaults: GameState,
  sourceVersion: number,
): SaveValidationResult => {
  const normalized = normalizeState(input, defaults, sourceVersion);
  if (normalized.ok === false) return normalized;
  const current = normalizeState(
    normalized.value.state as unknown as Record<string, unknown>,
    defaults,
    CURRENT_SAVE_VERSION,
  );
  if (current.ok === false) return current;
  return {
    ok: true,
    state: current.value.state,
    sourceVersion,
    warnings: normalized.value.migrated
      ? [{ code: 'migrated', message: 'Save data was migrated to the current format.' }]
      : [],
  };
};
