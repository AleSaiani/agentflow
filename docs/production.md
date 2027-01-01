# Running Agent Flow in production

Start with a bounded trial in a disposable workspace. Inspect permissions, potential side
effects and costs before enabling continuation. See the [release gate](../workflows/release-gate/WORKFLOW.md)
for an example of approval and failure handling.

## Resilience — survive transient failures
- **Retry**: a bash stage `- retries: N` re-runs on non-zero exit (N extra attempts) — for flaky
  networks/CLIs.
- **Timeout**: `- timeout: <seconds>` bounds each attempt; a hung command is killed (exit 124).
- **On failure**: a workflow-level `config: { on_failure: "<bash>" }` runs a cleanup/alert when the
  pipe fails, with `$PIPE_FAIL_REASON` + `$PIPE_RUN_ID` in the env.
- **External models** use a separate process timeout. Check the returned status even on a
  successful CLI exit. See [step](reference.md#step--one-llmwork-unit-any-runtime).

## Recover an interrupted batch

1. Inspect the root job, its owner, limits, stop files and children. Pause the job if needed.
   Pausing does not cancel workers already running.
2. For serial work, inspect partial results and resume with `claim-serial`. For parallel work,
   use `foreach list <id> --status in_progress` and check active workers and worktrees.
3. Reconcile files, tests and external actions by issue before retrying. A bulk reset requeues
   **all** in-progress items. Only consider it after confirming every claim is abandoned and safe
   to repeat. A queue uses [reclaim tokens](reference.md#queue--shared-work-queue-many-workers).
4. Continue in the owning session or [transfer the root job](reference.md#session-ownership-and-waits).
   Recheck budgets and pending approvals.

## Cost control — never blow the budget
- **Caps**: `--max-usd N` (also `--max-tokens`, `--max-agents`) on `foreach`/`pipe`/`queue` **pause** the
  run when exceeded (status shows `paused`; the Stop hook won't resume). Record spend with `budget-add`.
- **Manual pause**: `--stop-file <path>` — while the file exists, the run stops claiming and won't
  auto-resume. `touch` it to pause every worker; delete it to continue.
- **Pause without a stop-file**: `/agentflow:runs stop <id>` pauses one job (and its subtree);
  `/agentflow:runs pause` is the global stop button (the `.agentflow/PAUSED` sentinel) — freezes every
  run at once. `runs resume [<id>]` reverts. All non-destructive; nothing is lost or redone.
- **Many jobs, defined order**: `/agentflow:runs` lists jobs in scheduling order (priority, then FIFO);
  `runs priority <id> N` reorders the queue. `runs clean [--older-than 7d|--failed|--all]` GCs finished
  runs so `.agentflow/` doesn't grow without bound.
- Watch spend live with `/agentflow:board` and `/agentflow:inspect budget <run-id>`.

## Human-in-the-loop — gate irreversible actions
- A stage `- approve: true` (+ `- approve-prompt: "…"`) **pauses** the pipe before it runs; the
  orchestrator asks the user and only proceeds on `pipe approve <run-id>`. Put it before a deploy.

## Input safety
- **Typed params**: declare a param's `type` (`string`/`number`/`integer`/`boolean`) and/or `enum` —
  bad `--param` values fail fast at `init` instead of corrupting a run.
- **Output schema**: a `bash`/`json` stage `output_schema` validates its JSON before any downstream
  step branches on it — the determinism boundary, enforced.

## Secrets & environment
- Bash stages and `step --runtime *-cli` inherit the **process environment**, so API keys / tokens for
  `gh`, `curl`, `claude`, `codex`, etc. come from the env you launch Claude Code in (or a `.env` you
  source) — **never hard-code them in `WORKFLOW.md`** (it's committed). Pass *non-secret* config via
  `--param`; keep secrets in env.
- Don't echo secrets into `$PIPE_OUTPUT_PATH` or stage output — those files are persisted under
  `.agentflow/`. The `notify` webhook reads `$AGENTFLOW_NOTIFY_WEBHOOK` from the env, not a flag, for
  the same reason.
- `.agentflow/` (state, cache, chat snapshots) is gitignored — keep it that way.

## Parallel development

Ask for a plan, for example “Review these three tasks for parallel development. Use at most two
agents and put worktrees under D:/Worktrees/atlas. Show me the plan first.” The
[parallel skill](../skills/parallel/SKILL.md) uses the host's available tools. Its preferences are
instructions for this request. No background service or global configuration is installed.

| Proposed task | Boundary | Decision |
|---|---|---|
| Parser fix, issues P-11 and P-12 | `src/lines.ts` and parser tests | Keep both issues in one tree |
| Parser API documentation, P-13 | Independent example and docs | Separate tree if no API change is needed |
| Diagnostic fixtures, P-14 | Requires the new line numbers | Wait for the parser fix |

The [sample backlog](../examples/backlog.json) supplies these IDs. A preview should explain the
dependencies without starting a run or modifying Git. During authorized execution one coordinator
owns the run state in the original checkout. For a durable wave, record the absolute tree path,
base commit, branch and scope for each group in its `foreach` item. After an interruption inspect
the outstanding items and Git state together. Keep the existing work even if its agent has stopped.

Check tracked and untracked paths, generated files and shared services. A clean merge of two
commits can still fail tests. Run combined checks in an authorized isolated checkout or explicitly
report that verification is pending. No automatic merge or cleanup is performed.

## Concurrency — scale without corruption
- **Static split**: `foreach --shard k/N` with distinct run-ids → N terminals, disjoint items, no locks.
- **Dynamic shared queue**: `/agentflow:queue` — many workers drain one queue via atomic-rename claim
  and short per-item guards. `reclaim --older-than <sec>` recovers stale claims. A recovered worker
  can still have produced side effects, so check the work before retrying. An abrupt exit during
  a file transition can leave a `claimed/*.lock` directory. Check for active writers before
  manually removing a confirmed orphan.
- **Coordination**: `/agentflow:mailbox` for directed messages between separate instances.
- Single-writer + atomic writes mean a given run is only ever driven by one orchestrator; use shard or
  queue (not the same run-id from two drivers) for parallelism.

## Durability & audit
- **Preserve-chat**: a PreCompact/SessionEnd hook snapshots the transcript to `.agentflow/chat/` so the
  conversation survives compaction.
- **History**: `/agentflow:history` (time-ordered runs) and `/agentflow:inspect tree <id>` (full child
  tree + aggregated budget) are the audit trail; state on disk is the source of truth, not the chat.

## Engineering
- Zero runtime dependencies (Node builtins); ships compiled `dist/`. CI builds, runs the test suite,
  and verifies the committed `dist/` is fresh on every push/PR.
- Requires Node ≥ 22 and **Git Bash** on Windows (auto-detected; the WSL/Store `bash.exe` is skipped —
  override with `$AGENTFLOW_BASH`).
