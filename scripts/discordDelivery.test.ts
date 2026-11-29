import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { deliverDeployment } from './discord-delivery.mjs';

it('resumes the exact pending release before a newer deployment and never rolls the checkpoint back', async () => {
  const root = mkdtempSync(join(tmpdir(), 'fate-discord-checkpoint-'));
  const remote = join(root, 'origin.git');
  const checkout = join(root, 'checkout');
  const git = (cwd: string, ...args: string[]) =>
    execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  try {
    git(root, 'init', '--bare', '--initial-branch=main', remote);
    git(root, 'clone', remote, checkout);
    git(checkout, 'config', 'user.name', 'Release test');
    git(checkout, 'config', 'user.email', 'release@example.invalid');
    const commit = (title: string) => {
      git(checkout, 'commit', '--allow-empty', '-m', title);
      return git(checkout, 'rev-parse', 'HEAD');
    };
    const baseline = commit('Last release acknowledged by the old workflow');
    const first = commit('First new release');
    const second = commit('Second new release');
    git(checkout, 'push', 'origin', 'HEAD:main');
    const options = { cwd: checkout, migration: baseline };
    const state = () => JSON.parse(git(remote, 'show', 'refs/heads/automation/discord-delivery:delivery.json'));

    const send = vi.fn(async (_from: string, _to: string) => {});
    await deliverDeployment(baseline, send, options);
    expect(state()).toEqual({ announced: baseline, pending: null });
    expect(send).not.toHaveBeenCalled();

    // The bot posted, but its acknowledgement was lost. Keep that batch's
    // identity even if the next workflow run is for a newer deployment.
    send.mockImplementationOnce(async () => {
      expect(state()).toEqual({ announced: baseline, pending: first });
      throw new Error('acknowledgement lost');
    });
    await expect(deliverDeployment(first, send, options)).rejects.toThrow('acknowledgement lost');
    expect(state()).toEqual({ announced: baseline, pending: first });

    // Start a clean runner, with no local files or Actions run history.
    const fresh = join(root, 'fresh');
    git(root, 'clone', remote, fresh);
    await deliverDeployment(second, send, { ...options, cwd: fresh });
    expect(send.mock.calls).toEqual([[baseline, first], [baseline, first], [first, second]]);
    expect(state()).toEqual({ announced: second, pending: null });
    send.mockClear();
    await deliverDeployment(first, send, { ...options, cwd: fresh });
    await deliverDeployment(second, send, { ...options, cwd: fresh });
    expect(send).not.toHaveBeenCalled();
    expect(state()).toEqual({ announced: second, pending: null });
    expect(git(remote, 'rev-parse', 'refs/heads/main')).toBe(second);
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
}, 60_000);
