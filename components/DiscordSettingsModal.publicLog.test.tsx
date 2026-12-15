// @vitest-environment jsdom

// The public Adventurer's Log switch, end to end: the real settings, the real
// ProgressShareDriver, the real publishProgress and the real relay worker on an
// in-memory KV. The relay stores at most one summary a minute (429 otherwise).
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../workers/fate-relay/worker.js';
import { ProgressShareDriver } from './ProgressShareDriver';
import { DiscordSettingsModal } from './DiscordSettingsModal';
import { deleteProfileStorage, profileProgressShareKey } from '../utils/profileStorage';
import { readProgressShare } from '../utils/progressShareRecord';
import '../utils/progressShare';
import '../utils/progressSnapshot';

const game = vi.hoisted(() => ({
  runId: 'run-A', unlocks: {}, history: [], gameModeId: 'vanilla', customMode: undefined, linkedAccount: 'Some Name',
  saveOwnershipStatus: 'owner' as 'owner' | 'blocked' | 'checking',
}));
const toasts = vi.hoisted(() => [] as string[]);
vi.mock('../context/GameContext', () => ({ useGame: () => game }));
const profile = vi.hoisted(() => ({ storageKeyForActiveProfile: 'FATE_PROFILE_source' }));
vi.mock('../context/ProfileContext', () => ({ useProfiles: () => profile }));
vi.mock('../hooks/useEscapeKey', () => ({ useEscapeKey: () => undefined }));
vi.mock('../hooks/useFocusTrap', () => ({ useFocusTrap: () => undefined }));
vi.mock('../services/relaySync', () => ({ relaySync: { base: () => 'https://relay.test' } }));
vi.mock('../utils/toast', () => ({ showToast: (message: string) => { toasts.push(message); } }));
vi.mock('../utils/progressSnapshot', () => ({
  buildProgressSnapshot: ({ publicLog }: { publicLog: boolean }) => ({
    v: 1, mode: 'Vanilla', modeId: 'vanilla', account: 'Some Name',
    areas: { unit: 'areas', unlocked: 2, total: 30 }, chunks: { unlocked: 0, total: 0 },
    quests: { done: 1, total: 200 }, diaryTasks: { done: 0, total: 10 }, ca: { points: 0, tier: null },
    recent: [{ text: 'Unlocked Misthalin', at: 1_700_000_000_000 }],
    ...(publicLog ? { public: true } : {}),
  }),
}));

class MemoryKv {
  records = new Map<string, string>();
  metadata = new Map<string, unknown>();
  async get(key: string, options?: { type?: string }) {
    const value = this.records.get(key);
    if (value === undefined) return null;
    return options?.type === 'json' ? JSON.parse(value) : value;
  }
  async getWithMetadata(key: string) {
    const value = this.records.get(key);
    return value === undefined ? { value: null, metadata: null } : { value, metadata: this.metadata.get(key) ?? null };
  }
  async put(key: string, value: string, options?: { metadata?: unknown }) {
    this.records.set(key, value);
    if (options?.metadata !== undefined) this.metadata.set(key, options.metadata);
  }
  async delete(key: string) { this.records.delete(key); this.metadata.delete(key); }
}

const ID = 'AAAAAAAAAAAAAAAAAAAAAA';
const TOKEN = 'T'.repeat(43);
const START = Date.parse('2026-11-23T12:00:00Z');
const realSetTimeout = globalThis.setTimeout;
/** Let real async work (dynamic imports, the worker's crypto) finish without moving the fake clock. */
const settle = async () => { for (let i = 0; i < 5; i++) await act(async () => { await new Promise(r => realSetTimeout(r, 10)); }); };
const advance = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); await settle(); };
const click = async (name: string) => {
  await act(async () => { fireEvent.click(screen.getByRole('button', { name })); });
  for (let i = 0; i < 10; i++) await advance(100);
};

describe('the public Adventurer\'s Log switch', () => {
  let kv: MemoryKv;
  let posts: string[];
  const publicRead = async (id = ID) => {
    const response = await worker.fetch(new Request(`https://relay.test/p/${id}`), { RELAY: kv }, { waitUntil: () => {} });
    return { status: response.status, body: await response.text() };
  };

  beforeEach(() => {
    vi.useFakeTimers({ now: START });
    localStorage.clear();
    toasts.length = 0;
    posts = [];
    profile.storageKeyForActiveProfile = 'FATE_PROFILE_source';
    game.runId = 'run-A';
    game.saveOwnershipStatus = 'owner';
    kv = new MemoryKv();
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const pub = request.method === 'POST' ? JSON.parse(await request.clone().text()).public === true : null;
      const response: Response = await worker.fetch(request, { RELAY: kv }, { waitUntil: () => {} });
      if (request.method === 'POST' && new URL(request.url).pathname === `/p/${ID}`) {
        posts.push(`${Math.round((Date.now() - START) / 1000)}s public=${pub} -> ${response.status}`);
      }
      return response;
    });
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

  const open = async (record: object) => {
    localStorage.setItem(profileProgressShareKey(profile.storageKeyForActiveProfile), JSON.stringify(record));
    const view = render(<><ProgressShareDriver /><DiscordSettingsModal onClose={() => undefined} /></>);
    for (let i = 0; i < 10; i++) await advance(300); // the driver's first publish, 2 s after load
    return view;
  };

  it('requires fresh consent and mints a different link after importing another run', async () => {
    const view = await open({ runId: 'run-A', id: ID, token: TOKEN, enabled: true, publicLog: true });
    expect((await publicRead()).status).toBe(200);
    game.runId = 'run-B';
    view.rerender(<><ProgressShareDriver /><DiscordSettingsModal onClose={() => undefined} /></>);
    await advance(10 * 60_000);
    expect(readProgressShare(profile.storageKeyForActiveProfile)).toBeNull();
    expect((await publicRead()).status).toBe(404);
    expect(posts).toEqual(['2s public=true -> 200']);
    await click('Public: off');
    const next = readProgressShare(profile.storageKeyForActiveProfile)!;
    expect(next.runId).toBe('run-B');
    expect(next.id).not.toBe(ID);
    expect((await publicRead(next.id)).status).toBe(200);
    expect((await publicRead()).status).toBe(404);
  }, 30_000);

  it('deletes an offline public link after profile deletion and reopening a different profile', async () => {
    await open({ runId: 'run-A', id: ID, token: TOKEN, enabled: true, publicLog: true });
    expect((await publicRead()).status).toBe(200);
    const realFetch = fetch;
    vi.stubGlobal('fetch', async () => { throw new TypeError('offline'); });
    await click('Stop sharing');
    cleanup();
    expect(deleteProfileStorage(localStorage, 'source').failed).toEqual([]);
    expect(readProgressShare(profile.storageKeyForActiveProfile)).toBeNull();
    expect((await publicRead()).status).toBe(200);
    profile.storageKeyForActiveProfile = 'FATE_PROFILE_another';
    game.runId = 'another-run';
    vi.stubGlobal('fetch', realFetch);
    render(<ProgressShareDriver />);
    await advance(300);
    expect((await publicRead()).status).toBe(404);
    expect(readProgressShare(profile.storageKeyForActiveProfile)).toBeNull();
  }, 30_000);

  it('keeps an older link without publishing or deleting until the player resumes', async () => {
    const requests = vi.fn(fetch);
    vi.stubGlobal('fetch', requests);
    await open({ id: ID, token: TOKEN, enabled: true, publicLog: true });
    expect(requests).not.toHaveBeenCalled();
    expect(readProgressShare(profile.storageKeyForActiveProfile)).toEqual({ id: ID, token: TOKEN, enabled: true, publicLog: true });
    expect(screen.getByRole('status').textContent).toContain('may still be public');
    await click('Resume public updates');
    expect(readProgressShare(profile.storageKeyForActiveProfile)).toMatchObject({ runId: 'run-A', id: ID, token: TOKEN, publicLog: true });
    expect((await publicRead()).status).toBe(200);
  }, 30_000);

  it('can keep the existing Discord link and hide the old public page when resuming', async () => {
    await open({ id: ID, token: TOKEN, enabled: true, publicLog: true });
    await click('Resume with Discord only');
    expect(readProgressShare(profile.storageKeyForActiveProfile)).toEqual({ runId: 'run-A', id: ID, token: TOKEN, enabled: true });
    expect(posts).toHaveLength(1);
    expect(posts[0]).toContain('public=false -> 200');
    expect((await publicRead()).status).toBe(404);
  }, 30_000);

  it('can stop an older link without ever publishing the current run', async () => {
    await open({ id: ID, token: TOKEN, enabled: true, publicLog: true });
    await click('Stop sharing');
    expect(posts).toEqual([]);
    expect(readProgressShare(profile.storageKeyForActiveProfile)).toEqual({ id: ID, token: TOKEN, enabled: false, reservedUntil: null });
  }, 30_000);

  it('retries Stop sharing after reloading offline and confirms the reservation after reconnecting', async () => {
    const realFetch = fetch;
    let offline = true;
    let deletes = 0;
    vi.stubGlobal('fetch', async (url: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'DELETE') {
        deletes++;
        if (offline) throw new TypeError('offline');
      }
      return realFetch(url, init);
    });
    await open({ runId: 'run-A', id: ID, token: TOKEN, enabled: true, publicLog: true });
    expect((await publicRead()).status).toBe(200);
    await click('Stop sharing');
    expect(deletes).toBe(1);
    expect(readProgressShare(profile.storageKeyForActiveProfile)).toEqual({ runId: 'run-A', id: ID, token: TOKEN, enabled: false, stopPending: true });
    expect(screen.getByRole('status').textContent).toContain('Waiting for the relay');
    expect(screen.getByRole('button', { name: 'Public: off' }).hasAttribute('disabled')).toBe(true);
    expect((await publicRead()).status).toBe(200);

    cleanup();
    await open(readProgressShare(profile.storageKeyForActiveProfile)!);
    expect(deletes).toBe(2);
    offline = false;
    act(() => window.dispatchEvent(new Event('online')));
    await settle();
    const stopped = readProgressShare(profile.storageKeyForActiveProfile);
    expect(stopped).toEqual({ runId: 'run-A', id: ID, token: TOKEN, enabled: false, reservedUntil: expect.any(Number) });
    expect(stopped!.reservedUntil! - Date.now()).toBe(180 * 86400_000);
    expect(screen.getByRole('status').textContent).toContain('The relay removed your summary');
    expect((await publicRead()).status).toBe(404);
    await advance(5 * 60_000);
    expect(deletes).toBe(3);
  }, 30_000);

  it('ends private on the relay after on and off within a minute, and only says private once it is', async () => {
    await open({ runId: 'run-A', id: ID, token: TOKEN, enabled: true });
    expect(posts).toEqual(['2s public=false -> 200']);
    await advance(5 * 60_000);

    await click('Public: off');
    await advance(20_000); // the player changes their mind 20 s later
    await click('Public: on');
    expect(toasts).toEqual([
      'Your Adventurer\'s Log is public',
      'Your Adventurer\'s Log goes private when the relay confirms the change',
    ]);
    expect(posts.at(-1)).toMatch(/public=false -> 429$/);

    await advance(4 * 60_000);
    expect(posts.at(-1)).toMatch(/public=false -> 200$/);
    expect((await publicRead()).status).toBe(404);
    expect(screen.getByRole('button', { name: /^Public:/ }).textContent).toBe('Public: off');
  }, 30_000);

  it('retries a rate-limited privacy change from another profile while retaining the Discord summary and link', async () => {
    await open({ runId: 'run-A', id: ID, token: TOKEN, enabled: true, publicLog: true });
    const before = JSON.parse((await publicRead()).body).snapshot;
    const relay = fetch;
    let reads = 0;
    vi.stubGlobal('fetch', async (url: RequestInfo | URL, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'GET') { reads++; return new Response(null, { status: 404 }); }
      return relay(url, init);
    });
    const linked = '123456789012345678';
    await kv.put('l:' + linked, ID);
    await kv.put('ld:' + ID, linked);
    await click('Public: on');
    expect(posts.at(-1)).toMatch(/public=false -> 429$/);
    expect(readProgressShare(profile.storageKeyForActiveProfile)?.privatePending).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('public link may still work');
    cleanup();
    profile.storageKeyForActiveProfile = 'FATE_PROFILE_other';
    game.runId = 'run-B';
    render(<ProgressShareDriver />);
    await advance(2 * 60_000);
    expect((await publicRead()).status).toBe(404);
    const { public: _public, map: _map, ...expected } = before;
    expect(JSON.parse((await kv.get('p:' + ID))!)).toEqual(expected);
    expect(await kv.get('ld:' + ID)).toBe(linked);
    expect(await kv.get('l:' + linked)).toBe(ID);
    expect(reads).toBe(0);
    expect(readProgressShare('FATE_PROFILE_source')).toEqual({ runId: 'run-A', id: ID, token: TOKEN, enabled: true });
  }, 30_000);

  it('retains a later public choice when an offline privacy request is retried', async () => {
    await open({ runId: 'run-A', id: ID, token: TOKEN, enabled: true, publicLog: true });
    const online = fetch;
    vi.stubGlobal('fetch', async () => { throw new TypeError('offline'); });
    await click('Public: on');
    expect(readProgressShare(profile.storageKeyForActiveProfile)?.privatePending).toBeTruthy();
    await click('Make public again');
    expect(readProgressShare(profile.storageKeyForActiveProfile)?.publicLog).toBe(true);
    vi.stubGlobal('fetch', online);
    act(() => window.dispatchEvent(new Event('online')));
    await advance(5 * 60_000);
    expect((await publicRead()).status).toBe(200);
    expect(posts.filter(post => post.includes('public=false'))).toEqual([]);
  }, 30_000);

  it('ends public on the relay after off and on within a minute', async () => {
    await open({ runId: 'run-A', id: ID, token: TOKEN, enabled: true, publicLog: true });
    expect(posts).toEqual(['2s public=true -> 200']);
    await advance(5 * 60_000);

    await click('Public: on');
    await advance(20_000);
    await click('Public: off');
    expect(toasts).toEqual([
      'Your Adventurer\'s Log is private again',
      'Your Adventurer\'s Log goes public within a few minutes',
    ]);

    await advance(4 * 60_000);
    const read = await publicRead();
    expect(read.status).toBe(200);
    expect(JSON.parse(read.body).snapshot.public).toBe(true);
  }, 30_000);

  it('does not publish from a tab that does not own the save: the record waits for the owner tab', async () => {
    game.saveOwnershipStatus = 'blocked';
    await open({ runId: 'run-A', id: ID, token: TOKEN, enabled: true });
    await click('Public: off');
    await advance(10 * 60_000);

    expect(posts).toEqual([]);
    expect(readProgressShare(profile.storageKeyForActiveProfile)).toEqual({ runId: 'run-A', id: ID, token: TOKEN, enabled: true, publicLog: true });
    expect(toasts).toEqual(['Saved. It goes to the relay from the tab that is saving your progress.']);

    // Asking for a link code here does not publish this tab's progress either.
    await click('Get a link code');
    expect(posts).toEqual([]);
  }, 30_000);
});
