/* Cascade Staff 3.4.66, lane L3: the cleaner's inbox (the cleaner role, action read_guest_inbox_limited). Its own module, not a branch of X_inbox.js.
   Reads the five most recent guests through the Edge function staff-inbox-recent (POST {} -> { ok, rows:[{ thread_key, channel, first_name, stay, checkin_date,
   checkout_date, need, reason, last_at, turns:[{ id, from, text, at }] }] }, already masked and capped on the server) and drafts with guest-reply-draft
   ({ thread_key, answer_ids? } -> { ok, need, reason, already_answered, answers, options:[{ label, text }], ... }). She can only COPY: there is no send button, and
   nothing here writes guest text to storage, a log or a URL. The one hash part is an opaque thread_key. The copy log (log_cassy_draft_v1) carries channel, need,
   a short label and a number, never the text.
   Mounted by the shell: window.X_Limited.mount(el, { client, demo, role, sub, navigate, toast, haptic }) at #limited (sub '') and #limited/<thread_key>.
   Plain script, no build step; every top-level name is inside this closure. */
(function () {
  'use strict';

  // ------------------------------------------------------------------------------------------------ constants and pure helpers (tested)
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var HOUR = 3600000, DAY = 86400000;
  var MAX_GUESTS = 5, PICK_LAST = 4, MAX_OPTIONS = 3;
  var RPC_TIMEOUT_MS = 30000, LIST_EVERY = 60000, KEEP_MS = 60000;
  var CHANNEL = { messenger: 'Messenger', guide: 'Guide', airbnb: 'Airbnb' };
  var CHANNELS = ['messenger', 'guide', 'airbnb'];
  var NEEDS = ['none', 'ack', 'reply', 'urgent'];
  var AIRBNB_NOTE = 'Your replies are in the Airbnb app; only guest messages show here.';
  var AIRBNB_INBOX = 'https://www.airbnb.com/hosting/inbox';
  var MESSENGER_INBOX = 'https://business.facebook.com/latest/inbox/all';

  var clock = function () { return Date.now(); };
  var doCopy = null; // tests replace it
  var keep = null;   // { rows, at }: the last list, memory only, dropped by reset() on sign-out
  var S = null;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function isArr(a) { return Object.prototype.toString.call(a) === '[object Array]'; }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function ic(n) { try { return typeof window !== 'undefined' && typeof window.ICON === 'function' ? window.ICON(n, 's16') : ''; } catch (e) { return ''; } }
  // Asia/Manila is UTC+8 with no daylight saving
  function manilaParts(ms) { var d = new Date(ms + 8 * HOUR); return { y: d.getUTCFullYear(), mo: d.getUTCMonth(), d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes() }; }
  function fmtTime(ms) { var p = manilaParts(ms), h12 = p.h % 12 || 12; return h12 + ':' + pad2(p.mi) + ' ' + (p.h >= 12 ? 'pm' : 'am'); }
  function dayKey(ms) { var p = manilaParts(ms); return p.y * 10000 + p.mo * 100 + p.d; }
  function manilaToday(ms) { var p = manilaParts(ms); return p.y + '-' + pad2(p.mo + 1) + '-' + pad2(p.d); }
  function fmtListTime(ts, nowMs) { // today: the time; yesterday: the word; older: the date
    var ms = Date.parse(ts); if (!isFinite(ms)) return '';
    if (dayKey(ms) === dayKey(nowMs)) return fmtTime(ms);
    if (dayKey(ms) === dayKey(nowMs - DAY)) return 'Yesterday';
    var p = manilaParts(ms); return p.d + ' ' + MON[p.mo];
  }
  function fmtWhen(ts, nowMs) { // "7:40 pm", "Yesterday 7:40 pm", "Mon 4:10 pm" within a week, else "10 Nov 1:59 am"
    var ms = Date.parse(ts); if (!isFinite(ms)) return '';
    var t = fmtTime(ms);
    if (dayKey(ms) === dayKey(nowMs)) return t;
    if (dayKey(ms) === dayKey(nowMs - DAY)) return 'Yesterday ' + t;
    var p = manilaParts(ms);
    if (nowMs - ms < 6 * DAY && ms < nowMs) return DOW[new Date(ms + 8 * HOUR).getUTCDay()] + ' ' + t;
    return p.d + ' ' + MON[p.mo] + ' ' + t;
  }
  function isoDay(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null; }
  function dayNum(iso) { var p = iso.split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]) / DAY; }
  function shortDay(iso) { var p = iso.split('-'); return (+p[2]) + ' ' + MON[+p[1] - 1]; }

  // "staying", "arrives Wed" (inside a week), "arrives 4 Dec", "left 28 Nov"
  function stayLabel(r, nowMs) {
    var ci = isoDay(r.checkin_date), co = isoDay(r.checkout_date), today = manilaToday(nowMs);
    if (r.stay === 'arriving') {
      if (!ci) return 'arriving';
      var n = dayNum(ci) - dayNum(today);
      if (n === 1) return 'arrives tomorrow';
      if (n >= 2 && n <= 6) return 'arrives ' + DOW[new Date(dayNum(ci) * DAY).getUTCDay()];
      return 'arrives ' + shortDay(ci);
    }
    if (r.stay === 'left') return co ? 'left ' + shortDay(co) : 'left';
    return 'staying';
  }

  // The chip that says what is waiting. Airbnb carries no reply state (guest messages only): always "Guest wrote".
  function stateChip(r) {
    if (r.channel === 'airbnb') return { key: 'wrote', text: 'Guest wrote', cls: '' };
    if (r.need === 'urgent') return { key: 'urgent', text: 'Urgent', cls: ' X_needs' };
    if (r.need === 'reply') return { key: 'reply', text: 'Needs reply', cls: ' X_needs' };
    if (r.need === 'ack') return { key: 'ack', text: 'Thanks only', cls: '' };
    if (r.reason === 'will_write_again') return { key: 'later', text: 'Will write again', cls: '' };
    return null; // none: the guest has our reply, no chip
  }
  var CHIP_RANK = { urgent: 0, reply: 1, ack: 2, wrote: 3, later: 4 };

  // Rows are one per thread; a guest has up to three. Group by guest (name + stay dates), in server order, at most MAX_GUESTS guests.
  function cleanRows(rows) {
    var out = [];
    (isArr(rows) ? rows : []).forEach(function (r) {
      if (!r || typeof r !== 'object' || typeof r.thread_key !== 'string' || !r.thread_key || CHANNELS.indexOf(r.channel) < 0) return;
      var turns = (isArr(r.turns) ? r.turns : []).filter(function (t) { return t && typeof t.id === 'string' && (t.from === 'guest' || t.from === 'host'); })
        .map(function (t) { return { id: t.id, from: t.from, text: String(t.text == null ? '' : t.text), at: String(t.at || '') }; });
      if (r.channel === 'airbnb') turns = turns.filter(function (t) { return t.from === 'guest'; }); // belt and braces: Airbnb shows guest messages only
      out.push({ thread_key: r.thread_key, channel: r.channel, first_name: String(r.first_name || 'Guest').slice(0, 30), stay: r.stay === 'arriving' || r.stay === 'left' ? r.stay : 'staying',
        checkin_date: isoDay(r.checkin_date), checkout_date: isoDay(r.checkout_date), need: NEEDS.indexOf(r.need) >= 0 ? r.need : 'none', reason: typeof r.reason === 'string' ? r.reason : '', last_at: r.last_at || (turns.length ? turns[turns.length - 1].at : null), turns: turns });
    });
    return out;
  }
  function groupGuests(rows, nowMs) {
    var guests = [], by = {};
    cleanRows(rows).forEach(function (r) {
      var k = r.first_name + '|' + (r.checkin_date || '') + '|' + (r.checkout_date || '');
      var g = by[k];
      if (!g) { if (guests.length >= MAX_GUESTS) return; g = by[k] = { id: r.thread_key, name: r.first_name, stay: r.stay, checkin_date: r.checkin_date, checkout_date: r.checkout_date, rows: [] }; guests.push(g); }
      g.rows.push(r);
    });
    guests.forEach(function (g) {
      g.label = g.name + ' · ' + stayLabel(g, nowMs);
      g.rows.sort(function (a, b) { return (Date.parse(b.last_at || '') || 0) - (Date.parse(a.last_at || '') || 0); }); // the thread with the newest message first
      g.last = g.rows[0];
      var best = null;
      g.rows.forEach(function (r) { var c = stateChip(r); if (c && (!best || CHIP_RANK[c.key] < CHIP_RANK[best.key])) best = c; });
      g.chip = best;
      g.urgent = g.rows.some(function (r) { return r.need === 'urgent'; }); g.isNew = !g.urgent && g.rows.some(isNewRow); // an urgent thread shows the pill only
      g.channels = g.rows.map(function (r) { return r.channel; }).filter(function (c, i, a) { return a.indexOf(c) === i; });
    });
    return guests;
  }
  function previewOf(r) {
    var t = r.turns.length ? r.turns[r.turns.length - 1] : null; if (!t) return '';
    var txt = t.text.replace(/\s+/g, ' ').trim();
    return t.from === 'host' ? 'Reply: ' + txt : txt;
  }
  // The closer for a thanks-only message (no model call). Wording follows the stay: a guest in the house, or one who has left.
  function closerText(r) {
    var n = r.first_name || 'Guest';
    if (r.stay === 'left') return 'Thank you for staying with Cascade Hideaway, ' + n + '. We hope to welcome you again.';
    return 'Welcome home, ' + n + '. We hope you have a restful stay, and we are here if you need anything.';
  }
  function guestTurns(r) { return r.turns.filter(function (t) { return t.from === 'guest' && t.text.trim(); }); }
  function lastGuestTurn(r) { var g = guestTurns(r); return g.length ? g[g.length - 1] : null; }
  function cut(s, n) { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
  function answersLine(r, ids) {
    var by = {}; r.turns.forEach(function (t) { by[t.id] = t; });
    var texts = (isArr(ids) ? ids : []).map(function (id) { return by[id] ? by[id].text : ''; }).filter(Boolean);
    if (!texts.length) return '';
    return '“' + cut(texts[0], 60) + '”' + (texts.length > 1 ? ' + ' + (texts.length - 1) + ' more' : '');
  }
  // The words for a refused or failed call. 403 thread_not_allowed is gentle: the chat has left her five.
  function errText(r, what) {
    var code = r && r.code, st = r && r.status | 0;
    if (code === 'thread_not_allowed' || (st === 403 && what === 'draft')) return 'This chat is no longer in your 5 recent guests. The list will refresh.';
    if (st === 401) return 'You were signed out. Sign in again.';
    if (st === 403) return 'Your account cannot open this inbox. ' + ((typeof window !== 'undefined' && window.CS && window.CS.N_ask) ? window.CS.N_ask().replace(/\.$/, ' for access.') : 'Ask the owner for access.');
    if (code === 'bad_answer_ids') return 'The messages changed. Open the chat again.';
    if (code === 'no_guest_message') return 'There is no guest message to answer here.';
    if (r && r.net) return 'You are offline or the connection dropped. Try again.';
    return what === 'draft' ? 'Cassy could not write a draft. Try again.' : 'The inbox could not load. Try again.';
  }

  // ------------------------------------------------------------------------------------------------ the network (shell client, same pattern as X_inbox)
  function online() { try { return typeof navigator === 'undefined' || navigator.onLine !== false; } catch (e) { return true; } }
  function withTimeout(start) {
    return new Promise(function (resolve) {
      var done = false, t = setTimeout(function () { fin({ timeout: true }); }, RPC_TIMEOUT_MS);
      if (S) S.timers.push(t);
      function fin(r) { if (done) return; done = true; clearTimeout(t); resolve(r); }
      try { start(fin); } catch (e) { fin({ thrown: e }); }
    });
  }
  function callFn(name, body, cl) { // cl: a client for a read made outside the mounted screen (the Today row); otherwise the mounted screen's own
    var st = cl ? { client: cl } : S;
    return withTimeout(function (fin) {
      Promise.resolve(st.client.functions.invoke(name, { body: body })).then(function (r) {
        r = r || {};
        if (!r.error) { var d = r.data; fin(d && d.ok === false ? { ok: false, status: 400, code: d.error, data: d } : { ok: true, status: 200, data: d }); return; }
        var ctx = r.error.context;
        if (ctx && typeof ctx.json === 'function') { Promise.resolve(ctx.json()).then(function (j) { return j || {}; }, function () { return {}; }).then(function (j) { fin({ ok: false, status: ctx.status | 0, code: j && typeof j.error === 'string' ? j.error : undefined, data: j }); }); return; }
        fin({ ok: false, status: 0, net: true, error: r.error });
      }, function () { fin({ ok: false, status: 0, net: true }); });
    }).then(function (r) { return r.timeout || r.thrown ? { ok: false, status: 0, net: true } : r; });
  }
  // The copy log: channel, need, a short label, a wait. Never guest text, never a thread id. Best effort: a failure never touches the copy.
  function logCopy(r, need, label) {
    if (!S || !S.client || S.demo || typeof S.client.rpc !== 'function') return;
    var at = r && r.last_at ? Date.parse(r.last_at) : NaN, wait = isFinite(at) ? Math.max(0, Math.round((clock() - at) / 1000)) : null;
    try {
      Promise.resolve(S.client.rpc('log_cassy_draft_v1', { p_channel: r.channel, p_need: NEEDS.indexOf(need) >= 0 ? need : 'reply', p_label: label ? String(label).slice(0, 40) : null, p_action: 'copied', p_edited: false, p_wait_seconds: wait })).then(null, function () {});
    } catch (e) { /* a log never blocks a copy */ }
  }
  function copyNow(text) {
    if (doCopy) return Promise.resolve(doCopy(text));
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).catch(function () { return fallbackCopy(text); });
    return fallbackCopy(text);
  }
  function fallbackCopy(t) {
    return new Promise(function (res, rej) {
      try {
        var ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
        document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, t.length);
        var ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; } document.body.removeChild(ta); ok ? res() : rej(new Error('copy'));
      } catch (e) { rej(e); }
    });
  }

  // ------------------------------------------------------------------------------------------------ demo data (synthetic, no network)
  var demoT0 = null; // the demo's own clock, fixed at its first read: every later read gives the same turn times, so a seen-at seeded earlier still matches (AC-O1)
  function demoRows(nowMs) {
    if (demoT0 === null) demoT0 = nowMs;
    nowMs = demoT0;
    var iso = function (agoMin) { return new Date(nowMs - agoMin * 60000).toISOString(); };
    var d = function (off) { return manilaToday(nowMs + off * DAY); };
    return [
      { thread_key: 'm:demo-liza', channel: 'messenger', first_name: 'Liza', stay: 'staying', checkin_date: d(-1), checkout_date: d(3), need: 'ack', reason: 'thanks', last_at: iso(20),
        turns: [{ id: 'l1', from: 'host', text: 'Safe travels, Liza. The unit is ready for you.', at: iso(120) }, { id: 'l2', from: 'guest', text: 'Thank you! We made it 🙏', at: iso(20) }] },
      { thread_key: 'a:demo-ken', channel: 'airbnb', first_name: 'Ken', stay: 'arriving', checkin_date: d(3), checkout_date: d(6), need: 'urgent', reason: 'change_request', last_at: iso(1600),
        turns: [{ id: 'k1', from: 'guest', text: "Hi! We'll arrive around 3pm.", at: iso(1700) }, { id: 'k2', from: 'guest', text: 'Is there parking for 2 cars?', at: iso(1600) }] },
      { thread_key: 'g:demo-guest', channel: 'guide', first_name: 'Demo', stay: 'arriving', checkin_date: d(9), checkout_date: d(12), need: 'none', reason: 'host_last', last_at: iso(5000),
        turns: [{ id: 'a1', from: 'guest', text: 'What time is check-in?', at: iso(5100) }, { id: 'a2', from: 'host', text: 'Check-in begins at 2:00 pm, and we look forward to welcoming you.', at: iso(5000) }] },
      { thread_key: 'a:demo-rex', channel: 'airbnb', first_name: 'Rex', stay: 'left', checkin_date: d(-6), checkout_date: d(-2), need: 'ack', reason: 'thanks', last_at: iso(3000),
        turns: [{ id: 'x1', from: 'guest', text: 'Thank you po, safe na kami nakauwi', at: iso(3000) }] },
      { thread_key: 'm:demo-joy', channel: 'messenger', first_name: 'Joy', stay: 'left', checkin_date: d(-9), checkout_date: d(-5), need: 'none', reason: 'host_last', last_at: iso(9000),
        turns: [{ id: 'j1', from: 'guest', text: 'Thanks for everything!', at: iso(9100) }, { id: 'j2', from: 'host', text: 'Safe travels po, see you again.', at: iso(9000) }] }
    ];
  }
  function demoDraft(body) {
    var forced = isArr(body.answer_ids) && body.answer_ids.length;
    return { ok: true, status: 200, data: { ok: true, thread_key: body.thread_key, need: 'reply', reason: 'question', already_answered: false, answers: forced ? body.answer_ids : ['k2'], guest_name: 'Ken', platform: 'airbnb', header: '', guest_text: '', replies: [], options: [
      { label: 'Warm', text: 'Hi Ken. Yes, there is free roadside parking right in front of the unit, with room for two cars. We look forward to welcoming you on Wednesday.' },
      { label: 'Short', text: 'Yes, Ken: the free roadside parking in front of the unit fits two cars.' }] } };
  }


  // ------------------------------------------------------------------------------------------------ NEW and NEEDS YOU (3.4.71): this phone's seen-at map and the Today row
  // The map holds ONLY { thread_key: ISO time } in one localStorage key (no names, no text). NEW = the newest guest turn is later than the seen-at of that thread.
  // First run (no map yet): every thread is seeded as seen, so nothing old flashes as new. Pruned to the threads of the latest read; cleared by reset() on sign-out.
  // Demo (?demo, no storage): the map lives in memory only, seeded so the one demo thread below shows as NEW.
  var SEEN_KEY = 'cs_inbox_seen_v1', DEMO_NEW_KEY = 'm:demo-liza';
  var seenMem; // undefined = not read yet, null = no map yet (first run), object = the map
  var demoSeeded = false;
  function store() { try { return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null; } catch (e) { return null; } }
  function seenLoad() {
    if (seenMem !== undefined) return seenMem;
    seenMem = null;
    try {
      var raw = store() && store().getItem(SEEN_KEY), m = raw ? JSON.parse(raw) : null, out = {};
      if (m && typeof m === 'object' && !isArr(m)) { Object.keys(m).forEach(function (k) { if (typeof m[k] === 'string' && isFinite(Date.parse(m[k]))) out[k] = m[k]; }); seenMem = out; }
    } catch (e) { seenMem = null; }
    return seenMem;
  }
  function seenSave(demo) { if (demo || !seenMem) return; try { var st = store(); if (st) st.setItem(SEEN_KEY, JSON.stringify(seenMem)); } catch (e) { /* the map then lives in memory for this session */ } }
  function newestMs(r, guestOnly) { var best = null; (r.turns || []).forEach(function (t) { if (guestOnly && t.from !== 'guest') return; var m = Date.parse(t.at); if (isFinite(m) && (best === null || m > best)) best = m; }); return best; }
  function reconcile(rows, demo) { // call after every successful read: seeds the first run, prunes to the current threads
    var cl = cleanRows(rows), first, map = {};
    if (!demo && !cl.length) return; // an empty read saves nothing: the next read with rows is still the first run, so older threads never flash NEW
    if (demo) {
      if (!demoSeeded) { demoSeeded = true; seenMem = {}; cl.forEach(function (r) { if (r.thread_key !== DEMO_NEW_KEY) seenMem[r.thread_key] = new Date(newestMs(r, true) || clock()).toISOString(); }); }
      return;
    }
    var old = seenLoad(); first = old === null;
    cl.forEach(function (r) { if (first) map[r.thread_key] = new Date(newestMs(r, true) || clock()).toISOString(); else if (old[r.thread_key]) map[r.thread_key] = old[r.thread_key]; });
    var changed = first || JSON.stringify(map) !== JSON.stringify(old);
    seenMem = map; if (changed) seenSave(false);
  }
  function isNewRow(r) { var ms = newestMs(r, true); if (ms === null) return false; var m = seenMem && seenMem[r.thread_key]; return !m || ms > Date.parse(m); }
  function markSeen(r) { // opening a thread: its seen-at becomes its newest turn time
    if (!r || !r.thread_key) return;
    var ms = newestMs(r, false); if (ms === null) return;
    if (!seenMem) seenMem = {};
    var cur = seenMem[r.thread_key];
    if (cur && Date.parse(cur) >= ms) return;
    seenMem[r.thread_key] = new Date(ms).toISOString();
    seenSave(S ? S.demo : false);
  }
  function relTime(ms, nowMs) {
    var m = Math.floor((nowMs - ms) / 60000);
    if (!(m >= 1)) return 'just now';
    if (m < 60) return m + ' min ago';
    if (m < 24 * 60) return Math.floor(m / 60) + ' h ago';
    return fmtListTime(new Date(ms).toISOString(), nowMs);
  }
  function reasonWords(s) { s = String(s || '').replace(/_/g, ' ').trim(); return s ? s.charAt(0).toUpperCase() + s.slice(1) : 'Waiting for you'; }
  // What Today shows from one read: the row and the banner. Same isNewRow filter as the thread list (ML-34).
  function todayView(rows, nowMs) {
    var cl = cleanRows(rows), nw = cl.filter(isNewRow), ur = cl.filter(function (r) { return r.need === 'urgent'; });
    var ts = function (r) { return Date.parse(r.last_at || '') || 0; };
    nw.sort(function (a, b) { return (newestMs(b, true) || 0) - (newestMs(a, true) || 0); });
    ur.sort(function (a, b) { return ts(b) - ts(a); });
    var v = { n: nw.length, urgent: ur.map(function (r) { return { key: r.thread_key, name: r.first_name, reason: reasonWords(r.reason) }; }), sub: 'No new messages', count: '', pill: false, isNew: false };
    if (ur.length) { v.pill = true; v.sub = ur[0].first_name + ' · ' + relTime(ts(ur[0]), nowMs); }
    else if (nw.length) { v.isNew = true; v.count = nw.length + ' new'; v.sub = nw[0].first_name + ' · ' + relTime(newestMs(nw[0], true), nowMs); }
    return v;
  }
  // One read for Today: { ok, rows }. Never throws; a failure is { ok: false } and the caller changes nothing it shows.
  function todayRead(o) {
    o = o || {};
    var done = function (rows) { if (typeof o.live === 'function' && !o.live()) return { ok: false, stale: true }; /* the sign-in changed while the read was out: nothing is stored */ reconcile(rows, !!o.demo); if (!o.demo) keep = { rows: rows, at: clock() }; return { ok: true, rows: rows }; };
    if (o.demo) return Promise.resolve(done(demoRows(clock())));
    if (!o.client) return Promise.resolve({ ok: false });
    return callFn('staff-inbox-recent', {}, o.client).then(function (r) { return r.ok && r.data && isArr(r.data.rows) ? done(r.data.rows) : { ok: false }; }, function () { return { ok: false }; });
  }

  // ------------------------------------------------------------------------------------------------ drawing
  function say(m) { if (S) S.live = m; }
  function chipsHtml(g) {
    var h = '';
    if (g.urgent) h += '<span class="X_chip X_needs">' + ic('alert') + 'Needs you</span>'; // the pill is the only marker of an urgent thread
    else if (g.chip) h += '<span class="X_chip' + g.chip.cls + '">' + esc(g.chip.text) + '</span>';
    g.channels.forEach(function (c) { h += '<span class="X_chip">' + esc(CHANNEL[c]) + '</span>'; });
    return '<span class="X_chips">' + h + '</span>';
  }
  function drawList() {
    var ST = S, h = '<h2 class="X_h" tabindex="-1" data-lh>Your recent guests</h2>';
    if (ST.err) h += '<div class="X_note X_bad" role="alert"><p class="X_p">' + esc(ST.err) + '</p><button type="button" class="btn btn-secondary btn-sm X_btn" data-la="reload">Try again</button></div>';
    if (!ST.rows) { if (!ST.err) h += '<div class="X_skel" aria-hidden="true"></div><div class="X_skel" aria-hidden="true"></div>'; return h; }
    var guests = groupGuests(ST.rows, clock());
    if (!guests.length) return h + '<p class="X_sub">No recent guests yet. Guests who are staying, arriving soon or left this week show here.</p>' + limitLine();
    h += '<ul class="X_rows" aria-label="Your recent guests">';
    guests.forEach(function (g) {
      var r = g.last;
      h += '<li><button type="button" class="X_row' + (g.isNew ? ' X_unread AI_unread' : '') + '" data-la="open" data-k="' + esc(g.id) + '"><span class="X_rowtop"><span class="X_name">' + (g.isNew ? '<span class="AI_dot" role="img" aria-label="New"></span>' : '') + '<span>' + esc(g.label) + '</span></span><span class="X_time">' + esc(fmtListTime(r.last_at, clock())) + '</span></span>' +
        '<span class="X_prev">' + esc(previewOf(r)) + '</span>' + chipsHtml(g) + '</button></li>';
    });
    return h + '</ul>' + limitLine();
  }
  function limitLine() { return '<p class="CI_lim">' + ic('lock') + 'Your 5 most recent guests. Older chats are hidden.</p>'; }

  function turnHtml(t) {
    var guest = t.from === 'guest';
    return '<li class="X_msg ' + (guest ? 'X_guest' : 'X_host') + '"><div class="X_bub"><span class="X_who">' + (guest ? 'Guest' : 'Host') + ' · ' + esc(fmtWhen(t.at, clock())) + '</span><p class="X_txt">' + esc(t.text) + '</p></div></li>';
  }
  function curGuest() { return S && S.rows ? groupGuests(S.rows, clock()).filter(function (g) { return g.rows.some(function (r) { return r.thread_key === S.key; }); })[0] || null : null; }
  // the open guest's turn ids and states: the 60 s poll redraws only when this changes
  function sigOf(rows, key) {
    return groupGuests(rows, clock()).filter(function (g) { return g.rows.some(function (r) { return r.thread_key === key; }); })
      .map(function (g) { return g.rows.map(function (r) { return r.thread_key + ':' + r.need + ':' + (isArr(r.turns) ? r.turns : []).map(function (t) { return t.id; }).join(','); }).join('|'); }).join(';');
  }
  function curRow(g) { g = g || curGuest(); if (!g) return null; return g.rows.filter(function (r) { return r.thread_key === S.tkey; })[0] || g.rows[0]; }
  function drawThread() {
    if (!S.rows) { // a remount or a cold deep link: the list is still being read (or failed), so the chat is neither found nor lost yet
      return S.err ? '<div class="X_note X_bad" role="alert"><p class="X_p">' + esc(S.err) + '</p><button type="button" class="btn btn-secondary btn-sm X_btn" data-la="reload">Try again</button> <button type="button" class="btn btn-ghost btn-sm X_btn" data-la="back">Back to Inbox</button></div>'
        : '<h2 class="X_h" tabindex="-1" data-lh>Opening chat…</h2><div class="X_skel" aria-hidden="true"></div><div class="X_skel" aria-hidden="true"></div>';
    }
    var g = curGuest(); if (!g) return '<div class="X_note"><p class="X_p">That chat is no longer in your 5 recent guests.</p><button type="button" class="btn btn-secondary btn-sm X_btn" data-la="back">Back to Inbox</button></div>';
    var r = curRow(g), air = r.channel === 'airbnb';
    markSeen(r); // a thread on screen is a thread seen
    var h = '<div class="CI_top"><button class="btn btn-ghost btn-sm CI_back" type="button" data-la="back" aria-label="Back to Inbox">' + ic('back') + '</button><h2 class="CI_nm" tabindex="-1" data-lh>' + esc(g.label) + '</h2><span class="CI_src">' + esc(CHANNEL[r.channel]) + '</span></div>';
    if (g.rows.length > 1) {
      h += '<div class="X_seg CI_tabs" role="group" aria-label="Chats with ' + esc(g.name) + '" style="grid-template-columns:repeat(' + g.rows.length + ',minmax(0,1fr))">' + g.rows.map(function (x) {
        return '<button type="button" class="X_tab" data-la="tab" data-t="' + esc(x.thread_key) + '" aria-pressed="' + (x.thread_key === r.thread_key) + '">' + esc(CHANNEL[x.channel]) + '</button>'; }).join('') + '</div>';
    }
    var turns = r.turns;
    h += '<ul class="X_msgs" aria-label="Messages">';
    turns.forEach(function (t, i) {
      h += turnHtml(t);
      if (air && i === 0) h += '<li class="CI_noteli"><p class="CI_who CI_chk">' + ic('ext') + esc(AIRBNB_NOTE) + '</p></li>';
    });
    if (air && !turns.length) h += '<li class="CI_noteli"><p class="CI_who CI_chk">' + ic('ext') + esc(AIRBNB_NOTE) + '</p></li>';
    h += '</ul>';
    var closer = !air && r.need === 'ack' || (air && r.need === 'ack');
    if (!air && r.need === 'none') h += '<p class="CI_state" role="status">' + ic('check') + (r.reason === 'will_write_again' ? 'Guest will write again' : 'Guest has your reply') + '</p>';
    if (closer) h += '<div class="CI_opt CI_closer" role="group" aria-label="Suggested closer"><span class="lb">Thanks only · suggested closer</span>' + esc(closerText(r)) + '</div>';
    var tpl = '<button class="btn btn-secondary btn-sm" type="button" data-la="tpl">' + ic('note') + 'Templates</button>';
    var copied = S.copied === 'closer:' + r.thread_key;
    var main = closer ? '<button class="btn btn-primary btn-sm" type="button" data-la="closer">' + ic('clip') + (copied ? 'Copied' : 'Copy closer') + '</button>'
      : r.need === 'none' && !air ? '<button class="btn btn-secondary btn-sm" type="button" data-la="anyway"' + (lastGuestTurn(r) ? '' : ' disabled') + '>' + ic('sparkles') + 'Draft anyway</button>'
      : '<button class="btn btn-primary btn-sm" type="button" data-la="draft">' + ic('sparkles') + 'Cassy draft</button>';
    h += '<div class="CI_two">' + tpl + main + '</div>';
    if (air) h += '<p class="help CI_help">Copy the reply, then send it in the Airbnb app.</p>';
    else if (r.channel === 'messenger') h += '<p class="help CI_help">Copy the reply, then send it in Messenger.</p>';
    else h += '<p class="help CI_help">Copy the reply, then send it in the guide chat.</p>';
    return h;
  }

  function optionsOf(d) {
    return (isArr(d && d.options) ? d.options : []).filter(function (o) { return o && typeof o.text === 'string' && o.text.trim(); }).slice(0, MAX_OPTIONS)
      .map(function (o) { return { label: String(o.label || 'Draft').slice(0, 24), text: o.text }; });
  }
  function openLink(r) {
    if (r.channel === 'airbnb') return { href: AIRBNB_INBOX, text: 'Open Airbnb' };
    if (r.channel === 'messenger') return { href: (typeof window !== 'undefined' && window.CS && window.CS.MESSENGER_INBOX) || MESSENGER_INBOX, text: 'Open Messenger' };
    return null;
  }
  function sheetShell(title, body) {
    return '<div class="X_scrim" data-la="close"></div><section class="X_sheet CI_sheet" role="dialog" aria-modal="true" aria-labelledby="CI_ttl"><div class="CI_head"><h2 id="CI_ttl" class="X_h3" tabindex="-1">' + esc(title) + '</h2>' +
      '<button class="btn btn-secondary btn-sm CI_icb" type="button" data-la="close" aria-label="Close">' + ic('close') + '</button></div>' + body + '</section>';
  }
  function drawSheet() {
    var sh = S.sheet; if (!sh) return '';
    var g = curGuest(), r = curRow(g); if (!r) return '';
    if (sh.kind === 'pick') {
      var turns = guestTurns(r).slice(-PICK_LAST), n = turns.filter(function (t) { return sh.ticks[t.id]; }).length;
      var h = '<p class="help CI_pickhelp">Ticked = needs an answer. Change it if Cassy got it wrong.</p><ul class="CI_pick">' + turns.map(function (t) {
        return '<li><label><input type="checkbox" data-lc="' + esc(t.id) + '"' + (sh.ticks[t.id] ? ' checked' : '') + ' aria-label="' + esc('Answer: ' + cut(t.text, 50)) + '"><span class="t">' + esc(cut(t.text, 120)) + '<small>Guest · ' + esc(fmtWhen(t.at, clock())) + '</small></span></label></li>'; }).join('') + '</ul>';
      h += '<div class="CI_one"><button class="btn btn-primary btn-sm" type="button" data-la="redraft"' + (n ? '' : ' disabled') + '>' + ic('sparkles') + 'Draft for ' + n + '</button></div>';
      return sheetShell('Answer which ones?', h);
    }
    // the draft sheet
    var d = sh.data, h2 = '';
    if (sh.loading) h2 = '<p class="X_sub" role="status" aria-busy="true">Cassy is reading the chat…</p><div class="X_skel" aria-hidden="true"></div>';
    else if (sh.err) h2 = '<div class="X_note X_bad" role="alert"><p class="X_p">' + esc(sh.err) + '</p></div>' + (sh.retry ? '<div class="CI_one"><button class="btn btn-secondary btn-sm" type="button" data-la="retry">Try again</button></div>' : '');
    else {
      var opts = optionsOf(d);
      if (!opts.length) {
        h2 = '<div class="X_note" role="status"><p class="X_p">' + (d && d.already_answered ? 'This guest already has your reply.' : 'Only a thank-you is waiting, so there is nothing to answer.') + '</p></div>';
        if (d && d.already_answered && lastGuestTurn(r)) h2 += '<div class="CI_one"><button class="btn btn-secondary btn-sm" type="button" data-la="anyway">' + ic('sparkles') + 'Draft anyway</button></div>';
      } else {
        var line = answersLine(r, d.answers);
        if (line) h2 += '<p class="CI_ans">Answers: ' + esc(line) + ' · <button type="button" class="CI_chg" data-la="change">Change</button></p>';
        else h2 += '<p class="CI_ans"><button type="button" class="CI_chg" data-la="change">Change what Cassy answers</button></p>';
        h2 += '<div role="radiogroup" aria-label="Draft options">' + opts.map(function (o, i) {
          var on = i === sh.sel;
          return '<button type="button" class="CI_opt' + (on ? ' CI_on' : '') + '" role="radio" aria-checked="' + on + '" data-la="opt" data-i="' + i + '"><span class="lb">' + (on ? '✓ ' : '') + esc(o.label) + (on ? ' · will copy' : '') + '</span>' + esc(o.text) + '</button>'; }).join('') + '</div>';
        var lk = openLink(r), cp = '<button class="btn btn-primary btn-sm" type="button" data-la="copy">' + ic('clip') + (sh.copied ? 'Copied' : 'Copy') + '</button>';
        h2 += lk ? '<div class="CI_two">' + cp + '<a class="btn btn-secondary btn-sm" href="' + esc(lk.href) + '" target="_blank" rel="noopener">' + ic('ext') + esc(lk.text) + '</a></div>' : '<div class="CI_one">' + cp + '</div>';
      }
    }
    return sheetShell('Cassy draft', h2);
  }
  function draw() {
    if (!S || !S.el) return;
    var body = S.key ? drawThread() : drawList();
    S.el.innerHTML = '<div class="CI_root" data-ci-view="' + (S.key ? 'thread' : 'list') + '">' + body + '</div>' + drawSheet() + '<div class="X_sr" role="status" aria-live="polite">' + esc(S.live || '') + '</div>';
  }
  function focusSoon(sel) { try { var k = S.el.querySelector && S.el.querySelector(sel); if (k && k.focus) k.focus(); } catch (e) { /* focus is a courtesy */ } }

  // ------------------------------------------------------------------------------------------------ actions
  function load(quiet) {
    var ST = S; if (!ST) return Promise.resolve();
    if (!quiet && !ST.rows) draw();
    var finish = function (r) {
      if (S !== ST) return;
      ST.loading = false;
      var before = ST.key && ST.rows ? sigOf(ST.rows, ST.key) : null;
      if (r.ok && r.data && isArr(r.data.rows)) { ST.rows = r.data.rows; ST.err = ''; if (!ST.demo) keep = { rows: ST.rows, at: clock() }; reconcile(ST.rows, ST.demo); }
      else if (!ST.rows) ST.err = errText(r, 'list'); // a failed refresh never wipes what is already shown
      if (before !== null && ST.rows && !ST.err && before === sigOf(ST.rows, ST.key)) return; // the open chat has nothing new: no redraw, so focus and a half-read screen stay put
      draw();
    };
    if (ST.demo) { return Promise.resolve().then(function () { finish({ ok: true, data: { ok: true, rows: demoRows(clock()) } }); }); }
    if (!ST.client) { finish({ ok: false, status: 0, net: true }); return Promise.resolve(); }
    ST.loading = true;
    return callFn('staff-inbox-recent', {}).then(finish);
  }
  function open(key) { S.key = key; S.tkey = null; S.sheet = null; S.copied = ''; var g = curGuest(); if (g) S.tkey = g.last.thread_key; if (S.nav) S.nav('#limited/' + encodeURIComponent(key)); }
  function runDraft(ids, keepSheet) {
    var g = curGuest(), r = curRow(g); if (!r) return Promise.resolve();
    var ST = S, gen = ++ST.gen, sh = ST.sheet = { kind: 'draft', loading: true, err: '', retry: false, data: null, sel: 0, copied: false, ids: ids || null };
    draw(); focusSoon('#CI_ttl');
    var body = { thread_key: r.thread_key }; if (ids && ids.length) body.answer_ids = ids.slice(0, 8);
    var finish = function (res) {
      if (S !== ST || ST.gen !== gen || ST.sheet !== sh) return;
      sh.loading = false;
      if (res.ok && res.data && res.data.ok !== false) { sh.data = res.data; sh.sel = 0; say(optionsOf(res.data).length ? 'Draft ready' : ''); }
      else {
        sh.err = errText(res, 'draft'); sh.retry = !!(res.net || (res.status >= 500));
        if (res.code === 'thread_not_allowed' || res.status === 403 || res.code === 'bad_answer_ids') load(true); // the list moved: read it again
      }
      draw(); focusSoon('#CI_ttl');
    };
    if (ST.demo) return Promise.resolve().then(function () { finish(demoDraft(body)); });
    if (!online()) { finish({ ok: false, status: 0, net: true }); return Promise.resolve(); }
    return callFn('guest-reply-draft', body).then(finish);
  }
  function lastIdsFor(r) { var t = lastGuestTurn(r); return t ? [t.id] : null; }
  function copyDraft() {
    var g = curGuest(), r = curRow(g), sh = S.sheet; if (!r || !sh || !sh.data) return;
    var o = optionsOf(sh.data)[sh.sel]; if (!o) return;
    var ST = S;
    copyNow(o.text).then(function () {
      if (S !== ST) return;
      sh.copied = true; say('Copied'); logCopy(r, sh.data.need || r.need, o.label); draw();
    }, function () { if (S !== ST) return; sh.err = 'Copy did not work on this phone. Press and hold the text to copy it.'; sh.retry = false; draw(); });
  }
  function copyCloser() {
    var g = curGuest(), r = curRow(g); if (!r) return; var ST = S;
    copyNow(closerText(r)).then(function () { if (S !== ST) return; S.copied = 'closer:' + r.thread_key; say('Copied'); logCopy(r, 'ack', 'closer'); draw(); }, function () { /* the closer stays on screen to copy by hand */ });
  }
  function openTemplates() {
    var g = curGuest(), r = curRow(g); if (!r || !S.nav) return;
    try { window.T_TplCtx = { first_name: r.first_name, checkin_date: r.checkin_date, checkout_date: r.checkout_date, stay: r.stay, channel: r.channel, need: r.need, last_at: r.last_at }; } catch (e) { /* the screen then opens without a guest */ }
    S.nav('#templates/from-limited/' + encodeURIComponent(S.key)); // the Templates Back button reads this to come back to the chat
  }

  function onClick(ev) {
    var t = ev && ev.target && ev.target.closest ? ev.target.closest('[data-la]') : null; if (!t || !S) return;
    var a = t.getAttribute('data-la'), g, r;
    if (a === 'open') { if (ev.preventDefault) ev.preventDefault(); open(t.getAttribute('data-k')); draw(); focusSoon('[data-lh]'); return; }
    if (a === 'back') { S.key = null; S.tkey = null; S.sheet = null; if (S.nav) S.nav('#limited'); draw(); focusSoon('[data-lh]'); return; }
    if (a === 'reload') { S.err = ''; S.rows = null; load(); return; }
    if (a === 'tab') { S.tkey = t.getAttribute('data-t'); S.sheet = null; S.copied = ''; draw(); return; }
    if (a === 'tpl') { openTemplates(); return; }
    if (a === 'draft') { runDraft(null); return; }
    if (a === 'anyway') { r = curRow(); var ids = r && lastIdsFor(r); if (ids) runDraft(ids); return; }
    if (a === 'closer') { copyCloser(); return; }
    if (a === 'close') { S.sheet = null; draw(); focusSoon('[data-la="draft"],[data-la="anyway"],[data-la="closer"]'); return; }
    if (a === 'retry') { r = curRow(); runDraft(S.sheet && S.sheet.ids); return; }
    if (a === 'opt') { if (S.sheet) { S.sheet.sel = +t.getAttribute('data-i') || 0; S.sheet.copied = false; draw(); focusSoon('.CI_on'); } return; }
    if (a === 'copy') { copyDraft(); return; }
    if (a === 'change') {
      g = curGuest(); r = curRow(g); if (!r || !S.sheet) return;
      var shown = guestTurns(r).slice(-PICK_LAST), ticks = {}, ans = S.sheet.data && isArr(S.sheet.data.answers) ? S.sheet.data.answers : [];
      shown.forEach(function (x) { ticks[x.id] = ans.indexOf(x.id) >= 0; });
      S.sheet = { kind: 'pick', ticks: ticks }; draw(); focusSoon('#CI_ttl'); return;
    }
    if (a === 'redraft') {
      r = curRow(); if (!r || !S.sheet || S.sheet.kind !== 'pick') return;
      var picked = guestTurns(r).slice(-PICK_LAST).filter(function (x) { return S.sheet.ticks[x.id]; }).map(function (x) { return x.id; });
      if (picked.length) runDraft(picked);
    }
  }
  function onChange(ev) {
    var t = ev && ev.target; if (!S || !S.sheet || S.sheet.kind !== 'pick' || !t || !t.getAttribute) return;
    var id = t.getAttribute('data-lc'); if (id == null) return;
    S.sheet.ticks[id] = !!t.checked; draw(); focusSoon('[data-lc="' + id.replace(/"/g, '') + '"]');
  }
  function onKey(ev) { if (S && S.sheet && ev && ev.key === 'Escape') { S.sheet = null; draw(); } }

  // ------------------------------------------------------------------------------------------------ mount / unmount
  function mount(el, o) {
    if (S) unmount();
    o = o || {};
    S = { el: el, client: o.client || null, demo: !!o.demo, role: o.role, nav: typeof o.navigate === 'function' ? o.navigate : null, toast: o.toast, rows: null, err: '', key: null, tkey: null, sheet: null, copied: '', live: '', gen: 0, timers: [], loading: false };
    el.addEventListener('click', onClick); el.addEventListener('change', onChange); el.addEventListener('keydown', onKey);
    var fresh = keep && clock() - keep.at < KEEP_MS && !S.demo;
    if (fresh) S.rows = keep.rows;
    var sub = o.sub ? decodeURIComponentSafe(o.sub) : '';
    if (sub) { S.key = sub; if (S.rows) { var g = curGuest(); if (g) S.tkey = sub; else S.key = null; } }
    draw();
    var tick = setInterval(function () { if (S && !S.sheet && (typeof document === 'undefined' || document.visibilityState !== 'hidden')) load(true); }, LIST_EVERY);
    S.timers.push(tick); S.tick = tick;
    return load(!!S.rows).then(function () { // a thread key in the hash that is no longer one of her five goes back to the list
      if (S && S.key && S.rows && !curGuest()) { S.key = null; if (S.nav) S.nav('#limited'); draw(); }
      else if (S && S.key && !S.tkey) { var g2 = curGuest(); if (g2) { S.tkey = S.key; draw(); } }
    });
  }
  function decodeURIComponentSafe(s) { try { return decodeURIComponent(s); } catch (e) { return ''; } }
  function unmount() {
    var ST = S; if (!ST) return;
    S = null;
    ST.timers.forEach(function (t) { clearTimeout(t); clearInterval(t); });
    try { ST.el.removeEventListener('click', onClick); ST.el.removeEventListener('change', onChange); ST.el.removeEventListener('keydown', onKey); } catch (e) { /* gone with the screen */ }
  }
  var api = {
    mount: mount, unmount: unmount,
    reset: function () { keep = null; seenMem = undefined; demoSeeded = false; demoT0 = null; try { var st = store(); if (st) st.removeItem(SEEN_KEY); } catch (e) { /* none */ } try { if (typeof window !== 'undefined') window.T_TplCtx = null; } catch (e) { /* none */ } }, // the shell calls this on sign-out
    lib: { groupGuests: groupGuests, stateChip: stateChip, stayLabel: stayLabel, closerText: closerText, previewOf: previewOf, errText: errText, answersLine: answersLine, fmtListTime: fmtListTime, cleanRows: cleanRows, MAX_GUESTS: MAX_GUESTS, AIRBNB_NOTE: AIRBNB_NOTE },
    today: { read: todayRead, view: todayView, SEEN_KEY: SEEN_KEY },
    _setClock: function (f) { clock = f; }, _setCopy: function (f) { doCopy = f; }, _state: function () { return S; }, _keep: function () { return keep; }
  };
  if (typeof window !== 'undefined') window.X_Limited = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
