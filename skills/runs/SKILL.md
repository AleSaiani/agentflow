---
name: runs
description: Resume interrupted Agent Flow work, pause or transfer a job, change priority or clean up completed runs. Use board for a read-only overview.
allowed-tools: Bash, Read
argument-hint: '[list|stop|resume|pause|rm|clean|priority] [<run-id>] [flags]'
disable-model-invocation: false
---

# /agentflow:runs — the run control panel

> Follow [host instructions](../HOSTS.md) once per session.

A **job** is a run launched directly (a workflow/`pipe`, a `do`, or a standalone primitive). A `pipe`'s
sub-runs (its stages) belong to their parent and are managed with it — `runs` lists and controls jobs,
not internal sub-runs. All commands go through one CLI:

```bash
node "${CLAUDE_PLUGIN_ROOT}/dist/runs.js" <subcommand> [args]
```

## See what's running and in what order

```bash
node "${CLAUDE_PLUGIN_ROOT}/dist/runs.js" list            # active jobs, with queue position (#1 next)
node "${CLAUDE_PLUGIN_ROOT}/dist/runs.js" list --all       # include finished/failed jobs
node "${CLAUDE_PLUGIN_ROOT}/dist/runs.js" list --json      # machine-readable
```

The `POS` column orders jobs by priority, then age. The Stop hook can skip a job
because of ownership, pauses or limits. For a natural-language request to continue, identify
the matching root job, inspect its current child and resume the existing task. Never map
"continue" to a bare `runs resume` unless the user specifically wants global continuation.

## Two independent pause levels

| Scope | Pause | Resume | What it does |
|---|---|---|---|
| **Whole engine** | `runs pause` | `runs resume` | Creates/removes `.agentflow/PAUSED`. The Stop hook stops auto-resuming **anything**. The global "stop button". |
| **One job** | `runs stop <id>` | `runs resume <id>` | Sets a `paused` flag on that job (and its subtree). Other jobs keep advancing. |

```bash
node "${CLAUDE_PLUGIN_ROOT}/dist/runs.js" pause            # freeze everything
node "${CLAUDE_PLUGIN_ROOT}/dist/runs.js" resume           # unfreeze (no id == global)
node "${CLAUDE_PLUGIN_ROOT}/dist/runs.js" stop  my-run     # pause just this job
node "${CLAUDE_PLUGIN_ROOT}/dist/runs.js" resume my-run    # resume without changing ownership
node "${CLAUDE_PLUGIN_ROOT}/dist/runs.js" resume my-run --here  # transfer to this session
```

Use `--here` only for an explicitly requested takeover of a root job after its old driver stops.
Read the [handoff](../memory/SKILL.md) first. A global pause continues to apply.

Pausing is **non-destructive** — state is preserved; the run resumes exactly where it left off. Prefer
`stop`/`pause` over `rm` whenever the user just wants something to *stop happening*.

## Reorder the queue

```bash
node "${CLAUDE_PLUGIN_ROOT}/dist/runs.js" priority my-run 10   # higher number = scheduled sooner (default 0)
```

## Delete and garbage-collect (destructive — confirm first)

```bash
node "${CLAUDE_PLUGIN_ROOT}/dist/runs.js" rm my-run            # delete this run + its subtree
node "${CLAUDE_PLUGIN_ROOT}/dist/runs.js" clean                # remove COMPLETED runs (default)
node "${CLAUDE_PLUGIN_ROOT}/dist/runs.js" clean --failed       # also remove failed
node "${CLAUDE_PLUGIN_ROOT}/dist/runs.js" clean --all          # done + failed + aborted
node "${CLAUDE_PLUGIN_ROOT}/dist/runs.js" clean --older-than 7d --dry-run   # preview first (30m|24h|7d|2w)
```

- **`rm`** refuses to delete a still-active job, or a child of a running pipe, **unless `--force`** — those
  are the cases that would break an in-flight pipeline.
- **`clean`** only ever touches **finished** top-level jobs (and their subtrees), so it can never remove a
  running job's children. Always offer `--dry-run` first when the user is unsure.

## Rules

- **Destructive ops need explicit intent.** `rm` and `clean` delete state on disk and cannot be undone.
  Confirm the target with the user (show `runs list --all` or a `--dry-run`) before deleting. Never `rm`
  an active run with `--force` unless the user explicitly asked to discard it.
- **Reach for pause, not delete**, when the goal is "stop it for now".
- **Read-only siblings**: `/agentflow:board` for the session-start dashboard with suggestions;
  `/agentflow:inspect tree <id>` to see a job's full child tree before removing it.
- Resolve an ambiguous id (same id under two primitives) with `<cmd>/<id>`, e.g. `pipe/my-run`.
