/* Cascade Staff 3.4.72, lane B: Edit booking, pure helpers and the demo server (plan docs/booking-edit-20261201/plan.md, sections 2 and 12).
   No DOM, no network, no storage. Three things live here:
   1. the words: every outcome of the eleven new functions in plain language (never a decision id), money and date text, the copy-message builder;
   2. display-only maths (nights, a date shifted by a day). The client never computes money that is saved: previews show what the quote answer returned;
   3. demoRpc(name, args): the contract's answers (Lane A's table and "Client keys"), state in memory, every outcome the sheet handles.
   Plain script; one global, BK_lib. */
(function () {
  'use strict';
  var W = typeof window !== 'undefined' ? window : globalThis;

  // ---------------------------------------------------------------------------------------------- dates and money (display only)
  var DAY = 86400000, HOUR = 3600000;
  var clock = function () { return Date.now(); };
  var WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function isoOk(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && new Date(Date.parse(s + 'T00:00:00Z')).toISOString().slice(0, 10) === s; }
  function dayMs(iso) { return Date.parse(iso + 'T00:00:00Z'); }
  function addDays(iso, n) { return new Date(dayMs(iso) + n * DAY).toISOString().slice(0, 10); }
  function nightsBetween(a, b) { return isoOk(a) && isoOk(b) ? Math.round((dayMs(b) - dayMs(a)) / DAY) : null; }
  function manilaDay(ms) { return new Date(ms + 8 * HOUR).toISOString().slice(0, 10); }
  function today() { return manilaDay(clock()); }
  function dayText(iso) { if (!isoOk(iso)) return ''; var d = new Date(dayMs(iso)); return WD[d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' + MO[d.getUTCMonth()]; } // Thu 3 Dec
  function dayShort(iso) { if (!isoOk(iso)) return ''; var d = new Date(dayMs(iso)); return d.getUTCDate() + ' ' + MO[d.getUTCMonth()]; } // 3 Dec
  function rangeShort(a, b) { if (!isoOk(a) || !isoOk(b)) return ''; var x = new Date(dayMs(a)), y = new Date(dayMs(b)); return x.getUTCMonth() === y.getUTCMonth() ? x.getUTCDate() + ' → ' + dayShort(b) : dayShort(a) + ' → ' + dayShort(b); } // 3 → 6 Dec
  function nightWord(n) { return n + (n === 1 ? ' night' : ' nights'); }
  function guestWord(n) { return n + (n === 1 ? ' guest' : ' guests'); }
  function num(v) { if (v === null || v === undefined || v === '') return null; var n = Number(v); return isFinite(n) ? n : null; } // unknown is null, never 0
  function money(n) { // ₱5,400 · ₱1,250.50 · −₱300
    n = num(n); if (n === null) return '—';
    var neg = n < 0, a = Math.abs(n), whole = Math.round(a) === a, s = (whole ? String(a) : a.toFixed(2)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '−' : '') + '₱' + s;
  }
  function signed(n) { n = num(n); if (n === null) return '—'; return (n > 0 ? '+' : '') + money(n); }
  function whenText(iso, hourWord) { return dayText(iso) + (hourWord ? ' ' + hourWord : ''); }
  function newKey(prefix) { // 16 to 100 characters, made once per action and kept for a retry
    var r = ''; try { if (W.crypto && W.crypto.getRandomValues) { var a = new Uint8Array(12); W.crypto.getRandomValues(a); r = Array.prototype.map.call(a, function (b) { return (b + 256).toString(16).slice(1); }).join(''); } } catch (e) { r = ''; }
    if (!r) r = (Date.now().toString(16) + Math.random().toString(16).slice(2) + Math.random().toString(16).slice(2)).slice(0, 24);
    return (prefix || 'bk') + '-' + r;
  }
  function trim(s) { return String(s == null ? '' : s).replace(/^\s+|\s+$/g, ''); }

  // ---------------------------------------------------------------------------------------------- the words
  var CONFLICT = {
    airbnb_stay: function (n, w) { return n + ' is booked on Airbnb' + who(w) + '. Pick other dates or keep the stay as it is.'; },
    direct_booking: function (n, w) { return n + ' is taken by another direct booking' + who(w) + '. Pick other dates.'; },
    own_chain_next: function (n) { return n + ' belongs to the next part of this same stay. Move that part first.'; },
    hold: function (n, w) { return n + ' is held for a guest who has not confirmed yet' + who(w) + '. Pick other dates.'; },
    brownout_hold: function (n) { return n + ' is held during a brownout. Pick other dates.'; },
    manual_block: function (n) { return n + ' is blocked by hand. Pick other dates.'; },
    labelled_block: function (n, w) { return n + ' is blocked on Airbnb with a note' + who(w) + '. Pick other dates, or ask the owner.'; }
  };
  function who(w) { return w ? ' (' + w + ')' : ''; }
  function conflictText(ans) {
    var first = ans && ans.first_taken_night, label = first ? dayText(first) : 'That night', blocks = ans && Array.isArray(ans.blocks) ? ans.blocks : [], b0 = blocks[0] || {};
    var f = CONFLICT[ans && ans.reason];
    return f ? f(label, b0.who || b0.guest || '') : 'Those dates are not free.';
  }
  var STATE = {
    status: 'This booking is not in a state that allows that.', departed: 'This stay has already ended, so it cannot change.', pending_move_only: 'A request that is not confirmed can only be moved. Confirm it first.',
    one_change_at_a_time: 'Change one thing at a time: move both dates, or change the check-out.', checkin_fixed: 'The guest is already here, so the check-in cannot move.',
    night_slept: 'That night has already been slept, so it cannot be taken off.', max_nights: 'That is longer than the longest stay the app takes.',
    no_show_too_early: 'No-show is not open yet.', not_sheet_cancel: 'This cancel was not made in the app, so it cannot be undone here.', window_passed: 'The time to undo this cancel has passed.',
    refund_sent: 'A refund was already sent, so this cancel cannot be undone.', already_reversed: 'That line was already reversed.', not_reversible: 'That line cannot be reversed.'
  };
  var ASK = {
    free_change_used: 'The free change was already used. Say why this one is needed.', free_change_late: 'This is inside 5 days of check-in. Say why this change is needed.',
    price_override: 'Say why the price is different.', override_kept: 'Say why a different amount is kept.'
  };
  var FIELD = { reason: 'Say why, in a few words.', idempotency_key: 'This save clashed with an earlier one. Start it again.', amount: 'Check the amount.', kind: 'Pick what it is for.', checkin: 'Check the check-in date.', checkout: 'Check the check-out date.',
    reference: 'Add the reference.', method: 'Pick how it was paid.', hours: 'Check the hours.', p_reason: 'Say why, in a few words.' };
  var OUT_WORDS = {
    denied: 'You do not have access to this. Nothing was saved.', not_found: 'That booking was not found.', no_change: 'Nothing is different, so there is nothing to save.',
    stale: 'This booking changed while you were looking. It is reloaded below. Check it and try again.', calendar_rows_duplicate: 'The calendar holds this booking twice. Ask the owner to fix that first. Nothing was saved.',
    photo_required: 'Take the photo first. Damage needs one.', nothing_owed: 'Nothing is owed, so there is nothing to take from the deposit.', reference_required: 'Add the reference for this refund.',
    too_early: 'The deposit goes back after check-out.', too_short: 'Type 3 letters or more.', network: 'No answer came back. It may not have saved.'
  };
  /** One answer -> { text, kind: 'ask'|'stale'|'bad'|'conflict', field } in plain words. Unknown outcomes claim nothing. */
  function say(ans) {
    ans = ans || {}; var o = ans.outcome;
    if (o === 'conflict') return { kind: 'conflict', text: conflictText(ans) };
    if (o === 'needs_reason') return { kind: 'ask', why: ans.why, text: ASK[ans.why] || 'Say why, in a few words.' };
    if (o === 'invalid_state') { var t = STATE[ans.reason] || STATE.status; if (ans.reason === 'no_show_too_early' && ans.from) t = 'No-show opens ' + dayText(ans.from) + ' at 12:00 noon.'; return { kind: 'bad', text: t }; }
    if (o === 'invalid_input') return { kind: 'bad', field: ans.field || '', text: FIELD[ans.field] || 'Check the lines marked.' };
    if (o === 'stale') return { kind: 'stale', text: OUT_WORDS.stale };
    if (o === 'over_limit') return { kind: 'bad', text: 'That is above ' + (ans.limit != null ? money(ans.limit) : 'your limit') + '. ' + (ans.needs === 'owner' ? 'The owner has to do this one.' : 'It needs more approval.') };
    if (o === 'deposit_short') return { kind: 'bad', text: 'The deposit holds only ' + money(ans.held) + '.' };
    if (o === 'over_credit') return { kind: 'bad', text: 'Only ' + money(ans.credit) + ' is due back to the guest.' };
    if (o === 'over_deposit') return { kind: 'bad', text: 'The deposit holds only ' + money(ans.held) + '.' };
    if (o === 'owed_first') return { kind: 'bad', text: 'The guest still owes ' + money(ans.owed) + '. Take it from the deposit first.' };
    if (OUT_WORDS[o]) return { kind: 'bad', text: OUT_WORDS[o] };
    return { kind: 'bad', text: 'The server did not accept it. Nothing was saved.' };
  }
  var SAVED_WORDS = { changed: 'Dates changed', cancelled: 'Booking cancelled', reopened: 'Cancel undone', added: 'Charge added', reversed: 'Line reversed', applied: 'Taken from the deposit', recorded: 'Refund recorded', saved: 'Saved' };
  var ALL_OUTCOMES = ['folio', 'quote', 'changed', 'no_change', 'denied', 'invalid_input', 'invalid_state', 'conflict', 'needs_reason', 'stale', 'calendar_rows_duplicate', 'not_found', 'cancelled', 'reopened',
    'added', 'photo_required', 'over_limit', 'deposit_short', 'reversed', 'applied', 'nothing_owed', 'recorded', 'over_credit', 'over_deposit', 'owed_first', 'too_early', 'reference_required', 'saved', 'matches', 'too_short', 'prefill'];

  // ---------------------------------------------------------------------------------------------- the message the host copies by hand (nothing is sent from the sheet)
  function firstName(n) { return trim(n).split(/\s+/)[0] || 'there'; }
  function copyMessage(kind, c) {
    c = c || {}; var hi = 'Hi ' + firstName(c.guest) + ', ', end = ' Thank you! 🌿';
    if (kind === 'changed') {
      var s = hi + 'your stay at Cascade Hideaway is now ' + dayText(c.checkin) + ' to ' + dayText(c.checkout) + ' (' + nightWord(c.nights) + ').';
      if (num(c.delta) > 0) s += ' The added ' + (c.delta === 1 ? 'night' : 'nights') + ' come to ' + money(c.amount) + '.';
      else if (num(c.delta) < 0) s += ' ' + money(Math.abs(c.amount)) + ' comes back to you for the ' + (c.delta === -1 ? 'night' : 'nights') + ' taken off.';
      return s + end;
    }
    if (kind === 'cancelled') {
      var t = hi + 'your booking for ' + rangeShort(c.checkin, c.checkout) + ' is cancelled.';
      if (num(c.refund) > 0 || num(c.depositBack) > 0) t += ' ' + money((num(c.refund) || 0) + (num(c.depositBack) || 0)) + ' goes back to you' + (c.method ? ' by ' + c.method : '') + ' within 3 business days.';
      if (num(c.kept) > 0) t += ' We keep ' + money(c.kept) + ' as our late-cancel terms say.';
      return t + end;
    }
    if (kind === 'refund') return hi + 'we sent you ' + money(c.amount) + (c.method ? ' by ' + c.method : '') + (c.on ? ' on ' + dayText(c.on) : '') + '. Please check it came through.' + end;
    return '';
  }

  // ---------------------------------------------------------------------------------------------- display-only helpers
  /** Is a day sheet / folio answer the shape the sheet can draw? */
  function folioOk(f) { return !!f && f.ok === true && f.outcome === 'folio' && f.booking && typeof f.booking === 'object'; }
  /** The money keys exist only when the server said so (the staff role gets none). */
  function hasMoney(f) { return !!f && f.money === true && !!f.totals; }
  function tabsFor(f, role) { // which tabs the sheet draws: [] means no tab strip
    if (!folioOk(f)) return [];
    var b = f.booking;
    // 3.4.74: the server sends money:false for every Airbnb stay (no money on an Airbnb stay in v1), so the Airbnb Stay tab (read-only dates, Change in Airbnb, Add direct nights) follows the role, not money
    if (!hasMoney(f)) return f.kind === 'airbnb' && b.status === 'confirmed' && (role === 'owner' || role === 'admin') ? ['stay', 'guests'] : ['guests'];
    if (b.status === 'cancelled' || b.status === 'pending' || b.status === 'declined' || b.status === 'expired') return [];
    return f.kind === 'airbnb' ? ['stay', 'guests'] : ['stay', 'guests', 'charges'];
  }
  function statusPill(b) { // [class, icon, word]
    var s = b.status;
    if (s === 'cancelled') return ['p-warn', 'xcircle', 'Cancelled'];
    if (s === 'pending') return ['p-warn', 'clock', 'Waiting for you'];
    if (s === 'no_show') return ['p-warn', 'xcircle', 'No-show'];
    if (s === 'declined' || s === 'expired') return ['p-warn', 'xcircle', s === 'declined' ? 'Declined' : 'Expired'];
    if (b.phase === 'inside') return ['p-ok', 'check', 'Checked in'];
    if (b.phase === 'departed') return ['p-info', 'check', 'Checked out'];
    return ['p-ok', 'check', 'Confirmed'];
  }
  function whenLine(b) {
    if (!b) return '';
    var air = b.channel === 'airbnb' || b.kind === 'airbnb';
    var a = dayText(b.checkin) + (air ? ' 2:00 pm' : ' 2:00 pm'), z = dayText(b.checkout) + ' 12:00 noon';
    return a + ' → ' + z + ' · ' + nightWord(b.nights) + (b.staying_count != null ? ' · ' + guestWord(b.staying_count) : b.pax != null ? ' · ' + guestWord(b.pax) : '');
  }
  /** Lines of the folio grouped by change, newest first, for the History list. */
  function historyOf(lines) {
    var map = {}, order = [];
    (Array.isArray(lines) ? lines : []).forEach(function (l) { var k = l.change_id || l.id; if (!map[k]) { map[k] = { change_id: k, at: l.at, actor: l.actor_name, lines: [] }; order.push(k); } map[k].lines.push(l); });
    return order.map(function (k) { return map[k]; }).sort(function (a, b) { return String(b.at || '') < String(a.at || '') ? -1 : 1; });
  }
  var KIND_WORDS = { base_quote: 'Stay', extend: 'Extra nights', shorten: 'Nights taken off', date_change: 'Dates moved', discount: 'Discount', correction: 'Correction', cancellation_release: 'Cancelled stay', cancellation_fee: 'Kept after cancel',
    no_show_fee: 'Kept after no-show', fee_early_checkin: 'Early check-in', fee_late_checkout: 'Late check-out', fee_other: 'Extra charge', damage_charge: 'Damage', fee_extra_guest: 'Extra guest' };
  var KIND_EMOJI = { base_quote: '🏠', extend: '🏠', shorten: '🏠', date_change: '🏠', discount: '🏷️', correction: '🧾', cancellation_release: '🚫', cancellation_fee: '🧾', no_show_fee: '🧾', fee_early_checkin: '🕑', fee_late_checkout: '🕑', fee_other: '✨', damage_charge: '🥛', fee_extra_guest: '👤' };
  var EXTRAS = ['fee_early_checkin', 'fee_late_checkout', 'fee_other', 'damage_charge', 'fee_extra_guest'];
  function reversible(l) { return !!l && !l.reversed && !l.reverses_id && (EXTRAS.indexOf(l.kind) >= 0 || l.kind === 'discount'); }

  // ---------------------------------------------------------------------------------------------- demo server
  // Contract key lists (Lane A "Client keys"): the tests assert the demo answers carry exactly these.
  var KEYS = {
    folio: ['ok', 'outcome', 'kind', 'money', 'folio_version', 'booking', 'can', 'flags'],
    folioMoney: ['totals', 'deposit', 'due', 'lines', 'payments', 'fees', 'damage_reports', 'contact', 'policy'],
    booking: ['id', 'ref', 'uid', 'status', 'channel', 'checkin', 'checkout', 'nights', 'phase', 'pax', 'staying', 'staying_count', 'staying_version', 'guest_id', 'guest_name', 'chain'],
    can: ['change_dates', 'extend', 'shorten', 'cancel', 'no_show', 'no_show_from', 'reopen', 'reopen_until', 'add_charge', 'add_discount', 'discount_limit', 'apply_deposit', 'return_deposit', 'record_refund', 'confirm', 'decline'],
    flags: ['needs_review', 'changed_outside', 'airbnb_nights_uncovered'],
    totals: ['booked_total', 'total_due', 'stay_total', 'extras_total', 'received', 'paid', 'owed', 'credit'],
    deposit: ['required', 'held', 'ok', 'applied', 'returned'],
    due: ['refund', 'deposit_return', 'refund_method'],
    line: ['id', 'kind', 'amount', 'nights_delta', 'reason', 'policy_clause', 'actor_name', 'at', 'reverses_id', 'reversed', 'change_id', 'paid_by_payment_ids', 'paid'], // 3.5.3: paid_by_payment_ids, paid
    payment: ['id', 'direction', 'kind', 'amount', 'method', 'reference', 'on', 'voided', 'refund_of_payment_id', 'change_id', 'adjustment_id'], // 3.5.3: adjustment_id (the fee line it pays)
    fees: ['early_per_hour', 'late_per_hour', 'free_hours'],
    change: ['kind', 'checkin', 'checkout', 'nights_before', 'nights_after', 'delta', 'nights', 'total_before', 'total_after', 'owed_after', 'credit_after', 'free_change', 'policy_clause', 'airbnb_nights_uncovered', 'airbnb_nights_to_unblock', 'messages_sent_with_old_dates', 'folio_version', 'change_id'],
    cancel: ['rule', 'kept_stay', 'extras_due', 'received', 'refund_due', 'deposit_return_due', 'refund_method', 'policy_clause', 'nights_released', 'airbnb_nights_to_unblock', 'reopen_until', 'folio_version', 'change_id'],
    match: ['guest_id', 'name', 'stay_count', 'last_stay_month', 'phone_last4', 'channel'],
    prefill: ['name', 'phone', 'email']
  };
  var NEW_RPCS = ['staff_booking_folio_v1', 'booking_change_v1', 'booking_cancel_v1', 'booking_reopen_v1', 'booking_charge_add_v1', 'booking_charge_reverse_v1', 'booking_deposit_apply_v1', 'booking_refund_record_v1', 'booking_policy_set_v1', 'staff_guest_match_v1', 'staff_guest_prefill_v1', 'booking_times_set_v1', 'booking_payment_link_v1'];
  var DEMO_ONLY_RPCS = ['fn:staff-guest-details', 'list_guest_companions_v1', 'save_guest_companion_v1', 'delete_guest_companion_v1', 'set_stay_guest_count_v1', 'save_guest_profile_v1', 'booking_payment_add_v1', 'booking_payment_void_v1'];
  var POLICY = { free_cancel_days: 5, late_cancel_keep_pct: 50, no_show_keep_pct: 50, grace_hours: 24, grace_min_days: 7, free_changes: 1, free_change_min_days: 5, deposit_required: 800, early_fee_per_hour: 100, late_fee_per_hour: 200,
    discount_limit_pct_admin: 10, discount_limit_pct_owner: 100, max_stay_nights: 90, reopen_window_hours: 24, unused_night_refund_pct_late: 50, damage_photo_required: true, rounding: 'down_to_peso', rate_card_price: 1800 };
  var ID = { two: 'de000000-0000-4000-8000-000000000002', air: 'de000000-0000-4000-8000-0000000000a2', pend: 'de000000-0000-4000-8000-0000000000b3', canc: 'de000000-0000-4000-8000-0000000000c4', chain: 'de000000-0000-4000-8000-0000000000d5' };

  var D = null, ROLE = 'owner', SEQ = 0;
  function seq() { SEQ += 1; return String(1000000000000 + SEQ).slice(1); }
  function uuid(p) { return 'de000000-0000-4000-8000-' + p + seq().slice(-6); }
  function mkBooking(o) {
    return Object.assign({ status: 'confirmed', channel: 'direct', kind: 'direct', pax: 3, staying: 2, cver: 1, version: 1, lines: [], payments: [], chain: null, guest_id: 'de000000-0000-4000-8000-0000000000b1', phone: '0900-000-0001', email: 'demo.two@example.invalid',
      freeUsed: false, cancelledBy: null, damage_reports: [], companions: [], messages: 0 }, o);
  }
  function seedLine(b, kind, amount, extra) { var l = Object.assign({ id: uuid('1'), kind: kind, amount: amount, nights_delta: 0, reason: '', policy_clause: null, actor_name: 'Demo Admin', at: new Date(clock() - DAY).toISOString(), reverses_id: null, reversed: false, change_id: uuid('c') }, extra || {}); b.lines.push(l); return l; }
  function seedPay(b, dir, kind, amount, method, extra) { var p = Object.assign({ id: uuid('2'), direction: dir, kind: kind, amount: amount, method: method || 'gcash', reference: '1029384756112', on: addDays(today(), -3), voided: false, refund_of_payment_id: null, change_id: uuid('c'), adjustment_id: null }, extra || {}); b.payments.push(p); return p; }
  function reset(role) {
    SEQ = 0; ROLE = role || 'owner'; var t = today();
    D = { bookings: {}, taken: {}, keys: {}, policy: Object.assign({}, POLICY), guests: [], companions: {} };
    var two = mkBooking({ id: ID.two, name: 'Demo Guest Two', checkin: addDays(t, 2), checkout: addDays(t, 5), pax: 3, staying: 2, chain: null }); seedLine(two, 'base_quote', 5400, { reason: 'Booked', policy_clause: 'policy:v1' }); seedPay(two, 'in', 'stay', 5400); seedPay(two, 'in', 'security_deposit', 800, 'gcash', { reference: '1029384799001' });
    var air = mkBooking({ id: ID.air, name: 'Demo Guest One', checkin: addDays(t, -1), checkout: addDays(t, 2), kind: 'airbnb', channel: 'airbnb', pax: 2, staying: 2, uid: 'airbnb-demo-1' });
    var pend = mkBooking({ id: ID.pend, name: 'Demo Guest Seven', checkin: addDays(t, 9), checkout: addDays(t, 11), status: 'pending', pax: 2, staying: 2, total: 3600 }); seedLine(pend, 'base_quote', 3600, { reason: 'Booked', policy_clause: 'policy:v1' });
    var canc = mkBooking({ id: ID.canc, name: 'Demo Guest Five', checkin: addDays(t, 3), checkout: addDays(t, 6), status: 'cancelled', pax: 2, staying: 2, cancelledBy: { name: 'Demo Admin', at: new Date(clock() - 2 * HOUR).toISOString(), code: 'guest', viaSheet: true, before: 'confirmed' } });
    seedLine(canc, 'base_quote', 5400, { reason: 'Booked', policy_clause: 'policy:v1' }); seedLine(canc, 'cancellation_release', -5400, { reason: 'Guest asked', policy_clause: 'late' }); seedLine(canc, 'cancellation_fee', 2700, { reason: 'Guest asked', policy_clause: 'late' });
    seedPay(canc, 'in', 'stay', 5400); seedPay(canc, 'in', 'security_deposit', 800, 'gcash', { reference: '1029384799002' });
    var ch = mkBooking({ id: ID.chain, name: 'Demo Guest Eight', checkin: addDays(t, 12), checkout: addDays(t, 14), chain: { part: 2, of: 2 }, pax: 2, staying: 2 }); seedLine(ch, 'base_quote', 3600, { reason: 'Booked', policy_clause: 'policy:v1' }); seedPay(ch, 'in', 'stay', 3600);
    // 3.5.3 (board TimesPaid): a late check-out booked on the site and paid by a linked GCash payment, and an early check-in added by staff, still due
    var lateFee = seedLine(ch, 'fee_late_checkout', 400, { reason: 'Late check-out to 2:00 PM', policy_clause: 'booked_on_site', actor_name: 'System' }); seedLine(ch, 'fee_early_checkin', 100, { reason: 'Early check-in at 1:00 PM', actor_name: 'Demo Admin' });
    seedPay(ch, 'in', 'stay', 400, 'gcash', { reference: '1029384799005', adjustment_id: lateFee.id });
    [two, air, pend, canc, ch].forEach(function (b) { D.bookings[b.id] = b; });
    D.taken[addDays(addDays(t, 5), 3)] = { reason: 'airbnb_stay', who: 'Demo Guest Six' }; // three free nights after the check-out; the fourth is Airbnb's
    D.guests = [{ guest_id: 'de000000-0000-4000-8000-0000000000b1', name: 'Demo Guest Two', stays: 2, last: addDays(t, -60), phone: '0900-000-0001', email: 'demo.two@example.invalid', channel: 'Direct' },
      { guest_id: 'de000000-0000-4000-8000-0000000000b4', name: 'Demo Guillermo Four', stays: 1, last: addDays(t, -120), phone: '0900-000-4417', email: 'demo.four@example.invalid', channel: 'Airbnb' }];
    D.companions[ID.two] = [{ id: 'de000000-0000-4000-8000-0000000000e1', name: 'Demo Companion Three', id_photo_path: 'demo/id.jpg' }];
    return D;
  }
  function db() { if (!D) reset(ROLE); return D; }
  function findB(args) {
    var d = db(), id = args && (args.p_booking_id || args.booking_id), uid = args && (args.p_uid || args.uid), k;
    if (id && d.bookings[id]) return d.bookings[id];
    if (uid) { var m = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(String(uid)); if (m && d.bookings[m[1].toLowerCase()]) return d.bookings[m[1].toLowerCase()]; for (k in d.bookings) if (d.bookings[k].uid === uid) return d.bookings[k]; }
    return null;
  }
  function isMoney() { return ROLE === 'owner' || ROLE === 'admin'; }
  function r2(n) { return Math.round(n * 100) / 100; }
  function sum(arr, f) { return arr.reduce(function (s, x) { return s + (f(x) || 0); }, 0); }
  var NOT_BOOKED = ['cancellation_release', 'cancellation_fee', 'no_show_fee'], STAY_KINDS = ['base_quote', 'extend', 'shorten', 'date_change', 'discount', 'correction', 'cancellation_release', 'cancellation_fee', 'no_show_fee'];
  function totals(b) {
    var L = b.lines, P = b.payments.filter(function (p) { return !p.voided; });
    var booked = sum(L, function (l) { return NOT_BOOKED.indexOf(l.kind) < 0 ? l.amount : 0; }), due = sum(L, function (l) { return l.amount; });
    var stay = sum(L, function (l) { return STAY_KINDS.indexOf(l.kind) >= 0 ? l.amount : 0; }), extras = sum(L, function (l) { return EXTRAS.indexOf(l.kind) >= 0 ? l.amount : 0; });
    var received = sum(P, function (p) { return p.direction === 'in' && p.kind === 'stay' ? p.amount : 0; }) - sum(P, function (p) { return p.direction === 'out' && p.kind === 'refund' ? p.amount : 0; });
    var depIn = sum(P, function (p) { return p.direction === 'in' && p.kind === 'security_deposit' ? p.amount : 0; }), depOut = sum(P, function (p) { return p.direction === 'out' && p.kind === 'deposit_return' ? p.amount : 0; }), depApp = sum(P, function (p) { return p.direction === 'out' && p.kind === 'deposit_applied' ? p.amount : 0; });
    var held = depIn - depOut - depApp, req = b.status === 'cancelled' ? null : POLICY.deposit_required;
    return { totals: { booked_total: r2(booked), total_due: r2(due), stay_total: r2(stay), extras_total: r2(extras), received: r2(received), paid: r2(Math.min(Math.max(received, 0), due)), owed: r2(Math.max(due - received, 0)), credit: r2(Math.max(received - due, 0)) },
      deposit: { required: req, held: r2(held), ok: req == null || held >= req, applied: r2(depApp), returned: r2(depOut) } };
  }
  function phaseOf(b) { var t = today(); if (b.status !== 'confirmed') return null; if (b.checkout < t || (b.checkout === t)) return b.checkout < t ? 'departed' : 'inside'; return b.checkin <= t ? 'inside' : 'upcoming'; }
  function canOf(b, money_) {
    var t = today(), live = b.status === 'confirmed', pend = b.status === 'pending', direct = b.kind === 'direct', ph = phaseOf(b), tt = totals(b), owner = ROLE === 'owner';
    var noShowFrom = addDays(b.checkin, 1);
    var reopen = b.status === 'cancelled' && !!b.cancelledBy && b.cancelledBy.viaSheet && b.cancelledBy.before === 'confirmed' && Date.parse(b.cancelledBy.at) + POLICY.reopen_window_hours * HOUR > clock() && !b.payments.some(function (p) { return p.direction === 'out' && p.kind === 'refund' && !p.voided; });
    var closed = b.status === 'cancelled';
    var refund = tt.totals.credit > 0 || (closed && refundDue(b) > 0);
    if (!money_) return { change_dates: false, extend: false, shorten: false, cancel: false, no_show: false, no_show_from: null, reopen: false, reopen_until: null, add_charge: false, add_discount: false, discount_limit: 0, apply_deposit: false, return_deposit: false, record_refund: false, confirm: false, decline: false };
    return { change_dates: direct && (live || pend) && ph !== 'departed', extend: direct && live && ph !== 'departed', shorten: direct && live && ph !== 'departed', cancel: direct && live && ph !== 'departed', no_show: direct && live && ph === 'upcoming' && t >= noShowFrom, no_show_from: noShowFrom,
      reopen: reopen, reopen_until: reopen ? new Date(Date.parse(b.cancelledBy.at) + POLICY.reopen_window_hours * HOUR).toISOString() : null, add_charge: direct && live, add_discount: direct && live,
      discount_limit: r2(tt.totals.stay_total * (owner ? POLICY.discount_limit_pct_owner : POLICY.discount_limit_pct_admin) / 100), apply_deposit: direct && live && tt.totals.owed > 0 && tt.deposit.held > 0, return_deposit: direct && (live || closed) && tt.deposit.held > 0, record_refund: direct && refund, confirm: direct && pend, decline: direct && pend };
  }
  function refundDue(b) { var t = totals(b).totals; return Math.max(0, r2(t.received - t.total_due)); }
  function chainOf(b) { return b.chain ? { part: b.chain.part, of: b.chain.of } : null; }
  function folioOf(b) {
    var m = isMoney(), tt = totals(b), out = { ok: true, outcome: 'folio', kind: b.kind, money: m, folio_version: b.version,
      booking: { id: b.id, ref: 'DIR-' + String(b.id).slice(0, 8).toUpperCase(), uid: b.uid || 'direct:' + b.id, status: b.status, channel: b.channel, checkin: b.checkin, checkout: b.checkout, nights: nightsBetween(b.checkin, b.checkout), phase: phaseOf(b), pax: b.pax, staying: phaseOf(b) === 'inside', staying_count: b.staying == null ? null : b.staying, staying_version: b.staying == null ? null : b.cver, guest_id: b.guest_id, guest_name: b.name, chain: chainOf(b) },
      can: canOf(b, m), flags: { needs_review: false, changed_outside: false, airbnb_nights_uncovered: [] } };
    if (m) {
      var due = dueOf(b);
      Object.assign(out, tt, { due: due, lines: b.lines.map(function (l) { return lineOut(b, l); }), payments: b.payments.map(function (p) { return Object.assign({}, p); }), fees: { early_per_hour: POLICY.early_fee_per_hour, late_per_hour: POLICY.late_fee_per_hour, free_hours: 0 },
        damage_reports: b.damage_reports.slice(), contact: { phone: b.phone, email: b.email }, policy: Object.assign({}, D.policy) });
    }
    return out;
  }
  // 3.5.3: what the folio says of a line's payments: the live stay payments linked to it, and whether they cover an early, late or extra fee line.
  var PAYABLE = ['fee_early_checkin', 'fee_late_checkout', 'fee_other'];
  function lineOut(b, l) {
    var ps = b.payments.filter(function (p) { return p.adjustment_id === l.id && !p.voided; });
    return Object.assign({}, l, { paid_by_payment_ids: ps.map(function (p) { return p.id; }), paid: PAYABLE.indexOf(l.kind) >= 0 && !l.reverses_id && !l.reversed && sum(ps, function (p) { return p.amount; }) >= l.amount });
  }
  // booking_times_set_v1 (demo): saves the times, writes no money; the fee it would be at the policy rates, null for Airbnb. House 2:00 PM in, 12:00 NN out.
  function timesSet(a) {
    if (!isMoney()) return { ok: false, outcome: 'denied' };
    var key = a.p_idempotency_key; if (typeof key !== 'string' || key.length < 16 || key.length > 100) return { ok: false, outcome: 'invalid_input', field: 'idempotency_key' };
    if (!a.p_uid) return { ok: false, outcome: 'invalid_input', field: 'uid' };
    if (trim(a.p_reason).length < 3) return { ok: false, outcome: 'invalid_input', field: 'reason' };
    var tm = function (t) { return t == null ? null : /^([01]\d|2[0-3]):(00|30)(:00)?$/.test(String(t)) ? String(t).slice(0, 5) : false; }, ci = tm(a.p_checkin_time), co = tm(a.p_checkout_time);
    if (ci === false) return { ok: false, outcome: 'invalid_input', field: 'checkin_time' }; if (co === false) return { ok: false, outcome: 'invalid_input', field: 'checkout_time' };
    var b = findB(a); if (!b) return { ok: false, outcome: 'not_found' };
    if (b.kind !== 'airbnb' && b.status !== 'confirmed' && b.status !== 'pending') return { ok: false, outcome: 'invalid_state', reason: 'status', status: b.status };
    return replay('booking_times_set_v1', a, function () {
      var mn = function (t) { return +t.slice(0, 2) * 60 + +t.slice(3, 5); }, eh = ci ? Math.max(0, 840 - mn(ci)) / 60 : 0, lh = co ? Math.max(0, mn(co) - 720) / 60 : 0, air = b.kind === 'airbnb';
      var fe = Math.floor(eh * POLICY.early_fee_per_hour), fl = Math.floor(lh * POLICY.late_fee_per_hour);
      b.checkin_time = ci; b.checkout_time = co;
      return { ok: true, outcome: 'saved', already_processed: false, kind: air ? 'airbnb' : 'direct', uid: b.uid || 'direct:' + b.id, checkin: b.checkin, checkout: b.checkout, checkin_time: ci, checkout_time: co, house: { check_in: '14:00', check_out: '12:00' },
        early_hours: eh, late_hours: lh, fee_due: air ? null : { fee_early_checkin: fe, fee_late_checkout: fl, total: fe + fl, early_per_hour: POLICY.early_fee_per_hour, late_per_hour: POLICY.late_fee_per_hour },
        fees_collected_by: air ? 'airbnb' : 'cascade', clash: false, clash_early: false, clash_late: false, beyond_caps: eh > 3 || lh > 3, window: { early_open: true, late_open: true, earliest_in: '11:00', latest_out: '15:00' } };
    });
  }
  // booking_payment_link_v1 (demo): a live stay payment in names the fee line it pays (null unlinks).
  function payLink(a) {
    if (!isMoney()) return { ok: false, outcome: 'denied' };
    var b = null, p = null; Object.keys(db().bookings).forEach(function (k) { db().bookings[k].payments.forEach(function (x) { if (x.id === a.p_payment_id) { b = db().bookings[k]; p = x; } }); });
    if (!p) return { ok: false, outcome: 'denied' };
    if (trim(a.p_reason).length < 3) return { ok: false, outcome: 'invalid_input', field: 'reason' };
    if (p.voided) return { ok: false, outcome: 'invalid_state', reason: 'voided' };
    var to = a.p_adjustment_id || null;
    if ((p.adjustment_id || null) === to) return writes(b, { ok: true, outcome: 'no_change', payment_id: p.id, adjustment_id: to });
    if (to) { var l = b.lines.filter(function (x) { return x.id === to; })[0]; if (!l || PAYABLE.indexOf(l.kind) < 0 || l.reverses_id || l.reversed || p.direction !== 'in' || p.kind !== 'stay') return { ok: false, outcome: 'invalid_input', field: 'adjustment_id', rule: 'adjustment_kind' }; }
    p.adjustment_id = to; bump(b);
    return writes(b, { ok: true, outcome: to ? 'linked' : 'unlinked', payment_id: p.id, adjustment_id: to });
  }
  function dueOf(b) {
    var tt = totals(b), closed = b.status === 'cancelled';
    var refund = closed || tt.totals.credit > 0 ? (closed ? Math.max(0, r2(tt.totals.received - tt.totals.total_due)) : tt.totals.credit) : 0;
    return { refund: refund, deposit_return: closed || b.status === 'confirmed' ? Math.max(0, tt.deposit.held) : 0, refund_method: refund > 0 || tt.deposit.held > 0 ? 'gcash' : null };
  }
  function writes(b, ans) { var tt = totals(b); return Object.assign(ans, { folio_version: b.version }, tt); }
  function bump(b) { b.version += 1; return b.version; }
  function needMoney(extra) { return isMoney() ? null : { ok: false, outcome: 'denied' }; }
  function replay(name, args, build) { // an idempotency key replays its answer; a changed replay is invalid_input
    var key = args && args.p_idempotency_key; if (key == null) return build();
    if (typeof key !== 'string' || key.length < 16 || key.length > 160) return { ok: false, outcome: 'invalid_input', field: 'idempotency_key' };
    var rec = db().keys[key], sig = JSON.stringify(args);
    if (rec) return rec.sig === sig ? rec.ans : { ok: false, outcome: 'invalid_input', field: 'idempotency_key' };
    var ans = build(); if (ans && ans.ok === true) db().keys[key] = { sig: sig, ans: ans }; return ans;
  }
  function conflictFor(b, ci, co) {
    var d = db(), n = nightsBetween(ci, co);
    for (var i = 0; i < n; i++) { var night = addDays(ci, i); if (night >= b.checkin && night < b.checkout) continue; var tk = d.taken[night]; if (tk) return { ok: false, outcome: 'conflict', reason: tk.reason, blocks: [{ night: night, who: tk.who || '' }], first_taken_night: night }; }
    return null;
  }
  function changeCalc(b, ci, co, o) {
    var n0 = nightsBetween(b.checkin, b.checkout), n1 = nightsBetween(ci, co), shifted = ci !== b.checkin, kind = ci !== b.checkin && co !== b.checkout ? 'date_change' : n1 > n0 ? 'extend' : 'shorten';
    if (n1 === n0 && shifted) kind = 'date_change';
    var rate = POLICY.rate_card_price, nights = [], delta = 0, far = nightsBetween(today(), b.checkin) >= POLICY.free_cancel_days;
    if (kind === 'extend') for (var i = n0; i < n1; i++) { nights.push({ night: addDays(b.checkin, i), price: o.override != null ? o.override : rate, source: o.override != null ? 'override' : 'rate_card', pct: null }); delta += o.override != null ? o.override : rate; }
    if (kind === 'shorten') for (var j = n1; j < n0; j++) { var pct = far ? 100 : POLICY.unused_night_refund_pct_late, p = -Math.floor(rate * pct / 100); nights.push({ night: addDays(b.checkin, j), price: p, source: 'release', pct: pct }); delta += p; }
    var tt = totals(b).totals, after = r2(tt.total_due + delta), recv = tt.received;
    var free = !shifted ? 'not_counted' : b.freeUsed ? 'used' : nightsBetween(today(), b.checkin) < POLICY.free_change_min_days ? 'late' : 'free';
    var unc = kind === 'extend' ? nights.map(function (x) { return x.night; }) : [], unb = kind === 'shorten' ? nights.map(function (x) { return x.night; }) : [];
    if (kind === 'date_change') { for (var k = 0; k < n1; k++) unc.push(addDays(ci, k)); for (var q = 0; q < n0; q++) unb.push(addDays(b.checkin, q)); }
    return { kind: kind, checkin: ci, checkout: co, nights_before: n0, nights_after: n1, delta: r2(delta), nights: nights, total_before: tt.total_due, total_after: after, owed_after: r2(Math.max(after - recv, 0)), credit_after: r2(Math.max(recv - after, 0)),
      free_change: { counts: shifted, state: free }, policy_clause: kind === 'extend' ? 'rate_card' : kind === 'shorten' ? (far ? 'release_100' : 'release_' + POLICY.unused_night_refund_pct_late) : 'free_change', airbnb_nights_uncovered: unc, airbnb_nights_to_unblock: unb, messages_sent_with_old_dates: b.messages > 0 ? ['arrival'] : [] };
  }
  function bookingChange(a) {
    var b = findB(a), d = needMoney(); if (d) return d; if (!b) return { ok: false, outcome: 'not_found' };
    var ci = a.p_checkin, co = a.p_checkout;
    if (!isoOk(ci)) return { ok: false, outcome: 'invalid_input', field: 'checkin' }; if (!isoOk(co) || co <= ci) return { ok: false, outcome: 'invalid_input', field: 'checkout' };
    if (b.kind !== 'direct' || (b.status !== 'confirmed' && b.status !== 'pending')) return { ok: false, outcome: 'invalid_state', reason: 'status', from: b.status };
    var ph = phaseOf(b); if (ph === 'departed') return { ok: false, outcome: 'invalid_state', reason: 'departed' };
    if (ci === b.checkin && co === b.checkout) return { ok: false, outcome: 'no_change' };
    var n0 = nightsBetween(b.checkin, b.checkout), n1 = nightsBetween(ci, co);
    if (b.status === 'pending' && n1 !== n0) return { ok: false, outcome: 'invalid_state', reason: 'pending_move_only' };
    if (ci !== b.checkin && co !== b.checkout && n1 !== n0) return { ok: false, outcome: 'invalid_state', reason: 'one_change_at_a_time' };
    if (ph === 'inside' && ci !== b.checkin) return { ok: false, outcome: 'invalid_state', reason: 'checkin_fixed' };
    if (n1 > POLICY.max_stay_nights) return { ok: false, outcome: 'invalid_state', reason: 'max_nights' };
    if (ph === 'inside' && co < today()) return { ok: false, outcome: 'invalid_input', field: 'checkout' };
    if (ph === 'upcoming' && (ci < today())) return { ok: false, outcome: 'invalid_input', field: 'checkin' };
    var cf = conflictFor(b, ci, co); if (cf) return cf;
    var ov = a.p_price_override != null ? num(a.p_price_override) : null, reason = trim(a.p_reason);
    var rev = a.p_reverts_change_id || null, last = b.last || null, calc;
    if (rev) { // A1 item 3: the exact reversal of the booking's latest change, inside the reopen window, back to its dates_before; anything else is not_reversible
      if (!last || last.id !== rev || !(Date.parse(last.at) + POLICY.reopen_window_hours * HOUR > clock()) || ci !== last.before.ci || co !== last.before.co) return { ok: false, outcome: 'invalid_state', reason: 'not_reversible' };
      ov = null; calc = changeCalc(b, ci, co, { override: null }); var t0 = totals(b).totals;
      calc.delta = r2(-last.delta); calc.nights = last.nights.map(function (n) { return { night: n.night, price: -n.price, source: 'release', pct: null }; }); calc.free_change = { counts: false, state: 'not_counted' }; calc.policy_clause = 'reversal';
      calc.total_after = r2(t0.total_due + calc.delta); calc.owed_after = r2(Math.max(calc.total_after - t0.received, 0)); calc.credit_after = r2(Math.max(t0.received - calc.total_after, 0));
    } else calc = changeCalc(b, ci, co, { override: ov });
    if (ov != null && ROLE !== 'owner' && ROLE !== 'admin') return { ok: false, outcome: 'denied' };
    if (ov != null && !reason) return { ok: false, outcome: 'needs_reason', why: 'price_override' };
    if (calc.free_change.state === 'used' && !reason) return { ok: false, outcome: 'needs_reason', why: 'free_change_used' };
    if (calc.free_change.state === 'late' && !reason) return { ok: false, outcome: 'needs_reason', why: 'free_change_late' };
    if (a.p_commit !== true) { calc.folio_version = b.version; calc.change_id = null; return { ok: true, outcome: 'quote', change: calc, folio_version: b.version }; }
    return replay('booking_change_v1', a, function () {
      if (a.p_expected_version !== b.version) return { ok: false, outcome: 'stale', folio_version: b.version };
      if (a.p_quoted_delta != null && r2(Number(a.p_quoted_delta)) !== calc.delta) return { ok: false, outcome: 'stale', folio_version: b.version };
      var cid = uuid('c'), prev = { checkin: b.checkin, checkout: b.checkout }, freeBefore = b.freeUsed;
      b.checkin = ci; b.checkout = co; if (calc.free_change.counts && calc.free_change.state !== 'not_counted') b.freeUsed = true;
      if (rev) b.freeUsed = last.freeBefore;
      if (calc.delta !== 0) seedLine(b, calc.kind === 'shorten' ? 'shorten' : calc.kind === 'extend' ? 'extend' : 'date_change', calc.delta, { nights_delta: calc.nights_after - calc.nights_before, reason: reason || 'Dates changed', policy_clause: calc.policy_clause, actor_name: 'You', at: new Date(clock()).toISOString(), change_id: cid });
      if (b.status === 'pending' && b.lines[0]) { /* a pending move keeps the quoted price */ }
      calc.folio_version = bump(b); calc.change_id = cid; b.prev = prev; b.last = rev ? null : { id: cid, before: { ci: prev.checkin, co: prev.checkout }, delta: calc.delta, nights: calc.nights, at: new Date(clock()).toISOString(), freeBefore: freeBefore };
      return writes(b, { ok: true, outcome: 'changed', change: calc });
    });
  }
  function cancelCalc(b, code) {
    var tt = totals(b), t = tt.totals, held = tt.deposit.held, away = nightsBetween(today(), b.checkin), stayRecv = t.received, share, rule, clause;
    if (code === 'host') { rule = 'host'; share = 0; clause = 'host_cancel'; }
    else if (code === 'calamity') { rule = 'calamity'; share = 0; clause = 'calamity'; }
    else if (code === 'no_show') { rule = 'no_show'; share = Math.floor(t.stay_total * POLICY.no_show_keep_pct / 100); clause = 'no_show_keep_50'; }
    else if (away >= POLICY.free_cancel_days) { rule = 'free'; share = 0; clause = 'free_cancel_5_days'; }
    else { rule = 'late'; share = Math.floor(t.stay_total * POLICY.late_cancel_keep_pct / 100); clause = 'late_cancel_keep_50'; }
    return { rule: rule, share: share, held: held, received: stayRecv, clause: clause, extras: t.extras_total };
  }
  function bookingCancel(a) {
    var b = findB(a), dn = needMoney(); if (dn) return dn; if (!b) return { ok: false, outcome: 'not_found' };
    var code = a.p_reason_code; if (['guest', 'host', 'calamity', 'no_show'].indexOf(code) < 0) return { ok: false, outcome: 'invalid_input', field: 'reason_code' };
    if (b.kind !== 'direct' || b.status !== 'confirmed') return { ok: false, outcome: 'invalid_state', reason: 'status', from: b.status };
    if (phaseOf(b) === 'departed' || phaseOf(b) === 'inside' && code === 'no_show') return { ok: false, outcome: 'invalid_state', reason: phaseOf(b) === 'departed' ? 'departed' : 'status', from: b.status };
    if (code === 'no_show' && today() < addDays(b.checkin, 1)) return { ok: false, outcome: 'invalid_state', reason: 'no_show_too_early', from: addDays(b.checkin, 1) };
    var c = cancelCalc(b, code), rule = c.rule, kept = Math.min(c.received, c.share), ovr = a.p_override_kept != null ? num(a.p_override_kept) : null;
    if (ovr != null) { if (ROLE !== 'owner' && ROLE !== 'admin') return { ok: false, outcome: 'denied' }; if (!trim(a.p_note)) return { ok: false, outcome: 'needs_reason', why: 'override_kept' }; kept = Math.min(c.received, Math.max(ovr, 0)); rule = 'override'; }
    var q = { rule: rule, kept_stay: r2(kept), extras_due: c.extras, received: c.received, refund_due: r2(Math.max(c.received - kept, 0)), deposit_return_due: r2(Math.max(c.held, 0)), refund_method: 'gcash', policy_clause: c.clause,
      nights_released: nightsList(b), airbnb_nights_to_unblock: nightsList(b), reopen_until: new Date(clock() + POLICY.reopen_window_hours * HOUR).toISOString(), folio_version: b.version, change_id: null };
    if (a.p_commit !== true) return { ok: true, outcome: 'quote', cancel: q, folio_version: b.version };
    return replay('booking_cancel_v1', a, function () {
      if (a.p_expected_version !== b.version) return { ok: false, outcome: 'stale', folio_version: b.version };
      if (a.p_quoted_kept != null && r2(Number(a.p_quoted_kept)) !== q.kept_stay) return { ok: false, outcome: 'stale', folio_version: b.version };
      var cid = uuid('c'), at = new Date(clock()).toISOString(), tt = totals(b).totals;
      seedLine(b, 'cancellation_release', -tt.stay_total, { reason: trim(a.p_note) || 'Cancelled', policy_clause: q.policy_clause, actor_name: 'You', at: at, change_id: cid });
      if (kept > 0) seedLine(b, code === 'no_show' ? 'no_show_fee' : 'cancellation_fee', kept, { reason: trim(a.p_note) || 'Cancelled', policy_clause: q.policy_clause, actor_name: 'You', at: at, change_id: cid });
      b.status = 'cancelled'; b.cancelledBy = { name: 'You', at: at, code: code, viaSheet: code !== 'no_show', before: 'confirmed' };
      q.folio_version = bump(b); q.change_id = cid;
      return writes(b, { ok: true, outcome: 'cancelled', cancel: q });
    });
  }
  function nightsList(b) { var out = [], n = nightsBetween(b.checkin, b.checkout); for (var i = 0; i < n; i++) out.push(addDays(b.checkin, i)); return out; }
  function bookingReopen(a) {
    var b = findB(a), dn = needMoney(); if (dn) return dn; if (!b) return { ok: false, outcome: 'denied' };
    if (b.status !== 'cancelled') return { ok: false, outcome: 'invalid_state', reason: 'status', from: b.status };
    if (!b.cancelledBy || !b.cancelledBy.viaSheet) return { ok: false, outcome: 'invalid_state', reason: 'not_sheet_cancel' };
    if (b.cancelledBy.before !== 'confirmed') return { ok: false, outcome: 'invalid_state', reason: 'not_sheet_cancel' };
    if (b.payments.some(function (p) { return p.direction === 'out' && p.kind === 'refund' && !p.voided; })) return { ok: false, outcome: 'invalid_state', reason: 'refund_sent' };
    if (Date.parse(b.cancelledBy.at) + POLICY.reopen_window_hours * HOUR <= clock()) return { ok: false, outcome: 'invalid_state', reason: 'window_passed' };
    var cf = conflictFor(b, b.checkin, b.checkout); if (cf) return { ok: false, outcome: 'conflict', reason: cf.reason, blocks: cf.blocks, first_taken_night: cf.first_taken_night };
    return replay('booking_reopen_v1', a, function () {
      if (a.p_expected_version !== b.version) return { ok: false, outcome: 'stale', folio_version: b.version };
      var cid = uuid('c'), at = new Date(clock()).toISOString();
      b.lines.filter(function (l) { return (l.kind === 'cancellation_release' || l.kind === 'cancellation_fee' || l.kind === 'no_show_fee') && !l.reversed; }).forEach(function (l) { l.reversed = true; seedLine(b, l.kind, -l.amount, { reason: 'Cancel undone', reverses_id: l.id, actor_name: 'You', at: at, change_id: cid }); });
      b.status = b.cancelledBy.before || 'confirmed'; b.cancelledBy = null; bump(b);
      return writes(b, { ok: true, outcome: 'reopened' });
    });
  }
  function chargeAdd(a) {
    var b = findB(a), dn = needMoney(); if (dn) return dn; if (!b) return { ok: false, outcome: 'not_found' };
    if (b.kind !== 'direct' || b.status !== 'confirmed') return { ok: false, outcome: 'invalid_state', reason: 'status', from: b.status };
    var kind = a.p_kind, reason = trim(a.p_reason), amount = num(a.p_amount), tt = totals(b), t = tt.totals;
    if (['fee_early_checkin', 'fee_late_checkout', 'fee_other', 'damage_charge', 'discount'].indexOf(kind) < 0) return { ok: false, outcome: 'invalid_input', field: 'kind' };
    if (kind === 'fee_early_checkin' || kind === 'fee_late_checkout') {
      var hrs = num(a.p_hours); if (!(hrs > 0)) return { ok: false, outcome: 'invalid_input', field: 'hours' };
      amount = r2(Math.max(hrs - (num(a.p_waive_hours) || 0), 0) * (kind === 'fee_early_checkin' ? POLICY.early_fee_per_hour : POLICY.late_fee_per_hour));
    }
    if (!(amount > 0)) return { ok: false, outcome: 'invalid_input', field: 'amount' };
    if (!reason) return { ok: false, outcome: 'invalid_input', field: 'reason' };
    if (kind === 'damage_charge') {
      if (POLICY.damage_photo_required && !a.p_damage_report_id) return { ok: false, outcome: 'photo_required' };
      if (a.p_take_from === 'deposit' && amount > tt.deposit.held) return { ok: false, outcome: 'deposit_short', held: tt.deposit.held };
      if (ROLE !== 'owner' && amount > tt.deposit.held) return { ok: false, outcome: 'over_limit', limit: tt.deposit.held, needs: 'owner' };
    }
    if (kind === 'discount') { var lim = r2(t.stay_total * (ROLE === 'owner' ? POLICY.discount_limit_pct_owner : POLICY.discount_limit_pct_admin) / 100); if (amount > lim) return { ok: false, outcome: 'over_limit', limit: lim, needs: 'owner' }; }
    return replay('booking_charge_add_v1', a, function () {
      if (a.p_expected_version !== b.version) return { ok: false, outcome: 'stale', folio_version: b.version };
      var cid = uuid('c'), at = new Date(clock()).toISOString(), l = seedLine(b, kind, kind === 'discount' ? -amount : amount, { reason: reason, actor_name: 'You', at: at, change_id: cid });
      if (kind === 'damage_charge' && a.p_take_from === 'deposit') { seedPay(b, 'out', 'deposit_applied', amount, 'deposit', { reference: null, on: today(), change_id: cid }); seedPay(b, 'in', 'stay', amount, 'deposit', { reference: null, on: today(), change_id: cid }); }
      bump(b); return writes(b, { ok: true, outcome: 'added', adjustment_id: l.id });
    });
  }
  function chargeReverse(a) {
    var dn = needMoney(); if (dn) return dn; var b = null, l = null, k, d = db();
    for (k in d.bookings) { var f = d.bookings[k].lines.filter(function (x) { return x.id === a.p_adjustment_id; })[0]; if (f) { b = d.bookings[k]; l = f; } }
    if (!b) return { ok: false, outcome: 'denied' }; if (!trim(a.p_reason)) return { ok: false, outcome: 'invalid_input', field: 'reason' };
    if (l.reversed) return { ok: false, outcome: 'invalid_state', reason: 'already_reversed' }; if (!reversible(l)) return { ok: false, outcome: 'invalid_state', reason: 'not_reversible' };
    return replay('booking_charge_reverse_v1', a, function () { l.reversed = true; var rl = seedLine(b, l.kind, -l.amount, { reason: trim(a.p_reason), reverses_id: l.id, actor_name: 'You', at: new Date(clock()).toISOString(), change_id: uuid('c') }); bump(b); return writes(b, { ok: true, outcome: 'reversed', adjustment_id: rl.id }); });
  }
  function depositApply(a) {
    var b = findB(a), dn = needMoney(); if (dn) return dn; if (!b) return { ok: false, outcome: 'denied' };
    var tt = totals(b), amount = num(a.p_amount); if (!(amount > 0)) return { ok: false, outcome: 'invalid_input', field: 'amount' };
    if (tt.totals.owed <= 0) return { ok: false, outcome: 'nothing_owed' }; if (amount > tt.deposit.held) return { ok: false, outcome: 'deposit_short', held: tt.deposit.held };
    if (amount > tt.totals.owed) return { ok: false, outcome: 'invalid_input', field: 'amount' };
    return replay('booking_deposit_apply_v1', a, function () {
      if (a.p_expected_version !== b.version) return { ok: false, outcome: 'stale', folio_version: b.version };
      var cid = uuid('c'); seedPay(b, 'out', 'deposit_applied', amount, 'deposit', { reference: null, on: today(), change_id: cid }); var ap = seedPay(b, 'in', 'stay', amount, 'deposit', { reference: null, on: today(), change_id: cid }); bump(b);
      return writes(b, { ok: true, outcome: 'applied', adjustment_id: null });
    });
  }
  function refundRecord(a) {
    var b = findB(a), dn = needMoney(); if (dn) return dn; if (!b) return { ok: false, outcome: 'denied' };
    var kind = a.p_kind, amount = num(a.p_amount), tt = totals(b); if (kind !== 'refund' && kind !== 'deposit_return') return { ok: false, outcome: 'invalid_input', field: 'kind' };
    if (!(amount > 0)) return { ok: false, outcome: 'invalid_input', field: 'amount' }; if (!a.p_method) return { ok: false, outcome: 'invalid_input', field: 'method' };
    if (!isoOk(a.p_sent_on)) return { ok: false, outcome: 'invalid_input', field: 'sent_on' };
    var closed = b.status === 'cancelled';
    var credit = closed ? Math.max(0, r2(tt.totals.received - tt.totals.total_due)) : tt.totals.credit;
    if (kind === 'refund' && amount > credit) return { ok: false, outcome: 'over_credit', credit: credit };
    if (kind === 'deposit_return') {
      if (amount > tt.deposit.held) return { ok: false, outcome: 'over_deposit', held: tt.deposit.held };
      if (tt.totals.owed > 0) return { ok: false, outcome: 'owed_first', owed: tt.totals.owed };
      if (!closed && today() < b.checkout) return { ok: false, outcome: 'too_early' };
    }
    if (a.p_method !== 'cash' && !trim(a.p_reference)) return { ok: false, outcome: 'reference_required' };
    return replay('booking_refund_record_v1', a, function () { seedPay(b, 'out', kind, amount, a.p_method, { reference: trim(a.p_reference) || null, on: a.p_sent_on, refund_of_payment_id: a.p_refund_of_payment_id || null }); bump(b); return writes(b, { ok: true, outcome: 'recorded' }); });
  }
  function guestMatch(a) {
    if (!isMoney()) return { ok: false, outcome: 'denied' };
    var q = trim(a.p_query), digits = q.replace(/\D/g, ''); if (digits.length < 4 && q.length < 3) return { ok: false, outcome: 'too_short' };
    var key = function (s) { return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim(); }, kq = key(q);
    var rows = db().guests.filter(function (g) { return (q.length >= 3 && key(g.name).indexOf(kq) >= 0) || (digits.length >= 4 && g.phone.replace(/\D/g, '').indexOf(digits) >= 0); });
    rows.sort(function (x, y) { var px = key(x.name).split(' ')[0].indexOf(kq.split(' ')[0]) === 0 ? 0 : 1, py = key(y.name).split(' ')[0].indexOf(kq.split(' ')[0]) === 0 ? 0 : 1; return px - py || (x.last < y.last ? 1 : -1); });
    return { ok: true, outcome: 'matches', matches: rows.slice(0, 5).map(function (g) { return { guest_id: g.guest_id, name: g.name, stay_count: g.stays, last_stay_month: g.last.slice(0, 7), phone_last4: g.phone.replace(/\D/g, '').slice(-4), channel: g.channel }; }) };
  }
  function guestPrefill(a) {
    if (!isMoney()) return { ok: false, outcome: 'denied' };
    var g = db().guests.filter(function (x) { return x.guest_id === a.p_guest_id; })[0]; if (!g) return { ok: false, outcome: 'not_found' };
    return { ok: true, outcome: 'prefill', name: g.name, phone: g.phone, email: g.email };
  }
  /** demoRpc(name, args) -> the answer object itself (the sheet wraps it). Unknown names answer null (not part of the demo). */
  var REPLAYS = ['booking_change_v1', 'booking_cancel_v1', 'booking_reopen_v1', 'booking_charge_add_v1', 'booking_charge_reverse_v1', 'booking_deposit_apply_v1', 'booking_refund_record_v1'];
  function demoRpc(name, args) {
    var a = args || {}; db();
    if (REPLAYS.indexOf(name) >= 0 && a.p_commit !== false && typeof a.p_idempotency_key === 'string') { var seen = db().keys[a.p_idempotency_key]; if (seen && seen.sig === JSON.stringify(a)) return seen.ans; } // a retry with the same key gets the first answer back, before any state check (as the server does)
    switch (name) {
      case 'staff_booking_folio_v1': { var b = findB(a); if (!b) return { ok: false, outcome: 'not_found' }; if (b.kind === 'airbnb' && !isMoney()) return folioOf(b); return folioOf(b); }
      case 'booking_change_v1': return bookingChange(a);
      case 'booking_cancel_v1': return bookingCancel(a);
      case 'booking_reopen_v1': return bookingReopen(a);
      case 'booking_charge_add_v1': return chargeAdd(a);
      case 'booking_charge_reverse_v1': return chargeReverse(a);
      case 'booking_deposit_apply_v1': return depositApply(a);
      case 'booking_refund_record_v1': return refundRecord(a);
      case 'booking_policy_set_v1': if (!isMoney()) return { ok: false, outcome: 'denied' }; if (!a.p_key || !trim(a.p_reason)) return { ok: false, outcome: 'invalid_input', field: !a.p_key ? 'key' : 'reason' }; db().policy[a.p_key] = a.p_value; return { ok: true, outcome: 'saved' };
      case 'staff_guest_match_v1': return guestMatch(a);
      case 'booking_times_set_v1': return timesSet(a);
      case 'booking_payment_link_v1': return payLink(a);
      case 'staff_guest_prefill_v1': return guestPrefill(a);
      case 'list_guest_companions_v1': { var bb = null, k; for (k in db().bookings) if (db().bookings[k].guest_id === a.p_guest_id && db().companions[k]) bb = k; return bb ? db().companions[bb].slice() : []; }
      case 'save_guest_companion_v1': { var tk = Object.keys(db().companions)[0] || ID.two; db().companions[tk] = db().companions[tk] || []; db().companions[tk].push({ id: uuid('3'), name: a.p_patch && a.p_patch.name, id_photo_path: null }); return { ok: true }; }
      case 'delete_guest_companion_v1': { Object.keys(db().companions).forEach(function (k2) { db().companions[k2] = db().companions[k2].filter(function (c) { return c.id !== a.p_companion_id; }); }); return { ok: true }; }
      case 'set_stay_guest_count_v1': { var sb2 = findB({ p_uid: a.p_uid }); if (!sb2 || sb2.staying == null) return { ok: false, outcome: 'not_found' }; if (a.p_expected_version !== sb2.cver) return { ok: false, outcome: 'stale' }; sb2.staying = a.p_count; sb2.cver += 1; return { ok: true, outcome: 'saved', version: sb2.cver }; }
      case 'fn:staff-guest-details': return a.email && a.guest_id ? { ok: true, saved: [{ what: 'email', ok: true }] } : { ok: false };
      case 'save_guest_profile_v1': return { ok: true, version: (a.p_expected_version || 0) + 1 };
      case 'booking_payment_add_v1': { var pb = findB(a); if (!pb) return { ok: false, outcome: 'not_found' }; var pp = seedPay(pb, 'in', a.p_kind === 'security_deposit' ? 'security_deposit' : 'stay', num(a.p_amount) || 0, a.p_method || 'gcash', { reference: a.p_reference || null, on: a.p_received_on || today() }); bump(pb); return { ok: true, payment_id: pp.id }; }
      case 'booking_payment_void_v1': { var hit = null; Object.keys(db().bookings).forEach(function (k3) { db().bookings[k3].payments.forEach(function (p3) { if (p3.id === a.p_payment_id && !p3.voided) { if (db().bookings[k3].payments.some(function (r3) { return r3.refund_of_payment_id === p3.id && !r3.voided; })) hit = 'refund_recorded'; else { p3.voided = true; bump(db().bookings[k3]); hit = 'ok'; } } }); }); return hit === 'ok' ? { ok: true } : hit ? { ok: false, outcome: 'refund_recorded' } : { ok: false, outcome: 'not_found' }; }
      default: return null;
    }
  }

  var api = {
    isoOk: isoOk, addDays: addDays, nightsBetween: nightsBetween, manilaDay: manilaDay, today: today, dayText: dayText, dayShort: dayShort, rangeShort: rangeShort, nightWord: nightWord, guestWord: guestWord, money: money, signed: signed, whenText: whenText,
    newKey: newKey, trim: trim, num: num, say: say, SAVED_WORDS: SAVED_WORDS, ALL_OUTCOMES: ALL_OUTCOMES, copyMessage: copyMessage, folioOk: folioOk, hasMoney: hasMoney, tabsFor: tabsFor, statusPill: statusPill, whenLine: whenLine, historyOf: historyOf,
    KIND_WORDS: KIND_WORDS, KIND_EMOJI: KIND_EMOJI, EXTRAS: EXTRAS, reversible: reversible, MAX_GUESTS: 3, KEYS: KEYS, NEW_RPCS: NEW_RPCS, DEMO_ONLY_RPCS: DEMO_ONLY_RPCS, ID: ID, POLICY: POLICY,
    conflictReasons: Object.keys(CONFLICT), stateReasons: Object.keys(STATE), askReasons: Object.keys(ASK),
    demoRpc: demoRpc, demoReset: reset, demoSetRole: function (r) { ROLE = r || 'owner'; db(); },
    demoState: function () { return db(); }, demoTake: function (iso, reason, who_) { db().taken[iso] = { reason: reason, who: who_ || '' }; }, demoBump: function (id) { var b = db().bookings[id]; if (b) b.version += 1; },
    _setClock: function (fn) { clock = fn || function () { return Date.now(); }; }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  W.BK_lib = api;
})();
