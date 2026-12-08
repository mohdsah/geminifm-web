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
  save: function (r) { store.set('gm_token', r.token || session.token()); store.set('gm_name', r.user.name); store.set('gm_email', r.user.email); store.set('gm_tag', r.user.tag || ''); },
  clear: function () { store.del('gm_token'); store.del('gm_name'); store.del('gm_email'); store.del('gm_tag'); },
  tag: function () { return store.get('gm_tag') || ''; }
};

// Panggilan API. body === undefined -> GET; selainnya POST JSON.
function api(path, body) {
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

/* ===== Khas halaman ini ===== */

function call(path, body) {
  var opt = { headers: { Authorization: 'Bearer ' + (session.token() || '') } };
  if (body !== undefined) { opt.method = 'POST'; opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  return fetch(API + path, opt).catch(function () { throw new Error('Gagal menyambung.'); }).then(function (res) { return res.json().catch(function () { return {}; }).then(function (d) { if (!res.ok) throw new Error(d.error || 'Ralat ' + res.status); return d; }); });
}
function show(kind, t) { clear($('#msg')).append(note(kind, t)); }
function lk(u) { return u ? h('a', { class: 'lk', href: u, target: '_blank', rel: 'noopener noreferrer' }, u) : null; }
function card(kind, it, lines, pending) {
  var days = h('input', { type: 'number', value: 30, min: 1, max: 365, 'aria-label': 'Hari tayangan' });
  function act(a) { call('/admin/review', { kind: kind, id: it.id, action: a, days: +days.value }).then(function () { return loadAll(); }).then(function () { show('ok', 'Selesai.'); }).catch(function (e) { show('err', e.message); }); }
  var row = h('div', { class: 'acts' });
  if (pending) row.append(h('button', { class: 'btn sm', type: 'button', onclick: function () { act('approve'); } }, 'Lulus'));
  if (pending && kind === 'ad') row.append(days, h('span', { class: 'sub' }, 'hari'));
  if (pending) row.append(h('button', { class: 'btn ghost sm', type: 'button', onclick: function () { act('reject'); } }, 'Tolak'));
  row.append(h('button', { class: 'btn danger sm', type: 'button', onclick: function () { if (confirm('Padam kekal?')) act('delete'); } }, 'Padam'));
  return h('div', { class: 'card' }, lines, row);
}
function loadStats() {
  return call('/admin/stats').then(function (d) {
    var box = clear($('#stats'));
    [['Pengguna', d.users], ['Disekat', d.blocked], ['Undi minggu ini', d.votesWeek], ['Lagu menunggu', d.pendingPromos], ['Iklan menunggu', d.pendingAds], ['Muat naik 24j', d.uploadsToday]].forEach(function (x) {
      box.append(h('div', { class: 'stat' }, h('b', {}, String(x[1])), h('span', {}, x[0])));
    });
  });
}
function loadUsers() {
  return call('/admin/users?q=' + encodeURIComponent($('#uq').value.trim())).then(function (d) {
    var ul = clear($('#ul'));
    if (!d.items.length) ul.append(h('div', { class: 'empty' }, 'Tiada pengguna.'));
    d.items.forEach(function (u) {
      var row = h('div', { class: 'acts' });
      if (u.admin) row.append(h('span', { class: 'badge approved' }, 'Admin'));
      else row.append(h('button', { class: 'btn ghost sm', type: 'button', onclick: function () {
        call('/admin/user', { id: u.id, action: u.dj ? 'remove_dj' : 'make_dj' }).then(function () { return loadUsers(); }).catch(function (e) { show('err', e.message); });
      } }, u.dj ? 'Buang DJ' : 'Lantik DJ'));
      if (!u.admin) row.append(h('button', { class: u.blocked ? 'btn sm' : 'btn danger sm', type: 'button', onclick: function () {
        call('/admin/user', { id: u.id, action: u.blocked ? 'unblock' : 'block' }).then(function () { return Promise.all([loadUsers(), loadStats()]); }).catch(function (e) { show('err', e.message); });
      } }, u.blocked ? 'Nyahsekat' : 'Sekat'));
      ul.append(h('div', { class: 'card' }, h('h3', {}, u.name + (u.blocked ? ' (disekat)' : '')), h('span', { class: 'badge approved' }, u.tag || ''), h('div', { class: 'meta' }, u.email + ' · daftar ' + new Date(u.at).toLocaleDateString('ms-MY')), row));
    });
  });
}
function loadQueue() {
  return call('/admin/pending').then(function (d) {
    var pp = clear($('#pp')), pa = clear($('#pa')), lv = clear($('#live'));
    if (!d.promos.length) pp.append(h('div', { class: 'empty' }, 'Tiada.'));
    d.promos.forEach(function (p) { pp.append(card('promo', p, [h('h3', {}, p.title), h('p', { class: 'sub' }, p.artist), p.note ? h('p', {}, p.note) : null, p.audio ? h('audio', { controls: '', preload: 'none', src: p.audio }) : null, lk(p.link), lk(p.cover), h('div', { class: 'meta' }, 'Oleh: ' + p.user + ' (' + p.email + ')')], true)); });
    if (!d.ads.length) pa.append(h('div', { class: 'empty' }, 'Tiada.'));
    d.ads.forEach(function (a) { pa.append(card('ad', a, [h('div', { class: 'biz' }, a.business), h('h3', {}, a.title), h('p', {}, a.body), a.phone ? h('div', {}, a.phone) : null, lk(a.link), lk(a.image), h('div', { class: 'meta' }, 'Oleh: ' + a.user + ' (' + a.email + ')')], true)); });
    return Promise.all([fetch(API + '/web/promos').then(function (r) { return r.json(); }), fetch(API + '/web/ads').then(function (r) { return r.json(); })]).then(function (x) {
      x[0].items.forEach(function (p) { lv.append(card('promo', p, [h('span', { class: 'badge approved' }, 'Lagu'), h('h3', { style: 'margin-top:8px' }, p.title), h('p', { class: 'sub' }, p.artist)], false)); });
      x[1].items.forEach(function (a) { lv.append(card('ad', a, [h('span', { class: 'badge approved' }, 'Iklan'), h('h3', { style: 'margin-top:8px' }, a.business), h('p', { class: 'sub' }, a.title + ' · tamat ' + new Date(a.expires_at).toLocaleDateString('ms-MY'))], false)); });
      if (!x[0].items.length && !x[1].items.length) lv.append(h('div', { class: 'empty' }, 'Tiada.'));
    });
  });
}
function loadChart() {
  return fetch(API + '/web/chart').then(function (r) { return r.json(); }).then(function (d) {
    var c = clear($('#cl2'));
    if (!d.items.length) c.append(h('div', { class: 'empty' }, 'Carta kosong. Tambah lagu di atas.'));
    d.items.forEach(function (it) {
      c.append(h('div', { class: 'card' }, h('h3', {}, '#' + it.rank + ' ' + it.title), h('p', { class: 'sub' }, (it.artist || '') + ' · ' + it.votes + ' undi'), lk(it.link),
        h('div', { class: 'acts' }, h('button', { class: 'btn danger sm', type: 'button', onclick: function () { if (confirm('Buang lagu ini dan undiannya?')) call('/admin/chart-remove', { id: it.id }).then(function () { return Promise.all([loadChart(), loadStats()]); }).catch(function (e) { show('err', e.message); }); } }, 'Buang'))));
    });
  });
}
function loadAll() { return Promise.all([loadStats(), loadQueue(), loadUsers(), loadChart()]); }
$('#cadd').addEventListener('click', function () {
  call('/admin/chart-add', { title: $('#ct').value, artist: $('#ca').value, link: $('#cl').value.trim(), cover: $('#cc').value.trim() })
    .then(function () { ['#ct', '#ca', '#cl', '#cc'].forEach(function (k) { $(k).value = ''; }); show('ok', 'Lagu ditambah.'); return loadChart(); })
    .catch(function (e) { show('err', e.message); });
});
function enter() {
  return loadAll().then(function () { $('#login').hidden = true; $('#panel').hidden = false; })
    .catch(function (e) { clear($('#lerr')).append(note('err', e.message)); });
}
$('#lf').addEventListener('submit', function (ev) {
  ev.preventDefault();
  clear($('#lerr'));
  api('/auth/login', { email: $('#em').value.trim(), password: $('#pw').value })
    .then(function (r) { session.save(r); renderAccount(); return enter(); })
    .catch(function (e) { clear($('#lerr')).append(note('err', e.message)); });
});
$('#out').addEventListener('click', function () { api('/auth/logout', {}).catch(function () {}).then(function () { session.clear(); location.reload(); }); });
$('#us').addEventListener('click', function () { loadUsers().catch(function (e) { show('err', e.message); }); });
$('#reset').addEventListener('click', function () {
  if (!confirm('Padam SEMUA undi carta? Tidak boleh dibatalkan.')) return;
  call('/admin/chart-reset', {}).then(function () { return Promise.all([loadStats(), loadChart()]); }).then(function () { show('ok', 'Semua undi carta telah direset.'); }).catch(function (e) { show('err', e.message); });
});
if (session.isIn()) enter();
