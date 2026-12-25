import { defineConfig } from "cf/config";

// mal.gg on Cloudflare: an assets-only Worker. `npm run deploy` builds the static export
// (next build -> out/) and uploads it with `cf deploy ./out`; there is no server code.
export default defineConfig({
  worker: {
    name: "mal-gg",
    compatibilityDate: "2026-12-25",
    assets: {
      // /motion is exported as motion.html; serve it at /motion and redirect /motion/ there.
      htmlHandling: "auto-trailing-slash",
      // Unknown paths get Next's exported 404.html with a real 404 status.
      notFoundHandling: "404-page",
    },
  },
});
