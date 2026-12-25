// Byte ranges for /motion's videos.
//
// Cloudflare's static assets ignore the Range header: they always answer 200 with the whole
// file. Safari will not play a <video> unless the server answers byte-range requests with
// 206 Partial Content, so cloudflare.config.ts routes /motion/videos/* here first
// (assets.runWorkerFirst) and this Worker cuts the requested bytes out of the asset.
// Every other path is served straight from the static assets and never reaches this code.
// https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/#range-requests

/** The video file names carry a content hash (scripts/motion-assets.mjs), so they never change. */
const IMMUTABLE = "public, max-age=31536000, immutable";

/**
 * Byte size of each video, keyed by path. The asset responses the Worker gets carry no
 * Content-Length, so scripts/cloudflare-build.mjs fills this in from out/ when it copies the
 * Worker into the Build Output. Left empty here, every request gets the whole file.
 *
 * @type {Record<string, number>}
 */
const SIZES = /* @video-sizes */ {};

const worker = {
  /**
   * @param {Request} request
   * @param {{ ASSETS: { fetch(request: Request): Promise<Response> } }} env
   */
  async fetch(request, env) {
    const asset = await env.ASSETS.fetch(request);
    if (asset.status !== 200) return asset;

    const headers = new Headers(asset.headers);
    headers.set("Accept-Ranges", "bytes");
    headers.set("Cache-Control", IMMUTABLE);

    const size =
      Number(asset.headers.get("Content-Length")) || SIZES[new URL(request.url).pathname] || 0;
    const range = parseRange(request.headers.get("Range"), size);
    const ifRange = request.headers.get("If-Range");
    // Serve the whole file when there is no usable range, or when If-Range names another
    // version of the file than the one we have.
    if (!range || !asset.body || (ifRange && ifRange !== asset.headers.get("ETag"))) {
      return new Response(asset.body, { status: 200, headers });
    }

    if (range === "unsatisfiable") {
      asset.body.cancel();
      headers.set("Content-Range", `bytes */${size}`);
      headers.delete("Content-Length");
      return new Response(null, { status: 416, headers });
    }

    const length = range.end - range.start + 1;
    headers.set("Content-Range", `bytes ${range.start}-${range.end}/${size}`);
    headers.set("Content-Length", String(length));
    const body = slice(asset.body, range.start, length).pipeThrough(
      // Workers global: makes the streamed body carry an exact Content-Length.
      new FixedLengthStream(length),
    );
    return new Response(body, { status: 206, headers });
  },
};

export default worker;

/**
 * Parse a single `bytes=` range. Multiple ranges, other units and malformed headers return null,
 * which serves the whole file (allowed by RFC 9110).
 *
 * @param {string | null} header
 * @param {number} size
 * @returns {{ start: number, end: number } | "unsatisfiable" | null}
 */
function parseRange(header, size) {
  if (!header || !Number.isSafeInteger(size) || size <= 0) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (match[1] === "" && match[2] === "")) return null;

  if (match[1] === "") {
    // Suffix range: the last N bytes.
    const suffix = Number(match[2]);
    if (suffix === 0) return "unsatisfiable";
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }

  const start = Number(match[1]);
  const end = match[2] === "" ? size - 1 : Math.min(Number(match[2]), size - 1);
  if (start >= size) return "unsatisfiable";
  if (end < start) return null;
  return { start, end };
}

/**
 * Pass through `length` bytes of `body` starting at byte `start`, then stop reading the source.
 *
 * @param {ReadableStream<Uint8Array>} body
 * @param {number} start
 * @param {number} length
 */
function slice(body, start, length) {
  let skip = start;
  let left = length;
  return body.pipeThrough(
    new TransformStream({
      transform(chunk, controller) {
        if (skip >= chunk.byteLength) {
          skip -= chunk.byteLength;
          return;
        }
        const part = chunk.subarray(skip, Math.min(chunk.byteLength, skip + left));
        skip = 0;
        left -= part.byteLength;
        controller.enqueue(part);
        if (left === 0) controller.terminate();
      },
    }),
  );
}
