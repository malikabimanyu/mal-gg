@AGENTS.md

# Hosting (Cloudflare)

Situs di-host di Cloudflare sebagai Worker `mal-gg`, bukan Vercel. Semua route statis, jadi `next.config.ts` memakai `output: "export"` (hasilnya `out/`) dan `images.unoptimized` (gak ada image optimizer: gambar di `public/` sudah diperkecil sendiri, mis. `profile/avatar.webp` = 3× ukuran tampil). Jangan tambah fitur yang butuh server Next (route handler dinamis, `headers()`/`redirects()` di config, ISR, middleware); header respons ada di `public/_headers`.

- **Deploy**: `npm run deploy` = `next build` → `node scripts/cloudflare-build.mjs` (menyusun Build Output di `.cloudflare/output`: `out/` sebagai aset + Worker) → `cf deploy --prebuilt`. Butuh login sekali: `npx cf auth login`. `cf deploy ./out` sengaja ditolak karena config punya entrypoint.
- **Worker** `worker/index.js`: cuma melayani `/motion/videos/*` (`assets.runWorkerFirst` di `cloudflare.config.ts`). Static assets Cloudflare mengabaikan header `Range`, padahal Safari butuh `206` untuk memutar video; Worker memotong byte-nya sendiri. Aset yang diterima Worker gak membawa `Content-Length`, jadi skrip build menanam ukuran tiap video ke placeholder `/* @video-sizes */ {}`. Edge Cloudflare membuang `Range: bytes=0-`, jadi permintaan itu dapat `200` (normal).
- **Domain**: `www.mal.gg` = Custom Domain Worker (`worker.domains` di `cloudflare.config.ts`; `cf deploy` yang membuat record DNS-nya dan menolak hostname yang masih punya record lain, code 100117 — hapus record itu dulu, lalu `npx cf workers triggers deploy --prebuilt`), `workersDev: false`, `previewUrls: false`. `/cdn-cgi/trace` menunjukkan apakah sebuah perangkat sudah lewat Cloudflare. `/robots.txt` dijawab Cloudflare dengan teks "Content Signals Policy" (komentar saja, gak memblokir apa pun) karena situs gak punya robots.txt sendiri. Apex `mal.gg` = record A proxied ke `192.0.2.0` (placeholder, gak pernah dihubungi) + Redirect Rule zona (fase `http_request_dynamic_redirect`) → `https://www.mal.gg` + path, query ikut, `308`. www kanonis karena stream GA-nya untuk www.
- **Setelan zona** (di luar repo, ubah lewat `npx cf zones settings edit <id> -z mal.gg --body '{"value":…}'`): `always_use_https` on, HSTS `max-age=63072000` tanpa subdomain/preload (sama dengan Vercel dulu), `min_tls_version` 1.2, `browser_cache_ttl` 0 = ikut `Cache-Control` dari aset (bawaan 4 jam bikin HTML basi di browser setelah deploy).
- **Cek setelah deploy** (pakai GET, bukan `curl -I`: HEAD gak punya body, jadi Worker menjawab `200`): `curl -s -o /dev/null -D - -H "Range: bytes=0-1" https://www.mal.gg/motion/videos/<file>` harus `206` dengan `content-range: bytes 0-1/<ukuran>`.
- **Kuota**: tiap request video memanggil Worker, dan paket Free = 100 ribu request/hari untuk **semua** Worker di akun (reset 07.00 WIB). Kalau habis, video dapat `429` sampai reset (halaman & poster tetap jalan). Jalan keluar kalau sering kena: Workers Paid, atau video dipindah ke R2 (Range native, tanpa Worker).

# Motion gallery (`/motion`)

Sub-app keenam: dinding video interaction/motion buatan Mal. Layout meniru kolom galeri firmanjp-portfolio.vercel.app, dengan kolom bio kiri dibuang dan grid dipindah ke tengah: max 1076px, gap 18px, kartu radius 10px dengan ring hairline. Mulai 768px ada 2 kolom (±505px); HP landscape mulai 576px juga 2 kolom, dan lebar frame dibatasi tinggi layar supaya kartu 4:3 muat di antara fade. Di bawah itu 1 kolom. Breakpoint ini adalah varian `mo-two` di globals.css dan harus sama dengan `TWO_COLUMNS` di komponen. Route di `src/app/motion/` (layout = metadata + Geist; page = `MotionGallery`), kode di `src/motion/` (`components/motion-gallery.tsx`, `lib/`), aset di `public/motion/` (`videos/`, `posters/`).

- **Aset**:
  - Video mentah ada di `porto motion/<n>.mp4` (gitignored). Nomor file = urutan galeri; nama yang bentrok (`1.mp4` vs `01.mp4`) bikin skripnya berhenti.
  - Diubah oleh `node scripts/motion-assets.mjs` (butuh ffmpeg/ffprobe + sharp) jadi:
    - H.264 960px CRF 24, fps asli, tanpa audio, faststart, di-tag BT.709;
    - poster WebP dari frame 0 encode itu, dikonversi dengan matriks yang sama (supaya fade poster → video gak geser warna);
    - nama file ber-hash, total ±36 MB;
    - `src/motion/lib/clips.json` (jangan diedit tangan).
  - Klip yang sumber dan setting encode-nya gak berubah di-skip (`porto motion/.web-cache.json`).
  - File lama baru dihapus setelah `clips.json` ditulis, jadi run yang gagal di tengah gak pernah bikin registry nunjuk ke file yang udah hilang.
  - Nama ber-hash `/motion/videos|posters/<n>.<hash>.*` disajikan dengan `Cache-Control: immutable` (`public/_headers` untuk poster, `worker/index.js` untuk video).
  - Nambah atau ganti video: taruh filenya di folder itu, lalu jalankan skrip.
- **Gerak**:
  - Tiap kolom loop vertikal tanpa ujung: kartu dirender dua kali, track di-translate modulo tinggi satu set. Salinan kedua `aria-hidden` dan gak bisa difokus.
  - Kolom 1 naik, kolom 2 turun, 26 px/dtk (`SPEED`).
  - Satu kolom berhenti pelan kalau:
    - di-hover mouse;
    - ditahan jari;
    - salah satu kartunya difokus keyboard. Tab menyusuri kartu dan menggeser kartu yang difokus ke dalam layar.
  - Wheel (kecuali Ctrl/pinch zoom), panah, PageUp/PageDown/Space, dan drag jari (dengan fling) mendorong dinding. Kolom yang turun dicerminkan. Tombol dan link cuma "menahan" Space/Enter.
  - Tombol Pause/Play menghentikan gerak dan video (WCAG 2.2.2). Tombol ini ada di atas dinding yang di-key per jumlah kolom, jadi rotasi HP gak membatalkan Pause; dia juga elemen pertama di DOM, jadi Tab pertama mendarat di sana.
  - Poster dan video baru dimuat/diputar saat dekat layar (IntersectionObserver ber-root container, margin 35%). Buffer video dilepas lagi saat kartu jauh, jadi memori tetap datar.
  - Containernya `overflow: clip` (gak bisa di-scroll find-in-page/AT) dan tanpa menu konteks sentuh.
- **Still**:
  - Server merender versi diam: layout sama, poster saja, scroll biasa. Versi ini juga dipakai untuk `prefers-reduced-motion` dan tanpa JS.
  - Kartu = tombol `aria-pressed`. Video cuma main kalau diklik/Enter/Space, gak pernah karena hover.
  - Layout 1 kolom dan 2 kolom ada dua-duanya di DOM, masing-masing dalam urutan baca; yang gak tampil `display: none`.
  - Setelah hydration, dinding bergerak menggantikannya tanpa lompatan (posisi awal sama, poster baris awal eager dari cache).
- **Token**: bagian "Motion" di `src/app/globals.css`, prefix `mo-`:
  - `bg-mo-page`, `text-mo-ink`, `shadow-mo-card`, `rounded-mo-card`;
  - varian `mo-two`;
  - `.mo-edge` = blur bertingkat di tepi atas/bawah.

  Base style di-scope ke `.mo-root`. Jangan pakai token site di dalamnya.
- **Verifikasi**: `npx tsc --noEmit`, `npx eslint src/motion src/app/motion scripts/motion-assets.mjs`, `npm run build` (jangan barengan `next dev`). Smoke test:
  - `/motion`: dua kolom berlawanan arah, hover dan Tab menahan kolom, Pause bertahan setelah resize lewat 768px;
  - lebar 375: satu kolom, tanpa scroll samping;
  - 667×375 landscape: dua kolom, kartu muat;
  - reduced motion: galeri diam, klik = main.
