import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

function project() {
  const cwd = mkdtempSync(join(tmpdir(), "af-memory-"));
  mkdirSync(join(cwd, ".git"));
  const env = { ...process.env, KNOWLEDGE_DIR: join(cwd, ".agentflow/knowledge"), STEP_STATE_DIR: join(cwd, ".agentflow/step") };
  Object.assign(env, { PIPE_STATE_DIR: join(cwd, ".agentflow/pipe"), QUEUE_STATE_DIR: join(cwd, ".agentflow/queue"),
    AGENTFLOW_DIR: join(cwd, ".agentflow") });
  function cli(file: string, ...args: string[]) {
    return execFileSync(process.execPath, [resolve(file), ...args], { cwd, env, encoding: "utf8", stdio: "pipe" });
  }
  const memory = (...args: string[]) => cli("skills/memory/notes.mjs", ...args);
  const step = (...args: string[]) => cli("dist/state/step.js", ...args);
  return { cwd, memory, step, cli };
}

test("project recall is read-only, scoped by topic and bounded to recent matches", () => {
  const { cwd, memory } = project();
  assert.deepEqual(JSON.parse(memory("recall")).notes, []);
  assert.ok(!existsSync(join(cwd, ".agentflow")));
  for (const text of ["old", "new"]) memory("remember", "--topic", "parser", "--kind", "decision", "--text", text);
  memory("remember", "--topic", "tests", "--kind", "evidence", "--text", "other");
  const result = JSON.parse(memory("recall", "--topic", "parser", "--limit", "1"));
  assert.equal(result.notes.length, 1);
  assert.equal(result.notes[0].text, "new");
  assert.equal(result.notes[0].kind, "decision");
  assert.throws(() => memory("recall", "--limit", "-1"), /limit/);
});

test("changed or missing evidence stays out of current memory", () => {
  const { cwd, memory } = project();
  const file = join(cwd, "example.txt");
  writeFileSync(file, "first");
  memory("remember", "--topic", "app", "--kind", "evidence", "--text", "passed", "--file", "example.txt");
  assert.match(memory("recall"), /passed/);
  writeFileSync(file, "other");
  const changed = memory("recall");
  assert.doesNotMatch(changed, /passed/);
  assert.match(changed, /example.txt/);
  renameSync(file, file + ".old");
  assert.equal(JSON.parse(memory("recall")).stale.length, 1);
  assert.throws(() => memory("remember", "--topic", "app", "--kind", "decision", "--text", "x", "--file", "../outside"), /workspace/);
});

test("handoff reads live progress, keeps notes private to their run and omits prompts", () => {
  const { cwd, memory, step } = project();
  for (const id of ["one", "two"]) step("init", id, "--prompt", "private prompt", "--runtime", "main");
  const scope = ["--run", "step/one"];
  memory("remember", ...scope, "--kind", "attempt", "--text", "Batching failed");
  memory("remember", ...scope, "--kind", "next", "--text", "Try serial execution");
  assert.doesNotMatch(memory("recall"), /Batching/);
  assert.doesNotMatch(memory("recall", "--run", "step/two"), /Batching/);
  const path = join(cwd, ".agentflow/step/one/state.json");
  const initial = readFileSync(path, "utf8");
  const handoff = memory("handoff", ...scope);
  assert.match(handoff, /pending/);
  assert.match(handoff, /Batching failed/);
  assert.match(handoff, /Try serial execution/);
  assert.doesNotMatch(handoff, /private prompt/);
  assert.equal(readFileSync(path, "utf8"), initial);
  step("start", "one");
  assert.match(memory("handoff", ...scope), /in_progress/);
  assert.throws(() => memory("recall", "--run", "step/.."), /run/);
});

test("reusing a run id keeps earlier notes out of the new checkpoint", () => {
  const { step, memory } = project();
  const args = ["init", "again", "--prompt", "test"];
  step(...args);
  memory("remember", "--run", "step/again", "--kind", "next", "--text", "obsolete");
  step(...args, "--force");
  assert.doesNotMatch(memory("handoff", "--run", "step/again"), /obsolete/);
});

test("workflow handoff reports the active child, pause and task-specific notes", () => {
  const { cwd, cli, step, memory } = project();
  const file = join(cwd, "stages.json");
  writeFileSync(file, JSON.stringify([{ name: "check", type: "primitive", spec: { cmd: "step", init_args: ["--prompt", "test"] } }]));
  const pipe = (...args: string[]) => cli("dist/state/pipe.js", ...args);
  pipe("init", "flow", "--stages", file);
  step("init", "child", "--prompt", "test");
  pipe("start-primitive-child", "flow", "--child-cmd", "step", "--child-run-id", "child");
  cli("dist/runs.js", "stop", "pipe/flow");
  for (const topic of ["first", "second"])
    memory("remember", "--run", "pipe/flow", "--topic", topic, "--text", topic + " task");
  const report = memory("handoff", "--run", "pipe/flow", "--topic", "second");
  assert.match(report, /Paused/);
  assert.match(report, /Stage 1\/1 .*check/);
  assert.match(report, /step\/child/);
  assert.match(report, /second task/);
  assert.doesNotMatch(report, /first task/);
});

test("queue handoff reflects the live claim without copying task payloads", () => {
  const { cwd, cli, memory } = project();
  const file = join(cwd, "items.json");
  writeFileSync(file, JSON.stringify([{ id: "a", data: { message: "private task contents" } }, { id: "b" }]));
  cli("dist/state/queue.js", "init", "work", "--items", file, "--prompt", "test");
  cli("dist/state/queue.js", "claim", "work");
  const report = memory("handoff", "--run", "queue/work");
  assert.match(report, /pending 1, claimed 1, done 0, failed 0/);
  assert.doesNotMatch(report, /private task contents/);
});
