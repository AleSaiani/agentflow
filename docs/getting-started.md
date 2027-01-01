# Getting started

Choose [Codex installation](codex.md) or the Claude Code commands below.
Both hosts use the same skills and local engine.

## 1. Install

**From the marketplace** (inside Claude Code):

```shell
/plugin marketplace add AleSaiani/agentflow
/plugin install agentflow@agentflow
```

**From a clone** (development / trying it out):

```shell
git clone https://github.com/AleSaiani/agentflow && cd agentflow
npm install && npm run build
claude --plugin-dir .
```

Use **Node.js 22+** and Bash for shell stages (Git Bash on Windows). Ask the host for
`agentflow:doctor` to check the bundle. Verify hook trust separately. Review the
[transcript policy](concepts.md#the-stop-hook-is-the-continuity-engine) before enabling hooks.

## 2. See the engine work — no LLM, ~10 seconds

From a disposable checkout, try the [issue preview](cookbook.md#from-issues-to-a-handoff) or the demo below.
The demo uses the bundled engine directly. Its stages need no model calls.

```shell
node dist/state/pipe.js init demo --workflow examples/workflows/demo.json
node dist/state/pipe.js drive demo
```

`drive` prints `{"action":"done","steps_taken":5,...}`. The partition stage produced two groups —
`src` (2 items) and `lib` (1 item). Inspect anything:

```shell
node dist/inspect.js board          # dashboard of all runs
node dist/inspect.js tree demo      # the pipe and its child stages
node dist/inspect.js show demo      # the pipe run's status JSON
```

This is the whole machine: a pipeline of stages, driven to completion, fully inspectable. The only
thing the LLM adds is the *work inside* the stages that need judgment.

## 3. A real run — the `audit` recipe

`audit` is a workflow-file that wires: discover files → review each (LLM) → partition by component →
executive digest. On the bundled corpus:

```shell
/agentflow:audit --target examples/fake-repo
```

The host drives the pipe and handles stages that require judgment. Preview a workflow with
`run-workflow --dry-run` before execution. See [continuation](reference.md#session-ownership-and-waits)
for the conditions under which an active host can request another turn.

## 4. Drive a run from a checklist

Any markdown checklist is a valid item source. Inline `{...}` annotations become per-item overrides:

```markdown
# TODO.md
- [ ] Refactor the auth module {model:opus, subagent:code-reviewer}
- [ ] Add tests for billing
- [x] Update the changelog        ← already done, skipped
```

```shell
/agentflow:foreach --checkbox TODO.md --prompt "Complete this task; report what you changed"
```

Each unchecked line becomes an item processed in parallel; `[x]` lines start done. The authoritative
state is in `state.json` — the checklist is just a human-friendly source (and an optional write-back
view).

## 5. Inspect before resuming

```shell
node dist/inspect.js runs --json                 # every run across all primitives
node dist/inspect.js budget <run-id>             # cost, aggregated across child runs
node dist/state/foreach.js list <run-id> --status in_progress
```

Check live workers and saved results before any retry. See [recovery](production.md#recover-an-interrupted-batch)
and [previewing cleanup](reference.md#controlling-runs).

## Next

- **[cookbook.md](cookbook.md)** — real scenarios from one command to a full workflow (the fastest
  way to see what's possible).
- **[concepts.md](concepts.md)** — the mental model behind all of this.
- **[reference.md](reference.md)** — every skill, flag, and CLI subcommand.
