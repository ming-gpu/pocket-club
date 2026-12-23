# Agent Instructions

## Roles

- Hermes acts only as supervisor: keep its involvement brief, review the outcome, and report to the user. Hermes must delegate repository changes and the full release workflow to OpenCode, and must not take over routine Git, testing, or deployment work.
- OpenCode owns repository changes and the full release workflow when a project change is requested. Do not hand routine work back to Hermes. If a required step is blocked, stop, report the exact blocker and current status, and let Hermes review and report the outcome.

## Required repository workflow

For every task that changes this repository, OpenCode performs the following by default, without waiting for a separate publish request:

1. Before editing, fetch and fast-forward the current branch from `origin` (`git pull --ff-only`). If the working tree has user changes, preserve them; never discard or overwrite them to make the pull work. If histories diverge or conflicts occur, stop and resolve safely before proceeding.
2. Make the requested changes, run the relevant automated tests, and inspect `git diff --check` and the final diff.
3. Commit the verified changes, then push the current branch to `origin`.
4. Deploy the pushed changes to the project's live site using its configured deployment mechanism. Normal pushes to `origin main` automatically trigger GitHub Pages deployment; verify the Actions run for the pushed commit SHA succeeds, then fetch the live site to confirm the new content is served (and the updated app version for app changes). If deployment is not automatic, use the configured deployment method.
5. Do not claim a push or deployment succeeded without verifying it. Report any blocker and exact status (local changes, committed, pushed, deployment pending/failed/live).
6. Tell the user the app version after any app changes. Do not bump version for documentation-only changes unless requested.

A user request for local-only changes or no publishing overrides the default deploy-and-verify workflow; in that case, do not push or deploy.

## Safeguards

Do not commit secrets, credentials, or unrelated user changes. Never force-push or overwrite remote history without explicit direction.
