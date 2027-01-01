import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const read = (file: string) => readFileSync(file, "utf8").replaceAll("\r\n", "\n");
const docs = ["README.md", ...readdirSync("docs").filter(f => f.endsWith(".md")).map(f => join("docs", f))];

test("the reference quick map lists every bundled skill", () => {
  const map = read("docs/reference.md").split("## Quick map\n")[1].split("\n## ")[0];
  const names = readdirSync("skills").filter(name => existsSync(join("skills", name, "SKILL.md")));
  const entries = map.split("\n").filter(row => row.startsWith("| ")).map(row => row.split("|")[1]);
  assert.deepEqual(names.filter(name => !entries.some(cell => cell.includes("`" + name + "`"))), []);
});

test("skill discovery has distinct names, descriptions and shared host guidance", () => {
  const descriptions = new Set<string>();
  for (const name of readdirSync("skills")) {
    const path = join("skills", name, "SKILL.md");
    if (!existsSync(path)) continue;
    const content = read(path);
    const front = content.split("---\n")[1];
    assert.equal(front.match(/^name: (.+)$/m)?.[1], name);
    const description = front.match(/^description: (.+)$/m)?.[1];
    assert.ok(description && description !== "|" && description !== ">", name);
    assert.ok(!descriptions.has(description), name);
    descriptions.add(description);
    assert.ok(content.includes("(../HOSTS.md)"), name);
  }
});

test("workflow authoring previews directly from the file without initializing a run", () => {
  const preview = read("skills/create-workflow/SKILL.md").split("Validate + preview")[1].split("6. ")[0];
  assert.match(preview, /pipe\.js" plan \S+ --workflow /);
  assert.doesNotMatch(preview, /pipe\.js" init|--force/);
});

test("README, changelog and plugin agree with the package version", () => {
  const { version } = JSON.parse(read("package.json"));
  assert.equal(JSON.parse(read(".claude-plugin/plugin.json")).version, version);
  assert.ok(read("README.md").includes("version-" + version.replaceAll("-", "--") + "-blue"));
  assert.ok(read("CHANGELOG.md").includes("## [" + version + "]"));
});

test("README and docs resolve local links and Markdown headings", () => {
  const broken: string[] = [];
  for (const file of docs) {
    const body = read(file).replace(/<!--[\s\S]*?-->|^```[^\n]*\n[\s\S]*?^```/gm, "");
    for (const [, href] of body.matchAll(/\]\(([^\s)]+)\)/g)) {
      if (/^[a-z]+:/i.test(href)) continue;
      const [path, fragment] = href.split("#");
      const target = path ? resolve(dirname(file), path) : resolve(file);
      if (!existsSync(target)) broken.push(file + " -> " + href);
      else if (fragment && target.endsWith(".md")) {
        const headings = [...read(target).matchAll(/^#+ (.+)$/gm)].map(([, title]) =>
          title.trim().toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, "").replaceAll(" ", "-"));
        if (!headings.includes(fragment)) broken.push(file + " -> " + href);
      }
    }
  }
  assert.deepEqual(broken, []);
});
