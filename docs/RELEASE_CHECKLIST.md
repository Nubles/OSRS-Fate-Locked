# Web release verification checklist

Use this checklist for every reviewed web-app release. It is the detailed
handoff referenced by the roadmap; live OSRS Wiki maintenance remains a
separate operation.

## Local release gate

1. If dependency metadata changed, use the committed lockfile to prove a clean
   install:

   ```powershell
   npm ci --no-audit --no-fund
   ```

   CI runs on Node.js 22. Use Node.js 22 when reproducing the runner exactly,
   and review any dependency-metadata diff before continuing. A registry or
   network failure is not a reason to rewrite the lockfile.

2. For every player-facing change, add a newest-first entry to
   `data/changelog.ts`, then run `npm run changelog:verify`. Tests,
   documentation, workflows, and maintainer-only scripts are exempt when they
   are the only files changed. Write it the way the comment at the top of
   `data/changelog.ts` says: a short sentence-case title, one plain line per
   bullet, no backstory, six bullets at most. The app keeps every entry in
   What's New. When a Pages deployment adds entries, the tracker sends one
   summary to Discord's #updates channel. Publishing a GitHub Release for the
   same update requires no separate announcement. The
   `automation/discord-delivery` branch records the last confirmed deployment.
   If delivery is interrupted, rerun the announcement job. It resumes the
   pending summary before handling newer releases. `data/changelog.test.ts`
   checks the limits on entries dated from 10 October 2026.
3. Run the full test suite.
4. Run the TypeScript check.
5. Run deterministic content verification.
6. Build with the production repository base when reproducing GitHub Pages
   exactly.

   ```powershell
   npm run changelog:verify
   npm test
   npx tsc --noEmit
   npm run content:verify
   $env:VITE_BASE='/OSRS-Fate-Locked/'
   npm run build
   ```

7. Review whitespace, generated data, scope, and secrets before pushing:

   - Run `git diff --check`.
   - Review the generated-data diff and confirm that generated data was updated
     through its committed source snapshot and generator, never by hand.
   - Confirm the change contains only the intended project scope.
   - Check that no save data, tokens, credentials, webhooks, or environment
     dumps are present.

8. Push the branch and wait for the actual GitHub checks named `CI / quality`
   and `CI / tests (1/3)`, `(2/3)` and `(3/3)` to finish successfully. The
   tests run in three groups side by side; `quality` runs every other gate. A
   local green run does not replace those results.
9. After the workflow first appears on GitHub, a repository maintainer manually
   enables branch protection and requires `CI / quality` and the three
   `CI / tests` checks before merge. This
   project change does not alter repository settings automatically.

## Content command boundaries

`content:verify` is the offline, deterministic, read-only release gate. It
validates committed data and generated output without contacting the Wiki or
changing the worktree.

`content:check` is the network-backed freshness inspection. It can contact the
live OSRS Wiki and update `docs/SYNC_STATUS.md`, so it is explicit maintenance
work and is not a required release gate. Source refreshes and `content:sync`,
`diary:sync`, or `ca:sync` also remain separate, reviewed maintenance
operations.

## Deployment protection

The Pages workflow accepts pushes to main only and exposes no manual dispatch.
Workflow-level permissions are read-only; Pages and OIDC write permissions are
scoped to the deploy job. The tests run in three groups side by side with the
build job, which uploads the artifact only after install, type checking,
deterministic content verification, and build succeed. The deploy job depends
on every test group and that gated build job, so nothing goes live unless all of
them pass.
