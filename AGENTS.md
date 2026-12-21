# Agent Instructions

## Required repository workflow

For every task that changes this repository:

1. Before editing, fetch and fast-forward the current branch from `origin` (`git pull --ff-only`). If the working tree has user changes, preserve them; never discard or overwrite them to make the pull work. If histories diverge or conflicts occur, stop and resolve safely before proceeding.
2. Make the requested changes, run the relevant automated tests, and inspect `git diff --check` and the final diff.
3. Commit the verified changes, then push the current branch to `origin`.
4. Deploy the pushed changes to the project's live site using its configured deployment mechanism. For GitHub Pages from `main`, pushing `main` triggers deployment; verify the Actions deployment status and fetch the live site to confirm the new content/version is served. If deployment is not automatic, use the configured deployment method.
5. Do not claim a push or deployment succeeded without verifying it. Report any blocker and exact status (local changes, committed, pushed, deployment pending/failed/live).
6. Tell the user the app version after any app changes. Do not bump version for documentation-only changes unless requested.

Do not commit secrets, credentials, or unrelated user changes. Never force-push or overwrite remote history without explicit direction.