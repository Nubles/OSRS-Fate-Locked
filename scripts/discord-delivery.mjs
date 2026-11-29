import { execFileSync } from 'node:child_process';

const STATE_BRANCH = 'automation/discord-delivery';
// The last acknowledged Pages deployment before introducing the state branch
// (GitHub Actions run 46276366581).
const MIGRATION_SHA = '5de9d495832266b8f82e4e2e79152da85d436839';

/** Finish any interrupted delivery before preparing a newer deployment. */
export async function deliverDeployment(deployed, send, { cwd = process.cwd(), migration = MIGRATION_SHA } = {}) {
  const git = (args, input) => execFileSync('git', args, { cwd, input, encoding: 'utf8' }).trim();
  const main = 'refs/remotes/origin/main';
  const checkMain = sha => {
    if (!/^[0-9a-f]{40}$/.test(sha) || git(['merge-base', sha, main]) !== sha) {
      throw new Error(`Discord delivery commit is missing from main: ${sha}`);
    }
  };
  checkMain(deployed);
  let stateCommit = git(['branch', '--remotes', '--list', `origin/${STATE_BRANCH}`, '--format=%(objectname)']);
  const state = stateCommit
    ? JSON.parse(git(['show', `${stateCommit}:delivery.json`]))
    : { announced: migration, pending: null };
  checkMain(state.announced);
  if (state.pending !== null) {
    checkMain(state.pending);
    if (git(['merge-base', state.announced, state.pending]) !== state.announced) {
      throw new Error('The pending deployment does not follow the last announced deployment.');
    }
  }

  // This branch contains only delivery.json. A regular fast-forward push
  // refuses a conflicting update before its sender can post to Discord.
  const persist = (announced, pending) => {
    const blob = git(['hash-object', '-w', '--stdin'], JSON.stringify({ announced, pending }, null, 2) + '\n');
    const tree = git(['mktree'], `100644 blob ${blob}\tdelivery.json\n`);
    const parent = stateCommit ? ['-p', stateCommit] : [];
    const message = pending ? `Prepare Discord summary for ${pending}` : `Confirm Discord summary through ${announced}`;
    const next = git([
      '-c', 'user.name=github-actions[bot]', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com',
      'commit-tree', tree, ...parent, '-m', message,
    ]);
    git(['push', 'origin', `${next}:refs/heads/${STATE_BRANCH}`]);
    stateCommit = next;
    state.announced = announced;
    state.pending = pending;
  };

  const finishPending = async () => {
    await send(state.announced, state.pending);
    persist(state.pending, null);
  };
  if (state.pending !== null) await finishPending();
  const common = git(['merge-base', deployed, state.announced]);
  if (common === deployed) {
    if (!stateCommit) persist(state.announced, null);
    console.log(`Deployment ${deployed} is already covered by ${state.announced}.`);
    return;
  }
  if (common !== state.announced) {
    throw new Error('The deployment does not follow the last announced deployment.');
  }
  persist(state.announced, deployed);
  await finishPending();
}
