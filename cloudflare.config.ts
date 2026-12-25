import { bindings, defineConfig } from "cf/config";

// mal.gg on Cloudflare: the static export (out/) served as static assets, plus one small Worker
// (worker/index.js) that only answers byte-range requests for /motion's videos.
//
// Deploy with `npm run deploy`: next build -> scripts/cloudflare-build.mjs (writes the Build
// Output to .cloudflare/output) -> `cf deploy --prebuilt`. Plain `cf deploy ./out` refuses this
// config because it has an entrypoint, and `cf deploy` alone can't build a Next.js project.
export default defineConfig({
  worker: {
    name: "mal-gg",
    compatibilityDate: "2026-12-25",
    entrypoint: "./worker/index.js",
    // www is canonical (the GA stream is set up for it). The apex mal.gg has no Worker: a zone
    // Redirect Rule sends it to https://www.mal.gg with path and query intact.
    domains: ["www.mal.gg"],
    // No public copy on *.workers.dev, and no public per-version preview URLs either.
    workersDev: false,
    previewUrls: false,
    // Request logs in the dashboard (Workers & Pages > mal-gg > Logs), for video errors.
    observability: { enabled: true },
    env: {
      ASSETS: bindings.assets(),
    },
    assets: {
      // /motion is exported as motion.html; serve it at /motion and redirect /motion/ there.
      htmlHandling: "auto-trailing-slash",
      // Unknown paths get Next's exported 404.html with a real 404 status.
      notFoundHandling: "404-page",
      // Static assets ignore Range headers, which Safari needs to play video.
      runWorkerFirst: ["/motion/videos/*"],
    },
  },
});
