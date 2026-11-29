import { buildEntranceIndex, indexNamedTaskUnlockRegistry } from './named-task-unlock-locations.mjs';
import { readFileSync } from 'node:fs';
import { buildInteriorContent, assertInteriorMetadataConservation } from './chunk-interiors.mjs';
import { reviewRequirement } from './chunk-requirements.mjs';
const shopOverrides = JSON.parse(readFileSync(new URL('../data/sources/shop-overrides.json', import.meta.url), 'utf8'));
const contentAliases = JSON.parse(readFileSync(new URL('../data/contentAliases.json', import.meta.url), 'utf8'));
const contentOverrides = JSON.parse(readFileSync(new URL('../data/sources/chunk-content-overrides.json', import.meta.url), 'utf8'));
const slayerCorrections = JSON.parse(readFileSync(new URL('../data/sources/slayer-corrections.json', import.meta.url), 'utf8'));
const shortcutCorrections = JSON.parse(readFileSync(new URL('../data/sources/shortcut-corrections.json', import.meta.url), 'utf8'));
const REASONS = new Set([
  'interior-preserved', 'interior-unmapped', 'reviewed-content-override', 'interior-metadata-conserved',
  'base-record', 'section-merged', 'variant-name-cleaned', 'name-typo-corrected', 'quest-subpath-collapsed',
  'subarea-suffix-collapsed', 'named-location-unmappable', 'non-walkable-content',
  'empty-walkable-chunk', 'broad-quest-gate-suppressed', 'lite-cap',
  'duplicate-deduped', 'role-promoted-to-first', 'variant-collision-merged',
  'named-location-mapped', 'named-location-instance-only', 'named-location-non-purchasable',
  'reviewed-requirement-rewritten', 'diary-place-resolved', 'diary-place-partly-resolved',
]);

const cleanName = (value) => String(value).split('#')[0].trim();
// Reviewed spellings of shortcut objects the source misspells (data/sources/shortcut-corrections.json),
// applied to chunk object lists and shortcut rows alike so a shortcut still places by its object.
const OBJECT_RENAMES = new Map((shortcutCorrections.objectRenames ?? []).map((rename) => [rename.from, rename]));
const objectName = (value) => { const name = cleanName(value); return OBJECT_RENAMES.get(name)?.to ?? name; };
const stripWiki = (value) => String(value).replace(/~\|/g, '').replace(/\|~/g, '').trim();
const tidyReq = (value) => stripWiki(value).replace(/\s+/g, ' ').replace(/\s+Complete the quest$/i, '').replace(/\s+\d[a-z0-9]*$/i, '').trim();
const numericSort = (a, b) => +a - +b;

function buildSourceInventory(data) {
  const keys = [];
  const add = (category, sourceKey) => keys.push(`${category}\u0000${sourceKey}`);
  (data.walkableChunks ?? []).forEach((_, index) => add('walkableChunks', String(index)));
  for (const key of Object.keys(data.slayerMonsters ?? {})) add('slayerMonsters', key);
  for (const key of Object.keys(data.chunks ?? {})) add('chunks', key);
  for (const key of Object.keys(data.questSections ?? {})) add('questSections', key);
  for (const [category, entities] of Object.entries(data.taskUnlocks ?? {})) for (const [name, value] of Object.entries(entities)) for (const location of (Array.isArray(value) ? ['*'] : Object.keys(value ?? {}))) add('taskUnlocks', `${category}/${name}/${location}`);
  for (const [master, tasks] of Object.entries(data.slayerMasterTasks ?? {})) for (const monster of Object.keys(tasks)) add('slayerMasterTasks', `${master}/${monster}`);
  for (const [skill, challenges] of Object.entries(data.challenges ?? {})) for (const name of Object.keys(challenges)) add('challenges', `${skill}/${name}`);
  for (const key of Object.keys(data.drops ?? {})) add('drops', key);
  for (const key of Object.keys(data.shopItems ?? {})) add('shopItems', key);
  for (const key of Object.keys(data.mapOverlays ?? {})) add('mapOverlays', key);
  for (const [skill, methods] of Object.entries(data.skillItems ?? {})) for (const method of Object.keys(methods)) add('skillItems', `${skill}/${method}`);
  for (const key of Object.keys(data.searchTerms ?? {})) add('searchTerms', key);
  (data.rollingChunks?.bank ?? []).forEach((raw, index) => add('banks', `${raw}@${index}`));
  return keys;
}

function createAudit(sourceManifest, inventory) {
  const events = [];
  const expected = new Set(inventory);
  const add = (category, sourceKey, disposition, reason, targetKeys = [], terminal = true, detail) => {
    if (!REASONS.has(reason)) throw new Error(`Unknown chunk transform audit reason: ${reason}`);
    const event = { category, sourceKey: String(sourceKey), terminal, disposition, reason, targetKeys: [...targetKeys].map(String).sort() };
    if (detail) event.detail = detail;
    events.push(event);
  };
  const finish = () => {
    const terminals = new Map();
    for (const event of events) if (event.terminal) {
      const key = `${event.category}\u0000${event.sourceKey}`;
      if (!expected.has(key)) throw new Error(`Unexpected terminal chunk transform event: ${key}`);
      if (terminals.has(key)) throw new Error(`Duplicate terminal chunk transform event: ${key}`);
      terminals.set(key, event);
    }
    for (const key of expected) if (!terminals.has(key)) throw new Error(`Missing terminal chunk transform event: ${key}`);
    events.sort((a, b) => a.category.localeCompare(b.category) || a.sourceKey.localeCompare(b.sourceKey) || a.disposition.localeCompare(b.disposition) || a.reason.localeCompare(b.reason));
    const categoryTotals = {};
    for (const key of expected) { const [category] = key.split('\u0000'); const total = categoryTotals[category] ??= { source: 0, imported: 0, normalized: 0, excluded: 0, unresolved: 0 }; total.source++; }
    for (const event of terminals.values()) categoryTotals[event.category][event.disposition]++;
    for (const [category, total] of Object.entries(categoryTotals)) if (total.source !== total.imported + total.normalized + total.excluded + total.unresolved) throw new Error(`Unbalanced chunk transform audit category: ${category}`);
    return { schemaVersion: 1, policyVersion: sourceManifest.policyVersion, sourceCommit: sourceManifest.commit, categoryTotals, events };
  };
  return { add, finish };
}

function noteClean(audit, category, sourceKey, raw, target) {
  if (String(raw).includes('#')) audit.add(category, sourceKey, 'normalized', 'variant-name-cleaned', [target], false);
}

function mergeBlob(rec, blob, slayerReq, audit, sourceKey, isSection) {
  if (blob.Monster) for (const [raw, count] of Object.entries(blob.Monster)) {
    const name = cleanName(raw); noteClean(audit, 'chunks', sourceKey, raw, name);
    const req = slayerReq.get(raw) ?? slayerReq.get(name); const cur = rec.monsters.get(name);
    if (cur) { cur.count += count; if (req != null) cur.slayer = cur.slayer == null ? req : Math.min(cur.slayer, req); audit.add('chunks', sourceKey, 'normalized', 'duplicate-deduped', [name], false); }
    else rec.monsters.set(name, { count, slayer: req ?? null });
  }
  if (blob.NPC) for (const raw of Object.keys(blob.NPC)) { const name = cleanName(raw); noteClean(audit, 'chunks', sourceKey, raw, name); if (rec.npcs.has(name)) audit.add('chunks', sourceKey, 'normalized', 'duplicate-deduped', [name], false); rec.npcs.add(name); }
  if (blob.Object) for (const [raw, count] of Object.entries(blob.Object)) { const name = objectName(raw); noteClean(audit, 'chunks', sourceKey, raw, name); if (name !== cleanName(raw)) audit.add('chunks', sourceKey, 'normalized', 'name-typo-corrected', [name], false, OBJECT_RENAMES.get(cleanName(raw)).source); if (rec.objects.has(name)) audit.add('chunks', sourceKey, 'normalized', 'duplicate-deduped', [name], false); rec.objects.set(name, (rec.objects.get(name) ?? 0) + count); }
  if (blob.Shop) for (const raw of Object.keys(blob.Shop)) { const name = raw.replace(/\.$/, ''); if (rec.shops.has(name)) audit.add('chunks', sourceKey, 'normalized', 'duplicate-deduped', [name], false); rec.shops.add(name); }
  if (blob.Quest) for (const [raw, kind] of Object.entries(blob.Quest)) {
    const base = contentAliases.quests[raw] ?? cleanName(raw.split('/')[0]);
    if (raw.includes('/')) audit.add('chunks', sourceKey, 'normalized', 'quest-subpath-collapsed', [base], false);
    noteClean(audit, 'chunks', sourceKey, raw, base);
    const prior = rec.quests.get(base);
    if (kind === 'first' && prior !== 'first') { if (prior) audit.add('chunks', sourceKey, 'normalized', 'role-promoted-to-first', [base], false); rec.quests.set(base, 'first'); }
    else if (!prior) rec.quests.set(base, 'step');
    else audit.add('chunks', sourceKey, 'normalized', 'duplicate-deduped', [base], false);
  }
  if (blob.Diary) for (const [area, refs] of Object.entries(blob.Diary)) { if (rec.diaries.has(area)) audit.add('chunks', sourceKey, 'normalized', 'duplicate-deduped', [area], false); rec.diaries.set(area, [...new Set([rec.diaries.get(area) ?? '', String(refs)].flatMap(value => value.split(',').map(ref => ref.trim()).filter(Boolean)))].join(', ')); }
  if (blob.Clue) for (const [tier, count] of Object.entries(blob.Clue)) { if (rec.clues.has(tier)) audit.add('chunks', sourceKey, 'normalized', 'duplicate-deduped', [tier], false); rec.clues.set(tier, (rec.clues.get(tier) ?? 0) + count); }
  if (blob.Spawn) for (const raw of Object.keys(blob.Spawn)) { const name = cleanName(raw); noteClean(audit, 'chunks', sourceKey, raw, name); if (rec.spawns.has(name)) audit.add('chunks', sourceKey, 'normalized', 'duplicate-deduped', [name], false); rec.spawns.add(name); }
  if (isSection) audit.add('chunks', sourceKey, 'normalized', 'section-merged', [sourceKey], false);
}

function buildConnect(data) {
  const adj = new Map();
  const link = (a, b) => { if (a === b) return; if (!adj.has(a)) adj.set(a, new Set()); if (!adj.has(b)) adj.set(b, new Set()); adj.get(a).add(b); adj.get(b).add(a); };
  const eat = (id, blob) => { if (blob.Connect) for (const target of Object.keys(blob.Connect)) link(String(id), String(target)); };
  for (const [id, chunk] of Object.entries(data.chunks ?? {})) { eat(id, chunk); for (const section of Object.values(chunk.Sections ?? {})) eat(id, section); }
  return Object.fromEntries([...adj.entries()].map(([id, set]) => [id, [...set].sort()]));
}

function groupCanonical(entries, targetOf) {
  const groups = new Map();
  for (const entry of entries) {
    const target = targetOf(entry);
    const rows = groups.get(target) ?? [];
    rows.push(entry);
    groups.set(target, rows);
  }
  return groups;
}

function assertNoCanonicalCollisions(category, groups, sourceOf) {
  for (const [target, rows] of groups) {
    if (rows.length < 2) continue;
    throw new Error(`Unreviewed ${category} canonical collision: ${target} <= ${rows.map(sourceOf).join(', ')}`);
  }
}

function buildSlayerMasters(data, audit) {
  const out = {};
  for (const [master, tasks] of Object.entries(data.slayerMasterTasks ?? {})) {
    const taskEntries = Object.entries(tasks).map(([monster, info]) => ({ monster, info }));
    const groups = groupCanonical(taskEntries, ({ monster }) => cleanName(monster));
    assertNoCanonicalCollisions('slayerMasterTasks', groups, ({ monster }) => `${master}/${monster}`);
    const result = {};
    for (const { monster, info } of taskEntries) {
      const name = cleanName(monster); const entry = { weight: info.Weight ?? 1 };
      if (info.CombatLevel != null) entry.combat = info.CombatLevel;
      if (info.Chunks?.length) entry.locations = info.Chunks;
      if (info.Level != null) entry.slayer = info.Level;
      const req = Object.keys(info.Tasks ?? {}).map(stripWiki); if (req.length) entry.req = req;
      // Other skills the master asks for (Defence 20 for basilisks, Magic 50 for cave krakens).
      if (info.Skills && Object.keys(info.Skills).length) entry.skills = { ...info.Skills };
      // Krystilia assigns these only once "I Wildy More Slayer" is bought.
      if (info.KrystiliaSlayerCreatures) entry.unlock = 'I Wildy More Slayer';
      result[name] = entry;
      audit.add('slayerMasterTasks', `${master}/${monster}`, monster.includes('#') ? 'normalized' : 'imported', monster.includes('#') ? 'variant-name-cleaned' : 'base-record', [`${master}/${name}`]);
    }
    out[master] = result;
  }
  applySlayerCorrections(out);
  return out;
}

/**
 * Reviewed corrections to the source's Slayer rows, each with its wiki revision
 * (data/sources/slayer-corrections.json): fixes to its rows, rows it has that the
 * master never gives, the rows a Slayer reward adds (the source has only the
 * tasks a master gives without one), Konar's places it lacks, and each master's
 * boss task. utils/slayerAccuracy.test.ts checks every one reached
 * the generated rows; small test sources simply lack the masters.
 */
function applySlayerCorrections(masters) {
  for (const correction of slayerCorrections.corrections) {
    const row = masters[correction.master]?.[correction.task];
    if (!row) continue;
    if (row.req) {
      row.req = row.req.filter(req => !(correction.removeReq ?? []).includes(req));
      if (!row.req.length) delete row.req;
    }
    Object.assign(row, structuredClone(correction.set ?? {}));
  }
  // A place the source lists that the master never sends players to.
  for (const removal of slayerCorrections.removals ?? []) delete masters[removal.master]?.[removal.task];
  // Rewards' rows, then places the source lacks for a task it already has.
  for (const addition of [...slayerCorrections.additions, ...(slayerCorrections.places ?? [])]) {
    const tasks = masters[addition.master];
    // A row the source has since gained keeps the source's values; the test flags any difference.
    if (!tasks || tasks[addition.task]) continue;
    tasks[addition.task] = structuredClone(addition.row);
  }
  const { bossTasks } = slayerCorrections;
  for (const [master, rule] of Object.entries(bossTasks.masters)) {
    const tasks = masters[master];
    if (!tasks) continue;
    const bosses = bossTasks.bosses
      .filter(({ boss }) => (!rule.only || rule.only.includes(boss)) && !(rule.except ?? []).includes(boss))
      .map(({ boss, slayer, monsters, substitutes, quests, skills, anySkill }) => ({
        name: boss,
        monsters: [...(monsters ?? [boss]), ...((rule.noSubstitutes ?? []).includes(boss) ? [] : substitutes ?? [])],
        ...(slayer ? { slayer } : {}),
        // The Boss Slayer table's other requirements: a master assigns the boss only once they are met.
        ...(quests ? { quests } : {}),
        ...(skills ? { skills } : {}),
        ...(anySkill ? { anySkill } : {}),
      }));
    tasks.Bosses = { weight: rule.weight, unlock: bossTasks.unlock, bosses };
  }
}

function buildShortcuts(data, audit, accounted = new Set()) {
  const out = [];
  const renames = new Map(shortcutCorrections.renames.map((rename) => [`${rename.skill}/${rename.from}`, rename]));
  for (const [skill, challenges] of Object.entries(data.challenges ?? {})) for (const [name, info] of Object.entries(challenges)) {
    const sourceKey = `${skill}/${name}`;
    if (!(info.Category ?? []).includes('Shortcut')) {
      if (!accounted.has(sourceKey)) audit.add('challenges', sourceKey, 'excluded', 'non-walkable-content', []);
      continue;
    }
    const rename = renames.get(`${skill}/${stripWiki(name)}`);
    const shortcutName = rename?.to ?? stripWiki(name);
    const target = `${skill}/${shortcutName}`;
    const objects = (info.Objects ?? []).map(objectName);
    out.push({ name: shortcutName, skill, level: info.Level ?? 1, objects, chunks: info.Chunks ?? [] });
    audit.add('challenges', sourceKey, name.includes('#') ? 'normalized' : 'imported', name.includes('#') ? 'variant-name-cleaned' : 'base-record', [target]);
    if (rename) audit.add('overrides', `shortcut-name/${skill}/${rename.from}`, 'normalized', 'name-typo-corrected', [target], false, rename.source);
    for (const raw of info.Objects ?? []) {
      const objectRename = OBJECT_RENAMES.get(cleanName(raw));
      if (objectRename) audit.add('overrides', `shortcut-object/${skill}/${shortcutName}/${objectRename.from}`, 'normalized', 'name-typo-corrected', [target], false, objectRename.source);
    }
  }
  applyShortcutCorrections(out, audit);
  return out;
}

/**
 * Reviewed corrections to the source's shortcut rows, each from the shortcut's
 * own Wiki page (data/sources/shortcut-corrections.json): a level the source
 * has wrong, and rows it lacks (a second skill a shortcut needs, or a shortcut
 * it has no challenge for). An addition goes after its anchor row and only when
 * the source has that anchor and not the row itself, so small test sources and
 * a source that has since gained the row are left alone. Each is recorded in
 * the ledger; utils/shortcutReach.content.test.ts checks they reached the output.
 */
function applyShortcutCorrections(rows, audit) {
  for (const correction of shortcutCorrections.levels) {
    const row = rows.find((entry) => entry.name === correction.name && entry.skill === correction.skill);
    if (!row || row.level === correction.level) continue;
    row.level = correction.level;
    audit.add('overrides', `shortcut-level/${correction.skill}/${correction.name}`, 'normalized', 'reviewed-requirement-rewritten', [`${correction.skill}/${correction.name}`], false, correction.source);
  }
  for (const addition of shortcutCorrections.additions) {
    const { row } = addition;
    if (rows.some((entry) => entry.name === row.name && entry.skill === row.skill)) continue;
    const anchor = rows.findLastIndex((entry) => entry.name === addition.anchor);
    if (anchor < 0) continue;
    rows.splice(anchor + 1, 0, structuredClone(row));
    audit.add('overrides', `shortcut-add/${row.skill}/${row.name}`, 'normalized', 'reviewed-content-override', [`${row.skill}/${row.name}`], false, addition.source);
  }
}
function buildDrops(data, audit) {
  const out = {};
  const rows = Object.entries(data.drops ?? {}).map(([rawKey, table]) => ({ rawKey, table }));
  const groups = groupCanonical(rows, ({ rawKey }) => cleanName(rawKey));
  for (const [target, sources] of groups) {
    const items = [...new Set(sources.flatMap(({ table }) => Object.keys(table).map(cleanName)))].sort();
    if (items.length) out[target] = items;
    const collision = sources.length > 1;
    const groupSources = sources.map(({ rawKey }) => rawKey).sort();
    for (const { rawKey, table } of sources) {
      const cleaned = rawKey !== target || Object.keys(table).some((item) => cleanName(item) !== item);
      const detail = collision
        ? `Merged raw drop table "${rawKey}" into canonical "${target}" using sorted unique item union across: ${groupSources.join(', ')}`
        : undefined;
      audit.add(
        'drops',
        rawKey,
        collision || cleaned ? 'normalized' : items.length ? 'imported' : 'excluded',
        collision ? 'variant-collision-merged' : cleaned ? 'variant-name-cleaned' : items.length ? 'base-record' : 'non-walkable-content',
        items.length ? [target] : [],
        true,
        detail,
      );
    }
  }
  return out;
}

function buildShopItems(data, audit) {
  const out = {};
  const rows = Object.entries(data.shopItems ?? {}).map(([rawKey, items]) => ({ rawKey, items }));
  const groups = groupCanonical(rows, ({ rawKey }) => rawKey.replace(/\.$/, ''));
  assertNoCanonicalCollisions('shopItems', groups, ({ rawKey }) => rawKey);
  for (const { rawKey, items } of rows) {
    const target = rawKey.replace(/\.$/, '');
    out[target] = Object.keys(items).map(cleanName).sort();
    const normalized = rawKey !== target || Object.keys(items).some((item) => cleanName(item) !== item);
    audit.add('shopItems', rawKey, normalized ? 'normalized' : 'imported', normalized ? 'variant-name-cleaned' : 'base-record', [target]);
  }
  return out;
}

function buildOverlays(data, audit) {
  const out = {};
  const rows = Object.entries(data.mapOverlays ?? {}).map(([rawKey, points]) => ({ rawKey, points }));
  const groups = groupCanonical(rows, ({ rawKey }) => rawKey.split('|')[0].trim());
  assertNoCanonicalCollisions('mapOverlays', groups, ({ rawKey }) => rawKey);
  for (const { rawKey, points } of rows) {
    const target = rawKey.split('|')[0].trim();
    if (!Array.isArray(points) || !points.length) {
      audit.add('mapOverlays', rawKey, 'excluded', 'non-walkable-content', []);
      continue;
    }
    out[target] = points.map((point) => {
      const item = { x: point.x, y: point.y, cx: Math.floor(point.x / 64), cy: Math.floor(point.y / 64) };
      if (point.type) item.t = point.type;
      if (point.text) item.h = stripWiki(point.text);
      return item;
    });
    audit.add('mapOverlays', rawKey, rawKey === target ? 'imported' : 'normalized', rawKey === target ? 'base-record' : 'variant-name-cleaned', [target]);
  }
  return out;
}

function buildSkillList(sources) {
  const byItem = new Map();
  for (const { method, items } of sources) {
    for (const [rawItem, stages] of Object.entries(items)) {
      const item = cleanName(rawItem);
      const evidence = byItem.get(item) ?? new Map();
      for (const [stage, rate] of Object.entries(stages)) {
        const key = `${rawItem}\u0000${stage}\u0000${rate}`;
        const contribution = evidence.get(key) ?? {
          rawItem,
          stage: String(stage),
          rate: String(rate),
          methods: new Set(),
        };
        contribution.methods.add(stripWiki(method));
        evidence.set(key, contribution);
      }
      byItem.set(item, evidence);
    }
  }
  return [...byItem.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([item, evidence]) => {
    const contributions = [...evidence.values()].sort((a, b) =>
      a.stage.localeCompare(b.stage, 'en', { numeric: true }) ||
      a.rate.localeCompare(b.rate, 'en', { numeric: true }) ||
      a.rawItem.localeCompare(b.rawItem)
    );
    const rawItems = new Set(contributions.map(({ rawItem }) => rawItem));
    if (contributions.length === 1 && rawItems.size === 1) {
      return [item, contributions[0].rate];
    }
    const stageCounts = new Map();
    for (const { stage } of contributions) stageCounts.set(stage, (stageCounts.get(stage) ?? 0) + 1);
    const rateString = contributions.map(({ rawItem, stage, rate, methods }) => {
      const context = rawItems.size > 1
        ? ` (${rawItem})`
        : stageCounts.get(stage) > 1
          ? ` (${[...methods].sort().join(' + ')})`
          : '';
      return `${stage} @ ${rate}${context}`;
    }).join(', ');
    return [item, rateString];
  });
}

function buildSkillItems(data, audit) {
  const out = {};
  const rows = [];
  for (const [skill, methods] of Object.entries(data.skillItems ?? {})) {
    for (const [method, items] of Object.entries(methods)) rows.push({ skill, method, items });
  }
  const groups = groupCanonical(rows, ({ skill, method }) => `${stripWiki(skill)}\u0000${cleanName(stripWiki(method))}`);
  for (const [canonical, sources] of groups) {
    const [targetSkill, targetMethod] = canonical.split('\u0000');
    const collision = sources.length > 1;
    const list = buildSkillList(sources);
    if (list.length) {
      const methods = out[targetSkill] ?? {};
      methods[targetMethod] = list;
      out[targetSkill] = methods;
    }
    const groupSources = sources.map(({ skill, method }) => `${skill}/${method}`).sort();
    for (const { skill, method, items } of sources) {
      const sourceKey = `${skill}/${method}`;
      const normalized = stripWiki(skill) !== skill || cleanName(stripWiki(method)) !== method || Object.keys(items).some((item) => cleanName(item) !== item);
      const detail = collision
        ? `Merged raw skill method "${sourceKey}" into canonical "${targetSkill}/${targetMethod}" using item + stage + rate union across: ${groupSources.join(', ')}`
        : undefined;
      audit.add(
        'skillItems',
        sourceKey,
        collision || normalized ? 'normalized' : list.length ? 'imported' : 'excluded',
        collision ? 'variant-collision-merged' : normalized ? 'variant-name-cleaned' : list.length ? 'base-record' : 'non-walkable-content',
        list.length ? [`${targetSkill}/${targetMethod}`] : [],
        true,
        detail,
      );
    }
  }
  return out;
}
function buildBanks(data, audit, bankLocationRegistry) {
  const upstream = new Set();
  for (const [index, raw] of (data.rollingChunks?.bank ?? []).entries()) {
    const sourceKey = `${raw}@${index}`, base = String(raw).split('-')[0];
    if (!/^\d+$/.test(base)) { audit.add('banks', sourceKey, 'excluded', 'non-walkable-content', []); continue; }
    const duplicate = upstream.has(base); upstream.add(base);
    audit.add('banks', sourceKey, duplicate || String(raw).includes('-') ? 'normalized' : 'imported', duplicate ? 'duplicate-deduped' : String(raw).includes('-') ? 'subarea-suffix-collapsed' : 'base-record', [base]);
  }
  const banks = new Set(upstream);
  for (const location of bankLocationRegistry?.locations ?? []) banks.add(String(location.id));
  return { banks: [...banks].sort(numericSort), upstreamCount: upstream.size };
}
function buildTags(data, chunkRecs, interiors, shopItems, drops) {
  const maps = { Items: new Map(), Monsters: new Map(), NPCs: new Map(), Objects: new Map() };
  const byHost = table => {
    const result = new Map();
    for (const [name, items] of Object.entries(table)) result.set(name.toLowerCase(), [...new Set([...(result.get(name.toLowerCase()) ?? []), ...items])]);
    return result;
  };
  const monsterItems = byHost(drops), shopStock = byHost(shopItems);
  const add = (map, name, id) => {
    const key = name.toLowerCase(), set = map.get(key) ?? new Set();
    set.add(id); map.set(key, set);
  };
  const index = (id, entry) => {
    for (const [name] of entry.m ?? []) {
      add(maps.Monsters, name, id);
      for (const item of monsterItems.get(name.toLowerCase()) ?? []) add(maps.Items, item, id);
    }
    for (const name of entry.p ?? []) add(maps.NPCs, name, id);
    for (const [name] of entry.o ?? []) add(maps.Objects, name, id);
    for (const shop of entry.s ?? []) for (const item of shopStock.get(shop.toLowerCase()) ?? []) add(maps.Items, item, id);
    for (const item of entry.i ?? []) add(maps.Items, item, id);
  };
  for (const [id, entry] of Object.entries(chunkRecs)) index(id, entry);
  for (const interior of Object.values(interiors)) for (const entrance of interior.entrances) index(entrance.chunkId, interior.content);
  const out = {};
  for (const [key, names] of Object.entries(data.searchTerms ?? {})) {
    const [tag, type] = key.split('|'), map = maps[type];
    if (!tag || !map) continue;
    const set = out[tag] ?? new Set();
    for (const raw of Object.keys(names)) for (const id of map.get(cleanName(raw).toLowerCase()) ?? []) set.add(id);
    if (set.size) out[tag] = set;
  }
  return Object.fromEntries(Object.entries(out).map(([tag, set]) => [tag, [...set].sort(numericSort)]));
}

function applyReviewedContent(data, chunks, interiors, taskUnlocks, audit) {
  const validChunks = new Set((data.walkableChunks ?? []).map(String));
  const entries = [...Object.values(chunks), ...Object.values(interiors).map(interior => interior.content)];
  for (const override of contentOverrides.questStarts) {
    // Tiny transform fixtures and unrelated future exports must not gain phantom locations.
    const hasIdentity = entries.some(entry => override.name in (entry.q ?? {}));
    const hasRfdParent = override.name.startsWith('RFD:') && entries.some(entry => Object.keys(entry.q ?? {}).some(name => name.startsWith('RFD:')));
    if (!hasIdentity && !hasRfdParent) continue;
    const targets = override.firstChunks.filter(id => validChunks.has(id));
    if (!targets.length) continue;
    if (override.replaceFirst) for (const entry of entries) if (entry.q?.[override.name] === 'first') entry.q[override.name] = 'step';
    for (const id of targets) ((chunks[id] ??= {}).q ??= {})[override.name] = 'first';
    audit.add('overrides', `quest/${override.name}`, 'normalized', 'reviewed-content-override', targets, false, override.source);
  }
  // A quest step the export files under the wrong chunk moves to its reviewed chunk.
  for (const override of contentOverrides.questSteps ?? []) {
    if (!entries.some(entry => override.name in (entry.q ?? {}))) continue;
    const targets = override.toChunks.filter(id => validChunks.has(id));
    if (!targets.length) continue;
    for (const id of override.fromChunks) {
      const q = chunks[id]?.q;
      if (q?.[override.name] !== 'step') continue;
      delete q[override.name];
      if (!Object.keys(q).length) delete chunks[id].q;
    }
    for (const id of targets) ((chunks[id] ??= {}).q ??= {})[override.name] ??= 'step';
    audit.add('overrides', `quest-step/${override.name}`, 'normalized', 'reviewed-content-override', targets, false, override.source);
  }
  for (const override of contentOverrides.npcs) {
    if (!validChunks.has(override.chunkId)) continue;
    const expected = String(Math.floor(override.x / 64) * 256 + Math.floor(override.y / 64));
    if (expected !== override.chunkId) throw new Error(`Reviewed NPC coordinate disagrees: ${override.name}`);
    const entry = chunks[override.chunkId] ??= {};
    entry.p = [...new Set([...(entry.p ?? []), override.name])].sort();
    ((taskUnlocks.NPCs ??= {})[override.name] ??= {})[override.chunkId] = override.requirements;
    audit.add('overrides', `npc/${override.name}`, 'normalized', 'reviewed-content-override', [override.chunkId], false, override.source);
  }
  for (const site of contentOverrides.surfaceQuestSites ?? []) {
    if (!validChunks.has(site.chunkId)) continue;
    const entry = chunks[site.chunkId] ??= {};
    (entry.q ??= {})[site.name] ??= 'step';
    const objects = new Map(entry.o);
    for (const [name, count] of Object.entries(site.objects)) {
      objects.set(name, count);
      ((taskUnlocks.Objects ??= {})[name] ??= {})[site.chunkId] = site.requirements;
    }
    entry.o = [...objects];
    audit.add('overrides', `quest-site/${site.name}`, 'normalized', 'reviewed-content-override', [site.chunkId], false, site.source);
  }
  // Reviewed requirements for one entity in one chunk, in place of the source's, such as the
  // tier each Farming Guild patch is in. A chunk without the entity gains nothing.
  for (const override of contentOverrides.entityRequirements ?? []) {
    if (!hasEntity(chunks[override.chunkId], override.category, override.name)) continue;
    ((taskUnlocks[override.category] ??= {})[override.name] ??= {})[override.chunkId] = [...override.requirements].sort();
    audit.add('overrides', `requirements/${override.category}/${override.name}/${override.chunkId}`, 'normalized', 'reviewed-content-override', [override.chunkId], false, override.source);
  }
  // Entities the source still lists in an interior the game has since emptied of them, such as the
  // monsters the 2020 overhaul moved out of the Revenant Caves.
  for (const override of contentOverrides.interiorEntityRemovals ?? []) {
    const field = ENTITY_FIELDS[override.category];
    if (!field) throw new Error(`Unknown reviewed removal category: ${override.category}`);
    const kind = REQUIREMENT_KINDS[override.category], names = new Set(override.names), touched = [];
    for (const [id, interior] of Object.entries(interiors)) {
      if (interior.name !== override.interior) continue;
      const before = interior.content[field] ?? [];
      const kept = before.filter(value => !names.has(Array.isArray(value) ? value[0] : value));
      if (kept.length === before.length) continue;
      if (kept.length) interior.content[field] = kept; else delete interior.content[field];
      for (const name of names) delete interior.requirements?.[kind]?.[name];
      if (interior.requirements?.[kind] && !Object.keys(interior.requirements[kind]).length) delete interior.requirements[kind];
      touched.push(id);
    }
    if (touched.length) audit.add('overrides', `removal/${override.interior}/${override.category}`, 'normalized', 'reviewed-content-override', touched, false, override.source);
  }
}

// NPCs the game renamed or moved (npcRenames) and NPCs and objects it removed (removedEntities),
// each from its Wiki page (data/sources/chunk-content-overrides.json). It runs before shops are
// placed, so a shop placed by its owner finds the owner's current name.
function applyReviewedEntityChanges(data, chunks, interiors, taskUnlocks, audit) {
  const validChunks = new Set((data.walkableChunks ?? []).map(String));
  for (const rename of contentOverrides.npcRenames ?? []) {
    const expected = String(Math.floor(rename.x / 64) * 256 + Math.floor(rename.y / 64));
    if (expected !== rename.chunkId) throw new Error(`Reviewed NPC rename coordinate disagrees: ${rename.from}`);
    const fromId = rename.fromChunkId ?? rename.chunkId, from = chunks[fromId];
    if (!from?.p?.includes(rename.from) || !validChunks.has(rename.chunkId)) continue;
    from.p = from.p.filter(name => name !== rename.from);
    if (!from.p.length) delete from.p;
    const to = chunks[rename.chunkId] ??= {};
    to.p = [...new Set([...(to.p ?? []), rename.to])].sort();
    const unlocks = taskUnlocks.NPCs?.[rename.from];
    if (unlocks?.[fromId]) {
      ((taskUnlocks.NPCs[rename.to] ??= {})[rename.chunkId] ??= unlocks[fromId]);
      delete unlocks[fromId];
      if (!Object.keys(unlocks).length) delete taskUnlocks.NPCs[rename.from];
    }
    audit.add('overrides', `npc-rename/${rename.from}`, 'normalized', 'reviewed-content-override', [rename.chunkId], false, rename.source);
  }
  for (const removal of contentOverrides.removedEntities ?? []) {
    const field = ENTITY_FIELDS[removal.category];
    if (!field) throw new Error(`Unknown reviewed removal category: ${removal.category}`);
    const kind = REQUIREMENT_KINDS[removal.category], touched = [];
    const drop = (id, entry) => {
      const before = entry?.[field] ?? [];
      const kept = before.filter(value => (Array.isArray(value) ? value[0] : value) !== removal.name);
      if (kept.length === before.length) return;
      if (kept.length) entry[field] = kept; else delete entry[field];
      touched.push(id);
    };
    for (const [id, entry] of Object.entries(chunks)) drop(id, entry);
    for (const [id, interior] of Object.entries(interiors)) {
      drop(id, interior.content);
      if (interior.requirements?.[kind]?.[removal.name]) delete interior.requirements[kind][removal.name];
      if (interior.requirements?.[kind] && !Object.keys(interior.requirements[kind]).length) delete interior.requirements[kind];
    }
    if (taskUnlocks[removal.category]?.[removal.name]) delete taskUnlocks[removal.category][removal.name];
    if (touched.length) audit.add('overrides', `removed/${removal.category}/${removal.name}`, 'normalized', 'reviewed-content-override', touched, false, removal.source);
  }
}

const REQUIREMENT_KINDS = { Monsters: 'monster', NPCs: 'npc', Objects: 'object', Shops: 'shop', Spawns: 'spawn' };

const ENTITY_FIELDS = { Monsters: 'm', NPCs: 'p', Objects: 'o', Shops: 's', Spawns: 'i' };

function hasEntity(entry, category, name) {
  const field = ENTITY_FIELDS[category];
  if (!field) throw new Error(`Unknown reviewed requirement category: ${category}`);
  return (entry?.[field] ?? []).some((value) => (Array.isArray(value) ? value[0] : value) === name);
}

/**
 * A reviewed shop's requirements where it stands (data/sources/shop-overrides.json): the
 * source's, less those the record replaces, with the record's own, such as the activity whose
 * currency a reward shop takes. A shop left with none loses its entry.
 */
function reviewShopRequirements(override, requirementsByKey, key) {
  if (!override.requirements?.length && !override.replaces?.length) return;
  const kept = (requirementsByKey[key] ?? []).filter(requirement => !(override.replaces ?? []).includes(requirement));
  const requirements = [...new Set([...kept, ...(override.requirements ?? [])])].sort();
  if (requirements.length) requirementsByKey[key] = requirements;
  else delete requirementsByKey[key];
}

function cleanReqs(values, audit, sourceKey, category) {
  const result = new Set(); let duplicated = false;
  for (const value of values) for (const raw of Object.keys(value ?? {})) {
    const clean = stripWiki(raw).replace(/\s+/g, ' ').trim();
    if (!clean) continue;
    // Reviewed wording (scripts/chunk-requirements.mjs): a dropped tag, or a requirement rewritten.
    const reviewed = reviewRequirement(clean);
    if (reviewed.length !== 1 || reviewed[0] !== clean) audit.add(category, sourceKey, 'normalized', 'reviewed-requirement-rewritten', reviewed, false, clean);
    for (const requirement of reviewed) { if (result.has(requirement)) duplicated = true; result.add(requirement); }
  }
  if (duplicated) audit.add(category, sourceKey, 'normalized', 'duplicate-deduped', [...result], false);
  return [...result].sort();
}

function buildQuestSections(data, audit) {
  const raw = {}, entries = Object.entries(data.questSections ?? {});
  for (const [location, values] of entries) {
    const base = String(location).split('-')[0];
    if (!/^\d+$/.test(base)) { audit.add('questSections', location, 'unresolved', 'named-location-unmappable', []); continue; }
    const reqs = (Array.isArray(values) ? values : []).map((value) => typeof value === 'string' ? tidyReq(value) : '').filter(Boolean);
    if (String(location).includes('-')) audit.add('questSections', location, 'normalized', 'subarea-suffix-collapsed', [base], false);
    raw[base] = [...new Set([...(raw[base] ?? []), ...reqs])].sort();
  }
  const counts = {}; for (const reqs of Object.values(raw)) for (const req of reqs) counts[req] = (counts[req] ?? 0) + 1;
  const out = {};
  for (const [location, values] of entries) {
    const base = String(location).split('-')[0]; if (!/^\d+$/.test(base)) continue;
    const reqs = (Array.isArray(values) ? values : []).map((value) => typeof value === 'string' ? tidyReq(value) : '').filter(Boolean);
    const kept = reqs.filter((req) => counts[req] <= 150);
    if (kept.length) out[base] = [...new Set([...(out[base] ?? []), ...kept])].sort();
    const broad = reqs.length > 0 && kept.length === 0;
    audit.add('questSections', location, broad ? 'excluded' : String(location).includes('-') ? 'normalized' : 'imported', broad ? 'broad-quest-gate-suppressed' : String(location).includes('-') ? 'subarea-suffix-collapsed' : 'base-record', kept.length ? [base] : []);
  }
  return out;
}

function buildTaskUnlocks(data, audit, namedLocationIndex) {
  const out = {};
  for (const [category, entities] of Object.entries(data.taskUnlocks ?? {})) {
    const result = {};
    for (const [rawName, value] of Object.entries(entities)) {
      // A shop keeps the name the chunk lists give it, without the source's trailing full stop,
      // so its requirements reach the shop where it stands.
      const name = category === 'Shops' ? cleanName(rawName).replace(/\.$/, '') : cleanName(rawName);
      const renamed = rawName.includes('#') || name !== cleanName(rawName);
      const locations = Array.isArray(value) ? [['*', value]] : Object.entries(value ?? {}), byChunk = result[name] ?? {};
      for (const [location, requirements] of locations) {
        const sourceKey = `${category}/${rawName}/${location}`;
        if (!Array.isArray(requirements)) { audit.add('taskUnlocks', sourceKey, 'excluded', 'non-walkable-content', []); continue; }
        if (location !== '*') {
          const base = String(location).split('-')[0];
          if (!/^\d+$/.test(base)) {
            const namedLocation = namedLocationIndex.get(location);
            if (!namedLocation) { audit.add('taskUnlocks', sourceKey, 'unresolved', 'named-location-unmappable', []); continue; }
            if (namedLocation.disposition === 'instance-only') { audit.add('taskUnlocks', sourceKey, 'excluded', 'named-location-instance-only', []); continue; }
            if (namedLocation.disposition === 'non-purchasable') { audit.add('taskUnlocks', sourceKey, 'excluded', 'named-location-non-purchasable', []); continue; }
            if (namedLocation.disposition !== 'mapped') { audit.add('taskUnlocks', sourceKey, 'unresolved', 'named-location-unmappable', []); continue; }

            const reqs = cleanReqs(requirements, audit, sourceKey, 'taskUnlocks');
            const entranceChunks = (namedLocation.entrances ?? []).map(({ chunkId }) => String(chunkId));
            const chunkIds = [...new Set(entranceChunks)].sort(numericSort);
            const targetKeys = reqs.length ? chunkIds.map((chunkId) => `${name}/${chunkId}`) : [];
            const duplicate = entranceChunks.length !== chunkIds.length || chunkIds.some((chunkId) => Boolean(byChunk[chunkId]));
            if (renamed) audit.add('taskUnlocks', sourceKey, 'normalized', 'variant-name-cleaned', targetKeys, false);
            if (duplicate) audit.add('taskUnlocks', sourceKey, 'normalized', 'duplicate-deduped', targetKeys, false);
            if (reqs.length) for (const chunkId of chunkIds) byChunk[chunkId] = [...new Set([...(byChunk[chunkId] ?? []), ...reqs])].sort();
            audit.add('taskUnlocks', sourceKey, 'normalized', 'named-location-mapped', targetKeys);
            continue;
          }
          const reqs = cleanReqs(requirements, audit, sourceKey, 'taskUnlocks'), duplicate = Boolean(byChunk[base]);
          if (reqs.length) byChunk[base] = [...new Set([...(byChunk[base] ?? []), ...reqs])].sort();
          const normalized = renamed || String(location).includes('-') || duplicate;
          audit.add('taskUnlocks', sourceKey, normalized ? 'normalized' : 'imported', duplicate ? 'duplicate-deduped' : renamed ? 'variant-name-cleaned' : String(location).includes('-') ? 'subarea-suffix-collapsed' : 'base-record', reqs.length ? [`${name}/${base}`] : []);
        } else {
          const reqs = cleanReqs(requirements, audit, sourceKey, 'taskUnlocks'), duplicate = Boolean(byChunk['*']);
          if (reqs.length) byChunk['*'] = [...new Set([...(byChunk['*'] ?? []), ...reqs])].sort();
          audit.add('taskUnlocks', sourceKey, renamed || duplicate ? 'normalized' : 'imported', duplicate ? 'duplicate-deduped' : renamed ? 'variant-name-cleaned' : 'base-record', reqs.length ? [`${name}/*`] : []);
        }
      }
      if (Object.keys(byChunk).length) result[name] = byChunk;
    }
    if (Object.keys(result).length) out[category] = result;
  }
  return out;
}
const DIARY_TASK = /^~\|(.+) Diary#(Easy|Medium|Hard|Elite)\|~ Task (\d+)$/;
const DIARY_TIER_CODE = { Easy: 'EA', Medium: 'MD', Hard: 'HD', Elite: 'EL' };

/**
 * Where the export places each Achievement Diary task (challenges.Diary[*].Chunks),
 * keyed as the chunks' own diary codes are ("Kourend & Kebos|EA2"), as surface
 * chunk ids. A chunk id keeps its base ("10547-1" is 10547); a "[+]" group
 * (codeItems.chunksPlus) is expanded; an interior or named location (a
 * dungeon, "Barrows Crypts") stands for its entrances, the ones with no
 * requirement first, as the chunk refs of an interior do. A name with no
 * entrance (a player-owned house) is left out and noted in the ledger.
 */
function buildDiaryChunks(data, interiors, namedLocationIndex, audit) {
  const walkable = new Set((data.walkableChunks ?? []).map(String));
  const groups = data.codeItems?.chunksPlus ?? {};
  const interiorsByName = new Map();
  for (const interior of Object.values(interiors)) {
    const key = interior.name.toLowerCase();
    interiorsByName.set(key, [...(interiorsByName.get(key) ?? []), interior]);
  }
  const entrancesOf = (entrances) => {
    const free = entrances.filter((entrance) => !entrance.requirements?.length);
    return [...new Set((free.length ? free : entrances).map((entrance) => String(entrance.chunkId)))];
  };
  const resolve = (raw, seen) => {
    const value = String(raw);
    const numeric = /^(\d+)(?:-\w+)?$/.exec(value);
    if (numeric && walkable.has(numeric[1])) return { chunks: [numeric[1]], normalized: value !== numeric[1] };
    if (value.endsWith('[+]')) {
      if (seen.has(value) || !Array.isArray(groups[value])) return { chunks: [], unresolved: [value] };
      const parts = groups[value].map((member) => resolve(member, new Set([...seen, value])));
      return { chunks: parts.flatMap((part) => part.chunks), unresolved: parts.flatMap((part) => part.unresolved ?? []), normalized: true };
    }
    const base = value.split('#')[0];
    const named = namedLocationIndex.get(value) ?? namedLocationIndex.get(base);
    if (named?.disposition === 'mapped' && named.entrances?.length) return { chunks: entrancesOf(named.entrances), normalized: true };
    const interior = [interiors[numeric?.[1] ?? value], interiors[base]].filter(Boolean);
    const byName = interior.length ? interior : interiorsByName.get(value.toLowerCase()) ?? interiorsByName.get(base.toLowerCase()) ?? [];
    const entrances = byName.flatMap((record) => record.entrances);
    if (entrances.length) return { chunks: entrancesOf(entrances), normalized: true };
    return { chunks: [], unresolved: [value] };
  };
  const out = {};
  const accounted = new Set();
  for (const [name, info] of Object.entries(data.challenges?.Diary ?? {})) {
    const task = DIARY_TASK.exec(name);
    if (!task || !Array.isArray(info.Chunks) || !info.Chunks.length) continue;
    const sourceKey = `Diary/${name}`;
    const key = `${task[1].replace(' and ', ' & ')}|${DIARY_TIER_CODE[task[2]]}${task[3]}`;
    const parts = info.Chunks.map((raw) => resolve(raw, new Set()));
    const chunks = [...new Set(parts.flatMap((part) => part.chunks))].sort(numericSort);
    const unresolved = [...new Set(parts.flatMap((part) => part.unresolved ?? []))].sort();
    accounted.add(sourceKey);
    if (!chunks.length) { audit.add('challenges', sourceKey, 'unresolved', 'named-location-unmappable', [], true, `No entrance for ${unresolved.join(', ')}`); continue; }
    out[key] = chunks;
    const target = [`diaryChunks/${key}`];
    if (unresolved.length) audit.add('challenges', sourceKey, 'normalized', 'diary-place-partly-resolved', target, true, `No entrance for ${unresolved.join(', ')}`);
    else if (parts.some((part) => part.normalized)) audit.add('challenges', sourceKey, 'normalized', 'diary-place-resolved', target);
    else audit.add('challenges', sourceKey, 'imported', 'base-record', target);
  }
  return { diaryChunks: Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b))), accounted };
}

function addBaseRecords(audit, category, value) {
  const entries = Array.isArray(value) ? value.map((item, index) => [String(index), item]) : Object.entries(value ?? {});
  for (const [key] of entries) audit.add(category, key, 'imported', 'base-record', [key]);
}

function buildLite(doc, audit) {
  const PATCH_RE = /patch|allotment|vinery|grape ?vine|seaweed/i;
  const POI_RE = /\bbank\b|altar|anvil|furnace|cooking range|\brange\b|spinning wheel|loom|pottery|deposit box|grand exchange|obelisk|fairy ring|spirit tree|charter|slayer master/i;
  const flat = (items) => (items ?? []).map((item) => Array.isArray(item) ? item[0] : item).filter(Boolean);
  const cap = (items, length, id, kind) => { const unique = [...new Set(items)]; if (unique.length > length) audit.add('lite', `${id}/${kind}`, 'normalized', 'lite-cap', unique.slice(0, length), false, `${unique.length} source values capped at ${length}`); return unique.slice(0, length); };
  const lite = {};
  const projected = Object.fromEntries(Object.entries(doc.chunks ?? {}).map(([id, chunk]) => [id, { ...chunk }]));
  for (const interior of Object.values(doc.interiors ?? {})) for (const entrance of interior.entrances) {
    const chunk = projected[entrance.chunkId] ??= {};
    for (const field of ['m', 's', 'o']) chunk[field] = [...(chunk[field] ?? []), ...(interior.content[field] ?? [])];
    chunk.inside = [...new Set([...(chunk.inside ?? []), interior.name])];
  }
  for (const [id, chunk] of Object.entries(projected)) {
    const region = +id; if (!Number.isFinite(region)) continue; const cx = region >> 8, cy = region & 255;
    const mon = cap([...(chunk.m ?? [])].sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0)).map((value) => value[0]).filter(Boolean), 6, id, 'mon');
    const shop = cap(flat(chunk.s), 8, id, 'shop'); const objects = flat(chunk.o);
    const farm = cap(objects.filter((name) => PATCH_RE.test(name)), 8, id, 'farm'); const poi = cap(objects.filter((name) => POI_RE.test(name) && !PATCH_RE.test(name)), 8, id, 'poi');
    const entry = {}; if (chunk.inside?.length) entry.inside = chunk.inside; if (mon.length) entry.mon = mon; if (shop.length) entry.shop = shop; if (farm.length) entry.farm = farm; if (poi.length) entry.poi = poi; if (Object.keys(entry).length) lite[`${cx},${cy}`] = entry;
  }
  return `// AUTO-GENERATED by scripts/sync-chunk-content.mjs — do not edit by hand.\n// Slim per-chunk "what's here" summary for the RuneLite bundle export.\n// Keyed "cx,cy"; categories: mon(sters) / shop(s) / farm (patches) / poi (banks, altars…).\n\nexport type ChunkContentEntry = { mon?: string[]; shop?: string[]; farm?: string[]; poi?: string[]; inside?: string[] };\nexport const CHUNK_CONTENT_LITE: Record<string, ChunkContentEntry> = ${JSON.stringify(lite)};\n`;
}

/** Spelling slips in the Chunk Picker's place names, corrected to the Wiki's spelling. */
export const CHUNK_NAME_CORRECTIONS = Object.freeze({
  'North Rantz Penninsula': 'North Rantz Peninsula',
});

export function transformChunkContent(data, sourceManifest, namedLocationRegistry = null, bankLocationRegistry = null) {
  const namedLocationIndex = namedLocationRegistry
    ? indexNamedTaskUnlockRegistry(namedLocationRegistry) : new Map();
  const audit = createAudit(sourceManifest, buildSourceInventory(data)); const walkable = new Set((data.walkableChunks ?? []).map(String)); const slayerReq = new Map(Object.entries(data.slayerMonsters ?? {}));
  addBaseRecords(audit, 'walkableChunks', data.walkableChunks ?? []); addBaseRecords(audit, 'slayerMonsters', data.slayerMonsters ?? {});
  const interiors = buildInteriorContent(data, namedLocationRegistry, (blob, id) => {
    const rec = { monsters: new Map(), npcs: new Set(), objects: new Map(), shops: new Set(), quests: new Map(), diaries: new Map(), clues: new Map(), spawns: new Set() };
    const quietAudit = { add() {} };
    mergeBlob(rec, blob, slayerReq, quietAudit, id, false);
    for (const section of Object.values(blob.Sections ?? {})) mergeBlob(rec, section, slayerReq, quietAudit, id, true);
    const e = {};
    if (rec.monsters.size) e.m = [...rec.monsters].map(([name, v]) => v.slayer == null ? [name, v.count] : [name, v.count, v.slayer]);
    if (rec.npcs.size) e.p = [...rec.npcs].sort();
    if (rec.objects.size) e.o = [...rec.objects];
    if (rec.shops.size) e.s = [...rec.shops].sort();
    if (rec.quests.size) e.q = Object.fromEntries(rec.quests);
    if (rec.spawns.size) e.i = [...rec.spawns].sort();
    if (rec.diaries.size) e.d = Object.fromEntries(rec.diaries);
    if (rec.clues.size) e.c = Object.fromEntries(rec.clues);
    return e;
  });
  const chunks = {};
  for (const [id, chunk] of Object.entries(data.chunks ?? {})) {
    if (!walkable.has(String(id))) {
      const interior = interiors[id];
      audit.add('chunks', id, interior ? interior.entrances.length ? 'normalized' : 'unresolved' : 'excluded',
        interior ? interior.entrances.length ? 'interior-preserved' : 'interior-unmapped' : 'non-walkable-content', interior ? [`interiors/${id}`] : []);
      continue;
    }
    const rec = { monsters: new Map(), npcs: new Set(), objects: new Map(), shops: new Set(), quests: new Map(), diaries: new Map(), clues: new Map(), spawns: new Set() };
    mergeBlob(rec, chunk, slayerReq, audit, id, false); for (const section of Object.values(chunk.Sections ?? {})) mergeBlob(rec, section, slayerReq, audit, id, true);
    const entry = {}, rawNick = chunk.Nickname ?? chunk.Name, nick = CHUNK_NAME_CORRECTIONS[rawNick] ?? rawNick;
    if (nick !== rawNick) audit.add('chunks', id, 'normalized', 'name-typo-corrected', [nick], false);
    if (nick && nick !== 'Ocean Chunk') entry.n = nick;
    if (rec.monsters.size) entry.m = [...rec.monsters.entries()].sort((a, b) => b[1].count - a[1].count).map(([name, value]) => value.slayer != null ? [name, value.count, value.slayer] : [name, value.count]);
    if (rec.npcs.size) entry.p = [...rec.npcs].sort(); if (rec.objects.size) entry.o = [...rec.objects.entries()].sort((a, b) => b[1] - a[1]); if (rec.shops.size) entry.s = [...rec.shops].sort(); if (rec.quests.size) entry.q = Object.fromEntries([...rec.quests.entries()].sort()); if (rec.diaries.size) entry.d = Object.fromEntries(rec.diaries); if (rec.clues.size) entry.c = Object.fromEntries(rec.clues); if (rec.spawns.size) entry.i = [...rec.spawns].sort();
    if (!Object.keys(entry).length) { audit.add('chunks', id, 'excluded', 'empty-walkable-chunk', []); continue; }
    chunks[id] = entry;
    const normalized = Object.values(chunk.Sections ?? {}).length > 0;
    audit.add('chunks', id, normalized ? 'normalized' : 'imported', normalized ? 'section-merged' : 'base-record', [id]);
  }
  const connect = buildConnect(data), slayerMasters = buildSlayerMasters(data, audit), { diaryChunks, accounted: diaryAccounted } = buildDiaryChunks(data, interiors, namedLocationIndex, audit), shortcuts = buildShortcuts(data, audit, diaryAccounted), shopItems = buildShopItems(data, audit), drops = buildDrops(data, audit), overlays = buildOverlays(data, audit), skillItems = buildSkillItems(data, audit), taskUnlocks = buildTaskUnlocks(data, audit, namedLocationIndex), questSections = buildQuestSections(data, audit);
  const { banks, upstreamCount: upstreamBankCount } = buildBanks(data, audit, bankLocationRegistry);
  addBaseRecords(audit, 'searchTerms', data.searchTerms ?? {});
  const sourceMeta = { repository: sourceManifest.repository, commit: sourceManifest.commit, blobSha: sourceManifest.blobSha, rawSha256: sourceManifest.rawSha256, policyVersion: sourceManifest.policyVersion, namedLocationPolicyVersion: namedLocationRegistry?.policyVersion, namedLocationReviewedAt: namedLocationRegistry?.reviewedAt };
  const entrances = buildEntranceIndex(namedLocationRegistry ?? { locations: [] });
  applyReviewedEntityChanges(data, chunks, interiors, taskUnlocks, audit);
  // A shop the export names by its owner takes its Wiki title (a record's sourceNames).
  const renameShop = (from, to) => {
    if (from in shopItems) { shopItems[to] = [...new Set([...(shopItems[to] ?? []), ...shopItems[from]])]; delete shopItems[from]; }
    const swap = list => (list?.includes(from) ? [...new Set(list.map(name => (name === from ? to : name)))].sort() : list);
    for (const entry of Object.values(chunks)) if (entry.s) entry.s = swap(entry.s);
    for (const entry of Object.values(interiors)) {
      if (entry.content.s) entry.content.s = swap(entry.content.s);
      const shop = entry.requirements?.shop;
      if (shop?.[from]) { shop[to] = [...new Set([...(shop[to] ?? []), ...shop[from]])]; delete shop[from]; }
    }
    if (taskUnlocks.Shops?.[from]) { taskUnlocks.Shops[to] = { ...taskUnlocks.Shops[to], ...taskUnlocks.Shops[from] }; delete taskUnlocks.Shops[from]; }
  };
  for (const override of shopOverrides.records) for (const from of override.sourceNames ?? []) renameShop(from, override.name);
  const shopInfo = {};
  for (const override of shopOverrides.records) {
    const located = Object.entries(chunks).some(([id, e]) => e.s?.includes(override.name) || override.placementSourceIds?.includes(id)
      || override.npcNames?.some(n => e.p?.includes(n)))
      || Object.entries(interiors).some(([id, e]) => e.content.s?.includes(override.name) || override.placementSourceIds?.includes(id)
        || override.npcNames?.some(n => e.content.p?.includes(n)));
    if (!(override.name in shopItems) && !located) continue;
    shopInfo[override.name] = { status: override.status, source: override.source };
    if (override.status === 'removed') { delete shopItems[override.name]; continue; }
    if (override.items) shopItems[override.name] = override.items;
    if (override.addItems || override.removeItems) {
      const retained = (shopItems[override.name] ?? []).filter(item => !override.removeItems?.includes(item));
      shopItems[override.name] = [...new Set([...retained, ...(override.addItems ?? [])])].sort();
    }
    for (const { items, requirement } of override.itemRequirements ?? []) {
      for (const item of items) {
        if (!shopItems[override.name]?.includes(item)) throw new Error(`Unknown stock item ${item} at ${override.name}`);
        const locations = (taskUnlocks.Shops ??= {})[`${override.name}^${item}`] ??= {};
        (locations['*'] ??= []).push(requirement);
      }
    }
    if (override.aliasOf) {
      shopItems[override.aliasOf] = [...new Set([...(shopItems[override.aliasOf] ?? []), ...(shopItems[override.name] ?? [])])];
      delete shopItems[override.name];
    }
    const reviewsRequirements = Boolean(override.requirements?.length || override.replaces?.length);
    for (const [id, entry] of Object.entries(chunks)) {
      if (override.placementSourceIds?.includes(id) || override.npcNames?.some(n => entry.p?.includes(n))) {
        entry.s = [...new Set([...(entry.s ?? []), override.name])].sort();
      }
      if (reviewsRequirements && entry.s?.includes(override.name)) reviewShopRequirements(override, (taskUnlocks.Shops ??= {})[override.name] ??= {}, id);
    }
    if (taskUnlocks.Shops?.[override.name] && !Object.keys(taskUnlocks.Shops[override.name]).length) delete taskUnlocks.Shops[override.name];
    for (const [id, entry] of Object.entries(interiors)) {
      if (override.placementSourceIds?.includes(id) || override.npcNames?.some(n => entry.content.p?.includes(n))) {
        entry.content.s = [...new Set([...(entry.content.s ?? []), override.name])].sort();
      }
      if (!reviewsRequirements || !entry.content.s?.includes(override.name)) continue;
      reviewShopRequirements(override, entry.requirements.shop ??= {}, override.name);
      if (!Object.keys(entry.requirements.shop).length) delete entry.requirements.shop;
    }
  }
  applyReviewedContent(data, chunks, interiors, taskUnlocks, audit);
  for (const evidence of assertInteriorMetadataConservation(data, chunks, interiors)) {
    audit.add('interiorMetadata', evidence.id, 'normalized', 'interior-metadata-conserved', [evidence.id], false,
      `${evidence.diaryReferences} diary references and ${evidence.clueSteps} clue steps conserved across physical peers and named supplements`);
  }
  const tags = buildTags(data, chunks, interiors, shopItems, drops);
  const full = { version: 9, source: 'source-chunk/chunk-picker-v2 (chunkpicker-chunkinfo-export.json, gh-pages)', sourceMeta, entrances, chunks, interiors, shopInfo, connect, slayerMasters, shortcuts, shopItems, drops, overlays, skillItems, taskUnlocks, questSections, diaryChunks, banks, tags };
  const liteSource = buildLite(full, audit); const finalAudit = audit.finish();
  return { full, liteSource, audit: finalAudit, upstreamBankCount };
}

export function assertChunkTransformBase(result, sourceManifest) {
  for (const [category, total] of Object.entries(result.audit.categoryTotals)) if (total.source !== total.imported + total.normalized + total.excluded + total.unresolved) throw new Error(`Unbalanced chunk transform audit category: ${category}`);
  const floors = sourceManifest.countFloors ?? {}; const { full, upstreamBankCount } = result;
  const actual = { contentChunks: Object.keys(full.chunks).length, connections: Object.keys(full.connect).length, slayerMasters: Object.keys(full.slayerMasters).length, shortcuts: full.shortcuts.length, shops: Object.keys(full.shopItems).length, dropTables: Object.keys(full.drops).length, questSections: Object.keys(full.questSections).length, banks: upstreamBankCount, tags: Object.keys(full.tags).length };
  for (const [key, floor] of Object.entries(floors)) if ((actual[key] ?? 0) < floor) throw new Error(`Chunk transform floor failed for ${key}: expected at least ${floor}, received ${actual[key] ?? 0}`);
}

export function assertNoUnresolvedTaskUnlocks(result) {
  const unresolved = result.audit.events.filter(
    (event) => event.category === 'taskUnlocks' && event.disposition === 'unresolved',
  );
  if (unresolved.length) throw new Error(`Unresolved task-unlock records: ${unresolved.length}`);
}

export function assertChunkTransform(result, sourceManifest) {
  assertChunkTransformBase(result, sourceManifest);
  assertNoUnresolvedTaskUnlocks(result);
}
