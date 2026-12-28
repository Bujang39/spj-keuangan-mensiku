/**
 * ============================================================================
 * SKRIP IMPOR 4 FILE MASTER EXCEL (.xlsx) -> CLOUDFLARE D1 SQL
 * Output: ../backend/migrations/0003_import_data.sql
 *
 * Cara pakai:
 *   cd scripts
 *   npm install
 *   npm run import
 * ============================================================================
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import XLSX from 'xlsx';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BASE_XLSX_DIR = path.resolve(__dirname, '..', '..', '1. PUSKESMAS MENSIKU');
const OUT_SQL = path.resolve(__dirname, '..', 'backend', 'migrations', '0003_import_data.sql');

const FILES = {
  A: path.join(BASE_XLSX_DIR, 'A. SPJ BENDAHARA PENGELUARAN', 'MASTER_SPJ_FUNGSIONAL_BKU_REGISTER_BAP_MENSIKU_2026.xlsx'),
  B: path.join(BASE_XLSX_DIR, 'B. SPJ BENDAHARA PENERIMAAN', 'MASTER DB - Kasir & SPJ Penerimaan UPTD Puskesmas Mensiku 2026.xlsx'),
  C: path.join(BASE_XLSX_DIR, 'C. SPJ BELANJA BARANG JASA', 'MASTER_SPJ_BELANJA BARANG_JASA.xlsx'),
  D: path.join(BASE_XLSX_DIR, 'D. SPP SPM SKPB', 'DATA_MASTER_SPP_SPMU_BLUD_PKM.xlsx'),
};

const BULAN_INDO = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

function cleanStr(v, fallback = '') {
  if (v === null || v === undefined) return fallback;
  const s = String(v).trim();
  if (!s || s.startsWith('#')) return fallback;
  return s;
}

function toNum(v, fallback = 0) {
  if (v === null || v === undefined || v === '') return fallback;
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const cleaned = String(v).replace(/[^\d.,-]/g, '').replace(/\./g, '').replace(',', '.');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

function toSql(v) {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '0';
  return `'${String(v).replace(/'/g, "''")}'`;
}

function excelDateToIso(v) {
  if (!v && v !== 0) return '';
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    return v.toISOString().slice(0, 10);
  }
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    const parsed = XLSX.SSF.parse_date_code(v);
    if (parsed && parsed.y) {
      return `${String(parsed.y).padStart(4, '0')}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }
  const s = String(v).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return '';
}

function readSheetRows(wb, name) {
  const ws = wb.Sheets[name];
  if (!ws) return [];
  return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
}

function openWorkbook(filePath) {
  if (!fs.existsSync(filePath)) {
    console.warn(`⚠️  File tidak ditemukan: ${filePath}`);
    return null;
  }
  return XLSX.readFile(filePath, { cellDates: true });
}

const sql = [];
const stats = {};
const addStat = (k, n) => { stats[k] = (stats[k] || 0) + n; };

sql.push('-- ============================================================================');
sql.push('-- MIGRATION 0003: IMPOR DATA DARI 4 FILE MASTER EXCEL (.xlsx)');
sql.push(`-- Generated: ${new Date().toISOString()}`);
sql.push('-- ============================================================================');
sql.push('');
sql.push('PRAGMA foreign_keys = OFF;');
sql.push('');

// ----------------------------------------------------------------------------
// MODUL A: SPJ BENDAHARA PENGELUARAN
// ----------------------------------------------------------------------------
const wbA = openWorkbook(FILES.A);
if (wbA) {
  sql.push('-- --- MODUL A: SPJ BENDAHARA PENGELUARAN ---');
  const rekRows = readSheetRows(wbA, 'MASTER_REKENING');
  for (let i = 3; i < rekRows.length; i++) {
    const r = rekRows[i];
    const id = cleanStr(r[0]);
    const uraian = cleanStr(r[7]);
    if (!id || !uraian) continue;
    sql.push(
      `INSERT OR REPLACE INTO exp_rekening (id, jenis_dana, kelompok_filter, kategori_utama, sub_kelompok, kode_sub_keg, kode_rek, uraian, jenis_spj, pagu) VALUES (${[
        toSql(id), toSql(cleanStr(r[1], 'BLUD')), toSql(cleanStr(r[2])), toSql(cleanStr(r[3])),
        toSql(cleanStr(r[4])), toSql(cleanStr(r[5])), toSql(cleanStr(r[6])), toSql(uraian),
        toSql(cleanStr(r[8], 'LS_BARJAS')), toNum(r[9]),
      ].join(', ')});`
    );
    addStat('exp_rekening', 1);
  }

  const jurRows = readSheetRows(wbA, 'JURNAL_TRANSAKSI');
  for (let i = 3; i < jurRows.length; i++) {
    const r = jurRows[i];
    const tgl = excelDateToIso(r[1]);
    if (!tgl) continue;
    const tahun = Number(tgl.slice(0, 4)) || 2026;
    const bulan = Number(r[2]) || Number(tgl.slice(5, 7)) || 1;
    const ppn = toNum(r[11]), pph21 = toNum(r[12]), pph22 = toNum(r[13]), pph23 = toNum(r[14]);
    const pph42 = toNum(r[15]), phr = toNum(r[16]), iwp2 = toNum(r[17]), iwp8 = toNum(r[18]);
    const bpjs1 = toNum(r[19]), jkkJkm = toNum(r[20]);
    const totPjk = toNum(r[21]) || (ppn + pph21 + pph22 + pph23 + pph42 + phr + iwp2 + iwp8 + bpjs1 + jkkJkm);
    const idAkun = cleanStr(r[5]) || null;

    sql.push(
      `INSERT INTO exp_jurnal_transaksi (tanggal, bulan, tahun, jenis_dana, tipe, id_akun, kelompok, kode_rek_full, bukti, uraian, bruto, ppn, pph21, pph22, pph23, pph42, phr, iwp2, iwp8, bpjs1, jkk_jkm, total_pajak, status_pajak, created_by) VALUES (${[
        toSql(tgl), bulan, tahun, toSql(cleanStr(r[3], 'BLUD')), toSql(cleanStr(r[4], 'PENGELUARAN')),
        toSql(idAkun), toSql(cleanStr(r[6])), toSql(cleanStr(r[7])), toSql(cleanStr(r[8])),
        toSql(cleanStr(r[9])), toNum(r[10]), ppn, pph21, pph22, pph23, pph42, phr, iwp2, iwp8,
        bpjs1, jkkJkm, totPjk, toSql(cleanStr(r[22], 'SUDAH SETOR')), toSql('import_xlsx'),
      ].join(', ')});`
    );
    addStat('exp_jurnal_transaksi', 1);
  }
  sql.push('');
}

// ----------------------------------------------------------------------------
// MODUL B: SPJ BENDAHARA PENERIMAAN / KASIR
// ----------------------------------------------------------------------------
const wbB = openWorkbook(FILES.B);
if (wbB) {
  sql.push('-- --- MODUL B: SPJ BENDAHARA PENERIMAAN ---');
  const rekRows = readSheetRows(wbB, 'MASTER_REKENING_PAGU');
  for (let i = 1; i < rekRows.length; i++) {
    const r = rekRows[i];
    const kodeObj = cleanStr(r[0]);
    const kodeRek = cleanStr(r[1]);
    if (!kodeObj || kodeObj.toUpperCase() === 'TOTAL' || !kodeRek) continue;
    sql.push(
      `INSERT OR REPLACE INTO rev_rekening_pagu (kode_objek, kode_rekening, kelompok_utama, sub_kelompok, uraian, unit_layanan, pagu_target) VALUES (${[
        toSql(kodeObj), toSql(kodeRek), toSql(cleanStr(r[2], 'Retribusi Daerah')),
        toSql(cleanStr(r[3], 'Retribusi Jasa Umum')), toSql(cleanStr(r[4])),
        toSql(cleanStr(r[5], 'PKM_INDUK')), toNum(r[6]),
      ].join(', ')});`
    );
    addStat('rev_rekening_pagu', 1);
  }

  const tarifRows = readSheetRows(wbB, 'MASTER_TARIF_RETRIBUSI');
  const headers = (tarifRows[0] || []).map((h) => cleanStr(h).toUpperCase());
  const hasSatuan = headers.includes('SATUAN');
  for (let i = 1; i < tarifRows.length; i++) {
    const r = tarifRows[i];
    const kode = cleanStr(r[0]);
    if (!kode || kode.toUpperCase() === 'TOTAL') continue;
    const nama = cleanStr(r[3]);
    if (!nama) continue;
    const satuan = hasSatuan ? cleanStr(r[4], 'Per Tindakan') : 'Per Tindakan';
    const sarana = toNum(hasSatuan ? r[5] : r[4]);
    const pelayanan = toNum(hasSatuan ? r[6] : r[5]);
    const bakhp = toNum(hasSatuan ? r[7] : r[6]);
    const obat = toNum(hasSatuan ? r[8] : r[7]);
    const total = toNum(hasSatuan ? r[9] : r[8]) || (sarana + pelayanan + bakhp + obat);
    const refPerda = hasSatuan ? cleanStr(r[10]) : '';
    sql.push(
      `INSERT OR REPLACE INTO rev_tarif_retribusi (kode_tindakan, kategori, kode_singkat, nama_pelayanan, satuan, jasa_sarana, jasa_pelayanan, bakhp, obat, total_tarif, ref_perda) VALUES (${[
        toSql(kode), toSql(cleanStr(r[1], 'RAWAT JALAN')), toSql(cleanStr(r[2])), toSql(nama),
        toSql(satuan), sarana, pelayanan, bakhp, obat, total, toSql(refPerda),
      ].join(', ')});`
    );
    addStat('rev_tarif_retribusi', 1);
  }

  const metRows = readSheetRows(wbB, 'MASTER_METODE_BAYAR');
  for (let i = 1; i < metRows.length; i++) {
    const r = metRows[i];
    const kode = cleanStr(r[0]);
    const nama = cleanStr(r[1]);
    if (!kode || kode.toUpperCase() === 'TOTAL' || !nama) continue;
    sql.push(
      `INSERT OR REPLACE INTO rev_metode_bayar (kode_metode, nama_metode, kanal, no_rek_id, atas_nama, jalur_saldo, status_aktif, keterangan) VALUES (${[
        toSql(kode), toSql(nama), toSql(cleanStr(r[2])), toSql(cleanStr(r[3], '-')),
        toSql(cleanStr(r[4])), toSql(cleanStr(r[5], 'KAS_TUNAI')), toSql(cleanStr(r[6], 'AKTIF')), toSql(cleanStr(r[7])),
      ].join(', ')});`
    );
    addStat('rev_metode_bayar', 1);
  }

  const kasirRows = readSheetRows(wbB, 'TRX_KASIR_HARIAN');
  for (let i = 1; i < kasirRows.length; i++) {
    const r = kasirRows[i];
    const idTrx = cleanStr(r[0]);
    const tgl = excelDateToIso(r[1]);
    if (!idTrx || idTrx.toUpperCase() === 'TOTAL' || !tgl) continue;
    sql.push(
      `INSERT OR IGNORE INTO rev_kasir_harian (id_transaksi, tanggal, bulan_tahun, no_kuitansi, nama_pasien, alamat, unit_layanan, kode_poli, tindakan_tambahan, total_bayar, keterangan, metode_bayar, created_by) VALUES (${[
        toSql(idTrx), toSql(tgl), toSql(tgl.slice(0, 7)), toSql(cleanStr(r[3])), toSql(cleanStr(r[4])),
        toSql(cleanStr(r[5])), toSql(cleanStr(r[6], 'PKM')), toSql(cleanStr(r[7])), toSql(cleanStr(r[8], '-')),
        toNum(r[9]), toSql(cleanStr(r[10])), toSql(cleanStr(r[11], 'TUNAI')), toSql('import_xlsx'),
      ].join(', ')});`
    );
    addStat('rev_kasir_harian', 1);
  }

  const bkuRows = readSheetRows(wbB, 'TRX_BKU_STS');
  for (let i = 1; i < bkuRows.length; i++) {
    const r = bkuRows[i];
    const tgl = excelDateToIso(r[1]);
    if (!tgl) continue;
    sql.push(
      `INSERT INTO rev_bku_sts (tanggal, jenis_transaksi, sumber_input, kode_objek, kode_rekening, no_sts_bukti, uraian, penerimaan, pengeluaran, saldo_berjalan, created_by) VALUES (${[
        toSql(tgl), toSql(cleanStr(r[2], 'PENERIMAAN')), toSql(cleanStr(r[3], 'AUTO_KASIR')),
        toSql(cleanStr(r[4])), toSql(cleanStr(r[5])), toSql(cleanStr(r[6], '-')),
        toSql(cleanStr(r[7])), toNum(r[8]), toNum(r[9]), toNum(r[10]), toSql('import_xlsx'),
      ].join(', ')});`
    );
    addStat('rev_bku_sts', 1);
  }
  sql.push('');
}

// ----------------------------------------------------------------------------
// MODUL C: SPJ BELANJA BARANG & JASA + MASTER PEGAWAI BERSAMA
// ----------------------------------------------------------------------------
const wbC = openWorkbook(FILES.C);
if (wbC) {
  sql.push('-- --- MODUL C: SPJ BELANJA BARANG & JASA + MASTER PEGAWAI ---');
  const pegRows = readSheetRows(wbC, 'MASTER_PEGAWAI');
  for (let i = 4; i < pegRows.length; i++) {
    const r = pegRows[i];
    const nama = cleanStr(r[1]);
    if (!nama || nama.toUpperCase() === 'NAMA_PEGAWAI') continue;
    sql.push(
      `INSERT INTO master_pegawai (nama, nip, pangkat, jabatan, status, is_active) VALUES (${[
        toSql(nama), toSql(cleanStr(r[2], '-')), toSql(cleanStr(r[3], '-')),
        toSql(cleanStr(r[4], '-')), toSql(cleanStr(r[5], 'ASN')), 1,
      ].join(', ')});`
    );
    addStat('master_pegawai', 1);
  }

  const setRows = readSheetRows(wbC, 'MASTER_SETTING');
  for (let i = 0; i < setRows.length; i++) {
    const r = setRows[i];
    const c0 = cleanStr(r[0]), c1 = cleanStr(r[1]), c2 = cleanStr(r[2]), c3 = cleanStr(r[3]), c4 = cleanStr(r[4]), c5 = cleanStr(r[5]), c6 = cleanStr(r[6]);
    if (c0 && c0 !== 'KODE_PILIHAN_REK' && !/^[ABC]\./.test(c0) && (c1 === 'BOK' || c1 === 'BLUD') && c5) {
      sql.push(
        `INSERT INTO bj_rekening (kode_pilihan, sumber_dana, kategori, kode_sub_keg, nama_sub_keg, kode_rek, uraian_rek, is_khusus) VALUES (${[
          toSql(c0), toSql(c1), toSql(c2 || 'Barang & Jasa'), toSql(c3 || '-'), toSql(c4 || '-'), toSql(c5), toSql(c6 || c0), 0,
        ].join(', ')});`
      );
      addStat('bj_rekening', 1);
      continue;
    }
    const upper0 = c0.toUpperCase(), upper1 = c1.toUpperCase();
    const skip = !c0 || upper0 === 'NAMA_PENYEDIA_TOKO' || upper0 === 'KODE_PILIHAN_REK' || upper0 === 'KODE_KEGIATAN' ||
      upper1 === 'SUMBER_DANA' || upper1 === 'NAMA_PIMPINAN_PEMILIK' || /^[ABC]\./.test(c0) ||
      c0.startsWith('BOK -') || c0.startsWith('BLUD -') || /^\d+(\.\d+)+$/.test(c0);
    if (!skip && (c1 || c3 || c4)) {
      sql.push(
        `INSERT INTO bj_penyedia (nama_toko, pimpinan, jabatan, alamat, npwp, no_rek, nama_rek) VALUES (${[
          toSql(c0), toSql(c1 || '-'), toSql(c2 || 'PEMILIK'), toSql(c3 || '-'), toSql(c4 || '-'), toSql(c5 || '-'), toSql(c6 || '-'),
        ].join(', ')});`
      );
      addStat('bj_penyedia', 1);
    }
  }

  const trxRows = readSheetRows(wbC, 'TRANSAKSI_SPJ');
  for (let i = 4; i < trxRows.length; i++) {
    const r = trxRows[i];
    const tglKw = excelDateToIso(r[9]);
    const uraian = cleanStr(r[12]);
    if (!tglKw && !uraian) continue;
    const idSpj = Math.floor(toNum(r[0], i - 3)) || (i - 3);
    const bln = cleanStr(r[10]) || (tglKw ? BULAN_INDO[Number(tglKw.slice(5, 7)) - 1] : '');
    const thn = cleanStr(r[11]) || (tglKw ? tglKw.slice(0, 4) : '2026');
    sql.push(
      `INSERT OR IGNORE INTO bj_transaksi_spj (id_spj, sumber_dana, jenis_spj, tipe_belanja, pihak_penerima, kode_sub_keg_manual, staf_dibayar, metode_pengadaan, pilihan_rek, kode_rek_auto, tgl_sp_undangan, tgl_mulai, tgl_selesai_ba, tgl_kwitansi, bulan, tahun, uraian_pekerjaan, id_paket_rup, waktu_pelaksanaan, lokasi_tujuan, sasaran_undangan, penyedia_toko, skema_pajak, total_bruto, dpp, ppn, phr, pph22, netto, no_sp_undangan, no_ba_pembayaran, no_ba_pemeriksaan, no_ba_serah_terima, no_faktur_pajak, created_by) VALUES (${[
        idSpj, toSql(cleanStr(r[1], 'BLUD')), toSql(cleanStr(r[2], 'Belanja Barang Jasa')),
        toSql(cleanStr(r[37], 'PENYEDIA')), toSql(cleanStr(r[38])), toSql(cleanStr(r[39])), toSql(cleanStr(r[40])),
        toSql(cleanStr(r[3], 'Pembelian Langsung')), toSql(cleanStr(r[4])), toSql(cleanStr(r[5])),
        toSql(excelDateToIso(r[6])), toSql(excelDateToIso(r[7])), toSql(excelDateToIso(r[8])), toSql(tglKw),
        toSql(bln), toSql(thn), toSql(uraian), toSql(cleanStr(r[13], '-')), toSql(cleanStr(r[14], '-')),
        toSql(cleanStr(r[15], '-')), toSql(cleanStr(r[16], '-')), toSql(cleanStr(r[17], '-')),
        toSql(cleanStr(r[18], 'Non-Pajak / Swakelola')), toNum(r[19]), toNum(r[20]), toNum(r[21]),
        toNum(r[22]), toNum(r[23]), toNum(r[24]) || toNum(r[19]),
        toSql(cleanStr(r[25], '-')), toSql(cleanStr(r[26], '-')), toSql(cleanStr(r[27], '-')),
        toSql(cleanStr(r[28], '-')), toSql(cleanStr(r[29], '-')), toSql('import_xlsx'),
      ].join(', ')});`
    );
    addStat('bj_transaksi_spj', 1);
  }

  const detRows = readSheetRows(wbC, 'DETAIL_ITEM');
  for (let i = 4; i < detRows.length; i++) {
    const r = detRows[i];
    const idSpj = Math.floor(toNum(r[1]));
    const nama = cleanStr(r[2]);
    if (!idSpj || !nama) continue;
    const vol = toNum(r[4]), hrg = toNum(r[6]), jml = toNum(r[7]) || vol * hrg;
    sql.push(
      `INSERT INTO bj_detail_item (id_spj, nama_barang, merk, volume, satuan, harga_satuan, jumlah_harga, keterangan) VALUES (${[
        idSpj, toSql(nama), toSql(cleanStr(r[3], '-')), vol, toSql(cleanStr(r[5], 'Paket')), hrg, jml, toSql(cleanStr(r[8])),
      ].join(', ')});`
    );
    addStat('bj_detail_item', 1);
  }

  const paguRows = readSheetRows(wbC, 'PAGU_MONITORING');
  for (let i = 1; i < paguRows.length; i++) {
    const r = paguRows[i];
    const key = cleanStr(r[0]);
    if (!key) continue;
    sql.push(`INSERT OR REPLACE INTO bj_pagu_monitoring (key_belanja, pagu_rp) VALUES (${toSql(key)}, ${toNum(r[1])});`);
    addStat('bj_pagu_monitoring', 1);
  }
  sql.push('');
}

// ----------------------------------------------------------------------------
// MODUL D: SPP, SPM & SKPB BLUD
// ----------------------------------------------------------------------------
const wbD = openWorkbook(FILES.D);
if (wbD) {
  sql.push('-- --- MODUL D: SPP, SPM & SKPB BLUD ---');
  const paguRows = readSheetRows(wbD, 'MASTER_REKENING_PAGU');
  for (let i = 4; i < paguRows.length && i <= 7; i++) {
    const r = paguRows[i];
    const id = cleanStr(r[0]);
    if (!id) continue;
    sql.push(
      `INSERT OR REPLACE INTO spp_rekening_pagu (id, kategori, kode_rek, jenis, pagu, sort_order) VALUES (${[
        toSql(id), toSql(cleanStr(r[1])), toSql(cleanStr(r[2])), toSql(cleanStr(r[3], 'LS')), toNum(r[4]), i - 3,
      ].join(', ')});`
    );
    addStat('spp_rekening_pagu', 1);
  }

  const spdRows = readSheetRows(wbD, 'MASTER_SPD');
  for (let i = 4; i < spdRows.length; i++) {
    const r = spdRows[i];
    const noSpd = cleanStr(r[1]);
    if (!noSpd) continue;
    const id = cleanStr(r[0]) || `SPD-${i - 3}`;
    sql.push(
      `INSERT OR REPLACE INTO spp_spd (id, nomor_spd, tgl_spd, dana_masuk) VALUES (${[
        toSql(id), toSql(noSpd), toSql(excelDateToIso(r[2]) || '2027-01-01'), toNum(r[3]),
      ].join(', ')});`
    );
    addStat('spp_spd', 1);
  }

  const hdrRows = readSheetRows(wbD, 'TRX_SPP_HEADER');
  for (let i = 4; i < hdrRows.length; i++) {
    const r = hdrRows[i];
    const idSpp = cleanStr(r[0]);
    if (!idSpp) continue;
    const jenis = cleanStr(r[10], 'LS');
    const mode = cleanStr(r[15]) || (jenis === 'UP' ? 'CAIR_UP' : 'REALISASI_BELANJA');
    sql.push(
      `INSERT OR REPLACE INTO spp_header (id_spp, nomor_spp, kategori, kode_rek, tgl_spp, bulan, nomor_spd, tgl_spd, nomor_skpb, total_belanja, jenis_pengajuan, total_pajak, waktu_pelaksanaan, deskripsi, mode_pencatatan, created_by) VALUES (${[
        toSql(idSpp), toSql(cleanStr(r[1])), toSql(cleanStr(r[2])), toSql(cleanStr(r[3])),
        toSql(excelDateToIso(r[4]) || '2027-01-01'), toSql(cleanStr(r[5], 'Januari')),
        toSql(cleanStr(r[6])), toSql(excelDateToIso(r[7])), toSql(cleanStr(r[8])),
        toNum(r[9]), toSql(jenis), toNum(r[11]), toSql(cleanStr(r[12])), toSql(cleanStr(r[13])),
        toSql(mode), toSql('import_xlsx'),
      ].join(', ')});`
    );
    addStat('spp_header', 1);
  }

  const detRows = readSheetRows(wbD, 'TRX_BELANJA_RINCIAN');
  for (let i = 4; i < detRows.length; i++) {
    const r = detRows[i];
    const idItem = cleanStr(r[0]);
    const idSpp = cleanStr(r[1]);
    if (!idItem || !idSpp) continue;
    sql.push(
      `INSERT OR REPLACE INTO spp_detail_item (id_item, id_spp, no_item, uraian, nominal, ppn, pph21, pph22, pph42, bpjs1) VALUES (${[
        toSql(idItem), toSql(idSpp), Math.floor(toNum(r[6], 1)), toSql(cleanStr(r[7])),
        toNum(r[8]), toNum(r[9]), toNum(r[10]), toNum(r[11]), toNum(r[12]), toNum(r[13]),
      ].join(', ')});`
    );
    addStat('spp_detail_item', 1);
  }

  const pinjRows = readSheetRows(wbD, 'TRX_PINJAM_KAS_UP');
  for (let i = 1; i < pinjRows.length; i++) {
    const r = pinjRows[i];
    const idP = cleanStr(r[0]);
    if (!idP) continue;
    sql.push(
      `INSERT OR REPLACE INTO spp_pinjam_kas_up (id_pinjam, tgl_pinjam, bulan, keperluan, nominal, status, tgl_kembali, keterangan, created_by) VALUES (${[
        toSql(idP), toSql(excelDateToIso(r[1]) || '2027-01-01'), toSql(cleanStr(r[2], 'Januari')),
        toSql(cleanStr(r[3])), toNum(r[4]), toSql(cleanStr(r[5], 'PINJAM')),
        toSql(excelDateToIso(r[6])), toSql(cleanStr(r[7])), toSql('import_xlsx'),
      ].join(', ')});`
    );
    addStat('spp_pinjam_kas_up', 1);
  }
  sql.push('');
}

sql.push('PRAGMA foreign_keys = ON;');
fs.writeFileSync(OUT_SQL, sql.join('\n') + '\n', 'utf8');

console.log('✅ Berhasil membuat:', OUT_SQL);
console.log('📊 Ringkasan baris yang diekspor:');
for (const [table, count] of Object.entries(stats)) {
  console.log(`   - ${table}: ${count} baris`);
}
