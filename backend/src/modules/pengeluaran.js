/**
 * API Modul A: SPJ Bendahara Pengeluaran (E-SPJ & BKU Terpadu)
 * Semua data tersimpan di Cloudflare D1 (tabel exp_*), menggunakan
 * Master Bersama (master_instansi, master_pejabat, app_assets).
 */

import { jsonResponse, readJsonBody, HttpError, writeAuditLog, parsePositiveInt } from '../utils.js';
import { requireAppAccess } from '../auth.js';

const NAMA_BULAN = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];
const ROMAWI = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const HARI_INDO = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

function terbilang(n) {
  const num = Math.floor(Math.abs(Number(n) || 0));
  const satuan = ['', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas'];
  if (num < 12) return satuan[num];
  if (num < 20) return `${satuan[num - 10]} belas`;
  if (num < 100) return `${satuan[Math.floor(num / 10)]} puluh${num % 10 ? ' ' + satuan[num % 10] : ''}`;
  return String(num);
}

function getBulanMeta(tahun, bulan) {
  const b = Math.min(12, Math.max(1, Number(bulan) || 1));
  const y = Number(tahun) || new Date().getFullYear();
  const lastDayDate = new Date(Date.UTC(y, b, 0));
  const tglAngka = lastDayDate.getUTCDate();
  const namaBulan = NAMA_BULAN[b - 1];
  const prevMonthDate = new Date(Date.UTC(y, b - 1, 0));
  const prevDay = prevMonthDate.getUTCDate();
  const prevBulan = NAMA_BULAN[prevMonthDate.getUTCMonth()];
  const prevYear = prevMonthDate.getUTCFullYear();

  return {
    namaBulan,
    bulanKapital: namaBulan.toUpperCase(),
    bulanRomawi: ROMAWI[b - 1],
    hariTutup: HARI_INDO[lastDayDate.getUTCDay()],
    tglAngka: String(tglAngka),
    tglTerbilang: terbilang(tglAngka),
    tglLengkap: `${tglAngka} ${namaBulan} ${y}`,
    tglBulanLalu: `${prevDay} ${prevBulan} ${prevYear}`,
  };
}

function formatTanggalIndo(isoDate) {
  const m = String(isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(isoDate || '');
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function formatInstansiTitle(str) {
  const raw = String(str || '').trim();
  if (!raw) return '';
  const keepUpper = ['UPTD', 'BLUD', 'BOK', 'ASN', 'PPPK', 'SKPD', 'BPKAD', 'PKM', 'RSUD'];
  return raw
    .split(/\s+/)
    .map((word) => {
      const clean = word.toUpperCase();
      if (keepUpper.includes(clean)) return clean;
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

async function buildPengeluaranDashboard(db, overrideFilter = {}) {
  const [settingsRes, instRes, pejRes, assetsRes, accountsRes, trxRes] = await Promise.all([
    db.prepare('SELECT key, value FROM exp_settings').all(),
    db.prepare('SELECT key, value FROM master_instansi').all(),
    db.prepare("SELECT role_key, jabatan, nama, pangkat, nip FROM master_pejabat WHERE role_key IN ('KPA','BENDAHARA_PENGELUARAN')").all(),
    db.prepare("SELECT asset_key, data_url FROM app_assets WHERE asset_key IN ('LOGO_PEMKAB','LOGO_PUSKESMAS','CAP_KAPUS','TTD_KAPUS','TTD_BENDAHARA_PENGELUARAN')").all(),
    db.prepare('SELECT * FROM exp_rekening ORDER BY jenis_dana ASC, kode_rek ASC, id ASC').all(),
    db.prepare('SELECT * FROM exp_jurnal_transaksi ORDER BY tanggal ASC, id ASC').all(),
  ]);

  const settings = {};
  for (const r of settingsRes.results || []) settings[r.key] = r.value;

  const inst = {};
  for (const r of instRes.results || []) inst[r.key] = r.value;

  const pej = {};
  for (const r of pejRes.results || []) pej[r.role_key] = r;

  const assetsRaw = {};
  for (const r of assetsRes.results || []) assetsRaw[r.asset_key] = r.data_url;

  const tahun = Number(overrideFilter.tahun || inst.TAHUN_ANGGARAN || new Date().getFullYear());
  const bulan = Math.min(12, Math.max(1, Number(overrideFilter.bulan || settings.BULAN_AKTIF || 1)));
  const jenisDana = String(overrideFilter.jenisDana || settings.JENIS_DANA || 'BLUD').trim().toUpperCase();
  const katNonBlud = String(overrideFilter.katNonBlud || settings.KAT_NON_BLUD || 'SEMUA NON BLUD').trim();
  const bMeta = getBulanMeta(tahun, bulan);

  const allTrxRaw = (trxRes.results || []).filter((t) => Number(t.tahun) === tahun);

  // Hitung realisasi per akun
  const accountMap = new Map();
  const realLaluMap = new Map();
  const realIniMap = new Map();
  for (const t of allTrxRaw) {
    if (t.tipe !== 'PENGELUARAN' || !t.id_akun) continue;
    const b = Number(t.bulan);
    const val = Number(t.bruto) || 0;
    if (b < bulan) realLaluMap.set(t.id_akun, (realLaluMap.get(t.id_akun) || 0) + val);
    if (b === bulan) realIniMap.set(t.id_akun, (realIniMap.get(t.id_akun) || 0) + val);
  }

  const accounts = (accountsRes.results || []).map((a) => {
    const pagu = Number(a.pagu) || 0;
    const realLalu = realLaluMap.get(a.id) || 0;
    const realIni = realIniMap.get(a.id) || 0;
    const realSdIni = realLalu + realIni;
    const obj = {
      id: a.id,
      jenisDana: a.jenis_dana,
      kelompokFilter: a.kelompok_filter,
      kategoriUtama: a.kategori_utama,
      subKelompok: a.sub_kelompok,
      kodeSubKeg: a.kode_sub_keg,
      kodeRek: a.kode_rek,
      uraian: a.uraian,
      jenisSpj: a.jenis_spj || 'LS_BARJAS',
      pagu,
      realLalu,
      realIni,
      realSdIni,
      sisaPagu: pagu - realSdIni,
    };
    accountMap.set(obj.id, obj);
    return obj;
  });

  const allTransactions = [];
  const transactions = [];
  let totalTerima = 0;
  let totalKeluar = 0;
  let totalPajak = 0;

  for (const t of allTrxRaw) {
    const accRef = t.id_akun ? accountMap.get(t.id_akun) : null;
    const item = {
      id: t.id,
      tanggal: t.tanggal,
      tanggalIndo: formatTanggalIndo(t.tanggal),
      bulan: Number(t.bulan),
      tahun: Number(t.tahun),
      jenisDana: t.jenis_dana,
      tipe: t.tipe,
      idAkun: t.id_akun || '',
      kelompok: t.kelompok || '',
      kodeRek: t.kode_rek_full || '',
      jenisSpj: accRef ? accRef.jenisSpj : 'LS_BARJAS',
      bukti: t.bukti || '',
      uraian: t.uraian || '',
      bruto: Number(t.bruto) || 0,
      taxes: {
        ppn: Number(t.ppn) || 0,
        pph21: Number(t.pph21) || 0,
        pph22: Number(t.pph22) || 0,
        pph23: Number(t.pph23) || 0,
        pph42: Number(t.pph42) || 0,
        phr: Number(t.phr) || 0,
        iwp2: Number(t.iwp2) || 0,
        iwp8: Number(t.iwp8) || 0,
        bpjs1: Number(t.bpjs1) || 0,
        jkkJkm: Number(t.jkk_jkm) || 0,
      },
      totalPajak: Number(t.total_pajak) || 0,
      statusPajak: t.status_pajak || 'SUDAH SETOR',
    };
    allTransactions.push(item);

    const cocokDana = item.jenisDana === jenisDana;
    const cocokBulan = item.bulan === bulan;
    const cocokKat =
      jenisDana === 'BLUD' ||
      katNonBlud === 'SEMUA NON BLUD' ||
      item.tipe === 'PENERIMAAN' ||
      item.kelompok === katNonBlud;

    if (cocokDana && cocokBulan && cocokKat) {
      if (item.tipe === 'PENERIMAAN') totalTerima += item.bruto;
      if (item.tipe === 'PENGELUARAN') totalKeluar += item.bruto;
      totalPajak += item.totalPajak;
      transactions.push(item);
    }
  }

  return {
    filter: { bulan, tahun, jenisDana, katNonBlud },
    meta: {
      pemda: inst.PEMDA || '',
      dinas: inst.SKPD || '',
      puskesmas: inst.NAMA_UNIT || '',
      puskesmasTitle: formatInstansiTitle(inst.NAMA_UNIT || ''),
      alamat: inst.ALAMAT || '',
      kotaTtd: inst.KOTA_TTD || '',
      tujuanSurat: inst.TUJUAN_SURAT || '',
      kotaTujuan: inst.KOTA_TUJUAN || '',
      kodeSurat: inst.KODE_SURAT || '900',
      kodeInstansi: inst.KODE_INSTANSI || '',
      skBupati: inst.SK_BUPATI || '-',
      tglSkBupati: inst.TGL_SK_BUPATI || '',
      tahun,
      ...bMeta,
      noSpjBlud: settings.NO_SPJ_BLUD || String(bulan),
      noSpjNon: settings.NO_SPJ_NON || String(bulan),
      kpa: pej.KPA || { nama: '-', pangkat: '-', nip: '-' },
      bendahara: pej.BENDAHARA_PENGELUARAN || { nama: '-', pangkat: '-', nip: '-' },
      assets: {
        logoPemkab: assetsRaw.LOGO_PEMKAB || '',
        logoPuskesmas: assetsRaw.LOGO_PUSKESMAS || '',
        capKapus: assetsRaw.CAP_KAPUS || '',
        ttdKapus: assetsRaw.TTD_KAPUS || '',
        ttdBendahara: assetsRaw.TTD_BENDAHARA_PENGELUARAN || '',
      },
    },
    summary: {
      penerimaan: totalTerima,
      pengeluaran: totalKeluar,
      saldo: totalTerima - totalKeluar,
      pajak: totalPajak,
      jumlahBaris: transactions.length,
    },
    accounts,
    transactions,
    allTransactions,
  };
}

export async function handlePengeluaranRequest(request, env, path, method) {
  const url = new URL(request.url);

  // GET Dashboard & Print Data
  if (method === 'GET' && path === '/api/apps/PENGELUARAN/data') {
    const { role } = await requireAppAccess(request, env, 'PENGELUARAN', false);
    const data = await buildPengeluaranDashboard(env.DB, {
      bulan: url.searchParams.get('bulan') || undefined,
      tahun: url.searchParams.get('tahun') || undefined,
      jenisDana: url.searchParams.get('jenisDana') || undefined,
      katNonBlud: url.searchParams.get('katNonBlud') || undefined,
    });
    return jsonResponse({ ...data, role }, 200, request, env);
  }

  // POST Save Filter Settings (Admin only)
  if (method === 'POST' && path === '/api/apps/PENGELUARAN/settings') {
    const { session } = await requireAppAccess(request, env, 'PENGELUARAN', true);
    const body = await readJsonBody(request);
    const stmt = env.DB.prepare(
      `INSERT INTO exp_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    );
    const batch = [];
    if (body.bulan !== undefined) batch.push(stmt.bind('BULAN_AKTIF', String(Number(body.bulan) || 1)));
    if (body.jenisDana !== undefined) batch.push(stmt.bind('JENIS_DANA', String(body.jenisDana || 'BLUD')));
    if (body.katNonBlud !== undefined) batch.push(stmt.bind('KAT_NON_BLUD', String(body.katNonBlud || 'SEMUA NON BLUD')));
    if (body.noSpjBlud !== undefined) batch.push(stmt.bind('NO_SPJ_BLUD', String(body.noSpjBlud)));
    if (body.noSpjNon !== undefined) batch.push(stmt.bind('NO_SPJ_NON', String(body.noSpjNon)));
    if (batch.length > 0) await env.DB.batch(batch);

    await writeAuditLog(env.DB, {
      userId: session.id,
      username: session.username,
      appCode: 'PENGELUARAN',
      action: 'UPDATE_SETTINGS',
      detail: 'Memperbarui filter/nomor surat default',
    });
    return jsonResponse({ ok: true }, 200, request, env);
  }

  // POST Simpan Transaksi Baru (Admin only)
  if (method === 'POST' && path === '/api/apps/PENGELUARAN/transactions') {
    const { session } = await requireAppAccess(request, env, 'PENGELUARAN', true);
    const tx = await readJsonBody(request);

    const tanggal = String(tx.tanggal || '').trim();
    const m = tanggal.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) throw new HttpError(400, 'Format tanggal harus YYYY-MM-DD.');

    const tahun = Number(m[1]);
    const bulan = Number(m[2]);
    const jenisDana = String(tx.jenisDana || 'BLUD').trim().toUpperCase();
    const tipe = String(tx.tipe || 'PENGELUARAN').trim().toUpperCase();
    const uraian = String(tx.uraian || '').trim();
    const bruto = Number(tx.bruto) || 0;
    if (!uraian) throw new HttpError(400, 'Uraian transaksi wajib diisi.');
    if (bruto < 0) throw new HttpError(400, 'Nominal bruto tidak boleh negatif.');

    let idAkun = null;
    let kelompok = 'PENERIMAAN KAS';
    let kodeRekFull = '1.02.01.2.10.0001';

    if (tipe === 'PENGELUARAN') {
      idAkun = String(tx.idAkun || '').trim();
      if (!idAkun) throw new HttpError(400, 'Akun belanja wajib dipilih untuk pengeluaran.');
      const acc = await env.DB.prepare('SELECT kelompok_filter, kode_sub_keg, kode_rek FROM exp_rekening WHERE id = ?').bind(idAkun).first();
      if (!acc) throw new HttpError(400, 'Akun belanja tidak ditemukan.');
      kelompok = acc.kelompok_filter || '';
      kodeRekFull = acc.kode_sub_keg ? `${acc.kode_sub_keg}.${acc.kode_rek}` : acc.kode_rek;
    }

    const ppn = Number(tx.ppn) || 0;
    const pph21 = Number(tx.pph21) || 0;
    const pph22 = Number(tx.pph22) || 0;
    const pph23 = Number(tx.pph23) || 0;
    const pph42 = Number(tx.pph42) || 0;
    const phr = Number(tx.phr) || 0;
    const iwp2 = Number(tx.iwp2) || 0;
    const iwp8 = Number(tx.iwp8) || 0;
    const bpjs1 = Number(tx.bpjs1) || 0;
    const jkkJkm = Number(tx.jkkJkm) || 0;
    const totalPajak = ppn + pph21 + pph22 + pph23 + pph42 + phr + iwp2 + iwp8 + bpjs1 + jkkJkm;

    const res = await env.DB
      .prepare(
        `INSERT INTO exp_jurnal_transaksi (
          tanggal, bulan, tahun, jenis_dana, tipe, id_akun, kelompok, kode_rek_full,
          bukti, uraian, bruto, ppn, pph21, pph22, pph23, pph42, phr, iwp2, iwp8,
          bpjs1, jkk_jkm, total_pajak, status_pajak, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        tanggal, bulan, tahun, jenisDana, tipe, idAkun, kelompok, kodeRekFull,
        String(tx.bukti || '').trim(), uraian, bruto,
        ppn, pph21, pph22, pph23, pph42, phr, iwp2, iwp8, bpjs1, jkkJkm, totalPajak,
        String(tx.statusPajak || 'SUDAH SETOR').trim(), session.username
      )
      .run();

    await writeAuditLog(env.DB, {
      userId: session.id,
      username: session.username,
      appCode: 'PENGELUARAN',
      action: 'CREATE_TRX',
      detail: `Tambah ${tipe} ${jenisDana} Rp ${bruto.toLocaleString('id-ID')} (${uraian.slice(0, 60)})`,
    });

    const dashboard = await buildPengeluaranDashboard(env.DB, { bulan, tahun, jenisDana });
    return jsonResponse({ ok: true, id: res.meta.last_row_id, message: 'Transaksi berhasil disimpan ke Cloudflare D1.', dashboard }, 201, request, env);
  }

  // DELETE Hapus Transaksi (Admin only)
  const txDelMatch = path.match(/^\/api\/apps\/PENGELUARAN\/transactions\/(\d+)$/);
  if (method === 'DELETE' && txDelMatch) {
    const { session } = await requireAppAccess(request, env, 'PENGELUARAN', true);
    const id = parsePositiveInt(txDelMatch[1], 'ID Transaksi');
    const existing = await env.DB.prepare('SELECT uraian, bruto, bulan, tahun, jenis_dana FROM exp_jurnal_transaksi WHERE id = ?').bind(id).first();
    if (!existing) throw new HttpError(404, 'Transaksi tidak ditemukan.');

    await env.DB.prepare('DELETE FROM exp_jurnal_transaksi WHERE id = ?').bind(id).run();
    await writeAuditLog(env.DB, {
      userId: session.id,
      username: session.username,
      appCode: 'PENGELUARAN',
      action: 'DELETE_TRX',
      detail: `Hapus transaksi ID ${id} (${existing.uraian})`,
    });

    const dashboard = await buildPengeluaranDashboard(env.DB, {
      bulan: url.searchParams.get('bulan') || existing.bulan,
      tahun: url.searchParams.get('tahun') || existing.tahun,
      jenisDana: url.searchParams.get('jenisDana') || existing.jenis_dana,
      katNonBlud: url.searchParams.get('katNonBlud') || undefined,
    });
    return jsonResponse({ ok: true, message: 'Transaksi berhasil dihapus.', dashboard }, 200, request, env);
  }

  // POST Tambah Akun Belanja (Admin only)
  if (method === 'POST' && path === '/api/apps/PENGELUARAN/accounts') {
    const { session } = await requireAppAccess(request, env, 'PENGELUARAN', true);
    const acc = await readJsonBody(request);
    const jenisDana = String(acc.jenisDana || 'BLUD').trim().toUpperCase();
    const kelompokFilter = String(acc.kelompokFilter || '').trim();
    const kodeRek = String(acc.kodeRek || '').trim();
    const uraian = String(acc.uraian || '').trim();
    const pagu = Number(acc.pagu) || 0;

    if (!kodeRek || !uraian || !kelompokFilter) {
      throw new HttpError(400, 'Kelompok, kode rekening, dan uraian wajib diisi.');
    }

    const prefix = jenisDana === 'BLUD' ? 'BLUD' : 'NBLUD';
    const existingRes = await env.DB.prepare('SELECT id FROM exp_rekening WHERE id LIKE ?').bind(`${prefix}-%`).all();
    let maxNum = 0;
    for (const r of existingRes.results || []) {
      const m = String(r.id).match(/-(\d+)$/);
      if (m) maxNum = Math.max(maxNum, Number(m[1]));
    }
    const newId = `${prefix}-${String(maxNum + 1).padStart(3, '0')}`;

    await env.DB
      .prepare(
        `INSERT INTO exp_rekening (
          id, jenis_dana, kelompok_filter, kategori_utama, sub_kelompok,
          kode_sub_keg, kode_rek, uraian, jenis_spj, pagu
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        newId,
        jenisDana,
        kelompokFilter,
        String(acc.kategoriUtama || kelompokFilter).trim(),
        String(acc.subKelompok || kelompokFilter).trim(),
        String(acc.kodeSubKeg || '1.02.01.2.10.0001').trim(),
        kodeRek,
        uraian,
        String(acc.jenisSpj || 'LS_BARJAS').trim(),
        pagu
      )
      .run();

    await writeAuditLog(env.DB, {
      userId: session.id,
      username: session.username,
      appCode: 'PENGELUARAN',
      action: 'CREATE_ACCOUNT',
      detail: `Tambah akun ${newId} (${kodeRek} - ${uraian.slice(0, 50)})`,
    });

    const dashboard = await buildPengeluaranDashboard(env.DB, {
      bulan: Number(url.searchParams.get('bulan')) || undefined,
      jenisDana,
    });
    return jsonResponse({ ok: true, id: newId, message: `Akun baru (${newId}) berhasil ditambahkan.`, dashboard }, 201, request, env);
  }

  // PUT Edit Akun Belanja (Admin only)
  const accPutMatch = path.match(/^\/api\/apps\/PENGELUARAN\/accounts\/([A-Za-z0-9_-]+)$/);
  if (method === 'PUT' && accPutMatch) {
    const { session } = await requireAppAccess(request, env, 'PENGELUARAN', true);
    const accId = accPutMatch[1];
    const existing = await env.DB.prepare('SELECT id FROM exp_rekening WHERE id = ?').bind(accId).first();
    if (!existing) throw new HttpError(404, `Akun ${accId} tidak ditemukan.`);

    const acc = await readJsonBody(request);
    const jenisDana = String(acc.jenisDana || 'BLUD').trim().toUpperCase();
    const kelompokFilter = String(acc.kelompokFilter || '').trim();
    const kodeRek = String(acc.kodeRek || '').trim();
    const uraian = String(acc.uraian || '').trim();
    const pagu = Number(acc.pagu) || 0;

    if (!kodeRek || !uraian || !kelompokFilter) {
      throw new HttpError(400, 'Kelompok, kode rekening, dan uraian wajib diisi.');
    }

    await env.DB
      .prepare(
        `UPDATE exp_rekening
         SET jenis_dana = ?, kelompok_filter = ?, kategori_utama = ?, sub_kelompok = ?,
             kode_sub_keg = ?, kode_rek = ?, uraian = ?, jenis_spj = ?, pagu = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      )
      .bind(
        jenisDana,
        kelompokFilter,
        String(acc.kategoriUtama || kelompokFilter).trim(),
        String(acc.subKelompok || kelompokFilter).trim(),
        String(acc.kodeSubKeg || '1.02.01.2.10.0001').trim(),
        kodeRek,
        uraian,
        String(acc.jenisSpj || 'LS_BARJAS').trim(),
        pagu,
        accId
      )
      .run();

    await writeAuditLog(env.DB, {
      userId: session.id,
      username: session.username,
      appCode: 'PENGELUARAN',
      action: 'UPDATE_ACCOUNT',
      detail: `Edit akun ${accId} (${kodeRek} - ${uraian.slice(0, 50)}) Pagu Rp ${pagu.toLocaleString('id-ID')}`,
    });

    const dashboard = await buildPengeluaranDashboard(env.DB, {
      bulan: Number(url.searchParams.get('bulan')) || undefined,
      jenisDana,
    });
    return jsonResponse({ ok: true, id: accId, message: `Akun ${accId} berhasil diperbarui.`, dashboard }, 200, request, env);
  }

  // DELETE Hapus Akun Belanja (Admin only)
  const accDelMatch = path.match(/^\/api\/apps\/PENGELUARAN\/accounts\/([A-Za-z0-9_-]+)$/);
  if (method === 'DELETE' && accDelMatch) {
    const { session } = await requireAppAccess(request, env, 'PENGELUARAN', true);
    const accId = accDelMatch[1];
    const used = await env.DB.prepare('SELECT COUNT(*) AS count FROM exp_jurnal_transaksi WHERE id_akun = ?').bind(accId).first();
    if ((used?.count || 0) > 0) {
      throw new HttpError(409, `Akun ${accId} sudah dipakai di ${used.count} transaksi sehingga tidak dapat dihapus.`);
    }
    const existing = await env.DB.prepare('SELECT jenis_dana FROM exp_rekening WHERE id = ?').bind(accId).first();
    if (!existing) throw new HttpError(404, 'Akun tidak ditemukan.');

    await env.DB.prepare('DELETE FROM exp_rekening WHERE id = ?').bind(accId).run();
    await writeAuditLog(env.DB, {
      userId: session.id,
      username: session.username,
      appCode: 'PENGELUARAN',
      action: 'DELETE_ACCOUNT',
      detail: `Hapus akun ${accId}`,
    });

    const dashboard = await buildPengeluaranDashboard(env.DB, {
      bulan: Number(url.searchParams.get('bulan')) || undefined,
      jenisDana: existing.jenis_dana,
    });
    return jsonResponse({ ok: true, message: `Akun ${accId} berhasil dihapus.`, dashboard }, 200, request, env);
  }

  throw new HttpError(404, `Endpoint Modul A ${method} ${path} tidak ditemukan.`);
}
