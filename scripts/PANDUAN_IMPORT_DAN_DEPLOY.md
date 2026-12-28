# Panduan Impor Data Excel (`.xlsx`) & Deploy Cloudflare + GitHub

## 1. Ekspor 4 File Excel Lama ke SQL D1
Jalankan di PowerShell dari dalam folder `spj-keuangan-terpadu`:
```powershell
cd scripts
npm install
npm run import
```
Perintah ini otomatis membaca ke-4 file `.xlsx` dari folder `..\1. PUSKESMAS MENSIKU\` dan membuat file:
```text
backend/migrations/0003_import_data.sql
```

## 2. Login Cloudflare (`yanes026@gmail.com`), Buat D1, Migrasi & Deploy Worker
```powershell
cd ..\backend
npm install
npx wrangler login
npx wrangler d1 create spj-keuangan-mensiku
```
Salin `database_id` yang keluar dari terminal, lalu tempel ke `backend/wrangler.jsonc` bagian `"database_id"`.

Terapkan skema + seed + data hasil impor `.xlsx` ke D1:
```powershell
npm run db:migrate:remote
```
Deploy API Worker:
```powershell
npm run deploy
```
Catat URL Worker Anda (contoh: `https://spj-keuangan-api.<subdomain>.workers.dev`).

## 3. Update URL API & Push ke GitHub (`bujang39`)
1. Edit `frontend/config.js`, isi `PROD_API_URL` dengan URL Worker Anda.
2. Push folder `spj-keuangan-terpadu` ke repo baru di akun GitHub **`bujang39`**:
```powershell
cd ..
git init
git add .
git commit -m "Portal SPJ Keuangan Terpadu (4 Modul + Cloudflare D1 + Workers)"
git branch -M main
git remote add origin https://github.com/bujang39/spj-keuangan-mensiku.git
git push -u origin main
```

## 4. Hubungkan Cloudflare Pages (Auto-Deploy)
Di Dashboard Cloudflare (`yanes026@gmail.com`):
1. Masuk **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
2. Pilih repo **`bujang39/spj-keuangan-mensiku`**.
3. Isi konfigurasi build:
   - **Framework preset**: `None`
   - **Build command**: *(kosongkan)*
   - **Build output directory**: `frontend`
4. Klik **Save and Deploy**.
5. Setelah URL Pages aktif (mis. `https://spj-keuangan-mensiku.pages.dev`), tambahkan URL tersebut ke `ALLOWED_ORIGINS` di `backend/wrangler.jsonc`, lalu jalankan `npm run deploy` lagi di folder `backend`.

## 5. First Launch!
Buka URL Cloudflare Pages Anda → buat akun **Super Admin** pertama → atur akun login untuk 4 aplikasi, perbarui Master Instansi & Pejabat bersama, lalu upload Logo/Cap/TTD langsung dari perangkat!
