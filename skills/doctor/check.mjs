import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const has = path => existsSync(join(root, path));
const skills = readdirSync(join(root, "skills")).filter(name => has(`skills/${name}/SKILL.md`));
const required = ["dist/common.js", "dist/shell.js", "dist/state/pipe.js", "dist/hook/continue.js",
  "dist/hook/preserve_chat.js", "dist/hook/input.js", "hooks/hooks.json", "skills/HOSTS.md",
  "skills/memory/SKILL.md", "skills/memory/notes.mjs",
  "skills/backlog/SKILL.md", "skills/backlog/plan.mjs", "skills/backlog/sources.md",
  "skills/parallel/SKILL.md", "skills/develop/SKILL.md"];

// Only fixed commands and arguments. Discard all CLI output, including account identifiers.
function probe(bin, args) {
  const result = spawnSync(bin, args, {
    cwd: root, timeout: 5000, windowsHide: true, stdio: "ignore",
    shell: process.platform === "win32" && (bin === "codex" || bin === "claude"),
  });
  if (result.error || result.status === null) return "unknown";
  return result.status === 0 ? "ok" : "failed";
}

function runtime(bin, auth) {
  const version = probe(bin, ["--version"]);
  return { versionCheck: version, loginCheck: version === "ok" ? probe(bin, auth) : "unknown" };
}

console.log(JSON.stringify({
  node: process.version,
  supportedNode: Number(process.versions.node.split(".")[0]) >= 22,
  session: process.env.CLAUDE_CODE_SESSION_ID ? "claude" :
    process.env.CODEX_THREAD_ID || process.env.CODEX_SESSION_ID ? "codex" : "unknown",
  bash: has("dist/shell.js") ? probe((await import("../../dist/shell.js")).whichBash(), ["--version"]) : "unknown",
  bundledSkills: skills.length,
  missingFiles: required.filter(path => !has(path)),
  hookActivation: "verify in host",
  optionalRuntimes: {
    codex: runtime("codex", ["login", "status"]),
    claude: runtime("claude", ["auth", "status", "--json"]),
  },
}, null, 2));
