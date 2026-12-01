/* Cascade Staff 3.4.72, lane B: returning-guest autofill for Log a booking (plan section 10).
   Under the Guest name field: after 3 characters and a 250 ms pause the list of up to 5 past guests (staff_guest_match_v1: name, stays, last month, last 4 of the phone, channel; no photo, ID, full phone or money).
   Picking one calls staff_guest_prefill_v1 and fills name, phone and e-mail; the form says "Filled from a past guest · Not this guest". This file keeps NO guest id: the form is saved exactly as typed
   and the server links the guest by phone, then e-mail. Memory only; the host (R_record) hands in a small controller: {demo, client, propertyId, alive, redraw, fill(name, phone, email), clear()}.
   Plain script, one global (R_guestmatch). */
(function () {
  'use strict';
  var DEBOUNCE_MS = 250, MIN = 3, RPC_TIMEOUT_MS = 15000;
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ic(n) { try { return typeof window.ICON === 'function' ? window.ICON(n, 's16') : ''; } catch (e) { return ''; } }
  function trim(s) { return String(s == null ? '' : s).replace(/^\s+|\s+$/g, ''); }
  function initials(n) { var p = trim(n).split(/\s+/).filter(Boolean); return ((p[0] || '?').charAt(0) + (p.length > 1 ? p[p.length - 1].charAt(0) : '')).toUpperCase(); }
  function monthWord(ym) { return /^\d{4}-\d{2}$/.test(String(ym || '')) ? MON[+ym.slice(5, 7) - 1] + ' ' + ym.slice(0, 4) : ''; }
  function sub(m) {
    var bits = [(m.stay_count || 0) + (m.stay_count === 1 ? ' stay' : ' stays')];
    if (monthWord(m.last_stay_month)) bits.push('last ' + monthWord(m.last_stay_month));
    if (m.phone_last4) bits.push('····' + m.phone_last4);
    if (m.channel) bits.push(m.channel);
    return bits.join(' · ');
  }
  function make() { return { q: '', rows: null, sel: -1, n: 0, timer: null, filled: false, phoneEdited: false, closed: false, busy: false, err: '' }; }
  function reset(g) { if (g && g.timer) { try { clearTimeout(g.timer); } catch (e) { /* ok */ } } if (g) { g.timer = null; g.n++; g.rows = null; g.sel = -1; g.q = ''; g.filled = false; g.phoneEdited = false; g.closed = false; g.busy = false; g.err = ''; } }

  var libP = null; // the demo answers live in booking/BK_lib.js; it is fetched only in demo mode, the first time a name is typed
  function needLib() {
    if (typeof window === 'undefined' || window.BK_lib || typeof document === 'undefined' || !document.createElement) return Promise.resolve();
    if (!libP) libP = new Promise(function (resolve) { try { var s = document.createElement('script'); s.src = 'booking/BK_lib.js'; s.onload = s.onerror = function () { resolve(); }; document.head.appendChild(s); } catch (e) { resolve(); } });
    return libP;
  }
  function ask(ctl, name, args) {
    if (ctl.demo) return needLib().then(function () { try { var d = window.BK_lib && window.BK_lib.demoRpc(name, args); return d == null ? { bad: true } : { ans: d }; } catch (e) { return { bad: true }; } });
    var c = ctl.client && ctl.client(); if (!c || !c.rpc) return Promise.resolve({ bad: true });
    return new Promise(function (resolve) {
      var done = false, t = setTimeout(function () { fin({ bad: true }); }, RPC_TIMEOUT_MS);
      function fin(r) { if (done) return; done = true; clearTimeout(t); resolve(r); }
      try { Promise.resolve(c.rpc(name, args)).then(function (r) { fin(r && !r.error && r.data ? { ans: r.data } : { bad: true }); }, function () { fin({ bad: true }); }); } catch (e) { fin({ bad: true }); }
    });
  }
  /** The name field changed. A change after a pick clears the "filled from" line (plan 10). */
  function onName(g, ctl, text) {
    var q = trim(text), had = !!(g.filled || g.rows); g.filled = false; g.phoneEdited = false;
    g.q = q; g.closed = false; if (g.timer) { clearTimeout(g.timer); g.timer = null; }
    if (q.length < MIN) { g.n++; g.rows = null; g.sel = -1; if (had) ctl.redraw(); return; }
    if (had && !g.rows) ctl.redraw();
    var n = ++g.n; g.timer = setTimeout(function () { g.timer = null; search(g, ctl, n); }, DEBOUNCE_MS);
  }
  function search(g, ctl, n) {
    if (n == null) n = ++g.n; g.busy = true;
    return ask(ctl, 'staff_guest_match_v1', { p_property_id: ctl.propertyId(), p_query: g.q }).then(function (r) {
      if (!ctl.alive() || g.n !== n) return; g.busy = false;
      var a = r.ans; g.rows = a && a.ok === true && a.outcome === 'matches' && Array.isArray(a.matches) ? a.matches.slice(0, 5) : []; g.sel = -1; g.err = ''; ctl.redraw();
    });
  }
  /** The phone field changed after a pick. */
  function onPhone(g) { if (g.filled && !g.phoneEdited) g.phoneEdited = true; }
  function pick(g, ctl, i) {
    var m = g.rows && g.rows[i]; if (!m || g.busy) return Promise.resolve(false);
    var n = ++g.n; g.busy = true;
    return ask(ctl, 'staff_guest_prefill_v1', { p_property_id: ctl.propertyId(), p_guest_id: m.guest_id }).then(function (r) {
      if (!ctl.alive() || g.n !== n) return false; g.busy = false; var a = r.ans;
      if (!a || a.ok !== true || a.outcome !== 'prefill') { g.err = 'Could not fill from that guest. Type the details.'; g.rows = null; ctl.redraw(); return false; }
      g.rows = null; g.sel = -1; g.filled = true; g.phoneEdited = false; g.err = ''; ctl.fill(String(a.name || ''), String(a.phone || ''), String(a.email || '')); // the id is dropped here: only the three values go on
      return true;
    });
  }
  function notThis(g, ctl) { g.filled = false; g.phoneEdited = false; g.rows = null; g.err = ''; ctl.clear(); }
  function dismiss(g) { g.rows = null; g.sel = -1; g.closed = true; }
  function key(g, ctl, k) { // arrow keys move through the list, Enter picks, Escape closes; returns true when the key was used
    if (!g.rows || !g.rows.length) return false;
    if (k === 'ArrowDown') { g.sel = (g.sel + 1) % g.rows.length; ctl.redraw(); return true; }
    if (k === 'ArrowUp') { g.sel = g.sel <= 0 ? g.rows.length - 1 : g.sel - 1; ctl.redraw(); return true; }
    if (k === 'Enter' && g.sel >= 0) { pick(g, ctl, g.sel); return true; }
    if (k === 'Escape') { dismiss(g); ctl.redraw(); return true; }
    return false;
  }
  /** The list under the name field. Rows carry name, stays, last month, last 4 and channel only. */
  function listHtml(g) {
    if (!g || g.closed || !g.rows) return g && g.err ? '<p class="BK_note" role="alert">' + ic('alert') + esc(g.err) + '</p>' : '';
    if (!g.rows.length) return '';
    return '<ul class="BK_match" role="listbox" id="rb-gm" aria-label="Past guests">' + g.rows.map(function (m, i) {
      return '<li role="option" id="rb-gm-' + i + '" data-ra="gm-pick" data-v="' + i + '" aria-selected="' + (g.sel === i) + '"><span class="BK_av" aria-hidden="true">' + esc(initials(m.name)) + '</span><span><b>' + esc(m.name) + '</b><small>' + esc(sub(m)) + '</small></span>' + ic('chev') + '</li>'; }).join('') +
      '<li data-ra="gm-new" class="BK_newg" role="option" aria-selected="false"><span class="BK_av" aria-hidden="true">+</span><span><b>New guest</b><small>Keep what I typed</small></span><span></span></li></ul>';
  }
  /** The line after a pick. */
  function filledHtml(g) {
    if (!g || !g.filled) return '';
    return '<p class="BK_filledfrom" role="status"><span>' + ic('user') + ' Filled from a past guest</span><button class="btn btn-ghost btn-sm" type="button" data-ra="gm-not">' + ic('x') + 'Not this guest</button></p>';
  }
  function phoneNote(g) { return g && g.filled && g.phoneEdited ? '<p class="BK_note">' + ic('info') + 'A different number makes this a different guest.</p>' : ''; }

  var api = { DEBOUNCE_MS: DEBOUNCE_MS, MIN: MIN, make: make, reset: reset, onName: onName, onPhone: onPhone, search: search, pick: pick, notThis: notThis, dismiss: dismiss, key: key, listHtml: listHtml, filledHtml: filledHtml, phoneNote: phoneNote, _sub: sub };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.R_guestmatch = api;
})();
