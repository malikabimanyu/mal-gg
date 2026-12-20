import "server-only";

import { createDecipheriv, scrypt } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { brotliDecompressSync } from "node:zlib";

/**
 * The page is stored encrypted (data/portpro.enc), because this repository is public. The key is
 * derived from the password, so nothing in the repo, the build or the server's settings can open
 * the file. Layout: "PP1" · salt (16) · iv (12) · GCM tag (16) · AES-256-GCM(brotli(html)).
 * Written by scripts/portpro-lock.mjs; keep the two in step.
 */
const MAGIC = "PP1";
const SALT = 3;
const IV = SALT + 16;
const TAG = IV + 12;
const BODY = TAG + 16;
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

let stored: Promise<Buffer> | undefined;

function vault() {
  stored ??= readFile(path.join(process.cwd(), "data/portpro.enc")).then((file) => {
    if (file.toString("latin1", 0, SALT) !== MAGIC) throw new Error("portpro.enc: unknown format");
    return file;
  });
  stored.catch(() => (stored = undefined));
  return stored;
}

/** Hyphens, spaces and capitals don't count, so a password survives being retyped. */
const normalize = (password: string) => password.toLowerCase().replace(/[^a-z0-9]/g, "");

export async function deriveKey(password: string) {
  const salt = (await vault()).subarray(SALT, IV);
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(normalize(password), salt, 32, SCRYPT, (error, key) => (error ? reject(error) : resolve(key))),
  );
}

/** The brotli-compressed page, or null when the key is wrong (GCM rejects it as a whole). */
export async function open(key: Buffer) {
  if (key.length !== 32) return null;
  const file = await vault();
  const decipher = createDecipheriv("aes-256-gcm", key, file.subarray(IV, TAG), { authTagLength: 16 });
  decipher.setAuthTag(file.subarray(TAG, BODY));
  const page = decipher.update(file.subarray(BODY));
  try {
    decipher.final();
  } catch {
    return null;
  }
  return page;
}

export const inflate = (page: Buffer) => brotliDecompressSync(page);
