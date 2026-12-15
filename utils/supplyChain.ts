
import {
  RESOURCE_MAP,
  RESOURCE_ENTITY_SKILLS,
  currentResourceName,
  resourceUnlockDependency,
  type ResourceSource,
  type ResourceUnlockDependency,
} from '../data/resourceData';
import { TableType } from '../types';
import { REGION_GROUPS, MERCHANTS_LIST } from '../constants';
import { isFreeArea } from './freeAreas';
import { isNamedAreaReachableViaChunks } from './reachability';
import { REGION_CHUNKS } from '../data/regionChunks';
import { canonicalAreaName } from '../data/areaMapPolicy';
import { SUB_AREA_CHUNKS } from '../data/subAreaChunks';
import { getActivityReq } from '../data/activityRequirements';
import { evaluateActivityReadiness } from './activityReadiness';
import { withSkillGateQuests } from './journalStatus';
import { isAreaReachable } from './reachability';
import { chunkUnlocked, SOURCE_TYPE_KINDS } from './chunkLocations';
import { chunkContentService } from '../services/ChunkContentService';
import { effectiveSkillLevel } from './slayerReach';
import { classifyShop } from './shopClassification';
import { MERCHANT_SERVICES } from '../data/merchantServices';
import shopOverrides from '../data/sources/shop-overrides.json';
import { compileRawRequirements } from './questRoutes/accountRequirements';

import { facilityAccess, FARMING_TRAINING, type ResourceRun } from './resourceFacilities';

export interface RouteStatus {
  confirmations?: string[];
  harvestQuantityUncertain?: boolean;
  isAvailable: boolean;
  missing: string[]; // Reasons for lock (e.g. "Region: Kandarin", "Slayer 60")
  /** Typed provenance accompanying generic `Unlock:` display text. */
  unlockDependencies: ResourceUnlockDependency[];
}

export interface SupplyChainResult {
  itemName: string;
  sources: {
    source: ResourceSource;
    status: RouteStatus;
  }[];
}

// Helpers for matching fuzzy merchant names
const normalize = (str: string) => str.toLowerCase().replace(/s$/, '').replace(/stores?/, 'shop').trim();

// Mapping for source names that don't auto-normalize to their Merchant Category
const PLURAL_MAPPINGS: Record<string, string> = {
    'ore seller': 'Ore Merchants',
    'sawmill operator': 'Sawmill Operators',
    'bar': 'Bars & Inns',
    'inn': 'Bars & Inns',
    'pub': 'Bars & Inns',
    'charter ship': 'Charter Ships',
    'charter ships': 'Charter Ships'
};

// Lookup tables built once from constants (independent of game state) so the
// hot path doesn't repeatedly scan the MERCHANTS_LIST array.
const MERCHANT_BY_NORM_NAME: Map<string, string> = new Map(
  MERCHANTS_LIST.map((m) => [normalize(m), m]),
);

/**
 * The unlocks a reviewed shop asks for besides its merchant category, such as
 * the activity whose currency a reward shop takes (owner call U1). The chunk
 * data carries the same requirements (data/sources/shop-overrides.json).
 */
const SHOP_UNLOCK_GATES: ReadonlyMap<string, { category: string; id: string }[]> = new Map(
  (shopOverrides.records as Array<{ name: string; requirements?: string[] }>).flatMap((record) => {
    const gates = compileRawRequirements((record.requirements ?? []).map((raw) => ({ raw, origin: 'ENTITY' as const })))
      .flatMap((gate) => (gate.type === 'UNLOCK' ? [{ category: gate.category, id: gate.id }] : []));
    return gates.length ? [[record.name.toLowerCase(), gates] as const] : [];
  }),
);

const hasShopUnlock = (ctx: AvailabilityContext, gate: { category: string; id: string }): boolean =>
  gate.category === 'minigames' ? ctx.minigames.has(gate.id)
    : gate.category === 'guilds' ? ctx.guilds.has(gate.id)
      : gate.category === 'bosses' ? ctx.bosses.has(gate.id)
        : gate.category === 'mobility' ? ctx.mobility.has(gate.id)
          : gate.category === 'merchants' ? ctx.merchants.has(gate.id)
            : false;

/**
 * Precomputed view of the game state for fast availability checks.
 * Arrays from GameState are turned into Sets so the inner-loop `.includes`
 * calls (~10 per source check × 754 items) become O(1) lookups instead of
 * O(n) array scans.
 */
export interface AvailabilityContext {
  gameState: ResourceRun;
  regions: Set<string>;
  quests: Set<string>;
  bosses: Set<string>;
  minigames: Set<string>;
  farming: Set<string>;
  merchants: Set<string>;
  guilds: Set<string>;
  mobility: Set<string>;
  arcana: Set<string>;
  storage: Set<string>;
  housing: Set<string>;
  slayerUnlocks: Set<string>;
  levels: Record<string, number>;
  skillsUnlocked: Set<string>;
  /** Explicit player inventory. Owning inputs permits crafting without a new supply route. */
  owned: Readonly<Record<string, number>>;
  availableItems: Set<string>;
  facilities: Map<NonNullable<ResourceSource['facility']>, ReturnType<typeof facilityAccess>>;
}

// Every named region/sub-area name that could appear in a source's `regions`
// list — used to build the Chunked-mode reachable set below.
const ALL_NAMED_AREAS: string[] = [...new Set([...Object.keys(REGION_CHUNKS), ...Object.keys(SUB_AREA_CHUNKS)])];

export const buildAvailabilityContext = (gs: ResourceRun, owned: Readonly<Record<string, number>> = {}): AvailabilityContext => {
  const u = gs.unlocks;
  const skillsUnlocked = new Set<string>();
  for (const [k, v] of Object.entries(u.skills || {})) if ((v as number) > 0) skillsUnlocked.add(k);
  // Chunked mode has no unlocks.regions — instead, populate the regions Set
  // with every named area reachable via an unlocked chunk, so analyzeSource's
  // `ctx.regions.has(r)` check (and the isFreeArea(r) fallback) both work
  // unmodified for Chunked runs.
  const regions = gs.gameModeId === 'chunked'
    ? new Set(ALL_NAMED_AREAS
      .filter((name) => isNamedAreaReachableViaChunks(name, u.chunks ?? []))
      .map(canonicalAreaName))
    : new Set(u.regions.map(canonicalAreaName));
  return {
    gameState: gs,
    regions,
    quests: new Set(u.quests),
    bosses: new Set(u.bosses),
    minigames: new Set(u.minigames),
    farming: new Set(u.farming),
    merchants: new Set(u.merchants),
    guilds: new Set(u.guilds),
    mobility: new Set(u.mobility),
    arcana: new Set(u.arcana),
    storage: new Set(u.storage),
    housing: new Set(u.housing),
    slayerUnlocks: new Set(u.slayerUnlocks ?? []),
    levels: u.levels || {},
    skillsUnlocked,
    owned,
    availableItems: new Set(),
    facilities: new Map(),
  };
};

const hasTypedUnlock = (
  ctx: AvailabilityContext,
  dependency: ResourceUnlockDependency,
): boolean => {
  const { id, table } = dependency;
  switch (table) {
    case TableType.BOSSES: return ctx.bosses.has(id);
    case TableType.MINIGAMES: return ctx.minigames.has(id);
    case TableType.FARMING_LAYERS: return ctx.farming.has(id);
    case TableType.MERCHANTS: return ctx.merchants.has(id);
    case TableType.GUILDS: return ctx.guilds.has(id);
    case TableType.MOBILITY: return ctx.mobility.has(id);
    case TableType.ARCANA: return ctx.arcana.has(id);
    case TableType.STORAGE: return ctx.storage.has(id);
    case TableType.POH: return ctx.housing.has(id);
    case TableType.SLAYER_UNLOCKS: return ctx.slayerUnlocks.has(id);
    default: return false;
  }
};

/** Where the chunk content puts a source (Chunked only, once the content is in), else null. */
const chunkedSourceChunks = (source: ResourceSource, ctx: AvailabilityContext): readonly { cx: number; cy: number }[] | null => {
  if (ctx.gameState.gameModeId !== 'chunked' || !chunkContentService.ready) return null;
  if (source.regions.includes('Any') && source.type !== 'DROP') return null;
  const kinds = SOURCE_TYPE_KINDS[source.type];
  const hit = kinds ? chunkContentService.entityLocations(source.name, kinds) : null;
  return hit?.locations.length ? hit.locations : null;
};

/** The quests a source needs: a QUEST source is the reward of the quest it is named after. */
const sourceQuests = (source: Pick<ResourceSource, 'type' | 'name' | 'quests'>): string[] | undefined =>
  source.type === 'QUEST' ? [...new Set([source.name, ...(source.quests ?? [])])] : source.quests;

/**
 * Analyze a single source against the context. Returns {isAvailable, missing}
 * for the detail UI; the missing array is only populated when needed (short-
 * circuited by `isSourceAvailable` for the boolean-only hot path).
 */
const analyzeSource = (source: ResourceSource, ctx: AvailabilityContext, collectMissing: boolean, path: ReadonlySet<string> = new Set(), quantity = 1, ownedRemaining: Record<string, number> = { ...ctx.owned }): RouteStatus => {
  const missing: string[] = [];
  const confirmations: string[] = [];
  let harvestQuantityUncertain = false;
  const unlockDependencies: ResourceUnlockDependency[] = [];
  const result = (isAvailable: boolean): RouteStatus => ({
    isAvailable,
    missing,
    unlockDependencies,
    ...(confirmations.length ? { confirmations } : {}),
    ...(harvestQuantityUncertain && missing.length === 1 ? { harvestQuantityUncertain: true } : {}),
  });
  const fail = (reason: string) => {
    if (collectMissing) missing.push(reason);
    return collectMissing; // keep going to collect all reasons when asked
  };
  const confirm = (check: string) => {
    if (collectMissing) confirmations.push(check);
    return ctx.gameState.resourceConfirmations?.has(check) || fail(`Confirm: ${check}`);
  };
  if (source.requirementsUnverified && !fail('Source access requirements have not been verified')) return result(false);
  for (const check of source.manualRequirements ?? []) {
    if (!confirm(check)) return result(false);
  }

  // 1. Region. Chunked: a source the chunk content can place counts only in
  // a chunk the run has; one it can't place keeps its named areas.
  let hasRegion = false;
  const placed = source.facility ? null : chunkedSourceChunks(source, ctx);
  if (source.facility) {
    hasRegion = true;
    const access = ctx.facilities.get(source.facility) ?? facilityAccess(source.facility, ctx.gameState);
    ctx.facilities.set(source.facility, access);
    if (access.blocker && !fail(access.blocker)) return result(false);
    for (const check of access.confirmations ?? []) if (!confirm(check)) return result(false);
  } else if (placed) {
    if (!placed.some(({ cx, cy }) => chunkUnlocked(cx, cy, ctx.gameState.unlocks, 'chunked'))
      && !fail(`Not in your chunks: ${source.name}`)) return result(false);
  } else if (ctx.gameState.gameModeId === 'chunked' && source.type === 'DROP' && source.regions.includes('Any') && !source.inputs) {
    hasRegion = true;
    if (!chunkContentService.ready) {
      if (!fail('Chunk locations have not loaded')) return result(false);
    } else if (!confirm(`Can reach ${source.name} in your chunks`)) return result(false);
  } else for (const authoredRegion of source.regions) {
    // Resource source geography is ownership metadata rather than a map-pin
    // instruction, so aliases intentionally resolve to their canonical owner.
    const r = canonicalAreaName(authoredRegion);
    if (r === 'Any' || isAreaReachable(r, ctx.gameState.unlocks, ctx.gameState.gameModeId)) {
      hasRegion = true; break;
    }

  }
  if (!placed && !hasRegion && !fail(`Region: ${source.regions.join(' or ')}`)) return result(false);

  // 2. Skills
  const requiredSkills = { ...source.skills };
  for (const [skill, level] of Object.entries(RESOURCE_ENTITY_SKILLS[source.name] ?? {})) {
    requiredSkills[skill] = Math.max(requiredSkills[skill] ?? 0, level);
  }
  if (Object.keys(requiredSkills).length) {
    for (const [skill, req] of Object.entries(requiredSkills)) {
      if (!ctx.skillsUnlocked.has(skill)) {
        if (!fail(`Skill Locked: ${skill}`)) return result(false);
      } else {
        const lvl = effectiveSkillLevel(ctx.gameState.unlocks, skill);
        if (lvl < (req as number) && !fail(`${skill} ${lvl}/${req}`)) return result(false);
      }
    }
  }

  // 3. Quests, plus the unlocking quest of a gated skill: every Herblore
  // recipe needs Druidic Ritual.
  for (const q of withSkillGateQuests(sourceQuests(source), requiredSkills)) {
    if (!ctx.quests.has(q) && !fail(`Quest: ${q}`)) return result(false);
  }

  // 4. Specific unlock
  if (source.unlockId) {
    const u = source.unlockId;
    const dependency = resourceUnlockDependency(source);
    const ok = dependency
      ? hasTypedUnlock(ctx, dependency)
      : false;
    if (!ok) {
      if (dependency) unlockDependencies.push(dependency);
      if (!fail(`Unlock: ${u}`)) return result(false);
    }
    // A Slayer reward is bought with points; it has no access requirements
    // of its own to confirm (the source's Slayer skill gate covers earning them).
    // A farming patch unlock asks nothing of its own either: each patch source
    // carries its own areas and quests (owner call U6).
    if (ok && dependency?.table !== TableType.SLAYER_UNLOCKS && dependency?.table !== TableType.FARMING_LAYERS) {
      const readiness = evaluateActivityReadiness(true, getActivityReq(u), ctx.gameState.unlocks, ctx.gameState.gameModeId);
      const checks = readiness.status === 'NOT_READY' ? readiness.blockers.map(b => b.label)
        : readiness.status === 'NEEDS_CONFIRMATION' ? readiness.checks : [];
      for (const check of checks) if (!fail(check)) return result(false);
    }
  }

  // 5. Implicit merchant
  const serviceCategory = source.merchantCategory ?? MERCHANT_SERVICES[source.name]?.category;
  if (((source.type === 'SHOP' || source.type === 'MERCHANT') && source.unlockTable !== TableType.MERCHANTS) || serviceCategory) {
    const lower = source.name.toLowerCase();
    const cat = serviceCategory || PLURAL_MAPPINGS[lower] || MERCHANT_BY_NORM_NAME.get(normalize(source.name)) || classifyShop(source.name);
    if (cat === 'Charter Ships') {
      if (!ctx.mobility.has('Charter Ships') && !fail('Mobility: Charter Ships')) return result(false);
    } else if (cat) {
      if (!ctx.merchants.has(cat) && !fail(`Merchant: ${cat}`)) return result(false);
    } else if (!fail('Shop category needs review')) {
      return result(false);
    }
    for (const gate of SHOP_UNLOCK_GATES.get(lower) ?? []) {
      if (!hasShopUnlock(ctx, gate) && !fail(`Unlock: ${gate.id}`)) return result(false);
    }
  }

  // Reachability is distinct from permission to perform the final action.
  // Only success is memoized: a failure along a cycle can still have another route.
  // OSRS Wiki Farming, oldid 15406591. A surviving herb crop has at least three
  // harvest lives. Use this bound for availability, never as an exact seed cost.
  const actions = Math.ceil(quantity / (source.variableHarvest ? 3 : source.outputYield || 1));
  if (source.variableHarvest && !itemAvailable('Seed Dibber', ctx, path, 1, { ...ownedRemaining }) && !confirm(FARMING_TRAINING)) return result(false);
  for (const [item, inputQuantity] of Object.entries(source.inputs ?? {})) {
    if (item === 'Coins') continue; // currency amounts are shown in the plan, not unlock gates
    const needed = inputQuantity === 0 ? 1 : inputQuantity * actions;
    const inventory = inputQuantity === 0 ? { ...ownedRemaining } : ownedRemaining;
    if (itemAvailable(item, ctx, path, needed, inventory)) continue;
    if (!collectMissing) return result(false);
    if (source.variableHarvest && inputQuantity > 0 && actions > 1 && itemAvailable(item, ctx, path, 1, { ...ownedRemaining })) {
      harvestQuantityUncertain = true;
      fail(`One planting is possible. Its variable harvest cannot confirm the target of ${quantity} herbs.`);
    } else fail(`Ingredient: ${item}`);
  }

  return result(missing.length === 0);
};

/** Short-circuiting boolean check; allocates no missing-reasons array. */
const isSourceAvailable = (source: ResourceSource, ctx: AvailabilityContext): boolean =>
  analyzeSource(source, ctx, false).isAvailable;

const itemAvailable = (item: string, ctx: AvailabilityContext, path: ReadonlySet<string> = new Set(), quantity = 1, ownedRemaining: Record<string, number> = { ...ctx.owned }): boolean => {
  // Only memoize inexhaustible routes. Inventory is finite and must not be spent
  // twice by sibling ingredients or by different source alternatives.
  const canCache = Object.keys(ctx.owned).length === 0;
  if (canCache && ctx.availableItems.has(item)) return true;
  // Reserve existing intermediate stock before acquiring only the shortfall.
  // Keep the reservation local until a complete alternative succeeds, so a
  // failed recipe cannot spend stock that a later alternative still needs.
  const fromStock = Math.min(quantity, ownedRemaining[item] ?? 0);
  const shortfall = quantity - fromStock;
  const reserved = { ...ownedRemaining };
  if (fromStock > 0) reserved[item] -= fromStock;
  if (shortfall === 0) {
    Object.assign(ownedRemaining, reserved);
    return true;
  }
  if (!path.has(item)) {
    const next = new Set(path); next.add(item);
    for (const source of RESOURCE_MAP[item] ?? []) {
      const attempt = { ...reserved };
      if (analyzeSource(source, ctx, false, next, shortfall, attempt).isAvailable) {
        Object.assign(ownedRemaining, attempt);
        if (canCache) ctx.availableItems.add(item);
        return true;
      }
    }
  }
  return false;
};

export const calculateSupplyChain = (itemName: string, gameState: ResourceRun, owned: Readonly<Record<string, number>> = {}, quantity = 1): SupplyChainResult | null => {
  const sources = RESOURCE_MAP[itemName];
  if (!sources) return null;
  const ctx = buildAvailabilityContext(gameState, owned);

  const analyzedSources = sources.map((source) => ({
    source,
    status: analyzeSource(source, ctx, true, new Set([itemName]), quantity),
  }));

  return {
    itemName,
    sources: analyzedSources.sort((a, b) => (a.status.isAvailable === b.status.isAvailable) ? 0 : a.status.isAvailable ? -1 : 1),
  };
};

/**
 * Quick check: is an item obtainable through at least one source right now?
 * Short-circuits on the first available source and skips missing-reason
 * allocation entirely.
 */
export const isItemAvailable = (itemName: string, gameState: ResourceRun): boolean => {
  const sources = RESOURCE_MAP[itemName];
  if (!sources) return false;
  const ctx = buildAvailabilityContext(gameState);
  return itemAvailable(itemName, ctx);
};

/**
 * Batch-friendly variant: caller builds the context once and reuses it across
 * many item checks (e.g. the Resource Engine's availability map over all 750+
 * items). Avoids rebuilding the Sets per item.
 */
export const isItemAvailableWithCtx = (itemName: string, ctx: AvailabilityContext): boolean => {
  const sources = RESOURCE_MAP[itemName];
  if (!sources) return false;
  return itemAvailable(itemName, ctx);
};

// --- Shortest-path-to-unlock -------------------------------------------------

export interface EasiestPath {
  source: ResourceSource;
  missing: string[];
  /** A coarse "effort score" used to compare paths — lower is closer. */
  cost: number;
}

/**
 * For a locked item, picks the source closest to being unlockable and surfaces
 * the requirements still in the way. Returns null when the item is already
 * available (or unknown).
 *
 * Cost heuristic: one point per missing requirement, with a smaller penalty
 * for skill level gaps (a few levels is much cheaper than a quest or an
 * entirely-locked unlock) and a discount when the missing requirement is
 * itself an item the player can already obtain via another source.
 */
/**
 * Classifies a missing-requirement string by gate type so the sort can rank
 * by real-world friction rather than a flat sum:
 *
 *   gacha  - region/unlock/merchant/mobility/etc. unlocks AND a skill the
 *            player hasn't rolled yet. All require landing the right Key on
 *            the right gacha table — the dominant gate in Fate Locked.
 *   quest  - just play the quest; no luck involved.
 *   level  - just train the skill; gap-weighted but treated as the cheapest
 *            category overall.
 */
type GateKind = 'gacha' | 'quest' | 'level';
const classifyReason = (reason: string): { kind: GateKind; gap: number } => {
  const lvl = reason.match(/(\d+)\/(\d+)$/);
  if (lvl) return { kind: 'level', gap: Number(lvl[2]) - Number(lvl[1]) };
  if (reason.startsWith('Quest:')) return { kind: 'quest', gap: 0 };
  // Region:, Unlock:, Merchant:, Mobility:, Skill Locked: — all gacha.
  return { kind: 'gacha', gap: 0 };
};

interface GateCost { gacha: number; quest: number; levelGap: number }
const tallyGates = (missing: string[]): GateCost => {
  let gacha = 0, quest = 0, levelGap = 0;
  for (const r of missing) {
    const c = classifyReason(r);
    if (c.kind === 'gacha') gacha++;
    else if (c.kind === 'quest') quest++;
    else levelGap += c.gap;
  }
  return { gacha, quest, levelGap };
};

/** Single scalar for backwards compat (Resource Engine detail panel uses it). */
const scalarCost = (missing: string[]): number => {
  const g = tallyGates(missing);
  // Heavy weight on gacha (the actual hard part), light on level gaps.
  return g.gacha * 10 + g.quest * 3 + g.levelGap * 0.1;
};

const compareGateCost = (a: GateCost, b: GateCost): number =>
  a.gacha - b.gacha || a.quest - b.quest || a.levelGap - b.levelGap;

/**
 * Batch-friendly: caller builds the context once and reuses it across all
 * items (the "next achievable items" recommendation walks every RESOURCE_MAP
 * entry and would otherwise rebuild the Sets ~750 times).
 */
export const findEasiestPathWithCtx = (itemName: string, ctx: AvailabilityContext): EasiestPath | null => {
  const sources = RESOURCE_MAP[itemName];
  if (!sources) return null;
  if (sources.some((s) => isSourceAvailable(s, ctx))) return null;

  let best: { source: ResourceSource; missing: string[]; gates: GateCost } | null = null;
  for (const source of sources) {
    const status = analyzeSource(source, ctx, true);
    if (status.isAvailable) continue;
    const gates = tallyGates(status.missing);
    if (!best || compareGateCost(gates, best.gates) < 0) {
      best = { source, missing: status.missing, gates };
    }
  }
  if (!best) return null;
  // Sort the missing array so the chip surfaces the hardest gate first (gacha
  // > quest > level), then by ascending level gap. Makes the "closest to
  // unlocking" panel's preview line genuinely informative.
  best.missing = [...best.missing].sort((a, b) => {
    const ca = classifyReason(a); const cb = classifyReason(b);
    const order = { gacha: 0, quest: 1, level: 2 } as const;
    return order[ca.kind] - order[cb.kind] || ca.gap - cb.gap;
  });
  return { source: best.source, missing: best.missing, cost: scalarCost(best.missing) };
};

export const findEasiestPath = (itemName: string, gameState: ResourceRun, owned: Readonly<Record<string, number>> = {}): EasiestPath | null =>
  findEasiestPathWithCtx(itemName, buildAvailabilityContext(gameState, owned));

/**
 * Goal-tracker-compatible progress for a Resource Engine item. Same shape as
 * GoalProgress in goalLogic, so the GoalTracker UI can render engine-item
 * goals next to strategy-database goals without special-casing.
 *
 * "Total steps" is the count of requirements on the easiest source: regions
 * + skills + quests + (1 for an unlockId, if set). "Completed" is total -
 * missing. We clamp the displayed percentage to 99 when anything is missing,
 * matching calculateGoalProgress's behaviour.
 */
export interface EngineItemProgress {
  percentage: number;
  missing: string[];
  totalSteps: number;
  completedSteps: number;
}
export const calculateEngineItemProgress = (goalId: string, gameState: ResourceRun): EngineItemProgress | null => {
  // A goal pinned before an item was renamed keeps its stored id.
  const itemName = currentResourceName(goalId);
  const sources = RESOURCE_MAP[itemName];
  if (!sources) return null;
  const ctx = buildAvailabilityContext(gameState);

  // Already obtainable — show 100% and an empty missing list.
  if (sources.some((s) => isSourceAvailable(s, ctx))) {
    return { percentage: 100, missing: [], totalSteps: 1, completedSteps: 1 };
  }

  const path = findEasiestPathWithCtx(itemName, ctx)!;
  const s = path.source;
  const total =
    s.regions.length +
    Object.keys(s.skills || {}).length +
    withSkillGateQuests(sourceQuests(s), s.skills).length +
    Object.keys(s.inputs ?? {}).filter(item => item !== 'Coins').length +
    (s.unlockId ? 1 : 0);
  const completed = Math.max(0, total - path.missing.length);
  let percentage = total === 0 ? 100 : Math.round((completed / total) * 100);
  if (percentage === 100 && path.missing.length > 0) percentage = 99;
  return { percentage, missing: path.missing, totalSteps: total, completedSteps: completed };
};

/**
 * Scans every locked item in RESOURCE_MAP and ranks them by the effort of
 * their easiest unlock route. Used for the "Closest to unlocking" panel —
 * a top-down view that complements the search-driven drill-down.
 */
export interface AchievableItem {
  item: string;
  cost: number;
  missing: string[];
  source: ResourceSource;
}
export const getNextAchievableItems = (gameState: ResourceRun, limit: number = 8, owned: Readonly<Record<string, number>> = {}): AchievableItem[] => {
  const ctx = buildAvailabilityContext(gameState, owned);
  const candidates: Array<AchievableItem & { gates: GateCost }> = [];
  for (const item of Object.keys(RESOURCE_MAP)) {
    const path = findEasiestPathWithCtx(item, ctx);
    if (path) candidates.push({
      item, cost: path.cost, missing: path.missing, source: path.source,
      gates: tallyGates(path.missing),
    });
  }
  // Lexicographic: fewer gacha gates first, then fewer quests, then smaller
  // level gaps. Mirrors the actual friction order in Fate Locked — a single
  // gacha unlock is much harder than several skill levels to grind.
  candidates.sort((a, b) => compareGateCost(a.gates, b.gates) || a.item.localeCompare(b.item));
  return candidates.slice(0, limit).map(({ gates, ...rest }) => rest);
};

// --- Recursive Material Breakdown -------------------------------------------

export interface MaterialNode {
  item: string;
  qty: number;            // total quantity of this item needed
  isRaw: boolean;         // true = no further recipe (gathered / bought / dropped)
  children: MaterialNode[];
}

const MAX_BREAKDOWN_DEPTH = 10;

/**
 * Recursively expand an item into the raw materials needed to craft `qty` of it.
 *
 * Walks the first recipe-style source (one with `inputs`) for each item,
 * scaling input quantities by the number of crafting operations required.
 * `path` guards against circular recipes (e.g. A needs B needs A).
 */
export const computeFullBreakdown = (
  itemName: string,
  qty: number,
  path: string[] = [],
): MaterialNode => {
  const sources = RESOURCE_MAP[itemName];
  const recipe = sources?.find(s => s.inputs && Object.keys(s.inputs).length > 0);

  // Leaf node: no recipe, cycle detected, or depth exceeded.
  if (!recipe || !recipe.inputs || recipe.variableHarvest || path.includes(itemName) || path.length >= MAX_BREAKDOWN_DEPTH) {
    return { item: itemName, qty, isRaw: true, children: [] };
  }

  const yieldPerAction = recipe.outputYield || 1;
  const opsRequired = Math.ceil(qty / yieldPerAction);
  const nextPath = [...path, itemName];

  const children = Object.entries(recipe.inputs)
    // Skip tool-style inputs (qty 0, e.g. "Knife": 0) and free-form coins.
    .filter(([name, n]) => (n as number) > 0 && name !== 'Coins')
    .map(([name, n]) => computeFullBreakdown(name, (n as number) * opsRequired, nextPath));

  return { item: itemName, qty, isRaw: false, children };
};

/** Flatten a breakdown tree into a summed list of raw materials. */
export const flattenRawMaterials = (node: MaterialNode): { item: string; qty: number }[] => {
  const totals: Record<string, number> = {};
  const walk = (n: MaterialNode) => {
    if (n.isRaw) {
      totals[n.item] = (totals[n.item] || 0) + n.qty;
    } else {
      n.children.forEach(walk);
    }
  };
  walk(node);
  return Object.entries(totals)
    .map(([item, qty]) => ({ item, qty }))
    .sort((a, b) => a.item.localeCompare(b.item));
};

/**
 * Combine the raw-material breakdowns of multiple targets into a single
 * deduplicated list. Used by the Bulk Planner: a player picks a basket of
 * items to craft (e.g. 100 Prayer Potions + 50 Super Combats) and gets the
 * consolidated shopping list across all of them.
 */
export const flattenMultiBreakdown = (targets: Record<string, number>): { item: string; qty: number }[] => {
  const totals: Record<string, number> = {};
  for (const [item, qty] of Object.entries(targets)) {
    if (!qty || qty <= 0 || !RESOURCE_MAP[item]) continue;
    const leaves = flattenRawMaterials(computeFullBreakdown(item, qty));
    for (const { item: leaf, qty: q } of leaves) {
      totals[leaf] = (totals[leaf] || 0) + q;
    }
  }
  return Object.entries(totals)
    .map(([item, qty]) => ({ item, qty }))
    .sort((a, b) => a.item.localeCompare(b.item));
};
