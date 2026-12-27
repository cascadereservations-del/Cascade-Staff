/* Cascade Staff: Door codes (global DC_Door). DRAFT, not live. The owner's go to build the screens: Dec 24 ("Yes, build door codes"), streamlined by the Fable review
   (door-ttlock-api/STREAMLINE-SPEC.md): one Door code card per stay with the code and three marks (On the lock, Tested, Sent), one next step only when there is one,
   and everything else in a closed "More about this code". The server is the only gate and the only keeper of a code (staff_door_code_v1, _set_v1, _sent_v1, _test_v1,
   _history_v1; Stay_At_CascadeGSC draft PR 158). Nothing here writes to the lock: the server function does, only while its lock_writes switch is on.
   A server without these functions answers "not found": every hook then says null and the app draws what it drew before (the Cassy row). The feature switch
   (app_settings door_codes.enabled false) answers "off" and the card hides. No person is named here: role words come from the server's role names. Times are Manila time.
   Parts: the day sheet card (owner, admin; the confirm card and late check-out of the safeguards), the cleaner's door step in Get ready (check-in day only), the Needs you rows (one per stay, the next step; one per question of the safeguards),
   the readiness verdict for the ring, and the history screen (#doorcode/<stay uid>, mounted like the other module screens).
   3.11.15 SMART DOOR CODES (door_lock_codes_20270206; owner 25 Dec: "What's in the lock is superior than any list"): with a server that reads the lock's own
   passcode list (its answer carries lock), the card shows ONE state line from the lock ("On the lock", "On the lock · no end date", "Not in the lock's list",
   "Couldn't check the lock", ...), "checked <time>" and the use line, instead of the three marks. A typed code is checked against a fresh read of the lock
   (staff_door_code_set_v2: "Checking the lock..."); "Check the lock" (staff_door_code_check_v1) reads it on demand, and a card whose last read is over an hour
   old asks once by itself. "To test" and "Waiting for the lock test" are gone: the read is the proof (the keypad test stays, optional, under More). Send only
   from a read under 60 minutes old and only before check-in ("Guest is using it" after). "Looks like Guest A's · Link" and the one-time house-code question
   (staff_door_lock_link_v1, staff_door_lock_house_v1). The lock codes screen (#doorcode/lock-codes: the house list ticked once, by lock entry id). The
   Needs you rows from the lock list (still opens after check-out, no end date, needs you, an old code left). Nothing here writes to the lock. */
(function () {
  'use strict';
  var W = typeof window !== 'undefined' ? window : {};
  var O = null, C = {}, ED = {}, TY = {}, ER = {}, BUSY = {}, AL = {}, RM = {}, MS = { at: 0, busy: false, list: null }, FSW = false, MSG = { tpl: null, house: null, p: null }, POLL = null, H = null, FRESH = 60000, CALL_MS = 15000;
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function icon(n, c) { try { return W.ICON ? W.ICON(n, c || 's16') : ''; } catch (e) { return ''; } }
  function role() { try { return O && O.role ? String(O.role() || '') : ''; } catch (e) { return ''; } }
  function mgr() { return /^(owner|admin)$/.test(role()); }
  function cleaner() { return role() === 'cleaner'; }
  function first(n) { return String(n || 'Guest').trim().split(/\s+/)[0] || 'Guest'; }
  function cap(s) { s = String(s || ''); return s ? s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ') : ''; }
  // the app's own role word (CS.RC_roleWord, passed in through init), so a role reads the same here as everywhere else; '' for the system
  function roleWord(r) {
    if (!r || r === 'automatic' || r === 'system') return ''; var k = r === 'laundry' ? 'supplies' : String(r);
    try { if (O && typeof O.roleWord === 'function') { var w = O.roleWord(k); if (w) return String(w); } } catch (e) { /* the plain word below */ }
    return cap(k);
  }

  // ---- Manila time, in the app's words ("Mon 28 Dec, 2:00 pm", "28 Dec, 12:00 noon")
  function mp(iso) { var t = Date.parse(iso); if (!isFinite(t)) return null; var d = new Date(t + 8 * 3600000); return { wd: WD[d.getUTCDay()], d: d.getUTCDate(), mo: MON[d.getUTCMonth()], h: d.getUTCHours(), m: d.getUTCMinutes() }; }
  function clock(h, m) { return h === 12 && m === 0 ? '12:00 noon' : (h % 12 || 12) + ':' + (m < 10 ? '0' : '') + m + ' ' + (h < 12 ? 'am' : 'pm'); }
  // a time in the app's words: "14:00" / "14:00:00" (24-hour, as the server sends) and "2:00 pm" / "2:00 PM" / "12:00 noon" (the house label the app passes in)
  // both read "2:00 pm"; an am/pm value is never read as 24-hour (it was: "2:00 PM" showed as 2:00 am)
  function hm(t) {
    var x = /^\s*(\d{1,2}):(\d{2})(?::\d{2})?\s*(a\.?m\.?|p\.?m\.?|noon|nn)?\s*$/i.exec(String(t || '')); if (!x) return '';
    var h = +x[1], m = +x[2], ap = (x[3] || '').toLowerCase().replace(/\./g, '');
    if (m > 59) return '';
    if (!ap) return h > 23 ? '' : clock(h, m);
    if (h < 1 || h > 12) return '';
    return clock(ap === 'noon' || ap === 'nn' ? 12 : ap === 'am' ? h % 12 : h % 12 + 12, m);
  }
  function at(iso) { var p = mp(iso); return p ? p.wd + ' ' + p.d + ' ' + p.mo + ', ' + clock(p.h, p.m) : ''; }
  function atShort(iso) { var p = mp(iso); return p ? p.d + ' ' + p.mo + ', ' + clock(p.h, p.m) : ''; }
  function timeOnly(iso) { var p = mp(iso); return p ? clock(p.h, p.m) : ''; }
  function day(d) { var x = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || '')); return x ? +x[3] + ' ' + MON[+x[2] - 1] : ''; }
  // on screen a date or a time never splits over two lines: "Thu\u00a024\u00a0Dec", "8:25\u00a0am" (the words stay plain spaces everywhere else)
  function nb(s) { return String(s || '').replace(/\b(Sun|Mon|Tue|Wed|Thu|Fri|Sat) (\d{1,2}) ([A-Z][a-z]{2})\b/g, '$1\u00a0$2\u00a0$3').replace(/\b(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g, '$1\u00a0$2').replace(/(\d) (am|pm|noon)\b/g, '$1\u00a0$2'); }
  function wday(d) { var t = Date.parse(String(d) + 'T00:00:00Z'); return isFinite(t) ? WD[new Date(t).getUTCDay()] + ' ' + day(d) : ''; }
  function span(a, b) { return !a || !b ? '' : a.slice(0, 7) === b.slice(0, 7) ? +a.slice(8) + ' to ' + day(b) : day(a) + ' to ' + day(b); }
  function works(d) { return d && d.valid_from && d.valid_to ? 'Works ' + atShort(d.valid_from) + ' to ' + atShort(d.valid_to) : ''; }
  function addDays(d, k) { return new Date(Date.parse(d + 'T00:00:00Z') + k * 86400000).toISOString().slice(0, 10); }
  function today() { try { var t = O && O.today ? O.today() : ''; if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t; } catch (e) { /* fall through */ } return new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10); }
  function inAt(t) { var h = hm(t); if (h) return h; try { var f = O && O.house ? O.house() : null; return f && f.checkin_time ? String(f.checkin_time) : ''; } catch (e) { return ''; } } // the stay's own time, else the house's
  function srcWord(s) { return s === 'airbnb' ? 'Airbnb' : s === 'direct' ? 'Direct' : ''; }

  // ---- what the card says, worked out from the server's answer (pure)
  // The one next step: set (no code yet), wait (not on the lock), send (on the lock, nobody has sent it), or '' (nothing to do).
  // No code and not required (the stay is already checked in: the guest in the unit keeps the way they came in) = nothing to do.
  function step(d) {
    if (!d || d.ok !== true) return '';
    var L = lk(d); if (L) { // 3.11.15: from the lock's own word
      if (!d.code) return d.required === false ? '' : 'set';
      if (!lkOn(L)) return 'wait';
      if (d.send && d.send.due && !d.sent_at && !(d.source === 'direct' && d.auto_send_direct === true)) return 'send';
      return '';
    }
    if (!d.code) return d.required === false ? '' : 'set';
    if (!onLock(d)) return 'wait';
    if (!d.sent_at && !(d.source === 'direct' && d.auto_send_direct === true)) return 'send';
    return '';
  }
  function lockWord(d) { return onLock(d) ? 'On the lock' : d.lock_writes === false ? 'Waiting for the lock test' : 'Waiting for the lock'; }
  // The three marks: ok (green tick), todo (grey, still to come), need (amber, it needs someone)
  function marks(d) {
    var on = onLock(d), auto = d.source === 'direct' && d.auto_send_direct === true;
    return [
      { key: 'lock', tone: on ? 'ok' : 'need', word: lockWord(d) },
      { key: 'test', tone: d.tested_at ? 'ok' : 'todo', word: d.tested_at ? 'Tested' : on ? 'Test at room prep' : 'To test' },
      { key: 'sent', tone: d.sent_at ? 'ok' : auto ? 'todo' : on ? 'need' : 'todo', word: d.sent_at ? 'Sent' : auto ? 'Sends by itself' : 'To send' }
    ];
  }
  // For the ready ring, the readiness chips and Needs you: ok true only when nothing waits on the owner or admin
  function verdict(d) {
    var s = step(d); if (!d || d.ok !== true) return null;
    return { ok: !s, step: s, miss: s === 'set' ? 'Door code to set' : s === 'send' ? 'Door code to send' : s === 'wait' ? (lk(d) ? (lockLine(d) || {}).word || 'Not in the lock’s list' : lockWord(d)) : '' };
  }
  // One Needs you row per stay, naming its next step (null = no row). x: { first, checkin_date, checkin_time, source, roomReady }
  function needRow(d, x, now) {
    var v = verdict(d); if (!v || !x || !x.checkin_date) return null;
    var dd = x.checkin_date, t = now || today(), n = Math.round((Date.parse(dd) - Date.parse(t)) / 86400000); if (n < 0) return null;
    var when = (n === 0 ? 'today' : n === 1 ? 'tomorrow' : wday(dd)) + (inAt(x.checkin_time) ? ' ' + inAt(x.checkin_time) : ''), sub = ['Arrives ' + when, srcWord(d.source || x.source)].filter(Boolean).join(' \u00b7 ');
    if (v.step === 'set' && n <= 7) return { title: 'Set ' + x.first + '\u2019s door code', sub: sub, date: dd };
    if (v.step === 'send' && n <= 1) return { title: 'Send ' + x.first + '\u2019s door code', sub: sub, date: dd };
    if (lk(d)) { // 3.11.15: no test row (a read is the proof); a code not in the lock's list the day before or on the day
      if (v.step === 'wait' && n <= 1 && lk(d).state === 'not_found') return { title: poss(x.first) + ' code is not in the lock’s list', sub: sub, date: dd };
      return null;
    }
    if (!v.step && n === 0 && x.roomReady === true && !d.tested_at) return { title: 'Door code to test: ' + x.first, sub: sub, date: dd };
    return null;
  }
  // A refusal of a save, in plain words
  function why(reason, code) {
    return reason === 'in_use' ? (code ? code + ' is taken. Try another.' : 'That code is taken. Try another.') : reason === 'weak' ? 'Too easy to guess. Try another.' : reason === 'invalid' ? 'Use 4 to 9 digits.'
      : reason === 'ended' ? 'This stay has ended.' : reason === 'not_authorized' ? 'Your account cannot change door codes.' : reason === 'off' ? 'Door codes are switched off.' : 'Not saved. Try again.';
  }
  // When the code starts (owner, 24 Dec: at unit ready or the check-in time, whichever first; ready on an earlier day waits for check-in day; Allow check-in
  // now). d.start from the server: { at, why, started, waits_for_day, checkin_at, ready_at, ready_how, allowed_at, allowed_by_role, other_until }.
  // The day is said only when it is not today. '' = nothing to say (an older server without start).
  function when(iso) { var p = mp(iso); if (!p) return ''; var t = today(), d = new Date(Date.parse(iso) + 8 * 3600000).toISOString().slice(0, 10); return clock(p.h, p.m) + (d === t ? '' : ' on ' + p.wd + ' ' + p.d + ' ' + p.mo); }
  function startWords(d) {
    var st = d && d.start; if (!st || !st.at) return '';
    var w = st.why, ci = st.checkin_at ? when(st.checkin_at) : when(st.at);
    if (st.started) {
      if (w === 'ready' || w === 'report') return 'Started at unit ready, ' + when(st.ready_at || st.at);
      if (w === 'allowed') { var by = roleWord(st.allowed_by_role); return 'Started early, allowed' + (by ? ' by ' + by : '') + ', ' + when(st.allowed_at || st.at); }
      if (w === 'checkin_day') return 'Started on check-in day, ' + when(st.at) + ' (unit ready the day before)';
      if (w === 'after_checkout') return 'Started after the earlier guest left, ' + when(st.at);
      if (w === 'test') return 'Open for the cleaner\u2019s test';
      return 'Started at check-in time, ' + when(st.at);
    }
    if (st.waits_for_day || w === 'checkin_day') return 'Unit ready. Waits for check-in day: starts ' + when(st.at);
    if (w === 'after_checkout') return 'Starts when the earlier guest leaves, ' + when(st.at);
    if (w === 'test') return 'Opening for the cleaner\u2019s test';
    return 'Starts when the unit is ready, or at ' + ci;
  }
  // "Allow check-in now": shown only while the code has not started, the lock takes codes (lock_writes on) and it is the day before check-in day or later
  // (the server's start.allow_too_early; it refuses too_early). With another stay still in the unit, one confirm first.
  function canAllow(d) { return !!(d && d.code && d.lock_writes !== false && d.start && d.start.at && !d.start.started && d.start.why !== 'test' && d.start.allow_too_early !== true); }
  function allowHtml(uid, d) {
    if (!canAllow(d)) return ''; var u = esc(uid), b = BUSY[uid], who = (H && H[uid] && H[uid].first) || 'the guest';
    if (AL[uid]) return '<div class="DC_allow DC_alc" role="alertdialog" aria-label="Allow check-in now"><p class="DC_alt"><b>' + esc('Another guest is still in the unit until ' + when(d.start.other_until) + '.') + '</b><span>' + esc('Start ' + who + '\u2019s code now anyway?') + '</span></p>' +
      '<div class="DC_two"><button class="btn btn-primary" type="button" data-dc="allow-yes" data-dcu="' + u + '"' + (b ? ' disabled' : '') + '>' + (b ? 'Starting\u2026' : 'Start now') + '</button><button class="btn btn-ghost" type="button" data-dc="allow-no" data-dcu="' + u + '">Cancel</button></div>' + err(uid) + '</div>';
    return '<div class="DC_allow"><button class="btn btn-secondary btn-block" type="button" data-dc="allow" data-dcu="' + u + '"' + (b ? ' disabled' : '') + '>' + icon('door') + (b ? 'Starting\u2026' : 'Allow check-in now') + '</button></div>';
  }
  // the start line and Allow only once the code really goes on the lock (lock_writes on); before the lock test neither means anything
  function startHtml(uid, d) { if (!d || d.lock_writes === false) return ''; var t = startWords(d); return t ? '<div class="DC_start"><p class="DC_stl num">' + icon('clock') + '<span>' + esc(nb(t)) + '</span></p>' + allowHtml(uid, d) + '</div>' : ''; }
  // Message 3 with the code: the server's door code template (Templates), its {placeholders} filled. missing = the details it still needs.
  function fill(body, v) {
    var miss = [], text = String(body || '').replace(/\{([A-Za-z0-9_]+)\}/g, function (m, k) { var x = v[k]; if (x == null || x === '') { if (miss.indexOf(k) < 0) miss.push(k); return m; } return String(x); });
    return { text: text, missing: miss };
  }
  var FIELD = { first_name: 'the guest\u2019s name', door_pin: 'the code', wifi_name: 'the Wi-Fi name', wifi_password: 'the Wi-Fi password', onground_contact: 'the on-ground contact', address: 'the address', booking_link: 'the booking link', guide_link: 'the guide link', maps_link: 'the maps link' };


  // ---- 3.11.15 smart door codes: the lock's own word, from the server's lock object (door_lock_view_v1). null = an older server (the three marks stay).
  var ONLOCK = { on_lock: 1, no_end: 1, window_differs: 1, taken_over: 1 };
  function lk(d) { return d && d.lock && typeof d.lock === 'object' ? d.lock : null; }
  function lkOn(L) { return !!L && !!ONLOCK[L.state]; }
  // "2:00 pm 24 Dec": a time first, then the day when it is not today
  function tday(iso) { var p = mp(iso); if (!p) return ''; var d = new Date(Date.parse(iso) + 8 * 3600000).toISOString().slice(0, 10); return clock(p.h, p.m) + (d === today() ? '' : ' ' + p.d + ' ' + p.mo); }
  function poss(f) { f = String(f || 'the guest'); return f + '\u2019s'; }
  // the one state line: { word, sub, note, tone: ok | need | bad | todo, ic }
  function lockLine(d, who) {
    var L = lk(d); if (!L) return null; var f = L.first || who || 'the guest', w, sub = '', note = '', tone = 'ok', ic = 'check';
    switch (L.state) {
      case 'on_lock': w = 'On the lock'; break;
      case 'taken_over': w = 'On the lock \u00b7 updated from the lock'; break;
      case 'no_end': w = 'On the lock \u00b7 no end date'; tone = 'need'; ic = 'alert'; sub = 'Opens after check-out too. Delete it in the TTLock app after ' + (L.delete_after ? tday(L.delete_after) : 'check-out') + '.';
        // owner 25 Dec 10:58 ("or you could edit it if needed"): the planned step for a guest's code once lock writes are on; nothing writes to the lock now
        note = 'After lock writes are on, the app can give it an end date.'; break;
      case 'ended_on_lock': w = 'Ended on the lock' + (L.lock_to ? ' \u00b7 ' + tday(L.lock_to) : ''); tone = 'need'; ic = 'alert'; sub = 'The lock no longer opens with it, before check-out. Give it a new end in the TTLock app.'; break;
      case 'window_differs': w = 'On the lock \u00b7 lock times ' + (L.lock_from ? tday(L.lock_from) : '') + ' to ' + (L.lock_to ? tday(L.lock_to) : 'no end');
        tone = 'need'; ic = 'alert'; sub = L.end_vs === 'before' ? 'Lock ends before check-out' : L.end_vs === 'after' ? 'Lock ends after check-out' : L.start_late ? 'Lock starts after check-in' : ''; break;
      case 'still_open': w = f + ' checked out \u00b7 this code still opens the door'; tone = 'bad'; ic = 'alert'; sub = 'Delete it in the TTLock app.'; break;
      case 'not_found': w = 'Not in the lock\u2019s list'; tone = L.amber ? 'need' : 'todo'; ic = 'info'; sub = 'Add it in the TTLock app; the app will pick it up.'; break;
      case 'unclear': w = 'Needs you \u00b7 two lock codes could be ' + poss(f); tone = 'need'; ic = 'alert'; sub = 'Check the codes in the TTLock app.'; break;
      case 'differs_sent': w = 'The lock has another code for ' + f + ' than the one sent'; tone = 'need'; ic = 'alert'; sub = 'Pick one: use the lock\u2019s code (tell the guest), or change it back in the TTLock app.'; break;
      case 'couldnt_check': w = 'Couldn\u2019t check the lock' + (L.last_seen_at ? ' \u00b7 last seen on the lock ' + tday(L.last_seen_at) : ''); tone = 'todo'; ic = 'info'; break;
      case 'suggested': w = 'Suggested ' + (L.proposed || (d && d.proposed) || '') + ' \u00b7 not on the lock'; tone = 'todo'; ic = 'info'; sub = 'Use it, then add it in the TTLock app. Or type the code the lock has.'; break;
      case 'suggested_link': w = 'Looks like ' + poss(f); tone = 'need'; ic = 'lock'; sub = L.suggestion ? '\u201c' + L.suggestion.name + '\u201d on the lock' + (L.suggestion.end_at ? ', until ' + tday(L.suggestion.end_at) : ', no end date') : ''; break;
      case 'ask': w = 'This lock code has no end date. Is it ' + poss(f) + '?'; tone = 'need'; ic = 'alert'; sub = L.ask && L.ask.name ? '\u201c' + L.ask.name + '\u201d on the lock' : ''; break;
      case 'house': w = 'That\u2019s a house code. Use another.'; tone = 'need'; ic = 'alert'; break;
      case 'other': w = L.other_first ? 'That\u2019s ' + poss(L.other_first) + ' code.' : 'That\u2019s another lock code. Use another.'; tone = 'need'; ic = 'alert'; break;
      case 'checking': w = 'Checking the lock\u2026'; tone = 'todo'; ic = 'clock'; break;
      default: return null;
    }
    if (L.gateway_offline && (ONLOCK[L.state] || L.state === 'still_open')) w += ' \u00b7 gateway offline, not confirmed at the door';
    return { word: w, sub: sub, note: note, tone: tone, ic: ic };
  }
  // "checked 10:42 am" and the use line ("No use seen yet" / "Used 3 times · first 24 Dec 2:10 pm · last 9:05 am")
  function checkedWords(L) { return L && L.checked_at ? 'checked ' + tday(L.checked_at) : ''; }
  function useWords(L) {
    var u = L && L.uses; if (!u) return ''; var n = Math.max(0, Math.floor(+u.n) || 0);
    return n ? 'Used ' + n + (n === 1 ? ' time' : ' times') + (u.first_at ? ' \u00b7 first ' + atShort(u.first_at) : '') + (n > 1 && u.last_at ? ' \u00b7 last ' + tday(u.last_at) : '') : 'No use seen yet';
  }
  // what a typed code came to (staff_door_code_set_v2, then the lock read): the words for the card, or '' (nothing to say)
  function typedWords(d) {
    var t = d && d.typed; if (!t || !t.answer) return '';
    return t.answer === 'house' ? 'That\u2019s a house code. Use another.' : t.answer === 'other' ? (t.other_first ? 'That\u2019s ' + poss(t.other_first) + ' code.' : 'That\u2019s another stay\u2019s code.')
      : t.answer === 'weak' ? 'Too easy to guess. Try another.' : t.answer === 'in_use' ? 'That code is taken. Try another.' : t.answer === 'unclear' ? 'Two lock codes have those digits. Admin is told; nothing was saved.'
      : t.answer === 'leftover' ? 'That is an old guest\u2019s code on the lock. Admin is told; nothing was saved.' : t.answer === 'ended' ? 'This stay has ended.' : '';
  }
  function checking(d) { var L = lk(d); return !!L && (L.checking === true || L.state === 'checking' || !!(d.typed && d.typed.waiting)); }
  function stale(L) { return !!L && (!L.checked_at || Date.now() - Date.parse(L.checked_at) > 60 * 60000); }

  // ---- the server
  function run(name, args) {
    return new Promise(function (res) {
      var done = false, tm = setTimeout(function () { fin({ data: null, error: { message: 'timeout' } }); }, CALL_MS);
      function fin(r) { if (done) return; done = true; clearTimeout(tm); res(r || { data: null, error: { message: 'empty' } }); }
      try { if (!O || !O.rpc) return fin({ data: null, error: { message: 'offline' } }); Promise.resolve(O.rpc(name, args)).then(fin, function (e) { fin({ data: null, error: e || { message: 'failed' } }); }); } catch (e) { fin({ data: null, error: e }); }
    });
  }
  function missingFn(e) { return !!e && (e.code === 'PGRST202' || e.code === '42883' || /could not find the function|not part of the demo/i.test(String(e.message || ''))); }
  // An answer kept per stay: { at, d } (d.ok true), { at, off }, { at, absent }, { at, err }
  function keep(uid, r) {
    var d = r && r.data, e = r && r.error, v;
    if (e) v = missingFn(e) ? { absent: true } : e.code === '42501' ? { absent: true } : { err: true };
    else if (d && d.ok === true) v = { d: d };
    else if (d && d.ok === false) v = d.reason === 'off' ? { off: true } : d.reason === 'not_authorized' || d.reason === 'stay_not_found' || d.reason === 'stay_ambiguous' ? { absent: true } : { err: true };
    else v = { err: true };
    v.at = Date.now(); var old = C[uid]; C[uid] = v; return JSON.stringify(old && (old.d || old.off || old.absent || old.err)) !== JSON.stringify(v.d || v.off || v.absent || v.err);
  }
  var FOCUS = false;
  function redraw() {
    try { if (O && O.redraw) O.redraw(); } catch (e) { /* the next draw picks it up */ }
    if (FOCUS) { FOCUS = false; try { var f = W.document && W.document.getElementById('dc-in'); if (f && f.focus) f.focus(); } catch (e) { /* none */ } } // Change the code: the field takes the focus
  }
  function need(uid, force) {
    if (!uid || !O || (!mgr() && !cleaner())) return; var c = C[uid];
    if (c && (c.busy || (!force && Date.now() - c.at < FRESH))) return;
    C[uid] = Object.assign({}, c || { at: 0 }, { busy: true });
    run('staff_door_code_v1', { p_stay_uid: uid }).then(function (r) { if (keep(uid, r)) redraw(); poll(); });
  }
  function get(uid) { return (uid && C[uid]) || null; }
  function data(uid) { var c = get(uid); return c && c.d ? c.d : null; }
  // the cleaner's test waits up to 5 minutes for the lock's own word: read again every 20 seconds while one waits on the screen
  function poll() {
    if (POLL) return; var w = Object.keys(C).filter(function (u) { var d = C[u].d; return d && (d.test === 'waiting' || d.test === 'opening'); }); if (!w.length) return;
    POLL = setTimeout(function () { POLL = null; w.forEach(function (u) { need(u, true); }); redraw(); }, 20000);
  }

  // ---- the day sheet card (owner, admin). stay: { uid, first, checkin_date, checkin_time, source }. null = feature not on this server (draw the old rows).
  function fold(key, t, s2, body) {
    if (O && O.fold) return O.fold(key, t, s2, body);
    return '<details class="TC_dis LC_det"><summary class="rowi"><span class="mid"><span class="t">' + esc(t) + '</span>' + (s2 ? '<span class="s num">' + esc(s2) + '</span>' : '') + '</span><span class="chev">' + icon('chevdown') + '</span></summary><div class="LC_fb">' + body + '</div></details>';
  }
  function mk(m) { return '<span class="DC_mk DC_' + m.tone + '">' + icon(m.tone === 'ok' ? 'check' : m.tone === 'need' ? 'clock' : 'minus') + '<span>' + esc(m.word) + '</span></span>'; }
  function sw(uid, on, label) { var id = 'dc-sl-' + (on ? 1 : 0); return '<div class="A_switch DC_sw"><span id="' + id + '"><b>' + esc(label) + '</b></span><button class="sw" type="button" role="switch" data-dc="sent" data-dcu="' + esc(uid) + '" aria-checked="' + (on ? 'true' : 'false') + '" aria-labelledby="' + id + '"' + (BUSY[uid] ? ' disabled' : '') + '><i></i></button></div>'; }
  function field(uid, ph) { return '<div class="input DC_in"><input id="dc-in" type="text" inputmode="numeric" autocomplete="off" maxlength="9" placeholder="' + esc(ph) + '" aria-label="Door code, 4 to 9 digits" data-dc-in="' + esc(uid) + '" value="' + esc(TY[uid] || '') + '"></div>'; }
  function err(uid) { return ER[uid] ? '<p class="DC_err" role="alert">' + icon('alert') + '<span>' + esc(ER[uid]) + '</span></p>' : ''; }
  function msgHtml(uid, s) {
    var m = message(uid, s); if (m.wait) return '<p class="help">Loading the message\u2026</p>';
    if (m.none) return '<p class="help">No door code message in Templates yet.</p>';
    return '<p class="DC_msg">' + esc(m.text) + '</p>' + (m.missing.length ? '<p class="help">' + esc('Still needs ' + m.missing.map(function (k) { return FIELD[k] || k.replace(/_/g, ' '); }).join(', ') + '. Add it in Templates.') + '</p>' : '');
  }
  function sendBlock(uid, d, s) {
    var b = BUSY[uid];
    return '<button class="btn ' + (d.lock_status === 'on_lock' ? 'btn-primary' : 'btn-ghost') + ' btn-block" type="button" data-dc="copy" data-dcu="' + esc(uid) + '"' + (b ? ' disabled' : '') + '>' + icon('clip') + 'Copy message</button>' + sw(uid, false, 'Sent to the guest');
  }
  // the lock refused the earlier code as a duplicate and this one was picked by itself (owner shape last_clash_at); said until the code is sent
  function clash(d) { return d && d.code && d.last_clash_at && !d.sent_at ? 'The lock took ' + d.code + ' instead.' : ''; }
  // the summary on the history row: "4 entries"
  function entries(d) { var n = d ? Math.floor(+d.history_n) : 0; return n > 0 ? n + (n === 1 ? ' entry' : ' entries') : ''; }
  // ---- the owner/admin on/off switch for the whole feature (app_settings door_codes.enabled), the same one-tap pattern as unlock's "Turn off for staff".
  // On: it sits in "More about this code". Off: the card shrinks to this one section, so the feature can be switched back on from the same place.
  function featureHtml(uid, on) {
    var u = esc(uid), b = FSW;
    return '<section class="DC_fsw" aria-label="Door codes"><p class="DC_fst"><b>Door codes</b><span>' + (on ? (on && LKS ? 'On. Each stay gets its own code, checked against the lock\u2019s own list.' : 'On. Each stay gets its own code, and the cleaner tests it at room prep.') : 'Off. No codes, alerts or tests for anyone until it is on again.') + '</span></p>' +
      (on ? '<button class="btn btn-secondary btn-block" type="button" data-dc="feature-off" data-dcu="' + u + '"' + (b ? ' disabled' : '') + '>' + icon('lock') + (b ? 'Saving\u2026' : 'Turn off door codes') + '</button>'
          : '<button class="btn btn-primary btn-block" type="button" data-dc="feature-on" data-dcu="' + u + '"' + (b ? ' disabled' : '') + '>' + icon('check') + (b ? 'Saving\u2026' : 'Turn on door codes') + '</button>') + '</section>';
  }
  // ---- SAFEGUARDS (door_code_safeguards_20270206; owner 25 Dec: nothing leaves without an admin; the confirm card and Needs you rows as drawn in the mock
  // pictures he approved Dec 25 06:15, "Build with both picks"). Three questions, each with what to look at before answering (checked in, the code's last use,
  // the human sensor) and the information lines (a cancellation email, hours missing), owner and admin only:
  //   missing  the booking is missing or cancelled: Keep code / Remove code (one confirm), asked every day; nothing removes it by itself but its end
  //   checkout the code was used in the hour before check-out (owner pick 1; 25 Dec 08:17 the 6-hour rule): kept up to 6 hours past check-out, ending by itself
  //            when the guest checks out, the room is ready or the next guest arrives; Remove code only (one confirm), said once (no Keep, no hourly ask)
  //   change   a booking change would end a started code earlier or start it later: Keep code / Apply change (one confirm), asked every day
  // and the late check-out buttons (+1 h / +2 h) on the Door code card. The cleaner sees none of this.
  var AP = {}, EX = {}, LT = {};
  function ago(iso) { var t = Date.parse(iso); if (!isFinite(t)) return ''; var m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + (Math.round(m / 1440) === 1 ? ' day ago' : ' days ago'); }
  function wdShort(d) { var x = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || '')); if (!x) return ''; var t = Date.parse(d + 'T00:00:00Z'); return WD[new Date(t).getUTCDay()] + ' ' + (+x[3]); }
  // "Thu 26 to Sun 29 Dec", "Wed 31 Dec to Fri 2 Jan"
  function spanWd(a, b) { if (!a || !b) return ''; return a.slice(0, 7) === b.slice(0, 7) ? wdShort(a) + ' to ' + wday(b) : wday(a) + ' to ' + wday(b); }
  function houseIn() { var t = ''; try { var f = O && O.house ? O.house() : null; t = f && f.checkin_time ? String(f.checkin_time) : ''; } catch (e) { t = ''; } return hm(t) || t; }
  function onLock(d) { return !!d && (d.lock_status === 'on_lock' || !!(d.late && d.late.lock_behind)); } // a later end the lock lacks: the code is still on the lock
  // What to look at before answering, from the server's evidence {checked_in {yes, how, guest_in_at}, last_used_at, uses, sensor {state, seen_at}, checkin_date}
  function evRows(x) {
    var ci = x.checked_in || {}, yes = ci.yes === true, n = Math.max(0, Math.floor(+x.uses) || 0), se = x.sensor || {}, st = se.state;
    return [
      { ic: 'house', t: 'Checked in: ' + (yes ? 'yes' : 'no'), s: yes ? (ci.guest_in_at ? 'Guest in marked ' + at(ci.guest_in_at) : 'Inside the stay\u2019s dates') : x.checkin_date ? 'Arrives ' + wday(x.checkin_date) + (houseIn() ? ', ' + houseIn() : '') : '' },
      { ic: 'door', t: 'Last code use: ' + (x.last_used_at ? at(x.last_used_at) : 'never'), s: x.last_used_at ? (n > 0 ? 'Used ' + n + (n === 1 ? ' time' : ' times') + ' since check-in' : '') : 'No entry with this code yet' },
      { ic: 'user', t: 'Sensor: ' + (st === 'present' ? 'someone inside' : st === 'absent' ? 'nobody inside' : st === 'unknown' ? 'unknown' : 'not connected'),
        s: st === 'present' || st === 'absent' ? 'Seen ' + ago(se.seen_at) : st === 'unknown' ? (se.seen_at ? 'Last reading ' + ago(se.seen_at) : 'No recent reading') : 'Home Assistant is not linked yet' }
    ];
  }
  function evHtml(x) {
    return '<div class="DC_ba"><p class="DC_bah">Before you answer</p><ul class="DC_bal">' + evRows(x).map(function (r) {
      return '<li><span class="DC_bai" aria-hidden="true">' + icon(r.ic) + '</span><span class="DC_bat"><b class="num">' + esc(nb(r.t)) + '</b>' + (r.s ? '<span class="num">' + esc(nb(r.s)) + '</span>' : '') + '</span></li>';
    }).join('') + '</ul></div>';
  }
  // "the guest may still be inside" when any sign says so (checked in, a use of the code, the sensor), for the one confirm
  function insideWords(x) {
    var w = []; if (x.checked_in && x.checked_in.yes) w.push('checked in'); if (x.last_used_at) w.push('code used ' + at(x.last_used_at)); if (x.sensor && x.sensor.state === 'present') w.push('the sensor sees someone');
    return w.length ? 'The guest may still be inside: ' + w.join(', ') + '. ' : '';
  }
  // the three questions, from the server's answer for one stay (null = none waiting)
  function question(d) {
    if (!d) return null;
    if (d.missing_since && !(d.missing && d.missing.kept_at)) return { kind: 'missing', x: d.missing || {} };
    if (d.checkout) return { kind: 'checkout', x: d.checkout };
    if (d.hold && !d.hold.kept_at) return { kind: 'change', x: d.hold };
    return null;
  }
  function chipWord(k) { return k === 'missing' ? 'Booking missing \u00b7 code kept' : k === 'checkout' ? 'Check-out held \u00b7 code kept' : 'Booking changed \u00b7 code kept'; }
  function infoLines(k, x) {
    if (k === 'missing') {
      var h = Math.max(0, Math.floor(+x.hours_missing) || 0);
      return [{ ic: 'info', t: x.cancel_mail ? 'Airbnb sent a cancellation email' : x.cancelled_in_app ? 'Cancelled in the app (direct booking)' : x.row_gone ? 'No longer on the calendar' : 'Cancelled on the calendar' },
              { ic: 'clock', t: 'Missing from the calendar for ' + (h < 1 ? 'less than an hour' : h + ' h') }];
    }
    if (k === 'checkout') return [{ ic: 'info', t: 'Used in the hour before check-out. Check-out was ' + timeOnly(x.checkout_was) }, { ic: 'clock', t: keptWords(x) }];
    var l = []; if (x.new_to) l.push({ ic: 'calendar', t: 'Check-out moved earlier, to ' + at(x.new_to) }); if (x.new_from) l.push({ ic: 'calendar', t: 'Check-in moved later, to ' + at(x.new_from) });
    l.push({ ic: 'clock', t: 'The code still works until ' + at(x.valid_to) }); return l;
  }
  // the held check-out's one line (owner 25 Dec 08:17): until when at the latest, and the three things that end it sooner by themselves
  function keptWords(x) { return 'Code kept until ' + when(x.held_to) + ' \u00b7 ends when the guest checks out, the room is ready or the next guest arrives'; }
  function footWords(k, x) {
    return k === 'missing' ? 'Nothing is removed until you answer. We ask again every day. A kept code ends at check-out.'
      : k === 'checkout' ? 'Nothing to answer: it ends by itself. Remove code ends it now.'
      : 'Nothing changes until you answer. We ask again every day. A kept code keeps its times.';
  }
  // the answer block: two buttons and the foot words, or the one confirm in their place (Remove code; Apply change)
  function answerHtml(uid, k, x, flat) {
    var u = esc(uid), b = BUSY[uid], who = x.first || 'the guest', yes = k === 'change' ? 'apply' : 'remove';
    if ((k === 'change' && AP[uid]) || (k !== 'change' && RM[uid])) {
      var q = k === 'change' ? 'Apply the change to ' + who + '\u2019s door code?' : 'Remove ' + who + '\u2019s door code?';
      var s = insideWords(x) + (k === 'change' ? 'The code then works only for the new times.' : 'The code stops working on the lock.');
      return '<div class="DC_cfm" role="alertdialog" aria-label="' + esc(q) + '"><p class="DC_cft"><b>' + esc(q) + '</b><span class="num">' + esc(nb(s)) + '</span></p>' +
        '<div class="DC_cfb"><button class="btn btn-primary" type="button" data-dc="' + yes + '-yes" data-dcu="' + u + '"' + (b ? ' disabled' : '') + '>' + (b ? (k === 'change' ? 'Applying\u2026' : 'Removing\u2026') : (k === 'change' ? 'Apply change' : 'Remove code')) + '</button>' +
        '<button class="btn btn-ghost DC_keepit" type="button" data-dc="' + yes + '-no" data-dcu="' + u + '">Keep it</button></div>' + err(uid) + '</div>';
    }
    var kc = flat ? 'btn-secondary' : 'btn-primary';
    // the held check-out ends by itself: Remove code is its one answer (no Keep)
    if (k === 'checkout') return '<div class="DC_ab"><button class="btn btn-secondary btn-block" type="button" data-dc="remove" data-dcu="' + u + '"' + (b ? ' disabled' : '') + '>' + icon('x') + 'Remove code</button></div>' +
      (flat ? '' : '<p class="DC_foot">' + esc(nb(footWords(k, x))) + '</p>') + err(uid);
    return '<div class="DC_two DC_ab"><button class="btn ' + kc + '" type="button" data-dc="' + (k === 'change' ? 'hold-keep' : 'keep') + '" data-dcu="' + u + '"' + (b ? ' disabled' : '') + '>' + icon('check') + 'Keep code</button>' +
      '<button class="btn btn-secondary" type="button" data-dc="' + yes + '" data-dcu="' + u + '"' + (b ? ' disabled' : '') + '>' + icon(k === 'change' ? 'calendar' : 'x') + (k === 'change' ? 'Apply change' : 'Remove code') + '</button></div>' +
      (flat ? '' : '<p class="DC_foot">' + esc(nb(footWords(k, x))) + '</p>') + err(uid);
  }
  function lockBehindHtml(at0, held) {
    return '<p class="DC_warn" role="status">' + icon('alert') + '<span>' + esc(nb('The lock still ends the code at ' + timeOnly(at0) + ': extend it in the TTLock app' +
      (held ? ' if the guest needs longer.' : '. We remind you every hour until the lock has it.'))) + '</span></p>';
  }
  // the confirm card on the day sheet (mock 1)
  function confirmCard(uid, d, Q, s) {
    var k = Q.kind, who = Q.x.first || (s && s.first) || 'Guest', x = Object.assign({}, Q.x), fb = { first: who, checkin_date: s && s.checkin_date, checkout_date: s && s.checkout_date, source: d.source };
    Object.keys(fb).forEach(function (q) { if (x[q] == null || x[q] === '') x[q] = fb[q]; });
    var lk = onLock(d) || x.on_lock ? '<span class="DC_mk DC_ok">' + icon('check') + '<span>On the lock</span></span>' : '<span class="DC_mk DC_todo">' + icon('clock') + '<span>Not on the lock yet</span></span>';
    var h = '<div class="DC_head">' + (d.code ? '<span class="DC_pill num" aria-label="' + esc('Door code ' + String(d.code).split('').join(' ')) + '">' + esc(d.code) + '</span>' : '') +
      '<span class="DC_marks"><span class="DC_mk DC_need">' + icon('alert') + '<span>' + esc(chipWord(k)) + '</span></span>' + lk + '</span></div>';
    var w = '<div class="DC_who"><b>' + esc(who) + '</b><span class="num">' + esc(nb([spanWd(x.checkin_date, x.checkout_date), srcWord(x.source)].filter(Boolean).join(' \u00b7 '))) + '</span></div>';
    var il = '<ul class="DC_il">' + infoLines(k, x).map(function (l) { return '<li class="num">' + icon(l.ic) + '<span>' + esc(nb(l.t)) + '</span></li>'; }).join('') + '</ul>';
    var lb = k === 'checkout' && x.lock_behind ? '<div class="DC_lbw">' + lockBehindHtml(x.checkout_was, true) + '</div>' : '';
    return '<h3 class="LC_lbl">Door code</h3><div class="card glass DC_card DC_needc DC_cf" id="DC_card" data-dcu="' + esc(uid) + '" data-dcq="' + k + '">' + h + w + il + lb + evHtml(x) +
      '<div class="DC_ans">' + answerHtml(uid, k, x, false) + '</div></div>';
  }
  // the kept codes, held check-outs and held changes (staff_door_codes_missing_v1): a missing booking's stay is no longer on the calendar the app draws, so
  // Needs you lists each with its own answer
  function missNeed(force) {
    if (!O || !mgr() || MS.busy || (!force && MS.at && Date.now() - MS.at < FRESH)) return; MS.busy = true;
    run('staff_door_codes_missing_v1', {}).then(function (r) {
      var d = r && r.data, was = JSON.stringify(MS.list), open = function (a) { return (Array.isArray(a) ? a : []).filter(function (x) { return x && x.stay_uid && !x.kept_at; }); };
      MS.busy = false; MS.at = Date.now();
      MS.list = d && d.ok === true ? { stays: open(d.stays), checkouts: open(d.checkouts), changes: open(d.changes) } : r && r.error && !missingFn(r.error) ? MS.list : null;
      if (JSON.stringify(MS.list) !== was) redraw();
    });
  }
  // [{ uid, kind, first, title, sub, date, x }] for Needs you (owner, admin): missing bookings, held check-outs, held changes. Empty while loading, on a server
  // without the safeguards, or with nothing waiting.
  function missing() {
    if (!mgr()) return []; missNeed(); var t = today(), L = MS.list, LR = lockRows(); if (!L) return LR;
    var inW = function (x) { return x.checked_in && x.checked_in.yes ? 'Checked in' : 'Not checked in'; };
    return [].concat(
      (L.stays || []).map(function (x) {
        var f = x.first || 'Guest', when0 = x.in_house ? 'Staying now' : x.checkin_date ? (x.checkin_date === t ? 'Arrives today' : 'Arrives ' + wday(x.checkin_date)) : '';
        return { uid: x.stay_uid, kind: 'missing', first: f, x: x, title: f + '\u2019s booking is missing or cancelled', sub: nb(['Door code kept', when0, inW(x), 'Asked again tomorrow'].filter(Boolean).join(' \u00b7 ')) };
      }),
      (L.checkouts || []).map(function (x) {
        var f = x.first || 'Guest';
        return { uid: x.stay_uid, kind: 'checkout', first: f, x: x, title: f + ' used the door code before check-out', sub: nb(keptWords(x)) };
      }),
      (L.changes || []).map(function (x) {
        var f = x.first || 'Guest';
        return { uid: x.stay_uid, kind: 'change', first: f, x: x, date: t, title: f + '\u2019s ' + (x.new_to ? 'check-out moved earlier' : 'check-in moved later'), sub: nb('During the stay \u00b7 code unchanged \u00b7 Apply or keep?') };
      }), LR);
  }
  // one Needs you row (mock 2 b). tile: the app's own tile maker (B_tile). A held change opens its day (the card there has the answer); the others answer here.
  function rowHtml(r, tile) {
    var T = typeof tile === 'function' ? tile : function () { return ''; };
    if (r.kind === 'lock') return lockRowHtml(r, tile);
    if (r.kind === 'change') return '<li class="B_row H_attrow" data-bkey="doorchg:' + esc(r.uid) + '"><button class="rowi" type="button" data-act="notice-cal" data-date="' + esc(r.date) + '">' + T('warn', 'calendar') + '<span class="mid"><span class="t">' + esc(r.title) + '</span><span class="s">' + esc(r.sub) + '</span></span><span class="chev">' + icon('chev') + '</span></button></li>';
    var x = r.x || {}, u = esc(r.uid), open = !!EX[r.uid];
    return '<li class="B_row H_attrow DC_mrow" data-bkey="doormiss:' + u + '"><div class="rowi DC_mri">' + T('warn', 'lock') + '<span class="mid"><span class="t">' + esc(r.title) + '</span><span class="s num">' + esc(r.sub) + '</span></span></div>' +
      '<div class="DC_rm">' + answerHtml(r.uid, r.kind, x, true) + '</div>' +
      (open ? '<div class="DC_rx"><ul class="DC_il">' + infoLines(r.kind, x).map(function (l) { return '<li class="num">' + icon(l.ic) + '<span>' + esc(nb(l.t)) + '</span></li>'; }).join('') + '</ul>' + evHtml(x) + '</div>' : '') +
      '<button class="LC_link DC_see" type="button" data-dc="see" data-dcu="' + u + '" aria-expanded="' + (open ? 'true' : 'false') + '">' + (open ? 'Hide checked in, last code use and sensor' : 'See checked in, last code use and sensor') + '</button></li>';
  }

  // ---- 3.11.15 the lock's own list (staff_door_lock_codes_v1, owner and admin): the Needs you rows it raises and the lock codes screen
  var LS = { at: 0, busy: false, v: null };
  function lockNeed(force) {
    if (!O || !mgr() || LS.busy || (!force && LS.at && Date.now() - LS.at < FRESH)) return; LS.busy = true;
    run('staff_door_lock_codes_v1', {}).then(function (r) {
      var d = r && r.data, was = JSON.stringify(LS.v); LS.busy = false; LS.at = Date.now();
      LS.v = d && d.ok === true ? d : r && r.error && !missingFn(r.error) ? LS.v : null;
      if (JSON.stringify(LS.v) !== was) redraw();
    });
  }
  // [{ uid, kind: 'lock', title, sub, x }] for Needs you: a code that still opens after check-out, a stay's code with no end date, a stay that needs you, an old code left
  function lockRows() {
    if (!mgr()) return []; lockNeed(); var v = LS.v; if (!v || !Array.isArray(v.needs)) return [];
    return v.needs.filter(function (x) { return x && x.reason; }).map(function (x) {
      var f = x.first || 'A guest', co = x.checkout_at ? tday(x.checkout_at) : '';
      if (x.reason === 'still_open') return { uid: x.stay_uid || ('pwd:' + x.pwd_id), kind: 'lock', reason: x.reason, x: x, title: f + ' checked out \u00b7 this code still opens the door', sub: 'Delete it in the TTLock app' + (x.name ? ': \u201c' + x.name + '\u201d' : '') };
      if (x.reason === 'no_end') return { uid: x.stay_uid, kind: 'lock', reason: x.reason, x: x, title: poss(f) + ' lock code has no end date', sub: 'Opens after check-out too. Delete it in the TTLock app after ' + (co || 'check-out') + '.' };
      // review fix: a guest staying or arriving within 24 hours: the code left the lock, or ends on the lock before check-out (critical)
      if (x.reason === 'missing') return { uid: x.stay_uid, kind: 'lock', reason: x.reason, x: x, title: poss(f) + ' code is no longer on the lock', sub: 'It was in the lock\u2019s list before. Add it again in the TTLock app, or type the code the lock has.' };
      if (x.reason === 'ends_early') return { uid: x.stay_uid, kind: 'lock', reason: x.reason, x: x, title: poss(f) + ' code ends on the lock before check-out', sub: 'Check-out ' + (co || 'later') + '. Extend it in the TTLock app' + (x.name ? ': \u201c' + x.name + '\u201d' : '') + '.' };
      if (x.reason === 'leftover') return { uid: 'pwd:' + x.pwd_id, kind: 'lock', reason: x.reason, x: x, title: 'An old guest code still opens the door', sub: (x.name ? '\u201c' + x.name + '\u201d' : 'A code') + ' \u00b7 ' + f + ' left ' + (co || 'earlier') + '. Delete it in the TTLock app.' };
      return { uid: x.stay_uid, kind: 'lock', reason: x.reason, x: x, title: poss(f) + ' door code needs you', sub: 'The lock and the app don\u2019t agree. Open the stay\u2019s Door code card.' };
    });
  }
  function lockRowHtml(r, tile) {
    var T = typeof tile === 'function' ? tile : function () { return ''; }, u = esc(r.uid);
    return '<li class="B_row H_attrow DC_mrow DC_lrow" data-bkey="doorlock:' + esc(r.reason) + ':' + u + '"><div class="rowi DC_mri">' + T(r.reason === 'still_open' || r.reason === 'missing' || r.reason === 'ends_early' ? 'bad' : 'warn', 'lock') + '<span class="mid"><span class="t">' + esc(r.title) + '</span><span class="s num">' + esc(nb(r.sub)) + '</span></span></div>' +
      '<div class="DC_rm"><button class="btn btn-secondary btn-block" type="button" data-dcl="check">' + icon('refresh') + 'Check the lock</button></div></li>';
  }
  // the lock codes screen (#doorcode/lock-codes): the lock's list as last read, no digits; "Which of these are house codes?" ticked once, by lock entry id
  var LC = null;
  function lcHtml(me) {
    var v = me.v;
    if (!v) return '<div class="skel" style="height:200px"></div>';
    if (v.err) return '<p class="DC_err" role="alert">' + icon('alert') + '<span>Could not load the lock codes.</span></p><button class="LC_link" type="button" data-dcl="reload">Try again</button>';
    var rd = v.read || {}, E = Array.isArray(v.entries) ? v.entries : [], perm = E.filter(function (e) { return e.no_end; }), timed = E.filter(function (e) { return !e.no_end; });
    var head = '<section class="card glass DC_lch"><p class="DC_sl1">' + icon(rd.failed || rd.never ? 'info' : 'check') + '<span>' + esc(nb(rd.never ? 'The lock\u2019s list is not read yet' : rd.failed ? 'Couldn\u2019t check the lock' + (rd.read_at ? ' \u00b7 last read ' + tday(rd.read_at) : '') : E.length + (E.length === 1 ? ' code' : ' codes') + ' on the lock \u00b7 checked ' + tday(rd.read_at))) + '</span></p>' +
      (rd.gateway_offline ? '<p class="DC_ssub">Gateway offline: the list comes from TTLock\u2019s cloud, not confirmed at the door.</p>' : '') +
      '<button class="btn btn-secondary btn-block" type="button" data-dcl="check"' + (rd.checking || me.busy ? ' disabled' : '') + '>' + icon('refresh') + (rd.checking ? 'Checking the lock\u2026' : 'Check the lock') + '</button></section>';
    var tick = function (e) {
      if (e.kind === 'guest') return '<div class="DC_lce"><span class="DC_lcn"><b>' + esc(e.name || 'No name') + '</b><span class="num">' + esc(poss(e.first || 'A guest')) + ' code</span></span><span class="DC_mk DC_ok">' + icon('check') + '<span>Guest</span></span></div>';
      var on = me.pick ? me.pick[e.pwd_id] === true : e.kind === 'house', id = 'dc-h-' + esc(e.pwd_id);
      return '<label class="DC_lce DC_lct" for="' + id + '"><span class="DC_lcn"><b>' + esc(e.name || 'No name') + '</b><span>' + (on ? 'House code: never given to a guest' : 'Not a house code') + '</span></span><input type="checkbox" id="' + id + '" data-dclh="' + esc(e.pwd_id) + '"' + (on ? ' checked' : '') + '></label>';
    };
    var house = '<h3 class="LC_lbl">Which of these are house codes?</h3><section class="card glass DC_lcs">' + (perm.length ? perm.map(tick).join('') +
      '<p class="help">Codes with no end date. Tick the ones for the family, the staff or the spare. They are kept by the lock\u2019s own id, so renaming them on the lock changes nothing. A new code without an end date comes in unticked.</p>' +
      '<button class="btn btn-primary btn-block" type="button" data-dcl="save"' + (me.busy ? ' disabled' : '') + '>' + (me.busy ? 'Saving\u2026' : rd.house_confirmed_at ? 'Save the house codes' : 'Save the house codes') + '</button>' +
      (rd.house_confirmed_at ? '<p class="help num">Saved ' + esc(nb(atShort(rd.house_confirmed_at))) + '</p>' : '<p class="help">Until this is saved, the app asks once when a typed code has no end date.</p>')
      : '<p class="sub" style="margin:0">No codes without an end date on the lock.</p>') + '</section>';
    var tl = timed.length ? '<h3 class="LC_lbl">Codes with dates</h3><section class="card glass DC_lcs">' + timed.map(function (e) {
      // review fix: a timed entry not tied to a stay can be ticked as a house code too (a spare with dates)
      if (e.kind !== 'guest' && !e.suggest) { var on2 = me.pick ? me.pick[e.pwd_id] === true : e.kind === 'house', id2 = 'dc-h-' + esc(e.pwd_id);
        return '<label class="DC_lce DC_lct" for="' + id2 + '"><span class="DC_lcn"><b>' + esc(e.name || 'No name') + '</b><span class="num">' + esc(nb((e.start_at ? tday(e.start_at) : '') + ' to ' + (e.end_at ? tday(e.end_at) : '') + ' \u00b7 ' + (on2 ? 'House code' : 'Not linked'))) + '</span></span><input type="checkbox" id="' + id2 + '" data-dclh="' + esc(e.pwd_id) + '"' + (on2 ? ' checked' : '') + '></label>'; }
      var w = e.kind === 'guest' ? poss(e.first || 'A guest') + ' code' : e.suggest ? 'Looks like ' + poss(e.suggest.first) : 'Not linked';
      return '<div class="DC_lce"><span class="DC_lcn"><b>' + esc(e.name || 'No name') + '</b><span class="num">' + esc(nb((e.start_at ? tday(e.start_at) : '') + ' to ' + (e.end_at ? tday(e.end_at) : '') + ' \u00b7 ' + w)) + '</span></span>' +
        (e.suggest ? '<button class="btn btn-secondary btn-sm" type="button" data-dcl="link" data-dclu="' + esc(e.suggest.stay_uid) + '" data-dclp="' + esc(e.pwd_id) + '">Link</button>' : '') + '</div>';
    }).join('') + (!perm.length && timed.some(function (e) { return e.kind !== 'guest' && !e.suggest; }) ? '<button class="btn btn-primary btn-block" type="button" data-dcl="save"' + (me.busy ? ' disabled' : '') + '>' + (me.busy ? 'Saving\u2026' : 'Save the house codes') + '</button>' : '') + '</section>' : '';
    return '<div class="DC_lcodes">' + head + (me.note ? '<p class="help" role="status">' + esc(me.note) + '</p>' : '') + house + tl + '</div>';
  }
  function lcDraw() { if (LC) LC.el.innerHTML = lcHtml(LC); }
  function lcLoad() {
    var me = LC; if (!me) return Promise.resolve(); me.v = me.v || null; lcDraw();
    return run('staff_door_lock_codes_v1', {}).then(function (r) { if (LC !== me) return; var d = r && r.data; me.v = d && d.ok === true ? d : { err: 1 }; me.pick = null; LS.v = d && d.ok === true ? d : LS.v; lcDraw();
      if (me.v.read && me.v.read.checking && (me.polls = (me.polls || 0) + 1) <= 12) setTimeout(function () { if (LC === me) lcLoad(); }, 5000); });
  }
  function lcClick(ev) {
    var me = LC, t = ev && ev.target && ev.target.closest ? ev.target.closest('[data-dcl],[data-dclh]') : null; if (!t || !me) return;
    var hp = t.getAttribute('data-dclh');
    if (hp) { me.pick = me.pick || {}; (me.v.entries || []).forEach(function (e) { if (e.kind !== 'guest' && !(e.pwd_id in me.pick)) me.pick[e.pwd_id] = e.kind === 'house'; }); me.pick[hp] = !!t.checked; lcDraw(); return; }
    var a = t.getAttribute('data-dcl');
    if (a === 'reload') return lcLoad();
    if (a === 'check') { run('staff_door_code_check_v1', {}).then(function (r) { var d = r && r.data; me.note = d && d.ok && d.checking ? 'Checking the lock\u2026' : d && d.reason === 'rate_limited' ? 'Checked a moment ago. Try again in 2 minutes.' : 'Could not ask the lock. Try again.'; me.polls = 0; lcLoad(); }); return; }
    if (a === 'link') { run('staff_door_lock_link_v1', { p_stay_uid: t.getAttribute('data-dclu'), p_pwd_id: Number(t.getAttribute('data-dclp')) }).then(function (r) { var d = r && r.data; me.note = d && d.ok ? (d.linking ? 'Linking. The app reads the lock now.' : 'Linked.') : 'Not linked. Try again.'; C = {}; lcLoad(); }); return; }
    if (a === 'save') {
      var ids = (me.v.entries || []).filter(function (e) { return e.kind !== 'guest' && (me.pick ? me.pick[e.pwd_id] === true : e.kind === 'house'); }).map(function (e) { return Number(e.pwd_id); });
      me.busy = true; lcDraw();
      run('staff_door_lock_house_v1', { p_house: ids, p_add: false }).then(function (r) { var d = r && r.data; me.busy = false; me.note = d && d.ok ? 'House codes saved.' : d && d.reason === 'is_guest' ? 'One of those is a guest\u2019s code.' : 'Not saved. Try again.'; if (d && d.ok) { me.v = d; me.pick = null; C = {}; } lcDraw(); });
    }
  }
  // a Needs you row's own button (it sits outside the card)
  function onRowClick(ev) { var t = ev && ev.target && ev.target.closest ? ev.target.closest('[data-dcl="check"]') : null; if (!t || LC || !mgr()) return; run('staff_door_code_check_v1', {}).then(function (r) { var d = r && r.data; toast(d && d.ok && d.checking ? 'Checking the lock. The rows follow in a minute.' : d && d.reason === 'rate_limited' ? 'Checked a moment ago. Try again in 2 minutes.' : 'Could not ask the lock. Try again.'); setTimeout(function () { LS.at = 0; fresh(); redraw(); }, 30000); }); }
  function removeHtml(uid, who) { return answerHtml(uid, 'missing', { first: who }, true); } // kept for app.js on an older build
  function after(uid) { need(uid, true); missNeed(true); }
  function remove(uid) {
    if (BUSY[uid]) return; BUSY[uid] = true; ER[uid] = ''; redraw();
    run('staff_door_code_remove_v1', { p_stay_uid: uid }).then(function (r) {
      BUSY[uid] = false; var d = r && r.data;
      if (d && d.ok === true) { RM[uid] = false; toast(d.lock_delete ? 'Door code removed. It comes off the lock within 5 minutes.' : d.on_lock ? 'Removed in the app. Delete it in the TTLock app too.' : 'Door code removed.'); vibe(); }
      else if (d && d.reason === 'not_missing') { RM[uid] = false; toast('Nothing waits for an answer any more. The code stays.'); }
      else if (d && (d.reason === 'no_code' || d.reason === 'stay_not_found')) { RM[uid] = false; toast('That code is already removed.'); }
      else ER[uid] = d && d.reason === 'not_authorized' ? 'Your account cannot remove door codes.' : 'Not removed. Try again.';
      if (!ER[uid]) after(uid);
      redraw();
    });
  }
  function keepCode(uid) {
    if (BUSY[uid]) return; BUSY[uid] = true; ER[uid] = ''; redraw();
    run('staff_door_code_keep_v1', { p_stay_uid: uid }).then(function (r) {
      BUSY[uid] = false; var d = r && r.data;
      // a missing booking's code also held at check-out (a use in the last hour) ends at its held end, not at check-out (review fix)
      if (d && d.ok === true) { toast(d.checkout && d.checkout.held_to ? 'Door code kept until ' + when(d.checkout.held_to) + '.' : 'Door code kept. It ends at check-out.'); vibe(); }
      else if (d && d.reason === 'not_missing') toast('Nothing waits for an answer any more. The code stays.');
      else if (d && (d.reason === 'no_code' || d.reason === 'stay_not_found')) toast('That code is already removed.');
      else ER[uid] = d && d.reason === 'not_authorized' ? 'Your account cannot answer for door codes.' : 'Not saved. Try again.';
      if (!ER[uid]) after(uid);
      redraw();
    });
  }
  function holdAnswer(uid, apply) {
    if (BUSY[uid]) return; BUSY[uid] = true; ER[uid] = ''; redraw();
    run('staff_door_code_hold_answer_v1', { p_stay_uid: uid, p_apply: !!apply }).then(function (r) {
      BUSY[uid] = false; var d = r && r.data;
      if (d && d.ok === true) { AP[uid] = false; keep(uid, r); toast(apply ? 'Change applied to the door code.' : 'Door code kept as it was.'); vibe(); missNeed(true); }
      else if (d && d.reason === 'no_hold') { AP[uid] = false; toast('Nothing waits for an answer any more.'); after(uid); }
      else ER[uid] = d && d.reason === 'not_authorized' ? 'Your account cannot answer for door codes.' : 'Not saved. Try again.';
      redraw();
    });
  }
  // ---- late check-out on the Door code card (mock 2 c): one tap moves the check-out and the code together (staff_door_code_late_v1, booking_times_set_v1)
  function lateShow(L) {
    if (!L || !Array.isArray(L.options) || !L.options.length) return false;
    return L.options.some(function (o) { return o && o.ok; }) || L.options.every(function (o) { return o && (o.why === 'next_guest' || o.why === 'too_late'); });
  }
  function lateHtml(uid, d, s) {
    var L = d && d.late; if (!lateShow(L)) return ''; var u = esc(uid), b = BUSY[uid], hf = O && O.house ? O.house() || {} : {};
    var more = LT[uid] || L.lock_behind || (hh24(s && s.checkout_time) && hh24(hf.checkout_time) && hh24(s.checkout_time) > hh24(hf.checkout_time));
    var btn = function (o) { return '<button class="btn btn-secondary" type="button" data-dc="late" data-dcu="' + u + '" data-dch-h="' + o.hours + '"' + (b || !o.ok ? ' disabled' : '') + ' aria-label="' + esc('Late check-out, ' + o.hours + (o.hours === 1 ? ' hour' : ' hours') + (more ? ' more' : '') + (o.ok ? '' : ', not possible')) + '">' + icon('plus') + '<span class="num">' + o.hours + '\u00a0h' + (more ? ' more' : '') + '</span></button>'; };
    return '<section class="DC_late" aria-label="Late check-out"><p class="DC_lr"><span class="DC_lk">' + icon('clock') + '<span>Check-out</span></span><b class="num">' + esc(nb(at(L.checkout_at))) + '</b></p>' +
      (L.lock_behind ? '<p class="DC_warn DC_warnb" role="status">' + icon('alert') + '<span>' + esc(nb('Late check-out saved. The lock still ends the code at ' + timeOnly(L.lock_end_was) + ': extend it in the TTLock app. We remind you every hour until the lock has it.')) + '</span></p>' : '') +
      '<div class="DC_two">' + L.options.map(btn).join('') + '</div>' +
      (L.lock_behind ? '' : '<p class="help DC_lh">Late check-out: one tap moves the check-out and the door code together. Also up to 12 hours after check-out. +2\u00a0h is off when the next guest arrives before it.</p>') + err(uid) + '</section>';
  }
  function late(uid, h) {
    if (BUSY[uid] || (h !== 1 && h !== 2)) return; BUSY[uid] = true; ER[uid] = ''; redraw();
    run('staff_door_code_late_v1', { p_stay_uid: uid, p_hours: h }).then(function (r) {
      BUSY[uid] = false; var d = r && r.data;
      if (d && d.ok === true) { keep(uid, r); LT[uid] = true; toast('Check-out moved to ' + hm(d.saved_to) + '. The door code follows.'); vibe(); }
      else ER[uid] = d && d.reason === 'next_guest' ? 'The next guest arrives before that.' : d && d.reason === 'too_late' ? 'That is too late in the day.' : d && d.reason === 'ended' ? 'More than 12 hours after check-out.'
        : d && (d.reason === 'missing' || d.reason === 'held') ? 'Answer the question on this code first.' : d && d.reason === 'not_authorized' ? 'Your account cannot change the check-out.' : 'Not saved. Try again.';
      redraw();
    });
  }

  // ---- 3.11.15 the card with the lock's own word (owner, admin). One state line, "checked <time>" and the use line; the one next step; More.
  var CK = {}, PL = {}, LKS = false; // LKS: this server reads the lock's own list (the switch's words say so)
  // a card whose last read is over an hour old asks for one read by itself (once a card open; the server limits wakes too)
  function autoCheck(uid, d) { var L = lk(d); if (!L || checking(d) || !stale(L) || CK[uid]) return; CK[uid] = Date.now(); check(uid, true); }
  // while the lock is being checked: read the card again every 5 seconds, up to a minute
  function pollLock(uid, d) {
    if (!checking(d)) { PL[uid] = 0; return; } if (PL[uid] && PL[uid].t) return; var p = PL[uid] || { n: 0 }; if (p.n >= 12) return;
    p.t = setTimeout(function () { p.t = null; p.n++; need(uid, true); }, 5000); PL[uid] = p;
  }
  function stateHtml(d, who) {
    var L = lk(d), ln = lockLine(d, who), ck = checking(d), slow = ck && PL[uid0(d)] && PL[uid0(d)].n >= 12;
    var w = ck ? (slow ? 'Still checking the lock. It reads again within the hour.' : 'Checking the lock\u2026') : ln.word, tone = ck ? 'todo' : ln.tone;
    var meta = [checkedWords(L), d.code && !ck ? useWords(L) : ''].filter(Boolean).join(' \u00b7 ');
    return '<div class="DC_state DC_s' + tone + '"' + (ck ? ' aria-busy="true"' : '') + ' role="status"><p class="DC_sl1">' + icon(ck ? 'clock' : ln.ic) + '<span>' + esc(nb(w)) + '</span></p>' +
      (ln.sub && !ck ? '<p class="DC_ssub">' + esc(nb(ln.sub)) + '</p>' : '') + (ln.note && !ck ? '<p class="DC_snote">' + esc(ln.note) + '</p>' : '') + (meta ? '<p class="DC_smeta num">' + esc(nb(meta)) + '</p>' : '') + '</div>';
  }
  function uid0(d) { return d && d._uid || ''; }
  function checkBtn(uid, d, cls) { var ck = checking(d); return '<button class="btn ' + (cls || 'btn-secondary') + ' btn-block" type="button" data-dc="check" data-dcu="' + esc(uid) + '"' + (ck || BUSY[uid] ? ' disabled' : '') + '>' + icon('refresh') + (ck ? 'Checking the lock\u2026' : 'Check the lock') + '</button>'; }
  function askHtml(uid, pwd, who) {
    var u = esc(uid), b = BUSY[uid];
    return '<div class="DC_next DC_ask"><div class="DC_two"><button class="btn btn-primary" type="button" data-dc="link" data-dcu="' + u + '" data-dcp="' + esc(pwd) + '"' + (b ? ' disabled' : '') + '>' + icon('check') + 'Yes, ' + esc(poss(who)) + '</button>' +
      '<button class="btn btn-secondary" type="button" data-dc="house" data-dcu="' + u + '" data-dcp="' + esc(pwd) + '"' + (b ? ' disabled' : '') + '>' + icon('house') + 'It\u2019s a house code</button></div>' +
      '<p class="help">Asked once. After the house list is ticked in Lock codes, no more questions.</p>' + err(uid) + '</div>';
  }
  function lockCard(uid, d, s) {
    var L = lk(d), u = esc(uid), b = BUSY[uid], who = L.first || s.first || 'the guest', h, next = '', more = '', tw = typedWords(d), ck = checking(d), S = d.send || {};
    d._uid = uid; LKS = true; autoCheck(uid, d); pollLock(uid, d);
    var twH = tw ? '<p class="DC_err" role="alert">' + icon('alert') + '<span>' + esc(tw) + '</span></p>' : '';
    var listLink = '<a class="rowi" href="#doorcode/lock-codes"><span class="mid"><span class="t">Lock codes</span><span class="s">The lock\u2019s list and the house codes</span></span><span class="chev">' + icon('chev') + '</span></a>';
    var form = function (ph) { return '<div class="DC_form">' + field(uid, ph) + '<button class="btn btn-primary" type="button" data-dc="save" data-dcu="' + u + '"' + (b || ck ? ' disabled' : '') + '>Save</button>' + err(uid) + '</div><p class="help">The app checks the lock for these digits before it saves them.</p>'; };
    if (!d.code) {
      var arr = d.required !== false ? cap(who) + ' arrives ' + wday(s.checkin_date) + (inAt(s.checkin_time) ? ', ' + inAt(s.checkin_time) : '') : cap(who) + ' is already checked in';
      h = '<div class="DC_head">' + (d.required !== false ? '<span class="DC_pill DC_pneed">Needed</span>' : '<span class="DC_pill DC_pgone">No code</span>') + '<span class="DC_arr">' + esc(arr) + '</span></div>' + stateHtml(d, s.first);
      if (L.state === 'suggested_link' && L.suggestion) next = '<div class="DC_next"><button class="btn btn-primary btn-block" type="button" data-dc="link" data-dcu="' + u + '" data-dcp="' + esc(L.suggestion.pwd_id) + '"' + (b ? ' disabled' : '') + '>' + icon('lock') + (b ? 'Linking\u2026' : 'Link') + '</button><p class="help">One tap ties this lock code to ' + esc(who) + '. Nothing changes on the lock.</p>' + err(uid) + '</div>';
      else if (L.state === 'ask' && L.ask) next = askHtml(uid, L.ask.pwd_id, who);
      else if (L.state === 'suggested' && L.proposed) next = '<div class="DC_next"><button class="btn btn-primary btn-block" type="button" data-dc="use" data-dcu="' + u + '"' + (b || ck ? ' disabled' : '') + '>' + esc(b ? 'Checking\u2026' : 'Use ' + L.proposed) + '</button><p class="help DC_why">' + esc(d.proposed_from === 'phone' ? 'Last 4 of the guest\u2019s phone. Then add it in the TTLock app.' : 'A new random code. Then add it in the TTLock app.') + '</p>' + (TY[uid] ? '' : err(uid)) + '</div>';
      more = fold('dctype', 'Type the code the lock has', '', form('4 digits')) + fold('dcmore', 'More about this code', '', checkBtn(uid, d, 'btn-ghost') + listLink + featureHtml(uid, true));
      return '<h3 class="LC_lbl">Door code</h3><div class="card glass DC_card DC_lkc' + (d.required !== false ? ' DC_needc' : '') + '" id="DC_card" data-dcu="' + u + '" data-dcs="' + esc(L.state) + '">' + h + twH + next + more + '</div>';
    }
    h = '<div class="DC_head"><span class="DC_pill num' + (lkOn(L) || L.state === 'still_open' ? '' : ' DC_pmute') + '" aria-label="' + esc('Door code ' + String(d.code).split('').join(' ')) + '">' + esc(d.code) + '</span></div>' + stateHtml(d, s.first);
    if (ED[uid]) {
      next = '<div class="DC_next DC_form">' + field(uid, '4 digits') + '<div class="DC_two"><button class="btn btn-primary" type="button" data-dc="save" data-dcu="' + u + '"' + (b ? ' disabled' : '') + '>' + (b ? 'Checking\u2026' : 'Save') + '</button><button class="btn btn-ghost" type="button" data-dc="cancel" data-dcu="' + u + '">Cancel</button></div>' + err(uid) + '</div>';
      return '<h3 class="LC_lbl">Door code</h3><div class="card glass DC_card DC_lkcc" id="DC_card" data-dcu="' + u + '" data-dcs="' + esc(L.state) + '">' + h + next + '</div>';
    }
    h += startHtml(uid, d) + lateHtml(uid, d, s);
    var auto = d.source === 'direct' && d.auto_send_direct === true;
    if (L.state === 'ask' && L.ask) next = askHtml(uid, L.ask.pwd_id, who);
    else if (L.state === 'differs_sent' && L.pwd_id) next = '<div class="DC_next"><button class="btn btn-primary btn-block" type="button" data-dc="link" data-dcu="' + u + '" data-dcp="' + esc(L.pwd_id) + '"' + (b ? ' disabled' : '') + '>' + icon('lock') + 'Use the lock\u2019s code</button><p class="help">The guest then needs the lock\u2019s code: Sent goes back off.</p>' + err(uid) + '</div>';
    else if (lkOn(L) && S.due && !d.sent_at && !auto) {
      if (S.on_lock === false && !ck) next = '<div class="DC_next"><p class="help">Not sent yet: the lock\u2019s times don\u2019t cover check-in. Change them in the TTLock app, then check the lock.</p>' + checkBtn(uid, d) + err(uid) + '</div>';
      else if (S.can && !ck) { next = '<div class="DC_next"><p class="DC_nt">' + icon('send') + '<span>Send it to the guest</span></p>' + sendBlock(uid, d, s) + err(uid) + '</div>'; more = fold('dcmsg', 'See the message', '', msgHtml(uid, Object.assign({ code: d.code }, s))); }
      else next = '<div class="DC_next"><p class="DC_nt">' + icon('send') + '<span>Send it to the guest</span></p>' + checkBtn(uid, d, 'btn-primary') + '<p class="help">Sent only from a check under an hour old.</p>' + err(uid) + '</div>';
    } else if (S.using && !d.sent_at) next = '<p class="DC_using">' + icon('check') + '<span>Guest is using it</span></p>';
    else if (!lkOn(L) && L.state !== 'suggested') next = '<div class="DC_next">' + checkBtn(uid, d) + err(uid) + '</div>';
    else if (L.state === 'suggested') next = '<div class="DC_next"><p class="help">Add ' + esc(d.code) + ' in the TTLock app; the app will pick it up. Or change it to the code the lock has.</p>' + checkBtn(uid, d) + '</div>';
    var inner = (d.sent_at ? sw(uid, true, 'Sent to the guest') : '') +
      '<button class="rowi" type="button" data-dc="change" data-dcu="' + u + '"><span class="mid"><span class="t">Change the code</span><span class="s">Type the code the lock has</span></span><span class="chev">' + icon('chev') + '</span></button>' +
      (lkOn(L) || ck ? '<button class="rowi" type="button" data-dc="check" data-dcu="' + u + '"' + (ck ? ' disabled' : '') + '><span class="mid"><span class="t">Check the lock</span><span class="s num">' + esc(nb(checkedWords(L) || 'Not read yet')) + '</span></span><span class="chev">' + icon('refresh') + '</span></button>' : '') +
      (lkOn(L) ? '<button class="rowi" type="button" data-dc="test" data-dcu="' + u + '"><span class="mid"><span class="t">Test on the keypad</span><span class="s">Optional. A real use counts as proof too.</span></span><span class="chev">' + icon('chev') + '</span></button>' : '') +
      '<a class="rowi" href="#doorcode/' + esc(encodeURIComponent(uid)) + '"><span class="mid"><span class="t">Door code history</span>' + (entries(d) ? '<span class="s num">' + esc(entries(d)) + '</span>' : '') + '</span><span class="chev">' + icon('chev') + '</span></a>' +
      listLink + featureHtml(uid, true);
    more += fold('dcmore', 'More about this code', nb(works(d)), inner);
    var warm = L.state === 'still_open' ? ' DC_badc' : L.state === 'differs_sent' || L.state === 'unclear' || L.state === 'ask' ? ' DC_needc' : '';
    return '<h3 class="LC_lbl">Door code</h3><div class="card glass DC_card DC_lkc' + warm + '" id="DC_card" data-dcu="' + u + '" data-dcs="' + esc(L.state) + '">' + h + twH + next + more + '</div>';
  }
  function offHtml(uid) { return '<h3 class="LC_lbl">Door code</h3><div class="card glass DC_card DC_offc" id="DC_card" data-dcu="' + esc(uid) + '">' + featureHtml(uid, false) + '</div>'; }
  function cardHtml(uid, s) {
    if (!uid || !mgr()) return null; need(uid); var c = get(uid);
    if (!c || (c.busy && !c.d && !c.err)) return '<h3 class="LC_lbl">Door code</h3><div class="card glass DC_card DC_load" aria-busy="true"><div class="skel" style="height:64px"></div></div>';
    if (c.absent) return null; if (c.off) return offHtml(uid);
    if (c.err && !c.d) return '<h3 class="LC_lbl">Door code</h3><div class="card glass DC_card"><p class="DC_err" role="alert">' + icon('alert') + '<span>Could not load the door code.</span></p><button class="LC_link" type="button" data-dc="retry" data-dcu="' + esc(uid) + '">Try again</button></div>';
    var d = c.d, st = step(d), b = BUSY[uid], h = '', next = '', more = '', u = esc(uid);
    s = s || {};
    var Q = question(d); if (Q) return confirmCard(uid, d, Q, s); // a missing booking, a check-out held for a recent use, a held change: the confirm card
    if (lk(d)) return lockCard(uid, d, s); // 3.11.15: the lock's own word
    if (!d.code && d.required === false) { // already checked in: no Needed pill, no Use; a code can still be typed by hand
      h = '<div class="DC_head"><span class="DC_pill DC_pgone">No code</span><span class="DC_arr">' + esc((s.first || 'The guest') + ' is already checked in') + '</span></div>';
      more = fold('dctype', 'Type a code', '', '<div class="DC_form">' + field(uid, '4 digits') + '<button class="btn btn-primary" type="button" data-dc="save" data-dcu="' + u + '"' + (b ? ' disabled' : '') + '>Save</button>' + err(uid) + '</div>');
      more += fold('dcmore', 'More about this code', '', featureHtml(uid, true));
      return '<h3 class="LC_lbl">Door code</h3><div class="card glass DC_card" id="DC_card" data-dcu="' + u + '">' + h + more + '</div>';
    }
    if (st === 'set') {
      h = '<div class="DC_head"><span class="DC_pill DC_pneed">Needed</span><span class="DC_arr">' + esc((s.first || 'The guest') + ' arrives ' + wday(s.checkin_date) + (inAt(s.checkin_time) ? ', ' + inAt(s.checkin_time) : '')) + '</span></div>';
      next = d.proposed ? '<div class="DC_next"><button class="btn btn-primary btn-block" type="button" data-dc="use" data-dcu="' + u + '"' + (b ? ' disabled' : '') + '>' + esc(b ? 'Saving\u2026' : 'Use ' + d.proposed) + '</button>' +
        '<p class="help DC_why">' + esc(d.proposed_from === 'phone' ? 'Last 4 of the guest\u2019s phone' : 'A new random code') + '</p>' + (TY[uid] ? '' : err(uid)) + '</div>' : '';
      more = fold('dctype', 'Type another code', '', '<div class="DC_form">' + field(uid, '4 digits') + '<button class="btn btn-primary" type="button" data-dc="save" data-dcu="' + u + '"' + (b ? ' disabled' : '') + '>Save</button>' + (TY[uid] || !d.proposed ? err(uid) : '') + '</div>');
      more += fold('dcmore', 'More about this code', nb(works(d)), featureHtml(uid, true));
      return '<h3 class="LC_lbl">Door code</h3><div class="card glass DC_card' + (d.required !== false ? ' DC_needc' : '') + '" id="DC_card" data-dcu="' + u + '">' + h + next + more + '</div>';
    }
    h = '<div class="DC_head"><span class="DC_pill num" aria-label="' + esc('Door code ' + String(d.code).split('').join(' ')) + '">' + esc(d.code) + '</span><span class="DC_marks">' + marks(d).map(mk).join('') + '</span>' +
      (clash(d) ? '<p class="DC_clash" role="status">' + icon('info') + '<span>' + esc(clash(d)) + '</span></p>' : '') + '</div>';
    if (ED[uid]) { // change the code in place: the form takes the next step's place, everything else waits
      next = '<div class="DC_next DC_form">' + field(uid, '4 digits') + '<div class="DC_two"><button class="btn btn-primary" type="button" data-dc="save" data-dcu="' + u + '"' + (b ? ' disabled' : '') + '>' + (b ? 'Saving\u2026' : 'Save') + '</button><button class="btn btn-ghost" type="button" data-dc="cancel" data-dcu="' + u + '">Cancel</button></div>' +
        (d.kind === 'custom' && d.proposed ? '<button class="LC_link" type="button" data-dc="use" data-dcu="' + u + '">' + esc('Use ' + d.proposed + ' again') + '</button>' : '') + err(uid) + '</div>';
      return '<h3 class="LC_lbl">Door code</h3><div class="card glass DC_card" id="DC_card" data-dcu="' + u + '">' + h + next + '</div>';
    }
    h += startHtml(uid, d) + lateHtml(uid, d, s);
    if (st === 'wait') {
      // not on the lock: nothing to send yet (no Copy message, no Sent switch), so a guest never gets a code the lock does not have
      next = '<div class="DC_next DC_wait"><span class="DC_wt"><b>' + icon('clock') + '<span>' + esc(lockWord(d)) + '</span></b><span>' + esc(d.lock_writes === false ? 'The code is not on the lock yet' : 'Trying again every 15 minutes') + '</span></span></div>';
    } else if (st === 'send') {
      next = '<div class="DC_next"><p class="DC_nt">' + icon('send') + '<span>Send it to the guest</span></p>' + sendBlock(uid, d, s) + err(uid) + '</div>';
      more = fold('dcmsg', 'See the message', '', msgHtml(uid, Object.assign({ code: d.code }, s)));
    }
    var inner = (d.sent_at ? sw(uid, true, 'Sent to the guest') : '') +
      '<button class="rowi" type="button" data-dc="change" data-dcu="' + u + '"><span class="mid"><span class="t">Change the code</span></span><span class="chev">' + icon('chev') + '</span></button>' +
      '<a class="rowi" href="#doorcode/' + esc(encodeURIComponent(uid)) + '"><span class="mid"><span class="t">Door code history</span>' + (entries(d) ? '<span class="s num">' + esc(entries(d)) + '</span>' : '') + '</span><span class="chev">' + icon('chev') + '</span></a>' +
      featureHtml(uid, true);
    more += fold('dcmore', 'More about this code', nb(works(d) + (d.late && d.late.lock_behind && d.late.lock_end_was ? ' (the lock: ' + timeOnly(d.late.lock_end_was) + ')' : '')), inner);
    return '<h3 class="LC_lbl">Door code</h3><div class="card glass DC_card" id="DC_card" data-dcu="' + u + '">' + h + next + more + '</div>';
  }

  // ---- Message 3, filled. The template is the server's own (Templates: the one that holds {door_pin}); the house details are read like Templates reads them.
  var HD = ['wifi_ssid', 'wifi_password', 'onground_phone', 'house_address'];
  function loadMsg() {
    if (MSG.p) return MSG.p;
    if (O && O.demo) { MSG.tpl = { body: 'Hi {first_name}! Welcome to the demo house.\n\nSmart Lock PIN: {door_pin}\nCheck-in {checkin_date}, from {checkin_time}.\nThe code works until check-out, {checkout_date} at {checkout_time}.\nWi-Fi: {wifi_name} \u00b7 {wifi_password}\nGuide: {guide_link}' }; MSG.house = { wifi_name: 'Demo-WiFi', wifi_password: 'demo-pass-0000' }; return (MSG.p = Promise.resolve()); }
    var pid = O && O.propertyId ? O.propertyId() : null;
    var a = run('list_reply_templates_v1', { p_property_id: pid || null, p_platform: 'airbnb' }).then(function (r) {
      var rows = r && !r.error && Array.isArray(r.data) ? r.data : null; if (!rows) { MSG.p = null; return; }
      MSG.tpl = rows.filter(function (x) { return x && typeof x.body === 'string' && (x.airbnb_key === 'door_code' || /\{door_pin\}/.test(x.body)); })[0] || false;
    });
    var b = new Promise(function (res) {
      var h = {}; try { var q = O.from ? O.from('app_settings') : null; if (!q) return res(h);
        Promise.resolve(q.select('key,value').in('key', HD)).then(function (r) { (r && Array.isArray(r.data) ? r.data : []).forEach(function (x) { if (x && typeof x.value === 'string' && x.value.trim()) h[x.key === 'wifi_ssid' ? 'wifi_name' : x.key === 'onground_phone' ? 'onground_contact' : x.key === 'house_address' ? 'address' : x.key] = x.value.trim(); }); res(h); }, function () { res(h); });
      } catch (e) { res(h); }
    }).then(function (h) { MSG.house = h; });
    return (MSG.p = Promise.all([a, b]).then(function () { redraw(); }));
  }
  function message(uid, s) {
    if (MSG.tpl === null || MSG.house === null) { loadMsg(); return { wait: true }; }
    if (!MSG.tpl) return { none: true };
    var v = {}, k, hf = O && O.house ? O.house() || {} : {}; for (k in hf) v[k] = hf[k]; for (k in MSG.house) v[k] = MSG.house[k];
    var d = data(uid); if (d && d.valid_to) v.checkout_time = timeOnly(d.valid_to); // the code's own end = the stay's check-out (a late check-out too), not the house time
    if (hm(s.checkin_time)) v.checkin_time = hm(s.checkin_time); // the stay's own check-in time, not the house time (the code works from then at the latest)
    v.first_name = s.first; v.door_pin = s.code; if (s.checkin_date) v.checkin_date = day(s.checkin_date) + ' ' + s.checkin_date.slice(0, 4); if (s.checkout_date) v.checkout_date = day(s.checkout_date) + ' ' + s.checkout_date.slice(0, 4);
    return fill(MSG.tpl.body, v);
  }

  // ---- the cleaner's door step (Get ready, check-in day only). n: the next stay { uid, checkin_date }. null = nothing to show.
  function cleanerStep(n) {
    if (!cleaner() || !n || !n.uid || !n.checkin_date || n.checkin_date < today()) return null; need(n.uid); var c = get(n.uid), d = c && c.d; if (!d) return null;
    if (n.checkin_date !== today() && d.test_day !== true) return null; // before the check-in day only once the unit is marked ready (the server's test_day)
    var u = esc(n.uid), t = d.test, b = BUSY[n.uid], h;
    if (t === 'ready') h = '<div class="DC_step"><span class="DC_st"><b>Test the door code</b><span>Optional</span></span><button class="btn btn-primary DC_tbtn" type="button" data-dc="test" data-dcu="' + u + '"' + (b ? ' disabled' : '') + '>' + (b ? 'Wait\u2026' : 'Test') + '</button></div>';
    else if (t === 'opening' && d.code) {
      h = '<div class="DC_step DC_stw"><div class="DC_digits num" role="img" aria-label="' + esc('Door code ' + String(d.code).split('').join(' ')) + '">' + String(d.code).split('').map(function (x) { return '<b>' + esc(x) + '</b>'; }).join('') + '</div>' +
        '<p class="DC_st"><b>Opening the code for your test</b><span>The lock gets it within about 5 minutes. Wait for \u201cEnter it on the keypad\u201d.</span></p></div>';
    } else if (t === 'waiting' && d.code) {
      var left = d.test_started_at ? Math.max(1, Math.ceil((Date.parse(d.test_started_at) + 300000 - Date.now()) / 60000)) : 5;
      h = '<div class="DC_step DC_stw"><div class="DC_digits num" role="img" aria-label="' + esc('Door code ' + String(d.code).split('').join(' ')) + '">' + String(d.code).split('').map(function (x) { return '<b>' + esc(x) + '</b>'; }).join('') + '</div>' +
        '<p class="DC_st"><b>Enter it on the keypad</b></p><p class="help num">' + esc('About ' + left + (left === 1 ? ' minute' : ' minutes') + ' left') + '</p></div>';
    } else if (t === 'tested') h = '<p class="V7_rdone S7_rdone DC_done" role="status">' + icon('check') + '<span>' + esc('Door code tested' + (d.tested_at ? ' \u00b7 ' + timeOnly(d.tested_at) : '')) + '</span></p>';
    else if (t === 'failed') h = '<div class="DC_step DC_stf"><span class="DC_st"><b>No signal from the lock yet</b><span>Admin knows</span></span><button class="btn btn-ghost DC_tbtn" type="button" data-dc="test" data-dcu="' + u + '"' + (b ? ' disabled' : '') + '>Try again</button></div>';
    else return null;
    // 3.11.15: the keypad test is optional (a read of the lock and a real use are the proof): no "Test code" chip
    return { html: '<div class="TC_prep S7_list DC_s7" role="group" aria-label="Door"><p class="S7_glab">Door</p>' + h + '</div>', chip: '', t: t };
  }

  // ---- "Did the door code open the door?" (R2, 26 Dec): on the room-ready card. The server says whether to ask; the lock's own record (proof_at) wins over an answer.
  var Q = {}, LATER = {};
  function askRun(uid, said) {
    var c = Q[uid] || {}; Q[uid] = { at: c.at || 0, d: c.d, busy: true };
    run('staff_door_code_tested_said_v1', said ? { p_stay_uid: uid, p_said: said } : { p_stay_uid: uid }).then(function (r) {
      var d = r && r.data, ok = !!(d && d.ok === true), was = JSON.stringify(c.d || null);
      Q[uid] = { at: Date.now(), d: ok ? d : !said && d && d.ok === false ? null : c.d, err: !!said && !ok };
      if (said) { if (ok) vibe(); redraw(); } else if (JSON.stringify(Q[uid].d || null) !== was) redraw();
    });
  }
  function askWhen(iso) { var ms = Date.parse(iso); return !isFinite(ms) ? '' : new Date(ms + 8 * 3600000).toISOString().slice(0, 10) === today() ? timeOnly(iso) : atShort(iso); } // the date only for another day
  function askLine(text) { return '<p class="V7_rdone S7_rdone DC_done" role="status">' + icon('check') + '<span>' + esc(text) + '</span></p>'; }
  // n: { uid, first }. who: { admin: the admin's first name, tell: show the Tell button }. '' = nothing to show.
  function ask(n, who) {
    if (!O || !n || !n.uid || (!mgr() && !cleaner())) return '';
    var uid = n.uid, c = Q[uid]; if (!c || (!c.busy && Date.now() - c.at >= FRESH)) { askRun(uid); c = Q[uid]; }
    var d = c && c.d; if (!d) return '';
    var u = esc(uid), dis = c.busy ? ' disabled' : '', admin = (who && who.admin) || 'Admin', h;
    var btn = function (act, ic, t) { return '<button class="btn btn-secondary" type="button" data-dc="' + act + '" data-dcu="' + u + '"' + dis + '>' + icon(ic) + t + '</button>'; };
    var link = function (act, t) { return '<button class="LC_link" type="button" data-dc="' + act + '" data-dcu="' + u + '">' + t + '</button>'; };
    if (!d.has_code) h = '<p class="S7_sub">No door code in the app yet. Tell admin.</p>';
    else if (d.proof_at) h = askLine('Door code tested \u00b7 ' + askWhen(d.proof_at));
    else if (d.said === 'yes') h = askLine((d.by || 'Someone') + ' said it opened \u00b7 ' + askWhen(d.said_at));
    else if (d.said === 'no') h = '<div class="DC_askno" role="status"><p class="S7_glab">' + esc(admin + ' must check the code') + '</p><p class="S7_sub">' + esc('If ' + (n.first || 'the guest') + ' is at the door, use the Backup key.') + '</p>' +
      (who && who.tell ? '<button class="btn btn-secondary btn-block" type="button" data-act="contact-open">' + icon('chat') + esc('Tell ' + admin) + '</button>' : '') + '</div>';
    else if (!d.started) h = '<p class="S7_sub num">' + esc('You can test the door code from ' + askWhen(d.from)) + '</p>';
    else if (LATER[uid]) h = link('ask-now', 'Door code not tested. Answer now');
    else h = '<p class="S7_glab">Did the door code open the door?</p><div class="DC_two">' + btn('said-yes', 'check', 'Yes') + btn('said-no', 'x', 'No') + '</div>' + link('ask-later', 'I did not try it yet');
    return '<div class="DC_askbox" role="group" aria-label="Door code check">' + h + (c.err ? '<p class="DC_err" role="alert">' + icon('alert') + '<span>Not saved. Try again.</span></p>' : '') + '</div>';
  }

  // ---- taps
  function set(uid, code) {
    if (BUSY[uid]) return; BUSY[uid] = true; ER[uid] = ''; redraw();
    var v2 = !!lk(data(uid)); // 3.11.15: checked against the lock before anything is saved
    run(v2 ? 'staff_door_code_set_v2' : 'staff_door_code_set_v1', { p_stay_uid: uid, p_code: code == null ? null : code }).then(function (r) {
      BUSY[uid] = false; var d = r && r.data;
      if (d && d.ok === true && v2) { keep(uid, r); ED[uid] = false; TY[uid] = ''; PL[uid] = 0; CK[uid] = Date.now(); vibe(); }
      else if (d && d.ok === true) { keep(uid, r); ED[uid] = false; TY[uid] = ''; toast('Door code saved'); vibe(); }
      else ER[uid] = why(d && d.reason, code);
      redraw();
    });
  }
  function sent(uid, on) {
    if (BUSY[uid]) return; BUSY[uid] = true; ER[uid] = ''; redraw();
    run('staff_door_code_sent_v1', { p_stay_uid: uid, p_sent: !!on }).then(function (r) {
      BUSY[uid] = false; var d = r && r.data; if (d && d.ok === true) { need(uid, true); keep(uid, r); vibe(); }
      else if (d && d.reason === 'stale') { ER[uid] = 'The last check is over an hour old. Checking the lock first.'; check(uid, true); }
      else ER[uid] = d && d.reason === 'no_code' ? 'Set the code first.' : d && d.reason === 'not_on_lock' ? 'Not in the lock’s list. Add it in the TTLock app first.' : 'Not saved. Try again.'; redraw();
    });
  }
  function test(uid) {
    if (BUSY[uid]) return; BUSY[uid] = true; redraw();
    run('staff_door_code_test_v1', { p_stay_uid: uid }).then(function (r) {
      BUSY[uid] = false; var d = r && r.data; if (d && d.ok === true) { keep(uid, r); poll(); } else toast(d && d.reason === 'not_on_lock' ? 'The code is not on the lock yet. Admin knows.' : d && d.reason === 'earlier_guest' ? 'The earlier guest has not checked out yet. Test after they leave.' : 'Could not start the test. Try again.'); redraw();
    });
  }

  // 3.11.15: "Check the lock" (one wake per 2 minutes, 40 a day, the server's limit); quiet = the card's own check of an old read
  function check(uid, quiet) {
    run('staff_door_code_check_v1', { p_stay_uid: uid }).then(function (r) {
      var d = r && r.data;
      if (d && d.ok === true && d.checking) { PL[uid] = 0; need(uid, true); return; }
      if (!quiet) toast(d && d.reason === 'rate_limited' ? 'Checked a moment ago. Try again in 2 minutes.' : d && d.reason === 'daily_limit' ? 'Enough checks for today. The lock is read every hour anyway.' : 'Could not ask the lock. Try again.');
    });
  }
  function link(uid, pwd) {
    if (BUSY[uid] || !pwd) return; BUSY[uid] = true; ER[uid] = ''; redraw();
    run('staff_door_lock_link_v1', { p_stay_uid: uid, p_pwd_id: Number(pwd) }).then(function (r) {
      BUSY[uid] = false; var d = r && r.data;
      if (d && d.ok === true) { keep(uid, r); PL[uid] = 0; toast(d.linking ? 'Linking. The app reads the lock now.' : 'Linked to the lock code.'); vibe(); LS.at = 0; }
      else ER[uid] = d && d.reason === 'house' ? 'That\u2019s a house code.' : d && d.reason === 'other_stay' ? 'That lock code is another stay\u2019s.' : d && d.reason === 'not_on_lock' ? 'Not in the lock\u2019s list any more. Check the lock.' : d && d.reason === 'ended' ? 'This stay has ended.' : 'Not linked. Try again.';
      redraw();
    });
  }
  function houseOne(uid, pwd) {
    if (BUSY[uid] || !pwd) return; BUSY[uid] = true; ER[uid] = ''; redraw();
    run('staff_door_lock_house_v1', { p_house: [Number(pwd)], p_add: true }).then(function (r) {
      BUSY[uid] = false; var d = r && r.data;
      if (d && d.ok === true) { toast('Kept as a house code. It is never given to a guest.'); vibe(); need(uid, true); LS.at = 0; } else ER[uid] = 'Not saved. Try again.';
      redraw();
    });
  }
  function allow(uid) {
    if (BUSY[uid]) return; BUSY[uid] = true; ER[uid] = ''; redraw();
    run('staff_door_code_allow_v1', { p_stay_uid: uid }).then(function (r) {
      BUSY[uid] = false; var d = r && r.data;
      if (d && d.ok === true) { keep(uid, r); AL[uid] = false; toast('Check-in allowed. The code starts now.'); vibe(); }
      else if (d && d.reason === 'started') { AL[uid] = false; need(uid, true); toast('The code already works.'); }
      else if (d && d.reason === 'too_early') { AL[uid] = false; need(uid, true); toast('Allow check-in now opens the day before check-in.'); }
      else ER[uid] = d && d.reason === 'no_code' ? 'Set the code first.' : d && d.reason === 'not_authorized' ? 'Your account cannot do this.' : 'Not saved. Try again.';
      redraw();
    });
  }
  function copy(uid) {
    var d = data(uid), s = (H && H[uid]) || {}; if (!d) return;
    var go = function () { var m = message(uid, Object.assign({ code: d.code }, s)); if (m.wait || m.none) { toast(m.none ? 'No door code message in Templates yet.' : 'Try again in a moment.'); return; }
      if (m.missing.length) { toast('The message still needs ' + m.missing.map(function (k) { return FIELD[k] || k; }).join(', ') + '.'); return; }
      Promise.resolve(O && O.copy ? O.copy(m.text) : null).then(function () { toast('Message copied'); vibe(); }, function () { toast('Could not copy. Open See the message.'); }); };
    if (MSG.tpl === null || MSG.house === null) loadMsg().then(go); else go();
  }
  // the feature switch: read the door_codes setting, change only enabled, write it back (the other two switches stay as they are)
  function feature(uid, on) {
    if (FSW) return; var q = function () { return O && O.from ? O.from('app_settings') : null; };
    if (!q()) { toast(O && O.demo ? 'The demo keeps the switch as it is.' : 'That did not save. Try again.'); return; }
    FSW = true; redraw();
    var fail = function () { FSW = false; toast('That did not save. Try again.'); redraw(); };
    try {
      Promise.resolve(q().select('key,value').in('key', ['door_codes'])).then(function (r) {
        if (!r || r.error || !Array.isArray(r.data)) return fail();
        var cur = r.data[0] && r.data[0].value && typeof r.data[0].value === 'object' && !Array.isArray(r.data[0].value) ? r.data[0].value : {}, v = {}, k;
        for (k in cur) v[k] = cur[k]; v.enabled = !!on;
        return Promise.resolve(q().upsert({ key: 'door_codes', value: v, updated_at: new Date().toISOString() }, { onConflict: 'key' })).then(function (w) {
          if (!w || w.error) return fail();
          FSW = false; C = {}; ED = {}; toast(on ? 'Door codes are on.' : 'Door codes are off.'); vibe(); need(uid, true); redraw();
        }, fail);
      }, fail);
    } catch (e) { fail(); }
  }
  function toast(m) { try { if (O && O.toast) O.toast(m); } catch (e) { /* none */ } }
  function vibe() { try { if (O && O.haptic) O.haptic('tap'); } catch (e) { /* none */ } }
  function onClick(ev) {
    var t = ev && ev.target && ev.target.closest ? ev.target.closest('[data-dc]') : null; if (!t) return;
    var a = t.getAttribute('data-dc'), uid = t.getAttribute('data-dcu') || ''; if (!uid) return;
    if (a === 'use') return set(uid, null);
    if (a === 'save') { var v = String(TY[uid] || '').replace(/\s+/g, ''); if (!/^\d{4,9}$/.test(v)) { ER[uid] = why('invalid'); redraw(); return; } return set(uid, v); }
    if (a === 'change') { ED[uid] = true; TY[uid] = ''; ER[uid] = ''; FOCUS = true; redraw(); return; }
    if (a === 'cancel') { ED[uid] = false; TY[uid] = ''; ER[uid] = ''; redraw(); return; }
    if (a === 'sent') return sent(uid, t.getAttribute('aria-checked') !== 'true');
    if (a === 'copy') return copy(uid);
    if (a === 'test') return test(uid);
    if (a === 'said-yes' || a === 'said-no') { if (!(Q[uid] && Q[uid].busy)) { askRun(uid, a.slice(5)); redraw(); } return; }
    if (a === 'ask-later' || a === 'ask-now') { LATER[uid] = a === 'ask-later'; redraw(); return; }
    if (a === 'allow') { var dd = data(uid); if (dd && dd.start && dd.start.other_until) { AL[uid] = true; ER[uid] = ''; redraw(); return; } return allow(uid); }
    if (a === 'allow-yes') return allow(uid);
    if (a === 'allow-no') { AL[uid] = false; ER[uid] = ''; redraw(); return; }
    if (a === 'retry') { need(uid, true); redraw(); }
    if (a === 'keep' && mgr()) return keepCode(uid);
    if (a === 'remove' && mgr()) { RM[uid] = true; ER[uid] = ''; redraw(); return; }
    if (a === 'remove-no') { RM[uid] = false; ER[uid] = ''; redraw(); return; }
    if (a === 'remove-yes' && mgr()) return remove(uid);
    if (a === 'hold-keep' && mgr()) return holdAnswer(uid, false);
    if (a === 'apply' && mgr()) { AP[uid] = true; ER[uid] = ''; redraw(); return; }
    if (a === 'apply-no') { AP[uid] = false; ER[uid] = ''; redraw(); return; }
    if (a === 'apply-yes' && mgr()) return holdAnswer(uid, true);
    if (a === 'see') { EX[uid] = !EX[uid]; redraw(); return; }
    if (a === 'check' && mgr()) { CK[uid] = Date.now(); return check(uid, false); }
    if (a === 'link' && mgr()) return link(uid, t.getAttribute('data-dcp'));
    if (a === 'house' && mgr()) return houseOne(uid, t.getAttribute('data-dcp'));
    if (a === 'late' && mgr()) return late(uid, +t.getAttribute('data-dch-h'));
    if ((a === 'feature-off' || a === 'feature-on') && mgr()) return feature(uid, a === 'feature-on');
  }
  function onInput(ev) { var t = ev && ev.target; var u = t && t.getAttribute && t.getAttribute('data-dc-in'); if (u) { TY[u] = String(t.value || '').replace(/\D/g, '').slice(0, 9); if (t.value !== TY[u]) t.value = TY[u]; } }
  function onKey(ev) { var t = ev && ev.target; var u = t && t.getAttribute && t.getAttribute('data-dc-in'); if (u && ev.key === 'Enter') { ev.preventDefault(); onClick({ target: { closest: function () { return { getAttribute: function (k) { return k === 'data-dc' ? 'save' : k === 'data-dcu' ? u : null; } }; } } }); } }

  // ---- the hooks the app calls
  function init(o) {
    O = o || null; H = {};
    try { if (W.document && W.document.addEventListener && !init.on) { init.on = 1; W.document.addEventListener('click', onClick); W.document.addEventListener('input', onInput); W.document.addEventListener('keydown', onKey); W.document.addEventListener('click', onRowClick); } } catch (e) { /* the buttons stay inert */ }
  }
  // the stay facts the card and the message need, remembered per uid as the app draws them
  function stay(uid, s) { if (uid && s) { H = H || {}; H[uid] = s; } return uid ? (H && H[uid]) || null : null; }
  function day_(uid, s) { stay(uid, s); return cardHtml(uid, s); }
  // the departing guest's card on its check-out day, only while a question waits on its code (a check-out held for a recent use, owner pick 1); null otherwise
  // 3.11.15: also while the departing guest's lock code still opens the door after check-out (the lock's own list says so)
  // review fix: lockOnly (a turnover day, or a check-out day already past): only the still-open card, titled for the departing guest, beside the arriving card
  function dayOut(uid, s, lockOnly) {
    if (!uid || !mgr()) return null; stay(uid, s); need(uid); var d = data(uid), Q = lockOnly ? null : question(d);
    if (Q) return confirmCard(uid, d, Q, s); if (!(lk(d) && lk(d).state === 'still_open')) return null;
    var h = lockCard(uid, d, s || {}); if (!lockOnly) return h; var who = lk(d).first || (s && s.first) || 'Guest';
    return h.replace('<h3 class="LC_lbl">Door code</h3>', '<h3 class="LC_lbl">' + esc('Door code \u00b7 ' + who + ', checked out') + '</h3>').replace('id="DC_card"', 'id="DC_card_out"');
  }
  // the ring and chips: null while lock writes are off (before the lock test), so the app keeps its old door flag (no "Waiting for the lock test" chip on every stay)
  function ready(uid) { if (!uid || !mgr()) return null; need(uid); var c = get(uid); return c && c.d && (c.d.lock_writes !== false || lk(c.d)) ? verdict(c.d) : null; } // 3.11.15: the lock's own list counts while lock writes are off
  // the Door code row on the Now and Next guest cards (Calendar, admin Today), owner and admin only. null = no row (loading, not on this server, switched off, any other role).
  // { code: digits or '', word, tone: ok | need | todo, ic }. staff_door_code_v1 reads the stay's active code only: once a code is removed at check-out the answer
  // has no code and no lock_status, required is false (check-in day passed) and history_n still counts that code's entries; a stay already in that never had one has none.
  function guest(uid) {
    if (!uid || !mgr()) return null; need(uid); var c = get(uid); if (!c || !c.d) return null; var d = c.d, auto = d.source === 'direct' && d.auto_send_direct === true;
    if (d.missing_since) return { code: d.code || '', word: 'Booking missing \u00b7 code kept', tone: 'need', ic: 'alert' };
    if (d.checkout && !d.checkout.kept_at) return { code: d.code || '', word: 'Used before check-out \u00b7 kept', tone: 'need', ic: 'alert' };
    var L = lk(d);
    if (L && !d.code) return L.state === 'suggested_link' ? { code: '', word: 'Lock code found · Link', tone: 'need', ic: 'lock' } : L.state === 'ask' ? { code: '', word: 'Needs you', tone: 'need', ic: 'alert' }
      : d.required !== false ? { code: '', word: 'Set the door code', tone: 'need', ic: 'alert' } : Number(d.history_n) > 0 ? { code: '', word: 'Removed at check-out', tone: 'todo', ic: 'minus' } : { code: '', word: 'No code, already in', tone: 'todo', ic: 'minus' };
    if (L) { // 3.11.15: the lock's own word, short
      var st = L.state, S = d.send || {};
      if (st === 'still_open') return { code: d.code, word: 'Checked out · still opens', tone: 'bad', ic: 'alert' };
      if (st === 'no_end') return { code: d.code, word: 'On the lock · no end date', tone: 'need', ic: 'alert' };
      // review fix: lock times that differ are amber with their own words (never green "On the lock · sent")
      if (st === 'window_differs') return { code: d.code, word: L.end_vs === 'before' ? 'Lock ends before check-out' : L.end_vs === 'after' ? 'Lock ends after check-out' : L.start_late ? 'Lock starts after check-in' : 'Lock times differ', tone: 'need', ic: 'alert' };
      if (st === 'ended_on_lock') return { code: d.code, word: 'Ended on the lock', tone: 'need', ic: 'alert', muted: true };
      if (lkOn(L)) return d.sent_at ? { code: d.code, word: 'On the lock · sent', tone: 'ok', ic: 'check' } : auto ? { code: d.code, word: 'Sends by itself', tone: 'ok', ic: 'check' }
        : S.using ? { code: d.code, word: 'Guest is using it', tone: 'ok', ic: 'check' } : S.due ? { code: d.code, word: 'On the lock · to send', tone: 'need', ic: 'clock' } : { code: d.code, word: 'On the lock', tone: 'ok', ic: 'check' };
      if (st === 'couldnt_check') return { code: d.code, word: 'Couldn’t check the lock', tone: 'todo', ic: 'info', muted: true };
      if (st === 'suggested') return { code: d.code, word: 'Suggested · not on the lock', tone: 'todo', ic: 'info', muted: true };
      if (st === 'not_found') return { code: d.code, word: 'Not in the lock’s list', tone: L.amber ? 'need' : 'todo', ic: 'info', muted: true };
      return { code: d.code, word: 'Needs you', tone: 'need', ic: 'alert', muted: true };
    }
    if (!d.code) return d.required !== false ? { code: '', word: 'Set the door code', tone: 'need', ic: 'alert' }
      : Number(d.history_n) > 0 ? { code: '', word: 'Removed at check-out', tone: 'todo', ic: 'minus' } : { code: '', word: 'No code, already in', tone: 'todo', ic: 'minus' };
    if (d.lock_status === 'failed') return { code: d.code, word: 'Not on the lock', tone: 'need', ic: 'alert' };
    if (!onLock(d)) return d.lock_writes === false ? { code: d.code, word: 'Waiting for the lock test', tone: 'todo', ic: 'clock' } : { code: d.code, word: 'Waiting for the lock', tone: 'need', ic: 'clock' };
    var head = d.tested_at ? 'Tested' : 'On the lock';
    if (d.sent_at) return { code: d.code, word: head + ' \u00b7 sent', tone: 'ok', ic: 'check' };
    if (auto) return { code: d.code, word: 'Sends by itself', tone: 'ok', ic: 'check' };
    return { code: d.code, word: head + ' \u00b7 to send', tone: 'need', ic: 'clock' };
  }
  // the cleaner's view-only Door code row on the Now and Next guest cards (owner, 24 Dec: "staff should also see the door code for them to be able to test and
  // assist the guest if needed"). staff_door_code_peek_v1 answers the cleaner role only and only for those two stays (any other stay: not_now_or_next) with
  // {code, lock_status, lock_writes, tested, sent, sends_itself, required}: no history, no message. null = no row (loading, refused, off, not on this server).
  // A departing guest's digits do not stay on screen: the peek is read again at the stay's check-out moment (one timer per stay, from its check-out date and
  // time, else the house check-out) and whenever the app comes back to the front, and the row redraws from the server's answer (not_now_or_next = no row).
  var PK = {}, PKT = {}, PKV = false;
  function peekOut(uid) {
    var s = stay(uid), hf = O && O.house ? O.house() || {} : {}, t = hh24(s && s.checkout_time) || hh24(hf.checkout_time) || '12:00';
    if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s.checkout_date || '') || !/^\d{2}:\d{2}$/.test(t)) return null;
    var ms = Date.parse(s.checkout_date + 'T' + t + ':00+08:00'); return isFinite(ms) ? ms : null; // Manila (UTC+8, no daylight saving)
  }
  // "11:00:00", "11:00", "11:00 AM", "1:30 pm" -> "HH:MM" (24 h); anything else ''
  function hh24(t) { var x = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap])?\.?m?\.?$/i.exec(String(t || '').trim()); if (!x) return ''; var h = +x[1] % (x[3] ? 12 : 24) + (x[3] && /p/i.test(x[3]) ? 12 : 0); return h > 23 || +x[2] > 59 ? '' : String(h).padStart(2, '0') + ':' + x[2]; }
  function peekTimer(uid) {
    if (PKT[uid] || typeof setTimeout !== 'function') return; var at = peekOut(uid), wait = at == null ? -1 : at - Date.now() + 1000;
    if (wait < 0 || wait > 2147483000) return;
    PKT[uid] = setTimeout(function () { PKT[uid] = null; if (PK[uid] && !PK[uid].busy) PK[uid].at = 0; redraw(); }, wait);
  }
  function peekVis() {
    if (PKV || typeof document === 'undefined' || !document.addEventListener) return; PKV = true;
    document.addEventListener('visibilitychange', function () { if (document.visibilityState !== 'visible' || !Object.keys(PK).length) return; Object.keys(PK).forEach(function (u) { if (PK[u] && !PK[u].busy) PK[u].at = 0; }); redraw(); });
  }
  function peekNeed(uid) {
    if (!uid || !O || !cleaner()) return; peekVis(); peekTimer(uid); var c = PK[uid]; if (c && (c.busy || Date.now() - c.at < FRESH)) return;
    PK[uid] = Object.assign({}, c || { at: 0 }, { busy: true });
    run('staff_door_code_peek_v1', { p_stay_uid: uid }).then(function (r) { var d = r && r.data, was = PK[uid] && PK[uid].d, v = { at: Date.now(), d: d && d.ok === true ? d : null }; PK[uid] = v; if (JSON.stringify(was || null) !== JSON.stringify(v.d)) redraw(); });
  }
  // the cleaner's words: codes are being put on the lock by hand while lock writes are off, so the app may hold no code, or other digits than the lock;
  // the row never says more than the app knows (muted digits until the lock itself confirms them)
  function peekWord(d) {
    if (!d || d.ok !== true) return null;
    // 3.11.15: the lock's own list decides; the digits only with "On the lock"
    if (d.lock === 'on_lock' && d.code) return { code: d.code, word: d.sent ? 'On the lock · sent' : 'On the lock', tone: 'ok', ic: 'check' };
    if (d.lock === 'not_found') return { code: '', word: 'Not in the lock’s list, tell admin', tone: 'need', ic: 'alert' };
    if (!d.code) return { code: '', word: 'Not in the app yet, ask admin', tone: 'todo', ic: 'info' };
    if (d.lock_status !== 'on_lock') return { code: d.code, word: 'Not confirmed on the lock', tone: 'todo', ic: 'info', muted: true };
    var head = d.tested ? 'Tested' : 'On the lock';
    if (d.sent) return { code: d.code, word: head + ' \u00b7 sent', tone: 'ok', ic: 'check' };
    if (d.sends_itself) return { code: d.code, word: 'Sends by itself', tone: 'ok', ic: 'check' };
    return { code: d.code, word: head + ' \u00b7 not sent yet', tone: 'todo', ic: 'clock' };
  }
  function peek(uid, s) { if (!uid || !cleaner()) return null; if (s) stay(uid, s); peekNeed(uid); var c = PK[uid]; return c && c.d ? peekWord(c.d) : null; }
  function writes(uid) { var c = uid ? (get(uid) || PK[uid]) : null; return c && c.d ? c.d.lock_writes === true : undefined; } // for the Room ready note
  function off(uid) { var c = uid ? get(uid) : null; return !!(c && c.off); }
  function rows(stays) {
    if (!mgr() || !Array.isArray(stays)) return []; var t = today(), out = [];
    stays.forEach(function (x) { if (!x || !x.uid || !x.checkin_date || x.checkin_date < t || x.checkin_date > addDays(t, 7)) return; stay(x.uid, x); need(x.uid); var d = data(x.uid), r = d ? needRow(d, x, t) : null; if (r) { r.uid = x.uid; out.push(r); } });
    return out;
  }
  // the unit was just marked ready (or not): read every stay again on the next draw, so the start line and the cleaner's Test follow at once
  function fresh() { MS.at = 0; LS.at = 0; Object.keys(Q).forEach(function (u) { if (Q[u] && !Q[u].busy) Q[u].at = 0; }); Object.keys(C).forEach(function (u) { if (C[u] && !C[u].busy) C[u].at = 0; }); Object.keys(PK).forEach(function (u) { if (PK[u] && !PK[u].busy) PK[u].at = 0; }); }
  function reset() { Object.keys(PKT).forEach(function (u) { if (PKT[u]) clearTimeout(PKT[u]); }); PKT = {}; C = {}; PK = {}; ED = {}; TY = {}; ER = {}; BUSY = {}; AL = {}; RM = {}; AP = {}; EX = {}; LT = {}; Q = {}; LATER = {}; MS = { at: 0, busy: false, list: null }; LS = { at: 0, busy: false, v: null }; CK = {}; Object.keys(PL).forEach(function (u) { if (PL[u] && PL[u].t) clearTimeout(PL[u].t); }); PL = {}; FSW = false; MSG = { tpl: null, house: null, p: null }; H = {}; if (POLL) { clearTimeout(POLL); POLL = null; } }

  // ---- the history screen (#doorcode/<stay uid>), owner and admin
  // a small glyph per kind of entry, tinted by group: done (green), needs someone (amber), the rest plain
  var EVI = { set: 'lock', changed: 'lock', dates_moved: 'calendar', on_lock: 'check', lock_failed: 'alert', tested: 'checks', test_failed: 'alert', sent: 'send', unsent: 'minus', removed: 'x', entry: 'door', start_moved: 'clock', allowed_early: 'door', booking_missing: 'alert', booking_back: 'calendar', missing_kept: 'check', window_held: 'alert', window_kept: 'check', window_applied: 'calendar', late_checkout: 'clock', moved_uid: 'calendar', checkout_held: 'alert' };
  var EVT = { on_lock: 'ok', tested: 'ok', sent: 'ok', entry: 'ok', lock_failed: 'w', test_failed: 'w', booking_missing: 'w', window_held: 'w', checkout_held: 'w' };
  var EV = { set: 1, changed: 1, dates_moved: 1, on_lock: 1, lock_failed: 1, tested: 1, test_failed: 1, sent: 1, unsent: 1, removed: 1, entry: 1, start_moved: 1, allowed_early: 1, booking_missing: 1, booking_back: 1, missing_kept: 1, window_held: 1, window_kept: 1, window_applied: 1, late_checkout: 1, moved_uid: 1, checkout_held: 1 };
  function evWord(e, c) {
    var by = roleWord(e.by_role), k = e.kind, det = e.detail || {};
    if (k === 'set') return c && c.kind === 'custom' ? 'Set' + (by ? ' by ' + by : '') + ', typed' : 'Set, ' + (c && c.generated_from === 'phone' ? 'last 4 of the guest\u2019s phone' : 'a random code');
    if (k === 'changed') return det.reason === 'clash' ? (c && c.code ? 'The lock took ' + c.code + ' instead' : 'The lock picked another code') : 'Changed' + (by ? ' by ' + by : '');
    if (k === 'dates_moved') return 'Dates or times moved with the booking';
    if (k === 'on_lock') return 'On the lock';
    if (k === 'lock_failed') return 'The lock did not take it';
    if (k === 'tested' && det.how === 'said') return (by || 'Staff') + (det.said === 'no' ? ' said it did not open' : ' said it opened');
    if (k === 'tested') return 'Tested' + (by ? ' by ' + by : '');
    if (k === 'test_failed') return 'No signal from the lock';
    if (k === 'sent') return e.by_role === 'automatic' ? 'Sent by email' : 'Sent' + (by ? ' by ' + by : '');
    if (k === 'unsent') return 'Marked not sent';
    if (k === 'booking_missing') return det.cancelled_in_app ? 'Booking cancelled in the app, code kept' : det.cancel_mail ? 'Airbnb cancellation email, code kept' : 'Booking dropped off the calendar, code kept';
    if (k === 'missing_kept') return 'Code kept' + (by ? ' by ' + by : '') + ', booking missing';
    if (k === 'window_held') return 'Booking changed during the stay, code unchanged';
    if (k === 'window_kept') return 'Code kept as it was' + (by ? ' by ' + by : '');
    if (k === 'window_applied') return 'Booking change applied' + (by ? ' by ' + by : '');
    if (k === 'late_checkout') return 'Late check-out' + (/^\d{2}:\d{2}$/.test(det.to || '') ? ' to ' + clock(+det.to.slice(0, 2), +det.to.slice(3)) : '') + (by ? ' by ' + by : '');
    if (k === 'moved_uid') return 'Airbnb re-issued the booking, code moved with it';
    if (k === 'checkout_held') return 'Used in the hour before check-out: kept' + (det.until ? ' until ' + atShort(det.until) : '') + ', admin told';
    if (k === 'booking_back') return 'Booking back on the calendar';
    if (k === 'removed' && det.confirmed_by === 'tap' && det.held === 'checkout') return 'Removed' + (by ? ' by ' + by : '') + ' after check-out';
    // the 6-hour rule: a held check-out that ended by itself (door_code_checkout_end_v1: ended_by checked_out | room_ready | next_guest)
    if (k === 'removed' && det.held === 'checkout' && det.ended_by) return 'Ended after check-out: ' + (det.ended_by === 'checked_out' ? 'guest checked out' : det.ended_by === 'room_ready' ? (det.how === 'report' ? 'cleaning report sent' : 'room marked ready') : det.ended_by === 'next_guest' ? 'next guest arrived' : 'by itself');
    if (k === 'removed' && det.confirmed_by === 'tap') return 'Removed' + (by ? ' by ' + by : '') + ', booking cancelled';
    if (k === 'removed' && det.confirmed_by === 'cancellation_email') return 'Removed, Airbnb cancellation email';
    if (k === 'removed' && det.confirmed_by === 'missing_24h') return 'Removed, booking gone for a day';
    if (k === 'removed') { var why0 = det.reason || (c && c.removed_reason); return why0 === 'ended' ? 'Removed at check-out' : why0 === 'cancelled' ? 'Removed, booking cancelled' : why0 === 'changed' ? 'Changed' : why0 === 'clash' ? 'The lock refused it' : 'Removed'; }
    if (k === 'entry') return 'Code used';
    if (k === 'allowed_early') return 'Check-in allowed early' + (by ? ' by ' + by : '');
    if (k === 'start_moved') { // the start moved by unit ready, its undo, a report or a test; Allow has its own line above
      var w0 = det.why; if (w0 === 'allowed') return '';
      if (det.was === 'test' && w0 !== 'test') return 'Test done, the start is back';
      return w0 === 'ready' ? 'Unit ready: the code starts now' : w0 === 'report' ? 'Cleaning report in: the code starts now' : w0 === 'checkin_day' ? 'Unit ready: the code waits for check-in day'
        : w0 === 'test' ? 'Opened for the cleaner\u2019s test' : w0 === 'after_checkout' ? 'Starts after the earlier guest leaves' : 'Start back to the check-in time';
    }
    return '';
  }
  function stayLines(s) {
    var act = (s.codes || []).filter(function (c) { return !c.removed_at; })[0], any = act || (s.codes || [])[0] || {}, gone = !act;
    var l3 = [any.lock_name, any.valid_from && any.valid_to ? (gone ? 'worked ' : 'works ') + atShort(any.valid_from) + ' to ' + atShort(any.valid_to) : ''].filter(Boolean).join(' \u00b7 '); l3 = l3.charAt(0).toUpperCase() + l3.slice(1); // no lock name: the line starts "Works", not "works"
    var evs = []; (s.codes || []).forEach(function (c) { (c.events || []).forEach(function (e) { if (EV[e.kind]) evs.push({ at: e.at, w: evWord(e, c), k: e.kind === 'tested' && e.detail && e.detail.said === 'no' ? 'test_failed' : e.kind }); }); });
    evs = evs.filter(function (e) { return e.w && mp(e.at); }).sort(function (a, b) { return Date.parse(b.at) - Date.parse(a.at); });
    return '<p class="DC_l2 num">' + esc([span(s.checkin_date, s.checkout_date), srcWord(s.source)].filter(Boolean).join(' \u00b7 ')) + '</p>' + (l3 ? '<p class="DC_l3 num">' + esc(nb(l3)) + '</p>' : '') +
      (evs.length ? '<ol class="DC_ev">' + evs.map(function (e) { return '<li class="DC_e' + (EVT[e.k] || 'n') + '"><span class="DC_evi" aria-hidden="true">' + icon(EVI[e.k] || 'dash') + '</span><span class="DC_evb"><span class="DC_evt num">' + esc(nb(at(e.at))) + '</span><span>' + esc(e.w) + '</span></span></li>'; }).join('') + '</ol>' : '<p class="help">Nothing yet.</p>');
  }
  function histHtml(v) {
    if (!v) return '<div class="skel" style="height:160px"></div>';
    if (v.err) return '<p class="DC_err" role="alert">' + icon('alert') + '<span>Could not load the history.</span></p><button class="LC_link" type="button" data-dch="retry">Try again</button>';
    var st = v.stays || [], me = st.filter(function (s) { return s.this_stay; })[0] || st[0], rest = st.filter(function (s) { return s !== me; });
    if (!me) return '<p class="help">No door code for this stay yet.</p>';
    var act = (me.codes || []).filter(function (c) { return !c.removed_at; })[0];
    var h = '<h3 class="LC_lbl">This stay</h3><section class="card glass DC_hcard"><p class="DC_l1"><b>' + esc(me.first_name || 'Guest') + '</b>' + (act && act.code ? '<span class="DC_pill DC_psm num">' + esc(act.code) + '</span>' : '') + '</p>' + stayLines(me) + '</section>';
    if (rest.length) h += '<h3 class="LC_lbl">Earlier stays</h3><div class="card glass list DC_hlist">' + rest.map(function (s) {
      var live = (s.codes || []).some(function (c) { return !c.removed_at; });
      return '<details class="DC_hold"><summary class="rowi"><span class="mid"><span class="t">' + esc(s.first_name || 'Guest') + '</span><span class="s num">' + esc([span(s.checkin_date, s.checkout_date), srcWord(s.source)].filter(Boolean).join(' \u00b7 ')) + '</span></span>' + (live ? '' : '<span class="DC_pill DC_pgone">Removed</span>') + '<span class="chev">' + icon('chevdown') + '</span></summary><div class="DC_hb">' + stayLines(s) + '</div></details>';
    }).join('') + '</div>';
    return h;
  }
  // ---- the lock now: a card on top of the history (staff_door_lock_stats_v1, owner and admin). Soft green when all is fine, soft amber when something needs a look.
  // s: the server's answer; null = still loading, { absent } = not on this server (no card), { err } = could not load.
  var ENTRY = { passcode: 'Code', 'ic card': 'Card', card: 'Card', app: 'App', gateway: 'Gateway', key: 'Key', fingerprint: 'Fingerprint' };
  function lockNow(s) {
    var low = typeof s.battery === 'number' && s.battery <= 30, bat = typeof s.battery === 'number' ? s.battery : null, con = s.connection === 'ok' ? 'ok' : s.connection === 'down' ? 'down' : 'unknown', a = s.active || null;
    // a code waiting while lock writes are off (before the lock test) is the plan, not a fault: the same words as the day card
    var waitTest = !!a && a.lock_status === 'pending' && s.lock_writes === false, actOk = !a || a.lock_status === 'on_lock' || waitTest, items = [];
    items.push({ key: 'battery', icon: 'zap', t: 'Battery', ok: bat != null && !low, v: bat == null ? 'Not read yet' : bat + '%' + (s.battery_at ? ' \u00b7 read ' + at(s.battery_at) : ''),
      s: low ? (s.battery_todo_open ? 'To-do for the team: Replace the door lock batteries' : 'Replace the batteries soon') : '' });
    items.push({ key: 'connection', icon: con === 'down' ? 'wifioff' : 'wifi', t: 'Lock connection', ok: con === 'ok', v: con === 'ok' ? 'Online' : con === 'down' ? (s.down_since ? 'Offline since ' + at(s.down_since) : 'Offline') : 'Not known yet',
      s: con !== 'ok' && s.last_ok_at ? 'Last read ' + at(s.last_ok_at) : '' });
    items.push({ key: 'entry', icon: 'door', t: 'Last entry', ok: true, v: s.last_entry_at ? [ENTRY[String(s.last_entry_type || '').toLowerCase()] || cap(s.last_entry_type) || '', at(s.last_entry_at)].filter(Boolean).join(' \u00b7 ') : 'None yet', s: '' });
    items.push({ key: 'codes', icon: 'lock', t: 'Codes on the lock', ok: true, v: String(Math.max(0, Math.floor(+s.codes_on_lock) || 0)), s: '' });
    items.push({ key: 'active', icon: 'checks', t: 'Guest code now', ok: actOk, v: a ? [a.first_name || 'Guest', a.lock_status === 'on_lock' ? 'On the lock' : a.lock_status === 'failed' ? 'Not on the lock' : waitTest ? 'Waiting for the lock test' : 'Waiting for the lock', a.tested_at ? 'Tested' : '', a.sent_at ? 'Sent' : ''].filter(Boolean).join(' \u00b7 ') : 'None now', s: '' });
    return { ok: items.every(function (x) { return x.ok; }), items: items };
  }
  function statsHtml(s) {
    if (!s) return '<div class="skel DC_skst" style="height:96px"></div>';
    if (s.absent) return '';
    if (s.err) return '<section class="card glass DC_stats DC_sneed" aria-label="The lock now"><p class="DC_err" role="alert">' + icon('alert') + '<span>Could not read the lock\u2019s state.</span></p><button class="LC_link" type="button" data-dch="retry">Try again</button></section>';
    var n = lockNow(s);
    return '<section class="card glass DC_stats ' + (n.ok ? 'DC_sok' : 'DC_sneed') + '" aria-label="The lock now"><p class="DC_sh"><b>The lock now</b><span class="DC_mk ' + (n.ok ? 'DC_ok' : 'DC_need') + '">' + icon(n.ok ? 'check' : 'alert') + '<span>' + (n.ok ? 'All fine' : 'Needs a look') + '</span></span></p>' +
      '<dl class="DC_sl">' + n.items.map(function (x) {
        return '<div class="DC_si' + (x.ok ? '' : ' DC_sbad') + '" data-dcs="' + x.key + '"><dt><span class="DC_sic" aria-hidden="true">' + icon(x.icon) + '</span>' + esc(x.t) + '</dt><dd class="num">' + esc(nb(x.v)) + (x.s ? '<span class="DC_ss">' + esc(nb(x.s)) + '</span>' : '') + '</dd></div>';
      }).join('') + '</dl></section>';
  }
  function statsKeep(r) {
    var d = r && r.data, e = r && r.error;
    if (e) return missingFn(e) || e.code === '42501' ? { absent: 1 } : { err: 1 };
    if (d && d.ok === true) return d;
    return d && d.ok === false && (d.reason === 'off' || d.reason === 'not_authorized') ? { absent: 1 } : { err: 1 };
  }
  var M = null;
  function hdraw(me) { me.el.innerHTML = '<div class="DC_hist">' + statsHtml(me.s) + histHtml(me.v) + '</div>'; }
  function hclick(ev) { var t = ev && ev.target && ev.target.closest ? ev.target.closest('[data-dch]') : null; if (t && M) hload(); }
  function hload() {
    var me = M; me.v = null; me.s = null; hdraw(me);
    var a = run('staff_door_lock_stats_v1', {}).then(function (r) { if (M !== me) return; me.s = statsKeep(r); hdraw(me); });
    var b = run('staff_door_code_history_v1', { p_stay_uid: me.uid }).then(function (r) { if (M !== me) return; var d = r && r.data; me.v = d && d.ok === true && Array.isArray(d.stays) ? d : { err: 1 }; hdraw(me); });
    return Promise.all([a, b]);
  }
  function mount(el, o) {
    o = o || {}; if (!O) init({ rpc: function (n, a) { return o.client.rpc(n, a); }, role: function () { return o.role; }, demo: o.demo, roleWord: o.roleWord || (W.CS && W.CS.RC_roleWord) || null });
    var uid = ''; try { uid = decodeURIComponent(String(o.sub || '')); } catch (e) { uid = ''; }
    if (uid === 'lock-codes') { // 3.11.15: the lock codes screen (owner, admin)
      if (typeof o.setTitle === 'function') { try { o.setTitle('Lock codes'); } catch (e) { /* the shell title stays */ } }
      if (!/^(owner|admin)$/.test(o.role || '')) { el.innerHTML = '<p class="help">Only the owner and admins see the lock codes.</p>'; return Promise.resolve(); }
      LC = { el: el, v: null }; el.addEventListener('click', lcClick); el.addEventListener('change', lcClick); return lcLoad();
    }
    M = { el: el, uid: uid, v: null, s: null }; el.addEventListener('click', hclick);
    if (!uid || !/^(owner|admin)$/.test(o.role || '')) { el.innerHTML = '<p class="help">Open a stay\u2019s Door code card, then Door code history.</p>'; return Promise.resolve(); }
    return hload();
  }
  function unmount() { if (M) { try { M.el.removeEventListener('click', hclick); } catch (e) { /* gone */ } } M = null; if (LC) { try { LC.el.removeEventListener('click', lcClick); LC.el.removeEventListener('change', lcClick); } catch (e) { /* gone */ } } LC = null; }

  W.DC_Door = { init: init, day: day_, dayOut: dayOut, ready: ready, off: off, writes: writes, guest: guest, peek: peek, rows: rows, missing: missing, removeHtml: removeHtml, rowHtml: rowHtml, cleaner: cleanerStep, ask: ask, need: need, stay: stay, reset: reset, fresh: fresh, mount: mount, unmount: unmount, _tap: onClick, _input: onInput,
    lockRows: lockRows, lcHtml: lcHtml,
    lib: { lockLine: lockLine, useWords: useWords, checkedWords: checkedWords, typedWords: typedWords, tday: tday, hh24: function (t) { return hh24(t); }, peekOut: function (u) { return peekOut(u); }, step: step, marks: marks, startWords: startWords, canAllow: canAllow, clash: clash, entries: entries, roleWord: roleWord, featureHtml: featureHtml, verdict: verdict, peekWord: peekWord, evRows: evRows, question: question, infoLines: infoLines, lateShow: lateShow, insideWords: insideWords, spanWd: spanWd, onLock: onLock, needRow: needRow, why: why, fill: fill, at: at, atShort: atShort, works: works, span: span, evWord: evWord, histHtml: histHtml, lockNow: lockNow, statsHtml: statsHtml, keep: function (u, r) { return keep(u, r); }, get: get } };
})();
