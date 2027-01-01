/**
 * Preserve-chat hook: snapshot the full conversation transcript to disk so it survives context
 * compaction. Wired to `PreCompact` (just before compaction) and `SessionEnd` (final flush).
 *
 * The host passes the hook a JSON payload on stdin including `transcript_path` (the session .jsonl)
 * and `session_id` / `cwd`. We copy the raw transcript to `<cwd>/.agentflow/chat/<session>.jsonl` and
 * render a human-readable `<session>.md` beside it. Never blocks or fails the turn — exits 0 no matter
 * what (a snapshot must not break the session).
 *
 * Two guards keep this from littering the disk: it only writes where `.agentflow/` already exists
 * (the plugin is installed globally, so these hooks fire in every project), and it keeps only the
 * most recent `AGENTFLOW_CHAT_KEEP` sessions (default 5).
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readHookInput } from "./input.js";
/** How many session snapshots to keep; override with AGENTFLOW_CHAT_KEEP. */
const DEFAULT_KEEP = 5;
/**
 * Retention: keep only the N most recent sessions (each is a `<session>.jsonl` + `<session>.md` pair)
 * and prune the rest, so `.agentflow/chat/` can't grow without bound. The snapshot just written is
 * always the newest, so it is never pruned. Best-effort — never fails the turn.
 */
function pruneOldSnapshots(dir, keep) {
    try {
        const newest = new Map(); // session id → newest mtime across its files
        for (const f of readdirSync(dir)) {
            if (!f.endsWith(".jsonl") && !f.endsWith(".md"))
                continue;
            const id = f.replace(/\.(jsonl|md)$/, "");
            newest.set(id, Math.max(newest.get(id) ?? 0, statSync(join(dir, f)).mtimeMs));
        }
        const stale = [...newest.entries()]
            .sort((a, b) => b[1] - a[1]) // newest first
            .slice(keep) // everything past the keep window
            .map(([id]) => id);
        for (const id of stale)
            for (const ext of [".jsonl", ".md"])
                rmSync(join(dir, id + ext), { force: true });
    }
    catch {
        /* pruning is best-effort; a full disk or a locked file must not break the session */
    }
}
/** Render Claude messages or Codex rollout messages. The JSONL snapshot remains verbatim. */
function renderMarkdown(jsonl) {
    const out = ["# Conversation transcript", ""];
    for (const line of jsonl.split(/\r?\n/)) {
        if (!line.trim())
            continue;
        let e;
        try {
            e = JSON.parse(line);
        }
        catch {
            continue;
        }
        if (!e || typeof e !== "object")
            continue;
        // Codex duplicates chat text in event_msg and response_item. Use the latter only.
        const rollout = e["type"] === "response_item";
        if (!rollout && "payload" in e)
            continue;
        const msg = (rollout ? e["payload"] : e["message"]) ?? {};
        if (typeof msg !== "object")
            continue;
        const message = msg;
        const role = message["role"] ?? e["role"] ?? e["type"];
        if (rollout && (message["type"] !== "message" || (role !== "user" && role !== "assistant")))
            continue;
        const content = message["content"] ?? e["content"];
        let text = "";
        if (typeof content === "string")
            text = content;
        else if (Array.isArray(content))
            text = content
                .map((b) => (typeof b === "string" ? b : b?.["text"] ?? ((b?.["type"] && `[${b["type"]}]`) || "")))
                .filter(Boolean)
                .join("\n");
        if (!role && !text.trim())
            continue;
        out.push(`### ${role || "?"}`, "", text.trim(), "");
    }
    return out.join("\n");
}
async function main() {
    const payload = await readHookInput();
    if (!payload || typeof payload.transcript_path !== "string")
        process.exit(0);
    const transcriptPath = payload.transcript_path;
    const cwd = typeof payload.cwd === "string" ? payload.cwd : process.cwd();
    const session = String(payload["session_id"] ?? "session").replace(/[^A-Za-z0-9._-]+/g, "-");
    // Only snapshot in a workspace that ACTUALLY uses Agent Flow. With the plugin installed globally
    // these hooks fire in every project, so creating `.agentflow/` here would litter unrelated repos
    // with multi-MB transcript copies. A run's `init` always creates `.agentflow/` before compaction
    // could matter, so "the directory already exists" is the correct in-use signal.
    const base = join(cwd, ".agentflow");
    if (transcriptPath && existsSync(transcriptPath) && existsSync(base)) {
        try {
            const dir = join(base, "chat");
            mkdirSync(dir, { recursive: true });
            copyFileSync(transcriptPath, join(dir, `${session}.jsonl`));
            writeFileSync(join(dir, `${session}.md`), renderMarkdown(readFileSync(transcriptPath, "utf8")), "utf8");
            const keep = Math.max(1, parseInt(process.env["AGENTFLOW_CHAT_KEEP"] ?? "", 10) || DEFAULT_KEEP);
            pruneOldSnapshots(dir, keep);
        }
        catch {
            /* snapshot is best-effort; never fail the turn */
        }
    }
    process.exit(0);
}
void main();
