/**
 * Modul A: SPJ Bendahara Pengeluaran (E-SPJ & BKU Terpadu)
 * Format print F4 disesuaikan dengan PDF resmi UPTD Puskesmas Mensiku (BLUD & Non-BLUD).
 * - Default tab saat masuk: Pagu & Rekap Belanja 12 Bulan (terintegrasi).
 * - BKU hanya menampilkan baris transaksi yang ada angka (bruto > 0).
 * - Semua format lain tampil FULL beserta blok subtotal, pajak & tanda tangan.
 */
(function () {
  const NAMA_BULAN = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];

  let mState = {
    data: null,
    activeTab: 'accounts', // Default: Dashboard terpadu Pagu & Rekap Belanja 12 Bulan
    isAdmin: false,
    docType: 'REKAP_BULANAN',
    editingAccount: null,
    showAccountForm: false,
    accountSearch: '',
    toast: () => {},
  };

  const esc = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const fmtRp = (num) =>
    'Rp ' + Number(num || 0).toLocaleString('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

  const fmtAcc = (num) => {
    const n = Number(num || 0);
    if (Math.abs(n) < 0.005) return '-';
    return n.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const fmtAccZero = (num) =>
    Number(num || 0).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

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

  function buildFilterQuery(f) {
    const params = new URLSearchParams();
    if (f.bulan) params.set('bulan', String(f.bulan));
    if (f.tahun) params.set('tahun', String(f.tahun));
    if (f.jenisDana) params.set('jenisDana', f.jenisDana);
    if (f.katNonBlud) params.set('katNonBlud', f.katNonBlud);
    return params.toString();
  }

  async function fetchData(overrideFilter = {}) {
    const current = mState.data?.filter || {};
    const merged = { ...current, ...overrideFilter };
    const qs = buildFilterQuery(merged);
    const res = await window.SPJ_API.get(`/api/apps/PENGELUARAN/data${qs ? '?' + qs : ''}`);
    mState.data = res;
    mState.isAdmin = res.role === 'ADMIN';
    return res;
  }

  // Kop Resmi 1 Logo Kiri (Sesuai contoh PDF)
  function renderKopHtml(m) {
    const a = m.assets || {};
    const left = a.logoPemkab
      ? `<img src="${esc(a.logoPemkab)}" alt="Logo Pemkab">`
      : `<div class="logo-fallback">LOGO<br>SINTANG</div>`;
    return `
      <div class="kop-box">
        <div class="logo-slot">${left}</div>
        <div class="kop-text">
          <div class="l1">${esc(m.pemda || 'PEMERINTAH KABUPATEN SINTANG')}</div>
          <div class="l2">${esc(m.dinas || 'DINAS KESEHATAN')}</div>
          <div class="l3">${esc(m.puskesmas || 'UPTD PUSKESMAS MENSIKU')}</div>
          <div class="l4">${esc(m.alamat || 'Jalan Lintas Sintang - Ketungau Kecamatan Binjai Hulu')}</div>
        </div>
        <div class="logo-spacer"></div>
      </div>
    `;
  }

  function renderSignSpace(m, role) {
    const a = m.assets || {};
    if (role === 'kpa') {
      const cap = a.capKapus ? `<img src="${esc(a.capKapus)}" alt="Cap" class="ttd-cap-img">` : '';
      const ttd = a.ttdKapus ? `<img src="${esc(a.ttdKapus)}" alt="TTD KPA" class="ttd-overlay-img">` : '';
      return `<div class="ttd-sign-space">${cap}${ttd}</div>`;
    }
    const ttdBend = a.ttdBendahara ? `<img src="${esc(a.ttdBendahara)}" alt="TTD Bendahara" class="ttd-overlay-img">` : '';
    return `<div class="ttd-sign-space">${ttdBend}</div>`;
  }

  function renderTtdDuaKolom(m, tglCetak, leftTitle, rightTitle) {
    const instTitle = m.puskesmasTitle || m.puskesmas;
    return `
      <div class="ttd-grid">
        <div class="ttd-col">
          <div>Mengetahui,</div>
          <div>${leftTitle || `Kepala ${esc(instTitle)}<br>Kabupaten Sintang`}</div>
          ${renderSignSpace(m, 'kpa')}
          <div><b><u>${esc(m.kpa?.nama || '-')}</u></b></div>
          <div>${esc(m.kpa?.pangkat || '')}</div>
          <div>NIP. ${esc(m.kpa?.nip || '-')}</div>
        </div>
        <div class="ttd-col">
          <div>${esc(m.kotaTtd)}, ${esc(tglCetak)}</div>
          <div>${rightTitle || `Bendahara Pengeluaran Pembantu<br>${esc(instTitle)}`}</div>
          ${renderSignSpace(m, 'bend')}
          <div><b><u>${esc(m.bendahara?.nama || '-')}</u></b></div>
          <div>${esc(m.bendahara?.pangkat || '')}</div>
          <div>NIP. ${esc(m.bendahara?.nip || '-')}</div>
        </div>
      </div>
    `;
  }

  function getCumulativeTotals(d, dana, katNon) {
    let laluTerima = 0, laluKeluar = 0, sdTerima = 0, sdKeluar = 0;
    d.allTransactions.forEach((t) => {
      const cocok = t.jenisDana === dana && (dana === 'BLUD' || katNon === 'SEMUA NON BLUD' || t.tipe === 'PENERIMAAN' || t.kelompok === katNon);
      if (!cocok) return;
      if (t.bulan <= d.filter.bulan) {
        if (t.tipe === 'PENERIMAAN') sdTerima += t.bruto;
        else sdKeluar += t.bruto;
      }
      if (t.bulan < d.filter.bulan) {
        if (t.tipe === 'PENERIMAAN') laluTerima += t.bruto;
        else laluKeluar += t.bruto;
      }
    });
    return { laluTerima, laluKeluar, sdTerima, sdKeluar, saldoSd: sdTerima - sdKeluar };
  }

  function buildPrintHtml(docType, noSurat, tglCetak) {
    const d = mState.data;
    const m = d.meta;
    const dana = d.filter.jenisDana;
    const katNon = d.filter.katNonBlud;
    const instTitle = m.puskesmasTitle || m.puskesmas;
    const labelDana = dana === 'BLUD' ? 'Dana BLUD' : 'Dana Non BLUD';
    const labelSumber = dana === 'BLUD' ? 'Dana BLUD' : katNon === 'SEMUA NON BLUD' ? 'Dana Non BLUD' : `Dana Non BLUD - ${katNon}`;
    const cum = getCumulativeTotals(d, dana, katNon);

    // 1. SURAT PENGANTAR (F4 Portrait)
    if (docType === 'PENGANTAR') {
      return `
        ${renderKopHtml(m)}
        <div style="display:flex;justify-content:flex-end;margin:10px 0 14px;font-size:9.5pt;">
          <div style="width:46%;line-height:1.45;">
            <div>${esc(m.kotaTtd)} : ${esc(tglCetak)}</div>
            <div style="margin-top:8px;padding-left:28px;">K e p a d a</div>
            <div>Yth. ${esc(m.tujuanSurat || 'Kepala BPKAD Kabupaten Sintang')}</div>
            <div style="padding-left:28px;">di -</div>
            <div style="padding-left:44px;">${esc((m.kotaTujuan || 'Sintang').split('').join(' '))}</div>
          </div>
        </div>
        <div style="text-align:center;margin:18px 0 16px;">
          <div style="font-weight:800;text-decoration:underline;font-size:11.5pt;">SURAT PENGANTAR</div>
          <div style="margin-top:3px;font-size:9.5pt;">Nomor : ${esc(m.kodeSurat || '900.1.6.4')}/${esc(noSurat)}/${esc(m.kodeInstansi || 'PKM-MSK')}/${esc(m.bulanRomawi)}/${esc(m.tahun)}</div>
        </div>
        <table class="doc-table" style="font-size:9pt;">
          <thead>
            <tr>
              <th style="width:42px;padding:7px 4px;">No.</th>
              <th style="padding:7px 6px;">Jenis Barang</th>
              <th style="width:100px;padding:7px 4px;">Banyaknya</th>
              <th style="width:180px;padding:7px 6px;">Keterangan</th>
            </tr>
          </thead>
          <tbody>
            <tr class="col-num-row"><td>1</td><td>3</td><td>4</td><td>5</td></tr>
            <tr>
              <td class="center" style="padding:10px 4px;">1</td>
              <td style="padding:10px 8px;line-height:1.5;">
                <div>Laporan Pertanggungjawaban ${esc(labelDana)} Bendahara Pengeluaran Pembantu ${esc(instTitle)} bulan ${esc(m.namaBulan)} ${esc(m.tahun)} yang terdiri atas :</div>
                <div style="padding-left:14px;margin-top:4px;">
                  a. SPJ Belanja Fungsional<br>
                  b. Buku Kas Umum<br>
                  c. Register Penutupan Kas<br>
                  d. Rekap Pajak<br>
                  e. Berita Acara Pemeriksaan Kas<br>
                  f. Rekening Koran
                </div>
              </td>
              <td class="center" style="padding:10px 6px;">1 &nbsp;&nbsp; Berkas</td>
              <td style="padding:10px 8px;line-height:1.45;">Dikirim dengan hormat untuk dapat dipergunakan sebagaimana mestinya.</td>
            </tr>
          </tbody>
        </table>
        <div class="ttd-grid" style="justify-content:flex-end;margin-top:36px;">
          <div class="ttd-col" style="width:48%;">
            <div>Kepala ${esc(instTitle)}</div>
            <div>Kabupaten Sintang</div>
            ${renderSignSpace(m, 'kpa')}
            <div><b><u>${esc(m.kpa?.nama || '-')}</u></b></div>
            <div>${esc(m.kpa?.pangkat || '')}</div>
            <div>NIP. ${esc(m.kpa?.nip || '-')}</div>
          </div>
        </div>
      `;
    }

    // 2. SPJ BELANJA FUNGSIONAL (F4 Landscape — FULL + subtotal + blok Penerimaan/Pengeluaran/Pajak/Saldo Kas)
    if (docType === 'SPJ') {
      const filteredAcc = d.accounts.filter(
        (a) => a.jenisDana === dana && (dana !== 'NON_BLUD' || katNon === 'SEMUA NON BLUD' || a.kelompokFilter === katNon)
      );

      let totPagu = 0, gL = 0, gI = 0, gS = 0, bL = 0, bI = 0, bS = 0, uL = 0, uI = 0, uS = 0, totSd = 0, totSisa = 0;

      // Kelompokkan akun berdasarkan kelompokFilter untuk baris subtotal kuning
      const groups = new Map();
      filteredAcc.forEach((a) => {
        const key = a.kelompokFilter || 'LAINNYA';
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(a);
      });

      const bodyRows = [];
      groups.forEach((list, grpName) => {
        let gp = 0, ggL = 0, ggI = 0, ggS = 0, gbL = 0, gbI = 0, gbS = 0, guL = 0, guI = 0, guS = 0, gTot = 0, gSisa = 0;
        const childHtml = list.map((a) => {
          let iniSpj = 0, laluSpj = 0;
          d.allTransactions.forEach((t) => {
            if (t.tipe !== 'PENGELUARAN' || t.jenisDana !== dana || t.idAkun !== a.id) return;
            if (t.bulan === d.filter.bulan) iniSpj += t.bruto;
            if (t.bulan < d.filter.bulan) laluSpj += t.bruto;
          });
          const j = (a.jenisSpj || 'LS_BARJAS').toUpperCase();
          const isGaji = j.includes('GAJI');
          const isUp = j.includes('UP') || j.includes('GU') || j.includes('TU');
          const rGL = isGaji ? laluSpj : 0, rGI = isGaji ? iniSpj : 0, rGS = rGL + rGI;
          const rBL = !isGaji && !isUp ? laluSpj : 0, rBI = !isGaji && !isUp ? iniSpj : 0, rBS = rBL + rBI;
          const rUL = isUp ? laluSpj : 0, rUI = isUp ? iniSpj : 0, rUS = rUL + rUI;
          const rTot = rGS + rBS + rUS, rSisa = a.pagu - rTot;

          gp += a.pagu; ggL += rGL; ggI += rGI; ggS += rGS; gbL += rBL; gbI += rBI; gbS += rBS; guL += rUL; guI += rUI; guS += rUS; gTot += rTot; gSisa += rSisa;
          totPagu += a.pagu; gL += rGL; gI += rGI; gS += rGS; bL += rBL; bI += rBI; bS += rBS; uL += rUL; uI += rUI; uS += rUS; totSd += rTot; totSisa += rSisa;

          return `
            <tr>
              <td>${esc(a.kodeRek)}</td>
              <td style="padding-left:10px;">${esc(a.uraian)}</td>
              <td class="num">${fmtAcc(a.pagu)}</td>
              <td class="num">${fmtAcc(rGL)}</td><td class="num">${fmtAcc(rGI)}</td><td class="num">${fmtAcc(rGS)}</td>
              <td class="num">${fmtAcc(rBL)}</td><td class="num">${fmtAcc(rBI)}</td><td class="num">${fmtAcc(rBS)}</td>
              <td class="num">${fmtAcc(rUL)}</td><td class="num">${fmtAcc(rUI)}</td><td class="num">${fmtAcc(rUS)}</td>
              <td class="num">${fmtAcc(rTot)}</td><td class="num">${fmtAcc(rSisa)}</td>
            </tr>`;
        }).join('');

        bodyRows.push(`
          <tr class="row-yellow">
            <td></td>
            <td>${esc(grpName)}</td>
            <td class="num">${fmtAcc(gp)}</td>
            <td class="num">${fmtAcc(ggL)}</td><td class="num">${fmtAcc(ggI)}</td><td class="num">${fmtAcc(ggS)}</td>
            <td class="num">${fmtAcc(gbL)}</td><td class="num">${fmtAcc(gbI)}</td><td class="num">${fmtAcc(gbS)}</td>
            <td class="num">${fmtAcc(guL)}</td><td class="num">${fmtAcc(guI)}</td><td class="num">${fmtAcc(guS)}</td>
            <td class="num">${fmtAcc(gTot)}</td><td class="num">${fmtAcc(gSisa)}</td>
          </tr>
          ${childHtml}
        `);
      });

      const taxDefs = [
        ['a. PPN', 'ppn'], ['b. PPh Pasal 21', 'pph21'], ['c. PPh Pasal 22', 'pph22'],
        ['d. PPh Pasal 23', 'pph23'], ['e. PPh Pasal 4 ayat 2', 'pph42'], ['f. Pajak Restoran (PHR)', 'phr'],
        ['g. IWP 2%', 'iwp2'], ['h. IWP 8%', 'iwp8'], ['i. Lain-lain (BPJS 1%)', 'bpjs1'], ['j. JKK & JKM', 'jkkJkm'],
      ];
      let pjkLaluSum = 0, pjkIniSum = 0, pjkSdSum = 0;
      const taxRowsHtml = taxDefs.map(([lbl, key]) => {
        let blnIni = 0, sdBln = 0;
        d.allTransactions.forEach((t) => {
          if (t.jenisDana !== dana) return;
          const v = Number(t.taxes?.[key] || 0);
          if (t.bulan <= d.filter.bulan) sdBln += v;
          if (t.bulan === d.filter.bulan) blnIni += v;
        });
        const lalu = sdBln - blnIni;
        pjkLaluSum += lalu; pjkIniSum += blnIni; pjkSdSum += sdBln;
        return `
          <tr>
            <td></td>
            <td style="padding-left:14px;">${lbl}</td>
            <td class="num">-</td>
            <td class="num">-</td><td class="num">-</td><td class="num">-</td>
            <td class="num">${fmtAcc(lalu)}</td><td class="num">${fmtAcc(blnIni)}</td><td class="num">${fmtAcc(sdBln)}</td>
            <td class="num">-</td><td class="num">-</td><td class="num">-</td>
            <td class="num">${fmtAcc(sdBln)}</td><td class="num">-</td>
          </tr>`;
      }).join('');

      const sp2dLalu = Math.max(0, cum.laluTerima - pjkLaluSum);
      const sp2dIni = Math.max(0, d.summary.penerimaan - pjkIniSum);
      const sp2dSd = sp2dLalu + sp2dIni;

      return `
        <div style="text-align:center;font-weight:800;font-size:10pt;">${esc(m.pemda)}</div>
        <div style="text-align:center;font-weight:800;font-size:10pt;">LAPORAN PERTANGGUNGJAWABAN BENDAHARA PENGELUARAN</div>
        <div style="text-align:center;font-weight:800;font-size:9pt;margin-bottom:6px;">( SPJ BELANJA - FUNGSIONAL ${esc(labelSumber.toUpperCase())} )</div>
        <table style="width:100%;border:none;border-collapse:collapse;margin:2px 0 5px;">
          <tr>
            <td style="border:none;padding:0;vertical-align:top;width:58%;">
              <table class="meta-tight" style="margin:0;font-size:7.6pt;">
                <tr><td class="meta-lbl">UPTD / SKPD</td><td class="meta-sep">:</td><td>${esc(m.puskesmas)}</td></tr>
                <tr><td class="meta-lbl">Kuasa Pengguna Anggaran</td><td class="meta-sep">:</td><td>${esc(m.kpa?.nama || '-')}</td></tr>
                <tr><td class="meta-lbl">Bendahara Pengeluaran Pembantu</td><td class="meta-sep">:</td><td>${esc(m.bendahara?.nama || '-')}</td></tr>
              </table>
            </td>
            <td style="border:none;padding:0;vertical-align:top;">
              <table class="meta-tight" style="margin:0;font-size:7.6pt;">
                <tr><td class="meta-lbl">TAHUN ANGGARAN</td><td class="meta-sep">:</td><td>${esc(m.tahun)}</td></tr>
                <tr><td class="meta-lbl">BULAN</td><td class="meta-sep">:</td><td>${esc(m.bulanKapital)}</td></tr>
              </table>
            </td>
          </tr>
        </table>
        <table class="doc-table spj-full">
          <thead>
            <tr>
              <th rowspan="2" style="width:8.5%;">Kode Rekening</th>
              <th rowspan="2" style="width:20%;">Uraian</th>
              <th rowspan="2" style="width:7%;">Jumlah Anggaran</th>
              <th colspan="3">SPJ - LS Gaji</th>
              <th colspan="3">SPJ - LS Barang &amp; Jasa</th>
              <th colspan="3">SPJ - UP / GU / TU</th>
              <th rowspan="2" style="width:7.5%;">Jumlah SPJ (LS+UP/GU/TU) s.d Bulan Ini</th>
              <th rowspan="2" style="width:6.5%;">Sisa Pagu</th>
            </tr>
            <tr>
              <th>s.d Bulan Lalu</th><th>Bulan Ini</th><th>s.d Bulan Ini</th>
              <th>s.d Bulan Lalu</th><th>Bulan Ini</th><th>s.d Bulan Ini</th>
              <th>s.d Bulan Lalu</th><th>Bulan Ini</th><th>s.d Bulan Ini</th>
            </tr>
          </thead>
          <tbody>
            <tr class="col-num-row"><td>1</td><td>2</td><td>3</td><td>4</td><td>5</td><td>6 (4+5)</td><td>7</td><td>8</td><td>9 (7+8)</td><td>10</td><td>11</td><td>12 (10+11)</td><td>13</td><td>14 (3-13)</td></tr>
            <tr class="row-red">
              <td>1.02.01.2.10</td><td>${dana === 'BLUD' ? 'PENINGKATAN PELAYANAN BLUD' : 'BELANJA NON BLUD'}</td>
              <td class="num">${fmtAcc(totPagu)}</td>
              <td class="num">${fmtAcc(gL)}</td><td class="num">${fmtAcc(gI)}</td><td class="num">${fmtAcc(gS)}</td>
              <td class="num">${fmtAcc(bL)}</td><td class="num">${fmtAcc(bI)}</td><td class="num">${fmtAcc(bS)}</td>
              <td class="num">${fmtAcc(uL)}</td><td class="num">${fmtAcc(uI)}</td><td class="num">${fmtAcc(uS)}</td>
              <td class="num">${fmtAcc(totSd)}</td><td class="num">${fmtAcc(totSisa)}</td>
            </tr>
            ${bodyRows.join('') || '<tr><td colspan="14" class="center">Belum ada akun belanja.</td></tr>'}
            <tr class="row-subtotal">
              <td colspan="2" class="center">JUMLAH</td>
              <td class="num">${fmtAcc(totPagu)}</td>
              <td class="num">${fmtAcc(gL)}</td><td class="num">${fmtAcc(gI)}</td><td class="num">${fmtAcc(gS)}</td>
              <td class="num">${fmtAcc(bL)}</td><td class="num">${fmtAcc(bI)}</td><td class="num">${fmtAcc(bS)}</td>
              <td class="num">${fmtAcc(uL)}</td><td class="num">${fmtAcc(uI)}</td><td class="num">${fmtAcc(uS)}</td>
              <td class="num">${fmtAcc(totSd)}</td><td class="num">${fmtAcc(totSisa)}</td>
            </tr>
            <tr><td></td><td colspan="13"><b>Penerimaan :</b></td></tr>
            <tr><td></td><td style="padding-left:10px;">- SP2D &amp; SKPB (UP/GU/TU/LS)</td><td class="num">-</td><td class="num">-</td><td class="num">-</td><td class="num">-</td><td class="num">${fmtAcc(sp2dLalu)}</td><td class="num">${fmtAcc(sp2dIni)}</td><td class="num">${fmtAcc(sp2dSd)}</td><td class="num">-</td><td class="num">-</td><td class="num">-</td><td class="num">${fmtAcc(sp2dSd)}</td><td class="num">-</td></tr>
            <tr><td></td><td style="padding-left:10px;">- Pemotongan Pajak</td><td colspan="12"></td></tr>
            ${taxRowsHtml}
            <tr class="row-subtotal"><td></td><td>Jumlah Penerimaan</td><td class="num">-</td><td class="num">-</td><td class="num">-</td><td class="num">-</td><td class="num">${fmtAcc(cum.laluTerima)}</td><td class="num">${fmtAcc(d.summary.penerimaan)}</td><td class="num">${fmtAcc(cum.sdTerima)}</td><td class="num">-</td><td class="num">-</td><td class="num">-</td><td class="num">${fmtAcc(cum.sdTerima)}</td><td class="num">-</td></tr>
            <tr><td></td><td colspan="13"><b>Pengeluaran :</b></td></tr>
            <tr><td></td><td style="padding-left:10px;">- SPJ (UP/GU/TU/LS)</td><td class="num">-</td><td class="num">${fmtAcc(gL)}</td><td class="num">${fmtAcc(gI)}</td><td class="num">${fmtAcc(gS)}</td><td class="num">${fmtAcc(bL)}</td><td class="num">${fmtAcc(bI)}</td><td class="num">${fmtAcc(bS)}</td><td class="num">${fmtAcc(uL)}</td><td class="num">${fmtAcc(uI)}</td><td class="num">${fmtAcc(uS)}</td><td class="num">${fmtAcc(totSd)}</td><td class="num">-</td></tr>
            <tr><td></td><td style="padding-left:10px;">- Penyetoran Pajak</td><td colspan="12"></td></tr>
            ${taxRowsHtml}
            <tr class="row-subtotal"><td></td><td>Jumlah Pengeluaran</td><td class="num">-</td><td class="num">${fmtAcc(gL)}</td><td class="num">${fmtAcc(gI)}</td><td class="num">${fmtAcc(gS)}</td><td class="num">${fmtAcc(cum.laluKeluar)}</td><td class="num">${fmtAcc(d.summary.pengeluaran)}</td><td class="num">${fmtAcc(cum.sdKeluar)}</td><td class="num">-</td><td class="num">-</td><td class="num">-</td><td class="num">${fmtAcc(cum.sdKeluar)}</td><td class="num">-</td></tr>
            <tr class="row-yellow"><td></td><td>SALDO KAS</td><td class="num">-</td><td class="num">-</td><td class="num">-</td><td class="num">-</td><td class="num">-</td><td class="num">-</td><td class="num">-</td><td class="num">-</td><td class="num">-</td><td class="num">-</td><td class="num">${fmtAccZero(cum.saldoSd)}</td><td class="num">-</td></tr>
          </tbody>
        </table>
        ${renderTtdDuaKolom(m, tglCetak)}
      `;
    }

    // 3. BUKU KAS UMUM / BKU (F4 Landscape — HANYA menampilkan baris yang ADA ANGKA: bruto > 0)
    if (docType === 'BKU') {
      const nonZeroRows = d.transactions.filter((t) => Math.abs(Number(t.bruto) || 0) > 0);
      const rows = nonZeroRows.length
        ? nonZeroRows.map((t, i) => {
            const masuk = t.tipe === 'PENERIMAAN' ? t.bruto : 0;
            const keluar = t.tipe === 'PENGELUARAN' ? t.bruto : 0;
            return `
              <tr>
                <td class="center">${i + 1}</td>
                <td class="center" style="white-space:nowrap;">${esc(t.tanggalIndo)}</td>
                <td style="white-space:nowrap;">${esc(t.kodeRek || '-')}</td>
                <td>${esc(t.uraian)}</td>
                <td class="num">${masuk ? fmtAccZero(masuk) : ''}</td>
                <td class="num">${keluar ? fmtAccZero(keluar) : ''}</td>
              </tr>`;
          }).join('')
        : `<tr><td colspan="6" class="center">Tidak ada transaksi bernilai pada periode ini.</td></tr>`;

      return `
        <div style="text-align:center;font-weight:800;font-size:10.5pt;">${esc(m.pemda)}</div>
        <div style="text-align:center;font-weight:800;font-size:10.5pt;margin-bottom:8px;">BUKU KAS UMUM ${dana === 'BLUD' ? 'DANA BLUD' : esc(labelSumber.toUpperCase())}</div>
        <table class="meta-tight" style="margin:2px 0 6px;font-size:8.2pt;">
          <tr><td class="meta-lbl">SKPD</td><td class="meta-sep">:</td><td>${esc(m.puskesmas)} KABUPATEN SINTANG</td></tr>
          <tr><td class="meta-lbl">Kuasa Pengguna Anggaran</td><td class="meta-sep">:</td><td>${esc(m.kpa?.nama || '-')}</td></tr>
          <tr><td class="meta-lbl">Bendahara Pengeluaran Pembantu</td><td class="meta-sep">:</td><td>${esc(m.bendahara?.nama || '-')}</td></tr>
        </table>
        <table class="doc-table" style="font-size:7.6pt;">
          <thead>
            <tr>
              <th rowspan="2" style="width:42px;">No Urut</th>
              <th rowspan="2" style="width:80px;">Tanggal</th>
              <th rowspan="2" style="width:140px;">Kode Rekening</th>
              <th rowspan="2">Uraian</th>
              <th style="width:110px;">Penerimaan</th>
              <th style="width:110px;">Pengeluaran</th>
            </tr>
            <tr><th>Rp.</th><th>Rp.</th></tr>
          </thead>
          <tbody>
            <tr class="col-num-row"><td>1</td><td>2</td><td>3</td><td>4</td><td>5</td><td>6</td></tr>
            ${rows}
            <tr class="row-subtotal">
              <td colspan="4" class="center"><b>J u m l a h</b></td>
              <td class="num"><b>${fmtAccZero(d.summary.penerimaan)}</b></td>
              <td class="num"><b>${fmtAccZero(d.summary.pengeluaran)}</b></td>
            </tr>
          </tbody>
        </table>
        <table class="bku-summary-table" style="font-size:8pt;">
          <tr><td style="width:230px;">Jumlah bulan/tanggal</td><td style="width:170px;">: ${esc(tglCetak)}</td><td class="num" style="width:110px;">Rp. ${fmtAccZero(d.summary.penerimaan)}</td><td class="num" style="width:110px;">Rp. ${fmtAccZero(d.summary.pengeluaran)}</td></tr>
          <tr><td>Jumlah sampai bulan lalu/tanggal</td><td>: ${esc(m.tglBulanLalu)}</td><td class="num">Rp. ${fmtAccZero(cum.laluTerima)}</td><td class="num">Rp. ${fmtAccZero(cum.laluKeluar)}</td></tr>
          <tr><td>Jumlah semua s/d tanggal</td><td>: ${esc(tglCetak)}</td><td class="num">Rp. ${fmtAccZero(cum.sdTerima)}</td><td class="num">Rp. ${fmtAccZero(cum.sdKeluar)}</td></tr>
          <tr><td><b>Sisa kas</b></td><td></td><td></td><td class="num"><b>Rp. ${fmtAccZero(cum.saldoSd)}</b></td></tr>
          <tr><td>Oleh kami didapat dalam kas</td><td>: Rp.</td><td class="num"><b>${fmtAccZero(cum.saldoSd)}</b></td><td></td></tr>
          <tr><td></td><td colspan="3"><i>( ${esc(terbilang(cum.saldoSd))} Rupiah )</i></td></tr>
          <tr><td>Terdiri dari : a. Tunai</td><td></td><td class="num">Rp. ${fmtAccZero(cum.saldoSd)}</td><td></td></tr>
          <tr><td style="padding-left:56px;">b. Saldo Bank</td><td></td><td class="num">Rp. 0,00</td><td></td></tr>
          <tr><td style="padding-left:56px;">c. Surat Berharga</td><td></td><td class="num">Rp. 0,00</td><td></td></tr>
        </table>
        ${renderTtdDuaKolom(m, tglCetak, `Kuasa Pengguna Anggaran<br>${esc(instTitle)}`, `Bendahara Pengeluaran Pembantu<br>${esc(instTitle)}`)}
      `;
    }

    // 4. REGISTER PENUTUPAN KAS (F4 Portrait — 1 halaman utuh dengan TTD)
    if (docType === 'REGISTER') {
      const saldoKas = cum.saldoSd;
      const kertas = [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500]
        .map((p, i) => `<tr><td style="width:150px;">${i === 0 ? '1 Uang Kertas :' : ''}</td><td style="width:58px;">Pecahan</td><td style="width:26px;">Rp.</td><td class="num" style="width:60px;">${p.toLocaleString('id-ID')}</td><td class="center" style="width:18px;">=</td><td class="num" style="width:36px;">0</td><td style="width:56px;">Lembar</td><td style="width:24px;">Rp.</td><td class="num" style="width:90px;">-</td></tr>`).join('');
      const logam = [1000, 500, 200, 100, 50, 25]
        .map((p, i) => `<tr><td>${i === 0 ? '2 Uang Logam :' : ''}</td><td>Pecahan</td><td>Rp.</td><td class="num">${p.toLocaleString('id-ID')}</td><td class="center">=</td><td class="num">0</td><td>Keping</td><td>Rp.</td><td class="num">-</td></tr>`).join('');

      return `
        ${renderKopHtml(m)}
        <div style="text-align:center;font-weight:800;font-size:11.5pt;text-decoration:underline;margin-bottom:10px;">REGISTER PENUTUPAN KAS</div>
        <table class="reg-cash-table" style="font-size:8.6pt;line-height:1.35;">
          <tr><td style="width:230px;">Tanggal Penutupan Kas</td><td style="width:10px;">:</td><td>${esc(tglCetak)}</td><td></td></tr>
          <tr><td>Nama Penutup Kas</td><td>:</td><td>${esc(m.bendahara?.nama || '-')}</td><td></td></tr>
          <tr><td>Tanggal Penutupan Kas Yang Lalu</td><td>:</td><td>${esc(m.tglBulanLalu)}</td><td></td></tr>
          <tr><td>Jumlah Transaksi s/d bulan</td><td>:</td><td></td><td></td></tr>
          <tr><td style="padding-left:16px;">- Jumlah Penerimaan s/d tanggal</td><td>:</td><td>${esc(tglCetak)}</td><td class="num">Rp. ${fmtAccZero(cum.sdTerima)}</td></tr>
          <tr><td style="padding-left:16px;">- Jumlah Pengeluaran s/d tanggal</td><td>:</td><td>${esc(tglCetak)}</td><td class="num" style="border-bottom:1px solid #000;">Rp. ${fmtAccZero(cum.sdKeluar)}</td></tr>
          <tr><td style="padding-left:16px;"><b>Saldo Buku</b></td><td></td><td></td><td class="num"><b>Rp. ${fmtAccZero(saldoKas)}</b></td></tr>
          <tr><td style="padding-left:16px;"><b>Saldo Kas</b></td><td></td><td></td><td class="num"><b>Rp. ${fmtAccZero(saldoKas)}</b></td></tr>
        </table>
        <div style="font-size:8.5pt;margin:8px 0 3px;">Terdiri atas</div>
        <table class="reg-cash-table" style="font-size:8.2pt;line-height:1.28;">
          ${kertas}${logam}
          <tr><td colspan="7">3 Kertas berharga dan bagian kas yang diizinkan ordonasi/SP2D, wesel, cek, saldo bank, materai dan sebagainya</td><td>Rp.</td><td class="num" style="border-bottom:1px solid #000;">-</td></tr>
          <tr><td colspan="7" class="num" style="padding-right:12px;"><b>Jumlah</b></td><td><b>Rp.</b></td><td class="num"><b>-</b></td></tr>
          <tr><td colspan="7" class="num" style="padding-right:12px;">Perbedaan Positif</td><td>Rp.</td><td class="num">-</td></tr>
          <tr><td colspan="9" style="padding-top:4px;">4 Penjelasan perbedaan baik positif maupun negatif : -</td></tr>
        </table>
        ${renderTtdDuaKolom(m, tglCetak, `Kepala ${esc(instTitle)}<br>Kabupaten Sintang`, `Bendahara Pengeluaran,`)}
      `;
    }

    // 5. REKAP PAJAK (F4 Landscape)
    if (docType === 'PAJAK') {
      const pjkList = [
        [1, 'PPN', 'ppn'], [2, 'PPh Pasal 21', 'pph21'], [3, 'PPh Pasal 22', 'pph22'],
        [4, 'PPh Pasal 23', 'pph23'], [5, 'PPh Pasal 4 ayat 2', 'pph42'], [6, 'Pajak Restoran (PHR)', 'phr'],
        [7, 'Lain-lain (BPJS 1%)', 'bpjs1'],
      ];
      let sL = 0, sI = 0, sS = 0;
      const rows = pjkList.map(([no, lbl, key]) => {
        let blnIni = 0, sdBln = 0;
        d.allTransactions.forEach((t) => {
          if (t.jenisDana !== dana) return;
          const v = Number(t.taxes?.[key] || 0);
          if (t.bulan <= d.filter.bulan) sdBln += v;
          if (t.bulan === d.filter.bulan) blnIni += v;
        });
        const lalu = sdBln - blnIni;
        sL += lalu; sI += blnIni; sS += sdBln;
        return `<tr><td class="center">${no}</td><td>${lbl}</td><td class="num">${fmtAcc(lalu)}</td><td class="num">${fmtAcc(blnIni)}</td><td class="num">${fmtAcc(sdBln)}</td><td class="num">${fmtAcc(lalu)}</td><td class="num">${fmtAcc(blnIni)}</td><td class="num">${fmtAcc(sdBln)}</td><td class="num">-</td></tr>`;
      }).join('');

      return `
        <div style="text-align:center;font-weight:800;font-size:10.5pt;">${esc(m.pemda)}</div>
        <div style="text-align:center;font-weight:800;font-size:10.5pt;">${esc(m.dinas)}</div>
        <div style="text-align:center;font-weight:800;font-size:10.5pt;">${esc(m.puskesmas)}</div>
        <div style="text-align:center;font-weight:800;font-size:10.5pt;">REKAP PAJAK</div>
        <div style="text-align:center;font-weight:700;font-size:9.5pt;margin-bottom:10px;">S.D BULAN ${esc(m.bulanKapital)} ${esc(m.tahun)}</div>
        <table class="doc-table" style="font-size:8.4pt;">
          <thead>
            <tr>
              <th rowspan="2" style="width:4%;">NO.</th><th rowspan="2" style="width:22%;">URAIAN</th>
              <th colspan="3">PEMOTONGAN</th><th colspan="3">PENYETORAN</th>
              <th rowspan="2" style="width:10%;">SALDO</th>
            </tr>
            <tr>
              <th>JUMLAH S.D<br>BULAN LALU</th><th>JUMLAH<br>BULAN INI</th><th>JUMLAH S.D<br>BULAN INI</th>
              <th>JUMLAH S.D<br>BULAN LALU</th><th>JUMLAH<br>BULAN INI</th><th>JUMLAH S.D<br>BULAN INI</th>
            </tr>
          </thead>
          <tbody>
            <tr class="col-num-row"><td>1</td><td>2</td><td>3</td><td>4</td><td>5=(3+4)</td><td>6</td><td>7</td><td>8=(6+7)</td><td>9=(5-8)</td></tr>
            ${rows}
            <tr class="row-subtotal"><td colspan="2" class="center"><b>JUMLAH</b></td><td class="num"><b>${fmtAcc(sL)}</b></td><td class="num"><b>${fmtAcc(sI)}</b></td><td class="num"><b>${fmtAcc(sS)}</b></td><td class="num"><b>${fmtAcc(sL)}</b></td><td class="num"><b>${fmtAcc(sI)}</b></td><td class="num"><b>${fmtAcc(sS)}</b></td><td class="num"><b>-</b></td></tr>
          </tbody>
        </table>
        ${renderTtdDuaKolom(m, tglCetak)}
      `;
    }

    // 6. BERITA ACARA PEMERIKSAAN KAS (F4 Portrait — tanpa #NAME?)
    if (docType === 'BAP') {
      const saldoKas = cum.saldoSd;
      return `
        ${renderKopHtml(m)}
        <div style="text-align:center;font-weight:800;font-size:11.5pt;margin-bottom:14px;">BERITA ACARA PEMERIKSAAN KAS</div>
        <p style="font-size:9pt;margin-bottom:10px;">
          Pada hari ini <b>${esc(m.hariTutup)}</b> tanggal <b>${esc(m.tglTerbilang)}</b> bulan <b>${esc(m.namaBulan)}</b> tahun <b>${esc(m.tahun)}</b> yang bertanda tangan di bawah ini:
        </p>
        <table class="reg-cash-table" style="font-size:9pt;margin-bottom:10px;">
          <tr><td style="width:140px;padding-left:20px;">Nama lengkap</td><td style="width:12px;">:</td><td>${esc(m.kpa?.nama || '-')}</td></tr>
          <tr><td style="padding-left:20px;">Jabatan</td><td>:</td><td>Kuasa Pengguna Anggaran ${esc(instTitle)}</td></tr>
        </table>
        <p style="font-size:9pt;margin-bottom:10px;">Sesuai dengan Peraturan Menteri Dalam Negeri Republik Indonesia / Peraturan Daerah Nomor 13 Tahun 2006, kami melakukan pemeriksaan setempat pada:</p>
        <table class="reg-cash-table" style="font-size:9pt;margin-bottom:10px;">
          <tr><td style="width:140px;padding-left:20px;">Nama lengkap</td><td style="width:12px;">:</td><td>${esc(m.bendahara?.nama || '-')}</td></tr>
          <tr><td style="padding-left:20px;">Jabatan</td><td>:</td><td>Bendahara Pengeluaran Pembantu ${esc(instTitle)}</td></tr>
        </table>
        <p style="font-size:9pt;margin-bottom:12px;">
          berdasarkan Keputusan Bupati Nomor ${esc(m.skBupati || '-')} Tanggal ${esc(m.tglSkBupati || '-')} tentang penunjukan bendahara ditugaskan mengurus uang berdasarkan hasil pemeriksaan kas serta bukti-bukti yang berada dalam pengurusan itu, kami menemui kenyataan sebagai berikut:
        </p>
        <div style="font-size:9pt;margin-bottom:6px;">Jumlah uang yang kami hitung dihadapan pejabat tersebut adalah:</div>
        <table class="reg-cash-table" style="font-size:9pt;line-height:1.6;">
          <tr><td style="width:340px;padding-left:16px;">a. Uang kertas</td><td style="width:50px;">= Rp.</td><td class="num" style="width:120px;">0,00</td></tr>
          <tr><td style="padding-left:16px;">b. Uang logam</td><td>= Rp.</td><td class="num">0,00</td></tr>
          <tr><td style="padding-left:16px;">c. SP2D dan alat pembayaran lainnya yang belum dicairkan</td><td>= Rp.</td><td class="num">0,00</td></tr>
          <tr><td style="padding-left:16px;">d. Saldo Bank</td><td>= Rp.</td><td class="num">${fmtAccZero(saldoKas)}</td></tr>
          <tr><td style="padding-left:16px;">e. Surat/barang/benda berharga yang diizinkan</td><td>= Rp.</td><td class="num" style="border-bottom:1px solid #000;">0,00</td></tr>
          <tr><td style="padding-left:140px;"><b>Jumlah</b></td><td><b>= Rp.</b></td><td class="num"><b>${fmtAccZero(saldoKas)}</b></td></tr>
          <tr><td style="padding-top:10px;">Saldo uang menurut Buku Kas Umum Daerah, Register dan lain sebagainya berjumlah</td><td style="padding-top:10px;">= Rp.</td><td class="num" style="padding-top:10px;">${fmtAccZero(saldoKas)}</td></tr>
          <tr><td>Perbedaan positif/negatif antara saldo kas dan saldo buku</td><td>= Rp.</td><td class="num">0,00</td></tr>
          <tr><td>Penjelasan perbedaan positif/negatif</td><td>: -</td><td></td></tr>
        </table>
        ${renderTtdDuaKolom(m, tglCetak, `Yang memeriksa,<br>Kuasa Pengguna Anggaran`, `Yang diperiksa,<br>Bendahara Pengeluaran Pembantu`)}
      `;
    }

    // 7. REKAP BELANJA DAN REALISASI 12 BULAN (F4 Landscape — FULL berwarna seperti PDF!)
    const filteredAcc = d.accounts.filter((a) => a.jenisDana === dana && (dana !== 'NON_BLUD' || katNon === 'SEMUA NON BLUD' || a.kelompokFilter === katNon));
    let tPagu = 0, tReal = 0, tSisa = 0;
    const tBulan = Array(12).fill(0);
    const groups = new Map();
    filteredAcc.forEach((a) => {
      const k = a.kelompokFilter || 'LAINNYA';
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(a);
    });

    const grpHtml = [];
    groups.forEach((list, gName) => {
      let gp = 0, gReal = 0, gSisa = 0;
      const gBul = Array(12).fill(0);
      const child = list.map((a) => {
        const perB = Array(12).fill(0);
        d.allTransactions.forEach((t) => {
          if (t.tipe === 'PENGELUARAN' && t.jenisDana === dana && t.idAkun === a.id && t.bulan >= 1 && t.bulan <= 12) {
            perB[t.bulan - 1] += t.bruto;
          }
        });
        const real = perB.reduce((s, v, idx) => { gBul[idx] += v; tBulan[idx] += v; return s + v; }, 0);
        const sisa = a.pagu - real;
        gp += a.pagu; gReal += real; gSisa += sisa;
        tPagu += a.pagu; tReal += real; tSisa += sisa;
        return `<tr><td>${esc(a.kodeRek)}</td><td style="padding-left:8px;">${esc(a.uraian)}</td><td class="num">${fmtAcc(a.pagu)}</td>${perB.map((v) => `<td class="num">${v ? fmtAcc(v) : ''}</td>`).join('')}<td class="num">${fmtAcc(real)}</td><td class="num">${fmtAcc(sisa)}</td></tr>`;
      }).join('');
      const cls = gName.toUpperCase().includes('MODAL') ? 'row-green' : 'row-yellow';
      grpHtml.push(`<tr class="${cls}"><td></td><td>${esc(gName)}</td><td class="num">${fmtAcc(gp)}</td>${gBul.map((v) => `<td class="num">${fmtAcc(v)}</td>`).join('')}<td class="num">${fmtAcc(gReal)}</td><td class="num">${fmtAcc(gSisa)}</td></tr>${child}`);
    });

    return `
      <div style="text-align:center;font-weight:800;font-size:10.5pt;margin-bottom:6px;">REKAP BELANJA DAN REALISASI ${dana === 'BLUD' ? 'BLUD' : 'NON BLUD'} ${esc(m.puskesmas)} TAHUN ${esc(m.tahun)}</div>
      <table class="doc-table rekap-12">
        <thead>
          <tr><th rowspan="2" style="width:7%;">KODE<br>REKENING</th><th rowspan="2" style="width:17%;">URAIAN</th><th rowspan="2" style="width:7%;">PAGU</th><th colspan="12">BULAN</th><th rowspan="2" style="width:7%;">JUMLAH</th><th rowspan="2" style="width:6.5%;">SISA PAGU</th></tr>
          <tr>${[1,2,3,4,5,6,7,8,9,10,11,12].map((n) => `<th>${n}</th>`).join('')}</tr>
        </thead>
        <tbody>
          <tr class="row-red"><td>1.02</td><td>URUSAN PEMERINTAHAN BIDANG KESEHATAN</td><td class="num">${fmtAcc(tPagu)}</td>${tBulan.map((v) => `<td class="num">${fmtAcc(v)}</td>`).join('')}<td class="num">${fmtAcc(tReal)}</td><td class="num">${fmtAcc(tSisa)}</td></tr>
          ${grpHtml.join('') || '<tr><td colspan="17" class="center">Belum ada akun belanja.</td></tr>'}
          <tr class="row-subtotal"><td colspan="2" class="center"><b>JUMLAH</b></td><td class="num"><b>${fmtAcc(tPagu)}</b></td>${tBulan.map((v) => `<td class="num"><b>${fmtAcc(v)}</b></td>`).join('')}<td class="num"><b>${fmtAcc(tReal)}</b></td><td class="num"><b>${fmtAcc(tSisa)}</b></td></tr>
        </tbody>
      </table>
      ${renderTtdDuaKolom(m, tglCetak)}
    `;
  }

  function buildIntegratedRekapTableHtml(d, accountsFiltered, isAdmin, searchQuery) {
    const f = d.filter;
    const dana = f.jenisDana;
    const q = (searchQuery || '').trim().toLowerCase();
    const listToShow = q
      ? accountsFiltered.filter(
          (a) =>
            String(a.kodeRek || '').toLowerCase().includes(q) ||
            String(a.uraian || '').toLowerCase().includes(q) ||
            String(a.kelompokFilter || '').toLowerCase().includes(q) ||
            String(a.id || '').toLowerCase().includes(q)
        )
      : accountsFiltered;

    let tPagu = 0, tReal = 0, tSisa = 0;
    const tBulan = Array(12).fill(0);
    const groups = new Map();
    listToShow.forEach((a) => {
      const k = a.kelompokFilter || 'LAINNYA';
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(a);
    });

    const totalCols = isAdmin ? 18 : 17;
    const grpHtml = [];
    groups.forEach((list, gName) => {
      let gp = 0, gReal = 0, gSisa = 0;
      const gBul = Array(12).fill(0);
      const child = list.map((a) => {
        const perB = Array(12).fill(0);
        d.allTransactions.forEach((t) => {
          if (t.tipe === 'PENGELUARAN' && t.jenisDana === dana && t.idAkun === a.id && t.bulan >= 1 && t.bulan <= 12) {
            perB[t.bulan - 1] += t.bruto;
          }
        });
        const real = perB.reduce((s, v, idx) => { gBul[idx] += v; tBulan[idx] += v; return s + v; }, 0);
        const sisa = a.pagu - real;
        gp += a.pagu; gReal += real; gSisa += sisa;
        tPagu += a.pagu; tReal += real; tSisa += sisa;
        return `<tr>
          <td style="white-space:nowrap;">${esc(a.kodeRek)}</td>
          <td style="padding-left:8px;min-width:190px;">${esc(a.uraian)}</td>
          <td class="num" style="white-space:nowrap;">${fmtAcc(a.pagu)}</td>
          ${perB.map((v) => `<td class="num" style="white-space:nowrap;">${v ? fmtAcc(v) : ''}</td>`).join('')}
          <td class="num" style="white-space:nowrap;font-weight:600;">${fmtAcc(real)}</td>
          <td class="num" style="white-space:nowrap;font-weight:600;">${fmtAcc(sisa)}</td>
          ${isAdmin ? `<td class="center" style="white-space:nowrap;"><div class="inline-actions" style="flex-wrap:nowrap;gap:4px;"><button class="btn btn-outline btn-sm" style="padding:3px 7px;font-size:11px;" data-exp-edit-acc="${esc(a.id)}">✏ Edit</button><button class="btn btn-danger btn-sm" style="padding:3px 7px;font-size:11px;" data-exp-del-acc="${esc(a.id)}">Hapus</button></div></td>` : ''}
        </tr>`;
      }).join('');
      const isModal = gName.toUpperCase().includes('MODAL');
      const grpBg = isModal
        ? 'background:linear-gradient(135deg,#dcfce7,#bbf7d0)!important;color:#14532d!important;font-weight:700;'
        : 'background:linear-gradient(135deg,#e0f2fe,#bae6fd)!important;color:#0c4a6e!important;font-weight:700;';
      const grpPct = gp > 0 ? ((gReal / gp) * 100).toFixed(1) : '0.0';
      grpHtml.push(`<tr class="rev-row-grp">
        <td style="${grpBg}"></td>
        <td style="${grpBg}">${esc(gName)} <span style="font-size:9.5px;opacity:0.85;">(${grpPct}%)</span></td>
        <td class="num" style="white-space:nowrap;${grpBg}">${fmtAcc(gp)}</td>
        ${gBul.map((v) => `<td class="num" style="white-space:nowrap;${grpBg}">${fmtAcc(v)}</td>`).join('')}
        <td class="num" style="white-space:nowrap;${grpBg}">${fmtAcc(gReal)}</td>
        <td class="num" style="white-space:nowrap;${grpBg}">${fmtAcc(gSisa)}</td>
        ${isAdmin ? `<td style="${grpBg}"></td>` : ''}
      </tr>${child}`);
    });

    const pct = tPagu > 0 ? ((tReal / tPagu) * 100).toFixed(1) : '0.0';
    return {
      count: listToShow.length,
      tPagu,
      tReal,
      tSisa,
      tBulan,
      pct,
      html: `
        <table class="rev-rekap-table" style="font-size:11px;">
          <thead>
            <tr>
              <th rowspan="2" style="min-width:110px;">KODE<br>REKENING</th>
              <th rowspan="2" style="min-width:210px;">URAIAN</th>
              <th rowspan="2" style="min-width:95px;">PAGU (Rp)</th>
              <th colspan="12">BULAN REALISASI (${esc(d.meta.tahun)})</th>
              <th rowspan="2" style="min-width:95px;">JUMLAH<br>REALISASI</th>
              <th rowspan="2" style="min-width:95px;">SISA PAGU</th>
              ${isAdmin ? `<th rowspan="2" style="min-width:105px;">AKSI</th>` : ''}
            </tr>
            <tr>${[1,2,3,4,5,6,7,8,9,10,11,12].map((n) => `<th style="min-width:68px;">${n}</th>`).join('')}</tr>
          </thead>
          <tbody>
            <tr class="rev-row-total" style="background:linear-gradient(135deg,#0f172a,#0f766e)!important;">
              <td style="background:#0f172a!important;color:#fff!important;">1.02</td>
              <td style="background:#0f172a!important;color:#fff!important;">URUSAN PEMERINTAHAN BIDANG KESEHATAN (${pct}%)</td>
              <td class="num" style="white-space:nowrap;background:#0f172a!important;color:#fef08a!important;">${fmtAcc(tPagu)}</td>
              ${tBulan.map((v) => `<td class="num" style="white-space:nowrap;background:#0f172a!important;color:#e2e8f0!important;">${fmtAcc(v)}</td>`).join('')}
              <td class="num" style="white-space:nowrap;background:#0f172a!important;color:#5eead4!important;">${fmtAcc(tReal)}</td>
              <td class="num" style="white-space:nowrap;background:#0f172a!important;color:#fde68a!important;">${fmtAcc(tSisa)}</td>
              ${isAdmin ? `<td style="background:#0f172a!important;"></td>` : ''}
            </tr>
            ${grpHtml.join('') || `<tr><td colspan="${totalCols}" class="center" style="padding:18px;">Tidak ada akun belanja yang cocok.</td></tr>`}
            <tr class="rev-row-total">
              <td colspan="2" class="center"><b>TOTAL KESELURUHAN (${pct}%)</b></td>
              <td class="num" style="white-space:nowrap;"><b>${fmtAcc(tPagu)}</b></td>
              ${tBulan.map((v) => `<td class="num" style="white-space:nowrap;"><b>${fmtAcc(v)}</b></td>`).join('')}
              <td class="num" style="white-space:nowrap;"><b>${fmtAcc(tReal)}</b></td>
              <td class="num" style="white-space:nowrap;"><b>${fmtAcc(tSisa)}</b></td>
              ${isAdmin ? '<td></td>' : ''}
            </tr>
          </tbody>
        </table>
      `,
    };
  }

  function renderUI(container) {
    const d = mState.data;
    if (!d) {
      container.innerHTML = `<div class="card"><p class="text-muted">Memuat data Modul A (SPJ Bendahara Pengeluaran)...</p></div>`;
      return;
    }

    const f = d.filter;
    const isAdmin = mState.isAdmin;
    const mmStr = String(f.bulan).padStart(2, '0');
    const defaultDate = `${f.tahun}-${mmStr}-15`;

    const monthOpts = NAMA_BULAN.map((nm, i) => `<option value="${i + 1}" ${f.bulan === i + 1 ? 'selected' : ''}>${i + 1} - ${nm}</option>`).join('');
    const katOpts = ['SEMUA NON BLUD', 'Belanja Gaji dan Tunjangan ASN', 'Belanja Gaji PPPK Paruh Waktu', 'Belanja Tenaga Kesehatan Kontrak', 'Belanja BOK']
      .map((k) => `<option value="${esc(k)}" ${f.katNonBlud === k ? 'selected' : ''}>${esc(k)}</option>`).join('');

    const accountsFiltered = d.accounts.filter((a) => a.jenisDana === f.jenisDana && (f.jenisDana !== 'NON_BLUD' || f.katNonBlud === 'SEMUA NON BLUD' || a.kelompokFilter === f.katNonBlud));
    const accOpts = accountsFiltered.length
      ? accountsFiltered.map((a) => `<option value="${esc(a.id)}">[${esc(a.kelompokFilter)}] ${esc(a.kodeRek)} - ${esc(a.uraian)}</option>`).join('')
      : `<option value="">-- Belum ada akun, tambahkan di tab Pagu & Rekap --</option>`;

    const txRows = d.transactions.length
      ? d.transactions.map((t, i) => `
          <tr>
            <td class="center">${i + 1}</td>
            <td style="white-space:nowrap">${esc(t.tanggalIndo)}</td>
            <td><span class="pill ${t.tipe === 'PENERIMAAN' ? 'pill-green' : 'pill-amber'}">${esc(t.tipe)}</span></td>
            <td>${esc(t.kodeRek || '-')}<br><span class="text-muted">${esc(t.bukti || '')}</span></td>
            <td>${esc(t.uraian)}</td>
            <td class="num">${fmtRp(t.bruto)}</td>
            <td class="num">${fmtRp(t.totalPajak)}</td>
            ${isAdmin ? `<td><button class="btn btn-danger btn-sm" data-exp-del-tx="${t.id}">Hapus</button></td>` : ''}
          </tr>`).join('')
      : `<tr><td colspan="${isAdmin ? 8 : 7}" class="center text-muted">Belum ada transaksi pada bulan ini.</td></tr>`;

    const ea = mState.editingAccount;
    const rekapIntegrated = buildIntegratedRekapTableHtml(d, accountsFiltered, isAdmin, mState.accountSearch);

    const activeAccDana = ea?.jenisDana || f.jenisDana;
    const kelompokOpts = activeAccDana === 'BLUD'
      ? ['BELANJA PEGAWAI BLUD', 'Belanja Barang Pakai Habis', 'Belanja Jasa Kantor', 'Belanja Iuran Jaminan/Asuransi', 'Belanja Sewa', 'Belanja Kursus/Pelatihan, Sosialisasi, Bimbingan Teknis serta Pendidikan dan Pelatihan', 'Belanja Pemeliharaan', 'Belanja Perjalanan Dinas', 'BELANJA MODAL']
      : ['Belanja Gaji dan Tunjangan ASN', 'Belanja Gaji PPPK Paruh Waktu', 'Belanja Tenaga Kesehatan Kontrak', 'Belanja BOK'];
    if (ea?.kelompokFilter && !kelompokOpts.includes(ea.kelompokFilter)) {
      kelompokOpts.unshift(ea.kelompokFilter);
    }

    const noSuratDefault = f.jenisDana === 'BLUD' ? d.meta.noSpjBlud : d.meta.noSpjNon;
    const isLandscape = ['SPJ', 'BKU', 'REKAP_BULANAN', 'PAJAK'].includes(mState.docType);
    const a = d.meta.assets || {};
    const cek = (v) => (v ? '✅' : '⬜');

    container.innerHTML = `
      <div class="mod-layout">
        <aside class="mod-sidebar no-print">
          <div class="mod-sidebar-title">Menu SPJ Pengeluaran</div>
          <button class="mod-side-btn ${mState.activeTab === 'accounts' ? 'active' : ''}" data-exp-tab="accounts">📊 1. Pagu &amp; Rekap 12 Bulan</button>
          <button class="mod-side-btn ${mState.activeTab === 'input' ? 'active' : ''}" data-exp-tab="input">✍️ 2. Transaksi BKU &amp; SPJ</button>
          <button class="mod-side-btn ${mState.activeTab === 'print' ? 'active' : ''}" data-exp-tab="print">🖨️ 3. Cetak Laporan F4</button>
        </aside>

        <div class="mod-content">
          <div class="card no-print">
            <div class="form-grid" style="align-items:end;">
              <div class="field" style="margin:0"><label>Filter Bulan</label><select id="exp-filter-bulan">${monthOpts}</select></div>
              <div class="field" style="margin:0"><label>Jenis Dana</label><select id="exp-filter-dana"><option value="BLUD" ${f.jenisDana === 'BLUD' ? 'selected' : ''}>Dana BLUD</option><option value="NON_BLUD" ${f.jenisDana === 'NON_BLUD' ? 'selected' : ''}>Dana Non-BLUD</option></select></div>
              <div class="field" style="margin:0;${f.jenisDana === 'NON_BLUD' ? '' : 'display:none;'}"><label>Kategori Non-BLUD</label><select id="exp-filter-kat">${katOpts}</select></div>
              <div><button class="btn btn-outline" id="exp-btn-refresh" style="width:100%">🔄 Muat Ulang Data</button></div>
            </div>
          </div>

          <div class="rev-kpi-grid mt-18 no-print">
            <div class="rev-kpi-card rev-kpi-teal">
              <span>Total Pagu ${f.jenisDana === 'BLUD' ? 'BLUD' : 'Non-BLUD'}</span>
              <strong>${fmtRp(rekapIntegrated.tPagu)}</strong>
              <small>${rekapIntegrated.count} akun belanja aktif • TA ${esc(f.tahun)}</small>
            </div>
            <div class="rev-kpi-card rev-kpi-blue">
              <span>Total Realisasi TA ${esc(f.tahun)}</span>
              <strong>${fmtRp(rekapIntegrated.tReal)}</strong>
              <small>Bulan ${esc(d.meta.namaBulan)}: ${fmtRp(d.summary.pengeluaran)}</small>
            </div>
            <div class="rev-kpi-card rev-kpi-purple">
              <span>Serapan &amp; Sisa Pagu</span>
              <strong>${rekapIntegrated.pct}%</strong>
              <small>Sisa: ${fmtRp(rekapIntegrated.tSisa)}</small>
            </div>
            <div class="rev-kpi-card rev-kpi-amber">
              <span>Saldo Kas &amp; Pajak Bln Ini</span>
              <strong>${fmtRp(d.summary.saldo)}</strong>
              <small>Masuk: ${fmtRp(d.summary.penerimaan)} • Pajak: ${fmtRp(d.summary.pajak)}</small>
            </div>
          </div>

      ${mState.activeTab === 'input' ? `
        <div class="card no-print">
          <h3>Input Transaksi Penerimaan &amp; Pengeluaran</h3>
          ${!isAdmin ? `<div class="notice notice-warn">Mode Lihat Saja (VIEWER). Hubungi Super Admin jika butuh akses input/edit.</div>` : `
          <form id="exp-form-tx">
            <div class="form-grid">
              <div class="field"><label>Tanggal</label><input type="date" name="tanggal" value="${defaultDate}" required></div>
              <div class="field"><label>Jenis Dana</label><select name="jenisDana"><option value="BLUD" ${f.jenisDana === 'BLUD' ? 'selected' : ''}>BLUD</option><option value="NON_BLUD" ${f.jenisDana === 'NON_BLUD' ? 'selected' : ''}>NON_BLUD</option></select></div>
              <div class="field"><label>Tipe Transaksi</label><select name="tipe" id="exp-tx-tipe"><option value="PENGELUARAN">PENGELUARAN</option><option value="PENERIMAAN">PENERIMAAN</option></select></div>
              <div class="field" id="exp-tx-akun-wrap"><label>Akun Belanja</label><select name="idAkun">${accOpts}</select></div>
            </div>
            <div class="form-grid">
              <div class="field"><label>No. Bukti / SKPB / SP2D</label><input name="bukti" placeholder="16/SKPB-PKM/2026"></div>
              <div class="field"><label>Nominal Bruto (Rp)</label><input type="number" name="bruto" min="0" step="0.01" required placeholder="0"></div>
              <div class="field"><label>Status Pajak</label><select name="statusPajak"><option value="SUDAH SETOR">SUDAH SETOR</option><option value="BELUM SETOR">BELUM SETOR</option></select></div>
            </div>
            <div class="field"><label>Uraian Transaksi BKU</label><input name="uraian" required placeholder="Uraian lengkap transaksi..."></div>
            <div class="form-grid">
              <div class="field"><label>PPN</label><input type="number" name="ppn" step="0.01" value="0"></div>
              <div class="field"><label>PPh 21</label><input type="number" name="pph21" step="0.01" value="0"></div>
              <div class="field"><label>PPh 22</label><input type="number" name="pph22" step="0.01" value="0"></div>
              <div class="field"><label>PPh 23</label><input type="number" name="pph23" step="0.01" value="0"></div>
              <div class="field"><label>PPh 4(2)</label><input type="number" name="pph42" step="0.01" value="0"></div>
              <div class="field"><label>PHR</label><input type="number" name="phr" step="0.01" value="0"></div>
              <div class="field"><label>IWP 2%</label><input type="number" name="iwp2" step="0.01" value="0"></div>
              <div class="field"><label>IWP 8%</label><input type="number" name="iwp8" step="0.01" value="0"></div>
              <div class="field"><label>BPJS 1%</label><input type="number" name="bpjs1" step="0.01" value="0"></div>
              <div class="field"><label>JKK &amp; JKM</label><input type="number" name="jkkJkm" step="0.01" value="0"></div>
            </div>
            <button type="submit" class="btn btn-primary">💾 Simpan Transaksi ke D1</button>
          </form>`}
        </div>
        <div class="card no-print">
          <h3>Riwayat Transaksi ${esc(d.meta.namaBulan)} ${esc(f.tahun)} (${d.transactions.length})</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>No</th><th>Tanggal</th><th>Tipe</th><th>Rekening / Bukti</th><th>Uraian</th><th class="num">Bruto</th><th class="num">Pajak</th>${isAdmin ? '<th>Aksi</th>' : ''}</tr></thead>
              <tbody>${txRows}</tbody>
            </table>
          </div>
        </div>
      ` : ''}

      ${mState.activeTab === 'accounts' ? `
        ${(mState.showAccountForm || ea) && isAdmin ? `
        <div class="card no-print" id="exp-acc-form-card">
          <div class="inline-actions" style="justify-content:space-between;margin-bottom:10px;">
            <h3 style="margin:0;">${ea ? `✏ Edit Akun Belanja (${esc(ea.id)})` : `➕ Tambah Akun Belanja (${esc(f.jenisDana)})`}</h3>
            <button class="btn btn-outline btn-sm" id="exp-cancel-edit-acc">${ea ? 'Batal Edit' : '✖ Tutup Form'}</button>
          </div>
          <form id="exp-form-acc">
            <div class="form-grid">
              <div class="field"><label>Jenis Dana</label><select name="jenisDana"><option value="BLUD" ${activeAccDana === 'BLUD' ? 'selected' : ''}>BLUD</option><option value="NON_BLUD" ${activeAccDana === 'NON_BLUD' ? 'selected' : ''}>NON_BLUD</option></select></div>
              <div class="field"><label>Kelompok Filter</label><select name="kelompokFilter">${kelompokOpts.map((k) => `<option value="${esc(k)}" ${ea?.kelompokFilter === k ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select></div>
              <div class="field"><label>Jenis SPJ</label><select name="jenisSpj"><option value="LS_BARJAS" ${(ea?.jenisSpj || 'LS_BARJAS') === 'LS_BARJAS' ? 'selected' : ''}>SPJ - LS Barang &amp; Jasa</option><option value="LS_GAJI" ${ea?.jenisSpj === 'LS_GAJI' ? 'selected' : ''}>SPJ - LS Gaji</option><option value="UP_GU_TU" ${ea?.jenisSpj === 'UP_GU_TU' ? 'selected' : ''}>SPJ - UP/GU/TU</option></select></div>
              <div class="field"><label>Pagu Anggaran (Rp)</label><input type="number" name="pagu" min="0" value="${ea ? ea.pagu : 0}" required></div>
              <div class="field"><label>Kode Sub Kegiatan</label><input name="kodeSubKeg" value="${esc(ea?.kodeSubKeg || d.meta.kodeInstansi || '1.02.01.2.10.0001')}"></div>
              <div class="field"><label>Kode Rekening</label><input name="kodeRek" value="${esc(ea?.kodeRek || '')}" required placeholder="5.1.02.01.01.0024"></div>
            </div>
            <div class="field"><label>Uraian Akun Belanja</label><input name="uraian" value="${esc(ea?.uraian || '')}" required placeholder="Nama akun belanja..."></div>
            <button type="submit" class="btn btn-primary">${ea ? '💾 Simpan Perubahan Akun' : '➕ Simpan Akun Baru'}</button>
          </form>
        </div>` : ''}

        <div class="card no-print" style="margin-bottom:16px;">
          <div class="inline-actions" style="justify-content:space-between;margin-bottom:10px;">
            <h3 style="margin:0;">📈 Grafik Realisasi Belanja Bulanan (${f.jenisDana === 'BLUD' ? 'Dana BLUD' : 'Dana Non-BLUD'} TA ${esc(f.tahun)})</h3>
            <span class="pill pill-teal">Otomatis dari Transaksi BKU</span>
          </div>
          <div class="rev-month-chart">
            ${(() => {
              const shortM = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Ags','Sep','Okt','Nov','Des'];
              const maxBar = Math.max(1, ...(rekapIntegrated.tBulan || [0]));
              return (rekapIntegrated.tBulan || Array(12).fill(0)).map((v, i) => `
                <div class="rev-month-col" title="${NAMA_BULAN[i]}: ${fmtRp(v)}">
                  <div style="font-size:9px;color:#475569;font-weight:700;">${v > 0 ? (v >= 1000000 ? (v / 1000000).toFixed(1) + 'jt' : Math.round(v / 1000) + 'rb') : ''}</div>
                  <div class="rev-month-bar" style="height:${v > 0 ? Math.max(8, Math.round((v / maxBar) * 86)) : 4}px;${v <= 0 ? 'opacity:0.25;' : ''}"></div>
                  <div class="rev-month-lbl">${shortM[i]}</div>
                </div>
              `).join('');
            })()}
          </div>
        </div>

        <div class="card no-print">
          <div class="inline-actions" style="justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;flex-wrap:wrap;">
            <div>
              <h3 style="margin:0;">📊 Pagu &amp; Rekap Realisasi 12 Bulan (${f.jenisDana === 'BLUD' ? 'Dana BLUD' : 'Dana Non-BLUD'} TA ${esc(f.tahun)})</h3>
              <div class="text-muted" style="font-size:12px;margin-top:2px;">
                Menampilkan <b>${rekapIntegrated.count}</b> akun • Total Pagu: <b>${fmtRp(rekapIntegrated.tPagu)}</b> • Realisasi: <b>${fmtRp(rekapIntegrated.tReal)}</b> (${rekapIntegrated.pct}%) • Sisa: <b>${fmtRp(rekapIntegrated.tSisa)}</b>
              </div>
            </div>
            <div class="inline-actions" style="gap:8px;flex-wrap:wrap;">
              <input id="exp-acc-search" type="search" value="${esc(mState.accountSearch)}" placeholder="🔍 Cari kode atau uraian..." style="min-width:210px;padding:7px 11px;border:1px solid var(--border);border-radius:8px;font-size:13px;">
              ${isAdmin ? `<button class="btn btn-primary btn-sm" id="exp-btn-toggle-acc-form">${mState.showAccountForm && !ea ? '✖ Tutup Form' : '➕ Tambah Akun'}</button>` : ''}
              <button class="btn btn-outline btn-sm" id="exp-btn-goto-print-rekap">🖨 Cetak Rekap F4</button>
            </div>
          </div>
          <div class="table-wrap" id="exp-rekap-table-wrap">
            ${rekapIntegrated.html}
          </div>
        </div>
      ` : ''}

      ${mState.activeTab === 'print' ? `
        <div class="card">
          <div class="inline-actions no-print" style="justify-content:space-between;margin-bottom:12px;">
            <h3 style="margin:0;">Pratinjau &amp; Cetak Resmi F4 (Sesuai Format PDF UPTD Puskesmas Mensiku)</h3>
            <span class="orient-pill">Orientasi: F4 ${isLandscape ? 'Landscape' : 'Portrait'}</span>
          </div>
          <div class="print-toolbar no-print">
            <div class="field" style="margin:0"><label>Jenis Laporan</label>
              <select id="exp-print-type">
                <option value="PENGANTAR" ${mState.docType === 'PENGANTAR' ? 'selected' : ''}>1. Surat Pengantar (Portrait)</option>
                <option value="SPJ" ${mState.docType === 'SPJ' ? 'selected' : ''}>2. SPJ Belanja Fungsional (Landscape • Full)</option>
                <option value="BKU" ${mState.docType === 'BKU' ? 'selected' : ''}>3. Buku Kas Umum / BKU (Landscape • Baris Berangka Saja)</option>
                <option value="REGISTER" ${mState.docType === 'REGISTER' ? 'selected' : ''}>4. Register Penutupan Kas (Portrait)</option>
                <option value="PAJAK" ${mState.docType === 'PAJAK' ? 'selected' : ''}>5. Rekap Pajak (Landscape)</option>
                <option value="BAP" ${mState.docType === 'BAP' ? 'selected' : ''}>6. Berita Acara Pemeriksaan Kas (Portrait)</option>
                <option value="REKAP_BULANAN" ${mState.docType === 'REKAP_BULANAN' ? 'selected' : ''}>7. Rekap Belanja &amp; Realisasi 12 Bulan (Landscape)</option>
              </select>
            </div>
            <div class="field" style="margin:0"><label>No. Urut Surat</label><input id="exp-print-no" value="${esc(noSuratDefault)}"></div>
            <div class="field" style="margin:0"><label>Tanggal Cetak</label><input id="exp-print-tgl" value="${esc(d.meta.tglLengkap)}"></div>
            <button class="btn btn-primary" id="exp-btn-print">🖨️ Cetak / PDF</button>
          </div>
          <div class="asset-status-bar no-print">
            <span><b>Aset Master Bersama:</b> ${cek(a.logoPemkab)} Logo Pemkab • ${cek(a.capKapus)} Cap • ${cek(a.ttdKapus)} TTD KPA • ${cek(a.ttdBendahara)} TTD Bendahara</span>
          </div>
          <div class="preview-stage">
            <div id="exp-f4-paper" class="f4-paper ${isLandscape ? 'landscape' : 'portrait'}">
              ${buildPrintHtml(mState.docType, noSuratDefault, d.meta.tglLengkap)}
            </div>
          </div>
        </div>
      ` : ''}
        </div>
      </div>
    `;

    bindEvents(container);
  }

  function bindEvents(container) {
    const reloadWithFilter = async () => {
      try {
        await fetchData({
          bulan: Number(container.querySelector('#exp-filter-bulan').value),
          jenisDana: container.querySelector('#exp-filter-dana').value,
          katNonBlud: container.querySelector('#exp-filter-kat')?.value || 'SEMUA NON BLUD',
        });
        renderUI(container);
      } catch (err) {
        mState.toast(err.message, 'error');
      }
    };

    container.querySelector('#exp-filter-bulan')?.addEventListener('change', reloadWithFilter);
    container.querySelector('#exp-filter-dana')?.addEventListener('change', reloadWithFilter);
    container.querySelector('#exp-filter-kat')?.addEventListener('change', reloadWithFilter);
    container.querySelector('#exp-btn-refresh')?.addEventListener('click', reloadWithFilter);

    container.querySelectorAll('[data-exp-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        mState.activeTab = btn.dataset.expTab;
        renderUI(container);
      });
    });

    const tipeSel = container.querySelector('#exp-tx-tipe');
    if (tipeSel) {
      tipeSel.addEventListener('change', () => {
        const wrap = container.querySelector('#exp-tx-akun-wrap');
        if (wrap) wrap.style.display = tipeSel.value === 'PENERIMAAN' ? 'none' : '';
      });
    }

    container.querySelector('#exp-form-tx')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = Object.fromEntries(fd.entries());
      try {
        const res = await window.SPJ_API.post('/api/apps/PENGELUARAN/transactions', payload);
        mState.data = res.dashboard;
        mState.toast(res.message || 'Transaksi tersimpan.', 'success');
        renderUI(container);
      } catch (err) {
        mState.toast(err.message, 'error');
      }
    });

    container.querySelectorAll('[data-exp-del-tx]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Hapus transaksi ini?')) return;
        const qs = buildFilterQuery(mState.data.filter);
        try {
          const res = await window.SPJ_API.del(`/api/apps/PENGELUARAN/transactions/${btn.dataset.expDelTx}?${qs}`);
          mState.data = res.dashboard;
          mState.toast(res.message || 'Transaksi dihapus.', 'success');
          renderUI(container);
        } catch (err) {
          mState.toast(err.message, 'error');
        }
      });
    });

    container.querySelector('#exp-cancel-edit-acc')?.addEventListener('click', () => {
      mState.editingAccount = null;
      mState.showAccountForm = false;
      renderUI(container);
    });

    container.querySelector('#exp-btn-toggle-acc-form')?.addEventListener('click', () => {
      if (mState.editingAccount) {
        mState.editingAccount = null;
        mState.showAccountForm = true;
      } else {
        mState.showAccountForm = !mState.showAccountForm;
      }
      renderUI(container);
      if (mState.showAccountForm) {
        container.querySelector('#exp-acc-form-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });

    container.querySelector('#exp-btn-goto-print-rekap')?.addEventListener('click', () => {
      mState.activeTab = 'print';
      mState.docType = 'REKAP_BULANAN';
      renderUI(container);
    });

    const bindAccountRowActions = (root) => {
      root.querySelectorAll('[data-exp-edit-acc]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const found = mState.data.accounts.find((a) => a.id === btn.dataset.expEditAcc);
          if (found) {
            mState.editingAccount = found;
            mState.showAccountForm = true;
            mState.activeTab = 'accounts';
            renderUI(container);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        });
      });

      root.querySelectorAll('[data-exp-del-acc]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!confirm(`Hapus akun ${btn.dataset.expDelAcc}?`)) return;
          try {
            const res = await window.SPJ_API.del(`/api/apps/PENGELUARAN/accounts/${encodeURIComponent(btn.dataset.expDelAcc)}?bulan=${mState.data.filter.bulan}`);
            if (mState.editingAccount?.id === btn.dataset.expDelAcc) {
              mState.editingAccount = null;
              mState.showAccountForm = false;
            }
            mState.data = res.dashboard;
            mState.toast(res.message || 'Akun dihapus.', 'success');
            renderUI(container);
          } catch (err) {
            mState.toast(err.message, 'error');
          }
        });
      });
    };
    bindAccountRowActions(container);

    container.querySelector('#exp-acc-search')?.addEventListener('input', (e) => {
      mState.accountSearch = e.target.value;
      const d = mState.data;
      const f = d.filter;
      const accountsFiltered = d.accounts.filter((a) => a.jenisDana === f.jenisDana && (f.jenisDana !== 'NON_BLUD' || f.katNonBlud === 'SEMUA NON BLUD' || a.kelompokFilter === f.katNonBlud));
      const wrap = container.querySelector('#exp-rekap-table-wrap');
      if (wrap) {
        const res = buildIntegratedRekapTableHtml(d, accountsFiltered, mState.isAdmin, mState.accountSearch);
        wrap.innerHTML = res.html;
        bindAccountRowActions(wrap);
      }
    });

    container.querySelector('#exp-form-acc')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = Object.fromEntries(fd.entries());
      try {
        let res;
        if (mState.editingAccount) {
          res = await window.SPJ_API.put(`/api/apps/PENGELUARAN/accounts/${encodeURIComponent(mState.editingAccount.id)}?bulan=${mState.data.filter.bulan}`, payload);
        } else {
          res = await window.SPJ_API.post(`/api/apps/PENGELUARAN/accounts?bulan=${mState.data.filter.bulan}`, payload);
        }
        mState.editingAccount = null;
        mState.showAccountForm = false;
        mState.data = res.dashboard;
        mState.toast(res.message || 'Akun tersimpan.', 'success');
        renderUI(container);
      } catch (err) {
        mState.toast(err.message, 'error');
      }
    });

    const updatePreview = () => {
      mState.docType = container.querySelector('#exp-print-type').value;
      const no = container.querySelector('#exp-print-no').value;
      const tgl = container.querySelector('#exp-print-tgl').value;
      const paper = container.querySelector('#exp-f4-paper');
      const isLandscape = ['SPJ', 'BKU', 'REKAP_BULANAN', 'PAJAK'].includes(mState.docType);
      paper.className = `f4-paper ${isLandscape ? 'landscape' : 'portrait'}`;
      paper.innerHTML = buildPrintHtml(mState.docType, no, tgl);
      const pill = container.querySelector('.orient-pill');
      if (pill) pill.textContent = `Orientasi: F4 ${isLandscape ? 'Landscape' : 'Portrait'}`;
    };

    container.querySelector('#exp-print-type')?.addEventListener('change', updatePreview);
    container.querySelector('#exp-print-no')?.addEventListener('input', updatePreview);
    container.querySelector('#exp-print-tgl')?.addEventListener('input', updatePreview);
    container.querySelector('#exp-btn-print')?.addEventListener('click', () => {
      const isLandscape = ['SPJ', 'BKU', 'REKAP_BULANAN', 'PAJAK'].includes(mState.docType);
      let pageStyle = document.getElementById('spj-dynamic-page-style');
      if (!pageStyle) {
        pageStyle = document.createElement('style');
        pageStyle.id = 'spj-dynamic-page-style';
        document.head.appendChild(pageStyle);
      }
      pageStyle.textContent = `@media print { @page { size: F4 ${isLandscape ? 'landscape' : 'portrait'}; margin: 12mm; } }`;
      window.print();
    });
  }

  window.SPJ_MODUL_A = {
    async mount(container, { toast }) {
      mState.toast = toast || (() => {});
      mState.data = null;
      mState.activeTab = 'accounts'; // Langsung buka Dashboard Pagu & Rekap 12 Bulan
      mState.docType = 'REKAP_BULANAN';
      mState.editingAccount = null;
      mState.showAccountForm = false;
      mState.accountSearch = '';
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
