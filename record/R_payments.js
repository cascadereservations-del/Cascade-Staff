/* Cascade Staff 3.4.60, lane R: proof of payment and later payments (record booking phase 2, D-444). Frames P1-P3 and Q1-Q3 of the phase 2 mockup.
   Two things live here: the proof-of-payment field (used by Log a booking and Add payment) and the Payments block of a confirmed direct booking on the calendar day sheet,
   with its Add payment and Remove sheets. A later payment is a booking_payments row, never a second income row (G-P1). The file goes to the edge function staff-payment-proof
   (read: nothing stored; store: after the booking or payment is saved). The photo, what was read from it and the chat thumbnails live in memory only, until the sheet closes:
   no storage, no URL, no log. Owner and admin only (the server checks again). No build step; plain script; every top-level name is inside this closure.
   Reuses R_Record.lib for money, dates and the payment-method rule, read at call time. */
(function () {
  'use strict';

  var FN = 'staff-payment-proof', BUCKET = 'booking-receipts';
  var MAX_BYTES = 10 * 1024 * 1024, TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
  var READ_TIMEOUT_MS = 30000, STORE_TIMEOUT_MS = 60000, RPC_TIMEOUT_MS = 30000;
  var UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
  var UUID_RE = new RegExp('^' + UUID + '$', 'i'), UID_RE = new RegExp('^(?:cascade-direct-|direct:|h-direct-)(' + UUID + ')$', 'i'), PSID_RE = /^\d{5,30}$/; // PSID_RE is the same rule as staff-payment-proof; UID_RE is client-side only (h- is a history row from staff_calendar_history_v1, whose direct id is the booking_inquiries uuid), the server is sent the parsed booking id
  var KINDS = [['stay', '🏠', 'Stay balance'], ['security_deposit', '🔒', 'Deposit']];
  var PAID_BY = [['gcash', 'GCash'], ['bank', 'Bank'], ['cash', 'Cash'], ['other', 'Other']];
  var METHOD_WORDS = { messenger_gcash: 'GCash', gcash_qr: 'GCash', bank: 'Bank', cash: 'Cash', other: 'Other' };
  /* a row without a method (a site booking confirmed from a receipt) says so; it is never called "Other" */
  function rowWhat(r) { return (r.kind === 'security_deposit' ? 'Deposit' : 'Stay') + ' · ' + (METHOD_WORDS[r.method] || (r.method ? 'Other' : 'method not on record')); }
  var DEPOSIT_PHP = 800;        // B100: the refundable security deposit; tracked, never part of Paid
  var OVER_ALLOWED = 1000;      // the same limit as Log a booking (B1)
  var PAY_COLS = 'id,kind,amount,method,reference,received_on,proof_path,voided_at,void_reason,created_at';
  var BOOK_COLS = 'id,guest_id,guest_name,status,channel,checkin_date,checkout_date,total_amount,deposit_amount,property_id';
  // The codes of staff-payment-proof (contract-changes.md, "request and response"). PERMANENT ones offer no Retry; the rest are retried with the same upload key.
  var PERMANENT = ['staff_access_denied', 'booking_not_found', 'booking_not_confirmed', 'no_payment', 'payment_voided', 'proof_exists', 'key_reused', 'invalid_upload_key', 'no_thread', 'file_required', 'invalid_mode', 'invalid_input', 'invalid_state',
    'psid_mismatch', 'invalid_psid', 'payment_not_found', 'authentication_required',
    'invalid_booking_id', 'invalid_payment_id', 'invalid_chat_image_id', 'method_not_allowed', 'invalid_or_expired_session', 'no_proof',
    'file_too_large', 'unsupported_file_type', 'file_content_mismatch', 'invalid_filename'];
  var DROPS_FILE = ['file_too_large', 'unsupported_file_type', 'file_content_mismatch', 'invalid_filename', 'file_required', 'staff_access_denied']; // after a read: this file will never be accepted
  var ERR_WORDS = {
    file_too_large: 'That file is over 10 MB. Send a smaller photo or a screenshot.', unsupported_file_type: 'Only a JPEG, PNG, WebP photo or a PDF.', file_content_mismatch: 'That file is not what its name says. Take the photo again.',
    invalid_filename: 'That file name was not accepted. Take the photo again.', file_required: 'No picture reached the server. Pick it again.',
    staff_access_denied: 'Only the owner and admin can attach a receipt.', invalid_or_expired_session: 'Sign in again.',
    invalid_booking_id: 'That booking could not be read. Close and open it again.', invalid_payment_id: 'That payment could not be read. Close and check the payments list.',
    invalid_chat_image_id: 'That chat picture could not be used. Pick it again.', method_not_allowed: 'This app is out of step with the receipt service. Update the app.',
    booking_not_found: 'That booking was not found.', booking_not_confirmed: 'That booking is not confirmed, so it cannot take a receipt.', no_payment: 'There is no payment on this booking to attach it to.',
    payment_voided: 'That payment was removed, so it cannot take a receipt.', proof_exists: 'This payment already has a different receipt.', key_reused: 'This upload clashed with another picture. Pick the receipt again.',
    too_many_reads: 'Too many receipts were read in the last hour. Try again later.', invalid_upload_key: 'This upload could not be named. Pick the receipt again.',
    no_thread: 'No chat is linked to this guest.', chat_unavailable: 'The chat pictures could not load.', chat_image_unavailable: 'That picture could not be fetched from the chat.',
    upload_failed: 'The upload did not finish.', proof_set_failed: 'The picture was sent but not linked to the payment yet.',
    psid_mismatch: 'That chat belongs to a different guest.', invalid_psid: 'The chat linked to this guest cannot be used.',
    payment_not_found: 'That payment was not found. Close and check the payments list.', authentication_required: 'You are not signed in. Sign in, then attach the receipt.',
    invalid_mode: 'This app is out of step with the receipt service. Update the app.', invalid_input: 'The receipt details were not accepted.', invalid_state: 'This payment cannot take a receipt now.',
    no_proof: 'This payment has no receipt picture to show.', staff_auth_unavailable: 'Sign-in could not be checked just now.',
    sign_failed: 'The receipt picture could not be opened just now.', staff_payment_proof_unavailable: 'The receipt service is not answering just now.' };

  // why a receipt came back unread (the read answer's note)
  var NOTE_WORDS = { pdf: 'A PDF is not read automatically. It can still be attached.', no_vision_key: 'Receipt reading is not set up yet. It can still be attached.',
    ocr_failed: 'The receipt could not be read. It can still be attached.' };

  var clock = function () { return Date.now(); };
  function L() { return window.R_Record.lib; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function trim(s) { return String(s == null ? '' : s).replace(/^\s+|\s+$/g, ''); }
  function isArr(a) { return Object.prototype.toString.call(a) === '[object Array]'; }
  function num(v) { if (v === null || v === undefined || v === '') return null; var n = Number(v); return isFinite(n) ? n : null; } // unknown is null, never 0
  function ic(name) { try { return typeof window !== 'undefined' && typeof window.ICON === 'function' ? window.ICON(name, 's16') : ''; } catch (e) { return ''; } }
  function el(id) { try { return typeof document !== 'undefined' && document.getElementById ? document.getElementById(id) : null; } catch (e) { return null; } }
  function money(n) { return n == null ? '—' : L().fmtMoney(n); }
  function dayLabel(iso) { return iso && L().isoOk(iso) ? (+String(iso).slice(8, 10)) + ' ' + L().rangeCompact(iso, iso).slice(0, 3) : ''; }   // 10 Dec (3.11.0: day before month, as everywhere in the app)
  function shortRef(r) { var s = trim(r); return s.length > 9 ? s.slice(0, 4) + '…' + s.slice(-4) : s; }
  function bookingIdOf(uid) { var m = UID_RE.exec(String(uid || '')); return m ? m[1].toLowerCase() : ''; }
  function newKey(prefix) { return prefix + '-' + L().newKey().slice(3); }

  function timed(start, ms) { // resolves, never throws; a late answer is ignored
    return new Promise(function (resolve) {
      var done = false, t = setTimeout(function () { fin({ timeout: true }); }, ms);
      function fin(r) { if (done) return; done = true; clearTimeout(t); resolve(r); }
      try { Promise.resolve(start()).then(fin, function () { fin({ thrown: true }); }); } catch (e) { fin({ thrown: true }); }
    });
  }

  // ------------------------------------------------------------------------------------------------ the edge function
  function errCode(e) { // supabase-js wraps a non-2xx answer: the body's {error} is on the response in e.context
    var c = e && e.context;
    if (!c || typeof c.json !== 'function') return Promise.resolve('');
    return Promise.resolve().then(function () { return c.json(); }).then(function (j) { return j && typeof j.error === 'string' ? j.error : ''; }, function () { return ''; });
  }
  // Parameters travel in headers; the picture, if there is one, is the raw body with its own Content-Type. From chat there is no body.
  function proofHeaders(mode, ids) {
    var h = { 'x-mode': mode };
    Object.keys(ids || {}).forEach(function (k) { if (ids[k]) h[k] = String(ids[k]); });
    return h;
  }
  function headerName(n) { return String(n || '').replace(/[^ -~]/g, '_'); } // a header takes plain ASCII only; any other character would stop the request on the phone
  function callProof(client, headers, file, ms) { // -> {ok:true, data} | {ok:false, code}
    if (!client || !client.functions || !client.functions.invoke) return Promise.resolve({ ok: false, code: 'network' });
    var opts = { headers: headers };
    if (file) { headers['Content-Type'] = file.mime; opts.body = file.blob; }
    return timed(function () {
      return Promise.resolve(client.functions.invoke(FN, opts)).then(function (r) {
        r = r || {};
        if (r.error) return errCode(r.error).then(function (c) { return { ok: false, code: c || 'network' }; });
        if (!r.data || r.data.ok !== true) return { ok: false, code: (r.data && r.data.error) || 'bad_answer' };
        return { ok: true, data: r.data };
      });
    }, ms).then(function (r) { return r.timeout || r.thrown ? { ok: false, code: 'network' } : r; });
  }
  function errWords(code) { return ERR_WORDS[code] || (code === 'network' ? 'The connection dropped during the upload.' : 'The receipt service did not accept it.'); }

  function checkFile(f) { return window.CSPay.PF_check(f, { types: TYPES, max: MAX_BYTES }); } // v7 streamline: the shared check and its one set of words; the server checks again (magic bytes)
  function readFile(f) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { var s = String(r.result || ''), i = s.indexOf(','); if (i < 0) reject(new Error('unreadable')); else resolve(s.slice(i + 1)); };
      r.onerror = function () { reject(new Error('unreadable')); };
      r.readAsDataURL(f);
    });
  }

  function readFields(d) { // data.read of the function's answer, with every unknown left null
    d = d || {};
    var amount = num(d.amount), date = d.date && L().isoOk(String(d.date)) ? String(d.date) : null;
    return { amount: amount != null && amount > 0 ? amount : null, reference: d.reference ? trim(d.reference) : null, date: date, channel: d.channel ? String(d.channel).slice(0, 40) : null };
  }
  function priorList(d) { return isArr(d && d.prior_use) ? d.prior_use.filter(function (x) { return x && x.booking_id; }) : []; }

  // ------------------------------------------------------------------------------------------------ the proof field (a controller the host sheet owns)
  // ctl = { P, pfx (input ids), attr ('data-ra' | 'data-rp'), client(), demo, propertyId(), psid(), alive(), redraw(), onRead(read), say(msg) }
  function newProof() { return { file: null, state: 'empty', read: null, readFail: '', prior: [], key: '', err: '', chat: null, view: false, up: null, upMsg: '', upCode: '', gen: 0 }; }
  function clearProof(P) { var g = P.gen + 1, n = newProof(); Object.keys(n).forEach(function (k) { P[k] = n[k]; }); P.gen = g; }
  function proofBusy(P) { return P.state === 'reading'; }
  function proofBlocked(P) { return !!P.file && P.prior.length > 0; }
  function sub(P) { return P.chat ? 'chat' : P.view ? 'view' : ''; }
  function dataUrl(f) { return 'data:' + f.mime + ';base64,' + f.b64; }
  function isImage(f) { return !!f && /^image\//.test(f.mime || ''); } // a chat picture has no mime here: the phone never holds the full image
  function ownBooking(ctl) { return String((ctl.bookingId && ctl.bookingId()) || '').toLowerCase(); }
  function chatIds(ctl, imageId) { return { 'x-booking-id': ownBooking(ctl), 'x-psid': ctl.psid(), 'x-chat-image-id': imageId }; }

  // A read answer: {outcome:'read', read:{...}|null, note, prior_use}. This booking's own receipts never count as "used before" (a deposit after the stay can carry the same reference).
  function applyRead(ctl, data) {
    var P = ctl.P, own = ownBooking(ctl);
    P.state = 'ready';
    P.prior = priorList(data).filter(function (x) { return !own || String(x.booking_id).toLowerCase() !== own; });
    if (data.read) { P.read = readFields(data.read); if (ctl.onRead) ctl.onRead(P.read); }
    else P.readFail = NOTE_WORDS[data.note] || 'The receipt was not read. It can still be attached.';
    ctl.redraw(); ctl.say(P.prior.length ? 'This receipt was used before.' : P.readFail || 'Receipt read.');
  }
  function startFile(ctl, file) {
    var P = ctl.P, gen = P.gen + 1; clearProof(P); P.gen = gen;
    if (ctl.onNew) ctl.onNew(); // whatever the last receipt filled in goes with it
    P.file = file; P.key = newKey('rp');
    return gen;
  }
  function accept(ctl, mime, b64, name, blob) {
    var P = ctl.P, gen = startFile(ctl, { mime: mime, b64: b64, name: name || 'receipt', blob: blob }); P.state = 'reading'; ctl.redraw(); ctl.say('Reading the receipt…');
    var p = ctl.demo ? Promise.resolve({ ok: true, data: demoRead(ctl.expect ? ctl.expect() : null) })
      : callProof(ctl.client(), proofHeaders('read', { 'x-booking-id': ownBooking(ctl), 'x-receipt-filename': headerName(P.file.name) }), P.file, READ_TIMEOUT_MS);
    return p.then(function (r) {
      if (!ctl.alive() || P.gen !== gen) return;
      if (r.ok) { applyRead(ctl, r.data); return; }
      P.state = 'ready';
      if (DROPS_FILE.indexOf(r.code) >= 0) { clearProof(P); P.err = errWords(r.code); }
      else P.readFail = r.code === 'network' ? 'The receipt was not read (no connection). It can still be attached.' : r.code === 'too_many_reads' ? errWords(r.code) : 'The receipt was not read. It can still be attached.';
      ctl.redraw(); ctl.say(P.readFail || P.err);
    });
  }
  function onFile(ctl, file) {
    var bad = checkFile(file);
    if (bad) { ctl.P.err = bad; ctl.redraw(); ctl.say(bad); return Promise.resolve(); }
    var gen = ++ctl.P.gen;
    return readFile(file).then(function (b64) { if (ctl.alive() && ctl.P.gen === gen) return accept(ctl, file.type, b64, String(file.name || 'receipt').split(/[\\/]/).pop().slice(0, 120), file); },
      function () { if (ctl.alive() && ctl.P.gen === gen) { ctl.P.err = window.CSPay.PF_WORDS.open; ctl.redraw(); } });
  }
  function chatMs(at) { var ms = Date.parse(String(at || '').replace(/([+-]\d\d)(\d\d)$/, '$1:$2')); return isFinite(ms) ? ms : null; } // Meta writes +0000
  function openChat(ctl) {
    var P = ctl.P, c = P.chat = { state: 'loading', images: [], sel: -1, msg: '' }; ctl.redraw();
    var p = ctl.demo ? Promise.resolve({ ok: true, data: { ok: true, outcome: 'images', images: demoImages() } })
      : callProof(ctl.client(), proofHeaders('chat_list', { 'x-booking-id': ownBooking(ctl), 'x-psid': ctl.psid() }), null, READ_TIMEOUT_MS);
    return p.then(function (r) {
      if (!ctl.alive() || P.chat !== c) return;
      if (!r.ok) { c.state = 'fail'; c.msg = r.code === 'network' || !ERR_WORDS[r.code] ? ERR_WORDS.chat_unavailable : errWords(r.code); c.code = r.code; }
      else { c.state = 'ok'; c.images = (isArr(r.data.images) ? r.data.images : []).filter(function (i) { return i && i.id; }).slice(0, 20)
        .map(function (i) { return { id: String(i.id), at: chatMs(i.at), thumb: /^data:image\//.test(String(i.thumb || '')) ? String(i.thumb) : '' }; }); } // data: only, so no outside host is contacted from the phone
      ctl.redraw();
    });
  }
  // From chat: the server fetches the picture by its id, on read and again on store. No picture bytes come to the phone.
  function useChat(ctl) {
    var P = ctl.P, c = P.chat; if (!c || c.sel < 0 || !c.images[c.sel] || c.state !== 'ok') return Promise.resolve();
    var img = c.images[c.sel]; c.state = 'fetching'; c.msg = ''; ctl.redraw();
    var p = ctl.demo ? Promise.resolve({ ok: true, data: demoRead(ctl.expect ? ctl.expect() : null) })
      : callProof(ctl.client(), proofHeaders('read', chatIds(ctl, img.id)), null, STORE_TIMEOUT_MS);
    return p.then(function (r) {
      if (!ctl.alive() || P.chat !== c) return;
      if (!r.ok) { c.state = 'ok'; c.msg = r.code === 'network' ? 'The picture was not read (no connection). Try again.' : errWords(r.code); ctl.redraw(); ctl.say(c.msg); return; }
      startFile(ctl, { mime: '', name: 'chat-image', chatId: img.id, thumb: img.thumb, when: img.at == null ? 'Chat' : chatWhen(img.at) });
      applyRead(ctl, r.data);
    });
  }
  // The upload runs after the save. The booking or payment stays saved either way: the receipt is evidence, not a condition.
  function store(ctl, bookingId, paymentId) {
    var P = ctl.P; if (!P.file || P.up === 'busy') return Promise.resolve();
    P.up = 'busy'; P.upMsg = ''; P.upCode = ''; P.target = { booking: bookingId, payment: paymentId || null }; ctl.redraw();
    var f = P.file, key = P.key, ids = { 'x-booking-id': bookingId, 'x-payment-id': paymentId || '', 'x-upload-key': key };
    if (f.chatId) { ids['x-chat-image-id'] = f.chatId; ids['x-psid'] = ctl.psid(); } else ids['x-receipt-filename'] = headerName(f.name);
    var p = ctl.demo ? Promise.resolve({ ok: true, data: { ok: true, outcome: 'attached' } }) : callProof(ctl.client(), proofHeaders('store', ids), f.chatId ? null : f, STORE_TIMEOUT_MS);
    return p.then(function (r) {
      if (!ctl.alive() || P.key !== key) { if (!r.ok && ctl.lost) ctl.lost(); return; } // closed while uploading: say it once
      P.up = r.ok ? 'ok' : 'fail'; if (!r.ok) { P.upCode = r.code; P.upMsg = errWords(r.code); }
      if (r.ok && ctl.onStored) ctl.onStored();
      ctl.redraw(); ctl.say(r.ok ? 'Receipt attached.' : 'Receipt not attached.');
    });
  }

  function focusSub(ctl) { var h = el(ctl.pfx + '-h'); try { if (h && h.focus) h.focus(); } catch (e) { /* a courtesy */ } }
  function act(ctl, a, v) { // true = the action was a proof action
    var P = ctl.P;
    if (a === 'pf-camera' || a === 'pf-replace') { var i = el(ctl.pfx + '-file'); if (i && i.click) { try { i.value = ''; } catch (e) { /* ok */ } i.click(); } return true; }
    if (a === 'pf-chat') { openChat(ctl); focusSub(ctl); return true; }
    if (a === 'pf-chat-retry') { openChat(ctl); return true; }
    if (a === 'pf-pick') { if (P.chat && P.chat.state === 'ok' && P.chat.images[+v]) { P.chat.sel = +v; P.chat.msg = ''; ctl.redraw(); } return true; }
    if (a === 'pf-use') { useChat(ctl); return true; }
    if (a === 'pf-back') { P.chat = null; P.view = false; ctl.redraw(); return true; }
    if (a === 'pf-view') { if (isImage(P.file)) { P.view = true; ctl.redraw(); focusSub(ctl); } return true; }
    if (a === 'pf-remove') { clearProof(P); if (ctl.onNew) ctl.onNew(); ctl.redraw(); ctl.say('Receipt removed.'); return true; }
    if (a === 'pf-retry') { if (P.target) store(ctl, P.target.booking, P.target.payment); return true; }
    if (a === 'pf-later') { P.up = 'later'; P.file = null; ctl.redraw(); return true; } // the photo leaves memory
    return false;
  }

  // ---- drawing the field ----
  function thumbHtml(f, cls) {
    if (f && f.chatId) return '<div class="RP_th ' + (cls || '') + '" aria-hidden="true">' + (f.thumb ? '<img alt="" src="' + esc(f.thumb) + '">' : esc(f.when)) + '</div>';
    if (isImage(f)) return '<div class="RP_th ' + (cls || '') + '" aria-hidden="true"><img alt="" src="' + esc(dataUrl(f)) + '"></div>';
    return '<div class="RP_th pdf ' + (cls || '') + '" aria-hidden="true">PDF</div>';
  }
  function btn(ctl, a, label, icon, cls, extra) { return '<button class="btn ' + cls + '" type="button" ' + ctl.attr + '="' + a + '"' + (extra || '') + '>' + (icon ? ic(icon) : '') + label + '</button>'; }
  function matchLine(P, expect) {
    var r = P.read; if (!r) return '';
    if (r.amount == null) return '<span class="RP_warn">No amount found on this image. Check it is the sent receipt.</span>';
    if (!expect || expect.amount == null) return '';
    return Math.abs(r.amount - expect.amount) <= 1 ? '<span class="RP_ok">✓ Matches ' + esc(expect.label) + '</span>' : '<span class="RP_warn">Differs from ' + esc(expect.label) + ' (' + esc(money(expect.amount)) + ')</span>';
  }
  function updateMatch(ctl) { var n = el(ctl.pfx + '-match'); if (n && ctl.expect) n.innerHTML = matchLine(ctl.P, ctl.expect()); }
  function priorBox(P) {
    if (!P.prior.length) return '';
    var x = P.prior[0], when = x.seen_at && isFinite(Date.parse(x.seen_at)) ? dayLabel(L().manilaDay(Date.parse(x.seen_at))) : '';
    var ref = 'DIR ' + String(x.booking_id).slice(0, 8).toUpperCase();
    return '<div class="errbox" role="alert">' + ic('alert') + '<span><b>' + (x.match === 'reference' ? 'That reference was used before' : 'This receipt was used before') + '</b> It is on booking ' + esc(ref + (when ? ' (' + when + ')' : '')) + '. Ask the guest for the receipt of this payment.</span></div>';
  }
  // opts = { optional (word after the label), fromChat, expect: {amount, label}, disabled }
  // V7_TODO_STREAMLINE: Add payment keeps its own proof field (Camera plus From chat, the booking read). Its file check, shrink and words are the shared PF_ ones; move the field onto one shared PF_ field with Mark as Paid when the field is redrawn.
  function fieldHtml(ctl, o) {
    o = o || {};
    var P = ctl.P, off = o.disabled ? ' disabled' : '', h = '<div class="field RP_field" role="group" aria-labelledby="' + ctl.pfx + '-l"><span class="lbl" id="' + ctl.pfx + '-l">Proof of payment' + (o.optional && !P.file ? ' <span class="help RP_opt">optional</span>' : '') + '</span>' +
      '<input type="file" id="' + ctl.pfx + '-file" data-pf-file="' + ctl.pfx + '" accept="' + TYPES.join(',') + '" hidden>';
    if (!P.file) {
      var chat = !!o.fromChat && (!!ctl.demo || PSID_RE.test(ctl.psid())); // a PSID the service would refuse gets no From chat
      h += '<div class="RP_two' + (chat ? '' : ' RP_one') + '">' + btn(ctl, 'pf-camera', 'Camera', 'camera', 'btn-secondary', ' aria-label="Take a photo or pick a file"' + off) + (chat ? btn(ctl, 'pf-chat', 'From chat', 'chat', 'btn-secondary', off) : '') + '</div>' +
        (P.err ? '<span class="err" role="alert">' + ic('alert') + esc(P.err) + '</span>' : '<span class="help">🧾 The receipt is read for the amount and reference.</span>');
    } else {
      var r = P.read, meta = r ? [r.channel, r.reference ? 'ref ' + shortRef(r.reference) : '', r.date ? dayLabel(r.date) : ''].filter(Boolean).join(' · ') : '';
      var lines = P.state === 'reading' ? '<span class="help" role="status">Reading the receipt…</span>' : r ? (r.amount != null ? '<b>' + esc(money(r.amount)) + '</b>' : '') + '<span id="' + ctl.pfx + '-match">' + matchLine(P, o.expect) + '</span>' +(meta ? '<span class="help">' + esc(meta) + '</span>' : '') : '<span class="help">' + esc(P.readFail) + '</span>';
      h += '<div class="RP_proof' + (P.prior.length ? ' RP_used' : '') + '">' + thumbHtml(P.file) + '<div class="RP_meta">' + lines + '</div><div class="RP_x">' +
        (isImage(P.file) ? btn(ctl, 'pf-view', 'View', 'image', 'btn-ghost btn-sm', off) : '') + btn(ctl, 'pf-replace', 'Replace', 'refresh', 'btn-ghost btn-sm', off) +
        btn(ctl, 'pf-remove', '', 'close', 'btn-ghost btn-sm RP_rm', ' aria-label="Remove the receipt"' + off) + '</div></div>' + priorBox(P);
    }
    return h + '</div>';
  }
  function subHtml(ctl, name) { // the pick-from-chat and view screens replace the sheet's content (mockup P2a)
    var P = ctl.P;
    var head = function (t) { return '<div class="F_sheethead"><h2 class="ttl" id="' + ctl.pfx + '-h" tabindex="-1">' + t + '</h2>' + btn(ctl, 'pf-back', '', 'close', 'btn-secondary btn-sm RB_icb', ' aria-label="Back"') + '</div>'; };
    if (sub(P) === 'view') return head('The receipt') + '<div class="RP_view"><img alt="The receipt" src="' + esc(dataUrl(P.file)) + '"></div><button class="btn btn-secondary btn-block" type="button" ' + ctl.attr + '="pf-back">Back</button>';
    var c = P.chat, h = head('Pick the receipt'), who = name ? ' ' + name : ' the guest';
    if (c.state === 'loading') return h + '<p class="help" role="status">Loading the pictures from the chat…</p>';
    if (c.state === 'fail') return h + '<div class="errbox" role="alert">' + ic('alert') + '<span>' + esc(c.msg) + '</span></div><div class="RB_cta">' + (PERMANENT.indexOf(c.code) >= 0 ? '' : btn(ctl, 'pf-chat-retry', 'Try again', 'refresh', 'btn-primary')) + btn(ctl, 'pf-back', 'Back', '', 'btn-secondary') + '</div>';
    if (!c.images.length) return h + '<p class="help" role="status">No pictures from' + esc(who) + ' in the chat yet.</p><button class="btn btn-secondary btn-block" type="button" ' + ctl.attr + '="pf-back">Back</button>';
    h += '<p class="help RP_picksub">Images' + esc(who) + ' sent in the chat · newest first</p><div class="RP_pick">' + c.images.map(function (img, i) {
      var t = img.at == null ? 'time unknown' : chatWhen(img.at);
      return '<button type="button" ' + ctl.attr + '="pf-pick" data-v="' + i + '" aria-pressed="' + (c.sel === i) + '" aria-label="' + esc('Image sent ' + t) + '">' + (img.thumb ? '<img alt="" src="' + esc(img.thumb) + '">' : '') + '<span>' + esc(t) + '</span></button>';
    }).join('') + '</div><p class="help">An ID photo goes to Add guest IDs, not here.</p>' + (c.msg ? '<span class="err" role="alert">' + ic('alert') + esc(c.msg) + '</span>' : '');
    return h + '<div class="RB_cta">' + btn(ctl, 'pf-use', c.state === 'fetching' ? 'Fetching…' : 'Use this', 'check', 'btn-primary', c.sel < 0 || c.state === 'fetching' ? ' disabled' : '') + btn(ctl, 'pf-back', 'Back', '', 'btn-secondary') + '</div>';
  }
  function chatWhen(ms) {
    var day = L().manilaDay(ms), today = L().manilaDay(clock()), t = new Date(ms + 8 * 3600000), h = t.getUTCHours(), h12 = h % 12 || 12;
    var hm = h12 + ':' + (t.getUTCMinutes() < 10 ? '0' : '') + t.getUTCMinutes();
    return (day === today ? 'Today' : day === L().addDays(today, -1) ? 'Yesterday' : dayLabel(day)) + ' ' + hm; // the time tells two pictures apart when there is no preview
  }
  function resultHtml(ctl) { // after the save: the upload's state (mockup P3)
    var P = ctl.P;
    if (P.up === 'busy') return '<p class="help" role="status">Attaching the receipt…</p>';
    if (P.up === 'ok') { var r = P.read, bits = [r && r.amount != null ? money(r.amount) : '', r && r.channel ? r.channel : ''].filter(Boolean).join(' · '); return '<div class="okbox" role="status">' + ic('check') + '<span><b>Receipt attached</b> ' + esc(bits) + '</span></div>'; }
    if (P.up === 'fail') {
      var again = PERMANENT.indexOf(P.upCode) < 0 && !!P.target;
      return '<div class="RB_stale" role="alert">' + ic('alert') + '<span><b>Receipt not attached</b> It is saved without the receipt. ' + esc(P.upMsg) + '</span></div>' +
        '<div class="RP_two' + (again ? '' : ' RP_one') + '">' + (again ? btn(ctl, 'pf-retry', 'Retry', 'refresh', 'btn-primary btn-sm') : '') + btn(ctl, 'pf-later', 'Later', '', 'btn-ghost btn-sm') + '</div>';
    }
    if (P.up === 'later') return '<p class="help" role="status">The receipt was not attached.</p>';
    return '';
  }

  // ------------------------------------------------------------------------------------------------ the ID photo control (M8, mockup frames L4 to L7)
  // One small control for two screens (the Payments block and the Log a booking result). The photo goes to staff-guest-details as add_id for this booking's own guest: no model read, no 'extract'.
  // idc = { I (newId), pfx (data-idf), attrs (extra input attributes), demo, client(), bookingId(), alive(), redraw(), say(msg), href(), onStored() }
  var GD_FN = 'staff-guest-details', ID_TIMEOUT_MS = 60000;
  var ID_WORDS = { bad_image: 'Not saved. Use a JPG, PNG or WebP under 4 MB.', image_too_large: 'Not saved. Use a JPG, PNG or WebP under 4 MB.', denied: 'Not saved. You do not have permission.',
    upload_failed: 'Not saved. The upload did not finish. Try again.', network: 'No connection. ID photo not saved.' };
  function newId() { return { st: 'idle', code: '', gen: 0 }; } // st: idle | busy | ok | fail | link (the server has no add_id yet: today's link)
  function idWords(code) { return ID_WORDS[code] || 'Not saved. Try again in a moment.'; }
  function defaultShrink(file) { return window.CSPay.PF_shrink(file, { white: true, quality: 0.85, as: 'base64' }); } // v7 streamline: the shared shrink (the re-encode also drops location data; 1600 px on the long side)
  var shrink = defaultShrink;
  function idHttpErr(e) { // supabase-js wraps a non-2xx answer; its response is in e.context
    var c = e && e.context;
    if (c && typeof c.status === 'number') { var st = c.status; return Promise.resolve(typeof c.json === 'function' ? c.json() : null).then(function (j) { return { status: st, j: j || {} }; }, function () { return { status: st, j: {} }; }); }
    return { status: 0, j: {} };
  }
  function addIdCall(client, bookingId, im) { // -> { status, j }; status 0 = no answer
    if (!client || !client.functions || typeof client.functions.invoke !== 'function') return Promise.resolve({ status: 0, j: {} });
    var body = { action: 'add_id', uid: 'direct:' + bookingId, target: 'own', image: { base64: im.base64, mime: im.mime } }, p;
    try { p = Promise.resolve(client.functions.invoke(GD_FN, { body: body })).then(function (r) { return r && r.error ? idHttpErr(r.error) : { status: 200, j: (r && r.data) || {} }; }, idHttpErr); } catch (e) { p = Promise.resolve({ status: 0, j: {} }); }
    return timed(function () { return p; }, ID_TIMEOUT_MS).then(function (r) { return r.timeout ? { status: 0, j: {} } : r; });
  }
  function idOutcome(o) { // -> { ok:true } | { code }
    var j = o.j || {}, saved = isArr(j.saved) ? j.saved : [], photo = saved.filter(function (x) { return x && x.what === 'id_photo'; })[0];
    if (o.status === 200 || o.status === 207) return (photo ? photo.ok === true : j.ok === true) ? { ok: true } : { code: (photo && photo.reason) || (typeof j.error === 'string' && j.error) || 'save_failed' };
    if (j.error === 'bad_action') return { code: 'bad_action' };
    if (o.status === 0) return { code: 'network' };
    if (o.status === 413) return { code: 'image_too_large' };
    if (o.status === 401 || o.status === 403) return { code: 'denied' };
    return { code: typeof j.error === 'string' && j.error ? j.error : 'save_failed' };
  }
  function idFile(idc, file) { // one add_id call per photo; a late answer after the screen closed is dropped
    var I = idc.I; if (!file || I.st === 'busy') return Promise.resolve();
    if (!idc.demo && window.CS && window.CS.settlePhoto) window.CS.settlePhoto({ uid: 'direct:' + idc.bookingId(), target: 'own' });
    var gen = ++I.gen; I.st = 'busy'; I.code = ''; idc.redraw(); idc.say('Saving the ID photo…');
    var p = idc.demo ? Promise.resolve({ ok: true })
      : shrink(file).then(function (im) { return !idc.alive() || I.gen !== gen ? null : addIdCall(idc.client(), idc.bookingId(), im).then(idOutcome); }, function () { return { code: 'bad_image' }; });
    return p.then(function (r) {
      if (!r || !idc.alive() || I.gen !== gen) return;
      if (r.ok) { I.st = 'ok'; if (idc.onStored) idc.onStored(); } else if (r.code === 'bad_action') I.st = 'link'; else { I.st = 'fail'; I.code = r.code; }
      idc.redraw(); idc.say(r.ok ? 'ID on file.' : r.code === 'bad_action' ? '' : idWords(r.code));
    });
  }
  function idErr(idc) { var I = idc.I; return I.st === 'fail' ? '<div class="errbox" role="alert">' + ic(I.code === 'network' ? 'wifioff' : 'alert') + '<span>' + esc(idWords(I.code)) + '</span></div>' : ''; }
  function idPill() { return '<p class="RP_idline" role="status"><span class="pill p-ok">' + ic('check') + 'ID on file</span></p>'; }
  // opts = { sm (small button, the result screen), block (full width, the Payments block) }; the same slot holds the button, the busy state, the pill and the link
  function idCtl(idc, o) {
    o = o || {}; var I = idc.I, cls = 'btn btn-secondary' + (o.sm ? ' btn-sm' : '') + (o.block ? ' btn-block' : '');
    if (I.st === 'ok') return idPill();
    if (I.st === 'link') return '<a class="' + cls + '" href="' + esc(idc.href()) + '">' + ic('idcard') + 'Add guest IDs</a>';
    if (I.st === 'busy') return '<button class="' + cls + '" type="button" aria-busy="true" disabled>' + ic('refresh') + 'Saving ID photo…</button>';
    var again = I.st === 'fail';
    return '<label class="' + cls + ' RP_idp">' + ic(again ? 'refresh' : 'camera') + (again ? 'Try again' : 'Add ID photo') + '<input class="sr" type="file" accept="image/*" data-idf="' + idc.pfx + '"' + (idc.attrs || '') + '></label>';
  }
  function idHtml(idc, o) { return idErr(idc) + idCtl(idc, o); }

  // ------------------------------------------------------------------------------------------------ payments of one confirmed booking
  function payModel(b, rows) { // Paid is what the server holds on the booking (booking_inquiries.deposit_amount); unknown stays null (ML-05)
    var total = num(b && b.total_amount), paid = num(b && b.deposit_amount), list = isArr(rows) ? rows : [];
    var live = list.filter(function (r) { return !r.voided_at; }), staySum = 0;
    live.forEach(function (r) { if (r.kind === 'stay') staySum += num(r.amount) || 0; });
    var unlisted = paid != null && paid - staySum > 0.005 ? Math.round((paid - staySum) * 100) / 100 : 0; // money paid when it was booked that has no payment row yet
    var owed = total != null && paid != null ? Math.max(0, Math.round((total - paid) * 100) / 100) : null;
    return { total: total, paid: paid, owed: owed, unlisted: unlisted, rows: list, deposit: live.filter(function (r) { return r.kind === 'security_deposit'; }),
      credit: num(b && b.credit), depositHeld: num(b && b.deposit_held) }; // 3.4.72: null until the server sends the new totals keys; then Credit and the held deposit show, and nothing else changes
  }
  // 3.4.72: money over what is owed goes to the deposit when none is on record: [{kind, amount}] in the order they are saved; one part when nothing is split.
  function payParts(f, m) {
    var a = L().parseMoney(f.amount), one = [{ kind: f.kind, amount: a }];
    if (f.kind !== 'stay' || a == null || a <= 0 || m.owed == null || m.deposit.length || a <= m.owed + 0.005) return one;
    var rest = Math.round((a - m.owed) * 100) / 100, out = [], cap = Math.max(0, DEPOSIT_PHP - (m.depositHeld || 0));
    if (rest > cap + 0.005) return one; // the excess goes to the deposit only up to the deposit asked (less what is held); a bigger one is a typo and keeps the over-total error
    if (m.owed > 0) out.push({ kind: 'stay', amount: m.owed });
    out.push({ kind: 'security_deposit', amount: rest }); return out;
  }
  function validatePay(f, m, todayIso) {
    var e = {}, amount = L().parseMoney(f.amount);
    if (!KINDS.some(function (k) { return k[0] === f.kind; })) e.kind = 'Pick what it is for.';
    if (amount == null || amount <= 0) e.amount = 'Type the amount.';
    else if (f.kind === 'stay' && m.total != null && m.paid != null && m.paid + amount > m.total + OVER_ALLOWED && payParts(f, m).length < 2) e.amount = 'That is over the total by more than ' + money(OVER_ALLOWED) + '. Check the amount.';
    if (!PAID_BY.some(function (p) { return p[0] === f.paidBy; })) e.paidBy = 'Pick how it was paid';
    // the server's rule: only cash may go without one, and a reference is at least 4 letters or digits
    if (f.paidBy && f.paidBy !== 'cash' && trim(f.reference).replace(/[^A-Za-z0-9]/g, '').length < 4) e.reference = 'Type the reference from the receipt.';
    if (!L().isoOk(f.received)) e.received = 'Pick the date received.';
    else if (f.received > todayIso) e.received = 'That day has not come yet.';
    else if (f.received < L().addDays(todayIso, -730)) e.received = 'That is more than two years ago. Check the year.';
    return e;
  }
  function payBody(bookingId, f, channel, key) {
    return { p_booking_id: bookingId, p_kind: f.kind, p_amount: L().parseMoney(f.amount), p_method: L().methodFor(channel, f.paidBy), p_reference: trim(f.reference) || null, p_received_on: f.received, p_idempotency_key: key };
  }
  var FIELD_OF = { kind: 'kind', amount: 'amount', method: 'paidBy', reference: 'reference', received_on: 'received', reason: 'reason' };
  function payOutcome(d) { // the add and void RPCs in plain words; unknown outcomes claim nothing
    var o = d && d.outcome;
    if (o === 'reference_reused') return { text: 'That reference was used before' + (d.prior_ref ? ' (' + String(d.prior_ref).replace(/-/g, ' ') + ')' : '') + '. Check the receipt. Nothing was saved.', field: 'reference' };
    if (o === 'reference_required') return { text: 'Type the reference from the receipt.', field: 'reference' };
    if (o === 'amount_required') return { text: 'Type the amount.', field: 'amount' };
    if (o === 'over_total') return { text: 'That is over the total by more than ' + money(OVER_ALLOWED) + '. Nothing was saved.', field: 'amount' };
    if (o === 'invalid_input' && String(d.field || '').replace(/^p_/, '') === 'idempotency_key') return { text: 'A payment from this sheet was already saved with a different amount. Close and check the payments list.' };
    if (o === 'invalid_input') { var f = FIELD_OF[String(d.field || '').replace(/^p_/, '')]; return { text: 'Something in the form was not accepted. Nothing was saved.', field: f }; }
    if (o === 'duplicate_payment') return { text: 'This reference is already on this booking. Nothing was added twice.', field: 'reference' };
    if (o === 'invalid_state' && d.reason === 'total_unknown') return { text: 'This booking has no total price yet, so a stay payment cannot be added. Nothing was saved.' };
    if (o === 'invalid_state') return { text: 'This booking is not confirmed any more, so nothing was saved. Check the calendar.' };
    if (o === 'refund_recorded' || (d && d.hint === 'refund_recorded')) return { text: 'A refund was recorded against this payment, so it cannot be removed. Nothing was changed.' };
    if (o === 'denied') return { text: 'Only the owner and admin can do this.' };
    if (o === 'network') return { text: 'No answer came back. Tap Save again: it will not add the payment twice.' };
    return { text: 'The server did not accept this' + (o ? ' (' + String(o).slice(0, 40) + ')' : '') + '. Nothing was saved.' };
  }
  // An RPC that failed: the function is not there yet, nothing came back (it may have saved), or the server said no (it did not).
  function rpcFail(err, lost) {
    if (!err) return lost;
    if (absent(err)) return 'Payments are not available yet';
    var msg = String(err.message || '');
    return !err.code || /fetch|network|timeout|timed out|abort|load failed|no connection/i.test(msg) ? lost : 'The server refused this. Nothing was saved.';
  }
  function absent(err) { var s = String((err && (err.code || '')) + ' ' + ((err && err.message) || '')); return /42P01|PGRST205|PGRST202|could not find the (table|function)|does not exist/i.test(s); }

  // ------------------------------------------------------------------------------------------------ the day sheet's Payments block
  var HOST = null, CACHE = {}, IDS = {}, CGEN = 0, S = null, GEN = 0, listening = false, DEMO_DB = {};
  function host() { try { return HOST ? HOST() || {} : {}; } catch (e) { return {}; } }

  function query(q) { return timed(function () { return q; }, RPC_TIMEOUT_MS).then(function (r) { return r.timeout || r.thrown ? { data: null, error: { message: 'network' } } : r || { data: null, error: null }; }); }
  function fetchBooking(h, id) {
    if (h.demo) return Promise.resolve({ state: 'ok', booking: demoBooking(id).b, rows: demoBooking(id).rows.slice(), psid: 'demo-psid', idState: { on_file: false, may_add: true } });
    var c = h.client;
    if (!c || !c.from) return Promise.resolve({ state: 'fail' });
    var one;
    try { one = Promise.all([query(c.from('booking_inquiries').select(BOOK_COLS).eq('id', id).maybeSingle()), query(c.from('booking_payments').select(PAY_COLS).eq('booking_id', id).order('created_at', { ascending: true }))]); }
    catch (e) { return Promise.resolve({ state: 'fail' }); }
    return one.then(function (rs) {
      if (rs[1].error && absent(rs[1].error)) return { state: 'absent' }; // the table is not applied yet: no block at all
      if (rs[0].error || rs[1].error) return { state: 'fail' };
      var b = rs[0].data; if (!b) return { state: 'absent' };
      var out = { state: 'ok', booking: b, rows: rs[1].data || [], psid: '', idState: null };
      var idp = ledgerId(c, h, b, id).then(function (st) { out.idState = st; }), p2 = Promise.resolve();
      if (b.guest_id) { try { p2 = query(c.from('guest_profile_details').select('messenger_psid').eq('guest_id', b.guest_id).maybeSingle()).then(function (r) { var p = r && r.data && r.data.messenger_psid; if (typeof p === 'string' && PSID_RE.test(p)) out.psid = p; }); } catch (e) { p2 = Promise.resolve(); } }
      return Promise.all([idp, p2]).then(function () { return out; });
    });
  }
  // The ID line of the Payments block: staff_guest_ledger_v1 with this booking says whether an ID is on file and whether this person may add one. Any failure (the function is not there yet, a refusal, no answer) is null: the line is not drawn.
  function ledgerId(c, h, b, id) {
    var pid = b.property_id || h.propertyId; if (!pid || !c.rpc) return Promise.resolve(null);
    var q; try { q = c.rpc('staff_guest_ledger_v1', { p_property_id: pid, p_guest_id: null, p_booking_id: id }); } catch (e) { return Promise.resolve(null); }
    return query(q).then(function (r) { var d = r && r.data; if (!r || r.error || !d || d.ok !== true || !d.id || typeof d.id !== 'object') return null; return { on_file: d.id.on_file === true, may_add: d.id.may_add === true }; });
  }
  function load(id) {
    var h = host(), gen = CGEN, e = CACHE[id] = CACHE[id] || { state: 'loading' };
    e.pending = true;
    return fetchBooking(h, id).then(function (r) {
      if (gen !== CGEN || CACHE[id] !== e) return;
      CACHE[id] = r; signThumbs(r);
      if (h.redraw) h.redraw();
    });
  }
  function signPath(c, path) { // -> Promise of a short-lived https link, or null (refused, no client, not a picture)
    if (!c || !c.storage || typeof path !== 'string' || !/\.(jpe?g|png|webp)$/i.test(path)) return Promise.resolve(null);
    var p; try { p = c.storage.from(BUCKET).createSignedUrl(path, 600); } catch (e) { return Promise.resolve(null); }
    return query(p).then(function (res) { var u = res && res.data && res.data.signedUrl; return u && /^https:/.test(u) ? u : null; });
  }
  function signThumbs(entry) { // a private bucket: a short-lived link for each proof; a refusal leaves the "on file" tile
    var h = host(), c = h.client;
    if (h.demo || !entry || entry.state !== 'ok' || !c || !c.storage) return;
    entry.rows.filter(function (r) { return r.proof_path; }).forEach(function (r) {
      signPath(c, r.proof_path).then(function (u) { if (u) { r.thumb = u; if (h.redraw) h.redraw(); } });
    });
  }
  // The guest card (BS1) shows a receipt thumbnail: a promise of a signed link, or null (no path, a PDF, no client, refused). client is optional: the one the day sheet was given is used when it is left out.
  function proofThumb(path, client) {
    var p = trim(path), h = host(); if (!p || h.demo) return Promise.resolve(null);
    return signPath(client || h.client, p);
  }
  function rowHtml(id, r) {
    var voided = !!r.voided_at, what = rowWhat(r);
    var meta = [dayLabel(String(r.received_on || '').slice(0, 10)), r.reference ? 'ref ' + shortRef(r.reference) : '', voided ? 'Removed: ' + (r.void_reason || 'no reason') : ''].filter(Boolean).join(' · ');
    var th = r.thumb ? '<span class="RP_th" aria-hidden="true"><img alt="" src="' + esc(r.thumb) + '"></span>' : r.proof_path ? '<span class="RP_none RP_has" role="img" aria-label="Receipt on file">' + ic('image') + '</span>' : '<span class="RP_none" role="img" aria-label="No receipt">' + ic('camera') + '</span>';
    var inner = th + '<span>' + esc(what) + '<small>' + esc(meta) + '</small></span><span class="amt">' + esc(money(num(r.amount))) + '</span>';
    return '<li class="' + (voided ? 'RP_void' : '') + '">' + (voided ? '<div class="RP_row">' + inner + '</div>' : '<button class="RP_row" type="button" data-rp="row" data-booking="' + esc(id) + '" data-pay="' + esc(r.id) + '" aria-label="' + esc(what + ' ' + money(num(r.amount)) + ', remove this payment') + '">' + inner + '</button>') + '</li>';
  }
  function blockHtml(id, slim) { // slim (3.11.0, board DayAfter): the list alone, for the Payments and receipts row of the day sheet, which draws the totals, Add payment and Add ID photo itself
    var e = CACHE[id];
    if (!e) { load(id); e = CACHE[id]; }
    if (!e || e.state === 'loading') return '<section class="card glass A_card RP_card" aria-label="Payments"><h3 class="hd">💸 Payments</h3><p class="help" role="status">Loading the payments…</p></section>';
    if (e.state === 'absent') return '';
    if (e.state === 'fail') return '<section class="card glass A_card RP_card" aria-label="Payments"><h3 class="hd">💸 Payments</h3><p class="help" role="status">The payments could not load.</p><button class="btn btn-secondary btn-sm" type="button" data-rp="reload" data-booking="' + esc(id) + '">' + ic('refresh') + 'Try again</button></section>';
    var b = e.booking; if (b.status !== 'confirmed') return ''; // before confirm, deposit_amount is what is expected, not what was paid
    var m = payModel(b, e.rows), today = L().manilaDay(clock()), due = L().isoOk(b.checkin_date) ? L().addDays(b.checkin_date, -1) : '';
    var items = (m.unlisted ? '<li><div class="RP_row"><span class="RP_none" role="img" aria-label="No receipt">' + ic('camera') + '</span><span>Stay<small>Paid when booked</small></span><span class="amt">' + esc(money(m.unlisted)) + '</span></div></li>' : '') +
      m.rows.map(function (r) { return rowHtml(id, r); }).join('') +
      (m.deposit.length ? '' : '<li><div class="RP_row"><span class="RP_none" role="img" aria-label="No receipt">' + ic('camera') + '</span><span>Deposit<small>' + esc(due && today <= due ? 'Not yet · due by ' + dayLabel(due) : 'Not on record') + '</small></span><span class="amt RP_muted">' + esc(money(DEPOSIT_PHP)) + '</span></div></li>');
    var who = esc(b.guest_name || 'Guest'), gid = String(b.guest_id || '');
    if (UUID_RE.test(gid)) who = '<a class="RP_idname" href="#guests/' + esc(gid) + '">' + who + '</a>'; // the guest card; Back returns to this day sheet
    if (slim) return '<div class="RP_slim" role="group" aria-label="Payments"><p class="help">' + who + ', total ' + esc(money(m.total)) + (m.credit > 0 ? ', credit ' + esc(money(m.credit)) : '') + (m.depositHeld != null ? ', deposit held ' + esc(money(m.depositHeld)) : '') + '</p><ul class="RP_list">' + items + '</ul></div>';
    return '<section class="card glass A_card RP_card" aria-label="Payments"><h3 class="hd">💸 Payments · ' + who + '</h3><p class="help">Paid and owed for this stay.</p>' +
      '<dl class="RP_tot"><div><dt>Total</dt><dd>' + esc(money(m.total)) + '</dd></div><div><dt>Paid</dt><dd class="RB_paid">' + esc(money(m.paid)) + '</dd></div><div><dt>' + (m.credit > 0 ? 'Credit' : 'Owed') + '</dt><dd class="' + (m.credit > 0 ? '' : m.owed > 0 ? 'RB_owe' : '') + '">' + esc(money(m.credit > 0 ? m.credit : m.owed)) + '</dd></div></dl>' + (m.depositHeld != null ? '<p class="help" style="margin:0">Deposit held ' + esc(money(m.depositHeld)) + '</p>' : '') +
      '<ul class="RP_list">' + items + '</ul>' + blockIdHtml(id, e) + '<button class="btn btn-primary btn-block" type="button" data-rp="add" data-booking="' + esc(id) + '">' + ic('plus') + 'Add payment</button></section>';
  }
  // The ID line under the totals: the pill, or the Add ID photo button (only where the server says this person may add one), or nothing (the function is missing or the answer was not usable).
  function blockIdCtl(id) {
    var I = IDS[id] || (IDS[id] = newId());
    return { I: I, pfx: 'rp-id', attrs: ' data-booking="' + esc(id) + '"', demo: !!host().demo, client: function () { return host().client; }, bookingId: function () { return id; }, alive: function () { return IDS[id] === I; },
      redraw: function () { var h = host(); if (h.redraw) h.redraw(); }, say: say, href: function () { return './guest/?for=id#' + encodeURIComponent('direct:' + id); },
      onStored: function () { var e = CACHE[id]; if (e && e.state === 'ok') e.idState = { on_file: true, may_add: false }; } };
  }
  function blockIdHtml(id, e) {
    var s = e && e.idState; if (!s) return '';
    var idc = blockIdCtl(id);
    if (s.on_file || idc.I.st === 'ok') return idPill();
    if (!s.may_add && idc.I.st === 'idle') return '';
    return '<div class="RP_idbox">' + idHtml(idc, { block: true }) + '</div>';
  }
  // The day sheet's blocks for the stays it names: one block per direct booking, each booking once.
  // 3.11.0 (board DayAfter): the facts of one direct stay for the day sheet, from the same read as the block (it starts that read when there is none). null: not this role, or not a confirmed direct booking.
  function idsOf(st) {
    var h = host(), out = []; if (!st || st.source !== 'direct') return out;
    (isArr(st.rows) && st.rows.length ? st.rows : [st]).forEach(function (r) { var uid = r && r.uid, id = h.demo && uid === 'demo-stay-2' ? DEMO_ID : bookingIdOf(uid); if (id && out.indexOf(id) < 0) out.push(id); });
    return out;
  }
  function dayFacts(st) {
    var h = host(); if (!h.role || !window.R_Record || !window.R_Record.lib.canRecord(h.role)) return null;
    var id = idsOf(st)[0]; if (!id) return null; if (!CACHE[id]) load(id);
    var e = CACHE[id]; if (!e || e.state !== 'ok') return { id: id, state: e ? e.state : 'loading' }; if (e.booking.status !== 'confirmed') return null;
    var m = payModel(e.booking, e.rows), sum = api.moneyOf(st) || m, live = e.rows.filter(function (r) { return !r.voided_at; }), last = live[live.length - 1], today = L().manilaDay(clock());
    var due = L().isoOk(e.booking.checkin_date) ? L().addDays(e.booking.checkin_date, -1) : '', dep = m.deposit.reduce(function (a, r) { return a + (num(r.amount) || 0); }, 0);
    return { id: id, state: 'ok', total: sum.total, paid: sum.paid, owed: sum.owed, credit: m.credit, deposit: m.depositHeld != null && m.depositHeld > 0 ? m.depositHeld : dep, depositAsk: DEPOSIT_PHP, depositDue: due && today <= due ? due : '',
      count: live.length + (m.unlisted ? 1 : 0), last: last ? { method: METHOD_WORDS[last.method] || '', day: String(last.received_on || '').slice(0, 10) } : null,
      idOn: e.idState ? !!e.idState.on_file || !!(IDS[id] && IDS[id].st === 'ok') : null, idHtml: e.idState && !e.idState.on_file && !(IDS[id] && IDS[id].st === 'ok') ? blockIdHtml(id, e) : '' };
  }
  function dayBlocks(stays, slim) {
    var h = host(); if (!h.role || !window.R_Record || !window.R_Record.lib.canRecord(h.role)) return '';
    var seen = {}, out = '';
    (stays || []).forEach(function (st) {
      if (!st || st.source !== 'direct') return;
      var rows = isArr(st.rows) && st.rows.length ? st.rows : [st];
      rows.forEach(function (r) {
        var uid = r && r.uid, id = h.demo && uid === 'demo-stay-2' ? DEMO_ID : bookingIdOf(uid);
        if (id && !seen[id]) { seen[id] = 1; out += blockHtml(id, slim); }
      });
    });
    return out ? '<div class="RP_blocks">' + out + '</div>' : '';
  }

  // ------------------------------------------------------------------------------------------------ the Add payment and Remove sheets
  function ensureRoot() {
    if (typeof document === 'undefined') return null;
    // ids inside the sheet are rpay-*: index.html already has #rp-body and #rp-live for the Cassy reply screen, and the second open drew into that one (blank sheet)
    var sheet = el('rp-sheet'), scrim = el('rp-scrim'), body = el('rpay-body');
    if (!sheet) {
      scrim = document.createElement('div'); scrim.className = 'scrim'; scrim.id = 'rp-scrim'; scrim.setAttribute('data-rp', 'scrim'); document.body.appendChild(scrim);
      sheet = document.createElement('div'); sheet.className = 'sheet RB_sheet'; sheet.id = 'rp-sheet'; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-labelledby', 'rpay-h'); sheet.setAttribute('aria-hidden', 'true');
      var grab = document.createElement('div'); grab.className = 'E_grab'; grab.setAttribute('aria-hidden', 'true'); sheet.appendChild(grab);
      var live = document.createElement('div'); live.className = 'sr'; live.id = 'rpay-live'; live.setAttribute('role', 'status'); live.setAttribute('aria-live', 'polite'); sheet.appendChild(live);
      body = document.createElement('div'); body.id = 'rpay-body'; sheet.appendChild(body); document.body.appendChild(sheet);
    }
    return { sheet: sheet, scrim: scrim, body: body };
  }
  function say(m) { try { var l = el('rpay-live'); if (l) l.textContent = m || ''; } catch (e) { /* ok */ } }
  function focusHead() { try { var h = el('rpay-h'); if (h && h.focus) h.focus(); } catch (e) { /* a courtesy */ } }

  function openFresh(mode, id, payId) {
    var h = host(); if (!h.role || !L().canRecord(h.role) || !id) return Promise.resolve(false);
    delete CACHE[id]; CACHE[id] = { state: 'loading' }; var gen = CGEN;
    return fetchBooking(h, id).then(function (r) { if (gen !== CGEN) return false; CACHE[id] = r; signThumbs(r); return openSheet(mode, id, payId); });
  }
  function openSheet(mode, id, payId) {
    var h = host(), e = CACHE[id];
    if (!h.role || !L().canRecord(h.role) || !e || e.state !== 'ok' || e.booking.status !== 'confirmed') return false;
    var m = payModel(e.booking, e.rows), pay = payId ? e.rows.filter(function (r) { return String(r.id) === String(payId) && !r.voided_at; })[0] : null;
    if (mode === 'void' && !pay) return false;
    if (S) closeNow(true);
    if (h.closeSheet) h.closeSheet();
    var today = L().manilaDay(clock());
    S = { h: h, gen: ++GEN, mode: mode, id: id, booking: e.booking, psid: e.psid, m: m, pay: pay, step: 'form', busy: false, errs: {}, banner: '', key: newKey('pay'), edited: {}, P: newProof(), reason: '', saved: null, today: today, opener: null,
      f: { kind: 'stay', amount: m.owed > 0 ? String(m.owed) : '', paidBy: '', reference: '', received: today } };
    try { S.opener = typeof document !== 'undefined' ? document.activeElement : null; } catch (err) { S.opener = null; }
    var root = ensureRoot(); if (!root) { S = null; return false; }
    S.root = root;
    try { var app = el('app'); if (app && app.setAttribute) app.setAttribute('inert', ''); } catch (err) { /* ok */ }
    draw(); root.sheet.classList.add('on'); root.sheet.setAttribute('aria-hidden', 'false'); root.scrim.classList.add('on'); focusHead();
    return true;
  }
  function closeNow(quiet) {
    var st = S; if (!st) return; S = null; // a late answer finds no state; everything typed, read or picked goes with it
    try { st.root.sheet.classList.remove('on'); st.root.sheet.setAttribute('aria-hidden', 'true'); st.root.scrim.classList.remove('on'); st.root.body.innerHTML = ''; } catch (e) { /* ok */ }
    try { var app = el('app'); if (app && app.removeAttribute) app.removeAttribute('inert'); } catch (e) { /* ok */ }
    if (!quiet) { try { var o = st.opener; if (o && o.isConnected !== false && o.focus && o !== document.body) o.focus(); } catch (e) { /* ok */ } }
  }
  function dirty() { return !!(S && S.step === 'form' && (Object.keys(S.edited).length || S.P.file || S.reason)); }

  function ctlFor(st) {
    return { P: st.P, pfx: 'rp-pf', attr: 'data-rp', demo: !!st.h.demo, client: function () { return st.h.client; }, bookingId: function () { return st.id; }, propertyId: function () { return st.booking.property_id || st.h.propertyId; }, psid: function () { return st.psid; },
      alive: function () { return S === st; }, redraw: function () { if (S === st) draw(); }, say: say,
      expect: function () { return { amount: L().parseMoney(st.f.amount), label: 'Amount' }; },
      onNew: function () { if (st.fromReceipt && !st.edited.reference) st.f.reference = ''; st.fromReceipt = false; },
      onRead: function (r) { if (!st.edited.amount && !trim(st.f.amount) && r.amount != null) st.f.amount = String(r.amount); if (!st.edited.reference && !trim(st.f.reference) && r.reference) { st.f.reference = r.reference; st.fromReceipt = true; } },
      onStored: function () { delete CACHE[st.id]; },
      lost: function () { if (st.h.toast) st.h.toast('The receipt was not attached.'); } };
  }

  function errLine(n) { return S.errs[n] ? '<span class="err" id="rp-e-' + n + '" role="alert">' + ic('alert') + esc(S.errs[n]) + '</span>' : ''; }
  function inputHtml(n, o) {
    o = o || {}; var bad = !!S.errs[n];
    return '<div class="input' + (bad ? ' RB_bad' : '') + (o.money ? ' RB_money' : '') + '">' + (o.money ? '<span aria-hidden="true">₱</span>' : '') + '<input id="rp-f-' + n + '" data-rpf="' + n + '" type="' + (o.type || 'text') + '" value="' + esc(o.value != null ? o.value : S.f[n]) + '"' +
      (o.mode ? ' inputmode="' + o.mode + '"' : '') + (o.max ? ' maxlength="' + o.max + '"' : '') + (o.maxDate ? ' max="' + o.maxDate + '"' : '') + ' autocomplete="off"' + (bad ? ' aria-invalid="true" aria-describedby="rp-e-' + n + '"' : '') + (S.busy ? ' disabled' : '') + '></div>';
  }
  function fieldWrap(n, label, inner, tag) { return '<div class="field"><label class="lbl" for="rp-f-' + n + '">' + label + (tag ? '<span class="RB_src">' + tag + '</span>' : '') + '</label>' + inner + errLine(n) + '</div>'; }
  function head(t) { return '<div class="F_sheethead"><h2 class="ttl" id="rpay-h" tabindex="-1">' + esc(t) + '</h2><button class="btn btn-secondary btn-sm RB_icb" type="button" data-rp="close" aria-label="Close"' + (S.busy ? ' disabled' : '') + '>' + ic('close') + '</button></div>'; }
  function afterLine() {
    var m = S.m, a = L().parseMoney(S.f.amount);
    if (S.f.kind !== 'stay') return 'The deposit is kept apart and never counts as paid.';
    if (a == null || a <= 0 || m.paid == null || m.total == null) return '';
    var parts = payParts(S.f, m); if (parts.length > 1) return 'Saved as two payments: ' + (parts[0].kind === 'stay' ? money(parts[0].amount) + ' to the stay and ' + money(parts[1].amount) : money(parts[parts.length - 1].amount)) + ' to the deposit.';
    var paid = m.paid + a, left = Math.max(0, Math.round((m.total - paid) * 100) / 100);
    return 'After this: ' + money(Math.min(paid, m.total)) + ' of ' + money(m.total) + ' paid · ' + (left > 0 ? money(left) + ' owed' : 'nothing owed');
  }
  function drawForm() {
    var f = S.f, ctl = ctlFor(S), blocked = proofBlocked(S.P) || proofBusy(S.P);
    var h = head('Add payment') + '<div class="stack" style="margin-top:10px">';
    h += '<div class="field"><span class="lbl" id="rp-l-kind">What for</span><div class="RB_chips" role="group" aria-labelledby="rp-l-kind">' + KINDS.map(function (k) { return '<button class="chip" type="button" data-rp="kind" data-v="' + k[0] + '" aria-pressed="' + (f.kind === k[0]) + '"' + (S.busy ? ' disabled' : '') + '>' + k[1] + ' ' + k[2] + '</button>'; }).join('') + '</div></div>';
    h += '<div class="RB_two">' + fieldWrap('amount', 'Amount', inputHtml('amount', { money: true, mode: 'decimal', max: 10 })) + fieldWrap('received', 'Received', inputHtml('received', { type: 'date', maxDate: S.today })) + '</div>';
    h += '<div class="RB_two">' + fieldWrap('paidBy', 'Paid by', '<select class="sel RP_sel" id="rp-f-paidBy" data-rpf="paidBy"' + (S.busy ? ' disabled' : '') + '><option value=""' + (f.paidBy ? '' : ' selected') + '>Choose</option>' + PAID_BY.map(function (p) { return '<option value="' + p[0] + '"' + (f.paidBy === p[0] ? ' selected' : '') + '>' + p[1] + '</option>'; }).join('') + '</select>') +
      fieldWrap('reference', 'Reference', inputHtml('reference', { max: 60 }), S.fromReceipt && !S.edited.reference ? 'from the receipt' : '') + '</div>';
    h += fieldHtml(ctl, { optional: true, fromChat: !!S.psid, expect: ctl.expect(), disabled: S.busy });
    var after = afterLine(); if (after) h += '<p class="help" id="rp-after" style="margin:0">' + esc(after) + '</p>';
    if (S.banner) h += '<div class="errbox" role="alert">' + ic('alert') + '<span>' + esc(S.banner) + '</span></div>';
    h += '<button class="btn btn-primary btn-block" type="button" data-rp="save"' + (S.busy || blocked ? ' disabled' : '') + '>' + ic('check') + (S.busy ? 'Saving…' : proofBusy(S.P) ? 'Reading the receipt…' : 'Save payment') + '</button></div>';
    return h;
  }
  function drawVoid() {
    var p = S.pay;
    var h = head('Remove this payment?') + '<div class="RB_sum" style="margin-top:10px"><dl><dt>Payment</dt><dd>' + esc(rowWhat(p)) + '</dd><dt>Amount</dt><dd class="RB_amt">' + esc(money(num(p.amount))) + '</dd><dt>Received</dt><dd>' + esc(dayLabel(String(p.received_on || '').slice(0, 10)) || '—') + '</dd></dl></div>';
    h += '<div class="field" style="margin-top:12px"><label class="lbl" for="rp-f-reason">Reason</label>' + inputHtml('reason', { value: S.reason, max: 200 }) + errLine('reason') + '</div>';
    var amount = num(p.amount) || 0, owed = S.m.total != null && S.m.paid != null && p.kind === 'stay' ? Math.max(0, Math.round((S.m.total - Math.max(0, S.m.paid - amount)) * 100) / 100) : null;
    h += '<p class="help" style="margin:8px 0 0">The booking stays confirmed.' + (owed != null ? ' Owed goes back to ' + esc(money(owed)) + '.' : '') + ' The receipt stays on file.</p>';
    if (S.banner) h += '<div class="errbox" role="alert" style="margin-top:10px">' + ic('alert') + '<span>' + esc(S.banner) + '</span></div>';
    return h + '<div class="RB_cta"><button class="btn btn-primary" type="button" data-rp="void-save"' + (S.busy ? ' disabled' : '') + '>' + ic('close') + (S.busy ? 'Removing…' : 'Remove') + '</button><button class="btn btn-secondary" type="button" data-rp="close"' + (S.busy ? ' disabled' : '') + '>Back</button></div>';
  }
  function drawDone() {
    var s = S.saved;
    return head('Payment saved') + '<p class="RB_lead">✓ ' + esc(money(s.amount) + ' · ' + (S.booking.guest_name || 'Guest')) + '</p><div class="RB_col" style="margin-top:12px">' + resultHtml(ctlFor(S)) + '<button class="btn btn-ghost btn-sm" type="button" data-rp="close">Done</button></div>';
  }
  function draw() {
    if (!S || !S.root || !S.root.body) return;
    var keep = null; try { var ae = typeof document !== 'undefined' ? document.activeElement : null; if (ae && ae.id && /^rp-f-/.test(ae.id)) keep = { id: ae.id, a: ae.selectionStart, b: ae.selectionEnd }; } catch (e) { keep = null; }
    S.root.body.innerHTML = sub(S.P) ? subHtml(ctlFor(S), S.booking.guest_name) : S.mode === 'void' ? drawVoid() : S.step === 'done' ? drawDone() : drawForm();
    var want = S.refocus ? { id: S.refocus } : keep; S.refocus = null;
    if (want) { try { var n = el(want.id); if (n && n.focus) { n.focus(); if (want.a != null && n.setSelectionRange) n.setSelectionRange(want.a, want.b); } } catch (e) { /* a courtesy */ } }
  }

  function callRpc(client, name, args) { return query(client.rpc(name, args)); }
  function done(st) { delete CACHE[st.id]; if (st.h.onChanged) st.h.onChanged(); }
  function savePay() {
    var st = S; if (!st || st.busy || st.step !== 'form' || proofBlocked(st.P) || proofBusy(st.P)) return;
    var e = validatePay(st.f, st.m, st.today); st.errs = e; var keys = Object.keys(e);
    if (keys.length) { st.banner = 'Check the lines marked below.'; st.refocus = 'rp-f-' + keys[0]; draw(); say(st.banner); return; }
    var parts = payParts(st.f, st.m), bodies = parts.map(function (pt, i) { return payBody(st.id, Object.assign({}, st.f, { kind: pt.kind, amount: String(pt.amount) }), st.booking.channel, i ? String(st.key).slice(0, 90) + '-d' : st.key); });
    st.busy = true; st.banner = ''; draw();
    function send(b) {
      if (st.h.demo) { try { if (window.BK_lib) window.BK_lib.demoRpc('booking_payment_add_v1', { p_booking_id: b.p_booking_id, p_kind: b.p_kind, p_amount: b.p_amount, p_method: b.p_method, p_reference: b.p_reference, p_received_on: b.p_received_on }); } catch (e2) { /* the sheet's own demo state is the one shown */ } return Promise.resolve({ data: demoAdd(b), error: null }); }
      if (!st.h.client || !st.h.client.rpc) return Promise.resolve({ data: null, error: { message: 'no connection' } });
      return callRpc(st.h.client, 'booking_payment_add_v1', b);
    }
    send(bodies[0]).then(function (r) {
      var d = r && r.data; if (bodies.length < 2 || r.error || !d || d.ok !== true || d.voided === true) return { first: r, second: null };
      return send(bodies[1]).then(function (r2) { return { first: r, second: r2 }; });
    }).then(function (both) {
      var r = both.first, r2 = both.second;
      if (S !== st) return;
      st.busy = false;
      var d = r && r.data;
      if (r.error || !d || typeof d !== 'object') { st.banner = rpcFail(r.error, payOutcome({ outcome: 'network' }).text); draw(); say(st.banner); return; }
      if (d.ok === true && d.voided === true) { st.banner = 'This payment was saved earlier and then removed. Nothing was added. Close and add it again.'; done(st); draw(); say(st.banner); return; }
      if (d.ok !== true) { var t = payOutcome(d); st.banner = t.text; st.errs = {}; if (t.field) { st.errs[t.field] = t.text; st.refocus = 'rp-f-' + t.field; } draw(); say(t.text); return; }
      if (r2 && (r2.error || !r2.data || r2.data.ok !== true)) { st.banner = 'The ' + money(bodies[0].p_amount) + ' to the stay was saved. The deposit part was not. Tap Save again to finish it: the stay part will not be added twice.'; done(st); draw(); say(st.banner); return; }
      st.saved = { amount: parts.reduce(function (a, pt) { return a + pt.amount; }, 0), split: bodies.length > 1 }; st.step = 'done'; done(st); draw(); focusHead(); say('Payment saved.');
      if (st.P.file) {
        if (UUID_RE.test(String(d.payment_id || '')) || st.h.demo) store(ctlFor(st), st.id, d.payment_id || null); // never a store without the row it belongs to
        else { st.P.up = 'fail'; st.P.upCode = 'bad_answer'; st.P.upMsg = 'The server did not say which payment it saved.'; st.P.target = null; draw(); }
      }
    });
  }
  function saveVoid() {
    var st = S; if (!st || st.busy) return;
    var reason = trim(st.reason);
    if (reason.length < 3) { st.errs = { reason: 'Say why, in a few words.' }; st.refocus = 'rp-f-reason'; draw(); return; }
    st.errs = {}; st.busy = true; st.banner = ''; draw();
    var p = st.h.demo ? Promise.resolve({ data: (function () { try { if (window.BK_lib) { var bm = window.BK_lib.demoRpc('booking_payment_void_v1', { p_payment_id: st.pay.id, p_reason: reason }); if (bm && bm.outcome === 'refund_recorded') return bm; } } catch (e3) { /* ok */ } return demoVoid(st.id, st.pay.id, reason); })(), error: null })
      : !st.h.client || !st.h.client.rpc ? Promise.resolve({ data: null, error: { message: 'no connection' } }) : callRpc(st.h.client, 'booking_payment_void_v1', { p_payment_id: st.pay.id, p_reason: reason });
    p.then(function (r) {
      if (S !== st) return;
      st.busy = false;
      var d = r && r.data;
      if (r.error && /refund_recorded/.test(String(r.error.hint || '') + String(r.error.message || ''))) { st.banner = payOutcome({ outcome: 'refund_recorded' }).text; draw(); say(st.banner); return; }
      if (r.error || !d || typeof d !== 'object') { st.banner = rpcFail(r.error, 'No answer came back. Check the payments before trying again.'); done(st); draw(); say(st.banner); return; }
      if (d.ok !== true) { var t = payOutcome(d); st.banner = t.text; if (t.field === 'reason') { st.errs = { reason: t.text }; st.refocus = 'rp-f-reason'; } draw(); say(st.banner); return; }
      done(st); var toast = st.h.toast; closeNow(false); if (toast) toast('Payment removed');
    });
  }

  function onClick(ev) {
    var t = ev && ev.target && ev.target.closest ? ev.target.closest('[data-rp]') : null; if (!t) return;
    var a = t.getAttribute('data-rp'), v = t.getAttribute('data-v');
    if (a === 'add' || a === 'row' || a === 'reload') {
      if (ev.preventDefault) ev.preventDefault();
      var id = t.getAttribute('data-booking') || '';
      if (a === 'reload') { delete CACHE[id]; var h = host(); if (h.redraw) h.redraw(); return; }
      openSheet(a === 'add' ? 'add' : 'void', id, a === 'row' ? t.getAttribute('data-pay') : null); return;
    }
    if (!S) return;
    if (a === 'scrim') { if (!S.busy && !dirty() && S.P.up !== 'busy') closeNow(false); else say('Close with the Close button to discard what you typed.'); return; }
    if (a === 'close') { if (!S.busy) { var st = S, busyUp = S.P.up === 'busy'; if (busyUp && st.h.toast) st.h.toast('The receipt is still uploading.'); closeNow(false); } return; }
    if (S.busy) return;
    if (a.indexOf('pf-') === 0) { act(ctlFor(S), a, v); return; }
    if (a === 'kind') {
      if (KINDS.some(function (k) { return k[0] === v; })) {
        S.f.kind = v; S.edited.kind = true;
        if (!S.edited.amount) S.f.amount = v === 'stay' ? (S.m.owed > 0 ? String(S.m.owed) : '') : String(DEPOSIT_PHP);
        draw();
      }
      return;
    }
    if (a === 'save') { savePay(); return; }
    if (a === 'void-save') { saveVoid(); return; }
  }
  function onInput(ev) {
    var t = ev && ev.target; if (!t || !t.getAttribute) return;
    if (t.getAttribute('data-idf') === 'rp-id') { if (ev.type === 'change' && t.files && t.files[0]) idFile(blockIdCtl(String(t.getAttribute('data-booking') || '')), t.files[0]); if (ev.type === 'change') { try { t.value = ''; } catch (e) { /* ok */ } } return; }
    if (!S) return;
    if (t.getAttribute('data-pf-file') === 'rp-pf') { if (ev.type === 'change' && t.files && t.files[0]) onFile(ctlFor(S), t.files[0]); return; }
    var n = t.getAttribute('data-rpf'); if (!n) return;
    if (n === 'reason') { S.reason = t.value; return; }
    if (!(n in S.f)) return;
    S.f[n] = t.value; S.edited[n] = true;
    if (ev.type === 'change' && n === 'paidBy') { S.refocus = 'rp-f-' + n; draw(); return; }
    if (n === 'amount') { var a = el('rp-after'); if (a) a.textContent = afterLine(); updateMatch(ctlFor(S)); } // in place: a redraw on blur would swallow the next tap
  }
  function onKey(ev) { if (S && ev && ev.key === 'Escape') { if (sub(S.P)) { S.P.chat = null; S.P.view = false; draw(); } else if (!S.busy && !dirty()) closeNow(false); else say('Close with the Close button to discard what you typed.'); } }
  function listen() {
    if (listening || typeof document === 'undefined' || !document.addEventListener) return; listening = true;
    document.addEventListener('click', onClick); document.addEventListener('input', onInput); document.addEventListener('change', onInput); document.addEventListener('keydown', onKey);
  }

  // ------------------------------------------------------------------------------------------------ demo (offline: no network call anywhere on these paths)
  var DEMO_ID = 'de000000-0000-4000-8000-000000000002';
  var DEMO_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  function demoBooking(id) {
    if (!DEMO_DB[id]) {
      var t = L().manilaDay(clock());
      DEMO_DB[id] = { b: { id: id, guest_id: 'de000000-0000-4000-8000-0000000000b1', guest_name: 'Demo Guest Two', status: 'confirmed', channel: 'facebook', checkin_date: L().addDays(t, 2), checkout_date: L().addDays(t, 5), total_amount: 5400, deposit_amount: 2700, property_id: null },
        rows: [{ id: 'de000000-0000-4000-8000-0000000000a1', kind: 'stay', amount: 2700, method: 'messenger_gcash', reference: '1029384756112', received_on: L().addDays(t, -3), proof_path: 'staff/demo/receipt.pdf', voided_at: null, void_reason: null }] };
    }
    return DEMO_DB[id];
  }
  function demoRecalc(d) { var s = 0; d.rows.forEach(function (r) { if (!r.voided_at && r.kind === 'stay') s += r.amount; }); d.b.deposit_amount = Math.min(s, d.b.total_amount); }
  function demoAdd(body) {
    var d = demoBooking(body.p_booking_id), pid = 'de000000-0000-4000-8000-' + String(100000000000 + d.rows.length).slice(0, 12);
    d.rows.push({ id: pid, kind: body.p_kind, amount: body.p_amount, method: body.p_method, reference: body.p_reference, received_on: body.p_received_on, proof_path: null, voided_at: null, void_reason: null });
    demoRecalc(d); return { ok: true, payment_id: pid };
  }
  function demoVoid(id, pid, reason) { var d = demoBooking(id); d.rows.forEach(function (r) { if (r.id === pid) { r.voided_at = new Date(clock()).toISOString(); r.void_reason = reason; } }); demoRecalc(d); return { ok: true }; }
  function demoRead(expect) { return { ok: true, outcome: 'read', read: { amount: expect && expect.amount > 0 ? expect.amount : 5400, reference: '1029384756112', date: L().manilaDay(clock()), channel: 'GCash', confidence: 0.95 }, note: null, prior_use: [] }; }
  function demoImages() { var t = new Date(clock() - 3600000).toISOString(); return [{ id: 'demo-img-1', at: t, thumb: 'data:image/png;base64,' + DEMO_PNG }, { id: 'demo-img-2', at: new Date(clock() - 90000000).toISOString() }]; }

  var api = {
    proof: { make: newProof, clear: clearProof, act: act, onFile: onFile, store: store, fieldHtml: fieldHtml, subHtml: subHtml, resultHtml: resultHtml, updateMatch: updateMatch, sub: sub, blocked: proofBlocked, busy: proofBusy },
    setHost: function (fn) { HOST = typeof fn === 'function' ? fn : null; },
    dayBlocks: dayBlocks, dayFacts: dayFacts,
    // 3.4.72: the Edit booking sheet opens these two sheets itself. A fresh read first, so the sheet shows what the server holds now; resolves true when the sheet opened.
    openAdd: function (id) { return openFresh('add', id, null); },
    openVoid: function (id, payId) { return openFresh('void', id, payId); },
    // 3.4.72 (A1 item 7): what the payments cache already holds for a stay, or null; never starts a read (the Today list asks for none).
    moneyOf: function (st) {
      var h = host(), rows = st && isArr(st.rows) && st.rows.length ? st.rows : st ? [st] : [], seen = {}, tot = 0, paid = 0, n = 0, i;
      for (i = 0; i < rows.length; i++) {
        var uid = rows[i] && rows[i].uid, id = h.demo && uid === 'demo-stay-2' ? DEMO_ID : bookingIdOf(uid); if (!id || seen[id]) continue; seen[id] = 1;
        var e = CACHE[id]; if (!e || e.state !== 'ok' || !e.booking || e.booking.status !== 'confirmed') return null;
        var m = payModel(e.booking, e.rows); if (m.total == null || m.paid == null) return null; tot += m.total; paid += m.paid; n++;
      }
      return n ? { total: tot, paid: paid, owed: Math.max(0, Math.round((tot - paid) * 100) / 100) } : null;
    },
    proofThumb: proofThumb,
    idc: { make: newId, html: idHtml, ctl: idCtl, err: idErr, pill: idPill, onFile: idFile, words: idWords, outcome: idOutcome },
    forget: function () { CACHE = {}; IDS = {}; CGEN++; },                 // the day sheet reads fresh each time it is opened
    close: function () { closeNow(false); }, reset: function () { closeNow(true); CACHE = {}; IDS = {}; DEMO_DB = {}; CGEN++; },
    isOpen: function () { return !!S; },
    _setShrink: function (fn) { shrink = fn || defaultShrink; },
    _setClock: function (fn) { clock = fn || function () { return Date.now(); }; },
    _on: function (type, ev) { if (type === 'click') onClick(ev); else if (type === 'keydown') onKey(ev); else onInput(ev); },
    _state: function () { return S; },
    lib: { payParts: payParts, PERMANENT: PERMANENT, rpcFail: rpcFail, bookingIdOf: bookingIdOf, payModel: payModel, validatePay: validatePay, payBody: payBody, payOutcome: payOutcome, checkFile: checkFile, readFields: readFields, errWords: errWords, absent: absent, FN: FN, MAX_BYTES: MAX_BYTES, DEPOSIT_PHP: DEPOSIT_PHP }
  };
  listen();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.R_Payments = api;
})();
