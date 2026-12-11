import { readFile } from "node:fs/promises";
import path from "node:path";

// /shinobi: peta tinta dunia shinobi. Aplikasi statis yang dibangun dengan Vite di luar repo ini
// (folder "Naruto Journey", base "/shinobi/"): HTML-nya di src/shinobi/page.html, sisanya di
// public/shinobi/. Dibaca sekali waktu build, jadi hasilnya halaman statis.
export const dynamic = "force-static";

export async function GET() {
  const html = await readFile(path.join(process.cwd(), "src/shinobi/page.html"), "utf8");
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
