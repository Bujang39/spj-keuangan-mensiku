/**
 * Modul B: SPJ Bendahara Penerimaan & Kasir Harian
 * - Navigasi Sidebar Kiri modern (responsif di HP)
 * - Auto-sync transaksi kasir ke BKU/STS
 * - Tambah, EDIT, Hapus, & CETAK Kwitansi Retribusi (210mm x 105mm)
 *   dengan Kop Puskesmas + Logo Pemkab Sintang (kiri) & Logo Puskesmas (kanan)
 */
(function () {
  const BULAN_INDO = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];
  const ROMAWI = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

  let mState = {
    data: null,
    activeTab: 'kasir', // kasir | bku | master | print
    isAdmin: false,
    docType: 'BKU',
    editingKasir: null,
    printKwitansiItem: null,
    toast: () => {},
  };

  const esc = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const fmtRp = (n) => 'Rp ' + Number(n || 0).toLocaleString('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const fmtNum = (n) => Number(n || 0).toLocaleString('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

  function fmtTglIndo(iso) {
    const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return iso || '-';
    return `${parseInt(m[3], 10)} ${BULAN_INDO[parseInt(m[2], 10) - 1]} ${m[1]}`;
  }

  function terbilang(nilai) {
    let n = Math.floor(Math.abs(Number(nilai) || 0));
    if (n === 0) return 'Nol';
    const h = ['', 'Satu', 'Dua', 'Tiga', 'Empat', 'Lima', 'Enam', 'Tujuh', 'Delapan', 'Sembilan', 'Sepuluh', 'Sebelas'];
    if (n < 12) return h[n];
    if (n < 20) return `${h[n - 10]} Belas`;
    if (n < 100) return `${h[Math.floor(n / 10)]} Puluh${n % 10 ? ' ' + h[n % 10] : ''}`;
    if (n < 200) return `Seratus${n - 100 ? ' ' + terbilang(n - 100) : ''}`;
    if (n < 1000) return `${h[Math.floor(n / 100)]} Ratus${n % 100 ? ' ' + terbilang(n % 100) : ''}`;
    if (n < 2000) return `Seribu${n - 1000 ? ' ' + terbilang(n - 1000) : ''}`;
    if (n < 1000000) return `${terbilang(Math.floor(n / 1000))} Ribu${n % 1000 ? ' ' + terbilang(n % 1000) : ''}`;
    if (n < 1000000000) return `${terbilang(Math.floor(n / 1000000))} Juta${n % 1000000 ? ' ' + terbilang(n % 1000000) : ''}`;
    return `${terbilang(Math.floor(n / 1000000000))} Milyar${n % 1000000000 ? ' ' + terbilang(n % 1000000000) : ''}`;
  }

  async function fetchData(bulan = '') {
    const targetBulan = bulan || mState.data?.activeMonth || '';
    const qs = targetBulan ? `?bulan=${encodeURIComponent(targetBulan)}` : '';
    const res = await window.SPJ_API.get(`/api/apps/PENERIMAAN/data${qs}`);
    mState.data = res;
    mState.isAdmin = res.role === 'ADMIN';
    return res;
  }

  function renderKopHtml(m) {
    const a = m.assets || {};
    const left = a.logoPemkab ? `<img src="${esc(a.logoPemkab)}" alt="Logo Pemkab">` : `<div class="logo-fallback">LOGO<br>SINTANG</div>`;
    const right = a.logoPuskesmas ? `<img src="${esc(a.logoPuskesmas)}" alt="Logo PKM">` : `<div class="logo-fallback">LOGO<br>PKM</div>`;
    return `
      <div class="kop-box">
        <div class="logo-slot">${left}</div>
        <div class="kop-text">
          <div class="l1">${esc(m.pemda)}</div>
          <div class="l2">${esc(m.dinas)} KABUPATEN SINTANG</div>
          <div class="l3">${esc(m.puskesmas)}</div>
          <div class="l4">${esc(m.alamat || '')}</div>
        </div>
        <div class="logo-slot">${right}</div>
      </div>
    `;
  }

  function buildKwitansiPaperHtml(item) {
    const m = mState.data?.meta || {};
    const a = m.assets || {};
    const leftLogo = a.logoPemkab
      ? `<img class="kw-logo" src="${esc(a.logoPemkab)}" alt="Logo Sintang">`
      : `<div class="kw-logo-empty">LOGO<br>SINTANG</div>`;
    const rightLogo = a.logoPuskesmas
      ? `<img class="kw-logo" src="${esc(a.logoPuskesmas)}" alt="Logo Puskesmas">`
      : `<div class="kw-logo-empty">LOGO<br>PKM</div>`;
    const cap = a.capKapus ? `<img src="${esc(a.capKapus)}" style="max-height:46px;opacity:0.85;margin-right:-16px;" alt="Cap">` : '';
    const ttd = a.ttdBendahara ? `<img src="${esc(a.ttdBendahara)}" alt="TTD">` : '';
    const noKw = item.noKuitansi || item.idTransaksi;
    const rincian = [item.kodePoli, item.tindakanTambahan && item.tindakanTambahan !== '-' ? item.tindakanTambahan : '']
      .filter(Boolean)
      .join(', ');
    const untukPembayaran = `Retribusi Pelayanan Kesehatan (${item.unitLayanan}${rincian ? ' • ' + rincian : ''})${item.keterangan ? ' — ' + item.keterangan : ''}`;

    return `
      <div class="kw-paper">
        <div class="kw-kop">
          ${leftLogo}
          <div class="kw-kop-text">
            <div class="t1">${esc(m.pemda || 'PEMERINTAH KABUPATEN SINTANG')}</div>
            <div class="t2">${esc(m.dinas || 'DINAS KESEHATAN')}</div>
            <div class="t3">${esc(m.puskesmas || 'UPTD PUSKESMAS MENSIKU')}</div>
            <div class="t4">${esc(m.alamat || 'Jl. Lintas Sintang - Ketungau Kec. Binjai Hulu, Kab. Sintang')}</div>
          </div>
          ${rightLogo}
        </div>
        <div class="kw-title-row">
          <div class="kw-title">KWITANSI RETRIBUSI PELAYANAN</div>
          <div style="font-size:8.5pt;"><b>No. :</b> ${esc(noKw)}</div>
        </div>
        <table class="kw-table">
          <tr><td style="width:155px;">Sudah Terima Dari</td><td style="width:10px;">:</td><td><b>${esc(item.namaPasien || '-')}</b>${item.alamat ? ` &nbsp; (${esc(item.alamat)})` : ''}</td></tr>
          <tr><td>Uang Sejumlah</td><td>:</td><td><b><i># ${esc(terbilang(item.totalBayar))} Rupiah #</i></b></td></tr>
          <tr><td>Untuk Pembayaran</td><td>:</td><td>${esc(untukPembayaran)}</td></tr>
          <tr><td>Metode Pembayaran</td><td>:</td><td>${esc(item.metodeBayar || 'TUNAI')}</td></tr>
        </table>
        <div class="kw-sign-row">
          <div>
            <div class="kw-amount-box">Rp ${fmtNum(item.totalBayar)},-</div>
          </div>
          <div class="kw-sign-box">
            <div>${esc(m.kotaTtd || 'Binjai Hulu')}, ${esc(fmtTglIndo(item.tanggal))}</div>
            <div>Bendahara Penerimaan Pembantu</div>
            <div class="kw-sign-img-wrap">${cap}${ttd}</div>
            <div><b><u>${esc(m.bendahara?.nama || '-')}</u></b></div>
            <div style="font-size:7.6pt;">NIP. ${esc(m.bendahara?.nip || '-')}</div>
          </div>
        </div>
      </div>
    `;
  }

  function printKwitansi(item) {
    let portal = document.getElementById('kw-print-portal');
    if (!portal) {
      portal = document.createElement('div');
      portal.id = 'kw-print-portal';
      document.body.appendChild(portal);
    }
    portal.innerHTML = buildKwitansiPaperHtml(item);
    portal.style.display = 'block';

    let pageStyle = document.getElementById('spj-dynamic-page-style');
    if (!pageStyle) {
      pageStyle = document.createElement('style');
      pageStyle.id = 'spj-dynamic-page-style';
      document.head.appendChild(pageStyle);
    }
    pageStyle.textContent = `@media print { @page { size: 215mm 110mm; margin: 3mm; } }`;

    document.body.classList.add('printing-kwitansi');
    window.print();
    setTimeout(() => {
      document.body.classList.remove('printing-kwitansi');
      portal.style.display = 'none';
    }, 300);
  }

  function renderTtd(m, tglCetak) {
    const a = m.assets || {};
    const cap = a.capKapus ? `<img src="${esc(a.capKapus)}" class="ttd-cap-img" alt="Cap">` : '';
    const ttdKpa = a.ttdKapus ? `<img src="${esc(a.ttdKapus)}" class="ttd-overlay-img" alt="TTD KPA">` : '';
    const ttdBend = a.ttdBendahara ? `<img src="${esc(a.ttdBendahara)}" class="ttd-overlay-img" alt="TTD Bendahara">` : '';
    return `
      <div class="ttd-grid">
        <div class="ttd-col">
          <div>Mengetahui,</div>
          <div><b>Kepala ${esc(m.puskesmas)}</b></div>
          <div class="ttd-sign-space">${cap}${ttdKpa}</div>
          <div><b><u>${esc(m.kpa?.nama || '-')}</u></b></div>
          <div>${esc(m.kpa?.pangkat || '')}</div>
          <div>NIP. ${esc(m.kpa?.nip || '-')}</div>
        </div>
        <div class="ttd-col">
          <div>${esc(m.kotaTtd)}, ${esc(fmtTglIndo(tglCetak))}</div>
          <div><b>Bendahara Penerimaan Pembantu</b></div>
          <div class="ttd-sign-space">${ttdBend}</div>
          <div><b><u>${esc(m.bendahara?.nama || '-')}</u></b></div>
          <div>${esc(m.bendahara?.pangkat || '')}</div>
          <div>NIP. ${esc(m.bendahara?.nip || '-')}</div>
        </div>
      </div>
    `;
  }

  function buildPrintHtml(docType, noSurat, tglCetak) {
    const d = mState.data;
    const m = d.meta;
    const [yr, mo] = d.activeMonth.split('-');
    const namaBulan = BULAN_INDO[parseInt(mo, 10) - 1] || mo;
    const romawi = ROMAWI[parseInt(mo, 10) - 1] || '';

    if (docType === 'PENGANTAR') {
      return `
        ${renderKopHtml(m)}
        <div style="display:flex;justify-content:flex-end;margin-bottom:12px;">
          <div style="width:48%;">
            <div>${esc(m.kotaTtd)}, ${esc(fmtTglIndo(tglCetak))}</div>
            <div style="margin-top:6px;">Kepada Yth. ${esc(m.tujuanSurat)}</div>
            <div>di - <b>${esc(m.kotaTujuan)}</b></div>
          </div>
        </div>
        <div style="text-align:center;margin:16px 0;">
          <div style="font-weight:800;text-decoration:underline;font-size:11pt;">SURAT PENGANTAR</div>
          <div>Nomor : ${esc(m.kodeSurat)}/${esc(noSurat)}/${esc(m.kodeInstansi)}/${romawi}/${yr}</div>
        </div>
        <table class="doc-table">
          <thead><tr><th style="width:40px;">No</th><th>Jenis Laporan</th><th style="width:100px;">Banyaknya</th><th style="width:160px;">Keterangan</th></tr></thead>
          <tbody>
            <tr>
              <td class="center">1</td>
              <td>Laporan SPJ Penerimaan ${esc(m.puskesmas)} Bulan ${namaBulan} ${yr} (BKU, SPJ Fungsional, LRA, Register Penutupan Kas, STS).</td>
              <td class="center">1 (Satu) Berkas</td>
              <td>Disampaikan dengan hormat untuk dipergunakan sebagaimana mestinya.</td>
            </tr>
          </tbody>
        </table>
        ${renderTtd(m, tglCetak)}
      `;
    }

    if (docType === 'BKU') {
      const rows = d.bkuList.length
        ? d.bkuList.map((b, i) => `
            <tr>
              <td class="center">${i + 1}</td>
              <td class="center">${esc(fmtTglIndo(b.tanggal))}</td>
              <td>${esc(b.kodeRekening || '-')}</td>
              <td>${esc(b.uraian)}</td>
              <td class="num">${b.penerimaan ? fmtNum(b.penerimaan) : '-'}</td>
              <td class="num">${b.pengeluaran ? fmtNum(b.pengeluaran) : '-'}</td>
              <td class="num">${fmtNum(b.saldoBerjalan)}</td>
            </tr>`).join('')
        : '<tr><td colspan="7" class="center">Belum ada transaksi BKU bulan ini.</td></tr>';

      return `
        ${renderKopHtml(m)}
        <div style="text-align:center;font-weight:800;font-size:10.5pt;margin-bottom:8px;">BUKU KAS UMUM PENERIMAAN — ${namaBulan.toUpperCase()} ${yr}</div>
        <table class="doc-table">
          <thead><tr><th>No</th><th>Tanggal</th><th>Kode Rek</th><th>Uraian</th><th>Penerimaan (Rp)</th><th>Setor STS (Rp)</th><th>Saldo (Rp)</th></tr></thead>
          <tbody>
            ${rows}
            <tr class="row-subtotal">
              <td colspan="4" class="center"><b>JUMLAH BULAN INI</b></td>
              <td class="num"><b>${fmtNum(d.summary.totalMasukBulan)}</b></td>
              <td class="num"><b>${fmtNum(d.summary.totalSetorStsBulan)}</b></td>
              <td class="num"><b>${fmtNum(d.summary.saldoKasBulan)}</b></td>
            </tr>
          </tbody>
        </table>
        ${renderTtd(m, tglCetak)}
      `;
    }

    if (docType === 'STS_RETRIBUSI') {
      const rows = d.bkuList.filter((b) => b.penerimaan > 0);
      const tbody = rows.length
        ? rows.map((r, i) => `<tr><td class="center">${i + 1}</td><td>${esc(r.kodeRekening)}</td><td>${esc(r.uraian)}</td><td class="num">${fmtNum(r.penerimaan)}</td></tr>`).join('')
        : '<tr><td colspan="4" class="center">Belum ada penerimaan bulan ini.</td></tr>';
      return `
        ${renderKopHtml(m)}
        <div style="text-align:center;font-weight:800;font-size:11pt;margin-bottom:10px;">SURAT TANDA SETORAN (STS)</div>
        <p style="font-size:9pt;">Harap diterima uang sebesar <b>${fmtRp(d.summary.totalMasukBulan)}</b> pada bulan ${namaBulan} ${yr} dengan rincian:</p>
        <table class="doc-table">
          <thead><tr><th>No</th><th>Kode Rekening</th><th>Uraian Penerimaan</th><th>Jumlah (Rp)</th></tr></thead>
          <tbody>${tbody}<tr class="row-subtotal"><td colspan="3" class="center"><b>TOTAL</b></td><td class="num"><b>${fmtNum(d.summary.totalMasukBulan)}</b></td></tr></tbody>
        </table>
        ${renderTtd(m, tglCetak)}
      `;
    }

    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Ags', 'Sep', 'Okt', 'Nov', 'Des'];
    let totPagu = 0, totReal = 0;
    const totM = Array(12).fill(0);
    const rows = d.rekeningList.map((r) => {
      const perM = Array(12).fill(0);
      d.allBku.forEach((b) => {
        if (b.penerimaan > 0 && b.tanggal.startsWith(yr) && (b.kodeObjek === r.kodeObjek || b.kodeRekening === r.kodeRekening)) {
          const mi = parseInt(b.tanggal.slice(5, 7), 10) - 1;
          if (mi >= 0 && mi < 12) perM[mi] += b.penerimaan;
        }
      });
      const real = perM.reduce((s, v, i) => { totM[i] += v; return s + v; }, 0);
      totPagu += r.paguTarget;
      totReal += real;
      const pct = r.paguTarget > 0 ? ((real / r.paguTarget) * 100).toFixed(1) : '0.0';
      return `<tr><td>${esc(r.kodeObjek)}</td><td>${esc(r.kodeRekening)}</td><td>${esc(r.uraian)}</td><td class="num">${fmtNum(r.paguTarget)}</td>${perM.map((v) => `<td class="num">${v ? fmtNum(v) : '-'}</td>`).join('')}<td class="num"><b>${fmtNum(real)}</b></td><td class="center">${pct}%</td></tr>`;
    }).join('');
    const totPct = totPagu > 0 ? ((totReal / totPagu) * 100).toFixed(1) : '0.0';
    return `
      <div style="text-align:center;font-weight:800;font-size:10.5pt;">${esc(m.pemda)} — ${esc(m.puskesmas)}</div>
      <div style="text-align:center;font-weight:800;font-size:9.5pt;margin-bottom:8px;">${esc(docType.replace('_', ' '))} — TAHUN ANGGARAN ${yr}</div>
      <table class="doc-table rekap-12">
        <thead>
          <tr><th rowspan="2">Obj</th><th rowspan="2">Kode Rek</th><th rowspan="2">Uraian</th><th rowspan="2">Target</th><th colspan="12">Realisasi Per Bulan</th><th rowspan="2">Total</th><th rowspan="2">%</th></tr>
          <tr>${months.map((mn) => `<th>${mn}</th>`).join('')}</tr>
        </thead>
        <tbody>
          ${rows || '<tr><td colspan="18" class="center">Belum ada master rekening pagu.</td></tr>'}
          <tr class="row-subtotal"><td colspan="3" class="center"><b>JUMLAH</b></td><td class="num"><b>${fmtNum(totPagu)}</b></td>${totM.map((v) => `<td class="num"><b>${v ? fmtNum(v) : '-'}</b></td>`).join('')}<td class="num"><b>${fmtNum(totReal)}</b></td><td class="center"><b>${totPct}%</b></td></tr>
        </tbody>
      </table>
      ${renderTtd(m, tglCetak)}
    `;
  }

  function renderUI(container) {
    const d = mState.data;
    if (!d) {
      container.innerHTML = `<div class="card"><p class="text-muted">Memuat data Modul B (SPJ Bendahara Penerimaan)...</p></div>`;
      return;
    }

    const isAdmin = mState.isAdmin;
    const ek = mState.editingKasir;
    const defaultDate = ek?.tanggal || `${d.activeMonth}-15`;
    const metodeOpts = d.metodeList.map((m) => `<option value="${esc(m.kodeMetode)}" ${ek?.metodeBayar === m.kodeMetode ? 'selected' : ''}>${esc(m.namaMetode)}</option>`).join('');
    const tarifOpts = `<option value="">-- Pilih Tindakan (Opsional) --</option>` + d.tarifList.map((t) => `<option value="${esc(t.kodeSingkat)}" data-tarif="${t.totalTarif}" ${ek?.kodePoli === t.kodeSingkat ? 'selected' : ''}>${esc(t.kodeSingkat)} — ${esc(t.namaPelayanan)} (${fmtRp(t.totalTarif)})</option>`).join('');

    const kasirRows = d.kasirList.length
      ? d.kasirList.map((k) => `
          <tr>
            <td style="white-space:nowrap">${esc(fmtTglIndo(k.tanggal))}</td>
            <td><strong>${esc(k.namaPasien || '-')}</strong><br><span class="text-muted">${esc(k.noKuitansi || k.idTransaksi)}</span></td>
            <td><span class="pill pill-teal">${esc(k.unitLayanan)}</span> ${esc(k.kodePoli)}</td>
            <td><span class="pill pill-amber">${esc(k.metodeBayar)}</span></td>
            <td class="num"><strong>${fmtRp(k.totalBayar)}</strong></td>
            <td>
              <div class="inline-actions">
                <button class="btn btn-primary btn-sm" data-rev-print-kw="${esc(k.idTransaksi)}">🖨 Kwitansi</button>
                ${isAdmin ? `<button class="btn btn-outline btn-sm" data-rev-edit-kasir="${esc(k.idTransaksi)}">✏ Edit</button>` : ''}
                ${isAdmin ? `<button class="btn btn-danger btn-sm" data-rev-del-kasir="${esc(k.idTransaksi)}">Hapus</button>` : ''}
              </div>
            </td>
          </tr>`).join('')
      : `<tr><td colspan="6" class="center text-muted">Belum ada transaksi kasir bulan ini.</td></tr>`;

    const bkuRows = d.bkuList.length
      ? d.bkuList.map((b, i) => `
          <tr>
            <td class="center">${i + 1}</td>
            <td style="white-space:nowrap">${esc(fmtTglIndo(b.tanggal))}</td>
            <td><span class="pill ${b.sumberInput === 'AUTO_KASIR' ? 'pill-teal' : b.jenisTransaksi === 'PENGELUARAN' ? 'pill-amber' : 'pill-green'}">${esc(b.sumberInput)}</span></td>
            <td>${esc(b.kodeRekening || '-')}<br><span class="text-muted">${esc(b.noStsBukti)}</span></td>
            <td>${esc(b.uraian)}</td>
            <td class="num">${b.penerimaan ? fmtRp(b.penerimaan) : '-'}</td>
            <td class="num">${b.pengeluaran ? fmtRp(b.pengeluaran) : '-'}</td>
            <td class="num"><strong>${fmtRp(b.saldoBerjalan)}</strong></td>
            ${isAdmin ? `<td>${b.sumberInput !== 'AUTO_KASIR' ? `<button class="btn btn-danger btn-sm" data-rev-del-bku="${b.id}">Hapus</button>` : '<span class="text-muted">Auto</span>'}</td>` : ''}
          </tr>`).join('')
      : `<tr><td colspan="${isAdmin ? 9 : 8}" class="center text-muted">Belum ada baris BKU/STS bulan ini.</td></tr>`;

    const rekRows = d.rekeningList.map((r) => `
      <tr><td><strong>${esc(r.kodeObjek)}</strong></td><td>${esc(r.kodeRekening)}</td><td>${esc(r.uraian)}</td><td>${esc(r.unitLayanan)}</td><td class="num">${fmtRp(r.paguTarget)}</td></tr>`).join('');
    const tarifRows = d.tarifList.map((t) => `
      <tr><td><strong>${esc(t.kodeTindakan)}</strong></td><td>${esc(t.kodeSingkat)}</td><td>${esc(t.namaPelayanan)}</td><td class="num">${fmtRp(t.totalTarif)}</td></tr>`).join('');

    const isLandscape = ['SPJ', 'LRA', 'TARGET_PENDAPATAN'].includes(mState.docType);
    const tglCetakDefault = `${d.activeMonth}-28`;

    const kwModal = mState.printKwitansiItem ? `
      <div class="kw-modal-backdrop no-print" id="kw-modal-bg">
        <div class="kw-modal-box">
          <div class="kw-modal-head">
            <h3 style="margin:0;">Pratinjau Kwitansi Retribusi (210 × 105 mm)</h3>
            <div class="inline-actions kw-modal-actions">
              <button class="btn btn-primary btn-sm" id="kw-btn-do-print">🖨 Cetak Kwitansi</button>
              <button class="btn btn-outline btn-sm" id="kw-btn-close">Tutup</button>
            </div>
          </div>
          <div class="kw-preview-wrap">${buildKwitansiPaperHtml(mState.printKwitansiItem)}</div>
        </div>
      </div>
    ` : '';

    container.innerHTML = `
      <div class="mod-layout">
        <aside class="mod-sidebar no-print">
          <div class="mod-sidebar-title">Menu SPJ Penerimaan</div>
          <button class="mod-side-btn ${mState.activeTab === 'kasir' ? 'active' : ''}" data-rev-tab="kasir">🧾 1. Kasir Harian</button>
          <button class="mod-side-btn ${mState.activeTab === 'bku' ? 'active' : ''}" data-rev-tab="bku">📒 2. BKU &amp; Setor STS</button>
          <button class="mod-side-btn ${mState.activeTab === 'master' ? 'active' : ''}" data-rev-tab="master">⚙️ 3. Tarif &amp; Rekening Pagu</button>
          <button class="mod-side-btn ${mState.activeTab === 'print' ? 'active' : ''}" data-rev-tab="print">🖨️ 4. Cetak Laporan F4</button>
        </aside>

        <div class="mod-content">
          <div class="card no-print">
            <div class="form-grid" style="align-items:end;">
              <div class="field" style="margin:0"><label>Filter Bulan Laporan</label><input type="month" id="rev-filter-bulan" value="${esc(d.activeMonth)}"></div>
              <div><button class="btn btn-outline" id="rev-btn-refresh" style="width:100%">🔄 Muat Ulang Data</button></div>
            </div>
          </div>

          <div class="metrics-grid mt-18 no-print">
            <div class="metric-card"><span>Jumlah Pasien Bulan Ini</span><strong>${d.summary.jumlahPasienBulan}</strong></div>
            <div class="metric-card"><span>Total Kasir Harian</span><strong>${fmtRp(d.summary.totalKasirBulan)}</strong></div>
            <div class="metric-card"><span>Total Setor STS</span><strong>${fmtRp(d.summary.totalSetorStsBulan)}</strong></div>
            <div class="metric-card"><span>Saldo Kas Bulan Ini</span><strong>${fmtRp(d.summary.saldoKasBulan)}</strong></div>
          </div>

          ${mState.activeTab === 'kasir' ? `
            <div class="card no-print">
              <div class="inline-actions" style="justify-content:space-between;margin-bottom:10px;">
                <h3 style="margin:0;">${ek ? `Edit Transaksi Kasir (${esc(ek.idTransaksi)})` : 'Input Transaksi Kasir Harian (Otomatis Sinkron ke BKU)'}</h3>
                ${ek ? `<button class="btn btn-outline btn-sm" id="rev-cancel-edit">Batal Edit</button>` : ''}
              </div>
              ${!isAdmin ? `<div class="notice notice-warn">Mode Lihat Saja (VIEWER).</div>` : `
              <form id="rev-form-kasir">
                <div class="form-grid">
                  <div class="field"><label>Tanggal</label><input type="date" name="tanggal" value="${defaultDate}" required></div>
                  <div class="field"><label>No. Kuitansi</label><input name="noKuitansi" value="${esc(ek?.noKuitansi || '')}" placeholder="001/PKM/2026"></div>
                  <div class="field"><label>Nama Pasien</label><input name="namaPasien" value="${esc(ek?.namaPasien || '')}" required placeholder="Nama lengkap pasien"></div>
                  <div class="field"><label>Alamat</label><input name="alamat" value="${esc(ek?.alamat || '')}" placeholder="Desa / Kecamatan"></div>
                  <div class="field"><label>Unit Layanan</label><select name="unitLayanan"><option value="PKM" ${ek?.unitLayanan === 'PKM' ? 'selected' : ''}>PKM Induk</option><option value="PUSLING" ${ek?.unitLayanan === 'PUSLING' ? 'selected' : ''}>PUSLING</option><option value="PUSTU" ${ek?.unitLayanan === 'PUSTU' ? 'selected' : ''}>PUSTU / Polindes</option></select></div>
                  <div class="field"><label>Tarif / Poli Utama</label><select name="kodePoli" id="rev-kasir-tarif">${tarifOpts}</select></div>
                  <div class="field"><label>Tindakan Tambahan</label><input name="tindakanTambahan" value="${esc(ek?.tindakanTambahan && ek.tindakanTambahan !== '-' ? ek.tindakanTambahan : '')}" placeholder="Opsional"></div>
                  <div class="field"><label>Metode Bayar</label><select name="metodeBayar">${metodeOpts}</select></div>
                  <div class="field"><label>Total Bayar (Rp)</label><input type="number" name="totalBayar" id="rev-kasir-total" value="${ek ? ek.totalBayar : ''}" min="1" required placeholder="0"></div>
                  <div class="field"><label>Keterangan</label><input name="keterangan" value="${esc(ek?.keterangan || '')}" placeholder="Catatan"></div>
                </div>
                <button type="submit" class="btn btn-primary">${ek ? '💾 Simpan Perubahan Kasir' : '💾 Simpan Transaksi Kasir'}</button>
              </form>`}
            </div>
            <div class="card no-print">
              <h3>Riwayat Kasir Bulan ${esc(d.activeMonth)} (${d.kasirList.length})</h3>
              <div class="table-wrap"><table><thead><tr><th>Tanggal</th><th>Pasien / Kuitansi</th><th>Unit / Poli</th><th>Metode</th><th class="num">Total</th><th>Aksi</th></tr></thead><tbody>${kasirRows}</tbody></table></div>
            </div>
          ` : ''}

          ${mState.activeTab === 'bku' ? `
            <div class="card no-print">
              <h3>Input Manual BKU / Setor STS</h3>
              ${!isAdmin ? `<div class="notice notice-warn">Mode Lihat Saja (VIEWER).</div>` : `
              <form id="rev-form-bku">
                <div class="form-grid">
                  <div class="field"><label>Tanggal</label><input type="date" name="tanggal" value="${defaultDate}" required></div>
                  <div class="field"><label>Jenis Transaksi</label><select name="jenisTransaksi"><option value="PENGELUARAN">SETOR STS (Pengeluaran)</option><option value="PENERIMAAN">Penerimaan Non-Retribusi</option></select></div>
                  <div class="field"><label>Kode Objek</label><input name="kodeObjek" placeholder="6"></div>
                  <div class="field"><label>Kode Rekening</label><input name="kodeRekening" placeholder="4.1.02.01.001.00001"></div>
                  <div class="field"><label>No. STS / Bukti</label><input name="noStsBukti" placeholder="STS/01/2026"></div>
                  <div class="field"><label>Nominal (Rp)</label><input type="number" name="nominal" min="1" required></div>
                </div>
                <div class="field"><label>Uraian</label><input name="uraian" required placeholder="SETORAN RETRIBUSI KE KAS DAERAH..."></div>
                <button type="submit" class="btn btn-primary">💾 Simpan ke BKU/STS</button>
              </form>`}
            </div>
            <div class="card no-print">
              <h3>Buku Kas Umum &amp; STS (${d.bkuList.length})</h3>
              <div class="table-wrap"><table><thead><tr><th>No</th><th>Tanggal</th><th>Sumber</th><th>Rek / Bukti</th><th>Uraian</th><th class="num">Masuk</th><th class="num">Keluar</th><th class="num">Saldo</th>${isAdmin ? '<th>Aksi</th>' : ''}</tr></thead><tbody>${bkuRows}</tbody></table></div>
            </div>
          ` : ''}

          ${mState.activeTab === 'master' ? `
            <div class="card no-print">
              <h3>Input / Edit Master Tarif Retribusi</h3>
              ${!isAdmin ? `<div class="notice notice-warn">Mode Lihat Saja (VIEWER).</div>` : `
              <form id="rev-form-tarif">
                <div class="form-grid">
                  <div class="field"><label>Kode Tindakan</label><input name="kodeTindakan" required placeholder="TM-01"></div>
                  <div class="field"><label>Kode Singkat</label><input name="kodeSingkat" required placeholder="RJ_UMUM"></div>
                  <div class="field"><label>Kategori</label><input name="kategori" value="RAWAT JALAN"></div>
                  <div class="field"><label>Nama Pelayanan</label><input name="namaPelayanan" required></div>
                  <div class="field"><label>Jasa Sarana</label><input type="number" name="jasaSarana" value="0"></div>
                  <div class="field"><label>Jasa Pelayanan</label><input type="number" name="jasaPelayanan" value="0"></div>
                  <div class="field"><label>BAKHP</label><input type="number" name="bakhp" value="0"></div>
                  <div class="field"><label>Obat</label><input type="number" name="obat" value="0"></div>
                </div>
                <button type="submit" class="btn btn-primary">💾 Simpan Tarif</button>
              </form>`}
              <div class="table-wrap mt-12"><table><thead><tr><th>Kode</th><th>Singkat</th><th>Nama Pelayanan</th><th class="num">Total Tarif</th></tr></thead><tbody>${tarifRows || '<tr><td colspan="4" class="center text-muted">Belum ada tarif.</td></tr>'}</tbody></table></div>
            </div>
            <div class="card no-print">
              <h3>Input / Edit Master Rekening &amp; Pagu Target</h3>
              ${!isAdmin ? '' : `
              <form id="rev-form-rek">
                <div class="form-grid">
                  <div class="field"><label>Kode Objek</label><input name="kodeObjek" required placeholder="6"></div>
                  <div class="field"><label>Kode Rekening</label><input name="kodeRekening" required placeholder="4.1.02.01.001.00001"></div>
                  <div class="field"><label>Uraian</label><input name="uraian" required></div>
                  <div class="field"><label>Unit Layanan</label><input name="unitLayanan" value="PKM_INDUK"></div>
                  <div class="field"><label>Pagu Target (Rp)</label><input type="number" name="paguTarget" value="0" required></div>
                </div>
                <button type="submit" class="btn btn-primary">💾 Simpan Rekening</button>
              </form>`}
              <div class="table-wrap mt-12"><table><thead><tr><th>Obj</th><th>Kode Rekening</th><th>Uraian</th><th>Unit</th><th class="num">Pagu Target</th></tr></thead><tbody>${rekRows || '<tr><td colspan="5" class="center text-muted">Belum ada rekening pagu.</td></tr>'}</tbody></table></div>
            </div>
          ` : ''}

          ${mState.activeTab === 'print' ? `
            <div class="card">
              <div class="print-toolbar no-print">
                <div class="field" style="margin:0"><label>Jenis Laporan</label>
                  <select id="rev-print-type">
                    <option value="PENGANTAR" ${mState.docType === 'PENGANTAR' ? 'selected' : ''}>1. Surat Pengantar (Portrait)</option>
                    <option value="BKU" ${mState.docType === 'BKU' ? 'selected' : ''}>2. Buku Kas Umum Penerimaan (Portrait)</option>
                    <option value="STS_RETRIBUSI" ${mState.docType === 'STS_RETRIBUSI' ? 'selected' : ''}>3. Surat Tanda Setoran / STS (Portrait)</option>
                    <option value="TARGET_PENDAPATAN" ${mState.docType === 'TARGET_PENDAPATAN' ? 'selected' : ''}>4. Target &amp; Realisasi 12 Bulan (Landscape)</option>
                    <option value="SPJ" ${mState.docType === 'SPJ' ? 'selected' : ''}>5. SPJ Pendapatan Fungsional (Landscape)</option>
                    <option value="LRA" ${mState.docType === 'LRA' ? 'selected' : ''}>6. Laporan Realisasi Anggaran / LRA (Landscape)</option>
                  </select>
                </div>
                <div class="field" style="margin:0"><label>No. Surat</label><input id="rev-print-no" value="288"></div>
                <div class="field" style="margin:0"><label>Tanggal Cetak</label><input type="date" id="rev-print-tgl" value="${tglCetakDefault}"></div>
                <button class="btn btn-primary" id="rev-btn-print">🖨️ Cetak / PDF</button>
              </div>
              <div class="preview-stage">
                <div id="rev-f4-paper" class="f4-paper ${isLandscape ? 'landscape' : 'portrait'}">
                  ${buildPrintHtml(mState.docType, '288', tglCetakDefault)}
                </div>
              </div>
            </div>
          ` : ''}
        </div>
      </div>
      ${kwModal}
    `;

    bindEvents(container);
  }

  function bindEvents(container) {
    const reload = async () => {
      const bln = container.querySelector('#rev-filter-bulan')?.value || '';
      try {
        await fetchData(bln);
        renderUI(container);
      } catch (err) {
        mState.toast(err.message, 'error');
      }
    };
    container.querySelector('#rev-filter-bulan')?.addEventListener('change', reload);
    container.querySelector('#rev-btn-refresh')?.addEventListener('click', reload);

    container.querySelectorAll('[data-rev-tab]').forEach((b) => {
      b.addEventListener('click', () => { mState.activeTab = b.dataset.revTab; renderUI(container); });
    });

    const tarifSel = container.querySelector('#rev-kasir-tarif');
    if (tarifSel) {
      tarifSel.addEventListener('change', () => {
        const opt = tarifSel.selectedOptions[0];
        const val = Number(opt?.dataset?.tarif || 0);
        if (val > 0) container.querySelector('#rev-kasir-total').value = val;
      });
    }

    container.querySelector('#rev-cancel-edit')?.addEventListener('click', () => {
      mState.editingKasir = null;
      renderUI(container);
    });

    container.querySelectorAll('[data-rev-edit-kasir]').forEach((b) => {
      b.addEventListener('click', () => {
        const found = mState.data.kasirList.find((k) => k.idTransaksi === b.dataset.revEditKasir);
        if (found) {
          mState.editingKasir = found;
          mState.activeTab = 'kasir';
          renderUI(container);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      });
    });

    container.querySelectorAll('[data-rev-print-kw]').forEach((b) => {
      b.addEventListener('click', () => {
        const found = mState.data.kasirList.find((k) => k.idTransaksi === b.dataset.revPrintKw);
        if (found) {
          mState.printKwitansiItem = found;
          renderUI(container);
        }
      });
    });

    container.querySelector('#kw-btn-close')?.addEventListener('click', () => {
      mState.printKwitansiItem = null;
      renderUI(container);
    });
    container.querySelector('#kw-modal-bg')?.addEventListener('click', (e) => {
      if (e.target.id === 'kw-modal-bg') {
        mState.printKwitansiItem = null;
        renderUI(container);
      }
    });
    container.querySelector('#kw-btn-do-print')?.addEventListener('click', () => {
      if (mState.printKwitansiItem) printKwitansi(mState.printKwitansiItem);
    });

    container.querySelector('#rev-form-kasir')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = Object.fromEntries(new FormData(e.target).entries());
      try {
        let res;
        if (mState.editingKasir) {
          res = await window.SPJ_API.put(`/api/apps/PENERIMAAN/kasir/${encodeURIComponent(mState.editingKasir.idTransaksi)}`, payload);
        } else {
          res = await window.SPJ_API.post('/api/apps/PENERIMAAN/kasir', payload);
        }
        mState.editingKasir = null;
        mState.data = res.dashboard;
        mState.toast(res.message, 'success');
        renderUI(container);
      } catch (err) { mState.toast(err.message, 'error'); }
    });

    container.querySelectorAll('[data-rev-del-kasir]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (!confirm('Hapus transaksi kasir ini?')) return;
        try {
          const res = await window.SPJ_API.del(`/api/apps/PENERIMAAN/kasir/${encodeURIComponent(b.dataset.revDelKasir)}?bulan=${mState.data.activeMonth}`);
          if (mState.editingKasir?.idTransaksi === b.dataset.revDelKasir) mState.editingKasir = null;
          mState.data = res.dashboard;
          mState.toast(res.message, 'success');
          renderUI(container);
        } catch (err) { mState.toast(err.message, 'error'); }
      });
    });

    container.querySelector('#rev-form-bku')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await window.SPJ_API.post('/api/apps/PENERIMAAN/bku', Object.fromEntries(new FormData(e.target).entries()));
        mState.data = res.dashboard;
        mState.toast(res.message, 'success');
        renderUI(container);
      } catch (err) { mState.toast(err.message, 'error'); }
    });

    container.querySelectorAll('[data-rev-del-bku]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (!confirm('Hapus baris BKU manual ini?')) return;
        try {
          const res = await window.SPJ_API.del(`/api/apps/PENERIMAAN/bku/${b.dataset.revDelBku}?bulan=${mState.data.activeMonth}`);
          mState.data = res.dashboard;
          mState.toast(res.message, 'success');
          renderUI(container);
        } catch (err) { mState.toast(err.message, 'error'); }
      });
    });

    container.querySelector('#rev-form-tarif')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await window.SPJ_API.post(`/api/apps/PENERIMAAN/tarif?bulan=${mState.data.activeMonth}`, Object.fromEntries(new FormData(e.target).entries()));
        mState.data = res.dashboard;
        mState.toast(res.message, 'success');
        renderUI(container);
      } catch (err) { mState.toast(err.message, 'error'); }
    });

    container.querySelector('#rev-form-rek')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await window.SPJ_API.post(`/api/apps/PENERIMAAN/rekening?bulan=${mState.data.activeMonth}`, Object.fromEntries(new FormData(e.target).entries()));
        mState.data = res.dashboard;
        mState.toast(res.message, 'success');
        renderUI(container);
      } catch (err) { mState.toast(err.message, 'error'); }
    });

    const updatePrint = () => {
      mState.docType = container.querySelector('#rev-print-type').value;
      const no = container.querySelector('#rev-print-no').value;
      const tgl = container.querySelector('#rev-print-tgl').value;
      const paper = container.querySelector('#rev-f4-paper');
      const isLandscape = ['SPJ', 'LRA', 'TARGET_PENDAPATAN'].includes(mState.docType);
      paper.className = `f4-paper ${isLandscape ? 'landscape' : 'portrait'}`;
      paper.innerHTML = buildPrintHtml(mState.docType, no, tgl);
    };
    container.querySelector('#rev-print-type')?.addEventListener('change', updatePrint);
    container.querySelector('#rev-print-no')?.addEventListener('input', updatePrint);
    container.querySelector('#rev-print-tgl')?.addEventListener('change', updatePrint);
    container.querySelector('#rev-btn-print')?.addEventListener('click', () => {
      const isLandscape = ['SPJ', 'LRA', 'TARGET_PENDAPATAN'].includes(mState.docType);
      let s = document.getElementById('spj-dynamic-page-style');
      if (!s) { s = document.createElement('style'); s.id = 'spj-dynamic-page-style'; document.head.appendChild(s); }
      s.textContent = `@media print { @page { size: F4 ${isLandscape ? 'landscape' : 'portrait'}; margin: 16mm; } }`;
      window.print();
    });
  }

  window.SPJ_MODUL_B = {
    async mount(container, { toast }) {
      mState.toast = toast || (() => {});
      mState.data = null;
      mState.editingKasir = null;
      mState.printKwitansiItem = null;
      renderUI(container);
      try {
        await fetchData();
        renderUI(container);
      } catch (err) {
        container.innerHTML = `<div class="card"><div class="notice notice-warn">${esc(err.message)}</div></div>`;
      }
    },
  };
})();
