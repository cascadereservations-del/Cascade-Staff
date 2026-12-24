/* Cascade Staff 3.4.80 (D-463 D): Analytics (#analytics), owner and admin only, read only (global AN_Analytics). Two tabs, each loaded the first time it opens:
   "Guest guide" (staff_guide_usage_v1, staff_guide_guests_v1: moved here from Manage > KPIs; staff_app_facts_v1 for sign-ins and when counting began) and "Booking site" (staff_site_funnel_v1).
   A missing function says "not available yet" on its own tab and never raises a toast. Every figure is the server's; this trims, labels and formats. */
(function () {
  'use strict';
  var DAYS = 30, SHOW = 10, S = null, gone = { gg: false, site: false, ggg: false, facts: false }; // gone: the server is known to lack the function (probed once per page session; Try again probes again)
  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i; // a guide thread id the inbox can open (#inbox/guide:<uuid>)
  var NOT_ROLE = 'Not available for your role', MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var FUNNEL = [['verify_start', 'Entered a name or code'], ['verify_ok', 'Matched a booking'], ['checklist_done', 'Finished the checklist']]; // the real ordered steps; bars are shares of the first
  var SIDE = [['browse_guest', 'Entered without a match'], ['message_sent', 'Sent a message']];
  var TAPS = { wifi_copy: 'Copied the wifi password', map_open: 'Opened a map', checklist_item: 'Ticked a checklist item', guide_open: 'Opened the guide', search_empty: 'Searched and found nothing' };
  // The nine real step events of the booking site (staff_site_funnel_v1, in this order). page_view is the page-view count, never a step.
  var STEP_ORDER = ['hero_check_dates', 'date_range_selected', 'guest_details_started', 'guest_details_valid', 'payment_method_viewed', 'receipt_selected', 'reservation_submit', 'reservation_success'];
  var STEPS = { hero_check_dates: 'Checked dates on the home page', date_range_selected: 'Chose dates', guest_details_started: 'Started the guest details', guest_details_valid: 'Finished the guest details', payment_method_viewed: 'Saw payment choices', receipt_selected: 'Added a receipt', reservation_submit: 'Sent a reservation', reservation_success: 'Reservation completed' };
  var clockFn = function () { return Date.now(); }; // counting-began rule and the per-day graph read it (tests set it)

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ic(n) { try { return window.ICON ? window.ICON(n, 's16') : ''; } catch (e) { return ''; } }
  function isMgr(role) { return role === 'owner' || role === 'admin'; }
  function int(v) { var n = Number(v); return isFinite(n) && n > 0 ? Math.floor(n) : 0; }
  function num(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function list(v) { return Array.isArray(v) ? v.filter(function (x) { return x && typeof x === 'object'; }) : []; }
  function label(s) { var t = String(s == null ? '' : s).replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim(); return t ? t.charAt(0).toUpperCase() + t.slice(1) : 'Other'; }
  function tapLabel(slug) { return Object.prototype.hasOwnProperty.call(TAPS, slug) ? TAPS[slug] : label(slug); }
  function stepLabel(ev) { return Object.prototype.hasOwnProperty.call(STEPS, ev) ? STEPS[ev] : label(ev); }
  function secs(v) { var n = Math.round(Number(v)); if (!isFinite(n) || n <= 0) return '0 s'; if (n < 60) return n + ' s'; var m = Math.floor(n / 60), s = n % 60; return m + ' min' + (s ? ' ' + s + ' s' : ''); }
  function top(rows, key, n) { return rows.map(function (r, i) { return { r: r, i: i }; }).sort(function (a, b) { return b.r[key] !== a.r[key] ? b.r[key] - a.r[key] : a.i - b.i; }).slice(0, n).map(function (x) { return x.r; }); }
  function manilaDay(ts) { var ms = typeof ts === 'number' ? ts : Date.parse(ts); return isFinite(ms) ? new Date(ms + 8 * 3600000).toISOString().slice(0, 10) : ''; } // Asia/Manila is UTC+8 with no daylight saving
  function fmtDay(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? +m[3] + ' ' + MON[+m[2] - 1] : ''; }
  function fmtDates(ci, co) { var re = /^\d{4}-\d{2}-\d{2}$/, a = re.test(String(ci || '')) ? String(ci) : '', b = re.test(String(co || '')) ? String(co) : ''; if (!a) return b ? fmtDay(b) : ''; if (!b || b === a) return fmtDay(a); return a.slice(0, 7) === b.slice(0, 7) ? String(+a.slice(8, 10)) + '\u2013' + fmtDay(b) : fmtDay(a) + ' \u2013 ' + fmtDay(b); }
  // A1.4: guide events are deleted after 30 days, so a start date is only true while it is under 28 days old.
  function windowWords(firstIso) {
    var ms = firstIso ? Date.parse(firstIso) : NaN; if (!isFinite(ms)) return 'Not measured yet';
    return clockFn() - ms < 28 * 86400000 ? 'Counting began ' + fmtDay(manilaDay(ms)) : 'Last ' + DAYS + ' days';
  }
  function dense(byDay, days) { // one number per Manila day ending today; 0 for a quiet day, so a quiet week reads as quiet
    var map = {}; list(byDay).forEach(function (r) { var k = String(r.day || '').slice(0, 10); if (/^\d{4}-\d{2}-\d{2}$/.test(k)) map[k] = (map[k] || 0) + int(r.events); });
    var out = [], base = Date.parse(manilaDay(clockFn()) + 'T00:00:00Z'), i; for (i = days - 1; i >= 0; i--) out.push(map[new Date(base - i * 86400000).toISOString().slice(0, 10)] || 0);
    return out;
  }
  function spark(vals) {
    var max = Math.max.apply(null, vals), n = vals.length, pts = vals.map(function (v, i) { return (n > 1 ? Math.round(i / (n - 1) * 300) : 0) + ',' + (max ? Math.round(38 - v / max * 36) : 38); }).join(' ');
    return '<svg class="AN_spark" viewBox="0 0 300 40" preserveAspectRatio="none" aria-hidden="true" focusable="false"><polyline points="' + pts + '" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>';
  }
  function isMissing(e) { var c = String(e && (e.code || (e.error && e.error.code)) || ''), m = String((e && (e.message || (e.error && e.error.message))) || e || ''); return c === 'PGRST202' || c === '42883' || c === '42P01' || c === 'PGRST205' || !!(e && e.status === 404) || /could not find the function|does not exist|schema cache/i.test(m); }

  // ---- models: the guide figures (staff_guide_usage_v1) and the site funnel (staff_site_funnel_v1) ----
  function ggModel(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    var f = raw.funnel && typeof raw.funnel === 'object' ? raw.funnel : {};
    var m = { perDay: dense(raw.by_day, DAYS), devices: int(raw.devices), verified: int(raw.verified_stays), opens: int(raw.opens),
      sections: top(list(raw.sections).map(function (s) { return { label: label(s.section), views: int(s.views), avg: secs(s.avg_seconds) }; }), 'views', 5),
      taps: top(list(raw.top_taps).map(function (t) { var tg = String(t.target == null ? '' : t.target), lb = tg ? tapLabel(tg) : '', wh = t.section ? label(t.section) : ''; return { target: tg, label: lb, where: wh && lb.toLowerCase().indexOf(wh.toLowerCase()) < 0 ? wh : '', taps: int(t.taps) }; }).filter(function (t) { return t.target; }), 'taps', 5),
      funnel: FUNNEL.map(function (p) { return { key: p[0], label: p[1], n: int(f[p[0]]) }; }), side: SIDE.map(function (p) { return { key: p[0], label: p[1], n: int(f[p[0]]) }; }),
      searches: top(list(raw.searches_without_result).map(function (s) { return { target: String(s.target == null ? '' : s.target), n: int(s.n) }; }).filter(function (s) { return s.target; }), 'n', 5) };
    m.empty = !m.devices && !m.opens && !m.verified;
    return m;
  }
  // staff_app_facts_v1.guide: sign-ins (guide_sessions rows) in 30 days, how many were outside any stay, and the first event. null when the facts did not load.
  function factsModel(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.ok === false) return null;
    var g = raw.guide && typeof raw.guide === 'object' ? raw.guide : null; if (!g) return null;
    return { first: g.first_event_at || '', signIns: int(g.sign_ins_30d), outside: int(g.sign_ins_outside_stay_30d) };
  }
  function guestsModel(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    var gs = list(raw.guests).map(function (g) {
      var ms = g.first_seen ? Date.parse(g.first_seen) : NaN, lb = String(g.guest_label == null ? '' : g.guest_label).replace(/\s+/g, ' ').trim();
      return { id: g.thread_id == null ? '' : String(g.thread_id), label: lb || 'Guest', dates: fmtDates(g.checkin_date, g.checkout_date), first: isFinite(ms) ? fmtDay(manilaDay(ms)) : '', opens: int(g.opens), checklist: g.checklist_done === true, messaged: g.messaged === true };
    });
    var m = { guests: gs, total: Math.max(int(raw.total), gs.length), single: raw.single_property === true }; m.empty = m.single || !gs.length; if (m.empty) m.total = 0;
    return m;
  }
  function siteModel(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.ok === false) return null;
    var c = raw.contact && typeof raw.contact === 'object' ? raw.contact : {}, ms = raw.first_event_at ? Date.parse(raw.first_event_at) : NaN;
    var steps = list(raw.steps).map(function (s) { return { label: stepLabel(String(s.event || '')), key: String(s.event || ''), sessions: int(s.sessions) }; }).filter(function (s) { return s.key && s.key !== 'page_view'; })
      .map(function (s, i) { return { s: s, i: i, o: STEP_ORDER.indexOf(s.key) }; }).sort(function (a, b) { return (a.o < 0 ? 99 : a.o) - (b.o < 0 ? 99 : b.o) || a.i - b.i; }).map(function (x) { return x.s; });
    return { first: isFinite(ms) ? raw.first_event_at : '', auto: int(raw.likely_automatic), views: int(raw.page_views), sessions: int(raw.sessions), steps: steps,
      errors: list(raw.errors).map(function (e) { return { code: label(e.code), n: int(e.n) }; }).filter(function (e) { return e.n; }), airbnb: int(c.airbnb_outbound), contact: int(c.contact_outbound), empty: !steps.length && !int(raw.page_views) && !int(raw.likely_automatic) && !isFinite(ms) };
  }

  // ---- views ----
  function row(l, v, sub) { return '<div class="AN_row"><span class="AN_mid"><span class="AN_t">' + esc(l) + '</span>' + (sub ? '<span class="AN_s">' + esc(sub) + '</span>' : '') + '</span><span class="AN_v">' + esc(v) + '</span></div>'; }
  function card(h, sub, body, id) { return '<section class="card glass AN_card"' + (id ? ' aria-labelledby="' + id + '"' : '') + '><h2 class="hd" ' + (id ? 'id="' + id + '" tabindex="-1"' : '') + '>' + esc(h) + '</h2>' + (sub ? '<p class="sub AN_sub">' + esc(sub) + '</p>' : '') + body + '</section>'; }
  function note(text) { return '<p class="sub AN_note" role="status">' + esc(text) + '</p>'; }
  function failBox(text, act) { return '<div class="AN_err" role="alert"><span>' + esc(text) + '</span><button class="btn btn-secondary btn-sm AN_btn" type="button" data-an="' + act + '">Try again</button></div>'; }

  function guideHtml() {
    var g = S.gg; if (!g) return card('Guest guide', '', note('Loading\u2026'));
    if (g.absent) return card('Guest guide', '', note('Not available yet. The guide figures arrive with the next server update.'));
    if (g.denied) return card('Guest guide', '', note(NOT_ROLE));
    if (g.err) return card('Guest guide', '', failBox('The guest guide figures could not be loaded.', 'retry-gg'));
    var m = ggModel(g.data); if (!m) return card('Guest guide', '', failBox('The guest guide figures could not be loaded.', 'retry-gg'));
    var fm = S.facts && S.facts.ok ? factsModel(S.facts.data) : null, ok = !m.empty;
    var signs = fm ? row('Guest sign-ins', num(fm.signIns), 'Guide sessions started') + row('Outside a stay (likely tests)', num(fm.outside), 'Before check-in minus 3 days, after check-out, or no stay found') : '';
    var out = card('Guest sign-ins', windowWords(fm ? fm.first : null), signs + row('Stays that used the guide', num(m.verified), 'Stays with any guide use') + row('Entered a name or code', num(m.funnel[0].n)), 'AN_g1');
    var visits = row('Phones that opened it', ok ? num(m.devices) : '\u2013') + row('Opens', ok ? num(m.opens) : '\u2013');
    var tot = m.perDay.reduce(function (a, v) { return a + v; }, 0);
    if (ok && tot > 0) visits += '<div class="AN_graph"><span class="AN_s">' + esc('Guide actions per day, last ' + DAYS + ' days. ' + num(tot) + ' in all.') + '</span>' + spark(m.perDay) + '</div>';
    out += card('Guide visits', ok ? 'Last ' + DAYS + ' days. Visits are counted apart from sign-ins.' : 'Not measured yet. Earlier visits were never recorded.', visits, 'AN_g2');
    if (ok) {
      var first = m.funnel[0].n || m.funnel.reduce(function (a, s) { return s.n > a ? s.n : a; }, 0);
      out += card('What guests do', '', '<ol class="AN_fun">' + m.funnel.map(function (s) { return '<li><span class="AN_t">' + esc(s.label) + '</span><span class="AN_v">' + esc(num(s.n)) + '</span><span class="AN_bar" aria-hidden="true" style="--w:' + (first ? Math.min(100, Math.round(s.n / first * 100)) : 0) + '%"></span></li>'; }).join('') + '</ol>' + m.side.map(function (s) { return row(s.label, num(s.n)); }).join(''), 'AN_g3');
    }
    var more = '';
    if (m.sections.length) more += '<h3 class="AN_h4">Top sections</h3>' + m.sections.map(function (s) { return row(s.label, num(s.views) + (s.views === 1 ? ' view' : ' views'), s.avg + ' average'); }).join('');
    if (m.taps.length) more += '<h3 class="AN_h4">Top taps</h3>' + m.taps.map(function (t) { return row(t.label, num(t.taps) + (t.taps === 1 ? ' tap' : ' taps'), t.where); }).join('');
    if (m.searches.length) more += '<h3 class="AN_h4">Delivery searches with no result</h3>' + m.searches.map(function (s) { return row(s.target, num(s.n) + (s.n === 1 ? ' time' : ' times')); }).join('');
    var gs = S.ggg, hide = (gs && (gs.absent || gs.denied)) || (!gs && gone.ggg && !S.gggProbe);
    if (more || !hide) out += '<details class="card glass AN_card AN_more" data-an-fold="1"' + (S.open ? ' open' : '') + '><summary class="AN_sum">More: guests, sections, taps, searches</summary>' + guestsHtml() + more + '</details>';
    return out;
  }
  function guestRow(g, i) {
    var bits = [(g.first ? 'First opened ' + g.first + ', ' : '') + (g.opens === 1 ? '1 open' : num(g.opens) + ' opens')]; if (g.checklist) bits.push('Checklist done'); if (g.messaged) bits.push('Sent a message');
    var mid = '<span class="AN_mid"><span class="AN_t">' + esc(g.label + (g.dates ? ', ' + g.dates : '')) + '</span><span class="AN_s">' + esc(bits.join(', ')) + '</span></span>';
    return g.messaged && UUID_RE.test(g.id) ? '<button class="AN_row AN_tap" type="button" data-an="guest" data-v="' + i + '">' + mid + '<span class="AN_chev" aria-hidden="true">' + ic('chev') + '</span></button>' : '<div class="AN_row">' + mid + '</div>';
  }
  function guestsHtml() { // nothing when the server lacks the function or the account may not read it
    var st = S.ggg; if (!st || st.absent || st.denied) return '';
    var t = 'Guests who used the guide';
    if (st.err) return '<h3 class="AN_h4" id="AN_ggg">' + esc(t) + '</h3>' + failBox('The guest list could not be loaded.', 'retry-ggg');
    if (!st.ok) return '<h3 class="AN_h4" id="AN_ggg">' + esc(t) + '</h3>' + note('Loading\u2026');
    var m = guestsModel(st.data); if (!m) return '';
    if (m.empty) return '<h3 class="AN_h4" id="AN_ggg">' + esc(t + ' (0)') + '</h3>' + note('No guest has signed in to the guide in the last ' + DAYS + ' days.');
    var shown = S.all ? m.guests : m.guests.slice(0, SHOW);
    return '<h3 class="AN_h4" id="AN_ggg">' + esc(t + ' (' + num(m.total) + ')') + '</h3>' + shown.map(guestRow).join('') + (m.total > shown.length ? '<button class="AN_row AN_tap" type="button" data-an="all"><span class="AN_mid"><span class="AN_t">' + esc('Show all (' + num(m.total) + ')') + '</span></span><span class="AN_chev" aria-hidden="true">' + ic('chevdown') + '</span></button>' : '');
  }
  function siteHtml() {
    var g = S.site; if (!g) return card('Booking site', '', note('Loading\u2026'));
    if (g.absent) return card('Booking site', '', note('Not available yet. The booking site figures arrive with the next server update.'));
    if (g.denied) return card('Booking site', '', note(NOT_ROLE));
    var m = g.err ? null : siteModel(g.data); if (!m) return card('Booking site', '', failBox('The booking site figures could not be loaded.', 'retry-site'));
    var steps = m.steps.length ? m.steps.map(function (s) { return row(s.label, num(s.sessions)); }).join('') : note('No booking steps recorded yet.');
    var out = card('Booking steps', windowWords(m.first) + ', may include our own tests', steps, 'AN_s1');
    out += card('Page views', '', row('Page views (likely people)', num(m.views), 'From at most ' + num(m.sessions) + ' visits') + row('Likely automatic', num(m.auto), 'Counted apart. Most look like bots or checkers.'), 'AN_s2');
    if (m.airbnb || m.contact) out += card('Left for contact', '', row('Went to Airbnb', num(m.airbnb)) + row('Used a contact link', num(m.contact)), 'AN_s3');
    if (m.errors.length) out += card('Errors on the site', '', m.errors.map(function (e) { return row(e.code, num(e.n)); }).join(''), 'AN_s4');
    return out;
  }
  function draw() {
    if (!S) return;
    var tabs = '<div class="LC_seg" role="group" aria-label="Analytics">' + [['guide', 'Guest guide'], ['site', 'Booking site']].map(function (t) { return '<button type="button" class="AN_tab" data-an="tab" data-v="' + t[0] + '" aria-pressed="' + (S.tab === t[0]) + '">' + t[1] + '</button>'; }).join('') + '</div>';
    S.el.innerHTML = '<div class="AN_root">' + tabs + (S.tab === 'site' ? siteHtml() : guideHtml()) + '</div>';
    if (S.refocus) { var k = S.refocus; S.refocus = ''; try { var n = S.el.querySelector(k === 'sum' ? '.AN_sum' : k === 'list' ? '#AN_ggg' : '.AN_tab[aria-pressed="true"]'); if (n && n.focus) n.focus({ preventScroll: true }); } catch (e) { /* focus is a courtesy */ } }
  }

  // ---- data ----
  function call(name, args) {
    var c = S.opts.client; if (!c || typeof c.rpc !== 'function') return Promise.resolve({ data: null, error: { message: 'no client' } });
    try { return Promise.resolve(c.rpc(name, args)).then(function (r) { return r || { data: null, error: { message: 'failed to fetch' } }; }, function (e) { return { data: null, error: e || { message: 'failed to fetch' } }; }); } catch (e) { return Promise.resolve({ data: null, error: e }); }
  }
  function load(kind, force) {
    var st = S[kind], key = kind; // kind: gg | ggg | site | facts. Returns true when a read was started.
    if (!force && st && (st.ok || st.absent || st.denied)) return false;
    if (gone[kind] && !S[kind + 'Probe']) { S[kind] = { absent: true }; draw(); return false; }
    S[kind + 'Probe'] = false; var tok = S.n;
    var rpc = kind === 'gg' ? 'staff_guide_usage_v1' : kind === 'ggg' ? 'staff_guide_guests_v1' : kind === 'facts' ? 'staff_app_facts_v1' : 'staff_site_funnel_v1';
    S[key] = Object.assign({}, st || {}, { err: false }); if (!st && kind !== 'ggg') S[key] = null;
    if (kind === 'ggg') draw(); // the guest list says Loading... at once
    call(rpc, kind === 'facts' ? undefined : { p_days: DAYS }).then(function (r) {
      if (!S || tok !== S.n) return;
      var e = r.error;
      if (e && isMissing(e)) { gone[kind] = true; S[key] = { absent: true }; }
      else if (e && (String(e.code) === '42501' || /permission denied|not allowed/i.test(String(e.message || '')))) S[key] = { denied: true };
      else if (e || r.data == null) S[key] = { err: true };
      else { gone[kind] = false; S[key] = { ok: true, data: r.data }; }
      if (kind === 'ggg' && S.open && focusIn()) S.refocus = 'sum'; // the redraw replaced the summary the person is on
      draw();
    });
    return true;
  }
  function focusIn() { try { var a = document.activeElement; return !a || a === document.body || (S.el.contains && S.el.contains(a)); } catch (e) { return false; } }
  function loadTab() { if (S.tab === 'site') load('site'); else { load('gg'); load('facts'); } } // facts: sign-ins and when counting began; a missing function just leaves those rows out

  function onClick(ev) {
    var t = ev && ev.target && ev.target.closest ? ev.target.closest('[data-an]') : null; if (!S || !t) return;
    var a = t.getAttribute('data-an'), v = t.getAttribute('data-v');
    if (a === 'tab') { if (v !== 'guide' && v !== 'site') return; S.tab = v; S.refocus = 'tab'; draw(); loadTab(); return; }
    if (a === 'retry-gg') { S.ggProbe = true; S.gg = null; draw(); load('gg', true); return; }
    if (a === 'retry-ggg') { S.gggProbe = true; S.ggg = null; draw(); load('ggg', true); return; }
    if (a === 'retry-site') { S.siteProbe = true; S.site = null; draw(); load('site', true); return; }
    if (a === 'all') { S.all = true; S.refocus = 'list'; draw(); return; }
    if (a === 'guest') { var m = S.ggg && S.ggg.ok ? guestsModel(S.ggg.data) : null, g = m ? m.guests[+v] : null; if (g && g.messaged && UUID_RE.test(g.id) && S.opts.navigate) { if (ev.preventDefault) ev.preventDefault(); S.opts.navigate('#inbox/guide:' + g.id.toLowerCase()); } }
  }
  function onToggle(ev) { // <details> toggle does not bubble: listened to in the capture phase. Opening the fold loads the guest list, once.
    if (!S || !ev || !ev.target || !ev.target.getAttribute || ev.target.getAttribute('data-an-fold') !== '1') return;
    var open = !!ev.target.open; if (open === !!S.open) return; S.open = open; if (!open) return;
    var st = S.ggg; if (st && (st.absent || st.denied)) return; S.refocus = 'sum'; if (!load('ggg', false)) S.refocus = ''; // set only while a read is on its way: the loading draw and the answer draw each put focus back on the summary
  }

  function mount(el, o) {
    if (S) unmount(); o = o || {};
    if (!isMgr(o.role)) { el.innerHTML = '<div class="AN_root"><p class="sub AN_note" role="status">' + esc(NOT_ROLE) + '</p></div>'; return; } // a cleaner or staff role never reaches a read
    S = { el: el, opts: o, role: o.role, tab: o.sub === 'site' ? 'site' : 'guide', gg: null, ggg: null, site: null, facts: null, open: false, all: false, refocus: '', n: ++mountN };
    el.addEventListener('click', onClick); el.addEventListener('toggle', onToggle, true);
    draw(); loadTab();
  }
  var mountN = 0;
  function unmount() { var ST = S; if (!ST) return; S = null; try { ST.el.removeEventListener('click', onClick); ST.el.removeEventListener('toggle', onToggle, true); } catch (e) { /* gone with the screen */ } }
  var out = { mount: mount, unmount: unmount, reset: function () { S = null; gone = { gg: false, site: false, ggg: false, facts: false }; }, _state: function () { return S; }, _setClock: function (f) { clockFn = f; },
    model: ggModel, guests: guestsModel, site: siteModel, facts: factsModel, windowWords: windowWords, STEP_ORDER: STEP_ORDER, tapLabel: tapLabel, stepLabel: stepLabel, fmtDates: fmtDates, isMgr: isMgr, NOT_ROLE: NOT_ROLE, DAYS: DAYS };
  if (typeof window !== 'undefined') window.AN_Analytics = out;
  if (typeof module !== 'undefined' && module.exports) module.exports = out;
})();
