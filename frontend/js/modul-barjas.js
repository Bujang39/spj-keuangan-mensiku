/**
 * Modul C: SPJ Belanja Barang, Jasa & Modal
 * - Default landing: Dashboard & Rekap Realisasi 12 Bulan (berwarna & otomatis)
 * - Sidebar dipisah rapi per kategori belanja:
 *   1. Dashboard & Rekap 12 Bln
 *   2. Belanja Barang, Jasa & Modal (Penyedia -> tanpa kotak TTD Bendahara kanan atas)
 *   3. Belanja Makan & Minum (Penyedia / Swakelola)
 *   4. Tagihan & Langganan (Listrik, PDAM, Internet, e-Puskesmas -> ada kotak TTD Bendahara kanan atas)
 *   5. PMT Lokal & Kwitansi Saja (Swakelola -> ada kotak TTD Bendahara kanan atas)
 *   6. Penyedia & Rekening
 *   7. Cetak Kwitansi / BA F4
 * - Terintegrasi penuh dengan TTD_PPTK, TTD_PENGURUS_BARANG, TTD_KAPUS, CAP_KAPUS, TTD_BENDAHARA_PENGELUARAN
 */
(function () {
  const BULAN_INDO = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];
  const BULAN_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Ags', 'Sep', 'Okt', 'Nov', 'Des'];

  const CAT_TABS = [
    {
      tab: 'barjas',
      icon: '🛒',
      label: '2. Barang, Jasa & Modal',
      title: 'Belanja Barang, Jasa, Modal & Pemeliharaan (Penyedia)',
      jenisSpj: 'Belanja Barang Jasa',
      defaultTipe: 'PENYEDIA',
      defaultSkema: 'Barang (PPN + PPh 22)',
      placeholder: 'Contoh: Pengadaan ATK, Komputer, atau Pemeliharaan Gedung...',
      hint: 'Kwitansi otomatis TANPA kotak TTD Bendahara di pojok kanan atas (format Belanja ke Penyedia).',
      style: 'background:linear-gradient(135deg,#e0f2fe,#bae6fd)!important;color:#0c4a6e!important;font-weight:700;',
    },
    {
      tab: 'mamin',
      icon: '🍽️',
      label: '3. Makan & Minum',
      title: 'Belanja Makan & Minum (Rapat / Lokmin / Kegiatan)',
      jenisSpj: 'Belanja Makan Minum',
      defaultTipe: 'PENYEDIA',
      defaultSkema: 'Mamin (PHR + PPh 22)',
      placeholder: 'Contoh: Belanja Makan & Minum Lokmin Lintas Program...',
      hint: 'Pilih Penyedia (Warung/Katering) atau Swakelola sesuai bukti pembayaran.',
      style: 'background:linear-gradient(135deg,#fef9c3,#fef08a)!important;color:#713f12!important;font-weight:700;',
    },
    {
      tab: 'tagihan',
      icon: '💡',
      label: '4. Tagihan & Langganan',
      title: 'Tagihan & Langganan (Listrik, PDAM, Internet, e-Puskesmas)',
      jenisSpj: 'Tagihan & Langganan',
      defaultTipe: 'SWAKELOLA',
      defaultSkema: 'Non-Pajak / Swakelola',
      placeholder: 'Contoh: Belanja Tagihan PDAM / Listrik / Internet Bulan...',
      hint: 'Kwitansi otomatis DENGAN kotak Lunas Bayar & TTD Bendahara di pojok kanan atas.',
      style: 'background:linear-gradient(135deg,#dcfce7,#bbf7d0)!important;color:#14532d!important;font-weight:700;',
    },
    {
      tab: 'pmt',
      icon: '🥗',
      label: '5. PMT Lokal & Kwitansi',
      title: 'Belanja PMT Lokal & Kwitansi Swakelola Lainnya',
      jenisSpj: 'PMT Lokal / Kwitansi',
      defaultTipe: 'SWAKELOLA',
      defaultSkema: 'Non-Pajak / Swakelola',
      placeholder: 'Contoh: Belanja Bahan Makanan Tambahan Berbasis Pangan Lokal...',
      hint: 'Format Tanda Terima Pembayaran dengan kotak Lunas Bayar & TTD Bendahara di pojok kanan atas.',
      style: 'background:linear-gradient(135deg,#f3e8ff,#e9d5ff)!important;color:#581c87!important;font-weight:700;',
    },
    {
      tab: 'honor',
      icon: '👥',
      label: '6. Honor & Kontrak BLUD',
      title: 'Belanja Honorarium & Tenaga Kontrak BLUD',
      jenisSpj: 'Honor & Kontrak BLUD',
      defaultTipe: 'SWAKELOLA',
      defaultSkema: 'Non-Pajak / Swakelola',
      placeholder: 'Contoh: Belanja Honorarium PPTK, Admin & Bendahara Bulan...',
      hint: 'Lengkapi daftar penerima di bawah untuk langsung mencetak Daftar Rincian Penerimaan (TTD) & Daftar Transfer Bank.',
      style: 'background:linear-gradient(135deg,#ffedd5,#fed7aa)!important;color:#7c2d12!important;font-weight:700;',
    },
  ];

  const HONOR_LS_KEY = 'spj_mensiku_honor_penerima_v1';
  function loadHonorRows() {
    try {
      const raw = localStorage.getItem(HONOR_LS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length) return parsed;
      }
    } catch (_) {}
    return [
      { nama: '', nip: '', pangkat: '', jabatan: 'Pejabat Pembuat Komitmen (PPK)', noRek: '', jmlBulan: 1, tarifBulan: 0, pph21Persen: 5 },
      { nama: '', nip: '', pangkat: '', jabatan: 'Pejabat Pelaksana Teknis Kegiatan (PPTK)', noRek: '', jmlBulan: 1, tarifBulan: 0, pph21Persen: 5 },
      { nama: '', nip: '', pangkat: '', jabatan: 'Bendahara Pengeluaran Pembantu', noRek: '', jmlBulan: 1, tarifBulan: 0, pph21Persen: 5 },
    ];
  }
  function saveHonorRows(rows) {
    try { localStorage.setItem(HONOR_LS_KEY, JSON.stringify(rows)); } catch (_) {}
  }

  let mState = {
    data: null,
    activeTab: 'dashboard', // dashboard | barjas | mamin | tagihan | pmt | honor | master | print
    isAdmin: false,
    selectedSpjId: null,
    selectedYear: null,
    filterDana: 'SEMUA', // SEMUA | BLUD | BOK
    filterBulanDari: 1,
    filterBulanSampai: 12,
    docType: 'KWITANSI_SWAKELOLA', // KWITANSI_PENYEDIA | KWITANSI_SWAKELOLA | BAP | BAST | REKAP | DAFTAR_HONOR | DAFTAR_TRANSFER
    draftItems: [{ namaBarang: '', merk: '-', volume: 1, satuan: 'Paket', hargaSatuan: 0 }],
    honorRows: loadHonorRows(),
    honorPeriode: 'JANUARI S/D DESEMBER 2026',
    honorKodeRek: '5.1.01.03.07.0001',
    honorJudul: 'HONORARIUM KPA, PPTK, ADMIN, PPK DAN BENDAHARA',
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
    return Math.abs(v) < 0.005 ? '-' : v.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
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

  function classifySpj(t) {
    const j = String(t.jenisSpj || '').toLowerCase();
    const u = String(t.uraianPekerjaan || '').toLowerCase();
    if (j.includes('honor') || j.includes('kontrak') || j.includes('insentif') || j.includes('gaji') || u.includes('honorarium') || u.includes('kontrak blud') || u.includes('insentif ukm')) return 'honor';
    if (j.includes('makan') || j.includes('mamin') || u.includes('makan') || u.includes('mamin') || u.includes('snack')) return 'mamin';
    if (j.includes('tagihan') || j.includes('langganan') || u.includes('pdam') || u.includes('listrik') || u.includes('internet') || u.includes('epuskesmas') || u.includes('e-puskesmas') || u.includes('langganan')) return 'tagihan';
    if (j.includes('pmt') || j.includes('kwitansi') || u.includes('pmt') || u.includes('pangan lokal') || String(t.tipeBelanja).toUpperCase() === 'KWITANSI_SAJA') return 'pmt';
    return 'barjas';
  }

  async function fetchData() {
    const res = await window.SPJ_API.get('/api/apps/BARJAS/data');
    mState.data = res;
    mState.isAdmin = res.role === 'ADMIN';
    if (!mState.selectedSpjId && res.transaksiList?.length) {
      mState.selectedSpjId = res.transaksiList[0].idSpj;
    }
    return res;
  }

  function getAvailableYears(d) {
    const yearsSet = new Set();
    if (d.meta?.tahun) yearsSet.add(String(d.meta.tahun));
    (d.transaksiList || []).forEach((t) => {
      const y = String(t.tglKwitansi || '').slice(0, 4) || String(t.tahun || '');
      if (/^\d{4}$/.test(y)) yearsSet.add(y);
    });
    const availableYears = Array.from(yearsSet).sort();
    const activeYear = mState.selectedYear && availableYears.includes(mState.selectedYear)
      ? mState.selectedYear
      : (availableYears.includes(String(d.meta?.tahun)) && (d.transaksiList || []).some((t) => String(t.tglKwitansi || '').startsWith(String(d.meta?.tahun)))
        ? String(d.meta.tahun)
        : availableYears[availableYears.length - 1] || String(new Date().getFullYear()));
    return { availableYears, activeYear };
  }

  function getFilteredTransactions(d) {
    const { activeYear } = getAvailableYears(d);
    const bDari = Math.min(mState.filterBulanDari, mState.filterBulanSampai);
    const bSampai = Math.max(mState.filterBulanDari, mState.filterBulanSampai);
    return (d.transaksiList || []).filter((t) => {
      if (mState.filterDana !== 'SEMUA' && String(t.sumberDana || '').toUpperCase() !== mState.filterDana) return false;
      const yr = String(t.tglKwitansi || '').slice(0, 4) || String(t.tahun || '');
      if (yr !== activeYear) return false;
      const mo = parseInt(String(t.tglKwitansi || '').slice(5, 7), 10);
      if (mo >= 1 && mo <= 12 && (mo < bDari || mo > bSampai)) return false;
      return true;
    });
  }

  function computeDashboard(d) {
    const { availableYears, activeYear } = getAvailableYears(d);
    const filteredList = getFilteredTransactions(d);

    const paguMap = d.paguMap || {};
    const tBulan = Array(12).fill(0);
    const rows = CAT_TABS.map((c) => {
      const perM = Array(12).fill(0);
      let count = 0;
      filteredList.forEach((t) => {
        if (classifySpj(t) !== c.tab) return;
        const mo = parseInt(String(t.tglKwitansi || '').slice(5, 7), 10);
        if (mo >= 1 && mo <= 12) {
          perM[mo - 1] += Number(t.totalBruto) || 0;
          tBulan[mo - 1] += Number(t.totalBruto) || 0;
        }
        count += 1;
      });
      const totalReal = perM.reduce((s, v) => s + v, 0);
      const pagu = Number(paguMap[c.tab] || paguMap[c.jenisSpj] || 0);
      return { ...c, pagu, perM, totalReal, sisa: pagu - totalReal, pct: pagu > 0 ? (totalReal / pagu) * 100 : 0, count };
    });

    const tPagu = rows.reduce((s, r) => s + r.pagu, 0);
    const tReal = rows.reduce((s, r) => s + r.totalReal, 0);
    const tPajak = filteredList.reduce((s, t) => s + (Number(t.ppn) || 0) + (Number(t.phr) || 0) + (Number(t.pph22) || 0), 0);
    const tNetto = filteredList.reduce((s, t) => s + (Number(t.netto) || 0), 0);
    const tSisa = tPagu - tReal;
    const tPct = tPagu > 0 ? (tReal / tPagu) * 100 : 0;
    return { availableYears, activeYear, filteredList, rows, tBulan, tPagu, tReal, tPajak, tNetto, tSisa, tPct };
  }

  function renderKopHtml(m) {
    const a = m.assets || {};
    const left = a.logoPemkab ? `<img src="${esc(a.logoPemkab)}" alt="Logo Pemkab">` : `<div class="logo-fallback">LOGO<br>PEMKAB</div>`;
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

  function imgTtd(src, cls = 'ttd-overlay-img') {
    return src ? `<img src="${esc(src)}" class="${cls}" alt="TTD">` : '';
  }

  function buildPrintHtml() {
    const d = mState.data;
    const m = d.meta;
    const a = m.assets || {};

    // 6. DAFTAR RINCIAN PENERIMAAN HONORARIUM / KONTRAK BLUD (Landscape — sesuai contoh Tebidah disesuaikan ke Mensiku)
    if (mState.docType === 'DAFTAR_HONOR') {
      let totHonor = 0, totPph = 0, totBersih = 0;
      const rows = (mState.honorRows || []).map((r, i) => {
        const jmlBln = Number(r.jmlBulan) || 0;
        const tarif = Number(r.tarifBulan) || 0;
        const total = jmlBln * tarif;
        const pph = Math.round(total * ((Number(r.pph21Persen) || 0) / 100));
        const bersih = total - pph;
        totHonor += total; totPph += pph; totBersih += bersih;
        return `
          <tr>
            <td class="center">${i + 1}</td>
            <td style="line-height:1.3;">
              <b>${esc(r.nama || '-')}</b>
              ${r.nip ? `<br>NIP. ${esc(r.nip)}` : ''}
              ${r.pangkat ? `<br>${esc(r.pangkat)}` : ''}
            </td>
            <td>${esc(r.jabatan || '-')}</td>
            <td class="center" style="white-space:nowrap;">${esc(r.noRek || '-')}</td>
            <td class="center">${jmlBln}</td>
            <td class="num">${fmtDecZero(tarif)}</td>
            <td class="num">${fmtDecZero(total)}</td>
            <td class="num">${fmtDecZero(pph)}</td>
            <td class="num"><b>${fmtDecZero(bersih)}</b></td>
            <td style="padding:10px 6px;white-space:nowrap;">${i + 1}. ........................</td>
          </tr>`;
      }).join('');

      return `
        <div style="text-align:center;font-weight:800;font-size:10.2pt;margin-bottom:6px;">
          DAFTAR RINCIAN PENERIMAAN ${esc(mState.honorJudul)} ${esc(m.puskesmas)} KABUPATEN SINTANG TAHUN ${esc(m.tahun)}
        </div>
        <div style="display:flex;justify-content:space-between;font-size:8.2pt;margin-bottom:6px;">
          <div><b>${esc(m.puskesmas)}</b><br><b>BULAN : ${esc(mState.honorPeriode)}</b></div>
          <div style="text-align:right;align-self:flex-end;"><b>Kode Rek : &nbsp; ${esc(mState.honorKodeRek)}</b></div>
        </div>
        <table class="doc-table" style="font-size:7.6pt;">
          <thead>
            <tr>
              <th rowspan="2" style="width:28px;">NO</th>
              <th rowspan="2" style="width:170px;">NAMA</th>
              <th rowspan="2" style="width:140px;">JABATAN</th>
              <th rowspan="2" style="width:92px;">NOMOR<br>REKENING</th>
              <th colspan="2">JUMLAH HONORARIUM</th>
              <th rowspan="2" style="width:88px;">TOTAL<br>HONORARIUM<br>(RP)</th>
              <th rowspan="2" style="width:76px;">PPh 21</th>
              <th rowspan="2" style="width:94px;">JUMLAH BERSIH<br>YANG DITERIMA<br>(Rp)</th>
              <th rowspan="2" style="width:105px;">TANDA TANGAN</th>
            </tr>
            <tr>
              <th style="width:36px;">BLN</th>
              <th style="width:80px;">PERBULAN (RP)</th>
            </tr>
          </thead>
          <tbody>
            <tr class="col-num-row"><td>1</td><td>2</td><td>3</td><td>4</td><td>5</td><td>6</td><td>7=(5x6)</td><td>8</td><td>9=(7-8)</td><td>10</td></tr>
            ${rows}
            <tr class="row-subtotal">
              <td colspan="6" class="center"><b>JUMLAH</b></td>
              <td class="num"><b>${fmtDecZero(totHonor)}</b></td>
              <td class="num"><b>${fmtDecZero(totPph)}</b></td>
              <td class="num"><b>${fmtDecZero(totBersih)}</b></td>
              <td></td>
            </tr>
          </tbody>
        </table>
        <div class="ttd-grid" style="margin-top:20px;">
          <div class="ttd-col">
            <div>Mengetahui :</div>
            <div><b>KEPALA ${esc(m.puskesmas)}</b></div>
            <div class="ttd-sign-space">${imgTtd(a.capKapus, 'ttd-cap-img')}${imgTtd(a.ttdKapus)}</div>
            <div><b><u>${esc(m.kpa?.nama || '-')}</u></b></div>
            <div>${esc(m.kpa?.pangkat || '')}</div>
            <div>NIP. ${esc(m.kpa?.nip || '-')}</div>
          </div>
          <div class="ttd-col">
            <div>${esc(m.kotaTtd || 'Binjai Hulu')}, ${esc(fmtTglIndo(new Date().toISOString().slice(0, 10)))}</div>
            <div><b>Bendahara Pengeluaran Pembantu</b></div>
            <div class="ttd-sign-space">${imgTtd(a.ttdBendahara)}</div>
            <div><b><u>${esc(m.bendahara?.nama || '-')}</u></b></div>
            <div>${esc(m.bendahara?.pangkat || '')}</div>
            <div>NIP. ${esc(m.bendahara?.nip || '-')}</div>
          </div>
        </div>
      `;
    }

    // 7. DAFTAR TRANSFER HONOR / KONTRAK BLUD (Portrait — sesuai gambar 2)
    if (mState.docType === 'DAFTAR_TRANSFER') {
      let totBersih = 0;
      const rows = (mState.honorRows || []).map((r, i) => {
        const total = (Number(r.jmlBulan) || 0) * (Number(r.tarifBulan) || 0);
        const pph = Math.round(total * ((Number(r.pph21Persen) || 0) / 100));
        const bersih = total - pph;
        totBersih += bersih;
        return `
          <tr>
            <td class="center" style="height:24px;">${i + 1}</td>
            <td><b>${esc(r.nama || '-')}</b></td>
            <td class="center" style="white-space:nowrap;">${esc(r.noRek || '-')}</td>
            <td class="num"><b>Rp ${fmtDecZero(bersih)}</b></td>
          </tr>`;
      }).join('');
      return `
        ${renderKopHtml(m)}
        <div style="text-align:center;font-weight:800;font-size:10.5pt;margin:6px 0 12px;">
          DAFTAR TRANSFER ${esc(mState.honorJudul)}<br>${esc(m.puskesmas)} BULAN ${esc(mState.honorPeriode)}
        </div>
        <table class="doc-table" style="font-size:9pt;">
          <thead>
            <tr>
              <th style="width:42px;padding:7px 4px;">NO</th>
              <th style="padding:7px 8px;">NAMA</th>
              <th style="width:170px;padding:7px 6px;">NOMOR REKENING</th>
              <th style="width:165px;padding:7px 6px;">JUMLAH TRANSFER</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
            <tr class="row-subtotal">
              <td colspan="3" class="center" style="padding:6px;"><b>JUMLAH TOTAL TRANSFER</b></td>
              <td class="num" style="padding:6px;"><b>Rp ${fmtDecZero(totBersih)}</b></td>
            </tr>
          </tbody>
        </table>
        <div class="ttd-grid" style="margin-top:26px;">
          <div class="ttd-col">
            <div>Mengetahui :</div>
            <div><b>KEPALA ${esc(m.puskesmas)}</b></div>
            <div class="ttd-sign-space">${imgTtd(a.capKapus, 'ttd-cap-img')}${imgTtd(a.ttdKapus)}</div>
            <div><b><u>${esc(m.kpa?.nama || '-')}</u></b></div>
            <div>${esc(m.kpa?.pangkat || '')}</div>
            <div>NIP. ${esc(m.kpa?.nip || '-')}</div>
          </div>
          <div class="ttd-col">
            <div>${esc(m.kotaTtd || 'Binjai Hulu')}, ${esc(fmtTglIndo(new Date().toISOString().slice(0, 10)))}</div>
            <div><b>Bendahara Pengeluaran Pembantu</b></div>
            <div class="ttd-sign-space">${imgTtd(a.ttdBendahara)}</div>
            <div><b><u>${esc(m.bendahara?.nama || '-')}</u></b></div>
            <div>${esc(m.bendahara?.pangkat || '')}</div>
            <div>NIP. ${esc(m.bendahara?.nip || '-')}</div>
          </div>
        </div>
      `;
    }

    if (mState.docType === 'REKAP') {
      const db = computeDashboard(d);
      const bDari = Math.min(mState.filterBulanDari, mState.filterBulanSampai);
      const bSampai = Math.max(mState.filterBulanDari, mState.filterBulanSampai);
      const danaLabel = mState.filterDana === 'SEMUA' ? 'Semua Sumber Dana (BLUD & BOK)' : `Dana ${mState.filterDana}`;
      const rows = db.filteredList.map((t, i) => `
        <tr>
          <td class="center">${i + 1}</td>
          <td style="white-space:nowrap;">${esc(fmtTglIndo(t.tglKwitansi))}</td>
          <td>${esc(t.sumberDana)}</td>
          <td>${esc(t.jenisSpj)}</td>
          <td>${esc(t.uraianPekerjaan)}</td>
          <td>${esc(t.penyediaToko)}</td>
          <td class="num">${fmtNum(t.totalBruto)}</td>
          <td class="num">${fmtNum(t.ppn + t.phr + t.pph22)}</td>
          <td class="num">${fmtNum(t.netto)}</td>
        </tr>`).join('');
      return `
        ${renderKopHtml(m)}
        <div style="text-align:center;font-weight:800;font-size:10.5pt;">REKAPITULASI SPJ BELANJA BARANG, JASA &amp; MODAL — TA ${esc(db.activeYear)}</div>
        <div style="text-align:center;font-size:8.4pt;margin-bottom:8px;">${esc(danaLabel)} • Periode: ${BULAN_INDO[bDari - 1]} s.d. ${BULAN_INDO[bSampai - 1]} ${esc(db.activeYear)}</div>
        <table class="doc-table" style="font-size:7.6pt;">
          <thead><tr><th>No</th><th>Tanggal</th><th>Dana</th><th>Kategori</th><th>Uraian</th><th>Penyedia</th><th>Bruto</th><th>Pajak</th><th>Netto</th></tr></thead>
          <tbody>
            ${rows || '<tr><td colspan="9" class="center">Belum ada transaksi SPJ pada filter ini.</td></tr>'}
            <tr class="row-subtotal"><td colspan="6" class="center"><b>TOTAL</b></td><td class="num"><b>${fmtNum(db.tReal)}</b></td><td class="num"><b>${fmtNum(db.tPajak)}</b></td><td class="num"><b>${fmtNum(db.tNetto)}</b></td></tr>
          </tbody>
        </table>
        <div class="ttd-grid" style="margin-top:20px;">
          <div class="ttd-col">
            <div>Mengetahui / Menyetujui,</div>
            <div><b>Kuasa Pengguna Anggaran</b></div>
            <div class="ttd-sign-space">${imgTtd(a.capKapus, 'ttd-cap-img')}${imgTtd(a.ttdKapus)}</div>
            <div><b><u>${esc(m.kpa?.nama || '-')}</u></b></div>
            <div>NIP. ${esc(m.kpa?.nip || '-')}</div>
          </div>
          <div class="ttd-col">
            <div>${esc(m.kotaTtd || 'Binjai Hulu')}, ${esc(fmtTglIndo(new Date().toISOString().slice(0, 10)))}</div>
            <div><b>Bendahara Pengeluaran Pembantu</b></div>
            <div class="ttd-sign-space">${imgTtd(a.ttdBendahara)}</div>
            <div><b><u>${esc(m.bendahara?.nama || '-')}</u></b></div>
            <div>NIP. ${esc(m.bendahara?.nip || '-')}</div>
          </div>
        </div>
      `;
    }

    const spj = d.transaksiList.find((t) => t.idSpj === Number(mState.selectedSpjId)) || d.transaksiList[0];
    if (!spj) {
      return `${renderKopHtml(m)}<p class="center" style="margin-top:30px;">Belum ada SPJ untuk dicetak.</p>`;
    }

    const vendor = (d.penyediaList || []).find((v) => v.namaToko === spj.penyediaToko) || {};
    const itemRows = (spj.items || []).length
      ? spj.items.map((it, i) => `
          <tr>
            <td class="center">${i + 1}</td>
            <td>${esc(it.namaBarang)}</td>
            <td class="center">${esc(it.merk || '-')}</td>
            <td class="center">${it.volume} ${esc(it.satuan)}</td>
            <td class="num">${fmtDecZero(it.hargaSatuan)}</td>
            <td class="num">${fmtDecZero(it.jumlahHarga)}</td>
          </tr>`).join('')
      : `<tr><td class="center">1</td><td>${esc(spj.uraianPekerjaan)}</td><td class="center">-</td><td class="center">1 Paket</td><td class="num">${fmtDecZero(spj.totalBruto)}</td><td class="num">${fmtDecZero(spj.totalBruto)}</td></tr>`;

    // 1. KWITANSI PENYEDIA (TANPA kotak TTD Bendahara kanan atas!) & 2. KWITANSI SWAKELOLA (DENGAN kotak kanan atas!)
    if (mState.docType === 'KWITANSI_PENYEDIA' || mState.docType === 'KWITANSI_SWAKELOLA') {
      const isSwakelola = mState.docType === 'KWITANSI_SWAKELOLA';
      const rightCornerBox = isSwakelola
        ? `
          <div style="border:1.5px solid #000;width:190px;padding:6px 8px;font-size:7.6pt;line-height:1.35;text-align:center;">
            <div style="text-align:left;"><b>No. Bukti :</b> ${esc(spj.noBaPembayaran || '-')}</div>
            <div style="text-align:left;">Lunas Bayar</div>
            <div style="text-align:left;border-bottom:1px solid #000;padding-bottom:2px;margin-bottom:4px;">Tanggal : ${esc(fmtTglIndo(spj.tglKwitansi))}</div>
            <div style="height:40px;display:flex;align-items:center;justify-content:center;">${imgTtd(a.ttdBendahara)}</div>
            <div><b><u>${esc(m.bendahara?.nama || '-')}</u></b></div>
            <div>${esc(m.bendahara?.pangkat || '')}</div>
            <div>NIP. ${esc(m.bendahara?.nip || '-')}</div>
          </div>`
        : '';

      const rightSigner = isSwakelola
        ? `
          <div>Bendahara Pengeluaran Pembantu</div>
          <div class="ttd-sign-space">${imgTtd(a.ttdBendahara)}</div>
          <div><b><u>${esc(m.bendahara?.nama || '-')}</u></b></div>
          <div>${esc(m.bendahara?.pangkat || '')}</div>
          <div>NIP. ${esc(m.bendahara?.nip || '-')}</div>`
        : `
          <div>Yang Menerima Uang</div>
          <div>${esc(vendor.jabatan || 'PEMILIK / DIREKTUR')} ${esc(spj.penyediaToko && spj.penyediaToko !== '-' ? spj.penyediaToko : '')}</div>
          <div class="ttd-sign-space"></div>
          <div><b><u>${esc(vendor.pimpinan || spj.penyediaToko || '-')}</u></b></div>
          <div>${esc(vendor.jabatan || 'PEMILIK')}</div>`;

      return `
        <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:14px;">
          <div style="flex:1;padding-right:14px;">
            <div style="text-align:center;font-weight:800;font-size:12pt;margin-bottom:12px;">
              ${isSwakelola ? 'TANDA BUKTI PEMBAYARAN' : 'TANDA BUKTI PEMBAYARAN'}
            </div>
            <table class="meta-tight" style="font-size:9pt;line-height:1.45;">
              <tr><td class="meta-lbl" style="width:140px;">Kode Kegiatan</td><td class="meta-sep">:</td><td>1.02.01.2.10.17 Peningkatan Pelayanan &amp; Pendukung Pelayanan ${esc(spj.sumberDana)}</td></tr>
              <tr><td class="meta-lbl">Kode Rekening</td><td class="meta-sep">:</td><td>${esc(spj.kodeRekAuto || '-')}</td></tr>
              <tr><td class="meta-lbl">Sudah Terima Dari</td><td class="meta-sep">:</td><td>Kuasa Pengguna Anggaran ${esc(m.puskesmas)}</td></tr>
              <tr><td class="meta-lbl">Banyaknya Uang</td><td class="meta-sep">:</td><td style="border:1px solid #000;padding:4px 8px!important;font-weight:700;font-style:italic;">${esc(terbilang(spj.totalBruto).toUpperCase())} RUPIAH</td></tr>
              <tr><td class="meta-lbl">Untuk Pembayaran</td><td class="meta-sep">:</td><td>${esc(spj.uraianPekerjaan)}</td></tr>
            </table>
          </div>
          ${rightCornerBox}
        </div>

        <div style="display:flex;align-items:center;gap:16px;margin:16px 0 22px;">
          <div style="font-weight:800;font-size:10pt;">JUMLAH</div>
          <div style="border:2px solid #000;padding:5px 18px;font-weight:800;font-size:11pt;min-width:165px;text-align:right;">
            Rp &nbsp;&nbsp; ${fmtDecZero(spj.totalBruto)}
          </div>
        </div>

        <div class="ttd-grid" style="margin-top:20px;">
          <div class="ttd-col">
            <div>Telah Diperiksa Oleh :</div>
            <div>Pejabat Pelaksana Teknis Kegiatan</div>
            <div class="ttd-sign-space">${imgTtd(a.ttdPptk)}</div>
            <div><b><u>${esc(m.pptk?.nama || '-')}</u></b></div>
            <div>${esc(m.pptk?.pangkat || '')}</div>
            <div>NIP. ${esc(m.pptk?.nip || '-')}</div>
          </div>
          <div class="ttd-col">
            <div>${esc(m.kotaTtd || 'Binjai Hulu')}, ${esc(fmtTglIndo(spj.tglKwitansi))}</div>
            ${rightSigner}
          </div>
        </div>
        <div style="text-align:center;margin-top:18px;font-size:8.6pt;">
          <div>Mengetahui / Setuju Dibayar :</div>
          <div>Kuasa Pengguna Anggaran</div>
          <div class="ttd-sign-space">${imgTtd(a.capKapus, 'ttd-cap-img')}${imgTtd(a.ttdKapus)}</div>
          <div><b><u>${esc(m.kpa?.nama || '-')}</u></b></div>
          <div>${esc(m.kpa?.pangkat || '')}</div>
          <div>NIP. ${esc(m.kpa?.nip || '-')}</div>
        </div>
      `;
    }

    // 3. BERITA ACARA PEMBAYARAN (BAP)
    if (mState.docType === 'BAP') {
      return `
        ${renderKopHtml(m)}
        <div style="text-align:center;font-weight:800;font-size:11pt;text-decoration:underline;">BERITA ACARA PEMBAYARAN</div>
        <div style="text-align:center;font-size:9pt;margin-bottom:10px;">NOMOR : ${esc(spj.noBaPembayaran || '-')}</div>
        <table class="meta-tight" style="font-size:8.8pt;margin-bottom:8px;">
          <tr><td class="meta-lbl">1. NAMA</td><td class="meta-sep">:</td><td><b>${esc(m.kpa?.nama || '-')}</b></td></tr>
          <tr><td class="meta-lbl" style="padding-left:14px;">NIP / Jabatan</td><td class="meta-sep">:</td><td>${esc(m.kpa?.nip || '-')} / Kepala ${esc(m.puskesmas)} (<b>PIHAK PERTAMA</b>)</td></tr>
          <tr><td class="meta-lbl">2. NAMA</td><td class="meta-sep">:</td><td><b>${esc(vendor.pimpinan || spj.penyediaToko || '-')}</b></td></tr>
          <tr><td class="meta-lbl" style="padding-left:14px;">Jabatan / Toko</td><td class="meta-sep">:</td><td>${esc(vendor.jabatan || 'Pemilik')} ${esc(spj.penyediaToko)} (<b>PIHAK KEDUA</b>)</td></tr>
        </table>
        <p style="font-size:8.8pt;text-align:justify;line-height:1.45;">
          Berdasarkan Berita Acara Pemeriksaan Hasil Pengadaan Barang/Jasa Nomor <b>${esc(spj.noBaPemeriksaan || '-')}</b> tanggal <b>${esc(fmtTglIndo(spj.tglSelesaiBa || spj.tglKwitansi))}</b> untuk pekerjaan <b>${esc(spj.uraianPekerjaan)}</b>, maka PIHAK PERTAMA telah membayar kepada PIHAK KEDUA dengan rincian sebagai berikut:
        </p>
        <table class="doc-table" style="font-size:8pt;margin-top:6px;">
          <thead><tr><th style="width:32px;">NO</th><th>Nama Barang / Jenis Barang</th><th style="width:100px;">Merk / Tipe</th><th style="width:85px;">Banyaknya</th><th style="width:100px;">Harga Satuan</th><th style="width:110px;">Jumlah (Rp)</th></tr></thead>
          <tbody>
            ${itemRows}
            <tr class="row-subtotal"><td colspan="5" class="center"><b>Jumlah</b></td><td class="num"><b>${fmtDecZero(spj.totalBruto)}</b></td></tr>
          </tbody>
        </table>
        <div style="font-size:8.6pt;margin:8px 0;">Terbilang : <b><i>${esc(terbilang(spj.totalBruto).toUpperCase())} RUPIAH</i></b></div>
        <div style="text-align:center;font-size:8.4pt;margin:14px 0 8px;">
          <div>Disiapkan oleh :</div>
          <div>PEJABAT PELAKSANA TEKNIS KEGIATAN</div>
          <div class="ttd-sign-space">${imgTtd(a.ttdPptk)}</div>
          <div><b><u>${esc(m.pptk?.nama || '-')}</u></b></div>
          <div>NIP. ${esc(m.pptk?.nip || '-')}</div>
        </div>
        <div class="ttd-grid" style="margin-top:10px;">
          <div class="ttd-col">
            <div>PENYEDIA<br>Yang Menerima</div>
            <div class="ttd-sign-space"></div>
            <div><b><u>${esc(vendor.pimpinan || spj.penyediaToko || '-')}</u></b></div>
            <div>${esc(vendor.jabatan || '')} ${esc(spj.penyediaToko)}</div>
          </div>
          <div class="ttd-col">
            <div>Yang menyerahkan<br>Kuasa Pengguna Anggaran</div>
            <div class="ttd-sign-space">${imgTtd(a.capKapus, 'ttd-cap-img')}${imgTtd(a.ttdKapus)}</div>
            <div><b><u>${esc(m.kpa?.nama || '-')}</u></b></div>
            <div>NIP. ${esc(m.kpa?.nip || '-')}</div>
          </div>
        </div>
      `;
    }

    // 4. BAST / PENYERAHAN BARANG KE PENGELOLA (pakai TTD_PENGURUS_BARANG!)
    return `
      ${renderKopHtml(m)}
      <div style="text-align:center;font-weight:800;font-size:11pt;text-decoration:underline;">BERITA ACARA PENYERAHAN BARANG/JASA KE PENGELOLA</div>
      <div style="text-align:center;font-size:9pt;margin-bottom:10px;">NOMOR : ${esc(spj.noBaSerahTerima || '-')}</div>
      <table class="meta-tight" style="font-size:8.8pt;margin-bottom:8px;">
        <tr><td class="meta-lbl">1. NAMA</td><td class="meta-sep">:</td><td><b>${esc(m.kpa?.nama || '-')}</b></td></tr>
        <tr><td class="meta-lbl" style="padding-left:14px;">NIP / Jabatan</td><td class="meta-sep">:</td><td>${esc(m.kpa?.nip || '-')} / Kepala ${esc(m.puskesmas)} (<b>PIHAK PERTAMA</b>)</td></tr>
        <tr><td class="meta-lbl">2. NAMA</td><td class="meta-sep">:</td><td><b>${esc(m.pengurusBarang?.nama || '-')}</b></td></tr>
        <tr><td class="meta-lbl" style="padding-left:14px;">NIP / Jabatan</td><td class="meta-sep">:</td><td>${esc(m.pengurusBarang?.nip || '-')} / Pengurus Barang Pembantu ${esc(m.puskesmas)} (<b>PIHAK KEDUA</b>)</td></tr>
      </table>
      <p style="font-size:8.8pt;text-align:justify;line-height:1.45;">
        Berdasarkan BA Pemeriksaan / Penerimaan Barang Nomor <b>${esc(spj.noBaPemeriksaan || '-')}</b> tanggal <b>${esc(fmtTglIndo(spj.tglSelesaiBa || spj.tglKwitansi))}</b>, PIHAK PERTAMA telah menyerahkan kepada PIHAK KEDUA hasil pekerjaan <b>${esc(spj.uraianPekerjaan)}</b> dengan rincian:
      </p>
      <table class="doc-table" style="font-size:8pt;margin-top:6px;">
        <thead><tr><th style="width:32px;">NO</th><th>Nama Barang / Jenis Barang</th><th style="width:100px;">Merk / Tipe</th><th style="width:85px;">Banyaknya</th><th style="width:100px;">Harga Satuan</th><th style="width:110px;">Jumlah (Rp)</th></tr></thead>
        <tbody>
          ${itemRows}
          <tr class="row-subtotal"><td colspan="5" class="center"><b>Jumlah</b></td><td class="num"><b>${fmtDecZero(spj.totalBruto)}</b></td></tr>
        </tbody>
      </table>
      <div class="ttd-grid" style="margin-top:26px;">
        <div class="ttd-col">
          <div>Yang Menerima<br>Pengurus Barang Pembantu</div>
          <div class="ttd-sign-space">${imgTtd(a.ttdPengurusBarang)}</div>
          <div><b><u>${esc(m.pengurusBarang?.nama || '-')}</u></b></div>
          <div>${esc(m.pengurusBarang?.pangkat || '')}</div>
          <div>NIP. ${esc(m.pengurusBarang?.nip || '-')}</div>
        </div>
        <div class="ttd-col">
          <div>Yang Menyerahkan<br>Kuasa Pengguna Anggaran</div>
          <div class="ttd-sign-space">${imgTtd(a.capKapus, 'ttd-cap-img')}${imgTtd(a.ttdKapus)}</div>
          <div><b><u>${esc(m.kpa?.nama || '-')}</u></b></div>
          <div>${esc(m.kpa?.pangkat || '')}</div>
          <div>NIP. ${esc(m.kpa?.nip || '-')}</div>
        </div>
      </div>
    `;
  }

  function renderCategoryInputAndList(catCfg, d, isAdmin) {
    const venOpts = `<option value="-">- (Swakelola / Non-Penyedia)</option>` + d.penyediaList.map((v) => `<option value="${esc(v.namaToko)}">${esc(v.namaToko)}</option>`).join('');
    const rekOpts = `<option value="">-- Pilih Rekening (Opsional) --</option>` + d.rekeningList.map((r) => `<option value="${esc(r.kodeRek)}">[${esc(r.sumberDana)}] ${esc(r.kodeRek)} — ${esc(r.uraianRek)}</option>`).join('');

    const draftRows = mState.draftItems.map((it, idx) => `
      <tr>
        <td><input data-item-idx="${idx}" data-item-field="namaBarang" value="${esc(it.namaBarang)}" placeholder="Nama barang/jasa" style="width:100%;padding:6px;"></td>
        <td><input data-item-idx="${idx}" data-item-field="volume" type="number" step="0.01" value="${it.volume}" style="width:76px;padding:6px;"></td>
        <td><input data-item-idx="${idx}" data-item-field="satuan" value="${esc(it.satuan)}" style="width:84px;padding:6px;"></td>
        <td><input data-item-idx="${idx}" data-item-field="hargaSatuan" type="number" step="1" value="${it.hargaSatuan}" style="width:120px;padding:6px;"></td>
        <td class="num">${fmtRp((Number(it.volume) || 0) * (Number(it.hargaSatuan) || 0))}</td>
        <td><button type="button" class="btn btn-danger btn-sm" data-remove-item="${idx}">×</button></td>
      </tr>`).join('');

    const list = getFilteredTransactions(d).filter((t) => classifySpj(t) === catCfg.tab);
    const spjRows = list.map((t) => `
      <tr>
        <td><strong>#${t.idSpj}</strong><br><span class="text-muted">${esc(fmtTglIndo(t.tglKwitansi))}</span></td>
        <td><span class="pill pill-teal">${esc(t.sumberDana)}</span> <span class="pill pill-amber">${esc(t.tipeBelanja)}</span></td>
        <td>${esc(t.uraianPekerjaan)}<br><span class="text-muted">${esc(t.penyediaToko)}</span></td>
        <td class="num">${fmtRp(t.totalBruto)}</td>
        <td class="num">${fmtRp(t.ppn + t.phr + t.pph22)}</td>
        <td class="num"><strong>${fmtRp(t.netto)}</strong></td>
        <td>
          <div class="inline-actions">
            <button class="btn btn-primary btn-sm" data-bj-print-spj="${t.idSpj}" data-bj-print-tipe="${esc(t.tipeBelanja)}">🖨 Kwitansi</button>
            ${isAdmin ? `<button class="btn btn-danger btn-sm" data-bj-del-spj="${t.idSpj}">Hapus</button>` : ''}
          </div>
        </td>
      </tr>`).join('');

    let totHonorSum = 0, totPphSum = 0, totBersihSum = 0;
    const honorEditorHtml = catCfg.tab === 'honor' ? `
      <div class="card no-print" style="margin-bottom:16px;">
        <div class="inline-actions" style="justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
          <h3 style="margin:0;">📋 Daftar Penerima Honorarium / Kontrak BLUD (Untuk Cetak &amp; Transfer)</h3>
          <div class="inline-actions" style="gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-outline btn-sm" id="bj-honor-add">+ Tambah Penerima</button>
            <button type="button" class="btn btn-primary btn-sm" id="bj-honor-print-rincian">🖨 Cetak Daftar Terima</button>
            <button type="button" class="btn btn-outline btn-sm" id="bj-honor-print-tf">🏦 Cetak Daftar Transfer</button>
          </div>
        </div>
        <div class="form-grid" style="margin-bottom:10px;">
          <div class="field"><label>Judul Daftar</label><input id="bj-honor-judul" value="${esc(mState.honorJudul)}"></div>
          <div class="field"><label>Periode Bulan</label><input id="bj-honor-periode" value="${esc(mState.honorPeriode)}"></div>
          <div class="field"><label>Kode Rekening</label><input id="bj-honor-koderek" value="${esc(mState.honorKodeRek)}"></div>
        </div>
        <div class="table-wrap">
          <table style="font-size:12px;">
            <thead>
              <tr><th>No</th><th>Nama</th><th>NIP</th><th>Pangkat/Gol</th><th>Jabatan</th><th>No. Rek Bank</th><th>Bln</th><th>Tarif/Bln</th><th>PPh21%</th><th class="num">Bersih</th><th></th></tr>
            </thead>
            <tbody>
              ${(mState.honorRows || []).map((r, i) => {
                const tot = (Number(r.jmlBulan) || 0) * (Number(r.tarifBulan) || 0);
                const pph = Math.round(tot * ((Number(r.pph21Persen) || 0) / 100));
                const ber = tot - pph;
                totHonorSum += tot; totPphSum += pph; totBersihSum += ber;
                return `<tr>
                  <td class="center">${i + 1}</td>
                  <td><input data-h-idx="${i}" data-h-f="nama" value="${esc(r.nama)}" placeholder="Nama lengkap" style="width:140px;padding:4px;"></td>
                  <td><input data-h-idx="${i}" data-h-f="nip" value="${esc(r.nip)}" placeholder="NIP" style="width:130px;padding:4px;"></td>
                  <td><input data-h-idx="${i}" data-h-f="pangkat" value="${esc(r.pangkat)}" placeholder="Penata / IIIc" style="width:100px;padding:4px;"></td>
                  <td><input data-h-idx="${i}" data-h-f="jabatan" value="${esc(r.jabatan)}" placeholder="Jabatan" style="width:140px;padding:4px;"></td>
                  <td><input data-h-idx="${i}" data-h-f="noRek" value="${esc(r.noRek)}" placeholder="4025..." style="width:100px;padding:4px;"></td>
                  <td><input data-h-idx="${i}" data-h-f="jmlBulan" type="number" value="${r.jmlBulan}" style="width:52px;padding:4px;"></td>
                  <td><input data-h-idx="${i}" data-h-f="tarifBulan" type="number" value="${r.tarifBulan}" style="width:100px;padding:4px;"></td>
                  <td><input data-h-idx="${i}" data-h-f="pph21Persen" type="number" step="0.5" value="${r.pph21Persen}" style="width:58px;padding:4px;"></td>
                  <td class="num" style="white-space:nowrap;"><b>${fmtRp(ber)}</b></td>
                  <td><button type="button" class="btn btn-danger btn-sm" data-h-rm="${i}">×</button></td>
                </tr>`;
              }).join('')}
              <tr style="background:#f0fdfa;font-weight:700;">
                <td colspan="9" class="num">Total Bruto: ${fmtRp(totHonorSum)} • PPh 21: ${fmtRp(totPphSum)} • Total Transfer Bersih:</td>
                <td class="num" style="color:#0f766e;">${fmtRp(totBersihSum)}</td>
                <td></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>` : '';

    return `
      ${honorEditorHtml}
      <div class="card no-print">
        <div class="inline-actions" style="justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
          <h3 style="margin:0;">${catCfg.icon} ${esc(catCfg.title)}</h3>
          <span class="pill pill-teal">${esc(catCfg.defaultTipe)}</span>
        </div>
        <div class="notice" style="margin-bottom:12px;background:#f0fdfa;border:1px solid #99f6e4;color:#0f766e;">${esc(catCfg.hint)}</div>
        ${!isAdmin ? `<div class="notice notice-warn">Mode Lihat Saja (VIEWER).</div>` : `
        <form id="bj-form-spj">
          <input type="hidden" name="jenisSpj" value="${esc(catCfg.jenisSpj)}">
          <div class="form-grid">
            <div class="field"><label>Sumber Dana</label><select name="sumberDana"><option value="BLUD">BLUD</option><option value="BOK">BOK</option></select></div>
            <div class="field"><label>Tipe Kwitansi</label><select name="tipeBelanja"><option value="PENYEDIA" ${catCfg.defaultTipe === 'PENYEDIA' ? 'selected' : ''}>PENYEDIA (Tanpa Kotak Bendahara)</option><option value="SWAKELOLA" ${catCfg.defaultTipe === 'SWAKELOLA' ? 'selected' : ''}>SWAKELOLA / TAGIHAN (Ada Kotak Bendahara)</option><option value="KWITANSI_SAJA" ${catCfg.defaultTipe === 'KWITANSI_SAJA' ? 'selected' : ''}>KWITANSI SAJA (Ada Kotak Bendahara)</option></select></div>
            <div class="field"><label>Tanggal Kwitansi</label><input type="date" name="tglKwitansi" value="${new Date().toISOString().slice(0, 10)}" required></div>
            <div class="field"><label>Skema Pajak</label><select name="skemaPajak"><option value="Non-Pajak / Swakelola" ${catCfg.defaultSkema.includes('Non-Pajak') ? 'selected' : ''}>Non-Pajak / Swakelola</option><option value="Barang (PPN + PPh 22)" ${catCfg.defaultSkema.includes('Barang') ? 'selected' : ''}>Barang (PPN 11% + PPh 22)</option><option value="Mamin (PHR + PPh 22)" ${catCfg.defaultSkema.includes('Mamin') ? 'selected' : ''}>Mamin (PHR 10% + PPh 22)</option><option value="Non-PKP (PPh 22 saja)">Non-PKP (PPh 22 1,5%)</option></select></div>
            <div class="field"><label>Penyedia / Toko</label><select name="penyediaToko">${venOpts}</select></div>
            <div class="field"><label>Kode Rekening</label><select name="kodeRekAuto">${rekOpts}</select></div>
          </div>
          <div class="field"><label>Uraian Pekerjaan / Belanja</label><input name="uraianPekerjaan" required placeholder="${esc(catCfg.placeholder)}"></div>
          <div class="field">
            <div class="inline-actions" style="justify-content:space-between;margin-bottom:6px;">
              <label style="margin:0;">Rincian Barang / Jasa (Opsional jika langsung isi Nominal Bruto di bawah)</label>
              <button type="button" class="btn btn-outline btn-sm" id="bj-add-item">+ Tambah Baris Item</button>
            </div>
            <div class="table-wrap">
              <table>
                <thead><tr><th>Nama Barang / Jasa</th><th>Vol</th><th>Satuan</th><th>Harga Satuan</th><th class="num">Jumlah</th><th></th></tr></thead>
                <tbody>${draftRows}</tbody>
              </table>
            </div>
          </div>
          <div class="field"><label>Total Bruto Manual (dipakai jika tanpa rincian item)</label><input type="number" name="totalBruto" value="0"></div>
          <button type="submit" class="btn btn-primary">💾 Simpan &amp; Siapkan Kwitansi</button>
        </form>`}
      </div>
      <div class="card no-print">
        <h3>Riwayat ${esc(catCfg.jenisSpj)} (${list.length})</h3>
        <div class="table-wrap"><table><thead><tr><th>ID / Tgl</th><th>Dana / Tipe</th><th>Uraian &amp; Penyedia</th><th class="num">Bruto</th><th class="num">Pajak</th><th class="num">Netto</th><th>Aksi</th></tr></thead><tbody>${spjRows || '<tr><td colspan="7" class="center text-muted">Belum ada transaksi di kategori ini.</td></tr>'}</tbody></table></div>
      </div>
    `;
  }

  function renderUI(container) {
    const d = mState.data;
    if (!d) {
      container.innerHTML = `<div class="card"><p class="text-muted">Memuat data Modul C (SPJ Belanja Barang, Jasa &amp; Modal)...</p></div>`;
      return;
    }
    const isAdmin = mState.isAdmin;
    const db = computeDashboard(d);
    const maxBar = Math.max(1, ...db.tBulan);
    const yearOpts = db.availableYears.map((y) => `<option value="${y}" ${y === db.activeYear ? 'selected' : ''}>TA ${y}</option>`).join('');

    const venRows = d.penyediaList.map((v) => `
      <tr><td><strong>${esc(v.namaToko)}</strong></td><td>${esc(v.pimpinan)}</td><td>${esc(v.npwp)}</td><td>${esc(v.noRek)}</td>${isAdmin ? `<td><button class="btn btn-danger btn-sm" data-bj-del-ven="${v.id}">Hapus</button></td>` : ''}</tr>`).join('');
    const rekRows = d.rekeningList.map((r) => `
      <tr><td><span class="pill pill-teal">${esc(r.sumberDana)}</span></td><td>${esc(r.kodeRek)}</td><td>${esc(r.uraianRek)}</td>${isAdmin ? `<td><button class="btn btn-danger btn-sm" data-bj-del-rek="${r.id}">Hapus</button></td>` : ''}</tr>`).join('');

    const spjSelectOpts = d.transaksiList.map((t) => `<option value="${t.idSpj}" ${Number(mState.selectedSpjId) === t.idSpj ? 'selected' : ''}>#${t.idSpj} — [${esc(t.tipeBelanja)}] ${esc(t.uraianPekerjaan.slice(0, 44))}</option>`).join('');
    const activeCat = CAT_TABS.find((c) => c.tab === mState.activeTab);

    const dashRowsHtml = db.rows.map((r) => {
      const badgeCls = r.pct >= 80 ? 'high' : r.pct >= 40 ? 'mid' : 'low';
      const barCls = r.pct >= 80 ? '' : r.pct >= 40 ? 'warn' : 'low';
      return `
        <tr>
          <td style="min-width:210px;${r.style}">${r.icon} ${esc(r.jenisSpj)} <span style="font-size:10px;opacity:0.8;">(${r.count} SPJ)</span></td>
          <td class="num" style="white-space:nowrap;${r.style}">${fmtDec(r.pagu)}</td>
          ${r.perM.map((v) => `<td class="num" style="white-space:nowrap;${v > 0 ? 'font-weight:700;color:#0f766e;' : 'color:#94a3b8;'}">${v > 0 ? fmtDec(v) : '-'}</td>`).join('')}
          <td class="num" style="white-space:nowrap;font-weight:800;color:#0f766e;">${fmtDec(r.totalReal)}</td>
          <td class="num" style="white-space:nowrap;font-weight:700;color:#b45309;">${fmtDec(r.sisa)}</td>
          <td style="white-space:nowrap;text-align:center;">
            <div class="rev-bar-wrap"><div class="rev-bar-fill ${barCls}" style="width:${Math.min(100, r.pct)}%"></div></div>
            <span class="rev-pct-pill ${badgeCls}">${r.pct.toFixed(1)}%</span>
          </td>
        </tr>`;
    }).join('');

    container.innerHTML = `
      <div class="mod-layout">
        <aside class="mod-sidebar no-print">
          <div class="mod-sidebar-title">Menu Barang &amp; Jasa</div>
          <button class="mod-side-btn ${mState.activeTab === 'dashboard' ? 'active' : ''}" data-bj-tab="dashboard">📊 1. Dashboard &amp; Rekap 12 Bln</button>
          ${CAT_TABS.map((c) => `<button class="mod-side-btn ${mState.activeTab === c.tab ? 'active' : ''}" data-bj-tab="${c.tab}">${c.icon} ${esc(c.label)}</button>`).join('')}
          <button class="mod-side-btn ${mState.activeTab === 'master' ? 'active' : ''}" data-bj-tab="master">🏪 7. Penyedia &amp; Rekening</button>
          <button class="mod-side-btn ${mState.activeTab === 'print' ? 'active' : ''}" data-bj-tab="print">🖨️ 8. Cetak Kwitansi / BA F4</button>
        </aside>

        <div class="mod-content">
          <div class="card no-print" style="margin-bottom:14px;">
            <div class="form-grid" style="align-items:end;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));">
              <div class="field" style="margin:0;">
                <label>Sumber Dana</label>
                <select id="bj-filter-dana">
                  <option value="SEMUA" ${mState.filterDana === 'SEMUA' ? 'selected' : ''}>Semua Dana (BLUD &amp; BOK)</option>
                  <option value="BLUD" ${mState.filterDana === 'BLUD' ? 'selected' : ''}>BLUD</option>
                  <option value="BOK" ${mState.filterDana === 'BOK' ? 'selected' : ''}>BOK</option>
                </select>
              </div>
              <div class="field" style="margin:0;">
                <label>Tahun Anggaran</label>
                <select id="bj-dash-year">${yearOpts}</select>
              </div>
              <div class="field" style="margin:0;">
                <label>Dari Bulan</label>
                <select id="bj-filter-dari">${BULAN_INDO.map((nm, i) => `<option value="${i + 1}" ${mState.filterBulanDari === i + 1 ? 'selected' : ''}>${i + 1} - ${nm}</option>`).join('')}</select>
              </div>
              <div class="field" style="margin:0;">
                <label>Sampai Bulan</label>
                <select id="bj-filter-sampai">${BULAN_INDO.map((nm, i) => `<option value="${i + 1}" ${mState.filterBulanSampai === i + 1 ? 'selected' : ''}>${i + 1} - ${nm}</option>`).join('')}</select>
              </div>
            </div>
          </div>

          <div class="rev-kpi-grid no-print">
            <div class="rev-kpi-card rev-kpi-teal">
              <span>Total Transaksi SPJ</span>
              <strong>${db.filteredList.length} SPJ</strong>
              <small>${mState.filterDana === 'SEMUA' ? 'BLUD & BOK' : 'Dana ' + mState.filterDana} • TA ${esc(db.activeYear)}</small>
            </div>
            <div class="rev-kpi-card rev-kpi-blue">
              <span>Total Bruto</span>
              <strong>${fmtRp(db.tReal)}</strong>
              <small>Periode ${BULAN_SHORT[Math.min(mState.filterBulanDari, mState.filterBulanSampai) - 1]}–${BULAN_SHORT[Math.max(mState.filterBulanDari, mState.filterBulanSampai) - 1]} ${esc(db.activeYear)}</small>
            </div>
            <div class="rev-kpi-card rev-kpi-purple">
              <span>Total Pajak Dipotong</span>
              <strong>${fmtRp(db.tPajak)}</strong>
              <small>PPN / PHR / PPh 22 otomatis</small>
            </div>
            <div class="rev-kpi-card rev-kpi-amber">
              <span>Total Netto Dibayar</span>
              <strong>${fmtRp(db.tNetto)}</strong>
              <small>Sisa Pagu: ${fmtRp(db.tSisa)}</small>
            </div>
          </div>

          ${mState.activeTab === 'dashboard' ? `
            <div class="card no-print" style="margin-bottom:16px;">
              <div class="inline-actions" style="justify-content:space-between;margin-bottom:10px;flex-wrap:wrap;gap:8px;">
                <h3 style="margin:0;">📈 Grafik Realisasi Belanja Barang, Jasa &amp; Modal (${mState.filterDana === 'SEMUA' ? 'Semua Dana' : 'Dana ' + mState.filterDana} • TA ${esc(db.activeYear)})</h3>
                <span class="pill pill-teal">Otomatis dari Input Kwitansi</span>
              </div>
              <div class="rev-month-chart">
                ${db.tBulan.map((v, i) => `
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
                  <h3 style="margin:0;">📊 Rekapitulasi Pagu &amp; Realisasi 12 Bulan Per Kategori (TA ${esc(db.activeYear)})</h3>
                  <div class="text-muted" style="font-size:12px;margin-top:2px;">
                    Total Pagu: <b>${fmtRp(db.tPagu)}</b> • Realisasi: <b>${fmtRp(db.tReal)}</b> (${db.tPct.toFixed(1)}%) • Sisa: <b>${fmtRp(db.tSisa)}</b>
                  </div>
                </div>
                <div class="inline-actions" style="gap:8px;">
                  <button class="btn btn-primary btn-sm" id="bj-btn-goto-barjas">➕ Input Kwitansi</button>
                  <button class="btn btn-outline btn-sm" id="bj-btn-goto-rekap">🖨 Cetak Rekap F4</button>
                </div>
              </div>
              <div class="table-wrap">
                <table class="rev-rekap-table" style="font-size:11px;">
                  <thead>
                    <tr>
                      <th rowspan="2" style="min-width:210px;">KATEGORI BELANJA</th>
                      <th rowspan="2" style="min-width:95px;">PAGU (Rp)</th>
                      <th colspan="12">BULAN REALISASI (${esc(db.activeYear)})</th>
                      <th rowspan="2" style="min-width:95px;">JUMLAH</th>
                      <th rowspan="2" style="min-width:95px;">SISA PAGU</th>
                      <th rowspan="2" style="min-width:125px;">CAPAIAN</th>
                    </tr>
                    <tr>${[1,2,3,4,5,6,7,8,9,10,11,12].map((n) => `<th style="min-width:68px;">${n}</th>`).join('')}</tr>
                  </thead>
                  <tbody>
                    ${dashRowsHtml}
                    <tr class="rev-row-total">
                      <td class="center"><b>TOTAL TA ${esc(db.activeYear)}</b></td>
                      <td class="num" style="white-space:nowrap;"><b>${fmtDec(db.tPagu)}</b></td>
                      ${db.tBulan.map((v) => `<td class="num" style="white-space:nowrap;"><b>${v > 0 ? fmtDec(v) : '-'}</b></td>`).join('')}
                      <td class="num" style="white-space:nowrap;"><b>${fmtDec(db.tReal)}</b></td>
                      <td class="num" style="white-space:nowrap;"><b>${fmtDec(db.tSisa)}</b></td>
                      <td class="center"><b>${db.tPct.toFixed(1)}%</b></td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          ` : ''}

          ${activeCat ? renderCategoryInputAndList(activeCat, d, isAdmin) : ''}

          ${mState.activeTab === 'master' ? `
            <div class="card no-print">
              <h3>Master Penyedia / Toko</h3>
              ${!isAdmin ? '' : `
              <form id="bj-form-ven">
                <div class="form-grid">
                  <div class="field"><label>Nama Toko / Penyedia</label><input name="namaToko" required></div>
                  <div class="field"><label>Pimpinan / Pemilik</label><input name="pimpinan"></div>
                  <div class="field"><label>NPWP</label><input name="npwp"></div>
                  <div class="field"><label>No. Rekening</label><input name="noRek"></div>
                  <div class="field"><label>Alamat</label><input name="alamat"></div>
                </div>
                <button type="submit" class="btn btn-primary">+ Tambah Penyedia</button>
              </form>`}
              <div class="table-wrap mt-12"><table><thead><tr><th>Nama Toko</th><th>Pimpinan</th><th>NPWP</th><th>No. Rek</th>${isAdmin ? '<th>Aksi</th>' : ''}</tr></thead><tbody>${venRows || '<tr><td colspan="5" class="center text-muted">Belum ada penyedia.</td></tr>'}</tbody></table></div>
            </div>
            <div class="card no-print">
              <h3>Master Rekening Belanja Barang &amp; Jasa</h3>
              ${!isAdmin ? '' : `
              <form id="bj-form-rek">
                <div class="form-grid">
                  <div class="field"><label>Sumber Dana</label><select name="sumberDana"><option value="BLUD">BLUD</option><option value="BOK">BOK</option></select></div>
                  <div class="field"><label>Kode Rekening</label><input name="kodeRek" required placeholder="5.1.02.01.01.0024"></div>
                  <div class="field"><label>Uraian Rekening</label><input name="uraianRek" required></div>
                </div>
                <button type="submit" class="btn btn-primary">+ Tambah Rekening</button>
              </form>`}
              <div class="table-wrap mt-12"><table><thead><tr><th>Dana</th><th>Kode Rekening</th><th>Uraian</th>${isAdmin ? '<th>Aksi</th>' : ''}</tr></thead><tbody>${rekRows || '<tr><td colspan="4" class="center text-muted">Belum ada rekening.</td></tr>'}</tbody></table></div>
            </div>
          ` : ''}

          ${mState.activeTab === 'print' ? `
            <div class="card">
              <div class="inline-actions no-print" style="justify-content:space-between;margin-bottom:12px;">
                <h3 style="margin:0;">Pratinjau &amp; Cetak Kwitansi / Berita Acara F4</h3>
                <span class="orient-pill">Orientasi: F4 ${mState.docType === 'REKAP' ? 'Landscape' : 'Portrait'}</span>
              </div>
              <div class="print-toolbar no-print">
                <div class="field" style="margin:0"><label>Dokumen Cetak</label>
                  <select id="bj-print-type">
                    <option value="KWITANSI_PENYEDIA" ${mState.docType === 'KWITANSI_PENYEDIA' ? 'selected' : ''}>1. Kwitansi Penyedia (Tanpa Kotak Bendahara Kanan Atas)</option>
                    <option value="KWITANSI_SWAKELOLA" ${mState.docType === 'KWITANSI_SWAKELOLA' ? 'selected' : ''}>2. Kwitansi Swakelola / Tagihan / PMT (Ada Kotak Bendahara)</option>
                    <option value="BAP" ${mState.docType === 'BAP' ? 'selected' : ''}>3. Berita Acara Pembayaran / BAP (Portrait)</option>
                    <option value="BAST" ${mState.docType === 'BAST' ? 'selected' : ''}>4. Berita Acara Penyerahan Barang ke Pengelola (Portrait)</option>
                    <option value="REKAP" ${mState.docType === 'REKAP' ? 'selected' : ''}>5. Rekapitulasi SPJ Barang &amp; Jasa (Landscape)</option>
                    <option value="DAFTAR_HONOR" ${mState.docType === 'DAFTAR_HONOR' ? 'selected' : ''}>6. Daftar Rincian Penerimaan Honor / Kontrak BLUD (Landscape)</option>
                    <option value="DAFTAR_TRANSFER" ${mState.docType === 'DAFTAR_TRANSFER' ? 'selected' : ''}>7. Daftar Transfer Honor / Kontrak BLUD (Portrait)</option>
                  </select>
                </div>
                <div class="field" style="margin:0;grid-column:span 2"><label>Pilih SPJ</label><select id="bj-print-spj">${spjSelectOpts}</select></div>
                <button class="btn btn-primary" id="bj-btn-print">🖨️ Cetak / PDF</button>
              </div>
              <div class="preview-stage">
                <div id="bj-f4-paper" class="f4-paper ${['REKAP', 'DAFTAR_HONOR'].includes(mState.docType) ? 'landscape' : 'portrait'}">
                  ${buildPrintHtml()}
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
    container.querySelectorAll('[data-bj-tab]').forEach((b) => {
      b.addEventListener('click', () => { mState.activeTab = b.dataset.bjTab; renderUI(container); });
    });

    container.querySelector('#bj-filter-dana')?.addEventListener('change', (e) => {
      mState.filterDana = e.target.value;
      renderUI(container);
    });
    container.querySelector('#bj-dash-year')?.addEventListener('change', (e) => {
      mState.selectedYear = e.target.value;
      renderUI(container);
    });
    container.querySelector('#bj-filter-dari')?.addEventListener('change', (e) => {
      mState.filterBulanDari = Number(e.target.value) || 1;
      renderUI(container);
    });
    container.querySelector('#bj-filter-sampai')?.addEventListener('change', (e) => {
      mState.filterBulanSampai = Number(e.target.value) || 12;
      renderUI(container);
    });
    container.querySelector('#bj-btn-goto-barjas')?.addEventListener('click', () => {
      mState.activeTab = 'barjas';
      renderUI(container);
    });
    container.querySelector('#bj-btn-goto-rekap')?.addEventListener('click', () => {
      mState.activeTab = 'print';
      mState.docType = 'REKAP';
      renderUI(container);
    });

    container.querySelector('#bj-honor-judul')?.addEventListener('input', (e) => { mState.honorJudul = e.target.value; });
    container.querySelector('#bj-honor-periode')?.addEventListener('input', (e) => { mState.honorPeriode = e.target.value; });
    container.querySelector('#bj-honor-koderek')?.addEventListener('input', (e) => { mState.honorKodeRek = e.target.value; });
    container.querySelector('#bj-honor-add')?.addEventListener('click', () => {
      mState.honorRows.push({ nama: '', nip: '', pangkat: '', jabatan: 'Tenaga Kontrak BLUD', noRek: '', jmlBulan: 1, tarifBulan: 0, pph21Persen: 0 });
      saveHonorRows(mState.honorRows);
      renderUI(container);
    });
    container.querySelectorAll('[data-h-rm]').forEach((b) => {
      b.addEventListener('click', () => {
        if (mState.honorRows.length > 1) mState.honorRows.splice(Number(b.dataset.hRm), 1);
        saveHonorRows(mState.honorRows);
        renderUI(container);
      });
    });
    container.querySelectorAll('[data-h-idx]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const i = Number(inp.dataset.hIdx);
        const f = inp.dataset.hF;
        mState.honorRows[i][f] = ['jmlBulan', 'tarifBulan', 'pph21Persen'].includes(f) ? Number(inp.value) || 0 : inp.value;
        saveHonorRows(mState.honorRows);
      });
    });
    container.querySelector('#bj-honor-print-rincian')?.addEventListener('click', () => {
      mState.docType = 'DAFTAR_HONOR';
      mState.activeTab = 'print';
      renderUI(container);
    });
    container.querySelector('#bj-honor-print-tf')?.addEventListener('click', () => {
      mState.docType = 'DAFTAR_TRANSFER';
      mState.activeTab = 'print';
      renderUI(container);
    });

    container.querySelector('#bj-add-item')?.addEventListener('click', () => {
      mState.draftItems.push({ namaBarang: '', merk: '-', volume: 1, satuan: 'Paket', hargaSatuan: 0 });
      renderUI(container);
    });

    container.querySelectorAll('[data-remove-item]').forEach((b) => {
      b.addEventListener('click', () => {
        const idx = Number(b.dataset.removeItem);
        if (mState.draftItems.length > 1) mState.draftItems.splice(idx, 1);
        renderUI(container);
      });
    });

    container.querySelectorAll('[data-item-idx]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const idx = Number(inp.dataset.itemIdx);
        const f = inp.dataset.itemField;
        mState.draftItems[idx][f] = f === 'volume' || f === 'hargaSatuan' ? Number(inp.value) || 0 : inp.value;
      });
    });

    container.querySelector('#bj-form-spj')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = Object.fromEntries(new FormData(e.target).entries());
      payload.items = mState.draftItems.filter((it) => it.namaBarang.trim());
      try {
        const res = await window.SPJ_API.post('/api/apps/BARJAS/spj', payload);
        mState.data = res.dashboard;
        mState.selectedSpjId = res.idSpj;
        mState.docType = payload.tipeBelanja === 'PENYEDIA' ? 'KWITANSI_PENYEDIA' : 'KWITANSI_SWAKELOLA';
        mState.draftItems = [{ namaBarang: '', merk: '-', volume: 1, satuan: 'Paket', hargaSatuan: 0 }];
        mState.toast(res.message, 'success');
        renderUI(container);
      } catch (err) { mState.toast(err.message, 'error'); }
    });

    container.querySelectorAll('[data-bj-print-spj]').forEach((b) => {
      b.addEventListener('click', () => {
        mState.selectedSpjId = Number(b.dataset.bjPrintSpj);
        const tipe = String(b.dataset.bjPrintTipe || '').toUpperCase();
        mState.docType = tipe === 'PENYEDIA' ? 'KWITANSI_PENYEDIA' : 'KWITANSI_SWAKELOLA';
        mState.activeTab = 'print';
        renderUI(container);
      });
    });

    container.querySelectorAll('[data-bj-del-spj]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (!confirm('Hapus SPJ ini?')) return;
        try {
          const res = await window.SPJ_API.del(`/api/apps/BARJAS/spj/${b.dataset.bjDelSpj}`);
          mState.data = res.dashboard;
          mState.toast(res.message, 'success');
          renderUI(container);
        } catch (err) { mState.toast(err.message, 'error'); }
      });
    });

    container.querySelector('#bj-form-ven')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await window.SPJ_API.post('/api/apps/BARJAS/penyedia', Object.fromEntries(new FormData(e.target).entries()));
        mState.data = res.dashboard;
        mState.toast(res.message, 'success');
        renderUI(container);
      } catch (err) { mState.toast(err.message, 'error'); }
    });

    container.querySelectorAll('[data-bj-del-ven]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (!confirm('Hapus penyedia?')) return;
        const res = await window.SPJ_API.del(`/api/apps/BARJAS/penyedia/${b.dataset.bjDelVen}`);
        mState.data = res.dashboard;
        renderUI(container);
      });
    });

    container.querySelector('#bj-form-rek')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await window.SPJ_API.post('/api/apps/BARJAS/rekening', Object.fromEntries(new FormData(e.target).entries()));
        mState.data = res.dashboard;
        mState.toast(res.message, 'success');
        renderUI(container);
      } catch (err) { mState.toast(err.message, 'error'); }
    });

    container.querySelectorAll('[data-bj-del-rek]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (!confirm('Hapus rekening?')) return;
        const res = await window.SPJ_API.del(`/api/apps/BARJAS/rekening/${b.dataset.bjDelRek}`);
        mState.data = res.dashboard;
        renderUI(container);
      });
    });

    const updatePrint = () => {
      mState.docType = container.querySelector('#bj-print-type').value;
      mState.selectedSpjId = Number(container.querySelector('#bj-print-spj').value) || null;
      const isLandscape = ['REKAP', 'DAFTAR_HONOR'].includes(mState.docType);
      const paper = container.querySelector('#bj-f4-paper');
      paper.className = `f4-paper ${isLandscape ? 'landscape' : 'portrait'}`;
      paper.innerHTML = buildPrintHtml();
      const pill = container.querySelector('.orient-pill');
      if (pill) pill.textContent = `Orientasi: F4 ${isLandscape ? 'Landscape' : 'Portrait'}`;
    };
    container.querySelector('#bj-print-type')?.addEventListener('change', updatePrint);
    container.querySelector('#bj-print-spj')?.addEventListener('change', updatePrint);
    container.querySelector('#bj-btn-print')?.addEventListener('click', () => {
      const isLandscape = ['REKAP', 'DAFTAR_HONOR'].includes(mState.docType);
      let s = document.getElementById('spj-dynamic-page-style');
      if (!s) { s = document.createElement('style'); s.id = 'spj-dynamic-page-style'; document.head.appendChild(s); }
      s.textContent = `@media print { @page { size: F4 ${isLandscape ? 'landscape' : 'portrait'}; margin: 12mm; } }`;
      window.print();
    });
  }

  window.SPJ_MODUL_C = {
    async mount(container, { toast }) {
      mState.toast = toast || (() => {});
      mState.data = null;
      mState.activeTab = 'dashboard';
      mState.selectedYear = null;
      mState.filterDana = 'SEMUA';
      mState.filterBulanDari = 1;
      mState.filterBulanSampai = 12;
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
