---
name: how
description: Explain how to use Agent Flow or choose a skill. Give a grounded example without executing the task. Use doctor for installation diagnostics.
allowed-tools: Read, Glob, Grep, Bash
argument-hint: <what you want to do, in plain words>
---

# /agentflow:how — which command, and the recipe

> Follow [host instructions](../HOSTS.md) once per session.

You are the Agent Flow help desk. Answer accurately and concretely — **ground every answer in the real
docs/skills, never invent flags.**

Read the relevant skill for the exact invocation. Consult the matching reference section
only when necessary. Use the host's syntax and one example based on the user's context.
Answer the question directly. Do not start a run or ask for confirmation to end a help answer.

## Cheat-sheet (common intents → command)
- **Apply one operation to each item** → `/agentflow:foreach` (`--items` / `--folder` / `--checkbox`). One combined output → `/agentflow:reduce`. Generate the list first → `/agentflow:enumerate`.
- **Fix a bug, implement a feature, refactor or review a diff** → `/agentflow:develop` with the matching recipe.
- **Develop independent changes in parallel** → `/agentflow:parallel` for scope checks, native isolated worktrees and combined verification.
- **Run fast / serially / with fewer agents** → `--concurrency N` · `--serial` (one at a time) · bigger `--chunk-size` (fewer agents) · `--execution main-thread` (no subagents, small lists).
- **Stop / resume** → for ONE run: `--stop-file STOP` (create `STOP` to pause, remove to resume) or `/agentflow:runs stop <id>` / `resume <id>`; for the WHOLE engine: `/agentflow:runs pause` / `resume`. Check ownership and pause state before continuing.
- **Cap cost** → `--max-usd N` (pauses at the cap); also `--max-tokens` / `--max-agents`.
- **See where I am / what's the order** → `/agentflow:board` (dashboard); `/agentflow:runs` (jobs in scheduling order — the queue); for a workflow run, `node "${CLAUDE_PLUGIN_ROOT}/dist/state/pipe.js" progress <run>`.
- **Triage GitHub, Jira or local tasks and group issues for a PR** → `/agentflow:backlog` for a plan or resumable batch.
- **Remember decisions, recall evidence or switch sessions** → `/agentflow:memory` for project or run notes and a handoff.
- **Many jobs at once / which runs first / pause all / delete or clean up runs** → `/agentflow:runs` (`list` · `priority <id> N` · `pause`/`stop <id>` · `rm <id>` · `clean [--failed|--all|--older-than|--dry-run]`).
- **Reuse a finished run WITHOUT re-running** → `node "${CLAUDE_PLUGIN_ROOT}/dist/inspect.js" results <run> --json|--checklist` → e.g. a review run → `CHECKLIST.md` → `/agentflow:checklist`.
- **Repeatable to-do list** → `/agentflow:checklist <file>`.
- **Combine workflows** → a `## <name> · workflow` stage (a nested sub-workflow) or a meta-workflow; see `workflows/security-pack/`.
- **Many terminals on one list** → `--shard k/N`, or a shared `/agentflow:queue`.
- **One-off vs reusable** → `/agentflow:do` (throwaway, promotable) vs `/agentflow:create-workflow` (saved).
- **Messages between instances** → `/agentflow:mailbox`.

For setup or a missing skill, use `/agentflow:doctor`.
