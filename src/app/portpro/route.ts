import { readFile } from "node:fs/promises";
import path from "node:path";
import type { NextRequest } from "next/server";

import { gate } from "@/portpro/gate";
import { deriveKey, inflate, open } from "@/portpro/vault";

// A password in front of one HTML file. See src/portpro/README.md.
const PATH = "/portpro";
const COOKIE = "__Secure-portpro";
const WEEK = 7 * 24 * 60 * 60;

const PRIVATE = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "Referrer-Policy": "same-origin",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
};

// The page carries its own styles, scripts, pictures and fonts, and may not call anything else.
const PAGE_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'";

let font: Promise<string> | undefined;

async function showGate(status: number, error?: string) {
  font ??= readFile(path.join(process.cwd(), "data/portpro-gate.woff2"), "base64").catch(() => "");
  const { html, csp } = gate(await font, error);
  return new Response(html, {
    status,
    headers: { ...PRIVATE, "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": csp },
  });
}

// Slows down guessing from one address. It is kept per server instance, so it is a brake and not
// the lock: the lock is the length of the password.
const WINDOW = 10 * 60 * 1000;
const TRIES = 30;
const tries = new Map<string, { count: number; until: number }>();

const address = (request: NextRequest) =>
  request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";

function blocked(ip: string) {
  const entry = tries.get(ip);
  if (entry && entry.until < Date.now()) tries.delete(ip);
  return (tries.get(ip)?.count ?? 0) >= TRIES;
}

function count(ip: string) {
  const now = Date.now();
  if (tries.size > 5000) for (const [key, entry] of tries) if (entry.until < now) tries.delete(key);
  const entry = tries.get(ip);
  if (entry) entry.count++;
  else if (tries.size < 20000) tries.set(ip, { count: 1, until: now + WINDOW });
}

function forgive(ip: string) {
  const entry = tries.get(ip);
  if (entry) entry.count--;
}

export async function GET(request: NextRequest) {
  const cookie = request.cookies.get(COOKIE)?.value;
  const page = cookie ? await open(Buffer.from(cookie, "base64url")) : null;
  if (!page) return showGate(200);

  const brotli = /\bbr\b/.test(request.headers.get("accept-encoding") ?? "");
  return new Response(new Uint8Array(brotli ? page : inflate(page)), {
    headers: {
      ...PRIVATE,
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": PAGE_CSP,
      Vary: "Accept-Encoding, Cookie",
      ...(brotli && { "Content-Encoding": "br" }),
    },
  });
}

export async function POST(request: NextRequest) {
  const ip = address(request);
  if (blocked(ip)) return showGate(429, "Too many tries. Please wait ten minutes and try again.");
  // Counted before the slow part, so that many tries at once are stopped too.
  count(ip);

  let password: FormDataEntryValue | null = null;
  if (Number(request.headers.get("content-length") ?? 0) <= 2048) {
    password = await request.formData().then((form) => form.get("password"), () => null);
  }
  const key = typeof password === "string" && password.length <= 200 ? await deriveKey(password) : null;
  if (!key || !(await open(key))) {
    return showGate(401, "That password didn’t work. Check for missing characters and try again.");
  }

  forgive(ip);
  return new Response(null, {
    status: 303,
    headers: {
      ...PRIVATE,
      Location: PATH + request.nextUrl.search,
      "Set-Cookie": `${COOKIE}=${key.toString("base64url")}; Path=${PATH}; Max-Age=${WEEK}; HttpOnly; Secure; SameSite=Lax`,
    },
  });
}
