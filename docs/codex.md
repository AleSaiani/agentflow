# Agent Flow in Codex

Use Node.js 22 or newer and a Codex CLI with `codex plugin`. The plugin includes the compiled
engine. Bash stages also need Bash (Git Bash on Windows). Running Codex as the host and invoking
`codex exec` as a second model are separate choices.

## Install from a local checkout

Run these commands from a clean checkout with the version you want to install.

```sh
codex plugin marketplace add .
codex plugin add agentflow@agentflow
codex plugin list --marketplace agentflow --json
```

Open a fresh Codex session in a disposable project. Ask Codex to use the **Agent Flow doctor**
skill. Check the detected session, Node, Bash and bundled files. A login check describes the
account and sandbox running the check. Optional CLI login failures affect external steps.
Doctor never changes authentication or hook trust.

If Codex is signed in but doctor cannot find the optional CLI, check `codex --version` and
`codex login status` in the same shell and profile as the plugin. A sandbox or temporary
`CODEX_HOME` can change which login is visible. The [gdpr-domain workflow](../workflows/gdpr-domain/README.md)
checks this login in automatic dual mode. An explicit `dual=claude-cli` selects Claude instead.

## Try a preview

Ask Codex to use the **Agent Flow run-workflow** skill to preview the bundled `audit` workflow
with `target=src` and `--dry-run`. Expect a plan with no agents launched or saved run.
References such as `/agentflow:run-workflow` in the cookbook name a skill. In Codex you can
request it in plain language. See [host instructions](../skills/HOSTS.md) for tool mapping.

For a local development example, use the [sample backlog](cookbook.md#from-issues-to-a-handoff).
Select `agentflow:develop` for one task or `agentflow:parallel` to check isolated worktrees.
Ask `agentflow:memory` to prepare a handoff before moving between hosts.

## Continuation and privacy

Review the plugin's [hook commands](../hooks/hooks.json) before enabling them in the host.
Discovery and trust are separate. A trusted Stop hook may request another turn while work
remains. PreCompact and SessionEnd copy the **full raw transcript** and a best-effort Markdown
view under `.agentflow/chat/` when `.agentflow/` already exists. Raw transcripts can include tool
data. Keep this directory private and out of version control. The default retention is five
sessions. See the [Codex hook reference](https://developers.openai.com/codex/hooks/).

Without active hooks, use the same skills manually. Ask for the existing run by ID, check its
progress and continue from the current stage. When waiting on a long background operation, use
the host's native wait or pause the job with `runs stop <id>`. A paused job needs an explicit
`runs resume <id>` after the result arrives. To move the root job and its children to a different
session, follow [session ownership and waits](reference.md#session-ownership-and-waits).
Agent Flow has no background scheduler.
