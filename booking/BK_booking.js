/* Cascade Staff 3.4.72, lane B: the Edit booking sheet (plan docs/booking-edit-20261201/plan.md, sections 2 and 12; mockup frames a-o).
   One sheet, three tabs (Stay, Guests, Charges) for a direct booking; two for an Airbnb stay; a read-only view for a pending request and for a cancelled booking; Guests alone for a role without money.
   Rules this file keeps: the header shows SAVED values only; every number in a preview is what the quote answer returned (the client never computes money it saves); a change needs a second tap (Save) after the
   preview; a failed save keeps its idempotency key and says "Not saved yet · Retry" (nothing is queued silently); nothing is sent to the guest from here, the host copies the message by hand.
   Calls only the functions of the contract (Lane A) plus the existing guest, companion and count functions. Memory only: no storage, no URL, no console. Plain script; one global, BK_Booking. */
(function () {
  'use strict';

  var RPC_TIMEOUT_MS = 30000;
  var HOST = null, S = null, GEN = 0, listening = false;
  var REASONS = [['guest', '🙋', 'Guest asked'], ['no_show', '👻', 'No-show'], ['host', '🏠', 'We cancel'], ['calamity', '🌀', 'Calamity']];
  var METHODS = [['gcash', 'GCash'], ['bank', 'Bank'], ['cash', 'Cash']];
  var TABS = { stay: ['calendar', 'Stay'], guests: ['users', 'Guests'], charges: ['wallet', 'Charges'] };

  function L() { return window.BK_lib; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ic(n) { try { return typeof window.ICON === 'function' ? window.ICON(n, 's16') : ''; } catch (e) { return ''; } }
  function el(id) { try { return typeof document !== 'undefined' && document.getElementById ? document.getElementById(id) : null; } catch (e) { return null; } }
  function host() { try { return HOST ? HOST() || {} : {}; } catch (e) { return {}; } }
  function money(n) { return L().money(n); }
  function trim(s) { return L().trim(s); }
  function isOwnerAdmin(role) { return role === 'owner' || role === 'admin'; }
  function btn(a, cls, icon, label, o) {
    o = o || {};
    return '<button class="btn ' + cls + '" type="button" data-bk="' + a + '"' + (o.v != null ? ' data-v="' + esc(o.v) + '"' : '') + (o.dis ? ' disabled' : '') + (o.aria ? ' aria-label="' + esc(o.aria) + '"' : '') + (o.desc ? ' aria-describedby="' + o.desc + '"' : '') + '>' + (icon ? ic(icon) : '') + esc(label) + '</button>';
  }
  function two(a, b) { return '<div class="BK_two">' + a + b + '</div>'; }
  function one() { return '<div class="BK_one">' + Array.prototype.join.call(arguments, '') + '</div>'; }
  function note(icon, text, cls, id) { return '<p class="BK_note' + (cls ? ' ' + cls : '') + '"' + (id ? ' id="' + id + '"' : '') + '>' + ic(icon) + esc(text) + '</p>'; }
  function bad(text, extra) { return '<p class="BK_bad" role="alert">' + ic('alert') + esc(text) + '</p>' + (extra || ''); }
  function card(label, title, inner, cls) { return '<section class="card glass A_card stack' + (cls ? ' ' + cls : '') + '" aria-label="' + esc(label) + '">' + (title ? '<h3 class="hd">' + title + '</h3>' : '') + inner + '</section>'; }
  function field(id, label, inner) { return '<div class="field"><label class="lbl" for="' + id + '">' + esc(label) + '</label>' + inner + '</div>'; }
  function textIn(name, o) {
    o = o || {}; var v = S.in[name] != null ? S.in[name] : (o.value != null ? o.value : '');
    return '<div class="input' + (o.money ? ' RB_money' : '') + '">' + (o.money ? '<span aria-hidden="true">₱</span>' : '') + '<input id="bk-f-' + name + '" data-bkf="' + name + '" type="' + (o.type || 'text') + '" value="' + esc(v) + '"' + (o.mode ? ' inputmode="' + o.mode + '"' : '') +
      (o.max ? ' maxlength="' + o.max + '"' : '') + ' autocomplete="off"' + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : '') + '></div>';
  }
  function timed(start, ms) { // resolves, never throws
    return new Promise(function (resolve) {
      var done = false, t = setTimeout(function () { fin({ timeout: true }); }, ms);
      function fin(r) { if (done) return; done = true; clearTimeout(t); resolve(r); }
      try { Promise.resolve(start()).then(fin, function () { fin({ thrown: true }); }); } catch (e) { fin({ thrown: true }); }
    });
  }
  function absent(err) { var s = String((err && (err.code || '')) + ' ' + ((err && err.message) || '')); return /42883|PGRST202|could not find the function|does not exist/i.test(s); }

  // ------------------------------------------------------------------------------------------------ one call: {ans} | {net:true} | {err}
  function call(name, args) {
    var h = S.h;
    if (h.demo) { try { L().demoSetRole(h.role); } catch (e) { /* ok */ } return Promise.resolve().then(function () { var a = L().demoRpc(name, args); return a == null ? { err: { code: 'PGRST202', message: 'not part of the demo' } } : { ans: a }; }); } // no network on any demo path
    if (!h.client || !h.client.rpc) return Promise.resolve({ net: true });
    var isFn = name.indexOf('fn:') === 0;
    return timed(function () { return isFn ? (h.client.functions && h.client.functions.invoke ? h.client.functions.invoke(name.slice(3), { body: args }) : Promise.reject(new Error('no functions'))) : h.client.rpc(name, args); }, RPC_TIMEOUT_MS).then(function (r) {
      if (r.timeout || r.thrown) return { net: true };
      if (r.error) return /fetch|network|timeout|abort|load failed|no connection/i.test(String(r.error.message || '')) && !r.error.code ? { net: true } : { err: r.error };
      return { ans: r.data };
    });
  }
  function say(t) { try { var l = el('bk-live'); if (l) l.textContent = t || ''; } catch (e) { /* ok */ } }

  // ------------------------------------------------------------------------------------------------ state
  function fresh(h, o) {
    return { h: h, gen: ++GEN, bookingId: o.bookingId || '', uid: o.uid || '', tab: o.tab || '', view: 'main', phase: 'loading', f: null, busy: false, banner: '', fail: null, toast: null, saved: null, changed: false, opener: null, root: null,
      in: {}, lk: null, pre: null, dr: null, quote: null, qn: 0, qBusy: false, qErr: null, ask: null, key: '', price: false, rowMenu: '', rowConfirm: '', addComp: false, comps: null, compsFor: '', cv: null, ch: null, rf: null, rev: null, pendingTouched: false };
  }
  function folio() { return S && S.f; }
  function bk() { return S.f.booking; }
  function can() { return S.f.can || {}; }
  function money_() { return L().hasMoney(S.f); }
  function pid() { return S.h.propertyId || null; }
  function idOf() { return S.f ? S.f.booking.id : S.bookingId; }
  function tabOk(t) { return L().tabsFor(S.f, S.h.role).indexOf(t) >= 0; }
  function resetDraft() { var b = S.f.booking; S.dr = { ci: b.checkin, co: b.checkout }; S.quote = null; S.qErr = null; S.ask = null; S.key = ''; S.price = false; S.in.reason = ''; S.in.price = ''; S.qn++; S.qBusy = false; }
  function dirty() { return !!(S && S.f && S.dr && (S.dr.ci !== S.f.booking.checkin || S.dr.co !== S.f.booking.checkout)) || !!(S && S.view !== 'main') || !!(S && S.f && S.f.booking && guestDirty()); }

  // ------------------------------------------------------------------------------------------------ the folio
  function loadFolio(done) {
    var st = S, args = { p_property_id: pid(), p_booking_id: st.bookingId || null, p_uid: st.bookingId ? null : st.uid || null };
    return call('staff_booking_folio_v1', args).then(function (r) {
      if (S !== st) return;
      if (r.net) { st.phase = st.f ? 'ok' : 'fail'; st.failMsg = 'No signal. The booking could not load.'; draw(); return; }
      if (r.err || !r.ans) { st.phase = st.f ? 'ok' : 'fail'; st.failMsg = absent(r.err) ? 'Editing a booking is not available yet.' : 'The booking could not load.'; draw(); return; }
      if (!L().folioOk(r.ans)) { st.phase = st.f ? 'ok' : 'fail'; st.failMsg = L().say(r.ans).text; draw(); return; }
      st.f = r.ans; st.phase = 'ok'; st.failMsg = '';
      if (!st.tab || !tabOk(st.tab)) st.tab = L().tabsFor(st.f, st.h.role)[0] || 'stay';
      if (st.f.kind === 'airbnb' && st.tab === 'charges') st.tab = 'stay';
      resetDraft(); if (done) done(); draw();
      if (st.tab === 'guests') loadComps();
    });
  }
  function refresh(done) { return loadFolio(done); }

  // ------------------------------------------------------------------------------------------------ one write: run, retry with the same key, hand the answer on
  function run(label, name, args, onAns) {
    var st = S; if (!st || st.busy) return;
    st.busy = true; st.fail = null; st.banner = ''; draw();
    call(name, args).then(function (r) {
      if (S !== st) return; st.busy = false;
      if (r.net) { st.fail = { label: label, again: function () { run(label, name, args, onAns); } }; draw(); say('Not saved yet. Retry.'); return; }
      if (r.err || !r.ans || typeof r.ans !== 'object') { st.banner = absent(r.err) ? 'This is not available yet. Nothing was saved.' : 'The server refused this. Nothing was saved.'; draw(); say(st.banner); return; }
      onAns(r.ans);
    });
  }
  function refuse(ans) { // every outcome that is not the success one, in plain words
    var m = L().say(ans); S.banner = m.text; S.bannerKind = m.kind;
    S.depAsk = false;
    if (ans.outcome === 'stale') { S.quote = null; S.undoQ = null; S.revKey = ''; if (S.cv) S.cv.key = ''; if (S.ch) S.ch.key = ''; if (S.rf) S.rf.key = ''; refresh(function () { if (S.view === 'cancel' && S.cv) quoteCancel(); }); return; } // a new quote and a new key: the old ones belong to the old folio
    draw(); say(m.text);
  }
  function wrote(word) { S.changed = true; S.toast = null; S.banner = ''; S.depAsk = false; if (word) say(word); }

  // ------------------------------------------------------------------------------------------------ header (saved values only) and tabs
  function headHtml() {
    var f = S.f, b = f.booking, air = f.kind === 'airbnb', p = L().statusPill(b), t = f.totals, dep = f.deposit;
    var cl = cancelInfo(f), pillWord = b.status === 'cancelled' && cl.at ? 'Cancelled ' + L().dayShort(cl.at.slice(0, 10)) : p[2];
    var h = '<div class="F_sheethead"><h2 class="ttl" id="bk-h" tabindex="-1">' + esc(b.guest_name || 'Guest') + '</h2><button class="btn btn-secondary btn-sm RB_icb" type="button" data-bk="close" aria-label="Close">' + ic('close') + '</button></div><div class="BK_head"><div class="row-wrap">' +
      '<span class="pill ' + p[0] + '">' + ic(p[1]) + esc(pillWord) + '</span><span class="pill p-info">' + (air ? '🏠 Airbnb' : '🤝 Direct') + '</span>' + (b.chain ? '<span class="pill p-info">Part ' + b.chain.part + ' of ' + b.chain.of + '</span>' : '') + '</div>';
    if (b.status === 'cancelled') h += '<p class="BK_when num">Was ' + esc(L().dayText(b.checkin) + ' → ' + L().dayText(b.checkout) + ' · ' + L().nightWord(b.nights) + (cl.why ? ' · ' + cl.why : '')) + '</p>';
    else h += '<p class="BK_when num">' + esc(L().whenLine(b)) + '</p>' + (b.status === 'pending' && money_() && t ? '' : '');
    if (money_() && !air && b.status !== 'cancelled' && b.status !== 'pending' && t) {
      var credit = t.credit > 0;
      h += '<dl class="RP_tot"><div><dt>Total</dt><dd>' + esc(money(t.total_due)) + '</dd></div><div><dt>Paid</dt><dd class="RB_paid">' + esc(money(t.paid)) + '</dd></div><div><dt>' + (credit ? 'Credit' : 'Owed') + '</dt><dd class="' + (t.owed > 0 ? 'RB_owe' : '') + '">' + esc(money(credit ? t.credit : t.owed)) + '</dd></div></dl>';
      if (dep) h += '<p class="BK_dep">' + ic('lock') + esc(depLine(f)) + '</p>';
    }
    var tabs = L().tabsFor(f, S.h.role);
    if (tabs.length > 1 || (tabs.length === 1 && money_())) h += '<div class="N_seg ' + (tabs.length === 2 ? 'BK_seg2' : 'BK_seg3') + '" role="tablist" aria-label="Booking">' + tabs.map(function (k) {
      return '<button class="N_tab" type="button" role="tab" data-bk="tab" data-v="' + k + '" aria-selected="' + (S.tab === k) + '">' + ic(TABS[k][0]) + TABS[k][1] + '</button>'; }).join('') + '</div>';
    return h + '</div>';
  }
  function depLine(f) {
    var d = f.deposit, t = f.totals;
    if (d.held > 0) return 'Deposit ' + money(d.held) + ' held' + (t.owed > 0 ? ' · use it for the ' + money(t.owed) + ' owed' : '');
    return d.applied > 0 || d.returned > 0 ? 'Deposit used or returned' : 'Deposit not received';
  }
  function cancelInfo(f) { // who cancelled, when, why, from the lines (the folio carries no separate cancel record)
    var rel = (f.lines || []).filter(function (l) { return l.kind === 'cancellation_release' && !l.reversed && !l.reverses_id; })[0], fee = (f.lines || []).filter(function (l) { return (l.kind === 'cancellation_fee' || l.kind === 'no_show_fee') && !l.reversed && !l.reverses_id; })[0];
    return { at: rel ? String(rel.at || '') : '', who: rel ? rel.actor_name : '', why: rel ? rel.reason : '', kept: fee ? fee.amount : 0 };
  }

  // ------------------------------------------------------------------------------------------------ Stay tab
  function dateChip(id, label, iso, o) {
    o = o || {}; var b = bk();
    return '<div class="field"><label class="lbl" for="bk-' + id + '">' + esc(label) + '</label><div class="input BK_date' + (o.filled ? ' BK_filled' : '') + (o.lock ? ' BK_lock' : '') + '">' + ic('calendar') + '<span>' + esc(L().dayText(iso)) + '</span>' +
      (o.lock ? '' : '<input class="BK_pick" id="bk-' + id + '" data-bkf="' + id + '" type="date" value="' + esc(iso) + '" min="' + esc(o.min || '') + '" aria-label="' + esc(label) + ', ' + esc(L().dayText(iso)) + '">') + '</div></div>';
  }
  function datesCard() {
    var f = S.f, b = bk(), c = can(), d = S.dr, pend = b.status === 'pending', changed = d.ci !== b.checkin || d.co !== b.checkout, lock = !c.change_dates, today = L().today();
    var ciMin = b.phase === 'inside' ? b.checkin : today, nights = L().nightsBetween(d.ci, d.co);
    var h = dateChip('ci', 'Check-in', d.ci, { filled: d.ci !== b.checkin, lock: lock || b.phase === 'inside', min: ciMin }) + dateChip('co', 'Check-out', d.co, { filled: d.co !== b.checkout, lock: lock, min: L().addDays(d.ci, 1) });
    h = '<div class="RB_two">' + h + '</div>';
    if (!pend && !lock) h += two(btn('night-less', 'btn-secondary', 'minus', 'Remove night', { dis: S.busy || !c.shorten || nights <= 1 }), btn('night-more', 'btn-secondary', 'plus', 'Add night', { dis: S.busy || !c.extend }));
    if (changed) h += previewHtml();
    else if (tmOn() && b.status !== 'pending') h += timesHtml(tmInfo()); // 3.9.3 set A: the times, once the dates are as saved
    return card('Dates', '📅 Dates', h);
  }
  function previewHtml() {
    var h = '', q = S.quote, b = bk(), ch = q && q.change;
    if (S.qBusy) return '<p class="BK_note" role="status">' + ic('clock') + 'Checking the calendar…</p>' + two(btn('discard', 'btn-secondary', 'x', 'Discard'), btn('save', 'btn-primary', 'check', 'Save', { dis: true }));
    if (S.qErr) return bad(S.qErr) + two(btn('discard', 'btn-secondary', 'x', 'Discard'), btn('save', 'btn-primary', 'check', 'Save', { dis: true }));
    if (S.ask) h += '<div class="BK_bad BK_ask" role="alert"><p>' + ic('alert') + esc(S.ask.text) + '</p>' + (S.price ? '' : field('bk-f-reason', 'Why', textIn('reason', { max: 200 }))) + '</div>';
    if (ch) {
      var pend = b.status === 'pending';
      h += '<dl class="BK_diff"><div><dt>Now</dt><dd><b>' + esc(money(ch.total_before)) + '</b>' + esc(L().rangeShort(b.checkin, b.checkout)) + '<br>' + esc(L().nightWord(ch.nights_before)) + '</dd></div>' + ic('chev') +
        '<div class="BK_new"><dt>After</dt><dd><b>' + esc(money(ch.total_after)) + '</b>' + esc(L().rangeShort(ch.checkin, ch.checkout)) + '<br>' + esc(L().nightWord(ch.nights_after)) + '</dd></div></dl>';
      h += '<p class="BK_ok">' + ic('check') + esc(freeLine(ch)) + '</p>';
      if (!pend) h += '<p class="BK_note">' + ic('info') + esc(moneyLine(ch)) + '</p>';
      if (!S.price && !S.ask && trim(S.in.reason)) h += note('note', 'Why: ' + trim(S.in.reason));
      if (ch.messages_sent_with_old_dates && ch.messages_sent_with_old_dates.length) h += note('alert', 'Messages the guest already got show the old dates.');
      if (S.price) h += field('bk-f-price', 'Another price for the new nights', textIn('price', { money: true, mode: 'decimal', max: 10 })) + field('bk-f-reason', 'Why', textIn('reason', { max: 200 }));
      if (!pend && ch.kind === 'extend' && isOwnerAdmin(S.h.role) && !S.price) h += one(btn('price', 'btn-ghost', 'note', 'Another price'));
    }
    var needs = !!S.ask, cantSave = !ch && !needs;
    return h + two(btn('discard', 'btn-secondary', 'x', 'Discard', { dis: S.busy }), btn(needs ? 'ask-save' : 'save', 'btn-primary', 'check', needs ? 'Save with reason' : 'Save', { dis: S.busy || cantSave }));
  }
  function freeLine(ch) {
    var n = ch.nights || [], first = n[0], src = first ? ({ promo: 'Promotion price', rate_card: 'Rate card', override: 'Your price', release: 'Nights taken off' }[first.source] || '') : '';
    if (ch.kind === 'extend') return (n.length === 1 ? L().dayText(first.night) + ' is free.' : n.length + ' nights are free.') + ' ' + src + ' ' + money(first.price) + (n.length === 1 ? ' for that night.' : ' a night.');
    if (ch.kind === 'shorten') return 'Takes off ' + L().nightWord(n.length) + '. ' + (first && first.pct != null ? first.pct + '% of the price goes back.' : '');
    return 'The new nights are free. The price stays the same.';
  }
  function moneyLine(ch) {
    var ups = ch.airbnb_nights_uncovered || [], downs = ch.airbnb_nights_to_unblock || [];
    var tasks = ' After Save you get two tasks: ' + (ups.length ? 'block ' + L().dayText(ups[0]) + (ups.length > 1 ? ' and ' + (ups.length - 1) + ' more' : '') + ' in Airbnb' : downs.length ? 'open ' + L().dayText(downs[0]) + (downs.length > 1 ? ' and ' + (downs.length - 1) + ' more' : '') + ' in Airbnb again' : 'check Airbnb') + ', and move the door code end.';
    if (ch.delta > 0) return 'The guest pays ' + money(ch.delta) + ' more.' + tasks;
    if (ch.delta < 0) return 'The guest gets ' + money(-ch.delta) + ' back.' + tasks;
    return 'No change to the price.' + tasks;
  }
  function cancelCardHtml() {
    var c = can(); if (!c.cancel) return '';
    return card('Cancel', '🚫 Cancel', one(btn('cancel-open', 'BK_dangerbtn', 'xcircle', 'Cancel booking', { dis: S.busy })), S.quote || S.qBusy ? 'BK_dim' : '');
  }
  function savedHtml() {
    var sv = S.saved; if (!sv) return '';
    var uq = S.undoQ, h = '<div class="BK_toast" role="status"><span>' + esc(sv.text) + '</span>' + (sv.undo && !uq ? btn('undo', 'btn-secondary', 'repeat', 'Undo', { dis: S.busy }) : '') + '</div>';
    if (uq && uq.busy) h += note('clock', 'Checking what undo does…');
    if (uq && uq.quote) { var uc = uq.quote.change; h += note('info', 'Puts the dates back to ' + L().rangeShort(uc.checkin, uc.checkout) + '. ' + (uc.delta > 0 ? 'The guest pays ' + money(uc.delta) + ' more.' : uc.delta < 0 ? 'The guest gets ' + money(-uc.delta) + ' back.' : 'No change to the price.')) + two(btn('undo-keep', 'btn-secondary', 'x', 'Keep new dates', { dis: S.busy }), btn('undo-go', 'btn-primary', 'repeat', 'Put dates back', { dis: S.busy })); }
    (sv.tasks || []).forEach(function (t) { h += note('info', t); });
    if (sv.copy) h += one(btn('copy', 'btn-secondary', 'share', 'Copy message for the guest', { v: sv.copy }));
    return '<div class="BK_stack">' + h + '</div>';
  }
  function bannerHtml() {
    var h = '';
    if (S.failMsg && S.f) h += bad(S.failMsg);
    if (S.banner) h += bad(S.banner);
    if (S.fail) h += bad('No answer came back. It may not have saved.') + one(btn('retry', 'btn-secondary', 'refresh', 'Not saved yet · Retry', { dis: S.busy }));
    return h;
  }
  function stayBody() {
    var f = S.f, b = bk();
    if (f.kind === 'airbnb') return airbnbStay();
    return datesCard() + cancelCardHtml();
  }
  // ---- 3.9.3 set A (board R6StayTimes): check-in and check-out times in 30-minute steps, owner and admin. booking_times_set_v1 saves them (it writes no money).
  // Airbnb: Fee collected by Airbnb. A direct stay: the fee the app already works out (hours x the folio's rate per hour) and Add the fee, which opens the charge
  // view prefilled. A same-day arrival (or, for an early check-in, a same-day leaving) is flagged. The host gives the stay's own times and the house times.
  function tmOn() { var b = bk(); return typeof S.h.stayTimes === 'function' && isOwnerAdmin(S.h.role) && b.status !== 'cancelled' && !!(b.uid || S.uid); }
  function tmInfo() { try { return S.h.stayTimes(bk().uid || S.uid, bk().checkin, bk().checkout) || null; } catch (e) { return null; } }
  function tmWord(m) { var h = Math.floor(m / 60), mi = m % 60; if (m === 720) return '12:00 noon'; return (h % 12 === 0 ? 12 : h % 12) + ':' + (mi < 10 ? '0' : '') + mi + ' ' + (h < 12 ? 'am' : 'pm'); }
  function tmHhmm(m) { var h = Math.floor(m / 60), mi = m % 60; return (h < 10 ? '0' : '') + h + ':' + (mi < 10 ? '0' : '') + mi; }
  function tmHours(n) { return n + (n === 1 ? ' hour' : ' hours'); }
  function tmDraft(t) { if (!S.tm) S.tm = { ci: t.ci, co: t.co, ci0: t.ci, co0: t.co }; return S.tm; }
  function tmSel(id, label, val, from, to, dis) {
    var o = []; for (var m = from; m <= to; m += 30) o.push(m); if (o.indexOf(val) < 0) { o.push(val); o.sort(function (a, b) { return a - b; }); }
    return '<div class="field"><label for="bk-' + id + '">' + esc(label) + '</label><div class="input"><select id="bk-' + id + '" data-bkf="' + id + '"' + (dis ? ' disabled' : '') + ' class="BK_tmsel">' + o.map(function (m) { return '<option value="' + m + '"' + (m === val ? ' selected' : '') + '>' + esc(tmWord(m)) + '</option>'; }).join('') + '</select></div></div>';
  }
  function timesHtml(t) {
    if (!t) return ''; var b = bk(), d = tmDraft(t), air = S.f.kind === 'airbnb', c = can(), fees = S.f.fees || {};
    var eh = Math.max(0, t.inMin - d.ci) / 60, lh = Math.max(0, d.co - t.outMin) / 60, h = '';
    h += '<div class="BK_tm"><div class="RB_two">' + tmSel('tci', 'Check-in time', d.ci, t.inMin - 180, t.inMin, b.phase === 'inside' || S.busy) + tmSel('tco', 'Check-out time', d.co, t.outMin, t.outMin + 360, S.busy) + '</div>';
    [['early', eh, 'fee_early_checkin', +fees.early_per_hour], ['late', lh, 'fee_late_checkout', +fees.late_per_hour]].forEach(function (x) {
      if (!(x[1] > 0)) return;
      if (air) { h += '<p class="BK_note"><span><b class="num">' + esc(tmHours(x[1]) + ' ' + x[0]) + '</b> \u00b7 Fee collected by Airbnb</span></p>'; return; }
      h += '<p class="BK_note"><span><b class="num">' + esc(x[3] > 0 ? tmHours(x[1]) + ' \u00d7 ' + money(x[3]) + ' = ' + money(Math.floor(x[1] * x[3])) + ' due' : tmHours(x[1]) + ' ' + x[0]) + '</b></span></p>';
      if (b.status === 'confirmed' && c.add_charge) h += one(btn('tm-fee', 'btn-secondary', 'plus', 'Add the fee', { v: x[0], dis: S.busy }));
    });
    if (lh > 0 && t.arrives && !S.tmLw) h += '<p class="BK_note BK_warn"><span>' + esc(t.arrives.first + ' checks in that day at ' + tmWord(t.arrives.at)) + '</span></p>';
    if (eh > 0 && t.leaves) h += '<p class="BK_note BK_warn"><span>' + esc(t.leaves.first + ' checks out that day at ' + tmWord(t.leaves.at)) + '</span></p>';
    if (S.tmLw) { var w = S.tmLw; h += '<div class="BK_bad BK_ask BK_lw" role="alertdialog" aria-label="' + esc(w.text) + '"><p class="BK_lwt">' + ic('alert') + '<span><b>' + esc(w.head) + '</b><span>' + esc(w.why) + '</span></span></p>' + two(btn('tm-lw-no', 'btn-secondary', 'x', 'Cancel', { dis: S.busy }), btn('tm-lw-yes', 'btn-primary', 'check', S.busy ? 'Saving\u2026' : 'Save anyway', { dis: S.busy })) + '</div></div>'; return h; }
    h += '<button class="btn btn-primary btn-block BK_tmsave" type="button" data-bk="tm-save"' + (S.busy || (d.ci === d.ci0 && d.co === d.co0) ? ' disabled' : '') + '>' + ic('check') + 'Save times</button></div>';
    return h;
  }
  // 3.11.16 (owner 25 Dec): a new check-out on a day another guest checks in, within an hour of their arrival, asks once first (the host's CS.LW_check, from the app's calendar)
  function tmWarn(d) {
    if (d.co === d.co0 || typeof S.h.lateWarn !== 'function') return null;
    try { return S.h.lateWarn(String(bk().uid || S.uid), bk().checkout, d.co) || null; } catch (e) { return null; }
  }
  function tmSave(sure) {
    var t = tmInfo(), d = S.tm; if (!t || !d || (d.ci === d.ci0 && d.co === d.co0)) return;
    if (!sure) { var w = tmWarn(d); if (w) { S.tmLw = w; S.banner = ''; draw(); say(w.text); return; } }
    S.tmLw = null;
    var args = { p_property_id: pid(), p_uid: String(bk().uid || S.uid), p_checkin_time: d.ci === t.inMin ? null : tmHhmm(d.ci), p_checkout_time: d.co === t.outMin ? null : tmHhmm(d.co), p_reason: 'Stay times in Edit booking', p_idempotency_key: L().newKey('times') };
    run('Save times', 'booking_times_set_v1', args, function (r) {
      if (r.ok === false) { S.banner = r.outcome === 'denied' ? 'Only an owner or admin can change the times.' : r.outcome === 'not_found' ? 'This stay is no longer on the calendar.' : r.outcome === 'invalid_state' ? 'This booking is not open for changes.' : 'That time could not be saved. Pick it again.'; draw(); say(S.banner); return; }
      d.ci0 = d.ci; d.co0 = d.co; wrote('Times saved.'); S.saved = { text: 'Times saved.' + (r.clash_late ? ' Another guest checks in that day.' : r.clash_early ? ' Another guest checks out that day.' : '') };
      if (S.h.onChanged) { try { S.h.onChanged(); } catch (e) { /* ok */ } } draw();
    });
  }
  function tmFee(which) {
    var t = tmInfo(), d = S.tm, fees = S.f.fees || {}; if (!t || !d) return;
    var late = which === 'late', hrs = late ? Math.max(0, d.co - t.outMin) / 60 : Math.max(0, t.inMin - d.ci) / 60; if (!(hrs > 0)) return;
    S.ch = { discount: false, kind: 'early_late', el: late ? 'fee_late_checkout' : 'fee_early_checkin', report: '', key: '' };
    S.in.what = (late ? 'Late check-out to ' + tmWord(d.co) : 'Early check-in at ' + tmWord(d.ci)); S.in.amount = ''; S.in.hours = String(hrs); S.in.from = 'guest';
    S.view = 'charge'; S.banner = ''; S.fail = null; if (tabOk('charges')) S.tab = 'charges'; draw(); focusField('hours');
  }
  function airbnbStay() {
    var b = bk(), c = f_().contact || {}, url = (window.R_Record && window.R_Record.lib && window.R_Record.lib.AIRBNB_URL) || 'https://www.airbnb.com/hosting/calendar';
    var t = tmOn() ? tmInfo() : null, d = t ? tmDraft(t) : null, ciW = d ? tmWord(d.ci0) + (d.ci0 < t.inMin ? ' \u00b7 early' : '') : '2:00 pm', coW = d ? tmWord(d.co0) + (d.co0 > t.outMin ? ' \u00b7 late' : '') : '12:00 noon';
    return card('Dates', '📅 Dates', '<div class="BK_diff BK_diff2"><div><dt>Check-in</dt><dd><b>' + esc(L().dayText(b.checkin)) + '</b>' + esc(ciW) + '</dd></div><div><dt>Check-out</dt><dd><b>' + esc(L().dayText(b.checkout)) + '</b>' + esc(coW) + '</dd></div></div>' + timesHtml(t) +
      one('<a class="btn btn-secondary" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + ic('ext') + 'Change in Airbnb</a>')) +
      card('Direct nights', '➕ Staying on, paying us', one(btn('add-nights', 'btn-secondary', 'plus', 'Add direct nights', { dis: !isOwnerAdmin(S.h.role) })));
  }
  function f_() { return S.f; }

  // ------------------------------------------------------------------------------------------------ Guests tab
  function loadComps() {
    var st = S, f = st.f; if (!f || !f.booking.guest_id || st.compsFor === f.booking.guest_id + st.gen + st.compN) return;
    st.compsFor = f.booking.guest_id + st.gen + (st.compN || ''); var key = st.compsFor;
    call('list_guest_companions_v1', { p_guest_id: f.booking.guest_id }).then(function (r) {
      if (S !== st || st.compsFor !== key) return;
      var rows = r.ans; st.comps = Array.isArray(rows) ? rows.filter(function (x) { return x && x.id; }).map(function (x) { return { id: x.id, name: String(x.name || ''), idOn: !!x.id_photo_path }; }) : (r.net || r.err ? null : []);
      st.compsErr = !Array.isArray(rows); draw();
    });
  }
  function initials(n) { var p = trim(n).split(/\s+/).filter(Boolean); return ((p[0] || '?').charAt(0) + (p.length > 1 ? p[p.length - 1].charAt(0) : '')).toUpperCase(); }
  function personRow(id, name, sub, idOn, canMore) {
    var h = '<li><span class="BK_av" aria-hidden="true">' + esc(initials(name)) + '</span><span><b>' + esc(name) + '</b><small>' + (idOn === null ? '' : idOn ? ic('idcard') + 'ID on file' : ic('alert') + 'No ID yet') + (sub ? (idOn === null ? '' : ' · ') + esc(sub) : '') + '</small></span>' +
      (canMore ? '<button class="iconbtn" type="button" data-bk="comp-more" data-v="' + esc(id) + '" aria-label="More for ' + esc(name) + '" aria-expanded="' + (S.rowMenu === id) + '">' + ic('more') + '</button>' : '<span></span>') + '</li>';
    if (S.rowMenu === id) h += '<li class="BK_rowact">' + (S.rowConfirm === id ? '<p class="BK_note">' + ic('alert') + 'Remove ' + esc(name) + ' from this stay?</p>' + two(btn('comp-keep', 'btn-secondary', 'back', 'Keep'), btn('comp-remove', 'btn-danger', 'x', 'Remove', { v: id, dis: S.busy })) : one(btn('comp-ask', 'btn-secondary', 'x', 'Remove ' + name, { v: id }))) + '</li>';
    return h;
  }
  function guestsBody() {
    var f = S.f, b = bk(), m = money_(), staying = b.staying_count == null ? null : b.staying_count, h = '';
    var idHref = './guest/?for=id#' + encodeURIComponent(b.uid || ''), canId = isOwnerAdmin(S.h.role) || true;
    if (m && f.contact) {
      var gi = S.in;
      h += card('Main guest', '👤 Main guest', '<p class="help">The name on the booking, and how to reach them.</p>' +
        field('bk-f-gname', 'Full name', textIn('gname', { value: b.guest_name || '', max: 80 })) + field('bk-f-gphone', 'Phone', textIn('gphone', { value: f.contact.phone || '', type: 'tel', mode: 'tel', max: 30 })) + field('bk-f-gemail', 'E-mail', textIn('gemail', { value: f.contact.email || '', type: 'email', mode: 'email', max: 120 })) +
        (guestDirty() ? one(btn('guest-save', 'btn-primary', 'check', 'Save guest details', { dis: S.busy })) : '') +
        two('<a class="btn btn-secondary" href="' + esc(idHref) + '">' + ic('idcard') + 'ID photo</a>', b.guest_id ? '<a class="btn btn-secondary" href="#guests/' + esc(b.guest_id) + '">' + ic('user') + 'Guest card</a>' : btn('noop', 'btn-secondary', 'user', 'Guest card', { dis: true })));
    }
    var comps = S.comps || [];
    var canStep = staying != null && b.staying_version != null; // A1 item 1: no stay_staying row, no stepper
    var step = '<div class="BK_steprow"><p class="help">' + (staying == null ? '<b>Booked for ' + (b.pax == null ? '—' : b.pax) + '</b>' : '<b>' + staying + ' staying</b> · booked for ' + (b.pax == null ? '—' : b.pax)) + ' · up to ' + L().MAX_GUESTS + '</p>' + (canStep ? '<div class="BK_step">' + '<button class="iconbtn" type="button" data-bk="step" data-v="-1" aria-label="One fewer guest"' + (S.busy || staying <= 1 ? ' disabled' : '') + '>' + ic('minus') + '</button><b>' + staying + '</b>' +
      '<button class="iconbtn" type="button" data-bk="step" data-v="1" aria-label="One more guest"' + (S.busy || staying >= L().MAX_GUESTS ? ' disabled' : '') + '>' + ic('plus') + '</button></div>' : '') + '</div>';
    var list = '<ul class="BK_people">' + personRow('main', b.guest_name || 'Guest', 'Main guest', null, false) + comps.map(function (c) { return personRow(c.id, c.name, '', c.idOn, can_comp()); }).join('') + '</ul>';
    var addRow = S.addComp ? field('bk-f-comp', 'Companion name', textIn('comp', { max: 80 })) + two(btn('comp-cancel', 'btn-secondary', 'x', 'Cancel'), btn('comp-add-go', 'btn-primary', 'check', 'Add guest', { dis: S.busy })) : two('<a class="btn btn-secondary" href="' + esc(idHref) + '">' + ic('idcard') + 'ID photo</a>', btn('comp-add', 'btn-secondary', 'plus', 'Add guest', { dis: !can_comp() }));
    h += card('Guests staying', '👥 Guests staying', step + list + addRow);
    if (!m) h += note('info', !isOwnerAdmin(S.h.role) ? 'Staff see guests only. Money, contact and changes to the stay are for owner and admin.'
      : f.kind === 'airbnb' ? 'Airbnb collects the money for this stay, so no totals show here. Payouts are in the Airbnb app.'
      : 'Money for this stay is not shown to your account.'); // 3.4.73: the staff note was shown to an owner on an Airbnb stay (the server sends no money for any Airbnb stay)
    return h;
  }
  function can_stay() { return true; }
  function can_comp() { return !!bk().guest_id; }
  function guestDirty() {
    var f = S.f, b = bk(), i = S.in; if (!f.contact) return false;
    return (i.gname != null && trim(i.gname) !== trim(b.guest_name)) || (i.gphone != null && trim(i.gphone) !== trim(f.contact.phone)) || (i.gemail != null && trim(i.gemail) !== trim(f.contact.email));
  }

  // ------------------------------------------------------------------------------------------------ Charges tab
  var KIND_ORDER_NOTE = '';
  // 3.5.3 (board TimesPaid): an early or late fee line says how many hours, where it came from (Booked on the site, Added by ...) and, once the server says so
  // (line.paid), Paid · <method> or Due under its amount. An owner or admin links a payment to a Due line here (booking_payment_link_v1); an older server shows neither.
  var LINK_OFF = false;
  var FEE_KINDS = ['fee_early_checkin', 'fee_late_checkout'];
  function feeLine(l) { return !!l && FEE_KINDS.indexOf(l.kind) >= 0 && typeof l.paid === 'boolean' && !l.reverses_id && !l.reversed; }
  function feeHours(l) { var fees = (S.f && S.f.fees) || {}, r = Number(l.kind === 'fee_early_checkin' ? fees.early_per_hour : fees.late_per_hour), h = r > 0 ? Number(l.amount) / r : 0; return h > 0 && Math.round(h * 2) === h * 2 ? h : 0; }
  function payWord(m) { return m ? ({ gcash: 'GCash', bank: 'Bank', cash: 'Cash', deposit: 'Deposit', messenger_gcash: 'GCash', gcash_qr: 'GCash' }[m] || 'Other') : ''; }
  function feeChip(l) {
    if (!l.paid) return '<span class="pill p-warn">Due</span>';
    var ids = l.paid_by_payment_ids || [], p = (S.f.payments || []).filter(function (x) { return ids.indexOf(x.id) >= 0; })[0], w = payWord(p && p.method);
    return '<span class="pill p-ok">' + esc(w ? 'Paid \u00b7 ' + w : 'Paid') + '</span>';
  }
  function linkable() { return (S.f.payments || []).filter(function (p) { return p.direction === 'in' && p.kind === 'stay' && !p.voided && !p.adjustment_id; }); }
  function linkHtml(l) {
    if (LINK_OFF || !feeLine(l) || l.paid || !isOwnerAdmin(S.h.role)) return '';
    if (S.lk !== l.id) return '<li class="BK_lk">' + one(btn('link-open', 'btn-secondary', 'wallet', 'Link a payment', { v: l.id, dis: S.busy })) + '</li>';
    var ps = linkable();
    return '<li class="BK_lk"><div class="BK_ask">' + (ps.length ? '<p>' + esc('Which payment pays ' + (L().KIND_WORDS[l.kind] || 'this line') + '?') + '</p>' + one.apply(null, ps.map(function (p) { return btn('link-go', 'btn-secondary', 'wallet', [payWord(p.method), money(p.amount), L().dayShort(p.on)].filter(Boolean).join(' \u00b7 '), { v: p.id, dis: S.busy }); }))
      : note('info', 'No payment to link yet. Record it with Add payment first.')) + one(btn('link-cancel', 'btn-secondary', 'x', 'Not now', { dis: S.busy })) + '</div></li>';
  }
  function linkGo(payId) {
    var st = S, adj = st.lk; if (!adj || !payId || st.busy) return;
    st.busy = true; st.banner = ''; draw();
    call('booking_payment_link_v1', { p_payment_id: payId, p_adjustment_id: adj, p_reason: 'Linked in Edit booking' }).then(function (r) {
      if (S !== st) return; st.busy = false;
      if (r.net) { st.banner = 'No signal. Nothing was linked.'; draw(); say(st.banner); return; }
      if ((r.err && absent(r.err)) || (!r.err && r.ans == null)) { LINK_OFF = true; st.lk = null; draw(); return; } // an older server: the action goes, quietly
      if (r.err || !r.ans || r.ans.ok === false) { st.banner = r.ans && r.ans.outcome === 'denied' ? 'Only an owner or admin can link a payment.' : 'That payment cannot pay this line. Nothing was linked.'; draw(); say(st.banner); return; }
      wrote('Payment linked.'); st.lk = null; st.saved = { text: 'Payment linked.' }; refresh();
    });
  }
  function lineRow(l) {
    var em = L().KIND_EMOJI[l.kind] || '🧾', what = L().KIND_WORDS[l.kind] || 'Line', sub = [l.reason, l.actor_name].filter(Boolean).join(' · '), neg = Number(l.amount) < 0, fee = feeLine(l), title = what;
    if (fee) { var hr = feeHours(l), an = String(l.actor_name || ''); title = what + (hr ? ', ' + hr + ' h' : ''); sub = l.policy_clause === 'booked_on_site' ? 'Booked on the site' : an ? 'Added by ' + an.charAt(0).toUpperCase() + an.slice(1) : ''; }
    var inner = '<span class="em" aria-hidden="true">' + em + '</span><span>' + esc(title) + (l.reverses_id ? ' (reversed)' : '') + '<small>' + esc(sub) + '</small></span><span class="amt' + (neg ? ' BK_minus' : '') + '">' + esc(L().signed(l.amount).replace('+', l.kind === 'base_quote' ? '' : '+')) + (fee ? '<small class="BK_chip">' + feeChip(l) + '</small>' : '') + '</span>';
    if (L().reversible(l) && S.h.role && isOwnerAdmin(S.h.role)) return '<li><button class="BK_lb" type="button" data-bk="line" data-v="' + esc(l.id) + '" aria-label="' + esc(title + ' ' + L().money(l.amount) + (fee ? (l.paid ? ', paid' : ', due') : '') + ', tap to reverse') + '">' + inner + '</button></li>' + linkHtml(l);
    return '<li>' + inner + '</li>' + linkHtml(l);
  }
  function chargesBody() {
    var f = S.f, c = can(), t = f.totals, d = f.deposit, due = f.due || {}, h = '';
    var lines = (f.lines || []).filter(function (l) { return !(l.reversed && false); });
    h += card('Charges', '🧾 What the guest owes', '<ul class="BK_lines">' + lines.map(lineRow).join('') + '<li class="BK_sum"><span></span><span>Total</span><span class="amt">' + esc(money(t.total_due)) + '</span></li></ul>' +
      S.rev ? '' : '');
    // the card is rebuilt below with its buttons and the reverse confirm
    h = card('Charges', '🧾 What the guest owes', '<ul class="BK_lines">' + lines.map(lineRow).join('') + '<li class="BK_sum"><span></span><span>Total</span><span class="amt">' + esc(money(t.total_due)) + '</span></li></ul>' + reverseHtml() +
      (lines.some(feeLine) ? note('info', 'Each payment can name the fee it pays.') : '') +
      two(btn('charge-open', 'btn-secondary', 'plus', 'Add charge', { v: 'charge', dis: !c.add_charge }), btn('charge-open', 'btn-secondary', 'star', 'Add discount', { v: 'discount', dis: !c.add_discount })));
    var pays = (f.payments || []).filter(function (p) { return !p.voided; });
    h += '<section class="card glass A_card RP_card" aria-label="Payments"><h3 class="hd">💸 Payments</h3><ul class="RP_list">' + (pays.length ? pays.map(payRow).join('') : '<li><div class="RP_row"><span class="RP_none" aria-hidden="true">' + ic('camera') + '</span><span>No payments yet</span><span class="amt">' + esc(money(0)) + '</span></div></li>') + '</ul>' +
      '<button class="btn btn-primary btn-block" type="button" data-bk="pay-add">' + ic('plus') + 'Add payment</button></section>';
    var dl = '<ul class="BK_lines"><li><span class="em" aria-hidden="true">🔒</span><span>Held<small>' + (d.required != null ? 'Asked ' + esc(money(d.required)) : 'Not asked') + '</small></span><span class="amt">' + esc(money(d.held)) + '</span></li>' +
      (d.applied > 0 ? '<li><span class="em" aria-hidden="true">🧾</span><span>Taken for what was owed</span><span class="amt BK_minus">' + esc(money(-d.applied)) + '</span></li>' : '') +
      (d.returned > 0 ? '<li><span class="em" aria-hidden="true">↩️</span><span>Returned</span><span class="amt BK_minus">' + esc(money(-d.returned)) + '</span></li>' : '') + '<li class="BK_sum"><span></span><span>To return</span><span class="amt">' + esc(money(due.deposit_return)) + '</span></li></ul>';
    var take = c.apply_deposit ? Math.min(t.owed, d.held) : 0;
    h += card('Deposit', '🔒 Deposit', dl + (S.depAsk && take > 0 ? note('alert', 'Take ' + money(take) + ' from the deposit for what is owed?') + two(btn('dep-cancel', 'btn-secondary', 'x', 'Not now', { dis: S.busy }), btn('dep-go', 'btn-primary', 'check', 'Take ' + money(take), { dis: S.busy })) : two(btn('dep-apply', 'btn-secondary', 'wallet', take > 0 ? 'Take ' + money(take) + ' owed' : 'Take owed', { dis: S.busy || !c.apply_deposit || !(take > 0) }), btn('refund-open', 'btn-secondary', 'send', due.deposit_return > 0 ? 'Return ' + money(due.deposit_return) : 'Return deposit', { v: 'deposit_return', dis: !c.return_deposit || !(due.deposit_return > 0) }))));
    if (due.refund > 0 && c.record_refund) h += card('Refund', '↩️ Refund to send', one(btn('refund-open', 'btn-primary', 'send', 'Record refund sent', { v: 'refund' })) , '');
    var hist = L().historyOf(lines);
    if (hist.length > 1) h += card('History', '🕑 History', '<ul class="BK_lines">' + hist.slice(0, 8).map(function (g) { return '<li><span class="em" aria-hidden="true">·</span><span>' + esc(g.lines.map(function (l) { return L().KIND_WORDS[l.kind] || 'Line'; }).filter(function (x, i, a) { return a.indexOf(x) === i; }).join(', ')) + '<small>' + esc((g.actor || '') + (g.at ? ' · ' + L().dayShort(String(g.at).slice(0, 10)) : '')) + '</small></span><span></span></li>'; }).join('') + '</ul>');
    return h;
  }
  function payRow(p) {
    var out = p.direction === 'out', word = p.kind === 'security_deposit' ? 'Deposit' : p.kind === 'refund' ? 'Refund' : p.kind === 'deposit_return' ? 'Deposit returned' : p.kind === 'deposit_applied' ? 'Deposit applied' : 'Stay';
    var meta = [L().dayShort(p.on), p.method ? ({ gcash: 'GCash', bank: 'Bank', cash: 'Cash', deposit: 'Deposit', messenger_gcash: 'GCash', gcash_qr: 'GCash' }[p.method] || 'Other') : '', p.reference ? 'ref ' + String(p.reference).slice(-4) : ''].filter(Boolean).join(' · ');
    var inner = '<span class="RP_none" aria-hidden="true">' + ic(out ? 'send' : 'wallet') + '</span><span>' + esc(word) + '<small>' + esc(meta) + '</small></span><span class="amt">' + esc((out ? '−' : '') + money(p.amount)) + '</span>';
    var tap = !out && p.method !== 'deposit' && isOwnerAdmin(S.h.role);
    return '<li>' + (tap ? '<button class="RP_row" type="button" data-bk="pay-row" data-v="' + esc(p.id) + '" aria-label="' + esc(word + ' ' + money(p.amount) + ', tap to remove') + '">' + inner + '</button>' : '<div class="RP_row">' + inner + '</div>') + '</li>';
  }
  function reverseHtml() {
    var r = S.rev; if (!r) return '';
    var l = (S.f.lines || []).filter(function (x) { return x.id === r; })[0]; if (!l) return '';
    return '<div class="BK_ask BK_bad">' + '<p>' + ic('alert') + esc('Reverse ' + (L().KIND_WORDS[l.kind] || 'this line') + ' ' + money(l.amount) + '? A reversing line is added; nothing is deleted.') + '</p>' + field('bk-f-revr', 'Why', textIn('revr', { max: 200 })) +
      two(btn('rev-cancel', 'btn-secondary', 'x', 'Keep it'), btn('rev-go', 'btn-primary', 'check', 'Reverse', { dis: S.busy })) + '</div>';
  }

  // ------------------------------------------------------------------------------------------------ cancelled and pending (read only), staff role
  function cancelledBody() {
    var f = S.f, c = can(), due = f.due || {}, cl = cancelInfo(f), d = f.deposit, t = f.totals, h = '';
    var rows = '<div><dt>Kept' + (cl.kept > 0 ? '' : '') + '</dt><dd>' + esc(money(cl.kept)) + '</dd></div><div><dt>Deposit</dt><dd>' + esc(money(due.deposit_return)) + '</dd></div><div class="BK_back"><dt>Refund due</dt><dd>' + esc(money((due.refund || 0) + (due.deposit_return || 0))) + '</dd></div>';
    var help = (cl.who ? 'By ' + cl.who + (cl.at ? ' on ' + L().dayShort(cl.at.slice(0, 10)) : '') + '. ' : '') + (c.reopen && c.reopen_until ? 'Undo cancel works until ' + L().dayShort(c.reopen_until.slice(0, 10)) + ' while the dates are free.' : '');
    var sent = (t && due.refund === 0 && due.deposit_return === 0);
    h += card('Refund', '💸 Refund', (help ? '<p class="help">' + esc(help) + '</p>' : '') + '<dl class="BK_out">' + rows + '</dl>' + (sent ? '' : note('clock', 'Not sent yet. It goes back the way it came.')) +
      (c.reopen ? two(btn('reopen', 'btn-secondary', 'repeat', 'Undo cancel', { dis: S.busy }), btn('refund-open', 'btn-primary', 'send', 'Refund sent', { v: due.refund > 0 ? 'refund' : 'deposit_return', dis: !c.record_refund && !c.return_deposit || sent })) : one(btn('refund-open', 'btn-primary', 'send', 'Refund sent', { v: due.refund > 0 ? 'refund' : 'deposit_return', dis: !c.record_refund && !c.return_deposit || sent }))));
    h += one(btn('copy', 'btn-secondary', 'share', 'Copy message for the guest', { v: 'cancelled' }));
    return h;
  }
  function pendingBody() {
    var c = can(), b = bk(), h = '';
    h += card('Request', '📨 Booking request', '<p class="help">Charges and Cancel open once it is confirmed.</p>' + two(btn('decline', 'btn-secondary', 'x', 'Decline', { dis: !c.decline }), btn('confirm', 'btn-primary', 'check', 'Confirm', { dis: !c.confirm })));
    h += datesCard();
    return h;
  }
  function staffBody() { return guestsBody(); }
  function closedNote() { return card('Closed', '', note('info', 'This booking is closed. Nothing can change here.')); }

  // ------------------------------------------------------------------------------------------------ the sub views: cancel, charge, refund
  function subHead(title) { return '<div class="F_sheethead"><h2 class="ttl" id="bk-h" tabindex="-1">' + esc(title) + '</h2><button class="btn btn-secondary btn-sm RB_icb" type="button" data-bk="close" aria-label="Close">' + ic('close') + '</button></div>'; }
  function cancelView() {
    var f = S.f, b = bk(), c = can(), cv = S.cv, q = cv.quote && cv.quote.cancel, h = subHead('Cancel booking?');
    var away = L().nightsBetween(L().today(), b.checkin);
    h += '<div class="BK_body" style="margin-top:4px"><p class="BK_when num" style="margin:0">' + esc((b.guest_name || 'Guest') + ' · ' + L().rangeShort(b.checkin, b.checkout) + ' · ' + L().nightWord(b.nights) + (away > 0 ? ' · check-in in ' + (away === 1 ? '1 day' : away + ' days') : '')) + '</p>';
    h += card('Why', '', '<div class="field"><span class="lbl" id="bk-why">Why</span><div class="RB_chips" role="group" aria-labelledby="bk-why">' + REASONS.map(function (r) {
      var dis = r[0] === 'no_show' && !c.no_show; return '<button class="chip" type="button" data-bk="cancel-reason" data-v="' + r[0] + '" aria-pressed="' + (cv.code === r[0]) + '"' + (dis ? ' disabled aria-describedby="bk-nsh"' : '') + '>' + r[1] + ' ' + r[2] + '</button>'; }).join('') + '</div>' +
      (c.no_show ? '' : '<p class="BK_note" id="bk-nsh">' + ic('clock') + esc('No-show opens ' + (c.no_show_from ? L().dayText(c.no_show_from) + ' at 12:00 noon.' : 'at 12:00 noon the day after check-in.')) + '</p>') + '</div>');
    if (cv.busyQ) h += card('What happens', '💸 What happens', '<p class="BK_note" role="status">' + ic('clock') + 'Working out what the guest gets back…</p>');
    else if (cv.err) h += card('What happens', '💸 What happens', bad(cv.err));
    else if (q) {
      var back = (q.refund_due || 0) + (q.deposit_return_due || 0);
      h += card('What happens', '💸 What happens', '<dl class="BK_out"><div><dt>Paid for the stay</dt><dd>' + esc(money(q.received)) + '</dd></div><div><dt>We keep' + (q.kept_stay > 0 && keepPct(q) != null ? ' (' + keepPct(q) + '%)' : '') + '</dt><dd>' + esc(money(q.kept_stay)) + '</dd></div>' +
        (q.extras_due > 0 ? '<div><dt>Extras still due</dt><dd>' + esc(money(q.extras_due)) + '</dd></div>' : '') + '<div><dt>Deposit received</dt><dd>' + esc(money(q.deposit_return_due)) + '</dd></div><div class="BK_back"><dt>Back to the guest</dt><dd>' + esc(money(back)) + '</dd></div></dl>' +
        note('info', 'It goes back by ' + ({ gcash: 'GCash', bank: 'Bank', cash: 'cash' }[q.refund_method] || 'the way it came') + ' within 3 business days. Income drops to ' + money(q.kept_stay) + '.') +
        note('alert', 'Frees ' + L().rangeShort(b.checkin, b.checkout) + ' on Airbnb and ends the door code. ' + (q.reopen_until ? 'You can undo this for a day.' : 'This cannot be undone.'), 'BK_final') +
        (isOwnerAdmin(S.h.role) ? (cv.kept ? field('bk-f-kept', 'Keep this amount instead', textIn('kept', { money: true, mode: 'decimal', max: 10 })) + one(btn('kept-apply', 'btn-secondary', 'check', 'Work it out again')) : one(btn('kept-toggle', 'btn-ghost', 'note', 'Keep another amount'))) : ''));
    }
    h += card('Note', '', field('bk-f-note', 'Note for the record', textIn('note', { max: 200 })) + one(btn('cancel-copy', 'btn-secondary', 'share', 'Copy message for the guest', { dis: !q })));
    if (S.banner) h += bad(S.banner);
    if (S.fail) h += bad('No answer came back. It may not have saved.') + one(btn('retry', 'btn-secondary', 'refresh', 'Not saved yet · Retry', { dis: S.busy }));
    h += one(btn('cancel-go', 'btn-danger', 'xcircle', q && (q.refund_due + q.deposit_return_due) > 0 ? 'Cancel and refund ' + money(q.refund_due + q.deposit_return_due) : 'Cancel booking', { dis: S.busy || !q }), btn('cancel-back', 'btn-secondary', 'back', 'Keep booking', { dis: S.busy })) + '</div>';
    return h;
  }
  function keepPct(q) { var pol = (S.f && S.f.policy) || {}; return L().num(q.rule === 'late' ? pol.late_cancel_keep_pct : q.rule === 'no_show' ? pol.no_show_keep_pct : null); } // the rule's own percent from the policy; none shown when unknown
  function chargeView() {
    var f = S.f, ch = S.ch, c = can(), fees = f.fees || {}, h = subHead(ch.discount ? 'Add a discount' : 'Add a charge'), body = '';
    if (!ch.discount) {
      var kinds = [['early_late', '🕑', 'Early or late'], ['fee_other', '✨', 'Extra service'], ['damage_charge', '🥛', 'Damage']];
      body += '<div class="field"><span class="lbl" id="bk-kd">What for</span><div class="RB_chips" role="group" aria-labelledby="bk-kd">' + kinds.map(function (k) { return '<button class="chip" type="button" data-bk="charge-kind" data-v="' + k[0] + '" aria-pressed="' + (ch.kind === k[0]) + '">' + k[1] + ' ' + k[2] + '</button>'; }).join('') + '</div></div>';
    }
    if (ch.kind === 'early_late' && !ch.discount) {
      body += '<div class="field"><span class="lbl" id="bk-el">Which</span><div class="RB_chips" role="group" aria-labelledby="bk-el"><button class="chip" type="button" data-bk="charge-el" data-v="fee_early_checkin" aria-pressed="' + (ch.el === 'fee_early_checkin') + '">Early check-in</button><button class="chip" type="button" data-bk="charge-el" data-v="fee_late_checkout" aria-pressed="' + (ch.el === 'fee_late_checkout') + '">Late check-out</button></div></div>' +
        field('bk-f-hours', 'Hours', textIn('hours', { mode: 'decimal', max: 4 })) + (ch.el && Number(ch.el === 'fee_early_checkin' ? fees.early_per_hour : fees.late_per_hour) > 0 ? '<p class="BK_note">' + ic('info') + esc(money(ch.el === 'fee_early_checkin' ? fees.early_per_hour : fees.late_per_hour) + ' an hour, from the booking rules') + '</p>' // 3.5.3 (board FeeDue)
          : '<p class="BK_note">' + ic('info') + esc('Early ' + money(fees.early_per_hour) + ' an hour, late ' + money(fees.late_per_hour) + '. The price is worked out when you add it.') + '</p>') + field('bk-f-what', 'What happened', textIn('what', { max: 120, ph: 'Why the guest needs it' }));
    } else {
      body += field('bk-f-what', ch.discount ? 'Why' : ch.kind === 'damage_charge' ? 'What happened' : 'What for', textIn('what', { max: 120 })) +
        '<div class="RB_two">' + field('bk-f-amount', 'Amount', textIn('amount', { money: true, mode: 'decimal', max: 10 })) + (ch.kind === 'damage_charge' && !ch.discount ? '<div class="field"><span class="lbl" id="bk-tf">Take it from</span><select class="sel" id="bk-f-from" data-bkf="from" aria-labelledby="bk-tf" style="max-width:none;width:100%"><option value="deposit"' + (S.in.from !== 'guest' ? ' selected' : '') + '>Deposit</option><option value="guest"' + (S.in.from === 'guest' ? ' selected' : '') + '>Balance</option></select></div>' : '<span></span>') + '</div>';
      if (ch.discount) body += '<p class="BK_note">' + ic('info') + esc('Up to ' + money(c.discount_limit) + ' for you. Above that, the owner does it.') + '</p>';
    }
    if (ch.kind === 'damage_charge' && !ch.discount) {
      var reps = f.damage_reports || [];
      body += '<div class="field"><span class="lbl">Photo <span class="help RP_opt">needed for damage</span></span>' + (reps.length ? '<div class="RB_chips">' + reps.map(function (r) { return '<button class="chip" type="button" data-bk="charge-report" data-v="' + esc(r.id) + '" aria-pressed="' + (ch.report === r.id) + '">' + ic('camera') + esc(L().dayShort(String(r.at || '').slice(0, 10)) + (r.note ? ' · ' + r.note : '')) + '</button>'; }).join('') + '</div>' : '') +
        one(btn('report-damage', 'btn-secondary', 'camera', reps.length ? 'Report another' : 'Take a photo')) + '</div>';
    }
    var needPhoto = ch.kind === 'damage_charge' && !ch.discount && !ch.report;
    var h2 = '<section class="card glass A_card stack">' + body + '</section>';
    if (S.banner) h2 += bad(S.banner);
    if (S.fail) h2 += bad('No answer came back. It may not have saved.') + one(btn('retry', 'btn-secondary', 'refresh', 'Not saved yet · Retry', { dis: S.busy }));
    h2 += one(btn('charge-go', 'btn-primary', 'check', ch.discount ? 'Add discount' : 'Add charge', { dis: S.busy || needPhoto || !ch.kind, desc: needPhoto ? 'bk-needph' : '' }) + (needPhoto ? '<p class="BK_note" id="bk-needph">' + ic('camera') + 'Take the photo first. Damage needs one.</p>' : ''), btn('back', 'btn-secondary', 'back', 'Back', { dis: S.busy }));
    return h + '<div class="BK_body" style="margin-top:4px">' + h2 + '</div>';
  }
  function refundView() {
    var f = S.f, rf = S.rf, due = f.due || {}, dep = rf.kind === 'deposit_return', h = subHead(dep ? 'Return the deposit' : 'Record refund sent');
    var body = '<p class="help">' + esc(dep ? 'Record that the deposit went back to the guest.' : 'Record that the refund was sent. Nothing is sent from here.') + '</p>' + field('bk-f-ramount', 'Amount', textIn('ramount', { money: true, mode: 'decimal', max: 10 })) +
      '<div class="field"><span class="lbl" id="bk-rm">Sent by</span><div class="RB_chips" role="group" aria-labelledby="bk-rm">' + METHODS.map(function (m) { return '<button class="chip" type="button" data-bk="rf-method" data-v="' + m[0] + '" aria-pressed="' + (rf.method === m[0]) + '">' + m[1] + '</button>'; }).join('') + '</div></div>' + (rf.method === 'cash' ? '' : field('bk-f-rref', 'Reference', textIn('rref', { max: 60 })));
    var out = '<section class="card glass A_card stack">' + body + '</section>';
    if (S.banner) out += bad(S.banner);
    if (S.fail) out += bad('No answer came back. It may not have saved.') + one(btn('retry', 'btn-secondary', 'refresh', 'Not saved yet · Retry', { dis: S.busy }));
    out += one(btn('rf-go', 'btn-primary', 'send', dep ? 'Record deposit returned' : 'Record refund sent', { dis: S.busy || !rf.method }), btn('back', 'btn-secondary', 'back', 'Back', { dis: S.busy }));
    return h + '<div class="BK_body" style="margin-top:4px">' + out + '</div>';
  }

  // ------------------------------------------------------------------------------------------------ draw
  function mainHtml() {
    var f = S.f, b = bk(), m = money_(), h = headHtml(), body = '';
    if (S.phase === 'ok') {
      if (f.flags && f.flags.needs_review) body += bad('Check the money on this booking. It was changed outside this sheet.');
      else if (f.flags && f.flags.changed_outside) body += note('info', 'Dates or price were changed outside this sheet.');
      body += savedHtml() + bannerHtml();
      if (!m && L().tabsFor(f, S.h.role).length < 2) body += staffBody(); // 3.4.74: an owner or admin on an Airbnb stay has no money but does have Stay + Guests
      else if (b.status === 'cancelled') body += cancelledBody();
      else if (b.status === 'pending') body += pendingBody();
      else if (b.status !== 'confirmed') body += closedNote();
      else if (S.tab === 'guests') body += guestsBody();
      else if (S.tab === 'charges' && f.kind !== 'airbnb') body += chargesBody();
      else body += stayBody();
    }
    return h + '<div class="BK_body">' + body + '</div>';
  }
  function draw() {
    if (!S || !S.root || !S.root.body) return;
    var keep = null, scroll = 0, rootEl = S.root.sheet;
    try { var ae = typeof document !== 'undefined' ? document.activeElement : null; if (ae && ae.id && /^bk-f-/.test(ae.id) && typeof ae.selectionStart === 'number') keep = { id: ae.id, a: ae.selectionStart, b: ae.selectionEnd }; else if (ae && ae.getAttribute && ae.getAttribute('data-bk')) keep = { sel: '[data-bk="' + ae.getAttribute('data-bk') + '"]' + (ae.getAttribute('data-v') != null ? '[data-v="' + ae.getAttribute('data-v') + '"]' : '') }; scroll = rootEl.scrollTop || 0; } catch (e) { keep = null; }
    var html;
    if (S.phase === 'loading' && !S.f) html = subHead('Booking') + '<div class="BK_body"><p class="BK_note" role="status">' + ic('clock') + 'Loading the booking…</p></div>';
    else if (S.phase === 'fail' && !S.f) html = subHead('Booking') + '<div class="BK_body">' + bad(S.failMsg || 'The booking could not load.') + one(btn('reload', 'btn-secondary', 'refresh', 'Try again')) + '</div>';
    else html = S.view === 'cancel' ? cancelView() : S.view === 'charge' ? chargeView() : S.view === 'refund' ? refundView() : mainHtml();
    S.root.body.innerHTML = html;
    try { rootEl.scrollTop = scroll; } catch (e) { /* ok */ }
    try {
      var n = null; if (keep && keep.id) { n = el(keep.id); if (n && n.focus) { n.focus(); if (n.setSelectionRange && keep.a != null) n.setSelectionRange(keep.a, keep.b); } } else if (keep && keep.sel && S.root.body.querySelector) { n = S.root.body.querySelector(keep.sel); if (n && n.focus && !n.disabled) n.focus(); }
    } catch (e) { /* a courtesy */ }
  }
  function focusHead() { try { var h = el('bk-h'); if (h && h.focus) h.focus(); } catch (e) { /* a courtesy */ } }

  // ------------------------------------------------------------------------------------------------ the quote of a date change
  function changeArgs(commit) {
    var b = bk(), d = S.dr, price = trim(S.in.price) !== '' ? Number(String(S.in.price).replace(/[^\d.]/g, '')) : null;
    return { p_booking_id: b.id, p_checkin: d.ci, p_checkout: d.co, p_commit: !!commit, p_expected_version: S.f.folio_version, p_quoted_delta: commit && S.quote ? S.quote.change.delta : null, p_price_override: S.price && price != null && isFinite(price) && price > 0 ? price : null,
      p_override_uids: null, p_reason: trim(S.in.reason) || null, p_idempotency_key: commit ? S.key : null, p_reverts_change_id: null };
  }
  function requote(keepAsk) { // keepAsk: the "Save with reason" tap draws the quote and waits for Save (it never commits)
    var st = S, d = st.dr, b = bk(); st.quote = null; st.qErr = null; if (!keepAsk) st.ask = null; st.key = ''; var n = ++st.qn;
    if (d.ci === b.checkin && d.co === b.checkout) { st.qBusy = false; draw(); return; }
    if (!(d.co > d.ci)) { st.qErr = 'Check-out must be after check-in.'; st.qBusy = false; draw(); return; }
    st.qBusy = true; draw();
    call('booking_change_v1', changeArgs(false)).then(function (r) {
      if (S !== st || st.qn !== n) return; st.qBusy = false;
      if (r.net) { st.qErr = 'No signal. The price could not be checked.'; draw(); return; }
      if (r.err || !r.ans) { st.qErr = absent(r.err) ? 'Changing dates is not available yet.' : 'The price could not be checked.'; draw(); return; }
      var a = r.ans;
      if (a.outcome === 'quote' && a.change) { st.quote = a; st.ask = null; st.key = L().newKey('chg'); draw(); say('Check the preview, then Save.'); return; }
      var m = L().say(a);
      if (a.outcome === 'needs_reason') { st.ask = m; st.key = L().newKey('chg'); draw(); say(m.text); return; }
      if (a.outcome === 'stale') { st.quote = null; refresh(); return; }
      st.qErr = m.text; draw(); say(m.text);
    });
  }
  function setDates(ci, co, moved) { S.dr = { ci: ci, co: co }; S.pendingTouched = true; S.in.reason = ''; S.in.price = ''; S.price = false; requote(); }
  function commitChange() {
    var st = S; if (!st.quote || st.busy) return;
    if (!st.key) st.key = L().newKey('chg');
    var args = changeArgs(true), before = { ci: bk().checkin, co: bk().checkout }, prevGuest = bk().guest_name;
    run('Save the new dates', 'booking_change_v1', args, function (a) {
      if (a.outcome === 'changed') {
        var ch = Object.assign({}, a.change || st.quote.change); if (a.change_id) ch.change_id = a.change_id; wrote('Dates changed.'); // change_id is an id string, never the change itself
        var ups = ch.airbnb_nights_uncovered || [], downs = ch.airbnb_nights_to_unblock || [], tasks = [];
        if (ups.length) tasks.push('Block ' + ups.map(L().dayText).slice(0, 2).join(', ') + (ups.length > 2 ? ' and ' + (ups.length - 2) + ' more' : '') + ' in Airbnb');
        if (downs.length) tasks.push('Open ' + downs.map(L().dayText).slice(0, 2).join(', ') + (downs.length > 2 ? ' and ' + (downs.length - 2) + ' more' : '') + ' in Airbnb again');
        tasks.push('Update the door code');
        var owedAfter = (a.totals && a.totals.owed) || 0, credit = (a.totals && a.totals.credit) || 0;
        st.saved = { text: 'Dates changed.' + (owedAfter > 0 ? ' Guest owes ' + money(owedAfter) + '.' : credit > 0 ? ' Guest is owed ' + money(credit) + '.' : ''), undo: ch.change_id ? { revert: ch.change_id, ci: before.ci, co: before.co } : null, tasks: tasks, copy: 'changed',
          msg: { guest: prevGuest, checkin: ch.checkin, checkout: ch.checkout, nights: ch.nights_after, delta: ch.delta > 0 ? ch.nights_after - ch.nights_before : ch.delta < 0 ? ch.nights_after - ch.nights_before : 0, amount: ch.delta } };
        refresh();
        if (st.h.onChanged) try { st.h.onChanged(); } catch (e) { /* a courtesy */ }
        return;
      }
      if (a.outcome === 'needs_reason') { st.ask = L().say(a); draw(); say(st.ask.text); return; }
      if (a.outcome === 'conflict') { st.qErr = L().say(a).text; st.quote = null; draw(); return; }
      refuse(a);
    });
  }
  // A1 item 3: Undo asks the server for the exact reversal of this change (p_reverts_change_id), shows the quote, and needs the second tap like any change
  function undoArgs(u, commit, q) {
    return { p_booking_id: bk().id, p_checkin: u.ci, p_checkout: u.co, p_commit: !!commit, p_expected_version: S.f.folio_version, p_quoted_delta: commit && q ? q.change.delta : null, p_price_override: null, p_override_uids: null,
      p_reason: 'Undo the last change', p_idempotency_key: commit ? S.undoQ.key : null, p_reverts_change_id: u.revert };
  }
  function undoQuote() {
    var st = S, sv = st.saved, u = sv && sv.undo; if (!u || !u.revert || st.busy || st.undoQ) return;
    var q = st.undoQ = { busy: true, quote: null, key: '' }; st.banner = ''; draw();
    call('booking_change_v1', undoArgs(u, false, null)).then(function (r) {
      if (S !== st || st.undoQ !== q) return; q.busy = false; var a = r.ans;
      if (r.net) { st.undoQ = null; st.banner = 'No signal. The undo could not be checked.'; draw(); return; }
      if (!a || a.outcome !== 'quote' || !a.change) {
        st.undoQ = null;
        if (a && a.outcome === 'invalid_state' && a.reason === 'not_reversible') { sv.undo = null; st.banner = 'This change can no longer be undone. Change the dates again if you need to.'; }
        else st.banner = a ? L().say(a).text : 'Could not undo. Nothing was changed.';
        if (a && a.outcome === 'stale') refresh(); draw(); say(st.banner); return;
      }
      q.quote = a; q.key = L().newKey('und'); draw(); say('Check the preview, then put the dates back.');
    });
  }
  function undoGo() {
    var st = S, q = st.undoQ, u = st.saved && st.saved.undo; if (!q || !q.quote || !u || st.busy) return;
    run('Undo the date change', 'booking_change_v1', undoArgs(u, true, q.quote), function (b2) {
      if (b2.outcome === 'changed') { st.undoQ = null; st.saved = { text: 'Dates put back.', tasks: ['Check Airbnb and the door code again'] }; wrote(); refresh(); if (st.h.onChanged) try { st.h.onChanged(); } catch (e) { /* a courtesy */ } return; }
      st.undoQ = null; if (b2.outcome === 'invalid_state' && st.saved) st.saved.undo = null; refuse(b2);
    });
  }
  function undoCharge(id) {
    run('Undo the charge', 'booking_charge_reverse_v1', { p_adjustment_id: id, p_reason: 'Undone right after adding', p_idempotency_key: L().newKey('rev') }, function (r) { if (r.outcome === 'reversed') { wrote(); S.saved = { text: 'Charge taken off again.' }; refresh(); } else refuse(r); });
  }

  // ------------------------------------------------------------------------------------------------ the cancel flow
  function openCancel() {
    var b = bk(), def = can().no_show && false ? 'no_show' : 'guest';
    S.cv = { code: def, quote: null, busyQ: false, err: '', key: '', kept: false }; S.view = 'cancel'; S.in.note = ''; S.in.kept = ''; S.banner = ''; S.fail = null; draw(); focusHead(); quoteCancel();
  }
  function cancelArgs(commit) {
    var cv = S.cv, q = cv.quote && cv.quote.cancel, kept = cv.kept && trim(S.in.kept) !== '' ? Number(String(S.in.kept).replace(/[^\d.]/g, '')) : null;
    return { p_booking_id: bk().id, p_reason_code: cv.code, p_commit: !!commit, p_expected_version: S.f.folio_version, p_quoted_kept: commit && q ? q.kept_stay : null, p_override_kept: kept != null && isFinite(kept) ? kept : null, p_note: trim(S.in.note) || null, p_idempotency_key: commit ? cv.key : null };
  }
  function quoteCancel() {
    var st = S, cv = st.cv, n = (cv.qn = (cv.qn || 0) + 1); cv.busyQ = true; cv.err = ''; cv.quote = null; cv.key = ''; draw();
    call('booking_cancel_v1', cancelArgs(false)).then(function (r) {
      if (S !== st || cv.qn !== n) return; cv.busyQ = false;
      if (r.net) { cv.err = 'No signal. What the guest gets back could not be worked out.'; draw(); return; }
      if (r.err || !r.ans) { cv.err = absent(r.err) ? 'Cancelling is not available yet.' : 'It could not be worked out.'; draw(); return; }
      var a = r.ans;
      if (a.outcome === 'quote' && a.cancel) { cv.quote = a; cv.key = L().newKey('cnl'); draw(); return; }
      if (a.outcome === 'stale') { refresh(function () { quoteCancel(); }); return; }
      cv.err = L().say(a).text; draw(); say(cv.err);
    });
  }
  function commitCancel() {
    var st = S, cv = st.cv, q = cv.quote && cv.quote.cancel; if (!q || st.busy) return;
    var args = cancelArgs(true), guest = bk().guest_name, ci = bk().checkin, co = bk().checkout;
    run('Cancel the booking', 'booking_cancel_v1', args, function (a) {
      if (a.outcome === 'cancelled') {
        var c = a.cancel || q; wrote('Booking cancelled.'); st.view = 'main'; st.cv = null;
        var tasks = []; if ((c.airbnb_nights_to_unblock || []).length) tasks.push('Open ' + L().rangeShort(ci, co) + ' in Airbnb again'); tasks.push('Update the door code');
        st.saved = { text: 'Booking cancelled.' + ((c.refund_due || 0) + (c.deposit_return_due || 0) > 0 ? ' ' + money(c.refund_due + c.deposit_return_due) + ' goes back to the guest.' : ''), undo: c.reopen_until ? { reopen: true } : null, tasks: tasks, copy: 'cancelled',
          msg: { guest: guest, checkin: ci, checkout: co, refund: c.refund_due, depositBack: c.deposit_return_due, kept: c.kept_stay, method: ({ gcash: 'GCash', bank: 'bank', cash: 'cash' }[c.refund_method] || '') } };
        refresh(function () { st.tab = ''; }); if (st.h.onChanged) try { st.h.onChanged(); } catch (e) { /* a courtesy */ }
        return;
      }
      if (a.outcome === 'needs_reason') { st.banner = L().say(a).text; draw(); focusField('note'); return; }
      refuse(a);
    });
  }
  function reopen() {
    var st = S; if (st.busy) return;
    run('Undo the cancel', 'booking_reopen_v1', { p_booking_id: bk().id, p_expected_version: st.f.folio_version, p_reason: 'Cancel undone in the Edit booking sheet', p_idempotency_key: L().newKey('opn') }, function (a) {
      if (a.outcome === 'reopened') { wrote('Cancel undone.'); st.saved = { text: 'Cancel undone. The booking is back.', tasks: ['Block the nights in Airbnb again', 'Check the door code'] }; refresh(); if (st.h.onChanged) try { st.h.onChanged(); } catch (e) { /* ok */ } return; }
      refuse(a);
    });
  }
  function focusField(name) { try { var n = el('bk-f-' + name); if (n && n.focus) n.focus(); } catch (e) { /* ok */ } }

  // ------------------------------------------------------------------------------------------------ charges, deposit, refunds
  // 3.5.3 (board FeeDue): open({ uid, charge: { kind: 'early_late', el, hours, what } }) from the guest request dialog lands on the charge view, prefilled:
  // Early or late, the right kind, the hours, Guest pays. Staff still tap Add the charge. Only a confirmed direct stay that can take a charge; otherwise the sheet opens as usual.
  function preCharge(st) {
    var p = st.pre, f = st.f, b = f && f.booking, c = (f && f.can) || {}; st.pre = null;
    if (!p || !b || f.kind === 'airbnb' || b.status !== 'confirmed' || !c.add_charge || p.kind !== 'early_late') return false;
    st.ch = { discount: false, kind: 'early_late', el: FEE_KINDS.indexOf(p.el) >= 0 ? p.el : '', report: '', key: '' };
    st.in.what = String(p.what || '').slice(0, 120); st.in.amount = ''; st.in.hours = Number(p.hours) > 0 ? String(Number(p.hours)) : ''; st.in.from = 'guest';
    st.view = 'charge'; st.banner = ''; st.fail = null; if (tabOk('charges')) st.tab = 'charges';
    return true;
  }
  function openCharge(kind) { S.ch = { discount: kind === 'discount', kind: kind === 'discount' ? 'discount' : '', el: '', report: '', key: '' }; S.in.what = ''; S.in.amount = ''; S.in.hours = ''; S.in.from = 'deposit'; S.view = 'charge'; S.banner = ''; S.fail = null; draw(); focusHead(); }
  function chargeArgs() {
    var ch = S.ch, kind = ch.discount ? 'discount' : ch.kind === 'early_late' ? ch.el : ch.kind, amt = Number(String(S.in.amount || '').replace(/[^\d.]/g, '')), hrs = Number(String(S.in.hours || '').replace(/[^\d.]/g, ''));
    var isHours = kind === 'fee_early_checkin' || kind === 'fee_late_checkout';
    return { p_booking_id: bk().id, p_kind: kind, p_amount: isHours ? null : (isFinite(amt) && amt > 0 ? amt : null), p_hours: isHours && isFinite(hrs) && hrs > 0 ? hrs : null, p_waive_hours: null, p_reason: trim(S.in.what), p_take_from: kind === 'damage_charge' ? (S.in.from === 'guest' ? 'guest' : 'deposit') : 'guest',
      p_damage_report_id: kind === 'damage_charge' ? ch.report || null : null, p_expected_version: S.f.folio_version, p_idempotency_key: ch.key };
  }
  function chargeGo() {
    var st = S, ch = st.ch; if (st.busy) return; if (!ch.key) ch.key = L().newKey('chg'); var args = chargeArgs();
    if (!args.p_kind) { st.banner = 'Pick what it is for.'; draw(); return; }
    run('Add the charge', 'booking_charge_add_v1', args, function (a) {
      if (a.outcome === 'added') { wrote('Charge added.'); st.view = 'main'; st.ch = null; st.undoQ = null; st.tab = 'charges'; st.saved = { text: (ch.discount ? 'Discount added.' : 'Charge added.') + (a.totals && a.totals.owed > 0 ? ' Guest owes ' + money(a.totals.owed) + '.' : ''), undo: a.adjustment_id ? { reverse: a.adjustment_id } : null }; refresh(); if (st.h.onChanged) try { st.h.onChanged(); } catch (e) { /* ok */ } return; }
      st.banner = L().say(a).text; if (a.outcome === 'stale') { ch.key = ''; refresh(); } draw(); say(st.banner);
    });
  }
  function reverseGo() {
    var st = S, id = st.rev; if (!id || st.busy) return; var why = trim(S.in.revr); if (why.length < 3) { st.banner = 'Say why, in a few words.'; draw(); focusField('revr'); return; }
    if (!st.revKey) st.revKey = L().newKey('rev');
    run('Reverse the line', 'booking_charge_reverse_v1', { p_adjustment_id: id, p_reason: why, p_idempotency_key: st.revKey }, function (a) {
      if (a.outcome === 'reversed') { wrote('Line reversed.'); st.rev = null; st.revKey = ''; st.saved = { text: 'Line reversed. Nothing was deleted.' }; refresh(); return; }
      refuse(a);
    });
  }
  function applyDeposit() {
    var st = S, f = st.f, amt = Math.min(f.totals.owed, f.deposit.held); if (!(amt > 0) || st.busy) return;
    run('Take it from the deposit', 'booking_deposit_apply_v1', { p_booking_id: bk().id, p_amount: amt, p_expected_version: f.folio_version, p_idempotency_key: L().newKey('dep') }, function (a) {
      if (a.outcome === 'applied') { wrote('Taken from the deposit.'); st.saved = { text: money(amt) + ' taken from the deposit.' }; refresh(); if (st.h.onChanged) try { st.h.onChanged(); } catch (e) { /* ok */ } return; }
      refuse(a);
    });
  }
  function openRefund(kind) {
    var due = S.f.due || {}, k = kind === 'deposit_return' ? 'deposit_return' : 'refund'; S.rf = { kind: k, method: due.refund_method || '', key: '' }; S.in.ramount = String(k === 'refund' ? due.refund : due.deposit_return); S.in.rref = ''; S.view = 'refund'; S.banner = ''; S.fail = null; draw(); focusHead();
  }
  function refundGo() {
    var st = S, rf = st.rf; if (st.busy) return; if (!rf.key) rf.key = L().newKey('rfd');
    var amt = Number(String(S.in.ramount || '').replace(/[^\d.]/g, '')); if (!(amt > 0)) { st.banner = 'Check the amount.'; draw(); return; }
    var pay = (st.f.payments || []).filter(function (p) { return p.direction === 'in' && p.kind === (rf.kind === 'refund' ? 'stay' : 'security_deposit') && !p.voided; })[0];
    var args = { p_booking_id: bk().id, p_kind: rf.kind, p_amount: amt, p_method: rf.method, p_reference: trim(S.in.rref) || null, p_sent_on: L().today(), p_refund_of_payment_id: pay && rf.method === pay.method ? pay.id : null, p_idempotency_key: rf.key };
    run('Record the refund', 'booking_refund_record_v1', args, function (a) {
      if (a.outcome === 'recorded') { wrote('Refund recorded.'); st.view = 'main'; st.rf = null; st.saved = { text: (rf.kind === 'refund' ? 'Refund' : 'Deposit return') + ' of ' + money(amt) + ' recorded.', copy: 'refund', msg: { guest: bk().guest_name, amount: amt, method: ({ gcash: 'GCash', bank: 'bank', cash: 'cash' }[rf.method] || ''), on: L().today() } }; refresh(); if (st.h.onChanged) try { st.h.onChanged(); } catch (e) { /* ok */ } return; }
      st.banner = L().say(a).text; if (a.outcome === 'stale') { rf.key = ''; refresh(); } draw(); say(st.banner);
    });
  }

  // ------------------------------------------------------------------------------------------------ guests: details, count, companions
  function saveGuest() {
    var st = S, f = st.f, b = bk(), i = st.in, patch = {}, email = null;
    if (i.gname != null && trim(i.gname) !== trim(b.guest_name)) patch.display_name = trim(i.gname);
    if (i.gphone != null && trim(i.gphone) !== trim(f.contact.phone)) patch.contact_number = trim(i.gphone);
    if (i.gemail != null && trim(i.gemail) !== trim(f.contact.email) && trim(i.gemail)) email = trim(i.gemail);
    if ((!Object.keys(patch).length && !email) || st.busy) return;
    if (!b.guest_id) { st.banner = 'This booking has no guest card yet, so nothing was saved.'; draw(); say(st.banner); return; } // it used to do nothing at all
    function done() { wrote('Guest details saved.'); st.saved = { text: 'Guest details saved.' }; st.in.gname = st.in.gphone = st.in.gemail = null; refresh(); }
    function sendEmail(prefix) { // the e-mail is not a profile column: it goes through staff-guest-details, which keeps one already on file
      run('Save the e-mail', 'fn:staff-guest-details', { action: 'save', guest_id: b.guest_id, reason: 'Updated in the Staff app', email: email }, function (a) {
        var row = a && Array.isArray(a.saved) ? a.saved.filter(function (x) { return x && x.what === 'email'; })[0] : null;
        if (row && row.ok === false) { st.in.gname = st.in.gphone = st.in.gemail = null; wrote(); st.banner = (row.reason === 'email_kept' ? 'An e-mail is already on file, so it was kept.' : 'The e-mail did not save.') + (prefix ? ' ' + prefix : ''); refresh(); return; }
        if (a && a.ok === false) { st.banner = 'The e-mail did not save.' + (prefix ? ' ' + prefix : ''); draw(); return; }
        done();
      });
    }
    if (!Object.keys(patch).length) { sendEmail(''); return; }
    run('Save the guest details', 'save_guest_profile_v1', { p_guest_id: b.guest_id, p_patch: patch, p_expected_version: f.contact.version != null ? f.contact.version : null, p_reason: 'Updated in the Staff app' }, function (a) { // the version comes with the folio: without it a second change is refused as stale
      if (a && (a.ok === true || a.version != null)) { if (email) { st.in.gname = st.in.gphone = null; sendEmail('The name and phone were saved.'); return; } done(); return; }
      st.banner = 'The server did not accept it. Nothing was saved.'; draw();
    });
  }
  function setCount(delta) {
    var st = S, b = bk(); if (b.staying_count == null || b.staying_version == null) return; var n = b.staying_count + delta; if (n < 1 || n > L().MAX_GUESTS || st.busy) return;
    run('Change the guest count', 'set_stay_guest_count_v1', { p_property: pid(), p_uid: b.uid, p_count: n, p_expected_version: b.staying_version, p_reason: 'Guest count changed in the Staff app', p_idempotency_key: L().newKey('cnt') }, function (a) {
      if (a && a.ok !== false) { wrote(); st.saved = { text: 'Now ' + n + ' staying.' }; refresh(); return; }
      if (a && a.outcome === 'stale') { refuse(a); return; }
      st.banner = 'The server did not accept it. Nothing was saved.'; draw();
    });
  }
  function addCompanion() {
    var st = S, b = bk(), name = trim(S.in.comp).replace(/\s+/g, ' '); if (st.busy) return;
    if (name.length < 2 || /\d{4,}/.test(name)) { st.banner = 'Type the companion’s full name.'; draw(); focusField('comp'); return; }
    run('Add the companion', 'save_guest_companion_v1', { p_guest_id: b.guest_id, p_companion_id: null, p_patch: { name: name }, p_expected_version: null, p_reason: 'Companion changed in the Staff app' }, function (a) {
      if (a && a.ok !== false) { wrote(); st.addComp = false; st.in.comp = ''; st.compN = (st.compN || 0) + 1; st.compsFor = ''; st.saved = { text: name + ' added.' }; draw(); loadComps(); return; }
      st.banner = 'The server did not accept it. Nothing was saved.'; draw();
    });
  }
  function removeCompanion(id) {
    var st = S; if (st.busy) return;
    run('Remove the companion', 'delete_guest_companion_v1', { p_companion_id: id, p_reason: 'Companion changed in the Staff app' }, function (a) {
      if (a && a.ok !== false) { wrote(); st.rowMenu = ''; st.rowConfirm = ''; st.compN = (st.compN || 0) + 1; st.compsFor = ''; st.saved = { text: 'Removed from this stay.' }; draw(); loadComps(); return; }
      st.banner = 'The server did not accept it. Nothing was saved.'; draw();
    });
  }

  // ------------------------------------------------------------------------------------------------ copy the message
  function copyText(text, done) {
    function fallback() { try { var ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); var ok = document.execCommand && document.execCommand('copy'); document.body.removeChild(ta); done(!!ok); } catch (e) { done(false); } }
    try { if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(function () { done(true); }, fallback); return; } } catch (e) { /* fall through */ }
    fallback();
  }
  function copyMsg(kind) {
    var st = S, msg;
    if (kind === 'cancelled' && st.view === 'cancel' && st.cv && st.cv.quote) { var q = st.cv.quote.cancel; msg = { guest: bk().guest_name, checkin: bk().checkin, checkout: bk().checkout, refund: q.refund_due, depositBack: q.deposit_return_due, kept: q.kept_stay, method: ({ gcash: 'GCash', bank: 'bank', cash: 'cash' }[q.refund_method] || '') }; }
    else if (st.saved && st.saved.msg && st.saved.copy === kind) msg = st.saved.msg;
    else if (kind === 'cancelled') { var cl = cancelInfo(st.f), due = st.f.due || {}; msg = { guest: bk().guest_name, checkin: bk().checkin, checkout: bk().checkout, refund: due.refund, depositBack: due.deposit_return, kept: cl.kept, method: ({ gcash: 'GCash', bank: 'bank', cash: 'cash' }[due.refund_method] || '') }; }
    if (!msg) return; var text = L().copyMessage(kind, msg);
    copyText(text, function (ok) { var t = st.h.toast; if (t) t(ok ? 'Message copied. Paste it in the chat.' : 'Could not copy. Select it by hand.'); say(ok ? 'Message copied.' : 'Could not copy.'); });
  }

  // ------------------------------------------------------------------------------------------------ events
  function onClick(ev) {
    var t = ev && ev.target && ev.target.closest ? ev.target.closest('[data-bk]') : null; if (!t) return;
    var a = t.getAttribute('data-bk'), v = t.getAttribute('data-v');
    if (!S) return;
    if (a === 'scrim') { if (!S.busy && !dirty()) closeNow(false); else say('Close with the Close button to discard what you typed.'); return; }
    if (a === 'close') { if (!S.busy) closeNow(false); return; }
    if (S.busy && a !== 'retry') return;
    if (ev.preventDefault && t.tagName === 'A') { /* links keep their own behaviour */ }
    switch (a) {
      case 'reload': S.phase = 'loading'; draw(); loadFolio(); return;
      case 'tab': if (tabOk(v)) { S.tab = v; S.saved = null; S.undoQ = null; S.depAsk = false; S.banner = ''; S.rev = null; draw(); if (v === 'guests') loadComps(); } return;
      case 'retry': if (S.fail && S.fail.again) { var again = S.fail.again; S.fail = null; again(); } return;
      case 'night-more': setDates(S.dr.ci, L().addDays(S.dr.co, 1)); return;
      case 'night-less': if (L().nightsBetween(S.dr.ci, S.dr.co) > 1) setDates(S.dr.ci, L().addDays(S.dr.co, -1)); return;
      case 'discard': resetDraft(); S.banner = ''; draw(); return;
      case 'save': commitChange(); return;
      case 'tm-save': tmSave(false); return;
      case 'tm-lw-yes': if (S.tmLw) tmSave(true); return;
      case 'tm-lw-no': S.tmLw = null; draw(); return;
      case 'tm-fee': tmFee(v); return;
      case 'ask-save': if (trim(S.in.reason).length < 3) { S.banner = 'Say why, in a few words.'; draw(); focusField('reason'); return; } S.banner = ''; requote(true); return;
      case 'price': S.price = true; draw(); focusField('price'); return;
      case 'undo': if (S.saved && S.saved.undo) { var u = S.saved.undo; if (u.reopen) reopen(); else if (u.reverse) undoCharge(u.reverse); else if (u.revert) undoQuote(); } return;
      case 'undo-keep': S.undoQ = null; draw(); return;
      case 'undo-go': undoGo(); return;
      case 'dep-apply': S.depAsk = true; draw(); return;
      case 'dep-cancel': S.depAsk = false; draw(); return;
      case 'dep-go': S.depAsk = false; applyDeposit(); return;
      case 'copy': copyMsg(v); return;
      case 'cancel-open': openCancel(); return;
      case 'cancel-reason': S.cv.code = v; quoteCancel(); return;
      case 'cancel-back': S.view = 'main'; S.cv = null; S.banner = ''; S.fail = null; draw(); focusHead(); return;
      case 'cancel-go': commitCancel(); return;
      case 'cancel-copy': copyMsg('cancelled'); return;
      case 'kept-toggle': S.cv.kept = true; draw(); focusField('kept'); return;
      case 'kept-apply': quoteCancel(); return;
      case 'reopen': reopen(); return;
      case 'refund-open': openRefund(v); return;
      case 'rf-method': S.rf.method = v; draw(); return;
      case 'rf-go': refundGo(); return;
      case 'back': S.view = 'main'; S.ch = null; S.rf = null; S.banner = ''; S.fail = null; draw(); focusHead(); return;
      case 'charge-open': openCharge(v); return;
      case 'charge-kind': S.ch.kind = v; S.ch.report = ''; draw(); return;
      case 'charge-el': S.ch.el = v; draw(); return;
      case 'charge-report': S.ch.report = S.ch.report === v ? '' : v; draw(); return;
      case 'charge-go': chargeGo(); return;
      case 'link-open': S.lk = v; S.banner = ''; draw(); return;
      case 'link-cancel': S.lk = null; draw(); return;
      case 'link-go': linkGo(v); return;
      case 'report-damage': if (S.h.reportDamage) S.h.reportDamage(bk().id); else if (S.h.navigate) S.h.navigate('#stock'); return;
      case 'line': S.rev = v; S.revKey = ''; S.in.revr = ''; draw(); focusField('revr'); return;
      case 'rev-cancel': S.rev = null; draw(); return;
      case 'rev-go': reverseGo(); return;
      case 'pay-add': if (S.h.openAddPayment) S.h.openAddPayment(bk().id); return;
      case 'pay-row': if (S.h.openVoidPayment) S.h.openVoidPayment(bk().id, v); return;
      case 'guest-save': saveGuest(); return;
      case 'step': setCount(Number(v)); return;
      case 'comp-more': S.rowMenu = S.rowMenu === v ? '' : v; S.rowConfirm = ''; draw(); return;
      case 'comp-ask': S.rowConfirm = S.rowMenu; draw(); return;
      case 'comp-keep': S.rowMenu = ''; S.rowConfirm = ''; draw(); return;
      case 'comp-remove': removeCompanion(v); return;
      case 'comp-add': S.addComp = true; draw(); focusField('comp'); return;
      case 'comp-cancel': S.addComp = false; draw(); return;
      case 'comp-add-go': addCompanion(); return;
      case 'add-nights': addDirectNights(); return;
      case 'confirm': case 'decline': var nav = S.h.navigate; if (nav) { closeNow(true); nav('#bookings'); } return;
      default: return;
    }
  }
  function addDirectNights() {
    var b = bk(), f = S.f, c = f.contact || {}, h = S.h; if (!h.addDirectNights) return;
    var o = { source: 'booking', checkin: b.checkout, name: b.guest_name || '', phone: c.phone || '', email: c.email || '' }; closeNow(true); h.addDirectNights(o);
  }
  function onInput(ev) {
    var t = ev && ev.target; if (!t || !t.getAttribute || !S) return;
    var n = t.getAttribute('data-bkf'); if (!n) return;
    if (n === 'ci' || n === 'co') {
      if (ev.type !== 'change') return; var v = t.value; if (!L().isoOk(v)) return; var d = S.dr, b = bk(), pend = b.status === 'pending';
      if (n === 'ci') { var shift = L().nightsBetween(d.ci, v); if (shift === null || shift === 0) return; setDates(v, L().addDays(d.co, shift)); }
      else if (pend) { var delta = L().nightsBetween(d.co, v); if (!delta) return; setDates(L().addDays(d.ci, delta), v); }
      else setDates(d.ci, v);
      return;
    }
    if (n === 'tci' || n === 'tco') { if (ev.type !== 'change' || !S.tm) return; var tv = parseInt(t.value, 10); if (!isFinite(tv)) return; S.tm[n === 'tci' ? 'ci' : 'co'] = tv; S.saved = null; S.tmLw = null; draw(); return; }
    if (n === 'from' && ev.type === 'change') { S.in.from = t.value; return; }
    S.in[n] = t.value;
    if (n === 'gname' || n === 'gphone' || n === 'gemail') { /* the Save button follows on the next draw */ if (ev.type === 'change') draw(); }
  }
  function onKey(ev) {
    if (!S || !ev) return;
    if (ev.key === 'Escape') { if (S.busy) return; if (S.view !== 'main') { S.view = 'main'; S.ch = null; S.rf = null; S.cv = null; draw(); focusHead(); } else if (!dirty()) closeNow(false); else say('Close with the Close button to discard what you typed.'); return; }
    if ((ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') && ev.target && ev.target.getAttribute && ev.target.getAttribute('role') === 'tab') {
      var tabs = L().tabsFor(S.f, S.h.role), i = tabs.indexOf(S.tab), j = (i + (ev.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length; S.tab = tabs[j]; draw(); try { var n = S.root.body.querySelector('[data-bk="tab"][data-v="' + tabs[j] + '"]'); if (n && n.focus) n.focus(); } catch (e) { /* ok */ } if (tabs[j] === 'guests') loadComps();
    }
  }
  function listen() {
    if (listening || typeof document === 'undefined' || !document.addEventListener) return; listening = true;
    document.addEventListener('click', onClick); document.addEventListener('input', onInput); document.addEventListener('change', onInput); document.addEventListener('keydown', onKey);
  }

  // ------------------------------------------------------------------------------------------------ the sheet shell
  function ensureRoot() {
    if (typeof document === 'undefined') return null;
    var sheet = el('bk-sheet'), scrim = el('bk-scrim'), body = el('bk-body');
    if (!sheet) {
      scrim = document.createElement('div'); scrim.className = 'scrim'; scrim.id = 'bk-scrim'; scrim.setAttribute('data-bk', 'scrim'); document.body.appendChild(scrim);
      sheet = document.createElement('div'); sheet.className = 'sheet BK_sheet'; sheet.id = 'bk-sheet'; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-labelledby', 'bk-h'); sheet.setAttribute('aria-hidden', 'true');
      var grab = document.createElement('div'); grab.className = 'E_grab'; grab.setAttribute('aria-hidden', 'true'); sheet.appendChild(grab);
      var live = document.createElement('div'); live.className = 'sr'; live.id = 'bk-live'; live.setAttribute('role', 'status'); live.setAttribute('aria-live', 'polite'); sheet.appendChild(live);
      body = document.createElement('div'); body.id = 'bk-body'; sheet.appendChild(body); document.body.appendChild(sheet);
    }
    return { sheet: sheet, scrim: scrim, body: body };
  }
  function closeNow(quiet) {
    var st = S; if (!st) return; S = null;
    try { if (st.root) { st.root.sheet.classList.remove('on'); st.root.sheet.setAttribute('aria-hidden', 'true'); st.root.scrim.classList.remove('on'); st.root.body.innerHTML = ''; } } catch (e) { /* ok */ }
    try { var app = el('app'); if (app && app.removeAttribute) app.removeAttribute('inert'); } catch (e) { /* ok */ }
    if (!quiet) { try { var o = st.opener; if (o && o.isConnected !== false && o.focus && o !== document.body) o.focus(); } catch (e) { /* ok */ } }
    if (st.changed && st.h && st.h.onChanged && !quiet) { try { st.h.onChanged(); } catch (e) { /* a courtesy */ } }
  }
  /** open({ bookingId | uid, tab, charge }) -> true when the sheet opened. The shell's host decides client, demo, role, property. */
  function open(o) {
    o = o || {}; var h = host(); if (!h.role) return false;
    if (!o.bookingId && !o.uid) return false;
    if (S) closeNow(true);
    if (h.closeSheet) { try { h.closeSheet(); } catch (e) { /* ok */ } }
    S = fresh(h, o);
    try { S.opener = typeof document !== 'undefined' ? document.activeElement : null; } catch (e) { S.opener = null; }
    var root = ensureRoot(); if (!root) { S = null; return false; }
    S.root = root;
    try { var app = el('app'); if (app && app.setAttribute) app.setAttribute('inert', ''); } catch (e) { /* ok */ }
    draw(); root.sheet.classList.add('on'); root.sheet.setAttribute('aria-hidden', 'false'); root.scrim.classList.add('on'); focusHead();
    var st = S; st.pre = o.charge || null;
    loadFolio(function () { if (st.pre && preCharge(st)) st.preFocus = true; else focusHead(); }).then(function () { if (S === st && st.preFocus) { st.preFocus = false; focusField('hours'); } });
    return true;
  }
  var api = {
    setHost: function (fn) { HOST = typeof fn === 'function' ? fn : null; },
    open: open, close: function () { closeNow(false); }, reset: function () { closeNow(true); },
    mount: function (box, opts) { opts = opts || {}; var sub = String(opts.sub || ''); open({ bookingId: sub.replace(/\/.*$/, ''), tab: '' }); }, // the module loader needs a mount; the app opens the sheet through open()
    unmount: function () { closeNow(true); },
    reload: function () { if (S) loadFolio(); }, isOpen: function () { return !!S; },
    _on: function (type, ev) { if (type === 'click') onClick(ev); else if (type === 'keydown') onKey(ev); else onInput(ev); },
    _state: function () { return S; }
  };
  listen();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.BK_Booking = api;
})();
