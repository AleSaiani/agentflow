import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

function workspace() {
  const cwd = mkdtempSync(join(tmpdir(), "agentflow-host-"));
  mkdirSync(join(cwd, ".git"));
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^(CODEX_|CLAUDE_|AGENTFLOW_)|_STATE_DIR$/.test(key)) delete env[key];
  }
  function run(file: string, args: string[], input: object = {}, host: NodeJS.ProcessEnv = {}) {
    return execFileSync(process.execPath, [resolve("dist", file + ".js"), ...args], {
      cwd, env: { ...env, ...host }, input: JSON.stringify({ cwd, ...input }), encoding: "utf8", stdio: "pipe",
    }).trim();
  }
  const stop = (session_id: string, extra = {}) => run("hook/continue", [], { session_id, ...extra });
  const init = (host: NodeJS.ProcessEnv) => run("state/step", ["init", "job", "--prompt", "test"], {}, host);
  const state = () => JSON.parse(readFileSync(join(cwd, ".agentflow/step/job/state.json"), "utf8"));
  return { cwd, run, stop, init, state, env };
}

for (const key of ["CODEX_THREAD_ID", "CLAUDE_CODE_SESSION_ID"]) {
  test(key + ": only the owning session can spend a continuation", () => {
    const { stop, init, state } = workspace();
    init({ [key]: "first" });
    assert.equal(stop("second"), "");
    assert.equal(stop("first", { agent_id: "nested" }), "");
    assert.equal(stop("first", { hook_event_name: "SubagentStop" }), "");
    assert.equal(state().auto_continues, 0);
    assert.equal(JSON.parse(stop("first")).decision, "block");
    assert.equal(state().auto_continues, 1);
  });
}

test("native background wait pauses just this job without spending continuations", () => {
  const { stop, init, run, state } = workspace();
  init({ CODEX_THREAD_ID: "first" });
  run("runs", ["stop", "job"]);
  assert.equal(stop("first"), "");
  assert.equal(state().auto_continues, 0);
  run("runs", ["resume", "job"]);
  assert.equal(stop("other"), "");
  assert.equal(JSON.parse(stop("first")).decision, "block");
});

test("Codex compaction renders only human and assistant messages once", () => {
  const { cwd, init, run } = workspace();
  init({ CODEX_THREAD_ID: "session" });
  const transcript_path = join(cwd, "rollout.jsonl");
  const rows = [
    { type: "session_meta", payload: { id: "session" } },
    { type: "response_item", payload: { type: "message", role: "user", content: [{ type: "input_text", text: "question" }] } },
    { type: "event_msg", payload: { type: "agent_message", message: "answer" } },
    { type: "response_item", payload: { type: "message", role: "assistant", content: [{ type: "output_text", text: "answer" }] } },
    { type: "response_item", payload: { type: "function_call_output", output: "private tool output" } },
  ];
  const raw = rows.map(row => JSON.stringify(row)).join("\n");
  writeFileSync(transcript_path, raw);
  const payload = { session_id: "session", transcript_path, hook_event_name: "PreCompact" };
  const snapshot = join(cwd, ".agentflow/chat/session");
  run("hook/preserve_chat", [], payload, { AGENTFLOW_CHILD: "1" });
  assert.ok(!existsSync(snapshot + ".jsonl"));
  run("hook/preserve_chat", [], payload);
  assert.equal(readFileSync(snapshot + ".jsonl", "utf8"), raw);
  const md = readFileSync(snapshot + ".md", "utf8");
  assert.match(md, /### user\s+question\s+### assistant\s+answer/);
  assert.equal(md.match(/answer/g)?.length, 1);
  assert.doesNotMatch(md, /response_item|event_msg|private tool output|session_meta/);
});

test("doctor checks the bundle without creating state or displaying session IDs", () => {
  const { cwd, env } = workspace();
  const result = execFileSync(process.execPath, [resolve("skills/doctor/check.mjs")], {
    cwd, env: { ...env, PATH: cwd, CODEX_THREAD_ID: "hidden-session" }, encoding: "utf8",
  });
  const report = JSON.parse(result);
  assert.equal(report.session, "codex");
  assert.doesNotMatch(result, /hidden-session/);
  assert.deepEqual(report.missingFiles, []);
  assert.equal(report.bundledSkills, 28);
  assert.equal(report.optionalRuntimes.codex.loginCheck, "unknown");
  assert.ok(!existsSync(join(cwd, ".agentflow")));
});

test("the parent session owns its pipeline child, including across a pause", () => {
  const { cwd, run, stop, init, state } = workspace();
  const file = join(cwd, "stages.json");
  writeFileSync(file, JSON.stringify([{ type: "primitive", spec: { cmd: "step", init_args: ["--prompt", "test"] } }]));
  run("state/pipe", ["init", "parent", "--stages", file], {}, { CODEX_THREAD_ID: "parent-chat" });
  init({ CLAUDE_CODE_SESSION_ID: "child-chat" });
  run("state/pipe", ["start-primitive-child", "parent", "--child-cmd", "step", "--child-run-id", "job"]);
  assert.equal(stop("child-chat"), "");
  run("runs", ["stop", "parent"]);
  assert.equal(stop("parent-chat"), "");
  assert.equal(state().auto_continues, 0);
  run("runs", ["resume", "parent"]);
  assert.match(JSON.parse(stop("parent-chat")).reason, /step run 'job'/);
  const target = { CODEX_THREAD_ID: "next" };
  assert.throws(() => run("runs", ["resume", "step/job", "--here"], {}, target), /root job/);
  run("runs", ["resume", "pipe/parent", "--here"], {}, target);
  assert.equal(stop("parent-chat"), "");
  assert.match(JSON.parse(stop("next")).reason, /step run 'job'/);
});

test("hostless standalone jobs keep working and invalid hook JSON cannot spend a turn", () => {
  const { cwd, env, init, stop, state } = workspace();
  init({});
  const output = execFileSync(process.execPath, [resolve("dist/hook/continue.js")],
    { input: "{", cwd, env, encoding: "utf8" });
  assert.equal(output, "");
  assert.equal(state().auto_continues, 0);
  assert.equal(JSON.parse(stop("local")).decision, "block");
});

test("resume --here transfers only the named root job and preserves its progress", () => {
  const { init, stop, run, state } = workspace();
  init({ CLAUDE_CODE_SESSION_ID: "before" });
  assert.equal(JSON.parse(stop("before")).decision, "block");
  run("runs", ["stop", "job"]);
  assert.throws(() => run("runs", ["resume", "job", "--here"]), /session/);
  assert.equal(state().paused, true);
  const host = { CODEX_THREAD_ID: "after" };
  assert.throws(() => run("runs", ["resume", "--here"], {}, host), /run-id/);
  assert.throws(() => run("runs", ["resume", "job", "--here"], {}, { ...host, AGENTFLOW_CHILD: "1" }), /child/);
  run("runs", ["resume", "step/job", "--here"], {}, host);
  assert.equal(state().owner_session, "after");
  assert.equal(stop("before"), "");
  assert.equal(state().auto_continues, 1);
  assert.equal(JSON.parse(stop("after")).decision, "block");
});
