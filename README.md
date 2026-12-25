# mal.gg

Situs pribadi Mal — halaman utama hasil slicing Figma, plus galeri motion di `/motion`.

## Menjalankan

```bash
npm install
npm run dev
```

Buka http://localhost:3000. Galeri motion ada di http://localhost:3000/motion.

## Susunan

```
src/
  app/         layout (font, metadata, ikon, Google Analytics) · page · globals.css (design token)
  components/  profile-avatar · card-game · bio-block · logo-marquee · divider · project-list · reveal
  lib/         site.ts (semua konten & tautan) · cards.ts · motion.ts
  app/motion/  galeri video motion (route + layout Geist)
  motion/      dinding video yang jalan sendiri + registry klip (clips.json hasil skrip)
scripts/       motion-assets.mjs — video mentah (porto motion/) → public/motion/ (MP4 960px + poster) + src/motion/lib/clips.json
               cloudflare-build.mjs — out/ + worker/ → .cloudflare/output (untuk cf deploy)
worker/        Worker Cloudflare: byte range untuk video /motion (Safari)
public/        logos · cards · icons · profile · audio · motion/ (video + poster, nama file ber-hash)
```

Semua teks, tautan, dan daftar logo ada di `src/lib/site.ts` — ubah di situ, bukan di komponen.

Warna, bayangan, dan font didefinisikan sebagai token di `src/app/globals.css`.

## Deploy

Di-host di Cloudflare (Worker `mal-gg`) sebagai static export:

```bash
npx cf auth login   # sekali saja
npm run deploy
```

## Catatan

- Stack: Next.js (App Router) · Tailwind v4 · anime.js v4
- Aset sumber (foto mentah, sprite kartu asli, file audio mentah) sengaja tidak
  masuk repo; yang terpakai sudah diekspor ke `public/`.
- Setiap animasi menghormati `prefers-reduced-motion`.
