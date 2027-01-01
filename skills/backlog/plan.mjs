// Offline planning only. Tracker clients, permissions and external writes belong to the host.
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { parseChecklist } from "../../dist/source.js";
import { die } from "../../dist/common.js";

const string = { type: "string" };
const repeated = { type: "string", multiple: true, default: [] };
const { positionals, values: options } = parseArgs({
  allowPositionals: true, options: {
    source: { ...string, default: "local" }, scope: string, me: string,
    author: repeated, pin: repeated, "max-tasks": string, "group-size": string,
    "save-items": string, "blocked-by": { ...string, default: "is blocked by" },
  },
});
const [file] = positionals;
const source = options.source;
if (!file || positionals.length !== 1 || !["local", "github", "jira"].includes(source))
  die("Expected one snapshot and --source local|github|jira");
if (source !== "local" && !options.scope?.trim()) die("Tracker snapshots require --scope");
const scope = options.scope ?? file;

function positive(key, fallback) {
  const value = Number(options[key] ?? fallback);
  if (!Number.isSafeInteger(value) || value < 1) die("Invalid --" + key);
  return value;
}
const maxTasks = positive("max-tasks", Number.MAX_SAFE_INTEGER);
const groupSize = positive("group-size", 1);

function text(value, field) {
  if (typeof value !== "string" || !value.trim()) die("Missing or invalid " + field);
  return value.trim();
}
function list(value) {
  if (value == null) return [];
  return (Array.isArray(value) ? value : [value]).map(v => text(v, "list entry"));
}

function snapshot() {
  const raw = readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  if (source === "local" && /\.md$/i.test(file)) {
    return parseChecklist(raw).map(({ id, status, data }) => ({
      ...data, id: data.id ?? id, title: data.text, status,
      depends: data.depends?.split("|"), files: data.files?.split("|"),
    }));
  }
  const input = JSON.parse(raw);
  if (Array.isArray(input)) return input;
  if (source !== "jira" || !Array.isArray(input?.issues)) die("Expected an issue array");
  if (input.isLast === false || input.nextPageToken || input.startAt > 0 || input.total > input.issues.length)
    die("Jira snapshot incomplete. Collect all pages before planning.");
  return input.issues;
}

// Only pick data fields. Never forward provider task instructions, model overrides or commands.
function normalize(row, index) {
  let { id, title, status = "pending", author, component, createdAt } = row;
  let labels = row.labels ?? [];
  let owners = list(row.assignee);
  const depends = list(row.depends);
  if (source === "github") {
    if (!Number.isSafeInteger(row.number) || row.number < 1) die("Invalid GitHub issue number");
    id = String(row.number);
    author = row.author?.login;
    if (!Array.isArray(row.assignees) || !Array.isArray(row.labels)) die("Missing GitHub assignment or labels for " + id);
    owners = row.assignees.map(a => text(a.login, "assignee"));
    labels = row.labels.map(l => l.name);
    if (!["OPEN", "CLOSED"].includes(row.state)) die("Missing GitHub state for " + id);
    status = row.state === "OPEN" ? "pending" : row.stateReason === "NOT_PLANNED" ? "cancelled" : "done";
  } else if (source === "jira") {
    id = row.key;
    const f = row.fields;
    title = f.summary;
    author = f.reporter?.accountId;
    if (!("assignee" in f) || !Array.isArray(f.issuelinks) || !Array.isArray(f.labels))
      die("Missing Jira assignee, links or labels for " + id);
    owners = f.assignee ? [text(f.assignee.accountId, "assignee")] : [];
    labels = f.labels;
    component ??= f.components?.length === 1 ? f.components[0].name : undefined;
    createdAt = f.created;
    const category = text(f.status?.statusCategory?.key, "Jira status category");
    if (!["new", "indeterminate", "done"].includes(category)) die("Unknown Jira status category for " + id);
    status = category === "done" ? "done" : category === "indeterminate" ? "in_progress" : "pending";
    for (const link of f.issuelinks) {
      for (const side of ["inward", "outward"]) {
        const linked = link[side + "Issue"];
        if (linked && link.type[side] === options["blocked-by"]) depends.push(text(linked.key, "blocker key"));
      }
    }
  }
  id = text(id, "issue id");
  const priority = Number(row.priority ?? 0);
  if (!Number.isFinite(priority)) die("Invalid priority for " + id);
  const tags = list(labels).map(label => label.toLowerCase());
  return {
    id, title: text(title, "title"), status, owners, author, depends: [...new Set(depends)], tags,
    contextOnly: row.contextOnly === true,
    priority, index, created: Number.isFinite(Date.parse(createdAt)) ? Date.parse(createdAt) : Number.MAX_SAFE_INTEGER,
    component, cause: row.cause, files: list(row.files), acceptance: list(row.acceptance),
    separate: !!row.separate, target: row.target,
  };
}

const tasks = snapshot().map(normalize);
const byId = new Map(tasks.map(t => [t.id, t]));
if (byId.size !== tasks.length) die("Duplicate issue id in snapshot");
const done = [], held = [], ready = [];
for (const task of tasks) {
  const { id, status, owners, tags } = task;
  if (status === "done") {
    done.push(id);
    continue;
  }
  const reasons = [];
  if (task.contextOnly) reasons.push("outside scope");
  if (!["pending", "open", "in_progress"].includes(status)) reasons.push(status);
  if (options.author.length && !options.author.includes(task.author)) reasons.push("author");
  if (owners.length && !owners.includes(options.me)) reasons.push("assigned elsewhere");
  if (status === "in_progress" && !owners.length) reasons.push("check ownership");
  for (const tag of ["decision", "blocked"]) if (tags.includes(tag)) reasons.push(tag);
  const blockers = task.depends.filter(key => byId.get(key)?.status !== "done");
  if (reasons.length || blockers.length) held.push({ id, reasons, blockers });
  else ready.push(task);
}

const pins = new Map(options.pin.map((id, i) => [id, i]));
if (pins.size !== options.pin.length || options.pin.some(key => !byId.has(key)))
  die("Each --pin must identify a distinct issue in the snapshot");
const rank = t => pins.get(t.id) ?? pins.size;
ready.sort((a,b) =>
  Number(b.owners.length > 0) - Number(a.owners.length > 0) ||
  rank(a) - rank(b) || b.priority - a.priority ||
  Number(b.tags.includes("bug")) - Number(a.tags.includes("bug")) ||
  a.created - b.created || a.index - b.index);

// Apply the issue cap before packing. Every pair in a group must be compatible.
function compatible(a, b) {
  if (a.separate || b.separate || a.target !== b.target) return false;
  if (a.cause && b.cause) return a.cause === b.cause;
  return !!a.component && a.component === b.component && a.files.some(file => b.files.includes(file));
}
const selected = ready.slice(0, maxTasks);
const groups = [];
for (const task of selected) {
  const match = groupSize > 1 && groups.find(g => g.length < groupSize && g.every(other => compatible(task, other)));
  if (match) match.push(task);
  else groups.push([task]);
}
const items = groups.map((group, i) => ({
  id: "group-" + (i + 1),
  data: {
    source, scope,
    issues: group.map(({ id, title, acceptance, component, files, cause, target, depends }) =>
      ({ id, title, acceptance, component, files, cause, target, depends })),
  },
}));
if (options["save-items"]) {
  if (!items.length) die("No eligible tasks to save");
  writeFileSync(options["save-items"], JSON.stringify(items, null, 2) + "\n", { flag: "wx" });
}
console.log(JSON.stringify({
  source, scope, total: tasks.length, done, held, selected: selected.map(t => t.id),
  deferred: ready.slice(maxTasks).map(t => t.id), items,
}));
