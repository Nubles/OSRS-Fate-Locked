import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  deleteProgress, finishPrivateShare, formatLinkCode, lastAcceptedSummary, newProgressShareRecord, publishProgress,
  readProgressShare, replaceRefusedShare, requestLinkCode, writeProgressShare,
} from './progressShare';
import { PROGRESS_ID_RE } from '../workers/fate-relay/protocol.js';

const showToast = vi.hoisted(() => vi.fn());
vi.mock('./toast', () => ({ showToast }));

const BASE = 'https://relay.test';
const record = newProgressShareRecord('run-A', bytes => bytes.fill(7));

const reply = (status: number, body: unknown = {}) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

// Isolated in-memory localStorage (same pattern as discordWebhook.test.ts).
beforeEach(() => {
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => store.clear(),
  };
});

describe('progress share record', () => {
  it('makes an id and token of the shape the relay accepts', () => {
    expect(record.id).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(record.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(record.enabled).toBe(true);
    // The relay refuses any run id but the exact form a random one takes.
    for (let index = 0; index < 50; index += 1) expect(newProgressShareRecord('run-A').id).toMatch(PROGRESS_ID_RE);
    for (const fill of [0, 7, 255]) expect(newProgressShareRecord('run-A', bytes => bytes.fill(fill)).id).toMatch(PROGRESS_ID_RE);
  });

  it('keeps the record per profile, outside the save, and forgets it', () => {
    writeProgressShare('FATE_PROFILE_a', record);
    expect(readProgressShare('FATE_PROFILE_a')).toEqual(record);
    expect(readProgressShare('FATE_PROFILE_b')).toBeNull();
    expect(localStorage.getItem('FATE_PROFILE_a')).toBeNull();
    writeProgressShare('FATE_PROFILE_a', null);
    expect(readProgressShare('FATE_PROFILE_a')).toBeNull();
  });

  it('keeps the public Adventurer\'s Log choice only when it is on', () => {
    writeProgressShare('FATE_PROFILE_a', { ...record, publicLog: true });
    expect(readProgressShare('FATE_PROFILE_a')).toEqual({ ...record, publicLog: true });
    localStorage.setItem('FATE_PROFILE_a__progressShare', JSON.stringify({ ...record, publicLog: 'yes' }));
    expect(readProgressShare('FATE_PROFILE_a')).toEqual(record);
  });

  it('ignores a malformed record', () => {
    localStorage.setItem('FATE_PROFILE_a__progressShare', JSON.stringify({ id: 'short', token: record.token, enabled: true }));
    expect(readProgressShare('FATE_PROFILE_a')).toBeNull();
  });
});

describe('progress share requests', () => {
  it('publishes with the write token and reads the relay\'s answers', async () => {
    const ok = reply(200, { updatedAt: 1 });
    expect(await publishProgress(BASE, record, { v: 1 }, ok)).toEqual({ ok: true });
    expect(ok).toHaveBeenCalledWith(`${BASE}/p/${record.id}`, expect.objectContaining({
      method: 'POST',
      headers: expect.objectContaining({ Authorization: `Bearer ${record.token}` }),
    }));
    expect(await publishProgress(BASE, record, {}, reply(429))).toEqual({ ok: false, retryAfterMs: 60_000 });
    expect(await publishProgress(BASE, record, {}, reply(403))).toEqual({ ok: false, error: 'forbidden' });
    expect(await publishProgress(BASE, record, {}, vi.fn(async () => { throw new TypeError('offline'); })))
      .toEqual({ ok: false, error: 'network' });
  });

  it('gets a link code, or says why not', async () => {
    expect(await requestLinkCode(BASE, record, reply(200, { code: 'ABCD2345', expiresAt: 9 })))
      .toEqual({ ok: true, code: 'ABCD2345', expiresAt: 9 });
    expect(await requestLinkCode(BASE, record, reply(404))).toEqual({ ok: false, error: 'not-published' });
    expect(formatLinkCode('ABCD2345')).toBe('ABCD-2345');
  });

  it('deletes with the write token', async () => {
    const ok = reply(200, { deleted: true, reservedUntil: 1000 });
    expect(await deleteProgress(BASE, record, ok)).toEqual({ status: 'confirmed', reservedUntil: 1000 });
    expect(ok).toHaveBeenCalledWith(`${BASE}/p/${record.id}`, expect.objectContaining({ method: 'DELETE' }));
    expect(await deleteProgress(BASE, record, reply(200, { deleted: true }))).toEqual({ status: 'retry' });
    expect(await deleteProgress(BASE, record, reply(503))).toEqual({ status: 'retry' });
    expect(await deleteProgress(BASE, record, reply(403))).toEqual({ status: 'refused' });
  });

  it('remembers the summary the relay last took, so the driver skips only what the relay has', async () => {
    const other = newProgressShareRecord('run-A', bytes => bytes.fill(9));
    await publishProgress(BASE, other, { areas: 1, public: true }, reply(200));
    expect(lastAcceptedSummary(other.id)).toBe('{"areas":1,"public":true}');
    // Refused or unreachable: the relay still has the earlier summary.
    await publishProgress(BASE, other, { areas: 1 }, reply(429));
    await publishProgress(BASE, other, { areas: 1 }, vi.fn(async () => { throw new TypeError('offline'); }));
    expect(lastAcceptedSummary(other.id)).toBe('{"areas":1,"public":true}');
    // Stop sharing drops the relay's copy, whether or not the delete got through.
    await deleteProgress(BASE, other, reply(500));
    expect(lastAcceptedSummary(other.id)).toBeUndefined();
  });

  it('never sends an unreadable privacy request or clears it as confirmed', async () => {
    const key = 'FATE_PROFILE_invalid';
    const send = reply(200);
    for (const privatePending of ['{', '{"unexpected":true}']) {
      const pending = { ...record, privatePending };
      writeProgressShare(key, pending);
      expect(await finishPrivateShare(key, pending, BASE, send)).toBe(false);
      expect(readProgressShare(key)?.privatePending).toBe(privatePending);
    }
    expect(send).not.toHaveBeenCalled();
  });

  it('serializes public-to-private after an in-flight publish and coalesces concurrent retries', async () => {
    const key = 'FATE_PROFILE_race';
    const publicRecord = { ...record, publicLog: true };
    const privateSnapshot = { v: 1, mode: 'Chunked', modeId: 'chunked', areas: { unit: 'chunks', unlocked: 4, total: 100 },
      chunks: { unlocked: 4, total: 100 }, quests: { done: 2, total: 10 }, diaryTasks: { done: 1, total: 10 },
      ca: { points: 0, tier: null }, recent: [] };
    // Even a stored request with stale public fields must send only the private summary.
    const privateRecord = { ...record, privatePending: JSON.stringify({ ...privateSnapshot, public: true, map: 'A'.repeat(272) }) };
    const publicSnapshot = { ...privateSnapshot, public: true, map: 'tiles' };
    const calls: string[] = [];
    let release!: () => void;
    const inFlight = new Promise<void>(resolve => { release = resolve; });
    const fetcher: typeof fetch = async (_url, init) => {
      if (init?.method === 'GET') {
        calls.push('read');
        return Response.json({ snapshot: publicSnapshot });
      }
      const body = JSON.parse(String(init?.body));
      calls.push(body.public ? 'publish' : 'hide');
      if (body.public) await inFlight;
      else expect(body).toEqual(privateSnapshot);
      return Response.json({ updatedAt: Date.now() });
    };
    writeProgressShare(key, publicRecord);
    const publish = publishProgress(BASE, publicRecord, publicSnapshot, fetcher);
    writeProgressShare(key, privateRecord);
    const hide = finishPrivateShare(key, privateRecord, BASE, fetcher);
    expect(finishPrivateShare(key, privateRecord, BASE, fetcher)).toBe(hide);
    expect(calls).toEqual(['publish']);
    release();
    expect(await publish).toEqual({ ok: true });
    expect(await hide).toBe(true);
    expect(calls).toEqual(['publish', 'hide']);
    expect(readProgressShare(key)).toEqual(record);
  });

  it('finishes a pending publish before sending a later request to stop sharing', async () => {
    let finish!: (response: Response) => void;
    const publishing = vi.fn(() => new Promise<Response>(resolve => { finish = resolve; }));
    const deleting = reply(200, { deleted: true, reservedUntil: null });
    const publish = publishProgress(BASE, record, { v: 1 }, publishing);
    const stop = deleteProgress(BASE, record, deleting);
    expect(deleting).not.toHaveBeenCalled();
    finish(new Response(null, { status: 200 }));
    await expect(publish).resolves.toEqual({ ok: true });
    await expect(stop).resolves.toEqual({ status: 'confirmed', reservedUntil: null });
    expect(deleting).toHaveBeenCalledOnce();
    expect(lastAcceptedSummary(record.id)).toBeUndefined();
  });

  it('drops a queued publish whose sharing consent changed before its turn', async () => {
    let finish!: (response: Response) => void;
    let enabled = true;
    const first = publishProgress(BASE, record, { v: 1 }, () => new Promise(resolve => { finish = resolve; }));
    const posting = reply(200);
    const queued = publishProgress(BASE, record, { v: 2 }, posting, () => enabled);
    enabled = false;
    finish(new Response('{}'));
    await first;
    expect(await queued).toEqual({ ok: false, error: 'rejected' });
    expect(posting).not.toHaveBeenCalled();
  });

  it.each(['headers', 'body'])('releases stalled stop response %s for retry', async stage => {
    vi.useFakeTimers();
    try {
      const stalled: typeof fetch = async (_url, init) => {
        const wait = () => new Promise<never>((_resolve, reject) => {
          init!.signal!.addEventListener('abort', () => reject(new Error('timeout')));
        });
        if (stage === 'headers') return wait();
        const response = new Response();
        response.json = wait;
        return response;
      };
      const stop = deleteProgress(BASE, record, stalled);
      await vi.advanceTimersByTimeAsync(15_000);
      expect(await stop).toEqual({ status: 'retry' });
      expect(await deleteProgress(BASE, record, reply(200, { deleted: true, reservedUntil: 1000 })))
        .toEqual({ status: 'confirmed', reservedUntil: 1000 });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('moving a run whose id another token holds', () => {
  beforeEach(() => showToast.mockReset());

  it('gives it a new id and token, keeps its settings, and says the links changed', () => {
    const refused = { ...newProgressShareRecord('run-A', bytes => bytes.fill(1)), publicLog: true };
    writeProgressShare('FATE_PROFILE_a', refused);
    const moved = replaceRefusedShare('FATE_PROFILE_a', refused)!;
    expect(moved.id).toMatch(PROGRESS_ID_RE);
    expect(moved.id).not.toBe(refused.id);
    expect(moved.token).not.toBe(refused.token);
    expect(moved).toMatchObject({ enabled: true, publicLog: true });
    expect(readProgressShare('FATE_PROFILE_a')).toEqual(moved);
    expect(showToast.mock.calls).toEqual([['Your Adventurer\'s Log link changed and Discord needs linking again.']]);

    // Asked again for the old id (the other caller in the page): the same new record, nothing new made.
    expect(replaceRefusedShare('FATE_PROFILE_a', refused)).toEqual(moved);
    // The new id refused as well: no further id, so a relay that refuses everything can't make it loop.
    expect(replaceRefusedShare('FATE_PROFILE_a', moved)).toBeNull();
    expect(readProgressShare('FATE_PROFILE_a')).toEqual(moved);
    expect(showToast).toHaveBeenCalledTimes(1);
  });

  it('does nothing for a run with no record', () => {
    expect(replaceRefusedShare('FATE_PROFILE_b', record)).toBeNull();
    expect(readProgressShare('FATE_PROFILE_b')).toBeNull();
    expect(showToast).not.toHaveBeenCalled();
  });
});
