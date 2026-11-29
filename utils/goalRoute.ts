import type { SeededRun } from './seededRng';
import { randomUnlockPool } from './gameEngine';
import type { GameModeRules } from '../config/gameModes';
import { GameState, TableType, UnlockState } from '../types';
import { STRATEGY_DATABASE, ContentRequirement } from '../data/requirements';
import { QUEST_DATA } from '../data/questData';
import { DIARY_DATA } from '../data/diaryData';
import { RESOURCE_MAP, currentResourceName } from '../data/resourceData';
import { REGION_GROUPS } from '../constants';
import { canonicalAreaName, displayAreaName } from '../data/areaMapPolicy';
import { isAreaReachable } from './reachability';
import { calculateSupplyChain } from './supplyChain';
import { getPoolAndStateKey, isValidUnlock } from './gameEngine';
import { tierForLevel } from './skillTiers';
import { planForTarget, type PlanStep } from './goalPlanner';
import { evaluateDiaryTierEligibility, evaluateQuestEligibility, meetsSkillRequirement } from './journalStatus';
import { actualCombatLevel, effectiveSkillLevel } from './slayerReach';
import { enforcedQuestAreas } from './questGeographyDisplay';
import { getActivityReq } from '../data/activityRequirements';
import { WARRIORS_GUILD_ENTRY_LABEL, meetsWarriorsGuildEntry } from './activityReadiness';
import { analyzeRequirement } from './strategyRequirement';
import { resolvePinnedGoal } from './pinnedGoal';

/**
 * Route to goal — the planning brain behind a pinned goal.
 *
 * Where GoalTracker shows a flat % and the first missing requirement, this
 * builds the full route: the transitive quest chain in completion order, every
 * region and skill tier the chain needs, the item sources for Resource Engine
 * goals — each marked met/unmet against the live run — and which key tables
 * are statistically most likely to advance the goal on the next spend.
 */

export interface RouteItem {
  name: string;
  met: boolean;
  /** Optional context, e.g. "all tracked sub-areas required" or "prereq of X". */
  detail?: string;
}

export interface RouteSkill {
  skill: string;
  needLevel: number;
  haveLevel: number;
  unlocked: boolean;
  /** Skill tier that caps training at/above needLevel (cap = tier × 10). */
  tierNeeded: number;
  tierHave: number;
  met: boolean;
}

export interface RouteSource {
  type: string;
  name: string;
  available: boolean;
  missing: string[];
}

export interface TableSuggestion {
  table: TableType;
  /** Locked pool entries that would advance this goal. */
  needed: string[];
  poolRemaining: number;
  /** needed / poolRemaining — chance a draw from this table helps. */
  odds: number;
}

/** A needed unlock with its authoritative gacha-table provenance. */
export interface TableDependency {
  table: TableType;
  id: string;
}

export interface RouteAlternative {
  name: string;
  met: boolean;
  routes: RouteItem[];
}

export interface GoalRoute {
  goalId: string;
  kind: 'strategy' | 'quest' | 'diary' | 'engine-item';
  description?: string;
  quests: RouteItem[];
  regions: RouteItem[];
  skills: RouteSkill[];
  equipment: RouteItem[];
  merchants?: RouteItem[];
  mobility?: RouteItem[];
  arcana?: RouteItem[];
  minigames?: RouteItem[];
  bosses?: RouteItem[];
  guilds?: RouteItem[];
  farming?: RouteItem[];
  housing?: RouteItem[];
  slayerUnlocks?: RouteItem[];
  alternatives: RouteAlternative[];
  manualChecks?: RouteItem[];
  /** A Strategy Guide entry's own Keys (its guild, shop or minigame; any one of a needsKey list). */
  keys?: RouteItem[];
  /** What else the entry's guide card says is not ready (an activity's own quest, level or area). */
  blockers?: RouteItem[];
  diaries: RouteItem[];
  questPoints?: { need: number; have: number; met: boolean };
  sources: RouteSource[];
  tables: TableSuggestion[];
  totalSteps: number;
  completedSteps: number;
  percentage: number;
}

function tableDependenciesForSteps(steps: readonly PlanStep[]): TableDependency[] {
  const dependencies: TableDependency[] = [];
  for (const step of steps) {
    if (!step.unlockTable) continue;
    for (const id of step.relatedIds ?? [step.id]) {
      dependencies.push({ table: step.unlockTable, id });
    }
  }
  return dependencies;
}


// Tier ↔ level model now lives in one place (utils/skillTiers); re-exported
// here so existing callers and tests keep working unchanged.
export { tierForLevel };

const isRegionMet = (r: string, unlocks: UnlockState, gameModeId?: string): boolean => {
  const canonical = canonicalAreaName(r);
  return isAreaReachable(canonical, unlocks, gameModeId);
};

/** Resolve a pinned goal id the same way GoalTracker does. */
function resolveRequirement(goalId: string): { req: ContentRequirement | null; kind: GoalRoute['kind'] } {
  const strat = STRATEGY_DATABASE[goalId];
  const quest = QUEST_DATA[goalId];
  if (quest) {
    return {
      kind: 'quest',
      req: {
        id: quest.id, category: TableType.QUESTS, regions: enforcedQuestAreas(quest),
        skills: quest.skills, quests: quest.prereqs,
        description: quest.series ? `Series: ${quest.series}` : undefined,
      },
    };
  }
  if (strat) return { req: strat, kind: 'strategy' };
  return { req: null, kind: 'engine-item' };
}

/**
 * Transitive quest closure in completion order (prerequisites first).
 * Seeds are the goal's direct quest requirements (plus the goal itself when
 * the goal IS a quest).
 */
export function expandQuestChain(seeds: string[]): string[] {
  const order: string[] = [];
  const seen = new Set<string>();
  const visit = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    const q = QUEST_DATA[id];
    if (q) for (const p of q.prereqs) visit(p);
    if (q) order.push(id); // only include quests the data actually knows
  };
  for (const s of seeds) visit(s);
  return order;
}

export function buildGoalRoute(pinnedId: string, gameState: GameState): GoalRoute | null {
  // An older save may hold a quest pinned by its name; it routes as that quest.
  const goalId = resolvePinnedGoal(pinnedId);
  const unlocks = gameState.unlocks;
  const gameModeId = gameState.gameModeId;
  const diary = DIARY_DATA[goalId];
  if (diary) {
    const plan = planForTarget('diary', goalId, unlocks, gameModeId);
    if (!plan) return null;
    const eligibility = evaluateDiaryTierEligibility(diary, unlocks, gameModeId);
    const quests: RouteItem[] = plan.questSteps.map(step => ({
      name: step.label,
      met: step.done,
      detail: step.detail,
    }));
    const regions: RouteItem[] = plan.regionSteps.map(step => ({
      name: step.label,
      met: step.done,
      detail: step.detail,
    }));
    const alternatives: RouteAlternative[] = plan.alternativeSteps.map(step => ({
      name: step.label,
      met: step.done,
      routes: step.routes.map(route => ({
        name: route.label,
        met: route.blockers.length === 0,
        detail: route.label + (route.blockers.length > 0
          ? ': ' + route.blockers.map(blocker => (
            blocker.label + (blocker.detail ? ' ' + blocker.detail : '')
          )).join(' + ')
          : ''),
      })),
    }));
    const skills: RouteSkill[] = plan.skillSteps.map(step => {
      const needLevel = Number(step.detail?.match(/\d+/)?.[0] ?? 1);
      const isCombat = step.id === 'Combat level';
      const haveLevel = isCombat
        ? actualCombatLevel(unlocks)
        : effectiveSkillLevel(unlocks, step.id);
      const tierHave = isCombat ? 0 : (unlocks.skills[step.id] ?? 0);
      return {
        skill: step.id,
        needLevel,
        haveLevel,
        unlocked: isCombat || tierHave > 0,
        tierNeeded: isCombat ? 0 : tierForLevel(needLevel),
        tierHave,
        met: step.done,
      };
    });
    const dependencies = tableDependenciesForSteps([
      ...plan.questSteps,
      ...plan.regionSteps,
      ...plan.skillSteps,
      ...plan.equipmentSteps,
      ...(plan.merchantSteps ?? []),
      ...(plan.mobilitySteps ?? []),
      ...(plan.arcanaSteps ?? []),
      ...(plan.minigameSteps ?? []),
      ...(plan.bossSteps ?? []),
      ...(plan.guildSteps ?? []),
      ...(plan.farmingSteps ?? []),
      ...(plan.housingSteps ?? []),
      ...(plan.slayerSteps ?? []),
      ...plan.alternativeSteps.flatMap(step => step.routes.flatMap(route => route.blockers)),
    ]);
    const totalSteps = eligibility.evidence.length + eligibility.blockers.length + eligibility.manualChecks.length;
    const completedSteps = eligibility.evidence.length;
    return {
      goalId,
      kind: 'diary',
      description: `${diary.region} - ${diary.tier}`,
      quests,
      regions,
      skills,
      equipment: plan.equipmentSteps.map(step => ({ name: step.label, met: step.done, detail: step.detail })),
      merchants: (plan.merchantSteps ?? []).map(step => ({ name: step.label, met: step.done, detail: step.detail })),
      arcana: (plan.arcanaSteps ?? []).map(step => ({ name: step.label, met: step.done, detail: step.detail })),
      mobility: (plan.mobilitySteps ?? []).map(step => ({ name: step.label, met: step.done, detail: step.detail })),
      minigames: (plan.minigameSteps ?? []).map(step => ({ name: step.label, met: step.done, detail: step.detail })),
      bosses: (plan.bossSteps ?? []).map(step => ({ name: step.label, met: step.done, detail: step.detail })),
      guilds: (plan.guildSteps ?? []).map(step => ({ name: step.label, met: step.done, detail: step.detail })),
      farming: (plan.farmingSteps ?? []).map(step => ({ name: step.label, met: step.done, detail: step.detail })),
      housing: (plan.housingSteps ?? []).map(step => ({ name: step.label, met: step.done, detail: step.detail })),
      slayerUnlocks: (plan.slayerSteps ?? []).map(step => ({ name: step.label, met: step.done, detail: step.detail })),
      alternatives,
      manualChecks: plan.manualSteps.map(step => ({ name: step.label, met: step.done, detail: step.detail })),
      diaries: [],
      sources: [],
      tables: suggestTables(dependencies, unlocks, gameModeId, gameState.customMode, gameState),
      totalSteps,
      completedSteps,
      percentage: eligibility.eligible || eligibility.status === 'COMPLETED'
        ? 100
        : totalSteps === 0 ? 0 : Math.min(99, Math.round((completedSteps / totalSteps) * 100)),
    };
  }

  // Pure quest goals use the canonical planner so direct and transitive one-of
  // access routes stay structured instead of being flattened into fake regions.
  if (QUEST_DATA[goalId]) {
    const quest = QUEST_DATA[goalId];
    const plan = planForTarget('quest', goalId, unlocks, gameModeId);
    if (!plan) return null;
    const quests: RouteItem[] = plan.questSteps.map(step => ({
      name: step.label, met: step.done, detail: step.detail,
    }));
    const regions: RouteItem[] = plan.regionSteps.map(step => ({
      name: step.label, met: step.done, detail: step.detail,
    }));
    const alternatives: RouteAlternative[] = plan.alternativeSteps.map(step => ({
      name: step.label,
      met: step.done,
      routes: step.routes.map(route => ({
        name: route.label,
        met: route.blockers.length === 0,
        detail: route.label + (route.blockers.length > 0
          ? ': ' + route.blockers.map(blocker => (
            blocker.label + (blocker.detail ? ' ' + blocker.detail : '')
          )).join(' + ')
          : ''),
      })),
    }));
    const skills: RouteSkill[] = plan.skillSteps.map(step => {
      const needLevel = Number(step.detail?.match(/\d+/)?.[0] ?? 1);
      const isCombat = step.id === 'Combat level';
      const haveLevel = isCombat
        ? actualCombatLevel(unlocks)
        : effectiveSkillLevel(unlocks, step.id);
      const tierHave = isCombat ? 0 : (unlocks.skills[step.id] ?? 0);
      return {
        skill: step.id,
        needLevel,
        haveLevel,
        unlocked: isCombat || tierHave > 0,
        tierNeeded: isCombat ? 0 : tierForLevel(needLevel),
        tierHave,
        met: step.done,
      };
    });
    const dependencies = tableDependenciesForSteps([
      ...plan.questSteps,
      ...plan.regionSteps,
      ...plan.skillSteps,
      ...plan.equipmentSteps,
      ...(plan.merchantSteps ?? []),
      ...plan.alternativeSteps.flatMap(step => step.routes.flatMap(route => route.blockers)),
    ]);
    const qpNeed = Number(plan.qpStep?.detail?.match(/\d+/)?.[0] ?? 0);
    const qpHave = unlocks.quests.reduce(
      (total, id) => total + (QUEST_DATA[id]?.points ?? 0), 0,
    );
    // The plan lists only unmet steps, so count the quest's own requirements
    // instead, as the diary branch and the tracker card do.
    const eligibility = evaluateQuestEligibility(quest, unlocks, gameModeId);
    const totalSteps = eligibility.evidence.length + eligibility.blockers.length + eligibility.manualChecks.length;
    const completedSteps = eligibility.evidence.length;
    return {
      goalId,
      kind: 'quest',
      description: STRATEGY_DATABASE[goalId]?.description ?? (quest.series ? 'Series: ' + quest.series : undefined),
      quests,
      regions,
      skills,
      equipment: plan.equipmentSteps.map(step => ({ name: step.label, met: step.done, detail: step.detail })),
      merchants: (plan.merchantSteps ?? []).map(step => ({ name: step.label, met: step.done, detail: step.detail })),
      alternatives,
      manualChecks: plan.manualSteps.map(step => ({ name: step.label, met: step.done, detail: step.detail })),
      diaries: [],
      questPoints: qpNeed > 0 ? { need: qpNeed, have: qpHave, met: qpHave >= qpNeed } : undefined,
      sources: [],
      tables: suggestTables(dependencies, unlocks, gameModeId, gameState.customMode, gameState),
      totalSteps,
      completedSteps,
      percentage: eligibility.eligible || eligibility.status === 'COMPLETED'
        ? 100
        : totalSteps === 0 ? 0 : Math.min(99, Math.round((completedSteps / totalSteps) * 100)),
    };
  }

  const { req, kind } = resolveRequirement(goalId);

  // ── Resource Engine item goals: route = its sources + tables ─────────────
  if (!req) {
    // A goal pinned before an item was renamed keeps its stored id.
    const itemName = currentResourceName(goalId);
    if (!RESOURCE_MAP[itemName]) return null;
    const chain = calculateSupplyChain(itemName, gameState);
    const sources: RouteSource[] = (chain?.sources ?? []).map(s => ({
      type: s.source.type,
      name: s.source.name,
      available: s.status.isAvailable,
      missing: s.status.missing,
    }));
    const dependencies: TableDependency[] = [];
    for (const source of chain?.sources ?? []) {
      if (source.status.isAvailable) continue;
      for (const missing of source.status.missing) collectNeededFromMissing(missing, unlocks, dependencies, gameModeId);
      dependencies.push(...source.status.unlockDependencies);
    }
    const tables = suggestTables(dependencies, unlocks, gameModeId, gameState.customMode, gameState);
    const total = Math.max(1, sources.length);
    const done = sources.filter(s => s.available).length;
    return {
      goalId, kind: 'engine-item', description: 'Resource Engine item',
      quests: [], regions: [], skills: [], equipment: [], alternatives: [], diaries: [], sources, tables,
      totalSteps: total, completedSteps: done,
      percentage: sources.some(s => s.available) ? 100 : Math.round((done / total) * 100),
    };
  }

  // ── Quest chain (transitive, ordered) ────────────────────────────────────
  // When the goal itself is a quest (true for quest goals AND for strategy
  // entries that mirror one, e.g. Dragon Slayer II), it belongs at the end of
  // its own chain.
  const seeds = [...(req.quests ?? [])];
  if (QUEST_DATA[goalId]) seeds.push(goalId);
  const chainIds = expandQuestChain(seeds);
  const equipmentSteps = new Map<string, PlanStep>();
  for (const id of seeds) {
    for (const step of planForTarget('quest', id, unlocks, gameModeId)?.equipmentSteps ?? []) {
      const previous = equipmentSteps.get(step.id);
      if (!previous || (step.requiredTier ?? 0) > (previous.requiredTier ?? 0)) {
        equipmentSteps.set(step.id, step);
      }
    }
  }
  const equipment: RouteItem[] = [...equipmentSteps.values()].map(step => ({
    name: step.label, met: step.done, detail: step.detail,
  }));
  const quests: RouteItem[] = chainIds.map(id => ({
    name: id,
    met: unlocks.quests.includes(id),
  }));
  // Strategy quests not in QUEST_DATA (defensive) still surface:
  for (const q of req.quests ?? []) {
    if (!QUEST_DATA[q] && !quests.some(x => x.name === q)) {
      quests.push({ name: q, met: unlocks.quests.includes(q) });
    }
  }

  // ── Aggregate skills + regions + quest points across the whole chain ─────
  const skillNeed = new Map<string, number>();
  let qpNeed = 0;
  const regionSet = new Set<string>((req.regions ?? []).map(canonicalAreaName));
  const addSkills = (skills: Record<string, number>) => {
    for (const [skill, lvl] of Object.entries(skills)) {
      if (skill === 'Quest Points') { qpNeed = Math.max(qpNeed, lvl); continue; }
      skillNeed.set(skill, Math.max(skillNeed.get(skill) ?? 0, lvl));
    }
  };
  addSkills(req.skills);
  if (req.questPoints !== undefined) qpNeed = Math.max(qpNeed, req.questPoints);
  // A guild's own entry rule (the Champions' Guild's 32 Quest Points) is kept on the guild in
  // data/activityRequirements.ts, where the Strategy Guide and the Goal Tracker's list read it.
  const entryQuestPoints = kind === 'strategy' ? getActivityReq(req.activity ?? req.id)?.questPoints : undefined;
  if (entryQuestPoints !== undefined) qpNeed = Math.max(qpNeed, entryQuestPoints);
  for (const id of chainIds) {
    const q = QUEST_DATA[id];
    if (!q) continue;
    addSkills(q.skills);
    if (q.combatLevel !== undefined) {
      skillNeed.set(
        'Combat level',
        Math.max(skillNeed.get('Combat level') ?? 0, q.combatLevel),
      );
    }
    for (const r of enforcedQuestAreas(q)) regionSet.add(canonicalAreaName(r));
  }

  const regions: RouteItem[] = [...regionSet].sort().map(r => ({
    name: displayAreaName(r),
    met: isRegionMet(r, unlocks, gameModeId),
    detail: REGION_GROUPS[r] ? 'all tracked sub-areas required' : undefined,
  }));

  const skills: RouteSkill[] = [...skillNeed.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([skill, need]) => {
      const isCombat = skill === 'Combat level';
      const have = isCombat
        ? actualCombatLevel(unlocks)
        : effectiveSkillLevel(unlocks, skill);
      const tierHave = isCombat ? 0 : (unlocks.skills[skill] ?? 0);
      const unlocked = isCombat || tierHave > 0;
      return {
        skill, needLevel: need, haveLevel: have, unlocked,
        tierNeeded: isCombat ? 0 : tierForLevel(need), tierHave,
        met: unlocked && have >= need,
      };
    });

  const diaries: RouteItem[] = (req.diaries ?? []).map(d => ({
    name: d,
    met: unlocks.diaries.includes(d),
  }));

  // Strategy-backed quest goals retain their curated strategy requirements,
  // while canonical planning contributes structured access choices from every
  // direct or transitive quest in the chain.
  const canonicalQuestPlan = QUEST_DATA[goalId]
    ? planForTarget('quest', goalId, unlocks, gameModeId)
    : null;
  const alternatives: RouteAlternative[] = (canonicalQuestPlan?.alternativeSteps ?? [])
    .map(step => ({
      name: step.label,
      met: step.done,
      routes: step.routes.map(route => ({
        name: route.label,
        met: route.blockers.length === 0,
        detail: route.label + (route.blockers.length > 0
          ? ': ' + route.blockers.map(blocker => (
            blocker.label + (blocker.detail ? ' ' + blocker.detail : '')
          )).join(' + ')
          : ''),
      })),
    }));

  // An entry that borrows the Warriors' Guild door rule shows it as one step, as its card does.
  if (kind === 'strategy' && getActivityReq(req.activity ?? req.id)?.warriorsGuildEntry) {
    const lvl = (skill: string) => effectiveSkillLevel(unlocks, skill);
    alternatives.push({
      name: WARRIORS_GUILD_ENTRY_LABEL,
      met: meetsWarriorsGuildEntry(unlocks),
      routes: [
        { name: '130 combined', met: lvl('Attack') + lvl('Strength') >= 130, detail: `${lvl('Attack') + lvl('Strength')}/130` },
        { name: '99 Attack', met: meetsSkillRequirement(unlocks, 'Attack', 99) },
        { name: '99 Strength', met: meetsSkillRequirement(unlocks, 'Strength', 99) },
      ],
    });
  }

  // The guide card's access route, its Keys, the checks only the player can confirm and what
  // else the card says is not ready (utils/strategyRequirement.ts), so the route never reads
  // 100% while the card is not ready.
  let manualChecks: RouteItem[] | undefined;
  let keys: RouteItem[] | undefined;
  let blockers: RouteItem[] | undefined;
  const keyDependencies: TableDependency[] = [];
  if (kind === 'strategy') {
    const { parts } = analyzeRequirement(req, unlocks, gameModeId);
    if (req.accessRoutes?.length) {
      alternatives.push({
        name: 'One of: ' + req.accessRoutes.map(route => route.label).join(' or '),
        met: !parts.missingAccessRoute,
        routes: req.accessRoutes.map(route => ({
          name: route.label,
          met: (route.diaries ?? []).every(d => unlocks.diaries.includes(d))
            && Object.entries(route.skills ?? {}).every(([skill, level]) => meetsSkillRequirement(unlocks, skill, level)),
        })),
      });
    }
    const entryKeys = [parts.keys.own, parts.keys.extra].filter(key => key !== null);
    if (entryKeys.length) {
      keys = entryKeys.map(key => ({
        name: key.options.map(option => option.id).join(' or '),
        met: key.met,
        detail: [...new Set(key.options.map(option => option.table))].join(' or '),
      }));
    }
    for (const key of entryKeys) if (!key.met) keyDependencies.push(...key.options);
    const checks = [...new Set([...parts.manualChecks, ...parts.confirmChecks, ...parts.chunkChecks])];
    if (checks.length) manualChecks = checks.map(name => ({ name, met: false }));
    // The Quest Point and Warriors' Guild door rules are already steps above; so are the
    // quests, levels and areas this route lists itself.
    const shown = (label: string) => quests.some(q => q.name === label)
      || regions.some(r => r.name === label)
      || skills.some(s => {
        const level = label.startsWith(s.skill + ' ') ? Number(label.slice(s.skill.length + 1)) : NaN;
        return level <= s.needLevel;
      });
    const others = parts.activityBlockers
      .filter(b => b.kind !== 'questPoints' && b.label !== WARRIORS_GUILD_ENTRY_LABEL && !shown(b.label))
      .map(b => b.label);
    if (others.length) blockers = [...new Set(others)].map(name => ({ name, met: false }));
  }

  const haveQp = unlocks.quests.reduce((acc, id) => acc + (QUEST_DATA[id]?.points ?? 0), 0);
  const questPoints = qpNeed > 0 ? { need: qpNeed, have: haveQp, met: haveQp >= qpNeed } : undefined;

  // ── Which key tables help ────────────────────────────────────────────────
  const dependencies: TableDependency[] = [];
  dependencies.push(...tableDependenciesForSteps([...equipmentSteps.values()]));
  for (const region of regionSet) {
    if (isRegionMet(region, unlocks, gameModeId)) continue;
    if (REGION_GROUPS[region]) {
      for (const child of REGION_GROUPS[region]) {
        if (!isAreaReachable(child, unlocks, gameModeId)) {
          dependencies.push({ table: TableType.REGIONS, id: child });
        }
      }
    } else {
      dependencies.push({ table: TableType.REGIONS, id: region });
    }
  }
  for (const s of skills) {
    // A Skills key helps only while the tier caps the skill below the need;
    // otherwise only XP is missing.
    if (!s.met && s.skill !== 'Combat level' && s.tierHave < s.tierNeeded) {
      dependencies.push({ table: TableType.SKILLS, id: s.skill });
    }
  }
  dependencies.push(...tableDependenciesForSteps(
    canonicalQuestPlan?.alternativeSteps.flatMap(step => step.routes.flatMap(route => route.blockers)) ?? [],
  ));
  dependencies.push(...keyDependencies);
  const tables = suggestTables(dependencies, unlocks, gameModeId, gameState.customMode, gameState);

  // ── Totals ────────────────────────────────────────────────────────────────
  const items: { met: boolean }[] = [
    ...quests, ...regions, ...skills, ...equipment, ...alternatives, ...diaries, ...(manualChecks ?? []),
    ...(keys ?? []), ...(blockers ?? []),
  ];
  if (questPoints) items.push({ met: questPoints.met });
  const total = Math.max(1, items.length);
  const done = items.filter(i => i.met).length;

  return {
    goalId, kind, description: req.description,
    quests, regions, skills, equipment, alternatives, diaries, questPoints, manualChecks, keys, blockers,
    sources: [], tables,
    totalSteps: total, completedSteps: done,
    percentage: Math.round((done / total) * 100),
  };
}

/** Parse a supply-chain "missing" reason into table-qualified unlocks. */
function collectNeededFromMissing(
  missing: string,
  unlocks: UnlockState,
  out: TableDependency[],
  gameModeId?: string,
) {
  const region = missing.match(/^Region: (.+)$/);
  if (region) {
    for (const r of region[1].split(' or ')) {
      const name = canonicalAreaName(r.trim());
      if (REGION_GROUPS[name]) {
        for (const child of REGION_GROUPS[name]) {
          if (!isAreaReachable(child, unlocks, gameModeId)) {
            out.push({ table: TableType.REGIONS, id: child });
          }
        }
      } else {
        out.push({ table: TableType.REGIONS, id: name });
      }
    }
    return;
  }
  const tagged = missing.match(/^(Merchant|Mobility): (.+)$/);
  if (tagged) {
    out.push({
      table: tagged[1] === 'Merchant' ? TableType.MERCHANTS : TableType.MOBILITY,
      id: tagged[2].trim(),
    });
    return;
  }
  const lockedSkill = missing.match(/^Skill Locked: (.+)$/);
  if (lockedSkill) {
    out.push({ table: TableType.SKILLS, id: lockedSkill[1].trim() });
  }
}

/** Rank spend tables by the chance a draw advances the goal. */
export function suggestTables(
  dependencies: Iterable<TableDependency>,
  unlocks: UnlockState,
  gameModeId = 'vanilla',
  customMode?: GameModeRules,
  run?: SeededRun,
): TableSuggestion[] {
  const neededByTable = new Map<TableType, Set<string>>();
  for (const { table, id } of dependencies) {
    if (!id) continue;
    const names = neededByTable.get(table) ?? new Set<string>();
    names.add(id);
    neededByTable.set(table, names);
  }
  if (neededByTable.size === 0) return [];
  const out: TableSuggestion[] = [];
  for (const [table, neededNames] of neededByTable) {
    let pool: string[];
    try {
      pool = getPoolAndStateKey(table, gameModeId, customMode).pool;
    } catch {
      continue; // tables without a gacha pool (Quests, Diaries, CAs)
    }
    if (!pool || pool.length === 0) continue;
    const remaining = randomUnlockPool(unlocks, gameModeId, 'key', table, customMode, run).map(candidate => candidate.item);
    if (remaining.length === 0) continue;
    const needed = remaining.filter(item => neededNames.has(item));
    if (needed.length === 0) continue;
    out.push({
      table,
      needed: needed.sort(),
      poolRemaining: remaining.length,
      odds: needed.length / remaining.length,
    });
  }
  return out.sort((a, b) => b.odds - a.odds).slice(0, 4);
}
