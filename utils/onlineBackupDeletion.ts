import { deleteBackup, deriveBackupKeys } from './onlineBackup';
import { backupRemovalPending, clearDetachedBackupDeletion, pendingBackupDeletions, readOnlineBackupRecord, writeOnlineBackupRecord } from './onlineBackupRecord';

const attempts = new Map<string, Promise<boolean>>();

/** Keep the code until the relay confirms both copies are gone. */
const deleteRequestedCopy = (storageKey: string, code: string, base: string): Promise<boolean> => {
  const key = storageKey + ':' + code;
  const previous = attempts.get(key);
  if (previous) return previous;
  // Upgrade a pending request written by a client before detached requests existed.
  if (!backupRemovalPending(storageKey, code)) {
    const current = readOnlineBackupRecord(storageKey);
    if (current.code !== code || !current.deletePending || !writeOnlineBackupRecord(storageKey, current)) return Promise.resolve(false);
  }
  const attempt = (async () => {
    try {
      if (!await deleteBackup(base, await deriveBackupKeys(code))) return false;
      const latest = readOnlineBackupRecord(storageKey);
      if (latest.code === code && latest.deletePending && !writeOnlineBackupRecord(storageKey, { promptAnsweredAt: latest.promptAnsweredAt ?? Date.now() })) return false;
      return clearDetachedBackupDeletion(storageKey, code);
    } catch {
      return false;
    } finally {
      attempts.delete(key);
    }
  })();
  attempts.set(key, attempt);
  return attempt;
};

export const finishOnlineBackupDeletion = (storageKey: string, base: string, requestedCode?: string): Promise<boolean> => {
  if (requestedCode && backupRemovalPending(storageKey, requestedCode)) return deleteRequestedCopy(storageKey, requestedCode, base);
  const { code, deletePending } = readOnlineBackupRecord(storageKey);
  if (requestedCode && requestedCode !== code) return Promise.resolve(false);
  return code && deletePending ? deleteRequestedCopy(storageKey, code, base) : Promise.resolve(true);
};

export const drainInactiveBackupDeletions = async (activeKey: string, base: string): Promise<boolean> => {
  const pending = pendingBackupDeletions().filter(({ storageKey, code }) => {
    const active = storageKey === activeKey ? readOnlineBackupRecord(activeKey) : null;
    return !active?.deletePending || active.code !== code;
  });
  const results = await Promise.all(pending.map(({ storageKey, code }) => deleteRequestedCopy(storageKey, code, base)));
  return results.every(Boolean);
};
