/* Cascade Staff - the notices that were only in Telegram, and the bookings that still miss something (alerts/NW_notices.js, prefix NW_; look: AL_now.css, part two).
   Owner 25 Dec 2026: "all interactions, notices should be in the cascade app"; drawings 8 and 9, "Yes to both". One read, staff_notices_v1:
   missing = confirmed bookings with a name, an ID or the deposit missing (the guest's own booking page has the same rule), todo = someone has to do something, good = good to know.
   This file draws the rows and answers their buttons; app.js puts them inside Needs you (AL_now.js). "Copy reminder" copies the owner's warm words with a fresh link to the guest's
   own page: the app never sends it. While the app's own arrival message to that guest is still to go, there is no button, so nobody is asked twice.
   A server without the list = on() is false and nothing here is drawn. Nothing is stored on the phone. Times are Manila time. */
(function () {
  'use strict';
  var W = typeof window !== 'undefined' ? window : {};
  var STAY = 'https://cascadereservations-del.github.io/Stay_At_CascadeGSC/stay.html#t=';
  var O = null, S = fresh(), seq = 0;
  function fresh() { return { d: null, at: 0, busy: {}, text: {} }; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function init(o) { O = o; }
  function now() { return O && O.now ? O.now() : Date.now(); }
  function role() { return O && O.role ? O.role() || '' : ''; }
  function mgr() { return /^(owner|admin)$/.test(role()); }
  function on() { return !!(O && S.d && /^(owner|admin|finance)$/.test(role())); }

  // ---- the server
  function str(v) { return typeof v === 'string' ? v : ''; }
  function day(v) { return /^\d{4}-\d{2}-\d{2}$/.test(str(v)) ? v : ''; }
  function clean(d) {
    if (!d || d.ok !== true) return null; var arr = function (v) { return Array.isArray(v) ? v : []; };
    return { off: arr(d.off).filter(day), tasks: arr(d.tasks).map(String),
      missing: arr(d.missing).filter(function (x) { return x && x.id && day(x.day); }).map(function (x) { var m = x.msg && /^(next|sent|held)$/.test(x.msg.state) ? { state: x.msg.state, at: str(x.msg.at) } : null; return { id: String(x.id), name: str(x.name) || 'Guest', day: x.day, needs: str(x.needs), soon: x.soon === true, here: x.here === true, msg: m, copied_at: str(x.copied_at) }; }),
      todo: arr(d.todo).filter(function (x) { return x && x.kind && x.key; }).map(function (x) { return { kind: str(x.kind), key: String(x.key), data: x.data && typeof x.data === 'object' ? x.data : {} }; }),
      good: arr(d.good).filter(function (x) { return x && x.kind; }).map(function (x) { return { kind: str(x.kind), data: x.data && typeof x.data === 'object' ? x.data : {} }; }) };
  }
  function call(name, args) { return Promise.resolve().then(function () { return O.rpc(name, args); }).then(function (r) { if (!r || r.error) throw (r && r.error) || new Error('no answer'); return r.data; }); }
  function load() {
    if (!O || !/^(owner|admin|finance|cleaner|inspector|supplies|laundry)$/.test(role())) return Promise.resolve(); var my = ++seq, was = S;
    return call('staff_notices_v1').then(function (d) {
      if (my !== seq || S !== was) return; var v = clean(d); if (!v) return; var same = S.d && JSON.stringify(S.d) === JSON.stringify(v); S.d = v; S.at = now(); if (!same) redraw();
    }, function () { /* what is on the screen stays */ });
  }
  function redraw() { try { O.redraw(); } catch (e) { /* the next draw shows it */ } }
  function toast(m) { try { O.toast(m); } catch (e) { /* none */ } }
  var SORRY = 'That did not save. Try again.', DONE = { ok: 'Done.', done: 'Noted. It comes back if Airbnb still shows the night open.', open: 'The night is open here. Open it on Airbnb too.', keep: 'It stays blocked.', save: 'Saved on the guest.' };
  function act(key, answer) {
    var was = S; if (S.busy[key]) return Promise.resolve(); S.busy[key] = 1; redraw();
    return call('staff_notice_act_v1', { p_key: key, p_answer: answer }).then(function (d) {
      if (S !== was) return; delete S.busy[key];
      if (d && d.ok === true) { S.d.todo = S.d.todo.filter(function (x) { return x.key !== key; }); toast(d.already ? 'Someone did this already.' : DONE[answer] || 'Saved.'); } else toast(SORRY);
      redraw(); return load();
    }, function () { if (S !== was) return; delete S.busy[key]; toast(SORRY); redraw(); });
  }

  // ---- the reminder: the owner's words of 25 Dec 2026, the same as the arrival message of the booking site
  function pretty(iso) { return new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }); }
  function words(d) {
    var first = str(d.name).trim().split(/\s+/)[0], n = Array.isArray(d.ids) ? d.ids.length : 0, blank = Number(d.blank) || 0, own = d.own === true, dep = d.deposit != null, l = [];
    var ask = blank ? 'Who is coming with you? Share ' + (own ? 'your' : 'their') + ' names and IDs here' : !n ? '' : own ? 'Share your ' + (n === 1 ? 'ID' : 'IDs') + ' here' : 'Share your ' + (n === 1 ? 'companion\u2019s ID' : 'companions\u2019 IDs') + ' here';
    l.push('Your home is almost ready' + (first ? ', ' + first : '') + '. \uD83C\uDF3F');
    if (ask) l.push(ask + ', and we\u2019ll let the gate know' + (d.token ? ': ' + STAY + d.token : '.'));
    if (dep) l.push('Your ' + O.peso(d.deposit) + ' deposit comes back to you after check-out. You can send it in this chat' + (d.soon === true || !day(d.deposit_by) ? '.' : ' by ' + pretty(d.deposit_by) + '.'));
    var these = ask ? 'these are in' : 'it is in'; l.push(d.soon === true ? 'Your door code arrives as soon as ' + these + '.' : 'Your door code arrives the day before check-in, once ' + these + '.');
    return l.join('\n');
  }
  function copy(id) { // a phone may copy only during the tap: O.copy takes the words as a promise. If it still fails, the next tap copies the words already here
    var was = S, k = 'copy:' + id; if (S.busy[k]) return Promise.resolve();
    var ready = S.text[id], said = ''; if (!ready) { S.busy[k] = 1; redraw(); }
    var p = ready ? Promise.resolve(ready) : call('staff_details_reminder_v1', { p_booking_id: id }).then(function (d) {
      if (!d || d.ok !== true) { said = d && d.reason === 'nothing_missing' ? 'Everything is in already.' : d && d.reason === 'goes_by_itself' ? 'The app sends this by itself.' : 'That did not work. Try again.'; throw new Error(said); }
      var t = words(d); if (S === was) { S.text[id] = t; (S.d.missing || []).forEach(function (x) { if (x.id === id) x.copied_at = new Date(now()).toISOString(); }); } return t;
    });
    return Promise.resolve(O.copy(p)).then(function () { if (S !== was) return; delete S.text[id]; toast('Reminder copied. Paste it in the guest\u2019s chat.'); }, function () { if (S === was) toast(said || (S.text[id] ? 'Tap once more to copy.' : 'That did not work. Try again.')); })
      .then(function () { if (S !== was) return; delete S.busy[k]; redraw(); return Promise.all([load(), O.after ? O.after() : null]); });
  }

  // ---- words
  function mday(t) { return new Date(t + 8 * 3600000).toISOString().slice(0, 10); }
  function dshort(iso) { return new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).replace(',', ''); } // Sun 27 Dec
  function when(iso) { var t = Date.parse(iso), n = now(); if (!isFinite(t)) return ''; return mday(t) === mday(n) ? 'today' : mday(t) === mday(n - 86400000) ? 'yesterday' : dshort(mday(t)); }
  function clock(iso) { return new Date(iso).toLocaleTimeString('en-US', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' }).replace(/\u202f/g, ' ').replace(':00', '').toLowerCase(); }
  function hm(t, add) { var m = /^(\d{1,2}):(\d{2})/.exec(str(t)); if (!m) return ''; var x = (+m[1] * 60 + +m[2] + Math.round((add || 0) * 60)) % 1440, h = Math.floor(x / 60), n = x % 60; return (h % 12 || 12) + (n ? ':' + (n < 10 ? '0' : '') + n : '') + (h < 12 ? ' am' : ' pm'); }
  function span(d) { var a = hm(d.time); return a ? a + (Number(d.hours) > 0 ? ' to ' + hm(d.time, Number(d.hours)) : '') : ''; }
  function nights(d) { return Array.isArray(d.nights) ? d.nights.filter(day) : []; }
  function up(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function num(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }

  // ---- the bookings that still miss something
  function byId(id) { return S.d ? S.d.missing.filter(function (x) { return x.id === String(id); })[0] : null; }
  function canCopy(x) { return mgr() && (x.soon ? !(x.msg && x.msg.state === 'next') : !x.msg); } // the arrival message asks first; a person follows up in the last 24 hours
  function note(x) {
    if (x.copied_at) return 'Reminder copied ' + when(x.copied_at); if (!x.msg) return '';
    return x.msg.state === 'next' ? 'Our message goes out ' + when(x.msg.at) + ', ' + clock(x.msg.at) : x.msg.state === 'sent' ? 'Our message went out ' + when(x.msg.at) : 'Our message did not send';
  }
  function btn(a, k, v, word, what, cls) { return '<button class="' + (cls || 'btn btn-secondary btn-sm AD_bkb') + '" type="button" data-act="' + a + '" data-id="' + esc(k) + '"' + (v ? ' data-v="' + esc(v) + '"' : '') + ' aria-label="' + esc(word + ': ' + what) + '"' + (S.busy[k] || S.busy['copy:' + k] ? ' disabled' : '') + '>' + esc(word) + '</button>'; }
  function missingRow(shown) { // shown(id) = it is a Do now row already
    var l = S.d.missing.filter(function (x) { return !shown(x.id); }); if (!l.length) return '';
    var body = '<ul class="NW_l" role="list">' + l.map(function (x) {
      var n = note(x); return '<li><span><b>' + esc(x.name) + '</b><i>' + esc((x.here ? 'Arrived ' : 'Arrives ') + dshort(x.day)) + '</i><i>' + esc('Needs ' + x.needs) + '</i>' + (n ? '<i>' + esc(n) + '</i>' : '') + '</span>' +
        (canCopy(x) ? btn('nw-copy', x.id, '', x.copied_at ? 'Copy again' : 'Copy reminder', x.name) : '') + '</li>'; }).join('') + '</ul>';
    return O.fold('nw-miss', 'warn', 'idcard', l.length === 1 ? '1 booking still needs details' : l.length + ' bookings still need details', (l.length > 1 ? 'Next: ' : '') + l[0].name + ', ' + dshort(l[0].day), body);
  }
  function nowRow(x) { // the Do now row "Details missing": the button that takes it is the reminder itself
    var m = byId(x.ref); return m && canCopy(m) ? { glyph: 'idcard', btn: { act: 'nw-copy', id: m.id, word: m.copied_at ? 'Copy again' : 'Copy reminder' } } : { glyph: 'idcard' };
  }

  // ---- the rows of To do
  function row(k, tone, glyph, t, s, open, b) { // open = { tag, attrs } the row itself opens, b = its one button
    var inner = O.tile(tone, glyph) + '<span class="mid"><span class="t">' + esc(t) + '</span><span class="s">' + esc(s) + '</span></span>';
    return '<li class="B_row ' + (b ? 'AD_bkrow' : 'H_attrow') + ' NW_row" data-bkey="' + esc(k) + '">' + (open ? '<' + open.tag + ' class="rowi"' + open.attrs + '>' + inner + (b ? '' : '<span class="chev">' + O.icon('chev') + '</span>') + '</' + open.tag + '>' : '<div class="rowi">' + inner + '</div>') + (b || '') + '</li>';
  }
  function links(k, list, what) { return '<div class="LC_links NW_links">' + list.map(function (x) { return x[0] === 'air' ? '<a class="LC_link" href="' + esc(O.airbnb) + '" target="_blank" rel="noopener noreferrer">Open Airbnb</a>' : btn('nw-act', k, x[0], x[1], what, 'LC_link'); }).join('') + '</div>'; }
  var ORDER = ['power', 'cancelled', 'paid', 'power_off', 'power_guest', 'payout', 'block', 'contact'];
  function todoRow(x, o) {
    var d = x.data, k = x.key, who = str(d.name) || 'Guest', dy = day(d.day), at = function () { return { tag: 'button', attrs: ' type="button" data-act="notice-cal" data-date="' + esc(dy) + '"' }; }, t, n = nights(d);
    if (x.kind === 'power') { t = 'Power cut ' + dshort(dy) + (span(d) ? ', ' + span(d) : ''); return O.fold('nw-' + k, 'warn', 'zapoff', t, (d.again ? 'Still open on Airbnb: ' : 'Block on Airbnb: ') + n.map(dshort).join(', '), links(k, mgr() ? [['air'], ['done', 'Blocked on Airbnb']] : [['air']], t)); }
    if (x.kind === 'power_off') { t = 'Power cut called off, ' + dshort(dy); return O.fold('nw-' + k, 'warn', 'zap', t, d.here ? (n.length > 1 ? 'Those nights are' : 'That night is') + ' still blocked' : 'Still blocked on Airbnb', links(k, !mgr() ? [['air']] : d.here ? [['open', 'Open the night'], ['keep', 'Keep it blocked']] : [['air'], ['keep', 'Keep it blocked']], t)); }
    if (x.kind === 'cancelled') return row('nw-' + k, 'warn', 'calendar', 'Cancelled: ' + who, 'Was arriving ' + dshort(dy) + '. Stop preparing', at(), mgr() ? btn('nw-act', k, 'ok', 'OK', 'Cancelled: ' + who) : '');
    if (x.kind === 'power_guest') return row('nw-' + k, 'warn', 'zapoff', who + ' stays during a power cut', dshort(dy) + (span(d) ? ', ' + span(d) : '') + '. Let them know', at(), mgr() ? btn('nw-act', k, 'ok', 'OK', who) : '');
    if (x.kind === 'paid') { if (o.booking(String(d.id))) return ''; return row('nw-' + k, 'warn', 'cash', who + ' says they paid', 'No receipt yet. Check, then confirm', null, mgr() ? '<a class="btn btn-secondary btn-sm AD_bkb" href="#bookings/' + esc(encodeURIComponent(d.id)) + '" aria-label="' + esc('Review ' + who) + '">Review</a>' : ''); }
    if (x.kind === 'payout') return row('nw-' + k, 'warn', 'cash', 'Airbnb payout late: ' + who, (d.amount != null ? O.peso(d.amount) + ', ' : '') + num(Number(d.days) || 2, 'day') + ' after check-in', o.finance, mgr() ? btn('nw-act', k, 'ok', 'Checked', 'Airbnb payout: ' + who) : '');
    if (x.kind === 'block') { t = 'Airbnb block ' + dshort(dy) + ': what is it?'; return O.fold('nw-' + k, 'info', 'calendar', t, 'Saved as maintenance for now', mgr() ? links(k, [['brownout', 'Power cut'], ['maint', 'Maintenance'], ['owner', 'Owner use'], ['direct', 'Direct booking'], ['other', 'Something else']], t) : ''); }
    if (x.kind === 'contact') { t = d.phone ? 'New number from ' + who : 'New names from ' + who; return row('nw-' + k, 'info', 'chat', t, 'Found in their Airbnb message' + (d.replaces ? '. Replaces the old one' : ''), null, mgr() ? btn('nw-act', k, 'save', 'Save', t) : ''); }
    return '';
  }
  // o = { shown(id), booking(id), finance: {tag, attrs} | null, messages: the rows of messages_upcoming_v1 }
  function rows(o) {
    if (!on()) return []; var l = S.d.todo.slice().sort(function (a, b) { return ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind); }), out = [missingRow(o.shown)].concat(l.map(function (x) { return ORDER.indexOf(x.kind) < 0 ? '' : todoRow(x, o); }));
    (mgr() && Array.isArray(o.messages) ? o.messages : []).forEach(function (r) {
      if (!r || (r.state !== 'needs_you' && r.state !== 'held')) return; var who = str(r.guest_name) || 'Guest';
      out.push(row('nw-msg:' + r.booking_id + ':' + r.key, 'info', 'chat', 'A message to ' + who.split(/\s+/)[0] + ' did not send', str(r.title), { tag: 'a', attrs: ' href="#messages"' }, btn('nw-msg', r.booking_id + '|' + r.key, '', 'Copy', str(r.title) + ' for ' + who)));
    });
    return out.filter(Boolean);
  }
  function paid(id) { return on() && S.d.todo.some(function (x) { return x.kind === 'paid' && String(x.data.id) === String(id); }); } // said on the booking's own row

  // ---- good to know
  function goodRow(x) {
    var d = x.data, who = str(d.name) || 'Guest', dy = day(d.day), src = str(d.source);
    if (x.kind === 'booking') return ['New booking: ' + who, [src, dy && dshort(dy), Number(d.nights) > 0 && num(Number(d.nights), 'night')].filter(Boolean).join(', ')];
    if (x.kind === 'ids') return [who + ' sent ' + (Number(d.people) > 0 ? num(Number(d.people), 'name') + ' and ID' + (Number(d.people) === 1 ? '' : 's') : 'IDs'), str(d.still) ? 'Still needs ' + d.still : 'Nothing is missing now'];
    if (x.kind === 'payout') return ['Airbnb paid out' + (d.amount != null ? ' ' + O.peso(d.amount) : ''), 'For ' + who];
    if (x.kind === 'hold') return ['Hold ended: ' + who, 'No payment came, the dates are open again'];
    if (x.kind === 'cancelled') return ['Cancelled: ' + who, [src, dy && 'was arriving ' + dshort(dy)].filter(Boolean).join(', ')];
    if (x.kind === 'meter') return d.order ? ['A meter reading looks wrong', 'It is lower than the one before'] : [up([d.power && 'power', d.water && 'water'].filter(Boolean).join(' and ')) + ' use was high', (dy ? 'Stay to ' + dshort(dy) + '. ' : '') + 'More than twice the usual'];
    return null;
  }
  function good() { var l = on() ? S.d.good.map(goodRow).filter(Boolean) : []; return { n: l.length, first: l.length ? l[0][0] : '', html: l.length ? '<ul class="NA_c NW_good" role="list">' + l.map(function (x) { return '<li><span class="t">' + esc(x[0]) + '</span><span class="s">' + esc(x[1]) + '</span></li>'; }).join('') + '</ul>' : '' }; }
  function off() { return O && S.d && /^(cleaner|inspector|supplies|laundry)$/.test(role()) ? S.d.off.map(function (d) { return 'No arrival on ' + dshort(d) + '. The booking was cancelled.'; }) : []; }

  function click(a, el) {
    var id = el && el.getAttribute ? el.getAttribute('data-id') || '' : ''; if (a === 'nw-copy') copy(id); else if (a === 'nw-act') act(id, el.getAttribute('data-v') || ''); else return false; return true;
  }
  var out = { init: init, load: load, reset: function () { S = fresh(); seq++; }, on: on, rows: rows, good: good, off: off, nowRow: nowRow, paid: paid, covers: function (id) { return on() && S.d.tasks.indexOf(String(id)) >= 0; }, click: click, age: function () { return S.at ? now() - S.at : Infinity; }, _clean: clean, _words: function (d) { return words(d); }, _state: function () { return S; } };
  W.NW_Notices = out;
  if (typeof module !== 'undefined' && module.exports) module.exports = out;
})();
