/* Cascade Staff 3.11.2: Staff QR codes (#staffqr, #staffqr/<user>), owner and admin only (global QC_StaffQr). Board H4HfiwjnVrEVaDx5qHB9ow page 2, approved Dec 24.
   The people are the registered accounts (staff_names_v2). A person's saved pay QR is read for the open screen only (staff_payout_details_v1, the server checks
   owner or admin again), drawn on this phone, and dropped when the screen closes. Adding or replacing one saves through save_staff_details_v1, as the Admin dashboard
   does; the server queues the notice about a changed QR. This screen sends no money and records none. */
(function () {
  'use strict';
  var W = typeof window !== 'undefined' ? window : {}, S = null, CALL_MS = 20000;
  var ROLES = { cleaner: 'Cleaner', supplies: 'Supplies', laundry: 'Supplies', maintenance: 'Maintenance', inspector: 'Inspector', finance: 'Finance', admin: 'Admin' };
  var ORDER = ['cleaner', 'supplies', 'laundry', 'maintenance', 'inspector', 'finance', 'admin'];
  // The first eight letters of the bank code inside a QR Ph payload. A code that is not here leaves the bank name for the person to type.
  var BANKS = { GXCHPHM2: 'GCash', LAUIPHM2: 'MariBank', BOPIPHMM: 'BPI', BNORPHMM: 'BDO', MBTCPHMM: 'Metrobank', UBPHPHMM: 'UnionBank', TLBPPHMM: 'Landbank', RCBCPHMM: 'RCBC', PNBMPHMM: 'PNB', SETCPHMM: 'Security Bank', CHBKPHMM: 'Chinabank' };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function icon(n, c) { return W.ICON ? W.ICON(n, c || '') : ''; }
  function isMgr(r) { return r === 'owner' || r === 'admin'; }
  function first(n) { return String(n || '').trim().split(/\s+/)[0] || 'this person'; }
  function inits(n) { var w = String(n || '').trim().split(/\s+/).filter(Boolean); return ((w[0] || '?').charAt(0) + (w.length > 1 ? w[w.length - 1].charAt(0) : '')).toUpperCase(); }
  function peso(a) { return '\u20b1' + Number(a).toLocaleString('en-PH', { minimumFractionDigits: Number(a) % 1 ? 2 : 0, maximumFractionDigits: 2 }); }
  function roleOf(r) { return ROLES[r] || 'Staff'; }

  // ---- pure parts
  function people(d) { // everyone registered but the owner, by role, then by name
    var l = d && Array.isArray(d.people) ? d.people : [];
    var at = function (r) { var i = ORDER.indexOf(r); return i < 0 ? ORDER.length : i; };
    return l.filter(function (p) { return p && p.user_id && p.role !== 'owner'; }).map(function (p) { return { id: String(p.user_id), role: String(p.role || ''), name: String(p.display_name || '').trim() }; })
      .sort(function (a, b) { return at(a.role) - at(b.role) || a.name.localeCompare(b.name); });
  }
  function info(payload, Q) { // what the code says about itself, or null when it is not a payable QR Ph code
    Q = Q || W.C_QrPh; var s = String(payload || '').trim();
    try {
      if (s.indexOf('000201') !== 0 || !/^[ -~]+$/.test(s) || !/6304[0-9A-F]{4}$/.test(s)) return null; // the server's own rule
      var t = Q.validate(s), acc = t.filter(function (x) { return +x.id >= 26 && +x.id <= 51; })[0]; if (!acc) return null;
      var bic = '', num = '', name = '', amt = '', i = 0, v = acc.value;
      while (i < v.length) { var id = v.substr(i, 2), n = +v.substr(i + 2, 2), x = v.substr(i + 4, n); if (!(n >= 0) || x.length !== n) return null; if (id === '01') bic = x; else if (id !== '00') (x.match(/\d+/g) || []).forEach(function (k) { if (k.length > num.length) num = k; }); i += 4 + n; }
      t.forEach(function (x2) { if (x2.id === '59') name = x2.value.trim(); if (x2.id === '54') amt = x2.value; });
      return { payload: s, bank: BANKS[bic.slice(0, 8).toUpperCase()] || '', bic: bic, name: name, ends: num.length >= 4 ? num.slice(-4) : '', amt: amt };
    } catch (e) { return null; }
  }
  function amountOf(text) { // '' = no amount; null = not an amount
    var s = String(text || '').replace(/[\u20b1,\s]/g, ''); if (!s) return '';
    if (!/^\d{1,6}(\.\d{1,2})?$/.test(s) || !(+s > 0)) return null; return +s;
  }
  function codeFor(payload, amt, Q) { return amt ? (Q || W.C_QrPh).withAmount(payload, amt) : payload; }

  // ---- server
  function rpc(name, args) {
    var c = S && S.o.client;
    return new Promise(function (res) {
      var done = false, t = setTimeout(function () { fin({ error: { message: 'timeout' } }); }, CALL_MS);
      function fin(r) { if (done) return; done = true; clearTimeout(t); res(r || { error: { message: 'empty' } }); }
      try { if (!c || typeof c.rpc !== 'function') return fin({ error: { message: 'offline' } }); Promise.resolve(c.rpc(name, args)).then(fin, function (e) { fin({ error: e || { message: 'failed' } }); }); } catch (e) { fin({ error: e }); }
    });
  }
  function load() {
    var me = S; S.err = ''; S.people = null; draw();
    return rpc('staff_names_v2', {}).then(function (r) {
      if (S !== me) return;
      if (r.error || !r.data) { S.err = 'load'; return draw(); }
      S.people = people(r.data); S.det = {};
      if (S.id) { S.who = S.people.filter(function (p) { return p.id === S.id; })[0] || null; if (S.who && S.o.setTitle) S.o.setTitle(S.who.name || roleOf(S.who.role)); if (!S.who) return draw(); draw(); return one(S.id, true); }
      draw(); return Promise.all(S.people.map(function (p) { return one(p.id, false); }));
    });
  }
  function one(id, keep) { // the list keeps the bank name only; the code itself stays with the one open person
    var me = S;
    return rpc('staff_payout_details_v1', { p_user_id: id }).then(function (r) {
      if (S !== me) return;
      if (r.error || !r.data) S.det[id] = { fail: true };
      else { S.det[id] = { has: !!r.data.has_qr, label: String(r.data.payout_bank_label || '') }; if (keep) S.pay = r.data.has_qr ? String(r.data.qr_payload || '') : ''; }
      draw();
    });
  }

  // ---- drawing
  function errHtml(t) { return '<p class="errbox" role="alert">' + icon('alert') + '<span>' + esc(t) + '</span></p><button class="btn btn-secondary btn-block" type="button" data-act="qc-again">Try again</button>'; }
  function skel(h) { return '<div class="skel" style="height:' + h + 'px"></div>'; }
  function listHtml() {
    if (!S.people.length) return '<p class="sub">No staff accounts yet.</p>';
    return '<nav class="card glass list" aria-label="Staff">' + S.people.map(function (p) {
      var d = S.det[p.id], sub = !d ? 'Checking' : d.fail ? 'Could not check' : d.has ? d.label || 'QR saved' : 'No QR yet';
      return '<a class="rowi" href="#staffqr/' + esc(encodeURIComponent(p.id)) + '"><span class="QC_av" aria-hidden="true">' + esc(inits(p.name || roleOf(p.role))) + '</span><span class="mid"><span class="t">' + esc(p.name || 'No name yet') + '</span><span class="s">' + esc(roleOf(p.role) + ' \u00b7 ' + sub) + '</span></span>' +
        (d && !d.fail ? '<span class="QC_go' + (d.has ? '' : ' QC_add') + '">' + (d.has ? 'Show QR' : 'Add') + '</span>' : '') + '<span class="chev">' + icon('chev') + '</span></a>';
    }).join('') + '</nav>';
  }
  function toHtml(bank, i) { return '<div class="QC_to"><b>' + esc(bank || i.bank || 'Bank QR') + '</b><span class="num">' + esc([i.name, i.ends ? 'ends ' + i.ends : ''].filter(Boolean).join(' \u00b7 ')) + '</span></div>'; }
  function qrHtml(payload, amt, who) { try { return W.C_QR.svg(W.C_QR.matrix(codeFor(payload, amt)), { label: 'QR code to pay ' + who }); } catch (e) { return ''; } }
  function pickBtn(cls, words) {
    if (S.cam === null) return '';
    if (!S.cam) return '<p class="sub QC_no">This phone cannot read a QR from a photo. Use the Staff page of the Admin dashboard.</p><a class="btn btn-secondary btn-block" href="#door/dashboard/staff">Open the Staff page</a>';
    return '<button class="btn ' + cls + ' btn-block" type="button" data-act="qc-pick"' + (S.busy ? ' disabled' : '') + '>' + (cls === 'btn-primary' ? icon('image', 's16') : '') + esc(words) + '</button>';
  }
  function amtLine() { var a = amountOf(S.amt); if (a === '') a = +(info(S.pay) || {}).amt || ''; return a === null ? 'Type an amount like 500' : a ? peso(a) + ' is in this code' : 'No amount in this code'; }
  function msgHtml() { return S.msg ? '<p class="errbox" role="alert">' + icon('alert') + '<span>' + esc(S.msg) + '</span></p>' : ''; }
  function newHtml() { // a code just read from a photo, before it is saved
    var n = S.fresh, who = first(S.who.name);
    return '<section class="card glass QC_card"><p class="QC_in">Is this ' + esc(who) + '\u2019s code?</p>' + toHtml(S.bank.trim(), n) + '<div class="QC_fr">' + qrHtml(n.payload, '', who) + '</div></section>' +
      '<div class="field"><label for="QC_bank">Bank or wallet name</label><div class="input"><input id="QC_bank" type="text" maxlength="40" autocomplete="off" value="' + esc(S.bank) + '"></div></div>' + msgHtml() +
      '<button class="btn btn-primary btn-block" type="button" data-act="qc-save"' + (S.busy ? ' disabled' : '') + '>' + (S.busy ? 'Saving' : 'Save for ' + esc(who)) + '</button><button class="btn btn-ghost btn-block" type="button" data-act="qc-drop"' + (S.busy ? ' disabled' : '') + '>Cancel</button>';
  }
  function oneHtml() {
    if (!S.who) return '<p class="sub">This account is no longer on the staff list.</p>';
    if (S.fresh) return newHtml();
    var d = S.det[S.id]; if (!d) return skel(360); if (d.fail) return errHtml('The saved QR could not be read. Check the connection.');
    if (!d.has) return '<section class="card glass QC_none"><span class="QC_ph" aria-hidden="true">' + icon('image', 's24') + '</span><b>No QR yet</b>' + msgHtml() + pickBtn('btn-primary', S.busy ? 'Reading the photo' : 'Add from a photo') + '</section>';
    var i = info(S.pay), a = amountOf(S.amt);
    if (!i) return '<p class="errbox" role="alert">' + icon('alert') + '<span>The saved code does not check out. Add it again before you pay.</span></p>' + msgHtml() + pickBtn('btn-primary', 'Add from a photo');
    return '<section class="card glass QC_card">' + toHtml(d.label, i) + '<div class="QC_fr" id="QC_fr">' + qrHtml(S.pay, a || '', first(S.who.name)) + '</div><p class="QC_in num" id="QC_in" role="status">' + esc(amtLine()) + '</p></section>' +
      '<div class="field"><label for="QC_amt">Amount, if you want it in the code</label><div class="input"><span aria-hidden="true">\u20b1</span><input id="QC_amt" type="text" inputmode="decimal" autocomplete="off" maxlength="12" value="' + esc(S.amt) + '"></div></div>' + msgHtml() +
      '<button class="btn btn-primary btn-block" type="button" data-act="qc-photo">' + icon('image', 's16') + 'Save QR to photos</button>' + pickBtn('btn-ghost', S.busy ? 'Reading the photo' : 'Replace this QR');
  }
  function draw() {
    if (!S) return;
    S.el.innerHTML = '<div class="stack QC_root">' + (S.err ? errHtml('The staff list did not load. Check the connection.') : !S.people ? skel(S.id ? 360 : 200) : S.id ? oneHtml() : listHtml()) + '</div><input id="QC_file" type="file" accept="image/*" hidden aria-label="Photo of the QR code" tabindex="-1">';
  }
  function repaint() { // typing an amount redraws the code only, so the box keeps its cursor
    var f = S.el.querySelector('#QC_fr'), l = S.el.querySelector('#QC_in'), a = amountOf(S.amt); if (f) f.innerHTML = qrHtml(S.pay, a || '', first(S.who.name)); if (l) l.textContent = amtLine();
    var b = S.el.querySelector('[data-act="qc-photo"]'); if (b) b.disabled = a === null;
  }

  // ---- acts
  function say(t) { if (S && S.o.toast) S.o.toast(t); }
  function readPhoto(file) {
    if (!file || !S || S.busy) return Promise.resolve(); var me = S; S.busy = true; S.msg = ''; draw();
    return Promise.resolve().then(function () { return W.createImageBitmap(file); }).then(function (bmp) { return new W.BarcodeDetector({ formats: ['qr_code'] }).detect(bmp).then(function (r) { if (bmp.close) bmp.close(); return r; }); })
      .then(function (r) { return r && r[0] ? info(r[0].rawValue) || 'bad' : 'none'; }, function () { return 'none'; }).then(function (n) {
        if (S !== me) return; S.busy = false;
        if (n === 'none') S.msg = 'No QR code was found in that photo. Try a clearer one.';
        else if (n === 'bad') S.msg = 'That is not a bank or wallet QR Ph code, so nothing was saved.';
        else if (n.amt) S.msg = 'That code already has an amount in it. Ask for the plain one, with no amount.';
        else { S.fresh = n; S.bank = n.bank; }
        draw();
      });
  }
  function save() {
    if (!S || S.busy || !S.fresh) return; var me = S, b = S.bank.trim(); if (b && b.length < 2) { S.msg = 'Type at least 2 letters for the bank name.'; return draw(); }
    S.busy = true; S.msg = ''; draw(); var had = S.det[S.id] && S.det[S.id].has;
    return rpc('save_staff_details_v1', { p_user_id: S.id, p_patch: { payout_qrph: S.fresh.payload, payout_bank_label: b || null }, p_expected_version: null, p_reason: had ? 'payout QR replaced in the staff app' : 'payout QR added in the staff app' }).then(function (r) {
      if (S !== me) return; S.busy = false;
      if (r.error) { S.msg = r.error.code === '42501' ? 'Only the owner and admin can change a QR code.' : 'The QR was not saved. Check the connection and try again.'; return draw(); }
      S.pay = S.fresh.payload; S.det[S.id] = { has: true, label: b }; S.fresh = null; S.bank = ''; S.amt = ''; draw(); say('QR saved for ' + first(S.who.name)); if (S.o.haptic) S.o.haptic('ok');
    });
  }
  function apple() { var n = W.navigator || {}; return /iPhone|iPad|iPod/.test(n.userAgent || '') || (/Mac/.test(n.platform || '') && n.maxTouchPoints > 1); }
  function photo() { // an iPhone keeps a picture through its share sheet; Android downloads it, and the gallery shows it
    var a = amountOf(S.amt); if (a === null) return; var cv = W.document.createElement('canvas'), who = first(S.who.name);
    try { W.C_QR.paint(cv, W.C_QR.matrix(codeFor(S.pay, a)), 12, 4); } catch (e) { S.msg = 'The picture could not be made.'; return draw(); }
    cv.toBlob(function (blob) {
      if (!blob) return; var name = 'qr-' + (who.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'staff') + (a ? '-' + a : '') + '.png', nav = W.navigator, file = new W.File([blob], name, { type: 'image/png' });
      if (apple() && nav.canShare && nav.canShare({ files: [file] })) { nav.share({ files: [file] }).catch(function () {}); return; }
      var u = W.URL.createObjectURL(blob), l = W.document.createElement('a'); l.href = u; l.download = name; W.document.body.appendChild(l); l.click(); W.document.body.removeChild(l);
      setTimeout(function () { W.URL.revokeObjectURL(u); }, 10000); say('QR saved. Look in Photos or Downloads.');
    }, 'image/png');
  }
  function onClick(ev) {
    var t = ev.target && ev.target.closest ? ev.target.closest('[data-act]') : null; if (!t || !S) return; var a = t.getAttribute('data-act');
    if (a === 'qc-again') load();
    else if (a === 'qc-pick') { var f = S.el.querySelector('#QC_file'); if (f) f.click(); }
    else if (a === 'qc-save') save();
    else if (a === 'qc-drop') { S.fresh = null; S.msg = ''; draw(); }
    else if (a === 'qc-photo') photo();
  }
  function onInput(ev) { if (!S || !ev.target) return; if (ev.target.id === 'QC_amt') { S.amt = ev.target.value; repaint(); } if (ev.target.id === 'QC_bank') S.bank = ev.target.value; }
  function onChange(ev) { if (S && ev.target && ev.target.id === 'QC_file') return readPhoto(ev.target.files && ev.target.files[0]); }

  function canRead() { // can this phone read a QR from a photo?
    var D = W.BarcodeDetector; if (!D || !W.createImageBitmap) return Promise.resolve(false);
    return Promise.resolve().then(function () { return D.getSupportedFormats ? D.getSupportedFormats() : ['qr_code']; }).then(function (f) { return f.indexOf('qr_code') >= 0; }, function () { return false; });
  }
  function mount(el, o) {
    if (S) unmount(); o = o || {};
    if (!isMgr(o.role)) { el.innerHTML = '<p class="sub" role="status">Not available for your role</p>'; return; } // no call is made
    var id = ''; try { id = decodeURIComponent(String(o.sub || '').split('/')[0]); } catch (e) { /* a broken address opens the list */ }
    var me = S = { el: el, o: o, id: id, who: null, people: null, det: {}, pay: '', fresh: null, bank: '', amt: '', msg: '', err: '', busy: false, cam: null };
    el.addEventListener('click', onClick); el.addEventListener('input', onInput); el.addEventListener('change', onChange);
    if (id) canRead().then(function (y) { if (S === me) { S.cam = y; draw(); } });
    load();
  }
  function unmount() { var T = S; if (!T) return; S = null; try { T.el.removeEventListener('click', onClick); T.el.removeEventListener('input', onInput); T.el.removeEventListener('change', onChange); T.el.innerHTML = ''; } catch (e) { /* gone with the screen */ } }
  var out = { mount: mount, unmount: unmount, reset: unmount, people: people, info: info, amountOf: amountOf, codeFor: codeFor, _state: function () { return S; } };
  if (typeof window !== 'undefined') window.QC_StaffQr = out;
  if (typeof module !== 'undefined' && module.exports) module.exports = out;
})();
