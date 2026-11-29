import { readFileSync } from 'node:fs';

const REGISTRY_URL = new URL('../data/sources/bank-locations.json', import.meta.url);
const REFERENCE_KINDS = new Set(['physical', 'npc', 'entrance']);
const CANONICAL_CHUNK_ID = /^(?:0|[1-9]\d*)$/;
const VIRTUAL_BANK_ID = /^[a-z][a-z0-9-]*$/;

const assertNonEmptyString = (value, label) => {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${label} must be a non-empty string`);
};

const assertCanonicalChunkId = (value, label) => {
  assertNonEmptyString(value, label);
  if (!CANONICAL_CHUNK_ID.test(value) || !Number.isSafeInteger(Number(value))) {
    throw new Error(`${label} must be a canonical chunk id`);
  }
};

const assertVirtualBankId = (value, label) => {
  assertNonEmptyString(value, label);
  if (!VIRTUAL_BANK_ID.test(value)) throw new Error(`${label} must be a stable virtual bank id`);
};

/**
 * A bank's ways in, any one of them enough: quests, diaries, guilds (the
 * guild's unlock and its entry requirement), skill levels written as
 * "Crafting 99", and checks a player confirms.
 */
const ACCESS_KINDS = ['quests', 'diaries', 'guilds', 'skills', 'manual'];
const SKILL_LEVEL = /^[A-Z][a-z]+ (?:[1-9]\d?)$/;

const validateAccessOptions = (options, id) => {
  if (!Array.isArray(options) || !options.length) throw new Error(`Bank ${id} needs access alternatives`);
  for (const option of options) {
    if (!option || typeof option !== 'object' || Array.isArray(option)) throw new Error(`Bank ${id} has an invalid access alternative`);
    for (const [kind, requirements] of Object.entries(option)) {
      if (!ACCESS_KINDS.includes(kind) || !Array.isArray(requirements) || !requirements.length) throw new Error(`Bank ${id} has invalid ${kind} requirements`);
      for (const requirement of requirements) assertNonEmptyString(requirement, `Bank ${id} ${kind} requirement`);
      if (kind === 'skills' && !requirements.every(requirement => SKILL_LEVEL.test(requirement))) {
        throw new Error(`Bank ${id} skills requirements must read like "Crafting 99"`);
      }
    }
  }
};

const validateWikiEvidence = (wiki, label, sourceUrls) => {
  if (!Array.isArray(wiki) || !wiki.length) throw new Error(`${label} has no Wiki evidence`);
  for (const url of wiki) {
    assertNonEmptyString(url, `${label} Wiki evidence`);
    if (!sourceUrls.has(url)) throw new Error(`${label} Wiki evidence is not covered by source revisions`);
  }
};

export function readBankLocationRegistry(url = REGISTRY_URL) {
  return JSON.parse(readFileSync(url, 'utf8'));
}

export function validateBankLocationRegistry(registry, { validChunkIds, validBankIds } = {}) {
  if (registry?.schemaVersion !== 1) throw new Error('Unsupported bank-location registry schema');
  if (!Array.isArray(registry.locations) || !Array.isArray(registry.virtualLocations) || !Array.isArray(registry.labelOverrides)
    || !Array.isArray(registry.exclusions) || !Array.isArray(registry.sourceRevisions)) {
    throw new Error('Bank-location registry arrays are missing');
  }

  const sourceUrls = new Set();
  for (const source of registry.sourceRevisions) {
    assertNonEmptyString(source.title, 'Bank source title');
    assertNonEmptyString(source.url, `Bank source ${source.title} URL`);
    if (!Number.isInteger(source.revision)) throw new Error(`Bank source ${source.title} revision must be an integer`);
    sourceUrls.add(source.url);
  }

  const ids = new Set();
  const names = new Set();
  const physicalInteriors = new Set();
  for (const location of registry.locations) {
    assertCanonicalChunkId(location.id, 'Bank location id');
    assertNonEmptyString(location.name, `Bank location ${location.id} name`);
    if (!Number.isInteger(location.cx) || !Number.isInteger(location.cy)) {
      throw new Error(`Bank location ${location.id} coordinates must be integers`);
    }
    if (location.id !== String(location.cx * 256 + location.cy)) {
      throw new Error(`Canonical chunk id mismatch for bank location ${location.id}`);
    }
    if (ids.has(location.id)) throw new Error(`Duplicate bank location id: ${location.id}`);
    if (names.has(location.name)) throw new Error(`Duplicate bank location name: ${location.name}`);
    if (!REFERENCE_KINDS.has(location.referenceKind)) {
      throw new Error(`Unknown bank reference kind for ${location.id}: ${location.referenceKind}`);
    }
    if (location.referenceKind === 'entrance') assertNonEmptyString(location.accessVia, `Bank location ${location.id} accessVia`);
    for (const id of location.interiorIds ?? []) {
      if (location.referenceKind !== 'entrance' || !/^\d+$/.test(id) || physicalInteriors.has(id)) throw new Error(`Invalid or duplicate bank interior: ${id}`);
      physicalInteriors.add(id);
    }
    for (const { chunkId: id, quest } of location.alternateEntrances ?? []) {
      assertNonEmptyString(quest, `Bank ${location.id} alternate entrance quest`);
      if (location.referenceKind !== 'entrance' || id === location.id || !/^\d+$/.test(id) || (validChunkIds && !validChunkIds.has(id))) throw new Error(`Invalid alternate bank entrance: ${id}`);
    }
    if (!Array.isArray(location.facilities) || !location.facilities.length) throw new Error(`Bank location ${location.id} has no facilities`);
    for (const facility of location.facilities) assertNonEmptyString(facility, `Bank location ${location.id} facility`);
    validateWikiEvidence(location.wiki, `Bank location ${location.id}`, sourceUrls);
    if (location.accessOptions !== undefined) validateAccessOptions(location.accessOptions, location.id);
    if (validChunkIds && !validChunkIds.has(location.id)) throw new Error(`Bank location ${location.id} is not walkable`);
    ids.add(location.id);
    names.add(location.name);
  }

  if (registry.labelOverrides.length && !(validBankIds instanceof Set)) {
    throw new Error('Bank label overrides require a validBankIds set');
  }
  const overrideIds = new Set();
  for (const override of registry.labelOverrides) {
    assertCanonicalChunkId(override.id, 'Bank label override id');
    if (overrideIds.has(override.id)) throw new Error(`Duplicate bank label override id: ${override.id}`);
    if (!validBankIds.has(override.id)) throw new Error(`Bank label override ${override.id} does not target a valid bank`);
    assertNonEmptyString(override.name, `Bank label override ${override.id} name`);
    if (names.has(override.name)) throw new Error(`Duplicate bank location name: ${override.name}`);
    validateWikiEvidence(override.wiki, `Bank label override ${override.id}`, sourceUrls);
    overrideIds.add(override.id);
    names.add(override.name);
  }

  const virtualIds = new Set();
  for (const location of registry.virtualLocations) {
    assertVirtualBankId(location.id, 'Virtual bank location id');
    if (location.cx !== null || location.cy !== null) {
      throw new Error(`Virtual bank coordinates must be null for ${location.id}`);
    }
    if (ids.has(location.id)) throw new Error(`Virtual bank location id collides with a physical location: ${location.id}`);
    if (overrideIds.has(location.id)) throw new Error(`Virtual bank location id collides with a label override: ${location.id}`);
    if (virtualIds.has(location.id)) throw new Error(`Duplicate virtual bank id: ${location.id}`);
    assertNonEmptyString(location.name, `Virtual bank location ${location.id} name`);
    if (names.has(location.name)) throw new Error(`Duplicate bank location name: ${location.name}`);
    if (location.referenceKind !== 'virtual') {
      throw new Error(`Unknown virtual bank reference kind for ${location.id}: ${location.referenceKind}`);
    }
    assertNonEmptyString(location.accessVia, `Virtual bank location ${location.id} accessVia`);
    if (!Array.isArray(location.facilities) || !location.facilities.length) {
      throw new Error(`Virtual bank location ${location.id} has no facilities`);
    }
    for (const facility of location.facilities) {
      assertNonEmptyString(facility, `Virtual bank location ${location.id} facility`);
    }
    validateWikiEvidence(location.wiki, `Virtual bank location ${location.id}`, sourceUrls);
    virtualIds.add(location.id);
    names.add(location.name);
  }

  for (const exclusion of registry.exclusions) {
    assertNonEmptyString(exclusion.name, 'Bank exclusion name');
    assertNonEmptyString(exclusion.reason, `Bank exclusion ${exclusion.name} reason`);
  }

  // A merged unlock opens no bank of its own; a save that owns it owns the bank it leads to.
  const merges = registry.merges ?? [];
  if (!Array.isArray(merges)) throw new Error('Bank merges must be an array');
  const merged = new Set(merges.map(merge => merge?.id));
  for (const merge of merges) {
    assertCanonicalChunkId(merge.id, 'Merged bank id');
    assertNonEmptyString(merge.into, `Merged bank ${merge.id} target`);
    if (merges.filter(other => other.id === merge.id).length > 1) throw new Error(`Duplicate bank merge: ${merge.id}`);
    if (merge.into === merge.id || merged.has(merge.into)) throw new Error(`Bank merge ${merge.id} must lead to a bank that stays`);
    if (validBankIds instanceof Set && !validBankIds.has(merge.id) && !ids.has(merge.id)) throw new Error(`Merged bank ${merge.id} is not a bank`);
    if (validBankIds instanceof Set && !validBankIds.has(merge.into) && !ids.has(merge.into) && !virtualIds.has(merge.into)) {
      throw new Error(`Bank merge ${merge.id} leads to an unknown bank: ${merge.into}`);
    }
    assertNonEmptyString(merge.reason, `Bank merge ${merge.id} reason`);
    validateWikiEvidence(merge.wiki, `Bank merge ${merge.id}`, sourceUrls);
  }

  // A listed bank's own ways in, such as its guild's entry or its town's quest: every facility
  // the bank has needs one of them (accuracy audit B1, B2).
  const gates = registry.accessGates ?? [];
  if (!Array.isArray(gates)) throw new Error('Bank access gates must be an array');
  const gated = new Set();
  for (const gate of gates) {
    assertCanonicalChunkId(gate.id, 'Gated bank id');
    if (gated.has(gate.id)) throw new Error(`Duplicate bank access gate: ${gate.id}`);
    if (merged.has(gate.id)) throw new Error(`Bank access gate ${gate.id} is on a merged bank`);
    if (validBankIds instanceof Set && !validBankIds.has(gate.id) && !ids.has(gate.id)) throw new Error(`Bank access gate ${gate.id} is not on a bank`);
    if (registry.locations.some(location => location.id === gate.id && location.accessOptions)) {
      throw new Error(`Bank ${gate.id} has access alternatives in two places`);
    }
    validateAccessOptions(gate.accessOptions, gate.id);
    validateWikiEvidence(gate.wiki, `Bank access gate ${gate.id}`, sourceUrls);
    gated.add(gate.id);
  }

  // The area a bank stands in when its chunk is only the entrance of a place the map files under
  // another area (the Keldagrim bank's chunk is Mountain Camp's): the bank needs that area.
  const areas = registry.areas ?? [];
  if (!Array.isArray(areas)) throw new Error('Bank areas must be an array');
  const placed = new Set();
  for (const entry of areas) {
    assertNonEmptyString(entry?.id, 'Bank area id');
    if (placed.has(entry.id)) throw new Error(`Duplicate bank area: ${entry.id}`);
    if (merged.has(entry.id)) throw new Error(`Bank area ${entry.id} is on a merged bank`);
    if (validBankIds instanceof Set && !validBankIds.has(entry.id) && !ids.has(entry.id) && !virtualIds.has(entry.id)) {
      throw new Error(`Bank area ${entry.id} is not on a bank`);
    }
    assertNonEmptyString(entry.area, `Bank ${entry.id} area`);
    assertNonEmptyString(entry.reason, `Bank area ${entry.id} reason`);
    validateWikiEvidence(entry.wiki, `Bank area ${entry.id}`, sourceUrls);
    placed.add(entry.id);
  }
  return registry;
}

/** Each bank the registry places in an area other than its chunk's, as id -> area. */
export function bankAreas(registry) {
  return new Map((registry.areas ?? []).map(({ id, area }) => [String(id), area]));
}

/** Each merged bank unlock and the bank it leads to, as id pairs. */
export function bankMerges(registry) {
  return (registry.merges ?? []).map(({ id, into }) => ({ id: String(id), into: String(into) }));
}

export function bankLocationLabels(registry) {
  return new Map([
    ...registry.locations.map(({ id, name }) => [String(id), name]),
    ...registry.labelOverrides.map(({ id, name }) => [String(id), name]),
  ]);
}

export function bankVirtualLocations(registry) {
  return registry.virtualLocations.map(({ id, name, accessVia, facilities, wiki }) => ({
    id: String(id), name, accessVia, facilities, wiki,
  }));
}
