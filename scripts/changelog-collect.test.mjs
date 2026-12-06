// changelog-collect: fragment assembly. Run: node --test scripts/changelog-collect.test.mjs
//
// The collector resolves its root from its own location, so each case copies the script into a
// throwaway tree (scripts/ + docs/) and runs it there; the checkout is never written.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { guardTree } from "./test-tree.mjs";

guardTree();

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "changelog-collect.mjs");
const HEAD = "## 0.12.x maintenance fixes";

function tree(t, { changelog, fragments = {}, appVersion = "0.12.9" } = {}) {
  const root = mkdtempSync(join(tmpdir(), "changelog-collect-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "scripts"), { recursive: true });
  copyFileSync(SCRIPT, join(root, "scripts", "changelog-collect.mjs"));
  mkdirSync(join(root, "docs", "docs"), { recursive: true });
  mkdirSync(join(root, "docs", "changelog.d"), { recursive: true });
  mkdirSync(join(root, "deploy", "helm", "charts", "vexa"), { recursive: true });
  writeFileSync(join(root, "deploy", "helm", "charts", "vexa", "Chart.yaml"), `appVersion: "${appVersion}"\n`);
  writeFileSync(join(root, "docs", "docs", "changelog.mdx"), changelog ?? `# Changelog\n\n${HEAD}\n\n- old\n\n## 0.11.x\n\n- older\n`);
  for (const [name, body] of Object.entries(fragments)) writeFileSync(join(root, "docs", "changelog.d", name), body);
  const run = (...args) => spawnSync("node", [join(root, "scripts", "changelog-collect.mjs"), ...args], { encoding: "utf8" });
  const changelog_ = () => readFileSync(join(root, "docs", "docs", "changelog.mdx"), "utf8");
  const frag = (name) => existsSync(join(root, "docs", "changelog.d", name));
  return { root, run, changelog: changelog_, frag };
}

test("no pending fragments: exits 0 and leaves the changelog alone", (t) => {
  const x = tree(t, { fragments: { "README.md": "convention doc\n" } });
  const before = x.changelog();
  const r = x.run();
  assert.equal(r.status, 0);
  assert.match(r.stdout, /nothing to assemble/);
  assert.equal(x.changelog(), before);
  assert.ok(x.frag("README.md"), "the README convention doc is never consumed");
});

test("fragments are appended to the end of the section in numeric PR order, then removed", (t) => {
  const x = tree(t, { fragments: { "10-b.md": "- ten\n", "9-a.md": "- nine\n", "README.md": "doc\n" } });
  const r = x.run();
  assert.equal(r.status, 0, r.stderr);
  assert.equal(
    x.changelog(),
    `# Changelog\n\n${HEAD}\n\n- old\n\n- nine\n\n- ten\n\n## 0.11.x\n\n- older\n`,
  );
  assert.ok(!x.frag("9-a.md") && !x.frag("10-b.md"));
  assert.ok(x.frag("README.md"));
});

test("--check previews, exits 3, and mutates nothing", (t) => {
  const x = tree(t, { fragments: { "1-a.md": "- one\n" } });
  const before = x.changelog();
  const r = x.run("--check");
  assert.equal(r.status, 3);
  assert.match(r.stdout, /1 pending fragment/);
  assert.match(r.stdout, /- one/);
  assert.equal(x.changelog(), before);
  assert.ok(x.frag("1-a.md"));
});

test("the last section of the file receives fragments at EOF", (t) => {
  const x = tree(t, { changelog: `# Changelog\n\n${HEAD}\n\n- old\n\n\n`, fragments: { "1-a.md": "- one\n" } });
  assert.equal(x.run().status, 0);
  assert.equal(x.changelog(), `# Changelog\n\n${HEAD}\n\n- old\n\n- one\n\n\n`);
});

test("a missing section heading fails with exit 2 and consumes nothing", (t) => {
  const x = tree(t, { changelog: "# Changelog\n\n## 0.11.x\n\n- older\n", fragments: { "1-a.md": "- one\n" } });
  const r = x.run();
  assert.equal(r.status, 2);
  assert.match(r.stderr, /section heading not found/);
  assert.ok(x.frag("1-a.md"));
});

test("--version and --section override the target", (t) => {
  const x = tree(t, { fragments: { "1-a.md": "- one\n" } });
  const r = x.run("--section", "## 0.11.x");
  assert.equal(r.status, 0, r.stderr);
  assert.equal(x.changelog(), `# Changelog\n\n${HEAD}\n\n- old\n\n## 0.11.x\n\n- older\n\n- one\n`);

  const y = tree(t, { changelog: "# Changelog\n\n## 0.13.x maintenance fixes\n\n- x\n", fragments: { "1-a.md": "- one\n" } });
  assert.equal(y.run("--version", "0.13.2").status, 0);
  assert.match(y.changelog(), /- x\n\n- one\n$/);
});

test("an unreadable Chart.yaml appVersion fails with exit 2", (t) => {
  const x = tree(t, { fragments: { "1-a.md": "- one\n" } });
  writeFileSync(join(x.root, "deploy", "helm", "charts", "vexa", "Chart.yaml"), "name: vexa\n");
  const r = x.run();
  assert.equal(r.status, 2);
  assert.match(r.stderr, /could not read appVersion/);
  assert.ok(x.frag("1-a.md"));
});
