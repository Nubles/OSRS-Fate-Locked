import { describe, expect, it, vi } from 'vitest';
import {
  archiveCorruptSave,
  deleteProfileStorage,
  buildCorruptSaveArchive,
  profileOwnedKeys,
} from './profileStorage';

const expectedKeys = (profileId: string): string[] => {
  const base = `FATE_PROFILE_${profileId}`;
  return [
    base,
    `${base}__backups`,
    `${base}__exportNag`,
    `${base}__discord`,
    `${base}__discordCursor`,
    `${base}__restores`,
    `${base}__onlineBackup`,
    `${base}__backupRequest`,
    `${base}__progressShare`,
    `fate_features_seen_v1_${profileId}`,
    `${base}__writer`,
    `${base}__mirrorMeta`,
    `${base}__lifecycleMark`,
    `${base}__corruptArchive`,
  ];
};

describe('profile-owned storage registry', () => {
  it('lists the exact owned keys in stable order', () => {
    expect(profileOwnedKeys('target')).toEqual(expectedKeys('target'));
  });

  it('owns mirror metadata and corrupt evidence with the profile', () => {
    expect(profileOwnedKeys('alpha')).toEqual(expect.arrayContaining([
      'FATE_PROFILE_alpha__mirrorMeta',
      'FATE_PROFILE_alpha__lifecycleMark',
      'FATE_PROFILE_alpha__corruptArchive',
    ]));
  });

  it('removes only the exact registered keys for the selected profile', () => {
    const targetKeys = expectedKeys('target');
    const otherKeys = expectedKeys('other');
    const preservedKeys = [
      ...otherKeys,
      'FATE_PROFILES',
      'fate-locked:last-seen-changelog',
      'fate_coach_dismissed_v1',
      'fate_tour_done_v1',
      'fate_relay_session_v1',
      'fate_rl_onboard_hidden_v1',
      'FATE_PROFILE_target_misleading',
    ];
    const store = new Map(
      [...targetKeys, ...preservedKeys].map((key) => [key, `value:${key}`]),
    );
    const attempted: string[] = [];

    const result = deleteProfileStorage({
      getItem: key => store.get(key) ?? null,
      removeItem: (key) => {
        attempted.push(key);
        store.delete(key);
      },
    }, 'target');

    expect(attempted).toEqual(targetKeys);
    expect(result).toEqual({ removed: targetKeys, failed: [] });
    expect([...store.keys()]).toEqual(preservedKeys);
  });

  it('attempts every key after an individual removal fails', () => {
    const targetKeys = expectedKeys('target');
    const failingKey = targetKeys[1];
    const attempted: string[] = [];
    const store = new Map(targetKeys.map(key => [key, `value:${key}`]));

    const result = deleteProfileStorage({
      getItem: key => store.get(key) ?? null,
      removeItem: (key) => {
        attempted.push(key);
        if (key === failingKey) throw new Error('storage unavailable');
        store.delete(key);
      },
    }, 'target');

    expect(attempted).toEqual(targetKeys);
    expect(result).toEqual({
      removed: targetKeys.filter((key) => key !== failingKey),
      failed: [failingKey],
    });
  });

  it('uses readback as the source of truth when removal throws after deleting the value', () => {
    const targetKeys = expectedKeys('target');
    const store = new Map(targetKeys.map(key => [key, `value:${key}`]));
    const throwAfterDelete = targetKeys[2];

    const result = deleteProfileStorage({
      getItem: key => store.get(key) ?? null,
      removeItem: key => {
        store.delete(key);
        if (key === throwAfterDelete) throw new DOMException('blocked after delete', 'SecurityError');
      },
    }, 'target');

    expect(result).toEqual({ removed: targetKeys, failed: [] });
    expect(store.size).toBe(0);
  });

  it('reports a key that reappears before readback as a cleanup failure', () => {
    const targetKeys = expectedKeys('target');
    const reappearingKey = targetKeys[4];
    const store = new Map(targetKeys.map(key => [key, `value:${key}`]));

    const result = deleteProfileStorage({
      getItem: key => store.get(key) ?? null,
      removeItem: key => {
        store.delete(key);
        if (key === reappearingKey) store.set(key, 'late-writer-value');
      },
    }, 'target');

    expect(result).toEqual({
      removed: targetKeys.filter(key => key !== reappearingKey),
      failed: [reappearingKey],
    });
  });
});

describe('corrupt-save archive', () => {
  it('writes a bounded evidence envelope and verifies exact readback', async () => {
    const values = new Map<string, string>();
    const result = await archiveCorruptSave(
      {
        getItem: key => values.get(key) ?? null,
        setItem: (key, value) => { values.set(key, value); },
      },
      'FATE_PROFILE_alpha',
      {
        primary: '{"version":4,"bad":true}',
        mirrorMetadata: '{"version":1,"persistenceRevision":8}',
      },
      { now: () => 1234 },
    );

    expect(result).toEqual({ ok: true });
    expect(JSON.parse(values.get('FATE_PROFILE_alpha__corruptArchive') ?? '')).toEqual({
      version: 1,
      capturedAt: 1234,
      primary: '{"version":4,"bad":true}',
      mirrorMetadata: '{"version":1,"persistenceRevision":8}',
    });
  });

  it('stores hashes and UTF-8 byte lengths instead of oversized raw evidence', async () => {
    const oversized = 'abc';
    const archive = await buildCorruptSaveArchive(
      {
        primary: oversized,
        mirrorMetadata: 'x',
      },
      { now: () => 55, maxBytes: 2 },
    );

    expect(archive.primary).toBeNull();
    expect(archive.primaryBytes).toBe(new TextEncoder().encode(oversized).byteLength);
    expect(archive.primaryHash).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(archive.mirrorMetadata).toBe('x');
  });

  it('requires a download when a bounded local archive would omit the primary bytes', async () => {
    const setItem = vi.fn();
    const result = await archiveCorruptSave(
      { getItem: () => null, setItem }, 'FATE_PROFILE_alpha', { primary: 'raw', mirrorMetadata: null }, { maxBytes: 2 },
    );
    expect(result).toMatchObject({ ok: false, canDownloadInstead: true });
    expect(setItem).not.toHaveBeenCalled();
  });

  it('blocks replacement when the archive cannot be written or read back', async () => {
    const result = await archiveCorruptSave(
      {
        getItem: () => 'different bytes',
        setItem: () => undefined,
      },
      'FATE_PROFILE_alpha',
      { primary: 'bad', mirrorMetadata: null },
      { now: () => 1 },
    );

    expect(result).toEqual({
      ok: false,
      message: 'There isn’t room in this browser to keep a copy of the save being replaced.',
      canDownloadInstead: true,
    });
  });

  it('frees the disposable caches and retries once when browser storage is full', async () => {
    const values = new Map<string, string>([['fate_osrs_prices_v1', 'cached prices']]);
    const quota = () => new DOMException('full', 'QuotaExceededError');
    const result = await archiveCorruptSave(
      {
        getItem: key => values.get(key) ?? null,
        setItem: (key, value) => {
          if (values.has('fate_osrs_prices_v1')) throw quota();
          values.set(key, value);
        },
        removeItem: key => { values.delete(key); },
      },
      'FATE_PROFILE_alpha',
      { primary: 'old save', mirrorMetadata: null },
      { now: () => 1 },
    );

    expect(result).toEqual({ ok: true });
    expect(values.has('fate_osrs_prices_v1')).toBe(false);
    expect(JSON.parse(values.get('FATE_PROFILE_alpha__corruptArchive') ?? '').primary).toBe('old save');
  });

  it('offers a download instead when full storage still has no room after the caches go', async () => {
    const result = await archiveCorruptSave(
      {
        getItem: () => null,
        setItem: () => { throw new DOMException('full', 'QuotaExceededError'); },
        removeItem: () => undefined,
      },
      'FATE_PROFILE_alpha',
      { primary: 'old save', mirrorMetadata: null },
      { now: () => 1 },
    );

    expect(result).toMatchObject({ ok: false, canDownloadInstead: true });
  });

  it('reauthorizes after asynchronous archive construction before writing evidence', async () => {
    const values = new Map<string, string>();
    let checks = 0;
    const authorizeWrite = () => {
      checks += 1;
      return checks === 1
        ? { ok: true as const }
        : { ok: false as const, reason: 'ownership_conflict' as const };
    };

    const result = await archiveCorruptSave(
      {
        getItem: key => values.get(key) ?? null,
        setItem: (key, value) => { values.set(key, value); },
      },
      'FATE_PROFILE_alpha',
      { primary: '{"broken":true}', mirrorMetadata: null },
      {
        checksum: async value => {
          await Promise.resolve();
          return value;
        },
        authorizeWrite,
      },
    );

    expect(result).toEqual({
      ok: false,
      message: 'Save ownership changed before recovery evidence could be archived.',
    });
    expect(values).toEqual(new Map());
    expect(checks).toBe(2);
  });
});
