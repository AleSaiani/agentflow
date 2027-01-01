---
name: until
user-invocable: false
description: Run a stage at least once, then repeat until a condition succeeds. Use while to test before the first iteration.
allowed-tools: Bash, Read, Agent
argument-hint: --stage "<bash>" --stop "<bash predicate>" [--max-iterations N]
---

# /agentflow:until — do…until loop

> Follow [host instructions](../HOSTS.md) once per session.

Engine: `iterate`. `until` mode: the stop predicate exits **0 when satisfied** → stop.

## Init

```bash
node "${CLAUDE_PLUGIN_ROOT}/dist/state/iterate.js" init <run-id> \
  --stage "<body command>" \
  --stop  "<predicate command>" \
  [--max-iterations <N>] [--no-convergence-check]
```

`--stage` and `--stop` take plain bash commands (`--mode` defaults to `until` here). The predicate
exits **0 when satisfied** → stop.

## Drive (one iteration per turn)

```bash
node "${CLAUDE_PLUGIN_ROOT}/dist/state/iterate.js" run-iteration <run-id>
```

Order per iteration: **run the stage, then check the predicate.** `action: "continue"` → follow the
[host continuation rules](../HOSTS.md). `action: "stop"` → surface the result. `reason` is one of
`predicate_satisfied | max_iterations | convergence | stage_failed | killed`. The predicate sees
`ITER_OUTPUT_PATH` (this iteration's stdout) and `ITER_PREV_OUTPUT_PATH`.
