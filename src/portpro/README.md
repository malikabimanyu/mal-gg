# /portpro

Satu halaman HTML di belakang password. Repo ini publik, jadi HTML-nya disimpan **terenkripsi** di
`data/portpro.enc` (AES-256-GCM, kunci diturunkan dari password lewat scrypt). Jangan pernah commit
HTML aslinya atau password-nya.

- `src/app/portpro/route.ts`: GET = gerbang atau halaman, POST = cek password. Bukan `page.tsx`, jadi
  layout dan analytics situs gak ikut.
- `src/portpro/vault.ts`: buka file terenkripsi. `src/portpro/gate.ts`: tampilan gerbang (CSP pakai hash).
- Cookie `__Secure-portpro` (httpOnly, path `/portpro`, 7 hari) isinya kunci, bukan password.
- Ganti isi: `node scripts/portpro-lock.mjs <file.html>`. Ganti password: tambah `--new`.
  Dua-duanya bikin semua orang harus masuk lagi. Password ada di Keychain Mac: `security find-generic-password -s mal.gg/portpro -w`.
- Batasnya: file lama tetap ada di riwayat git, jadi password lama masih bisa membuka versi lama.
