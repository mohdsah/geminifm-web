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

function call(path, body) {
  var opt = { headers: { Authorization: 'Bearer ' + (session.token() || '') } };
  if (body !== undefined) { opt.method = 'POST'; opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  return fetch(API + path, opt).catch(function () { throw new Error('Gagal menyambung.'); }).then(function (res) { return res.json().catch(function () { return {}; }).then(function (d) { if (!res.ok) throw new Error(d.error || 'Ralat ' + res.status); return d; }); });
}
function show(kind, t) { clear($('#msg')).append(note(kind, t)); }
function lk(u) { return u ? h('a', { class: 'lk', href: u, target: '_blank', rel: 'noopener noreferrer' }, u) : null; }
var ROLE = 'admin';
function card(kind, it, lines, pending) {
  function act(a) { call('/admin/review', { kind: kind, id: it.id, action: a }).then(function () { return loadAll(); }).then(function () { show('ok', 'Selesai.'); }).catch(function (e) { show('err', e.message); }); }
  function pay(a) { call('/admin/pay', { kind: kind, id: it.id, action: a }).then(function () { return loadAll(); }).then(function () { show('ok', 'Selesai.'); }).catch(function (e) { show('err', e.message); }); }
  var row = h('div', { class: 'acts' });
  var plabel = { unpaid: 'Belum bayar', submitted: 'Menunggu pengesahan', paid: 'Dibayar' };
  if (pending) {
    lines = lines.concat([h('div', { class: 'meta' }, 'Kandungan: ' + (it.status === 'approved' ? 'Lulus' : 'Menunggu') + ' · Bayaran: ' + (plabel[it.pay] || it.pay) + ' · ' + it.plan_days + ' hari · ' + it.price + (it.pay_ref ? ' · Rujukan: ' + it.pay_ref : ''))]);
    if (it.status === 'pending') row.append(h('button', { class: 'btn sm', type: 'button', onclick: function () { act('approve'); } }, 'Lulus kandungan'), h('button', { class: 'btn ghost sm', type: 'button', onclick: function () { act('reject'); } }, 'Tolak'));
    if (ROLE === 'admin' && it.pay !== 'paid') row.append(h('button', { class: 'btn sm', type: 'button', onclick: function () { pay('confirm'); } }, 'Sahkan bayaran'));
    if (ROLE === 'admin' && it.pay === 'paid') row.append(h('button', { class: 'btn ghost sm', type: 'button', onclick: function () { pay('unpay'); } }, 'Batal bayaran'));
  }
  row.append(h('button', { class: 'btn danger sm', type: 'button', onclick: function () { if (confirm('Padam kekal?')) act('delete'); } }, 'Padam'));
  return h('div', { class: 'card' }, lines, row);
}
function loadStats() {
  return call('/admin/stats').then(function (d) {
    var box = clear($('#stats'));
    [['Pengguna', d.users], ['Disekat', d.blocked], ['Undi minggu ini', d.votesWeek], ['Lagu menunggu', d.pendingPromos], ['Iklan menunggu', d.pendingAds], ['Bayaran menunggu', d.pendingPayments], ['Muat naik 24j', d.uploadsToday]].forEach(function (x) {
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
      function role(action) { call('/admin/user', { id: u.id, action: action }).then(function () { return loadUsers(); }).catch(function (e) { show('err', e.message); }); }
      if (u.admin) row.append(h('span', { class: 'badge approved' }, 'Admin'));
      else if (ROLE === 'admin') row.append(h('button', { class: 'btn ghost sm', type: 'button', onclick: function () { role(u.dj ? 'remove_dj' : 'make_dj'); } }, u.dj ? 'Buang DJ' : 'Lantik DJ'),
        h('button', { class: 'btn ghost sm', type: 'button', onclick: function () { role(u.mod ? 'remove_mod' : 'make_mod'); } }, u.mod ? 'Buang Moderator' : 'Lantik Moderator'));
      if (!u.admin && (ROLE === 'admin' || (!u.mod && !u.dj))) row.append(h('button', { class: u.blocked ? 'btn sm' : 'btn danger sm', type: 'button', onclick: function () {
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
        ROLE !== 'admin' ? null : h('div', { class: 'acts' }, h('button', { class: 'btn danger sm', type: 'button', onclick: function () { if (confirm('Buang lagu ini dan undiannya?')) call('/admin/chart-remove', { id: it.id }).then(function () { return Promise.all([loadChart(), loadStats()]); }).catch(function (e) { show('err', e.message); }); } }, 'Buang'))));
    });
  });
}
function fmtUp(sec) { var d = Math.floor(sec / 86400), hh = Math.floor(sec % 86400 / 3600), mm = Math.floor(sec % 3600 / 60); return (d ? d + 'h ' : '') + hh + 'j ' + mm + 'm'; }
function stat(v, l) { return h('div', { class: 'stat' }, h('b', {}, v), h('span', {}, l)); }
function loadServer() {
  var box = $('#srv');
  return call('/admin/server/status').then(function (d) {
    clear(box);
    var s = d.system || {}, x = d.stream;
    box.append(h('div', { class: 'stats' }, stat(d.service === 'active' ? 'Hidup' : (d.service || '?'), 'Shoutcast'), stat(x && x.live ? 'Disambung' : 'Tiada DJ', 'Sumber siaran'), stat(x ? x.listeners : 0, 'Pendengar'),
      stat(x ? x.peak : 0, 'Puncak pendengar'), stat(s.memFreeMb != null ? s.memFreeMb + ' / ' + s.memTotalMb + ' MB' : '–', 'RAM bebas'), stat(s.diskFreeGb != null ? s.diskFreeGb + ' GB' : '–', 'Cakera bebas'),
      stat(s.load ? s.load[0].toFixed(2) : '–', 'Beban CPU'), stat(s.uptimeSec != null ? fmtUp(s.uptimeSec) : '–', 'VPS hidup')));
    var lst = h('div', { class: 'meta' }, 'Klik "Lihat pendengar" untuk senarai.');
    box.append(h('div', { class: 'card', style: 'margin-top:12px' }, h('h3', {}, 'Strim · ' + (x ? x.listeners : 0) + ' pendengar'),
      h('div', { class: 'meta' }, (x && x.title ? x.title : 'Tiada tajuk') + (x && x.bitrate ? ' · ' + x.bitrate + ' kbps' : '') + (x && x.name ? ' · ' + x.name : '')),
      h('div', { class: 'acts' },
        h('button', { class: 'btn ghost sm', type: 'button', onclick: function () { loadListeners(lst); } }, 'Lihat pendengar'),
        h('button', { class: 'btn danger sm', type: 'button', onclick: function () { if (confirm('Putuskan sumber siaran (DJ)? Siaran terhenti sehingga DJ menyambung semula.')) call('/admin/server/kill-source', {}).then(function () { show('ok', 'Sumber diputuskan.'); return loadServer(); }).catch(function (e) { show('err', e.message); }); } }, 'Putuskan sumber')), lst));
  }).catch(function (e) { clear(box).append(note(e.message.indexOf('belum disambung') >= 0 ? 'ok' : 'err', e.message)); });
}
function loadListeners(into) {
  clear(into).append('Memuatkan…');
  call('/admin/server/listeners').then(function (d) {
    clear(into);
    if (!d.items.length) { into.append('Tiada pendengar.'); return; }
    d.items.forEach(function (l) {
      into.append(h('div', { class: 'acts', style: 'margin:6px 0' }, h('span', {}, l.ip + ' · ' + Math.round(l.seconds / 60) + ' min · ' + (l.agent || '')),
        h('button', { class: 'btn danger sm', type: 'button', onclick: function () { call('/admin/server/kick', { ip: l.ip }).then(function () { loadListeners(into); }).catch(function (e) { show('err', e.message); }); } }, 'Tendang')));
    });
  }).catch(function (e) { clear(into).append(e.message); });
}
$('#srvRefresh').addEventListener('click', function () { loadServer(); });
$('#srvRestart').addEventListener('click', function () {
  if (!confirm('Mulakan semula Shoutcast? Semua pendengar dan DJ akan terputus seketika.')) return;
  call('/admin/server/restart', {}).then(function () { show('ok', 'Shoutcast dimulakan semula.'); setTimeout(loadServer, 2500); }).catch(function (e) { show('err', e.message); });
});
$('#srvLogs').addEventListener('click', function () {
  var pre = $('#srvLog');
  if (!pre.hidden) { pre.hidden = true; return; }
  call('/admin/server/logs').then(function (d) { pre.textContent = (d.lines || []).join('\n') || 'Log kosong.'; pre.hidden = false; }).catch(function (e) { show('err', e.message); });
});
setInterval(function () { if (ROLE === 'admin' && !document.hidden && !$('#panel').hidden) loadServer(); }, 20000);
function loadAll() { var j = [loadStats(), loadChart()]; if (ROLE !== 'dj') j.push(loadQueue(), loadUsers()); return Promise.all(j); }
$('#cadd').addEventListener('click', function () {
  call('/admin/chart-add', { title: $('#ct').value, artist: $('#ca').value, link: $('#cl').value.trim(), cover: $('#cc').value.trim() })
    .then(function () { ['#ct', '#ca', '#cl', '#cc'].forEach(function (k) { $(k).value = ''; }); show('ok', 'Lagu ditambah.'); return loadChart(); })
    .catch(function (e) { show('err', e.message); });
});
function loadSettings() {
  return getSettings().then(function (st) {
    function lines(a) { return a.map(function (p) { return p.days + ':' + p.price; }).join('\n'); }
    $('#sad').value = lines(st.plans.ad); $('#spr').value = lines(st.plans.promo); $('#sbank').value = st.bank || '';
    $('#sdu').value = st.download.url || ''; $('#sdv').value = st.download.version || ''; $('#sdn').value = st.download.notes || '';
  });
}
function parsePlans(t) { return t.split('\n').map(function (l) { return l.trim(); }).filter(Boolean).map(function (l) { var p = l.split(':'); return { days: parseInt(p[0], 10), price: parseFloat(p[1]) }; }); }
$('#ssave').addEventListener('click', function () {
  call('/admin/settings', { plans: { ad: parsePlans($('#sad').value), promo: parsePlans($('#spr').value) }, bank: $('#sbank').value, download: { url: $('#sdu').value.trim(), version: $('#sdv').value, notes: $('#sdn').value } })
    .then(function () { _st = null; show('ok', 'Tetapan disimpan.'); }).catch(function (e) { show('err', e.message); });
});
function enter() {
  return call('/admin/me').then(function (m) {
    ROLE = m.role;
    $('#prole').textContent = m.role === 'admin' ? 'ADMIN' : m.role === 'mod' ? 'MODERATOR' : 'DJ';
    Array.prototype.forEach.call(document.querySelectorAll('[data-role]'), function (el) { el.hidden = el.getAttribute('data-role').split(' ').indexOf(ROLE) < 0; });
    $('#djnote').hidden = ROLE !== 'dj';
    var jobs = [loadStats(), loadChart()];
    if (ROLE !== 'dj') jobs.push(loadQueue(), loadUsers());
    if (ROLE === 'admin') { jobs.push(loadSettings()); loadServer(); }
    return Promise.all(jobs);
  }).then(function () { $('#login').hidden = true; $('#panel').hidden = false; })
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
