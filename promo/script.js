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

// Muat naik fail terus ke Supabase Storage melalui URL bertanda tangan daripada Worker.
function uploadFile(kind, file) {
  return api('/web/upload', { kind: kind, type: file.type, size: file.size }).then(function (u) {
    var fd = new FormData();
    fd.append('cacheControl', '3600');
    fd.append('', file);
    return fetch(u.uploadUrl, { method: 'PUT', body: fd }).catch(function () { throw new Error('Muat naik gagal. Semak sambungan internet.'); })
      .then(function (r) { if (!r.ok) throw new Error('Muat naik gagal (' + r.status + '). Cuba lagi.'); return u.publicUrl; });
  });
}
function pickFile(accept, maxMb) {
  var inp = h('input', { type: 'file', accept: accept });
  inp.addEventListener('change', function () {
    var f = inp.files && inp.files[0];
    if (f && f.size > maxMb * 1024 * 1024) { toast('Fail terlalu besar (maksimum ' + maxMb + ' MB).'); inp.value = ''; }
  });
  return inp;
}

initHeader();
function tiktokId(u) {
  try { var x = new URL(u); if (/(^|\.)tiktok\.com$/.test(x.hostname)) { var m = x.pathname.match(/\/video\/(\d{8,25})/); if (m) return m[1]; } } catch (e) {}
  return '';
}
var list = $('#list');
list.append(skeletons(3));
api('/web/promos').then(function (d) {
  clear(list);
  if (!d.items.length) { list.append(h('div', { class: 'empty', style: 'grid-column:1/-1' }, 'Belum ada lagu baharu. Hantar lagu anda yang pertama!')); return; }
  d.items.forEach(function (p) {
    var id = ytId(p.link), tt = tiktokId(p.link);
    var media = id
      ? h('iframe', { class: 'embed', src: 'https://www.youtube-nocookie.com/embed/' + id, allow: 'encrypted-media', loading: 'lazy', title: p.title, referrerpolicy: 'no-referrer' })
      : tt ? h('iframe', { class: 'embed tt', src: 'https://www.tiktok.com/embed/v2/' + tt, allow: 'encrypted-media', loading: 'lazy', title: p.title })
      : (p.cover ? h('img', { class: 'cover', src: p.cover, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : h('div', { class: 'ph' }, '🎵'));
    list.append(h('article', { class: 'card pcard' }, media,
      h('div', { class: 'body' }, h('h3', {}, p.title), h('p', { class: 'sub' }, p.artist || ''), p.note ? h('p', {}, p.note) : null,
        p.audio ? h('audio', { controls: '', preload: 'none', src: p.audio }) : null,
        (id || tt || p.audio) ? null : h('div', { class: 'actions' }, h('a', { class: 'btn sm', href: p.link, target: '_blank', rel: 'noopener noreferrer' }, '▶ Dengar / tonton')))));
  });
}).catch(function (e) { clear(list).append(note('err', e.message)); });

function promoForm() {
  var f = { title: h('input', { maxlength: 80 }), artist: h('input', { maxlength: 60 }), link: h('input', { type: 'url', placeholder: 'https://www.tiktok.com/… atau https://youtu.be/…' }), note: h('textarea', { maxlength: 300 }) };
  var cover = pickFile('image/jpeg,image/png,image/webp', 3);
  var plan = planField('promo');
  var out = h('div');
  var btn = h('button', { class: 'btn block', style: 'margin-top:20px', type: 'button' }, 'Hantar untuk kelulusan');
  function status(t) { clear(out).append(note('ok', t)); }
  btn.addEventListener('click', function () {
    btn.disabled = true; clear(out);
    var data = { title: f.title.value, artist: f.artist.value, link: f.link.value.trim(), note: f.note.value, cover: '', plan: plan.value() };
    if (!/^https:\/\//i.test(data.link)) { clear(out).append(note('err', 'Letak pautan lagu bermula dengan https://, contohnya YouTube, TikTok atau Facebook.')); btn.disabled = false; return; }
    var chain = Promise.resolve();
    if (cover.files[0]) chain = chain.then(function () { status('Memuat naik gambar…'); return uploadFile('cover', cover.files[0]).then(function (u) { data.cover = u; }); });
    chain.then(function () { return api('/web/promos', data); })
      .then(function (r) { clear(out).append(note('ok', r.message), payBox({ id: r.id, kind: 'promo', price: r.price, pay: r.pay })); Object.keys(f).forEach(function (k) { f[k].value = ''; }); cover.value = ''; })
      .catch(function (e) { clear(out).append(note('err', e.message)); })
      .then(function () { btn.disabled = false; });
  });
  return h('div', { class: 'card form-card' },
    h('div', { class: 'two' }, h('div', {}, field('Tajuk lagu', f.title, 'f-title')), h('div', {}, field('Artis', f.artist, 'f-artist'))),
    field('Pautan lagu (YouTube, TikTok, Facebook, Instagram, Spotify, SoundCloud…)', f.link, 'f-link'),
    field('Gambar sampul (pilihan, JPG/PNG/WebP, maksimum 3 MB)', cover, 'f-cover'),
    field('Nota ringkas', f.note, 'f-note'), plan.el, btn, out);
}
$('#formBox').append(session.isIn() ? promoForm() : needLogin('Menghantar lagu'));
