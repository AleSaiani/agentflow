# Concepts

The mental model behind Agent Flow. Read [getting-started.md](getting-started.md) first if you want to see
it run before you read about it.

## Runs are state on disk

The host can guide a code change inline with [develop](reference.md#development-recipes).
A preview or inline review needs no durable run. For a batch, [backlog](reference.md#backlog)
can pass approved groups to `foreach`. [Parallel](production.md#parallel-development) checks
whether groups can safely use separate worktrees. It leaves creation and execution to Git and
the host.

A stateful run keeps a checkpoint under `.agentflow/<cmd>/<run-id>/state.json` in the workspace.
One coordinator should drive each run. Workers return results to that coordinator. A shared
[queue](reference.md#queue--shared-work-queue-many-workers) uses separate item files with
guarded claims. A checkpoint cannot roll back a file edit or a tracker update. Inspect the
actual work before resuming.

[Memory](reference.md#memory) stores selected decisions and evidence separately from run state.
Linked files that changed or disappeared need a fresh check. Project notes survive run cleanup.
Run notes belong to one execution, even if a later execution reuses the same ID.

## The Stop hook is the continuity engine

At turn end, an enabled Stop hook can ask Claude Code or Codex for another turn. It checks
the root job's session, pause state, remaining work and continuation budget. Nested agents
cannot spend the parent session's continuation. Jobs created without a session ID retain
workspace-wide eligibility. No work runs while the host is closed.

A new session can inspect a job without becoming its owner. See [session transfer](reference.md#session-ownership-and-waits)
for `resume --here` and [recovery](production.md#recover-an-interrupted-batch) before retrying.

With transcript hooks enabled, `PreCompact` and `SessionEnd` can copy a raw transcript to
`.agentflow/chat/<session>.jsonl` and render a best-effort Markdown view from Claude or Codex
messages. Raw files may contain sensitive tool data. Keep `.agentflow/` private and excluded
from version control. The hooks write only if that directory exists and retain five sessions
by default (override with `AGENTFLOW_CHAT_KEEP`). Engine-spawned child sessions skip both
continuation and snapshots.

## The determinism boundary

Agent Flow is deterministic where it matters and fuzzy only where it must be:

- **Deterministic predicates** — control flow (a `while` stop condition, a pipe stage's `when` guard)
  is a bash command judged by exit code. Code decides.
- **LLM judgment** — when a decision is genuinely fuzzy ("did the review find a security issue?"),
  make it a *step* whose **structured output** (a bool/enum field) feeds a deterministic predicate.

The rule: **the LLM produces structured data; branching is always evaluated by code — never on free
text.** That's what lets you call the engine "deterministic" with a straight face.

## Primitives

The vocabulary is the functional-programming triad plus partition and loop:

| Primitive | Role |
|---|---|
| **enumerate** | *unfold* (1→N): generate a list of items from a spec (LLM or deterministic) |
| **foreach** | *map* (N→N): apply one operation to each item — main-thread or parallel subagents |
| **reduce** | *fold* (N→1): collapse N inputs into one digest via a single agent |
| **group** | partition items into K groups (deterministic methods, or one LLM-classify pass) |
| **iterate** | repeat a stage; surfaced as `repeat` (count), `until` (do…until), `while` (while…do); hard cap + convergence + kill switch |
| **pipe** | compose the above into an ordered pipeline; holds no loop/map/fold of its own |

`enumerate` and `group` produce an items.json that `foreach` (map) and `group` consume; `reduce`
collapses; `iterate` loops. `pipe` composes them — loops inside a pipeline come from using `iterate`
(or a `repeat`/`until`/`while` stage) as a step. **`create-workflow`** authors a reusable workflow-file from
these; **`run-workflow`** executes one (with `--dry-run`/`plan` to preview).

The per-item **operation** is a prompt (the instructions); model and subagent are optional, and
`foreach` can process items inline in the main thread (`--execution main-thread`) instead of fanning
out to subagents.

## The workflow layer

- **Source** produces the `Item[]` a run operates on: `inline` | `file` | `run` (another run's
  output) | `checkbox` (a markdown checklist) | `folder` (a file kanban — `todo/`/`in-progress/`/`done/`).
  **View** projects authoritative state back onto a human artifact (toggling checklist boxes, moving
  kanban files). New sources slot in without touching the primitives.
- **Conditional steps** — a pipe stage may carry a `when` guard: a bash predicate run before the
  stage. Exit 0 runs it; non-zero marks it `skipped`. This is "do only if".
- **Workflow-files** — a declarative JSON `WorkflowSpec` (`{name, config, stages[]}`) compiles 1:1
  into a pipe's `stages[]`. No new engine — it's a reusable, versionable front-end for `pipe init`.
  Stages wire to each other with templates: `{{stages.<name>.result_pointer}}`, `{{run.dir}}`, etc.
- **Branching (fork)** — a stage's `next` edge routes the flow: a stage name/index jumps there, or an
  array of `{ when: <bash predicate>, goto: <stage> }` rules takes the first match (a rule with no
  `when` is the default). Forward jumps skip the not-taken branch. Loops/back-edges stay the domain of
  the loop engine (`repeat`/`until`/`while`); a full parallel fork-join DAG is a later release.

## `pipe drive`

`drive` is the autonomous workhorse: it loops `tick` and executes every action that does **not** need
an LLM — bash stages, json stages, and deterministic `group` stages — stopping only when the next
action is a genuine agent dispatch (an `enumerate`/`reduce` loop, or `group --method llm-classify`).
It returns exactly what the host must do next, so a multi-stage pipeline collapses from dozens of tool
calls to a handful.

## Budget & inspection

Every run logs a budget (tokens, agent dispatches, USD estimate). `/agentflow:inspect budget <run-id>`
aggregates cost across a run and its children; `/agentflow:board` is the session-start dashboard (active
runs, blockers, cumulative cost, suggested next actions). `/agentflow:inspect` never mutates state.

## Recipes (layer 3)

A *recipe* like `audit` is a thin shell over `pipe` plus a shipped workflow-file — it adds no new
primitive, it just wires existing ones. It's the pattern for packaging a reusable, opinionated
workflow as a single command.
