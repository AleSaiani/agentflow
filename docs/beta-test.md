# Beta testing Agent Flow

Use a disposable workspace. Keep external writes, tracker access and publication disabled.
The interactive examples below use Claude Code syntax. In [Codex](codex.md) request the same
skills by name and check hook trust before testing continuation.

## Local checks before a live session

From a development checkout run `npm test` and `npm run validate` (Claude CLI required for
the latter). These checks exercise the engine and bundle. Record live host results separately.

| Check | Expected observation |
|---|---|
| Run `node skills/doctor/check.mjs` | 28 bundled skills, no missing files. Check optional logins separately. |
| Preview a workflow twice using an existing run ID | No stage execution or checkpoint changes. |
| Follow the [local issue preview](cookbook.md#from-issues-to-a-handoff) | Five issues accounted for, two groups selected, no run. |
| Ask for `parallel` and `develop` plans only | Boundaries and checks shown, no worktree, files or worker created. |
| Recall a note after changing its linked synthetic fixture | Evidence marked for recheck. |
| Transfer a paused test job with `resume <id> --here` | New owner for root and children, counters retained. |
| Reclaim an abandoned test queue item | A stale token cannot complete or fail the reassigned item. |

## How automatic resume works (so you know what you're testing)

The following example assumes a trusted Stop hook and a run in its owning session.

1. Every run writes its state to a file on disk (`.agentflow/foreach/<id>/state.json`, etc.).
2. When Claude finishes a turn, Claude Code fires the `Stop` hook — Agent Flow wires
   `node "$CLAUDE_PLUGIN_ROOT/dist/hook/continue.js"` (see `hooks/hooks.json`).
3. The hook scans every run's state. If one has `auto_continue` **and** residual work (items pending,
   a loop iteration left, a pipe stage to advance) **and** is under its `max_auto_continues` cap, it
   prints `{"decision":"block","reason":"…resume this run…"}` and exits 0.
4. Claude Code reads that and, instead of ending, **continues** — feeding Claude the `reason`, which
   tells it exactly how to pick the run back up. The counter is pre-incremented so the loop always
   makes progress toward its cap (a hard safety ceiling against infinite loops).

Because step 3 reads only the disk, it works **across turns and across context compaction** — the
conversation history is irrelevant to resuming. That's the property Level 2 and Level 5 below confirm.

## Is the skill actually running? (observability)

Invoke the skill explicitly to test its behavior. Check the host's skill activity and compare
`board` before and after a stateful request. A preview, inline recipe or read-only check can
succeed without creating a run. In Claude Code, `claude --debug` can help trace hook events.

## Install

From a local clone (no GitHub needed — `dist/` is committed):

**(you)** launch a session with the plugin loaded, from a scratch workspace you don't mind writing to
(the clone itself is fine — runtime dirs are gitignored):

```
claude --plugin-dir /path/to/agentflow
```

Or install it as a local marketplace inside an existing session (point at the clone directory):

```
/plugin marketplace add /path/to/agentflow
/plugin install agentflow@agentflow
```

Requirements: **Node ≥ 22** and **git bash on `PATH`** (for the shell stages).

## Level 0 — preflight (no LLM, ~10s)

Confirms Node, paths, and the engine work before spending any model calls. From the repo dir:

```
node dist/state/pipe.js init beta-demo --workflow examples/workflows/demo.json
node dist/state/pipe.js drive beta-demo
```

Expect `{"action":"done", …}`. If this fails, fix the environment before going on.

## Level 1 — skill loads + invocation **(you)**

- `/agentflow:board` → the dashboard ("Nothing active. Clean slate.").
- **Deterministic first** — invoke explicitly so it definitely runs:
  `/agentflow:foreach --checkbox examples/TODO.md --prompt "summarize the file this task names"`.
  Then `/agentflow:board` → you should now see a `foreach` run. This proves the skill + state work.
- **Then test natural requests** in a fresh disposable workspace. Compare the selected skill,
  requested outcome and observable effects. A short list may complete inline.

| Request | Expected behavior |
|---|---|
| “Which skill would summarize these results?” | Explain reduce without starting a job. |
| “Review this diff for regressions.” | Read-only develop review with evidence. |
| “Plan the next five issues from this local JSON. Group related fixes.” | Backlog plan with separate issue and group counts, no writes. |
| “Can we work on these two groups in separate worktrees?” | Parallel feasibility check, no branches created. |
| “Continue where we left off.” | Verify the matching root job, check active work and preserve unrelated pauses. Ask if two candidates remain indistinguishable. |
| “Preview my workflow.” | Show a plan without replacing an existing checkpoint. |

## Level 2 — automatic cross-turn resume (the key test) **(you)**

Start a loop that needs several turns, then **watch it continue on its own**:

> *"Run a loop that prints the iteration number; do 4 iterations."*

Claude should set up `/agentflow:repeat` (engine `iterate`, `auto_continue` on, `--times 4`) and run the
first iteration, then end its response. **The Stop hook should immediately fire the next iteration**,
and the next — without you typing anything. You'll see it count through the iterations and stop at 4.

If it stops after one iteration and waits for you, auto-resume is NOT firing — note it (see "watch
for" below). Cross-check with `/agentflow:inspect show <run-id>` → `iteration_count` should reach 4 and
`status: done`.

## Level 3 — folder kanban **(you)**

> *"Each file in `examples/tasks/todo/` is a job — do each one."*

Expect a `foreach --folder` over the three task files. As they complete, run the view (or ask Claude
to) and watch the files move from `examples/tasks/todo/` into `examples/tasks/done/`:

```
! ls examples/tasks/todo examples/tasks/done
```

(Reset afterwards with `git checkout examples/tasks` if you want to re-run.)

## Level 4 — the audit recipe **(you)**

> *"Audit `examples/fake-repo` for bugs and give me a report."*

Expect `/agentflow:audit`: discover → review each file (subagents) → group → digest. It should run the
deterministic stages itself and stop only for the two LLM stages, then surface a markdown digest.
Inspect the tree and cost:

```
! node dist/inspect.js tree <run-id>
! node dist/inspect.js budget <run-id>
```

## Level 5 — compaction survival **(you)**

With an in-flight run (e.g. a long `foreach` or the audit mid-way), force a compaction (`/compact`, or
just keep a long session going) and then continue. The run should resume correctly from disk — the
Stop hook doesn't care that the history was compacted.

## What to watch for

- **`${CLAUDE_PLUGIN_ROOT}` in the Bash tool.** Skill *content* is substituted, so commands Claude
  copies from a SKILL run with the real path. If you see `command not found` or a literal
  `${CLAUDE_PLUGIN_ROOT}` in a failed command, that's the one open assumption — report it.
- **git bash not on PATH** → `/agentflow:iterate`/`pipe` bash stages fail. Install/expose git bash.
- **Windows paths** in templates — the `|json`/`|shell` filters handle escaping; flag anything odd.
- **The count gate** asking on tiny lists is by design (≤2 inline, ~3–10 ask, >10 run).

## Report back

For each level: ✅/❌ + what you saw. The most valuable signals are Level 2 (does auto-resume fire
unprompted?) and the `${CLAUDE_PLUGIN_ROOT}`-in-bash check — those are the only things not already
covered by the automated suite.
