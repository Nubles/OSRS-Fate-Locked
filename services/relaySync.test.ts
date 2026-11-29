import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error Node types are intentionally excluded from the browser app.
import { readFileSync } from 'node:fs';

const SESSION_KEY = 'fate_relay_session_v1';

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
};

describe('RelaySyncService', () => {
  const storage: Record<string, string> = {};
  let tokenByte = 7;
  let setItem: ReturnType<typeof vi.fn>;
  let removeItem: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.resetModules();
    // Replacing a pairing retires its old code in the background.
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })));
    for (const key of Object.keys(storage)) delete storage[key];
    tokenByte = 7;
    setItem = vi.fn((key: string, value: string) => {
      storage[key] = value;
    });
    removeItem = vi.fn((key: string) => {
      delete storage[key];
    });
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage[key] ?? null,
      setItem,
      removeItem,
    });
    vi.stubGlobal('crypto', {
      getRandomValues: (values: Uint8Array) => {
        values.fill(tokenByte++);
        return values;
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('atomically adopts and replaces strict RuneLite sessions', async () => {
    const { RelaySyncService } = await import('./relaySync');
    const service = new RelaySyncService();
    const listener = vi.fn();
    service.subscribe(listener);

    expect(service.adoptCode('invalid')).toBe(false);
    expect(service.enabled).toBe(false);
    expect(service.pushRequestRevision).toBe(0);
    expect(listener).not.toHaveBeenCalled();

    const firstCode = '0123456789abcdef0123456789abcdef';
    expect(service.adoptCode(firstCode)).toBe(true);
    expect(service.code).toBe(firstCode);
    expect(service.status).toBe('syncing');
    expect(service.lastError).toBeNull();
    expect(service.lastSyncAt).toBeNull();
    expect(service.pushRequestRevision).toBe(1);
    expect(JSON.parse(storage[SESSION_KEY])).toEqual({
      code: firstCode,
      token: '070707070707070707070707070707070707',
    });

    const secondCode = 'fedcba9876543210fedcba9876543210';
    expect(service.adoptCode(secondCode)).toBe(true);
    expect(service.pushRequestRevision).toBe(2);
    expect(JSON.parse(storage[SESSION_KEY])).toEqual({
      code: secondCode,
      token: '080808080808080808080808080808080808',
    });
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('retains the previous session when adoption cannot be persisted', async () => {
    const { RelaySyncService } = await import('./relaySync');
    const service = new RelaySyncService();
    const firstCode = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
    expect(service.adoptCode(firstCode)).toBe(true);
    const revision = service.pushRequestRevision;

    setItem.mockImplementationOnce(() => {
      throw new Error('storage blocked');
    });

    expect(service.adoptCode('bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'))
      .toBe(false);
    expect(service.code).toBe(firstCode);
    expect(service.pushRequestRevision).toBe(revision);
    expect(JSON.parse(storage[SESSION_KEY]).code).toBe(firstCode);
  });

  it('keeps the claimed write token when the same pairing link is confirmed again', async () => {
    const { RelaySyncService } = await import('./relaySync');
    const first = new RelaySyncService();
    const otherTab = new RelaySyncService();
    const code = 'a'.repeat(32);
    expect(first.adoptCode(code, 'main')).toBe(true);
    const original = JSON.parse(storage[SESSION_KEY]);
    // The link may open in a tab before the other tab's storage event arrives.
    expect(otherTab.adoptCode(code, 'alt')).toBe(true);
    expect(JSON.parse(storage[SESSION_KEY])).toEqual({ ...original, profileId: 'alt' });
    expect(otherTab.adoptCode(code, 'alt')).toBe(true);
    expect(JSON.parse(storage[SESSION_KEY]).token).toBe(original.token);
    expect(otherTab.pushRequestRevision).toBe(2);
  });

  it('uses a revision signal for retry and reports current build failures', async () => {
    const { RelaySyncService } = await import('./relaySync');
    const service = new RelaySyncService();
    const listener = vi.fn();
    service.subscribe(listener);

    expect(service.requestPush()).toBe(false);
    expect(listener).not.toHaveBeenCalled();

    expect(service.adoptCode('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'))
      .toBe(true);
    service.reportPushFailure(new Error('bundle failed'));
    expect(service.status).toBe('error');
    expect(service.lastError).toBe('bundle failed');
    const revision = service.pushRequestRevision;
    listener.mockClear();

    expect(service.requestPush()).toBe(true);
    expect(service.status).toBe('syncing');
    expect(service.lastError).toBeNull();
    expect(service.pushRequestRevision).toBe(revision + 1);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('ignores a completed POST after replacement or disable', async () => {
    const { RelaySyncService } = await import('./relaySync');
    const service = new RelaySyncService();
    localStorage.setItem('fate_relay_base', 'https://relay.test');
    const first = deferred<{ ok: boolean }>();
    const second = deferred<{ ok: boolean }>();
    const fetchMock = vi.fn()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    vi.stubGlobal('fetch', fetchMock);

    const codeA = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
    const codeB = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
    service.adoptCode(codeA);
    const pushA = service.push('bundle-a');
    await Promise.resolve();
    const firstBody = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(fetchMock.mock.calls[0][0]).toBe(
      `https://relay.test/r/${codeA}`,
    );
    expect(firstBody.token).toBe(
      '070707070707070707070707070707070707',
    );

    service.adoptCode(codeB);
    first.resolve({ ok: true });
    await expect(pushA).resolves.toBe(false);
    expect(service.code).toBe(codeB);
    expect(service.status).toBe('syncing');
    expect(service.lastSyncAt).toBeNull();

    const pushB = service.push('bundle-b');
    await Promise.resolve();
    service.disable();
    second.reject(new Error('offline'));
    await expect(pushB).resolves.toBe(false);
    expect(service.status).toBe('off');
    expect(service.lastError).toBeNull();
  });

  it('times out a stalled POST as a failed publish and lets the queue continue', async () => {
    vi.useFakeTimers();
    try {
      const { RelaySyncService } = await import('./relaySync');
      const service = new RelaySyncService();
      localStorage.setItem('fate_relay_base', 'https://relay.test');
      const fetchMock = vi.fn()
        .mockReturnValueOnce(new Promise(() => {}))
        .mockResolvedValueOnce({ ok: true });
      vi.stubGlobal('fetch', fetchMock);
      service.adoptCode('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
      const seen: string[] = [];
      service.subscribe(() => seen.push(`${service.status}:${service.lastError ?? ''}`));

      const stalled = service.push('bundle-a');
      const queued = service.push('bundle-b');
      await vi.advanceTimersByTimeAsync(14_999);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(service.status).toBe('syncing');

      await vi.advanceTimersByTimeAsync(1);
      expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
      await expect(stalled).resolves.toBe(false);
      await expect(queued).resolves.toBe(true);
      expect(seen).toContain('error:relay timed out');
      expect(JSON.parse(fetchMock.mock.calls[1][1].body).payload).toBe('bundle-b');
      expect(service.status).toBe('synced');
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps legacy enable and disable compatibility', async () => {
    const { RelaySyncService } = await import('./relaySync');
    const service = new RelaySyncService();

    const code = service.enable();
    // RuneLite's form, the only one the relay accepts.
    expect(code).toMatch(/^[0-9a-f]{32}$/);
    expect(service.enabled).toBe(true);
    expect(storage[SESSION_KEY]).toBeTruthy();

    service.disable();
    expect(service.enabled).toBe(false);
    expect(service.status).toBe('off');
    expect(removeItem).toHaveBeenCalledWith(SESSION_KEY);
  });

  it("ignores a stored pairing whose code RuneLite can't have made", async () => {
    storage[SESSION_KEY] = JSON.stringify({ code: 'ABCD2345', token: 'old-token' });
    const { RelaySyncService } = await import('./relaySync');
    expect(new RelaySyncService().enabled).toBe(false);

    storage[SESSION_KEY] = JSON.stringify({ code: 'a'.repeat(32), token: 'token' });
    expect(new RelaySyncService().code).toBe('a'.repeat(32));
  });

  it('counts failed publishes in a row, says whether retrying can help, and starts over on success', async () => {
    const { RelaySyncService } = await import('./relaySync');
    const service = new RelaySyncService();
    service.adoptCode('a'.repeat(32));
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce({ ok: false, status: 403 })
      .mockResolvedValueOnce({ ok: true, status: 200 });
    vi.stubGlobal('fetch', fetchMock);

    expect(await service.push('FLGZ:one')).toBe(false);
    expect([service.failures, service.retryable, service.lastError]).toEqual([1, true, 'relay 503']);
    expect(await service.push('FLGZ:two')).toBe(false);
    expect([service.failures, service.retryable]).toEqual([2, true]);
    expect(await service.push('FLGZ:three')).toBe(false);
    expect([service.failures, service.retryable, service.lastError]).toEqual([3, false, 'relay 403']);
    service.setRetryAt(123);
    expect(await service.push('FLGZ:four')).toBe(true);
    expect([service.failures, service.retryable, service.retryAt, service.status]).toEqual([0, true, null, 'synced']);
  });

  it('backs off 15 s, 1 min, then every 5 min, and retries only what can pass', async () => {
    const { relayRetryDelayMs, isRetryableRelayError, RelayHttpError } = await import('./relaySync');
    expect([1, 2, 3, 4, 10].map(relayRetryDelayMs)).toEqual([15_000, 60_000, 300_000, 300_000, 300_000]);
    expect(relayRetryDelayMs(0)).toBe(15_000);
    for (const status of [500, 502, 503, 429, 408]) expect(isRetryableRelayError(new RelayHttpError(status))).toBe(true);
    for (const status of [400, 403, 404, 413]) expect(isRetryableRelayError(new RelayHttpError(status))).toBe(false);
    expect(isRetryableRelayError(new TypeError('Failed to fetch'))).toBe(true);
    expect(isRetryableRelayError(new Error('relay timed out'))).toBe(true);
  });

  describe('Disconnect', () => {
    const CODE = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
    const TOKEN = '070707070707070707070707070707070707';
    const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0));

    it('marks the code gone with its token once the publish on its way settles', async () => {
      const { RelaySyncService } = await import('./relaySync');
      const service = new RelaySyncService();
      localStorage.setItem('fate_relay_base', 'https://relay.test');
      const publish = deferred<{ ok: boolean }>();
      const fetchMock = vi.fn()
        .mockReturnValueOnce(publish.promise)
        .mockResolvedValueOnce({ ok: true });
      vi.stubGlobal('fetch', fetchMock);
      service.adoptCode(CODE);
      const pushed = service.push('bundle');
      await Promise.resolve();
      expect(fetchMock).toHaveBeenCalledTimes(1);

      const disconnected = service.disconnect();
      // The pairing is gone here and for every tab at once...
      expect(service.enabled).toBe(false);
      expect(service.status).toBe('off');
      expect(storage[SESSION_KEY]).toBeUndefined();
      // ...but the relay is told only after the publish lands, which would
      // otherwise put the profile back.
      await nextTask();
      expect(fetchMock).toHaveBeenCalledTimes(1);

      publish.resolve({ ok: true });
      await expect(pushed).resolves.toBe(false);
      await expect(disconnected).resolves.toBeUndefined();
      expect(fetchMock).toHaveBeenCalledTimes(2);
      const [url, init] = fetchMock.mock.calls[1];
      expect(url).toBe(`https://relay.test/r/${CODE}`);
      expect(init.method).toBe('POST');
      expect(JSON.parse(init.body)).toEqual({ token: TOKEN, gone: true });
      expect(service.status).toBe('off');
    });

    it('sends nothing without a pairing or its write token', async () => {
      const { RelaySyncService } = await import('./relaySync');
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);

      await expect(new RelaySyncService().disconnect()).resolves.toBeUndefined();

      storage[SESSION_KEY] = JSON.stringify({ code: CODE, token: '' });
      const tokenless = new RelaySyncService();
      expect(tokenless.enabled).toBe(true);
      await expect(tokenless.disconnect()).resolves.toBeUndefined();
      expect(tokenless.enabled).toBe(false);
      expect(storage[SESSION_KEY]).toBeUndefined();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each([
      ['cannot be reached', () => Promise.reject(new TypeError('Failed to fetch'))],
      ['refuses the request', () => Promise.resolve({ ok: false, status: 400 })],
    ])('still disconnects when the relay %s', async (_case, reply) => {
      const { RelaySyncService } = await import('./relaySync');
      const service = new RelaySyncService();
      localStorage.setItem('fate_relay_base', 'https://relay.test');
      const fetchMock = vi.fn().mockImplementation(reply);
      vi.stubGlobal('fetch', fetchMock);
      service.adoptCode(CODE);
      const listener = vi.fn();
      service.subscribe(listener);

      await expect(service.disconnect()).resolves.toBeUndefined();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ token: TOKEN, gone: true });
      expect(service.enabled).toBe(false);
      expect(service.code).toBeNull();
      expect(service.status).toBe('off');
      expect(service.lastError).toBeNull();
      expect(storage[SESSION_KEY]).toBeUndefined();
      expect(listener).toHaveBeenCalledTimes(1);
    });
  });

  describe('Confirming a pairing link', () => {
    const A = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
    const B = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
    const TOKEN_A = '070707070707070707070707070707070707';
    const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0));
    // A relay that keeps the first token each code was written with.
    const fakeRelay = (down: (body: any) => boolean = () => false) => {
      const owners = new Map<string, string>();
      const log: string[] = [];
      const fetchMock = vi.fn(async (url: string, init: any) => {
        const code = url.split('/r/')[1];
        const body = JSON.parse(init.body);
        log.push(`${body.gone ? 'gone' : 'publish'} ${code} ${JSON.parse(storage[SESSION_KEY] ?? '{}').code}`);
        if (down(body)) throw new TypeError('Failed to fetch');
        const owner = owners.get(code);
        if (owner !== undefined && owner !== body.token) return { ok: false, status: 403 };
        owners.set(code, body.token);
        return { ok: true, status: 200 };
      });
      vi.stubGlobal('fetch', fetchMock);
      localStorage.setItem('fate_relay_base', 'https://relay.test');
      return { fetchMock, log, owners };
    };

    it('marks the replaced code gone once, with its token, after the new pairing is stored', async () => {
      const { RelaySyncService } = await import('./relaySync');
      const service = new RelaySyncService();
      const relay = fakeRelay();
      service.adoptCode(A);
      const publishA = deferred<{ ok: boolean; status: number }>();
      relay.fetchMock.mockImplementationOnce(() => publishA.promise);
      const pushedA = service.push('bundle-a');
      await Promise.resolve();

      expect(service.adoptCode(B)).toBe(true);
      expect(JSON.parse(storage[SESSION_KEY]).code).toBe(B);
      // Not before the publish on its way to A lands.
      await nextTask();
      expect(relay.fetchMock).toHaveBeenCalledTimes(1);
      publishA.resolve({ ok: true, status: 200 });
      await expect(pushedA).resolves.toBe(false);
      await expect(service.push('bundle-b')).resolves.toBe(true);
      await nextTask();

      const gone = relay.fetchMock.mock.calls.filter(([, init]) => JSON.parse(init.body).gone);
      expect(gone).toHaveLength(1);
      expect(gone[0][0]).toBe(`https://relay.test/r/${A}`);
      expect(JSON.parse(gone[0][1].body)).toEqual({ token: TOKEN_A, gone: true });
      expect(relay.log).toContain(`gone ${A} ${B}`);
      expect(relay.log).not.toContain(`gone ${B} ${B}`);
      expect(service.code).toBe(B);
      expect(service.status).toBe('synced');
    });

    it('keeps the token when the code is the one it holds, so publishes still reach RuneLite', async () => {
      const { RelaySyncService } = await import('./relaySync');
      const service = new RelaySyncService();
      const relay = fakeRelay();
      service.adoptCode(A);
      await expect(service.push('first')).resolves.toBe(true);
      const stored = storage[SESSION_KEY];
      const revision = service.pushRequestRevision;

      expect(service.adoptCode(A)).toBe(true);
      expect(storage[SESSION_KEY]).toBe(stored);
      expect(JSON.parse(stored).token).toBe(TOKEN_A);
      expect(service.pushRequestRevision).toBe(revision + 1);
      await expect(service.push('second')).resolves.toBe(true);
      await nextTask();
      expect(relay.log.filter((line) => line.startsWith('gone'))).toEqual([]);
      expect(service.status).toBe('synced');

      // A different code still gets a token of its own.
      service.adoptCode(B);
      expect(JSON.parse(storage[SESSION_KEY]).token).not.toBe(TOKEN_A);
      await expect(service.push('third')).resolves.toBe(true);
    });

    it('marks nothing gone for an old pairing without a write token', async () => {
      storage[SESSION_KEY] = JSON.stringify({ code: A, token: '' });
      const { RelaySyncService } = await import('./relaySync');
      const service = new RelaySyncService();
      const relay = fakeRelay();
      service.adoptCode(B);
      await expect(service.push('bundle-b')).resolves.toBe(true);
      await nextTask();
      expect(relay.log).toEqual([`publish ${B} ${B}`]);
    });

    it('still publishes the new pairing when the relay cannot take the mark', async () => {
      const { RelaySyncService } = await import('./relaySync');
      const service = new RelaySyncService();
      const relay = fakeRelay((body) => body.gone === true);
      service.adoptCode(A);
      await expect(service.push('bundle-a')).resolves.toBe(true);

      expect(service.adoptCode(B)).toBe(true);
      await expect(service.push('bundle-b')).resolves.toBe(true);
      await nextTask();
      expect(relay.log).toEqual([`publish ${A} ${A}`, `gone ${A} ${B}`, `publish ${B} ${B}`]);
      expect(service.code).toBe(B);
      expect(service.status).toBe('synced');
      expect(service.failures).toBe(0);
      expect(service.lastError).toBeNull();
    });

    it('marks nothing gone from a tab that picks the new pairing up from another', async () => {
      const tabs = new EventTarget();
      vi.stubGlobal('window', tabs);
      const { RelaySyncService } = await import('./relaySync');
      const first = new RelaySyncService();
      const second = new RelaySyncService();
      const relay = fakeRelay();
      first.adoptCode(A);
      tabs.dispatchEvent(Object.assign(new Event('storage'), { key: SESSION_KEY }));
      expect(second.code).toBe(A);

      first.adoptCode(B);
      tabs.dispatchEvent(Object.assign(new Event('storage'), { key: SESSION_KEY }));
      expect(second.code).toBe(B);
      await nextTask();
      expect(relay.log).toEqual([`gone ${A} ${B}`]);
    });
  });

  describe('shared by tabs that each show their own profile', () => {
    const CODE = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
    let tabs: EventTarget;
    let fetchMock: ReturnType<typeof vi.fn>;
    // Every service below shares one window. A browser fires `storage` only
    // in the other tabs, but each tab re-reads the stored session, so the
    // writing tab ignores its own change.
    const storageEvent = () => tabs.dispatchEvent(
      Object.assign(new Event('storage'), { key: SESSION_KEY }),
    );
    const openTab = async (profileId: string) => {
      const { RelaySyncService } = await import('./relaySync');
      const tab = new RelaySyncService();
      tab.setActiveProfile(profileId);
      return tab;
    };
    const sent = () => fetchMock.mock.calls.map(
      ([url, init]) => [url, JSON.parse(init.body).payload],
    );

    beforeEach(() => {
      tabs = new EventTarget();
      vi.stubGlobal('window', tabs);
      localStorage.setItem('fate_relay_base', 'https://relay.test');
      fetchMock = vi.fn().mockResolvedValue({ ok: true });
      vi.stubGlobal('fetch', fetchMock);
    });

    it('reports the profile its pairing is for in a tab showing another profile', async () => {
      const main = await openTab('main');
      const alt = await openTab('alt');
      expect(alt.pairedProfileId).toBeUndefined();
      main.adoptCode(CODE, 'main');
      storageEvent();
      expect(alt.enabled).toBe(false);
      expect(alt.code).toBeNull();
      expect(alt.pairedProfileId).toBe('main');
      expect(main.pairedProfileId).toBe('main');
    });

    it('publishes only from a tab showing the paired profile', async () => {
      const main = await openTab('main');
      expect(main.adoptCode(CODE, 'main')).toBe(true);
      // A second tab, opened on another profile after the pairing.
      const alt = await openTab('alt');

      await expect(alt.push('alt-profile')).resolves.toBe(false);
      await expect(main.push('main-profile')).resolves.toBe(true);
      expect(sent()).toEqual([[`https://relay.test/r/${CODE}`, 'main-profile']]);
      expect(alt.enabled).toBe(false);
      expect(alt.code).toBeNull();
      expect(alt.requestPush()).toBe(false);
      expect(JSON.parse(storage[SESSION_KEY]).profileId).toBe('main');
    });

    it('picks up pairing and Disconnect from another tab', async () => {
      const first = await openTab('main');
      const second = await openTab('main');
      const listener = vi.fn();
      second.subscribe(listener);

      first.adoptCode(CODE, 'main');
      storageEvent();
      expect(second.code).toBe(CODE);
      expect(second.status).toBe('syncing');
      expect(listener).toHaveBeenCalledTimes(1);

      await expect(second.push('second-tab')).resolves.toBe(true);
      first.disable();
      storageEvent();
      expect(second.enabled).toBe(false);
      expect(second.status).toBe('off');
      await expect(second.push('after-disconnect')).resolves.toBe(false);
      expect(sent()).toEqual([[`https://relay.test/r/${CODE}`, 'second-tab']]);
    });

    it('binds a pairing saved without a profile to the first tab that publishes', async () => {
      storage[SESSION_KEY] = JSON.stringify({ code: CODE, token: 'legacy-token' });
      const main = await openTab('main');
      const alt = await openTab('alt');
      expect(main.enabled).toBe(true);
      expect(alt.enabled).toBe(true);

      await expect(main.push('main-profile')).resolves.toBe(true);
      expect(JSON.parse(storage[SESSION_KEY])).toEqual({
        code: CODE, token: 'legacy-token', profileId: 'main',
      });
      // Alt publishes before its storage event arrives: it finds the binding
      // instead of overwriting it.
      await expect(alt.push('alt-profile')).resolves.toBe(false);
      expect(alt.enabled).toBe(false);
      expect(JSON.parse(storage[SESSION_KEY]).profileId).toBe('main');
      expect(sent()).toEqual([[`https://relay.test/r/${CODE}`, 'main-profile']]);
    });
  });
});

describe('current RuneLite connection source boundary', () => {
  it('contains no plugin heartbeat read or connected claim', () => {
    const service = readFileSync('services/relaySync.ts', 'utf8');
    const onboarding = readFileSync(
      'components/RuneLiteOnboarding.tsx', 'utf8',
    );
    expect(service).not.toContain('/state');
    expect(service).not.toContain('fetchPluginState');
    expect(onboarding).not.toContain('Plugin connected');
  });
});

describe('pairing dialog wiring in App', () => {
  it('passes the profile the pairing is for to the dialog', () => {
    const app = readFileSync('App.tsx', 'utf8');
    const dialog = app.slice(app.indexOf('<RunelitePairingDialog'), app.indexOf('onConfirm=', app.indexOf('<RunelitePairingDialog')));
    expect(dialog).toContain('pairedProfileId={relaySync.pairedProfileId}');
  });
});
