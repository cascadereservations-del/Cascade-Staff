/* Cascade Staff 3.4.70, guest-message controls: the shared part (global M_MSG). Plain script, no build step.
   The rule: the app shows and sets; the server decides and sends. Nothing here sends, queues or keeps time.
   Eight server functions (supabase/migrations/20261225000000_message_controls.sql), names and argument names exactly:
   guest_timeline_v1(p_booking_id), messages_upcoming_v1(p_days), message_settings_list_v1(), message_setting_save_v1(p_key, p_mode, p_anchor,
   p_day_offset, p_hour, p_text_source, p_expected_version), message_skip_v1(p_booking_id, p_key), message_unskip_v1(p_booking_id, p_key),
   messages_pause_v1(p_paused), message_sent_by_hand_v1(p_booking_id, p_key, p_note). Owner and admin only (the server answers 42501 to anyone else).
   Used by: Today (app.js), the booking sheet (manage/N_bookings.js), the Inbox thread (inbox/X_inbox.js), Templates (reply/T_templates.js), and
   the Coming up and Sending screens (messages/M_messages.js). A failed call always says it could not load; there is no default "all fine" state. */
(function () {
  'use strict';
  var RPC_MS = 15000;
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var clock = function () { return Date.now(); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function icon(n, s) { try { return typeof window !== 'undefined' && window.ICON ? window.ICON(n, s || 's16') : ''; } catch (e) { return ''; } }
  function isMgr(role) { return role === 'owner' || role === 'admin'; }

  // ---- Manila time (the property's day, never the phone's)
  function mp(ms) { var d = new Date(ms + 8 * 3600000); return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), w: d.getUTCDay(), h: d.getUTCHours(), mi: d.getUTCMinutes() }; }
  function dayNo(ms) { var p = mp(ms); return Math.round(Date.UTC(p.y, p.m, p.d) / 86400000); }
  function fmtHour(p) { return (p.h % 12 || 12) + (p.mi ? ':' + (p.mi < 10 ? '0' : '') + p.mi : '') + ' ' + (p.h >= 12 ? 'pm' : 'am'); } // 3.11.0: "9:17 pm" everywhere
  function fmtAt(iso, now) { // 'Today 9 AM', 'Tomorrow 3 PM', 'Thu 3 PM', '3 Dec, 9 AM'; '' when unknown (never a made-up time)
    var ms = typeof iso === 'string' ? Date.parse(iso) : NaN; if (!isFinite(ms)) return '';
    var p = mp(ms), dd = dayNo(ms) - dayNo(now == null ? clock() : now), h = fmtHour(p);
    return dd === 0 ? 'Today ' + h : dd === 1 ? 'Tomorrow ' + h : dd === -1 ? 'Yesterday ' + h : dd > 1 && dd < 7 ? DOW[p.w] + ' ' + h : p.d + ' ' + MON[p.m] + ', ' + h;
  }
  function fmtDay(iso, now) { var ms = typeof iso === 'string' ? Date.parse(iso) : NaN; if (!isFinite(ms)) return ''; var p = mp(ms), dd = dayNo(ms) - dayNo(now == null ? clock() : now); return dd === 0 ? 'Today' : dd === 1 ? 'Tomorrow' : dd > 1 && dd < 7 ? DOW[p.w] : p.d + ' ' + MON[p.m]; }
  function fmtShort(iso, now) { var ms = typeof iso === 'string' ? Date.parse(iso) : NaN; if (!isFinite(ms)) return ''; var p = mp(ms), dd = dayNo(ms) - dayNo(now == null ? clock() : now); return dd === 0 ? 'Today ' + fmtHour(p) : p.d + ' ' + MON[p.m]; }
  function fmtHourOf(h) { return fmtHour({ h: h, mi: 0 }); }

  // ---- the one state vocabulary (contract section 1.4). An unknown state is shown as unknown, never as fine.
  var STATES = {
    sent: { word: 'Sent', tone: 'ok', icon: 'check' }, sent_by_hand: { word: 'Sent by hand', tone: 'ok', icon: 'check' },
    needs_you: { word: 'Needs you', tone: 'warn', icon: 'bell' }, held: { word: 'Held', tone: 'neutral', icon: 'hand' },
    next: { word: 'Scheduled', tone: 'info', icon: 'clock' }, remind: { word: 'Remind me', tone: 'warn', icon: 'bell' },
    skipped: { word: 'Skipped', tone: 'neutral', icon: 'minus' }, skipped_paused: { word: 'Skipped while paused', tone: 'neutral', icon: 'minus' },
    by_hand: { word: 'You send it', tone: 'neutral', icon: 'hand' }, not_sent_window_passed: { word: 'Not sent', tone: 'neutral', icon: 'info' }
  };
  function stateOf(s) { return STATES[s] || { word: 'Unknown', tone: 'neutral', icon: 'info' }; }
  function pill(o) { return '<span class="pill p-' + o.tone + '">' + icon(o.icon) + esc(o.word) + '</span>'; }
  function chanWords(ch, expected) {
    var w = ch === 'email' ? 'e-mail' : ch === 'messenger' ? 'Messenger' : ch === 'card_only' ? 'your card' : ch === 'messenger_or_card' ? 'Messenger if the chat is open, else your card' : ch ? String(ch) : '';
    return w && expected ? w + ' (expected)' : w;
  }

  // ---- one validated row (a row the server sent in a shape we do not know is dropped, never guessed)
  function cleanRow(x) {
    if (!x || typeof x !== 'object' || typeof x.key !== 'string' || typeof x.state !== 'string') return null;
    return { booking_id: typeof x.booking_id === 'string' ? x.booking_id : '', guest_name: typeof x.guest_name === 'string' ? x.guest_name : '', checkin_date: typeof x.checkin_date === 'string' ? x.checkin_date : '',
      checkout_date: typeof x.checkout_date === 'string' ? x.checkout_date : '', key: x.key, title: typeof x.title === 'string' && x.title ? x.title : 'Guest message', state: x.state,
      at: typeof x.at === 'string' ? x.at : null, channel: typeof x.channel === 'string' ? x.channel : '', expected: x.expected === true, reason: typeof x.reason === 'string' ? x.reason : '',
      can_skip: x.can_skip === true, can_undo: x.can_undo === true, can_mark_sent: x.can_mark_sent === true, paused: x.paused === true };
  }
  function cleanRows(d) { if (!Array.isArray(d)) return null; var out = []; d.forEach(function (x) { var r = cleanRow(x); if (r) out.push(r); }); return out; }

  // ---- words for a refusal (one place, so every screen says the same thing)
  var WHY = {
    door_code_offer: 'The door code is a card to Finance. It is never sent automatically.', declined: 'A declined booking is never messaged automatically.',
    mid_stay: 'The mid-stay message is by hand only.', secret_placeholder: 'This text holds the door PIN or Wi-Fi password, so it can never go automatically.',
    no_messenger_version: 'This template has no Messenger version, so it cannot go automatically.', guest_review: 'The review message is never sent automatically.',
    template_missing: 'The template is missing or archived.', checked_on_save: 'Whether this one can go automatically is checked when you save it.',
    confirmed_anchor_not_allowed: 'The booking confirmation always goes right after the booking is confirmed. Only how it goes can be changed.'
  };
  function errCode(e) { return e && (e.code || (e.error && e.error.code)) || ''; }
  function errMsg(e) { return String((e && (e.message || (e.error && e.error.message))) || e || ''); }
  function loadWords(e) { return String(errCode(e)) === '42501' || /denied/i.test(errMsg(e)) ? 'Your account cannot open guest messages.' : 'Guest messages could not load. Check your connection and try again.'; }
  // -> { words, reload } ; reload = the screen must read again because what it showed is stale
  function writeWords(e) {
    var c = String(errCode(e)), m = errMsg(e), a = /auto_not_allowed:(\w+)/.exec(m);
    if (c === '42501' || /denied/i.test(m)) return { words: 'Your account cannot change guest messages.', reload: false };
    if (c === '40001' || /version_conflict/.test(m)) return { words: 'This changed while you were looking. It is loaded again; check it and try again.', reload: true };
    if (a) return { words: WHY[a[1]] || 'This message cannot be automatic.', reload: false };
    if (/confirmed_anchor_not_allowed/.test(m)) return { words: WHY.confirmed_anchor_not_allowed, reload: true };
    if (/mid_stay is by_hand only/.test(m)) return { words: WHY.mid_stay, reload: true };
    if (c === '22023') {
      if (/already_logged|already_sent/.test(m)) return { words: 'That message already went. It is loaded again.', reload: true };
      if (/sender_owns_it/.test(m)) return { words: 'The sender still owns this one, so you cannot mark it as sent. Use Skip.', reload: true };
      if (/not_skippable/.test(m)) return { words: 'This message cannot be skipped any more. It is loaded again.', reload: true };
      if (/(^|[^a-z_])not_allowed$/.test(m.trim())) return { words: 'This message cannot be marked as sent now. It is loaded again.', reload: true };
      if (/no_such_message/.test(m)) return { words: 'That message is no longer scheduled. It is loaded again.', reload: true };
      return { words: 'The change was refused: ' + (m.replace(/^[a-z0-9_]+: ?/i, '') || 'check the values') + '.', reload: false };
    }
    return { words: 'Not saved. Check your connection and try again.', reload: false };
  }

  // ---- calling the server (a timeout and a thrown error both come back as an error, never a hang)
  function callRpc(client, name, args) {
    return new Promise(function (resolve) {
      var done = false, t = setTimeout(function () { fin({ data: null, error: { message: 'timeout' } }); }, RPC_MS);
      function fin(r) { if (done) return; done = true; clearTimeout(t); resolve(r); }
      try {
        if (!client || typeof client.rpc !== 'function') return fin({ data: null, error: { message: 'offline' } });
        Promise.resolve(client.rpc(name, args)).then(function (r) { fin(r || { data: null, error: { message: 'failed to fetch' } }); }, function (e) { fin({ data: null, error: e || { message: 'failed to fetch' } }); });
      } catch (e) { fin({ data: null, error: e }); }
    });
  }

  // ---- demo data: every state, with the real rules in small (skip only while next or remind; hand only when can_mark_sent). Memory only.
  var DEMO = null;
  function demoAt(now, dayOff, hour) { var p = mp(now); return new Date(Date.UTC(p.y, p.m, p.d) + (dayOff * 24 + hour - 8) * 3600000).toISOString(); }
  function dDate(now, off) { var p = mp(now + off * 86400000); return p.y + '-' + (p.m < 9 ? '0' : '') + (p.m + 1) + '-' + (p.d < 10 ? '0' : '') + p.d; }
  var DEMO_IDS = { april: 'b0000000-0000-4000-8000-000000000001', ben: 'b0000000-0000-4000-8000-000000000002', cara: 'b0000000-0000-4000-8000-000000000003', dan: 'b0000000-0000-4000-8000-000000000004' };
  var TPL_KEY = 'tpl:7e000000-0000-4000-8000-000000000001';
  function demoInit() {
    var n = clock(), R = function (g, key, title, state, at, ch, why, f) {
      return Object.assign({ booking_id: g.id, guest_name: g.name, checkin_date: g.ci, checkout_date: g.co, key: key, title: title, state: state, at: at, channel: ch, expected: false, reason: why || '', can_skip: false, can_undo: false, can_mark_sent: false, paused: false }, f || {});
    };
    var A = { id: DEMO_IDS.april, name: 'Demo Guest A', ci: dDate(n, -1), co: dDate(n, 1) }, B = { id: DEMO_IDS.ben, name: 'Demo Guest B', ci: dDate(n, 3), co: dDate(n, 6) },
      C = { id: DEMO_IDS.cara, name: 'Demo Guest C', ci: dDate(n, -2), co: dDate(n, 2) }, D = { id: DEMO_IDS.dan, name: 'Demo Guest D', ci: dDate(n, 5), co: dDate(n, 7) };
    DEMO = { paused: false, rows: [
      R(A, 'confirmation', 'Booking confirmation', 'sent', demoAt(n, -3, 10), 'email'),
      R(A, 'door_code_offer', 'Door code offer', 'sent', demoAt(n, -1, 9), 'card_only', 'Offered to Finance'),
      R(A, 'checkout_reminder', 'Check-out reminder', 'next', demoAt(n, 1, 9), 'email', '', { expected: true, can_skip: true }),
      R(A, 'after_departure', 'After you leave', 'held', demoAt(n, 1, 16), 'email', 'Open complaint: please handle it by hand', { expected: true, can_mark_sent: true }),
      R(B, 'confirmation', 'Booking confirmation', 'sent_by_hand', demoAt(n, -2, 14), 'email', 'Marked as sent by hand'),
      R(B, 'pre_arrival', 'Before you arrive', 'remind', demoAt(n, 1, 15), 'messenger_or_card', 'Reminder: please send this', { expected: true, can_skip: true }),
      R(B, 'mid_stay', 'Mid-stay check', 'by_hand', null, 'messenger_or_card', 'Not scheduled: you send this one', { expected: true }),
      R(C, 'confirmation', 'Booking confirmation', 'sent', demoAt(n, -6, 11), 'messenger'),
      R(C, 'pre_arrival', 'Before you arrive', 'not_sent_window_passed', demoAt(n, -3, 15), 'email', 'Not sent: the sending time has passed', { expected: true, can_mark_sent: true }),
      R(C, 'checkout_reminder', 'Check-out reminder', 'skipped_paused', demoAt(n, -1, 9), 'email', 'Skipped while paused', { expected: true, can_mark_sent: true }),
      R(C, 'after_departure', 'After you leave', 'skipped', demoAt(n, 2, 16), 'email', 'Skipped by staff', { expected: true, can_undo: true }),
      R(D, 'pre_arrival', 'Before you arrive', 'needs_you', demoAt(n, 0, 8), 'messenger_or_card', 'No open chat and no e-mail: please send it', { expected: true, can_mark_sent: true }),
      R(D, 'checkout_reminder', 'Check-out reminder', 'next', demoAt(n, 7, 9), 'email', '', { expected: true, can_skip: true })
    ], was: {}, settings: [
      { key: 'confirmation', title: 'Booking confirmation', mode: 'auto', anchor: 'confirmed', day_offset: 0, hour: 0, window_hours: 12, text_source: 'builtin', template_id: null, version: 1, only_mode_settable: true, auto_allowed: true, auto_why_not: null },
      { key: 'pre_arrival', title: 'Before you arrive', mode: 'auto', anchor: 'before_checkin', day_offset: 2, hour: 15, window_hours: 6, text_source: 'builtin', template_id: null, version: 1, only_mode_settable: false, auto_allowed: true, auto_why_not: null },
      { key: 'checkout_reminder', title: 'Check-out reminder', mode: 'auto', anchor: 'checkout_day', day_offset: 0, hour: 9, window_hours: 3, text_source: 'builtin', template_id: null, version: 1, only_mode_settable: false, auto_allowed: true, auto_why_not: null },
      { key: 'after_departure', title: 'After you leave', mode: 'remind', anchor: 'checkout_day', day_offset: 0, hour: 16, window_hours: 6, text_source: 'builtin', template_id: null, version: 2, only_mode_settable: false, auto_allowed: true, auto_why_not: null },
      { key: TPL_KEY, title: 'Power interruption', mode: 'by_hand', anchor: 'checkin_day', day_offset: 0, hour: 9, window_hours: 3, text_source: 'template', template_id: TPL_KEY.slice(4), version: 1, only_mode_settable: false, auto_allowed: false, auto_why_not: 'no_messenger_version' }
    ] };
  }
  function demoErr(code, message) { return { data: null, error: { code: code, message: message } }; }
  function demoRpc(name, a) {
    if (!DEMO) demoInit();
    var rows = DEMO.rows.filter(function (r) { return r.state !== 'skipped_paused' || DEMO.paused; }), find = function (b, k) { for (var i = 0; i < rows.length; i++) if (rows[i].booking_id === b && rows[i].key === k) return rows[i]; return null; };
    var ok = function (d) { return { data: d, error: null }; };
    if (name === 'messages_upcoming_v1') return ok(rows.map(function (r) { return Object.assign({}, r, { paused: DEMO.paused }); }));
    if (name === 'guest_timeline_v1') return ok(rows.filter(function (r) { return r.booking_id === a.p_booking_id; }).map(function (r) { var c = Object.assign({}, r); delete c.booking_id; delete c.guest_name; delete c.checkin_date; delete c.checkout_date; delete c.paused; return c; }));
    if (name === 'message_settings_list_v1') return ok({ property_id: 'p', paused: DEMO.paused, paused_at: null, resumed_at: null, settings: DEMO.settings.map(function (s) { return Object.assign({}, s); }) });
    if (name === 'messages_pause_v1') { DEMO.paused = a.p_paused === true; return ok({ ok: true, paused: DEMO.paused }); }
    var r = (name === 'message_skip_v1' || name === 'message_unskip_v1' || name === 'message_sent_by_hand_v1') ? find(a.p_booking_id, a.p_key) : null;
    if (name === 'message_skip_v1') {
      if (!r) return demoErr('22023', 'no_such_message'); if (!r.can_skip) return demoErr('22023', 'not_skippable');
      DEMO.was[r.booking_id + r.key] = r.state; r.state = 'skipped'; r.reason = 'Skipped by staff'; r.can_skip = false; r.can_undo = true; r.can_mark_sent = false; return ok({ ok: true, outcome: 'skipped', key: r.key });
    }
    if (name === 'message_unskip_v1') {
      if (!r) return demoErr('22023', 'no_such_message');
      if (r.can_undo) { r.state = DEMO.was[r.booking_id + r.key] || 'next'; r.reason = r.state === 'remind' ? 'Reminder: please send this' : ''; r.can_undo = false; r.can_skip = true; }
      return ok({ ok: true, outcome: 'unskipped', key: r.key });
    }
    if (name === 'message_sent_by_hand_v1') {
      if (!r) return demoErr('22023', 'no_such_message'); if (!r.can_mark_sent) return demoErr('22023', 'not_allowed');
      r.state = 'sent_by_hand'; r.reason = 'Marked as sent by hand'; r.can_mark_sent = false; r.at = new Date(clock()).toISOString(); return ok({ ok: true, outcome: 'sent_by_hand', key: r.key });
    }
    if (name === 'message_setting_save_v1') {
      var s = null; DEMO.settings.forEach(function (x) { if (x.key === a.p_key) s = x; });
      if (!s) return demoErr('22023', 'message_setting_save_v1: unknown message key');
      if (a.p_expected_version !== s.version) return demoErr('40001', 'version_conflict');
      if (a.p_mode === 'auto' && !s.auto_allowed) return demoErr('22023', 'auto_not_allowed:' + s.auto_why_not);
      s.mode = a.p_mode; if (!s.only_mode_settable) { s.anchor = a.p_anchor; s.day_offset = a.p_day_offset; s.hour = a.p_hour; s.text_source = a.p_text_source; } s.version += 1;
      return ok({ ok: true, outcome: 'saved', key: s.key, version: s.version, mode: s.mode, anchor: s.anchor, day_offset: s.day_offset, hour: s.hour, text_source: s.text_source, template_id: s.template_id });
    }
    return demoErr('42883', 'unknown function');
  }

  // ---- the server surface, one object per screen: { client, demo }
  function api(o) {
    o = o || {};
    function call(name, args) { return o.demo ? Promise.resolve().then(function () { return demoRpc(name, args); }) : callRpc(o.client, name, args); }
    function list(p) { return p.then(function (r) { var rows = r && !r.error ? cleanRows(r.data) : null; return rows ? { ok: true, rows: rows } : { ok: false, words: loadWords(r && r.error) }; }); }
    function write(p) { return p.then(function (r) { var d = r && !r.error && r.data && typeof r.data === 'object' ? r.data : null; if (d && d.ok === true) return { ok: true, data: d }; var w = r && r.error ? writeWords(r.error) : { words: 'Not saved. No clear answer from the server, so check before you try again.', reload: true }; return { ok: false, words: w.words, reload: w.reload, code: r && r.error ? String(errCode(r.error)) : '' }; }); }
    return {
      upcoming: function (days) { return list(call('messages_upcoming_v1', { p_days: days || 7 })); },
      timeline: function (bid) { return list(call('guest_timeline_v1', { p_booking_id: bid })); },
      skip: function (bid, key) { return write(call('message_skip_v1', { p_booking_id: bid, p_key: key })); },
      unskip: function (bid, key) { return write(call('message_unskip_v1', { p_booking_id: bid, p_key: key })); },
      hand: function (bid, key) { return write(call('message_sent_by_hand_v1', { p_booking_id: bid, p_key: key, p_note: null })); },
      pause: function (on) { return write(call('messages_pause_v1', { p_paused: !!on })); },
      settings: function () {
        return call('message_settings_list_v1', {}).then(function (r) {
          var d = r && !r.error && r.data && typeof r.data === 'object' && Array.isArray(r.data.settings) ? r.data : null;
          return d ? { ok: true, paused: d.paused === true, settings: d.settings.filter(function (s) { return s && typeof s.key === 'string'; }) } : { ok: false, words: loadWords(r && r.error) };
        });
      },
      save: function (p) { return write(call('message_setting_save_v1', { p_key: p.key, p_mode: p.mode, p_anchor: p.anchor, p_day_offset: p.day_offset, p_hour: p.hour, p_text_source: p.text_source, p_expected_version: p.version })); }
    };
  }

  // ---- html pieces
  function btn(kind, label, ic, mb, mk, off) { return '<button class="btn btn-secondary btn-sm M_btn" type="button" data-m="' + kind + '" data-mb="' + esc(mb) + '" data-mk="' + esc(mk) + '"' + (off ? ' disabled' : '') + '>' + (ic ? icon(ic) : '') + esc(label) + '</button>'; }
  // 3.11.0 (board ComingAfter): the same actions as plain links (Coming up); every other host keeps the buttons
  function links(r, busy) {
    var l = function (kind, label) { return '<button class="LC_link" type="button" data-m="' + kind + '" data-mb="' + esc(r.booking_id) + '" data-mk="' + esc(r.key) + '"' + (busy ? ' disabled' : '') + '>' + label + '</button>'; };
    var h = (r.can_mark_sent || r.state === 'by_hand' ? l('copy', 'Copy text') : '') + (r.can_mark_sent ? l('hand', 'I sent it') : '') + (r.can_skip ? l('skip', 'Skip') : '') + (r.can_undo ? l('unskip', 'Undo') : '');
    return h ? '<div class="LC_links">' + h + '</div>' : '';
  }
  function actions(r, busy) {
    var b = [];
    if (r.can_skip) b.push(btn('skip', 'Skip', 'minus', r.booking_id, r.key, busy));
    if (r.can_undo) b.push(btn('unskip', 'Undo', 'refresh', r.booking_id, r.key, busy));
    if (r.can_mark_sent) { b.push(btn('hand', 'I sent it', 'check', r.booking_id, r.key, busy)); b.push(btn('copy', 'Copy text', 'clip', r.booking_id, r.key, busy)); }
    return b.length ? '<div class="M_acts">' + b.join('') + '</div>' : '';
  }
  function whenOf(r, now) { return r.state === 'sent' || r.state === 'sent_by_hand' ? fmtShort(r.at, now) : fmtAt(r.at, now); }
  // one message of one booking (the booking sheet)
  function stepHtml(r, o) {
    var st = stateOf(r.state), when = whenOf(r, o.now), ch = chanWords(r.channel, r.expected && r.state !== 'sent' && r.state !== 'sent_by_hand');
    return '<div class="M_step" tabindex="-1" data-mrow="' + esc(r.booking_id + '|' + r.key) + '"><span class="M_tt">' + esc(r.title) + '</span><span class="M_meta">' + pill(st) + '<span>' + esc([when, ch].filter(Boolean).join(' · ')) + '</span></span>' +
      (r.reason ? '<span class="M_why">' + esc(r.reason) + '</span>' : '') + actions(r, o.busy) + '</div>';
  }
  function live(words) { return '<p class="help M_live">' + esc(words || '') + '</p>'; }
  // One live region that is never redrawn: a region that is replaced together with its text is often not read out. It sits on the page body, outside every host block.
  function announce(words) {
    try {
      var d = typeof document !== 'undefined' ? document : null; if (!d || !d.body || !words) return;
      var n = d.getElementById && d.getElementById('M_announce');
      if (!n) { n = d.createElement('div'); n.id = 'M_announce'; n.className = 'M_sr'; n.setAttribute('role', 'status'); n.setAttribute('aria-live', 'polite'); d.body.appendChild(n); }
      n.textContent = ''; setTimeout(function () { n.textContent = words; }, 30);
    } catch (e) { /* the visible line still says it */ }
  }
  // After a redraw the tapped row is found again and focus goes to its first enabled button, else to the row itself (never to the page body).
  function focusRow(bid, key) {
    try {
      var d = typeof document !== 'undefined' ? document : null; if (!d || !d.querySelector) return false;
      var row = d.querySelector('[data-mrow="' + String(bid).replace(/"/g, '') + '|' + String(key).replace(/"/g, '') + '"]'); if (!row) return false;
      var b = row.querySelector && row.querySelector('[data-m]:not([disabled])'); (b || row).focus(); return true;
    } catch (e) { return false; }
  }
  function failBox(words, retry) { return '<div class="M_fail" role="alert"><span>' + esc(words) + '</span>' + (retry ? '<button class="btn btn-ghost btn-sm M_btn" type="button" data-m="retry">Try again</button>' : '') + '</div>'; }

  // ---- the controller a host screen keeps: it loads one dataset, draws it, runs Skip / Undo / I sent it / Copy text, then reads again
  function guestFirst(name) { var n = String(name || '').trim(); if (!n || /[,]/.test(n)) return ''; var f = n.split(/\s+/)[0]; return /^(mr|mrs|ms|dr|mx)\.?$/i.test(f) ? '' : f; } // a name we cannot parse leaves the box empty (never guess)
  function controller(o) {
    var A = api(o), gen = 0;
    var C = { api: A, tl: { phase: 'idle', bid: '', rows: null, words: '' }, up: { phase: 'idle', rows: null, words: '' }, busy: false, note: '' };
    function redraw() { try { if (o.redraw) o.redraw(); } catch (e) { /* the host screen is gone */ } }
    C.loadTimeline = function (bid) {
      var my = ++gen; C.tl = { phase: 'loading', bid: bid, rows: null, words: '' }; C.note = ''; redraw();
      return A.timeline(bid).then(function (r) { if (my !== gen) return; C.tl = r.ok ? { phase: 'ok', bid: bid, rows: r.rows.map(function (x) { return Object.assign({}, x, { booking_id: bid }); }), words: '' } : { phase: 'fail', bid: bid, rows: null, words: r.words }; redraw(); });
    };
    C.loadUpcoming = function () {
      var my = ++gen; C.up = { phase: 'loading', rows: null, words: '' }; redraw();
      return A.upcoming(7).then(function (r) { if (my !== gen) return; C.up = r.ok ? { phase: 'ok', rows: r.rows, words: '' } : { phase: 'fail', rows: null, words: r.words }; redraw(); });
    };
    function after(mode) { return mode === 'tl' ? C.loadTimeline(C.tl.bid) : C.loadUpcoming(); }
    // el: the tapped [data-m] node; info: { mode: 'tl' | 'up', guest: {name, checkin, checkout} }
    C.handle = function (el, info) {
      var kind = el.getAttribute('data-m'), key = el.getAttribute('data-mk'), mode = info && info.mode || 'tl', bid = mode === 'tl' ? C.tl.bid : el.getAttribute('data-mb'); // the timeline answer has no booking id: the open booking is the id
      if (kind === 'retry') return after(mode);
      if (C.busy) return Promise.resolve();
      if (kind === 'copy') { // no server call returns the filled text: Templates opens with this guest's name and dates, and Copy is there
        var g = info && info.guest || {};
        try { if (typeof window !== 'undefined') window.T_TplCtx = { first_name: guestFirst(g.name), checkin_date: g.checkin || '', checkout_date: g.checkout || '', channel: 'messenger', need: 'reply', last_at: null }; } catch (e) { /* Templates then opens without a guest */ }
        if (o.navigate) o.navigate('#templates'); return Promise.resolve();
      }
      var fn = kind === 'skip' ? A.skip : kind === 'unskip' ? A.unskip : kind === 'hand' ? A.hand : null; if (!fn) return Promise.resolve();
      C.busy = true; C.note = 'Saving…'; redraw();
      function done(words) { C.note = words; redraw(); announce(words); focusRow(bid, key); }
      return fn(bid, key).then(function (r) {
        C.busy = false;
        if (r.ok) { var w = kind === 'skip' ? 'Skipped' : kind === 'unskip' ? 'Skip undone' : 'Marked as sent'; C.note = w; return after(mode).then(function () { done(w); }); }
        C.note = r.words; if (r.reload) return after(mode).then(function () { done(r.words); }); done(r.words);
      });
    };
    // the booking sheet block (frame 8): info { guest }
    C.timelineHtml = function (info) {
      var T = C.tl, now = clock(), h = '<section class="M_card" aria-label="Guest messages"><h3 class="M_h">Messages</h3>';
      if (T.phase === 'fail') return h + failBox(T.words, true) + '</section>';
      if (T.phase !== 'ok') return h + '<p class="help" role="status">Loading messages…</p></section>';
      if (!T.rows.length) return h + '<p class="help">No guest messages are scheduled for this booking.</p></section>';
      return h + T.rows.map(function (r) { return stepHtml(r, { now: now, busy: C.busy }); }).join('') + live(C.note) + '</section>';
    };
    // the Inbox strip (frame 1): the next message of the one booking this chat matches, or why it is held
    C.stripHtml = function (th) {
      var U = C.up; if (U.phase === 'fail') return '<div class="M_strip M_stripbad">' + failBox(U.words, true) + '</div>';
      if (U.phase !== 'ok') return '';
      var m = matchThread(U.rows, th), r = m && nextOf(m.rows); if (!r) return '';
      var st = stateOf(r.state), canSkip = m.exact && r.can_skip;
      return '<div class="M_strip" tabindex="-1" data-mrow="' + esc(r.booking_id + '|' + r.key) + '"><span class="M_stripx"><span class="M_tt">' + (r.state === 'held' ? 'Held: ' : 'Next: ') + esc(r.title.toLowerCase()) + '</span><span class="M_meta">' + pill(st) + '<span>' +
        esc([whenOf(r, clock()), r.state === 'held' ? r.reason : ''].filter(Boolean).join(' · ')) + '</span></span></span>' + (canSkip ? btn('skip', 'Skip', 'minus', r.booking_id, r.key, C.busy) : '') + '</div>' + (C.note ? live(C.note) : '');
    };
    return C;
  }
  // The next thing to say about one booking: held first (it explains why nothing goes), else the earliest scheduled one.
  function nextOf(rows) {
    var held = rows.filter(function (r) { return r.state === 'held'; })[0]; if (held) return held;
    var c = rows.filter(function (r) { return r.state === 'next' || r.state === 'remind'; }).sort(function (a, b) { return Date.parse(a.at) - Date.parse(b.at); });
    return c[0] || null;
  }
  // A chat knows a name and sometimes the dates, never the booking id. This is a one-unit house, so two bookings never share the same dates: with both dates the match is that one booking
  // (Skip allowed); with a name only it must be exactly one booking by first name (shown, never skipped). Anything else draws no strip.
  function matchThread(rows, th) {
    th = th || {}; var by = {};
    rows.forEach(function (r) { if (r.booking_id) (by[r.booking_id] = by[r.booking_id] || []).push(r); });
    var ids = Object.keys(by);
    if (th.checkin && th.checkout) { ids = ids.filter(function (id) { return by[id][0].checkin_date === th.checkin && by[id][0].checkout_date === th.checkout; }); return ids.length === 1 ? { rows: by[ids[0]], exact: true } : null; }
    var first = guestFirst(th.name).toLowerCase(); if (!first) return null;
    ids = ids.filter(function (id) { return guestFirst(by[id][0].guest_name).toLowerCase() === first; });
    return ids.length === 1 ? { rows: by[ids[0]], exact: false } : null;
  }

  // ---- Today: one card, only when something needs staff or is next (frame 7). Never "all fine".
  function todayModel(rows, now) {
    var needs = rows.filter(function (r) { return r.state === 'needs_you'; }).sort(function (a, b) { return (Date.parse(a.at) || 0) - (Date.parse(b.at) || 0); });
    var nx = rows.filter(function (r) { return (r.state === 'next' || r.state === 'remind') && Date.parse(r.at) >= (now == null ? clock() : now) - 3600000; }).sort(function (a, b) { return Date.parse(a.at) - Date.parse(b.at); });
    return { needs: needs, next: nx[0] || null, paused: rows.some(function (r) { return r.paused; }) };
  }
  function todayRow(r, now) {
    var st = stateOf(r.state), who = r.guest_name ? r.guest_name.split(/\s+/)[0] : 'Guest';
    return '<a class="rowi M_rowi" href="#messages"><span class="mid"><span class="t">' + esc(who + ' · ' + r.title.toLowerCase()) + '</span><span class="s M_meta">' + pill(st) + '<span>' + esc(whenOf(r, now)) + '</span></span></span><span class="chev">' + icon('chev', '') + '</span></a>';
  }
  // st: { phase: 'idle'|'loading'|'ok'|'fail', rows, words }
  function todayCardHtml(st, now) {
    now = now == null ? clock() : now;
    if (!st || st.phase === 'idle' || st.phase === 'loading') return '';
    if (st.phase === 'fail') return '<section class="card glass A_card M_today" aria-label="Guest messages"><h2 class="hd">Guest messages</h2><p class="sub" role="alert" style="margin:0">' + esc(st.words || 'Guest messages could not load.') + ' <button class="btn btn-ghost btn-sm" type="button" data-act="msg-retry">Try again</button></p></section>';
    var m = todayModel(st.rows || [], now); if (!m.needs.length) return ''; // contract section 4: the card is only for something that needs staff
    var rows = m.needs.slice(0, 2).map(function (r) { return todayRow(r, now); });
    if (m.next) rows.push(todayRow(m.next, now));
    if (m.needs.length > 2) rows.push('<a class="rowi M_rowi" href="#messages"><span class="mid"><span class="t">' + (m.needs.length - 2) + ' more need you</span></span><span class="chev">' + icon('chev', '') + '</span></a>');
    return '<section class="card glass list M_today" aria-label="Guest messages"><h2 class="hd M_hd">Guest messages' + (m.needs.length ? ' · ' + m.needs.length + ' need' + (m.needs.length === 1 ? 's' : '') + ' you' : '') + '</h2>' +
      (m.paused ? '<p class="help M_pausedline">Automatic messages are paused.</p>' : '') + rows.join('') +
      '<a class="rowi M_rowi" href="#messages"><span class="lead">' + icon('clock') + '</span><span class="mid"><span class="t">Coming up</span></span><span class="chev">' + icon('chev', '') + '</span></a></section>';
  }

  // ---- Templates: how it goes, in a word, and the settable key
  var AIRBNB_KEY = { booking_confirmation: 'confirmation', pre_arrival_welcome: 'pre_arrival', checkout_reminder: 'checkout_reminder', after_departure: 'after_departure' };
  // -> { key, fixed, why } ; fixed = a message the schedule does not let anyone set ('door' = card to Finance, 'hand' = by hand only)
  function keyFor(t) {
    var ak = t && t.airbnb_key || '';
    if (AIRBNB_KEY[ak]) return { key: AIRBNB_KEY[ak], fixed: '' };
    if (ak === 'door_code') return { key: '', fixed: 'door', why: 'door_code_offer' };
    if (ak === 'midstay') return { key: '', fixed: 'hand', why: 'mid_stay' };
    if (ak === 'guest_review') return { key: '', fixed: 'hand', why: 'guest_review' };
    return t && t.id ? { key: 'tpl:' + t.id, fixed: '' } : { key: '', fixed: 'hand', why: 'template_missing' };
  }
  var MODE = { auto: { word: 'Automatic', tone: 'ok', icon: 'repeat' }, remind: { word: 'Remind me', tone: 'warn', icon: 'bell' }, by_hand: { word: 'By hand', tone: 'neutral', icon: 'hand' } };
  // settings: the array from message_settings_list_v1; no row = no schedule = by hand
  function modeFor(t, settings) { // 3.11.0: the mode itself; Templates says it in words, no pill
    var k = keyFor(t); if (k.fixed === 'door') return MODE.remind; if (k.fixed === 'hand') return MODE.by_hand;
    var s = null; (settings || []).forEach(function (x) { if (x.key === k.key) s = x; });
    return s && MODE[s.mode] ? MODE[s.mode] : MODE.by_hand;
  }
  function whenOfSetting(s) {
    if (!s || s.mode === 'by_hand') return '';
    if (s.key === 'confirmation') return 'after booking';
    var A = { confirmed: 'after booking', checkin_day: 'check-in day', checkout_day: 'check-out day' }[s.anchor];
    var days = s.day_offset ? s.day_offset + (s.day_offset === 1 ? ' day ' : ' days ') + (s.anchor === 'before_checkin' ? 'before check-in' : s.anchor === 'after_checkin' ? 'after check-in' : 'after check-out') : A;
    var w = [days, fmtHourOf(s.hour)].filter(Boolean).join(', ');
    return w.charAt(0).toUpperCase() + w.slice(1);
  }

  var api2 = { rpc: callRpc, controller: controller, api: api, esc: esc, isMgr: isMgr, stateOf: stateOf, pill: pill, stepHtml: stepHtml, links: links, actions: actions, live: live, failBox: failBox, fmtAt: fmtAt, fmtDay: fmtDay, fmtHourOf: fmtHourOf, chanWords: chanWords,
    cleanRows: cleanRows, loadWords: loadWords, writeWords: writeWords, WHY: WHY, todayModel: todayModel, todayCardHtml: todayCardHtml, matchThread: matchThread, nextOf: nextOf, guestFirst: guestFirst,
    keyFor: keyFor, announce: announce, focusRow: focusRow, now: function () { return clock(); }, modeFor: modeFor, whenOfSetting: whenOfSetting, MODE: MODE, STATES: STATES, mp: mp, dayNo: dayNo, DEMO_IDS: DEMO_IDS, TPL_KEY: TPL_KEY, btn: btn, whenOf: whenOf,
    reset: function () { DEMO = null; }, _setClock: function (f) { clock = f || function () { return Date.now(); }; }, _demoReset: function () { DEMO = null; } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api2;
  if (typeof window !== 'undefined') window.M_MSG = api2;
})();
