/* Cascade Staff 3.4.73: Templates (More -> Templates, every role except supplies; the cleaner's Inbox opens it with the guest's name and dates).
   Lists the reply templates through list_reply_templates_v1(p_property_id, p_platform) -> [{ id, title, body, stage, lang, sort, version, follows_airbnb,
   airbnb_key, airbnb_schedule, airbnb_checked_on }]. A row opens on tap. Owner and admin also get Edit (save_reply_template_v1; the server is the gate)
   and a second segment, House details (set_house_details_v1(p_property_id, p_wifi_name, p_wifi_password, p_onground_name, p_onground_phone), owner and admin;
   the letter signature saves through set_letter_signature_v1(p_property_id, p_name)).
   Placeholders: the template keeps {door_pin}, {wifi_name} and {wifi_password}; the real value goes in when it is copied, never into the template text
   (the save refuses a typed PIN or Wi-Fi password). {wifi_name}, {wifi_password} and {onground_contact} (the phone only; the template names the person) are read with
   the staff session from app_settings (wifi_ssid, wifi_password, onground_phone) and filled by themselves; the house facts, the booking link, and the guest's
   name and dates (only when a guest is passed in) too. {door_pin} and every other detail gets a box in the open row. "Check before you send" shows the whole
   message (green = filled by the app, blue = typed) with a count line, and Copy stays off until no detail is left. A message with a {door_pin} also reads the
   deposit of a direct booking (staff_booking_folio_v1, owner and admin): Copy stays off while the deposit is not received (D-430); when it cannot be read,
   a neutral line says to check it. What is typed and every house detail live in memory only (never in browser storage); the only log is log_cassy_draft_v1
   (channel, need, template key). Demo mode uses made-up house details.
   mount(el, { client, demo, role, propertyId, houseTimes, navigate, setTitle }) at #templates. Plain script, no build step. */
(function () {
  'use strict';
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var LABELS = { first_name: 'Guest name', checkin_date: 'Check-in date', checkout_date: 'Check-out date', nights: 'Nights', guests: 'Guests', checkin_time: 'Check-in time', checkout_time: 'Check-out time',
    total: 'Total', paid: 'Amount paid', balance: 'Balance', balance_line: 'Balance', deposit: 'Deposit', booking_link: 'Booking link', guide_link: 'Guide link', address: 'Address', maps_link: 'Maps link',
    onground_contact: 'On-ground contact', outage_date: 'Outage date', outage_times: 'Outage times', door_pin: 'Smart lock PIN', wifi_name: 'Wi-Fi name', wifi_password: 'Wi-Fi password' };
  var HINTS = { door_pin: ' (the fresh PIN set for this stay)' };
  var OPTION_LABELS = { balance_line: 'Balance line', door_pin: 'Door PIN (typed for each guest)', wifi_name: 'Wi-Fi name (from House details)', wifi_password: 'Wi-Fi password (from House details)' };
  // The house's own public facts, filled with or without a guest. Times come from the houseTimes the shell passes to every module
  // (notices_v1.house_times, lib.js A_houseTimes: { outLabel, inLabel }); the guide link, maps link and address come from CS.COMMON_LINKS (lib.js).
  // The literals below are the fallback for the one case with no source (a test sandbox, or lib.js not loaded); they are never read when a source answers.
  var HOUSE_FALLBACK = { checkin_time: '2:00 pm', checkout_time: '12:00 noon', guide_link: 'https://tinyurl.com/WelcomeToCascade',
    maps_link: 'https://www.google.com/maps/dir/?api=1&destination=6.1545469,125.1852321&travelmode=driving', address: 'Block 47 Lot 39, Bria Homes, Conel Road, Barangay San Isidro, General Santos City' };
  function houseFacts(times) {
    var h = {}, k, links = {};
    for (k in HOUSE_FALLBACK) h[k] = HOUSE_FALLBACK[k];
    try { var cl = typeof window !== 'undefined' && window.CS && isArr(window.CS.COMMON_LINKS) ? window.CS.COMMON_LINKS : []; cl.forEach(function (l) { if (l && l.id && typeof l.url === 'string' && l.url) links[l.id] = l.url; }); } catch (e) { /* the fallback stays */ }
    if (links.guide) h.guide_link = links.guide;
    if (links.nav) h.maps_link = links.nav;
    if (links.address) h.address = links.address;
    if (links.site) h.booking_link = links.site; // no fallback literal: without lib.js it is a box
    if (times && typeof times.inLabel === 'string' && times.inLabel) h.checkin_time = times.inLabel;
    if (times && typeof times.outLabel === 'string' && times.outLabel) h.checkout_time = times.outLabel;
    return h;
  }
  var CHANNELS = ['messenger', 'guide', 'airbnb'], RPC_TIMEOUT_MS = 30000;
  var LIMIT = { airbnb: 4000, messenger: 1900 }, DENIED = 'Not saved: your account cannot edit templates. Ask the owner for access.';
  var S = null, doCopy = null, clock = function () { return Date.now(); };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ic(n) { try { return typeof window !== 'undefined' && typeof window.ICON === 'function' ? window.ICON(n, 's16') : ''; } catch (e) { return ''; } }
  function isArr(a) { return Object.prototype.toString.call(a) === '[object Array]'; }
  function dayText(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? (+m[3]) + ' ' + MON[+m[2] - 1] + ' ' + m[1] : ''; }
  function shortDate(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? (+m[3]) + ' ' + MON[+m[2] - 1] : ''; }

  // The text of one template: parts for drawing and the exact text to copy. ctx = { first_name, checkin_date, checkout_date } or null.
  // typed = { name: text } from the boxes of the open row. boxes = the details that get a box (no value of their own, or already typed into).
  // Part kinds: text (the template's own words), app (filled by the app), typed (typed by her), missing (a box still empty). names = every detail the text uses.
  function fillTemplate(body, ctx, house, typed) {
    var parts = [], missing = [], boxes = [], names = [], text = '', re = /\{([A-Za-z0-9_]*)\}/g, last = 0, m;
    var fills = {}, hf = house || HOUSE_FALLBACK;
    Object.keys(hf).forEach(function (k) { if (hf[k]) fills[k] = hf[k]; });
    if (ctx) {
      if (ctx.first_name) fills.first_name = String(ctx.first_name);
      if (dayText(ctx.checkin_date)) fills.checkin_date = dayText(ctx.checkin_date);
      if (dayText(ctx.checkout_date)) fills.checkout_date = dayText(ctx.checkout_date);
    }
    body = String(body == null ? '' : body);
    var has = function (o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); };
    var plain = function (s) { if (s) { parts.push({ t: 'text', v: s }); text += s; } };
    while ((m = re.exec(body))) {
      plain(body.slice(last, m.index)); last = m.index + m[0].length;
      var name = m[1].toLowerCase();
      names.push(name);
      var mine = has(typed, name) ? String(typed[name]).trim() : '';
      if ((has(typed, name) || !has(fills, name)) && boxes.indexOf(name) < 0) boxes.push(name);
      if (mine || has(fills, name)) { var v = mine || fills[name]; parts.push({ t: mine ? 'typed' : 'app', v: v, n: name }); text += v; }
      else { var lab = '[' + (LABELS[name] || name || 'missing') + ']'; parts.push({ t: 'missing', v: lab }); text += lab; if (missing.indexOf(name) < 0) missing.push(name); }
    }
    plain(body.slice(last));
    return { parts: parts, text: text, missing: missing, boxes: boxes, names: names, missingLabels: missing.map(function (n) { return LABELS[n] || n; }).filter(function (l, i, a) { return a.indexOf(l) === i; }) };
  }
  function scheduleText(s) {
    s = String(s || '').trim(); if (!s) return '';
    if (/^not scheduled/i.test(s)) return 'On Airbnb, send it by hand'; // 3.11.0: this line is about Airbnb; the next one about direct bookings, so the two never contradict
    var m = /^scheduled:\s*(.+)$/i.exec(s); return m ? 'Airbnb sends it ' + m[1].charAt(0).toLowerCase() + m[1].slice(1) : s;
  }
  // "Matched Airbnb on <date>": the oldest dated read of the Airbnb page across the rows (a stored hash plus a dated manual read). No date, no line.
  function checkedSince(rows) {
    var ds = (isArr(rows) ? rows : []).map(function (r) { return r && typeof r.airbnb_checked_on === 'string' && /^\d{4}-\d{2}-\d{2}/.test(r.airbnb_checked_on) ? r.airbnb_checked_on.slice(0, 10) : ''; }).filter(Boolean).sort();
    return ds.length ? ds[0] : '';
  }
  function cleanRows(rows) {
    return (isArr(rows) ? rows : []).filter(function (r) { return r && typeof r.id === 'string' && typeof r.title === 'string' && typeof r.body === 'string' && r.body; })
      .map(function (r) { return { id: r.id, title: r.title, body: r.body, version: typeof r.version === 'number' ? r.version : 1, airbnb_key: typeof r.airbnb_key === 'string' ? r.airbnb_key : '', airbnb_schedule: r.airbnb_schedule || '', airbnb_checked_on: r.airbnb_checked_on || null }; });
  }

  function demoRows() {
    return [
      { id: 'd1', title: '1. Booking confirmation', body: 'Welcome home to Cascade Hideaway, {first_name}!\n\nCheck-in: {checkin_date} from {checkin_time}.', airbnb_key: 'booking_confirmation', airbnb_schedule: 'Scheduled: immediately after a guest books' },
      { id: 'd2', title: '2. Pre-Arrival Welcome', body: 'Hello {first_name}, your unit will be ready after {checkin_time} {checkin_date}.\n\nGuide: {guide_link}', airbnb_key: 'pre_arrival_welcome', airbnb_schedule: 'Not scheduled' },
      { id: 'd3', title: '3.1 Door Code Message', body: 'Hi {first_name}! Smart Lock PIN: {door_pin}\nWi-Fi: {wifi_name} · {wifi_password}', airbnb_key: 'door_code', airbnb_schedule: 'Not scheduled' },
      { id: 'd4', title: '4. Midstay Check', body: 'Good morning {first_name}! We hope you are settling in comfortably.', airbnb_key: 'midstay', airbnb_schedule: '' },
      { id: 'd5', title: 'Power interruption', body: 'Hi {first_name}! 🌿\n\nA short power interruption is scheduled on {outage_date}:\n\n⏰ {outage_times}\n\nOur backup power station is ready for you.', airbnb_key: 'power_interruption', airbnb_schedule: 'Not scheduled' }
    ].map(function (r, i) { r.stage = null; r.lang = 'en'; r.sort = (i + 1) * 10; r.version = 1; r.follows_airbnb = true; r.airbnb_checked_on = '2026-12-01'; return r; });
  }

  function withTimeout(start) {
    return new Promise(function (resolve) {
      var done = false, t = setTimeout(function () { fin({ timeout: true }); }, RPC_TIMEOUT_MS);
      if (S) S.timers.push(t);
      function fin(r) { if (done) return; done = true; clearTimeout(t); resolve(r); }
      try { start(fin); } catch (e) { fin({ thrown: e }); }
    });
  }
  function callRpc(name, args) {
    var st = S;
    return withTimeout(function (fin) { Promise.resolve(st.client.rpc(name, args)).then(function (r) { fin(r || { data: null, error: null }); }, function (e) { fin({ data: null, error: e || { message: 'failed to fetch' } }); }); })
      .then(function (r) { return r.timeout ? { data: null, error: { message: 'timeout' } } : r.thrown ? { data: null, error: r.thrown } : r; });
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
  // channel, need, the template key: never the text. Only when a chat of hers is the context.
  function logCopy(row) {
    var c = S && S.ctx; if (!S || S.demo || !S.client || typeof S.client.rpc !== 'function' || !c || CHANNELS.indexOf(c.channel) < 0) return;
    var at = c.last_at ? Date.parse(c.last_at) : NaN, wait = isFinite(at) ? Math.max(0, Math.round((clock() - at) / 1000)) : null;
    try { Promise.resolve(S.client.rpc('log_cassy_draft_v1', { p_channel: c.channel, p_need: ['none', 'ack', 'reply', 'urgent'].indexOf(c.need) >= 0 ? c.need : 'reply', p_label: row.airbnb_key ? String(row.airbnb_key).slice(0, 40) : null, p_action: 'copied', p_edited: false, p_wait_seconds: wait })).then(null, function () {}); } catch (e) { /* a log never blocks a copy */ }
  }

  function byId(id) { return (S.rows || []).filter(function (r) { return r.id === id; })[0] || null; }
  function q(sel) { return S && S.el && S.el.querySelector ? S.el.querySelector(sel) : null; }
  function filled(r) { return fillTemplate(r.body, S.ctx, S.house, S.vals[r.id]); }
  // 3.4.76: the Wi-Fi password shows as dots in the preview until Show is pressed (owner 2026-12-02); Copy always copies the real value (f.text).
  function pwFilled(f) { return f.parts.some(function (p) { return p.n === 'wifi_password' && p.t !== 'missing'; }); }
  function previewHtml(f) { return f.parts.map(function (p) { var v = p.n === 'wifi_password' && p.t !== 'missing' && !(S && S.pwShow) ? '••••••••' : p.v; return p.t === 'text' ? esc(p.v) : '<span class="' + (p.t === 'app' ? 'TE_f' : p.t === 'typed' ? 'TE_t' : 'CI_hole') + '">' + esc(v) + '</span>'; }).join(''); }
  function pwBtnInner(f) { return pwFilled(f) ? '<button class="btn btn-secondary btn-sm" type="button" data-ta="pwshow" data-te-k="pwshow" aria-pressed="' + !!S.pwShow + '">' + ic('lock') + (S.pwShow ? 'Hide Wi-Fi password' : 'Show Wi-Fi password') + '</button>' : ''; }
  function pwBtnHtml(f) { return '<div class="TE_pwrow" data-te-r="pwrow"' + (pwFilled(f) ? '' : ' hidden') + '>' + pwBtnInner(f) + '</div>'; }
  // "All 9 details filled · 0 left · 1,480 of 4,000": each detail counted once however often the text uses it; the limit is the channel's.
  function limitOf() { var c = S && S.ctx && S.ctx.channel; return c === 'messenger' || c === 'guide' ? LIMIT.messenger : LIMIT.airbnb; }
  function sendCountText(f) {
    var all = f.names.filter(function (n, i, a) { return a.indexOf(n) === i; }).length, left = f.missing.length, size = comma(chars(f.text)) + ' of ' + comma(limitOf());
    return all ? (left ? (all - left) + ' of ' + all + ' details filled · ' + left + ' left · ' + size : 'All ' + all + ' details filled · 0 left · ' + size) : 'No details to fill · ' + size;
  }
  function countClass(f) { return 'X_note' + (f.missing.length ? '' : ' X_ok') + ' TE_cnt'; }
  // D-430: a Smart lock PIN goes out only after the deposit is in. S.dep = { state: checking | ok | no | unknown } for the guest of this screen, read once.
  function usesPin(f) { return f.names.indexOf('door_pin') >= 0; }
  function copyOff(f) { return f.missing.length > 0 || (usesPin(f) && !!S.dep && (S.dep.state === 'no' || S.dep.state === 'checking')); }
  function depHtml() {
    var d = S.dep ? S.dep.state : 'unknown';
    if (d === 'airbnb') return ''; // no P800 deposit applies to an Airbnb stay
    if (d === 'ok') return '<div class="X_note X_ok TE_dep" role="status">' + ic('check') + '<span>Deposit received. PIN can be sent.</span></div>';
    if (d === 'no') return '<div class="X_note X_warn TE_dep" role="status">' + ic('alert') + '<span>Deposit not received yet. PIN copy is off until it is.</span></div>';
    if (d === 'checking') return '<p class="help CI_help TE_dep" role="status">' + ic('info') + ' Checking the deposit…</p>';
    return '<p class="help CI_help TE_dep">' + ic('info') + ' Check the deposit before sending the PIN.</p>';
  }
  function leftText(f) { var n = f.missing.length; return !n ? '' : n === 1 ? 'Fill the empty box to copy.' : 'Fill the ' + n + ' empty boxes to copy.'; }
  function copyLabel(copied) { return ic('clip') + (copied ? 'Copied' : 'Copy'); }
  function btn(act, label, primary, off, extra) { return '<button class="btn ' + (primary ? 'btn-primary' : 'btn-secondary') + '" type="button" data-ta="' + act + '"' + (extra || '') + (off ? ' disabled aria-disabled="true"' : '') + '>' + label + '</button>'; }
  function errBox(text) { return '<div class="errbox" role="alert">' + ic('alert') + '<span>' + esc(text) + '</span></div>'; }

  // 3.4.70: how this template goes to guests (owner and admin). M_lib names the schedule key and the mode; the server holds the setting.
  function ML() { return typeof window !== 'undefined' && window.M_MSG ? window.M_MSG : null; }
  function modeOk() { return !!(S.canEdit && ML() && S.ms && S.ms.phase === 'ok'); }
  function sendingHtml(r) {
    var M = ML(); if (!S.canEdit || !M) return '';
    var k = M.keyFor(r);
    if (k.fixed) return '<p class="help CI_help">' + ic('lock') + ' ' + esc(M.WHY[k.why] || M.WHY.template_missing) + '</p>';
    return '<div class="Tm_mode"><button class="btn btn-secondary" type="button" data-ta="sending" data-id="' + esc(r.id) + '">' + ic('send') + 'Set sending</button></div>';
  }
  function openHtml(r) {
    var f = filled(r), vals = S.vals[r.id] || {}, h = '';
    if (f.boxes.length) h += '<div class="TE_fill">' + f.boxes.map(function (n) {
      var ph = n === 'outage_date' ? '12 December' : n === 'outage_times' ? '6:00 to 7:00 am' : '';
      return '<label class="help">' + esc(LABELS[n] || n || 'missing') + esc(HINTS[n] || '') + '<input class="TE_in" type="text" autocomplete="off"' + (n === 'door_pin' ? ' inputmode="numeric"' : '') + ' data-te="fill" data-n="' + esc(n) + '" data-te-k="fill:' + esc(n) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + ' value="' + esc(vals[n] || '') + '"></label>';
    }).join('') + '</div>';
    if (usesPin(f)) h += depHtml();
    h += '<p class="help CI_help">Check before you send. Green is filled by the app, blue is typed by you.</p>';
    h += '<div class="CI_full TE_prev" data-te-r="prev">' + previewHtml(f) + '</div>' + pwBtnHtml(f);
    h += '<p class="' + countClass(f) + '" data-te-r="ncount">' + esc(sendCountText(f)) + '</p>';
    h += '<p class="help CI_help" data-te-r="left"' + (f.missing.length ? '' : ' hidden') + '>' + esc(leftText(f)) + '</p>';
    if (S.editErr === r.id) h += '<div class="TE_msg">' + errBox('The editor could not open. Check your connection and try again.') + '</div>';
    h += sendingHtml(r);
    var copy = btn('copy', copyLabel(S.copied === r.id), true, copyOff(f), ' data-id="' + esc(r.id) + '"');
    if (!S.canEdit) return h + '<div class="TE_one">' + copy + '</div>';
    return h + '<div class="TE_two">' + btn('edit', ic('note') + (S.opening === r.id ? 'Opening…' : 'Edit'), false, !!S.opening, ' data-id="' + esc(r.id) + '"') + copy + '</div>';
  }
  function segHtml() { return S.canEdit ? seg('LC_seg TE_view', 'view', [['messages', 'Messages'], ['house', 'House details']], S.view, false) : ''; }
  function listHtml() {
    var h = segHtml();
    if (S.err) h += '<div class="X_note X_bad" role="alert"><p class="X_p">' + esc(S.err) + '</p><button type="button" class="btn btn-secondary btn-sm" data-ta="reload">Try again</button></div>';
    else if (!S.rows) h += '<div class="X_skel" aria-hidden="true"></div><div class="X_skel" aria-hidden="true"></div>';
    else if (!S.rows.length) h += '<p class="X_sub">No templates yet.</p>';
    else {
      var since = checkedSince(S.rows);
      if (S.ctx && S.ctx.first_name) h += '<p class="help CI_ctx">For ' + esc(S.ctx.first_name) + (S.ctx.checkin_date && S.ctx.checkout_date ? '. Their name and dates are filled in.</p>' : '. Their name is filled in.</p>');
      if (S.canEdit && ML() && S.ms && S.ms.phase === 'fail') h += '<p class="help" role="status">' + esc(S.ms.words) + '</p>';
      if (since) h += '<p class="X_note X_ok CI_okline">' + ic('check') + ' Matched Airbnb on ' + esc(shortDate(since)) + '</p>';
      S.rows.forEach(function (r) {
        var open = S.open === r.id, when = [scheduleText(r.airbnb_schedule), r.version > 1 ? 'Edited here' : ''].filter(Boolean).join(' · ');
        h += '<div class="CI_tpl CI_row"><button type="button" class="CI_tap" data-ta="toggle" data-id="' + esc(r.id) + '" data-te-k="row:' + esc(r.id) + '" aria-expanded="' + open + '"><span><span class="CI_tt">' + esc(r.title) + '</span>' + (when ? '<span class="CI_when">' + esc(when) + '</span>' : '') + (modeOk() ? '<span class="CI_when Tm_pill">' + esc('Direct bookings: ' + ML().modeFor(r, S.ms.settings).word.toLowerCase()) + '</span>' : '') + '</span>' + ic(open ? 'chevdown' : 'chev') + '</button>' +
          (open ? openHtml(r) : '') + '</div>';
      });
    }
    return h;
  }

  // ------------------------------------------------------------------------------------------------ House details (owner and admin)
  // The four values live in app_settings (never in these public files). S.hd = { phase, saved, cur, show, busy, status, err }; read with the staff session, held in memory only.
  var HD_KEYS = ['wifi_ssid', 'wifi_password', 'onground_name', 'onground_phone', 'letter_signature']; // letter_signature saves through its own call, set_letter_signature_v1
  var HD_ARG = { wifi_ssid: 'p_wifi_name', wifi_password: 'p_wifi_password', onground_name: 'p_onground_name', onground_phone: 'p_onground_phone' };
  var HD_FIELD = { wifi_ssid: 'Wi-Fi name', wifi_password: 'Wi-Fi password', onground_name: 'On-ground partner name', onground_phone: 'On-ground mobile number', letter_signature: 'Name on the letter' };
  var HD_SAVED = 'Saved. Every message now fills these.';
  function hdBlank() { return { wifi_ssid: '', wifi_password: '', onground_name: '', onground_phone: '', letter_signature: '' }; }
  function hdTrim(k) { return String(S.hd.cur[k] == null ? '' : S.hd.cur[k]).trim(); }
  function hdChanged(k) { return hdTrim(k) !== String(S.hd.saved[k] || '').trim(); }
  function hdDirty() { return !!(S && S.hd && S.hd.phase === 'ok' && HD_KEYS.some(hdChanged)); }
  // Why Save is off ('' = it may be sent). Same limits as set_house_details_v1.
  function hdProblem() {
    var lim = { wifi_ssid: 60, wifi_password: 64, onground_name: 60, onground_phone: 20, letter_signature: 40 };
    for (var i = 0; i < HD_KEYS.length; i++) {
      var k = HD_KEYS[i], v = hdTrim(k);
      if (!hdChanged(k)) continue;
      if (!v) return 'Add the ' + HD_FIELD[k].toLowerCase() + ', or press Undo.';
      if (k === 'wifi_password' && Array.from(v).length < 8) return 'The Wi-Fi password needs at least 8 characters.';
      if (Array.from(v).length > lim[k]) return 'The ' + HD_FIELD[k].toLowerCase() + ' is too long.';
      if (k === 'onground_phone' && !/^[0-9+][0-9 ().-]{5,19}$/.test(v)) return 'Check the mobile number: digits, spaces and + only.';
    }
    return '';
  }
  function hdField(k, type, extra) {
    return '<label class="help">' + esc(HD_FIELD[k]) + '<input class="TE_in" type="' + type + '" autocomplete="off" autocapitalize="off" spellcheck="false"' + (extra || '') + ' data-te="hd" data-n="' + k + '" data-te-k="hd:' + k + '" value="' + esc(S.hd.cur[k]) + '"' + (S.hd.busy ? ' readonly' : '') + '></label>';
  }
  function hdHead(icon, title, sub) { return '<div class="TE_hd"><span class="TE_ic">' + ic(icon) + '</span><span class="TE_ht"><b>' + esc(title) + '</b><span>' + esc(sub) + '</span></span></div>'; }
  function houseHtml() {
    var hd = S.hd, h = segHtml();
    if (hd.phase === 'loading') return h + '<div class="X_skel" aria-hidden="true"></div><div class="X_skel" aria-hidden="true"></div>';
    if (hd.phase === 'fail') return h + '<div class="X_note X_bad" role="alert"><p class="X_p">House details could not load. Check your connection and try again.</p>' + btn('hdreload', 'Try again', false, false, ' data-te-k="hdreload"') + '</div>';
    var hf = S.house, chips = ['Address', 'Map pin', 'Directions', 'Welcome Guide', 'Check-in ' + (hf.checkin_time || ''), 'Check-out ' + (hf.checkout_time || '')].map(function (c) { return '<span class="TE_chip">' + esc(String(c).trim()) + '</span>'; }).join('');
    h += '<div class="card glass A_card TE_card">' + hdHead('wifi', 'Wi-Fi', 'Fills the Wi-Fi lines in every message') + hdField('wifi_ssid', 'text') +
      '<label class="help">' + esc(HD_FIELD.wifi_password) + '<span class="TE_pw"><input class="TE_in" type="' + (hd.show ? 'text' : 'password') + '" autocomplete="new-password" autocapitalize="off" spellcheck="false" data-te="hd" data-n="wifi_password" data-te-k="hd:wifi_password" value="' + esc(hd.cur.wifi_password) + '"' + (hd.busy ? ' readonly' : '') + '>' +
      '<button class="btn btn-secondary" type="button" data-ta="hdshow" data-te-k="hdshow" aria-pressed="' + !!hd.show + '">' + (hd.show ? 'Hide' : 'Show') + '</button></span></label></div>';
    h += '<div class="card glass A_card TE_card">' + hdHead('users', 'On-ground partner', 'Fills the name and number guests call') + hdField('onground_name', 'text') + hdField('onground_phone', 'tel', ' inputmode="tel"') + '</div>';
    h += '<div class="card glass A_card TE_card">' + hdHead('note', 'Letter signature', 'Signs the letter guests read first') + hdField('letter_signature', 'text') + '</div>';
    h += '<div class="card glass A_card TE_card">' + hdHead('pin', 'Address and links', 'Same as the app and Cassy replies') + '<div class="TE_chips">' + chips + '</div></div>';
    var why = hdProblem(), dirty = hdDirty();
    h += '<p class="help CI_help" data-te-r="hdwhy"' + (why ? '' : ' hidden') + '>' + esc(why) + '</p>';
    h += '<div class="TE_two">' + btn('hdundo', ic('refresh') + 'Undo', false, hd.busy || !dirty, ' data-te-k="hdundo"') + btn('hdsave', ic('check') + (hd.busy ? 'Saving…' : 'Save details'), true, hd.busy || !dirty || !!why, ' data-te-k="hdsave"') + '</div>';
    if (hd.err) h += errBox(hd.err);
    else if (hd.status) h += '<div class="X_note X_ok" role="status">' + ic('check') + '<span>' + esc(hd.status) + '</span></div>';
    return h;
  }
  function syncHd() {
    var why = hdProblem(), dirty = hdDirty(), w = q('[data-te-r="hdwhy"]'), u = q('[data-ta="hdundo"]'), b = q('[data-ta="hdsave"]');
    if (w) { w.textContent = why; w.hidden = !why; }
    if (u) u.disabled = S.hd.busy || !dirty;
    if (b) b.disabled = S.hd.busy || !dirty || !!why;
  }
  function hdReset() { HD_KEYS.forEach(function (k) { S.hd.cur[k] = S.hd.saved[k]; }); S.hd.err = ''; S.hd.status = ''; }
  function houseFrom(hd) {
    if (hd.wifi_ssid) S.house.wifi_name = hd.wifi_ssid; else delete S.house.wifi_name;
    if (hd.wifi_password) S.house.wifi_password = hd.wifi_password; else delete S.house.wifi_password;
    if (hd.onground_phone) S.house.onground_contact = hd.onground_phone; else delete S.house.onground_contact;
  }
  function hdSave() {
    var ST = S, hd = ST.hd; if (!hd || hd.busy || !hdDirty() || hdProblem()) return Promise.resolve();
    var args = { p_property_id: ST.pid || null }, next = {}, sigNew = hdChanged('letter_signature'), rest = false;
    HD_KEYS.forEach(function (k) { next[k] = hdChanged(k) ? hdTrim(k) : hd.saved[k]; if (HD_ARG[k]) { args[HD_ARG[k]] = hdChanged(k) ? hdTrim(k) : null; rest = rest || hdChanged(k); } });
    var keep = function (keys) { hd.saved = Object.assign({}, hd.saved); keys.forEach(function (k) { hd.saved[k] = hd.cur[k] = next[k]; }); houseFrom(hd.saved); };
    var done = function (msg) { keep(HD_KEYS); hd.busy = false; hd.err = ''; hd.status = msg; ST.live = msg; S.focus = 'hdsave'; draw(); };
    if (ST.demo) { done('Demo: nothing was saved. ' + HD_SAVED); return Promise.resolve(); }
    hd.busy = true; hd.err = ''; hd.status = ''; ST.live = ''; draw();
    var send = function (name, a) { return ST.client ? callRpc(name, a) : Promise.resolve({ data: null, error: { message: 'offline' } }); };
    var good = function (r) { var d = !r.error && r.data && typeof r.data === 'object' ? r.data : null; return !!(d && d.ok === true && (d.outcome === 'saved' || d.outcome === 'unchanged')); };
    var here = function () { return S === ST && ST.hd === hd; };
    var fail = function (r) {
      var d = !r.error && r.data && typeof r.data === 'object' ? r.data : null;
      hd.busy = false; ST.live = '';
      if (d && d.outcome === 'denied') hd.err = 'Not saved: your account cannot change house details. Ask the owner.';
      else if (d && d.outcome === 'invalid_input') hd.err = 'Not saved: check the ' + String(HD_FIELD[d.field] || 'details').toLowerCase() + '.';
      else if (r.error && (r.error.code === '42501' || /denied/i.test(r.error.message || ''))) hd.err = 'Not saved: your account cannot change house details. Ask the owner.';
      else hd.err = 'No clear answer, so this may not be saved. Reload Templates and check before you try again. What you typed is still here.';
      draw();
    };
    return (rest ? send('set_house_details_v1', args) : Promise.resolve(null)).then(function (r) {
      if (!here()) return;
      if (r && !good(r)) { fail(r); return; }
      if (!sigNew) { done(HD_SAVED); return; }
      if (r) keep(Object.keys(HD_ARG)); // these are saved now, whatever the signature call answers
      return send('set_letter_signature_v1', { p_property_id: ST.pid || null, p_name: next.letter_signature }).then(function (q2) {
        if (!here()) return;
        if (good(q2)) { done(rest ? HD_SAVED : 'Saved. The guest guide now signs with this name.'); return; }
        fail(q2); if (rest) { hd.err = 'Wi-Fi and partner details are saved, but not the letter signature. ' + hd.err; draw(); }
      });
    });
  }
  function onHouseClick(a) {
    var hd = S.hd; if (!hd) return;
    if (a === 'hdshow') { hd.show = !hd.show; draw(); return; }
    if (a === 'hdundo') { if (!hd.busy) { hdReset(); S.focus = 'hdsave'; draw(); } return; }
    if (a === 'hdsave') return hdSave();
    if (a === 'hdreload') { loadHouse(); }
  }

  // ------------------------------------------------------------------------------------------------ the editor (owner and admin)
  // Counted as the server counts: trimmed of spaces and line breaks, one per character.
  function chars(s) { return Array.from(String(s || '').replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, '')).length; }
  function comma(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function fields(title, air, msg) { return { title: String(title || ''), a: air == null ? '' : String(air), mMode: msg == null ? 'same' : msg === '' ? 'none' : 'own', mText: msg == null ? '' : String(msg) }; }
  function sig(e) { return JSON.stringify([e.title, e.a, e.mMode, e.mMode === 'own' ? e.mText : '']); }
  function dirty() { return !!(S && S.edit && sig(S.edit) !== S.edit.orig); }
  // Why Save is off ('' = it may be sent). The server stores an empty "Own text" as "Not used", so it never leaves the phone.
  function saveProblem(e) {
    if (e.gone) return 'This template was removed, so it cannot be saved.';
    if (!e.title.trim()) return 'Add a name to save.';
    if (e.mMode === 'own' && !chars(e.mText)) return 'Write the Messenger text, or choose Same or Not used.';
    if (!chars(e.a) && e.mMode !== 'own') return 'Write the Airbnb message to save.';
    if (chars(e.a) > LIMIT.airbnb) return 'The Airbnb message is over ' + comma(LIMIT.airbnb) + '.';
    if (e.mMode === 'own' && chars(e.mText) > LIMIT.messenger) return 'The Messenger message is over ' + comma(LIMIT.messenger) + '.';
    return '';
  }
  function countText(e) { return comma(chars(e.tab === 'airbnb' ? e.a : e.mText)) + ' of ' + comma(LIMIT[e.tab]); }
  function detailOptions(tab) {
    return Object.keys(LABELS).filter(function (k) { return !(tab === 'airbnb' && k === 'booking_link'); }).map(function (k) { return [k, OPTION_LABELS[k] || LABELS[k]]; });
  }
  // 3.11.0: the app's one switch style (LC_seg in styles.css)
  function seg(cls, act, items, on, off) { return '<div class="' + cls + '" role="group">' + items.map(function (i) { return '<button type="button" data-ta="' + act + '" data-id="' + i[0] + '" data-te-k="' + act + ':' + i[0] + '" aria-pressed="' + (on === i[0]) + '"' + (off ? ' disabled aria-disabled="true"' : '') + '>' + i[1] + '</button>'; }).join('') + '</div>'; }
  function editHtml() {
    var e = S.edit, ro = e.busy ? ' readonly' : '', air = e.tab === 'airbnb', why = saveProblem(e);
    var h = '<div class="card glass A_card TE_card"><label class="help">Name<input class="TE_in" type="text" maxlength="80" data-te="title" data-te-k="title" value="' + esc(e.title) + '"' + ro + '></label>' +
      '<p class="help">Which version</p>' + seg('LC_seg', 'tab', [['airbnb', 'Airbnb'], ['messenger', 'Messenger']], e.tab, e.busy);
    if (!air) h += '<p class="help">Messenger uses</p>' + seg('LC_seg', 'mmode', [['same', 'Same'], ['own', 'Own text'], ['none', 'Not used']], e.mMode, e.busy);
    if (air || e.mMode === 'own') {
      // the parser drops the first line break after <textarea>, so one is always written: a message that starts with one keeps it
      h += '<label class="help">Message<textarea class="TE_in' + (air ? '' : ' TE_short') + '" spellcheck="true" data-te="body" data-te-k="body:' + e.tab + '"' + ro + '>\n' + esc(air ? e.a : e.mText) + '</textarea></label>' +
        '<p class="help TE_count" data-te-r="count">' + countText(e) + '</p>' +
        '<label class="help">Add a detail at the cursor<select class="TE_in" data-te="insert" data-te-k="insert"' + (e.busy ? ' disabled' : '') + '><option value="">Choose a detail…</option>' +
        detailOptions(e.tab).map(function (o) { return '<option value="' + o[0] + '">' + esc(o[1]) + '</option>'; }).join('') + '</select></label>';
    } else h += '<p class="help">' + (e.mMode === 'same' ? 'Messenger sends the same text as Airbnb.' : 'This template does not show for Messenger.') + '</p>';
    h += '<p class="help">' + ic('info') + ' Saving changes this app only. To change Airbnb, edit its quick reply too.</p>';
    if (e.err && e.ask === null) h += errBox(e.err); // one error box at a time
    h += '<p class="help" data-te-r="why"' + (why ? '' : ' hidden') + '>' + esc(why) + '</p>';
    if (e.ask !== null) h += errBox('Discard what you typed?') + '<div class="TE_two">' + btn('keep', 'Keep editing', false, false, ' data-te-k="keep"') + btn('discard', 'Discard', true, false) + '</div>';
    else if (e.conflict) h += '<div class="TE_two">' + btn('theirs', 'Load theirs', false, e.busy) + btn('mine', e.busy ? 'Saving…' : 'Save mine', true, e.busy || !!why) + '</div>';
    else h += '<div class="TE_two">' + btn('cancel', 'Cancel', false, e.busy, ' data-te-k="cancel"') + btn('save', ic('check') + (e.busy ? 'Saving…' : 'Save'), true, e.busy || !!why) + '</div>';
    return h + '</div>';
  }

  // A redraw keeps the field she is in: S.focus names the control to go to next, otherwise the focused one is found again with its caret.
  function draw() {
    if (!S || !S.el) return;
    var doc = typeof document !== 'undefined' ? document : null, now = doc && doc.activeElement, key = '', sel = null;
    if (now && now.getAttribute && S.el.contains && S.el.contains(now)) { key = now.getAttribute('data-te-k') || ''; if (typeof now.selectionStart === 'number') sel = [now.selectionStart, now.selectionEnd]; }
    S.el.innerHTML = '<div class="CI_root">' + (S.edit ? editHtml() : S.canEdit && S.view === 'house' ? houseHtml() : listHtml()) + '</div><div class="X_sr" role="status" aria-live="polite">' + esc(S.live || '') + '</div>';
    if (S.focus && (S.edit || S.rows)) { key = S.focus; sel = null; S.focus = ''; }
    var next = key ? q('[data-te-k="' + key.replace(/["\\]/g, '') + '"]') : null;
    if (next && next.focus) { next.focus(); if (sel && next.setSelectionRange) { try { next.setSelectionRange(sel[0], sel[1]); } catch (e) { /* not a text field */ } } }
  }
  function title(t) { if (S && S.setTitle) S.setTitle(t); }
  function toTop() { if (typeof window.scrollTo === 'function') window.scrollTo(0, 0); }

  // Both lists are read so both stored bodies are rebuilt exactly. Anything unsure (a failed list, the two disagreeing) opens nothing.
  function openEditor(id) {
    var ST = S; if (!ST.canEdit || ST.opening) return Promise.resolve();
    ST.opening = id; ST.editErr = ''; draw();
    var read = function (platform) {
      if (ST.demo) return Promise.resolve({ data: demoRows(), error: null });
      if (!ST.client) return Promise.resolve({ data: null, error: { message: 'offline' } });
      return callRpc('list_reply_templates_v1', { p_property_id: ST.pid || null, p_platform: platform });
    };
    return Promise.all([read('airbnb'), read('messenger')]).then(function (rs) {
      if (S !== ST) return;
      ST.opening = '';
      if (ST.open !== id) { draw(); return; } // she moved on while it loaded
      var pick = function (r) { return !r.error && isArr(r.data) ? r.data.filter(function (x) { return x && x.id === id; })[0] || null : undefined; };
      var a = pick(rs[0]), m = pick(rs[1]), meta = a || m;
      var okAir = a === null || (!!a && typeof a.body === 'string' && !!a.body);
      var okMsg = m === null || (!!m && (m.follows_airbnb === true ? !!a : m.follows_airbnb === false && typeof m.body === 'string' && !!m.body));
      var sound = okAir && okMsg && !!meta && typeof meta.title === 'string' && typeof meta.version === 'number' && (!a || !m || a.version === m.version);
      if (!sound) {
        if (a === null && m === null && rs[0].data.length + rs[1].data.length) { ST.open = ''; ST.rows = null; ST.live = 'That template was removed. The list is reloading.'; draw(); return load(); }
        ST.editErr = id; draw(); return;
      }
      var e = fields(meta.title, a ? a.body : null, !m ? '' : m.follows_airbnb ? null : m.body);
      e.id = id; e.version = meta.version; e.stage = meta.stage == null ? null : meta.stage; e.lang = meta.lang == null ? null : meta.lang; e.sort = meta.sort == null ? null : meta.sort;
      e.tab = a && !(ST.back && e.mMode === 'own' && ST.verb !== 'edit-air') ? 'airbnb' : 'messenger'; e.orig = sig(e); e.busy = false; e.err = ''; e.conflict = null; e.ask = null; e.caret = null; e.gone = false; e.stale = false;
      ST.edit = e; ST.live = ''; ST.focus = 'tab:' + e.tab; title('Edit template'); draw(); toTop(); // a button takes focus, so no keyboard jumps up
    });
  }
  // Back to the list. reload = the stored rows may have moved (saved, changed by someone else, or a save with no answer).
  function closeEditor(reload, stay) {
    var id = S.edit.id; S.edit = null; S.open = id; S.focus = 'row:' + id; title('Templates');
    if (S.back && !stay && S.navigate) { S.navigate(S.back); return Promise.resolve(); } // opened from Guest messages: back there
    if (reload) { S.rows = null; S.copied = ''; draw(); return load(); }
    draw(); return Promise.resolve();
  }
  function refusal(d) {
    if (d.outcome === 'secret_in_text') {
      if (d.kind === 'pin') return 'Not saved: this looks like a PIN. Use the detail “Door PIN” instead.';
      if (d.kind === 'wifi_password') return 'Not saved: this has the Wi-Fi password in it. Use the detail “Wi-Fi password” instead.';
      return 'Not saved: this looks like a phone or account number. Take it out. For the on-ground phone, use the detail “On-ground contact”.';
    }
    if (d.outcome === 'unknown_placeholder') return 'Not saved: {' + String(d.name || '') + '} is not a detail the app knows. Remove it, then use “Add a detail at the cursor”.';
    if (d.outcome === 'airbnb_forbidden_placeholder') return 'Not saved: the Airbnb message cannot have the booking link. Take it out of the Airbnb version.';
    if (d.outcome === 'invalid_input') return 'Not saved: check the name (up to 80) and the message length (Airbnb ' + comma(LIMIT.airbnb) + ', Messenger ' + comma(LIMIT.messenger) + ').';
    if (d.outcome === 'denied') return DENIED;
    return '';
  }
  function save() {
    var ST = S, e = ST.edit; if (!e || e.busy || saveProblem(e)) return Promise.resolve();
    var done = function () { ST.live = ST.demo ? 'Demo: nothing was saved' : 'Saved'; return closeEditor(true); };
    if (ST.demo) return done();
    e.busy = true; e.err = ''; e.conflict = null; draw();
    var args = { p_id: e.id, p_property_id: ST.pid || null, p_title: e.title, p_body_airbnb: chars(e.a) ? e.a : null, p_body_messenger: e.mMode === 'same' ? null : e.mMode === 'none' ? '' : e.mText,
      p_stage: e.stage, p_lang: e.lang, p_sort: e.sort, p_expected_version: e.version };
    var call = ST.client ? callRpc('save_reply_template_v1', args) : Promise.resolve({ data: null, error: { message: 'offline' } });
    return call.then(function (r) {
      if (S !== ST || ST.edit !== e) return;
      e.busy = false; ST.live = ''; // a stale "Copied" or "Saving..." never stays announced next to an error; done() sets "Saved"
      var d = !r.error && r.data && typeof r.data === 'object' ? r.data : null;
      if (!(d && d.ok === true && d.outcome === 'saved')) ST.live = ''; // 3.4.69 fix: a refusal or a failed save never leaves an old "Saved" in the status line
      if (d && d.ok === true && d.outcome === 'saved') return done();
      if (d && d.outcome === 'version_conflict' && d.current && typeof d.current.version === 'number') {
        e.stale = true;
        if (d.current.archived) { e.gone = true; e.err = 'This template was removed while you were editing. Your text is still in the box.'; }
        else { e.conflict = d.current; e.err = 'This template changed while you were editing. Your text is still in the box.'; }
      } else if (d && refusal(d)) e.err = refusal(d);
      else if (r.error && (r.error.code === '42501' || /denied/i.test(r.error.message || ''))) e.err = DENIED;
      else { e.stale = true; e.err = 'No clear answer, so this may not be saved. Reload Templates and check before you try again. Your text is still in the box.'; }
      draw();
    });
  }
  function onEditClick(a, id) {
    var e = S.edit;
    if (a === 'keep') { e.ask = null; S.focus = 'tab:' + e.tab; draw(); return; }
    if (a === 'discard') {
      var to = e.ask, nav = S.navigate;
      var done = closeEditor(e.stale, !!to);
      if (to && nav) nav(to);
      return done;
    }
    if (e.busy) return;
    if (a === 'tab') { e.tab = id === 'messenger' ? 'messenger' : 'airbnb'; e.caret = null; draw(); return; }
    if (a === 'mmode') {
      e.mMode = id === 'own' || id === 'none' ? id : 'same';
      if (e.mMode === 'own' && !e.mText) e.mText = e.a; // she starts from the Airbnb text, not from an empty box
      e.caret = null; draw(); return;
    }
    if (a === 'cancel') { if (dirty()) { e.ask = ''; S.focus = 'keep'; draw(); return; } return closeEditor(e.stale); }
    if (a === 'save') return save();
    if (a === 'mine' && e.conflict) { var c = e.conflict; e.version = c.version; e.stage = c.stage; e.lang = c.lang; e.sort = c.sort; return save(); }
    if (a === 'theirs' && e.conflict) {
      var t = e.conflict, f = fields(t.title, t.body_airbnb, t.body_messenger);
      e.title = f.title; e.a = f.a; e.mMode = f.mMode; e.mText = f.mText; e.version = t.version; e.stage = t.stage; e.lang = t.lang; e.sort = t.sort;
      e.orig = sig(e); e.conflict = null; e.err = ''; e.caret = null; S.live = 'Their version is loaded'; S.focus = 'tab:' + e.tab; draw();
    }
  }
  // The shell asks before it leaves this screen. false = stay: she is asked, and Discard then goes where she was heading.
  function canLeave(hash) {
    if (!S || !S.edit || !dirty()) return true;
    if (!S.edit.busy) { S.edit.ask = String(hash || ''); S.focus = 'keep'; } else S.live = 'Saving. Wait a moment, then try again.';
    draw();
    return false;
  }
  function onUnload(ev) { if (!dirty() && !hdDirty()) return; if (ev.preventDefault) ev.preventDefault(); ev.returnValue = ''; }

  // Typing changes the state and the few lines that follow from it; the field itself is never redrawn, so the keyboard stays.
  function syncEdit() {
    var e = S.edit, why = saveProblem(e), c = q('[data-te-r="count"]'), w = q('[data-te-r="why"]'), b = q('[data-ta="save"]') || q('[data-ta="mine"]');
    if (c) c.textContent = countText(e);
    if (w) { w.textContent = why; w.hidden = !why; }
    if (b) b.disabled = e.busy || !!why;
  }
  function syncOpen() {
    var r = byId(S.open); if (!r) return;
    var f = filled(r), p = q('[data-te-r="prev"]'), l = q('[data-te-r="left"]'), b = q('[data-ta="copy"]'), c = q('[data-te-r="ncount"]');
    if (p) p.innerHTML = previewHtml(f);
    var pr = q('[data-te-r="pwrow"]'); if (pr && !!pr.innerHTML !== pwFilled(f)) { pr.innerHTML = pwBtnInner(f); pr.hidden = !pwFilled(f); }
    if (c) { c.textContent = sendCountText(f); if (c.setAttribute) c.setAttribute('class', countClass(f)); }
    if (l) { l.textContent = leftText(f); l.hidden = !f.missing.length; }
    if (b) {
      b.disabled = copyOff(f); if (b.setAttribute) b.setAttribute('aria-disabled', String(copyOff(f)));
      if (S.copied === r.id) b.innerHTML = copyLabel(false);
    }
    if (S.copied === r.id) { S.copied = ''; S.live = ''; }
  }
  function keepCaret(t) {
    if (!S || !S.edit || !t || !t.getAttribute || t.getAttribute('data-te') !== 'body' || typeof t.selectionStart !== 'number') return;
    var k = t.getAttribute('data-te-k'); if (k && k !== 'body:' + S.edit.tab) return; // a box being redrawn away
    S.edit.caret = [t.selectionStart, t.selectionEnd];
  }
  function onInput(ev) {
    var t = ev && ev.target, k = t && t.getAttribute ? t.getAttribute('data-te') : null; if (!k || !S) return;
    if (k === 'hd') { if (S.hd && S.hd.phase === 'ok' && !S.hd.busy && !S.edit && S.view === 'house') { S.hd.cur[t.getAttribute('data-n')] = String(t.value); S.hd.status = ''; S.hd.err = ''; syncHd(); } return; }
    if (k === 'fill') { if (!S.edit && S.open) { (S.vals[S.open] = S.vals[S.open] || {})[t.getAttribute('data-n')] = String(t.value); syncOpen(); } return; }
    var e = S.edit; if (!e || e.busy) return;
    if (k === 'title') e.title = String(t.value);
    else if (k === 'body') { if (e.tab === 'airbnb') e.a = String(t.value); else e.mText = String(t.value); keepCaret(t); }
    else return;
    syncEdit();
  }
  function onChange(ev) {
    var t = ev && ev.target, e = S && S.edit; if (!e || e.busy || !t || !t.getAttribute || t.getAttribute('data-te') !== 'insert' || !t.value) return;
    var air = e.tab === 'airbnb', cur = air ? e.a : e.mText, at = e.caret || [cur.length, cur.length], add = '{' + t.value + '}';
    var text = cur.slice(0, at[0]) + add + cur.slice(at[1]), pos = at[0] + add.length;
    if (air) e.a = text; else e.mText = text;
    e.caret = [pos, pos]; t.value = '';
    var box = q('[data-te="body"]'); if (box) { box.value = text; if (box.focus) box.focus(); if (box.setSelectionRange) box.setSelectionRange(pos, pos); }
    syncEdit();
  }
  function onBlur(ev) { keepCaret(ev && ev.target); }

  // The mode pills: one read after the list is drawn. A failed read says so; it never shows a default.
  function loadModes() {
    var ST = S, M = ML(); if (!ST.canEdit || !M) return Promise.resolve();
    ST.ms = { phase: 'loading', settings: null, words: '' };
    return M.api({ client: ST.client, demo: ST.demo }).settings().then(function (r) {
      if (S !== ST) return; ST.ms = r.ok ? { phase: 'ok', settings: r.settings, words: '' } : { phase: 'fail', settings: null, words: r.words }; draw();
    });
  }
  function load() {
    var ST = S; ST.err = '';
    var finish = function (r) {
      if (S !== ST) return;
      var rows = r.data && !r.error ? cleanRows(r.data) : null;
      if (rows) { ST.rows = rows; ST.err = ''; } else ST.err = r.error && (r.error.code === '42501' || /denied/i.test(r.error.message || '')) ? 'Your account cannot open Templates. Ask the owner for access.' : 'Templates could not load. Check your connection and try again.';
      draw();
    };
    if (ST.demo) return Promise.resolve().then(function () { finish({ data: demoRows(), error: null }); });
    if (!ST.client) { finish({ data: null, error: { message: 'offline' } }); return Promise.resolve(); }
    var platform = ST.verb === 'open-messenger' || (ST.ctx && (ST.ctx.channel === 'messenger' || ST.ctx.channel === 'guide')) ? 'messenger' : 'airbnb';
    return callRpc('list_reply_templates_v1', { p_property_id: ST.pid || null, p_platform: platform }).then(finish);
  }
  function onClick(ev) {
    var t = ev && ev.target && ev.target.closest ? ev.target.closest('[data-ta]') : null; if (!t || !S) return;
    var a = t.getAttribute('data-ta'), id = t.getAttribute('data-id');
    if (S.edit) return onEditClick(a, id);
    if (a === 'view') { if (S.canEdit && (id === 'house' || id === 'messages') && S.view !== id) { S.view = id; S.pwShow = false; S.live = ''; S.focus = 'view:' + id; draw(); } return; }
    if (S.canEdit && S.view === 'house') return onHouseClick(a);
    if (a === 'reload') { S.rows = null; draw(); load(); return; }
    if (a === 'pwshow') { S.pwShow = !S.pwShow; S.focus = 'pwshow'; draw(); return; }
    if (a === 'toggle') { S.pwShow = false; delete S.vals[S.open]; S.open = S.open === id ? '' : id; S.editErr = ''; draw(); if (S.open) loadDeposit(byId(S.open)); return; }
    if (a === 'edit') { S.pwShow = false; return openEditor(id); }
    if (a === 'sending') { var sr = byId(id), sk = sr && ML() ? ML().keyFor(sr) : null; if (sk && sk.key && S.navigate) S.navigate('#messages/sending/' + encodeURIComponent(sk.key)); return; }
    if (a === 'copy') {
      var row = byId(id); if (!row) return;
      var f = filled(row); if (copyOff(f)) return; // an unfilled placeholder never reaches a guest, and no PIN goes out before the deposit
      var ST = S;
      copyNow(f.text).then(function () { if (S !== ST) return; S.copied = id; S.live = 'Copied'; logCopy(row); draw(); }, function () { if (S !== ST) return; S.live = 'Copy did not work on this phone. Open the template and press and hold the text.'; S.open = id; draw(); });
    }
  }
  // The house details are kept in app_settings, never in these public files. Read with the staff session, held in memory; no answer = the details stay boxes
  // (and House details says so). Wi-Fi name and password fill {wifi_name} and {wifi_password}; the phone alone fills {onground_contact}.
  function demoHouse() { return { wifi_ssid: 'Demo Wi-Fi', wifi_password: 'demo-password', onground_name: 'Ms. Demo', onground_phone: '0900 000 0000', letter_signature: 'Ms. Demo' }; }
  function loadHouse() {
    var ST = S, edit = ST.canEdit;
    if (edit) ST.hd = { phase: 'loading', saved: hdBlank(), cur: hdBlank(), show: false, busy: false, status: '', err: '' };
    var apply = function (vals, ok) {
      if (S !== ST) return;
      houseFrom(vals);
      if (edit) { ST.hd = { phase: ok ? 'ok' : 'fail', saved: vals, cur: Object.assign({}, vals), show: false, busy: false, status: '', err: '' }; }
      if (!ST.edit && (ST.open || (edit && ST.view === 'house'))) draw();
    };
    if (ST.demo) { apply(demoHouse(), true); return Promise.resolve(); }
    if (!ST.client || typeof ST.client.from !== 'function') { apply(hdBlank(), false); return Promise.resolve(); }
    var done = function (r) {
      var ok = !!r && !r.error && isArr(r.data), vals = hdBlank();
      if (ok) r.data.forEach(function (x) { if (x && HD_KEYS.indexOf(x.key) >= 0 && typeof x.value === 'string') vals[x.key] = x.value.trim(); });
      apply(vals, ok);
    };
    try { return Promise.resolve(ST.client.from('app_settings').select('key,value').in('key', HD_KEYS)).then(done, function () { apply(hdBlank(), false); }); } catch (e) { apply(hdBlank(), false); return Promise.resolve(); }
  }
  // D-430: only for a message that holds {door_pin}. A direct booking's deposit is read once through staff_booking_folio_v1 (owner and admin; the server decides);
  // no booking in the context, another role, or any failed read = "unknown" (a neutral line, Copy stays on); a read that says the deposit is not in = Copy off.
  function depTarget() {
    var c = S.ctx || {}, id = typeof c.booking_id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c.booking_id) ? c.booking_id : '';
    var uid = typeof c.stay === 'string' && /^(direct:|cascade-direct-)[0-9a-fA-F-]{36}$/.test(c.stay) ? c.stay : '';
    return id || uid ? { p_property_id: S.pid || null, p_booking_id: id || null, p_uid: id ? null : uid } : null;
  }
  function loadDeposit(row) {
    var ST = S; if (!ST || ST.dep || !row || !/\{door_pin\}/i.test(row.body)) return Promise.resolve();
    var args = depTarget();
    if (!args || !ST.canEdit || ST.demo || !ST.client) { ST.dep = { state: 'unknown' }; if (!ST.edit) draw(); return Promise.resolve(); }
    ST.dep = { state: 'checking' }; draw();
    return callRpc('staff_booking_folio_v1', args).then(function (r) {
      if (S !== ST) return;
      var d = !r.error && r.data && typeof r.data === 'object' ? r.data : null, dep = d && d.ok === true && d.kind !== 'airbnb' && d.deposit && typeof d.deposit === 'object' ? d.deposit : null;
      ST.dep = { state: d && d.ok === true && d.kind === 'airbnb' ? 'airbnb' : dep && dep.ok === true ? 'ok' : dep && dep.ok === false ? 'no' : 'unknown' };
      if (!ST.edit) draw();
    });
  }
  var EVENTS = [['click', onClick], ['input', onInput], ['change', onChange], ['focusout', onBlur]];
  function mount(el, o) {
    if (S) unmount(); o = o || {};
    var ctx = null; try { ctx = typeof window !== 'undefined' && window.T_TplCtx ? window.T_TplCtx : null; window.T_TplCtx = null; } catch (e) { ctx = null; } // handed over once by the Inbox, never kept
    S = { el: el, house: houseFacts(o.houseTimes), client: o.client || null, demo: !!o.demo, pid: o.propertyId || null, ctx: ctx, rows: null, err: '', open: '', copied: '', live: '', timers: [],
      canEdit: o.role === 'owner' || o.role === 'admin', navigate: o.navigate || null, setTitle: o.setTitle || null, vals: {}, edit: null, opening: '', editErr: '', focus: '', view: 'messages', hd: null, dep: null };
    EVENTS.forEach(function (p) { el.addEventListener(p[0], p[1]); });
    try { if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('beforeunload', onUnload); } catch (e) { /* none */ }
    draw(); loadHouse();
    // #templates/open|open-messenger|edit/<id>/<message key>: Guest messages sends one template here, and Back returns to that message
    var from = /^(open|open-messenger|edit|edit-air)\/([^\/]+)\/([^\/]+)$/.exec(o.sub || ''); if (from) { S.verb = from[1]; S.open = from[2]; S.back = '#messages/all/' + from[3]; }
    var lp = load().then(function () {
      if (!from || !S || !S.rows) return loadModes();
      if (/^edit/.test(S.verb)) return openEditor(S.open);
      var row = byId(S.open); if (row) loadDeposit(row);
      return loadModes();
    }); return lp;
  }
  function unmount() {
    var ST = S; if (!ST) return; S = null;
    ST.timers.forEach(function (t) { clearTimeout(t); });
    try { EVENTS.forEach(function (p) { ST.el.removeEventListener(p[0], p[1]); }); } catch (e) { /* gone with the screen */ }
    try { if (typeof window !== 'undefined' && window.removeEventListener) window.removeEventListener('beforeunload', onUnload); } catch (e) { /* none */ }
  }
  var api = { mount: mount, unmount: unmount, canLeave: canLeave, reset: function () { try { if (typeof window !== 'undefined') window.T_TplCtx = null; } catch (e) { /* none */ } },
    lib: { houseFacts: houseFacts, copy: copyNow, refusal: refusal, demoRows: demoRows, fillTemplate: fillTemplate, scheduleText: scheduleText, checkedSince: checkedSince, cleanRows: cleanRows }, _setCopy: function (f) { doCopy = f; }, _setClock: function (f) { clock = f; }, _state: function () { return S; } };
  if (typeof window !== 'undefined') window.T_Templates = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
