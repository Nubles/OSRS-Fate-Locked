import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BACKUP_CODE_LENGTH,
  BACKUP_RETRY_MS,
  BACKUP_THROTTLE_FALLBACK_MS,
  BACKUP_THROTTLE_MIN_MS,
  backupRun,
  decryptBackup,
  deleteBackup,
  deriveBackupKeys,
  encryptBackup,
  fetchBackup,
  formatBackupCode,
  generateBackupCode,
  generateBackupWriter,
  normalizeBackupCode,
  readOnlineBackupRecord,
  uploadBackup,
  writeOnlineBackupRecord,
} from './onlineBackup';
import { profileOnlineBackupKey } from './profileStorage';
import { onlineBackupHoldsReminder } from './onlineBackupRecord';
import { MAX_SYNC_CODE_CHARS } from './syncCode';
import {
  BACKUP_ID_RE,
  MAX_BACKUP_BYTES,
  MAX_SYNC_CODE_CHARS as RELAY_MAX_SYNC_CODE_CHARS,
  validBackupBody,
} from '../workers/fate-relay/protocol.js';

const CODE = '0123456789ABCDEFGHJK';

describe('backup codes', () => {
  it('are 20 Crockford base32 symbols in groups of five', () => {
    const code = generateBackupCode();
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{5}(-[0-9A-HJKMNP-TV-Z]{5}){3}$/);
    expect(normalizeBackupCode(code)).toHaveLength(BACKUP_CODE_LENGTH);
  });

  it('take each symbol from five random bits', () => {
    const bytes = Uint8Array.from({ length: 20 }, (_, index) => index + 32 * 3);
    expect(generateBackupCode(target => { target.set(bytes); return target; })).toBe(formatBackupCode(CODE));
  });

  it('read back however the player types them', () => {
    expect(normalizeBackupCode('01234-56789-abcde-fghjk')).toBe(CODE);
    expect(normalizeBackupCode(' 0123456789ABCDEFGHJK ')).toBe(CODE);
    expect(normalizeBackupCode('O1234 56789 ABCDE FGHJK')).toBe(CODE);
    expect(normalizeBackupCode('0I234-56789-ABCDE-FGHJK')).toBe('01234' + CODE.slice(5));
    expect(normalizeBackupCode('0L234-56789-ABCDE-FGHJK')).toBe('01234' + CODE.slice(5));
  });

  it('refuse a code of the wrong length or with symbols it never uses', () => {
    expect(normalizeBackupCode('0123456789ABCDEFGHJ')).toBeNull();
    expect(normalizeBackupCode('0123456789ABCDEFGHJKM')).toBeNull();
    expect(normalizeBackupCode('0123456789ABCDEFGHJU')).toBeNull();
    expect(normalizeBackupCode('')).toBeNull();
  });
});

describe('backup keys', () => {
  it('come from the code alone, the same in every browser', async () => {
    // Pinned: changing the derivation would strand every backup already made.
    const keys = await deriveBackupKeys(CODE);
    expect(keys.id).toBe('Kevd9_qaEyU6SO1YrannCyFEOtbAKHjjLRK94iUPuDw');
    expect(keys.writeToken).toBe('yiMoFSwRF2i9RqrtPFb3I5OyC7nRTq8wtjJobGIa-7g');
    expect(keys.key.extractable).toBe(false);
  });

  it('differ for every code', async () => {
    const other = await deriveBackupKeys('0123456789ABCDEFGHJM');
    expect(other.id).not.toBe('Kevd9_qaEyU6SO1YrannCyFEOtbAKHjjLRK94iUPuDw');
    expect(other.writeToken).not.toBe(other.id);
  });
});

describe('backup encryption', () => {
  it('reads back with the same code, and differs every time it is made', async () => {
    const { key } = await deriveBackupKeys(CODE);
    const first = await encryptBackup('FLSYNC.g1.payload.checksum', key);
    const second = await encryptBackup('FLSYNC.g1.payload.checksum', key);
    expect(first).toMatch(/^FLBK1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$/);
    expect(first).not.toBe(second);
    expect(first).not.toContain('payload');
    expect(await decryptBackup(first, key)).toBe('FLSYNC.g1.payload.checksum');
  });

  it("can't be read with another code, after a change, or in another format", async () => {
    const { key } = await deriveBackupKeys(CODE);
    const { key: wrong } = await deriveBackupKeys('0123456789ABCDEFGHJM');
    const envelope = await encryptBackup('the run', key);
    expect(await decryptBackup(envelope, wrong)).toBeNull();
    const [tag, iv, ciphertext] = envelope.split('.');
    const flipped = ciphertext.slice(0, -2) + (ciphertext.at(-2) === 'A' ? 'B' : 'A') + ciphertext.at(-1);
    expect(await decryptBackup(`${tag}.${iv}.${flipped}`, key)).toBeNull();
    expect(await decryptBackup(`FLBK2.${iv}.${ciphertext}`, key)).toBeNull();
    expect(await decryptBackup(`${tag}.${iv}`, key)).toBeNull();
    expect(await decryptBackup('not a backup', key)).toBeNull();
  });
});

describe('what the relay accepts', () => {
  it('takes every backup this app makes, up to the longest sync code', async () => {
    expect(RELAY_MAX_SYNC_CODE_CHARS).toBe(MAX_SYNC_CODE_CHARS);
    const keys = await deriveBackupKeys(CODE);
    expect(keys.id).toMatch(BACKUP_ID_RE);
    for (const syncCode of ['FLSYNC.g1.payload.checksum', 'x'.repeat(MAX_SYNC_CODE_CHARS)]) {
      const bytes = new TextEncoder().encode(await encryptBackup(syncCode, keys.key));
      expect(validBackupBody(bytes)).toBe(true);
      expect(bytes.byteLength).toBeLessThanOrEqual(MAX_BACKUP_BYTES);
    }
  });

  it('gives each code an id of the shape the relay accepts', async () => {
    for (let index = 0; index < 20; index += 1) {
      const { id } = await deriveBackupKeys(normalizeBackupCode(generateBackupCode())!);
      expect(id).toMatch(BACKUP_ID_RE);
    }
  });
});

describe('the relay', () => {
  const base = 'https://relay.test';
  const reply = (status: number, body: BodyInit | null = null, headers: Record<string, string> = {}) =>
    vi.fn(async () => new Response(body, { status, headers }));

  const WRITER = 'Wr'.repeat(11);

  it('uploads the envelope under the id, with the write token and the browser that wrote it', async () => {
    const keys = await deriveBackupKeys(CODE);
    const fetchImpl = reply(200, JSON.stringify({ updatedAt: 1234 }));
    expect(await uploadBackup(base, keys, 'FLBK1.x.y', WRITER, fetchImpl)).toEqual({ ok: true, updatedAt: 1234 });
    expect(fetchImpl).toHaveBeenCalledWith(`${base}/b/${keys.id}`, expect.objectContaining({
      method: 'POST',
      body: 'FLBK1.x.y',
      headers: expect.objectContaining({ Authorization: `Bearer ${keys.writeToken}`, 'X-Backup-Writer': WRITER }),
    }));
  });

  it('says why an upload failed', async () => {
    const keys = await deriveBackupKeys(CODE);
    expect(await uploadBackup(base, keys, 'e', WRITER, reply(403))).toEqual({ ok: false, reason: 'forbidden' });
    expect(await uploadBackup(base, keys, 'e', WRITER, reply(413))).toEqual({ ok: false, reason: 'too-large' });
    expect(await uploadBackup(base, keys, 'e', WRITER, reply(429, null, { 'Retry-After': '30' })))
      .toEqual({ ok: false, reason: 'throttled', retryAfterMs: 30_000 });
    expect(await uploadBackup(base, keys, 'e', WRITER, reply(503))).toEqual({ ok: false, reason: 'unavailable' });
    expect(await uploadBackup(base, keys, 'e', WRITER, vi.fn(async () => { throw new TypeError('offline'); })))
      .toEqual({ ok: false, reason: 'network' });
  });

  it('waits a minute on a 429 whose Retry-After the browser cannot read, never 0', async () => {
    // The deployed relay does not expose Retry-After to the page (CORS), so headers.get() gives null.
    // Number(null) is 0, which used to send the whole save again at once, in a loop.
    const keys = await deriveBackupKeys(CODE);
    for (const header of [undefined, '', '0', '-5', 'soon', 'Infinity']) {
      const extra = header === undefined ? {} : { 'Retry-After': header };
      expect(await uploadBackup(base, keys, 'e', WRITER, reply(429, null, extra)))
        .toEqual({ ok: false, reason: 'throttled', retryAfterMs: BACKUP_THROTTLE_FALLBACK_MS });
    }
    expect(BACKUP_THROTTLE_FALLBACK_MS).toBe(60_000);
    // A very short ask still waits a few seconds.
    expect(await uploadBackup(base, keys, 'e', WRITER, reply(429, null, { 'Retry-After': '1' })))
      .toEqual({ ok: false, reason: 'throttled', retryAfterMs: BACKUP_THROTTLE_MIN_MS });
  });

  it('fetches the envelope and its upload time, or says there is none', async () => {
    const keys = await deriveBackupKeys(CODE);
    expect(await fetchBackup(base, keys, 'latest', reply(200, 'FLBK1.x.y', { 'X-Backup-Updated-At': '99' })))
      .toEqual({ ok: true, envelope: 'FLBK1.x.y', updatedAt: 99 });
    expect(await fetchBackup(base, keys, 'latest', reply(404, '{}'))).toEqual({ ok: false, reason: 'not-found' });
    expect(await fetchBackup(base, keys, 'latest', reply(503))).toEqual({ ok: false, reason: 'unavailable' });
  });

  it('fetches the previous copy from its own address', async () => {
    const keys = await deriveBackupKeys(CODE);
    const fetchImpl = reply(200, 'FLBK1.p.q', { 'X-Backup-Updated-At': '42' });
    expect(await fetchBackup(base, keys, 'previous', fetchImpl)).toEqual({ ok: true, envelope: 'FLBK1.p.q', updatedAt: 42 });
    expect(fetchImpl).toHaveBeenCalledWith(`${base}/b/${keys.id}/previous`, expect.objectContaining({ signal: expect.any(AbortSignal) }));
  });

  it('names each browser’s copy with 16 random bytes', () => {
    expect(generateBackupWriter(bytes => bytes.fill(255))).toBe('_'.repeat(21) + 'w');
    expect(generateBackupWriter()).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(generateBackupWriter()).not.toBe(generateBackupWriter());
  });

  it('deletes with the write token', async () => {
    const keys = await deriveBackupKeys(CODE);
    const fetchImpl = reply(200, '{"deleted":true,"retired":true}');
    expect(await deleteBackup(base, keys, fetchImpl)).toBe(true);
    expect(fetchImpl).toHaveBeenCalledWith(`${base}/b/${keys.id}`, expect.objectContaining({ method: 'DELETE' }));
    expect(await deleteBackup(base, keys, reply(403))).toBe(false);
    expect(await deleteBackup(base, keys, reply(200, '{"deleted":true}'))).toBe(false);
  });
});

describe("this browser's record", () => {
  // Isolated in-memory localStorage (same pattern as backups.test.ts).
  beforeEach(() => {
    const store = new Map<string, string>();
    (globalThis as any).localStorage = {
      getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
      setItem: (key: string, value: string) => { store.set(key, value); },
      removeItem: (key: string) => { store.delete(key); },
      clear: () => store.clear(),
    };
  });

  it('keeps the code canonical and drops anything it does not know', () => {
    const writer = 'Wr'.repeat(11);
    writeOnlineBackupRecord('P', { code: CODE, writer, enabledAt: 1, lastUploadAt: 2, lastChecksum: 'abc' });
    expect(readOnlineBackupRecord('P')).toEqual({ code: CODE, writer, enabledAt: 1, lastUploadAt: 2, lastChecksum: 'abc' });
    localStorage.setItem(profileOnlineBackupKey('P'), JSON.stringify({
      code: '01234-56789-abcde-fghjk', extra: true, lastUploadAt: 'x', writer: 'not/a/name',
    }));
    expect(readOnlineBackupRecord('P')).toEqual({ code: CODE });
    localStorage.setItem(profileOnlineBackupKey('P'), 'not json');
    expect(readOnlineBackupRecord('P')).toEqual({});
  });
});

describe('backing up a run', () => {
  const base = 'https://relay.test';
  const exportJson = JSON.stringify({ runId: 'run-1', keys: 3, history: [] });
  let uploads: { url: string; body: string; auth: string; writer: string }[];
  let status: number;
  let headers: Record<string, string>;
  const fetchImpl = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const sent = init?.headers as Record<string, string>;
    uploads.push({ url: String(url), body: String(init?.body), auth: String(sent?.Authorization), writer: String(sent?.['X-Backup-Writer']) });
    return new Response(status === 200 ? JSON.stringify({ updatedAt: 1000 + uploads.length }) : null, { status, headers });
  }) as unknown as typeof fetch;

  beforeEach(() => {
    const store = new Map<string, string>();
    (globalThis as any).localStorage = {
      getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
      setItem: (key: string, value: string) => { store.set(key, value); },
      removeItem: (key: string) => { store.delete(key); },
      clear: () => store.clear(),
    };
    uploads = [];
    status = 200;
    headers = {};
  });

  it('does nothing while online backup is off', async () => {
    expect(await backupRun('P', exportJson, base, { fetchImpl })).toEqual({ kind: 'off' });
    expect(uploads).toHaveLength(0);
  });

  it('checks the current profile again when another tab releases the backup lock', async () => {
    const previousNavigator = globalThis.navigator;
    const request = vi.fn(async (_lock: string, send: () => Promise<Response>) => {
      writeOnlineBackupRecord('P', { code: CODE, deletePending: true });
      return send();
    });
    vi.stubGlobal('navigator', { locks: { request } });
    try {
      writeOnlineBackupRecord('P', { code: CODE });
      expect(await backupRun('P', exportJson, base, { fetchImpl })).toEqual({ kind: 'off' });
      expect(request).toHaveBeenCalledWith('fate-backup:' + base + '/b/' + (await deriveBackupKeys(CODE)).id, expect.any(Function));
      expect(uploads).toHaveLength(0);
    } finally { vi.stubGlobal('navigator', previousNavigator); }
  });

  it('uploads the run encrypted with its code, then only when it changes', async () => {
    writeOnlineBackupRecord('P', { code: CODE, enabledAt: 1 });
    expect(await backupRun('P', exportJson, base, { fetchImpl })).toEqual({ kind: 'uploaded', updatedAt: 1001 });
    const keys = await deriveBackupKeys(CODE);
    expect(uploads[0].url).toBe(`${base}/b/${keys.id}`);
    expect(uploads[0].auth).toBe(`Bearer ${keys.writeToken}`);
    expect(uploads[0].body).not.toContain('run-1');
    expect(await decryptBackup(uploads[0].body, keys.key)).toMatch(/^FLSYNC\./);
    expect(readOnlineBackupRecord('P')).toMatchObject({ lastUploadAt: 1001, lastChecksum: expect.any(String) });

    expect(await backupRun('P', exportJson, base, { fetchImpl })).toEqual({ kind: 'unchanged' });
    expect(await backupRun('P', exportJson, base, { fetchImpl, force: true })).toEqual({ kind: 'uploaded', updatedAt: 1002 });
    expect(await backupRun('P', exportJson.replace('3', '4'), base, { fetchImpl })).toEqual({ kind: 'uploaded', updatedAt: 1003 });
  });

  it('names this browser’s copy once, and sends the same name with every upload', async () => {
    writeOnlineBackupRecord('P', { code: CODE });
    await backupRun('P', exportJson, base, { fetchImpl });
    const { writer } = readOnlineBackupRecord('P');
    expect(writer).toMatch(/^[A-Za-z0-9_-]{22}$/);
    await backupRun('P', exportJson, base, { fetchImpl, force: true });
    expect(uploads.map(upload => upload.writer)).toEqual([writer, writer]);
  });

  it('retries when the relay is out of reach, and says so until an upload works', async () => {
    writeOnlineBackupRecord('P', { code: CODE });
    status = 503;
    expect(await backupRun('P', exportJson, base, { fetchImpl })).toEqual({ kind: 'retry', afterMs: BACKUP_RETRY_MS });
    expect(readOnlineBackupRecord('P').lastError).toBe('unavailable');
    status = 200;
    expect((await backupRun('P', exportJson, base, { fetchImpl })).kind).toBe('uploaded');
    expect(readOnlineBackupRecord('P').lastError).toBeUndefined();
  });

  it('waits as long as the relay asks, without calling it an error', async () => {
    writeOnlineBackupRecord('P', { code: CODE });
    status = 429;
    headers = { 'Retry-After': '42' };
    expect(await backupRun('P', exportJson, base, { fetchImpl })).toEqual({ kind: 'retry', afterMs: 42_000 });
    expect(readOnlineBackupRecord('P').lastError).toBeUndefined();
    headers = {};
    expect(await backupRun('P', exportJson, base, { fetchImpl })).toEqual({ kind: 'retry', afterMs: 60_000 });
  });

  it('stops on a refusal, and keeps the reason', async () => {
    writeOnlineBackupRecord('P', { code: CODE });
    status = 403;
    expect(await backupRun('P', exportJson, base, { fetchImpl })).toEqual({ kind: 'failed', reason: 'forbidden' });
    expect(readOnlineBackupRecord('P').lastError).toBe('forbidden');
  });

  it('leaves backup off when the player turned it off during the upload', async () => {
    writeOnlineBackupRecord('P', { code: CODE });
    const slow = vi.fn(async () => {
      writeOnlineBackupRecord('P', { promptAnsweredAt: 5 });
      return new Response(JSON.stringify({ updatedAt: 7 }), { status: 200 });
    }) as unknown as typeof fetch;
    expect(await backupRun('P', exportJson, base, { fetchImpl: slow })).toEqual({ kind: 'off' });
    expect(readOnlineBackupRecord('P')).toEqual({ promptAnsweredAt: 5 });
  });

  it.each([{}, { writer: 'Wr'.repeat(11) }])('cancels the upload if backup is disabled while preparing it (%j)', async previous => {
    writeOnlineBackupRecord('P', { code: CODE, ...previous });
    const pending = backupRun('P', exportJson, base, { fetchImpl });
    writeOnlineBackupRecord('P', { promptAnsweredAt: 5 });
    expect(await pending).toEqual({ kind: 'off' });
    expect(uploads).toHaveLength(0);
    expect(readOnlineBackupRecord('P')).toEqual({ promptAnsweredAt: 5 });
  });

  it('drops a prepared backup if the profile changed or the tab lost its save lease', async () => {
    writeOnlineBackupRecord('P', { code: CODE });
    const session = new AbortController();
    const pending = backupRun('P', exportJson, base, { fetchImpl, signal: session.signal });
    session.abort();
    expect(await pending).toEqual({ kind: 'off' });
    expect(uploads).toHaveLength(0);
  });
  // SAVE-2: a Reset, a new run in the profile, or a damaged save must not
  // overwrite the only copy kept outside this browser without asking.
  describe('holding back a backup of another or a longer run', () => {
    const run = (runId: string, entries: number, keys = 3) =>
      JSON.stringify({ runId, keys, history: Array.from({ length: entries }, (_, index) => ({ id: `h${index}` })) });

    it('records the run and its History length with each upload', async () => {
      writeOnlineBackupRecord('P', { code: CODE });
      await backupRun('P', run('run-1', 40), base, { fetchImpl });
      expect(readOnlineBackupRecord('P')).toMatchObject({ lastRunId: 'run-1', lastHistoryLength: 40 });
      expect(readOnlineBackupRecord('P').held).toBeUndefined();
    });

    it('retries the approved export after a relay failure without approving a different run', async () => {
      writeOnlineBackupRecord('P', { code: CODE, lastRunId: 'old', held: 'other-run' });
      status = 503;
      const approved = run('new', 4);
      expect((await backupRun('P', approved, base, { fetchImpl, replace: true })).kind).toBe('retry');
      status = 200;
      expect((await backupRun('P', run('different', 4), base, { fetchImpl })).kind).toBe('held');
      expect((await backupRun('P', approved, base, { fetchImpl })).kind).toBe('uploaded');
      expect(readOnlineBackupRecord('P').replaceChecksum).toBeUndefined();
      expect(uploads).toHaveLength(2);
    });

    it('holds a different run, even when asked to back up now, until the player replaces', async () => {
      writeOnlineBackupRecord('P', { code: CODE });
      await backupRun('P', run('run-1', 40), base, { fetchImpl });

      expect(await backupRun('P', run('run-2', 0), base, { fetchImpl })).toEqual({ kind: 'held', reason: 'other-run' });
      expect(await backupRun('P', run('run-2', 0), base, { fetchImpl, force: true })).toEqual({ kind: 'held', reason: 'other-run' });
      expect(uploads).toHaveLength(1);
      expect(readOnlineBackupRecord('P')).toMatchObject({ held: 'other-run', lastRunId: 'run-1', lastHistoryLength: 40 });

      expect(await backupRun('P', run('run-2', 0), base, { fetchImpl, force: true, replace: true }))
        .toEqual({ kind: 'uploaded', updatedAt: 1002 });
      expect(readOnlineBackupRecord('P')).toMatchObject({ lastRunId: 'run-2', lastHistoryLength: 0 });
      expect(readOnlineBackupRecord('P').held).toBeUndefined();
    });

    it('holds a run whose History shrank, as after the save was rewritten', async () => {
      writeOnlineBackupRecord('P', { code: CODE });
      await backupRun('P', run('run-1', 40), base, { fetchImpl });

      expect(await backupRun('P', run('run-1', 0, 9), base, { fetchImpl })).toEqual({ kind: 'held', reason: 'shorter' });
      expect(uploads).toHaveLength(1);
      expect(readOnlineBackupRecord('P').held).toBe('shorter');
    });

    it('carries on, and clears the hold, once the backed-up run is back and growing', async () => {
      writeOnlineBackupRecord('P', { code: CODE });
      await backupRun('P', run('run-1', 40), base, { fetchImpl });
      await backupRun('P', run('run-2', 0), base, { fetchImpl });
      expect(readOnlineBackupRecord('P').held).toBe('other-run');

      expect(await backupRun('P', run('run-1', 41), base, { fetchImpl })).toEqual({ kind: 'uploaded', updatedAt: 1002 });
      expect(readOnlineBackupRecord('P')).toMatchObject({ lastRunId: 'run-1', lastHistoryLength: 41 });
      expect(readOnlineBackupRecord('P').held).toBeUndefined();
    });

    it('lets the .fate reminder show again while uploads are held', () => {
      const now = 10_000_000;
      expect(onlineBackupHoldsReminder({ code: CODE, lastUploadAt: now - 1 }, now)).toBe(true);
      expect(onlineBackupHoldsReminder({ code: CODE, lastUploadAt: now - 1, held: 'other-run' }, now)).toBe(false);
    });

    it('holds nothing back for a record from before runs were recorded', async () => {
      writeOnlineBackupRecord('P', { code: CODE, lastUploadAt: 5, lastChecksum: 'old' });
      expect((await backupRun('P', run('run-9', 1), base, { fetchImpl })).kind).toBe('uploaded');
      expect(readOnlineBackupRecord('P')).toMatchObject({ lastRunId: 'run-9', lastHistoryLength: 1 });
    });
  });
});
