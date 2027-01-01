#!/usr/bin/env node
// The version this tree builds has ONE source: the root package.json "version".
// Every other surface that names the current version is derived from it:
//   node release/version.mjs              check every surface equals package.json (exit 1 if not)
//   node release/version.mjs set 0.13.4   write that version to package.json and every surface
// gate:docs-version runs the check, so a surface left behind at a release cut reds CI.
//
// IMAGE_TAG may name a release candidate of the version (v0.13.4-rc.2): the images a checkout installs
// before its release is published.
//
// Not listed here on purpose: the "minimum version" statements in contracts and docs ("a bot older
// than v0.13.2 …") are facts about when something changed, and LEGACY_DUAL_PUSH_ENDS_AFTER in
// image-names.mjs names the one release that renames the images. Neither follows the line's version.
//
// The 0.12 → 1.0 upgrade guide also does not follow this tree's version: it installs a release of
// the upstream project, declared once as `RELEASE=vX.Y.Z` (hivecommons/hive#28891). checkGuideRelease
// holds that page to its own pin instead: every literal in it that names a release of the pinned
// major must name the pinned tag, so moving the pin cannot strand a sentence, a check or an
// upstream link at a release the page no longer installs.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT_DEFAULT = join(dirname(fileURLToPath(import.meta.url)), "..");

// Each surface: the file, a pattern whose group 1 is the version, and how to write a version back.
export const SURFACES = [
  { file: "deploy/compose/.env.example", re: /^IMAGE_TAG=v(\S+?)(?:-rc\.\d+)?$/m, write: (v) => `IMAGE_TAG=v${v}` },
  { file: "deploy/helm/charts/vexa/Chart.yaml", re: /^appVersion:\s*"([^"]+)"$/m, write: (v) => `appVersion: "${v}"` },
  { file: "docs/docs/changelog.mdx", re: /docs-reflects:\s*([0-9A-Za-z.\-]+)/, write: (v) => `docs-reflects: ${v}` },
  { file: "docs/docs/changelog.mdx", re: /These docs reflect Vexa `v([^`]+)`/, write: (v) => `These docs reflect Vexa \`v${v}\`` },
  { file: "docs/docs/configuration.mdx", re: /\| `IMAGE_TAG` \| the release, e\.g\. `v([^`]+)`/, write: (v) => `| \`IMAGE_TAG\` | the release, e.g. \`v${v}\`` },
];

const SEMVER = /^\d+\.\d+\.\d+(-[0-9A-Za-z.\-]+)?$/;

// The upgrade guide's pinned upstream release, declared once in the page and reused as $RELEASE.
export const GUIDE = "docs/docs/upgrade-to-1-0.mdx";
const GUIDE_PIN = /^RELEASE=(v\d+\.\d+\.\d+)\s*$/m;

// Returns [{file, found, want}] for every literal in the upgrade guide that names a release of the
// pinned major but not the pinned release itself (empty = the page agrees with its own pin). A
// literal of another line — the 0.12 rollback tag, say — is a fact about where that step goes and
// is left alone.
export function checkGuideRelease(root = ROOT_DEFAULT) {
  let text;
  try { text = readFileSync(join(root, GUIDE), "utf8"); }
  catch { return [{ file: GUIDE, found: "(file missing)", want: "a RELEASE=vX.Y.Z pin" }]; }
  const pin = text.match(GUIDE_PIN)?.[1];
  if (!pin) return [{ file: GUIDE, found: "(no RELEASE=vX.Y.Z pin)", want: "a pinned release" }];
  const major = pin.split(".")[0].slice(1);
  const re = new RegExp(`\\bv${major}\\.\\d+\\.\\d+(-[0-9A-Za-z.\-]+)?`, "g");
  const stranded = [...new Set(text.match(re) ?? [])].filter((v) => v !== pin);
  return stranded.map((v) => ({ file: GUIDE, found: v, want: pin }));
}

export function sourceVersion(root = ROOT_DEFAULT) {
  return JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version;
}

// Returns [{file, found, want}] for every surface that disagrees with package.json (empty = all agree).
export function checkVersions(root = ROOT_DEFAULT) {
  const want = sourceVersion(root);
  const bad = [];
  for (const s of SURFACES) {
    let text;
    try { text = readFileSync(join(root, s.file), "utf8"); } catch { bad.push({ file: s.file, found: "(file missing)", want }); continue; }
    const found = s.re.exec(text)?.[1];
    if (found !== want) bad.push({ file: s.file, found: found ?? "(pattern not found)", want });
  }
  return bad;
}

export function setVersion(version, root = ROOT_DEFAULT) {
  if (!SEMVER.test(version)) throw new Error(`not a version: ${version}`);
  const pkgPath = join(root, "package.json");
  const pkg = readFileSync(pkgPath, "utf8");
  writeFileSync(pkgPath, pkg.replace(/("version":\s*")[^"]+(")/, `$1${version}$2`));
  for (const s of SURFACES) {
    const p = join(root, s.file);
    const text = readFileSync(p, "utf8");
    if (!s.re.test(text)) throw new Error(`${s.file}: version pattern not found`);
    writeFileSync(p, text.replace(s.re, s.write(version)));
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [cmd, v] = process.argv.slice(2);
  if (cmd === "set") { setVersion(v); console.log(`version set to ${v} on package.json and ${SURFACES.length} surfaces`); }
  const bad = checkVersions();
  for (const b of bad) console.error(`  ✗ ${b.file}: ${b.found} (package.json says ${b.want})`);
  const stranded = checkGuideRelease();
  for (const b of stranded) console.error(`  ✗ ${b.file}: ${b.found} (the guide pins ${b.want})`);
  if (bad.length || stranded.length) process.exit(1);
  console.log(`  ✓ every version surface reads ${sourceVersion()} (package.json)`);
  console.log(`  ✓ ${GUIDE} agrees with its own RELEASE pin`);
}
