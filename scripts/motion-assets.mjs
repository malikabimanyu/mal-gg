#!/usr/bin/env node
/**
 * Turns the raw motion videos in "porto motion/" (gitignored) into the web versions /motion
 * plays, plus the registry the page reads.
 *
 *   node scripts/motion-assets.mjs ["porto motion"]
 *
 * Needs ffmpeg + ffprobe on PATH and sharp (devDependency). For every <n>.mp4, in numeric
 * order (the file number is the gallery order):
 *   - public/motion/videos/<n>.<hash>.mp4: H.264 High, 960px wide (aspect kept), source frame
 *     rate (most are 60fps, kept for motion work), CRF 24 so dithered and grainy backgrounds
 *     stay crisp, no audio, moov atom up front so playback starts before the download ends,
 *     and tagged BT.709 (the only tagged source is BT.709; untagged video would otherwise be
 *     decoded with whatever matrix each browser guesses). 960px is a 2-column card (505 CSS px)
 *     at ~2x.
 *   - public/motion/posters/<n>.<hash>.webp: frame 0 of that encode, converted with the same
 *     BT.709 matrix, so poster and first video frame match and the fade between them is
 *     invisible.
 *   - src/motion/lib/clips.json: [{ id, video, poster, width, height, duration, color }],
 *     paths relative to /motion, color = the poster's average colour (card fill while loading).
 * File names carry a content hash, so next.config.ts serves them as immutable. Clips whose
 * source and encode settings haven't changed are skipped (fingerprints in
 * "porto motion/.web-cache.json"). Files no longer referenced are removed only after the
 * new clips.json is written, so an interrupted run never leaves the registry pointing at
 * deleted files.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.resolve(ROOT, process.argv[2] ?? "porto motion");
const OUT = path.join(ROOT, "public", "motion");
const VIDEOS = path.join(OUT, "videos");
const POSTERS = path.join(OUT, "posters");
const DATA = path.join(ROOT, "src", "motion", "lib", "clips.json");
const CACHE = path.join(SRC, ".web-cache.json");

const WIDTH = 960;
const CRF = 24;
const POSTER_QUALITY = 82;
const COLOR = ["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv"];
const encodeArgs = (input, output) => [
  "-v", "error", "-y", "-i", input,
  "-an",
  // setparams tags the frames themselves: recent ffmpeg takes colour properties from the
  // frames, so the -color_* options alone leave primaries/transfer "unknown".
  "-vf", `scale=${WIDTH}:-2:flags=lanczos,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv`,
  "-c:v", "libx264", "-preset", "slow", "-crf", String(CRF),
  "-profile:v", "high", "-tag:v", "avc1",
  ...COLOR,
  "-movflags", "+faststart",
  output,
];
const posterArgs = (video) => [
  "-v", "error", "-i", video,
  "-frames:v", "1",
  "-vf", "scale=in_color_matrix=bt709:in_range=tv,format=rgb24",
  "-f", "image2pipe", "-vcodec", "png", "-",
];
/** Everything that shapes the output: change any of it and every clip is rebuilt. */
const SETTINGS = createHash("sha256")
  .update(JSON.stringify({ v: 2, WIDTH, CRF, POSTER_QUALITY, encode: encodeArgs("in", "out"), poster: posterArgs("in"), webp: { effort: 6 } }))
  .digest("hex")
  .slice(0, 12);

const run = (cmd, args) => execFileSync(cmd, args, { stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 << 20 });
const hash = (buf) => createHash("sha256").update(buf).digest("hex").slice(0, 10);

function probe(file) {
  const json = JSON.parse(
    run("ffprobe", [
      "-v", "error", "-select_streams", "v:0",
      "-show_entries", "stream=width,height,r_frame_rate:format=duration",
      "-of", "json", file,
    ]).toString(),
  );
  const s = json.streams[0];
  const [num, den] = s.r_frame_rate.split("/").map(Number);
  return { width: s.width, height: s.height, fps: num / (den || 1), duration: Number(json.format.duration) };
}

async function main() {
  if (!existsSync(SRC)) throw new Error(`source folder not found: ${SRC}`);
  await mkdir(VIDEOS, { recursive: true });
  await mkdir(POSTERS, { recursive: true });
  await mkdir(path.dirname(DATA), { recursive: true });

  const entries = (await readdir(SRC)).filter((f) => !f.startsWith("."));
  const sources = entries.filter((f) => /^\d+\.mp4$/i.test(f)).sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
  for (const f of entries.filter((f) => !sources.includes(f))) console.log(`- skipped ${f} (not <n>.mp4)`);
  if (!sources.length) throw new Error(`no <n>.mp4 files in ${SRC}`);
  const seen = new Map();
  for (const f of sources) {
    const id = String(parseInt(f, 10));
    if (seen.has(id)) throw new Error(`${seen.get(id)} and ${f} are both clip ${id}; rename one`);
    seen.set(id, f);
  }

  const cache = existsSync(CACHE) ? JSON.parse(await readFile(CACHE, "utf8")) : {};
  const previous = existsSync(DATA) ? JSON.parse(await readFile(DATA, "utf8")) : [];
  const byId = new Map(previous.map((c) => [c.id, c]));
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), "motion-assets-"));
  const clips = [];

  try {
    for (const file of sources) {
      const id = String(parseInt(file, 10));
      const input = path.join(SRC, file);
      const st = await stat(input);
      const fingerprint = `${st.size}:${Math.round(st.mtimeMs)}:${SETTINGS}`;
      const prev = byId.get(id);
      const cached = cache[id];
      if (
        prev && cached?.fingerprint === fingerprint &&
        cached.video === prev.video && cached.poster === prev.poster &&
        existsSync(path.join(OUT, prev.video)) && existsSync(path.join(OUT, prev.poster))
      ) {
        clips.push(prev);
        console.log(`= ${file} unchanged`);
        continue;
      }

      const src = probe(input);
      const tmp = path.join(tmpDir, `${id}.mp4`);
      run("ffmpeg", encodeArgs(input, tmp));
      const videoBuf = await readFile(tmp);
      const videoName = `${id}.${hash(videoBuf)}.mp4`;
      await writeFile(path.join(VIDEOS, videoName), videoBuf);

      const out = probe(tmp);
      const frame = run("ffmpeg", posterArgs(tmp));
      const posterBuf = await sharp(frame).webp({ quality: POSTER_QUALITY, effort: 6 }).toBuffer();
      const posterName = `${id}.${hash(posterBuf)}.webp`;
      await writeFile(path.join(POSTERS, posterName), posterBuf);
      await rm(tmp);

      const { data } = await sharp(frame).resize(1, 1, { fit: "fill" }).raw().toBuffer({ resolveWithObject: true });
      const color = `#${[data[0], data[1], data[2]].map((v) => v.toString(16).padStart(2, "0")).join("")}`;

      const clip = {
        id,
        video: `videos/${videoName}`,
        poster: `posters/${posterName}`,
        width: out.width,
        height: out.height,
        duration: Math.round(out.duration * 100) / 100,
        color,
      };
      clips.push(clip);
      cache[id] = { fingerprint, video: clip.video, poster: clip.poster };
      const mb = (videoBuf.length / 1048576).toFixed(2);
      console.log(`✓ ${file} ${src.width}×${src.height}@${Math.round(src.fps)} → ${out.width}×${out.height} ${mb} MB, poster ${(posterBuf.length / 1024).toFixed(0)} KB`);
    }
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }

  // Registry first, then the sweep: a run that dies before this point leaves the previous
  // clips.json and every file it references in place.
  const ids = new Set(clips.map((c) => c.id));
  for (const id of Object.keys(cache)) if (!ids.has(id)) delete cache[id];
  await writeFile(DATA, `${JSON.stringify(clips, null, 2)}\n`);
  await writeFile(CACHE, `${JSON.stringify(cache, null, 2)}\n`);

  const keep = new Set(clips.flatMap((c) => [c.video, c.poster]));
  let removed = 0;
  for (const [dir, sub] of [[VIDEOS, "videos"], [POSTERS, "posters"]]) {
    for (const f of await readdir(dir)) {
      if (!keep.has(`${sub}/${f}`)) {
        await rm(path.join(dir, f), { recursive: true, force: true });
        removed++;
      }
    }
  }

  let total = 0;
  for (const c of clips) total += (await stat(path.join(OUT, c.video))).size + (await stat(path.join(OUT, c.poster))).size;
  console.log(`\n${clips.length} clips, ${(total / 1048576).toFixed(1)} MB in public/motion (${removed} old files removed) → ${path.relative(ROOT, DATA)}`);
}

main().catch((err) => {
  console.error(err.stderr?.toString() || err);
  process.exit(1);
});
