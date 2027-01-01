# Reference

Use the skill picker in Codex or `/agentflow:<name>` in Claude Code. The host can run the
underlying CLI from the project directory. See [host instructions](../skills/HOSTS.md)
for plugin paths, shell syntax and delegation. Only stateful operations create runs.

- [Quick map](#quick-map)
- [The primitives](#the-primitives) — enumerate · foreach · reduce · group · loops · pipe
- [Authoring & running workflows](#authoring--running-workflows) — create-workflow · run-workflow
- [Inspecting](#inspecting) — inspect · board
- [Controlling runs](#controlling-runs) — runs (queue, pause, clean)
- [Workflow-file schema](#workflow-file-schema)
- [Sources & views](#sources--views)
- [Conventions](#conventions) — cross-turn, budget, cache, models

## Quick map

| Skill | Verb | One-liner |
|---|---|---|
| `doctor` | [diagnose](#doctor) | check the bundle, current host and optional external runtimes |
| `backlog` | [plan a batch](#backlog) | select ready issues and suggest PR groups |
| `develop` | [work on code](#development-recipes) | bugfix, feature, refactor or read-only review |
| `parallel` | [isolate edits](production.md#parallel-development) | plan independent groups and verify worktrees together |
| `memory` | [hand off](#memory) | remember and recall scoped decisions and evidence |
| `notify` | deliver | send an authorized webhook or desktop notification |
| `enumerate` | unfold 1→N | generate a list of items from a spec |
| `foreach` | map N→N | apply one operation to each item |
| `reduce` | fold N→1 | collapse many inputs into one digest |
| `group` | partition | split items into K groups by key |
| `repeat` / `until` / `while` | loop | run a stage by count / do…until / while…do |
| `pipe` | compose | run an ordered pipeline of stages |
| `queue` | shared queue | many workers drain one queue safely (atomic claims) |
| `step` | one unit | run ONE prompt once (inline / subagent / `claude -p` / `codex exec`); capture output |
| `mailbox` | outbox/inbox | directed messages between instances (atomic FIFO recv, no locks) |
| `checklist` | repeatable to-do | run a markdown `- [ ]` checklist, tick items, write back; resume only the open ones (sugar over `foreach --checkbox`) |
| `do` | one-off | describe a deterministic operation → designs + runs an inline pipe (throwaway), then offers to promote it to a saved workflow |
| `how` | help desk | "how do I … with Agent Flow?" → the right command + a copy-paste recipe, grounded in the docs (read-only) |
| `run-workflow` | execute | run a workflow-file end to end |
| `create-workflow` | author | build a reusable workflow-file |
| `inspect` / `board` / `history` / `workflows` | observe | read-only status, trees, budget, dashboard, time-ordered run log, and the authored-workflow catalog |
| `runs` | control | list jobs in scheduling order, pause/resume one job or the whole engine, set priority, delete / GC finished runs |
| `audit` | recipe | discover → review → partition → digest |

The engine CLIs are `node "${CLAUDE_PLUGIN_ROOT}/dist/state/<cmd>.js" <subcommand> <run-id> [flags]`
and `node "${CLAUDE_PLUGIN_ROOT}/dist/inspect.js" <subcommand>`. Loops (`repeat`/`until`/`while`)
share the `iterate.js` engine.

---

## The primitives

### `enumerate` — unfold (1 → N)

Generate a list of items from a higher-level spec (outline → chapters, feature → tasks). Produces an
`items.json` array consumed by `foreach` or `group`. The complement of `reduce`.

**Invoke:** `/agentflow:enumerate --prompt "<what list to produce>" [--input <source>]`

**CLI** (`dist/state/enumerate.js`):
- `init <id> --prompt "<instructions>" [--input <path>] [--model …] [--execution main-thread|subagent] [--max-auto-continues N] [--force] [--validate-only]`
- `start <id>` · `complete <id> --items-path <file>` (validates JSON array) · `fail <id> --error "…"`
- `status <id>` · `runs` · `increment-continues <id>` · `budget-add <id> [--tokens N] [--model …]`

**Output:** `result_pointer` → the items.json. Item shape: `{"id":"<slug>","data":{…}}`.

### `foreach` — map (N → N)

Apply one operation to every item, in parallel chunks across subagents **or** inline in the main
thread. The operation is a **prompt**; model and subagent are optional.

**Invoke:** `/agentflow:foreach (--items <json> | --checkbox <md> | --folder <dir> | --source <spec>) (--prompt "<operation>" | --prompt-file <path>) [--kind …] [--serial] [--carry] [--execution main-thread|subagent] [--cache]`

The operation is, primarily, a **`--prompt`** (the instructions applied per item) — or `--prompt-file
<path>` to read it from a file. `--model`, `--subagent-type` (which agent runs each item) and
`--execution main-thread` are optional knobs. **`--serial`** processes one item at a time in list
order (no fan-out); **`--carry`** implies serial and threads each item the previous item's output.
**`--shard k/N`** keeps only items at `index % N == k` (run N terminals with distinct run-ids to split
a list, no locks); **`--stop-file <path>`** pauses the run (and the Stop hook) while that file exists;
**`--max-usd N`** (`--max-tokens`, `--max-agents`) pauses the run once the recorded budget exceeds the cap.

**CLI** (`dist/state/foreach.js`):
- `init <id> (--items <path> | --checkbox <path> | --folder <dir> | --source <json>) (--prompt "…" | --prompt-file <path>) [--kind code-review|transformation|extraction|validation|audit] [--serial] [--carry] [--shard k/N] [--stop-file <path>] [--max-usd N] [--max-tokens N] [--max-agents N] [--cache] [--model …] [--concurrency N] [--chunk-size N|auto] [--max-retries N] [--execution main-thread|subagent] [--subagent-type …] [--force] [--validate-only]`
- `claim <id> --count N` · `claim-serial <id>` (next item in order + `prev_result` for `--carry`) · `complete <id> <item-id> [--claim-token <token>] [--result <json>]` · `fail <id> <item-id> [--claim-token <token>] [--error "…"] [--retry]`
- `complete-batch <id> --results <file>` (array of `{id, ok, result, error}`)
- `status <id>` · `list <id> [--status …] [--limit N]` · `reset <id> [--failed-to-pending] [--in-progress-to-pending]`
- `view <id> (--checkbox <path> | --folder <dir>)` (write-back: toggle checklist boxes / move kanban files to match status) · `runs` · `budget-add` · `increment-continues`

**Per-item overrides:** items may carry `task: {prompt, model, subagentType}`; dispatch resolves
`item.task?.X ?? config.X`. Checkbox annotations (`{model:opus, subagent:code-reviewer}`) populate it.

### `reduce` — fold (N → 1)

Collapse N inputs into one digest (markdown or JSON) via a single agent.

**Invoke:** `/agentflow:reduce --inputs <descriptors> --prompt "<synthesis instructions>" [--output-format markdown|json]`

**CLI** (`dist/state/reduce.js`):
- `init <id> --inputs <path> [--prompt "…"] [--model …] [--output-format markdown|json] [--force] [--validate-only]`
- `materialize <id> --out <file>` (resolves run/file/inline inputs into one file for the agent)
- `start <id>` · `complete <id> --output-path <file>` · `fail <id> --error "…"`
- `status <id>` · `runs` · `budget-add` · `increment-continues`

**Inputs** is a JSON array of descriptors: `{"source":"run","cmd":"foreach","run_id":"…"}` |
`{"source":"file","path":"…"}` | `{"source":"inline","data":…}`.

### `group` — partition

Split items into K groups by key. Output `groups.json` is `items.json`-compatible — feed it to
`foreach` to process per group.

**Invoke:** `/agentflow:group --method path-prefix|regex|jsonpath|llm-classify --input-source <descriptor>`

**CLI** (`dist/state/group.js`):
- `init <id> --method <m> --input-source <path> [--method-config '{…}'] [--model …] [--min-items N] [--force] [--validate-only]`
- `run-deterministic <id>` (path-prefix / regex / jsonpath — fully automatic)
- `prepare-classify <id>` + `apply-classification <id> --mapping <file>` (llm-classify: one agent returns `{item_id: group_id}`)
- `fail <id>` · `status <id>` · `runs` · `budget-add` · `increment-continues`

**method-config:** path-prefix `{"depth":1}` · regex `{"pattern":"^([A-Z]+)-","field":"id"}` ·
jsonpath `{"path":"data.component"}`.

### Loops — `repeat` · `until` · `while` (engine: `iterate`)

One engine, three ergonomic skills. Runs **one iteration per turn** by default; the Stop hook resumes
the next across turns. Each iteration captures stdout; env: `ITER_INDEX`, `ITER_OUTPUT_PATH`,
`ITER_PREV_OUTPUT_PATH`.

| Skill | Semantics | Init |
|---|---|---|
| `repeat` | fixed count (`for`) | `--stage "<cmd>" --times N` |
| `until` | do…until (run, then check) | `--stage "<cmd>" --stop "<predicate>"` |
| `while` | while…do (check first) | `--stage "<cmd>" --stop "<predicate>" --mode while --check-first` |

`--stage` and `--stop` accept a **plain bash command string** or a JSON `{type, command, mode?}`.

**CLI** (`dist/state/iterate.js`):
- `init <id> --stage "<cmd>" (--stop "<predicate>" [--mode until|while] | --times N) [--check-first] [--max-iterations N] [--no-convergence-check] [--model …] [--force] [--validate-only]`
- `run-iteration <id>` → `{action:"continue"|"stop", reason, …}` · `kill <id>` · `fail <id>` · `status <id>` · `runs` · `budget-add` · `increment-continues`

Stop reasons: `predicate_satisfied | max_iterations | convergence | stage_failed | killed`.
Predicate exit codes: `until` → exit 0 = stop; `while` → exit 0 = continue.

### `pipe` — compose

Run an ordered pipeline of stages (bash / json / a primitive). Holds no loop/map/fold of its own;
loops come from an `iterate` stage. Reads children's state to advance; never mutates them.

**CLI** (`dist/state/pipe.js`):
- `init <id> (--stages <json> | --workflow <md|json>) [--param name=value …] [--max-usd N] [--max-tokens N] [--max-agents N] [--context-policy …] [--max-stages N] [--no-stop-on-failure] [--skip-validate-stages] [--force]`
- `tick <id>` → next action · `drive <id> [--max-steps N]` → auto-run until an agent is needed · `plan <id>` → **dry-run** the resolved stage plan
- `progress <id> [--json]` → one-glance "you are here": overall stage %, the current phase + (for a foreach/group child) its item progress with a bar, cumulative agents/$ and the resume counter, and the next stages. `run-workflow` echoes it each turn.
- `complete-bash-stage <id> --exit-code N --output-path <f> [--error "…"]` · `complete-json-stage <id> --output-path <f>`
- `start-primitive-child <id> --child-cmd <cmd> --child-run-id <id>` · `advance <id>` · `fail <id>` · `status <id>` · `runs` · `budget-add`

`drive` auto-handles bash, json, and deterministic `group` stages; it stops with
`{"action":"needs_agent", …}` when an `enumerate`/`foreach`/`reduce`/`llm-classify` dispatch is required.

### `step` — one LLM/work unit (any runtime)

Run a single prompt once and capture its output — the unit between `reduce` (N→1) and `foreach`
(N→N). `--runtime` picks who runs it: `main` (inline), `subagent` (one Agent), or the **sessionless
CLIs** `claude-cli` (`claude -p --output-format json`) / `codex-cli` (`codex exec --json --skip-git-repo-check`), which the engine spawns itself via `step run`. This is what makes a workflow step an
arbitrary skill, an MCP-using agent, a headless `claude -p`, or a different model (cross-model).

**Invoke:** `/agentflow:step (--prompt "<text>" | --prompt-file <path>) --runtime main|subagent|claude-cli|codex-cli [--model …] [--subagent-type <name>] [--input <file>]`

**CLI** (`dist/state/step.js`):
- `init <id> (--prompt "…" | --prompt-file <path>) --runtime <r> [--model …] [--subagent-type …] [--input <file>] [--force] [--validate-only]`
- `run <id>` — **CLI runtimes only**: the engine spawns the binary, captures + extracts the result, marks done/failed (binaries overridable via `$STEP_CLAUDE_BIN` / `$STEP_CODEX_BIN`)
- `start <id>` · `complete <id> (--output "<text>" | --output-path <file>)` · `fail <id> --error "…"` — orchestrator path (main/subagent)
- `status <id>` · `runs` · `budget-add`

CLI steps send the prompt and requested input on stdin. The default timeout for the spawned
process is 30 minutes. Override it with `STEP_TIMEOUT_MS` (positive integer milliseconds).
Check the JSON `status` even on exit code zero. An unreadable input, invalid response or timeout
returns `failed`. A wrapper may leave descendant processes running after timeout.

As a workflow stage: `## name · step` with `- runtime:` / `- model:` / `- prompt:` bullets.

## Development and coordination

### Doctor

Ask for `agentflow:doctor` or run `node skills/doctor/check.mjs` from the plugin checkout.
Check Node support, missing files, skill count and Bash availability. The detected session
comes from environment variables. A CLI login probe runs in the current shell environment.
If it reports `unknown`, verify the executable and profile visible there. A signed-in host
can still lack access to a separate CLI. Verify hook trust in the host independently.

### Development recipes

Choose `agentflow:develop` in Codex or invoke it in Claude Code. These examples use a synthetic
list component. Each recipe runs inline and can also guide one group in an existing batch.

| Request | Evidence to expect |
|---|---|
| `/agentflow:develop bugfix` Keep zero when filtering missing values. | The same failing case passes after the fix and missing values are still removed. |
| `/agentflow:develop feature` Add an optional result limit. | Check zero, a positive limit, invalid input and the original unlimited default. |
| `/agentflow:develop refactor` Extract the filtering logic. | Compare outputs, order and errors before and after extraction. |
| `/agentflow:develop review` Inspect the local changes to result limiting. | Read-only findings with locations, triggering inputs and coverage gaps. |

Add `--dry-run` to preview scope and checks. For a change of host, request a handoff and
recheck the checkout and evidence before resuming. See the [recipe instructions](../skills/develop/SKILL.md).

### Backlog

Use `/agentflow:backlog` to triage tasks or work through a bounded batch. Example requests:

- “Plan the next five GitHub issues authored by our maintainer. Give #17 priority and group
  related fixes in pairs. Stop at the plan.”
- “Read this sprint from Jira. Explain what blocks each unavailable story.”
- “Resume the local parser backlog and stop before creating a PR.”

The host reads the tracker using its connector or CLI. The [source recipes](../skills/backlog/sources.md)
describe the fields, identities and write checks. The local helper has no network access code.
It partitions the snapshot into done, held, selected and deferred IDs. Held includes other
people's assignments, filtered authors, blocked or decision labels, unresolved prerequisites
and context-only tickets. Missing blockers and cycles remain held. An empty selection alone
does not prove an empty backlog.

Ready work sorts by existing ownership, explicit pins, descending numeric priority, bug label,
oldest creation time and input order. The task limit counts individual issues. The default is
one issue per group. With grouping enabled, each new issue must be compatible with every member
of its proposed group. Candidates need a shared verified cause or a common component and file.
Different release targets, conflicting known causes and separate-work flags prevent grouping.
An agent reviews the evidence and rollback boundaries before implementation.

Try the bundled synthetic example from a checkout:

```sh
node skills/backlog/plan.mjs examples/backlog.json --max-tasks 3 --group-size 2
```

Expect a pair for the parser, one independent documentation issue, one held issue and one
completed issue. Planning reads files only. `--save-items <new-file>` exports the groups for
serial `foreach`. Use the [backlog skill](../skills/backlog/SKILL.md) to verify each item again
before acting and retain separate results per issue. Deadlines, usage reporting and tracker
throttling depend on the host following the skill. There is no background polling or automatic
tracker synchronization.

### Memory

Use `/agentflow:memory` for project knowledge, notes about a single run and handoffs between
hosts. An example request is “Remember why we chose the serial parser for task GH-12 in
pipe/review and link src/parser.ts.” In the next chat, ask for a handoff for that run and topic.

- **Remember** records a dated note. Use a topic for a component or task ID and choose
  `context`, `decision`, `attempt`, `evidence` or `next`. The limit is 2,000 characters per note.
- **Recall** reads the latest five matching notes by default (up to 20). Topic and kind are
  exact filters. Linked files use workspace-relative paths and content fingerprints. A change or
  missing file moves the note out of current results and into the recheck list. Unlinked notes
  need manual verification. Matching file contents alone cannot prove a past decision still applies.
- **Handoff** renders Markdown from the live checkpoint and selected run notes. Reading it never
  pauses, transfers or restarts work. Review each active child separately. Automatic checkpoints
  contain execution state. The agent records human context only when asked to remember or hand off.

Project notes live in `.agentflow/knowledge/memory.jsonl` (or under `KNOWLEDGE_DIR`). Run notes live
beside their `state.json` in `memory.jsonl` and disappear with run cleanup. Reinitializing a run
hides older notes without deleting them. Keep these plain-text files private. No transcript is
imported into memory. See the [skill instructions](../skills/memory/SKILL.md) for examples.

### Session ownership and waits

The Stop hook uses the root job's session for the entire pipeline. New runs record the available
`CLAUDE_CODE_SESSION_ID`, `CODEX_THREAD_ID` or `CODEX_SESSION_ID`. The hook compares it with
the event's `session_id` before spending a continuation. A missing owner preserves the original
workspace-wide behavior for older state and standalone scripts. This scopes automatic continuation
only. Manual commands can still access runs in the same workspace.

To move a job, first stop the old coordinator and inspect outstanding workers and side effects.
From the new session in the same workspace, check `node dist/runs.js list --json` and use
`node dist/runs.js resume <id> --here` with the root ID and the plugin's absolute path to
`dist/runs.js`. Plain `resume <id>` keeps the original owner. Transfer preserves counters,
budget limits, stop files and global pause. A memory handoff alone leaves ownership unchanged.

For long waits, use the host's native wait or pause the active job until the host delivers a
notification. See [host instructions](../skills/HOSTS.md) and [Codex setup](codex.md).

### `queue` — shared work queue (many workers)

Items are files moving through `pending/ → claimed/ → done|failed/` under `.agentflow/queue/<id>/`. A
claim is an **atomic rename**, so N workers (terminals) drain one queue concurrently with one winner per claim. Supports dynamic
`add`, a `--stop-file`/budget pause, and `reclaim` of a dead worker's stale claims.

**Invoke:** `/agentflow:queue (--items <json> | --checkbox <md> | --folder <dir> | --source <spec>) --prompt "<op>" [--stop-file <path>] [--max-usd N]`

**CLI** (`dist/state/queue.js`):
- `init <id> (--items <path> | --checkbox <path> | --folder <dir> | --source <json>) [--prompt "…"] [--stop-file <path>] [--max-usd N] [--max-retries N] [--force]`
- `claim <id> [--worker <name>]` (atomic; `{item:null}` when empty/paused) · `complete <id> <item-id> [--claim-token <token>] [--result <json>]` · `fail <id> <item-id> [--claim-token <token>] [--error "…"] [--retry]`
- After `reclaim`, pass the current `item.claim_token` to `complete` or `fail`. Each subsequent claim for that item rotates the token. Ordinary claims need no token.
- `add <id> (--items <path> | --source <json>)` (enqueue more) · `reclaim <id> [--older-than <sec>]` (recover stale claims) · `status <id>` · `list <id> [--status pending|claimed|done|failed]` · `runs`

---

## Authoring & running workflows

### `create-workflow` — author a workflow-file

Design a reusable `WorkflowSpec` JSON that wires the primitives, validate it, and save it under
`workflows/`. Invoke: `/agentflow:create-workflow "<describe the workflow>" [--name NAME]`. Produces a file you run
with `/agentflow:run-workflow`. See [Workflow-file schema](#workflow-file-schema).

### `run-workflow` — execute a workflow-file

`/agentflow:run-workflow <workflow.md> [--param name=value …] [--run-id NAME] [--dry-run]` = `pipe init --workflow` + `pipe drive` (or
`pipe plan <id> --workflow <path> [--param k=v ...]` alone for `--dry-run`, without saving state). The one-command way to execute a saved pipeline.

---

## Inspecting

`/agentflow:inspect` (read-only), `/agentflow:board` (dashboard), `/agentflow:history` (chronological log). CLI: `dist/inspect.js`.
- `runs [--cmd <name>] [--json]` — list every run
- `history [--limit N] [--cmd <name>] [--json]` — runs newest-first ("what ran, and when")
- `show <id> [--cmd <name>] [--pretty]` — one run's status + primitive-specific extras
- `tree <id> [--max-depth N]` — a pipe's child tree
- `budget <id> [--json]` — cost aggregated across a run and its children
- `timeline <id> [--limit N]` — timestamps + budget events
- `board [--json] [--no-failed]` — active / done / failed / blockers + suggested next actions

## Controlling runs

`/agentflow:runs` (read **and** write — the control panel). CLI: `dist/runs.js`. A *job* is a top-level run
(a workflow/`pipe`, a `do`, a standalone primitive); a `pipe`'s stage sub-runs are managed with their parent.

- `runs [list] [--all] [--json]` — top-level jobs in **scheduling order**; the `POS` column is the queue
  the Stop hook walks (priority desc, then oldest job first / FIFO). `--all` includes finished/failed.
- `runs pause` / `runs resume` — the **global** stop button: create/remove `.agentflow/PAUSED`. While it
  exists, the Stop hook auto-resumes nothing. (`runs resume` with no id == global.)
- `runs resume <id> --here` — after the old driver stops, transfer a root job to this Claude Code
  or Codex session and clear its manual pause. The global pause, stop files and budgets remain
  in force. The Stop hook follows the root owner for all pipeline children. This does not cancel
  active processes or prevent manual edits from another session.
- `runs stop <id>` / `runs resume <id>` — pause/resume **one** job (and its subtree) via a `paused` flag;
  other jobs keep advancing. Non-destructive: state is preserved.
- `runs priority <id> <n>` — set a job's scheduling priority (integer, default 0; higher runs sooner).
- `runs rm <id> [--force]` — delete a run and its subtree. Refuses an active job, or a child of a running
  pipe, unless `--force`.
- `runs clean [--failed] [--all] [--older-than <30m|24h|7d|2w>] [--dry-run]` — GC **finished** top-level
  jobs (completed by default; `--failed` adds failed, `--all` adds aborted too). Never touches a running
  job or its children. Use `--dry-run` to preview.

Two pause levels, by design: **global** (`pause`, the engine freeze) and **per-job** (`stop <id>`). The
Stop hook honors both; neither loses state. Disambiguate a clashing id with `<cmd>/<id>` (e.g. `pipe/x`).

---

## Workflow-file schema

A `WorkflowSpec` compiles 1:1 into `pipe.stages[]`:

```jsonc
{
  "name": "my-flow",
  "description": "...",
  "params": {                                              // optional: per-invocation inputs
    "target": { "required": true, "description": "..." },  // required → must pass --param target=...
    "glob":   { "default": "**/*" },                       // default when --param omitted
    "exclude": ""                                          // bare value = its default
  },
  "config": { "context_policy": "summary", "max_auto_continues": 50, "stop_on_failure": true },
  "stages": [
    {
      "name": "unique-name",                                 // required to wire references
      "type": "bash" | "json" | "primitive",
      "when": { "type": "bash", "command": "<predicate>" },  // optional guard: exit 0 runs, else skip
      "next": "<stage>" | <index> | [{ "when": "<bash>", "goto": "<stage>" }, …] | null, // fork/route
      "output_schema": { "type": "object", "required": [] }, // optional: validate the stage's JSON output
      "retries": 0,                                          // bash: re-run on failure (extra attempts)
      "timeout": 30,                                         // bash: per-attempt timeout in seconds (exit 124)
      "spec": { /* type-specific */ }
    }
  ]
}
```

- **bash** → `{ "command": "<shell; writes $PIPE_OUTPUT_PATH>", "output_path"?: "…" }`
- **json** → `{ "value": <any JSON; string leaves resolve templates>, "output_path"?: "…" }`
- **primitive** → `{ "cmd": "enumerate|foreach|group|reduce|iterate|step|pipe", "init_args": [ … ] }`

**Composition / nested sub-workflows.** A stage with `cmd: "pipe"` runs another workflow as a child
pipe — true nesting. In WORKFLOW.md author it as `## <name> · workflow` (sugar for `· pipe`), with
`- workflow: {{workflow.dir}}/../other/WORKFLOW.md` and repeatable `- param: key={{params.x}}` bullets.
A deterministic sub-workflow can finish inline. A stage requiring host input pauses until the
host handles the request and continues driving the pipeline. Provenance shows in `/agentflow:inspect tree`; budgets roll up. See
`workflows/security-pack/` for a worked example. Pass a child's result on with
`{{stages.<name>.result_pointer}}` (the sub-workflow's final output).

**Params** are supplied at run time with `--param name=value` (repeatable) and referenced anywhere as
`{{params.<name>}}` (use `|shell` when injecting into a `bash` command). A `required` param with no
value aborts `init`; declared defaults apply otherwise. A param may declare a **`type`**
(`string`/`number`/`integer`/`boolean`) and/or an **`enum`** (`{ "enum": ["prod","staging"] }`) — values
are validated and coerced at `init`, and a bad value aborts with a clear error.

**`output_schema`** (bash/json stages) validates the stage's JSON output against a restricted
JSON-schema (`type`, `required`, `properties`, `items`, `enum`) before advancing; a mismatch fails the
stage with a precise path. In WORKFLOW.md: `- output-schema: { type: object, required: [severity] }`.

**Wiring templates** (resolved at run time): `{{run.id}}`, `{{run.dir}}`, `{{workflow.dir}}`,
`{{params.<name>}}`, `{{stages.<name>.result_pointer}}`, `{{stages.<name>.run_id}}` — with filters
`|json` `|shell` `|raw`.

---

## Sources & views

A **Source** produces the `Item[]` a run consumes:

| Source | Spec | Notes |
|---|---|---|
| inline | `{"source":"inline","items":[…]}` | items embedded directly |
| file | `{"source":"file","path":"…"}` | a JSON array of items |
| run | `{"source":"run","cmd":"foreach","run_id":"…"}` | another run's item-level output |
| checkbox | `{"source":"checkbox","path":"TODO.md"}` | a markdown checklist; `[x]`=done, `[ ]`=pending; `{model:…, subagent:…}` → per-item `task` |
| folder | `{"source":"folder","path":"tasks/"}` | a file kanban: one file per item in `todo/` / `in-progress/` / `done/` (status from the folder); a flat folder = all pending. The file's contents are the task |

A **View** reflects authoritative state back onto a human artifact:
- checkbox: `foreach view <id> --checkbox <path>` toggles `[ ]`↔`[x]`.
- folder: `foreach view <id> --folder <dir>` moves each task file into the folder matching its status
  (`todo` / `in-progress` / `done`) — a live kanban.

Authoritative state always stays in `state.json`; the View is a projection.

---

## Conventions

- **Cross-turn.** An enabled Stop hook can request another turn for eligible unfinished work
  in the owning session up to `max_auto_continues`. See [session ownership](#session-ownership-and-waits).
- **Budget.** Record usage with `budget-add <id> --tokens N --model <m>`; inspect with
  `/agentflow:inspect budget <id>` (aggregates across children).
- **Cache.** `foreach --cache` skips items whose `data.content_hash` matched a prior result
  (`.agentflow/cache/`), making re-runs cheap.
- **Models.** Use host defaults where possible. Keep Claude model aliases local to Claude.
  See [host instructions](../skills/HOSTS.md) for delegated work and explicit CLI runtimes.
- **Determinism boundary.** The LLM produces structured data; branching (`when`, loop predicates) is
  always deterministic code over that data — never on free text.
