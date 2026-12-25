import type { MetadataRoute } from "next";
import { site } from "@/lib/site";

// Wajib untuk output: "export": tanpa ini build gagal di route /sitemap.xml.
export const dynamic = "force-static";

/**
 * Dirender sekali saat build (static export → out/sitemap.xml).
 * Tiap halaman baru wajib masuk sini, dengan URL persis seperti kanonisnya:
 * tanpa garis miring di akhir, karena Cloudflare me-redirect "/motion/" ke "/motion".
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: `${site.url}/` }, { url: `${site.url}/motion` }];
}
