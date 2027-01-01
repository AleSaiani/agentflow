import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "af-parallel-"));
  const cwd = join(root, "main checkout");
  mkdirSync(cwd);
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^(GIT_|AGENTFLOW_|CLAUDE_|CODEX_)|_STATE_DIR$/.test(key)) delete env[key];
  }
  Object.assign(env, { HOME: root, USERPROFILE: root, GIT_AUTHOR_NAME: "Fixture", GIT_COMMITTER_NAME: "Fixture",
    GIT_AUTHOR_EMAIL: "fixture@example.invalid", GIT_COMMITTER_EMAIL: "fixture@example.invalid" });
  const git = (dir: string, ...args: string[]) => execFileSync("git", ["-C", dir, ...args],
    { cwd, env, encoding: "utf8", stdio: "pipe" }).trim();
  const each = (...args: string[]) => JSON.parse(execFileSync(process.execPath, [resolve("dist/state/foreach.js"), ...args],
    { cwd, env, encoding: "utf8", stdio: "pipe" }));
  return { root, cwd, env, git, each };
}

test("parallel resume reconciles existing work before claiming more", () => {
  const { root, cwd, env, each } = fixture();
  mkdirSync(join(cwd, ".git"));
  const items = join(root, "groups.json");
  writeFileSync(items, JSON.stringify(["parser","docs"].map(id => ({
    id, data: { branch: "review/" + id, path: join(root, "my trees", id) },
  }))));
  each("init", "wave", "--items", items, "--concurrency", "2", "--chunk-size", "1",
    "--prompt", "Follow agentflow:parallel with two independent groups");
  each("claim", "wave", "--count", "2");
  each("complete", "wave", "docs", "--result", '{"checks":"passed"}');
  const stop = execFileSync(process.execPath, [resolve("dist/hook/continue.js")],
    { cwd, env, input: "{}", encoding: "utf8" });
  const { reason } = JSON.parse(stop);
  assert.match(reason, /list wave --status in_progress/);
  assert.doesNotMatch(reason, /reset/);
  const active = each("list", "wave", "--status", "in_progress");
  assert.equal(active.length, 1);
  assert.equal(active[0].data.path, join(root, "my trees", "parser"));
  assert.equal(active[0].attempts, 1);
  assert.equal(each("status", "wave").done, 1);
});

test("the documented native Git workflow isolates edits and detects conflicts without touching the parent", () => {
  const { root, cwd, env, git } = fixture();
  const guide = readFileSync(resolve("skills/parallel/SKILL.md"), "utf8");
  const taskRoot = join(root, "configured worktrees", "sample");
  const parser = join(taskRoot, "parser"), docs = join(taskRoot, "docs");
  git(cwd, "init", "-b", "main");
  function commit(dir: string, message: string) {
    assert.equal(git(dir, "rev-parse", "--absolute-git-dir").replaceAll("\\", "/").startsWith(cwd.replaceAll("\\", "/") + "/.git"), true);
    assert.equal(git(dir, "remote"), "");
    assert.match(git(dir, "var", "GIT_AUTHOR_IDENT"), /^Fixture <fixture@example\.invalid>/);
    assert.match(git(dir, "var", "GIT_COMMITTER_IDENT"), /^Fixture <fixture@example\.invalid>/);
    git(dir, "add", "parser.txt", "docs.txt");
    git(dir, "commit", "-m", message);
  }
  writeFileSync(join(cwd, "parser.txt"), "base\n");
  writeFileSync(join(cwd, "docs.txt"), "base\n");
  commit(cwd, "Seed synthetic fixture");
  const base = git(cwd, "rev-parse", "--verify", "main^{commit}");
  writeFileSync(join(cwd, "parser.txt"), "parent edit\n");
  const parentStatus = git(cwd, "status", "--short", "--branch");
  assert.ok(guide.includes('git worktree add -b "<branch>" "<absolute-path>" "<base-commit>"'));
  for (const [branch, path] of [["review/parser", parser], ["review/docs", docs]] as const) {
    git(cwd, "check-ref-format", "--branch", branch);
    git(cwd, "worktree", "add", "-b", branch, path, base);
    assert.equal(git(path, "rev-parse", "HEAD"), base);
    assert.equal(git(path, "status", "--short", "--branch"), "## " + branch);
  }
  const listing = git(cwd, "worktree", "list", "--porcelain");
  assert.ok(listing.includes("branch refs/heads/review/parser"));
  assert.ok(listing.includes("branch refs/heads/review/docs"));
  writeFileSync(join(parser, "parser.txt"), "new parser\n");
  writeFileSync(join(docs, "docs.txt"), "new docs\n");
  writeFileSync(join(parser, "extra.txt"), "outside the planned scope\n");
  assert.equal(git(parser, "diff", "--name-only", "--no-renames", base), "parser.txt");
  assert.equal(git(parser, "ls-files", "--others", "--exclude-standard"), "extra.txt");
  assert.ok(!existsSync(join(docs, "extra.txt")));
  assert.equal(readFileSync(join(docs, "parser.txt"), "utf8").trim(), "base");
  commit(parser, "Change parser");
  commit(docs, "Update docs");
  assert.ok(guide.includes('git merge-tree --write-tree "<tip-a>" "<tip-b>"'));
  const check = ["merge-tree", "--write-tree", "review/parser", "review/docs"];
  const combined = git(cwd, ...check);
  assert.equal(git(cwd, "show", combined + ":parser.txt"), "new parser");
  assert.equal(git(cwd, "show", combined + ":docs.txt"), "new docs");
  writeFileSync(join(docs, "parser.txt"), "conflicting edit\n");
  commit(docs, "Reproduce competing parser edits");
  const conflict = spawnSync("git", check, { cwd, env, encoding: "utf8" });
  assert.equal(conflict.status, 1);
  assert.match(conflict.stdout, /parser\.txt/);
  assert.equal(git(cwd, "status", "--short", "--branch"), parentStatus);
  assert.equal(git(cwd, "rev-parse", "HEAD"), base);
  assert.equal(readFileSync(join(cwd, "parser.txt"), "utf8"), "parent edit\n");
});
