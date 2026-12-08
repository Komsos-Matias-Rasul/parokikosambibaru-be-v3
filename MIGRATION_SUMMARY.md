# Rangkuman Lengkap Migrasi Backend: Go (`v2`) ke Node.js / Express (`v3`)

Dokumen ini merangkum secara detail seluruh rangkaian analisis, diskusi keputusan teknis, pemetaan kode **1:1**, detail kompatibilitas database produksi, hingga langkah deployment dari `parokikosambibaru-be-v2` (Go) ke `parokikosambibaru-be-v3` (JavaScript / Node.js).

---

## 1. Latar Belakang Masalah & Analisis Insiden

### Gejala Awal
* Ketika URL produksi `https://api.parokikosambibaru.or.id` diakses di browser, server menampilkan halaman Apache/LiteSpeed **`403 Forbidden`** (*"You don't have permission to access this resource"*).
* Pengecekan log di hosting menunjukkan backend sudah berhenti berjalan sejak **5 November**, dengan catatan log terakhir pada **6 November** (`logs/YYYY-MM-DD_core_samara.log`).

### Akar Penyebab Teknis
1. Di shared hosting **cPanel Domainesia**, aplikasi binary **Go** tidak memiliki *process manager* resmi bawaan cPanel dan biasanya dijalankan sebagai proses background manual yang di-proxy lewat `.htaccess`.
2. Saat server shared hosting mengalami restart, maintenance rutin, atau terkena *process killer* cPanel, proses binary Go mati dan **tidak otomatis menyala kembali**.
3. Ketika proses Go mati (atau `.htaccess` tidak mengarah ke proses aktif) dan folder subdomain tidak memiliki `index.html`/`index.php`, web server Apache/LiteSpeed langsung mengembalikan **`403 Forbidden`**.

### Solusi Strategis
* Melakukan **rebuild 1:1 ke JavaScript (Node.js + Express)** karena:
  1. **Satu ekosistem bahasa** dengan seluruh web aplikasi frontend yang semuanya menggunakan **Next.js**.
  2. **Didukung resmi oleh cPanel Domainesia** melalui fitur **Setup Node.js App (Phusion Passenger)**, yang otomatis menyalakan dan me-restart aplikasi Node.js setiap kali ada HTTP request masuk.
  3. **Kompatibilitas Database 100%**: Karena database MySQL produksi di cPanel Domainesia tidak dapat diakses secara remote, seluruh nama tabel, nama kolom SQL, parameter query, dan nama field JSON disalin persis `1:1` dari source code Go lama.

---

## 2. Keputusan Teknis yang Disepakati

| No | Aspek | Keputusan | Alasan |
| :-: | :--- | :--- | :--- |
| 1 | **Bahasa Pemrograman** | **JavaScript Murni (`.js`, CommonJS)** | Ringan di shared hosting cPanel, tidak butuh proses compile/build TypeScript (`tsc`) yang memakan RAM/CPU server. |
| 2 | **Versi Runtime cPanel** | **Node.js `v24.22.3`** | Mengikuti versi yang tersedia di cPanel Domainesia (juga telah dites di lokal dengan Node `v24.21.0`). |
| 3 | **Konfigurasi Rahasia** | **File `.env` (`dotenv`)** | Menggantikan folder `conf/` pada Go `v2` yang sebelumnya dipakai sebagai pengganti `.env` dan di-ignore di Git. |
| 4 | **Bug Auth Middleware Lama** | **Dibiarkan sama persis dulu (`1:1`)** | Di Go `v2`, group `protected := app.Group("/api/core")` mendaftarkan ulang prefix `/api/core/...` (menjadi `/api/core/api/core/...`), sehingga route `/api/core/...` asli berjalan tanpa cek token JWT. Di `v3` perilaku ini dipertahankan dulu agar frontend Admin Next.js tidak tiba-tiba terkena `401 Unauthorized`. |
| 5 | **Workspace Pengerjaan** | **Baca dari `v2`, tulis ke `v3`** | Seluruh file Go diaudit baris demi baris dari `parokikosambibaru-be-v2` sambil menulis kode baru ke `parokikosambibaru-be-v3`. |

---

## 3. Pemetaan Modul & File (`Go v2` -> `JS v3`)

### Pemetaan Library / Package

| Fungsi | Package di Go (`v2`) | Package di Node.js (`v3`) |
| :--- | :--- | :--- |
| HTTP Framework & Routing | `github.com/gin-gonic/gin` | `express` (`^4.21.2`) |
| MySQL Driver & Connection Pool | `github.com/go-sql-driver/mysql` | `mysql2/promise` (`^3.12.0`) |
| Google Cloud Storage | `cloud.google.com/go/storage` | `@google-cloud/storage` (`^7.16.0`) |
| JWT Authentication | `github.com/golang-jwt/jwt/v5` | `jsonwebtoken` (`^9.0.2`) |
| Password Hashing | `golang.org/x/crypto/bcrypt` | `bcryptjs` (`^2.4.3`) |
| UUID Generator (`_id` response) | `github.com/google/uuid` | Built-in `crypto.randomUUID` (Node v24) |
| HTTP Client (Cloud Function) | `net/http` | Built-in `fetch` (Node v24) |
| Environment Variables | Package `conf/` | `dotenv` (`^16.4.7`) |

### Pemetaan File `1:1`

| File Lama di Go (`v2`) | File Baru di JS (`v3`) |
| :--- | :--- |
| `main.go` | `app.js` |
| `conf/*` *(gitignored)* | `conf/index.js` & `.env.example` |
| `hash.go` | `hash.js` |
| `lib/const.go` | `lib/const.js` |
| `lib/db.go` | `lib/db.js` |
| `lib/helper.go` | `lib/helper.js` |
| `lib/logger.go` | `lib/logger.js` |
| `lib/responses.go` | `lib/responses.js` |
| `lib/storage.go` | `lib/storage.js` |
| `services/imageUpload.go` | `services/imageUpload.js` |
| `services/updateObjectName.go` | `services/updateObjectName.js` |
| `controllers/controller.go` | `controllers/controller.js` |
| `controllers/auth/auth_controller.go` | `controllers/auth/auth_controller.js` |
| `controllers/auth/auth_middleware.go` | `controllers/auth/auth_middleware.js` |
| `controllers/profile/*` | `controllers/profile/index.js` |
| `controllers/umkm/*` | `controllers/umkm/index.js` |
| `controllers/zaitun/*` | `controllers/zaitun/index.js` |
| `controllers/editor/*` | `controllers/editor/index.js` (`article.js`, `berita.js`, `category.js`, `edition.js`, `writer.js`) |
| `controllers/image/*` | `controllers/image/index.js` (`article.js`, `edition.js`, `helper.js`) |

---

## 4. Detail Presisi Database, JSON, & Penyempurnaan

### Tabel & Kolom MySQL yang Diakses (100% Identik)
* `announcements`: `id`, `title`, `section`, `thumb_img`, `descriptions`, `details`, `url`, `created_at`, `publish_start`, `publish_end`, `deleted_at`
* `umkm_toko`: `id`, `nama`, `logo`, `kategori`, `jenis_produk`, `alamat`, `kontak_whatsapp`, `kontak_instagram`, `kontak_facebook`, `kontak_telepon`
* `umkm_products`: `id`, `id_toko`, `nama`, `foto`, `harga`, `deskripsi`
* `editions`: `id`, `title`, `edition_year`, `thumb_img`, `cover_img`, `created_at`, `published_at`
* `active_edition`: `edition_id`
* `articles`: `id`, `edition_id`, `title`, `slug`, `category_id`, `writer_id`, `created_at`, `updated_at`, `published_date`, `archived_date`, `cover_img`, `thumb_img`, `thumb_text`, `content_json`, `ads_json`, `is_top_content`
* `categories`: `id`, `label`, `key`, `edition_id`, `order`
* `writers`: `id`, `writer_name`
* `admin_users`: `id`, `email`, `password_hash`

### Detail Kompatibilitas Halus yang Dijaga Persis
1. **Format Envelope Response:** Semua endpoint standar tetap dibungkus dengan `{ "_id": "<uuid>", "timestamp": <epoch_ms>, "data": ... }` (kecuali `/api/core/auth/login` yang langsung mengembalikan `{ "message": "Login berhasil", "token": "..." }` persis seperti di Go).
2. **Tipe Data String vs Number pada Struct Tertentu:** Pada `GET /api/core/editions/:editionId/articles` dan `GET /api/core/drafts`, struct Go memakai `*string` untuk `id` dan `editionId` (menghasilkan `"id": "15"`), sehingga di JS dikonversi ke `String(...)`.
3. **Penyimpanan Konten Draft (`json.RawMessage`):** Pada `PUT /api/core/articles/:articleId/save-draft`, Express mendukung objek JSON maupun string dan limit payload dinaikkan ke **`25mb`** agar artikel panjang tidak gagal disimpan.
4. **Format Tanggal & Zona Waktu UTC:** Pool `mysql2` menggunakan `timezone: 'Z'` dan `dateStrings: true`, menghasilkan format ISO-8601 UTC (`"2026-10-01T08:30:00Z"`), sama persis dengan serialisasi `*time.Time` di Go.
5. **Kompatibilitas `MYSQL_HOST` & `GOOGLE_CREDENTIALS_BASE64`:** `conf/index.js` otomatis memecah format `"host:port"` maupun `"host"`, serta membaca base64 dengan atau tanpa padding `=`.
6. **Perbedaan `location` Gambar Artikel:** `SaveArticleCover` mengembalikan `location` tanpa `/` di depan (`zaitun/articles/...`), sedangkan `SaveArticleImageContents` memotong dari Signed URL sehingga memiliki `/` di depan (`/zaitun/articles/...`).
7. **Variabel `COMPRESS_FUNCTION_URL`:** Dipakai pada `UpdateBeritaThumbnail` untuk memanggil Cloud Function kompresi WebP dan sudah didokumentasikan di `.env.example`.

### Perbaikan Aman yang Sekaligus Disertakan
* **Menghapus `time.Sleep(5 * time.Second)`** di `GET /api/core/editions` agar dashboard Admin jauh lebih responsif.
* **Parameterized Query (`?`) pada pencarian Toko UMKM** agar pencarian dengan tanda petik tunggal (`'`) tidak error SQL dan aman dari SQL Injection.
* **Transaction Rollback & Connection Release** otomatis pada transaksi database/GCS agar tidak terjadi *connection leak* di MySQL cPanel.
* **Menambahkan `GET /`** pada `app.js` agar akses langsung ke `https://api.parokikosambibaru.or.id` di browser menampilkan JSON status `ok`.

---

## 5. Daftar Lengkap Endpoint API di `v3`

| Method | Endpoint | Controller Handler |
| :--- | :--- | :--- |
| `GET` | `/` | Health status (`parokikosambibaru-be-v3`) |
| `GET` | `/ping` | Cek koneksi database MySQL (`pong`) |
| `GET` | `/api/berita` | `Profile.getAllBerita` |
| `GET` | `/api/berita/:beritaId` | `Profile.getBeritaById` |
| `GET` | `/api/umkm/toko` | `UMKM.getToko` |
| `GET` | `/api/umkm/toko/:tokoId` | `UMKM.getTokoById` |
| `GET` | `/api/umkm/products` | `UMKM.getProduct` |
| `GET` | `/api/umkm/products/rand` | `UMKM.getRandomProduct` |
| `GET` | `/api/umkm/products/:productId` | `UMKM.getProductById` |
| `GET` | `/api/umkm/suggest` | `UMKM.getSuggest` |
| `GET` | `/api/editions` | `Zaitun.getAllEditions` |
| `GET` | `/api/editions/:editionId` | `Zaitun.getEditionById` |
| `GET` | `/api/articles` | `Zaitun.getArticlesByCategory` |
| `GET` | `/api/articles/top` | `Zaitun.getTopArticles` |
| `GET` | `/api/articles/:year/:editionId/:slug` | `Zaitun.getArticleBySlug` |
| `POST` | `/api/core/auth/login` | `Auth.login` |
| `POST` | `/api/core/berita` | `Editor.createBerita` |
| `GET` | `/api/core/beritas` | `Editor.getAllBerita` |
| `PUT` | `/api/core/berita/:id` | `Editor.updateBeritaInfo` |
| `PUT` | `/api/core/berita/:id/cover/thumbnail` | `Editor.updateBeritaThumbnail` |
| `DELETE` | `/api/core/berita/:id` | `Editor.deleteBeritaPermanent` |
| `POST` | `/api/core/edition` | `Editor.createEdition` |
| `GET` | `/api/core/editions` | `Editor.getAllEditions` |
| `GET` | `/api/core/editions/:editionId/info` | `Editor.getEditionInfo` |
| `GET` | `/api/core/editions/:editionId/articles` | `Editor.getArticleByEdition` |
| `PUT` | `/api/core/editions/:editionId/save-info` | `Editor.editEditionInfo` |
| `PUT` | `/api/core/editions/:editionId/publish` | `Editor.publishEdition` |
| `POST` | `/api/core/editions/:editionId/cover` | `Image.saveEditionCover` |
| `PUT` | `/api/core/editions/:editionId/cover/thumbnail` | `Image.updateEditionThumbnail` |
| `PUT` | `/api/core/editions/:editionId/cover/rename` | `Image.renameEditionCover` |
| `POST` | `/api/core/article` | `Editor.createArticle` |
| `GET` | `/api/core/articles/:articleId` | `Editor.getArticleById` |
| `GET` | `/api/core/articles/:articleId/info` | `Editor.getArticleInfo` |
| `GET` | `/api/core/articles/:articleId/contents` | `Editor.getArticleContent` |
| `GET` | `/api/core/articles/:articleId/cover` | `Image.getArticleCoverImg` |
| `PUT` | `/api/core/articles/:articleId/save-info` | `Editor.saveTWC` |
| `PUT` | `/api/core/articles/:articleId/save-draft` | `Editor.saveDraft` |
| `PUT` | `/api/core/articles/:articleId/publish` | `Editor.publishArticle` |
| `PUT` | `/api/core/articles/:articleId/archive` | `Editor.archiveArticle` |
| `DELETE` | `/api/core/articles/:articleId` | `Editor.deleteArticlePermanent` |
| `POST` | `/api/core/articles/:articleId/cover` | `Image.saveArticleCover` |
| `POST` | `/api/core/articles/:articleId/images` | `Image.saveArticleImageContents` |
| `PUT` | `/api/core/articles/:articleId/cover/rename` | `Image.renameArticleHeadline` |
| `PUT` | `/api/core/articles/:articleId/cover/thumbnail` | `Image.updateArticleThumbnail` |
| `GET` | `/api/core/drafts` | `Editor.getDrafts` |
| `GET` | `/api/core/categories/by-edition/:editionId` | `Editor.getCategoriesByEdition` |
| `GET` | `/api/core/categories/by-edition/:editionId/active` | `Editor.getNonNullCategoriesByEdition` |
| `GET` | `/api/core/categories/by-article/:articleId` | `Editor.getCategoriesByArticle` |
| `POST` | `/api/core/category` | `Editor.createCategory` |
| `PUT` | `/api/core/category` | `Editor.updateCategoryOrder` |
| `GET` | `/api/core/writers` | `Editor.getAllWriters` |
| `POST` | `/api/core/writer` | `Editor.createWriter` |
| `GET` | `/api/internal` | `refreshCORS` (Google Cloud Storage bucket CORS) |

---

## 6. Checklist Deployment ke cPanel Domainesia

1. **Salin Variabel Konfigurasi:** Salin isi `conf/` dari aplikasi Go lama di File Manager cPanel ke file `.env` berdasarkan `.env.example`.
2. **Bersihkan Subdomain API:** Backup lalu pindahkan/hapus `.htaccess` & binary Go lama di document root `api.parokikosambibaru.or.id` agar tidak bentrok dengan Passenger.
3. **Upload & Setup Node.js App:**
   * Upload seluruh isi `parokikosambibaru-be-v3` (tanpa `node_modules`) beserta `.env`.
   * Buka **Setup Node.js App** -> **Create Application** (`Node.js 24.22.3`, `Production`, URL `api.parokikosambibaru.or.id`, startup file `app.js`).
   * Klik **Create** -> **Run NPM Install** -> **Restart**.
4. **Verifikasi Live:** Tes buka `https://api.parokikosambibaru.or.id/` dan `https://api.parokikosambibaru.or.id/ping`.
