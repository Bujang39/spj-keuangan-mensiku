/**
 * API Modul B: SPJ Bendahara Penerimaan & Kasir Harian
 * Data tersimpan di Cloudflare D1 (tabel rev_*), terintegrasi dengan
 * Master Bersama (master_instansi, master_pejabat, app_assets).
 */

import { jsonResponse, readJsonBody, HttpError, writeAuditLog, parsePositiveInt } from '../utils.js';
import { requireAppAccess } from '../auth.js';

const BULAN_INDO = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

function formatTanggalIndo(isoDate) {
  const m = String(isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(isoDate || '-');
  return `${parseInt(m[3], 10)} ${BULAN_INDO[parseInt(m[2], 10) - 1]} ${m[1]}`;
}

function getDefaultMonth() {
  return new Date().toISOString().slice(0, 7);
}

async function recalculateBkuBalances(db) {
  const { results } = await db
    .prepare('SELECT id, penerimaan, pengeluaran FROM rev_bku_sts ORDER BY tanggal ASC, id ASC')
    .all();

  if (!results || results.length === 0) return;
  let running = 0;
  const stmt = db.prepare('UPDATE rev_bku_sts SET saldo_berjalan = ? WHERE id = ?');
  const batch = results.map((r) => {
    running += (Number(r.penerimaan) || 0) - (Number(r.pengeluaran) || 0);
    return stmt.bind(running, r.id);
  });
  await db.batch(batch);
}

async function syncDailyKasirToBku(db, tglStr, unitLayanan) {
  const unit = String(unitLayanan || 'PKM').trim().toUpperCase();
  const agg = await db
    .prepare(
      `SELECT COUNT(*) AS cnt, COALESCE(SUM(total_bayar), 0) AS total
       FROM rev_kasir_harian
       WHERE tanggal = ? AND UPPER(unit_layanan) = ?`
    )
    .bind(tglStr, unit)
    .first();

  const cnt = Number(agg?.cnt || 0);
  const total = Number(agg?.total || 0);

  let kodeObjek = '6';
  let kodeRekening = '4.1.02.01.001.00001';
  let labelUnit = 'PUSKESMAS MENSIKU';

  if (unit === 'PUSLING') {
    kodeObjek = '7';
    kodeRekening = '4.1.02.01.001.00002';
    labelUnit = 'PELAYANAN KESEHATAN PUSLING';
  } else if (unit === 'PUSTU') {
    kodeObjek = '8';
    kodeRekening = '4.1.02.01.001.00003';
    labelUnit = 'PELAYANAN PUSTU / POLINDES PUSKESMAS MENSIKU';
  }

  const existing = await db
    .prepare(
      `SELECT id FROM rev_bku_sts
       WHERE tanggal = ? AND sumber_input = 'AUTO_KASIR' AND kode_objek = ?`
    )
    .bind(tglStr, kodeObjek)
    .first();

  const tglIndo = formatTanggalIndo(tglStr).toUpperCase();
  const uraian =
    unit === 'PKM'
      ? `TERIMA PENDAPATAN PELAYANAN KESEHATAN ${labelUnit} TANGGAL ${tglIndo}`
      : `TERIMA PENDAPATAN ${labelUnit} TANGGAL ${tglIndo}`;

  if (cnt === 0 || total <= 0) {
    if (existing) {
      await db.prepare('DELETE FROM rev_bku_sts WHERE id = ?').bind(existing.id).run();
    }
  } else if (existing) {
    await db
      .prepare('UPDATE rev_bku_sts SET uraian = ?, penerimaan = ?, kode_rekening = ? WHERE id = ?')
      .bind(uraian, total, kodeRekening, existing.id)
      .run();
  } else {
    await db
      .prepare(
        `INSERT INTO rev_bku_sts (
          tanggal, jenis_transaksi, sumber_input, kode_objek, kode_rekening,
          no_sts_bukti, uraian, penerimaan, pengeluaran, saldo_berjalan, created_by
        ) VALUES (?, 'PENERIMAAN', 'AUTO_KASIR', ?, ?, '-', ?, ?, 0, 0, 'system')`
      )
      .bind(tglStr, kodeObjek, kodeRekening, uraian, total)
      .run();
  }

  await recalculateBkuBalances(db);
}

async function buildPenerimaanDashboard(db, monthFilter) {
  const activeMonth = /^\d{4}-\d{2}$/.test(String(monthFilter || '')) ? monthFilter : getDefaultMonth();
  const activeYear = activeMonth.slice(0, 4);

  const [instRes, pejRes, assetsRes, rekRes, tarifRes, metodeRes, kasirRes, bkuRes] = await Promise.all([
    db.prepare('SELECT key, value FROM master_instansi').all(),
    db.prepare("SELECT role_key, jabatan, nama, pangkat, nip FROM master_pejabat WHERE role_key IN ('KPA','BENDAHARA_PENERIMAAN')").all(),
    db.prepare("SELECT asset_key, data_url FROM app_assets WHERE asset_key IN ('LOGO_PEMKAB','LOGO_PUSKESMAS','CAP_KAPUS','TTD_KAPUS','TTD_BENDAHARA_PENERIMAAN')").all(),
    db.prepare('SELECT * FROM rev_rekening_pagu ORDER BY CAST(kode_objek AS INTEGER) ASC, kode_objek ASC').all(),
    db.prepare('SELECT * FROM rev_tarif_retribusi ORDER BY kategori ASC, kode_tindakan ASC').all(),
    db.prepare('SELECT * FROM rev_metode_bayar ORDER BY kode_metode ASC').all(),
    db.prepare('SELECT * FROM rev_kasir_harian ORDER BY tanggal DESC, created_at DESC').all(),
    db.prepare('SELECT * FROM rev_bku_sts ORDER BY tanggal ASC, id ASC').all(),
  ]);

  const inst = {};
  for (const r of instRes.results || []) inst[r.key] = r.value;
  const pej = {};
  for (const r of pejRes.results || []) pej[r.role_key] = r;
  const assetsRaw = {};
  for (const r of assetsRes.results || []) assetsRaw[r.asset_key] = r.data_url;

  const allKasir = (kasirRes.results || []).map((k) => ({
    idTransaksi: k.id_transaksi,
    tanggal: k.tanggal,
    bulanTahun: k.bulan_tahun,
    noKuitansi: k.no_kuitansi || '',
    namaPasien: k.nama_pasien || '',
    alamat: k.alamat || '',
    unitLayanan: k.unit_layanan || 'PKM',
    kodePoli: k.kode_poli || '',
    tindakanTambahan: k.tindakan_tambahan || '-',
    totalBayar: Number(k.total_bayar) || 0,
    keterangan: k.keterangan || '',
    metodeBayar: k.metode_bayar || 'TUNAI',
  }));

  const allBku = (bkuRes.results || []).map((b, idx) => ({
    id: b.id,
    noUrut: idx + 1,
    tanggal: b.tanggal,
    jenisTransaksi: b.jenis_transaksi,
    sumberInput: b.sumber_input,
    kodeObjek: b.kode_objek || '',
    kodeRekening: b.kode_rekening || '',
    noStsBukti: b.no_sts_bukti || '-',
    uraian: b.uraian || '',
    penerimaan: Number(b.penerimaan) || 0,
    pengeluaran: Number(b.pengeluaran) || 0,
    saldoBerjalan: Number(b.saldo_berjalan) || 0,
  }));

  const kasirList = allKasir.filter((k) => k.bulanTahun === activeMonth);
  const bkuList = allBku.filter((b) => b.tanggal.slice(0, 7) === activeMonth);

  const totalKasirBulan = kasirList.reduce((s, r) => s + r.totalBayar, 0);
  const totalMasukBulan = bkuList.reduce((s, r) => s + r.penerimaan, 0);
  const totalKeluarBulan = bkuList.reduce((s, r) => s + r.pengeluaran, 0);

  return {
    activeMonth,
    activeYear,
    meta: {
      pemda: inst.PEMDA || '',
      dinas: inst.SKPD || '',
      puskesmas: inst.NAMA_UNIT || '',
      alamat: inst.ALAMAT || '',
      kotaTtd: inst.KOTA_TTD || '',
      tujuanSurat: inst.TUJUAN_SURAT || '',
      kotaTujuan: inst.KOTA_TUJUAN || '',
      kodeSurat: inst.KODE_SURAT || '900',
      kodeInstansi: inst.KODE_INSTANSI || '',
      tahun: inst.TAHUN_ANGGARAN || activeYear,
      kpa: pej.KPA || { nama: '-', pangkat: '-', nip: '-' },
      bendahara: pej.BENDAHARA_PENERIMAAN || { nama: '-', pangkat: '-', nip: '-' },
      assets: {
        logoPemkab: assetsRaw.LOGO_PEMKAB || '',
        logoPuskesmas: assetsRaw.LOGO_PUSKESMAS || '',
        capKapus: assetsRaw.CAP_KAPUS || '',
        ttdKapus: assetsRaw.TTD_KAPUS || '',
        ttdBendahara: assetsRaw.TTD_BENDAHARA_PENERIMAAN || '',
      },
    },
    summary: {
      jumlahPasienBulan: kasirList.length,
      totalKasirBulan,
      totalMasukBulan,
      totalSetorStsBulan: totalKeluarBulan,
      saldoKasBulan: totalMasukBulan - totalKeluarBulan,
    },
    rekeningList: (rekRes.results || []).map((r) => ({
      kodeObjek: r.kode_objek,
      kodeRekening: r.kode_rekening,
      kelompokUtama: r.kelompok_utama,
      subKelompok: r.sub_kelompok,
      uraian: r.uraian,
      unitLayanan: r.unit_layanan,
      paguTarget: Number(r.pagu_target) || 0,
    })),
    tarifList: (tarifRes.results || []).map((t) => ({
      kodeTindakan: t.kode_tindakan,
      kategori: t.kategori,
      kodeSingkat: t.kode_singkat,
      namaPelayanan: t.nama_pelayanan,
      satuan: t.satuan,
      jasaSarana: Number(t.jasa_sarana) || 0,
      jasaPelayanan: Number(t.jasa_pelayanan) || 0,
      bakhp: Number(t.bakhp) || 0,
      obat: Number(t.obat) || 0,
      totalTarif: Number(t.total_tarif) || 0,
      refPerda: t.ref_perda || '',
    })),
    metodeList: (metodeRes.results || []).map((m) => ({
      kodeMetode: m.kode_metode,
      namaMetode: m.nama_metode,
      kanal: m.kanal,
      noRekId: m.no_rek_id,
      atasNama: m.atas_nama,
      jalurSaldo: m.jalur_saldo,
      statusAktif: m.status_aktif,
      keterangan: m.keterangan,
    })),
    kasirList,
    bkuList,
    allBku,
  };
}

export async function handlePenerimaanRequest(request, env, path, method) {
  const url = new URL(request.url);

  // GET Data Modul B
  if (method === 'GET' && path === '/api/apps/PENERIMAAN/data') {
    const { role } = await requireAppAccess(request, env, 'PENERIMAAN', false);
    const dashboard = await buildPenerimaanDashboard(env.DB, url.searchParams.get('bulan') || '');
    return jsonResponse({ ...dashboard, role }, 200, request, env);
  }

  // POST Simpan Kasir Harian
  if (method === 'POST' && path === '/api/apps/PENERIMAAN/kasir') {
    const { session } = await requireAppAccess(request, env, 'PENERIMAAN', true);
    const p = await readJsonBody(request);
    const tanggal = String(p.tanggal || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) throw new HttpError(400, 'Format tanggal harus YYYY-MM-DD.');
    const bulanTahun = tanggal.slice(0, 7);
    const unitLayanan = String(p.unitLayanan || 'PKM').trim().toUpperCase();
    const totalBayar = Number(p.totalBayar) || 0;
    if (totalBayar <= 0) throw new HttpError(400, 'Total bayar harus lebih dari 0.');

    const suffix = String(Date.now()).slice(-6);
    const idTrx = `TRX-${tanggal.replace(/-/g, '')}-${suffix}`;

    await env.DB
      .prepare(
        `INSERT INTO rev_kasir_harian (
          id_transaksi, tanggal, bulan_tahun, no_kuitansi, nama_pasien, alamat,
          unit_layanan, kode_poli, tindakan_tambahan, total_bayar, keterangan, metode_bayar, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        idTrx,
        tanggal,
        bulanTahun,
        String(p.noKuitansi || '').trim(),
        String(p.namaPasien || '').trim(),
        String(p.alamat || '').trim(),
        unitLayanan,
        String(p.kodePoli || '').trim(),
        String(p.tindakanTambahan || '-').trim(),
        totalBayar,
        String(p.keterangan || '').trim(),
        String(p.metodeBayar || 'TUNAI').trim().toUpperCase(),
        session.username
      )
      .run();

    await syncDailyKasirToBku(env.DB, tanggal, unitLayanan);
    await writeAuditLog(env.DB, {
      userId: session.id,
      username: session.username,
      appCode: 'PENERIMAAN',
      action: 'CREATE_KASIR',
      detail: `Kasir ${idTrx} (${unitLayanan}) Rp ${totalBayar.toLocaleString('id-ID')}`,
    });

    const dashboard = await buildPenerimaanDashboard(env.DB, bulanTahun);
    return jsonResponse({ ok: true, idTransaksi: idTrx, message: 'Transaksi kasir disimpan & disinkronkan ke BKU.', dashboard }, 201, request, env);
  }

  // PUT Edit Transaksi Kasir (Admin only) + auto-sync ulang BKU lama & baru
  const kasirPutMatch = path.match(/^\/api\/apps\/PENERIMAAN\/kasir\/([A-Za-z0-9_-]+)$/);
  if (method === 'PUT' && kasirPutMatch) {
    const { session } = await requireAppAccess(request, env, 'PENERIMAAN', true);
    const idTrx = kasirPutMatch[1];
    const existing = await env.DB
      .prepare('SELECT tanggal, unit_layanan FROM rev_kasir_harian WHERE id_transaksi = ?')
      .bind(idTrx)
      .first();
    if (!existing) throw new HttpError(404, 'Transaksi kasir tidak ditemukan.');

    const p = await readJsonBody(request);
    const tanggal = String(p.tanggal || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) throw new HttpError(400, 'Format tanggal harus YYYY-MM-DD.');
    const bulanTahun = tanggal.slice(0, 7);
    const unitLayanan = String(p.unitLayanan || 'PKM').trim().toUpperCase();
    const totalBayar = Number(p.totalBayar) || 0;
    if (totalBayar <= 0) throw new HttpError(400, 'Total bayar harus lebih dari 0.');

    await env.DB
      .prepare(
        `UPDATE rev_kasir_harian
         SET tanggal = ?, bulan_tahun = ?, no_kuitansi = ?, nama_pasien = ?, alamat = ?,
             unit_layanan = ?, kode_poli = ?, tindakan_tambahan = ?, total_bayar = ?,
             keterangan = ?, metode_bayar = ?
         WHERE id_transaksi = ?`
      )
      .bind(
        tanggal,
        bulanTahun,
        String(p.noKuitansi || '').trim(),
        String(p.namaPasien || '').trim(),
        String(p.alamat || '').trim(),
        unitLayanan,
        String(p.kodePoli || '').trim(),
        String(p.tindakanTambahan || '-').trim(),
        totalBayar,
        String(p.keterangan || '').trim(),
        String(p.metodeBayar || 'TUNAI').trim().toUpperCase(),
        idTrx
      )
      .run();

    // Sync ulang BKU tanggal/unit lama jika berubah
    if (existing.tanggal !== tanggal || String(existing.unit_layanan).toUpperCase() !== unitLayanan) {
      await syncDailyKasirToBku(env.DB, existing.tanggal, existing.unit_layanan);
    }
    await syncDailyKasirToBku(env.DB, tanggal, unitLayanan);

    await writeAuditLog(env.DB, {
      userId: session.id,
      username: session.username,
      appCode: 'PENERIMAAN',
      action: 'UPDATE_KASIR',
      detail: `Edit kasir ${idTrx} (${unitLayanan}) Rp ${totalBayar.toLocaleString('id-ID')}`,
    });

    const dashboard = await buildPenerimaanDashboard(env.DB, bulanTahun);
    return jsonResponse({ ok: true, idTransaksi: idTrx, message: 'Transaksi kasir diperbarui & BKU disinkronkan ulang.', dashboard }, 200, request, env);
  }

  // DELETE Hapus Transaksi Kasir
  const kasirDelMatch = path.match(/^\/api\/apps\/PENERIMAAN\/kasir\/([A-Za-z0-9_-]+)$/);
  if (method === 'DELETE' && kasirDelMatch) {
    const { session } = await requireAppAccess(request, env, 'PENERIMAAN', true);
    const idTrx = kasirDelMatch[1];
    const existing = await env.DB
      .prepare('SELECT tanggal, bulan_tahun, unit_layanan FROM rev_kasir_harian WHERE id_transaksi = ?')
      .bind(idTrx)
      .first();
    if (!existing) throw new HttpError(404, 'Transaksi kasir tidak ditemukan.');

    await env.DB.prepare('DELETE FROM rev_kasir_harian WHERE id_transaksi = ?').bind(idTrx).run();
    await syncDailyKasirToBku(env.DB, existing.tanggal, existing.unit_layanan);

    await writeAuditLog(env.DB, {
      userId: session.id,
      username: session.username,
      appCode: 'PENERIMAAN',
      action: 'DELETE_KASIR',
      detail: `Hapus transaksi kasir ${idTrx}`,
    });

    const dashboard = await buildPenerimaanDashboard(env.DB, url.searchParams.get('bulan') || existing.bulan_tahun);
    return jsonResponse({ ok: true, message: 'Transaksi kasir dihapus & BKU disinkronkan ulang.', dashboard }, 200, request, env);
  }

  // POST Tambah BKU Manual / Setor STS
  if (method === 'POST' && path === '/api/apps/PENERIMAAN/bku') {
    const { session } = await requireAppAccess(request, env, 'PENERIMAAN', true);
    const p = await readJsonBody(request);
    const tanggal = String(p.tanggal || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) throw new HttpError(400, 'Format tanggal harus YYYY-MM-DD.');

    const jenis = String(p.jenisTransaksi || 'PENERIMAAN').trim().toUpperCase();
    const sumber = jenis === 'PENGELUARAN' ? 'SETOR_STS' : 'MANUAL_NON_RETRIBUSI';
    const nominal = Number(p.nominal) || 0;
    if (nominal <= 0) throw new HttpError(400, 'Nominal harus lebih dari 0.');

    const uraian = String(p.uraian || '').trim().toUpperCase();
    if (!uraian) throw new HttpError(400, 'Uraian wajib diisi.');

    await env.DB
      .prepare(
        `INSERT INTO rev_bku_sts (
          tanggal, jenis_transaksi, sumber_input, kode_objek, kode_rekening,
          no_sts_bukti, uraian, penerimaan, pengeluaran, saldo_berjalan, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
      )
      .bind(
        tanggal,
        jenis,
        sumber,
        String(p.kodeObjek || '').trim(),
        String(p.kodeRekening || '').trim(),
        String(p.noStsBukti || '-').trim(),
        uraian,
        jenis === 'PENERIMAAN' ? nominal : 0,
        jenis === 'PENGELUARAN' ? nominal : 0,
        session.username
      )
      .run();

    await recalculateBkuBalances(env.DB);
    await writeAuditLog(env.DB, {
      userId: session.id,
      username: session.username,
      appCode: 'PENERIMAAN',
      action: 'CREATE_BKU',
      detail: `${sumber} Rp ${nominal.toLocaleString('id-ID')} (${uraian.slice(0, 50)})`,
    });

    const dashboard = await buildPenerimaanDashboard(env.DB, tanggal.slice(0, 7));
    return jsonResponse({ ok: true, message: 'Transaksi BKU/STS disimpan.', dashboard }, 201, request, env);
  }

  // DELETE Hapus Baris BKU Manual
  const bkuDelMatch = path.match(/^\/api\/apps\/PENERIMAAN\/bku\/(\d+)$/);
  if (method === 'DELETE' && bkuDelMatch) {
    const { session } = await requireAppAccess(request, env, 'PENERIMAAN', true);
    const id = parsePositiveInt(bkuDelMatch[1], 'ID BKU');
    const existing = await env.DB.prepare('SELECT sumber_input, tanggal FROM rev_bku_sts WHERE id = ?').bind(id).first();
    if (!existing) throw new HttpError(404, 'Baris BKU tidak ditemukan.');
    if (existing.sumber_input === 'AUTO_KASIR') {
      throw new HttpError(400, 'Baris AUTO_KASIR tidak bisa dihapus langsung. Hapus dari tab Kasir Harian.');
    }

    await env.DB.prepare('DELETE FROM rev_bku_sts WHERE id = ?').bind(id).run();
    await recalculateBkuBalances(env.DB);
    await writeAuditLog(env.DB, {
      userId: session.id,
      username: session.username,
      appCode: 'PENERIMAAN',
      action: 'DELETE_BKU',
      detail: `Hapus BKU manual ID ${id}`,
    });

    const dashboard = await buildPenerimaanDashboard(env.DB, url.searchParams.get('bulan') || existing.tanggal.slice(0, 7));
    return jsonResponse({ ok: true, message: 'Baris BKU dihapus.', dashboard }, 200, request, env);
  }

  // POST Simpan / Update Master Tarif
  if (method === 'POST' && path === '/api/apps/PENERIMAAN/tarif') {
    const { session } = await requireAppAccess(request, env, 'PENERIMAAN', true);
    const p = await readJsonBody(request);
    const kodeTindakan = String(p.kodeTindakan || '').trim().toUpperCase();
    const kodeSingkat = String(p.kodeSingkat || '').trim().toUpperCase();
    const namaPelayanan = String(p.namaPelayanan || '').trim();
    if (!kodeTindakan || !kodeSingkat || !namaPelayanan) {
      throw new HttpError(400, 'Kode tindakan, kode singkat, dan nama pelayanan wajib diisi.');
    }
    const sarana = Number(p.jasaSarana) || 0;
    const pelayanan = Number(p.jasaPelayanan) || 0;
    const bakhp = Number(p.bakhp) || 0;
    const obat = Number(p.obat) || 0;
    const total = Number(p.totalTarif) > 0 ? Number(p.totalTarif) : sarana + pelayanan + bakhp + obat;

    await env.DB
      .prepare(
        `INSERT INTO rev_tarif_retribusi (
          kode_tindakan, kategori, kode_singkat, nama_pelayanan, satuan,
          jasa_sarana, jasa_pelayanan, bakhp, obat, total_tarif, ref_perda, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT(kode_tindakan) DO UPDATE SET
          kategori = excluded.kategori, kode_singkat = excluded.kode_singkat,
          nama_pelayanan = excluded.nama_pelayanan, satuan = excluded.satuan,
          jasa_sarana = excluded.jasa_sarana, jasa_pelayanan = excluded.jasa_pelayanan,
          bakhp = excluded.bakhp, obat = excluded.obat, total_tarif = excluded.total_tarif,
          ref_perda = excluded.ref_perda, updated_at = datetime('now')`
      )
      .bind(
        kodeTindakan,
        String(p.kategori || 'RAWAT JALAN').trim().toUpperCase(),
        kodeSingkat,
        namaPelayanan,
        String(p.satuan || 'Per Tindakan').trim(),
        sarana, pelayanan, bakhp, obat, total,
        String(p.refPerda || '').trim()
      )
      .run();

    await writeAuditLog(env.DB, {
      userId: session.id,
      username: session.username,
      appCode: 'PENERIMAAN',
      action: 'UPSERT_TARIF',
      detail: `Simpan tarif ${kodeTindakan} (${namaPelayanan})`,
    });

    const dashboard = await buildPenerimaanDashboard(env.DB, url.searchParams.get('bulan') || '');
    return jsonResponse({ ok: true, message: `Tarif ${kodeTindakan} berhasil disimpan.`, dashboard }, 200, request, env);
  }

  // POST Simpan / Update Master Rekening & Pagu
  if (method === 'POST' && path === '/api/apps/PENERIMAAN/rekening') {
    const { session } = await requireAppAccess(request, env, 'PENERIMAAN', true);
    const p = await readJsonBody(request);
    const kodeObjek = String(p.kodeObjek || '').trim();
    const kodeRekening = String(p.kodeRekening || '').trim();
    const uraian = String(p.uraian || '').trim();
    if (!kodeObjek || !kodeRekening || !uraian) {
      throw new HttpError(400, 'Kode objek, kode rekening, dan uraian wajib diisi.');
    }

    await env.DB
      .prepare(
        `INSERT INTO rev_rekening_pagu (
          kode_objek, kode_rekening, kelompok_utama, sub_kelompok, uraian, unit_layanan, pagu_target, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT(kode_objek) DO UPDATE SET
          kode_rekening = excluded.kode_rekening, kelompok_utama = excluded.kelompok_utama,
          sub_kelompok = excluded.sub_kelompok, uraian = excluded.uraian,
          unit_layanan = excluded.unit_layanan, pagu_target = excluded.pagu_target,
          updated_at = datetime('now')`
      )
      .bind(
        kodeObjek,
        kodeRekening,
        String(p.kelompokUtama || 'Retribusi Daerah').trim(),
        String(p.subKelompok || 'Retribusi Jasa Umum').trim(),
        uraian,
        String(p.unitLayanan || 'PKM_INDUK').trim().toUpperCase(),
        Number(p.paguTarget) || 0
      )
      .run();

    await writeAuditLog(env.DB, {
      userId: session.id,
      username: session.username,
      appCode: 'PENERIMAAN',
      action: 'UPSERT_REKENING',
      detail: `Simpan rekening objek ${kodeObjek} (${uraian})`,
    });

    const dashboard = await buildPenerimaanDashboard(env.DB, url.searchParams.get('bulan') || '');
    return jsonResponse({ ok: true, message: `Rekening objek ${kodeObjek} berhasil disimpan.`, dashboard }, 200, request, env);
  }

  throw new HttpError(404, `Endpoint Modul B ${method} ${path} tidak ditemukan.`);
}
