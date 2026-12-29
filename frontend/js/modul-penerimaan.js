/**
 * Modul B: SPJ Bendahara Penerimaan & Kasir Harian
 * - Default landing: Dashboard & Rekap Penerimaan 12 Bulan (berwarna & otomatis dari input)
 * - Navigasi Sidebar Kiri modern (responsif di HP)
 * - Auto-sync transaksi kasir ke BKU/STS
 * - Tambah, EDIT, Hapus, & CETAK Kwitansi Retribusi (210mm x 105mm)
 * - 14 Format Cetak Resmi F4 sesuai contoh Excel UPTD Puskesmas Mensiku
 */
(function () {
  const BULAN_INDO = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];
  const BULAN_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Ags', 'Sep', 'Okt', 'Nov', 'Des'];
  const ROMAWI = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

  let mState = {
    data: null,
    activeTab: 'dashboard', // dashboard | kasir | bku | master | print
    isAdmin: false,
    docType: 'SURAT_PENGANTAR',
    editingKasir: null,
    printKwitansiItem: null,
    dashSearch: '',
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
  const fmtDec = (n) => {
    const v = Number(n || 0);
    if (Math.abs(v) < 0.005) return '-';
    return v.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };
  const fmtDecZero = (n) => Number(n || 0).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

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

  // Helper: cocokkan baris BKU ke rekening pagu
  function matchRekening(b, r) {
    if (b.kodeObjek && r.kodeObjek && String(b.kodeObjek) === String(r.kodeObjek)) return true;
    if (!b.kodeObjek && b.kodeRekening && r.kodeRekening && String(b.kodeRekening) === String(r.kodeRekening)) return true;
    return false;
  }

  // Hitung matriks realisasi per rekening & per bulan untuk tahun aktif
  function computeRevenueMatrix(d) {
    const yr = d.activeMonth.slice(0, 4);
    const activeMo = parseInt(d.activeMonth.slice(5, 7), 10);
    const totM = Array(12).fill(0);
    let totPagu = 0;
    let totReal = 0;
    let totRealSd = 0;
    let totSetorSd = 0;
    let totLaluTerima = 0;
    let totLaluSetor = 0;
    let totIniTerima = 0;
    let totIniSetor = 0;

    const rows = d.rekeningList.map((r) => {
      const perM = Array(12).fill(0);
      let laluTerima = 0, laluSetor = 0, iniTerima = 0, iniSetor = 0;
      d.allBku.forEach((b) => {
        if (!b.tanggal.startsWith(yr)) return;
        if (!matchRekening(b, r)) return;
        const mi = parseInt(b.tanggal.slice(5, 7), 10);
        if (b.penerimaan > 0 && mi >= 1 && mi <= 12) {
          perM[mi - 1] += b.penerimaan;
        }
        if (mi < activeMo) {
          laluTerima += b.penerimaan;
          laluSetor += b.pengeluaran;
        } else if (mi === activeMo) {
          iniTerima += b.penerimaan;
          iniSetor += b.pengeluaran;
        }
      });
      const real = perM.reduce((s, v, idx) => { totM[idx] += v; return s + v; }, 0);
      const sdTerima = laluTerima + iniTerima;
      const sdSetor = laluSetor + iniSetor;
      const sisaTarget = r.paguTarget - sdTerima;
      const pct = r.paguTarget > 0 ? (sdTerima / r.paguTarget) * 100 : 0;

      totPagu += r.paguTarget;
      totReal += real;
      totRealSd += sdTerima;
      totSetorSd += sdSetor;
      totLaluTerima += laluTerima;
      totLaluSetor += laluSetor;
      totIniTerima += iniTerima;
      totIniSetor += iniSetor;

      return {
        ...r,
        perM,
        real,
        laluTerima, laluSetor,
        iniTerima, iniSetor,
        sdTerima, sdSetor,
        sisaBelumDisetor: sdTerima - sdSetor,
        sisaTarget,
        pct,
      };
    });

    // Jika ada transaksi BKU yang belum terpetakan ke rekeningList, tetap hitung untuk saldo global
    let allLaluTerima = 0, allLaluSetor = 0, allIniTerima = 0, allIniSetor = 0;
    d.allBku.forEach((b) => {
      if (!b.tanggal.startsWith(yr)) return;
      const mi = parseInt(b.tanggal.slice(5, 7), 10);
      if (mi < activeMo) {
        allLaluTerima += b.penerimaan;
        allLaluSetor += b.pengeluaran;
      } else if (mi === activeMo) {
        allIniTerima += b.penerimaan;
        allIniSetor += b.pengeluaran;
      }
    });

    const totPct = totPagu > 0 ? (totRealSd / totPagu) * 100 : 0;
    return {
      yr, activeMo, rows, totM,
      totPagu, totReal, totRealSd, totSetorSd,
      totLaluTerima, totLaluSetor, totIniTerima, totIniSetor,
      totPct,
      allLaluTerima, allLaluSetor, allIniTerima, allIniSetor,
      allSdTerima: allLaluTerima + allIniTerima,
      allSdSetor: allLaluSetor + allIniSetor,
    };
  }

  function renderKopHtml(m) {
    const a = m.assets || {};
    const left = a.logoPemkab ? `<img src="${esc(a.logoPemkab)}" alt="Logo Pemkab">` : `<div class="logo-fallback">LOGO<br>SINTANG</div>`;
    const right = a.logoPuskesmas ? `<img src="${esc(a.logoPuskesmas)}" alt="Logo PKM">` : `<div class="logo-fallback">LOGO<br>PKM</div>`;
    return `
      <div class="kop-box">
        <div class="logo-slot">${left}</div>
        <div class="kop-text">
          <div class="l1">${esc(m.pemda || 'PEMERINTAH KABUPATEN SINTANG')}</div>
          <div class="l2">${esc(m.dinas || 'DINAS KESEHATAN')}</div>
          <div class="l3">${esc(m.puskesmas || 'UPTD PUSKESMAS MENSIKU')}</div>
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

  function renderTtd(m, tglCetak, leftTitle = '', rightTitle = '', rightOnly = false) {
    const a = m.assets || {};
    const cap = a.capKapus ? `<img src="${esc(a.capKapus)}" class="ttd-cap-img" alt="Cap">` : '';
    const ttdKpa = a.ttdKapus ? `<img src="${esc(a.ttdKapus)}" class="ttd-overlay-img" alt="TTD KPA">` : '';
    const ttdBend = a.ttdBendahara ? `<img src="${esc(a.ttdBendahara)}" class="ttd-overlay-img" alt="TTD Bendahara">` : '';
    if (rightOnly) {
      return `
        <div class="ttd-grid" style="justify-content:flex-end;">
          <div class="ttd-col" style="width:45%;">
            <div>${esc(m.kotaTtd || 'Binjai Hulu')}, ${esc(fmtTglIndo(tglCetak))}</div>
            <div>Mengetahui :</div>
            <div>${rightTitle || `Kuasa Pengguna Anggaran<br>${esc(m.puskesmas)}`}</div>
            <div class="ttd-sign-space">${cap}${ttdKpa}</div>
            <div><b><u>${esc(m.kpa?.nama || '-')}</u></b></div>
            <div>${esc(m.kpa?.pangkat || '')}</div>
            <div>NIP. ${esc(m.kpa?.nip || '-')}</div>
          </div>
        </div>
      `;
    }
    return `
      <div class="ttd-grid">
        <div class="ttd-col">
          <div>Mengetahui :</div>
          <div>${leftTitle || `Kuasa Pengguna Anggaran<br>${esc(m.puskesmas)}`}</div>
          <div class="ttd-sign-space">${cap}${ttdKpa}</div>
          <div><b><u>${esc(m.kpa?.nama || '-')}</u></b></div>
          <div>${esc(m.kpa?.pangkat || '')}</div>
          <div>NIP. ${esc(m.kpa?.nip || '-')}</div>
        </div>
        <div class="ttd-col">
          <div>${esc(m.kotaTtd || 'Binjai Hulu')}, ${esc(fmtTglIndo(tglCetak))}</div>
          <div>${rightTitle || `Bendahara Penerima Pembantu<br>${esc(m.puskesmas)}`}</div>
          <div class="ttd-sign-space">${ttdBend}</div>
          <div><b><u>${esc(m.bendahara?.nama || '-')}</u></b></div>
          <div>${esc(m.bendahara?.pangkat || '')}</div>
          <div>NIP. ${esc(m.bendahara?.nip || '-')}</div>
        </div>
      </div>
    `;
  }

  function isLandscapeDoc(docType) {
    return ['SPJ', 'PENGESAHAN', 'LRA', 'REKAP_BPJS', 'REKAP_RETRIBUSI', 'REKAP_JKN'].includes(docType);
  }

  function buildSpjOrPengesahanTable(d, m, tglCetak, isPengesahan) {
    const mx = computeRevenueMatrix(d);
    const namaBulan = BULAN_INDO[mx.activeMo - 1] || '';

    const retribusiRows = mx.rows.filter((r) => String(r.kodeRekening || '').startsWith('4.1.02') || String(r.kelompokUtama || '').toUpperCase().includes('RETRIBUSI'));
    const bludRows = mx.rows.filter((r) => !retribusiRows.includes(r));

    const sumGroup = (list) =>
      list.reduce(
        (acc, r) => ({
          pagu: acc.pagu + r.paguTarget,
          lT: acc.lT + r.laluTerima,
          lS: acc.lS + r.laluSetor,
          iT: acc.iT + r.iniTerima,
          iS: acc.iS + r.iniSetor,
          sT: acc.sT + r.sdTerima,
          sS: acc.sS + r.sdSetor,
        }),
        { pagu: 0, lT: 0, lS: 0, iT: 0, iS: 0, sT: 0, sS: 0 }
      );

    const gRet = sumGroup(retribusiRows);
    const gBlud = sumGroup(bludRows);
    const gAll = {
      pagu: gRet.pagu + gBlud.pagu,
      lT: gRet.lT + gBlud.lT,
      lS: gRet.lS + gBlud.lS,
      iT: gRet.iT + gBlud.iT,
      iS: gRet.iS + gBlud.iS,
      sT: gRet.sT + gBlud.sT,
      sS: gRet.sS + gBlud.sS,
    };

    const rowHtml = (kode, uraian, g, cls = '', indent = 0) => `
      <tr class="${cls}">
        <td style="white-space:nowrap;">${esc(kode)}</td>
        <td style="padding-left:${indent}px;">${esc(uraian)}</td>
        <td class="num">${fmtDec(g.pagu)}</td>
        <td class="num">${fmtDec(g.lT)}</td>
        <td class="num">${fmtDec(g.lS)}</td>
        <td class="num">${fmtDec(g.lT - g.lS)}</td>
        <td class="num">${fmtDec(g.iT)}</td>
        <td class="num">${fmtDec(g.iS)}</td>
        <td class="num">${fmtDec(g.iT - g.iS)}</td>
        <td class="num">${fmtDec(g.sT)}</td>
        <td class="num">${fmtDec(g.sS)}</td>
        <td class="num">${fmtDec(g.sT - g.sS)}</td>
        <td class="num">${fmtDec(g.pagu - g.sT)}</td>
      </tr>
    `;

    const childRows = (list) =>
      list
        .map((r) =>
          rowHtml(
            r.kodeRekening,
            r.uraian,
            { pagu: r.paguTarget, lT: r.laluTerima, lS: r.laluSetor, iT: r.iniTerima, iS: r.iniSetor, sT: r.sdTerima, sS: r.sdSetor },
            '',
            12
          )
        )
        .join('');

    return `
      <div class="spj-one-page">
        <div style="margin-bottom:4px;">${renderKopHtml(m)}</div>
        <div style="text-align:center;font-weight:800;font-size:9.5pt;line-height:1.2;">
          ${isPengesahan ? `PENGESAHAN PERTANGGUNGJAWABAN BENDAHARA PENERIMAAN ${esc(m.puskesmas)}` : `LAPORAN PERTANGGUNGJAWABAN BENDAHARA PENERIMAAN ${esc(m.puskesmas)}`}
        </div>
        <div style="text-align:center;font-weight:700;font-size:8.4pt;margin:1px 0 4px;">
          ${isPengesahan ? `BULAN ${namaBulan.toUpperCase()} ${mx.yr}` : `SPJ PENDAPATAN - FUNGSIONAL BULAN ${namaBulan.toUpperCase()} ${mx.yr}`}
        </div>
        <table class="meta-tight">
          <tr><td class="meta-lbl">UPTD / SKPD</td><td class="meta-sep">:</td><td>${esc(m.puskesmas)}</td></tr>
          <tr><td class="meta-lbl">Kuasa Pengguna Anggaran</td><td class="meta-sep">:</td><td>${esc(m.kpa?.nama || '-')}</td></tr>
          <tr><td class="meta-lbl">Bendahara Penerimaan</td><td class="meta-sep">:</td><td>${esc(m.bendahara?.nama || '-')}</td></tr>
        </table>
        <table class="doc-table spj-full" style="font-size:6.8pt;margin-top:3px;">
          <thead>
            <tr>
              <th rowspan="2" style="width:9%;">Kode Rekening</th>
              <th rowspan="2" style="width:19%;">Uraian</th>
              <th rowspan="2" style="width:7.5%;">Jumlah Anggaran</th>
              <th colspan="3">Sampai dengan Bulan Lalu</th>
              <th colspan="3">Bulan Ini</th>
              <th colspan="4">Sampai dengan Bulan Ini</th>
            </tr>
            <tr>
              <th>Penerimaan</th><th>Penyetoran</th><th>Sisa</th>
              <th>Penerimaan</th><th>Penyetoran</th><th>Sisa</th>
              <th>Realisasi</th><th>Disetor</th><th>Belum Disetor</th><th>Sisa Anggaran / Pelampauan</th>
            </tr>
          </thead>
          <tbody>
            <tr class="col-num-row"><td>1</td><td>2</td><td>3</td><td>4</td><td>5</td><td>6=(4-5)</td><td>7</td><td>8</td><td>9=(7-8)</td><td>10=(4+7)</td><td>11=(5+8)</td><td>12=(10-11)</td><td>13=(3-10)</td></tr>
            ${rowHtml('4', 'Pendapatan Daerah', gAll, 'row-red', 0)}
            ${rowHtml('4.1', 'Pendapatan Asli Daerah (PAD)', gAll, 'row-yellow', 4)}
            ${retribusiRows.length ? rowHtml('4.1.02', 'Retribusi Daerah / Pelayanan Kesehatan', gRet, 'row-blue', 8) + childRows(retribusiRows) : ''}
            ${bludRows.length ? rowHtml('4.1.04.16', 'Pendapatan BLUD', gBlud, 'row-green', 8) + childRows(bludRows) : ''}
            ${rowHtml('', 'JUMLAH', gAll, 'row-subtotal', 0)}
          </tbody>
        </table>
        <div class="spj-compact-ttd">
          ${renderTtd(m, tglCetak, '', '', isPengesahan)}
        </div>
      </div>
    `;
  }

  function buildPrintHtml(docType, noSurat, tglCetak) {
    const d = mState.data;
    const m = d.meta;
    const [yr, mo] = d.activeMonth.split('-');
    const moNum = parseInt(mo, 10);
    const namaBulan = BULAN_INDO[moNum - 1] || mo;
    const romawi = ROMAWI[moNum - 1] || '';
    const mx = computeRevenueMatrix(d);

    // 1. SURAT PENGANTAR
    if (docType === 'SURAT_PENGANTAR' || docType === 'PENGANTAR') {
      return `
        ${renderKopHtml(m)}
        <div style="display:flex;justify-content:flex-end;margin:10px 0 14px;font-size:9.5pt;">
          <div style="width:46%;line-height:1.45;">
            <div>${esc(m.kotaTtd || 'Binjai Hulu')}, ${esc(fmtTglIndo(tglCetak))}</div>
            <div style="margin-top:8px;padding-left:24px;">K e p a d a</div>
            <div>Yth. Kepala Badan Pengelolaan Keuangan dan Aset Daerah Kab. Sintang</div>
            <div style="padding-left:24px;">di -</div>
            <div style="padding-left:38px;"><b>S I N T A N G</b></div>
          </div>
        </div>
        <div style="text-align:center;margin:16px 0;">
          <div style="font-weight:800;text-decoration:underline;font-size:11.5pt;">SURAT PENGANTAR</div>
          <div>Nomor : ${esc(m.kodeSurat || '900')} / ${esc(noSurat)} / ${esc(m.kodeInstansi || 'PKM-MSK')} / ${romawi} / ${yr}</div>
        </div>
        <table class="doc-table" style="font-size:9pt;">
          <thead>
            <tr><th style="width:42px;padding:7px 4px;">No.</th><th style="padding:7px 6px;">Jenis Kiriman</th><th style="width:110px;padding:7px 4px;">Banyaknya</th><th style="width:185px;padding:7px 6px;">Keterangan</th></tr>
          </thead>
          <tbody>
            <tr>
              <td class="center" style="padding:12px 4px;">1</td>
              <td style="padding:12px 8px;line-height:1.5;">
                Penyampaian SPJ Bendahara Penerimaan ${esc(m.puskesmas)}, Kecamatan Binjai Hulu Bulan ${namaBulan} ${yr}
                <div style="padding-left:12px;margin-top:4px;font-size:8.3pt;">
                  (BKU, Buku Pembantu, SPJ Fungsional, Pengesahan, Register Penutupan Kas, LRA, Rekap Klaim BPJS, Rekap Retribusi, Rekap JKN &amp; STS)
                </div>
              </td>
              <td class="center" style="padding:12px 6px;">1 (satu) bundel</td>
              <td style="padding:12px 8px;line-height:1.45;">Disampaikan dengan hormat untuk dapat diketahui sebagaimana mestinya.<br><br>Terima kasih.</td>
            </tr>
          </tbody>
        </table>
        ${renderTtd(m, tglCetak, '', `Kepala ${esc(m.puskesmas)}`, true)}
        <div style="margin-top:26px;font-size:8.5pt;">
          <div><b><u>Tembusan Kepada Yth :</u></b></div>
          <div>1. Dinas Kesehatan Kabupaten Sintang di Sintang</div>
        </div>
      `;
    }

    // 2. BUKU PEMBANTU PERINCIAN OBYEK PENERIMAAN (F4 Portrait — 1 halaman per rekening)
    if (docType === 'BUKU_BANTU') {
      const targetRows = 22;
      const totalPages = d.rekeningList.length;
      const blocks = d.rekeningList.map((r, rIdx) => {
        const txBulan = d.bkuList.filter((b) => matchRekening(b, r) && (b.penerimaan > 0 || b.pengeluaran > 0));
        const iniSum = txBulan.reduce((s, b) => s + (b.penerimaan > 0 ? b.penerimaan : b.pengeluaran), 0);
        const laluSum = d.allBku
          .filter((b) => b.tanggal.startsWith(yr) && parseInt(b.tanggal.slice(5, 7), 10) < moNum && matchRekening(b, r))
          .reduce((s, b) => s + b.penerimaan, 0);

        const dataRows = txBulan.map((b, idx) => `
          <tr>
            <td class="center" style="height:22px;">${idx + 1}</td>
            <td class="center">${esc(b.noStsBukti || '-')}</td>
            <td class="center" style="white-space:nowrap;">${esc(fmtTglIndo(b.tanggal))}</td>
            <td>${esc(b.noStsBukti || '-')} — ${esc(b.uraian)}</td>
            <td class="num">${fmtDecZero(b.penerimaan > 0 ? b.penerimaan : b.pengeluaran)}</td>
          </tr>`);

        const blankCount = Math.max(0, targetRows - dataRows.length);
        for (let k = 0; k < blankCount; k++) {
          dataRows.push(`<tr><td style="height:22px;">&nbsp;</td><td></td><td></td><td></td><td></td></tr>`);
        }

        const isLast = rIdx === totalPages - 1;
        return `
          <div class="buku-bantu-page ${isLast ? '' : 'page-break-after'}">
            ${renderKopHtml(m)}
            <div style="text-align:center;font-weight:800;font-size:10.5pt;margin:6px 0 10px;">BUKU PEMBANTU PERINCIAN OBYEK PENERIMAAN</div>
            <table class="meta-tight" style="margin-bottom:8px;font-size:8.6pt;">
              <tr><td class="meta-lbl">SKPD</td><td class="meta-sep">:</td><td>${esc(m.dinas || 'DINAS KESEHATAN')} KABUPATEN SINTANG</td></tr>
              <tr><td class="meta-lbl">Kode Rekening</td><td class="meta-sep">:</td><td>${esc(r.kodeRekening)}</td></tr>
              <tr><td class="meta-lbl">Nama rekening</td><td class="meta-sep">:</td><td>${esc(r.uraian)}</td></tr>
              <tr><td class="meta-lbl">Jumlah Anggaran</td><td class="meta-sep">:</td><td>${r.paguTarget > 0 ? fmtRp(r.paguTarget) : '-'}</td></tr>
              <tr><td class="meta-lbl">Tahun Anggaran</td><td class="meta-sep">:</td><td>${yr}</td></tr>
            </table>
            <table class="doc-table buku-bantu-table" style="font-size:8pt;">
              <thead>
                <tr>
                  <th style="width:42px;padding:6px 3px;">No. Urut</th>
                  <th style="width:88px;padding:6px 3px;">Nomor Buku<br>Penerimaan</th>
                  <th style="width:98px;padding:6px 3px;">Tanggal Setor</th>
                  <th style="padding:6px 6px;">No. STS &amp; Bukti<br>Penerimaan Lainnya</th>
                  <th style="width:120px;padding:6px 4px;">Jumlah ( Rp. )</th>
                </tr>
              </thead>
              <tbody>
                <tr class="col-num-row"><td>1</td><td>2</td><td>3</td><td>4</td><td>5</td></tr>
                ${dataRows.join('')}
                <tr>
                  <td colspan="4" style="padding:4px 6px;">Jumlah bulan ini ${esc(fmtTglIndo(tglCetak))}</td>
                  <td class="num" style="padding:4px 6px;">Rp ${iniSum ? fmtDecZero(iniSum) : '-'}</td>
                </tr>
                <tr>
                  <td colspan="4" style="padding:4px 6px;">Jumlah s.d bulan lalu</td>
                  <td class="num" style="padding:4px 6px;">Rp ${laluSum ? fmtDecZero(laluSum) : '-'}</td>
                </tr>
                <tr class="row-subtotal">
                  <td colspan="4" style="padding:4px 6px;"><b>Jumlah bulan ini s.d ${esc(fmtTglIndo(tglCetak))}</b></td>
                  <td class="num" style="padding:4px 6px;"><b>Rp ${iniSum + laluSum ? fmtDecZero(iniSum + laluSum) : '-'}</b></td>
                </tr>
              </tbody>
            </table>
            <div style="margin-top:16px;">
              ${renderTtd(m, tglCetak)}
            </div>
          </div>
        `;
      }).join('');
      return blocks || `<div class="center">Belum ada master rekening pagu.</div>`;
    }

    // 3. BUKU KAS UMUM PENERIMAAN
    if (docType === 'BKU') {
      const rows = d.bkuList.length
        ? d.bkuList.map((b, i) => `
            <tr>
              <td class="center">${i + 1}</td>
              <td class="center" style="white-space:nowrap;">${esc(fmtTglIndo(b.tanggal))}</td>
              <td style="white-space:nowrap;">${esc(b.kodeRekening || '-')}</td>
              <td>${esc(b.uraian)}</td>
              <td class="num">${b.penerimaan ? fmtDecZero(b.penerimaan) : ''}</td>
              <td class="num">${b.pengeluaran ? fmtDecZero(b.pengeluaran) : ''}</td>
            </tr>`).join('')
        : '<tr><td colspan="6" class="center">Belum ada transaksi BKU bulan ini.</td></tr>';

      const sisaSd = mx.allSdTerima - mx.allSdSetor;
      return `
        ${renderKopHtml(m)}
        <div style="text-align:center;font-weight:800;font-size:10.5pt;margin-bottom:6px;">BUKU KAS UMUM</div>
        <table style="width:100%;font-size:8pt;margin-bottom:6px;border:none;">
          <tr><td style="width:180px;border:none;">UPTD</td><td style="border:none;">: ${esc(m.puskesmas)}</td></tr>
          <tr><td style="border:none;">KUASA PENGGUNA ANGGARAN</td><td style="border:none;">: ${esc(m.kpa?.nama || '-')}</td></tr>
          <tr><td style="border:none;">BENDAHARA PENERIMAAN</td><td style="border:none;">: ${esc(m.bendahara?.nama || '-')}</td></tr>
        </table>
        <table class="doc-table" style="font-size:7.6pt;">
          <thead>
            <tr><th style="width:36px;">No.</th><th style="width:82px;">Tanggal</th><th style="width:118px;">Kode Rekening</th><th>Uraian</th><th style="width:102px;">Penerimaan</th><th style="width:102px;">Pengeluaran</th></tr>
          </thead>
          <tbody>
            ${rows}
            <tr class="row-subtotal"><td colspan="4" class="center"><b>J u m l a h</b></td><td class="num"><b>${fmtDecZero(d.summary.totalMasukBulan)}</b></td><td class="num"><b>${fmtDecZero(d.summary.totalSetorStsBulan)}</b></td></tr>
            <tr><td colspan="4">Jumlah bulan ini / Tanggal ${esc(fmtTglIndo(tglCetak))}</td><td class="num">${fmtDecZero(mx.allIniTerima)}</td><td class="num">${fmtDecZero(mx.allIniSetor)}</td></tr>
            <tr><td colspan="4">Jumlah sampai bulan lalu</td><td class="num">${fmtDecZero(mx.allLaluTerima)}</td><td class="num">${fmtDecZero(mx.allLaluSetor)}</td></tr>
            <tr class="row-subtotal"><td colspan="4">Jumlah Semua s/d bulan ini</td><td class="num">${fmtDecZero(mx.allSdTerima)}</td><td class="num">${fmtDecZero(mx.allSdSetor)}</td></tr>
            <tr class="row-yellow"><td colspan="4"><b>Sisa Kas</b></td><td class="num"><b>${fmtDecZero(sisaSd)}</b></td><td class="num">-</td></tr>
          </tbody>
        </table>
        <div style="font-size:8pt;margin-top:8px;line-height:1.45;">
          <div>Oleh kami didapat Kas : <b>${fmtRp(sisaSd)}</b> <i>(${esc(terbilang(sisaSd))} Rupiah)</i></div>
          <div style="padding-left:14px;">Terdiri dari : a. Tunai : ${fmtRp(sisaSd)} &nbsp; | &nbsp; b. Saldo Bank : Rp 0 &nbsp; | &nbsp; c. Surat Berharga : Rp 0</div>
        </div>
        ${renderTtd(m, tglCetak)}
      `;
    }

    // 4. SPJ FUNGSIONAL & 5. PENGESAHAN
    if (docType === 'SPJ' || docType === 'PENGESAHAN') {
      return buildSpjOrPengesahanTable(d, m, tglCetak, docType === 'PENGESAHAN');
    }

    // 6. REGISTER PENUTUPAN KAS
    if (docType === 'REG_KAS') {
      const sisaKas = mx.allSdTerima - mx.allSdSetor;
      const kertas = [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500]
        .map((p, i) => `<tr><td style="width:160px;">${i === 0 ? '1. Pecahan Uang Kertas :' : ''}</td><td style="width:58px;">Pecahan</td><td style="width:90px;" class="num">Rp ${p.toLocaleString('id-ID')}</td><td class="center" style="width:20px;">=</td><td class="num" style="width:45px;">0</td><td style="width:55px;">Lembar</td><td class="num" style="width:95px;">Rp -</td></tr>`).join('');
      const logam = [1000, 500, 200, 100, 50, 25]
        .map((p, i) => `<tr><td>${i === 0 ? '2. Pecahan Uang Logam :' : ''}</td><td>Pecahan</td><td class="num">Rp ${p.toLocaleString('id-ID')}</td><td class="center">=</td><td class="num">0</td><td>Keping</td><td class="num">Rp -</td></tr>`).join('');
      return `
        ${renderKopHtml(m)}
        <div style="text-align:center;font-weight:800;font-size:11.5pt;text-decoration:underline;margin-bottom:10px;">REGISTER PENUTUPAN KAS</div>
        <table class="reg-cash-table" style="font-size:8.6pt;line-height:1.4;">
          <tr><td style="width:230px;">Tanggal Penutupan Kas</td><td style="width:10px;">:</td><td>${esc(fmtTglIndo(tglCetak))}</td><td></td></tr>
          <tr><td>Nama Penutup Kas</td><td>:</td><td>${esc(m.bendahara?.nama || '-')}</td><td></td></tr>
          <tr><td>Jumlah Penerimaan s.d bulan ini</td><td>:</td><td>TA ${yr}</td><td class="num">Rp ${fmtDecZero(mx.allSdTerima)}</td></tr>
          <tr><td>Jumlah Penyetoran s.d bulan ini</td><td>:</td><td>TA ${yr}</td><td class="num" style="border-bottom:1px solid #000;">Rp ${fmtDecZero(mx.allSdSetor)}</td></tr>
          <tr><td><b>Saldo Buku</b></td><td></td><td></td><td class="num"><b>Rp ${fmtDecZero(sisaKas)}</b></td></tr>
          <tr><td><b>Saldo Kas</b></td><td></td><td></td><td class="num"><b>Rp ${fmtDecZero(sisaKas)}</b></td></tr>
        </table>
        <div style="font-size:8.5pt;margin:10px 0 4px;">Terdiri atas :</div>
        <table class="reg-cash-table" style="font-size:8.2pt;line-height:1.3;">
          ${kertas}${logam}
          <tr><td colspan="6">3. Kertas berharga dan bagian kas yang diizinkan ordonasi/SP2D, Wesel, Cek, Saldo Bank, Materai dsb.</td><td class="num" style="border-bottom:1px solid #000;">Rp -</td></tr>
          <tr><td colspan="6" class="num" style="padding-right:10px;"><b>JUMLAH</b></td><td class="num"><b>Rp -</b></td></tr>
          <tr><td colspan="6" class="num" style="padding-right:10px;">Perbedaan Positif</td><td class="num">Rp -</td></tr>
          <tr><td colspan="7" style="padding-top:6px;">4. Penjelasan Perbedaan baik Positif maupun Negatif : Dikarenakan ketiadaan uang kecil</td></tr>
        </table>
        ${renderTtd(m, tglCetak)}
      `;
    }

    // 7. LRA (Laporan Realisasi Anggaran 12 Bulan)
    if (docType === 'LRA') {
      const rows = mx.rows.map((r) => `
        <tr>
          <td style="white-space:nowrap;">${esc(r.kodeRekening)}</td>
          <td>${esc(r.uraian)}</td>
          <td class="num">${fmtDec(r.paguTarget)}</td>
          ${r.perM.map((v) => `<td class="num">${v ? fmtDec(v) : '-'}</td>`).join('')}
          <td class="num"><b>${fmtDec(r.real)}</b></td>
          <td class="center">${r.pct.toFixed(1)}%</td>
        </tr>`).join('');
      return `
        ${renderKopHtml(m)}
        <div style="text-align:center;font-weight:800;font-size:10.5pt;">LAPORAN REALISASI ANGGARAN</div>
        <div style="text-align:center;font-weight:700;font-size:9pt;margin-bottom:6px;">BULAN ${namaBulan.toUpperCase()} ${yr}</div>
        <table class="doc-table rekap-12">
          <thead>
            <tr><th rowspan="2">Kode Rekening</th><th rowspan="2">Uraian</th><th rowspan="2">Jumlah Anggaran</th><th colspan="12">BULAN</th><th rowspan="2">Total Realisasi</th><th rowspan="2">%</th></tr>
            <tr>${BULAN_SHORT.map((mn) => `<th>${mn}</th>`).join('')}</tr>
          </thead>
          <tbody>
            ${rows || '<tr><td colspan="17" class="center">Belum ada master rekening pagu.</td></tr>'}
            <tr class="row-subtotal"><td colspan="2" class="center"><b>JUMLAH</b></td><td class="num"><b>${fmtDec(mx.totPagu)}</b></td>${mx.totM.map((v) => `<td class="num"><b>${v ? fmtDec(v) : '-'}</b></td>`).join('')}<td class="num"><b>${fmtDec(mx.totReal)}</b></td><td class="center"><b>${mx.totPct.toFixed(1)}%</b></td></tr>
          </tbody>
        </table>
        ${renderTtd(m, tglCetak)}
      `;
    }

    // 8. REKAP KLAIM BPJS
    if (docType === 'REKAP_BPJS') {
      const cats = [
        { label: 'PERSALINAN', match: (r) => /persalinan/i.test(r.uraian) || String(r.kodeObjek) === '1' },
        { label: 'RAWAT INAP & RUJUKAN', match: (r) => /rawat inap|rujukan|ritp|rjtp/i.test(r.uraian) || String(r.kodeObjek) === '2' },
        { label: 'PROLANIS', match: (r) => /prolanis/i.test(r.uraian) || String(r.kodeObjek) === '4' },
      ];
      const totM = Array(12).fill(0);
      let grand = 0;
      const body = cats.map((c, idx) => {
        const perM = Array(12).fill(0);
        mx.rows.filter(c.match).forEach((r) => r.perM.forEach((v, i) => { perM[i] += v; }));
        const sum = perM.reduce((s, v, i) => { totM[i] += v; return s + v; }, 0);
        grand += sum;
        return `<tr>${idx === 0 ? `<td rowspan="3" class="center">1</td><td rowspan="3" class="center">${esc(m.puskesmas.replace('UPTD PUSKESMAS ', ''))}</td>` : ''}<td>${c.label}</td>${perM.map((v) => `<td class="num">${v ? fmtNum(v) : '-'}</td>`).join('')}<td class="num"><b>${fmtNum(sum)}</b></td></tr>`;
      }).join('');
      return `
        <div style="text-align:center;font-weight:800;font-size:10.5pt;margin-bottom:8px;">DAFTAR REKAPITULASI PERSALINAN, RAWAT INAP, DAN PROLANIS BPJS ${esc(m.puskesmas)} TAHUN ${yr}</div>
        <table class="doc-table rekap-12">
          <thead>
            <tr><th rowspan="2">No.</th><th rowspan="2">PUSKESMAS</th><th rowspan="2">JENIS</th><th colspan="12">BULAN</th><th rowspan="2">JUMLAH</th></tr>
            <tr>${BULAN_SHORT.map((mn) => `<th>${mn}</th>`).join('')}</tr>
          </thead>
          <tbody>
            ${body}
            <tr class="row-subtotal"><td colspan="3" class="center"><b>JUMLAH</b></td>${totM.map((v) => `<td class="num"><b>${v ? fmtNum(v) : '-'}</b></td>`).join('')}<td class="num"><b>${fmtNum(grand)}</b></td></tr>
          </tbody>
        </table>
        ${renderTtd(m, tglCetak)}
      `;
    }

    // 9. REKAP RETRIBUSI (auto dari Kasir Harian + Master Tarif)
    if (docType === 'REKAP_RETRIBUSI') {
      const countByKode = {};
      d.kasirList.forEach((k) => {
        const key = String(k.kodePoli || '').trim().toUpperCase();
        if (!key) return;
        countByKode[key] = (countByKode[key] || 0) + 1;
      });
      let sumQty = 0, sumS = 0, sumP = 0, sumB = 0, sumO = 0, sumTot = 0;
      const rows = d.tarifList.map((t, idx) => {
        const qty = countByKode[String(t.kodeSingkat).toUpperCase()] || 0;
        const jS = qty * t.jasaSarana;
        const jP = qty * t.jasaPelayanan;
        const jB = qty * t.bakhp;
        const jO = qty * t.obat;
        const jTot = jS + jP + jB + jO;
        sumQty += qty; sumS += jS; sumP += jP; sumB += jB; sumO += jO; sumTot += jTot;
        return `
          <tr>
            <td class="center">${idx + 1}</td>
            <td>${esc(t.namaPelayanan)}</td>
            <td class="center">${qty || ''}</td>
            <td class="num">${fmtNum(t.jasaSarana)}</td><td class="num">${fmtNum(t.jasaPelayanan)}</td><td class="num">${fmtNum(t.bakhp)}</td><td class="num">${fmtNum(t.obat)}</td>
            <td class="num">${jS ? fmtNum(jS) : '-'}</td><td class="num">${jP ? fmtNum(jP) : '-'}</td><td class="num">${jB ? fmtNum(jB) : '-'}</td><td class="num">${jO ? fmtNum(jO) : '-'}</td>
            <td class="num">${jTot ? fmtNum(jTot) : '-'}</td><td class="num">${jTot ? fmtNum(jTot) : '-'}</td>
          </tr>`;
      }).join('');
      return `
        <div style="text-align:center;font-weight:800;font-size:10pt;">LAPORAN PENDAPATAN RETRIBUSI PELAYANAN KESEHATAN</div>
        <div style="text-align:center;font-weight:800;font-size:9.5pt;">DI ${esc(m.puskesmas)} KABUPATEN SINTANG TAHUN ${yr}</div>
        <div style="text-align:center;font-size:8pt;margin-bottom:6px;">Berdasarkan Peraturan Bupati Kabupaten Sintang Nomor 1 Tahun 2024 • Rekap Bulan ${namaBulan} ${yr}</div>
        <table class="doc-table rekap-12">
          <thead>
            <tr>
              <th rowspan="2">NO</th><th rowspan="2">JENIS PELAYANAN PEMERIKSAAN</th><th rowspan="2">JML</th>
              <th colspan="4">KOMPONEN BIAYA PEMERIKSAAN</th>
              <th colspan="4">JUMLAH KOMPONEN BIAYA</th>
              <th rowspan="2">TOTAL PUNGUTAN</th><th rowspan="2">TOTAL SETORAN</th>
            </tr>
            <tr>
              <th>Jasa Sarana</th><th>Jasa Pelayanan</th><th>BAKHP</th><th>Obat</th>
              <th>Sarana</th><th>Pelayanan</th><th>BAKHP</th><th>Obat</th>
            </tr>
          </thead>
          <tbody>
            ${rows || '<tr><td colspan="13" class="center">Belum ada master tarif retribusi.</td></tr>'}
            <tr class="row-subtotal">
              <td colspan="2" class="center"><b>TOTAL</b></td><td class="center"><b>${sumQty}</b></td>
              <td colspan="4"></td>
              <td class="num"><b>${fmtNum(sumS)}</b></td><td class="num"><b>${fmtNum(sumP)}</b></td><td class="num"><b>${fmtNum(sumB)}</b></td><td class="num"><b>${fmtNum(sumO)}</b></td>
              <td class="num"><b>${fmtNum(sumTot)}</b></td><td class="num"><b>${fmtNum(sumTot)}</b></td>
            </tr>
          </tbody>
        </table>
        ${renderTtd(m, tglCetak)}
      `;
    }

    // 10. REKAP JKN (Kapitasi)
    if (docType === 'REKAP_JKN') {
      const jknRows = mx.rows.filter((r) => /kapitasi|jkn/i.test(r.uraian) || String(r.kodeObjek) === '3');
      const target = jknRows.reduce((s, r) => s + r.paguTarget, 0);
      const perM = Array(12).fill(0);
      jknRows.forEach((r) => r.perM.forEach((v, i) => { perM[i] += v; }));
      const total = perM.reduce((s, v) => s + v, 0);
      const pct = target > 0 ? ((total / target) * 100).toFixed(2) : '0.00';
      return `
        <div style="text-align:center;font-weight:800;font-size:10.5pt;margin-bottom:8px;">DAFTAR REKAPITULASI PENDAPATAN DANA KAPITASI JKN ${esc(m.puskesmas)} TAHUN ${yr}</div>
        <table class="doc-table rekap-12">
          <thead>
            <tr><th rowspan="2">No.</th><th rowspan="2">Puskesmas</th><th rowspan="2">Target Pendapatan</th><th colspan="12">BULAN</th><th rowspan="2">Realisasi</th><th rowspan="2">%</th></tr>
            <tr>${BULAN_SHORT.map((mn) => `<th>${mn}</th>`).join('')}</tr>
          </thead>
          <tbody>
            <tr>
              <td class="center">1</td><td>${esc(m.puskesmas)}</td><td class="num">${fmtNum(target)}</td>
              ${perM.map((v) => `<td class="num">${v ? fmtNum(v) : '-'}</td>`).join('')}
              <td class="num"><b>${fmtNum(total)}</b></td><td class="center"><b>${pct}%</b></td>
            </tr>
            <tr class="row-subtotal"><td colspan="2" class="center"><b>Jumlah</b></td><td class="num"><b>${fmtNum(target)}</b></td>${perM.map((v) => `<td class="num"><b>${v ? fmtNum(v) : '-'}</b></td>`).join('')}<td class="num"><b>${fmtNum(total)}</b></td><td class="center"><b>${pct}%</b></td></tr>
          </tbody>
        </table>
        ${renderTtd(m, tglCetak)}
      `;
    }

    // 11. STS BULANAN | 12. STS TRIWULAN | 13. STS TAHUNAN
    if (docType === 'STS_BULANAN' || docType === 'STS_TRIWULAN' || docType === 'STS_TAHUNAN') {
      const qIdx = Math.floor((moNum - 1) / 3);
      const qStart = qIdx * 3 + 1;
      const qEnd = qStart + 2;

      let list = [];
      let title = '';
      let prevSum = 0;

      if (docType === 'STS_BULANAN') {
        list = d.bkuList.filter((b) => b.pengeluaran > 0);
        if (!list.length) list = d.bkuList.filter((b) => b.penerimaan > 0);
        title = `REKAP STS BULAN ${namaBulan.toUpperCase()} ${yr}`;
      } else if (docType === 'STS_TRIWULAN') {
        list = d.allBku.filter((b) => {
          if (!b.tanggal.startsWith(yr)) return false;
          const m = parseInt(b.tanggal.slice(5, 7), 10);
          return m >= qStart && m <= qEnd && b.pengeluaran > 0;
        });
        prevSum = d.allBku
          .filter((b) => b.tanggal.startsWith(yr) && parseInt(b.tanggal.slice(5, 7), 10) < qStart && b.pengeluaran > 0)
          .reduce((s, b) => s + b.pengeluaran, 0);
        title = `REKAP STS TRIWULAN ${ROMAWI[qIdx]} (${BULAN_INDO[qStart - 1].toUpperCase()} s/d ${BULAN_INDO[qEnd - 1].toUpperCase()} ${yr})`;
      } else {
        list = d.allBku.filter((b) => b.tanggal.startsWith(yr) && b.pengeluaran > 0);
        title = `REKAP STS TAHUN ${yr}`;
      }

      const tot = list.reduce((s, b) => s + (b.pengeluaran > 0 ? b.pengeluaran : b.penerimaan), 0);
      const rows = list.length
        ? list.map((b, i) => `
            <tr>
              <td class="center">${i + 1}</td>
              <td>${esc(b.uraian)}</td>
              <td class="center" style="white-space:nowrap;">${esc(fmtTglIndo(b.tanggal))}</td>
              <td class="center">${esc(b.noStsBukti || '-')}</td>
              <td class="num">${fmtDecZero(b.pengeluaran > 0 ? b.pengeluaran : b.penerimaan)}</td>
            </tr>`).join('')
        : '<tr><td colspan="5" class="center">Belum ada setoran STS pada periode ini.</td></tr>';

      return `
        ${renderKopHtml(m)}
        <div style="text-align:center;font-weight:800;font-size:10.5pt;margin-bottom:8px;">${title}</div>
        <table class="doc-table" style="font-size:7.8pt;">
          <thead><tr><th style="width:36px;">NO.</th><th>KETERANGAN</th><th style="width:95px;">TANGGAL SETOR</th><th style="width:90px;">NO. STS / BUKTI</th><th style="width:115px;">JUMLAH (Rp.)</th></tr></thead>
          <tbody>
            <tr class="col-num-row"><td>1</td><td>2</td><td>3</td><td>4</td><td>5</td></tr>
            ${rows}
            <tr class="row-subtotal"><td colspan="4" class="center"><b>JUMLAH</b></td><td class="num"><b>${fmtDecZero(tot)}</b></td></tr>
            ${docType === 'STS_TRIWULAN' ? `
              <tr><td colspan="4">Jumlah Sebelum Triwulan Ini</td><td class="num">${fmtDecZero(prevSum)}</td></tr>
              <tr class="row-yellow"><td colspan="4"><b>Jumlah Kumulatif s/d Triwulan ${ROMAWI[qIdx]} ${yr}</b></td><td class="num"><b>${fmtDecZero(tot + prevSum)}</b></td></tr>
            ` : ''}
          </tbody>
        </table>
        ${renderTtd(m, tglCetak)}
      `;
    }

    // 14. STS RETRIBUSI / SLIP SETORAN (per transaksi setor bulan ini)
    const slips = d.bkuList.filter((b) => b.pengeluaran > 0);
    const items = slips.length ? slips : [{
      noStsBukti: noSurat || '1',
      kodeRekening: '4.1.02.01.01.0001',
      uraian: `PENDAPATAN PELAYANAN KESEHATAN ${m.puskesmas} BULAN ${namaBulan.toUpperCase()} ${yr}`,
      penerimaan: d.summary.totalMasukBulan,
      pengeluaran: d.summary.totalMasukBulan,
      tanggal: tglCetak,
    }];

    return items.map((s) => {
      const amt = s.pengeluaran > 0 ? s.pengeluaran : s.penerimaan;
      return `
        <div class="sts-slip">
          ${renderKopHtml(m)}
          <div style="text-align:center;font-weight:800;font-size:11pt;">SURAT TANDA SETORAN</div>
          <div style="text-align:center;font-weight:700;font-size:9.5pt;margin-bottom:8px;">( S T S )</div>
          <div style="font-size:8.5pt;margin-bottom:6px;line-height:1.45;">
            <div>STS NO. : <b>${esc(s.noStsBukti || '-')}</b></div>
            <div>Harap diterima uang sebesar : <b>${fmtRp(amt)}</b></div>
            <div>(Dengan huruf) : <b><i>${esc(terbilang(amt).toUpperCase())} RUPIAH</i></b></div>
          </div>
          <table class="doc-table" style="font-size:8pt;">
            <thead><tr><th style="width:36px;">No.</th><th style="width:140px;">Kode Rekening</th><th>Uraian Rincian Obyek</th><th style="width:115px;">Jumlah (Rp.)</th></tr></thead>
            <tbody>
              <tr><td class="center">1</td><td>${esc(s.kodeRekening || '-')}</td><td>${esc(s.uraian)}</td><td class="num">${fmtDecZero(amt)}</td></tr>
              <tr class="row-subtotal"><td colspan="3" class="center"><b>J u m l a h</b></td><td class="num"><b>${fmtDecZero(amt)}</b></td></tr>
            </tbody>
          </table>
          <div style="text-align:right;font-size:8pt;margin-top:6px;">Uang tersebut diterima pada tanggal : <b>${esc(fmtTglIndo(s.tanggal))}</b></div>
          ${renderTtd(m, s.tanggal)}
        </div>
      `;
    }).join('');
  }

  function buildDashboardTableHtml(mx, searchQuery) {
    const q = (searchQuery || '').trim().toLowerCase();
    const list = q
      ? mx.rows.filter(
          (r) =>
            String(r.kodeRekening || '').toLowerCase().includes(q) ||
            String(r.uraian || '').toLowerCase().includes(q) ||
            String(r.kodeObjek || '').toLowerCase().includes(q)
        )
      : mx.rows;

    const badgeCls = (p) => (p >= 80 ? 'high' : p >= 40 ? 'mid' : 'low');
    const barCls = (p) => (p >= 80 ? '' : p >= 40 ? 'warn' : 'low');

    const rowsHtml = list.length
      ? list.map((r) => `
          <tr>
            <td style="white-space:nowrap;font-weight:600;">${esc(r.kodeRekening)}</td>
            <td style="min-width:190px;"><b>${esc(r.uraian)}</b><br><span class="text-muted" style="font-size:10px;">Objek ${esc(r.kodeObjek)} • ${esc(r.unitLayanan)}</span></td>
            <td class="num" style="white-space:nowrap;">${fmtNum(r.paguTarget)}</td>
            ${r.perM.map((v) => `<td class="num" style="white-space:nowrap;">${v ? fmtNum(v) : '<span style="color:#cbd5e1">-</span>'}</td>`).join('')}
            <td class="num" style="white-space:nowrap;font-weight:700;color:#0f766e;">${fmtNum(r.real)}</td>
            <td class="num" style="white-space:nowrap;font-weight:600;color:${r.sisaTarget < 0 ? '#15803d' : '#b45309'};">${fmtNum(r.sisaTarget)}</td>
            <td style="white-space:nowrap;text-align:center;">
              <div class="rev-bar-wrap"><div class="rev-bar-fill ${barCls(r.pct)}" style="width:${Math.min(100, r.pct)}%"></div></div>
              <span class="rev-pct-pill ${badgeCls(r.pct)}">${r.pct.toFixed(1)}%</span>
            </td>
          </tr>`).join('')
      : `<tr><td colspan="18" class="center text-muted" style="padding:18px;">Tidak ada jenis penerimaan yang cocok.</td></tr>`;

    return `
      <table class="rev-rekap-table">
        <thead>
          <tr>
            <th rowspan="2" style="min-width:110px;">KODE REKENING</th>
            <th rowspan="2" style="min-width:210px;">JENIS PENERIMAAN</th>
            <th rowspan="2" style="min-width:95px;">TARGET (Rp)</th>
            <th colspan="12">REALISASI PER BULAN (${esc(mx.yr)})</th>
            <th rowspan="2" style="min-width:95px;">REALISASI (Rp)</th>
            <th rowspan="2" style="min-width:95px;">SISA TARGET</th>
            <th rowspan="2" style="min-width:125px;">CAPAIAN</th>
          </tr>
          <tr>${BULAN_SHORT.map((mn) => `<th style="min-width:68px;">${mn}</th>`).join('')}</tr>
        </thead>
        <tbody>
          ${rowsHtml}
          <tr class="rev-row-total">
            <td colspan="2" class="center">TOTAL PENERIMAAN TA ${esc(mx.yr)}</td>
            <td class="num" style="white-space:nowrap;">${fmtNum(mx.totPagu)}</td>
            ${mx.totM.map((v) => `<td class="num" style="white-space:nowrap;">${v ? fmtNum(v) : '-'}</td>`).join('')}
            <td class="num" style="white-space:nowrap;">${fmtNum(mx.totReal)}</td>
            <td class="num" style="white-space:nowrap;">${fmtNum(mx.totPagu - mx.totRealSd)}</td>
            <td class="center" style="white-space:nowrap;">${mx.totPct.toFixed(1)}%</td>
          </tr>
        </tbody>
      </table>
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

    const mx = computeRevenueMatrix(d);
    const maxBar = Math.max(1, ...mx.totM);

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

    const isLandscape = isLandscapeDoc(mState.docType);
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
          <button class="mod-side-btn ${mState.activeTab === 'dashboard' ? 'active' : ''}" data-rev-tab="dashboard">📊 1. Dashboard &amp; Rekap 12 Bln</button>
          <button class="mod-side-btn ${mState.activeTab === 'kasir' ? 'active' : ''}" data-rev-tab="kasir">🧾 2. Kasir Harian</button>
          <button class="mod-side-btn ${mState.activeTab === 'bku' ? 'active' : ''}" data-rev-tab="bku">📒 3. BKU &amp; Setor STS</button>
          <button class="mod-side-btn ${mState.activeTab === 'master' ? 'active' : ''}" data-rev-tab="master">⚙️ 4. Tarif &amp; Rekening Pagu</button>
          <button class="mod-side-btn ${mState.activeTab === 'print' ? 'active' : ''}" data-rev-tab="print">🖨️ 5. Cetak Laporan F4</button>
        </aside>

        <div class="mod-content">
          <div class="card no-print">
            <div class="form-grid" style="align-items:end;">
              <div class="field" style="margin:0"><label>Filter Bulan Laporan</label><input type="month" id="rev-filter-bulan" value="${esc(d.activeMonth)}"></div>
              <div><button class="btn btn-outline" id="rev-btn-refresh" style="width:100%">🔄 Muat Ulang Data</button></div>
            </div>
          </div>

          <div class="rev-kpi-grid mt-18 no-print">
            <div class="rev-kpi-card rev-kpi-teal">
              <span>Target Pendapatan ${esc(mx.yr)}</span>
              <strong>${fmtRp(mx.totPagu)}</strong>
              <small>${d.rekeningList.length} jenis rekening pendapatan</small>
            </div>
            <div class="rev-kpi-card rev-kpi-blue">
              <span>Realisasi s.d. Bulan Ini</span>
              <strong>${fmtRp(mx.allSdTerima)}</strong>
              <small>Bulan ini: ${fmtRp(d.summary.totalMasukBulan)} (${d.summary.jumlahPasienBulan} pasien)</small>
            </div>
            <div class="rev-kpi-card rev-kpi-purple">
              <span>Capaian Realisasi</span>
              <strong>${mx.totPct.toFixed(1)}%</strong>
              <small>Sisa target: ${fmtRp(mx.totPagu - mx.totRealSd)}</small>
            </div>
            <div class="rev-kpi-card rev-kpi-amber">
              <span>Saldo Kas / Belum Disetor</span>
              <strong>${fmtRp(mx.allSdTerima - mx.allSdSetor)}</strong>
              <small>Total disetor STS: ${fmtRp(mx.allSdSetor)}</small>
            </div>
          </div>

          ${mState.activeTab === 'dashboard' ? `
            <div class="card no-print" style="margin-bottom:16px;">
              <div class="inline-actions" style="justify-content:space-between;margin-bottom:10px;">
                <h3 style="margin:0;">📈 Grafik Realisasi Penerimaan Bulanan (TA ${esc(mx.yr)})</h3>
                <span class="pill pill-teal">Otomatis dari Input Kasir &amp; BKU</span>
              </div>
              <div class="rev-month-chart">
                ${mx.totM.map((v, i) => `
                  <div class="rev-month-col" title="${BULAN_INDO[i]}: ${fmtRp(v)}">
                    <div style="font-size:9px;color:#475569;font-weight:700;">${v > 0 ? (v >= 1000000 ? (v / 1000000).toFixed(1) + 'jt' : Math.round(v / 1000) + 'rb') : ''}</div>
                    <div class="rev-month-bar" style="height:${v > 0 ? Math.max(8, Math.round((v / maxBar) * 86)) : 4}px;${v <= 0 ? 'opacity:0.25;' : ''}"></div>
                    <div class="rev-month-lbl">${BULAN_SHORT[i]}</div>
                  </div>
                `).join('')}
              </div>
            </div>

            <div class="card no-print">
              <div class="inline-actions" style="justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;flex-wrap:wrap;">
                <div>
                  <h3 style="margin:0;">📊 Rekapitulasi Jenis Penerimaan, Realisasi &amp; Capaian (TA ${esc(mx.yr)})</h3>
                  <div class="text-muted" style="font-size:12px;margin-top:2px;">Data terisi otomatis setiap kali ada input di Kasir Harian atau BKU/STS.</div>
                </div>
                <div class="inline-actions" style="gap:8px;flex-wrap:wrap;">
                  <input id="rev-dash-search" type="search" value="${esc(mState.dashSearch)}" placeholder="🔍 Cari kode atau jenis..." style="min-width:200px;padding:7px 11px;border:1px solid var(--border);border-radius:8px;font-size:13px;">
                  <button class="btn btn-primary btn-sm" id="rev-btn-goto-kasir">➕ Input Kasir</button>
                  <button class="btn btn-outline btn-sm" id="rev-btn-goto-lra">🖨 Cetak LRA F4</button>
                </div>
              </div>
              <div class="table-wrap" id="rev-dash-table-wrap">
                ${buildDashboardTableHtml(mx, mState.dashSearch)}
              </div>
            </div>
          ` : ''}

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
                  <div class="field"><label>Kode Rekening</label><input name="kodeRekening" placeholder="4.1.02.01.01.0001"></div>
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
                  <div class="field"><label>BAKHP</label><input name="bakhp" value="0"></div>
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
                  <div class="field"><label>Kode Rekening</label><input name="kodeRekening" required placeholder="4.1.02.01.01.0001"></div>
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
              <div class="inline-actions no-print" style="justify-content:space-between;margin-bottom:12px;">
                <h3 style="margin:0;">Pratinjau &amp; Cetak Resmi F4 (14 Format SPJ Penerimaan)</h3>
                <span class="orient-pill">Orientasi: F4 ${isLandscape ? 'Landscape' : 'Portrait'}</span>
              </div>
              <div class="print-toolbar no-print">
                <div class="field" style="margin:0"><label>Jenis Laporan</label>
                  <select id="rev-print-type">
                    <option value="SURAT_PENGANTAR" ${mState.docType === 'SURAT_PENGANTAR' ? 'selected' : ''}>1. Surat Pengantar (Portrait)</option>
                    <option value="BUKU_BANTU" ${mState.docType === 'BUKU_BANTU' ? 'selected' : ''}>2. Buku Pembantu Perincian Obyek (Portrait • 1 Hal/Rek)</option>
                    <option value="BKU" ${mState.docType === 'BKU' ? 'selected' : ''}>3. Buku Kas Umum / BKU (Portrait)</option>
                    <option value="SPJ" ${mState.docType === 'SPJ' ? 'selected' : ''}>4. SPJ Pendapatan Fungsional (Landscape)</option>
                    <option value="PENGESAHAN" ${mState.docType === 'PENGESAHAN' ? 'selected' : ''}>5. Pengesahan Pertanggungjawaban (Landscape)</option>
                    <option value="REG_KAS" ${mState.docType === 'REG_KAS' ? 'selected' : ''}>6. Register Penutupan Kas (Portrait)</option>
                    <option value="LRA" ${mState.docType === 'LRA' ? 'selected' : ''}>7. Laporan Realisasi Anggaran / LRA (Landscape)</option>
                    <option value="REKAP_BPJS" ${mState.docType === 'REKAP_BPJS' ? 'selected' : ''}>8. Rekap Klaim BPJS (Landscape)</option>
                    <option value="REKAP_RETRIBUSI" ${mState.docType === 'REKAP_RETRIBUSI' ? 'selected' : ''}>9. Rekap Retribusi Perbup (Landscape)</option>
                    <option value="REKAP_JKN" ${mState.docType === 'REKAP_JKN' ? 'selected' : ''}>10. Rekap Kapitasi JKN (Landscape)</option>
                    <option value="STS_BULANAN" ${mState.docType === 'STS_BULANAN' ? 'selected' : ''}>11. Rekap STS Bulanan (Portrait)</option>
                    <option value="STS_TRIWULAN" ${mState.docType === 'STS_TRIWULAN' ? 'selected' : ''}>12. Rekap STS Triwulan (Portrait)</option>
                    <option value="STS_TAHUNAN" ${mState.docType === 'STS_TAHUNAN' ? 'selected' : ''}>13. Rekap STS Tahunan (Portrait)</option>
                    <option value="STS_RETRIBUSI" ${mState.docType === 'STS_RETRIBUSI' ? 'selected' : ''}>14. Slip Surat Tanda Setoran / STS (Portrait)</option>
                  </select>
                </div>
                <div class="field" style="margin:0"><label>No. Surat</label><input id="rev-print-no" value="3"></div>
                <div class="field" style="margin:0"><label>Tanggal Cetak</label><input type="date" id="rev-print-tgl" value="${tglCetakDefault}"></div>
                <button class="btn btn-primary" id="rev-btn-print">🖨️ Cetak / PDF</button>
              </div>
              <div class="preview-stage">
                <div id="rev-f4-paper" class="f4-paper ${isLandscape ? 'landscape' : 'portrait'}">
                  ${buildPrintHtml(mState.docType, '3', tglCetakDefault)}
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

    container.querySelector('#rev-btn-goto-kasir')?.addEventListener('click', () => {
      mState.activeTab = 'kasir';
      renderUI(container);
    });
    container.querySelector('#rev-btn-goto-lra')?.addEventListener('click', () => {
      mState.activeTab = 'print';
      mState.docType = 'LRA';
      renderUI(container);
    });

    container.querySelector('#rev-dash-search')?.addEventListener('input', (e) => {
      mState.dashSearch = e.target.value;
      const wrap = container.querySelector('#rev-dash-table-wrap');
      if (wrap) {
        wrap.innerHTML = buildDashboardTableHtml(computeRevenueMatrix(mState.data), mState.dashSearch);
      }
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
      const isLandscape = isLandscapeDoc(mState.docType);
      paper.className = `f4-paper ${isLandscape ? 'landscape' : 'portrait'}`;
      paper.innerHTML = buildPrintHtml(mState.docType, no, tgl);
      const pill = container.querySelector('.orient-pill');
      if (pill) pill.textContent = `Orientasi: F4 ${isLandscape ? 'Landscape' : 'Portrait'}`;
    };
    container.querySelector('#rev-print-type')?.addEventListener('change', updatePrint);
    container.querySelector('#rev-print-no')?.addEventListener('input', updatePrint);
    container.querySelector('#rev-print-tgl')?.addEventListener('change', updatePrint);
    container.querySelector('#rev-btn-print')?.addEventListener('click', () => {
      const isLandscape = isLandscapeDoc(mState.docType);
      const isCompact = ['SPJ', 'PENGESAHAN'].includes(mState.docType);
      const margin = isCompact ? '7mm 9mm' : mState.docType === 'BUKU_BANTU' ? '8mm 12mm' : '12mm';
      let s = document.getElementById('spj-dynamic-page-style');
      if (!s) { s = document.createElement('style'); s.id = 'spj-dynamic-page-style'; document.head.appendChild(s); }
      s.textContent = `@media print { @page { size: F4 ${isLandscape ? 'landscape' : 'portrait'}; margin: ${margin}; } }`;
      window.print();
    });
  }

  window.SPJ_MODUL_B = {
    async mount(container, { toast }) {
      mState.toast = toast || (() => {});
      mState.data = null;
      mState.activeTab = 'dashboard';
      mState.editingKasir = null;
      mState.printKwitansiItem = null;
      mState.dashSearch = '';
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
