/**
 * Relay requests for shared progress (docs/shared-progress.md). The record
 * itself, with its id and write token, is in utils/progressShareRecord.ts.
 */
import {
  newProgressShareRecord, readProgressShare, writeProgressShare, revocationQueued, type ProgressShareRecord,
} from './progressShareRecord';
import { showToast } from './toast';
import { orderedRelayWrite } from './orderedRelayWrite';
import { validProgressSnapshot } from '../workers/fate-relay/progress.js';

export {
  PROGRESS_SHARE_EVENT,
  newProgressShareRecord,
  readProgressShare,
  writeProgressShare,
  type ProgressShareEventDetail,
  type ProgressShareRecord,
} from './progressShareRecord';

export type PublishResult =
  | { ok: true }
  /** The relay had a publish within the last minute: try again after `retryAfterMs`. */
  | { ok: false; retryAfterMs: number }
  | { ok: false; error: 'forbidden' | 'rejected' | 'network' };

const auth = (record: ProgressShareRecord) => ({ Authorization: `Bearer ${record.token}` });

/** Serialize privacy changes with pending publishes, including a writer handoff between tabs. */
const writeProgress = (url: string, init: RequestInit, fetchFn: typeof fetch, isCurrent: () => boolean) => {
  const send = async () => {
    if (!isCurrent()) return new Response(null, { status: 409 });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      return await fetchFn(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  };
  return orderedRelayWrite(url, init, async () => globalThis.navigator?.locks
    ? navigator.locks.request(`fate-progress:${url}`, send)
    : send());
};

/**
 * The summary the relay last accepted from this page for each run id, as sent,
 * whichever part of the page sent it (ProgressShareDriver or the Discord
 * settings), so the driver skips only what the relay really has.
 */
const acceptedSummaries = new Map<string, string>();
export const lastAcceptedSummary = (id: string): string | undefined => acceptedSummaries.get(id);

export async function publishProgress(
  base: string,
  record: ProgressShareRecord,
  snapshot: unknown,
  fetchFn: typeof fetch = fetch,
  isCurrent: () => boolean = () => true,
): Promise<PublishResult> {
  try {
    const body = JSON.stringify(snapshot);
    const response = await writeProgress(`${base}/p/${record.id}`, {
      method: 'POST',
      headers: { ...auth(record), 'Content-Type': 'application/json' },
      body,
    }, fetchFn, isCurrent);
    if (response.ok) {
      acceptedSummaries.set(record.id, body);
      return { ok: true };
    }
    if (response.status === 429) return { ok: false, retryAfterMs: 60_000 };
    if (response.status === 403) return { ok: false, error: 'forbidden' };
    return { ok: false, error: response.status >= 500 ? 'network' : 'rejected' };
  } catch {
    return { ok: false, error: 'network' };
  }
}

const hiding = new Map<string, Promise<boolean>>();

export const privateProgressSummary = (snapshot: unknown) => {
  const normalized = validProgressSnapshot(snapshot);
  if (!normalized) return null;
  const { public: _public, map: _map, ...privateSummary } = normalized;
  return privateSummary;
};

/** Retry the original run's private summary until an authenticated write succeeds, including after switching profiles. */
export const finishPrivateShare = (storageKey: string, record: ProgressShareRecord, base: string, fetchFn: typeof fetch = fetch): Promise<boolean> => {
  const body = record.privatePending;
  const isCurrent = () => {
    const current = readProgressShare(storageKey);
    return !!body && current?.privatePending === body && current.id === record.id && current.token === record.token && !revocationQueued(record.id);
  };
  if (!body || !isCurrent()) return Promise.resolve(true);
  const key = record.id + ':' + body;
  const pending = hiding.get(key);
  if (pending) return pending;
  const attempt = (async () => {
    let snapshot;
    try { snapshot = privateProgressSummary(JSON.parse(body)); }
    catch { return false; }
    if (!snapshot) return false;
    const result = await publishProgress(base, record, snapshot, fetchFn, isCurrent);
    if (!isCurrent()) return true;
    if (!result.ok) return false;
    const { privatePending: _pending, ...confirmed } = readProgressShare(storageKey)!;
    return writeProgressShare(storageKey, confirmed);
  })();
  hiding.set(key, attempt);
  void attempt.finally(() => { hiding.delete(key); });
  return attempt;
};

export type LinkCodeResult =
  | { ok: true; code: string; expiresAt: number }
  /** Nothing is published yet, or the relay could not be reached. */
  | { ok: false; error: 'not-published' | 'forbidden' | 'network' };

export async function requestLinkCode(
  base: string,
  record: ProgressShareRecord,
  fetchFn: typeof fetch = fetch,
): Promise<LinkCodeResult> {
  try {
    const response = await fetchFn(`${base}/p/${record.id}/link-code`, { method: 'POST', headers: auth(record) });
    if (response.status === 404) return { ok: false, error: 'not-published' };
    if (response.status === 403) return { ok: false, error: 'forbidden' };
    if (!response.ok) return { ok: false, error: 'network' };
    const body = await response.json() as { code?: unknown; expiresAt?: unknown };
    if (typeof body.code !== 'string' || typeof body.expiresAt !== 'number') return { ok: false, error: 'network' };
    return { ok: true, code: body.code, expiresAt: body.expiresAt };
  } catch {
    return { ok: false, error: 'network' };
  }
}

type StopResult = { status: 'confirmed'; reservedUntil: number | null } | { status: 'retry' | 'refused' };

/** An old worker can answer 200 without confirming a reservation. Keep that request pending. */
export async function deleteProgress(
  base: string,
  record: ProgressShareRecord,
  fetchFn: typeof fetch = fetch,
  isCurrent: () => boolean = () => true,
): Promise<StopResult> {
  try {
    let result: StopResult = { status: 'retry' };
    // Read the acknowledgement under the same timeout as the request: headers
    // can arrive even when the connection stalls before the body is complete.
    const readReply: typeof fetch = async (url, init) => {
      const response = await fetchFn(url, init);
      if (response.status === 403) result = { status: 'refused' };
      if (response.ok) {
        const body = await response.json();
        if (body?.deleted === true && (body.reservedUntil === null || Number.isFinite(body.reservedUntil))) {
          result = { status: 'confirmed', reservedUntil: body.reservedUntil };
        }
      }
      return response;
    };
    await writeProgress(`${base}/p/${record.id}`, { method: 'DELETE', headers: auth(record) }, readReply, isCurrent);
    return result;
  } catch {
    // Offline, timed out, or an unreadable acknowledgement. The driver retries.
  } finally {
    acceptedSummaries.delete(record.id);
  }
  return { status: 'retry' };
}

/** Ids this page made to replace a refused one. */
const replacementIds = new Set<string>();

/**
 * The relay refused this browser's own id (403): another write token holds
 * it, so this browser can never publish there again. Move the run to a new id
 * and token, keeping its settings, and tell the player, since the old Log link
 * and Discord link point at the old id. Returns the record to use from now on:
 * the new one, or the one a caller in this page already moved to; null when
 * there is nothing to move, or when the refused id is itself one this page
 * made, so a relay that refuses everything can't make it mint ids over and over.
 */
export function replaceRefusedShare(storageKey: string, refused: ProgressShareRecord): ProgressShareRecord | null {
  const current = readProgressShare(storageKey);
  if (!current?.enabled || !current.runId || current.runId !== refused.runId) return null;
  if (current.id !== refused.id) return current;
  if (replacementIds.has(refused.id)) return null;
  const next: ProgressShareRecord = {
    ...newProgressShareRecord(current.runId), enabled: current.enabled, ...(current.publicLog ? { publicLog: true } : {}),
  };
  if (!writeProgressShare(storageKey, next)) return null;
  replacementIds.add(next.id);
  showToast('Your Adventurer\'s Log link changed and Discord needs linking again.');
  return next;
}

/** "ABCD-EFGH": a link code as the player reads it. */
export const formatLinkCode = (code: string): string =>
  code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
