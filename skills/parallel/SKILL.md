---
name: parallel
description: Plan or implement independent code changes in isolated Git worktrees. Respect directory and branch preferences. For tracker batches use the groups selected by backlog.
argument-hint: "<tasks or backlog groups> [--concurrency N] [--root <directory>] [--base <ref>] [--dry-run]"
---

# /agentflow:parallel

Read [host instructions](../HOSTS.md). The arguments above are skill preferences. Use the user's
wording directly. Git and the host provide isolation. One coordinator stays in the original checkout.

## Decide what can run together

1. Confirm the repository, current branch, dirty files, local instructions and existing worktrees.
   Use `git status --short --branch`, `git rev-parse --show-toplevel` and `git worktree list --porcelain`.
   Inspect the actual code and tests. For tracker work use [backlog](../backlog/SKILL.md) first.
   Keep every proposed PR group intact, including its issue IDs, criteria, limits and authorization.
2. For each task list prerequisites, intended reads and writes, generated outputs and checks. Compare
   every pair. Serialize a dependency, overlapping writes, a reader relying on another task's changes,
   shared migrations or exclusive test resources. Include lockfiles, generators and public APIs.
   Group related fixes when their acceptance and rollback boundaries agree. Defer uncertain cases.
3. Show the proposed wave with task IDs, boundaries, expected checks and deferred work with reasons.
   A planning request or `--dry-run` ends here, before any file, branch, run or worker is created.
   If isolation or delegation is unavailable or unauthorized, explain the constraint. Work serially
   when that satisfies the request. Never run multiple writers in the same checkout.

## Prepare one wave

Prefer the user's directory, branch and base choices, then repository conventions. For example,
`D:/Worktrees/atlas/run-7/parser` and `feature/parser`. Otherwise use native host isolation when
it meets the request, or propose a sibling directory and a unique branch per task. Check actual
write permissions. Never silently relocate a requested path. Validate a positive concurrency cap
and use the smaller of the requested limit and available capacity. Start with two if unspecified.

Resolve the agreed base to a commit with `git rev-parse --verify "<base>^{commit}"`. Uncommitted
changes in the main checkout are absent from this base. Hold work that needs them. For an authorized
new tree, validate the branch and resolved destination first. Use safe names selected by the
coordinator, never raw issue titles. Check for path traversal, occupied paths and existing refs.
Run these commands only when the host hasn't already provisioned the workspace.

```sh
git check-ref-format --branch "<branch>"
git worktree add -b "<branch>" "<absolute-path>" "<base-commit>"
git -C "<absolute-path>" status --short --branch
git -C "<absolute-path>" rev-parse HEAD
```

Check the branch, base and location against the plan. Never force checkout, stash user changes or
copy credentials. For an existing tree, verify the recorded path, repository, branch, owner and
base ancestry. Preserve local changes. If any mapping is uncertain, pause that task for review.

## Dispatch and resume

For short work use the host directly. For a durable wave, use one [foreach](../foreach/SKILL.md)
item per independent group. Record each approved ID, branch, absolute path, base commit, scope and
checks under its `data`. Keep the items file private. Use a distinct run ID per wave.

```sh
node "${CLAUDE_PLUGIN_ROOT}/dist/state/foreach.js" init <run> --items <file> --concurrency <N> --chunk-size 1 --prompt "Follow agentflow:parallel. <goal, limits and stop point>"
```

- Only the coordinator writes Agent Flow state. Run `foreach.js` from the plugin's `dist/state/`
  with the original checkout as cwd. Respect global and run pauses, budgets and deadlines. On a
  fresh wave use `claim <run> --count <free-slots>`. Never claim beyond available capacity.
- On resume use `list <run> --status in_progress` first. Compare saved paths with Git, active native
  workers and any results. Reconnect or continue the existing work. Never start a second worker
  for a live claim. If a tree is missing, preserve the claim and investigate before recreating it.
- Include the appropriate [development recipe](../develop/SKILL.md) for each coding task.
  Give each authorized native worker the absolute cwd, expected branch, issue criteria, relevant
  context, allowed writes, required tests and stop point. Have it verify its cwd and branch before
  editing. Stop on scope expansion or shared-resource contention. Return actual changed paths, checks,
  outcomes and blockers. Keep tracker writes with the coordinator. Use native waits.
- Inspect results before recording `complete <run> <item> --result '<JSON>'` or `fail`.
  Preserve per-issue outcomes and outstanding work. Use [memory](../memory/SKILL.md) for handoffs.

## Verify the combined result

Check every tree against its pinned base, including untracked files and both sides of renames.

```sh
git -C "<absolute-path>" diff --name-only --no-renames "<base-commit>"
git -C "<absolute-path>" ls-files --others --exclude-standard
git -C "<absolute-path>" status --short --branch
```

Compare actual paths with all scopes and recheck the current target branch. Investigate unexpected
overlaps. For committed tips, `git merge-tree --write-tree "<tip-a>" "<tip-b>"` can detect textual
conflicts without changing a checkout. It writes Git objects and excludes uncommitted changes.
A clean pairwise result alone cannot verify all changes together. When authorized, test the combined
changes in an isolated integration checkout using the repository's normal gates. Otherwise report
combined verification as pending. Report each task, path, branch, checks and unresolved conflicts.
Keep worktrees and branches intact. Commits, PRs, merges, publication and cleanup require their own
authorization.
