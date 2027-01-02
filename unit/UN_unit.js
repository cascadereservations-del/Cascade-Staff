/* Cascade Staff: Unit status and control (global UN_Unit). Owner and admin switch devices; all other roles only look. Approved mockup: docs/unit-in-app-2026-12-27 (Dec 27).
   One read (unit_status_v1) answers what this account may see; in a guest stay the server leaves out door times and room light for all, and the zones for the cleaner until the check-out day (D-498, D-501); this file never guesses them.
   Two writes: unit_tap_v1 (way, not_guest, left) and unit_cmd_v1 (a device, on or off; Home Assistant does it and reports back). A server without the functions, or a unit that is not linked, shows nothing on Today and More.
   Parts: one line on the guest card (cleaner), one Unit row on Today (owner, admin), the taps on the guest cards, and the page (#unit). Times are Manila time. */
(function () {
  'use strict';
  var W = typeof window !== 'undefined' ? window : {}, FRESH = 60000, OPEN = 15000, CMD = 2000, WAIT = 45, OLD = 300, UNDO = 10000;
  var O = null, S = blank(), M = null, gen = 0;
  function blank() { return { d: null, got: 0, busy: false, off: false, fail: false, timer: null, tab: 'unit', tapped: {}, last: '', sent: {} }; }
  var DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function icon(n, c) { try { return W.ICON ? W.ICON(n, c || 's16') : ''; } catch (e) { return ''; } }
  function role() { try { return O && O.role ? String(O.role() || '') : ''; } catch (e) { return ''; } }
  function may() { return /^(owner|admin|cleaner)$/.test(role()); }
  function num(v) { return v === null || v === undefined || v === '' || !isFinite(Number(v)) ? null : Number(v); }

  // ---- time words, from seconds
  function mp(s) { s = num(s); if (!s) return null; var d = new Date((s + 28800) * 1000), h = d.getUTCHours(), m = d.getUTCMinutes(); return { k: Math.floor((s + 28800) / 86400), wd: DAY[d.getUTCDay()], day: d.getUTCDate() + ' ' + MON[d.getUTCMonth()], t: h === 12 && !m ? '12:00 noon' : (h % 12 || 12) + ':' + (m < 10 ? '0' : '') + m + (h < 12 ? ' am' : ' pm') }; }
  function when(s, now) { var a = mp(s), n = mp(now); if (!a) return ''; return a.k === n.k ? a.t : a.k === n.k + 1 ? 'tomorrow, ' + a.t : a.k === n.k - 1 ? 'yesterday, ' + a.t : a.wd + ' ' + a.day + ', ' + a.t; }
  function since(s, now) { var w = when(s, now); return w ? 'Since ' + w + '.' : ''; }
  function join(a) { return a.filter(Boolean).join(' '); }

  // the server's clock, moved on by the time this answer is on the screen; an old answer is "no signal" also when this phone is offline
  function clock() { return S.d ? S.d.now + (Date.now() - S.got) / 1000 : Date.now() / 1000; }
  function stale(d, now) { return !!(d && d.at && now - d.at > OLD); }

  // ---- the one status card: what it says for each state (pure)
  function next(d, now) { return d.next && d.next.at ? (d.next.name || 'The next guest') + ' arrives ' + (mp(d.next.at).k === mp(now).k ? 'at ' + mp(d.next.at).t : when(d.next.at, now)) + '.' : ''; }
  // After a restart of Home Assistant the zone sensor says nothing until somebody moves. It is online (its temperature comes in) and all other sensors work.
  function quiet(d) { var o = d.online || {}, s = d.doors || {}, ok = function (x) { return !!x && (x.s === 'on' || x.s === 'off'); }; return o.gateway === true && o.bed === true && o.zone === true && ok(s.main) && ok(s.gate); }
  function words(d, now) {
    var mgr = d.role === 'owner' || d.role === 'admin', st = stale(d, now) ? 'no_signal' : d.state, n = d.net || {}, co = d.co ? when(d.co, now) : '', zn = '';
    var KN = 'Knock first.', w = function (tone, ic, h, p, line) { return { state: st, tone: tone, icon: ic, h: h, p: p, line: line || h }; };
    if (st === 'no_signal') return w('soon', 'wifioff', 'No signal', join(['Last data ' + (mp(d.at) && mp(d.at).k === mp(now).k ? 'at ' + mp(d.at).t : when(d.at, now)) + '.', KN]), 'No signal. ' + KN);
    if (st === 'power_out') return w('soon', 'zapoff', 'Power is out', join([since(n.since, now), n.until && n.until > now ? 'Planned until ' + when(n.until, now) + '.' : 'Not planned.', d.stay ? mgr ? 'Guest stay. Tell the guest.' : 'Guest stay. ' + KN : mgr ? '' : KN]));
    if (st === 'offline') return w('soon', 'wifioff', 'The unit is offline', join([since(n.since, now), 'No internet, or no power.', d.stay ? 'Guest stay.' : '', KN]));
    if (st === 'cloud' && quiet(d)) return w('soon', 'clock', 'Zone sensor is waiting', join([since(n.since, now), 'It sends again when somebody moves. The other sensors work.', d.stay ? 'Guest stay.' : '', KN]));
    if (st === 'cloud') return w('soon', 'wifioff', 'Sensors have no signal', join([since(n.since, now), d.stay ? 'Guest stay.' : '', KN]), 'No signal. ' + KN);
    if (st === 'occupied' && d.check) return w('soon', 'alert', 'Looks checked out', join([co ? 'Check-out is ' + (/^\d/.test(co) ? 'at ' : '') + co + '.' : '', KN]), 'Looks checked out. ' + KN);
    if (d.guest_in === true && /^(ready|empty|somebody|team|door_open|arriving)$/.test(st)) st = 'occupied'; // 3.11.23: the door code or the Check-in mark says the guest is in before the sensors do
    if (st === 'occupied' && (d.in_at === 0 || (!mgr && d.guest_in === false))) return w('due', 'clock', 'No check-in yet', join([d.name ? d.name + ' arrives today.' : '', KN])); // the stay runs from the check-in time, but the sensors saw nobody come
    if (st === 'occupied') return w('in', 'house', 'Checked in', mgr ? join([d.name ? d.name + '.' : '', co ? 'Check-out is ' + (/^\d/.test(co) ? 'at ' : '') + co + '.' : '']) : join(['Do not go in.', co ? 'Leaves ' + (/^\d/.test(co) ? 'at ' : '') + co + '.' : '']));
    if (st === 'arriving') return w('due', 'door', 'Guest is arriving', 'Do not go in.');
    if (st === 'somebody') { [1, 2, 3, 4].forEach(function (z) { if (!zn && d.zones && d.zones[z] === 'on') zn = z; }); return w('soon', 'walk', 'Presence detected', zn ? ['', 'At the bed', 'At the sofa', 'In the kitchen', 'In the walkway'][zn] + (d.zone_since && d.zone_since[zn] ? ' since ' + when(d.zone_since[zn], now) : '') + '.' : 'The room was marked ready.'); }
    if (st === 'door_open') { var m = d.doors && d.doors.main || {}; return w('soon', 'door', 'Main door is open', join([m.at ? 'Open since ' + when(m.at, now) + '.' : '', 'No presence detected.'])); }
    if (st === 'empty') return w('wait', 'house', 'Empty', join([since(d.since, now), allOff(offOf(d, now)) ? 'Everything is off.' : '', next(d, now)]), 'Unit is empty');
    if (st === 'team') return w('due', 'sparkles', 'Team inside', join([since(d.since, now), next(d, now)]));
    if (st === 'ready') return w('done', 'check', 'Room is ready', next(d, now) || since(d.since, now));
    if (st === 'block') return w('wait', 'calendar', 'Blocked', join(['No guest is booked now.', next(d, now)]));
    if (st === 'not_set_up') return w('wait', 'wifi', 'Not set up yet', 'The sensors are not linked to the app yet.');
    return w('soon', 'alert', 'Not sure', 'The sensors do not agree. ' + KN);
  }

  // ---- small parts, in the app's own classes
  function row(tile, ic, a, b, v, cls, vi) { return '<div class="rowi"><span class="lead UN_g-' + tile + '">' + icon(ic, 's24') + '</span><span class="mid"><span class="t">' + esc(a) + '</span>' + (b ? '<span class="s">' + esc(b) + '</span>' : '') + '</span>' + (v ? '<span class="UN_v num' + (cls ? ' UN_' + cls : '') + '">' + (vi ? icon(vi) : '') + esc(v) + '</span>' : '') + '</div>'; }
  function list(h, sub, rows) { return '<section class="card list" aria-label="' + esc(h) + '"><div class="UN_h"><h3>' + esc(h) + '</h3>' + (sub ? '<p class="sub">' + esc(sub) + '</p>' : '') + '</div>' + rows + '</section>'; }
  function stat(w, x) { return '<section class="card UN_st UN_' + w.tone + '" aria-label="Status"><div class="UN_hd"><span class="UN_sq">' + icon(w.icon, 's24') + '</span><div><h3>' + esc(w.h) + '</h3>' + (w.p ? '<p class="sub">' + esc(w.p) + '</p>' : '') + '</div></div>' + (x || '') + '</section>'; }
  function tri(a) { return '<div class="UN_tri">' + a.map(function (x) { return '<div><b class="num">' + esc(x[0]) + '</b><span>' + esc(x[1]) + '</span></div>'; }).join('') + '</div>'; }
  var ZN = [['Bed', 290, 190, 475, 395], ['Sofa', 480, 190, 625, 395], ['Kitchen', 680, 195, 895, 395], ['Walkway', 290, 45, 610, 180]];
  // The TV wall sensor says yes or no, no position, so its whole area glows; the bathroom corner blocks the view behind it. Same drawing as the Home Assistant page (dashboard/plan.mjs). ESTIMATE until the tape measure.
  function tvArea(s, k) { // k: a second plan on the page (Today) has its own ids, or a hidden one takes the glow away
    if (s === undefined) return ''; // an older report without this sensor
    var on = s === 'on', gone = !on && s !== 'off', st = function (o, a) { return '<stop offset="' + o + '" stop-opacity="' + a + '"/>'; };
    var grad = function (id, x) { return '<radialGradient id="' + id + '" gradientUnits="userSpaceOnUse" cx="430" cy="8" r="380">' + x + '</radialGradient>'; };
    return '<g class="UN_tv' + (on ? ' UN_tvon' : '') + '">' +
      (on ? '<defs><clipPath id="UN_tvc' + k + '"><path d="M203 3H620V180L860 397H203Z"/></clipPath>' + grad('UN_tvg' + k, st(0, .55) + st(.35, .28) + st(.7, .1) + st(1, .02)) + grad('UN_tve' + k, st(0, .8) + st(1, .25)) + '</defs><path clip-path="url(#UN_tvc' + k + ')" d="M430 8L101 198A380 380 0 0 0 759 198Z" fill="url(#UN_tvg' + k + ')" stroke="url(#UN_tve' + k + ')" stroke-width="4"/>' +
        [[411.6, 448.4, 26.4, 26, .95], [400.3, 459.7, 37.7, 42, .7], [389, 471, 49, 58, .45]].map(function (w) { return '<path class="UN_tvw" stroke-opacity="' + w[4] + '" d="M' + w[0] + ' ' + w[2] + 'A' + w[3] + ' ' + w[3] + ' 0 0 0 ' + w[1] + ' ' + w[2] + '"/>'; }).join('') : '') +
      (gone ? '<path class="UN_tvx" d="M430 8L203 139M430 8L620 118"/>' : '') +
      '<circle cx="430" cy="8" r="9"/>' + (on || gone ? '<text x="300" y="31">' + (on ? 'TV wall sensor' : 'No signal') + '</text>' : '') + '</g>';
  }
  function plan(z, k) {
    return '<svg class="UN_plan" viewBox="190 -6 716 412" role="img" aria-label="' + esc('Floor plan. ' + ZN.map(function (x, i) { return x[0] + ': ' + (z[i + 1] === 'on' ? 'presence detected' : 'no presence'); }).concat(z.tv === undefined ? [] : ['TV wall sensor: ' + (z.tv === 'on' ? 'presence detected' : z.tv === 'off' ? 'no presence' : 'no signal')]).join('. ')) + '">' +
      '<path class="UN_wl" d="M200 45V0H900V400H200V130"/><path class="UN_dr" d="M200 48V127"/><text class="UN_s" x="246" y="98">Door</text><rect class="UN_rm" x="620" y="0" width="150" height="180"/><rect class="UN_rm" x="770" y="0" width="130" height="180"/><text class="UN_s" x="695" y="100">Bath</text><text class="UN_s" x="835" y="100">Laundry</text>' +
      ZN.map(function (x, i) { var on = z[i + 1] === 'on', cx = (x[1] + x[3]) / 2, cy = (x[2] + x[4]) / 2, fig = on ? icon(i === 3 ? 'walk' : 'stand').replace(/^<svg[^>]*>|<\/svg>$/g, '') : ''; // a person: walking in the walkway, standing in a room
        return '<g' + (on ? ' class="UN_on"' : '') + '><rect class="UN_zn" x="' + x[1] + '" y="' + x[2] + '" width="' + (x[3] - x[1]) + '" height="' + (x[4] - x[2]) + '" rx="18"/><text x="' + cx + '" y="' + (cy + (on ? 46 : 11)) + '">' + x[0] + '</text>' + (on ? '<g class="UN_fig" transform="translate(' + (cx - 34) + ' ' + (cy - 58) + ') scale(2.85)">' + fig + '</g>' : '') + '</g>'; }).join('') + tvArea(z.tv, k === 'T' ? k : '') + '</svg>';
  }
  function zones(d, live) {
    var stay = d.stay || d.state === 'arriving', mgr = d.role === 'owner' || d.role === 'admin', last = num(d.co) !== null && mp(d.co).k === mp(num(d.now) || clock()).k; // last: the check-out day (3.11.24)
    if (stay && mgr && !(live && d.zones) && d.in_at !== 0) return '<section class="card list" aria-label="Zones">' + row('blue', 'clock', 'No zone reading now', 'The plan shows when the sensors send it.') + '</section>';
    if (stay && !((mgr || last) && live && d.zones)) return '<section class="card list" aria-label="Zones">' + row('blue', 'eyeoff', 'Zones are off in a stay', d.in_at === 0 ? 'They show when the room is ready and nobody is inside.' : 'They show again when the guest has left.') + '</section>';
    if (!d.zones) return '';
    if ([1, 2, 3, 4].some(function (k) { return d.zones[k] !== 'on' && d.zones[k] !== 'off'; })) return '<section class="card list" aria-label="Zones">' + row('orange', 'wifioff', 'Zone sensor has no signal', 'The plan does not show.') + '</section>';
    return '<section class="card UN_z" aria-label="Zones"><div><h3>Zones</h3><p class="sub">' + (!stay ? '' : mgr ? 'Staff see this only on the check-out day. ' : d.check ? 'The guest can still be inside. Knock first. ' : 'The guest is still inside. Do not go in yet. ') + 'Bath and laundry have no sensor.</p></div>' + plan(d.zones) + '</section>';
  }
  function doors(d, now) {
    if (!d.doors) return '';
    var one = function (tile, ic, a, x) { x = x || {}; var o = x.s === 'on', c = x.s === 'off', t = when(x.at, now); return row(tile, ic, a, !t || !(o || c) ? '' : o ? 'Open since ' + t : 'Closed ' + (/^\d/.test(t) ? 'at ' : '') + t, o ? 'Open' : c ? 'Closed' : 'No signal', o || !c ? 'wn' : '', o ? 'alert' : c ? 'check' : 'wifioff'); };
    return list('Doors', '', one('teal', 'door', 'Main door', d.doors.main) + one('blue', 'gate', 'Gate', d.doors.gate) + lockRow(d));
  }
  // 3.11.27: what did not switch off after the check-out (the server's "off": only in the empty room or with the team in). on and unknown are the open problems; the aircon gives no answer, so the room temperature tells.
  var OFFN = { tv: 'the TV', lamp: 'the floor lamp', stove: 'the stove' };
  function offOf(d, now) { return d && d.off && num(d.off.at) !== null && !stale(d, now) && !d.net && !d.stay && d.guest_in !== true && /^(empty|team|door_open)$/.test(d.state) ? d.off : null; }
  function offBad(o) {
    var on = o && o.on || [], un = o && o.unknown || [], cool = !!o && o.air === 'bad', a = on.length ? on : un, what = a.length > 1 ? a.length + ' things' : OFFN[a[0]] || 'one thing';
    if (on.length) return { h: what.charAt(0).toUpperCase() + what.slice(1) + (on.length > 1 ? ' are' : ' is') + ' still on', p: 'Please switch ' + (on.length > 1 ? 'them' : 'it') + ' off by hand.' + (cool ? ' Check the aircon too.' : '') };
    if (cool) return { h: 'Check the aircon', p: 'The room is still cool. Please switch it off by hand.' };
    return un.length ? { h: 'Could not check ' + what, p: 'Please look when you are in the room.' } : null;
  }
  function allOff(o) { return !!o && o.tv === 'off' && o.lamp === 'off' && o.stove === 'off' && o.air === 'ok'; }
  function offCard(d, now, w) {
    var o = offOf(d, now), b = offBad(o), at = function (t) { var x = when(t, now); return (/^\d/.test(x) ? 'at ' : '') + x; }; if (!b) return '';
    var R = ['tv', 'lamp', 'stove'].map(function (k) { var a = AP[k], s = o[k], bad = (o.on || []).indexOf(k) >= 0;
      return { bad: bad || s !== 'on' && s !== 'off', h: row(a[0], a[1], a[2], bad ? 'Did not switch off ' + at(o.at) : '', bad ? 'Still on' : s === 'on' ? 'On' : s === 'off' ? 'Off' : 'No signal', bad || s !== 'on' && s !== 'off' ? 'wn' : s === 'off' ? 'ok' : '', bad ? 'alert' : s === 'off' ? 'check' : s === 'on' ? '' : 'wifioff') }; });
    var A = { ok: ['The room got warmer', 'Off', 'ok', 'check'], bad: ['Still cool ' + at(o.air_at), 'Check', 'wn', 'alert'], wait: ['The room temperature tells by ' + when(o.air_at, now), 'Checking', '', 'clock'] }[o.air] || ['The aircon sends no answer', 'Not known', '', ''];
    R.push({ bad: o.air === 'bad', h: row('blue', 'wind', 'Aircon', A[0], A[1], A[2], A[3]) });
    var tone = w.tone === 'soon' ? 'wait' : 'soon'; // one amber area on the page
    return '<section class="card list UN_off" aria-label="' + esc(b.h) + '"><div class="UN_hd UN_' + tone + '"><span class="UN_sq">' + icon('alert', 's24') + '</span><div><h3>' + esc(b.h) + '</h3><p class="sub">' + esc(b.p) + '</p></div></div>' +
      R.filter(function (x) { return x.bad; }).concat(R.filter(function (x) { return !x.bad; })).map(function (x) { return x.h; }).join('') + '</section>';
  }
  function pm(d) { var v = num(d.pm); return v === null ? null : v <= 35; }
  // Two sensors in two places, the bed first: that is what the guest feels (owner, 30 Dec). An older feed has no bed value; then the kitchen shows, under its own name.
  function spots(d) { var r = d.room || {}, b = r.bed; return (b ? [['At the bed', 'Behind the bedside table', num(b.t), num(b.h)]] : []).concat([['Kitchen', 'Above the refrigerator', num(r.t), num(r.h)]]); }
  function main(d) { var l = spots(d); return l.filter(function (x) { return x[2] !== null; })[0] || l[0]; }
  function deg(d) { var t = main(d)[2]; return t === null ? 'No data' : Math.round(t) + ' \u00b0C'; }
  function dec(v) { return String(Math.round(v * 10) / 10); }

  function staffTri(d) { var g = pm(d), n = Array.isArray(d.on) ? d.on : null; return tri([[deg(d), main(d)[0]], [g === null ? 'No data' : g ? 'Good' : 'Dusty', 'Air']].concat(!n ? [] : [[n.length ? n.length + ' on' : 'All off', !n.length ? 'Plugs' : n.map(function (k) { return NM[k] || k; }).join(', ')]])); }
  function pUnit(d, now, w, live) {
    var g = pm(d), k = num(d.kwh), use = num(d.w) === null ? [k === null ? 'No data' : dec(k) + ' kWh', 'Today'] : [Math.round(d.w) + ' W', d.plugs_n + (d.plugs_n === 1 ? ' plug' : ' plugs')];
    var now3 = live ? tri([[deg(d), main(d)[0]], use, [g === null ? 'No data' : g ? 'Good' : 'Dusty', 'Air']]) : '', off = offCard(d, now, w), plan = (live || d.stay ? zones(d, live) : '') + (live ? doors(d, now) : '');
    var h = /^(owner|admin)$/.test(d.role) && history(); // the history under the same state card, owner and admin only
    return h ? h.page({ esc: esc, icon: icon, when: when, draw: draw, rpc: O.rpc }, { inStay: live && !!d.stay && !d.check && w.state === 'occupied', live: { zones: d.zones, main: d.doors && d.doors.main }, words: w, tri: now3, stat: stat, off: off, plan: plan, now: now, box: M }) : stat(w, now3) + off + plan;
  }
  // its own file, loaded the first time a manager opens the tab; without it the tab is as before
  var LAZY = false;
  function history() {
    if (!M || !O) return null;
    if (W.UH_History) return W.UH_History;
    if (LAZY || typeof document === 'undefined' || !document.head) return null;
    var l = document.createElement('link'), s = document.createElement('script'); LAZY = true; l.rel = 'stylesheet'; l.href = 'unit/UH_history.css'; s.src = 'unit/UH_history.js';
    s.onload = function () { draw(); }; s.onerror = function () { LAZY = false; if (l.parentNode) l.parentNode.removeChild(l); if (s.parentNode) s.parentNode.removeChild(s); };
    document.head.appendChild(l); document.head.appendChild(s); return null;
  }
  function lockRow(d) { var v = num((d.batt || {}).lock), low = v === null || v <= 30; return !/^(owner|admin)$/.test(d.role) || !d.batt || !('lock' in d.batt) ? '' : row(low ? 'orange' : 'green', 'lock', 'Door lock battery', low && v !== null ? 'Change the AA batteries' : '', v === null ? 'No data' : Math.round(v) + '%', low ? 'wn' : ''); }
  var NM = { lamp: 'Floor lamp', tv: 'TV', stove: 'Induction stove', kettle: 'Kettle plug', purifier: 'Air purifier', aircon: 'Aircon', fridge: 'Refrigerator', all: 'All' };
  var AP = { fridge: ['blue', 'box', 'Refrigerator'], tv: ['plum', 'play', 'TV'], stove: ['orange', 'zap', 'Induction stove'], lamp: ['green', 'sun', 'Floor lamp'] };
  function cut(a, b, now) { return !num(a) ? 'None yet' : num(b) ? when(a, now) + ' to ' + (mp(a).k === mp(b).k ? mp(b).t : when(b, now)) : 'Since ' + when(a, now); }
  function pPower(d, now, live) {
    var l = Array.isArray(d.plugs) ? d.plugs : [], k = num(d.kwh), c = d.cuts || {}, P = c.power || [], N = c.net || [];
    var rows = ['fridge', 'tv', 'stove', 'lamp'].map(function (key) { var p = l.filter(function (x) { return x && x.k === key; })[0], a = AP[key]; if (!p) return ''; var u = num(p.kwh), v = num(p.w);
      return row(a[0], a[1], a[2], u === null ? '' : dec(u) + ' kWh today', p.ok === false ? 'No signal' : !live || v === null ? '' : v < 1 ? 'Off' : Math.round(v) + ' W', p.ok === false ? 'wn' : ''); }).join('');
    return '<section class="card UN_bigc" aria-label="Power now"><div class="UN_bigs">' + (!live || num(d.w) === null ? '' : '<div class="UN_big"><b class="num">' + Math.round(d.w) + ' W</b><span>now</span></div>') + '<div class="UN_big"><b class="num">' + (k === null ? 'No data' : dec(k) + ' kWh') + '</b><span>today</span></div></div><p class="sub">' + esc((num(d.plugs_n) || 0) + ' of ' + l.length + ' plugs. Aircon, ceiling lights and air purifier are not counted.') + '</p></section>' +
      (rows ? list('Appliances', live ? 'Now, and used today' : 'Used today', rows) : '') +
      list('Interruptions', '', row('orange', 'zapoff', 'Last power cut', cut(P[0], P[1], now)) + row('blue', 'wifioff', 'Last internet cut', cut(N[0], N[1], now)));
  }
  function pAir(d) {
    var g = pm(d), v = num(d.pm), x = num(d.lux), t = 'Fine dust ' + (v === null ? '' : Math.round(v)) + ' \u00b5g/m\u00b3. The limit is 35.';
    return stat(g === null ? { tone: 'soon', icon: 'wifioff', h: 'No air reading', p: 'The purifier has no signal.' } : g ? { tone: 'done', icon: 'wind', h: 'The air is good', p: t } : { tone: 'soon', icon: 'wind', h: 'The air is dusty', p: t }) +
      list('Temperature', 'Each sensor by its place', spots(d).map(function (s, i) { return row(i ? 'blue' : 'orange', 'thermo', s[0], s[1] + (s[3] === null ? '' : '. Humidity ' + Math.round(s[3]) + '%'), s[2] === null ? 'No data' : dec(s[2]) + ' \u00b0C', s[2] === null ? 'wn' : ''); }).join('') + (d.stay || x === null ? '' : row('plum', 'sun', 'Room light', '', x < 1 ? 'Dark' : Math.round(x) + ' lx')));
  }
  // Batteries: every one the unit has, the weakest first. The lock needs new AA batteries at 30 % (as on the Door codes page), a sensor at 20 %.
  var BT = [['lock', 'lock', 'Door lock', 30, 'Change the AA batteries'], ['main', 'door', 'Main door sensor', 20, 'Change the battery'], ['gate', 'gate', 'Gate sensor', 20, 'Change the battery'], ['keys', 'switch', 'Wall keys', 20, 'Change the battery'], ['lampb', 'sun', 'Lamp button', 20, 'Change the battery'], ['bed', 'user', 'Bedside sensor', 20, 'Change the battery']];
  function lowB(v, x) { return v === null || v <= x[3]; }
  function batts(d, now, all) {
    var b = d.batt || {}, L = BT.filter(function (x) { return (all || /^(lock|main|gate)$/.test(x[0])) && x[0] in b; }).map(function (x) { return { x: x, v: num(b[x[0]]) }; });
    L.sort(function (m, n) { return (lowB(n.v, n.x) - lowB(m.v, m.x)) || (m.v === null ? -1 : m.v) - (n.v === null ? -1 : n.v); });
    return L.length ? list('Batteries', '', L.map(function (y) { var x = y.x, low = lowB(y.v, x); return row(low ? 'orange' : 'green', x[1], x[2], y.v === null ? 'No signal' : low ? x[4] : '', y.v === null ? 'No data' : Math.round(y.v) + '%', low ? 'wn' : ''); }).join('')) : '';
  }
  function weak(d) { var b = d.batt || {}; return BT.some(function (x) { return x[0] in b && lowB(num(b[x[0]]), x); }); }
  function look(d) { var o = d.online || {}; return weak(d) || CN.some(function (x) { return x[0] in o && o[x[0]] !== true; }); }
  function lines(d, now) { // staff: is there power, is there internet
    if (!d.cuts || stale(d, now)) return ''; // an older server sends none, an old report does not know: say nothing, not "On"
    var c = d.cuts, P = c.power || [], N = c.net || [], one = function (t, ic, off, a, x) { var bad = num(x[0]) && !num(x[1]); return row(bad ? 'orange' : t, bad ? off : ic, a, num(x[0]) ? (bad ? 'Since ' + when(x[0], now) : 'Last cut: ' + when(x[0], now)) : '', bad ? 'Off' : 'On', bad ? 'wn' : 'ok'); };
    return list('Power and internet', '', one('green', 'zap', 'zapoff', 'Power', P) + one('blue', 'wifi', 'wifioff', 'Internet', N));
  }
  // Control: the real state first, then the switch. A switch shows what the unit reported, never what was asked; every command goes to the one path in Home Assistant.
  var SW = [['lamp', 'green', 'sun'], ['tv', 'plum', 'play'], ['stove', 'orange', 'zap'], ['kettle', 'blue', 'zap', 'kettle, microwave, toaster'], ['purifier', 'teal', 'wind']];
  var ACW = { cool_25: 'on, 25\u00b0', cool_27: '27\u00b0', cool_28: '28\u00b0', aircon_off: 'off' };
  var ST = { waiting: 'Sending\u2026', sending: 'Sending\u2026', done: 'Done', sent: 'Sent', no_answer: 'No answer', refused: 'Not possible now' };
  function rows(d) { return Array.isArray(d && d.log) ? d.log : []; }
  function going(x, now) { return /^(waiting|sending)$/.test(x.st) && now - x.at < WAIT; }
  function lastCmd(d, k) { return rows(d).filter(function (x) { return x.device === k; })[0]; }
  // a command is open: asked on this phone and not answered yet, or the server says so (another phone, or after a reload). 45 seconds at most.
  function isOpen(d, k, now) { return !!S.sent[k] || rows(d).some(function (x) { return x.device === k && going(x, now); }); }
  function settled() { // drop what the last answer finished, and what is too old
    Object.keys(S.sent).forEach(function (k) {
      var p = S.sent[k], x = rows(S.d).filter(function (r) { return p.busy ? r.device === k && going(r, clock()) : r.id === p.id; })[0];
      var gone = p.id && !x && rows(S.d).length > 0 && rows(S.d).every(function (r) { return r.id > p.id; }); // the list holds the newest 4 only
      if (Date.now() - p.t >= WAIT * 1000 || gone || (p.busy ? p.seen !== S.got && !x : x && !/^(waiting|sending)$/.test(x.st))) delete S.sent[k];
    });
  }
  function anyOpen() { settled(); return Object.keys(S.sent).length > 0 || rows(S.d).some(function (x) { return going(x, clock()); }); }
  function off(open) { return open ? ' aria-busy="true" aria-disabled="true"' : ''; } // not "disabled": the focus stays through the redraws
  function pCtl(d, now, live) {
    if (!live) return '<p class="UN_amber">' + icon('wifioff') + '<span>' + esc('No signal since ' + when(d.at, now) + '. The switches come back with the signal.') + '</span></p>';
    if (!d.ctl) return stat({ tone: 'wait', icon: 'wifi', h: 'Control is not ready', p: 'The unit does not take commands from the app now. Use Open Home Assistant.' });
    if (d.can !== true) return '<p class="UN_amber">' + icon(d.test ? 'clock' : 'wifioff') + '<span>' + (d.test ? 'Rules are in test mode. Nothing can be switched.' : 'No link to the unit now. The switches come back with the link.') + '</span></p>' + log(d, now);
    var c = d.ctl, a = c.air || {}, la = d.last && d.last.air;
    if (la && la[0] >= (a.at || 0) - 60) a = { cmd: la[1], at: la[0] }; // Home Assistant says only on or off here; the record also knows the 27 of a guest who is out
    var list1 = SW.map(function (x) {
      var k = x[0], y = c[k] || {}, on = y.s === 'on', none = y.s !== 'on' && y.s !== 'off', busy = isOpen(d, k, now), l = lastCmd(d, k), no = !!l && l.st === 'refused' && now - l.at < 600, bad = none || !!y.fail || no;
      var say = busy ? 'Sending\u2026' : none ? k === 'tv' || k === 'purifier' ? 'No signal. Use its own button.' : 'No signal. Press the button on its plug.' : y.fail ? 'No answer, still ' + y.s : no ? 'Not possible now' : (on ? 'On' + (num(y.w) ? ', ' + Math.round(y.w) + ' W' : '') : 'Off') + (x[3] ? ' \u00b7 ' + x[3] : '');
      return '<div class="rowi UN_sw' + (on ? ' UN_swon' : '') + '"><span class="lead UN_g-' + (bad ? 'orange' : on ? x[1] : 'off') + '">' + icon(none ? 'wifioff' : x[2], 's24') + '</span><span class="mid"><span class="t">' + NM[k] + '</span><span class="s' + (bad && !busy ? ' UN_wn' : '') + '" aria-live="polite">' + esc(say) + '</span></span>' +
        (none ? '' : '<button class="sw" type="button" role="switch" data-un-sw="' + k + '" aria-checked="' + on + '" aria-label="' + NM[k] + '"' + off(busy) + '><i></i></button>') + '</div>';
    });
    var busy = isOpen(d, 'aircon', now), l = lastCmd(d, 'aircon'), bad = l && /^(no_answer|refused)$/.test(l.st) && now - l.at < 600 ? ST[l.st] + '. ' : '';
    var ac = '<section class="card UN_ac" aria-label="Aircon"><div class="UN_hd"><span class="lead UN_sq">' + icon('snow', 's24') + '</span><div><h3>Aircon</h3><p class="sub" aria-live="polite">' + esc('Room ' + deg(d) + '. ' + (busy ? 'Sending\u2026' : bad + (a.at && ACW[a.cmd] ? 'Last sent: ' + ACW[a.cmd] + ', ' + when(a.at, now) + '.' : 'Nothing sent today.'))) + '</p></div></div><div class="UN_seg" role="group" aria-label="Aircon">' +
      [['on', 'cool_25', 'On, 25\u00b0'], ['off', 'aircon_off', 'Off']].map(function (x) { return '<button type="button" data-un-ac="' + x[0] + '" aria-pressed="' + (a.cmd === x[1]) + '"' + off(busy) + '>' + x[2] + '</button>'; }).join('') + '</div></section>';
    var all = isOpen(d, 'all', now);
    return '<div class="UN_all">' + [['on', 'zap', 'All on'], ['off', 'power', 'All off']].map(function (x) { return '<button class="btn btn-secondary" type="button" data-un-all="' + x[0] + '"' + off(all) + '>' + icon(x[1]) + x[2] + '</button>'; }).join('') + '<p class="sub" aria-live="polite">' + (all ? 'Sending\u2026' : 'Aircon, lamp, TV, stove and kettle plugs') + '</p></div>' + ac +
      list('Devices', 'The refrigerator always stays on', list1.join('')) + log(d, now);
  }
  function log(d, now) {
    var L = rows(d).slice(0, 4); if (!L.length) return '';
    return list('Last commands from the app', '', L.map(function (x) {
      var what = x.device === 'aircon' ? 'Aircon ' + ACW[x.action === 'on' ? 'cool_25' : 'aircon_off'] : (NM[x.device] || x.device) + ' ' + x.action, st = x.device === 'aircon' && x.st === 'done' ? 'sent' : x.st;
      var ok = st === 'done' || st === 'sent', wait = st === 'waiting' || st === 'sending';
      return row(ok ? 'green' : wait ? 'blue' : 'orange', ok ? 'check' : wait ? 'clock' : 'alert', what, x.who + ', ' + when(x.at, now), ST[st] || 'No answer', ok ? 'ok' : wait ? '' : 'wn'); }).join(''));
  }
  // 3.11.31 (owner, 29 Dec): a press asks first while a guest is checked in or a sensor sees somebody, so nothing is switched by accident. It never blocks. An empty unit: no question.
  function here(d) {
    var z = d.zones || {}; if (d.guest_in === true || (d.stay && d.in_at !== 0)) return 'A guest is checked in.';
    if (d.state === 'arriving') return 'A guest is arriving.'; if (d.state === 'unsure') return 'Somebody can be in the unit.'; // unsure: the server sends no zones then
    return /^(somebody|team)$/.test(d.state) || Object.keys(z).some(function (k) { return z[k] === 'on'; }) ? 'Presence detected in the unit.' : '';
  }
  var DLG = null;
  function shut() { var x = DLG; DLG = null; if (x) { x.close(); x.remove(); } }
  function sure(k, action, why) {
    if (typeof document === 'undefined' || !document.createElement) return false;
    var x = document.createElement('dialog'), t0 = Date.now(), verb = 'Turn ' + action, all = k === 'all', what = all ? 'Turn everything ' + action + '?' : verb + ' the ' + (k === 'tv' ? 'TV' : NM[k].toLowerCase()) + '?';
    if (!x.showModal) return typeof confirm === 'function' && !confirm(what + '\n' + why); // iPhone before 15.4
    shut(); DLG = x; x.className = 'sheet on UN_ask'; x.setAttribute('aria-labelledby', 'UN_ask-h'); x.setAttribute('aria-describedby', 'UN_ask-p');
    x.innerHTML = '<h2 class="ttl" id="UN_ask-h" tabindex="-1" autofocus>' + esc(what) + '</h2><p class="sub" id="UN_ask-p">' + esc(why + (all ? ' This switches the aircon, lamp, TV, stove and kettle plugs.' : '')) + '</p>' +
      '<div class="stack"><button class="btn btn-primary btn-block" type="button" data-un-yes="1">' + esc(all ? 'Turn all ' + action : verb) + '</button><button class="btn btn-ghost btn-block" type="button" data-un-yes="0">Cancel</button></div>';
    x.addEventListener('click', function (ev) {
      if (Date.now() - t0 < 400) return; // the second tap of a double tap is not an answer
      var b = ev.target.closest('[data-un-yes]'), r = x.getBoundingClientRect(), out = ev.target === x && (ev.clientY < r.top || ev.clientY > r.bottom || ev.clientX < r.left || ev.clientX > r.right);
      if (!b && !out) return; shut(); if (b && b.getAttribute('data-un-yes') === '1') send(k, action, true);
    });
    x.addEventListener('close', function () { if (DLG === x) shut(); var b = M && M.querySelector(k === 'aircon' ? '[data-un-ac="' + action + '"]' : k === 'all' ? '[data-un-all="' + action + '"]' : '[data-un-sw="' + k + '"]'); if (b) b.focus({ preventScroll: true }); }); // also Escape and the back button of the phone
    document.body.appendChild(x); x.showModal(); return true;
  }
  // one tap, one request. The row waits for the report of the unit; the answer of this call never moves a switch.
  function send(k, action, yes) {
    var d = S.d, now = clock(); if (!has() || !/^(owner|admin)$/.test(role()) || !d.ctl || d.can !== true || d.net || stale(d, now) || isOpen(d, k, now)) return Promise.resolve();
    var why = yes ? '' : here(d); if (why && sure(k, action, why)) return Promise.resolve();
    var me = S, p = S.sent[k] = { t: Date.now() }; draw();
    return Promise.resolve().then(function () { return O.rpc('unit_cmd_v1', { p_device: k, p_action: action }); }).then(function (r) { return r; }, function (e) { return { error: e || {} }; }).then(function (r) {
      if (me !== S || S.sent[k] !== p) return; var a = r && r.data, er = r && r.error, why = a && a.reason;
      if (!er && a && a.ok === true) { p.id = a.id; if (O.haptic) O.haptic('tap'); }
      else if (!er && why === 'busy') { p.busy = true; p.seen = S.got; }
      else {
        delete S.sent[k];
        if (!er && why === 'offline') { if (S.d) S.d.can = false; }
        else O.toast && O.toast(er ? /^(PGRST202|42883)$/.test(String(er.code)) ? 'Not set up yet' : 'No reply. Look at the switch before you try again.' : why === 'too_many' ? 'Too many commands. Wait a minute.' : why === 'test_mode' ? 'Rules are in test mode. Nothing was switched.' : why === 'not_authorized' ? 'This account cannot do that.' : why === 'not_set_up' ? 'Not set up yet' : 'Not sent. Try again.');
      }
      draw(); return ask(true);
    });
  }
  function pRead(d, now, live) { return pAir(d) + pPower(d, now, live); }
  // no 'vent': the old exhaust plug is gone since 29 Dec, and the server still reports it. Add it again when Home Assistant reads the new plug.
  var CN = [['gateway', 'wifi', 'Gateway', 'Restart it: unplug, wait 10 seconds, plug in'], ['bed', 'user', 'Bedside sensor', 'Check its cable'], ['zone', 'pin', 'Zone sensor', 'Check its cable'], ['purifier', 'wind', 'Air purifier', 'Check its plug'], ['lock', 'lock', 'Door lock', 'Check the lock gateway']];
  function pDev(d, now) {
    var o = d.online || {}, b = d.batt || {}, bad = 0;
    var lb = BT.filter(function (x) { return x[0] in b && lowB(num(b[x[0]]), x); }).length; bad = lb;
    var C = CN.filter(function (x) { return x[0] in o; }).map(function (x) { var ok = o[x[0]] === true; if (!ok) bad++; return { low: !ok, h: row(ok ? 'teal' : 'orange', ok ? x[1] : 'wifioff', x[2], ok ? '' : x[3], ok ? 'Online' : 'No signal', ok ? 'ok' : 'wn') }; });
    C.sort(function (m, n) { return n.low - m.low; });
    var con = list('Connection', '', C.map(function (x) { return x.h; }).join('')); // what needs a look comes first
    return (bad ? '<p class="UN_amber">' + icon('alert') + '<span>' + bad + (bad === 1 ? ' device needs a look' : ' devices need a look') + '</span></p>' : '') + (lb || bad === lb ? batts(d, now, true) + con : con + batts(d, now, true)) +
      list('Rules', '', d.test ? row('blue', 'clock', 'Test mode', 'Rules write a note. They switch nothing.') : row('green', 'check', 'Rules are on', 'They switch the aircon, lamp and plugs.'));
  }
  var TABS = [['unit', 'Unit', 'house'], ['ctl', 'Control', 'power'], ['read', 'Readings', 'thermo'], ['dev', 'Devices', 'wifi']];
  function page(d, now, tab, fail) {
    if (!d) return stat(fail ? { tone: 'soon', icon: 'wifioff', h: 'Could not load', p: 'Check your connection. The page tries again by itself.' } : { tone: 'wait', icon: 'clock', h: 'Loading', p: '' });
    var w = words(d, now); if (w.state === 'not_set_up') return stat(w);
    var mgr = d.role === 'owner' || d.role === 'admin', live = !stale(d, now) && !d.net, min = Math.max(0, Math.floor((now - d.at) / 60)); if (!mgr) tab = 'unit';
    var top = '<p class="sub UN_up">Updated ' + (min < 1 ? 'just now' : min < 60 ? min + ' min ago' : when(d.at, now)) + '</p>';
    var tabs = mgr ? '<div class="UN_tabs" role="tablist" aria-label="Unit">' + TABS.map(function (t) { var on = t[0] === tab; return '<button type="button" role="tab" id="UN_t-' + t[0] + '" aria-controls="UN_p" aria-selected="' + on + '" tabindex="' + (on ? 0 : -1) + '" data-un-tab="' + t[0] + '">' + icon(t[2], 's24') + '<span>' + t[1] + '</span>' + (t[0] === 'dev' && look(d) ? '<i class="UN_dot" role="img" aria-label="needs a look"></i>' : '') + '</button>'; }).join('') + '</div>' : '';
    var body = tab === 'ctl' ? pCtl(d, now, live) : tab === 'read' ? pRead(d, now, live) : tab === 'dev' ? pDev(d, now) : !mgr ? stat(w, live && !d.stay && d.room ? staffTri(d) : '') + (weak(d) ? batts(d, now) : '') + offCard(d, now, w) + (live || d.stay ? zones(d, live) : '') + (live ? doors(d, now) : '') + (weak(d) ? '' : batts(d, now)) + lines(d, now) : pUnit(d, now, w, live);
    if (tab !== 'unit' && tab !== 'ctl' && !live) body = stat(w) + '<p class="sub UN_up">Older readings, from ' + esc(when(d.at, now)) + '.</p>' + body; // the reason comes first, then what was read before it
    var ha = mgr && O && O.ha ? O.ha() : ''; if (ha) body += '<a class="btn btn-secondary btn-block UN_ha" href="' + esc(ha) + '" target="_blank" rel="noopener">' + icon('ext') + 'Open Home Assistant</a>'; // 3.11.23
    return top + tabs + (mgr ? '<div class="UN_p" role="tabpanel" id="UN_p" aria-labelledby="UN_t-' + tab + '">' + body + '</div>' : body);
  }

  // ---- the read: once a minute while something shows it, each 15 seconds while the Unit page is open, each 2 seconds while a command waits there
  function fresh() { return M ? anyOpen() ? CMD : OPEN : FRESH; }
  function shown() { return !(typeof document !== 'undefined' && document.hidden) && (M || (O && O.watching && O.watching())); }
  function later(ms) { clearTimeout(S.timer); S.timer = setTimeout(function () { S.timer = null; if (S.off || !shown()) return; ask(true); }, ms || fresh()); if (S.timer && S.timer.unref) S.timer.unref(); }
  function ask(force) {
    if (!O || S.off || S.busy || !may()) return Promise.resolve();
    if (!force && S.got && Date.now() - S.got < fresh()) { if (!S.timer) later(fresh() - (Date.now() - S.got)); return Promise.resolve(); }
    var me = S, g = gen; S.busy = true;
    var p; try { p = Promise.resolve(O.rpc('unit_status_v1', {})); } catch (e) { p = Promise.resolve({ error: e }); }
    return p.then(function (r) { return r; }, function (e) { return { error: e || {} }; }).then(function (r) {
      if (g !== gen || me !== S) return; S.busy = false; var d = r && r.data, er = r && r.error;
      if (er && /^(PGRST202|42883)$/.test(String(er.code))) { S.off = true; S.d = null; }
      else if (!er && d && d.ok === true && d.state) { S.d = d; S.got = Date.now(); S.fail = false; }
      else if (!er && d && d.ok === false) { S.off = true; S.d = null; }
      else S.fail = true; // the last answer stays and gets old by itself
      settled();
      if (!S.off) later(); draw(); var c = came(), t = today() + zoneCard() + (c === null ? '' : c) + (ready() ? 'r' : ''); if (t !== S.last) { S.last = t; if (O.redraw && !M) O.redraw(); } // also when an old answer turned into "no signal"
    });
  }
  function has() { return !!(O && may() && !S.off && S.d && S.d.state !== 'not_set_up'); }
  // the first day of a stay: null = not known, 0 = no check-in seen yet, else the time of the check-in
  // 3.11.23: also from the door code or the Check-in mark (the server). The cleaner gets yes or no (guest_in), so 'in' in place of the time. A check-in seen today stays seen when the sensors stop.
  function came() {
    if (!has()) return null; var d = S.d, now = clock(), old = stale(d, now), v = num(d.in_at); if (mp(d.now).k !== mp(now).k) return null;
    if (d.guest_in === true && !v) return 'in'; if (v) return d.guest_in === undefined && old ? null : mp(v).t;
    return old || (v === null && d.guest_in !== false) ? null : 0;
  }
  function zoneCard() { return has() && role() === 'cleaner' && !stale(S.d, clock()) && !S.d.net ? zones(S.d, true) : ''; } // no signal: the line on the Guests card says so, never old zones
  function today() { return has() ? line() + unitRow() + act('now', true) + act('next', true) + act('free') : ''; }

  // ---- on Today
  // Something is still on: that comes in place of "Empty" or "Team inside". An open main door stays first.
  function say(d, now) { var w = words(d, now), b = /^(empty|team)$/.test(w.state) ? offBad(offOf(d, now)) : null; return b ? { state: w.state, tone: 'soon', icon: 'alert', h: b.h, line: b.h, off: true } : w; }
  function line() { if (!has() || role() !== 'cleaner') return ''; var w = say(S.d, clock()); return '<a class="UN_line UN_' + w.tone + '" href="#unit" aria-label="' + esc(w.line + '. Open the Unit page') + '">' + icon(w.icon) + '<span>' + esc(w.line) + '</span>' + icon('chev') + '</a>'; }
  // Owner and admin: one card, two sides. The floor plan leads while the guest is checked in, the unit status from the check-out to the next check-in.
  // A swipe or a tap on a name changes the side by hand; the next check-in or check-out takes over again.
  var PICK = null; // { key: the stay, or 'out', at the time of the swipe; side: 0 plan, 1 status }
  function inNow(d) { var w = words(d, clock()); return w.state === 'occupied' && w.tone === 'in'; }
  function stayKey() { return inNow(S.d) ? 'in' + S.d.co : 'out'; }
  function side() { var k = stayKey(); if (PICK && PICK.key !== k) PICK = null; return PICK ? PICK.side : k === 'out' ? 1 : 0; }
  function pick(i) { if (i !== side()) PICK = { key: stayKey(), side: i }; }
  function duo() {
    var d = S.d, now = clock(), z = d.zones; if (stale(d, now) || d.net || !z || [1, 2, 3, 4].some(function (k) { return z[k] !== 'on' && z[k] !== 'off'; })) return '';
    var w = say(d, now), g = pm(d), D = d.doors || {}, i = side(), dr = function (x, n) { return !x ? '' : n + (x.s === 'on' ? ' open' : x.s === 'off' ? ' closed' : ': no signal'); };
    var here = ZN.filter(function (x, k) { return z[k + 1] === 'on'; }).map(function (x) { return x[0]; }).join(', ');
    var tab = function (k, t) { return '<button type="button" data-un-side="' + k + '" aria-pressed="' + (i === k) + '">' + t + '</button>'; };
    return '<section class="card A_card F_span UN_duo" aria-label="Unit"><div class="UN_trk" tabindex="-1">' +
      '<a class="UN_sd" href="#unit"><span class="UN_sh"><span class="mid"><span class="t">Floor plan</span><span class="s">' + esc(here ? 'Presence: ' + here : z.tv === 'on' ? 'Only the TV sensor, a weak sign' : z.tv === undefined || z.tv === 'off' ? 'No presence now' : 'TV wall sensor: no signal') + '</span></span><span class="chev">' + icon('chev') + '</span></span>' + plan(z, 'T') + '</a>' +
      '<a class="UN_sd UN_' + w.tone + '" href="#unit"><span class="UN_sh"><span class="UN_sq">' + icon(w.icon, 's24') + '</span><span class="mid"><span class="t">' + esc(w.h) + '</span><span class="s">' + esc(w.p || 'Unit status') + '</span></span><span class="chev">' + icon('chev') + '</span></span>' +
      tri([[deg(d), main(d)[0]], num(d.w) === null ? ['No data', 'Plugs'] : [Math.round(d.w) + ' W', 'Plugs'], [g === null ? 'No data' : g ? 'Good' : 'Dusty', 'Air']]) + '<span class="s UN_drs">' + icon('door') + esc([dr(D.main, 'Main door'), dr(D.gate, 'Gate')].filter(Boolean).join(' \u00b7 ')) + '</span></a>' +
      '</div><div class="UN_sides" role="group" aria-label="Show">' + tab(0, 'Floor plan') + tab(1, 'Unit status') + '</div>' + last(d, now) + '</section>';
  }
  // What happened last (3.15.0), from "last" of the server; '' on a server without it. A rule or a command from before the guest event is grey:
  // it did not react to it. On a return the gate opens first and the rule sends then, so 5 minutes before still belongs to the event.
  var EV = { arrived: 'Arrived', out: 'Probably out', back: 'Back inside', left: 'Checked out' }, RU = { back: 'On return', away: 'When away', arrival: 'On arrival', checkout: 'At check-out' };
  function short(t, now) { var a = mp(t), n = mp(now); return a.k === n.k ? a.t : n.k - a.k < 7 ? a.wd + ' ' + a.t : a.day; }
  function last(d, now) {
    var l = d.last; if (!l) return '';
    var g = l.guest || [], D = d.doors || {}, dead = [D.main, D.gate].some(function (x) { return x && x.s !== 'on' && x.s !== 'off'; }); // no doors in the answer (a guest is arriving): not a dead sensor
    var tr = function (ic, k, v, t) { return '<span class="UN_nr' + (!dead && g[0] && t && k !== 'Guests' && t < g[0] - 300 ? ' UN_old' : '') + '">' + icon(ic) + '<span class="k">' + k + '</span><b>' + esc(v) + '</b><span class="w num">' + (t ? esc(short(t, now)) : '') + '</span></span>'; };
    var r = l.rule || [], a = l.air || [], ok = !dead && EV[g[1]];
    return '<a class="UN_now" href="#unit">' + tr('user', 'Guests', dead ? 'No signal' : ok || 'Not known', ok ? g[0] : 0) +
      tr('zap', 'Automation', RU[r[1]] || 'None yet', RU[r[1]] ? r[0] : 0) + tr('snow', 'Aircon', ACW[a[1]] ? 'Sent: ' + ACW[a[1]] : 'None yet', ACW[a[1]] ? a[0] : 0) + '</a>';
  }
  function mark(box, i) { [].forEach.call(box.querySelectorAll('[data-un-side]'), function (b, k) { b.setAttribute('aria-pressed', String(k === i)); }); }
  // after Today is drawn: the right side first, without a slide, and the swipe remembered
  function duoOn(root) {
    var box = root && root.querySelector && root.querySelector('.UN_duo'), t = box && box.querySelector('.UN_trk'), T = 0; if (!t) return;
    var put = function () { t.scrollLeft = side() * t.clientWidth; }, w = t.clientWidth; put();
    t.addEventListener('scroll', function () { clearTimeout(T); T = setTimeout(function () { if (!t.clientWidth || t.scrollWidth <= t.clientWidth + 4) return; var i = Math.round(t.scrollLeft / t.clientWidth); pick(i); mark(box, i); }, 90); }, { passive: true });
    box.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-un-side]'), i = b && Number(b.getAttribute('data-un-side')); if (!b) return; pick(i); mark(box, i); t.scrollTo({ left: i * t.clientWidth, behavior: W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); });
    if (W.ResizeObserver) new W.ResizeObserver(function () { if (t.clientWidth !== w) { w = t.clientWidth; put(); } }).observe(t); // turned phone, wide to narrow, or Today shown again
  }
  function unitRow() {
    var two = has() && /^(owner|admin)$/.test(role()) ? duo() : ''; if (two) return two; // no signal, no power: the plain row with its warning, as before
    if (!has() || role() === 'cleaner') return ''; var d = S.d, now = clock(), w = say(d, now), live = !stale(d, now) && !d.net, x = [w.h];
    if (live && main(d)[2] !== null) x.push(deg(d)); if (live && !w.off && num(d.w) !== null) x.push(Math.round(d.w) + ' W');
    if (!live && w.state !== 'no_signal') x.push(when(d.net && d.net.since, now));
    return '<a class="card A_card F_span UN_row" href="#unit"><span class="lead UN_sq UN_' + w.tone + '">' + icon(w.icon, 's24') + '</span><span class="mid"><span class="t">Unit</span><span class="s num">' + esc(x.filter(Boolean).join(' \u00b7 ')) + '</span></span><span class="chev">' + icon('chev') + '</span></a>';
  }
  var TAP = { way: ['send', 'Mark guest on the way', 'Marked on the way'], not_guest: ['x', 'Undo check-in', 'Check-in undone'], left: ['check', 'Mark guest as left', 'Marked as left'] };
  // which tap belongs on which guest card. "free": nobody is on the Now card any more (the check-out time is over), but the unit still looks checked out.
  // The rules say the room is ready: also when it was marked, or the cleaning report came, on a day before the arrival.
  function ready() { return !!(has() && !stale(S.d, clock()) && (S.d.state === 'ready' || num(S.d.in_at) === 0) && S.d.guest_in !== true); }
  // A guest who came before the check-in time is on the Next card, so Undo check-in is there too. A tap hides for 10 minutes after it was used: the rules need a minute or two to follow it.
  // The cleaner has Undo check-in on the To do today card ("in") only, when the server offers it.
  function act(card, hasNow) {
    if (!has()) return ''; var d = S.d, t = d.taps || {}, k = '', now = clock(); if (stale(d, now)) return '';
    if (card === 'free') k = d.check ? 'left' : t.not_guest && d.early && !d.next ? 'not_guest' : ''; else if (card === 'in') k = t.not_guest ? 'not_guest' : ''; else if (card === 'now') k = d.check ? 'left' : t.not_guest && !d.early && role() !== 'cleaner' ? 'not_guest' : ''; else k = t.way && !d.early && d.guest_in !== true && !num(d.in_at) ? 'way' : t.not_guest && (d.early || !hasNow) ? 'not_guest' : '';
    if (!k || Date.now() - (S.tapped[k] || 0) < 600000) return ''; var a = TAP[k];
    var sub = k === 'way' ? (d.test ? 'Later this starts the aircon at 25 \u00b0C.' : 'This starts the aircon at 25 \u00b0C.') : k === 'not_guest' ? 'Use this when staff opened the door.' : 'No presence detected. Knock first.';
    return '<div class="UN_act"><button class="btn btn-secondary btn-block" type="button" data-act="un-tap" data-k="' + k + '">' + icon(a[0]) + a[1] + '</button><p class="help">' + sub + '</p></div>';
  }
  function tap(k) {
    if (!TAP[k] || !has() || S.tapped[k + '_b']) return Promise.resolve(); var me = S; S.tapped[k] = Date.now(); S.tapped[k + '_b'] = 1; O.redraw();
    var fail = function (d) { S.tapped[k] = 0; O.redraw(); O.toast(d && d.reason === 'not_authorized' ? 'This account cannot do that.' : d && d.reason === 'not_now' ? 'The unit does not look checked out now.' : 'Not saved. Try again.'); };
    return Promise.resolve(O.rpc('unit_tap_v1', { p_kind: k, p_undo: null })).then(function (r) { return r; }, function () { return null; }).then(function (r) {
      if (me !== S) return; S.tapped[k + '_b'] = 0; var d = r && !r.error && r.data; if (!d || d.ok !== true) return fail(d);
      if (O.haptic) O.haptic('tap'); O.toast(TAP[k][2], { act: 'un-undo', task: k + ':' + d.id, text: 'Undo', label: 'Undo: ' + TAP[k][2], ms: UNDO }); if (k === 'not_guest') ask(true);
    });
  }
  function undo(t) {
    var x = /^(way|not_guest|left):(\d+)$/.exec(String(t || '')); if (!x || !O) return Promise.resolve(); var me = S;
    return Promise.resolve(O.rpc('unit_tap_v1', { p_kind: x[1], p_undo: Number(x[2]) })).then(function (r) { return r; }, function () { return null; }).then(function (r) {
      if (me !== S) return; var d = r && !r.error && r.data; if (d && d.ok) { S.tapped[x[1]] = 0; O.redraw(); O.toast('Undone'); } else O.toast(d && d.reason === 'too_late' ? 'Too late to undo.' : 'Not undone. Check your connection.');
    });
  }

  // ---- the page
  function draw() {
    if (!M) return; var el = typeof document !== 'undefined' && document.activeElement, had = '';
    if (el && el.getAttribute) ['data-un-tab', 'data-un-sw', 'data-un-ac', 'data-un-all', 'data-uh'].some(function (n) { var v = el.getAttribute(n); if (v) had = '[' + n + '="' + v + '"]'; return !!v; });
    M.innerHTML = '<div class="UN_body">' + (S.off ? stat({ tone: 'wait', icon: 'wifi', h: 'Not set up yet', p: 'The sensors are not linked to the app yet.' }) : page(S.d, clock(), S.tab, S.fail)) + '</div>';
    if (had && M.querySelector) { var b = M.querySelector(had); if (b) b.focus({ preventScroll: true }); }
  }
  function click(ev) {
    var b = ev.target && ev.target.closest && ev.target.closest('[data-un-tab],[data-un-sw],[data-un-ac],[data-un-all],[data-uh]'); if (!b) return;
    var h = b.getAttribute('data-uh'); if (h) { if (W.UH_History) W.UH_History.click(h); return; }
    var t = b.getAttribute('data-un-tab'), k = b.getAttribute('data-un-sw'), ac = b.getAttribute('data-un-ac'), all = b.getAttribute('data-un-all');
    if (t) { S.tab = t; draw(); } else if (k) { var y = S.d && S.d.ctl && S.d.ctl[k]; if (y) send(k, y.s === 'on' ? 'off' : 'on'); } else if (ac) send('aircon', ac); else if (all) send('all', all);
  }
  function key(ev) {
    var b = ev.target && ev.target.closest && ev.target.closest('[data-un-tab]'), s = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0; if (!b || !s) return;
    var i = TABS.map(function (t) { return t[0]; }).indexOf(S.tab); S.tab = TABS[(i + s + 4) % 4][0]; draw(); var n = M.querySelector('[data-un-tab="' + S.tab + '"]'); if (n) n.focus();
  }
  function seen() { if (!document.hidden && O) ask(); }
  function mount(box, x) {
    // a reload on this page: Today has not called init yet
    if (!O && x && x.client) O = { rpc: function (n, a) { return x.client.rpc(n, a); }, role: function () { return x.role; }, toast: x.toast, haptic: x.haptic };
    unmount(); M = box; S.tab = 'unit'; box.addEventListener('click', click); box.addEventListener('keydown', key); if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', seen); draw(); clearTimeout(S.timer); S.timer = null; return ask();
  }
  function unmount() { shut(); if (W.UH_History) W.UH_History.close(); if (!M) return; M.removeEventListener('click', click); M.removeEventListener('keydown', key); if (typeof document !== 'undefined' && document.removeEventListener) document.removeEventListener('visibilitychange', seen); M = null; }
  W.UN_Unit = { init: function (o) { O = o; }, ask: ask, on: has, line: line, came: came, zones: zoneCard, draw: draw, ready: ready, row: unitRow, rowOn: duoOn, act: act, tap: tap, undo: undo, mount: mount, unmount: unmount, reset: function () { shut(); if (W.UH_History) W.UH_History.reset(); gen++; PICK = null; clearTimeout(S.timer); S = blank(); }, _t: { words: words, page: page, when: when } };
})();
