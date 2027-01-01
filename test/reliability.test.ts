import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { runBash } from "../dist/shell.js";
import { extractResult } from "../dist/state/step.js";

function sandbox() {
  const cwd = mkdtempSync(join(tmpdir(), "agentflow-reliability-"));
  mkdirSync(join(cwd, ".git"));
  const env = { ...process.env, STEP_CODEX_BIN: process.execPath, PIPE_STATE_DIR: join(cwd, "pipes"),
    STEP_STATE_DIR: join(cwd, "steps") };
  // Node treats the first Codex argument ("exec") as the script name.
  const stub = (body: string) => writeFileSync(join(cwd, "exec"), body);
  const run = (cmd: string, ...args: string[]) => JSON.parse(execFileSync(process.execPath,
    [resolve("dist/state", cmd + ".js"), ...args], { cwd, env, encoding: "utf8", stdio: "pipe" }));
  return { cwd, env, stub, run };
}

test("workflow preview leaves no resumable state and preserves an existing run", () => {
  const { cwd, env, run } = sandbox();
  const file = join(cwd, "wf.json");
  writeFileSync(file, JSON.stringify({ config: { auto_continue: true },
    stages: [{ name: "one", type: "json", spec: { value: "{{params.key}}" } }] }));
  const preview = () => run("pipe", "plan", "preview", "--workflow", file, "--param", "key=hello");
  assert.equal(preview().plan[0].value, "hello");
  assert.ok(!existsSync(env.PIPE_STATE_DIR));
  assert.equal(execFileSync(process.execPath, [resolve("dist/hook/continue.js")],
    { cwd, env, encoding: "utf8", input: "{}" }), "");
  const { path } = run("pipe", "init", "preview", "--workflow", file);
  const original = readFileSync(path, "utf8");
  preview();
  assert.equal(readFileSync(path, "utf8"), original);
});

test("gdpr-domain selects only the requested runtime and routes its result to the report", () => {
  const { cwd, run } = sandbox();
  const plan = (mode: string) => run("pipe", "plan", "dual", "--workflow",
    resolve("workflows/gdpr-domain/WORKFLOW.md"), "--param", "domain=example.test", "--param", "dual=" + mode).plan;
  for (const [mode, loggedIn, expected] of [
    ["claude-cli", false, "claude-cli"], ["codex-cli", false, "codex-cli"],
    ["none", true, null], ["auto", false, null], ["auto", true, "codex-cli"],
  ] as const) {
    const stages = plan(mode);
    const stage = (name: string) => stages.find((s: { name: string }) => s.name === name);
    const bash = (command: string) => runBash(
      `codex() { return ${loggedIn ? 0 : 1}; }\nnode() { printf '%s' "$GDPR_DUAL_VERDICTS"; }\n${command}`,
      cwd, process.env);
    const build = bash(stage("build-dual-assess").when);
    assert.equal(build.status, expected ? 0 : 1, mode);
    const input = mode + "-" + loggedIn + ".json";
    if (expected) writeFileSync(join(cwd, input), "[]");
    const selected = ["dual-assess", "dual-claude"].map(stage).filter(s =>
      bash(s.when.replace("{{stages.build-dual-assess.result_pointer}}", input)).status === 0);
    assert.deepEqual(selected.map(s => s.init_args[1]), expected ? [expected] : []);
    if (expected) {
      const report = stage("report").command.replace("{{stages." + selected[0].name + ".result_pointer}}", "review.json");
      assert.equal(bash('PIPE_OUTPUT_PATH=out.txt\n' + report).status, 0);
      assert.equal(readFileSync(join(cwd, "out.txt"), "utf8"), "review.json");
    }
  }
  assert.throws(() => plan("typo"), /not in enum/);
});

test("CLI results distinguish provider errors from successful responses", () => {
  assert.equal(extractResult('{"result":"failed","is_error":true}', "claude-cli"), "");
  assert.equal(extractResult('{"result":"answer"}', "claude-cli"), "answer");
  assert.equal(extractResult('{"type":"item.completed","item":{"type":"agent_message","text":"ok"}}', "codex-cli"), "ok");
});

test("a missing step input fails before invoking the runtime", () => {
  const { cwd, stub, run } = sandbox();
  stub('require("node:fs").writeFileSync("called", "yes"); console.log("unexpected")');
  run("step", "init", "s", "--runtime", "codex-cli", "--prompt", "test", "--input", "missing.txt");
  const result = run("step", "run", "s");
  assert.equal(result.status, "failed");
  assert.match(result.error, /missing.txt/);
  assert.ok(!existsSync(join(cwd, "called")));
  assert.equal(run("step", "status", "s").run_status, "failed");
});

test("Codex event streams without a final message cannot complete a step", () => {
  const { stub, run } = sandbox();
  stub('console.log(JSON.stringify({type:"turn.completed"}))');
  run("step", "init", "s", "--runtime", "codex-cli", "--prompt", "test");
  assert.equal(run("step", "run", "s").status, "failed");
});

test("CLI step timeout persists failure", () => {
  const { env, stub, run } = sandbox();
  Object.assign(env, { STEP_TIMEOUT_MS: "500" });
  stub('process.stdin.resume(); process.stdin.on("end", () => setTimeout(() => process.exit(1), 5000))');
  run("step", "init", "s", "--runtime", "codex-cli", "--prompt", "test");
  const result = run("step", "run", "s");
  assert.equal(result.status, "failed");
  assert.match(result.error, /timed out/i);
  assert.equal(run("step", "status", "s").run_status, "failed");
});

test("global .claude does not capture an unrelated workspace", () => {
  const home = mkdtempSync(join(tmpdir(), "agentflow-home-"));
  const cwd = join(home, "work");
  mkdirSync(join(home, ".claude"));
  mkdirSync(cwd);
  const script = 'import {findWorkspaceRoot} from "' + new URL("../dist/common.js", import.meta.url).href +
    '"; console.log(findWorkspaceRoot())';
  const root = () => execFileSync(process.execPath, ["--input-type=module", "-e", script],
    { cwd, env: { ...process.env, HOME: home, USERPROFILE: home }, encoding: "utf8" }).trim();
  assert.equal(root(), cwd);
  mkdirSync(join(home, ".git"));
  assert.equal(root(), home);
});
