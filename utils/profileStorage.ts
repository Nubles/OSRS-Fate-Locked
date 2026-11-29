import { writerLeaseKey } from './profileWriterLease';
import {
  isQuotaExceededError,
  profileCorruptArchiveKey,
  profileMirrorMetadataKey,
  removeDisposableCaches,
} from './storageRecovery';
import { profileLifecycleMarkKey } from './lifecycleMark';
import { checksumSave } from './saveIntegrity';
import { MAX_SAVE_BYTES } from './saveSchema';
import type { SaveWriteAuthorization } from './profileWriterLease';

export const profileBaseKey = (profileId: string): string =>
  `FATE_PROFILE_${profileId}`;

export const profileBackupKey = (storageKey: string): string =>
  `${storageKey}__backups`;

export const profileExportNagKey = (storageKey: string): string =>
  `${storageKey}__exportNag`;

export const profileDiscordKey = (storageKey: string): string =>
  `${storageKey}__discord`;

/** This browser's online backup record for a run: its backup code and last upload. */
export const profileOnlineBackupKey = (storageKey: string): string =>
  `${storageKey}__onlineBackup`;

export const profileBackupRequestKey = (storageKey: string): string =>
  `${storageKey}__backupRequest`;

/** This browser's shared-progress record for a run: its id, write token and whether it publishes. */
export const profileProgressShareKey = (storageKey: string): string =>
  `${storageKey}__progressShare`;

export const profileDiscordCursorKey = (storageKey: string): string =>
  `${storageKey}__discordCursor`;

/** How many times each run was restored in this profile, outside GameState (utils/restoreCount.ts). */
export const profileRestoreCountKey = (storageKey: string): string =>
  `${storageKey}__restores`;

export const profileFeatureSeenKey = (profileId: string): string =>
  `fate_features_seen_v1_${profileId}`;

export interface CorruptSaveEvidence {
  primary: string | null;
  mirrorMetadata: string | null;
}

export interface CorruptSaveArchive {
  version: 1;
  capturedAt: number;
  primary: string | null;
  mirrorMetadata: string | null;
  primaryHash?: string;
  primaryBytes?: number;
  mirrorMetadataHash?: string;
  mirrorMetadataBytes?: number;
}

export interface CorruptSaveArchiveOptions {
  now?: () => number;
  checksum?: (data: string) => Promise<string>;
  maxBytes?: number;
  authorizeWrite?: () => SaveWriteAuthorization;
}

export type CorruptSaveArchiveResult =
  | { ok: true }
  | {
    ok: false;
    message: string;
    /**
     * The browser couldn't hold the copy (usually full storage). Recovery
     * then offers to download the copy instead, so it never dead-ends.
     */
    canDownloadInstead?: true;
  };

const archiveWriteFailure: CorruptSaveArchiveResult = {
  ok: false,
  message: 'There isn’t room in this browser to keep a copy of the save being replaced.',
  canDownloadInstead: true,
};

const byteLength = (value: string): number => new TextEncoder().encode(value).byteLength;

const archiveAuthorizationFailure = (
  authorization: SaveWriteAuthorization,
): CorruptSaveArchiveResult => ({
  ok: false,
  message: ('reason' in authorization && authorization.reason === 'ownership_conflict')
    ? 'Save ownership changed before recovery evidence could be archived.'
    : 'Recovery storage is unavailable.',
});

const checkArchiveAuthorization = (
  authorizeWrite: CorruptSaveArchiveOptions['authorizeWrite'],
): CorruptSaveArchiveResult | null => {
  if (authorizeWrite === undefined) return null;
  const authorization = authorizeWrite();
  if (authorization.ok) return null;
  return archiveAuthorizationFailure(authorization);
};

const boundedEvidence = async (
  value: string | null,
  maxBytes: number,
  checksum: (data: string) => Promise<string>,
): Promise<{ value: string | null; hash?: string; bytes?: number }> => {
  if (value === null) return { value: null };
  const bytes = byteLength(value);
  if (bytes <= maxBytes) return { value };
  return {
    value: null,
    hash: await checksum(value),
    bytes,
  };
};

/**
 * Build a bounded diagnostic record without exposing corrupt save bytes in
 * UI/error paths. Oversized values remain identifiable by exact byte length
 * and SHA-256, while values inside the existing save bound stay exportable.
 */
export const buildCorruptSaveArchive = async (
  evidence: CorruptSaveEvidence,
  options: CorruptSaveArchiveOptions = {},
): Promise<CorruptSaveArchive> => {
  const maxBytes = options.maxBytes ?? MAX_SAVE_BYTES;
  const checksum = options.checksum ?? checksumSave;
  const [primary, mirrorMetadata] = await Promise.all([
    boundedEvidence(evidence.primary, maxBytes, checksum),
    boundedEvidence(evidence.mirrorMetadata, maxBytes, checksum),
  ]);
  return {
    version: 1,
    capturedAt: options.now?.() ?? Date.now(),
    primary: primary.value,
    mirrorMetadata: mirrorMetadata.value,
    ...(primary.hash ? { primaryHash: primary.hash, primaryBytes: primary.bytes } : {}),
    ...(mirrorMetadata.hash
      ? { mirrorMetadataHash: mirrorMetadata.hash, mirrorMetadataBytes: mirrorMetadata.bytes }
      : {}),
  };
};

/**
 * Write and read back the bounded archive before any replacement is allowed.
 * A full browser storage first gives up the disposable caches, as saves do.
 */
export const archiveCorruptSave = async (
  storage: Pick<Storage, 'getItem' | 'setItem'> & Partial<Pick<Storage, 'removeItem'>>,
  storageKey: string,
  evidence: CorruptSaveEvidence,
  options: CorruptSaveArchiveOptions = {},
): Promise<CorruptSaveArchiveResult> => {
  try {
    const initialAuthorization = checkArchiveAuthorization(options.authorizeWrite);
    if (initialAuthorization !== null) return initialAuthorization;
    const archive = await buildCorruptSaveArchive(evidence, options);
    const postBuildAuthorization = checkArchiveAuthorization(options.authorizeWrite);
    if (postBuildAuthorization !== null) return postBuildAuthorization;
    const serialized = JSON.stringify(archive);
    const key = profileCorruptArchiveKey(storageKey);
    try {
      storage.setItem(key, serialized);
    } catch (error) {
      if (!isQuotaExceededError(error) || storage.removeItem === undefined) throw error;
      removeDisposableCaches(storage as Pick<Storage, 'removeItem'>);
      const afterCleanup = checkArchiveAuthorization(options.authorizeWrite);
      if (afterCleanup !== null) return afterCleanup;
      storage.setItem(key, serialized);
    }
    if (storage.getItem(key) !== serialized) return archiveWriteFailure;
    return { ok: true };
  } catch {
    return archiveWriteFailure;
  }
};

export const profileOwnedKeys = (profileId: string): readonly string[] => {
  const storageKey = profileBaseKey(profileId);
  return [
    storageKey,
    profileBackupKey(storageKey),
    profileExportNagKey(storageKey),
    profileDiscordKey(storageKey),
    profileDiscordCursorKey(storageKey),
    profileRestoreCountKey(storageKey),
    profileOnlineBackupKey(storageKey),
    profileBackupRequestKey(storageKey),
    profileProgressShareKey(storageKey),
    profileFeatureSeenKey(profileId),
    writerLeaseKey(storageKey),
    profileMirrorMetadataKey(storageKey),
    profileLifecycleMarkKey(storageKey),
    profileCorruptArchiveKey(storageKey),
  ];
};

export interface ProfileDeleteResult {
  removed: string[];
  failed: string[];
}

export const deleteProfileStorage = (
  storage: Pick<Storage, 'getItem' | 'removeItem'>,
  profileId: string,
  keys: readonly string[] = profileOwnedKeys(profileId),
): ProfileDeleteResult => {
  const result: ProfileDeleteResult = { removed: [], failed: [] };
  for (const key of keys) {
    let existed = false;
    try {
      existed = storage.getItem(key) !== null;
    } catch {
      result.failed.push(key);
      continue;
    }
    try {
      storage.removeItem(key);
    } catch {
      // Readback is authoritative because some Storage implementations can
      // remove the value and still throw.
    }
    try {
      if (storage.getItem(key) !== null) {
        result.failed.push(key);
      } else if (existed) {
        result.removed.push(key);
      }
    } catch {
      result.failed.push(key);
    }
  }
  return result;
};
