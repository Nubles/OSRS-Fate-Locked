import React, { useEffect, useRef, useState } from 'react';
import { useGame } from '../context/GameContext';
import { useProfiles } from '../context/ProfileContext';
import { relaySync } from '../services/relaySync';
import { showToast } from '../utils/toast';
import {
  mayPublishProgress, readProgressShare, subscribeProgressShare, writeProgressShare,
  PROGRESS_SHARE_EVENT, type ProgressShareEventDetail, pendingPrivateShares, queueProgressRevocation, pendingProgressRevocations, finishProgressRevocation, revocationQueued,
  REVOCATION_EVENT, REVOCATION_PREFIX,
} from '../utils/progressShareRecord';

/** Coalesce changes: publish once they pause this long. */
export const PROGRESS_SETTLE_MS = 60_000;
/**
 * Publishes are at least this far apart (the relay accepts one a minute).
 * Each is one of the relay's 1,000 KV writes a day for every player, and the
 * Discord feed posts a publish's new unlocks together, so a run of unlocks
 * goes out as one.
 */
export const PROGRESS_MIN_GAP_MS = 3 * 60_000;

/**
 * Publishes the run's progress for the Fate Locked Discord bot while sharing
 * is on (utils/progressShare.ts). Renders nothing and must stay ALWAYS-MOUNTED
 * (RollInboxDriver rule): progress changes from any tab. Each publish is a KV
 * write, so changes settle for a minute, publishes are 3 minutes apart, and
 * an unchanged snapshot is never sent twice (after a reload the relay itself
 * skips the write). Only the tab that owns the save publishes, and it follows
 * the stored record, which another tab of the profile may change. The snapshot
 * builder pulls in the quest and diary tables, so it and the relay requests
 * load only once sharing is on.
 */
export const ProgressShareDriver: React.FC = () => {
  const { runId, unlocks, history, gameModeId, customMode, linkedAccount, saveOwnershipStatus } = useGame();
  const { storageKeyForActiveProfile: storageKey } = useProfiles();
  const [record, setRecord] = useState(() => readProgressShare(storageKey));
  /** The run id this driver published since sharing was last on (or the page loaded). */
  const publishedId = useRef<string | null>(null);
  const notifiedLegacyId = useRef<string | null>(null);
  const lastAt = useRef(0);
  const activeRun = useRef(runId);
  activeRun.current = runId;

  useEffect(() => {
    const refresh = () => setRecord(readProgressShare(storageKey));
    refresh();
    return subscribeProgressShare(storageKey, refresh);
  }, [storageKey]);

  // Older links have no run id. Keep the link and wait for a choice in
  // settings instead of publishing the current run or removing the old one.
  useEffect(() => {
    if (!runId || saveOwnershipStatus !== 'owner') return;
    const current = readProgressShare(storageKey);
    if (!current) return;
    if (!current.runId && current.enabled) {
      if (notifiedLegacyId.current !== current.id) {
        notifiedLegacyId.current = current.id;
        showToast('Sharing updates paused. Open Discord settings to resume or stop sharing your existing link.');
      }
    } else if (current.runId && current.runId !== runId) {
      if ((current.enabled || current.stopPending) && !queueProgressRevocation(storageKey, current)) return;
      writeProgressShare(storageKey, null);
    } else if (current.stopPending) {
      queueProgressRevocation(storageKey, current);
    }
  }, [record, storageKey, runId, saveOwnershipStatus]);

  // The origin-wide queue also services profiles that were switched away or deleted.
  useEffect(() => {
    let cancelled = false;
    let busy = false;
    let again = false;
    let timer: number | undefined;
    let delay = 5_000;
    const drain = async () => {
      if (cancelled) return;
      if (busy) { again = true; return; }
      busy = true;
      window.clearTimeout(timer);
      let retry = false;
      try {
        for (const job of pendingPrivateShares()) {
          if (cancelled) return;
          const { finishPrivateShare } = await import('../utils/progressShare');
          if (!await finishPrivateShare(job.storageKey, job.record, relaySync.base())) retry = true;
        }
        for (const job of pendingProgressRevocations()) {
          if (cancelled) return;
          const current = readProgressShare(job.storageKey);
          if (job.storageKey === storageKey && current?.id === job.record.id && saveOwnershipStatus !== 'owner') continue;
          const { deleteProgress } = await import('../utils/progressShare');
          const isCurrent = () => !cancelled && revocationQueued(job.record.id);
          if (!isCurrent()) continue;
          const result = await deleteProgress(relaySync.base(), job.record, fetch, isCurrent);
          if (!isCurrent()) continue;
          if (result.status === 'retry') { retry = true; continue; }
          const attached = readProgressShare(job.storageKey);
          if (attached?.id === job.record.id && attached.token === job.record.token) {
            if (!writeProgressShare(job.storageKey, { runId: attached.runId, id: attached.id, token: attached.token,
              enabled: false, reservedUntil: result.status === 'confirmed' ? result.reservedUntil : null })) {
              retry = true;
              continue;
            }
          }
          finishProgressRevocation(job.record.id);
          if (revocationQueued(job.record.id)) retry = true;
        }
      } catch { retry = true; }
      finally { busy = false; }
      if (cancelled) return;
      if (again) { again = false; void drain(); }
      else if (retry) {
        timer = window.setTimeout(drain, delay);
        delay = Math.min(delay * 2, PROGRESS_MIN_GAP_MS);
      } else delay = 5_000;
    };
    const onPrivacyRequest = (event: Event) => {
      const key = (event as CustomEvent<ProgressShareEventDetail>).detail?.storageKey;
      if (key && readProgressShare(key)?.privatePending) void drain();
    };
    const storageChanged = (event: StorageEvent) => {
      const key = event.key;
      if (!key || key.startsWith(REVOCATION_PREFIX) || (key.endsWith('__progressShare') && readProgressShare(key.slice(0, -'__progressShare'.length))?.privatePending)) void drain();
    };
    void drain();
    window.addEventListener('online', drain);
    window.addEventListener(REVOCATION_EVENT, drain);
    window.addEventListener(PROGRESS_SHARE_EVENT, onPrivacyRequest);
    window.addEventListener('storage', storageChanged);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.removeEventListener('online', drain);
      window.removeEventListener(REVOCATION_EVENT, drain);
      window.removeEventListener(PROGRESS_SHARE_EVENT, onPrivacyRequest);
      window.removeEventListener('storage', storageChanged);
    };
  }, [storageKey, saveOwnershipStatus]);

  useEffect(() => {
    if (!record?.enabled || !runId || record.runId !== runId) {
      publishedId.current = null; // the relay copy went with Stop sharing
      return;
    }
    // A tab that does not own the save holds older progress.
    if (saveOwnershipStatus !== 'owner') return;
    let cancelled = false;
    let timer: number | undefined;

    const send = async () => {
      const [{ buildProgressSnapshot }, { publishProgress, replaceRefusedShare, lastAcceptedSummary }] = await Promise.all([
        import('../utils/progressSnapshot'),
        import('../utils/progressShare'),
      ]);
      if (cancelled) return;
      // Publish what is stored now, not what this tab last saw.
      const current = readProgressShare(storageKey);
      if (!current || !mayPublishProgress(storageKey, record, activeRun.current)) return;
      const body = JSON.stringify(buildProgressSnapshot({
        unlocks, history, gameModeId, customMode, linkedAccount, publicLog: current.publicLog === true,
      }));
      // Skip only a summary the relay already took from this page (the settings publish too).
      if (publishedId.current === current.id && lastAcceptedSummary(current.id) === body) return;
      lastAt.current = Date.now();
      const result = await publishProgress(relaySync.base(), current, JSON.parse(body), fetch,
        () => !cancelled && mayPublishProgress(storageKey, current, activeRun.current));
      if (cancelled) return;
      if (result.ok) publishedId.current = current.id;
      else if ('retryAfterMs' in result) timer = window.setTimeout(send, result.retryAfterMs);
      else if ('error' in result && result.error === 'network') timer = window.setTimeout(send, PROGRESS_MIN_GAP_MS);
      else if ('error' in result && result.error === 'forbidden') {
        // Another token holds this run's id: move to a new one, once (replaceRefusedShare).
        const next = replaceRefusedShare(storageKey, current);
        if (next && next.id !== current.id) setRecord(next);
      }
    };

    // The first publish after turning sharing on (or loading) goes out quickly,
    // so a link code can be requested; later ones wait for changes to settle.
    const settle = publishedId.current === record.id ? PROGRESS_SETTLE_MS : 2_000;
    const wait = Math.max(settle, lastAt.current + PROGRESS_MIN_GAP_MS - Date.now());
    timer = window.setTimeout(send, wait);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [record, runId, storageKey, saveOwnershipStatus, unlocks, history, gameModeId, customMode, linkedAccount]);

  return null;
};
