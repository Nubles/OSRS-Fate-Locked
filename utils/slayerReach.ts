import { compileRawRequirements, evaluateRouteGates } from './questRoutes/accountRequirements';
/**
 * Slayer task reachability.
 *
 * Given each Slayer master's assignable-monster table (from the chunk picker)
 * and your current state, work out which tasks you could actually be assigned
 * and complete: Slayer level, quest unlocks, combat level, and whether the
 * monster lives in a chunk you've unlocked.
 */

import { UnlockState } from '../types';
import { SlayerMasters, SlayerAssignment } from '../services/ChunkContentService';
import { SLAYER_MASTER_REQUIREMENTS, type SlayerMasterRequirementOption } from '../data/slayerMasterRequirements';
import { isAreaReachable } from './reachability';
import { chunkPlaceLabel, enterableChunk, gatedEntranceLabels, ownsAnyChunk, slayerMasterChunks } from './activityAccess';
import { canonicalBossId } from './contentIdentity';
import { pendingQuestProgress } from '../data/questProgress';

export type SlayerStatus =
  | 'ready'         // assignable and reachable right now
  | 'slayer-locked' // Slayer skill/level too low
  | 'quest-locked'  // a quest unlock is missing
  | 'combat-locked' // combat level below the master's assignment floor
  | 'area-locked'   // requirements met, but no unlocked chunk has it
  | 'access-blocked'
  | 'access-unknown'
  | 'no-location';  // not found in the chunk dataset

export type SlayerMasterBlocker = {
  status: Exclude<SlayerStatus, 'ready' | 'no-location'>;
  label: string;
};

export interface SlayerTaskRow {
  monster: string;
  slayer?: number;
  combat?: number;
  req?: string[];
  weight: number;
  status: SlayerStatus;
  loc: { cx: number; cy: number; unlocked: boolean } | null;
  masterBlocker?: SlayerMasterBlocker;
  /** What else the master asks for that the run lacks: a skill level, or a Slayer reward. */
  blocker?: string;
}

export interface SlayerMasterReach {
  master: string;
  rows: SlayerTaskRow[];
  ready: number;
  total: number;
  masterBlocker?: SlayerMasterBlocker;
}

export interface SlayerReach {
  combatLevel: number;
  slayerLevel: number;
  slayerUnlocked: boolean;
  masters: SlayerMasterReach[];
}

/** Resolve a task name to a representative chunk (best-effort, may be null). */
export type LocateFn = (taskName: string, assignment?: SlayerAssignment, master?: string) => {
  cx: number; cy: number; unlocked: boolean; accessStatus?: 'ALLOWED' | 'NOT_READY' | 'LOCKED' | 'UNKNOWN';
} | null;

/** Effective usable level after applying the currently unlocked method tier. */
export const effectiveSkillLevel = (
  unlocks: Pick<UnlockState, 'skills' | 'levels'>,
  skill: string,
  fallback = 1,
): number => {
  const raw = Math.max(unlocks.levels?.[skill] ?? fallback, fallback);
  const tier = unlocks.skills?.[skill] ?? 0;
  return Math.min(raw, Math.min(99, tier * 10));
};
export const combatLevel = (levels: Record<string, number>): number => {
  const L = (k: string, d = 1) => Math.max(levels[k] ?? d, d);
  const base = 0.25 * (L('Defence') + L('Hitpoints', 10) + Math.floor(L('Prayer') / 2));
  const melee = 0.325 * (L('Attack') + L('Strength'));
  const range = 0.325 * Math.floor((3 * L('Ranged')) / 2);
  const mage = 0.325 * Math.floor((3 * L('Magic')) / 2);
  return Math.floor(base + Math.max(melee, range, mage));
};

/**
 * The account's real OSRS combat level.
 *
 * Skill tiers restrict which methods/content the run may use; they do not
 * reduce levels already earned on the account. Combat-level gates therefore
 * use the tracked raw levels rather than method-tier-capped skill levels.
 */
export const actualCombatLevel = (
  unlocks: Pick<UnlockState, 'levels'>,
): number => combatLevel(unlocks.levels ?? {});
const masterBlocker = (
  master: string,
  unlocks: UnlockState,
  gameModeId: string | undefined,
  questSet: Set<string>,
  combat: number,
): SlayerMasterBlocker | undefined => {
  // Chunked: the master's own chunk must be owned, not any chunk of the area.
  const masterChunks = gameModeId === 'chunked' ? slayerMasterChunks(master) : [];
  // A gated way in (the 51 Agility pipe to Vannaka) counts once its requirements are met.
  if (masterChunks.length > 0 && !ownsAnyChunk(masterChunks, unlocks) && !enterableChunk([], unlocks, master).open) {
    return { status: 'area-locked', label: `Master: ${[...masterChunks.map(chunkPlaceLabel), ...gatedEntranceLabels(master)].join(' or ')}` };
  }

  const requirements = SLAYER_MASTER_REQUIREMENTS[master];
  if (!requirements) return undefined;

  const missingArea = masterChunks.length > 0
    ? undefined
    : requirements.areas?.find(area => !isAreaReachable(area, unlocks, gameModeId));
  if (missingArea) return { status: 'area-locked', label: `Master: ${missingArea}` };

  const missingQuest = requirements.quests?.find(quest => !questSet.has(quest));
  if (missingQuest) return { status: 'quest-locked', label: `Master: ${missingQuest}` };

  const optionSkillsMet = (option: SlayerMasterRequirementOption): boolean =>
    Object.entries(option.skills ?? {}).every(([skill, level]) =>
      effectiveSkillLevel(unlocks, skill) >= level);
  const optionMet = (option: SlayerMasterRequirementOption): boolean =>
    optionSkillsMet(option) && (option.combatLevel == null || combat >= option.combatLevel);

  const eligible = requirements.oneOf?.filter(optionMet);
  if (requirements.oneOf?.length && !eligible?.length) {
    const status = requirements.oneOf.some(optionSkillsMet) ? 'combat-locked' : 'slayer-locked';
    return {
      status,
      label: `Master: ${requirements.oneOf.map(option => option.label).join(' or ')}`,
    };
  }

  const pendingProgress = pendingQuestProgress(requirements.questProgress, [...questSet]);
  if (eligible?.length && eligible.every(option => option.manualCheck)) {
    pendingProgress.push(eligible.map(option => option.manualCheck).join(' or '));
  }
  if (pendingProgress.length) return { status: 'access-unknown', label: pendingProgress.join('; ') };
  return undefined;
};

export function slayerReachability(
  masters: SlayerMasters,
  unlocks: UnlockState,
  locate: LocateFn,
  gameModeId?: string,
): SlayerReach {
  const slayerLevel = effectiveSkillLevel(unlocks, 'Slayer');
  const slayerUnlocked = (unlocks.skills?.['Slayer'] ?? 0) > 0;
  const combat = actualCombatLevel(unlocks);
  const questSet = new Set(unlocks.quests ?? []);


  const out: SlayerMasterReach[] = [];
  for (const [master, tasks] of Object.entries(masters)) {
    const masterGate = masterBlocker(master, unlocks, gameModeId, questSet, combat);
    const rows: SlayerTaskRow[] = [];
    for (const [monster, info] of Object.entries(tasks)) {
      // A boss task: the master picks only a boss whose Slayer level, quests and other levels the run has.
      const assignment = info.bosses
        ? { ...info, bosses: info.bosses.filter(boss => slayerLevel >= (boss.slayer ?? 1)
          && (boss.quests ?? []).every(quest => questSet.has(quest))
          && Object.entries(boss.skills ?? {}).every(([skill, level]) => effectiveSkillLevel(unlocks, skill) >= level)
          && (!boss.anySkill || Object.entries(boss.anySkill).some(([skill, level]) => effectiveSkillLevel(unlocks, skill) >= level))) }
        : info;
      const loc = locate(monster, assignment, master);
      // Fate Locked locks each boss too: a boss task with none of its bosses unlocked says so.
      const noBossUnlocked = assignment.bosses && !assignment.bosses.some(boss => boss.monsters.some(name => {
        const bossId = canonicalBossId(name);
        return !bossId || (unlocks.bosses ?? []).includes(bossId);
      }));
      const gates = evaluateRouteGates(compileRawRequirements((info.req ?? []).map(raw => ({ raw, origin: 'ENTITY' as const }))), unlocks);
      const missingSkill = Object.entries(info.skills ?? {}).find(([skill, level]) => effectiveSkillLevel(unlocks, skill) < level);
      const missingReward = info.unlock && !(unlocks.slayerUnlocks ?? []).includes(info.unlock) ? info.unlock : undefined;
      // Something else the master asks for: a Slayer reward bought, or another skill's level.
      const blocker = missingReward ? `Needs ${missingReward}` : missingSkill ? `${missingSkill[0]} ${missingSkill[1]}` : undefined;
      let status: SlayerStatus;
      let rowBlocker: string | undefined;
      if (masterGate) status = masterGate.status;
      else if (!slayerUnlocked || (info.slayer != null && slayerLevel < info.slayer)) status = 'slayer-locked';
      else if (blocker) { status = 'slayer-locked'; rowBlocker = blocker; }
      // A plain blocker wins over a question, as in permissionStatus.ts routeStatus.
      else if (gates.hasDataGap && !gates.blockers.some(g => g.type != 'UNRESOLVED' && !(g.type == 'QUEST_PROGRESS' && !questSet.has(g.questId)))) status = 'access-unknown';
      else if (gates.blockers.length) status = 'quest-locked';
      else if (info.combat != null && combat < info.combat) status = 'combat-locked';
      else if (!loc) status = 'no-location';
      else if (loc.accessStatus === 'UNKNOWN') status = 'access-unknown';
      else if (loc.accessStatus === 'NOT_READY') status = 'access-blocked';
      else if (!loc.unlocked) {
        status = 'area-locked';
        if (noBossUnlocked) rowBlocker = 'Needs a boss unlock';
      }
      else status = 'ready';

      rows.push({
        monster, slayer: info.slayer, combat: info.combat, req: info.req, weight: info.weight, status, loc,
        ...(masterGate ? { masterBlocker: masterGate } : {}),
        ...(rowBlocker ? { blocker: rowBlocker } : {}),
      });
    }
    rows.sort((a, b) =>
      Number(b.status === 'ready') - Number(a.status === 'ready') ||
      (a.slayer ?? 0) - (b.slayer ?? 0) ||
      a.monster.localeCompare(b.monster));
    out.push({
      master,
      rows,
      ready: rows.filter(r => r.status === 'ready').length,
      total: rows.length,
      ...(masterGate ? { masterBlocker: masterGate } : {}),
    });
  }

  return { combatLevel: combat, slayerLevel, slayerUnlocked, masters: out };
}
