-- ============================================================================
-- MIGRATION 0002: DATA AWAL MASTER BERSAMA (UPTD PUSKESMAS MENSIKU)
-- Catatan: Akun Super Admin TIDAK di-hardcode di sini demi keamanan.
-- Akun Super Admin dibuat saat pertama kali aplikasi dibuka (Setup Awal).
-- ============================================================================

INSERT OR IGNORE INTO master_instansi (key, value, label, sort_order) VALUES
  ('PEMDA', 'PEMERINTAH KABUPATEN SINTANG', 'Pemerintah Daerah', 1),
  ('SKPD', 'DINAS KESEHATAN', 'Dinas / SKPD', 2),
  ('NAMA_UNIT', 'UPTD PUSKESMAS MENSIKU', 'Nama Unit / Puskesmas', 3),
  ('ALAMAT', 'Jl. Lintas Sintang-Ketungau Desa Binjai Hulu', 'Alamat Lengkap', 4),
  ('KODE_POS', '78655', 'Kode Pos', 5),
  ('EMAIL', 'pkm.mensiku@gmail.com', 'Email Instansi', 6),
  ('KOTA_TTD', 'Binjai Hulu', 'Kota Tanda Tangan', 7),
  ('TUJUAN_SURAT', 'Kepala Dinas Kesehatan Kabupaten Sintang', 'Tujuan Surat Pengantar', 8),
  ('KOTA_TUJUAN', 'Sintang', 'Kota Tujuan Surat', 9),
  ('KODE_SURAT', '900', 'Kode Klasifikasi Surat', 10),
  ('KODE_INSTANSI', '1.02.01.2.10.0001', 'Kode Sub Kegiatan / Instansi', 11),
  ('NPWP_INSTANSI', '-', 'NPWP Instansi', 12),
  ('SK_BUPATI', '-', 'Nomor SK Bupati', 13),
  ('TGL_SK_BUPATI', '', 'Tanggal SK Bupati', 14),
  ('TAHUN_ANGGARAN', '2026', 'Tahun Anggaran Aktif', 15);

INSERT OR IGNORE INTO master_pejabat (role_key, jabatan, nama, pangkat, nip, nomor_sk, tgl_sk, sort_order) VALUES
  ('KPA', 'Kepala UPTD Puskesmas Mensiku', 'MARYONO, SKM', 'Penata Tk I / IIId', '-', '-', '', 1),
  ('KASUBAG_TU', 'Kepala Sub Bagian Tata Usaha UPTD Puskesmas Mensiku', 'SYAMSUL FAUZI, SKM', 'Penata Tk I / IIId', '-', '-', '', 2),
  ('PPTK', 'Pejabat Pelaksana Teknis Kegiatan', 'TRI PIRAWATI, SKM', 'Penata Tk I / IIId', '-', '-', '', 3),
  ('BENDAHARA_PENGELUARAN', 'Bendahara Pengeluaran Pembantu', 'YOHANES, S. Tr. Kes.', 'Penata Muda Tk I / IIIb', '-', '-', '', 4),
  ('BENDAHARA_PENERIMAAN', 'Bendahara Penerimaan Pembantu', '-', '-', '-', '-', '', 5),
  ('PENGURUS_BARANG', 'Pengurus Barang Pembantu', 'MARRIN SUSANTO, A. Md. Kep.', 'Pengatur - 7', '-', '-', '', 6);

INSERT OR IGNORE INTO rev_metode_bayar (kode_metode, nama_metode, kanal, no_rek_id, atas_nama, jalur_saldo, status_aktif, keterangan) VALUES
  ('TUNAI', 'Tunai / Cash', 'Kas Loket / Brankas', '-', 'Bendahara Penerimaan Pembantu', 'KAS_TUNAI', 'AKTIF', 'Pembayaran tunai di loket kasir');

INSERT OR IGNORE INTO exp_settings (key, value) VALUES
  ('BULAN_AKTIF', '1'),
  ('JENIS_DANA', 'BLUD'),
  ('KAT_NON_BLUD', 'SEMUA NON BLUD'),
  ('NO_SPJ_BLUD', '1'),
  ('NO_SPJ_NON', '1');
