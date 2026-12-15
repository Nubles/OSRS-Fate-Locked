// @vitest-environment jsdom

import React from 'react';
import { cleanup, render as renderPlain, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ONLINE_BACKUP_EVENT,
  readOnlineBackupRecord,
  pendingBackupDeletions,
  writeOnlineBackupRecord,
  type OnlineBackupEventDetail,
} from '../utils/onlineBackupRecord';
import { OnlineBackupPanel, ONLINE_BACKUP_ERRORS } from './OnlineBackupPanel';

const CODE = '0123456789ABCDEFGHJK';
const WRITER = 'Wr'.repeat(11);

const game = vi.hoisted(() => ({
  saveOwnershipStatus: 'owner',
  getExportData: () => JSON.stringify({ runId: 'run-1', history: [] }),
  importSave: vi.fn(async (_state: unknown) => ({ ok: true as const, warnings: [] })),
  history: [] as unknown[],
}));
const backup = vi.hoisted(() => ({
  generateBackupCode: vi.fn(() => '01234-56789-ABCDE-FGHJK'),
  generateBackupWriter: vi.fn(() => 'Wr'.repeat(11)),
  deriveBackupKeys: vi.fn(async (code: string) => ({ id: `id-${code}`, writeToken: 'token', key: {} as CryptoKey })),
  fetchBackup: vi.fn(async (_base: string, _keys: unknown, _copy: 'latest' | 'previous') =>
    ({ ok: false, reason: 'not-found' }) as
      | { ok: true; envelope: string; updatedAt: number }
      | { ok: false; reason: 'network' | 'unavailable' | 'not-found' }),
  decryptBackup: vi.fn(async (envelope: string) => `FLSYNC.${envelope}`),
  deleteBackup: vi.fn(async () => true),
}));
const decode = vi.hoisted(() => vi.fn(async (syncCode: string) => ({
  ok: true as const,
  state: { history: syncCode.includes('older') ? [1, 2, 3, 4] : [1, 2, 3], keys: 5 },
  warnings: [] as { message: string }[],
})));
const toast = vi.hoisted(() => vi.fn());

vi.mock('../context/GameContext', () => ({ useGame: () => game, createFreshState: () => ({}) }));
vi.mock('../context/ProfileContext', () => ({
  useProfiles: () => ({ storageKeyForActiveProfile: 'P', activeProfileName: 'Main run' }),
}));
vi.mock('../services/relaySync', () => ({ relaySync: { base: () => 'https://relay.test' } }));
vi.mock('../utils/onlineBackup', () => backup);
vi.mock('../utils/syncCode', () => ({ decodeAndValidateSyncCode: decode }));
vi.mock('../utils/toast', () => ({ showToast: toast }));

// As the app renders it: StrictMode mounts each component twice in development.
const render = (ui: React.ReactElement) => renderPlain(<React.StrictMode>{ui}</React.StrictMode>);

const nowRequests = () => {
  const seen: OnlineBackupEventDetail[] = [];
  const listener = (event: Event) => seen.push((event as CustomEvent<OnlineBackupEventDetail>).detail);
  window.addEventListener(ONLINE_BACKUP_EVENT, listener);
  return {
    count: () => seen.filter(detail => detail.action === 'now' && detail.storageKey === 'P').length,
    stop: () => window.removeEventListener(ONLINE_BACKUP_EVENT, listener),
  };
};

describe('OnlineBackupPanel', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      get length() { return store.size; },
      key: (index: number) => Array.from(store.keys())[index] ?? null,
      getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
      setItem: (key: string, value: string) => { store.set(key, value); },
      removeItem: (key: string) => { store.delete(key); },
      clear: () => store.clear(),
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    // Back to each mock's own implementation, for the next test.
    vi.resetAllMocks();
  });

  it('turns backup on only once the player says they kept the new code, then backs up at once', async () => {
    const requests = nowRequests();
    const user = userEvent.setup();
    render(<OnlineBackupPanel />);

    await user.click(screen.getByRole('button', { name: 'Turn on online backup' }));
    expect(screen.getByTestId('backup-code').textContent).toBe('01234-56789-ABCDE-FGHJK');
    const start = screen.getByRole('button', { name: 'Start backing up' }) as HTMLButtonElement;
    expect(start.disabled).toBe(true);
    expect(readOnlineBackupRecord('P').code).toBeUndefined();

    await user.click(screen.getByRole('checkbox', { name: /kept my backup code somewhere safe/ }));
    await user.click(start);
    expect(readOnlineBackupRecord('P')).toMatchObject({
      code: CODE,
      writer: WRITER,
      enabledAt: expect.any(Number),
      promptAnsweredAt: expect.any(Number),
    });
    expect(requests.count()).toBe(1);
    expect(screen.getByRole('status').textContent).toMatch(/Backup requested/);
    requests.stop();
  });

  it('says when the run was last backed up and why the last backup failed, and backs up now', async () => {
    writeOnlineBackupRecord('P', { code: CODE, writer: WRITER, lastUploadAt: Date.now() - 5 * 60_000, lastError: 'network' });
    const requests = nowRequests();
    const user = userEvent.setup();
    render(<OnlineBackupPanel />);

    expect(screen.getByRole('status').textContent).toMatch(/Last backed up 5 minutes ago/);
    expect(screen.getByRole('alert').textContent).toBe(ONLINE_BACKUP_ERRORS.network);
    await user.click(screen.getByRole('button', { name: 'Back up now' }));
    expect(requests.count()).toBe(1);
    await user.click(screen.getByRole('button', { name: 'Show backup code' }));
    expect(screen.getByTestId('backup-code').textContent).toBe('01234-56789-ABCDE-FGHJK');
    requests.stop();
  });

  it('turns backup off only when confirmed, deleting the relay copy and forgetting the code', async () => {
    writeOnlineBackupRecord('P', { code: CODE, writer: WRITER, promptAnsweredAt: 7 });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    const user = userEvent.setup();
    render(<OnlineBackupPanel />);

    await user.click(screen.getByRole('button', { name: 'Turn off' }));
    expect(backup.deleteBackup).not.toHaveBeenCalled();
    expect(readOnlineBackupRecord('P').code).toBe(CODE);

    await user.click(screen.getByRole('button', { name: 'Turn off' }));
    expect(confirm).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(readOnlineBackupRecord('P')).toEqual({ promptAnsweredAt: 7 }));
    expect(backup.deleteBackup).toHaveBeenCalledWith('https://relay.test', expect.objectContaining({ id: `id-${CODE}` }));
    expect(toast).toHaveBeenCalledWith(expect.stringMatching(/relay’s copy is deleted/));
    expect(screen.getByRole('button', { name: 'Turn on online backup' })).toBeTruthy();
  });

  it('retains the deletion credential while offline and removes it after retry', async () => {
    writeOnlineBackupRecord('P', { code: CODE, writer: WRITER });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    backup.deleteBackup.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const user = userEvent.setup();
    render(<OnlineBackupPanel />);
    await user.click(screen.getByRole('button', { name: 'Turn off' }));
    await waitFor(() => expect(readOnlineBackupRecord('P')).toMatchObject({ code: CODE, deletePending: true }));
    expect(screen.queryByRole('button', { name: 'Back up now' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Retry removal' }));
    await waitFor(() => expect(readOnlineBackupRecord('P').code).toBeUndefined());
  });

  it('offers a valid newest copy while the previous copy is still loading', async () => {
    let finish!: () => void;
    backup.fetchBackup.mockImplementation(async (_base, _keys, copy) => {
      if (copy === 'latest') return { ok: true, envelope: 'newest', updatedAt: 1 };
      await new Promise<void>(resolve => { finish = resolve; });
      return { ok: false, reason: 'not-found' };
    });
    const user = userEvent.setup();
    render(<OnlineBackupPanel />);
    await user.type(screen.getByRole('textbox', { name: 'Backup code' }), CODE);
    await user.click(screen.getByRole('button', { name: 'Find backup' }));
    expect((await screen.findByRole('button', { name: 'Restore this run' }) as HTMLButtonElement).disabled).toBe(false);
    finish();
    await waitFor(() => expect((screen.getByRole('button', { name: 'Find backup' }) as HTMLButtonElement).disabled).toBe(false));
  });

  it('restores a run from its code, however it was typed, and keeps backing it up as this browser’s copy', async () => {
    backup.fetchBackup.mockImplementation(async (_base, _keys, copy) => copy === 'latest'
      ? { ok: true, envelope: 'newest', updatedAt: Date.now() - 2 * 3_600_000 }
      : { ok: false, reason: 'not-found' });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const user = userEvent.setup();
    render(<OnlineBackupPanel />);

    await user.type(screen.getByRole('textbox', { name: 'Backup code' }), 'o1234 56789 abcde fghjk');
    await user.click(screen.getByRole('button', { name: 'Find backup' }));
    const found = await screen.findByTestId('online-backup-found-latest');
    expect(found.textContent).toMatch(/Backed up 2 hours ago: 3 History\s+entries, 5 Keys\./);
    expect(screen.queryByText('Newest copy')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Restore this run' }));
    await waitFor(() => expect(game.importSave).toHaveBeenCalledWith({ history: [1, 2, 3], keys: 5 }));
    await waitFor(() => expect(readOnlineBackupRecord('P')).toMatchObject({
      code: CODE,
      writer: WRITER,
      lastUploadAt: expect.any(Number),
    }));
    expect(toast).toHaveBeenCalledWith('Fate restored successfully');
  });

  it('offers both copies when another browser backed the run up, and restores the one chosen', async () => {
    backup.fetchBackup.mockImplementation(async (_base, _keys, copy) => copy === 'latest'
      ? { ok: true, envelope: 'newest', updatedAt: Date.now() - 3_600_000 }
      : { ok: true, envelope: 'older', updatedAt: Date.now() - 3 * 86_400_000 });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const user = userEvent.setup();
    render(<OnlineBackupPanel />);

    await user.type(screen.getByRole('textbox', { name: 'Backup code' }), '01234-56789-ABCDE-FGHJK');
    await user.click(screen.getByRole('button', { name: 'Find backup' }));
    expect((await screen.findByTestId('online-backup-found-latest')).textContent).toMatch(/Newest copy/);
    const older = screen.getByTestId('online-backup-found-previous');
    expect(older.textContent).toMatch(/Older copy, kept from an earlier backup/);
    expect(older.textContent).toMatch(/Backed up 3 days ago: 4 History\s+entries/);

    const [, restoreOlder] = screen.getAllByRole('button', { name: 'Restore this copy' });
    await user.click(restoreOlder);
    await waitFor(() => expect(game.importSave).toHaveBeenCalledWith({ history: [1, 2, 3, 4], keys: 5 }));
  });

  it('offers the previous copy if reading the newest backup is interrupted', async () => {
    backup.fetchBackup.mockImplementation(async (_base, _keys, copy) => {
      if (copy === 'latest') throw new TypeError('response body interrupted');
      return { ok: true, envelope: 'older', updatedAt: Date.now() };
    });
    const user = userEvent.setup();
    render(<OnlineBackupPanel />);
    await user.type(screen.getByRole('textbox', { name: 'Backup code' }), CODE);
    await user.click(screen.getByRole('button', { name: 'Find backup' }));
    expect(await screen.findByTestId('online-backup-found-previous')).toBeTruthy();
    expect(screen.getByText('Older copy, kept from an earlier backup')).toBeTruthy();
  });

  it('discards a backup lookup if the player edits the code before it finishes', async () => {
    let finish!: () => void;
    const pending = new Promise<void>(resolve => { finish = resolve; });
    backup.fetchBackup.mockImplementation(async () => {
      await pending;
      return { ok: true, envelope: 'old-code', updatedAt: Date.now() };
    });
    const user = userEvent.setup();
    render(<OnlineBackupPanel />);
    const input = screen.getByRole('textbox', { name: 'Backup code' });
    await user.type(input, CODE);
    await user.click(screen.getByRole('button', { name: 'Find backup' }));
    await user.clear(input);
    await user.type(input, '1'.repeat(20));
    finish();
    await waitFor(() => expect((screen.getByRole('button', { name: 'Find backup' }) as HTMLButtonElement).disabled).toBe(false));
    expect(screen.queryByTestId('online-backup-found-latest')).toBeNull();
    expect(screen.queryByTestId('online-backup-found-previous')).toBeNull();
  });

  it('explains a code that finds nothing, a relay out of reach, and a mistyped code', async () => {
    const user = userEvent.setup();
    render(<OnlineBackupPanel />);
    const input = screen.getByRole('textbox', { name: 'Backup code' });

    await user.type(input, '01234-56789-ABCDE-FGHJK');
    await user.click(screen.getByRole('button', { name: 'Find backup' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/No backup was found for that code/);

    backup.fetchBackup.mockResolvedValue({ ok: false, reason: 'network' });
    await user.click(screen.getByRole('button', { name: 'Find backup' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/couldn’t be reached/);

    await user.clear(input);
    await user.type(input, 'ABCDE-FGHJK');
    await user.click(screen.getByRole('button', { name: 'Find backup' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/A backup code has 20 letters and digits/);
    expect(game.importSave).not.toHaveBeenCalled();
  });
  describe('when uploads are held back (SAVE-2)', () => {
    const replaceRequests = () => {
      const seen: OnlineBackupEventDetail[] = [];
      const listener = (event: Event) => seen.push((event as CustomEvent<OnlineBackupEventDetail>).detail);
      window.addEventListener(ONLINE_BACKUP_EVENT, listener);
      return {
        count: () => seen.filter(detail => detail.action === 'replace' && detail.storageKey === 'P').length,
        stop: () => window.removeEventListener(ONLINE_BACKUP_EVENT, listener),
      };
    };

    it('asks before replacing a backup of a different run', async () => {
      const user = userEvent.setup();
      writeOnlineBackupRecord('P', { code: CODE, writer: WRITER, lastUploadAt: Date.now(), lastRunId: 'run-1', lastHistoryLength: 40, held: 'other-run' });
      const requests = replaceRequests();
      const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
      render(<OnlineBackupPanel />);

      const held = screen.getByTestId('online-backup-held');
      expect(held.textContent).toMatch(/Online backup is paused\./);
      expect(held.textContent).toMatch(/would replace your online backup of a different run/);
      expect(held.textContent).toContain('01234-56789-ABCDE-FGHJK');

      await user.click(screen.getByRole('button', { name: 'Replace it' }));
      expect(requests.count()).toBe(0);
      await user.click(screen.getByRole('button', { name: 'Replace it' }));
      expect(confirm).toHaveBeenCalledTimes(2);
      expect(requests.count()).toBe(1);
      requests.stop();
    });

    it('says how much History each side has when this run is shorter', () => {
      game.history = [1, 2];
      writeOnlineBackupRecord('P', { code: CODE, lastRunId: 'run-1', lastHistoryLength: 40, held: 'shorter' });
      render(<OnlineBackupPanel />);
      expect(screen.getByTestId('online-backup-held').textContent)
        .toMatch(/This run has 2 History entries, and your online backup has 40\. Backing it up would replace your online backup of a longer run\./);
      game.history = [];
    });

    it.each(['Keep the old backup', 'Replace it'])('preserves a deletion requested by another tab during confirmation of %s', async (label) => {
      const held = { code: CODE, writer: WRITER, lastRunId: 'run-1', lastHistoryLength: 40, held: 'shorter' as const };
      writeOnlineBackupRecord('P', held);
      vi.spyOn(window, 'confirm').mockImplementation(() => {
        writeOnlineBackupRecord('P', { ...held, deletePending: true });
        return true;
      });
      render(<OnlineBackupPanel />);
      await userEvent.setup().click(screen.getByRole('button', { name: label }));
      expect(readOnlineBackupRecord('P')).toMatchObject({ code: CODE, deletePending: true });
      expect(pendingBackupDeletions()).toEqual([{ storageKey: 'P', code: CODE }]);
      expect(screen.getByRole('button', { name: 'Retry removal' })).toBeTruthy();
    });

    it('keeps the old backup: nothing is deleted, and its code is ready to restore', async () => {
      const user = userEvent.setup();
      writeOnlineBackupRecord('P', { code: CODE, writer: WRITER, lastRunId: 'run-1', lastHistoryLength: 40, held: 'shorter', promptAnsweredAt: 7 });
      const requests = replaceRequests();
      vi.spyOn(window, 'confirm').mockReturnValue(true);
      render(<OnlineBackupPanel />);

      await user.click(screen.getByRole('button', { name: 'Keep the old backup' }));

      expect(backup.deleteBackup).not.toHaveBeenCalled();
      expect(requests.count()).toBe(0);
      expect(readOnlineBackupRecord('P')).toEqual({ promptAnsweredAt: 7 });
      expect(screen.queryByTestId('online-backup-held')).toBeNull();
      expect((screen.getByRole('textbox', { name: 'Backup code' }) as HTMLInputElement).value).toBe('01234-56789-ABCDE-FGHJK');
      expect(toast).toHaveBeenCalledWith('Old backup kept. Its code is under Restore a run, below.');
      requests.stop();
    });
  });
});
