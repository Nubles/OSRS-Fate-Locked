import React, { useCallback, useEffect, useRef } from 'react';
import { useGame } from '../context/GameContext';
import { useProfiles } from '../context/ProfileContext';
import { relaySync } from '../services/relaySync';
import { drainInactiveBackupDeletions, finishOnlineBackupDeletion } from '../utils/onlineBackupDeletion';
import { BACKUP_RETRY_MS, backupRun } from '../utils/onlineBackup';
import {
  ONLINE_BACKUP_EVENT,
  finishBackupRequest,
  readBackupRequest,
  isBackupDeletionStorageKey, readOnlineBackupRecord,
  receiveBackupStorageEvent,
  type OnlineBackupEventDetail,
} from '../utils/onlineBackupRecord';

/**
 * At most one upload every 30 minutes while the run changes. Each upload is
 * one of the relay's 1,000 KV writes a day for every player, and the save in
 * the browser stays the run's real copy; the backup is there for when that
 * copy is lost.
 */
export const ONLINE_BACKUP_INTERVAL_MS = 30 * 60 * 1000;
/** Let a burst of changes settle before uploading. */
export const ONLINE_BACKUP_SETTLE_MS = 30 * 1000;
/**
 * Leaving the page sends a waiting change early, but at most every 15 minutes:
 * players switch between the game and the tracker all the time, and the relay's
 * free plan allows 1,000 writes a day for everyone.
 */
export const ONLINE_BACKUP_HIDDEN_MIN_MS = 15 * 60 * 1000;

/** How long until the next scheduled upload of a changed run. */
export const nextUploadDelay = (lastUploadAt: number | undefined, now: number): number =>
  Math.max(ONLINE_BACKUP_SETTLE_MS, (lastUploadAt ?? 0) + ONLINE_BACKUP_INTERVAL_MS - now);

/**
 * How long to wait before retrying after `streak` retries in a row: what was
 * asked, doubled for each earlier refusal, at least 5 seconds and at most the
 * normal gap between uploads, so a relay that keeps refusing is never hammered.
 */
export const nextRetryDelay = (afterMs: number, streak: number): number =>
  Math.min(ONLINE_BACKUP_INTERVAL_MS, Math.max(5_000, afterMs) * 2 ** Math.min(streak, 10));

/**
 * Keeps the active run's online backup current (utils/onlineBackup.ts): when the
 * run changes, it uploads once things settle, at most every 30 minutes, and
 * earlier when the page is hidden with a change waiting, at most every 15
 * minutes. "Back up now" and turning backup on upload at once. A change that
 * would replace a backup of another or a longer run is held for the player
 * (OnlineBackupPanel); "Replace it" sends it. Only the tab that owns the save
 * uploads. Renders nothing.
 */
export const OnlineBackupDriver: React.FC = () => {
  const {
    history, unlocks, keys, specialKeys, chaosKeys, fatePoints, runRevision, stateReplacements,
    saveOwnershipStatus, getExportData,
  } = useGame();
  const { storageKeyForActiveProfile: storageKey } = useProfiles();
  const timer = useRef<number | null>(null);
  const running = useRef<AbortSignal | null>(null);
  const session = useRef<AbortController | null>(null);
  const retryStreak = useRef(0);
  const exportRef = useRef(getExportData);
  exportRef.current = getExportData;
  const ownerRef = useRef(saveOwnershipStatus);
  ownerRef.current = saveOwnershipStatus;

  const clearTimer = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const runRef = useRef<(force: boolean) => Promise<void>>(async () => {});
  const schedule = useCallback((delayMs: number) => {
    if (timer.current !== null) return;
    timer.current = window.setTimeout(() => {
      timer.current = null;
      void runRef.current(false);
    }, delayMs);
  }, []);

  runRef.current = async (force: boolean) => {
    const signal = session.current?.signal;
    if (!signal || signal.aborted || running.current === signal || ownerRef.current !== 'owner') return;
    const request = readBackupRequest(storageKey);
    running.current = signal;
    try {
      if (readOnlineBackupRecord(storageKey).deletePending) {
        const deleted = await finishOnlineBackupDeletion(storageKey, relaySync.base());
        if (signal.aborted) return;
        if (!deleted) schedule(nextRetryDelay(BACKUP_RETRY_MS, retryStreak.current++));
        else if (request) finishBackupRequest(storageKey, request);
        return;
      }
      // A held upload (another or a longer run is backed up) waits for the
      // player's "Replace it" in the Online backup tab; see backupRun.
      const outcome = await backupRun(
        storageKey,
        exportRef.current(),
        relaySync.base(),
        { force: force || request !== null, signal },
      );
      if (signal.aborted) return;
      if (outcome.kind === 'retry') schedule(nextRetryDelay(outcome.afterMs, retryStreak.current++));
      else {
        retryStreak.current = 0;
        if (request) finishBackupRequest(storageKey, request);
      }
    } finally {
      if (running.current === signal) running.current = null;
      const latest = readBackupRequest(storageKey);
      if (!signal.aborted && latest && latest !== request) {
        clearTimer();
        void runRef.current(true);
      }
    }
  };

  // A change in the run: back it up once things settle, at most every 30 minutes.
  useEffect(() => {
    const record = readOnlineBackupRecord(storageKey);
    if (!record.code || saveOwnershipStatus !== 'owner') return;
    schedule(nextUploadDelay(record.lastUploadAt, Date.now()));
  }, [storageKey, saveOwnershipStatus, history, unlocks, keys, specialKeys, chaosKeys, fatePoints, runRevision, stateReplacements, schedule]);

  // "Back up now", turning online backup on, and "Replace it".
  useEffect(() => {
    const onRequest = (event: Event) => {
      const detail = (event as CustomEvent<OnlineBackupEventDetail>).detail;
      if (detail?.storageKey !== storageKey) return;
      if (detail.action !== 'now' && detail.action !== 'replace') {
        if (readOnlineBackupRecord(storageKey).deletePending) schedule(BACKUP_RETRY_MS);
        return;
      }
      clearTimer();
      void runRef.current(true);
    };
    const onStorage = (event: StorageEvent) => receiveBackupStorageEvent(storageKey, event);
    const onOnline = () => {
      if (readOnlineBackupRecord(storageKey).deletePending) {
        clearTimer();
        void runRef.current(true);
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener(ONLINE_BACKUP_EVENT, onRequest);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener(ONLINE_BACKUP_EVENT, onRequest);
      window.removeEventListener('storage', onStorage);
    };
  }, [storageKey, clearTimer, schedule]);

  // A requested removal belongs to the cloud copy even after its profile closes.
  useEffect(() => {
    let active = true;
    let retry: number | undefined;
    let failures = 0;
    const drain = async () => {
      window.clearTimeout(retry);
      const done = await drainInactiveBackupDeletions(storageKey, relaySync.base());
      if (!active) return;
      window.clearTimeout(retry);
      if (done) failures = 0;
      else retry = window.setTimeout(drain, nextRetryDelay(BACKUP_RETRY_MS, failures++));
    };
    void drain();
    window.addEventListener('online', drain);
    const onStorage = (event: StorageEvent) => { if (isBackupDeletionStorageKey(event.key)) void drain(); };
    window.addEventListener('storage', onStorage);
    return () => {
      active = false;
      window.clearTimeout(retry);
      window.removeEventListener('online', drain);
      window.removeEventListener('storage', onStorage);
    };
  }, [storageKey]);

  // Leaving the page with a change waiting: send it now, unless one went lately.
  // A pending retry after a refusal is not a change waiting: it keeps its back-off.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState !== 'hidden' || timer.current === null || retryStreak.current > 0) return;
      const record = readOnlineBackupRecord(storageKey);
      if (Date.now() - (record.lastUploadAt ?? 0) < ONLINE_BACKUP_HIDDEN_MIN_MS) return;
      clearTimer();
      void runRef.current(false);
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [storageKey, clearTimer]);

  // A pending encryption or retry belongs to the tab and profile that started it.
  useEffect(() => {
    if (saveOwnershipStatus !== 'owner') return;
    const active = new AbortController();
    session.current = active;
    if (readBackupRequest(storageKey) || readOnlineBackupRecord(storageKey).deletePending) {
      clearTimer();
      void runRef.current(true);
    }
    return () => {
      active.abort();
      clearTimer();
    };
  }, [storageKey, clearTimer, saveOwnershipStatus]);

  return null;
};
