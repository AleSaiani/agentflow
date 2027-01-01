// Private helper for the memory skill. State remains authoritative for progress.
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import { die, findWorkspaceRoot, isGloballyPaused, isPaused, knowledgeDir, loadState, statePath } from "../../dist/common.js";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    run: { type: "string" }, topic: { type: "string" }, kind: { type: "string" },
    text: { type: "string" }, file: { type: "string", multiple: true }, limit: { type: "string", default: "5" },
  },
});
const [action] = positionals;
if (positionals.length !== 1 || !["remember", "recall", "handoff"].includes(action))
  die("Use remember, recall or handoff");
const limit = Number(values.limit);
if (!Number.isInteger(limit) || limit < 1 || limit > 20) die("Invalid limit (1-20)");
const kinds = ["context", "decision", "attempt", "evidence", "next"];
if (values.kind !== undefined && !kinds.includes(values.kind)) die("Invalid note kind");
const topic = values.topic?.trim();
if (topic !== undefined && (!topic || topic.length > 120 || /[\r\n]/.test(topic))) die("Invalid topic");

const root = realpathSync(findWorkspaceRoot());
function inside(path) {
  const part = relative(root, path);
  if (!part || isAbsolute(part) || part === ".." || part.startsWith(".." + sep))
    die("Evidence must be a file inside the workspace");
  return part;
}

function fingerprint(file) {
  const path = resolve(root, file);
  inside(path);
  const target = realpathSync(path);
  inside(target);
  if (!statSync(target).isFile()) return null;
  return createHash("sha256").update(readFileSync(target)).digest("hex");
}

function changed(ref) {
  try {
    return fingerprint(ref.file) !== ref.hash;
  } catch (error) {
    if (["ENOENT", "EACCES", "EPERM", "ENOTDIR"].includes(error.code)) return true;
    throw error;
  }
}

function lookup(key) {
  const [cmd, id, ...extra] = key.split("/");
  if (!["step", "pipe", "foreach", "group", "iterate", "enumerate", "queue", "reduce"].includes(cmd) ||
      extra.length || !id || id === "." || id === ".." || /[\\:\r\n]/.test(id))
    die("Expected --run primitive/id");
  const path = statePath(cmd, id);
  const state = loadState(path);
  if (state.cmd !== cmd || state.run_id !== id) die("Mismatched run state");
  return { path, state };
}

const job = values.run === undefined ? null : lookup(values.run);
const log = job ? join(dirname(job.path), "memory.jsonl") : join(knowledgeDir(), "memory.jsonl");
const instance = job?.state.instance_id ?? job?.state.created_at ?? null;
if (action === "remember") {
  const text = values.text?.trim();
  if (!text || text.length > 2000) die("Expected --text with 1-2000 characters");
  if (!job && !topic) die("Project notes require --topic");
  const files = (values.file ?? []).map(file => {
    const hash = fingerprint(file);
    if (!hash) die("Expected a regular evidence file");
    return { file: inside(resolve(root, file)), hash };
  });
  const entry = { at: new Date().toISOString(), instance, topic, kind: values.kind ?? "context", text, files };
  mkdirSync(dirname(log), { recursive: true });
  appendFileSync(log, JSON.stringify(entry) + "\n", "utf8");
  console.log(JSON.stringify({ saved: true, scope: values.run ?? "project", at: entry.at }));
  process.exit(0);
}

if (action === "handoff" && !job) die("Handoff requires --run primitive/id");
const notes = [];
const stale = [];
const lines = existsSync(log) ? readFileSync(log, "utf8").split(/\r?\n/) : [];
for (const line of lines.reverse()) {
  if (!line) continue;
  const entry = JSON.parse(line);
  if (entry.instance !== instance || (topic && entry.topic !== topic) ||
      (values.kind && entry.kind !== values.kind)) continue;
  const files = entry.files.filter(changed).map(ref => ref.file);
  if (files.length) {
    if (stale.length < limit) stale.push({ at: entry.at, topic: entry.topic, files });
    continue;
  }
  notes.push({ at: entry.at, topic: entry.topic, kind: entry.kind, text: entry.text, files: entry.files.map(ref => ref.file) });
  if (notes.length === limit) break;
}

if (action === "recall") {
  console.log(JSON.stringify({ scope: values.run ?? "project", notes, stale }));
} else {
  const s = job.state;
  const lines = ["# " + values.run, "", "Status — " + s.status, "Checkpoint — " + s.updated_at];
  if (isGloballyPaused() || isPaused(s)[0]) lines.push("Paused");
  if (s.cmd === "pipe") {
    const stage = s.stages[s.stage_index];
    if (stage) {
      lines.push("Stage " + (s.stage_index + 1) + "/" + s.stages.length + " — " + stage.name + " (" + stage.status + ")");
      if (stage.child_run_id) lines.push("Child — " + stage.child_cmd + "/" + stage.child_run_id);
    }
  }
  if (s.cmd === "foreach") {
    const items = Object.values(s.items);
    lines.push("Items completed — " + items.filter(item => item.status === "done").length + "/" + items.length);
  }
  if (s.cmd === "queue") {
    const counts = ["pending", "claimed", "done", "failed"].map(status => {
      const count = readdirSync(join(dirname(job.path), status)).filter(f => f.endsWith(".json")).length;
      return status + " " + count;
    });
    lines.push("Queue — " + counts.join(", "));
  }
  if (s.cmd === "iterate") lines.push("Iterations — " + s.iteration_count);
  lines.push("", "## Recent notes");
  for (const n of notes) lines.push("- " + n.at + " [" + n.kind + (n.topic ? " / " + n.topic : "") + "] " + n.text + (n.files.length ? " (" + n.files.join(", ") + ")" : ""));
  if (stale.length) lines.push("", "## Recheck changed evidence", ...stale.map(n => "- " + n.files.join(", ")));
  console.log(lines.join("\n"));
}
