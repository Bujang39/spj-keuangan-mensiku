/**
 * ============================================================================
 * SPJ KEUANGAN TERPADU API - UPTD PUSKESMAS MENSIKU
 * Backend: Cloudflare Workers + Cloudflare D1 (SQLite)
 * ============================================================================
 */

import {
  getCorsHeaders,
  jsonResponse,
  readJsonBody,
  HttpError,
  APP_CODES,
  ASSET_KEYS,
  hashPassword,
  verifyPassword,
  generateSessionToken,
  sha256Hex,
  writeAuditLog,
  parsePositiveInt,
  logEvent,
} from './utils.js';

import {
  getSessionUser,
  getUserAccessList,
  requireAuth,
  requireSuperAdmin,
  requireAppAccess,
} from './auth.js';
import { handlePengeluaranRequest } from './modules/pengeluaran.js';
import { handlePenerimaanRequest } from './modules/penerimaan.js';
import { handleBarjasRequest } from './modules/barjas.js';
import { handleSppRequest } from './modules/spp.js';

const MAX_ASSET_DATA_URL_LENGTH = 700_000; // ~500 KB biner

function toSqliteUtcDateTime(date) {
  return date.toISOString().replace('T', ' ').slice(0, 19);
}

async function createSession(env, userId, activeAppCode) {
  const ttlHours = Math.max(1, Number(env.SESSION_TTL_HOURS) || 12);
  const rawToken = generateSessionToken();
  const tokenHash = await sha256Hex(rawToken);
  const expiresAt = toSqliteUtcDateTime(new Date(Date.now() + ttlHours * 3600 * 1000));

  await env.DB
    .prepare(
      `INSERT INTO sessions (token_hash, user_id, active_app_code, expires_at)
       VALUES (?, ?, ?, ?)`
    )
    .bind(tokenHash, userId, activeAppCode, expiresAt)
    .run();

  return { token: rawToken, expiresAt };
}

async function loadMasterBundle(db) {
  const [instansiRes, pejabatRes, pegawaiRes, assetsRes] = await Promise.all([
    db.prepare('SELECT key, value, label, sort_order, updated_at FROM master_instansi ORDER BY sort_order ASC, key ASC').all(),
    db.prepare('SELECT role_key, jabatan, nama, pangkat, nip, nomor_sk, tgl_sk, sort_order, updated_at FROM master_pejabat ORDER BY sort_order ASC').all(),
    db.prepare('SELECT id, nama, nip, pangkat, jabatan, status, is_active FROM master_pegawai ORDER BY nama ASC').all(),
    db.prepare('SELECT asset_key, label, mime_type, data_url, size_bytes, updated_by, updated_at FROM app_assets ORDER BY asset_key ASC').all(),
  ]);

  const instansiMap = {};
  for (const row of instansiRes.results || []) {
    instansiMap[row.key] = row.value;
  }

  const assetsMap = {};
  for (const row of assetsRes.results || []) {
    assetsMap[row.asset_key] = {
      assetKey: row.asset_key,
      label: row.label,
      mimeType: row.mime_type,
      dataUrl: row.data_url,
      sizeBytes: row.size_bytes,
      updatedBy: row.updated_by || '',
      updatedAt: row.updated_at,
    };
  }

  return {
    instansiList: instansiRes.results || [],
    instansi: instansiMap,
    pejabatList: pejabatRes.results || [],
    pegawaiList: pegawaiRes.results || [],
    assets: assetsMap,
  };
}

async function getAppSummary(db, appCode) {
  if (appCode === 'PENGELUARAN') {
    const [rek, trx] = await Promise.all([
      db.prepare('SELECT COUNT(*) AS count, COALESCE(SUM(pagu), 0) AS total_pagu FROM exp_rekening').first(),
      db.prepare(
        `SELECT COUNT(*) AS count,
                COALESCE(SUM(CASE WHEN tipe = 'PENERIMAAN' THEN bruto ELSE 0 END), 0) AS total_terima,
                COALESCE(SUM(CASE WHEN tipe = 'PENGELUARAN' THEN bruto ELSE 0 END), 0) AS total_keluar,
                COALESCE(SUM(total_pajak), 0) AS total_pajak
         FROM exp_jurnal_transaksi`
      ).first(),
    ]);
    return {
      appCode,
      metrics: [
        { label: 'Akun Rekening', value: rek?.count || 0, type: 'count' },
        { label: 'Total Pagu', value: rek?.total_pagu || 0, type: 'currency' },
        { label: 'Transaksi Jurnal', value: trx?.count || 0, type: 'count' },
        { label: 'Total Pengeluaran', value: trx?.total_keluar || 0, type: 'currency' },
      ],
    };
  }

  if (appCode === 'PENERIMAAN') {
    const [rek, tarif, kasir] = await Promise.all([
      db.prepare('SELECT COUNT(*) AS count, COALESCE(SUM(pagu_target), 0) AS total_pagu FROM rev_rekening_pagu').first(),
      db.prepare('SELECT COUNT(*) AS count FROM rev_tarif_retribusi').first(),
      db.prepare('SELECT COUNT(*) AS count, COALESCE(SUM(total_bayar), 0) AS total_bayar FROM rev_kasir_harian').first(),
    ]);
    return {
      appCode,
      metrics: [
        { label: 'Rekening Pagu', value: rek?.count || 0, type: 'count' },
        { label: 'Target Pendapatan', value: rek?.total_pagu || 0, type: 'currency' },
        { label: 'Item Tarif Retribusi', value: tarif?.count || 0, type: 'count' },
        { label: 'Total Kasir Harian', value: kasir?.total_bayar || 0, type: 'currency' },
      ],
    };
  }

  if (appCode === 'BARJAS') {
    const [rek, penyedia, spj] = await Promise.all([
      db.prepare('SELECT COUNT(*) AS count FROM bj_rekening').first(),
      db.prepare('SELECT COUNT(*) AS count FROM bj_penyedia').first(),
      db.prepare('SELECT COUNT(*) AS count, COALESCE(SUM(total_bruto), 0) AS total_bruto FROM bj_transaksi_spj').first(),
    ]);
    return {
      appCode,
      metrics: [
        { label: 'Rekening Belanja', value: rek?.count || 0, type: 'count' },
        { label: 'Data Penyedia', value: penyedia?.count || 0, type: 'count' },
        { label: 'Transaksi SPJ', value: spj?.count || 0, type: 'count' },
        { label: 'Total Bruto SPJ', value: spj?.total_bruto || 0, type: 'currency' },
      ],
    };
  }

  if (appCode === 'SPP') {
    const [pagu, spd, spp, pinjam] = await Promise.all([
      db.prepare('SELECT COALESCE(SUM(pagu), 0) AS total_pagu FROM spp_rekening_pagu').first(),
      db.prepare('SELECT COUNT(*) AS count, COALESCE(SUM(dana_masuk), 0) AS total_spd FROM spp_spd').first(),
      db.prepare('SELECT COUNT(*) AS count, COALESCE(SUM(total_belanja), 0) AS total_belanja FROM spp_header').first(),
      db.prepare("SELECT COALESCE(SUM(nominal), 0) AS total_pinjam FROM spp_pinjam_kas_up WHERE status = 'PINJAM'").first(),
    ]);
    return {
      appCode,
      metrics: [
        { label: 'Total Pagu BLUD', value: pagu?.total_pagu || 0, type: 'currency' },
        { label: 'Total SPD Masuk', value: spd?.total_spd || 0, type: 'currency' },
        { label: 'Dokumen SPP/SPM', value: spp?.count || 0, type: 'count' },
        { label: 'Pinjaman Kas UP Aktif', value: pinjam?.total_pinjam || 0, type: 'currency' },
      ],
    };
  }

  throw new HttpError(400, 'Kode aplikasi tidak dikenal.');
}

async function handleRequest(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method.toUpperCase();

  if (method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: getCorsHeaders(request, env) });
  }

  // Health Check
  if (method === 'GET' && path === '/api/health') {
    return jsonResponse({ ok: true, service: 'spj-keuangan-api', timestamp: new Date().toISOString() }, 200, request, env);
  }

  // Info Portal Publik (tanpa membocorkan data transaksi)
  if (method === 'GET' && path === '/api/public/portal') {
    const [userCountRow, instansiRes, logoRes] = await Promise.all([
      env.DB.prepare('SELECT COUNT(*) AS count FROM users').first(),
      env.DB.prepare("SELECT key, value FROM master_instansi WHERE key IN ('PEMDA','SKPD','NAMA_UNIT','TAHUN_ANGGARAN')").all(),
      env.DB.prepare("SELECT asset_key, data_url FROM app_assets WHERE asset_key IN ('LOGO_PEMKAB','LOGO_PUSKESMAS')").all(),
    ]);

    const instansi = {};
    for (const r of instansiRes.results || []) instansi[r.key] = r.value;
    const logos = {};
    for (const r of logoRes.results || []) logos[r.asset_key] = r.data_url;

    return jsonResponse(
      {
        needsSetup: (userCountRow?.count || 0) === 0,
        instansi,
        logos,
      },
      200,
      request,
      env
    );
  }

  // Ringkasan Capaian Realisasi Agregat Publik untuk Dashboard Utama
  // Hanya mengembalikan angka total & persentase (tanpa data pribadi/NIP/transaksi individual)
  if (method === 'GET' && path === '/api/public/overview') {
    const dana = String(url.searchParams.get('dana') || 'SEMUA').trim().toUpperCase();
    const bulan = Math.max(0, Math.min(12, Number(url.searchParams.get('bulan')) || 0));

    const [instRow, yrsExp, yrsRev, yrsBj, yrsSpp] = await Promise.all([
      env.DB.prepare("SELECT value FROM master_instansi WHERE key = 'TAHUN_ANGGARAN'").first(),
      env.DB.prepare('SELECT DISTINCT tahun AS y FROM exp_jurnal_transaksi WHERE tahun IS NOT NULL').all(),
      env.DB.prepare("SELECT DISTINCT CAST(substr(tanggal, 1, 4) AS INTEGER) AS y FROM rev_bku_sts WHERE length(tanggal) >= 4").all(),
      env.DB.prepare("SELECT DISTINCT CAST(substr(tgl_kwitansi, 1, 4) AS INTEGER) AS y FROM bj_transaksi_spj WHERE length(tgl_kwitansi) >= 4").all(),
      env.DB.prepare("SELECT DISTINCT CAST(substr(tgl_spp, 1, 4) AS INTEGER) AS y FROM spp_header WHERE length(tgl_spp) >= 4").all(),
    ]);

    const defaultYear = Number(instRow?.value) || new Date().getFullYear();
    const yearSet = new Set([defaultYear]);
    for (const res of [yrsExp, yrsRev, yrsBj, yrsSpp]) {
      for (const r of res.results || []) {
        const y = Number(r.y);
        if (Number.isInteger(y) && y >= 2000 && y <= 2100) yearSet.add(y);
      }
    }
    const availableYears = Array.from(yearSet).sort((a, b) => a - b);

    const reqTahunRaw = Number(url.searchParams.get('tahun'));
    const tahun = Number.isInteger(reqTahunRaw) && reqTahunRaw >= 2000 && reqTahunRaw <= 2100 ? reqTahunRaw : defaultYear;
    const tahunStr = String(tahun);

    // Modul A: Pengeluaran
    const expDanaSql = dana === 'BLUD' ? "AND jenis_dana = 'BLUD'" : dana === 'NON_BLUD' ? "AND jenis_dana != 'BLUD'" : '';
    const expThnSql = `AND tahun = ${tahun}`;
    const expBlnSql = bulan > 0 ? `AND bulan = ${bulan}` : '';
    const [expPaguRow, expTrxRow, expMonthlyRes] = await Promise.all([
      env.DB.prepare(`SELECT COALESCE(SUM(pagu), 0) AS pagu FROM exp_rekening WHERE 1=1 ${expDanaSql}`).first(),
      env.DB.prepare(
        `SELECT COUNT(*) AS cnt,
                COALESCE(SUM(CASE WHEN tipe = 'PENGELUARAN' THEN bruto ELSE 0 END), 0) AS realisasi,
                COALESCE(SUM(CASE WHEN tipe = 'PENERIMAAN' THEN bruto ELSE 0 END), 0) AS penerimaan,
                COALESCE(SUM(total_pajak), 0) AS pajak
         FROM exp_jurnal_transaksi
         WHERE 1=1 ${expThnSql} ${expDanaSql} ${expBlnSql}`
      ).first(),
      env.DB.prepare(
        `SELECT bulan, COALESCE(SUM(bruto), 0) AS total
         FROM exp_jurnal_transaksi
         WHERE tipe = 'PENGELUARAN' ${expThnSql} ${expDanaSql}
         GROUP BY bulan ORDER BY bulan ASC`
      ).all(),
    ]);

    const expPagu = Number(expPaguRow?.pagu) || 0;
    const expReal = Number(expTrxRow?.realisasi) || 0;
    const expPersen = expPagu > 0 ? Math.min(100, Math.round((expReal / expPagu) * 1000) / 10) : 0;

    // Modul B: Penerimaan
    const blnPad = bulan > 0 ? String(bulan).padStart(2, '0') : '';
    const revThnSql = `AND substr(tanggal, 1, 4) = '${tahunStr}'`;
    const revBlnSql = bulan > 0 ? `AND substr(tanggal, 6, 2) = '${blnPad}'` : '';
    const [revPaguRow, revBkuRow, revKasirRow, revMonthlyRes] = await Promise.all([
      env.DB.prepare('SELECT COALESCE(SUM(pagu_target), 0) AS target FROM rev_rekening_pagu').first(),
      env.DB.prepare(
        `SELECT COALESCE(SUM(penerimaan), 0) AS realisasi,
                COALESCE(SUM(pengeluaran), 0) AS setor_sts
         FROM rev_bku_sts WHERE 1=1 ${revThnSql} ${revBlnSql}`
      ).first(),
      env.DB.prepare(`SELECT COUNT(*) AS cnt, COALESCE(SUM(total_bayar), 0) AS total FROM rev_kasir_harian WHERE 1=1 ${revThnSql} ${revBlnSql}`).first(),
      env.DB.prepare(
        `SELECT CAST(substr(tanggal, 6, 2) AS INTEGER) AS bulan, COALESCE(SUM(penerimaan), 0) AS total
         FROM rev_bku_sts WHERE 1=1 ${revThnSql} GROUP BY bulan ORDER BY bulan ASC`
      ).all(),
    ]);

    const revTarget = Number(revPaguRow?.target) || 0;
    const revReal = Number(revBkuRow?.realisasi) || Number(revKasirRow?.total) || 0;
    const revPersen = revTarget > 0 ? Math.min(100, Math.round((revReal / revTarget) * 1000) / 10) : 0;

    // Modul C: Barang & Jasa
    const bjDanaSql = dana === 'BLUD' ? "AND sumber_dana = 'BLUD'" : dana === 'NON_BLUD' ? "AND sumber_dana != 'BLUD'" : '';
    const bjThnSql = `AND substr(tgl_kwitansi, 1, 4) = '${tahunStr}'`;
    const bjBlnSql = bulan > 0 ? `AND substr(tgl_kwitansi, 6, 2) = '${blnPad}'` : '';
    const [bjRow, bjMonthlyRes] = await Promise.all([
      env.DB.prepare(
        `SELECT COUNT(*) AS cnt,
                COALESCE(SUM(total_bruto), 0) AS bruto,
                COALESCE(SUM(ppn + phr + pph22), 0) AS pajak,
                COALESCE(SUM(netto), 0) AS netto
         FROM bj_transaksi_spj WHERE 1=1 ${bjThnSql} ${bjDanaSql} ${bjBlnSql}`
      ).first(),
      env.DB.prepare(
        `SELECT CAST(substr(tgl_kwitansi, 6, 2) AS INTEGER) AS bulan, COALESCE(SUM(total_bruto), 0) AS total
         FROM bj_transaksi_spj WHERE tgl_kwitansi IS NOT NULL ${bjThnSql} ${bjDanaSql}
         GROUP BY bulan ORDER BY bulan ASC`
      ).all(),
    ]);

    // Modul D: SPP, SPM & SKPB BLUD
    const sppThnSql = `AND substr(tgl_spp, 1, 4) = '${tahunStr}'`;
    const sppBlnSql = bulan > 0 ? `AND substr(tgl_spp, 6, 2) = '${blnPad}'` : '';
    const [sppPaguRow, sppSpdRow, sppHdrRow] = await Promise.all([
      env.DB.prepare('SELECT COALESCE(SUM(pagu), 0) AS pagu FROM spp_rekening_pagu').first(),
      env.DB.prepare(`SELECT COALESCE(SUM(dana_masuk), 0) AS spd FROM spp_spd WHERE substr(tgl_spd, 1, 4) = '${tahunStr}'`).first(),
      env.DB.prepare(`SELECT COUNT(*) AS cnt, COALESCE(SUM(total_belanja), 0) AS realisasi FROM spp_header WHERE 1=1 ${sppThnSql} ${sppBlnSql}`).first(),
    ]);
    const sppPagu = dana === 'NON_BLUD' ? 0 : Number(sppPaguRow?.pagu) || 0;
    const sppSpd = dana === 'NON_BLUD' ? 0 : Number(sppSpdRow?.spd) || 0;
    const sppReal = dana === 'NON_BLUD' ? 0 : Number(sppHdrRow?.realisasi) || 0;
    const sppPersen = sppPagu > 0 ? Math.min(100, Math.round((sppReal / sppPagu) * 1000) / 10) : 0;

    // Seri 12 bulan untuk grafik batang
    const monthly = Array.from({ length: 12 }, (_, i) => ({
      bulan: i + 1,
      pengeluaran: 0,
      penerimaan: 0,
      barjas: 0,
    }));
    for (const r of expMonthlyRes.results || []) {
      const idx = Number(r.bulan) - 1;
      if (idx >= 0 && idx < 12) monthly[idx].pengeluaran = Number(r.total) || 0;
    }
    for (const r of revMonthlyRes.results || []) {
      const idx = Number(r.bulan) - 1;
      if (idx >= 0 && idx < 12) monthly[idx].penerimaan = Number(r.total) || 0;
    }
    for (const r of bjMonthlyRes.results || []) {
      const idx = Number(r.bulan) - 1;
      if (idx >= 0 && idx < 12) monthly[idx].barjas = Number(r.total) || 0;
    }

    return jsonResponse(
      {
        filter: { dana, bulan, tahun: tahunStr },
        availableYears,
        modules: {
          pengeluaran: {
            pagu: expPagu,
            realisasi: expReal,
            sisa: expPagu - expReal,
            persen: expPersen,
            jumlahTrx: Number(expTrxRow?.cnt) || 0,
            pajak: Number(expTrxRow?.pajak) || 0,
          },
          penerimaan: {
            target: revTarget,
            realisasi: revReal,
            setorSts: Number(revBkuRow?.setor_sts) || 0,
            persen: revPersen,
            jumlahPasien: Number(revKasirRow?.cnt) || 0,
          },
          barjas: {
            jumlahSpj: Number(bjRow?.cnt) || 0,
            bruto: Number(bjRow?.bruto) || 0,
            pajak: Number(bjRow?.pajak) || 0,
            netto: Number(bjRow?.netto) || 0,
          },
          spp: {
            pagu: sppPagu,
            spd: sppSpd,
            realisasi: sppReal,
            sisa: sppPagu - sppReal,
            persen: sppPersen,
            jumlahSpp: dana === 'NON_BLUD' ? 0 : Number(sppHdrRow?.cnt) || 0,
          },
        },
        monthly,
      },
      200,
      request,
      env
    );
  }

  // Setup Super Admin Pertama Kali (Hanya aktif saat tabel users masih kosong!)
  if (method === 'POST' && path === '/api/setup/bootstrap') {
    const countRow = await env.DB.prepare('SELECT COUNT(*) AS count FROM users').first();
    if ((countRow?.count || 0) > 0) {
      throw new HttpError(409, 'Setup awal sudah selesai. Silakan login sebagai Super Admin.');
    }

    const body = await readJsonBody(request);
    const username = String(body.username || '').trim();
    const email = String(body.email || '').trim().toLowerCase() || null;
    const fullName = String(body.fullName || 'Super Admin').trim();
    const password = String(body.password || '');

    if (username.length < 3) throw new HttpError(400, 'Username minimal 3 karakter.');
    if (password.length < 8) throw new HttpError(400, 'Password minimal 8 karakter.');

    const passwordHash = await hashPassword(password);
    const insertRes = await env.DB
      .prepare(
        `INSERT INTO users (username, email, full_name, password_hash, is_super_admin, is_active)
         VALUES (?, ?, ?, ?, 1, 1)`
      )
      .bind(username, email, fullName, passwordHash)
      .run();

    const userId = insertRes.meta.last_row_id;
    const stmt = env.DB.prepare(
      `INSERT OR IGNORE INTO user_app_access (user_id, app_code, role, is_enabled)
       VALUES (?, ?, 'ADMIN', 1)`
    );
    await env.DB.batch(APP_CODES.map((code) => stmt.bind(userId, code)));

    const session = await createSession(env, userId, 'PORTAL');
    await writeAuditLog(env.DB, {
      userId,
      username,
      appCode: 'PORTAL',
      action: 'SETUP_SUPER_ADMIN',
      detail: 'Akun Super Admin pertama berhasil dibuat.',
    });

    const access = await getUserAccessList(env.DB, userId, true);
    return jsonResponse(
      {
        token: session.token,
        expiresAt: session.expiresAt,
        user: { id: userId, username, email: email || '', fullName, isSuperAdmin: true, access },
      },
      201,
      request,
      env
    );
  }

  // Login (Portal / Super Admin / per Aplikasi)
  if (method === 'POST' && path === '/api/auth/login') {
    const body = await readJsonBody(request);
    const identifier = String(body.identifier || body.username || '').trim();
    const password = String(body.password || '');
    const appCode = String(body.appCode || 'PORTAL').trim().toUpperCase();

    if (!identifier || !password) {
      throw new HttpError(400, 'Username/Email dan password wajib diisi.');
    }
    if (appCode !== 'PORTAL' && !APP_CODES.includes(appCode)) {
      throw new HttpError(400, 'Kode aplikasi tujuan tidak valid.');
    }

    const user = await env.DB
      .prepare(
        `SELECT id, username, email, full_name, password_hash, is_super_admin, is_active
         FROM users
         WHERE username = ? OR email = ?
         LIMIT 1`
      )
      .bind(identifier, identifier.toLowerCase())
      .first();

    if (!user) {
      throw new HttpError(401, 'Username/Email atau password salah.');
    }
    if (!user.is_active) {
      throw new HttpError(403, 'Akun Anda sedang dinonaktifkan. Hubungi Super Admin.');
    }

    const valid = await verifyPassword(password, user.password_hash);
    if (!valid) {
      throw new HttpError(401, 'Username/Email atau password salah.');
    }

    const isSuperAdmin = Boolean(user.is_super_admin);
    const access = await getUserAccessList(env.DB, user.id, isSuperAdmin);

    if (appCode === 'PORTAL' && !isSuperAdmin) {
      throw new HttpError(403, 'Login Portal Pengaturan khusus Super Admin. Silakan masuk lewat kartu aplikasi Anda.');
    }
    if (appCode !== 'PORTAL' && !isSuperAdmin) {
      const appAccess = access.find((a) => a.appCode === appCode && a.isEnabled);
      if (!appAccess) {
        throw new HttpError(403, `Akun ini tidak memiliki akses ke aplikasi ${appCode}.`);
      }
    }

    const session = await createSession(env, user.id, appCode);
    await writeAuditLog(env.DB, {
      userId: user.id,
      username: user.username,
      appCode,
      action: 'LOGIN',
      detail: `Login berhasil ke ${appCode}`,
    });

    return jsonResponse(
      {
        token: session.token,
        expiresAt: session.expiresAt,
        activeAppCode: appCode,
        user: {
          id: user.id,
          username: user.username,
          email: user.email || '',
          fullName: user.full_name,
          isSuperAdmin,
          access,
        },
      },
      200,
      request,
      env
    );
  }

  // Logout
  if (method === 'POST' && path === '/api/auth/logout') {
    const session = await getSessionUser(request, env);
    if (session) {
      await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(session.tokenHash).run();
      await writeAuditLog(env.DB, {
        userId: session.id,
        username: session.username,
        appCode: session.activeAppCode,
        action: 'LOGOUT',
        detail: 'Keluar dari sesi',
      });
    }
    return jsonResponse({ ok: true }, 200, request, env);
  }

  // Info Sesi Aktif
  if (method === 'GET' && path === '/api/auth/me') {
    const session = await requireAuth(request, env);
    return jsonResponse(
      {
        activeAppCode: session.activeAppCode,
        expiresAt: session.expiresAt,
        user: {
          id: session.id,
          username: session.username,
          email: session.email,
          fullName: session.fullName,
          isSuperAdmin: session.isSuperAdmin,
          access: session.access,
        },
      },
      200,
      request,
      env
    );
  }

  // Read Master Bersama (untuk user yang sudah login)
  if (method === 'GET' && path === '/api/master') {
    await requireAuth(request, env);
    const bundle = await loadMasterBundle(env.DB);
    return jsonResponse(bundle, 200, request, env);
  }

  // Ringkasan per Modul (terkunci hak akses modul masing-masing)
  const summaryMatch = path.match(/^\/api\/apps\/([A-Z_]+)\/summary$/);
  if (method === 'GET' && summaryMatch) {
    const appCode = summaryMatch[1];
    if (!APP_CODES.includes(appCode)) throw new HttpError(404, 'Modul tidak ditemukan.');
    const { role } = await requireAppAccess(request, env, appCode, false);
    const summary = await getAppSummary(env.DB, appCode);
    return jsonResponse({ ...summary, role }, 200, request, env);
  }

  // Modul A: SPJ Bendahara Pengeluaran
  if (path.startsWith('/api/apps/PENGELUARAN/')) {
    return await handlePengeluaranRequest(request, env, path, method);
  }

  // Modul B: SPJ Bendahara Penerimaan / Kasir
  if (path.startsWith('/api/apps/PENERIMAAN/')) {
    return await handlePenerimaanRequest(request, env, path, method);
  }

  // Modul C: SPJ Belanja Barang & Jasa
  if (path.startsWith('/api/apps/BARJAS/')) {
    return await handleBarjasRequest(request, env, path, method);
  }

  // Modul D: SPP, SPM & SKPB BLUD
  if (path.startsWith('/api/apps/SPP/')) {
    return await handleSppRequest(request, env, path, method);
  }

  // ==========================================================================
  // SUPER ADMIN ENDPOINTS
  // ==========================================================================

  if (path.startsWith('/api/admin/')) {
    const admin = await requireSuperAdmin(request, env);

    // List semua user
    if (method === 'GET' && path === '/api/admin/users') {
      const [usersRes, accessRes] = await Promise.all([
        env.DB.prepare(
          'SELECT id, username, email, full_name, is_super_admin, is_active, created_at, updated_at FROM users ORDER BY is_super_admin DESC, username ASC'
        ).all(),
        env.DB.prepare('SELECT user_id, app_code, role, is_enabled FROM user_app_access').all(),
      ]);

      const accessByUser = new Map();
      for (const a of accessRes.results || []) {
        if (!accessByUser.has(a.user_id)) accessByUser.set(a.user_id, {});
        accessByUser.get(a.user_id)[a.app_code] = {
          appCode: a.app_code,
          role: a.role,
          isEnabled: Boolean(a.is_enabled),
        };
      }

      const users = (usersRes.results || []).map((u) => {
        const isSuper = Boolean(u.is_super_admin);
        const perApp = accessByUser.get(u.id) || {};
        return {
          id: u.id,
          username: u.username,
          email: u.email || '',
          fullName: u.full_name,
          isSuperAdmin: isSuper,
          isActive: Boolean(u.is_active),
          createdAt: u.created_at,
          updatedAt: u.updated_at,
          access: APP_CODES.map((code) =>
            isSuper
              ? { appCode: code, role: 'ADMIN', isEnabled: true }
              : perApp[code] || { appCode: code, role: 'VIEWER', isEnabled: false }
          ),
        };
      });

      return jsonResponse({ users }, 200, request, env);
    }

    // Tambah user baru
    if (method === 'POST' && path === '/api/admin/users') {
      const body = await readJsonBody(request);
      const username = String(body.username || '').trim();
      const email = String(body.email || '').trim().toLowerCase() || null;
      const fullName = String(body.fullName || '').trim();
      const password = String(body.password || '');
      const isSuperAdmin = Boolean(body.isSuperAdmin) ? 1 : 0;
      const isActive = body.isActive === undefined ? 1 : body.isActive ? 1 : 0;
      const accessInput = Array.isArray(body.access) ? body.access : [];

      if (username.length < 3) throw new HttpError(400, 'Username minimal 3 karakter.');
      if (!fullName) throw new HttpError(400, 'Nama lengkap wajib diisi.');
      if (password.length < 6) throw new HttpError(400, 'Password minimal 6 karakter.');

      const passwordHash = await hashPassword(password);
      let userId;
      try {
        const res = await env.DB
          .prepare(
            `INSERT INTO users (username, email, full_name, password_hash, is_super_admin, is_active)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .bind(username, email, fullName, passwordHash, isSuperAdmin, isActive)
          .run();
        userId = res.meta.last_row_id;
      } catch (err) {
        if (String(err?.message || '').includes('UNIQUE')) {
          throw new HttpError(409, 'Username atau email sudah digunakan.');
        }
        throw err;
      }

      const stmt = env.DB.prepare(
        `INSERT INTO user_app_access (user_id, app_code, role, is_enabled)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id, app_code) DO UPDATE SET role = excluded.role, is_enabled = excluded.is_enabled, updated_at = datetime('now')`
      );
      const batch = APP_CODES.map((code) => {
        const found = accessInput.find((a) => String(a.appCode).toUpperCase() === code) || {};
        const role = String(found.role || 'VIEWER').toUpperCase() === 'ADMIN' ? 'ADMIN' : 'VIEWER';
        const isEnabled = isSuperAdmin ? 1 : found.isEnabled ? 1 : 0;
        return stmt.bind(userId, code, isSuperAdmin ? 'ADMIN' : role, isEnabled);
      });
      await env.DB.batch(batch);

      await writeAuditLog(env.DB, {
        userId: admin.id,
        username: admin.username,
        appCode: 'PORTAL',
        action: 'CREATE_USER',
        detail: `Membuat user ${username} (${isSuperAdmin ? 'Super Admin' : 'User Modul'})`,
      });

      return jsonResponse({ ok: true, id: userId }, 201, request, env);
    }

    // Update user / reset password / ubah hak akses
    const userIdMatch = path.match(/^\/api\/admin\/users\/(\d+)$/);
    if (method === 'PUT' && userIdMatch) {
      const userId = parsePositiveInt(userIdMatch[1], 'User ID');
      const body = await readJsonBody(request);
      const existing = await env.DB.prepare('SELECT id, username, is_super_admin FROM users WHERE id = ?').bind(userId).first();
      if (!existing) throw new HttpError(404, 'User tidak ditemukan.');

      const fullName = String(body.fullName || '').trim();
      const email = String(body.email || '').trim().toLowerCase() || null;
      const isSuperAdmin = body.isSuperAdmin === undefined ? existing.is_super_admin : body.isSuperAdmin ? 1 : 0;
      const isActive = body.isActive === undefined ? 1 : body.isActive ? 1 : 0;
      const newPassword = String(body.password || '');

      if (userId === admin.id && (!isActive || !isSuperAdmin)) {
        throw new HttpError(400, 'Anda tidak dapat menonaktifkan atau mencabut status Super Admin akun sendiri.');
      }
      if (!fullName) throw new HttpError(400, 'Nama lengkap wajib diisi.');

      if (newPassword) {
        if (newPassword.length < 6) throw new HttpError(400, 'Password baru minimal 6 karakter.');
        const passwordHash = await hashPassword(newPassword);
        await env.DB
          .prepare(
            `UPDATE users
             SET full_name = ?, email = ?, is_super_admin = ?, is_active = ?, password_hash = ?, updated_at = datetime('now')
             WHERE id = ?`
          )
          .bind(fullName, email, isSuperAdmin, isActive, passwordHash, userId)
          .run();
      } else {
        await env.DB
          .prepare(
            `UPDATE users
             SET full_name = ?, email = ?, is_super_admin = ?, is_active = ?, updated_at = datetime('now')
             WHERE id = ?`
          )
          .bind(fullName, email, isSuperAdmin, isActive, userId)
          .run();
      }

      if (Array.isArray(body.access)) {
        const stmt = env.DB.prepare(
          `INSERT INTO user_app_access (user_id, app_code, role, is_enabled)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(user_id, app_code) DO UPDATE SET role = excluded.role, is_enabled = excluded.is_enabled, updated_at = datetime('now')`
        );
        const batch = APP_CODES.map((code) => {
          const found = body.access.find((a) => String(a.appCode).toUpperCase() === code) || {};
          const role = String(found.role || 'VIEWER').toUpperCase() === 'ADMIN' ? 'ADMIN' : 'VIEWER';
          const isEnabled = isSuperAdmin ? 1 : found.isEnabled ? 1 : 0;
          return stmt.bind(userId, code, isSuperAdmin ? 'ADMIN' : role, isEnabled);
        });
        await env.DB.batch(batch);
      }

      if (!isActive || newPassword) {
        await env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').bind(userId, admin.tokenHash).run();
      }

      await writeAuditLog(env.DB, {
        userId: admin.id,
        username: admin.username,
        appCode: 'PORTAL',
        action: 'UPDATE_USER',
        detail: `Memperbarui user ${existing.username}${newPassword ? ' (reset password)' : ''}`,
      });

      return jsonResponse({ ok: true }, 200, request, env);
    }

    // Hapus user
    if (method === 'DELETE' && userIdMatch) {
      const userId = parsePositiveInt(userIdMatch[1], 'User ID');
      if (userId === admin.id) {
        throw new HttpError(400, 'Tidak bisa menghapus akun Super Admin yang sedang login.');
      }
      const existing = await env.DB.prepare('SELECT username FROM users WHERE id = ?').bind(userId).first();
      if (!existing) throw new HttpError(404, 'User tidak ditemukan.');

      await env.DB.prepare('DELETE FROM users WHERE id = ?').bind(userId).run();
      await writeAuditLog(env.DB, {
        userId: admin.id,
        username: admin.username,
        appCode: 'PORTAL',
        action: 'DELETE_USER',
        detail: `Menghapus user ${existing.username}`,
      });

      return jsonResponse({ ok: true }, 200, request, env);
    }

    // Update Master Instansi Bersama
    if (method === 'PUT' && path === '/api/admin/master/instansi') {
      const body = await readJsonBody(request);
      const items = Array.isArray(body.items) ? body.items : [];
      if (items.length === 0) throw new HttpError(400, 'Tidak ada data instansi yang dikirim.');

      const stmt = env.DB.prepare(
        `UPDATE master_instansi SET value = ?, updated_at = datetime('now') WHERE key = ?`
      );
      await env.DB.batch(items.map((it) => stmt.bind(String(it.value ?? '').trim(), String(it.key || '').trim())));

      await writeAuditLog(env.DB, {
        userId: admin.id,
        username: admin.username,
        appCode: 'PORTAL',
        action: 'UPDATE_MASTER_INSTANSI',
        detail: `Memperbarui ${items.length} field identitas instansi`,
      });
      return jsonResponse({ ok: true }, 200, request, env);
    }

    // Update Master Pejabat Bersama
    if (method === 'PUT' && path === '/api/admin/master/pejabat') {
      const body = await readJsonBody(request);
      const items = Array.isArray(body.items) ? body.items : [];
      if (items.length === 0) throw new HttpError(400, 'Tidak ada data pejabat yang dikirim.');

      const stmt = env.DB.prepare(
        `UPDATE master_pejabat
         SET jabatan = ?, nama = ?, pangkat = ?, nip = ?, nomor_sk = ?, tgl_sk = ?, updated_at = datetime('now')
         WHERE role_key = ?`
      );
      await env.DB.batch(
        items.map((p) =>
          stmt.bind(
            String(p.jabatan || '').trim(),
            String(p.nama || '').trim(),
            String(p.pangkat || '').trim(),
            String(p.nip || '-').trim(),
            String(p.nomor_sk || p.nomorSk || '-').trim(),
            String(p.tgl_sk || p.tglSk || '').trim(),
            String(p.role_key || p.roleKey || '').trim()
          )
        )
      );

      await writeAuditLog(env.DB, {
        userId: admin.id,
        username: admin.username,
        appCode: 'PORTAL',
        action: 'UPDATE_MASTER_PEJABAT',
        detail: `Memperbarui ${items.length} data pejabat bersama`,
      });
      return jsonResponse({ ok: true }, 200, request, env);
    }

    // CRUD Master Pegawai Bersama
    if (method === 'POST' && path === '/api/admin/master/pegawai') {
      const body = await readJsonBody(request);
      const nama = String(body.nama || '').trim();
      if (!nama) throw new HttpError(400, 'Nama pegawai wajib diisi.');
      const res = await env.DB
        .prepare(
          `INSERT INTO master_pegawai (nama, nip, pangkat, jabatan, status, is_active)
           VALUES (?, ?, ?, ?, ?, 1)`
        )
        .bind(
          nama,
          String(body.nip || '-').trim(),
          String(body.pangkat || '-').trim(),
          String(body.jabatan || '-').trim(),
          String(body.status || 'ASN').trim()
        )
        .run();
      await writeAuditLog(env.DB, {
        userId: admin.id,
        username: admin.username,
        appCode: 'PORTAL',
        action: 'CREATE_PEGAWAI',
        detail: `Menambah pegawai ${nama}`,
      });
      return jsonResponse({ ok: true, id: res.meta.last_row_id }, 201, request, env);
    }

    const pegIdMatch = path.match(/^\/api\/admin\/master\/pegawai\/(\d+)$/);
    if (method === 'DELETE' && pegIdMatch) {
      const pegId = parsePositiveInt(pegIdMatch[1], 'Pegawai ID');
      await env.DB.prepare('DELETE FROM master_pegawai WHERE id = ?').bind(pegId).run();
      await writeAuditLog(env.DB, {
        userId: admin.id,
        username: admin.username,
        appCode: 'PORTAL',
        action: 'DELETE_PEGAWAI',
        detail: `Menghapus pegawai ID ${pegId}`,
      });
      return jsonResponse({ ok: true }, 200, request, env);
    }

    // Upload / Hapus Aset Logo, Cap & TTD (simpan langsung di D1, 100% gratis)
    const assetMatch = path.match(/^\/api\/admin\/assets\/([A-Z_]+)$/);
    if (method === 'POST' && assetMatch) {
      const assetKey = assetMatch[1];
      if (!ASSET_KEYS.includes(assetKey)) {
        throw new HttpError(400, 'Kunci aset tidak valid.');
      }
      const body = await readJsonBody(request, 900 * 1024);
      const dataUrl = String(body.dataUrl || '').trim();
      const label = String(body.label || assetKey).trim();
      const sizeBytes = Number(body.sizeBytes) || dataUrl.length;

      if (!/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(dataUrl)) {
        throw new HttpError(400, 'Format file harus gambar PNG, JPG, atau WebP.');
      }
      if (dataUrl.length > MAX_ASSET_DATA_URL_LENGTH) {
        throw new HttpError(413, 'Ukuran gambar setelah kompresi maksimal ~500 KB.');
      }
      const mimeType = dataUrl.slice(5, dataUrl.indexOf(';'));

      await env.DB
        .prepare(
          `INSERT INTO app_assets (asset_key, label, mime_type, data_url, size_bytes, updated_by, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
           ON CONFLICT(asset_key) DO UPDATE SET
             label = excluded.label,
             mime_type = excluded.mime_type,
             data_url = excluded.data_url,
             size_bytes = excluded.size_bytes,
             updated_by = excluded.updated_by,
             updated_at = datetime('now')`
        )
        .bind(assetKey, label, mimeType, dataUrl, sizeBytes, admin.username)
        .run();

      await writeAuditLog(env.DB, {
        userId: admin.id,
        username: admin.username,
        appCode: 'PORTAL',
        action: 'UPLOAD_ASSET',
        detail: `Upload aset ${assetKey} (${Math.round(sizeBytes / 1024)} KB)`,
      });

      return jsonResponse({ ok: true, assetKey, sizeBytes }, 200, request, env);
    }

    if (method === 'DELETE' && assetMatch) {
      const assetKey = assetMatch[1];
      if (!ASSET_KEYS.includes(assetKey)) {
        throw new HttpError(400, 'Kunci aset tidak valid.');
      }
      await env.DB.prepare('DELETE FROM app_assets WHERE asset_key = ?').bind(assetKey).run();
      await writeAuditLog(env.DB, {
        userId: admin.id,
        username: admin.username,
        appCode: 'PORTAL',
        action: 'DELETE_ASSET',
        detail: `Menghapus aset ${assetKey}`,
      });
      return jsonResponse({ ok: true }, 200, request, env);
    }

    // Audit Logs
    if (method === 'GET' && path === '/api/admin/audit-logs') {
      const { results } = await env.DB
        .prepare(
          `SELECT id, username, app_code, action, detail, created_at
           FROM audit_logs
           ORDER BY id DESC
           LIMIT 200`
        )
        .all();
      return jsonResponse({ logs: results || [] }, 200, request, env);
    }
  }

  throw new HttpError(404, `Endpoint ${method} ${path} tidak ditemukan.`);
}

export default {
  async fetch(request, env) {
    try {
      return await handleRequest(request, env);
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      const message = err instanceof HttpError ? err.message : 'Terjadi kesalahan pada server.';
      logEvent(status >= 500 ? 'error' : 'info', 'api_error', {
        status,
        path: new URL(request.url).pathname,
        method: request.method,
        error: err?.message || String(err),
      });
      return jsonResponse({ error: message }, status, request, env);
    }
  },
};
