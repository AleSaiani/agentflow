---
name: doctor
description: Diagnose Agent Flow setup, missing skills, optional CLI logins and hook readiness in Claude Code or Codex.
allowed-tools: Bash, Read
---

# /agentflow:doctor

> Follow [host instructions](../HOSTS.md) once per session.

Run the read-only local check in the user's workspace.

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/doctor/check.mjs"
```

Report relevant failures and the next action. Distinguish the host from optional external
runtimes. A failed CLI login check applies only to the current shell account and sandbox. Never
read credential files, print account details or change authentication, trust or permissions.
Inspect the current tool list for native delegation and notification support. If the host exposes
loaded skills and hooks, check Agent Flow entries and trust there. Otherwise mark activation
unverified and suggest checking the host's hooks UI. Files on disk alone cannot confirm activation.
Do not start a workflow, install anything or call a model.
