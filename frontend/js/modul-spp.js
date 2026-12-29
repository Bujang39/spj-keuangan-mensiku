/**
 * Modul D: SPP, SPM & SKPB BLUD
 * Format print F4 disesuaikan 100% dengan 6 dokumen PDF resmi UPTD Puskesmas Mensiku:
 * 1. Surat Pengantar SPP (Portrait)
 * 2. Ringkasan SPP (Portrait)
 * 3. Rincian Rencana Penggunaan (Portrait)
 * 4. Surat Perintah Membayar / SPM (Landscape)
 * 5. Surat Kuasa Pemindah Bukuan / SKPB (Portrait)
 * 6. Surat Pernyataan Pengajuan SPP (Portrait)
 */
(function () {
  const BULAN_INDO = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];

  let mState = {
    data: null,
    activeTab: 'print', // Default: langsung tampil Pratinjau & Cetak F4
    isAdmin: false,
    selectedSppId: null,
    docType: 'PENGANTAR', // PENGANTAR | RINGKASAN | RINCIAN | SPM | SKPB | PERNYATAAN
    draftItems: [{ uraian: '', nominal: 0, ppn: 0, pph21: 0, pph22: 0, pph42: 0, bpjs1: 0 }],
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
  const fmtAcc = (n) => {
    const v = Number(n || 0);
    return Math.abs(v) < 0.005 ? '-' : v.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };
  const fmtAccZero = (n) => Number(n || 0).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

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

  function terbilangRupiah(nilai) {
    const abs = Math.abs(Number(nilai) || 0);
    const bulat = Math.floor(abs);
    const des = Math.round((abs - bulat) * 100);
    let txt = terbilang(bulat);
    if (des > 0) txt += ` Koma ${terbilang(des)}`;
    return `${txt} Rupiah`.toUpperCase();
  }

  async function fetchData() {
    const [res, master] = await Promise.all([
      window.SPJ_API.get('/api/apps/SPP/data'),
      window.SPJ_API.get('/api/master').catch(() => null),
    ]);
    if (master?.pejabatList) {
      res.pejabatMap = {};
      master.pejabatList.forEach((p) => { res.pejabatMap[p.role_key] = p; });
    }
    if (master?.instansi) {
      res.instansiAll = master.instansi;
    }
    mState.data = res;
    mState.isAdmin = res.role === 'ADMIN';
    if (!mState.selectedSppId && res.trxHeaders?.length) {
      mState.selectedSppId = res.trxHeaders[0].idSpp;
    }
    return res;
  }

  function renderKopHtml(m) {
    const a = m.assets || {};
    const left = a.logoPemkab ? `<img src="${esc(a.logoPemkab)}" alt="Logo Pemkab">` : `<div class="logo-fallback">LOGO<br>SINTANG</div>`;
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

  function renderTtdPptkBend(d, tglIso) {
    const m = d.meta;
    const pptk = d.pejabatMap?.PPTK || m.pptk || { nama: '-', pangkat: '-', nip: '-' };
    const bend = d.pejabatMap?.BENDAHARA_PENGELUARAN || m.bendahara || { nama: '-', pangkat: '-', nip: '-' };
    const ttdBend = m.assets?.ttdBendahara ? `<img src="${esc(m.assets.ttdBendahara)}" class="ttd-overlay-img" alt="TTD">` : '';
    return `
      <div class="ttd-grid" style="margin-top:22px;">
        <div class="ttd-col">
          <div>Mengetahui :</div>
          <div>Pejabat Pelaksana Teknis Kegiatan</div>
          <div class="ttd-sign-space"></div>
          <div><b><u>${esc(pptk.nama || '-')}</u></b></div>
          <div>${esc(pptk.pangkat || '')}</div>
          <div>NIP. ${esc(pptk.nip || '-')}</div>
        </div>
        <div class="ttd-col">
          <div>${esc(m.kotaTtd || 'Binjai Hulu')}, ${esc(fmtTglIndo(tglIso))}</div>
          <div>Bendahara Pengeluaran Pembantu</div>
          <div class="ttd-sign-space">${ttdBend}</div>
          <div><b><u>${esc(bend.nama || '-')}</u></b></div>
          <div>${esc(bend.pangkat || '')}</div>
          <div>NIP. ${esc(bend.nip || '-')}</div>
        </div>
      </div>
    `;
  }

  function renderTtdKpaCap(d, tglIso) {
    const m = d.meta;
    const kpa = d.pejabatMap?.KPA || m.kpa || { nama: '-', pangkat: '-', nip: '-' };
    const cap = m.assets?.capKapus ? `<img src="${esc(m.assets.capKapus)}" class="ttd-cap-img" alt="Cap">` : '';
    const ttd = m.assets?.ttdKapus ? `<img src="${esc(m.assets.ttdKapus)}" class="ttd-overlay-img" alt="TTD KPA">` : '';
    return `
      <div style="text-align:center;font-size:8.4pt;break-inside:avoid;">
        <div>${esc(m.kotaTtd || 'Binjai Hulu')}, ${esc(fmtTglIndo(tglIso))}</div>
        <div>Kuasa Pengguna Anggaran</div>
        <div class="ttd-sign-space">${cap}${ttd}</div>
        <div><b><u>${esc(kpa.nama || '-')}</u></b></div>
        <div>${esc(kpa.pangkat || '')}</div>
        <div>NIP. ${esc(kpa.nip || '-')}</div>
      </div>
    `;
  }

  function buildDocHtml(type) {
    const d = mState.data;
    const m = d.meta;
    const spp = d.trxHeaders.find((h) => h.idSpp === mState.selectedSppId) || d.trxHeaders[0];
    if (!spp) return `${renderKopHtml(m)}<p class="center" style="margin-top:30px;">Belum ada dokumen SPP/SPM untuk dicetak.</p>`;

    const kpa = d.pejabatMap?.KPA || m.kpa || {};
    const bendTerima = d.pejabatMap?.BENDAHARA_PENERIMAAN || { nama: '-', pangkat: '-', nip: '-' };
    const kasubag = d.pejabatMap?.KASUBAG_TU || { nama: '-', pangkat: '-', nip: '-' };
    const inst = d.instansiAll || {};
    const npwp = inst.NPWP_INSTANSI || '-';
    const nomorSpm = String(spp.nomorSpp || '').replace(/\/SPP\//i, '/SPM/');
    const sisaDanaSpd = Math.max(0, d.summary.totalSpd - d.summary.totalBelanja);

    // Hitung total pajak per jenis dari items
    const pjk = { ppn: 0, pph21: 0, pph22: 0, pph42: 0, bpjs1: 0 };
    (spp.items || []).forEach((it) => {
      pjk.ppn += Number(it.ppn) || 0;
      pjk.pph21 += Number(it.pph21) || 0;
      pjk.pph22 += Number(it.pph22) || 0;
      pjk.pph42 += Number(it.pph42) || 0;
      pjk.bpjs1 += Number(it.bpjs1) || 0;
    });
    const totPjk = pjk.ppn + pjk.pph21 + pjk.pph22 + pjk.pph42 + pjk.bpjs1;
    const netto = spp.totalBelanja - totPjk;

    // 1. SURAT PENGANTAR SPP (Portrait)
    if (type === 'PENGANTAR') {
      return `
        <div style="text-align:center;font-weight:800;font-size:10.5pt;line-height:1.4;">
          <div>${esc(m.pemda || 'PEMERINTAH KABUPATEN SINTANG')}</div>
          <div>SURAT PERMINTAAN PEMBAYARAN LANGSUNG ${esc(spp.kategori.toUpperCase())}</div>
          <div>( SPP - ${esc(spp.jenisPengajuan)} ${esc(spp.kategori.toUpperCase())} )</div>
          <div style="font-weight:600;font-size:9.5pt;">Nomor : ${esc(spp.nomorSpp)}</div>
        </div>
        <div style="text-align:center;font-weight:800;text-decoration:underline;font-size:10.5pt;margin:18px 0 14px;">SURAT PENGANTAR</div>
        <div style="font-size:9.2pt;line-height:1.45;margin-bottom:14px;">
          <div>Kepada Yth.</div>
          <div><b>Kuasa Pengguna Anggaran</b></div>
          <div><b>${esc(m.puskesmas || 'UPTD Puskesmas Mensiku')}</b></div>
          <div>di</div>
          <div style="padding-left:20px;"><b><u>T E M P A T</u></b></div>
        </div>
        <p style="font-size:9.2pt;line-height:1.5;text-align:justify;">
          Dengan memperhatikan Peraturan Bupati Kabupaten Sintang tentang Penjabaran APBD Kabupaten Sintang Tahun Anggaran ${esc(m.tahun)}, bersama ini kami mengajukan Surat Permintaan Pembayaran (${esc(spp.jenisPengajuan)}) sebagai berikut :
        </p>
        <table class="reg-cash-table" style="font-size:9.2pt;line-height:1.55;">
          <tr><td style="width:240px;">a. Urusan Pemerintahan</td><td style="width:12px;">:</td><td>1.02. Kesehatan</td></tr>
          <tr><td>b. SKPD</td><td>:</td><td>1.02.01. ${esc(m.dinas || 'Dinas Kesehatan')}</td></tr>
          <tr><td>c. Tahun Anggaran</td><td>:</td><td>${esc(m.tahun)}</td></tr>
          <tr><td>d. Dasar Pengeluaran SPD Nomor</td><td>:</td><td>${esc(spp.nomorSpd || '-')}<br>${spp.tglSpd ? 'Tanggal ' + esc(fmtTglIndo(spp.tglSpd)) : ''}</td></tr>
          <tr><td>e. Jumlah Sisa Dana SPD</td><td>:</td><td>Rp &nbsp;&nbsp; ${fmtAccZero(sisaDanaSpd)}</td></tr>
          <tr><td style="text-align:right;padding-right:10px;">Terbilang</td><td>:</td><td style="font-size:8.4pt;">${esc(terbilangRupiah(sisaDanaSpd))}</td></tr>
          <tr><td>f. Nama Bendahara Penerimaan</td><td>:</td><td>${esc(bendTerima.nama || '-')}</td></tr>
          <tr><td>g. Jumlah Pembayaran yang Diminta</td><td>:</td><td><b>Rp &nbsp;&nbsp; ${fmtAccZero(spp.totalBelanja)}</b></td></tr>
          <tr><td style="text-align:right;padding-right:10px;">Terbilang</td><td>:</td><td style="font-size:8.4pt;"><b>${esc(terbilangRupiah(spp.totalBelanja))}</b></td></tr>
          <tr><td>h. Nama dan Nomor Rekening Bank</td><td>:</td><td>Bank Kalbar Cabang Sintang</td></tr>
        </table>
        ${renderTtdPptkBend(d, spp.tglSpp)}
      `;
    }

    // 2. RINGKASAN SPP (Portrait — berbingkai kotak, menyatu 1 halaman!)
    if (type === 'RINGKASAN') {
      const spdRows = d.spdList.length
        ? d.spdList.map((s, i) => `
            <tr>
              <td class="center">${i + 1}</td>
              <td>${esc(s.nomorSpd)}</td>
              <td class="center">${esc(fmtTglIndo(s.tglSpd))}</td>
              <td class="num">Rp. &nbsp; ${fmtAccZero(s.danaMasuk)}</td>
            </tr>`).join('')
        : `<tr><td colspan="4" class="center">Belum ada data SPD</td></tr>`;
      const sisaBelumSpd = d.summary.totalPagu - d.summary.totalSpd;
      const sisaSpdBelumBelanja = d.summary.totalSpd - d.summary.totalBelanja;

      return `
        <div class="box-frame">
          <div style="text-align:center;font-weight:800;font-size:9.8pt;line-height:1.35;border-bottom:1.5px solid #000;padding-bottom:6px;">
            <div>${esc(m.pemda)}</div>
            <div>SURAT PERMINTAAN PEMBAYARAN ${esc(spp.kategori.toUpperCase())}</div>
            <div>( SPP - ${esc(spp.jenisPengajuan)} )</div>
            <div style="font-weight:600;font-size:8.8pt;">Nomor : ${esc(spp.nomorSpp)}</div>
            <div style="margin-top:4px;letter-spacing:2px;">R I N G K A S A N</div>
          </div>
          <table class="reg-cash-table" style="font-size:7.9pt;line-height:1.32;margin-top:4px;">
            <tr><td style="width:20px;">1</td><td style="width:190px;">Program</td><td style="width:10px;">:</td><td>Program Badan Layanan Umum Daerah</td></tr>
            <tr><td>2</td><td>Kegiatan</td><td>:</td><td>Peningkatan Pelayanan dan Pendukung Pelayanan BLUD ${esc(m.puskesmas)}</td></tr>
            <tr><td>3</td><td>Nomor DPA-/DPPA-/DPAL-SKPD</td><td>:</td><td>${esc(inst.KODE_INSTANSI || '1.02.01.2.10.0001')}</td></tr>
            <tr><td>4</td><td>Nama Perusahaan / Unit</td><td>:</td><td>${esc(m.puskesmas)}</td></tr>
            <tr><td>5</td><td>Bentuk Perusahaan</td><td>:</td><td>a. PT / NV &nbsp; b. CV &nbsp; c. Firma &nbsp; d. Lain-lain</td></tr>
            <tr><td>6</td><td>Alamat Perusahaan</td><td>:</td><td>${esc(m.alamat)}</td></tr>
            <tr><td>7</td><td>Nama Pimpinan</td><td>:</td><td>${esc(kpa.nama || '-')}</td></tr>
            <tr><td>8</td><td>Nama dan Nomor Rekening Bank</td><td>:</td><td>Bank Kalbar Cabang Sintang</td></tr>
            <tr><td>9</td><td>NPWP</td><td>:</td><td>${esc(npwp)}</td></tr>
            <tr><td>10</td><td>Waktu Pelaksanaan Kegiatan</td><td>:</td><td>${esc(spp.waktuPelaksanaan || spp.bulan + ' ' + m.tahun)}</td></tr>
            <tr><td>11</td><td>Deskripsi Pekerjaan</td><td>:</td><td>${esc(spp.deskripsi || spp.kategori)}</td></tr>
          </table>
          <table class="doc-table" style="font-size:7.8pt;margin-top:6px;">
            <tr class="row-subtotal"><td colspan="3" class="center"><b>RINGKASAN DPA-/DPPA-/DPAL-SKPD</b></td></tr>
            <tr><td colspan="2" class="num"><b>Jumlah dana DPA-SKPD / DPPA-SKPD</b></td><td class="num" style="width:150px;"><b>Rp. &nbsp; ${fmtAccZero(d.summary.totalPagu)} &nbsp; (I)</b></td></tr>
          </table>
          <table class="doc-table" style="font-size:7.6pt;margin-top:4px;">
            <tr class="row-subtotal"><td colspan="4" class="center"><b>RINGKASAN SPD</b></td></tr>
            <tr><th style="width:28px;">No</th><th>Nomor SPD</th><th style="width:120px;">Tanggal SPD</th><th style="width:150px;">Jumlah Dana</th></tr>
            ${spdRows}
            <tr><td colspan="3" class="num"><b>JUMLAH (II)</b></td><td class="num"><b>Rp. &nbsp; ${fmtAccZero(d.summary.totalSpd)}</b></td></tr>
            <tr><td colspan="3" class="num"><i>Sisa dana yang belum di SPD-kan (I - II)</i></td><td class="num">Rp. &nbsp; ${fmtAccZero(sisaBelumSpd)}</td></tr>
          </table>
          <table class="doc-table" style="font-size:7.8pt;margin-top:4px;">
            <tr class="row-subtotal"><td colspan="2" class="center"><b>RINGKASAN BELANJA</b></td></tr>
            <tr><td>Belanja UP / GU / TU</td><td class="num" style="width:150px;">Rp. &nbsp; ${fmtAcc(spp.jenisPengajuan === 'UP' ? spp.totalBelanja : 0)}</td></tr>
            <tr><td>Belanja LS Gaji Tunjangan / Barjas / Modal BLUD</td><td class="num">Rp. &nbsp; ${fmtAccZero(d.summary.totalBelanja)}</td></tr>
            <tr><td class="num"><b>JUMLAH (III)</b></td><td class="num"><b>Rp. &nbsp; ${fmtAccZero(d.summary.totalBelanja)}</b></td></tr>
            <tr><td class="num"><i>Sisa SPD yang telah diterbitkan, belum dibelanjakan (II - III)</i></td><td class="num"><b>Rp. &nbsp; ${fmtAccZero(sisaSpdBelumBelanja)}</b></td></tr>
          </table>
          ${renderTtdPptkBend(d, spp.tglSpp)}
        </div>
      `;
    }

    // 3. RINCIAN RENCANA PENGGUNAAN (Portrait)
    if (type === 'RINCIAN') {
      const itemRows = (spp.items || []).map((it) => `
        <tr>
          <td></td>
          <td>${esc(it.uraian)}</td>
          <td class="num">Rp &nbsp; ${fmtAccZero(it.nominal)}</td>
        </tr>`).join('');
      return `
        <div class="box-frame">
          <div style="text-align:center;font-weight:800;font-size:9.8pt;line-height:1.35;margin-bottom:8px;">
            <div>${esc(m.pemda)}</div>
            <div>SURAT PERMINTAAN PEMBAYARAN ${esc(spp.kategori.toUpperCase())}</div>
            <div>( SPP - ${esc(spp.jenisPengajuan)} )</div>
            <div style="font-weight:600;font-size:8.8pt;">Nomor : ${esc(spp.nomorSpp)}</div>
            <div style="margin-top:6px;">RINCIAN<br>RENCANA PENGGUNAAN</div>
          </div>
          <table class="doc-table" style="font-size:8.4pt;">
            <thead>
              <tr>
                <th style="width:36px;">No.</th>
                <th style="width:200px;">Kode Rekening (Jenis)</th>
                <th>Uraian</th>
                <th style="width:140px;">Jumlah</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td class="center"><b>1</b></td>
                <td>${esc(spp.kodeRek)}</td>
                <td><b>${esc(spp.kategori.toUpperCase())}</b></td>
                <td class="num"></td>
              </tr>
              ${(spp.items || []).map((it) => `
                <tr>
                  <td></td>
                  <td></td>
                  <td style="padding:6px 8px;">${esc(it.uraian)}</td>
                  <td class="num" style="padding:6px 8px;">Rp &nbsp; ${fmtAccZero(it.nominal)}</td>
                </tr>`).join('')}
              <tr class="row-subtotal">
                <td colspan="3" class="center"><b>T O T A L</b></td>
                <td class="num"><b>Rp &nbsp; ${fmtAccZero(spp.totalBelanja)}</b></td>
              </tr>
            </tbody>
          </table>
          <div style="font-size:8.6pt;margin:10px 0;">Terbilang : &nbsp; <b><i>${esc(terbilangRupiah(spp.totalBelanja))}</i></b></div>
          ${renderTtdPptkBend(d, spp.tglSpp)}
        </div>
      `;
    }

    // 4. SURAT PERINTAH MEMBAYAR / SPM (F4 Landscape — 1 halaman utuh!)
    if (type === 'SPM') {
      return `
        <div class="box-frame">
          <div style="text-align:center;font-weight:800;font-size:10.5pt;line-height:1.3;">
            <div>${esc(m.pemda)}</div>
            <div>SURAT PERINTAH MEMBAYAR (SPM) ${esc(spp.kategori.toUpperCase())}</div>
            <div>TAHUN ANGGARAN ${esc(m.tahun)}</div>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:8.3pt;margin:6px 0;border-bottom:1.5px solid #000;padding-bottom:4px;">
            <div>Nomor SPM : <b>${esc(nomorSpm)}</b></div>
            <div>Format : <b>${esc(spp.jenisPengajuan)}</b></div>
          </div>
          <div style="display:grid;grid-template-columns:1.35fr 1fr;gap:10px;">
            <div style="font-size:8.1pt;line-height:1.4;border-right:1.5px solid #000;padding-right:10px;">
              <div><b>KUASA BENDAHARA KAS BLUD ${esc(m.puskesmas)}</b></div>
              <div>Supaya menerbitkan SKPB kepada :</div>
              <table class="reg-cash-table" style="font-size:8pt;margin-top:4px;">
                <tr><td style="width:170px;">UPTD</td><td>: ${esc(m.puskesmas)}</td></tr>
                <tr><td>Bendahara / Pihak Ketiga</td><td>: BEND PUSK MENSIKU</td></tr>
                <tr><td>Bank</td><td>: Bank Kalbar Cabang Sintang</td></tr>
                <tr><td>NPWP</td><td>: ${esc(npwp)}</td></tr>
                <tr><td>Dasar Pembayaran / SPD</td><td>: ${esc(spp.nomorSpd || '-')}<br>${spp.tglSpd ? 'Tanggal ' + esc(fmtTglIndo(spp.tglSpd)) : ''}</td></tr>
                <tr><td>Untuk Keperluan</td><td>: ${esc(spp.deskripsi || spp.kategori)}</td></tr>
              </table>
              <div style="border-top:1px solid #000;margin-top:6px;padding-top:4px;">
                <div><b>Pembebanan pada Kode Rekening :</b></div>
                <table class="reg-cash-table" style="font-size:8pt;">
                  <tr><td style="width:170px;">${esc(spp.kodeRek)}</td><td>${esc(spp.kategori.toUpperCase())}</td><td class="num"><b>Rp ${fmtAccZero(spp.totalBelanja)}</b></td></tr>
                </table>
              </div>
              <div style="border-top:1px solid #000;margin-top:14px;padding-top:6px;">
                <div><b>Jumlah SPP yang Diminta : Rp &nbsp; ${fmtAccZero(spp.totalBelanja)}</b></div>
                <div style="font-size:7.6pt;margin-top:2px;"><b>${esc(terbilangRupiah(spp.totalBelanja))}</b></div>
                <div style="margin-top:6px;">Nomor SPP : ${esc(spp.nomorSpp)} &nbsp;&nbsp; Tanggal : ${esc(fmtTglIndo(spp.tglSpp))}</div>
                <div style="font-size:7.2pt;margin-top:4px;font-style:italic;">SPM ini sah apabila telah ditandatangani dan distempel oleh Kepala SKPD / KPA.</div>
              </div>
            </div>
            <div style="font-size:7.8pt;">
              <div><b>Potongan-potongan :</b></div>
              <table class="doc-table" style="font-size:7.4pt;margin-bottom:8px;">
                <thead><tr><th>No</th><th>Uraian</th><th>Jumlah</th><th>Keterangan</th></tr></thead>
                <tbody>
                  <tr><td class="center">1</td><td>PPN</td><td class="num">Rp ${fmtAcc(pjk.ppn)}</td><td>Belum disetor</td></tr>
                  <tr><td class="center">2</td><td>PPh 21</td><td class="num">Rp ${fmtAcc(pjk.pph21)}</td><td>Belum disetor</td></tr>
                  <tr><td class="center">3</td><td>PPh 22</td><td class="num">Rp ${fmtAcc(pjk.pph22)}</td><td>Belum disetor</td></tr>
                  <tr><td class="center">4</td><td>PPh Pasal 4 Ayat 2</td><td class="num">Rp ${fmtAcc(pjk.pph42)}</td><td>Belum disetor</td></tr>
                  <tr><td class="center">5</td><td>BPJS 1%</td><td class="num">Rp ${fmtAcc(pjk.bpjs1)}</td><td>Belum disetor</td></tr>
                  <tr class="row-subtotal"><td colspan="2" class="center"><b>Jumlah Potongan</b></td><td class="num"><b>Rp ${fmtAccZero(totPjk)}</b></td><td></td></tr>
                  <tr class="row-yellow"><td colspan="2" class="center"><b>Jumlah SPM</b></td><td class="num"><b>Rp ${fmtAccZero(netto)}</b></td><td></td></tr>
                </tbody>
              </table>
              <div style="font-size:7.6pt;margin-bottom:10px;">Uang Sejumlah : <b><i>${esc(terbilangRupiah(netto))}</i></b></div>
              ${renderTtdKpaCap(d, spp.tglSpp)}
            </div>
          </div>
        </div>
      `;
    }

    // 5. SURAT KUASA PEMINDAH BUKUAN / SKPB (F4 Portrait)
    if (type === 'SKPB') {
      return `
        <div class="box-frame">
          <div style="display:grid;grid-template-columns:1.2fr 1fr;border-bottom:1.5px solid #000;padding-bottom:6px;font-size:9pt;">
            <div style="text-align:center;font-weight:800;border-right:1.5px solid #000;padding-right:8px;">
              <div>${esc(m.pemda)}</div>
              <div style="margin-top:8px;">BLUD ${esc(m.puskesmas)}</div>
            </div>
            <div style="text-align:center;font-weight:800;padding-left:8px;">
              <div style="font-size:8.4pt;">Nomor : ${esc(spp.nomorSkpb || '-')}</div>
              <div style="margin-top:4px;">SURAT KUASA PEMINDAH BUKUAN<br>( SKPB )</div>
            </div>
          </div>
          <div style="display:grid;grid-template-columns:1.2fr 1fr;gap:8px;font-size:8pt;margin:6px 0;border-bottom:1px solid #000;padding-bottom:6px;">
            <div>
              <div>Nomor SPM : ${esc(nomorSpm)}</div>
              <div>Tanggal : ${esc(fmtTglIndo(spp.tglSpp))}</div>
              <div>UPTD : ${esc(m.puskesmas)}</div>
            </div>
            <div>
              <div>Dari : KUASA PEMEGANG KAS BLUD</div>
              <div>Tahun Anggaran : ${esc(m.tahun)}</div>
            </div>
          </div>
          <div style="font-size:8.2pt;margin-bottom:6px;">
            <div>Bank : <b>Bank KALBAR</b></div>
            <div style="margin-top:4px;">Uang sebesar : <b>Rp &nbsp; ${fmtAccZero(spp.totalBelanja)}</b> &nbsp; <span style="font-size:7.6pt;"><b>${esc(terbilangRupiah(spp.totalBelanja))}</b></span></div>
            <table class="reg-cash-table" style="font-size:8pt;margin-top:4px;">
              <tr><td style="width:140px;">Kepada</td><td>: BEND PUSK MENSIKU</td></tr>
              <tr><td>NPWP</td><td>: ${esc(npwp)}</td></tr>
              <tr><td>Bank / Pos</td><td>: Bank Kalbar Cabang Sintang</td></tr>
              <tr><td>Untuk keperluan</td><td>: ${esc(spp.deskripsi || spp.kategori)}</td></tr>
            </table>
          </div>
          <table class="doc-table" style="font-size:7.9pt;">
            <thead><tr><th style="width:30px;">No</th><th style="width:185px;">KODE REKENING</th><th>URAIAN</th><th style="width:120px;">JUMLAH (Rp.)</th></tr></thead>
            <tbody>
              <tr class="col-num-row"><td>1</td><td>2</td><td>3</td><td>4</td></tr>
              <tr><td class="center">1</td><td>${esc(spp.kodeRek)}</td><td>${esc(spp.kategori.toUpperCase())}</td><td class="num">Rp &nbsp; ${fmtAccZero(spp.totalBelanja)}</td></tr>
              <tr class="row-subtotal"><td colspan="3" class="center"><b>JUMLAH</b></td><td class="num"><b>Rp &nbsp; ${fmtAccZero(spp.totalBelanja)}</b></td></tr>
            </tbody>
          </table>
          <div style="font-size:7.9pt;font-weight:700;margin-top:6px;">Potongan-potongan :</div>
          <table class="doc-table" style="font-size:7.6pt;">
            <thead><tr><th style="width:30px;">No</th><th>Uraian</th><th style="width:110px;">Jumlah (Rp.)</th><th style="width:110px;">Keterangan</th></tr></thead>
            <tbody>
              <tr><td class="center">1</td><td>PPN</td><td class="num">${fmtAcc(pjk.ppn)}</td><td>Belum disetor</td></tr>
              <tr><td class="center">2</td><td>PPh 21</td><td class="num">${fmtAcc(pjk.pph21)}</td><td>Belum disetor</td></tr>
              <tr><td class="center">3</td><td>PPh 22</td><td class="num">${fmtAcc(pjk.pph22)}</td><td>Belum disetor</td></tr>
              <tr><td class="center">4</td><td>PPh Pasal 4 Ayat 2</td><td class="num">${fmtAcc(pjk.pph42)}</td><td>Belum disetor</td></tr>
              <tr><td class="center">5</td><td>BPJS 1%</td><td class="num">${fmtAcc(pjk.bpjs1)}</td><td>Belum disetor</td></tr>
              <tr class="row-subtotal"><td colspan="2" class="center"><b>JUMLAH</b></td><td class="num"><b>${fmtAcc(totPjk)}</b></td><td>Belum disetor</td></tr>
            </tbody>
          </table>
          <table class="doc-table" style="font-size:8pt;margin-top:6px;">
            <tr><td>Jumlah yang diminta</td><td class="num" style="width:130px;">Rp &nbsp; ${fmtAccZero(spp.totalBelanja)}</td></tr>
            <tr><td>Jumlah Potongan</td><td class="num">Rp &nbsp; ${fmtAcc(totPjk)}</td></tr>
            <tr class="row-subtotal"><td><b>Jumlah yang dibayarkan</b></td><td class="num"><b>Rp &nbsp; ${fmtAccZero(netto)}</b></td></tr>
          </table>
          <div style="font-size:8pt;margin:8px 0;">Uang sejumlah : <b>${esc(terbilangRupiah(netto))}</b></div>
          <div style="font-size:7.6pt;line-height:1.35;">
            Lembar 1 : Bank yang ditunjuk &nbsp;|&nbsp; Lembar 2 : Pengguna Anggaran/KPA &nbsp;|&nbsp; Lembar 3 : Arsip Kuasa BUD &nbsp;|&nbsp; Lembar 4 : Pihak Ketiga
          </div>
          <div class="ttd-grid" style="margin-top:14px;">
            <div class="ttd-col">
              <div>Bendahara Penerimaan</div>
              <div>${esc(m.puskesmas)}</div>
              <div class="ttd-sign-space"></div>
              <div><b><u>${esc(bendTerima.nama || '-')}</u></b></div>
              <div>${esc(bendTerima.pangkat || '')}</div>
              <div>NIP. ${esc(bendTerima.nip || '-')}</div>
            </div>
            <div class="ttd-col">
              <div>${esc(m.kotaTtd || 'Binjai Hulu')}, ${esc(fmtTglIndo(spp.tglSpp))}</div>
              <div>Kuasa Bendahara Kas BLUD</div>
              <div>${esc(m.puskesmas)}</div>
              <div class="ttd-sign-space"></div>
              <div><b><u>${esc(kasubag.nama || '-')}</u></b></div>
              <div>${esc(kasubag.pangkat || '')}</div>
              <div>NIP. ${esc(kasubag.nip || '-')}</div>
            </div>
          </div>
        </div>
      `;
    }

    // 6. SURAT PERNYATAAN PENGAJUAN SPP (F4 Portrait)
    return `
      ${renderKopHtml(m)}
      <div style="text-align:center;margin:10px 0 18px;">
        <div style="font-weight:800;font-size:10.5pt;">SURAT PERNYATAAN PENGAJUAN SPP-${esc(spp.jenisPengajuan)} ${esc(spp.kategori.toUpperCase())}</div>
        <div style="font-size:9pt;margin-top:2px;">Nomor: ${esc(spp.nomorSpd || spp.nomorSpp)}</div>
      </div>
      <p style="font-size:9.3pt;line-height:1.55;">
        Sehubungan dengan Surat Permintaan Pembayaran (${esc(spp.jenisPengajuan)}) yang Kami ajukan Sebesar:
      </p>
      <div style="font-size:10pt;font-weight:800;margin:8px 0 6px 14px;">Rp &nbsp;&nbsp; ${fmtAccZero(spp.totalBelanja)}</div>
      <div style="font-size:9pt;margin-bottom:14px;">Terbilang : &nbsp; <b>${esc(terbilangRupiah(spp.totalBelanja))}</b></div>
      <p style="font-size:9.3pt;line-height:1.55;">
        Untuk Keperluan ${esc(m.puskesmas)} Tahun Anggaran ${esc(m.tahun)}, dengan ini menyatakan dengan sebenarnya bahwa:
      </p>
      <ol style="font-size:9.3pt;line-height:1.6;">
        <li>Jumlah Uang Pembayaran (SPP-${esc(spp.jenisPengajuan)}) tersebut diatas akan dipergunakan untuk keperluan guna membiayai kegiatan yang akan kami laksanakan sesuai DPA-SKPD.</li>
        <li>Jumlah Uang Pembayaran (SPP-${esc(spp.jenisPengajuan)}) tersebut tidak akan digunakan untuk membiayai pengeluaran-pengeluaran yang menurut ketentuan yang berlaku harus dilakukan dengan Pembayaran Langsung (LS).</li>
      </ol>
      <p style="font-size:9.3pt;margin-top:14px;">Demikian Surat Pernyataan ini dibuat untuk melengkapi persyaratan pengajuan SPP-${esc(spp.jenisPengajuan)} SKPD Kami.</p>
      <div class="ttd-grid" style="justify-content:flex-end;margin-top:34px;">
        <div class="ttd-col" style="width:45%;">
          ${renderTtdKpaCap(d, spp.tglSpp)}
        </div>
      </div>
    `;
  }

  function renderUI(container) {
    const d = mState.data;
    if (!d) {
      container.innerHTML = `<div class="card"><p class="text-muted">Memuat data Modul D (SPP, SPM &amp; SKPB BLUD)...</p></div>`;
      return;
    }
    const isAdmin = mState.isAdmin;
    const paguOpts = d.paguList.map((p) => `<option value="${esc(p.kategori)}" data-rek="${esc(p.kodeRek)}">${esc(p.kategori)} (${esc(p.kodeRek)})</option>`).join('');
    const spdOpts = `<option value="">-- Pilih SPD (Opsional) --</option>` + d.spdList.map((s) => `<option value="${esc(s.nomorSpd)}" data-tgl="${esc(s.tglSpd)}">${esc(s.nomorSpd)} (Sisa: ${fmtRp(s.sisa)})</option>`).join('');

    const draftRows = mState.draftItems.map((it, i) => `
      <tr>
        <td><input data-spp-idx="${i}" data-spp-field="uraian" value="${esc(it.uraian)}" placeholder="Uraian belanja" style="width:100%;padding:6px;"></td>
        <td><input data-spp-idx="${i}" data-spp-field="nominal" type="number" value="${it.nominal}" style="width:110px;padding:6px;"></td>
        <td><input data-spp-idx="${i}" data-spp-field="ppn" type="number" value="${it.ppn}" style="width:82px;padding:6px;"></td>
        <td><input data-spp-idx="${i}" data-spp-field="pph21" type="number" value="${it.pph21}" style="width:82px;padding:6px;"></td>
        <td><input data-spp-idx="${i}" data-spp-field="pph22" type="number" value="${it.pph22}" style="width:82px;padding:6px;"></td>
        <td><button type="button" class="btn btn-danger btn-sm" data-spp-rm="${i}">×</button></td>
      </tr>`).join('');

    const sppRows = d.trxHeaders.map((h) => `
      <tr>
        <td><strong>${esc(h.nomorSpp)}</strong><br><span class="text-muted">${esc(h.tglSpp)}</span></td>
        <td><span class="pill pill-teal">${esc(h.jenisPengajuan)}</span> ${esc(h.kategori)}</td>
        <td>${esc(h.nomorSpd || '-')}</td>
        <td class="num">${fmtRp(h.totalBelanja)}</td>
        <td class="num">${fmtRp(h.totalPajak)}</td>
        <td>
          <div class="inline-actions">
            <button class="btn btn-outline btn-sm" data-spp-print="${esc(h.idSpp)}">Cetak</button>
            ${isAdmin ? `<button class="btn btn-danger btn-sm" data-spp-del="${esc(h.idSpp)}">Hapus</button>` : ''}
          </div>
        </td>
      </tr>`).join('');

    const spdRows = d.spdList.map((s) => `
      <tr>
        <td><strong>${esc(s.nomorSpd)}</strong></td><td>${esc(s.tglSpd)}</td>
        <td class="num">${fmtRp(s.danaMasuk)}</td><td class="num">${fmtRp(s.akumulasi)}</td>
        <td class="num">${fmtRp(s.realisasi)}</td><td class="num"><strong>${fmtRp(s.sisa)}</strong></td>
        <td><span class="pill ${s.status === 'Aktif' ? 'pill-green' : s.status === 'OVERBUDGET' ? 'pill-red' : 'pill-amber'}">${esc(s.status)}</span></td>
        ${isAdmin ? `<td><button class="btn btn-danger btn-sm" data-spd-del="${esc(s.id)}">Hapus</button></td>` : ''}
      </tr>`).join('');

    const paguRows = d.paguList.map((p) => `
      <tr><td><strong>${esc(p.id)}</strong></td><td>${esc(p.kategori)}</td><td>${esc(p.kodeRek)}</td><td>${esc(p.jenis)}</td><td class="num">${fmtRp(p.pagu)}</td><td class="num">${fmtRp(p.realisasi)}</td><td class="num">${fmtRp(p.sisa)}</td><td class="center">${p.persen}%</td></tr>`).join('');

    const pinjamRows = d.pinjamList.map((p) => `
      <tr>
        <td><strong>${esc(p.idPinjam)}</strong><br><span class="text-muted">${esc(p.tglPinjam)}</span></td>
        <td>${esc(p.keperluan)}</td><td class="num">${fmtRp(p.nominal)}</td>
        <td><span class="pill ${p.status === 'KEMBALI' ? 'pill-green' : 'pill-amber'}">${esc(p.status)}</span> ${esc(p.tglKembali || '')}</td>
        ${isAdmin ? `<td><div class="inline-actions">${p.status === 'PINJAM' ? `<button class="btn btn-primary btn-sm" data-pnj-kembali="${esc(p.idPinjam)}">Tandai Kembali</button>` : ''}<button class="btn btn-danger btn-sm" data-pnj-del="${esc(p.idPinjam)}">Hapus</button></div></td>` : ''}
      </tr>`).join('');

    const sppSelectOpts = d.trxHeaders.map((h) => `<option value="${esc(h.idSpp)}" ${mState.selectedSppId === h.idSpp ? 'selected' : ''}>${esc(h.nomorSpp)} — ${esc(h.kategori)}</option>`).join('');
    const isLandscape = mState.docType === 'SPM';

    container.innerHTML = `
      <div class="mod-layout">
        <aside class="mod-sidebar no-print">
          <div class="mod-sidebar-title">Menu SPP / SPM / SKPB</div>
          <button class="mod-side-btn ${mState.activeTab === 'spp' ? 'active' : ''}" data-d-tab="spp">📄 1. SPP / SPM / SKPB</button>
          <button class="mod-side-btn ${mState.activeTab === 'spd' ? 'active' : ''}" data-d-tab="spd">💳 2. Manajemen SPD</button>
          <button class="mod-side-btn ${mState.activeTab === 'pagu' ? 'active' : ''}" data-d-tab="pagu">📊 3. Pagu Menu BLUD</button>
          <button class="mod-side-btn ${mState.activeTab === 'pinjam' ? 'active' : ''}" data-d-tab="pinjam">🔄 4. Pinjam Kas UP</button>
          <button class="mod-side-btn ${mState.activeTab === 'print' ? 'active' : ''}" data-d-tab="print">🖨️ 5. Cetak Dokumen F4</button>
        </aside>

        <div class="mod-content">
          <div class="metrics-grid mt-18 no-print">
            <div class="metric-card"><span>Total Pagu BLUD</span><strong>${fmtRp(d.summary.totalPagu)}</strong></div>
            <div class="metric-card"><span>Total SPD Masuk</span><strong>${fmtRp(d.summary.totalSpd)}</strong></div>
            <div class="metric-card"><span>Total Belanja SPP/SPM</span><strong>${fmtRp(d.summary.totalBelanja)}</strong></div>
            <div class="metric-card"><span>Pinjaman Kas UP Aktif</span><strong>${fmtRp(d.summary.totalPinjamAktif)}</strong></div>
          </div>

      ${mState.activeTab === 'spp' ? `
        <div class="card no-print">
          <h3>Input Pengajuan SPP / SPM / SKPB</h3>
          ${!isAdmin ? `<div class="notice notice-warn">Mode Lihat Saja (VIEWER).</div>` : `
          <form id="spp-form">
            <div class="form-grid">
              <div class="field"><label>Nomor SPP</label><input name="nomorSpp" required placeholder="28 /SPP/BL-LS/PKM MENSIKU/XI/2026"></div>
              <div class="field"><label>Tanggal SPP</label><input type="date" name="tglSpp" value="${new Date().toISOString().slice(0, 10)}" required></div>
              <div class="field"><label>Jenis Pengajuan</label><select name="jenisPengajuan"><option value="LS">LS</option><option value="UP">UP</option><option value="GU">GU</option><option value="TU">TU</option></select></div>
              <div class="field"><label>Kategori</label><input name="kategori" list="spp-kat-list" required placeholder="Belanja Barang dan Jasa BLUD"><datalist id="spp-kat-list">${paguOpts}</datalist></div>
              <div class="field"><label>Kode Rekening</label><input name="kodeRek" required placeholder="1.02.0.00.0.00.01.0008.5.1.02.99.99.9999"></div>
              <div class="field"><label>Nomor SPD</label><select name="nomorSpd" id="spp-spd-sel">${spdOpts}</select></div>
              <div class="field"><label>Nomor SKPB</label><input name="nomorSkpb" placeholder="28 /SKPB-PKM MENSIKU/2026"></div>
              <div class="field"><label>Waktu Pelaksanaan</label><input name="waktuPelaksanaan" placeholder="Bulan November 2026"></div>
            </div>
            <div class="field"><label>Deskripsi / Keperluan</label><input name="deskripsi" placeholder="Pembayaran Belanja Operasional BLUD..."></div>
            <div class="field">
              <div class="inline-actions" style="justify-content:space-between;margin-bottom:6px;">
                <label style="margin:0;">Rincian Belanja &amp; Pajak</label>
                <button type="button" class="btn btn-outline btn-sm" id="spp-add-item">+ Tambah Rincian</button>
              </div>
              <div class="table-wrap"><table><thead><tr><th>Uraian</th><th>Nominal</th><th>PPN</th><th>PPh21</th><th>PPh22</th><th></th></tr></thead><tbody>${draftRows}</tbody></table></div>
            </div>
            <button type="submit" class="btn btn-primary">💾 Simpan SPP ke D1</button>
          </form>`}
        </div>
        <div class="card no-print">
          <h3>Daftar SPP / SPM / SKPB (${d.trxHeaders.length})</h3>
          <div class="table-wrap"><table><thead><tr><th>No SPP / Tgl</th><th>Jenis / Kategori</th><th>No SPD</th><th class="num">Total Belanja</th><th class="num">Pajak</th><th>Aksi</th></tr></thead><tbody>${sppRows || '<tr><td colspan="6" class="center text-muted">Belum ada SPP.</td></tr>'}</tbody></table></div>
        </div>
      ` : ''}

      ${mState.activeTab === 'spd' ? `
        <div class="card no-print">
          <h3>Input / Kelola SPD</h3>
          ${!isAdmin ? '' : `
          <form id="spd-form">
            <div class="form-grid">
              <div class="field"><label>Nomor SPD</label><input name="nomorSpd" required></div>
              <div class="field"><label>Tanggal SPD</label><input type="date" name="tglSpd" value="${new Date().toISOString().slice(0, 10)}" required></div>
              <div class="field"><label>Dana Masuk (Rp)</label><input type="number" name="danaMasuk" min="0" required></div>
            </div>
            <button type="submit" class="btn btn-primary">💾 Simpan SPD</button>
          </form>`}
          <div class="table-wrap mt-12"><table><thead><tr><th>Nomor SPD</th><th>Tanggal</th><th class="num">Dana Masuk</th><th class="num">Akumulasi</th><th class="num">Realisasi</th><th class="num">Sisa</th><th>Status</th>${isAdmin ? '<th>Aksi</th>' : ''}</tr></thead><tbody>${spdRows || '<tr><td colspan="8" class="center text-muted">Belum ada data SPD.</td></tr>'}</tbody></table></div>
        </div>
      ` : ''}

      ${mState.activeTab === 'pagu' ? `
        <div class="card no-print">
          <h3>Pagu Menu BLUD</h3>
          ${!isAdmin ? '' : `
          <form id="pagu-form">
            <div class="form-grid">
              <div class="field"><label>ID Menu</label><input name="id" placeholder="PAGU-01"></div>
              <div class="field"><label>Kategori</label><input name="kategori" required></div>
              <div class="field"><label>Kode Rekening</label><input name="kodeRek" required></div>
              <div class="field"><label>Jenis</label><select name="jenis"><option value="LS">LS</option><option value="UP">UP</option></select></div>
              <div class="field"><label>Pagu (Rp)</label><input type="number" name="pagu" min="0" required></div>
            </div>
            <button type="submit" class="btn btn-primary">💾 Simpan Pagu</button>
          </form>`}
          <div class="table-wrap mt-12"><table><thead><tr><th>ID</th><th>Kategori</th><th>Kode Rek</th><th>Jenis</th><th class="num">Pagu</th><th class="num">Realisasi</th><th class="num">Sisa</th><th class="center">%</th></tr></thead><tbody>${paguRows || '<tr><td colspan="8" class="center text-muted">Belum ada menu pagu.</td></tr>'}</tbody></table></div>
        </div>
      ` : ''}

      ${mState.activeTab === 'pinjam' ? `
        <div class="card no-print">
          <h3>Pencatatan Pinjam Kas UP</h3>
          ${!isAdmin ? '' : `
          <form id="pnj-form">
            <div class="form-grid">
              <div class="field"><label>Tanggal Pinjam</label><input type="date" name="tglPinjam" value="${new Date().toISOString().slice(0, 10)}" required></div>
              <div class="field"><label>Peminjam / Keperluan</label><input name="keperluan" required></div>
              <div class="field"><label>Nominal (Rp)</label><input type="number" name="nominal" min="1" required></div>
              <div class="field"><label>Keterangan</label><input name="keterangan"></div>
            </div>
            <button type="submit" class="btn btn-primary">💾 Catat Pinjaman Kas UP</button>
          </form>`}
          <div class="table-wrap mt-12"><table><thead><tr><th>ID / Tgl</th><th>Keperluan</th><th class="num">Nominal</th><th>Status</th>${isAdmin ? '<th>Aksi</th>' : ''}</tr></thead><tbody>${pinjamRows || '<tr><td colspan="5" class="center text-muted">Belum ada pinjaman kas UP.</td></tr>'}</tbody></table></div>
        </div>
      ` : ''}

      ${mState.activeTab === 'print' ? `
        <div class="card">
          <div class="inline-actions no-print" style="justify-content:space-between;margin-bottom:12px;">
            <h3 style="margin:0;">Pratinjau &amp; Cetak Resmi F4 (6 Format PDF SPP / SPM / SKPB)</h3>
            <span class="orient-pill">Orientasi: F4 ${isLandscape ? 'Landscape' : 'Portrait'}</span>
          </div>
          <div class="print-toolbar no-print">
            <div class="field" style="margin:0"><label>Jenis Dokumen</label>
              <select id="spp-print-type">
                <option value="PENGANTAR" ${mState.docType === 'PENGANTAR' ? 'selected' : ''}>1. Surat Pengantar SPP (Portrait)</option>
                <option value="RINGKASAN" ${mState.docType === 'RINGKASAN' ? 'selected' : ''}>2. Ringkasan SPP (Portrait)</option>
                <option value="RINCIAN" ${mState.docType === 'RINCIAN' ? 'selected' : ''}>3. Rincian Rencana Penggunaan (Portrait)</option>
                <option value="SPM" ${mState.docType === 'SPM' ? 'selected' : ''}>4. Surat Perintah Membayar / SPM (Landscape)</option>
                <option value="SKPB" ${mState.docType === 'SKPB' ? 'selected' : ''}>5. Surat Kuasa Pemindah Bukuan / SKPB (Portrait)</option>
                <option value="PERNYATAAN" ${mState.docType === 'PERNYATAAN' ? 'selected' : ''}>6. Surat Pernyataan Pengajuan SPP (Portrait)</option>
              </select>
            </div>
            <div class="field" style="margin:0;grid-column:span 2"><label>Pilih Nomor SPP</label><select id="spp-print-sel">${sppSelectOpts}</select></div>
            <button class="btn btn-primary" id="spp-btn-print">🖨️ Cetak / PDF</button>
          </div>
          <div class="preview-stage">
            <div id="spp-f4-paper" class="f4-paper ${isLandscape ? 'landscape' : 'portrait'}">${buildDocHtml(mState.docType)}</div>
          </div>
        </div>
      ` : ''}
        </div>
      </div>
    `;

    bindEvents(container);
  }

  function bindEvents(container) {
    container.querySelectorAll('[data-d-tab]').forEach((b) => {
      b.addEventListener('click', () => { mState.activeTab = b.dataset.dTab; renderUI(container); });
    });

    container.querySelector('#spp-add-item')?.addEventListener('click', () => {
      mState.draftItems.push({ uraian: '', nominal: 0, ppn: 0, pph21: 0, pph22: 0, pph42: 0, bpjs1: 0 });
      renderUI(container);
    });

    container.querySelectorAll('[data-spp-rm]').forEach((b) => {
      b.addEventListener('click', () => {
        if (mState.draftItems.length > 1) mState.draftItems.splice(Number(b.dataset.sppRm), 1);
        renderUI(container);
      });
    });

    container.querySelectorAll('[data-spp-idx]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const i = Number(inp.dataset.sppIdx);
        const f = inp.dataset.sppField;
        mState.draftItems[i][f] = f === 'uraian' ? inp.value : Number(inp.value) || 0;
      });
    });

    container.querySelector('#spp-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = Object.fromEntries(new FormData(e.target).entries());
      const spdOpt = container.querySelector('#spp-spd-sel')?.selectedOptions[0];
      payload.tglSpd = spdOpt?.dataset?.tgl || '';
      payload.items = mState.draftItems.filter((it) => it.uraian.trim() && it.nominal > 0);
      try {
        const res = await window.SPJ_API.post('/api/apps/SPP/spp', payload);
        mState.data = { ...mState.data, ...res.dashboard };
        mState.selectedSppId = res.idSpp;
        mState.draftItems = [{ uraian: '', nominal: 0, ppn: 0, pph21: 0, pph22: 0, pph42: 0, bpjs1: 0 }];
        mState.toast(res.message, 'success');
        renderUI(container);
      } catch (err) { mState.toast(err.message, 'error'); }
    });

    container.querySelectorAll('[data-spp-print]').forEach((b) => {
      b.addEventListener('click', () => { mState.selectedSppId = b.dataset.sppPrint; mState.activeTab = 'print'; renderUI(container); });
    });

    container.querySelectorAll('[data-spp-del]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (!confirm('Hapus SPP ini?')) return;
        const res = await window.SPJ_API.del(`/api/apps/SPP/spp/${encodeURIComponent(b.dataset.sppDel)}`);
        mState.data = { ...mState.data, ...res.dashboard };
        mState.toast(res.message, 'success');
        renderUI(container);
      });
    });

    container.querySelector('#spd-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await window.SPJ_API.post('/api/apps/SPP/spd', Object.fromEntries(new FormData(e.target).entries()));
        mState.data = { ...mState.data, ...res.dashboard };
        mState.toast(res.message, 'success');
        renderUI(container);
      } catch (err) { mState.toast(err.message, 'error'); }
    });

    container.querySelectorAll('[data-spd-del]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (!confirm('Hapus SPD?')) return;
        const res = await window.SPJ_API.del(`/api/apps/SPP/spd/${encodeURIComponent(b.dataset.spdDel)}`);
        mState.data = { ...mState.data, ...res.dashboard };
        renderUI(container);
      });
    });

    container.querySelector('#pagu-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await window.SPJ_API.post('/api/apps/SPP/pagu', Object.fromEntries(new FormData(e.target).entries()));
        mState.data = { ...mState.data, ...res.dashboard };
        mState.toast(res.message, 'success');
        renderUI(container);
      } catch (err) { mState.toast(err.message, 'error'); }
    });

    container.querySelector('#pnj-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await window.SPJ_API.post('/api/apps/SPP/pinjam', Object.fromEntries(new FormData(e.target).entries()));
        mState.data = { ...mState.data, ...res.dashboard };
        mState.toast(res.message, 'success');
        renderUI(container);
      } catch (err) { mState.toast(err.message, 'error'); }
    });

    container.querySelectorAll('[data-pnj-kembali]').forEach((b) => {
      b.addEventListener('click', async () => {
        const res = await window.SPJ_API.post(`/api/apps/SPP/pinjam/${encodeURIComponent(b.dataset.pnjKembali)}/kembali`, {});
        mState.data = { ...mState.data, ...res.dashboard };
        mState.toast(res.message, 'success');
        renderUI(container);
      });
    });

    container.querySelectorAll('[data-pnj-del]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (!confirm('Hapus data pinjaman?')) return;
        const res = await window.SPJ_API.del(`/api/apps/SPP/pinjam/${encodeURIComponent(b.dataset.pnjDel)}`);
        mState.data = { ...mState.data, ...res.dashboard };
        renderUI(container);
      });
    });

    const updatePrint = () => {
      mState.docType = container.querySelector('#spp-print-type').value;
      mState.selectedSppId = container.querySelector('#spp-print-sel').value;
      const isLandscape = mState.docType === 'SPM';
      const paper = container.querySelector('#spp-f4-paper');
      paper.className = `f4-paper ${isLandscape ? 'landscape' : 'portrait'}`;
      paper.innerHTML = buildDocHtml(mState.docType);
      const pill = container.querySelector('.orient-pill');
      if (pill) pill.textContent = `Orientasi: F4 ${isLandscape ? 'Landscape' : 'Portrait'}`;
    };
    container.querySelector('#spp-print-type')?.addEventListener('change', updatePrint);
    container.querySelector('#spp-print-sel')?.addEventListener('change', updatePrint);
    container.querySelector('#spp-btn-print')?.addEventListener('click', () => {
      const isLandscape = mState.docType === 'SPM';
      let s = document.getElementById('spj-dynamic-page-style');
      if (!s) { s = document.createElement('style'); s.id = 'spj-dynamic-page-style'; document.head.appendChild(s); }
      s.textContent = `@media print { @page { size: F4 ${isLandscape ? 'landscape' : 'portrait'}; margin: 10mm; } }`;
      window.print();
    });
  }

  window.SPJ_MODUL_D = {
    async mount(container, { toast }) {
      mState.toast = toast || (() => {});
      mState.data = null;
      mState.activeTab = 'print';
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
