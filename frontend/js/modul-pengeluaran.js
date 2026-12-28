/**
 * Modul A: SPJ Bendahara Pengeluaran (E-SPJ & BKU Terpadu)
 * Menggunakan API Cloudflare Workers + D1 & Master Bersama (Instansi, Pejabat, Aset).
 */
(function () {
  const NAMA_BULAN = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];

  let mState = {
    data: null,
    activeTab: 'input', // input | accounts | print
    isAdmin: false,
    docType: 'PENGANTAR',
    toast: () => {},
  };

  const esc = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const fmtRp = (num) => 'Rp ' + Number(num || 0).toLocaleString('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const fmtNum = (num) => Number(num || 0).toLocaleString('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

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

  function renderKopHtml(m) {
    const a = m.assets || {};
    const left = a.logoPemkab ? `<img src="${esc(a.logoPemkab)}" alt="Logo Pemkab">` : `<div class="logo-fallback">LOGO<br>PEMKAB</div>`;
    const right = a.logoPuskesmas ? `<img src="${esc(a.logoPuskesmas)}" alt="Logo Puskesmas">` : `<div class="logo-fallback">LOGO<br>PKM</div>`;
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
          <div><b>${leftTitle || `Kepala ${esc(instTitle)}<br>Kabupaten Sintang`}</b></div>
          ${renderSignSpace(m, 'kpa')}
          <div><b><u>${esc(m.kpa?.nama || '-')}</u></b></div>
          <div>${esc(m.kpa?.pangkat || '')}</div>
          <div>NIP. ${esc(m.kpa?.nip || '-')}</div>
        </div>
        <div class="ttd-col">
          <div>${esc(m.kotaTtd)}, ${esc(tglCetak)}</div>
          <div><b>${rightTitle || `Bendahara Pengeluaran Pembantu<br>${esc(instTitle)}`}</b></div>
          ${renderSignSpace(m, 'bend')}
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
    const dana = d.filter.jenisDana;
    const katNon = d.filter.katNonBlud;
    const instTitle = m.puskesmasTitle || m.puskesmas;
    const labelSumber = dana === 'BLUD' ? 'Dana BLUD' : katNon === 'SEMUA NON BLUD' ? 'Dana Non BLUD - SEMUA NON BLUD' : `Dana Non BLUD - ${katNon}`;

    if (docType === 'PENGANTAR') {
      return `
        ${renderKopHtml(m)}
        <div style="display:flex;justify-content:flex-end;margin-bottom:12px;">
          <div style="width:48%;">
            <div>${esc(m.kotaTtd)}, ${esc(tglCetak)}</div>
            <div style="margin-top:6px;">Kepada</div>
            <div>Yth. ${esc(m.tujuanSurat)}</div>
            <div>di -</div>
            <div style="padding-left:24px;"><b>${esc(m.kotaTujuan)}</b></div>
          </div>
        </div>
        <div style="text-align:center;margin:16px 0;">
          <div style="font-weight:800;text-decoration:underline;font-size:11pt;">SURAT PENGANTAR</div>
          <div style="margin-top:2px;">Nomor : ${esc(m.kodeSurat)}/${esc(noSurat)}/${esc(m.kodeInstansi)}/${esc(m.bulanRomawi)}/${esc(m.tahun)}</div>
        </div>
        <table class="doc-table">
          <thead>
            <tr>
              <th style="width:45px;">No.</th>
              <th>Jenis Barang / Laporan</th>
              <th style="width:95px;">Banyaknya</th>
              <th style="width:170px;">Keterangan</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td class="center">1.</td>
              <td>
                <div>Laporan Pertanggungjawaban ${esc(labelSumber)} Bendahara Pengeluaran Pembantu ${esc(instTitle)} bulan ${esc(m.namaBulan)} ${esc(m.tahun)} yang terdiri atas :</div>
                <div style="padding-left:14px;margin-top:4px;">
                  a. SPJ Belanja Fungsional<br>
                  b. Buku Kas Umum<br>
                  c. Register Penutupan Kas<br>
                  d. Berita Acara Pemeriksaan Kas<br>
                  e. Rekap Pajak<br>
                  f. Rekap Belanja Bulanan &amp; Rekening Koran
                </div>
              </td>
              <td class="center">1 (Satu) Berkas</td>
              <td>Dikirim dengan hormat untuk dapat dipergunakan sebagaimana mestinya.</td>
            </tr>
          </tbody>
        </table>
        <div class="ttd-grid" style="justify-content:flex-end;">
          <div class="ttd-col">
            <div><b>Kepala ${esc(instTitle)}</b></div>
            <div><b>Kabupaten Sintang</b></div>
            ${renderSignSpace(m, 'kpa')}
            <div><b><u>${esc(m.kpa?.nama || '-')}</u></b></div>
            <div>${esc(m.kpa?.pangkat || '')}</div>
            <div>NIP. ${esc(m.kpa?.nip || '-')}</div>
          </div>
        </div>
      `;
    }

    if (docType === 'BKU') {
      let saldoJalan = 0;
      const rows = d.transactions.length
        ? d.transactions.map((t, i) => {
            const masuk = t.tipe === 'PENERIMAAN' ? t.bruto : 0;
            const keluar = t.tipe === 'PENGELUARAN' ? t.bruto : 0;
            saldoJalan += masuk - keluar;
            return `
              <tr>
                <td class="center">${i + 1}</td>
                <td class="center">${esc(t.tanggalIndo)}</td>
                <td>${esc(t.kodeRek || '-')}</td>
                <td>${esc(t.uraian)}</td>
                <td class="num">${masuk ? fmtNum(masuk) : '-'}</td>
                <td class="num">${keluar ? fmtNum(keluar) : '-'}</td>
                <td class="num">${fmtNum(saldoJalan)}</td>
              </tr>`;
          }).join('')
        : `<tr><td colspan="7" class="center">Tidak ada transaksi pada periode ini.</td></tr>`;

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

      return `
        <div style="text-align:center;font-weight:800;font-size:10.5pt;">${esc(m.pemda)}</div>
        <div style="text-align:center;font-weight:800;font-size:10.5pt;margin-bottom:8px;">BUKU KAS UMUM - ${esc(labelSumber.toUpperCase())}</div>
        <table style="width:100%;font-size:8.5pt;margin-bottom:6px;border:none;">
          <tr><td style="width:185px;border:none;"><b>SKPD</b></td><td style="border:none;">: ${esc(instTitle)}</td><td style="width:105px;border:none;"><b>Bulan</b></td><td style="border:none;">: ${esc(m.namaBulan)} ${esc(m.tahun)}</td></tr>
          <tr><td style="border:none;"><b>Kuasa Pengguna Anggaran</b></td><td style="border:none;">: ${esc(m.kpa?.nama || '-')}</td><td style="border:none;"><b>Sumber Dana</b></td><td style="border:none;">: ${esc(labelSumber)}</td></tr>
          <tr><td style="border:none;"><b>Bendahara Pengeluaran Pembantu</b></td><td style="border:none;">: ${esc(m.bendahara?.nama || '-')}</td><td style="border:none;"><b>Jumlah Baris</b></td><td style="border:none;">: ${d.transactions.length} Transaksi</td></tr>
        </table>
        <table class="doc-table">
          <thead>
            <tr>
              <th style="width:48px;">No</th>
              <th style="width:76px;">Tanggal</th>
              <th style="width:130px;">Kode Rekening</th>
              <th>Uraian</th>
              <th style="width:98px;">Penerimaan (Rp.)</th>
              <th style="width:98px;">Pengeluaran (Rp.)</th>
              <th style="width:98px;">Saldo (Rp.)</th>
            </tr>
          </thead>
          <tbody>
            <tr class="col-num-row"><td>1</td><td>2</td><td>3</td><td>4</td><td>5</td><td>6</td><td>7</td></tr>
            ${rows}
            <tr>
              <td colspan="4" class="center"><b>Jumlah</b></td>
              <td class="num"><b>${d.summary.penerimaan ? fmtNum(d.summary.penerimaan) : '-'}</b></td>
              <td class="num"><b>${d.summary.pengeluaran ? fmtNum(d.summary.pengeluaran) : '-'}</b></td>
              <td class="num"><b>${d.summary.saldo ? fmtNum(d.summary.saldo) : '-'}</b></td>
            </tr>
          </tbody>
        </table>
        <table class="bku-summary-table">
          <tr><td style="width:225px;"><b>Jumlah bulan/tanggal</b></td><td style="width:170px;">${esc(tglCetak)}</td><td class="num" style="width:115px;"><b>${fmtNum(d.summary.penerimaan)}</b></td><td class="num" style="width:115px;"><b>${fmtNum(d.summary.pengeluaran)}</b></td><td></td></tr>
          <tr><td><b>Jumlah sampai bulan lalu</b></td><td>${esc(m.tglBulanLalu)}</td><td class="num"><b>${fmtNum(laluTerima)}</b></td><td class="num"><b>${fmtNum(laluKeluar)}</b></td><td></td></tr>
          <tr><td><b>Jumlah semua s/d tanggal</b></td><td>${esc(tglCetak)}</td><td class="num"><b>${fmtNum(sdTerima)}</b></td><td class="num"><b>${fmtNum(sdKeluar)}</b></td><td></td></tr>
        </table>
        ${renderTtdDuaKolom(m, tglCetak)}
      `;
    }

    if (docType === 'SPJ') {
      const filteredAcc = d.accounts.filter((a) => a.jenisDana === dana && (dana !== 'NON_BLUD' || katNon === 'SEMUA NON BLUD' || a.kelompokFilter === katNon));
      let totPagu = 0, gLalu = 0, gIni = 0, gSd = 0, bLalu = 0, bIni = 0, bSd = 0, uLalu = 0, uIni = 0, uSd = 0, totSpjSd = 0, totSisa = 0;

      const accRows = filteredAcc.map((a) => {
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
        totPagu += a.pagu; gLalu += rGL; gIni += rGI; gSd += rGS; bLalu += rBL; bIni += rBI; bSd += rBS; uLalu += rUL; uIni += rUI; uSd += rUS; totSpjSd += rTot; totSisa += rSisa;
        return `
          <tr>
            <td>${esc(a.kodeRek)}</td>
            <td><b>[${esc(a.kelompokFilter)}]</b> ${esc(a.uraian)}</td>
            <td class="num">${fmtNum(a.pagu)}</td>
            <td class="num">${fmtNum(rGL)}</td><td class="num">${fmtNum(rGI)}</td><td class="num">${fmtNum(rGS)}</td>
            <td class="num">${fmtNum(rBL)}</td><td class="num">${fmtNum(rBI)}</td><td class="num">${fmtNum(rBS)}</td>
            <td class="num">${fmtNum(rUL)}</td><td class="num">${fmtNum(rUI)}</td><td class="num">${fmtNum(rUS)}</td>
            <td class="num">${fmtNum(rTot)}</td><td class="num">${fmtNum(rSisa)}</td>
          </tr>`;
      }).join('');

      return `
        <div style="text-align:center;font-weight:800;font-size:10.5pt;">${esc(m.pemda)}</div>
        <div style="text-align:center;font-weight:800;font-size:10.5pt;">LAPORAN PERTANGGUNGJAWABAN BENDAHARA PENGELUARAN</div>
        <div style="text-align:center;font-weight:800;font-size:9.5pt;margin-bottom:8px;">( SPJ BELANJA - FUNGSIONAL ${esc(labelSumber.toUpperCase())} )</div>
        <table class="doc-table">
          <thead>
            <tr>
              <th rowspan="2">Kode Rekening</th>
              <th rowspan="2">Uraian</th>
              <th rowspan="2">Anggaran</th>
              <th colspan="3">SPJ - LS Gaji</th>
              <th colspan="3">SPJ - LS Barang &amp; Jasa</th>
              <th colspan="3">SPJ - UP/GU/TU</th>
              <th rowspan="2">Jumlah s.d Bln Ini</th>
              <th rowspan="2">Sisa Pagu</th>
            </tr>
            <tr>
              <th>Lalu</th><th>Ini</th><th>s.d Ini</th>
              <th>Lalu</th><th>Ini</th><th>s.d Ini</th>
              <th>Lalu</th><th>Ini</th><th>s.d Ini</th>
            </tr>
          </thead>
          <tbody>
            ${accRows || '<tr><td colspan="14" class="center">Belum ada akun belanja.</td></tr>'}
            <tr>
              <td colspan="2" class="center"><b>JUMLAH BELANJA</b></td>
              <td class="num"><b>${fmtNum(totPagu)}</b></td>
              <td class="num"><b>${fmtNum(gLalu)}</b></td><td class="num"><b>${fmtNum(gIni)}</b></td><td class="num"><b>${fmtNum(gSd)}</b></td>
              <td class="num"><b>${fmtNum(bLalu)}</b></td><td class="num"><b>${fmtNum(bIni)}</b></td><td class="num"><b>${fmtNum(bSd)}</b></td>
              <td class="num"><b>${fmtNum(uLalu)}</b></td><td class="num"><b>${fmtNum(uIni)}</b></td><td class="num"><b>${fmtNum(uSd)}</b></td>
              <td class="num"><b>${fmtNum(totSpjSd)}</b></td><td class="num"><b>${fmtNum(totSisa)}</b></td>
            </tr>
          </tbody>
        </table>
        ${renderTtdDuaKolom(m, tglCetak)}
      `;
    }

    if (docType === 'REGISTER') {
      const saldoKas = d.summary.saldo || 0;
      const kertas = [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500]
        .map((p, i) => `<tr><td style="width:170px;">${i === 0 ? '1 Uang Kertas :' : ''}</td><td>Pecahan Rp.</td><td class="num">${fmtNum(p)}</td><td class="center">=</td><td class="num">0</td><td>Lembar</td><td class="num">-</td></tr>`).join('');
      const logam = [1000, 500, 200, 100, 50, 25]
        .map((p, i) => `<tr><td>${i === 0 ? '2 Uang Logam :' : ''}</td><td>Pecahan Rp.</td><td class="num">${fmtNum(p)}</td><td class="center">=</td><td class="num">0</td><td>Keping</td><td class="num">-</td></tr>`).join('');

      return `
        ${renderKopHtml(m)}
        <div style="text-align:center;font-weight:800;font-size:11.5pt;text-decoration:underline;margin-bottom:12px;">REGISTER PENUTUPAN KAS</div>
        <table class="reg-cash-table">
          <tr><td style="width:230px;">Tanggal Penutupan Kas</td><td>: ${esc(tglCetak)}</td><td></td></tr>
          <tr><td>Nama Penutup Kas</td><td>: ${esc(m.bendahara?.nama || '-')}</td><td></td></tr>
          <tr><td>Tanggal Penutupan Kas Lalu</td><td>: ${esc(m.tglBulanLalu)}</td><td></td></tr>
          <tr><td>- Jumlah Penerimaan s/d tanggal</td><td>: ${esc(tglCetak)}</td><td class="num">Rp. ${fmtNum(d.summary.penerimaan)}</td></tr>
          <tr><td>- Jumlah Pengeluaran s/d tanggal</td><td>: ${esc(tglCetak)}</td><td class="num" style="border-bottom:1px solid #000;">Rp. ${fmtNum(d.summary.pengeluaran)}</td></tr>
          <tr><td><b>Saldo Buku / Saldo Kas</b></td><td></td><td class="num"><b>Rp. ${fmtNum(saldoKas)}</b></td></tr>
        </table>
        <table class="reg-cash-table" style="margin-top:12px;">${kertas}${logam}
          <tr><td colspan="6" class="num"><b>Jumlah / Saldo Bank</b></td><td class="num"><b>Rp. ${fmtNum(saldoKas)}</b></td></tr>
        </table>
        ${renderTtdDuaKolom(m, tglCetak)}
      `;
    }

    if (docType === 'BAP') {
      const saldoKas = d.summary.saldo || 0;
      return `
        ${renderKopHtml(m)}
        <div style="text-align:center;font-weight:800;font-size:11.5pt;margin-bottom:12px;">BERITA ACARA PEMERIKSAAN KAS</div>
        <p style="font-size:9pt;">Pada hari ini ${esc(m.hariTutup)} tanggal ${esc(m.tglTerbilang)} bulan ${esc(m.namaBulan)} tahun ${esc(m.tahun)} yang bertanda tangan di bawah ini:</p>
        <p style="font-size:9pt;padding-left:18px;">Nama: <b>${esc(m.kpa?.nama || '-')}</b> — Jabatan: Kuasa Pengguna Anggaran ${esc(instTitle)}</p>
        <p style="font-size:9pt;">Melakukan pemeriksaan kas setempat pada:</p>
        <p style="font-size:9pt;padding-left:18px;">Nama: <b>${esc(m.bendahara?.nama || '-')}</b> — Jabatan: Bendahara Pengeluaran Pembantu ${esc(instTitle)}</p>
        <p style="font-size:9pt;">Berdasarkan Keputusan Bupati Nomor ${esc(m.skBupati)} tanggal ${esc(m.tglSkBupati)}, hasil pemeriksaan menunjukkan:</p>
        <table class="reg-cash-table">
          <tr><td>a. Uang kertas</td><td class="num">Rp. ${fmtNum(0)}</td></tr>
          <tr><td>b. Uang logam</td><td class="num">Rp. ${fmtNum(0)}</td></tr>
          <tr><td>c. SP2D belum dicairkan</td><td class="num">Rp. ${fmtNum(0)}</td></tr>
          <tr><td>d. Saldo Bank</td><td class="num">Rp. ${fmtNum(saldoKas)}</td></tr>
          <tr><td><b>Jumlah Saldo Kas</b></td><td class="num"><b>Rp. ${fmtNum(saldoKas)}</b></td></tr>
          <tr><td>Saldo menurut BKU</td><td class="num">Rp. ${fmtNum(saldoKas)}</td></tr>
          <tr><td>Perbedaan positif/negatif</td><td class="num">Rp. 0</td></tr>
        </table>
        ${renderTtdDuaKolom(m, tglCetak, `Yang memeriksa,<br>Kepala ${esc(instTitle)}`, `Yang diperiksa,<br>Bendahara Pengeluaran Pembantu`)}
      `;
    }

    if (docType === 'PAJAK') {
      const pjkList = [
        [1, 'PPN', 'ppn'], [2, 'PPh Pasal 21', 'pph21'], [3, 'PPh Pasal 22', 'pph22'],
        [4, 'PPh Pasal 23', 'pph23'], [5, 'PPh 4(2) / PPh 17', 'pph42'], [6, 'Pajak Restoran (PHR)', 'phr'],
        [7, 'IWP 2%', 'iwp2'], [8, 'IWP 8%', 'iwp8'], [9, 'BPJS 1%', 'bpjs1'], [10, 'JKK & JKM', 'jkkJkm'],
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
        return `<tr><td class="center">${no}</td><td>${lbl}</td><td class="num">${fmtNum(lalu)}</td><td class="num">${fmtNum(blnIni)}</td><td class="num">${fmtNum(sdBln)}</td><td class="num">${fmtNum(lalu)}</td><td class="num">${fmtNum(blnIni)}</td><td class="num">${fmtNum(sdBln)}</td><td class="num">0</td></tr>`;
      }).join('');

      return `
        <div style="text-align:center;font-weight:800;font-size:10.5pt;">${esc(m.pemda)} — ${esc(m.puskesmas)}</div>
        <div style="text-align:center;font-weight:800;font-size:10.5pt;margin-bottom:8px;">REKAP PAJAK (${esc(labelSumber.toUpperCase())}) S.D BULAN ${esc(m.bulanKapital)} ${esc(m.tahun)}</div>
        <table class="doc-table">
          <thead>
            <tr>
              <th rowspan="2">NO.</th><th rowspan="2">URAIAN</th>
              <th colspan="3">PEMOTONGAN</th><th colspan="3">PENYETORAN</th>
              <th rowspan="2">SALDO</th>
            </tr>
            <tr><th>Lalu</th><th>Ini</th><th>s.d Ini</th><th>Lalu</th><th>Ini</th><th>s.d Ini</th></tr>
          </thead>
          <tbody>
            ${rows}
            <tr><td colspan="2" class="center"><b>JUMLAH</b></td><td class="num"><b>${fmtNum(sL)}</b></td><td class="num"><b>${fmtNum(sI)}</b></td><td class="num"><b>${fmtNum(sS)}</b></td><td class="num"><b>${fmtNum(sL)}</b></td><td class="num"><b>${fmtNum(sI)}</b></td><td class="num"><b>${fmtNum(sS)}</b></td><td class="num"><b>0</b></td></tr>
          </tbody>
        </table>
        ${renderTtdDuaKolom(m, tglCetak)}
      `;
    }

    // REKAP_BULANAN (12 Bulan)
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Ags', 'Sep', 'Okt', 'Nov', 'Des'];
    const filteredAcc = d.accounts.filter((a) => a.jenisDana === dana && (dana !== 'NON_BLUD' || katNon === 'SEMUA NON BLUD' || a.kelompokFilter === katNon));
    let tPagu = 0, tReal = 0, tSisa = 0;
    const tBulan = Array(12).fill(0);
    const rows = filteredAcc.map((a) => {
      const perB = Array(12).fill(0);
      d.allTransactions.forEach((t) => {
        if (t.tipe === 'PENGELUARAN' && t.jenisDana === dana && t.idAkun === a.id && t.bulan >= 1 && t.bulan <= 12) {
          perB[t.bulan - 1] += t.bruto;
        }
      });
      const real = perB.reduce((s, v, idx) => { tBulan[idx] += v; return s + v; }, 0);
      const sisa = a.pagu - real;
      tPagu += a.pagu; tReal += real; tSisa += sisa;
      return `<tr><td>${esc(a.kodeRek)}</td><td>${esc(a.uraian)}</td><td class="num">${fmtNum(a.pagu)}</td>${perB.map((v) => `<td class="num">${v ? fmtNum(v) : '-'}</td>`).join('')}<td class="num"><b>${fmtNum(real)}</b></td><td class="num"><b>${fmtNum(sisa)}</b></td></tr>`;
    }).join('');

    return `
      <div style="text-align:center;font-weight:800;font-size:10.5pt;">${esc(m.pemda)} — REKAP BELANJA BULANAN (12 BULAN)</div>
      <div style="text-align:center;font-weight:800;font-size:9.5pt;margin-bottom:8px;">${esc(labelSumber.toUpperCase())} — TA ${esc(m.tahun)}</div>
      <table class="doc-table rekap-12">
        <thead>
          <tr><th rowspan="2">Kode Rek</th><th rowspan="2">Uraian</th><th rowspan="2">Pagu</th><th colspan="12">Realisasi Per Bulan</th><th rowspan="2">Realisasi</th><th rowspan="2">Sisa</th></tr>
          <tr>${months.map((mn) => `<th>${mn}</th>`).join('')}</tr>
        </thead>
        <tbody>
          ${rows || '<tr><td colspan="17" class="center">Belum ada akun belanja.</td></tr>'}
          <tr><td colspan="2" class="center"><b>JUMLAH</b></td><td class="num"><b>${fmtNum(tPagu)}</b></td>${tBulan.map((v) => `<td class="num"><b>${v ? fmtNum(v) : '-'}</b></td>`).join('')}<td class="num"><b>${fmtNum(tReal)}</b></td><td class="num"><b>${fmtNum(tSisa)}</b></td></tr>
        </tbody>
      </table>
      ${renderTtdDuaKolom(m, tglCetak)}
    `;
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
      : `<option value="">-- Belum ada akun, tambahkan di tab 2 --</option>`;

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

    const accRows = accountsFiltered.length
      ? accountsFiltered.map((a) => `
          <tr>
            <td><strong>${esc(a.id)}</strong></td>
            <td>${esc(a.kelompokFilter)}</td>
            <td>${esc(a.kodeRek)}</td>
            <td>${esc(a.uraian)}</td>
            <td class="num">${fmtRp(a.pagu)}</td>
            <td class="num">${fmtRp(a.realIni)}</td>
            <td class="num">${fmtRp(a.sisaPagu)}</td>
            ${isAdmin ? `<td><button class="btn btn-danger btn-sm" data-exp-del-acc="${esc(a.id)}">Hapus</button></td>` : ''}
          </tr>`).join('')
      : `<tr><td colspan="${isAdmin ? 8 : 7}" class="center text-muted">Belum ada akun belanja terdaftar.</td></tr>`;

    const kelompokOpts = f.jenisDana === 'BLUD'
      ? ['BELANJA PEGAWAI BLUD', 'Belanja Barang Pakai Habis', 'Belanja Jasa Kantor', 'Belanja Iuran Jaminan/Asuransi', 'Belanja Sewa', 'Belanja Kursus/Pelatihan, Sosialisasi, Bimbingan Teknis serta Pendidikan dan Pelatihan', 'Belanja Pemeliharaan', 'Belanja Perjalanan Dinas', 'BELANJA MODAL']
      : ['Belanja Gaji dan Tunjangan ASN', 'Belanja Gaji PPPK Paruh Waktu', 'Belanja Tenaga Kesehatan Kontrak', 'Belanja BOK'];

    const noSuratDefault = f.jenisDana === 'BLUD' ? d.meta.noSpjBlud : d.meta.noSpjNon;
    const isLandscape = ['SPJ', 'BKU', 'REKAP_BULANAN', 'PAJAK'].includes(mState.docType);
    const a = d.meta.assets || {};
    const cek = (v) => (v ? '✅' : '⬜');

    container.innerHTML = `
      <div class="card no-print">
        <div class="form-grid" style="align-items:end;">
          <div class="field" style="margin:0"><label>Filter Bulan</label><select id="exp-filter-bulan">${monthOpts}</select></div>
          <div class="field" style="margin:0"><label>Jenis Dana</label><select id="exp-filter-dana"><option value="BLUD" ${f.jenisDana === 'BLUD' ? 'selected' : ''}>Dana BLUD</option><option value="NON_BLUD" ${f.jenisDana === 'NON_BLUD' ? 'selected' : ''}>Dana Non-BLUD</option></select></div>
          <div class="field" style="margin:0;${f.jenisDana === 'NON_BLUD' ? '' : 'display:none;'}"><label>Kategori Non-BLUD</label><select id="exp-filter-kat">${katOpts}</select></div>
          <div><button class="btn btn-outline" id="exp-btn-refresh" style="width:100%">🔄 Muat Ulang Data</button></div>
        </div>
      </div>

      <div class="metrics-grid mt-18 no-print">
        <div class="metric-card"><span>Penerimaan Bulan Ini</span><strong>${fmtRp(d.summary.penerimaan)}</strong></div>
        <div class="metric-card"><span>Pengeluaran / SPJ Bulan Ini</span><strong>${fmtRp(d.summary.pengeluaran)}</strong></div>
        <div class="metric-card"><span>Saldo Kas Bulan Ini</span><strong>${fmtRp(d.summary.saldo)}</strong></div>
        <div class="metric-card"><span>Total Potongan Pajak</span><strong>${fmtRp(d.summary.pajak)}</strong></div>
      </div>

      <div class="tabs no-print">
        <button class="tab-btn ${mState.activeTab === 'input' ? 'active' : ''}" data-exp-tab="input">✍️ 1. Transaksi BKU &amp; SPJ</button>
        <button class="tab-btn ${mState.activeTab === 'accounts' ? 'active' : ''}" data-exp-tab="accounts">➕ 2. Akun Belanja &amp; Pagu</button>
        <button class="tab-btn ${mState.activeTab === 'print' ? 'active' : ''}" data-exp-tab="print">🖨️ 3. Pratinjau &amp; Cetak F4 (7 Dokumen)</button>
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
        <div class="card no-print">
          <h3>Tambah Akun Belanja (${esc(f.jenisDana)})</h3>
          ${!isAdmin ? `<div class="notice notice-warn">Mode Lihat Saja (VIEWER).</div>` : `
          <form id="exp-form-acc">
            <div class="form-grid">
              <div class="field"><label>Jenis Dana</label><select name="jenisDana"><option value="BLUD" ${f.jenisDana === 'BLUD' ? 'selected' : ''}>BLUD</option><option value="NON_BLUD" ${f.jenisDana === 'NON_BLUD' ? 'selected' : ''}>NON_BLUD</option></select></div>
              <div class="field"><label>Kelompok Filter</label><select name="kelompokFilter">${kelompokOpts.map((k) => `<option value="${esc(k)}">${esc(k)}</option>`).join('')}</select></div>
              <div class="field"><label>Jenis SPJ</label><select name="jenisSpj"><option value="LS_BARJAS">SPJ - LS Barang &amp; Jasa</option><option value="LS_GAJI">SPJ - LS Gaji</option><option value="UP_GU_TU">SPJ - UP/GU/TU</option></select></div>
              <div class="field"><label>Pagu Anggaran (Rp)</label><input type="number" name="pagu" min="0" value="0" required></div>
              <div class="field"><label>Kode Sub Kegiatan</label><input name="kodeSubKeg" value="${esc(d.meta.kodeInstansi || '1.02.01.2.10.0001')}"></div>
              <div class="field"><label>Kode Rekening</label><input name="kodeRek" required placeholder="5.1.02.01.01.0024"></div>
            </div>
            <div class="field"><label>Uraian Akun Belanja</label><input name="uraian" required placeholder="Nama akun belanja..."></div>
            <button type="submit" class="btn btn-primary">➕ Tambah Akun Belanja</button>
          </form>`}
        </div>
        <div class="card no-print">
          <h3>Daftar Akun Belanja (${accountsFiltered.length})</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>ID</th><th>Kelompok</th><th>Kode Rek</th><th>Uraian</th><th class="num">Pagu</th><th class="num">Realisasi Bln Ini</th><th class="num">Sisa Pagu</th>${isAdmin ? '<th>Aksi</th>' : ''}</tr></thead>
              <tbody>${accRows}</tbody>
            </table>
          </div>
        </div>
      ` : ''}

      ${mState.activeTab === 'print' ? `
        <div class="card">
          <div class="inline-actions no-print" style="justify-content:space-between;margin-bottom:12px;">
            <h3 style="margin:0;">Generator Cetak Resmi F4 (21,5 × 33 cm)</h3>
            <span class="orient-pill">Orientasi: F4 ${isLandscape ? 'Landscape' : 'Portrait'}</span>
          </div>
          <div class="print-toolbar no-print">
            <div class="field" style="margin:0"><label>Jenis Laporan</label>
              <select id="exp-print-type">
                <option value="PENGANTAR" ${mState.docType === 'PENGANTAR' ? 'selected' : ''}>1. Surat Pengantar (Portrait)</option>
                <option value="SPJ" ${mState.docType === 'SPJ' ? 'selected' : ''}>2. SPJ Belanja Fungsional (Landscape)</option>
                <option value="BKU" ${mState.docType === 'BKU' ? 'selected' : ''}>3. Buku Kas Umum / BKU (Landscape)</option>
                <option value="REGISTER" ${mState.docType === 'REGISTER' ? 'selected' : ''}>4. Register Penutupan Kas (Portrait)</option>
                <option value="BAP" ${mState.docType === 'BAP' ? 'selected' : ''}>5. Berita Acara Pemeriksaan Kas (Portrait)</option>
                <option value="PAJAK" ${mState.docType === 'PAJAK' ? 'selected' : ''}>6. Rekap Pajak (Landscape)</option>
                <option value="REKAP_BULANAN" ${mState.docType === 'REKAP_BULANAN' ? 'selected' : ''}>7. Rekap Belanja Bulanan 12 Bulan (Landscape)</option>
              </select>
            </div>
            <div class="field" style="margin:0"><label>No. Urut Surat</label><input id="exp-print-no" value="${esc(noSuratDefault)}"></div>
            <div class="field" style="margin:0"><label>Tanggal Cetak</label><input id="exp-print-tgl" value="${esc(d.meta.tglLengkap)}"></div>
            <button class="btn btn-primary" id="exp-btn-print">🖨️ Cetak / PDF</button>
          </div>
          <div class="asset-status-bar no-print">
            <span><b>Aset Master Bersama:</b> ${cek(a.logoPemkab)} Logo Pemkab • ${cek(a.logoPuskesmas)} Logo PKM • ${cek(a.capKapus)} Cap • ${cek(a.ttdKapus)} TTD KPA • ${cek(a.ttdBendahara)} TTD Bendahara</span>
          </div>
          <div class="preview-stage">
            <div id="exp-f4-paper" class="f4-paper ${isLandscape ? 'landscape' : 'portrait'}">
              ${buildPrintHtml(mState.docType, noSuratDefault, d.meta.tglLengkap)}
            </div>
          </div>
        </div>
      ` : ''}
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

    container.querySelector('#exp-form-acc')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = Object.fromEntries(fd.entries());
      try {
        const res = await window.SPJ_API.post(`/api/apps/PENGELUARAN/accounts?bulan=${mState.data.filter.bulan}`, payload);
        mState.data = res.dashboard;
        mState.toast(res.message || 'Akun ditambahkan.', 'success');
        renderUI(container);
      } catch (err) {
        mState.toast(err.message, 'error');
      }
    });

    container.querySelectorAll('[data-exp-del-acc]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm(`Hapus akun ${btn.dataset.expDelAcc}?`)) return;
        try {
          const res = await window.SPJ_API.del(`/api/apps/PENGELUARAN/accounts/${encodeURIComponent(btn.dataset.expDelAcc)}?bulan=${mState.data.filter.bulan}`);
          mState.data = res.dashboard;
          mState.toast(res.message || 'Akun dihapus.', 'success');
          renderUI(container);
        } catch (err) {
          mState.toast(err.message, 'error');
        }
      });
    });

    // Print controls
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
      pageStyle.textContent = `@media print { @page { size: F4 ${isLandscape ? 'landscape' : 'portrait'}; margin: 16mm; } }`;
      window.print();
    });
  }

  window.SPJ_MODUL_A = {
    async mount(container, { toast }) {
      mState.toast = toast || (() => {});
      mState.data = null;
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
