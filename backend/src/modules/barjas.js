/**
 * API Modul C: SPJ Belanja Barang & Jasa (Penyedia, Swakelola, Kwitansi Saja)
 * Data tersimpan di Cloudflare D1 (tabel bj_*), terintegrasi dengan
 * Master Bersama (master_instansi, master_pejabat, master_pegawai, app_assets).
 */

import { jsonResponse, readJsonBody, HttpError, writeAuditLog, parsePositiveInt } from '../utils.js';
import { requireAppAccess } from '../auth.js';

const BULAN_INDO = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];
const ROMAWI = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

function hitungPajak(bruto, skema) {
  const b = Number(bruto) || 0;
  if (!b) return { dpp: 0, ppn: 0, phr: 0, pph22: 0, netto: 0 };
  const s = String(skema || '').toLowerCase();
  if (s.startsWith('barang') || s.includes('ppn')) {
    const dpp = Math.round(b / 1.11);
    const ppn = b - dpp;
    const pph22 = Math.round(dpp * 0.015);
    return { dpp, ppn, phr: 0, pph22, netto: b - ppn - pph22 };
  }
  if (s.startsWith('mami') || s.includes('phr')) {
    const dpp = Math.round(b / 1.1);
    const phr = b - dpp;
    const pph22 = Math.round(dpp * 0.015);
    return { dpp, ppn: 0, phr, pph22, netto: b - phr - pph22 };
  }
  if (s.includes('non-pkp') || s.includes('pph 22')) {
    const dpp = b;
    const pph22 = Math.round(dpp * 0.015);
    return { dpp, ppn: 0, phr: 0, pph22, netto: b - pph22 };
  }
  return { dpp: b, ppn: 0, phr: 0, pph22: 0, netto: b };
}

function getBulanRomawiFromIso(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-/);
  if (!m) return { bulan: 'Januari', romawi: 'I', tahun: String(new Date().getFullYear()) };
  const idx = Math.max(0, Math.min(11, parseInt(m[2], 10) - 1));
  return { bulan: BULAN_INDO[idx], romawi: ROMAWI[idx], tahun: m[1] };
}

async function buildBarjasDashboard(db) {
  const [instRes, pejRes, pegRes, assetsRes, rekRes, venRes, spjRes, detRes, pesRes, paguRes] = await Promise.all([
    db.prepare('SELECT key, value FROM master_instansi').all(),
    db.prepare('SELECT role_key, jabatan, nama, pangkat, nip, nomor_sk, tgl_sk FROM master_pejabat').all(),
    db.prepare('SELECT id, nama, nip, pangkat, jabatan, status FROM master_pegawai WHERE is_active = 1 ORDER BY nama ASC').all(),
    db.prepare("SELECT asset_key, data_url FROM app_assets WHERE asset_key IN ('LOGO_PEMKAB','LOGO_PUSKESMAS','CAP_KAPUS','TTD_KAPUS','TTD_BENDAHARA_PENGELUARAN','TTD_PPTK','TTD_PENGURUS_BARANG')").all(),
    db.prepare('SELECT * FROM bj_rekening ORDER BY sumber_dana ASC, kode_rek ASC, id ASC').all(),
    db.prepare('SELECT * FROM bj_penyedia ORDER BY nama_toko ASC, id ASC').all(),
    db.prepare('SELECT * FROM bj_transaksi_spj ORDER BY tgl_kwitansi DESC, id_spj DESC').all(),
    db.prepare('SELECT * FROM bj_detail_item ORDER BY id_spj ASC, id ASC').all(),
    db.prepare('SELECT * FROM bj_peserta_kegiatan ORDER BY id_spj ASC, id ASC').all(),
    db.prepare('SELECT key_belanja, pagu_rp FROM bj_pagu_monitoring').all(),
  ]);

  const inst = {};
  for (const r of instRes.results || []) inst[r.key] = r.value;
  const pej = {};
  for (const r of pejRes.results || []) pej[r.role_key] = r;
  const assetsRaw = {};
  for (const r of assetsRes.results || []) assetsRaw[r.asset_key] = r.data_url;

  const itemsBySpj = new Map();
  for (const d of detRes.results || []) {
    if (!itemsBySpj.has(d.id_spj)) itemsBySpj.set(d.id_spj, []);
    itemsBySpj.get(d.id_spj).push({
      id: d.id,
      namaBarang: d.nama_barang,
      merk: d.merk,
      volume: Number(d.volume) || 0,
      satuan: d.satuan,
      hargaSatuan: Number(d.harga_satuan) || 0,
      jumlahHarga: Number(d.jumlah_harga) || 0,
      keterangan: d.keterangan || '',
    });
  }

  const pesertaBySpj = new Map();
  for (const p of pesRes.results || []) {
    if (!pesertaBySpj.has(p.id_spj)) pesertaBySpj.set(p.id_spj, []);
    pesertaBySpj.get(p.id_spj).push({
      id: p.id,
      kategori: p.kategori,
      nama: p.nama,
      nipNik: p.nip_nik,
      pangkatUnsur: p.pangkat_unsur,
      jabatanAlamat: p.jabatan_alamat,
    });
  }

  const transaksiList = (spjRes.results || []).map((t) => ({
    idSpj: t.id_spj,
    sumberDana: t.sumber_dana,
    jenisSpj: t.jenis_spj,
    tipeBelanja: t.tipe_belanja,
    pihakPenerima: t.pihak_penerima,
    metodePengadaan: t.metode_pengadaan,
    pilihanRek: t.pilihan_rek,
    kodeRekAuto: t.kode_rek_auto,
    tglSpUndangan: t.tgl_sp_undangan || '',
    tglMulai: t.tgl_mulai || '',
    tglSelesaiBa: t.tgl_selesai_ba || '',
    tglKwitansi: t.tgl_kwitansi || '',
    bulan: t.bulan,
    tahun: t.tahun,
    uraianPekerjaan: t.uraian_pekerjaan,
    lokasiTujuan: t.lokasi_tujuan,
    penyediaToko: t.penyedia_toko,
    skemaPajak: t.skema_pajak,
    totalBruto: Number(t.total_bruto) || 0,
    dpp: Number(t.dpp) || 0,
    ppn: Number(t.ppn) || 0,
    phr: Number(t.phr) || 0,
    pph22: Number(t.pph22) || 0,
    netto: Number(t.netto) || 0,
    noSpUndangan: t.no_sp_undangan,
    noBaPembayaran: t.no_ba_pembayaran,
    noBaPemeriksaan: t.no_ba_pemeriksaan,
    noBaSerahTerima: t.no_ba_serah_terima,
    noFakturPajak: t.no_faktur_pajak,
    items: itemsBySpj.get(t.id_spj) || [],
    peserta: pesertaBySpj.get(t.id_spj) || [],
  }));

  const totalBruto = transaksiList.reduce((s, t) => s + t.totalBruto, 0);
  const totalPajak = transaksiList.reduce((s, t) => s + t.ppn + t.phr + t.pph22, 0);
  const totalNetto = transaksiList.reduce((s, t) => s + t.netto, 0);

  const paguMap = {};
  for (const p of paguRes.results || []) paguMap[p.key_belanja] = Number(p.pagu_rp) || 0;

  return {
    meta: {
      pemda: inst.PEMDA || '',
      dinas: inst.SKPD || '',
      puskesmas: inst.NAMA_UNIT || '',
      alamat: inst.ALAMAT || '',
      kotaTtd: inst.KOTA_TTD || '',
      tahun: inst.TAHUN_ANGGARAN || String(new Date().getFullYear()),
      kpa: pej.KPA || { nama: '-', pangkat: '-', nip: '-' },
      tu: pej.KASUBAG_TU || { nama: '-', pangkat: '-', nip: '-' },
      pptk: pej.PPTK || { nama: '-', pangkat: '-', nip: '-' },
      bendahara: pej.BENDAHARA_PENGELUARAN || { nama: '-', pangkat: '-', nip: '-' },
      pengurusBarang: pej.PENGURUS_BARANG || { nama: '-', pangkat: '-', nip: '-' },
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
    summary: {
      jumlahSpj: transaksiList.length,
      totalBruto,
      totalPajak,
      totalNetto,
    },
    pegawaiList: pegRes.results || [],
    rekeningList: (rekRes.results || []).map((r) => ({
      id: r.id,
      kodePilihan: r.kode_pilihan,
      sumberDana: r.sumber_dana,
      kategori: r.kategori,
      kodeSubKeg: r.kode_sub_keg,
      namaSubKeg: r.nama_sub_keg,
      kodeRek: r.kode_rek,
      uraianRek: r.uraian_rek,
      isKhusus: Boolean(r.is_khusus),
    })),
    penyediaList: (venRes.results || []).map((v) => ({
      id: v.id,
      namaToko: v.nama_toko,
      pimpinan: v.pimpinan,
      jabatan: v.jabatan,
      alamat: v.alamat,
      npwp: v.npwp,
      noRek: v.no_rek,
      namaRek: v.nama_rek,
    })),
    transaksiList,
    paguMap,
  };
}

export async function handleBarjasRequest(request, env, path, method) {
  if (method === 'GET' && path === '/api/apps/BARJAS/data') {
    const { role } = await requireAppAccess(request, env, 'BARJAS', false);
    const dashboard = await buildBarjasDashboard(env.DB);
    return jsonResponse({ ...dashboard, role }, 200, request, env);
  }

  // POST Simpan SPJ Baru
  if (method === 'POST' && path === '/api/apps/BARJAS/spj') {
    const { session } = await requireAppAccess(request, env, 'BARJAS', true);
    const p = await readJsonBody(request);
    const uraian = String(p.uraianPekerjaan || '').trim();
    const tglKw = String(p.tglKwitansi || '').trim();
    if (!uraian) throw new HttpError(400, 'Uraian pekerjaan wajib diisi.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tglKw)) throw new HttpError(400, 'Tanggal kwitansi harus YYYY-MM-DD.');

    const items = Array.isArray(p.items) ? p.items.filter((it) => String(it.namaBarang || '').trim()) : [];
    const itemsSum = items.reduce((s, it) => s + (Number(it.volume) || 0) * (Number(it.hargaSatuan) || 0), 0);
    const bruto = itemsSum > 0 ? itemsSum : Number(p.totalBruto) || 0;
    if (bruto <= 0) throw new HttpError(400, 'Nilai bruto / total item harus lebih dari 0.');

    const skema = String(p.skemaPajak || 'Non-Pajak / Swakelola').trim();
    const pajak = hitungPajak(bruto, skema);
    const { bulan, romawi, tahun } = getBulanRomawiFromIso(tglKw);
    const dana = String(p.sumberDana || 'BLUD').trim().toUpperCase();

    const insertRes = await env.DB
      .prepare(
        `INSERT INTO bj_transaksi_spj (
          sumber_dana, jenis_spj, tipe_belanja, pihak_penerima, metode_pengadaan,
          pilihan_rek, kode_rek_auto, tgl_sp_undangan, tgl_mulai, tgl_selesai_ba, tgl_kwitansi,
          bulan, tahun, uraian_pekerjaan, lokasi_tujuan, penyedia_toko, skema_pajak,
          total_bruto, dpp, ppn, phr, pph22, netto,
          no_sp_undangan, no_ba_pembayaran, no_ba_pemeriksaan, no_ba_serah_terima, no_faktur_pajak,
          created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        dana,
        String(p.jenisSpj || 'Belanja Barang Jasa').trim(),
        String(p.tipeBelanja || 'PENYEDIA').trim(),
        String(p.pihakPenerima || '').trim(),
        String(p.metodePengadaan || 'Pembelian Langsung').trim(),
        String(p.pilihanRek || '').trim(),
        String(p.kodeRekAuto || '').trim(),
        String(p.tglSpUndangan || tglKw).trim(),
        String(p.tglMulai || tglKw).trim(),
        String(p.tglSelesaiBa || tglKw).trim(),
        tglKw,
        bulan,
        tahun,
        uraian,
        String(p.lokasiTujuan || '').trim(),
        String(p.penyediaToko || '-').trim(),
        skema,
        bruto, pajak.dpp, pajak.ppn, pajak.phr, pajak.pph22, pajak.netto,
        String(p.noSpUndangan || '').trim() || '-',
        String(p.noBaPembayaran || '').trim() || '-',
        String(p.noBaPemeriksaan || '').trim() || '-',
        String(p.noBaSerahTerima || '').trim() || '-',
        String(p.noFakturPajak || '-').trim(),
        session.username
      )
      .run();

    const idSpj = insertRes.meta.last_row_id;

    // Isi nomor otomatis jika masih '-'
    const autoNoSp = p.noSpUndangan && p.noSpUndangan !== '-' ? p.noSpUndangan : `005/${idSpj}/UPTD-PKM.MSK/${romawi}/${tahun}`;
    const autoNoBayar = p.noBaPembayaran && p.noBaPembayaran !== '-' ? p.noBaPembayaran : `${idSpj}/BA-${dana}/${romawi}/${tahun}`;
    const autoNoPeriksa = p.noBaPemeriksaan && p.noBaPemeriksaan !== '-' ? p.noBaPemeriksaan : `${idSpj}/BAP-${dana}/${romawi}/${tahun}`;
    const autoNoSerah = p.noBaSerahTerima && p.noBaSerahTerima !== '-' ? p.noBaSerahTerima : `${idSpj}/BAST-${dana}/${romawi}/${tahun}`;
    await env.DB
      .prepare('UPDATE bj_transaksi_spj SET no_sp_undangan = ?, no_ba_pembayaran = ?, no_ba_pemeriksaan = ?, no_ba_serah_terima = ? WHERE id_spj = ?')
      .bind(autoNoSp, autoNoBayar, autoNoPeriksa, autoNoSerah, idSpj)
      .run();

    if (items.length > 0) {
      const stmt = env.DB.prepare(
        `INSERT INTO bj_detail_item (id_spj, nama_barang, merk, volume, satuan, harga_satuan, jumlah_harga, keterangan)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      );
      await env.DB.batch(
        items.map((it) => {
          const vol = Number(it.volume) || 0;
          const hrg = Number(it.hargaSatuan) || 0;
          return stmt.bind(idSpj, String(it.namaBarang).trim(), String(it.merk || '-').trim(), vol, String(it.satuan || 'Paket').trim(), hrg, vol * hrg, String(it.keterangan || '').trim());
        })
      );
    }

    await writeAuditLog(env.DB, {
      userId: session.id,
      username: session.username,
      appCode: 'BARJAS',
      action: 'CREATE_SPJ',
      detail: `SPJ #${idSpj} (${dana}) Rp ${bruto.toLocaleString('id-ID')} - ${uraian.slice(0, 50)}`,
    });

    const dashboard = await buildBarjasDashboard(env.DB);
    return jsonResponse({ ok: true, idSpj, message: `SPJ #${idSpj} berhasil disimpan.`, dashboard }, 201, request, env);
  }

  // DELETE Hapus SPJ
  const spjDelMatch = path.match(/^\/api\/apps\/BARJAS\/spj\/(\d+)$/);
  if (method === 'DELETE' && spjDelMatch) {
    const { session } = await requireAppAccess(request, env, 'BARJAS', true);
    const idSpj = parsePositiveInt(spjDelMatch[1], 'ID SPJ');
    await env.DB.prepare('DELETE FROM bj_transaksi_spj WHERE id_spj = ?').bind(idSpj).run();
    await writeAuditLog(env.DB, {
      userId: session.id,
      username: session.username,
      appCode: 'BARJAS',
      action: 'DELETE_SPJ',
      detail: `Hapus SPJ #${idSpj}`,
    });
    const dashboard = await buildBarjasDashboard(env.DB);
    return jsonResponse({ ok: true, message: `SPJ #${idSpj} dihapus.`, dashboard }, 200, request, env);
  }

  // POST Tambah Penyedia
  if (method === 'POST' && path === '/api/apps/BARJAS/penyedia') {
    const { session } = await requireAppAccess(request, env, 'BARJAS', true);
    const p = await readJsonBody(request);
    const namaToko = String(p.namaToko || '').trim();
    if (!namaToko) throw new HttpError(400, 'Nama penyedia/toko wajib diisi.');
    await env.DB
      .prepare('INSERT INTO bj_penyedia (nama_toko, pimpinan, jabatan, alamat, npwp, no_rek, nama_rek) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(namaToko, String(p.pimpinan || '-').trim(), String(p.jabatan || 'PEMILIK').trim(), String(p.alamat || '-').trim(), String(p.npwp || '-').trim(), String(p.noRek || '-').trim(), String(p.namaRek || '-').trim())
      .run();
    await writeAuditLog(env.DB, { userId: session.id, username: session.username, appCode: 'BARJAS', action: 'CREATE_PENYEDIA', detail: namaToko });
    const dashboard = await buildBarjasDashboard(env.DB);
    return jsonResponse({ ok: true, message: 'Penyedia ditambahkan.', dashboard }, 201, request, env);
  }

  const venDelMatch = path.match(/^\/api\/apps\/BARJAS\/penyedia\/(\d+)$/);
  if (method === 'DELETE' && venDelMatch) {
    await requireAppAccess(request, env, 'BARJAS', true);
    await env.DB.prepare('DELETE FROM bj_penyedia WHERE id = ?').bind(parsePositiveInt(venDelMatch[1])).run();
    const dashboard = await buildBarjasDashboard(env.DB);
    return jsonResponse({ ok: true, message: 'Penyedia dihapus.', dashboard }, 200, request, env);
  }

  // POST Tambah Rekening
  if (method === 'POST' && path === '/api/apps/BARJAS/rekening') {
    const { session } = await requireAppAccess(request, env, 'BARJAS', true);
    const p = await readJsonBody(request);
    const kodeRek = String(p.kodeRek || '').trim();
    const uraianRek = String(p.uraianRek || '').trim();
    if (!kodeRek || !uraianRek) throw new HttpError(400, 'Kode rekening dan uraian wajib diisi.');
    const dana = String(p.sumberDana || 'BLUD').trim().toUpperCase();
    await env.DB
      .prepare('INSERT INTO bj_rekening (kode_pilihan, sumber_dana, kategori, kode_sub_keg, nama_sub_keg, kode_rek, uraian_rek, is_khusus) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(String(p.kodePilihan || `${dana} - ${uraianRek}`).trim(), dana, String(p.kategori || 'Barang & Jasa').trim(), String(p.kodeSubKeg || '-').trim(), String(p.namaSubKeg || '-').trim(), kodeRek, uraianRek, p.isKhusus ? 1 : 0)
      .run();
    await writeAuditLog(env.DB, { userId: session.id, username: session.username, appCode: 'BARJAS', action: 'CREATE_REKENING', detail: `${kodeRek} - ${uraianRek}` });
    const dashboard = await buildBarjasDashboard(env.DB);
    return jsonResponse({ ok: true, message: 'Rekening ditambahkan.', dashboard }, 201, request, env);
  }

  const rekDelMatch = path.match(/^\/api\/apps\/BARJAS\/rekening\/(\d+)$/);
  if (method === 'DELETE' && rekDelMatch) {
    await requireAppAccess(request, env, 'BARJAS', true);
    await env.DB.prepare('DELETE FROM bj_rekening WHERE id = ?').bind(parsePositiveInt(rekDelMatch[1])).run();
    const dashboard = await buildBarjasDashboard(env.DB);
    return jsonResponse({ ok: true, message: 'Rekening dihapus.', dashboard }, 200, request, env);
  }

  throw new HttpError(404, `Endpoint Modul C ${method} ${path} tidak ditemukan.`);
}
