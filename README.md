<div align="center">

# Agent Flow

**Agent workflows that survive the session.** Durable and deterministic, described in plain English — run inside Claude Code or Codex, with zero runtime npm dependencies.

[![CI](https://github.com/AleSaiani/agentflow/actions/workflows/ci.yml/badge.svg)](https://github.com/AleSaiani/agentflow/actions/workflows/ci.yml)
[![version](https://img.shields.io/badge/version-1.0.0--beta.21-blue)](CHANGELOG.md)
[![license](https://img.shields.io/badge/license-Apache--2.0-green)](LICENSE)
[![Claude Code](https://img.shields.io/badge/Claude%20Code-plugin-8A2BE2)](https://code.claude.com/docs/en/plugins)
[![Codex](https://img.shields.io/badge/Codex-plugin-245a51)](docs/codex.md)
[![node](https://img.shields.io/badge/node-%E2%89%A522-339933)](https://nodejs.org)

[**Claude Code**](docs/getting-started.md) · [**Codex**](docs/codex.md) · [**Docs**](docs/) · [**Cookbook**](docs/cookbook.md)

</div>

---

## Start with the task

Agent Flow is a set of skills for Claude Code and Codex. Ask in plain language or select a
skill by name. A single code review can stay in the conversation. A batch that spans sessions
can save progress under `.agentflow/` in your workspace.

| What you want | Where to start |
|---|---|
| “Check that the plugin is installed. Can I use Codex as a second model?” | [doctor](docs/reference.md#doctor) checks local files and optional CLI logins. |
| “Plan three issues from Jira, GitHub or this checklist. Which fixes belong in one PR?” | [backlog](docs/reference.md#backlog) checks dependencies and keeps acceptance criteria per issue. |
| “Fix this bug and show the failing case first.” | [develop](docs/reference.md#development-recipes) also covers features, refactoring and read-only review. |
| “Can we work on these two groups in separate worktrees under D:/Worktrees?” | [parallel](docs/production.md#parallel-development) checks scope, paths and shared resources before editing. |
| “Hand off this run to my next session.” | [memory](docs/reference.md#memory) pairs a checkpoint with decisions, evidence and next steps. |
| “Run this same review every release.” | [create-workflow and run-workflow](docs/reference.md#authoring--running-workflows) save and execute a reusable plan. |

For example, ask “Take the next five eligible GitHub issues, group related fixes, work in
parallel where safe and stop before creating PRs.” The host should report selected and
blocked issues, checks for each change and what remains. To pick up an interrupted job,
ask “Continue where we left off.” See [how to resume](docs/reference.md#session-ownership-and-waits).

Try the [five-issue walkthrough](docs/cookbook.md#from-issues-to-a-handoff) without a tracker,
model call or branch creation. In Codex, select `agentflow:develop` or name it in your request.
The examples below use Claude Code's `/agentflow:…` notation.

## A reusable workflow

```text
You ▸ /agentflow:create-workflow "review every .cs file in src → group findings by area → one digest"

Agent Flow ▸ designed `code-review` (discover → review·foreach → group → digest·reduce). Run it?

You ▸ /agentflow:run-workflow workflows/code-review/WORKFLOW.md

Agent Flow ▸ stage 2/4 · review  ███████░░░  142/200 items · 3 agents · $0.38
             — context compaction —
             ▸ resumed from disk at item 143/200 …
             ✓ done · digest written to ./code-review-digest.md
```

## Quickstart

**Codex** users can follow the [local installation and verification steps](docs/codex.md).
For **Claude Code**, run these commands inside the host.

```shell
/plugin marketplace add AleSaiani/agentflow
/plugin install agentflow@agentflow
```

**Describe → build → run.** You say what you want; Agent Flow writes a **self-contained, movable folder**
— a human-readable `WORKFLOW.md` (frontmatter + one heading per stage, like a `SKILL.md`) plus any helper
script, referenced relatively so the folder runs anywhere:

```shell
/agentflow:create-workflow "review every .cs file in src → group findings by area → one digest"
/agentflow:run-workflow   workflows/code-review/WORKFLOW.md     # --dry-run to preview · --param k=v for inputs
```

```text
workflows/code-review/
  WORKFLOW.md       ← the steps, in readable markdown (read it, diff it, hand-edit it)
  discover.mjs      ← a helper script (called via {{workflow.dir}}, so the folder is portable)
```

**See the engine work in ~10 seconds — no LLM at all.** From a clone, drive a bundled all-deterministic
demo straight to `done`:

```shell
node dist/state/pipe.js init demo --workflow examples/workflows/demo.json
node dist/state/pipe.js drive demo          # → {"action":"done","steps_taken":5}
node dist/inspect.js board                  # the dashboard of all runs
```

That's the whole machine: a pipeline of stages, driven to completion, fully inspectable. The only thing
the LLM adds is the *work inside* the stages that need judgment. → Full walkthrough in
**[Getting started](docs/getting-started.md)**.

## How it works

```text
goal → WORKFLOW.md → run checkpoint → inspect and continue
```

- **Checkpoints** record progress in `.agentflow/<cmd>/<run-id>/state.json`. Inspect unfinished
  work and its side effects before retrying. Keep the workspace and its outputs together.
- **Continuation** requires an active host. An enabled Stop hook can request another turn for
  eligible work in the owning session. To move to another session, follow the
  [transfer instructions](docs/reference.md#session-ownership-and-waits).
- **Privacy** matters. Active transcript hooks can copy raw conversations and tool output to
  `.agentflow/chat/`. Keep the directory private and out of version control.
- **The determinism boundary.** The LLM produces *structured data*; **branching is always code over that
  data, never a judgment on free text**. A fuzzy decision ("did the review find a security issue?")
  becomes a step whose structured output (a bool/enum) a deterministic predicate reads.

→ The full mental model is in **[Concepts](docs/concepts.md)**.

## What you get

- **Durable & resumable** — inspect completed items and reconcile unfinished work after an interruption.
- **A programmatic vocabulary** — `enumerate` (unfold) · `foreach` (map) · `reduce` (fold) · `group`
  (partition) · `repeat`/`until`/`while` (loop) · `step` (one unit) — composed by `pipe`.
- **Workflows as readable markdown** — author `WORKFLOW.md`, parameterize with `params` + `--param`,
  branch with conditional `fork` routing, validate a step's structured output against a schema, and
  **nest sub-workflows**.
- **Any runtime for a step** — run a prompt inline, in a subagent, or **sessionlessly via `claude -p` /
  `codex exec`** — the basis for cross-model (adversarial/cooperative) conversations.
- **Scale safely** — split a list across terminals with `--shard`, or have many workers drain one
  **shared queue** (atomic claims and checked reassignment); coordinate instances via a **mailbox**.
- **Stay in control** — **cost caps** (`--max-usd`) pause a run; a `--stop-file` pauses on demand;
  `pipe progress` shows where you are; `board`/`history`/`inspect` show what's in flight and what it cost.
- **Reuse results without re-running** — `inspect results <run>` dumps a finished run's outputs
  (`--json` / `--checklist`) so you can transform an expensive run deterministically — e.g. turn 2,000
  review results into a `CHECKLIST.md` without one re-review.
- **Zero runtime dependencies** — TypeScript compiled to a committed `dist/`; Node builtins only; Apache-2.0.

## Scope and limits

The [parallel skill](skills/parallel/SKILL.md) guides the host through independent changes using
native agents and Git worktrees. It leaves branches, worktrees and cleanup under your control.
Progress depends on the active host and its hooks. The optional `notify` webhook can report completion.

## Examples

Described in plain language (left) → what Agent Flow runs (right). Full versions in the
**[Cookbook](docs/cookbook.md)**.

| You say | It runs |
|---|---|
| "Audit `src` for bugs and give me a report." | `/agentflow:run-workflow workflows/audit/WORKFLOW.md --param target=src --param glob="**/*.cs"` |
| "Draft every chapter of this outline." | `enumerate` outline → chapters · `foreach` draft each · `reduce` stitch |
| "Work through every task file in `tasks/`." | `/agentflow:foreach --folder tasks --prompt "Do the task in this file"` (file kanban) |
| "Keep fixing the build until it passes." | `/agentflow:until --stage "npm run build" --stop "npm run build"` |
| "Chew through this list from 3 terminals." | `/agentflow:queue --items work.json --prompt "…"` in each terminal |
| "Have a second model critique the draft, loop until solid." | two `/agentflow:step` (different `--model`) inside `/agentflow:until` |
| "Review the diff; only deploy if it's safe." | a `step` emits `{blocking}` → `fork` routes to `ship` or `fix` |
| "Audit `src`, but stop if it passes $5." | `/agentflow:run-workflow workflows/audit/WORKFLOW.md --param target=src --max-usd 5` (pauses at the cap) |
| "Turn that finished review into a to-do list — don't re-run it." | `inspect results <run> --checklist > CHECKLIST.md` → `/agentflow:checklist` |

## Commands

You only type a handful — describe what you want and Agent Flow wires the rest. The low-level primitives
are **building blocks** the engine composes for you, kept out of the `/` menu so it stays focused.

**Front door** — what you actually type (the `/agentflow:` menu):

| Command | What it does |
|---|---|
| `develop` | [Apply a bugfix, feature, refactor or read-only review recipe](docs/reference.md#development-recipes) |
| `parallel` | [Plan independent edits, use native worktrees and verify results together](docs/production.md#parallel-development) |
| `backlog` | [Triage local tasks, GitHub Issues or Jira and group related issues for one PR](docs/reference.md#backlog) |
| `memory` | [Remember decisions, recall evidence and hand off a run](docs/reference.md#memory) |
| `doctor` | Check bundled files, host session detection, Bash and optional CLI login status |
| `do` | Describe a one-off deterministic operation → designs + runs an inline pipeline, then offers to promote it to a saved workflow |
| `how` | Help desk: "how do I … with Agent Flow?" → the right command + a copy-paste recipe (read-only) |
| `create-workflow` | Author a reusable `WORKFLOW.md` (validates + previews) |
| `run-workflow` | Run a workflow end to end (`--dry-run`, `--param k=v`); echoes a progress block each turn |
| `checklist` | Run a repeatable `- [ ]` to-do list — tick items, write back, resume only the open ones |
| `workflows` · `board` · `inspect` | Observe: workflow catalog · live dashboard · a run's detail/tree/budget — plus `inspect results <run>` (reuse a finished run) and `pipe progress <run>` (where you are) |
| `runs` | Control: list jobs in scheduling order, pause/resume one job or the whole engine, set priority, delete or clean up finished runs |

**Building blocks** — composed by the engine, hidden from the `/` menu (`user-invocable: false`) but
still scriptable via their CLIs: the FP vocabulary `enumerate` · `foreach` · `reduce` · `group` ·
`repeat`/`until`/`while` · `step` · `pipe`, plus `queue` (shared queue), `mailbox` (directed
cross-instance messages), `notify` (webhook/desktop), `history`. Sources are pluggable everywhere — a
folder, a markdown checklist (`- [ ] task {model:opus}`), a JSON list, or another run's output.

**Shipped workflows** — ready-to-run recipes under `workflows/`: **`pr-review`** (adaptive, diff-scoped
code review), **`remediate`** (fix every finding → loop until green), **`knowledge-build`** (repo →
structured md docs, bootstrap/update), `audit` (whole-tree review → digest), `gdpr-domain`/`gdpr-repo`,
`security-domain`/`security-repo`/`security-pack`, **`email-auth`** (SPF/DMARC/DKIM posture),
`release-gate`. List them with `/agentflow:workflows` (local **and** shipped, with stage count + params);
run one with `/agentflow:run-workflow <name>`.

## Controlling & reusing a run

Once a run is going (or finished) you stay in command — all on durable state, so nothing is lost or
redone:

- **Choose how it executes** — `--concurrency N` / `--chunk-size M` (parallelism and agent count are
  separate knobs), `--serial`, or `--execution main-thread` for small lists.
- **Steer it live** — create the `--stop-file` to pause at the next chunk (delete to resume); `--max-usd`
  pauses at a cost cap; `Esc` interrupts and the state is on disk. `pipe progress <run>` shows stage %,
  the current phase + item countdown, cumulative agents/$, and what's next.
- **Run many, in order** — when several jobs are in flight, `runs` shows the queue (priority, then
  oldest-first) and lets you steer it: `runs pause`/`resume` is the global stop button, `runs stop <id>`
  pauses just one job, `runs priority <id> N` bumps it up. `runs clean` GCs finished runs so the workspace
  stays tidy. (Pausing is non-destructive — state is kept and the run picks up where it left off.)
- **Reuse a finished run without re-running** — every result is persisted; `inspect results <run> --json`
  (or `--checklist`) operates on the saved items deterministically, so nothing is dropped.

→ Full recipes in the **[Cookbook](docs/cookbook.md)**.

## Documentation

| Page | What it covers |
|---|---|
| **[Getting started](docs/getting-started.md)** | Install · see the engine work in ~10s (no LLM) · your first real run |
| **[Codex quickstart](docs/codex.md)** | Local marketplace setup, optional runtimes, hook trust and manual continuation |
| **[Concepts](docs/concepts.md)** | The mental model: runs as state on disk, the Stop hook, the determinism boundary, the workflow layer |
| **[Cookbook](docs/cookbook.md)** | Real scenarios: one command → full workflow → operating at scale → composing operators |
| **[Reference](docs/reference.md)** | Every command, flag, and CLI subcommand · the WORKFLOW.md schema · sources & views |
| **[Production](docs/production.md)** | Running it for real: resilience, cost caps, approval gates, secrets/env, concurrency, audit |
| **[Beta testing](docs/beta-test.md)** | A graded protocol to verify the promises live (cross-turn resume, compaction) |

New here? Read **Getting started**, skim **Concepts**, then keep the **Cookbook** open and copy from it.

## Install & requirements

For Codex, follow the [Codex quickstart](docs/codex.md). For Claude Code, use the commands below.

```shell
# inside Claude Code
/plugin marketplace add AleSaiani/agentflow
/plugin install agentflow@agentflow
```

Local development (point Claude Code at a clone):

```shell
git clone https://github.com/AleSaiani/agentflow && cd agentflow
npm install && npm run build
claude --plugin-dir .
```

> Requires **Node ≥ 22** and **Git Bash** (shell stages run under bash for POSIX semantics on every OS).
> On Windows, Agent Flow auto-prefers Git Bash and **skips the WSL/Store `bash.exe`** (`System32`); set
> `$AGENTFLOW_BASH` to point at a specific bash if needed.

## Contributing

Issues and PRs are welcome — see **[CONTRIBUTING.md](CONTRIBUTING.md)** for dev setup (`npm install &&
npm run build && npm test`) and the PR workflow. Security reports go through the
**[security policy](SECURITY.md)**, not public issues. Commits follow
[Conventional Commits](https://www.conventionalcommits.org/).

## Status

`1.0.0-beta.21` · [Release notes](CHANGELOG.md). Run `npm test` (176 tests) from a development checkout
for engine, simulated hook and documentation checks. Before adopting the plugin, verify
[continuation in a disposable session](docs/beta-test.md) on your host.

## License

[Apache-2.0](LICENSE) © 2026 Alessandro Saiani
