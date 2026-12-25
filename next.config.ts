import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
