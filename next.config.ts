import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every route is static, so the whole site is exported as plain files (out/) and served by
  // Cloudflare as static assets: no server runtime. Response headers live in public/_headers.
  output: "export",
  images: {
    // No image optimizer in a static export. Images are pre-sized in public/ instead
    // (e.g. profile/avatar.webp is 3x its 163px display size).
    unoptimized: true,
  },
};

export default nextConfig;
