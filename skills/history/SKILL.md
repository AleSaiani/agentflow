---
name: history
user-invocable: false
description: Show a chronological history of Agent Flow runs, including completed and failed work. Use board for current activity.
allowed-tools: Bash, Read
argument-hint: '[--limit N] [--cmd enumerate|foreach|group|iterate|reduce|pipe] [--json]'
disable-model-invocation: false
---

# /agentflow:history

> Follow [host instructions](../HOSTS.md) once per session.

> **Make it visible:** this is read-only; just run it and surface the table.

A time-ordered log of every run on disk (newest first). The history *is* the run state — there's no
separate logfile; each run records its own timestamps and budget.

```bash
node "${CLAUDE_PLUGIN_ROOT}/dist/inspect.js" history [--limit N] [--cmd <name>] [--json]
```

Columns: `UPDATED_AT · CMD · RUN_ID · STATUS · AGENTS · USD$`. Defaults to the 20 most recent;
`--limit 0` for all, `--cmd` to filter to one primitive, `--json` for structured output.

Related: `/agentflow:board` (active runs + blockers + suggested next action), `/agentflow:inspect show <id>`
(one run's detail), `/agentflow:inspect timeline <id>` (a single run's event log).
