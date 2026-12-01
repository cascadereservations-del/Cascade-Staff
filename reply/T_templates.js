/* Cascade Staff 3.4.69: Templates (More -> Templates, every role except laundry; Honey's Inbox opens it with the guest's name and dates).
   Lists the reply templates through list_reply_templates_v1(p_property_id, p_platform) -> [{ id, title, body, stage, lang, sort, version, follows_airbnb,
   airbnb_key, airbnb_schedule, airbnb_checked_on }]. A row opens on tap. Owner and admin also get Edit (save_reply_template_v1; the server is the gate).
   Placeholders (owner answer, PLAN Revision 2 decision 7): {door_pin}, {wifi_name} and {wifi_password} are shown as highlighted holes and copied as
   [PIN], [Wi-Fi name], [Wi-Fi password]; she types them after pasting. The house facts, the booking link and the on-ground contact (app_settings
   onground_phone) are filled by themselves; the guest's name and dates only when a guest is passed in. Every other detail gets a box in the open row, and
   Copy stays off until each box is filled. What is typed lives in memory only; the only log is log_cassy_draft_v1 (channel, need, template key).
   mount(el, { client, demo, role, propertyId, houseTimes, navigate, setTitle }) at #templates. Plain script, no build step. */
(function () {
  'use strict';
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var HOLES = { door_pin: '[PIN]', wifi_name: '[Wi-Fi name]', wifi_password: '[Wi-Fi password]' };
  var LABELS = { first_name: 'Guest name', checkin_date: 'Check-in date', checkout_date: 'Check-out date', nights: 'Nights', guests: 'Guests', checkin_time: 'Check-in time', checkout_time: 'Check-out time',
    total: 'Total', paid: 'Amount paid', balance: 'Balance', balance_line: 'Balance', deposit: 'Deposit', booking_link: 'Booking link', guide_link: 'Guide link', address: 'Address', maps_link: 'Maps link',
    onground_contact: 'On-ground contact', outage_date: 'Outage date', outage_times: 'Outage times' };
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
  function fillTemplate(body, ctx, house, typed) {
    var parts = [], holes = [], missing = [], boxes = [], text = '', re = /\{([A-Za-z0-9_]*)\}/g, last = 0, m;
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
      if (HOLES[name]) { parts.push({ t: 'hole', v: HOLES[name] }); text += HOLES[name]; if (holes.indexOf(name) < 0) holes.push(name); continue; }
      var mine = has(typed, name) ? String(typed[name]).trim() : '';
      if ((has(typed, name) || !has(fills, name)) && boxes.indexOf(name) < 0) boxes.push(name);
      if (mine || has(fills, name)) { var v = mine || fills[name]; parts.push({ t: 'text', v: v }); text += v; }
      else { var lab = '[' + (LABELS[name] || name || 'missing') + ']'; parts.push({ t: 'missing', v: lab }); text += lab; if (missing.indexOf(name) < 0) missing.push(name); }
    }
    plain(body.slice(last));
    return { parts: parts, text: text, holes: holes, missing: missing, boxes: boxes, missingLabels: missing.map(function (n) { return LABELS[n] || n; }).filter(function (l, i, a) { return a.indexOf(l) === i; }) };
  }
  function scheduleText(s) {
    s = String(s || '').trim(); if (!s) return '';
    if (/^not scheduled/i.test(s)) return 'Send by hand';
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
  function previewHtml(f) { return f.parts.map(function (p) { return p.t === 'text' ? esc(p.v) : '<span class="CI_hole">' + esc(p.v) + '</span>'; }).join(''); }
  function leftText(f) { var n = f.missing.length; return !n ? '' : n === 1 ? 'Fill the empty box to copy.' : 'Fill the ' + n + ' empty boxes to copy.'; }
  function copyLabel(copied) { return ic('clip') + (copied ? 'Copied' : 'Copy'); }
  function btn(act, label, primary, off, extra) { return '<button class="btn ' + (primary ? 'btn-primary' : 'btn-secondary') + '" type="button" data-ta="' + act + '"' + (extra || '') + (off ? ' disabled aria-disabled="true"' : '') + '>' + label + '</button>'; }
  function errBox(text) { return '<div class="errbox" role="alert">' + ic('alert') + '<span>' + esc(text) + '</span></div>'; }

  // 3.4.70: how this template goes to guests (owner and admin). M_lib names the schedule key and draws the pill; the server holds the setting.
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
      var ph = n === 'outage_date' ? '12 December' : n === 'outage_times' ? '6:00 AM – 7:00 AM' : '';
      return '<label class="help">' + esc(LABELS[n] || n || 'missing') + '<input class="TE_in" type="text" autocomplete="off" data-te="fill" data-n="' + esc(n) + '" data-te-k="fill:' + esc(n) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + ' value="' + esc(vals[n] || '') + '"></label>';
    }).join('') + '</div>';
    h += '<div class="CI_full TE_prev" data-te-r="prev">' + previewHtml(f) + '</div>';
    if (f.holes.length) h += '<p class="help CI_help">' + ic('lock') + ' Type the PIN and Wi-Fi details after pasting.</p>';
    h += '<p class="help CI_help" data-te-r="left"' + (f.missing.length ? '' : ' hidden') + '>' + esc(leftText(f)) + '</p>';
    if (S.editErr === r.id) h += '<div class="TE_msg">' + errBox('The editor could not open. Check your connection and try again.') + '</div>';
    h += sendingHtml(r);
    var copy = btn('copy', copyLabel(S.copied === r.id), true, f.missing.length > 0, ' data-id="' + esc(r.id) + '"');
    if (!S.canEdit) return h + '<div class="TE_one">' + copy + '</div>';
    return h + '<div class="TE_two">' + btn('edit', ic('note') + (S.opening === r.id ? 'Opening…' : 'Edit'), false, !!S.opening, ' data-id="' + esc(r.id) + '"') + copy + '</div>';
  }
  function listHtml() {
    var h = '';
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
        h += '<div class="CI_tpl CI_row"><button type="button" class="CI_tap" data-ta="toggle" data-id="' + esc(r.id) + '" data-te-k="row:' + esc(r.id) + '" aria-expanded="' + open + '"><span><span class="CI_tt">' + esc(r.title) + '</span>' + (when ? '<span class="CI_when">' + esc(when) + '</span>' : '') + (modeOk() ? '<span class="CI_when Tm_pill">' + ML().pillFor(r, S.ms.settings) + '</span>' : '') + '</span>' + ic(open ? 'chevdown' : 'chev') + '</button>' +
          (open ? openHtml(r) : '') + '</div>';
      });
    }
    return h;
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
    return Object.keys(LABELS).filter(function (k) { return !(tab === 'airbnb' && k === 'booking_link'); }).map(function (k) { return [k, k === 'balance_line' ? 'Balance line' : LABELS[k]]; })
      .concat([['door_pin', 'Door PIN (typed after pasting)'], ['wifi_name', 'Wi-Fi name (typed after pasting)'], ['wifi_password', 'Wi-Fi password (typed after pasting)']]);
  }
  function seg(cls, act, items, on, off) { return '<div class="' + cls + '">' + items.map(function (i) { return btn(act, i[1], false, off, ' data-id="' + i[0] + '" data-te-k="' + act + ':' + i[0] + '" aria-pressed="' + (on === i[0]) + '"'); }).join('') + '</div>'; }
  function editHtml() {
    var e = S.edit, ro = e.busy ? ' readonly' : '', air = e.tab === 'airbnb', why = saveProblem(e);
    var h = '<div class="card glass A_card TE_card"><label class="help">Name<input class="TE_in" type="text" maxlength="80" data-te="title" data-te-k="title" value="' + esc(e.title) + '"' + ro + '></label>' +
      '<p class="help">Which version</p>' + seg('seg', 'tab', [['airbnb', 'Airbnb'], ['messenger', 'Messenger']], e.tab, e.busy);
    if (!air) h += '<p class="help">Messenger uses</p>' + seg('TE_three', 'mmode', [['same', 'Same'], ['own', 'Own text'], ['none', 'Not used']], e.mMode, e.busy);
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
    S.el.innerHTML = '<div class="CI_root">' + (S.edit ? editHtml() : listHtml()) + '</div><div class="X_sr" role="status" aria-live="polite">' + esc(S.live || '') + '</div>';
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
      e.tab = a ? 'airbnb' : 'messenger'; e.orig = sig(e); e.busy = false; e.err = ''; e.conflict = null; e.ask = null; e.caret = null; e.gone = false; e.stale = false;
      ST.edit = e; ST.live = ''; ST.focus = 'tab:' + e.tab; title('Edit template'); draw(); toTop(); // a button takes focus, so no keyboard jumps up
    });
  }
  // Back to the list. reload = the stored rows may have moved (saved, changed by someone else, or a save with no answer).
  function closeEditor(reload) {
    var id = S.edit.id; S.edit = null; S.open = id; S.focus = 'row:' + id; title('Templates');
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
      var done = closeEditor(e.stale);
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
  function onUnload(ev) { if (!dirty()) return; if (ev.preventDefault) ev.preventDefault(); ev.returnValue = ''; }

  // Typing changes the state and the few lines that follow from it; the field itself is never redrawn, so the keyboard stays.
  function syncEdit() {
    var e = S.edit, why = saveProblem(e), c = q('[data-te-r="count"]'), w = q('[data-te-r="why"]'), b = q('[data-ta="save"]') || q('[data-ta="mine"]');
    if (c) c.textContent = countText(e);
    if (w) { w.textContent = why; w.hidden = !why; }
    if (b) b.disabled = e.busy || !!why;
  }
  function syncOpen() {
    var r = byId(S.open); if (!r) return;
    var f = filled(r), p = q('[data-te-r="prev"]'), l = q('[data-te-r="left"]'), b = q('[data-ta="copy"]');
    if (p) p.innerHTML = previewHtml(f);
    if (l) { l.textContent = leftText(f); l.hidden = !f.missing.length; }
    if (b) {
      b.disabled = f.missing.length > 0; if (b.setAttribute) b.setAttribute('aria-disabled', String(f.missing.length > 0));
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
    var platform = ST.ctx && (ST.ctx.channel === 'messenger' || ST.ctx.channel === 'guide') ? 'messenger' : 'airbnb';
    return callRpc('list_reply_templates_v1', { p_property_id: ST.pid || null, p_platform: platform }).then(finish);
  }
  function onClick(ev) {
    var t = ev && ev.target && ev.target.closest ? ev.target.closest('[data-ta]') : null; if (!t || !S) return;
    var a = t.getAttribute('data-ta'), id = t.getAttribute('data-id');
    if (S.edit) return onEditClick(a, id);
    if (a === 'reload') { S.rows = null; draw(); load(); return; }
    if (a === 'toggle') { delete S.vals[S.open]; S.open = S.open === id ? '' : id; S.editErr = ''; draw(); return; }
    if (a === 'edit') return openEditor(id);
    if (a === 'sending') { var sr = byId(id), sk = sr && ML() ? ML().keyFor(sr) : null; if (sk && sk.key && S.navigate) S.navigate('#messages/sending/' + encodeURIComponent(sk.key)); return; }
    if (a === 'copy') {
      var row = byId(id); if (!row) return;
      var f = filled(row); if (f.missing.length) return; // an unfilled placeholder never reaches a guest
      var ST = S;
      copyNow(f.text).then(function () { if (S !== ST) return; S.copied = id; S.live = 'Copied'; logCopy(row); draw(); }, function () { if (S !== ST) return; S.live = 'Copy did not work on this phone. Open the template and press and hold the text.'; S.open = id; draw(); });
    }
  }
  // The on-ground phone is kept in app_settings, never in these public files. Read with the staff session, held in memory; no answer = it stays a box.
  function loadOnground() {
    var ST = S; if (ST.demo || !ST.client || typeof ST.client.from !== 'function') return;
    var done = function (r) {
      if (S !== ST) return;
      var hit = r && !r.error && isArr(r.data) ? r.data.filter(function (x) { return x && x.key === 'onground_phone'; })[0] : null;
      var v = hit && typeof hit.value === 'string' ? hit.value.trim() : '';
      if (!v) return;
      ST.house.onground_contact = v; if (!ST.edit && ST.open) draw();
    };
    try { Promise.resolve(ST.client.from('app_settings').select('key,value').in('key', ['onground_phone'])).then(done, function () {}); } catch (e) { /* it stays a box */ }
  }
  var EVENTS = [['click', onClick], ['input', onInput], ['change', onChange], ['focusout', onBlur]];
  function mount(el, o) {
    if (S) unmount(); o = o || {};
    var ctx = null; try { ctx = typeof window !== 'undefined' && window.T_TplCtx ? window.T_TplCtx : null; window.T_TplCtx = null; } catch (e) { ctx = null; } // handed over once by the Inbox, never kept
    S = { el: el, house: houseFacts(o.houseTimes), client: o.client || null, demo: !!o.demo, pid: o.propertyId || null, ctx: ctx, rows: null, err: '', open: '', copied: '', live: '', timers: [],
      canEdit: o.role === 'owner' || o.role === 'admin', navigate: o.navigate || null, setTitle: o.setTitle || null, vals: {}, edit: null, opening: '', editErr: '', focus: '' };
    EVENTS.forEach(function (p) { el.addEventListener(p[0], p[1]); });
    try { if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('beforeunload', onUnload); } catch (e) { /* none */ }
    draw(); loadOnground();
    var lp = load().then(function () { return loadModes(); }); return lp;
  }
  function unmount() {
    var ST = S; if (!ST) return; S = null;
    ST.timers.forEach(function (t) { clearTimeout(t); });
    try { EVENTS.forEach(function (p) { ST.el.removeEventListener(p[0], p[1]); }); } catch (e) { /* gone with the screen */ }
    try { if (typeof window !== 'undefined' && window.removeEventListener) window.removeEventListener('beforeunload', onUnload); } catch (e) { /* none */ }
  }
  var api = { mount: mount, unmount: unmount, canLeave: canLeave, reset: function () { try { if (typeof window !== 'undefined') window.T_TplCtx = null; } catch (e) { /* none */ } },
    lib: { fillTemplate: fillTemplate, scheduleText: scheduleText, checkedSince: checkedSince, cleanRows: cleanRows, HOLES: HOLES }, _setCopy: function (f) { doCopy = f; }, _setClock: function (f) { clock = f; }, _state: function () { return S; } };
  if (typeof window !== 'undefined') window.T_Templates = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
