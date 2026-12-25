/* Cascade Staff - Needs you in three levels (alerts/AL_now.js, prefix AL_; look: AL_now.css). Owner 24 Dec 2026, "Build it as drawn".
   Do now: the short list the server keeps (staff_alerts_v1): what a guest or the house can't wait for. Each row says how long it has waited and has one button, "I've got it".
   To do: every other row of Needs you, drawn by app.js, the first four and "Show N more". Good to know and Cleared by itself: one closed line each.
   This file reads and answers the server's list and draws its parts. app.js decides where they go. A server without the list (or a failed first read) = on() is false, and Needs you
   stays the one list it was. Nothing is stored on the phone. Names come from the server's answer. Times are Manila time. */
(function () {
  'use strict';
  var W = typeof window !== 'undefined' ? window : {};
  var O = null, S = fresh(), seq = 0, CAP = 4;
  function fresh() { return { phase: 'idle', d: null, at: 0, busy: {}, ask: '', sw: null }; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function init(o) { O = o; }
  function now() { return O && O.now ? O.now() : Date.now(); }
  function role() { return O && O.role ? O.role() || '' : ''; }
  function may() { return /^(owner|admin|finance)$/.test(role()); }
  function on() { return !!(O && S.d && may()); }

  // ---- the server
  function clean(d) { // only what the rows need, in the shapes they need; anything else is dropped
    if (!d || d.ok !== true || !Array.isArray(d.open)) return null;
    var s = function (v) { return typeof v === 'string' ? v : ''; };
    return { repeat: d.repeat !== false,
      open: d.open.filter(function (x) { return x && x.id && x.title; }).map(function (x) { return { id: String(x.id), kind: s(x.kind), ref: s(x.ref), day: /^\d{4}-\d{2}-\d{2}$/.test(s(x.day)) ? x.day : '', title: s(x.title), detail: s(x.detail), at_once: x.at_once === true, opened_at: s(x.opened_at), gone: x.gone === true, taken_at: s(x.taken_at), taken_by: s(x.taken_by), mine: x.mine === true, can_sort: x.can_sort === true }; }),
      cleared: (Array.isArray(d.cleared) ? d.cleared : []).filter(function (x) { return x && x.title && isFinite(Date.parse(x.at)); }).map(function (x) { return { title: s(x.title), why: s(x.why), at: s(x.at), by: s(x.by) }; }) };
  }
  function call(name, args) { return Promise.resolve().then(function () { return O.rpc(name, args); }).then(function (r) { if (!r || r.error) throw (r && r.error) || new Error('no answer'); return r.data; }); }
  function load() {
    if (!O || !may()) return Promise.resolve(); var my = ++seq, was = S;
    return call('staff_alerts_v1').then(function (d) {
      if (my !== seq || S !== was) return; var v = clean(d); if (!v) return; // a refusal keeps what is on the screen
      var same = S.d && JSON.stringify(S.d) === JSON.stringify(v); S.d = v; S.at = now(); S.phase = 'ok'; if (!same) redraw();
    }, function () { if (my === seq && S === was && !S.d) S.phase = 'fail'; });
  }
  function redraw() { try { O.redraw(); } catch (e) { /* the next draw shows it */ } }
  function toast(m, a) { try { O.toast(m, a); } catch (e) { /* none */ } }
  function byId(id) { return S.d ? S.d.open.filter(function (x) { return x.id === id; })[0] : null; }
  var SORRY = 'That did not save. Try again.';
  function take(id, yes) { // "I've got it", and its Undo
    var x = byId(id), was = S; if (!x || S.busy[id]) return Promise.resolve(); S.busy[id] = 1; redraw();
    return call('staff_alert_take_v1', { p_id: id, p_on: yes !== false }).then(function (d) {
      if (S !== was) return; delete S.busy[id];
      if (!d || d.ok !== true) { toast(d && d.reason === 'closed' ? 'That one is already closed.' : SORRY); redraw(); return load(); }
      x.taken_at = d.taken_at || ''; x.taken_by = d.taken_by || ''; x.mine = d.mine === true; redraw();
      if (yes !== false) toast('You have it.', { act: 'al-undo', task: id, text: 'Undo' });
    }, function () { if (S !== was) return; delete S.busy[id]; toast(SORRY); redraw(); });
  }
  function sorted(id) { // closes it for everyone: asked once, in the row
    var x = byId(id), was = S; if (!x || S.busy[id]) return Promise.resolve(); S.busy[id] = 1; redraw();
    return call('staff_alert_sorted_v1', { p_id: id }).then(function (d) {
      if (S !== was) return; delete S.busy[id]; S.ask = '';
      if (d && d.ok === true) { S.d.open = S.d.open.filter(function (y) { return y.id !== id; }); toast('Sorted.'); } else toast(d && d.reason === 'still_open' ? 'It is still open. It closes when it is fixed.' : SORRY);
      redraw(); return load();
    }, function () { if (S !== was) return; delete S.busy[id]; toast(SORRY); redraw(); });
  }
  function repeat(yes) { // More > House and system: app_settings staff_alerts { repeat }
    var was = S, q = O && O.from ? O.from('app_settings') : null; if (S.sw !== null || !S.d) return Promise.resolve();
    if (!q) { toast(O && O.demo ? 'The demo keeps the switch as it is.' : SORRY); return Promise.resolve(); }
    S.sw = !!yes; redraw(); var no = function () { if (S !== was) return; S.sw = null; toast(SORRY); redraw(); };
    return Promise.resolve().then(function () { return q.upsert({ key: 'staff_alerts', value: { repeat: !!yes }, updated_at: new Date(now()).toISOString() }, { onConflict: 'key' }); }).then(function (r) {
      if (!r || r.error) return no(); if (S !== was) return; S.sw = null; S.d.repeat = !!yes; toast(yes ? 'Urgent alerts repeat.' : 'Every alert comes once.'); redraw();
    }, no);
  }

  // ---- what app.js asks
  function open() { return on() ? S.d.open : []; }
  function has(kind, ref) { return !!ref && open().some(function (x) { return x.kind === kind && x.ref === String(ref); }); } // the thing is a Do now row already: no second row
  function clash(from) { return open().some(function (x) { return x.kind === 'double' && x.ref.indexOf('air:') !== 0 && x.day === from; }); }
  function sig() { return open().filter(function (x) { return !x.taken_at; }).map(function (x) { return 'now:' + x.id; }); } // nobody has it yet: Needs you opens by itself
  function line(n, wait) { return n ? n + ' to do now' + (wait ? ', ' + wait + ' can wait' : '') : wait ? wait + ' can wait' : 'Nothing waits for you'; }

  // ---- words
  function clock(iso) { return new Date(iso).toLocaleTimeString('en-US', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' }).replace(/\u202f/g, ' ').toLowerCase(); }
  function mday(t) { return new Date(t + 8 * 3600000).toISOString().slice(0, 10); }
  function dayWord(iso) { var a = mday(Date.parse(iso)), n = now(); if (a === mday(n)) return 'Today'; if (a === mday(n - 86400000)) return 'Yesterday'; return new Date(Date.parse(iso)).toLocaleDateString('en-GB', { timeZone: 'Asia/Manila', weekday: 'short', day: 'numeric', month: 'short' }).replace(',', ''); }
  function waited(iso) {
    var m = Math.floor((now() - Date.parse(iso)) / 60000); if (!isFinite(m)) return ''; if (m < 1) return 'Just now'; if (m < 60) return 'Waiting ' + m + ' min';
    var h = Math.floor(m / 60); if (h < 24) return 'Waiting ' + h + (h === 1 ? ' hour' : ' hours'); var d = Math.floor(h / 24); return 'Waiting ' + d + (d === 1 ? ' day' : ' days');
  }
  function since(iso) { return isFinite(Date.parse(iso)) ? ', since ' + (mday(Date.parse(iso)) === mday(now()) ? '' : dayWord(iso) + ' ') + clock(iso) : ''; }

  // ---- the rows. row(x) = app.js's own row for the thing: { title, sub, glyph, tag, attrs, fold, btn } (the words and the tap of the old row where there was one; btn = { act, id, word } in place of "I've got it")
  function btn(act, id, word, what, cls) { return '<button class="NA_got' + (cls || '') + '" type="button" data-act="' + act + '" data-id="' + esc(id) + '" aria-label="' + esc(word + ': ' + what) + '"' + (S.busy[id] ? ' disabled' : '') + '>' + esc(word) + '</button>'; }
  function act(x, r) {
    var l, b = '', own = r && r.btn ? btn(r.btn.act, r.btn.id, r.btn.word, x.title) : '';
    if (S.ask === x.id) return '<div class="NA_act" role="group" aria-label="' + esc('Is it sorted? ' + x.title) + '"><span class="NA_has">Is it sorted?</span><span class="NA_two">' + btn('al-no', x.id, 'Not yet', x.title, ' NA_soft') + btn('al-yes', x.id, 'Yes', x.title) + '</span></div>';
    if (x.gone && x.can_sort) { l = '<span class="NA_has">The app can’t see it any more</span>'; b = btn('al-ask', x.id, 'Sorted', x.title); }
    else if (x.taken_at) { l = '<span><b class="NA_has">' + esc(x.mine ? 'You have it' : (x.taken_by || 'Someone') + ' has it') + '</b>' + esc(since(x.taken_at)) + '</span>'; if (own) b = own; else if (x.can_sort) b = btn('al-ask', x.id, 'Sorted', x.title); }
    else { l = '<span>' + esc(waited(x.opened_at)) + '</span>'; b = own || btn('al-take', x.id, 'I’ve got it', x.title); }
    return '<div class="NA_act">' + l + b + '</div>';
  }
  var GLYPH = { guest: 'chat', door_code: 'lock', lock: 'lock', double: 'calendar', blocks: 'alert', receipt: 'cash', check: 'checks', danger: 'alert', details: 'idcard' };
  function rowHtml(x, r) {
    r = r || {}; var inner = O.tile('bad', r.glyph || GLYPH[x.kind] || 'alert') + '<span class="mid"><span class="t">' + esc(r.title || x.title) + '</span><span class="s">' + esc(r.sub || x.detail) + '</span></span>';
    if (r.fold) return r.fold.replace(/<\/li>$/, act(x, r) + '</li>');
    return '<li class="B_row H_attrow NA_row" data-bkey="' + esc('now:' + x.id) + '">' + (r.tag ? '<' + r.tag + ' class="rowi"' + r.attrs + '>' + inner + '<span class="chev">' + O.icon('chev') + '</span></' + r.tag + '>' : '<div class="rowi">' + inner + '</div>') + act(x, r) + '</li>';
  }
  function group(title, red, list) { return '<section class="NA_g" aria-label="' + esc(title) + '"><h3 class="NA_h' + (red ? ' NA_now' : '') + '">' + esc(title) + '</h3><ul class="NA_l" role="list">' + list + '</ul></section>'; }
  // o = { row(x), todo: [li], all (Show N more was tapped), good: [li], news (more of good to know, drawn), goodSub, say, fold(key, glyph, title, sub, body) }
  function body(o) {
    var n = open(), rest = o.todo.length > CAP + 1 ? o.todo.length - CAP : 0, h = o.say || ''; // never "Show 1 more": the one row takes no more room
    if (n.length) h += group('Do now', true, n.map(function (x) { return rowHtml(x, o.row(x)); }).join(''));
    if (o.todo.length) h += group('To do', false, (rest && !o.all ? o.todo.map(function (r, i) { return i < CAP ? r : r.replace(/^<li /, '<li hidden '); }) : o.todo).join('')).replace(/<\/section>$/, (rest ? '<button class="NA_more" type="button" data-act="al-more" aria-expanded="' + (o.all ? 'true' : 'false') + '">' + (o.all ? 'Show fewer' : 'Show ' + rest + ' more') + '</button>' : '') + '</section>');
    if (o.good.length || o.news) h += quiet(o.fold('al-good', 'bell', 'Good to know', o.goodSub, (o.good.length ? '<ul class="NA_l" role="list">' + o.good.join('') + '</ul>' : '') + (o.news || '')));
    var c = S.d.cleared, wk = c.filter(function (x) { return now() - Date.parse(x.at) < 7 * 86400000; }).length;
    if (c.length) h += quiet(o.fold('al-cleared', 'check', 'Cleared by itself', wk ? wk + ' this week' : 'None this week', cleared(c)));
    return h;
  }
  function quiet(li) { return '<section class="NA_g NA_line"><ul class="NA_l" role="list">' + li + '</ul></section>'; }
  function cleared(c) {
    return '<ul class="NA_c" role="list">' + c.slice(0, 20).map(function (x) { return '<li><span class="t">' + esc(x.title) + '</span>' + (x.why || x.by ? '<span class="s">' + esc((x.why || 'Sorted.').replace(/\.$/, '') + (x.by ? ', ' + x.by : '')) + '</span>' : '') + '<span class="w num">' + esc(dayWord(x.at) + ' ' + clock(x.at)) + '</span></li>'; }).join('') + '</ul>';
  }
  function switchRow() { // owner and admin, More > House and system
    if (!on() || !/^(owner|admin)$/.test(role())) return ''; var v = S.sw === null ? S.d.repeat : S.sw;
    return '<div class="NA_set"><span><b id="al-rl">Repeat urgent alerts</b><span>Admins, again after 15 min, then the owner</span></span><button class="sw" type="button" role="switch" data-act="al-repeat" aria-checked="' + (v ? 'true' : 'false') + '" aria-labelledby="al-rl"' + (S.sw === null ? '' : ' disabled') + '><i></i></button></div>';
  }
  function click(a, el) { // true = it was ours
    var id = el && el.getAttribute ? el.getAttribute('data-id') || el.getAttribute('data-task') || '' : '';
    if (a === 'al-take') take(id, true); else if (a === 'al-undo') take(id, false); else if (a === 'al-ask') { S.ask = id; redraw(); } else if (a === 'al-no') { S.ask = ''; redraw(); }
    else if (a === 'al-yes') sorted(id); else if (a === 'al-repeat') repeat(!(S.sw === null ? S.d && S.d.repeat : S.sw)); else return false;
    return true;
  }
  var out = { init: init, load: load, reset: function () { S = fresh(); seq++; }, on: on, open: open, has: has, clash: clash, sig: sig, line: line, body: body, switchRow: switchRow, click: click, age: function () { return S.at ? now() - S.at : Infinity; }, _clean: clean, _waited: waited, _state: function () { return S; } };
  W.AL_Now = out;
  if (typeof module !== 'undefined' && module.exports) module.exports = out;
})();
