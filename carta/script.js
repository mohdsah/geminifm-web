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
var D = null, tick = 0;
function left(ms) {
  var s = Math.max(0, Math.round(ms / 1000)), hh = Math.floor(s / 3600), mm = Math.floor(s % 3600 / 60);
  return hh + ' j ' + (mm < 10 ? '0' : '') + mm + ' min';
}
function days(ms) { var d = Math.floor(ms / 86400000), hh = Math.floor(ms % 86400000 / 3600000); return d + ' hari ' + hh + ' jam'; }
function status() {
  if (!D) return;
  var el = $('#vstate'), now = Date.now();
  if (!session.isIn()) { el.textContent = 'Log masuk untuk mengundi'; }
  else if (D.nextVoteAt > now) { el.textContent = '⏳ Undi seterusnya dalam ' + left(D.nextVoteAt - now); }
  else { el.textContent = '✅ Anda boleh mengundi sekarang'; }
  $('#elim').textContent = '✂️ Penyingkiran seterusnya: ' + days(D.nextElimination - now);
}
function medal(rank) { return rank <= 3 ? h('div', { class: 'rank medal m' + rank, title: 'No. ' + rank }, ['🥇', '🥈', '🥉'][rank - 1]) : h('div', { class: 'rank' }, rank); }
function voteBtn(it) {
  if (!session.isIn()) return h('a', { class: 'btn sm', href: '/akaun/' }, 'Log masuk');
  var b = h('button', { class: 'btn sm', type: 'button' }, '👍 Undi');
  if (D.nextVoteAt > Date.now()) { b.disabled = true; b.className = 'btn sm ghost'; b.textContent = D.myLastSong === it.id ? '✓ Undian anda' : 'Undi'; }
  b.addEventListener('click', function () {
    b.disabled = true;
    api('/web/vote', { song: it.id }).then(function () { toast('Undi direkod. Terima kasih!'); load(); }).catch(function (e) { toast(e.message); load(); });
  });
  return b;
}
function load() {
  var rows = clear($('#chartRows'));
  rows.append(skeletons(5));
  api('/web/chart').then(function (d) {
    D = d; clear(rows);
    if (!d.items.length) rows.append(h('li', { class: 'empty' }, 'Carta belum dikemas kini oleh admin.'));
    d.items.forEach(function (it) {
      var last = d.items.length > 2 && it.rank === d.items.length;
      var cover = it.cover ? h('img', { class: 'cov', src: it.cover, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : null;
      var listen = it.link ? h('a', { class: 'btn ghost sm', href: it.link, target: '_blank', rel: 'noopener noreferrer' }, '▶ Dengar') : null;
      rows.append(h('li', { class: 'row r' + it.rank + (last ? ' low' : '') }, medal(it.rank), cover,
        h('div', { class: 't' }, h('b', {}, it.title), h('span', {}, it.artist || ''), last ? h('span', { class: 'danger-tag' }, 'Paling sedikit undi, terancam') : null),
        h('div', { class: 'ops' }, h('div', { class: 'votes' }, it.votes + ' undi'), listen, voteBtn(it))));
    });
    var g = clear($('#gone'));
    if (!d.eliminated.length) g.append(h('li', { class: 'empty' }, 'Belum ada lagu disingkirkan.'));
    d.eliminated.forEach(function (s) {
      g.append(h('li', { class: 'row' }, h('div', { class: 'rank' }, '✂️'), h('div', { class: 't' }, h('b', {}, s.title), h('span', {}, (s.artist || '') + ' · ' + s.week)), h('div', { class: 'votes' }, s.votes + ' undi')));
    });
    status();
  }).catch(function (e) { clear(rows).append(note('err', e.message)); });
}
setInterval(status, 30000);
load();
