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
  function parse(sub) { var m = /^sending(?:\/(.+))?$/.exec(sub || ''); if (!m) return { view: 'up', key: '' }; if (!m[1]) return { view: 'list', key: '' }; var k = m[1]; try { k = decodeURIComponent(k); } catch (e) { /* as typed */ } return { view: 'edit', key: k }; }

  // ---- Coming up
  function group(rows) {
    var now = L().now(), G = [], idx = {};
    function put(id, title, r) { if (!idx[id]) { idx[id] = { id: id, title: title, rows: [] }; G.push(idx[id]); } idx[id].rows.push(r); }
    rows.slice().sort(function (a, b) { return (Date.parse(a.at) || 9e15) - (Date.parse(b.at) || 9e15); }).forEach(function (r) {
      if (r.state === 'needs_you') return put('needs', 'Needs you', r);
      if (r.state === 'held' || r.state === 'not_sent_window_passed') return put('check', 'Check these', r);
      if (!r.at) return put('hand', 'You send these', r);
      var ms = Date.parse(r.at); if (!isFinite(ms)) return put('hand', 'You send these', r);
      var d = L().dayNo(ms) - L().dayNo(now); put('d' + d, L().fmtDay(r.at, now), r);
    });
    var order = function (g) { return g.id === 'needs' ? -1e9 : g.id === 'check' ? -5e8 : g.id === 'hand' ? 1e9 : +g.id.slice(1); };
    return G.sort(function (a, b) { return order(a) - order(b); });
  }
  function rowHtml(r, busy) {
    var st = L().stateOf(r.state), ch = L().chanWords(r.channel, r.expected && r.state !== 'sent' && r.state !== 'sent_by_hand'), who = r.guest_name ? r.guest_name.split(/\s+/)[0] : 'Guest';
    var t = r.at ? hourOf(r.at) : '';
    return '<div class="M_when" tabindex="-1" data-mrow="' + esc(r.booking_id + '|' + r.key) + '"><span class="M_time">' + esc(t) + '</span><span class="M_who"><span class="M_tt">' + esc(who) + '</span><span class="M_meta">' + esc(r.title) + ' · ' + L().pill(st) + (ch ? ' <span>' + esc(ch) + '</span>' : '') + '</span>' +
      (r.reason ? '<span class="M_why">' + esc(r.reason) + '</span>' : '') + '</span>' + L().actions(r, busy) + '</div>';
  }
  function pauseLine(paused) { return paused === true ? 'Automatic messages are paused. Nothing goes until you resume.' : paused === false ? 'Automatic messages are on.' : paused === undefined ? '' : 'The pause state could not be read here. It shows under Sending.'; }
  function upHtml() {
    var U = S.C.up, h = '<div class="M_root">';
    if (U.phase === 'fail') return h + L().failBox(U.words, true) + '</div>';
    if (U.phase !== 'ok') return h + '<div class="skel" style="height:120px"></div></div>';
    var paused = U.rows.some(function (r) { return r.paused; }) ? true : U.rows.length ? false : S.paused; // rows carry the pause state; with none, only the server's settings read says
    h += '<section class="card glass M_hero"><h2 class="hd">Next 7 days</h2><p class="sub">' + esc(pauseLine(paused)) + '</p>' +
      (paused == null ? '' : '<button class="btn btn-secondary M_btn M_wide" type="button" data-mp="' + (paused === true ? 'resume' : 'pause') + '"' + (S.C.busy ? ' disabled' : '') + '>' + icon(paused === true ? 'repeat' : 'clock') + (paused === true ? 'Resume automatic messages' : 'Pause all automatic messages') + '</button>') + '</section>';
    if (!U.rows.length) h += '<section class="card glass"><p class="sub" style="margin:0">Nothing is scheduled for the next 7 days.</p></section>';
    group(U.rows).forEach(function (g) {
      h += '<section class="card glass M_grp" aria-label="' + esc(g.title) + '"><h3 class="hd M_hd">' + esc(g.title) + ' <span class="M_n">' + g.rows.length + '</span></h3>' + g.rows.map(function (r) { return rowHtml(r, S.C.busy); }).join('') + '</section>';
    });
    h += L().live(S.C.note) + '<nav class="card glass list" aria-label="Sending"><a class="rowi M_rowi" href="#messages/sending"><span class="lead">' + icon('send') + '</span><span class="mid"><span class="t">Sending</span><span class="s">How and when each message goes</span></span><span class="chev">' + icon('chev', '') + '</span></a></nav>';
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
      h += '<a class="rowi M_rowi" href="#messages/sending/' + encodeURIComponent(s.key) + '"><span class="mid"><span class="t">' + esc(s.title || 'Guest message') + '</span><span class="s M_meta">' + L().pill(m) + (when ? '<span>' + esc(when) + '</span>' : '') + '</span></span><span class="chev">' + icon('chev', '') + '</span></a>';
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
  function editHtml() {
    var T = S.set, h = '<div class="M_root">';
    if (T.phase === 'fail') return h + L().failBox(T.words, true) + '</div>';
    if (T.phase !== 'ok') return h + '<div class="skel" style="height:120px"></div></div>';
    var s = findSetting(S.key); if (!s) return h + '<section class="card glass"><p class="sub" style="margin:0">That message is not in the list. <a href="#messages/sending">Back to Sending</a></p></section></div>';
    if (!S.ed || S.ed.s.key !== s.key) S.ed = seedEdit(s);
    var E = S.ed, hand = s.by_hand_only === true || s.key === 'mid_stay', tpl = /^tpl:/.test(s.key), offOk = !NO_OFFSET[E.anchor], dis = S.busy ? ' disabled' : '';
    h += '<section class="card glass M_form" aria-label="' + esc(s.title) + '"><h2 class="hd">' + esc(s.title || 'Guest message') + '</h2>';
    if (hand) return h + '<p class="help M_why">' + icon('lock') + esc(L().WHY[s.key] || 'This message is sent by hand only.') + '</p><div class="M_two"><button class="btn btn-secondary M_btn" type="button" data-m2="cancel">' + icon('back') + 'Back</button></div></section></div>';
    h += '<div class="M_three" role="group" aria-label="How it goes">';
    MODES.forEach(function (m) {
      var off = m[0] === 'auto' && !s.auto_allowed;
      h += '<button class="btn btn-secondary M_btn' + (E.mode === m[0] ? ' on' : '') + '" type="button" data-em="' + m[0] + '" aria-pressed="' + (E.mode === m[0]) + '"' + (off || S.busy ? ' disabled' : '') + '>' + esc(m[1]) + '</button>';
    });
    h += '</div>';
    if (!s.auto_allowed) h += '<p class="help M_why">' + icon('lock') + esc(L().WHY[s.auto_why_not] || 'This message cannot be automatic.') + '</p>';
    if (s.only_mode_settable) {
      h += '<p class="help">Sent right after the booking is confirmed. Only how it goes can be changed.</p>';
    } else if (E.mode !== 'by_hand') {
      h += '<label class="M_field">When<select class="M_in" data-ef="anchor"' + dis + '>' + ANCHORS.map(function (a) { return opt(a[0], a[1], E.anchor === a[0]); }).join('') + '</select></label>' +
        '<div class="M_two"><label class="M_field">Days<select class="M_in" data-ef="off"' + (offOk ? dis : ' disabled') + '>' + (function () { var o = ''; for (var i = 0; i <= 30; i++) o += opt(i, !offOk || i === 0 ? 'Same day' : i + (i === 1 ? ' day' : ' days'), (offOk ? E.off : 0) === i); return o; })() + '</select></label>' +
        '<label class="M_field">Time<select class="M_in" data-ef="hour"' + dis + '>' + (function () { var o = ''; for (var i = 0; i < 24; i++) o += opt(i, L().fmtHourOf(i), E.hour === i); return o; })() + '</select></label></div>';
      if (!tpl) h += '<label class="M_field">Text sent<select class="M_in" data-ef="src"' + dis + '>' + opt('builtin', 'Built-in wording', E.src === 'builtin') + opt('template', 'This template', E.src === 'template') + '</select></label>';
      h += '<p class="help">' + icon('info') + 'Messenger if the guest wrote in the last 23 hours, else e-mail. With neither, you are asked to send it.</p>';
    }
    h += '<div class="M_two"><button class="btn btn-secondary M_btn" type="button" data-m2="cancel"' + dis + '>' + icon('close') + 'Cancel</button><button class="btn btn-primary M_btn" type="button" data-m2="save"' + dis + '>' + icon('check') + 'Save</button></div>' + L().live(S.note) + '</section>';
    return h + '</div>';
  }

  // ---- drawing and loading
  function draw() { if (!S) return; var f = S.view === 'up' ? upHtml : S.view === 'list' ? listHtml : editHtml; S.el.innerHTML = f(); }
  function loadSet() {
    var ST = S; ST.set = { phase: 'loading' }; draw();
    return ST.C.api.settings().then(function (r) { if (S !== ST) return; ST.set = r.ok ? { phase: 'ok', paused: r.paused, settings: r.settings } : { phase: 'fail', words: r.words }; if (r.ok) ST.ed = null; draw(); });
  }
  // With no rows the list cannot say if the property is paused: ask the server's settings read (the one second call, contract exception, only when the list is empty), and say nothing about it until it answers (undefined = loading, null = failed).
  function loadPause() {
    var ST = S; if (!ST || !ST.C.up || ST.C.up.phase !== 'ok' || ST.C.up.rows.length) return Promise.resolve();
    return ST.C.api.settings().then(function (r) { if (S !== ST) return; ST.paused = r.ok ? r.paused : null; draw(); });
  }
  function reload() { return S.view === 'up' ? S.C.loadUpcoming().then(loadPause) : loadSet(); }
  function rowOf(bid, key) { var f = null; ((S.C.up && S.C.up.rows) || []).forEach(function (r) { if (r.booking_id === bid && r.key === key) f = r; }); return f; }

  function onClick(ev) {
    if (!S) return; var t = ev.target && ev.target.closest ? ev.target.closest('[data-m],[data-mp],[data-em],[data-m2]') : null; if (!t) return;
    var ST = S;
    if (t.hasAttribute('data-m')) {
      var r = rowOf(t.getAttribute('data-mb'), t.getAttribute('data-mk'));
      if (t.getAttribute('data-m') === 'retry' && S.view !== 'up') return void loadSet();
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
      if (t.getAttribute('data-m2') === 'cancel') { if (ST.o.navigate) ST.o.navigate('#messages/sending'); return; }
      var E = ST.ed; if (!E || ST.busy) return; var s = E.s; ST.busy = true; ST.note = 'Saving…'; draw();
      var p = { key: s.key, mode: E.mode, anchor: E.anchor, day_offset: NO_OFFSET[E.anchor] ? 0 : E.off, hour: E.hour, text_source: /^tpl:/.test(s.key) ? 'template' : E.src, version: s.version };
      return void ST.C.api.save(p).then(function (r) {
        if (S !== ST) return; ST.busy = false;
        if (r.ok) { var sw = r.data && r.data.outcome === 'unchanged' ? 'No change' : 'Saved'; ST.note = sw; return loadSet().then(function () { if (S === ST) { ST.note = sw; draw(); L().announce(sw); focusSave(); } }); }
        ST.note = r.words; if (r.reload) { ST.ed = null; return loadSet().then(function () { if (S === ST) { ST.note = r.words; draw(); L().announce(r.words); focusSave(); } }); } draw(); L().announce(r.words); focusSave();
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
  var EVENTS = [['click', onClick], ['change', onChange]];
  function mount(el, o) {
    if (S) unmount(); o = o || {}; var pv = parse(o.sub);
    var ST = S = { el: el, o: o, view: pv.view, key: pv.key, paused: undefined, set: { phase: 'idle' }, ed: null, busy: false, note: '' };
    ST.C = L().controller({ client: o.client || null, demo: !!o.demo, navigate: o.navigate || null, redraw: function () { if (S === ST) draw(); } });
    EVENTS.forEach(function (p) { el.addEventListener(p[0], p[1]); });
    draw();
    return pv.view === 'up' ? ST.C.loadUpcoming().then(loadPause) : loadSet();
  }
  function unmount() {
    var ST = S; if (!ST) return; S = null;
    try { EVENTS.forEach(function (p) { ST.el.removeEventListener(p[0], p[1]); }); } catch (e) { /* gone with the screen */ }
  }
  var api = { mount: mount, unmount: unmount, reset: function () { S = null; }, _state: function () { return S; }, _group: group };
  if (typeof window !== 'undefined') window.M_Messages = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
