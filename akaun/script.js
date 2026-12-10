'use strict';
/* ===== Pembantu asas (disalin ke setiap halaman) ===== */
var API = 'https://geminifm.geminifmr.workers.dev'; // URL Worker Cloudflare anda
var $ = function (s, r) { return (r || document).querySelector(s); };
var store = {
  get: function (k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } },
  set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  del: function (k) { try { localStorage.removeItem(k); } catch (e) {} }
};

// Bina elemen dengan selamat: teks pengguna guna textContent (tiada innerHTML).
function h(tag, attrs) {
  var el = document.createElement(tag);
  var a = attrs || {};
  Object.keys(a).forEach(function (k) {
    var v = a[k];
    if (v == null || v === false) return;
    if (k === 'class') el.className = v;
    else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
    else if (k === 'href' || k === 'src') { if (/^(https:|tel:|\/|#|\.\.?\/)/.test(v)) el.setAttribute(k, v); }
    else el.setAttribute(k, v);
  });
  Array.prototype.slice.call(arguments, 2).forEach(function add(kid) {
    if (Array.isArray(kid)) return kid.forEach(add);
    if (kid == null || kid === false) return;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  });
  return el;
}
function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }
function note(kind, text) { return h('div', { class: 'msg ' + kind, role: kind === 'err' ? 'alert' : 'status' }, text); }
function skeletons(n) { var f = document.createDocumentFragment(); for (var i = 0; i < (n || 3); i++) f.append(h('div', { class: 'skeleton' })); return f; }
function toast(text) {
  var t = h('div', { class: 'toast', role: 'status' }, text);
  document.body.append(t);
  setTimeout(function () { t.remove(); }, 3200);
}

var session = {
  token: function () { return store.get('gm_token'); },
  name: function () { return store.get('gm_name'); },
  email: function () { return store.get('gm_email'); },
  isIn: function () { return !!store.get('gm_token'); },
  save: function (r) { store.set('gm_token', r.token || session.token()); if (r.refresh) { store.set('gm_refresh', r.refresh); store.set('gm_exp', String(r.exp || 0)); } store.set('gm_name', r.user.name); store.set('gm_email', r.user.email); store.set('gm_tag', r.user.tag || ''); },
  clear: function () { store.del('gm_refresh'); store.del('gm_exp'); store.del('gm_token'); store.del('gm_name'); store.del('gm_email'); store.del('gm_tag'); },
  tag: function () { return store.get('gm_tag') || ''; }
};

// Panggilan API. body === undefined -> GET; selainnya POST JSON.
function apiRaw(path, body) {
  var headers = {};
  if (session.token()) headers.Authorization = 'Bearer ' + session.token();
  var opt = { headers: headers };
  if (body !== undefined) { opt.method = 'POST'; headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  return fetch(API + path, opt).catch(function () { throw new Error('Gagal menyambung. Semak sambungan internet anda.'); })
    .then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (res.status === 401 && session.isIn() && path.indexOf('/auth/login') !== 0) { session.clear(); renderAccount(); }
        if (!res.ok) throw new Error(data.error || 'Ralat pelayan (' + res.status + ')');
        return data;
      });
    });
}

// Akaun tunggal Supabase. Log masuk/daftar/keluar/padam melalui Supabase Auth; token diperbaharui automatik.
var SB = 'https://gvwxmwhlxfnkgsmkcxmx.supabase.co', SBK = 'sb_publishable_DgxzsJAnBoB_E-aWcbn64g_L_5I7ViE';
function sbCall(path, body, bearer) {
  return fetch(SB + path, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SBK, Authorization: 'Bearer ' + (bearer || SBK) }, body: JSON.stringify(body || {}) })
    .catch(function () { throw new Error('Gagal menyambung. Semak sambungan internet anda.'); })
    .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { d._status = r.status; return d; }); });
}
function sbErr(d) {
  var m = ((d.error_code || '') + ' ' + (d.msg || '') + ' ' + (d.error_description || '')).toLowerCase();
  if (m.indexOf('invalid_credentials') >= 0 || m.indexOf('invalid login') >= 0) return 'E-mel atau kata laluan salah.';
  if (m.indexOf('not confirmed') >= 0 || m.indexOf('not_confirmed') >= 0) return 'E-mel belum disahkan. Semak peti masuk anda.';
  if (m.indexOf('already') >= 0 || m.indexOf('registered') >= 0) return 'E-mel ini sudah didaftarkan. Sila log masuk.';
  if (m.indexOf('password') >= 0) return 'Kata laluan terlalu lemah (minimum 8 aksara).';
  if (d._status === 429) return 'Terlalu banyak percubaan. Cuba lagi sebentar.';
  return 'Ralat pelayan (' + d._status + ').';
}
function sbSave(d) {
  var exp = Date.now() + (d.expires_in || 3600) * 1000;
  store.set('gm_token', d.access_token); store.set('gm_refresh', d.refresh_token || ''); store.set('gm_exp', String(exp));
  return exp;
}
var refreshing = null;
function freshToken() {
  var rt = store.get('gm_refresh');
  if (!rt || Date.now() < (parseInt(store.get('gm_exp'), 10) || 0) - 60000) return Promise.resolve();
  if (!refreshing) refreshing = sbCall('/auth/v1/token?grant_type=refresh_token', { refresh_token: rt }).then(function (d) {
    if (d.access_token) sbSave(d); else if (d._status === 400 || d._status === 401) session.clear();
  }).then(function () { refreshing = null; }, function () { refreshing = null; });
  return refreshing;
}
function api(path, body) {
  if (path === '/auth/login') {
    return sbCall('/auth/v1/token?grant_type=password', { email: body.email, password: body.password }).then(function (d) {
      if (d.access_token) {
        var exp = sbSave(d);
        return apiRaw('/auth/me').then(function (me) { me.token = d.access_token; me.refresh = d.refresh_token; me.exp = exp; return me; });
      }
      if (d._status === 400) return apiRaw('/auth/login', body).then(function (r) { store.del('gm_refresh'); store.del('gm_exp'); return r; }, function () { throw new Error(sbErr(d)); });
      throw new Error(sbErr(d));
    });
  }
  if (path === '/auth/register') {
    return sbCall('/auth/v1/signup', { email: body.email, password: body.password, data: { name: body.name } }).then(function (d) {
      if (!d.access_token) {
        if (d._status === 200) throw new Error('Akaun dicipta. Sila semak e-mel anda untuk pengesahan, kemudian log masuk.');
        throw new Error(sbErr(d));
      }
      var exp = sbSave(d);
      return apiRaw('/auth/me').then(function (me) { me.token = d.access_token; me.refresh = d.refresh_token; me.exp = exp; return me; });
    });
  }
  if (path === '/auth/logout' && store.get('gm_refresh')) {
    return sbCall('/auth/v1/logout', {}, session.token()).then(function () { return { ok: true }; });
  }
  if (path === '/auth/delete' && store.get('gm_refresh')) {
    return sbCall('/auth/v1/token?grant_type=password', { email: session.email(), password: body.password }).then(function (d) {
      if (!d.access_token) throw new Error('Kata laluan salah.');
      return fetch(SB + '/rest/v1/rpc/delete_my_account', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SBK, Authorization: 'Bearer ' + d.access_token }, body: '{}' })
        .then(function (r) { if (!r.ok) throw new Error('Gagal memadam akaun.'); return { ok: true }; });
    });
  }
  return freshToken().then(function () { return apiRaw(path, body); });
}

// Pengepala: butang akaun dan menu mudah alih.
function renderAccount() {
  var a = $('#accLink');
  if (a) a.textContent = session.isIn() ? '👤 ' + (session.name() || 'Akaun') + (session.tag() ? ' · ' + session.tag() : '') : 'Log masuk';
}
function initHeader() {
  renderAccount();
  var btn = $('#menuBtn'), nav = $('#mainNav');
  if (btn && nav) btn.addEventListener('click', function () {
    var open = nav.classList.toggle('open');
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  initOnAir();
  var pop = $('#popPlayer');
  if (pop) pop.addEventListener('click', function (e) {
    e.preventDefault();
    window.open('/player/', 'gmplayer', 'width=420,height=640,menubar=no,toolbar=no,location=no');
  });
}

// Pintu: ajak log masuk jika belum.
function needLogin(what) {
  return h('div', { class: 'card', style: 'text-align:center' },
    h('p', { style: 'margin:0 0 14px' }, what + ' memerlukan akaun (percuma).'),
    h('a', { class: 'btn', href: '/akaun/' }, 'Log masuk / Daftar'));
}
var _st = null;
function getSettings() { return _st || (_st = api('/web/settings')); }
function money(st, v) { return v > 0 ? st.currency + ' ' + Number(v).toFixed(2) : 'Percuma'; }
function planField(kind) {
  var sel = h('select', {});
  getSettings().then(function (st) {
    st.plans[kind].forEach(function (p) { sel.append(h('option', { value: p.days }, p.days + ' hari: ' + money(st, p.price))); });
  }).catch(function () { sel.append(h('option', { value: '' }, 'Gagal memuatkan pakej')); });
  return { el: field('Pakej tayangan', sel, 'f-plan'), value: function () { return sel.value; } };
}
// Arahan bayaran + borang rujukan. it = { id, kind, price, pay, pay_ref }
function payBox(it, onDone) {
  var box = h('div', { class: 'paybox' });
  if (it.pay === 'paid') return box;
  getSettings().then(function (st) {
    var ref = h('input', { maxlength: 80, placeholder: 'Rujukan / no. transaksi / nama pemindah', value: it.pay_ref || '' });
    var out = h('div');
    var btn = h('button', { class: 'btn sm', type: 'button' }, it.pay === 'submitted' ? 'Kemas kini rujukan' : 'Saya sudah bayar');
    btn.addEventListener('click', function () {
      btn.disabled = true; clear(out);
      api('/web/pay', { kind: it.kind, id: it.id, ref: ref.value }).then(function (r) { clear(out).append(note('ok', r.message)); if (onDone) onDone(); })
        .catch(function (e) { clear(out).append(note('err', e.message)); }).then(function () { btn.disabled = false; });
    });
    clear(box).append(h('b', {}, 'Bayar ' + money(st, it.price)),
      st.bank ? h('pre', { class: 'bank' }, st.bank) : h('p', { class: 'sub' }, 'Maklumat bayaran belum ditetapkan. Hubungi admin.'),
      h('p', { class: 'sub' }, it.pay === 'submitted' ? 'Rujukan diterima. Menunggu pengesahan admin.' : 'Selepas membayar, masukkan rujukan di bawah.'),
      ref, h('div', { style: 'margin-top:10px' }, btn), out);
  }).catch(function () {});
  return box;
}
function field(label, input, id) { input.id = id; return [h('label', { for: id }, label), input]; }
function ytId(u) {
  try {
    var x = new URL(u);
    if (x.hostname === 'youtu.be') return x.pathname.slice(1, 12);
    if (/(^|\.)youtube\.com$/.test(x.hostname)) {
      if (x.searchParams.get('v')) return x.searchParams.get('v').slice(0, 11);
      var m = x.pathname.match(/^\/(shorts|embed)\/([\w-]{11})/);
      if (m) return m[2];
    }
  } catch (e) {}
  return '';
}

// Jalur ON AIR di semua halaman (semak setiap 30 saat).
function initOnAir() {
  var head = $('.site-head');
  if (!head || $('#onairBar')) return;
  var bar = h('div', { class: 'onair', id: 'onairBar', role: 'status' });
  head.after(bar);
  function tick() {
    if (document.hidden) return;
    fetch(API + '/web/onair').then(function (r) { return r.json(); }).then(function (d) {
      clear(bar);
      if (d && d.live && d.dj) {
        bar.append(h('div', { class: 'wrap' }, h('b', { class: 'pill' }, 'ON AIR'),
          h('span', {}, 'DJ ' + d.dj.name + (d.dj.mode === 'autodj' ? ' bersama AutoDJ' : ' sedang menyiar') + '.'),
          h('a', { href: '/ahli/?id=' + d.dj.id }, 'Lihat profil'), h('a', { href: '/player/' }, 'Dengar sekarang')));
        bar.classList.add('show');
      } else bar.classList.remove('show');
    }).catch(function () {});
  }
  tick(); setInterval(tick, 30000);
}

/* ===== Khas halaman ini ===== */

initHeader();
var box = $('#box');
var regMode = location.hash === '#daftar';

function renderAuth() {
  clear(box);
  if (session.isIn()) return renderProfile();
  var f = { name: h('input', { maxlength: 30, autocomplete: 'name' }), email: h('input', { type: 'email', autocomplete: 'email' }), pass: h('input', { type: 'password', autocomplete: regMode ? 'new-password' : 'current-password' }) };
  var out = h('div');
  var btn = h('button', { class: 'btn block', style: 'margin-top:22px', type: 'button' }, regMode ? 'Daftar akaun' : 'Log masuk');
  function submit() {
    btn.disabled = true; clear(out);
    var p = regMode ? api('/auth/register', { name: f.name.value, email: f.email.value, password: f.pass.value })
                    : api('/auth/login', { email: f.email.value, password: f.pass.value });
    p.then(function (r) { session.save(r); renderAccount(); renderAuth(); })
     .catch(function (e) { out.append(note('err', e.message)); btn.disabled = false; });
  }
  btn.addEventListener('click', submit);
  f.pass.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
  var sw = h('a', { href: '#', onclick: function (e) { e.preventDefault(); regMode = !regMode; renderAuth(); } }, regMode ? 'Log masuk' : 'Daftar sekarang');
  box.append(h('div', { class: 'card formcard' },
    h('h2', {}, regMode ? 'Daftar akaun' : 'Log masuk'), h('p', { class: 'sub' }, 'Percuma. Akaun yang sama digunakan di app GeMiniFm.'),
    regMode ? field('Nama paparan', f.name, 'a-name') : null, field('E-mel', f.email, 'a-email'),
    field(regMode ? 'Kata laluan (minimum 8 aksara)' : 'Kata laluan', f.pass, 'a-pass'), btn, out,
    h('p', { class: 'switch' }, regMode ? 'Sudah ada akaun? ' : 'Belum ada akaun? ', sw)));
}

function renderProfile() {
  var name = h('input', { value: session.name(), maxlength: 30 });
  var out = h('div'), mine = h('div', {}, skeletons(2));
  var bio = h('textarea', { maxlength: 200, rows: 3, placeholder: 'Cerita ringkas tentang anda (pilihan)' });
  var nameHint = h('p', { class: 'hint' }, 'Nama paparan boleh ditukar SEKALI sahaja selepas pendaftaran.');
  var save = h('button', { class: 'btn', type: 'button' }, 'Simpan profil');
  var pubLink = h('a', { class: 'btn ghost', href: '#', style: 'display:none' }, 'Profil awam');
  function applyUser(u) {
    name.value = u.name; bio.value = u.bio || '';
    name.disabled = !u.canRename;
    nameHint.textContent = u.canRename ? 'Nama paparan boleh ditukar SEKALI sahaja selepas pendaftaran. Fikir dahulu sebelum menyimpan.' : 'Nama anda sudah ditukar sekali dan kini dikunci.';
    pubLink.setAttribute('href', '/ahli/?id=' + u.id); pubLink.style.display = '';
  }
  save.addEventListener('click', function () {
    clear(out);
    var body = { bio: bio.value };
    if (!name.disabled && name.value.trim() !== session.name()) {
      if (!confirm('Nama hanya boleh ditukar SEKALI. Tukar kepada "' + name.value.trim() + '"?')) return;
      body.name = name.value;
    }
    api('/auth/profile', body).then(function (r) { session.save(r); renderAccount(); applyUser(r.user); $('.pname').textContent = r.user.name; out.append(note('ok', 'Disimpan.')); })
      .catch(function (e) { out.append(note('err', e.message)); });
  });
  var logout = h('button', { class: 'btn ghost', type: 'button' }, 'Log keluar');
  logout.addEventListener('click', function () { api('/auth/logout', {}).catch(function () {}).then(function () { session.clear(); renderAccount(); renderAuth(); }); });
  var del = h('button', { class: 'btn danger', type: 'button' }, 'Padam akaun');
  del.addEventListener('click', function () {
    var pw = prompt('Padam akaun secara kekal? Masukkan kata laluan untuk mengesahkan.');
    if (!pw) return;
    api('/auth/delete', { password: pw }).then(function () { session.clear(); renderAccount(); renderAuth(); }).catch(function (e) { toast(e.message); });
  });
  var tag = session.tag();
  var head = h('div', { class: 'pcard-head' }, h('div', { class: 'avatar' }, (session.name() || '?').charAt(0).toUpperCase()),
    h('div', {}, h('div', { class: 'pname' }, session.name()), h('span', { class: 'tag ' + (tag === 'ADMIN' ? 'tadmin' : tag === 'MOD' ? 'tmod' : tag === 'DJ' ? 'tdj' : '') }, tag || 'GMF')));
  var info = h('p', { class: 'sub', id: 'pinfo' }, session.email());
  api('/auth/me').then(function (r) { session.save(r); renderAccount(); applyUser(r.user); info.textContent = r.user.email + ' · ' + (r.user.role === 'admin' ? 'Admin' : r.user.role === 'mod' ? 'Moderator' : r.user.role === 'dj' ? 'DJ' : 'Ahli') + ' · ahli sejak ' + new Date(r.user.joined).toLocaleDateString('ms-MY'); $('.pname').textContent = r.user.name; $('.tag').textContent = r.user.tag; if (r.user.role !== 'user') $('.profile-actions').append(h('a', { class: 'btn ghost', href: '/admin/' }, 'Panel staf')); }).catch(function () {});
  box.append(h('div', { class: 'card formcard' }, h('h2', {}, 'Profil saya'), head, info,
    h('p', { class: 'hint' }, 'Nombor ahli (' + (tag || '') + ') ditetapkan semasa pendaftaran dan tidak boleh ditukar. '),
    field('Nama paparan', name, 'p-name'), nameHint, field('Bio', bio, 'p-bio'), h('div', { class: 'profile-actions' }, save, pubLink, logout, del), out),
    h('h2', { style: 'margin:32px 0 12px' }, 'Penghantaran saya'), mine);
  api('/web/mine').then(function (d) {
    clear(mine);
    var label = { pending: 'Menunggu kelulusan', approved: 'Diluluskan', rejected: 'Ditolak' };
    var plabel = { unpaid: 'Belum bayar', submitted: 'Menunggu pengesahan bayaran', paid: 'Dibayar' };
    var items = d.promos.map(function (p) { p.kind = 'promo'; p.label = 'Lagu'; p.name = p.title; return p; }).concat(d.ads.map(function (a) { a.kind = 'ad'; a.label = 'Iklan'; a.name = a.business + ' — ' + a.title; return a; }));
    if (!items.length) { mine.append(h('div', { class: 'empty' }, 'Belum ada penghantaran.')); return; }
    var ul = h('ul', { class: 'rows' });
    items.forEach(function (r) {
      var live = r.status === 'approved' && r.pay === 'paid' && (r.expires_at === 0 || r.expires_at > Date.now());
      var ended = r.status === 'approved' && r.pay === 'paid' && r.expires_at > 0 && r.expires_at <= Date.now();
      var sub = r.label + (r.plan_days ? ' · ' + r.plan_days + ' hari' : '') + (live && r.expires_at ? ' · tamat ' + new Date(r.expires_at).toLocaleDateString('ms-MY') : '');
      var badges = h('div', { class: 'badges' }, ended ? h('span', { class: 'badge expired' }, 'Tamat tempoh') : h('span', { class: 'badge ' + r.status }, label[r.status] || r.status), r.pay !== 'paid' ? h('span', { class: 'badge ' + r.pay }, plabel[r.pay] || r.pay) : null, live ? h('span', { class: 'badge paid' }, 'Sedang tayang') : null);
      ul.append(h('li', { class: 'row rowcol' }, h('div', { class: 'rowtop' }, h('div', { class: 't' }, h('b', {}, r.name), h('span', {}, sub)), badges), r.pay !== 'paid' ? payBox(r, function () { setTimeout(renderAuth, 600); }) : null));
    });
    mine.append(ul);
  }).catch(function (e) { clear(mine).append(note('err', e.message)); });
}
renderAuth();
