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
  save: function (r) { store.set('gm_token', r.token || session.token()); store.set('gm_name', r.user.name); store.set('gm_email', r.user.email); },
  clear: function () { store.del('gm_token'); store.del('gm_name'); store.del('gm_email'); }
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
  if (a) a.textContent = session.isIn() ? '👤 ' + (session.name() || 'Akaun') : 'Log masuk';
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

initHeader();
var week = 'current';
var searchTimer = 0;

function voteBtn(it, voted, canVote) {
  if (!canVote || !session.isIn()) return null;
  var b = h('button', { class: 'btn sm ' + (voted ? 'ghost' : ''), type: 'button' }, voted ? 'Tarik balik' : '👍 Undi');
  b.addEventListener('click', function () {
    b.disabled = true;
    api('/web/vote', { ref: it.ref, remove: voted }).then(load).catch(function (e) { b.disabled = false; toast(e.message); });
  });
  return b;
}

function load() {
  var rows = clear($('#chartRows')), pod = clear($('#podium'));
  rows.append(skeletons(4));
  $('#tabCur').className = 'btn sm' + (week === 'current' ? '' : ' ghost');
  $('#tabPrev').className = 'btn sm' + (week === 'previous' ? '' : ' ghost');
  $('#voteArea').hidden = week !== 'current';
  api('/web/chart?week=' + week).then(function (d) {
    var mine = d.mine || [];
    var canVote = week === 'current';
    var lb = $('#leftBadge');
    lb.hidden = !(session.isIn() && canVote);
    lb.textContent = 'Baki undian anda: ' + (d.votesLeft == null ? 0 : d.votesLeft);
    clear(rows);
    if (!d.items.length) { rows.append(h('li', { class: 'empty' }, 'Belum ada undian. Jadilah yang pertama!')); }
    d.items.forEach(function (it, i) {
      var voted = mine.indexOf(it.ref) >= 0;
      if (i < 3) {
        pod.append(h('div', { class: 'card pod p' + (i + 1) }, h('div', { class: 'n' }, i + 1),
          h('div', { style: 'min-width:0;flex:1' }, h('b', {}, it.title), h('span', {}, it.artist || '')),
          h('div', { class: 'v' }, it.votes + ' undi'), voteBtn(it, voted, canVote)));
      } else {
        rows.append(h('li', { class: 'row' }, h('div', { class: 'rank' }, i + 1),
          h('div', { class: 't' }, h('b', {}, it.title), h('span', {}, it.artist || '')),
          h('div', { class: 'votes' }, it.votes + ' undi'), voteBtn(it, voted, canVote)));
      }
    });
    renderSearch(mine);
  }).catch(function (e) { clear(rows).append(note('err', e.message)); });
}

function renderSearch(mine) {
  var box = $('#searchBox');
  if (!session.isIn()) { clear(box).append(needLogin('Mengundi')); return; }
  if (!$('#q')) {
    clear(box).append(h('input', { id: 'q', type: 'search', placeholder: 'Taip tajuk atau artis…', 'aria-label': 'Cari lagu' }), h('ul', { class: 'rows', id: 'results', style: 'margin-top:12px' }));
    $('#q').addEventListener('input', function () { clearTimeout(searchTimer); searchTimer = setTimeout(function () { runSearch(window.__mine || []); }, 300); });
  }
  window.__mine = mine;
  runSearch(mine);
}
function runSearch(mine) {
  var res = $('#results'); if (!res) return;
  api('/web/songs?q=' + encodeURIComponent($('#q').value.trim())).then(function (r) {
    clear(res);
    if (!r.items.length) res.append(h('li', { class: 'empty' }, 'Tiada lagu dijumpai.'));
    r.items.forEach(function (it) {
      res.append(h('li', { class: 'row' }, h('div', { class: 't' }, h('b', {}, it.title), h('span', {}, (it.artist || '') + (it.kind === 'promo' ? ' · Lagu baru' : ''))),
        voteBtn(it, mine.indexOf(it.ref) >= 0, true)));
    });
  }).catch(function (e) { clear(res).append(note('err', e.message)); });
}

$('#tabCur').addEventListener('click', function () { week = 'current'; load(); });
$('#tabPrev').addEventListener('click', function () { week = 'previous'; load(); });
load();
