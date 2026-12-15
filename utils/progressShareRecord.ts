/**
 * This browser's shared-progress record for a run (docs/shared-progress.md).
 * Kept apart from utils/progressShare.ts (the relay requests), so the
 * always-mounted driver can read it without loading the rest.
 *
 * Shared progress with the Fate Locked Discord bot:
 *
 * When a player turns sharing on, this browser makes a random id and write
 * token for the run and publishes a ProgressSnapshot to the relay under that
 * id. A one-time link code lets the bot tie the run to the player's Discord
 * account. The record lives in per-profile localStorage OUTSIDE GameState, so
 * the write token never travels with exports, sync codes or backups.
 */
export const profileProgressShareKey = (storageKey: string): string => `${storageKey}__progressShare`;

export interface ProgressShareRecord {
  /** GameState.runId at the moment the player consented. Absent on pre-binding records. */
  runId?: string;
  /** 16 random bytes, base64url: where the relay keeps the run's progress. */
  id: string;
  /** 32 random bytes, base64url: proves this browser may replace or delete it. */
  token: string;
  /** Whether this browser publishes progress for the run. */
  enabled: boolean;
  /** Stop sharing has been requested locally and still needs a relay acknowledgement. */
  stopPending?: boolean;
  /** Expiry confirmed by the relay after it removed the summary. */
  reservedUntil?: number | null;
  /**
   * Whether the published summary is a public Adventurer's Log: then anyone
   * with the run's #/log/<id> link can read it, map included.
   */
  publicLog?: boolean;
  /** Discord sharing stays enabled while the relay is making the public URL private. */
  privatePending?: string;
}

/** Fired on window when a run's record changes, so the driver and the settings agree. */
export const PROGRESS_SHARE_EVENT = 'fate:progress-share';
export interface ProgressShareEventDetail { storageKey: string }

const ID_RE = /^[A-Za-z0-9_-]{22}$/;
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

const toBase64Url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export const newProgressShareRecord = (
  runId: string,
  random: (bytes: Uint8Array) => Uint8Array = bytes => crypto.getRandomValues(bytes),
): ProgressShareRecord => ({
  runId,
  id: toBase64Url(random(new Uint8Array(16))),
  token: toBase64Url(random(new Uint8Array(32))),
  enabled: true,
});

export const parseProgressShare = (raw: string | null): ProgressShareRecord | null => {
  try {
    const parsed = JSON.parse(raw ?? '');
    if (typeof parsed?.id === 'string' && ID_RE.test(parsed.id)
      && typeof parsed?.token === 'string' && TOKEN_RE.test(parsed.token)) {
      // Keep the snapshot opaque here. The sender validates it before every retry.
      const privatePending = parsed.enabled === true && parsed.publicLog !== true && typeof parsed.privatePending === 'string'
        ? parsed.privatePending : null;
      return {
        ...(typeof parsed.runId === 'string' && parsed.runId ? { runId: parsed.runId } : {}),
        id: parsed.id,
        token: parsed.token,
        enabled: parsed.enabled === true,
        ...(parsed.enabled === true && parsed.publicLog === true ? { publicLog: true } : {}),
        ...(privatePending ? { privatePending } : {}),
        ...(parsed.enabled === false && parsed.stopPending === true ? { stopPending: true } : {}),
        ...(parsed.enabled === false && (parsed.reservedUntil === null || Number.isFinite(parsed.reservedUntil))
          ? { reservedUntil: parsed.reservedUntil } : {}),
      };
    }
  } catch {
    /* missing or unreadable: not shared */
  }
  return null;
};

export const readProgressShare = (storageKey: string): ProgressShareRecord | null => {
  try { return parseProgressShare(localStorage.getItem(profileProgressShareKey(storageKey))); }
  catch { return null; }
};

// A deleted profile cannot service a Stop request. Keep each capability separately
// so concurrent requests for different profiles cannot overwrite each other.
export const REVOCATION_PREFIX = 'FATE_PROGRESS_REVOKE_';
export const REVOCATION_EVENT = 'fate:progress-revocations';
const notifyRevocations = () => {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(REVOCATION_EVENT));
};
export const queueProgressRevocation = (
  storageKey: string, record: ProgressShareRecord,
  storage: Pick<Storage, 'getItem'> & Partial<Pick<Storage, 'setItem'>> = localStorage,
): boolean => {
  const key = REVOCATION_PREFIX + record.id;
  const value = JSON.stringify({ storageKey, id: record.id, token: record.token, enabled: false, stopPending: true });
  try {
    if (storage.getItem(key) === value) return true;
    storage.setItem?.(key, value);
    if (storage.getItem(key) !== value) return false;
  } catch { return false; }
  notifyRevocations();
  return true;
};
export const pendingProgressRevocations = (): Array<{storageKey: string; record: ProgressShareRecord}> => {
  const result: Array<{storageKey: string; record: ProgressShareRecord}> = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(REVOCATION_PREFIX)) continue;
      const raw = localStorage.getItem(key);
      const record = parseProgressShare(raw);
      if (!record?.stopPending || key !== REVOCATION_PREFIX + record.id) continue;
      const { storageKey } = JSON.parse(raw!);
      if (typeof storageKey === 'string') result.push({ storageKey, record });
    }
  } catch { /* Keep unreadable requests on disk and retry when storage is available. */ }
  return result;
};
export const revocationQueued = (id: string): boolean => {
  try { return localStorage.getItem(REVOCATION_PREFIX + id) !== null; } catch { return true; }
};
export const finishProgressRevocation = (id: string): void => {
  try { localStorage.removeItem(REVOCATION_PREFIX + id); } catch { /* retry */ }
};

export const pendingPrivateShares = (): Array<{ storageKey: string; record: ProgressShareRecord }> => {
  const result: Array<{ storageKey: string; record: ProgressShareRecord }> = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.endsWith('__progressShare')) continue;
      const storageKey = key.slice(0, -'__progressShare'.length);
      const record = readProgressShare(storageKey);
      if (record?.privatePending) result.push({ storageKey, record });
    }
  } catch { /* A later retry can read the request when storage is available. */ }
  return result;
};

/** Authorization may change while the snapshot builder loads or a retry waits. */
export const mayPublishProgress = (storageKey: string, record: ProgressShareRecord, runId: string): boolean => {
  const current = readProgressShare(storageKey);
  return !!runId && current?.enabled === true && !current.privatePending && current.runId === runId && record.runId === runId
    && !revocationQueued(current.id) && current.id === record.id && current.token === record.token
    && current.publicLog === record.publicLog;
};

/** Keep the settings and publisher in sync across open tabs of the profile. */
export const subscribeProgressShare = (storageKey: string, refresh: () => void): (() => void) => {
  const onChange = (event: Event) => {
    if ((event as CustomEvent<ProgressShareEventDetail>).detail?.storageKey === storageKey) refresh();
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === profileProgressShareKey(storageKey)) refresh();
  };
  window.addEventListener(PROGRESS_SHARE_EVENT, onChange);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(PROGRESS_SHARE_EVENT, onChange);
    window.removeEventListener('storage', onStorage);
  };
};

export const writeProgressShare = (storageKey: string, record: ProgressShareRecord | null): boolean => {
  try {
    if (record) localStorage.setItem(profileProgressShareKey(storageKey), JSON.stringify(record));
    else localStorage.removeItem(profileProgressShareKey(storageKey));
  } catch {
    return false;
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent<ProgressShareEventDetail>(PROGRESS_SHARE_EVENT, { detail: { storageKey } }));
  return true;
};
