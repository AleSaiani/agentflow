---
name: workflows
description: List local and bundled Agent Flow workflow definitions with their paths and parameters. Use history for past executions.
allowed-tools: Bash, Read
argument-hint: [--json]
disable-model-invocation: false
---

# /agentflow:workflows

> Follow [host instructions](../HOSTS.md) once per session.

> **Make it visible:** this is read-only; just run it and surface the list.

Lists every workflow under `<workspace>/workflows/` — a folder with a `WORKFLOW.md` (human-authored)
and/or a `workflow.json` (compiled spec), or a bare `workflows/<name>.json`.

```bash
node "${CLAUDE_PLUGIN_ROOT}/dist/inspect.js" workflows [--json]
```

For each: `name`, `format`, stage count, declared `params`, the path, and a one-line description —
read from `WORKFLOW.md` or `workflow.json` alike. Use it to find the right workflow + its params, then run it:

```bash
/agentflow:run-workflow workflows/<name>/WORKFLOW.md --param <name>=<value> …
```

Related: `/agentflow:create-workflow` (author a new workflow), `/agentflow:run-workflow` (execute one),
`/agentflow:board` (active runs).
