// @vitest-environment jsdom

import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pendingBackupDeletions, readOnlineBackupRecord, readBackupRequest, writeOnlineBackupRecord, requestOnlineBackupNow, requestOnlineBackupReplace } from '../utils/onlineBackupRecord';
import { deleteProfileStorage, profileBackupRequestKey, profileOnlineBackupKey } from '../utils/profileStorage';
import {
  OnlineBackupDriver,
  ONLINE_BACKUP_HIDDEN_MIN_MS,
  ONLINE_BACKUP_INTERVAL_MS,
  ONLINE_BACKUP_SETTLE_MS,
  nextRetryDelay,
  nextUploadDelay,
} from './OnlineBackupDriver';

const game = vi.hoisted(() => ({
  current: {
    history: [] as unknown[],
    unlocks: {},
    keys: 3,
    specialKeys: 0,
    chaosKeys: 0,
    fatePoints: 0,
    runRevision: 1,
    stateReplacements: 0,
    saveOwnershipStatus: 'owner' as 'owner' | 'checking' | 'blocked',
    getExportData: () => '{"runId":"run-1"}',
  },
}));
const backupRun = vi.hoisted(() => vi.fn(async () => ({ kind: 'uploaded', updatedAt: Date.now() })));

vi.mock('../context/GameContext', () => ({ useGame: () => game.current }));
vi.mock('../context/ProfileContext', () => ({ useProfiles: () => ({ storageKeyForActiveProfile: 'P' }) }));
vi.mock('../services/relaySync', () => ({ relaySync: { base: () => 'https://relay.test' } }));
const removeCloudBackup = vi.hoisted(() => vi.fn(async (_base: string, _keys: unknown) => true));
vi.mock('../utils/onlineBackup', () => ({ backupRun, BACKUP_RETRY_MS: 60_000,
  deleteBackup: removeCloudBackup, deriveBackupKeys: async (code: string) => ({ id: code }),
}));

const change = (rerender: (ui: React.ReactElement) => void) => {
  game.current = { ...game.current, runRevision: game.current.runRevision + 1 };
  rerender(<OnlineBackupDriver />);
};

describe('OnlineBackupDriver', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 9, 2, 12));
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      get length() { return store.size; },
      key: (index: number) => [...store.keys()][index] ?? null,
      getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
      setItem: (key: string, value: string) => { store.set(key, value); },
      removeItem: (key: string) => { store.delete(key); },
      clear: () => store.clear(),
    });
    game.current = { ...game.current, runRevision: 1, saveOwnershipStatus: 'owner' };
    backupRun.mockClear();
    removeCloudBackup.mockReset().mockResolvedValue(true);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('retrieves offline removal requests after switching profiles and after deleting a profile', async () => {
    const removed = 'FATE_PROFILE_removed';
    const inactive = 'FATE_PROFILE_inactive';
    const ordinary = 'FATE_PROFILE_ordinary';
    const firstCode = '0123456789ABCDEFGHJK';
    const secondCode = 'ABCDEFGHJKMNPQRSTVWX';
    writeOnlineBackupRecord(removed, { code: firstCode, deletePending: true });
    writeOnlineBackupRecord(inactive, { code: secondCode, deletePending: true });
    writeOnlineBackupRecord(ordinary, { code: '123456789ABCDEFGHJKM' });
    expect(deleteProfileStorage(localStorage, 'removed').failed).toEqual([]);
    expect(deleteProfileStorage(localStorage, 'ordinary').failed).toEqual([]);
    expect(localStorage.getItem(profileOnlineBackupKey(removed))).toBeNull();
    expect(pendingBackupDeletions()).toHaveLength(2);
    removeCloudBackup.mockResolvedValue(false);
    const first = render(<OnlineBackupDriver />);
    await act(async () => {});
    expect(removeCloudBackup).toHaveBeenCalledTimes(2);
    expect(pendingBackupDeletions()).toHaveLength(2);
    first.unmount();
    render(<OnlineBackupDriver />);
    await act(async () => {});
    removeCloudBackup.mockResolvedValue(true);
    await act(async () => { window.dispatchEvent(new Event('online')); });
    expect(pendingBackupDeletions()).toEqual([]);
    expect(readOnlineBackupRecord(inactive)).toMatchObject({ promptAnsweredAt: expect.any(Number) });
    expect(localStorage.getItem(profileOnlineBackupKey(removed))).toBeNull();
    expect(removeCloudBackup.mock.calls.map(([, keys]) => (keys as { id: string }).id).sort())
      .toEqual([firstCode, secondCode, firstCode, secondCode, firstCode, secondCode].sort());
  });

  it('retains the profile credential if storage refuses to transfer a pending removal', () => {
    const key = profileOnlineBackupKey('FATE_PROFILE_removed');
    // Legacy records requested a deletion only inside their profile.
    localStorage.setItem(key, JSON.stringify({ code: '0123456789ABCDEFGHJK', deletePending: true }));
    const unavailable = { getItem: (k: string) => localStorage.getItem(k), removeItem: (k: string) => localStorage.removeItem(k),
      setItem: () => { throw new Error('Storage full'); } };
    expect(deleteProfileStorage(unavailable, 'removed', [key]).failed).toEqual([key]);
    expect(readOnlineBackupRecord('FATE_PROFILE_removed').deletePending).toBe(true);
  });

  it('waits for changes to settle, then backs up at most every 30 minutes', async () => {
    writeOnlineBackupRecord('P', { code: '0123456789ABCDEFGHJK' });
    const { rerender } = render(<OnlineBackupDriver />);
    await act(async () => { await vi.advanceTimersByTimeAsync(ONLINE_BACKUP_SETTLE_MS - 1); });
    expect(backupRun).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(backupRun).toHaveBeenCalledTimes(1);
    expect(backupRun).toHaveBeenLastCalledWith('P', '{"runId":"run-1"}', 'https://relay.test', expect.objectContaining({ force: false }));

    writeOnlineBackupRecord('P', { code: '0123456789ABCDEFGHJK', lastUploadAt: Date.now() });
    change(rerender);
    await act(async () => { await vi.advanceTimersByTimeAsync(ONLINE_BACKUP_INTERVAL_MS - 1); });
    expect(backupRun).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(backupRun).toHaveBeenCalledTimes(2);
  });

  it('never uploads while online backup is off', async () => {
    const { rerender } = render(<OnlineBackupDriver />);
    change(rerender);
    await act(async () => { await vi.advanceTimersByTimeAsync(ONLINE_BACKUP_INTERVAL_MS * 2); });
    expect(backupRun).not.toHaveBeenCalled();
  });

  it('backs up at once when asked, and only in the tab that owns the save', async () => {
    writeOnlineBackupRecord('P', { code: '0123456789ABCDEFGHJK' });
    game.current = { ...game.current, saveOwnershipStatus: 'blocked' };
    const { rerender } = render(<OnlineBackupDriver />);
    await act(async () => { requestOnlineBackupNow('P'); await vi.advanceTimersByTimeAsync(ONLINE_BACKUP_INTERVAL_MS); });
    expect(backupRun).not.toHaveBeenCalled();

    game.current = { ...game.current, saveOwnershipStatus: 'owner' };
    rerender(<OnlineBackupDriver />);
    await act(async () => { await Promise.resolve(); });
    expect(backupRun).toHaveBeenCalledWith('P', '{"runId":"run-1"}', 'https://relay.test', expect.objectContaining({ force: true }));
    expect(readBackupRequest('P')).toBeNull();
    await act(async () => { requestOnlineBackupNow('another profile'); await Promise.resolve(); });
    expect(backupRun).toHaveBeenCalledTimes(1);
  });

  it('uses the saving tab’s snapshot for a request from another tab, and retains it through a retry', async () => {
    writeOnlineBackupRecord('P', { code: '0123456789ABCDEFGHJK' });
    render(<OnlineBackupDriver />);
    const key = profileBackupRequestKey('P');
    localStorage.setItem(key, 'request-1');
    backupRun.mockResolvedValueOnce({ kind: 'retry', afterMs: 5000 } as never);
    await act(async () => { window.dispatchEvent(new StorageEvent('storage', { key, newValue: 'request-1' })); });
    expect(backupRun).toHaveBeenCalledTimes(1);
    expect(readBackupRequest('P')).toBe('request-1');
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(backupRun).toHaveBeenCalledTimes(2);
    expect(backupRun).toHaveBeenLastCalledWith('P', '{"runId":"run-1"}', 'https://relay.test', expect.objectContaining({ force: true }));
    expect(readBackupRequest('P')).toBeNull();
  });

  it('replaces a held backup only when the player says so', async () => {
    writeOnlineBackupRecord('P', { code: '0123456789ABCDEFGHJK', lastRunId: 'run-0', held: 'other-run' });
    render(<OnlineBackupDriver />);
    await act(async () => { requestOnlineBackupReplace('P', game.current.getExportData()); await Promise.resolve(); });
    expect(backupRun).toHaveBeenCalledWith('P', '{"runId":"run-1"}', 'https://relay.test', expect.objectContaining({ force: true }));
    await act(async () => { requestOnlineBackupReplace('another profile', game.current.getExportData()); await Promise.resolve(); });
    expect(backupRun).toHaveBeenCalledTimes(1);
  });

  it('sends a waiting change when the page is hidden, at most every 15 minutes', async () => {
    const hide = async () => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      await act(async () => { document.dispatchEvent(new Event('visibilitychange')); await Promise.resolve(); });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    };
    writeOnlineBackupRecord('P', { code: '0123456789ABCDEFGHJK', lastUploadAt: Date.now() - ONLINE_BACKUP_HIDDEN_MIN_MS + 1 });
    render(<OnlineBackupDriver />);
    await hide();
    expect(backupRun).not.toHaveBeenCalled();

    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    await hide();
    expect(backupRun).toHaveBeenCalledTimes(1);
  });

  it('retries when the relay asks it to', async () => {
    writeOnlineBackupRecord('P', { code: '0123456789ABCDEFGHJK' });
    backupRun.mockResolvedValueOnce({ kind: 'retry', afterMs: 60_000 } as never);
    render(<OnlineBackupDriver />);
    await act(async () => { await vi.advanceTimersByTimeAsync(ONLINE_BACKUP_SETTLE_MS); });
    expect(backupRun).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(backupRun).toHaveBeenCalledTimes(2);
  });

  it('backs off when the relay keeps refusing, and starts over after an upload', async () => {
    writeOnlineBackupRecord('P', { code: '0123456789ABCDEFGHJK' });
    backupRun
      .mockResolvedValueOnce({ kind: 'retry', afterMs: 60_000 } as never)
      .mockResolvedValueOnce({ kind: 'retry', afterMs: 60_000 } as never)
      .mockResolvedValueOnce({ kind: 'retry', afterMs: 60_000 } as never);
    const view = render(<OnlineBackupDriver />);
    await act(async () => { await vi.advanceTimersByTimeAsync(ONLINE_BACKUP_SETTLE_MS); });
    expect(backupRun).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(backupRun).toHaveBeenCalledTimes(2);
    // Second refusal in a row: two minutes, not one.
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(backupRun).toHaveBeenCalledTimes(2);
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(backupRun).toHaveBeenCalledTimes(3);
    // Third: four minutes. Then it uploads.
    await act(async () => { await vi.advanceTimersByTimeAsync(4 * 60_000 - 1); });
    expect(backupRun).toHaveBeenCalledTimes(3);
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(backupRun).toHaveBeenCalledTimes(4);
    // That one uploaded, so the next refusal waits one minute again.
    backupRun.mockResolvedValueOnce({ kind: 'retry', afterMs: 60_000 } as never);
    change(view.rerender);
    await act(async () => { await vi.advanceTimersByTimeAsync(ONLINE_BACKUP_SETTLE_MS); });
    expect(backupRun).toHaveBeenCalledTimes(5);
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(backupRun).toHaveBeenCalledTimes(6);
    // Never longer than the normal gap between uploads.
    expect(nextRetryDelay(60_000, 20)).toBe(ONLINE_BACKUP_INTERVAL_MS);
    expect(nextRetryDelay(60_000, 0)).toBe(60_000);
    expect(nextRetryDelay(0, 0)).toBeGreaterThanOrEqual(5_000);
  });

  it('keeps backing off while the player switches away from the page and back', async () => {
    const hide = async () => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      await act(async () => { document.dispatchEvent(new Event('visibilitychange')); await Promise.resolve(); });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    };
    const uploaded = backupRun.getMockImplementation();
    backupRun.mockImplementation(async () => ({ kind: 'retry', afterMs: 60_000 }) as never);
    try {
      // The first upload is refused, so no upload time is on record.
      writeOnlineBackupRecord('P', { code: '0123456789ABCDEFGHJK' });
      render(<OnlineBackupDriver />);
      await act(async () => { await vi.advanceTimersByTimeAsync(ONLINE_BACKUP_SETTLE_MS); });
      expect(backupRun).toHaveBeenCalledTimes(1);
      // Away every 20 seconds for ten minutes: retries still wait 1, 2 and 4 minutes.
      const calls: number[] = [];
      for (let step = 0; step < 30; step += 1) {
        await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
        await hide();
        calls.push(backupRun.mock.calls.length);
      }
      expect(calls[0]).toBe(1);
      expect(backupRun).toHaveBeenCalledTimes(4);
    } finally {
      backupRun.mockImplementation(uploaded!);
    }
  });
});

describe('nextUploadDelay', () => {
  it('lets changes settle for 30 seconds, and keeps 30 minutes between uploads', () => {
    // Each upload is a KV write on the relay's free plan (docs/online-backup.md, Capacity).
    expect(ONLINE_BACKUP_INTERVAL_MS).toBe(30 * 60_000);
    expect(ONLINE_BACKUP_HIDDEN_MIN_MS).toBe(15 * 60_000);
    expect(nextUploadDelay(undefined, 10_000_000)).toBe(ONLINE_BACKUP_SETTLE_MS);
    expect(nextUploadDelay(10_000_000, 10_000_000)).toBe(ONLINE_BACKUP_INTERVAL_MS);
    expect(nextUploadDelay(10_000_000, 10_000_000 + ONLINE_BACKUP_INTERVAL_MS)).toBe(ONLINE_BACKUP_SETTLE_MS);
  });
});
