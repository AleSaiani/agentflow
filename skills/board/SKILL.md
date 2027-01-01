---
name: board
description: Show an Agent Flow workspace overview with active runs, progress, costs and suggested checks. Use inspect for details of one run.
allowed-tools: Bash, Read
argument-hint: '[--json] [--no-failed]'
disable-model-invocation: false
---

# /agentflow:board

> Follow [host instructions](../HOSTS.md) once per session.

Surface the workspace's current state in one screen. Read-only, no mutation.

```bash
node "${CLAUDE_PLUGIN_ROOT}/dist/inspect.js" board [--json] [--no-failed]
```

## What it shows

- **Counts**: `N active, M done, K failed`
- **Cumulative cost**: total tokens + USD recorded across all runs
- **ACTIVE section**: every non-terminal run with its primitive-specific progress (e.g. `foreach: 12/30`, `pipe: 2/4 stages`, `iterate: 3/10 iters`), plus the parent run if it is a /agentflow:pipe child
- **CHECK BEFORE RESUMING** lists active claims and exhausted continuation caps. The JSON
  field `stuck` includes in-progress work even while workers are active. Check workers,
  worktrees and existing results before retrying anything.
- **FAILED section** (top 5; suppress with `--no-failed`): runs that ended in `failed` status, with error preview
- **Suggested next actions**: concrete commands the user can run — `pipe drive`, `inspect tree`, `state/foreach.js list <id> --status in_progress`, etc.

## Typical usage

After reopening the workspace in either host, request the board.

```
user: /agentflow:board
assistant: (calls the CLI, surfaces the output)
```

Board only reports state. An enabled Stop hook may request another turn for eligible work
in the owning session. Check pauses, ownership and caps before continuing.

## Important rules

- **Read-only**: never mutates state.
- **To ACT on what board shows, use `/agentflow:runs`** — the writable sibling: pause/resume one job or the whole engine, set priority (queue order), delete a run, or `clean` up finished ones. Board reports; `runs` controls.
- **Different from `/agentflow:inspect runs`**: `/agentflow:board` is for the "session start" overview with suggestions; `/agentflow:inspect runs` is the bare tabular listing. `/agentflow:board` is opinionated, `/agentflow:inspect` is plumbing.
- **Always safe to run**: no flags, no risk. Use it freely.
