---
name: run-workflow
description: Execute or preview an existing Agent Flow workflow by name, WORKFLOW.md or JSON path. Preview with --dry-run. Use create-workflow to author a new definition.
allowed-tools: Bash, Read, Write, Agent
argument-hint: <WORKFLOW.md | workflow.json> [--param name=value ...] [--run-id NAME] [--dry-run]
---

# /agentflow:run-workflow — execute a workflow-file

> Follow [host instructions](../HOSTS.md) once per session.

A thin wrapper over `/agentflow:pipe`: it inits from a workflow-file and drives. The workflow-file is
typically `workflows/<name>/WORKFLOW.md` — a self-contained folder whose `bash` stages call sibling
scripts via `{{workflow.dir}}`, so it runs unchanged wherever the folder is. Pick a stable `<run-id>`
(default: derive from the workflow name) so re-runs resume.

**Resolving a bare name.** If the user names a workflow without a path (e.g. "run pr-review"), resolve it:
a workspace `./workflows/<name>/WORKFLOW.md` wins; otherwise the **shipped** one at
`${CLAUDE_PLUGIN_ROOT}/workflows/<name>/WORKFLOW.md`. `/agentflow:workflows` lists both (local + shipped)
with origin, stage count, and params — use it to discover the name.

## Preview only (`--dry-run`)

For a preview, run only this command and stop. Never call `init`, `drive` or `tick` for a preview.

```bash
node "${CLAUDE_PLUGIN_ROOT}/dist/state/pipe.js" plan <run-id> --workflow <workflow.md> [--param name=value ...]
```

Show the stage order, commands, init_args and guards. Forward references remain literal until execution.
This validates the workflow in memory, leaving no run for the Stop hook to resume.

## 1. Init the pipe for execution

For a resume, inspect the saved workflow, parameters and current stage. If they match,
skip init and continue at Step 2. Resolve mismatches before proceeding. Never force a resume.

```bash
node "${CLAUDE_PLUGIN_ROOT}/dist/state/pipe.js" init <run-id> --workflow <workflow.md> \
  [--param name=value ...] [--force]
```

`init` runs preflight validation on every primitive stage (catches bad flags before anything runs).
If the workflow declares `params`, pass each with `--param name=value` (a **required** param with no
value aborts init; declared defaults apply otherwise). Map the user's natural-language inputs to the
right params — e.g. *"audit src for bugs"* → `--param target=src`.

## 2. Drive to completion

```bash
node "${CLAUDE_PLUGIN_ROOT}/dist/state/pipe.js" drive <run-id>
```

Loop on the JSON result:
- `action: "needs_agent"` → init the child, `start-primitive-child`, run the dispatch per the child's
  SKILL.md (`/agentflow:foreach`, `/agentflow:reduce`, `/agentflow:enumerate`, `/agentflow:step`, or `/agentflow:group --method llm-classify`),
  then call `drive` again.
- `action: "needs_approval"` → a human-approval gate. **Stop and ask the user** with `AskUserQuestion`
  (use the returned `prompt`). If approved: `node "${CLAUDE_PLUGIN_ROOT}/dist/state/pipe.js" approve <run-id>`
  then `drive` again. If rejected: `… pipe.js fail <run-id> --error "rejected at <stage>"`.
- `action: "done"` → surface `result_pointer`.
- `action: "failed"` → surface the error.

## 3. Show progress every turn (so "where are we" is always clear)

A long workflow runs across many resumes; the user must always be able to see the position at a glance.
**At the start of each turn (and on every resume), run and show the progress block:**

```bash
node "${CLAUDE_PLUGIN_ROOT}/dist/state/pipe.js" progress <run-id>
```

It prints one compact view: overall `N/total` stages + %, the **current phase** and (for a foreach/group
stage) its **item progress** with a bar, the cumulative **scale** (agents · $ · resume k/max), and the
**next** stages. Echo it verbatim — don't paraphrase the numbers. Example mid-run:

```
my-run  ▸ 20%  (2/10 stages)
  ██░░░░░░░░  stage 3/10 · review (foreach) · in_progress
  └─ this phase: 1180/2411 done · 12 running   █████░░░░░
  scale: 84 agents · ~$77.40 · resume 7/60
  next: review → module-quality → build-group-input → …
```

This makes both the **phase** ("which of N stages") and the **within-phase countdown** ("X/Y items")
visible together — not just one or the other. `progress --json` is available for tooling.

When enabled and trusted, the Stop hook resumes an in-flight run across turns — lead each resumed turn with the
progress block above.

**On long, many-turn runs, surface the dashboard periodically** (not only at the end):
`node "${CLAUDE_PLUGIN_ROOT}/dist/inspect.js" board` shows what's in flight + the cumulative + per-run cost
(active rows now show `~$N`). Don't make the user discover a runaway cost only when it finishes.
