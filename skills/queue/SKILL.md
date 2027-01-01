---
name: queue
user-invocable: false
description: Coordinate multiple workers pulling items from one shared queue, including new arrivals and reclaimed claims. Use foreach for one coordinator over a fixed list.
allowed-tools: Bash, Read, Write, Edit, Agent
argument-hint: (--items <json> | --checkbox <md> | --folder <dir> | --source <spec>) --prompt "<operation>" [--stop-file <path>] [--max-usd N] [--max-retries N]
---

# /agentflow:queue

> Follow [host instructions](../HOSTS.md) once per session.

> **Make it visible:** say in one line that you're draining a queue (id + how many pending).

A queue lives at `.agentflow/queue/<id>/` as files moving through `pending/ → claimed/ → done|failed/`.
A **claim is an atomic rename**, so any number of workers can pull from the same queue concurrently and
only one worker wins each claim. You are **one worker**; the user may launch several (each its own
terminal/session running this skill on the same `<id>`).

## 1. Create the queue (once)

```bash
node "${CLAUDE_PLUGIN_ROOT}/dist/state/queue.js" init <id> \
  (--items <file> | --checkbox <md> | --folder <dir> | --source '<json>') --prompt "<operation>" \
  [--stop-file <path>] [--max-usd N] [--max-retries N] [--force]
```

If the queue already exists (another worker created it), **skip init** and go straight to the drain loop.

## 2. Drain loop (each worker repeats until empty)

1. **Claim** the next item atomically:
   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/dist/state/queue.js" claim <id> [--worker <name>]
   ```
   - `{item: null}` → no item is available. Check `status` for paused, pending or claimed work and report it.
   - `{item: {...}, task_prompt}` → keep the returned `item.claim_token` if present.
2. **Process** the item (dispatch one `Agent`, or do it inline) using `task_prompt` + the item's `data`.
3. **Commit**:
   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/dist/state/queue.js" complete <id> <item-id> [--claim-token <token>] [--result '<json>']
   # or, on failure:
   node "${CLAUDE_PLUGIN_ROOT}/dist/state/queue.js" fail <id> <item-id> [--claim-token <token>] --error "…" [--retry]
   ```
   After `reclaim`, every new claim for that item includes a fresh token. Pass it to both
   `complete` and `fail`, including retries. Omit the option for an ordinary claim.
   On a stale token error, stop processing that item. Never substitute another worker's token.
   Record agent token usage with `budget-add` so a `--max-usd` cap is real.
4. Loop to step 1. Use `status` to confirm that both `pending` and `claimed` are zero.

Check hook trust and session ownership before relying on automatic continuation.

## Operating notes

- **Many terminals**: launch `/agentflow:queue …` (same `<id>`) in each — the rename-claim makes it
  safe. `/agentflow:board` shows the queue; `queue status <id>` shows `pending/claimed/done/failed`.
- **Dynamic work**: `queue add <id> --items <file>` (or `--source`) enqueues more at any time; a drained
  queue reopens.
- **Pause**: `touch <stop-file>` → every worker's next `claim` returns nothing and the Stop hook won't
  resume; remove it to continue. A budget cap (`--max-usd`) pauses the same way.
- **Dead worker**: `queue reclaim <id> --older-than <seconds>` returns items stuck in `claimed/` (older
  than N seconds) back to `pending/` so another worker can pick them up.
