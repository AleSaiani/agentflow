# Using Agent Flow on Claude Code and Codex

These rules apply to all recipes, including instructions written for Claude Code.

## Working with the user

- Use the user's language. Follow existing project conventions and explicit limits. Reuse
  known preferences. Ask only when the answer changes scope, cost, permissions or risk.
  For a preview, stop before execution. Preserve approval gates and external write boundaries.
- Start a durable job with one line naming its goal and run ID. For read-only questions give
  the answer directly. During execution report changes in progress, decisions and blockers.
  Finish with the outcome, evidence and remaining work. On failure name the affected item,
  what was saved and the next safe action. Keep required progress blocks and requested formats.
- Load only the instructions needed for the current step. For tracker work start with backlog,
  keep each proposed PR group intact, then use parallel for independent edits and develop for
  the change itself. Keep one coordinator. A request to stop before PR creation applies to
  every group and worker. Count issues separately from groups.
- For "continue where we left off", follow the existing task in context. If unclear, inspect
  `runs.js list --json` and match root jobs by scope, owner and saved prompt. Ask with a short
  list of IDs only if the intended job remains ambiguous. Recheck active workers, outputs and
  limits before continuing. Preserve user pauses and never infer global resume or takeover.

## Host tools and continuation

- Resolve the plugin root two directories above the active `skills/<name>/SKILL.md`. Substitute
  that absolute path for `${CLAUDE_PLUGIN_ROOT}` if the host hasn't expanded it. Keep the working
  directory in the user's project. On PowerShell use native quoting, pass JSON as one argument and
  omit Bash line continuations. Workflow Bash stages still run via the engine.
- Treat `/agentflow:name` as a reference to the installed `agentflow:name` skill. In Codex use the
  skill picker or read the sibling `name/SKILL.md`. Map Bash, Read, Write and Edit to available
  shell and file tools. Use the host's user-input mechanism for questions.
- Before claiming work, check delegation permissions and available tools. Claude's `Agent` means
  the host's native subagent facility. Delegate only when authorized. Preserve each item's prompt,
  context and result ID. Wait for the worker result before recording completion. Use the host's
  available roles and inherited model for defaults. Avoid passing Claude-specific model aliases or
  subagent types to Codex. If an explicit model, independent review or isolation is required and
  unavailable, explain the constraint and pause. For ordinary work use the inline path when
  delegation is unavailable (`main-thread` for foreach, `main` for step). Explicit CLI runtimes
  require the selected external CLI and its own authentication.
- For [parallel development](parallel/SKILL.md), keep the coordinator in the original project.
  Each authorized writer works only in its assigned checkout. If the host cannot bind a worker
  to that directory, keep edits serial and report the constraint.
- Prefer the host's native wait for running commands and workers. If ending the turn to wait for
  a background notification, first check `runs.js list --json` and pause **only the active root job**
  with `node "<plugin-root>/dist/runs.js" stop <id>`. Report the run ID and pending event.
  On notification verify the result and resume just that wait with `runs.js resume <id>`.
  Preserve any user pause. If notifications are unavailable, explain how to resume manually.
  Never poll by repeatedly ending turns.
- Rely on automatic continuation only with an enabled, trusted Stop hook. Otherwise follow the
  current child's skill in this turn, check its state, then continue its parent. If interrupted,
  resume from the existing run ID. Never reinitialize an active run with `--force`.
- For a requested handoff or takeover, follow the [memory skill](memory/SKILL.md). Review live
  progress before transferring the root job. Reading a handoff alone never transfers ownership.
