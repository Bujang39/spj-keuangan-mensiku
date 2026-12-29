/**
 * API Modul D: SPP, SPM & SKPB BLUD
 * Data tersimpan di Cloudflare D1 (tabel spp_*), terintegrasi dengan
 * Master Bersama (master_instansi, master_pejabat, app_assets).
 */

import { jsonResponse, readJsonBody, HttpError, writeAuditLog } from '../utils.js';
import { requireAppAccess } from '../auth.js';

const BULAN_LIST = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

function getNamaBulan(dateStr) {
  const m = String(dateStr || '').match(/^\d{4}-(\d{2})-/);
  if (!m) return 'Januari';
  const idx = Math.max(0, Math.min(11, parseInt(m[1], 10) - 1));
  return BULAN_LIST[idx];
}

async function buildSppDashboard(db) {
  const [instRes, pejRes, assetsRes, paguRes, spdRes, hdrRes, detRes, pinjRes] = await Promise.all([
    db.prepare('SELECT key, value FROM master_instansi').all(),
    db.prepare('SELECT role_key, jabatan, nama, pangkat, nip FROM master_pejabat').all(),
    db.prepare("SELECT asset_key, data_url FROM app_assets WHERE asset_key IN ('LOGO_PEMKAB','LOGO_PUSKESMAS','CAP_KAPUS','TTD_KAPUS','TTD_BENDAHARA_PENGELUARAN','TTD_PPTK','TTD_PENGURUS_BARANG')").all(),
    db.prepare('SELECT * FROM spp_rekening_pagu ORDER BY sort_order ASC, id ASC').all(),
    db.prepare('SELECT * FROM spp_spd ORDER BY tgl_spd ASC, id ASC').all(),
    db.prepare('SELECT * FROM spp_header ORDER BY tgl_spp DESC, id_spp DESC').all(),
    db.prepare('SELECT * FROM spp_detail_item ORDER BY id_spp ASC, no_item ASC').all(),
    db.prepare('SELECT * FROM spp_pinjam_kas_up ORDER BY tgl_pinjam DESC, id_pinjam DESC').all(),
  ]);

  const inst = {};
  for (const r of instRes.results || []) inst[r.key] = r.value;
  const pej = {};
  for (const r of pejRes.results || []) pej[r.role_key] = r;
  const assetsRaw = {};
  for (const r of assetsRes.results || []) assetsRaw[r.asset_key] = r.data_url;

  const itemsBySpp = new Map();
  for (const d of detRes.results || []) {
    if (!itemsBySpp.has(d.id_spp)) itemsBySpp.set(d.id_spp, []);
    itemsBySpp.get(d.id_spp).push({
      idItem: d.id_item,
      idSpp: d.id_spp,
      noItem: Number(d.no_item) || 1,
      uraian: d.uraian,
      nominal: Number(d.nominal) || 0,
      ppn: Number(d.ppn) || 0,
      pph21: Number(d.pph21) || 0,
      pph22: Number(d.pph22) || 0,
      pph42: Number(d.pph42) || 0,
      bpjs1: Number(d.bpjs1) || 0,
    });
  }

  const trxHeaders = (hdrRes.results || []).map((h) => ({
    idSpp: h.id_spp,
    nomorSpp: h.nomor_spp,
    kategori: h.kategori,
    kodeRek: h.kode_rek,
    tglSpp: h.tgl_spp,
    bulan: h.bulan,
    nomorSpd: h.nomor_spd || '',
    tglSpd: h.tgl_spd || '',
    nomorSkpb: h.nomor_skpb || '',
    totalBelanja: Number(h.total_belanja) || 0,
    jenisPengajuan: h.jenis_pengajuan || 'LS',
    totalPajak: Number(h.total_pajak) || 0,
    waktuPelaksanaan: h.waktu_pelaksanaan || '',
    deskripsi: h.deskripsi || '',
    modePencatatan: h.mode_pencatatan || 'REALISASI_BELANJA',
    items: itemsBySpp.get(h.id_spp) || [],
  }));

  // Realisasi per kategori & per SPD
  const realByKat = new Map();
  const realBySpd = new Map();
  for (const h of trxHeaders) {
    if (h.modePencatatan !== 'CAIR_UP') {
      realByKat.set(h.kategori, (realByKat.get(h.kategori) || 0) + h.totalBelanja);
    }
    if (h.nomorSpd) {
      realBySpd.set(h.nomorSpd, (realBySpd.get(h.nomorSpd) || 0) + h.totalBelanja);
    }
  }

  const paguList = (paguRes.results || []).map((p) => {
    const pagu = Number(p.pagu) || 0;
    const realisasi = realByKat.get(p.kategori) || 0;
    const sisa = pagu - realisasi;
    const persen = pagu > 0 ? Math.round((realisasi / pagu) * 1000) / 10 : 0;
    return { id: p.id, kategori: p.kategori, kodeRek: p.kode_rek, jenis: p.jenis, pagu, realisasi, sisa, persen };
  });

  let akumulasi = 0;
  const spdList = (spdRes.results || []).map((s) => {
    const danaMasuk = Number(s.dana_masuk) || 0;
    akumulasi += danaMasuk;
    const realisasi = realBySpd.get(s.nomor_spd) || 0;
    const sisa = danaMasuk - realisasi;
    const status = danaMasuk === 0 ? 'Menunggu Input Dana SPD' : sisa < 0 ? 'OVERBUDGET' : 'Aktif';
    return { id: s.id, nomorSpd: s.nomor_spd, tglSpd: s.tgl_spd, danaMasuk, akumulasi, realisasi, sisa, status };
  });

  const pinjamList = (pinjRes.results || []).map((p) => ({
    idPinjam: p.id_pinjam,
    tglPinjam: p.tgl_pinjam,
    bulan: p.bulan,
    keperluan: p.keperluan,
    nominal: Number(p.nominal) || 0,
    status: p.status,
    tglKembali: p.tgl_kembali || '',
    keterangan: p.keterangan || '',
  }));

  const totalPagu = paguList.reduce((s, p) => s + p.pagu, 0);
  const totalSpd = spdList.reduce((s, x) => s + x.danaMasuk, 0);
  const totalBelanja = trxHeaders.reduce((s, h) => s + h.totalBelanja, 0);
  const totalPinjamAktif = pinjamList.filter((p) => p.status === 'PINJAM').reduce((s, p) => s + p.nominal, 0);

  return {
    meta: {
      pemda: inst.PEMDA || '',
      dinas: inst.SKPD || '',
      puskesmas: inst.NAMA_UNIT || '',
      alamat: inst.ALAMAT || '',
      kotaTtd: inst.KOTA_TTD || '',
      tahun: inst.TAHUN_ANGGARAN || String(new Date().getFullYear()),
      kpa: pej.KPA || { nama: '-', pangkat: '-', nip: '-' },
      pptk: pej.PPTK || { nama: '-', pangkat: '-', nip: '-' },
      bendahara: pej.BENDAHARA_PENGELUARAN || { nama: '-', pangkat: '-', nip: '-' },
      assets: {
        logoPemkab: assetsRaw.LOGO_PEMKAB || '',
        logoPuskesmas: assetsRaw.LOGO_PUSKESMAS || '',
        capKapus: assetsRaw.CAP_KAPUS || '',
        ttdKapus: assetsRaw.TTD_KAPUS || '',
        ttdBendahara: assetsRaw.TTD_BENDAHARA_PENGELUARAN || '',
        ttdPptk: assetsRaw.TTD_PPTK || '',
        ttdPengurusBarang: assetsRaw.TTD_PENGURUS_BARANG || '',
      },
    },
    summary: { totalPagu, totalSpd, totalBelanja, jumlahSpp: trxHeaders.length, totalPinjamAktif },
    paguList,
    spdList,
    trxHeaders,
    pinjamList,
  };
}

export async function handleSppRequest(request, env, path, method) {
  if (method === 'GET' && path === '/api/apps/SPP/data') {
    const { role } = await requireAppAccess(request, env, 'SPP', false);
    const dashboard = await buildSppDashboard(env.DB);
    return jsonResponse({ ...dashboard, role }, 200, request, env);
  }

  // POST Simpan / Update Pagu Menu
  if (method === 'POST' && path === '/api/apps/SPP/pagu') {
    const { session } = await requireAppAccess(request, env, 'SPP', true);
    const p = await readJsonBody(request);
    const id = String(p.id || `PAGU-${String(Date.now()).slice(-4)}`).trim();
    const kategori = String(p.kategori || '').trim();
    const kodeRek = String(p.kodeRek || '').trim();
    if (!kategori || !kodeRek) throw new HttpError(400, 'Kategori dan kode rekening wajib diisi.');

    await env.DB
      .prepare(
        `INSERT INTO spp_rekening_pagu (id, kategori, kode_rek, jenis, pagu, sort_order)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           kategori = excluded.kategori, kode_rek = excluded.kode_rek,
           jenis = excluded.jenis, pagu = excluded.pagu`
      )
      .bind(id, kategori, kodeRek, String(p.jenis || 'LS').trim(), Number(p.pagu) || 0, Number(p.sortOrder) || 0)
      .run();
    await writeAuditLog(env.DB, { userId: session.id, username: session.username, appCode: 'SPP', action: 'UPSERT_PAGU', detail: `${id} ${kategori}` });
    return jsonResponse({ ok: true, message: 'Pagu berhasil disimpan.', dashboard: await buildSppDashboard(env.DB) }, 200, request, env);
  }

  // POST Simpan SPD
  if (method === 'POST' && path === '/api/apps/SPP/spd') {
    const { session } = await requireAppAccess(request, env, 'SPP', true);
    const p = await readJsonBody(request);
    const nomorSpd = String(p.nomorSpd || '').trim();
    const tglSpd = String(p.tglSpd || '').trim();
    if (!nomorSpd || !/^\d{4}-\d{2}-\d{2}$/.test(tglSpd)) throw new HttpError(400, 'Nomor SPD dan tanggal (YYYY-MM-DD) wajib diisi.');
    const id = String(p.id || `SPD-${Date.now().toString().slice(-6)}`).trim();
    await env.DB
      .prepare(
        `INSERT INTO spp_spd (id, nomor_spd, tgl_spd, dana_masuk) VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET nomor_spd = excluded.nomor_spd, tgl_spd = excluded.tgl_spd, dana_masuk = excluded.dana_masuk`
      )
      .bind(id, nomorSpd, tglSpd, Number(p.danaMasuk) || 0)
      .run();
    await writeAuditLog(env.DB, { userId: session.id, username: session.username, appCode: 'SPP', action: 'UPSERT_SPD', detail: nomorSpd });
    return jsonResponse({ ok: true, message: 'SPD berhasil disimpan.', dashboard: await buildSppDashboard(env.DB) }, 201, request, env);
  }

  const spdDelMatch = path.match(/^\/api\/apps\/SPP\/spd\/([A-Za-z0-9_-]+)$/);
  if (method === 'DELETE' && spdDelMatch) {
    await requireAppAccess(request, env, 'SPP', true);
    await env.DB.prepare('DELETE FROM spp_spd WHERE id = ?').bind(spdDelMatch[1]).run();
    return jsonResponse({ ok: true, message: 'SPD dihapus.', dashboard: await buildSppDashboard(env.DB) }, 200, request, env);
  }

  // POST Simpan Transaksi SPP / SPM / SKPB
  if (method === 'POST' && path === '/api/apps/SPP/spp') {
    const { session } = await requireAppAccess(request, env, 'SPP', true);
    const p = await readJsonBody(request);
    const nomorSpp = String(p.nomorSpp || '').trim();
    const tglSpp = String(p.tglSpp || '').trim();
    const kategori = String(p.kategori || '').trim();
    const kodeRek = String(p.kodeRek || '').trim();
    const items = Array.isArray(p.items) ? p.items.filter((it) => String(it.uraian || '').trim() && Number(it.nominal) > 0) : [];

    if (!nomorSpp || !/^\d{4}-\d{2}-\d{2}$/.test(tglSpp) || !kategori) {
      throw new HttpError(400, 'Nomor SPP, tanggal (YYYY-MM-DD), dan kategori wajib diisi.');
    }
    if (items.length === 0) throw new HttpError(400, 'Minimal harus ada 1 rincian belanja.');

    const yr = tglSpp.slice(0, 4);
    const idSpp = String(p.idSpp || `SPP-${yr}-${String(Date.now()).slice(-6)}`).trim();
    const bulan = getNamaBulan(tglSpp);
    const totalBelanja = items.reduce((s, it) => s + (Number(it.nominal) || 0), 0);
    const totalPajak = items.reduce((s, it) => s + (Number(it.ppn) || 0) + (Number(it.pph21) || 0) + (Number(it.pph22) || 0) + (Number(it.pph42) || 0) + (Number(it.bpjs1) || 0), 0);
    const jenis = String(p.jenisPengajuan || 'LS').trim().toUpperCase();
    const mode = String(p.modePencatatan || (jenis === 'UP' ? 'CAIR_UP' : 'REALISASI_BELANJA')).trim();

    await env.DB
      .prepare(
        `INSERT INTO spp_header (
          id_spp, nomor_spp, kategori, kode_rek, tgl_spp, bulan, nomor_spd, tgl_spd,
          nomor_skpb, total_belanja, jenis_pengajuan, total_pajak, waktu_pelaksanaan,
          deskripsi, mode_pencatatan, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id_spp) DO UPDATE SET
          nomor_spp = excluded.nomor_spp, kategori = excluded.kategori, kode_rek = excluded.kode_rek,
          tgl_spp = excluded.tgl_spp, bulan = excluded.bulan, nomor_spd = excluded.nomor_spd,
          tgl_spd = excluded.tgl_spd, nomor_skpb = excluded.nomor_skpb, total_belanja = excluded.total_belanja,
          jenis_pengajuan = excluded.jenis_pengajuan, total_pajak = excluded.total_pajak,
          waktu_pelaksanaan = excluded.waktu_pelaksanaan, deskripsi = excluded.deskripsi,
          mode_pencatatan = excluded.mode_pencatatan, updated_at = datetime('now')`
      )
      .bind(
        idSpp, nomorSpp, kategori, kodeRek, tglSpp, bulan,
        String(p.nomorSpd || '').trim(), String(p.tglSpd || '').trim(),
        String(p.nomorSkpb || '').trim(), totalBelanja, jenis, totalPajak,
        String(p.waktuPelaksanaan || '').trim(), String(p.deskripsi || '').trim(),
        mode, session.username
      )
      .run();

    await env.DB.prepare('DELETE FROM spp_detail_item WHERE id_spp = ?').bind(idSpp).run();
    const stmt = env.DB.prepare(
      `INSERT INTO spp_detail_item (id_item, id_spp, no_item, uraian, nominal, ppn, pph21, pph22, pph42, bpjs1)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    await env.DB.batch(
      items.map((it, idx) =>
        stmt.bind(
          `${idSpp}-IT${idx + 1}`, idSpp, idx + 1, String(it.uraian).trim(),
          Number(it.nominal) || 0, Number(it.ppn) || 0, Number(it.pph21) || 0,
          Number(it.pph22) || 0, Number(it.pph42) || 0, Number(it.bpjs1) || 0
        )
      )
    );

    await writeAuditLog(env.DB, { userId: session.id, username: session.username, appCode: 'SPP', action: 'UPSERT_SPP', detail: `${nomorSpp} Rp ${totalBelanja.toLocaleString('id-ID')}` });
    return jsonResponse({ ok: true, idSpp, message: `SPP ${nomorSpp} berhasil disimpan.`, dashboard: await buildSppDashboard(env.DB) }, 201, request, env);
  }

  const sppDelMatch = path.match(/^\/api\/apps\/SPP\/spp\/([A-Za-z0-9_-]+)$/);
  if (method === 'DELETE' && sppDelMatch) {
    await requireAppAccess(request, env, 'SPP', true);
    await env.DB.prepare('DELETE FROM spp_header WHERE id_spp = ?').bind(sppDelMatch[1]).run();
    return jsonResponse({ ok: true, message: 'SPP dihapus.', dashboard: await buildSppDashboard(env.DB) }, 200, request, env);
  }

  // POST Pinjam Kas UP
  if (method === 'POST' && path === '/api/apps/SPP/pinjam') {
    const { session } = await requireAppAccess(request, env, 'SPP', true);
    const p = await readJsonBody(request);
    const tglPinjam = String(p.tglPinjam || '').trim();
    const keperluan = String(p.keperluan || '').trim();
    const nominal = Number(p.nominal) || 0;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tglPinjam) || !keperluan || nominal <= 0) {
      throw new HttpError(400, 'Tanggal, keperluan, dan nominal (> 0) wajib diisi.');
    }
    const idPinjam = `PNJ-${String(Date.now()).slice(-6)}`;
    await env.DB
      .prepare('INSERT INTO spp_pinjam_kas_up (id_pinjam, tgl_pinjam, bulan, keperluan, nominal, status, keterangan, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(idPinjam, tglPinjam, getNamaBulan(tglPinjam), keperluan, nominal, 'PINJAM', String(p.keterangan || '').trim(), session.username)
      .run();
    await writeAuditLog(env.DB, { userId: session.id, username: session.username, appCode: 'SPP', action: 'CREATE_PINJAM_UP', detail: `${keperluan} Rp ${nominal.toLocaleString('id-ID')}` });
    return jsonResponse({ ok: true, message: 'Pinjaman kas UP dicatat.', dashboard: await buildSppDashboard(env.DB) }, 201, request, env);
  }

  const pinjKembaliMatch = path.match(/^\/api\/apps\/SPP\/pinjam\/([A-Za-z0-9_-]+)\/kembali$/);
  if (method === 'POST' && pinjKembaliMatch) {
    await requireAppAccess(request, env, 'SPP', true);
    const today = new Date().toISOString().slice(0, 10);
    await env.DB.prepare("UPDATE spp_pinjam_kas_up SET status = 'KEMBALI', tgl_kembali = ? WHERE id_pinjam = ?").bind(today, pinjKembaliMatch[1]).run();
    return jsonResponse({ ok: true, message: 'Pinjaman Kas UP ditandai KEMBALI.', dashboard: await buildSppDashboard(env.DB) }, 200, request, env);
  }

  const pinjDelMatch = path.match(/^\/api\/apps\/SPP\/pinjam\/([A-Za-z0-9_-]+)$/);
  if (method === 'DELETE' && pinjDelMatch) {
    await requireAppAccess(request, env, 'SPP', true);
    await env.DB.prepare('DELETE FROM spp_pinjam_kas_up WHERE id_pinjam = ?').bind(pinjDelMatch[1]).run();
    return jsonResponse({ ok: true, message: 'Data pinjaman dihapus.', dashboard: await buildSppDashboard(env.DB) }, 200, request, env);
  }

  throw new HttpError(404, `Endpoint Modul D ${method} ${path} tidak ditemukan.`);
}
