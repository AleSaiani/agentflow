import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";

function fixture() {
  const cwd = mkdtempSync(join(tmpdir(), "af-backlog-"));
  mkdirSync(join(cwd, ".git"));
  const env = { ...process.env, FOREACH_STATE_DIR: join(cwd, ".agentflow/foreach") };
  function cli(path: string, ...args: string[]) {
    const out = execFileSync(process.execPath, [resolve(path), ...args],
      { cwd, env, input: "{}", stdio: "pipe", encoding: "utf8" });
    return JSON.parse(out || "null");
  }
  function plan(input: unknown, ...args: string[]) {
    const file = typeof input === "string" ? "tasks.md" : "tasks.json";
    writeFileSync(join(cwd, file), typeof input === "string" ? input : JSON.stringify(input));
    return cli("skills/backlog/plan.mjs", file, ...args);
  }
  const each = (...args: string[]) => cli("dist/state/foreach.js", ...args);
  return { cwd, plan, each, cli };
}

test("serial continuation returns to the current claim without recommending a reset", () => {
  const { cwd, each, cli } = fixture();
  writeFileSync(join(cwd, "tasks.json"), '[{"id":"a"}]');
  each("init", "job", "--items", "tasks.json", "--serial", "--execution", "main-thread");
  each("claim-serial", "job");
  const hook = cli("dist/hook/continue.js");
  assert.match(hook.reason, /claim-serial/);
  assert.doesNotMatch(hook.reason, /reset/);
});

test("Markdown planning respects checkmarks and ignores executable task overrides", () => {
  const { cwd, plan } = fixture();
  const report = plan("- [x] old\n- [ ] New task {id: new, depends: old, prompt: override, model: override}\n- [ ] Other {depends: missing}");
  assert.equal(report.total, 3);
  assert.deepEqual(report.done, ["old"]);
  assert.deepEqual(report.selected, ["new"]);
  assert.deepEqual(report.held[0].blockers, ["missing"]);
  assert.ok(!JSON.stringify(report).includes("override"));
  assert.ok(!existsSync(join(cwd, ".agentflow")));
});

test("GitHub admission, ownership and pins precede bug and age ordering", () => {
  const { plan } = fixture();
  const issues = Array.from({ length: 8 }, (_, i) => ({
    number: i + 1, title: "Work", state: "OPEN", createdAt: "2026-01-0" + (8-i) + "T00:00:00Z",
    author: { login: i === 4 ? "outsider" : "owner" },
    assignees: i === 1 ? [{ login: "me" }] : i === 2 ? [{ login: "other" }] : [],
    labels: i === 0 ? [{ name: "bug" }] : i === 3 ? [{ name: "decision" }] : [],
  }));
  const result = plan(issues, "--source", "github", "--scope", "org/repo", "--author", "owner",
    "--me", "me", "--pin", "6", "--max-tasks", "4");
  assert.deepEqual(result.selected, ["2", "6", "1", "8"]);
  assert.deepEqual(result.deferred, ["7"]);
  assert.deepEqual(result.held.map((row: {id:string}) => row.id), ["3", "4", "5"]);
  assert.equal(result.items[0].data.scope, "org/repo");
});

test("Jira needs every blocker resolved and ignores outward blocks", () => {
  const { plan } = fixture();
  const issue = (key: string, done = false) => ({ key, fields: {
    summary: key, status: { statusCategory: { key: done ? "done" : "new" } }, assignee: null,
    labels: [], issuelinks: [] as object[],
  } });
  const a = issue("X-1", true), b = issue("X-2"), c = issue("X-3");
  const type = { inward: "is blocked by", outward: "blocks" };
  c.fields.issuelinks = [{ type, inwardIssue: a }, { type, inwardIssue: b }];
  b.fields.issuelinks = [{ type, outwardIssue: { key: c.key } }];
  const args = ["--source", "jira", "--scope", "demo/X"];
  const first = plan({ issues: [a,b,c], isLast: true }, ...args);
  assert.deepEqual(first.selected, ["X-2"]);
  assert.deepEqual(first.held[0].blockers, ["X-2"]);
  b.fields.status.statusCategory.key = "done";
  assert.deepEqual(plan([a,b,c], ...args).selected, ["X-3"]);
  assert.throws(() => plan({ issues: [a], isLast: false }, ...args), /incomplete/);
});

test("unresolved cycles, blocked labels and missing IDs cannot enter a PR", () => {
  const { plan } = fixture();
  const rows = [{ id: "a", title: "A", depends: ["b"] }, { id: "b", title: "B", depends: ["a"] },
    { id: "c", title: "C", labels: ["blocked"] }];
  assert.equal(plan(rows).held.length, 3);
  assert.throws(() => plan([...rows, rows[0]]), /duplicate/i);
  assert.throws(() => plan([{ title: "unknown" }]), /id/i);
});

test("groups need pairwise similarity and keep separate acceptance criteria and issue limits", () => {
  const { plan } = fixture();
  const rows = [["a"], ["a","b"], ["b"], ["a"], ["a"]].map((files, i) => ({
    id: "i"+i, title: "Repair", component: "parser", files, acceptance: ["test"+i], separate: i === 3,
  }));
  const report = plan(rows, "--group-size", "3", "--max-tasks", "4");
  assert.deepEqual(report.selected, ["i0","i1","i2","i3"]);
  assert.deepEqual(report.deferred, ["i4"]);
  assert.deepEqual(report.items.map((g: {data:{issues:unknown[]}}) => g.data.issues.length), [2,1,1]);
  assert.deepEqual(report.items[0].data.issues[1].acceptance, ["test1"]);
  assert.deepEqual(plan(rows, "--group-size", "2").items.map((g: {data:{issues:unknown[]}}) => g.data.issues.length), [2,1,1,1]);
});

test("saved groups resume serially without repeating completed issues", () => {
  const { plan, each } = fixture();
  const input = [{ id: "a", title: "A", cause: "same" }, { id: "b", title: "B", cause: "same" },
    { id: "c", title: "C" }];
  const args = ["--group-size", "2", "--save-items", "ready.json"];
  const report = plan(input, ...args);
  assert.throws(() => plan(input, ...args), /EEXIST/);
  each("init", "work", "--items", "ready.json", "--serial", "--execution", "main-thread");
  const first = each("claim-serial", "work").item;
  assert.equal(first.data.issues.length, 2);
  assert.equal(each("claim-serial", "work").item.attempts, 1);
  each("complete", "work", first.id, "--result", JSON.stringify({ a: "pass", b: "pass" }));
  assert.equal(each("claim-serial", "work").item.id, report.items[1].id);
});

test("Jira context issues resolve blockers without expanding sprint scope", () => {
  const { plan } = fixture();
  const ticket = (key: string) => ({ key, fields: {
    summary: "check", status: { statusCategory: { key: "new" } }, reporter: { accountId: "trusted" },
    assignee: null, labels: [], issuelinks: [] as object[],
  } });
  const blocker = { ...ticket("X-10"), contextOnly: true };
  const task = ticket("X-5");
  task.fields.issuelinks.push({ type: { inward: "depends on" }, inwardIssue: { key: "X-10" } });
  const args = ["--source", "jira", "--scope", "test/sprint", "--blocked-by", "depends on", "--author", "trusted"];
  const first = plan([blocker, task], ...args);
  assert.deepEqual(first.selected, []);
  assert.deepEqual(first.held.find((t: {id:string}) => t.id === task.key).blockers, ["X-10"]);
  blocker.fields.status.statusCategory.key = "done";
  assert.deepEqual(plan([blocker, task], ...args).selected, ["X-5"]);
});

test("incompatible release targets and conflicting causes split similar issues", () => {
  const { plan } = fixture();
  const base = { component: "parser", files: ["parse.ts"], cause: "offset", title: "bug", target: "main" };
  const report = plan([{ ...base, id: "a" }, { ...base, id: "b", target: "lts" },
    { ...base, id: "c", cause: "encoding", priority: 1 }], "--group-size", "3");
  assert.deepEqual(report.selected, ["c","a","b"]);
  assert.equal(report.items.length, 3);
});

test("planner rejects ambiguous pins and invalid limits before saving items", () => {
  const { cwd, plan } = fixture();
  const input = [{ id: "a", title: "A" }];
  assert.throws(() => plan(input, "--pin", "missing", "--save-items", "out.json"), /pin/);
  assert.throws(() => plan(input, "--group-size", "0", "--save-items", "out.json"), /group-size/);
  assert.ok(!existsSync(join(cwd, "out.json")));
});
