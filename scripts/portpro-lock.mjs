// Encrypts one self-contained HTML file into data/portpro.enc for /portpro.
//
//   node scripts/portpro-lock.mjs <file.html>          same password as before
//   node scripts/portpro-lock.mjs <file.html> --new    new random password
//
// Every run signs everyone out once it is live: the key changes along with the file.
//
// The password lives in this Mac's Keychain only, never in the repo. Read it with:
//   security find-generic-password -s mal.gg/portpro -w
import { spawnSync } from "node:child_process";
import { createCipheriv, randomBytes, randomInt, scryptSync } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { brotliCompressSync, constants } from "node:zlib";

const SERVICE = "mal.gg/portpro";
const OUT = new URL("../data/portpro.enc", import.meta.url);
const [file, flag] = process.argv.slice(2);
if (!file || (flag && flag !== "--new")) throw new Error("usage: node scripts/portpro-lock.mjs <file.html> [--new]");

// 25 characters out of 31 (no i, l, o, 0, 1), about 124 bits.
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const generate = () =>
  Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("")).join("-");

// Read first: a wrong file name must not cost us the stored password.
const html = readFileSync(file);

let password;
if (flag === "--new") {
  password = generate();
  // Through stdin, so that it never shows up in the list of running processes.
  spawnSync("security", ["-i"], { input: `add-generic-password -U -a portpro -s ${SERVICE} -w ${password}\n` });
}
const saved = spawnSync("security", ["find-generic-password", "-s", SERVICE, "-w"], { encoding: "utf8" }).stdout.trim();
if (!saved || (password && saved !== password)) throw new Error("no password in the Keychain; run with --new");
password = saved;

const salt = randomBytes(16);
const iv = randomBytes(12);
const key = scryptSync(password.toLowerCase().replace(/[^a-z0-9]/g, ""), salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
const packed = brotliCompressSync(html, {
  params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_LGWIN]: 22, [constants.BROTLI_PARAM_SIZE_HINT]: html.length },
});
const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: 16 });
const body = Buffer.concat([cipher.update(packed), cipher.final()]);
writeFileSync(OUT, Buffer.concat([Buffer.from("PP1"), salt, iv, cipher.getAuthTag(), body]));
console.log(`data/portpro.enc: ${html.length} bytes of HTML, ${body.length} encrypted, ${flag ? "NEW" : "same"} password`);
