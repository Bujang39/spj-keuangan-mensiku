/**
 * Modul D: SPP, SPM & SKPB BLUD
 * Manajemen Pagu, SPD, Pengajuan SPP/SPM/SKPB, Pinjam Kas UP, dan Cetak F4.
 */
(function () {
  let mState = {
    data: null,
    activeTab: 'spp', // spp | spd | pagu | pinjam | print
    isAdmin: false,
    selectedSppId: null,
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
  const fmtNum = (n) => Number(n || 0).toLocaleString('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

  async function fetchData() {
    const res = await window.SPJ_API.get('/api/apps/SPP/data');
    mState.data = res;
    mState.isAdmin = res.role === 'ADMIN';
    if (!mState.selectedSppId && res.trxHeaders?.length) {
      mState.selectedSppId = res.trxHeaders[0].idSpp;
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
    const spp = d.trxHeaders.find((h) => h.idSpp === mState.selectedSppId) || d.trxHeaders[0];
    if (!spp) return `${renderKopHtml(m)}<p class="center" style="margin-top:30px;">Belum ada dokumen SPP/SPM untuk dicetak.</p>`;

    const rows = (spp.items || []).map((it, i) => {
      const pjk = it.ppn + it.pph21 + it.pph22 + it.pph42 + it.bpjs1;
      return `<tr><td class="center">${i + 1}</td><td>${esc(it.uraian)}</td><td class="num">${fmtNum(it.nominal)}</td><td class="num">${fmtNum(pjk)}</td><td class="num">${fmtNum(it.nominal - pjk)}</td></tr>`;
    }).join('');

    return `
      ${renderKopHtml(m)}
      <div style="text-align:center;font-weight:800;font-size:11pt;text-decoration:underline;">SURAT PERMINTAAN PEMBAYARAN (SPP) / SPM / SKPB</div>
      <div style="text-align:center;margin-bottom:12px;">Nomor: ${esc(spp.nomorSpp)} (${esc(spp.jenisPengajuan)})</div>
      <table class="reg-cash-table">
        <tr><td style="width:180px;">Tanggal SPP</td><td>: ${esc(spp.tglSpp)} (${esc(spp.bulan)})</td></tr>
        <tr><td>Kategori / Kode Rekening</td><td>: ${esc(spp.kategori)} — ${esc(spp.kodeRek)}</td></tr>
        <tr><td>Nomor / Tanggal SPD</td><td>: ${esc(spp.nomorSpd || '-')} / ${esc(spp.tglSpd || '-')}</td></tr>
        <tr><td>Nomor SKPB</td><td>: ${esc(spp.nomorSkpb || '-')}</td></tr>
        <tr><td>Waktu Pelaksanaan</td><td>: ${esc(spp.waktuPelaksanaan || '-')}</td></tr>
        <tr><td>Keperluan</td><td>: ${esc(spp.deskripsi || '-')}</td></tr>
      </table>
      <table class="doc-table" style="margin-top:10px;">
        <thead><tr><th>No</th><th>Uraian Belanja</th><th>Nominal Bruto</th><th>Potongan Pajak</th><th>Netto</th></tr></thead>
        <tbody>
          ${rows}
          <tr><td colspan="2" class="center"><b>TOTAL</b></td><td class="num"><b>${fmtNum(spp.totalBelanja)}</b></td><td class="num"><b>${fmtNum(spp.totalPajak)}</b></td><td class="num"><b>${fmtNum(spp.totalBelanja - spp.totalPajak)}</b></td></tr>
        </tbody>
      </table>
      ${renderTtd(m, spp.tglSpp)}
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

    container.innerHTML = `
      <div class="metrics-grid mt-18 no-print">
        <div class="metric-card"><span>Total Pagu BLUD</span><strong>${fmtRp(d.summary.totalPagu)}</strong></div>
        <div class="metric-card"><span>Total SPD Masuk</span><strong>${fmtRp(d.summary.totalSpd)}</strong></div>
        <div class="metric-card"><span>Total Belanja SPP/SPM</span><strong>${fmtRp(d.summary.totalBelanja)}</strong></div>
        <div class="metric-card"><span>Pinjaman Kas UP Aktif</span><strong>${fmtRp(d.summary.totalPinjamAktif)}</strong></div>
      </div>

      <div class="tabs no-print">
        <button class="tab-btn ${mState.activeTab === 'spp' ? 'active' : ''}" data-d-tab="spp">📄 1. SPP / SPM / SKPB</button>
        <button class="tab-btn ${mState.activeTab === 'spd' ? 'active' : ''}" data-d-tab="spd">💳 2. Manajemen SPD</button>
        <button class="tab-btn ${mState.activeTab === 'pagu' ? 'active' : ''}" data-d-tab="pagu">📊 3. Pagu Menu BLUD</button>
        <button class="tab-btn ${mState.activeTab === 'pinjam' ? 'active' : ''}" data-d-tab="pinjam">🔄 4. Pinjam Kas UP</button>
        <button class="tab-btn ${mState.activeTab === 'print' ? 'active' : ''}" data-d-tab="print">🖨️ 5. Cetak Dokumen F4</button>
      </div>

      ${mState.activeTab === 'spp' ? `
        <div class="card no-print">
          <h3>Input Pengajuan SPP / SPM / SKPB</h3>
          ${!isAdmin ? `<div class="notice notice-warn">Mode Lihat Saja (VIEWER).</div>` : `
          <form id="spp-form">
            <div class="form-grid">
              <div class="field"><label>Nomor SPP</label><input name="nomorSpp" required placeholder="001/SPP-BLUD/2027"></div>
              <div class="field"><label>Tanggal SPP</label><input type="date" name="tglSpp" value="${new Date().toISOString().slice(0, 10)}" required></div>
              <div class="field"><label>Jenis Pengajuan</label><select name="jenisPengajuan"><option value="LS">LS</option><option value="UP">UP</option><option value="GU">GU</option><option value="TU">TU</option></select></div>
              <div class="field"><label>Kategori</label><input name="kategori" list="spp-kat-list" required placeholder="Belanja Pegawai / Barjas"><datalist id="spp-kat-list">${paguOpts}</datalist></div>
              <div class="field"><label>Kode Rekening</label><input name="kodeRek" required placeholder="5.1.02.xx"></div>
              <div class="field"><label>Nomor SPD</label><select name="nomorSpd" id="spp-spd-sel">${spdOpts}</select></div>
              <div class="field"><label>Nomor SKPB</label><input name="nomorSkpb" placeholder="Opsional"></div>
              <div class="field"><label>Waktu Pelaksanaan</label><input name="waktuPelaksanaan" placeholder="Januari 2027"></div>
            </div>
            <div class="field"><label>Deskripsi / Keperluan</label><input name="deskripsi" placeholder="Keperluan pengajuan..."></div>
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
              <div class="field"><label>Nomor SPD</label><input name="nomorSpd" required placeholder="SPD-01/BLUD/2027"></div>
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
              <div class="field"><label>ID Menu</label><input name="id" placeholder="PAGU-01 (otomatis jika kosong)"></div>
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
          <div class="print-toolbar no-print">
            <div class="field" style="margin:0;grid-column:span 3"><label>Pilih Dokumen SPP / SPM / SKPB</label><select id="spp-print-sel">${sppSelectOpts}</select></div>
            <button class="btn btn-primary" id="spp-btn-print">🖨️ Cetak / PDF</button>
          </div>
          <div class="preview-stage">
            <div id="spp-f4-paper" class="f4-paper portrait">${buildPrintHtml()}</div>
          </div>
        </div>
      ` : ''}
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
        mState.data = res.dashboard;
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
        mState.data = res.dashboard;
        mState.toast(res.message, 'success');
        renderUI(container);
      });
    });

    container.querySelector('#spd-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await window.SPJ_API.post('/api/apps/SPP/spd', Object.fromEntries(new FormData(e.target).entries()));
        mState.data = res.dashboard;
        mState.toast(res.message, 'success');
        renderUI(container);
      } catch (err) { mState.toast(err.message, 'error'); }
    });

    container.querySelectorAll('[data-spd-del]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (!confirm('Hapus SPD?')) return;
        const res = await window.SPJ_API.del(`/api/apps/SPP/spd/${encodeURIComponent(b.dataset.spdDel)}`);
        mState.data = res.dashboard;
        renderUI(container);
      });
    });

    container.querySelector('#pagu-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await window.SPJ_API.post('/api/apps/SPP/pagu', Object.fromEntries(new FormData(e.target).entries()));
        mState.data = res.dashboard;
        mState.toast(res.message, 'success');
        renderUI(container);
      } catch (err) { mState.toast(err.message, 'error'); }
    });

    container.querySelector('#pnj-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await window.SPJ_API.post('/api/apps/SPP/pinjam', Object.fromEntries(new FormData(e.target).entries()));
        mState.data = res.dashboard;
        mState.toast(res.message, 'success');
        renderUI(container);
      } catch (err) { mState.toast(err.message, 'error'); }
    });

    container.querySelectorAll('[data-pnj-kembali]').forEach((b) => {
      b.addEventListener('click', async () => {
        const res = await window.SPJ_API.post(`/api/apps/SPP/pinjam/${encodeURIComponent(b.dataset.pnjKembali)}/kembali`, {});
        mState.data = res.dashboard;
        mState.toast(res.message, 'success');
        renderUI(container);
      });
    });

    container.querySelectorAll('[data-pnj-del]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (!confirm('Hapus data pinjaman?')) return;
        const res = await window.SPJ_API.del(`/api/apps/SPP/pinjam/${encodeURIComponent(b.dataset.pnjDel)}`);
        mState.data = res.dashboard;
        renderUI(container);
      });
    });

    container.querySelector('#spp-print-sel')?.addEventListener('change', (e) => {
      mState.selectedSppId = e.target.value;
      container.querySelector('#spp-f4-paper').innerHTML = buildPrintHtml();
    });
    container.querySelector('#spp-btn-print')?.addEventListener('click', () => {
      let s = document.getElementById('spj-dynamic-page-style');
      if (!s) { s = document.createElement('style'); s.id = 'spj-dynamic-page-style'; document.head.appendChild(s); }
      s.textContent = `@media print { @page { size: F4 portrait; margin: 16mm; } }`;
      window.print();
    });
  }

  window.SPJ_MODUL_D = {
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
