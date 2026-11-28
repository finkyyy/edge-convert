# edge-convert

Aplikasi web serverless **Konverter Mata Uang & Suhu** berbasis Cloudflare Workers. Seluruh logika backend dan tampilan (HTML/CSS/JavaScript) berada dalam satu file, `src/index.js`. Browser hanya mengirim permintaan ke endpoint API; semua perhitungan dilakukan di Worker.
Demo : https://edge-convert.pingfidelia.workers.dev/

Fitur:

- Mata uang: IDR, USD, EUR, JPY, SGD (kurs statis, basis 1 USD).
- Suhu: Celsius, Fahrenheit, Kelvin (konversi lewat Celsius).
- UI responsif, dua tab, tombol tukar unit, tema malam Natal berkontras tinggi.
- Informasi server: lokasi edge (`request.cf.colo`), waktu proses server, dan round-trip dari browser.

## Tema Natal dan animasi

Tampilan memakai palet merah cranberry, hijau pinus, emas hangat, dan putih salju. Kartu bergaya kaca (glassmorphism) ditemani garland lampu, pohon dan hadiah SVG, topi Santa di judul, serta maskot manusia salju. Semua visual dibuat dengan CSS, SVG inline, dan emoji tanpa aset eksternal.

Animasi yang digunakan:

- 36 keping salju turun dengan ukuran, kecepatan, dan arah acak; bisa dimatikan lewat tombol ❄ di pojok kartu.
- Lampu garland berkedip bergantian dan topi Santa bergoyang pelan.
- Manusia salju mengambang, "berpikir" saat tombol ditekan, melompat senang saat hasil muncul, dan menggeleng saat error.
- Hasil muncul seperti hadiah dibuka (tutup kotak terbuka + efek pop) disertai 20 partikel confetti.
- Indikator tab bergeser, panel tab fade-slide, tombol tukar berputar 180°, dan tombol Konversi menampilkan kepingan salju berputar saat loading.
- Pesan error bergetar singkat.

Semua animasi hanya memakai `transform` dan `opacity`, serta dimatikan saat `prefers-reduced-motion: reduce` aktif. Perhitungan konversi tetap sepenuhnya di Worker lewat `fetch()` ke `/api/convert`.

## Menjalankan di lokal

Butuh Node.js 18 atau lebih baru.

```bash
cd edge-convert
npm install
npm run dev
```

Buka `http://localhost:8787`. Hentikan server dengan `Ctrl+C`.

Tanpa instalasi lokal, server juga bisa dijalankan lewat `npx wrangler dev`.

## Struktur proyek

```text
edge-convert/
├── src/index.js       # Worker + halaman HTML/CSS/JS + endpoint API
├── wrangler.jsonc     # konfigurasi Worker (name, main, compatibility_date)
├── package.json       # script npm: dev dan deploy
├── .gitignore
└── README.md
```

Tidak ada framework, database, KV, R2, atau API eksternal. Satu-satunya devDependency adalah `wrangler`.

## API

### `GET /`

Mengembalikan halaman aplikasi (`text/html; charset=UTF-8`).

### `POST /api/convert`

Body JSON:

```json
{ "type": "currency", "amount": 100, "from": "USD", "to": "IDR" }
```

Contoh sukses:

```json
{
  "ok": true,
  "type": "currency",
  "from": "USD",
  "to": "IDR",
  "amount": 100,
  "result": 1620000,
  "formula": "amount / 1 * 16200 (basis: 1 USD = 16200 IDR)",
  "meta": {
    "servedBy": "Cloudflare Workers",
    "edgeLocation": "SIN",
    "processingMs": 2
  }
}
```

Contoh pemanggilan dengan `curl`:

```bash
curl -X POST http://localhost:8787/api/convert \
  -H "Content-Type: application/json" \
  -d "{\"type\":\"temperature\",\"amount\":100,\"from\":\"Celsius\",\"to\":\"Fahrenheit\"}"
```

Error mengembalikan HTTP 400/404/405 dengan bentuk:

```json
{ "ok": false, "error": "pesan dalam bahasa Indonesia" }
```

Validasi yang diterapkan: JSON valid, `amount` berupa angka finite, unit dikenali, mata uang tidak negatif, dan suhu tidak di bawah nol mutlak (-273,15 °C).

## Upload ke GitHub

Dari folder proyek:

```bash
git init
git add .
git commit -m "Initial commit: edge-convert worker"
git branch -M main
git remote add origin https://github.com/<username>/edge-convert.git
git push -u origin main
```

Buat repository kosong bernama `edge-convert` di GitHub terlebih dahulu, lalu ganti `<username>` dengan akun GitHub Anda.

## Menyambungkan repository ke Cloudflare Workers

1. Buka dashboard Cloudflare, masuk ke **Workers & Pages**.
2. Pilih **Create** → **Workers** → **Import a repository**.
3. Pilih repository GitHub `edge-convert` dan izinkan akses jika diminta.
4. Pada pengaturan build, nama Worker **harus sama** dengan `name` di `wrangler.jsonc`, yaitu `edge-convert`.
5. Setelan build command: kosongkan/tidak diperlukan. Deploy command:

   ```bash
   npx wrangler deploy
   ```

6. Simpan dan deploy. Setelah deploy, Cloudflare memberi URL Worker, misalnya `https://edge-convert.<subdomain>.workers.dev`.

Alternatif dari lokal (setelah `npx wrangler login`):

```bash
npx wrangler deploy
```

## Alur request-response

1. Browser memuat `GET /`; Worker mengembalikan satu dokumen HTML berisi CSS dan JavaScript browser.
2. Pengguna memilih tab, mengisi nilai, lalu menekan **Konversi**.
3. JavaScript browser mengirim `POST /api/convert` dengan body JSON berisi `type`, `amount`, `from`, dan `to`.
4. Worker memvalidasi input, melakukan konversi, mengukur `processingMs`, lalu mengembalikan JSON hasil beserta `formula` dan `meta`.
5. Browser menampilkan hasil dengan format `id-ID`, serta menghitung round-trip secara lokal. Jika API mengembalikan error atau jaringan gagal, pesan error ditampilkan dalam kotak merah.

## Konsep serverless yang dipakai

- **V8 Isolates:** Worker berjalan di isolat V8 yang sangat ringan, bukan VM atau kontainer penuh, sehingga bisa start hampir instan.
- **Edge Network:** Kode dijalankan di lokasi edge terdekat pengguna. `request.cf.colo` menunjukkan kode lokasi tersebut (misalnya `SIN`).
- **Event-driven:** Worker hanya aktif ketika ada request HTTP; tidak ada proses yang terus berjalan.
- **Stateless tanpa storage:** Setiap request berdiri sendiri. Tidak ada database, KV, R2, atau session yang disimpan; kurs dan logika konversi tertanam langsung di kode.
