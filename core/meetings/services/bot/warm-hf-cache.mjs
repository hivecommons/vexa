#!/usr/bin/env node
/**
 * warm-hf-cache.mjs — bake / verify the mixed-lane diarization model.
 *
 * The Zoom/Teams (mixed) lane segments speakers with
 * `onnx-community/pyannote-segmentation-3.0` (see
 * meetings/modules/mixed-pipeline/src/pyannote-segmenter.ts). The first
 * `from_pretrained` downloads it from HuggingFace — a multi-hundred-ms→seconds
 * stall we must NOT pay during a live meeting. So we warm the model into an
 * image-baked cache dir at BUILD time, then load it OFFLINE at runtime.
 *
 * Two modes, both driven by env:
 *   - WARM  (default, builder stage, network available):
 *       env.allowRemoteModels = true → downloads + caches into $VEXA_HF_CACHE.
 *       Retries with backoff, then DEGRADES GRACEFULLY (loud warn + exit 0) if
 *       HuggingFace is unreachable/rate-limiting — pre-baking is a first-meeting
 *       LATENCY optimization for a PUBLIC model the bot can fetch at runtime, so
 *       an external CDN blip must NOT hard-fail the release build.
 *   - VERIFY (VEXA_HF_OFFLINE=1, runtime, `docker run --network none`):
 *       env.allowRemoteModels = false → MUST load from $VEXA_HF_CACHE only.
 *       Any failure → non-zero exit → the bake we claimed is broken (STAYS FATAL).
 *
 * Exit 0 = model loaded OR (WARM only) warm-skip after retries; non-zero = a
 * VERIFY failure or a config error. VERIFY doubles as the offline proof.
 *
 * NB on module resolution: `@huggingface/transformers` is NOT a direct dep of
 * @vexa/bot — it's transitive through @vexa/mixed-pipeline, and only that
 * package's node_modules has it in the pnpm symlink farm. ESM resolves bare
 * imports relative to THIS file's location (the bot dir), which lacks it, so a
 * plain `import ... from '@huggingface/transformers'` fails. We anchor a
 * createRequire at the mixed-pipeline package (a fixed relative hop) and import
 * the resolved absolute path instead.
 */
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join, relative, resolve } from 'node:path';

const MODEL_ID = 'onnx-community/pyannote-segmentation-3.0';
// The exact commit to bake and load — the same pin the runtime segmenter holds
// (mixed-pipeline/src/pyannote-segmenter.ts, PYANNOTE_MODEL_REVISION). Keep the two in lockstep:
// gate:image-licenses reds if they drift apart. The bake and the runtime load must ask for the
// SAME revision or the offline cache lookup misses and the bot re-downloads. Bump deliberately,
// in lockstep with a model upgrade, re-resolving MODEL_FILE_SHA256 with it.
const MODEL_REVISION = '733a93b6473d019a773298e08cefa686894b1854';
// sha256 of every file the pinned commit ships that a load can request — the .onnx weights (the
// repo's LFS oids) AND the metadata files cached beside them (config.json, preprocessor_config.json;
// content hashes resolved at the pinned commit). The bake verifies the bytes that landed in the
// cache against this table — the same discipline the uv / aws-cli / valkey pins apply to their
// downloads — so bytes that are not the pinned commit's files fail the bake loudly instead of
// shipping silently. A commit id alone pins the metadata only transitively; the table pins the
// bytes themselves.
const MODEL_FILE_SHA256 = {
  'config.json': '5a4c6bb4f49f1b47c9bd398aac78b8cd4a9f30a0ff91b5c2dc68d05e13e160cf',
  'preprocessor_config.json': 'dfc7d35a3895f8997eb94521e28b1921c03480a34fa9bcbb6bef1f1934f81480',
  'onnx/model.onnx': '057ee564753071c0b09b5b611648b50ac188d50846bff5f01e9f7bbf1591ea25',
  'onnx/model_bnb4.onnx': '1068e7f01b47e5410b232399f02890f61e95897313daac1bfe0d6a3307134fcc',
  'onnx/model_fp16.onnx': 'f3dba0c91270b923e9ce66e4cef123820cb73c9b07e47e03a3d7d4267e4fbec4',
  'onnx/model_int8.onnx': '465d0975bf70fbf14fb77c0589a5d346a9c07c2170345f529cf774678446db76',
  'onnx/model_q4.onnx': 'b6b0462cd3555b183e8845d37f372d9be2c0dd9a04ce79991b361186cf4d23ac',
  'onnx/model_q4f16.onnx': 'e5664adf52a5637fb3785608772ca0d34c31911f96c4f48b3cebda0fb6f2c7ed',
  'onnx/model_quantized.onnx': '93a3eb106923c9b76a7d8af07ac337dd24c2d0dcd20f1b6c55f21133e944d658',
  'onnx/model_uint8.onnx': '93a3eb106923c9b76a7d8af07ac337dd24c2d0dcd20f1b6c55f21133e944d658',
};
const CACHE_DIR = process.env.VEXA_HF_CACHE;
const OFFLINE = process.env.VEXA_HF_OFFLINE === '1';

if (!CACHE_DIR) {
  console.error('[warm-hf-cache] FATAL: VEXA_HF_CACHE is not set');
  process.exit(2);
}

// Resolve @huggingface/transformers via the mixed-pipeline package (the only
// one that depends on it). bot dir → ../../modules/mixed-pipeline.
const here = dirname(fileURLToPath(import.meta.url));
const anchor = resolve(here, '../../modules/mixed-pipeline/package.json');
const req = createRequire(anchor);
const { AutoModel, AutoProcessor, env } = await import(
  pathToFileURL(req.resolve('@huggingface/transformers')).href
);

// Pin the cache to the baked dir and pick the mode.
env.cacheDir = CACHE_DIR;
env.allowLocalModels = true;
env.allowRemoteModels = !OFFLINE; // VERIFY mode forbids any remote fetch

console.log(`[warm-hf-cache] mode=${OFFLINE ? 'VERIFY(offline)' : 'WARM(download)'} cacheDir=${CACHE_DIR} model=${MODEL_ID}@${MODEL_REVISION}`);

const t0 = Date.now();
// WARM (build-time download) RETRIES then DEGRADES GRACEFULLY: HuggingFace rate-limits shared CI
// egress IPs with a 403, which would hard-fail the release for a PUBLIC model the bot can fetch at
// runtime anyway. Pre-baking is a first-meeting LATENCY optimization, not a correctness gate — so an
// external CDN blip must not block a build. We retry with exponential backoff, and only if every
// attempt fails do we WARN LOUDLY and continue (exit 0): the image ships without the warm cache and
// the bot cold-fetches the model on its first Zoom/Teams meeting (Google Meet is unaffected).
//
// VERIFY (OFFLINE, `--network none`) STAYS FATAL: no network, no retry — a failure there means a
// bake we CLAIMED to have made can't load, i.e. a genuinely broken image. That must fail loudly.
const WARM_ATTEMPTS = OFFLINE ? 1 : 4;
let lastErr;
let loaded = false;

// Verify the bytes in the cache against MODEL_FILE_SHA256. Every file present in the cache is
// checked (a load fetches only the files its dtype choice needs, not the whole repo — the weights
// AND the config/preprocessor metadata cached beside them), plus a sweep for a file the table
// does not know: with the revision pinned, the snapshot cannot legitimately contain anything
// else. A mismatch is fatal in BOTH modes: in WARM it stops a wrong-bytes download from reaching
// an image, in VERIFY it makes the offline proof cover the bytes, not just their presence.
function sha256(file) {
  return new Promise((resolveHash, rejectHash) => {
    const hash = createHash('sha256');
    createReadStream(file)
      .on('data', (chunk) => hash.update(chunk))
      .on('error', rejectHash)
      .on('end', () => resolveHash(hash.digest('hex')));
  });
}

async function verifyBakedWeights() {
  const snapshotDir = join(CACHE_DIR, MODEL_ID, MODEL_REVISION);
  if (!existsSync(snapshotDir)) {
    throw new Error(`no baked snapshot at ${snapshotDir} — the load did not come from the pinned cache`);
  }
  const onDisk = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, entry.name);
      if (entry.isDirectory()) walk(p);
      // transformers.js FileCache downloads to `<file>.tmp.<pid>.<random>` and renames on
      // completion, cleaning the temp up on error — a leftover is an interrupted download the
      // next load replaces, never cache contents a load can read (match() reads the exact path).
      else if (entry.name.includes('.tmp.')) continue;
      else onDisk.push(relative(snapshotDir, p));
    }
  };
  walk(snapshotDir);
  if (!onDisk.some((rel) => rel.endsWith('.onnx'))) throw new Error(`no .onnx weights under ${snapshotDir}`);
  for (const rel of onDisk.sort()) {
    const expected = MODEL_FILE_SHA256[rel];
    if (!expected) throw new Error(`${rel} is not a file the pinned commit ships — cache contents do not match the pin`);
    const actual = await sha256(join(snapshotDir, rel));
    if (actual !== expected) {
      throw new Error(`${rel} sha256 ${actual} != pinned ${expected} — the downloaded bytes are not the pinned commit's weights`);
    }
    console.log(`[warm-hf-cache] verified ${rel} sha256=${actual.slice(0, 12)}…`);
  }
}

for (let attempt = 1; attempt <= WARM_ATTEMPTS; attempt++) {
  try {
    const model = await AutoModel.from_pretrained(MODEL_ID, {
      device: 'cpu',
      revision: MODEL_REVISION,
    });
    const processor = await AutoProcessor.from_pretrained(MODEL_ID, { revision: MODEL_REVISION });
    if (!model || !processor) throw new Error('from_pretrained returned empty');
    loaded = true;
    lastErr = undefined;
    break;
  } catch (err) {
    lastErr = err;
    console.error(`[warm-hf-cache] load attempt ${attempt}/${WARM_ATTEMPTS} failed: ${err?.message ?? err}`);
    if (attempt < WARM_ATTEMPTS) {
      const backoffMs = 1000 * 2 ** (attempt - 1); // 1s, 2s, 4s
      console.error(`[warm-hf-cache] retrying in ${backoffMs}ms…`);
      await new Promise((r) => setTimeout(r, backoffMs));
    }
  }
}
// Byte verification sits OUTSIDE the retry/degrade path above: a load failure can be a transient
// CDN blip (WARM degrades, the bot cold-fetches at runtime), but bytes that are not the pinned
// commit's files are never transient — they fail the build in WARM too, not just in VERIFY. It
// runs whenever a snapshot exists, loaded or not: a load that failed on unparseable-but-downloaded
// bytes must not let those bytes ship in the cache silently (the offline VERIFY leg still fails
// separately below — a baked cache that cannot load is a broken image).
if (loaded || existsSync(join(CACHE_DIR, MODEL_ID, MODEL_REVISION))) {
  try {
    await verifyBakedWeights();
    console.log(loaded
      ? `[warm-hf-cache] OK: model + processor loaded in ${Date.now() - t0}ms`
      : `[warm-hf-cache] baked bytes verified; the load itself failed (${lastErr?.message ?? lastErr})`);
  } catch (err) {
    console.error(`[warm-hf-cache] FATAL: baked cache failed verification: ${err?.message ?? err}`);
    process.exit(1);
  }
}
if (lastErr) {
  if (OFFLINE) {
    // The offline proof: a baked cache we can't load is a broken image — fail loudly.
    console.error(`[warm-hf-cache] FATAL (VERIFY): baked cache missing/unloadable for ${MODEL_ID}: ${lastErr?.message ?? lastErr}`);
    process.exit(1);
  }
  console.error(
    `\n============================================================\n` +
    `[warm-hf-cache] ⚠️  WARN: could not pre-bake ${MODEL_ID} after ${WARM_ATTEMPTS} attempts\n` +
    `    (last error: ${lastErr?.message ?? lastErr}).\n` +
    `    This is almost always HuggingFace rate-limiting the CI egress IP (403), NOT a code fault.\n` +
    `    The image ships WITHOUT the warm cache; the bot will download the model on its FIRST\n` +
    `    Zoom/Teams meeting (a one-time few-second stall). Google Meet is unaffected.\n` +
    `    Not failing the build — pre-baking is an optimization, not a correctness gate.\n` +
    `============================================================\n`,
  );
  process.exit(0);
}

// Report cache contents + size so the build log shows the bake landed.
try {
  const du = execSync(`du -sh ${CACHE_DIR} 2>/dev/null || true`).toString().trim();
  console.log(`[warm-hf-cache] cache size: ${du}`);
  const tree = execSync(`find ${CACHE_DIR} -type f | sort 2>/dev/null || true`).toString().trim();
  console.log('[warm-hf-cache] cache files:\n' + tree);
} catch {
  // Reporting only — never fail the run on a du/find hiccup.
}

process.exit(0);
