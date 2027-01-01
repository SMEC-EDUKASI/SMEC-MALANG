/* Pengganti google.script.run untuk halaman statis: fungsi server dipanggil lewat API. */
(function () {
  if (window.__smecShell) return; // halaman di dalam iframe memakai jembatan dari shell (nav.html)
  var cfg = window.SMEC_CONFIG || {};
  var HALAMAN = ["dashboard","master_dokter","master_tindakan","master_karyawan","jadwal_kamar_bedah","jadwal_poli","jadwal_karyawan","jadwal_reservasi_dokter","jadwal_pasien","jadwal_rencana_tindakan","pasien_done","pengaturan_akun","monitoring_error_log","validasi_surkon","terbitan_nomor_surat","surat_gagal_sidik_jari","rekam_medis","klpcm","rm_print"];
  var dasar = location.href.split(/[?#]/)[0].replace(/[^\/]*$/, '');
  var awal = new URLSearchParams(location.search);
  window.__smecAppUrl = dasar + 'index.html';
  window.__smecHalaman = awal.get('page') || 'dashboard';

  function api(fn, args) {
    if (!/^(https:\/\/script\.google\.com\/(a\/macros\/[\w.-]+|macros)\/s\/[\w-]+\/exec|http:\/\/localhost(:\d+)?\/[\w\/-]*)$/.test(cfg.API_URL || ''))
      return Promise.reject(new Error('Alamat backend belum diisi di js/config.js'));
    return fetch(cfg.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ fn: fn, args: args }), credentials: 'omit', redirect: 'follow' })
      .then(function (r) { return r.json(); }, function () { throw new Error('Tidak dapat menghubungi server'); })
      .catch(function (e) { throw e instanceof SyntaxError ? new Error('Jawaban server tidak dikenali') : e; })
      .then(function (j) { if (!j.ok) throw new Error(j.error); return j.v; });
  }
  function lit(v) {
    return JSON.stringify(String(v == null ? '' : v)).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  }
  /* Tampilan disimpan di memori, jadi pindah menu tidak mengunduh ulang. */
  var simpanan = {};
  function unduh(nama) {
    if (!simpanan[nama]) {
      simpanan[nama] = fetch(dasar + 'views/' + nama + '.html').then(function (r) {
        if (!r.ok) throw new Error('Halaman tidak ditemukan');
        return r.text();
      });
      simpanan[nama].catch(function () { delete simpanan[nama]; });
    }
    return simpanan[nama];
  }
  function ambil(nama, isi) {
    return unduh(nama).then(function (h) {
      return h.replace(/__SMEC_(\w+?)__/g, function (m, k) { return Object.prototype.hasOwnProperty.call(isi, k) ? isi[k] : m; });
    });
  }
  function bacaToken() { try { return localStorage.getItem('AUTH2_DEVICE_TOKEN') || ''; } catch (e) { return ''; } }
  /* Nama/peran pengguna diingat per tab supaya halaman tampil tanpa menunggu server.
     Ini hanya untuk tampilan: izin tetap diperiksa server pada setiap permintaan data. */
  var KUNCI = 'SMEC_PENGGUNA', urutan = 0, sudahSiap = false;
  function ingat(t, s) { try { if (s) sessionStorage.setItem(KUNCI, JSON.stringify({ t: t, nama: s.nama, role: s.role, menu: s.menu })); else sessionStorage.removeItem(KUNCI); } catch (e) {} }
  function diingat(t) { try { var u = JSON.parse(sessionStorage.getItem(KUNCI)); return u && t && u.t === t ? u : null; } catch (e) { return null; } }
  function sesi(t, page) {
    var u = diingat(t), no = ++urutan;
    var cek = api('SMEC_sesi', [t, page]).then(function (s) { ingat(t, s.ok ? s : null); return s; });
    if (!u) return cek;
    cek.then(function (s) { // pemeriksaan di belakang layar
      if (!s.ok) { if (bacaToken() === t) location.reload(); }
      else if (s.page !== page && no === urutan && window.smecGo) window.smecGo(window.__smecAppUrl + '?page=' + s.page);
    }, function () {});
    return Promise.resolve({ ok: true, page: page, nama: u.nama, role: u.role, menu: u.menu });
  }
  function siapkan() { // unduh semua tampilan sekali, di waktu senggang
    if (sudahSiap) return; sudahSiap = true;
    setTimeout(function () { HALAMAN.forEach(function (n) { unduh(n).catch(function () {}); }); }, 2500);
  }
  function login(kedaluwarsa, page) {
    return ambil('login', { appUrl: lit(window.__smecAppUrl), expired: String(!!kedaluwarsa), auto: 'false', requested: lit(page || 'dashboard') });
  }
  function render(p) {
    if (p.action === 'logout') { ingat('', null); return login(false); }
    if (p.page === 'login') return login(false);
    if (p.page === 'register') return ambil('register', { appUrl: lit(window.__smecAppUrl) });
    var token = bacaToken();
    var diminta = HALAMAN.indexOf(p.page) >= 0 ? p.page : 'dashboard';
    unduh(diminta).catch(function () {}); // bersamaan dengan pemeriksaan sesi
    return sesi(token, diminta).then(function (s) {
      if (!s.ok) return login(!!token, p.page);
      siapkan();
      var page = s.page;
      var isi = { appUrl: lit(window.__smecAppUrl), deviceToken: lit(token), userNama: lit(s.nama), userRole: lit(s.role), userMenu: lit(s.menu), page: lit(page) };
      if (page === 'rm_print') {
        var rm = String(p.rm || awal.get('rm') || '').replace(/\D/g, '').slice(0, 15);
        var tgl = String(p.tanggal || awal.get('tanggal') || '').trim();
        if (rm && /^\d{4}-\d{2}-\d{2}$/.test(tgl)) { isi.rm = lit(rm); isi.tanggal = lit(tgl); }
        else { page = 'rekam_medis'; isi.page = lit(page); }
      }
      return ambil(page, isi);
    });
  }
  function jalan(ok, gagal, obj) {
    return new Proxy({}, { get: function (_, n) {
      if (n === 'withSuccessHandler') return function (h) { return jalan(h, gagal, obj); };
      if (n === 'withFailureHandler') return function (h) { return jalan(ok, h, obj); };
      if (n === 'withUserObject') return function (o) { return jalan(ok, gagal, o); };
      return function () {
        var args = Array.prototype.slice.call(arguments);
        // Kode navigasi hanya dipakai URL /exec lama; di sini sesi sudah diperiksa SMEC_sesi, jadi tidak perlu ke server.
        (n === 'smecRenderPage' ? render(args[0] || {}) : n === 'issueNavCode' ? Promise.resolve({ ok: !!args[0], code: 'statis' }) : api(n, args)).then(
          function (v) { if (ok) setTimeout(function () { ok(v, obj); }); },
          function (e) { if (gagal) setTimeout(function () { gagal(e, obj); }); else console.error(e); });
      };
    } });
  }
  window.google = { script: { get run() { return jalan(); } } };
})();
