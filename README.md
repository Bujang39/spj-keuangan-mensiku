# Portal SPJ Keuangan Terpadu — UPTD Puskesmas Mensiku

Penggabungan 4 aplikasi SPJ Keuangan menjadi **1 Portal Terpadu** dengan:
- **Frontend**: **Cloudflare Pages** (auto-deploy dari GitHub `bujang39`)
- **Backend API & Auth**: **Cloudflare Workers** (akun Cloudflare `yanes026@gmail.com`)
- **Database**: **Cloudflare D1** (SQLite — gratis, tanpa Google Sheets)
- **Aset Logo, Cap & TTD**: **Upload langsung dari perangkat** oleh Super Admin → tersimpan di D1 (`app_assets`), **100% gratis tanpa kartu kredit / R2**

## Struktur Folder

```text
spj-keuangan-terpadu/
├── backend/
│   ├── wrangler.jsonc
│   ├── package.json
│   ├── migrations/
│   │   ├── 0001_init.sql     # Skema Auth, Master Bersama & 4 Modul (A/B/C/D)
│   │   └── 0002_seed.sql     # Data awal master instansi & pejabat bersama
│   └── src/
│       ├── index.js          # REST API router (Setup, Auth, Super Admin, Master, Assets, Summary)
│       ├── auth.js           # Middleware sesi & RBAC per modul
│       └── utils.js          # PBKDF2 hashing, CORS, audit log, helpers
└── frontend/
    ├── config.js             # URL API Worker (lokal & produksi)
    ├── index.html
    ├── css/app.css
    └── js/
        ├── api.js
        └── app.js            # Setup Awal, Portal, Login 4 Modul, Dashboard & Super Admin
```

## Langkah Deploy (Cloudflare `yanes026@gmail.com` + GitHub `bujang39`)

### 1. Setup Backend Cloudflare Worker + D1
Masuk ke folder `backend`:
```powershell
cd backend
npm install
npx wrangler login
```
Login menggunakan akun Cloudflare **`yanes026@gmail.com`**.

Buat database D1:
```powershell
npx wrangler d1 create spj-keuangan-mensiku
```
Salin `database_id` yang muncul, lalu tempel ke `backend/wrangler.jsonc` bagian `"database_id"`.

Jalankan migrasi ke D1 remote:
```powershell
npm run db:migrate:remote
```

Deploy Worker API:
```powershell
npm run deploy
```
Catat URL Worker yang keluar (contoh: `https://spj-keuangan-api.<subdomain>.workers.dev`).

### 2. Hubungkan Frontend ke GitHub `bujang39` & Cloudflare Pages
1. Edit `frontend/config.js` → ganti `PROD_API_URL` dengan URL Worker Anda di atas.
2. Buat repo baru di GitHub akun **`bujang39`** (misalnya `spj-keuangan-mensiku`), lalu push isi folder `spj-keuangan-terpadu` ke repo tersebut:
   ```powershell
   git init
   git add .
   git commit -m "Tahap 1: Portal SPJ Keuangan Terpadu (Cloudflare D1 + Workers + Pages)"
   git branch -M main
   git remote add origin https://github.com/bujang39/spj-keuangan-mensiku.git
   git push -u origin main
   ```
3. Buka **Cloudflare Dashboard** (`yanes026@gmail.com`) → **Workers & Pages** → **Create** → **Pages** → **Connect to Git** → pilih repo `bujang39/spj-keuangan-mensiku`.
   - **Framework preset**: `None`
   - **Build command**: *(kosongkan)*
   - **Build output directory**: `frontend`
4. Setelah URL Cloudflare Pages aktif (mis. `https://spj-keuangan-mensiku.pages.dev`), tambahkan URL tersebut ke `ALLOWED_ORIGINS` di `backend/wrangler.jsonc` lalu jalankan `npm run deploy` lagi di folder `backend`.

### 3. First Launch (Buat Akun Super Admin)
1. Buka URL Cloudflare Pages Anda.
2. Karena tabel `users` masih kosong, halaman **Setup Awal Super Admin** akan muncul otomatis.
3. Buat akun Super Admin pertama Anda. Setelah selesai, halaman setup otomatis terkunci permanen.
4. Masuk ke **Pengaturan Super Admin** untuk:
   - Membuat akun login terpisah untuk ke-4 aplikasi (atur izin modul & role `ADMIN`/`VIEWER`)
   - Memperbarui **Master Instansi & Pejabat Bersama** (berlaku untuk 4 aplikasi)
   - Meng-upload **Logo Pemkab, Logo Puskesmas, Cap Kapus, dan TTD** langsung dari perangkat

## Uji Coba Lokal (Opsional)
Terminal 1 (backend):
```powershell
cd backend
npm install
npm run db:migrate:local
npm run dev
```
Terminal 2 (frontend):
```powershell
npx --yes serve frontend -l 8788
```
Lalu buka `http://localhost:8788`.
