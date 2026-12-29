/**
 * Modul C: SPJ Belanja Barang & Jasa (Penyedia, Swakelola, Kwitansi Saja)
 */
(function () {
  let mState = {
    data: null,
    activeTab: 'spj', // spj | master | print
    isAdmin: false,
    selectedSpjId: null,
    docType: 'KWITANSI', // KWITANSI | BAST | REKAP
    draftItems: [{ namaBarang: '', merk: '-', volume: 1, satuan: 'Paket', hargaSatuan: 0 }],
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

  async function fetchData() {
    const res = await window.SPJ_API.get('/api/apps/BARJAS/data');
    mState.data = res;
    mState.isAdmin = res.role === 'ADMIN';
    if (!mState.selectedSpjId && res.transaksiList?.length) {
      mState.selectedSpjId = res.transaksiList[0].idSpj;
    }
    return res;
  }

  function renderKopHtml(m) {
    const a = m.assets || {};
    const left = a.logoPemkab ? `<img src="${esc(a.logoPemkab)}" alt="Logo Pemkab">` : `<div class="logo-fallback">LOGO<br>PEMKAB</div>`;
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

  function renderTtd(m, tgl) {
    const a = m.assets || {};
    const cap = a.capKapus ? `<img src="${esc(a.capKapus)}" class="ttd-cap-img" alt="Cap">` : '';
    const ttdKpa = a.ttdKapus ? `<img src="${esc(a.ttdKapus)}" class="ttd-overlay-img" alt="TTD KPA">` : '';
    const ttdBend = a.ttdBendahara ? `<img src="${esc(a.ttdBendahara)}" class="ttd-overlay-img" alt="TTD Bendahara">` : '';
    return `
      <div class="ttd-grid">
        <div class="ttd-col">
          <div>Mengetahui / Menyetujui,</div>
          <div><b>Kuasa Pengguna Anggaran</b></div>
          <div class="ttd-sign-space">${cap}${ttdKpa}</div>
          <div><b><u>${esc(m.kpa?.nama || '-')}</u></b></div>
          <div>NIP. ${esc(m.kpa?.nip || '-')}</div>
        </div>
        <div class="ttd-col">
          <div>${esc(m.kotaTtd)}, ${esc(tgl || '')}</div>
          <div><b>Bendahara Pengeluaran Pembantu</b></div>
          <div class="ttd-sign-space">${ttdBend}</div>
          <div><b><u>${esc(m.bendahara?.nama || '-')}</u></b></div>
          <div>NIP. ${esc(m.bendahara?.nip || '-')}</div>
        </div>
      </div>
    `;
  }

  function buildPrintHtml() {
    const d = mState.data;
    const m = d.meta;

    if (mState.docType === 'REKAP') {
      const rows = d.transaksiList.map((t, i) => `
        <tr>
          <td class="center">${i + 1}</td>
          <td>${esc(t.tglKwitansi)}</td>
          <td>${esc(t.sumberDana)}</td>
          <td>${esc(t.uraianPekerjaan)}</td>
          <td>${esc(t.penyediaToko)}</td>
          <td class="num">${fmtNum(t.totalBruto)}</td>
          <td class="num">${fmtNum(t.ppn + t.phr + t.pph22)}</td>
          <td class="num">${fmtNum(t.netto)}</td>
        </tr>`).join('');
      return `
        ${renderKopHtml(m)}
        <div style="text-align:center;font-weight:800;font-size:10.5pt;margin-bottom:8px;">REKAPITULASI SPJ BELANJA BARANG &amp; JASA — TA ${esc(m.tahun)}</div>
        <table class="doc-table">
          <thead><tr><th>No</th><th>Tanggal</th><th>Dana</th><th>Uraian</th><th>Penyedia</th><th>Bruto</th><th>Pajak</th><th>Netto</th></tr></thead>
          <tbody>
            ${rows || '<tr><td colspan="8" class="center">Belum ada transaksi SPJ.</td></tr>'}
            <tr><td colspan="5" class="center"><b>TOTAL</b></td><td class="num"><b>${fmtNum(d.summary.totalBruto)}</b></td><td class="num"><b>${fmtNum(d.summary.totalPajak)}</b></td><td class="num"><b>${fmtNum(d.summary.totalNetto)}</b></td></tr>
          </tbody>
        </table>
        ${renderTtd(m, '')}
      `;
    }

    const spj = d.transaksiList.find((t) => t.idSpj === Number(mState.selectedSpjId)) || d.transaksiList[0];
    if (!spj) {
      return `${renderKopHtml(m)}<p class="center" style="margin-top:30px;">Belum ada SPJ untuk dicetak.</p>`;
    }

    const itemRows = (spj.items || []).length
      ? spj.items.map((it, i) => `
          <tr><td class="center">${i + 1}</td><td>${esc(it.namaBarang)} (${esc(it.merk)})</td><td class="center">${it.volume} ${esc(it.satuan)}</td><td class="num">${fmtNum(it.hargaSatuan)}</td><td class="num">${fmtNum(it.jumlahHarga)}</td></tr>`).join('')
      : `<tr><td colspan="4">${esc(spj.uraianPekerjaan)}</td><td class="num">${fmtNum(spj.totalBruto)}</td></tr>`;

    if (mState.docType === 'BAST') {
      return `
        ${renderKopHtml(m)}
        <div style="text-align:center;font-weight:800;font-size:11pt;text-decoration:underline;">BERITA ACARA SERAH TERIMA BARANG / PEKERJAAN</div>
        <div style="text-align:center;margin-bottom:12px;">Nomor: ${esc(spj.noBaSerahTerima)}</div>
        <p style="font-size:9pt;">Pada tanggal <b>${esc(spj.tglSelesaiBa || spj.tglKwitansi)}</b> telah dilakukan serah terima pekerjaan <b>${esc(spj.uraianPekerjaan)}</b> dari penyedia <b>${esc(spj.penyediaToko)}</b> kepada Pengurus Barang / PPTK ${esc(m.puskesmas)} dengan rincian:</p>
        <table class="doc-table">
          <thead><tr><th>No</th><th>Nama Barang / Pekerjaan</th><th>Vol</th><th>Harga Satuan</th><th>Jumlah</th></tr></thead>
          <tbody>${itemRows}<tr><td colspan="4" class="center"><b>TOTAL BRUTO</b></td><td class="num"><b>${fmtNum(spj.totalBruto)}</b></td></tr></tbody>
        </table>
        ${renderTtd(m, spj.tglSelesaiBa || spj.tglKwitansi)}
      `;
    }

    return `
      ${renderKopHtml(m)}
      <div style="text-align:center;font-weight:800;font-size:11pt;text-decoration:underline;margin-bottom:10px;">KWITANSI PEMBAYARAN</div>
      <table class="reg-cash-table">
        <tr><td style="width:170px;">Nomor Bukti</td><td>: ${esc(spj.noBaPembayaran)}</td></tr>
        <tr><td>Sumber Dana</td><td>: ${esc(spj.sumberDana)} — ${esc(spj.kodeRekAuto || '-')}</td></tr>
        <tr><td>Sudah terima dari</td><td>: Bendahara Pengeluaran Pembantu ${esc(m.puskesmas)}</td></tr>
        <tr><td>Uang sejumlah</td><td>: <b>${fmtRp(spj.totalBruto)}</b></td></tr>
        <tr><td>Untuk pembayaran</td><td>: ${esc(spj.uraianPekerjaan)}</td></tr>
        <tr><td>Penyedia / Penerima</td><td>: ${esc(spj.penyediaToko)}</td></tr>
      </table>
      <table class="doc-table" style="margin-top:10px;">
        <thead><tr><th>No</th><th>Uraian Item</th><th>Volume</th><th>Harga Satuan</th><th>Jumlah (Rp)</th></tr></thead>
        <tbody>
          ${itemRows}
          <tr><td colspan="4" class="num"><b>Total Bruto</b></td><td class="num"><b>${fmtNum(spj.totalBruto)}</b></td></tr>
          <tr><td colspan="4" class="num">PPN / PHR / PPh 22 (${esc(spj.skemaPajak)})</td><td class="num">${fmtNum(spj.ppn + spj.phr + spj.pph22)}</td></tr>
          <tr><td colspan="4" class="num"><b>Jumlah Netto Dibayarkan</b></td><td class="num"><b>${fmtNum(spj.netto)}</b></td></tr>
        </tbody>
      </table>
      ${renderTtd(m, spj.tglKwitansi)}
    `;
  }

  function renderUI(container) {
    const d = mState.data;
    if (!d) {
      container.innerHTML = `<div class="card"><p class="text-muted">Memuat data Modul C (SPJ Belanja Barang &amp; Jasa)...</p></div>`;
      return;
    }
    const isAdmin = mState.isAdmin;
    const venOpts = `<option value="-">- (Swakelola / Non-Penyedia)</option>` + d.penyediaList.map((v) => `<option value="${esc(v.namaToko)}">${esc(v.namaToko)}</option>`).join('');
    const rekOpts = `<option value="">-- Pilih Rekening (Opsional) --</option>` + d.rekeningList.map((r) => `<option value="${esc(r.kodeRek)}" data-label="${esc(r.kodePilihan)}">[${esc(r.sumberDana)}] ${esc(r.kodeRek)} — ${esc(r.uraianRek)}</option>`).join('');

    const draftRows = mState.draftItems.map((it, idx) => `
      <tr>
        <td><input data-item-idx="${idx}" data-item-field="namaBarang" value="${esc(it.namaBarang)}" placeholder="Nama barang/jasa" style="width:100%;padding:6px;"></td>
        <td><input data-item-idx="${idx}" data-item-field="volume" type="number" step="0.01" value="${it.volume}" style="width:76px;padding:6px;"></td>
        <td><input data-item-idx="${idx}" data-item-field="satuan" value="${esc(it.satuan)}" style="width:84px;padding:6px;"></td>
        <td><input data-item-idx="${idx}" data-item-field="hargaSatuan" type="number" step="1" value="${it.hargaSatuan}" style="width:120px;padding:6px;"></td>
        <td class="num">${fmtRp((Number(it.volume) || 0) * (Number(it.hargaSatuan) || 0))}</td>
        <td><button type="button" class="btn btn-danger btn-sm" data-remove-item="${idx}">×</button></td>
      </tr>`).join('');

    const spjRows = d.transaksiList.map((t) => `
      <tr>
        <td><strong>#${t.idSpj}</strong><br><span class="text-muted">${esc(t.tglKwitansi)}</span></td>
        <td><span class="pill pill-teal">${esc(t.sumberDana)}</span> <span class="pill pill-amber">${esc(t.tipeBelanja)}</span></td>
        <td>${esc(t.uraianPekerjaan)}<br><span class="text-muted">${esc(t.penyediaToko)}</span></td>
        <td class="num">${fmtRp(t.totalBruto)}</td>
        <td class="num">${fmtRp(t.ppn + t.phr + t.pph22)}</td>
        <td class="num"><strong>${fmtRp(t.netto)}</strong></td>
        <td>
          <div class="inline-actions">
            <button class="btn btn-outline btn-sm" data-bj-print-spj="${t.idSpj}">Cetak</button>
            ${isAdmin ? `<button class="btn btn-danger btn-sm" data-bj-del-spj="${t.idSpj}">Hapus</button>` : ''}
          </div>
        </td>
      </tr>`).join('');

    const venRows = d.penyediaList.map((v) => `
      <tr><td><strong>${esc(v.namaToko)}</strong></td><td>${esc(v.pimpinan)}</td><td>${esc(v.npwp)}</td><td>${esc(v.noRek)}</td>${isAdmin ? `<td><button class="btn btn-danger btn-sm" data-bj-del-ven="${v.id}">Hapus</button></td>` : ''}</tr>`).join('');
    const rekRows = d.rekeningList.map((r) => `
      <tr><td><span class="pill pill-teal">${esc(r.sumberDana)}</span></td><td>${esc(r.kodeRek)}</td><td>${esc(r.uraianRek)}</td>${isAdmin ? `<td><button class="btn btn-danger btn-sm" data-bj-del-rek="${r.id}">Hapus</button></td>` : ''}</tr>`).join('');

    const spjSelectOpts = d.transaksiList.map((t) => `<option value="${t.idSpj}" ${Number(mState.selectedSpjId) === t.idSpj ? 'selected' : ''}>#${t.idSpj} — ${esc(t.uraianPekerjaan.slice(0, 48))}</option>`).join('');

    container.innerHTML = `
      <div class="mod-layout">
        <aside class="mod-sidebar no-print">
          <div class="mod-sidebar-title">Menu Barang &amp; Jasa</div>
          <button class="mod-side-btn ${mState.activeTab === 'spj' ? 'active' : ''}" data-bj-tab="spj">📦 1. Transaksi SPJ</button>
          <button class="mod-side-btn ${mState.activeTab === 'master' ? 'active' : ''}" data-bj-tab="master">🏪 2. Penyedia &amp; Rekening</button>
          <button class="mod-side-btn ${mState.activeTab === 'print' ? 'active' : ''}" data-bj-tab="print">🖨️ 3. Cetak Kwitansi / BAST</button>
        </aside>

        <div class="mod-content">
          <div class="metrics-grid mt-18 no-print">
            <div class="metric-card"><span>Total Transaksi SPJ</span><strong>${d.summary.jumlahSpj}</strong></div>
            <div class="metric-card"><span>Total Bruto</span><strong>${fmtRp(d.summary.totalBruto)}</strong></div>
            <div class="metric-card"><span>Total Pajak (PPN/PHR/PPh22)</span><strong>${fmtRp(d.summary.totalPajak)}</strong></div>
            <div class="metric-card"><span>Total Netto Dibayar</span><strong>${fmtRp(d.summary.totalNetto)}</strong></div>
          </div>

      ${mState.activeTab === 'spj' ? `
        <div class="card no-print">
          <h3>Input Transaksi SPJ Baru</h3>
          ${!isAdmin ? `<div class="notice notice-warn">Mode Lihat Saja (VIEWER).</div>` : `
          <form id="bj-form-spj">
            <div class="form-grid">
              <div class="field"><label>Sumber Dana</label><select name="sumberDana"><option value="BLUD">BLUD</option><option value="BOK">BOK</option></select></div>
              <div class="field"><label>Tipe Belanja</label><select name="tipeBelanja"><option value="PENYEDIA">PENYEDIA</option><option value="SWAKELOLA">SWAKELOLA</option><option value="KWITANSI_SAJA">KWITANSI SAJA</option></select></div>
              <div class="field"><label>Tanggal Kwitansi</label><input type="date" name="tglKwitansi" value="${new Date().toISOString().slice(0, 10)}" required></div>
              <div class="field"><label>Skema Pajak</label><select name="skemaPajak"><option value="Non-Pajak / Swakelola">Non-Pajak / Swakelola</option><option value="Barang (PPN + PPh 22)">Barang (PPN 11% + PPh 22)</option><option value="Mamin (PHR + PPh 22)">Mamin (PHR 10% + PPh 22)</option><option value="Non-PKP (PPh 22 saja)">Non-PKP (PPh 22 1,5%)</option></select></div>
              <div class="field"><label>Penyedia / Toko</label><select name="penyediaToko">${venOpts}</select></div>
              <div class="field"><label>Kode Rekening</label><select name="kodeRekAuto">${rekOpts}</select></div>
            </div>
            <div class="field"><label>Uraian Pekerjaan / Belanja</label><input name="uraianPekerjaan" required placeholder="Contoh: Belanja ATK & Bahan Habis Pakai Kantor..."></div>
            <div class="field">
              <div class="inline-actions" style="justify-content:space-between;margin-bottom:6px;">
                <label style="margin:0;">Rincian Barang / Jasa</label>
                <button type="button" class="btn btn-outline btn-sm" id="bj-add-item">+ Tambah Baris Item</button>
              </div>
              <div class="table-wrap">
                <table>
                  <thead><tr><th>Nama Barang / Jasa</th><th>Vol</th><th>Satuan</th><th>Harga Satuan</th><th class="num">Jumlah</th><th></th></tr></thead>
                  <tbody>${draftRows}</tbody>
                </table>
              </div>
            </div>
            <div class="field"><label>Total Bruto Manual (opsional jika tanpa rincian item)</label><input type="number" name="totalBruto" value="0"></div>
            <button type="submit" class="btn btn-primary">💾 Simpan SPJ ke Cloudflare D1</button>
          </form>`}
        </div>
        <div class="card no-print">
          <h3>Daftar Transaksi SPJ (${d.transaksiList.length})</h3>
          <div class="table-wrap"><table><thead><tr><th>ID / Tgl</th><th>Dana / Tipe</th><th>Uraian &amp; Penyedia</th><th class="num">Bruto</th><th class="num">Pajak</th><th class="num">Netto</th><th>Aksi</th></tr></thead><tbody>${spjRows || '<tr><td colspan="7" class="center text-muted">Belum ada transaksi SPJ.</td></tr>'}</tbody></table></div>
        </div>
      ` : ''}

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
          <div class="print-toolbar no-print">
            <div class="field" style="margin:0"><label>Dokumen Cetak</label>
              <select id="bj-print-type">
                <option value="KWITANSI" ${mState.docType === 'KWITANSI' ? 'selected' : ''}>1. Kwitansi Pembayaran (Portrait)</option>
                <option value="BAST" ${mState.docType === 'BAST' ? 'selected' : ''}>2. Berita Acara Serah Terima / BAST (Portrait)</option>
                <option value="REKAP" ${mState.docType === 'REKAP' ? 'selected' : ''}>3. Rekapitulasi SPJ Barang &amp; Jasa (Landscape)</option>
              </select>
            </div>
            <div class="field" style="margin:0;grid-column:span 2"><label>Pilih SPJ</label><select id="bj-print-spj">${spjSelectOpts}</select></div>
            <button class="btn btn-primary" id="bj-btn-print">🖨️ Cetak / PDF</button>
          </div>
          <div class="preview-stage">
            <div id="bj-f4-paper" class="f4-paper ${mState.docType === 'REKAP' ? 'landscape' : 'portrait'}">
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
        mState.draftItems = [{ namaBarang: '', merk: '-', volume: 1, satuan: 'Paket', hargaSatuan: 0 }];
        mState.toast(res.message, 'success');
        renderUI(container);
      } catch (err) { mState.toast(err.message, 'error'); }
    });

    container.querySelectorAll('[data-bj-print-spj]').forEach((b) => {
      b.addEventListener('click', () => {
        mState.selectedSpjId = Number(b.dataset.bjPrintSpj);
        mState.docType = 'KWITANSI';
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
      const paper = container.querySelector('#bj-f4-paper');
      paper.className = `f4-paper ${mState.docType === 'REKAP' ? 'landscape' : 'portrait'}`;
      paper.innerHTML = buildPrintHtml();
    };
    container.querySelector('#bj-print-type')?.addEventListener('change', updatePrint);
    container.querySelector('#bj-print-spj')?.addEventListener('change', updatePrint);
    container.querySelector('#bj-btn-print')?.addEventListener('click', () => {
      const isLandscape = mState.docType === 'REKAP';
      let s = document.getElementById('spj-dynamic-page-style');
      if (!s) { s = document.createElement('style'); s.id = 'spj-dynamic-page-style'; document.head.appendChild(s); }
      s.textContent = `@media print { @page { size: F4 ${isLandscape ? 'landscape' : 'portrait'}; margin: 16mm; } }`;
      window.print();
    });
  }

  window.SPJ_MODUL_C = {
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
