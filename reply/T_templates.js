/* Cascade Staff 3.4.66, lane L3: Templates (More -> Templates, every role except laundry; Honey's Inbox opens it with the guest's name and dates).
   Lists the reply templates through list_reply_templates_v1(p_property_id, p_platform) -> [{ id, title, body, stage, lang, sort, version, follows_airbnb,
   airbnb_key, airbnb_schedule, airbnb_checked_on }]. A row opens on tap; one Copy button copies the text. Read only: nothing here edits a template.
   Placeholders (owner answer, PLAN Revision 2 decision 7): {door_pin}, {wifi_name} and {wifi_password} are shown as highlighted holes and copied as
   [PIN], [Wi-Fi name], [Wi-Fi password]; she types them after pasting. A guest name and dates are filled when a guest is passed in. Every other
   placeholder that cannot be filled keeps Copy off and says what is missing. Nothing is stored; the only log is log_cassy_draft_v1 (channel, need, template key).
   mount(el, { client, demo, propertyId, navigate }) at #templates. Plain script, no build step. */
(function () {
  'use strict';
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var HOLES = { door_pin: '[PIN]', wifi_name: '[Wi-Fi name]', wifi_password: '[Wi-Fi password]' };
  var LABELS = { first_name: 'Guest name', checkin_date: 'Check-in date', checkout_date: 'Check-out date', nights: 'Nights', guests: 'Guests', checkin_time: 'Check-in time', checkout_time: 'Check-out time',
    total: 'Total', paid: 'Amount paid', balance: 'Balance', balance_line: 'Balance', deposit: 'Deposit', booking_link: 'Booking link', guide_link: 'Guide link', address: 'Address', maps_link: 'Maps link',
    onground_contact: 'On-ground contact', outage_date: 'Outage date', outage_times: 'Outage times' };
  // The house's own public facts, used only when a guest of the five is in front of her. Times come from the houseTimes the shell passes to every module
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
    if (times && typeof times.inLabel === 'string' && times.inLabel) h.checkin_time = times.inLabel;
    if (times && typeof times.outLabel === 'string' && times.outLabel) h.checkout_time = times.outLabel;
    return h;
  }
  var CHANNELS = ['messenger', 'guide', 'airbnb'], RPC_TIMEOUT_MS = 30000;
  var S = null, doCopy = null, clock = function () { return Date.now(); };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ic(n) { try { return typeof window !== 'undefined' && typeof window.ICON === 'function' ? window.ICON(n, 's16') : ''; } catch (e) { return ''; } }
  function isArr(a) { return Object.prototype.toString.call(a) === '[object Array]'; }
  function dayText(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? (+m[3]) + ' ' + MON[+m[2] - 1] + ' ' + m[1] : ''; }
  function shortDate(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? (+m[3]) + ' ' + MON[+m[2] - 1] : ''; }

  // The text of one template for this guest: parts for drawing and the exact text to copy. ctx = { first_name, checkin_date, checkout_date } or null.
  function fillTemplate(body, ctx, house) {
    var parts = [], holes = [], missing = [], text = '', re = /\{([A-Za-z0-9_]*)\}/g, last = 0, m;
    var fills = {};
    if (ctx) {
      if (ctx.first_name) fills.first_name = String(ctx.first_name);
      if (dayText(ctx.checkin_date)) fills.checkin_date = dayText(ctx.checkin_date);
      if (dayText(ctx.checkout_date)) fills.checkout_date = dayText(ctx.checkout_date);
      var hf = house || HOUSE_FALLBACK; Object.keys(hf).forEach(function (k) { fills[k] = hf[k]; });
    }
    body = String(body == null ? '' : body);
    var plain = function (s) { if (s) { parts.push({ t: 'text', v: s }); text += s; } };
    while ((m = re.exec(body))) {
      plain(body.slice(last, m.index)); last = m.index + m[0].length;
      var name = m[1].toLowerCase();
      if (HOLES[name]) { parts.push({ t: 'hole', v: HOLES[name] }); text += HOLES[name]; if (holes.indexOf(name) < 0) holes.push(name); }
      else if (Object.prototype.hasOwnProperty.call(fills, name)) { parts.push({ t: 'text', v: fills[name] }); text += fills[name]; }
      else { var lab = '[' + (LABELS[name] || name || 'missing') + ']'; parts.push({ t: 'missing', v: lab }); text += lab; if (missing.indexOf(name) < 0) missing.push(name); }
    }
    plain(body.slice(last));
    return { parts: parts, text: text, holes: holes, missing: missing, missingLabels: missing.map(function (n) { return LABELS[n] || n; }).filter(function (l, i, a) { return a.indexOf(l) === i; }) };
  }
  function scheduleText(s) {
    s = String(s || '').trim(); if (!s) return '';
    if (/^not scheduled/i.test(s)) return 'Send by hand';
    var m = /^scheduled:\s*(.+)$/i.exec(s); return m ? 'Airbnb sends it ' + m[1].charAt(0).toLowerCase() + m[1].slice(1) : s;
  }
  // "Unchanged since <date>": the oldest dated read of the Airbnb page across the rows (a stored hash plus a dated manual read). No date, no line.
  function checkedSince(rows) {
    var ds = (isArr(rows) ? rows : []).map(function (r) { return r && typeof r.airbnb_checked_on === 'string' && /^\d{4}-\d{2}-\d{2}/.test(r.airbnb_checked_on) ? r.airbnb_checked_on.slice(0, 10) : ''; }).filter(Boolean).sort();
    return ds.length ? ds[0] : '';
  }
  function cleanRows(rows) {
    return (isArr(rows) ? rows : []).filter(function (r) { return r && typeof r.id === 'string' && typeof r.title === 'string' && typeof r.body === 'string' && r.body; })
      .map(function (r) { return { id: r.id, title: r.title, body: r.body, airbnb_key: typeof r.airbnb_key === 'string' ? r.airbnb_key : '', airbnb_schedule: r.airbnb_schedule || '', airbnb_checked_on: r.airbnb_checked_on || null }; });
  }

  function demoRows() {
    return [
      { id: 'd1', title: '1. Booking confirmation', body: 'Welcome home to Cascade Hideaway, {first_name}! Check-in: {checkin_date} from {checkin_time}.', airbnb_key: 'booking_confirmation', airbnb_schedule: 'Scheduled: immediately after a guest books', airbnb_checked_on: '2026-11-30' },
      { id: 'd2', title: '2. Pre-Arrival Welcome', body: 'Hello {first_name}, your unit will be ready after {checkin_time} {checkin_date}. Guide: {guide_link}', airbnb_key: 'pre_arrival_welcome', airbnb_schedule: 'Not scheduled', airbnb_checked_on: '2026-11-30' },
      { id: 'd3', title: '3.1 Door Code Message', body: 'Hi {first_name}! Smart Lock PIN: {door_pin}\nWi-Fi: {wifi_name} · {wifi_password}', airbnb_key: 'door_code', airbnb_schedule: 'Not scheduled', airbnb_checked_on: '2026-11-30' },
      { id: 'd4', title: '4. Midstay Check', body: 'Good morning {first_name}! We hope you are settling in comfortably.', airbnb_key: 'midstay', airbnb_schedule: '', airbnb_checked_on: '2026-11-30' }];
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

  function draw() {
    if (!S || !S.el) return;
    var h = '<div class="CI_root">';
    if (S.err) h += '<div class="X_note X_bad" role="alert"><p class="X_p">' + esc(S.err) + '</p><button type="button" class="btn btn-secondary btn-sm" data-ta="reload">Try again</button></div>';
    else if (!S.rows) h += '<div class="X_skel" aria-hidden="true"></div><div class="X_skel" aria-hidden="true"></div>';
    else if (!S.rows.length) h += '<p class="X_sub">No templates yet.</p>';
    else {
      var since = checkedSince(S.rows);
      if (S.ctx && S.ctx.first_name) h += '<p class="help CI_ctx">For ' + esc(S.ctx.first_name) + (S.ctx.checkin_date && S.ctx.checkout_date ? '. Their name and dates are filled in.</p>' : '. Their name is filled in.</p>');
      if (since) h += '<p class="X_note X_ok CI_okline">' + ic('check') + ' Unchanged since ' + esc(shortDate(since)) + '</p>';
      S.rows.forEach(function (r) {
        var f = fillTemplate(r.body, S.ctx, S.house), open = S.open === r.id, blocked = f.missing.length > 0, copied = S.copied === r.id, when = scheduleText(r.airbnb_schedule);
        h += '<div class="CI_tpl CI_row"><button type="button" class="CI_tap" data-ta="toggle" data-id="' + esc(r.id) + '" aria-expanded="' + open + '"><span><span class="CI_tt">' + esc(r.title) + '</span>' + (when ? '<span class="CI_when">' + esc(when) + '</span>' : '') + '</span>' + ic(open ? 'chevdown' : 'chev') + '</button>' +
          '<button class="btn btn-secondary btn-sm" type="button" data-ta="copy" data-id="' + esc(r.id) + '"' + (blocked ? ' disabled aria-disabled="true"' : '') + '>' + ic('clip') + (copied ? 'Copied' : 'Copy') + '</button>';
        if (open) {
          h += '<div class="CI_full">' + f.parts.map(function (p) { return p.t === 'text' ? esc(p.v) : '<span class="CI_hole">' + esc(p.v) + '</span>'; }).join('') + '</div>';
          if (f.holes.length) h += '<p class="help CI_help">' + ic('lock') + ' Type the PIN and Wi-Fi details after pasting.</p>';
        }
        if (blocked) h += '<p class="help CI_help">Needs ' + esc(f.missingLabels.join(', ')) + (S.ctx ? '. Add it by hand, or ask the owner.' : '. Open a guest from your Inbox to fill the name and dates.') + '</p>';
        h += '</div>';
      });
    }
    S.el.innerHTML = h + '</div><div class="X_sr" role="status" aria-live="polite">' + esc(S.live || '') + '</div>';
  }
  function load() {
    var ST = S; ST.err = '';
    var finish = function (r) {
      if (S !== ST) return;
      var rows = r.data && !r.error ? cleanRows(r.data) : null;
      if (rows) { ST.rows = rows; ST.err = ''; } else ST.err = r.error && (r.error.code === '42501' || /denied/i.test(r.error.message || '')) ? 'Your account cannot open Templates. Ask Lloyd for access.' : 'Templates could not load. Check your connection and try again.';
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
    if (a === 'reload') { S.rows = null; draw(); load(); return; }
    if (a === 'toggle') { S.open = S.open === id ? '' : id; draw(); return; }
    if (a === 'copy') {
      var row = (S.rows || []).filter(function (r) { return r.id === id; })[0]; if (!row) return;
      var f = fillTemplate(row.body, S.ctx, S.house); if (f.missing.length) return; // an unfilled placeholder never reaches a guest
      var ST = S;
      copyNow(f.text).then(function () { if (S !== ST) return; S.copied = id; S.live = 'Copied'; logCopy(row); draw(); }, function () { if (S !== ST) return; S.live = 'Copy did not work on this phone. Open the template and press and hold the text.'; S.open = id; draw(); });
    }
  }
  function mount(el, o) {
    if (S) unmount(); o = o || {};
    var ctx = null; try { ctx = typeof window !== 'undefined' && window.T_TplCtx ? window.T_TplCtx : null; window.T_TplCtx = null; } catch (e) { ctx = null; } // handed over once by the Inbox, never kept
    S = { el: el, house: houseFacts(o.houseTimes), client: o.client || null, demo: !!o.demo, pid: o.propertyId || null, ctx: ctx, rows: null, err: '', open: '', copied: '', live: '', timers: [] };
    el.addEventListener('click', onClick); draw();
    return load();
  }
  function unmount() {
    var ST = S; if (!ST) return; S = null;
    ST.timers.forEach(function (t) { clearTimeout(t); });
    try { ST.el.removeEventListener('click', onClick); } catch (e) { /* gone with the screen */ }
  }
  var api = { mount: mount, unmount: unmount, reset: function () { try { if (typeof window !== 'undefined') window.T_TplCtx = null; } catch (e) { /* none */ } },
    lib: { fillTemplate: fillTemplate, scheduleText: scheduleText, checkedSince: checkedSince, cleanRows: cleanRows, HOLES: HOLES }, _setCopy: function (f) { doCopy = f; }, _setClock: function (f) { clock = f; }, _state: function () { return S; } };
  if (typeof window !== 'undefined') window.T_Templates = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
