---
name: repeat
user-invocable: false
description: Run a stage a fixed number of times. Use until or while for a condition instead of a count.
allowed-tools: Bash, Read, Agent
argument-hint: --times N --stage "<bash command>"
---

# /agentflow:repeat — fixed-count loop

> Follow [host instructions](../HOSTS.md) once per session.

Engine: `iterate` (runs show as `cmd: iterate` in `/agentflow:inspect`). A repeat is an iterate with a
never-satisfied predicate, so it terminates only at `--times`.

## Init

```bash
node "${CLAUDE_PLUGIN_ROOT}/dist/state/iterate.js" init <run-id> \
  --stage "<command to run each time>" \
  --times <N>
```

(`--stage` takes a plain bash command; pass a JSON object only if you need extra fields.)

## Drive (one iteration per turn)

```bash
node "${CLAUDE_PLUGIN_ROOT}/dist/state/iterate.js" run-iteration <run-id>
```

Inspect the JSON: `action: "continue"` → follow the [host continuation rules](../HOSTS.md).
`action: "stop"` with `reason: "max_iterations"` → the N runs are done, surface the result. Each
iteration's stdout is captured; `ITER_INDEX` (0-based) and `ITER_PREV_OUTPUT_PATH` are in the env.
Stop early any time with `iterate.js kill <run-id>`.
