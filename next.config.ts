import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // /yc reads a packed SQLite file through better-sqlite3 (a native addon): keep it out of
  // the bundler and make sure the database ships with the serverless functions.
  serverExternalPackages: ["better-sqlite3"],
  outputFileTracingIncludes: {
    "/yc": ["./data/yc.db"],
    "/yc/api/**": ["./data/yc.db"],
    // /portpro: the encrypted page and the font of its password screen (src/portpro/README.md).
    "/portpro": ["./data/portpro.enc", "./data/portpro-gate.woff2"],
  },
  async redirects() {
    return [{ source: "/port-pro", destination: "/portpro", permanent: false }];
  },
  async headers() {
    return [
      {
        // /motion's videos and posters carry a content hash in their file names
        // (scripts/motion-assets.mjs), so browsers and the CDN can keep them for good: the wall
        // drops a video's buffer when it scrolls away and fetches it again on its next lap.
        // Only names of the hashed shape (<n>.<10 hex>.mp4|webp) get the immutable header.
        source: "/motion/:dir(videos|posters)/:file(\\d+\\.[0-9a-f]{10}\\.(?:mp4|webp))",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
};

export default nextConfig;
