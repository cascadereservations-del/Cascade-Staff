/* Cascade Staff 3.2, lane X: Inbox. A native Messenger inbox for owner and admin: the list of Cassy conversations, the thread, a reply with the
   window countdown, a Cassy draft, "Let Cassy answer again", and a "tell me on this phone" switch. Reads and writes the SAME server data as the
   dashboard's Conversations page (admin-dashboard/app/src/features/guests/conversations-*.ts), through the same RPCs and Edge Functions.
   Telegram keeps running in parallel. Mounted by the shell: window.X_Inbox.mount(el, { client, demo, role, sub, propertyId, navigate, toast,
   haptic, pushKey, swReg }) at #inbox (sub '') and #inbox/<psid> (sub = psid); the shell re-mounts on a hash change.
   3.4.68: #inbox/airbnb and #inbox/airbnb:<reservation uuid> are the Airbnb source (draft and copy only, never a send).
   Guest text lives in memory only: nothing here writes it to storage, a log or a URL (the psid is the one thing in the hash).
   Only localStorage key: cs_x_filter. No build step; plain script; every top-level name is inside this closure. */
(function () {
  'use strict';

  // ------------------------------------------------------------------------------------------------ constants and pure helpers (tested)
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var HOUR = 3600000, DAY = 86400000;
  var REPLY_WINDOW_HOURS = 168;                    // conversations-window.ts:11 - 7 days with Meta's Human Agent tag; host-reply logic.ts:13 enforces it again
  var WINDOW_MS = REPLY_WINDOW_HOURS * HOUR;
  var MAX_TEXT = 1900;                             // host-reply logic.ts:14
  var NEAR_LIMIT = 1700, HISTORY_CAP = 32;         // count shows from 1,700; the server keeps 32 turns (logic.ts:15)
  var DRAFT_MAX = 4000;                            // guest-reply-draft logic.ts MAX_TEXT
  var HOST_HOLD_DAYS = 30;                         // D-317, messenger.ts HOST_HOLD_MS
  var HOST_SIGNOFF = /\n\n— .{1,40}, Cascade Hideaway\s*$/; // conversations-window.ts:9
  var MESSENGER_THREAD = 'https://www.facebook.com/messages/t/';
  var PAGE_INBOX = 'https://business.facebook.com/latest/inbox/all'; // lib.js MESSENGER_INBOX, used when window.CS is not there
  var RPC_TIMEOUT_MS = 30000, LIST_EVERY = 60000, THREAD_EVERY = 30000;
  var PSID_RE = /^[A-Za-z0-9_.:-]{1,64}$/;
  var DROPPED = 'The connection dropped before an answer came.';
  var NOT_SENT_OFFLINE = 'You are offline, so nothing was sent.';
  var CHECK_FIRST = 'Check Messenger before sending again.';

  var clock = function () { return Date.now(); };
  var recorded = {};                               // psid -> 'Dec 12–14', set when a booking is logged from this chat; memory only
  function ic24(n) { try { return typeof window !== 'undefined' && typeof window.ICON === 'function' ? window.ICON(n, 's24') : ''; } catch (e) { return ''; } }
  function ic(n) { try { return typeof window !== 'undefined' && typeof window.ICON === 'function' ? window.ICON(n, 's16') : ''; } catch (e) { return ''; } }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function canUse(role) { return role === 'owner' || role === 'admin'; }
  function isArr(a) { return Object.prototype.toString.call(a) === '[object Array]'; }

  // Asia/Manila is UTC+8 with no daylight saving
  function manilaParts(ms) { var d = new Date(ms + 8 * HOUR); return { y: d.getUTCFullYear(), mo: d.getUTCMonth(), d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes() }; }
  function fmtTime(ms) { var p = manilaParts(ms), h12 = p.h % 12 || 12; return h12 + ':' + pad2(p.mi) + ' ' + (p.h >= 12 ? 'pm' : 'am'); }
  function fmtStamp(ts) { var ms = Date.parse(ts); if (!isFinite(ms)) return ''; var p = manilaParts(ms); return p.d + ' ' + MON[p.mo] + ', ' + fmtTime(ms); }
  function dayKey(ms) { var p = manilaParts(ms); return p.y * 10000 + p.mo * 100 + p.d; }
  function fmtListTime(ts, nowMs) { // today: the time; yesterday: the word; older: the date
    var ms = Date.parse(ts); if (!isFinite(ms)) return '';
    if (dayKey(ms) === dayKey(nowMs)) return fmtTime(ms);
    if (dayKey(ms) === dayKey(nowMs - DAY)) return 'Yesterday';
    var p = manilaParts(ms); return p.d + ' ' + MON[p.mo];
  }

  // ---- the reply window: a port of conversations-window.ts (pinned to its fixture cases in tests) ----
  function replyWindow(history, nowMs, windowMs) {
    var last = 0, w = windowMs == null ? WINDOW_MS : windowMs, list = isArr(history) ? history : [];
    for (var i = 0; i < list.length; i++) {
      var t = list[i]; if (!t || t.role !== 'guest') continue;
      var ms = Date.parse(t.at); if (isFinite(ms) && ms > last) last = ms;
    }
    if (!last) return { open: false, lastGuestAt: null, closesAt: null, msLeft: 0 };
    var left = Math.max(0, last + w - nowMs);
    return { open: left > 0, lastGuestAt: new Date(last).toISOString(), closesAt: new Date(last + w).toISOString(), msLeft: left };
  }
  function windowLeft(msLeft) {
    if (msLeft <= 0) return null;
    var mins = Math.max(1, Math.floor(msLeft / 60000)), d = Math.floor(mins / 1440), h = Math.floor((mins % 1440) / 60), m = mins % 60;
    if (d > 0) return h ? d + ' d ' + h + ' h' : d + ' d';
    if (h > 0) return m ? h + ' h ' + m + ' min' : h + ' h';
    return m + ' min';
  }
  function windowShort(msLeft) { var d = Math.floor(msLeft / DAY); return d >= 1 ? d + (d === 1 ? ' day' : ' days') : windowLeft(msLeft) || ''; }
  function windowSentence(msLeft) { var l = windowLeft(msLeft); return l ? 'You can reply for ' + l + ' more' : 'The reply window has closed'; }
  function windowLastHour(msLeft) { return msLeft > 0 && msLeft < HOUR; }
  function speakerOf(t) { if (t.role === 'guest') return 'guest'; return HOST_SIGNOFF.test(t.text == null ? '' : String(t.text)) ? 'host' : 'cassy'; }
  function turnRisk(t) { var re = t && t.route && t.route.re; return t && t.role === 'guest' && typeof re === 'string' && re && re !== 'routine' ? re : null; }
  function buildTimeline(history, handoffs) {
    var pending = (isArr(handoffs) ? handoffs.slice() : []).sort(function (a, b) { return Date.parse(a.created_at) - Date.parse(b.created_at); }), out = [];
    function flushBefore(ms) { while (pending.length && Date.parse(pending[0].created_at) < ms) { var h = pending.shift(); out.push({ kind: 'handoff', handoff: h, key: 'h-' + h.id }); } }
    (isArr(history) ? history : []).filter(function (t) { return t && typeof t.text === 'string'; }).forEach(function (t, i) {
      var ms = Date.parse(t.at); if (isFinite(ms)) flushBefore(ms);
      out.push({ kind: 'turn', turn: t, key: 't-' + i });
    });
    pending.forEach(function (h) { out.push({ kind: 'handoff', handoff: h, key: 'h-' + h.id }); });
    return out;
  }
  function newestOpenHandoff(handoffs) {
    var open = (isArr(handoffs) ? handoffs : []).filter(function (h) { return h && h.status === 'open'; });
    return open.length ? open.reduce(function (a, b) { return Date.parse(b.created_at) > Date.parse(a.created_at) ? b : a; }) : null;
  }

  // ---- conversation state chips: glyph + words, never colour alone ----
  function holdLeft(untilTs, nowMs) { var u = Date.parse(untilTs); return isFinite(u) && u > nowMs ? u - nowMs : 0; }
  function daysLeftWords(ms) { var d = Math.ceil(ms / DAY); return d <= 1 ? (ms < DAY ? 'less than a day left' : '1 day left') : d + ' days left'; }
  function stateChips(openHandoffs, humanUntil, nowMs) {
    var out = [], hold = holdLeft(humanUntil, nowMs);
    if (openHandoffs > 0) out.push({ k: 'needs', glyph: '●', word: 'Needs you' });
    if (hold > 0) out.push({ k: 'hold', glyph: '◐', word: 'You are handling', extra: daysLeftWords(hold) });
    if (!out.length) out.push({ k: 'cassy', glyph: '○', word: 'Cassy is answering' });
    return out;
  }
  function normRow(r) {
    if (!r || typeof r.psid !== 'string' || !PSID_RE.test(r.psid)) return null;
    return { psid: r.psid, psid_short: String(r.psid_short || ''), guest_name: r.guest_name ? String(r.guest_name) : null, updated_at: r.updated_at || null, last_role: r.last_role || null,
      last_text: r.last_text == null ? '' : String(r.last_text), last_guest_at: r.last_guest_at || null, open_handoffs: Math.max(0, +r.open_handoffs || 0), needs_reply: typeof r.needs_reply === 'boolean' ? r.needs_reply : null, human_until: r.human_until || null, last_risk: r.last_risk || null };
  }
  function normThread(t) {
    if (!t || typeof t !== 'object') return null;
    return { psid: String(t.psid || ''), psid_short: String(t.psid_short || ''), guest_name: t.guest_name ? String(t.guest_name) : null, updated_at: t.updated_at || null, human_until: t.human_until || null, last_risk: t.last_risk || null, needs_reply: typeof t.needs_reply === 'boolean' ? t.needs_reply : null,
      last_host_at: typeof t.last_host_at === 'string' && isFinite(Date.parse(t.last_host_at)) ? t.last_host_at : null, // 3.4.82: absent on an older server
      history: isArr(t.history) ? t.history.filter(function (x) { return x && (x.role === 'guest' || x.role === 'bot'); }) : [], handoffs: isArr(t.handoffs) ? t.handoffs.filter(function (x) { return x && x.id; }) : [] };
  }
  // 3.4.82 (contract 6): has someone already answered this guest? answeredAt = the newest of the server's last_host_at, the newest host turn in the history
  // (a bot-role turn with a person's signoff, speakerOf), and a handoff answered by a person (status sent, resolved_by, resolved_at). Shown only when it is at or after
  // the guest's last turn. Never guessed from human_until. inHistory = the history holds that very reply, so "Read reply" can scroll to it.
  function answeredOf(d) {
    if (!d || typeof d !== 'object') return null;
    var hist = isArr(d.history) ? d.history : [], hostMs = 0, best = 0, i, ms, lg = replyWindow(hist, 0).lastGuestAt;
    for (i = 0; i < hist.length; i++) { var t = hist[i]; if (!t || t.own || t.role === 'guest' || speakerOf(t) !== 'host') continue; ms = Date.parse(t.at); if (isFinite(ms) && ms > hostMs) hostMs = ms; }
    best = hostMs;
    ms = Date.parse(d.last_host_at); if (isFinite(ms) && ms > best) best = ms;
    (isArr(d.handoffs) ? d.handoffs : []).forEach(function (h) { if (!h || h.status !== 'sent' || !h.resolved_by) return; var r = Date.parse(h.resolved_at); if (isFinite(r) && r > best) best = r; });
    if (!best || best < (lg ? Date.parse(lg) : 0)) return null;
    return { ms: best, at: new Date(best).toISOString(), hostMs: hostMs, inHistory: hostMs > 0 && Math.abs(hostMs - best) <= 1000 };
  }
  // "Answered at 8:05 am" for today, "Answered Dec 3, 8:05 am" for another day (Manila)
  function fmtAnswered(ms, nowMs) {
    if (!isFinite(ms)) return '';
    if (dayKey(ms) === dayKey(nowMs)) return 'Answered at ' + fmtTime(ms);
    var p = manilaParts(ms); return 'Answered ' + MON[p.mo] + ' ' + p.d + ', ' + fmtTime(ms);
  }
  // 3.4.82 (contract 10): our own reply is known by equality: the server time host-reply gave back (sent_at) is in the set; no words, no clocks.
  function ownAdd(psid, ms) { var a = ansOwn[psid] || (ansOwn[psid] = []); if (a.indexOf(ms) < 0) a.push(ms); while (a.length > ANS_OWN_CAP) a.shift(); }
  function displayName(o) { return (o && o.guest_name) || 'Guest ' + (o && o.psid_short ? o.psid_short : ''); }
  // QoL: the chats that need the host come first, then the newest. Stable for equal rows.
  // D-463: the server's needs_reply when the row carries it (so this count equals Needs action), else the old rule (an open handoff).
  function rowNeeds(r) { return r && typeof r.needs_reply === 'boolean' ? r.needs_reply : !!(r && r.open_handoffs > 0); }
  function sortRows(rows) {
    return (isArr(rows) ? rows : []).map(function (r, i) { return { r: r, i: i }; }).sort(function (a, b) {
      var an = rowNeeds(a.r) ? 1 : 0, bn = rowNeeds(b.r) ? 1 : 0; if (an !== bn) return bn - an;
      var at = Date.parse(a.r.updated_at) || 0, bt = Date.parse(b.r.updated_at) || 0; return bt !== at ? bt - at : a.i - b.i;
    }).map(function (x) { return x.r; });
  }
  // QoL: "closes in N" on a list row, only when the window is open and under a day from closing (the rows that are about to slip away)
  function rowWindowChip(lastGuestAt, nowMs) {
    if (!lastGuestAt) return null;
    var w = replyWindow([{ role: 'guest', at: lastGuestAt }], nowMs);
    return w.open && w.msLeft < DAY ? { k: 'wclose', glyph: '◔', word: 'Reply window closes in ' + windowLeft(w.msLeft) } : null;
  }
  // QoL: quick replies. They only fill the box. House times come from the shell's setting; the fallback is defined here once (12:00 noon out, 2:00 pm in).
  var HOUSE_FALLBACK = (typeof window !== 'undefined' && window.CS && window.CS.A_HOUSE_FALLBACK) || { check_out: '12:00', check_in: '14:00' }; // the literal exists only for node tests; the shell's lib.js defines it once
  function clock12(hhmm) { var m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '')); if (!m || +m[1] > 23 || +m[2] > 59) return null; var h = +m[1]; if (h === 12 && m[2] === '00') return '12:00 noon'; return (h % 12 || 12) + ':' + m[2] + ' ' + (h >= 12 ? 'pm' : 'am'); }
  function quickReplies(ht) {
    var out = clock12(ht && ht.check_out) || clock12(HOUSE_FALLBACK.check_out), inn = clock12(ht && ht.check_in) || clock12(HOUSE_FALLBACK.check_in);
    return [
      { label: 'Checking now', short: 'Checking', text: 'Thank you so much for your message. We are looking into this for you now and will get back to you shortly.' },
      { label: 'Check-in time', short: 'Check-in', text: 'Check-in begins at ' + inn + ', and we look forward to welcoming you. If an earlier arrival would help, please let us know your time and we will gladly check what is possible.' },
      { label: 'Check-out time', short: 'Check-out', text: 'Check-out is at ' + out + '. If a later departure would make your day easier, please let us know and we will happily check what is possible for you.' }
    ];
  }

  // The newest run of guest messages (guests send three short ones in a row), the text Cassy drafts an answer to. Last 4,000 characters at most.
  function lastGuestText(history) {
    var list = isArr(history) ? history : [], end = list.length - 1;
    while (end >= 0 && !(list[end] && list[end].role === 'guest' && typeof list[end].text === 'string' && list[end].text.trim())) end--;
    if (end < 0) return '';
    var start = end; while (start > 0 && list[start - 1] && list[start - 1].role === 'guest' && typeof list[start - 1].text === 'string' && list[start - 1].text.trim()) start--;
    var s = list.slice(start, end + 1).map(function (t) { return t.text.trim(); }).join('\n');
    return s.length > DRAFT_MAX ? s.slice(s.length - DRAFT_MAX) : s;
  }
  // ---- 3.4.67: Cassy draft by psid. The server (guest-reply-draft) names messages by id, so the app rebuilds the same ids to know what a draft answers ----
  // index.ts takes history.slice(-8); cascade-core/inbox-recent.ts buildRow gives each turn the id <base36 ms of at>-<first 6 hex of SHA-256 of its text>
  // ("-2" for a repeat), drops empty turns, keeps the last 6 and cuts each to 500 characters. Anything this gets wrong ends in "the chat changed", never in a draft.
  var SERVER_RAW = 8, SERVER_TURNS = 6, SERVER_CHARS = 500, PICK_LAST = 4;
  function serverSrc(history) {
    var seen = {};
    return (isArr(history) ? history : []).slice(-SERVER_RAW).map(function (h) {
      var raw = String(h && h.text != null ? h.text : ''), at = String(h && h.at != null ? h.at : ''), k = JSON.stringify([at, raw]);
      seen[k] = (seen[k] || 0) + 1;
      return { key: k + seen[k], from: h && h.role === 'guest' ? 'guest' : 'host', raw: raw, text: raw.slice(0, SERVER_CHARS), at: at };
    });
  }
  function serverKept(list) { return list.filter(function (t) { return t.raw.trim(); }).slice(-SERVER_TURNS); }
  function winTurns(history) { return serverKept(serverSrc(history)); }
  function guestsOf(turns) { return turns.filter(function (t) { return t.from === 'guest' && String(t.text).trim(); }); } // the server drops a turn that is blank after its cut
  function sigOfTurns(turns) { return JSON.stringify(turns.map(function (t) { return t.key; })); }
  function subtle() { var c = typeof crypto !== 'undefined' ? crypto : typeof window !== 'undefined' ? window.crypto : null; return c && c.subtle && typeof TextEncoder !== 'undefined' ? c.subtle : null; } // https and localhost only
  function withIds(history) {
    var src = serverSrc(history), sc = subtle();
    return Promise.all(src.map(function (t) { return sc.digest('SHA-256', new TextEncoder().encode(t.raw)); })).then(function (sums) {
      var seen = {};
      src.forEach(function (t, i) {
        var ms = Date.parse(t.at), base = (isFinite(ms) ? ms.toString(36) : '0') + '-' + Array.prototype.map.call(new Uint8Array(sums[i]).slice(0, 3), function (b) { return (b < 16 ? '0' : '') + b.toString(16); }).join('');
        seen[base] = (seen[base] || 0) + 1; t.id = seen[base] > 1 ? base + '-' + seen[base] : base;
      });
      return serverKept(src);
    });
  }
  // the server's guest_text: the answered turns joined, without a leading "airbnb:" / "messenger:" marker (telegram-cassy/draft.ts draftPlatform)
  function guestTextOf(turns) { return turns.map(function (t) { return t.text; }).join('\n').replace(/^\s*(airbnb|messenger)\s*(?:[:\-\u2013]\s*|\n\s*|$)/i, '').trim(); }
  // The turns a draft answers, or null when its ids or its guest_text are not exactly the messages asked for (want = the ticked turns; null = the server chose)
  function answeredTurns(d, list, want) {
    var ids = d && isArr(d.answers) ? d.answers : [];
    var got = guestsOf(list).filter(function (t) { return ids.indexOf(t.id) >= 0; });
    if (!ids.length || got.length !== ids.length) return null;
    if (want && (want.length !== got.length || !want.every(function (t) { return ids.indexOf(t.id) >= 0; }))) return null;
    return guestTextOf(got) === String(d.guest_text == null ? '' : d.guest_text).trim() ? got : null;
  }
  function cut(s, n) { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trim() + '…' : s; }
  function answersLine(turns) { return turns.length ? '“' + cut(turns[0].text, 60) + '”' + (turns.length > 1 ? ' + ' + (turns.length - 1) + ' more' : '') : ''; }
  // the cleaner screen's code-written closer (X_limited.js closerText; a test holds the two together). The owner thread has no stay dates: unknown stay gets neutral words.
  function closerText(r) {
    var n = (r && r.first_name) || 'Guest';
    if (!r || !r.stay) return 'You are very welcome, ' + n + '. We are here if you need anything.';
    return r.stay === 'left' ? 'Thank you for staying with Cascade Hideaway, ' + n + '. We hope to welcome you again.' : 'Welcome home, ' + n + '. We hope you have a restful stay, and we are here if you need anything.';
  }
  // a first name for a template: "SURNAME, Given" takes the part after the comma (inbox-recent.ts firstNameOf); '' leaves the placeholder
  function tplFirstName(v) {
    var raw = String(v == null ? '' : v).trim(), given = raw.indexOf(',') >= 0 ? raw.split(',').slice(1).join(' ').trim() : raw;
    var w = (given.split(/\s+/)[0] || '').replace(/[^\p{L}'’.-]/gu, '').slice(0, 30);
    return w === 'Guest' ? '' : w;
  }

  // After an answer we could not read: is our reply already in the thread? (a host turn newer than sinceMs whose words start with what we sent)
  function repliedAlready(history, text, sinceMs) {
    var want = String(text || '').trim(), list = isArr(history) ? history : [];
    for (var i = list.length - 1; i >= 0; i--) {
      var t = list[i]; if (!t || t.role !== 'bot') continue;
      var ms = Date.parse(t.at); if (isFinite(ms) && ms >= sinceMs - 10 * 60000 && speakerOf(t) === 'host' && String(t.text).indexOf(want) === 0) return true;
    }
    return false;
  }

  // ---- host-reply refusals in plain words: host-reply logic.ts and conversations-api.ts:44 REPLY_ERRORS ----
  var SEND_NOTHING = {
    authentication_required: 'Sign in again, then send. Nothing was sent.',
    invalid_or_expired_session: 'Your session expired. Sign in again, then send. Nothing was sent.',
    staff_access_denied: 'Only an owner or admin can reply to guests from here. Nothing was sent.',
    explicit_send_required: 'The reply was not sent. Tap Send reply to send it.',
    invalid_text: 'Write a reply first. Nothing was sent.',
    text_too_long: 'The reply is too long for one Messenger message. Shorten it. Nothing was sent.',
    invalid_psid: 'This conversation could not be found. Nothing was sent.',
    invalid_handoff_id: 'That handoff could not be found. Refresh and try again. Nothing was sent.',
    thread_not_found: 'This conversation no longer exists. Nothing was sent.',
    handoff_not_found: 'That handoff no longer exists. Refresh and try again. Nothing was sent.',
    handoff_not_open: 'Someone already answered this handoff. Nothing was sent. The conversation was refreshed.',
    duplicate_reply: 'This exact reply was just sent, so nothing was sent again. The conversation was refreshed.',
    reply_window_closed: 'The reply window has closed. Nothing was sent. Reply from the Page inbox in Messenger instead.',
    messenger_refused: 'Messenger did not accept the reply, so nothing was sent and nothing was marked. Try again in a minute.',
    host_reply_unavailable: 'Sending is not available right now. Nothing was sent.'
  };
  // A result {status, code, net}: what to tell the host and whether the reply might have reached the guest.
  function sendOutcome(r) {
    if (r.net) return { maybe: true, text: 'The connection dropped before an answer came, so the reply may have been sent. ' + CHECK_FIRST };
    if (r.code && SEND_NOTHING[r.code]) return { maybe: false, text: SEND_NOTHING[r.code], refresh: r.code === 'handoff_not_open' || r.code === 'duplicate_reply' || r.code === 'reply_window_closed' || r.code === 'thread_not_found' || r.code === 'handoff_not_found' };
    if (r.status >= 500) return { maybe: true, text: 'The server did not answer properly, so the reply may have been sent. ' + CHECK_FIRST };
    if (r.status === 401 || r.status === 403) return { maybe: false, text: 'Your session expired or this account may not reply. Sign in again, then send. Nothing was sent.' };
    return { maybe: false, text: 'The reply was not sent.' };
  }
  // guest-reply-api.ts:31 ERRORS: the draft is read-only, so every failure says nothing was sent and a repeat is safe
  var DRAFT_ERR = {
    authentication_required: 'Sign in again, then try once more.', invalid_or_expired_session: 'Your session expired. Sign in again, then try once more.',
    staff_access_denied: 'Only owner and admin accounts can draft guest replies.', empty: 'There is no guest message to answer.',
    too_long: 'That guest message is too long to draft from.', no_guest_message: 'No guest message could be found to answer.',
    draft_failed: 'Cassy could not write a draft just now. Please try again in a minute.',
    thread_not_allowed: 'Cassy could not open this chat for a draft. Refresh, then try again. Nothing was sent.'
  };
  var CHAT_CHANGED = 'The chat changed, so no draft is shown. Pick the messages again. Nothing was sent.';
  var NO_SUBTLE = 'This browser cannot ask for a draft. Open the app over its secure (https) address. Nothing was sent.';
  function draftError(r) {
    if (r.net) return DROPPED + ' Nothing was sent. You can ask for the draft again.';
    if (r.code && DRAFT_ERR[r.code]) return DRAFT_ERR[r.code];
    if (r.status === 401) return DRAFT_ERR.invalid_or_expired_session; if (r.status === 403) return DRAFT_ERR.staff_access_denied;
    return 'Cassy could not draft a reply this time. Please try again in a minute.';
  }
  // 1 to 3 options: response.options [{label,text}], else response.replies [text]
  function draftOptions(d) {
    var out = [];
    if (d && isArr(d.options)) d.options.forEach(function (o) { if (o && typeof o.text === 'string' && o.text.trim() && out.length < 3) out.push({ label: String(o.label || 'Draft'), text: o.text.trim() }); });
    if (!out.length && d && isArr(d.replies)) d.replies.forEach(function (t, i) { if (typeof t === 'string' && t.trim() && out.length < 3) out.push({ label: i ? 'Short' : 'Warm', text: t.trim() }); });
    return out;
  }
  function resumeOutcome(res) {
    var d = res && res.data;
    if (res && res.error) return { ok: false, text: isMissing(res.error) ? 'This is not on the server yet. Nothing changed.' : isDenied(res.error) ? 'Your account is not allowed to do this. Nothing changed.' : isOffline(res.error) ? DROPPED + ' Nothing changed. Tap again; a repeat is safe.' : 'That did not work, so nothing changed. Try again.' };
    if (d && d.ok === true) return { ok: true };
    if (d && d.outcome === 'denied') return { ok: false, text: 'Your account is not allowed to do this. Nothing changed.' };
    if (d && d.outcome === 'not_found') return { ok: false, text: 'This conversation no longer exists. Nothing changed.' };
    return { ok: false, text: 'That did not work, so nothing changed. Try again.' };
  }

  // ---- errors from the data layer ----
  function errText(e) { return String(e && (e.message || e.details || e.code) || ''); }
  function isMissing(e) { return !!e && (e.code === 'PGRST202' || e.status === 404 || /PGRST202|could not find the function|not.?found/i.test(errText(e))); }
  function isDenied(e) { return !!e && (e.code === '42501' || e.status === 401 || e.status === 403 || /only an owner|permission denied|not authori|jwt|42501/i.test(errText(e))); }
  function isOffline(e) { return !!e && !isDenied(e) && !isMissing(e) && (e.status === 0 || e.name === 'FunctionsFetchError' || /timeout|failed to fetch|network|load failed|abort/i.test(errText(e))); }

  // ---- s135: the guest guide source (guide v8 in-guide messages). Pure helpers first, all tested. Guest text is escaped with esc() into text nodes: no raw HTML ever. ----
  var GUIDE_RULE = 'Never send door codes or payment details here. Use Airbnb messages for those.';
  var GUIDE_MAX = 1000;                            // client-side cap on one reply (the server has the last word)
  var GUIDE_RETRY_MS = 1500;                       // one automatic retry of an uncertain send, same client_msg_id
  var GUIDE_CACHE_MS = 120000;
  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var GUIDE_SUB = /^guide:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
  var CMID_RE = /^[A-Za-z0-9_-]{8,80}$/;
  // the guide RPCs are "not released" only for a missing function: a plain "not found" answer from a released one is a missing thread
  function isFnMissing(e) { return !!e && (e.code === 'PGRST202' || e.status === 404 || /PGRST202|could not find the function/i.test(errText(e))); }
  function dateOnly(v) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? m[1] + '-' + m[2] + '-' + m[3] : null; }
  function gRow(r) { // one row of staff_guide_threads_v1
    if (!r || typeof r.id !== 'string' || !UUID_RE.test(r.id)) return null;
    var l = r.last && typeof r.last === 'object' && r.last.body != null ? r.last : null;
    return { id: r.id.toLowerCase(), guest_label: r.guest_label ? String(r.guest_label) : 'Guest', channel: r.channel === 'airbnb' ? 'airbnb' : 'direct', status: r.status === 'resolved' ? 'resolved' : 'open',
      checkin_date: dateOnly(r.checkin_date), checkout_date: dateOnly(r.checkout_date), last_guest_at: r.last_guest_at || null, last_staff_at: r.last_staff_at || null,
      unread: Math.max(0, Math.floor(+r.unread || 0)), last: l ? { from: l.from === 'staff' ? 'staff' : 'guest', body: String(l.body), at: l.at || null } : null };
  }
  function gRows(data) { return isArr(data) ? data.map(gRow).filter(Boolean) : null; } // null when the answer is not a list at all
  function gMsg(m, i) {
    if (!m || m.body == null) return null;
    return { id: m.id == null ? 'm' + i : String(m.id), from: m.from === 'staff' ? 'staff' : 'guest', body: String(m.body), at: m.at || null, staff_user_id: m.staff_user_id || null };
  }
  function gThread(res) { // staff_guide_thread_v1 -> { thread, messages } or null
    if (!res || typeof res !== 'object' || !res.thread) return null;
    var th = gRow(Object.assign({ id: res.thread.id }, res.thread)); if (!th) return null;
    return { thread: th, messages: isArr(res.messages) ? res.messages.map(gMsg).filter(Boolean) : [] };
  }
  function gLastAt(r) { var best = 0; [r.last_guest_at, r.last_staff_at, r.last && r.last.at].forEach(function (t) { var ms = Date.parse(t); if (isFinite(ms) && ms > best) best = ms; }); return best ? new Date(best).toISOString() : null; }
  // chats with something unread first, then the newest activity; stable for equal rows
  function gSort(rows) {
    return (isArr(rows) ? rows : []).map(function (r, i) { return { r: r, i: i }; }).sort(function (a, b) {
      var au = a.r.unread > 0 ? 1 : 0, bu = b.r.unread > 0 ? 1 : 0; if (au !== bu) return bu - au;
      var at = Date.parse(gLastAt(a.r)) || 0, bt = Date.parse(gLastAt(b.r)) || 0; return bt !== at ? bt - at : a.i - b.i;
    }).map(function (x) { return x.r; });
  }
  function gUnreadTotal(rows) { return (isArr(rows) ? rows : []).reduce(function (n, r) { return n + r.unread; }, 0); }
  function gDay(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '')); return m ? { d: +m[3], mo: +m[2] - 1 } : null; }
  function gStay(r) { // "12 to 15 Dec", "28 Dec to 2 Jan", "From 12 Dec", "" when there are no dates
    var a = gDay(r && r.checkin_date), b = gDay(r && r.checkout_date);
    if (a && b) return a.mo === b.mo ? a.d + ' to ' + b.d + ' ' + MON[b.mo] : a.d + ' ' + MON[a.mo] + ' to ' + b.d + ' ' + MON[b.mo];
    if (a) return 'From ' + a.d + ' ' + MON[a.mo];
    if (b) return 'Until ' + b.d + ' ' + MON[b.mo];
    return '';
  }
  function gRel(ts, nowMs_) { // relative: Just now, 5 min ago, 3 h ago, then the list-time words
    var ms = Date.parse(ts); if (!isFinite(ms)) return '';
    var diff = nowMs_ - ms; if (diff < 0) diff = 0;
    if (diff < 60000) return 'Just now';
    if (diff < HOUR) return Math.floor(diff / 60000) + ' min ago';
    if (diff < DAY) return Math.floor(diff / HOUR) + ' h ago';
    return fmtListTime(ts, nowMs_);
  }
  function gCmid(rand) { // the idempotency key of one send: 8 to 80 characters (server rule), new for every message
    var hex = '', f = typeof rand === 'function' ? rand : function () { return Math.floor(Math.random() * 16); };
    for (var i = 0; i < 32; i++) hex += (f() & 15).toString(16);
    return 'gm-' + hex;
  }
  function gReplyArgs(threadId, body, cmid) { return { p_thread_id: threadId, p_body: body, p_client_msg_id: cmid }; }
  // one reply answer -> { ok, id, at, already } | { ok: false, retry, text }. A retry is only worth it when the answer may simply not have arrived.
  function gReplyOutcome(res) {
    var e = res && res.error, d = res && res.data;
    if (e) {
      if (isDenied(e)) return { ok: false, retry: false, kind: 'denied', text: 'Your account cannot reply to guide messages.' };
      if (isFnMissing(e)) return { ok: false, retry: false, kind: 'missing', text: 'Guide messages are not on the server yet.' };
      if (isOffline(e) || (+e.status >= 500)) return { ok: false, retry: true, kind: 'offline', text: 'The connection dropped, so this may not have been sent.' };
      return { ok: false, retry: false, kind: 'other', text: 'The server did not accept this reply.' };
    }
    if (d && d.ok === true) return { ok: true, id: d.id == null ? '' : String(d.id), at: d.at || null, already: !!d.already };
    if (d && d.ok === false && d.reason === 'rate') return { ok: false, retry: false, kind: 'rate', text: 'Too many replies in this chat in the last hour. Try again later.' }; // 60 staff replies per thread per hour; the draft stays
    if (d && d.ok === false) return { ok: false, retry: false, kind: 'other', text: 'The server did not accept this reply.' };
    return { ok: false, retry: true, kind: 'offline', text: 'No answer came back, so this may not have been sent.' };
  }
  // The server list is the truth. A local message that is not on it yet stays (sending or failed); one the server already has (answer lost on the way) is dropped.
  function gMerge(serverMsgs, locals) {
    var out = (serverMsgs || []).slice();
    (locals || []).forEach(function (m) {
      var onRecord = !!m.id && out.some(function (s) { return s.id === m.id; }); // matched by the id staff_guide_reply_v1 returned, never by words and time
      if (!onRecord) out.push({ id: 'local:' + m.cmid, from: 'staff', body: m.body, at: m.at, staff_user_id: null, local: m });
    });
    return out;
  }
  // The Guide source is shown only once the list RPC has answered with a list. A missing function or a refusal hides it for good (this visit), without a word.
  // Only a missing function (PGRST202 / 404) or a 42501 refusal on the LIST call hides it. A 401 or JWT error is an expired sign-in: temporary, the source stays.
  function isAuthExpired(e) { return !!e && (e.status === 401 || /jwt/i.test(errText(e))) && e.code !== '42501'; }
  function gAvail(res) { if (res && res.error) return !isAuthExpired(res.error) && (isFnMissing(res.error) || res.error.code === '42501') ? false : null; return isArr(res && res.data) ? true : false; }

  // ---- links ----
  function threadUrl(psid) { return PSID_RE.test(String(psid || '')) ? MESSENGER_THREAD + encodeURIComponent(psid) : null; }
  function pageInboxUrl() { try { if (typeof window !== 'undefined' && window.CS && typeof window.CS.MESSENGER_INBOX === 'string') return window.CS.MESSENGER_INBOX; } catch (e) { /* use the constant */ } return PAGE_INBOX; }

  // ---- push (the card at the top of the list) ----
  function pushSupport() { // 'unsupported' | 'needs_install' (iPhone outside the Home Screen app) | 'blocked' | 'ready' - the same cases as pay/C_push.js
    var nav = typeof navigator !== 'undefined' ? navigator : {}, win = typeof window !== 'undefined' ? window : {};
    var ios = /iphone|ipad|ipod/i.test(String(nav.userAgent || ''));
    var standalone = !!(nav.standalone || (win.matchMedia && win.matchMedia('(display-mode: standalone)').matches));
    if (ios && !standalone) return 'needs_install';
    if (!('serviceWorker' in nav) || !('PushManager' in win) || !('Notification' in win)) return 'unsupported';
    if (win.Notification && win.Notification.permission === 'denied') return 'blocked';
    return 'ready';
  }
  function keyBytes(k) {
    if (k && typeof k !== 'string') return k; // already bytes
    var s = String(k).replace(/-/g, '+').replace(/_/g, '/'); s += '='.repeat((4 - s.length % 4) % 4);
    var bin = atob(s), out = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out;
  }
  function b64u(buf) { var b = new Uint8Array(buf), s = ''; for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  // pay/C_push.js:34 C_args plus the topic: the arguments of staff_push_subscribe_v1
  function subscribeArgs(sub, userAgent) {
    var j = sub.toJSON ? sub.toJSON() : {}, k = j.keys || {};
    return { p_endpoint: sub.endpoint, p_p256dh: k.p256dh || (sub.getKey ? b64u(sub.getKey('p256dh')) : ''), p_auth: k.auth || (sub.getKey ? b64u(sub.getKey('auth')) : ''), p_user_agent: String(userAgent || '').slice(0, 200), p_topics: ['inbox'] };
  }
  var PUSH_WORDS = {
    off: 'Tell me on this phone when a guest writes', on: 'You will be told on this phone when a guest writes',
    needs_install: 'To get a message on this phone, add Cascade Staff to your Home Screen first, then open it from there.',
    blocked: 'Messages are blocked for this app. Turn them on in your phone settings, then come back.',
    failed: 'That did not work, so nothing changed. Try again.', not_configured: 'Phone messages are not switched on yet. ' + ((typeof window !== 'undefined' && window.CS && window.CS.N_ask) ? window.CS.N_ask() : 'Ask the owner.') + '',
    lock: 'The lock screen will say only "A guest wrote on Messenger". It never shows a name or a message.'
  };

  // ------------------------------------------------------------------------------------------------ demo data (no network)
  function demoData(nowMs) {
    var iso = function (agoMin) { return new Date(nowMs - agoMin * 60000).toISOString(); };
    var h1 = [{ role: 'guest', text: 'Hi, is early check-in possible tomorrow?', at: iso(95) }, { role: 'bot', text: 'Check-in starts at 2:00 pm. Let me ask the host about earlier.', at: iso(94) }, { role: 'guest', text: 'We land at 9 am, so anything earlier helps.', at: iso(40) }];
    var h2 = [{ role: 'guest', text: 'What is the wifi password?', at: iso(60 * 20) }, { role: 'bot', text: 'The wifi name and password are on the card by the door and in your guide.', at: iso(60 * 20 - 1) }];
    var h3 = [{ role: 'guest', text: 'Can we extend one night?', at: iso(60 * 30) }, { role: 'bot', text: 'Yes, we can look at that.\n\n— Sample Host, Cascade Hideaway', at: iso(60 * 29) }];
    var h4 = [{ role: 'guest', text: 'Thank you for the stay.', at: iso(60 * 24 * 9) }, { role: 'bot', text: 'We hope to host you again.', at: iso(60 * 24 * 9 - 2) }];
    var mk = function (psid, short, name, hist, hand, until, risk) { return { psid: psid, psid_short: short, guest_name: name, updated_at: hist[hist.length - 1].at, human_until: until, last_risk: risk || null, history: hist, handoffs: hand }; };
    var threads = [
      mk('demo-1', 'a1b2c3d4', 'Sample Guest A', h1, [{ id: 'demo-h1', status: 'open', risk: 'priority', guest_text: h1[2].text, sent_text: null, resolved_by: null, resolved_at: null, created_at: iso(39) }], null, 'priority'),
      mk('demo-2', 'b2c3d4e5', 'Sample Guest B', h2, [], null),
      mk('demo-3', 'c3d4e5f6', 'Sample Guest C', h3, [], new Date(nowMs + 29 * DAY).toISOString()),
      mk('demo-4', 'd4e5f6a7', 'Sample Guest D', h4, [], null)
    ];
    // 3.4.82: someone already answered. J: a Page reply typed in Facebook (the server's last_host_at only). K: a host reply the history holds. Sample Guest C (other day) shows the dated form.
    var hj = [{ role: 'guest', text: 'Can we check in at noon on the 12th?', at: iso(50) }], hk = [{ role: 'guest', text: 'Is there a pharmacy nearby?', at: iso(55) }, { role: 'bot', text: 'The nearest one is a five minute walk. Turn left at the gate.\n\n\u2014 Sample Host, Cascade Hideaway', at: iso(25) }];
    var tj = mk('demo-10', 'f6a7b8c9', 'Sample Guest J', hj, [{ id: 'demo-hj', status: 'open', risk: 'routine', guest_text: hj[0].text, sent_text: null, resolved_by: null, resolved_at: null, created_at: iso(49) }], null); tj.last_host_at = iso(20);
    threads.push(tj, mk('demo-11', 'a7b8c9d0', 'Sample Guest K', hk, [{ id: 'demo-hk', status: 'open', risk: 'routine', guest_text: hk[0].text, sent_text: null, resolved_by: null, resolved_at: null, created_at: iso(54) }], null));
    ['E', 'F', 'G', 'H', 'I'].forEach(function (c, i) { // 3.4.68: more than five chats, so "Show older" can be seen
      var h = [{ role: 'guest', text: 'Is parking free?', at: iso(60 * 24 * (10 + i)) }, { role: 'bot', text: 'Yes, parking in front is free.', at: iso(60 * 24 * (10 + i) - 2) }];
      threads.push(mk('demo-' + (5 + i), 'e5f6a7b' + i, 'Sample Guest ' + c, h, [], null));
    });
    return { threads: threads };
  }
  function rowOf(t) { var last = t.history[t.history.length - 1], lg = replyWindow(t.history, clock()).lastGuestAt; return { psid: t.psid, psid_short: t.psid_short, guest_name: t.guest_name, updated_at: t.updated_at, last_role: last ? last.role : null, last_text: last ? last.text.slice(0, 160) : '', last_guest_at: lg, open_handoffs: t.handoffs.filter(function (h) { return h.status === 'open'; }).length, human_until: t.human_until, last_risk: t.last_risk, needs_reply: t.no_reply ? false : null }; }

  // s135: sample guide conversations for the demo (no network). Rows are built from the threads, like the server does.
  function demoGuide(nowMs_) {
    var iso = function (agoMin) { return new Date(nowMs_ - agoMin * 60000).toISOString(); };
    var day = function (offset) { return new Date(nowMs_ + 8 * HOUR + offset * DAY).toISOString().slice(0, 10); };
    var mk = function (id, label, channel, status, inOff, outOff, msgs) { return { id: id, guest_label: label, channel: channel, status: status, checkin_date: day(inOff), checkout_date: day(outOff), messages: msgs }; };
    return [
      mk('11111111-1111-4111-8111-111111111111', 'Sample guest A', 'airbnb', 'open', -1, 2, [{ id: 'g1', from: 'guest', body: 'Hi! Is there a place to hang wet towels?', at: iso(90) }, { id: 'g2', from: 'guest', body: 'Also, what time is the checklist reminder?', at: iso(12) }]),
      mk('22222222-2222-4222-8222-222222222222', 'Sample guest B', 'direct', 'open', 3, 6, [{ id: 'g3', from: 'guest', body: 'Can we arrive a little early on the day?', at: iso(60 * 20) }, { id: 'g4', from: 'staff', body: 'Hello! We will try. We will confirm the day before.', at: iso(60 * 19), staff_user_id: 'demo-staff' }]),
      mk('33333333-3333-4333-8333-333333333333', 'Sample guest C', 'airbnb', 'resolved', -9, -6, [{ id: 'g5', from: 'guest', body: 'Thank you, we loved the stay.', at: iso(60 * 24 * 5) }])
    ];
  }
  function demoGuideRow(t, readIds) {
    var last = t.messages[t.messages.length - 1], g = null, s = null; t.messages.forEach(function (m) { if (m.from === 'guest') g = m.at; else s = m.at; });
    var unread = t.status === 'open' && !readIds[t.id] ? t.messages.filter(function (m, i) { return m.from === 'guest' && i > lastStaffIdx(t.messages); }).length : 0;
    return { id: t.id, guest_label: t.guest_label, channel: t.channel, status: t.status, checkin_date: t.checkin_date, checkout_date: t.checkout_date, last_guest_at: g, last_staff_at: s, unread: unread, last: last ? { from: last.from, body: last.body, at: last.at } : null };
  }
  function lastStaffIdx(msgs) { var k = -1; msgs.forEach(function (m, i) { if (m.from === 'staff') k = i; }); return k; }

  // ------------------------------------------------------------------------------------------------ mounted module
  var S = null, X_gen = 0; // state of the mounted instance; null when not mounted
  var drafts = {};         // QoL: unsent reply text per conversation, in memory only, so a draft survives a trip to the list and back (a reload or a refusal clears it)
  var guideKnown = null;   // s135: null until the guide list RPC has answered; true shows the Guide source, false (not released, or refused) hides it. Cleared by reset().
  var gkeep = null;        // the last guide list read (two minutes), like keep
  var gdrafts = {};        // unsent guide reply text per thread, memory only
  var airKnown = null;     // 3.4.68: null until the server answered the Airbnb read; true shows the Airbnb source, false (older server, or refused) hides it. Cleared by reset().
  var akeep = null;        // the last Airbnb list read (two minutes), like keep
  var older = {};          // 3.4.68: the lists where "Show older" was tapped (msgr, guide-open, guide-resolved, airbnb); memory only
  var gpending = {};       // the send in flight per thread: { cmid, body }, kept next to gdrafts so a remount resends under the SAME key and can tell the first try landed
  var NO_SW = {};          // marker: swReg() gave no registration
  var pushKnown = null;    // the push card's state after the first probe (F11); cleared by reset()
  var ansOwn = {};         // 3.4.82: psid -> the server times (ms, newest 20) host-reply gave back for this person's own sends; an answer with one of those times never shows the notice
  var ansAsked = {};       // psid -> the answeredAt (ms) the send sheet already asked about: asked once per value
  var ansLeft = {};        // psid -> true: the person left while the send said "Checking"; the return says the reply was not sent
  var readSeq = 0;         // counts the fresh reads Send applied; a thread read that started before the newest one is dropped
  var LEFT_CHECKING = 'Your reply was not sent. Your draft is here.';
  var SEND_ANYWAY_GAP = 500, ANS_OWN_CAP = 20;
  var COACH_END = Date.parse('2027-03-16T16:00:00Z'), COACH_MS = 11000; // 3.4.91 reply coach: a background read in the send sheet, off for good from COACH_END
  var keep = null;         //the last list read, kept in memory for two minutes so a list -> thread -> list trip paints at once (cleared on a role refusal and by reset() at sign-out)

  function ls(op, k, v) { try { var s = (typeof localStorage !== 'undefined') ? localStorage : null; if (!s) return null; return op === 'get' ? s.getItem(k) : s.setItem(k, v); } catch (e) { return null; } }
  function online() { try { return !(typeof navigator !== 'undefined' && navigator.onLine === false); } catch (e) { return true; } }
  function visible() { try { return !(typeof document !== 'undefined' && document.visibilityState === 'hidden'); } catch (e) { return true; } }
  function buzz(k) { try { if (S && S.opts.haptic) S.opts.haptic(k); } catch (e) { /* no haptics */ } }
  function tell(m) { try { if (S && S.opts.toast) S.opts.toast(m); } catch (e) { /* no toast */ } }
  function nowMs() { return clock(); }
  function setText(v) { // the one place the reply text changes; mirrors it into the in-memory drafts (max 20 chats)
    S.c.text = String(v == null ? '' : v);
    if (!S.psid) return;
    if (S.c.text) { delete drafts[S.psid]; drafts[S.psid] = S.c.text; var k = Object.keys(drafts); while (k.length > 20) delete drafts[k.shift()]; } else delete drafts[S.psid];
  }

  // One call with a 30 second limit. Resolves, never throws; a late answer is ignored. kind 'rpc' -> {data,error}; kind 'fn' -> {ok,data,status,code,net}.
  function withTimeout(start, ms) {
    var st = S;
    return new Promise(function (resolve) {
      var done = false, t = setTimeout(function () { fin({ timeout: true }); }, ms || RPC_TIMEOUT_MS);
      st.timers.push(t);
      function fin(r) { if (done) return; done = true; clearTimeout(t); var i = st.timers.indexOf(t); if (i >= 0) st.timers.splice(i, 1); resolve(r); }
      try { start(fin); } catch (e) { fin({ thrown: e }); }
    });
  }
  function callRpc(name, args, ms) {
    var st = S;
    return withTimeout(function (fin) { Promise.resolve(st.client.rpc(name, args)).then(function (r) { fin(r || { data: null, error: null }); }, function (e) { fin({ data: null, error: e || { message: 'failed to fetch' } }); }); }, ms)
      .then(function (r) { return r.timeout ? { data: null, error: { message: 'timeout' } } : r.thrown ? { data: null, error: r.thrown } : r; });
  }
  // Edge Functions go through the shell client (client.functions.invoke adds the session token and key). A non-2xx answer carries the Response in error.context.
  function callFn(name, body) {
    var st = S;
    return withTimeout(function (fin) {
      Promise.resolve(st.client.functions.invoke(name, { body: body })).then(function (r) {
        r = r || {};
        if (!r.error) { var d = r.data; fin(d && d.ok === false ? { ok: false, status: 400, code: d.error, data: d } : { ok: true, status: 200, data: d }); return; }
        var ctx = r.error.context;
        if (ctx && typeof ctx.json === 'function') { Promise.resolve(ctx.json()).then(function (j) { return j || {}; }, function () { return {}; }).then(function (j) { fin({ ok: false, status: ctx.status | 0, code: j && typeof j.error === 'string' ? j.error : undefined, data: j }); }); return; }
        fin({ ok: false, status: 0, net: true, error: r.error });
      }, function (e) { fin({ ok: false, status: 0, net: true, error: e }); });
    }).then(function (r) { return r.timeout || r.thrown ? { ok: false, status: 0, net: true } : r; });
  }

  // L3: the copy log carries what was sent on a channel, never what it said: channel, need, no label, no text, no thread id. Best effort; a failure never touches the send.
  // info (optional) = what the composer knows: label of the Cassy draft she picked, whether she changed it before sending, and the thread's need. null only where truly unknown.
  function logSent(channel, info) {
    var st = S; if (!st || st.demo || !st.client || typeof st.client.rpc !== 'function') return;
    info = info || {};
    var need = ['none', 'ack', 'reply', 'urgent'].indexOf(info.need) >= 0 ? info.need : 'reply';
    try { Promise.resolve(st.client.rpc('log_cassy_draft_v1', { p_channel: channel, p_need: need, p_label: info.label ? String(info.label).slice(0, 40) : null, p_action: 'sent', p_edited: typeof info.edited === 'boolean' ? info.edited : null, p_wait_seconds: null })).then(null, function () {}); } catch (e) { /* a log never blocks a send */ }
  }

  // ---- drawing: a skeleton once, then named regions (so a poll never touches the box you are typing in) ----
  var SKELETON = '<div class="X_root" data-xr="root" data-x-view="list">' +
    '<section class="X_listpane" aria-label="Conversations"><div data-xr="list"></div><div data-xr="push"></div></section>' +
    '<section class="X_threadpane" aria-label="Conversation"><div data-xr="thead"></div><div data-xr="msgs"></div>' +
    '<div class="X_comp" data-xr="compwrap" hidden><div data-xr="cnr"></div><div data-xr="cwin"></div><div data-xr="cdraft"></div><div data-xr="cmsg"></div><div data-xr="cnote"></div><div data-xr="cquick"></div><div class="X_sendrow"><div data-xr="ctext"></div><div data-xr="csend"></div></div><div data-xr="cfoot"></div></div>' +
    '<div class="X_comp" data-xr="gcompwrap" hidden><div data-xr="gstate"></div><div data-xr="gbanner"></div><div data-xr="gmsg"></div><div class="X_sendrow"><div data-xr="gtext"></div><div data-xr="gsend"></div></div><div data-xr="gfoot"></div></div>' +
    '<div class="X_comp" data-xr="acompwrap" hidden><div data-xr="acomp"></div></div></section>' +
    '<div data-xr="sheet"></div><div class="X_sr" data-xr="live" role="status" aria-live="polite"></div></div>';
  function region(name) { return S && S.el.querySelector ? S.el.querySelector('[data-xr="' + name + '"]') : null; }
  // 3.4.70: the next guest message of this chat's booking (owner and admin; M_lib draws it, the server decides). A name-only Messenger chat gets the line without Skip.
  function mStrip(name, ci, co) { return S && S.M ? S.M.stripHtml({ name: name || '', checkin: ci || '', checkout: co || '' }) : ''; }
  function put(name, html) { var k = region(name); if (k) k.innerHTML = html; }
  function say(m) { put('live', esc(m)); }
  function focusSel(sel) { try { var k = S.el.querySelector(sel); if (k && k.focus) k.focus(); } catch (e) { /* focus is a courtesy */ } }

  function btn(act, label, cls, extra) { return '<button type="button" class="btn ' + (cls || 'btn-secondary') + ' X_btn" data-xa="' + act + '"' + (extra || '') + '>' + label + '</button>'; }
  // 3.11.0 (board ChatAfter): second actions are text links, Send is one round button beside the box, and the rarer actions sit in the More menu of the app bar
  function lnk(act, label, extra) { return '<button type="button" class="LC_link" data-xa="' + act + '"' + (extra || '') + '>' + label + '</button>'; }
  function sendBtn(act, label, extra) { return '<button type="button" class="X_send" data-xa="' + act + '" aria-label="' + label + '"' + (extra || '') + '>' + ic24('send') + '</button>'; }
  function stateRow(cls, words, sub, right) { return '<div class="X_state' + (cls ? ' ' + cls : '') + '"><span class="X_statet">' + esc(words) + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span>' + (right || '') + '</div>'; }
  function menu(items) { // items = html of X_mb rows; drawn in the app bar when the shell gives a place for it, else above the chat
    var h = items ? '<details class="X_menu"><summary class="btn btn-ghost X_mbtn" aria-label="More for this conversation">' + ic24('more') + '</summary><div class="X_menuin">' + items + '</div></details>' : '';
    var b = S && S.opts.bar; if (!b) return h;
    var o = b.querySelector ? b.querySelector('.X_menu') : null; if (h && o && o.open) return ''; // a poll never closes a menu someone is reading
    b.innerHTML = h; return '';
  }
  function mb(act, label, extra) { return '<button type="button" class="btn btn-ghost X_mb" data-xa="' + act + '"' + (extra || '') + '>' + label + '</button>'; }
  function mlink(href, label) { return '<a class="btn btn-ghost X_mb" href="' + esc(href) + '" target="_blank" rel="noopener noreferrer">' + label + '</a>'; }
  function title(t) { if (S && S.opts.setTitle && S.ttl !== t) { S.ttl = t; S.opts.setTitle(t); } }
  function hidName(t) { return '<h2 class="X_sr" tabindex="-1" data-xfocus>' + esc(t) + '</h2>'; } // the app bar says the name; the heading stays for a screen reader and for focus
  function note(kind, text, extra) { return '<div class="X_note X_' + kind + '" role="' + (kind === 'bad' ? 'alert' : 'status') + '">' + esc(text) + (extra || '') + '</div>'; }
  function msgLinks(psid) {
    var u = S && S.demo ? null : threadUrl(psid), out = '';
    if (u) out += '<a class="btn btn-secondary X_btn" href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">Open in Messenger</a>';
    return out + '<a class="btn btn-ghost X_btn" href="' + esc(pageInboxUrl()) + '" target="_blank" rel="noopener noreferrer">Open the Page inbox</a>';
  }

  // -- list --
  function visibleRows() { var rows = sortRows(S.list.rows || []); return S.filter === 'needs' ? rows.filter(rowNeeds) : rows; }
  function drawList() {
    if (S.src === 'guide') { drawGList(); return; }
    if (S.src === 'airbnb') { drawAList(); return; }
    var L = S.list, now = nowMs(), rows = L.rows, needN = rows ? rows.filter(rowNeeds).length : 0, h = '';
    h += hidName('Conversations') + srcToggle(); // 3.11.0 (board ChatAfter): the app bar says Inbox; one switch for the source, one line for what is shown
    if (rows && rows.length) h += S.filter === 'needs' ? showing(needN + (needN === 1 ? ' needs you' : ' need you'), lnk('filter', 'Show all ' + rows.length, ' data-v="all"'))
      : showing(rows.length + (rows.length === 1 ? ' conversation' : ' conversations'), lnk('filter', 'Needs you (' + needN + ')', ' data-v="needs"'));
    if (L.stale && rows) h += note('warn', 'Could not refresh just now. Showing what was read at ' + (L.at ? fmtTime(L.at) : 'the last read') + '.');
    if (!rows) {
      if (L.loading) h += '<div class="X_skel" aria-hidden="true"></div><div class="X_skel" aria-hidden="true"></div><div class="X_skel" aria-hidden="true"></div>';
      else if (L.denied) h += '<div class="X_card"><h2 class="X_h3">The inbox is for owner and admin</h2><p class="X_p">Your account cannot read guest conversations.</p></div>';
      else if (L.absent) h += '<div class="X_card"><h2 class="X_h3">The inbox is not on the server yet</h2><p class="X_p">You can read the same conversations in the dashboard.</p>' + btn('dash', 'Open the conversations in the dashboard', 'btn-primary') + '</div>';
      else h += '<div class="X_card"><h2 class="X_h3">No connection</h2><p class="X_p">' + esc(L.offline ? 'You are offline, or the connection dropped.' : 'The conversations could not be read.') + '</p>' + btn('refresh', 'Try again', 'btn-primary') + '</div>';
    } else {
      var vis = visibleRows();
      if (!rows.length) h += '<div class="X_card"><h2 class="X_h3">No Messenger conversations yet</h2><p class="X_p">A chat appears here after a guest messages the Page.</p></div>';
      else if (!vis.length) h += '<div class="X_card"><h2 class="X_h3">Nothing needs you</h2><p class="X_p">Cassy is answering the rest.</p>' + btn('filter', 'Show all conversations', 'btn-secondary', ' data-v="all"') + '</div>';
      else h += '<ul class="X_rows" aria-label="Conversations">' + firstRows(vis, olderKey()).map(function (r) { return rowHtml(r, now); }).join('') + '</ul>' + olderBtn(vis, olderKey());
      h += listFoot(L.at, S.busy, lnkOut(pageInboxUrl(), 'Open the Page inbox'));
    }
    put('list', h);
  }
  function lnkOut(href, label) { return '<a class="LC_link" href="' + esc(href) + '" target="_blank" rel="noopener noreferrer">' + label + '</a>'; }
  function showing(words, link) { return '<div class="LC_showing" role="group" aria-label="Show"><span><b>' + esc(words) + '</b></span>' + (link || '') + '</div>'; }
  function listFoot(at, off, extra) { return '<div class="X_lfoot"><span class="X_sub">' + (at ? 'Updated ' + esc(fmtTime(at)) : '') + '</span>' + lnk('refresh', 'Refresh', off ? ' disabled' : '') + (extra || '') + '</div>'; }
  // the state of a chat as words, coloured only when it needs someone; in the Needs you list every row needs you, so it is not said again
  function rowState(cs) {
    return cs.filter(function (c) { return !(c.k === 'needs' && S.filter === 'needs' && S.src === 'msgr'); }).map(function (c) { return '<span' + (c.k === 'needs' || c.k === 'wclose' ? ' class="LC_warn"' : '') + '>' + esc(c.word + (c.extra ? ', ' + c.extra : '')) + '</span>'; }).join('. ');
  }
  function rowHtml(r, now) {
    var cs = stateChips(r.open_handoffs, r.human_until, now), cur = S.psid === r.psid, wc = rowWindowChip(r.last_guest_at, now); if (wc) cs.push(wc);
    var st = rowState(cs), prev = r.last_text ? (r.last_role === 'guest' ? '' : 'Reply: ') + r.last_text : 'No messages stored';
    return '<li><button type="button" class="X_row' + (cur ? ' X_cur' : '') + '" data-xa="open" data-v="' + esc(r.psid) + '"' + (cur ? ' aria-current="true"' : '') + '>' +
      '<span class="X_rowtop"><span class="X_name">' + esc(displayName(r)) + '</span><span class="X_time">' + esc(fmtListTime(r.updated_at, now)) + '</span></span>' +
      '<span class="X_prev">' + esc(prev) + '</span>' + (st ? '<span class="X_sub">' + st + '</span>' : '') + '</button></li>';
  }

  // -- thread --
  // R1-01: this line is the first thing inside the sticky composer, directly above the reply box, so No reply needed is on screen the moment a thread opens, whatever the scroll.
  // 3.11.0 (board ChatAfter): one line says who has the chat, with the one action that changes it. It takes the place of the pills under the name and of the open handoff card.
  function drawNoReply() {
    var d = S.thread && S.thread.data; if (!d || !S.psid) { put('cnr', ''); return; }
    var hf = newestOpenHandoff(d.handoffs), hold = holdLeft(d.human_until, nowMs()), needs = needsNow(d), no = canNoReply(d), h;
    var right = no ? lnk('noreply', 'No reply needed', S.busy ? ' disabled' : '') : hold > 0 ? lnk('resume', 'Let Cassy answer again', S.busy ? ' disabled' : '') : '';
    if (hf) h = stateRow('X_swarn', 'Cassy handed this to you', (hf.risk && hf.risk !== 'routine' ? 'Reason: ' + hf.risk + ', ' : '') + fmtStamp(hf.created_at), right);
    else if (hold > 0) h = stateRow('', 'You are handling this', daysLeftWords(hold), right);
    else h = needs ? stateRow('X_swarn', 'This guest needs a reply', '', right) : stateRow('', 'Cassy is answering', '', right);
    put('cnr', h);
  }
  function canNoReply(d) { return canUse(S.opts.role) && !S.noReplyAbsent && needsNow(d); }
  function drawThreadHead() {
    if (S.src === 'guide') { put('cnr', ''); drawGThreadHead(); return; }
    if (S.src === 'airbnb') { put('cnr', ''); drawAThreadHead(); return; }
    drawNoReply();
    var T = S.thread, h = '';
    if (!S.psid) { title(''); menu(''); put('thead', '<div class="X_empty" data-x-wide-only><h2 class="X_h3">Pick a conversation</h2><p class="X_p">The chat opens here.</p></div>'); return; }
    var d = T.data, now = nowMs();
    if (!d) { // the app bar's Back goes to the list
      title(''); h += menu('');
      if (T.loading) h += '<div class="X_skel" aria-hidden="true"></div><div class="X_skel" aria-hidden="true"></div>';
      else if (T.notFound) h += '<div class="X_card"><h2 class="X_h3">This conversation no longer exists</h2><p class="X_p">It may have been cleared. Go back to the list.</p></div>';
      else if (T.denied) h += '<div class="X_card"><h2 class="X_h3">The inbox is for owner and admin</h2></div>';
      else h += '<div class="X_card"><h2 class="X_h3">No connection</h2><p class="X_p">This conversation could not be read.</p>' + btn('refresh', 'Try again', 'btn-primary') + '</div>';
      put('thead', h); return;
    }
    var canRec = canUse(S.opts.role) && typeof S.opts.openRecord === 'function', off = S.busy ? ' disabled' : '', u = S.demo ? null : threadUrl(d.psid);   // R_record: Log a booking (owner and admin only; the server checks again)
    title(displayName(d));
    h += menu((canRec ? mb('record', 'Log a booking', off) : '') + (u ? mlink(u, 'Open in Messenger') : '') + mlink(pageInboxUrl(), 'Open the Page inbox') +
      (holdLeft(d.human_until, now) > 0 && canNoReply(d) ? mb('resume', 'Let Cassy answer again', off) : '') + mb('refresh', 'Refresh', off) + '<p class="X_sub X_mnote">Messenger ' + esc(d.psid_short) + '</p>') + hidName(displayName(d));
    if (recorded[d.psid]) h += '<div class="X_chips"><span class="RB_thchip">✓ Booked · ' + esc(recorded[d.psid]) + '</span></div>';   // memory only, gone on reload
    h += mStrip(d.guest_name, null, null);
    if (T.stale) h += note('warn', 'Could not refresh just now. Showing what was read at ' + (T.at ? fmtTime(T.at) : 'the last read') + '.');
    put('thead', h);
  }
  function handoffCard(hf) {
    var open = hf.status === 'open';
    var h = '<li class="X_hand X_hand_' + esc(hf.status) + '"><div class="X_handtop"><b' + (open ? ' class="LC_warn"' : '') + '>' + (open ? 'Needs you' : 'Handoff ' + esc(hf.status)) + '</b>' +
      '<span class="X_sub">' + esc(fmtStamp(hf.created_at)) + '</span></div>';
    if (open) h += '<p class="X_p">Cassy handed this chat to you.' + (hf.risk ? ' Reason: ' + esc(hf.risk) + '.' : '') + '</p>';
    else if (hf.status === 'sent' && hf.resolved_by) h += '<p class="X_p">Answered by ' + esc(hf.resolved_by) + (hf.resolved_at ? ', ' + esc(fmtStamp(hf.resolved_at)) : '') + '.</p>';
    return h + '</li>';
  }
  function drawMsgs() {
    if (S.src === 'guide') { drawGMsgs(); return; }
    if (S.src === 'airbnb') { drawAMsgs(); return; }
    var d = S.thread.data; if (!S.psid || !d) { put('msgs', ''); return; }
    var items = buildTimeline(d.history, d.handoffs), nh = newestOpenHandoff(d.handoffs), h = '';
    if (d.history.length >= HISTORY_CAP) h += '<p class="X_cap">Older messages are in Messenger.</p>';
    if (!items.length) h += '<p class="X_p X_pad">No messages stored for this guest.</p>';
    var an = answeredOf(d), ansMs = an && an.inHistory ? an.hostMs : 0; // 3.4.82: the reply "Read reply" scrolls to
    h += '<ol class="X_msgs" aria-label="Messages">' + items.map(function (it) {
      if (it.kind === 'handoff') return nh && it.handoff.id === nh.id ? '' : handoffCard(it.handoff); // the newest open one is the line above the reply box
      var t = it.turn, who = speakerOf(t), risk = turnRisk(t), label = who === 'guest' ? 'Guest' : who === 'host' ? 'Host' : 'Cassy', ms = Date.parse(t.at), isAns = ansMs && who === 'host' && ms === ansMs;
      if (isAns) ansMs = 0;
      return '<li class="X_msg X_' + who + '"' + (isAns ? ' id="X_ans" tabindex="-1"' : '') + '><div class="X_bub"><div class="X_who"><span>' + label + '</span><span>' + (isFinite(ms) ? esc(fmtTime(ms)) : '') + '</span>' + (risk ? '<span class="X_chip X_needs"><span aria-hidden="true">▲</span> ' + esc(risk) + '</span>' : '') + '</div><p class="X_txt">' + esc(t.text) + '</p></div></li>';
    }).join('') + '</ol>';
    put('msgs', h);
  }

  // -- composer --
  function winOf() { var d = S.thread.data; return d ? replyWindow(d.history, nowMs()) : { open: false, msLeft: 0, lastGuestAt: null, closesAt: null }; }
  function drawCompWin() {
    var d = S.thread.data; if (!d) { put('cwin', ''); return; }
    var w = winOf(), h = ''; // while it is open, the time left is the last thing in the row under the box
    if (!w.open) h = '<p class="X_win" id="X_win">' + esc(windowSentence(w.msLeft)) + '</p>' + '<div class="X_note X_warn">' + esc(w.lastGuestAt ? 'Messenger accepts a reply only for a while after the guest\'s last message. That time ended ' + fmtStamp(w.closesAt) + '.' : 'This guest has no message on record.') + ' Reply from the Page inbox in Messenger, or wait for the guest to write again.<div class="X_actions">' + msgLinks(d.psid) + '</div></div>';
    put('cwin', h);
  }
  function drawCompText() {
    var d = S.thread.data; if (!d) { put('ctext', ''); return; }
    var w = winOf(); S.winOpen = w.open;
    put('ctext', '<label class="X_sr" for="X_text">Reply to ' + esc(d.guest_name || 'guest') + '. Your first name is added at the end.</label><textarea id="X_text" class="X_ta" data-xf="text" maxlength="' + MAX_TEXT + '" rows="2" aria-describedby="X_win"' + (w.open && !S.busy ? '' : ' disabled') + ' placeholder="Write the reply">' + esc(S.c.text) + '</textarea>');
  }
  function drawCompQuick() {
    var show = S.thread.data && winOf().open, h = '';
    if (show) h = '<div class="X_quick" role="group" aria-label="Quick replies. They only fill the box.">' + quickReplies(S.opts.houseTimes).map(function (q, i) { return '<button type="button" class="X_q" data-xa="quick" data-v="' + i + '" aria-label="Fill in: ' + esc(q.label) + '"' + (S.busy || S.c.pending ? ' disabled' : '') + '>' + esc(q.short) + '</button>'; }).join('') + '</div>';
    put('cquick', h);
  }
  function drawCompMsg() {
    var m = S.c.msg, h = '';
    if (m) h = note(S.c.msgKind || 'bad', m, S.c.msgLinks ? '<div class="X_actions">' + msgLinks(S.psid) + '</div>' : '');
    put('cmsg', h);
  }
  function drawCompDraft() {
    var c = S.c, h = '';
    if (c.drafting) h = '<div class="X_note X_info" role="status">Cassy is writing options. Nothing is sent.</div>';
    else if (c.draftErr) h = note('bad', c.draftErr, c.repick ? '<div class="X_actions">' + btn('change', 'Pick again', 'btn-secondary', canCompose() ? '' : ' disabled') + '</div>' : '');
    else if (c.options) {
      h = '<div class="X_opts">' + (c.answered ? '<p class="CI_ans">Answers: ' + esc(answersLine(c.answered)) + ' · <button type="button" class="CI_chg" data-xa="change">Change</button></p>' : '') + '<p class="X_sub">Pick one to put it in the box. You can still change it. Nothing is sent from here.</p>' + c.options.map(function (o, i) {
        return '<div class="X_opt"><strong class="X_optl">' + esc(o.label) + '</strong><p class="X_p X_pre">' + esc(o.text) + '</p>' + btn('pick', c.text.trim() && c.text.trim() !== o.text ? 'Replace my text with this' : 'Use this', 'btn-secondary', ' data-v="' + i + '"') + '</div>';
      }).join('') + btn('draft-close', 'Close the options', 'btn-ghost') + '</div>';
    }
    put('cdraft', h);
  }
  function syncComp() { drawCompWin(); drawCompFoot(); if (S.thread.data && winOf().open !== S.winOpen) { drawCompText(); drawCompQuick(); } }
  function canCompose() { var d = S.thread.data; return !!d && winOf().open && !S.c.pending; }
  // 3.4.82: the amber "Answered at ..." notice (contract 6), under the host-reply tokens already in use (warn)
  var REPLY_ARROW = '<svg class="X_ansi" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M9 17l-5-5 5-5"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/></svg>';
  function ansNotice(an) { return '<div class="X_ans" role="status">' + REPLY_ARROW + '<div class="X_anst"><b>' + esc(fmtAnswered(an.ms, nowMs())) + '</b><span>Read that reply before you send yours.</span></div></div>'; }
  // the notice applies when the newest answer to the guest's last message is not one of this person's own sends (its server time is not in the set)
  function answeredNow(psid, d) { var an = answeredOf(d); return an && (ansOwn[psid] || []).indexOf(an.ms) < 0 ? an : null; }
  function drawCompFoot() {
    var d = S.thread.data; if (!d) { put('cfoot', ''); put('csend', ''); put('cnote', ''); return; }
    var c = S.c, len = c.text.length, w = winOf(), warn = windowLastHour(w.msLeft), turns = winTurns(d.history), hasGuest = guestsOf(turns).length > 0, h = '';
    // what the server said ('ack' or 'none') holds only while the chat is the one it read. Without it, only "our turn is last, nothing open" is judged here.
    var v = c.verdict && c.verdict.sig === sigOfTurns(turns) ? c.verdict : null, ack = !!v && v.kind === 'ack', served = !ack && (!!v || oursLast(d));
    if (ack) h += '<div class="CI_opt CI_closer" role="group" aria-label="Suggested closer"><span class="lb">Thanks only · suggested closer</span>' + esc(closerText({ first_name: v.name })) + '</div>';
    if (served) h += '<p class="CI_state" role="status">' + ic('check') + (v && v.reason === 'will_write_again' ? 'Guest will write again' : 'Guest has your reply') + '</p>';
    var ans = w.open && S.src === 'msgr' ? answeredNow(S.psid, d) : null; if (ans) h += ansNotice(ans);
    put('cnote', h); h = ''; // 3.11.0: what to know before writing sits above the box, the actions under it
    if (len >= NEAR_LIMIT) h += '<span class="X_count' + (len >= MAX_TEXT - 50 ? ' X_warnt' : '') + '" aria-live="polite">' + len + ' of ' + MAX_TEXT + ' characters</span>';
    put('csend', sendBtn('review', 'Review and send', !w.open || !c.text.trim() || len > MAX_TEXT || S.busy || c.pending ? ' disabled' : ''));
    var slot = ack ? lnk('usecloser', ic('clip') + 'Use closer', !w.open || S.busy || c.pending ? ' disabled' : '')
      : lnk('draft', ic('sparkles') + (served ? 'Draft anyway' : 'Cassy draft'), !w.open || !hasGuest || c.drafting || S.busy || c.pending ? ' disabled' : '');
    h += '<div class="LC_links X_cfl">' + slot + tplLnk(S.busy) + (w.open ? '<span class="X_win' + (warn ? ' X_warnt' : '') + '" id="X_win"><span class="X_sr">You can reply for </span>' + esc(windowShort(w.msLeft)) + '<span aria-hidden="true"> left</span><span class="X_sr"> more</span></span>' : '') + '</div>';
    put('cfoot', h);
  }
  function oursLast(d) { var t = d.history[d.history.length - 1]; return !!t && t.role !== 'guest' && !newestOpenHandoff(d.handoffs); }
  function tplLnk(off) { return lnk('tpl', ic('note') + 'Templates', off ? ' disabled' : ''); }
  function drawComposer() {
    if (S.src === 'guide') { drawGComposer(); return; }
    if (S.src === 'airbnb') { drawAComposer(); return; }
    var aw = region('acompwrap'); if (aw) aw.hidden = true;
    var show = !!(S.psid && S.thread.data);
    var w = region('compwrap'); if (w) w.hidden = !show;
    drawCompWin(); drawCompText(); drawCompQuick(); drawCompMsg(); drawCompDraft(); drawCompFoot();
  }

  // -- 3.4.91 reply coach (contract item 3): reads the guest's last message and the reply while the send sheet is open. Never in the send path:
  // Send never waits for it; an error, ok:false, 8 s, a closed or changed sheet, or the end date: no panel, nothing said.
  function coachOn() { return nowMs() < COACH_END; }
  var COACH_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 3l1.8 4.7L18.5 9.5 13.8 11.3 12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>';
  function coachRead(j, mine) { // the answer, checked: null hides the panel
    if (!j || j.ok !== true) return null;
    var line = function (v) { return typeof v === 'string' ? cut(v, 240) : ''; };
    var good = line(j.good), tips = (isArr(j.tips) ? j.tips : []).map(line).filter(Boolean).slice(0, 2);
    var sug = typeof j.suggestion === 'string' ? j.suggestion.trim() : ''; if (sug.length > MAX_TEXT) sug = ''; // too long to send whole: no suggestion, not a cut sentence
    if (sug === mine) sug = '';
    if (!good && !tips.length && !sug) return null;
    return { good: good ? (/^good\b/i.test(good) ? good : 'Good: ' + good) : '', tips: tips, suggestion: sug || null };
  }
  function coachDemo(name) { // ?demo: the mockup's example, with the demo guest's name
    return { ok: true, model: 'demo', good: 'it answers the time question straight away.', tips: ['Lead with what you can offer, not the "no".', 'Add one warm line, in the Cascade voice.'],
      suggestion: 'Hi ' + (name || 'there') + '! Our check-in starts at 2 PM, so everything is fresh and ready for you. Message us when you are on your way and we will be here to welcome you!' };
  }
  function coachAsk(sh) {
    var d = S.thread.data, text = S.c.text.trim(); if (!coachOn() || !d || !sh || sh.kind !== 'review' || !text || text.length > 2000) return;
    var g = (d.history || []).filter(function (t) { return t.role === 'guest' && String(t.text || '').trim(); }).pop(), name = tplFirstName(d.guest_name).slice(0, 40);
    var body = { guest_text: g ? String(g.text).trim().slice(0, 2000) : '', reply_text: text, channel: 'messenger' }; if (name) body.guest_first_name = name;
    var st = S, gen = S.gen, psid = S.psid, fns = S.client && S.client.functions; sh.coach = { text: text };
    var ask = S.demo ? Promise.resolve(coachDemo(name)) : !fns || typeof fns.invoke !== 'function' ? Promise.resolve(null)
      : withTimeout(function (fin) { Promise.resolve(fns.invoke('reply-coach', { body: body })).then(function (r) { fin(r && !r.error ? r.data : null); }, function () { fin(null); }); }, COACH_MS);
    ask.then(function (j) {
      if (S !== st || S.gen !== gen || S.psid !== psid || S.sheet !== sh || !sh.coach || sh.coach.text !== text || S.c.text.trim() !== text || sh.ans || S.busy || !coachOn()) return; // late or the sheet moved on: dropped
      var v = coachRead(j, text); if (!v) { sh.coach = null; return; }
      sh.coach = Object.assign({ text: text, at: nowMs() }, v);
      var fa = null; try { var ae = typeof document !== 'undefined' ? document.activeElement : null; fa = ae && ae.getAttribute ? ae.getAttribute('data-xa') : null; } catch (e) { /* focus is a courtesy */ }
      drawSheet(); if (fa === 'send') focusSel('[data-xa="send"]'); else if (fa === 'edit') focusSel('#X_sh');
    }, function () { /* the coach never breaks the sheet */ });
  }
  function coachPanel(c) {
    if (!c || !c.at || !coachOn()) return '';
    return '<div class="XC_coach" role="group" aria-label="Reply coach"><div class="XC_head">' + COACH_ICON + '<span>Reply coach</span></div>' +
      (c.good ? '<p class="XC_li">' + esc(c.good) + '</p>' : '') + c.tips.map(function (t) { return '<p class="XC_li">' + esc(t) + '</p>'; }).join('') +
      (c.suggestion ? '<div class="XC_lbl">Suggested</div><div class="XC_sug">' + esc(c.suggestion) + '</div>' : '') + '</div>';
  }

  // -- sheet: review before send, and the confirm before "Let Cassy answer again" --
  function drawSheet() {
    var sh = S.sheet, d = S.thread.data, h = '';
    if (sh && sh.kind === 'pick' && (d || sh.air)) {
      var n = sh.ticks.filter(Boolean).length;
      put('sheet', '<div class="X_scrim" data-xa="sheet-x"></div><div class="X_sheet CI_sheet" role="dialog" aria-modal="true" aria-labelledby="X_sh"><div class="CI_head"><h2 class="X_h3" id="X_sh" tabindex="-1" data-xfocus>Answer which ones?</h2><button type="button" class="btn btn-secondary btn-sm CI_icb" data-xa="sheet-x" aria-label="Close">' + (ic('close') || '×') + '</button></div>' +
        '<p class="help CI_pickhelp">Ticked = needs an answer. Change it if Cassy got it wrong.</p><ul class="CI_pick">' + sh.turns.map(function (t, i) {
          return '<li><label><input type="checkbox" data-xf="pick" data-v="' + i + '"' + (sh.ticks[i] ? ' checked' : '') + ' aria-label="' + esc('Answer: ' + cut(t.text, 50)) + '"><span class="t">' + esc(cut(t.text, 120)) + '<small>Guest · ' + esc(fmtStamp(t.at)) + '</small></span></label></li>'; }).join('') +
        '</ul><div class="CI_one">' + btn('redraft', ic('sparkles') + 'Draft for ' + n, 'btn-primary btn-sm', n ? '' : ' disabled') + '</div></div>');
      return;
    }
    if (sh && sh.kind !== 'pick' && (d || sh.kind === 'gsure')) {
      var box;
      if (sh.kind === 'gsure') {
        box = '<h2 class="X_h3" id="X_sh" tabindex="-1" data-xfocus>Check before you send</h2><p class="X_p">This looks like a code or payment detail. Send anyway?</p>' +
          '<blockquote class="X_quote">' + esc(S.gc.text.trim()) + '</blockquote>' +
          '<div class="X_btns2">' + btn('sheet-x', 'Edit', 'btn-secondary') + btn('gsure-go', 'Send anyway', 'btn-primary') + '</div>';
      } else if (sh.kind === 'review') {
        var open = sh.hid && d.handoffs.filter(function (h) { return h.id === sh.hid && h.status === 'open'; })[0], cp = coachPanel(sh.coach), cs = cp && sh.coach.suggestion;
        box = '<h2 class="X_h3" id="X_sh" tabindex="-1" data-xfocus>Check before you send</h2><p class="X_sub">To ' + esc(displayName(d)) + ' on Messenger. This is the exact text.</p>' +
          '<blockquote class="X_quote">' + esc(S.c.text.trim()) + '</blockquote><p class="X_sub">Your first name and Cascade Hideaway are added at the end.</p>' + cp +
          (open ? '<label class="X_chk"><input type="checkbox" data-xf="mark"' + (S.c.mark ? ' checked' : '') + (S.busy ? ' disabled' : '') + '> This answers the open handoff (' + esc(fmtStamp(open.created_at)) + ')</label>' : '') + // 3.11.0 (board ChatAfter): asked here, still ticked
          '<div class="X_note X_warn">You are replying as the host. Cassy stays quiet in this chat for ' + HOST_HOLD_DAYS + ' days.</div>' +
          (sh.msg ? note('bad', sh.msg) : '') +
          '<div class="X_btns2">' + (cs ? btn('coach-use', 'Use this', 'btn-secondary', S.busy ? ' disabled' : '') : btn('edit', 'Edit', 'btn-secondary', S.busy ? ' disabled' : '')) + btn('send', sh.checking ? 'Checking' : S.busy ? 'Sending' : cs ? 'Send mine' : 'Send reply', 'btn-primary', S.busy ? ' disabled aria-busy="true"' : '') + '</div>' +
          (cp ? '<p class="XC_off">The coach switches itself off on 16 Mar 2027.</p>' : ''); // 3.4.91: Use this takes Edit's place, Send stays where it was (the panel lands late)
        if (sh.ans) { // 3.4.82: someone answered first. The notice and its two buttons take the place of Edit and Send reply (same sheet, no new screen).
          var rd = sh.ans.inHistory ? btn('read-reply', 'Read reply', 'btn-secondary', S.busy ? ' disabled' : '')
            : '<a class="btn btn-secondary X_btn" data-xa="read-reply" href="' + esc((S.demo ? null : threadUrl(d.psid)) || pageInboxUrl()) + '" target="_blank" rel="noopener noreferrer">Read reply</a>';
          box = '<h2 class="X_h3" id="X_sh" tabindex="-1" data-xfocus>Check before you send</h2>' + ansNotice(sh.ans) + (sh.msg ? note('bad', sh.msg) : '') +
            '<div class="X_two2">' + rd + btn('send-anyway', S.busy ? 'Sending' : 'Send anyway', 'btn-primary', S.busy ? ' disabled aria-busy="true"' : '') + '</div>';
        }
      } else if (sh.kind === 'noreply') { // A1.5: an urgent or safety hand-off is open
        box = '<h2 class="X_h3" id="X_sh" tabindex="-1" data-xfocus>Mark as no reply needed?</h2><p class="X_p">Cassy can answer this guest again, and the automatic mid-stay message may go out. Nothing is sent to the guest now.</p>' +
          (sh.msg ? note('bad', sh.msg) : '') + '<div class="X_btns2">' + btn('sheet-x', 'Cancel', 'btn-secondary', S.busy ? ' disabled' : '') + btn('noreply-go', S.busy ? 'Working' : 'No reply needed', 'btn-primary', S.busy ? ' disabled aria-busy="true"' : '') + '</div>';
      } else {
        box = '<h2 class="X_h3" id="X_sh" tabindex="-1" data-xfocus>Let Cassy answer again</h2><p class="X_p">Cassy will answer ' + esc(displayName(d)) + ' again from their next message. Your reply and this conversation stay as they are.</p>' +
          (sh.msg ? note('bad', sh.msg) : '') + '<div class="X_btns2">' + btn('sheet-x', 'Cancel', 'btn-secondary', S.busy ? ' disabled' : '') + btn('resume-go', S.busy ? 'Working' : 'Let Cassy answer again', 'btn-primary', S.busy ? ' disabled aria-busy="true"' : '') + '</div>';
      }
      h = '<div class="X_scrim" data-xa="sheet-x"></div><div class="X_sheet" role="dialog" aria-modal="true" aria-labelledby="X_sh">' + box + '</div>';
    }
    put('sheet', h);
  }

  // -- push card --
  function drawPush() {
    var p = S.push, st = p.state, h = '';
    if (!st || st === 'hidden') { put('push', ''); return; }
    var on = st === 'on';
    h = '<div class="X_card X_pushcard"><div class="X_pushtop"><div><h2 class="X_h3">' + esc(on ? PUSH_WORDS.on : PUSH_WORDS.off) + '</h2>' +
      '<p class="X_sub"><span aria-hidden="true">' + (on ? '●' : '○') + '</span> ' + (on ? 'On' : 'Off') + '</p></div>';
    if (st === 'on' || st === 'off') h += '<button type="button" class="btn ' + (on ? 'btn-secondary' : 'btn-primary') + ' X_btn" data-xa="push" aria-pressed="' + on + '"' + (p.busy ? ' disabled aria-busy="true"' : '') + '>' + (on ? 'Turn off' : 'Turn on') + '</button>';
    h += '</div>';
    if (st === 'needs_install' || st === 'blocked') h += '<p class="X_p">' + esc(PUSH_WORDS[st]) + '</p>';
    else h += '<p class="X_sub">' + esc(PUSH_WORDS.lock) + '</p>';
    if (p.msg) h += note('bad', p.msg);
    put('push', h + '</div>');
  }

  function setView() { var r = region('root'); if (r && r.setAttribute) r.setAttribute('data-x-view', S.psid || S.gid || S.aid ? 'thread' : 'list'); }
  function drawAll() { setView(); drawList(); drawPush(); drawThreadHead(); drawMsgs(); drawComposer(); drawSheet(); }

  // ------------------------------------------------------------------------------------------------ loading
  function loadList(quiet) {
    var st = S, L = S.list, gen = S.gen;
    if (L.busy) return Promise.resolve();
    L.busy = true; if (!L.rows && !quiet) { L.loading = true; drawList(); }
    var done = function (rows, err) {
      if (!S || S.gen !== gen) return;
      L.busy = false; L.loading = false;
      if (rows) { L.rows = rows; L.at = nowMs(); L.stale = false; L.denied = L.absent = L.offline = false; keep = { rows: rows, at: L.at, role: st.role }; }
      else if (err && isDenied(err)) { L.rows = null; L.denied = true; L.absent = L.offline = false; drafts = {}; keep = null; akeep = null; } // a refusal drops everything read before it
      else if (L.rows) { L.stale = true; }
      else { L.denied = !!(err && isDenied(err)); if (L.denied) { drafts = {}; keep = null; } L.absent = !!(err && isMissing(err)); L.offline = !!(err && isOffline(err)) || !online(); }
      drawList();
    };
    if (S.demo) return Promise.resolve().then(function () { done(S.demoThreads.map(rowOf)); });
    if (!S.client || !online()) { done(null, { message: 'offline' }); return Promise.resolve(); }
    return callRpc('concierge_conversations_v1', { p_limit: 50 }).then(function (res) { // conversations-api.ts:25
      if (res.error) { done(null, res.error); return; }
      done(isArr(res.data) ? res.data.map(normRow).filter(Boolean) : []);
    });
  }
  function loadThread(quiet) {
    if (!S.psid) return Promise.resolve();
    var T = S.thread, psid = S.psid, gen = S.gen, seq0 = readSeq;
    if (T.busy) return Promise.resolve();
    T.busy = true; if (!T.data && !quiet) { T.loading = true; drawThreadHead(); }
    var done = function (data, err, missing) {
      if (!S || S.gen !== gen || S.psid !== psid) return;
      T.busy = false; T.loading = false;
      if (data && seq0 < readSeq) { if (S.c.pending) loadThread(true); return; } // started before the newest fresh read (Send's re-read): dropped; an uncertain send still waiting for its read reads again
      if (data) {
        var first = !T.data, sig = data.history.length + '|' + (data.history.length ? data.history[data.history.length - 1].at : '') + '|' + data.handoffs.map(function (h) { return h.id + h.status; }).join(',') + '|' + data.human_until + '|' + data.last_host_at;
        T.data = data; T.at = nowMs(); T.stale = false; T.notFound = T.denied = false;
        var changed = sig !== T.sig; T.sig = sig;
        if (changed || first) { drawThreadHead(); drawMsgs(); drawCompWin(); drawCompFoot(); if (first) { drawComposer(); scrollEnd(); } }
        else drawThreadHead();
        syncComp(); // the box is rebuilt only when it must change (the window opened or closed): never under your fingers
        if (S.c.pending) { // an uncertain send: this read settles it. Sending stays off until then.
          if (repliedAlready(data.history, S.c.pending.text, S.c.pending.since)) { setText(''); S.c.msg = 'Your reply is in the conversation, so it was sent.'; S.c.msgKind = 'ok'; S.c.msgLinks = false; S.c.options = null; S.c.pending = null; drawCompText(); drawCompMsg(); drawCompDraft(); }
          else S.c.pending = null; // not on record: the message above stays, sending is allowed again
          drawCompQuick(); drawCompFoot();
        }
      } else if (missing) { T.data = null; T.notFound = true; drawThreadHead(); drawMsgs(); drawComposer(); }
      else if (T.data) { T.stale = true; drawThreadHead(); }
      else { T.denied = !!(err && isDenied(err)); if (T.denied) { drafts = {}; keep = null; } drawThreadHead(); }
    };
    if (S.demo) return Promise.resolve().then(function () { var t = S.demoThreads.filter(function (x) { return x.psid === psid; })[0]; if (t) done(normThread(JSON.parse(JSON.stringify(t)))); else done(null, null, true); });
    if (!S.client || !online()) { done(null, { message: 'offline' }); return Promise.resolve(); }
    return callRpc('concierge_thread_v1', { p_psid: psid }).then(function (res) { // conversations-api.ts:29
      if (res.error) { done(null, res.error); return; }
      var t = normThread(res.data); if (!t) done(null, null, true); else done(t);
    });
  }
  function scrollEnd() { try { if (typeof window !== 'undefined' && window.scrollTo && typeof document !== 'undefined' && document.documentElement) window.scrollTo(0, document.documentElement.scrollHeight); } catch (e) { /* no scrolling in tests */ } }

  // one 30 second tick: the thread every time, the list every 60 seconds; paused while the page is hidden or a write is in flight
  function schedule() { if (!S) return; if (S.tick) clearTimeout(S.tick); S.tick = setTimeout(onTick, THREAD_EVERY); if (S.tick && S.tick.unref) S.tick.unref(); }
  function onTick() {
    if (!S) return; S.tick = null;
    if (!visible()) return; // paused; the visibility handler restarts it
    if (!S.busy) {
      if (S.psid) { loadThread(true); syncComp(); }
      if (S.gid) loadGThread(true);
      if (nowMs() - (S.list.at || 0) >= LIST_EVERY - 5000) { loadList(true); if (S.g.avail !== false && (S.client || S.demo)) loadGList(true); }
      if (S.src === 'airbnb' && nowMs() - (S.air.at || 0) >= LIST_EVERY - 5000) loadAList(true); // read only while it is on screen
    }
    schedule();
  }
  function onVis() {
    if (!S) return;
    if (!visible()) { if (S.tick) { clearTimeout(S.tick); S.tick = null; } return; }
    if (!S.busy) { loadList(true); if (S.psid) loadThread(true); if (S.g.avail !== false && (S.client || S.demo)) loadGList(true); if (S.gid) loadGThread(true); if (S.src === 'airbnb') loadAList(true); }
    schedule();
  }
  function refreshAll() { if (S.busy) return; loadList(true); if (S.psid) loadThread(true); if (S.g.avail !== false && (S.client || S.demo)) loadGList(true); if (S.gid) loadGThread(true); if (S.air.avail !== false && (S.client || S.demo)) loadAList(true); }

  // ------------------------------------------------------------------------------------------------ writes
  function setBusy(v) { S.busy = v; drawSheet(); drawCompFoot(); drawCompText(); drawThreadHead(); drawList(); }

  // 3.4.82 (contract 6): a press on Send re-reads the thread first. When someone answered since (and this value was not asked about yet), the sheet shows the notice and
  // its two buttons instead of sending. A re-read that fails for any reason (offline, refused, timed out, not found) changes nothing: the send goes on as before.
  var REREAD_MS = 8000;
  function freshThread(psid) {
    if (S.demo) return Promise.resolve().then(function () { var t = S.demoThreads.filter(function (x) { return x.psid === psid; })[0]; return t ? normThread(JSON.parse(JSON.stringify(t))) : null; });
    if (!S.client) return Promise.resolve(null);
    return callRpc('concierge_thread_v1', { p_psid: psid }, Math.min(REREAD_MS, RPC_TIMEOUT_MS)).then(function (res) { return res.error ? null : normThread(res.data); });
  }
  function doSend() {
    var c = S.c, d = S.thread.data, sh = S.sheet; if (S.busy || !sh || sh.kind !== 'review' || !d || sh.ans) return;
    var text = c.text.trim(); if (!text || text.length > MAX_TEXT) return;
    if (!S.demo && !online()) { sh.msg = NOT_SENT_OFFLINE; drawSheet(); return; }
    var gen = S.gen, psid = S.psid; sh.msg = ''; sh.checking = true; setBusy(true);
    freshThread(psid).then(null, function () { return null; }).then(function (fresh) {
      if (!S || S.gen !== gen) return;
      if (S.psid !== psid || S.sheet !== sh) { sh.checking = false; if (S.busy) setBusy(false); return; } // the sheet was closed while checking: nothing is sent, the box is free again
      sh.checking = false;
      if (fresh && fresh.psid === psid) {
        readSeq++; S.thread.data = fresh; S.thread.at = nowMs(); S.thread.stale = false; S.thread.sig = null; drawThreadHead(); drawMsgs(); drawCompWin();
        var an = answeredNow(psid, fresh);
        if (an && an.ms > (ansAsked[psid] || 0)) { ansAsked[psid] = an.ms; sh.ans = an; sh.ansAt = nowMs(); setBusy(false); focusSel('#X_sh'); say(fmtAnswered(an.ms, nowMs()) + '. Read that reply before you send yours.'); return; }
      }
      sendNow();
    });
  }
  function sendNow() {
    var c = S.c, d = S.thread.data, sh = S.sheet; if (!sh || sh.kind !== 'review' || !d) { setBusy(false); return; }
    var text = c.text.trim(); if (!text || text.length > MAX_TEXT) { setBusy(false); return; }
    var body = { action: 'send', psid: d.psid, text: text }; // host-reply logic.ts:92 - handoff_id only for the handoff the person saw and ticked when the sheet opened, and only while it is still open
    if (sh.hid && c.mark && d.handoffs.some(function (h) { return h.id === sh.hid && h.status === 'open'; })) body.handoff_id = sh.hid;
    var open = body.handoff_id ? { id: body.handoff_id } : null;
    var gen = S.gen, since = nowMs(); sh.msg = ''; setBusy(true);
    var finish = function (r) {
      if (r.ok) { var svMs = r.data ? Date.parse(r.data.sent_at) : NaN; if (isFinite(svMs)) ownAdd(d.psid, svMs); if (sh.ans) ownAdd(d.psid, sh.ans.ms); } // sent_at = host-reply's time for this reply (absent: old server, uncertain send: nothing adopted, one needless ask); the answer the sheet asked about is known too. Before the screen check: it holds after leaving
      if (!S || S.gen !== gen) return;
      if (r.ok) {
        var recorded = r.data && r.data.recorded !== false;
        var pk0 = c.picked, lastH = d.history && d.history.length ? d.history[d.history.length - 1] : null;
        logSent('messenger', { label: pk0 ? pk0.label : null, edited: pk0 ? pk0.text.trim() !== text : null, need: pk0 && pk0.need ? pk0.need : lastH && lastH.role !== 'guest' && !open ? 'none' : 'reply' });
        if (recorded) { d.history = d.history.concat([{ role: 'bot', text: String(r.data.sent_text || text), at: new Date(nowMs()).toISOString(), own: true }]); S.thread.sig = null; } // own: drawn, never read as an answer (its time is the phone's)
        d.human_until = new Date(nowMs() + HOST_HOLD_DAYS * DAY).toISOString();
        if (body.handoff_id) d.handoffs = d.handoffs.map(function (h) { return h.id === body.handoff_id ? Object.assign({}, h, { status: 'sent' }) : h; });
        setText(''); c.options = null; c.answered = null; c.verdict = null; c.picked = null; c.draftErr = ''; c.repick = false; c.pending = null; c.msg = recorded ? '' : 'The reply was sent, but it could not be saved in the conversation history. It is in Messenger.'; c.msgKind = recorded ? '' : 'warn'; c.msgLinks = !recorded;
        S.sheet = null; S.busy = false; buzz('success'); tell('Reply sent. Cassy stays quiet in this chat for ' + HOST_HOLD_DAYS + ' days.'); say('Reply sent');
        drawAll(); scrollEnd(); focusSel('#X_text');
        if (S.demo) { var t = S.demoThreads.filter(function (x) { return x.psid === d.psid; })[0]; if (t) { t.history = d.history.slice(); t.human_until = d.human_until; t.handoffs = d.handoffs.map(function (h) { return Object.assign({}, h); }); t.updated_at = new Date(nowMs()).toISOString(); } }
        S.thread.sig = null; loadList(true); loadThread(true); return;
      }
      var o = sendOutcome(r);
      S.busy = false; S.sheet = null; c.msg = o.text; c.msgKind = o.maybe ? 'warn' : 'bad'; c.msgLinks = o.maybe || r.code === 'reply_window_closed'; c.pending = o.maybe ? { text: text, since: since } : null;
      buzz('error'); drawAll();
      if (o.maybe || o.refresh) { S.thread.sig = null; loadThread(true); loadList(true); } // read what is on record so the host sees whether it went out
    };
    if (S.demo) { Promise.resolve().then(function () { finish({ ok: true, data: { ok: true, sent_text: text + '\n\n— Sample Host, Cascade Hideaway', sent_at: new Date(nowMs()).toISOString(), recorded: true, handoff_marked: !!body.handoff_id } }); }); return; }
    callFn('host-reply', body).then(finish);
  }

  function fillBox(words) {
    setText((S.c.text.trim() ? S.c.text.replace(/\s+$/, '') + '\n\n' : '') + words); if (S.c.text.length > MAX_TEXT) setText(S.c.text.slice(0, MAX_TEXT));
    S.c.msg = ''; drawCompText(); drawCompMsg(); drawCompFoot(); focusSel('#X_text');
  }
  // The button: "Draft anyway" (the guest already has our reply) forces the last guest message; "Cassy draft" lets the server choose.
  function pressDraft() {
    var d = S.thread.data; if (!d) return;
    var turns = winTurns(d.history), v = S.c.verdict && S.c.verdict.sig === sigOfTurns(turns) ? S.c.verdict : null;
    if ((v && v.kind === 'none') || oursLast(d)) { var last = guestsOf(turns).slice(-1); if (last.length) doDraft([last[0].key]); return; }
    doDraft(null);
  }
  function chatChanged() {
    var c = S.c; c.drafting = false; c.options = null; c.answered = null; c.verdict = null; c.draftErr = CHAT_CHANGED; c.repick = true;
    drawCompDraft(); drawCompFoot(); say(CHAT_CHANGED); S.thread.sig = null; loadThread(true);
  }
  function openPick() {
    var c = S.c, d = S.thread.data; if (S.busy || c.drafting || c.pending || !d || !winOf().open) return;
    var all = guestsOf(winTurns(d.history)), shown = all.slice(-PICK_LAST), done = (c.answered || []).map(function (t) { return t.key; }); if (!shown.length) return;
    S.sheet = { kind: 'pick', turns: shown, ticks: shown.map(function (t) { return done.indexOf(t.key) >= 0; }), sig: sigOfTurns(all) };
    drawSheet(); focusSel('#X_sh');
  }
  function redraft() {
    var sh = S.sheet, d = S.thread.data; if (!sh || sh.kind !== 'pick' || !d) return;
    var keys = sh.turns.filter(function (t, i) { return sh.ticks[i]; }).map(function (t) { return t.key; }); if (!keys.length) return;
    S.sheet = null; drawSheet();
    if (sigOfTurns(guestsOf(winTurns(d.history))) !== sh.sig) { chatChanged(); return; } // a guest wrote while the list was open
    doDraft(keys);
  }
  function demoDraft(list, want) {
    var lastHost = list.map(function (t) { return t.from; }).lastIndexOf('host'), got = want || guestsOf(list.slice(lastHost + 1));
    return { ok: true, data: { need: 'reply', guest_name: 'Sample guest', answers: got.map(function (t) { return t.id; }), guest_text: guestTextOf(got), options: [{ label: 'Short', text: 'Thank you for asking. We will confirm early check-in as soon as we can.' }, { label: 'Warm', text: 'Thank you for telling us. We will do our best to have the room ready for you early and will let you know soon.' }] } };
  }
  // keys = the ticked messages (null: the server picks what still needs an answer). A draft is shown only when it answers exactly what was asked, in an unchanged chat.
  function doDraft(keys) {
    var c = S.c, d = S.thread.data; if (S.busy || c.drafting || c.pending || !d || !winOf().open) return;
    var asked = guestsOf(winTurns(d.history)); if (!asked.length) return;
    if (!S.demo && !online()) { c.draftErr = 'You are offline. Nothing was sent. Try again when you are back online.'; c.repick = false; c.options = null; drawCompDraft(); return; }
    if (!subtle()) { c.draftErr = NO_SUBTLE; c.repick = false; c.options = null; drawCompDraft(); return; }
    var gen = S.gen, psid = S.psid, sig = sigOfTurns(asked);
    c.drafting = true; c.draftErr = ''; c.repick = false; c.options = null; c.answered = null; c.verdict = null; drawCompDraft(); drawCompFoot();
    var stale = function () { return !S || S.gen !== gen || S.psid !== psid || S.c !== c; };
    var fail = function (text) { c.drafting = false; c.draftErr = text; drawCompDraft(); drawCompFoot(); };
    withIds(d.history).then(function (list) {
      if (stale()) return;
      var want = keys ? guestsOf(list).filter(function (t) { return keys.indexOf(t.key) >= 0; }) : null;
      if (keys && want.length !== keys.length) { chatChanged(); return; }
      var body = { psid: psid }; if (want) body.answer_ids = want.map(function (t) { return t.id; });
      var finish = function (r) {
        if (stale()) return;
        if (!r.ok) { if (r.code === 'bad_answer_ids') chatChanged(); else fail(draftError(r)); return; }
        var now = S.thread.data; if (!now || sigOfTurns(guestsOf(winTurns(now.history))) !== sig) { chatChanged(); return; }
        var x = r.data || {}, o = draftOptions(x);
        if (o.length) {
          var got = answeredTurns(x, list, want); if (!got) { chatChanged(); return; }
          c.options = o; c.answered = got;
        } else if (!want && (x.need === 'ack' || x.need === 'none')) {
          c.verdict = { kind: x.need, reason: x.reason, name: tplFirstName(x.guest_name || now.guest_name), sig: sigOfTurns(winTurns(now.history)) };
        } else { fail(DRAFT_ERR.draft_failed); return; }
        c.drafting = false; drawCompDraft(); drawCompFoot(); if (c.options) say(c.options.length + ' draft options ready');
      };
      if (S.demo) { finish(demoDraft(list, want)); return; }
      return callFn('guest-reply-draft', body).then(finish);
    }).then(null, function () { if (!stale() && c.drafting) fail(DRAFT_ERR.draft_failed); });
  }

  // D-463: does this thread still need a reply? The list row's server answer when it has one, else an open handoff.
  // The thread's own needs_reply, else the list row's, else (neither carries it, e.g. a thread opened by link before the list loaded) an open handoff or a last turn that is the guest's.
  function lastIsGuest(d) { var h = d && d.history, l = h && h.length ? h[h.length - 1] : null; return !!l && l.role === 'guest'; }
  function needsNow(d) {
    var cl = S.nrClosed && S.nrClosed[d.psid]; if (cl && cl === seenAt(d)) return false; // closed here and no newer guest turn since (a thread past the list limit carries neither flag)
    if (typeof d.needs_reply === 'boolean') return d.needs_reply;
    var row = S.list && S.list.rows ? S.list.rows.filter(function (r) { return r.psid === d.psid; })[0] : null;
    return row && typeof row.needs_reply === 'boolean' ? row.needs_reply : d.handoffs.some(function (x) { return x.status === 'open'; }) || lastIsGuest(d);
  }
  // The time of the newest guest turn this thread shows, as served (null when none or unreadable): the server refuses the close if a newer guest turn has arrived since.
  function seenAt(d) {
    var h = (d && d.history) || [], i, t, ms;
    for (i = h.length - 1; i >= 0; i--) if (h[i] && h[i].role === 'guest') { t = h[i].ts || h[i].at; ms = Date.parse(t); return isFinite(ms) ? new Date(ms).toISOString() : null; }
    return null;
  }
  // A1.5: an open hand-off that carries a risk reason (urgent, safety or priority; never a routine one) is closed only after a second look.
  function riskyOpen(d) { return (d.handoffs || []).some(function (x) { return x.status === 'open' && x.risk && x.risk !== 'routine'; }); }
  // "No reply needed": concierge_no_reply_v1 closes the reminder and its open handoffs. It sends nothing to the guest (owner and admin; the server checks again).
  function doNoReply() {
    var d = S.thread.data; if (S.busy || !d || !canUse(S.opts.role)) return;
    if (!S.demo && !online()) { if (S.sheet && S.sheet.kind === 'noreply') { S.sheet.msg = 'You are offline, so nothing changed.'; drawSheet(); } else tell('You are offline, so nothing changed.'); return; }
    var gen = S.gen, psid = d.psid, seen = S.sheet && S.sheet.kind === 'noreply' && S.sheet.seen !== undefined ? S.sheet.seen : seenAt(d); setBusy(true); // the time is what the person saw when the confirm opened (or at the tap when there is no confirm), never a later refresh
    var finish = function (res) {
      if (!S || S.gen !== gen) return;
      S.busy = false; var dd = res && res.data;
      if (!(res && res.error) && dd && dd.ok === false && dd.outcome === 'newer_message') { // a guest wrote since this thread was read: nothing was closed
        S.sheet = null; buzz('error'); tell('A new message came in. Read it first.'); say('A new message came in'); S.thread.sig = null; drawAll(); loadThread(true); loadList(true); return;
      }
      if (!(res && res.error) && dd && dd.ok === true) {
        S.sheet = null; (S.nrClosed = S.nrClosed || {})[psid] = seen; d.handoffs.forEach(function (x) { if (x.status === 'open') x.status = 'dismissed'; }); // the word the server writes
        if (S.list && S.list.rows) S.list.rows.forEach(function (r) { if (r.psid === psid) { r.needs_reply = false; r.open_handoffs = 0; } });
        buzz('success'); tell('Closed. Nothing was sent to the guest.'); say('Marked as no reply needed');
        S.thread.sig = null; drawAll(); loadThread(true); loadList(true); return;
      }
      if (res && res.error && isMissing(res.error)) { S.noReplyAbsent = true; tell('Available after the next update.'); }
      else { var m = res && res.error && isDenied(res.error) ? 'Only an owner or admin can do this. Nothing changed.' : 'That did not work, so nothing changed. Try again.'; if (S.sheet && S.sheet.kind === 'noreply') S.sheet.msg = m; else tell(m); }
      buzz('error'); drawThreadHead(); drawSheet();
    };
    if (S.demo) { Promise.resolve().then(function () { var t = S.demoThreads.filter(function (x) { return x.psid === psid; })[0]; if (t) { t.no_reply = true; (t.handoffs || []).forEach(function (x) { if (x.status === 'open') x.status = 'dismissed'; }); } finish({ data: { ok: true, psid: psid, handoffs_closed: 1 } }); }); return; }
    callRpc('concierge_no_reply_v1', { p_psid: psid, p_seen_at: seen }).then(finish);
  }
  function doResume() {
    var sh = S.sheet, d = S.thread.data; if (S.busy || !sh || sh.kind !== 'resume' || !d) return;
    if (!S.demo && !online()) { sh.msg = 'You are offline, so nothing changed.'; drawSheet(); return; }
    var gen = S.gen, psid = d.psid; sh.msg = ''; setBusy(true);
    var finish = function (res) {
      if (!S || S.gen !== gen) return;
      var o = resumeOutcome(res);
      S.busy = false;
      if (o.ok) {
        S.sheet = null; d.human_until = null; buzz('success'); tell('Cassy will answer this guest again from their next message.'); say('Cassy will answer again');
        if (S.demo) { var t = S.demoThreads.filter(function (x) { return x.psid === psid; })[0]; if (t) t.human_until = null; }
        S.thread.sig = null; drawAll(); focusSel('[data-xfocus]'); loadThread(true); loadList(true); return;
      }
      sh.msg = o.text; buzz('error'); drawSheet(); drawThreadHead(); drawList();
    };
    if (S.demo) { Promise.resolve().then(function () { finish({ data: { ok: true, outcome: 'resumed' } }); }); return; }
    callRpc('concierge_resume_cassy_v1', { p_psid: psid }).then(finish); // conversations-api.ts:40
  }

  // ---- push: probe, enable, disable ----
  var DUMMY_ENDPOINT = 'https://probe.invalid/x';
  function setPush(st) { S.push.state = st; pushKnown = st; }
  function pushProbe() {
    if (S.demo || !S.client || !S.opts.swReg || !S.opts.pushKey) return;
    if (pushKnown !== null) { S.push.state = pushKnown; drawPush(); return; } // read once per session: a trip list -> thread -> list does not repeat the probe
    var sup = pushSupport(), gen = S.gen;
    if (sup === 'unsupported') return;
    // The server must know staff_push_unsubscribe_topic_v1 (release s82_inbox_push): a harmless call for an endpoint that does not exist. Missing function = old server = no card.
    callRpc('staff_push_unsubscribe_topic_v1', { p_endpoint: DUMMY_ENDPOINT, p_topic: 'inbox' }).then(function (res) {
      if (!S || S.gen !== gen) return;
      if (res.error && (isMissing(res.error) || isDenied(res.error))) { pushKnown = 'hidden'; return; } // old server: no card, whatever the phone says
      if (sup === 'needs_install' || sup === 'blocked') { setPush(sup); drawPush(); return; } // only a server that has the feature may show these
      return Promise.resolve(S.opts.swReg()).then(function (reg) { return reg && reg.pushManager ? reg.pushManager.getSubscription() : NO_SW; }).then(function (sub) {
        if (!S || S.gen !== gen) return;
        if (sub === NO_SW) { S.push.state = 'hidden'; drawPush(); return; } // no service worker ready on this phone: no card
        if (!sub) { setPush('off'); drawPush(); return; }
        return Promise.resolve(S.client.from('staff_push_subscriptions').select('topics').eq('endpoint', sub.endpoint).limit(1)).then(function (r) {
          if (!S || S.gen !== gen) return;
          var row = r && r.data && r.data[0]; setPush(row && isArr(row.topics) && row.topics.indexOf('inbox') >= 0 ? 'on' : 'off'); drawPush();
        });
      });
    }).catch(function () { if (S && S.gen === gen) { S.push.state = 'hidden'; drawPush(); } });
  }
  function pushToggle() {
    var p = S.push; if (p.busy || (p.state !== 'on' && p.state !== 'off')) return;
    if (!online()) { p.msg = NOT_SENT_OFFLINE.replace('nothing was sent', 'nothing changed'); drawPush(); return; }
    var gen = S.gen; p.busy = true; p.msg = ''; drawPush();
    var fail = function (reason) { if (!S || S.gen !== gen) return; S.push.busy = false; if (reason === 'absent') S.push.state = 'hidden'; else S.push.msg = reason === 'blocked' ? PUSH_WORDS.blocked : reason === 'not_configured' ? PUSH_WORDS.not_configured : PUSH_WORDS.failed; if (reason === 'blocked') S.push.state = 'blocked'; drawPush(); };
    var nav = typeof navigator !== 'undefined' ? navigator : {};
    if (p.state === 'on') { // off: remove the inbox topic only; a paid-notice subscription on the same phone stays
      Promise.resolve(S.opts.swReg()).then(function (reg) { if (!reg || !reg.pushManager) return Promise.reject('absent'); return reg.pushManager.getSubscription(); }).then(function (sub) {
        if (!sub) return { data: { ok: true } };
        return callRpc('staff_push_unsubscribe_topic_v1', { p_endpoint: sub.endpoint, p_topic: 'inbox' });
      }).then(function (res) {
        if (!S || S.gen !== gen) return;
        if (res.error || (res.data && res.data.ok === false)) { fail('failed'); return; }
        S.push.busy = false; setPush('off'); drawPush(); say('Messages from the inbox are off on this phone');
      }).catch(function (e) { fail(e === 'absent' ? 'absent' : 'failed'); });
      return;
    }
    var sup = pushSupport(); if (sup !== 'ready') { S.push.busy = false; S.push.state = sup; drawPush(); return; }
    // permission first, straight from the tap (iPhone only allows the question there), then the key, then the subscription
    var win = typeof window !== 'undefined' ? window : {};
    Promise.resolve(win.Notification.requestPermission()).then(function (perm) {
      if (perm !== 'granted') return Promise.reject('blocked');
      return Promise.resolve(S && S.opts.pushKey()).then(function (key) {
        if (!key) return Promise.reject('not_configured');
        return Promise.resolve(S.opts.swReg()).then(function (reg) { if (!reg || !reg.pushManager) return Promise.reject('absent'); return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }); });
      });
    }).then(function (sub) {
      if (!S || S.gen !== gen) return;
      return callRpc('staff_push_subscribe_v1', subscribeArgs(sub, nav.userAgent)).then(function (res) { // C_push.js:70 arguments plus p_topics
        if (!S || S.gen !== gen) return;
        if (res.error) return fail(isMissing(res.error) ? 'absent' : 'failed'); // PGRST202 also covers "no such argument p_topics": an old server hides the card
        if (res.data && res.data.ok === false) return fail('failed');
        S.push.busy = false; setPush('on'); buzz('success'); drawPush(); say('You will be told on this phone when a guest writes');
      });
    }).catch(function (e) { fail(e === 'blocked' || e === 'not_configured' || e === 'absent' ? e : 'failed'); });
  }

  // ------------------------------------------------------------------------------------------------ s135: the Guide source (guest guide in-guide messages)
  // Same panes as Messenger: the list, a thread, a reply box. Its own state (S.g list, S.gt thread, S.gc reply). Hidden, without a word, until staff_guide_threads_v1 answers with a list.
  function badge(n, word, warn) { return '<span class="X_badge' + (warn ? ' X_badge_warn' : '') + '"><span aria-hidden="true">' + (n > 99 ? '99+' : n) + '</span><span class="X_sr"> ' + esc(n + ' ' + word) + '</span></span>'; }
  function srcToggle() {
    if (!S) return '';
    var hasG = S.g.avail === true, hasA = S.air.avail === true; if (!hasG && !hasA) return '';
    var rows = S.list.rows, needN = rows ? rows.filter(rowNeeds).length : 0, un = S.g.rows ? gUnreadTotal(S.g.rows) : 0;
    var tab = function (v, words) { return '<button type="button" aria-pressed="' + (S.src === v) + '" data-xa="src" data-v="' + v + '">' + words + '</button>'; };
    return '<div class="LC_seg X_src" role="group" aria-label="Inbox source">' +
      tab('msgr', 'Messenger' + (needN ? ' ' + badge(needN, 'need you', true) : '')) +
      (hasG ? tab('guide', 'Guide' + (un ? ' ' + badge(un, 'unread') : '')) : '') + (hasA ? tab('airbnb', 'Airbnb') : '') + '</div>';
  }
  function gVisible() { var f = S.g.filter; return gSort((S.g.rows || []).filter(function (r) { return r.status === f; })); }
  function gRowHtml(r, now) {
    var cur = S.gid === r.id, stay = gStay(r), last = r.last ? (r.last.from === 'staff' ? 'You: ' : '') + r.last.body : 'No messages yet';
    return '<li><button type="button" class="X_row' + (cur ? ' X_cur' : '') + (r.unread ? ' X_unread' : '') + '" data-xa="gopen" data-v="' + esc(r.id) + '"' + (cur ? ' aria-current="true"' : '') + '>' +
      '<span class="X_rowtop"><span class="X_name">' + esc(r.guest_label) + '</span><span class="X_time">' + esc(gRel(gLastAt(r), now)) + '</span></span>' +
      '<span class="X_sub">' + esc((r.channel === 'airbnb' ? 'Airbnb' : 'Direct') + (stay ? ', stay ' + stay : '')) + '</span>' +
      '<span class="X_prev">' + esc(last) + '</span>' + (r.unread ? '<span class="X_chips">' + badge(r.unread, 'unread') + '</span>' : '') + '</button></li>';
  }
  function drawGList() {
    var G = S.g, now = nowMs(), rows = G.rows, h = '';
    var openN = rows ? rows.filter(function (r) { return r.status === 'open'; }).length : 0;
    h += hidName('Conversations') + srcToggle();
    if (rows && rows.length) {
      h += G.filter === 'open' ? showing(openN + ' open', lnk('gfilter', 'Resolved (' + (rows.length - openN) + ')', ' data-v="resolved"')) : showing(rows.length - openN + ' resolved', lnk('gfilter', 'Open (' + openN + ')', ' data-v="open"'));
    }
    if (G.stale && rows) h += note('warn', 'Could not refresh just now. Showing what was read at ' + (G.at ? fmtTime(G.at) : 'the last read') + '.');
    if (!rows) {
      if (G.loading) h += '<div class="X_skel" aria-hidden="true"></div><div class="X_skel" aria-hidden="true"></div><div class="X_skel" aria-hidden="true"></div>';
      else h += '<div class="X_card"><h2 class="X_h3">No connection</h2><p class="X_p">' + esc(G.offline ? 'You are offline, or the connection dropped.' : 'The guide messages could not be read.') + '</p>' + btn('refresh', 'Try again', 'btn-primary') + '</div>';
    } else {
      var vis = gVisible();
      if (!rows.length) h += '<div class="X_card"><h2 class="X_h3">No guide messages yet</h2><p class="X_p">A conversation appears here when a guest writes from the guest guide.</p></div>';
      else if (!vis.length) h += '<div class="X_card"><h2 class="X_h3">' + (G.filter === 'open' ? 'Nothing open' : 'Nothing resolved yet') + '</h2><p class="X_p">' + (G.filter === 'open' ? 'Every guide conversation is resolved.' : 'Resolved conversations are listed here.') + '</p>' + btn('gfilter', G.filter === 'open' ? 'Show resolved' : 'Show open', 'btn-secondary', ' data-v="' + (G.filter === 'open' ? 'resolved' : 'open') + '"') + '</div>';
      else h += '<ul class="X_rows" aria-label="Guide conversations">' + firstRows(vis, olderKey()).map(function (r) { return gRowHtml(r, now); }).join('') + '</ul>' + olderBtn(vis, olderKey());
      h += listFoot(G.at, G.busy);
    }
    put('list', h);
  }
  function drawGThreadHead() {
    var T = S.gt, h = '';
    if (!S.gid) { title(''); menu(''); put('thead', '<div class="X_empty" data-x-wide-only><h2 class="X_h3">Pick a conversation</h2><p class="X_p">The chat opens here.</p></div>'); return; }
    var d = T.data;
    if (!d) {
      title(''); put('gstate', ''); h += menu('');
      if (T.loading) h += '<div class="X_skel" aria-hidden="true"></div><div class="X_skel" aria-hidden="true"></div>';
      else if (T.notFound) h += '<div class="X_card"><h2 class="X_h3">This conversation is no longer available</h2><p class="X_p">Go back to the list.</p></div>';
      else if (T.denied) h += '<div class="X_card"><h2 class="X_h3">The inbox is for owner and admin</h2></div>';
      else h += '<div class="X_card"><h2 class="X_h3">No connection</h2><p class="X_p">This conversation could not be read.</p>' + btn('refresh', 'Try again', 'btn-primary') + '</div>';
      put('thead', h); return;
    }
    var th = d.thread, stay = gStay(th), open = th.status === 'open';
    title(th.guest_label);
    h += menu(mb('refresh', 'Refresh')) + hidName(th.guest_label) + '<p class="X_sub">' + esc((th.channel === 'airbnb' ? 'Airbnb' : 'Direct') + (stay ? ', stay ' + stay : '')) + '</p>';
    var mm = gMerge(d.messages, T.locals), lastM = mm[mm.length - 1], needsReply = !!lastM && lastM.from === 'guest'; // amber only when the guest spoke last
    put('gstate', stateRow(open && needsReply ? 'X_swarn' : '', !open ? 'Resolved' : needsReply ? 'Needs reply' : 'Open', '', lnk(open ? 'gresolve' : 'greopen', open ? 'Resolve' : 'Reopen', S.gbusy ? ' disabled' : ''))); // 3.11.0: the state and its one action, above the box as in Messenger
    h += th.channel === 'airbnb' ? '' : mStrip(null, th.checkin_date, th.checkout_date); // ruling 15: Airbnb threads get no strip
    if (T.stale) h += note('warn', 'Could not refresh just now. Showing what was read at ' + (T.at ? fmtTime(T.at) : 'the last read') + '.');
    put('thead', h);
  }
  function gBubble(m) {
    var staff = m.from === 'staff', loc = m.local, ms = Date.parse(m.at), h;
    h = '<li class="X_msg ' + (staff ? 'X_host' : 'X_guest') + (loc ? ' X_g' + loc.state : '') + '"><div class="X_bub"><div class="X_who"><span>' + (staff ? 'Host' : 'Guest') + '</span><span>' + (isFinite(ms) ? esc(fmtTime(ms)) : '') + '</span></div>' +
      '<p class="X_txt">' + esc(m.body) + '</p>' + (loc && loc.state === 'sending' ? '<p class="X_gstate">Sending</p>' : '') + '</div></li>';
    if (loc && loc.state === 'failed') h += '<li class="X_gfail"><p class="X_note X_bad" role="alert"><span aria-hidden="true">▲</span> ' + esc('Not sent. ' + (loc.err || '')) + '</p><div class="X_actions">' +
      btn('gretry', 'Send again', 'btn-primary', ' data-v="' + esc(loc.cmid) + '"') + btn('gdiscard', 'Discard', 'btn-ghost', ' data-v="' + esc(loc.cmid) + '"') + '</div></li>';
    return h;
  }
  function drawGMsgs() {
    var d = S.gt.data; if (!S.gid || !d) { put('msgs', ''); return; }
    var items = gMerge(d.messages, S.gt.locals), h = '';
    if (!items.length) h += '<p class="X_p X_pad">No messages in this conversation.</p>';
    h += '<ol class="X_msgs" aria-label="Messages">' + items.map(gBubble).join('') + '</ol>';
    put('msgs', h);
  }
  function drawGBanner() {
    var cut = GUIDE_RULE.indexOf('. ') + 1, first = cut > 0 ? GUIDE_RULE.slice(0, cut) : GUIDE_RULE, rest = cut > 0 ? GUIDE_RULE.slice(cut) : ''; // only the first sentence is bold
    put('gbanner', '<div class="X_note X_warn X_rule" id="X_gbanner"><span aria-hidden="true">▲</span><span><strong>' + esc(first) + '</strong>' + esc(rest) + '</span></div>');
  }
  function drawGText() {
    var d = S.gt.data; if (!d) { put('gtext', ''); return; }
    put('gtext', '<label class="X_sr" for="X_gtext">Reply to ' + esc(d.thread.guest_label) + '</label><textarea id="X_gtext" class="X_ta" data-xf="gtext" maxlength="' + GUIDE_MAX + '" rows="2" aria-describedby="X_gbanner" placeholder="The guest reads this in the guide">' + esc(S.gc.text) + '</textarea>');
  }
  function drawGMsg() { var m = S.gc.msg; put('gmsg', m ? note(S.gc.msgKind || 'bad', m) : ''); }
  function drawGFoot() {
    var d = S.gt.data; if (!d) { put('gfoot', ''); put('gsend', ''); return; }
    var c = S.gc, len = c.text.length;
    put('gfoot', (len >= GUIDE_MAX - 100 ? '<span class="X_count' + (len >= GUIDE_MAX - 20 ? ' X_warnt' : '') + '" aria-live="polite">' + len + ' of ' + GUIDE_MAX + ' characters</span>' : '') +
      '<div class="LC_links X_cfl">' + tplLnk(c.sending) + '</div>');
    put('gsend', sendBtn('gsend', c.sending ? 'Sending' : 'Send reply', !c.text.trim() || len > GUIDE_MAX || c.sending ? ' disabled' + (c.sending ? ' aria-busy="true"' : '') : ''));
  }
  function drawGComposer() {
    var show = !!(S.gid && S.gt.data);
    var w = region('gcompwrap'); if (w) w.hidden = !show;
    var m = region('compwrap'); if (m) m.hidden = true;
    drawGBanner(); drawGText(); drawGMsg(); drawGFoot();
  }
  function gSetText(v) { S.gc.text = String(v == null ? '' : v); if (!S.gid) return; if (S.gc.text) { delete gdrafts[S.gid]; gdrafts[S.gid] = S.gc.text; var k = Object.keys(gdrafts); while (k.length > 20) delete gdrafts[k.shift()]; } else delete gdrafts[S.gid]; }
  function gResetCompose() { S.gc = { text: (S.gid && gdrafts[S.gid]) || '', msg: '', msgKind: '', sending: false }; }
  function gUpdateRow(id, fn) {
    var hit = false;
    [S.g.rows, gkeep && gkeep.rows].forEach(function (rows) { (rows || []).forEach(function (r) { if (r.id === id) { fn(r); hit = true; } }); });
    return hit;
  }

  // -- loading --
  function loadGList(quiet) {
    var G = S.g, gen = S.gen;
    if (G.busy || G.avail === false) return Promise.resolve();
    G.busy = true; if (!G.rows && !quiet && S.src === 'guide') { G.loading = true; drawGList(); }
    var done = function (rows, err, avail) {
      if (!S || S.gen !== gen) return;
      G.busy = false; G.loading = false;
      if (avail === false) { // not released yet (or refused): the source goes away without a word
        G.avail = false; G.rows = null; gkeep = null; if (!S.demo) guideKnown = false;
        if (S.src === 'guide') { S.src = 'msgr'; S.gid = ''; go('#inbox'); drawAll(); } else drawList();
        return;
      }
      if (rows) { G.avail = true; if (!S.demo) guideKnown = true; G.rows = rows; G.at = nowMs(); G.stale = false; G.offline = false; gkeep = { rows: rows, at: G.at, role: S.role }; }
      else if (G.rows) G.stale = true;
      else G.offline = !!(err && isOffline(err)) || !online();
      drawList();
    };
    if (S.demo) return Promise.resolve().then(function () { done(S.demoG.map(function (t) { return gRow(demoGuideRow(t, S.demoRead)); }), null, true); });
    if (!S.client || !online()) { done(null, { message: 'offline' }); return Promise.resolve(); }
    var args = S.opts.propertyId ? { p_property_id: S.opts.propertyId } : {};
    return callRpc('staff_guide_threads_v1', args).then(function (res) {
      var av = gAvail(res);
      if (av === false) { done(null, res.error, false); return; }
      if (res.error) { done(null, res.error); return; }
      done(gRows(res.data), null, true);
    });
  }
  function loadGThread(quiet) {
    if (!S.gid) return Promise.resolve();
    var T = S.gt, id = S.gid, gen = S.gen;
    if (T.busy) return Promise.resolve();
    T.busy = true; if (!T.data && !quiet) { T.loading = true; drawGThreadHead(); }
    var done = function (data, err) {
      if (!S || S.gen !== gen || S.gid !== id) return;
      T.busy = false; T.loading = false;
      if (data) {
        var first = !T.data, last = data.messages[data.messages.length - 1], sig = data.messages.length + '|' + (last ? last.id : '') + '|' + data.thread.status;
        T.data = data; T.at = nowMs(); T.stale = false; T.notFound = T.denied = false;
        var pend = gpending[id]; // a send in flight when the screen unmounted: if the thread already holds it, it went out, so the draft goes
        if (first && pend && data.messages.some(function (x) { return x.from === 'staff' && String(x.body).trim() === pend.body && gRecent(x.at, pend.at); })) { delete gpending[id]; if (gdrafts[id] === pend.body) delete gdrafts[id]; if (S.gc.text.trim() === pend.body) S.gc.text = ''; drawGText(); }
        T.locals = T.locals.filter(function (m) { return !(m.state === 'failed' && gMerge(data.messages, [m]).length === data.messages.length); }); // a failed one that is on record did go out
        gUpdateRow(id, function (r) { r.unread = 0; }); // reading the thread marks it read on the server
        var changed = sig !== T.sig; T.sig = sig;
        if (changed || first) { drawGThreadHead(); drawGMsgs(); if (first) { drawGComposer(); scrollEnd(); } } else drawGThreadHead();
        drawList();
      } else if (err && err.code === 'P0002') { T.data = null; T.notFound = true; delete gdrafts[id]; delete gpending[id]; drawGThreadHead(); drawGMsgs(); drawGComposer(); } // a missing thread: neutral words, only this thread's draft goes
      else if (err && !isAuthExpired(err) && isDenied(err)) { T.denied = true; T.data = null; delete gdrafts[id]; delete gpending[id]; drawGThreadHead(); }
      else if (err && !isOffline(err) && !isAuthExpired(err) && /not.?found/i.test(errText(err))) { T.data = null; T.notFound = true; delete gdrafts[id]; delete gpending[id]; drawGThreadHead(); drawGMsgs(); drawGComposer(); }
      else if (T.data) { T.stale = true; drawGThreadHead(); }
      else drawGThreadHead();
    };
    if (S.demo) return Promise.resolve().then(function () {
      var t = S.demoG.filter(function (x) { return x.id === id; })[0]; if (!t) { done(null, { code: 'P0002', message: 'not found' }); return; }
      var row = gRow(demoGuideRow(t, S.demoRead)); S.demoRead[id] = true;
      done({ thread: row, messages: t.messages.map(gMsg) });
    });
    if (!S.client || !online()) { done(null, { message: 'offline' }); return Promise.resolve(); }
    return callRpc('staff_guide_thread_v1', { p_thread_id: id }).then(function (res) {
      if (res.error) { done(null, res.error); return; }
      var t = gThread(res.data); if (!t) done(null, { code: 'P0002', message: 'not found' }); else done(t);
    });
  }

  // -- writes --
  // a staff copy counts as the pending send only if it is no earlier than the send minus 2 minutes (an older identical reply is not it)
  // gRecent compares the server's staff-copy time with the time this device stamped on the pending send, so it trusts the device clock: a clock that runs more than 2 minutes slow
  // can make a real staff copy look old (the send is then kept as pending and tried again with the same key, which the server answers as already done). No behaviour depends on it beyond that.
  function gRecent(at, pendAt) { var t = Date.parse(at), pt = Date.parse(pendAt); return isNaN(pt) || (!isNaN(t) && t >= pt - 120000); }
  var GUIDE_RISKY = /\b(codes?|pins?|passcodes?|gcash|cards?|cvv|otp|passwords?)\b/i;
  // A door code or a payment detail does not belong in the guide. Whole words that are plainly a time (14.00, 12:30, 14.00-15.30), a year (2026, 2026-27), a day range (24-27 Nov) or a date (2026-11-24, 24/11/2026)
  // are set aside first. In what is left, digits joined by single spaces, dots or dashes count as one run (48 21, 4-8-2-1, 1234 5678, 12-34-56), and a run of 4+ digits asks once.
  var GUIDE_PLAIN = [/^(?:[01]?\d|2[0-3])[.:][0-5]\d(?:[-\u2013](?:[01]?\d|2[0-3])[.:][0-5]\d)?$/, /^(?:19|20)\d\d$/, /^(?:0?[1-9]|[12]\d|3[01])[-\u2013](?:0?[1-9]|[12]\d|3[01])$/, /^(?:19|20)\d\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/, /^(?:0?[1-9]|[12]\d|3[01])\/(?:0?[1-9]|1[0-2])(?:\/(?:\d{2}|(?:19|20)\d\d))?$/];
  function yearRange(c) { var m = /^((?:19|20)\d\d)[-\u2013](\d\d|(?:19|20)\d\d)$/.exec(c); if (!m) return false; var a = +m[1], b = m[2].length === 2 ? Math.floor(a / 100) * 100 + +m[2] : +m[2]; return b === a || b === a + 1; }
  function gRisky(text) {
    var s = String(text); if (GUIDE_RISKY.test(s)) return true;
    var kept = s.split(/\s+/).map(function (w) { var c = w.replace(/^[^\d]+|[^\d]+$/g, ''); return yearRange(c) || GUIDE_PLAIN.some(function (re) { return re.test(c); }) ? '|' : w; }).join(' ');
    return (kept.match(/\d+(?:[\s./-]\d+)*/g) || []).some(function (r) { return r.replace(/\D/g, '').length >= 4; });
  }
  function doGSend(confirmed) {
    var c = S.gc, d = S.gt.data; if (!d || c.sending) return;
    var body = c.text.trim(); if (!body || body.length > GUIDE_MAX) return;
    if (!confirmed && gRisky(body)) { S.sheet = { kind: 'gsure', msg: '' }; drawSheet(); focusSel('#X_sh'); return; }
    if (!S.demo && !online()) { c.msg = NOT_SENT_OFFLINE; c.msgKind = 'bad'; drawGMsg(); return; }
    var pend = S.gid && gpending[S.gid], m = { cmid: pend && pend.body === body ? pend.cmid : (S.opts.newKey ? String(S.opts.newKey('gm')) : gCmid()), body: body, at: new Date(nowMs()).toISOString(), state: 'sending', err: '' };
    if (!CMID_RE.test(m.cmid)) m.cmid = gCmid(); // the server needs 8 to 80 safe characters
    if (S.gid) { delete gpending[S.gid]; gpending[S.gid] = { cmid: m.cmid, body: body, at: m.at }; var pk = Object.keys(gpending); while (pk.length > 20) delete gpending[pk.shift()]; }
    var dup = S.gt.locals.filter(function (x) { return x.state === 'failed' && x.cmid === m.cmid; })[0];
    if (dup) { dup.state = 'sending'; dup.err = ''; gSetText(''); if (S.gid) gdrafts[S.gid] = body; c.msg = ''; c.msgKind = ''; c.sending = true; drawGMsgs(); drawGText(); drawGMsg(); drawGFoot(); gSendTry(dup, 0); return; } // the same key already has a failed bubble: retry it, never a second one
    S.gt.locals.push(m); gSetText(''); if (S.gid) gdrafts[S.gid] = body; /* kept until the server confirms, so a remount cannot lose it */ c.msg = ''; c.msgKind = ''; c.sending = true;
    drawGMsgs(); drawGText(); drawGMsg(); drawGFoot(); scrollEnd(); focusSel('#X_gtext');
    gSendTry(m, 0);
  }
  function gSendTry(m, attempt) {
    var gen = S.gen, id = S.gid, c = S.gc, T = S.gt;
    var finish = function (res) {
      if (!S || S.gen !== gen) return;
      var o = gReplyOutcome(res);
      if (o.ok) { // on record: the message moves from "local" to the thread (answer {already:true} means an earlier try had landed)
        if (!m.logged) { m.logged = true; logSent('guide'); }
        var at = o.at || m.at, d = T.data; m.id = o.id || m.id; if (gdrafts[id] === m.body) delete gdrafts[id]; delete gpending[id];
        T.locals = T.locals.filter(function (x) { return x !== m; });
        if (d && S.gid === id) {
          var have = o.id && d.messages.some(function (x) { return x.id === o.id; });
          if (!have) d.messages.push({ id: o.id || 'sent:' + m.cmid, from: 'staff', body: m.body, at: at, staff_user_id: null });
          d.thread.last_staff_at = at; d.thread.last = { from: 'staff', body: m.body, at: at };
        }
        gUpdateRow(id, function (r) { r.last_staff_at = at; r.last = { from: 'staff', body: m.body, at: at }; });
        c.sending = false; T.sig = null; buzz('success'); say('Reply sent');
        drawGMsgs(); drawGFoot(); drawList(); scrollEnd(); return;
      }
      if (o.retry && attempt === 0) { // may not have arrived: one more try with the SAME client_msg_id, so a first copy that did land is not doubled
        var t = setTimeout(function () { var i = S && S.timers.indexOf(t); if (S && i >= 0) S.timers.splice(i, 1); if (!S || S.gen !== gen) return; gSendTry(m, 1); }, GUIDE_RETRY_MS);
        S.timers.push(t); return;
      }
      m.state = 'failed'; m.err = o.text; c.sending = false; buzz('error'); say('Reply not sent');
      drawGMsgs(); drawGFoot();
    };
    if (S.demo) { Promise.resolve().then(function () { var t = S.demoG.filter(function (x) { return x.id === id; })[0], at = new Date(nowMs()).toISOString(); if (t) { t.messages.push({ id: 'demo-' + m.cmid, from: 'staff', body: m.body, at: at, staff_user_id: 'demo-staff' }); S.demoRead[id] = true; } finish({ data: { ok: true, id: 'demo-' + m.cmid, at: at }, error: null }); }); return; }
    if (!S.client) { finish({ data: null, error: { message: 'offline' } }); return; }
    callRpc('staff_guide_reply_v1', gReplyArgs(id, m.body, m.cmid)).then(finish);
  }
  function doGRetry(cmid) {
    var m = S.gt.locals.filter(function (x) { return x.cmid === cmid && x.state === 'failed'; })[0]; if (!m || S.gc.sending) return;
    if (!S.demo && !online()) { S.gc.msg = NOT_SENT_OFFLINE; S.gc.msgKind = 'bad'; drawGMsg(); return; }
    m.state = 'sending'; m.err = ''; S.gc.sending = true; drawGMsgs(); drawGFoot(); gSendTry(m, 0); // the same key as before
  }
  function doGDiscard(cmid) {
    var m = S.gt.locals.filter(function (x) { return x.cmid === cmid && x.state === 'failed'; })[0]; if (!m) return;
    S.gt.locals = S.gt.locals.filter(function (x) { return x !== m; });
    if (!S.gc.text.trim()) { gSetText(m.body); drawGText(); } // the words go back in the box, nothing is lost
    drawGMsgs(); drawGFoot();
  }
  function doGResolve(resolved) {
    var d = S.gt.data; if (!d || S.gbusy) return;
    var id = d.thread.id, was = d.thread.status, to = resolved ? 'resolved' : 'open', gen = S.gen;
    if (!S.demo && !online()) { tell('You are offline, so nothing changed.'); return; }
    S.gbusy = true; d.thread.status = to; gUpdateRow(id, function (r) { r.status = to; }); drawGThreadHead(); drawList();
    var finish = function (res) {
      if (!S || S.gen !== gen) return;
      S.gbusy = false;
      var bad = !res || res.error || (res.data && res.data.ok === false);
      if (bad) { d.thread.status = was; gUpdateRow(id, function (r) { r.status = was; }); buzz('error'); tell(resolved ? 'Could not resolve this conversation. Nothing changed.' : 'Could not reopen this conversation. Nothing changed.'); }
      else { buzz('success'); say(resolved ? 'Conversation resolved' : 'Conversation reopened'); T_sigReset(); }
      drawGThreadHead(); drawList();
    };
    if (S.demo) { Promise.resolve().then(function () { var t = S.demoG.filter(function (x) { return x.id === id; })[0]; if (t) t.status = to; finish({ data: { ok: true }, error: null }); }); return; }
    callRpc('staff_guide_resolve_v1', { p_thread_id: id, p_resolved: !!resolved }).then(finish);
  }
  function T_sigReset() { if (S && S.gt) S.gt.sig = null; }

  // ------------------------------------------------------------------------------------------------ 3.4.68: the Airbnb source (Airbnb's e-mails, guest turns only)
  // Read through staff-inbox-recent { scope: 'airbnb' } (owner and admin; the server checks). Draft and copy only: this source has no send button and no send call.
  var AIR_KEY_RE = /^a:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
  var AIR_SUB = /^airbnb:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
  var AIR_URL = 'https://www.airbnb.com/hosting/inbox';
  var AIR_NOTE = 'Airbnb messages come from Airbnb\u2019s e-mails. Reply in Airbnb.';
  var COPY_FAILED = 'Copy did not work on this phone. Press and hold the text to copy it.';
  function aRow(r) {
    var m = r && typeof r.thread_key === 'string' ? AIR_KEY_RE.exec(r.thread_key) : null; if (!m || r.channel !== 'airbnb') return null;
    var turns = (isArr(r.turns) ? r.turns : []).filter(function (t) { return t && typeof t.id === 'string' && t.from === 'guest' && typeof t.text === 'string' && t.text.trim(); })
      .map(function (t) { return { id: t.id, key: t.id, from: 'guest', text: t.text, at: String(t.at || '') }; });
    return { id: m[1].toLowerCase(), thread_key: r.thread_key, channel: 'airbnb', first_name: r.first_name ? String(r.first_name) : '', stay: r.stay ? String(r.stay) : '', checkin_date: dateOnly(r.checkin_date), checkout_date: dateOnly(r.checkout_date),
      need: r.need ? String(r.need) : '', reason: r.reason ? String(r.reason) : '', last_at: r.last_at ? String(r.last_at) : null, turns: turns };
  }
  // the server's answer, or null when it is not the owner's Airbnb list (an older server ignores the body and answers the five-recent list with no scope)
  function aAnswer(d) { return d && d.ok === true && d.scope === 'airbnb' && isArr(d.rows) ? d.rows.map(aRow).filter(Boolean) : null; }
  function aSig(r) { return r ? sigOfTurns(r.turns) : ''; }
  function aViewSig(r) { return r ? JSON.stringify([aSig(r), r.first_name, r.need, r.checkin_date, r.checkout_date]) : ''; }
  function aCur() { return S && S.aid && S.air.rows ? S.air.rows.filter(function (r) { return r.id === S.aid; })[0] || null : null; }
  function aName(r) { return r.first_name || 'Guest'; }
  function aReset() { S.ac = { drafting: false, draftErr: '', repick: false, options: null, answered: null, verdict: null, need: '', sig: '', copied: '', copyErr: '' }; }

  function demoAir(nowMs_) {
    var iso = function (agoMin) { return new Date(nowMs_ - agoMin * 60000).toISOString(); };
    var day = function (offset) { return new Date(nowMs_ + 8 * HOUR + offset * DAY).toISOString().slice(0, 10); };
    var mk = function (n, name, stay, inOff, outOff, need, msgs) {
      return { thread_key: 'a:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa' + n, channel: 'airbnb', first_name: name, stay: stay, checkin_date: day(inOff), checkout_date: day(outOff), need: need, reason: need === 'ack' ? 'thanks' : 'question',
        last_at: msgs[msgs.length - 1].at, turns: msgs };
    };
    return [
      mk(1, 'Demo Five', 'staying', -1, 4, 'reply', [{ id: 'air-1', from: 'guest', text: 'Where do we leave the key?', at: iso(11) }]),
      mk(2, 'Demo Six', 'arriving', 7, 9, 'ack', [{ id: 'air-2', from: 'guest', text: 'Thank you, see you on the day.', at: iso(60 * 26) }]),
      mk(3, 'Demo Seven', 'left', -6, -3, 'reply', [{ id: 'air-3', from: 'guest', text: 'Did we leave a charger behind?', at: iso(60 * 50) }])
    ];
  }

  // -- Show older: the five first rows in the list's own sort, then one button for the rest. "Needs you" never hides a row, and no unread Guide chat is hidden (they sort first). --
  var FIRST_ROWS = 5;
  function shownCount(vis) { return Math.max(FIRST_ROWS, vis.filter(function (r) { return r.unread > 0; }).length); }
  function firstRows(vis, key) { return key && !older[key] ? vis.slice(0, shownCount(vis)) : vis; }
  function olderBtn(vis, key) { var n = vis.length - shownCount(vis); return key && !older[key] && n > 0 ? btn('older', 'Show older (' + n + ')', 'btn-secondary OL_older', ' data-v="' + key + '"') : ''; }
  function olderKey() { return S.src === 'guide' ? 'guide-' + S.g.filter : S.src === 'airbnb' ? 'airbnb' : S.filter === 'all' ? 'msgr' : ''; }
  function showOlder(key) {
    if (!key || key !== olderKey()) return;
    var vis = S.src === 'guide' ? gVisible() : S.src === 'airbnb' ? S.air.rows || [] : visibleRows(), at = shownCount(vis), first = vis[at];
    older[key] = true; drawList(); if (!first) return;
    var n = vis.length - at; say(n + (n === 1 ? ' older conversation shown' : ' older conversations shown'));
    focusSel('[data-xa="' + (S.src === 'guide' ? 'gopen' : S.src === 'airbnb' ? 'aopen' : 'open') + '"][data-v="' + (S.src === 'airbnb' || S.src === 'guide' ? first.id : first.psid) + '"]');
  }

  // -- list --
  function aRowHtml(r, now) {
    var cur = S.aid === r.id, stay = gStay(r), last = r.turns.length ? r.turns[r.turns.length - 1].text : '';
    return '<li><button type="button" class="X_row' + (cur ? ' X_cur' : '') + '" data-xa="aopen" data-v="' + esc(r.id) + '"' + (cur ? ' aria-current="true"' : '') + '>' +
      '<span class="X_rowtop"><span class="X_name">' + esc(aName(r)) + '</span><span class="X_time">' + esc(fmtListTime(r.last_at, now)) + '</span></span>' +
      (stay ? '<span class="X_sub">' + esc('Stay ' + stay) + '</span>' : '') +
      '<span class="X_prev">' + esc(last) + '</span>' +
      (r.need === 'reply' ? '<span class="X_sub">Guest wrote</span>' : '') + '</button></li>';
  }
  function drawAList() {
    var A = S.air, now = nowMs(), rows = A.rows, h = '';
    h += hidName('Conversations') + srcToggle();
    if (A.stale && rows) h += note('warn', 'Could not refresh just now. Showing what was read at ' + (A.at ? fmtTime(A.at) : 'the last read') + '.');
    if (!rows) {
      if (A.loading) h += '<div class="X_skel" aria-hidden="true"></div><div class="X_skel" aria-hidden="true"></div><div class="X_skel" aria-hidden="true"></div>';
      else h += '<div class="X_card"><h2 class="X_h3">No connection</h2><p class="X_p">' + esc(A.offline ? 'You are offline, or the connection dropped.' : 'The Airbnb messages could not be read.') + '</p>' + btn('refresh', 'Try again', 'btn-primary') + '</div>';
    } else {
      if (!rows.length) h += '<div class="X_card"><h2 class="X_h3">No Airbnb messages yet</h2><p class="X_p">A conversation appears here when Airbnb e-mails a guest message.</p></div>';
      else h += '<ul class="X_rows" aria-label="Airbnb conversations">' + firstRows(rows, 'airbnb').map(function (r) { return aRowHtml(r, now); }).join('') + '</ul>' + olderBtn(rows, 'airbnb');
      h += '<p class="X_sub">' + esc(AIR_NOTE) + '</p>' + listFoot(A.at, A.busy);
    }
    put('list', h);
  }

  // -- thread --
  function drawAThreadHead() {
    var A = S.air, h = '';
    if (!S.aid) { title(''); menu(''); put('thead', '<div class="X_empty" data-x-wide-only><h2 class="X_h3">Pick a conversation</h2><p class="X_p">The chat opens here.</p></div>'); return; }
    var r = aCur();
    h += menu(r ? mb('refresh', 'Refresh') : ''); title(r ? aName(r) : '');
    if (!r) {
      if (A.rows) h += '<div class="X_card"><h2 class="X_h3">This conversation is no longer in the list</h2><p class="X_p">Go back to the list.</p></div>';
      else if (A.loading || (A.busy && !A.offline)) h += '<div class="X_skel" aria-hidden="true"></div><div class="X_skel" aria-hidden="true"></div>';
      else h += '<div class="X_card"><h2 class="X_h3">No connection</h2><p class="X_p">This conversation could not be read.</p>' + btn('refresh', 'Try again', 'btn-primary') + '</div>';
      put('thead', h); return;
    }
    var ast = gStay(r); h += hidName(aName(r)) + '<p class="X_sub">Airbnb' + (ast ? esc(', stay ' + ast) : '') + '</p>';
    if (A.stale) h += note('warn', 'Could not refresh just now. Showing what was read at ' + (A.at ? fmtTime(A.at) : 'the last read') + '.');
    put('thead', h);
  }
  function drawAMsgs() {
    var r = aCur(); if (!r) { put('msgs', ''); return; }
    var today = dayKey(nowMs());
    put('msgs', (r.turns.length ? '' : '<p class="X_p X_pad">No messages stored for this guest.</p>') + '<ol class="X_msgs" aria-label="Messages">' + r.turns.map(function (t) {
      var ms = Date.parse(t.at), when = !isFinite(ms) ? '' : dayKey(ms) === today ? fmtTime(ms) : fmtStamp(t.at);
      return '<li class="X_msg X_guest"><div class="X_bub"><div class="X_who"><span>Guest</span><span>' + esc(when) + '</span></div><p class="X_txt">' + esc(t.text) + '</p></div></li>';
    }).join('') + '</ol>');
  }
  function drawAComp() {
    var r = aCur(), w = region('acompwrap'); if (w) w.hidden = !r;
    if (!r) { put('acomp', ''); return; }
    var c = S.ac, v = c.verdict, ack = r.need === 'ack' || (!!v && v.kind === 'ack'), served = !!v && v.kind === 'none', h = '';
    if (ack) h += '<div class="CI_opt CI_closer" role="group" aria-label="Suggested closer"><span class="lb">Thanks only \u00b7 suggested closer</span>' + esc(closerText(r)) + '</div>' +
      btn('acloser', ic('clip') + (c.copied === 'closer' ? 'Copied' : 'Copy closer'), 'btn-primary OL_older');
    if (served) h += '<p class="CI_state" role="status">' + ic('check') + (v.reason === 'will_write_again' ? 'Guest will write again' : 'Guest has your reply') + '</p>';
    if (c.copyErr) h += note('bad', c.copyErr);
    if (c.drafting) h += '<div class="X_note X_info" role="status">Cassy is writing options. Nothing is sent.</div>';
    else if (c.draftErr) h += note('bad', c.draftErr, c.repick && r.turns.length ? '<div class="X_actions">' + btn('change', 'Pick again', 'btn-secondary') + '</div>' : '');
    else if (c.options) {
      h += '<div class="X_opts">' + (c.answered ? '<p class="CI_ans">Answers: ' + esc(answersLine(c.answered)) + ' \u00b7 <button type="button" class="CI_chg" data-xa="change">Change</button></p>' : '') + c.options.map(function (o, i) {
        return '<div class="X_opt"><strong class="X_optl">' + esc(o.label) + '</strong><p class="X_p X_pre">' + esc(o.text) + '</p>' + btn('acopy', ic('clip') + (c.copied === 'o' + i ? 'Copied' : 'Copy'), 'btn-secondary', ' data-v="' + i + '"') + '</div>';
      }).join('') + btn('draft-close', 'Close the options', 'btn-ghost') + '</div>';
    }
    h += btn('draft', ic('sparkles') + (ack || served ? 'Draft anyway' : 'Cassy draft'), (ack || served || c.drafting || !r.turns.length ? 'btn-secondary' : 'btn-primary') + ' OL_older', !r.turns.length || c.drafting ? ' disabled' : '') +
      '<p class="X_sub">Copy the reply, then paste it in Airbnb.</p><div class="LC_links X_cfl">' + tplLnk(false) + lnkOut(AIR_URL, 'Open Airbnb messages') + '</div>'; // 3.11.0: one large button, the rest as text links
    put('acomp', h);
  }
  function drawAComposer() {
    ['compwrap', 'gcompwrap'].forEach(function (n) { var k = region(n); if (k) k.hidden = true; });
    drawAComp();
  }

  // -- loading --
  function aGone() { // an older server, or a refusal: the tab goes away without a word and every row read before is dropped
    var A = S.air; A.avail = false; A.rows = null; A.at = 0; akeep = null; if (!S.demo) airKnown = false;
    aReset(); if (S.sheet && S.sheet.air) { S.sheet = null; drawSheet(); }
    if (S.src === 'airbnb') { S.src = 'msgr'; S.aid = ''; var w = region('acompwrap'); if (w) w.hidden = true; put('acomp', ''); go('#inbox'); drawAll(); } else drawList();
  }
  function aChanged() { // the open chat is not the one that was asked about: whatever was written for it is dropped
    aReset(); S.ac.draftErr = CHAT_CHANGED; S.ac.repick = true; say(CHAT_CHANGED);
  }
  function loadAList(quiet) {
    var A = S.air, gen = S.gen;
    if (A.busy || A.avail === false) return Promise.resolve();
    A.busy = true; if (!A.rows && !quiet && S.src === 'airbnb') { A.loading = true; drawAList(); drawAThreadHead(); }
    var done = function (r) {
      if (!S || S.gen !== gen) return;
      A.busy = false; A.loading = false;
      var rows = r.ok ? aAnswer(r.data) : null;
      if ((r.ok && !rows) || r.status === 400 || r.status === 403) { aGone(); return; } // 400 is also callFn's answer for a 200 that says ok: false
      if (rows) {
        A.avail = true; if (!S.demo) airKnown = true; A.rows = rows; A.at = nowMs(); A.stale = false; A.offline = false; akeep = { rows: rows, at: A.at, role: S.role };
        if (S.ac.sig && (S.ac.options || S.ac.drafting || S.ac.verdict) && aSig(aCur()) !== S.ac.sig) aChanged();
      } else if (A.rows) A.stale = true; // 401, 502 or no connection: temporary, what was read stays
      else A.offline = !!r.net || !online();
      drawList();
      if (S.src !== 'airbnb') return;
      var sig = aViewSig(aCur()), changed = !rows || sig !== A.viewSig; A.viewSig = sig;
      drawAThreadHead(); if (changed) { drawAMsgs(); drawAComp(); } // an unchanged chat is not redrawn under your fingers
    };
    if (S.demo) return Promise.resolve().then(function () { done({ ok: true, data: { ok: true, scope: 'airbnb', rows: demoAir(nowMs()) } }); });
    if (!S.client || !online()) { done({ ok: false, status: 0, net: true }); return Promise.resolve(); }
    return callFn('staff-inbox-recent', { scope: 'airbnb' }).then(done);
  }

  // -- draft and copy (no send) --
  function aPressDraft() {
    var r = aCur(); if (!r || !r.turns.length) return;
    var v = S.ac.verdict;
    aDraft(r.need === 'ack' || v ? [r.turns[r.turns.length - 1].id] : null);
  }
  // ids = the ticked messages (null: the server picks). A draft is shown only for the chat and the turns it was asked about.
  function aDraft(ids) {
    var r = aCur(); if (!r || !r.turns.length || S.ac.drafting) return;
    if (!S.demo && !online()) { aReset(); S.ac.draftErr = 'You are offline. Nothing was sent. Try again when you are back online.'; drawAComp(); return; }
    var gen = S.gen, aid = S.aid, sig = aSig(r);
    aReset(); var c = S.ac; c.drafting = true; c.sig = sig; drawAComp();
    var stale = function () { return !S || S.gen !== gen || S.aid !== aid || S.ac !== c; };
    var fail = function (text) { c.drafting = false; c.draftErr = text; drawAComp(); };
    var changed = function () { aChanged(); drawAComp(); loadAList(true); };
    var body = { thread_key: r.thread_key }; if (ids) body.answer_ids = ids;
    var finish = function (res) {
      if (stale()) return;
      if (!res.ok) { if (res.code === 'bad_answer_ids') { changed(); return; } fail(draftError(res)); if (res.status === 403) loadAList(true); return; }
      var now = aCur(), x = res.data || {}; if (!now || aSig(now) !== sig || (x.thread_key && x.thread_key !== now.thread_key)) { changed(); return; }
      var o = draftOptions(x);
      if (o.length) {
        var asked = isArr(x.answers) ? x.answers : [], got = now.turns.filter(function (t) { return asked.indexOf(t.id) >= 0; });
        if (!asked.length || got.length !== asked.length || (ids && (ids.length !== got.length || !got.every(function (t) { return ids.indexOf(t.id) >= 0; })))) { changed(); return; }
        c.options = o; c.answered = got; c.need = x.need || '';
      } else if (!ids && (x.need === 'ack' || x.need === 'none')) c.verdict = { kind: x.need, reason: x.reason };
      else { fail(DRAFT_ERR.draft_failed); return; }
      c.drafting = false; drawAComp(); if (c.options) say(c.options.length + ' draft options ready');
    };
    if (S.demo) {
      var want = ids || r.turns.map(function (t) { return t.id; });
      Promise.resolve().then(function () { finish({ ok: true, data: { ok: true, need: 'reply', answers: want, options: [{ label: 'Short', text: 'Thank you for asking. We will check and tell you shortly.' }, { label: 'Warm', text: 'Thank you for your message. We will check this for you and write back as soon as we can.' }] } }); });
      return;
    }
    callFn('guest-reply-draft', body).then(finish);
  }
  function aOpenPick() {
    var r = aCur(); if (!r || !r.turns.length || S.ac.drafting) return;
    var shown = r.turns.slice(-PICK_LAST), was = (S.ac.answered || []).map(function (t) { return t.id; });
    S.sheet = { kind: 'pick', air: true, turns: shown, ticks: shown.map(function (t) { return was.indexOf(t.id) >= 0; }), sig: aSig(r) };
    drawSheet(); focusSel('#X_sh');
  }
  function aRedraft() {
    var sh = S.sheet, r = aCur(); if (!sh || !sh.air) return;
    var ids = sh.turns.filter(function (t, i) { return sh.ticks[i]; }).map(function (t) { return t.id; }); if (!ids.length) return;
    S.sheet = null; drawSheet();
    if (!r || aSig(r) !== sh.sig) { aChanged(); drawAComp(); return; } // a guest wrote while the list was open
    aDraft(ids);
  }
  function copyNow(text) {
    var nav = typeof navigator !== 'undefined' ? navigator : null;
    if (nav && nav.clipboard && nav.clipboard.writeText) return nav.clipboard.writeText(text).catch(function () { return fallbackCopy(text); });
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
  // the same row X_limited logCopy writes: channel, need, a short label, a wait. Never guest text, never a thread id. Best effort.
  function logCopy(r, need, label) {
    if (!S || !S.client || S.demo || typeof S.client.rpc !== 'function') return;
    var at = r.last_at ? Date.parse(r.last_at) : NaN, wait = isFinite(at) ? Math.max(0, Math.round((nowMs() - at) / 1000)) : null;
    try { Promise.resolve(S.client.rpc('log_cassy_draft_v1', { p_channel: 'airbnb', p_need: ['none', 'ack', 'reply', 'urgent'].indexOf(need) >= 0 ? need : 'reply', p_label: label ? String(label).slice(0, 40) : null, p_action: 'copied', p_edited: false, p_wait_seconds: wait })).then(null, function () {}); } catch (e) { /* a log never blocks a copy */ }
  }
  // which: 'closer' or the option's index
  function aCopy(which) {
    var r = aCur(), c = S.ac; if (!r) return;
    var closer = which === 'closer', o = closer ? { label: 'closer', text: closerText(r) } : c.options && c.options[+which]; if (!o) return;
    var gen = S.gen, aid = S.aid, mark = closer ? 'closer' : 'o' + (+which);
    var stale = function () { return !S || S.gen !== gen || S.aid !== aid || S.ac !== c; };
    var redraw = function () { drawAComp(); focusSel(closer ? '[data-xa="acloser"]' : '[data-xa="acopy"][data-v="' + (+which) + '"]'); };
    copyNow(o.text).then(function () {
      if (stale()) return;
      c.copied = mark; c.copyErr = ''; logCopy(r, closer ? 'ack' : c.need || r.need, o.label); buzz('success'); say('Copied'); redraw();
    }, function () { if (stale()) return; c.copied = ''; c.copyErr = COPY_FAILED; redraw(); });
  }
  function aTemplates() {
    var r = aCur(); if (!r) return;
    try { window.T_TplCtx = { first_name: r.first_name === 'Guest' ? '' : r.first_name, checkin_date: r.checkin_date, checkout_date: r.checkout_date, stay: r.stay, channel: 'airbnb', need: r.need, last_at: r.last_at }; } catch (e) { /* the screen then opens without a guest */ }
    go('#templates/from-inbox/' + encodeURIComponent('airbnb:' + r.id)); // channel airbnb: Templates opens the Airbnb wording; Back comes back to this thread
  }

  // ------------------------------------------------------------------------------------------------ events
  function go(hash) { if (S && S.opts.navigate) S.opts.navigate(hash); }
  function resetCompose() { S.c = { text: (S.psid && drafts[S.psid]) || '', msg: '', msgKind: '', msgLinks: false, drafting: false, draftErr: '', repick: false, options: null, answered: null, verdict: null, mark: true, pending: null, picked: null }; }
  // Templates gets only what this screen already has (a Messenger chat has no stay dates). Handed over in memory; T_templates takes it once.
  function openTemplates() {
    if (S.src === 'airbnb') { aTemplates(); return; }
    var guide = S.src === 'guide', d = guide ? S.gt.data : S.thread.data; if (!d) return;
    var th = guide ? d.thread : null, last = d.history ? d.history[d.history.length - 1] : d.messages[d.messages.length - 1];
    try { window.T_TplCtx = { first_name: tplFirstName(guide ? th.guest_label : d.guest_name), checkin_date: guide ? th.checkin_date : null, checkout_date: guide ? th.checkout_date : null, channel: guide ? 'guide' : 'messenger',
      need: last && (guide ? last.from : last.role) === 'guest' ? 'reply' : 'none', last_at: guide ? th.last_guest_at : replyWindow(d.history, nowMs()).lastGuestAt }; } catch (e) { /* the screen then opens without a guest */ }
    go('#templates/from-inbox/' + encodeURIComponent(guide ? 'guide:' + S.gid : S.psid)); // the Templates Back button reads this to come back to the thread
  }

  function onClick(ev) {
    if (!S) return; closeMenu(ev.target); var mt = S.M && ev.target && ev.target.closest ? ev.target.closest('[data-m]') : null;
    if (mt) { S.M.handle(mt, { mode: 'up' }); return; }
    var t = ev.target && ev.target.closest ? ev.target.closest('[data-xa]') : null; if (!t) return;
    var a = t.getAttribute('data-xa'), v = t.getAttribute('data-v');
    if (t.disabled || t.getAttribute('aria-busy') === 'true') return;
    if ((S.busy || S.gc.sending) && (a === 'src' || a === 'gopen' || a === 'gback' || a === 'gfilter' || a === 'aopen' || a === 'aback' || a === 'older' || a === 'tpl')) return; // a Messenger write or a Guide send is in flight: do not leave the screen under it
    if (S.busy && (a === 'open' || a === 'back' || a === 'refresh' || a === 'filter' || a === 'dash' || a === 'sheet-x' || a === 'edit' || a === 'push' || a === 'resume' || a === 'noreply' || a === 'noreply-go' || a === 'record' || a === 'review' || a === 'read-reply' || a === 'send-anyway' || a === 'draft' || a === 'quick' || a === 'pick' || a === 'change' || a === 'redraft' || a === 'usecloser' || a === 'tpl')) return; // a write is in flight: nothing may orphan it
    if (a === 'open') { if (ev.preventDefault) ev.preventDefault(); if (PSID_RE.test(v || '')) go('#inbox/' + encodeURIComponent(v)); return; }
    if (a === 'back') { go('#inbox'); return; }
    if (a === 'src') { go(v === 'guide' ? '#inbox/guide' : v === 'airbnb' ? '#inbox/airbnb' : '#inbox'); return; } // s135: the Guide source and the guide thread links, all in the hash so the back button works
    if (a === 'gopen') { if (ev.preventDefault) ev.preventDefault(); if (UUID_RE.test(v || '')) go('#inbox/guide:' + v.toLowerCase()); return; }
    if (a === 'gback') { go('#inbox/guide'); return; }
    if (a === 'aopen') { if (ev.preventDefault) ev.preventDefault(); if (UUID_RE.test(v || '')) go('#inbox/airbnb:' + v.toLowerCase()); return; }
    if (a === 'aback') { go('#inbox/airbnb'); return; }
    if (a === 'older') { showOlder(v); return; }
    if (S.src === 'airbnb') { // its own draft, copy and close; nothing here can send
      if (a === 'draft') { aPressDraft(); return; }
      if (a === 'change') { aOpenPick(); return; }
      if (a === 'redraft') { aRedraft(); return; }
      if (a === 'acopy') { aCopy(v); return; }
      if (a === 'acloser') { aCopy('closer'); return; }
      if (a === 'draft-close') { aReset(); drawAComp(); focusSel('[data-xa="draft"]'); return; }
      if (a === 'sheet-x') { S.sheet = null; drawSheet(); focusSel('[data-xa="change"]'); return; }
    }
    if (a === 'gfilter') { S.g.filter = v === 'resolved' ? 'resolved' : 'open'; drawList(); return; }
    if (a === 'gsend') { doGSend(false); return; }
    if (a === 'gsure-go') { S.sheet = null; drawSheet(); doGSend(true); return; }
    if (a === 'gretry') { if (CMID_RE.test(v || '')) doGRetry(v); return; }
    if (a === 'gdiscard') { if (CMID_RE.test(v || '')) doGDiscard(v); return; }
    if (a === 'gresolve' || a === 'greopen') { doGResolve(a === 'gresolve'); return; }
    if (a === 'record') { // R_record sheet over the inbox; the chat id goes to the sheet in memory only
      if (!canUse(S.opts.role) || !S.psid || typeof S.opts.openRecord !== 'function') return;
      var rp = S.psid; S.opts.openRecord({ psid: rp, channel: 'facebook', onSaved: function (res, info) { recorded[rp] = info && info.label || 'saved'; if (S && S.psid === rp) drawThreadHead(); } }); return;
    }
    if (a === 'dash') { go('#door/dashboard/guests/conversations'); return; }
    if (a === 'refresh') { refreshAll(); return; }
    if (a === 'filter') { S.filter = v === 'all' ? 'all' : 'needs'; ls('set', 'cs_x_filter', S.filter); drawList(); return; }
    if (a === 'push') { pushToggle(); return; }
    if (a === 'resume') { S.sheet = { kind: 'resume', msg: '' }; drawSheet(); focusSel('[data-xfocus]'); return; }
    if (a === 'resume-go') { doResume(); return; }
    if (a === 'noreply') { var nd = S.thread.data; if (nd && riskyOpen(nd)) { S.sheet = { kind: 'noreply', msg: '', seen: seenAt(nd) }; drawSheet(); focusSel('[data-xfocus]'); } else doNoReply(); return; }
    if (a === 'noreply-go') { doNoReply(); return; }
    if (a === 'review') {
      unRead();
      if (!canCompose() || !S.c.text.trim() || S.c.text.trim().length > MAX_TEXT) return;
      S.c.msg = ''; S.c.msgKind = ''; S.c.msgLinks = false; drawCompMsg(); var rv0 = S.thread.data, rvo = rv0 && newestOpenHandoff(rv0.handoffs); S.sheet = { kind: 'review', msg: '', hid: rvo ? rvo.id : null }; drawSheet(); focusSel('#X_sh'); coachAsk(S.sheet); return;
    }
    if (a === 'edit' || a === 'sheet-x') { S.sheet = null; drawSheet(); focusSel(S.src === 'guide' ? '#X_gtext' : '#X_text'); return; }
    if (a === 'send') { doSend(); return; }
    if (a === 'coach-use') { // 3.4.91: the coach's wording goes in the box for a final look. It never sends.
      var cu = S.sheet, cw = cu && cu.coach; if (S.busy || !cu || cu.kind !== 'review' || cu.ans || !cw || !cw.suggestion || S.c.pending || nowMs() - (cw.at || 0) < SEND_ANYWAY_GAP) return;
      setText(cw.suggestion); S.c.msg = ''; S.sheet = null; drawSheet(); drawCompText(); drawCompMsg(); drawCompFoot(); focusSel('#X_text'); return;
    }
    if (a === 'send-anyway') { // 3.4.82: the person has seen the notice; the thread is not read again
      var sa = S.sheet; if (S.busy || !sa || sa.kind !== 'review' || !sa.ans || !S.thread.data) return;
      if (nowMs() - (sa.ansAt || 0) < SEND_ANYWAY_GAP) return; // a second tap of a double tap lands where Send was: not a decision
      var nw = answeredNow(S.psid, S.thread.data); // a newer answer reached the phone while the sheet was open: show it, ask again, send nothing
      if (nw && nw.ms !== sa.ans.ms) { sa.ans = nw; ansAsked[S.psid] = nw.ms; sa.ansAt = nowMs(); drawSheet(); focusSel('#X_sh'); say(fmtAnswered(nw.ms, nowMs()) + '. Read that reply before you send yours.'); return; }
      if (!S.demo && !online()) { sa.msg = NOT_SENT_OFFLINE; drawSheet(); return; }
      sendNow(); return;
    }
    if (a === 'read-reply') { // closes the sheet; the reply is in the history: scroll to it, else the anchor (Messenger link) has already opened
      var ra = S.sheet && S.sheet.ans; if (S.busy || !ra) return;
      S.sheet = null; drawSheet();
      if (ra.inHistory) { try { var rk = S.el.querySelector('#X_ans'); if (rk) { revealReply(rk); if (rk.focus) rk.focus({ preventScroll: true }); } } catch (e) { /* scrolling is a courtesy */ } if (ev.preventDefault) ev.preventDefault(); }
      else focusSel('#X_text'); // the Messenger link opened: focus goes back to the reply box
      return;
    }
    if (a === 'draft') { pressDraft(); return; }
    if (a === 'change') { openPick(); return; }
    if (a === 'redraft') { redraft(); return; }
    if (a === 'tpl') { openTemplates(); return; }
    if (a === 'quick') { // fills the box and nothing else: a second tap on Review and send is still needed
      var qs = quickReplies(S.opts.houseTimes), q = qs[+v]; if (!q || !canCompose()) return;
      fillBox(q.text); return;
    }
    if (a === 'usecloser') { // the same: it only fills the box
      var cv = S.c.verdict; if (!cv || cv.kind !== 'ack' || !canCompose()) return;
      var words = closerText({ first_name: cv.name }); if (S.c.text.indexOf(words) >= 0) { focusSel('#X_text'); return; }
      S.c.picked = { label: 'closer', text: words, need: 'ack' }; fillBox(words); return;
    }
    if (a === 'draft-close') { S.c.options = null; S.c.answered = null; S.c.draftErr = ''; S.c.repick = false; drawCompDraft(); return; }
    if (a === 'pick') {
      var src = S.c.options, o = src && src[+v]; if (!o || !o.text || S.c.pending) return;
      S.c.picked = { label: String(o.label || ''), text: String(o.text).slice(0, MAX_TEXT) };
      setText(String(o.text).slice(0, MAX_TEXT)); S.c.msg = ''; S.c.options = null; S.c.draftErr = '';
      drawCompText(); drawCompMsg(); drawCompDraft(); drawCompFoot(); focusSel('#X_text'); return;
    }
  }
  // 3.4.82 (audit r1): after the sheet has closed, put the TOP of the reply just under the sticky app bar and above the composer (both measured). When the composer leaves too little
  // room it is held to a short height while the person reads (class X_reading) and given back the moment they focus it, review again, or leave.
  function revealReply(node) {
    var doc = node.ownerDocument, win = doc && doc.defaultView; if (!win || !win.scrollBy || !node.getBoundingClientRect) return;
    var bar = doc.querySelector('.appbar'), comp = S.el.querySelector('[data-xr="compwrap"]');
    var place = function () { var top0 = (bar ? bar.getBoundingClientRect().bottom : 0) + 8; win.scrollBy({ top: node.getBoundingClientRect().top - top0, left: 0, behavior: 'instant' }); return top0; };
    var top0 = place();
    if (!comp || !comp.classList) return;
    var h = node.getBoundingClientRect().height, gap = comp.getBoundingClientRect().top - top0;
    if (gap < Math.min(h, 120)) { comp.classList.add('X_reading'); place(); }
  }
  function unRead() { try { var cw = S && S.el.querySelector && S.el.querySelector('[data-xr="compwrap"]'); if (cw && cw.classList) cw.classList.remove('X_reading'); } catch (e) { /* none */ } }
  function onInput(ev) {
    if (!S) return; var t = ev.target; if (!t || !t.getAttribute) return; var f = t.getAttribute('data-xf'); if (!f) return;
    if (f === 'text') { setText(t.value); drawCompFoot(); return; } // the box itself is not redrawn
    if (f === 'gtext') { gSetText(t.value); drawGFoot(); return; }
    if (f === 'mark') { S.c.mark = !!t.checked; return; }
    if (f === 'pick' && S.sheet && S.sheet.kind === 'pick') {
      var i = t.getAttribute('data-v'); if (!!t.checked === S.sheet.ticks[+i]) return; // 'input' and 'change' both arrive
      S.sheet.ticks[+i] = !!t.checked; drawSheet(); focusSel('[data-xf="pick"][data-v="' + (+i) + '"]');
    }
  }
  function closeMenu(t) { // any tap but the menu's own button closes it
    try { var m = (S.opts.bar || S.el).querySelector('.X_menu'); if (m && m.open && !(t && t.closest && t.closest('.X_mbtn'))) { m.open = false; return m; } } catch (e) { /* a menu never blocks a tap */ }
    return null;
  }
  function onKey(ev) {
    if (S && ev.key === 'Escape' && !S.sheet) { var mn = closeMenu(null), ms = mn && mn.querySelector('.X_mbtn'); if (ms) ms.focus(); return; }
    if (!S || !S.sheet) return;
    if (ev.key === 'Escape') { if (!S.busy) { S.sheet = null; drawSheet(); } return; }
    if (ev.key === 'Tab') { // keep focus inside the open sheet
      try {
        var k = S.el.querySelectorAll ? S.el.querySelectorAll('[data-xr="sheet"] button:not([disabled]), [data-xr="sheet"] a[href], [data-xr="sheet"] input:not([disabled])') : []; if (!k.length) return;
        var first = k[0], last = k[k.length - 1], act = typeof document !== 'undefined' ? document.activeElement : null;
        if (ev.shiftKey && (act === first || !act)) { ev.preventDefault(); last.focus(); } else if (!ev.shiftKey && act === last) { ev.preventDefault(); first.focus(); }
      } catch (e) { /* never block typing */ }
    }
  }

  // ------------------------------------------------------------------------------------------------ mount / unmount
  function mount(el, opts) {
    opts = opts || {};
    if (S) unmount();
    if (!canUse(opts.role)) { if (opts.navigate) opts.navigate('#home'); return; }
    var sub = String(opts.sub || ''); try { sub = decodeURIComponent(sub); } catch (e) { sub = ''; }
    var f = ls('get', 'cs_x_filter'), now = nowMs();
    var gm = GUIDE_SUB.exec(sub), onGuide = sub === 'guide' || !!gm; // s135: #inbox/guide is the Guide list, #inbox/guide:<thread uuid> a Guide thread (the push link)
    var am = AIR_SUB.exec(sub), onAir = /^airbnb(:|$)/i.test(sub); // 3.4.68: checked before the psid, which would also match "airbnb" and "airbnb:<uuid>"
    S = { el: el, opts: opts, client: opts.client, demo: !!opts.demo, role: opts.role, gen: ++X_gen, src: onGuide ? 'guide' : onAir ? 'airbnb' : 'msgr', gid: gm ? gm[1].toLowerCase() : '', aid: am ? am[1].toLowerCase() : '', psid: !onGuide && !onAir && PSID_RE.test(sub) ? sub : '',
      air: { avail: opts.demo ? true : airKnown, rows: null, at: 0, busy: false, loading: false, stale: false, offline: false, viewSig: '' }, ac: null, filter: f === 'all' ? 'all' : 'needs', busy: false, sheet: null, timers: [], tick: null,
      list: { rows: null, at: 0, busy: false, loading: false, stale: false }, thread: { data: null, at: 0, busy: false, loading: false, sig: null }, push: { state: 'hidden', busy: false, msg: '' }, c: null,
      g: { avail: opts.demo ? true : guideKnown, rows: null, at: 0, busy: false, loading: false, stale: false, offline: false, filter: 'open' }, gt: { data: null, at: 0, busy: false, loading: false, sig: null, locals: [] }, gc: null, gbusy: false, demoG: null, demoRead: {} };
    var ST0 = S; S.M = canUse(opts.role) && typeof window !== 'undefined' && window.M_MSG ? window.M_MSG.controller({ client: opts.client, demo: !!opts.demo, navigate: opts.navigate || null, redraw: function () { if (S !== ST0) return; if (S.src === 'guide') drawGThreadHead(); else if (S.src === 'msgr') drawThreadHead(); } }) : null;
    resetCompose(); gResetCompose(); aReset();
    if (S.psid && ansLeft[S.psid]) { delete ansLeft[S.psid]; S.c.msg = LEFT_CHECKING; S.c.msgKind = 'warn'; } // left while Send said Checking: nothing was sent
    if (S.demo) { S.demoThreads = demoData(now).threads; S.demoG = demoGuide(now); }
    if (S.src === 'guide' && S.g.avail === false) { S.src = 'msgr'; S.gid = ''; go('#inbox'); } // a deep link to a source this server does not have yet: back to Messenger, quietly
    if (S.src === 'airbnb' && S.air.avail === false) { S.src = 'msgr'; S.aid = ''; go('#inbox'); }
    if (!S.demo && akeep && akeep.role === opts.role && now - akeep.at < GUIDE_CACHE_MS && S.air.avail === true) { S.air.rows = akeep.rows; S.air.at = akeep.at; S.air.viewSig = aViewSig(aCur()); }
    if (!S.demo && gkeep && gkeep.role === opts.role && now - gkeep.at < GUIDE_CACHE_MS && S.g.avail === true) { S.g.rows = gkeep.rows; S.g.at = gkeep.at; }
    if (!S.demo && keep && keep.role === opts.role && now - keep.at < 120000) { S.list.rows = keep.rows; S.list.at = keep.at; } // not stale: stale only comes from a failed read
    S.onClick = onClick; S.onInput = onInput; S.onKey = onKey; S.onVis = onVis; S.onFocusIn = function (e) { var t = e && e.target; try { if (t && t.closest && t.closest('[data-xr="compwrap"]')) unRead(); } catch (x) { /* none */ } };
    el.innerHTML = SKELETON; if (opts.bar && opts.bar.addEventListener) { // 3.11.0: the app bar has the More menu and the only Back, so Back is held there while a send is in flight, as the page's own Back was
      S.barEl = opts.bar.parentNode && opts.bar.parentNode.addEventListener ? opts.bar.parentNode : opts.bar;
      S.onBar = function (e) { var bk = e.target && e.target.closest ? e.target.closest('a.iconbtn') : null; if (bk) { if (S && (S.busy || S.gc.sending) && e.preventDefault) e.preventDefault(); return; } onClick(e); };
      S.barEl.addEventListener('click', S.onBar); S.barEl.addEventListener('keydown', S.onKey);
    }
    el.addEventListener('click', S.onClick); el.addEventListener('input', S.onInput); el.addEventListener('change', S.onInput); el.addEventListener('keydown', S.onKey); el.addEventListener('focusin', S.onFocusIn);
    S.onSubmit = function (e) { if (e && e.preventDefault) e.preventDefault(); }; el.addEventListener('submit', S.onSubmit);
    try { if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', S.onVis); } catch (e) { /* ok */ }
    drawAll();
    if (S.demo || S.client) { loadList(false); if (S.psid) loadThread(false); if (S.g.avail !== false) { var gp = loadGList(S.src !== 'guide'), gg = S.gen; if (S.gid) { if (S.g.avail === true) loadGThread(false); else gp.then(function () { if (S && S.gen === gg && S.gid && S.g.avail !== false) loadGThread(false); }); } } if (S.air.avail !== false) loadAList(S.src !== 'airbnb'); pushProbe(); } else { S.list.loading = false; drawList(); if (S.psid) drawThreadHead(); }
    if (S.M && (S.psid || S.gid) && S.src !== 'airbnb' && (S.demo || S.client)) S.M.loadUpcoming(); // after the page is drawn: one read, for the strip under the name
    schedule();
  }
  function unmount() {
    if (!S) return;
    try { S.el.removeEventListener && ['click', 'input', 'change', 'keydown', 'submit'].forEach(function (t, i) { S.el.removeEventListener(t, [S.onClick, S.onInput, S.onInput, S.onKey, S.onSubmit][i]); }); } catch (e) { /* ok */ }
    try { if (typeof document !== 'undefined' && document.removeEventListener) document.removeEventListener('visibilitychange', S.onVis); } catch (e) { /* ok */ }
    try { if (S.barEl) { S.barEl.removeEventListener('click', S.onBar); S.barEl.removeEventListener('keydown', S.onKey); S.opts.bar.innerHTML = ''; } } catch (e) { /* ok */ }
    if (S.tick) clearTimeout(S.tick);
    S.timers.forEach(function (t) { clearTimeout(t); });
    if (S.psid) { if (S.sheet && S.sheet.kind === 'review' && S.sheet.checking) ansLeft[S.psid] = true; } // a send that was still checking never happened
    try { S.el.removeEventListener && S.el.removeEventListener('focusin', S.onFocusIn); } catch (e) { /* ok */ }
    X_gen++; S = null; // a late reply finds no state and is dropped; the typed text goes with it (memory only)
  }

  var api = {
    mount: mount, unmount: unmount,
    _setClock: function (fn) { clock = fn || function () { return Date.now(); }; },
    _setRpcTimeout: function (ms) { RPC_TIMEOUT_MS = ms; }, _setCoachMs: function (ms) { COACH_MS = ms; },
    reset: function () { recorded = {}; ansOwn = {}; ansAsked = {}; ansLeft = {}; keep = null; drafts = {}; pushKnown = null; guideKnown = null; gkeep = null; gdrafts = {}; gpending = {}; airKnown = null; akeep = null; older = {}; try { if (typeof window !== 'undefined') window.T_TplCtx = null; } catch (e) { /* none */ } }, // the shell calls this on sign-out
    _clearKeep: function () { keep = null; gkeep = null; guideKnown = null; akeep = null; airKnown = null; older = {}; }, _clearDrafts: function () { drafts = {}; gdrafts = {}; gpending = {}; }, _setGuideRetry: function (ms) { GUIDE_RETRY_MS = ms; },
    lib: { seenAt: seenAt, riskyOpen: riskyOpen, replyWindow: replyWindow, windowLeft: windowLeft, windowSentence: windowSentence, windowLastHour: windowLastHour, speakerOf: speakerOf, turnRisk: turnRisk, buildTimeline: buildTimeline, newestOpenHandoff: newestOpenHandoff,
      stateChips: stateChips, rowNeeds: rowNeeds, normRow: normRow, sortRows: sortRows, rowWindowChip: rowWindowChip, quickReplies: quickReplies, answeredOf: answeredOf, fmtAnswered: fmtAnswered, clock12: clock12, daysLeftWords: daysLeftWords, lastGuestText: lastGuestText, repliedAlready: repliedAlready, sendOutcome: sendOutcome, draftError: draftError, draftOptions: draftOptions, closerText: closerText, resumeOutcome: resumeOutcome,
      airAnswer: aAnswer, airRow: aRow, threadUrl: threadUrl, subscribeArgs: subscribeArgs, pushSupport: pushSupport, fmtTime: fmtTime, fmtStamp: fmtStamp, fmtListTime: fmtListTime, canUse: canUse, esc: esc,
      REPLY_WINDOW_HOURS: REPLY_WINDOW_HOURS, MAX_TEXT: MAX_TEXT, HISTORY_CAP: HISTORY_CAP, SEND_NOTHING: SEND_NOTHING,
      guide: { risky: gRisky, rule: GUIDE_RULE, MAX: GUIDE_MAX, row: gRow, rows: gRows, msg: gMsg, thread: gThread, sort: gSort, unreadTotal: gUnreadTotal, stay: gStay, rel: gRel, lastAt: gLastAt, cmid: gCmid, replyArgs: gReplyArgs, replyOutcome: gReplyOutcome, merge: gMerge, avail: gAvail, isFnMissing: isFnMissing, CMID_RE: CMID_RE } }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.X_Inbox = api;
})();
