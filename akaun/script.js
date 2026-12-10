'use strict';
/* ===== Pembantu asas (disalin ke setiap halaman) ===== */
var API = 'https://api.geminifm.my.id'; // URL Worker Cloudflare anda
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
  var dds = document.querySelectorAll('.dd');
  dds.forEach(function (d) {
    var b = d.querySelector('.dd-btn');
    b.addEventListener('click', function (e) {
      e.stopPropagation();
      var o = !d.classList.contains('open');
      dds.forEach(function (x) { x.classList.remove('open'); x.querySelector('.dd-btn').setAttribute('aria-expanded', 'false'); });
      if (o) { d.classList.add('open'); b.setAttribute('aria-expanded', 'true'); }
    });
  });
  document.addEventListener('click', function () { dds.forEach(function (x) { x.classList.remove('open'); }); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') dds.forEach(function (x) { x.classList.remove('open'); }); });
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

// Slideshow laman utama: senarai dari /slides/slides.json
function initSlides(box) {
  if (!box) return;
  fetch('/slides/slides.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (d) {
    var list = (d.slides || []).filter(function (n) { return /^[A-Za-z0-9._-]{1,60}$/.test(n); });
    if (!list.length) return;
    var cur = 0, timer = null, els = [], dots = [];
    var dotBox = h('div', { class: 'dots' });
    list.forEach(function (n, i) {
      var im = h('img', { src: '/slides/' + n, alt: 'Slaid ' + (i + 1), loading: i ? 'lazy' : 'eager' });
      els.push(h('div', { class: 'sl' }, im));
      var b = h('button', { type: 'button', 'aria-label': 'Slaid ' + (i + 1) });
      b.addEventListener('click', function () { go(i); }); dots.push(b); dotBox.append(b);
    });
    function go(i) {
      cur = (i + list.length) % list.length;
      els.forEach(function (e, k) { e.classList.toggle('on', k === cur); dots[k].classList.toggle('on', k === cur); });
      restart();
    }
    function restart() { clearInterval(timer); if (list.length > 1) timer = setInterval(function () { go(cur + 1); }, 5000); }
    var prev = h('button', { class: 'sb prev', type: 'button', 'aria-label': 'Sebelumnya' }, '‹'), next = h('button', { class: 'sb next', type: 'button', 'aria-label': 'Seterusnya' }, '›');
    prev.addEventListener('click', function () { go(cur - 1); }); next.addEventListener('click', function () { go(cur + 1); });
    els.forEach(function (e) { box.append(e); });
    if (list.length > 1) { box.append(prev, next, dotBox); }
    var sx = 0;
    box.addEventListener('touchstart', function (e) { sx = e.touches[0].clientX; }, { passive: true });
    box.addEventListener('touchend', function (e) { var dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 40) go(cur + (dx < 0 ? 1 : -1)); });
    box.hidden = false; go(0);
  }).catch(function () {});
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
  var tag = session.tag();
  var name = h('input', { value: session.name(), maxlength: 30 });
  var bio = h('textarea', { maxlength: 200, rows: 3, placeholder: 'Cerita ringkas tentang anda (pilihan)' });
  var out = h('div'), mine = h('div', {}, skeletons(2));
  var nameHint = h('p', { class: 'hint' }, 'Nama paparan boleh ditukar SEKALI sahaja selepas pendaftaran.');
  var save = h('button', { class: 'btn', type: 'button' }, 'Simpan profil');
  var pubLink = h('a', { class: 'btn ghost', href: '#', style: 'display:none' }, 'Lihat profil awam');
  var roleV = h('b', {}, '–'), joinV = h('b', {}, '–'), songV = h('b', {}, '–'), adV = h('b', {}, '–');
  var pname = h('div', { class: 'pname' }, session.name()), pmail = h('div', { class: 'pmail' }, session.email());
  var roleLabel = { admin: 'Admin', mod: 'Moderator', dj: 'DJ', user: 'Ahli' };
  function applyUser(u) {
    name.value = u.name; bio.value = u.bio || ''; name.disabled = !u.canRename;
    nameHint.textContent = u.canRename ? 'Nama paparan boleh ditukar SEKALI sahaja. Fikir dahulu sebelum menyimpan.' : 'Nama anda sudah ditukar sekali dan kini dikunci.';
    pubLink.setAttribute('href', '/ahli/?id=' + u.id); pubLink.style.display = '';
    pname.textContent = u.name; pmail.textContent = u.email;
    roleV.textContent = roleLabel[u.role] || 'Ahli';
    joinV.textContent = u.joined ? new Date(u.joined).toLocaleDateString('ms-MY', { year: 'numeric', month: 'short' }) : '–';
    if (u.role !== 'user') staff.style.display = '';
  }
  var staff = h('a', { class: 'btn ghost', href: '/admin/', style: 'display:none' }, 'Panel staf');
  save.addEventListener('click', function () {
    clear(out);
    var body = { bio: bio.value };
    if (!name.disabled && name.value.trim() !== session.name()) {
      if (!confirm('Nama hanya boleh ditukar SEKALI. Tukar kepada "' + name.value.trim() + '"?')) return;
      body.name = name.value;
    }
    api('/auth/profile', body).then(function (r) { session.save(r); renderAccount(); applyUser(r.user); out.append(note('ok', 'Profil disimpan.')); })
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

  // Tukar kata laluan (akaun Supabase sahaja)
  var secBox = h('div');
  if (store.get('gm_refresh')) {
    var np = h('input', { type: 'password', autocomplete: 'new-password', placeholder: 'Kata laluan baharu (minimum 8 aksara)' });
    var npOut = h('div');
    var npBtn = h('button', { class: 'btn', type: 'button' }, 'Tukar kata laluan');
    npBtn.addEventListener('click', function () {
      clear(npOut);
      if (np.value.length < 8) { npOut.append(note('err', 'Kata laluan minimum 8 aksara.')); return; }
      npBtn.disabled = true;
      freshToken().then(function () {
        return fetch(SB + '/auth/v1/user', { method: 'PUT', headers: { 'Content-Type': 'application/json', apikey: SBK, Authorization: 'Bearer ' + session.token() }, body: JSON.stringify({ password: np.value }) });
      }).then(function (r) { if (!r.ok) throw new Error('Gagal menukar kata laluan.'); np.value = ''; npOut.append(note('ok', 'Kata laluan ditukar.')); })
        .catch(function (e) { npOut.append(note('err', e.message)); }).then(function () { npBtn.disabled = false; });
    });
    secBox.append(h('h3', {}, 'Tukar kata laluan'), np, h('div', { style: 'margin-top:10px' }, npBtn), npOut);
  }
  secBox.append(h('h3', { style: 'margin-top:26px' }, 'Sesi &amp; akaun'.replace('&amp;', '&')), h('div', { class: 'profile-actions' }, logout, del),
    h('p', { class: 'hint' }, 'Memadam akaun akan membuang akaun anda secara kekal.'));

  var panels = {
    profil: h('div', {}, field('Nama paparan', name, 'p-name'), nameHint, field('Bio', bio, 'p-bio'), h('div', { class: 'profile-actions' }, save, pubLink, staff), out),
    hantar: mine,
    selamat: secBox
  };
  var tabs = h('div', { class: 'ptabs', role: 'tablist' });
  var body = h('div', { class: 'card pbody' });
  function show(k) {
    Object.keys(panels).forEach(function (x) { panels[x].style.display = x === k ? '' : 'none'; });
    Array.prototype.forEach.call(tabs.children, function (t) { t.classList.toggle('on', t.getAttribute('data-k') === k); t.setAttribute('aria-selected', t.getAttribute('data-k') === k ? 'true' : 'false'); });
  }
  [['profil', 'Profil'], ['hantar', 'Penghantaran'], ['selamat', 'Keselamatan']].forEach(function (t) {
    var b = h('button', { type: 'button', role: 'tab', 'data-k': t[0] }, t[1]);
    b.addEventListener('click', function () { show(t[0]); }); tabs.append(b); body.append(panels[t[0]]);
  });

  var hero = h('div', { class: 'card phero' },
    h('div', { class: 'phero-top' }, h('div', { class: 'avatar big' }, (session.name() || '?').charAt(0).toUpperCase()),
      h('div', { class: 'pid' }, pname, h('span', { class: 'tag ' + (tag === 'ADMIN' ? 'tadmin' : tag === 'MOD' ? 'tmod' : tag === 'DJ' ? 'tdj' : '') }, tag || 'GMF'), pmail)),
    h('div', { class: 'pstats' },
      h('div', {}, roleV, h('span', {}, 'Peranan')), h('div', {}, joinV, h('span', {}, 'Ahli sejak')),
      h('div', {}, songV, h('span', {}, 'Lagu dihantar')), h('div', {}, adV, h('span', {}, 'Iklan dihantar'))));

  box.append(h('div', { class: 'profile-wrap' }, hero, tabs, body));
  show('profil');
  api('/auth/me').then(function (r) { session.save(r); renderAccount(); applyUser(r.user); }).catch(function () {});
  api('/web/mine').then(function (d) {
    clear(mine);
    songV.textContent = String(d.promos.length); adV.textContent = String(d.ads.length);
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
