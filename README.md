# Paroki Kosambi Baru Backend v3 (Node.js / Express)

Rebuild 1:1 dari backend Go (`parokikosambibaru-be-v2`) ke JavaScript murni (**Node.js + Express**) untuk deployment stabil menggunakan **Setup Node.js App (Phusion Passenger)** di cPanel Domainesia.

## Kebutuhan
- Node.js `>= 18` (mendukung penuh **Node.js v24.x** di cPanel Domainesia)
- MySQL Database (skema & nama kolom 100% sama dengan `v2`)

## Cara Menjalankan di Lokal
1. Salin `.env.example` menjadi `.env` dan isi nilainya sesuai file `conf/` dari project Go `v2`:
   ```bash
   cp .env.example .env
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Jalankan server:
   ```bash
   npm run dev
   # atau production:
   npm start
   ```

## Cara Deploy ke cPanel Domainesia (Setup Node.js App)
1. **Bersihkan `.htaccess` lama dari aplikasi Go** di document root subdomain `api.parokikosambibaru.or.id` (backup dulu file `conf/` lama untuk menyalin isi variabel ke `.env`).
2. Upload seluruh isi folder `parokikosambibaru-be-v3` (kecuali `node_modules`) ke folder aplikasi di cPanel (misal `/home/<user>/parokikosambibaru-be-v3` atau folder subdomain).
3. Buat file `.env` di dalam folder aplikasi tersebut (atau isi lewat bagian **Environment variables** di menu Setup Node.js App) berdasarkan `.env.example`.
4. Buka menu **Setup Node.js App** di cPanel -> klik **Create Application**:
   - **Node.js version**: `24.22.3` (atau versi LTS yang tersedia)
   - **Application mode**: `Production`
   - **Application root**: path folder project `parokikosambibaru-be-v3`
   - **Application URL**: `api.parokikosambibaru.or.id`
   - **Application startup file**: `app.js`
5. Klik **Create**, lalu klik tombol **Run NPM Install**, kemudian **Restart**.
6. Buka `https://api.parokikosambibaru.or.id/` (cek server hidup) dan `https://api.parokikosambibaru.or.id/ping` (cek koneksi MySQL `pong`).
7. Log harian tetap tercatat otomatis di folder `logs/YYYY-MM-DD_core_samara.log` sama seperti di Go `v2`.
