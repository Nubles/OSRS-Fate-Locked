
import type { GameModeRules } from './config/gameModes';
import type { KeyRollContext } from './config/vanillaKeyEconomy';
import type { RitualState } from './utils/ritualEffects';

export enum DropSource {
  QUEST_NOVICE = 'Quest (Novice)',
  QUEST_INTERMEDIATE = 'Quest (Intermediate)',
  QUEST_EXPERIENCED = 'Quest (Experienced)',
  QUEST_MASTER = 'Quest (Master)',
  QUEST_GRANDMASTER = 'Quest (Grandmaster)',
  CA_EASY = 'Combat Achievement (Easy)',
  CA_MEDIUM = 'Combat Achievement (Medium)',
  CA_HARD = 'Combat Achievement (Hard)',
  CA_ELITE = 'Combat Achievement (Elite)',
  CA_MASTER = 'Combat Achievement (Master)',
  CA_GRANDMASTER = 'Combat Achievement (Grandmaster)',
  LEVEL_UP = 'Level Up',
  COLLECTION_LOG = 'Collection Log',
  DIARY_EASY = 'Diary (Easy)',
  DIARY_MEDIUM = 'Diary (Medium)',
  DIARY_HARD = 'Diary (Hard)',
  DIARY_ELITE = 'Diary (Elite)',

  // Specific Slayer Tiers
  SLAYER_BEGINNER = 'Slayer (Turael/Spria)',
  SLAYER_MAZCHNA = 'Slayer (Mazchna)',
  SLAYER_VANNAKA = 'Slayer (Vannaka)',
  SLAYER_CHAELDAR = 'Slayer (Chaeldar)',
  SLAYER_KONAR = 'Slayer (Konar)',
  SLAYER_NIEVE = 'Slayer (Nieve/Steve)',
  SLAYER_KRYSTILIA = 'Slayer (Krystilia)',
  SLAYER_DURADEL = 'Slayer (Duradel/Kuradal)',
  SLAYER_BOSS = 'Slayer (Boss Task)',

  CLUE_BEGINNER = 'Clue Scroll (Beginner)',
  CLUE_EASY = 'Clue Scroll (Easy)',
  CLUE_MEDIUM = 'Clue Scroll (Medium)',
  CLUE_HARD = 'Clue Scroll (Hard)',
  CLUE_ELITE = 'Clue Scroll (Elite)',
  CLUE_MASTER = 'Clue Scroll (Master)',

  // Repeatable endgame faucets — roll per completion of the content. Bosses are
  // rolled per-encounter (see data/bossKeyTiers) by difficulty tier; raids share
  // the top boss rate; minigames and pets are flat.
  BOSS_LOW = 'Boss (Low)',
  BOSS_MID = 'Boss (Mid)',
  BOSS_HIGH = 'Boss (High)',
  RAID = 'Raid',
  ACTIVITY_MINIGAME = 'Activity (Minigame)',
  PET = 'Pet Drop',
  CHUNK_EXPLORE = 'Exploring (Chunked)',
  FATE_MARK = 'Gilded chunk (Chunked)',

  CUSTOM = 'Custom',
}
export type FateCompensationChoice = 'none' | 'chaos' | 'full';

export type FateCompensationStatus =
  | 'pending'
  | 'not_eligible'
  | FateCompensationChoice;

export interface FateCompensationState {
  releaseId: string;
  status: FateCompensationStatus;
  chaosKeys: number;
  pityKeys: number;
  fatePoints: number;
  choice?: FateCompensationChoice;
}

/**
 * How a run that logged pets before they gave an Omni-Key evens it out:
 * 'owe' gives up its next Standard Keys, 'gamble' gives them up for Fate
 * towards a Void Gambit, and 'free' keeps everything.
 */
export type PetCompensationChoice = 'owe' | 'gamble' | 'free';

export interface PetCompensationState {
  releaseId: string;
  status: 'pending' | 'not_eligible' | PetCompensationChoice;
  /** Earlier pet rolls that paid a Standard Key and no Omni-Key: each now earns an Omni-Key. */
  keyOnlyPets: number;
  /** Earlier pet rolls that already brought an Omni-Key: named, but nothing more is owed. */
  omniPets: number;
}



/** Fate awarded when a key roll fails. */
export type FailureFateAward = 1 | 2 | 3;
export enum TableType {
  EQUIPMENT = 'Equipment',
  SKILLS = 'Skills',
  REGIONS = 'Regions',
  MOBILITY = 'Mobility',
  ARCANA = 'Arcana',
  POH = 'Housing',
  MERCHANTS = 'Merchants',
  MINIGAMES = 'Minigames',
  BOSSES = 'Bosses',
  STORAGE = 'Storage',
  GUILDS = 'Guilds',
  FARMING_LAYERS = 'Farming Patches',
  AGILITY_COURSES = 'Agility Courses',
  SLAYER_UNLOCKS = 'Slayer Unlocks',
  /** Chunked mode only — one map-region chunk at a time, adjacent to the unlocked set. */
  CHUNKS = 'Chunks',
  QUESTS = 'Quests',
  DIARIES = 'Diaries',
  COMBAT_ACHIEVEMENTS = 'Combat Achievements',
  /** Bank-locked modes only — each bankable location is its own unlock. */
  BANKS = 'Banks',
}

export interface LogEntry {
  id: string;
  timestamp: number;
  // The reducer emits ROLL_SUCCESS / ROLL_OMNI / ROLL_FAIL / PITY for roll
  // outcomes; the bare 'ROLL' literal was a footgun (consumers filtered for
  // it expecting all rolls and got nothing). Use isRollEntry() in utils
  // instead of comparing to 'ROLL'.
  type: 'UNLOCK' | 'PITY' | 'ALTAR' | 'ROLL_SUCCESS' | 'ROLL_FAIL' | 'ROLL_OMNI' | 'LEVEL_UP' | 'XTREME_MILESTONE' | 'COMPENSATION' | 'PET' | 'ACHIEVEMENT' | 'FATE';
  source?: string;
  result?: 'SUCCESS' | 'FAIL';
  rollValue?: number;
  baseThreshold?: number;
  threshold?: number;
  message: string;
  details?: string;
  // Loosely typed to accommodate varied event metadata across roll, unlock, ritual, and level-up events.
  // Tightening this to a discriminated union would require changes across 20+ component files.
  meta?: Record<string, any>;
  prevHash?: string;
  hash?: string;
}

export interface RollAnalyticsMeta {
  successProbability: number;
  luckApplied: boolean;
  drawResolution: 1000 | 10000;
  standardKeysAwarded: number;
  rewardKind: 'normal' | 'greed' | 'pity' | 'omni' | 'none';
}

export interface RollIntent {
  source: string;
  threshold: number;
  failureFate: FailureFateAward;
  target: string;
  /** Vanilla boss or clue context, as the Farm cards pass it to the roll. */
  context?: KeyRollContext;
}

export interface GameEventMeta {
  fateEventId?: string;
  detectorId?: string;
  detectorVersion?: number;
  chaosKeysAwarded?: number;
  guaranteedChaosKeysAwarded?: number;
  randomChaosKeysAwarded?: number;
}

export interface DetectedEventIdentity {
  runId: string;
  account: string;
  runRevision: number;
}

export type DetectedProgress =
  | { kind: 'SKILL_LEVEL'; skill: string; level: number }
  | { kind: 'QUEST'; questId: string }
  | { kind: 'CA_TASK'; taskId: string }
  | { kind: 'DIARY_TASK'; taskId: string }
  | { kind: 'COLLECTION_ITEM'; itemId: number }
  | { kind: 'PET'; petId: number }
  | { kind: 'NONE' };

export interface EventCandidate {
  label: string;
  target: string;
}

export type EventClassification =
  | { state: 'READY'; intent: RollIntent; progress: DetectedProgress }
  | { state: 'NEEDS_CONFIRMATION'; reason: string; candidates?: EventCandidate[] }
  | { state: 'BLOCKED'; reason: string; candidates?: EventCandidate[] }
  | { state: 'DUPLICATE'; reason: string; candidates?: EventCandidate[] };

export interface UnlockState {
  equipment: Record<string, number>; // Store Tier level (0-9)
  skills: Record<string, number>; // Name -> Tier (1-10)
  levels: Record<string, number>; // Name -> Current Level (1-99)
  regions: string[];
  /**
   * Chunked mode only — individual unlocked map-region chunks, keyed "cx,cy".
   * Optional (defaults to []) so the many UnlockState fixtures across the test
   * suite, written before this mode existed, don't all need updating.
   */
  chunks?: string[];
  mobility: string[];
  arcana: string[];
  housing: string[];
  merchants: string[];
  minigames: string[];
  bosses: string[];
  storage: string[];
  guilds: string[];
  farming: string[];
  slayerUnlocks: string[];
  /**
   * Bank-locked modes only (rules.bankLocks): physical locations use canonical
   * chunk ids ("cx*256+cy"), while locationless services use stable virtual ids.
   * Optional so existing saves/fixtures default to []; ignored when bankLocks is off.
   */
  banks?: string[];
  quests: string[]; // List of completed Quest IDs
  diaries: string[]; // List of completed Diary IDs (e.g. "Ardougne Easy")
  cas: string[]; // List of completed CA tiers (e.g. "Easy")
  completedTasks: string[]; // Individual Task IDs
  collectionLog: Record<number, number>; // ItemID -> Count
}

export interface PendingUnlock {
  id: string;
  table: TableType;
  item: string;
  /** 'mercy' and 'breakthrough' are Chunked's free fate draws: cost 0, nothing spent. */
  costType: 'key' | 'chaosKey' | 'mercy' | 'breakthrough';
  cost: number;
}

export interface RuneProofProgress {
  version: 1;
  items: Record<string, string[]>;
  actions: Record<string, { revision: string | null; ids: string[] }>;
}

export interface CollectionLogIdentity {
  version: 1;
  /** Historical counts and their conflicting slots stay quarantined across browsers. */
  quarantinedIds: number[];
}

/** Sync & Roll's baseline for the linked OSRS name (utils/syncBaseline.ts). */
export interface SyncBaseline {
  /** The name the baseline is for. */
  account: string;
  /** Each skill's level when linked; null while the hiscores haven't reported it. Absent until the first reading (pending). */
  levels?: Record<string, number | null>;
  /** When the reading was taken (ms). */
  takenAt?: number;
}

/** Sync & Roll's boss kill and clue casket baseline (utils/syncActivity.ts). */
export interface SyncScores {
  /** The name the counts are for. */
  account: string;
  /** Each Wise Old Man boss or clue metric's count when first read; null while unknown. */
  scores: Record<string, number | null>;
  /** When they were read (ms): rolls in the history since then count against new kills. */
  takenAt: number;
}

export interface GameState {
  /** Presence records a run-scoped identity review; fresh canonical writes need no legacy cache. */
  collectionLogIdentity?: CollectionLogIdentity;
  /** Presence also records that legacy browser-only guide checks were migrated. */
  runeProofProgress?: RuneProofProgress;
  /** Already charged and awarded; acceptance only dismisses its reveal. */
  pendingUnlock?: PendingUnlock;
  /** Ownership splits applied; absent on saves from before the map correction. */
  areaUnlockRevision?: 1;
  /** Hitpoints made free and its paid tiers refunded; absent on saves from before 30 October 2026. */
  hitpointsRevision?: 1;
  /** Canonical reducer states are stamped at the strict save boundary. */
  version: number;
  /** Stable identity for one run across exports, restarts, and relay delivery. */
  runId: string;
  /** Monotonic revision of persistent run state. */
  runRevision: number;
  keys: number;
  specialKeys: number;
  chaosKeys: number;
  /** Vanilla boss standard keys already awarded, by canonical boss name. */
  bossStandardKeysAwarded?: Record<string, number>;
  /** Vanilla minigame standard keys already awarded, by minigame name. */
  minigameStandardKeysAwarded?: Record<string, number>;
  /** Vanilla clue standard keys already awarded across every clue tier. */
  clueStandardKeysAwarded?: number;
  fatePoints: number;
  /** Frozen one-time offer for the weighted-Fate balance release. */
  fateCompensation: FateCompensationState;
  /** Frozen one-time offer for runs that logged pets before a pet gave an Omni-Key. */
  petCompensation: PetCompensationState;
  /** Pets claimed for their Omni-Key, by id from data/pets.ts: each pet counts once. */
  petsClaimed?: number[];
  /** Standard Keys the run gave up in the pet compensation: the next ones it earns pay these first. */
  keysOwed?: number;
  activeBuff: 'NONE' | 'LUCK' | 'GREED';
  /** The newer Void Altar rituals still running (Ward, Tears, Pact, Invocations, Barrows, Mimic) and Sacrifices used. */
  rituals?: RitualState;
  unlocks: UnlockState;
  history: LogEntry[];
  animationsEnabled?: boolean;
  /** Show the advisor / recommendation panels across the app (default off). */
  advisorsEnabled?: boolean;
  /**
   * Progressive-disclosure escape hatch: when true, every gated surface
   * (dashboard tabs, header tools) is visible regardless of run milestones —
   * see utils/featureGates.ts. Default off; mature runs auto-graduate anyway
   * because the gates derive from game state.
   */
  revealAllFeatures?: boolean;
  hasSeenOnboarding?: boolean;
  pinnedGoals: string[]; // IDs from STRATEGY_DATABASE
  userNotes: Record<string, string>; // ID -> Note Content
  gameModeId?: string; // selected game mode
  customMode?: GameModeRules; // ruleset when gameModeId === 'custom'
  gameModeLocked?: boolean; // true once a mode has been chosen — permanent for the account
  /**
   * Seeded runs: when set, every gameplay outcome derives from
   * hash(rngSeed, versioned history context, purpose) — see utils/seededRng.ts.
   * Chosen at run start (weekly seed, custom phrase, or random) and locked
   * once the run has history. Undefined = classic Math.random play.
   */
  rngSeed?: string;
  /**
   * Missing/1 preserves legacy history-hash draws; 2 ignores incidental event IDs/time;
   * 3 picks a Chaos table before an entry. Version 4 includes the Archive bank in random draws.
   */
  rngVersion?: 1 | 2 | 3 | 4;
  /**
   * Hidden per-run salt for a run without a seed: its draws come from
   * hash(salt, semantic history, purpose) like a seeded run's, so restoring a
   * backup cannot re-roll a result (utils/seededRng.ts::runDrawSource). Made
   * at run start; older saves get one on load (legacyRunSalt). Never shown.
   */
  rngSalt?: string;
  /**
   * How many times this run was restored from a backup or imported over
   * itself. Merged with this browser's own count, which a restore cannot roll
   * back (utils/restoreCount.ts). Absent means never.
   */
  restoreCount?: number;
  loadout?: Record<string, number>; // equipment slot -> real item id (Gear mode)
  rival?: RivalState; // Rival Ghost the player is racing (optional)
  /** OSRS account this run is linked to (Sync & Roll's first fetch); the player can rename it. */
  linkedAccount?: string;
  /**
   * The linked account's hiscores levels when it was linked (and at each name
   * change): levels it already had, which Sync & Roll never rolls. Absent on
   * a run linked before baselines existed (it has none). See utils/syncBaseline.
   */
  syncBaseline?: SyncBaseline;
  /** Sync & Roll's kill and casket baseline; absent until the first reading after linking. */
  syncScores?: SyncScores;
  /**
   * Xtreme Start anti-softlock insurance: how many 50-total-level milestones
   * have already paid out a guaranteed key. Only accrues while gameModeId is
   * 'xtreme' AND unlocks.regions is still empty (no extra region unlocked yet)
   * — see XTREME_MILESTONE_INTERVAL in config/economy.ts. Stops mattering the
   * moment the run breaks out of Lumbridge, so it never touches the normal
   * key economy for any other mode.
   */
  xtremeMilestoneClaimed?: number;
  /** Retired: Chunked's start-chunk milestone counter (removed October 2026). Kept so old saves load; nothing reads it. */
  chunkedMilestoneClaimed?: number;
  /**
   * Achievement ids whose reward is settled (paid, or already earned when
   * rewards arrived). Absent on a run from before achievement rewards: its
   * first settlement records what it has earned so far and pays nothing.
   */
  achievementsClaimed?: string[];
  /** The earned achievement the player shows as their title. */
  achievementTitle?: string;
  /** Free rituals from achievements, by ritual id (one entry each); a cast uses one before any Fate. */
  freeRituals?: string[];
  /**
   * The player's hope list: locked unlocks they are hoping fate draws, as
   * "<table>|<entry id>" (utils/hopes.ts). Shown only; no draw reads it.
   */
  hopes?: string[];
  /**
   * Chunked Breakthroughs already rolled: skill -> the tier its last roll was
   * for (utils/chunkedFate.ts). One roll per skill per tier, won or lost.
   */
  chunkedBreakthroughs?: Record<string, number>;
  /**
   * Chunked exploring rolls (utils/chunkExplore.ts): `from` is how many chunks
   * the run held when it met the rule (older chunks pay nothing), and `done`
   * lists the things already rolled in each chunk, by chunk key.
   */
  chunkExplore?: { from: number; done: Record<string, string[]> };
  /**
   * The Ritual of the Cartographer's offer (chunk keys), drawn by fate when
   * the Altar's chooser first opens and kept until the ritual charts one, or
   * until none is on the frontier any more (utils/cartographerOffer.ts).
   */
  cartographerOffer?: string[];
  /**
   * When a Chunked run last gained a Key, an unlock or a level (set by
   * gameReducer). Fate's Mercy opens after MERCY_QUIET_MS without one, even
   * while the tracker thinks something is still left to do (utils/chunkedFate.ts).
   */
  chunkedProgressAt?: number;
  /** Chunked: Fate's Thread and the marks fate left on the run's chunks (utils/fateLand.ts). */
  fateLand?: FateLand;
}

/** Fate's omens: four boons (Blessed, Gilded, Fortunate, Chaotic) and four banes. */
export type FateMark = 'BLESSED' | 'GILDED' | 'FORTUNATE' | 'CHAOTIC' | 'CURSED' | 'WITHERED' | 'CLOUDED' | 'TANGLED';

/** Fated sites fate hides in a Chunked run's fog: a free ritual, a Chaos Key, a second chunk, or the thread's pull. */
export type FateSite = 'SHRINE' | 'HOARD' | 'RIFT' | 'WAYSTONE';

/** Chunked's Fate's Thread and fate's marks (utils/fateLand.ts). */
export interface FateLand {
  /** The chunk fate tied its thread to; absent while there's nowhere to tie one. */
  thread?: string;
  /** How many threads fate has seen fulfilled. */
  fulfilled: number;
  /** The mark fate left on each chunk it marked, by chunk key. */
  marks: Record<string, FateMark>;
  /** Gilded chunks whose free Key roll is still waiting. */
  gilded: string[];
  /** A Tangled chunk: fate's thread doesn't pull the next Chunks draw. */
  tangled?: boolean;
  /** Fated sites, by chunk key: placed once per run, hidden until the run is near. */
  sites?: Record<string, FateSite>;
  /** Regions whose seal is broken, each with the chunk that broke it ('' for land held before seals). */
  seals?: Record<string, string>;
  /** A Waystone: this many more Chunks Key draws all lean toward Fate's Thread. */
  pull?: number;
}

/** A simulated nemesis ('sim') or a friend's run snapshot ('friend') to race. */
export interface RivalState {
  mode: 'sim' | 'friend';
  personaId: string;
  name: string;
  emoji: string;
  keysPerDay: number; // simulated tempo (0 for friend snapshots)
  seed: number;
  startedAt: number;
  /** Player − rival completion at the last time the player checked (for taunts). */
  lastSeenLead?: number;
  /** Friend snapshot completion %, when mode === 'friend'. */
  friendPct?: number;
  friendName?: string;
}

// --- Profile System ---
export interface Profile {
  id: string;
  name: string;
  createdAt: number;
}

export interface ProfileDeletionIntentV1 {
  version: 1;
  deletionId: string;
  profileId: string;
  requestedAt: number;
  phase: 'pending_cleanup';
}

export interface ProfileMetadata {
  version: 2;
  revision: number;
  profiles: Profile[];
  activeProfileId: string;
  deletions: ProfileDeletionIntentV1[];
}
