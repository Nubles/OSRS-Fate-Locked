import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzip } from 'node:zlib';
import { promisify } from 'node:util';
import {
  checkChunkSourceDrift,
  readPinnedChunkSource,
  verifyPinnedChunkSource,
  writeApprovedChunkSource,
} from './chunk-source.mjs';
import { transformChunkContent } from './chunk-content-transform.mjs';
import { readNamedTaskUnlockRegistry } from './named-task-unlock-locations.mjs';
import { readBankLocationRegistry } from './bank-locations.mjs';


const unzip = promisify(gunzip);
const gitBlobSha = (raw: Buffer) => createHash('sha1')
  .update(`blob ${raw.length}\0`).update(raw).digest('hex');

describe('pinned Chunk Picker source', () => {
  it('verifies the exact reviewed commit, blob, bytes, and raw hash offline', async () => {
    const manifest = await verifyPinnedChunkSource();
    expect(manifest).toMatchObject({
      schemaVersion: 1,
      repository: 'source-chunk/chunk-picker-v2',
      branch: 'gh-pages',
      commit: '356cbb4d1bb5c0bbd1bcda57f175fbb8e4049f09',
      blobSha: '9b8e9bcbea5f1ae28a3205d989c1962c679d943e',
      rawSha256: 'E97B651881709C9E441DC306EE6E8A1BDF22399ED33D8ED8B894679077669674',
      rawBytes: 7631538,
      policyVersion: 3,
      reviewedAt: '2026-11-29',
    });
  });

  it('loads valid JSON from the committed gzip without network access', async () => {
    const { raw, data } = await readPinnedChunkSource();
    expect(raw).toHaveLength(7631538);
    expect(data).toMatchObject({
      chunks: expect.any(Object),
      walkableChunks: expect.any(Array),
      questSections: expect.any(Object),
      taskUnlocks: expect.any(Object),
    });
  });

  it('pins the reviewed Mad Angel medium-clue record in the raw source', async () => {
    const { data } = await readPinnedChunkSource();

    expect(data.drops['Mad Angel']['Clue scroll (medium)']).toEqual({ '1': '1/25' });
    expect(data.drops['Mad Angel']['Clue scroll (hard)']).toBeUndefined();
  });

  it('does not replace an existing gzip when fetched bytes fail JSON or transform preflight', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'fate-chunk-source-'));
    const targetUrl = pathToFileURL(join(tempDir, 'chunk-source.json.gz'));
    const existing = Buffer.from('preserve this gzip');
    const manifestFor = (raw: Buffer) => ({
      rawBytes: raw.length,
      rawSha256: createHash('sha256').update(raw).digest('hex').toUpperCase(),
      countFloors: { contentChunks: 1 },
      blobSha: gitBlobSha(raw),
    });

    await writeFile(targetUrl, existing);
    try {
      const invalidJson = Buffer.from('{');
      await expect(writeApprovedChunkSource(invalidJson, manifestFor(invalidJson), targetUrl))
        .rejects.toThrow(SyntaxError);
      await expect(readFile(targetUrl)).resolves.toEqual(existing);

      const transformInvalid = Buffer.from('{}');
      await expect(writeApprovedChunkSource(transformInvalid, manifestFor(transformInvalid), targetUrl))
        .rejects.toThrow('Chunk transform floor failed for contentChunks: expected at least 1, received 0');
      await expect(readFile(targetUrl)).resolves.toEqual(existing);
    } finally {
      await rm(tempDir, { force: true, recursive: true });
    }
  });

  it('validates a malformed bank registry before the final transform consumes it', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'fate-chunk-source-'));
    const targetUrl = pathToFileURL(join(tempDir, 'chunk-source.json.gz'));
    const existing = Buffer.from('preserve malformed-bank-registry target');
    const raw = Buffer.from(JSON.stringify({ walkableChunks: [], chunks: {}, slayerMonsters: {} }));
    const manifest = {
      rawBytes: raw.length,
      rawSha256: createHash('sha256').update(raw).digest('hex').toUpperCase(),
      blobSha: gitBlobSha(raw),
      countFloors: {},
    };

    await writeFile(targetUrl, existing);
    try {
      await expect(writeApprovedChunkSource(raw, manifest, targetUrl, undefined, {
        bankLocationRegistry: { schemaVersion: 1, locations: {} },
      })).rejects.toThrow('Bank-location registry arrays are missing');
      await expect(readFile(targetUrl)).resolves.toEqual(existing);
    } finally {
      await rm(tempDir, { force: true, recursive: true });
    }
  });

  it('rejects a stale Git blob hash before replacing an existing gzip', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'fate-chunk-source-'));
    const targetUrl = pathToFileURL(join(tempDir, 'chunk-source.json.gz'));
    const existing = Buffer.from('preserve stale-manifest target');
    const { raw, manifest } = await readPinnedChunkSource();
    await writeFile(targetUrl, existing);

    try {
      await expect(writeApprovedChunkSource(raw, {
        ...manifest,
        blobSha: '0000000000000000000000000000000000000000',
      }, targetUrl)).rejects.toThrow('Git blob SHA-1 mismatch');
      await expect(readFile(targetUrl)).resolves.toEqual(existing);
      expect((await readdir(tempDir)).filter(name => name.endsWith('.tmp'))).toEqual([]);
    } finally {
      await rm(tempDir, { force: true, recursive: true });
    }
  });

  it('preserves the target and cleans its sibling temp file when writing fails', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'fate-chunk-source-'));
    const targetUrl = pathToFileURL(join(tempDir, 'chunk-source.json.gz'));
    const existing = Buffer.from('preserve write-failure target');
    const { raw, manifest } = await readPinnedChunkSource();
    await writeFile(targetUrl, existing);

    const failingWrite = {
      readFile,
      rename,
      rm,
      writeFile: async (url: URL, data: Uint8Array) => {
        await writeFile(url, Buffer.from(data).subarray(0, 16));
        throw new Error('simulated temp write failure');
      },
    };
    try {
      await expect(writeApprovedChunkSource(raw, manifest, targetUrl, failingWrite))
        .rejects.toThrow('simulated temp write failure');
      await expect(readFile(targetUrl)).resolves.toEqual(existing);
      expect((await readdir(tempDir)).filter(name => name.endsWith('.tmp'))).toEqual([]);
    } finally {
      await rm(tempDir, { force: true, recursive: true });
    }
  });

  it('preserves the target and cleans its sibling temp file when renaming fails', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'fate-chunk-source-'));
    const targetUrl = pathToFileURL(join(tempDir, 'chunk-source.json.gz'));
    const existing = Buffer.from('preserve rename-failure target');
    const { raw, manifest } = await readPinnedChunkSource();
    await writeFile(targetUrl, existing);

    const failingRename = {
      readFile,
      writeFile,
      rm,
      rename: async () => { throw new Error('simulated atomic rename failure'); },
    };
    try {
      await expect(writeApprovedChunkSource(raw, manifest, targetUrl, failingRename))
        .rejects.toThrow('simulated atomic rename failure');
      await expect(readFile(targetUrl)).resolves.toEqual(existing);
      expect((await readdir(tempDir)).filter(name => name.endsWith('.tmp'))).toEqual([]);
    } finally {
      await rm(tempDir, { force: true, recursive: true });
    }
  }, 60_000);

  it('writes a fully validated canonical gzip artifact with OS header byte 10', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'fate-chunk-source-'));
    const targetUrl = pathToFileURL(join(tempDir, 'chunk-source.json.gz'));
    const { raw, manifest } = await readPinnedChunkSource();

    try {
      await writeApprovedChunkSource(raw, manifest, targetUrl);
      const compressed = await readFile(targetUrl);
      expect([...compressed.subarray(0, 10)]).toEqual([31, 139, 8, 0, 0, 0, 0, 0, 2, 10]);
      // Buffer.equals, not toEqual: a deep-equal walk over 7.6 MB took ~45s.
      expect((await unzip(compressed)).equals(raw)).toBe(true);
      expect((await readdir(tempDir)).filter(name => name.endsWith('.tmp'))).toEqual([]);
    } finally {
      await rm(tempDir, { force: true, recursive: true });
    }
  }, 60_000);

  it('pins reviewed transform totals and the zero-unresolved named-location baseline', async () => {
    const { data, manifest } = await readPinnedChunkSource();
    const result = transformChunkContent(
      data,
      manifest,
      readNamedTaskUnlockRegistry(),
      readBankLocationRegistry(),
    );
    const { full, audit } = result;
    const taskUnlockTotals = audit.categoryTotals.taskUnlocks;
    expect({
      contentChunks: Object.keys(full.chunks).length,
      connections: Object.keys(full.connect).length,
      slayerMasters: Object.keys(full.slayerMasters).length,
      shortcuts: full.shortcuts.length,
      shops: Object.keys(full.shopItems).length,
      dropTables: Object.keys(full.drops).length,
      questSections: Object.keys(full.questSections).length,
      banks: full.banks.length,
      tags: Object.keys(full.tags).length,
      auditEvents: audit.events.length,
      unresolvedTaskUnlocks: audit.events.filter(
        (event) => event.category === 'taskUnlocks'
          && event.disposition === 'unresolved',
      ).length,
    }).toEqual({
      contentChunks: 938,
      connections: 1114,
      slayerMasters: 10,
      // Up from 219: the reviewed shortcut corrections add the mausoleum bridge's Construction row and
      // four shortcuts the source lacks (data/sources/shortcut-corrections.json, audit reach-map).
      shortcuts: 224,
      // The source pin gains twelve reviewed shops, including the Lumbridge Blacksmith and Bea's Hunting Gear.
      shops: 451,
      // Anja and Hengel no longer have an Attack option, as confirmed by their Wiki change histories.
      dropTables: 799,
      questSections: 134,
      banks: 128,
      tags: 29,
      // Up from 27,654: the transform records each "F2P Only" tag it drops and each requirement it
      // rewrites or overrides (accuracy audit S11, G4, G5, U6).
      // Up from 28,083 with the 7 Oct 2026 Chunk Picker export (net +3 ledger events).
      // Up from 28,087: the reviewed A Ruff Situation step override (the Outlaw Camp is in 48,54)
      // and the North Rantz Peninsula spelling correction.
      // Up from 28,108: the eight shortcut corrections, each one ledger event.
      // Up from 28,118: seven renamed NPCs and 18 removed NPCs and objects, each one ledger event.
      auditEvents: 28146,
      unresolvedTaskUnlocks: 0,
    });
    expect(taskUnlockTotals.source).toBe(1821);
    expect(taskUnlockTotals.unresolved).toBe(0);
    expect(taskUnlockTotals.imported + taskUnlockTotals.normalized + taskUnlockTotals.excluded)
      .toBe(1821);
    expect(taskUnlockTotals).toEqual({
      source: 1821,
      imported: 1144,
      normalized: 673,
      excluded: 4,
      unresolved: 0,
    });
    expect(full.version).toBe(9);
    expect(full.sourceMeta).toMatchObject({
      namedLocationPolicyVersion: 1,
      namedLocationReviewedAt: '2026-11-29',
    });
    expect(Object.keys(full.entrances)).toHaveLength(44);
    expect(Object.values(full.entrances).flat()).toHaveLength(54);
  });

  it('attaches reviewed named-location requirements to every unique entrance chunk', async () => {
    const { data, manifest } = await readPinnedChunkSource();
    const { full, audit } = transformChunkContent(data, manifest, readNamedTaskUnlockRegistry());
    const taskUnlocks = full.taskUnlocks as Record<string, Record<string, Record<string, string[]>>>;
    const chunksWithRequirement = (
      requirementsByChunk: Record<string, string[]> | undefined,
      requirement: string,
    ) => Object.entries(requirementsByChunk ?? {})
      .filter(([, requirements]) => requirements.includes(requirement))
      .map(([chunkId]) => chunkId)
      .sort((left, right) => Number(left) - Number(right));

    // The Crossbow Shop and the red spiders' eggs once stood here with "F2P Only", which the
    // transform now drops (accuracy audit S11), so other named-location rows stand in for them.
    const representatives = [
      ['Monsters', 'Abyssal demon', 'Abyssal demon wilderness task', ['12857', '13114']],
      ['Spawns', 'Shiny key', 'Temple of Ikov 4', ['10549', '10550']],
      ['Objects', 'Barrel (beer)', 'Temple of Ikov 4', ['10549', '10550']],
      ['Spawns', 'Steel arrowtips', 'Access the monkey bars under Edgeville shortcut', ['12341', '12342']],
      ['NPCs', 'Movario', 'Temple of Ikov Complete the quest', ['12848', '12850']],
    ] as const;
    for (const [category, entity, requirement, expectedChunks] of representatives) {
      const actualChunks = chunksWithRequirement(taskUnlocks[category]?.[entity], requirement);
      expect(actualChunks, `${category}/${entity}`).toEqual(expectedChunks);
      expect(new Set(actualChunks).size, `${category}/${entity}`).toBe(actualChunks.length);
    }
    expect(chunksWithRequirement(taskUnlocks.Shops?.['Crossbow Shop (Dwarven Mine)'], 'F2P Only')).toEqual([]);
    expect(chunksWithRequirement(taskUnlocks.Spawns?.["Red spiders' eggs"], 'F2P Only')).toEqual([]);

    const exclusions = audit.events
      .filter(event => event.category === 'taskUnlocks' && event.disposition === 'excluded')
      .map(({ sourceKey, terminal, disposition, reason, targetKeys }) => ({
        sourceKey,
        terminal,
        disposition,
        reason,
        targetKeys,
      }))
      .sort((left, right) => left.sourceKey.localeCompare(right.sourceKey));
    expect(exclusions).toEqual([
      {
        sourceKey: 'Monsters/Abyssal Sire/Abyssal Nexus',
        terminal: true,
        disposition: 'excluded',
        reason: 'named-location-non-purchasable',
        targetKeys: [],
      },
      {
        sourceKey: 'Monsters/River troll/Enchanted Valley',
        terminal: true,
        disposition: 'excluded',
        reason: 'named-location-non-purchasable',
        targetKeys: [],
      },
      {
        sourceKey: 'Monsters/Rock golem (monster)/Enchanted Valley',
        terminal: true,
        disposition: 'excluded',
        reason: 'named-location-non-purchasable',
        targetKeys: [],
      },
      {
        sourceKey: 'Monsters/Tree spirit/Enchanted Valley',
        terminal: true,
        disposition: 'excluded',
        reason: 'named-location-non-purchasable',
        targetKeys: [],
      },
    ]);
  });

  it('reports upstream movement without mutating the pin', async () => {
    const result = await checkChunkSourceDrift(async () => new Response(JSON.stringify({
      commit: { sha: 'new-upstream-sha' },
    }), { status: 200 }));
    expect(result).toEqual({
      pinnedCommit: '356cbb4d1bb5c0bbd1bcda57f175fbb8e4049f09',
      latestCommit: 'new-upstream-sha',
      moved: true,
    });
  });
});
