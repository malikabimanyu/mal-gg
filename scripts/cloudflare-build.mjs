// Writes the Cloudflare Build Output (.cloudflare/output/v1) from the Next.js static export,
// for `cf deploy --prebuilt`.
//
//   npm run deploy   (next build && node scripts/cloudflare-build.mjs && cf deploy --prebuilt)
//
// `cf` only builds Vite projects itself, and `cf deploy ./out` is limited to Workers without
// code. This site needs a little code (worker/index.js, byte ranges for /motion's videos), so
// this script lays out the same tree `cf` would: the Worker settings from cloudflare.config.ts,
// out/ as the static assets, and the Worker module as a one-file bundle.

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import config from "../cloudflare.config.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputRoot = path.join(root, ".cloudflare/output");
const workerDir = path.join(outputRoot, "v1/workers/default");
const exportDir = path.join(root, "out");

const { entrypoint, ...worker } = config.worker;
if (typeof entrypoint !== "string") throw new Error("cloudflare.config.ts: entrypoint must be a path");

try {
  await fs.access(path.join(exportDir, "index.html"));
} catch {
  throw new Error("out/index.html is missing: run `next build` first.");
}

await fs.rm(outputRoot, { recursive: true, force: true });

// Static assets: the whole export, as is (including public/_headers).
await fs.cp(exportDir, path.join(workerDir, "assets"), { recursive: true });

// The Worker: a single ES module with no imports, so it needs no bundler. The only build step
// fills in the byte size of every video, which the Worker needs to answer range requests.
const videoDir = path.join(exportDir, "motion/videos");
const sizes = {};
for (const name of (await fs.readdir(videoDir)).sort()) {
  sizes[`/motion/videos/${name}`] = (await fs.stat(path.join(videoDir, name))).size;
}
const placeholder = "/* @video-sizes */ {}";
const source = await fs.readFile(path.join(root, entrypoint), "utf8");
if (!source.includes(placeholder)) throw new Error(`${entrypoint}: ${placeholder} not found`);
const mainModule = path.basename(entrypoint);
await fs.mkdir(path.join(workerDir, "bundle"), { recursive: true });
await fs.writeFile(path.join(workerDir, "bundle", mainModule), source.replace(placeholder, JSON.stringify(sizes)));

await fs.writeFile(
  path.join(workerDir, "worker.config.json"),
  JSON.stringify({
    ...worker,
    manifest: { type: "complete", mainModule, modules: { [mainModule]: { type: "esm" } } },
  }),
);
await fs.writeFile(
  path.join(outputRoot, "v1/config.json"),
  JSON.stringify({
    producer: { name: "scripts/cloudflare-build.mjs", version: "1" },
    buildContext: { isPreview: false },
  }),
);

const files = await fs.readdir(path.join(workerDir, "assets"), { recursive: true, withFileTypes: true });
console.log(
  `Build Output ready: ${files.filter((f) => f.isFile()).length} assets + ${mainModule} (${Object.keys(sizes).length} video sizes) -> ${path.relative(root, outputRoot)}`,
);
