---
name: while
user-invocable: false
description: Check a condition before each iteration and run the stage only while it holds. Use until when the first iteration must run.
allowed-tools: Bash, Read, Agent
argument-hint: --stage "<bash>" --stop "<bash predicate>" --mode while [--max-iterations N]
---

# /agentflow:while — while…do loop (check-first)

> Follow [host instructions](../HOSTS.md) once per session.

Engine: `iterate` with `--check-first`. `while` mode: the predicate exits **0 while still true** →
keep running; non-zero → stop. Because the check runs first, the stage may execute zero times.

## Init

```bash
node "${CLAUDE_PLUGIN_ROOT}/dist/state/iterate.js" init <run-id> \
  --stage "<body command>" \
  --stop  "<predicate command>" \
  --mode while --check-first \
  [--max-iterations <N>] [--no-convergence-check]
```

`--stage` and `--stop` take plain bash commands. The predicate exits **0 while still true** →
keep running; non-zero → stop.

## Drive (one iteration per turn)

```bash
node "${CLAUDE_PLUGIN_ROOT}/dist/state/iterate.js" run-iteration <run-id>
```

Order per iteration: **check the predicate, then (if still true) run the stage.** `action: "stop"`
with `reason: "predicate_satisfied"` and `checked: "before"` means the guard turned false (loop
done). `action: "continue"` → follow the [host continuation rules](../HOSTS.md). The predicate sees
`ITER_PREV_OUTPUT_PATH` (the previous iteration's stdout; empty on the first check).
