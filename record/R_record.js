/* Cascade Staff 3.4.60, lane R: Log a booking (record booking, phase 1). A confirmed booking that did not come through the booking site (a Messenger chat, a phone call,
   a walk-in) is typed here once and saved through record_offline_booking_v1; the server writes the calendar hold, guest, income row and finance review in one transaction.
   Frames A1-A4 and B2 of mockup v5.3 (D-435, D-436). Opened from the Inbox thread (data-xa="record" in X_inbox.js), the calendar day sheet (data-ra="open") and the Telegram
   deep link #calendar/<check-in>?record=1 (app.js). The shell hands in its client, role and property through R_Record.setHost().
   Rules: nothing saves until the Save tap on the review screen; the idempotency key is made once per sheet open, so a retry after a dropped connection can never book twice;
   whatever Cassy read from the chat (staff-reply-context) lives in memory only, until the sheet closes: no storage, no URL, no log. Owner and admin only (the server checks again).
   Phase 2 (D-444): the optional proof-of-payment field (record/R_payments.js). The photo stays in memory, is read once so empty Paid and Reference lines can be filled, and is uploaded only after the save.
   No build step; plain script; every top-level name is inside this closure. */
(function () {
  'use strict';

  // ------------------------------------------------------------------------------------------------ constants and pure helpers (tested)
  var HOUR = 3600000, DAY = 86400000;
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var AIRBNB_URL = 'https://www.airbnb.com/multicalendar/1523827999359515793'; // Cascade's listing (FACTS); on a phone an airbnb.com link opens the Airbnb app if it is installed
  var RPC = 'record_offline_booking_v1', CTX_FN = 'staff-reply-context';
  var RPC_TIMEOUT_MS = 30000, CTX_TIMEOUT_MS = 15000;
  var PSID_RE = /^[A-Za-z0-9_.:-]{1,64}$/, UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var OVER_ALLOWED = 1000;                       // contract B1: 0 < paid <= total + 1000
  var CHANNELS = [['facebook', '💬', 'Facebook'], ['walk_in', '🚶', 'Walk-in'], ['phone', '📞', 'Phone'], ['other', '✳️', 'Other']];
  var PAID_BY = [['gcash', 'GCash'], ['bank', 'Bank'], ['cash', 'Cash'], ['other', 'Other']];
  var OUTCOMES = ['recorded', 'conflict', 'thread_has_pending', 'thread_linked_other', 'reference_reused', 'reference_required', 'note_required', 'amount_required', 'invalid_input', 'invalid_state', 'denied'];
  var CONFLICT_REASONS = ['airbnb_stay', 'direct_booking', 'brownout_hold', 'labelled_block', 'manual_block', 'active_hold'];
  var SRC_WORDS = { booking: 'from the booking', chat: 'from the chat', facebook: 'from Facebook', quote: 'from the quote', receipt: 'from the receipt' };
  var SAVED_IDS = 'This updates on its own';
  var UPDATES = ['Calendar and turnover day', 'Booking site and Cassy stop offering these nights', 'Guest record and the “No ID yet” reminder', 'Cleaning schedule and meter check', 'Income and occupancy'];

  var clock = function () { return Date.now(); };
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function isArr(a) { return Object.prototype.toString.call(a) === '[object Array]'; }
  function trim(s) { return String(s == null ? '' : s).replace(/^\s+|\s+$/g, ''); }
  function blank(s) { var t = trim(s); return t ? t : null; }
  function canRecord(role) { return role === 'owner' || role === 'admin'; }

  // Asia/Manila is UTC+8 with no daylight saving. Every "today" and every day label comes from here, never from the phone's own zone.
  function manilaDay(ms) { return new Date(ms + 8 * HOUR).toISOString().slice(0, 10); }
  function manilaTime(ms) { var d = new Date(ms + 8 * HOUR), h = d.getUTCHours(), h12 = h % 12 || 12; return h12 + ':' + pad2(d.getUTCMinutes()) + ' ' + (h >= 12 ? 'pm' : 'am'); }
  function isoOk(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && new Date(Date.parse(s + 'T00:00:00Z')).toISOString().slice(0, 10) === s; }
  function dayMs(iso) { return Date.parse(iso + 'T00:00:00Z'); }
  function addDays(iso, n) { return new Date(dayMs(iso) + n * DAY).toISOString().slice(0, 10); }
  function nightsBetween(a, b) { return Math.round((dayMs(b) - dayMs(a)) / DAY); }
  function dowOf(iso) { return DOW[new Date(dayMs(iso)).getUTCDay()]; }
  function monOf(iso) { return MON[+iso.slice(5, 7) - 1]; }
  function dayShort(iso) { return dowOf(iso) + ' ' + monOf(iso) + ' ' + (+iso.slice(8, 10)); }   // Fri Dec 12
  function rangeLabel(a, b) { // Dec 12 → 14, or Dec 30 → Jan 2 across a month
    if (!isoOk(a) || !isoOk(b)) return '';
    return monOf(a) + ' ' + (+a.slice(8, 10)) + ' → ' + (a.slice(0, 7) === b.slice(0, 7) ? '' : monOf(b) + ' ') + (+b.slice(8, 10));
  }
  function rangeCompact(a, b) { return !isoOk(a) || !isoOk(b) ? '' : monOf(a) + ' ' + (+a.slice(8, 10)) + '–' + (a.slice(0, 7) === b.slice(0, 7) ? '' : monOf(b) + ' ') + (+b.slice(8, 10)); }
  function nightWord(n) { return n + (n === 1 ? ' night' : ' nights'); }

  function fmtMoney(n) {
    if (typeof n !== 'number' || !isFinite(n)) return '';
    var neg = n < 0, v = Math.abs(n), whole = Math.floor(v), cents = Math.round((v - whole) * 100);
    if (cents === 100) { whole += 1; cents = 0; }
    return (neg ? '-' : '') + '₱' + String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (cents ? '.' + pad2(cents) : '');
  }
  function parseMoney(v) { // "5,400", "₱5400", "5400.50" -> number; anything else -> null (unknown is never 0)
    var s = String(v == null ? '' : v).replace(/[₱,\s]/g, '');
    return /^\d+(\.\d{1,2})?$/.test(s) ? parseFloat(s) : null;
  }
  function moneyStr(v) { var n = typeof v === 'number' ? v : parseMoney(v); return n == null ? null : (n === Math.floor(n) ? String(n) : String(Math.round(n * 100) / 100)); }

  // The method the server's core expects (contract B1): GCash on a Facebook chat is messenger_gcash; GCash any other way is gcash_qr.
  function methodFor(channel, paidBy) {
    if (paidBy === 'gcash') return channel === 'facebook' ? 'messenger_gcash' : 'gcash_qr';
    if (paidBy === 'bank') return 'bank';
    if (paidBy === 'cash') return 'cash';
    return 'other';
  }

  // The nights of [checkin, checkout) that no Airbnb block covers. [] = every night is covered; null = unknown (no calendar rows read), so no line is drawn.
  // A row counts when it is an Airbnb row (a block or a stay) that is not cancelled; two blocks cover together.
  // D-463: `from` (a Manila day) is the first night that counts: nights before it are never listed, and a stay already under way counts only its remaining nights. No `from` = every night.
  function airbnbBlockMissing(booking, rows, from) {
    var a = booking && (booking.checkin || booking.checkin_date), b = booking && (booking.checkout || booking.checkout_date);
    if (!isoOk(a) || !isoOk(b) || b <= a) return null;
    if (!isArr(rows)) return null;
    if (isoOk(from) && a < from) a = from; // a stay wholly in the past has no nights left: [] below
    var out = [];
    for (var d = a; d < b; d = addDays(d, 1)) {
      var covered = false;
      for (var i = 0; i < rows.length && !covered; i++) {
        var r = rows[i];
        if (!r || r.source !== 'airbnb' || r.status === 'cancelled' || (r.status !== 'blocked' && r.status !== 'confirmed')) continue;
        if (isoOk(r.checkin_date) && isoOk(r.checkout_date) && r.checkin_date <= d && d < r.checkout_date) covered = true;
      }
      if (!covered) out.push(d);
    }
    return out;
  }
  function runsOf(nights) { // ['12-12','12-13','12-15'] -> [{from, to}] where to is the check-out day of the run
    var runs = [];
    (nights || []).forEach(function (n) { var last = runs[runs.length - 1]; if (last && last.to === n) last.to = addDays(n, 1); else runs.push({ from: n, to: addDays(n, 1) }); });
    return runs;
  }
  function nightsWords(nights) { // Dec 12 and 13 / Dec 12, 13 and 14 / Dec 30 and Jan 1
    var parts = (nights || []).map(function (n, i, all) { return i === 0 || n.slice(0, 7) !== all[i - 1].slice(0, 7) ? monOf(n) + ' ' + (+n.slice(8, 10)) : String(+n.slice(8, 10)); });
    return parts.length < 2 ? parts.join('') : parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1];
  }

  // The form -> the RPC arguments (contract B1), exactly the p_ names. Empty text is null, never ''. The method is derived, never typed.
  function recordBody(f) {
    f = f || {};
    var over = isArr(f.override) && f.override.length ? f.override.slice() : null;
    return {
      p_property_id: f.propertyId || null, p_checkin: f.checkin || null, p_checkout: f.checkout || null, p_channel: f.channel || null,
      p_guest_name: trim(f.name), p_guest_phone: blank(f.phone), p_guest_email: blank(f.email), p_pax: /^\d+$/.test(trim(f.pax)) ? parseInt(trim(f.pax), 10) : null,
      p_total: parseMoney(f.total), p_paid: parseMoney(f.paid), p_method: methodFor(f.channel, f.paidBy),
      p_reference: blank(f.reference), p_note: blank(f.note), p_psid: blank(f.psid),
      p_send_confirmation: !!f.send, p_override_block_uids: over, p_idempotency_key: f.key || null
    };
  }

  // The form's own checks, before Review. They mirror the server's (B1 step 1) so a typo is caught on the phone; the server checks them again.
  function validateForm(f, todayIso) {
    f = f || {}; var e = {}, total = parseMoney(f.total), paid = parseMoney(f.paid), pax = /^\d+$/.test(trim(f.pax)) ? parseInt(trim(f.pax), 10) : null;
    if (!isoOk(f.checkin)) e.checkin = 'Pick the check-in date.';
    if (!isoOk(f.checkout)) e.checkout = 'Pick the check-out date.';
    else if (isoOk(f.checkin) && f.checkout <= f.checkin) e.checkout = 'Check-out must be after check-in.';
    else if (isoOk(todayIso) && f.checkout <= todayIso) e.checkout = 'This stay is already over.';
    if (!CHANNELS.some(function (c) { return c[0] === f.channel; })) e.channel = 'Pick how the guest booked.';
    if (!PAID_BY.some(function (p) { return p[0] === f.paidBy; })) e.paidBy = 'Pick how it was paid';
    if (!trim(f.name)) e.name = 'Type the guest name.';
    if (pax == null || pax < 1 || pax > 4) e.pax = 'Guests: 1 to 4.';
    if (total == null || total <= 0) e.total = 'Type the total price.';
    if (paid == null || paid <= 0) e.paid = 'Type what was paid.';
    else if (total != null && total > 0 && paid > total + OVER_ALLOWED) e.paid = 'Paid is over the total by more than ' + fmtMoney(OVER_ALLOWED) + '. Check the amount.';
    if ((f.paidBy === 'gcash' || f.paidBy === 'bank') && !trim(f.reference)) e.reference = 'Type the reference from the receipt.';
    if (f.paidBy === 'cash' && !trim(f.note)) e.note = 'Cash needs a note: who received it.';
    if (trim(f.email) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trim(f.email))) e.email = 'That e-mail looks wrong.';
    return e;
  }

  var FIELD_WORDS = { checkin: 'check-in date', checkout: 'check-out date', name: 'guest name', phone: 'phone number', email: 'e-mail', pax: 'number of guests', total: 'total price', paid: 'amount paid', channel: 'booked-through choice', paidBy: 'payment method', reference: 'reference', note: 'note' };
  function formField(field) { // the server's field name -> the form's
    var k = String(field || '').replace(/^p_/, '').replace(/^guest_/, '');
    return { checkin: 'checkin', checkout: 'checkout', name: 'name', phone: 'phone', email: 'email', pax: 'pax', total: 'total', paid: 'paid', channel: 'channel', method: 'paidBy', reference: 'reference', note: 'note' }[k] || null;
  }

  // Every outcome the server can return (contract B1) in plain words. kind: ok | bad | warn | info. Unknown outcomes say so and claim nothing was saved.
  function outcomeText(r) {
    r = r || {}; var o = r.outcome;
    if (r.ok === true && o === 'recorded') return { kind: 'ok', title: 'Booking saved', text: r.already_processed ? 'This booking was already saved earlier. Nothing was added twice.' : 'It is on the calendar.' };
    if (o === 'conflict') {
      var why = { airbnb_stay: 'An Airbnb guest already has some of these nights.', direct_booking: 'Another direct booking already has some of these nights.', brownout_hold: 'A brownout hold covers some of these nights. Remove the hold first.',
        manual_block: 'A hold you or the team put on the calendar covers some of these nights. Remove that hold first, or change the dates.',
        labelled_block: 'An Airbnb block with its own label covers these nights. Tick the blocks to replace, or change the dates.', active_hold: 'A booking request is holding these nights. Confirm or decline it first.' }[r.reason];
      return { kind: 'bad', title: 'These dates are taken', text: (why || 'The calendar already has something on these nights.') + ' Nothing was saved.' };
    }
    if (o === 'thread_has_pending') return { kind: 'info', title: 'A request is waiting in this chat', text: 'This guest already asked to book. Confirm that request instead of logging a new one.' };
    if (o === 'thread_linked_other') return { kind: 'warn', title: 'This chat is linked to another stay', text: 'That stay has not ended, and a new booking here would cut its messages. Log this one from the calendar instead.' };
    if (o === 'reference_reused') return { kind: 'bad', title: 'That reference was used before', text: 'It belongs to an earlier booking' + (r.prior_ref ? ' (' + String(r.prior_ref).replace(/-/g, ' ') + ')' : '') + '. Check the receipt. Nothing was saved.', field: 'reference' };
    if (o === 'reference_required') return { kind: 'bad', title: 'Reference needed', text: 'Type the reference from the receipt.', field: 'reference' };
    if (o === 'note_required') return { kind: 'bad', title: 'Note needed', text: 'Cash needs a note: who received it.', field: 'note' };
    if (o === 'amount_required') return { kind: 'bad', title: 'Amount needed', text: 'Type the total price and what was paid.', field: 'total' };
    if (o === 'invalid_input' && r.field === 'idempotency_key') return { kind: 'bad', title: 'Start again', text: 'This save was already used for another booking. Close and start again. Nothing was saved.' };
    if (o === 'invalid_input') { var ff = formField(r.field); return { kind: 'bad', title: 'Check the form', text: ff ? 'Check the ' + FIELD_WORDS[ff] + '. Nothing was saved.' : 'Something in the form was not accepted. Nothing was saved.', field: ff }; }
    if (o === 'invalid_state') return { kind: 'bad', title: 'This booking changed', text: 'It was saved earlier but is no longer confirmed, so it was not saved again. Check the calendar before logging it again.' };
    if (o === 'denied') return { kind: 'bad', title: 'Not allowed', text: 'Only the owner and admin can log a booking.' };
    if (o === 'network') return { kind: 'bad', title: 'Not confirmed', text: 'The connection dropped before an answer came. Tap Save again: it will not make a second booking.' };
    return { kind: 'bad', title: 'Not saved', text: 'The server did not accept this' + (o ? ' (' + String(o).slice(0, 40) + ')' : '') + '. Nothing was saved.' };
  }

  // staff-reply-context -> the values to put in the form, each with the source it came from (contract B5). A missing value stays missing; a past date is the server's to drop.
  function contextFill(ctx) {
    var out = { f: {}, src: {}, readAt: null, stale: false, differs: false, stage: null, link: 'none' };
    if (!ctx || ctx.ok === false || !ctx.values) return out;
    var v = ctx.values;
    function take(key, name, conv) {
      var x = v[key]; if (!x || x.v == null || x.v === '') return;
      var val = conv(x.v); if (val == null || val === '') return;
      out.f[name] = val; out.src[name] = x.src || null;
    }
    take('checkin_date', 'checkin', function (s) { s = String(s).slice(0, 10); return isoOk(s) ? s : null; });
    take('checkout_date', 'checkout', function (s) { s = String(s).slice(0, 10); return isoOk(s) ? s : null; });
    take('first_name', 'name', function (s) { return trim(s) || null; });
    take('guests', 'pax', function (s) { var n = parseInt(s, 10); return n >= 1 && n <= 4 ? String(n) : null; });
    take('total', 'total', function (s) { var n = parseMoney(s); return n != null && n > 0 ? moneyStr(n) : null; });
    take('paid', 'paid', function (s) { var n = parseMoney(s); return n != null && n > 0 ? moneyStr(n) : null; });
    var at = ctx.read_at ? Date.parse(ctx.read_at) : NaN;
    out.readAt = isFinite(at) ? at : null; out.stale = ctx.stale === true; out.differs = ctx.picked_differs_from_thread === true; out.stage = ctx.stage || null; out.link = ctx.link || 'none';
    return out;
  }

  // The amber "Not blocked on Airbnb yet" line (frame A4, and the day sheet and Today). nights = the uncovered nights, oldest first. Copy and the link are plain data-ra buttons.
  function airbnbLine(nights, opts) {
    if (!isArr(nights) || !nights.length) return '';
    opts = opts || {}; var runs = runsOf(nights), first = runs[0], lastRun = runs[runs.length - 1];
    var span = runs.map(function (r) { return dayShort(r.from) + ' → ' + dayShort(r.to) + ' · ' + nightWord(nightsBetween(r.from, r.to)); }).join(' ; ');
    var copy = 'Block on Airbnb: ' + runs.map(function (r) { return dayShort(r.from) + ' → ' + dayShort(r.to) + ' (' + nightWord(nightsBetween(r.from, r.to)) + ')'; }).join('; ');
    var who = opts.who ? '<span class="num">' + esc(opts.who) + '</span>' : '';
    return '<div class="RB_air' + (opts.cls ? ' ' + opts.cls : '') + '" role="status"><span>▲ <b>Not blocked on Airbnb yet</b></span>' + who + '<span class="num">' + esc(span) + '</span>' +
      '<div class="RB_col"><a class="btn btn-primary btn-sm" href="' + AIRBNB_URL + '" target="_blank" rel="noopener noreferrer">' + ic('calendar') + 'Airbnb calendar' + ic('ext') + '</a>' +
      '<button class="btn btn-secondary btn-sm" type="button" data-ra="copy" data-rc="' + esc(copy) + '">' + ic('clip') + 'Copy dates</button></div>' +
      '<span class="help">In Airbnb: Calendar → tap ' + esc(nightsWords(nights)) + ' → Block nights. This line clears by itself after the next sync.</span></div>';
  }
  function ic(name, size) { try { return typeof window !== 'undefined' && typeof window.ICON === 'function' ? window.ICON(name, size || 's16') : ''; } catch (e) { return ''; } }

  // ------------------------------------------------------------------------------------------------ demo (offline: no network call anywhere on these paths)
  function demoContext(nowMs) {
    var t = manilaDay(nowMs);
    return { ok: true, stage: 'awaiting_payment', link: 'none', booking: null, stale: false, picked_differs_from_thread: false, read_at: new Date(nowMs).toISOString(), values: {
      first_name: { v: 'Maria', src: 'facebook', at: null }, checkin_date: { v: addDays(t, 14), src: 'chat', at: null }, checkout_date: { v: addDays(t, 16), src: 'chat', at: null },
      guests: { v: 2, src: 'chat', at: null }, total: { v: 5400, src: 'quote', at: null }, paid: { v: null, src: null, at: null }, deposit: { v: 2000, src: 'quote', at: null } } }; // deposit is the refundable security deposit, never the amount paid
  }
  function demoResult(body, uncovered, nowMs) {
    var id = 'demo0000-0000-4000-8000-' + pad2(Math.floor(nowMs / 1000) % 100) + '0000000000'.slice(2);
    var total = body.p_total || 0, paid = body.p_paid || 0;
    return { ok: true, outcome: 'recorded', already_processed: false, booking_id: id, booking_ref: 'DIR-DEMO0001', checkin: body.p_checkin, checkout: body.p_checkout, guest_name: body.p_guest_name,
      balance: Math.max(0, total - paid), blocks_relabelled: [], airbnb_nights_uncovered: isArr(uncovered) ? uncovered : null, block_runs_past_stay: false, finance_review_id: null };
  }

  // ------------------------------------------------------------------------------------------------ mounted sheet
  var S = null, GEN = 0, HOST = null, listening = false;

  function newKey() { // 16 to 100 characters (contract B1); made once when the sheet opens
    var hex = '';
    try { if (typeof crypto !== 'undefined' && crypto.getRandomValues) { var a = new Uint8Array(16); crypto.getRandomValues(a); for (var i = 0; i < a.length; i++) hex += pad2(0).slice(0, 0) + (a[i] < 16 ? '0' : '') + a[i].toString(16); } } catch (e) { hex = ''; }
    while (hex.length < 32) hex += Math.floor(Math.random() * 16).toString(16);
    return 'rb-' + hex;
  }
  function nowMs() { return clock(); }
  function el(id) { try { return typeof document !== 'undefined' && document.getElementById ? document.getElementById(id) : null; } catch (e) { return null; } }
  function tell(m) { try { if (S && S.opts.toast) S.opts.toast(m); else if (HOST) { var h = HOST({}); if (h && h.toast) h.toast(m); } } catch (e) { /* no toast */ } }
  function say(m) { try { var l = el('rb-live'); if (l) l.textContent = m || ''; } catch (e) { /* ok */ } }
  function rowsNow() { try { var o = S && S.opts; return o && typeof o.calRows === 'function' ? o.calRows() : o && isArr(o.rows) ? o.rows : null; } catch (e) { return null; } }

  function timed(start, ms) { // resolves, never throws; a late answer is ignored
    return new Promise(function (resolve) {
      var done = false, t = setTimeout(function () { fin({ timeout: true }); }, ms);
      function fin(r) { if (done) return; done = true; clearTimeout(t); resolve(r); }
      try { start(fin); } catch (e) { fin({ thrown: e }); }
    });
  }
  function callRpc(client, name, args) {
    return timed(function (fin) { Promise.resolve(client.rpc(name, args)).then(function (r) { fin(r || { data: null, error: null }); }, function (e) { fin({ data: null, error: e || { message: 'failed to fetch' } }); }); }, RPC_TIMEOUT_MS)
      .then(function (r) { return r.timeout || r.thrown ? { data: null, error: { message: r.timeout ? 'timeout' : 'failed' } } : r; });
  }
  function callFn(client, name, body) {
    return timed(function (fin) { Promise.resolve(client.functions.invoke(name, { body: body })).then(function (r) { r = r || {}; fin(r.error ? { ok: false } : { ok: !!(r.data && r.data.ok !== false), data: r.data }); }, function () { fin({ ok: false }); }); }, CTX_TIMEOUT_MS)
      .then(function (r) { return r.timeout || r.thrown ? { ok: false } : r; });
  }

  function host(over) { // the shell's defaults (client, role, property, calendar rows, toast, navigate, refresh) with this call's own values on top
    var base = {}, k; try { base = HOST ? HOST(over || {}) || {} : {}; } catch (e) { base = {}; }
    var first = base.onSaved;
    for (k in (over || {})) if (Object.prototype.hasOwnProperty.call(over, k)) base[k] = over[k];
    if (typeof first === 'function' && typeof base.onSaved === 'function' && base.onSaved !== first) { var second = base.onSaved; base.onSaved = function (a, b) { try { first(a, b); } catch (e) { /* the refresh is a courtesy */ } second(a, b); }; }
    return base;
  }

  function open(opts) {
    opts = opts || {};
    if (!canRecord(opts.role)) return false;
    if (S) closeNow(true);
    var today = manilaDay(nowMs()), psid = typeof opts.psid === 'string' && PSID_RE.test(opts.psid) ? opts.psid : '';
    var ci = isoOk(opts.checkin) ? opts.checkin : '', co = isoOk(opts.checkout) && ci && opts.checkout > ci ? opts.checkout : (ci ? addDays(ci, 1) : '');
    S = { opts: opts, gen: ++GEN, step: 'form', key: newKey(), psid: psid, busy: false, edited: {}, touched: false, errs: {}, banner: null, hint: '', result: null, blocks: [], pick: {}, saved: null, opener: null,
      ctx: { state: psid ? 'loading' : 'none', readAt: null, stale: false }, src: {}, today: today,
      f: { channel: opts.channel && CHANNELS.some(function (c) { return c[0] === opts.channel; }) ? opts.channel : (psid ? 'facebook' : ''), checkin: ci, checkout: co, name: trim(opts.name), phone: trim(opts.phone), pax: '', email: trim(opts.email), total: '', paid: '', paidBy: '', reference: '', note: '', send: false } };
    try { S.opener = typeof document !== 'undefined' ? document.activeElement : null; } catch (e) { S.opener = null; }
    S.gm = GM() ? GM().make() : null; // the list of past guests under the name; it never keeps a guest id
    S.idl = IDC() ? IDC().make() : null; // BS2: the in-place Add ID photo on the result screen
    S.proof = PF() ? PF().make() : null; // proof of payment (phase 2): memory only, gone when the sheet closes
    var root = ensureRoot(); if (!root) { S = null; return false; }
    try { var app = el('app'); if (app && app.setAttribute) app.setAttribute('inert', ''); } catch (e) { /* ok */ }
    draw(); root.sheet.classList.add('on'); root.sheet.setAttribute('aria-hidden', 'false'); root.scrim.classList.add('on');
    focusHead();
    if (psid) loadContext();
    return true;
  }

  function ensureRoot() {
    var sheet = el('rb-sheet');
    if (sheet && S && S.root) return S.root;
    if (typeof document === 'undefined') return null;
    var scrim = el('rb-scrim'), body = el('rb-body');
    if (!sheet) {
      scrim = document.createElement('div'); scrim.className = 'scrim'; scrim.id = 'rb-scrim'; scrim.setAttribute('data-ra', 'scrim'); document.body.appendChild(scrim);
      sheet = document.createElement('div'); sheet.className = 'sheet RB_sheet'; sheet.id = 'rb-sheet'; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-labelledby', 'rb-h'); sheet.setAttribute('aria-hidden', 'true');
      var grab = document.createElement('div'); grab.className = 'E_grab'; grab.setAttribute('aria-hidden', 'true'); sheet.appendChild(grab);
      var live = document.createElement('div'); live.className = 'sr'; live.id = 'rb-live'; live.setAttribute('role', 'status'); live.setAttribute('aria-live', 'polite'); sheet.appendChild(live);
      body = document.createElement('div'); body.id = 'rb-body'; sheet.appendChild(body); document.body.appendChild(sheet);
    }
    S.root = { sheet: sheet, scrim: scrim || el('rb-scrim'), body: body || el('rb-body') };
    return S.root;
  }
  function focusHead() { try { var h = el('rb-h'); if (h && h.focus) h.focus(); } catch (e) { /* a courtesy */ } }
  function dirty() { return !!(S && S.touched && S.step !== 'result'); }

  function closeNow(quiet) {
    var st = S; if (!st) return; S = null; try { if (st.gm && GM()) GM().reset(st.gm); } catch (e) { /* ok */ } // a late answer finds no state and is dropped; everything typed or read from the chat goes with it
    try { if (st.root) { st.root.sheet.classList.remove('on'); st.root.sheet.setAttribute('aria-hidden', 'true'); st.root.scrim.classList.remove('on'); if (st.root.body) st.root.body.innerHTML = ''; } } catch (e) { /* ok */ }
    try { var app = el('app'); if (app && app.removeAttribute) app.removeAttribute('inert'); } catch (e) { /* ok */ }
    if (!quiet) { try { var o = st.opener; if (o && o.isConnected !== false && o.focus && (typeof document === 'undefined' || o !== document.body)) o.focus(); } catch (e) { /* ok */ } }
  }
  // ---- proof of payment: the field lives in record/R_payments.js; without that file the form works as before ----
  function GM() { try { return typeof window !== 'undefined' && window.R_guestmatch ? window.R_guestmatch : null; } catch (e) { return null; } } // returning-guest autofill (record/R_guestmatch.js); without that file the form works as before
  function gmCtl(st) {
    return { demo: !!st.opts.demo, client: function () { return st.opts.client; }, propertyId: function () { return st.opts.propertyId; }, alive: function () { return S === st; }, redraw: function () { if (S === st) draw(); },
      fill: function (name, phone, email) { if (S !== st) return; st.f.name = name; st.f.phone = phone; st.f.email = email; st.edited.name = st.edited.phone = st.edited.email = true; st.touched = true; st.refocus = 'rb-f-name'; draw(); say('Filled from a past guest. Check each line.'); },
      clear: function () { if (S !== st) return; st.f.phone = ''; st.f.email = ''; st.refocus = 'rb-f-phone'; draw(); } };
  }
  function PF() { try { return typeof window !== 'undefined' && window.R_Payments ? window.R_Payments.proof : null; } catch (e) { return null; } }
  function IDC() { try { return typeof window !== 'undefined' && window.R_Payments ? window.R_Payments.idc : null; } catch (e) { return null; } } // the ID photo control is shared with the Payments block
  function idHref(id) { return './guest/?for=id#' + encodeURIComponent('direct:' + id); }
  function idCtl(st) {
    var bid = function () { return st.result && st.result.booking_id; };
    return { I: st.idl, pfx: 'rb-id', demo: !!st.opts.demo, client: function () { return st.opts.client; }, bookingId: bid, alive: function () { return S === st; },
      redraw: function () { if (S !== st) return; if (st.idl.st === 'ok') st.refocus = 'rb-done'; draw(); }, say: function (m) { if (S === st) say(m); }, href: function () { return idHref(bid()); } };
  }
  function subOpen() { return !!(S && S.proof && PF() && PF().sub(S.proof)); } // the pick-from-chat or view screen is on top of the form
  function proofHolds() { return !!(S && S.proof && PF() && (PF().busy(S.proof) || PF().blocked(S.proof))); } // still reading, or a receipt used before
  function proofCtl(st) {
    return { P: st.proof, pfx: 'rb-pf', attr: 'data-ra', demo: !!st.opts.demo, client: function () { return st.opts.client; }, propertyId: function () { return st.opts.propertyId; }, psid: function () { return st.psid; },
      alive: function () { return S === st; }, redraw: function () { if (S === st) draw(); }, say: function (m) { if (S === st) say(m); },
      expect: function () { return st.src.paid === 'receipt' && !st.edited.paid ? null : { amount: parseMoney(st.f.paid), label: 'Paid' }; }, // a figure copied from the receipt cannot "match" it
      onNew: function () { ['paid', 'reference'].forEach(function (k) { if (st.src[k] === 'receipt') { if (!st.edited[k]) st.f[k] = ''; delete st.src[k]; } }); st.touched = true; },
      onRead: function (r) {
        [['paid', r.amount != null ? String(r.amount) : ''], ['reference', r.reference || '']].forEach(function (p) { if (p[1] && !st.edited[p[0]] && !trim(st.f[p[0]])) { st.f[p[0]] = p[1]; st.src[p[0]] = 'receipt'; delete st.errs[p[0]]; } });
      },
      lost: function () { var t = st.opts.toast; if (t) t('The booking is saved, but the receipt was not attached.'); } };
  }
  function tryClose() { // Escape and a tap on the scrim never throw away what was typed
    if (!S) return; if (subOpen()) { PF().act(proofCtl(S), 'pf-back'); return; }if (dirty() && !S.busy) { S.hint = 'Close with the Close button to discard what you typed.'; draw(); say(S.hint); return; } if (!S.busy) closeNow(false);
  }

  // ---- reading the chat (staff-reply-context). Optional: a failure leaves the form empty and usable. ----
  function loadContext() {
    var st = S, o = st.opts, p;
    if (o.demo) p = Promise.resolve({ ok: true, data: demoContext(nowMs()) });
    else if (!o.client || !o.client.functions || !o.client.functions.invoke) p = Promise.resolve({ ok: false });
    else p = callFn(o.client, CTX_FN, { psid: st.psid });
    p.then(function (r) {
      if (S !== st) return;
      if (!r || !r.ok) { st.ctx = { state: 'fail' }; draw(); return; }
      var fill = contextFill(r.data);
      Object.keys(fill.f).forEach(function (k) { if (!st.edited[k] && !trim(st.f[k])) { st.f[k] = fill.f[k]; st.src[k] = fill.src[k]; } });
      st.ctx = { state: 'ok', readAt: fill.readAt, stale: fill.stale, differs: fill.differs, count: Object.keys(fill.f).length };
      draw(); say(st.ctx.count ? 'Filled in from the chat.' : '');
    });
  }

  // ---- drawing ----
  function srcTag(name) { var s = S.src[name]; return s && !S.edited[name] && SRC_WORDS[s] ? '<span class="RB_src">' + esc(SRC_WORDS[s]) + '</span>' : ''; }
  function errLine(name) { return S.errs[name] ? '<span class="err" id="rb-e-' + name + '" role="alert">' + ic('alert') + esc(S.errs[name]) + '</span>' : ''; }
  function field(name, label, inner, cls) { return '<div class="field' + (cls ? ' ' + cls : '') + '"><label class="lbl" for="rb-f-' + name + '">' + label + srcTag(name) + '</label>' + inner + errLine(name) + '</div>'; }
  function inp(name, o) {
    o = o || {}; var bad = !!S.errs[name];
    return '<div class="input' + (bad ? ' RB_bad' : '') + (o.money ? ' RB_money' : '') + '">' + (o.pre ? '<span aria-hidden="true">' + o.pre + '</span>' : '') +
      '<input id="rb-f-' + name + '" data-rf="' + name + '" type="' + (o.type || 'text') + '" value="' + esc(S.f[name]) + '"' + (o.mode ? ' inputmode="' + o.mode + '"' : '') + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : '') +
      (o.max ? ' maxlength="' + o.max + '"' : '') + (o.min ? ' min="' + o.min + '"' : '') + (o.cap ? ' autocapitalize="' + o.cap + '"' : '') + ' autocomplete="off"' + (o.ad ? ' role="combobox" aria-autocomplete="list" aria-controls="rb-gm" aria-expanded="true"' + (o.ad.sel >= 0 ? ' aria-activedescendant="rb-gm-' + o.ad.sel + '"' : '') : '') + (bad ? ' aria-invalid="true" aria-describedby="rb-e-' + name + '"' : '') + (S.busy ? ' disabled' : '') + '></div>';
  }
  function head(title) { return '<div class="F_sheethead"><h2 class="ttl" id="rb-h" tabindex="-1">' + esc(title) + '</h2><button class="btn btn-secondary btn-sm RB_icb" type="button" data-ra="close" aria-label="Close"' + (S.busy ? ' disabled' : '') + '>' + ic('close') + '</button></div>'; }
  function box(kind, text, title) { return '<div class="' + (kind === 'ok' ? 'okbox' : kind === 'info' ? 'RB_from' : kind === 'warn' ? 'RB_stale' : 'errbox') + '" role="' + (kind === 'bad' ? 'alert' : 'status') + '">' + ic(kind === 'ok' ? 'check' : kind === 'info' ? 'info' : 'alert') + '<span>' + (title ? '<b>' + esc(title) + '</b> ' : '') + esc(text) + '</span></div>'; }

  function fromNote() {
    var c = S.ctx, h = '';
    if (!S.psid) return '';
    if (c.state === 'loading') return '<div class="RB_from" role="status">' + ic('sparkles') + '<span>Reading the chat…</span></div>';
    if (c.state === 'fail') return '<div class="RB_from" role="status">' + ic('info') + '<span>Could not read the chat. Fill in the lines by hand.</span></div>';
    if (c.state !== 'ok') return '';
    h += c.count ? '<div class="RB_from" role="note">' + ic('sparkles') + '<span>Filled in from the chat by Cassy. Check each line before saving.' + (c.readAt ? '<span class="help"><span class="RB_read">Read ' + esc(manilaTime(c.readAt)) + '</span></span>' : '') + '</span></div>'
      : '<div class="RB_from" role="note">' + ic('info') + '<span>Nothing to fill in from the chat. Fill in the lines by hand.</span></div>';
    if (c.differs) h += '<div class="RB_stale" role="status">' + ic('alert') + '<span>This booking is not the one linked to this chat. Check the dates and name.</span></div>';
    if (c.stale) h += '<div class="RB_stale" role="status">' + ic('alert') + '<span>The guest wrote again after Cassy’s notes. Check the dates and guests.</span></div>';
    return h;
  }

  function drawForm() {
    var f = S.f, nights = isoOk(f.checkin) && isoOk(f.checkout) && f.checkout > f.checkin ? nightsBetween(f.checkin, f.checkout) : 0, h = '';
    h += head('Log a booking') + '<div class="stack" style="margin-top:10px">' + fromNote();
    h += '<div class="field"><span class="lbl" id="rb-l-chan">Booked through</span><div class="RB_chips" id="rb-f-channel" tabindex="-1" role="group" aria-labelledby="rb-l-chan">' + CHANNELS.map(function (c) {
      return '<button class="chip" type="button" data-ra="chan" data-v="' + c[0] + '" aria-pressed="' + (f.channel === c[0]) + '"' + (S.busy ? ' disabled' : '') + '>' + c[1] + ' ' + c[2] + '</button>'; }).join('') + '</div>' + errLine('channel') + '</div>';
    h += '<div class="RB_two">' + field('checkin', 'Check-in', inp('checkin', { type: 'date' })) + field('checkout', 'Check-out', inp('checkout', { type: 'date', min: isoOk(f.checkin) ? addDays(f.checkin, 1) : '' })) + '</div>';
    if (nights) h += '<p class="help" style="margin:-4px 0 0">' + esc(dayShort(f.checkin) + ' → ' + dayShort(f.checkout) + ' · ' + nightWord(nights)) + '</p>';
    h += field('name', 'Guest name', inp('name', { cap: 'words', max: 80, ad: S.gm && GM() && S.gm.rows && S.gm.rows.length && !S.gm.closed ? S.gm : null })) + (S.gm && GM() ? GM().listHtml(S.gm) + GM().filledHtml(S.gm) : '');
    h += '<div class="RB_two">' + field('phone', 'Phone', inp('phone', { type: 'tel', mode: 'tel', max: 30 })) + field('pax', 'Guests', inp('pax', { mode: 'numeric', max: 1, ph: '1 to 4' })) + '</div>' + (S.gm && GM() ? GM().phoneNote(S.gm) : '');
    h += field('email', 'E-mail (optional)', inp('email', { type: 'email', mode: 'email', max: 120 }));
    h += '<div class="RB_two">' + field('total', 'Total price', inp('total', { mode: 'decimal', pre: '₱', money: true, max: 10 })) + field('paid', 'Paid', inp('paid', { mode: 'decimal', pre: '₱', money: true, max: 10 })) + '</div>';
    h += '<div class="RB_two">' + field('paidBy', 'Paid by', '<select class="sel" id="rb-f-paidBy" data-rf="paidBy" style="max-width:none;width:100%;text-align:left;text-align-last:left"' + (S.busy ? ' disabled' : '') + '>' + '<option value=""' + (f.paidBy ? '' : ' selected') + '>Choose</option>' + PAID_BY.map(function (p) { return '<option value="' + p[0] + '"' + (f.paidBy === p[0] ? ' selected' : '') + '>' + p[1] + '</option>'; }).join('') + '</select>') +
      field('reference', 'Reference', inp('reference', { max: 60, ph: f.paidBy === 'cash' ? 'Not needed for cash' : '' })) + '</div>';
    if (S.proof) h += PF().fieldHtml(proofCtl(S), { optional: true, fromChat: !!S.psid, expect: proofCtl(S).expect(), disabled: S.busy });
    h += field('note', 'Note', inp('note', { max: 200, ph: 'Needed for cash: who received it' }));
    h += '<button class="RB_switch" type="button" role="switch" data-ra="send" aria-checked="' + !!f.send + '"' + (S.busy ? ' disabled' : '') + '><span>Send confirmation<span class="help">You already confirmed in the chat</span></span><span class="RB_tog" aria-hidden="true"></span></button>';
    if (S.banner) h += box(S.banner.kind, S.banner.text, S.banner.title);
    if (S.hint) h += '<p class="help" role="status" style="margin:0">' + esc(S.hint) + '</p>';
    h += '<button class="btn btn-primary btn-block" type="button" data-ra="review"' + (S.busy || proofHolds() ? ' disabled' : '') + '>' + ic('check') + (S.proof && PF().busy(S.proof) ? 'Reading the receipt…' : 'Review and save') + '</button></div>';
    return h;
  }

  function summary() {
    var f = S.f, total = parseMoney(f.total), paid = parseMoney(f.paid), n = nightsBetween(f.checkin, f.checkout), bal = total - paid;
    var ch = CHANNELS.filter(function (c) { return c[0] === f.channel; })[0];
    var h = '<div class="RB_sum" style="margin-top:12px"><dl><dt>Guest</dt><dd>' + esc(trim(f.name)) + ' · ' + esc(trim(f.pax)) + (trim(f.pax) === '1' ? ' guest' : ' guests') + '</dd>' +
      '<dt>Stay</dt><dd>' + esc(rangeLabel(f.checkin, f.checkout)) + ' · ' + nightWord(n) + '</dd><dt>Through</dt><dd>' + esc(ch ? ch[2] : '') + '</dd>' +
      '<dt>Total</dt><dd class="RB_amt">' + esc(fmtMoney(total)) + '</dd>';
    if (bal > 0) h += '<dt>Paid</dt><dd class="RB_amt">' + esc(fmtMoney(paid)) + '</dd><dt>Balance</dt><dd class="RB_amt RB_owe">' + esc(fmtMoney(bal)) + ' owed</dd>';
    else h += '<dt>Paid</dt><dd class="RB_paid">✓ ' + esc(fmtMoney(paid)) + (bal === 0 ? ' · in full' : ' · ' + esc(fmtMoney(-bal)) + ' over the total') + '</dd>';
    var pb = PAID_BY.filter(function (p) { return p[0] === f.paidBy; })[0], rf = trim(f.reference);
    h += '<dt>Paid by</dt><dd>' + esc((pb ? pb[1] : '') + (rf && f.paidBy !== 'cash' ? ' · ref ' + (rf.length > 8 ? rf.slice(0, 8) + '…' : rf) : '')) + '</dd>';
    return h + '</dl></div>';
  }
  function drawReview() {
    var h = head('Save this booking?') + summary();
    h += '<p class="cap up" style="margin:14px 0 6px">' + SAVED_IDS + '</p><ul class="RB_list">' + UPDATES.map(function (u) { return '<li>' + esc(u) + '</li>'; }).join('') + '</ul>';
    if (S.f.send) h += '<p class="help" style="margin:10px 0 0">✉️ A confirmation message goes to the guest.</p>';
    else if (S.psid) h += '<p class="help" style="margin:10px 0 0">💬 You are handling this chat, so Cassy’s scheduled messages to this guest come to you as Telegram cards.</p>';
    if (S.banner) h += '<div style="margin-top:12px">' + box(S.banner.kind, S.banner.text, S.banner.title) + '</div>';
    h += '<div class="RB_cta"><button class="btn btn-primary" type="button" data-ra="save"' + (S.busy ? ' disabled aria-busy="true"' : '') + '>' + ic('check') + (S.busy ? 'Saving…' : 'Save booking') + '</button><button class="btn btn-secondary" type="button" data-ra="back"' + (S.busy ? ' disabled' : '') + '>Back</button></div>';
    return h;
  }
  function drawConflict() { // a labelled Airbnb block is in the way: the admin may tick the ones to replace (contract B1, p_override_block_uids)
    var t = outcomeText(S.result), h = head(t.title) + '<div style="margin-top:12px">' + box(t.kind, t.text) + '</div>' + (S.banner ? '<div style="margin-top:12px">' + box(S.banner.kind, S.banner.text, S.banner.title) + '</div>' : '');
    if (S.blocks.length) h += '<ul class="RB_blocks" style="margin-top:12px">' + S.blocks.map(function (b, i) {
      return '<li><label><input type="checkbox" data-ra="tick" data-v="' + i + '"' + (S.pick[b.uid] ? ' checked' : '') + (S.busy ? ' disabled' : '') + '><span>' + esc((b.reason ? 'Labelled “' + b.reason + '”' : 'Labelled block') + ' · ' + (isoOk(b.from) && isoOk(b.to) ? rangeLabel(b.from, b.to) : '')) + '</span></label></li>'; }).join('') + '</ul>';
    var any = S.blocks.some(function (b) { return S.pick[b.uid]; });
    h += '<div class="RB_cta">' + (S.blocks.length ? '<button class="btn btn-primary" type="button" data-ra="save"' + (any && !S.busy ? '' : ' disabled') + '>' + (S.busy ? 'Saving…' : 'Replace and save') + '</button>' : '<span></span>') + '<button class="btn btn-secondary" type="button" data-ra="back"' + (S.busy ? ' disabled' : '') + '>Change dates</button></div>';
    return h;
  }
  function drawPending() {
    var t = outcomeText(S.result);
    return head(t.title) + '<div style="margin-top:12px">' + box(t.kind, t.text) + '</div>' + (S.banner ? '<div style="margin-top:12px">' + box(S.banner.kind, S.banner.text, S.banner.title) + '</div>' : '') + '<div class="RB_cta"><button class="btn btn-primary" type="button" data-ra="inquiries">Open inquiries</button><button class="btn btn-secondary" type="button" data-ra="back">Back</button></div>';
  }
  function drawResult() {
    var r = S.result, sv = S.saved, ref = String(r.booking_ref || '').replace(/-/g, ' '), nights = r.airbnb_nights_uncovered, h = head('Booking saved');
    h += '<p class="RB_lead RB_leadi">' + ic('check') + '<span>' + esc((sv.name || 'Guest') + ' · ' + rangeLabel(sv.checkin, sv.checkout) + ' is on the calendar' + (ref ? ' · ' + ref : '')) + '</span></p>';
    if (r.already_processed) h += '<p class="help" style="margin:6px 0 0">This booking was already saved earlier. Nothing was added twice.</p>';
    if (sv.balance > 0) h += '<p class="help RB_owe RB_owe0 num" style="margin:6px 0 0">' + esc(fmtMoney(sv.balance)) + ' still owed</p>';
    var receipt = S.proof && PF() ? PF().resultHtml(proofCtl(S)) : '';
    if (receipt) h += '<div class="RB_col" style="margin-top:12px">' + receipt + '</div>';
    if (isArr(nights) && nights.length) h += '<div style="margin-top:12px">' + airbnbLine(nights) + '</div>';
    else if (r.block_runs_past_stay === true) h += '<p class="help" style="margin:10px 0 0">An Airbnb block on these dates runs longer than the stay. Check it in Airbnb.</p>';
    var idOk = UUID_RE.test(String(r.booking_id || '')) || !!S.opts.demo, idc = S.idl && IDC() && idOk ? idCtl(S) : null;
    if (idc) h += IDC().err(idc);
    h += '<p class="cap up RB_next">Next</p><div class="RB_col">';
    if (idc) h += IDC().ctl(idc, { sm: true });
    else if (UUID_RE.test(String(r.booking_id || '')) && !S.opts.demo) h += '<a class="btn btn-secondary btn-sm" href="' + idHref(r.booking_id) + '">' + ic('idcard') + 'Add guest IDs</a>'; // without the shared control the old link stays
    h += '<button class="btn btn-ghost btn-sm" type="button" id="rb-done" data-ra="close">' + (S.psid ? ic('chat') + 'Back to chat' : ic('checks') + 'Done') + '</button></div>';
    if (S.psid) h += '<p class="help" style="margin:10px 0 0">The chat now shows <span class="RB_thchip">✓ Booked · ' + esc(rangeCompact(sv.checkin, sv.checkout)) + '</span></p>';
    return h;
  }

  function draw() {
    if (!S || !S.root || !S.root.body) return;
    var st = S, keep = null, was = null;
    try { var ae = typeof document !== 'undefined' ? document.activeElement : null; was = st.root.sheet.getAttribute('data-rb-step'); if (ae && ae.id && /^rb-f-/.test(ae.id) && was === st.step) keep = { id: ae.id, a: ae.selectionStart, b: ae.selectionEnd }; } catch (e) { keep = null; }
    var h = st.step === 'form' && subOpen() ? PF().subHtml(proofCtl(st), trim(st.f.name)) : st.step === 'review' ? drawReview() :st.step === 'conflict' ? drawConflict() : st.step === 'pending' ? drawPending() : st.step === 'result' ? drawResult() : drawForm();
    st.root.body.innerHTML = h;
    st.root.sheet.setAttribute('data-rb-step', st.step);
    if (st.refocus) { var id = st.refocus; st.refocus = null; try { var n = el(id); if (n && n.focus) n.focus(); } catch (e) { /* ok */ } }
    else if (keep) { try { var k = el(keep.id); if (k && k.focus) { k.focus(); if (keep.a != null && k.setSelectionRange) k.setSelectionRange(keep.a, keep.b); } } catch (e) { /* a courtesy: the draw never fails over focus */ } }
  }
  function go(step, focus) { S.step = step; S.hint = ''; draw(); if (focus === false) return; focusHead(); try { var sh = S.root.sheet; if (sh) sh.scrollTop = 0; } catch (e) { /* ok */ } }

  // ---- actions ----
  function review() {
    if (proofHolds()) { say(PF().blocked(S.proof) ? 'This receipt was used before.' : 'Reading the receipt…'); return; }
    S.f.override = null; S.banner = null; S.hint = '';
    var e = validateForm(Object.assign({}, S.f), S.today); S.errs = e; var keys = Object.keys(e);
    if (keys.length) {
      S.banner = { kind: 'bad', text: 'Check the lines marked below.' }; S.refocus = 'rb-f-' + ['channel', 'checkin', 'checkout', 'name', 'pax', 'total', 'paid', 'paidBy', 'reference', 'note', 'email'].filter(function (k) { return e[k]; })[0]; draw(); say('Check the lines marked below.'); return;
    }
    S.banner = null; go('review');
  }
  function formBody() { var f = Object.assign({}, S.f, { propertyId: S.opts.propertyId, psid: S.psid, key: S.key, override: S.blocks.map(function (b) { return S.pick[b.uid] ? b.uid : null; }).filter(Boolean) }); return recordBody(f); }

  function save() {
    if (!S || S.busy) return;
    var st = S, body = formBody(); st.busy = true; st.banner = null; draw();
    var p;
    if (st.opts.demo) p = Promise.resolve({ data: demoResult(body, airbnbBlockMissing({ checkin: body.p_checkin, checkout: body.p_checkout }, rowsNow(), manilaDay(nowMs())), nowMs()), error: null }); // no network call on this path
    else if (!st.opts.client || !st.opts.client.rpc || !body.p_property_id) p = Promise.resolve({ data: null, error: { message: 'no connection' } });
    else p = callRpc(st.opts.client, RPC, body);
    p.then(function (r) { if (S === st) settle(r); });
  }
  function settle(r) {
    var st = S; st.busy = false; var d = r && r.data, o = d && d.outcome;
    if (r && r.error || !d || typeof d !== 'object') { st.banner = { kind: 'bad', text: outcomeText({ outcome: 'network' }).text }; if (st.step === 'review' || st.step === 'form') st.result = null; draw(); say(st.banner.text); return; }
    st.result = d;
    if (d.ok === true && o === 'recorded') {
      st.saved = { name: d.guest_name || trim(st.f.name), checkin: d.checkin || st.f.checkin, checkout: d.checkout || st.f.checkout, balance: typeof d.balance === 'number' ? d.balance : Math.max(0, (parseMoney(st.f.total) || 0) - (parseMoney(st.f.paid) || 0)) };
      if (!isArr(d.airbnb_nights_uncovered)) d.airbnb_nights_uncovered = airbnbBlockMissing({ checkin: st.saved.checkin, checkout: st.saved.checkout }, rowsNow(), manilaDay(nowMs()));
      st.touched = false; go('result'); say('Booking saved.');
      if (st.proof && st.proof.file) { // after the save, never before: the booking stays saved whatever happens to the upload. null payment id = the first payment row
        if (st.opts.demo || UUID_RE.test(String(d.booking_id || ''))) PF().store(proofCtl(st), d.booking_id, null);
        else { st.proof.up = 'fail'; st.proof.upCode = 'bad_answer'; st.proof.upMsg = 'The server did not say which booking it saved.'; st.proof.target = null; draw(); }
      }
      try { if (st.opts.onSaved) st.opts.onSaved(d, { name: st.saved.name, checkin: st.saved.checkin, checkout: st.saved.checkout, label: rangeCompact(st.saved.checkin, st.saved.checkout) }); } catch (e) { /* the refresh is a courtesy */ }
      return;
    }
    var t = outcomeText(d);
    if (o === 'thread_has_pending') { go('pending'); say(t.title); return; }
    if (o === 'conflict' && d.reason === 'labelled_block' && isArr(d.blocks) && d.blocks.length) { st.blocks = d.blocks.filter(function (b) { return b && typeof b.uid === 'string'; }); st.pick = {}; go('conflict'); say(t.title); return; }
    if (o === 'conflict') { st.blocks = []; go('conflict'); say(t.title); return; }
    st.banner = { kind: t.kind, text: t.text, title: t.title };
    if (t.field) { st.errs = {}; st.errs[t.field] = t.text; st.refocus = 'rb-f-' + t.field; }
    go('form', false); say(t.text);
  }

  function onClick(ev) {
    var t = ev && ev.target && ev.target.closest ? ev.target.closest('[data-ra]') : null; if (!t) return;
    var a = t.getAttribute('data-ra'), v = t.getAttribute('data-v');
    if (a === 'open') { // a day-sheet button: the shell's defaults plus this block's dates
      if (ev.preventDefault) ev.preventDefault();
      var o = host({ source: 'calendar', checkin: t.getAttribute('data-checkin') || '', checkout: t.getAttribute('data-checkout') || '' }); if (o && o.role) open(o); return;
    }
    if (a === 'copy') { copyText(t.getAttribute('data-rc') || '', function () { tell('Dates copied'); }); return; }
    if (!S) return;
    if (a === 'scrim') { tryClose(); return; }
    if (S.busy && a !== 'close') return;
    if (a === 'close') { if (!S.busy) { var up = S.proof && S.proof.up === 'busy' ? S.opts.toast : null; closeNow(false); if (up) up('The receipt is still uploading.'); } return; }
    if (a.indexOf('pf-') === 0) { if (S.proof && PF()) { S.hint = ''; PF().act(proofCtl(S), a, v); } return; }
    if (a === 'gm-pick') { if (S.gm && GM()) GM().pick(S.gm, gmCtl(S), +v); return; }
    if (a === 'gm-new') { if (S.gm && GM()) { GM().dismiss(S.gm); S.refocus = 'rb-f-name'; draw(); } return; }
    if (a === 'gm-not') { if (S.gm && GM()) GM().notThis(S.gm, gmCtl(S)); return; }
    if (a === 'chan') { if (CHANNELS.some(function (c) { return c[0] === v; })) { S.f.channel = v; S.touched = true; S.refocus = null; draw(); } return; }
    if ((a === 'send' || a === 'tick') && S.opts.haptic) { try { S.opts.haptic('tap'); } catch (e) { /* no haptics */ } }
    if (a === 'send') { S.f.send = !S.f.send; S.touched = true; draw(); return; }
    if (a === 'review') { review(); return; }
    if (a === 'back') { S.banner = null; S.blocks = []; S.pick = {}; go('form'); return; }
    if (a === 'save') { save(); return; }
    if (a === 'tick') { var b = S.blocks[+v]; if (b) { S.pick[b.uid] = !S.pick[b.uid]; draw(); } return; }
    if (a === 'inquiries') { var nav = S.opts.navigate, hadNav = typeof nav === 'function'; closeNow(true); if (hadNav) nav('#manage/inquiries'); return; }
  }
  function onInput(ev) {
    if (!S) return; var t = ev && ev.target; if (!t || !t.getAttribute) return;
    if (t.getAttribute('data-idf') === 'rb-id') { if (ev.type === 'change' && IDC() && S.idl && S.step === 'result' && t.files && t.files[0]) IDC().onFile(idCtl(S), t.files[0]); if (ev.type === 'change') { try { t.value = ''; } catch (e) { /* ok */ } } return; }
    if (t.getAttribute('data-pf-file') === 'rb-pf') { if (ev.type === 'change' && S.proof && PF() && !S.busy && S.step === 'form' && t.files && t.files[0]) PF().onFile(proofCtl(S), t.files[0]); return; }
    var n = t.getAttribute('data-rf'); if (!n || !(n in S.f)) return;
    S.f[n] = t.value; S.edited[n] = true; S.touched = true; S.hint = '';
    if (n === 'name' && S.gm && GM() && ev.type === 'input') GM().onName(S.gm, gmCtl(S), t.value);
    if (n === 'phone' && S.gm && GM() && S.gm.filled && !S.gm.phoneEdited) { GM().onPhone(S.gm); draw(); }
    if (n === 'paid' && S.proof && PF()) PF().updateMatch(proofCtl(S));
    if (ev.type === 'change' && n === 'paidBy') { S.refocus = 'rb-f-paidBy'; draw(); } // the reference hint depends on the method
    if (ev.type === 'change' && (n === 'checkin' || n === 'checkout')) { S.errs[n] = ''; draw(); } // the nights line under the dates follows the change; draw() keeps the focus
  }
  function onKey(ev) {
    if (!S || !ev) return;
    if (S.gm && GM() && ev.target && ev.target.id === 'rb-f-name' && GM().key(S.gm, gmCtl(S), ev.key)) { if (ev.preventDefault) ev.preventDefault(); return; }
    if (ev.key === 'Escape') tryClose();
  }
  function copyText(text, done) {
    function fallback() { try { var ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); var ok = document.execCommand && document.execCommand('copy'); document.body.removeChild(ta); if (ok) done(); } catch (e) { /* the text stays on screen to copy by hand */ } }
    try { if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(done, fallback); return; } } catch (e) { /* fall through */ }
    fallback();
  }
  function listen() {
    if (listening || typeof document === 'undefined' || !document.addEventListener) return; listening = true;
    document.addEventListener('click', onClick); document.addEventListener('input', onInput); document.addEventListener('change', onInput); document.addEventListener('keydown', onKey);
  }

  var api = {
    open: open, close: function () { closeNow(false); }, reset: function () { closeNow(true); }, // the shell calls reset on sign-out: nothing typed or read survives it
    setHost: function (fn) { HOST = typeof fn === 'function' ? fn : null; },
    openFrom: function (over) { var o = host(over || {}); return o && o.role ? open(o) : false; },
    isOpen: function () { return !!S; },
    _setClock: function (fn) { clock = fn || function () { return Date.now(); }; },
    _on: function (type, ev) { if (type === 'click') onClick(ev); else if (type === 'keydown') onKey(ev); else onInput(ev); },
    _state: function () { return S; },
    lib: { canRecord: canRecord, airbnbBlockMissing: airbnbBlockMissing, recordBody: recordBody, outcomeText: outcomeText, methodFor: methodFor, validateForm: validateForm, contextFill: contextFill, airbnbLine: airbnbLine,
      runsOf: runsOf, nightsWords: nightsWords, fmtMoney: fmtMoney, parseMoney: parseMoney, addDays: addDays, nightsBetween: nightsBetween, manilaDay: manilaDay, isoOk: isoOk, rangeLabel: rangeLabel, rangeCompact: rangeCompact, dayShort: dayShort,
      demoContext: demoContext, demoResult: demoResult, formField: formField, newKey: newKey, OUTCOMES: OUTCOMES, CONFLICT_REASONS: CONFLICT_REASONS, AIRBNB_URL: AIRBNB_URL, RPC: RPC, CTX_FN: CTX_FN }
  };
  listen();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.R_Record = api;
})();
