/**
 * Portal SPJ Keuangan Terpadu - UPTD Puskesmas Mensiku
 * Views: Setup Awal, Portal 4 Aplikasi, Login per Aplikasi, Dashboard Modul, Pengaturan Super Admin
 */
(function () {
  const APPS = [
    {
      code: 'PENGELUARAN',
      badge: 'MODUL A',
      title: 'SPJ Bendahara Pengeluaran',
      desc: 'E-SPJ & BKU Terpadu (BLUD & Non-BLUD), jurnal transaksi, rekap pajak, register BAP, dan surat pengantar.',
    },
    {
      code: 'PENERIMAAN',
      badge: 'MODUL B',
      title: 'SPJ Bendahara Penerimaan',
      desc: 'Kasir harian (PKM/Pusling/Pustu), sinkronisasi otomatis ke BKU/STS, master tarif retribusi & metode bayar.',
    },
    {
      code: 'BARJAS',
      badge: 'MODUL C',
      title: 'SPJ Belanja Barang & Jasa',
      desc: 'Pengelolaan SPJ Penyedia, Swakelola, Kwitansi Saja, detail barang/jasa, peserta kegiatan, dan monitoring pagu.',
    },
    {
      code: 'SPP',
      badge: 'MODUL D',
      title: 'SPP, SPM & SKPB BLUD',
      desc: 'Manajemen SPD, pengajuan SPP/SPM/SKPB, rincian belanja beserta pajak, serta pencatatan pinjam kas UP.',
    },
  ];

  const ASSET_DEFS = [
    { key: 'LOGO_PEMKAB', label: 'Logo Pemerintah Kabupaten' },
    { key: 'LOGO_PUSKESMAS', label: 'Logo UPTD Puskesmas' },
    { key: 'CAP_KAPUS', label: 'Cap / Stempel Kepala Puskesmas' },
    { key: 'TTD_KAPUS', label: 'Tanda Tangan Kepala Puskesmas' },
    { key: 'TTD_BENDAHARA_PENGELUARAN', label: 'TTD Bendahara Pengeluaran' },
    { key: 'TTD_BENDAHARA_PENERIMAAN', label: 'TTD Bendahara Penerimaan' },
    { key: 'TTD_PPTK', label: 'TTD PPTK / Pejabat Penatausahaan Keuangan' },
    { key: 'TTD_PENGURUS_BARANG', label: 'TTD Pengurus Barang' },
  ];

  const state = {
    view: 'portal', // portal | setup | login | dashboard | admin
    loginTarget: 'PORTAL',
    activeAppCode: null,
    adminTab: 'users', // users | master | assets | logs
    portal: { needsSetup: false, instansi: {}, logos: {} },
    user: null,
    master: null,
    appSummary: null,
    users: [],
    auditLogs: [],
    editingUser: null,
    overview: null,
    overviewFilter: { dana: 'SEMUA', bulan: 0, tahun: '' },
  };

  function el(id) {
    return document.getElementById(id);
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatRupiah(num) {
    return 'Rp ' + (Number(num) || 0).toLocaleString('id-ID');
  }

  function toast(msg, type = 'info') {
    const root = el('toast-root');
    if (!root) return;
    const node = document.createElement('div');
    node.className = `toast ${type}`;
    node.textContent = msg;
    root.appendChild(node);
    setTimeout(() => node.remove(), 4000);
  }

  function appMeta(code) {
    return APPS.find((a) => a.code === code) || { code, badge: 'PORTAL', title: 'Pengaturan Super Admin', desc: '' };
  }

  function renderLogoHtml(dataUrl, fallbackText = 'PM') {
    if (dataUrl) {
      return `<img class="brand-logo" src="${esc(dataUrl)}" alt="Logo" />`;
    }
    return `<div class="brand-logo-placeholder">${esc(fallbackText)}</div>`;
  }

  function renderTopbar(actionsHtml = '') {
    const inst = state.portal.instansi || {};
    const logos = state.portal.logos || {};
    const namaUnit = inst.NAMA_UNIT || 'UPTD PUSKESMAS MENSIKU';
    const pemda = inst.PEMDA || 'PEMERINTAH KABUPATEN SINTANG';
    return `
      <header class="topbar">
        <div class="brand-wrap">
          ${renderLogoHtml(logos.LOGO_PEMKAB, 'STG')}
          ${renderLogoHtml(logos.LOGO_PUSKESMAS, 'PKM')}
          <div class="brand-text">
            <h1>Portal SPJ Keuangan Terpadu</h1>
            <p>${esc(namaUnit)} • ${esc(pemda)} • TA ${esc(inst.TAHUN_ANGGARAN || '2026')} • <a href="https://byohtm.net" target="_blank" rel="noopener noreferrer" style="color:#5eead4;font-weight:800;text-decoration:none;border-bottom:1px dotted rgba(94,234,212,0.7);">BYOH TM ↗</a></p>
          </div>
        </div>
        <div class="topbar-actions">${actionsHtml}</div>
      </header>
    `;
  }

  async function compressImageToDataUrl(file, maxDim = 640, quality = 0.85) {
    const rawUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
      reader.readAsDataURL(file);
    });

    const img = await new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error('File bukan gambar valid.'));
      im.src = rawUrl;
    });

    let { width, height } = img;
    if (width > maxDim || height > maxDim) {
      const ratio = Math.min(maxDim / width, maxDim / height);
      width = Math.round(width * ratio);
      height = Math.round(height * ratio);
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, width, height);

    const outMime = file.type === 'image/png' ? 'image/png' : 'image/webp';
    let dataUrl = canvas.toDataURL(outMime, quality);
    if (dataUrl.length > 680000 && outMime === 'image/png') {
      dataUrl = canvas.toDataURL('image/webp', 0.78);
    }
    if (dataUrl.length > 680000) {
      throw new Error('Gambar terlalu besar setelah dikompresi. Gunakan resolusi lebih kecil.');
    }
    return { dataUrl, sizeBytes: Math.round((dataUrl.length * 3) / 4) };
  }

  async function bootstrap() {
    try {
      const portal = await window.SPJ_API.get('/api/public/portal');
      state.portal = portal;

      if (portal.needsSetup) {
        state.view = 'setup';
        render();
        return;
      }

      if (window.SPJ_API.getToken()) {
        try {
          const me = await window.SPJ_API.get('/api/auth/me');
          state.user = me.user;
          if (me.activeAppCode && me.activeAppCode !== 'PORTAL') {
            await openDashboard(me.activeAppCode);
            return;
          }
          if (me.user.isSuperAdmin) {
            await openAdminPanel();
            return;
          }
        } catch {
          window.SPJ_API.setToken('');
        }
      }

      state.view = 'portal';
      render();
      loadPortalOverview();
    } catch (err) {
      el('app').innerHTML = `
        <div class="auth-wrap">
          <div class="card">
            <h2>Koneksi API Belum Siap</h2>
            <p class="text-muted">${esc(err.message)}</p>
            <div class="notice notice-warn mt-12">
              Pastikan Worker API sudah dijalankan (<code>npm run dev</code> di folder <code>backend</code>) atau sesuaikan <code>PROD_API_URL</code> di <code>frontend/config.js</code>.
            </div>
            <button class="btn btn-primary mt-12" onclick="location.reload()">Coba Lagi</button>
          </div>
        </div>
      `;
    }
  }

  async function openDashboard(appCode) {
    state.activeAppCode = appCode;
    state.view = 'dashboard';
    if (['PENGELUARAN', 'PENERIMAAN', 'BARJAS', 'SPP'].includes(appCode)) {
      render();
      return;
    }
    render();
    try {
      const [summary, master] = await Promise.all([
        window.SPJ_API.get(`/api/apps/${appCode}/summary`),
        window.SPJ_API.get('/api/master'),
      ]);
      state.appSummary = summary;
      state.master = master;
      render();
    } catch (err) {
      toast(err.message, 'error');
      state.view = 'portal';
      render();
    }
  }

  async function openAdminPanel(tab = state.adminTab) {
    state.view = 'admin';
    state.adminTab = tab;
    render();
    try {
      const [usersRes, master, logsRes] = await Promise.all([
        window.SPJ_API.get('/api/admin/users'),
        window.SPJ_API.get('/api/master'),
        window.SPJ_API.get('/api/admin/audit-logs'),
      ]);
      state.users = usersRes.users || [];
      state.master = master;
      state.auditLogs = logsRes.logs || [];
      state.portal.logos = {
        LOGO_PEMKAB: master.assets?.LOGO_PEMKAB?.dataUrl || '',
        LOGO_PUSKESMAS: master.assets?.LOGO_PUSKESMAS?.dataUrl || '',
      };
      state.portal.instansi = master.instansi || state.portal.instansi;
      render();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function loadPortalOverview() {
    try {
      const { dana, bulan, tahun } = state.overviewFilter;
      const thnQs = tahun ? `&tahun=${encodeURIComponent(tahun)}` : '';
      const ov = await window.SPJ_API.get(`/api/public/overview?dana=${encodeURIComponent(dana)}&bulan=${bulan}${thnQs}`);
      state.overview = ov;
      if (!state.overviewFilter.tahun && ov.filter?.tahun) {
        state.overviewFilter.tahun = String(ov.filter.tahun);
      }
      if (state.view === 'portal') render();
    } catch {
      // Tetap tampilkan kartu portal meski overview gagal dimuat
    }
  }

  async function doLogout() {
    try {
      await window.SPJ_API.post('/api/auth/logout', {});
    } catch {
      // tetap bersihkan token lokal
    }
    window.SPJ_API.setToken('');
    state.user = null;
    state.activeAppCode = null;
    state.appSummary = null;
    state.view = 'portal';
    render();
    loadPortalOverview();
    toast('Berhasil keluar dari sesi.', 'success');
  }

  function renderSetupView() {
    return `
      <div class="auth-wrap">
        <div class="card">
          <h2>Setup Awal Super Admin</h2>
          <p class="text-muted">Belum ada akun di database Cloudflare D1. Buat akun <strong>Super Admin</strong> pertama Anda untuk mengelola ke-4 aplikasi &amp; akses login.</p>
          <form id="form-setup" class="mt-12">
            <div class="field">
              <label>Nama Lengkap</label>
              <input name="fullName" required placeholder="Contoh: Yohanes (Super Admin)" />
            </div>
            <div class="field">
              <label>Username</label>
              <input name="username" required minlength="3" placeholder="Contoh: superadmin" />
            </div>
            <div class="field">
              <label>Email (opsional)</label>
              <input name="email" type="email" placeholder="yanes026@gmail.com" />
            </div>
            <div class="field">
              <label>Password (min. 8 karakter)</label>
              <input name="password" type="password" required minlength="8" placeholder="Buat password kuat" />
            </div>
            <button type="submit" class="btn btn-primary" style="width:100%">Buat Akun Super Admin &amp; Masuk</button>
          </form>
        </div>
      </div>
    `;
  }

  function renderPortalView() {
    const actions = state.user
      ? `<span style="font-size:13px">Halo, <strong>${esc(state.user.fullName)}</strong></span>
         ${state.user.isSuperAdmin ? `<button class="btn btn-light btn-sm" data-nav="admin">Pengaturan Super Admin</button>` : ''}
         <button class="btn btn-light btn-sm" data-action="logout">Keluar</button>`
      : `<button class="btn btn-light btn-sm" data-open-login="PORTAL">⚙ Login Super Admin</button>`;

    const f = state.overviewFilter;
    const ov = state.overview;
    const mods = ov?.modules || {};
    const exp = mods.pengeluaran || { pagu: 0, realisasi: 0, sisa: 0, persen: 0, jumlahTrx: 0 };
    const rev = mods.penerimaan || { target: 0, realisasi: 0, setorSts: 0, persen: 0, jumlahPasien: 0 };
    const bj = mods.barjas || { jumlahSpj: 0, bruto: 0, pajak: 0, netto: 0 };
    const spp = mods.spp || { pagu: 0, spd: 0, realisasi: 0, persen: 0, jumlahSpp: 0 };

    const activeTahun = f.tahun || ov?.filter?.tahun || state.portal.instansi?.TAHUN_ANGGARAN || String(new Date().getFullYear());
    const availYears = ov?.availableYears?.length ? ov.availableYears : [Number(activeTahun)];
    const yearOpts = availYears.map((y) => `<option value="${y}" ${String(activeTahun) === String(y) ? 'selected' : ''}>TA ${y}</option>`).join('');

    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Ags', 'Sep', 'Okt', 'Nov', 'Des'];
    const monthFull = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    const monthOpts = `<option value="0" ${f.bulan === 0 ? 'selected' : ''}>Semua Bulan (TA ${esc(activeTahun)})</option>` +
      monthFull.map((nm, i) => `<option value="${i + 1}" ${f.bulan === i + 1 ? 'selected' : ''}>${nm}</option>`).join('');

    const series = ov?.monthly || Array.from({ length: 12 }, (_, i) => ({ bulan: i + 1, pengeluaran: 0, penerimaan: 0, barjas: 0 }));
    const maxVal = Math.max(1, ...series.flatMap((m) => [m.pengeluaran, m.penerimaan, m.barjas]));
    const barsHtml = series.map((m, idx) => {
      const hExp = Math.round((m.pengeluaran / maxVal) * 100);
      const hRev = Math.round((m.penerimaan / maxVal) * 100);
      const hBj = Math.round((m.barjas / maxVal) * 100);
      return `
        <div class="bar-col">
          <div class="bar-group">
            <div class="bar bar-exp" style="height:${m.pengeluaran ? Math.max(4, hExp) : 2}%" title="Pengeluaran ${monthFull[idx]}: ${formatRupiah(m.pengeluaran)}"></div>
            <div class="bar bar-rev" style="height:${m.penerimaan ? Math.max(4, hRev) : 2}%" title="Penerimaan ${monthFull[idx]}: ${formatRupiah(m.penerimaan)}"></div>
            <div class="bar bar-bj"  style="height:${m.barjas ? Math.max(4, hBj) : 2}%" title="Barang & Jasa ${monthFull[idx]}: ${formatRupiah(m.barjas)}"></div>
          </div>
          <span class="bar-label">${monthNames[idx]}</span>
        </div>
      `;
    }).join('');

    const filterBar = `
      <div class="portal-filter-bar">
        <div class="inline-actions">
          <strong style="font-size:13px;color:#0f172a;">Filter Sumber Dana:</strong>
          <div class="filter-pills">
            <button type="button" class="filter-pill ${f.dana === 'SEMUA' ? 'active' : ''}" data-ov-dana="SEMUA">✨ Semua Dana</button>
            <button type="button" class="filter-pill ${f.dana === 'BLUD' ? 'active' : ''}" data-ov-dana="BLUD">💚 BLUD</button>
            <button type="button" class="filter-pill ${f.dana === 'NON_BLUD' ? 'active' : ''}" data-ov-dana="NON_BLUD">💙 NON BLUD</button>
          </div>
        </div>
        <div class="inline-actions">
          <strong style="font-size:13px;color:#0f172a;">Tahun:</strong>
          <select id="ov-year-select" class="portal-month-select" style="min-width:118px;">${yearOpts}</select>
          <strong style="font-size:13px;color:#0f172a;">Periode:</strong>
          <select id="ov-month-select" class="portal-month-select">${monthOpts}</select>
        </div>
      </div>
    `;

    const totalPaguAll = exp.pagu || 0;
    const totalRealAll = exp.realisasi || 0;
    const totalSisaAll = totalPaguAll - totalRealAll;
    const totalPctAll = totalPaguAll > 0 ? Math.min(100, (totalRealAll / totalPaguAll) * 100).toFixed(1) : '0.0';
    const labelFilter = f.dana === 'SEMUA' ? 'Semua Dana' : f.dana.replace('_', ' ');
    const labelBulan = f.bulan === 0 ? 'Tahunan' : monthFull[f.bulan - 1];

    const heroHtml = `
      <section class="hero-summary-grid">
        <div class="hero-card hero-gold">
          <span class="hero-label">💰 Jumlah Pagu Anggaran (${esc(labelFilter)})</span>
          <strong class="hero-value">${formatRupiah(totalPaguAll)}</strong>
          <span class="hero-meta">Total anggaran terdaftar pada Modul Pengeluaran</span>
        </div>
        <div class="hero-card hero-cyan">
          <span class="hero-label">📈 Total Realisasi (${esc(labelBulan)})</span>
          <strong class="hero-value">${formatRupiah(totalRealAll)}</strong>
          <span class="hero-meta">Capaian serapan: <b style="color:#22d3ee">${totalPctAll}%</b> • ${exp.jumlahTrx} transaksi</span>
        </div>
        <div class="hero-card hero-rose">
          <span class="hero-label">🏦 Sisa Pagu Anggaran</span>
          <strong class="hero-value">${formatRupiah(totalSisaAll)}</strong>
          <div class="lux-bar-bg" style="margin-top:4px;height:7px;">
            <div class="lux-bar-fill" style="width:${totalPctAll}%;background:linear-gradient(90deg,#10b981,#22d3ee);"></div>
          </div>
        </div>
      </section>
    `;

    const kpiHtml = `
      <section class="lux-kpi-grid">
        <div class="lux-card lux-emerald">
          <div class="lux-head">
            <span class="lux-label">A • SPJ Pengeluaran</span>
            <span class="lux-pct">${exp.persen}%</span>
          </div>
          <div class="lux-value">${formatRupiah(exp.realisasi)}</div>
          <div class="lux-sub">Pagu: ${formatRupiah(exp.pagu)} • ${exp.jumlahTrx} transaksi</div>
          <div class="lux-bar-bg"><div class="lux-bar-fill" style="width:${exp.persen}%"></div></div>
        </div>

        <div class="lux-card lux-royal">
          <div class="lux-head">
            <span class="lux-label">B • SPJ Penerimaan</span>
            <span class="lux-pct">${rev.persen}%</span>
          </div>
          <div class="lux-value">${formatRupiah(rev.realisasi)}</div>
          <div class="lux-sub">Target: ${formatRupiah(rev.target)} • ${rev.jumlahPasien} pasien</div>
          <div class="lux-bar-bg"><div class="lux-bar-fill" style="width:${rev.persen}%"></div></div>
        </div>

        <div class="lux-card lux-amber">
          <div class="lux-head">
            <span class="lux-label">C • Belanja Barang &amp; Jasa</span>
            <span class="lux-pct">${bj.jumlahSpj} SPJ</span>
          </div>
          <div class="lux-value">${formatRupiah(bj.bruto)}</div>
          <div class="lux-sub">Netto: ${formatRupiah(bj.netto)} • Pajak: ${formatRupiah(bj.pajak)}</div>
          <div class="lux-bar-bg"><div class="lux-bar-fill" style="width:${bj.bruto > 0 ? 100 : 0}%"></div></div>
        </div>

        <div class="lux-card lux-violet">
          <div class="lux-head">
            <span class="lux-label">D • SPP, SPM &amp; SKPB BLUD</span>
            <span class="lux-pct">${spp.persen}%</span>
          </div>
          <div class="lux-value">${formatRupiah(spp.realisasi)}</div>
          <div class="lux-sub">Pagu: ${formatRupiah(spp.pagu)} • ${spp.jumlahSpp} dokumen</div>
          <div class="lux-bar-bg"><div class="lux-bar-fill" style="width:${spp.persen}%"></div></div>
        </div>
      </section>
    `;

    const chartHtml = `
      <section class="chart-card">
        <div class="chart-head">
          <h3>📊 Grafik Capaian Realisasi Bulanan (${esc(f.dana === 'SEMUA' ? 'Semua Dana' : f.dana.replace('_', ' '))})</h3>
          <div class="chart-legend">
            <span><i class="legend-dot" style="background:#0f766e"></i>Pengeluaran</span>
            <span><i class="legend-dot" style="background:#2563eb"></i>Penerimaan</span>
            <span><i class="legend-dot" style="background:#d97706"></i>Barang &amp; Jasa</span>
          </div>
        </div>
        <div class="bar-chart">${barsHtml}</div>
      </section>
    `;

    const makeDonutCard = ({ title, subtitle, pct, color, borderTop, centerTop, centerLabel, rows }) => {
      const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
      const r = 52;
      const circ = 2 * Math.PI * r;
      const offset = circ - (clamped / 100) * circ;
      return `
        <article class="donut-card" style="border-top:4px solid ${borderTop};">
          <div class="donut-title">${esc(title)}</div>
          <div class="donut-sub">${esc(subtitle)}</div>
          <div class="donut-svg-wrap">
            <svg class="donut-svg" viewBox="0 0 120 120">
              <circle cx="60" cy="60" r="${r}" fill="none" stroke="#e2e8f0" stroke-width="11" />
              <circle cx="60" cy="60" r="${r}" fill="none" stroke="${color}" stroke-width="11"
                stroke-linecap="round"
                stroke-dasharray="${circ.toFixed(2)}"
                stroke-dashoffset="${offset.toFixed(2)}" />
            </svg>
            <div class="donut-center">
              <strong>${esc(centerTop)}</strong>
              <span>${esc(centerLabel)}</span>
            </div>
          </div>
          <div class="donut-stats">
            ${rows.map(([k, v]) => `<div class="donut-stat-row"><span>${esc(k)}</span><strong>${esc(v)}</strong></div>`).join('')}
          </div>
        </article>
      `;
    };

    const bjPct = exp.pagu > 0 ? Math.min(100, Math.round((bj.bruto / exp.pagu) * 1000) / 10) : (bj.bruto > 0 ? 100 : 0);
    const donutHtml = `
      <section class="donut-grid">
        ${makeDonutCard({
          title: 'A • SPJ Bendahara Pengeluaran',
          subtitle: `Pagu vs Realisasi (${labelFilter})`,
          pct: exp.persen,
          color: '#0d9488',
          borderTop: '#0d9488',
          centerTop: `${exp.persen}%`,
          centerLabel: 'Realisasi',
          rows: [
            ['Anggaran / Pagu', formatRupiah(exp.pagu)],
            ['Realisasi', formatRupiah(exp.realisasi)],
            ['Sisa Pagu', formatRupiah(exp.sisa)],
          ],
        })}
        ${makeDonutCard({
          title: 'B • SPJ Bendahara Penerimaan',
          subtitle: 'Target vs Capaian Pendapatan',
          pct: rev.persen,
          color: '#2563eb',
          borderTop: '#2563eb',
          centerTop: `${rev.persen}%`,
          centerLabel: 'Capaian',
          rows: [
            ['Target Anggaran', formatRupiah(rev.target)],
            ['Realisasi', formatRupiah(rev.realisasi)],
            ['Setor STS', formatRupiah(rev.setorSts)],
          ],
        })}
        ${makeDonutCard({
          title: 'C • Belanja Barang & Jasa',
          subtitle: `${bj.jumlahSpj} Dokumen SPJ (${labelFilter})`,
          pct: bjPct,
          color: '#d97706',
          borderTop: '#d97706',
          centerTop: `${bjPct}%`,
          centerLabel: 'Serapan',
          rows: [
            ['Total Bruto', formatRupiah(bj.bruto)],
            ['Potongan Pajak', formatRupiah(bj.pajak)],
            ['Total Netto', formatRupiah(bj.netto)],
          ],
        })}
        ${makeDonutCard({
          title: 'D • SPP, SPM & SKPB BLUD',
          subtitle: `${spp.jumlahSpp} Dokumen Diajukan`,
          pct: spp.persen,
          color: '#7c3aed',
          borderTop: '#7c3aed',
          centerTop: `${spp.persen}%`,
          centerLabel: 'Realisasi',
          rows: [
            ['Pagu BLUD', formatRupiah(spp.pagu)],
            ['Dana SPD', formatRupiah(spp.spd)],
            ['Realisasi SPP', formatRupiah(spp.realisasi)],
          ],
        })}
      </section>
    `;

    const portalSidebar = `
      <aside class="mod-sidebar no-print">
        <div class="mod-sidebar-title">Navigasi Utama</div>
        <button class="mod-side-btn active" data-nav="portal">📊 Dashboard Utama</button>
        ${APPS.map((a) => `<button class="mod-side-btn" data-open-login="${esc(a.code)}">🔒 ${esc(a.badge)} • ${esc(a.title.replace(/^SPJ\s+/, ''))}</button>`).join('')}
        ${state.user?.isSuperAdmin
          ? `<button class="mod-side-btn" data-nav="admin">⚙ Pengaturan Admin</button>`
          : `<button class="mod-side-btn" data-open-login="PORTAL">⚙ Login Super Admin</button>`
        }
      </aside>
    `;

    return `
      <div class="container">
        ${renderTopbar(actions)}
        <div class="mod-layout">
          ${portalSidebar}
          <div class="mod-content">
            ${filterBar}
            ${heroHtml}
            ${kpiHtml}
            ${chartHtml}
            ${donutHtml}
            <p class="footer-note">Powered by <a href="https://byohtm.net" target="_blank" rel="noopener noreferrer" style="color:#0f766e;font-weight:700;text-decoration:none;">BYOH TM</a> • Cloudflare Workers + D1 • Auto-Deploy GitHub (Bujang39)</p>
          </div>
        </div>
      </div>
    `;
  }

  function renderLoginView() {
    const target = state.loginTarget;
    const isPortal = target === 'PORTAL';
    const meta = appMeta(target);
    return `
      <div class="auth-wrap">
        <div class="card">
          <div class="inline-actions" style="justify-content:space-between;margin-bottom:12px">
            <span class="app-badge">${esc(isPortal ? 'SUPER ADMIN' : meta.badge)}</span>
            <button class="btn btn-outline btn-sm" data-nav="portal">← Kembali ke Portal</button>
          </div>
          <h2>${isPortal ? 'Login Pengaturan Super Admin' : `Login ${esc(meta.title)}`}</h2>
          <p class="text-muted">${isPortal ? 'Khusus pemilik/super admin untuk mengatur akun login 4 aplikasi, master bersama, dan upload aset.' : 'Masukkan akun yang diberikan Super Admin untuk mengakses dashboard modul ini.'}</p>
          <form id="form-login" class="mt-12">
            <div class="field">
              <label>Username atau Email</label>
              <input name="identifier" required autocomplete="username" placeholder="Masukkan username / email" />
            </div>
            <div class="field">
              <label>Password</label>
              <input name="password" type="password" required autocomplete="current-password" placeholder="Masukkan password" />
            </div>
            <button type="submit" class="btn btn-primary" style="width:100%">Masuk</button>
          </form>
        </div>
      </div>
    `;
  }

  function renderDashboardView() {
    const meta = appMeta(state.activeAppCode);
    const summary = state.appSummary;
    const roleLabel = state.user?.isSuperAdmin ? 'SUPER ADMIN' : (summary?.role || 'VIEWER');
    const metricsHtml = (summary?.metrics || [])
      .map(
        (m) => `
          <div class="metric-card">
            <span>${esc(m.label)}</span>
            <strong>${m.type === 'currency' ? formatRupiah(m.value) : Number(m.value || 0).toLocaleString('id-ID')}</strong>
          </div>
        `
      )
      .join('');

    const actions = `
      <span class="pill pill-teal">${esc(roleLabel)}</span>
      ${state.user?.isSuperAdmin ? `<button class="btn btn-light btn-sm" data-nav="admin">Pengaturan</button>` : ''}
      <button class="btn btn-light btn-sm" data-nav="portal">Portal</button>
      <button class="btn btn-light btn-sm" data-action="logout">Keluar</button>
    `;

    const pejabatList = state.master?.pejabatList || [];
    const kpa = pejabatList.find((p) => p.role_key === 'KPA') || {};

    return `
      <div class="container">
        ${renderTopbar(actions)}
        <div class="card no-print">
          <div class="inline-actions" style="justify-content:space-between">
            <div>
              <span class="app-badge">${esc(meta.badge)}</span>
              <h2 class="mt-12" style="margin-bottom:4px">${esc(meta.title)}</h2>
              <p class="text-muted" style="margin:0">${esc(meta.desc)}</p>
            </div>
            <div style="text-align:right">
              <div class="text-muted">Login sebagai</div>
              <strong>${esc(state.user?.fullName || '')}</strong>
            </div>
          </div>
        </div>

        ${state.activeAppCode === 'PENGELUARAN'
          ? `<div id="modul-pengeluaran-root" class="mt-18"></div>`
          : state.activeAppCode === 'PENERIMAAN'
            ? `<div id="modul-penerimaan-root" class="mt-18"></div>`
            : state.activeAppCode === 'BARJAS'
              ? `<div id="modul-barjas-root" class="mt-18"></div>`
              : state.activeAppCode === 'SPP'
                ? `<div id="modul-spp-root" class="mt-18"></div>`
                : `<div class="metrics-grid mt-18">${metricsHtml || '<div class="metric-card"><span>Memuat ringkasan D1...</span><strong>...</strong></div>'}</div>
             <div class="card">
               <h3>Status Migrasi &amp; Master Bersama</h3>
               <div class="notice">
                 Dashboard ini sudah terhubung &amp; terkunci oleh sistem autentikasi <strong>Cloudflare D1 + Workers</strong>. Data instansi &amp; pejabat otomatis mengambil dari <strong>1 Master Bersama</strong> (contoh KPA: <strong>${esc(kpa.nama || '-')}</strong>).
               </div>
               <p class="text-muted">
                 Tahap selanjutnya: menghubungkan seluruh form transaksi, cetak F4/Kwitansi/SPP, serta impor data awal dari file <code>.xlsx</code> lama ke tabel D1 modul <strong>${esc(meta.code)}</strong>.
               </p>
             </div>`
        }
      </div>
    `;
  }

  function renderUserForm() {
    const u = state.editingUser;
    const isEdit = Boolean(u);
    const accessRows = APPS.map((app) => {
      const existing = u?.access?.find((a) => a.appCode === app.code) || { isEnabled: false, role: 'ADMIN' };
      return `
        <div class="access-row">
          <label style="display:flex;align-items:center;gap:8px;margin:0;cursor:pointer">
            <input type="checkbox" name="acc_enabled_${app.code}" ${existing.isEnabled ? 'checked' : ''} style="width:auto" />
            <span><strong>${esc(app.badge)}</strong> — ${esc(app.title)}</span>
          </label>
          <select name="acc_role_${app.code}" style="width:140px;padding:6px 8px">
            <option value="ADMIN" ${existing.role === 'ADMIN' ? 'selected' : ''}>ADMIN (Edit)</option>
            <option value="VIEWER" ${existing.role === 'VIEWER' ? 'selected' : ''}>VIEWER (Lihat)</option>
          </select>
        </div>
      `;
    }).join('');

    return `
      <div class="card">
        <div class="inline-actions" style="justify-content:space-between">
          <h3>${isEdit ? `Edit Akun: ${esc(u.username)}` : 'Tambah Akun User Baru'}</h3>
          ${isEdit ? `<button class="btn btn-outline btn-sm" data-action="cancel-edit-user">Batal Edit</button>` : ''}
        </div>
        <form id="form-user">
          <div class="form-grid">
            <div class="field">
              <label>Username</label>
              <input name="username" required value="${esc(u?.username || '')}" ${isEdit ? 'disabled' : ''} placeholder="mis. bendahara_keluar" />
            </div>
            <div class="field">
              <label>Nama Lengkap</label>
              <input name="fullName" required value="${esc(u?.fullName || '')}" placeholder="Nama operator / bendahara" />
            </div>
            <div class="field">
              <label>Email (opsional)</label>
              <input name="email" type="email" value="${esc(u?.email || '')}" placeholder="email@mensiku.go.id" />
            </div>
            <div class="field">
              <label>${isEdit ? 'Reset Password (kosongkan jika tidak diubah)' : 'Password (min. 6 karakter)'}</label>
              <input name="password" type="password" ${isEdit ? '' : 'required minlength="6"'} placeholder="${isEdit ? 'Isi hanya jika mau ganti' : 'Password login'}" />
            </div>
          </div>

          <div class="inline-actions" style="margin:8px 0 12px">
            <label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-size:13px">
              <input type="checkbox" name="isActive" ${u ? (u.isActive ? 'checked' : '') : 'checked'} style="width:auto" />
              Akun Aktif
            </label>
            <label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-size:13px">
              <input type="checkbox" name="isSuperAdmin" ${u?.isSuperAdmin ? 'checked' : ''} style="width:auto" />
              Jadikan Super Admin (akses semua aplikasi &amp; pengaturan)
            </label>
          </div>

          <div class="field">
            <label>Izin Akses Aplikasi (berlaku jika bukan Super Admin)</label>
            <div class="access-matrix">${accessRows}</div>
          </div>

          <button type="submit" class="btn btn-primary">${isEdit ? 'Simpan Perubahan Akun' : 'Simpan Akun Baru'}</button>
        </form>
      </div>
    `;
  }

  function renderAdminUsersTab() {
    const rows = state.users
      .map((u) => {
        const badges = u.isSuperAdmin
          ? `<span class="pill pill-teal">SEMUA MODUL (SUPER ADMIN)</span>`
          : (u.access || [])
              .filter((a) => a.isEnabled)
              .map((a) => `<span class="pill pill-amber">${esc(a.appCode)}: ${esc(a.role)}</span>`)
              .join(' ') || '<span class="text-muted">Belum ada akses</span>';

        return `
          <tr>
            <td><strong>${esc(u.username)}</strong><br><span class="text-muted">${esc(u.email || '-')}</span></td>
            <td>${esc(u.fullName)}</td>
            <td>${badges}</td>
            <td>${u.isActive ? '<span class="pill pill-green">AKTIF</span>' : '<span class="pill pill-red">NONAKTIF</span>'}</td>
            <td>
              <div class="inline-actions">
                <button class="btn btn-outline btn-sm" data-edit-user="${u.id}">Edit</button>
                ${u.id !== state.user?.id ? `<button class="btn btn-danger btn-sm" data-delete-user="${u.id}">Hapus</button>` : ''}
              </div>
            </td>
          </tr>
        `;
      })
      .join('');

    return `
      ${renderUserForm()}
      <div class="card">
        <h3>Daftar Akun Terdaftar (${state.users.length})</h3>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Username / Email</th>
                <th>Nama Lengkap</th>
                <th>Akses Aplikasi</th>
                <th>Status</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>${rows || '<tr><td colspan="5">Belum ada data user.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderAdminMasterTab() {
    const instansiList = state.master?.instansiList || [];
    const pejabatList = state.master?.pejabatList || [];

    const instansiFields = instansiList
      .map(
        (it) => `
          <div class="field">
            <label>${esc(it.label || it.key)}</label>
            <input name="inst_${esc(it.key)}" value="${esc(it.value)}" />
          </div>
        `
      )
      .join('');

    const pejabatRows = pejabatList
      .map(
        (p) => `
          <div class="card" style="box-shadow:none;background:var(--surface-alt);margin-top:12px;padding:16px">
            <strong style="font-size:13px;color:var(--primary)">${esc(p.role_key)}</strong>
            <div class="form-grid mt-12">
              <div class="field"><label>Jabatan</label><input name="pej_jab_${esc(p.role_key)}" value="${esc(p.jabatan)}" /></div>
              <div class="field"><label>Nama Lengkap</label><input name="pej_nama_${esc(p.role_key)}" value="${esc(p.nama)}" /></div>
              <div class="field"><label>Pangkat / Golongan</label><input name="pej_pkt_${esc(p.role_key)}" value="${esc(p.pangkat)}" /></div>
              <div class="field"><label>NIP</label><input name="pej_nip_${esc(p.role_key)}" value="${esc(p.nip)}" /></div>
              <div class="field"><label>Nomor SK</label><input name="pej_sk_${esc(p.role_key)}" value="${esc(p.nomor_sk)}" /></div>
              <div class="field"><label>Tanggal SK</label><input name="pej_tglsk_${esc(p.role_key)}" value="${esc(p.tgl_sk)}" placeholder="YYYY-MM-DD" /></div>
            </div>
          </div>
        `
      )
      .join('');

    return `
      <div class="card">
        <h3>Master Identitas Instansi (Berlaku untuk Ke-4 Aplikasi)</h3>
        <form id="form-instansi">
          <div class="form-grid">${instansiFields}</div>
          <button type="submit" class="btn btn-primary">Simpan Identitas Instansi</button>
        </form>
      </div>
      <div class="card">
        <h3>Master Pejabat Penandatangan (Berlaku untuk Ke-4 Aplikasi)</h3>
        <form id="form-pejabat">
          ${pejabatRows}
          <button type="submit" class="btn btn-primary mt-18">Simpan Data Pejabat</button>
        </form>
      </div>
    `;
  }

  function renderAdminAssetsTab() {
    const assets = state.master?.assets || {};
    const boxes = ASSET_DEFS.map((def) => {
      const existing = assets[def.key];
      const preview = existing
        ? `<img src="${esc(existing.dataUrl)}" alt="${esc(def.label)}" />`
        : `<span class="text-muted">Belum ada gambar</span>`;
      const meta = existing
        ? `<span class="text-muted">Ukuran: ${Math.round((existing.sizeBytes || 0) / 1024)} KB • oleh ${esc(existing.updatedBy || '-')}</span>`
        : `<span class="text-muted">PNG/JPG/WebP (otomatis dikompres)</span>`;

      return `
        <div class="asset-box">
          <strong>${esc(def.label)}</strong>
          <div class="asset-preview">${preview}</div>
          ${meta}
          <input type="file" accept="image/png,image/jpeg,image/webp" data-upload-asset="${esc(def.key)}" data-asset-label="${esc(def.label)}" />
          ${existing ? `<button class="btn btn-danger btn-sm" data-delete-asset="${esc(def.key)}">Hapus Gambar</button>` : ''}
        </div>
      `;
    }).join('');

    return `
      <div class="card">
        <h3>Upload Logo, Cap &amp; Tanda Tangan (Gratis — Tanpa R2 &amp; Tanpa Google Drive)</h3>
        <p class="text-muted">Pilih gambar langsung dari perangkat Anda. Gambar otomatis di-resize &amp; dikompresi di browser lalu disimpan ke database Cloudflare D1 sehingga dipakai otomatis oleh seluruh kop laporan di 4 aplikasi.</p>
        <div class="asset-grid mt-12">${boxes}</div>
      </div>
    `;
  }

  function renderAdminLogsTab() {
    const rows = state.auditLogs
      .map(
        (l) => `
          <tr>
            <td style="white-space:nowrap">${esc(l.created_at)}</td>
            <td><strong>${esc(l.username)}</strong></td>
            <td><span class="pill pill-teal">${esc(l.app_code)}</span></td>
            <td>${esc(l.action)}</td>
            <td>${esc(l.detail || '')}</td>
          </tr>
        `
      )
      .join('');

    return `
      <div class="card">
        <h3>Audit Log Aktivitas (200 Terbaru)</h3>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Waktu (UTC)</th>
                <th>User</th>
                <th>Aplikasi</th>
                <th>Aksi</th>
                <th>Detail</th>
              </tr>
            </thead>
            <tbody>${rows || '<tr><td colspan="5">Belum ada aktivitas tercatat.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderAdminView() {
    const actions = `
      <button class="btn btn-light btn-sm" data-nav="portal">Lihat Portal 4 Aplikasi</button>
      <button class="btn btn-light btn-sm" data-action="logout">Keluar</button>
    `;

    const tabBtns = [
      { id: 'users', label: '👥 Akun & Akses Login' },
      { id: 'master', label: '🏛 Master Instansi & Pejabat' },
      { id: 'assets', label: '🖼 Upload Logo, Cap & TTD' },
      { id: 'logs', label: '📜 Audit Log' },
    ]
      .map(
        (t) => `<button class="mod-side-btn ${state.adminTab === t.id ? 'active' : ''}" data-admin-tab="${t.id}">${t.label}</button>`
      )
      .join('');

    let body = '';
    if (state.adminTab === 'users') body = renderAdminUsersTab();
    else if (state.adminTab === 'master') body = renderAdminMasterTab();
    else if (state.adminTab === 'assets') body = renderAdminAssetsTab();
    else body = renderAdminLogsTab();

    return `
      <div class="container">
        ${renderTopbar(actions)}
        <div class="mod-layout">
          <aside class="mod-sidebar no-print">
            <div class="mod-sidebar-title">Pengaturan Super Admin</div>
            ${tabBtns}
            <button class="mod-side-btn" data-nav="portal">← Dashboard Utama</button>
          </aside>
          <div class="mod-content">
            ${body}
          </div>
        </div>
      </div>
    `;
  }

  function render() {
    const root = el('app');
    if (state.view === 'setup') root.innerHTML = renderSetupView();
    else if (state.view === 'login') root.innerHTML = renderLoginView();
    else if (state.view === 'dashboard') root.innerHTML = renderDashboardView();
    else if (state.view === 'admin') root.innerHTML = renderAdminView();
    else root.innerHTML = renderPortalView();

    bindEvents();

    if (state.view === 'dashboard' && state.activeAppCode === 'PENGELUARAN') {
      const mountEl = el('modul-pengeluaran-root');
      if (mountEl && window.SPJ_MODUL_A) {
        window.SPJ_MODUL_A.mount(mountEl, { toast });
      }
    } else if (state.view === 'dashboard' && state.activeAppCode === 'PENERIMAAN') {
      const mountEl = el('modul-penerimaan-root');
      if (mountEl && window.SPJ_MODUL_B) {
        window.SPJ_MODUL_B.mount(mountEl, { toast });
      }
    } else if (state.view === 'dashboard' && state.activeAppCode === 'BARJAS') {
      const mountEl = el('modul-barjas-root');
      if (mountEl && window.SPJ_MODUL_C) {
        window.SPJ_MODUL_C.mount(mountEl, { toast });
      }
    } else if (state.view === 'dashboard' && state.activeAppCode === 'SPP') {
      const mountEl = el('modul-spp-root');
      if (mountEl && window.SPJ_MODUL_D) {
        window.SPJ_MODUL_D.mount(mountEl, { toast });
      }
    }
  }

  function bindEvents() {
    document.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.view = btn.dataset.nav;
        if (state.view === 'admin') {
          openAdminPanel();
        } else {
          render();
          if (state.view === 'portal') loadPortalOverview();
        }
      });
    });

    document.querySelectorAll('[data-ov-dana]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.overviewFilter.dana = btn.dataset.ovDana;
        loadPortalOverview();
      });
    });

    const ovYear = el('ov-year-select');
    if (ovYear) {
      ovYear.addEventListener('change', () => {
        state.overviewFilter.tahun = String(ovYear.value || '');
        loadPortalOverview();
      });
    }

    const ovMonth = el('ov-month-select');
    if (ovMonth) {
      ovMonth.addEventListener('change', () => {
        state.overviewFilter.bulan = Number(ovMonth.value) || 0;
        loadPortalOverview();
      });
    }

    document.querySelectorAll('[data-open-login]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.loginTarget = btn.dataset.openLogin;
        state.view = 'login';
        render();
      });
    });

    document.querySelectorAll('[data-action="logout"]').forEach((btn) => {
      btn.addEventListener('click', doLogout);
    });

    document.querySelectorAll('[data-admin-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.adminTab = btn.dataset.adminTab;
        render();
      });
    });

    document.querySelectorAll('[data-edit-user]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.editUser);
        state.editingUser = state.users.find((u) => u.id === id) || null;
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    const cancelEdit = document.querySelector('[data-action="cancel-edit-user"]');
    if (cancelEdit) {
      cancelEdit.addEventListener('click', () => {
        state.editingUser = null;
        render();
      });
    }

    document.querySelectorAll('[data-delete-user]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.deleteUser);
        if (!confirm('Hapus akun user ini?')) return;
        try {
          await window.SPJ_API.del(`/api/admin/users/${id}`);
          toast('Akun berhasil dihapus.', 'success');
          if (state.editingUser?.id === id) state.editingUser = null;
          await openAdminPanel('users');
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });

    // Upload aset
    document.querySelectorAll('[data-upload-asset]').forEach((input) => {
      input.addEventListener('change', async () => {
        const file = input.files?.[0];
        if (!file) return;
        const assetKey = input.dataset.uploadAsset;
        const label = input.dataset.assetLabel;
        try {
          toast(`Mengompresi & mengupload ${label}...`);
          const { dataUrl, sizeBytes } = await compressImageToDataUrl(file);
          await window.SPJ_API.post(`/api/admin/assets/${assetKey}`, { dataUrl, label, sizeBytes });
          toast(`${label} berhasil disimpan.`, 'success');
          await openAdminPanel('assets');
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });

    document.querySelectorAll('[data-delete-asset]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const assetKey = btn.dataset.deleteAsset;
        if (!confirm('Hapus gambar ini?')) return;
        try {
          await window.SPJ_API.del(`/api/admin/assets/${assetKey}`);
          toast('Gambar berhasil dihapus.', 'success');
          await openAdminPanel('assets');
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });

    // Setup Form
    const formSetup = el('form-setup');
    if (formSetup) {
      formSetup.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(formSetup);
        try {
          const res = await window.SPJ_API.post('/api/setup/bootstrap', {
            fullName: fd.get('fullName'),
            username: fd.get('username'),
            email: fd.get('email'),
            password: fd.get('password'),
          });
          window.SPJ_API.setToken(res.token);
          state.user = res.user;
          state.portal.needsSetup = false;
          toast('Akun Super Admin berhasil dibuat!', 'success');
          await openAdminPanel('users');
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    }

    // Login Form
    const formLogin = el('form-login');
    if (formLogin) {
      formLogin.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(formLogin);
        try {
          const res = await window.SPJ_API.post('/api/auth/login', {
            identifier: fd.get('identifier'),
            password: fd.get('password'),
            appCode: state.loginTarget,
          });
          window.SPJ_API.setToken(res.token);
          state.user = res.user;
          toast('Login berhasil!', 'success');
          if (state.loginTarget === 'PORTAL') {
            await openAdminPanel('users');
          } else {
            await openDashboard(state.loginTarget);
          }
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    }

    // Save User Form
    const formUser = el('form-user');
    if (formUser) {
      formUser.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(formUser);
        const access = APPS.map((app) => ({
          appCode: app.code,
          isEnabled: fd.get(`acc_enabled_${app.code}`) === 'on',
          role: String(fd.get(`acc_role_${app.code}`) || 'VIEWER'),
        }));
        const payload = {
          username: fd.get('username'),
          fullName: fd.get('fullName'),
          email: fd.get('email'),
          password: fd.get('password'),
          isActive: fd.get('isActive') === 'on',
          isSuperAdmin: fd.get('isSuperAdmin') === 'on',
          access,
        };
        try {
          if (state.editingUser) {
            await window.SPJ_API.put(`/api/admin/users/${state.editingUser.id}`, payload);
            toast('Perubahan akun berhasil disimpan.', 'success');
          } else {
            await window.SPJ_API.post('/api/admin/users', payload);
            toast('Akun baru berhasil dibuat.', 'success');
          }
          state.editingUser = null;
          await openAdminPanel('users');
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    }

    // Save Master Instansi
    const formInstansi = el('form-instansi');
    if (formInstansi) {
      formInstansi.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(formInstansi);
        const items = (state.master?.instansiList || []).map((it) => ({
          key: it.key,
          value: String(fd.get(`inst_${it.key}`) ?? ''),
        }));
        try {
          await window.SPJ_API.put('/api/admin/master/instansi', { items });
          toast('Master Instansi bersama berhasil diperbarui.', 'success');
          await openAdminPanel('master');
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    }

    // Save Master Pejabat
    const formPejabat = el('form-pejabat');
    if (formPejabat) {
      formPejabat.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(formPejabat);
        const items = (state.master?.pejabatList || []).map((p) => ({
          role_key: p.role_key,
          jabatan: String(fd.get(`pej_jab_${p.role_key}`) ?? ''),
          nama: String(fd.get(`pej_nama_${p.role_key}`) ?? ''),
          pangkat: String(fd.get(`pej_pkt_${p.role_key}`) ?? ''),
          nip: String(fd.get(`pej_nip_${p.role_key}`) ?? '-'),
          nomor_sk: String(fd.get(`pej_sk_${p.role_key}`) ?? '-'),
          tgl_sk: String(fd.get(`pej_tglsk_${p.role_key}`) ?? ''),
        }));
        try {
          await window.SPJ_API.put('/api/admin/master/pejabat', { items });
          toast('Master Pejabat bersama berhasil diperbarui.', 'success');
          await openAdminPanel('master');
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    }
  }

  bootstrap();
})();
