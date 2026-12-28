-- ============================================================================
-- MIGRATION 0001: SKEMA TERPADU SPJ KEUANGAN UPTD PUSKESMAS MENSIKU
-- Database: Cloudflare D1 (SQLite)
-- ============================================================================

PRAGMA foreign_keys = ON;

-- ----------------------------------------------------------------------------
-- 1. AUTENTIKASI, HAK AKSES PER APLIKASI, SESI & AUDIT LOG
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email TEXT UNIQUE COLLATE NOCASE,
  full_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,          -- Format: pbkdf2$iterations$saltHex$hashHex
  is_super_admin INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS user_app_access (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  app_code TEXT NOT NULL CHECK (app_code IN ('PENGELUARAN', 'PENERIMAAN', 'BARJAS', 'SPP')),
  role TEXT NOT NULL DEFAULT 'ADMIN' CHECK (role IN ('ADMIN', 'VIEWER')),
  is_enabled INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, app_code),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,          -- SHA-256 hex dari random token
  user_id INTEGER NOT NULL,
  active_app_code TEXT CHECK (active_app_code IN ('PORTAL', 'PENGELUARAN', 'PENERIMAAN', 'BARJAS', 'SPP')),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  username TEXT NOT NULL,
  app_code TEXT NOT NULL,
  action TEXT NOT NULL,
  detail TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_app ON audit_logs(app_code);

-- ----------------------------------------------------------------------------
-- 2. MASTER BERSAMA (DIPAKAI OLEH KE-4 APLIKASI)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS master_instansi (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '',
  label TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS master_pejabat (
  role_key TEXT PRIMARY KEY,            -- KPA, KASUBAG_TU, PPTK, BENDAHARA_PENGELUARAN, BENDAHARA_PENERIMAAN, PENGURUS_BARANG
  jabatan TEXT NOT NULL DEFAULT '',
  nama TEXT NOT NULL DEFAULT '',
  pangkat TEXT NOT NULL DEFAULT '',
  nip TEXT NOT NULL DEFAULT '',
  nomor_sk TEXT NOT NULL DEFAULT '',
  tgl_sk TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS master_pegawai (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nama TEXT NOT NULL,
  nip TEXT NOT NULL DEFAULT '-',
  pangkat TEXT NOT NULL DEFAULT '-',
  jabatan TEXT NOT NULL DEFAULT '-',
  status TEXT NOT NULL DEFAULT 'ASN',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Aset cetak (Logo, Cap, TTD) — di-upload langsung dari perangkat oleh Super Admin
CREATE TABLE IF NOT EXISTS app_assets (
  asset_key TEXT PRIMARY KEY,           -- LOGO_PEMKAB, LOGO_PUSKESMAS, CAP_KAPUS, TTD_KAPUS, TTD_BENDAHARA_PENGELUARAN, TTD_BENDAHARA_PENERIMAAN
  label TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  data_url TEXT NOT NULL,               -- Base64 data URL (terkompresi ringan)
  size_bytes INTEGER NOT NULL DEFAULT 0,
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ----------------------------------------------------------------------------
-- 3. MODUL A: SPJ BENDAHARA PENGELUARAN (prefiks: exp_)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS exp_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS exp_rekening (
  id TEXT PRIMARY KEY,                  -- mis. BLUD-001, NBLUD-001
  jenis_dana TEXT NOT NULL,             -- BLUD / NON BLUD
  kelompok_filter TEXT NOT NULL,
  kategori_utama TEXT NOT NULL DEFAULT '',
  sub_kelompok TEXT NOT NULL DEFAULT '',
  kode_sub_keg TEXT NOT NULL DEFAULT '',
  kode_rek TEXT NOT NULL,
  uraian TEXT NOT NULL,
  jenis_spj TEXT NOT NULL DEFAULT 'LS_BARJAS',
  pagu REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS exp_jurnal_transaksi (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tanggal TEXT NOT NULL,                -- YYYY-MM-DD
  bulan INTEGER NOT NULL,               -- 1..12
  tahun INTEGER NOT NULL,               -- YYYY
  jenis_dana TEXT NOT NULL,             -- BLUD / NON BLUD
  tipe TEXT NOT NULL,                   -- PENERIMAAN / PENGELUARAN
  id_akun TEXT,                         -- FK logis ke exp_rekening.id
  kelompok TEXT NOT NULL DEFAULT '',
  kode_rek_full TEXT NOT NULL DEFAULT '',
  bukti TEXT NOT NULL DEFAULT '',
  uraian TEXT NOT NULL DEFAULT '',
  bruto REAL NOT NULL DEFAULT 0,
  ppn REAL NOT NULL DEFAULT 0,
  pph21 REAL NOT NULL DEFAULT 0,
  pph22 REAL NOT NULL DEFAULT 0,
  pph23 REAL NOT NULL DEFAULT 0,
  pph42 REAL NOT NULL DEFAULT 0,
  phr REAL NOT NULL DEFAULT 0,
  iwp2 REAL NOT NULL DEFAULT 0,
  iwp8 REAL NOT NULL DEFAULT 0,
  bpjs1 REAL NOT NULL DEFAULT 0,
  jkk_jkm REAL NOT NULL DEFAULT 0,
  total_pajak REAL NOT NULL DEFAULT 0,
  status_pajak TEXT NOT NULL DEFAULT 'SUDAH SETOR',
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_exp_jurnal_filter ON exp_jurnal_transaksi(tahun, bulan, jenis_dana);

CREATE TABLE IF NOT EXISTS exp_kas_fisik (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tahun INTEGER NOT NULL,
  bulan INTEGER NOT NULL,
  jenis_dana TEXT NOT NULL,
  uraian TEXT NOT NULL,
  nominal REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ----------------------------------------------------------------------------
-- 4. MODUL B: SPJ BENDAHARA PENERIMAAN / KASIR (prefiks: rev_)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS rev_rekening_pagu (
  kode_objek TEXT PRIMARY KEY,
  kode_rekening TEXT NOT NULL,
  kelompok_utama TEXT NOT NULL DEFAULT 'Retribusi Daerah',
  sub_kelompok TEXT NOT NULL DEFAULT 'Retribusi Jasa Umum',
  uraian TEXT NOT NULL,
  unit_layanan TEXT NOT NULL DEFAULT 'PKM_INDUK',
  pagu_target REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS rev_tarif_retribusi (
  kode_tindakan TEXT PRIMARY KEY,
  kategori TEXT NOT NULL DEFAULT 'RAWAT JALAN',
  kode_singkat TEXT NOT NULL,
  nama_pelayanan TEXT NOT NULL,
  satuan TEXT NOT NULL DEFAULT 'Per Tindakan',
  jasa_sarana REAL NOT NULL DEFAULT 0,
  jasa_pelayanan REAL NOT NULL DEFAULT 0,
  bakhp REAL NOT NULL DEFAULT 0,
  obat REAL NOT NULL DEFAULT 0,
  total_tarif REAL NOT NULL DEFAULT 0,
  ref_perda TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS rev_metode_bayar (
  kode_metode TEXT PRIMARY KEY,
  nama_metode TEXT NOT NULL,
  kanal TEXT NOT NULL DEFAULT '',
  no_rek_id TEXT NOT NULL DEFAULT '-',
  atas_nama TEXT NOT NULL DEFAULT '',
  jalur_saldo TEXT NOT NULL DEFAULT 'KAS_TUNAI',
  status_aktif TEXT NOT NULL DEFAULT 'AKTIF',
  keterangan TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS rev_kasir_harian (
  id_transaksi TEXT PRIMARY KEY,
  tanggal TEXT NOT NULL,                -- YYYY-MM-DD
  bulan_tahun TEXT NOT NULL,            -- YYYY-MM
  no_kuitansi TEXT NOT NULL DEFAULT '',
  nama_pasien TEXT NOT NULL DEFAULT '',
  alamat TEXT NOT NULL DEFAULT '',
  unit_layanan TEXT NOT NULL DEFAULT 'PKM',
  kode_poli TEXT NOT NULL DEFAULT '',
  tindakan_tambahan TEXT NOT NULL DEFAULT '-',
  total_bayar REAL NOT NULL DEFAULT 0,
  keterangan TEXT NOT NULL DEFAULT '',
  metode_bayar TEXT NOT NULL DEFAULT 'TUNAI',
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_rev_kasir_bulan ON rev_kasir_harian(bulan_tahun, tanggal);

CREATE TABLE IF NOT EXISTS rev_bku_sts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tanggal TEXT NOT NULL,                -- YYYY-MM-DD
  jenis_transaksi TEXT NOT NULL,        -- PENERIMAAN / PENGELUARAN
  sumber_input TEXT NOT NULL,           -- AUTO_KASIR / MANUAL_NON_RETRIBUSI / SETOR_STS
  kode_objek TEXT NOT NULL DEFAULT '',
  kode_rekening TEXT NOT NULL DEFAULT '',
  no_sts_bukti TEXT NOT NULL DEFAULT '-',
  uraian TEXT NOT NULL DEFAULT '',
  penerimaan REAL NOT NULL DEFAULT 0,
  pengeluaran REAL NOT NULL DEFAULT 0,
  saldo_berjalan REAL NOT NULL DEFAULT 0,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_rev_bku_tanggal ON rev_bku_sts(tanggal);

-- ----------------------------------------------------------------------------
-- 5. MODUL C: SPJ BELANJA BARANG JASA (prefiks: bj_)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS bj_rekening (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kode_pilihan TEXT NOT NULL,
  sumber_dana TEXT NOT NULL,            -- BOK / BLUD
  kategori TEXT NOT NULL DEFAULT 'Barang & Jasa',
  kode_sub_keg TEXT NOT NULL DEFAULT '-',
  nama_sub_keg TEXT NOT NULL DEFAULT '-',
  kode_rek TEXT NOT NULL,
  uraian_rek TEXT NOT NULL,
  is_khusus INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS bj_penyedia (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nama_toko TEXT NOT NULL,
  pimpinan TEXT NOT NULL DEFAULT '-',
  jabatan TEXT NOT NULL DEFAULT 'PEMILIK',
  alamat TEXT NOT NULL DEFAULT '-',
  npwp TEXT NOT NULL DEFAULT '-',
  no_rek TEXT NOT NULL DEFAULT '-',
  nama_rek TEXT NOT NULL DEFAULT '-'
);

CREATE TABLE IF NOT EXISTS bj_transaksi_spj (
  id_spj INTEGER PRIMARY KEY AUTOINCREMENT,
  sumber_dana TEXT NOT NULL DEFAULT 'BLUD',
  jenis_spj TEXT NOT NULL DEFAULT 'Belanja Barang Jasa',
  tipe_belanja TEXT NOT NULL DEFAULT 'PENYEDIA',
  pihak_penerima TEXT NOT NULL DEFAULT '',
  kode_sub_keg_manual TEXT NOT NULL DEFAULT '',
  staf_dibayar TEXT NOT NULL DEFAULT '',
  metode_pengadaan TEXT NOT NULL DEFAULT 'Pembelian Langsung',
  pilihan_rek TEXT NOT NULL DEFAULT '',
  kode_rek_auto TEXT NOT NULL DEFAULT '',
  tgl_sp_undangan TEXT,
  tgl_mulai TEXT,
  tgl_selesai_ba TEXT,
  tgl_kwitansi TEXT,
  bulan TEXT NOT NULL DEFAULT '',
  tahun TEXT NOT NULL DEFAULT '',
  uraian_pekerjaan TEXT NOT NULL DEFAULT '',
  id_paket_rup TEXT NOT NULL DEFAULT '-',
  waktu_pelaksanaan TEXT NOT NULL DEFAULT '-',
  lokasi_tujuan TEXT NOT NULL DEFAULT '-',
  sasaran_undangan TEXT NOT NULL DEFAULT '-',
  penyedia_toko TEXT NOT NULL DEFAULT '-',
  skema_pajak TEXT NOT NULL DEFAULT 'Non-Pajak / Swakelola',
  total_bruto REAL NOT NULL DEFAULT 0,
  dpp REAL NOT NULL DEFAULT 0,
  ppn REAL NOT NULL DEFAULT 0,
  phr REAL NOT NULL DEFAULT 0,
  pph22 REAL NOT NULL DEFAULT 0,
  netto REAL NOT NULL DEFAULT 0,
  no_sp_undangan TEXT NOT NULL DEFAULT '-',
  no_ba_pembayaran TEXT NOT NULL DEFAULT '-',
  no_ba_pemeriksaan TEXT NOT NULL DEFAULT '-',
  no_ba_serah_terima TEXT NOT NULL DEFAULT '-',
  no_faktur_pajak TEXT NOT NULL DEFAULT '-',
  lokmin_tujuan TEXT NOT NULL DEFAULT '',
  lokmin_hasil TEXT NOT NULL DEFAULT '',
  lokmin_rtl TEXT NOT NULL DEFAULT '',
  lap_spt TEXT NOT NULL DEFAULT '',
  lap_petugas TEXT NOT NULL DEFAULT '',
  lap_sasaran_hasil TEXT NOT NULL DEFAULT '',
  lap_kesimpulan TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS bj_detail_item (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  id_spj INTEGER NOT NULL,
  nama_barang TEXT NOT NULL,
  merk TEXT NOT NULL DEFAULT '-',
  volume REAL NOT NULL DEFAULT 0,
  satuan TEXT NOT NULL DEFAULT 'Paket',
  harga_satuan REAL NOT NULL DEFAULT 0,
  jumlah_harga REAL NOT NULL DEFAULT 0,
  keterangan TEXT NOT NULL DEFAULT '',
  FOREIGN KEY (id_spj) REFERENCES bj_transaksi_spj(id_spj) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS bj_peserta_kegiatan (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  id_spj INTEGER NOT NULL,
  kategori TEXT NOT NULL DEFAULT 'STAF',
  nama TEXT NOT NULL,
  nip_nik TEXT NOT NULL DEFAULT '-',
  pangkat_unsur TEXT NOT NULL DEFAULT '-',
  jabatan_alamat TEXT NOT NULL DEFAULT '-',
  FOREIGN KEY (id_spj) REFERENCES bj_transaksi_spj(id_spj) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS bj_pagu_monitoring (
  key_belanja TEXT PRIMARY KEY,
  pagu_rp REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ----------------------------------------------------------------------------
-- 6. MODUL D: SPP, SPM & SKPB BLUD (prefiks: spp_)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS spp_rekening_pagu (
  id TEXT PRIMARY KEY,
  kategori TEXT NOT NULL,
  kode_rek TEXT NOT NULL,
  jenis TEXT NOT NULL,
  pagu REAL NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS spp_spd (
  id TEXT PRIMARY KEY,
  nomor_spd TEXT NOT NULL,
  tgl_spd TEXT NOT NULL,
  dana_masuk REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS spp_header (
  id_spp TEXT PRIMARY KEY,
  nomor_spp TEXT NOT NULL,
  kategori TEXT NOT NULL,
  kode_rek TEXT NOT NULL,
  tgl_spp TEXT NOT NULL,
  bulan TEXT NOT NULL,
  nomor_spd TEXT NOT NULL DEFAULT '',
  tgl_spd TEXT NOT NULL DEFAULT '',
  nomor_skpb TEXT NOT NULL DEFAULT '',
  total_belanja REAL NOT NULL DEFAULT 0,
  jenis_pengajuan TEXT NOT NULL DEFAULT 'LS',
  total_pajak REAL NOT NULL DEFAULT 0,
  waktu_pelaksanaan TEXT NOT NULL DEFAULT '',
  deskripsi TEXT NOT NULL DEFAULT '',
  mode_pencatatan TEXT NOT NULL DEFAULT 'REALISASI_BELANJA',
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS spp_detail_item (
  id_item TEXT PRIMARY KEY,
  id_spp TEXT NOT NULL,
  no_item INTEGER NOT NULL DEFAULT 1,
  uraian TEXT NOT NULL,
  nominal REAL NOT NULL DEFAULT 0,
  ppn REAL NOT NULL DEFAULT 0,
  pph21 REAL NOT NULL DEFAULT 0,
  pph22 REAL NOT NULL DEFAULT 0,
  pph42 REAL NOT NULL DEFAULT 0,
  bpjs1 REAL NOT NULL DEFAULT 0,
  FOREIGN KEY (id_spp) REFERENCES spp_header(id_spp) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS spp_pinjam_kas_up (
  id_pinjam TEXT PRIMARY KEY,
  tgl_pinjam TEXT NOT NULL,
  bulan TEXT NOT NULL,
  keperluan TEXT NOT NULL,
  nominal REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'PINJAM' CHECK (status IN ('PINJAM', 'KEMBALI')),
  tgl_kembali TEXT NOT NULL DEFAULT '',
  keterangan TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
