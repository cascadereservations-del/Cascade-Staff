/* Cascade Staff 3.4.70: Coming up (#messages) and Sending (#messages/sending, #messages/sending/<key>), owner and admin only (global M_Messages).
   Coming up: what goes to guests in the next 7 days, with Skip / Undo / I sent it / Copy text and one Pause all button. Sending: how each message goes
   (by hand, remind me, automatic), when, and with which text. The app shows and sets; the server decides and sends. All calls and words live in M_lib (M_MSG).
   One server read per screen, drawn after the page; a failed read says it could not load and never a default "all fine". */
(function () {
  'use strict';
  var S = null;
  function L() { return window.M_MSG; }
  function esc(s) { return L().esc(s); }
  function icon(n, s) { try { return window.ICON ? window.ICON(n, s || 's16') : ''; } catch (e) { return ''; } }
  var ANCHORS = [['before_checkin', 'Before check-in'], ['checkin_day', 'Check-in day'], ['after_checkin', 'After check-in'], ['checkout_day', 'Check-out day'], ['after_checkout', 'After check-out']];
  var NO_OFFSET = { confirmed: 1, checkin_day: 1, checkout_day: 1 };
  var MODES = [['by_hand', 'By hand'], ['remind', 'Remind me'], ['auto', 'Automatic']];

  function hourOf(iso) { var ms = Date.parse(iso); if (!isFinite(ms)) return ''; var p = L().mp(ms); return L().fmtHourOf(p.h); }
  function dec(k) { try { return decodeURIComponent(k); } catch (e) { return k; } }
  function parse(sub) {
    var g = /^all(?:\/([^\/]+))?(\/when)?$/.exec(sub || ''); if (g) return !g[1] ? { view: 'gm', key: '' } : g[1] === 'new' ? { view: 'gmnew', key: '' } : { view: g[2] ? 'gmwhen' : 'gmone', key: dec(g[1]) };
    var m = /^sending(?:\/(.+))?$/.exec(sub || ''); if (!m) return { view: 'up', key: '' }; if (!m[1]) return { view: 'list', key: '' }; return { view: 'edit', key: dec(m[1]) };
  }

  // ---- Coming up
  // 3.11.0 (board ComingAfter): what is sent by hand first (Needs you, Check these and You send these in one card), then Today, Tomorrow and the later days, then what already went, folded.
  var HAND = { needs_you: 1, held: 1, not_sent_window_passed: 1, by_hand: 1 }, GONE = { sent: 1, sent_by_hand: 1 };
  function dayFull(iso) { var p = L().mp(Date.parse(iso)); return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][p.w] + ' ' + dayMon(iso); }
  function dayMon(iso) { var p = L().mp(Date.parse(iso)); return p.d + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][p.m]; }
  function group(rows) {
    var now = L().now(), by = {}, G = [];
    function put(id, r) { (by[id] = by[id] || []).push(r); }
    rows.slice().sort(function (a, b) { return (Date.parse(a.at) || 9e15) - (Date.parse(b.at) || 9e15); }).forEach(function (r) {
      if (GONE[r.state]) return put('done', r);
      var ms = r.at ? Date.parse(r.at) : NaN; if (HAND[r.state] || !isFinite(ms)) return put('hand', r);
      var d = L().dayNo(ms) - L().dayNo(now); put(d < 0 ? (r.can_mark_sent ? 'hand' : 'done') : d === 0 ? 'd0' : d === 1 ? 'd1' : 'later', r); // a past one that never went (skipped while paused) is still sent by hand
    });
    if (by.hand) by.hand = ['needs_you', '', 'by_hand'].reduce(function (o, k) { return o.concat(by.hand.filter(function (r) { return k ? r.state === k : r.state !== 'needs_you' && r.state !== 'by_hand'; })); }, []); // Needs you, then Check these, then You send these
    [['hand', 'Send by hand'], ['d0', 'Today'], ['d1', 'Tomorrow'], ['later', ''], ['done', 'Already sent']].forEach(function (g) {
      var l = by[g[0]]; if (!l) return; var t = g[1];
      if (g[0] === 'later') { var a = dayFull(l[0].at), z = dayFull(l[l.length - 1].at); t = a === z ? a : a + ' to ' + z; }
      if (g[0] === 'done' && l.some(function (r) { return !GONE[r.state]; })) t = 'Already sent or skipped';
      G.push({ id: g[0], title: t, rows: l });
    });
    return G;
  }
  function first(r) { return r.guest_name ? r.guest_name.split(/\s+/)[0] : 'Guest'; }
  function byChan(r) { return r.channel === 'email' ? ', by e-mail' : r.channel === 'messenger' ? ', by Messenger' : r.channel === 'card_only' ? ', to your card' : ''; }
  // why this one is yours, in a few words: the server's reason without its "please ..." tail
  function why(r) {
    var t = String(r.reason || '').replace(/[:.,]\s*please\b.*$/i, '').replace(/^not sent[:,]?\s*/i, '').trim(), low = t ? t.charAt(0).toLowerCase() + t.slice(1) : '';
    if (r.state === 'by_hand') return 'You send this one'; if (r.state === 'held') return 'Held' + (low ? ', ' + low : '');
    if (r.state === 'not_sent_window_passed') return 'Not sent' + (low ? ', ' + low : ''); return t || L().stateOf(r.state).word;
  }
  function rowId(r) { return ' tabindex="-1" data-mrow="' + esc(r.booking_id + '|' + r.key) + '"'; }
  function handRow(r, busy) {
    var ms = r.at ? Date.parse(r.at) : NaN, d = isFinite(ms) ? L().dayNo(ms) - L().dayNo(L().now()) : 0;
    return '<div class="M_when"' + rowId(r) + '><span class="M_time">' + (d ? esc(dayMon(r.at)) + '<br>' : '') + esc(r.at ? hourOf(r.at) : '') + '</span><span class="M_who"><span class="t">' + esc(first(r)) + '</span><span class="s">' + esc(r.title) + '</span><b class="M_st' + (r.state === 'by_hand' ? '' : ' M_st-warn') + '">' + esc(why(r)) + '</b>' + L().links(r, busy) + '</span></div>';
  }
  // A scheduled or skipped one: the row opens the channel in full and Skip or Undo.
  function planRow(r, busy, later) {
    var st = L().stateOf(r.state), ch = L().chanWords(r.channel, r.expected), id = r.booking_id + '|' + r.key, t = r.at ? hourOf(r.at) : '', skip = r.state === 'skipped' || r.state === 'skipped_paused', tomorrow = later ? esc(L().fmtDay(r.at, L().now())) + '<br>' : '';
    return '<details class="M_plan" data-mfold="' + esc(id) + '"' + (S.open && S.open[id] ? ' open' : '') + '><summary class="M_when"' + rowId(r).replace(' tabindex="-1"', '') + '><span class="M_time">' + tomorrow + esc(t) + '</span><span class="M_who"><span class="t">' + esc(first(r)) + '</span><span class="s">' + esc(r.title + (skip ? '' : r.state === 'remind' ? ', reminds you to send' : byChan(r))) + '</span>' +
      (skip ? '<b class="M_st">' + esc(r.reason || st.word) + '</b>' : '') + '</span><span class="chev turn" aria-hidden="true">' + icon('chev') + '</span></summary><div class="M_in2"><p class="s">' + esc([st.word, ch].filter(Boolean).join(', ') + '.' + (r.reason && !skip ? ' ' + r.reason + '.' : '')) + '</p>' + L().links(r, busy) + '</div></details>';
  }
  function doneRow(r) {
    var ch = L().chanWords(r.channel, false), st = L().stateOf(r.state).word, note = r.reason && r.reason.toLowerCase().indexOf(st.toLowerCase()) < 0 && !/^marked as sent by hand$/i.test(r.reason) ? r.reason.charAt(0).toLowerCase() + r.reason.slice(1) : '';
    return '<div class="M_when"' + rowId(r) + '><span class="M_time">' + (r.at ? esc(dayMon(r.at)) + '<br>' + esc(hourOf(r.at)) : '') + '</span><span class="M_who"><span class="t">' + esc(first(r)) + '</span><span class="s">' + esc([r.title, st.toLowerCase() + (r.state === 'sent' && ch ? (r.channel === 'card_only' ? ' to ' : ' by ') + ch : ''), note].filter(Boolean).join(', ')) + '</span></span></div>';
  }
  function pauseLine(paused) { return paused === true ? 'Automatic messages are paused. Nothing goes until you resume.' : paused === false ? 'Automatic messages are on' : paused === undefined ? '' : 'The pause state could not be read here. It shows under How and when each message goes.'; }
  function upHtml() {
    var U = S.C.up, h = '<div class="M_root">';
    if (U.phase === 'fail') return h + L().failBox(U.words, true) + '</div>';
    if (U.phase !== 'ok') return h + '<div class="skel" style="height:120px"></div></div>';
    var paused = U.rows.some(function (r) { return r.paused; }) ? true : U.rows.length ? false : S.paused, line = pauseLine(paused); // rows carry the pause state; with none, only the server's settings read says
    if (line) h += '<div class="M_top"><span class="M_on' + (paused === false ? ' M_on-ok' : '') + '">' + (paused === false ? icon('check') : '') + esc(line) + '</span>' +
      (paused == null ? '' : '<button class="LC_link" type="button" data-mp="' + (paused === true ? 'resume' : 'pause') + '"' + (S.C.busy ? ' disabled' : '') + ' aria-label="' + (paused === true ? 'Resume' : 'Pause all') + ' automatic messages">' + (paused === true ? 'Resume' : 'Pause all') + '</button>') + '</div>';
    if (!U.rows.length) h += '<section class="card glass"><p class="sub" style="margin:0">Nothing is scheduled for the next 7 days.</p></section>';
    group(U.rows).forEach(function (g) {
      if (g.id === 'done') { // one closed row; the full list is inside
        h += '<details class="card glass list M_done" data-mfold="done"' + (S.open && S.open.done ? ' open' : '') + '><summary class="rowi"><span class="mid"><span class="t">' + esc(g.title) + '</span><span class="s">' + g.rows.length + (g.rows[0].at ? ' since ' + esc(dayMon(g.rows[0].at)) : '') + '</span></span><span class="chev turn" aria-hidden="true">' + icon('chev') + '</span></summary>' + g.rows.map(doneRow).join('') + '</details>';
        return;
      }
      h += '<section class="M_grp" aria-label="' + esc(g.title) + '"><h2 class="hd M_hd">' + esc(g.title) + (g.id === 'hand' ? ' <span class="M_n">' + g.rows.length + '</span>' : '') + '</h2><div class="card glass list">' + g.rows.map(function (r) { return g.id === 'hand' ? handRow(r, S.C.busy) : planRow(r, S.C.busy, g.id === 'later'); }).join('') + '</div></section>';
    });
    h += L().live(S.C.note) + '<nav class="card glass list" aria-label="Sending"><a class="rowi M_rowi" href="#messages/sending"><span class="mid"><span class="t">How and when each message goes</span></span><span class="chev" aria-hidden="true">' + icon('chev', '') + '</span></a></nav>';
    return h + '</div>';
  }

  // ---- Sending: the list
  function listHtml() {
    var T = S.set, h = '<div class="M_root">';
    if (T.phase === 'fail') return h + L().failBox(T.words, true) + '</div>';
    if (T.phase !== 'ok') return h + '<div class="skel" style="height:120px"></div></div>';
    h += '<section class="card glass M_hero"><h2 class="hd">Sending</h2><p class="sub">' + esc(pauseLine(T.paused)) + '</p></section><nav class="card glass list" aria-label="Messages">';
    T.settings.forEach(function (s) {
      var m = L().MODE[s.mode] || L().MODE.by_hand, when = L().whenOfSetting(s);
      h += '<a class="rowi M_rowi" href="#messages/sending/' + encodeURIComponent(s.key) + '"><span class="mid"><span class="t">' + esc(s.title || 'Guest message') + '</span><span class="s">' + esc(m.word + (when ? ', ' + when.charAt(0).toLowerCase() + when.slice(1) : '')) + '</span></span><span class="chev">' + icon('chev', '') + '</span></a>';
    });
    return h + '</nav></div>';
  }

  // ---- Sending: one message
  function findSetting(key) {
    var s = null; S.set.settings.forEach(function (x) { if (x.key === key) s = x; });
    if (!s && /^tpl:[0-9a-f-]{36}$/i.test(key)) s = { key: key, title: 'This template', mode: 'by_hand', anchor: 'checkin_day', day_offset: 0, hour: 9, window_hours: 3, text_source: 'template', template_id: key.slice(4), version: 0, only_mode_settable: false, auto_allowed: false, auto_why_not: 'checked_on_save' };
    return s;
  }
  function seedEdit(s) { return { s: s, mode: s.mode, anchor: s.anchor, off: s.day_offset, hour: s.hour, src: s.text_source }; }
  function opt(v, t, sel) { return '<option value="' + esc(v) + '"' + (sel ? ' selected' : '') + '>' + esc(t) + '</option>'; }
  // The mode switch and the timing fields are the one form: Sending, Guest messages and New message all draw these.
  function modeSeg(s, E) {
    var h = '<div class="LC_seg" role="group" aria-label="How it goes">'; // 3.11.0: the one switch style
    MODES.forEach(function (m) {
      var off = m[0] === 'auto' && !s.auto_allowed;
      h += '<button type="button" data-em="' + m[0] + '" aria-pressed="' + (E.mode === m[0]) + '"' + (off || S.busy ? ' disabled' : '') + '>' + esc(m[1]) + '</button>';
    });
    return h + '</div>';
  }
  function whenFields(E, srcPick) {
    var offOk = !NO_OFFSET[E.anchor], dis = S.busy ? ' disabled' : '';
    var h = '<label class="M_field">Counted from<select class="M_in" data-ef="anchor"' + dis + '>' + ANCHORS.map(function (a) { return opt(a[0], a[1], E.anchor === a[0]); }).join('') + '</select></label>' +
      '<div class="M_two"><label class="M_field">Days<select class="M_in" data-ef="off"' + (offOk ? dis : ' disabled') + '>' + (function () { var o = ''; for (var i = 0; i <= 30; i++) o += opt(i, !offOk || i === 0 ? 'Same day' : i + (i === 1 ? ' day' : ' days'), (offOk ? E.off : 0) === i); return o; })() + '</select></label>' +
      '<label class="M_field">Time<select class="M_in" data-ef="hour"' + dis + '>' + (function () { var o = ''; for (var i = 0; i < 24; i++) o += opt(i, L().fmtHourOf(i), E.hour === i); return o; })() + '</select></label></div>';
    if (srcPick) h += '<label class="M_field">Text sent<select class="M_in" data-ef="src"' + dis + '>' + opt('builtin', 'Airbnb text and direct booking lines', E.src === 'builtin') + opt('template', 'Only the template text', E.src === 'template') + '</select></label>';
    return h + '<p class="help">' + icon('info') + 'Messenger if the guest wrote in the last 23 hours, else e-mail. With neither, you are asked to send it.</p>';
  }
  function saveRow(save) {
    var dis = S.busy ? ' disabled' : '';
    return '<div class="M_two"><button class="btn btn-secondary M_btn" type="button" data-m2="cancel"' + dis + '>' + icon('close') + 'Cancel</button><button class="btn btn-primary M_btn" type="button" ' + save + dis + '>' + icon('check') + 'Save</button></div>';
  }
  function editHtml() {
    var T = S.set, gm = S.view === 'gmwhen', h = '<div class="M_root">';
    if (T.phase === 'fail') return h + L().failBox(T.words, true) + '</div>';
    if (T.phase !== 'ok') return h + '<div class="skel" style="height:120px"></div></div>';
    var it = gm ? item(S.key) : null, s = gm ? it && it.s : findSetting(S.key); if (!s) return h + '<section class="card glass"><p class="sub" style="margin:0">That message is not in the list. <a href="#messages/' + (gm ? 'all">Back to Guest messages' : 'sending">Back to Sending') + '</a></p></section></div>';
    if (!S.ed || S.ed.s.key !== s.key) S.ed = seedEdit(s);
    var E = S.ed, hand = s.by_hand_only === true || s.key === 'mid_stay', tpl = /^tpl:/.test(s.key);
    h += (gm ? '<p class="sub">How and when it goes</p>' : '') + '<section class="card glass M_form" aria-label="' + esc(s.title) + '">' + (gm ? '' : '<h2 class="hd">' + esc(s.title || 'Guest message') + '</h2>');
    if (hand) return h + '<p class="help M_why">' + icon('lock') + esc(L().WHY[s.why || s.key] || 'This message is sent by hand only.') + '</p><div class="M_two"><button class="btn btn-secondary M_btn" type="button" data-m2="cancel">' + icon('back') + 'Back</button></div></section></div>';
    h += modeSeg(s, E);
    if (!s.auto_allowed) h += '<p class="help M_why">' + icon('lock') + esc(L().WHY[s.auto_why_not] || 'This message cannot be automatic.') + '</p>';
    if (s.only_mode_settable) {
      h += '<p class="help">Sent right after the booking is confirmed. Only how it goes can be changed.</p>';
    } else if (E.mode !== 'by_hand') h += whenFields(E, !tpl);
    else if (gm) h += '<p class="help">The app never sends it. You open it and copy the text.</p>';
    h += saveRow('data-m2="save"') + L().live(S.note) + '</section>';
    return h + '</div>';
  }

  // ---- Guest messages (#messages/all): every message by moment of the stay. A template of a built-in moment shows once, joined to its setting.
  var BUILT = { confirmation: 'booking_confirmation', pre_arrival: 'pre_arrival_welcome', checkout_reminder: 'checkout_reminder', after_departure: 'after_departure', mid_stay: 'midstay' };
  // the server's built-in text of these is the standard Airbnb wording plus lines for direct guests
  var PLUS = 'The app sends the standard Airbnb text plus the ';
  var SENT = { confirmation: 'The app sends its own confirmation text.', pre_arrival: PLUS + 'ID, deposit, balance and booking link lines.',
    checkout_reminder: PLUS + 'trash, key card and door lines.', after_departure: PLUS + 'review links.' };
  var GROUPS = ['Before the stay', 'During the stay', 'After the stay', 'Only when needed'];
  var PLACE = { confirmation: [0, 1, 'check', 'guests'], pre_arrival: [0, 2, 'house', 'work'], door_code: [0, 3, 'lock', 'stock'], mid_stay: [1, 4, 'sun', 'money'], checkout_reminder: [1, 5, 'clock', 'figures'], after_departure: [2, 6, 'send', 'guests'] };
  var ANCHOR_GROUP = { confirmed: 0, before_checkin: 0, checkin_day: 0, after_checkin: 1, checkout_day: 1, after_checkout: 2 };
  var CHIPS = [['first_name', 'Guest name'], ['checkin_date', 'Check-in date'], ['checkout_date', 'Check-out date'], ['guide_link', 'Guide link']];
  var UNDO_MS = 6000, PEND = null, HIDDEN = {}; // a removal waits for Undo here: it lives outside the screen, so leaving the page still sends it
  function items() {
    var tpls = S.tpls || [], byKey = {}, used = {}, out = [];
    S.set.settings.forEach(function (s) { byKey[s.key] = s; });
    function add(key, s, t, sort) {
      var door = !!t && t.airbnb_key === 'door_code', review = !!t && t.airbnb_key === 'guest_review', p = PLACE[door ? 'door_code' : key];
      if (door || review) s = { key: key, title: t.title, mode: 'by_hand', by_hand_only: true, why: door ? 'door_code_offer' : 'guest_review', text_source: 'template', version: 0 };
      var g = p ? p[0] : s.mode !== 'by_hand' && ANCHOR_GROUP[s.anchor] != null ? ANCHOR_GROUP[s.anchor] : 3, power = !!t && /power/i.test(t.airbnb_key + ' ' + t.title);
      out.push({ key: key, title: door ? 'Door code' : clean(s.title || (t && t.title) || 'Guest message'), s: s, t: t, grp: g, sort: p ? p[1] : 100 + sort, ic: p ? p[2] : power ? 'zap' : 'chat', kind: p ? p[3] : power ? 'stock' : 'guests', door: door });
    }
    Object.keys(BUILT).forEach(function (k) {
      var t = tpls.filter(function (x) { return x.airbnb_key === BUILT[k]; })[0] || null; if (t) used[t.id] = 1;
      if (byKey[k]) add(k, byKey[k], t, 0); else if (t) used[t.id] = 0;
    });
    tpls.forEach(function (t) {
      if (used[t.id] || HIDDEN[t.id]) return; var key = 'tpl:' + t.id; // a tpl setting whose template is gone is not listed
      add(key, byKey[key] ? Object.assign({}, byKey[key], { title: t.title }) : { key: key, title: t.title, mode: 'by_hand', anchor: 'checkin_day', day_offset: 0, hour: 9, window_hours: 3, text_source: 'template', template_id: t.id, version: 0, auto_allowed: true }, t, t.sort); // no saved row: the server checks 'automatic' on save
    });
    return out.sort(function (a, b) { return a.grp - b.grp || a.sort - b.sort; });
  }
  // no leading emoji or list number in a row title
  function clean(x) { return String(x).replace(/^(?:[\p{Extended_Pictographic}\uFE0F\u200D\s]|(?:\d+(?:\.\d+)+[.)]?|\d+[.)])\s+)+/u, '') || String(x); }
  function item(key) { return items().filter(function (x) { return x.key === key; })[0] || null; }
  function whenWords(it) {
    var s = it.s;
    if (s.mode === 'by_hand') return it.door ? 'When the room is ready' : s.key === 'mid_stay' ? 'You send it' : 'No schedule';
    return s.key === 'confirmation' ? 'At once' : L().whenOfSetting(s).replace(' before check-in', ' before').replace(/(\d) ([ap]m)\b/g, '$1\u00a0$2');
  }
  function howLine(it) { var m = L().MODE[it.s.mode] || L().MODE.by_hand; return '<b class="M_mode M_mode-' + m.tone + '">' + m.word + '</b> · ' + esc(whenWords(it)); }
  function hrefOf(key) { return '#messages/all/' + encodeURIComponent(key); }
  function gmFrame(body) {
    var T = S.set, h = '<div class="M_root">';
    if (T.phase === 'fail') return h + L().failBox(T.words, true) + '</div>';
    if (T.phase !== 'ok') return h + '<div class="skel" style="height:120px"></div></div>';
    return h + body() + '</div>';
  }
  function gmHtml() {
    return gmFrame(function () {
      var all = items(), h = '<p class="sub">What guests receive, and when</p>';
      GROUPS.forEach(function (name, g) {
        var rows = all.filter(function (x) { return x.grp === g; }); if (!rows.length) return;
        h += '<section class="card glass list A_card M_gm" aria-label="' + name + '"><h2 class="hd M_gmhd">' + name + '</h2>' + rows.map(function (x) {
          return '<a class="rowi M_rowi" href="' + hrefOf(x.key) + '"><span class="lead A_k-' + x.kind + '" aria-hidden="true">' + icon(x.ic, '') + '</span><span class="mid"><span class="t">' + esc(x.title) + '</span><span class="s">' + howLine(x) + '</span></span><span class="chev" aria-hidden="true">' + icon('chev', '') + '</span></a>';
        }).join('') + '</section>';
      });
      return h + '<a class="btn btn-primary M_btn M_wide" href="#messages/all/new">' + icon('plus') + 'Add a message</a>';
    });
  }
  function tplLib() { return window.T_Templates && window.T_Templates.lib; }
  function builtIn(it) { return !!SENT[it.key] && it.s.text_source === 'builtin'; }
  function msgText(it) { return builtIn(it) && it.t.air ? '' : it.t.msg; } // the server's built-in text starts from the Airbnb version, never the Messenger one
  function filledOf(it) { var T = tplLib(); return T.fillTemplate(msgText(it) || it.t.air, null, T.houseFacts(S.o.houseTimes), null); }
  function act(a, ic, label, cls) { return '<button class="btn ' + (cls || 'btn-secondary') + ' M_btn" type="button" data-gm="' + a + '"' + (S.busy ? ' disabled' : '') + '>' + icon(ic) + label + '</button>'; }
  function oneHtml() {
    return gmFrame(function () {
      var it = item(S.key);
      if (!it) return '<section class="card glass A_card"><p class="sub" style="margin:0">' + (PEND && PEND.key === S.key ? 'Removing. Tap Undo to keep it.' : 'That message is not in the list.') + ' <a href="#messages/all">Back to Guest messages</a></p></section>';
      var t = it.t, own = !!t && !t.airbnb_key && /^tpl:/.test(it.key), h = '<p class="sub">' + howLine(it) + '</p><section class="card glass A_card" aria-label="Text"><h2 class="hd">Text</h2>';
      if (!t) h += '<p class="sub">There is no template for this message.</p>';
      else {
        h += '<div class="CI_full TE_prev">' + filledOf(it).parts.map(function (p) { return p.t === 'text' ? esc(p.v) : '<span class="TE_f">' + esc(p.t === 'missing' ? p.v.slice(1, -1) : p.v) + '</span>'; }).join('') + '</div><p class="help">Marked words fill in by themselves.</p>';
        if (it.s.text_source === 'template' && t.msg && t.air != null && t.msg !== t.air) h += '<p class="help">E-mail uses the Airbnb version.</p>';
        if (builtIn(it) && it.s.mode !== 'by_hand') h += '<p class="help M_why">' + icon('info') + SENT[it.key] + '</p><p class="help">Edits here change the copy text only.</p>';
        h += '<div class="M_two">' + act('copy', 'clip', 'Copy text', 'btn-primary') + act('edit', 'note', 'Edit text') + act('dup', 'plus', 'Make a copy') + (own ? act('remove', 'xcircle', 'Remove', 'btn-secondary M_danger') : '') + '</div>';
        if (!own && it.s.mode !== 'by_hand') h += '<p class="help">Set it to By hand to stop it.</p>';
      }
      h += L().live(S.note) + '</section>';
      if (!it.s.by_hand_only || it.key === 'mid_stay') h += '<nav class="card glass list" aria-label="When it goes"><a class="rowi M_rowi" href="' + hrefOf(it.key) + '/when"><span class="mid"><span class="t">When it goes</span></span><span class="chev" aria-hidden="true">' + icon('chev', '') + '</span></a></nav>';
      else h += '<p class="help M_why">' + icon('lock') + esc(L().WHY[it.s.why]) + '</p>';
      return h;
    });
  }
  function newHtml() {
    return gmFrame(function () {
      var N = S.nw, E = S.ed, ro = S.busy ? ' readonly' : '';
      return (N.ask ? '<section class="card glass M_form" role="alert"><p>Discard what you typed?</p><div class="M_two">' + act('keep', 'back', 'Keep editing') + act('discard', 'close', 'Discard', 'btn-primary') + '</div></section>' : '') +
        '<section class="card glass M_form" aria-label="New message"><label class="M_field">Name<input class="M_in" type="text" maxlength="80" data-nw="name" value="' + esc(N.name) + '"' + ro + '></label>' +
        '<label class="M_field">Text<textarea class="M_in M_area" maxlength="4000" data-nw="text"' + ro + '>\n' + esc(N.text) + '</textarea></label>' +
        '<p class="help">Add a detail that fills in by itself</p><div class="M_chips">' + CHIPS.map(function (c) { return '<button class="btn btn-secondary M_btn" type="button" data-gm="chip" data-v="' + c[0] + '"' + (S.busy ? ' disabled' : '') + '>' + icon('plus') + c[1] + '</button>'; }).join('') + '</div>' +
        modeSeg(E.s, E) + (E.mode === 'by_hand' ? '' : whenFields(E, false)) + saveRow('data-gm="savenew"') + L().live(S.note) + '</section>';
    });
  }

  // one raw server call of the templates (the message calls live in M_lib)
  function raw(ST, name, args) {
    if (!ST.demo) return L().rpc(ST.client, name, args);
    var rows = tplLib().demoRows();
    return Promise.resolve({ error: null, data: name === 'list_reply_templates_v1' ? rows : { ok: true, outcome: name === 'save_reply_template_v1' ? 'saved' : 'archived', id: 'demo-new' } });
  }
  function loadGuest() {
    var ST = S; ST.set = { phase: 'loading' }; draw();
    var list = function (p) { return raw(ST, 'list_reply_templates_v1', { p_property_id: ST.pid, p_platform: p }); };
    return Promise.all([ST.C.api.settings(), list('airbnb'), list('messenger')]).then(function (r) {
      if (S !== ST) return;
      var ok = function (x) { return !x.error && Array.isArray(x.data); };
      if (!r[0].ok || !ok(r[1]) || !ok(r[2]) || !tplLib()) { ST.set = { phase: 'fail', words: r[0].ok ? L().loadWords(r[1].error || r[2].error) : r[0].words }; return draw(); }
      var by = {};
      r[1].data.forEach(function (x) { by[x.id] = { id: x.id, row: x, air: x.body, msg: '' }; });
      r[2].data.forEach(function (x) { var t = by[x.id] || (by[x.id] = { id: x.id, row: x, air: null }); t.msg = x.body; t.follows = x.follows_airbnb === true; });
      ST.tpls = Object.keys(by).map(function (id) { var t = by[id], x = t.row; return { id: id, title: x.title, airbnb_key: x.airbnb_key || '', version: x.version, sort: x.sort || 0, stage: x.stage || null, lang: x.lang || 'en', air: t.air, msg: t.msg, follows: !!t.follows }; });
      ST.set = { phase: 'ok', paused: r[0].paused, settings: r[0].settings }; if (ST.view !== 'gmnew') ST.ed = null; draw();
      var it = /^gm(one|when)$/.test(ST.view) ? item(ST.key) : null; if (it && ST.o.setTitle) ST.o.setTitle(it.title);
    });
  }
  function toast(ST, words, action) { if (ST.o.toast) ST.o.toast(words, action); }
  function go(ST, hash) { if (ST.o.navigate) ST.o.navigate(hash); }
  function say(ST, words) { ST.busy = false; ST.note = words; draw(); L().announce(words); }
  function refused(r) {
    var d = r && !r.error && r.data, w = d && tplLib() && tplLib().refusal(d);
    return w || (d && d.outcome === 'version_conflict' ? L().writeWords({ code: '40001' }).words : 'No clear answer, so this may not be saved. Check the list before you try again.');
  }
  function saved(r) { return !r.error && r.data && r.data.ok === true && r.data.outcome === 'saved'; }

  function commit() {
    var P = PEND; if (!P) return Promise.resolve(); PEND = null; clearTimeout(P.timer);
    var done = function (words) {
      if (HIDDEN[P.id] !== P) return; // signed out in the meantime
      if (!words) return;
      delete HIDDEN[P.id];
      if (PEND) arm(PEND, P.title + ': ' + words); // the newer removal keeps its Undo, with this failure under it
      else if (P.toast) P.toast(words);
      if (S && /^gm/.test(S.view) && S.view !== 'gmnew') loadGuest(); // never over a form being typed
    };
    var setting = function (mode, version) { return P.api.save({ key: P.key, mode: mode, anchor: P.s.anchor, day_offset: NO_OFFSET[P.s.anchor] ? 0 : P.s.day_offset, hour: P.s.hour, text_source: P.s.text_source, version: version }); };
    // a scheduled message is stopped first, so nothing waits on a template that is gone
    var stop = P.s.mode !== 'by_hand', first = stop ? setting('by_hand', P.s.version) : Promise.resolve({ ok: true });
    return first.then(function (r) {
      if (!r.ok) return done('Not removed. ' + r.words);
      return P.raw('archive_reply_template_v1', { p_id: P.id, p_expected_version: P.version }).then(function (a) {
        if (!a.error && a.data && a.data.ok === true) return done('');
        if (!stop) return done('Not removed. ' + (a.data && a.data.outcome === 'version_conflict' ? 'It changed while you were looking. Check it and try again.' : 'Check your connection and try again.'));
        return setting(P.s.mode, r.data.version).then(function (b) { done(b.ok ? 'Not removed. Try again.' : 'Not removed. It is now set to By hand.'); });
      });
    });
  }
  function remove(ST, it) {
    commit();
    var P = PEND = HIDDEN[it.t.id] = { id: it.t.id, version: it.t.version, key: it.key, title: it.title, s: it.s, api: ST.C.api, toast: ST.o.toast || null, raw: function (n, a) { return raw(ST, n, a); } };
    draw(); arm(P);
  }
  function arm(P, note) {
    clearTimeout(P.timer); P.timer = setTimeout(commit, UNDO_MS);
    if (P.toast) P.toast('Removing ' + P.title, { act: 'gm-undo', task: P.id, text: 'Undo', label: 'Undo: keep ' + P.title, ms: UNDO_MS }, note);
  }
  function undo() {
    var P = PEND; if (!P) return false; PEND = null; clearTimeout(P.timer); delete HIDDEN[P.id];
    if (P.toast) P.toast(P.title + ' kept'); if (S && /^gm/.test(S.view)) draw(); return true;
  }
  // the app may close inside the Undo time: send it now, best effort. commit() clears PEND first, so it never runs twice.
  function early() { var P = PEND; if (!P) return; if (P.toast) P.toast('Removing ' + P.title); commit(); }
  function typed() { return !!(S && S.view === 'gmnew' && S.nw && !S.nw.done && (S.nw.name || S.nw.text)); }
  function canLeave(hash) {
    if (!typed()) return true;
    if (!S.busy) S.nw.ask = String(hash || ''); else S.note = 'Saving. Wait a moment, then try again.';
    draw(); return false;
  }
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('pagehide', early);
    window.addEventListener('beforeunload', function (e) { if (typed()) { e.preventDefault(); e.returnValue = ''; } });
    if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') early(); });
  }
  function saveNew(ST) {
    var N = ST.nw, E = ST.ed, name = N.name.trim(), text = N.text.trim();
    if (!name || !text) return say(ST, !name ? 'Add a name to save.' : 'Write the text to save.');
    ST.busy = true; ST.note = 'Saving…'; draw();
    var sort = ST.tpls.reduce(function (m, t) { return Math.max(m, t.sort); }, 0) + 10;
    return raw(ST, 'save_reply_template_v1', { p_id: null, p_property_id: ST.pid, p_title: name, p_body_airbnb: text, p_body_messenger: null, p_stage: null, p_lang: 'en', p_sort: sort, p_expected_version: null }).then(function (r) {
      if (S !== ST) return;
      if (!saved(r)) return say(ST, refused(r));
      N.done = true; var key = 'tpl:' + r.data.id, end = function (words) { toast(ST, words); go(ST, hrefOf(key)); };
      if (E.mode === 'by_hand') return end('Saved');
      return ST.C.api.save({ key: key, mode: E.mode, anchor: E.anchor, day_offset: NO_OFFSET[E.anchor] ? 0 : E.off, hour: E.hour, text_source: 'template', version: 0 }).then(function (w) { if (S === ST) end(w.ok ? 'Saved' : 'Saved as By hand. ' + w.words); });
    });
  }
  function onGuest(a, t) {
    var ST = S; if (ST.busy || ST.set.phase !== 'ok') return;
    if (a === 'savenew') return saveNew(ST);
    if (a === 'keep') { ST.nw.ask = null; return draw(); }
    if (a === 'discard') { var to = ST.nw.ask; ST.nw.done = true; return go(ST, to); }
    if (a === 'chip') {
      var box = ST.el.querySelector('[data-nw="text"]'), add = '{' + t.getAttribute('data-v') + '}', cur = ST.nw.text;
      var at = box && typeof box.selectionStart === 'number' ? [box.selectionStart, box.selectionEnd] : [cur.length, cur.length];
      ST.nw.text = cur.slice(0, at[0]) + add + cur.slice(at[1]); draw();
      var next = ST.el.querySelector('[data-nw="text"]'); if (next && next.focus) { next.focus(); if (next.setSelectionRange) next.setSelectionRange(at[0] + add.length, at[0] + add.length); }
      return;
    }
    var it = item(ST.key); if (!it || !it.t) return; var tp = it.t, back = encodeURIComponent(it.key);
    if (a === 'edit') return go(ST, '#templates/' + (builtIn(it) ? 'edit-air' : 'edit') + '/' + tp.id + '/' + back);
    if (a === 'remove') { if (!tp.airbnb_key && /^tpl:/.test(it.key)) remove(ST, it); return; }
    if (a === 'copy') {
      var f = filledOf(it);
      if (f.missing.length) { toast(ST, 'Fill in the details, then copy'); return go(ST, '#templates/' + (msgText(it) && !tp.follows ? 'open-messenger' : 'open') + '/' + tp.id + '/' + back); } // a placeholder never reaches a guest
      return tplLib().copy(f.text).then(function () { if (S === ST) { toast(ST, 'Copied'); say(ST, 'Copied'); } }, function () { if (S === ST) say(ST, 'Copy did not work on this phone. Press and hold the text.'); });
    }
    if (a === 'dup') {
      ST.busy = true; ST.note = 'Saving…'; draw();
      return raw(ST, 'save_reply_template_v1', { p_id: null, p_property_id: ST.pid, p_title: ('Copy of ' + tp.title).slice(0, 80), p_body_airbnb: tp.air, p_body_messenger: !tp.msg ? '' : tp.follows ? null : tp.msg, p_stage: tp.stage, p_lang: tp.lang, p_sort: tp.sort, p_expected_version: null }).then(function (r) {
        if (S !== ST) return; if (!saved(r)) return say(ST, refused(r));
        ST.busy = false; toast(ST, 'Copy made'); go(ST, hrefOf('tpl:' + r.data.id));
      });
    }
  }
  function onInput(ev) { var t = ev && ev.target, k = t && t.getAttribute && t.getAttribute('data-nw'); if (S && S.nw && k) S.nw[k] = String(t.value); }

  // ---- drawing and loading
  function draw() {
    if (!S) return; if (S.el.querySelectorAll) { S.open = S.open || {}; [].forEach.call(S.el.querySelectorAll('details[data-mfold]'), function (x) { S.open[x.getAttribute('data-mfold')] = x.open; }); } // 3.11.0: a row the person opened stays open
    var f = { up: upHtml, list: listHtml, gm: gmHtml, gmone: oneHtml, gmnew: newHtml }[S.view] || editHtml; S.el.innerHTML = f();
  }
  function loadSet() {
    var ST = S; ST.set = { phase: 'loading' }; draw();
    return ST.C.api.settings().then(function (r) { if (S !== ST) return; ST.set = r.ok ? { phase: 'ok', paused: r.paused, settings: r.settings } : { phase: 'fail', words: r.words }; if (r.ok) ST.ed = null; draw(); });
  }
  // With no rows the list cannot say if the property is paused: ask the server's settings read (the one second call, contract exception, only when the list is empty), and say nothing about it until it answers (undefined = loading, null = failed).
  function loadPause() {
    var ST = S; if (!ST || !ST.C.up || ST.C.up.phase !== 'ok' || ST.C.up.rows.length) return Promise.resolve();
    return ST.C.api.settings().then(function (r) { if (S !== ST) return; ST.paused = r.ok ? r.paused : null; draw(); });
  }
  function reload() { return S.view === 'up' ? S.C.loadUpcoming().then(loadPause) : loadForm(); }
  function loadForm() { return /^gm/.test(S.view) ? loadGuest() : loadSet(); }
  function rowOf(bid, key) { var f = null; ((S.C.up && S.C.up.rows) || []).forEach(function (r) { if (r.booking_id === bid && r.key === key) f = r; }); return f; }

  function onClick(ev) {
    if (!S) return; var t = ev.target && ev.target.closest ? ev.target.closest('[data-m],[data-mp],[data-em],[data-m2],[data-gm]') : null; if (!t) return;
    var ST = S;
    if (t.hasAttribute('data-gm')) return void onGuest(t.getAttribute('data-gm'), t);
    if (t.hasAttribute('data-m')) {
      var r = rowOf(t.getAttribute('data-mb'), t.getAttribute('data-mk'));
      if (t.getAttribute('data-m') === 'retry' && S.view !== 'up') return void loadForm();
      if (t.getAttribute('data-m') === 'retry') return void ST.C.loadUpcoming().then(loadPause);
      return void ST.C.handle(t, { mode: 'up', guest: r ? { name: r.guest_name, checkin: r.checkin_date, checkout: r.checkout_date } : null });
    }
    if (t.hasAttribute('data-mp')) {
      if (ST.C.busy) return; var on = t.getAttribute('data-mp') === 'pause'; ST.C.busy = true; ST.C.note = 'Saving…'; draw();
      return void ST.C.api.pause(on).then(function (r) {
        if (S !== ST) return; ST.C.busy = false;
        if (r.ok) { ST.paused = r.data.paused === true; ST.C.note = ST.paused ? 'Paused' : 'Resumed'; return ST.C.loadUpcoming().then(function () { if (S === ST) { ST.C.note = ST.paused ? 'Paused' : 'Resumed'; draw(); L().announce(ST.C.note); focusPause(); } }); }
        ST.C.note = r.words; if (r.reload) return ST.C.loadUpcoming().then(function () { if (S === ST) { ST.C.note = r.words; draw(); L().announce(r.words); focusPause(); } }); draw(); L().announce(r.words); focusPause();
      });
    }
    if (t.hasAttribute('data-em')) { if (!S.ed) return; S.ed.mode = t.getAttribute('data-em'); S.note = ''; return draw(); }
    if (t.hasAttribute('data-m2')) {
      if (t.getAttribute('data-m2') === 'cancel') { go(ST, ST.view === 'gmwhen' ? hrefOf(ST.key) : ST.view === 'gmnew' ? '#messages/all' : '#messages/sending'); return; }
      var E = ST.ed; if (!E || ST.busy) return; var s = E.s; ST.busy = true; ST.note = 'Saving…'; draw();
      var p = { key: s.key, mode: E.mode, anchor: E.anchor, day_offset: NO_OFFSET[E.anchor] ? 0 : E.off, hour: E.hour, text_source: /^tpl:/.test(s.key) ? 'template' : E.src, version: s.version };
      return void ST.C.api.save(p).then(function (r) {
        if (S !== ST) return; ST.busy = false;
        if (r.ok) { var sw = r.data && r.data.outcome === 'unchanged' ? 'No change' : 'Saved'; ST.note = sw; if (ST.view === 'gmwhen') { toast(ST, sw); return go(ST, hrefOf(ST.key)); } return loadSet().then(function () { if (S === ST) { ST.note = sw; draw(); L().announce(sw); focusSave(); } }); }
        ST.note = r.words; if (r.reload) { ST.ed = null; return loadForm().then(function () { if (S === ST) { ST.note = r.words; draw(); L().announce(r.words); focusSave(); } }); } draw(); L().announce(r.words); focusSave();
      });
    }
  }
  function focusPause() { try { var b = S && S.el.querySelector ? S.el.querySelector('[data-mp]') : null; if (b && b.focus) b.focus(); } catch (e) { /* no focus here */ } }
  function focusSave() { try { var b = S && S.el.querySelector ? S.el.querySelector('[data-m2="save"]') : null; if (b && b.focus) b.focus(); } catch (e) { /* no focus here */ } }
  function onChange(ev) {
    if (!S || !S.ed) return; var t = ev.target; if (!t || !t.getAttribute) return; var f = t.getAttribute('data-ef'); if (!f) return;
    var v = t.value; if (f === 'anchor') { S.ed.anchor = v; if (NO_OFFSET[v]) S.ed.off = 0; } else if (f === 'off') S.ed.off = parseInt(v, 10) || 0; else if (f === 'hour') S.ed.hour = parseInt(v, 10) || 0; else if (f === 'src') S.ed.src = v === 'template' ? 'template' : 'builtin';
    S.note = ''; draw();
  }
  var EVENTS = [['click', onClick], ['change', onChange], ['input', onInput]];
  function mount(el, o) {
    if (S) unmount(); o = o || {}; var pv = parse(o.sub);
    var ST = S = { el: el, o: o, view: pv.view, key: pv.key, paused: undefined, set: { phase: 'idle' }, ed: null, busy: false, note: '', demo: !!o.demo, client: o.client || null, pid: o.propertyId || null, tpls: null, nw: null };
    if (pv.view === 'gmnew') { ST.nw = { name: '', text: '' }; ST.ed = { s: { key: 'new', auto_allowed: true }, mode: 'by_hand', anchor: 'checkin_day', off: 0, hour: 9, src: 'template' }; }
    ST.C = L().controller({ client: o.client || null, demo: !!o.demo, navigate: o.navigate || null, redraw: function () { if (S === ST) draw(); } });
    EVENTS.forEach(function (p) { el.addEventListener(p[0], p[1]); });
    draw();
    if (/^gm/.test(pv.view) && o.setTitle) o.setTitle(pv.view === 'gm' ? 'Guest messages' : pv.view === 'gmnew' ? 'New message' : 'Guest message');
    return reload();
  }
  function unmount() {
    var ST = S; if (!ST) return; S = null;
    // a move inside Guest messages keeps the Undo time; leaving it ends the time, and the toast loses its button
    var hash = typeof window !== 'undefined' && window.location ? window.location.hash : '';
    if (!/^#messages\/all(\/|$)/.test(hash)) early();
    try { EVENTS.forEach(function (p) { ST.el.removeEventListener(p[0], p[1]); }); } catch (e) { /* gone with the screen */ }
  }
  var api = { mount: mount, unmount: unmount, undo: undo, canLeave: canLeave, reset: function () { if (PEND) clearTimeout(PEND.timer); PEND = null; HIDDEN = {}; S = null; }, _state: function () { return S; }, _group: group };
  if (typeof window !== 'undefined') window.M_Messages = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
