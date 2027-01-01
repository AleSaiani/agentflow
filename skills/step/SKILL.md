---
name: step
user-invocable: false
description: Run one tracked prompt and capture its output inline, via a native agent or through an explicitly selected external CLI.
allowed-tools: Bash, Read, Write, Edit, Agent
argument-hint: --prompt "<text>" [--prompt-file <path>] --runtime main|subagent|claude-cli|codex-cli [--model …] [--subagent-type <name>] [--input <file>]
---

# /agentflow:step

> Follow [host instructions](../HOSTS.md) once per session.

> **Make it visible:** say in one line that you're running a step (id + runtime).

## 1. Init

```bash
node "${CLAUDE_PLUGIN_ROOT}/dist/state/step.js" init <id> \
  (--prompt "<text>" | --prompt-file <path>) --runtime <main|subagent|claude-cli|codex-cli> \
  [--model <…>] [--subagent-type <name>] [--input <file>] [--force]
```

## 2. Execute — branch on `config.runtime`

- **`claude-cli` / `codex-cli`** — the **engine runs it** sessionlessly; you don't dispatch anything:
  ```bash
  node "${CLAUDE_PLUGIN_ROOT}/dist/state/step.js" run <id>
  ```
  Read the JSON `status` even on exit code zero. On `failed`, report the error and stop.
  The engine sends the prompt and input on stdin. The timeout defaults to 30 minutes (`STEP_TIMEOUT_MS`).
  Binaries must be installed and logged in. Override with
  `$STEP_CLAUDE_BIN` / `$STEP_CODEX_BIN`. (Validate the exact flags against your installed CLIs.)
- **`subagent`** — dispatch **one** `Agent` (`subagent_type` + `model` from config) with the step's
  prompt (and `--input` file if any); tell it to return the result. Then record it:
  ```bash
  node "${CLAUDE_PLUGIN_ROOT}/dist/state/step.js" complete <id> --output "<agent result>"
  # or, if the agent wrote a file: ... complete <id> --output-path <file>
  ```
- **`main`** — do the work inline in this thread, then `complete <id> --output "<result>"`.

On failure: `node "${CLAUDE_PLUGIN_ROOT}/dist/state/step.js" fail <id> --error "…"`.

## 3. Result

`status <id>` reports `output_pointer` — a file holding the step's output, consumable by a later stage
(`{{stages.<name>.result_pointer}}` in a workflow) or a `/agentflow:reduce`.

## In a workflow (WORKFLOW.md)

A `## name · step` stage runs a step; bullets become flags:

```markdown
## critique · step
- runtime: claude-cli
- model: opus
- prompt: Critique the draft at {{stages.draft.result_pointer}}; list concrete weaknesses.
```

Two `step` stages with different `--model` inside a `repeat`/`until` loop give you a **cross-model
conversation** (model A proposes, model B critiques) — adversarial or cooperative — with the loop
predicate as the deterministic convergence check.
