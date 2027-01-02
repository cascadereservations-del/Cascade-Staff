/* Cascade Staff - staff app and the official mobile admin side (SPEC-36, D-299.3, D-300). One page, hash routes:
   #signin, #home, #calendar (or #calendar/house to scroll to the guest card), #tasks (D-301), #payrates (owner and admin, D-301), #reply (owner and admin, s76), #more,
   #door/<key> (a same-origin door in a frame, D-304).
   Guest names, notes and ID photos live in memory for the open session only. Nothing personal is written to storage. */
(function () {
  'use strict';
  var CS = window.CS, P = window.CSPay, ICON = window.ICON, esc = CS.esc;
  var up = CS.framedParentTarget(window); // a folded sibling sent its top window "up": this page is the shell inside a frame, so send the parent home and stop
  if (up) { try { window.parent.location.replace(up); } catch (e) {} return; }
  var DEMO = !!(window.CSDemo && window.CSDemo.active); // ?demo: synthetic data, no Supabase client, no network, no storage (demo.js)
  function net() { return (DEMO ? window.CSDemo.fetch : window.fetch).apply(window, arguments); } // every call to an edge function or a signed photo goes through this
  if (!DEMO && !window.supabase) { // offline on a first visit: the shell is here, the client library is not
    document.getElementById('v-signin').classList.add('on');
    var e0 = document.getElementById('si-err'); e0.hidden = false; e0.textContent = 'Live information needs a connection. Open the app again when you have signal.';
    return;
  }

  // Public configuration: the publishable key is designed to ship to the browser (it is already in the checklist and the dashboard).
  var CFG = {
    url: 'https://qkgfhsdppslwunarczeq.supabase.co',
    key: 'sb_publishable_JFuRYZ9csmQULcMRmHXDSg_Abo9UeCj',
    propertyId: '6ae230f4-c189-4547-84b1-cb6e0b2cc9bd',
    version: '3.15.1'
  };
  var LINKS = {
    checklist: 'https://cascadereservations-del.github.io/CH-Cleaners-Checklist/',
    dashboard: 'https://cascadereservations-del.github.io/cascade-admin-dashboard/#/today',
    manual: 'https://cascadereservations-del.github.io/Cascade-Manual/',
    inventory: 'https://cascadereservations-del.github.io/CH_Inventory/', // retired signpost to the dashboard's Inventory tab (D-137); only a fallback
    guide: 'https://cascadereservations-del.github.io/Cascade-System-Guide/',
    booking: 'https://cascadereservations-del.github.io/Stay_At_CascadeGSC/',
    welcome: 'https://cascadereservations-del.github.io/Welcome-To-Cascades-/',
    quick: './quick/',
    tgOps: CS.tgLink('3798341977'), // {app: tg://..., web: https://t.me/c/...}; tgA() opens the app, the web page is the fallback
    tgFinance: CS.tgLink('3819352746'),
    pay: './pay/',
    cassyGpt: 'https://chatgpt.com/g/g-68ea0f232b248191b03136c9ff7122d9-cascade-hideaway-concierge'
  };
  // Doors (D-304.3): a door on this origin opens inside the app in a full-screen frame (one storage partition on iPhone Home Screen and
  // Android alike); a door on another origin would open externally. The frame is addressed by key, never by a URL in the hash.
  // D-324: a surface folded into this app (fold-manifest.json, read once at start) opens from its relative path; otherwise today's absolute
  // github.io URL. The admin guide has no absolute fallback: it exists only folded, so without it the door is simply not there.
  function doorDef(key) { var d = Object.prototype.hasOwnProperty.call(DOORS, key) ? DOORS[key] : null; return d && d.url ? d : null; }
  var DOORS = {
    checklist: { title: 'Cleaning checklist', url: LINKS.checklist },
    dashboard: { title: 'Admin dashboard', url: LINKS.dashboard },
    manual: { title: 'Cascade Manual', url: LINKS.manual },
    inventory: { title: 'Inventory', url: LINKS.inventory },
    guide: { title: 'System Guide', url: LINKS.guide },
    adminguide: { title: 'Admin guide', url: '' },
    booking: { title: 'Booking site', url: LINKS.booking },
    welcome: { title: 'Guest guide', url: LINKS.welcome }
  };
  var FALLBACK = {}; Object.keys(DOORS).forEach(function (k) { FALLBACK[k] = DOORS[k].url; });
  var foldKnown = false; // false until fold-manifest.json has answered (or failed): until then the dashboard links are the in-app door, never the old stand-alone address
  function applyFold(manifest) { // pure over DOORS: folded relative url where the surface exists, else the fallback again
    var f = CS.foldedDoorUrls(manifest); foldKnown = true;
    Object.keys(DOORS).forEach(function (k) { DOORS[k].url = DEMO ? (CS.FOLD_DOORS[k] ? CS.FOLD_DOORS[k][1] : FALLBACK[k]) : (f[k] || FALLBACK[k]); }); // demo: every door exists, none opens (route toasts)
  }
  // A door row only for a role that may have it and only if it has somewhere to go.
  function doorRow(key, icon, sub, kind) { return doorDef(key) && CS.doorAllowed(key, state.access && state.access.role) ? row({ icon: icon, title: DOORS[key].title, sub: sub, door: key, kind: kind }) : ''; }

  // supabase-js default storage key on purpose: the dashboard on this origin is then signed in too (SPEC-36 section 5).
  // "Trust this device" (D-303.3): ON keeps the session in localStorage, OFF in sessionStorage only (CS.authStorage picks, key unchanged).
  function store(name) { if (DEMO) return null; try { return window[name]; } catch (e) { return null; } } // demo touches no storage
  var trustOn = CS.trustedFromStorage(store('localStorage'), store('sessionStorage'));
  var sb = DEMO ? window.CSDemo.client(window.CSDemo.role()) : window.supabase.createClient(CFG.url, CFG.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false,
    storage: CS.authStorage(store('localStorage'), store('sessionStorage'), function () { return trustOn; }) } });

  var state = { access: null, user: null, name: '', layout: null, payload: null, loadedAt: 0, loading: false, error: '', month: null, payHint: null, photos: {}, photoReq: {}, rot: {}, srot: {}, rotReq: {}, rotTimers: {}, photoGen: 0,
    notices: null, noticesAbsent: false, noticesLoading: false, noticeOn: {}, taskOn: {}, nadd: null, fbOpen: false, ratesMore: false, calTab: 'calendar', calView: 'month', legendOpen: false, H_peekedCal: false, H_peekedTask: false, progress: null, progressAbsent: false, taskFilter: 'all', hubRoute: '', tasks: null, tasksErr: '', tasksLoading: false, showDone: false, lastDone: null, add: null, assignees: null, rates: null, ratesErr: '', rateForm: null, rateSaving: false, reply: null, bookings: null, bookingsDone: false, noticesDone: false, tasksDenied: false, noticesFailed: false, bookingsFailed: false, errorKind: '' };
  var $ = function (id) { return document.getElementById(id); };
  try { var lsLegend = store('localStorage'); state.legendOpen = !!lsLegend && lsLegend.getItem('cs_legend_open') === '1'; if (lsLegend && lsLegend.getItem('cs_cal_view') === 'bookings') state.calView = 'bookings'; } catch (e) {} // F2: the legend's More stays as it was left
  var VIEWS = ['signin', 'home', 'calendar', 'tasks', 'payrates', 'more', 'door', 'reply', 'ask', 'hub', 'weather', 'stock', 'manage', 'guests', 'inbox', 'limited', 'templates', 'staffqr', 'pricing', 'doorcode', 'unit', 'search', 'unlock', 'kpis', 'supply', 'bills', 'expenses', 'money', 'messages', 'system', 'analytics', 'stay', 'reports', 'payex', 'help', 'bookings', 'mreview', 'mops'];
  function pid() { return (state.access && state.access.property_ids && state.access.property_ids[0]) || CFG.propertyId; }
  function canReply() { return CS.canDraftReply(state.access && state.access.role); } // s82 decision 5: every signed-in staff role
  function canAddDetails() { return CS.canAddGuestDetails(state.access && state.access.role); } // the guest-details uploader stays owner and admin

  // ---------------------------------------------------------------- helpers
  function ext(href, inner, cls, extra) { return '<a class="' + (cls || '') + '" href="' + esc(href) + '" target="_blank" rel="noopener"' + (extra || '') + '>' + inner + '</a>'; }
  // Telegram links open the Telegram app (tg://); if this page is still showing ~1.2 s later the app did not open, so the web page opens.
  // Desktop keeps the plain https link in a new tab: its "Open Telegram Desktop?" prompt would race the fallback.
  var TG_APP = /android|iphone|ipad|ipod/i.test(navigator.userAgent || '');
  function tgA(link, inner, cls) {
    if (!TG_APP) return ext(link.web, inner, cls);
    return '<a class="' + (cls || '') + '" href="' + esc(link.app) + '" data-tgweb="' + esc(link.web) + '">' + inner + '</a>';
  }
  function row(opts) { // title and sub-title always on separate lines (D-300.7)
    if (opts.door) {
      var dl = CS.doorLink(opts.door, doorDef(opts.door).url, location.origin, trustOn); opts.href = dl.href; opts.external = dl.external;
      if ((opts.door === 'dashboard' || opts.door === 'inventory') && !foldKnown && CS.doorFramed(opts.door, state.layout, trustOn)) { opts.href = '#door/' + opts.door; opts.external = false; } // both live in the admin build // before the manifest answers: the in-app door, not a flash of the stand-alone address
    }
    var inner = rowInner(opts);
    if (opts.tg) return tgA(opts.tg, inner, 'rowi');
    if (opts.href && opts.external) return ext(opts.href, inner, 'rowi');
    if (opts.href) return '<a class="rowi' + (opts.cls ? ' ' + opts.cls : '') + '"' + (opts.id ? ' id="' + esc(opts.id) + '"' : '') + ' href="' + esc(opts.href) + '"' + (opts.hint ? ' title="' + esc(opts.hint) + '"' : '') + '>' + inner + '</a>';
    return '<button class="rowi" type="button" id="' + esc(opts.id || '') + '">' + inner + '</button>';
  }
  function rowInner(opts) {
    return '<span class="lead' + (opts.tile ? ' A_t-' + opts.tile : '') + (opts.kind ? ' A_k-' + opts.kind : '') + '">' + ICON(opts.icon) + '</span><span class="mid"><span class="t">' + esc(opts.title) + '</span><span class="s"' + (opts.subId ? ' id="' + opts.subId + '"' : '') + '>' + esc(opts.sub || '') + '</span></span>' +
      (opts.count ? '<span class="count' + (opts.countCls ? ' ' + opts.countCls : '') + '" aria-hidden="true">' + esc(opts.count) + '</span><span class="sr">' + esc(opts.count + (opts.countLabel || ' warnings')) + '</span>' : '') +
      (opts.pill ? '<span class="pill p-warn">' + ICON('alert', 's16') + 'Needs you</span>' : '') +
      '<span class="chev">' + ICON(opts.external ? 'ext' : 'chev', opts.external ? 's16' : '') + '</span>';
  }
  // A_hubLink: a dashboard page by its route (admin/#/<route>), through the existing door frame when the role and the trust setting allow it.
  function A_hubLink(route) {
    if (!foldKnown && CS.A_hubRouteOk(route) && CS.doorFramed('dashboard', state.layout, trustOn) && CS.doorAllowed('dashboard', role())) return { href: '#door/dashboard/' + route, external: false };
    var d = doorDef('dashboard'); if (!d || !CS.A_hubRouteOk(route)) return null;
    if (CS.doorFramed('dashboard', state.layout, trustOn) && CS.doorTarget(d.url, location.origin) === 'frame') return { href: '#door/dashboard/' + route, external: false };
    return { href: CS.A_hubDoorUrl(d.url, route), external: true };
  }
  // ChatGPT refuses to be framed, so this is a plain link that opens in a new tab. Same roles as the Telegram Cassy rows beside it.
  function H_cassyGpt() { return row({ icon: 'sparkles', title: 'Open Cassy on ChatGPT', sub: 'Keep guest phone numbers and ID photos out of this chat', href: LINKS.cassyGpt, external: true }); }
  function pill(tone, icon, text) { return '<span class="pill p-' + tone + '">' + ICON(icon, 's16') + esc(text) + '</span>'; }
  function toneIcon(t) { return t === 'ok' ? 'check' : t === 'info' ? 'info' : 'clock'; }
  function appbar(o) {
    var left = o.back ? '<a class="iconbtn" href="' + esc(o.back) + '" aria-label="Back">' + ICON('back', 's24') + '</a>' : '';
    var mid = o.brand ? '<div class="brand"><b>C</b>ascade</div>' : '<h1 class="ttl">' + esc(o.title) + '</h1>';
    var right = (o.slot ? '<span class="LC_bar" id="' + esc(o.slot) + '"></span>' : '') + (o.add ? '<button class="iconbtn A_add" type="button" data-act="' + esc(o.add.act) + '" aria-label="' + esc(o.add.label) + '">' + ICON('plus', 's24') + '</button>' : '') + (o.refresh ? '<button class="iconbtn" type="button" data-act="refresh" aria-label="Refresh">' + ICON('refresh', 's24') + '</button>' : ''); // 3.4.86: an optional round + beside Refresh
    return '<header class="appbar">' + left + mid + right + '</header>';
  }
  function setView(name) {
    VIEWS.forEach(function (v) { $('v-' + v).classList.toggle('on', v === name); });
    $('tabbar').hidden = name === 'signin' || name === 'door' || !state.layout;
    var shellEl = $('app'); if (shellEl && shellEl.classList) shellEl.classList.toggle('F_nav', !$('tabbar').hidden); // the rail's room is kept only while the rail is there
  }
  // lane P: every link into pay/ carries the badge counts in its hash, even when they are zero (query first, then hash)
  function H_payUrl(page, query) { var n = state.tasks ? CS.taskDueCount(state.tasks.tasks, state.tasks.today) : 0; return LINKS.pay + (page || '') + (query || '') + '#tasks=' + n + '&cal=' + warnCount(); }
  function warnCount() { return state.payload ? CS.foldLowStock(state.payload.warnings || []).length : 0; }
  function errBanner() {
    return state.error ? '<div class="errbox" role="alert">' + ICON('alert') + '<span>' + esc(state.error) + ' <button class="btn btn-ghost btn-sm" type="button" data-act="refresh">Try again</button></span></div>' : '';
  }

  // ---------------------------------------------------------------- tab bar
  function renderTabs(current) {
    var staff = state.layout === 'staff', bd = state.tasks ? H_badgeOf(state.tasks) : H_cacheBadge || { due: 0, late: false }, due = bd.due; // feel: the last badge until the tasks are read
    var late = bd.late; // red only when something is overdue
    var TAB = { home: ['home', '#home', 'Today', 'house'], calendar: ['calendar', '#calendar', 'Calendar', 'calendar', warnCount()], tasks: ['tasks', '#tasks', 'Tasks', 'tasks', due],
      stock: ['stock', '#stock', 'Inventory', 'box'], kpis: ['kpis', '#kpis', 'KPIs', 'dash'], more: ['more', '#more', 'More', 'more'] };
    var tabs = CS.tabKeys(role()).map(function (k) { return TAB[k]; }); // s110: Today, Calendar, Tasks, KPIs, More; supplies has only Today and Inventory (s126)
    $('tabbar').innerHTML = '<div class="H_railhead" aria-hidden="true"><b>C</b><span>' + esc(String(state.name || '').split(/\s+/)[0]) + '</span></div>' + tabs.map(function (t) {
      return '<a class="tab" href="' + esc(t[1]) + '"' + (t[0] === current ? ' aria-current="page"' : '') + '><span class="ico">' + ICON(t[3], 's24') + '</span>' + esc(t[2]) +
        (t[4] ? '<span class="badge' + (t[0] === 'tasks' && late ? ' bad' : '') + '" aria-label="' + t[4] + (t[0] === 'tasks' ? ' due' : ' warnings') + '">' + t[4] + '</span>' : '') + '</a>';
    }).join('');
  }

  function H_badgeOf(T) { return { due: CS.taskDueCount(T.tasks, T.today), late: T.tasks.some(function (t) { return t.status !== 'done' && CS.taskDue(t.due_at, T.today) === 'overdue'; }) }; }

  // ---------------------------------------------------------------- Today card (home)
  function datesLine(g) {
    var ci = CS.dayLabel(g.checkin_date) + (CS.fmtTime(g.checkin_time) ? ' ' + CS.fmtTime(g.checkin_time) : '');
    var co = CS.dayLabel(g.checkout_date) + (CS.fmtTime(g.checkout_time) ? ' ' + CS.fmtTime(g.checkout_time) : '');
    var n = g.nights != null ? g.nights : CS.daysBetween(g.checkin_date, g.checkout_date);
    return ci + ' → ' + co + ' · ' + CS.plural(n, 'night');
  }
  // 3.1.1: a hand-added brownout is a day flag on the calendar (the notice call refuses power); it is merged into the notice list so it shows where it was added from
  var H_nm = { v: null, p: null, out: null };
  function A_notices() {
    var v = state.notices, p = state.payload; if (!v || !p) return v;
    if (H_nm.v !== v || H_nm.p !== p) H_nm = { v: v, p: p, out: CS.H_withFlags(v, p.day_flags, p.today) };
    return H_nm.out;
  }
  // s132: the stay in the house now (staff_home_v1 current_guest.uid) when it is a booking id (a uuid); anything else is null, and the Update sheet then puts the words in the note.
  function A_houseBookingId() { var g = state && state.payload && state.payload.current_guest, u = g && g.uid; return u && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(u)) ? String(u) : null; }
  function A_houseT() { var v = A_notices(); return v ? v.times : CS.A_houseTimes(null); } // 12:00 noon / 2:00 pm, from notices_v1.house_times, one fallback in lib.js
  // ---- Today-Calendar 3.4.73 (lane U): the Now and Next cards, summary rows and the Calendar agenda. One vocabulary: Now = green check "Settled in" (3.4.77; was "In the house"), Next = blue clock "Arrives ...". Prefix TC_.
  // 3.4.87 (owner 2026-12-15, mockup v10): the stay state and the loyalty tier are one line of coloured text, no pill backgrounds. Blue Settled in, green Arrives, the tier in its own colour.
  // The tier is still the button that opens the guest tiers guide (data-act tiers-open). No guest given: the state alone.
  function TC_tierTxt(g) { var r = CS.tierBadge(g); return r ? '<button class="TC_tier TC_t-' + r.tier + '" type="button" data-act="tiers-open" data-tier="' + esc(r.tier) + '">' + ICON(r.icon, 's16') + '<span>' + esc(r.text.replace(' · ', ', ')) + '</span><span class="sr">' + esc(', open the guest tiers guide') + '</span></button>' : ''; }
  function TC_stx(kind, text) { return '<span class="TC_s ' + (kind === 'now' ? 'TC_sn' : 'TC_sx') + '">' + ICON(kind === 'now' ? 'check' : 'clock', 's16') + '<span>' + esc(text) + '</span></span>'; } // 3.4.88: the same coloured words without the line around them, for the Calendar list rows
  function TC_st(kind, text, g) {
    var t = g ? TC_tierTxt(g) : '';
    return '<div class="TC_st"><span class="TC_s ' + (kind === 'now' ? 'TC_sn' : 'TC_sx') + '">' + ICON(kind === 'now' ? 'check' : 'clock', 's16') + '<span>' + esc(text) + '</span></span>' + (t ? '<span class="TC_sep" aria-hidden="true">·</span>' + t : '') + '</div>';
  }
  function TC_pill(kind, text) { return kind === 'now' ? pill('info', 'check', text) : pill('ok', 'clock', text); } // v5 (board 1): the guest staying now is blue (info), the next guest green (ok)
  // Open or shut: a person's own choice (state.tcOpen, set by the toggle listener) wins over the rule's default
  // 3.4.77 (F7): the Stay details choice on the Now card is kept on this device (cs-tc-now, '1' or '0', nothing personal); a rule-driven row (Next card notes, House rows) is never kept, so an arrival today still opens its notes
  function TC_lsGet(key) { var ls = key === 'now' || key === 'prep' ? store('localStorage') : null, v = null; try { v = ls ? ls.getItem('cs-tc-' + key) : null; } catch (e) { v = null; } return v === '1' ? true : v === '0' ? false : undefined; }
  function TC_lsSet(key, on) { var ls = key === 'now' || key === 'prep' ? store('localStorage') : null; try { if (ls) ls.setItem('cs-tc-' + key, on ? '1' : '0'); } catch (e) { /* kept for this visit only */ } }
  function TC_isOpen(key, dflt) { var o = state.tcOpen && state.tcOpen[key]; if (o === undefined) o = TC_lsGet(key); return o === undefined ? !!dflt : !!o; }
  // The three readiness chips (ID, Paid, Door code), one word each, owner and admin only (H_readyOf returns null for any other role; the ID pill then stands in)
  function TC_chips(g) {
    var c = CS.T_readyShort(H_readyOf(g.arrival_ready, g)); if (!c.length) return '';
    return '<div class="TC_chips TC_n' + c.length + '" role="group" aria-label="Arrival checklist">' + c.map(function (x) { return '<span class="TC_chip ' + (x.ok ? 'TC_ok' : 'TC_no') + '">' + ICON(x.key === 'id' ? 'idcard' : x.key === 'paid' ? 'cash' : 'lock', 's16') + '<span>' + esc(x.word) + '</span></span>'; }).join('') + '</div>';
  }
  function TC_whenDay(iso, today) { var d = CS.daysBetween(today, iso); return d <= 0 ? 'today' : d === 1 ? 'tomorrow' : CS.dayLabel(iso); }
  // A row that opens in place: a summary line (icon, bold title, one clipped line of what is inside) and the existing block as its body.
  function TC_dis(key, icon, title, line, body, dflt, tone) {
    return '<details class="TC_dis" data-tc="' + key + '" data-def="' + (dflt ? 1 : 0) + '"' + (TC_isOpen(key, dflt) ? ' open' : '') + '><summary class="TC_lr"><span class="TC_ico' + (tone ? ' TC_ico-' + tone : '') + '">' + ICON(icon, 's16') + '</span><span class="TC_m"><b>' + esc(title) + '</b>' + (line ? '<span>' + esc(line) + '</span>' : '') + '</span>' + ICON('chevdown', 's16') + '</summary><div class="TC_body">' + body + '</div></details>';
  }
  function TC_tierCls(g) { return ' T_tier-' + (CS.tierLabel(g.tier) ? g.tier : 'first'); }
  // v7 (board 7): the Next card. The 72 px photo (or initials) left of the name with the ID tick on it, the when pill, allergy and safety notes (never folded), the ready ring (owner and admin), and the turnover timeline.
  // The rows under it (Prepare, Who is staying, Notes, House) are V7_rows; the loyalty line and the Open guest card link are gone: tap the name for the guest card.
  // 3.5.3 (board TimesPaid): the stay's own times as chips. On the Next card the guest who leaves that day comes first (Leaves 2:00 PM · late, Cleaning after 2:00 PM),
  // then the arrival (Arrives 12:00 NN · early, or · from Airbnb). The same words on the day sheet's stay cards and on the cleaner's Today. Owner and admin also see
  // "Fee collected by Airbnb" on an Airbnb stay whose time is its own; nobody sees a fee amount here.
  function FT_leaver(n) { var p = state.payload, cg = p && p.current_guest; return cg && n && cg.checkout_date === n.checkin_date && CS.V7_stayKey(cg) !== CS.V7_stayKey(n) ? cg : null; }
  function FT_chipsHtml(l, air) { return l.length ? '<div class="row-wrap FT_chips">' + l.map(function (c) { return pill(c.tone, c.icon, c.text); }).join('') + '</div>' + (air && FT_staff() ? '<p class="help FT_fee">Fee collected by Airbnb</p>' : '') : ''; }
  function FT_cardHtml(n) {
    var h = A_houseT(), lv = FT_leaver(n), l = (lv ? CS.FT_chips(lv, 'out', h) : []).concat(CS.FT_chips(n, 'in', h));
    return FT_chipsHtml(l, CS.FT_airFee(n, 'in', h) || (lv && CS.FT_airFee(lv, 'out', h)));
  }
  // ---- v7 Today (15 Dec, boards 7 and 7b). Needs your answer cards, the Next card (72 px photo or initials left of the name, ID tick, ready ring, turnover timeline),
  // the leaving guest as one row, then folded rows with one-line summaries: Prepare, Who is staying, Notes, House. Anything due today and every allergy or safety note stays unfolded. Prefix V7_.
  var V7_mem = {}; // Prepare ticks and answers for this visit when the device keeps nothing (demo, private browsing)
  function V7_get(k) { var ls = store('localStorage'), v = null; try { v = ls ? ls.getItem(k) : null; } catch (e) { v = null; } if (v == null) v = V7_mem[k] || null; try { return v ? JSON.parse(v) || {} : {}; } catch (e) { return {}; } }
  function V7_put(k, o) { var s = JSON.stringify(o || {}); V7_mem[k] = s; var ls = store('localStorage'); try { if (ls) ls.setItem(k, s); } catch (e) { /* kept for this visit only */ } }
  function V7_face(n, sz) {
    var f = R5_leadFace(n, sz || 72) || A_face(n, sz || 72), id = CS.goodToKnow(n, false, role()).id; // 3.9.0: the face crop when one exists (staff_guest_faces_v1), else the ID face as before
    return '<span class="TC_ph">' + (f || '<span class="TC_ini" aria-hidden="true">' + A_inits(n.guest_name || 'Guest') + '</span>') + (id ? '<span class="TC_tick" role="img" aria-label="ID checked">' + ICON('check', 's12') + '</span>' : '') + '</span>';
  }
  // Room: cleaned for this arrival. Known only on the arrival day when a guest leaves the same day: the checklist's clean-done, or cleaning_progress_v1 at its last step. Otherwise not counted.
  function V7_room(n) {
    var p = state.payload; if (!p || !n || n.checkin_date !== p.today) return null;
    var ds = dayStatusOf(p.today); if (!ds || !ds.out) return null;
    if (state.cleanDone) return true;
    if (V7S.room && V7S.room.day === p.today) return true; // the one-tap room ready (migration 20261215000000_v7_today_marks)
    var pr = state.progress; if (!pr) return null;
    return !!(pr.active && pr.active.step >= pr.active.of);
  }
  // 3.5.2 (board 17): Unit ready. On the arrival day, once the clean is marked done (the one-tap room ready, the checklist's clean-done on this phone, or cleaning progress at
  // its last step), the readiness box becomes Unit ready, for every role that sees the Next card. Who marked it is not sent to every role, so the line gives only the time.
  // Three gold sparkles twinkle once per stay on each phone (opacity and transform only); under reduce motion they just show. No buzz.
  function V7_unitReady(n) {
    var p = state.payload; if (!p || !n || n.checkin_date !== p.today) return false;
    return !!((V7S.room && V7S.room.day === p.today) || state.cleanDone || V7_room(n) === true);
  }
  var UR_KEY = 'cs_ur_seen';
  function UR_stay(n) { return (n.checkin_date || '') + '|' + (n.guest_name || ''); }
  function UR_seen(n) { var m = V7_get(UR_KEY) || {}; return !!m[UR_stay(n)]; }
  function UR_mark(k) { var p = state.payload, m = V7_get(UR_KEY) || {}, out = {}; Object.keys(m).forEach(function (x) { if (p && x.slice(0, 10) >= p.today) out[x] = 1; }); out[k] = 1; V7_put(UR_KEY, out); } // only today's and later stays are kept
  function V7_unitHtml(n) {
    var at = V7S.room && V7S.room.day === state.payload.today && V7S.room.at ? CS.manilaParts(new Date(V7S.room.at)) : null;
    var line = at ? 'Marked ready at ' + CS.A_shortTime(('0' + at.h).slice(-2) + ':' + ('0' + at.min).slice(-2)) : 'The clean is done';
    var spark = UR_seen(n) ? '' : ' UR_play';
    return '<div class="TC_unit" role="status" data-ur="' + esc(UR_stay(n)) + '"><span class="UR_ico">' + ICON('check', 's16') + '<span class="UR_sp' + spark + '" aria-hidden="true"><i></i><i></i><i></i></span></span>' +
      '<span class="TC_m"><b>Unit ready</b><span class="sub">' + esc(line) + '</span></span></div>';
  }
  document.addEventListener('animationend', function (e) { var t = e.target; if (!t || !t.parentNode || !t.parentNode.classList || !t.parentNode.classList.contains('UR_play')) return; var box = t.closest && t.closest('[data-ur]'); if (box) UR_mark(box.getAttribute('data-ur')); }, true);
  function V7_ringHtml(n) {
    var rg = CS.V7_ring(H_readyOf(n.arrival_ready, n), V7_room(n)); if (!rg) return '';
    var off = Math.round(138.2 * (1 - rg.done / rg.total) * 10) / 10, all = rg.done === rg.total;
    var dr = MO.play(current + ':ring', off, 850); // rule 8: the ring draws in on its first paint in a visit and again only when its value changes, from the value shown before
    return '<details class="TC_ring"><summary class="TC_lr TC_rsum"><span class="TC_rg" aria-hidden="true"><svg viewBox="0 0 52 52" width="56" height="56"><circle class="bg" cx="26" cy="26" r="22"/><circle class="fg' + (all ? ' TC_full' : '') + (dr ? ' TC_draw' : '') + '" cx="26" cy="26" r="22" transform="rotate(-90 26 26)" style="--off:' + off + (dr ? ';--from:' + (dr.from == null ? 138.2 : dr.from) + ';animation-delay:' + (150 - dr.e) + 'ms' : '') + '"/></svg><b class="num">' + rg.done + '/' + rg.total + '</b></span>' +
      '<span class="TC_m"><b>' + esc(rg.done + ' of ' + rg.total + ' ready') + '</b><span class="' + (all ? 'TC_okt' : 'TC_warnt') + '">' + esc(rg.line) + '</span></span>' + ICON('chevdown', 's16') + '</summary>' +
      '<div class="TC_rbody" role="group" aria-label="Arrival checklist">' + rg.items.map(function (x) { return pill(x.ok ? 'ok' : 'warn', x.ok ? 'check' : 'alert', x.ok ? x.word : x.miss); }).join('') + '</div></details>';
  }
  // The arrival day as one bar: who leaves until when, the cleaning window, the arrival, and that day's water and power notices drawn over it. A marker shows now on the day itself.
  function V7_timeHtml(n, staff, lv0) { // lv0 (3.5.2 day sheet): the stay that leaves that day, when it is not today's guest; null for nobody
    var p = state.payload, T = A_houseT(), cg = p.current_guest, day = n.checkin_date; if (!day) return '';
    var lv = lv0 !== undefined ? lv0 : cg && cg.checkout_date === day ? cg : null, outM = CS.V7_min(lv && lv.checkout_time), inM = CS.V7_min(n.checkin_time);
    if (outM === null) outM = T.outMin; if (inM === null || inM <= outM) inM = T.inMin;
    var v = A_notices(), ns = ((v && v.list) || []).filter(function (x) { return x.date === day && (x.type === 'water' || x.type === 'power') && x.key !== 'rain-watch'; });
    var mp = CS.manilaParts(new Date()), tl = CS.V7_timeline({ outMin: outM, inMin: inM, notices: ns, nowMin: day === p.today ? mp.h * 60 + mp.min : null }); if (!tl) return '';
    var hm = function (m) { return CS.A_shortTime(('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + m % 60).slice(-2)); };
    var who = lv ? String(lv.guest_name || 'Guest').trim().split(/\s+/)[0] + ' until ' + hm(outM) : 'Free until ' + hm(outM); // 3.8.1 audit: the first name fits its part of the bar (the full name was cut to "Demo Guest One until...")
    var said = [lv ? (lv.guest_name || 'Guest') + ' leaves ' + hm(outM) : 'Nobody leaves', 'clean ' + hm(outM) + ' to ' + hm(inM), (staff ? 'next guest in ' : 'guest in ') + hm(inM)].concat(tl.notices.map(function (x) { return x.label; })).join(', ');
    var seg = tl.segs, w = function (x) { return 'width:' + x.width + '%'; }, cleaned = lv0 === undefined && V7_unitReady(n); // 3.5.2: the Clean part turns green with a tick once the unit is ready
    if (cleaned) said = said.replace('clean ' + hm(outM) + ' to ' + hm(inM), 'the clean is done');
    return '<div class="TC_tl" role="img" aria-label="' + esc(said) + '">' + (tl.notices.length ? '<div class="TC_tln">' + tl.notices.map(function (x) { return '<span class="TC_nb TC_nb-' + x.type + '" style="left:' + x.left + '%;width:' + x.width + '%"><span>' + esc(x.label) + '</span></span>'; }).join('') + '</div>' : '') +
      '<div class="TC_tlb">' + seg.map(function (x) { return '<span class="TC_s TC_s-' + (cleaned && x.kind === 'clean' ? 'cleaned' : x.kind) + '" style="' + w(x) + '"></span>'; }).join('') + (tl.now !== null ? '<span class="TC_now" style="left:' + tl.now + '%"></span>' : '') + '</div>' +
      '<div class="TC_tll num" aria-hidden="true"><span style="' + w(seg[0]) + '">' + esc(who) + '</span><span class="' + (cleaned ? 'TC_okt' : 'TC_warnt') + '" style="' + w(seg[1]) + '">' + (cleaned ? 'Clean ✓' : 'Clean') + '</span><span class="TC_okt" style="' + w(seg[2]) + '">' + esc('In at ' + hm(inM)) + '</span></div></div>';
  }
  // Allergy and safety notes: never folded, said above everything else on the card.
  function V7_alertHtml(n, big) {
    var al = CS.V7_alerts(n, role(), R6_OFF); if (!al.length) return ''; // 3.9.3 set A (board R6WToday): only real allergy and safety notes are red
    return '<div class="TC_alert' + (big ? ' TC_alertbig' : '') + '" role="note" aria-label="Allergy and safety">' + al.map(function (x) { return '<p>' + ICON('alert', 's16') + '<span>' + (x.mark && !big ? '<b role="img" aria-label="Importance ' + x.mark.length + ' of 3">' + x.mark + '</b> ' : '') + esc(x.text) + '</span></p>'; }).join('') + '</div>';
  }
  // ---- v7 server fields (docs/migrations/20261215000000_v7_today_marks.sql): request answers, Prepare ticks and room ready, behind feature detection.
  // One read per stay per session (staff_stay_marks_v1) merges the server's marks into the device store; each tap writes through. A missing function, table or column
  // (CS.V7_absent) turns the server off for the session and the device-only behaviour stays, silently. Any other failure keeps the device's marks.
  var V7S = { off: false, read: {}, room: null, roomOk: false, at: 0, checked: {}, ok: {} }; // checked (s140, 3.8.0): the Unit status card's checked in and out, per stay key
  // Each new Today read, a sign-out and a page coming back into view (30 seconds apart at most once) read the marks again, so a hand-off push shows on a phone left open.
  function V7_again() { if (V7S.at) V7S.read = {}; V7S.at = Date.now(); } // 3.9.0 (perf): the first live answer keeps the reads the cached first paint just sent (no second staff_stay_marks_v1 at start); later loads read again
  // The Prepare ticks of a stay more than 2 days past are removed from this phone (CS.RC_prepPrune keeps each stay's last day in cs-prepdays).
  function V7_prunePrep(p) {
    if (!p) return; var ls = store('localStorage'), keys = Object.keys(V7_mem);
    try { if (ls && typeof ls.length === 'number' && typeof ls.key === 'function') for (var i = 0; i < ls.length; i++) keys.push(ls.key(i)); } catch (e) { /* blocked storage: the visit's own keys only */ }
    [p.current_guest, p.next_guest].forEach(function (g) { var k = g ? 'cs-prep-' + CS.V7_stayKey(g) : ''; if (k && keys.indexOf(k) < 0) { var v = null; try { v = ls ? ls.getItem(k) : null; } catch (e) { v = null; } if (v != null) keys.push(k); } });
    var was = V7_get('cs-prepdays'), r = CS.RC_prepPrune(was, keys, [p.current_guest, p.next_guest], p.today);
    r.drop.forEach(function (k) { delete V7_mem[k]; try { if (ls) ls.removeItem(k); } catch (e) { /* gone with the storage */ } });
    if (JSON.stringify(r.index) === JSON.stringify(was)) return; // nothing new: no write
    if (Object.keys(r.index).length) V7_put('cs-prepdays', r.index); else { delete V7_mem['cs-prepdays']; try { if (ls) ls.removeItem('cs-prepdays'); } catch (e) { /* nothing kept */ } }
  }
  function V7_srv(name, args) {
    if (V7S.off || !sb || typeof sb.rpc !== 'function') return Promise.resolve(null);
    var pr; try { pr = Promise.resolve(sb.rpc(name, args)); } catch (e) { pr = Promise.resolve({ error: e }); }
    return pr.then(function (r) { if (!r || r.error) { if (r && CS.V7_absent(r.error)) V7S.off = true; return null; } return r.data && r.data.ok !== false ? r.data : null; }, function () { return null; });
  }
  function V7_pull(sk) {
    var p = state.payload; if (!p || V7S.off || V7S.read[sk]) return;
    if (!V7S.seen && V7S.busy) { V7S.wait = V7S.wait || {}; V7S.wait[sk] = 1; return; } // 3.8.0: Unit status reads the current stay too; the first read alone finds out whether an older server has the function
    V7S.read[sk] = 1; V7S.busy = true;
    V7_srv('staff_stay_marks_v1', { p_stay_key: sk, p_day: p.today }).then(function (d) {
      V7S.busy = false; var w = V7S.wait || {}; V7S.wait = {};
      var m = CS.V7_marks(d); if (m) V7S.seen = true;
      if (!V7S.off) Object.keys(w).forEach(V7_pull);
      V7S.ok[sk] = !!m;
      if (!m) return;
      V7_put('cs-prep-' + sk, m.ticks); if (CS.canSeeGuestContact(role())) V7_put('cs-ans-' + sk, m.answers); // the server's marks win over this device's
      V7S.roomOk = m.roomOk; V7S.room = m.room; if (m.checked) V7S.checked[sk] = m.checked;
      if (current === 'home') renderHome(); DR_paint();
    });
  }
  function V7_answer(sk, k, v) { var key = 'cs-ans-' + sk, a = V7_get(key); if (v) a[k] = v; else delete a[k]; V7_put(key, a); renderHome(); V7_srv('staff_request_answer_v1', { p_stay_key: sk, p_request_key: k, p_answer: v || null }); }
  // The guest in the house, as one row, when the Next card leads (the arrival is today or tomorrow and they leave that day). Tap opens their guest card.
  function V7_leaving(cg, n) { var p = state.payload; return !!(cg && n && n.checkin_date && cg.checkout_date && cg.checkout_date <= n.checkin_date && CS.T_nextOpen(p, p.today)); }
  // A row that never folds (something on it is due today): the same look as TC_dis, open, no chevron.
  function V7_pin(key, icon, title, line, body, tone) { return '<div class="TC_dis TC_pin" data-tc="' + key + '"><div class="TC_lr"><span class="TC_ico' + (tone ? ' TC_ico-' + tone : '') + '">' + ICON(icon, 's16') + '</span><span class="TC_m"><b>' + esc(title) + '</b>' + (line ? '<span>' + esc(line) + '</span>' : '') + '</span></div><div class="TC_body">' + body + '</div></div>'; }
  // v6 motion: play a one-shot class again on an element that stays on the page (a count that changed in place).
  function M_replay(el, cls) { if (!el || !el.classList) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
  // One-off draws (the Today ready ring, the Manage charts) play once per screen visit, never again on a refresh or a redraw. The markup always holds
  // the final state, so a failed script or Reduce Motion shows it at once. route() starts a new visit; the Manage module uses the same clock through
  // window.CS_MO.
  var MO = (function () {
    var last = {};
    function ok() { try { return typeof window.requestAnimationFrame === 'function' && !!window.matchMedia && !window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }
    function reset(pre) { Object.keys(last).forEach(function (k) { if (k.indexOf(pre) === 0) delete last[k]; }); }
    function play(key, v, span) { var r = last[key], n = Date.now(); if (!r || r.v !== v) r = last[key] = { v: v, from: r ? r.v : null, t: n }; if (!ok()) return null; var e = n - r.t; return e < span ? { e: e, from: r.from } : null; }
    var api = { ok: ok, reset: reset, play: play };
    try { window.CS_MO = api; } catch (e) { /* no window */ }
    return api;
  })();
  // 23 Dec 2026: a tick the server did not take (no signal) stayed on this phone alone and was gone after a refresh, while the screen said sent. Now it is put back
  // and said so. An older server without the function keeps ticks on the device, as before. Answers true when it is saved.
  function V7_send(sk, id, on, draw) {
    return V7_srv('staff_prep_tick_v1', { p_stay_key: sk, p_item_id: id, p_done: on }).then(function (d) {
      if (d || V7S.off || !sb) return true;
      var key = 'cs-prep-' + sk, tk = V7_get(key); if (!!tk[id] === on) { if (on) delete tk[id]; else tk[id] = 1; V7_put(key, tk); } // unless it was changed again since
      E_vibe('error'); toast('Not saved. Check your signal and try again.'); draw(); return false;
    });
  }
  function V7_tick(t) {
    var sk = t.getAttribute('data-stay'), id = t.getAttribute('data-id'), key = 'cs-prep-' + sk, tk = V7_get(key); if (!sk || !id) return;
    E_vibe('tap'); if (t.checked) tk[id] = 1; else delete tk[id]; V7_put(key, tk); V7_send(sk, id, !!t.checked, function () { if (current === 'home') renderHome(); }); // saved with the migration 20261215000000_v7_today_marks; the device keeps it too
    var p = state.payload, g = p && [p.next_guest, p.current_guest].filter(function (x) { return x && CS.V7_stayKey(x) === sk; })[0], row = t.closest && t.closest('.TC_dis'), s = row && row.querySelector('.TC_m > span');
    if (g && row) RC_afterTick(g, row);
    if (g && t.closest) S7_afterTick(g, t.closest('.S7_card')); // 3.7.0: the To do and Get ready cards
  }
  // The House row: water and power notices from today to the end of the stay.
  function V7_houseItems(n) { var p = state.payload, v = A_notices(), a = p.today < n.checkin_date ? p.today : n.checkin_date, b = n.checkout_date || n.checkin_date; return ((v && v.list) || []).filter(function (x) { return (x.type === 'water' || x.type === 'power') && x.key !== 'rain-watch' && x.date && x.date >= a && x.date <= b; }); }
  function S7_doorRow(g) { var row = role() === 'cleaner' ? DC_gline(g) : ''; return row ? '<div class="G5_grp DC_glg" role="group" aria-label="Door code">' + row + '</div>' : ''; } // 3.11.21: the cleaner's Today guest cards, view only
  function S7_stayChip(cg) { return '<span class="S7_gchip S7_gnow' + (A_isIn(cg) ? ' S7_gin' : '') + '">' + esc(A_dayOne(cg) || 'Staying now') + '</span>'; }
  function V7_stayCard(cg) {
    var p = state.payload, out = CS.fmtTime(cg.checkout_time) || A_houseT().outLabel, cnt = CS.stayGuestCount(cg, p.today, CS.canSeeGuestContact(role())), comp = cnt > 1 ? ' \u00b7 with ' + CS.plural(cnt - 1, 'companion') : '';
    var late = CS.FT_chips(cg, 'out', A_houseT()).length > 0, left = V7_leftAt(cg), line = left ? 'Left at ' + left + comp : (late ? 'Late check-out, leaves ' : 'Leaves ') + (cg.checkout_date === p.today ? 'today' : TC_whenDay(cg.checkout_date, p.today)) + ' ' + out + comp, f = R5_leadFace(cg, 68) || A_face(cg, 68), door = S7_doorRow(cg); // 3.8.3 (board): late check-out says so
    return '<section class="card A_card F_span S7_staycard' + (A_isIn(cg) ? ' S7_isin' : '') + '" aria-label="' + esc(A_dayOne(cg) || 'Staying now') + '">' + S7_stayChip(cg) + '<a class="S7_stay" href="#calendar/house" aria-label="' + esc((A_dayOne(cg) || 'Staying now') + ': ' + S7_first(cg) + '. ' + line + '. Open the guest card') + '"><span class="S7_sph">' + (f || '<span class="S7_sini" aria-hidden="true">' + A_inits(cg.guest_name || 'Guest') + '</span>') + '</span><span class="TC_m"><b>' + esc(S7_first(cg) || 'Guest') + '</b><span class="num">' + esc(line) + '</span></span>' + ICON('chev', 's16') + '</a>' + door + '</section>'; // 3.8.6: no Staying names row; the names show on the guest line
  }
  // The glass action bar on the staff Today: Mark room ready opens the cleaning checklist, whose finish is the room-ready status the admin ring reads (cleaning_progress_v1, cs-clean-done).
  // Room ready as one tap (and its undo) once the server has the field (staff_room_ready_v1, migration 20261215000000_v7_today_marks, seen through the marks read).
  // An older server keeps today's bar: it opens the checklist and shows Room ready once the checklist says the clean is done.
  function V7_bar() {
    var p = state.payload; if (state.layout !== 'staff' || !p || CS.isSupplies(role())) return '';
    var ds = dayStatusOf(p.today), d = doorDef('checklist'); if (!ds || !(ds.out || ds.arrive) || !d || !CS.doorAllowed('checklist', role())) return '';
    var dl = CS.doorLink('checklist', d.url, location.origin, trustOn);
    if (V7S.roomOk && !V7S.off && !state.cleanDone) {
      var on = !!(V7S.room && V7S.room.day === p.today);
      return '<div class="V7_bar" role="region" aria-label="Room">' + (on ? '<p class="V7_rdone" role="status">' + ICON('check', 's16') + '<span>Room ready</span><button class="TC_lnk V7_rundo" type="button" data-act="v7-room" data-v="">Undo</button></p>'
        : '<button class="btn btn-primary btn-block V7_rbtn" type="button" data-act="v7-room" data-v="1">Mark room ready</button>') + '</div>';
    }
    return '<div class="V7_bar" role="region" aria-label="Room">' + (state.cleanDone ? '<p class="V7_rdone" role="status">' + ICON('check', 's16') + '<span>Room ready</span></p>'
      : '<a class="btn btn-primary btn-block V7_rbtn" href="' + esc(dl.href) + '"' + (dl.external ? ' target="_blank" rel="noopener"' : '') + '>Mark room ready</a>') + '</div>';
  }
  function V7_roomSet(on) {
    var p = state.payload; if (!p) return Promise.resolve(false); var was = V7S.room;
    V7S.room = on ? { day: p.today, at: new Date().toISOString() } : null; V7S.saving = true; renderHome();
    return V7_srv('staff_room_ready_v1', { p_day: p.today, p_ready: on }).then(function (d) { // 3.8.0: the answer (saved or not) goes back to the Unit status card's Undo
      V7S.saving = false; if (d && current === 'home') renderHome();
      if (d) { if (on) E_vibe('tap'); if (DC() && DC().fresh) DC().fresh(); return true; } // door codes (draft): unit ready moves the code's start; read it again
      V7S.room = was; if (current === 'home') renderHome(); if (!V7S.off) toast('Not saved. Try again.'); // an older server: the bar goes back to the checklist, silently
      return false;
    });
  }
  // ---- Ready for the next booking (17 Dec boards Main, Cleaner, Request, Admin, Flow, Returning, Ask, Tour). Prefix RC_ (the tour WN_).
  // The Prepare row is the checklist (no second card): perks, from last stay, extra items, before arrival, then the standard set folded. Request extra items replaces Remind
  // about supplies; the owner and admins answer Extra items requested on Today; the guest card says the perks and Last time; Anything else asks what staff prepared.
  // Every server read is feature-detected: a missing function (CS.V7_absent) or an empty answer turns that read off for the session, silently, like V7_pull.
  // Kept on the phone: the per-stay tick ids (V7_put) and the inventory's own signed photo links (I_pu_v1). Requests, memory and answers stay in memory for the visit.
  var RCS = RC_fresh();
  function RC_fresh() { return { off: {}, cat: null, catAt: 0, catBusy: false, reqs: null, mine: null, reqAt: 0, reqBusy: false, mem: {}, ans: {}, myAns: {}, busy: {}, pu: null, signBusy: false, hid: {}, undo: {}, undoN: 0, edLog: {}, drawn: {}, edit: false, sel: {}, rmIds: [] }; }
  function RC_call(name, args, key) {
    if (RCS.off[key] || !sb || typeof sb.rpc !== 'function') return Promise.resolve(null);
    var pr; try { pr = Promise.resolve(sb.rpc(name, args)); } catch (e) { pr = Promise.resolve({ error: e }); }
    return pr.then(function (r) {
      if (!r || r.error) { if (r && r.error && CS.V7_absent(r.error)) RCS.off[key] = true; return null; }
      if (r.data == null) { RCS.off[key] = true; return null; } // an empty answer: nothing behind the name yet
      return r.data;
    }, function () { return null; });
  }
  function RC_redraw() { if (current === 'home' && state.layout) renderHome(); }
  function RC_needCat(then) {
    if (RCS.catBusy || RCS.off.cat || (RCS.cat && Date.now() - RCS.catAt < 300000)) return;
    RCS.catBusy = true;
    RC_call('get_inventory_catalogue_v1', { p_property_id: pid() }, 'cat').then(function (d) {
      RCS.catBusy = false; RCS.catAt = Date.now(); var c = CS.RC_catalogue(d); if (!c) return;
      RCS.cat = c; RC_sign(); if (then) then(); else RC_redraw();
    });
  }
  function RC_needReqs() {
    if (RCS.reqBusy || RCS.off.req || (RCS.reqs && Date.now() - RCS.reqAt < 60000)) return;
    RCS.reqBusy = true;
    Promise.all([RC_call('item_requests_v1', { p_property_id: pid(), p_scope: 'mine' }, 'req'), RC_call('item_requests_v1', { p_property_id: pid(), p_scope: 'open' }, 'req')]).then(function (a) {
      RCS.reqBusy = false; RCS.reqAt = Date.now(); var m = CS.RC_requests(a[0]), o = CS.RC_requests(a[1]); if (!m && !o) return;
      RCS.mine = m || []; RCS.reqs = o || []; RC_redraw();
    });
  }
  // One read per stay per visit: the returning-guest memory and the Anything else answers.
  function RC_need(sk) {
    RC_needCat(); RC_needReqs();
    if (!RCS.off.mem && !Object.prototype.hasOwnProperty.call(RCS.mem, sk)) { RCS.mem[sk] = null; RC_call('guest_prep_memory_v1', { p_property_id: pid(), p_stay_key: sk }, 'mem').then(function (d) { var m = CS.RC_memory(d); if (m) { RCS.mem[sk] = m; RC_redraw(); } }); }
    if (!RCS.off.ans && !Object.prototype.hasOwnProperty.call(RCS.ans, sk)) { RCS.ans[sk] = null; RC_call('stay_prep_answers_v1', { p_property_id: pid(), p_stay_key: sk }, 'ans').then(function (d) { var l = CS.RC_answers(d); if (l) { RCS.ans[sk] = l; RC_redraw(); } }); }
  }
  // Returning board: a line an owner or admin left out (guest_prep_memory_hide_v1) is gone from this visit at once; the server leaves it out of every later stay.
  function RC_memOf(sk) {
    var m = RCS.mem[sk], h = RCS.hid[sk]; if (!m || !h) return m || null;
    return { returning: m.returning, vip: m.vip, last: m.last, items: m.items.filter(function (x) { return !h[x.label.toLowerCase()]; }) };
  }
  function RC_canHide() { return CS.canSeeGuestContact(role()) && !RCS.off.hide; }
  function RC_memHide(sk, label, off) {
    var h = RCS.hid[sk] || (RCS.hid[sk] = {}), k = String(label || '').toLowerCase(); if (!k) return;
    if (off) delete h[k]; else h[k] = 1; RC_redraw();
  }
  function RC_hide(sk, label) {
    var m = RCS.mem[sk], x = m && m.items.filter(function (i) { return i.label.toLowerCase() === String(label || '').toLowerCase(); })[0]; if (!x || !RC_canHide()) return;
    RC_memHide(sk, x.label); E_vibe('tap');
    var id = 'u' + (++RCS.undoN); RCS.undo[id] = { sk: sk, label: x.label };
    toast('Left out. It will not come back for this guest.', { act: 'rc-unhide', task: id, text: 'Undo', label: 'Undo: keep ' + x.label, ms: 10000 });
    Promise.resolve().then(function () { return sb.rpc('guest_prep_memory_hide_v1', { p_property_id: pid(), p_stay_key: sk, p_label: x.label }); }).then(function (r) {
      if (!r || (r.error && CS.V7_absent(r.error)) || (!r.error && r.data == null)) { RCS.off.hide = true; delete RCS.undo[id]; RC_memHide(sk, x.label, true); toast('Available after the next update.'); return; }
      if (r.error || (r.data && r.data.ok === false)) throw r.error || r.data;
    }).catch(function (e) { delete RCS.undo[id]; RC_memHide(sk, x.label, true); E_vibe('error'); toast(e && e.code === '42501' ? 'Only an owner or admin can leave a line out.' : 'That did not save. Check your signal and try again.'); });
  }
  function RC_unhide(id) {
    var u = RCS.undo[id]; if (!u) return; delete RCS.undo[id];
    RC_memHide(u.sk, u.label, true); E_vibe('tap');
    Promise.resolve().then(function () { return sb.rpc('guest_prep_memory_unhide_v1', { p_property_id: pid(), p_stay_key: u.sk, p_label: u.label }); }).then(function (r) {
      if (!r || r.error || (r.data && r.data.ok === false) || r.data == null) throw r && r.error || {};
      toast('Back on the list.');
    }).catch(function () { RC_memHide(u.sk, u.label); E_vibe('error'); toast('That did not save. Check your signal and try again.'); });
  }
  // Item photos: the same signed links the Inventory screen keeps (I_pu_v1, 6 days); paths not signed yet are signed once per visit through upload-photo.
  var RC_STALE = 6 * 86400000;
  function RC_pu() {
    if (RCS.pu) return RCS.pu; var o = {}, ls = store('localStorage');
    try { var v = ls ? JSON.parse(ls.getItem('I_pu_v1') || 'null') : null; if (v && typeof v === 'object') o = v; } catch (e) { o = {}; }
    return (RCS.pu = o);
  }
  function RC_url(path) { var c = path && RC_pu()[path]; return c && typeof c.url === 'string' && /^https:\/\//.test(c.url) && Date.now() - c.at < RC_STALE ? c.url : ''; }
  function RC_sign() {
    if (DEMO || RCS.signBusy || RCS.off.sign || !RCS.cat || !sb || !sb.functions || typeof sb.functions.invoke !== 'function') return;
    var paths = RCS.cat.filter(function (c) { return c.photo && !RC_url(c.photo); }).map(function (c) { return c.photo; }).slice(0, 200); if (!paths.length) return;
    RCS.signBusy = true;
    Promise.resolve().then(function () { return sb.functions.invoke('upload-photo', { body: { purpose: 'inventory', action: 'sign', propertyId: pid(), paths: paths } }); }).then(function (r) {
      var urls = r && !r.error && r.data && r.data.urls; if (!urls) { RCS.off.sign = true; return; }
      var pu = RC_pu(), now = Date.now(); Object.keys(urls).forEach(function (p) { if (typeof urls[p] === 'string') pu[p] = { url: urls[p], at: now }; });
      try { var ls = store('localStorage'); if (ls) ls.setItem('I_pu_v1', JSON.stringify(pu)); } catch (e) { /* kept for this visit */ }
      RC_redraw(); if (RC_isReqSheet(state.sheet)) RC_reqList();
    }, function () { RCS.off.sign = true; }).then(function () { RCS.signBusy = false; });
  }
  // 48 px: the item's photo (a tap shows it large, pinch to zoom) or its emoji.
  function RC_thumb(x) {
    var u = x.photo ? RC_url(x.photo) : '';
    return u ? '<button class="RC_th" type="button" data-act="rc-zoom" data-src="' + esc(u) + '" data-alt="' + esc(x.title) + '" aria-label="' + esc('Show ' + x.title + ' large') + '"><img src="' + esc(u) + '" alt="" width="48" height="48" loading="lazy" decoding="async"></button>'
      : '<span class="RC_th" aria-hidden="true">' + esc(x.em || CS.RC_emoji(x.title)) + '</span>';
  }
  function RC_mineIds() { var m = {}; (RCS.mine || []).forEach(function (r) { m[r.id] = 1; }); return m; }
  function RC_guestBySk(sk) { var p = state.payload; return p ? [p.next_guest, p.current_guest].filter(function (g) { return g && CS.V7_stayKey(g) === sk; })[0] || null : null; }
  function RC_nextGuest() { var p = state.payload, np = p && CS.nextPrep(p, p.today); return np ? np.guest : p && p.next_guest || null; }
  // One team's list for a stay: {groups, short, count, ticks, sk}
  function RC_view(n, lane, all) { // all: keep this person's own requests on the other team's list too
    var p = state.payload, sk = CS.V7_stayKey(n), ticks = V7_get('cs-prep-' + sk), tasks = lane === 'C' ? CS.V7_prepare(n, (A_notices() || {}).list, p.today, role()) : [];
    var gr = CS.RC_withPhotos(CS.RC_groups({ g: n, lane: lane, sk: sk, ticks: ticks, tasks: tasks, mem: RC_memOf(sk), reqs: RCS.reqs, mine: all ? {} : RC_mineIds(), cat: RCS.cat }), RCS.cat);
    var sh = lane === 'L' ? CS.RC_short(gr, RCS.cat) : [];
    return { groups: gr, short: sh, count: CS.RC_count(gr, ticks, lane, sh), ticks: ticks, sk: sk, lane: lane };
  }
  function RC_gid(v, gr) { return v.lane + '-' + gr.key + (gr.req ? '-' + gr.req : ''); }
  function RC_tk(x, v) {
    return '<label class="TC_tk RC_tk"><input type="checkbox" class="TC_cb" data-act="v7-tick" data-stay="' + esc(v.sk) + '" data-id="' + esc(x.id) + '"' + (v.ticks[x.id] ? ' checked' : '') + '><span class="TC_box" aria-hidden="true">' + ICON('check', 's16') + '</span>' +
      (x.grp === 'task' ? '' : RC_thumb(x)) + '<span class="TC_tt">' + (x.tag ? '<span class="TC_tag TC_tag-' + esc(x.src) + '">' + esc(x.tag) + '</span>' : '') + '<b>' + esc(x.title) + (x.qty > 1 && !/\u00d7/.test(x.title) ? ' \u00d7' + x.qty : '') + '</b>' + RC_subHtml(x, v) + '</span></label>'; // 3.8.3 (board): the amount is part of the title (Extra towels \u00d72), not a number on the right
  }
  // Owner and admin only (board Returning): leave this line out of this guest's later stays. Undo sits in the toast.
  // A row's second line. The cleaner's standard rows (board 10): Packed (the supplies tick, in the done colour) or Not packed.
  function RC_subHtml(x, v) { var pk = CS.RC_packed(x, v.ticks); return pk ? '<span' + (pk === 'Packed' ? ' class="RC_st-ok"' : '') + '>' + esc(pk) + '</span>' : x.sub ? '<span>' + esc(String(x.sub).replace(/^The cleaner\b/, S7_capWho('staff')).replace(/^(Supplies|Laundry)\b/, S7_capWho('supplies'))) + '</span>' : ''; } // 3.9.0: the registered names
  function RC_outBtn(x, v) { return '<button class="TC_lnk" type="button" data-act="rc-hide" data-stay="' + esc(v.sk) + '" data-v="' + esc(x.title) + '" aria-label="' + esc('Leave ' + x.title + ' out of later stays') + '">' + ICON('x', 's16') + 'Leave one out</button>'; }
  function RC_groupsHtml(v) {
    return v.groups.map(function (gr) {
      var gid = RC_gid(v, gr), cnt = CS.RC_groupCount(gr, v.ticks), out = gr.key === 'mem' && RC_canHide() && (v.lane === 'L' || CS.RC_lane(role()) !== 'both'), rows = '<div class="TC_prep">' + gr.items.map(function (x) { return RC_tk(x, v) + (out ? RC_outBtn(x, v) : ''); }).join('') + '</div>';
      if (gr.fold) return '<details class="RC_fold" data-rc="' + esc(gid) + '"' + (state.rcOpen && state.rcOpen[gid] ? ' open' : '') + '><summary class="RC_fsum"><span class="TC_tt"><b>' + esc(gr.title) + '</b><span class="num" data-rcg="' + esc(gid) + '">' + esc(cnt) + '</span></span>' + ICON('chevdown', 's16') + '</summary>' + rows + '</details>'; // board 10: folded, one line with the count; open, the rows only
      return '<div class="RC_grp RC_g-' + gr.key + (gr.guest ? ' RC_g-guest' : '') + '" role="group" aria-label="' + esc(gr.title) + '"><p class="RC_gh">' + (gr.key === 'perk' ? ICON('crown', 's16') : gr.key === 'req' ? ICON('send', 's16') : gr.key === 'mem' ? ICON('repeat', 's16') : gr.key === 'add' ? ICON('plus', 's16') : ICON('clock', 's16')) + '<span>' + esc(gr.title) + (gr.aside ? ' <span class="RC_ga num">' + esc(gr.aside) + '</span>' : '') + '</span><span class="RC_gn num" data-rcg="' + esc(gid) + '">' + esc(cnt) + '</span></p>' +
        (gr.note ? '<p class="RC_gnote">' + esc(gr.note) + '</p>' : '') + rows + (v.acts && gr.key === 'req' ? RC_reqActs(gr.req) : '') + '</div>';
    }).join('');
  }
  // audit Dec 22: everything supplies packs for this stay, what was asked for first, then the standard set, then the perks and what this guest had before. The ID line only informs, so it stays out.
  function RC_packList(v) {
    var out = []; [['req', 'add'], ['std'], ['perk'], ['mem']].forEach(function (ks) { v.groups.forEach(function (gr) { if (ks.indexOf(gr.key) >= 0) gr.items.forEach(function (x) { if (x.title && x.key !== 'id') out.push(x); }); }); }); return out;
  }
  // The supplies hand-off, said on the cleaner's and the owner's list: when, and what supplies left unticked.
  function RC_readyNote(v, n) {
    var vL = RC_view(n, 'L', true); // the cleaner's own ask counts as short too
    var rd = CS.RC_readyAt(v.ticks); if (!rd) return '';
    var miss = RC_packList(vL).filter(function (x) { return !vL.ticks[x.id]; }).map(function (x) { return x.title; });
    return '<p class="RC_note RC_ok" role="status">' + ICON('check', 's16') + '<span>' + esc((S7.names && S7.names.supplies ? 'Packed by ' + S7.names.supplies + ' at ' : 'Supplies ready at ') + rd.clock + (state.payload && rd.day !== state.payload.today ? ', ' + CS.dayLabel(rd.day) : '') + '.') + (miss.length ? ' <b>' + esc('Short: ' + CS.RC_names(miss, 3) + '.') + '</b>' : '') + '</span></p>';
  }
  function RC_shortHtml(v, n) { return v.short.length ? '<p class="RC_note RC_warn">' + ICON('alert', 's16') + '<span>' + esc(CS.RC_shortNote(v.short[0], CS.tierLabel(n.tier))) + '</span></p>' : ''; }
  // Anything else for <first name>? (board Ask): what this person said, or the ask.
  function RC_askRow(n, sk, board) { // board (3.8.3, CleanerToday): camera tile, a short line, a chevron
    var nm = S7_first(n) === 'the guest' ? 'this guest' : S7_first(n), said = RCS.myAns[sk];
    return '<button class="RC_ask' + (board ? ' RC_askb' : '') + '" type="button" data-act="ask-open" data-stay="' + esc(sk) + '"><span class="TC_ico">' + ICON(board ? 'camera' : 'note', 's16') + '</span><span class="TC_m"><b>' + esc('Anything else for ' + nm + '?') + '</b><span>' + esc(said ? 'You said: ' + said : board ? 'Add a photo or a short note' : 'Tell the team what you packed') + '</span></span>' + (board ? ICON('chev', 's16') : '<span class="RC_add">Add</span>') + '</button>';
  }
  function RC_ansHtml(sk) {
    var l = RCS.ans[sk] || []; if (!l.length) return '';
    return '<div class="RC_grp RC_g-ans" role="group" aria-label="What the team prepared"><p class="RC_gh">' + ICON('note', 's16') + '<span>Anything else</span></p>' + l.slice(0, 6).map(function (a) {
      return '<p class="RC_ans"><b>' + esc(a.who + (a.mode === 'prepared' ? ' prepared' : ' will prepare')) + '</b><span>' + esc(CS.RC_answerLine(a)) + '</span></p>';
    }).join('') + '</div>';
  }
  function RC_reqTicked(r, ticks) { var re = new RegExp('(^|:)r:' + String(r.id).replace(/[^0-9A-Za-z_-]/g, '') + ':'); return Object.keys(ticks || {}).some(function (k) { return ticks[k] && re.test(k); }); }
  function RC_reqNames(r) { return r.items.map(function (x, i) { return (i ? CS.RC_lf(x.name) : x.name) + (x.qty > 1 ? ' \u00d7' + x.qty : ''); }).join(', '); }
  // My requests (board Cleaner): what I asked for this stay, with where it stands on its own line.
  function RC_mineHtml(sk, ticks) {
    var day = 2 * 86400000, l = (RCS.mine || []).filter(function (r) { return (!r.stay || r.stay === sk) && (r.status === 'open' || Date.now() - Date.parse(r.resolvedAt || r.at) < day); }).slice(0, 5); if (!l.length) return '';
    var other = RC_teamName(CS.RC_otherRole(role())); // 3.8.1: the registered name of the other team, else the role word
    return '<div class="RC_grp RC_g-mine" role="group" aria-label="My requests"><p class="RC_gh">' + ICON('send', 's16') + '<span>My requests</span></p>' + l.map(function (r) {
      var st = CS.RC_reqStatus(r, { mine: true, ticked: RC_reqTicked(r, ticks), by: other });
      return '<div class="RC_req"><span class="RC_th" aria-hidden="true">' + esc(CS.RC_emoji(r.items[0].name)) + '</span><span class="TC_tt"><b>' + esc(RC_reqNames(r)) + '</b>' + (r.at ? '<span>' + esc('Sent ' + CS.H_clock12(r.at)) + '</span>' : '') + '<span class="RC_st RC_st-' + st.tone + '">' + esc(st.text) + '</span></span></div>';
    }).join('') + '</div>';
  }
  // The Prepare row's line and body for this role. null: nothing to show (owner and admin with an empty list).
  function RC_prep(n) {
    var lane = CS.RC_lane(role()), sk = CS.V7_stayKey(n); RC_need(sk);
    var vL = RC_view(n, 'L');
    if (lane === 'both') {
      var vC = RC_view(n, 'C'), sh = RC_sharedReqs(vL, vC);
      if (state.rcEdit === sk) return { edit: true, line: 'For ' + RC_first(n) + ' only', body: RC_editHtml(n, sk, vL, vC) };
      if (!vL.count.total && !vC.count.total && !(RCS.ans[sk] || []).length && !CS.canSeeGuestContact(role())) return null;
      var openN = (RCS.reqs || []).filter(function (r) { return r.status === 'open' && r.stay === sk; }).length, owner = CS.canSeeGuestContact(role());
      return { line: RC_bothLine(vL, vC) + (openN ? ' · ' + CS.plural(openN, 'request') + ' open' : ''), body: (owner ? '<div class="TC_btns RC_top">' + RC_greqBtn(sk, 'btn btn-secondary TC_btn') + '<button class="btn btn-secondary TC_btn" type="button" data-act="ed-open" data-stay="' + esc(sk) + '">' + ICON('note', 's16') + 'Edit list</button></div>' : '') +
        RC_readyNote(vC, n) + RC_shortHtml(vL, n) + '<div class="TC_prep RC_list" role="group" aria-label="Prepare before arrival">' +
        '<p class="RC_lane">' + esc(RC_laneWord('supplies')) + ' <span class="num" data-rcg="L-all">' + esc(vL.count.done + ' of ' + vL.count.total) + '</span></p>' + RC_groupsHtml(RC_noStd(vL, sh)) +
        '<p class="RC_lane">' + esc(RC_laneWord('staff')) + ' <span class="num" data-rcg="C-all">' + esc(vC.count.done + ' of ' + vC.count.total) + '</span></p>' + RC_groupsHtml(RC_noStd(vC, sh)) + RC_reqBoth(vL, vC, sh) + RC_addBoth(vL, vC) + RC_stdBoth(vL, vC) + '</div>' + RC_ansHtml(sk) +
        (R6_OFF ? '' : '<p class="help RC_help">You can tick for them too.</p>') };
    }
    var v = lane === 'L' ? vL : RC_view(n, 'C'), rd = CS.RC_readyAt(v.ticks), acts = '';
    if (lane === 'L') acts = rd ? '<p class="RC_note RC_ok" role="status">' + ICON('check', 's16') + '<span>' + esc('Supplies ready at ' + rd.clock + '.') + '</span><button class="TC_lnk" type="button" data-act="rc-ready" data-stay="' + esc(sk) + '" data-v="">Undo</button></p>'
      : '<button class="btn btn-primary btn-block RC_go" type="button" data-act="rc-ready" data-stay="' + esc(sk) + '" data-v="1">' + esc('Mark ready and tell ' + S7_who('staff')) + '</button>';
    else {
      var sd = v.groups.filter(function (gr) { return gr.key === 'std'; }).reduce(function (a, gr) { return a.concat(gr.items); }, []), miss = sd.filter(function (x) { return !v.ticks[x.id]; });
      if (rd && miss.length && miss.length < sd.length) acts = '<button class="btn btn-primary btn-block RC_go" type="button" data-act="rc-short" data-stay="' + esc(sk) + '">' + esc('Tell ' + S7_who('supplies') + ': ' + miss.length + ' short') + '</button>';
    }
    acts += '<button class="btn btn-secondary btn-block RC_go" type="button" data-act="ireq-open">' + ICON('send', 's16') + 'Request extra items</button>';
    return { line: v.count.total ? v.count.line : 'Nothing to tick yet', body: (lane === 'C' ? RC_readyNote(v, n) : RC_shortHtml(v, n)) + (v.groups.length ? '<div class="TC_prep RC_list" role="group" aria-label="Prepare before arrival">' + RC_groupsHtml(v) + '</div>' : '') +
      RC_askRow(n, sk) + RC_mineHtml(sk, v.ticks) + '<div class="RC_acts">' + acts + '</div>' };
  }
  // Owner and admin (board 10): the lanes keep their perks and requests; the standard set is one list with two tick columns, Packed (supplies, L:s:<id>) and Set out (the cleaner, s:<id>).
  // A request that is on both lanes (a guest request, or another admin's) is drawn once, in two columns like the standard set.
  function RC_sharedReqs(vL, vC) { var c = {}, m = {}; vC.groups.forEach(function (gr) { if (gr.key === 'req') c[gr.req] = 1; }); vL.groups.forEach(function (gr) { if (gr.key === 'req' && c[gr.req]) m[gr.req] = 1; }); return m; }
  function RC_noStd(v, shared) { return { groups: v.groups.filter(function (gr) { return gr.key !== 'std' && gr.key !== 'add' && !(gr.key === 'req' && shared && shared[gr.req]); }), ticks: v.ticks, sk: v.sk, lane: v.lane, short: v.short, count: v.count, acts: true }; }
  function RC_twoCol(gL, gC, vL, vC, cls, icon, aside, match, tail) {
    var byKey = {}; gC.items.forEach(function (x, i) { byKey[match(x, i)] = x; });
    var cb = function (x, v, who) { return '<label class="RC_col"><input type="checkbox" class="TC_cb" data-act="v7-tick" data-stay="' + esc(v.sk) + '" data-id="' + esc(x.id) + '"' + (v.ticks[x.id] ? ' checked' : '') + ' aria-label="' + esc(who + ': ' + x.title) + '"><span class="TC_box" aria-hidden="true">' + ICON('check', 's16') + '</span></label>'; };
    return '<div class="RC_grp ' + cls + (gL.guest ? ' RC_g-guest' : '') + '" role="group" aria-label="' + esc(gL.title) + '"><p class="RC_gh">' + ICON(icon, 's16') + '<span>' + esc(gL.title) + (aside ? ' <span class="RC_ga num">' + esc(aside) + '</span>' : '') + '</span><span class="RC_cols" aria-hidden="true"><span>Packed</span><span>Set out</span></span></p><div class="TC_prep">' + gL.items.map(function (x, i) {
      var c = byKey[match(x, i)];
      return '<div class="TC_tk RC_tk RC_two">' + RC_thumb(x) + '<span class="TC_tt"><b>' + esc(x.title) + '</b><span class="num">' + esc(String(x.qty)) + '</span></span>' + cb(x, vL, 'Packed by ' + S7_who('supplies')) + (c ? cb(c, vC, 'Set out by ' + S7_who('staff')) : '<span class="RC_col"></span>') + '</div>';
    }).join('') + '</div>' + (tail || '') + '</div>';
  }
  function RC_reqBoth(vL, vC, shared) {
    var byReq = {}; vC.groups.forEach(function (gr) { if (gr.key === 'req') byReq[gr.req] = gr; });
    return vL.groups.filter(function (gr) { return gr.key === 'req' && shared[gr.req]; }).map(function (gr) { return RC_twoCol(gr, byReq[gr.req], vL, vC, 'RC_g-req', 'send', gr.aside, function (x, i) { return i; }, RC_reqActs(gr.req)); }).join('');
  }
  function RC_stdBoth(vL, vC) {
    var sL = vL.groups.filter(function (gr) { return gr.key === 'std'; })[0], sC = vC.groups.filter(function (gr) { return gr.key === 'std'; })[0]; if (!sL || !sC) return '';
    return RC_twoCol(sL, sC, vL, vC, 'RC_g-std', 'box', '', function (x) { return x.itemId; });
  }
  // Dec 18 (board 13): what an owner or admin added for this stay, Packed and Set out like the standard set.
  function RC_addBoth(vL, vC) {
    var aL = vL.groups.filter(function (gr) { return gr.key === 'add'; })[0], aC = vC.groups.filter(function (gr) { return gr.key === 'add'; })[0]; if (!aL || !aC) return '';
    return RC_twoCol(aL, aC, vL, vC, 'RC_g-add', 'plus', '', function (x) { return x.ek; });
  }
  // Dec 18: an open request on the owner's Prepare list carries its own Done and Can't get (the Extra items card then leaves it out).
  function RC_reqActs(id) {
    var r = (RCS.reqs || []).filter(function (x) { return x.id === id; })[0]; if (!r || r.status !== 'open') return '';
    if (state.rcEdit || TC_isOpen('prep', false)) RCS.drawn[id] = 1; var busy = !!RCS.busy[id]; // folded Prepare: the Extra items card still shows it
    return '<div class="TC_ans RC_ians RC_inl"><button class="btn btn-primary RC_ab" type="button" data-act="ireq-done" data-id="' + esc(id) + '"' + (busy ? ' disabled' : '') + '>Done</button><button class="btn btn-secondary RC_ab" type="button" data-act="ireq-no" data-id="' + esc(id) + '"' + (busy ? ' disabled' : '') + '>Can\u2019t get</button></div>';
  }
  function RC_laneWord(k) { var n = S7.names && S7.names[k]; return n || (k === 'supplies' ? 'Supplies' : 'Cleaner'); } // 3.9.0: the registered account's name, else the lane's word
  function RC_bothLine(vL, vC) { return RC_laneWord('supplies') + ' ' + vL.count.done + ' of ' + vL.count.total + ' · ' + RC_laneWord('staff') + ' ' + vC.count.done + ' of ' + vC.count.total; } // 3.9.0: names from the registered accounts
  // After a tick: the row's line and each group's count change in place (no redraw under the finger).
  function RC_afterTick(g, row) {
    var lane = CS.RC_lane(role()), vL = RC_view(g, 'L'), vs = lane === 'both' ? [vL, RC_view(g, 'C')] : [lane === 'L' ? vL : RC_view(g, 'C')], s = row && row.querySelector('.TC_m > span');
    if (s) { s.textContent = lane === 'both' ? RC_bothLine(vs[0], vs[1]) : vs[0].count.total ? vs[0].count.line : 'Nothing to tick yet'; M_replay(s, 'M_pop'); }
    vs.forEach(function (v) {
      v.groups.forEach(function (gr) { var e = row && row.querySelector('[data-rcg="' + RC_gid(v, gr) + '"]'); if (e) e.textContent = CS.RC_groupCount(gr, v.ticks); });
      var a = row && row.querySelector('[data-rcg="' + v.lane + '-all"]'); if (a) a.textContent = v.count.done + ' of ' + v.count.total;
    });
  }
  // ---- Edit list (Dec 18 board 13, owner and admin): add, remove or change the count of what is left out for this one stay. Saved as marks on the stay
  // (lib RC_edits), so every phone shows the changed list. Each change waits for the server; a change that does not save goes back. Done sends one alert.
  function RC_first(n) { return String(n && n.guest_name || '').trim().split(/\s+/)[0] || 'this guest'; }
  function RC_isReqSheet(S) { return !!S && (S.kind === 'ireq' || S.kind === 'greq' || S.kind === 'edadd'); }
  function RC_eRow(sk, x, t, q, kind, q0) {
    var dis = RCS.busy.ed ? ' disabled' : '', a = ' data-stay="' + esc(sk) + '" data-t="' + esc(t) + '" data-v="' + esc(x.title) + '" data-q0="' + (q0 || 1) + '"', ctl = '';
    if (kind === 'un') ctl = '<button class="TC_lnk" type="button" data-act="ed-un"' + a + dis + '>Undo</button>';
    else if (kind !== 'ro') {
      if (kind === 'step') ctl = '<span class="RC_step" role="group" aria-label="' + esc('How many ' + x.title) + '"><button class="iconbtn RC_sb" type="button" data-act="ed-q" data-d="-1"' + a + ' aria-label="' + esc('One less ' + x.title) + '"' + (q > 1 && !dis ? '' : ' disabled') + '>' + ICON('minus', 's16') + '</button>' +
        '<span class="RC_sq num">' + q + '</span><button class="iconbtn RC_sb" type="button" data-act="ed-q" data-d="1"' + a + ' aria-label="' + esc('One more ' + x.title) + '"' + (q < 20 && !dis ? '' : ' disabled') + '>' + ICON('plus', 's16') + '</button></span>';
      ctl += '<button class="iconbtn RC_sb RC_ex" type="button" data-act="ed-x"' + a + ' aria-label="' + esc('Remove ' + x.title + ' for this stay') + '"' + dis + '>' + ICON('x', 's16') + '</button>';
    }
    return '<div class="RC_rqrow RC_erow' + (kind === 'un' ? ' RC_gone' : '') + '">' + RC_thumb(x) + '<span class="TC_tt"><b>' + esc(x.title) + '</b>' + (x.sub ? '<span>' + esc(x.sub) + '</span>' : '') + '</span>' + ctl + '</div>';
  }
  function RC_catPhoto(id) { var c = id && (RCS.cat || []).filter(function (x) { return x.id === id; })[0]; return c ? c.photo : null; }
  function RC_editHtml(n, sk, vL, vC) {
    var ed = CS.RC_edits(vL.ticks), idp = !!n.id_photo_path, gone = [], pk = {}, perks = [], rq = {}, rr = '';
    ['L', 'C'].forEach(function (ln) { CS.RC_perks(n.tier, ln, idp).forEach(function (x) { if (!pk[x.key]) { pk[x.key] = 1; perks.push(x); } }); });
    var sec = function (title, icon, rows, note) { return rows ? '<div class="RC_grp" role="group" aria-label="' + esc(title) + '"><p class="RC_gh">' + ICON(icon, 's16') + '<span>' + esc(title) + '</span></p>' + (note ? '<p class="RC_gnote">' + esc(note) + '</p>' : '') + '<div class="RC_rq">' + rows + '</div></div>' : ''; };
    var pr = perks.map(function (x) { var t = 'P' + x.key; if (ed.x[t]) { gone.push([x, t, 1]); return ''; } return RC_eRow(sk, x, t, x.qty, 'x'); }).join('');
    vL.groups.concat(vC.groups).forEach(function (gr) { if (gr.key === 'req' && !rq[gr.req]) { rq[gr.req] = 1; rr += gr.items.map(function (x) { return RC_eRow(sk, x, '', 0, 'ro'); }).join(''); } });
    var ar = ed.add.map(function (a) { var t = 'A' + a.k, x = { title: a.name, sub: a.itemId ? '' : 'Not in stock', em: CS.RC_emoji(a.name), photo: RC_catPhoto(a.itemId) }; if (ed.x[t]) { gone.push([x, t, 1]); return ''; } return RC_eRow(sk, x, t, ed.q[t] || 1, 'step', 1); }).join('');
    var sr = CS.RC_withPhotos([{ key: 'std', items: CS.RC_std(RCS.cat, 'L') }], RCS.cat)[0].items.map(function (x) { var t = 'S' + x.itemId; if (ed.x[t]) { gone.push([x, t, x.qty]); return ''; } return RC_eRow(sk, x, t, ed.q[t] || x.qty, 'step', x.qty); }).join('');
    var gr = gone.map(function (g) { return RC_eRow(sk, g[0], g[1], 0, 'un', g[2]); }).join('');
    return '<div class="RC_edh"><p class="help">' + esc('For ' + RC_first(n) + ' only. ' + S7_capWho('supplies') + ' and ' + S7_who('staff') + ' tick the list you leave here.') + '</p><button class="btn btn-primary RC_ab" type="button" data-act="ed-done" data-stay="' + esc(sk) + '"' + (RCS.busy.ed ? ' disabled' : '') + '>Done</button></div>' +
      '<div class="TC_prep RC_list RC_edit" role="group" aria-label="Edit the list for this stay">' + sec((CS.tierLabel(n.tier) || 'Guest') + ' perks', 'crown', pr) + sec('Extra items from requests', 'send', rr, 'Close these with Done or Can\u2019t get after editing.') +
      sec('Added for this stay', 'plus', ar) + sec('Standard set', 'box', sr || (RCS.cat ? '' : '<p class="help">Loading stock\u2026</p>')) + sec('Removed for this stay', 'x', gr) + '</div>' +
      '<div class="TC_btns RC_top"><button class="btn btn-secondary TC_btn" type="button" data-act="ed-add" data-stay="' + esc(sk) + '" data-v="stock">' + ICON('box', 's16') + 'From stock</button><button class="btn btn-secondary TC_btn" type="button" data-act="ed-add" data-stay="' + esc(sk) + '" data-v="type">' + ICON('plus', 's16') + 'Type an item</button></div>' +
      '<p class="help RC_help">Saved for this stay only. The standard set for every booking still lives in Inventory \u203a Left for guests. When you tap Done, ' + esc(S7_who('supplies') + ' and ' + S7_who('staff')) + ' get one alert with what you added or removed.</p>';
  }
  // What changed, per target, for the one alert on Done: {name, wasIn, wasQ, isIn, q}.
  function RC_edNote(sk, t, name, wasIn, wasQ, isIn, q) {
    var L = RCS.edLog[sk] || (RCS.edLog[sk] = {}), e = L[t] || (L[t] = { name: name, wasIn: wasIn, wasQ: wasQ }); e.isIn = isIn; e.q = q;
  }
  function RC_edSummary(sk) {
    var L = RCS.edLog[sk] || {}, out = [];
    Object.keys(L).forEach(function (t) {
      var e = L[t], n = e.q > 1 ? ' \u00d7' + e.q : '';
      if (!e.wasIn && e.isIn) out.push((t.charAt(0) === 'A' && e.wasQ === 0 ? 'Added ' : 'Put back ') + e.name + n);
      else if (e.wasIn && !e.isIn) out.push('Removed ' + e.name);
      else if (e.wasIn && e.isIn && e.wasQ !== e.q) out.push(e.name + ' ' + e.wasQ + ' to ' + e.q);
    });
    return out.join('; ').slice(0, 300);
  }
  function RC_tickIds(t) { var k = t.slice(1), c = t.charAt(0) === 'S' ? 's:' : t.charAt(0) === 'P' ? 'p:' : 'a:'; return [c + k, 'L:' + c + k]; }
  // One change: the device first (the list redraws), then each mark through staff_prep_tick_v1 in turn; a mark the server did not take goes back.
  function RC_editOp(sk, ops, after) {
    if (RCS.busy.ed || !ops.length) return false;
    if (V7S.off) { toast('Available after the next update.'); return false; }
    if (navigator.onLine === false) { toast('Editing needs a signal. Try again when you are online.'); return false; }
    var key = 'cs-prep-' + sk, tk = V7_get(key), was = ops.map(function (o) { return !!tk[o.k]; }), logWas = JSON.stringify(RCS.edLog[sk] || {});
    ops.forEach(function (o) { if (o.on) tk[o.k] = 1; else delete tk[o.k]; }); V7_put(key, tk); RCS.busy.ed = 1; E_vibe('tap'); if (after) after(); RC_redraw();
    var i = 0, next = function () {
      if (i >= ops.length) return Promise.resolve(true);
      var o = ops[i]; return V7_srv('staff_prep_tick_v1', { p_stay_key: sk, p_item_id: o.k, p_done: !!o.on }).then(function (d) { if (!d) return false; i++; return next(); });
    };
    next().then(function (ok) {
      RCS.busy.ed = 0;
      if (!ok) { // the whole change goes back: the device, Done's summary, and (best effort) the marks the server already took
        RCS.edLog[sk] = JSON.parse(logWas); var t2 = V7_get(key), back = [];
        for (var j = 0; j < ops.length; j++) { if (was[j]) t2[ops[j].k] = 1; else delete t2[ops[j].k]; if (j < i) back.push(ops[j]); }
        V7_put(key, t2); E_vibe('error'); toast('That did not save. Check your signal and try again.');
        back.reverse().reduce(function (pr, o, b) { return pr.then(function () { return V7_srv('staff_prep_tick_v1', { p_stay_key: sk, p_item_id: o.k, p_done: !!was[ops.indexOf(o)] }); }); }, Promise.resolve()).then(function () {}, function () {});
      }
      RC_redraw();
    });
    return true;
  }
  function RC_edOpen(sk) { if (!CS.canSeeGuestContact(role()) || !RC_guestBySk(sk)) return; state.rcEdit = sk; RCS.edLog[sk] = {}; (state.tcOpen || (state.tcOpen = {})).prep = true; state.tcOpen['ad-next'] = true; RC_needCat(); RC_redraw(); var h = document.querySelector('[data-act="ed-done"]'); if (h && h.focus) h.focus(); }
  function RC_edDone(sk) {
    if (RCS.busy.ed) return; state.rcEdit = null; var sum = RC_edSummary(sk); RCS.edLog[sk] = {}; RC_redraw();
    if (!sum) return;
    if (RCS.off.chg) { toast('Saved. ' + S7_capWho('supplies') + ' and ' + S7_who('staff') + ' see it on Today.'); return; }
    RC_call('prep_list_changed_v1', { p_property_id: pid(), p_stay_key: sk, p_summary: sum }, 'chg').then(function (d) { toast('Saved. ' + S7_capWho('supplies') + ' and ' + S7_who('staff') + (d && d.ok ? ' are told.' : ' see it on Today.')); });
  }
  function RC_edCur(sk, t, q0) { var tk = V7_get('cs-prep-' + sk), ed = CS.RC_edits(tk); return { tk: tk, isIn: !ed.x[t], q: ed.q[t] || q0 }; }
  function RC_edX(sk, t, name, q0, back) {
    var c = RC_edCur(sk, t, q0), ops = [{ k: 'E:x:' + t, on: !back }];
    if (!back) RC_tickIds(t).forEach(function (id) { if (c.tk[id]) ops.push({ k: id, on: false }); });
    RC_editOp(sk, ops, function () { RC_edNote(sk, t, name, c.isIn, c.q, !!back, c.q); });
  }
  function RC_edQ(sk, t, name, q0, d) {
    var c = RC_edCur(sk, t, q0), n = Math.max(1, Math.min(20, c.q + d)); if (n === c.q) return;
    var ops = [], re = new RegExp('^E:q:' + t.replace(/[^0-9A-Za-z_-]/g, '') + ':\\d+$'), nk = 'E:q:' + t + ':' + n;
    if (n !== q0) ops.push({ k: nk, on: true }); // the new count first: two marks read as the larger, never as none
    Object.keys(c.tk).forEach(function (k) { if (k !== nk && re.test(k)) ops.push({ k: k, on: false }); });
    RC_tickIds(t).forEach(function (id) { if (c.tk[id]) ops.push({ k: id, on: false }); }); // a new count is set out again
    RC_editOp(sk, ops, function () { RC_edNote(sk, t, name, true, c.q, true, n); });
  }
  function RC_rk() { var k = ''; while (k.length < 8) k += Math.random().toString(36).slice(2).replace(/[^0-9a-z]/g, ''); return k.slice(0, 8); }
  function RC_edAddOpen(sk, m) {
    if (!CS.canSeeGuestContact(role()) || !RC_guestBySk(sk)) return; if (state.sheet) closeSheet();
    openSheet('edadd', sk); var S = state.sheet; S.sel = {}; S.q = ''; S.free = ''; S.m = m === 'type' ? 'type' : 'stock'; drawSheet();
    var f = S.m === 'type' ? $('rc-free') : null; if (f && f.focus) f.focus();
    RC_needCat(function () { if (state.sheet === S) RC_reqList(); });
  }
  function RC_edAddSheet(S) {
    var n = RC_guestBySk(S.key), p = state.payload; if (!n) return '<h2 class="ttl" id="cs-h" tabindex="-1">Add to the list</h2><p class="sub">This stay is no longer on Today.</p>';
    var typed = '<div class="field"' + (S.m === 'type' ? ' style="margin-top:12px"' : '') + '><label for="rc-free">Type an item' + (S.m === 'type' ? '' : ' (optional)') + '</label><div class="input"><input id="rc-free" type="text" maxlength="80" autocomplete="off" placeholder="For example: beach towel, baby crib" value="' + esc(S.free || '') + '"></div></div>';
    var stock = '<div class="field"' + (S.m === 'type' ? '' : ' style="margin-top:12px"') + '><label for="rc-q">Search stock</label><div class="input"><input id="rc-q" type="search" autocomplete="off" enterkeyhint="search" value="' + esc(S.q || '') + '"></div></div><p class="A_label RC_lbl">From stock</p><div class="RC_rq" id="rc-list" role="group" aria-label="From stock">' + RC_reqRows(S) + '</div>';
    return '<h2 class="ttl" id="cs-h" tabindex="-1">Add to the list</h2><p class="sub" style="margin-top:6px">' + esc('For ' + RC_first(n) + ' only · arrives ' + TC_whenDay(n.checkin_date, p.today)) + '</p>' + (S.m === 'type' ? typed + stock : stock + typed) +
      '<p class="help RC_who">' + esc('It shows on both checklists as Added for this stay. ' + S7_capWho('supplies') + ' and ' + S7_who('staff') + ' are told when you tap Done on the list.') + '</p>' +
      '<button class="btn btn-primary btn-block" type="button" id="rc-send" data-act="ed-add-send"' + (RCS.busy.ed ? ' disabled' : '') + '>' + esc(RC_sendLabel(S)) + '</button>';
  }
  function RC_edAddSend() {
    var S = state.sheet; if (!S || S.kind !== 'edadd' || RCS.busy.ed) return;
    var r = CS.RC_reqItems(S.sel, S.free); if (r.err) { S.err = r.err === 'none' ? 'Pick at least one item, or type one.' : 'Up to ' + CS.RC_REQ_MAX + ' items at a time.'; sheetLive(S.err); E_vibe('error'); drawSheet(); return; }
    var sk = S.key, ops = [], notes = [];
    r.items.forEach(function (x) { var k = RC_rk(), nm = CS.RC_editName(x.name); if (!nm) return; ops.push({ k: CS.RC_editKey({ k: k, itemId: x.item_id, name: nm }), on: true }); if (x.qty > 1) ops.push({ k: 'E:q:A' + k + ':' + x.qty, on: true }); notes.push(['A' + k, nm, x.qty]); });
    S.sent = true; closeSheet();
    RC_editOp(sk, ops, function () { notes.forEach(function (a) { RC_edNote(sk, a[0], a[1], false, 0, true, a[2]); }); });
  }
  // Supplies: Mark ready (a tick on the shared per-stay marks, so the cleaner and the owner see it on their Today) and its Undo.
  function RC_readySet(sk, on) {
    var key = 'cs-prep-' + sk, tk = V7_get(key), gone = []; E_vibe('tap');
    if (on) {
      var k = CS.RC_readyKey(new Date().toISOString()); if (!k) return; tk[k] = 1; V7_put(key, tk); var sh = RC_readyShort(sk);
      V7_send(sk, k, true, RC_redraw).then(function (ok) { if (!ok) return; toast('Supplies ready. ' + S7_capWho('staff') + ' sees it on Today.'); // 3.7.0: the registered cleaner's name, else "The cleaning team"; said once it is saved
        R5_handoffLog(sk, sh); if (!V7S.off) RC_call('prep_handoff_v1', { p_property_id: pid(), p_stay_key: sk, p_kind: 'laundry_ready', p_short: sh }, 'handoff'); }); // Addendum A 7: the tick stays the record; the push to the cleaner follows a tick the server took (missing or failed: the tick alone, no push)
    }
    else Object.keys(tk).forEach(function (k) { if (/^L:ready:/.test(k)) { delete tk[k]; gone.push(k); } });
    V7_put(key, tk); gone.forEach(function (k) { V7_send(sk, k, false, RC_redraw); }); RC_redraw();
  }
  // 3.9.0 (spec 5): the hand-off is kept for the Reports Supplies tab (supplies_handoff_log_v1, one row per stay, again = update; a server before the rename has
  // laundry_handoff_log_v1, the same call). Best effort: an older server keeps the tick alone.
  function R5_handoffLog(sk, short) {
    if (!CS.isSupplies(role())) return; var n = RC_guestBySk(sk); if (!n || !n.uid) return; var v = RC_view(n, 'L'), items = [];
    RC_packList(v).slice(0, 60).forEach(function (x) { items.push({ name: String(x.title).trim().slice(0, 80), done: !!v.ticks[x.id] }); }); // the server takes names up to 80 characters
    var args = { p_stay_uid: n.uid, p_items: items, p_note: short || null };
    R5_rpc('supplies_handoff_log_v1', args).then(function (d) { return d === null && R5.off.supplies_handoff_log_v1 ? R5_rpc('laundry_handoff_log_v1', args) : d; }).then(function (d) {
      if (d && d.ok === false) { E_vibe('error'); toast('The hand-off list did not save for Reports.', { act: 'r5-hlog', task: sk, text: 'Try again', label: 'Save the hand-off list again', ms: 8000 }); } // null: an older server, the tick alone as before
    });
  }
  // What supplies left unticked, extras included, for the Mark ready push ("" when all is packed).
  function RC_readyShort(sk) {
    var n = RC_guestBySk(sk); if (!n) return ''; var v = RC_view(n, 'L');
    return CS.RC_names(RC_packList(v).filter(function (x) { return !v.ticks[x.id]; }).map(function (x) { return x.title; }), 6).slice(0, 300);
  }
  // The cleaner: what the supplies set is short of goes to supplies. prep_handoff_v1 (kind 'tell_laundry', the server's own key) pushes to supplies only; an older server gets the item request
  // (item_request_create_v1 alerts supplies and the admins), as before.
  function RC_shortSend(sk) {
    var n = RC_guestBySk(sk); if (!n || RCS.busy.short) return;
    var v = RC_view(n, 'C'), miss = []; v.groups.forEach(function (gr) { if (gr.key === 'std') gr.items.forEach(function (x) { if (!v.ticks[x.id]) miss.push({ item_id: x.itemId || null, name: x.title, qty: x.qty || 1 }); }); });
    if (!miss.length) return;
    if (RCS.off.handoff) { RC_shortReq(sk, miss); return; }
    var txt = miss.map(function (x, i) { return (i ? CS.RC_lf(x.name) : x.name) + (x.qty > 1 ? ' \u00d7' + x.qty : ''); }).join(', ').slice(0, 300);
    RCS.busy.short = true;
    Promise.resolve().then(function () { return sb.rpc('prep_handoff_v1', { p_property_id: pid(), p_stay_key: sk, p_kind: 'tell_laundry', p_short: txt }); }).then(function (x) {
      if (!x || (x.error && CS.V7_absent(x.error)) || (!x.error && x.data == null)) { RCS.off.handoff = true; return 'old'; }
      if (x.error || (x.data && x.data.ok === false)) throw x.error || x.data;
      E_vibe('tap'); toast(S7_capWho('supplies') + ' is told.'); RC_redraw();
    }).then(function (o) { RCS.busy.short = false; if (o === 'old') RC_shortReq(sk, miss); }, function () { RCS.busy.short = false; E_vibe('error'); toast('That did not send. Check your signal and try again.'); });
  }
  function RC_shortReq(sk, miss) {
    if (RCS.busy.short) return;
    if (RCS.off.create) { toast('Available after the next update.'); return; }
    RCS.busy.short = true;
    Promise.resolve().then(function () { return sb.rpc('item_request_create_v1', { p_property_id: pid(), p_stay_key: sk, p_items: miss.slice(0, CS.RC_REQ_MAX), p_note: 'Short in the standard set' }); }).then(function (x) {
      if (!x || (x.error && CS.V7_absent(x.error)) || (!x.error && x.data == null)) { RCS.off.create = true; toast('Available after the next update.'); return; }
      if (x.error || (x.data && x.data.ok === false)) throw x.error || x.data;
      E_vibe('tap'); toast(S7_capWho('supplies') + ' is told.'); RCS.reqAt = 0; RC_redraw();
    }).catch(function () { E_vibe('error'); toast('That did not send. Check your signal and try again.'); }).then(function () { RCS.busy.short = false; });
  }
  // ---- Extra items requested, on the owner's Today (board Admin): open requests, status on its own line, Done and Can't get.
  function RC_ireqCard() {
    if (!CS.canSeeGuestContact(role())) return ''; RC_needReqs();
    var l = (RCS.reqs || []).filter(function (r) { return r.status === 'open' && !RCS.drawn[r.id]; }); if (!l.length) { RCS.edit = false; return ''; }
    var p = state.payload, nx = RC_nextGuest(), nsk = nx ? CS.V7_stayKey(nx) : '', ticks = nsk ? V7_get('cs-prep-' + nsk) : {}, ed = !!RCS.edit, sel = RCS.sel || {};
    var body = '<div class="RC_irq">' + l.map(function (r) {
      var mine = r.stay && r.stay === nsk, st = CS.RC_reqStatus(r, { ticked: mine && RC_reqTicked(r, ticks), by: RC_teamName(CS.isSupplies(r.role) ? 'cleaner' : 'supplies') });
      var meta = (r.source === 'guest' ? 'Requested by guest \u00b7 Added by ' : 'Requested by ') + r.who + (r.channel ? ' \u00b7 ' + CS.RC_CHANNEL[r.channel] : '') + (r.at ? ', ' + CS.H_clock12(r.at) : '') + (mine && nx.checkin_date ? ' \u00b7 for the arrival ' + TC_whenDay(nx.checkin_date, p.today) : '');
      var inner = '<span class="RC_th" aria-hidden="true">' + esc(CS.RC_emoji(r.items[0].name)) + '</span><span class="TC_tt"><b>' + esc(RC_reqNames(r)) + '</b><span>' + esc(meta) + '</span>' + (r.note ? '<span>' + esc(r.note) + '</span>' : '') +
        (ed ? '' : '<span class="RC_st RC_st-' + st.tone + '">' + esc(st.text) + '</span>') + '</span>';
      if (!ed) return '<div class="RC_irow">' + inner + '</div>';
      return '<div class="RC_irow RC_iedit"><button class="RC_pick" type="button" role="checkbox" aria-checked="' + (sel[r.id] ? 'true' : 'false') + '" aria-label="Select ' + esc(RC_reqNames(r)) + '" data-act="ireq-pick" data-id="' + esc(r.id) + '"><span class="RC_box' + (sel[r.id] ? ' on' : '') + '" aria-hidden="true">' + (sel[r.id] ? ICON('check', 's16') : '') + '</span></button>' +
        '<button class="RC_rowbtn" type="button" data-act="ireq-row" data-id="' + esc(r.id) + '">' + inner + ICON('chev', 's16') + '</button></div>';
    }).join('') + '</div>' + (ed ? '' : '<p class="help RC_help">Ready when staff tick it as prepared.</p>');
    var n = Object.keys(sel).filter(function (k) { return sel[k]; }).length;
    // 3.11.0 (board TodayAfter): one row of Needs you ("2 extra items to prepare", the names and the day); a tap shows the same list, its Edit and Remove. Add a request is a link at the foot of Needs you.
    body += '<div class="LC_links RC_ibar"><button class="LC_link RC_editbtn" type="button" data-act="ireq-edit">' + (ed ? 'Done' : 'Edit') + '</button></div>' +
      (ed && n ? '<div class="RC_rmbar"><button class="btn btn-primary btn-block" type="button" data-act="ireq-rm-sel"' + (RCS.busy.rm ? ' disabled' : '') + '>' + esc('Remove ' + CS.plural(n, 'request', 'requests')) + '</button></div>' : '');
    var all = l.map(RC_reqNames).join(', '), forDay = nx && nx.checkin_date && l.every(function (r) { return r.stay && r.stay === nsk; }) ? ', for ' + TC_whenDay(nx.checkin_date, p.today) : '';
    return LC_fold('ireq', 'info', 'box', CS.plural(l.length, 'extra item') + ' to prepare', all + forDay, body, 'RC_ireq');
  }
  // 3.8.6 (owner 19 Dec): the admin edits or removes a request by hand. Remove is a soft delete with a 5-second Undo; a request staff already prepared asks once first.
  function RC_irFind(id) { return (RCS.reqs || []).filter(function (x) { return x.id === id; })[0]; }
  function RC_irPrepared(ids) { var nx = RC_nextGuest(), nsk = nx ? CS.V7_stayKey(nx) : '', ticks = nsk ? V7_get('cs-prep-' + nsk) : {}; return ids.filter(function (id) { var r = RC_irFind(id); return r && r.stay && r.stay === nsk && RC_reqTicked(r, ticks); }); }
  function RC_irRemove(ids) {
    if (RCS.busy.rm || !ids.length) return; if (RCS.off.rm) { toast('Available after the next update.'); return; }
    RCS.busy.rm = 1; RC_redraw();
    Promise.resolve().then(function () { return sb.rpc('item_request_remove_v1', { p_request_ids: ids }); }).then(function (x) {
      if (!x || (x.error && CS.V7_absent(x.error)) || (!x.error && x.data == null)) { RCS.off.rm = true; toast('Available after the next update.'); return false; }
      if (x.error || (x.data && x.data.ok === false)) throw x.error || x.data;
      ids.forEach(function (id) { var r = RC_irFind(id); if (r) r.status = 'removed'; }); RCS.sel = {}; RCS.reqAt = 0; E_vibe('tap');
      toast(CS.plural(ids.length, 'request', 'requests') + ' removed', { act: 'ireq-undo', task: ids.join(','), text: 'Undo', label: 'Undo the removal', ms: 5000 }); return true;
    }).catch(function (e) { E_vibe('error'); toast(e && e.code === '42501' ? 'Only an owner or admin can remove a request.' : 'That did not save. Check your signal and try again.'); return false; }).then(function () {
      delete RCS.busy.rm; if (state.sheet && (state.sheet.kind === 'ireqedit' || state.sheet.kind === 'ireqrm')) closeSheet(); RC_redraw();
    });
  }
  function RC_irUndo(ids) {
    Promise.resolve().then(function () { return sb.rpc('item_request_restore_v1', { p_request_ids: ids }); }).then(function (x) {
      if (!x || x.error || (x.data && x.data.ok === false) || !(x.data && x.data.restored > 0)) throw (x && (x.error || x.data)) || new Error('x');
      ids.forEach(function (id) { var r = RC_irFind(id); if (r && r.status === 'removed') r.status = 'open'; }); RCS.reqAt = 0; toast('Restored.');
    }).catch(function () { toast('Could not restore. Add it again with Add a request.'); }).then(function () { RC_redraw(); });
  }
  function RC_irEditSheet(S) {
    var r = RC_irFind(S.key); if (!r) return '<h2 class="ttl" id="cs-h" tabindex="-1">Edit request</h2><p class="sub">That request is no longer on the list.</p>';
    if (!S.items) { S.items = r.items.map(function (x) { return { item_id: x.itemId || null, orig: x.name, name: x.name, qty: x.qty || 1 }; }); S.note = r.note || ''; }
    return '<h2 class="ttl" id="cs-h" tabindex="-1">Edit request</h2>' + S.items.map(function (x, i) {
      return '<div class="field" style="margin-top:12px"><label for="rc-ei' + i + '">' + (S.items.length > 1 ? 'Item ' + (i + 1) : 'What was asked for') + '</label><div class="input"><input id="rc-ei' + i + '" type="text" maxlength="80" autocomplete="off" value="' + esc(x.name) + '"></div></div>';
    }).join('') +
      '<div class="field" style="margin-top:12px"><label for="rc-en">Note (optional)</label><div class="input"><input id="rc-en" type="text" maxlength="500" autocomplete="off" value="' + esc(S.note || '') + '"></div></div>' +
      '<button class="btn btn-primary btn-block" type="button" data-act="ireq-edit-save" style="margin-top:12px"' + (S.busy ? ' disabled' : '') + '>Save changes</button>' +
      '<button class="btn btn-ghost btn-block" type="button" data-act="ireq-rm-one" data-id="' + esc(r.id) + '">Remove this request</button>' +
      '<button class="btn btn-ghost btn-block" type="button" data-act="sheet-close">Cancel</button>';
  }
  function RC_irRmSheet(S) {
    return '<h2 class="ttl" id="cs-h" tabindex="-1">Remove anyway?</h2><p class="sub" style="margin-top:6px">Staff already prepared this. Remove anyway?</p>' +
      '<button class="btn btn-primary btn-block" type="button" data-act="ireq-rm-go" style="margin-top:12px">Remove</button><button class="btn btn-ghost btn-block" type="button" data-act="sheet-close">Keep it</button>';
  }
  function RC_irEditSave() {
    var S = state.sheet; if (!S || S.kind !== 'ireqedit' || S.busy) return;
    var items = (S.items || []).map(function (x) { return { item_id: x.name === x.orig ? x.item_id || null : null, name: String(x.name || '').replace(/\s+/g, ' ').trim().slice(0, 80), qty: x.qty || 1 }; });
    if (items.some(function (x) { return !x.name; })) { S.err = 'Write what was asked for.'; sheetLive(S.err); E_vibe('error'); drawSheet(); return; }
    if (RCS.off.ed2) { S.err = 'Available after the next update.'; drawSheet(); return; }
    S.busy = true; S.err = ''; drawSheet();
    Promise.resolve().then(function () { return sb.rpc('item_request_edit_v1', { p_request_id: S.key, p_items: items, p_note: String(S.note || '').trim().slice(0, 500) || null }); }).then(function (x) {
      if (!x || (x.error && CS.V7_absent(x.error)) || (!x.error && x.data == null)) { RCS.off.ed2 = true; throw { soft: 'Available after the next update.' }; }
      if (x.error || (x.data && x.data.ok === false)) throw x.error || x.data;
      var r = RC_irFind(S.key); if (r) { r.items = items.map(function (x) { return { itemId: x.item_id, name: x.name, qty: x.qty }; }); r.note = String(S.note || '').trim() || ''; } RCS.reqAt = 0; E_vibe('tap'); toast('Saved.'); closeSheet(); RC_redraw();
    }).catch(function (e) { E_vibe('error'); var T = state.sheet; if (T && T.kind === 'ireqedit') { T.busy = false; T.err = (e && e.soft) || (e && e.reason === 'not_open' ? 'That request was already closed.' : 'That did not save. Check your signal and try again.'); drawSheet(); } });
  }
  function RC_resolve(id, status, note) {
    var free = function (err) { var S = state.sheet; if (S && S.kind === 'ireqno' && S.key === id) { S.busy = false; if (err) { S.err = err; sheetLive(err); } drawSheet(); } }; // every way out frees the Can't get it sheet
    var r = (RCS.reqs || []).filter(function (x) { return x.id === id; })[0]; if (!r) { free('That request is no longer on the list.'); return; }
    if (RCS.busy[id]) { free(); return; } // the send already in flight closes or frees the sheet when it ends
    if (RCS.off.resolve) { free(); toast('Available after the next update.'); return; }
    RCS.busy[id] = 1; RC_redraw();
    Promise.resolve().then(function () { return sb.rpc('item_request_resolve_v1', { p_request_id: id, p_status: status, p_note: note || null }); }).then(function (x) {
      if (!x || (x.error && CS.V7_absent(x.error)) || (!x.error && x.data == null)) { RCS.off.resolve = true; toast('Available after the next update.'); return false; }
      if (x.error || (x.data && x.data.ok === false)) throw x.error || x.data;
      r.status = status; r.resolvedNote = note || ''; E_vibe('tap'); toast(status === 'done' ? 'Done. The requester is notified.' : 'Sent. The requester is notified.'); RCS.reqAt = 0; return true;
    }).catch(function (e) { E_vibe('error'); toast(e && e.code === '42501' ? 'Only an owner or admin can close a request.' : 'That did not save. Check your signal and try again.'); return false; }).then(function (ok) {
      delete RCS.busy[id]; if (ok && state.sheet && state.sheet.kind === 'ireqno') closeSheet(); else if (state.sheet && state.sheet.kind === 'ireqno') { state.sheet.busy = false; drawSheet(); } RC_redraw();
    });
  }
  function RC_noSheet(S) {
    var r = (RCS.reqs || []).filter(function (x) { return x.id === S.key; })[0];
    return '<h2 class="ttl" id="cs-h" tabindex="-1">Can\u2019t get</h2>' + (r ? '<p class="sub" style="margin-top:6px">' + esc(RC_reqNames(r) + ', requested by ' + r.who) + '</p>' : '') +
      '<div class="field" style="margin-top:12px"><label for="rc-why">A short reason for ' + esc(r ? r.who : 'them') + '</label><div class="input"><textarea id="rc-why" rows="2" maxlength="300" placeholder="For example: out of stock in town until Monday">' + esc(S.why || '') + '</textarea></div></div>' +
      '<button class="btn btn-primary btn-block" type="button" data-act="ireq-no-send"' + (S.busy ? ' disabled' : '') + '>Send</button>';
  }
  // ---- Request extra items (board Request): stock items with photos and 44 px steppers, a typed thing, a note. Sends item_request_create_v1; an older server gets supply_remind_v1.
  function RC_reqOpen() {
    if (state.sheet) closeSheet();
    openSheet('ireq', 'ireq-open'); var S = state.sheet; S.sel = {}; S.q = ''; S.free = ''; S.note = ''; drawSheet();
    RC_needCat(function () { if (state.sheet === S) RC_reqList(); });
  }
  function RC_otherWord() { return S7_who(CS.isSupplies(role()) ? 'staff' : 'supplies'); } // 3.8.1: the registered name, else "the cleaning team" / "the supplies team"
  // 3.8.1: a team ('cleaner' or 'supplies') by its registered account's first name (staff_names_v2), else the role word as before.
  function RC_teamName(r) { var k = r === 'cleaner' ? 'staff' : CS.isSupplies(r) ? 'supplies' : ''; return k && S7.names && S7.names[k] || CS.RC_roleWord(r); }
  function RC_reqCount(S) { return CS.RC_reqItems(S.sel, S.free).items.length; }
  function RC_reqRows(S) {
    if (!RCS.cat) return '<p class="help">' + esc(RCS.off.cat ? 'Stock could not load. Type what you need below.' : 'Loading stock…') + '</p>';
    var sel = S.sel || {}, q = String(S.q || '').trim().toLowerCase(), rank = function (c) { var lv = CS.RC_level(c); return sel[c.id] ? 0 : lv === 'Out' ? 1 : /^Low/.test(lv) ? 2 : 3; };
    var l = RCS.cat.filter(function (c) { return !(S.skip && S.skip[c.id]) && (!q || c.name.toLowerCase().indexOf(q) >= 0 || c.category.toLowerCase().indexOf(q) >= 0); }).sort(function (a, b) { return rank(a) - rank(b) || a.name.localeCompare(b.name); });
    if (!l.length) return '<p class="help">Nothing in stock by that name. Type it below.</p>';
    return l.slice(0, q ? 60 : 40).map(function (c) {
      var n = sel[c.id] ? sel[c.id].qty : 0, lv = CS.RC_level(c);
      return '<div class="RC_rqrow">' + RC_thumb({ title: c.name, photo: c.photo, em: CS.RC_emoji(c.name, c.category) }) + '<span class="TC_tt"><b>' + esc(c.name) + '</b><span class="' + (lv === 'OK' ? '' : 'RC_lvw') + '">' + esc(c.category + ' · ' + lv) + '</span></span>' +
        '<span class="RC_step" role="group" aria-label="' + esc('How many ' + c.name) + '"><button class="iconbtn RC_sb" type="button" data-act="rc-step" data-id="' + esc(c.id) + '" data-d="-1" aria-label="' + esc('One less ' + c.name) + '"' + (n ? '' : ' disabled') + '>' + ICON('minus', 's16') + '</button>' +
        '<span class="RC_sq num" data-rcq="' + esc(c.id) + '">' + n + '</span><button class="iconbtn RC_sb" type="button" data-act="rc-step" data-id="' + esc(c.id) + '" data-d="1" aria-label="' + esc('One more ' + c.name) + '"' + (n >= 20 ? ' disabled' : '') + '>' + ICON('plus', 's16') + '</button></span></div>';
    }).join('');
  }
  function RC_reqList() { var S = state.sheet, b = $('rc-list'); if (S && S.kind === 'greq') { RC_greqList(); return; } if (RC_isReqSheet(S) && b) b.innerHTML = RC_reqRows(S); }
  function RC_sendLabel(S) { var k = RC_reqCount(S); if (S.kind === 'greq') { var gl = Object.keys(S.sel || {}).map(function (id) { return { key: id, qty: S.sel[id].qty }; }); if (String(S.free || '').trim() && !S.freeOff) gl.push({ key: '', qty: 1 }); (S.stay || []).forEach(function () { gl.push({ key: '', qty: 1 }); }); return CS.RC_greqLabel(gl, S.quick); } if (S.kind === 'edadd') return k ? 'Add ' + CS.plural(k, 'item') : 'Add'; if (S.kind === 'ireq' && RC_pickMode()) return 'Send in app'; return S.kind === 'greq' ? (k ? 'Add to checklist (' + CS.plural(k, 'item') + ')' : 'Add to checklist') : k ? 'Send request (' + CS.plural(k, 'item') + ')' : 'Send request'; }
  function RC_pickMode() { return state.layout === 'staff' && !CS.isSupplies(role()); }
  function RC_usualRows(S) { // the standard set as steppers: the stock item when there is one, else the line as typed
    var n = RC_nextGuest(); if (!n) return ''; var v = RC_view(n, 'C'), std = [];
    v.groups.forEach(function (g) { if (g.key === 'std') std = std.concat(g.items); }); if (!std.length) return '';
    S.quick = std.map(function (x, i) { var c = (RCS.cat || []).filter(function (y) { return y.id === x.itemId; })[0]; return { key: c ? c.id : 'q:u' + i, name: c ? c.name : x.title }; });
    S.skip = {}; S.quick.forEach(function (q) { S.skip[q.key] = 1; });
    return '<details class="S7_usual" open><summary>' + ICON('chevdown', 's16') + '<span>' + esc('The usual items (' + std.length + ')') + '</span></summary><div class="RC_rq" role="group" aria-label="The usual items">' + S.quick.map(function (q, i) {
      var k = S.sel && S.sel[q.key] ? S.sel[q.key].qty : 0; // openSheet draws once before sel is set;
      return '<div class="RC_rqrow">' + RC_thumb({ title: q.name, photo: std[i].photo, em: CS.RC_emoji(q.name) }) + '<span class="TC_tt"><b>' + esc(q.name) + '</b></span><span class="RC_step" role="group" aria-label="' + esc('How many ' + q.name) + '"><button class="iconbtn RC_sb" type="button" data-act="rc-step" data-id="' + esc(q.key) + '" data-d="-1" aria-label="' + esc('One less ' + q.name) + '"' + (k ? '' : ' disabled') + '>' + ICON('minus', 's16') + '</button><span class="RC_sq num" data-rcq="' + esc(q.key) + '">' + k + '</span><button class="iconbtn RC_sb" type="button" data-act="rc-step" data-id="' + esc(q.key) + '" data-d="1" aria-label="' + esc('One more ' + q.name) + '"' + (k >= 20 ? ' disabled' : '') + '>' + ICON('plus', 's16') + '</button></span></div>';
    }).join('') + '</div></details>';
  }
  function RC_reqSheet(S) {
    var n = RC_nextGuest(), p = state.payload, other = RC_otherWord();
    var pick = RC_pickMode(), usual = pick ? RC_usualRows(S) : ''; // usual first: it sets S.skip for the stock list
    return '<h2 class="ttl" id="cs-h" tabindex="-1">' + (pick && n ? esc('Pick items for ' + S7_first(n)) : 'Request extra items') + '</h2>' + (pick ? '<p class="sub" style="margin-top:6px">Items set to 1 or more go in the list.</p>' : n ? '<p class="sub" style="margin-top:6px">' + esc('For ' + (n.guest_name || 'the next guest') + ', arriving ' + TC_whenDay(n.checkin_date, p.today) + ', ' + (CS.fmtTime(n.checkin_time) || A_houseT().inLabel)) + '</p>' : '') +
      (state.layout === 'staff' && !pick ? '<p class="help">' + esc('What do you need? Pick it from stock or type it. It goes to ' + S7_who(CS.isSupplies(role()) ? 'staff' : 'supplies') + '.') + '</p>' : '') + // 3.7.0 board Supplies
      usual + '<div class="field" style="margin-top:12px"><label for="rc-q">' + (pick ? 'Find an item' : 'Search stock') + '</label><div class="input"><input id="rc-q" type="search" autocomplete="off" enterkeyhint="search" value="' + esc(S.q || '') + '"></div></div>' +
      '<p class="A_label RC_lbl">From stock</p><div class="RC_rq" id="rc-list" role="group" aria-label="From stock">' + RC_reqRows(S) + '</div>' +
      '<div class="field"><label for="rc-free">' + (pick ? 'Item not in the list' : 'Something not in stock (optional)') + '</label><div class="input"><input id="rc-free" type="text" maxlength="80" autocomplete="off" placeholder="For example: rubber slippers, 2 pairs" value="' + esc(S.free || '') + '"></div></div>' +
      '<div class="field"><label for="rc-note">Note</label><div class="input"><textarea id="rc-note" rows="2" maxlength="500" placeholder="' + esc('Anything ' + other + ' should know') + '">' + esc(S.note || '') + '</textarea></div></div>' +
      (pick ? '<p class="help RC_who">' + esc('Goes to ' + S7_who('supplies') + '.') + '</p>' : '<p class="help RC_who"><b>Who gets told:</b> ' + esc(CS.RC_notified(role(), S7.names) + '. One phone alert each.') + '</p>') +
      '<button class="btn btn-primary btn-block" type="button" id="rc-send" data-act="ireq-send"' + (S.busy ? ' disabled' : '') + '>' + esc(S.busy ? 'Sending…' : RC_sendLabel(S)) + '</button>' + (pick ? S7_copyBtn('btn btn-ghost btn-block S7_copy') : '');
  }
  function RC_step(id, d) {
    var S = state.sheet; if (!RC_isReqSheet(S) || S.busy) return;
    var c = (RCS.cat || []).filter(function (x) { return x.id === id; })[0] || (S.quick || []).filter(function (x) { return x.key === id; }).map(function (x) { return { name: x.name }; })[0]; if (!c) return;
    var n = Math.max(0, Math.min(20, (S.sel[id] ? S.sel[id].qty : 0) + d)); if (n) S.sel[id] = { name: c.name, qty: n }; else delete S.sel[id];
    if (S.kind === 'greq' && d > 0 && String(S.free || '').trim() && !(S.quick || []).some(function (r) { return r.key === id; })) { S.freeOff = true; var ty = $('rc-typed'); if (ty) ty.innerHTML = RC_greqTyped(S); }
    E_vibe('tap'); S.err = '';
    var q = document.querySelector('[data-rcq="' + id + '"]'); if (q) q.textContent = String(n);
    Array.prototype.forEach.call(document.querySelectorAll('[data-act="rc-step"][data-id="' + id + '"]'), function (b) { b.disabled = b.getAttribute('data-d') === '-1' ? !n : n >= 20; });
    var sb0 = $('rc-send'); if (sb0) sb0.textContent = RC_sendLabel(S);
    sheetLive(c.name + ': ' + n);
  }
  function RC_reqSend() {
    var S = state.sheet; if (!S || S.kind !== 'ireq' || S.busy) return;
    var r = CS.RC_reqItems(S.sel, S.free); if (r.err) { S.err = r.err === 'none' ? 'Pick at least one item, or type one.' : 'Up to ' + CS.RC_REQ_MAX + ' items in one request.'; sheetLive(S.err); E_vibe('error'); drawSheet(); return; }
    var n = RC_nextGuest(), sk = n ? CS.V7_stayKey(n) : null, note = String(S.note || '').trim().slice(0, 500);
    S.busy = true; S.err = ''; drawSheet();
    var done = function (msg) { S.busy = false; if (state.sheet === S) closeSheet(); toast(msg); E_vibe('tap'); RCS.reqAt = 0; RC_redraw(); A_loadSupplies(); };
    var fail = function (m) { S.busy = false; S.err = m; sheetLive(m); E_vibe('error'); if (state.sheet === S) drawSheet(); };
    var old = function () { // an older server: the stock lines as a supply reminder (owners and admins, the shopping list), the typed thing in its note
      var a = CS.RC_remindArgs(pid(), r.items, note); if (!a) return fail('Available after the next update. Pick an item from stock for now.');
      return Promise.resolve().then(function () { return sb.rpc('supply_remind_v1', a); }).then(function (x) {
        if (x && x.error) throw x.error; var d = x && x.data;
        if (d && d.ok === true) return done('Reminder sent. Added to shopping.');
        fail(d && d.reason === 'too_soon' ? 'Already requested in the last 6 hours.' : 'That did not send. Try again.');
      }).catch(function (e) { fail(CS.rpcMissing(e) ? 'Available after the next update.' : 'That did not send. Check your signal and try again.'); });
    };
    if (RCS.off.create) { old(); return; }
    Promise.resolve().then(function () { return sb.rpc('item_request_create_v1', { p_property_id: pid(), p_stay_key: sk, p_items: r.items, p_note: note || null }); }).then(function (x) {
      if (!x || (x.error && CS.V7_absent(x.error)) || (!x.error && x.data == null)) { RCS.off.create = true; return old(); }
      if (x.error) throw x.error;
      if (x.data.ok === false) return fail(x.data.reason === 'not_authorized' ? 'This account cannot send requests. Ask ' + S7_who('admin') + '.' : 'That did not send. Try again.');
      done('Request sent. ' + CS.RC_notified(role(), S7.names) + ' are notified.');
    }).catch(function () { fail('That did not send. Check your signal and try again.'); });
  }
  // ---- Add guest request (board 11): an owner or admin puts down what the guest requested. The request sheet in guest mode, with where the guest asked;
  // item_request_guest_v1 puts it on both checklists as Extra items · Requested by guest and tells supplies and the cleaner. A server without it keeps the sheet and says so.
  function RC_greqBtn(sk, cls) { return '<button class="' + cls + '" type="button" data-act="greq-open" data-stay="' + esc(sk) + '">' + ICON('plus', 's16') + 'Guest request</button>'; }
  function RC_greqQuick(S) { S.quick = CS.RC_quickRows(RCS.cat, RC_memOf(S.key)); S.skip = {}; S.quick.forEach(function (r) { if (r.itemId) S.skip[r.itemId] = 1; }); }
  function RC_greqOpen(sk) {
    if (!CS.canSeeGuestContact(role()) || !RC_guestBySk(sk)) return; if (state.sheet) closeSheet();
    openSheet('greq', sk); var S = state.sheet; S.sel = {}; S.q = ''; S.free = ''; S.freeOff = false; S.ch = ''; S.stay = []; S.qAll = false; FT_start(S); RC_greqQuick(S); drawSheet();
    if (FTS.on === null) FT_probe(); else if (FT_can()) FT_rates(S);
    RC_needCat(function () { if (state.sheet !== S) return; if (!Object.keys(S.sel).length) { RC_greqQuick(S); drawSheet(); } else RC_greqList(); });
  }
  // Dec 18 (board 12): a dialog, not the stock list. The things guests ask for most (a returning guest's past asks first), more stock folded, a typed line.
  function RC_quickHtml(S) {
    var l = S.quick || [], cut = S.qAll ? l.length : CS.RC_QUICK_SHOW;
    return l.slice(0, cut).map(function (r) {
      var n = S.sel[r.key] ? S.sel[r.key].qty : 0;
      return '<div class="RC_rqrow">' + RC_thumb({ title: r.title, photo: r.photo, em: r.em }) + '<span class="TC_tt"><b>' + esc(r.title) + '</b>' + (r.sub ? '<span>' + esc(r.sub) + '</span>' : '') + '</span>' +
        '<span class="RC_step" role="group" aria-label="' + esc('How many ' + r.title) + '"><button class="iconbtn RC_sb" type="button" data-act="rc-step" data-id="' + esc(r.key) + '" data-d="-1" aria-label="' + esc('One less ' + r.title) + '"' + (n ? '' : ' disabled') + '>' + ICON('minus', 's16') + '</button>' +
        '<span class="RC_sq num" data-rcq="' + esc(r.key) + '">' + n + '</span><button class="iconbtn RC_sb" type="button" data-act="rc-step" data-id="' + esc(r.key) + '" data-d="1" aria-label="' + esc('One more ' + r.title) + '"' + (n >= 20 ? ' disabled' : '') + '>' + ICON('plus', 's16') + '</button></span></div>';
    }).join('');
  }
  // 3.5.2 (board 15): the type box first, with a light emphasis; stock that matches shows under it as you type, and what was picked stays in view.
  // Then 3 suggestions (Show more for the rest), the stay requests (fee for early and late, extra bed free), where the guest asked.
  function RC_greqRows(S) {
    if (!RCS.cat) return '';
    var sel = S.sel || {}, q = String(S.free || '').trim().toLowerCase(), skip = S.skip || {};
    var hit = q ? RCS.cat.filter(function (c) { return !skip[c.id] && (c.name.toLowerCase().indexOf(q) >= 0 || c.category.toLowerCase().indexOf(q) >= 0); }) : [];
    hit.sort(function (a, b) { return (sel[b.id] ? 1 : 0) - (sel[a.id] ? 1 : 0) || a.name.localeCompare(b.name); }); hit = hit.slice(0, 6);
    var picked = RCS.cat.filter(function (c) { return sel[c.id] && !skip[c.id] && hit.indexOf(c) < 0; });
    return hit.concat(picked).map(function (c) {
      var n = sel[c.id] ? sel[c.id].qty : 0;
      return '<div class="RC_rqrow">' + RC_thumb({ title: c.name, photo: c.photo, em: CS.RC_emoji(c.name, c.category) }) + '<span class="TC_tt"><b>' + esc(c.name) + '</b><span>' + esc(n ? 'Picked \u00b7 ' + c.category : c.category + ' \u00b7 ' + CS.RC_level(c)) + '</span></span>' +
        '<span class="RC_step" role="group" aria-label="' + esc('How many ' + c.name) + '"><button class="iconbtn RC_sb" type="button" data-act="rc-step" data-id="' + esc(c.id) + '" data-d="-1" aria-label="' + esc('One less ' + c.name) + '"' + (n ? '' : ' disabled') + '>' + ICON('minus', 's16') + '</button>' +
        '<span class="RC_sq num" data-rcq="' + esc(c.id) + '">' + n + '</span><button class="iconbtn RC_sb" type="button" data-act="rc-step" data-id="' + esc(c.id) + '" data-d="1" aria-label="' + esc('One more ' + c.name) + '"' + (n >= 20 ? ' disabled' : '') + '>' + ICON('plus', 's16') + '</button></span></div>';
    }).join('');
  }
  // The typed words go as written unless a stock match was picked for them; this line says which, and lets them be taken back.
  function RC_greqTyped(S) {
    var f = String(S.free || '').trim(); if (!f) return '';
    return S.freeOff ? '<p class="RC_note RC_typed"><span>' + esc('\u201c' + f + '\u201d is only a search.') + '</span><button class="TC_lnk" type="button" data-act="greq-typed" data-v="on">Add as written</button></p>'
      : '<p class="RC_note RC_typed">' + ICON('check', 's16') + '<span>' + esc('\u201c' + f + '\u201d is added as written.') + '</span><button class="TC_lnk" type="button" data-act="greq-typed" data-v="off">Remove</button></p>';
  }
  function RC_greqList() {
    var S = state.sheet; if (!S || S.kind !== 'greq') return;
    var b = $('rc-list'), h = RC_greqRows(S); if (b) { b.innerHTML = h; b.hidden = !h; }
    var t = $('rc-typed'); if (t) t.innerHTML = RC_greqTyped(S);
    var sb0 = $('rc-send'); if (sb0) sb0.textContent = RC_sendLabel(S);
  }
  function RC_greqSheet(S) {
    var n = RC_guestBySk(S.key), p = state.payload; if (!n) return '<h2 class="ttl" id="cs-h" tabindex="-1">Guest request</h2><p class="sub">This stay is no longer on Today.</p>';
    var ch = function (v) { return '<button class="chip" type="button" data-act="greq-ch" data-v="' + v + '" aria-pressed="' + (S.ch === v) + '">' + esc(CS.RC_CHANNEL[v]) + '</button>'; };
    var st = function (x) { return '<button class="chip" type="button" data-act="greq-stay" data-v="' + x.k + '" aria-pressed="' + ((S.stay || []).indexOf(x.k) >= 0) + '">' + esc(x.title) + '</button>'; };
    var l = S.quick || [], rest = l.length - CS.RC_QUICK_SHOW, rows = RC_greqRows(S), mine = l.some(function (r) { return r.asked; });
    return '<h2 class="ttl" id="cs-h" tabindex="-1">Guest request</h2><p class="sub" style="margin-top:6px">' + esc((n.guest_name || 'The guest') + ' · arrives ' + TC_whenDay(n.checkin_date, p.today) + ', ' + (CS.fmtTime(n.checkin_time) || A_houseT().inLabel)) + '</p>' +
      '<div class="field RC_type"><label for="rc-free">What did the guest ask for?</label><div class="input"><input id="rc-free" type="text" maxlength="80" autocomplete="off" enterkeyhint="done" placeholder="Type any item, for example: baby crib" value="' + esc(S.free || '') + '"></div>' +
      '<p class="help RC_help">Stock items that match show under the box as you type.</p></div>' +
      '<div id="rc-typed">' + RC_greqTyped(S) + '</div><div class="RC_rq" id="rc-list" role="group" aria-label="Matching stock"' + (rows ? '' : ' hidden') + '>' + rows + '</div>' +
      '<p class="A_label RC_lbl">' + (mine ? 'Suggested for this guest' : 'Suggested') + '</p><div class="RC_rq" id="rc-quick" role="group" aria-label="Suggested">' + RC_quickHtml(S) +
      (rest > 0 ? '<button class="RC_moreq" type="button" data-act="greq-more" aria-expanded="' + !!S.qAll + '">' + esc(S.qAll ? 'Show fewer' : 'Show ' + rest + ' more') + ICON('chevdown', 's16') + '</button>' : '') + '</div>' +
      '<p class="A_label RC_lbl">Stay requests</p><div class="row-wrap RC_picks" role="group" aria-label="Stay requests">' + CS.RC_STAY.map(st).join('') + '</div>' +
      FT_sheetHtml(S) +
      '<p class="A_label RC_lbl">Where the guest asked (optional)</p><div class="row-wrap RC_picks" role="group" aria-label="Where the guest asked">' + ch('airbnb') + ch('messenger') + ch('call') + '</div>' +
      '<p class="help RC_who"><b>Who gets told:</b> ' + esc(S7_capWho('supplies') + ', ' + S7_who('staff') + ', ' + S7_who('owner') + ' and the other admins') + ', one phone alert each. It shows as Extra items · Requested by guest on both checklists and is kept in the guest\u2019s history for next stay.</p>' +
      '<div class="TC_btns RC_top"><button class="btn btn-secondary TC_btn" type="button" data-act="sheet-close">Cancel</button><button class="btn btn-primary TC_btn" type="button" id="rc-send" data-act="greq-send"' + (S.busy ? ' disabled' : '') + '>' + esc(S.busy ? 'Adding…' : RC_sendLabel(S)) + '</button></div>';
  }
  function RC_greqSend() {
    var S = state.sheet; if (!S || S.kind !== 'greq' || S.busy) return;
    var r = CS.RC_reqItems(S.sel, S.freeOff ? '' : S.free, S.stay); if (r.err) { S.err = r.err === 'none' ? 'Pick at least one item, or type one.' : 'Up to ' + CS.RC_REQ_MAX + ' items in one request.'; sheetLive(S.err); E_vibe('error'); drawSheet(); return; }
    if (RCS.off.guest) { toast('Available after the next update.'); return; }
    var fail = function (m) { S.busy = false; S.err = m; sheetLive(m); E_vibe('error'); if (state.sheet === S) drawSheet(); };
    S.busy = true; S.err = ''; drawSheet();
    Promise.resolve().then(function () { return sb.rpc('item_request_guest_v1', CS.RC_guestArgs(pid(), S.key, r.items, null, S.ch)); }).then(function (x) {
      if (!x || (x.error && CS.V7_absent(x.error)) || (!x.error && x.data == null)) { RCS.off.guest = true; S.busy = false; toast('Available after the next update.'); if (state.sheet === S) drawSheet(); return; } // the sheet stays, with what was picked
      if (x.error) throw x.error;
      if (x.data.ok === false) return fail(x.data.reason === 'not_authorized' ? 'Only an owner or admin can add a guest request.' : 'That did not send. Try again.');
      S.busy = false; S.sent = true; if (state.sheet === S) closeSheet(); toast('Added to both checklists as Extra items.'); E_vibe('tap'); RCS.reqAt = 0; RC_redraw(); A_loadSupplies();
    }).catch(function (e) { fail(e && e.code === '42501' ? 'Only an owner or admin can add a guest request.' : 'That did not send. Check your signal and try again.'); });
  }
  // ---- 3.5.3 (boards FeeDue, TimesPaid): early check-in and late check-out times. Prefix FT_. booking_times_set_v1 saves the time (owner and admin; it writes no money);
  // the fee goes in through Edit booking's charge view, prefilled, and staff add it there. A server without booking_times_set_v1 keeps the 3.5.2 dialog: no pills, no money.
  // FTS.on: null until asked, true or false for the visit. FTS.rates[uid]: the policy rates of a direct stay from staff_booking_folio_v1 (false when they could not be read).
  var FTS = { on: null, probing: false, rates: {} };
  function FT_staff() { return /^(owner|admin)$/.test(role() || ''); }
  function FT_can() { return FT_staff() && FTS.on === true; }
  function FT_key() { return 'times-' + (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(16).slice(2)); }
  function FT_dead(x) { return !x || (x.error && CS.V7_absent(x.error)) || (!x.error && x.data == null); }
  // Is booking_times_set_v1 there? Asked once a visit, with no key: the server refuses that before it reads or writes anything, so the answer only says it is there.
  function FT_probe() {
    if (FTS.on !== null || FTS.probing || !FT_staff() || !sb || typeof sb.rpc !== 'function') return;
    FTS.probing = true;
    Promise.resolve().then(function () { return sb.rpc('booking_times_set_v1', { p_property_id: pid(), p_uid: null, p_checkin_time: null, p_checkout_time: null, p_reason: null, p_idempotency_key: null }); }).then(function (x) {
      FTS.probing = false;
      if (x && x.error && !CS.V7_absent(x.error)) return; // no signal: asked again on the next open
      FTS.on = !FT_dead(x) && !!x.data && x.data.ok === false && x.data.outcome === 'invalid_input';
      var S = state.sheet; if (FTS.on && S && S.kind === 'greq') { FT_rates(S); FT_redraw(S); }
    }, function () { FTS.probing = false; });
  }
  function FT_rates(S) {
    var g = RC_guestBySk(S.key); if (!g || !g.uid || CS.FT_air(g) || Object.prototype.hasOwnProperty.call(FTS.rates, g.uid)) return;
    var u = String(g.uid); FTS.rates[u] = null;
    Promise.resolve().then(function () { return sb.rpc('staff_booking_folio_v1', { p_property_id: pid(), p_booking_id: null, p_uid: u }); }).then(function (x) {
      var f = x && !x.error && x.data && x.data.ok !== false && x.data.fees;
      FTS.rates[u] = f ? { early: +f.early_per_hour || 0, late: +f.late_per_hour || 0 } : false;
      if (state.sheet === S) FT_redraw(S);
    }, function () { delete FTS.rates[u]; });
  }
  // The picked time of each end starts at the stay's own time when it is outside the house time.
  function FT_start(S) {
    var g = RC_guestBySk(S.key), h = A_houseT(); S.ft = { early: null, late: null }; if (!g) return;
    var i = CS.V7_min(g.checkin_time), o = CS.V7_min(g.checkout_time);
    if (i !== null && i < h.inMin) S.ft.early = CS.FT_picks('early', h).filter(function (t) { return CS.V7_min(t) === i; })[0] || null;
    if (o !== null && o > h.outMin) S.ft.late = CS.FT_picks('late', h).filter(function (t) { return CS.V7_min(t) === o; })[0] || null;
  }
  function FT_kinds(S) { return ['early', 'late'].filter(function (k) { return (S.stay || []).indexOf(k) >= 0; }); }
  function FT_on(S) { var g = FT_can() && FT_kinds(S).length ? RC_guestBySk(S.key) : null; return !!(g && g.uid); }
  function FT_redraw(S) { if (state.sheet !== S) return; var b = $('ft-sec'); if (b && FT_on(S) === !!S.ftDrawn) b.innerHTML = FT_secHtml(S); else drawSheet(); }
  // The time section: under the stay requests when early or late is picked. Without the server function it is the 3.5.2 help line.
  var FT_HELP = '<p class="help RC_help">Early check-in and late check-out have a fee: charge it in Edit booking once you agree the time with the guest. The booking times do not change by themselves. The extra bed is in the room rate, so it is free; it only tells the team to prepare it.</p>';
  function FT_sheetHtml(S) { S.ftDrawn = FT_on(S); return (S.ftDrawn ? '' : FT_HELP) + '<div id="ft-sec">' + FT_secHtml(S) + '</div>'; }
  function FT_secHtml(S) {
    if (!FT_on(S)) return '';
    var ks = FT_kinds(S), g = RC_guestBySk(S.key);
    var h = A_houseT(), air = CS.FT_air(g), r = FTS.rates[String(g.uid)], ft = S.ft || {}, fee = false, picked = [], out = '';
    ks.forEach(function (k) {
      var lbl = k === 'late' ? 'Leaves at' : 'Arrives at';
      out += '<p class="A_label RC_lbl">' + lbl + '</p><div class="row-wrap RC_picks" role="group" aria-label="' + lbl + '">' + CS.FT_picks(k, h).map(function (t) {
        return '<button class="chip" type="button" data-act="ft-time" data-k="' + k + '" data-v="' + t + '" aria-pressed="' + (ft[k] === t) + '">' + esc(CS.FT_word(t)) + '</button>';
      }).join('') + '</div>';
      if (!ft[k]) return;
      var hrs = CS.FT_hours(k, ft[k], h); picked.push(k);
      if (air) { out += '<div class="note info"><span><b>Airbnb booking</b><br>' + esc(CS.FT_line(k, ft[k], false) + '. Airbnb collects any fee, so there\u2019s nothing to add here.') + '</span></div>'; return; }
      if (!(hrs > 0)) return;
      fee = true;
      var n = CS.FT_note(k, hrs, r ? r[k] : 0, CS.FT_other(k, g, staysOf()));
      out += '<p class="note warn" role="status">' + (n.due ? '<span><b>' + esc(n.due) + '</b>' + esc(n.text) + '</span>' : '<span>' + esc(n.text) + '</span>') + '</p>';
    });
    if (!picked.length) return out;
    var b = S.busy, late = picked.indexOf('late') >= 0;
    if (air) out += '<div class="stack FT_btns"><button class="btn btn-secondary btn-block" type="button" data-act="ft-save" data-v="time"' + (b ? ' disabled' : '') + '>' + esc(b ? 'Saving\u2026' : 'Save the time') + '</button></div>';
    else out += '<div class="stack FT_btns">' + (fee ? '<button class="btn btn-primary btn-block" type="button" data-act="ft-save" data-v="fee"' + (b ? ' disabled' : '') + '>' + esc(b ? 'Saving\u2026' : 'Add the fee in Edit booking') + '</button>' : '') +
      '<button class="btn btn-secondary btn-block" type="button" data-act="ft-save" data-v="time"' + (b ? ' disabled' : '') + '>' + esc(fee ? 'Save the time only' : 'Save the time') + '</button></div>';
    var who = S7_capWho('staff'); S7_loadNames(); // 3.7.0: the name of the registered cleaner account, never typed in the app
    out += '<p class="help RC_help">' + esc(late ? 'Saving the time moves the cleaning start and the morning summary. ' + who + ' sees \u201cCleaning after ' + CS.FT_word(ft.late) + '\u201d.'
      : 'Saving the time moves the arrival and the morning summary. ' + who + ' sees \u201cArrives ' + CS.FT_word(ft.early) + ' \u00b7 early\u201d.') + '</p>';
    return out;
  }
  function FT_pick(t) {
    var S = state.sheet; if (!S || S.kind !== 'greq' || S.busy) return;
    var k = t.getAttribute('data-k'), v = t.getAttribute('data-v') || ''; if (k !== 'early' && k !== 'late' || CS.FT_picks(k, A_houseT()).indexOf(v) < 0) return;
    S.ft = S.ft || {}; S.ft[k] = S.ft[k] === v ? null : v; S.ftKey = null; S.err = ''; E_vibe('tap'); FT_redraw(S);
  }
  // Save the time (and the picked lines on both checklists, as the Add button does); with 'fee', then Edit booking opens on the charge, prefilled.
  function FT_save(mode) {
    var S = state.sheet; if (!S || S.kind !== 'greq' || S.busy || !FT_can()) return;
    var g = RC_guestBySk(S.key), h = A_houseT(), ft = S.ft || {}; if (!g || !g.uid) return;
    var ks = FT_kinds(S).filter(function (k) { return ft[k]; }); if (!ks.length) return;
    var air = CS.FT_air(g), names = {};
    ks.forEach(function (k) { names[k] = CS.FT_line(k, ft[k], !air && CS.FT_hours(k, ft[k], h) > 0); });
    var r = CS.RC_reqItems(S.sel, S.freeOff ? '' : S.free, S.stay, names); if (r.err === 'many') { S.err = 'Up to ' + CS.RC_REQ_MAX + ' items in one request.'; sheetLive(S.err); E_vibe('error'); drawSheet(); return; }
    S.ftKey = S.ftKey || FT_key();
    var a = CS.FT_args(pid(), g, ks[0], ft[ks[0]], h, S.ftKey, 'Guest request in the Staff app');
    if (ks.length > 1) a.p_checkout_time = CS.FT_args(pid(), g, 'late', ft.late, h, S.ftKey, '').p_checkout_time;
    var fail = function (m) { S.busy = false; S.err = m; sheetLive(m); E_vibe('error'); if (state.sheet === S) drawSheet(); };
    S.busy = true; S.err = ''; FT_redraw(S);
    Promise.resolve().then(function () { return sb.rpc('booking_times_set_v1', a); }).then(function (x) {
      if (FT_dead(x)) { FTS.on = false; S.busy = false; toast('Available after the next update.'); if (state.sheet === S) drawSheet(); return; } // the 3.5.2 dialog, with what was picked
      if (x.error) throw x.error;
      var d = x.data;
      if (d.ok === false) { if (d.outcome === 'invalid_input') S.ftKey = null; return fail(d.outcome === 'denied' ? 'Only an owner or admin can change the times.' : d.outcome === 'not_found' ? 'This stay is no longer on the calendar. Open Today again and try.' : d.outcome === 'invalid_state' ? 'This booking is not open for changes.' : 'That time could not be saved. Pick it again.'); }
      var clash = d.clash_late ? 'Another guest checks in that day.' : d.clash_early ? 'Another guest checks out that day.' : '';
      var el = ks.filter(function (k) { return !air && CS.FT_hours(k, ft[k], h) > 0; })[0], hrs = el ? (el === 'late' ? +d.late_hours : +d.early_hours) || CS.FT_hours(el, ft[el], h) : 0;
      var after = function (sent) {
        S.busy = false; S.sent = true; if (state.sheet === S) closeSheet(); E_vibe('tap');
        toast(['Time saved.', sent ? 'Added to both checklists as Extra items.' : '', clash].filter(Boolean).join(' '));
        RCS.reqAt = 0; loadHome({ again: true }); A_loadSupplies();
        if (mode === 'fee' && el) H_editBooking({ uid: String(g.uid), charge: { kind: 'early_late', el: el === 'late' ? 'fee_late_checkout' : 'fee_early_checkin', hours: hrs, what: CS.FT_line(el, ft[el], false) + ', guest request' } });
      };
      if (RCS.off.guest || r.err) return after(false);
      return Promise.resolve().then(function () { return sb.rpc('item_request_guest_v1', CS.RC_guestArgs(pid(), S.key, r.items, null, S.ch)); }).then(function (y) {
        if (FT_dead(y)) RCS.off.guest = true; after(!!(y && !y.error && y.data && y.data.ok !== false));
      }, function () { after(false); });
    }).catch(function (e) { fail(e && e.code === '42501' ? 'Only an owner or admin can change the times.' : 'That did not save. Check your signal and try again.'); });
  }
  // ---- Anything else for <guest>? (board Ask). Opens from the Prepare row and from the day-before alert (?ask=<stay key>).
  function RC_askOpen(sk) {
    if (!RC_guestBySk(sk)) return; if (state.sheet) closeSheet();
    openSheet('ask', sk); var S = state.sheet; S.mode = 'prepared'; S.picks = {}; S.details = ''; S.photo = null; S.up = false; drawSheet();
  }
  function RC_askSheet(S) {
    var n = RC_guestBySk(S.key); if (!n) return '<h2 class="ttl" id="cs-h" tabindex="-1">Anything else</h2><p class="sub">This stay is no longer on Today.</p>';
    var nm = S7_first(n) === 'the guest' ? 'this guest' : S7_first(n), tl = CS.tierLabel(n.tier), p = state.payload;
    var mb = function (v, w) { return '<button class="chip" type="button" data-act="ask-mode" data-v="' + v + '" aria-pressed="' + (S.mode === v) + '">' + esc(w) + '</button>'; };
    return '<h2 class="ttl" id="cs-h" tabindex="-1">' + esc('Anything else for ' + nm + '?') + '</h2><p class="sub" style="margin-top:6px">' + esc([tl, 'arrives ' + CS.dayShort(n.checkin_date) + ', ' + (CS.fmtTime(n.checkin_time) || A_houseT().inLabel)].filter(Boolean).join(' · ')) + '</p>' +
      '<div class="row-wrap RC_seg" role="group" aria-label="Prepared or will prepare">' + mb('prepared', 'I prepared') + mb('will_prepare', 'I will prepare') + '</div>' +
      '<p class="A_label RC_lbl">Quick picks</p><div class="row-wrap RC_picks" role="group" aria-label="Quick picks">' + CS.RC_ASK_PICKS.map(function (k) { return '<button class="chip" type="button" data-act="ask-pick" data-v="' + esc(k) + '" aria-pressed="' + !!(S.picks && S.picks[k]) + '">' + esc(k) + '</button>'; }).join('') + '</div>' +
      '<div class="field"><label for="ask-det">Details (optional)</label><div class="input"><textarea id="ask-det" rows="2" maxlength="500" placeholder="For example: sunflowers in the blue vase">' + esc(S.details || '') + '</textarea></div></div>' +
      (CS.isSupplies(role()) ? '' : S.photo ? '<p class="RC_note RC_ok">' + ICON('check', 's16') + '<span>Photo added.</span><button class="TC_lnk" type="button" data-act="ask-photo-x">Remove</button></p>'
        : '<label class="btn btn-secondary RC_photo' + (S.up ? ' is-busy' : '') + '">' + ICON('camera', 's16') + esc(S.up ? 'Sending the photo…' : 'Add a photo') + '<input class="sr" id="ask-file" type="file" accept="image/jpeg,image/png,image/webp"' + (S.up ? ' disabled' : '') + '></label>') +
      '<p class="help RC_help">Shows on the owner\u2019s Today and on this checklist. Kept on the guest record, so the next visit starts from it.</p>' +
      '<button class="btn btn-primary btn-block" type="button" data-act="ask-save"' + (S.busy || S.up ? ' disabled' : '') + '>' + esc(S.busy ? 'Saving…' : 'Save') + '</button>';
  }
  function RC_askPhoto(f) {
    var S = state.sheet; if (!S || S.kind !== 'ask' || !f || S.up || CS.isSupplies(role())) return; // upload-photo needs submit_cleaning, which supplies does not hold: no photo for supplies
    var P = window.CSPay, bad = P && P.PF_check ? P.PF_check(f, { types: P.PF_IMAGES }) : ''; if (bad) { S.err = bad; sheetLive(bad); drawSheet(); return; }
    if (DEMO) { S.photo = 'demo/prep.jpg'; drawSheet(); return; }
    if (!P || typeof P.uploadPhoto !== 'function') { S.err = 'The photo could not be sent. Save without it for now.'; drawSheet(); return; }
    S.up = true; S.err = ''; drawSheet();
    sb.auth.getSession().then(function (s) { var t = s.data && s.data.session && s.data.session.access_token; if (!t) throw new Error('signin'); return P.uploadPhoto(f, { net: net, url: CFG.url, key: CFG.key, token: t, propertyId: pid(), fileName: 'prep-photo.jpg' }); })
      .then(function (up) { S.photo = up.path; }, function () { S.err = 'The photo could not be sent. Check the connection and try again.'; sheetLive(S.err); })
      .then(function () { S.up = false; if (state.sheet === S) drawSheet(); });
  }
  function RC_askSave() {
    var S = state.sheet; if (!S || S.kind !== 'ask' || S.busy || S.up) return;
    var a = CS.RC_askArgs(pid(), S.key, S); if (a.err) { S.err = 'Pick something, or write what you prepared.'; sheetLive(S.err); E_vibe('error'); drawSheet(); return; }
    if (RCS.off.save) { S.err = 'Available after the next update.'; drawSheet(); return; }
    S.busy = true; S.err = ''; drawSheet();
    Promise.resolve().then(function () { return sb.rpc('stay_prep_answer_save_v1', a.args); }).then(function (x) {
      if (!x || (x.error && CS.V7_absent(x.error)) || (!x.error && x.data == null)) { RCS.off.save = true; throw { missing: true }; }
      if (x.error || (x.data && x.data.ok === false)) throw x.error || x.data;
      RCS.myAns[S.key] = CS.RC_answerLine({ picks: a.args.p_picks, details: a.args.p_details || '', photo: !!a.args.p_photo_path }); delete RCS.ans[S.key];
      S.busy = false; if (state.sheet === S) closeSheet(); toast('Saved. The team can see it.'); E_vibe('tap'); RC_redraw();
    }).catch(function (e) { S.busy = false; S.err = e && e.missing ? 'Available after the next update.' : 'That did not save. Check your signal and try again.'; sheetLive(S.err); E_vibe('error'); if (state.sheet === S) drawSheet(); });
  }
  // The day-before alert opens the app on ?ask=<stay key>: the sheet opens once Today has the stay, then the address forgets it.
  var RC_askQ = (function () { try { var m = /[?&]ask=([0-9A-Za-z_-]{1,64})(?=&|#|$)/.exec(location.search || ''); return m ? m[1] : ''; } catch (e) { return ''; } })();
  function RC_askMaybe() {
    if (!RC_askQ || !state.payload || !state.layout || state.sheet) return;
    var sk = RC_askQ; RC_askQ = '';
    try { var q = location.search.replace(/([?&])ask=[^&#]*&?/, '$1').replace(/[?&]$/, ''); history.replaceState(null, '', location.pathname + q + location.hash); } catch (e) { /* the address keeps it; the sheet opened once */ }
    if (RC_guestBySk(sk)) RC_askOpen(sk); else toast('That guest is no longer next on Today.');
  }
  // ---- What's new tour (board Tour): once per phone and role (3.5.2: no longer once per app version). A spotlight on the real thing; the step moves on only when the person taps it.
  // Skip ends it; What's new plays it again. Reduced motion: no glide, no smooth scroll. The dim is a picture: taps elsewhere are held while the tour is up.
  var WN = { on: false, wait: false, steps: [], i: 0, target: null, hold: 0 };
  var WN_SEL = { prep: '[data-tc="prep"] > .TC_lr', photo: '.RC_list button.RC_th', tick: '.RC_list .TC_tk', req: '[data-act="ireq-open"]', ask: '[data-act="ask-open"]', today: '#tabbar a.tab[href="#home"]',
    perks: '.RC_gperks', greq: '[data-act="greq-open"]', ireq: '[data-tc="ireq"] > summary', done: '[data-act="ireq-done"]', news: '#tabbar a.tab[href="#more"]' };
  function WN_target(key) {
    var el = null; try { el = WN_SEL[key] ? document.querySelector(WN_SEL[key]) : null; } catch (e) { el = null; }
    if (key === 'prep' && !el) try { el = document.querySelector('[data-tc="prep"] > summary'); } catch (e) { el = null; }
    return el && el.getBoundingClientRect && el.getClientRects && el.getClientRects().length ? el : null;
  }
  function WN_ok() { return !DEMO && typeof window.innerHeight === 'number' && !!document.body && typeof document.querySelector === 'function'; }
  function WN_maybe() {
    if (WN.on) { WN_place(); return; } // Today redrew under the tour: the spotlight follows the new element
    if (WN.wait || !WN_ok() || !state.layout || !state.payload || current !== 'home') return;
    var ls = store('localStorage'), k = CS.RC_tourKey(role()); if (CS.RC_tourSeen(ls, role())) return; // Dec 18: once per phone and role, not once per version
    WN.wait = true;
    setTimeout(function () {
      WN.wait = false; if (WN.on || state.sheet || Z_isOpen() || current !== 'home' || ($('a2hs') && $('a2hs').classList.contains('on'))) return; // never over a sheet, the photo or the install hint: it tries again on the next Today
      if (WN_start()) try { ls.setItem(k, '1'); } catch (e) { /* shows again next time */ }
    }, 2500);
  }
  function WN_start() {
    if (!WN_ok()) return false;
    var st = CS.RC_tourSteps(role()), i = CS.RC_tourNext(st, 0, function (k) { return !!WN_target(k); }); if (i < 0) return false;
    WN.on = true; WN.steps = st; WN.i = i; WN_show(); return true;
  }
  function WN_go(i) { var k = CS.RC_tourNext(WN.steps, i, function (x) { return !!WN_target(x); }); if (k < 0) { WN_end(); return; } WN.i = k; WN_show(); }
  function WN_show() {
    var s = WN.steps[WN.i]; WN.target = s ? WN_target(s.key) : null; if (!WN.target) { WN_go(WN.i + 1); return; }
    var ov = $('WN_ov');
    if (!ov) {
      ov = document.createElement('div'); ov.id = 'WN_ov'; ov.className = 'WN_ov';
      ov.innerHTML = '<div class="WN_spot" aria-hidden="true"></div><div class="WN_card" role="dialog" aria-modal="false" aria-labelledby="WN_h" aria-describedby="WN_t"><p class="WN_k num" id="WN_k"></p><h2 class="WN_h" id="WN_h" tabindex="-1"></h2><p class="WN_t" id="WN_t"></p>' +
        '<div class="WN_row"><span class="WN_hint" id="WN_hint"></span><button class="btn btn-secondary WN_skip" type="button" data-act="wn-skip">Skip tour</button></div></div>';
      document.body.appendChild(ov); window.addEventListener('resize', WN_place); window.addEventListener('scroll', WN_place, true);
    }
    ov.hidden = false;
    $('WN_k').textContent = 'What\u2019s new · ' + (WN.i + 1) + ' of ' + WN.steps.length; $('WN_h').textContent = s.title; $('WN_t').textContent = s.text; $('WN_hint').textContent = s.hint;
    try { WN.target.scrollIntoView({ block: 'center', behavior: E_reduced() ? 'auto' : 'smooth' }); } catch (e) { /* an old engine: no scroll */ }
    WN_place(); setTimeout(WN_place, E_reduced() ? 0 : 400); var h = $('WN_h'); if (h && h.focus) h.focus({ preventScroll: true });
  }
  function WN_place() {
    var ov = $('WN_ov'); if (!WN.on || !ov || ov.hidden) return;
    if (!WN.target || WN.target.isConnected === false) { WN.target = WN_target(WN.steps[WN.i].key); if (!WN.target) { WN_go(WN.i + 1); return; } } // the page redrew under the tour
    var r = WN.target.getBoundingClientRect(), pad = 6, sp = ov.querySelector('.WN_spot'), cd = ov.querySelector('.WN_card'), vh = window.innerHeight;
    sp.style.left = (r.left - pad) + 'px'; sp.style.top = (r.top - pad) + 'px'; sp.style.width = (r.width + 2 * pad) + 'px'; sp.style.height = (r.height + 2 * pad) + 'px';
    if (r.top + r.height / 2 < vh / 2) { cd.style.top = Math.min(vh - (cd.offsetHeight || 160) - 12, r.bottom + pad + 12) + 'px'; cd.style.bottom = ''; } else { cd.style.top = ''; cd.style.bottom = Math.min(vh - (cd.offsetHeight || 160) - 12, vh - r.top + pad + 12) + 'px'; }
  }
  // After the tap: wait while a sheet or the photo viewer it opened is up, then the next step.
  function WN_next() {
    clearTimeout(WN.hold); if (!WN.on) return;
    var ov = $('WN_ov');
    if (state.sheet || Z_isOpen()) { if (ov) ov.hidden = true; if (WN.i >= WN.steps.length - 1) { WN_end(); return; } WN.hold = setTimeout(WN_next, 400); return; }
    WN_go(WN.i + 1);
  }
  function WN_end() {
    if (WN.on) { try { var ls0 = store('localStorage'); if (ls0) ls0.setItem(CS.RC_tourKey(role()), '1'); } catch (e) { /* storage full or blocked */ } } // a running tour that is finished, skipped or closed does not come back by itself
    clearTimeout(WN.hold); WN.on = false; WN.target = null; var ov = $('WN_ov');
    if (ov && ov.parentNode) { ov.parentNode.removeChild(ov); window.removeEventListener('resize', WN_place); window.removeEventListener('scroll', WN_place, true); }
  }
  document.addEventListener('click', function (ev) { // capture: runs before the app's own click handler
    if (!WN.on || !ev.target) return;
    if (ev.target.closest && ev.target.closest('#WN_ov .WN_card')) return; // Skip tour
    var t = WN.target, ov = $('WN_ov'); if (ov && ov.hidden) return;
    if (t && t.isConnected === false) t = WN.target = WN_target(WN.steps[WN.i].key); // a redraw replaced it
    if (!(t && (t === ev.target || (t.contains && t.contains(ev.target))))) { if (ev.preventDefault) ev.preventDefault(); if (ev.stopPropagation) ev.stopPropagation(); return; } // the tour waits for the thing it names
    if (CS.RC_tourPractice(WN.steps[WN.i].key)) { if (ev.preventDefault) ev.preventDefault(); if (ev.stopPropagation) ev.stopPropagation(); toast('Practice only. Nothing was changed.'); }
    WN.hold = setTimeout(WN_next, 450);
  }, true);
  document.addEventListener('keydown', function (ev) { if (WN.on && ev.key === 'Escape') { WN_end(); } }, true);
  function WN_replay() { if (state.sheet) closeSheet(); if (current !== 'home') location.hash = '#home'; setTimeout(function () { if (!WN_start()) toast('Nothing new to show yet. Try again when the next guest is on Today.'); }, 700); }
  // s126 (D-388): nobody stays tonight. The moon is decoration; the heading is the words. No guest name here: the next guest has its own card below.
  function A_vacant(kind) {
    return '<section class="card A_card F_span V_free" aria-label="Today in the house"><div class="V_ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/></svg></div><span class="cap up">Tonight</span><h2 class="V_title">No guest tonight</h2><p class="sub">' + (kind === 'next' ? 'The house is free. Nobody is staying tonight.' : 'The house is free. Nobody is staying tonight, and no next stay is booked yet.') + '</p></section>';
  }
  // s97 SPEC-47b / s98 SPEC-47c: the face sits on the RIGHT of the guest header in an 88 px rounded square. Until the server has located the face (id_face_box, stored-frame 0-1)
  // the square is the guest's first initial on the tier colour, never the ID; with a box it is the zoomed face. The space is reserved from the first paint. Same in-memory
  // photo as the Guest ID card: no download, copy or share control. Owner and admin tap either one for the full ID (the placeholder loads the photo on that tap only,
  // via data-idpath, which A_loadFaces never reads); everyone else sees a picture or the bare initial.
  var A_FACE_PX = 120; // a face with no size of its own (data-facepx). 3.11.5: every size is framed on the face alone (CS.faceCore)
  function A_ownerLine(g, noBlock) { if (noBlock) { if (g.staying && CS.stayNames(g.staying.names).length) return ''; } else { var sv = CS.stayingView(g, state.payload && state.payload.today), po = CS.photoOwnerName(g); if (sv && sv.main && po && [sv.main].concat(sv.others).some(function (x) { return CS.nameKey(x) === CS.nameKey(po); })) return ''; } /* hidden only when the Staying block already shows the photo owner's name */ var l = CS.stayingLine(g); return l ? '<p class="sub T_stay">' + esc(l) + '</p>' : ''; } // s116: whose face it is, when the ID is a companion's
  // numbers stay joined to their unit (no break inside '3 nights', '12:00 noon', '2:00 pm'); the time line breaks only at ' · '
  function A_nb(t) { return String(t).replace(/ /g, ' '); }
  // "24 → 25 Oct · 1 night" (the month once when both days share it)
  function A_stayDates(g) {
    var a = CS.dayLabel(g.checkin_date), b = CS.dayLabel(g.checkout_date), n = g.nights != null ? g.nights : CS.daysBetween(g.checkin_date, g.checkout_date);
    return A_nb((a.split(' ')[1] === b.split(' ')[1] ? a.split(' ')[0] : a) + ' → ' + b) + ' · ' + A_nb(CS.plural(n, 'night'));
  }
  // Tap on the initial placeholder (owner/admin): fetch the photo through the shared one-request loader, then the same full-screen view.
  function A_idOpen(path) {
    var g0 = state.photoGen, hit = state.photos[path], rp = H_rotLoad([path]), req;
    try { req = hit && Date.now() - hit.at < 30 * 60000 ? Promise.resolve(hit.url) : H_photoReq(path); } catch (e) { req = Promise.reject(e); }
    req.then(function (url) {
      if (!url || g0 !== state.photoGen) return;
      return (rp || Promise.resolve()).then(function () { if (state.rot[url] === undefined && state.srot[path] !== undefined) state.rot[url] = state.srot[path]; H_idFull(url); });
    }).catch(function () { toast('The photo could not be loaded.'); });
  }
  function A_face(g, small) { // small (Today-Calendar 3.4.73): the 64 px square on the Now and Next cards; the framing maths takes its size from data-facepx
    var path = g.id_photo_path, box = g.id_face_box, sz = small ? ' T_small' : '', fpx = small ? ' data-facepx="' + small + '"' : '';
    if (!path) return '';
    var fr = box && typeof box === 'object' ? CS.faceFrame(box, 1, 1, 0, 1) : null;
    if (!fr || fr.fallback) { // s98: face not located yet (null box or src 'none'): the first initial on the tier colour, never the ID itself
      var ini = Array.from(String(g.guest_name || 'Guest').trim())[0] || 'G';
      var pc = 'T_face T_ph' + sz + (CS.tierLabel(g.tier) ? ' T_' + g.tier : '');
      return CS.canSeeGuestContact(role()) ? '<button class="' + pc + '" type="button" data-act="id-full" data-idpath="' + esc(path) + '"' + fpx + ' aria-label="Show the ID photo full screen">' + esc(ini.toUpperCase()) + '</button>' : '<span class="' + pc + '"' + fpx + ' aria-hidden="true">' + esc(ini.toUpperCase()) + '</span>';
    }
    var ini2 = '<span class="R5_ini" aria-hidden="true">' + A_inits(g.guest_name || 'Guest') + '</span>'; // 3.11.5: the initials stand until the face is framed, and stay when it cannot be
    var bx = box && typeof box === 'object' ? ' data-facebox="' + esc(JSON.stringify([box.x, box.y, box.w, box.h, 'v'])) + '"' : '';
    return CS.canSeeGuestContact(role()) ? '<button class="T_face' + sz + '" type="button" data-act="id-full" data-facepath="' + esc(path) + '"' + bx + fpx + ' aria-label="Show the ID photo full screen">' + ini2 + '</button>' : '<span class="T_face' + sz + '" data-facepath="' + esc(path) + '"' + bx + fpx + '>' + ini2 + '</span>';
  }
  // Place the photo for turn d: the pure math is CS.faceFrame on CS.faceCore (lib.js); the box rides on the element so Rotate can redo it. false: this box cannot be trusted to hold a face.
  function A_faceTurn(img, d) {
    if (!img.naturalWidth) return false;
    var raw = img.parentNode && img.parentNode.getAttribute && img.parentNode.getAttribute('data-facebox'), a = null; try { a = raw ? JSON.parse(raw) : null; } catch (e) { a = null; }
    var px = Number(img.parentNode && img.parentNode.getAttribute && img.parentNode.getAttribute('data-facepx')) || A_FACE_PX;
    var bx = a ? { x: a[0], y: a[1], w: a[2], h: a[3], src: a[4] } : null, wide = CS.faceWide(bx); // 3.11.23: for staff too; they already see this photo on the Calendar guest card
    var core = wide || CS.faceCore(bx, img.naturalWidth, img.naturalHeight), f = core && CS.faceFrame(core, img.naturalWidth, img.naturalHeight, d, px); if (!f) return false;
    img.style.width = f.w + 'px'; img.style.height = f.h + 'px'; img.style.left = f.left + 'px'; img.style.top = f.top + 'px'; img.style.transform = d ? 'rotate(' + d + 'deg)' : ''; img.style.visibility = ''; return true;
  }
  function A_loadFaces(root) {
    Array.prototype.forEach.call(root.querySelectorAll('[data-facepath]'), function (box) {
      var path = box.getAttribute('data-facepath'), g0 = state.photoGen, hit = state.photos[path];
      var put = function (url) {
        if (g0 !== state.photoGen || !box.parentNode) return;
        var img = new Image(); img.alt = 'Guest photo from ID'; img.draggable = false; img.decoding = 'async'; img.style.visibility = 'hidden'; // 3.11.5: never seen before it is framed, so no corner of the ID shows while it loads
        if (path && state.rot[url] === undefined && state.srot[path] !== undefined) state.rot[url] = state.srot[path];
        var was = box.innerHTML, turn = function () { if (!A_faceTurn(img, state.rot[url] || 0) && img.naturalWidth) box.innerHTML = was; }; // a box that is no face: the initials, never the ID
        img.addEventListener('load', function () { if (state.rot[url] === undefined && img.naturalWidth && img.naturalHeight > img.naturalWidth * 1.05) { state.rot[url] = 270; } turn(); });
        img.addEventListener('contextmenu', function (e) { e.preventDefault(); }); box.addEventListener('contextmenu', function (e) { e.preventDefault(); });
        img.addEventListener('error', function () { box.innerHTML = was; if (box.setAttribute) box.setAttribute('data-empty', '1'); }); turn(); img.src = url; box.appendChild(img); /* over the initials, which show until the face is framed */ // a link that no longer opens: the initials come back
      };
      if (hit && Date.now() - hit.at < 30 * 60000) { put(hit.url); return; }
      var rp = H_rotLoad([path]), req;
      try { req = H_photoReq(path); } catch (e) { req = Promise.reject(e); } // no client (demo) or no network: the empty square stays
      req.then(function (url) { if (!url) return; return rp ? rp.then(function () { put(url); }) : put(url); }).catch(function () { if (box.setAttribute) box.setAttribute('data-empty', '1'); });
    });
  }
  // ---------------------------------------------------------------- the one notification pill (E_)
  // Everything that needs a person, counted once by CS.E_attention (pure, lib.js) and drawn in the slot the "Updated" chip used to hold.
  // The slot is reserved from the first paint (Loading), so nothing moves when the answer lands. It opens the "To look at" sheet.
  function A_openTasks() { return state.tasks ? state.tasks.tasks.filter(function (t) { return t.status !== 'done'; }) : []; }
  function A_clashList() { // days in the next 60 with two guests on one night
    var p = state.payload, out = [], i, d; if (!p) return out;
    for (i = 0; i < 60; i++) { d = CS.addDays(p.today, i); if (dayStatusOf(d).clash.length) out.push(d); } return out;
  }
  function E_input() {
    var p = state.payload, v = A_notices(), money = state.layout === 'admin';
    return { role: role(), today: p ? p.today : CS.manilaToday(), error: !!state.error, errorKind: state.errorKind || 'network',
      failed: { tasks: !CS.isSupplies(role()) && !!state.tasksErr && !state.tasksDenied, notices: state.noticesFailed, bookings: state.bookingsFailed }, lastAt: state.loadedAt ? new Date(state.loadedAt).toISOString() : '',
      ready: { payload: !!p, tasks: !!state.tasks || !!state.tasksErr, bookings: state.bookingsDone, notices: state.noticesDone || state.noticesAbsent },
      clashes: p && money ? A_clashPairs() : null, info: money, oldest: state.bookingsOldest || '',
      tasks: state.tasks && !CS.isSupplies(role()) ? state.tasks.tasks.filter(function (t) { return !(t.source === 'verifier_findings' && B_gone['f:' + t.id]); }) : [], clashDays: p && money ? A_clashList() : [], missing: money ? state.missRows : null, bookings: state.bookings, inbox: v && !money ? v.inbox : null, /* 3.10.0 (board R6MTodayAdmin): the admin Inbox is one row under House */
      pay: money && !(state.layout === 'admin' && LINKS.pay && state.payReqs && state.payReqs.length) ? state.payWait : 0, /* 3.9.0: the pay card above Needs you says it; not counted twice */ review: money ? state.reviewN : 0, house: v ? v.house.filter(function (h) { return !(h.kind === 'finding' && B_gone['f:' + h.id]) && !(money && h.kind === 'low_stock'); }) : [], /* 3.10.0: the admin's low stock is the Inventory row */ vf: state.vf ? V_list() : null, gname: GN_names(), gfuse: GN_fuse(), sreq: GN_sreq(), now: Date.now(), air: p ? A_airGaps(true) : [],
      warnings: p ? (p.warnings || []).filter(function (w) { var k = w.kind === 'verifier' ? CS.findingKey(w, state.tasks && state.tasks.tasks) : null; return !(k && B_gone['f:' + k]) && !(money && w.kind === 'inventory'); }) : [], /* 3.10.0: the admin's low stock is the Inventory row under House */ notices: v ? v.list.filter(function (n) { return !B_gone[n.key]; }) : [] };
  }
  function E_att() { return CS.E_attention(E_input()); }
  function E_pill(att) {
    var P = att.pill;
    if (state.layout === 'admin' && state.payload && (att.phase === 'items' || att.phase === 'clear')) { // 3.9.0 (board R5Today): the pill counts what Needs you lists, by the same rule
      var c = NY_count(); if (c.count) P = { text: c.count + ' \u00b7 Needs you', short: c.count + ' to check', dot: att.tone === 'danger' ? 'bad' : 'warn', glyph: att.tone === 'danger' ? 'alert' : 'clock', aria: CS.plural(c.count, 'thing') + ' need' + (c.count === 1 ? 's' : '') + ' you. Opens the list' };
    }
    return '<button class="A_chipglass E_pill" type="button" data-act="attn-open" aria-haspopup="dialog" aria-label="' + esc(P.aria) + '"><i class="E_dot E_' + P.dot + '"></i>' + ICON(P.glyph, 's16') +
      '<span class="E_lbl">' + esc(P.text) + '</span><span class="E_cnt">' + esc(P.short) + '</span></button>';
  }
  function H_wxStrip(p) { // s105: one line, temperature and condition, always the condition glyph; rain, range, age and the one forecast link live in the Weather card
    var c = p && p.weather && p.weather.current, ok = !!c && c.temp != null;
    return '<div class="H_wxstrip"><span class="l1">' + ICON(ok ? CS.weatherIcon(c.description) : 'cloud', 's16') + '<span>' + esc(ok ? CS.H_weatherShort(c.temp, c.description, (window.innerWidth || 360) < 340) : 'Weather') + '</span></span></div>';
  }
  // The photo header: wordmark, the pill, refresh, greeting, date and weather (as of HH:MM when the weather is old). Drawn before the first answer too.
  function A_hero() {
    var p = state.payload, nm = CS.greetingName(state.user, state.access), gl = p && p.current_guest ? CS.A_guestLine(p.current_guest, p.today) : ''; if (gl && p.current_guest.checkin_date === p.today && A_cameIn(p.current_guest)) gl = gl.replace(/.s stay starts today/, ' checked in today');
    return '<div class="A_hero"><img src="img/house-hero.webp" alt="" width="720" height="480" fetchpriority="high"><div class="A_herobar"><span class="brand">Cascade</span><div class="A_herorow">' + (state.layout === 'staff' && !CS.isSupplies(role()) ? '' : E_pill(E_att())) + // 3.8.3: the cleaner's hero has no pill (To look at is a More row); supplies has no More tab, so its pill stays
      '<button class="A_chipglass' + (state.layout === 'staff' && CS.isSupplies(role()) ? '' : ' A_rfdesk') + '" type="button" data-act="refresh" aria-label="Refresh">' + ICON('refresh', 's24') + '</button></div></div>' + // 3.8.3: Refresh shows only with a mouse (A_rfdesk, CSS); touch phones pull down (boards). Supplies keeps its button and pill (no More tab).
      '<div class="A_greet"><h1>' + esc(CS.greeting() + (nm ? ', ' + nm : '')) + '</h1><div class="cap">' + esc(CS.dayLong(p ? p.today : CS.manilaToday()) + (state.layout !== 'staff' && p && state.loadedAt ? ' · updated ' + CS.H_clock12(new Date(state.loadedAt).toISOString()) : '')) + (p && state.loadedAt && !R6_OFF && (state.layout !== 'staff' || !CS.isSupplies(role())) ? '<span class="A_ptrcap"> \u00b7 pull down to refresh</span>' : '') + '</div>' + (gl ? '<div class="A_guestline">' + esc(gl) + '</div>' : '') + (p ? H_wxToday().replace('TC_wx', 'TC_wx S7_twx') : '') + '</div></div>'; // 3.7.0: staff get the weather in the title card under the photo (S7_staffBody)
  }
  // s105: the Weather card on Today (replaces the amber rain banner under the hero). Reading from CS.wxCard (lib.js); no reading: nothing is drawn.
  // First card when rain is likely, else after the house and turnover cards. The hourly bars come from notices_v1 hours; no motion in them, so reduced-motion needs nothing more.
  // 3.8.3 (owner, streamline mockup AdminToday/CleanerToday): the weather is one line in the title card, closed; a tap opens the forecast. The separate Weather card left Today; warnings stay in the utility rows.
  function H_wxToday() {
    var wx = CS.wxCard(state.payload, A_notices()); if (!wx) return ''; // no reading: nothing on Today (the Notices card still says so)
    var desc = wx.desc || 'Weather';
    var range = ['At Cascade', wx.hi != null && wx.lo != null ? 'High ' + wx.hi + '°, low ' + wx.lo + '°' : '', wx.head].filter(Boolean).join(' · '); // s112: Today is always the house, never the phone's place
    // s110: the next ~12 hours as a sideways strip: time, glyph, temperature when known, chance of rain (CS.wxCard hourly: weather-proxy hours the Home already loaded, else the notices hours)
    var strip = wx.hourly.length ? '<ul class="HF_strip" role="list" tabindex="0" aria-label="Next hours, chance of rain, scroll sideways">' + wx.hourly.map(function (h) {
      return '<li class="HF_h' + (h.pct != null && h.pct >= 50 ? ' wet' : '') + '"><span class="HF_t num">' + esc(A_nb(h.label)) + '</span>' + ICON(h.icon, 's16') + '<span class="HF_d num">' + (h.temp != null ? h.temp + '°' : '&nbsp;') + '</span><span class="HF_r num">' + (h.pct != null ? h.pct + '%' : '&nbsp;') + '</span></li>'; }).join('') + '</ul>' : '';
    var hz = wx.hazards.length ? '<ul class="HZ_list" aria-label="Weather warnings">' + wx.hazards.map(function (x) {
      return '<li class="HZ_' + x.kind + '">' + ICON(x.icon, 's16') + '<span><b>' + esc(x.word) + '</b>' + (x.detail ? ' <span class="num">' + esc(x.detail) + '</span>' : '') + '<br>' + esc(x.advice) + '</span></li>'; }).join('') + '</ul>' : '', hzOpen = wx.hazards.some(function (x) { return x.strip; });
    // 3.4.73: one line ("29° · rain likely 2 to 5 pm" and a short sub), closed until tapped; the whole card opens under it. A rain or warning state is no longer opened for the person (the Utility bar and the pill already say so).
    var wl = wx.temp + '° · ' + (wx.rain ? 'rain likely ' + wx.window : desc), wsub = wx.action ? wx.action.replace(/[.\s]+$/, '') + ' · tap for more' : wx.hazards.length ? wx.hazards.slice(0, 2).map(function (x) { return x.word; }).join(' · ') : (wx.rain ? desc : (wx.hi != null && wx.lo != null ? 'High ' + wx.hi + '°, low ' + wx.lo + '°' : 'At Cascade')); // 3.8.3 (board): the line under the temperature is the action, then "tap for more"
    return '<details class="card glass A_card W_card TC_wx' + (wx.rain ? ' W_rain' : '') + '"' + (state.wxOpen === true ? ' open' : '') + ' data-def="0" id="W_card"><summary aria-label="Weather today"><span class="W_now">' + ICON(CS.weatherIcon(desc), 's24') + '<span class="TC_m"><b class="num">' + esc(A_nb(wl)) + '</b><span>' + esc(wsub.charAt(0).toUpperCase() + wsub.slice(1)) + '</span></span></span>' + ICON('chevdown', 's16') + '</summary>' +
      '<div class="W_body">' + (range ? '<p class="sub num">' + esc(range) + '</p>' : '') +
      (wx.rain ? '<p class="sub W_win">Rain likely ' + esc(wx.window) + (wx.pct != null ? '. Peak chance ' + wx.pct + '%' + (wx.peakAt ? ' around ' + esc(wx.peakAt) : '') : '') + '.</p>' : '') + hz + strip +
      (wx.action ? '<p class="W_act">' + ICON('check', 's16') + '<span>' + esc(wx.action) + '</span></p>' : '') + (wx.asOf ? '<p class="help">as of ' + esc(wx.asOf) + '</p>' : '') +
      '<a class="btn btn-ghost btn-sm" href="#weather">Open the forecast</a></div></details>';
  }
  // s105 SPEC-46: the tier ribbon at the top of the Today card (first stays get none; it replaces the small chip beside the name) and the perks checklist (CS.tierPerks); both are for every role, they are not contact data.
  // s110: the ribbon and the compact tag both come from CS.tierBadge (glyph per tier, "Returning · 2nd stay", "First stay"), so the stay count is said once.
  // s113: every badge and ribbon is a button that opens the tier guide on this guest's tier (owner: "could not find the context that explains how many stays")
  // 3.4.87: the tier is drawn by TC_tierTxt as text on the status line; the s119 chip button (A_badge, A_tierBtn) is gone
  // the guest name by tier: Regular bronze, VIP gold gradient; first and returning stay plain
  function A_nm(g) { var r = CS.tierBadge(g); return r && r.tier === 'regular' ? ' nm3' : r && r.tier === 'vip' ? ' nm4' : ''; }
  function A_prog(g) { var t = CS.tierProgress(g); return t ? '<p class="sub T_prog">' + esc(t) + '</p>' : ''; } // the stays to the next tier, under the badge
  function A_perks(g, kind) {
    var perks = CS.tierPerks(g.tier, { id: !!g.id_photo_path, phase: kind === 'house' ? 'house' : 'arrival' });
    if (!perks.length) return '';
    var title = kind === 'house' ? 'Perks to give' : 'Prepare before arrival';
    return '<div class="T_perks" role="group" aria-label="' + title + '"><span class="cap up">' + title + '</span><ul>' + perks.map(function (x) { return '<li>' + ICON('check', 's16') + '<span>' + esc(x) + '</span></li>'; }).join('') + '</ul></div>';
  }
  // s113: "Guest tiers: how many stays for each". s114: closed until tapped; closes itself 5 minutes after a tap opened it (A_autoClose).
  // A compact table: tier (glyph and colour) | when | what they get (CS.tierPerks, arrival and house). The same table is the tier guide sheet, with the guest's row marked.
  function A_tierTable(cur, ids) {
    return '<table class="T_ttab"><thead><tr><th scope="col">Tier</th><th scope="col">When</th><th scope="col">What they get</th></tr></thead><tbody>' + CS.tierGuide().map(function (t) {
      return '<tr class="T_tr' + (t.tier === cur ? ' T_tcur' : '') + '"' + (ids ? ' id="tg-' + t.tier + '" tabindex="-1"' : '') + (t.tier === cur ? ' aria-current="true"' : '') + '><th scope="row"><span class="T_badge p-tier-' + t.tier + '">' + ICON(t.icon, 's16') + '<span>' + esc(t.word) + '</span></span></th>' +
        '<td>' + esc(t.when) + '</td><td>' + (t.perks.length ? '<ul class="T_tperks">' + t.perks.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : esc('The standard amenities')) + '</td></tr>';
    }).join('') + '</tbody></table>';
  }
  function A_tierGuide() {
    var open = state.tiersOpen === true; // s114 (owner): closed by default; opens only on a tap and closes itself after 5 minutes
    return '<details class="card glass A_card F_span T_tiers" id="T_tiers"' + (open ? ' open' : '') + '><summary class="T_tsum">' + ICON('info', 's16') + '<span>Guest tiers: how many stays for each</span>' + ICON('chev', 's16') + '</summary><div class="T_tbody">' + A_tierTable(null, false) + '</div></details>';
  }
  function A_tierSheet(S) {
    return '<h2 class="ttl" id="cs-h" tabindex="-1">Guest tiers: how many stays for each</h2><p class="sub" style="margin:8px 0 0">' + esc('A guest moves up by stays or by nights, whichever comes first.') + '</p><div class="T_tbody">' + A_tierTable(S.key, true) + '</div>';
  }
  // s109: brownouts, water cuts and internet outages today or tomorrow, each in its own colour, on top of Today (CS.utilAlerts).
  // s110: weather warnings (thunder, strong wind, heavy rain, extreme heat, haze) join the strip with their own colour; the milder ones stay in the Weather card.
  function A_utilBar() {
    var u = state.payload ? CS.utilAlerts(A_notices(), state.payload.today) : []; if (!u.length) return ''; // 3.8.3 (board): water, power and internet only; weather warnings stay inside the weather card (no "Hazy air" card)
    var ic = { power: 'zapoff', water: 'drop', internet: 'wifioff' };
    return '<section class="U_bar F_span" aria-label="Utility interruptions">' + u.map(function (x) {
      return '<a class="U_row U_' + x.type + '" href="#calendar/notices">' + ICON(ic[x.type], 's24') + '<span class="U_txt"><b>' + esc(x.word) + '</b><span class="num">' + esc(x.when + (x.source ? ' · ' + x.source : '')) + '</span></span>' + ICON('chev', 's16') + '</a>';
    }).join('') + '</section>';
  }
  // s127: "Bills since the 21st", every role (owner approved the pesos for all staff). today_bills_v1 is read once per Today load; a missing or refused RPC, or an answer that is
  // not the contract shape, draws nothing and logs nothing.
  var H_bSeq = 0;
  // s131: the cycle follows the bill. "since" is the last paid bill's reading date (or the opening date); electric and water may differ, then each column says its own.
  // "Waiting for the <month> bill" shows (info tone, never an alarm) once the expected reading day has passed and the bill has no reading date yet.
  function A_billsCard() {
    var b = state.bills; if (!b) return '';
    var kwh = (Math.round(b.eKwh) || 0).toLocaleString('en-PH') + ' kWh', m3 = String(Math.round(b.wM3 * 10) / 10) + ' m³', noRate = 'Cost shows when the rate is in.';
    var col = function (php, use) { return php != null ? ['<b>' + esc(A_peso(Math.round(php))) + '</b>', use] : ['<b>' + esc(use) + '</b>', noRate]; }, e = col(b.ePhp, kwh), w = col(b.wPhp, m3); // s128: no peso, no "Not yet": the usage is the figure
    // s143: with the Money keys each meter says where its own cycle starts ("since about 21 Nov" when the date is assumed) and what its last bill was; an old payload keeps the s131 logic and draws exactly as before.
    var cy = CS.billsCycle(b), split = cy ? !cy.same : !!b.waterSince && b.waterSince !== b.since, since = function (d) { return '<span class="K_sub K_since">' + esc('since ' + A_nb(CS.dayLabel(d))) + '</span>'; },
      sinceM = function (c) { return '<span class="K_sub K_since">' + esc(A_nb(CS.sinceWord(c.from, c.assumed))) + '</span>'; },
      lastLine = function (m) { var l = cy ? CS.billLast(m, !!assumed) : null; return l ? '<span class="MN_last"><span class="MN_ln MN_lk">Last bill</span><span class="MN_ln">' + esc(A_nb(l.range)) + '</span>' + (l.text ? '<span class="' + (l.tone === 'ok' ? 'MN_ok' : 'MN_due') + '">' + esc(A_nb(l.text)) + '</span>' : '') + '</span>' : ''; };
    var wait = b.waiting && b.waterWaiting && b.waiting === b.waterWaiting ? [['', b.waiting]] : [['electricity ', b.waiting], ['water ', b.waterWaiting]].filter(function (x) { return x[1]; });
    var waiting = wait.map(function (x) { return '<p class="K_sub K_wait">' + pill('info', 'clock', 'Waiting for the ' + x[1] + ' ' + x[0] + 'bill') + ' ' + esc('Counting goes on until its reading date is entered.') + '</p>'; }).join('');
    // figures check: with no reading in this bill yet the only pesos are the fixed charge and the water minimum: say so, never as a cost so far
    if (!(b.eKwh > 0)) e = ['<b class="K_none">No reading yet</b>', b.ePhp != null ? 'Fixed charge ' + A_peso(Math.round(b.ePhp)) : '']; if (!(b.wM3 > 0)) w = ['<b class="K_none">No reading yet</b>', b.wPhp != null ? 'Minimum ' + A_peso(Math.round(b.wPhp)) : ''];
    var hasUse = (b.eKwh > 0) || (b.wM3 > 0), assumed = CS.billsAssumedRow(b, role());
    var title = cy ? 'This bill so far' + (cy.same ? ' · ' + A_nb(CS.sinceWord(cy.e.from, cy.e.assumed)) : '') : split ? 'This bill so far' : 'This bill so far · since ' + A_nb(CS.dayLabel(b.since));
    return '<section class="card glass A_card F_span K_bills" id="T_bills"' + (cy && b.canPayList === true ? ' data-money="1"' : '') + ' aria-label="Bills so far"><span class="K_lab">' + esc(title) + '</span><div class="K_two">' +
      '<div><i class="K_e">⚡ Electricity</i>' + e[0] + '<span class="K_sub">' + esc(e[1]) + '</span>' + (split ? (cy ? sinceM(cy.e) : since(b.since)) : '') + lastLine(b.meters && b.meters.electric) + '</div>' +
      '<div><i class="K_w">💧 Water</i>' + w[0] + '<span class="K_sub">' + esc(w[1]) + '</span>' + (split ? (cy ? sinceM(cy.w) : since(b.waterSince)) : '') + lastLine(b.meters && b.meters.water) + '</div></div>' +
      (b.last || !hasUse ? '<p class="K_sub">' + esc(b.last ? 'From the meter readings up to ' + A_nb(CS.dayLabel(b.last)) + (b.ePhp != null && b.wPhp != null ? ', at the latest rates.' : '.') : 'No meter reading in this bill yet.') + '</p>' : '') + waiting +
      (assumed ? '<div class="MN_row"><span>' + ICON('calendar', 's16') + ' ' + esc(assumed) + '</span><a class="MN_set" href="' + esc(A_setDatesHref(b)) + '">Set dates</a></div>' : '') + A_billDues(b) + '</section>';
  }
  // s127: the To pay list. Every role sees the rows and amounts; Pay shows only where the server said can_pay, and only owner, admin and finance open a paid row's screenshot.
  // s131: where the server says this caller may not pay (can_pay_list false) there are no To pay rows at all; from the 25th one plain row (no link: a bill photo must not be read as a supply receipt) asks the person at the property to look for the paper bills and hand them to the admin. An old payload without the key behaves as before.
  // s143: Set dates opens that meter's own reading screen when exactly one meter's last bill is assumed, else the one reading screen with both.
  function A_setDatesHref(b) { var k = CS.billsAssumedKinds(b); return k.length === 1 ? '#money/reading/' + k[0] : '#money/reading'; }
  function A_billCheck(b) {
    if (!b.checkBills) return '';
    return '<span class="K_lab BL_lab">Bills to check</span><div class="BL_dues"><div class="K_line BL_check"><span class="BL_tile BL_tile-e" aria-hidden="true">📬</span><span class="BL_who"><b>Check for the bills</b><span class="K_sub">' + esc('Look for the SOCOTECO and water bills at the gate and give them to ' + S7_who('admin') + '.') + '</span></span></div></div>';
  }
  function A_billDues(b) {
    if (b.canPayList === false) return A_billCheck(b);
    var due = b.v2 ? (b.due || []).filter(function (e) { return e.status !== 'paid'; }) : b.due; // s143: the server keeps only due and paying here; a paid row shows in the Last bill line or the paid line
    if (!due || !due.length) return b.v2 ? A_billPaidLine(b) : '';
    var ctx = { today: state.payload ? state.payload.today : '', last: b.last, mayProof: CS.billsMayPay(role()) };
    return '<span class="K_lab BL_lab">To pay</span><div class="BL_dues">' + due.map(function (e) {
      var r = CS.billRow(e, ctx), tile = '<span class="BL_tile BL_tile-' + r.tile + '" aria-hidden="true">' + r.emoji + '</span>',
        who = '<span class="BL_who"><b>' + esc(r.label) + '</b><span class="K_sub' + (r.late ? ' K_bad' : '') + '">' + esc(r.sub) + '</span></span>';
      if (r.status === 'paid') return r.action === 'proof'
        ? '<button class="K_line BL_paid BL_tap" type="button" data-act="bill-proof" data-id="' + esc(r.id) + '" aria-label="' + esc(r.label + ', paid. See the screenshot') + '">' + tile + who + ICON('checks', 's16') + ICON('chev', 's16') + '</button>'
        : '<div class="K_line BL_paid">' + tile + who + ICON('checks', 's16') + '</div>';
      return '<div class="K_line">' + tile + who + '<b class="BL_amt">' + esc(r.amount) + '</b>' + (r.action === 'pay' ? '<a class="btn btn-secondary btn-sm" href="#bills/pay/' + esc(r.id) + '" aria-label="' + esc('Pay ' + r.label) + '">Pay</a>' : '') + '</div>';
    }).join('') + '</div>' + (b.v2 ? A_billPaidLine(b) : '');
  }
  // s143 (frame 2): what was paid this month and has no Last bill line (internet, subscription), as one quiet line.
  function A_billPaidLine(b) {
    var p = CS.billsPaidLine(b); if (!p) return '';
    return '<p class="MN_paidline">' + (p.lead ? '<span>' + esc(p.lead) + '</span>' : '') + p.items.map(function (x) { return '<span><span aria-hidden="true">' + x.emoji + '</span> ' + esc(x.word + (x.month ? ' ' + x.month : '')) + ' <span class="MN_ok">✓\u00a0Paid</span></span>'; }).join('') + '</p>';
  }
  // s131: the notes string the Today payload holds for a guest (stored notes plus the server-joined cleaning reports), for the Edit notes screen to find the report row it was opened for.
  function A_cardNotes(gid) {
    var p = state.payload, id = String(gid || '').toLowerCase(), out = '';
    [p && p.current_guest, p && p.next_guest].forEach(function (g) { if (!out && g && String(g.guest_id || '').toLowerCase() === id && g.notes) out = String(g.notes); });
    return out;
  }
  // The screenshot of a paid bill (approve_payment only: the server checks). One signed link, shown in the shared photo viewer; a refusal or a failed link says so.
  function A_billProof(id) {
    Promise.resolve().then(function () { return sb.rpc('bill_proof_v1', { p_bill_id: id }); }).then(function (r) {
      var d = r && r.data; if (!d || d.ok !== true || !d.path) throw new Error('proof');
      return sb.storage.from('cleaning-photos').createSignedUrl(d.path, 300);
    }).then(function (r) { var u = r && r.data && r.data.signedUrl; if (!u) throw new Error('sign'); Z_open(u, { alt: 'Payment screenshot' }); }).catch(function () { toast('The screenshot could not be loaded.'); });
  }
  function A_loadBills() {
    if (!state.access || state.billsAbsent) return;
    var my = ++H_bSeq;
    Promise.resolve().then(function () { return sb.rpc('today_bills_v1', { p_property_id: pid() }); }).then(function (r) {
      if (my !== H_bSeq) return;
      if (!r || r.error) { if (r && r.error && CS.rpcMissing(r.error)) state.billsAbsent = true; if (r && r.error && r.error.code === '42501') { state.bills = null; state.billsNo = true; } return; } // a failed reload keeps the card already shown; a permission refusal removes it; sign-out clears it
      state.bills = CS.billsToday(r.data); state.billsNo = !state.bills; // 3.11.4: no Bills tile where the server gives this account no bills
    }).catch(function () { /* keep the last good card */ }).then(function () { if (my === H_bSeq && current === 'home' && state.layout) renderHome(); else if (my === H_bSeq && current === 'bills' && !H_sub && H_mod.mounted === 'bills') { var bx = $('H_mod-bills'); if (bx && window.BL_Bills) { H_mod.mounted = ''; renderModule('bills'); } } }); // 3.8.6: a cold start on #bills draws the list once the numbers arrive
  }
  // s136: the Supplies card on Today (every role), from supply_reminders_today_v1: what staff reminded about today. Empty, missing or failed: no card, nothing said.
  var H_sSeq = 0;
  function A_loadSupplies() {
    if (!state.access || state.suppliesAbsent) return;
    var my = ++H_sSeq;
    Promise.resolve().then(function () { return sb.rpc('supply_reminders_today_v1', { p_property_id: pid() }); }).then(function (r) {
      if (my !== H_sSeq) return;
      if (!r || r.error) { if (r && r.error && CS.rpcMissing(r.error)) state.suppliesAbsent = true; state.supplies = null; return; } // a failed call hides the card quietly
      state.supplies = CS.suppliesToday(r.data);
    }).catch(function () { state.supplies = null; }).then(function () { if (my === H_sSeq && current === 'home' && state.layout) renderHome(); });
  }
  // s143: the Money card on Today (owner, admin, finance) replaces the Expenses card: the month, what is waiting, one "Log money" door and the latest three rows. expenses_screen_v1 with p_limit 3.
  // Hidden while loading and on any error; sign-out clears it. An old server sends no title, by or covers: the row then falls back to the payee and the label.
  var H_eSeq = 0, MN_METHOD = { gcash: 'GCash', bank: 'Bank', cash: 'Cash', card: 'Card', other: 'Other' };
  function A_moneyRow(r) {
    var cv = r.covers && r.covers.from && r.covers.to ? CS.rangeLabel(r.covers.from, r.covers.to) : '', meta = (cv ? ['covers ' + cv, MN_METHOD[r.method]] : [r.label, r.payee]).filter(Boolean).join(' · ');
    return '<li><span>' + esc(r.date ? A_nb(CS.dayLabel(String(r.date).slice(0, 10))) : '') + '</span><span><b>' + esc(r.title || r.payee || r.label || 'Expense') + '</b>' + (meta ? '<span>' + esc(meta) + '</span>' : '') + '</span><span><span class="MN_amt">' + esc(r.amount == null || r.amount === '' || !isFinite(Number(r.amount)) ? '—' : A_peso(Number(r.amount))) + '</span>' + esc(r.by || '') + '</span></li>';
  }
  function A_loadExpenses() {
    if (!state.access || state.expensesAbsent || state.layout !== 'admin' || !/^(owner|admin|finance)$/.test(role() || '')) return;
    if (current === 'expenses') { state.expensesLate = true; return; } // D-479: the Expenses screen reads the same function itself; the Today card catches up when Today opens (route)
    var my = ++H_eSeq;
    Promise.resolve().then(function () { return sb.rpc('expenses_screen_v1', { p_property_id: pid(), p_limit: 3 }); }).then(function (r) {
      if (my !== H_eSeq) return;
      if (!r || r.error || !r.data || r.data.ok === false) { if (r && r.error && CS.rpcMissing(r.error)) state.expensesAbsent = true; state.expenses = null; return; } // an error hides the card
      state.expenses = r.data;
    }).catch(function () { state.expenses = null; }).then(function () { if (my === H_eSeq && current === 'home' && state.layout) renderHome(); });
  }
  // s109: owner/admin/finance: a payment request a staff member has sent stands out at the top of Today until it is paid.
  function A_peso(x) { return '₱' + (Number(x) || 0).toLocaleString('en-PH', { maximumFractionDigits: 2 }); }
  function A_sent(iso) { var d = new Date(iso); if (isNaN(d.getTime())) return ''; var day = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }); return 'sent ' + (state.payload && day === state.payload.today ? 'today' : CS.dayLabel(day)) + ' ' + CS.H_clock12(iso); }
  var R6_OFF = true; // 3.9.3 (round 6 boards): help lines, folds and the pay card above Needs you are switched off, not deleted
  function A_payBanner() {
    if (R6_OFF) return ''; // 3.9.3: the pay requests moved inside Needs you (R6_payBlock)
    var q = state.payReqs; if (!LINKS.pay || !q || !q.length || !/^(owner|admin|finance)$/.test(role() || '')) return '';
    var tot = q.reduce(function (s, r) { return s + (Number(r.total) || 0); }, 0), one = q.length === 1 ? q[0] : null; // 3.9.0 (board R5Today): open above Needs you, who and how much in the title
    return '<section class="card A_card F_span P_alert" role="status" aria-label="Payment requests waiting"><div class="P_alhead"><span class="P_alic">' + ICON('wallet', 's24') + '</span><div><span class="cap up">' + esc(one ? 'Pay request' + (one.created_at ? ' \u00b7 ' + A_sent(one.created_at).replace('sent today ', 'sent ') : '') : q.length + ' pay requests') + '</span><h2 class="hd">' +
      (one ? esc(CS.R5_first(one.payee_name) || 'Staff') + ' \u00b7 <span class="num">' + esc(A_peso(one.total)) + '</span>' : esc(q.length + ' requests') + ' \u00b7 <span class="num">' + esc(A_peso(tot)) + '</span>') + '</h2></div></div>' +
      (one ? '' : '<ul class="P_allist">' + q.slice(0, 3).map(function (r) { return '<li><span>' + esc(CS.R5_first(r.payee_name) || 'Staff') + (r.created_at ? ' · ' + esc(A_sent(r.created_at)) : '') + '</span><b class="num">' + esc(A_peso(r.total)) + '</b></li>'; }).join('') + '</ul>') +
      '<a class="btn btn-primary btn-block" href="' + esc(H_payUrl('admin.html')) + '">' + ICON('wallet', 's16') + 'Pay now</a></section>';
  }
  // 3.9.3 (board R6Today): inside Needs you, first: one row per waiting request (who, how much, what, when) with its own Pay, which opens that request on Pay and expenses.
  function R6_payBlock() {
    var q = R6_payQ(); if (!q.length) return '';
    var tot = q.reduce(function (s, r) { return s + (Number(r.total) || 0); }, 0), first = q.map(function (r) { return r.created_at || ''; }).filter(Boolean).sort()[0];
    return '<section class="card glass F_span R6_pay" aria-label="Pay requests waiting"><div class="R6_payh"><span class="cap up">' + esc('Pay requests' + (first ? ' \u00b7 since ' + CS.H_clock12(first) : '')) + '</span><b class="R6_payt">' + esc(CS.plural(q.length, 'waiting', 'waiting')) + ' \u00b7 <span class="num">' + esc(A_peso(tot)) + '</span></b></div>' +
      q.map(function (r) {
        var w = CS.R6_what(r), pf = CS.R6B_payFor(r); // 3.10.0 (board R6MPayFor): the same lines as on Pay and expenses
        return '<div class="rowi R6_prow"><span class="lead A_k-adgreen">' + ICON('wallet') + '</span><span class="mid"><span class="t">' + esc((CS.R5_first(r.payee_name) || 'Staff') + ' \u00b7 ') + '<span class="num">' + esc(A_peso(r.total)) + '</span></span>' + (pf.length ? '<ul class="R6B_for num" aria-label="What it pays">' + pf.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>' : '') + '<span class="s num">' + esc([w, r.created_at ? CS.H_clock12(r.created_at) : ''].filter(Boolean).join(' \u00b7 ')) + '</span></span>' +
          '<a class="btn btn-primary R6_pbtn" href="#payex/q/' + esc(encodeURIComponent(r.id)) + '" aria-label="' + esc('Pay ' + (String(r.payee_name || '').trim() || 'staff') + ' ' + A_peso(r.total)) + '">Pay</a></div>';
      }).join('') + '</section>';
  }
  // s109: a quiet labelled divider between the groups of Today.
  function S_sec(t) { return '<h2 class="S_sec F_span"><span>' + esc(t) + '</span></h2>'; }
  // s105: "Good to know" under the stay line of the Today card: the important notes and requests (CS.goodToKnow), the phone as a tap-to-call link (owner and admin only, like the guest card), the guest count when known, and the ID state.
  function A_goodToKnow(g, kind) {
    var gk = CS.goodToKnow(g, CS.canSeeGuestContact(role()), role()), href = '#calendar/' + (kind === 'house' ? 'house' : 'next'), facts = [];
    // s109: the phone and the guest count moved to the fact grid (A_grid); Good to know keeps the notes
    if (!gk.notes.length && !facts.length) return '';
    return '<div class="T_gtk" role="group" aria-label="Good to know"><span class="cap up">Good to know</span>' + gk.notes.map(function (n) {
      var kw = n.kind && n.kind !== 'note' ? n.kind.charAt(0).toUpperCase() + n.kind.slice(1) + ':' : ''; // s131: the kind word, bold
      return '<div class="T_key note-key">' + ICON('alert', 's16') + '<span class="T_nt">' + (n.mark ? '<b role="img" aria-label="Importance ' + n.mark.length + ' of 3">' + n.mark + '</b> ' : '') + (kw ? '<b>' + kw + '</b> ' : '') + esc(n.p) + (n.src ? ' · ' + esc(n.src) : '') + '</span></div>'; }).join('') +
      (gk.notes.length && gk.more > 0 ? '<a class="T_more" href="' + href + '">+' + gk.more + ' more ' + (gk.more === 1 ? 'note' : 'notes') + '</a>' : '') + (facts.length ? '<div class="T_facts">' + facts.join('') + '</div>' : '') + '</div>';
  }
  // The hero (photo, wordmark, pill, greeting) is built once; a redraw patches only the greeting and the buttons, so the photo is not decoded again and focus stays put.
  function A_heroPut(el, rest) {
    var h = el.firstElementChild;
    if (h && h.classList && h.classList.contains('A_hero') && h.querySelector) {
      var t = document.createElement('template'); t.innerHTML = A_hero(); var n = t.content.firstElementChild; // inert: the photo is not fetched or decoded again
      ['.A_greet', '.A_herorow'].forEach(function (q) { var a = h.querySelector(q), b = n.querySelector(q); if (a && b && a.innerHTML !== b.innerHTML) a.innerHTML = b.innerHTML; });
      while (h.nextSibling) el.removeChild(h.nextSibling);
      h.insertAdjacentHTML('afterend', rest);
    } else el.innerHTML = A_hero() + rest;
  }
  // Sign out lives on More (a wet-hand mis-tap away from the tab bar), except for supplies, who has no More; the footer says how fresh the screen is.
  // s126: supplies has no More tab, so Sign out sits at the foot of Today (a full-width 64 px row, the signed-in name under it).
  function A_signOutRow() { return '<nav class="card glass list F_span" aria-label="Account"><button class="rowi" type="button" data-act="signout"><span class="lead">' + ICON('logout') + '</span><span class="mid"><span class="t">Sign out</span><span class="s">' + esc(state.name || '') + '</span></span></button></nav>'; }
  function footerLine() { return '<div class="help F_span" style="text-align:center;margin-top:16px">Updated ' + esc(state.loadedAt ? CS.agoLabel(new Date(state.loadedAt).toISOString()) : 'just now') + ' · v' + CFG.version + '</div>'; }

  // The turnover: guest out, clean, guest in, against the 12:00 noon to 2:00 pm window. Slide (or tap) to start opens the checklist door; no second PIN from here.
  function S94_owedHref() { var d = doorDef('checklist'); return d && CS.doorAllowed('checklist', role()) ? CS.doorLink('checklist', d.url, location.origin, trustOn).href : '#home'; }
  function A_slideStart() {
    var d = doorDef('checklist'); if (!d || !CS.doorAllowed('checklist', role())) return '';
    var dl = CS.doorLink('checklist', d.url, location.origin, trustOn);
    return '<a class="A_slide" data-slide href="' + esc(dl.href) + '"' + (dl.external ? ' target="_blank" rel="noopener"' : '') + ' data-primary="start-cleaning" aria-label="Start cleaning"><span class="knob">' + ICON('slide', 's24') + '</span><span class="txt">Start cleaning</span></a>';
  }
  // 3.4.78 (D-461, frame F): the cleaner's reminder. A check-out 3 to 7 days ago (D-462) with no report sent (staff_pay_candidates_v1.missing_reports, the answer the owed card already reads) gets one calm row under the Turnover card.
  // Neutral, a link to the cleaning report, nothing blocks and no push is sent from here. Two rows at most.
  // missing_report_nudge (Dec 23, owner: "Staff should be notified on the app and gently nudge to send the reports"): a check-out with no cleaning report
  // (staff_reports_missing_v1: up to 7 days back, today's from 4:00 pm) is one calm row each, with the button that opens the checklist on that stay.
  // It goes once the report is saved (the next load). It replaces the 3-day meter row below; with the server read missing, the meter row stays as before.
  function M_loadMissing() {
    var acc = state.access; if (!sb || !sb.rpc) return;
    Promise.resolve(sb.rpc('staff_reports_missing_v1')).then(function (res) {
      if (state.access !== acc) return;
      var e = res && res.error, d = res && res.data;
      // a server without the function (or a refusal) keeps the old rows: null, so the 3-day meter row still works
      var rows = !e && d && d.ok === true && Array.isArray(d.missing) ? d.missing : null;
      if (JSON.stringify(rows) === JSON.stringify(state.missRows === undefined ? null : state.missRows)) return;
      state.missRows = rows; if (current === 'home' && state.layout) renderHome();
    }).catch(function (x) { try { console.warn('missing reports', x && x.message); } catch (y) {} });
  }
  function S_missHref(date) {
    var d = doorDef('checklist'); if (!d || !CS.doorAllowed('checklist', role())) return '#home';
    var dl = CS.doorLink('checklist', d.url, location.origin, trustOn); return dl.external ? CS.withStay(dl.href, date) : '#door/checklist/' + date;
  }
  // 3.11.13 (owner 25 Dec): the one card for every report not sent yet: the missing list and the reports paid ahead (state.owedRows), each check-out once,
  // newest first. Three rows show; the rest open in place under "Show all N" (no swipe). The card never says paid ahead.
  function S_missCard() {
    if (!state.payload || CS.isSupplies(role()) || state.layout === 'admin') return '';
    var rows = CS.reportsDue(state.missRows, state.owedRows, state.payload.today), n = rows.length; if (!n) return '';
    var open = !!state.S_missOpen;
    return '<section class="card glass F_span S_miss" data-open="' + (open ? '1' : '0') + '" aria-label="Cleaning reports not sent yet"><p class="t S_missHead">' + esc(n === 1 ? 'One cleaning report is not sent yet' : n + ' cleaning reports are not sent yet') + '</p>' +
      '<p class="help" style="margin:2px 0 10px">' + esc('When you have a moment, open each one and send it. The details you remember are enough.') + '</p>' +
      rows.map(function (r, i) {
        var st = CS.missingStay(r), when = r.days_late === 0 ? 'Today\u2019s check-out' : CS.dayShort(r.checkout_date) + ' check-out';
        return '<div class="S_missRow' + (i >= 3 ? ' S_missX' : '') + '"><span class="lead">' + ICON('clip') + '</span><span class="mid"><span class="t">' + esc(when) + '</span><span class="s">' + esc(st || 'Turnover clean') + '</span></span>' +
          '<a class="btn btn-secondary S_missGo" href="' + esc(S_missHref(r.checkout_date)) + '" data-miss="' + esc(r.checkout_date) + '">Send the report</a></div>';
      }).join('') +
      (n > 3 ? '<button class="S_missMore" type="button" data-act="miss-more" data-n="' + n + '" aria-expanded="' + open + '">' + esc(S_missWord(open, n)) + ICON('chevdown', 's16') + '</button>' : '') + '</section>';
  }
  function S_missWord(open, n) { return open ? 'Show fewer' : 'Show all ' + n; }
  function M2_meterDue() {
    if (Array.isArray(state.missRows)) return ''; // missing_report_nudge: the server's list (S_missCard) says it, with the stay
    if (role() !== 'cleaner' || !state.payload) return '';
    var due = CS.meterDueDates(state.meterDueRaw, state.payload.today); if (!due.length) return '';
    return '<nav class="card glass list F_span M2_due" aria-label="Meter reading still to send">' + due.map(function (d) { return row({ icon: 'clock', title: 'Meter reading for the ' + CS.dayLabel(d) + ' checkout is still to send.', sub: 'Open the cleaning report', href: S94_owedHref() }); }).join('') + '</nav>';
  }
  // 3.11.13 (owner 25 Dec, "remove the card - report still owed"): its dates are rows of the card above (S_missCard); state.owedRows still comes from the quiet mountOwed.
  function H_check(tone, word, text) {
    return '<div class="H_check H_t-' + tone + '"><span class="dot">' + ICON(tone === 'ok' ? 'check' : tone === 'warn' ? 'alert' : 'clock', 's16') + '</span><span class="k">' + esc(word) + '</span><b>' + esc(text) + '</b></div>';
  }
  // B1: the one primary button on Today, 56 px, per role. Cleaner on a turnover day: Start cleaning (the checklist door). Otherwise the most useful existing action.
  // Owner: Pay staff when a pay request is waiting, else the top attention item (opens the same "To look at" sheet as the pill).
  function A_primary(staff, turn) {
    var cls = 'btn btn-primary btn-block A_primary';
    if (staff) {
      if (!turn) return ''; // 3.4.1: no turnover, no primary button; the Cleaning fee row in the Work list already asks for it
      var go = A_slideStart(); if (go) return go;
      return LINKS.pay ? '<a class="' + cls + '" data-primary="cleaning-fee" href="' + esc(H_payUrl()) + '">Ask for the cleaning fee</a>' : '<a class="' + cls + '" data-primary="calendar" href="#calendar">Open the calendar</a>';
    }
    if (LINKS.pay && state.payWait > 0 && /^(owner|admin|finance)$/.test(role() || '')) return '<a class="' + cls + '" data-primary="pay-staff" href="' + esc(H_payUrl('admin.html')) + '">Pay staff</a>';
    var att = E_att(), atRisk = state.layout === 'admin' && CS.A_board(att).rows.some(function (r) { return r.group === 'risk'; }); // the board already carries the at-risk row as its action: one primary per issue
    if (att.phase === 'items' && att.top) return '<button class="' + (atRisk ? 'btn btn-ghost btn-block A_primary' : cls) + '" type="button" data-primary="attention" data-act="attn-open" aria-haspopup="dialog">' + esc(/^\d/.test(att.top) ? att.top : 'Review ' + att.top.toLowerCase()) + '</button>';
    return '<a class="' + cls + '" data-primary="calendar" href="#calendar">Open the calendar</a>';
  }
  // s110: after check-out and before the clean, the first walk-through: every issue found (damage, stains, missing or broken items) is reported before cleaning, in the checklist.
  // The cleaner screen cannot tell if the clean has started (progress is for managers), so it shows through the clean window until the clean-done card arrives.
  function S110_walkNudge() {
    var d = doorDef('checklist'), ok = d && CS.doorAllowed('checklist', role()), dl = ok ? CS.doorLink('checklist', d.url, location.origin, trustOn) : null;
    return '<div class="S_walk" role="note"><span class="S_walkic">' + ICON('clip', 's24') + '</span><div><b>Walk through first</b><p>Before cleaning, a look around the room helps. Slide to start below, then note each issue in the checklist: damage, stains, missing or broken items.</p></div></div>'; // one way in: the Slide to start below opens the checklist
  }
  // s116: a gentle tag at the top of Today for every role when a guest checks out today (the Turnover card's own today state).
  function A_outTime(p, ds, T) { var cg = p.current_guest; return CS.fmtTime(cg && cg.checkout_date === p.today && cg.checkout_time || ds.out.checkout_time) || T.outLabel; } // one out-time for the tag and the Turnover card
  function A_turnTag() {
    var p = state.payload, ds = p && dayStatusOf(p.today); if (!ds || !ds.out) return '';
    return '<p class="A_turntag" role="status">' + ICON('logout', 's16') + '<span>' + esc('Turnover today · out ' + A_outTime(p, ds, A_houseT())) + '</span></p>';
  }
  function A_turnoverCard(staff) {
    var p = state.payload, T = A_houseT(), clock = CS.A_turnoverClock(new Date(), T), ds = dayStatusOf(p.today), outToday = !!ds.out, inToday = !!ds.arrive;
    if (!outToday && !inToday) {
      var nx = staysOf().filter(function (st) { return st.checkout_date > p.today; })[0];
      var nextOut = nx ? ' · next out ' + CS.dayLabel(nx.checkout_date) + ', ' + T.outLabel : ' · nothing booked to leave soon';
      return '<section class="card glass A_card" aria-label="Turnover today"><span class="cap up">Turnover today</span><p class="sub" style="margin:0">' + esc('None today' + nextOut) + '</p>' + A_primary(staff, false) + '</section>';
    }
    var oT = outToday ? A_outTime(p, ds, T) : T.outLabel, win = clock.phase === 'window', closed = clock.phase === 'after';
    if (!staff) { // F4: the verdict. Three check rows with a glyph and a word; a row whose data is absent is not drawn.
      var rows = '', cl = CS.H_cleanLine(state.progress, clock), hl = CS.H_houseLine(A_notices(), p.today), raw = inToday ? H_readyRaw(ds.stay) : null, tg = CS.todayCardState(p, p.today).guest, noId = !!(inToday && tg && ds.stay && tg.checkin_date === p.today && (tg.uid && ds.stay.uid ? tg.uid === ds.stay.uid : tg.guest_name === ds.stay.guest_name)), rd = H_readyOf(raw, ds.stay, noId), rdFull = noId ? H_readyOf(raw, ds.stay) : rd; // s105: Good to know on the Today card owns the ID state
      if (cl) rows += H_check(cl.tone, 'Clean', cl.text);
      if (rd) rows += H_check(CS.H_readyOk(rd) ? 'ok' : 'warn', 'Arrival', CS.H_readyLine(rd));
      if (hl) rows += H_check(hl.tone, 'House', hl.text);
      return '<section class="card glass A_card' + (outToday ? ' A_turnnow' : '') + '" aria-label="Turnover today"><div class="row-between"><span class="cap up">Turnover today</span></div><p class="strong H_tline" style="margin:0">' + esc('Today · out ' + oT + ' · in ' + T.inLabel) + '</p>' +
        (rows ? '<div class="H_checks">' + rows + '</div>' : '') + ((rd && !CS.H_readyOk(rd)) || (noId && rdFull && rdFull.id === false) ? H_readyBlock(raw, ds.stay, true, noId) : '') + A_primary(false, true) + '</section>';
    }
    var nudge = outToday && clock.phase === 'window' && !state.cleanDone ? S110_walkNudge() : '';
    var steps = '<div class="A_steps">' +
      '<div><span class="dot">' + ICON('logout', 's16') + '</span><span>Guest out</span><b>' + esc(outToday ? oT : 'None today') + '</b></div>' +
      '<div class="' + (win ? 'now' : '') + '"><span class="dot">' + ICON('sparkles', 's16') + '</span><span>Clean</span><b>' + esc(closed ? 'Closed' : win ? 'Until ' + CS.A_shortTime(T.check_in) : 'From ' + CS.A_shortTime(T.check_out)) + '</b></div>' +
      '<div><span class="dot">' + ICON('user', 's16') + '</span><span>Guest in</span><b>' + esc(inToday ? T.inLabel : 'None today') + '</b></div></div>';
    var title = [outToday ? 'Guest out ' + oT : '', inToday ? (ds.stay.guest_name || 'Guest') + ' in ' + T.inLabel : ''].filter(Boolean).join(' · ');
    return '<section class="card glass A_card' + (outToday ? ' A_turnnow' : '') + '" aria-label="Turnover today"><div class="row-between"><span class="cap up">Turnover today</span></div><p class="strong H_tline" style="margin:0">' + esc(title) + '</p>' +
      steps + '<p class="num H_until" style="margin:0">' + esc(CS.H_untilLine(clock, inToday)) + '</p>' + nudge + A_primary(true, true) + '</section>';
  }
  // MF1: the clean-done card (the checklist posts cs-clean-done). Primary leads straight into the pay request for that clean.
  function H_cleanDoneCard() {
    var c = state.cleanDone; if (!c) return '';
    if (Date.now() - c.at > 86400000) { state.cleanDone = null; return ''; }
    var ms = c.finishedAt && c.startedAt ? new Date(c.finishedAt).getTime() - new Date(c.startedAt).getTime() : NaN, mins = isFinite(ms) && ms > 0 ? Math.round(ms / 60000) : 0;
    var took = mins ? (mins >= 60 ? Math.floor(mins / 60) + ' h ' + (mins % 60) + ' min' : mins + ' min') : '', ds = state.payload ? dayStatusOf(state.payload.today) : null, T = A_houseT();
    var first = String(state.name || '').split(/\s+/)[0], arr = ds && ds.arrive ? String(ds.stay.guest_name || '').trim().split(/\s+/)[0] : '';
    var thanks = state.layout === 'staff' ? '<p class="S_thanks" role="status">' + ICON('sparkles', 's16') + '<span>' + esc('Thank you' + (first ? ', ' + first : '') + '. The house is ready' + (arr ? ' for ' + arr : '') + '.' + (c.issues ? ' Thank you also for reporting ' + CS.plural(c.issues, 'issue') + '. It helps us look after the house.' : '')) + '</span></p>' : '';
    return '<section class="card glass A_card H_cleandone" id="H_cleandone" aria-label="Clean done"><h2 class="hd">' + esc('Clean done' + (took ? ' · ' + took : '')) + '</h2>' + thanks +
      (ds && ds.arrive ? '<p class="sub" style="margin:0">' + esc((ds.stay.guest_name || 'Guest') + ' in at ' + T.inLabel) + '</p>' : '') +
      '<p class="sub" style="margin:0">' + esc((c.issues ? CS.plural(c.issues, 'issue') + ' logged' : 'No issues logged') + ' · ' + CS.plural(c.photos, 'photo')) + '</p>' +
      // Dec 31 (owner): the fee is saved with the report and asked for whenever she likes, so nothing here pushes: Ask now, a day, or later.
      '<p class="sub" style="margin:0"><b>Your cleaning fee is saved.</b> Ask for it any time.</p>' +
      '<a class="btn btn-secondary btn-block" href="' + esc(H_payUrl('', c.id ? '?clean=' + encodeURIComponent(c.id) : '')) + '">Ask for the cleaning fee</a>' +
      '<label class="field"><span>Or remind me on</span><input type="date" class="input" data-H-payday min="' + esc(state.payload ? state.payload.today : '') + '" aria-label="Remind me to ask for the cleaning fee on"></label>' +
      '<button class="btn btn-ghost" type="button" data-act="clean-done-hide">Later</button></section>';
  }
  // The day she chose: one quiet card from that day, until she asks or puts it away. Kept on this phone only.
  var H_PAYDAY = 'cs_pay_day_v1';
  function H_payDay() { try { var o = JSON.parse(localStorage.getItem(H_PAYDAY) || 'null'); return o && /^\d{4}-\d{2}-\d{2}$/.test(String(o.day)) ? o : null; } catch (e) { return null; } }
  function H_payDaySet(o) { try { if (o) localStorage.setItem(H_PAYDAY, JSON.stringify(o)); else localStorage.removeItem(H_PAYDAY); } catch (e) { /* no storage: she can still ask from Pay */ } }
  function H_payDayCard() {
    var o = H_payDay(); if (!o || !state.payload || state.cleanDone || o.day > state.payload.today) return '';
    return '<section class="card glass A_card" id="H_payday" aria-label="Cleaning fee reminder"><h2 class="hd">Ask for your cleaning fee?</h2><p class="sub" style="margin:0">You asked to be reminded today.</p>' +
      '<a class="btn btn-secondary btn-block" data-act="pay-day-hide" href="' + esc(H_payUrl('', o.id ? '?clean=' + encodeURIComponent(o.id) : '')) + '">Ask for the cleaning fee</a><button class="btn btn-ghost" type="button" data-act="pay-day-hide">Later</button></section>';
  }
  // Notices card: reads notices_v1. Absent RPC = no card. While the first read is out, a reserved block holds the place.
  function A_noticesCard() {
    var v = A_notices();
    if (state.noticesAbsent) return '';
    var loading = !v && state.noticesLoading, items = v ? v.all.slice(0, 2) : [], body;
    if (!v) body = loading ? '<div class="skel" style="height:72px"></div>' : '<p class="sub" style="margin:0">No connection. <button class="btn btn-ghost btn-sm" type="button" data-act="refresh">Try again</button></p>';
    else body = items.length ? '<div class="A_nlist">' + items.map(function (n) { var h = CS.H_noticeHead(n); return row({ icon: A_noticeIcon(n.type), tile: n.type, title: h.title, sub: h.sub, href: '#calendar/notices', hint: n.title + (n.sub ? ' · ' + n.sub : '') }); }).join('') + '</div>' : '<p class="sub" style="margin:0">A quiet day. No notices.</p>';
    var mgr = CS.canSeeGuestContact(role()), add = mgr && v ? '<button class="btn btn-secondary btn-block H_addrow" type="button" data-act="notice-add-open" data-date="' + esc(state.payload.today) + '">' + ICON('plus', 's16') + 'Add a notice</button>' : '';
    return '<section class="card glass A_card A_noticecard' + (mgr ? ' H_mgr' : '') + '" aria-label="Notices"' + (loading ? ' aria-busy="true"' : '') + '><div class="A_head"><h2>Notices</h2>' + (v ? '<a href="#calendar/notices">' + (v.counts.all ? 'See all ' + v.counts.all : 'Open') + ICON('chev', 's16') + '</a>' : '') + '</div>' + body + add + '</section>';
  }
  // ---------------------------------------------------------------- s91: "Needs action" (Home for owner, admin, finance; replaces the Notices card there)
  // One list from CS.E_attention (so the pill and this card always count the same). The whole row is the action; a finding also has a trailing "Mark handled".
  // Brownouts and water cuts are information: they live in the Heads-up rows below. A row goes the moment its fix is sent; if the write fails it comes back with the reason.
  var B_gone = {}; // 'f:<finding key>' / 'n:<notice id>' just fixed: hidden from the card and the pill until the reload has landed or the write failed
  var B_order = []; // the data-bkey of every row of the last draw, in order, so focus can move to the next row after a fix
  function B_loadReview() { // admin_review_queue_v1: only the count is kept (follow-up: a count-only RPC, so the page stops fetching the rows just to count them). A missing function counts nothing; a failed read leaves the last count.
    if (state.layout !== 'admin' || !/^(owner|admin|finance)$/.test(role() || '')) return;
    sb.rpc('admin_review_queue_v1', { p_property_id: pid() }).then(function (r) {
      var d = r && r.data;
      if (r.error) { if (CS.rpcMissing(r.error)) state.reviewN = 0; return; }
      state.reviewN = d && d.ok !== false ? (typeof d.count === 'number' ? d.count : Array.isArray(d.rows) ? d.rows.length : Array.isArray(d) ? d.length : 0) : 0;
    }).catch(function () {}).then(function () { if (current === 'home' && state.layout) renderHome(); });
  }
  // One row per overlapping PAIR of bookings (not per night): who, which nights, how many, and the first night to open.
  function A_clashPairs() {
    var out = [], seen = {}, st = state.payload ? staysOf() : [];
    A_clashList().forEach(function (d) {
      var on = st.filter(function (s) { return d >= s.checkin_date && d < s.checkout_date; }), a, b, k, from, end;
      for (a = 0; a < on.length; a++) for (b = a + 1; b < on.length; b++) {
        k = (on[a].uid || on[a].guest_name || '') + '|' + on[a].checkin_date + '~' + (on[b].uid || on[b].guest_name || '') + '|' + on[b].checkin_date; if (seen[k]) continue; seen[k] = 1;
        from = on[a].checkin_date > on[b].checkin_date ? on[a].checkin_date : on[b].checkin_date; end = on[a].checkout_date < on[b].checkout_date ? on[a].checkout_date : on[b].checkout_date;
        out.push({ key: k, a: on[a].guest_name || 'Guest', b: on[b].guest_name || 'Guest', from: from, to: CS.addDays(end, -1), nights: Math.max(1, CS.daysBetween(from, end)), first: d });
      }
    });
    return out;
  }
  function B_resolveKey(r) { // the finding key ack_verifier_finding_v1 wants, or null (not a single finding, or not an owner/admin)
    if (!CS.canSeeGuestContact(role()) || !r.go) return null;
    if (r.go.kind === 'finding' || r.go.kind === 'checks') return r.go.key || null;
    var w = r.go.kind === 'warn' ? findWarn(r.go.key) : null;
    return w && w.kind === 'verifier' ? CS.findingKey(w, state.tasks && state.tasks.tasks) : null;
  }
  function B_findRow(key) { var rows = CS.A_board(E_att()).rows, i; for (i = 0; i < rows.length; i++) if (rows[i].key === key) return rows[i]; return null; }
  function B_t1Hidden(board) { var shown = 0; board.rows.forEach(function (r) { if (r.tier < 2) shown++; }); return (board.urgent || 0) > shown; } // a tier 1 row sits inside "See all": keep that row in view while folded
  function B_target(r) { // -> { tag, attrs, ext } for the row's own action, or null when this role has nowhere to go
    var g = r.go || {}, l = null;
    if (g.kind === 'tasks') return { tag: 'a', attrs: ' href="#tasks" data-act="attn-tasks" data-filter="' + esc(g.filter) + '"' };
    if (g.kind === 'day') return { tag: 'button', attrs: ' type="button" data-act="notice-cal" data-date="' + esc(g.date) + '"' };
    if (g.kind === 'all') return { tag: 'button', attrs: ' type="button" data-act="attn-open" aria-haspopup="dialog"' };
    if (g.kind === 'warn') return { tag: 'button', attrs: ' type="button" data-warn="' + esc(g.key) + '" aria-haspopup="dialog"' };
    if (g.kind === 'sphones') return { tag: 'button', attrs: ' type="button" data-act="sphones-open" aria-haspopup="dialog"' }; // guide access: the Staff phones sheet
    if (g.kind === 'gname') return { tag: 'button', attrs: ' type="button" data-act="gname-open" aria-haspopup="dialog"' }; // D-471: the sheet that approves or blocks a guide name
    if (g.kind === 'checks') return { tag: 'button', attrs: ' type="button" data-act="checks-open" aria-haspopup="dialog"' }; // D-463: the in-app sheet that reads each check and closes it
    if (g.kind === 'bookings') l = /^(owner|admin)$/.test(role() || '') ? { href: '#bookings', external: false } : (A_hubLink('bookings/inquiries') || { href: CS.INQUIRIES_URL, external: true });
    else if (g.kind === 'inbox') l = { href: '#inbox', external: false };
    else if (g.kind === 'pay') l = LINKS.pay ? { href: H_payUrl('admin.html'), external: false } : null;
    else if (g.kind === 'review') l = /^(owner|admin)$/.test(role() || '') ? { href: '#money/review', external: false } : A_hubLink('finance');
    else if (g.kind === 'inventory') l = { href: '#stock', external: false };
    else if (g.kind === 'notices') l = { href: '#calendar/notices', external: false };
    else if (g.kind === 'finding') l = /^(owner|admin)$/.test(role() || '') ? { href: '#system', external: false } : { href: '#tasks', external: false }; // 3.4.77 (F3): the fix and Mark handled live on System (owner, admin); other roles keep Tasks, System says "Not available" to them
    return l ? { tag: 'a', attrs: ' href="' + esc(l.href) + '"' + (l.external ? ' target="_blank" rel="noopener"' : ''), ext: l.external } : null;
  }
  function B_ask(key, what, yes) { // the confirm that takes the place of one row: same 64 px, focus on the confirm button
    return '<li class="B_row B_confirm" data-bkey="' + esc(key) + '"><span class="sr" id="B_ask">' + esc(what) + '</span><button class="btn btn-primary btn-sm" type="button" id="B_yes" data-act="board-yes" data-bkey="' + esc(key) + '" aria-describedby="B_ask">' + esc(yes) + '</button>' +
      '<button class="btn btn-ghost btn-sm" type="button" data-act="board-no">Keep</button></li>';
  }
  function B_tile(tone, glyph) { return '<span class="lead B_t-' + tone + (AD_draw ? ' LC_tl A_t-lc' : '') + '">' + ICON(glyph) + '</span>'; } // 3.11.0 (board TodayAfter): inside Needs you a tile is red, amber or plain grey
  function B_rowHtml(r, i) {
    if (state.bconfirm === r.key) return r.red ? B_ask(r.key, 'Snooze 3 days?', 'Snooze') : B_ask(r.key, 'Mark this handled?', 'Mark handled');
    var rk = B_resolveKey(r), sid = 'B_s' + i, tg = B_target(r), num = r.count > 1 && !/\d/.test(r.title);
    if (AD_draw && r.group === 'air') { var ar = LC_airRow(r); if (ar) return ar; } // 3.11.0 (board TodayAfter): the open nights open in place, with the calendar link, the dates to copy and how to do it
    var inner = B_tile(r.tone, r.glyph) + '<span class="mid"><span class="t">' + esc(r.title) + '</span><span class="s" id="' + sid + '">' + esc(r.sub || '') + '</span></span>' +
      (num ? '<span class="count" aria-hidden="true">' + esc(r.count) + '</span><span class="sr">' + esc(r.count + ' items') + '</span>' : '') + '<span class="chev">' + ICON(tg && tg.ext ? 'ext' : 'chev', tg && tg.ext ? 's16' : '') + '</span>';
    var main = tg ? '<' + tg.tag + ' class="rowi"' + tg.attrs + ' aria-describedby="' + sid + '">' + inner + '</' + tg.tag + '>' : '<div class="rowi">' + inner + '</div>';
    return '<li class="B_row H_attrow" data-bkey="' + esc(r.key) + '">' + main +
      (rk ? '<button class="iconbtn" type="button" data-act="board-ask" data-bkey="' + esc(r.key) + '" aria-label="' + esc((r.red ? 'Snooze 3 days: ' : 'Mark handled: ') + r.title) + '">' + ICON(r.red ? 'clock' : 'check', 's24') + '</button>' : '') + '</li>';
  }
  function B_headHtml(h, i) {
    if (state.bconfirm === h.key) return B_ask(h.key, 'Close this notice?', 'Close notice');
    var ty = CS.A_NOTICE_TYPES[h.type] || CS.A_NOTICE_TYPES.note, sid = 'B_h' + i;
    var inner = B_tile('info', ty.icon) + '<span class="mid"><span class="t">' + esc(h.title) + '</span><span class="s" id="' + sid + '">' + esc(h.sub) + '</span></span><span class="chev">' + ICON('chev') + '</span>';
    var main = h.date ? '<button class="rowi" type="button" data-act="notice-cal" data-date="' + esc(h.date) + '" aria-describedby="' + sid + '">' + inner + '</button>' : '<a class="rowi" href="#calendar/notices" aria-describedby="' + sid + '">' + inner + '</a>';
    return '<li class="B_row H_attrow" data-bkey="' + esc(h.key) + '">' + main + (h.closable ? '<button class="iconbtn" type="button" data-act="board-ask" data-bkey="' + esc(h.key) + '" aria-label="' + esc('Close notice: ' + h.title) + '">' + ICON('close', 's24') + '</button>' : '') + '</li>';
  }
  // -> { html, top }: top = a tier 1 or tier 2 row exists, so the card sits above the Turnover card
  function B_build() {
    var att = E_att(), v = A_notices(), board = CS.A_board(att, { flat: AD_draw }), mgr = CS.canSeeGuestContact(role()), when = state.loadedAt ? CS.clockLabel(new Date(state.loadedAt).toISOString()) : '';
    var heads = v && !state.noticesAbsent ? CS.A_heads(v, role(), { gone: B_gone, today: state.payload.today }) : [], busy = att.phase === 'loading', keys = [], body = '', hrows = '';
    board.rows.forEach(function (r) { keys.push(r.key); });
    if (heads.length) {
      var fold = AD_draw ? heads.length > 1 : board.rows.length >= 3, shown = fold ? (state.bheads ? heads : []) : heads.slice(0, 2);
      if (fold) hrows += '<li class="B_row"><button class="rowi" type="button" data-act="heads-toggle" aria-expanded="' + (state.bheads ? 'true' : 'false') + '">' + B_tile('info', 'bell') + '<span class="mid"><span class="t">' + esc(AD_draw ? CS.plural(heads.length, 'notice') : 'Heads-up · ' + CS.plural(heads.length, 'notice')) + '</span><span class="s">' + esc(heads[0].title) + '</span></span><span class="chev turn">' + ICON('chev') + '</span></button></li>';
      shown.forEach(function (h, i) { keys.push(h.key); hrows += B_headHtml(h, i); });
      if (!fold && heads.length > 2) hrows += '<li class="B_row"><a class="rowi" href="#calendar/notices"><span class="mid"><span class="t">' + esc('See all ' + heads.length + ' notices') + '</span></span><span class="chev">' + ICON('chev') + '</span></a></li>';
    }
    var foldOn = !busy && board.n > 0 && !AD_draw, open = foldOn && B_foldOpen(); // 3.9.0 (board R5Today): inside Needs you the rows show at once, no second fold
    // 3.4.77 (D-460): Needs action is folded by default. One header row is the button; a tier 1 row (blocks an arrival, a near clash, overdue) stays in view under it. Open or shut is kept on this device (cs-fold-needs).
    if (foldOn && !open) { keys = []; board.rows.forEach(function (r) { if (r.tier < 2 || (r.more && B_t1Hidden(board))) keys.push(r.key); }); }
    B_order = keys;
    if (busy) body = '<div class="skel" style="height:96px"></div>';
    else if (!board.n && (att.phase === 'offline' || att.phase === 'stale')) body = '<p class="sub" style="margin:0">' + esc((att.phase === 'offline' ? 'No connection.' : 'Could not update.') + (when ? ' Last checked ' + when + '.' : '')) + ' <button class="btn btn-ghost btn-sm" type="button" data-act="refresh">Try again</button></p>';
    else if (!board.n) body = '<div class="B_clear B_calm"><span class="lead B_t-ok">' + ICON('sparkles') + '</span><span><b>All calm at Cascade.</b><span class="s">' + esc('Nothing needs you right now · checked ' + (when || 'just now')) + '</span></span></div>';
    var rowsH = board.n && !busy ? board.rows.map(B_rowHtml) : [], keep = '', rest = '';
    if (foldOn) board.rows.forEach(function (r, i) { if (r.tier < 2 || (r.more && B_t1Hidden(board))) keep += rowsH[i]; else rest += rowsH[i]; }); else rest = rowsH.join('');
    var list = rest + hrows;
    var note = board.n && (att.partial || att.phase === 'offline' || att.phase === 'stale') ? '<p class="help" style="margin:0">' + esc(att.partial ? 'Some items could not be loaded.' : (att.phase === 'offline' ? 'No connection' : 'Could not update') + (when ? ' · showing ' + when : '')) + ' <button class="btn btn-ghost btn-sm" type="button" data-act="refresh">Try again</button></p>' : '';
    var add = mgr && v && !state.noticesAbsent ? '<button class="btn btn-ghost btn-sm B_add" type="button" data-act="notice-add-open" data-date="' + esc(state.payload.today) + '">' + ICON('plus', 's16') + 'Add a notice</button>' : '';
    var cnt = board.n ? '<span class="count B_total" aria-hidden="true">' + esc(board.n > 99 ? '99+' : board.n) + '</span><span class="sr">' + esc(board.n + (board.n === 1 ? ' thing needs action' : ' things need action')) + '</span>' : '';
    if (foldOn) {
      var topRow = board.rows[0], t1n = board.urgent, allRisk = t1n && board.urgentRisk === t1n, sub;
      if (t1n) sub = allRisk ? t1n + (t1n === 1 ? ' blocks an arrival' : ' block arrivals') : t1n + (t1n === 1 ? ' needs you first' : ' need you first');
      else sub = topRow.group === 'inbox' && topRow.count ? CS.plural(topRow.count, 'guest') + ' waiting for a reply' : topRow.title;
      return { top: board.top, html: '<section class="card glass A_card B_card" id="B_card" data-fold="1" aria-label="Needs action"><button class="B_foldhd" type="button" id="B_h" data-act="needs-fold" aria-expanded="' + (open ? 'true' : 'false') + '" aria-controls="B_rest">' + B_tile(topRow.tone, topRow.glyph) +
        '<span class="mid"><span class="t">Needs action</span><span class="s">' + esc(sub) + '</span></span>' + cnt + '<span class="chev turn">' + ICON('chevdown', 's24') + '</span></button>' +
        '<p class="B_msg">' + esc(state.bmsg || '') + '</p>' + (keep ? '<ul class="B_list B_keep" role="list">' + keep + '</ul>' : '') + note +
        '<div class="B_rest" id="B_rest"' + (open ? '' : ' hidden') + '>' + (list ? '<ul class="B_list" role="list">' + list + '</ul>' : '') + add + '</div></section>' };
    }
    if (AD_draw) { // 3.9.0 (board R5Today): inside Needs you, one list, no second heading. 3.10.0 (board R6MTodayAdmin): the reports to review are the Reports row under House;
      // each booking to confirm is its own row with Confirm (the receipt matches) or Review (it is short), in the place of the one "N bookings to confirm" row
      // 3.11.0 (board TodayAfter): no card inside the card, one flat list: the kinds by weight, the extra items after the bookings, the open Airbnb nights, the notices last. See all, Add a request and Add a notice are links at the foot (LC_foot).
      var bkr = AD_bookRows(), xr = DC_row() + RC_ireqCard(), airIn = false, put = false, l2 = '';
      if (!busy) board.rows.forEach(function (r, i) {
        if (r.group === 'air') airIn = true; if (!put && r.rank > 5) { l2 += xr; put = true; }
        l2 += r.group === 'confirm' && bkr ? bkr : rowsH[i];
      });
      if (!put) l2 += xr; if (!busy) l2 += DC_nyHtml(); if (!airIn && !busy) l2 += H_recToday(); l2 += hrows;
      return { top: !busy && board.top, html: LC_sec((busy || (!board.n && !xr) || att.phase === 'offline' || att.phase === 'stale') && !board.n ? body : '', l2, note, busy) };
    }
    return { top: !busy && board.top, html: '<section class="card glass A_card B_card" id="B_card" aria-label="Needs action"' + (busy ? ' aria-busy="true"' : '') + '><div class="A_head"><h2 id="B_h" tabindex="-1">Needs action</h2>' + cnt + '</div>' +
      '<p class="B_msg">' + esc(state.bmsg || '') + '</p>' + body + (list ? '<ul class="B_list" role="list">' + list + '</ul>' : '') + note + add + '</section>' };
  }
  // ---- 3.11.0 (board TodayAfter): Needs you as one flat card.
  function LC_sec(body, list, note, busy) {
    return '<section class="B_card LC_ny" id="B_card" aria-label="Needs you"' + (busy ? ' aria-busy="true"' : '') + '><p class="B_msg">' + esc(state.bmsg || '') + '</p>' + (body ? '<div class="LC_say">' + body + '</div>' : '') +
      '<div class="B_rest" id="B_rest">' + (list ? '<ul class="B_list" role="list">' + list + '</ul>' : '') + '</div>' + (note ? '<div class="LC_say">' + note + '</div>' : '') + '</section>';
  }
  // A row that opens in place (open or shut is kept by its data-tc key, like the other folds of Today).
  function LC_fold(key, tone, glyph, title, sub, body, cls) {
    return '<li class="B_row H_attrow LC_frow' + (cls ? ' ' + cls : '') + '" data-bkey="' + esc(key) + '"><details class="TC_dis LC_det" data-tc="' + esc(key) + '" data-def="0"' + (TC_isOpen(key, false) ? ' open' : '') + '><summary class="rowi">' + B_tile(tone, glyph) +
      '<span class="mid"><span class="t">' + esc(title) + '</span><span class="s">' + esc(sub || '') + '</span></span><span class="chev">' + ICON('chevdown') + '</span></summary><div class="LC_fb">' + body + '</div></details></li>';
  }
  // The open Airbnb nights of one stay, the same words on Today and on the day sheet: Airbnb's calendar, the dates to copy, and which nights to tap.
  function LC_airActs(nights, day) {
    var L = window.R_Record.lib, runs = L.runsOf(nights), copy = 'Block on Airbnb: ' + runs.map(function (r) { return CS.R6B_range(r.from, r.to) + ' (' + CS.plural(CS.daysBetween(r.from, r.to), 'night') + ')'; }).join('; ');
    return '<div class="LC_links"><a class="LC_link" href="' + esc(L.AIRBNB_URL) + '" target="_blank" rel="noopener noreferrer">Open Airbnb</a><button class="LC_link" type="button" data-ra="copy" data-rc="' + esc(copy) + '">Copy dates</button>' +
      (day ? '<button class="LC_link" type="button" data-act="notice-cal" data-date="' + esc(day) + '">Open the day</button>' : '') + '</div>';
  }
  function LC_airHow(nights) { return 'In Airbnb, open the calendar, tap ' + CS.LC_nights(nights) + ', then Block nights. This line clears by itself after the next sync.'; }
  function LC_airRow(r) {
    if (!H_recOk() || !state.payload) return ''; var gaps = A_airGaps(); if (!gaps.length) return '';
    var g = gaps[0], more = gaps.slice(1), one = g.ranges[0], near = one.from <= CS.addDays(state.payload.today, 3);
    return LC_fold('air', near ? 'warn' : 'info', 'calendar', 'Block ' + CS.R6B_range(one.from, one.to) + ' on Airbnb', g.who + (more.length ? '. ' + CS.plural(more.length, 'more stay') + ' after this one' : ''),
      '<p class="help">' + esc(LC_airHow(g.nights)) + '</p>' + LC_airActs(g.nights, one.from) +
      (more.length ? '<p class="LC_lbl">Next to block</p><ul class="LC_more" role="list">' + more.map(function (m) { return '<li><span>' + esc(m.who) + '</span><span class="num">' + esc(m.ranges.map(function (x) { return CS.R6B_range(x.from, x.to); }).join(', ')) + '</span></li>'; }).join('') + '</ul>' : ''));
  }
  function LC_foot() {
    var v = A_notices(), mgr = CS.canSeeGuestContact(role()), n = NY_count().count;
    return '<div class="LC_foot"><button class="LC_link" type="button" data-act="attn-open" aria-haspopup="dialog">See all <span id="NY_all" class="num">' + n + '</span></button>' + (mgr ? '<button class="LC_link" type="button" data-act="ireq-open">Add a request</button>' : '') +
      (mgr && v && !state.noticesAbsent ? '<button class="LC_link" type="button" data-act="notice-add-open" data-date="' + esc(state.payload.today) + '">Add a notice</button>' : '') + '</div>';
  }
  function B_foldOpen() { // the person's choice on this device: a '1'/'0' flag, nothing personal; default shut
    if (state.bfoldOpen !== undefined) return state.bfoldOpen;
    var ls = store('localStorage'), v = null; try { v = ls ? ls.getItem('cs-fold-needs') : null; } catch (e) { v = null; } return v === '1';
  }
  function B_foldSet(on) { state.bfoldOpen = !!on; var ls = store('localStorage'); try { if (ls) ls.setItem('cs-fold-needs', on ? '1' : '0'); } catch (e) { /* kept for this visit only */ } }
  // The Home view is rebuilt with innerHTML on every draw, so a live region inside it is born holding its text and is never announced. The announcer is the persistent one outside the views.
  function B_say(msg) {
    state.bmsg = msg; var l = $('E_attn-live'); if (l) l.textContent = msg;
    var t = setTimeout(function () { if (state.bmsg === msg) { state.bmsg = ''; if (l) l.textContent = ''; if (current === 'home' && state.layout && !state.bbusy) renderHome(); } }, 5000); if (t && t.unref) t.unref();
  }
  // renderHome replaces every node, so a focused control is remembered by what it is (id, or its row key and action) and found again afterwards; a later redraw never steals focus
  function B_focusSel() {
    var f = document.activeElement, a, k, li; if (state.bfocus) { var s0 = state.bfocus; state.bfocus = ''; return s0; }
    if (!f || !f.getAttribute || f === document.body || (f.closest && !f.closest('#v-home'))) return '';
    if (f.id) return '#' + f.id; a = f.getAttribute('data-act'); k = f.getAttribute('data-bkey');
    if (a && k) return '[data-act="' + a + '"][data-bkey="' + k + '"]'; if (a === 'heads-toggle') return '[data-act="heads-toggle"]';
    li = f.closest ? f.closest('li[data-bkey]') : null; return li && li.getAttribute('data-bkey') && /\browi\b/.test(f.className || '') ? '[data-bkey="' + li.getAttribute('data-bkey') + '"] .rowi' : '';
  }
  function B_refocus(sel) { if (!sel) return; try { var n = document.querySelector(sel); if (n && n.focus) n.focus(); } catch (x) { /* focus is a courtesy */ } }
  function B_do(key) { // a confirmed Mark handled or Close: the row leaves at once; a failed write brings it back with the reason
    if (state.bbusy || !key || !CS.canSeeGuestContact(role())) return;
    var rpc, args, gk, ok, at = B_order.indexOf(key), next = at >= 0 ? (B_order[at + 1] || B_order[at - 1] || '') : '';
    if (key.indexOf('n:') === 0) { var id = key.slice(2); if (!/^[\w-]{1,64}$/.test(id)) return; rpc = 'ops_notice_close_v1'; args = { p_id: id, p_property_id: pid() }; gk = key; ok = 'Notice closed.'; }
    else { var r = B_findRow(key), k = r && B_resolveKey(r); if (!k) return; rpc = 'ack_verifier_finding_v1'; args = { p_key: k }; gk = 'f:' + k; ok = r.red ? 'Snoozed for 3 days.' : 'Marked handled.'; }
    state.bbusy = true; state.bconfirm = ''; state.bmsg = ''; B_gone[gk] = 1; if (current === 'home') renderHome();
    var landed = false;
    sb.rpc(rpc, args).then(function (res) { // the message line is the one announcer: no toast
      if (res.error) throw res.error;
      if (res.data && res.data.ok === false) throw { message: res.data.error || 'not ok' };
      landed = true; B_say(ok); E_vibe('tap');
      return gk.indexOf('n:') === 0 ? A_loadNotices() : Promise.all([loadHome({ again: true }), loadTasks(), V_load()]).then(function () { return H_nLast; }); // loadHome refreshes the notices too: one notices_v1 read either way
    }).then(function () { if (landed && !state.error && !state.noticesFailed) delete B_gone[gk]; }).catch(function (e) {
      if (!landed) { delete B_gone[gk]; E_vibe('error'); }
      B_say(landed ? ok : CS.rpcMissing(e) ? 'Available after the next update.' : e && e.code === '42501' ? 'Only an owner or admin can change this.' : 'That did not save. Check your signal and try again.');
    }).then(function () {
      state.bbusy = false; if (current === 'home' && state.layout) renderHome();
      try { var nx = landed && next ? document.querySelector('[data-bkey="' + next + '"] .rowi') : null, f = nx || $('B_h'); if (f && f.focus) f.focus(); } catch (x) { /* focus is a courtesy */ }
    });
  }
  function A_noticeIcon(type) { return type === 'house' ? 'house' : (CS.A_NOTICE_TYPES[type] || CS.A_NOTICE_TYPES.note).icon; }
  // F_: a label and its card travel as one grid item (F_group), so a two-column grid never splits them
  // 3.5.2 (board 18): Shortcuts in the eight kinds, each with its own colour, in this order; a kind with nothing for this role is not drawn.
  var H_KINDS = [['guests', 'Guests and messages'], ['bookings', 'Bookings and calendar'], ['money', 'Money'], ['stock', 'Stock and supplies'], ['work', 'Work and checklists'], ['figures', 'Figures and admin'], ['guides', 'Guides and help'], ['house', 'House and settings']];
  function H_kindCards(rows, tiles) { return H_KINDS.map(function (k) { return rows[k[0]] ? A_navCard(k[1], rows[k[0]], tiles) : ''; }).join(''); }
  function A_navCard(label, rows, tiles) { return rows ? '<div class="F_group' + (tiles ? ' A_tiles' : '') + '"><div class="A_label">' + esc(label) + '</div><nav class="card glass list" aria-label="' + esc(label) + '">' + rows + '</nav></div>' : ''; }
  // s110: the Inventory card on Today (staff and admin) and the same actions on the supplies Inventory tab. Plain links: each opens its own screen.
  // Only the doors this role may open (H_MODULES[k].roles): a button that leads to "not for you" is never drawn, and a card with no button is not drawn either.
  function K_invMay(k) { var r = H_MODULES[k] && H_MODULES[k].roles; return !r || r.indexOf(role()) >= 0; }
  function K_invActions(here) {
    var two = here === 'stock'; // 3.4.86 (layout v8): on the Inventory tab the two report buttons sit side by side, title only; the screens they open say the rest
    var b = function (href, icon, title, sub) { return '<a class="btn btn-secondary btn-block K_inv-btn" href="' + href + '" data-k="' + esc(title) + '">' + ICON(icon, 's24') + '<span class="K_inv-t"><b>' + esc(two && title === 'Report consumption' ? 'Report use' : title) + '</b>' + (two ? '' : '<span>' + esc(sub) + '</span>') + '</span></a>'; };
    var list = (here !== 'stock' && K_invMay('stock') ? b('#stock', 'box', 'Check inventory', 'What is low and what is on the shelf') : '') + (K_invMay('supply') ? b('#supply/use', 'checks', 'Report consumption', 'What you used today') + b('#supply', 'camera', 'Report supply', 'A receipt or what you brought in') : '');
    return list ? '<div class="K_inv-row' + (two ? ' K_inv2' : '') + '">' + list + '</div>' : '';
  }
  // 3.11.4 (board H4HfiwjnVrEVaDx5qHB9ow page 3): the House area of the owner, admin and finance Today is four short groups of tiles, each opening a screen the role could already open:
  // House, Money, Prices, Website and guide. A tile says what waits in a few words and carries the count; a figure the app has not read leaves its plain line.
  function HG_tile(t) {
    var inner = '<span class="HG_ic HG_' + t.tone + '" aria-hidden="true">' + ICON(t.icon) + '</span>' + (t.n ? '<span class="count HG_n" aria-hidden="true">' + esc(t.n) + '</span>' : '') + '<span class="HG_m"><span class="t">' + esc(t.title) + '</span><span class="s num">' + esc(t.sub) + '</span></span>';
    return t.ext ? ext(t.href, inner, 'card glass HG_t') : '<a class="card glass HG_t" href="' + esc(t.href) + '">' + inner + '</a>';
  }
  function HG_group(title, list) { list = list.filter(Boolean); return list.length ? S_sec(title) + '<nav class="HG_g F_span" aria-label="' + esc(title) + '">' + list.map(HG_tile).join('') + '</nav>' : ''; }
  function HG_hub(route, t) { var l = CS.doorAllowed('dashboard', role()) ? A_hubLink(route) : null; if (!l) return null; t.href = l.href; t.ext = l.external; return t; }
  function TC_house() {
    var mgr = M_mgr(), money = /^(owner|admin|finance)$/.test(role() || ''); if (!money) return '';
    var v = A_notices(), inbox = v && !state.noticesAbsent && v.inbox != null ? Number(v.inbox) || 0 : null, bk = Number(state.bookings) || 0, rv = R5_toReview().length, sup = state.supplies && state.supplies.count ? state.supplies.count : 0;
    var e = state.expenses, bn = MN_billsDue(), en = MN_review(), q = R6_payQ(), qt = q.reduce(function (a, x) { return a + (Number(x.total) || 0); }, 0), o = state.owed;
    return HG_group('House', [
      mgr ? { href: '#inbox', icon: 'chat', tone: 'blue', title: 'Inbox', sub: inbox ? inbox + ' waiting' : inbox === 0 ? 'No one waiting' : 'Guest messages', n: inbox } : null,
      mgr ? { href: '#bookings', icon: 'calendar', tone: 'blue', title: 'Bookings', sub: bk ? bk + ' to confirm' : 'Stays and requests', n: bk } : null,
      R5_mayReports() ? { href: '#reports', icon: 'clip', tone: 'teal', title: 'Reports', sub: rv ? rv + ' to review' : 'Cleaning and supplies', n: rv } : null,
      K_invActions('home') ? { href: '#stock', icon: 'box', tone: 'orange', title: 'Inventory', sub: sup ? CS.plural(sup, 'supply reminder') : 'Stock and supplies' } : null
    ]) + HG_group('Money', [
      { href: '#money', icon: 'cash', tone: 'green', title: e && e.can_write === false ? 'Money' : 'Log money', sub: [e ? A_peso(Math.round(Number(e.total) || 0)) + ' this month' : '', en ? en + ' to review' : ''].filter(Boolean).join(' \u00b7 ') || 'Expenses and receipts' },
      state.billsAbsent || state.billsNo ? null : { href: '#bills', icon: 'zap', tone: 'green', title: 'Bills', sub: bn ? bn + ' to pay' : 'Power, water, internet', n: bn },
      LINKS.pay ? { href: '#payex', icon: 'wallet', tone: 'green', title: 'Pay staff', sub: q.length ? q.length + ' waiting \u00b7 ' + A_peso(qt) : o ? A_peso(o.total) + ' not yet asked for' : 'Requests and paid', n: q.length } : null,
      mgr ? { href: '#staffqr', icon: 'qr', tone: 'green', title: 'Staff QR codes', sub: 'For bonuses and tips' } : null
    ]) + HG_group('Prices', [
      mgr ? { href: '#pricing', icon: 'idcard', tone: 'plum', title: 'Price per night', sub: state.rateNow ? A_peso(state.rateNow) + ' now' : 'Set the price' } : null, // 3.11.6: the app's own Pricing tab, not the dashboard's pages
      { href: '#pricing/advisor', icon: 'sparkles', tone: 'plum', title: 'Price advisor', sub: 'What to charge' }
    ]) + (mgr ? HG_group('Website and guide', [
      { href: '#analytics/site', icon: 'dash', tone: 'teal', title: 'Booking site', sub: 'Visits and requests' },
      { href: '#analytics', icon: 'book', tone: 'teal', title: 'Welcome guide', sub: 'Who opened it' }
    ]) : '');
  }
  // 3.10.0 (board R6MMoney): the Money page's "In Money" rows (Bills, Expenses, Pay and expenses, Pay rates, Transactions to review, Ops), drawn by the shell from what Today already read.
  // A count the app has not read leaves its row's plain line. Transactions to review and Ops open Manage's two tabs, owner and admin only (the server's gate for them).
  function MN_billsDue() { var bl = state.bills; return bl && bl.canPayList !== false ? (bl.due || []).filter(function (e) { return e && e.status !== 'paid'; }).length : 0; }
  function MN_review() { var e = state.expenses, pc = e && (e.pending_all && typeof e.pending_all === 'object' ? e.pending_all : e.pending); return pc ? Number(pc.count) || 0 : 0; }
  function MN_inMoney() {
    var r = role() || '', money = /^(owner|admin|finance)$/.test(r), q = R6_payQ(), qt = q.reduce(function (a, x) { return a + (Number(x.total) || 0); }, 0), bn = MN_billsDue(), en = MN_review(), cur = state.rates && state.rates.in_force;
    var rows = (money ? row({ icon: 'calendar', title: 'Bills', sub: 'Meter readings and what to pay', href: '#bills', count: bn || '', countLabel: ' to pay' }) + row({ icon: 'note', title: 'Expenses', sub: 'The expense log and receipts' + (en ? ' \u00b7 ' + en + ' to review' : ''), href: '#expenses' }) : '') +
      (money && LINKS.pay ? row({ icon: 'wallet', title: 'Pay and expenses', sub: q.length ? CS.plural(q.length, 'request') + ' waiting \u00b7 ' + A_peso(qt) : 'Requests, paid and expenses', href: '#payex' }) : '') +
      (CS.canEditRates(r) ? row({ icon: 'cash', title: 'Pay rates', sub: cur ? CS.rateLine(cur, P.peso) : 'What a clean and its transport pay', href: '#payrates' }) : '') +
      (M_mgr() ? row({ icon: 'checks', title: 'Transactions to review', sub: state.reviewN > 0 ? state.reviewN + ' to review' : 'Check each one, then approve', href: '#money/review', count: state.reviewN > 0 ? String(state.reviewN) : '', countLabel: ' to review' }) + row({ icon: 'wrench', title: 'Ops', sub: 'Work orders and cleaning', href: '#money/ops' }) : '');
    return { html: rows ? '<div class="F_group"><div class="A_label">In Money</div><nav class="card glass list" aria-label="In Money">' + rows + '</nav></div>' : '', review: en };
  }
  // Owner and admin: what the old Money and Bills cards held that the summary rows do not, still one tap away from the Admin list
  function TC_adminRows() {
    var e = state.expenses, b = state.bills, mgr = state.layout === 'admin' && /^(owner|admin|finance)$/.test(role() || ''), out = '';
    if (mgr && e && e.can_write) out += row({ icon: 'wallet', title: 'Log money', sub: 'Add an expense or a payment', href: '#money' });
    if (mgr && b && CS.billsAssumedRow(b, role())) out += row({ icon: 'calendar', title: 'Set bill dates', sub: 'The meter reading dates are assumed', href: A_setDatesHref(b) });
    return out;
  }
  // ---- 3.7.0 (Round 7 boards Today, Laundry (now Supplies), Supplies, States; owner approved): the simpler staff (cleaner) and supplies Today. Prefix S7_; the fun bar is CS.RB_*.
  // Order: title card with the weather in it (closed until tapped), utility alerts, the allergy alert, To do today, the guest cards, Get ready, the meter reminder, Your pay,
  // Need supplies, Contact admin. The owner, admin and finance Today is not touched. Every person name comes from a registered account (staff_names_v2; owner and admin only: task_assignees_v1
  // on a server without it) or from the on-ground contact in app_settings, never from this file; with no answer a team word stands in ("the cleaning team", "the supplies team", "the admin").
  function S7_fresh() { return { names: null, nBusy: false, contact: null, cBusy: false, mine: null, mBusy: false }; }
  var S7 = S7_fresh();
  function S7_who(k) { return CS.S7_who(S7.names, k); }
  function S7_capWho(k) { var w = S7_who(k); return w.charAt(0).toUpperCase() + w.slice(1); }
  function S7_redraw() { if (current === 'home' && state.layout) renderHome(); if (current === 'more') renderMore(); var f = $('ft-sec'), S = state.sheet; if (f && S) f.innerHTML = FT_secHtml(S); if (S && S.kind === 'contact') drawSheet(); }
  function S7_loadNames() {
    if (S7.names || S7.nBusy || !state.access || !sb || typeof sb.rpc !== 'function') return; S7.nBusy = true;
    var ask = function (fn) { return Promise.resolve().then(function () { return sb.rpc(fn, { p_property_id: pid() }); }).then(function (r) { return r && !r.error && r.data && Array.isArray(r.data.staff) ? r.data.staff : null; }, function () { return null; }); };
    // 3.9.0 (round 5; supplies rename): staff_names_v2 is the one read (every role, the owner too). staff_names_v1 never existed on the server, so 3.9.0 never asks for it.
    // A server without v2: the owner and admin keep task_assignees_v1 as before; staff screens show the team words. The names are kept for the pay pages and modules (CS.N_set).
    var mgr = /^(owner|admin)$/.test(role() || '');
    var v2 = Promise.resolve().then(function () { return sb.rpc('staff_names_v2', {}); }).then(function (r) { return r && !r.error ? CS.N_rowsV2(r.data) : null; }, function () { return null; });
    v2.then(function (rows) { return rows && rows.length ? rows : mgr ? ask('task_assignees_v1') : null; }).then(function (rows) {
      S7.nBusy = false; S7.names = CS.S7_names(rows); if (rows && rows.length) { CS.N_set(S7.names, store('localStorage')); S7_redraw(); }
    });
  }
  // Contact admin (Round 7g; the door card reuses S7_contactOpen): the on-ground contact the Templates screen already reads with the staff session (app_settings).
  // Message in app needs a staff-to-admin message the app does not have yet; Messenger needs an onground_messenger row. Each way shows only when its data exists.
  var S7_CKEYS = ['onground_name', 'onground_phone', 'onground_messenger', 'tg_ops_chat', 'tg_finance_chat', 'ha_link_secret']; // 3.9.0: the Telegram groups come from app_settings too
  function S7_loadContact() {
    if (S7.contact || S7.cBusy || !state.access) return;
    if (DEMO) { S7.contact = { name: S7_who('admin'), phone: '0900 000 0000', messenger: '', ha: 'https://ha.example.com' }; return; } // demo: a made-up number and address, never real ones
    if (!sb || typeof sb.from !== 'function') { S7.contact = {}; return; }
    S7.cBusy = true;
    var done = function (r) { var c = {}; if (r && !r.error && Array.isArray(r.data)) r.data.forEach(function (x) { if (x && typeof x.value === 'string' && S7_CKEYS.indexOf(x.key) >= 0) c[x.key] = x.value.trim(); }); S7.cBusy = false; H_tgSet(R5_sv(c.tg_ops_chat), R5_sv(c.tg_finance_chat)); S7.contact = { name: c.onground_name || '', phone: c.onground_phone || '', messenger: c.onground_messenger || '', ha: R5_sv(c.ha_link_secret) }; S7_redraw(); if (UN()) UN().draw(); };
    try { Promise.resolve(sb.from('app_settings').select('key,value').in('key', S7_CKEYS)).then(done, function () { done(null); }); } catch (e) { done(null); }
  }
  // 3.9.0: a Telegram group id from app_settings replaces the built-in one (digits only; anything else keeps the link as it was)
  function H_tgSet(ops, fin) { ops = String(ops || '').replace(/^-100/, ''); fin = String(fin || '').replace(/^-100/, ''); /* a group id may be stored as the bot API writes it (-100...) */ if (/^\d{6,16}$/.test(ops)) LINKS.tgOps = CS.tgLink(ops); if (/^\d{6,16}$/.test(fin)) LINKS.tgFinance = CS.tgLink(fin); }
  function S7_contactOpts() { var c = S7.contact || {}; return CS.S7_contactOptions({ name: String(c.name || '').trim().split(/\s+/)[0] || S7.names && S7.names.admin || '', phone: c.phone, messenger: c.messenger, msgHref: c.msgHref }); }
  function S7_contactOpen() { if (!S7_contactOpts().length) return; if (state.sheet) closeSheet(); openSheet('contact', 'contact-open'); }
  function S7_contactSheet() {
    var o = S7_contactOpts(), ic = { msg: 'chat', call: 'phone', fb: 'send' };
    return '<h2 class="ttl" id="cs-h" tabindex="-1">Contact admin</h2><div class="S7_cgrid">' + o.map(function (x) {
      return '<a class="btn btn-secondary btn-block" href="' + esc(x.href) + '"' + (x.kind === 'fb' ? ' target="_blank" rel="noopener"' : '') + '>' + ICON(ic[x.kind], 's16') + esc(x.label) + '</a>'; }).join('') +
      '</div><p class="help S7_cnote">Goes to the admin on duty. The name and number come from the app.</p>';
  }
  // The guest Today is about: the next arrival (or the stay in the house when nobody is coming).
  function S7_guest() { var p = state.payload; return RC_nextGuest() || (p && p.current_guest) || null; }
  function S7_first(g) { return CS.R5_first(R5_top(g).name === 'Guest' ? '' : R5_top(g).name) || 'the guest'; } // 3.11.0: the person who comes, not the one who booked for them
  function S7_alert() { var g = S7_guest(); return g ? V7_alertHtml(g, true) : ''; }
  // Same forecast as the title card: the rain flag from CS.wxCard, the chance and code of the current reading, today's high.
  function S7_wx() { var p = state.payload, c = p && p.weather && p.weather.current, w = CS.wxCard(p, A_notices()); return { rain: !!(w && w.rain), pct: c ? c.rain_prob : null, code: c ? c.code : null, hi: w && w.hi != null ? w.hi : c ? c.today_high : null }; }
  // When the owner or admin tapped Check-out for a stay ('11:20 am'), or ''.
  function V7_leftAt(g) { var c = g && V7S.checked[CS.V7_stayKey(g)], m = c && CS.US_mark(c.out); return m ? CS.H_clock12(m.at) : ''; }
  // The day's clock: who leaves when (after any approved late check-out), who arrives when, in minutes after midnight.
  function S7_day() {
    var p = state.payload, T = A_houseT(), ds = dayStatusOf(p.today) || {}, cg = p.current_guest, lv = (cg && cg.checkout_date === p.today ? cg : null) || ds.out || null, n = S7_guest();
    var arr = (n && n.checkin_date === p.today ? n : null) || (ds.arrive ? ds.stay : null), // the payload's guests first, else the calendar (after noon current_guest is gone)
      outM = CS.V7_min(lv && lv.checkout_time); if (outM === null) outM = T.outMin; // the leaving guest's own time (an approved late check-out moves it), else the house time
    var inM = CS.V7_min(arr && arr.checkin_time); if (inM === null || inM <= outM) inM = T.inMin > outM ? T.inMin : outM;
    var hm = function (m) { return CS.A_shortTime(('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + m % 60).slice(-2)).replace(/ /g, '\u00a0'); }; // 3.8.1 audit: the same time style as the rest of Today ("noon", "2 pm"), never split from am/pm
    if (lv) V7_pull(CS.V7_stayKey(lv)); // audit Dec 22: the admin's Check-out tap reaches the staff screens
    return { ds: ds, out: !!(ds.out || lv), lv: lv, left: V7_leftAt(lv), arr: arr, n: n, outM: outM, inM: inM, outW: hm(outM), inW: hm(inM), turn: !!(ds.out || ds.arrive || lv || arr) }; // 3.8.1 audit: a guest leaving or arriving today is a clean day even when the calendar has not loaded
  }
  function S7_localPr() { var ls = store('localStorage'), raw = null; try { raw = ls ? ls.getItem('cs_rb_progress_v1') : null; } catch (e) { raw = null; } return CS.S7_rbLocal(raw, state.payload && state.payload.today); } // 3.8.1: the checklist's count on this phone
  function S7_nowMin() { var mp = CS.manilaParts(new Date()); return mp.h * 60 + mp.min; }
  function S7_how(what) { if (R6_OFF) return ''; return '<details class="hownote"><summary>How this works</summary><p>' + esc('The rabbit runs along as ' + what + ' It carries an umbrella on rainy days and a sun hat on hot ones. If the report runs late, a slow turtle takes its place.') + '</p>' + (CS.isSupplies(role()) ? '' : '<p>Walk through first, then note each issue in the checklist: damage, stains, missing or broken items.</p><p>Meter photos (power and water) are the last step of the cleaning report.</p>') + '</details>'; }
  function S7_faces(g) { var f = R5_leadFace(g, 56) || A_face(g, 56); // 3.9.0: the face crop first
    return '<span class="S7_faces">' + (f || '<span class="TC_ini S7_ini" aria-hidden="true">' + A_inits(g.guest_name || 'Guest') + '</span>') + '</span>'; }
  function S7_party(g) {
    var pv = R5_pv(g.uid); if (pv && pv.others.length) return 'with ' + CS.R5_and(pv.others.map(function (x) { return CS.R5_first(x.name); })); // 3.9.0: who is staying, from the server
    var cnt = CS.stayGuestCount(g, state.payload.today, false), comp = CS.S7_with(g).map(function (x) { return x.name + (x.age ? ' (' + x.age + ')' : ''); }); // 3.8.1: never the guest twice
    return [cnt ? CS.plural(cnt, 'guest') : '', comp.length ? 'with ' + (comp.length === 1 ? comp[0] : comp.slice(0, -1).join(', ') + ' and ' + comp[comp.length - 1]) : ''].filter(Boolean).join(' · ');
  }
  // 3.11.23: today's guest is in: {at: '4:03 pm' or ''} from the Check-in mark, the sensors or the door code (unit_status_v1); null = not in, or not known.
  function S7_in(d) { var c = d.arr && d.arr.checkin_date === state.payload.today ? A_cameIn(d.arr) : null; return c ? { at: c === 'in' ? '' : c } : null; }
  function S7_inCard(d, inn) {
    var dd = doorDef('checklist'), dl = !state.cleanDone && dd && CS.doorAllowed('checklist', role()) ? CS.doorLink('checklist', dd.url, location.origin, trustOn) : null, f = S7_first(d.arr);
    return '<section class="card A_card F_span S7_card S7_todo S7_wash" aria-label="To do today"><p class="S7_lab">To do today</p><h2 class="S7_h">' + esc(f.charAt(0).toUpperCase() + f.slice(1) + ' checked in') + '</h2><p class="S7_sub num">' + esc((inn.at ? 'At ' + inn.at + '. ' : '') + 'No cleaning now.') + '</p>' +
      (dl ? '<a class="S7_link" href="' + esc(dl.href) + '"' + (dl.external ? ' target="_blank" rel="noopener"' : '') + '>Cleaning report not sent yet? Open it</a>' : '') + (UN() ? UN().act('in') : '') + '</section>'; // act: Undo check-in, when only the door code says it (staff can have used it)
  }
  // The cleaner's To do today: the clean, the guests, the time left, the fun bar, How this works, Start cleaning and Mark the room ready.
  function S7_todo() {
    var p = state.payload, d = S7_day(), n = d.n;
    if (!d.turn) return '<section class="card A_card F_span S7_card S7_todo" aria-label="To do today"><p class="S7_lab">To do today</p><h2 class="S7_h">A quiet day</h2><p class="S7_sub">' + esc('No clean today.' + (n && n.checkin_date > p.today ? ' Next guest: ' + CS.dayShort(n.checkin_date) + '.' : '')) + '</p></section>';
    if (n) V7_pull(CS.V7_stayKey(n)); if (d.arr) V7_pull(CS.V7_stayKey(d.arr));
    var inn = S7_in(d); if (inn) return S7_inCard(d, inn);
    var who = d.arr || n, fin = !!(state.cleanDone || (d.arr && V7_unitReady(d.arr))), late = CS.RB_late({ finished: fin, day: d.out ? p.today : null, today: p.today, outMin: d.outM, nowMin: S7_nowMin() });
    var pr = state.progress && state.progress.active || S7_localPr(), st = CS.RB_state({ done: fin ? (pr ? pr.of : 1) : pr ? pr.step : 0, total: pr ? pr.of : 0, late: late, wx: S7_wx() });
    var line = [d.lv ? S7_first(d.lv) + (d.left ? ' left at ' + d.left : ' leaves at ' + d.outW) : d.out ? 'Check-out at ' + d.outW : '', d.arr ? S7_first(d.arr) + ' arrives at ' + d.inW : ''].filter(Boolean).join(' · ');
    var party = who ? S7_party(who) : '', win = d.out && d.arr ? CS.S7_window(d.outM, d.inM) : '';
    var dd = doorDef('checklist'), dl = dd && CS.doorAllowed('checklist', role()) ? CS.doorLink('checklist', dd.url, location.origin, trustOn) : null;
    var go = dl ? '<a class="btn btn-primary btn-block S7_go" data-primary="start-cleaning" href="' + esc(dl.href) + '"' + (dl.external ? ' target="_blank" rel="noopener"' : '') + '>Start cleaning</a>' : '';
    return '<section class="card A_card F_span S7_card S7_todo S7_wash" aria-label="To do today"><p class="S7_lab">To do today</p><h2 class="S7_h">' + esc(d.arr ? 'Clean for ' + S7_first(d.arr) : 'Clean the house') + '</h2>' +
      (line ? '<p class="S7_sub num">' + esc(line) + '</p>' : '') +
      (who && d.arr ? '<div class="S7_who">' + S7_faces(who) + '<span class="S7_tt"><b>' + esc(S7_first(who)) + '</b>' + (party ? '<span>' + esc(party) + '</span>' : '') + '</span></div>' : '') +
      (win && !fin ? '<span class="S7_chip S7_warn num">' + ICON('clock', 's16') + esc(win) + '</span>' : '') +
      CS.RB_html(st, 'Cleaning report') + S7_how('you work through the cleaning report.') + (!fin ? go : dl && !state.cleanDone ? '<a class="S7_link" href="' + esc(dl.href) + '"' + (dl.external ? ' target="_blank" rel="noopener"' : '') + '>Cleaning report not sent yet? Open it</a>' : '') + '</section>';
  }
  // 3.11.21: Room ready, its own card under To do, on every clean day. One text and colour for each status; the button is outlined, Start cleaning stays the only filled one.
  function S7_roomCard() {
    if (CS.isSupplies(role())) return '';
    var p = state.payload, d = S7_day(); if (!p || !d.turn) return '';
    var n = d.arr || d.n, first = n ? S7_first(n) : '', on = !!(V7S.room && V7S.room.day === p.today), done = on || !!state.cleanDone || !!(d.arr && V7_unitReady(d.arr)), now = S7_nowMin();
    var lvName = d.lv ? S7_first(d.lv) : 'The guest', o = { done: done, out: d.out, left: !!d.left, arrives: !!d.arr, nowMin: now, outM: d.outM, inM: d.inM, outW: d.outW, inW: d.inW, first: first };
    var st = CS.S7_roomState(o), D = DC(), uid = n ? H_stayUid(n) : ''; o.writes = D && D.writes && uid ? D.writes(uid) : undefined;
    var dd = doorDef('checklist'), dl = dd && CS.doorAllowed('checklist', role()) ? CS.doorLink('checklist', dd.url, location.origin, trustOn) : null;
    var srv = V7S.roomOk && !V7S.off, at = on && V7S.room.at ? CS.manilaParts(new Date(V7S.room.at)) : null;
    var mark = function (cls, text) { return srv ? '<button class="' + cls + '" type="button" data-act="v7-room" data-v="1"' + (V7S.saving ? ' disabled' : '') + '>' + text + '</button>'
      : dl ? '<a class="' + cls + '" href="' + esc(dl.href) + '"' + (dl.external ? ' target="_blank" rel="noopener"' : '') + '>' + text + '</a>' : ''; };
    var ic, title, sub, body = '', dc = n && D ? D.cleaner(n) : null, inn = S7_in(d); // door codes (draft): the door step, on the check-in day
    if (inn) { // 3.11.23: the guest is in, so there is nothing to mark, test or answer
      st = 'done'; ic = 'check'; title = 'Nothing to mark now'; sub = first.charAt(0).toUpperCase() + first.slice(1) + ' is in the room.'; dc = null;
    } else if (st === 'wait') {
      ic = 'clock'; title = first && d.arr ? 'Next: a room for ' + first : 'Next: the room'; sub = 'Clean after ' + lvName + ' leaves at ' + d.outW + '.';
      body = mark('S7_link', esc(lvName + ' left early? Mark the room ready'));
    } else if (st === 'done') {
      var nx = d.arr || (n && n.checkin_date > p.today ? n : null); first = nx ? S7_first(nx) : ''; // never the guest who leaves
      ic = 'check'; title = first ? 'Ready for ' + first : 'The room is ready'; sub = at ? 'Marked at ' + CS.A_shortTime(('0' + at.h).slice(-2) + ':' + ('0' + at.min).slice(-2)) + '.' : 'The clean is done.';
      // R2: once the room is ready, ask whether the door code opened the door (never beside the keypad test step)
      var asked = nx && !(dc && /^(opening|waiting|tested)$/.test(dc.t)) && D && D.ask ? D.ask({ uid: H_stayUid(nx), first: first }, { admin: S7.names && S7.names.admin, tell: role() === 'cleaner' && S7_contactOpts().length > 0 }) : '';
      if (asked && dc && dc.t === 'ready') dc = null; // the question takes the place of the optional keypad test
      body = asked + (on && !state.cleanDone && srv ? '<button class="btn btn-ghost btn-block V7_rundo" type="button" data-act="v7-room" data-v=""' + (V7S.saving ? ' disabled' : '') + '>Undo room ready</button>' : '');
    } else {
      if (st === 'late') { ic = 'alert'; title = first + ' can arrive now'; sub = 'Mark it when you finish.'; }
      else if (st === 'soon') { ic = 'clock'; title = first + ' comes in ' + (d.inM - now) + ' min'; sub = 'Mark it when you finish.'; }
      else { ic = 'house'; title = d.arr ? 'Room ready for ' + first + '?' : 'Ready for the next guest?'; sub = !d.arr && n && n.checkin_date > p.today ? first + ' arrives ' + CS.dayShort(n.checkin_date) + '.' : ''; }
      body = mark('btn btn-secondary btn-block S7_rbtn', ICON('check', 's16') + '<span>Mark the room ready</span>') + '<p class="S7_sub S7_rnote">' + esc(CS.S7_roomNote(o)) + '</p>';
    }
    return '<section class="card A_card F_span S7_card S7_room S7_rr-' + st + ' S7_wash" aria-label="Room ready"><div class="S7_rhead"><span class="S7_ric" aria-hidden="true">' + ICON(ic) + '</span><div><h2 class="S7_h2">' + esc(title) + '</h2>' + (sub ? '<p class="S7_sub num">' + esc(sub) + '</p>' : '') + '</div></div>' +
      body + (dc && dc.chip ? '<span class="S7_chip S7_warn DC_tchip">' + ICON('lock', 's16') + esc(dc.chip) + '</span>' : '') + (dc ? dc.html : '') + '</section>';
  }
  // 3.11.21: "What does <First> need?": what the guest asked for, two ways to ask for more, the usual items folded, and the list that was sent.
  function S7_arrives(n) { var p = state.payload; return (n.checkin_date === p.today ? 'today' : CS.dayShort(n.checkin_date)) + ', ' + (CS.fmtTime(n.checkin_time) || A_houseT().inLabel); }
  function S7_mineOpen(sk) { return (RCS.mine || []).filter(function (r) { return (!r.stay || r.stay === sk) && (r.status === 'open' || Date.now() - Date.parse(r.resolvedAt || r.at) < 2 * 86400000); }).slice(0, 5); } // the same rows as RC_mineHtml
  function S7_copyBtn(cls) { return '<button class="' + cls + '" type="button" data-act="s7-copy">' + ICON('clip', 's16') + '<span>Copy for Messenger</span></button>'; }
  function S7_copyNow(btn) { // from the sheet: what is picked now; from the card: what was sent
    var n = RC_nextGuest(); if (!n) return;
    var sheet = state.sheet && state.sheet.kind === 'ireq', S = state.sheet, items = [], note = '';
    if (sheet) { items = CS.RC_reqItems(S.sel, S.free).items; note = S.note; }
    else { var open = S7_mineOpen(CS.V7_stayKey(n)).filter(function (r) { return r.status === 'open'; }); open.forEach(function (r) { items = items.concat(r.items || []); }); note = open.map(function (r) { return String(r.note || '').trim(); }).filter(Boolean).join('\n'); }
    if (!items.length && !String(note || '').trim()) { toast('Nothing to copy yet.'); return; }
    var text = CS.S7_copyText(S7_first(n), S7_arrives(n), items, note);
    copyText(text).then(function () { toast('Copied'); }, function () { // the phone did not allow it: the text is shown selected
      if (!btn || !btn.insertAdjacentHTML) return; btn.insertAdjacentHTML('afterend', '<textarea class="S7_copybox" readonly rows="6" aria-label="The list">' + esc(text) + '</textarea>');
      var box = btn.nextElementSibling; if (box && box.select) { box.focus(); box.select(); }
    });
  }
  function S7_readyCard() {
    var n = RC_nextGuest(); if (!n || CS.isSupplies(role())) return '';
    var sk = CS.V7_stayKey(n); RC_need(sk); V7_pull(sk);
    var v = RC_view(n, 'C'), gr = CS.S7_readyGroups(v.groups, { guest: n.guest_name, mine: RC_mineIds(), other: S7_who('supplies') });
    var items = [], pk = 0; gr.forEach(function (g) { g.items.forEach(function (x) { items.push(x); if (x.pk && v.ticks[x.pk]) pk++; }); }); var pkn = items.filter(function (x) { return x.pk; }).length;
    var chip = pkn ? pk + ' of ' + pkn + ' packed' : v.count.total ? v.count.done + ' of ' + v.count.total + ' done' : '';
    var rd = CS.RC_readyAt(v.ticks), std = v.groups.filter(function (g) { return g.key === 'std'; }).reduce(function (a, g) { return a.concat(g.items); }, []), miss = std.filter(function (x) { return !v.ticks[x.id]; });
    var asked = gr.filter(function (g) { return g.key === 'guest'; }), usual = gr.filter(function (g) { return g.key === 'usual'; }), rest = gr.filter(function (g) { return g.key === 'other' || g.key === 'extra'; });
    var rows = function (g) { return '<p class="S7_glab">' + esc(g.title) + '</p>' + g.items.map(function (x) { return RC_tk(x, v); }).join(''); };
    var list = function (groups, label, cls) { return groups.length ? '<div class="TC_prep RC_list S7_list' + (cls ? ' ' + cls : '') + '" role="group" aria-label="' + label + '">' + groups.map(rows).join('') + '</div>' : ''; };
    var nu = usual.reduce(function (s, g) { return s + g.items.length; }, 0), first = S7_first(n), cnt = CS.stayGuestCount(n, state.payload.today, false);
    var here = state.payload.current_guest, still = !!(here && here.checkout_date === state.payload.today && !V7_leftAt(here) && S7_nowMin() < S7_day().outM); // the guest is still in the house: the card stays folded
    var na = asked.reduce(function (s, g) { return s + g.items.length; }, 0);
    var sub = still && na ? 'Asked for ' + CS.plural(na, 'thing') : n.checkin_date === state.payload.today && A_cameIn(n) ? A_dayOne(n) : 'Arrives ' + S7_arrives(n) + (cnt ? ' \u00b7 ' + CS.plural(cnt, 'guest') : '');
    var sent = S7_mineOpen(sk), last = sent[0], said = RCS.myAns[sk], loading = !gr.length && !RCS.cat && !RCS.off.cat;
    var yours = sent.length ? RC_mineHtml(sk, v.ticks) + '<div class="S7_yours">' + (last && last.at ? '<p class="S7_sent" role="status">' + ICON('check', 's16') + '<span>' + esc('Sent to ' + S7_who('supplies') + ' \u00b7 ' + CS.H_clock12(last.at)) + '</span></p>' : '') + (sent.some(function (r) { return r.status === 'open'; }) ? S7_copyBtn('btn btn-ghost btn-block') : '') + '</div>' : '';
    var open = state.s7ReadyOpen == null ? !still : state.s7ReadyOpen;
    return '<details class="card A_card F_span S7_card S7_ready" data-tc="prep"' + (open ? ' open' : '') + ' aria-label="' + esc('What does ' + first + ' need?') + '"><summary class="S7_head TC_lr"><span class="S7_needh"><h2 class="S7_h2">' + esc('What does ' + first + ' need?') + '</h2><span class="S7_sub num">' + esc(sub) + '</span></span>' + (chip ? '<span class="S7_chip S7_ok num" data-s7="chip">' + esc(chip) + '</span>' : '') + '<span class="chev" aria-hidden="true">' + ICON('chev') + '</span></summary><div class="S7_rbody">' +
      RC_readyNote(v, n) + list(asked, 'The guest asked for', 'S7_asked') + list(rest, 'Also get ready') +
      (loading ? '<div class="skel" aria-hidden="true"></div><div class="skel" aria-hidden="true"></div>' : '') +
      '<p class="S7_glab">Need more than the usual?</p><div class="S7_two"><button class="btn btn-ghost" type="button" data-act="ireq-open">' + ICON('plus', 's16') + '<span>Pick items</span></button><button class="btn btn-ghost" type="button" data-act="ask-open" data-stay="' + esc(sk) + '">' + ICON('note', 's16') + '<span>Write a note</span></button></div>' +
      (said ? '<p class="S7_sub">' + esc('You said: ' + said) + '</p>' : '') +
      (nu ? '<details class="S7_usual"' + (state.s7UsualOpen ? ' open' : '') + '><summary>' + ICON('chevdown', 's16') + '<span>' + esc('The usual items (' + nu + ')') + '</span></summary>' + list(usual, 'The usual items') + '</details>' : '') +
      yours + S7_noteRow(n) + '</div></details>';
  }
  // The supplies To do: the packing list open and grouped, the fun bar on the packed count, Mark ready and tell <the registered cleaner>.
  function S7_suppliesTodo() {
    var p = state.payload, d = S7_day(), n = RC_nextGuest();
    if (!n) return '<section class="card A_card F_span S7_card S7_todo" aria-label="To do today"><p class="S7_lab">To do today</p><h2 class="S7_h">A quiet day</h2><p class="S7_sub">No guest to get ready for yet.</p></section>';
    var sk = CS.V7_stayKey(n); RC_need(sk); V7_pull(sk);
    var v = RC_view(n, 'L'), gr = CS.S7_readyGroups(v.groups, { guest: n.guest_name, mine: RC_mineIds(), other: S7_who('staff') }), rd = CS.RC_readyAt(v.ticks), today = n.checkin_date === p.today, staff = S7_capWho('staff');
    var line = today ? (d.left ? S7_first(d.lv) + ' left at ' + d.left + ' · ' : d.out ? staff + ' cleans at ' + d.outW + ' · ' : '') + S7_first(n) + ' arrives at ' + d.inW : S7_first(n) + ' arrives ' + TC_whenDay(n.checkin_date, p.today) + ' ' + (CS.fmtTime(n.checkin_time) || A_houseT().inLabel);
    var st = CS.RB_state({ done: v.count.done, total: v.count.total, late: false, wx: S7_wx() }), left = v.count.total - v.count.done;
    var note = S7_lnote(v);
    var act = rd ? '<p class="S7_sent" role="status">' + ICON('check', 's16') + '<span>' + esc('Sent to ' + S7_who('staff') + ' at ' + rd.clock) + '</span><button class="TC_lnk" type="button" data-act="rc-ready" data-stay="' + esc(sk) + '" data-v="">Undo</button></p>'
      : '<button class="btn btn-primary btn-block RC_go" type="button" data-act="rc-ready" data-stay="' + esc(sk) + '" data-v="1">' + esc('Mark ready and tell ' + S7_who('staff')) + '</button><p class="S7_short" data-s7="short">' + esc(note) + '</p>';
    return '<section class="card A_card F_span S7_card S7_todo S7_supplies" data-tc="prep" aria-label="To do today"><p class="S7_lab">To do today</p><h2 class="S7_h">' + esc('Get ready for ' + S7_first(n)) + '</h2><p class="S7_sub num">' + esc(line) + '</p>' +
      (today && d.out ? '<span class="S7_chip S7_info num">' + ICON('clock', 's16') + esc('Ready by ' + d.outW) + '</span>' : '') + RC_shortHtml(v, n) +
      (gr.length ? '<div class="TC_prep RC_list S7_list" role="group" aria-label="Packing list">' + gr.map(function (g) { return '<p class="S7_glab">' + esc(g.title) + '</p>' + g.items.map(function (x) { return RC_tk(x, v); }).join(''); }).join('') + '</div>' : '<p class="S7_sub">Nothing to pack yet.</p>') +
      RC_askRow(n, sk) + '<div class="S7_foot" data-s7="bar">' + CS.RB_html(st, 'Items packed') + S7_how('you tick off the items.') + '</div>' + act + '</section>';
  }
  function S7_lnote(v) { var left = v.count.total - v.count.done; return !v.count.total ? '' : left > 0 ? CS.plural(left, 'item') + ' still coming. ' + S7_capWho('staff') + ' will see the list.' : 'All packed. Lovely, ' + S7_who('staff') + ' can start on time.'; }
  // After a tick on one of these cards: the chip, the bar and the short line change in place (no redraw under the finger).
  function S7_afterTick(g, card) {
    if (!g || !card || !card.querySelector) return;
    if (card.classList.contains('S7_supplies')) {
      var v = RC_view(g, 'L'), left = v.count.total - v.count.done, bar = card.querySelector('.runbar'), sh = card.querySelector('[data-s7="short"]');
      if (bar) bar.outerHTML = CS.RB_html(CS.RB_state({ done: v.count.done, total: v.count.total, late: false, wx: S7_wx() }), 'Items packed');
      if (sh) sh.textContent = S7_lnote(v);
      return;
    }
    var c = RC_view(g, 'C'), chip = card.querySelector('[data-s7="chip"]'), all = []; c.groups.forEach(function (x) { all = all.concat(x.items); });
    var pkn = all.filter(function (x) { return x.pk; }), pk = pkn.filter(function (x) { return c.ticks[x.pk]; }).length;
    if (chip) chip.textContent = pkn.length ? pk + ' of ' + pkn.length + ' packed' : c.count.done + ' of ' + c.count.total + ' done';
  }
  // Your pay (Round 7f): one row that opens on a tap: this month's earned, paid and still to ask for, from the cleaner's own pay reads, then the pay page.
  function S7_loadMine() {
    if (S7.mine || S7.mBusy || !state.access || !sb || typeof sb.rpc !== 'function') return; S7.mBusy = true;
    Promise.resolve().then(function () { return sb.rpc('staff_pay_my_requests_v1'); }).then(function (r) { return r && !r.error && r.data && r.data.ok ? r.data.requests || [] : 'bad'; }, function () { return 'bad'; }).then(function (l) { S7.mBusy = false; S7.mine = l; S7_payPut(); }); // figures check: a failed read is not an empty list; the earned line waits for a good one
  }
  function S7_payRow() {
    var lau = CS.isSupplies(role());
    if (!LINKS.pay || state.layout !== 'staff' || (lau && !state.payCands)) return ''; // 3.9.0: the supplies row shows once the server answers for that role
    var p = state.payload, mon = CS.monthTitle ? String(CS.monthTitle(+p.today.slice(0, 4), +p.today.slice(5, 7))).split(' ')[0] : '', m = CS.S7_payMonth(state.payCands, S7.mine, p.today);
    var has = !!state.payCands, t = 'Your pay';
    var day = function (q) { var t = q.paid_at || q.created_at; return CS.manilaDayOf(t) || String(t || '').slice(0, 10); };
    var reqs = (Array.isArray(S7.mine) ? S7.mine : []).filter(function (q) { return q && q.status !== 'rejected' && q.status !== 'cancelled' && (q.status !== 'paid' || day(q).slice(0, 7) === p.today.slice(0, 7)); }).sort(function (x, y) { return day(y) < day(x) ? -1 : 1; }).slice(0, 6);
    var wait = reqs.filter(function (q) { return q.status !== 'paid'; })[0] || null, runs = lau && state.payCands ? (state.payCands.sessions || []).length : 0;
    // 3.11.21: closed until tapped; the line says what waits ("₱1,150 asked for at 9:12 am") or what to ask for ("₱… to ask for · 4 supplies runs")
    var sub = wait ? A_peso(Number(wait.total) || 0) + ' asked for' + (wait.created_at ? ' at ' + CS.H_clock12(wait.created_at) : '') : has && m.toAsk > 0 ? A_peso(m.toAsk) + ' to ask for' + (runs ? ' \u00b7 ' + CS.plural(runs, 'supplies run') : '') : 'Tap to see your ' + (mon ? mon + ' ' : '') + 'pay';
    // 3.9.0 (boards R5Staff, R5Laundry, now Supplies): the earned line, Ask for when something is left to ask for, who a request went to; the cleaner keeps the small pay page link
    // 3.10.0 (board R6MCleaner): one button to the pay page: Ask for ₱… while something is left to ask for, else Open your pay page
    var body = has ? (m.known ? '<p class="S7_sub num">' + esc('Total earned in ' + (mon || 'this month') + ': ' + A_peso(m.earned)) + '</p>' : '') + (m.toAsk > 0 ? '<a class="btn btn-primary btn-block" href="' + esc(H_payUrl()) + '">' + esc('Ask for ' + A_peso(m.toAsk)) + '</a>' : lau ? '' : '<a class="btn btn-secondary btn-block" href="' + esc(H_payUrl()) + '">Open your pay page</a>') +
      (wait ? '<p class="S7_sub">' + esc('Sent to ' + S7_who('owner') + ' and admins') + '</p>' : '')
      : '<p class="S7_sub">' + esc(state.payHint || 'Your cleans and expenses') + '</p>';
    return '<details class="card A_card F_span paycard S7_pay"' + (state.s7PayOpen === true ? ' open' : '') + '><summary class="rowi" aria-label="' + esc('Your pay: ' + sub) + '"><span class="lead A_k-adgreen">' + ICON('wallet') + '</span><span class="mid"><span class="t num">' + esc(t) + '</span><span class="s num">' + esc(sub) + '</span></span><span class="chev">' + ICON('chev') + '</span></summary>' +
      '<div class="S7_paybody">' + body + (lau || has ? '' : '<a class="btn btn-secondary btn-block" href="' + esc(H_payUrl()) + '">Open your pay page</a>') + '</div></details>';
  }
  function S7_payPut() { var e = document.querySelector && document.querySelector('.S7_pay'); if (current !== 'home') return; if (e) e.outerHTML = S7_payRow(); else if (CS.isSupplies(role()) && state.payCands) renderHome(); } // redrawn in place, so an open card stays open
  // 3.8.3 (board CleanerToday): alerts are separate slim boxes, one per item: blue for water, power and internet, rose for the guest's allergy and safety notes. Two show; the rest sit behind "+N more".
  function S7_alerts() {
    var p = state.payload, g = S7_guest(), ic = { power: 'zapoff', water: 'drop', internet: 'wifioff' }, items = [];
    (p ? CS.utilAlerts(A_notices(), p.today) : []).forEach(function (x) { items.push('<a class="S7_al S7_al-info" href="#calendar/notices">' + ICON(ic[x.type], 's16') + '<span><b>' + esc(x.word) + '</b> <span class="num">' + esc(x.when + (x.source ? ' \u00b7 ' + x.source : '')) + '</span></span></a>'); });
    (g ? CS.V7_alerts(g, role(), R6_OFF) : []).forEach(function (x) { items.push('<p class="S7_al S7_al-rose" role="note">' + ICON('alert', 's16') + '<span>' + esc(x.text) + '</span></p>'); });
    if (!items.length) return '';
    return '<section class="S7_als F_span" aria-label="Alerts">' + items.slice(0, 2).join('') + (items.length > 2 ? '<details class="S7_almore"><summary>' + esc('+' + (items.length - 2) + ' more') + '</summary>' + items.slice(2).join('') + '</details>' : '') + '</section>';
  }
  // The guest's notes, one row inside Get ready ("1 note about Ken"); it opens in place on the same notes block the Next card used.
  function S7_noteRow(n) {
    var gk = CS.goodToKnow(n, false, role()), tot = gk.notes.length + Math.max(0, gk.more); if (!tot) return '';
    return '<div class="S7_noterow">' + TC_dis('notes', 'note', CS.plural(tot, 'note') + ' about ' + S7_first(n), gk.notes[0] ? gk.notes[0].p : '', A_goodToKnow(n, 'next'), false, 'plum') + '</div>';
  }
  // The next guest as the board draws it: face with the ID tick, the arrival chip, name, the guest kind and count, dates, a WITH box, the stay's time chips and one timeline line.
  function S7_nextCard(n, cg) {
    var p = state.payload, h = A_houseT(), t = CS.fmtTime(n.checkin_time) || h.inLabel, cnt = CS.stayGuestCount(n, p.today, false), comp = CS.S7_with(n), lv = FT_leaver(n), tb = CS.tierBadge(n);
    var kind = { returning: 'Returning guest', regular: 'Regular guest', vip: 'VIP guest' }[tb ? tb.tier : ''] || 'First stay', chips = [];
    if (lv) CS.FT_chips(lv, 'out', h).forEach(function (c) { chips.push(pill(c.tone, c.icon, c.text.replace(/^Leaves (.*) \u00b7 late$/, 'Late check-out: ' + S7_first(lv) + ' leaves $1').replace(/^Cleaning after /, 'Clean from '))); });
    CS.FT_chips(n, 'in', h).forEach(function (c) { chips.push(pill(c.tone, c.icon, c.text)); });
    var sk = CS.V7_stayKey(n), eb = false; RC_need(sk);
    RC_view(n, 'C').groups.forEach(function (g) { g.items.forEach(function (x) { if (/extra bed/i.test(x.title || '')) eb = true; }); });
    if (eb) chips.push(pill('info', 'user', 'Extra bed: set it up'));
    R5_needPeople(n.uid); var tp = R5_top(n), bo = !!(tp.v && tp.v.lead && !tp.v.lead.booker), who5 = R5_whoNext(n, bo ? '<p class="PP_co PP_vip">' + ICON(tb && tb.tier === 'vip' ? 'crown' : 'user', 's16') + '<span>' + esc(kind) + '</span></p>' : ''); // 3.9.0 (board R5Staff/R5Laundry, now Supplies): who is staying from the server, phones only as it sends them
    var wh = who5 ? who5 : comp.length ? '<div class="S7_with"><span class="S7_wl">WITH</span><span class="S7_wp">' + comp.map(function (c) { return '<span class="S7_wi"><span class="S7_wd" aria-hidden="true">' + A_inits(c.name) + '</span><span class="TC_m"><b>' + esc(c.name) + '</b>' + (c.age ? '<span>' + (c.age === 'adult' ? 'Adult' : 'Child') + '</span>' : '') + '</span></span>'; }).join('') + '</span></div>' : '';
    var tl = lv ? '<p class="S7_tline num"><i class="S7_d1"></i><span class="S7_tx">' + esc(S7_first(lv) + ' leaves ' + (CS.fmtTime(lv.checkout_time) || h.outLabel)) + '</span><span class="S7_tr"></span>' + (V7_unitReady(n) ? '<span class="TC_s-cleaned S7_done">Clean \u2713<span class="sr"> the clean is done</span></span>' : '<span>Clean</span>') + '<span class="S7_tr"></span><i class="S7_d2"></i><span class="S7_tx">' + esc(S7_first(n) + ' ' + t) + '</span></p>' : '';
    return '<section class="card A_card F_span S7_next' + (cg ? ' T_upnext' : ' T_arr') + '" aria-label="Next arrival"><span class="S7_gchip">Next</span><div class="S7_ntop">' + V7_face(n, 68) + '<div class="TC_id">' + (n.checkin_date ? '<span class="TC_s TC_sx S7_nchip">' + ICON('clock', 's16') + '<span>' + esc(A_cameIn(n) && n.checkin_date === p.today ? A_dayOne(n) : 'Arrives ' + TC_whenDay(n.checkin_date, p.today) + ' ' + t) + '</span></span>' : '') +
      '<h3 class="TC_nname' + (bo ? '' : A_nm(n)) + '"><a class="TC_nlink" href="#calendar/next">' + esc(tp.name) + '</a></h3>' + tp.tag + (bo ? '' : '<p class="sub">' + esc(kind + (cnt && !who5 ? ' \u00b7 ' + CS.plural(cnt, 'guest') : '')) + '</p>') + '<p class="sub num">' + esc(A_stayDates(n)) + '</p>' + R5_leadCall(n) + '</div></div>' +
      wh + (chips.length ? '<div class="row-wrap S7_nchips">' + chips.join('') + '</div>' : '') + (V7_unitReady(n) ? V7_unitHtml(n) : '') + tl + S7_doorRow(n) + '</section>'; // the Unit ready line stays (the cleaner marked it); no ring, no ID pill
  }
  // The staff Today guests, in the board's order: Next guest, then Staying now as one slim row. The empty-house card still leads when nobody is in.
  function S7_guests() {
    var p = state.payload; if (!p) return '';
    var st = CS.todayCardState(p, p.today), cg = st.kind === 'house' ? st.guest : null, np = cg ? CS.nextPrep(p, p.today) : null, n = cg ? np && np.guest : st.guest;
    var free = st.kind === 'next' || st.kind === 'none' ? S_sec('Now') + A_vacant(st.kind) : '';
    var staff = !CS.isSupplies(role()), U = staff ? UN() : null, ul = ''; if (U) { U.ask(); ul = U.line(); }
    if (cg) R5_needPeople(cg.uid); return UN_in(free, cg ? '' : ul + (U ? U.act('free') : '')) + (staff && (cg || n) ? S_sec('Guests') : '') + (cg ? (staff ? '' : S_sec(A_dayOne(cg) || 'Staying now')) + UN_in(R5_stayingNow(cg) || V7_stayCard(cg), ul + (U ? U.act('now') : '')) : '') + (n ? (staff ? '' : S_sec('Next guest')) + S7_nextCard(n, cg) : ''); // 3.11.21: the cleaner has one Guests label, the chips on the cards tell the two apart // 3.9.0: everyone in the house with a face and Call
  }
  function S7_supplies() {
    // 3.10.0 (board R6MSupplies): supplies bring the supplies, so Need supplies? is hidden for them; Tell admin what to buy opens the same request list
    if (CS.isSupplies(role())) return '<div class="F_span"><button class="btn btn-secondary btn-block S7_need" type="button" data-act="ireq-open">' + ICON('box', 's16') + 'Tell admin what to buy</button></div>';
    var need = '<button class="btn btn-secondary btn-block S7_need" type="button" data-act="ireq-open">' + ICON('box', 's16') + 'Need supplies?</button>';
    return '<div class="S7_pair F_span">' + need + '<button class="btn btn-secondary btn-block S7_need" type="button" data-act="prob-open" aria-haspopup="dialog">' + ICON('alert', 's16') + 'Report a problem</button></div>'; // 3.10.0 (boards R6MCleaner, R6MProblem): in the app
  }
  // 3.10.0 (board R6MProblem): Report a problem, in the app. What is wrong, whether it blocks the next guest, and a photo. Send saves it through report-problem
  // (server PR 130/131: a work order on Needs you, and a post in the team Telegram OPS group). When the server cannot take it, the old way stays: copy it and open the group.
  function PB_copy(S) { return 'Problem: ' + String(S.pbText || '').trim() + (S.pbBlock ? '\nBlocks the next guest' : ''); }
  function PB_sheet(S) {
    var t = S.pbText || '', on = !!S.pbBlock, wait = t.trim().length < 3 || S.busy || S.up;
    var photo = CS.isSupplies(role()) ? '' : S.photo ? '<p class="RC_note RC_ok">' + ICON('check', 's16') + '<span>Photo added.</span><button class="TC_lnk" type="button" data-act="prob-photo-x">Remove</button></p>'
      : '<label class="btn btn-secondary RC_photo' + (S.up ? ' is-busy' : '') + '">' + ICON('camera', 's16') + esc(S.up ? 'Sending the photo\u2026' : 'Add a photo') + '<input class="sr" id="pb-file" type="file" accept="image/jpeg,image/png,image/webp"' + (S.up ? ' disabled' : '') + '></label>'; // upload-photo needs submit_cleaning, which supplies does not hold
    var send = S.pbFail ? '<p class="help" role="alert" style="margin:0">It did not send. Copy it and post it in the team group.</p>' + tgA(LINKS.tgOps, ICON('send', 's16') + 'Copy and open the team group', 'btn btn-primary btn-block PB_copy').replace('<a ', '<a data-act="prob-copy" data-copy="' + esc(PB_copy(S)) + '" ')
      : '<button class="btn btn-primary btn-block PB_send" type="button" data-act="prob-send"' + (wait ? ' aria-disabled="true"' : '') + '>' + ICON('send', 's16') + esc(S.busy ? 'Sending\u2026' : 'Send') + '</button>';
    return '<h2 class="ttl" id="cs-h" tabindex="-1">Report a problem</h2><div class="stack R6B_prob"><div class="field"><label for="pb-t">What is wrong?</label><textarea class="ta" id="pb-t" rows="4" maxlength="500">' + esc(t) + '</textarea></div>' +
      photo + '<div class="A_switch"><span id="pb-bl"><b>Blocks the next guest</b></span><button class="sw" type="button" role="switch" data-act="prob-block" aria-checked="' + on + '" aria-labelledby="pb-bl"><i></i></button></div>' + send +
      '<p class="help" style="margin:0">Goes to Needs you and the team Telegram group</p></div>';
  }
  function PB_photo(f) {
    var S = state.sheet; if (!S || S.kind !== 'prob' || !f || S.up || CS.isSupplies(role())) return;
    var P = window.CSPay, bad = P && P.PF_check ? P.PF_check(f, { types: P.PF_IMAGES }) : ''; if (bad) { toast(bad); return; }
    if (DEMO) { S.photo = 'demo/problem.jpg'; drawSheet(); return; }
    if (!P || typeof P.uploadPhoto !== 'function') { toast('The photo could not be sent. Send without it for now.'); return; }
    S.up = true; drawSheet();
    sb.auth.getSession().then(function (s) { var tk = s.data && s.data.session && s.data.session.access_token; if (!tk) throw new Error('signin'); return P.uploadPhoto(f, { net: net, url: CFG.url, key: CFG.key, token: tk, propertyId: pid(), fileName: 'problem-photo.jpg' }); })
      .then(function (up) { S.photo = up.path; }, function () { toast('The photo could not be sent. Check the connection and try again.'); })
      .then(function () { S.up = false; if (state.sheet === S) drawSheet(); });
  }
  function PB_send() {
    var S = state.sheet; if (!S || S.kind !== 'prob' || S.busy || S.up || String(S.pbText || '').trim().length < 3) return;
    if (!S.pbKey) S.pbKey = 'problem-' + (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(16).slice(2)) + '-' + Date.now(); // one key per sheet: a second tap never sends twice
    S.busy = true; drawSheet();
    Promise.resolve().then(function () { return sb.functions.invoke('report-problem', { body: { propertyId: pid(), text: String(S.pbText).trim(), blocks: !!S.pbBlock, photoPath: S.photo || null, key: S.pbKey } }); }).then(function (r) {
      var d = r && r.data; if (!d || r.error || d.ok !== true) throw new Error('not sent');
      S.busy = false; if (state.sheet === S) closeSheet(); toast(d.posted === false && d.created !== false ? 'Sent. It is on Needs you. The team group did not get it.' : 'Sent. It is on Needs you and in the team group.'); E_vibe('tap');
    }).catch(function () { S.busy = false; S.pbFail = true; E_vibe('error'); if (state.sheet === S) drawSheet(); });
  }
  // The staff Today body (cleaner and every other staff role; supplies has its own To do).
  // 3.11.23: on a check-out day the cleaner sees the zones here. 3.11.24: also while the guest is still inside, from the start of that day (D-501); the server decides.
  function S7_zones() { var U = UN(), d = U && S7_day(), z = d && d.out && !S7_in(d) ? U.zones() : ''; return z ? '<div class="F_span">' + z + '</div>' : ''; }
  function S7_staffBody() {
    var sup = CS.isSupplies(role()), wx = ''; S7_loadNames(); S7_loadContact(); S7_loadMine();
    // 3.8.3 (board CleanerToday / LaundryToday; owner: "remove, reach via More"): Today is only the board: alerts, To do, Get ready, Staying now, Next guest, Need supplies, Your pay, the door row.
    // Notices, Inventory, Shortcuts, Guides, Contact admin and the supplies reminder left Today (More and the Inventory tab keep them); the green thanks cards are gone.
    return '<div class="A_body">' + wx + errBanner() + PH_card() + S7_alerts() + (sup ? S7_suppliesTodo() : S_sec('Today\u2019s work') + S7_todo()) +
      (sup ? '' : S7_roomCard() + S_missCard() + M2_meterDue() + H_cleanDoneCard() + H_payDayCard() + S7_zones()) + S7_guests() + (sup ? '' : S7_readyCard()) + S7_supplies() + (sup ? GV_card() + S7_payRow() : U_todayCard() + GV_card() + (S7_payRow() ? S_sec('You') + S7_payRow() : '')) + (sup ? S7_suppliesHouse() + A_signOutRow() : '') + '</div>';
  }
  // ---- 3.8.0 (admin round 4 boards AdminToday, States, Motion, AdminMore; owner: "build, keep KPIs tab"): the simpler owner, admin and finance Today. Prefix AD_ (the body,
  // the House rows, the shortcuts, More), US_ (the Unit status card) and NY_ (Needs you). The staff and supplies Today (S7_staffBody) and the tabs do not change.
  // Order: the error line and This phone, the weather line (closed), utility alerts, the allergy alert, Unit status, Needs you (folded), the guest cards, Coming up (folded),
  // House, Turnover, four shortcuts, the footer. What left Today stays one tap away in More (AD_moreGroups).
  // ---- 3.9.0 (round 5, boards R5Today, R5Staff, R5Laundry, R5Calendar, R5Stay, R5Reports, R5Report): who is staying, face crops, reports. Prefix R5_.
  // Every read degrades to the 3.8.6 screen: a missing function turns its own switch off (R5.off) and the card draws as before. Names and phones come only from the server;
  // a staff phone comes only from staff_stay_people_v1 (the server decides when it may show), never from a list call.
  var R5 = { people: {}, faces: {}, fKey: '', furl: {}, reps: {}, rBusy: {}, rep: {}, repBusy: {}, off: {}, sw: null, menu: null, busy: false, msg: '', back: '' };
  // app_settings values are json (contract change 10): a JSON string comes back as a plain string, or still quoted when stored as text; '' for anything else
  function R5_sv(v) { if (typeof v !== 'string') return ''; var t = v.trim(); if (/^"[\s\S]*"$/.test(t)) { try { var u = JSON.parse(t); if (typeof u === 'string') t = u.trim(); } catch (e) { /* keep as is */ } } return t; }
  function R5_rpc(fn, args) {
    if (R5.off[fn] || !sb || typeof sb.rpc !== 'function') return Promise.resolve(null);
    var pr; try { pr = Promise.resolve(sb.rpc(fn, args || {})); } catch (e) { pr = Promise.resolve({ error: e }); }
    return pr.then(function (r) {
      if (!r) return null; if (r.error) { if (CS.rpcMissing(r.error) || CS.V7_absent(r.error)) { R5.off[fn] = true; return null; } return { ok: false, reason: /42501|not_authorized|forbidden/i.test(String(r.error.code) + String(r.error.message)) ? 'not_authorized' : 'failed' }; }
      return r.data && typeof r.data === 'object' ? r.data : null;
    }, function () { return null; });
  }
  function R5_redraw() { if (!state.layout) return; if (state.sheet && (state.sheet.kind === 'day' || state.sheet.kind === 'door') && !E_dirty()) drawSheet(); DR_paint(); if (current === 'home') renderHome(); else if (current === 'calendar') renderCalendar(); else if (current === 'stay') renderStay(); else if (current === 'reports') renderReports(); }
  // who is staying (staff_stay_people_v1), one read per stay per visit; R5_pv answers the view or null (not read yet, refused, an older server)
  function R5_pv(uid) { var v = uid && R5.people[uid]; return v && typeof v === 'object' ? v : null; }
  function R5_needPeople(uid, again) {
    if (!uid || R5.off.staff_stay_people_v1 || !/^(owner|admin|cleaner|supplies|laundry)$/.test(role() || '') || (!again && R5.people[uid] !== undefined)) return;
    if (again && R7.ids[uid]) R5_askIds(uid); // someone was added or changed: ask for the ID photos again too; the ones on screen stay until the answer
    R5.people[uid] = R5.people[uid] && typeof R5.people[uid] === 'object' ? R5.people[uid] : 'busy';
    R5_rpc('staff_stay_people_v1', { p_stay_uid: uid }).then(function (d) { var v = CS.R5_people(d), S = R5.sw && R5.sw.uid === uid ? R5.sw : null; var cur = R5_pv(uid); if (v && d.version != null && ((S && S.version != null && d.version < S.version) || (cur && cur.version != null && d.version < cur.version))) return; /* read before the last change was saved */ if (v) { v.version = d && d.version != null ? d.version : null; if (S && !S.busy && !S.dirty) R5_swSettle(S); v.guestId = d && /^[0-9a-f-]{36}$/i.test(String(d.guest_id || '')) ? d.guest_id : null; R5.people[uid] = v; R5_redraw(); } else if (R5.people[uid] === 'busy') R5.people[uid] = 'none'; });
  }
  // 3.9.4 (owner 23 Dec 2026: the team sees the companions too): the ID photos of everyone on the stay (staff_stay_id_photos_v1), one read per stay per visit. The server sends a stay only to
  // those who may see it (owner/admin any; the team the current and the next). No function yet, a refusal or no answer: the Guest ID card stays as it was.
  var R7 = { ids: {} };
  function R5_needIds(uid) {
    if (!uid || R7.ids[uid] !== undefined || R5.off.staff_stay_id_photos_v1 || !/^(owner|admin|cleaner|supplies|laundry)$/.test(role() || '')) return;
    R7.ids[uid] = []; R5_askIds(uid);
  }
  function R5_askIds(uid) {
    if (R5.off.staff_stay_id_photos_v1) return; var ids = R7.ids;
    R5_rpc('staff_stay_id_photos_v1', { p_stay_uid: uid }).then(function (d) { if (ids !== R7.ids || !d || d.ok !== true) return; var l = CS.R5_idPhotos(d); if (JSON.stringify(l) !== JSON.stringify(R7.ids[uid])) { R7.ids[uid] = l; R5_redraw(); } });
  }
  function R5_otherIds(g) { if (!g.uid) return []; R5_needIds(g.uid); return (R7.ids[g.uid] || []).filter(function (x) { return x.path !== g.id_photo_path; }); }
  // face crops (staff_guest_faces_v1): one batch for every stay on the screen; a stay with no crop keeps the initials
  var R5_BUCKET = 'guest-faces';
  function R5_needFaces(uids) {
    uids = uids.filter(function (u, i) { return u && uids.indexOf(u) === i; }).sort(); var key = uids.join(',');
    if (!uids.length || R5.off.staff_guest_faces_v1 || (R5.fKey && key.split(',').every(function (u) { return R5.fKey.split(',').indexOf(u) >= 0; }))) return;
    R5.fKey = R5.fKey ? R5.fKey.split(',').concat(uids).filter(function (u, i, a) { return a.indexOf(u) === i; }).sort().join(',') : key;
    R5_rpc('staff_guest_faces_v1', { p_stay_uids: uids }).then(function (d) {
      if (!d || !Array.isArray(d.faces)) return; var n = 0;
      d.faces.forEach(function (f) { if (!f || !f.stay_uid || typeof f.path !== 'string' || !f.path) return; (R5.faces[f.stay_uid] = R5.faces[f.stay_uid] || {})[f.companion_id || 'lead'] = f.path; n++; });
      if (n) R5_redraw();
    });
  }
  function R5_facePath(uid, cid) { var m = uid && R5.faces[uid]; return m ? m[cid || 'lead'] || null : null; }
  // A round face: the crop when one exists (signed in one batch by R5_signFaces), else the initials. px is the drawn size.
  function R5_face(path, name, px, cls) {
    var hit = path && R5.furl[path], st = ' style="width:' + px + 'px;height:' + px + 'px"';
    if (!path) return '<span class="R5_ph' + (cls ? ' ' + cls : '') + '"' + st + ' aria-hidden="true"><span class="R5_ini">' + A_inits(name || 'Guest') + '</span></span>';
    return '<span class="R5_ph' + (cls ? ' ' + cls : '') + '"' + st + ' data-r5face="' + esc(path) + '" aria-hidden="true">' + (hit && hit.url ? '<img src="' + esc(hit.url) + '" alt="" draggable="false">' : '<span class="R5_ini">' + A_inits(name || 'Guest') + '</span>') + '</span>';
  }
  function R5_signFaces(root) {
    if (!root || !root.querySelectorAll || !sb || !sb.storage) return;
    var want = []; Array.prototype.forEach.call(root.querySelectorAll('[data-r5face]'), function (el) { var p = el.getAttribute('data-r5face'), h = R5.furl[p]; if (p && !(h && (h.url || h.busy)) && want.indexOf(p) < 0) want.push(p); });
    if (!want.length) return; want.forEach(function (p) { R5.furl[p] = { busy: true }; });
    var b; try { b = sb.storage.from(R5_BUCKET); } catch (e) { b = null; } if (!b) return;
    var put = function (list) { var n = 0; (list || []).forEach(function (x) { if (x && x.path && x.signedUrl) { R5.furl[x.path] = { url: x.signedUrl, at: Date.now() }; n++; } }); want.forEach(function (p) { if (R5.furl[p] && R5.furl[p].busy) R5.furl[p] = { url: '', at: Date.now() }; }); if (n) R5_redraw(); };
    var pr; try { pr = typeof b.createSignedUrls === 'function' ? Promise.resolve(b.createSignedUrls(want, 600)).then(function (r) { return r && !r.error ? r.data : []; })
      : Promise.all(want.map(function (p) { return Promise.resolve(b.createSignedUrl(p, 600)).then(function (r) { return r && !r.error && r.data ? { path: p, signedUrl: r.data.signedUrl } : null; }); })); } catch (e) { pr = Promise.resolve([]); }
    pr.then(put, function () { put([]); });
  }
  // 3.11.0 (owner 23 Dec 2026: the companions' photos): the face of one person on a stay. The saved crop when there is one, else the face framed on that person's own ID photo, the same way the main
  // guest's face is drawn (A_loadFaces, the box id-face-locate finds), else the initials. The ID itself is never opened from here.
  function R5_pface(uid, x, px, cls) {
    var crop = x.face || (x.id ? R5_facePath(uid, x.id) : null); if (crop) return R5_face(crop, x.name, px, cls);
    R5_needIds(uid); var id = x.id && (R7.ids[uid] || []).filter(function (p) { return p.id === x.id && p.box; })[0], b = id && id.box, c = 'R5_ph' + (cls ? ' ' + cls : '');
    if (!b) return R5_face(null, x.name, px, cls);
    return '<span class="T_face ' + c + '" style="width:' + px + 'px;height:' + px + 'px" data-facepath="' + esc(id.path) + '" data-facebox="' + esc(JSON.stringify([b.x, b.y, b.w, b.h, 'v'])) + '" data-facepx="' + px + '" aria-hidden="true"><span class="R5_ini">' + A_inits(x.name) + '</span></span>';
  }
  // the face of a stay's lead. null: the caller draws the main guest's face (A_face), which is right only while the booker leads
  function R5_leadFace(g, px) {
    var v = R5_pv(g.uid), lead = v && v.lead, path = (lead && lead.face) || R5_facePath(g.uid, lead && lead.id) || R5_facePath(g.uid, null);
    if (path) return R5_face(path, (lead && lead.name) || g.guest_name, px);
    return lead && !lead.booker ? R5_pface(g.uid, lead, px) : null;
  }
  // ---- 3.11.0: the person in the house is on top of every guest card. Main booker (filled, calendar) or Lead guest (outlined, star) says which one it is; companions are counted under it.
  function R5_top(g) { var v = R5_pv(g && g.uid), l = v && v.lead; return { v: v, name: l && !l.booker ? l.name : (g && g.guest_name) || 'Guest', tag: l ? PP_tag(l.booker) : '' }; }
  function PP_tag(bk) { return bk ? '<span class="PP_tag PP_bk">' + ICON('calendar', 's16') + 'Main\u00a0booker</span>' : '<span class="PP_tag PP_ld">' + ICON('star', 's16') + 'Lead\u00a0guest</span>'; }
  function PP_co(v, uid) { // the companions, with Change (owner, admin and the cleaner) when a stay is given
    var t = CS.R5_compLine(v), ch = uid && R5_mayEdit() ? '<a class="PP_ch" href="#stay/' + esc(encodeURIComponent(uid)) + '" aria-label="Change who is staying">Change</a>' : '';
    return v && v.people.length && (t || ch) ? '<div class="PP_co">' + ICON('users', 's16') + '<span>' + esc(t || 'No companions') + '</span>' + ch + '</div>' : '';
  }
  function PP_by(v) { var b = CS.R5_byLine(v); return b ? '<p class="PP_co PP_by">' + ICON('calendar', 's16') + '<span>' + esc(b[0]) + '<b>' + esc(b[1]) + '</b>' + esc(b[2]) + '</span></p>' : ''; }
  function PP_box(v, more) { var b = PP_by(v); return b ? '<div class="PP_bx">' + b + (more || '') + '</div>' : ''; }
  function PP_call(x, cls) { var t = x && CS.R5_tel(x.phone); return t ? '<a class="R5_call' + (cls ? ' ' + cls : '') + '" href="' + esc(t) + '" aria-label="' + esc('Call ' + x.name) + '">' + ICON('phone', 's16') + '<span class="num">' + esc(x.phone) + '</span></a>' : ''; }
  function R5_age(x) { return x.age === 'adult' ? 'Adult' : x.age === 'child' ? 'Child' : ''; }
  function R5_role(x) { return (x.lead ? 'Lead guest' : x.booker ? 'Main booker' : 'Companion') + (x.age ? ' \u00b7 ' + x.age : ''); }
  // ---- the people cards on the staff Today (cleaner and supplies): the lead large with the mark, the others small and set in, Call under the name when the server sent a number
  function R5_personRow(uid, x, big, href) {
    var nm = href ? '<a class="TC_nlink" href="' + href + '">' + esc(x.name) + '</a>' : esc(x.name);
    return '<div class="R5_p ' + (big ? 'PP_bigp' : 'PP_smp') + '">' + R5_pface(uid, x, big ? 68 : 40, big ? 'PP_ring' : '') + '<span class="TC_m"><b>' + nm + '</b>' + (big ? PP_tag(x.booker) + (x.age ? '<span>' + R5_age(x) + '</span>' : '') : '<span>' + esc(R5_role(x)) + '</span>') + (PP_call(x, 'R5_hcall') || (R6_OFF ? '' : '<span class="R5_none">No number on file</span>')) + '</span></div>';
  }
  function R5_whoTop(uid, v) {
    var edit = R5_mayEdit() && uid ? '<a class="R5_edit" href="#stay/' + esc(encodeURIComponent(uid)) + '" aria-label="Change who is staying">Change</a>' : '';
    return '<div class="R5_wh"><span class="S7_lab">Who is staying</span><span class="R5_whr"><span>' + esc(CS.plural(v.people.length, 'person', 'people')) + '</span>' + edit + '</span></div>';
  }
  // Next guest: WHO IS STAYING, the count, Change for the cleaner (never supplies), one row for each person with the lead, then who booked
  function R5_whoNext(g, more) {
    var v = R5_pv(g.uid); if (!v || !v.people.length) return '';
    return '<div class="R5_who" aria-label="Who is staying">' + R5_whoTop(g.uid, v) + v.others.map(function (x) { return R5_personRow(g.uid, x); }).join('') + PP_box(v, more) + '</div>';
  }
  // Staying now: every person in the house, the lead first
  function R5_stayingNow(cg) {
    var v = R5_pv(cg.uid); if (!v || !v.people.length) return '';
    return '<section class="card A_card F_span R5_solo' + (A_isIn(cg) ? ' S7_isin' : '') + '" aria-label="' + esc(A_dayOne(cg) || 'Staying now') + '">' + S7_stayChip(cg) + '<div class="R5_who" aria-label="Who is staying">' + R5_whoTop(cg.uid, v) +
      v.people.map(function (x, i) { return R5_personRow(cg.uid, x, i === 0, i === 0 ? '#calendar/house' : ''); }).join('') + PP_box(v) + '</div>' + S7_doorRow(cg) + '</section>';
  }
  // the lead's Call under the name on the Next card (only a number the server sent)
  function R5_leadCall(g) { var v = R5_pv(g.uid); return PP_call(v && v.lead, 'R5_hcall'); }
  function R5_afterHome() {
    var p = state.payload; if (!p) return;
    var uids = [p.current_guest && p.current_guest.uid, p.next_guest && p.next_guest.uid].filter(Boolean), end = CS.addDays(p.today, 14);
    uids.forEach(function (u) { R5_needPeople(u); });
    var later = state.layout === 'admin' ? staysOf().filter(function (x) { return x && x.uid && x.checkin_date >= p.today && x.checkin_date <= end; }).map(function (x) { return x.uid; }) : [];
    R5_needFaces(uids.concat(later));
    if (state.layout === 'admin') R5_loadReports('cleaning', true);
  }
  function R5_mayEdit() { return /^(owner|admin|cleaner)$/.test(role() || ''); }
  function R5_mgr() { return /^(owner|admin)$/.test(role() || ''); }

  // ---- Reports (#reports, #reports/<id>): owner, admin and finance read; owner and admin mark reviewed (one shared mark)
  function R5_mayReports() { return /^(owner|admin|finance)$/.test(role() || ''); }
  function R5_loadReports(kind, again) {
    kind = CS.isSupplies(kind) ? 'supplies' : 'cleaning'; if (!R5_mayReports() || R5.rBusy[kind] || R5.off.cleaning_reports_v1 || (!again && R5.reps[kind] !== undefined)) return;
    R5.rBusy[kind] = true;
    // 3.9.0 (supplies rename): p_kind 'supplies'; a server from before the rename refuses it, so the same list is asked again by its old kind 'laundry'
    R5_rpc('cleaning_reports_v1', { p_kind: kind, p_limit: 30 }).then(function (d) { return kind === 'supplies' && d && d.ok === false && d.reason !== 'not_authorized' ? R5_rpc('cleaning_reports_v1', { p_kind: 'laundry', p_limit: 30 }) : d; }).then(function (d) { R5.rBusy[kind] = false; R5.reps[kind] = d && Array.isArray(d.rows) ? d.rows : d && d.ok === false ? 'fail' : null; R5_redraw(); });
  }
  function R5_repRows(kind) { var r = R5.reps[kind || 'cleaning']; return Array.isArray(r) ? r : []; }
  function R5_toReview() { return R5_mgr() ? CS.R5_toReview(R5_repRows('cleaning')) : []; }
  // the report of the clean that prepared this stay's check-in: next_stay_uid (review round). An older answer without the key keeps the 3.8.x match on stay_uid, on the house card only.
  function R5_repFor(uid, isNow) { return uid ? R5_repRows('cleaning').filter(function (r) { return r && ('next_stay_uid' in r ? r.next_stay_uid === uid : !!isNow && r.stay_uid === uid); })[0] || null : null; }
  function R5_repRow(r, title) { return '<a class="rowi" href="#reports/' + esc(encodeURIComponent(r.id)) + '"><span class="lead B_t-info">' + ICON('clip') + '</span><span class="mid"><span class="t">' + esc(title) + '</span><span class="s">' + esc(CS.R5_repSub(r)) + '</span></span><span class="chev">' + ICON('chev') + '</span></a>'; }
  function R5_loadReport(id, again) {
    if (!id || !R5_mayReports() || R5.repBusy[id] || R5.off.cleaning_report_v1 || (!again && R5.rep[id] !== undefined)) return; R5.repBusy[id] = true;
    R5_rpc('cleaning_report_v1', { p_id: id }).then(function (d) { R5.repBusy[id] = false; R5.rep[id] = d && d.report && typeof d.report === 'object' ? d.report : d && d.ok === false ? 'fail' : d === null && R5.off.cleaning_report_v1 ? 'off' : 'none'; R5_redraw(); });
  }
  function R5_review(id) {
    if (!R5_mgr() || R5.busy || !id) return; R5.busy = true; R5_redraw();
    R5_rpc('cleaning_report_review_v1', { p_id: id }).then(function (d) {
      R5.busy = false;
      if (d && d.ok) {
        var mark = function (r) { if (r && r.id === id) { r.reviewed_at = d.reviewed_at || new Date().toISOString(); r.reviewed_by_name = d.reviewed_by_name || ''; } };
        R5_repRows('cleaning').forEach(mark); if (R5.rep[id] && typeof R5.rep[id] === 'object') mark(Object.assign(R5.rep[id], { id: id }));
        E_vibe('tap'); toast('Marked reviewed.');
      } else { E_vibe('error'); toast(R5.off.cleaning_report_review_v1 ? 'Available after the next update.' : d && d.reason === 'not_authorized' ? 'Only an owner or admin can mark a report reviewed.' : 'Not saved. Try again.'); }
      R5_redraw();
    });
  }
  function R5_sec(t) { return '<h2 class="S_sec"><span>' + esc(t) + '</span></h2>'; }
  function renderReports() {
    var el = $('v-reports'), sub = R5.repSub || '';
    if (!R5_mayReports()) { el.innerHTML = appbar({ title: 'Reports', back: '#home' }) + '<div class="screen"><p class="sub">Reports are for the owner, admin and finance.</p></div>'; return; }
    if (sub) { R5_loadReport(sub); if (R6_OFF) { el.innerHTML = R6R_page(sub); R6R_sign(el, sub); } else { el.innerHTML = R5_reportPage(sub); R5_signReport(el, sub); } return; } // 3.9.3 set A: every photo by group, the viewer, retry
    var kind = CS.isSupplies(R5.repKind) ? 'supplies' : 'cleaning'; R5_loadReports(kind);
    var rows = R5.reps[kind], tabs = '<div class="LC_seg R5_seg" role="tablist" aria-label="Kind of report">' + [['cleaning', 'Cleaning'], ['supplies', 'Supplies']].map(function (t) { return '<button type="button" role="tab" data-act="r5-rkind" data-k="' + t[0] + '" aria-selected="' + (t[0] === kind) + '" aria-pressed="' + (t[0] === kind) + '">' + t[1] + '</button>'; }).join('') + '</div>';
    if (rows === undefined && R5.off.cleaning_reports_v1) rows = null; // an older server: the plain line, never a skeleton that never ends
    var body = rows === undefined || R5.rBusy[kind] && !Array.isArray(rows) ? '<div class="skel T_sk3"></div><div class="skel T_sk3"></div>'
      : rows === null ? '<p class="sub">Reports show here after the next update.</p>' : rows === 'fail' ? '<p class="errbox" role="alert">' + ICON('alert') + '<span>The reports could not load. <button class="btn btn-ghost btn-sm" type="button" data-act="r5-rload">Try again</button></span></p>'
      : !rows.length ? '<p class="sub">' + (kind === 'supplies' ? 'No supplies hand-offs saved yet.' : 'No cleaning reports yet.') + '</p>'
      : CS.R5_repMonths(rows).map(function (m) { return R5_sec(m.label) + '<div class="card glass list R5_reps">' + m.rows.map(function (r) {
          var n = Math.max(0, Math.floor(+r.issues || 0)), warn = R6_OFF ? CS.R6R_chips(r, kind === 'supplies').map(function (c) { return '<span class="pill p-warn">' + esc(c) + '</span>'; }).join('') : n ? '<span class="pill p-warn">' + esc(CS.plural(n, 'issue')) + '</span>' : '', chips = warn + (!r.reviewed_at && kind === 'cleaning' ? '<span class="pill p-info">To review</span>' : ''); // 3.9.3 set A (board R6Reports): photo count, problems, missing photos, Incomplete
          return '<a class="rowi R5_rep' + (chips ? '' : ' R5_clean') + '" href="#reports/' + esc(encodeURIComponent(r.id)) + '"><span class="lead' + (warn ? ' B_t-warn' : '') + '">' + ICON(kind === 'supplies' ? 'box' : 'clip') + '</span><span class="mid"><span class="t">' + esc(CS.R5_repTitle(r)) + '</span><span class="s">' + esc(R6_OFF && kind === 'cleaning' ? CS.R6R_rowSub(r) : CS.R5_repBy(r)) + '</span>' + (chips ? '<span class="R5_chips">' + chips + '</span>' : '') + '</span><span class="chev">' + ICON('chev') + '</span></a>'; }).join('') + '</div>'; }).join('');
    el.innerHTML = appbar({ title: 'Reports', back: R5.back || '#more' }) + '<div class="screen"><div class="stack R5_body">' + tabs + body + '</div></div>';
  }
  function R5_reportPage(id) {
    var r = R5.rep[id], head = appbar({ title: 'Cleaning report', back: '#reports' });
    if (typeof r !== 'object' || !r) { if (R5.off.cleaning_report_v1 || r === 'off') return head + '<div class="screen"><p class="sub">Reports show here after the next update.</p></div>'; }
    if (r === undefined || r === null || R5.repBusy[id] && typeof r !== 'object') return head + '<div class="screen"><div class="skel T_sk1"></div><div class="skel T_sk3"></div></div>';
    if (r === 'fail' || r === 'none') return head + '<div class="screen"><p class="errbox" role="alert">' + ICON('alert') + '<span>' + (r === 'none' ? 'This report is not there any more.' : 'The report could not load.') + ' <button class="btn btn-ghost btn-sm" type="button" data-act="r5-repload" data-id="' + esc(id) + '">Try again</button></span></p></div>';
    var sup = CS.isSupplies(r.kind) || CS.isSupplies(R5.repKind), secs = Array.isArray(r.sections) ? r.sections : [], issues = [];
    secs.forEach(function (s) { (Array.isArray(s.issues) ? s.issues : []).forEach(function (x) { if (x && x.text) issues.push(String(x.text)); }); });
    var done = secs.reduce(function (a, s) { return a + (Number(s.done) || 0); }, 0), tot = secs.reduce(function (a, s) { return a + (Number(s.total) || 0); }, 0);
    var fact = function (k, v) { return v ? '<div class="R5_f"><span>' + esc(k) + '</span><b class="num">' + esc(v) + '</b></div>' : ''; };
    var facts = '<div class="card glass R5_facts">' + fact(sup ? 'Packed by' : 'Cleaned by', CS.R5_byName(Object.assign({}, r, { kind: sup ? 'supplies' : r.kind }))) + fact(sup ? 'Ready at' : 'Report sent', r.submitted_at ? CS.H_clock12(r.submitted_at) : '') + fact('Checklist', tot ? Math.round(done * 100 / tot) + '%' : '') + fact('E-mail sent', r.email_sent_at ? CS.H_clock12(r.email_sent_at) : '') + '</div>';
    var alert = issues.length ? '<div class="note warn R5_issue" role="note">' + ICON('alert', 's16') + '<span><b>' + esc(CS.plural(issues.length, 'issue') + ':') + '</b> ' + esc(issues.join('; ')) + '</span></div>' : '';
    var ph = (Array.isArray(r.photos) ? r.photos : []).filter(function (p) { return typeof p === 'string' && p; }), show = ph.slice(0, 5);
    var photos = ph.length ? R5_sec('Photos') + '<div class="R5_grid">' + show.map(function (p, i) { return '<button class="R5_pic" type="button" data-act="r5-pic" data-path="' + esc(p) + '" data-r5pic="' + esc(p) + '" aria-label="' + esc('Open photo ' + (i + 1)) + '"></button>'; }).join('') + (ph.length > 5 ? '<span class="R5_pic R5_more">' + esc('+' + (ph.length - 5) + ' more') + '</span>' : '') + '</div>' : '';
    var m = r.meters && typeof r.meters === 'object' ? r.meters : null, met = m && (m.power != null || m.water != null) ? R5_sec('Meters') + '<div class="card glass list">' + (m.power != null ? '<div class="rowi"><span class="lead">' + ICON('zap') + '</span><span class="mid"><span class="t num">' + esc('Power ' + m.power + ' kWh') + '</span></span></div>' : '') + (m.water != null ? '<div class="rowi"><span class="lead">' + ICON('drop') + '</span><span class="mid"><span class="t num">' + esc('Water ' + m.water + ' m\u00b3') + '</span></span></div>' : '') + '</div>' : '';
    var list = secs.length ? R5_sec('Checklist') + '<div class="card glass R5_secs">' + secs.map(function (s) {
      var is = Array.isArray(s.issues) ? s.issues.filter(function (x) { return x && x.text; }) : [], chip = (Number(s.done) || 0) + ' of ' + (Number(s.total) || 0) + (is.length ? ' \u00b7 ' + CS.plural(is.length, 'issue') : '');
      return '<details class="R5_sec"' + (is.length ? ' open' : '') + '><summary><span class="R5_st">' + esc(s.name || 'Section') + '</span><span class="pill ' + (is.length ? 'p-warn' : 'p-ok') + ' num">' + esc(chip) + '</span>' + ICON('chevdown', 's16') + '</summary>' + (is.length ? '<ul class="R5_iss">' + is.map(function (x) { return '<li>' + esc(x.text) + '</li>'; }).join('') + '</ul>' : '') + '</details>'; }).join('') + '</div>' : '';
    var rv = r.reviewed_at ? '<p class="R5_rvd" role="status">' + ICON('check', 's16') + '<span>' + esc('Reviewed' + (r.reviewed_by_name ? ' by ' + CS.R5_first(r.reviewed_by_name) : '') + ' ' + CS.H_clock12(r.reviewed_at)) + '</span></p>' : '';
    var bar = !sup && R5_mgr() && !r.reviewed_at ? '<div class="R5_rvbar"><button class="btn btn-primary btn-block" type="button" data-act="r5-review" data-id="' + esc(id) + '"' + (R5.busy ? ' disabled' : '') + '>Mark reviewed</button></div>' : '';
    return appbar({ title: sup ? 'Supplies report' : 'Cleaning report', back: '#reports' }) + '<div class="screen"><div class="stack R5_body' + (bar ? ' R5_hasbar' : '') + '"><p class="R5_when">' + esc(CS.R5_repTitle(r)) + '</p>' + facts + alert + photos + met + R5_items(r) + list + rv + '</div></div>' + bar;
  }
  // ---- 3.9.3 set A (boards R6Report, R6ReportZoom, R6ReportIncomplete, R6ReportOld, R6ReportSupplies; contract release-r6/setA-contract.md). Prefix R6R_.
  // Every photo by group (CS.R6R_view), two to a row, whole; a Missing tile for each photo never sent; a Could not load tile with Try again, which signs the links again
  // (they last 600 s). A tap opens the app's photo viewer (Z_open) with Previous, Next, swipe and "8 of 24". Every new key may be missing: then the 3.9.2 page with all photos.
  var R6R_TTL = 540000; // a link older than 9 minutes is signed again before it is drawn
  function R6R_url(p) { var h = R5.furl['c:' + p]; return h && h.url && !h.err && Date.now() - (h.at || 0) < R6R_TTL ? h.url : ''; }
  function R6R_tile(t, total, g, id) {
    if (t.kind === 'miss') return '<div class="r6miss" role="img" aria-label="' + esc(t.label + ' photo missing, not uploaded') + '">' + ICON('camera') + '<b>' + esc(t.label) + '</b><span>Not uploaded</span></div>';
    var h = R5.furl['c:' + t.path], lbl = 'photo ' + t.n + ' of ' + total + ', ' + String(g.name).toLowerCase() + (t.label ? ', ' + t.label : '');
    if (h && h.err) return '<button class="r6miss r6retry" type="button" data-act="r6r-retry" data-id="' + esc(id) + '" aria-label="' + esc(cap1(lbl) + ' could not load. Try again') + '">' + ICON('image') + '<b>Could not load</b><span>Try again</span></button>';
    return '<button class="r6ph' + (g.meters ? ' w' : '') + '" type="button" data-act="r6r-pic" data-i="' + (t.n - 1) + '" data-r5pic="' + esc(t.path) + '" aria-label="' + esc('Open ' + lbl) + '"></button>';
  }
  function cap1(s) { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); }
  function R6R_page(id) {
    var r = R5.rep[id], head = appbar({ title: 'Cleaning report', back: '#reports' });
    if (typeof r !== 'object' || !r) { if (R5.off.cleaning_report_v1 || r === 'off') return head + '<div class="screen"><p class="sub">Reports show here after the next update.</p></div>'; }
    if (r === undefined || r === null || R5.repBusy[id] && typeof r !== 'object') return head + '<div class="screen"><div class="skel T_sk1"></div><div class="skel T_sk3"></div></div>';
    if (r === 'fail' || r === 'none') return head + '<div class="screen"><p class="errbox" role="alert">' + ICON('alert') + '<span>' + (r === 'none' ? 'This report is not there any more.' : 'The report could not load.') + ' <button class="btn btn-ghost btn-sm" type="button" data-act="r5-repload" data-id="' + esc(id) + '">Try again</button></span></p></div>';
    var sup = CS.isSupplies(r.kind) || CS.isSupplies(R5.repKind), secs = Array.isArray(r.sections) ? r.sections : [], issues = [];
    secs.forEach(function (s) { (Array.isArray(s.issues) ? s.issues : []).forEach(function (x) { if (x && x.text) issues.push(String(x.text)); }); });
    var done = secs.reduce(function (a, s) { return a + (Number(s.done) || 0); }, 0), tot = secs.reduce(function (a, s) { return a + (Number(s.total) || 0); }, 0);
    var items = sup ? (Array.isArray(r.items) ? r.items : []).map(function (x) { return typeof x === 'string' ? { name: x } : x && typeof x === 'object' ? x : null; }).filter(function (x) { return x && String(x.name || '').trim(); }) : [];
    var fact = function (k, v) { return v ? '<div class="R5_f"><span>' + esc(k) + '</span><b class="num">' + esc(v) + '</b></div>' : ''; };
    var facts = '<div class="card glass R5_facts">' + fact(sup ? 'Brought by' : 'Cleaned by', CS.R5_byName(Object.assign({}, r, { kind: sup ? 'supplies' : r.kind }))) + fact(sup ? 'Marked ready' : 'Report sent', r.submitted_at ? CS.H_clock12(r.submitted_at) : '') +
      (sup ? fact('Items', items.length ? items.filter(function (x) { return x.short !== true && x.done !== false; }).length + ' of ' + items.length : '') : fact('Checklist', tot ? Math.round(done * 100 / tot) + '%' : '')) + '</div>'; // no E-mail sent line (board R6Report)
    var v = sup ? null : CS.R6R_view(r);
    var inc = v && v.incomplete.length ? '<div class="note warn" role="note">' + ICON('alert', 's16') + '<span><b>Incomplete report</b>' + v.incomplete.map(function (l) { return '<br>' + esc(l); }).join('') + '</span></div>' : '';
    var alert = issues.length && !sup ? '<div class="note warn R5_issue" role="note">' + ICON('alert', 's16') + '<span><b>' + esc(CS.plural(issues.length, 'issue') + ':') + '</b> ' + esc(issues.join('; ')) + '</span></div>' : '';
    var ns = CS.R6R_notes(r), notes = ns.length ? '<section class="card glass r6notes" aria-label="' + (sup ? 'Notes' : 'Notes from the cleaner') + '"><h2>' + (sup ? 'Notes' : 'Notes from the cleaner') + '</h2>' + ns.map(function (n) { return n.urgent ? '<div class="note warn" role="note">' + ICON('alert', 's16') + '<span><b>Urgent:</b> ' + esc(n.text) + '</span></div>' : '<p>' + esc(n.text) + '</p>'; }).join('') + '</section>' : '';
    var drive = v && v.inDrive ? '<div class="card glass list"><div class="rowi"><span class="lead">' + ICON('image') + '</span><span class="mid"><span class="t">Photos are in Drive</span><span class="s num">' + esc([v.sent ? CS.plural(v.sent, 'photo') : '', r.submitted_at ? CS.dayLabel(CS.R5_repDay(r)) : ''].filter(Boolean).join(' \u00b7 ')) + '</span></span>' +
      (v.driveUrl ? '<a class="btn btn-secondary btn-sm R6R_open" href="' + esc(v.driveUrl) + '" target="_blank" rel="noopener noreferrer">' + ICON('ext', 's16') + 'Open</a>' : '') + '</div></div>' : '';
    var photos = '', m = r.meters && typeof r.meters === 'object' ? r.meters : null, read = { power: m && m.power != null ? '<div class="rowi"><span class="lead">' + ICON('zap') + '</span><span class="mid"><span class="t num">' + esc('Power ' + m.power + ' kWh') + '</span></span></div>' : '', water: m && m.water != null ? '<div class="rowi"><span class="lead">' + ICON('drop') + '</span><span class="mid"><span class="t num">' + esc('Water ' + m.water + ' m\u00b3') + '</span></span></div>' : '' };
    var met = '';
    if (v && !v.inDrive) {
      var grid = function (g) { return '<p class="r6g">' + esc(g.name) + '<span class="num">' + g.count + '</span></p><div class="r6grid">' + g.tiles.map(function (t) { return R6R_tile(t, v.total, g, id); }).join('') + '</div>'; };
      var top = v.missingTop.length ? '<p class="r6g">Missing<span class="num">' + v.missingTop.length + '</span></p><div class="r6grid">' + v.missingTop.map(function (l) { return R6R_tile({ kind: 'miss', label: l }); }).join('') + '</div>' : '';
      if (top || v.groups.length) photos = R5_sec(v.head) + '<div class="stack R6R_ph" style="gap:8px">' + top + v.groups.map(grid).join('') + '</div>';
      if (v.meters.length) { // the meter photos full width, each above its reading
        var used = {}, cards = [];
        v.meters.forEach(function (g) { g.tiles.forEach(function (t) { var k = /water/i.test(t.label || t.path) ? 'water' : /power|electric/i.test(t.label || t.path) ? 'power' : ''; var rd = k && !used[k] ? read[k] : ''; if (rd) used[k] = 1; cards.push('<div class="card glass r6met">' + (t.kind === 'miss' ? R6R_tile(t) : R6R_tile(t, v.total, g, id)) + rd + '</div>'); }); });
        var rest = ['power', 'water'].filter(function (k) { return read[k] && !used[k]; }).map(function (k) { return read[k]; }).join('');
        met = R5_sec('Meters') + '<div class="stack R6R_met" style="gap:8px">' + cards.join('') + (rest ? '<div class="card glass list">' + rest + '</div>' : '') + '</div>';
      }
    }
    if (!met && (read.power || read.water)) met = R5_sec('Meters') + '<div class="card glass list">' + read.power + read.water + '</div>';
    var hand = items.length ? R5_sec('Hand-off') + '<div class="card glass list">' + items.slice(0, 60).map(function (x) {
      var q = Number(x.qty) > 1 ? ' \u00d7' + Math.floor(Number(x.qty)) : '', st = CS.R6R_item(x);
      return '<div class="rowi"><span class="lead R6R_em" aria-hidden="true">' + esc(CS.RC_emoji(String(x.name))) + '</span><span class="mid"><span class="t">' + esc(String(x.name).trim() + q) + '</span></span><span class="pill p-' + st.tone + '">' + esc(st.word) + '</span></div>';
    }).join('') + '</div>' : '';
    var list = !sup && secs.length ? R5_sec('Checklist') + '<div class="card glass R5_secs">' + secs.map(function (s) {
      var is = Array.isArray(s.issues) ? s.issues.filter(function (x) { return x && x.text; }) : [], dn = Number(s.done) || 0, tt = Number(s.total) || 0, sk = Math.max(0, tt - dn), chip = dn + ' of ' + tt + (sk ? ' \u00b7 ' + sk + ' skipped' : '') + (is.length ? ' \u00b7 ' + CS.plural(is.length, 'issue') : '');
      var sl = (Array.isArray(s.skipped) ? s.skipped : []).map(function (x) { return String(x && typeof x === 'object' ? x.text || x.name || '' : x || '').trim(); }).filter(Boolean);
      return '<details class="R5_sec"' + (is.length || sl.length ? ' open' : '') + '><summary><span class="R5_st">' + esc(s.name || 'Section') + '</span><span class="pill ' + (is.length ? 'p-warn ' : sk ? '' : 'p-ok ') + 'num">' + esc(chip) + '</span>' + ICON('chevdown', 's16') + '</summary>' + (sl.length ? '<ul class="r6skip">' + sl.map(function (x) { return '<li>' + esc('Skipped: ' + x) + '</li>'; }).join('') + '</ul>' : '') + (is.length ? '<ul class="R5_iss">' + is.map(function (x) { return '<li>' + esc(x.text) + '</li>'; }).join('') + '</ul>' : '') + '</details>'; }).join('') + '</div>' : '';
    var rv = r.reviewed_at ? '<p class="R5_rvd" role="status">' + ICON('check', 's16') + '<span>' + esc('Reviewed' + (r.reviewed_by_name ? ' by ' + CS.R5_first(r.reviewed_by_name) : '') + ' ' + CS.H_clock12(r.reviewed_at)) + '</span></p>' : '';
    var bar = !sup && R5_mgr() && !r.reviewed_at ? '<div class="R5_rvbar"><button class="btn btn-primary btn-block" type="button" data-act="r5-review" data-id="' + esc(id) + '"' + (R5.busy ? ' disabled' : '') + '>Mark reviewed</button></div>' : '';
    return appbar({ title: sup ? 'Supplies report' : 'Cleaning report', back: '#reports' }) + '<div class="screen"><div class="stack R5_body' + (bar ? ' R5_hasbar' : '') + '"><p class="R5_when">' + esc(sup ? CS.R5_repTitle(r).replace(' \u00b7 before ', ' \u00b7 for ') : CS.R5_repTitle(r)) + '</p>' + facts + inc + alert + drive + notes + photos + met + hand + list + rv + '</div></div>' + bar;
  }
  // Signs the links the page needs (one batch); a path that fails is marked, so its tile reads Could not load with Try again. An image that fails to load later (an
  // expired link) is marked the same way.
  function R6R_sign(root, id) {
    if (!root || !root.querySelectorAll) return; var els = root.querySelectorAll('[data-r5pic]'); if (!els.length) return;
    var put = function () {
      var bad = false;
      Array.prototype.forEach.call(els, function (e) {
        var p = e.getAttribute('data-r5pic'), u = R6R_url(p); if (!u) { if (R5.furl['c:' + p] && R5.furl['c:' + p].err) bad = true; return; }
        e.innerHTML = '<img src="' + esc(u) + '" alt="" draggable="false">';
        var im = e.querySelector && e.querySelector('img'); if (im && im.addEventListener) im.addEventListener('error', function () { R5.furl['c:' + p] = { err: true, at: Date.now() }; if (current === 'reports' && R5.repSub === id) renderReports(); });
      });
      if (bad && current === 'reports' && R5.repSub === id) renderReports();
    };
    var want = Array.prototype.map.call(els, function (e) { return e.getAttribute('data-r5pic'); }).filter(function (p) { return p && !R6R_url(p) && !(R5.furl['c:' + p] && R5.furl['c:' + p].err); }); // a failed link waits for Try again
    if (!want.length) { put(); return; }
    var b; try { b = sb && sb.storage ? sb.storage.from('cleaning-photos') : null; } catch (e) { b = null; }
    var fail = function (l) { l.forEach(function (p) { if (!R6R_url(p)) R5.furl['c:' + p] = { err: true, at: Date.now() }; }); };
    if (!b) { fail(want); put(); return; }
    var pr; try { pr = typeof b.createSignedUrls === 'function' ? Promise.resolve(b.createSignedUrls(want, 600)).then(function (r) { return r && !r.error ? r.data : []; }) : Promise.all(want.map(function (p) { return Promise.resolve(b.createSignedUrl(p, 600)).then(function (r) { return r && !r.error && r.data ? { path: p, signedUrl: r.data.signedUrl } : null; }, function () { return null; }); })); } catch (e) { pr = Promise.resolve([]); }
    return pr.then(function (l) { (l || []).forEach(function (x) { if (x && x.path && x.signedUrl) R5.furl['c:' + x.path] = { url: x.signedUrl, at: Date.now() }; }); fail(want); if (current === 'reports' && R5.repSub === id) put(); }, function () { fail(want); if (current === 'reports' && R5.repSub === id) put(); });
  }
  // Try again: every failed link of this report is signed again.
  function R6R_retry(id) { var r = R5.rep[id], v = r && typeof r === 'object' ? CS.R6R_view(r) : null; if (!v) return; v.list.forEach(function (x) { var h = R5.furl['c:' + x.path]; if (h && h.err) delete R5.furl['c:' + x.path]; }); E_vibe('tap'); renderReports(); }
  // The viewer: the report's photos in the order drawn, Previous / Next / swipe, "8 of 24" and the group name on top, no Rotate.
  // Signs the links of the open report again (they last 10 minutes) without a redraw of a failed one, then goes on.
  function R6R_again(id, then) {
    var root = $('v-reports'); if (!root || R6R_again.busy) return; R6R_again.busy = true;
    var end = function () { R6R_again.busy = false; if (current === 'reports' && R5.repSub === id) then(); }; var p = R6R_sign(root, id); if (p && p.then) p.then(end, end); else end();
  }
  function R6R_open(i) {
    var id = R5.repSub, r = R5.rep[id], v = r && typeof r === 'object' ? CS.R6R_view(r) : null; if (!v || !v.list.length) return;
    i = Math.max(0, Math.min(v.list.length - 1, i | 0)); var u = R6R_url(v.list[i].path);
    if (!u) { if (R5.furl['c:' + v.list[i].path] && !R5.furl['c:' + v.list[i].path].err) R6R_again(id, function () { if (R6R_url(v.list[i].path)) R6R_open(i); }); return; } // the link is older than 9 minutes: sign again, then open
    Z_open(u, { alt: 'Photo ' + (i + 1) + ' of ' + v.list.length + ', ' + v.list[i].group, gal: { list: v.list, i: i } });
  }
  // a supplies hand-off's items (contract change 5: {name, qty?, done?, short?} or plain strings); a cleaning report has none
  function R5_items(r) {
    var it = (Array.isArray(r.items) ? r.items : []).map(function (x) { return typeof x === 'string' ? { name: x } : x && typeof x === 'object' ? x : null; }).filter(function (x) { return x && String(x.name || '').trim(); });
    if (!it.length) return '';
    return R5_sec('Items') + '<div class="card glass list">' + it.slice(0, 60).map(function (x) {
      var q = Number(x.qty) > 1 ? ' \u00d7 ' + Math.floor(Number(x.qty)) : '', bad = x.short === true || x.done === false;
      return '<div class="rowi"><span class="lead' + (bad ? ' B_t-warn' : '') + '">' + ICON(bad ? 'alert' : 'check') + '</span><span class="mid"><span class="t">' + esc(String(x.name).trim() + q) + '</span>' + (bad ? '<span class="s">Short</span>' : '') + '</span></div>';
    }).join('') + '</div>';
  }
  // the report photos (cleaning-photos bucket, the same signed URLs the dashboard uses), one batch
  function R5_signReport(root, id) {
    if (!root || !root.querySelectorAll || !sb || !sb.storage) return; var els = root.querySelectorAll('[data-r5pic]'); if (!els.length) return;
    var want = Array.prototype.map.call(els, function (e) { return e.getAttribute('data-r5pic'); }).filter(function (p) { return p && !(R5.furl['c:' + p] && R5.furl['c:' + p].url); });
    var put = function () { Array.prototype.forEach.call(els, function (e) { var h = R5.furl['c:' + e.getAttribute('data-r5pic')]; if (h && h.url) e.innerHTML = '<img src="' + esc(h.url) + '" alt="" draggable="false">'; }); };
    if (!want.length) { put(); return; }
    var b; try { b = sb.storage.from('cleaning-photos'); } catch (e) { b = null; } if (!b) return;
    var pr; try { pr = typeof b.createSignedUrls === 'function' ? Promise.resolve(b.createSignedUrls(want, 600)).then(function (r) { return r && !r.error ? r.data : []; }) : Promise.all(want.map(function (p) { return Promise.resolve(b.createSignedUrl(p, 600)).then(function (r) { return r && !r.error && r.data ? { path: p, signedUrl: r.data.signedUrl } : null; }); })); } catch (e) { pr = Promise.resolve([]); }
    pr.then(function (l) { (l || []).forEach(function (x) { if (x && x.path && x.signedUrl) R5.furl['c:' + x.path] = { url: x.signedUrl, at: Date.now() }; }); if (current === 'reports' && R5.repSub === id) put(); }, function () {});
  }

  // ---- Who is staying (#stay/<uid>): owner, admin and the cleaner. 3.11.0 (boards on the Who is staying page): one Staying switch on every person, the booker included, saved on the tap through
  // set_stay_staying_v1 (the whole list of names, each time). Someone switched off stays where they are, dimmed, so the next tap never lands on another person; the next time the screen opens they are
  // under "Not staying this time", one tap from coming back. The switch took over from "<booker> is staying too" and from Remove from this stay; a person is deleted for good on the guest page.
  // Companion edits (age, name, phone, ID) are the owner's and admin's (save_guest_companion_v1); the switches and Make lead guest are the cleaner's too.
  function R5_stayGuest(uid) { if (!state.payload) return null; var g = A_stayGuest(uid); if (g) return g; var s = staysOf().filter(function (x) { return x.uid === uid; })[0]; return s || null; }
  function R5_key(x) { return x.id || 'n:' + String(x.name).toLowerCase(); }
  // Every person on the screen in the order they were first drawn: [{key, x, on, grp}]. grp says which list they are in (on or off when first drawn). lead is who leads now, top who is drawn large.
  function R5_rows(uid, v) {
    var S = R5.sw && R5.sw.uid === uid ? R5.sw : (R5.sw = { uid: uid, order: [], grp: {}, set: {}, keep: {}, top: null, version: null, srv: null, want: null, busy: false, dirty: false }), at = {};
    v.people.forEach(function (x) { at[R5_key(x)] = { x: x, on: true }; }); v.off.forEach(function (x) { if (!at[R5_key(x)]) at[R5_key(x)] = { x: x, on: false }; });
    Object.keys(S.keep).forEach(function (k) { if (!at[k]) at[k] = { x: S.keep[k], on: false }; }); // a name with no record, switched off here: it stays until the screen is left
    Object.keys(at).forEach(function (k) { if (S.order.indexOf(k) < 0) { S.order.push(k); S.grp[k] = at[k].on; } });
    var rows = S.order.filter(function (k) { return at[k]; }).map(function (k) { return { key: k, x: at[k].x, on: k in S.set ? S.set[k] : at[k].on, grp: S.grp[k] }; }), on = rows.filter(function (r) { return r.on; });
    var ld = on.filter(function (r) { return r.x.lead; })[0] || on.filter(function (r) { return r.x.booker; })[0] || on.filter(function (r) { return r.x.age !== 'child'; })[0] || on[0];
    if (!S.top || !at[S.top]) S.top = ld ? ld.key : null;
    return { rows: rows, on: on, lead: ld ? ld.key : null, top: S.top };
  }
  function R5_id(v, x) { return !x.id || !v.idKnown || x.age === 'child' ? '' : x.hasId ? 'ID\u00a0on\u00a0file' : '<span class="LC_warn">ID\u00a0needed</span>'; }
  function R5_swHtml(r) { return '<button class="sw PP_sw" type="button" role="switch" data-act="r5-sw" data-k="' + esc(r.key) + '" aria-checked="' + r.on + '" aria-label="' + esc(r.x.name + ' is staying') + '"><i></i></button>'; }
  function R5_moreHtml(r, v, lead) { // no button when there is nothing in the menu
    if (!R5_menuItems(r, v, lead)) return '<span class="PP_gap"></span>';
    return '<button class="R5S_more" type="button" data-act="r5-menu" data-k="' + esc(r.key) + '" aria-haspopup="dialog" aria-expanded="' + (R5.menu === r.key) + '" aria-label="' + esc('Options for ' + CS.R5_first(r.x.name)) + '">' + ICON('more', 's24') + '</button>';
  }
  function R5_seg(x) { return '<div class="seg" role="group" aria-label="' + esc(CS.R5_first(x.name) + ' is an adult or a child') + '">' + ['adult', 'child'].map(function (a) { return '<button class="btn" type="button" data-act="r5-age" data-cid="' + esc(x.id) + '" data-v="' + a + '" data-k="' + esc(x.id + a) + '" aria-pressed="' + (x.age === a) + '">' + (a === 'adult' ? 'Adult' : 'Child') + '</button>'; }).join('') + '</div>'; }
  function R5_rowHtml(uid, v, r, lead, big) {
    var x = r.x, id = R5_id(v, x), t = CS.R5_tel(x.phone), dot = function (a) { return a.filter(Boolean).join(' \u00b7 '); }, isLead = r.key === lead;
    var call = t && (big || x.booker) ? '<a class="R5S_call PP_call" href="' + esc(t) + '" aria-label="' + esc('Call ' + x.name) + '">' + ICON('phone', 's16') + '<span>' + esc('Call ' + CS.R5_first(x.name)) + '</span></a>' : '';
    var end = R5_swHtml(r) + R5_moreHtml(r, v, lead), ask = R5_mgr() && x.id && !x.age && r.on ? '<div class="PP_ask">' + R5_seg(x) + '</div>' : '', off = r.on ? '' : r.grp ? 'Not staying this time' : x.booker ? 'Booked this stay' : dot(['Companion', x.age]);
    if (big) return '<div class="PP_main' + (r.on ? '' : ' PP_off') + '">' + R5_pface(uid, x, 56, r.on ? 'PP_ring' : '') + '<div class="PP_m"><h3 class="PP_n">' + esc(x.name) + '</h3>' + (x.booker || isLead ? PP_tag(x.booker) : '') + '<p class="PP_s">' + (off ? esc(off) : dot([R5_age(x), id]) || 'Staying') + '</p>' + call + '</div>' + end + ask + '</div>';
    return '<div class="PP_c' + (r.on ? '' : ' PP_off') + '">' + R5_pface(uid, x, 40) + '<div class="PP_m"><b>' + esc(x.name) + '</b><p class="PP_s">' + (off ? esc(off) : dot([isLead ? 'Lead guest' : x.booker ? 'Main booker' : 'Companion', x.age, id])) + '</p>' + call + '</div>' + end + ask + '</div>';
  }
  function renderStay() {
    var el = $('v-stay'), uid = R5.stayUid, g = uid ? R5_stayGuest(uid) : null, back = R5.back || '#home', bar = appbar({ title: 'Who is staying', back: back });
    if (!R5_mayEdit() || !uid) { el.innerHTML = bar + '<div class="screen"><p class="sub">Only an owner, an admin or the cleaner can change who is staying.</p></div>'; return; }
    R5_needPeople(uid); var v = R5_pv(uid), mgr = R5_mgr();
    var sub = g ? [A_stayDates(g).replace(/\u00a0/g, ' ').split(' \u00b7 ')[0].replace(' \u2192 ', ' to '), CS.sourceLabel(g.source)].filter(Boolean).join(' \u00b7 ') : '', top = sub ? '<p class="R5S_sub">' + esc(sub) + '</p>' : '';
    if (!v) { el.innerHTML = bar + '<div class="screen"><div class="stack R5S_body">' + top + (R5.off.staff_stay_people_v1 || R5.people[uid] === 'none' ? '<p class="sub">Who is staying shows here after the next update.</p>' + (g && g.guest_id && mgr ? '<a class="btn btn-secondary btn-block" href="#guests/' + esc(g.guest_id) + '/stay">Open the guest page</a>' : '') : '<div class="skel T_sk3"></div><div class="skel T_sk3"></div>') + '</div></div>'; return; }
    var w = R5_rows(uid, v), draw = function (l, big) { return l.map(function (r) { return R5_rowHtml(uid, v, r, w.lead, big(r)); }).join(''); }, isTop = function (r) { return r.key === w.top; };
    var here = w.rows.filter(function (r) { return r.grp; }).sort(function (a, b) { return isTop(b) - isTop(a); }), away = w.rows.filter(function (r) { return !r.grp; }).sort(function (a, b) { return b.x.booker - a.x.booker; });
    var gid = v.guestId || (g && /^[0-9a-f-]{36}$/i.test(String(g.guest_id || '')) ? g.guest_id : '');
    var add = mgr && gid ? '<div class="card glass R5S_add"><div class="field"><label for="R5S_nn">Add someone</label><div class="R5S_addrow"><div class="input"><input id="R5S_nn" type="text" autocomplete="off" maxlength="80" placeholder="Full name"></div><button class="btn btn-primary" type="button" data-act="r5-add"' + (R5.busy ? ' disabled' : '') + '>Add</button></div></div>' +
      '<a class="btn btn-secondary btn-block" href="#guests/' + esc(gid) + '/stay">' + ICON('sparkles', 's16') + 'Fill in from a chat</a></div>' : '';
    var foc = document.activeElement && el.contains && el.contains(document.activeElement) ? document.activeElement : null, fk = foc && foc.getAttribute ? foc.getAttribute('data-k') : null, fa = fk && foc.getAttribute('data-act'), typed = $('R5S_nn'), tv = typed && !R5.added ? String(typed.value || '') : '', tf = !!(foc && foc.id === 'R5S_nn'); R5.added = false;
    el.innerHTML = bar + '<div class="screen"><div class="stack R5S_body">' + top + '<div class="PP_sec"><h2>' + (w.on.length ? esc(CS.plural(w.on.length, 'person', 'people')) : 'Nobody yet') + '</h2>' + (here.length ? '<span aria-hidden="true">Staying</span>' : '') + '</div>' +
      '<div class="card glass list">' + (draw(here, isTop) || '<p class="PP_none">' + (mgr ? 'Switch on who is staying, or add someone.' : 'Switch on who is staying.') + '</p>') + '</div>' +
      (away.length ? '<h2 class="PP_offh">Not staying this time</h2><div class="card glass list">' + draw(away, function (r) { return r.x.booker; }) + '</div>' : '') + add +
      (R5.msg ? '<p class="errbox" role="alert">' + ICON('alert') + '<span>' + esc(R5.msg) + '</span></p>' : '') + '</div></div>' + R5_menuHtml(uid, v, w);
    if (tv && $('R5S_nn')) $('R5S_nn').value = tv; // a name being typed survives a switch
    var to = tf ? $('R5S_nn') : fk && el.querySelectorAll ? Array.prototype.filter.call(el.querySelectorAll('[data-act="' + fa + '"]'), function (n) { return n.getAttribute('data-k') === fk; })[0] : null; if (to && to.focus && !R5.menu) { try { to.focus({ preventScroll: true }); } catch (err) { /* focus is a nicety */ } }
    R5_signFaces(el); A_loadFaces(el);
  }
  // the options sheet for one person: Make lead guest, Age, Rename, Phone number, Add ID photo (the menu's field opens in place for Rename and Phone number)
  function R5_menuItems(r, v, lead) { var mgr = R5_mgr(), x = r.x; return (r.on && r.key !== lead && x.age !== 'child' && (x.id || (x.booker && mgr)) && (mgr || !v.leadLocked) ? 'lead ' : '') + (mgr && x.id ? 'edit' : ''); }
  function R5_menuHtml(uid, v, w) {
    var r = R5.menu ? w.rows.filter(function (q) { return q.key === R5.menu; })[0] : null; if (!r) return '';
    var x = r.x, has = R5_menuItems(r, v, w.lead), f = CS.R5_first(x.name), item = function (act, icon, t, s) { return '<button class="rowi" type="button" data-act="' + act + '"' + (R5.busy ? ' disabled' : '') + '><span class="lead">' + ICON(icon) + '</span><span class="mid"><span class="t">' + esc(t) + '</span>' + (s ? '<span class="s">' + esc(s) + '</span>' : '') + '</span></button>'; }, ph = R5.edit === 'phone';
    var body = R5.edit ? '<div class="field"><label for="R5S_ed">' + (ph ? 'Phone number' : 'Name') + '</label><div class="input"><input id="R5S_ed" type="' + (ph ? 'tel' : 'text') + '" autocomplete="off" maxlength="80" value="' + esc(ph ? x.phone || '' : x.name) + '"></div></div><div class="row-wrap"><button class="btn btn-primary" type="button" data-act="r5-save"' + (R5.busy ? ' disabled' : '') + '>Save</button><button class="btn btn-ghost" type="button" data-act="r5-menu-x">Cancel</button></div>'
      : '<nav class="card glass list" aria-label="' + esc('Options for ' + f) + '">' + (/lead/.test(has) ? item('r5-lead', 'star', 'Make lead guest') : '') + (/edit/.test(has) ? '<div class="rowi PP_row"><span class="lead">' + ICON('users') + '</span><span class="mid"><span class="t">Age</span></span>' + R5_seg(x) + '</div>' + item('r5-rename', 'note', 'Rename ' + f) + item('r5-phone', 'phone', 'Phone number', x.phone || 'None yet') +
        (v.idKnown && !x.hasId ? '<a class="rowi" href="./guest/?for=id#' + esc(encodeURIComponent(uid)) + '"><span class="lead">' + ICON('idcard') + '</span><span class="mid"><span class="t">Add ID photo</span></span></a>' : '') : '') + '</nav>';
    return '<div class="R5S_scrim" data-act="r5-menu-x" aria-hidden="true"></div><div class="R5S_sheet" role="dialog" aria-modal="true" aria-label="' + esc('Options for ' + f) + '"><div class="R5S_sh">' + R5_pface(uid, x, 40) + '<b>' + esc(x.name) + '</b><button class="iconbtn" type="button" data-act="r5-menu-x" aria-label="Close">' + ICON('x', 's24') + '</button></div>' + body + '</div>';
  }
  function R5_done(d, okMsg, fn) {
    R5.busy = false;
    if (d && d.ok !== false) { R5.msg = ''; R5.menu = null; if (okMsg) toast(okMsg); E_vibe('tap'); if (fn === 'set_stay_lead_v1' && R5.sw) { R5.sw.top = null; if (R5.sw.version != null && d.version != null) R5.sw.version = Math.max(R5.sw.version, d.version); } R5_needPeople(R5.stayUid, true); if (state.payload) loadHome(); }
    else { E_vibe('error'); R5.added = false; R5.msg = d && d.reason === 'not_authorized' ? 'Only an owner or admin can change this.' : d === null && (!fn || R5.off[fn]) ? 'Available after the next update.' : 'That did not save. Try again.'; }
    R5_redraw(); if (current === 'stay' && !R5.menu) R5_focusBack();
  }
  function R5_write(fn, args, okMsg) { if (R5.busy) return; R5.busy = true; R5.msg = ''; R5_redraw(); R5_rpc(fn, args).then(function (d) { R5_done(d, okMsg, fn); }); }
  function R5_act(a, b) {
    var uid = R5.stayUid, v = R5_pv(uid), g = R5_stayGuest(uid), w = v ? R5_rows(uid, v) : null, r = w && R5.menu ? w.rows.filter(function (q) { return q.key === R5.menu; })[0] : null, x = r && r.x;
    if (a === 'r5-sw') { if (w) R5_swTap(b.getAttribute('data-k'), v, g, w); return; }
    if (a === 'r5-menu') { R5.menu = R5.menuFrom = b.getAttribute('data-k'); R5.edit = ''; renderStay(); R5_focusIn(); return; }
    if (a === 'r5-menu-x') { R5_menuClose(); return; }
    if (a === 'r5-rename' || a === 'r5-phone') { R5.edit = a === 'r5-phone' ? 'phone' : 'name'; renderStay(); R5_focusIn(); return; }
    if (a === 'r5-lead' && x) { // both write the same row: a switch still being saved goes first
      var lead = function () { R5_write('set_stay_lead_v1', { p_stay_uid: uid, p_companion_id: x.id || null }, CS.R5_first(x.name) + ' is the lead guest.'); }, sw = R5.sw;
      if (sw && sw.busy) { sw.after = lead; R5.menu = null; renderStay(); R5_focusBack(); } else lead(); return;
    }
    if (a === 'r5-age') { var cid = b.getAttribute('data-cid'), age = b.getAttribute('data-v'); if (!cid || !R5_mgr()) return; R5_write('set_companion_age_v1', { p_companion_id: cid, p_age_group: age }, ''); return; }
    var pgid = v && v.guestId || (g && g.guest_id) || null;
    if (a === 'r5-save' && x && R5.edit) {
      var inp = $('R5S_ed'), val = String((inp && inp.value) || '').trim(), ph = R5.edit === 'phone'; if (!ph) val = R5_nocomma(val);
      if (!ph && !val) { R5.msg = 'Type a name.'; renderStay(); return; }
      R5_write('save_guest_companion_v1', { p_guest_id: pgid, p_companion_id: x.id, p_patch: ph ? { contact_number: val || null } : { name: val }, p_expected_version: x.version != null ? x.version : null, p_reason: 'Who is staying, staff app' }, 'Saved.'); return;
    }
    if (a === 'r5-add') { var n = $('R5S_nn'), nm = R5_nocomma((n && n.value) || ''); if (!nm) { R5.msg = 'Type the full name first.'; renderStay(); return; }
      R5_rpcAdd(pgid, nm); return; }
  }
  function R5_nocomma(t) { return String(t).replace(/,/g, ' ').replace(/\s+/g, ' ').trim(); } // a comma parts two people on the stay's list
  function R5_rpcAdd(gid, nm) {
    if (R5.busy) return; R5.busy = true; R5.msg = ''; R5_redraw();
    R5_rpc('save_guest_companion_v1', { p_guest_id: gid, p_companion_id: null, p_patch: { name: nm }, p_expected_version: null, p_reason: 'Who is staying, staff app' }).then(function (d) { R5.added = !!d && d.ok !== false; R5_done(d, nm + ' added.', 'save_guest_companion_v1'); });
  }
  // One tap on a switch: the screen changes at once and the whole list of names is sent. One write at a time per stay; taps made meanwhile go together in the next one.
  function R5_swTap(k, v, g, w) {
    var S = R5.sw, r = w.rows.filter(function (q) { return q.key === k; })[0]; if (!r || !S) return;
    var on = w.on.filter(function (q) { return q !== r; }), f = CS.R5_first(r.x.name); if (!r.on) on.push(r);
    if (!on.length && !w.rows.some(function (q) { return q.x.id; })) { toast(R5_mgr() ? 'Add who is staying first, then switch ' + f + ' off.' : 'Ask an admin to add who is staying first.'); return; } // the server keeps "nobody" only while it has someone on record
    var comma = w.rows.filter(function (q) { return q.x.name.indexOf(',') >= 0 && (q === r ? !r.on : q.on); })[0]; // the list is sent as names with commas between them
    if (comma) { toast(R5_mgr() ? 'Rename ' + comma.x.name + ' without the comma first.' : 'Ask an admin to take the comma out of ' + comma.x.name + ' first.'); return; }
    S.set[k] = !r.on; S.keep[k] = r.x; if (!S.srv) S.srv = v.people.map(function (x) { return x.name; }); if (S.version == null) S.version = v.version != null ? v.version : g && g.staying && g.staying.version != null ? g.staying.version : null;
    S.want = []; w.rows.forEach(function (q) { if ((q === r ? !r.on : q.on) && !S.want.some(function (n) { return n.toLowerCase() === q.x.name.toLowerCase(); })) S.want.push(q.x.name); });
    S.dirty = true; R5.msg = ''; E_vibe('tap'); renderStay(); R5_swSend(S);
  }
  function R5_swSend(S) {
    if (S.busy || !S.dirty || S.dead) return; var want = S.want; S.dirty = false; S.busy = true;
    if (!want.length && S.srv.length > 1) { want = [S.srv[0]]; S.dirty = true; } // an empty list means "nobody" only when one person was left; with more it would list everyone again
    R5_rpc('set_stay_staying_v1', { p_property: pid(), p_uid: S.uid, p_names: want.join(', '), p_source: R5_mgr() ? 'admin' : 'staff', p_expected_version: S.version, p_reason: 'Who is staying, staff app', p_idempotency_key: A_stayKey() }).then(function (d) {
      S.busy = false; if (S.dead) return;
      if (d && d.ok !== false) { S.srv = want; if (d.version != null) S.version = Math.max(S.version || 0, d.version); if (S.dirty) { R5_swSend(S); return; } if (S.after) { var go = S.after; S.after = null; go(); } }
      else { S.after = null; S.dirty = false; S.set = {}; S.keep = {}; S.srv = null; S.version = null; E_vibe('error'); toast(d && d.reason === 'not_authorized' ? 'You do not have access to change this.' : !d && R5.off.set_stay_staying_v1 ? 'Available after the next update.' : 'Not saved. Try again.'); R5_redraw(); }
      R5_needPeople(S.uid, true); if (state.payload) loadHome();
    });
  }
  function R5_swSettle(S) { S.set = {}; S.srv = null; S.version = null; } // a fresh read after the last write: the server's list is the truth again
  function R5_swEnd(drop) { if (R5.sw && drop) R5.sw.dead = true; R5.sw = null; } // left the screen: a write still waiting goes out; sign-out drops it (another account must never send it)
  // The options sheet is a modal dialog: focus moves into it when it opens, and back to the person's ⋯ button when it closes (Close, the scrim or Escape).
  function R5_focusIn() { var el = $('v-stay'), f = el && el.querySelector ? el.querySelector('.R5S_sheet input, .R5S_sheet nav .rowi, .R5S_sheet .iconbtn') : null; if (f && typeof f.focus === 'function') { try { f.focus(); } catch (e) { /* focus is a nicety */ } } }
  function R5_focusBack() {
    var m = R5.menuFrom, el = $('v-stay'); R5.menuFrom = null; if (!m || !el || !el.querySelectorAll) return;
    var bt = Array.prototype.filter.call(el.querySelectorAll('[data-act="r5-menu"]'), function (x) { return x.getAttribute('data-k') === m; })[0];
    if (bt && typeof bt.focus === 'function') { try { bt.focus(); } catch (e) { /* focus is a nicety */ } }
  }
  function R5_menuClose() { R5.menu = null; R5.edit = ''; renderStay(); R5_focusBack(); }
  var AD_draw = false; // true only while the admin Today is drawn: the guest cards add their admin rows, the Next card leaves the allergy to the top of Today
  var US_S = { off: false, ageOff: false, timer: 0, entered: false }; // the s140 functions have their own switch: never V7_srv, whose switch also turns off ticks and room ready
  // staff_stay_checked_v1 and set_companion_age_v1 (s140). A missing function turns only this switch off; a refusal comes back as its {ok:false, reason}.
  function US_call(name, args) {
    var off = name === 'set_companion_age_v1' ? 'ageOff' : 'off';
    if (US_S[off] || !sb || typeof sb.rpc !== 'function') return Promise.resolve(null);
    var pr; try { pr = Promise.resolve(sb.rpc(name, args)); } catch (e) { pr = Promise.resolve({ error: e }); }
    return pr.then(function (r) { if (!r || r.error) { if (r && CS.V7_absent(r.error)) US_S[off] = true; return null; } return r.data && typeof r.data === 'object' ? r.data : null; }, function () { return null; });
  }
  function AD_mgr() { return M_mgr(); } // owner and admin change things; finance reads
  function US_now() { var mp = CS.manilaParts(new Date()); return mp.h * 60 + mp.min; }
  function US_view() {
    var p = state.payload; if (!p) return null;
    var cg = p.current_guest && p.current_guest.checkout_date >= p.today && p.current_guest.checkin_date <= p.today ? p.current_guest : null, T = A_houseT(), sk = cg ? CS.V7_stayKey(cg) : '';
    // audit Dec 22: at the check-out time the server stops calling the leaving guest current; the card keeps that stay until the next guest is in, so Check-out, Cleaning and Ready stay on it
    var lv = !cg && (dayStatusOf(p.today) || {}).out; if (lv) { cg = lv; sk = CS.V7_stayKey(lv); }
    if (cg) V7_pull(sk); // the stay's marks (staff_stay_marks_v1, every staff role): ticks, answers, room ready and, from s140, checked in and out
    else if (p.next_guest && p.next_guest.checkin_date === p.today) V7_pull(CS.V7_stayKey(p.next_guest)); // 3.11.20: empty and a guest comes today: the room ready mark
    var room = !!((V7S.room && V7S.room.day === p.today) || state.cleanDone);
    return { sk: sk, cg: cg, us: CS.US_state({ today: p.today, cg: cg, ng: p.next_guest, nowMin: US_now(), outMin: T.outMin, inMin: T.inMin, checked: sk ? V7S.checked[sk] || null : null, came: UN() ? UN().came() : null, unitReady: !!(UN() && UN().ready()), progress: state.progress, room: room, roomAt: V7S.room && V7S.room.day === p.today ? V7S.room.at : '', can: AD_mgr(), short: R6_OFF }) };
  }
  var US_ICON = { in: 'user', out: 'logout', clean: 'sparkles', ready: 'check' };
  function US_card() {
    var v = US_view(); if (!v) return '';
    var us = v.us, can = AD_mgr() && state.errorKind !== 'network', off = state.errorKind === 'network' && state.payload;
    var stops = us.stops.map(function (s) {
      var cls = 'US_st US_' + s.state + (s.hand ? ' US_hand' : ''), set = can && s.settable && (s.state !== 'done' || s.hand || (s.settable === 'ready' && !!V7S.room)) && (s.settable !== 'ready' || (!state.cleanDone && (V7S.roomOk || !!V7S.room))) && (s.settable === 'ready' || !US_S.off); // a stop the clock or the checklist set is not undone here
      var cd = s.state === 'cur' && s.key !== 'ready' && us.kind !== 'vacant' && us.target != null ? ' US_cd" data-us-t="' + us.target : '';
      var inner = '<span class="US_dot">' + ICON(s.state === 'done' ? 'check' : US_ICON[s.key], 's16') + '</span><span class="US_l">' + esc(s.label) + '</span><span class="US_s num' + cd + '">' + esc(s.sub || '') + '</span>';
      return '<li class="' + cls + '">' + (set ? '<button class="US_sb" type="button" data-act="us-set" data-k="' + s.settable + '" aria-label="' + esc(s.label + (s.sub ? ', ' + s.sub : '') + (s.state === 'done' ? ', tap to undo' : ', tap to set by hand')) + '">' + inner + '</button>' : '<span class="US_sb">' + inner + '</span>') + '</li>';
    }).join('');
    var bar = us.stops.length ? '<div class="US_bar"><div class="US_track" aria-hidden="true"><i class="US_fill" style="--us:' + us.pct / 100 + '"><i class="US_shine"></i></i></div><ol class="US_stops" aria-label="Unit status steps">' + stops + '</ol></div>' : '';
    var line = us.line ? '<p class="US_line num' + (us.kind === 'vacant' && us.target != null ? ' US_cdl' : '') + '">' + esc(us.line) + (us.kind === 'vacant' && us.target != null ? ' · <span class="US_cd" data-us-t="' + us.target + '">' + esc(CS.US_left(us.target - US_now())) + '</span>' : '') + '</p>' : '';
    if (us.target != null && (us.kind === 'vacant' || us.stops.some(function (s) { return s.state === 'cur'; }))) US_tickLater(); // only while a countdown is on the card
    var rp = null; // 3.10.0 (board R6MTodayAdmin): the report link left Unit status; Reports is one row under House
    var rpl = rp ? '<a class="US_rep" href="#reports/' + esc(encodeURIComponent(rp.id)) + '">' + ICON('clip', 's16') + '<span>' + esc('Cleaning report \u00b7 ' + CS.R5_repBy(rp)) + '</span>' + ICON('chev', 's16') + '</a>' : '';
    return '<section class="card glass A_card F_span US_card" id="US_card" aria-label="Unit status"><div class="US_head"><h2 class="US_t">Unit status</h2><span class="US_chip US_chip-' + us.tone + '">' + esc(us.chip.replace('12:00 noon', '12:00 NN')) + '</span></div>' + line + bar + rpl +
      (off ? '<p class="US_off" role="status">' + ICON('wifioff', 's16') + '<span>' + esc('You\u2019re offline. Showing data from ' + (state.loadedAt ? CS.H_clock12(new Date(state.loadedAt).toISOString()) : 'the last update') + '. Quick edits wait until you\u2019re back online.') + '</span></p>' : '') +
      (us.stops.length && !R6_OFF ? '<details class="US_how"><summary>' + ICON('chevdown', 's16') + 'How this works</summary><p class="help">' + esc('Moves by itself when ' + S7_who('staff') + ' starts and when the room-ready report is sent; check-out follows the clock and the stay\u2019s own time.' + (AD_mgr() ? ' Tap Check-out, Guest in or Ready to set it by hand; Undo puts it back.' : '')) + '</p></details>' : '') + '</section>';
  }
  // The countdown on the current stop: only the text of .US_cd changes, once a minute, never a redraw (a minute timer, so it never holds a test run open).
  function US_tick() { var now = US_now(), l = document.querySelectorAll ? document.querySelectorAll('.US_cd') : []; Array.prototype.forEach.call(l, function (n) { var t = +n.getAttribute('data-us-t'); if (isFinite(t)) n.textContent = CS.US_left(t - now); }); return l.length || 0; }
  function US_tickLater() { if (US_S.timer) return; US_S.timer = setTimeout(function () { US_S.timer = 0; if (current !== 'home' || state.layout === 'staff' || document.hidden) return; if (US_tick()) US_tickLater(); }, 60000); } // stops when no countdown is left on the page (and on a hidden page; the next draw starts it again)
  // Set by hand (owner and admin): Check-out and Guest in through staff_stay_checked_v1, Ready through the one-tap room ready. Going back from a done stop asks first; the Undo
  // toast puts it back without asking. A failed save goes back and says so.
  var US_LBL = { in: 'Guest in', out: 'Check-out', ready: 'Ready' };
  function US_set(k, undo) {
    var p = state.payload, v = US_view(); if (!p || !v || !AD_mgr() || !US_LBL[k]) return;
    var stop = v.us.stops.filter(function (s) { return s.settable === k; })[0], done = !!(stop && stop.state === 'done');
    if (done && !undo && typeof confirm === 'function' && !confirm('Put ' + US_LBL[k] + ' back? It was set by hand or by the clock.')) return;
    var ok = function () { E_vibe('tap'); if (!undo) toast('Saved. Staff see it now.', { act: 'us-undo', task: k, text: 'Undo', label: 'Undo ' + US_LBL[k], ms: 5000 }); };
    if (k === 'ready') { V7_roomSet(!done).then(function (r) { if (r) ok(); }); return; }
    if (!v.sk) return;
    var key = k === 'in' ? 'in' : 'out', was = V7S.checked[v.sk] || { in: null, out: null }, now = Object.assign({}, was);
    now[key] = done ? null : { at: new Date().toISOString(), by: '' }; V7S.checked[v.sk] = now; renderHome();
    US_call('staff_stay_checked_v1', { p_stay_key: v.sk, p_kind: k === 'in' ? 'checked_in' : 'checked_out', p_on: !done }).then(function (d) {
      if (d && d.ok) { var m = Object.assign({}, V7S.checked[v.sk]); m[key] = d.on ? CS.US_mark({ at: d.at, by: d.by }) : null; V7S.checked[v.sk] = m; if (current === 'home') renderHome(); ok(); return; }
      V7S.checked[v.sk] = was; if (current === 'home') renderHome(); toast(US_S.off ? 'Available after the next update.' : d && d.reason === 'not_authorized' ? 'Only an owner or admin can change this.' : 'Not saved. Try again.');
    });
  }
  // ---- 3.9.3 Pay and expenses (boards R6Pay, R6PayItem, R6PayPaid; owner 22 Dec: "create a tab to easily review staff payments and expenses including those which were
  // previously released"; his pick: it opens from the Today Pay staff tile and More > Money, the tab bar keeps 5 tabs). Owner, admin and finance. Reads staff_pay_admin_list_v1
  // (waiting, not asked yet), staff_pay_history_v1 (paid by month; an older server: the 14 days the list keeps) and expenses_screen_v1 (the month, and To review).
  // A request opens here; its Pay is the pay page's own step (QR, then Mark as paid), opened on that request.
  function PX_fresh() { return { tab: 'all', month: '', list: undefined, hist: {}, exp: {}, review: undefined, off: {}, busy: {}, sub: '', back: '', url: {} }; }
  var PX = PX_fresh();
  function PX_may() { return state.layout === 'admin' && /^(owner|admin|finance)$/.test(role() || ''); }
  function PX_m() { return PX.month || PX_now(); } // the month shown: before Today has loaded, this device's Manila month (3.10.0 run 2: finance saw "Paid in undefined 0")
  function PX_now() { return (state.payload ? state.payload.today : CS.manilaToday()).slice(0, 7); }
  function PX_call(key, name, args, set) {
    if (PX.busy[key] || !sb || typeof sb.rpc !== 'function') return; PX.busy[key] = true;
    Promise.resolve().then(function () { return sb.rpc(name, args); }).then(function (r) {
      if (r && r.error && CS.rpcMissing(r.error)) { PX.off[name] = true; set(null); }
      else if (!r || r.error || !r.data || r.data.ok === false) set('fail');
      else set(r.data);
    }, function () { set('fail'); }).then(function () { PX.busy[key] = false; if (current === 'payex') renderPayex(); });
  }
  function PX_load(force) {
    if (!PX_may()) return;
    if (force) { PX.list = undefined; PX.hist = {}; PX.exp = {}; PX.review = undefined; }
    if (PX.list === undefined) PX_call('list', 'staff_pay_admin_list_v1', {}, function (d) { PX.list = d; });
    if (!state.payload && !PX.month) return; // the months follow the house day (Manila), known once Today has loaded
    var m = PX.month || (PX.month = PX_now()), now = PX_now();
    if (PX.hist[m] === undefined && !PX.off.staff_pay_history_v1) PX_call('hist:' + m, 'staff_pay_history_v1', { p_month: m + '-01' }, function (d) { PX.hist[m] = d; });
    if (PX.exp[m] === undefined && !PX.off.expenses_screen_v1) PX_call('exp:' + m, 'expenses_screen_v1', { p_property_id: pid(), p_month: m + '-01', p_limit: 100 }, function (d) { PX.exp[m] = d; });
    if (PX.review === undefined && !PX.off.expenses_screen_v1) PX_call('review', 'expenses_screen_v1', { p_property_id: pid(), p_month: now + '-01', p_limit: 100, p_filter: 'review' }, function (d) { PX.review = d; });
  }
  function PX_hist(m) { var h = PX.hist[m]; return h && typeof h === 'object' ? h : null; }
  function PX_groups() {
    var m = PX_m(), l = PX.list && typeof PX.list === 'object' ? PX.list : null, e = PX.exp[m] && typeof PX.exp[m] === 'object' ? PX.exp[m].rows : [], rv = PX.review && typeof PX.review === 'object' ? PX.review.rows : [];
    return CS.R6_groups(l, PX_hist(m), e, rv, m);
  }
  function PX_month(d) { var p = PX_m().split('-'), y = +p[0], mo = +p[1] + d; if (mo < 1) { mo = 12; y--; } if (mo > 12) { mo = 1; y++; } var k = y + '-' + ('0' + mo).slice(-2); if (k > PX_now()) return; PX.month = k; PX_load(false); renderPayex(); }
  function PX_mName(m) { return CS.monthTitle ? CS.monthTitle(+m.slice(0, 4), +m.slice(5, 7)) : m; }
  function PX_row(x) {
    var href = x.kind === 'req' ? '#payex/q/' + encodeURIComponent(x.id) : x.kind === 'unreq' ? H_payUrl('admin.html', '?u=' + encodeURIComponent(x.id)) : '#expenses/row/' + (x.day ? x.day.slice(0, 7) : PX.month) + '/' + encodeURIComponent(x.id);
    var sub = x.kind === 'exp' ? (x.review ? [x.by, x.day ? CS.dayLabel(x.day) : ''] : [x.day ? CS.dayLabel(x.day) : '', MN_METHOD[x.method] || '']) : [x.what, x.day ? CS.dayLabel(x.day) : ''];
    var pf = x.lines && x.lines.length ? '<ul class="R6B_for num" aria-label="What it pays">' + x.lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>' : ''; // 3.10.0 (board R6MPayFor)
    return '<a class="rowi R6_row" href="' + esc(href) + '"><span class="lead ' + (x.kind === 'exp' ? 'A_k-adblue' : 'A_k-adgreen') + '">' + ICON(x.kind === 'exp' ? 'note' : 'wallet') + '</span><span class="mid"><span class="t">' + esc(x.who) + '</span>' + pf + '<span class="s num">' + esc(sub.filter(Boolean).join(' \u00b7 ')) + '</span></span>' +
      '<b class="R6_amt num">' + esc(A_peso(x.amount)) + '</b><span class="chev">' + ICON('chev') + '</span></a>';
  }
  function PX_group(title, rows, muted, head) { return rows.length ? '<div class="F_group' + (muted ? ' R6_muted' : '') + '">' + (head || '<div class="A_label">' + esc(title) + '</div>') + '<nav class="card glass list" aria-label="' + esc(title) + '">' + rows.map(PX_row).join('') + '</nav></div>' : ''; }
  function PX_paidHead() {
    var last = PX_m() >= PX_now();
    return '<div class="R6_ph"><div class="A_label">Paid</div><div class="K_nav R6_mnav"><button class="iconbtn" type="button" data-act="px-month" data-d="-1" aria-label="Previous month">' + ICON('back', 's24') + '</button><h2 class="dlg">' + esc(PX_mName(PX_m())) + '</h2>' +
      '<button class="iconbtn R6_next" type="button" data-act="px-month" data-d="1" aria-label="Next month"' + (last ? ' disabled' : '') + '>' + ICON('back', 's24') + '</button></div></div>';
  }
  function renderPayex() {
    var el = $('v-payex'); if (!el) return;
    if (!PX_may()) { el.innerHTML = appbar({ title: 'Pay and expenses', back: '#home' }) + '<div class="screen"><p class="sub">Pay and expenses are for the owner, admin and finance.</p></div>'; return; }
    PX_load(false);
    if (PX.sub) { PX_want = []; el.innerHTML = PX_detail(PX.sub); PX_sign(); return; }
    var head = appbar({ title: 'Pay and expenses', back: PX.back || '#home' }), m = PX_m();
    if (PX.list === undefined) { el.innerHTML = head + '<div class="screen"><div class="stack R6_body"><div class="skel T_sk1"></div><div class="skel T_sk3"></div></div></div>'; return; }
    if (PX.list === 'fail' || PX.list === null) { el.innerHTML = head + '<div class="screen"><div class="stack R6_body"><p class="errbox" role="alert">' + ICON('alert') + '<span>' + (PX.list === null ? 'Pay and expenses show here after the next update.' : 'This could not load.') + ' <button class="btn btn-ghost btn-sm" type="button" data-act="px-retry">Try again</button></span></p></div></div>'; return; }
    var g = PX_groups(), tab = PX.tab, seg = '<div class="LC_seg R6_seg" role="group" aria-label="Show">' + [['waiting', 'Waiting'], ['paid', 'Paid'], ['all', 'All']].map(function (t) { return '<button type="button" data-act="px-tab" data-k="' + t[0] + '" aria-pressed="' + (t[0] === tab) + '">' + t[1] + '</button>'; }).join('') + '</div>';
    var tot = '<div class="card glass R6_tot"><div><span class="cap up">Waiting</span><b class="num R6_tw">' + esc(A_peso(g.waitingTotal)) + '</b></div><div><span class="cap up">' + esc('Paid in ' + PX_mName(m).replace(/\s\d{4}$/, '')) + '</span><b class="num R6_tp">' + esc(A_peso(g.paidTotal)) + '</b></div></div>';
    var waitHtml = PX_group('Waiting', g.waiting) + PX_group('To review', g.review) + PX_group('Not asked', g.notAsked, true);
    var paidLoading = PX.hist[m] === undefined && !PX.off.staff_pay_history_v1 || PX.exp[m] === undefined && !PX.off.expenses_screen_v1;
    var paidHtml = '<div class="F_group">' + PX_paidHead() + (paidLoading ? '<div class="skel T_sk3"></div>' : g.paid.length ? '<nav class="card glass list" aria-label="' + esc('Paid in ' + PX_mName(m)) + '">' + g.paid.map(PX_row).join('') + '</nav>' : '<p class="sub R6_none">' + esc('Nothing paid in ' + PX_mName(m) + '.') + '</p>') + '</div>';
    var body = tab === 'waiting' ? (waitHtml || '<p class="sub R6_none">Nothing waiting.</p>') : tab === 'paid' ? paidHtml : waitHtml + paidHtml;
    el.innerHTML = head + '<div class="screen"><div class="stack R6_body">' + seg + tot + body + '</div></div>';
  }
  function PX_find(id) {
    var all = []; Object.keys(PX.hist).forEach(function (k) { var h = PX_hist(k); if (h) all = all.concat(h.open || [], h.requests || []); });
    if (PX.list && typeof PX.list === 'object') all = all.concat(PX.list.requests || []);
    return all.filter(function (r) { return r && r.id === id; })[0] || null;
  }
  function PX_when(iso) { var d = CS.R6_manilaDay(iso); return d ? CS.dayLabel(d) + ', ' + CS.H_clock12(iso) : ''; }
  function PX_pic(path, cls, label) { var u = PX.url[path]; if (!u) PX_want.push(path); return '<span class="' + cls + '" data-r6pic="' + esc(path) + '">' + (u && u.url ? '<button class="R6_picb" type="button" data-act="px-pic" data-path="' + esc(path) + '" aria-label="' + esc('Open ' + label) + '"><img src="' + esc(u.url) + '" alt="' + esc(label) + '"></button>' : esc(label)) + '</span>'; }
  function PX_detail(sub) {
    var parts = sub.split('/'), id = ''; try { id = decodeURIComponent(parts[1] || ''); } catch (e) { id = ''; }
    var head = appbar({ title: 'Pay request', back: '#payex' }), r = parts[0] === 'q' ? PX_find(id) : null;
    if (!r) {
      var wait = PX.list === undefined || Object.keys(PX.busy).some(function (k) { return PX.busy[k]; });
      return head + '<div class="screen"><div class="stack R6_body">' + (wait ? '<div class="skel T_sk1"></div><div class="skel T_sk3"></div>' : '<p class="sub">This request is not there any more.</p>') + '</div></div>';
    }
    var paid = r.status === 'paid', paying = r.status === 'paying', mine = paying && state.user && r.paying_by_user_id === state.user.id, who = String(r.payee_name || '').trim() || 'Staff';
    var pill = paid ? '<span class="pill p-ok">Paid</span>' : paying ? '<span class="pill p-info">' + esc('Being paid' + (r.paying_by_name ? ' by ' + CS.R5_first(r.paying_by_name) : '')) + '</span>' : '<span class="pill p-warn">Waiting</span>';
    var card = '<section class="card glass A_card R6_qh"><span class="cap up">' + esc(['Sent ' + PX_when(r.created_at), r.ref ? 'Ref ' + r.ref : ''].filter(Boolean).join(' \u00b7 ')) + '</span><h2 class="hd">' + esc(who + ' \u00b7 ') + '<span class="num">' + esc(A_peso(r.total)) + '</span></h2><span>' + pill + '</span></section>';
    var kv = function (k, v, num) { return v ? '<div class="rowi R6_kv"><span class="mid"><span class="s">' + esc(k) + '</span><span class="t' + (num ? ' num' : '') + '">' + esc(v) + '</span></span></div>' : ''; };
    var pay = paid ? '<div class="F_group"><div class="A_label">Payment</div><div class="card glass list">' + kv('Paid by', r.paid_by_name ? String(r.paid_by_name) : '') + kv('When', PX_when(r.paid_at), true) + kv('Reference', r.bank_reference || '', true) +
      (r.proof_path ? '<div class="rowi R6_kv R6_shotrow"><span class="mid"><span class="s">Payment screenshot</span>' + PX_pic(r.proof_path, 'R6_shot', 'Payment screenshot') + '</span></div>' : '') + '</div></div>' : '';
    var lines = CS.R6_lines(r).map(function (l) { return '<div class="rowi R6_line"><span class="mid"><span class="t">' + esc(l.title) + '</span>' + (l.sub ? '<span class="s num">' + esc(l.sub) + '</span>' : '') + (l.receipt ? PX_pic(l.receipt, 'R6_rc', 'Receipt') : '') + '</span><b class="num R6_la">' + esc(A_peso(l.amount)) + '</b></div>'; }).join('');
    var list = '<div class="F_group"><div class="A_label">' + (paid ? 'What it paid' : 'What it pays') + '</div><div class="card glass list">' + lines + '<div class="rowi R6_line R6_total"><span class="mid"><span class="t">Total</span></span><b class="num R6_la">' + esc(A_peso(r.total)) + '</b></div></div></div>';
    var act = paid ? '' : paying && !mine ? '<p class="sub">' + esc((r.paying_by_name ? CS.R5_first(r.paying_by_name) : 'Someone') + ' is paying this now.') + '</p>' : LINKS.pay ? '<a class="btn btn-primary btn-block R6_payb" href="' + esc(H_payUrl('admin.html', '?req=' + encodeURIComponent(r.id))) + '">' + ICON('wallet', 's16') + esc('Pay ' + A_peso(r.total)) + '</a>' : '';
    return head + '<div class="screen"><div class="stack R6_body">' + card + pay + list + act + '</div></div>';
  }
  // the screenshot and receipts are in the private cleaning-photos bucket: one signed link each, five minutes, then drawn in place
  var PX_want = [];
  function PX_sign() {
    var want = PX_want; PX_want = []; if (!sb || !sb.storage || typeof sb.storage.from !== 'function') return;
    want.forEach(function (path) {
      if (!path || PX.url[path]) return; PX.url[path] = { busy: true };
      Promise.resolve().then(function () { return sb.storage.from('cleaning-photos').createSignedUrl(path, 300); }).then(function (r) { var u = r && !r.error && r.data && r.data.signedUrl; PX.url[path] = { url: u || '' }; if (u && current === 'payex') renderPayex(); }, function () { PX.url[path] = { url: '' }; });
    });
  }
  // Needs you (always starts folded, 3.11.25, owner 28 Dec: also with a pay request or a red item; open or shut is kept across redraws in state.nyOpen). The count comes from state, never from the page: pay requests, bookings to confirm,
  // open chats, extra item requests, direct stays not blocked on Airbnb, Needs action rows and system checks. Inside: the same cards as before, unchanged (#slot-inbox too).
  function NY_count() {
    // 3.9.0 (board R5Today): one count rule for the pill, the number and the line: the rows Needs you lists (the board's rows by weight, the reports to review, the heads-up notices).
    // A pay request is not counted: it has its own card above Needs you.
    var o = CS.NY_fromBoard(CS.A_board(E_att()).all), rv = 0; o.report = rv; /* 3.10.0: the reports to review are the Reports row under House */ o.heads = AD_heads(); o.names = AD_needNames().length; o.pay = R6_payQ().length; o.disc = M_mgr() ? (state.discWait || []).length : 0; o.prev = M_mgr() && CS.PRV_sub(state.prRev) ? 1 : 0; // 3.9.3: the pay requests wait inside Needs you, first
    // the item requests (RC_ireqCard) and the system checks (Y_slot) wait inside Needs you too, as in 3.8.6: counted here so the card never hides while they wait
    o.ireq = (o.ireq || 0) + (CS.canSeeGuestContact(role()) ? (RCS.reqs || []).filter(function (r) { return r.status === 'open' && !RCS.drawn[r.id]; }).length : 0);
    o.door = DC_nyRows().length + DC_missRows().length; // door codes (draft): one row per stay; a kept code whose booking dropped off the calendar, one row each
    o.sys = Y_st.phase === 'ok' && Y_st.data && window.Y_System && typeof window.Y_System.needCount === 'function' ? Math.max(0, Math.floor(+window.Y_System.needCount(Y_st.data)) || 0) : 0;
    var l = CS.NY_line(o); return { count: l.count, preview: l.line, items: [] };
  }
  // 3.9.0 (supplies rename; owner 21 Dec): an account registered with no display name. The owner and admin get one tap to the existing rename (dashboard Settings > Staff,
  // tap the name, Save name); staff screens show the team word until then. Names are never typed in this app.
  // 3.9.3 (board R6Today, owner 22 Dec: "why is it always shows add a name for this account?"): the row holds the name field and Save; only the accounts this person may name
  // (an owner any account; an admin their own and the staff accounts, the staff-users rule). One tap saves it (staff-users, update, the name only); the row leaves once the names read again.
  function AD_needNames() { var me = state.user && state.user.id, r = role() || ''; return /^(owner|admin)$/.test(r) && S7.names && Array.isArray(S7.names.needs) ? S7.names.needs.filter(function (x) { return CS.R6_mayName(me, r, x); }) : []; }
  var R6N = { val: {}, err: {}, busy: {} };
  function AD_namesRows() {
    var l = AD_needNames(); if (!l.length) return '';
    return '<div class="card glass list F_span AD_names R6_names" role="group" aria-label="Accounts with no name">' + l.map(function (x) {
      var u = String(x.user_id), v = R6N.val[u] || '', busy = !!R6N.busy[u];
      return '<div class="rowi R6_nrow"><span class="lead A_k-adblue">' + ICON('users') + '</span><span class="mid"><input class="R6_ni" id="r6n-' + esc(u) + '" data-r6uid="' + esc(u) + '" type="text" autocomplete="off" autocapitalize="words" maxlength="40" placeholder="Name this account" aria-label="' + esc('Name for this ' + CS.R6_needGrey(x).toLowerCase()) + '" value="' + esc(v) + '"><span class="s">' + esc(CS.R6_needGrey(x)) + '</span>' +
        (R6N.err[u] ? '<span class="R6_nerr" role="alert">That did not save. Try again.</span>' : '') + '</span><button class="btn btn-primary R6_ns" id="r6s-' + esc(u) + '" type="button" data-act="r6-name" data-uid="' + esc(u) + '"' + (v.trim() && !busy ? '' : ' disabled') + '>Save</button></div>';
    }).join('') + '</div>';
  }
  function R6_saveName(uid) {
    var name = String(R6N.val[uid] || '').trim(); if (!name || R6N.busy[uid] || !sb || !sb.functions || typeof sb.functions.invoke !== 'function') return;
    R6N.busy[uid] = true; R6N.err[uid] = false; if (current === 'home') renderHome();
    var fail = function () { R6N.busy[uid] = false; R6N.err[uid] = true; if (current === 'home') renderHome(); };
    Promise.resolve().then(function () { return sb.functions.invoke('staff-users', { body: { action: 'update', userId: uid, name: name } }); }).then(function (r) {
      if (!r || r.error || !r.data || r.data.ok === false) return fail();
      R6N.busy[uid] = false; delete R6N.val[uid]; E_vibe('tap');
      S7.names = null; S7.nBusy = false; S7_loadNames(); // the names read again: the row leaves and the name shows on every screen
    }, fail);
  }
  function AD_heads() { var v = A_notices(); return v && !state.noticesAbsent && state.payload ? CS.A_heads(v, role(), { gone: B_gone, today: state.payload.today }).length : 0; }
  function R6_payQ() { return LINKS.pay && state.layout === 'admin' && /^(owner|admin|finance)$/.test(role() || '') && Array.isArray(state.payReqs) ? state.payReqs : []; }
  // 3.11.0 (board TodayAfter): the line under Needs you says how many are urgent (a waiting pay request, the red and the amber rows); with none, the kinds in words as before.
  function LC_nyLine(c) { var u = CS.A_board(E_att(), { flat: true }).urgent + R6_payQ().length; return u ? u + (u === 1 ? ' is urgent' : ' are urgent') : c.preview; }
  function NY_card(inner) {
    var c = NY_count();
    return '<details class="card glass A_card F_span NY_card" id="NY_card"' + (c.count ? '' : ' hidden') + (c.count && state.nyOpen ? ' open' : '') + '><summary class="NY_sum"><span class="NY_ic" aria-hidden="true">' + ICON('bell', 's24') + '</span><span class="NY_m"><b>Needs you</b><span id="NY_pre">' + esc(LC_nyLine(c)) + '</span></span>' +
      '<span class="NY_n num" id="NY_n" aria-label="' + esc(CS.plural(c.count, 'thing') + ' waiting') + '">' + c.count + '</span>' + ICON('chevdown', 's16') + '</summary><div class="NY_body">' + inner + '</div></details>';
  }
  // A slot filled after the page is drawn (the system line) changes the count in place: the preview, the number and whether the card shows.
  function NY_put() {
    var d = $('NY_card'); if (!d || !d.setAttribute || !document.querySelector || !document.querySelector('#NY_card')) return;
    var c = NY_count(), n = $('NY_n'), pre = $('NY_pre'); if (n) n.textContent = String(c.count); if (pre) pre.textContent = LC_nyLine(c); if ($('NY_all')) $('NY_all').textContent = String(c.count); d.hidden = !c.count;
    var pl = document.querySelector('.A_hero .E_pill'), h = pl && E_pill(E_att()), t = h && /class="E_lbl">([^<]*)</.exec(h); if (t && pl.querySelector && pl.querySelector('.E_lbl').textContent !== t[1]) pl.outerHTML = h; // the pill says the same number
  }
  // The guest cards keep everything; on the admin Today they add the people with the guest (first name, adult or child), the ID state, contact buttons and Edit info.
  function AD_editLinks(g, isNow) {
    var links = '', rp = R5_repFor(g.uid, isNow), v = R5_pv(g.uid), gid = /^[0-9a-f-]{36}$/i.test(String(g.guest_id || '')) ? g.guest_id : '';
    if (rp) links += R5_repRow(rp, 'Cleaning report'); // 3.9.0 (board R5Today): the report of the clean before this stay
    // 3.9.0: one Who is staying row (the sheet at #stay/<uid>); the guest page stays on Edit info. An older server keeps the 3.8.6 guest-page rows.
    if (g.uid && v) links += row({ icon: 'users', title: 'Who is staying', sub: CS.R5_countLine(v), href: '#stay/' + encodeURIComponent(g.uid) });
    else if (gid) links += row({ icon: 'user', title: 'Guest profile', sub: 'Name, ID photo and notes', href: '#guests/' + gid }) + row({ icon: 'users', title: 'Companions', sub: 'Who comes with the guest, adult or child', href: '#guests/' + gid + '/stay' });
    if (g.uid) links += '<button class="rowi" type="button" data-act="booking-edit" data-uid="' + esc(g.uid) + '"><span class="lead">' + ICON('clock') + '</span><span class="mid"><span class="t">Stay times</span><span class="s">' + (R6_OFF ? 'Check-in and check-out times, late check-out' : 'Check-in, check-out, fees') + '</span></span><span class="chev">' + ICON('chev') + '</span></button>';
    return links;
  }
  // 3.8.3 (board AdminToday): the Now and Next guest cards on the admin Today. One layout for both: chip and Edit info, the face, name, dates, "With ...", the time line, a Details fold
  // (contact, ID, the edit rows, and on Next the Prepare list), the allergy note, "Guest asked for" (Yes/No, the answered ones under "N done"), then Message / Request / Check in or out.
  function AD_ask(g, sk) {
    var rq = CS.V7_requests(g, role()); if (!rq.length) return '';
    V7_pull(sk); var ans = V7_get('cs-ans-' + sk), open = '', done = '', d = 0;
    rq.forEach(function (r) {
      var a = ans[r.key], at = 'data-act="v7-ans" data-stay="' + esc(sk) + '" data-k="' + esc(r.key) + '"';
      if (!a) open += '<div class="AD_ask"><span class="AD_at"><span>' + esc(r.text) + '</span>' + (r.date ? '<span class="s">' + esc('Asked ' + CS.dayShort(r.date)) + '</span>' : '') + '</span><span class="AD_yn"><button class="AD_y" type="button" ' + at + ' data-v="yes">Yes</button><button class="AD_n" type="button" ' + at + ' data-v="no">No</button></span></div>';
      else { d++; done += '<div class="AD_ask AD_dn"><span class="AD_bx" aria-hidden="true">' + ICON('check', 's16') + '</span><span class="AD_at"><span>' + esc(r.text) + '</span><span class="s">' + (a === 'yes' ? 'You said yes.' : 'You said no.') + '</span></span><button class="AD_chg" type="button" ' + at + ' data-v="">Change</button></div>'; }
    });
    return '<p class="AD_gl">Guest asked for</p>' + open + (d ? '<details class="AD_done"><summary>' + ICON('check', 's16') + esc(d + ' done') + '</summary>' + done + '</details>' : '');
  }
  // The first day of a stay: the calendar says from the check-in time that it is their stay, not that they came. '' on the later days.
  function A_cameIn(g) { var U = UN(), k = V7S.checked[CS.V7_stayKey(g)], m = k && CS.US_mark(k.in); return m ? M_mgr() ? CS.H_clock12(m.at) : 'in' : U ? U.came() : null; } // the time, 'in' (the cleaner gets no time), 0 = not yet, null = not known
  // 3.11.30 (owner, 29 Dec): a guest who is in before the check-in time is the guest in the house at once. The server moves the stay only at that time; until then the arriving stay stands in as current_guest, and goes back when the check-in is undone.
  function A_earlyIn() {
    var p = state.payload; if (!p) return; if (p.early_in) { p.next_guest = p.early_in; p.current_guest = null; p.early_in = null; }
    var g = p.next_guest; if (!p.current_guest && g && g.checkin_date === p.today && A_cameIn(g)) { p.early_in = p.current_guest = g; p.next_guest = null; }
  }
  function A_isIn(g) { var p = state.payload; return !!(g && p && g.checkin_date && (g.checkin_date < p.today || (g.checkin_date === p.today && A_cameIn(g)))); } // plum on every card: a guest is inside
  function A_dayOne(g) { var p = state.payload; if (!g || !p || g.checkin_date !== p.today) return ''; var c = A_cameIn(g); return c === null ? 'Today\u2019s guest' : c === 'in' ? 'Checked in' : c ? 'Checked in ' + c : 'Arrives today'; }
  // 3.11.21: owner and admin, on the arriving guest's card only: not marked ready and under two hours to check-in
  function AD_roomLate(g, today) {
    if (g.checkin_date !== today || !CS.canSeeGuestContact(role()) || V7_unitReady(g) || A_cameIn(g)) return '';
    var inM = CS.V7_min(g.checkin_time); if (inM === null) inM = A_houseT().inMin;
    if (inM - S7_nowMin() >= 120) return '';
    var sk = CS.V7_stayKey(g); V7_pull(sk); if (!V7S.roomOk || !V7S.ok[sk]) return ''; // no marks, or a read that failed: nothing is known, so nothing is claimed
    var who = S7_capWho('staff');
    return '<p class="AD_rl" role="status">' + ICON('clock', 's16') + '<span>' + esc('Room not marked ready yet. ' + who + ' marks it on Today.') + '</span></p>' +
      tgA(LINKS.tgOps, ICON('chat', 's16') + '<span>' + esc('Message ' + who) + '</span>', 'btn btn-ghost btn-block AD_rlm');
  }
  // ---- 3.11.21: the guest photo sheet (owner and admin). The circle is a crop of the ID photo, so add, replace, rotate and remove act on the ID photo (staff-guest-details). ----
  function PH_gid(g) { var v = g && R5_pv(H_stayUid(g)), id = (v && v.guestId) || (g && g.guest_id); return /^[0-9a-f-]{36}$/i.test(String(id || '')) ? id : ''; }
  function PH_link(g) {
    var uid = g ? H_stayUid(g) : ''; if (!R5_mgr() || !uid || !PH_gid(g)) return '';
    var has = !!(R5_facePath(uid, null) || g.id_photo_path);
    return '<button class="S7_link PH_edit" type="button" data-act="ph-open" data-stay="' + esc(uid) + '" aria-label="' + esc((has ? 'Edit' : 'Add') + ' the photo of ' + S7_first(g)) + '">' + (has ? 'Edit' : 'Add photo') + '</button>';
  }
  function PH_face(g, px) { var link = PH_link(g); return link ? '<span class="PH_col">' + V7_face(g, px) + link + '</span>' : V7_face(g, px); }
  function PH_people(g) { // the lead first; a stay the server said nothing about has the one name on the booking
    var v = R5_pv(H_stayUid(g)); return v && v.people.length ? v.people : [{ id: null, name: g.guest_name || 'Guest', booker: true }];
  }
  function PH_open(uid) {
    var g = R5_stayGuest(uid); if (!g || !R5_mgr() || !PH_gid(g)) return;
    openSheet('photo', 'ph-open'); var S = state.sheet; S.uid = uid; S.gid = PH_gid(g); S.who = 0; S.comps = null; drawSheet(); PH_read(S);
    H_loadModule('guests').catch(function () {});
  }
  function PH_read(S) {
    var done = function (l) { if (state.sheet !== S) return; S.comps = l; S.busy = false; drawSheet(); };
    Promise.resolve().then(function () { return sb.rpc('list_guest_companions_v1', { p_guest_id: S.gid }); }).then(function (r) {
      if (r && r.error && !CS.rpcMissing(r.error)) throw r.error; S.failed = false; done((r && Array.isArray(r.data) ? r.data : []).map(function (x) { return { id: x.id, name: x.name, path: x.id_photo_path || null }; }));
    }).catch(function () { if (state.sheet === S) { S.failed = true; S.err = 'That did not load. Check your signal.'; } done([]); });
  }
  function PH_who(S) { // the person on the sheet, with the ID photo on record
    var g = R5_stayGuest(S.uid); if (!g) return null; var x = PH_people(g)[S.who] || PH_people(g)[0];
    var same = function (a, b) { return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase(); };
    var c = (S.comps || []).filter(function (y) { return x.id ? y.id === x.id : same(y.name, x.name); })[0] || null;
    return { g: g, x: x, c: c, own: !!x.booker || same(x.name, g.guest_name), path: c && c.path || '', face: R5_facePath(S.uid, x.booker ? null : x.id) || (S.who === 0 ? R5_facePath(S.uid, null) : null) };
  }
  function PH_sheet(S) {
    var w = PH_who(S); if (!w) return '<h2 class="ttl" id="cs-h" tabindex="-1">Photo</h2>';
    var first = CS.R5_first(w.x.name), people = PH_people(w.g);
    var tabs = people.length > 1 ? '<div class="PH_tabs" role="group" aria-label="Whose photo">' + people.map(function (p, i) { return '<button class="btn btn-ghost" type="button" data-act="ph-who" data-i="' + i + '" aria-pressed="' + (i === S.who) + '">' + esc(CS.R5_first(p.name)) + '</button>'; }).join('') + '</div>' : '';
    var head = '<div class="PH_head">' + (S.comps === null ? '<span class="skel PH_skel" aria-hidden="true"></span>' : R5_face(w.face, w.x.name, 96)) + '<div><h2 class="ttl" id="cs-h" tabindex="-1">' + esc('Photo of ' + first) + '</h2><p class="sub">The circle shows the face from the ID photo.</p></div></div>';
    if (S.comps === null) return tabs + head;
    if (S.failed) return tabs + head + '<button class="btn btn-secondary btn-block" type="button" data-act="ph-retry">Try again</button>';
    var file = function (label) { return '<label class="btn btn-secondary btn-block' + (S.busy ? ' is-busy' : '') + '">' + ICON('camera', 's16') + '<span>' + esc(S.busy ? 'Saving\u2026' : label) + '</span><input class="sr" id="ph-file" type="file" accept="image/jpeg,image/png,image/webp"' + (S.busy ? ' disabled' : '') + '></label>'; };
    if (!w.path) return tabs + head + file('Add ID photo');
    return tabs + head + (w.face ? '' : '<p class="help">ID on file. The face shows in about 10 minutes.</p>') + '<div class="PH_acts">' + file('Replace ID photo') +
      '<button class="btn btn-secondary btn-block" type="button" data-act="ph-rot"' + (S.busy ? ' disabled' : '') + '>' + ICON('refresh', 's16') + '<span>Rotate photo</span></button>' +
      '<button class="btn btn-ghost btn-block PH_rm" type="button" data-act="ph-remove"' + (S.busy ? ' disabled' : '') + '>' + ICON('x', 's16') + '<span>Remove ID photo</span></button></div>' +
      '<p class="help">Remove takes away the ID photo and the face. You can undo for 10 seconds.</p>';
  }
  function PH_call(body) {
    return Promise.resolve().then(function () { return sb.functions.invoke('staff-guest-details', { body: body }); }).then(function (r) {
      var d = r && r.data, sv = d && d.saved; if (r && r.error) return false;
      return !sv || sv.some(function (x) { return x && x.ok; });
    }, function () { return false; });
  }
  function PH_changed(uid) { // read the faces and the stay again; the crop of a new photo follows from the server job
    delete R5.faces[uid]; R5.fKey = ''; R5_needFaces([uid]); R5_needPeople(uid, true); loadHome({ again: true });
  }
  function PH_done(S, ok, say) {
    if (ok) PH_changed(S.uid);
    if (state.sheet !== S) { if (!ok) toast('That did not save. Try again.'); return; }
    if (!ok) { S.busy = false; S.err = 'That did not save. Try again.'; drawSheet(); return; }
    toast(say); PH_read(S);
  }
  function PH_file(file) {
    var S = state.sheet, w = S && S.kind === 'photo' && PH_who(S); if (!w || S.busy) return;
    if (DEMO) { toast('Demo only. No ID photos are stored.'); return; }
    CS.settlePhoto(w.path ? { companion_id: w.c.id } : { guest_id: S.gid, uid: S.uid, target: w.c ? { companion_id: w.c.id } : w.own ? 'own' : { name: w.x.name } }); // at the pick, before the picture is made ready
    S.busy = true; S.err = ''; drawSheet();
    H_loadModule('guests').then(function () { return window.G_Guests.shrink(file); }).then(function (im) {
      var b = { guest_id: S.gid, image: { base64: im.base64, mime: im.mime }, reason: 'ID photo changed in the Staff app' };
      if (w.path) { b.action = 'replace_id'; b.companion_id = w.c.id; } else { b.action = 'add_id'; b.target = w.c ? { companion_id: w.c.id } : w.own ? 'own' : { name: w.x.name }; }
      return PH_call(b);
    }).then(function (ok) { PH_done(S, ok, 'ID photo saved'); }, function () { PH_done(S, false); });
  }
  function PH_rotate() {
    var S = state.sheet, w = S && S.kind === 'photo' && PH_who(S); if (!w || !w.path || S.busy) return;
    if (DEMO) { toast('Demo only. No ID photos are stored.'); return; }
    S.busy = true; S.err = ''; drawSheet();
    CS.settlePhoto({ path: w.path });
    var paths = [w.path].concat(w.face ? [w.face] : []);
    Promise.resolve().then(function () { return sb.rpc('staff_photo_rotation_v1', { p_paths: [w.path] }); }).then(function (r) {
      var was = r && Array.isArray(r.data) && r.data[0] ? Number(r.data[0].rotation) || 0 : 0;
      return sb.rpc('set_guest_photo_rotation_v1', { p_path: paths[0], p_rotation: (was + 90) % 360 });
    }).then(function (r) { PH_done(S, !!r && !r.error, 'Photo turned'); }, function () { PH_done(S, false); });
  }
  // Remove is one tap. Nothing is sent for 10 seconds, so Undo has nothing to put back.
  function PH_remove() {
    var S = state.sheet, w = S && S.kind === 'photo' && PH_who(S); if (!w || !w.path || S.busy) return;
    var uid = S.uid, me = state.user && state.user.id, who = { gid: S.gid, cid: w.c.id, uid: uid, own: w.own, name: w.x.name, path: w.path };
    var body = { action: 'remove_id', guest_id: S.gid, companion_id: w.c.id, reason: 'ID photo changed in the Staff app' };
    closeSheet();
    CS.holdRemove(who, function () {
      if (DEMO) return;
      sb.auth.getSession().then(function (r) { // never under another account (signed out or switched in another tab)
        var u = r && r.data && r.data.session && r.data.session.user;
        if (!u || u.id !== me) { toast('The ID photo was not removed.'); return; }
        PH_call(body).then(function (ok) { if (ok) PH_changed(uid); else toast('That did not save. Try again.'); });
      }, function () { toast('The ID photo was not removed.'); });
    }, 10000, setTimeout, clearTimeout, function (by) { if (!by || by.action !== 'remove_id') toast('The photo remove was cancelled.'); }); // another remove of this photo is being sent
    toast('ID photo removed.', { act: 'ph-undo', text: 'Undo', label: 'Undo the remove', ms: 10000 });
  }
  function PH_undo() { if (CS.heldDrop()) toast('ID photo kept.'); }
  function PH_signOut(msg) { if (!CS.heldDrop()) return msg; toast('The ID photo was not removed.'); return (msg ? msg + ' ' : '') + 'The ID photo was not removed. Sign in and remove it again.'; }
  // ---- 3.11.21: the Door code tab of Bookings (owner and admin). One row per confirmed stay; a tap opens the stay's own Door code card. ----
  var DR = { host: null };
  function DR_stays() {
    var p = state.payload, t = p.today, cg = p.current_guest, T = A_houseT();
    return CS.S7_doorRows(staysOf().map(function (s) {
      var uid = H_stayUid(s), g = cg && H_stayUid(cg) === uid ? cg : s, today = s.checkout_date === t, outM = null; // the guest in the house carries an approved late check-out
      if (today) { V7_pull(CS.V7_stayKey(g)); outM = CS.V7_min(g.checkout_time); if (outM === null) outM = T.outMin; }
      return { uid: uid, checkin: s.checkin_date, checkout: s.checkout_date, outM: outM, out: !!V7_leftAt(g), stay: s };
    }), t, S7_nowMin()).list;
  }
  function DR_stay(uid) { var s = state.payload && staysOf().filter(function (x) { return H_stayUid(x) === uid; })[0]; return s ? Object.assign({}, s, { uid: uid }) : null; }
  function DR_when(r) { var t = state.payload.today; return r.checkin <= t ? 'Staying now \u00b7 to ' + CS.dayLabel(r.checkout) : CS.dayLabel(r.checkin) + ' to ' + CS.dayLabel(r.checkout); }
  function DR_state(d, v) { // the plan's three words; a warning the server raised keeps its own words
    if (!d.code) return d.required !== false ? { word: 'Needs code', tone: 'need', ic: 'alert' } : v;
    if (v.tone === 'ok') return { word: 'On the lock', tone: 'ok', ic: 'check' };
    return v.tone === 'bad' || d.missing_since || (d.checkout && !d.checkout.kept_at) ? v : { word: 'Not confirmed on the lock', tone: v.tone, ic: v.ic };
  }
  function DR_html() {
    var head = '<div class="DR_root">', end = '<a class="btn btn-ghost btn-block DR_house" href="#doorcode/lock-codes">' + ICON('lock', 's16') + 'House codes</a></div>';
    var skel = head + '<div class="skel DR_skel"></div><div class="skel DR_skel"></div><div class="skel DR_skel"></div></div>';
    var D = DC(); if (!state.payload || !D) return skel;
    var rows = DR_stays(); if (!rows.length) return head + '<p class="help">No confirmed guests in the next 30 days.</p>' + end;
    var wait = false, off = false, bad = 0;
    rows.forEach(function (r) {
      D.stay(r.uid, DC_stay(DR_stay(r.uid))); r.view = D.guest(r.uid); var x = D.lib.get(r.uid) || {};
      if (x.off || x.absent) off = true; else if (r.view && x.d) { r.d = x.d; r.needs = !x.d.code && x.d.required !== false; } else if (x.err) bad++; else wait = true;
    });
    if (off) return head + '<p class="help">Door codes are switched off.</p>' + end;
    if (wait) return skel;
    if (bad === rows.length) return head + '<p class="note warn" role="alert">' + ICON('alert', 's16') + '<span>Could not load the door codes.</span></p><button class="btn btn-secondary btn-block" type="button" data-act="dr-retry">Try again</button></div>';
    var s = CS.S7_doorRows(rows, state.payload.today); R5_needFaces(s.list.map(function (r) { return r.uid; }));
    var line = s.needs ? '<p class="DR_need" role="status">' + ICON('alert', 's16') + '<span>' + esc(CS.plural(s.needs, 'confirmed guest') + (s.needs === 1 ? ' has' : ' have') + ' no door code') + '</span></p>' : '';
    return head + line + '<div class="card glass DR_list">' + s.list.map(function (r) {
      var name = r.stay.guest_name || 'Guest', st = r.d ? DR_state(r.d, r.view) : { word: 'Could not load', tone: 'todo', ic: 'info' };
      return '<button class="DR_row" type="button" data-act="dr-open" data-stay="' + esc(r.uid) + '">' + R5_face(R5_facePath(r.uid, null), name, 56) +
        '<span class="DR_m"><b>' + esc(CS.R5_first(name)) + '</b><span class="num">' + esc(DR_when(r)) + '</span><span class="DR_state DR_' + st.tone + '">' + ICON(st.ic, 's16') + '<span>' + esc(st.word) + '</span></span></span>' +
        (r.d && r.d.code ? '<span class="DR_pill num">' + esc(r.d.code) + '</span>' : '') + ICON('chev', 's16') + '</button>';
    }).join('') + '</div>' + end;
  }
  function DR_paint() { if (DR.host && DR.host.isConnected !== false) DR.host.innerHTML = DR_html(); }
  window.N_DOORS = {
    mount: function (host) { DR.host = host; DR_paint(); if (!state.payload) loadHome({ again: true }).then(DR_paint); },
    unmount: function () { DR.host = null; }
  };
  function DR_open(uid) { if (!R5_mgr() || !DR_stay(uid)) return; openSheet('door', 'dr-open'); state.sheet.uid = uid; drawSheet(); }
  function DR_sheet(S) {
    var st = DR_stay(S.uid), D = DC(); if (!st || !D) return '<h2 class="ttl" id="cs-h" tabindex="-1">Door code</h2>';
    var name = st.guest_name || 'Guest', card = D.day(S.uid, DC_stay(st)), d = (D.lib.get(S.uid) || {}).d;
    var valid = d && d.valid_from && d.valid_to ? ' The lock shows: ' + D.lib.atShort(d.valid_from) + ' to ' + D.lib.atShort(d.valid_to) + '.' : '';
    return '<div class="PH_head">' + R5_face(R5_facePath(S.uid, null), name, 68) + '<div><h2 class="ttl" id="cs-h" tabindex="-1">' + esc(CS.R5_first(name) + '\u2019s door code') + '</h2><p class="sub">' + esc(DR_when({ checkin: st.checkin_date, checkout: st.checkout_date })) + '</p></div></div>' +
      (card || '<p class="help">Door codes are switched off.</p>') +
      '<h3 class="LC_lbl">Valid</h3><p class="help">' + esc('Times are set in the TTLock app.' + valid) + '</p><p class="help">A guest code always has an end. For a permanent code, use <a class="S7_link DR_link" href="#doorcode/lock-codes">House codes</a>.</p>';
  }
  function AD_gcard(g, kind) {
    var p = state.payload, mgr = CS.canSeeGuestContact(role()), isNow = kind === 'now', sk = CS.V7_stayKey(g), ht = A_houseT(), today = p.today, tp = R5_top(mgr ? g : { guest_name: g.guest_name }), pv = tp.v && tp.v.people.length ? tp.v : null, by = pv ? PP_by(pv) : '', w = !pv && mgr && CS.AD_companions(g) ? 'With ' + CS.AD_companions(g) : '', src = CS.sourceLabel(g.source); // 3.11.0: the person in the house on top, who booked in a line of its own
    var gid = /^[0-9a-f-]{36}$/i.test(String(g.guest_id || '')) ? g.guest_id : '';
    var edit = !mgr ? '' : gid ? '<a class="AD_edl" href="#guests/' + gid + '">' + ICON('note', 's16') + 'Edit info</a>' : g.uid && mgr ? '<button class="AD_edl" type="button" data-act="booking-edit" data-uid="' + esc(g.uid) + '">' + ICON('note', 's16') + 'Edit info</button>' : '';
    var when = isNow ? 'Check-out: ' + (CS.fmtTime(g.checkout_time) || ht.outLabel) + ' ' + TC_whenDay(g.checkout_date, today) : 'Arrival: ' + (CS.fmtTime(g.checkin_time) || ht.inLabel) + ' ' + TC_whenDay(g.checkin_date, today);
    var gk = CS.goodToKnow(g, mgr, role()), ct = mgr ? CS.AD_contactBtns(g) : [];
    var det = '<div class="AD_dg"><div><span class="s">Contact</span><b>' + (ct.length ? ct.map(function (c) { return '<a class="lk" href="' + esc(c.href) + '"' + (c.external ? ' target="_blank" rel="noopener"' : '') + '>' + esc(c.label) + '</a>'; }).join(' \u00b7 ') : 'None yet') + '</b></div>' +
      (gk.idKnown ? '<div><span class="s">ID</span><b>' + (gk.id ? 'On file' : 'No ID yet') + '</b></div>' : '') + '</div>';
    var links = mgr ? AD_editLinks(g, isNow) : ''; if (links) det += '<nav class="card glass list" aria-label="Edit info">' + links + '</nav>';
    var rc = isNow ? null : RC_prep(g); if (rc && rc.body) { V7_pull(sk); det += '<p class="AD_gl">' + esc('Prepare \u00b7 ' + (rc.line || '')) + '</p>' + rc.body; }
    var mb = ct.filter(function (c) { return c.kind === 'fb'; })[0], msg = '<a class="AD_qa" href="' + esc(mb ? mb.href : '#inbox') + '"' + (mb ? ' target="_blank" rel="noopener"' : '') + '>' + ICON('chat', 's16') + '<span class="AD_ql">' + esc(pv && pv.bookerOff ? 'Message ' + CS.R5_first(pv.booker.name) : 'Message') + '</span></a>';
    var req = '<button class="AD_qa" type="button" data-act="ireq-open">' + ICON('plus', 's16') + 'Request</button>', last = '';
    if (isNow && g.checkout_date === today && AD_mgr()) last = '<button class="AD_qa" type="button" data-act="us-set" data-k="out">' + ICON('logout', 's16') + 'Check out</button>';
    var ciDone = V7S.checked[sk] && V7S.checked[sk].in;
    if (!isNow && g.checkin_date === today && AD_mgr()) last = ciDone ? '<button class="AD_qa" type="button" disabled>' + ICON('user', 's16') + 'Checked in</button>' : '<button class="AD_qa" type="button" data-act="ad-checkin" data-stay="' + esc(sk) + '">' + ICON('user', 's16') + 'Check in</button>';
    var chipText = isNow ? A_dayOne(g) || 'Now \u00b7 in the house' : 'Next \u00b7 arrives ' + TC_whenDay(g.checkin_date, today);
    var dcg = mgr ? DC_gline(g) : ''; // 3.11.12: the Door code row under the Arrival or Check-out line, outside Details (owner, admin)
    return '<section class="card glass A_card F_span T_card' + TC_tierCls(g) + ' AD_gc AD_' + kind + (isNow && A_isIn(g) ? ' AD_isin' : '') + '" aria-label="' + (isNow ? 'Today in the house' : 'Next arrival') + '"><div class="AD_gh"><span class="AD_chip AD_c-' + kind + '">' + esc(chipText) + '</span>' + edit + '</div>' +
      '<div class="TC_top TC_left">' + PH_face(g, 68) + '<div class="TC_id"><h3 class="AD_nm"><a class="TC_nlink" href="#calendar/' + (isNow ? 'house' : 'next') + '">' + esc(tp.name) + '</a></h3>' + tp.tag + '<p class="AD_ds num">' + esc(A_stayDates(g).replace(/\u00a0/g, ' ') + (src ? ' \u00b7 ' + src : '')) + '</p>' + (w ? '<p class="AD_wi">' + esc(w) + '</p>' : '') + PP_co(pv, g.uid) + '</div></div>' + (by ? PP_box(pv, isNow ? '' : TC_tierTxt(g)) : '') +
      '<p class="AD_when num">' + esc(when) + '</p>' + (isNow ? '' : AD_roomLate(g, today)) + (dcg ? '<div class="G5_grp DC_glg" role="group" aria-label="Door code">' + dcg + '</div>' : '') + (isNow || by ? '' : TC_tierTxt(g)) + FT_cardHtml(g) + // 3.8.3 (owner 19 Dec): no ring or timeline on the admin guest cards (board AdminToday); the Now card never had tier text, the Next card keeps its tier button

      '<details class="AD_det" data-tc="ad-' + kind + '" data-def="0"' + (TC_isOpen('ad-' + kind, false) ? ' open' : '') + '><summary>' + ICON('chevdown', 's16') + 'Details</summary><div class="AD_db">' + det + '</div></details>' + (mgr ? AD_ask(g, sk) : '') +
      '<div class="AD_btns AD_b' + ((mgr ? 1 : 0) + 1 + (last ? 1 : 0)) + '">' + (mgr ? msg : '') + req + last + '</div></section>';
  }
  // The guests of the admin Today: the guest in the house (Now), then the next arrival (Next). With nobody in the house the vacant card leads, as before.
  function AD_guests() {
    var p = state.payload, st = CS.todayCardState(p, p.today), np = CS.nextPrep(p, p.today), cg = st.kind === 'house' ? st.guest : null, ng = np ? np.guest : (st.kind === 'next' || st.kind === 'arriving') ? st.guest : null, out = '';
    var U = UN(); if (U) U.ask();
    if (!st.guest && !ng) return S_sec('Guests') + UN_in(A_vacant('none'), U ? U.act('free') : '') + (U ? U.row() : '');
    if (st.kind === 'next' || st.kind === 'none') out += UN_in(A_vacant(st.kind), U ? U.act('free') : ''); else if (!cg && U) out += UN_in('', U.act('free'));
    if (cg) out += UN_in(AD_gcard(cg, 'now'), U ? U.act(p.early_in ? 'next' : 'now') : ''); // before the check-in time the server offers Undo check-in as "early"
    if (ng) out += UN_in(AD_gcard(ng, 'next'), U ? U.act('next', !!cg) : '');
    return S_sec('Guests') + out + AD_doorAsk() + (U ? U.row() : '');
  }
  // R2: the owner and admin Today has no Room ready card, so the door code question sits under Guests, on check-in day once the room is ready.
  function AD_doorAsk() {
    var D = DC(), n = S7_day().arr; if (!D || !D.ask || !M_mgr() || !n || !V7_unitReady(n)) return '';
    var h = D.ask({ uid: H_stayUid(n), first: S7_first(n) }, { admin: S7.names && S7.names.admin, tell: false });
    return h ? '<section class="card glass A_card F_span" aria-label="Door code">' + h + '</section>' : '';
  }
  var AD_busy = {};
  function AD_checkin(sk) {
    if (!sk || !AD_mgr() || AD_busy[sk]) return; AD_busy[sk] = true; // one write at a time per stay: a second tap while it runs does nothing
    var was = V7S.checked[sk] || { in: null, out: null }, now = Object.assign({}, was); now.in = { at: new Date().toISOString(), by: '' }; V7S.checked[sk] = now; renderHome();
    US_call('staff_stay_checked_v1', { p_stay_key: sk, p_kind: 'checked_in', p_on: true }).then(function (d) {
      if (d && d.ok) { var m = Object.assign({}, V7S.checked[sk]); m.in = CS.US_mark({ at: d.at, by: d.by }); V7S.checked[sk] = m; if (current === 'home') renderHome(); E_vibe('tap'); toast('Saved. Staff see it now.'); return; }
      V7S.checked[sk] = was; if (current === 'home') renderHome(); toast(US_S.off ? 'Available after the next update.' : d && d.reason === 'not_authorized' ? 'Only an owner or admin can change this.' : 'Not saved. Try again.');
    }).then(function () { AD_busy[sk] = false; }, function () { AD_busy[sk] = false; });
  }
  function AD_guestRows(g) {
    if (!AD_draw || !g || state.layout === 'staff') return '';
    var mgr = CS.canSeeGuestContact(role()), w = mgr ? CS.AD_companions(g) : '', out = '';
    if (w) out += '<p class="AD_with">' + esc('With ' + w) + '</p>';
    if (mgr) {
      var ct = CS.AD_contactBtns(g), ic = { fb: 'chat', call: 'phone', mail: 'send' };
      if (ct.length) out += '<div class="AD_contact" role="group" aria-label="Contact the guest">' + ct.map(function (c) { return '<a class="btn btn-secondary AD_cb" href="' + esc(c.href) + '"' + (c.external ? ' target="_blank" rel="noopener"' : '') + '>' + ICON(ic[c.kind], 's16') + esc(c.label) + '</a>'; }).join('') + '</div>';
      var links = AD_editLinks(g);
      if (links) out += '<details class="AD_edit"><summary>' + ICON('note', 's16') + 'Edit info</summary><nav class="card glass list" aria-label="Edit info">' + links + '</nav></details>';
    }
    return out ? '<div class="AD_gx">' + out + '</div>' : '';
  }
  // House: Bills, Money, Inventory (the supply reminders as a count) and Owed to staff (cleans and expenses not asked for yet; hidden when nothing is owed or the read failed).
  // Four shortcuts (finance: Pay staff and Log money). Everything else is in More.
  function AD_shortcuts() {
    var t = function (href, icon, label, ext, tone) { return '<a class="card glass AD_tile" href="' + esc(href) + '"' + (ext ? ' target="_blank" rel="noopener"' : '') + '><span class="lead AD_l-' + (tone || 'blue') + '">' + ICON(icon) + '</span><span class="t">' + esc(label) + '</span></a>'; };
    var mgr = CS.canSeeGuestContact(role()), money = /^(owner|admin|finance)$/.test(role() || '');
    var h = (mgr ? t('#inbox', 'chat', 'Inbox') + t('#guests', 'users', 'Guests') : '') + (money && LINKS.pay ? t('#payex', 'wallet', 'Pay staff', false, 'green') : '') + (money && state.expenses && state.expenses.can_write ? t('#money', 'cash', 'Log money', false, 'green') : ''); // Log money only where the server says can_write, like the row it replaces
    return h ? S_sec('Shortcuts') + '<nav class="AD_tiles F_span" aria-label="Shortcuts">' + h + '</nav>' : '';
  }
  // Coming up (guest messages, owner and admin): the same card, inside a fold that shows only when the card has something.
  function AD_msgs() { return M_mgr() ? '<details class="card glass A_card F_span AD_msgs" id="AD_msgs" hidden' + (state.adMsgsOpen ? ' open' : '') + '><summary class="NY_sum"><span class="NY_ic AD_mic" aria-hidden="true">' + ICON('chat', 's24') + '</span><span class="NY_m"><b id="AD_mt">Coming up</b><span id="AD_ms">Folded</span></span>' + ICON('chevdown', 's16') + '</summary>' + M_slot() + '</details>' : ''; }
  function AD_adminBody() {
    AD_draw = true; S7_loadNames(); S7_loadContact(); // 3.9.0: the Prepare lanes and the pay card carry the registered names
    var bk = CS.bookingsToConfirmRow(role(), state.bookings, A_hubLink('bookings/inquiries')), v = A_notices(), inbox = v ? v.inbox : null;
    var inboxShown = CS.canSeeGuestContact(role()) && !state.noticesAbsent && (v ? inbox != null : state.noticesLoading);
    var slotInbox = '<div id="slot-inbox"' + (inboxShown ? '' : ' hidden') + (inboxShown && !v ? ' style="min-height:64px"' : '') + '>' + (inboxShown && v ? row({ icon: 'chat', title: 'Inbox', sub: inbox ? inbox + ' open' : 'No open messages', href: '#inbox', count: inbox || '', countLabel: ' open messages' }) : '') + '</div>';
    var guests = AD_guests(); // 3.8.3 (board AdminToday): Guests, then Coming up, then Unit status. Drawn first: it marks the requests it shows, so Needs you counts only the rest
    var board = CS.A_board(E_att()).n || AD_heads() ? B_build().html : ''; // 3.9.0: the reports to review are rows of the same list // the board, with its Heads-up notices and Add a notice, inside Needs you
    // 3.9.0 (board R5Today): the pay request is its own open card above Needs you; inside, the reports to review lead the board's rows. The second Bookings and Inbox rows left (the board has both).
    if (!board) { var xr = DC_row() + RC_ireqCard() + DC_nyHtml() + H_recToday(); if (xr) board = LC_sec('', xr, '', false); } // 3.11.0 (board TodayAfter): B_build draws both inside its list; alone they are the list
    var ny = R6_payBlock() + AD_namesRows() + board + '<div hidden>' + slotInbox + '</div>' + Y_slot() + LC_foot(); // 3.9.3: the empty Inbox row left Needs you (it shows while chats are open)
    var wx = '', enter = US_S.entered ? '' : ' AD_enter'; US_S.entered = true;
    var out = '<div class="A_body AD_body' + (R6_OFF ? ' R6_flat' : '') + enter + '">' + errBanner() + PH_card() + wx + A_utilBar() + S7_alert() + A_payBanner() + NY_card(ny) + guests + AD_msgs() + US_card() + TC_house() + GV_card() + U_todayCard('Unlock') + AD_sys() + AD_pill() + footerLine() + '</div>';
    AD_draw = false; return out;
  }
  // 3.10.0 (board R6MTodayAdmin, T1): one row per booking to confirm, the name and dates opening it on Bookings; Confirm opens its confirm sheet, Review the booking. Finance opens the dashboard's list.
  function AD_bookRows() {
    var l = Array.isArray(state.bookingRows) ? state.bookingRows : []; if (!l.length || !CS.canSeeBookingsToConfirm(role())) return '';
    var mgr = M_mgr(), hub = mgr ? null : A_hubLink('bookings/inquiries');
    return l.map(function (b) {
      var href = mgr ? '#bookings/' + encodeURIComponent(b.id) : hub ? hub.href : '', inner = B_tile('warn', 'calendar') + '<span class="mid"><span class="t">' + esc(b.name) + '</span><span class="s num">' + esc(b.sub) + '</span></span>';
      var btn = mgr && b.btn ? '<a class="btn ' + (b.btn === 'confirm' ? 'btn-primary' : 'btn-secondary') + ' btn-sm AD_bkb" href="' + (b.btn === 'confirm' ? '#bookings/confirm/' : '#bookings/') + esc(encodeURIComponent(b.id)) + '" aria-label="' + esc((b.btn === 'confirm' ? 'Confirm ' : 'Review ') + b.name) + '">' + (b.btn === 'confirm' ? 'Confirm' : 'Review') + '</a>' : '';
      return '<li class="B_row AD_bkrow" data-bkey="bk:' + esc(b.id) + '">' + (href ? '<a class="rowi" href="' + esc(href) + '"' + (hub && hub.external ? ' target="_blank" rel="noopener"' : '') + '>' : '<div class="rowi">') + inner + (href ? '</a>' : '</div>') + btn + '</li>';
    }).join('');
  }
  // The status pill: once the Unit status card scrolls away, one small pill at the top says the current stop; a tap goes back to the card.
  function AD_pill() { var v = state.payload && US_view(); return v ? '<button class="AD_pill" id="AD_pill" type="button" data-act="us-top" hidden>' + esc(v.us.chip.replace('12:00 noon', '12:00 NN')) + '</button>' : ''; }
  var AD_io = null;
  function AD_watch() {
    var c = $('US_card'), pl = $('AD_pill'); if (AD_io) { AD_io.disconnect(); AD_io = null; }
    if (!c || !pl || typeof window.IntersectionObserver !== 'function' || !document.querySelector || !document.querySelector('#US_card')) return;
    AD_io = new window.IntersectionObserver(function (e) { pl.hidden = !!(e[0] && e[0].isIntersecting) || !(e[0] && e[0].boundingClientRect.top < 0); }); AD_io.observe(c);
  }
  function renderHome() {
    A_earlyIn(); RCS.drawn = {}; // Dec 18: requests drawn on the Prepare list this pass (the Extra items card leaves them out)
    var el = $('v-home');
    if (!state.payload) { A_heroPut(el, '<div class="screen" style="min-height:0;padding-top:0"><div class="A_body">' + (state.error ? errBanner() : loadingBlock()) + (CS.isSupplies(role()) ? A_signOutRow() : '') + '</div></div>'); return; }
    var staff = state.layout === 'staff', n = warnCount(), v = A_notices(), wxTop = !!(CS.wxCard(state.payload, v) || {}).soon, wxCard = H_wxToday();
    var body;
    if (staff) {
      // Today, Turnover, the paid notice (under Turnover: Turnover and Slide to start never move when it lands), Notices, then the doors
      var supRole = CS.isSupplies(role()); // s110: no turnover, clean-done card, paid slots, checklist door or cleaning fee for the supplies role
      // 3.7.0: the simpler staff and supplies Today (S7_staffBody); the old order, Turnover, Bills, the tier guide, the guest and Cassy rows and the version line stay with the owner and admin
      body = S7_staffBody();
    } else {
      body = AD_adminBody(); // 3.8.0: the simpler owner, admin and finance Today (round 4); the 3.7.0 admin order is in git history
    }
    var keepSel = B_focusSel();
    var bar = staff ? '' : V7_bar(); // 3.7.0: the To do card carries Start cleaning and Mark the room ready, so no glass bar. v7: the staff Today's glass action bar (room ready); the screen gets room under it
    A_heroPut(el, '<div class="screen' + (bar ? ' V7_hasbar' : '') + '" style="min-height:0;padding-top:0">' + body + bar + '</div>');
    if (!staff && UN()) UN().rowOn(el);
    B_refocus(keepSel); A_loadFaces(el); R5_signFaces(el); M_load(false); Y_load(false); Z_load(false); RC_askMaybe(); WN_maybe(); GV_watch(); if (!staff) AD_watch();
    // 3.8.3: the "You were paid" and "Reports still owed" cards left Today. The owed answer still feeds the meter reminder row (mountOwed quiet: no card), once per sign-in;
    // 3.11.13: its dates (state.owedRows) are rows of the one "not sent yet" card (S_missCard).
    if (!supRole && state.access && state.missFor !== state.access) { state.missFor = state.access; M_loadMissing(); } // missing_report_nudge: staff Today card and admin Needs you
    if (staff && !supRole && state.access && state.owedFor !== state.access && window.C_PaidNotice && window.C_PaidNotice.mountOwed) { state.owedFor = state.access; try { window.C_PaidNotice.mountOwed(document.createElement('div'), { client: sb, demo: DEMO, quiet: true, onMissing: function (l) { var a = Array.isArray(l) ? l : [], k = JSON.stringify(a); if (k === state.meterDueKey) return; state.meterDueKey = k; state.meterDueRaw = a; if (current === 'home' && state.layout) renderHome(); } }).then(function (r) { var o = Array.isArray(r) ? r : []; if (JSON.stringify(o) !== JSON.stringify(state.owedRows || [])) { state.owedRows = o; if (current === 'home' && state.layout) renderHome(); } }).catch(function (e) { try { console.warn('owed rows', e && e.message); } catch (x) {} }); } catch (e) {} }
  }
  // 3.4.70: the guest-messages card on Today (owner and admin). One server call after the page is drawn, never before; the card shows only when something needs staff or is next,
  // and a failed read says it could not load (it never turns into "all fine"). The card itself is drawn by M_lib (M_MSG.todayCardHtml).
  var M_st = { phase: 'idle', rows: null, words: '', at: 0 };
  function M_mgr() { return role() === 'owner' || role() === 'admin'; }
  function M_slot() { return M_mgr() ? '<div id="slot-msgs" class="A_slot M_slot" hidden></div>' : ''; }
  function M_put() { var s = $('slot-msgs'); if (!s) return; var h = window.M_MSG && typeof window.M_MSG.todayCardHtml === 'function' ? window.M_MSG.todayCardHtml(M_st) : ''; s.innerHTML = h; s.hidden = !h; var w = $('AD_msgs'); if (w && document.querySelector && document.querySelector('#AD_msgs')) { w.hidden = !h; AD_msgPut(); } }
  // 3.8.3 (board): "Coming up: N guest messages" and "Folded · next one at HH:MM", from the same read as the card
  function AD_msgPut() {
    var t = $('AD_mt'), l = $('AD_ms'), m = window.M_MSG && typeof window.M_MSG.todayModel === 'function' && M_st.rows ? window.M_MSG.todayModel(M_st.rows) : null; if (!t || !l || !m) return;
    var n = m.needs.length + (m.next ? 1 : 0); t.textContent = 'Coming up: ' + CS.plural(n, 'guest message'); l.textContent = 'Folded' + (m.next && m.next.at ? ' · next one at ' + CS.H_clock12(m.next.at) : '');
  } // 3.8.0: the Coming up fold shows with its card
  function M_load(force) {
    if (!M_mgr() || !state.payload || !$('slot-msgs')) return;
    if (M_st.phase === 'loading') return;
    if (!force && (M_st.phase === 'ok' || M_st.phase === 'fail') && Date.now() - M_st.at < 60000) { M_put(); return; }
    M_st = { phase: 'loading', rows: null, words: '', at: 0 };
    var bad = function () { M_st = { phase: 'fail', rows: null, words: 'Guest messages could not load. Check your connection and try again.', at: Date.now() }; M_put(); };
    H_loadModule('messages').then(function () { if (!window.M_MSG || typeof window.M_MSG.api !== 'function') throw new Error('no lib'); return window.M_MSG.api({ client: sb, demo: DEMO }).upcoming(7); }).then(function (r) {
      M_st = r.ok ? { phase: 'ok', rows: r.rows, words: '', at: Date.now() } : { phase: 'fail', rows: null, words: r.words, at: Date.now() }; M_put();
    }, bad);
  }
  // 3.4.71: the quiet System link on Today (owner and admin only): "System: all OK" or "System: N need a look". One read after the page is drawn, kept 60 s; a failed read says it could not check.
  var Y_st = { phase: 'idle', data: null, at: 0 }; // H_resetModules replaces this object on sign-out and account switch: a read that lands later finds a different object and is dropped
  function Y_slot() { return M_mgr() ? '<div id="slot-sys" class="A_slot Y_slot" hidden></div>' : ''; }
  // 3.8.3 (board): the last line of the admin Today, "All systems OK · checked HH:MM", from the same read as the System link
  function AD_sys() { return M_mgr() ? '<p class="AD_sys F_span" id="AD_sys" hidden></p>' : ''; }
  function AD_sysPut() {
    var e = $('AD_sys'), d = Y_st.phase === 'ok' ? Y_st.data : null; if (!e || !e.setAttribute) return;
    var n = d && window.Y_System && typeof window.Y_System.needCount === 'function' ? window.Y_System.needCount(d) : -1; e.hidden = n < 0; if (n < 0) return;
    e.className = 'AD_sys F_span' + (n ? ' AD_sysw' : ''); e.textContent = (n ? CS.plural(n, 'system check') + ' to look at' : 'All systems OK') + (d.generated_at ? ' \u00b7 checked ' + CS.H_clock12(d.generated_at) : '');
  }
  // 3.11.0 (board TodayAfter): "System: N need a look" is a row like the others. The words and the gate stay with Y_System; "all OK" needs nobody, so it stays on the line at the foot of Today.
  function LC_sysRow(h) {
    var w = typeof window.Y_System.todayLinkText === 'function' ? window.Y_System.todayLinkText(Y_st) : ''; if (!w) return h; if (/all OK$/.test(w)) return '';
    return '<div class="B_row"><a class="rowi Y_look" href="#system"><span class="lead B_t-info LC_tl A_t-lc">' + ICON('checks') + '</span><span class="mid"><span class="t">' + esc(w) + '</span><span class="s">Jobs, payouts and alerts</span></span><span class="chev">' + ICON('chev') + '</span></a></div>';
  }
  function Y_put() { AD_sysPut(); var s = $('slot-sys'); if (!s) return; var h = window.Y_System && window.M_MSG && typeof window.Y_System.todayLinkHtml === 'function' ? window.Y_System.todayLinkHtml(Y_st, role()) : ''; if (h) h = LC_sysRow(h); s.innerHTML = h; s.hidden = !h; NY_put(); } // 3.8.0: the Needs you count follows
  function Y_load(force) {
    if (!M_mgr() || !state.payload || !$('slot-sys')) return;
    if (Y_st.phase === 'loading') return;
    if (!force && (Y_st.phase === 'ok' || Y_st.phase === 'fail' || Y_st.phase === 'denied') && Date.now() - Y_st.at < 60000) { Y_put(); return; }
    var mine = Y_st = { phase: 'loading', data: null, at: 0 };
    var bad = function () { if (Y_st !== mine) return; Y_st = { phase: 'fail', data: null, at: Date.now() }; Y_put(); };
    H_loadModule('system').then(function () { if (typeof window.Y_System.api !== 'function') throw new Error('no lib'); return window.Y_System.api({ client: sb, demo: DEMO }).status(); }).then(function (r) {
      if (Y_st !== mine) return;
      Y_st = r.ok ? { phase: 'ok', data: r.data, at: Date.now() } : { phase: r.denied ? 'denied' : 'fail', data: null, at: Date.now() }; Y_put();
    }, bad);
  }
  // 3.4.71: Ask Cassy inbox cues on Today (cleaner only: the roles that can open #limited). ONE read of staff-inbox-recent after the page is drawn, kept 60 s in memory;
  // NEW and NEEDS YOU come from X_Limited.today (this phone's seen-at map lives there). A failed read changes nothing: the row stays "Your 5 most recent guests".
  var Z_st = { phase: 'idle', rows: null, at: 0 }; // H_resetModules replaces this object on sign-out and account switch: a read that lands later finds a different object and is dropped
  var Z_lastN = 0, Z_pulse = false, Z_prev = null; // Z_prev: the last good rows, kept through a refresh or a failed read so the banner and pill never fall back to neutral (cleared on sign-out)
  function Z_on() { return state.layout === 'staff' && K_invMay('limited'); }
  function Z_slot() { return Z_on() ? '<div id="slot-need" class="A_slot Z_slot" hidden></div>' : ''; }
  function Z_view() { var ok = Z_st.phase === 'ok', T = window.X_Limited && window.X_Limited.today, rows = ok ? Z_st.rows : Z_prev, v = rows && T && typeof T.view === 'function' ? T.view(rows, Date.now()) : null; return v && !ok && !v.urgent.length && !v.n ? null : v; } // not confirmed by a live read (loading or failed): kept rows with an urgent or NEW thread still show; a quiet view is neutral, never a false "No new messages"
  function Z_reduced() { try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } }
  function Z_rowOpts() {
    var v = Z_view(), o = { icon: 'chat', title: 'Inbox', sub: 'Your 5 most recent guests', href: '#limited', id: 'Z_inbox' };
    if (!v) return o;
    o.sub = v.sub;
    if (v.pill) o.pill = true;
    else if (v.isNew) { o.count = v.count; o.countCls = 'AI_n'; o.countLabel = ' messages'; o.cls = 'AI_new' + (Z_pulse && !Z_reduced() ? ' AI_pulse' : ''); }
    return o;
  }
  function Z_bannerHtml(v) {
    if (!v || !v.urgent.length) return '';
    var u = v.urgent[0], more = v.urgent.length - 1;
    return '<section class="card glass A_card AI_need" role="status" aria-label="Needs you"><span class="lead">' + ICON('alert') + '</span><span><b>' + esc(u.name) + ' needs you' + (more ? ' · +' + more + ' more' : '') + '</b><span class="r">' + esc(u.reason) + '</span></span><a class="btn btn-primary" href="#limited/' + encodeURIComponent(u.key) + '">Open</a></section>';
  }
  function Z_put() {
    var v = Z_view(); if (!v) return;
    var s = $('slot-need'); if (s) { var h = Z_bannerHtml(v); s.innerHTML = h; s.hidden = !h; }
    var n = $('Z_inbox');
    if (n) { var o = Z_rowOpts(); n.className = 'rowi' + (o.cls ? ' ' + o.cls : ''); n.innerHTML = rowInner(o); }
    Z_pulse = false;
  }
  function Z_load(force) {
    if (!Z_on() || !state.payload) return;
    if (Z_st.phase === 'loading') { Z_put(); return; }
    if (!force && (Z_st.phase === 'ok' || Z_st.phase === 'fail') && Date.now() - Z_st.at < 60000) { Z_put(); return; }
    var mine = Z_st = { phase: 'loading', rows: null, at: 0 }; Z_put(); // a fresh render during the refresh shows the last good rows, never the neutral row
    var bad = function () { if (Z_st !== mine) return; Z_st = { phase: 'fail', rows: null, at: Date.now() }; Z_put(); };
    H_loadModule('limited').then(function () { if (!window.X_Limited || !window.X_Limited.today) throw new Error('no lib'); return window.X_Limited.today.read({ client: sb, demo: DEMO, live: function () { return Z_st === mine; } }); }).then(function (r) {
      if (Z_st !== mine) return;
      if (!r.ok) { Z_st = { phase: 'fail', rows: null, at: Date.now() }; Z_put(); return; }
      Z_st = { phase: 'ok', rows: r.rows, at: Date.now() }; Z_prev = r.rows;
      var v = Z_view(); if (v) { Z_pulse = v.n > Z_lastN; Z_lastN = v.n; }
      Z_put();
    }, bad);
  }
  // Mirrors the real stack (Today card, Turnover card, two rows) at their heights, so nothing jumps when the answer lands.
  function loadingBlock() { return '<div class="skel T_sk1"></div><div class="skel T_sk2"></div><div class="skel T_sk3"></div><div class="skel T_sk3"></div>'; }

  // ---------------------------------------------------------------- guest card (Guest Calendar Info)
  // s130 notes (spec 4): the level is a text mark (never colour alone) with an aria-label; an addressed note shows a check; a server-joined row (turnover report, VIP) is read-only.
  function N_mark(n) {
    if (n.addressed) return '<span class="N_lv N_lv0" aria-label="Addressed">' + ICON('check', 's16') + '</span>';
    if (n.readOnly) return '<span class="N_lv N_lv0" aria-hidden="true">' + ICON('note', 's16') + '</span>';
    return '<span class="N_lv N_lv' + n.level + '"' + (n.level ? ' role="img" aria-label="Importance ' + n.level + ' of 3"' : ' aria-hidden="true"') + '>' + (n.level ? '!!!'.slice(0, n.level) : '&bull;') + '</span>';
  }
  // s131: the kind chip is neutral or warn tone (red is only the importance mark !!!); an owner or admin can mark a cleaning-report row (importance, kind, Addressed) from here: the words stay the cleaner's.
  function N_tags(n, ed) {
    var from = n.readOnly ? (n.readOnly === 'turnover' ? (ed ? 'from the cleaning report, the words are not changed' : 'from the cleaning report, not editable here') : 'from the guest record, not editable here') : n.turn ? 'from the cleaning report' : '', dt = n.date ? CS.noteDateLabel(n.date) : '';
    var kd = n.suggestion ? '<span class="pill p-brand">Guest suggestion</span>' : n.kind === 'request' ? '<span class="pill p-warn">Request</span>' : n.kind === 'issue' ? '<span class="pill p-warn">Issue</span>' : '';
    var k = n.readOnly === 'turnover' && ed && n.date ? ed[n.date + '|' + CS.turnBody(n.text).toLowerCase()] : undefined;
    var mk = k === undefined ? '' : '<a class="btn btn-ghost btn-sm N_mk" href="#guests/' + esc(ed.gid) + '/notes/t/' + esc(n.date) + '/' + k + '">Set importance or kind</a>';
    return '<span class="N_tags"><span class="help num">' + esc(dt + (dt && from ? ' · ' : '') + from) + '</span>' + kd + mk + (n.addressed ? '<span class="pill p-ok">Addressed' + (n.addressedOn ? ' ' + esc(CS.noteDateLabel(n.addressedOn)) : '') + '</span>' : '') + '</span>';
  }
  function N_item(n, extra, ed) {
    return '<li class="N_it' + (n.level && !n.addressed ? ' N_key' : '') + (n.addressed ? ' N_done' : '') + (extra ? ' N_x' : '') + '">' + N_mark(n) + '<div><p class="N_tx N_clamp">' + esc(n.text) + '</p>' + N_tags(n, ed) + '</div></li>';
  }
  // 3.4.73 fix round 1: the collapsed Next card on Today has no Guests tile, so the Calendar guest card carries the way to the guest page (owner and admin only; same rules as the A_grid tile)
  // v5 (board 1): it is now the Who is staying row of the inset group (G5_rows), same href, same label
  function TC_guestsLink(g, kind) {
    // 3.9.0 (board R5Calendar): one Who is staying row to the sheet at #stay/<uid> ("3 people · ID 0 of 2"), for the owner, admin and the cleaner; an older server keeps the 3.8.6 guest-page row
    if (g.uid && R5_mayEdit()) R5_needPeople(g.uid); var v = g.uid && R5_mayEdit() ? R5_pv(g.uid) : null;
    if (v) { var line = kind === 'house' ? CS.R5_idLine(v) : CS.plural(v.people.length, 'person', 'people');
      return G5_row('#stay/' + encodeURIComponent(g.uid), 'users', 'Who is staying', line, 'Who is staying' + (line ? ', ' + line.replace(/ \u00b7 /g, ', ') : ''), 'TC_gl'); }
    if (!CS.canSeeGuestContact(role()) || !/^[0-9a-f-]{36}$/i.test(String(g.guest_id || ''))) return '';
    var nG = CS.stayGuestCount(g, state.payload && state.payload.today, true), cg = state.payload && state.payload.current_guest; if (!nG || (kind === 'next' && cg && cg.guest_id === g.guest_id)) return ''; // Dec 18: the same count as Today
    return G5_row('#guests/' + g.guest_id + '/stay', 'users', 'Who is staying', CS.plural(nG, 'guest'), CS.plural(nG, 'guest') + ', open the guest page to change the number', 'TC_gl');
  }
  // ---- v5 board 1: the Calendar Now and Next cards end in iOS-style inset groups. Up to four action tiles (Message, Call, Door code, Note), each only where it has a real target,
  // then one inset group: Who is staying, Notes, Open guest card (owner and admin, a guest record). Rows are 48 px with separators and a chevron. The ID photo card below is unchanged
  // (it still loads only from a 5-minute signed URL and opens full size on tap). Prefix G5_.
  function G5_row(href, icon, title, value, label, cls) {
    return '<a class="G5_row' + (cls ? ' ' + cls : '') + '" href="' + esc(href) + '"' + (label ? ' aria-label="' + esc(label) + '"' : '') + '><span class="G5_ic" aria-hidden="true">' + ICON(icon, 's16') + '</span><span class="G5_t">' + esc(title) + '</span>' +
      (value ? '<span class="G5_v num">' + esc(value) + '</span>' : '') + '<span class="G5_chev" aria-hidden="true">' + ICON('chev', 's16') + '</span></a>';
  }
  function G5_tiles(g, notesHref, noDoor) {
    if (!CS.canSeeGuestContact(role())) return '';
    var c = CS.guestContact(g) || {}, r = H_readyOf(g.arrival_ready, g), t = [];
    var tile = function (inner, word) { return inner.replace('>', ' aria-label="' + esc(word) + '">'); };
    if (c.messenger) t.push(ext(c.messenger, ICON('chat', 's24') + '<span>Message</span>', 'G5_tile G5_on'));
    if (c.tel) t.push(tile('<a class="G5_tile" href="' + esc(c.tel) + '">' + ICON('phone', 's24') + '<span>Call</span></a>', 'Call ' + c.phone));
    if (r && r.door_code === false && !noDoor) t.push(DC_v(g) ? tile('<a class="G5_tile" href="#calendar/' + esc(g.checkin_date) + '">' + ICON('lock', 's24') + '<span>Door code</span></a>', 'Door code') : tgA(LINKS.tgOps, ICON('lock', 's24') + '<span>Door code</span>', 'G5_tile')); // door codes (draft): opens the stay's day at the Door code card
    if (notesHref) t.push(tile('<a class="G5_tile" href="' + esc(notesHref) + '">' + ICON('plus', 's24') + '<span>Note</span></a>', 'Add a note'));
    return t.length >= 2 ? '<div class="G5_tiles">' + t.join('') + '</div>' : '';
  }
  function G5_rows(g, kind, nv, notesHref, dcg) {
    var rows = (dcg || '') + TC_guestsLink(g, kind); // 3.10.0 (board R6MCalendar): the Notes row left (the notes show under the name); one Edit row opens the guest page (info, people, booking)
    if (CS.canSeeGuestContact(role()) && /^[0-9a-f-]{36}$/i.test(String(g.guest_id || ''))) rows += G5_row('#guests/' + g.guest_id, 'user', 'Edit');
    return rows ? '<div class="G5_grp" role="group" aria-label="' + esc((kind === 'house' ? A_dayOne(g) || 'Staying now' : 'Next guest') + ', more') + '">' + rows + '</div>' : '';
  }
  function N_moreWord(open, n) { return open ? (n > 1 ? 'Show fewer' : 'Show less') : n > 1 ? 'Show all ' + n + ' notes' : 'Show the whole note'; } // 3.11.3: one long note is not "all 1 notes"
  function guestBlock(g, kind) {
    var label = kind === 'house' ? 'Now' : 'Next'; // Today-Calendar 3.4.73: the same words as Today
    var st = TC_st(kind === 'house' && !/^[TA]/.test(A_dayOne(g)) ? 'now' : 'next', kind === 'house' ? A_dayOne(g) || 'Settled in' : 'Arrives ' + CS.dayLabel(g.checkin_date)); // 3.4.87: coloured text, no pill
    var src = CS.sourceLabel(g.source), earlier = CS.earlierLine(g), tp = R5_top(g), pv5 = tp.v && tp.v.people.length ? tp.v : null, byBox = PP_box(pv5, CS.tierBadge(g) ? TC_tierTxt(g) : ''), withLine = !pv5 && CS.canSeeGuestContact(state.access && state.access.role) ? CS.companionsLine(g) : null; // D-319: owner/admin only, even if the server sent it; 3.11.0: the person in the house on top, who booked in a line of its own
    var nv = CS.notesView(g.notes, true, role()), nEdit = canAddDetails() && /^[0-9a-f-]{36}$/i.test(String(g.guest_id || '')), notesHref = nEdit ? '#guests/' + g.guest_id + '/notes' : '';
    var dcg = DC_gline(g), tiles = G5_tiles(g, '', !!dcg), acts = ''; // 3.11.12: the Door code row leads the rows; the Door code tile, chip and button leave where it shows // 3.10.0 (board R6MCalendar): the Note tile, Edit booking and Add guest details left; Edit (the guest page) holds info, people and booking
    var nOpen = !!(state.notesOpen && state.notesOpen[kind]), ed = null;
    if (nv.total && nEdit) { ed = { gid: g.guest_id }; CS.turnoverRows(g.notes).forEach(function (r) { ed[r.date + '|' + r.body.toLowerCase()] = r.k; }); }
    var under = nv.total ? '<div class="N_card N_under R6B_notes" data-open="' + (nOpen ? 1 : 0) + '"><ul class="N_list">' + nv.all.map(function (n, i) { return N_item(n, i >= CS.NOTE_SHOW, ed); }).join('') + '</ul>' + // 3.10.0: the notes, once, under the name
      (nv.button ? '<button class="btn btn-secondary btn-block N_more" type="button" data-act="notes-toggle" data-key="' + kind + '" data-total="' + nv.total + '" aria-expanded="' + nOpen + '">' + N_moreWord(nOpen, nv.total) + '</button>' : '') +
      (nEdit ? '<a class="btn btn-ghost btn-sm R6B_ednotes" href="#guests/' + esc(g.guest_id) + '/notes">Edit notes</a>' : '') + '</div>' : '';
    var tint = kind === 'house' ? 'G_now' : 'G_nx'; // v5 (board 1): in the house = blue (G_now), arriving = green (G_nx), a full tint with no side stripe, the same colours as the pills
    var info = '<div class="card glass ' + tint + (kind === 'house' && A_isIn(g) ? ' G_isin' : '') + '" id="' + (kind === 'house' ? 'house' : 'next') + '"><div class="row-between"><span class="cap up">' + label + '</span>' + st + '</div>' +
      '<div class="TC_left G_face">' + PH_face(g, 84) + '<div class="T_namerow T_gap">' + (tp.tag ? '<div class="PP_m">' : '') + '<h3 class="ttl' + (byBox ? '' : A_nm(g)) + '">' + esc(tp.name) + '</h3>' + (tp.tag ? tp.tag + '</div>' : '') + '</div></div>' + under + (CS.tierBadge(g) && !byBox ? '<div class="TC_st G_tier">' + TC_tierTxt(g) + '</div>' : '') + A_ownerLine(g, true) + A_perks(g, kind === 'house' ? 'house' : 'arriving') + (R6_OFF ? '' : A_prog(g)) + (CS.notableLine(g) ? '<p class="help T_ask">' + esc(CS.notableLine(g)) + '</p>' : '') + (withLine ? '<p class="sub T_with">' + esc(withLine) + '</p>' : '') + (CS.R5_compLine(pv5) ? PP_co(pv5) : '') + byBox +
      '<div class="row-wrap" style="margin-top:6px">' + (src ? '<span class="pill p-neutral">' + esc(src) + '</span>' : '') + '</div>' +
      '<p class="sub num" style="margin:8px 0 0">' + esc(datesLine(g)) + '</p>' + (earlier && !R6_OFF ? '<p class="help num" style="margin:2px 0 0">' + esc(earlier) + '</p>' : '') + tiles + G5_rows(g, kind, nv, notesHref, dcg) + contactBlock(g, !!tiles) +
      H_readyBlock(g.arrival_ready, g, true, false, false, true, !!dcg) + (acts ? '<div class="G_acts">' + acts + '</div>' : '') +
      '</div>'; // s120: no Open guest button in this release (not in the approved mockup); the Guests tile on Today is the way in
    var notes = ''; // 3.10.0 (board R6MCalendar): the Notes card left; the notes show once, under the name
    // Owner/admin: the empty box opens Add guest details in ID mode (take or choose the guest's own ID photo; D-320.5).
    var addId = canAddDetails() && g.uid ? './guest/?for=id#' + encodeURIComponent(g.uid) : '';
    var others = R5_otherIds(g); // 3.9.4: the companions' ID photos, each under its name
    var idcard = '<div class="card glass"><h3 class="hd">Guest ID</h3><div style="margin-top:10px">' +
      (g.id_photo_path ? '<div class="idphoto" data-idpath="' + esc(g.id_photo_path) + '"><span class="skel T_skid"></span><span class="sr">Loading the photo…</span></div>' + (CS.idOfLine(g) ? '<p class="help T_idof" style="margin:10px 0 0">' + esc(CS.idOfLine(g)) + '</p>' : '') + '<p class="help" style="margin:10px 0 0">Check the face and the name against the guest at the door.</p>'
        : addId ? '<a class="idphoto empty idadd" href="' + esc(addId) + '">' + ICON('camera', 's24') + '<span><b>No ID photo yet.</b><br>Tap to take or choose a photo of the guest’s ID.</span></a>'
        : '<div class="idphoto empty">No ID photo to show for this guest.</div>') +
      others.map(function (x) { return '<p class="cap R5_idn">' + esc(x.name) + '</p><div class="idphoto" data-idpath="' + esc(x.path) + '"><span class="skel T_skid"></span><span class="sr">Loading the photo…</span></div>'; }).join('') +
      (addId ? '<a class="btn btn-ghost btn-sm" href="./guest/?for=companion#' + encodeURIComponent(g.uid) + '" style="margin:8px 0 0 -12px">' + ICON('plus', 's16') + 'Add a companion</a>' +
        '<p class="help" style="margin:2px 0 0">Companions you add show in the admin guest page.</p>' : '') + '</div></div>';
    if (R6_OFF && CS.canSeeGuestContact(role())) { // 3.9.3 set A (board R6WCalendar, the admin board): the Guest ID card is one row with Show (the same full-screen viewer); its two help lines and the companion link leave. Staff keep the photo card (D-302)
      var own = CS.photoOwnerName ? CS.photoOwnerName(g) : '', see = true;
      idcard = '<div class="card glass list R6C_id"><div class="rowi"><span class="lead R6C_th" aria-hidden="true">ID</span><span class="mid"><span class="t">Guest ID</span><span class="s">' + esc(g.id_photo_path ? [own || String(g.guest_name || '').trim(), 'on file'].filter(Boolean).join(' \u00b7 ') : 'No ID photo yet') + '</span></span>' +
        (g.id_photo_path && see ? '<button class="btn btn-secondary btn-sm R6C_show" type="button" data-act="id-full" data-idshow="' + esc(g.id_photo_path) + '" aria-label="Show the ID photo full screen">Show</button>' : !g.id_photo_path && addId ? '<a class="btn btn-secondary btn-sm R6C_show" href="' + esc(addId) + '">Add</a>' : '') + '</div>' +
        others.map(function (x) { return '<div class="rowi"><span class="lead R6C_th" aria-hidden="true">ID</span><span class="mid"><span class="t">' + esc(x.name) + '</span><span class="s">On file</span></span><button class="btn btn-secondary btn-sm R6C_show" type="button" data-act="id-full" data-idshow="' + esc(x.path) + '" aria-label="' + esc('Show the ID photo of ' + x.name + ' full screen') + '">Show</button></div>'; }).join('') + '</div>';
    }
    return info + notes + idcard;
  }

  // Phone, e-mail and Messenger (owner/admin only; the server sends nothing to cleaners, and the guard blocks it if it ever did).
  // Tap the value or Copy to copy it; Call dials; Messenger opens the guest's thread or the Page inbox.
  function contactBlock(g, tiles) { // tiles (3.4.86): the Message and Call tiles are above, so Call and Open in Messenger are not repeated here
    var c = CS.guestContact(g); if (!c) return '';
    var copyBtns = function (label, val) {
      return '<button class="ctval num" type="button" data-act="copy" data-copy="' + esc(val) + '" aria-label="' + esc('Copy ' + label.toLowerCase() + ' ' + val) + '">' + esc(val) + '</button>';
    };
    var html = '<div class="ctbox">';
    if (c.phone) html += '<div class="ctrow"><span class="cap">Phone</span>' + copyBtns('Phone', c.phone) + (c.tel && !tiles ? '<a class="btn btn-ghost btn-sm" href="' + esc(c.tel) + '" aria-label="' + esc('Call ' + c.phone) + '">Call</a>' : '') + '</div>';
    if (c.email) html += '<div class="ctrow"><span class="cap">Email</span>' + copyBtns('Email', c.email) + '</div>';
    if (c.messenger && !tiles) html += '<div class="ctrow">' + ext(c.messenger, ICON('chat', 's16') + 'Open in Messenger', 'btn btn-secondary btn-sm') + '</div>';
    return html === '<div class="ctbox">' ? '' : html + '</div>';
  }
  // A short "Copied" note: visible for 2 s and read out by screen readers (polite). Made once, outside every redrawn view.
  var toastTimer = 0;
  // act = { act, task, text, label }: an inline button (Undo) beside the thumb; the toast then stays 5 s and takes taps.
  function toast(msg, act, sub, ms) {
    var t = $('cs-toast');
    if (!t) { t = document.createElement('div'); t.id = 'cs-toast'; t.className = 'toast'; t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite'); document.body.appendChild(t);
      t.addEventListener('click', function (ev) { if (ev.target && ev.target.closest && ev.target.closest('.E_toastbtn')) return; clearTimeout(toastTimer); t.classList.remove('on'); t.classList.remove('E_hasact'); }); } // F23: a tap on the toast itself dismisses it
    if (act) { t.innerHTML = '<span>' + esc(msg) + (sub ? '<br><span class="help">' + esc(sub) + '</span>' : '') + '</span><button class="btn btn-ghost btn-sm E_toastbtn" type="button" data-act="' + esc(act.act) + '" data-task="' + esc(act.task) + '" aria-label="' + esc(act.label || act.text) + '">' + esc(act.text) + '</button>'; t.classList.add('E_hasact'); }
    else { t.innerHTML = ''; t.textContent = msg; t.classList.remove('E_hasact'); }
    t.classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('on'); t.classList.remove('E_hasact'); t.textContent = ''; }, ms || (act && act.ms ? act.ms : act ? 7000 : 2000));
  }

  // The ID photo comes from the private guest-id-photos bucket through a 5-minute signed URL made with the user's own session
  // (a storage policy lets staff read only the current and next guest's photo). It is fetched with no-store and shown from memory:
  // no download link, no disk cache, gone on reload.
  // s91: the turn an owner/admin saved for a photo (0/90/180/270) comes in one batched staff_photo_rotation_v1 call and wins over the auto guess.
  // It is a number about a file path, held in memory only. A missing function or an error leaves the auto guess in charge.
  function H_rotLoad(paths) {
    var need = paths.filter(function (p) { return state.srot[p] === undefined && !state.rotReq[p]; });
    if (need.length && sb && !DEMO) {
      var gen = state.photoGen, pr;
      try { pr = Promise.resolve(sb.rpc('staff_photo_rotation_v1', { p_paths: need.slice(0, 50) })); } catch (e) { pr = Promise.resolve(null); }
      pr = pr.then(function (r) {
        if (gen !== state.photoGen || !r || r.error || !Array.isArray(r.data)) return;
        r.data.forEach(function (x) { if (x && x.path && x.rotation != null && [0, 90, 180, 270].indexOf(Number(x.rotation)) >= 0) state.srot[x.path] = Number(x.rotation); });
      }).catch(function () { /* not deployed yet: auto guess */ });
      // A weak signal must never hold the photo back: after 2.5 s the auto guess is used, and the paths are forgotten so a later open asks again.
      pr = Promise.race([pr, new Promise(function (res) { setTimeout(function () { need.forEach(function (p) { if (state.rotReq[p] === pr) delete state.rotReq[p]; }); res(); }, 2500); })]);
      need.forEach(function (p) { state.rotReq[p] = pr; });
    }
    var all = paths.map(function (p) { return state.rotReq[p]; }).filter(Boolean);
    return all.length ? Promise.all(all) : null;
  }
  function H_pathOf(url) { var ks = Object.keys(state.photos); for (var i = 0; i < ks.length; i++) if (state.photos[ks[i]].url === url) return ks[i]; return ''; }
  // One signed-URL download per path at a time; shared by the Guest ID card and the Today card face.
  function H_photoReq(path) {
    var gen = state.photoGen;
    return state.photoReq[path] || (state.photoReq[path] = sb.storage.from('guest-id-photos').createSignedUrl(path, 300).then(function (r) {
      if (r.error || !r.data) throw new Error('sign');
      return net(r.data.signedUrl, { cache: 'no-store', referrerPolicy: 'no-referrer' });
    }).then(function (res) { if (!res.ok) throw new Error('fetch'); return res.blob(); }).then(function (blob) {
      if (gen !== state.photoGen) return ''; // signed out while this was downloading: drop it, never store it in the new session
      var old = state.photos[path]; if (old) URL.revokeObjectURL(old.url);
      var url = URL.createObjectURL(blob); state.photos[path] = { url: url, at: Date.now() }; delete state.photoReq[path]; return url;
    }, function (e) { delete state.photoReq[path]; throw e; })); // one request per path at a time
  }
  function loadIdPhotos(root) {
    var boxes = Array.prototype.slice.call(root.querySelectorAll('[data-idpath]')), rp = H_rotLoad(boxes.map(function (b) { return b.getAttribute('data-idpath'); }));
    boxes.forEach(function (box) {
      var path = box.getAttribute('data-idpath'), hit = state.photos[path], g0 = state.photoGen;
      var put = function (url) { if (rp) rp.then(function () { if (g0 === state.photoGen) putPhoto(box, url, path); }); else putPhoto(box, url, path); };
      if (hit && Date.now() - hit.at < 30 * 60000) { put(hit.url); return; } // kept in memory for the session: reopening a card does not sign or download again
      var gen = state.photoGen, req = H_photoReq(path);
      req.then(function (url) { if (url && gen === state.photoGen) put(url); }).catch(function () {
        box.className = 'idphoto empty err'; box.innerHTML = 'The photo could not be loaded. <button class="btn btn-ghost btn-sm" type="button" data-act="refresh">Try again</button>';
      });
    });
  }
  function H_turnBox(box, d) { box.classList.toggle('rot', d % 180 === 90); box.classList.toggle('r180', d === 180); box.style.setProperty('--deg', d + 'deg'); }
  function putPhoto(box, url, path) {
    box.innerHTML = ''; var img = new Image(); img.decoding = 'async'; img.alt = 'Guest ID photo'; img.draggable = false;
    // An ID is a landscape card: one that loads taller than wide with no EXIF turn is shown turned 270 degrees (counter-clockwise; s91, the other way was upside down on a real phone)
    // unless a turn was saved for it. Rotate in the full-screen view fixes the rest.
    if (path && state.rot[url] === undefined && state.srot[path] !== undefined) state.rot[url] = state.srot[path];
    var turn = function () { H_turnBox(box, state.rot[url] || 0); };
    if (state.rot[url] === undefined) img.addEventListener('load', function () { if (state.rot[url] === undefined && img.naturalWidth && img.naturalHeight > img.naturalWidth * 1.05) { state.rot[url] = 270; turn(); } });
    turn(); img.src = url;
    img.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    if (CS.canSeeGuestContact(role())) { var b = document.createElement('button'); b.type = 'button'; b.className = 'H_idbtn'; b.setAttribute('data-act', 'id-full'); b.setAttribute('aria-label', 'Show the ID photo full screen'); b.appendChild(img); box.appendChild(b); } else box.appendChild(img);
  }
  // Full screen: the same in-memory picture, no download, no new request. Close or Esc puts it away; the picture itself zooms (s111).
  function H_idRot(src) { return state.rot[src] || 0; }
  function H_idFull(src) { Z_open(src, { alt: 'Guest ID photo', rotate: true }); }
  // s111: the shared full-screen photo viewer (ID photo, meter check photos, the receipt in the supply review). Pinch and drag on touch, double-tap or
  // double-click 2.5x and back, - / + buttons and keys, Esc closes, max 5x (CS.zoom*). Same rules for every photo: no save link, no drag, no hold menu.
  // Focus goes to Close on open and back to the opener on close; reduced motion drops the zoom animation.
  var Z = { s: 1, x: 0, y: 0, opener: null, pts: {}, pinch: null, drag: null, tap: 0, gal: null };
  function Z_open(src, o) {
    o = o || {}; var ov = $('H_idfull');
    if (!ov) { ov = document.createElement('div'); ov.id = 'H_idfull'; ov.className = 'H_idfull'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); document.body.appendChild(ov); }
    if (ov.getAttribute('data-zb') !== '1') { ov.setAttribute('data-zb', '1'); Z_bind(ov); } // bound once per overlay
    Z.opener = o.opener || (document.activeElement && document.activeElement !== document.body ? document.activeElement : null); Z.s = 1; Z.x = 0; Z.y = 0; Z.pts = {}; Z.pinch = null; Z.drag = null;
    var alt = String(o.alt || 'Photo'); ov.setAttribute('aria-label', alt); Z.gal = o.gal || null;
    if (Z.gal) { // 3.9.3 set A (board R6ReportZoom): a report's photos, one after another: "8 of 24" and the group on top with Close; Previous, - / +, Next below; no Rotate
      ov.innerHTML = '<div class="Z_galtop"><span class="Z_galt"><b class="num" id="Z_galn"></b><span id="Z_galg"></span></span><button class="btn btn-secondary" type="button" data-act="id-full-close">' + ICON('close', 's16') + 'Close</button></div>' +
        '<div class="H_idbox Z_box"><div class="Z_pan"><img alt="' + esc(alt) + '" draggable="false"></div></div><div class="H_idbar Z_galbar"><button class="btn btn-secondary Z_nav" type="button" data-act="z-prev" aria-label="Previous photo">' + ICON('back', 's16') + '</button>' +
        '<span class="Z_galz"><button class="btn btn-secondary Z_b" type="button" data-act="z-out" aria-label="Zoom out">' + ICON('minus', 's16') + '</button><span class="Z_lvl num" aria-live="polite">100%</span><button class="btn btn-secondary Z_b" type="button" data-act="z-in" aria-label="Zoom in">' + ICON('plus', 's16') + '</button></span>' +
        '<button class="btn btn-secondary Z_nav" type="button" data-act="z-next" aria-label="Next photo">' + ICON('chev', 's16') + '</button></div>';
      ov.setAttribute('data-src', src); ov.setAttribute('data-zoom', 'photo'); var gi = ov.querySelector('img'); if (gi) { gi.src = src; gi.className = ''; }
      Z_galSay(); ov.classList.add('on'); Z_apply(false); var gc = ov.querySelector('button[data-act="id-full-close"]'); if (gc && gc.focus) gc.focus(); return;
    }
    ov.innerHTML = '<div class="H_idbox Z_box"><div class="Z_pan"><img alt="' + esc(alt) + '" draggable="false"></div></div><div class="H_idbar"><span class="H_idst" role="status" aria-live="polite"></span>' +
      '<button class="btn btn-secondary Z_b" type="button" data-act="z-out" aria-label="Zoom out">' + ICON('minus', 's16') + '</button><span class="Z_lvl num" aria-live="polite">100%</span><button class="btn btn-secondary Z_b" type="button" data-act="z-in" aria-label="Zoom in">' + ICON('plus', 's16') + '</button>' +
      (o.rotate ? '<button class="btn btn-secondary" type="button" data-act="id-rot">Rotate</button>' : '') + '<button class="btn btn-secondary" type="button" data-act="id-full-close">' + ICON('close', 's16') + 'Close</button></div>';
    ov.setAttribute('data-src', src); ov.setAttribute('data-zoom', o.rotate ? 'id' : 'photo');
    var im = ov.querySelector('img'); if (im) { im.src = src; im.className = o.rotate ? 'r' + H_idRot(src) : ''; }
    ov.classList.add('on'); Z_apply(false); var cb = ov.querySelector('button[data-act="id-full-close"]'); if (cb && cb.focus) cb.focus();
  }
  // The gallery's counter, group and the Previous / Next state; Z_gal(d) moves one photo (swipe, the buttons, the arrow keys) and puts the zoom back to 100%.
  function Z_galSay() {
    var g = Z.gal, ov = $('H_idfull'); if (!g || !ov || !ov.querySelector) return; var x = g.list[g.i] || {};
    var n = ov.querySelector('#Z_galn'), w = ov.querySelector('#Z_galg'); if (n) n.textContent = (g.i + 1) + ' of ' + g.list.length; if (w) w.textContent = x.group || '';
    ov.setAttribute('aria-label', 'Photo ' + (g.i + 1) + ' of ' + g.list.length + (x.group ? ', ' + String(x.group).toLowerCase() : '') + '. Pinch or double tap to zoom');
    var pb = ov.querySelector('[data-act="z-prev"]'), nb = ov.querySelector('[data-act="z-next"]'); if (pb) pb.disabled = g.i <= 0; if (nb) nb.disabled = g.i >= g.list.length - 1;
  }
  function Z_gal(d) {
    var g = Z.gal, ov = $('H_idfull'); if (!g || !Z_isOpen()) return; var j = g.i + d, bad = function (k) { var h = R5.furl['c:' + g.list[k].path]; return !h || !!h.err || !h.url; };
    while (j >= 0 && j < g.list.length && bad(j)) j += d; // a photo that could not load is passed over, never a stop
    if (j < 0 || j >= g.list.length) return;
    var u = R6R_url(g.list[j].path); if (!u) { R6R_again(R5.repSub, function () { if (Z.gal === g && Z_isOpen() && R6R_url(g.list[j].path)) Z_gal(d); }); return; } g.i = j; Z.s = 1; Z.x = 0; Z.y = 0;
    var im = ov.querySelector && ov.querySelector('img'); if (im) im.src = u; ov.setAttribute('data-src', u); Z_galSay(); Z_apply(false);
  }
  // Tab and Shift+Tab stay on the viewer's own buttons while it is open (a disabled zoom button is skipped)
  function Z_trap(ev) {
    var ov = $('H_idfull'), bs = ov && ov.querySelectorAll ? Array.prototype.filter.call(ov.querySelectorAll('button'), function (b) { return !b.disabled; }) : []; if (!bs.length) return;
    var i = bs.indexOf(document.activeElement), to = ev.shiftKey ? (i <= 0 ? bs.length - 1 : -1) : (i < 0 || i === bs.length - 1 ? 0 : -1); if (to < 0) return;
    if (ev.preventDefault) ev.preventDefault(); if (bs[to].focus) bs[to].focus();
  }
  function Z_isOpen() { var ov = $('H_idfull'); return !!(ov && ov.classList && ov.classList.contains('on') && ov.getAttribute('data-src')); }
  function Z_size() { var b = $('H_idfull'), bx = b && b.querySelector && b.querySelector('.Z_box'), r = bx && bx.getBoundingClientRect ? bx.getBoundingClientRect() : null; return r ? { w: r.width, h: r.height, l: r.left, t: r.top } : { w: 0, h: 0, l: 0, t: 0 }; }
  function Z_apply(anim) {
    var ov = $('H_idfull'), pan = ov && ov.querySelector && ov.querySelector('.Z_pan'); if (!pan) return;
    if (pan.classList) pan.classList.toggle('Z_anim', !!anim && !E_reduced());
    pan.style.transform = 'translate(' + Math.round(Z.x) + 'px, ' + Math.round(Z.y) + 'px) scale(' + Math.round(Z.s * 1000) / 1000 + ')';
    var lv = ov.querySelector('.Z_lvl'); if (lv) lv.textContent = Math.round(Z.s * 100) + '%';
    var bo = ov.querySelector('[data-act="z-out"]'), bi = ov.querySelector('[data-act="z-in"]'); if (bo) bo.disabled = Z.s <= 1; if (bi) bi.disabled = Z.s >= CS.ZOOM_MAX;
  }
  function Z_to(s, cx, cy, anim) { var sz = Z_size(), r = CS.zoomAt(Z, s, cx || 0, cy || 0, sz.w, sz.h); Z.s = r.s; Z.x = r.x; Z.y = r.y; Z_apply(anim); }
  function Z_step(dir) { if (Z_isOpen()) Z_to(CS.zoomStep(Z.s, dir), 0, 0, true); }
  function Z_toggleAt(ev) { var sz = Z_size(); Z_to(CS.zoomToggle(Z.s), ev.clientX - sz.l - sz.w / 2, ev.clientY - sz.t - sz.h / 2, true); }
  function Z_bind(ov) {
    ov.addEventListener('contextmenu', function (e) { e.preventDefault(); }); // no hold-to-save menu on any photo
    ov.addEventListener('pointerdown', function (e) {
      if (!e.target || !e.target.closest || !e.target.closest('.Z_box')) return;
      Z.pts[e.pointerId] = { x: e.clientX, y: e.clientY }; var ids = Object.keys(Z.pts);
      if (ids.length === 2) { var a = Z.pts[ids[0]], b = Z.pts[ids[1]], sz = Z_size(); Z.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, s: Z.s, x: Z.x, y: Z.y, cx: (a.x + b.x) / 2 - sz.l - sz.w / 2, cy: (a.y + b.y) / 2 - sz.t - sz.h / 2 }; Z.drag = null; }
      else if (ids.length === 1) Z.drag = { x0: e.clientX, y0: e.clientY, x: Z.x, y: Z.y, moved: false };
      if (e.preventDefault) e.preventDefault();
    });
    ov.addEventListener('pointermove', function (e) {
      if (!Z.pts[e.pointerId]) return; Z.pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      var sz = Z_size(), ids = Object.keys(Z.pts);
      if (Z.pinch && ids.length >= 2) { var a = Z.pts[ids[0]], b = Z.pts[ids[1]], p = Z.pinch, r = CS.zoomAt({ s: p.s, x: p.x, y: p.y }, p.s * (Math.hypot(a.x - b.x, a.y - b.y) / p.d), p.cx, p.cy, sz.w, sz.h); Z.s = r.s; Z.x = r.x; Z.y = r.y; Z_apply(false); return; }
      if (Z.drag) { var dx = e.clientX - Z.drag.x0, dy = e.clientY - Z.drag.y0; if (Math.abs(dx) + Math.abs(dy) > 6) Z.drag.moved = true; if (Z.s > 1) { var q = CS.zoomPan({ s: Z.s, x: Z.drag.x + dx, y: Z.drag.y + dy }, sz.w, sz.h); Z.x = q.x; Z.y = q.y; Z_apply(false); } }
    });
    var up = function (e) {
      var was = Z.drag; delete Z.pts[e.pointerId]; if (Object.keys(Z.pts).length < 2) Z.pinch = null;
      if (Object.keys(Z.pts).length) return; Z.drag = null;
      if (Z.gal && e.type === 'pointerup' && was && was.moved && Z.s <= 1) { var sx = e.clientX - was.x0, sy = e.clientY - was.y0; if (Math.abs(sx) > 50 && Math.abs(sx) > Math.abs(sy)) Z_gal(sx < 0 ? 1 : -1); return; } // 3.9.3: a swipe moves a photo
      if (e.type !== 'pointerup' || !was || was.moved || e.pointerType === 'mouse') return; // a mouse uses dblclick
      var t = e.timeStamp || Date.now(); if (Z.tap && t - Z.tap < 320) { Z.tap = 0; Z.tapDone = t; Z_toggleAt(e); } else Z.tap = t;
    };
    ov.addEventListener('pointerup', up); ov.addEventListener('pointercancel', up);
    ov.addEventListener('dblclick', function (e) { if (!e.target || !e.target.closest || !e.target.closest('.Z_box')) return; var t = e.timeStamp || Date.now(); if (Z.tapDone && t - Z.tapDone < 500) return; Z_toggleAt(e); });
  }
  // Rotate: +90 each tap. Owner/admin also save it (set_guest_photo_rotation_v1) so it sticks for everyone; other roles turn it for this session only.
  function H_idRotate() {
    var ro = $('H_idfull'), rs = ro && ro.getAttribute('data-src'), ri = ro && ro.querySelector('img'); if (!rs || !ri) return;
    var d = state.rot[rs] = (H_idRot(rs) + 90) % 360; ri.className = 'r' + d; Array.prototype.forEach.call(document.querySelectorAll('[data-facepath] img'), function (fi) { if (fi.src === rs) A_faceTurn(fi, d); }); // the Today face follows
    var path0 = H_pathOf(rs); if (path0 && document.querySelectorAll) Array.prototype.forEach.call(document.querySelectorAll('[data-idpath]'), function (bx) { if (bx.getAttribute('data-idpath') === path0) H_turnBox(bx, d); }); // the card's small picture follows
    var path = H_pathOf(rs); if (!path || !CS.canSeeGuestContact(role()) || !sb) return;
    CS.settlePhoto({ path: path });
    // Debounced: three quick taps send one write of the last value, so the server cannot commit them out of order.
    var st = ro.querySelector('.H_idst'), gen = state.photoGen, seq = state.rotSeq = (state.rotSeq || 0) + 1;
    var say = function (t) { if (st && seq === state.rotSeq) st.textContent = t; };
    if (st) st.textContent = '';
    clearTimeout(state.rotTimers[path]);
    state.rotTimers[path] = setTimeout(function () {
      delete state.rotTimers[path]; if (gen !== state.photoGen) return;
      Promise.resolve().then(function () { return sb.rpc('set_guest_photo_rotation_v1', { p_path: path, p_rotation: d }); }).then(function (r) {
        if (!r || r.error || (r.data && r.data.ok === false)) throw new Error('save');
        if (gen === state.photoGen) state.srot[path] = d; say('Saved for everyone');
      }).catch(function () { say('Could not save'); });
    }, 600);
  }
  function H_idClose() {
    var o = $('H_idfull'); if (!o || !o.classList || !o.getAttribute('data-src')) return;
    o.classList.remove('on'); o.innerHTML = ''; o.removeAttribute('data-src'); Z.pts = {}; Z.pinch = null; Z.drag = null; Z.gal = null;
    var op = Z.opener; Z.opener = null; if (op && op.focus && (!document.contains || document.contains(op))) op.focus();
  }
  window.CSZoom = { open: Z_open, close: H_idClose, step: Z_step, state: function () { return { s: Z.s, x: Z.x, y: Z.y, open: Z_isOpen() }; } };
  function dropPhotos() { Object.keys(state.photos).forEach(function (k) { URL.revokeObjectURL(state.photos[k].url); }); state.photos = {}; state.photoReq = {}; state.rot = {}; state.srot = {}; state.rotReq = {}; Object.keys(state.rotTimers).forEach(function (k) { clearTimeout(state.rotTimers[k]); }); state.rotTimers = {}; state.photoGen++; }

  // ---------------------------------------------------------------- Guest Calendar Info
  function monthState() {
    var t = state.payload.today, p = t.split('-');
    if (state.monthWant) { var w = state.monthWant.split('-'); state.monthWant = null; if (CS.H_monthOk(+w[0], +w[1], t)) state.month = { y: +w[0], m: +w[1] }; } // 3.4.65: a #calendar/<date> opened before the first load
    if (!state.month) state.month = { y: +p[0], m: +p[1] };
    return state.month;
  }
  function monthStep(d) { // the month d steps away, or null past the months the calendar offers
    var m = monthState(), y = m.y, mm = m.m + d;
    if (mm < 1) { mm = 12; y--; } if (mm > 12) { mm = 1; y++; }
    return CS.H_monthOk(y, mm, state.payload.today) ? { y: y, m: mm } : null; // 3.1.1: back a year
  }
  function shiftMonth(d, fade) {
    var n = monthStep(d); if (!n) return false;
    state.month = n; state.H_fade = !!fade; renderCalendar(); return true;
  }
  var FLAG_ICON = { brownout: 'zap', maintenance: 'wrench', deep_clean: 'sparkles', other: 'note' };
  var BLOCK_ICON = { brownout: 'zapoff', maintenance: 'wrench', deep_clean: 'sparkles', owner: 'house', direct: 'calendar' };
  // The merged stays (same guest on two rows = one stay, D-320), worked out once per payload.
  var staysMemo = { p: null, list: [] };
  function staysOf() { var p = state.payload; if (staysMemo.p !== p || staysMemo.v !== H_histV) staysMemo = { p: p, v: H_histV, list: CS.mergeStays(H_allCal()) }; return staysMemo.list; }
  function dayStatusOf(iso) { var p = state.payload; return CS.dayStatus(iso, H_allCal(), p.day_flags, p.warnings, staysOf()); }
  // 3.2 round 2 (owner and admin): the months before today-7 come from staff_calendar_history_v1, one call per month shown, kept in memory for the session only and dropped on sign-out.
  // Rows carry a first name and dates, nothing else. A missing RPC or a refusal turns the feature off for the session and the grid keeps the dashed "in the admin dashboard" behaviour.
  var H_hist = {}, H_histV = 0, H_histOff = false, H_occ = {}, H_occOff = false, H_calMemo = { p: null, v: -1, list: [] };
  function H_calReset() { H_hist = {}; H_histV++; H_histOff = false; H_occ = {}; H_occOff = false; H_calMemo = { p: null, v: -1, list: [] }; K_names = { list: [], done: {}, gen: 0 }; K_col = { s: null, v: -1, n: -1, f: null }; }
  // ---------------------------------------------------------------- Log a booking (3.4.59, record/R_record.js)
  // A confirmed booking that did not come through the booking site is typed once in R_Record's sheet and saved by record_offline_booking_v1. The shell hands the sheet its
  // client, role, property and the calendar rows; the sheet keeps what it reads from a chat in memory only. Owner and admin only (the server checks again).
  function H_recOk() { return !!window.R_Record && window.R_Record.lib.canRecord(role()); }
  function H_recHost(over) {
    var o = { client: DEMO ? null : sb, demo: DEMO, role: role(), propertyId: pid(), calRows: function () { return state.payload ? H_allCal() : []; }, toast: toast,
      navigate: function (h) { location.hash = String(h).charAt(0) === '#' ? h : '#' + h; }, onSaved: function () { if (!DEMO) loadHome({ again: true }); } };
    return o;
  }
  // Payments of a confirmed direct booking on the day sheet (3.4.60, record/R_payments.js, D-444): the same client, role and property, plus what the day sheet needs.
  function H_payHost() {
    var o = H_recHost();
    o.closeSheet = closeSheet;
    o.redraw = function () { if (!state.sheet || state.sheet.kind !== 'day') return; var ae = document.activeElement && document.activeElement.id; drawSheet(); var f = ae ? $(ae) : null; if (f && f.focus) f.focus(); };
    o.onChanged = function () { if (!DEMO) loadHome({ again: true }); if (window.BK_Booking && window.BK_Booking.isOpen()) window.BK_Booking.reload(); }; // a payment saved from the Edit booking sheet refreshes it
    return o;
  }
  // 3.4.72: the Edit booking sheet (booking/BK_booking.js). One sheet for a direct stay, an Airbnb stay, a request and a cancelled booking; the server decides what each role may read and do.
  function H_stayUid(st) { var rs = st && st.rows && st.rows.length ? st.rows : [st], k; for (k = 0; k < rs.length; k++) if (rs[k] && rs[k].uid) return String(rs[k].uid); return st && st.uid ? String(st.uid) : ''; }
  function H_bkHost() {
    var o = H_recHost(); o.closeSheet = closeSheet;
    o.onChanged = function () { if (!DEMO) loadHome({ again: true }); if (window.R_Payments && window.R_Payments.forget) window.R_Payments.forget(); };
    o.openAddPayment = function (id) { if (!window.R_Payments) return false; window.R_Payments.setHost(H_payHost); return window.R_Payments.openAdd(id); };
    o.openVoidPayment = function (id, payId) { if (!window.R_Payments) return false; window.R_Payments.setHost(H_payHost); return window.R_Payments.openVoid(id, payId); };
    o.addDirectNights = function (over) { return H_openRecord(over || {}); };
    o.reportDamage = function () { o.navigate('#stock'); };
    // 3.9.3 set A (board R6StayTimes): the stay's own times (minutes; the house time when it has none), the house times, and who arrives on its check-out day or leaves
    // on its check-in day (first name and time), from the calendar the app already holds. A direct stay's uid may read direct:<id> or cascade-direct-<id>.
    o.stayTimes = function (uid, ci, co) {
      if (!state.payload) return null; var h = A_houseT(), id = function (u) { return String(u || '').replace(/^(direct:|cascade-direct-)/, ''); }, all = staysOf();
      var g = all.filter(function (x) { return x && x.uid && id(x.uid) === id(uid); })[0] || all.filter(function (x) { return x && ci && x.checkin_date === ci && x.checkout_date === co && x.status !== 'cancelled'; })[0] || null;
      var own = function (t, d) { var m = CS.V7_min(t); return m === null ? d : m; }, cin = g ? g.checkin_date : ci, cout = g ? g.checkout_date : co;
      var other = function (k) { var x = all.filter(function (y) { return y && y !== g && y.status !== 'cancelled' && (k === 'in' ? y.checkin_date === cout : y.checkout_date === cin) && !(y.checkin_date === cin && y.checkout_date === cout); })[0]; return x ? { first: CS.R5_first(x.guest_name) || 'Another guest', at: k === 'in' ? own(x.checkin_time, h.inMin) : own(x.checkout_time, h.outMin) } : null; };
      return { ci: own(g && g.checkin_time, h.inMin), co: own(g && g.checkout_time, h.outMin), inMin: h.inMin, outMin: h.outMin, arrives: cout ? other('in') : null, leaves: cin ? other('out') : null };
    };
    return o;
  }
  function H_editBooking(o) {
    o = o || {}; if (!H_bkOk() || !(o.bookingId || o.uid)) return false;
    H_loadModule('booking').then(function () { window.BK_Booking.setHost(H_bkHost); window.BK_Booking.open(o); }, function () { toast('Edit booking did not load. Check the connection and try again.'); });
    return true;
  }
  function H_payBlocks(stays) { if (!window.R_Payments || !H_recOk()) return ''; window.R_Payments.setHost(H_payHost); return window.R_Payments.dayBlocks(stays, true); }
  function LC_payFacts(st) { if (!window.R_Payments || !H_recOk() || typeof window.R_Payments.dayFacts !== 'function') return null; window.R_Payments.setHost(H_payHost); return window.R_Payments.dayFacts(st); }
  function H_openRecord(over) { if (!H_recOk()) return false; window.R_Record.setHost(H_recHost); return window.R_Record.openFrom(over || {}); }
  function H_recGo() { // the Telegram deep link #calendar/<check-in>?record=1: opens once the calendar has read, or failed to
    var g = state.recGo; if (!g || !(state.payload || state.error)) return;
    state.recGo = null; if (H_recOk() && state.layout) H_openRecord({ source: 'link', checkin: g.checkin });
  }
  function H_recNights(row) { return window.R_Record ? window.R_Record.lib.airbnbBlockMissing(row, state.payload ? H_allCal() : null, state.payload ? state.payload.today : CS.manilaToday()) : null; } // D-463: nights before Manila today never count
  function A_airGaps(strict) { // D-463: every direct stay with open nights on Airbnb, soonest first, once the Airbnb calendar has synced after it was booked; owner and admin only
    if (!state.payload || !/^(owner|admin)$/.test(role() || '')) return [];
    var p = state.payload; return CS.A_airbnbGaps(H_allCal(), p.today, { now: Date.now(), facts: state.facts, strict: !!strict });
  }
  // D-463 (A1.2): staff_app_facts_v1, owner and admin only: our last good read of Airbnb's calendar and when each direct stay was booked. A missing function, a refusal or a failed read leaves
  // state.facts null, and the gate then shows the amber line on Today only (never an error, never a toast). A good answer replaces the last one.
  var A_factsSeq = 0;
  function A_loadFacts() {
    if (!state.access || !/^(owner|admin)$/.test(role() || '') || state.factsAbsent) return Promise.resolve();
    var my = ++A_factsSeq;
    return sb.rpc('staff_app_facts_v1').then(function (r) {
      if (my !== A_factsSeq) return;
      if (r.error) throw r.error;
      var d = r.data; if (!d || typeof d !== 'object' || Array.isArray(d) || d.ok === false) throw new Error('shape');
      state.facts = { airbnb_synced_at: typeof d.airbnb_synced_at === 'string' ? d.airbnb_synced_at : null, booking_created: d.booking_created && typeof d.booking_created === 'object' && !Array.isArray(d.booking_created) ? d.booking_created : {}, guide: d.guide && typeof d.guide === 'object' ? d.guide : null };
    }).catch(function (e) {
      if (my !== A_factsSeq) return;
      if (CS.rpcMissing(e) || (e && e.code === '42501')) { state.factsAbsent = true; state.facts = null; } // a lost read keeps the last good answer (as the other loads do); only a missing or refused function clears it
    }).then(function () { if (my === A_factsSeq && state.layout && (current === 'home' || current === 'calendar')) render(current); });
  }
  function H_recToday() { // the amber lines on Today: every direct stay with nights no Airbnb block covers yet, soonest first (D-463)
    if (!H_recOk() || !state.payload) return '';
    var gaps = A_airGaps(); if (!gaps.length) return '';
    return LC_airRow(); // 3.11.0 (board TodayAfter): one row of Needs you; it opens to Airbnb's calendar, Copy dates, how to do it and the stays after the first
  }
  function H_recRun(key, ds) { // the day sheet's Log a booking: on a blocked day, the whole blocked run (joined blocks) is the stay's dates, check-in no earlier than today (Manila)
    var today = state.payload.today, out = { from: key, to: '' };
    if (ds.primary !== 'blocked' || !ds.block) return out;
    var a = ds.block.checkin_date, b = ds.block.checkout_date, rows = H_allCal().filter(function (r) { return r && r.status === 'blocked' && r.checkin_date && r.checkout_date; }), grew = true;
    while (grew) { grew = false; rows.forEach(function (r) { if (r.checkin_date <= b && r.checkout_date >= a && (r.checkin_date < a || r.checkout_date > b)) { if (r.checkin_date < a) a = r.checkin_date; if (r.checkout_date > b) b = r.checkout_date; grew = true; } }); }
    out.from = a < today ? today : a; out.to = b > out.from ? b : ''; return out;
  }
  function H_recDayLine(ds) { // the same line inside a direct stay's day sheet
    if (!H_recOk() || !ds.stay || ds.stay.source !== 'direct' || !(ds.stay.checkout_date > state.payload.today)) return '';
    var n = H_recNights({ checkin: ds.stay.checkin_date, checkout: ds.stay.checkout_date }); if (!n || !n.length) return '';
    var r = window.R_Record.lib.runsOf(n); // 3.11.0 (board DayAfter): a row with two text links
    return '<div class="card glass list LC_dcard" role="status"><div class="rowi LC_still">' + B_lead('warn', 'calendar') + '<span class="mid"><span class="t">Not blocked on Airbnb yet</span><span class="s num">' + esc(r.map(function (x) { return CS.R6B_range(x.from, x.to) + ', ' + CS.plural(CS.daysBetween(x.from, x.to), 'night'); }).join('; ')) + '</span>' + LC_airActs(n) + '</span></div></div>';
  }
  function H_allCal() {
    var p = state.payload; if (H_calMemo.p === p && H_calMemo.v === H_histV) return H_calMemo.list;
    var from = CS.H_dataFrom(p.today), seen = {}, extra = [];
    Object.keys(H_hist).forEach(function (k) { var e = H_hist[k]; if (e.st === 'ok') e.rows.forEach(function (r) { if (r.checkout_date < from && !seen[r.uid]) { seen[r.uid] = 1; extra.push(r); } }); }); // a stay seen from two months is one stay; nothing the home read already holds
    H_calMemo = { p: p, v: H_histV, list: (p.calendar || []).concat(extra) }; return H_calMemo.list;
  }
  function H_ymKey(m) { return m.y + '-' + (m.m < 10 ? '0' : '') + m.m; }
  function H_monthEdges(m) { var ny = m.m === 12 ? m.y + 1 : m.y, nm = m.m === 12 ? 1 : m.m + 1; return { start: H_ymKey(m) + '-01', next: H_ymKey({ y: ny, m: nm }) + '-01', last: H_ymKey(m) + '-' + String(new Date(Date.UTC(m.y, m.m, 0)).getUTCDate()).padStart(2, '0') }; } // the history call is inclusive at both ends (last day); the metrics call is half-open (next)
  function H_histOk(iso) { var e = H_hist[iso.slice(0, 7)]; return !!e && e.st === 'ok'; }
  function H_histRow(s) { var id = String(s.source || '') + '-' + String(s.id || ''); return { uid: 'h-' + id, guest_name: String(s.first_name || ''), checkin_date: s.checkin, checkout_date: s.checkout, nights: s.nights, status: 'confirmed', source: s.source === 'direct' ? 'direct' : 'airbnb' }; }
  function H_calLoads(m) { // called after the calendar is drawn: at most one history call and one metrics call per month, never repeated for the session
    if (!CS.canSeeGuestContact(role()) || DEMO || !sb || !state.payload) return;
    var key = H_ymKey(m), e = H_monthEdges(m), gen = H_histGen;
    if (!H_histOff && e.start < CS.H_dataFrom(state.payload.today) && !H_hist[key]) {
      H_hist[key] = { st: 'loading', rows: [] };
      sb.rpc('staff_calendar_history_v1', { p_from: e.start, p_to: e.last }).then(function (r) {
        if (gen !== H_histGen) return;
        if (r.error) { if (CS.rpcMissing(r.error) || r.error.code === '42501' || /not_authorized/.test(r.error.message || '')) H_histOff = true; H_hist[key] = { st: 'fail', rows: [] }; }
        else if (!r.data || !Array.isArray(r.data.stays)) { H_histOff = true; H_hist[key] = { st: 'fail', rows: [] }; } // an answer without a stays list is not a history: keep the dashed behaviour
        else H_hist[key] = { st: 'ok', rows: r.data.stays.filter(function (s) { return s && s.checkin && s.checkout; }).map(H_histRow) };
      }).catch(function () { if (gen === H_histGen) H_hist[key] = { st: 'fail', rows: [] }; }).then(function () { if (gen !== H_histGen) return; H_histV++; if (state.layout && current === 'calendar') render('calendar'); });
    }
    if (!H_occOff && !H_occ[key]) {
      H_occ[key] = { st: 'loading', pct: null };
      sb.rpc('get_hospitality_metrics_v1', { p_property_id: pid(), p_start: e.start, p_end_exclusive: e.next }).then(function (r) {
        if (gen !== H_histGen) return;
        if (r.error) { if (CS.rpcMissing(r.error) || r.error.code === '42501') H_occOff = true; H_occ[key] = { st: 'fail', pct: null }; return; }
        var o = r.data && r.data.metrics && r.data.metrics.occupancy, v = o && o.value !== null && o.value !== undefined && isFinite(Number(o.value)) ? Math.round(Number(o.value)) : null;
        H_occ[key] = { st: v === null ? 'fail' : 'ok', pct: v };
      }).catch(function () { if (gen === H_histGen) H_occ[key] = { st: 'fail', pct: null }; }).then(function () { if (gen === H_histGen && state.layout && current === 'calendar') render('calendar'); });
    }
  }
  var H_histGen = 0;
  // The slot is drawn for owner and admin only, always the same height; the sentence appears when the figure is there and stays out when it is not.
  function H_bookedSlot(m) {
    if (!CS.canSeeGuestContact(role()) || DEMO) return '';
    var e = H_occ[H_ymKey(m)];
    return '<p class="help H_booked" data-booked="' + (e && e.st === 'ok' ? '1' : '0') + '">' + (e && e.st === 'ok' ? esc('Booked ' + e.pct + '% of nights') : '') + '</p>';
  }

  // The arrival / checkout halves (hotel-calendar style): the arriving stay fills the lower-right triangle, the stay checking out the upper-left one.
  // Each stay keeps one shade of the blue family (--v5-g1..g6) for its whole length, so a turnover day is two halves in two shades.
  // s93: the SAME per-guest colour as the Booking calendar (K_BookCal.days(...).colour, fed exactly as K_body feeds it), so a guest looks alike in both views.
  // Until that module has loaded (or if it failed) the old blue family stays. Memoised per stays list / history version / names count.
  var K_col = { s: null, v: -1, n: -1, f: null };
  function A_kColour() {
    var s = staysOf(), mgr = CS.canSeeGuestContact(role()), n = mgr ? K_names.list.length : 0;
    if (K_col.s !== s || K_col.v !== H_histV || K_col.n !== n) K_col = { s: s, v: H_histV, n: n, f: window.K_BookCal.days({ stays: s, rows: H_allCal(), full: mgr, names: mgr ? K_names.list : null })('1970-01-01').colour };
    return K_col.f;
  }
  function A_shadeOf(st) {
    if (!st) return '';
    var i = window.K_BookCal ? A_kColour()(st) : 0;
    return i >= 1 && i <= 8 ? '--A_g:var(--v5-k' + i + ');--A_gfg:var(--v5-k' + i + '-fg)' : CS.A_stayShade(staysOf().indexOf(st));
  }
  function halves(ds) {
    var h = '';
    if (ds.out) h += '<span class="hx hx-out" style="' + A_shadeOf(ds.out) + '" aria-hidden="true"></span>';
    if (ds.arrive) h += '<span class="hx hx-in" style="' + A_shadeOf(ds.stay) + '" aria-hidden="true"></span>';
    return h;
  }
  // Looks told apart by pattern as well as colour: free = outlined, blocked = hatched with the reason glyph, booked = filled in the guest's shade
  // with the guest's name on every week row. Arrival and checkout days are half-filled; a clash is a red ring + glyph. Notice glyph squares sit top-right.
  var MARK_ICON = { power: 'zap', water: 'drop', rain: 'rain', deep_clean: 'sparkles', blocked: 'wrench', note: 'note' };
  var MARK_WORD = { power: 'Power', water: 'Water', rain: 'Rain', deep_clean: 'Deep clean', blocked: 'Maintenance', note: 'Note' };
  var monthHas = { turn: false, clash: false, marks: {} }; // the legend names only what this month shows
  function A_firstName(st) { return String((st && st.guest_name) || 'Guest').split(/\s+/)[0]; }
  function calendarGrid() {
    var p = state.payload, m = monthState(), cells = CS.monthGrid(m.y, m.m), view = A_notices();
    if (!window.K_BookCal) { if (!K_state.failed) K_load(); } else if (CS.canSeeGuestContact(role())) K_loadNames(m); // colours come from the Booking calendar module (and the full names it keys on)
    var dows = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(function (d) { return '<div class="dow" aria-hidden="true">' + d + '</div>'; }).join('');
    monthHas = { turn: false, clash: false, marks: {} };
    var info = cells.map(function (c) { return c.iso ? dayStatusOf(c.iso) : null; });
    var body = cells.map(function (c, i) {
      if (!c.iso) return '<div class="d off" aria-hidden="true"></div>';
      var ds = info[i], booked = ds.primary === 'booked', blk = ds.primary === 'blocked', col = i % 7, nodata = c.iso < CS.H_dataFrom(p.today) && ds.primary === 'free' && !ds.out && !H_histOk(c.iso);
      if (ds.turnover) monthHas.turn = true; if (ds.clash.length) monthHas.clash = true;
      var cls = 'd s-' + ds.primary + (nodata ? ' nodata' : '') + (c.iso < p.today ? ' past' : '') + (c.iso === p.today ? ' today' : '') + (booked ? ' stay' : '') + (booked && ds.cont ? ' cont' : '') + (blk ? ' blk' : '') +
        (ds.arrive ? ' arr' : '') + (ds.out ? ' dep' : '') + (ds.turnover ? ' turn' : '') + (ds.clash.length ? ' clash' : '');
      // the guest's name starts on the first night cell of the stay and again at the start of each week row; it runs along the bar
      var tag = '';
      if (booked && !ds.arrive) {
        var prev = i > 0 ? info[i - 1] : null, starts = col === 0 || !prev || prev.stay !== ds.stay || prev.arrive;
        if (starts) { var run = 1; while (col + run < 7 && info[i + run] && info[i + run].stay === ds.stay && !info[i + run].arrive) run++; tag = '<span class="A_tag" style="width:calc(' + run + '00% + ' + (run - 1) * 3 + 'px - 7px)">' + esc(A_firstName(ds.stay)) + '</span>'; }
      }
      if (booked && ds.arrive && !ds.cont) { var nx = col < 6 ? info[i + 1] : null, runs = !!(nx && nx.stay === ds.stay && !nx.arrive), two = !runs && !!nx && col < 6; // 3.9.0: a short stay's name runs across its arrival and leaving cells, whole
        tag = '<span class="A_tag in' + (two && !(nx.arrive && !nx.cont) && !nx.clash.length ? ' two' : '') + '" style="' + A_shadeOf(ds.stay) + '">' + esc(A_firstName(ds.stay)) + '</span>'; }
      // a one-night stay that starts on a Sunday cannot run into Monday's cell (the next week row): its name is said again on the leaving cell, as on every week row
      if (!tag && col === 0 && ds.out && !ds.arrive && i > 0 && info[i - 1] && info[i - 1].stay === ds.out && info[i - 1].arrive && !info[i - 1].cont) { var n2 = info[i + 1], two2 = !!n2 && n2.primary !== 'booked' && !n2.arrive; tag = '<span class="A_tag in A_tagx' + (two2 ? ' two' : '') + '" style="' + A_shadeOf(ds.out) + '">' + esc(A_firstName(ds.out)) + '</span>'; }
      var marks = CS.A_dayMarks(c.iso, view, ds.flags); marks.forEach(function (k) { monthHas.marks[k] = true; });
      var mk = marks.length ? '<span class="A_marks" aria-hidden="true">' + marks.map(function (k) { return '<span class="A_mk ' + k + '">' + ICON(MARK_ICON[k] || 'note', 's12') + '</span>'; }).join('') + '</span>' : '';
      var inner = halves(ds) + '<span class="n">' + (+c.iso.slice(8)) + '</span>' + tag +
        (blk && !ds.out ? '<span class="g">' + ICON(BLOCK_ICON[ds.block.block_reason] || 'lock', 's12') + '</span>' : '') +
        (ds.clash.length ? '<span class="cx" aria-hidden="true">' + ICON('alert', 's12') + '</span>' : '') + mk;
      var moves = CS.dayMoves(ds), night = booked ? (ds.arrive ? 'booked' : 'booked, ' + ds.why) : blk ? 'blocked, ' + ds.why : nodata ? 'no stay information here' : 'free', nd = CS.A_noticeDay(view, c.iso);
      var label = CS.dayLong(c.iso) + (c.iso === p.today ? ', today' : '') + (ds.turnover ? ', turnover' : '') + (moves ? ', ' + moves : '') + ', ' + night +
        (ds.clash.length ? ', clash with ' + ds.clash.map(function (s) { return s.guest_name || 'another guest'; }).join(', ') : '') +
        (ds.flags.filter(function (f) { return !CS.A_flagDup(f, nd); }).length ? '; ' + ds.flags.filter(function (f) { return !CS.A_flagDup(f, nd); }).map(function (f) { return CS.flagName(f.kind); }).join(', ') : '') + (nd.length ? '; ' + nd.map(function (x) { return x.title; }).join(', ') : '');
      return '<button class="' + cls + '" type="button" style="' + A_shadeOf(ds.out || ds.stay) + '" data-day="' + c.iso + '" aria-label="' + esc(label) + '" aria-haspopup="dialog">' + inner + '</button>';
    }).join('');
    return '<div class="cal" role="group" data-E-swipe="month" aria-label="' + esc(CS.monthTitle(m.y, m.m)) + '">' + dows + body + '</div>';
  }
  // F2: the legend is ONE row: Booked, Turnover, Blocked, Clash and a More chip that opens the rest inline (and is remembered). From 600 px all of it shows in one row.
  // 3.11.0 (board CalendarAfter): one quiet line of words under the grid, More as a text link.
  function legend() {
    var sw = function (css, t) { return '<span><i class="A_sw" style="' + css + '"></i>' + t + '</span>'; };
    var mk = function (k) { return '<span><i class="A_mk ' + k + ' A_sw" style="display:inline-flex;align-items:center;justify-content:center">' + ICON(MARK_ICON[k], 's12') + '</i>' + MARK_WORD[k] + '</span>'; };
    var open = !!state.legendOpen;
    return '<div class="A_legend H_legend" role="group" aria-label="Legend" data-open="' + (open ? '1' : '0') + '"><div class="H_row">' +
      sw('background:var(--v5-k1)', 'Booked') + sw('background:linear-gradient(135deg,var(--v5-k1) 50%,var(--v5-k4) 50%)', 'Turnover') +
      sw('background:repeating-linear-gradient(135deg,transparent 0 3px,var(--v5-cal-hatch) 3px 5px),var(--v5-cal-blocked)', 'Blocked') +
      sw('background:var(--v5-danger-w);box-shadow:inset 0 0 0 2px var(--v5-cal-clash-ring)', 'Clash') +
      '<button class="H_more LC_link" type="button" data-act="legend-more" aria-expanded="' + open + '" aria-controls="H_extra">' + (open ? 'Less' : 'More') + '</button></div>' +
      '<div class="H_extra" id="H_extra">' + sw('background:var(--v5-surf);border:1px solid var(--v5-cal-free-edge)', 'Free') + sw('background:var(--v5-surf);box-shadow:inset 0 0 0 2px var(--v5-ink)', 'Today') +
      Object.keys(MARK_ICON).filter(function (k) { return monthHas.marks[k]; }).map(mk).join('') + '</div></div>';
  }
  function H_legendSave() { var ls = store('localStorage'); try { if (ls) ls.setItem('cs_legend_open', state.legendOpen ? '1' : '0'); } catch (e) {} }
  function warnKey(w) { return CS.E_warnKey(w); } // D-463: carries the finding key, so two checks with one title stay two rows
  function warningItems() {
    var p = state.payload, items = CS.orderWarnings(CS.foldLowStock(state.vf ? (p.warnings || []).filter(function (w) { return w.kind !== 'verifier'; }) : p.warnings)).map(function (w) {
      var ico, body;
      if (w.kind === 'inventory' && w.detail && w.detail.folded) { var fb = ICON('box').replace('class="i"', 'class="i c-warn"') + '<span><b>' + esc(w.title) + '</b> · ' + esc(w.detail.sub) + '</span>'; return K_invMay('stock') ? '<li><a class="wbtn" href="#stock?low">' + fb + '<span class="chev">' + ICON('chev', 's16') + '</span></a></li>' : '<li>' + fb + '</li>'; } // roles without Inventory (inspector, maintenance) get a plain row, not a link that bounces home
      if (w.kind === 'brownout') { var b = CS.brownoutText(w); ico = ICON('zap', '').replace('class="i"', 'class="i c-warn"'); body = '<span class="num"><b>' + esc(CS.E_brownTitle(w, b)) + '</b>' + (b.rest ? ' · ' + esc(b.rest) : '') + '</span>'; }
      else if (w.kind === 'inventory') { var l = CS.lowStockText(w); ico = ICON('box').replace('class="i"', 'class="i c-danger"'); body = '<span><b>' + esc(l.head) + '</b> · ' + esc(l.rest) + '</span>'; }
      else { ico = ICON(w.severity === 'alert' ? 'alert' : 'info').replace('class="i"', 'class="i ' + (w.severity === 'alert' ? 'c-danger' : 'c-warn') + '"'); body = '<span><b>System check</b> · ' + esc(w.title) + '</span>'; }
      return (w.kind !== 'brownout' && w.kind !== 'inventory' ? '<li data-sys="1">' : '<li>') + '<button class="wbtn" type="button" data-warn="' + esc(warnKey(w)) + '" aria-haspopup="dialog">' + ico + body + '<span class="chev">' + ICON('chev', 's16') + '</span></button></li>';
    });
    V_list().forEach(function (f) { items.push('<li data-sys="1"><button class="wbtn" type="button" data-act="checks-open" aria-haspopup="dialog">' + ICON('info').replace('class="i"', 'class="i c-warn"') + '<span><b>System check</b> · ' + esc(f.title) + '</span><span class="chev">' + ICON('chev', 's16') + '</span></button></li>'); });
    var sys = items.filter(function (h) { return h.indexOf('<li data-sys="1">') === 0; }); // 3.4.86: two or more System checks fold into one row that opens in place
    if (sys.length > 1) items = items.filter(function (h) { return sys.indexOf(h) < 0; }).concat('<li class="W_fold"><details><summary class="wbtn">' + ICON('info').replace('class="i"', 'class="i c-warn"') + '<span><b>System checks</b> · ' + sys.length + '</span><span class="W_show">Show</span>' + ICON('chevdown', 's16') + '</summary><ul class="wlist W_in">' + sys.join('') + '</ul></details></li>');
    var r = CS.rainLine(p.weather);
    if (r) items.push('<li>' + ICON('rain').replace('class="i"', 'class="i c-info"') + '<span class="num"><b>' + esc(r.head) + '</b>' + (r.rest ? ' · ' + esc(r.rest) : '') + '</span></li>');
    return items;
  }
  // s90 lane K: the Booking calendar view (calendar/K_bookcal.js, a port of the admin Booking calendar page). Loaded the first time it is chosen; a load that fails leaves the month grid.
  var K_state = { p: null, failed: false };
  function K_load() {
    if (window.K_BookCal || K_state.p) return;
    var load = typeof window.H_loadAsset === 'function' ? window.H_loadAsset : H_domLoad;
    K_state.p = load({ src: 'calendar/K_bookcal.js', css: 'calendar/K_bookcal.css', global: 'K_BookCal' }).then(function () { if (!window.K_BookCal) throw new Error('no module'); }).catch(function () { K_state.failed = true; K_state.p = null; })
      .then(function () { if (current === 'calendar' && state.calTab === 'calendar' && state.payload) renderCalendar(); });
  }
  function K_saveView() { var ls = store('localStorage'); try { if (ls) ls.setItem('cs_cal_view', state.calView); } catch (e) {} }
  function K_switch() { // 3.11.0 (board CalendarAfter): one text link in the month row, to the Bookings list and back; every role has it (no new data is read)
    var bk = state.calView === 'bookings';
    return '<button class="LC_link K_vsw" type="button" data-act="cal-view" data-view="' + (bk ? 'month' : 'bookings') + '" aria-label="' + (bk ? 'Show the month' : 'Show the bookings') + '">' + ICON(bk ? 'calendar' : 'tasks', 's16') + (bk ? 'Month' : 'Bookings') + '</button>';
  }
  // Full guest names for the booking view (owner and admin only). An Airbnb calendar row carries a first name; the full name lives on the guest record, the same
  // table the Guests screen reads. One read per month shown, kept for the session; a refusal or no connection leaves the first names the rows carry.
  var K_names = { list: [], done: {}, gen: 0 };
  function K_loadNames(m) {
    var key = H_ymKey(m); if (K_names.done[key] || typeof sb.from !== 'function') return; K_names.done[key] = 1;
    var e = H_monthEdges(m), gen = H_histGen;
    var res = sb.from('airbnb_reservations').select('guest_id,checkin_date').eq('status', 'confirmed').eq('property_id', pid()).gte('checkout_date', e.start).lte('checkin_date', e.last).not('guest_id', 'is', null).limit(300);
    Promise.resolve(res).then(function (r) {
      if (!r || r.error) { delete K_names.done[key]; return; } // a failed read is tried again on the next draw; an empty answer is final
      var rows = r.data || []; if (!rows.length) return;
      var ids = rows.map(function (x) { return x.guest_id; }).filter(function (x, i, a) { return a.indexOf(x) === i; });
      return Promise.resolve(sb.from('guests').select('id,name').in('id', ids)).then(function (g) {
        if (gen !== H_histGen) return; if (!g || g.error) { delete K_names.done[key]; return; } var nm = {}; (g.data || []).forEach(function (x) { nm[x.id] = x.name; });
        rows.forEach(function (x) { if (nm[x.guest_id]) K_names.list.push({ checkin_date: x.checkin_date, name: nm[x.guest_id] }); });
        if (current === 'calendar' && state.calTab === 'calendar' && state.payload) renderCalendar();
      });
    }).catch(function () { if (gen === H_histGen) delete K_names.done[key]; });
  }
  function K_body(m) {
    if (!window.K_BookCal) { if (!K_state.failed) { K_load(); return '<div class="skel" style="height:300px"></div>'; } return null; }
    var mgr = CS.canSeeGuestContact(role()); if (mgr) K_loadNames(m);
    return window.K_BookCal.render({ y: m.y, m: m.m, today: state.payload.today, stays: staysOf(), rows: H_allCal(), full: mgr, names: mgr ? K_names.list : null });
  }
  function calTabs(cur) {
    if (CS.isSupplies(role())) return ''; // s126: supplies has no Calendar tab to switch to; that account reaches the guest card and Notices by links
    var t = [['calendar', '#calendar', 'Calendar'], ['notices', '#calendar/notices', 'Notices']]; // tap only: the old sub-tab swipe is gone
    var n = LC_nItems().length; // 3.11.0 (boards CalendarAfter, NoticesAfter): the one switch style, with how many notices are coming up
    return '<nav class="LC_seg LC_tabs" aria-label="View">' + t.map(function (x) { return '<a href="' + x[1] + '" data-act="cal-tab" data-tab="' + x[0] + '"' + (x[0] === cur ? ' aria-current="page"' : '') + '>' + x[2] + (x[0] === 'notices' && n ? ' <span class="LC_n num">' + n + '</span>' : '') + '</a>'; }).join('') + '</nav>';
  }
  // MF2: three chips (glyph and word, never colour alone) and, where something is missing, one 44 px action beside it. Owner and admin only, and only when the server sent the field.
  function H_bkOk() { var r = role(); return r === 'owner' || r === 'admin' || r === 'cleaner'; } // 3.4.72: Edit booking; a role without money gets the Guests-only view (the server decides what each role reads)
  // audit Dec 22: the cleaner's Guests button opens Who is staying (the Edit booking sheet refuses that role), and only for the two stays the server answers for
  function H_editBtn(uid, cls) { var cl = role() === 'cleaner', p = state.payload;
    if (cl) return p && [p.current_guest, p.next_guest].some(function (g) { return g && g.uid === uid; }) ? '<a class="' + (cls || 'btn btn-ghost btn-sm') + '" href="#stay/' + esc(encodeURIComponent(uid)) + '">' + ICON('users', 's16') + 'Guests</a>' : '';
    return '<button class="' + (cls || 'btn btn-ghost btn-sm') + '" type="button" data-act="booking-edit" data-uid="' + esc(uid) + '">' + ICON('note', 's16') + 'Edit booking</button>'; }
  // A1 item 7: the paid pill reads the owed and paid amounts the payments block already loaded for this stay; with none loaded, an unpaid flag draws no money pill (never "Not paid yet" for a part-paid stay)
  function H_readyOf(raw, st, noId) {
    if (!raw || typeof raw !== 'object') return CS.H_ready(raw, role(), noId);
    var m = window.R_Payments && window.R_Payments.moneyOf ? window.R_Payments.moneyOf(st) : null, r = Object.assign({}, raw);
    if (m) { r.paid = m.owed === 0 && m.paid > 0; r.owed = m.owed; r.paid_amount = m.paid; } else if (r.paid === false) r.paid = null;
    var dv = DC_v(st); if (dv) { r.door_code = dv.ok; r.door_miss = dv.miss; } else if (dv === null) r.door_code = null; // door codes (draft): the card's own state, once the server answers
    return CS.H_ready(r, role(), noId);
  }
  function H_readyBlock(raw, g, actions, noId, noIdBtn, noEdit, noDoor) { // noEdit: the caller already draws the Edit booking button, so this block adds none; noDoor: the card has the Door code row
    var r = H_readyOf(raw, g); if (!r) return ''; if (noDoor) { r = Object.assign({}, r); r.door_code = null; } // 3.11.12: the Door code row says it (no Door code chip or button)
    var chips = CS.H_readyChips(r).filter(function (c) { return !(noId && c.key === 'id'); }).map(function (c) { return pill(c.ok ? 'ok' : 'warn', c.ok ? 'check' : 'clock', c.word); }).join(''), acts = '';
    if (actions) {
      var unpaid = !!(raw && raw.paid === false), bk = unpaid ? A_hubLink('bookings') : null;
      if (unpaid && g && g.uid && H_bkOk()) { if (!noEdit) acts += H_editBtn(g.uid); }
      else if (bk) acts += bk.external ? ext(bk.href, 'Open booking' + ICON('ext', 's16'), 'btn btn-ghost btn-sm') : '<a class="btn btn-ghost btn-sm" href="' + esc(bk.href) + '">Open booking</a>';
      if (r.id === false && g && g.uid && canAddDetails() && !noIdBtn) acts += '<a class="btn btn-ghost btn-sm" href="./guest/?for=id#' + encodeURIComponent(g.uid) + '">Add ID photo</a>';
      if (r.door_code === false) acts += DC_v(g) ? '<a class="btn btn-ghost btn-sm" href="#calendar/' + esc(g.checkin_date) + '">' + ICON('lock', 's16') + 'Door code</a>' : tgA(LINKS.tgOps, ICON('chat', 's16') + 'Set the door code in Cassy', 'btn btn-ghost btn-sm');
    }
    return '<div class="H_ready" role="group" aria-label="Arrival checklist">' + (chips ? '<div class="row-wrap">' + chips + '</div>' : '') + (acts ? '<div class="row-wrap">' + acts + '</div>' : '') + '</div>';
  }
  function H_readyRaw(st) { // the merged stay, or one of the rows behind it, may carry arrival_ready
    if (!st) return null; if (st.arrival_ready) return st.arrival_ready;
    var r = (st.rows || []).filter(function (x) { return x && x.arrival_ready; })[0]; if (r) return r.arrival_ready;
    var p = state.payload, g = [p && p.next_guest, p && p.current_guest].filter(function (x) { return x && x.arrival_ready && x.guest_name === st.guest_name && x.checkin_date === st.checkin_date; })[0];
    return g ? g.arrival_ready : null;
  }
  function H_noticeLink(u) { return '<a class="LC_link" href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">Open the original notice' + ICON('ext', 's16') + '</a>'; }
  // 3.4.73 (lane U): "Next 14 days" is one list in time order under Now, Next and Later. Every stay is the same short row: a day box, the name with a tier chip, one line (times, nights, channel) and a status pill.
  // Now and Next open the guest card (#calendar/house, #calendar/next); a later stay opens its day, as before. Open nights and blocked nights are rows in Later, in date order.
  function TC_day(iso) { var l = CS.dayLabel(iso).split(' '); return '<span class="TC_day"><b class="num">' + esc(l[0]) + '</b><span>' + esc(l[1] || '') + '</span></span>'; }
  function TC_tier(g) { var r = CS.tierBadge(g); return r && r.tier !== 'first' ? '<span class="TC_tier TC_t-' + r.tier + '">' + ICON(r.icon, 's16') + esc(r.word) + '</span>' : ''; }
  // 3.11.0 (board CalendarAfter): a day box, the name, one line (time, nights, channel, tier) and one word (Here now, Next). The face and the ID, paid and door code words are on the guest card and the day.
  function TC_stayRow(e) {
    var st = e.st, g = e.g || st, nights = st.nights != null ? st.nights : CS.daysBetween(st.checkin_date, st.checkout_date), ht = A_houseT(), r = CS.tierBadge(g);
    var tail = [CS.sourceLabel(st.source), r && r.tier !== 'first' ? r.word : ''].filter(Boolean).join(', '), out = CS.fmtTime(st.checkout_time) || ht.outLabel, inn = CS.fmtTime(st.checkin_time) || ht.inLabel;
    var sub = (e.group === 'now' ? 'Until ' + CS.dayLabel(st.checkout_date) + ', ' + out : (e.leaves ? 'Leaves ' + CS.dayShort(st.checkout_date) : inn) + ', ' + CS.plural(nights, 'night')) + (tail ? '. ' + tail : '');
    var inner = TC_day(e.leaves ? st.checkout_date : st.checkin_date) + '<span class="TC_m"><b class="TC_nm">' + esc(st.guest_name || 'Guest') + '</b><span>' + esc(sub) + '</span></span>' +
      (e.group === 'now' ? '<span class="LC_st ' + (/^[TA]/.test(A_dayOne(st)) ? 'LC_inf' : 'LC_ok') + '">' + esc(A_dayOne(st) || 'Here now') + '</span>' : e.group === 'next' ? '<span class="LC_st LC_inf">Next</span>' : '') + ICON('chev', 's16');
    return '<div role="listitem">' + (e.group === 'now' ? '<a class="TC_ar" href="#calendar/house">' + inner + '</a>' : e.group === 'next' ? '<a class="TC_ar" href="#calendar/next">' + inner + '</a>' : '<button class="TC_ar" type="button" data-day="' + esc(e.day) + '" aria-haspopup="dialog">' + inner + '</button>') + '</div>';
  }
  // D-463 E: the row already says "Blocked" in its title, so the line under it never says it again (a reason of just "Blocked" is dropped), and a block on the same nights as a stay is not a row at all (the stay row has them).
  function TC_blkText(l) { var d = l.from === l.to ? CS.dayLabel(l.from) : CS.dayLabel(l.from) + ' to ' + CS.dayLabel(l.to); return [d, l.why && l.why !== 'Blocked' ? l.why : '', l.note].filter(Boolean).join(', '); }
  function TC_agendaRow(e) {
    if (e.kind === 'stay') return TC_stayRow(e);
    if (e.kind === 'open') return '<div role="listitem"><button class="TC_ar TC_free" type="button" data-day="' + esc(e.day) + '" aria-haspopup="dialog">' + TC_day(e.from) + '<span class="TC_m"><b class="TC_nm">' + (e.nights === 1 ? 'Open night' : 'Open nights') + '</b><span>' + esc(A_nb(CS.dayLabel(e.from) + ' to ' + CS.dayLabel(e.to) + ', ' + CS.plural(e.nights, 'night') + ' free')) + '</span></span>' + ICON('chev', 's16') + '</button></div>';
    var l = e.line; // a block: its nights and the reason, in the words of the old Blocked nights list
    return '<div role="listitem"><button class="TC_ar TC_blk" type="button" data-day="' + esc(e.day) + '" aria-haspopup="dialog">' + TC_day(e.day) + '<span class="TC_m"><b class="TC_nm">' + (l.extra ? 'Blocked, extra nights' : 'Blocked') + '</b><span>' + esc(TC_blkText(l)) + '</span></span>' + ICON(l.extra ? 'alert' : 'lock', 's16') + '</button></div>';
  }
  function TC_agenda(p, ng, cg, m) { // 3.11.0 (board CalendarAfter): one card in time order; the last row is the older stays, when the month shown starts before them
    var list = CS.T_agendaGroups(staysOf(), p.today, 14, ng, cg, CS.blockedLines(p.calendar || [], p.today).filter(function (l) { return l.note !== 'same nights as the stay'; })), html = '', older = H_olderLine(m, p.today), row = older.indexOf('role="listitem"') > 0;
    if (!list.some(function (e) { return e.kind === 'stay'; })) { list = list.filter(function (e) { return e.kind !== 'open'; }); html = '<p class="sub" style="margin:0">Nothing is booked to arrive or leave in the next 14 days.</p>'; } // an empty window is not a list of open nights
    return html + (list.length || row ? '<div class="card glass list TC_list LC_next" role="list" aria-label="Next 14 days">' + list.map(TC_agendaRow).join('') + (row ? older : '') + '</div>' : '') + (row ? '' : older);
  }
  // One screen: the month, then the next 14 days (Now, Next, Later in time order; arrivals, departures, open and blocked nights), warnings, then the two full guest cards the Now and Next rows open.
  function calCalendar() {
    var p = state.payload, m = monthState(), ng = p.next_guest, cg = p.current_guest;
    var prevOk = !!monthStep(-1), nextOk = !!monthStep(1), kbody = state.calView === 'bookings' ? K_body(m) : null, grid = kbody != null ? '' : calendarGrid();
    var html = '<div class="calhdr K_hdr"><div class="K_nav"><button class="iconbtn" type="button" data-act="prev" aria-label="Previous month"' + (prevOk ? '' : ' disabled style="opacity:.35"') + '>' + ICON('back', 's24') + '</button><h2 class="dlg" aria-live="polite">' + esc(CS.monthTitle(m.y, m.m)) + '</h2><button class="iconbtn" type="button" data-act="next" aria-label="Next month"' + (nextOk ? '' : ' disabled style="opacity:.35"') + '>' + ICON('chev', 's24') + '</button></div>' +
      K_switch() + '</div>' + (state.calView === 'bookings' && kbody == null ? '<p class="help K_fail" role="status">The booking calendar could not load, so the month is shown.</p>' : '') + (kbody != null ? kbody + (R6_OFF ? '' : '<p class="help H_help" style="text-align:center;margin:8px 0 0">Tap a stay for the day. Swipe for the next month.</p>') : grid + legend() + (R6_OFF ? '' : '<p class="help H_help" style="text-align:center;margin:8px 0 0">Tap a day for who is staying. Swipe for the next month.</p>')) + H_bookedSlot(m);
    html = '<div class="H_calleft">' + html + '</div><div class="H_calright">';
    html += '<div class="sect" id="agenda"><h2 class="hd H_agendahd">Next 14 days</h2>' + TC_agenda(p, ng, cg, m) + '</div>';
    var wi = warningItems();
    if (wi.length || !R6_OFF) html += '<div class="sect" id="warnings"><span class="cap up">Warnings</span>' + (wi.length ? '<ul class="wlist W_one">' + wi.join('') + '</ul>' : '<div class="card glass"><p class="sub">No warnings today.</p></div>') + '</div>'; // 3.9.3: the Warnings card shows only when there is one
    if (ng || cg) html += '<div class="sect" id="TC_cards"><h2 class="hd H_agendahd">Guest cards</h2>' + (cg ? '<div class="stack">' + guestBlock(cg, 'house') + '</div>' : '') + (ng ? '<div class="stack">' + guestBlock(ng, 'next') + '</div>' : '') + '</div>'; // the cards are unchanged; the Now and Next rows and Today's Open card go to them
    return html + '</div>';
  }
  // The server sends stays from a week back. An earlier month shows what exists and says where the rest is; the days it cannot know are dashed, never "free".
  function H_olderLine(m, today) {
    var from = CS.H_dataFrom(today); if (m.y + '-' + (m.m < 10 ? '0' : '') + m.m + '-01' >= from) return ''; var he = H_hist[H_ymKey(m)]; if (he && he.st === 'ok') return ''; // the months before today-7 are loaded for owner and admin
    var l = CS.canSeeGuestContact(role()) ? A_hubLink('bookings/calendar') : null;
    if (!l) return '<p class="help H_older" style="text-align:center;margin:6px 0 0">' + esc('Stays before ' + CS.dayLabel(from) + ' are not shown here.') + '</p>';
    var inner = '<span class="mid"><span class="t">' + esc('Stays before ' + CS.dayLabel(from)) + '</span><span class="s">Open the admin dashboard</span></span><span class="chev">' + ICON(l.external ? 'ext' : 'chev', 's16') + '</span>'; // 3.11.0 (board CalendarAfter): the last row of the list
    return '<div class="H_older" role="listitem">' + (l.external ? ext(l.href, inner, 'rowi') : '<a class="rowi" href="' + esc(l.href) + '">' + inner + '</a>') + '</div>';
  }
  // The Notices view: weather with the rain watch, power and water notices, house items (owner and admin), how to add one. Cleaners never get Tell the guest, Resolve or the House list.
  // 3.11.0 (board NoticesAfter): one row per notice: icon, title, one line. Tell the guest is a text link in view; the rest (the original notice, Open on calendar, Mark handled, Go to) opens inside the row.
  function LC_nRow(key, tone, glyph, title, sub, tell, inside) {
    var head = B_lead(tone, glyph) + '<span class="mid"><span class="t">' + esc(title) + '</span>' + (sub ? '<span class="s">' + esc(sub) + '</span>' : '') + '</span>';
    return '<li class="LC_ni">' + (inside ? '<details class="TC_dis LC_det" data-tc="nt:' + esc(key) + '" data-def="0"' + (TC_isOpen('nt:' + key, false) ? ' open' : '') + '><summary class="rowi">' + head + '<span class="chev">' + ICON('chevdown') + '</span></summary><div class="LC_fb LC_in">' + inside + '</div></details>' : '<div class="rowi LC_still">' + head + '</div>') +
      (tell ? '<div class="LC_tell">' + tell + '</div>' : '') + '</li>';
  }
  function B_lead(tone, glyph) { return '<span class="lead LC_tl A_t-lc B_t-' + tone + '">' + ICON(glyph) + '</span>'; }
  function A_noticeRow(n) {
    var tell = n.tell && CS.canSeeGuestContact(role()), sub = String(n.sub || '').replace(/ \u00b7 /g, ', ').replace('Added by hand', 'added by hand').replace(', System', ''), long = n.detail && n.detail.length > 60;
    var ins = (long ? '<p class="help">' + esc(n.detail) + '</p>' : '') + (n.url || (n.date && !CS.isSupplies(role())) ? '<div class="LC_links">' + (n.url ? H_noticeLink(n.url) : '') +
      (n.date && !CS.isSupplies(role()) ? '<button class="LC_link" type="button" data-act="notice-cal" data-date="' + esc(n.date) + '">Open on calendar</button>' : '') + '</div>' : '');
    return LC_nRow(n.key, n.type === 'power' ? 'warn' : n.type === 'water' || n.type === 'rain' ? 'inf' : 'info', A_noticeIcon(n.type), n.title, [sub, long ? '' : n.detail].filter(Boolean).join('. '),
      tell ? '<button class="LC_link" type="button" data-act="notice-tell" data-nkey="' + esc(n.key) + '">Tell the guest</button>' : '', ins);
  }
  function A_houseRow(h) {
    var mgr = CS.canSeeGuestContact(role()), inv = h.kind === 'low_stock' ? A_hubLink('inventory') : null;
    var acts = (mgr && h.kind === 'finding' && h.id ? '<button class="LC_link" type="button" data-act="notice-resolve" data-id="' + esc(h.id) + '">' + V_word(h.id).label + '</button>' : '') +
      (h.kind === 'finding' ? '<a class="LC_link" href="#tasks">Go to Tasks</a>' : inv ? '<a class="LC_link" href="' + esc(inv.href) + '"' + (inv.external ? ' target="_blank" rel="noopener"' : '') + '>Go to Inventory</a>' : '');
    var check = h.title === 'System check' && h.detail; // the row says what is wrong, not the word System check
    return LC_nRow(h.key, 'info', h.kind === 'low_stock' ? 'box' : 'info', check ? h.detail : h.title, check ? 'System check' : h.detail || '', '', acts ? '<div class="LC_links">' + acts + '</div>' : '');
  }
  // Everything coming up, soonest first: the weather (one card), the dated notices, the undated ones, then the house items (owner and admin; the view already leaves them out for the rest).
  function LC_nItems() {
    var v = state.noticesAbsent ? null : A_notices(); if (!v) return [];
    return [{ k: 'weather', wx: true }].filter(function () { return !!v.weather; }).concat(v.list.filter(function (n) { return n.key !== 'rain-watch' || !v.weather; }).map(function (n) { return { k: n.group === 'other' ? 'other' : n.group, n: n }; }), v.mgr ? v.house.map(function (h) { return { k: 'house', h: h }; }) : []);
  }
  var LC_KINDS = [['weather', 'Weather'], ['power', 'Power'], ['water', 'Water'], ['house', 'House'], ['other', 'Other']];
  // The Filter sheet of a screen (boards FilterA, FilterOn): its groups, what is ticked and how many rows are left. Nothing ticked = everything.
  function LC_filterOf(kind) {
    if (kind === 'tfilter') {
      var T = state.tasks, l = T ? T.tasks.filter(function (t) { return t.status !== 'done' && A_taskPass(t, state.taskFilter, T.today); }) : [], on = state.taskOn;
      var left = l.filter(function (t) { return !on.blocks || A_taskPass(t, 'blocks'); }).length;
      return { on: on, n: left, word: CS.plural(left, 'task'), groups: [{ t: 'Show only', opts: [{ k: 'blocks', t: 'Blocks the next arrival', n: l.filter(function (t) { return A_taskPass(t, 'blocks'); }).length }] }] };
    }
    var it = LC_nItems(), no = state.noticeOn, v = A_notices(), any = CS.LC_onCount(no) > 0, m = it.filter(function (x) { return !any || no[x.k]; }).length;
    return { on: no, n: m, word: CS.plural(m, 'notice'), groups: [{ t: 'Kind', opts: LC_KINDS.filter(function (k) { return (k[0] !== 'house' || (v && v.mgr)) && (k[0] !== 'other' || it.some(function (x) { return x.k === 'other'; })); }).map(function (k) { return { k: k[0], t: k[1], n: it.filter(function (x) { return x.k === k[0]; }).length }; }) }] };
  }
  function LC_fSheet(S) { var f = LC_filterOf(S.kind); return CS.LC_filterHtml({ id: 'cs-h', title: 'Filter', groups: f.groups, on: f.on, show: 'Show ' + f.word, icon: ICON }); }
  function LC_fLink(kind) { var c = CS.LC_onCount(LC_filterOf(kind).on); return '<button class="LC_link" type="button" data-act="' + kind + '" aria-haspopup="dialog">' + ICON('filter', 's16') + 'Filter' + (c ? '<span class="LC_badge num" aria-hidden="true">' + c + '</span><span class="sr">' + esc(c + ' on') + '</span>' : '') + '</button>'; }
  function LC_fShowing(kind) {
    var f = LC_filterOf(kind), names = []; f.groups.forEach(function (g) { g.opts.forEach(function (o) { if (f.on[o.k]) names.push(o.t.toLowerCase()); }); });
    return names.length ? '<div class="LC_showing" role="status"><span>Showing <b>' + esc(CS.R5_and(names)) + '</b>, ' + esc(f.word) + '</span><button class="LC_link" type="button" data-act="lf-clear" data-kind="' + kind + '">Clear</button></div>' : '';
  }
  function LC_fAct(a, t) {
    var S = state.sheet, k = S ? S.kind : t.getAttribute('data-kind'); if (k !== 'nfilter' && k !== 'tfilter') return;
    if (a === 'lf-close' || a === 'lf-show') { closeSheet(); return; }
    var on = k === 'tfilter' ? state.taskOn : state.noticeOn, key = t.getAttribute('data-k') || '';
    if (a === 'lf-clear') Object.keys(on).forEach(function (x) { delete on[x]; }); else if (on[key]) delete on[key]; else on[key] = true;
    if (k === 'tfilter') renderTasks(); else if (current === 'calendar') renderCalendar();
    if (!S) { var b = document.querySelector('[data-act="' + k + '"]'); if (b && b.focus) b.focus(); return; }
    drawSheet(); sheetLive('Showing ' + LC_filterOf(k).word); var f = a === 'lf-tick' ? document.querySelector('#cs-body [data-k="' + key + '"]') : $('cs-h'); if (f && f.focus) f.focus();
  }
  // Where the notices come from: a plain link for every role (https facebook.com only, validated in lib), and an opt-in panel of the page's latest posts.
  var fbCarry = false; // true while renderCalendar is carrying the live frame node over: the new markup then holds an empty box, so no second request starts
  var SRC_WORD = { water: 'GSCWD', power: 'SOCOTECO II' };
  function A_sourceRow(kind, url) { // 3.11.0 (board NoticesAfter): a plain row under Check the sources
    return '<a class="rowi" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer"><span class="mid"><span class="t">' + SRC_WORD[kind] + ' page</span><span class="s">Opens Facebook in a new tab</span></span><span class="chev">' + ICON('ext', 's16') + '</span></a>';
  }
  // Never loaded by itself (data cost, and a third-party frame); never in demo; never cached by the service worker.
  function A_fbPanel(page) {
    if (!state.fbOpen) return '<button class="rowi" type="button" data-act="fb-show"><span class="mid"><span class="t">Show the latest GSCWD posts</span></span><span class="chev">' + ICON('chevdown') + '</span></button>';
    var carried = fbCarry;
    var cap = 'From GSCWD’s Facebook page.' + (CS.canSeeGuestContact(role()) ? ' To add one to the calendar, send the post link to Cassy.' : '');
    var body = '';
    if (DEMO) body = '<p class="sub" style="margin:0">Demo: the live posts are not loaded here.</p>';
    else { var url = CS.A_fbPluginUrl(page, Math.min(500, (window.innerWidth || 360) - 32)); if (url) body = '<div class="A_fbbox" id="A_fbbox">' + (carried ? '' : '<iframe title="Latest GSCWD posts" loading="lazy" referrerpolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-popups" src="' + esc(url) + '"></iframe>') + '</div>'; }
    return '<div class="LC_fbp" role="group" aria-label="Latest GSCWD posts">' + body + '<p class="help" style="margin:0">' + esc(cap) + '</p><button class="LC_link" type="button" data-act="fb-hide">Hide the posts</button></div>';
  }
  // The Notices weather card when notices_v1 has no weather: the Home reading (current conditions and its age only, never hourly bars or a rain watch), else a plain line. Both open the forecast.
  function H_wxCard() {
    var w = state.payload && state.payload.weather, c = w && w.current, chev = '<span class="chev">' + ICON('chev') + '</span>';
    if (c && c.temp != null) return '<section class="card glass A_card" aria-label="Weather"><a class="row-wrap H_wxlink" href="#weather" style="gap:14px" aria-label="Open the forecast"><span class="A_temp">' + Math.round(+c.temp) + '°</span><span class="mid"><span class="t">' + esc(c.description || 'Weather') + '</span><span class="s">' + (w.fetched_at ? 'as of ' + esc(CS.H_clock12(w.fetched_at)) + ', ' : '') + 'tap for the forecast</span></span>' + chev + '</a></section>';
    return '<section class="card glass A_card" aria-label="Weather"><a class="row-wrap H_wxlink" href="#weather" style="gap:14px" aria-label="Open the forecast"><span class="mid"><span class="t">The forecast is not available right now</span><span class="s">It comes back by itself. Tap to open the forecast.</span></span>' + chev + '</a></section>';
  }
  function calNotices() {
    var v = A_notices();
    if (state.noticesAbsent) return CS.isSupplies(role()) ? '<div class="card glass"><p class="sub">Notices are not set up yet. Brownouts and the weather still show on Today.</p></div>' : '<div class="card glass"><p class="sub">Notices are not set up yet. Brownouts and the weather still show under Stays, in Warnings.</p><a class="btn btn-secondary btn-sm" href="#calendar/warnings" style="margin-top:10px">See warnings</a></div>';
    if (!v) return state.noticesLoading ? '<div class="stack"><div class="skel" style="height:120px"></div><div class="skel" style="height:96px"></div></div>' : '<div class="errbox" role="alert">' + ICON('alert') + '<span>No connection. <button class="btn btn-ghost btn-sm" type="button" data-act="refresh">Try again</button></span></div>';
    // 3.11.0 (board NoticesAfter): how many are coming up, Filter and Add as text links, then one list, soonest first, and the source pages at the end.
    var it = LC_nItems(), on = state.noticeOn, any = CS.LC_onCount(on) > 0, mgr = CS.canSeeGuestContact(role()), show = function (k) { return !any || !!on[k]; }, html;
    html = '<div class="LC_nbar"><span class="LC_cnt">' + esc(it.length + ' coming up') + '</span>' + LC_fLink('nfilter') + (mgr ? '<button class="LC_link" type="button" data-act="notice-add-open" data-date="' + esc(state.payload.today) + '" aria-label="Add a notice">' + ICON('plus', 's16') + 'Add</button>' : '') + '</div>' + LC_fShowing('nfilter');
    if (show('weather')) html += v.weather ? LC_wxCard(v.weather) : H_wxCard();
    var rows = it.filter(function (x) { return !x.wx && show(x.k); }).map(function (x) { return x.n ? A_noticeRow(x.n) : A_houseRow(x.h); }).join('');
    if (rows) html += '<ul class="card glass list LC_nl" role="list" aria-label="Notices">' + rows + '</ul>';
    else html += '<div class="card glass"><p class="sub">' + (any ? 'No notices of this kind right now.' : 'No other notices right now.') + '</p></div>';
    if (v.sources.power || v.sources.water) html += '<h2 class="hd LC_h2">Check the sources</h2><div class="card glass list LC_src">' + (v.sources.power ? A_sourceRow('power', v.sources.power) : '') + (v.sources.water ? A_sourceRow('water', v.sources.water) + A_fbPanel(v.sources.water) : '') + '</div>';
    return html;
  }
  // The weather card of the Notices view: when it rains, what to do, and the chance by hour as one row of bars (the likely hours are strong). Opens the forecast.
  function LC_wxCard(W) {
    var now = W.temp + '\u00b0' + (W.condition ? ', ' + W.condition.charAt(0).toLowerCase() + W.condition.slice(1) : ''), hot = function (h) { return h.pct >= 60; };
    return '<section class="card glass LC_wx" aria-label="Weather"><a class="rowi H_wxlink" href="#weather">' + B_lead('inf', W.watch ? 'rain' : 'cloud') + '<span class="mid"><span class="t">' + esc(W.watch ? W.watch.text.replace(/^Rain watch/, 'Rain likely') + ' today' : now) + '</span><span class="s">' +
      esc(W.watch ? now + '. Close the windows and bring in anything drying outside' : [W.rain != null ? W.rain + '% chance of rain' : '', W.aqi != null ? 'air quality ' + W.aqi : ''].filter(Boolean).join(', ')) + '</span></span><span class="chev">' + ICON('chev') + '</span></a>' +
      (W.hours.length ? '<div class="LC_bars" role="img" aria-label="' + esc('Chance of rain by hour: ' + W.hours.map(function (h) { return h.label + ' ' + h.pct + '%'; }).join(', ')) + '">' + W.hours.map(function (h) { return '<div aria-hidden="true"><i class="' + (hot(h) ? 'on' : '') + '" style="height:' + Math.max(4, Math.round(h.pct * 0.42)) + 'px"></i><span class="num">' + esc(h.label.split(' ')[0]) + '</span></div>'; }).join('') + '</div>' : '') +
      '<p class="help LC_wxf">' + esc((W.hours.length ? 'Chance of rain by hour' : 'Forecast') + (W.source ? ', ' + W.source : '') + (W.fetched_at ? ', as of ' + CS.H_clock12(W.fetched_at) : '')) + '</p></section>';
  }
  var E_tabFocus = false;
  // The one-time peek of the month grid (24 px right and back over 360 ms, once per visit) tells a person the grid moves; a title fade shows a month swipe landed.
  function H_calHints(el) {
    var cal = el.querySelector && el.querySelector('.cal'); if (!cal || !cal.classList) return;
    if (state.H_fade) { state.H_fade = false; cal.classList.add('H_fade'); }
    else if (!state.H_peekedCal && state.calTab === 'calendar' && !E_reduced()) { state.H_peekedCal = true; cal.classList.add('H_peek'); }
  }
  function renderCalendar() {
    var el = $('v-calendar'), head = appbar({ title: 'Calendar', refresh: true, back: CS.isSupplies(role()) ? '#home' : '' }); // a tab screen: no Back arrow, like Tasks and More; 3.9.0: supplies has no Calendar tab, so Back goes to Today
    if (!state.payload) { el.innerHTML = head + '<div class="screen">' + (state.error ? errBanner() : loadingBlock()) + '</div>'; return; }
    var tab = state.calTab;
    var keepFb = state.fbOpen && tab === 'notices' && el.querySelector ? el.querySelector('#A_fbbox') : null; if (keepFb && keepFb.parentNode) keepFb.parentNode.removeChild(keepFb); else keepFb = null;
    fbCarry = !!keepFb;
    var inner = head + '<div class="screen">' + errBanner() + calTabs(tab) + '<div class="E_tabbody" data-F-tab="' + tab + '">' + (tab === 'notices' ? calNotices() : calCalendar()) + '<div class="help" style="text-align:center;margin-top:14px">Updated ' + esc(CS.agoLabel(state.payload.generated_at)) + '</div></div></div>';
    fbCarry = false;
    el.innerHTML = inner;
    if (E_tabFocus) { E_tabFocus = false; var ct = el.querySelector && el.querySelector('.LC_tabs a[aria-current="page"]'); if (ct && ct.focus) ct.focus(); } // an arrow key moved the view: focus follows it
    if (keepFb) { var fresh = el.querySelector('#A_fbbox'); if (fresh && fresh.parentNode) fresh.parentNode.replaceChild(keepFb, fresh); }
    loadIdPhotos(el); A_loadFaces(el); R5_signFaces(el); H_calHints(el); // 3.4.89: the Now and Next faces need the same signed-URL load as Today
    if (tab === 'calendar') H_calLoads(monthState());
  }

  // ---------------------------------------------------------------- day and warning sheets (s77): the .sheet/.scrim pattern of the iOS hint.
  // One sheet element, made once; its content is redrawn from state.sheet so a reload under it keeps it current. The status line lives
  // outside the redrawn part so screen readers hear "Note added" and errors.
  function sheetEls() {
    var sh = $('cal-sheet');
    if (!sh) {
      var sc = document.createElement('div'); sc.className = 'scrim'; sc.id = 'cal-scrim'; sc.addEventListener('click', E_tryClose); document.body.appendChild(sc);
      sh = document.createElement('div'); sh.className = 'sheet calsheet'; sh.id = 'cal-sheet'; sh.setAttribute('role', 'dialog'); sh.setAttribute('aria-modal', 'true');
      sh.setAttribute('aria-labelledby', 'cs-h'); sh.setAttribute('aria-hidden', 'true');
      sh.innerHTML = '<div class="E_grab" aria-hidden="true"></div><div class="sr" id="cs-live" role="status" aria-live="polite"></div><div id="cs-body"></div>'; document.body.appendChild(sh);
    }
    return { sheet: sh, scrim: $('cal-scrim') };
  }
  function openSheet(kind, key) {
    var opener = document.activeElement;
    state.sheet = { kind: kind, key: key, view: current, opener: opener, form: { kind: 'brownout', label: '' }, busy: false, err: '', msg: '', missing: false };
    if (kind === 'day' && window.R_Payments) window.R_Payments.forget(); // each opening of a day reads its payments again
    var e = sheetEls(); $('cs-live').textContent = ''; drawSheet();
    e.sheet.classList.add('on'); e.sheet.setAttribute('aria-hidden', 'false'); e.scrim.classList.add('on'); e.scrim.setAttribute('data-F-kind', kind);
    var appEl = $('app'); if (appEl && appEl.setAttribute) appEl.setAttribute('inert', ''); // the sheet says aria-modal: what is behind it cannot be tabbed to or read
    var h = kind === 'add' ? $('t-title') : kind === 'nadd' ? $('n-title') : kind === 'tiers' && key ? $('tg-' + key) || $('cs-h') : $('cs-h'); if (h) h.focus();
  }
  function closeSheet() {
    var S = state.sheet; if (!S) return; state.sheet = null;
    var appEl = $('app'); if (appEl && appEl.removeAttribute) appEl.removeAttribute('inert');
    var e = sheetEls(), attr = S.kind === 'day' ? 'data-day' : S.kind === 'warn' ? 'data-warn' : 'data-act', who = S.kind === 'stay' && S.uid ? S.uid : null;
    e.sheet.classList.remove('on'); e.sheet.setAttribute('aria-hidden', 'true'); e.scrim.classList.remove('on');
    var want = S.kind === 'add' ? 'task-add-open' : S.kind === 'nadd' ? 'notice-add-open' : S.kind === 'news' ? 'whatsnew' : S.kind === 'attn' ? 'attn-open' : S.kind === 'checks' ? 'checks-open' : S.kind === 'gname' ? 'gname-open' : S.kind === 'sphones' ? 'sphones-open' : S.kind === 'ask' ? 'ask-open' : S.kind === 'ireqno' ? 'ireq-no' : S.kind === 'greq' ? 'greq-open' : S.kind === 'edadd' ? 'ed-add' : S.key;
    E_sheetReset(e.sheet, e.scrim);
    var back = Array.prototype.filter.call(document.querySelectorAll('[' + attr + ']'), function (b) { return b.getAttribute(attr) === want && (!who || b.getAttribute('data-uid') === who); })[0]; // a stay sheet goes back to the opener of THAT stay
    if (back) back.focus(); else if (S.opener && S.opener.isConnected !== false && S.opener.focus && S.opener !== document.body) S.opener.focus(); // back to what opened it
    if (S.kind === 'gname' || S.kind === 'sphones') GN_focusBack(); // the Needs action card may be folded: focus must not stay in the closed sheet
  }
  // Escape and a tap on the scrim never throw away something typed: they say how to leave, and keep the focus where the person was typing
  function E_keep() {
    var S = state.sheet; if (!S) return; var ae = document.activeElement && document.activeElement.id;
    S.hint = 'Close with the Close button to discard what you typed.'; sheetLive(S.hint); drawSheet(); var f = ae ? $(ae) : null; if (f && f.focus) f.focus();
  }
  function E_tryClose() { if (!state.sheet) return; if (E_dirty()) E_keep(); else closeSheet(); }
  function sheetLive(msg) { var l = $('cs-live'); if (l) l.textContent = msg || ''; }
  function findWarn(key) { return ((state.payload && state.payload.warnings) || []).filter(function (w) { return warnKey(w) === key; })[0] || null; }
  function role() { return state.access && state.access.role; }
  // 3.11.0 (board DayAfter): the day in this order: the Airbnb block, who leaves, the cleaning and who arrives, the guest's facts, one large button, then rows. Only a problem is coloured. No role without money gets an amount.
  function LC_dayStay(st, what, hold) {
    var T = A_houseT(), end = what === 'Arrives' ? 'in' : 'out', uid = H_stayUid(st), tp, nm, src = CS.sourceLabel(st.source), n = st.nights != null ? st.nights : CS.daysBetween(st.checkin_date, st.checkout_date);
    if (uid && (R5_mgr() || A_stayGuest(uid))) R5_needPeople(uid); // 3.11.0: the team is answered for the stay in the house and the next one
    tp = R5_top({ uid: uid, guest_name: st.guest_name }); nm = tp.name;
    var turn = what !== 'Staying', ft = turn ? CS.FT_chips(st, end, T) : [], tm = end === 'in' ? CS.fmtTime(st.checkin_time) || T.inLabel : CS.fmtTime(st.checkout_time) || T.outLabel;
    var sub = (turn ? [tm, CS.plural(n, 'night')] : [CS.R6B_range(st.checkin_date, st.checkout_date), CS.plural(n, 'night')]).concat(src || []).join(', ') + (hold && hold.door_code === true ? '. Door code set' : '');
    var inner = B_lead('info', what === 'Checks out' ? 'logout' : what === 'Arrives' ? 'door' : 'house') + '<span class="mid"><span class="t">' + esc(nm + (what === 'Checks out' ? ' leaves' : what === 'Arrives' ? ' arrives' : ' is staying')) + '</span>' + tp.tag + '<span class="s num">' + esc(sub) + '</span>' + (CS.R5_compLine(tp.v) ? PP_co(tp.v).replace(/<(\/?)div/g, '<$1span') : '') + (tp.v ? PP_by(tp.v).replace(/<(\/?)p\b/g, '<$1span') : '') +
      ft.map(function (c) { return '<span class="s LC_warn">' + esc(c.text.replace(' \u00b7 ', ', ')) + '</span>'; }).join('') + (turn && CS.FT_airFee(st, end, T) && FT_staff() ? '<span class="s FT_fee">Fee collected by Airbnb</span>' : '') +
      (st.rows.length > 1 ? '<span class="s">' + esc(st.rows.length + ' bookings for this guest, shown as one stay') + '</span>' : '') + '</span>';
    return '<div class="DS_stay" role="group" aria-label="' + esc(what + ': ' + nm) + '">' + LC_stayTap(uid, inner) + '</div>';
  }
  // a tap on a stay opens the same sheet as its Edit booking (owner, admin) or Who is staying (the cleaner, for the two stays the server answers for); anyone else gets a plain row
  function LC_stayTap(uid, inner) {
    var b = H_bkOk() && uid ? H_editBtn(uid, 'rowi') : ''; if (!b) return '<div class="rowi LC_still">' + inner + '</div>';
    return b.replace(/>[\s\S]*(<\/(?:a|button)>)$/, function (m, end) { return '>' + inner + '<span class="chev">' + ICON('chev') + '</span>' + end; });
  }
  function LC_kv(k, v, bad) { return '<div class="LC_kv"><dt>' + esc(k) + '</dt><dd class="num' + (bad ? ' LC_warn' : '') + '">' + esc(v) + '</dd></div>'; }
  function LC_plainRow(attrs, t, s2) { return '<button class="rowi" type="button" ' + attrs + '><span class="mid"><span class="t">' + esc(t) + '</span>' + (s2 ? '<span class="s num">' + esc(s2) + '</span>' : '') + '</span><span class="chev">' + ICON('chev') + '</span></button>'; }
  function LC_dayFold(key, t, s2, body) { return '<details class="TC_dis LC_det" data-tc="' + key + '" data-def="0"' + (TC_isOpen(key, false) ? ' open' : '') + '><summary class="rowi"><span class="mid"><span class="t">' + esc(t) + '</span>' + (s2 ? '<span class="s num">' + esc(s2) + '</span>' : '') + '</span><span class="chev">' + ICON('chevdown') + '</span></summary><div class="LC_fb">' + body + '</div></details>'; }
  // ---- Unit status (unit/UN_unit.js): the line on the staff guest card, the Unit row on the admin Today, the taps on the guest cards. '' on a server without it.
  var UN_init = false;
  function UN() {
    var U = window.UN_Unit; if (!U || !state.access || !/^(owner|admin|cleaner)$/.test(role() || '')) return null;
    if (!UN_init) { UN_init = true; U.init({ rpc: function (n, a) { return sb.rpc(n, a); }, role: role, toast: toast, haptic: E_vibe, ha: function () { if (!M_mgr()) return ''; S7_loadContact(); return HA_url(); }, redraw: function () { if (current === 'home') renderHome(); else if (current === 'more') renderMore(); }, watching: function () { return current === 'home' || current === 'unit'; } }); }
    return U;
  }
  function UN_in(html, x) { return !x ? html : /<\/section>$/.test(html) ? html.slice(0, -10) + x + '</section>' : html + '<div class="F_span">' + x + '</div>'; } // inside the guest card; a card that is one link gets it under it
  // ---- Door codes (doorcode/DC_door.js, draft, not live): the card on the day, the cleaner's door step, one Needs you row per stay and the ready ring.
  // With no module, or a server without the door code functions, every hook answers undefined and the old rows (Set the door code in Cassy) stay. Switched off = nothing.
  var DC_init = false;
  function DC() {
    var D = window.DC_Door; if (!D || !state.access) return null;
    if (!DC_init) { DC_init = true; D.init({ rpc: function (n, a) { return sb.rpc(n, a); }, from: DEMO ? null : function (t) { return sb.from(t); }, demo: DEMO, role: role, redraw: R5_redraw, toast: toast, copy: copyText, haptic: E_vibe, today: function () { return state.payload && state.payload.today; }, propertyId: pid, house: DC_house, fold: LC_dayFold, roleWord: CS.RC_roleWord }); }
    return D;
  }
  function DC_house() { var T = A_houseT(), h = { checkin_time: T.inLabel, checkout_time: T.outLabel }; (CS.COMMON_LINKS || []).forEach(function (l) { if (l && l.url) h[l.id === 'guide' ? 'guide_link' : l.id === 'nav' ? 'maps_link' : l.id === 'site' ? 'booking_link' : l.id] = l.url; }); return h; }
  function DC_stay(st) { return { uid: H_stayUid(st), first: String(st.guest_name || 'Guest').trim().split(/\s+/)[0], checkin_date: st.checkin_date, checkout_date: st.checkout_date, checkin_time: st.checkin_time, checkout_time: st.checkout_time, source: st.source }; }
  function DC_v(g) { var D = DC(), u = g ? H_stayUid(g) : ''; if (!D || !u || !CS.canSeeGuestContact(role())) return undefined; var v = D.ready(u); return v ? v : D.off(u) ? null : undefined; } // undefined = not known (the old way), null = switched off
  // 3.11.12 (owner 24 Dec, "Build it as drawn"): one Door code row on the Now and Next guest cards, owner and admin only (DC_v's rule); the digits in the code pill,
  // the state under them; tap opens the stay's day at the Door code card. '' = no row (other roles, switched off, not on this server, still loading).
  // 3.11.12 (owner 24 Dec, "staff should also see the door code"): the cleaner role gets the same row, view only (DC_Door.peek: the server answers the stay in the
  // house now and the next arrival only); the tap opens the stay's day, which shows the cleaner no owner controls (the Test step on its day).
  function DC_gline(g) {
    var D = DC(), u = g ? H_stayUid(g) : '', cl = role() === 'cleaner', x; if (!D || !u) return '';
    if (cl) { if (!D.peek) return ''; x = D.peek(u, DC_stay(g)); } else { if (!D.guest || !CS.canSeeGuestContact(role())) return ''; D.stay(u, DC_stay(g)); x = D.guest(u); }
    if (!x) return '';
    var spoken = x.code ? 'Door code ' + x.code.split('').join(' ') + ', ' : 'Door code, ';
    return '<a class="G5_row DC_gl" href="#calendar/' + esc(g.checkin_date) + '" aria-label="' + esc(spoken + x.word + (cl ? '. Open the day' : '. Open the Door code card')) + '"><span class="G5_ic" aria-hidden="true">' + ICON('lock', 's16') + '</span><span class="G5_t">Door code</span>' +
      (x.code ? '<span class="DC_pill DC_psm DC_glp' + (x.muted ? ' DC_glm' : '') + ' num" aria-hidden="true">' + esc(x.code) + '</span>' : '') + '<span class="DC_glw" aria-hidden="true"><span class="DC_mk DC_' + x.tone + '">' + ICON(x.ic, 's16') + '<span>' + esc(x.word) + '</span></span></span><span class="G5_chev" aria-hidden="true">' + ICON('chev', 's16') + '</span></a>';
  }
  function DC_nyRows() {
    var D = DC(), p = state.payload; if (!D || !p || !/^(owner|admin)$/.test(role() || '')) return []; var seen = {};
    var list = [p.next_guest, p.current_guest].concat(p.calendar || []).filter(function (x) { var u = x && x.status !== 'blocked' && x.guest_name ? H_stayUid(x) : ''; if (!u || seen[u]) return false; seen[u] = 1; return true; });
    return D.rows(list.map(function (x) { var o = DC_stay(x); o.roomReady = V7_unitReady(x); return o; }));
  }
  // door_code_safeguards: a booking that dropped off the calendar keeps its door code; one Needs you row per kept code, owner and admin only, with its own answer
  // (the stay is no longer on the calendar, so no day card can show it). DC_Door.missing() is [] on a server without the safeguards.
  function DC_missRows() { var D = DC(); return D && D.missing && /^(owner|admin)$/.test(role() || '') ? D.missing() : []; }
  // 3.11.13 (owner 25 Dec, "Build with both picks"): one row per question (a missing booking: Keep code / Remove code here; a check-out held for a recent use:
  // Remove code only, it ends by itself (owner 25 Dec 08:17); and
  // See checked in, last code use and sensor; a held change opens its day). DC_Door draws the row with the app's own tile.
  function DC_missHtml() { var D = DC(); return DC_missRows().map(function (r) { return D.rowHtml(r, B_tile); }).join(''); }
  function DC_nyHtml() { return DC_missHtml() + DC_nyRows().map(function (r) { return '<li class="B_row H_attrow" data-bkey="door:' + esc(r.uid) + '"><button class="rowi" type="button" data-act="notice-cal" data-date="' + esc(r.date) + '">' + B_tile('warn', 'lock') + '<span class="mid"><span class="t">' + esc(r.title) + '</span><span class="s">' + esc(r.sub) + '</span></span><span class="chev">' + ICON('chev') + '</span></button></li>'; }).join(''); }
  function daySheet(S) {
    var p = state.payload, ds = dayStatusOf(S.key), canFlag = CS.canFlagDays(role()), T = A_houseT(), main = ds.stay || ds.out;
    var old = S.key < CS.H_dataFrom(p.today) && ds.primary === 'free' && !ds.out && !ds.arrive && !H_histOk(S.key), turn = ds.out || ds.arrive;
    var html = '<h2 class="ttl" id="cs-h" tabindex="-1">' + esc(CS.dayShort(S.key)) + '</h2>';
    if (ds.primary !== 'booked') html += '<p class="LC_why"><b>' + (ds.primary === 'blocked' ? 'Blocked' : old ? 'Not shown here' : 'Free') + '</b>' + (ds.why ? '. ' + esc(ds.why) : '') + (turn || old ? '' : '. No turnover this day.') + '</p>';
    if (ds.clash.length) html += '<div class="errbox" role="alert" style="margin-top:8px">' + ICON('alert') + '<span>' + esc('Clash. Two different guests on this night: ' + ds.clash.map(function (s) { return (s.guest_name || 'Guest') + ' (' + CS.stayDates(s) + ')'; }).join(', ') + '. One booking needs to move.') + '</span></div>' +
      ds.clashIn.map(function (s) { return '<p class="sub num" style="margin:8px 0 0"><b>' + esc('Second arrival: ' + (s.guest_name || 'Guest')) + '</b>, ' + esc(CS.stayDates(s)) + '</p>'; }).join('');
    html += H_recDayLine(ds);
    var raw = ds.stay ? H_readyRaw(ds.stay) : null, rd = raw ? H_readyOf(raw, ds.stay) : null;
    if (main) {
      var bar = ds.arrive && ds.stay ? V7_timeHtml({ checkin_date: S.key, checkin_time: ds.stay.checkin_time }, state.layout === 'staff', ds.out ? { guest_name: ds.out.guest_name, checkout_time: ds.out.checkout_time } : null) : ''; // 3.5.2: the same Out, Clean, In bar as the Next card
      var cOut = CS.fmtTime(ds.out && ds.out.checkout_time) || T.outLabel, cIn = CS.fmtTime(ds.arrive && ds.stay && ds.stay.checkin_time) || T.inLabel, cSub = ds.arrive ? cOut + ' to ' + cIn : 'From ' + cOut;
      var clean = !turn ? '' : bar ? '<details class="TC_dis LC_det" data-tc="dayclean" data-def="0"' + (TC_isOpen('dayclean', false) ? ' open' : '') + '><summary class="rowi">' + B_lead('info', 'sparkles') + '<span class="mid"><span class="t">Cleaning</span><span class="s num">' + esc(cSub) + '</span></span><span class="chev">' + ICON('chevdown') + '</span></summary><div class="LC_fb">' + bar + '</div></details>'
        : '<div class="rowi LC_still">' + B_lead('info', 'sparkles') + '<span class="mid"><span class="t">Cleaning</span><span class="s num">' + esc(cSub) + '</span></span></div>';
      html += '<h3 class="LC_lbl">' + (ds.turnover ? 'Turnover day' : ds.arrive ? 'Arrival day' : ds.out ? 'Check-out day' : 'Staying') + '</h3><div class="card glass list LC_dcard">' + (ds.out ? LC_dayStay(ds.out, 'Checks out') : '') + clean + (ds.stay ? LC_dayStay(ds.stay, ds.arrive ? 'Arrives' : 'Staying', rd) : '') + '</div>';
      if (ds.stay && ds.block) html += '<p class="help LC_pad">Also held on the calendar: ' + esc(ds.blockWhy) + '</p>';
    }
    // the guest's facts (owner and admin; money only where Payments draws it today)
    var f = main ? LC_payFacts(main) : null, ok = f && f.state === 'ok', kv = '', idUid = ds.stay && ds.stay.uid ? ds.stay.uid : '';
    if (ok) {
      if (f.paid != null) kv += LC_kv('Paid', A_peso(f.paid) + (f.total != null ? ' of ' + A_peso(f.total) : ''));
      if (f.credit > 0) kv += LC_kv('Credit', A_peso(f.credit)); else if (f.owed != null) kv += LC_kv('Still owed', f.owed > 0 ? A_peso(f.owed) : 'Nothing', f.owed > 0);
      kv += f.deposit > 0 ? LC_kv('Deposit', A_peso(f.deposit) + ' held') : LC_kv('Deposit', A_peso(f.depositAsk) + (f.depositDue ? ', due ' + CS.dayLabel(f.depositDue) : ', not on record'), true);
    }
    var idOn = ok && f.idOn != null ? f.idOn : rd && ds.arrive ? rd.id : null; if (idOn != null) kv += LC_kv('Guest ID', idOn ? 'On file' : 'Not added yet', !idOn);
    var dcU = ds.stay && ds.stay.checkout_date >= p.today ? H_stayUid(ds.stay) : '', dcH = dcU && DC() ? DC().day(dcU, DC_stay(ds.stay)) : null; // door codes (draft): the Door code card; null = not on this server, the old rows stay
    // 3.11.13: on a check-out day with nobody arriving, the departing guest's card while a question waits on its code (a check-out held for a recent use)
    // 3.11.15 review fix: on a turnover day the departing guest's still-open card is drawn beside the arriving one, and a past check-out day shows it too
    var dcX = '';
    if (ds.out && DC() && DC().dayOut) { var dcO = H_stayUid(ds.out); if (dcO && dcO !== dcU) { var dcLo = !!dcU || ds.out.checkout_date < p.today, dcQ = DC().dayOut(dcO, DC_stay(ds.out), dcLo); if (dcQ) { if (dcU) dcX = dcQ; else { dcU = dcO; dcH = dcQ; } } } }
    if (dcH == null && rd && ds.arrive && rd.door_code === false) kv += LC_kv('Door code', 'Not set yet', true);
    if (f && f.state === 'loading') html += '<p class="help LC_pad" role="status">Loading the payments\u2026</p>';
    if (kv) html += '<h3 class="LC_lbl">' + esc(main.guest_name || 'Guest') + '</h3><dl class="card glass LC_kvs">' + kv + '</dl>';
    if (dcX) html += dcX;
    if (dcH) html += dcH;
    var recRun = H_recRun(S.key, ds), big = '', rows = '';
    if (ok) big = '<button class="btn btn-primary btn-block LC_big" type="button" data-rp="add" data-booking="' + esc(f.id) + '">Add payment</button>';
    if (H_recOk() && S.key >= p.today && ds.primary !== 'booked') {
      var rec = 'type="button" data-act="record-open" data-checkin="' + esc(recRun.from) + '" data-checkout="' + esc(recRun.to) + '" aria-label="Log a booking for these dates"';
      if (big) rows += '<button class="rowi" ' + rec + '><span class="mid"><span class="t">Log a booking</span><span class="s">For a guest who booked through Facebook, by phone or in person</span></span><span class="chev">' + ICON('chev') + '</span></button>';
      else big = '<button class="btn btn-primary btn-block LC_big" ' + rec + '>Log a booking</button><p class="help LC_pad">For a guest who booked through Facebook, by phone or in person.</p>';
    }
    html += big;
    if (ok && f.idHtml) rows += '<div class="LC_idrow">' + f.idHtml + '</div>';
    else if (!(f && f.state === 'loading') && idOn === false && idUid && canAddDetails()) rows += '<a class="rowi" href="./guest/?for=id#' + encodeURIComponent(idUid) + '"><span class="mid"><span class="t">Add ID photo</span></span><span class="chev">' + ICON('chev') + '</span></a>';
    if (dcH == null && rd && ds.arrive && rd.door_code === false) rows += '<div class="LC_tgrow">' + tgA(LINKS.tgOps, '<span class="mid"><span class="t">Set the door code in Cassy</span></span><span class="chev">' + ICON('ext', 's16') + '</span>', 'rowi') + '</div>';
    var pay = H_payBlocks([ds.out, ds.stay]);
    if (pay && !(f && f.state === 'loading')) rows += LC_dayFold('daypay', 'Payments and receipts', ok ? (f.count ? f.count + ' so far' + (f.last ? ', ' + [f.last.method, f.last.day ? CS.dayLabel(f.last.day) : ''].filter(Boolean).join(' ') : '') : 'None yet') : f && f.state === 'fail' ? 'Could not load' : '', pay);
    var eu = main ? H_stayUid(main) : '', eb = H_bkOk() && eu ? H_editBtn(eu, 'rowi') : '';
    if (eb) rows += LC_stayTap(eu, '<span class="mid"><span class="t">' + (role() === 'cleaner' ? 'Who is staying' : 'Edit booking') + '</span></span>');
    var nd = CS.A_noticeDay(A_notices(), S.key).filter(function (n) { return !n.fromFlag; }); // a hand-added flag already has its own line under Also on this day
    var nh = nd.length ? '<h3 class="LC_lbl">Notices</h3><ul class="card glass list LC_nl" role="list">' + nd.map(function (n) {
      return LC_nRow('d-' + n.key, n.type === 'power' ? 'warn' : n.type === 'water' ? 'inf' : 'info', A_noticeIcon(n.type), n.title, String(n.sub || '').replace(/ \u00b7 /g, ', '),
        n.tell && CS.canSeeGuestContact(role()) ? '<button class="LC_link" type="button" data-act="notice-tell" data-nkey="' + esc(n.key) + '">Tell the guest</button>' : '', (n.detail ? '<p class="help">' + esc(n.detail) + '</p>' : '') + (n.url ? '<div class="LC_links">' + H_noticeLink(n.url) + '</div>' : ''));
    }).join('') + '</ul>' : '';
    var fl = ds.flags.filter(function (f) { return f.source === 'manual' || !CS.A_flagDup(f, nd); });
    if (fl.length) nh += '<h3 class="LC_lbl">Also on this day</h3><ul class="card glass list LC_nl" role="list">' + fl.map(function (f) {
      var lbl = f.label && f.label !== CS.flagName(f.kind) ? f.label : '';
      return '<li class="LC_ni"><div class="rowi LC_still">' + B_lead(f.kind === 'brownout' ? 'warn' : 'info', FLAG_ICON[f.kind] || 'note') + '<span class="mid"><span class="t">' + esc(CS.flagName(f.kind)) + '</span>' + (lbl || f.source === 'auto' ? '<span class="s">' + esc([lbl, f.source === 'auto' ? 'added automatically' : ''].filter(Boolean).join(', ')) + '</span>' : '') + '</span>' +
        (canFlag && f.source === 'manual' && f.id ? '<button class="LC_link" type="button" data-act="flag-clear" data-id="' + esc(f.id) + '"' + (S.busy ? ' disabled' : '') + ' aria-label="' + esc('Remove ' + CS.flagName(f.kind) + (f.label ? ': ' + f.label : '')) + '">Remove</button>' : '') + '</div></li>';
    }).join('') + '</ul>';
    var addN = canFlag && state.notices && !state.noticesAbsent ? '<button class="LC_link" type="button" data-act="notice-add-open" data-date="' + esc(S.key) + '">Add a notice</button>' : '', addD = canFlag && !S.missing && !S.formOpen ? '<button class="LC_link" type="button" data-act="dayform-open">Add a note for this day</button>' : ''; // the form opens in place, so Close stays in reach
    if (addN || addD) rows += LC_dayFold('dayadd', addN && addD ? 'Add a notice or a note for this day' : addN ? 'Add a notice' : 'Add a note for this day', '', '<div class="LC_links">' + addN + addD + '</div>');
    html += (rows ? '<div class="card glass list LC_dcard LC_acts">' + rows + '</div>' : '') + nh;
    if (canFlag && S.missing) html += '<h3 class="LC_lbl">Add a note for this day</h3><p class="help">Available after the next update.</p>';
    else if (canFlag && S.formOpen) {
      html += '<h3 class="LC_lbl">Add a note for this day</h3>';
      html += '<div class="stack"><div class="field"><label for="df-kind">Kind</label><select class="sel" id="df-kind" style="max-width:none;text-align:left;text-align-last:left">' +
        CS.FLAG_KINDS.map(function (k) { return '<option value="' + k + '"' + (S.form.kind === k ? ' selected' : '') + '>' + esc(CS.flagName(k)) + '</option>'; }).join('') + '</select></div>' +
        '<div class="field"><label for="df-label">Short note (optional)</label><div class="input"><input id="df-label" maxlength="60" autocomplete="off" value="' + esc(S.form.label) + '" placeholder="Short note, no phone numbers or amounts"></div></div>' +
        '<button class="btn btn-primary" type="button" data-act="flag-save"' + (S.busy ? ' disabled' : '') + '>' + (S.busy ? 'Saving…' : 'Add note') + '</button></div>';
    }
    return html;
  }
  // ---- D-463 system checks: one entry per finding key (staff_verifier_findings_v1), each with its own plain reason, Mark handled per entry and Mark all behind a confirm.
  // A missing function leaves the old view (state.vf stays null); a failed read keeps the last list.
  var V_seq = 0, V_pend = {}; // V_pend: keys closed here whose hidden state is lifted only by the next good read (a failed reload must not bring a closed check back)
  function V_list() { return (state.vf || []).filter(function (f) { return !B_gone['f:' + f.key]; }); }
  function V_red(key) { return (state.vf || []).some(function (f) { return f.key === key && f.severity === 'red'; }); } // R1: a red finding is snoozed for 3 days; a yellow one is marked handled. Unknown severity keeps the old words.
  function V_word(key) { return V_red(key) ? { label: 'Snooze 3 days', icon: 'clock', note: 'Snoozed for 3 days.' } : { label: 'Mark handled', icon: 'check', note: 'Marked handled.' }; }
  function V_mayAck() { return /^(owner|admin)$/.test(role() || ''); }
  function V_load() {
    if (!state.access || !CS.canSeeGuestContact(role()) || state.vfAbsent) return Promise.resolve();
    var my = ++V_seq, settled = Object.keys(V_pend).filter(function (k) { return V_pend[k] === 2; }); // only keys whose close had already saved when this read began may come back from it
    return sb.rpc('staff_verifier_findings_v1').then(function (r) {
      if (my !== V_seq) return;
      if (r.error) throw r.error;
      var v = CS.V_clean(r.data); if (!v) throw new Error('shape');
      state.vf = v; state.vfAbsent = false; settled.forEach(function (k) { delete B_gone['f:' + k]; delete V_pend[k]; }); // a good read says what is open now; keys still saving (a Mark all under way) stay hidden
    }).catch(function (e) {
      if (my !== V_seq) return;
      if (CS.rpcMissing(e) || (e && e.code === '42501')) { state.vfAbsent = true; state.vf = null; }
    }).then(function () { if (my === V_seq && state.layout && (current === 'home' || current === 'calendar' || current === 'tasks')) render(current); });
  }
  function V_fix(f) {
    var mgr = V_mayAck(), here = mgr ? '#system' : '#tasks';
    if (f.meter) return { href: here, label: mgr ? 'Open System' : 'Open', ext: false }; // the app has no screen for one meter reading, so the label promises only System, which lists every check with its reason
    var g = CS.warningInfo({ kind: 'verifier', title: f.title, detail: { check_id: f.check_id } }, role()).go;
    return g ? { href: g.href, label: g.label, ext: !!g.external } : { href: here, label: 'Open', ext: false };
  }
  function V_sheet(S) {
    var list = V_list(), n = list.length, mgr = V_mayAck(), allMeter = n > 0 && list.every(function (f) { return f.meter; });
    var html = '<h2 class="ttl" id="cs-h" tabindex="-1">' + esc(n ? CS.plural(n, 'system check') : 'System checks') + '</h2>';
    if (!n) return html + '<p class="sub" style="margin-top:8px">' + esc(S.msg ? '' : 'No system checks are open.') + '</p>';
    html += '<p class="sub" style="margin-top:8px">' + esc((allMeter ? 'All are meter readings. ' : '') + (mgr ? 'Closing one hides it; no reading changes.' : 'An owner or admin closes these.')) + '</p>';
    if (mgr && n > 1) html += S.askAll ? '<div class="qk_ask" role="alert"><span>' + esc('Mark all ' + (S.askKeys || []).length + ' handled? Red ones come back in 3 days if still wrong.') + '</span><span class="row-wrap"><button class="btn btn-primary btn-sm" type="button" id="V_yes" data-act="checks-all-yes"' + (S.busy ? ' disabled' : '') + '>Yes, mark all</button><button class="btn btn-secondary btn-sm" type="button" data-act="checks-all-no">Keep</button></span></div>'
      : '<button class="btn btn-secondary btn-block" type="button" data-act="checks-all-ask"' + (S.busy ? ' disabled' : '') + '>' + ICON('checks', 's16') + 'Mark all ' + n + ' handled</button>';
    html += '<ul class="qk_l" role="list">' + list.map(function (f) {
      var fx = V_fix(f);
      return '<li class="qk_c"><span class="qk_t">' + esc(f.title) + '</span>' + (f.sub ? '<span class="qk_s">' + esc(f.sub) + '</span>' : '') + '<div class="qk_2">' +
        (fx.ext ? ext(fx.href, esc(fx.label) + ICON('ext', 's16'), 'btn btn-secondary', ' data-act="sheet-close"') : '<a class="btn btn-secondary" href="' + esc(fx.href) + '" data-act="sheet-close">' + esc(fx.label) + '</a>') +
        (mgr ? '<button class="btn btn-primary" type="button" data-act="check-ack" data-key="' + esc(f.key) + '"' + (S.busy ? ' disabled' : '') + ' aria-label="' + esc(V_word(f.key).label + ': ' + f.title) + '">' + ICON(V_word(f.key).icon, 's16') + V_word(f.key).label + '</button>' : '') + '</div></li>';
    }).join('') + '</ul>';
    return html;
  }
  function V_ack(keys) {
    var S = state.sheet, one = keys && keys.length === 1 ? V_word(keys[0]).note : ''; keys = (keys || []).filter(function (k) { return k && !B_gone['f:' + k]; });
    if (!S || S.kind !== 'checks' || S.busy || !V_mayAck() || !keys.length) return;
    S.busy = true; S.err = ''; S.msg = ''; S.askAll = false; S.askKeys = null; keys.forEach(function (k) { B_gone['f:' + k] = 1; V_pend[k] = 1; }); drawSheet(); if (current === 'home' && state.layout) renderHome(); // the row and every count drop at once
    var bad = null;
    keys.reduce(function (p, k) {
      return p.then(function () {
        return sb.rpc('ack_verifier_finding_v1', { p_key: k }).then(function (r) { if (r.error) throw r.error; if (r.data && r.data.ok === false) throw { message: r.data.error || 'not ok' }; V_pend[k] = 2; })
          .catch(function (e) { delete B_gone['f:' + k]; delete V_pend[k]; bad = bad || e || {}; }); // a failed one comes back
      });
    }, Promise.resolve()).then(function () { return Promise.all([V_load(), loadHome({ again: true }), loadTasks()]); }).catch(function () { /* the next read heals the lists */ }).then(function () {
      S.busy = false; // the closed keys stay hidden until a read answers (V_load lifts them), so a failed reload never shows a closed check again
      try { window.dispatchEvent(new CustomEvent('cs-checks-changed', { detail: { from: 'shell' } })); Y_load(true); } catch (e) { /* no window events here */ }
      if (bad) { S.err = CS.rpcMissing(bad) ? 'Available after the next update.' : bad.code === '42501' ? 'Only an owner or admin can change this.' : 'That did not save. Check your signal and try again.'; E_vibe('error'); }
      else { S.msg = keys.length > 1 ? 'All marked handled.' : one || 'Marked handled.'; E_vibe('tap'); }
      sheetLive(S.err || S.msg);
      if (state.sheet === S) drawSheet(); if (current === 'home' && state.layout) renderHome();
    });
  }
  // ---- D-471 guide names: a guest typed a name that did not open a booking; Approve for one booking, or Block (staff_guide_names_v1, staff_guide_name_decide_v1).
  // Owner and admin only. A missing function (PGRST202) or a refusal (42501) hides the row; any other failed read keeps the last list. Typed names come from a phone: always escaped, shown in <bdi>.
  var GN_seq = 0, GN_gen = 0; // GN_gen moves on every sign-out: an answer that lands after it is dropped (no toast, no redraw)
  function GN_mayAct() { return CS.canSeeGuestContact(role()); }
  function GN_names() { return state.gn && !state.gnAbsent && GN_mayAct() ? CS.GN_live(state.gn.names) : null; } // the names to check now; closed ones ("Earlier names") are not counted (ML-34)
  function GN_earlierNames() { return state.gn && !state.gnAbsent && GN_mayAct() ? CS.GN_earlier(state.gn.names) : []; }
  function GN_sreq() { return state.gn && !state.gnAbsent && GN_mayAct() ? state.gn.requests.length : 0; } // staff phones waiting to be remembered (the server sends them only while its staff_dev switch is on)
  var GN_OFF = { pass24: false, staff_dev: false, guest_dev: false };
  function GN_flags() { return state.gd && !state.gnAbsent && GN_mayAct() ? state.gd.flags : GN_OFF; } // the server's switches (staff_guide_devices_v1); unknown reads as off, so the screen then looks exactly as before
  function GN_fuse() { return !!(state.gn && !state.gnAbsent && GN_mayAct() && state.gn.fuse); }
  function GN_sig(v) { return v ? v.names.map(function (g) { return g.id; }).join('|') : ''; }
  // A5 / ML-71: after a decision, a pick, or a reload that changes the names or their order, the buttons rest for 1 second (aria-disabled, they look disabled).
  // A second tap on the same spot, or a tap while the list moved under the finger, therefore never lands on another person. Timer based: a throttled tab only waits longer.
  function GN_rest(S) { if (!S || (S.kind !== 'gname' && S.kind !== 'sphones')) return; S.rest = true; clearTimeout(S.restT); S.restT = setTimeout(function () { S.rest = false; if (state.sheet === S) drawSheet(); }, 1000); }
  function GN_off(S) { return S && S.busy ? ' disabled' : S && S.rest ? ' aria-disabled="true"' : ''; }
  function GN_today() { var p = state.payload && state.payload.today; return typeof p === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p) ? p : new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10); }
  var GN_dseq = 0;
  function GD_sig(v) { return v ? [v.flags.pass24, v.flags.staff_dev, v.flags.guest_dev].join(',') + '|' + v.staff.map(function (x) { return x.id + ':' + x.status; }).join(',') + '|' + v.guests.map(function (x) { return x.id; }).join(',') : ''; }
  function GN_wantDev() { var k = state.sheet && state.sheet.kind; return !state.gdMissing && (!state.gd || k === 'gname' || k === 'sphones'); } // an old server without the function is asked once per sign-in, not on every reload // the switches and the phone lists: read once, then again only while a sheet that shows them is open
  var GN_devP = null; // 3.9.0: one devices read in flight at a time (More and Today may both ask)
  function GN_loadDev() {
    if (!state.access || !GN_mayAct() || state.gnAbsent) return Promise.resolve();
    if (GN_devP) return GN_devP; var done = function () { GN_devP = null; };
    return (GN_devP = GN_loadDev0()).then(done, done);
  }
  function GN_loadDev0() {
    var my = ++GN_dseq, gen = GN_gen;
    return Promise.resolve().then(function () { return sb.rpc('staff_guide_devices_v1', { p_property_id: pid() }); }).then(function (r) {
      if (my !== GN_dseq || gen !== GN_gen) return;
      if (r.error) throw r.error; var v = CS.GN_devices(r.data); if (!v) throw new Error('shape'); var moved = state.gd && GD_sig(state.gd) !== GD_sig(v); state.gd = v;
      if (moved && state.sheet && (state.sheet.kind === 'sphones' || state.sheet.kind === 'gname')) GN_rest(state.sheet); // ML-71: rows or buttons moved under a finger
    }).catch(function (e) { if (my === GN_dseq && gen === GN_gen && (CS.rpcMissing(e) || (e && e.code === '42501') || (e && e.message === 'shape'))) { state.gd = null; state.gdMissing = true; } });
  }
  var GN_devBusy = false;
  function GN_load(skipDev) {
    if (!state.access || !GN_mayAct() || state.gnAbsent) return Promise.resolve();
    var my = ++GN_seq;
    return sb.rpc('staff_guide_names_v1', { p_property_id: pid() }).then(function (r) {
      if (my !== GN_seq) return;
      if (r.error) throw r.error;
      var v = CS.GN_clean(r.data); if (!v) throw new Error('shape');
      var moved = state.gn && GN_sig(state.gn) !== GN_sig(v);
      state.gn = v; state.gnAbsent = false;
      if (moved && state.sheet && state.sheet.kind === 'gname') GN_rest(state.sheet);
    }).catch(function (e) {
      if (my !== GN_seq) return;
      if (CS.rpcMissing(e) || (e && e.code === '42501')) { state.gnAbsent = true; state.gn = null; state.gd = null; }
    }).then(function () { return my === GN_seq && GN_wantDev() && !skipDev ? GN_loadDev() : null; }).then(function () {
      if (my !== GN_seq || !state.layout) return;
      if (current === 'home' || current === 'calendar') render(current); else if (current === 'more' && !state.sheet) renderMore();
      if (state.sheet && (state.sheet.kind === 'gname' || state.sheet.kind === 'sphones')) drawSheet();
    });
  }
  function GN_q(n) { return n ? '\u201c<bdi>' + esc(n) + '</bdi>\u201d' : 'Name not shown'; }
  function GN_who(g) { return g.name ? '\u201c' + g.name + '\u201d' : 'this name'; } // plain text, for aria-labels
  function GN_stayBtn(g, s, S) {
    var rng = CS.GN_range(s.checkin, s.checkout);
    return '<button class="btn btn-secondary GN_btn' + (S.rest ? ' GN_rest' : '') + '" type="button" data-act="gn-approve" data-id="' + esc(g.id) + '" data-ev="' + esc(s.id) + '"' + GN_off(S) + ' aria-label="' + esc('Approve ' + GN_who(g) + ' for ' + s.guest + ', ' + rng) + '">' + ICON('calendar', 's16') + '<span><bdi>' + esc(s.guest) + '</bdi> \u00b7 ' + esc(rng) + '</span></button>';
  }
  function GN_passBtn(g, S, primary) {
    var lab = CS.GN_passLabel(g.passN, GN_flags().pass24); if (!lab) return ''; // none when the pass switch is off, or two passes were given
    return '<button class="btn ' + (primary ? 'btn-primary' : 'btn-secondary') + ' GN_btn' + (S.rest ? ' GN_rest' : '') + '" type="button" data-act="gn-pass" data-id="' + esc(g.id) + '"' + GN_off(S) + ' aria-label="' + esc(lab + ' for ' + GN_who(g)) + '">' + ICON('clock', 's16') + esc(lab) + '</button>';
  }
  function GN_card(g, S, multi, idx, stays, now) {
    var L = g.likely, picking = !!(S.pick && S.pick[g.id]), off = GN_off(S), rc = S.rest ? ' GN_rest' : '', closes = CS.GN_closes(g.closesAt, now), entered = CS.GN_entered(g.firstSeen, now), btns = '', sub, html, ct = Date.parse(g.closesAt);
    var pass = CS.GN_passLine(g.passUntil, now), pbtn = GN_passBtn(g, S, !L && !pass), pills = (g.phones > 1 ? '<span class="pill p-neutral">' + esc(g.phones + ' phones') + '</span>' : '') + (pass ? (g.phones > 1 ? ' ' : '') + '<span class="pill p-neutral">24-hour pass</span>' : '');
    if (isFinite(ct) && ct <= now) closes = 'The 24 hours are over for this name.';
    if (pass) { entered = ''; closes = ''; }
    sub = pass ? pass + (L ? '' : ' Waiting for the guest’s message.') : L ? [entered, closes].filter(Boolean).join(' ') : g.level === 'two' ? 'This name fits more than one booking.' : 'No booking found with this name.';
    html = '<li class="GN_card" data-gid="' + esc(g.id) + '">' + (multi ? '<h3 class="ttl GN_name" id="GN_n' + idx + '">' + GN_q(g.name) + '</h3>' : '') +
      (pills ? '<p class="GN_ph">' + pills + '</p>' : '') + '<p class="sub GN_sub">' + esc(sub) + '</p>' +
      (pass && !L ? '<p class="help GN_sub">' + esc('When the guest messages you, approve the booking below.' + (pbtn ? ' You can allow 24 hours once more.' : ' Both passes are used.')) + '</p>' : '') +
      (!pass && !L && (entered || closes) ? '<p class="help GN_sub">' + esc([entered, closes].filter(Boolean).join(' ')) + '</p>' : '') + (g.note && (g.level === 'held' || g.level === 'clear') ? '<p class="help GN_sub">' + esc(g.note) + '</p>' : ''); // C4: the server sends a note for every level; only held and clear say something the row does not
    if (L) html += '<p class="GN_like"><b>Likely: <bdi>' + esc(L.guest) + '</bdi></b><br>' + esc(CS.GN_range(L.checkin, L.checkout) + (L.inHouse ? ', in the house now' : '')) + '</p>';
    var others = L ? stays.filter(function (s) { return s.id !== L.id; }) : stays; // C13: picking another booking never lists the likely one again
    if (L) {
      btns += '<button class="btn btn-primary GN_btn' + rc + '" type="button" data-act="gn-approve" data-id="' + esc(g.id) + '" data-ev="' + esc(L.id) + '"' + off + ' aria-label="' + esc('Approve ' + GN_who(g) + ' for ' + L.guest + ', ' + CS.GN_range(L.checkin, L.checkout)) + '">' + ICON('check', 's16') + 'Approve</button>';
      btns += pbtn;
      if (!picking && others.length) btns += '<button class="btn btn-secondary GN_btn' + rc + '" type="button" data-act="gn-pick" data-id="' + esc(g.id) + '"' + off + ' aria-label="' + esc('Pick another booking for ' + GN_who(g)) + '">Pick another booking</button>';
    } else btns += pbtn.indexOf('btn-primary') >= 0 ? pbtn : '';
    if (!L || picking) {
      var cut = S.more && S.more[g.id] ? others.length : 5; // ML-71 / plan 8: five bookings, then "Show more"
      if (others.length) btns += '<p class="cap GN_cap">' + (!L && pbtn.indexOf('btn-primary') >= 0 ? 'Or approve for:' : 'Approve for:') + '</p>' + others.slice(0, cut).map(function (s) { return GN_stayBtn(g, s, S); }).join('') + (others.length > cut ? '<button class="btn btn-secondary GN_btn' + rc + '" type="button" data-act="gn-more" data-id="' + esc(g.id) + '"' + off + ' aria-label="' + esc('Show more bookings for ' + GN_who(g)) + '">Show more (' + (others.length - cut) + ')</button>' : '');
      else btns += '<p class="help GN_sub">No open bookings to choose from.</p>';
      if (!L && pbtn && pbtn.indexOf('btn-primary') < 0) btns += pbtn; // a second pass sits under the bookings, as in the approved frame
    }
    if (!g.closed) btns += '<button class="btn btn-secondary GN_btn GN_block' + rc + '" type="button" data-act="gn-block" data-id="' + esc(g.id) + '"' + off + ' aria-label="' + esc('Block ' + GN_who(g)) + '">Block</button>';
    return html + '<div class="GN_btns">' + btns + '</div></li>';
  }
  function GN_sheet(S) {
    var list = GN_names() || [], earlier = GN_earlierNames(), n = list.length, stays = state.gn ? state.gn.stays : [], now = Date.now(), fuse = GN_fuse(), fl = GN_flags();
    var cnt = n >= 20 ? '20 or more' : String(n); // C15: the server stops at 20
    var head = n === 1 ? '<h2 class="ttl" id="cs-h" tabindex="-1">' + GN_q(list[0].name) + '</h2>' : '<h2 class="ttl" id="cs-h" tabindex="-1">' + esc(n ? cnt + ' guide names to check' : fuse ? 'Many guide names today' : 'Guide names') + '</h2>';
    var html = head + (fuse ? '<p class="help GN_fuse" role="status">' + (n ? 'Many guide names today. New ones are not listed.' : 'New ones are not listed.') + '</p>' : '');
    if (!n && !fuse) html += '<p class="sub" style="margin-top:8px">No names are waiting right now.</p>';
    if (n) html += '<ul class="GN_list' + (earlier.length || fl.staff_dev || fl.guest_dev ? ' GN_more' : '') + '" role="list">' + list.map(function (g, i) { return GN_card(g, S, n > 1, i, stays, now); }).join('') + '</ul>';
    if (earlier.length) { // names whose 24 hours ended in the last 7 days: folded, Approve and Allow 24 hours still work
      html += '<div class="GN_fold"><button class="btn btn-secondary GN_btn' + (S.rest ? ' GN_rest' : '') + '" type="button" data-act="gn-earlier" aria-expanded="' + (S.earlier ? 'true' : 'false') + '"' + GN_off(S) + '>Earlier names (' + earlier.length + (list.length + earlier.length >= 30 ? ' or more' : '') + ')</button>' +
        (S.earlier ? '<p class="help GN_sub">Names whose 24 hours ended in the last 7 days.</p><ul class="GN_list" role="list">' + earlier.map(function (g, i) { return GN_card(g, S, true, 100 + i, stays, now); }).join('') + '</ul>' : '') + '</div>';
    }
    var rq = GN_sreq(); if (fl.staff_dev || fl.guest_dev || rq) { html += '<div class="GN_fold"><button class="btn btn-secondary GN_btn" type="button" data-act="sphones-open" aria-haspopup="dialog">' + ICON('phone', 's16') + 'Staff phones' + (rq ? ' (' + rq + ' waiting)' : '') + '</button></div>'; }
    return html;
  }
  // Staff phones sheet (guide access): requests, remembered staff phones, remembered guest phones. Owner and admin only; the same 1 second rest as the names (ML-71).
  function SP_btn(act, id, cls, label, aria, S) { return '<button class="btn ' + cls + ' GN_btn' + (S.rest ? ' GN_rest' : '') + '" type="button" data-act="' + act + '" data-id="' + esc(id) + '"' + GN_off(S) + ' aria-label="' + esc(aria) + '">' + label + '</button>'; }
  function SP_sheet(S) {
    var gd = state.gd, now = Date.now(), fl = GN_flags(), staff = gd ? gd.staff : [], guests = gd ? gd.guests : [];
    var reqs = gd ? (fl.staff_dev ? staff.filter(function (x) { return x.status === 'requested'; }) : []) : (state.gn ? state.gn.requests.map(function (r) { return { id: r.id, name: r.name, created: r.created }; }) : []);
    var act = staff.filter(function (x) { return x.status === 'active'; }), html = '<h2 class="ttl" id="cs-h" tabindex="-1">Staff phones</h2>';
    var ph = ICON('phone', 's16');
    if (reqs.length) {
      html += '<p class="cap GN_cap">Waiting for you (' + reqs.length + ')</p><ul class="GN_list GN_plain" role="list">' + reqs.map(function (x) {
        var who = x.name ? '<bdi>' + esc(x.name) + '</bdi>' : 'A staff phone', nm = x.name || 'this person';
        return '<li class="GN_card" data-pid="' + esc(x.id) + '"><h3 class="ttl GN_name">' + ph + ' ' + who + ' wants this phone remembered</h3><p class="sub GN_sub">' + esc('Signed in with the staff code. ' + CS.GN_asked(x.created, now) + ' Approve only if you know ' + nm + ' is holding this phone now.') + '</p><div class="GN_btns">' +
          SP_btn('sp-approve', x.id, 'btn-primary', ICON('check', 's16') + 'Approve', 'Approve the phone of ' + nm, S) + SP_btn('sp-remove', x.id, 'btn-secondary GN_block', 'Remove', 'Remove the request from ' + nm, S) + '</div></li>';
      }).join('') + '</ul>';
    }
    if (act.length || fl.staff_dev) html += '<p class="cap GN_cap">Remembered (' + act.length + ' of 12)</p>' + (act.length ? '<ul class="GN_list GN_plain" role="list">' + act.map(function (x) {
      return '<li class="GN_card" data-pid="' + esc(x.id) + '"><h3 class="ttl GN_name">' + ph + ' <bdi>' + esc(x.name || 'Staff phone') + '</bdi></h3><p class="help GN_sub">' + esc('Added ' + (CS.GN_dayOf(x.created) || 'earlier') + ' · last used ' + CS.GN_lastUsed(x.lastUsed, now)) + '</p><div class="GN_btns">' +
        SP_btn('sp-remove', x.id, 'btn-secondary GN_block', 'Remove', 'Remove the phone of ' + (x.name || 'this person'), S) + '</div></li>';
    }).join('') + '</ul>' : '<p class="help GN_sub">No staff phone is remembered yet.</p>');
    if (fl.staff_dev) html += '<p class="help GN_sub">To add a phone: on that phone, open the guest guide, tap Staff · Admin, enter the staff code and tap your name. It then shows here to approve.</p>';
    if (guests.length || fl.guest_dev) html += '<p class="cap GN_cap">Guest phones (' + guests.length + ')</p>' + (guests.length ? '<ul class="GN_list GN_plain" role="list">' + guests.map(function (x) {
      return '<li class="GN_card" data-pid="' + esc(x.id) + '"><h3 class="ttl GN_name">' + ph + ' <bdi>' + esc(x.guest || 'Guest') + '</bdi></h3><p class="help GN_sub">' + esc((x.proof === 'strong' ? 'Remembered by booking' : 'Remembered by name') + ' · last used ' + CS.GN_lastUsed(x.lastUsed, now) + (CS.GN_dayOf(x.lastCheckout) ? ' · stay ended ' + CS.GN_dayOf(x.lastCheckout) : '')) + '</p><div class="GN_btns">' +
        SP_btn('sp-remove', x.id, 'btn-secondary GN_block', 'Remove', 'Remove the phone of ' + (x.guest || 'this guest'), S) + '</div></li>';
    }).join('') + '</ul>' : '<p class="help GN_sub">No guest phone is remembered yet.</p>');
    if (!reqs.length && !act.length && !guests.length && !fl.staff_dev && !fl.guest_dev) html += '<p class="sub" style="margin-top:8px">Remembering phones is switched off.</p>';
    return html + '<p class="help GN_sub">A phone not used for 90 days is forgotten. Changing the staff code forgets every staff phone. Guest phones are forgotten 12 months after the last stay.</p>';
  }
  function GN_errText(e, d) {
    if (d && d.ok === false && d.reason === 'off') return 'This is switched off right now.';
    if (d && d.ok === false && d.reason === 'limit') return 'This name has had two passes. Approve it for a booking, or block it.';
    if (d && d.ok === false && d.reason === 'cap') return 'Ten passes are live. Try again when one ends.';
    if (d && d.ok === false) return d.reason === 'decided' ? (d.status === 'ended' ? 'The 24 hours are over for this name. If they enter it again, it will show here.' : 'This name has already been decided.') : d.reason === 'stay' ? 'That booking has ended or was cancelled. Please pick another.' : d.reason === 'not_found' ? 'That name is no longer waiting.' : 'That did not save. Try again in a moment.';
    return CS.rpcMissing(e) ? 'Available after the next update.' : e && e.code === '42501' ? 'Only an owner or admin can change this.' : 'That did not save. Check your signal and try again.';
  }
  function GN_call(id, action, ev) {
    return Promise.resolve().then(function () { return sb.rpc('staff_guide_name_decide_v1', { p_id: id, p_action: action, p_calendar_event_id: ev || null }); }).then(function (r) {
      if (r.error) throw r.error; var d = r.data; if (!d || typeof d !== 'object') throw { message: 'shape' }; return d;
    });
  }
  function GN_drop(id) { if (state.gn) state.gn.names = state.gn.names.filter(function (g) { return g.id !== id; }); } // the row leaves at once; the reload says what is really open
  // After the sheet closes, focus must land on something that can be seen: the opener when it is on screen, else the Needs action pill (C9)
  function GN_focusBack() {
    try {
      var ae = document.activeElement, sh = sheetEls().sheet; if (ae && ae !== document.body && !(sh && sh.contains && sh.contains(ae)) && ae.getClientRects && ae.getClientRects().length) return;
      var vis = function (el) { return el && el.getClientRects && el.getClientRects().length; }, op = document.querySelector('[data-act="gname-open"]'), pill = document.querySelector('.E_pill');
      var t = vis(op) ? op : vis(pill) ? pill : null; if (t && t.focus) t.focus();
    } catch (x) { /* focus is a courtesy */ }
  }
  function GN_act(action, id, ev) {
    var S = state.sheet; if (!S || S.kind !== 'gname' || S.busy || S.rest || !GN_mayAct() || !/^[\w-]{1,64}$/.test(id || '')) return;
    if (action === 'approve' && !/^[\w-]{1,64}$/.test(ev || '')) return;
    if (action !== 'approve' && action !== 'block' && action !== 'pass') return;
    var gen = GN_gen;
    S.busy = true; S.err = ''; S.msg = ''; drawSheet();
    GN_call(id, action, ev).then(function (d) {
      if (gen !== GN_gen) return;
      if (d.ok === false) { S.err = GN_errText(null, d); E_vibe('error'); sheetLive(S.err); return GN_load(); }
      var aff = Math.floor(+d.affected), msg; aff = aff >= 1 ? aff : 0;
      if (d.already === true || aff < 1) { // C2: nothing was changed by this tap; no booking, no count is claimed
        msg = d.already === true ? 'Decided earlier. The list is up to date.' : 'Nothing changed. The list is up to date.'; E_vibe('tap'); toast(msg); sheetLive(msg); return GN_load();
      }
      if (action === 'pass') { // the name stays on the list (status pending, a live pass); the reload shows the pass line
        msg = aff > 1 ? 'Allowed 24 hours for ' + aff + ' phones.' : 'Allowed 24 hours.'; E_vibe('tap'); toast(msg, null, null, 5000); sheetLive(msg); return GN_load();
      }
      GN_drop(id);
      if (action === 'block') {
        msg = aff > 1 ? 'Blocked for ' + aff + ' phones.' : 'Blocked.'; E_vibe('tap'); toast(msg, { act: 'gn-undo', task: id, text: 'Undo', label: 'Undo the block', ms: 10000 }); // C10: the sheet stays while names wait
      } else {
        msg = aff > 1 ? 'Approved for ' + aff + ' phones.' : 'Approved.';
        E_vibe('tap'); toast(msg, null, null, 5000);
      }
      sheetLive(msg);
      var old = state.gn;
      return GN_load().then(function () {
        if (gen !== GN_gen) return;
        var st = action === 'approve' && state.gn && state.gn !== old && state.gn.stays.filter(function (s) { return s.id === ev; })[0], opens = (st && st.opensOn) || ''; // C7, R4: the date comes from the list read after the save; a booking that is gone gets no date
        if (/^\d{4}-\d{2}-\d{2}$/.test(opens) && opens > GN_today()) { msg += ' Wi-Fi opens for them on ' + CS.GN_range(opens, '') + '.'; toast(msg, null, null, 5000); sheetLive(msg); }
        if (!(GN_names() || []).length && !GN_earlierNames().length && !GN_fuse() && state.sheet === S) { S.busy = false; closeSheet(); GN_focusBack(); }
      });
    }).catch(function (e) {
      if (gen !== GN_gen) return;
      S.err = GN_errText(e); E_vibe('error'); sheetLive(S.err);
      if (e && e.code === '42501') { state.gnAbsent = true; state.gn = null; if (current === 'home' && state.layout) renderHome(); }
    }).then(function () { if (gen !== GN_gen) return; S.busy = false; GN_rest(S); if (state.sheet === S) drawSheet(); });
  }
  // C14 (accepted): reopen also works on an approved name, so an Undo that arrives after another admin reopened and approved the same name would undo their Approve. It needs two admins inside 10 seconds.
  function GN_undo(id) {
    if (!GN_mayAct() || !/^[\w-]{1,64}$/.test(id || '')) return;
    var gen = GN_gen;
    GN_call(id, 'reopen', null).then(function (d) {
      if (gen !== GN_gen) return;
      if (d.ok === false) throw d;
      var aff = Math.floor(+d.affected); toast(d.already === true || !(aff >= 1) ? 'Nothing to undo. The list is up to date.' : 'Block undone.'); E_vibe('tap'); return GN_load();
    }).catch(function (e) { if (gen !== GN_gen) return; E_vibe('error'); toast(e && e.ok === false ? GN_errText(null, e) : GN_errText(e)); });
  }
  function SP_errText(e, d) {
    if (d && d.ok === false) return d.reason === 'cap' ? 'Twelve staff phones are already remembered. Remove one first.' : d.reason === 'off' ? 'Remembering staff phones is switched off right now.' : d.reason === 'gone' ? 'That phone was already forgotten.' : d.reason === 'decided' ? 'That phone has already been decided.' : d.reason === 'not_found' ? 'That phone is no longer listed.' : 'That did not save. Try again in a moment.';
    return CS.rpcMissing(e) ? 'Available after the next update.' : e && e.code === '42501' ? 'Only an owner or admin can change this.' : 'That did not save. Check your signal and try again.';
  }
  function SP_act(action, id) {
    var S = state.sheet; if (!S || S.kind !== 'sphones' || S.busy || S.rest || !GN_mayAct() || !/^[\w-]{1,64}$/.test(id || '') || (action !== 'approve' && action !== 'remove')) return;
    var gen = GN_gen; S.busy = true; S.err = ''; drawSheet();
    Promise.resolve().then(function () { return sb.rpc('staff_guide_device_decide_v1', { p_id: id, p_action: action }); }).then(function (r) {
      if (r.error) throw r.error; var d = r.data; if (!d || typeof d !== 'object') throw { message: 'shape' }; return d;
    }).then(function (d) {
      if (gen !== GN_gen) return;
      if (d.ok === false) { S.err = SP_errText(null, d); E_vibe('error'); sheetLive(S.err); return GN_load(); }
      var msg = d.already === true ? 'Decided earlier. The list is up to date.' : action === 'approve' ? 'Phone remembered.' : 'Phone removed.';
      E_vibe('tap'); toast(msg, null, null, 5000); sheetLive(msg); return GN_load();
    }).catch(function (e) {
      if (gen !== GN_gen) return;
      S.err = SP_errText(e); E_vibe('error'); sheetLive(S.err);
      if (e && e.code === '42501') { state.gnAbsent = true; state.gn = null; state.gd = null; if (current === 'home' && state.layout) renderHome(); }
    }).then(function () { if (gen !== GN_gen) return; S.busy = false; GN_rest(S); if (state.sheet === S) drawSheet(); });
  }
  function warnSheet(S) {
    var w = findWarn(S.key);
    if (!w) return '<h2 class="ttl" id="cs-h" tabindex="-1">Warning</h2><p class="sub" style="margin-top:8px">This warning has cleared.</p>';
    var info = CS.warningInfo(w, role()), html = '<h2 class="ttl" id="cs-h" tabindex="-1">' + esc(info.head) + '</h2><p class="sub" style="margin-top:8px">' + esc(info.meaning) + '</p>';
    var key = w.kind === 'verifier' ? CS.findingKey(w, state.tasks && state.tasks.tasks) : null;
    var task = key && state.tasks ? state.tasks.tasks.filter(function (t) { return t.source === 'verifier_findings' && t.id === key; })[0] : null;
    var details = info.details.concat(task && task.detail ? [task.detail] : []);
    if (details.length) html += '<ul class="notes" style="margin-top:10px">' + details.map(function (d) { return '<li>' + ICON('info') + '<span style="white-space:pre-line">' + esc(d) + '</span></li>'; }).join('') + '</ul>';
    var acts = '';
    if (w.kind === 'verifier' && info.resolvable) acts += key ? '<button class="btn btn-primary" type="button" data-act="warn-ack"' + (S.busy ? ' disabled' : '') + '>' + ICON(V_word(key).icon, 's16') + (S.busy ? 'Saving…' : V_word(key).label) + '</button>'
      : '<a class="btn btn-secondary" href="#tasks" data-act="sheet-close">Mark it in Tasks</a>';
    if (info.go) acts += info.go.external ? ext(info.go.href, esc(info.go.label) + ICON('ext', 's16'), 'btn btn-secondary', ' data-act="sheet-close"') : '<a class="btn btn-secondary" href="' + esc(info.go.href) + '" data-act="sheet-close">' + esc(info.go.label) + '</a>';
    if (acts) html += '<div class="row-wrap" style="margin-top:14px">' + acts + '</div>';
    if (w.kind === 'verifier' && info.resolvable && key) html += '<p class="help" style="margin-top:6px">It stays listed as seen until the next check finds it fixed.</p>';
    return html;
  }
  // 3.8.3 (owner 19 Dec): the Turnover card left the admin Today; the More row "Turnover" opens the same card (A_turnoverCard) in a sheet.
  function A_turnoverSheet() { return '<h2 class="ttl" id="cs-h" tabindex="-1">Turnover</h2>' + (state.payload ? A_turnoverCard(false) : '<p class="sub">No connection.</p>'); }
  function drawSheet() {
    var S = state.sheet; if (!S || (!state.payload && S.kind !== 'attn' && S.kind !== 'tiers')) return; // the pill's list can say "Loading" and "No connection" before there is a payload
    var e = sheetEls(), had = e.sheet.contains(document.activeElement);
    e.sheet.setAttribute('data-F-kind', S.kind); e.sheet.setAttribute('data-E-swipe', E_sheetTwin(S.kind)); // the pull-down's tap twin: the button with this data-act is on the sheet
    if (S.kind === 'nfilter' || S.kind === 'tfilter') { $('cs-body').innerHTML = LC_fSheet(S); return; } // 3.11.0: the Filter sheet brings its own header (Clear, Close) and its Show button
    $('cs-body').innerHTML = E_sheetPage(S, (S.kind === 'attn' ? E_attnSheet() : S.kind === 'day' ? daySheet(S) : S.kind === 'add' ? addReminderCard() : S.kind === 'contact' ? S7_contactSheet() : S.kind === 'prob' ? PB_sheet(S) : S.kind === 'news' ? A_newsSheet() : S.kind === 'tiers' ? A_tierSheet(S) : S.kind === 'stay' ? A_stayForm() : S.kind === 'nadd' ? A_noticeAddForm() : S.kind === 'rate' ? A_rateConfirm() : S.kind === 'tour' ? H_tourSheet(S) : S.kind === 'checks' ? V_sheet(S) : S.kind === 'gname' ? GN_sheet(S) : S.kind === 'sphones' ? SP_sheet(S) : S.kind === 'ireq' ? RC_reqSheet(S) : S.kind === 'greq' ? RC_greqSheet(S) : S.kind === 'edadd' ? RC_edAddSheet(S) : S.kind === 'ireqno' ? RC_noSheet(S) : S.kind === 'ireqedit' ? RC_irEditSheet(S) : S.kind === 'ireqrm' ? RC_irRmSheet(S) : S.kind === 'ask' ? RC_askSheet(S) : S.kind === 'turnover' ? A_turnoverSheet() : S.kind === 'photo' ? PH_sheet(S) : S.kind === 'door' ? DR_sheet(S) : warnSheet(S)) +
      (S.err ? '<div class="errbox" style="margin-top:12px">' + ICON('alert') + '<span>' + esc(S.err) + '</span></div>' : '') +
      (S.msg ? '<div class="okbox" style="margin-top:12px">' + ICON('check') + '<span>' + esc(S.msg) + '</span></div>' : '') + (S.hint ? '<p class="help" role="status" style="margin:8px 0 0">' + esc(S.hint) + '</p>' : '') +
      '');
    if (S.kind === 'day') A_loadFaces($('cs-body')); // 3.5.2: the stay cards' faces use the same signed-URL load as Today
    if (had && !e.sheet.contains(document.activeElement)) { var h = $('cs-h'); if (h) h.focus(); }
  }
  // The day sheet's neighbour day: the same sheet, a new date. A note being typed is kept (the person closes or saves first).
  function H_dayGo(dir) {
    var S = state.sheet; if (!S || S.kind !== 'day' || !state.payload) return false;
    var d = CS.H_dayStep(S.key, dir, state.payload.today); if (!d) return false;
    if (E_dirty()) { S.hint = 'Add the note, or close this day, before moving to another one.'; sheetLive(S.hint); drawSheet(); return false; }
    S.key = d; S.formOpen = false; S.form.label = ''; S.err = ''; S.msg = ''; S.hint = ''; S.confirm = false;
    var a = d.split('-'); state.month = { y: +a[0], m: +a[1] };
    if (current === 'calendar') renderCalendar();
    drawSheet(); sheetLive(CS.dayLong(d)); E_vibe('tap');
    var b = $('cs-body'); if (b && b.classList && !E_reduced()) { b.classList.add('H_fade'); setTimeout(function () { b.classList.remove('H_fade'); }, 160); }
    return true;
  }
  // MF4: three cards, once per phone (cs_seen_v3; supplies has its own key, cs_seen_laundry_v1, kept so the tour does not show again), Skip at any time; also from More. Never in the demo's own start.
  var H_TOUR = [['Today', 'Today shows who is here and what is next.'],
    ['Calendar', 'Tap a day for who is staying. Swipe the grid left or right for the next month. The Notices tab has the weather, power and water.'], ['Tasks', '']];
  function H_tourSteps() { return CS.isSupplies(role()) ? [['Today', 'Today shows who is here and what is next. Inventory, next to it, is for stock: see what is low and record what you use.']] : H_TOUR; } // s126: supplies has no Calendar or Tasks tab
  function H_tourSheet(S) {
    var i = S.step || 0, t = H_tourSteps()[i], last = i === H_tourSteps().length - 1, txt = i === 2 ? 'Tap a task’s box when it is done, or swipe it left. ' + (state.layout === 'staff' ? 'Your cleaning fee is under Work on Today.' : 'Pay staff is under Admin on Today.') : t[1];
    return '<h2 class="ttl" id="cs-h" tabindex="-1">' + esc(t[0]) + '</h2><p class="sub" style="margin-top:8px">' + esc(txt) + '</p><p class="help" style="margin:8px 0 0">' + (i + 1) + ' of ' + H_tourSteps().length + '</p>' +
      '<div class="row-wrap" style="margin-top:14px"><button class="btn btn-primary" type="button" data-act="tour-next">' + (last ? 'Done' : 'Next') + '</button>' + (last ? '' : '<button class="btn btn-ghost" type="button" data-act="tour-skip">Skip</button>') + '</div>';
  }
  function H_tourMaybe() {
    var delay = typeof window.H_TOUR_DELAY === 'number' ? window.H_TOUR_DELAY : 1500;
    setTimeout(function () {
      if (DEMO || !state.layout || state.sheet || ($('a2hs') && $('a2hs').classList.contains('on'))) return; // not over the Add to Home Screen hint: it starts on the next open
      var ls = store('localStorage'), sk = CS.isSupplies(role()) ? 'cs_seen_laundry_v1' : 'cs_seen_v3'; try { if (!ls || ls.getItem(sk) === '1') return; ls.setItem(sk, '1'); } catch (e) { return; }
      openSheet('tour', 'tour-open'); state.sheet.step = 0; drawSheet();
    }, delay);
  }
  function A_newsSheet() {
    var items = CS.A_whatsNew(role(), { notices: !state.noticesAbsent && !!state.notices });
    return '<h2 class="ttl" id="cs-h" tabindex="-1">What’s new</h2><ul class="A_news" style="margin-top:8px">' + items.map(function (i) { return '<li>' + ICON('sparkles', 's16') + '<span><b>' + esc(i.title) + '</b><br><span class="sub">' + esc(i.text) + '</span></span></li>'; }).join('') + '</ul>' +
      '<button class="btn btn-secondary btn-block RC_wn" type="button" data-act="wn-tour">' + ICON('sparkles', 's16') + 'Show me what\u2019s new on Today</button>';
  }
  function sheetCall(name, args, okMsg) {
    var S = state.sheet; if (!S || S.busy) return;
    S.busy = true; S.err = ''; S.msg = ''; drawSheet();
    sb.rpc(name, args).then(function (r) {
      if (r.error) throw r.error;
      if (r.data && r.data.ok === false) throw { message: r.data.error || 'not ok' };
      S.msg = okMsg; S.form.label = ''; sheetLive(okMsg); E_vibe('tap');
      return Promise.all([loadHome(), loadTasks()]);
    }).catch(function (e) {
      if (CS.rpcMissing(e)) { S.missing = true; sheetLive('Available after the next update.'); return; }
      S.err = e && e.code === '42501' ? 'Only an owner or admin can change this.' : 'That did not save. Check your signal and try again.'; sheetLive(S.err); E_vibe('error');
    }).then(function () { S.busy = false; if (state.sheet === S) drawSheet(); });
  }
  function flagSave() {
    var S = state.sheet; if (!S) return;
    sheetCall('calendar_day_flag_set_v1', { p_property_id: pid(), p_date: S.key, p_kind: S.form.kind, p_label: S.form.label.trim() || CS.flagName(S.form.kind) }, 'Note added.');
  }
  function warnAck() {
    var S = state.sheet, w = S && findWarn(S.key), key = w && CS.findingKey(w, state.tasks && state.tasks.tasks); if (!key) return;
    sheetCall('ack_verifier_finding_v1', { p_key: key }, V_word(key).note);
  }

  // ---------------------------------------------------------------- "To look at" sheet (E_): what the pill opens
  // One list, in the order of CS.E_attention: at most 3 rows a group, then "See all N". Every row is a real link or button; a tap closes the sheet first.
  function H_attnAck(key) {
    var w = findWarn(key), k = w && CS.findingKey(w, state.tasks && state.tasks.tasks); if (!k || !CS.canSeeGuestContact(role())) return;
    sb.rpc('ack_verifier_finding_v1', { p_key: k }).then(function (r) { if (r.error) throw r.error; toast(V_word(k).note.replace(/\.$/, '')); E_vibe('tap'); return Promise.all([loadHome(), loadTasks()]); })
      .catch(function () { E_vibe('error'); toast('That did not save. Check your signal and try again.'); });
  }
  function E_go(r) { // -> { tag, attrs, ext }
    var go = r.go, l;
    if (go.kind === 'tasks') return { tag: 'a', attrs: ' href="#tasks" data-act="attn-tasks" data-filter="' + esc(go.filter) + '"', ext: false };
    if (go.kind === 'day') return { tag: 'button', attrs: ' type="button" data-act="notice-cal" data-date="' + esc(go.date) + '"', ext: false };
    if (go.kind === 'bookings') { l = A_hubLink('bookings/inquiries') || { href: CS.INQUIRIES_URL, external: true }; }
    else if (go.kind === 'inbox') { l = { href: '#inbox', external: false }; } // 3.2: the shell's own Inbox
    else if (go.kind === 'inventory') { l = K_invMay('stock') ? { href: '#stock?low', external: false } : state.layout === 'admin' ? A_hubLink('inventory') : null; l = l || { href: '#calendar/warnings', external: false }; }
    else if (go.kind === 'warn') return { tag: 'button', attrs: ' type="button" data-warn="' + esc(go.key) + '"', ext: false };
    else if (go.kind === 'checks') return { tag: 'button', attrs: ' type="button" data-act="checks-open"', ext: false };
    else if (go.kind === 'gname') return { tag: 'button', attrs: ' type="button" data-act="gname-open"', ext: false };
    else if (go.kind === 'sphones') return { tag: 'button', attrs: ' type="button" data-act="sphones-open"', ext: false };
    else l = { href: '#calendar/notices', external: false };
    if (!l) l = { href: '#home', external: false };
    return { tag: 'a', attrs: ' href="' + esc(l.href) + '" data-act="sheet-close"' + (l.external ? ' target="_blank" rel="noopener"' : ''), ext: !!l.external };
  }
  function E_rowHtml(r) {
    var g = E_go(r);
    var inner = '<' + g.tag + ' class="rowi"' + g.attrs + '><span class="lead' + (r.tile ? ' A_t-' + r.tile : '') + '">' + ICON(r.glyph) + '</span><span class="mid"><span class="t">' + esc(r.title) + '</span>' + (r.sub ? '<span class="s">' + esc(r.sub) + '</span>' : '') +
      '</span><span class="chev">' + ICON(g.ext ? 'ext' : 'chev', g.ext ? 's16' : '') + '</span></' + g.tag + '>';
    var isTask = r.go.kind === 'tasks' && typeof r.id === 'string' && r.id.indexOf(':') > 0, ver = isTask && r.id.indexOf('verifier_findings:') === 0;
    var off = isTask && state.H_offKey === r.id ? '<span class="help c-danger H_noconn H_attoff" role="status">No connection</span>' : '';
    if (isTask && !ver) return '<div class="H_attrow"><button class="chk H_chk" type="button" role="checkbox" aria-checked="false" aria-label="' + esc('Mark done: ' + r.title) + '" data-act="task-done" data-task="' + esc(r.id) + '">' + ICON('check', 's16') + '</button>' + inner + off + '</div>';
    if (ver) return '<div class="H_attrow H_stack">' + inner + '<button class="btn btn-ghost btn-sm" type="button" data-act="task-done" data-task="' + esc(r.id) + '" aria-label="' + esc(V_word(r.id.slice(18)).label + ': ' + r.title) + '">' + ICON(V_word(r.id.slice(18)).icon, 's16') + V_word(r.id.slice(18)).label + '</button>' + off + '</div>';
    var w = r.go.kind === 'warn' ? findWarn(r.go.key) : null, wk = w && w.kind === 'verifier' && CS.findingKey(w, state.tasks && state.tasks.tasks);
    if (wk) return '<div class="H_attrow H_stack">' + inner + '<button class="btn btn-ghost btn-sm" type="button" data-act="attn-ack" data-warn="' + esc(r.go.key) + '">' + ICON(V_word(wk).icon, 's16') + V_word(wk).label + '</button></div>';
    return inner;
  }
  var E_ALL = { air: ['#calendar', ''], risk: ['#tasks', 'blocks'], overdue: ['#tasks', 'due'], clash: ['#calendar', ''], warn: ['#calendar/warnings', ''], notice: ['#calendar/notices', ''] };
  function E_attnSheet() {
    var att = E_att(), S = state.sheet, staff = state.layout === 'staff', html;
    var at = state.loadedAt ? new Date(state.loadedAt).toISOString() : '';
    var help = att.partial ? 'Some items could not be loaded' : att.phase === 'offline' || att.phase === 'stale' ? (att.phase === 'offline' ? 'No connection' : 'Could not update') + (at ? ' · showing ' + CS.clockLabel(at) : '') : att.phase === 'loading' ? 'Loading' : 'Updated ' + (at ? CS.agoLabel(at) : 'just now');
    html = '<h2 class="ttl" id="cs-h" tabindex="-1">To look at</h2><div class="row-between" style="margin-top:4px"><span class="help">' + esc(help) + '</span>' +
      (att.phase === 'offline' || att.phase === 'stale' || att.partial ? '<button class="btn btn-ghost btn-sm" type="button" data-act="refresh">Try again</button>' : '') + '</div>';
    if (att.phase === 'loading') return html + '<div class="skel" style="height:96px;margin-top:12px"></div>';
    if ((att.phase === 'offline' || att.phase === 'stale') && !state.payload) return html + '<div class="errbox" role="alert" style="margin-top:12px">' + ICON('alert') + '<span>' + (att.phase === 'offline' ? 'Live information needs a connection.' : 'Live information could not be updated.') + '</span></div>';
    var pay = R6_payBlock().replace(/<a class="btn btn-primary R6_pbtn"/g, '$& data-act="sheet-close"'); // the pill counts pay requests, so its list shows them first (Needs you starts closed)
    if (pay) html += '<div style="margin-top:12px">' + pay + '</div>';
    if (att.empty && pay) return html;
    if (att.empty) return html + '<div class="card glass empty" style="margin-top:12px"><div class="disc">' + ICON('checks') + '</div><h2 class="hd">Nothing to look at</h2><p>' +
      (staff ? 'Your tasks and today’s warnings are clear.' : 'Tasks, bookings, the inbox and warnings are all clear.') + '</p></div>';
    att.sections.forEach(function (sec) {
      var lw = sec.key === 'warn' && CS.isSupplies(role()); // s126: supplies has no Warnings screen, so the sheet lists every warning and draws no See all row
      html += '<div class="cap up" style="margin:14px 0 6px">' + esc(sec.label) + '</div><div class="card list">' + (lw ? sec.rows : sec.shown).map(E_rowHtml).join('');
      if (sec.more && sec.key === 'find') html += '<button class="rowi E_more" type="button" data-act="checks-open"><span class="mid"><span class="t">See all ' + sec.more + '</span></span><span class="chev">' + ICON('chev') + '</span></button>';
      else if (sec.more && !lw && E_ALL[sec.key]) { var all = E_ALL[sec.key]; html += '<a class="rowi E_more" href="' + all[0] + '" data-act="' + (all[1] ? 'attn-tasks' : 'sheet-close') + '"' + (all[1] ? ' data-filter="' + all[1] + '"' : '') + '><span class="mid"><span class="t">See all ' + sec.more + '</span></span><span class="chev">' + ICON('chev') + '</span></a>'; }
      html += '</div>';
    });
    return html;
  }
  // A pull on the sheet is the same decision as its Cancel / Close button, so each sheet names its twin; a form with something typed in it never closes on a pull.
  // Close lives in a sticky header on every sheet (44 px, glyph + word, always in view); the bottom of a sheet carries only its own primary action
  // the title moves into the header row (title left, Close right); everything else is the body below it
  function E_sheetPage(S, html) {
    var m = /^<h2 class="ttl"[^>]*>[\s\S]*?<\/h2>/.exec(html), title = m ? m[0] : '';
    var ask = S.confirm ? '<div class="errbox" role="alert" style="margin-bottom:10px"><span>Discard what you typed?</span><span class="row-wrap" style="margin-top:6px"><button class="btn btn-secondary btn-sm" type="button" id="F_keep" data-act="discard-keep">Keep editing</button><button class="btn btn-primary btn-sm" type="button" data-act="' + E_sheetTwin(S.kind) + '">Discard</button></span></div>' : '';
    var day = S.kind === 'day' && state.payload, nav = function (dir, act, label, icon) { return '<button class="iconbtn H_daynav" type="button" data-act="' + act + '" aria-label="' + label + '"' + (CS.H_dayStep(S.key, dir, state.payload.today) ? '' : ' disabled') + '>' + ICON(icon, 's24') + '</button>'; };
    return '<div class="F_sheethead' + (day ? ' H_dayhead' : '') + '">' + (day ? nav(-1, 'day-prev', 'Previous day', 'back') : '') + title + (day ? nav(1, 'day-next', 'Next day', 'chev') : '') + '<button class="btn btn-secondary btn-sm F_close" type="button" data-F-close="1" data-act="' + E_sheetTwin(S.kind) + '">' + ICON('close', 's16') + 'Close</button></div>' + ask + html.slice(title.length);
  }
  function E_sheetTwin(kind) { return kind === 'tour' ? 'tour-skip' : kind === 'add' ? 'task-add-cancel' : kind === 'nadd' ? 'notice-add-cancel' : kind === 'stay' ? 'stay-cancel' : kind === 'rate' ? 'rate-back' : kind === 'nfilter' || kind === 'tfilter' ? 'lf-close' : 'sheet-close'; }
  function E_dirty() {
    var S = state.sheet, a = state.add, b = state.nadd, f = state.rateForm; if (!S) return false;
    if (S.kind === 'add') return !!(a && A_addSig(a) !== a.was);
    if (S.kind === 'nadd') return !!(b && (String(b.title).trim() || b.start || b.hours || String(b.detail).trim()));
    if (S.kind === 'stay') return !!(state.stay && state.stay.names.trim() !== state.stay.init.trim());
    if (RC_isReqSheet(S)) return !S.sent && !!(Object.keys(S.sel || {}).length || String(S.free || '').trim() || String(S.note || '').trim()); // 17 Dec: a request being put together (board 11: a guest request too)
    if (S.kind === 'ask') return !!(Object.keys(S.picks || {}).some(function (k) { return S.picks[k]; }) || String(S.details || '').trim() || S.photo);
    if (S.kind === 'rate') return false; // the confirm sheet restates what was typed on the screen behind it: Escape, the scrim and Close all just close it
    if (S.kind === 'day') { var fld = $('df-label'), live = fld && typeof fld.value === 'string' ? fld.value : ''; return !!(S.formOpen && (String(S.form.label).trim() || String(live).trim())); } // a note being typed on a day
    return false;
  }
  function E_sheetReset(sheet, scrim) { if (sheet && sheet.style) { sheet.style.transition = ''; sheet.style.transform = ''; } if (scrim && scrim.style) scrim.style.opacity = ''; }
  // The announce line (outside every redrawn view): only a refresh the person asked for is read out
  var E_say = false;
  function E_announce() { if (!E_say) return; E_say = false; var l = $('E_attn-live'), a = E_att(); if (l) l.textContent = a.say || ''; }

  // ---------------------------------------------------------------- haptics (E_): CS.E_buzz holds the guards; the choice is a switch on More
  function E_vibe(kind) { return CS.E_buzz(kind, { navigator: navigator, storage: store('localStorage'), doc: document }); }
  function E_canVibrate() { return 'vibrate' in navigator; }
  function E_reduced() { try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } }
  function E_vw() { return window.innerWidth || 360; }
  function E_netErr(e) { var m = String((e && e.message) || e || ''); return /fetch|network|load failed|offline|abort|request timed? ?out|timeout.{0,12}(?:fetch|request)|(?:fetch|request).{0,12}time ?out/i.test(m) || !!(e && e.status === 0); } // a server statement timeout is not "no connection"
  // F_: a sheet is a bottom sheet only below 600 px (37.5 rem, so a large text size gets the dialog sooner too); wider, it is a centred dialog or a side sheet and closes by its button, Escape or the scrim
  function F_bottomSheet() { try { return !(window.matchMedia && window.matchMedia('(min-width: 37.5rem)').matches); } catch (e) { return true; } }

  // ---------------------------------------------------------------- Tasks (D-301)
  // ONE list from tasks_list_v1: reminders, follow-ups, work orders, cleaning issues and open checks. The server limits it to the role
  // (owner and admin see all, everyone else sees their own, redacted) so this screen only draws it. Tap the box to finish a task; the
  // Undo line stays until the next action. Owner and admin can add a reminder.
  function manager() { return !!(state.tasks && state.tasks.manager); }
  function taskRow(t) {
    var done = t.status === 'done', due = CS.taskDue(t.due_at, state.tasks.today), key = t.source + ':' + t.id;
    var meta = [CS.taskKindLabel(t.kind)];
    if (t.due_at) meta.push(CS.taskDueLabel(t.due_at, state.tasks.today));
    if (!t.mine && manager()) meta.push(t.assignee_label ? 'for ' + t.assignee_label : 'unassigned');
    var flags = (t.mine ? pill('info', 'user', 'Yours') : '') + (t.blocks_arrival && !done ? pill('danger', 'alert', 'Blocks arrival') : '') +
      (CS.taskPriorityLabel(t.priority) && !done ? pill(t.priority === 'urgent' ? 'danger' : 'warn', 'alert', CS.taskPriorityLabel(t.priority)) : '');
    // Swipe left: a green "Done" underlay (an "Undo" one on a finished row). The underlay is a real button too, so the gesture is never the only way;
    // a system check (verifier) row never completes on a swipe: it only opens its "Mark handled" button.
    var act = done ? 'task-undo' : 'task-done', ver = t.source === 'verifier_findings', uw = ver && !done ? 148 : 96, ul = done ? 'Undo' : ver ? V_word(t.id).label : 'Done';
    return '<div class="E_swipewrap" style="--E-w:' + uw + 'px"><div class="E_under ' + (done ? 'E_undo' : 'E_done') + '"><button class="E_underbtn" type="button" data-act="' + act + '" data-task="' + esc(key) + '" aria-label="' + esc(ul + ': ' + t.title) + '">' + ICON(ver && !done ? V_word(t.id).icon : 'check', 's24') + esc(ul) + '</button></div>' +
      '<div class="payrow taskrow' + (done ? ' off' : '') + '" data-E-swipe="' + act + '" data-E-verifier="' + (ver ? '1' : '') + '" data-E-w="' + uw + '" data-task="' + esc(key) + '"><button class="chk" type="button" role="checkbox" aria-checked="' + done + '" aria-label="' + esc((done ? 'Done: ' : 'Mark done: ') + t.title) + '" data-act="' + act + '" data-task="' + esc(key) + '">' + ICON('check', 's16') + '</button>' +
      '<div><div class="t"><span' + (done ? ' style="text-decoration:line-through;color:var(--fg-2)"' : '') + '>' + esc(t.title) + '</span></div>' +
      T_context(t) + (t.detail ? '<span class="s dt" style="white-space:pre-line">' + esc(t.detail) + '</span>' + (String(t.detail).length > 120 ? '<button class="btn btn-ghost btn-sm dtmore" type="button" data-act="task-more" aria-expanded="false" style="margin-left:-12px">More</button>' : '') : '') +
      '<span class="s' + (due === 'overdue' && !done ? ' c-danger' : '') + '">' + esc(meta.join(' · ')) + '</span>' + (state.H_offKey === key ? '<span class="s c-danger H_noconn" role="status">No connection</span>' : '') +
      (flags ? '<div class="row-wrap" style="margin-top:6px">' + flags + '</div>' : '') + (t.own && !done ? '<button class="btn btn-ghost btn-sm" type="button" data-act="task-edit" data-task="' + esc(key) + '" aria-label="' + esc('Edit: ' + t.title) + '" style="margin-left:-12px">Edit</button>' : '') + '</div></div></div>'; // 3.11.23: only a task this account made
  }
  // s109: a system check row says what it means, the safe facts (guest, booking, dates), and offers the ways to fix it: open the day, go to the page that fixes it, Mark handled.
  function T_context(t) {
    if (t.status === 'done') return '';
    if (t.source === 'verifier_findings') {
      var tasks = state.tasks && state.tasks.tasks, w = ((state.payload && state.payload.warnings) || []).filter(function (x) { return x && x.kind === 'verifier' && CS.findingKey(x, tasks) === t.id; })[0] || { kind: 'verifier', title: t.title, detail: { check_id: String(t.id).split(':')[0] } };
      var info = CS.warningInfo(w, role()), f = w.facts || {}, acts = '', lines = info.details.slice(1).filter(function (l) { return !/^Check /.test(l); }); // the check id is jargon to staff
      if (/^\d{4}-\d{2}-\d{2}$/.test(String(f.from || ''))) acts += '<button class="btn btn-secondary btn-sm" type="button" data-act="notice-cal" data-date="' + esc(f.from) + '">' + ICON('calendar', 's16') + 'Open ' + esc(CS.dayLabel(f.from)) + '</button>';
      if (info.go) acts += info.go.external ? ext(info.go.href, esc(info.go.label) + ICON('ext', 's16'), 'btn btn-secondary btn-sm') : '<a class="btn btn-secondary btn-sm" href="' + esc(info.go.href) + '">' + esc(info.go.label) + '</a>';
      if (info.resolvable) acts += '<button class="btn btn-primary btn-sm" type="button" data-act="task-done" data-task="' + esc(t.source + ':' + t.id) + '">' + ICON(V_word(t.id).icon, 's16') + V_word(t.id).label + '</button>'; // owner and admin only, like the warning sheet
      return '<div class="T_ctx"><p class="T_why">' + esc(info.meaning) + '</p>' + (lines.length ? '<ul class="T_ctxl">' + lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>' : '') + '<div class="row-wrap T_acts">' + acts + '</div></div>';
    }
    if (/^restock\b/i.test(t.title || '')) return '<div class="row-wrap T_acts"><a class="btn btn-secondary btn-sm" href="#stock">' + ICON('box', 's16') + 'Open Inventory</a></div>';
    return '';
  }
  function addReminderCard() {
    var a = state.add, opts = '<option value="">Anyone / nobody yet</option>' + (state.assignees || []).map(function (u) { return '<option value="' + esc(u.user_id) + '"' + (a.who === u.user_id ? ' selected' : '') + '>' + esc(u.label + ' (' + u.role + ')') + '</option>'; }).join('');
    var own = !manager() || !!a.id, word = a.id ? 'Save' : own ? 'Add task' : 'Add reminder'; // 3.11.23: staff keep their own tasks; an own task has no "For"
    return '<h2 class="ttl" id="cs-h" tabindex="-1">' + (a.id ? 'Edit task' : own ? 'Add a task' : 'Add a reminder') + '</h2><div class="stack" style="margin-top:10px">' +
      '<div class="field"><label for="t-title">What needs doing</label><div class="input"><input id="t-title" maxlength="200" value="' + esc(a.title) + '" autocomplete="off"></div></div>' +
      '<div class="field"><label for="t-due">Due (optional)</label><div class="input"><input id="t-due" type="date" value="' + esc(a.due) + '"></div></div>' +
      (own ? '' : '<div class="field"><label for="t-who">For</label><select class="sel" id="t-who" style="max-width:none;text-align:left;text-align-last:left">' + opts + '</select></div>') +
      '<div class="field"><label for="t-note">Note (optional)</label><div class="input"><input id="t-note" maxlength="1000" value="' + esc(a.note) + '" autocomplete="off"></div></div>' +
      (a.err ? '<div class="errbox" role="alert">' + ICON('alert') + '<span>' + esc(a.err) + '</span></div>' : '') +
      '<div class="row-wrap"><button class="btn btn-primary" type="button" data-act="task-add-save"' + (a.busy ? ' disabled' : '') + '>' + (a.busy ? 'Saving…' : word) + '</button><button class="btn btn-ghost" type="button" data-act="task-add-cancel">Cancel</button>' +
      (a.id ? '<button class="btn btn-ghost c-danger" type="button" data-act="task-own-del"' + (a.busy ? ' disabled' : '') + '>Delete task</button>' : '') + '</div></div>';
  }
  function A_addDraw() { if (state.sheet && state.sheet.kind === 'add') drawSheet(); }
  // Filter chips for the task list: everything, mine, due (overdue or today), blocks the next arrival.
  // 3.11.0 (brief: more than three switches): All, Mine and Due are the switch; Blocks the next arrival is a tick in the Filter sheet, which a Needs you row still opens on.
  function LC_setTask(f) { state.taskOn = f === 'blocks' ? { blocks: true } : {}; state.taskFilter = f === 'blocks' ? 'all' : f; }
  function A_taskPass(t, f, today) {
    return f === 'mine' ? !!t.mine : f === 'due' ? (CS.taskDue(t.due_at, today) === 'overdue' || CS.taskDue(t.due_at, today) === 'today') : f === 'blocks' ? !!t.blocks_arrival : true;
  }
  function renderTasks() {
    var el = $('v-tasks'), head = appbar({ title: 'Tasks', refresh: true, add: state.tasks ? { act: 'task-add-open', label: manager() ? 'Add a reminder' : 'Add a task' } : null }); // 3.4.86: Add a reminder is the + in the top bar
    if (!state.tasks) { el.innerHTML = head + '<div class="screen">' + (state.tasksErr ? '<div class="errbox" role="alert">' + ICON('alert') + '<span>' + esc(state.tasksErr) + ' <button class="btn btn-ghost btn-sm" type="button" data-act="refresh">Try again</button></span></div>' : loadingBlock()) + '</div>'; return; }
    var T = state.tasks, tf = state.taskFilter, open = T.tasks.filter(function (t) { return t.status !== 'done'; });
    var groups = CS.taskGroups(T.tasks.filter(function (t) { return (state.showDone || t.status !== 'done') && A_taskPass(t, tf, T.today) && (!state.taskOn.blocks || A_taskPass(t, 'blocks')); }), T.today), body = '';
    var tabs = [['all', 'All'], ['mine', 'Mine'], ['due', 'Due']].map(function (x) {
      var n = open.filter(function (t) { return A_taskPass(t, x[0], T.today); }).length;
      return '<button type="button" data-tfilter="' + x[0] + '" aria-pressed="' + (x[0] === tf) + '">' + x[1] + ' <span class="LC_n num">' + n + '</span></button>';
    }).join('');
    body += '<div class="LC_tkbar"><div class="LC_seg" role="group" aria-label="Show tasks">' + tabs + '</div>' + LC_fLink('tfilter') + '</div>' + LC_fShowing('tfilter');
    if (state.lastDone) body += '<div class="okbox sr" role="status">' + ICON('check') + '<span>' + esc(state.lastDone.done ? 'Marked done: ' : 'Back on the list: ') + esc(state.lastDone.title) +
      (state.lastDone.source === 'verifier_findings' ? '' : ' <button class="btn btn-ghost btn-sm" type="button" data-act="task-' + (state.lastDone.done ? 'undo' : 'done') + '" data-task="' + esc(state.lastDone.source + ':' + state.lastDone.id) + '" tabindex="-1">' + (state.lastDone.done ? 'Undo' : 'Done again') + '</button>') + '</span></div>'; // read out for screen readers; the toast beside the thumb carries the visible Undo
    if (state.tasksErr) body += '<div class="errbox" role="alert">' + ICON('alert') + '<span>' + esc(state.tasksErr) + '</span></div>';
    if (!groups.length) body += '<div class="card glass empty"><div class="disc">' + ICON('checks') + '</div><h2 class="hd">Nothing to do</h2><p>' + (manager() ? 'Add a reminder, or wait for a cleaning issue or a check to land here.' : 'Nothing is waiting for you. Tap + to add your own task.') + '</p></div>';
    groups.forEach(function (g) { body += '<div><div class="cap up" style="margin-bottom:6px">' + esc(g.label) + ' (' + g.tasks.length + ')</div><div class="card list">' + g.tasks.map(taskRow).join('') + '</div></div>'; });
    body += '<button class="btn btn-ghost" type="button" data-act="tasks-toggle-done" aria-pressed="' + !!state.showDone + '">' + (state.showDone ? 'Hide done' : 'Show done (14 days)') + '</button>';
    el.innerHTML = head + '<div class="screen">' + (manager() ? '' : '<p class="sub" style="margin:0 0 4px">What is yours to do.</p>') + '<p class="help H_help" style="margin:0 0 12px">Swipe a task left to mark it done, or tap its box.</p><div class="stack">' + body + '</div></div>';
    H_taskPeek();
  }
  // The first time Tasks opens, the first row peeks 32 px left over 240 ms and shows the Done underlay; never again once a swipe has worked on this phone (cs_swiped).
  function H_taskPeek() {
    if (state.H_peekedTask || current !== 'tasks' || E_reduced()) return;
    var ls = store('localStorage'); try { if (ls && ls.getItem('cs_swiped') === '1') { state.H_peekedTask = true; return; } } catch (e) {}
    var row = document.querySelector('#v-tasks .taskrow[data-E-swipe]'); if (!row || !row.style) return;
    state.H_peekedTask = true; var w = row.parentNode; if (w && w.classList) w.classList.add('E_live');
    E_tr(row, 120); row.style.transform = 'translateX(-32px)';
    setTimeout(function () { E_tr(row, 120); row.style.transform = ''; setTimeout(function () { if (w && w.classList && !w.classList.contains('E_open')) w.classList.remove('E_live'); }, 160); }, 360);
  }
  var H_tasksGen = 0, H_taskQ = {};
  // The writes for one task go out one after the other (done, then Undo), so the server sees them in the order the person tapped.
  function H_serial(key, fn) { var p = (H_taskQ[key] || Promise.resolve()).then(fn, fn); H_taskQ[key] = p.then(null, function () {}); return p; }
  function loadTasks() {
    if (!state.access) return Promise.resolve();
    state.tasksLoading = true; var gen = ++H_tasksGen; // 3.1.1: only the newest read counts. A slow read that started before an Undo must never land after the read that followed it
    return sb.rpc('tasks_list_v1', { p_property_id: pid(), p_include_done: state.showDone }).then(function (r) {
      if (gen !== H_tasksGen) return;
      if (r.error) throw r.error;
      var d = r.data; if (!d || d.ok === false) throw new Error('denied');
      CS.assertNoMoney(d.tasks || []);
      state.tasks = { manager: d.manager === true, today: d.today || CS.manilaToday(), tasks: d.tasks || [] }; state.tasksErr = ''; state.tasksDenied = false;
      var bd = H_badgeOf(state.tasks); CS.FC_save(FC_store(), FC_meta(), { badge: { today: state.tasks.today, due: bd.due, late: bd.late } }, Date.now()); // feel: only the counts; task titles can name a guest
    }).catch(function (e) {
      if (gen !== H_tasksGen) return;
      state.tasksDenied = !!(e && e.message === 'denied'); if (state.tasksDenied) H_cacheBadge = null;
      state.tasksErr = e && e.message === 'denied' ? 'Tasks are not available for this account.' : !E_netErr(e) ? (state.tasks ? 'Could not update. Showing the last update.' : 'Could not update.') : state.tasks ? 'Live information needs a connection. Showing the last update.' : 'Live information needs a connection.';
    }).then(function () { if (gen !== H_tasksGen) return; state.tasksLoading = false; if (state.layout && current !== 'door') { if (current === 'tasks') renderTasks(); else if (current === 'home') render('home'); renderTabs(current); } H_offlineSync(); }); // Home too: the pill waits for the tasks
  }
  function findTask(key) {
    var i = key.indexOf(':'), src = key.slice(0, i), id = key.slice(i + 1), list = state.tasks ? state.tasks.tasks : [];
    for (var k = 0; k < list.length; k++) if (list[k].source === src && list[k].id === id) return list[k];
    return null;
  }
  function E_undoAct(t, key, done) { return t.source === 'verifier_findings' ? null : { act: done ? 'task-undo' : 'task-done', task: key, text: done ? 'Undo' : 'Done again', label: (done ? 'Undo: ' : 'Done again: ') + t.title }; }
  function setTaskDone(key, done) {
    var t = findTask(key), L = state.lastDone;
    // The server hides a finished task once the list reloads, so Undo works from the remembered one.
    var restored = false; // 3.1.1: Undo after the reload has landed puts the remembered row back into the list at once, before any write
    if (!t && L && L.source + ':' + L.id === key) t = Object.assign({}, L.task || { source: L.source, id: L.id, title: L.title }, { status: done ? 'open' : 'done' });
    if (!t || t.status === (done ? 'done' : 'open')) return;
    if (navigator.onLine === false) { state.H_offKey = key; E_vibe('error'); if (current === 'tasks') renderTasks(); if (state.sheet && state.sheet.kind === 'attn') drawSheet(); return; } // MF8: no queue; the row says so under itself
    state.H_offKey = '';
    t.status = done ? 'done' : 'open';
    if (!done && state.tasks && !findTask(key)) { var at = L && typeof L.idx === 'number' ? Math.max(0, Math.min(L.idx, state.tasks.tasks.length)) : state.tasks.tasks.length; state.tasks.tasks.splice(at, 0, t); restored = true; }
    state.lastDone = { source: t.source, id: t.id, title: t.title, done: done, task: t, idx: state.tasks ? Math.max(0, state.tasks.tasks.indexOf(t)) : 0 }; state.tasksErr = ''; if (current === 'tasks') renderTasks(); renderTabs(current); if (state.sheet && state.sheet.kind === 'attn') drawSheet();
    E_vibe('tap'); // one buzz for the confirm; the same path whether the box, the underlay button or the swipe asked
    toast(done ? (t.source === 'verifier_findings' && V_red(t.id) ? 'Snoozed for 3 days' : 'Marked done') : 'Back on the list', E_undoAct(t, key, done));
    var call = H_serial(key, function () { return t.source === 'verifier_findings' ? sb.rpc('ack_verifier_finding_v1', { p_key: t.id })
      : sb.rpc('task_set_done_v1', { p_property_id: pid(), p_source: t.source, p_id: t.id, p_done: done }); });
    var msg = '';
    call.then(function (r) { if (r.error) throw r.error; if (DEMO) toast(done ? 'Marked done' : 'Back on the list', E_undoAct(t, key, done), 'Demo: nothing was saved'); }).catch(function (e) { // demo: the real toast stays, the demo note is its sub-line
      t.status = done ? 'open' : 'done'; state.lastDone = null;
      if (restored && state.tasks) { var gone = state.tasks.tasks.indexOf(t); if (gone >= 0) state.tasks.tasks.splice(gone, 1); if (current === 'tasks') renderTasks(); } // the un-done write failed: the row goes out again
      msg = e && (e.code === '42501' || e.code === 'P0002') ? 'That task is not yours to change.' : 'That did not save. Check your signal and try again.'; E_vibe('error');
    }).then(function () { return loadTasks(); }).then(function () { if (msg) { toast(msg); if (current === 'tasks') renderTasks(); } }); // a failed save: the plain error replaces the Undo toast, the row is back
  }
  function openAdd(t) { // t: an own task to edit
    state.add = { id: t ? t.id : '', title: t ? t.title : '', due: t && t.due_at ? CS.manilaToday(new Date(t.due_at)) : '', who: '', note: t && t.detail || '', err: '', busy: false, key: 'rem-' + (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(16).slice(2)) };
    state.add.was = A_addSig(state.add);
    if (manager() && !t && !state.assignees) sb.rpc('task_assignees_v1', { p_property_id: pid() }).then(function (r) { if (!r.error && r.data && r.data.staff) { state.assignees = r.data.staff; if (state.add) A_addDraw(); } });
    openSheet('add', 'add');
  }
  function A_addSig(a) { return JSON.stringify([String(a.title).trim(), a.due, a.who, String(a.note).trim()]); }
  function saveAdd() {
    var a = state.add; if (!a || a.busy) return;
    var bad = CS.reminderProblem(a.title); if (bad) { a.err = bad; A_addDraw(); return; }
    a.busy = true; a.err = ''; A_addDraw();
    (a.id || !manager() ? sb.rpc('task_own_save_v1', { p_property_id: pid(), p_id: a.id || null, p_title: a.title.trim(), p_due_at: CS.dueFromDate(a.due), p_note: a.note.trim() || null, p_idempotency_key: a.key })
      : sb.rpc('task_add_reminder_v1', { p_property_id: pid(), p_title: a.title.trim(), p_due_at: CS.dueFromDate(a.due), p_assignee_user_id: a.who || null, p_note: a.note.trim() || null, p_idempotency_key: a.key })).then(function (r) {
      if (r.error) throw r.error;
      state.add = null; state.lastDone = null; closeSheet(); E_vibe('tap'); return loadTasks();
    }).catch(function (e) {
      a.busy = false; E_vibe('error'); a.err = e && e.code === '42501' ? (manager() ? 'Only the owner and admins can add reminders.' : 'Tasks are not available for this account.') : e && e.code === 'P0002' ? 'That task is done or deleted, so it cannot change.' : e && e.code === '22023' && e.message ? e.message : 'That did not save. Check your signal and try again.'; A_addDraw();
    });
  }
  // 3.11.23: delete an own task (it leaves every list), with Undo. The server refuses a task that somebody else made.
  function delOwn(id, undo) {
    var a = state.add; if (!undo) { if (!a || a.busy) return; a.busy = true; a.err = ''; A_addDraw(); }
    return sb.rpc('task_own_delete_v1', { p_property_id: pid(), p_id: id, p_undo: !!undo }).then(function (r) {
      if (r.error) throw r.error;
      if (!undo) { state.add = null; state.lastDone = null; closeSheet(); }
      E_vibe('tap'); toast(undo ? 'Back on the list' : 'Task deleted', undo ? null : { act: 'task-own-undel', task: id, text: 'Undo', label: 'Undo: delete task' }); return loadTasks();
    }).catch(function () {
      var msg = 'That did not save. Check your signal and try again.'; E_vibe('error');
      if (undo || state.add !== a) { toast(msg); return; } a.busy = false; a.err = msg; A_addDraw();
    });
  }

  // ---------------------------------------------------------------- Pay rates (D-301, owner and admin)
  // One source: cleaner_rate_schedule. The staff app and payment requests read the row in force on the clean's date. This screen only
  // ADDS a dated row (admin_add_pay_rate_v1: append-only, audited); history is never changed.
  function renderPayRates() {
    var el = $('v-payrates'), head = appbar({ title: 'Pay rates', back: '#home', refresh: true });
    if (!state.rates) { el.innerHTML = head + '<div class="screen">' + (state.ratesErr ? '<div class="errbox" role="alert">' + ICON('alert') + '<span>' + esc(state.ratesErr) + ' <button class="btn btn-ghost btn-sm" type="button" data-act="refresh">Try again</button></span></div>' : loadingBlock()) + '</div>'; return; }
    if (R6_OFF) { R6_payRates(el, head); return; } // 3.9.3 set A (board R6PayRates): Cleaner or Supplies in one form, no explainer paragraphs
    var R = state.rates, f = state.rateForm, earliest = CS.earliestRateStart(R.history, R.today), cur = R.in_force;
    var fld = function (id, label, val, extra) { return '<div class="field"><label for="' + id + '">' + label + '</label><div class="input"><input id="' + id + '" value="' + esc(val) + '" ' + (extra || '') + '></div></div>'; };
    el.innerHTML = head + '<div class="screen"><p class="sub" style="margin:0 0 12px">The staff app and payment requests use these rates. A request reads the rate in force on the date of the clean.</p><div class="stack">' +
      '<div class="card"><span class="cap up">In force today</span>' + (cur ? '<p class="strong num" style="margin:8px 0 0">' + esc(CS.rateLine(cur, P.peso)) + '</p><p class="help" style="margin:4px 0 0">Since ' + esc(CS.dayLabel(cur.effective_from) + ' ' + cur.effective_from.slice(0, 4)) + (cur.note ? ' · ' + esc(cur.note) : '') + '</p>' : '<p class="sub" style="margin-top:8px">No rate is in force today. Add one below.</p>') +
      (R.next ? '<p class="sub num" style="margin:10px 0 0">' + pill('info', 'clock', 'Scheduled') + ' ' + esc(CS.rateLine(R.next, P.peso)) + ' · starts ' + esc(CS.dayLabel(R.next.effective_from)) + '</p>' : '') + '</div>' +
      '<div class="card"><h2 class="hd">Add a new rate</h2><p class="help" style="margin:4px 0 10px">It starts on the date you pick. Earlier dates keep their rate; nothing is overwritten.</p><div class="stack">' +
      fld('r-from', 'Starts on', f.from, 'type="date" min="' + esc(earliest) + '"') +
      fld('r-regular', 'Per clean (PHP)', f.regular, 'inputmode="decimal" placeholder="' + esc(cur && cur.regular_rate != null ? cur.regular_rate : '') + '"') +
      fld('r-general', 'Per deep clean (PHP)', f.general, 'inputmode="decimal" placeholder="' + esc(cur && cur.general_rate != null ? cur.general_rate : '') + '"') +
      fld('r-transport', 'Transport (PHP, empty if included)', f.transport, 'inputmode="decimal" placeholder="included"') +
      fld('r-note', 'Why (kept in the audit history)', f.note, 'maxlength="500" autocomplete="off"') +
      '<div class="errbox" id="r-problem" role="alert" hidden></div>' +
      '<button class="btn btn-primary" type="button" data-act="rate-save" disabled>' + (state.rateSaving ? 'Saving…' : 'Add rate') + '</button><p class="help" style="margin:0;text-align:center">You will confirm before it saves.</p></div></div>' +
      '<div><div class="cap up" style="margin-bottom:6px">History</div><div class="card list">' + (R.history || []).slice(0, state.ratesMore ? undefined : 1).map(function (h) {
        return '<div class="rowi" style="cursor:default"><span class="lead">' + ICON('cash') + '</span><span class="mid"><span class="t num">' + esc(CS.dayLabel(h.effective_from) + ' ' + h.effective_from.slice(0, 4)) + '</span><span class="s num">' + esc(CS.rateLine(h, P.peso)) + (h.note ? ' · ' + esc(h.note) : '') + '</span></span></div>';
      }).join('') + '</div>' + ((R.history || []).length > 1 ? '<button class="btn btn-ghost" type="button" data-act="rates-more" aria-expanded="' + !!state.ratesMore + '" style="margin-top:6px">' + (state.ratesMore ? 'Hide earlier rates' : 'Show ' + CS.plural((R.history || []).length - 1, 'earlier rate')) + ICON(state.ratesMore ? 'back' : 'chevdown', 's16') + '</button>' : '') + '</div></div></div>';
    syncRate();
  }
  // 3.9.3 set A (board R6PayRates): In force today shows the cleaner rate and the supplies rate per run; Add a new rate picks Cleaner or Supplies; the supplies rate saves with
  // admin_add_role_pay_rate_v1 (live since r5), the cleaner rate with admin_add_pay_rate_v1 as before. History lists both, newest first. Nothing explains itself on the screen.
  function R6_sup() { return CS.R6_supRates(state.rates); }
  function R6_earliest(f) { var R = state.rates, sp = R6_sup(); return f && f.who === 'supplies' ? CS.earliestRateStart(sp ? sp.history : [], R.today) : CS.earliestRateStart(R.history, R.today); }
  function R6_rateBad(f) { var R = state.rates; return f.who === 'supplies' ? CS.R6_runProblem(f, R6_earliest(f), R.today) : CS.rateProblem(f, R6_earliest(f), R.today); }
  function R6_payRates(el, head) {
    var R = state.rates, f = state.rateForm, sp = R6_sup(), sup = f.who === 'supplies' && !!sp, cur = R.in_force, earliest = R6_earliest(f);
    if (f.from < earliest) f.from = earliest;
    var fld = function (id, label, val, extra) { return '<div class="field"><label for="' + id + '">' + label + '</label><div class="input"><input id="' + id + '" value="' + esc(val) + '" ' + (extra || '') + '></div></div>'; };
    var since = function (r) { return CS.dayLabel(r.effective_from) + ' ' + r.effective_from.slice(0, 4); };
    var supNow = sp ? '<div class="R6P_sup"><p class="strong num" style="margin:0">' + (sp.in_force ? esc('Supplies \u00b7 ' + CS.R6_runLine(sp.in_force, P.peso)) : 'Supplies <span class="pill p-warn">No rate yet</span>') + '</p><p class="help" style="margin:4px 0 0">' + esc(sp.in_force ? 'Since ' + since(sp.in_force) + (sp.in_force.note ? ' \u00b7 ' + sp.in_force.note : '') : 'Per supplies run') + '</p>' +
      (sp.next ? '<p class="sub num" style="margin:10px 0 0">' + pill('info', 'clock', 'Scheduled') + ' ' + esc(CS.R6_runLine(sp.next, P.peso)) + ' \u00b7 starts ' + esc(CS.dayLabel(sp.next.effective_from)) + '</p>' : '') + '</div>' : '';
    var who = sp ? '<div class="field"><span class="lbl" id="r-who">For</span><div class="seg R6P_seg" role="radiogroup" aria-labelledby="r-who">' + [['cleaner', 'Cleaner'], ['supplies', 'Supplies']].map(function (w) { var on = (w[0] === 'supplies') === sup; return '<button class="btn" type="button" role="radio" data-act="rate-who" data-v="' + w[0] + '" aria-checked="' + on + '">' + w[1] + '</button>'; }).join('') + '</div></div>' : '';
    var hist = CS.R6_rateHist(R, P.peso);
    el.innerHTML = head + '<div class="screen"><div class="stack">' +
      '<div class="card"><span class="cap up">In force today</span>' + (cur ? '<p class="strong num" style="margin:8px 0 0">' + esc(CS.R6_rateLine(cur, P.peso)) + '</p><p class="help" style="margin:4px 0 0">' + esc('Cleaner \u00b7 since ' + since(cur) + (cur.note ? ' \u00b7 ' + cur.note : '')) + '</p>' : '<p class="sub" style="margin-top:8px">No rate is in force today. Add one below.</p>') +
      (R.next ? '<p class="sub num" style="margin:10px 0 0">' + pill('info', 'clock', 'Scheduled') + ' ' + esc(CS.R6_rateLine(R.next, P.peso)) + ' \u00b7 starts ' + esc(CS.dayLabel(R.next.effective_from)) + '</p>' : '') + supNow + '</div>' +
      '<div class="card"><h2 class="hd">Add a new rate</h2><div class="stack">' + who +
      fld('r-from', 'Starts on', f.from, 'type="date" min="' + esc(earliest) + '"') +
      (sup ? fld('r-run', 'Per supplies run (PHP)', f.run || '', 'inputmode="decimal" placeholder="' + esc(sp.in_force && sp.in_force.rate != null ? sp.in_force.rate : '') + '"')
        : fld('r-regular', 'Cleaning fee per stay (PHP)', f.regular, 'inputmode="decimal" placeholder="' + esc(cur && cur.regular_rate != null ? cur.regular_rate : '') + '"') +
          fld('r-general', 'Per deep clean (PHP)', f.general, 'inputmode="decimal" placeholder="' + esc(cur && cur.general_rate != null ? cur.general_rate : '') + '"') +
          fld('r-transport', 'Transport (PHP, empty if included)', f.transport, 'inputmode="decimal" placeholder="included"')) +
      fld('r-note', 'Why (kept in the audit history)', f.note, 'maxlength="500" autocomplete="off"') +
      '<div class="errbox" id="r-problem" role="alert" hidden></div>' +
      '<button class="btn btn-primary" type="button" data-act="rate-save" disabled>' + (state.rateSaving ? 'Saving\u2026' : sup ? 'Add supplies rate' : sp ? 'Add cleaner rate' : 'Add rate') + '</button><p class="help" style="margin:0;text-align:center">You will confirm before it saves.</p></div></div>' +
      '<div><div class="cap up" style="margin-bottom:6px">History</div><div class="card list">' + hist.slice(0, state.ratesMore ? undefined : 1).map(function (h) {
        return '<div class="rowi" style="cursor:default"><span class="lead">' + ICON('cash') + '</span><span class="mid"><span class="t num">' + esc(CS.dayLabel(h.from) + ' ' + h.from.slice(0, 4)) + '</span><span class="s num">' + esc(h.line) + '</span></span></div>';
      }).join('') + '</div>' + (hist.length > 1 ? '<button class="btn btn-ghost" type="button" data-act="rates-more" aria-expanded="' + !!state.ratesMore + '" style="margin-top:6px">' + (state.ratesMore ? 'Hide earlier rates' : 'Show ' + CS.plural(hist.length - 1, 'earlier rate')) + ICON(state.ratesMore ? 'back' : 'chevdown', 's16') + '</button>' : '') + '</div></div></div>';
    syncRate();
  }
  function R6_rateWho(v) { var f = state.rateForm; if (!f || state.rateSaving || !R6_sup()) return; f.who = v === 'supplies' ? 'supplies' : 'cleaner'; f.err = ''; f.from = R6_earliest(f); E_vibe('tap'); renderPayRates(); }
  // The save button and the one-line reason follow the typed values without redrawing the form (a redraw would drop the keyboard).
  function syncRate() {
    var f = state.rateForm, R = state.rates; if (!f || !R) return;
    if (R6_OFF) { var b6 = R6_rateBad(f), t6 = !!(f.regular || f.general || f.transport || f.run || f.note), m6 = f.err || (t6 ? b6 : ''), x6 = $('r-problem'); if (x6) { x6.hidden = !m6; x6.innerHTML = m6 ? ICON('alert') + '<span>' + esc(m6) + '</span>' : ''; } var s6 = document.querySelector('#v-payrates [data-act="rate-save"]'); if (s6) s6.disabled = !!b6 || state.rateSaving; return; }
    var bad = CS.rateProblem(f, CS.earliestRateStart(R.history, R.today), R.today), typed = !!(f.regular || f.general || f.transport || f.note), msg = f.err || (typed ? bad : '');
    var box = $('r-problem'); if (box) { box.hidden = !msg; box.innerHTML = msg ? ICON('alert') + '<span>' + esc(msg) + '</span>' : ''; }
    var b = document.querySelector('#v-payrates [data-act="rate-save"]'); if (b) b.disabled = !!bad || state.rateSaving;
  }
  function loadRates() {
    if (!state.access || !CS.canEditRates(state.access.role)) return Promise.resolve();
    return sb.rpc('admin_pay_rates_v1', { p_property_id: pid() }).then(function (r) {
      if (r.error) throw r.error;
      var d = r.data; if (!d || d.ok === false) throw new Error('denied');
      state.rates = d; state.ratesErr = '';
      if (!state.rateForm) state.rateForm = { from: CS.earliestRateStart(d.history, d.today), regular: '', general: '', transport: '', note: '', err: '', who: 'cleaner', run: '' };
      else if (state.rateForm.from < CS.earliestRateStart(d.history, d.today)) state.rateForm.from = CS.earliestRateStart(d.history, d.today);
    }).catch(function (e) {
      state.ratesErr = e && (e.code === '42501' || e.message === 'denied') ? 'Only the owner and admins can see pay rates.' : CS.rpcMissing(e) ? 'Pay rates are available after the next update.' : 'Live information needs a connection.';
    }).then(function () { if (current === 'payrates') renderPayRates(); });
  }
  // Add rate: the button validates and opens a sheet that restates the rate, who it applies to and the start date. Only "Save rate" there sends anything.
  function A_rateOpen() {
    var f = state.rateForm, R = state.rates; if (!f || !R || state.rateSaving || !CS.canEditRates(role())) return;
    if (R6_OFF ? R6_rateBad(f) : CS.rateProblem(f, CS.earliestRateStart(R.history, R.today), R.today)) { syncRate(); return; }
    openSheet('rate', 'rate-save');
  }
  function A_rateConfirm() {
    if (R6_OFF && state.rateForm && state.rateForm.who === 'supplies') { var ra = CS.R6_runArgs(pid(), state.rateForm); // 3.9.3 set A: the supplies rate, restated
      return '<h2 class="ttl" id="cs-h" tabindex="-1">Save this rate?</h2><p class="strong num" style="margin:10px 0 0">' + esc(CS.R6_runLine({ rate: ra.p_rate }, P.peso)) + '</p>' +
        '<p class="sub" style="margin:6px 0 0">' + esc('Applies to supplies runs on or after ' + CS.dayLabel(ra.p_effective_from) + ' ' + ra.p_effective_from.slice(0, 4) + '.') + '</p>' + (ra.p_note ? '<p class="help" style="margin:6px 0 0">' + esc(ra.p_note) + '</p>' : '') +
        '<div class="stack" style="margin-top:14px"><button class="btn btn-primary btn-block" type="button" data-act="rate-confirm">Save rate</button><button class="btn btn-ghost btn-block" type="button" data-act="rate-back">Go back</button></div>'; }
    var a = CS.rateArgs(pid(), state.rateForm), row = { regular_rate: a.p_regular, general_rate: a.p_general, transport_rate: a.p_transport };
    return '<h2 class="ttl" id="cs-h" tabindex="-1">Save this rate?</h2><p class="strong num" style="margin:10px 0 0">' + esc(R6_OFF ? CS.R6_rateLine(row, P.peso) : CS.rateLine(row, P.peso)) + '</p>' +
      '<p class="sub" style="margin:6px 0 0">Applies to every cleaner, for cleans on or after ' + esc(CS.dayLabel(a.p_effective_from) + ' ' + a.p_effective_from.slice(0, 4)) + '. Earlier dates keep their rate; nothing is overwritten.</p>' + (a.p_note ? '<p class="help" style="margin:6px 0 0">' + esc(a.p_note) + '</p>' : '') +
      '<div class="stack" style="margin-top:14px"><button class="btn btn-primary btn-block" type="button" data-act="rate-confirm">Save rate</button><button class="btn btn-ghost btn-block" type="button" data-act="rate-back">Go back</button></div>';
  }
  function saveRate() {
    var f = state.rateForm, R = state.rates; if (!f || !R || state.rateSaving || !CS.canEditRates(role())) return;
    closeSheet();
    if (R6_OFF ? R6_rateBad(f) : CS.rateProblem(f, CS.earliestRateStart(R.history, R.today), R.today)) { syncRate(); return; }
    state.rateSaving = true; f.err = ''; syncRate();
    var run = R6_OFF && f.who === 'supplies'; // 3.9.3 set A: the supplies rate per run (admin_add_role_pay_rate_v1, live since r5)
    sb.rpc(run ? 'admin_add_role_pay_rate_v1' : 'admin_add_pay_rate_v1', run ? CS.R6_runArgs(pid(), f) : CS.rateArgs(pid(), f)).then(function (r) {
      if (r.error) throw r.error;
      state.rateForm = null; state.rateSaving = false; E_vibe('tap'); return loadRates();
    }).catch(function (e) {
      state.rateSaving = false; E_vibe('error'); f.err = CS.rpcMissing(e) ? 'Available after the next update.' : e && e.code === '42501' ? 'Only the owner and admins can change pay rates.' : e && e.code === '22023' && e.message ? e.message : 'That did not save. Check your signal and try again.'; syncRate();
    });
  }

  // ---------------------------------------------------------------- Cassy reply (s76, owner and admin)
  // The guest's message (typed, or a screenshot shrunk here to a JPEG) goes to guest-reply-draft with the user's own session token; the
  // function re-checks the role. What the guest sent and the drafts live in memory for the open session only, never in storage.
  // #v-reply holds a persistent live region (#rp-live) and the redrawn body (#rp-body): announcements survive every redraw.
  var RP_NAME = { messenger: 'Messenger', airbnb: 'Airbnb' };
  function RP_seg(on) { return '<div class="LC_seg RP_seg" role="group" aria-label="Cassy"><a href="#reply" aria-pressed="' + (on === 'reply') + '"' + (on === 'reply' ? ' aria-current="page"' : '') + '>Draft a reply</a><a href="#reply/templates" aria-pressed="' + (on === 'tpl') + '"' + (on === 'tpl' ? ' aria-current="page"' : '') + '>Templates</a></div>'; }
  function newReply() { return { step: 'pick', mode: 'text', text: '', name: '', platform: 'messenger', image: null, imageName: '', shrinking: false, busy: false, err: '', signout: false, result: null, copied: -1 }; }
  function rpErr(R) {
    return R.err ? '<div class="errbox" id="rp-err" role="alert" tabindex="-1">' + ICON('alert') + '<span>' + esc(R.err) + (R.signout ? ' <button class="btn btn-ghost btn-sm" type="button" data-act="signout">Sign out</button>' : '') + '</span></div>' : '';
  }
  function rpLive(msg) { var l = $('rp-live'); if (l) l.textContent = msg || ''; }
  function rpFocus(id) { var f = $(id); if (f && f.focus) f.focus(); }
  function rpPlatform(R) {
    return '<div class="field"><span class="lbl" id="rp-pl">Where did the guest write?</span><div class="seg" role="group" aria-labelledby="rp-pl">' +
      ['messenger', 'airbnb'].map(function (p) { return '<button class="btn btn-secondary" type="button" data-act="reply-platform" data-platform="' + p + '" aria-pressed="' + (R.platform === p) + '">' + RP_NAME[p] + '</button>'; }).join('') + '</div></div>';
  }
  // 3.4.10: links chosen under the drafts are added to the end of every draft as it is shown and copied. The choice is a per-phone
  // convenience kept in localStorage (cs_reply_links); a blocked or empty store just means no links are on.
  function rpLinks() {
    if (!state.replyLinks) { try { var ls = store('localStorage'); state.replyLinks = CS.replyLinkIds(JSON.parse(ls && ls.getItem('cs_reply_links') || '[]')); } catch (e) { state.replyLinks = []; } }
    return state.replyLinks;
  }
  function rpLinkToggle(id) {
    var on = rpLinks().slice(), k = on.indexOf(id); if (k >= 0) on.splice(k, 1); else on.push(id);
    state.replyLinks = CS.replyLinkIds(on);
    try { var ls = store('localStorage'); if (ls) ls.setItem('cs_reply_links', JSON.stringify(state.replyLinks)); } catch (e) {}
  }
  // s140: the Wi-Fi details are not in the public files. A signed-in phone reads them from app_settings with its staff session and keeps
  // them in memory only (no localStorage, no cache). The demo never reads: it shows a placeholder. status: '' | 'loading' | 'ok' | 'fail'.
  function rpWifi() { return state.wifi || (state.wifi = { status: '', line: '' }); }
  function rpExtra() { var W = rpWifi(), T = typeof A_houseT === 'function' ? A_houseT() : null; return { wifi: W.line, address: W.address || '', area: W.area || '', times: T && T.inLabel && T.outLabel ? 'Check-in from ' + T.inLabel + ', check-out by ' + T.outLabel : '' }; }
  function rpLoadWifi(force) {
    var W = rpWifi();
    if (DEMO || W.status === 'loading' || (W.status === 'ok' && !force)) return;
    W.status = 'loading';
    var slow = setTimeout(function () { done(''); }, 10000); // a read that never answers ends as "Could not load" with Retry
    var done = function (line) {
      clearTimeout(slow);
      if (state.wifi !== W || (!line && W.line)) return; // signed out meanwhile, or a late miss after a good read
      W.line = line; W.status = line ? 'ok' : 'fail';
      var R = state.reply; if (current === 'reply' && R && !R.busy && (R.step === 'pick' || R.step === 'done')) renderReply();
    };
    try {
      sb.from('app_settings').select('key,value').in('key', ['wifi_ssid', 'wifi_password', 'house_address', 'house_area']).then(function (r) {
        var m = {}; ((r && !r.error && r.data) || []).forEach(function (x) { m[x.key] = x.value; });
        var sv = typeof R5_sv === 'function' ? R5_sv : function (v) { return typeof v === 'string' ? v.trim() : ''; }; W.address = sv(m.house_address); W.area = sv(m.house_area); // 3.9.0: the address lines from app_settings
        done(CS.wifiLine(m.wifi_ssid, m.wifi_password));
      }, function () { done(''); });
    } catch (e) { done(''); }
  }
  function rpServerRow(l) {
    var W = rpWifi(), v = String(rpExtra()[l.id] || ''), head = '<div class="H_recent"><p class="sub" style="margin:0"><b>' + esc(l.label) + '</b><br><span class="num">'; // 3.9.0: every server row (Wi-Fi, address, area, times) the same way
    if (v) return head + esc(v) + '</span></p><button class="btn btn-ghost btn-sm" type="button" data-act="copy" data-copy="' + esc(v) + '" aria-label="' + esc('Copy ' + l.label) + '">Copy</button></div>';
    if (DEMO) return head + 'Shown after sign-in</span></p></div>';
    if (W.status === 'fail' || (W.status === 'ok' && l.id !== 'wifi')) return head + (W.status === 'ok' ? 'Not set yet' : 'Could not load') + '</span></p>' + (W.status === 'fail' ? '<button class="btn btn-ghost btn-sm" type="button" data-act="wifi-retry" aria-label="' + esc('Try loading ' + l.label + ' again') + '">Retry</button>' : '') + '</div>';
    return head + 'Loading…</span></p></div>';
  }
  function rpLinkSwitches() {
    var on = rpLinks(), noWifi = on.indexOf('wifi') >= 0 && !rpWifi().line;
    return '<section class="card glass" aria-label="Add links to the reply"><h2 class="hd">Add links to the reply</h2><div class="stack" style="margin-top:8px">' + CS.COMMON_LINKS.map(function (l) {
      return '<button class="btn btn-secondary btn-sm" type="button" data-act="reply-link" data-id="' + esc(l.id) + '" aria-pressed="' + (on.indexOf(l.id) >= 0) + '">' + (on.indexOf(l.id) >= 0 ? ICON('check', 's16') : '') + esc(l.label) + '</button>';
    }).join('') + '</div><p class="help" style="margin:8px 0 0">Links you switch on are added to the end of each draft and to what you copy. This phone remembers your choice.' + (noWifi ? ' Wi-Fi details are ' + (DEMO ? 'shown after sign-in' : rpWifi().status === 'fail' ? 'not loaded' : 'still loading') + ', so they are left out.' : '') + '</p></section>';
  }
  // focus: 'heading' (the new screen's heading), 'error' (the error message), or nothing (the user is mid-typing).
  function renderReply(focus) {
    var el = $('rp-body'), R = state.reply || (state.reply = newReply()), head = appbar({ title: 'Cassy', back: '#more' }), body;
    if (R.step === 'done' && R.result && !R.busy) {
      var X = R.result, who = (X.guestName ? X.guestName + ' · ' : '') + RP_NAME[X.platform];
      body = rpErr(R) + '<div class="card"><h2 class="cap up" id="rp-h" tabindex="-1">Replying to · ' + esc(who) + '</h2><p class="rp-quote">' + esc(CS.clampText(X.guestText, 280)) + '</p></div>' +
        (X.header ? '<p class="sub" style="margin:0">' + esc(X.header) + '</p>' : '') + rpLinkSwitches() +
        X.options.map(function (o, i) {
          return '<div class="card H_draft"><span class="cap up">' + esc(o.label || (X.options.length > 1 ? 'Reply ' + (i + 1) : 'Reply')) + '</span><p class="rp-reply">' + esc(CS.withLinks(o.text, rpLinks(), rpExtra())) + '</p>' +
            '<button class="btn btn-primary btn-block" type="button" data-act="reply-copy" data-i="' + i + '" style="margin-top:12px">' + (R.copied === i ? ICON('check', 's16') + 'Copied' : 'Copy') + '</button></div>';
        }).join('') +
        (X.platform === 'messenger' ? ext(CS.MESSENGER_INBOX, ICON('chat', 's16') + 'Open Messenger inbox', 'btn btn-secondary btn-block', R.copied >= 0 ? ' id="rp-inbox"' : ' id="rp-inbox" hidden') : '') +
        '<button class="btn btn-secondary btn-block" type="button" data-act="reply-reset">Start over</button>';
    } else if (R.step === 'pick' && !R.busy) {
      body = '<h2 class="dlg" id="rp-h" tabindex="-1">What did the guest send?</h2><div class="rp-pick">' +
        '<button class="btn btn-secondary rp-big" type="button" data-act="reply-mode" data-mode="text">' + ICON('chat', 's24') + 'Text</button>' +
        '<button class="btn btn-secondary rp-big" type="button" data-act="reply-mode" data-mode="image">' + ICON('image', 's24') + 'Screenshot</button></div>' +

        '<section class="card glass" aria-label="Common links"><h2 class="hd">Common links</h2><div class="stack" style="margin-top:8px">' + CS.COMMON_LINKS.map(function (l) {
          if (l.server) return rpServerRow(l);
          return '<div class="H_recent"><p class="sub" style="margin:0"><b>' + esc(l.label) + '</b><br><span class="num">' + esc(l.info ? l.url : CS.clampText(l.url.replace(/^https:\/\/(www\.)?/, ''), 40)) + '</span></p><button class="btn btn-ghost btn-sm" type="button" data-act="copy" data-copy="' + esc(l.url) + '" aria-label="' + esc('Copy ' + l.label + (l.info ? '' : ' link')) + '">Copy</button></div>';
        }).join('') + '</div></section>' + // 3.10.0 (board R6MCassy): the How it goes card and the help lines left
        ((state.replyRecent || []).length ? '<section class="card glass" aria-label="Recent drafts"><h2 class="hd">Recent</h2><div class="stack" style="margin-top:8px">' + state.replyRecent.map(function (r, i) {
          return '<div class="H_recent"><p class="sub" style="margin:0"><b>' + esc(r.who) + '</b> · ' + esc(CS.clampText(r.text, 90)) + '</p><button class="btn btn-ghost btn-sm" type="button" data-act="reply-copy-recent" data-i="' + i + '">Copy</button></div>';
        }).join('') + '</div><p class="help" style="margin:8px 0 0">Kept on this screen only, until you leave the app.</p></section>' : '');
    } else {
      var shot = R.mode === 'image';
      body = (R.busy ? H_waitCard(R) : '') + rpErr(R) +
        (shot ? '<div class="field"><span class="lbl">Screenshot of the guest’s message</span><label class="btn btn-secondary btn-block rp-file">' + ICON('image', 's16') + (R.image ? 'Choose another' : 'Choose a screenshot') +
            '<input class="sr" id="rp-file" type="file" accept="image/*"' + (R.busy ? ' disabled' : '') + '></label>' + (R.shrinking ? '<p class="help" role="status" style="margin:0">Preparing the screenshot…</p>' : R.image ? '<div class="okbox">' + ICON('check') + '<span>Ready: ' + esc(R.imageName || 'screenshot') + '</span></div>' : '') + (R.busy && R.image ? '<img class="H_thumb" alt="The screenshot Cassy is reading" src="data:' + esc(R.image.mime) + ';base64,' + esc(R.image.base64) + '">' : '') + '</div>'
          : '<div class="field"><label for="rp-text">What the guest sent</label><textarea class="ta" id="rp-text" rows="7" maxlength="4000"' + (R.busy ? ' disabled' : '') + ' placeholder="Paste the guest’s message here">' + esc(R.text) + '</textarea></div>') +
        '<div class="field"><label for="rp-name">Guest name (optional)</label><div class="input"><input id="rp-name" maxlength="80" value="' + esc(R.name) + '" autocomplete="off"' + (R.busy ? ' disabled' : '') + '></div></div>' +
        rpPlatform(R) +
        '<button class="btn btn-primary btn-block" type="button" data-act="reply-send"' + (R.shrinking || R.busy ? ' disabled' : '') + '>' + (R.busy ? 'Writing…' : 'Write the reply') + '</button>' +
        (R.busy ? '' : '<button class="btn btn-ghost btn-block" type="button" data-act="reply-back">Back</button>');
    }
    el.innerHTML = head + '<div class="screen"><div class="stack">' + RP_seg('reply') + body + '</div></div>';
    if (focus === 'error') rpFocus('rp-err'); else if (focus === 'heading') rpFocus('rp-h');
  }
  // 3.1.1: while Cassy writes, a calm honest wait: the step advances on a timer, a bar that only moves if motion is allowed, the usual time, and Cancel.
  var H_rpSeq = 0, H_rpT = 0;
  function H_waitCard(R) {
    return '<div class="card glass H_wait" role="status"><h2 class="hd" id="rp-h" tabindex="-1">Cassy is writing</h2><p class="sub" id="rp-step" style="margin:6px 0 0">' + esc(CS.H_waitStep(Math.floor((Date.now() - (R.t0 || Date.now())) / 1000))) + '</p>' +
      '<div class="H_bar" aria-hidden="true"><i></i></div><p class="help" style="margin:8px 0 0">Usually 10 to 20 seconds. Please keep this screen open.</p><button class="btn btn-secondary" type="button" data-act="reply-cancel">Cancel</button></div>';
  }
  function H_rpTick(R) {
    clearTimeout(H_rpT); if (!R.busy || state.reply !== R) return;
    var el = $('rp-step'); if (el) el.textContent = CS.H_waitStep(Math.floor((Date.now() - R.t0) / 1000));
    H_rpT = setTimeout(function () { H_rpTick(R); }, 1000);
  }
  function readBlobAsBase64(blob) {
    return new Promise(function (res, rej) {
      var fr = new FileReader(); fr.onload = function () { res(String(fr.result).replace(/^data:[^,]*,/, '')); }; fr.onerror = function () { rej(new Error('read')); }; fr.readAsDataURL(blob);
    });
  }
  // The longest edge is capped at 1600 px and the picture re-encoded as a JPEG (quality .82): a phone screenshot becomes a few hundred KB.
  // JPEG has no alpha, so the canvas is filled white first: a transparent PNG must not turn black.
  function shrinkShot(file) { // v7 streamline: the shared shrink (CSPay.PF_shrink, white under, quality .82)
    return window.CSPay.PF_shrink(file, { white: true, quality: 0.82, max: CS.REPLY_MAX_EDGE }).then(function (blob) {
      if (blob.size > CS.REPLY_MAX_IMAGE_BYTES) throw new Error('large');
      return readBlobAsBase64(blob).then(function (b64) { return { base64: b64, mime: 'image/jpeg' }; });
    });
  }
  function pickShot(file) {
    var R = state.reply; if (!R || !file) return;
    R.err = ''; R.signout = false; R.image = null; R.imageName = ''; R.shrinking = true; renderReply(); rpLive('Preparing the screenshot');
    var failed = false;
    shrinkShot(file).then(function (img) { R.image = img; R.imageName = file.name || 'screenshot'; }).catch(function (e) {
      failed = true; R.err = CS.replyErrorText(0, e && e.message === 'large' ? 'image_too_large' : 'bad_image');
    }).then(function () {
      R.shrinking = false; if (current === 'reply' && state.reply === R) { renderReply(failed ? 'error' : ''); rpLive(failed ? '' : 'Screenshot ready'); }
    });
  }
  function sendReply() {
    var R = state.reply; if (!R || R.busy || R.shrinking) return;
    var bad = CS.replyProblem({ mode: R.mode, text: R.text, image: R.image });
    if (bad) { R.err = bad; R.signout = false; renderReply('error'); return; }
    var myId = ++H_rpSeq; R.reqId = myId; R.ctl = typeof AbortController === 'function' ? new AbortController() : null; R.t0 = Date.now(); R.busy = true; R.err = ''; R.signout = false; renderReply('heading'); rpLive('Cassy is writing'); window.scrollTo(0, 0); H_rpTick(R);
    var body = JSON.stringify(CS.replyBody({ mode: R.mode, text: R.text, image: R.image, guestName: R.name, platform: R.platform }));
    sb.auth.getSession().then(function (s) {
      var token = s.data && s.data.session && s.data.session.access_token; if (!token) return { status: 401, j: null };
      return net(CFG.url + '/functions/v1/guest-reply-draft', { signal: R.ctl ? R.ctl.signal : undefined, method: 'POST', headers: { Authorization: 'Bearer ' + token, apikey: CFG.key, 'Content-Type': 'application/json' }, body: body })
        .then(function (r) { return r.json().catch(function () { return null; }).then(function (j) { return { status: r.status, j: j }; }); });
    }).catch(function () { return { status: 0, j: null }; }).then(function (o) {
      if (state.reply !== R || R.reqId !== myId) return; // signed out meanwhile, or the wait was cancelled: a late answer is ignored
      R.busy = false; clearTimeout(H_rpT);
      var X = o.status === 200 ? CS.replyResult(o.j) : null;
      if (X) { R.result = X; R.step = 'done'; R.copied = -1; R.err = ''; R.signout = false; state.replyRecent = [{ who: (X.guestName ? X.guestName + ' · ' : '') + RP_NAME[X.platform], text: X.options[0].text }].concat(state.replyRecent || []).slice(0, 3); }
      else { R.err = CS.replyErrorText(o.status === 200 ? 502 : o.status, o.j && o.j.error); R.signout = o.status === 401; if (o.status === 401 || o.status === 403) E_vibe('error'); }
      if (current === 'reply') { renderReply(X ? 'heading' : 'error'); rpLive(X ? 'The replies are ready' : ''); window.scrollTo(0, 0); }
    });
  }
  function copyText(t) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(t).catch(function () { return copyFallback(t); });
    return copyFallback(t);
  }
  function copyFallback(t) {
    return new Promise(function (res, rej) {
      var ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, t.length);
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) {} document.body.removeChild(ta); ok ? res() : rej(new Error('copy'));
    });
  }
  var copyTimer = 0;
  // The button is changed in place (no redraw), so keyboard focus stays on it.
  function copyBtn(i) { return document.querySelector('#v-reply [data-act="reply-copy"][data-i="' + i + '"]'); }
  function copyReply(i) {
    var R = state.reply, t = R && R.result && R.result.replies[i]; if (t == null) return;
    copyText(CS.withLinks(t, rpLinks(), rpExtra())).then(function () {
      var b = copyBtn(i); R.copied = i; R.err = ''; if (b) b.innerHTML = ICON('check', 's16') + 'Copied'; rpLive('Copied'); var ib = $('rp-inbox'); if (ib) ib.hidden = false;
      clearTimeout(copyTimer); copyTimer = setTimeout(function () { if (R.copied === i) { R.copied = -1; var b2 = copyBtn(i); if (b2) b2.textContent = 'Copy'; rpLive(''); } }, 2000);
    }).catch(function () { R.err = 'Copy did not work on this phone. Press and hold the text to copy it.'; R.signout = false; if (current === 'reply') renderReply('error'); });
  }

  // ---------------------------------------------------------------- More
  // 3.1.1: every group on More has the same gold caps label and the same card; the groups are dealt into two independent column stacks (one stack under 600 px),
  // split where the two columns come out about the same height, so nothing sits beside a hole. DOM order is reading order: Search, How we do things, Cassy, Admin, Appearance, Help, This phone, then You.
  // 3.6.0: does this person have a door button? Asked once after sign-in (entry-unlock, action mine). Supplies never asks; an error or a missing function shows no row.
  function U_probe() {
    var gen = H_histGen; state.U_door = null; if (CS.isSupplies(role())) return;
    if (DEMO) { state.U_door = { has: true, n: 1, owner: role() === 'owner', paused: false }; return; }
    if (!sb || !sb.functions || typeof sb.functions.invoke !== 'function') return;
    Promise.resolve().then(function () { return sb.functions.invoke('entry-unlock', { body: { action: 'mine' } }); }).then(function (r) {
      var d = r && !r.error && r.data; if (gen !== H_histGen || !d || d.ok !== true || !Array.isArray(d.buttons)) return;
      state.U_door = { has: d.buttons.length > 0 || d.owner === true || d.can_switch === true, n: d.buttons.length, owner: d.owner === true, paused: d.paused === true, ownerName: typeof d.owner_name === 'string' ? d.owner_name : '', canSwitch: d.can_switch === true }; if (state.U_door.has && current === 'more') renderMore(); if (state.U_door.n && current === 'home' && state.layout) renderHome(); // 3.8.1: the Today door card appears once the answer is in // the owner keeps the row with no keys given yet, to reach Door settings
    }).catch(function () { /* no row */ });
  }
  // 3.8.1: the navy Front door card on Today (owner's mockup, Dec 18): only for an account the server gives at least one door button; supplies never. One tap opens #unlock,
  // where every server check stays as it is. Positive words; the keypad code or spare key is named only while unlocks are on hold.
  // 3.14.0 (owner, 1 Jan; canvas a0a3d8a5, page staff-app): "See what guests see", the booking site and the guest guide on every Today, opened in the app's own frame.
  function GV_card() {
    var nm = CS.greetingName(state.user, state.access), tile = function (key, img, sub) {
      return '<a class="GV_t GV_' + key + '" href="#door/' + key + '"><img src="img/' + img + '.webp" alt="" width="560" height="560" decoding="async"><span class="GV_l"><span class="t">' + esc(DOORS[key].title) + '</span><span class="chev" aria-hidden="true">' + ICON('chev', 's16') + '</span><span class="s">' + esc(sub) + '</span></span></a>'; };
    return '<section class="card A_card F_span GV GV_' + CS.GV_time(new Date().getHours()) + '" id="GV_card" aria-labelledby="GV_h"><span class="GV_bg" aria-hidden="true"><i></i><i></i><i></i></span><h2 class="GV_h" id="GV_h">See what guests see</h2><div class="GV_g">' +
      tile('booking', 'guest-site', 'Public page') + tile('welcome', 'guest-guide', nm ? 'Signed in as ' + nm : 'Signed in as you') + '</div></section>';
  }
  // The light moves while the card is on the screen, for about two minutes each time it comes into view, then rests. A redraw of Today goes on from the same moment, so nothing jumps.
  var GV_io = null, GV_at = 0;
  function GV_watch() {
    if (GV_io) { GV_io.disconnect(); GV_io = null; }
    var c = document.querySelector && document.querySelector('#GV_card'); if (!c || typeof window.IntersectionObserver !== 'function') return;
    GV_io = new window.IntersectionObserver(function (e) {
      var on = !!(e[e.length - 1] && e[e.length - 1].isIntersecting); c.classList.toggle('GV_on', on); if (!on) GV_at = 0; else if (!GV_at) GV_at = document.timeline ? document.timeline.currentTime || 1 : 1;
      if (on && c.getAnimations) c.getAnimations({ subtree: true }).forEach(function (a) { if (/^GV_/.test(a.animationName || '')) a.startTime = GV_at; });
    }); GV_io.observe(c);
  }
  // The guest guide opens signed in as the person who uses the app: staff_guide_open_v1 gives a 2 hour staff session, kept only in memory and only while the guide is open.
  // No answer in 5 seconds, or a refusal: the guide opens as a guest finds it, and a line says so.
  var GV_n = 0;
  function GV_drop() { GV_n++; try { delete window.__csGuide; } catch (e) { window.__csGuide = null; } }
  function GV_open(f, url) {
    var id = ++GV_n, t; window.__csGuide = CS.GV_seed(null);
    Promise.race([Promise.resolve(sb.rpc('staff_guide_open_v1')), new Promise(function (ok) { t = setTimeout(ok, 5000); })]).catch(function () {}).then(function (r) {
      clearTimeout(t); if (id !== GV_n) return; // Back was tapped first
      var d = r && !r.error && r.data; if (d && d.ok === true) window.__csGuide = CS.GV_seed(Object.assign({}, d, { name: d.name || CS.greetingName(state.user, state.access) }), Date.now()); else toast('Could not sign you in to the guide. This is what a guest sees.');
      setFrame(f, url);
    });
  }
  function U_todayCard(label) { var u = state.U_door; if (!u || !u.n || CS.isSupplies(role())) return '';
    // 3.8.6: one slim row (56 px, title only) for the staff Backup key and the admin Unlock; the sentence is in the label for a screen reader
    var sub = u.paused ? 'On hold for now. Use the keypad code or spare key.' : 'A quick backup to the door code', t = label || 'Backup key';
    return '<a class="card A_card F_span U_today U_slim" href="#unlock" aria-label="' + esc(t + '. Open the front door. ' + sub) + '"><span class="U_tic">' + ICON('door') + '</span><span class="U_tmid"><span class="U_th">' + esc(t) + '</span></span><span class="chev">' + ICON('chev') + '</span></a>';
  }
  // 3.8.3 fix D: supplies has no More tab, so the same "From the house" group (Notices, What's new, Contact admin) sits at the foot of its Today. Inventory is its own tab.
  function S7_suppliesHouse() {
    return A_navCard('From the house', row({ icon: 'bell', title: 'Notices', sub: 'Water, power, weather and house news', href: '#calendar/notices' }) +
      '<button class="rowi" type="button" data-act="whatsnew"><span class="lead A_k-guides">' + ICON('sparkles') + '</span><span class="mid"><span class="t">What\u2019s new</span><span class="s">What changed in version ' + CFG.version + '</span></span><span class="chev">' + ICON('chev') + '</span></button>' + // 3.11.1: the version, as More shows it to everyone else
      (S7_contactOpts().length ? '<button class="rowi" type="button" data-act="contact-open" aria-haspopup="dialog"><span class="lead">' + ICON('phone') + '</span><span class="mid"><span class="t">Contact admin</span><span class="s">Call or message the admin</span></span><span class="chev">' + ICON('chev') + '</span></button>' : ''));
  }
  function H_moreGroups() {
    var theme = window.CSTheme.get(), plain = window.CSTheme.plainOn(), admin = state.layout !== 'staff';
    var chip = function (v, t) { return '<button class="chip" type="button" role="radio" data-theme="' + v + '" aria-checked="' + (theme === v) + '" aria-pressed="' + (theme === v) + '">' + t + '</button>'; };
    // guide access: ONE quiet, permanent owner/admin entry to Earlier names and Staff phones; no count, no pill (ML-34); absent while all three switches are off or unknown
    var gaFl = GN_flags(), gaRow = M_mgr() && GN_mayAct() && (gaFl.pass24 || gaFl.staff_dev || gaFl.guest_dev) ? '<button class="rowi" type="button" data-act="gname-open" aria-haspopup="dialog"><span class="lead">' + ICON('phone') + '</span><span class="mid"><span class="t">Guide access</span><span class="s">Earlier guide names and remembered phones</span></span><span class="chev">' + ICON('chev') + '</span></button>' : '';
    var g = [];
    g.push({ w: 1, id: 'search', html: '<div class="F_group"><a class="card glass M_search" href="#search">' + ICON('search', 's16') + '<span>' + esc(CS.canSeeGuestContact(role()) ? 'Search tasks, guests and the manual' : 'Search tasks and the manual') + '</span></a></div>' }); // 3.4.86 (layout v8): a search bar at the top, no heading
    if (!admin && !CS.isSupplies(role())) g.push({ w: 1, id: 'lookat', html: A_navCard('To look at', '<button class="rowi" type="button" data-act="attn-open" aria-haspopup="dialog"><span class="lead">' + ICON('bell') + '</span><span class="mid"><span class="t">To look at</span><span class="s">' + esc(E_att().pill.text) + '</span></span><span class="chev">' + ICON('chev') + '</span></button>') }); // 3.8.3: the hero pill left the staff Today; the list it opened is one tap here
    if (state.U_door && state.U_door.has && !CS.isSupplies(role())) g.push({ w: 2, id: 'door', html: A_navCard('Front door', row({ icon: 'lock', title: 'Front door', sub: state.U_door.paused ? 'Unlocks are paused' : state.U_door.owner ? 'Unlock, and give door keys to staff' : 'Unlock with one tap', href: '#unlock' })) }); // 3.9.0 (board R5More): who gets the alert is said on the door screen, by the registered name // 3.6.0: only for an account the server gives a door button
    g.push({ w: 7, id: 'how', html: A_navCard('Guides and help', row({ icon: 'book', title: 'Cascade Manual', sub: 'How we do things', door: 'manual' }) + doorRow('guide', 'book', 'How the staff app and the house work') + row({ icon: 'help', title: 'Quick guide', sub: 'How to use Cassy in Telegram', href: LINKS.quick }) + doorRow('adminguide', 'lock', 'Owner and admin chapters') + '<button class="rowi" type="button" data-act="whatsnew"><span class="lead A_k-guides">' + ICON('sparkles') + '</span><span class="mid"><span class="t">What’s new</span><span class="s">What changed in this version</span></span><span class="chev">' + ICON('chev') + '</span></button>' +      '<button class="rowi" type="button" data-act="tour-open"><span class="lead A_k-guides">' + ICON('help') + '</span><span class="mid"><span class="t">Show the tour</span><span class="s">Three short cards on how the app works</span></span><span class="chev">' + ICON('chev') + '</span></button>') });
    // 3.8.3: what left the staff Today (board CleanerToday) stays one tap away here: Notices, Inventory, Contact admin
    if (!admin) g.push({ w: 3, id: 'staffx', html: A_navCard('From the house', row({ icon: 'bell', title: 'Notices', sub: 'Water, power, weather and house news', href: '#calendar/notices' }) + (K_invMay('stock') ? row({ icon: 'box', title: 'Inventory', sub: state.supplies && state.supplies.count ? CS.plural(state.supplies.count, 'supply reminder') + ' today' : 'Stock levels and usage', href: '#stock' }) : '') +
      (S7_contactOpts().length ? '<button class="rowi" type="button" data-act="contact-open" aria-haspopup="dialog"><span class="lead">' + ICON('phone') + '</span><span class="mid"><span class="t">Contact admin</span><span class="s">Call or message the admin</span></span><span class="chev">' + ICON('chev') + '</span></button>' : '')) });
    g.push({ w: 5, id: 'cassy', html: A_navCard('Guests and messages', (K_invMay('limited') ? row({ icon: 'chat', title: 'Inbox', sub: 'Your 5 most recent guests', href: '#limited' }) : '') + (M_mgr() ? row({ icon: 'clock', title: 'Coming up', sub: 'Guest messages: skip, undo or pause', href: '#messages' }) : '') + row({ icon: 'note', title: 'Templates', sub: 'Copy a ready reply', href: '#templates' }) + (canReply() ? row({ icon: 'sparkles', title: 'Cassy reply', sub: 'Draft a warm reply to a guest message', href: '#reply' }) : '') +
      row({ icon: 'chat', title: 'Cassy · Telegram OPS', sub: 'Open in Telegram', tg: LINKS.tgOps, external: true }) + H_cassyGpt() + (admin ? row({ icon: 'wallet', title: 'Cassy · Telegram Finance', sub: 'Open in Telegram', tg: LINKS.tgFinance, external: true }) : '')) });
    if (admin) g.push({ w: 4, id: 'admin', html: A_navCard('Figures and admin', (M_mgr() ? row({ icon: 'checks', title: 'System', sub: 'Which jobs and checks are working', href: '#system' }) : '') + (M_mgr() ? row({ icon: 'users', title: 'Analytics', sub: 'Guest guide and booking site', href: '#analytics' }) : '') + row({ icon: 'dash', title: 'Admin hub', sub: 'Dashboard pages the app does not have itself', href: '#hub' }) + (CS.canEditRates(role()) ? row({ icon: 'cash', title: 'Pay rates', sub: 'What a clean and its transport pay', href: '#payrates' }) : '') + row({ icon: 'box', title: 'Inventory', sub: 'Stock levels and usage', href: '#stock' }) + gaRow) });
    if (gaRow && !admin) g.push({ w: 2, id: 'guideaccess', html: A_navCard('Figures and admin', gaRow) });
    if (!admin && !CS.isSupplies(role())) g.push({ w: 2, id: 'kpis7', html: A_navCard('Figures and admin', row({ icon: 'dash', title: 'KPIs', sub: 'How the house is doing', href: '#kpis' })) }); // v7: KPIs left the staff tab bar; the same screen, the same access, one row here
    g.push({ w: 6, id: 'appearance', html: '<div class="F_group"><div class="A_label">Appearance</div><section class="card glass" aria-label="Appearance"><div class="row-wrap" role="radiogroup" aria-label="Theme">' + chip('auto', 'Automatic') + chip('light', 'Light') + chip('dark', 'Dark') + '</div>' +
      '<div class="A_switch" style="margin-top:10px"><span id="plain-label"><b>Plain bars</b> (no glass)</span><button class="sw" type="button" role="switch" data-act="plain" aria-checked="' + plain + '" aria-labelledby="plain-label"><i></i></button></div>' +
      (R6_OFF ? '' : '<p class="help" style="margin:4px 0 0">On by itself on slower phones. Easier to read in the sun.</p>') +
      (E_canVibrate() ? '<div class="A_switch" style="margin-top:10px"><span id="hap-label"><b>Vibrate on confirm</b></span><button class="sw" type="button" role="switch" data-act="haptics" aria-checked="' + CS.E_hapticsOn(store('localStorage')) + '" aria-labelledby="hap-label"><i></i></button></div>' +
        '<p class="help" style="margin:4px 0 0">A short buzz when something is saved or finished. Off saves nothing but the buzz.</p>' : '') + '</section></div>' });
    g.push({ w: 3, id: 'phone', html: '<div class="F_group"><div class="A_label">This phone</div>' + H_alertsSwitch() + '<div class="card glass list PC_more" role="group" aria-label="Phone check"><button class="rowi" type="button" data-act="pc-open" id="H_pcrow"><span class="lead">' + ICON('check') + '</span><span class="mid"><span class="t">Phone check</span><span class="s">' + esc('Alerts, install, camera, storage · ' + CS.phoneCheckSummary(PC_ls())) + '</span></span><span class="chev">' + ICON('chev') + '</span></button></div>' + '<section class="card glass" id="install-card" hidden aria-label="Install the app"><h2 class="hd">Install the app</h2><p class="sub" style="margin-top:6px">Put Cascade Staff on your Home Screen.</p><button class="btn btn-secondary" id="install-btn" type="button" style="margin-top:10px">' + ICON('plus', 's16') + 'Install</button>' +
      '<a class="btn btn-secondary" id="install-link" href="./install/" style="margin-top:10px" hidden>' + ICON('plus', 's16') + 'How to install</a></section></div>' });
    // s113: Settings, for every role: Phone check with its last result, and the Guest tiers guide
    g.push({ w: 2, id: 'settings', html: '<div class="F_group"><div class="A_label">Settings</div><nav class="card glass list" aria-label="Settings">' + // 3.4.86: Phone check shows once, under This phone
      '<button class="rowi" type="button" data-act="tiers-open" data-tier=""><span class="lead">' + ICON('star') + '</span><span class="mid"><span class="t">Guest tiers guide</span><span class="s">How many stays for each tier, and what they get</span></span><span class="chev">' + ICON('chev') + '</span></button></nav></div>' });
    return g;
  }
  // the split that leaves the two stacks closest in height (weights are rows and cards, not pixels)
  function H_moreSplit(groups) {
    var total = groups.reduce(function (a, x) { return a + x.w; }, 0), best = 1, bestD = 1e9, run = 0;
    groups.forEach(function (x, i) { run += x.w; var d = Math.abs(total - 2 * run); if (i < groups.length - 1 && d < bestD) { bestD = d; best = i + 1; } });
    return best;
  }
  // In a browser the split is refined by what the groups really measure: every group goes into the first stack, is measured at the column width, and the order and the split that
  // leave the two stacks closest in height are used (all the orders read sensibly in one column too). Under 600 px the stacks follow each other, so nothing is moved.
  var H_MORE_ORDERS = [['search', 'door', 'how', 'staffx', 'cassy', 'admin', 'appearance', 'help', 'phone', 'settings'], ['search', 'door', 'how', 'staffx', 'appearance', 'cassy', 'admin', 'help', 'phone', 'settings'], ['search', 'door', 'appearance', 'how', 'staffx', 'cassy', 'admin', 'help', 'settings', 'phone'], ['search', 'door', 'how', 'staffx', 'cassy', 'appearance', 'admin', 'help', 'phone', 'settings']];
  function H_moreBalance() {
    var root = $('v-more'), cols = root && root.querySelectorAll ? root.querySelectorAll('.H_col') : []; if (cols.length !== 2 || F_bottomSheet()) return;
    var A = cols[0], B = cols[1], all = Array.prototype.slice.call(A.children).concat(Array.prototype.slice.call(B.children)), by = {}; all.forEach(function (g) { by[g.getAttribute('data-g')] = g; A.appendChild(g); });
    var h = {}, gap = 16; Object.keys(by).forEach(function (k) { h[k] = by[k].getBoundingClientRect().height; });
    var best = null;
    H_MORE_ORDERS.forEach(function (o, oi) {
      var ids = o.filter(function (k) { return by[k]; });
      for (var k = 1; k < ids.length; k++) {
        var side = function (list) { var v = list.filter(function (x) { return h[x] > 0; }); return v.reduce(function (a, x) { return a + h[x]; }, 0) + gap * Math.max(0, v.length - 1); };
        var d = Math.abs(side(ids.slice(0, k)) - side(ids.slice(k))); if (!best || d < best.d - 1) best = { d: d, ids: ids, k: k };
      }
    });
    if (best) best.ids.forEach(function (id, i) { (i < best.k ? A : B).appendChild(by[id]); });
  }
  // 3.8.0 (board AdminMore): the owner, admin and finance More. Five groups in a fixed order (CS.AD_MORE_GROUPS), no reordering by height (H_MORE_ORDERS and H_moreBalance
  // stay with the staff More). Every row that left Today is here: the tier guide, System, Admin hub, Manage, Inventory and the supply report, Pay staff. Nothing is removed.
  function AD_rowsOf(html) { var m = /<nav class="card glass list"[^>]*>([\s\S]*)<\/nav><\/div>$/.exec(html || ''); return m ? m[1] : ''; } // the rows of a staff More group, without its card
  var AD_KIND = { book: 'bookings', bills: 'money', exp: 'money', stock: 'stock', door: 'guests', guides: 'guides', news: 'guides', cassy: 'guests' }; // 3.8.4: a sub group tile takes the colour of the screens inside it
  var AD_HINT = { guests: ['Inbox', 'Guests', 'Bookings', 'Cassy'], money: ['Money', 'Inventory'], house: ['Reports', 'Front door', 'System health', 'Admin dashboard'] }; // 3.10.0 (board R6MMore)
  var AD_LINE = { guides: 'Manual, guides, What\u2019s new, tour', phone: 'Look, phone check, sign out' }; // 3.9.3 (board R6More): each summary line fits one line; 3.10.0 (board R6MMore): Help is one page
  function HA_url() { var u = S7.contact && S7.contact.ha || ''; return /^https:\/\/[a-z0-9.-]+(\/|$)/i.test(u) ? u : ''; }
  function AD_more() {
    var un = UN(); if (un) un.ask();
    var unit = un && un.on() ? row({ icon: 'house', title: 'Unit', sub: M_mgr() ? 'Status, power, air and devices' : 'Status, doors and zones', href: '#unit' }) : '';
    if (M_mgr()) S7_loadContact(); // the address is in app_settings (ha_link_secret: the read rules close every key with "secret" in its name to the public key and to non-admins), not in this public file; no address, no row
    var haRow = M_mgr() && HA_url() ? row({ icon: 'wifi', title: 'Home Assistant', sub: 'Full view, opens in the browser', href: S7.contact.ha, external: true }) : '';
    var by = {}, mgr = CS.canSeeGuestContact(role()), money = /^(owner|admin|finance)$/.test(role() || ''), rates = CS.canEditRates(role());
    H_moreGroups().forEach(function (x) { by[x.id] = x.html; });
    var bk = CS.bookingsToConfirmRow(role(), state.bookings, A_hubLink('bookings/inquiries'));
    var gaFl = GN_flags(), gaRow = mgr && GN_mayAct() && (gaFl.pass24 || gaFl.staff_dev || gaFl.guest_dev) ? '<button class="rowi" type="button" data-act="gname-open" aria-haspopup="dialog"><span class="lead">' + ICON('phone') + '</span><span class="mid"><span class="t">Guide access</span><span class="s">Earlier guide names and remembered phones</span></span><span class="chev">' + ICON('chev') + '</span></button>' : '';
    // 3.8.4 (board AdminMore b5ae661d, owner Dec 19: "main groups, sub groups, all closed", with the board's names and rows): the five board groups in board order
    // (CS.AD_MORE_GROUPS) are folds, all closed when More opens, one open at a time. Inside, the board rows in board order. A board row that holds several screens
    // (Bookings, Bills, Expenses, Inventory, Door settings, Guides, What's new and tour, Cassy channels and the three phone rows) is a sub group fold, closed too;
    // one that holds a single screen shows that row with no fold. Turnover stays in House and system (owner: Today extras are reached via More). The board's Key figures
    // row is left out: the admin tab bar keeps KPIs (owner), so the same screen is one tap away already. Staff and access has no screen yet (not built here).
    var sb = state.supplies && state.supplies.count, bl = state.bills, ex = state.expenses, payer = state.layout === 'admin' && money;
    var how = AD_rowsOf(by.how), newsAt = how.indexOf('<button class="rowi" type="button" data-act="whatsnew"'), phoneIn = by.phone || '', pcAt = phoneIn.indexOf('<div class="card glass list PC_more"');
    var look = (by.appearance || '').replace(/^[\s\S]*?(<section)/, '$1').replace(/<\/div>$/, '') + (pcAt > 0 ? phoneIn.slice(phoneIn.indexOf('</div>') + 6, pcAt) : '');
    var check = (pcAt > 0 ? phoneIn.slice(pcAt).replace(/<\/div>$/, '') : '') + (trustOn ? '' : '<p class="help doornote">Sign-in is kept only on trusted devices</p>');
    var nm = state.name || 'You', roleName = state.access ? state.access.role : '';
    var prof = '<div class="card glass A_prof"><span class="av" aria-hidden="true">' + esc(CS.initialOf(nm)) + '</span><div class="mid"><span class="t">' + esc(nm) + '</span><span class="s">' + esc(roleName) + (trustOn ? ' · This phone is trusted' : '') + '</span></div>' +
      '<button class="btn btn-ghost E_signout" type="button" data-act="signout">' + ICON('logout', 's16') + 'Sign out</button><p class="help E_signhelp">Signs you out of the admin dashboard as well, on this phone.</p></div>';
    var btn = function (act, icon, title, sub, extra) { return '<button class="rowi" type="button" data-act="' + act + '"' + (extra || '') + '><span class="lead">' + ICON(icon) + '</span><span class="mid"><span class="t">' + esc(title) + '</span><span class="s">' + esc(sub) + '</span></span><span class="chev">' + ICON('chev') + '</span></button>'; };
    // an item is [title, html] (one row) or [title, html, sub group key, icon, hint, isContent]
    var items = {
      guests: [
        ['Inbox', mgr ? row({ icon: 'chat', title: 'Inbox', sub: 'Guest conversations', href: '#inbox' }) : ''],
        ['Guests', mgr ? row({ icon: 'user', title: 'Guests', sub: 'Guest records, ID photos and notes', href: '#guests' }) : ''],
        // 3.10.0 (board R6MMore): Bookings beside Guests (Manage's Inquiries and Bookings); finance, who cannot open it, keeps the dashboard's pending bookings
        ['Bookings', M_mgr() ? row({ icon: 'clip', title: 'Bookings', sub: 'Reservations and payments' + (bk ? ' \u00b7 ' + bk.n + ' to confirm' : ''), href: '#bookings', count: bk ? bk.count : '', countLabel: ' to confirm' }) : bk ? row({ icon: 'clip', title: 'Bookings to confirm', sub: 'Open the pending bookings', href: bk.href, external: bk.external, count: bk.count, countLabel: ' to confirm' }) : ''],
        ['Coming up messages', M_mgr() ? row({ icon: 'clock', title: 'Coming up messages', sub: 'Guest messages: skip, undo or pause', href: '#messages' }) : ''],
        ['Guest messages', M_mgr() ? row({ icon: 'chat', title: 'Guest messages', sub: 'What guests receive, and when', href: '#messages/all' }) : ''],
        ['Cassy', canReply() ? row({ icon: 'sparkles', title: 'Cassy', sub: 'Draft a reply, templates, Telegram and ChatGPT', href: '#reply' }) : row({ icon: 'note', title: 'Templates', sub: 'Copy a ready reply', href: '#templates' })], // 3.10.0: Cassy reply and Templates are one page
        ['Ask Cassy', /^(owner|admin)$/.test(role() || '') ? row({ icon: 'sparkles', title: 'Ask Cassy', sub: 'Look up stays, guests, stock or figures', href: '#ask' }) : ''] // 3.9.1 (board BoatPiSSARijEqpttB8dHX)
      ],
      money: [
        // 3.10.0 (board R6MMoney): one Money row; Log money, Bills, Expenses, Pay and expenses, Pay rates, Transactions to review and Ops are rows of the Money page
        ['Money', money ? row({ icon: 'wallet', title: 'Money', sub: 'Log money, Bills, Expenses, Pay and expenses' + (rates ? ', Pay rates' : ''), href: '#money' }) : ''],
        ['Set bill dates', payer && bl && CS.billsAssumedRow(bl, role()) ? row({ icon: 'calendar', title: 'Set bill dates', sub: 'The meter reading dates are assumed', href: A_setDatesHref(bl) }) : ''], // only while the dates are assumed
        ['Inventory', row({ icon: 'box', title: 'Inventory', sub: sb ? CS.plural(sb, 'supply reminder') + ' today' : 'Stock levels and usage', href: '#stock' })],
        ['Pricing', M_mgr() ? row({ icon: 'idcard', title: 'Pricing', sub: 'Price per night, rates and the advisor', href: '#pricing' }) : money ? row({ icon: 'sparkles', title: 'Price advisor', sub: 'What to charge', href: '#pricing/advisor' }) : ''], // 3.11.6
        ['Report supply', K_invMay('supply') ? row({ icon: 'camera', title: 'Report supply', sub: 'A receipt or what was brought in', href: '#supply' }) : ''],
        ['Analytics', M_mgr() ? row({ icon: 'users', title: 'Analytics', sub: 'Guest guide and booking site', href: '#analytics' }) : '']
      ],
      house: [
        // 3.9.0 (board R5More): Reports and Front door lead; Manage moved here from Bookings. Turnover and Guide access stay, after the board's rows.
        ['Reports', R5_mayReports() ? row({ icon: 'clip', title: 'Reports', sub: 'Cleaning and supplies', href: '#reports' }) : ''],
        ['Front door', AD_rowsOf(by.door), 'door', 'door', ''],
        ['Unit', unit],
        ['Home Assistant', haRow],
        ['System health', M_mgr() ? row({ icon: 'checks', title: 'System health', sub: 'Which jobs and checks are working', href: '#system' }) : ''],
        ['Admin dashboard', row({ icon: 'dash', title: 'Admin dashboard', sub: 'Accounting, audit log, staff access', href: '#hub' })], // 3.10.0: Manage left (its parts are in Money and More)
        ['Turnover', money || M_mgr() ? btn('turnover-open', 'clock', 'Turnover', 'Guest out, clean, guest in, today', ' aria-haspopup="dialog"') : ''],
        ['Guide access', gaRow]
      ],
      guides: [ // 3.10.0 (board R6MHelp): one Help page; the Cassy channels moved to the Cassy page
        ['Help', row({ icon: 'help', title: 'Help', sub: 'Manual, guides, What\u2019s new and the tour', href: '#help' })]
      ],
      phone: [
        ['Appearance and alerts', look, 'look', 'star', 'Theme, plain bars, alerts on this phone', true],
        ['Phone check and install', check, 'check', 'check', 'Alerts, install, camera, storage', true],
        ['Your name and sign out', prof, 'you', 'user', nm, true]
      ]
    };
    if (state.layout === 'staff') { // 3.8.6 (owner, mockup Dec 19): the cleaner More is grouped like the admin More: House, Help, This phone and you. No Inbox, Templates, Cassy reply, Cassy OPS, ChatGPT or KPIs (the role gates in lib.js are unchanged)
      var cAt, sx = AD_rowsOf(by.staffx);
      cAt = sx.indexOf('<button class="rowi" type="button" data-act="contact-open"');
      items = {
        house: [['To look at', AD_rowsOf(by.lookat)], ['Notices and Inventory', cAt < 0 ? sx : sx.slice(0, cAt)], ['Front door', AD_rowsOf(by.door)], ['Unit', unit], ['Contact admin', cAt < 0 ? '' : sx.slice(cAt)]],
        guides: items.guides,
        phone: items.phone
      };
    }
    var waiting = { guests: bk && bk.n ? CS.plural(bk.n, 'booking') + ' to confirm' : '', money: sb ? CS.plural(sb, 'supply reminder') + ' today' : '' };
    var open = state.adMore || (state.adMore = { main: '', sub: {} });
    var nRows = function (h) { return (h.match(/class="rowi/g) || []).length; };
    var titlesOf = function (h) { var t = [], m, re = /<span class="t">([^<]+)<\/span>/g; while ((m = re.exec(h))) t.push(m[1]); return t.join(', '); };
    var item = function (g, x) { // one board row: the row itself, or a closed sub group fold that looks like a row (tile, title, what is inside)
      var html = x[1] || '', n = nRows(html);
      if (!html || (!x[5] && !n)) return '';
      if (!x[2] || (!x[5] && n < 2)) return html;
      var k = g + '.' + x[2];
      return '<details class="AD_sub" data-sub="' + k + '"' + (open.sub[k] ? ' open' : '') + '><summary class="AD_ssum rowi"><span class="lead' + (AD_KIND[x[2]] ? ' A_k-' + AD_KIND[x[2]] : '') + '">' + ICON(x[3]) + '</span><span class="mid"><span class="t">' + esc(x[0]) + '</span><span class="s">' + esc(x[4] || titlesOf(html)) + '</span></span>' +
        '<span class="chev">' + ICON('chevdown', 's16') + '</span></summary><div class="' + (x[5] ? 'AD_subin' : 'AD_subrows') + '">' + html + '</div></details>';
    };
    return (by.search || '') + (state.layout === 'staff' ? [['house', 'House'], ['guides', 'Help'], ['phone', 'This phone and you']] : CS.AD_MORE_GROUPS).map(function (gr) {
      var id = gr[0], body = '', names = [];
      (items[id] || []).forEach(function (x) { var h = item(id, x); if (h) { body += h; names.push(x[0]); } });
      if (!body) return '';
      var wait = waiting[id] || '', lead = AD_HINT[id] ? names.filter(function (n) { return AD_HINT[id].indexOf(n) >= 0; }) : null; // 3.9.0 (board R5More): the line names the board's rows
      return '<details class="F_group AD_g" data-g="' + id + '" name="ad-more"' + (open.main === id ? ' open' : '') + '><summary class="AD_msum"><span class="AD_mt"><span class="A_label">' + esc(gr[1]) + '</span>' +
        '<span class="AD_mh">' + esc(AD_LINE[id] && (id === 'phone' || state.layout !== 'staff') ? AD_LINE[id] : lead && lead.length ? lead.join(', ') : names.slice(0, 3).join(', ') + (names.length > 3 ? ' and more' : '')) + '</span>' + (wait ? '<span class="AD_mw">' + esc(wait) + '</span>' : '') + '</span>' + ICON('chevdown', 's16') + '</summary><nav class="AD_gin list" aria-label="' + esc(gr[1]) + '">' + body + '</nav></details>';
    }).join('');
  }
  function renderMore() {
    H_alStatus();
    if (state.layout !== 'staff' && GN_mayAct() && !state.gd && !state.gdMissing && !state.gnAbsent && !GN_devBusy && state.access) { GN_devBusy = true; GN_loadDev().then(function () { GN_devBusy = false; if (current === 'more' && state.gd) renderMore(); }, function () { GN_devBusy = false; }); } // 3.9.0 (perf): the switches behind the Guide access row, read when More opens
    if (state.layout !== 'staff') { // 3.8.0: the admin More (AD_more), one column of five fixed groups
      $('v-more').innerHTML = appbar({ title: 'More' }) + '<div class="screen"><div class="stack H_more AD_more">' + AD_more() + '</div><div class="help" style="text-align:center;margin-top:16px">Cascade Staff v' + CFG.version + '</div></div>';
      syncInstall(); return;
    }
    S7_loadContact(); // 3.8.3: Contact admin is a More row now
    $('v-more').innerHTML = appbar({ title: 'More' }) + '<div class="screen"><div class="stack H_more AD_more">' + AD_more() + '</div><div class="help" style="text-align:center;margin-top:16px">Cascade Staff v' + CFG.version + '</div></div>'; // 3.8.6: grouped like the admin More
    syncInstall(); return;
  }
  // ---------------------------------------------------------------- Search (MF5): tasks and the manual for staff; guests too for owner and admin
  function H_manualLoad() {
    if (state.manualProbed) return; state.manualProbed = true; state.manualIdx = null;
    Promise.resolve().then(function () { return net('./manual/index.json', { cache: 'no-store' }); }).then(function (r) { return r && r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (j) { // 3.10.0: a phone with no fetch leaves the search without the manual, never the screen blank
      var idx = j ? CS.H_manualIndex(j) : []; state.manualIdx = idx.length ? idx : null; if (current === 'search') H_searchDraw(); if (current === 'help') HP_draw();
    });
  }
  function renderSearch() {
    var mgr = CS.canSeeGuestContact(role());
    $('v-search').innerHTML = appbar({ title: 'Search', back: '#more' }) + '<div class="screen"><div class="stack"><div class="field"><label for="sr-q">' + (mgr ? 'Find a task, a guest or a manual page' : 'Find a task or a manual page') + '</label><div class="input"><input id="sr-q" type="search" autocomplete="off" maxlength="60" value="' + esc(state.H_q || '') + '"></div></div><div id="sr-res" aria-live="polite"></div></div></div>';
    H_manualLoad(); H_searchDraw();
  }
  // 3.10.0 (board R6MHelp): one Help page for every role: a search of the manual (its index is manual/index.json), then the guides, What's new and the tour.
  function renderHelp() {
    var btn = function (act, icon, title, sub, extra) { return '<button class="rowi" type="button" data-act="' + act + '"' + (extra || '') + '><span class="lead">' + ICON(icon) + '</span><span class="mid"><span class="t">' + esc(title) + '</span><span class="s">' + esc(sub) + '</span></span><span class="chev">' + ICON('chev') + '</span></button>'; };
    var guides = row({ icon: 'book', title: 'Cascade Manual', sub: 'How we do things', door: 'manual' }) + doorRow('guide', 'book', 'How the staff app and the house work') + row({ icon: 'help', title: 'Quick guide', sub: 'How to use Cassy in Telegram', href: LINKS.quick }) + doorRow('adminguide', 'lock', 'Owner and admin chapters') +
      btn('tiers-open', 'star', 'Guest tiers guide', 'How many stays for each tier, and what they get', ' data-tier=""') + btn('whatsnew', 'sparkles', 'What\u2019s new', 'What changed in this version') + btn('tour-open', 'help', 'Show the tour', 'Three short cards');
    $('v-help').innerHTML = appbar({ title: 'Help', back: '#more' }) + '<div class="screen"><div class="stack"><div class="field"><label for="hp-q">Search the manual and guides</label><div class="input"><input id="hp-q" type="search" autocomplete="off" maxlength="60" value="' + esc(state.HP_q || '') + '"></div></div><div id="hp-res" aria-live="polite"></div>' +
      '<div class="F_group"><div class="A_label">Guides</div><nav class="card glass list" aria-label="Guides">' + guides + '</nav></div></div></div>';
    H_manualLoad(); HP_draw();
  }
  function HP_draw() {
    var box = $('hp-res'); if (!box) return;
    var q = state.HP_q || '', R = CS.H_search(q, { manual: state.manualIdx || [] }, role());
    box.innerHTML = q.trim().length < 2 ? '' : R.manual.length ? '<nav class="card glass list" aria-label="Found">' + R.manual.map(function (m) { return row({ icon: 'book', title: m.title, sub: 'Cascade Manual', href: '#door/manual/' + m.id }); }).join('') + '</nav>' : '<p class="sub" style="margin:0">No match. Try a shorter word.</p>';
  }
  function H_searchDraw() {
    var box = $('sr-res'); if (!box) return;
    var q = state.H_q || '', today = state.payload ? state.payload.today : CS.manilaToday();
    var R = CS.H_search(q, { tasks: state.tasks ? state.tasks.tasks : [], stays: state.payload ? staysOf() : [], manual: state.manualIdx || [] }, role()), html = '';
    var grp = function (label, rows) { return rows ? '<div><div class="cap up" style="margin-bottom:6px">' + esc(label) + '</div><div class="card glass list">' + rows + '</div></div>' : ''; };
    html += grp('Tasks', R.tasks.map(function (t) { return row({ icon: 'tasks', title: t.title, sub: t.due_at ? CS.taskDueLabel(t.due_at, state.tasks.today) : CS.taskKindLabel(t.kind), href: '#tasks' }); }).join(''));
    html += grp('Guests', R.guests.map(function (g) {
      var day = g.checkin_date >= today ? g.checkin_date : g.checkout_date >= today ? g.checkout_date : today;
      return '<button class="rowi" type="button" data-act="notice-cal" data-date="' + esc(day) + '"><span class="lead">' + ICON('user') + '</span><span class="mid"><span class="t">' + esc(g.guest_name || 'Guest') + '</span><span class="s num">' + esc(CS.stayDates(g)) + '</span></span><span class="chev">' + ICON('chev') + '</span></button>';
    }).join(''));
    html += grp('Manual', R.manual.map(function (m) { return row({ icon: 'book', title: m.title, sub: 'Open in the manual', href: '#door/manual/' + m.id }); }).join(''));
    if (q.trim().length < 2) html = '<p class="help" style="margin:0">Type two letters or more.</p>';
    else if (!html) html = '<p class="sub" style="margin:0">No match. Try a shorter word.</p>';
    box.innerHTML = html;
  }

  // ---------------------------------------------------------------- Modules (s82): weather, stock and manage are separate folders, loaded the first time their route opens
  var H_MODULES = {
    weather: { src: 'weather/W_weather.js', css: 'weather/W_weather.css', global: 'W_Weather', title: 'Weather', roles: null },
    stock:   { src: 'stock/I_stock.js',     css: 'stock/I_stock.css',     global: 'I_Stock',   title: 'Inventory', roles: ['owner', 'admin', 'cleaner', 'finance', 'supplies', 'laundry'] },
    kpis:    { src: 'kpi/K_kpi.js',         css: 'kpi/K_kpi.css',         global: 'K_Kpi',     title: 'Key figures', roles: null, tab: true, demoClient: true }, // s110: the KPIs tab; its Admin segment is gated by role inside
    supply:  { src: 'stock/S110_supply.js', css: 'kpi/K_kpi.css',         global: 'S110_Supply', title: 'Inventory', roles: ['owner', 'admin', 'inspector', 'cleaner', 'supplies', 'laundry'], demoClient: true }, // s110: report consumption (#supply/use) and report supply (#supply)
    manage:  { src: 'manage/N_manage.js',   css: 'manage/N_manage.css',   global: 'N_Manage',  title: 'Key figures', roles: ['owner', 'admin'], only: ['kpis'], back: '#kpis', // 3.10.0: only #manage/kpis is left here ("Open the full key figures" on the KPIs tab)
               deps: [{ src: 'manage/N_charts.js', css: 'manage/N_charts.css', global: 'N_CHARTS' }, { src: 'manage/N_bookings.js', css: 'manage/N_bookings.css', global: 'N_BOOKINGS' }, { src: 'manage/N_ops.js', css: 'manage/N_ops.css', global: 'N_OPS' }, { src: 'messages/M_lib.js', css: 'messages/M_messages.css', global: 'M_MSG' }] }, // s89: the KPI charts and the Bookings / Ops tabs load with Manage
    // 3.10.0 (boards R6MMore, R6MMoney): Manage is retired. Its parts open from their new homes on the same module, each with only its own tabs:
    // Bookings (#bookings: Inquiries to confirm and Bookings; #bookings/all, #bookings/<id>, #bookings/confirm/<id>), Transactions to review (#money/review) and Ops (#money/ops).
    bookings: { src: 'manage/N_manage.js', css: 'manage/N_manage.css', global: 'N_Manage', title: 'Bookings', roles: ['owner', 'admin'], only: ['bookings', 'doors', 'inquiries'], back: '#more',
               deps: [{ src: 'manage/N_charts.js', css: 'manage/N_charts.css', global: 'N_CHARTS' }, { src: 'manage/N_bookings.js', css: 'manage/N_bookings.css', global: 'N_BOOKINGS' }, { src: 'manage/N_ops.js', css: 'manage/N_ops.css', global: 'N_OPS' }, { src: 'messages/M_lib.js', css: 'messages/M_messages.css', global: 'M_MSG' }, { src: 'pricing/PR_lib.js', global: 'PR_LIB' }] },
    mreview: { src: 'manage/N_manage.js', css: 'manage/N_manage.css', global: 'N_Manage', title: 'Transactions to review', roles: ['owner', 'admin'], only: ['money'], back: '#money',
               deps: [{ src: 'manage/N_charts.js', css: 'manage/N_charts.css', global: 'N_CHARTS' }, { src: 'manage/N_bookings.js', css: 'manage/N_bookings.css', global: 'N_BOOKINGS' }, { src: 'manage/N_ops.js', css: 'manage/N_ops.css', global: 'N_OPS' }, { src: 'messages/M_lib.js', css: 'messages/M_messages.css', global: 'M_MSG' }] },
    mops:    { src: 'manage/N_manage.js', css: 'manage/N_manage.css', global: 'N_Manage', title: 'Ops', roles: ['owner', 'admin'], only: ['ops'], back: '#money',
               deps: [{ src: 'manage/N_charts.js', css: 'manage/N_charts.css', global: 'N_CHARTS' }, { src: 'manage/N_bookings.js', css: 'manage/N_bookings.css', global: 'N_BOOKINGS' }, { src: 'manage/N_ops.js', css: 'manage/N_ops.css', global: 'N_OPS' }, { src: 'messages/M_lib.js', css: 'messages/M_messages.css', global: 'M_MSG' }] },
    guests:  { src: 'guests/G_guests.js',   css: 'guests/G_guests.css',   global: 'G_Guests',  title: 'Guests', roles: ['owner', 'admin'] },
    inbox:   { src: 'inbox/X_inbox.js',     css: ['inbox/X_inbox.css', 'inbox/X_limited.css'], global: 'X_Inbox',   title: 'Inbox', roles: ['owner', 'admin'], deps: [{ src: 'messages/M_lib.js', css: 'messages/M_messages.css', global: 'M_MSG' }] },
    // L3 (Cassy inbox): the cleaner's own inbox (cleaner, the five recent guests, copy only) and the Templates screen (every role but supplies). The server (staff-inbox-recent, list_reply_templates_v1) stays the real gate.
    limited: { src: 'inbox/X_limited.js',   css: ['inbox/X_inbox.css', 'inbox/X_limited.css'], global: 'X_Limited', title: 'Inbox', roles: ['cleaner'] },
    templates: { src: 'reply/T_templates.js', css: ['inbox/X_inbox.css', 'inbox/X_limited.css'], global: 'T_Templates', title: 'Templates', roles: null, deps: [{ src: 'messages/M_lib.js', css: 'messages/M_messages.css', global: 'M_MSG' }] },
    // s127: pay a bill and edit its details (#bills/pay/<id>, #bills/edit/<kind>). The pay helpers of pay/ (C_PayAdmin) load first; the server decides who may pay or edit.
    bills:   { src: 'bills/BL_bills.js',    css: ['stock/I_stock.css', 'money/MN_money.css', 'bills/BL_bills.css'],    global: 'BL_Bills',  title: 'Bills', roles: ['owner', 'admin', 'finance'], demoClient: true, deps: [{ src: 'pay/C_admin-lib.js', global: 'C_PayAdmin' }] },
    // s134: the expense log, its add and edit sheets and the receipts (#expenses, #expenses/add). Read by owner, admin and finance; the server decides who may write.
    expenses: { src: 'expenses/E_expenses.js', css: ['stock/I_stock.css', 'money/MN_money.css', 'expenses/E_expenses.css'], global: 'E_Expenses', title: 'Expenses', roles: ['owner', 'admin', 'finance'], demoClient: true },
    // s143: Log money (#money), the reading date (#money/reading, #money/reading/<kind>) and the pay and expense forms in the Inventory look. mount(box, opts) gets opts.sub '' | 'reading' | 'reading/<kind>'.
    // 3.4.70: guest-message controls (#messages = Coming up, #messages/sending/<key> = Sending). M_lib (M_MSG) is shared with Today, the booking sheet, the Inbox thread and Templates.
    messages: { src: 'messages/M_messages.js', css: ['inbox/X_limited.css', 'messages/M_messages.css'], global: 'M_Messages', title: 'Coming up', roles: ['owner', 'admin'], demoClient: true, deps: [{ src: 'messages/M_lib.js', global: 'M_MSG' }, { src: 'reply/T_templates.js', global: 'T_Templates' }] },
    // 3.4.71: System (#system), read only, owner and admin. roles is null on purpose: a role that may not open it still reaches the screen, which says "Not available for your role" and makes no call.
    system:  { src: 'system/Y_system.js', css: 'system/Y_system.css', global: 'Y_System', title: 'System', roles: null, demoClient: true, deps: [{ src: 'messages/M_lib.js', css: 'messages/M_messages.css', global: 'M_MSG' }] },
    // 3.4.80: Analytics (#analytics, #analytics/site), owner and admin. Guest guide figures moved here from Manage > KPIs; Booking site is new. Each tab reads on first open; a missing function says "not available yet".
    analytics: { src: 'analytics/AN_analytics.js', css: 'analytics/AN_analytics.css', global: 'AN_Analytics', title: 'Analytics', roles: ['owner', 'admin'], demoClient: true },
    // 3.4.72: the Edit booking sheet. Not a route: H_editBooking loads it the first time a button asks. BK_lib (outcome words, demo answers) loads first.
    booking: { src: 'booking/BK_booking.js', css: ['manage/N_manage.css', 'booking/BK_booking.css'], global: 'BK_Booking', title: 'Booking', roles: null, demoClient: true, deps: [{ src: 'booking/BK_lib.js', global: 'BK_lib' }] },
    // 3.6.0: Front door (#unlock, #unlock/settings). Every press goes to the server function entry-unlock, which checks the account, the grant, the PIN and the limits and tells the owner. The More row shows for an account the server gives a button, and for the owner (to reach Door settings).
    unlock:  { src: 'unlock/U_unlock.js', css: 'unlock/U_unlock.css', global: 'U_Unlock', title: 'Front door', roles: null, demoClient: true },
    // 3.9.1: Ask Cassy (#ask), owner and admin, read only. The server function admin-ask-cassy checks the account again and gives Cassy read tools only.
    ask:     { src: 'ask/AK_ask.js', css: 'ask/AK_ask.css', global: 'AK_Ask', title: 'Ask Cassy', roles: ['owner', 'admin'], demoClient: true },
    // 3.11.2: Staff QR codes (#staffqr, #staffqr/<user>), owner and admin: a person's saved pay QR, for a bonus outside a pay request. The server checks owner or admin again.
    staffqr: { src: 'staffqr/QC_staffqr.js', css: 'staffqr/QC_staffqr.css', global: 'QC_StaffQr', title: 'Staff QR codes', roles: ['owner', 'admin'], demoClient: true, deps: [{ src: 'pay/C_qrph.js', global: 'C_QrPh' }, { src: 'pay/C_qr.js', global: 'C_QR' }] },
    // door codes (draft): Door code history (#doorcode/<stay uid>), owner and admin. The script is in index.html (the day sheet card needs it at once); the screen mounts like the others.
    doorcode: { src: 'doorcode/DC_door.js', css: 'doorcode/DC_door.css', global: 'DC_Door', title: 'Door code history', roles: ['owner', 'admin'], demoClient: true, back: '#calendar' },
    // Unit status (#unit): the sensors' state, view only. The script is in index.html (Today needs its line at once).
    unit: { src: 'unit/UN_unit.js', css: 'unit/UN_unit.css', global: 'UN_Unit', title: 'Unit', roles: ['owner', 'admin', 'cleaner'], demoClient: true },
    // 3.11.6: Pricing (#pricing, #pricing/rates, #pricing/advisor): the price calendar, the rate card and the advisor in one place; finance opens the advisor only. The server checks owner or admin on every write.
    pricing: { src: 'pricing/PR_pricing.js', css: 'pricing/PR_pricing.css', global: 'PR_Pricing', title: 'Pricing', roles: ['owner', 'admin', 'finance'], demoClient: true, deps: [{ src: 'pricing/PR_lib.js', global: 'PR_LIB' }, { src: 'pricing/PR_offers.js', global: 'PR_OFFERS' }, { src: 'pricing/PR_advice.js', global: 'PR_ADVICE' }, { src: 'pricing/PR_review.js', global: 'PR_REVIEW' }] },
    money:   { src: 'money/MN_money.js',   css: ['stock/I_stock.css', 'money/MN_money.css'], global: 'MN_Money', title: 'Money', roles: ['owner', 'admin', 'finance'], demoClient: true }
  };
  var H_mod = { mounted: '', sub: '', n: 0, p: {} }, H_sub = '', RP_tpl = false;
  // 3.10.0 (boards R6MCassy, R6MCassyTpl): one Cassy page with two parts, Draft a reply (#reply) and Templates (#reply/templates). The Telegram and ChatGPT links sit under Templates.
  function RP_channels() { var admin = state.layout !== 'staff'; return '<div class="F_group"><div class="A_label">Channels</div><nav class="card glass list" aria-label="Channels">' + row({ icon: 'chat', title: 'Cassy \u00b7 Telegram OPS', sub: 'Open in Telegram', tg: LINKS.tgOps, external: true }) + (admin ? row({ icon: 'wallet', title: 'Cassy \u00b7 Telegram Finance', sub: 'Open in Telegram', tg: LINKS.tgFinance, external: true }) : '') + H_cassyGpt() + '</nav></div>'; }
  function H_domLoad(m) { // a stylesheet (never waited for) and a script; a 404 on the script rejects
    return new Promise(function (res, rej) {
      var ls = (Array.isArray(m.css) ? m.css : m.css ? [m.css] : []).map(function (h) { var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = h; document.head.appendChild(l); return l; }); // s143: css is one file or a list
      var sc = document.createElement('script'); sc.src = m.src; sc.onload = function () { res(); };
      sc.onerror = function () { [sc].concat(ls).forEach(function (t) { try { if (t && t.parentNode) t.parentNode.removeChild(t); } catch (e) {} }); rej(new Error('load')); }; // the next open starts clean
      document.head.appendChild(sc);
    });
  }
  function H_loadModule(key) {
    var m = H_MODULES[key]; if (H_mod.p[key]) return H_mod.p[key];
    var load = typeof window.H_loadAsset === 'function' ? window.H_loadAsset : H_domLoad; // tests replace the loader
    // s89: helper scripts (deps) load first; one that fails only hides its tab, the module still opens
    var deps = Promise.all((m.deps || []).map(function (d) { return window[d.global] ? null : load(d).catch(function () {}); })); // in parallel; one already loaded is never added twice
    var pr = H_mod.p[key] = (window[m.global] ? Promise.resolve() : deps.then(function () { return load(m); })).then(function () { if (!window[m.global] || typeof window[m.global].mount !== 'function') throw new Error('no module'); });
    pr.catch(function () { if (H_mod.p[key] === pr) delete H_mod.p[key]; }); // a failed load (offline, a 404) is never remembered: the next open retries
    return pr;
  }
  // 3.2: a module that keeps a list or a draft in memory (guests, inbox) drops it on sign-out and on an account switch; a throwing reset never blocks sign-out.
  function H_resetModules() { R5_swEnd(true); R7.ids = {}; /* 3.11.0: a switch that waits is dropped unsent on sign-out; ID photo paths are per account */ ['U_Unlock', 'G_Guests', 'QC_StaffQr', 'PR_Pricing', 'DC_Door', 'UN_Unit', 'X_Inbox', 'X_Limited', 'T_Templates', 'R_Record', 'R_Payments', 'M_Messages', 'S110_Supply', 'K_Kpi', 'BL_Bills', 'E_Expenses', 'MN_Money', 'Y_System', 'BK_Booking', 'AN_Analytics'].forEach(function (n) { try { var g = window[n]; if (g && typeof g.reset === 'function') g.reset(); } catch (e) { /* never block sign-out */ } }); M_st = { phase: 'idle', rows: null, words: '', at: 0 }; Y_st = { phase: 'idle', data: null, at: 0 }; Z_st = { phase: 'idle', rows: null, at: 0 }; Z_lastN = 0; Z_pulse = false; Z_prev = null; RCS = RC_fresh(); S7 = S7_fresh(); state.payCands = null; WN_end(); V7S.checked = {}; US_S.off = false; US_S.ageOff = false; US_S.entered = false; state.owed = null; state.nyOpen = null; R6N = { val: {}, err: {}, busy: {} }; PX = PX_fresh(); state.adMsgsOpen = false; state.s7PayOpen = null; state.gnSeen = false; R5 = { people: {}, faces: {}, fKey: '', furl: {}, reps: {}, rBusy: {}, rep: {}, repBusy: {}, off: {}, sw: null, menu: null, busy: false, msg: '', back: '' }; /* who is staying and reports are per account */ V7S.read = {}; V7S.at = 0; }
  function H_unmount() {
    var k = H_mod.mounted; H_mod.mounted = ''; H_mod.sub = ''; H_mod.n++;
    var g = k && window[H_MODULES[k].global]; try { if (g && typeof g.unmount === 'function') g.unmount(); } catch (e) { /* never block navigation or sign-out */ }
  }
  // The folder is not shipped yet: weather goes to the Notices tab (which has the weather card), stock to the inventory door, manage to the admin hub.
  // 3.2: guests and inbox fall back to the same pages of the admin dashboard door (route() sends a role or setting that cannot open the door to #home).
  function H_fallback(key) {
    var fb = key === 'kpis' || key === 'messages' || key === 'system' || key === 'analytics' || key === 'supply' || key === 'bills' || key === 'expenses' || key === 'staffqr' || key === 'pricing' || key === 'money' || key === 'unlock' ? '#home' : key === 'weather' ? '#calendar/notices' : key === 'stock' ? (doorDef('inventory') && CS.doorAllowed('inventory', role()) ? '#door/inventory' : '#home') : key === 'guests' ? '#door/dashboard/guests' : key === 'inbox' ? '#door/dashboard/guests/conversations' : (state.layout === 'admin' ? '#hub' : '#home');
    history.replaceState(null, '', fb); route();
  }
  // 3.2: what a module needs to subscribe to a push topic without touching pay/. The key comes from the server when asked (as pay/ does); the registration is the shell's own worker.
  function H_pushKey() {
    if (DEMO) return Promise.resolve(null);
    return sb.auth.getSession().then(function (s) {
      var tok = s.data && s.data.session && s.data.session.access_token; if (!tok) return null;
      return net(CFG.url + '/functions/v1/notify-cleaner-payment', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, apikey: CFG.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'vapid_key' }) })
        .then(function (r) { return r.json(); }).then(function (j) { return j && j.ok && j.key ? j.key : null; });
    }).catch(function () { return null; });
  }
  // s127: the payment screenshot goes up the way staff pay sends it (CSPay.uploadPhoto, one shared helper); the demo sends nothing.
  function H_billUpload(file) {
    if (DEMO) return Promise.resolve({ path: 'demo/proof.jpg', sha256: new Array(65).join('d') });
    return sb.auth.getSession().then(function (s) { var t = s.data && s.data.session && s.data.session.access_token; if (!t) throw new Error('signin'); return window.CSPay.uploadPhoto(file, { net: net, url: CFG.url, key: CFG.key, token: t, propertyId: pid(), fileName: 'payment-proof.jpg' }); });
  }
  // 3.11.6: the two public functions the booking site itself asks (which nights are taken, what a stay costs), read the way the site reads them
  function PR_pub(path) { return net(CFG.url + '/functions/v1/' + path, { headers: { apikey: CFG.key, Authorization: 'Bearer ' + CFG.key } }).then(function (r) { return r.json(); }); }
  function PR_rate(card) { state.rateNow = CS.HG_rate(card, CS.manilaToday()) || null; } // the tile on Today says the new price at once
  function PR_sub(key, s) { if (H_mod.mounted !== key) return; H_mod.sub = s; H_sub = s; history.replaceState(null, '', '#' + key + (s ? '/' + s : '')); } // a tab inside a screen keeps its own address, with no reload
  function H_swReg() { // ready never settles when no worker registered (a blocked sw.js, a private window): give up after 4 seconds with null
    if (DEMO || !navigator.serviceWorker || !navigator.serviceWorker.ready) return Promise.resolve(null);
    return Promise.race([Promise.resolve(navigator.serviceWorker.ready), new Promise(function (r) { setTimeout(function () { r(null); }, 4000); })]).catch(function () { return null; });
  }
  // 3.11.0 (boards ChatAfter, GuestAfter): inside a conversation or a guest, Back goes to its list (one level up), so the page needs no second Back of its own
  function LC_backTo(key, sub) {
    var gm = key === 'messages' ? /^all(\/[^\/]+)?(\/when)?$/.exec(sub || '') : null; if (gm) return !gm[1] ? '#more' : gm[2] ? '#messages/all' + gm[1] : '#messages/all';
    var tg = key === 'templates' ? /^(?:open|open-messenger|edit|edit-air)\/[^\/]+\/([^\/]+)$/.exec(sub || '') : null; if (tg) return '#messages/all/' + tg[1];
    if (key === 'inbox' && sub && sub !== 'guide' && sub !== 'airbnb') return /^guide:/i.test(sub) ? '#inbox/guide' : /^airbnb:/i.test(sub) ? '#inbox/airbnb' : '#inbox';
    if (key === 'staffqr' && sub) return '#staffqr';
    if (key === 'guests' && sub) { var g = String(sub).split('/'); return g[1] ? '#guests/' + g[0] : '#guests'; }
    return '';
  }
  function renderModule(key) {
    var m = H_MODULES[key], el = $('v-' + key), sub = H_sub;
    if (H_mod.mounted === key && H_mod.sub === sub) { state.H_lowOnce = false; state.H_againOnce = false; return; } // a redraw of the same screen must not remount it
    if (H_mod.mounted) H_unmount();
    var token = ++H_mod.n;
    var cassy = key === 'templates' && RP_tpl;
    el.innerHTML = appbar({ title: cassy ? 'Cassy' : m.title, slot: key === 'stock' || key === 'inbox' ? 'H_bar' : '', back: LC_backTo(key, sub) || (m.tab ? '' : m.back ? m.back : key === 'templates' && sub === '' && RP_tpl ? '#more' : key === 'supply' ? '#stock' : key === 'messages' && /^sending\/./.test(sub) ? '#messages/sending' : key === 'messages' && sub === 'sending' ? '#messages' : key === 'templates' && /^from-limited\/[^\/]+$/.test(sub) ? '#limited/' + sub.slice(13) : key === 'templates' && /^from-inbox\/[^\/]+$/.test(sub) ? '#inbox/' + sub.slice(11) : key === 'unlock' ? (sub === 'settings' ? '#unlock' : '#more') : key === 'ask' ? '#more' : '#home') }) + '<div class="screen">' + (cassy ? RP_seg('tpl') : '') + (key === 'stock' && CS.isSupplies(role()) ? K_invActions('stock') : '') + '<div class="H_mod" id="H_mod-' + key + '"><div class="skel" style="height:120px"></div></div>' + (cassy ? RP_channels() : '') + '</div>'; // s110: the supplies Inventory tab is the stock screen with the three actions above it
    H_loadModule(key).then(function () {
      if (current !== key || token !== H_mod.n) return;
      var box = $('H_mod-' + key); if (!box) return; box.innerHTML = '';
      H_mod.mounted = key; H_mod.sub = sub; var low = !!state.H_lowOnce, again = !!state.H_againOnce; state.H_lowOnce = false; state.H_againOnce = false; // read at mount: a redraw while the script loads must not eat the one-shot
      var bad = function () { if (H_mod.mounted === key) { H_mod.mounted = ''; H_mod.sub = ''; H_mod.n++; } if (current === key) H_fallback(key); };
      if (key === 'unit') UN(); // a reload on #unit: the full setup first, or the page has no Home Assistant button (3.12.1)
      try { var mr = window[m.global].mount(box, { client: DEMO && !m.demoClient ? null : sb, demo: DEMO, role: role(), bar: $('H_bar'), ownerName: (S7.names && S7.names.owner) || '', sub: sub, low: low && key === 'stock', again: again, propertyId: pid(), cardNotes: A_cardNotes, upload: H_billUpload, houseTimes: A_houseT(), bookingId: A_houseBookingId, payUrl: function () { return LINKS.pay ? H_payUrl('admin.html') : ''; }, payWait: state.payWait || 0, r6: R6_OFF, only: m.only || null, inMoney: MN_inMoney,
        tabHash: m.only ? function (t) { return key === 'bookings' ? (t === 'bookings' ? '#bookings/all' : t === 'doors' ? '#bookings/doors' : '#bookings/inquiries') : key === 'mreview' ? '#money/review' : key === 'manage' ? '#manage/kpis' : '#money/ops'; } : null,
        tabHref: m.only ? function (t) { return t === 'money' ? '#money/review' : t === 'ops' ? '#money/ops' : t === 'inquiries' ? '#bookings/inquiries' : t === 'bookings' ? '#bookings/all' : t === 'doors' ? '#bookings/doors' : t === 'kpis' ? '#manage/kpis' : t === 'today' ? '#home' : ''; } : null, pushKey: H_pushKey, swReg: H_swReg, navigate: function (h) { location.hash = String(h).charAt(0) === '#' ? h : '#' + h; }, toast: toast, haptic: E_vibe, today: CS.manilaToday(new Date()), now: Date.now, pub: PR_pub, onRate: PR_rate, onReview: onReview, tierWhen: CS.tierWhen, setSub: function (s) { PR_sub(key, s); }, faces: A_loadFaces, setTitle: function (t) { var h = el.querySelector && el.querySelector('.ttl'); if (h) h.textContent = t || m.title; }, openRecord: H_openRecord, editBooking: H_editBooking, onChange: function () { if (!DEMO) loadHome({ again: true }); }, onRemind: A_loadSupplies, requestItems: RC_reqOpen, billsHtml: function () { return A_billsCard(); } }); if (mr && typeof mr.then === 'function') mr.then(null, bad); } catch (e) { bad(); } // a module that throws leaves a screen that works, not a blank one
    }, function () { if (current === key && token === H_mod.n) H_fallback(key); });
  }

  // ---------------------------------------------------------------- Alerts on this phone (3.2, every role)
  // Brownouts, water interruptions and rain during a brownout reach a phone only after one permission tap. s111 (owner: "enforce notification by default"): alerts are
  // required, one tap. While they are off and the phone can have them, the card sits at the top of Today for every role and cannot be put away: Turn on (the tap the
  // browser prompt needs), the Home Screen steps on an iPhone in Safari, or the unblock steps with a re-check when notifications are blocked. Switching alerts off on
  // More > This phone is allowed; the card then comes back on the next open. Turn on subscribes through the pay/ push code (C_Push) and sends the topics with
  // staff_push_subscribe_v1; before the server knows the topic 'notices' the call is retried without topics, so nothing breaks.
  var H_TAP_EV = ['touch' + 'end', 'click']; // the first tap that carries the permission prompt (a gesture iOS accepts); built so the no-gesture-listeners guard stays about swipes
  var H_al = { busy: false, msg: '', on: null, loading: false, auto: false, tapDone: false, offNow: false }, H_tapFn = null, H_ALERT_OFF = 'cs_h_alerts_off';
  function H_alEnv() { return { navigator: navigator, window: window }; }
  function H_alSupport() { return DEMO || !window.C_Push ? 'unsupported' : window.C_Push.support(H_alEnv()); }
  function H_alertTopics() { return CS.canSeeGuestContact(role()) ? ['paid', 'inbox', 'notices'] : ['paid', 'notices']; }
  // 3.2.1: a person who switched alerts off on More is never auto-subscribed; the key is set by switching off, cleared by switching on
  function H_alOff() { var ls = store('localStorage'); try { return !!ls && ls.getItem(H_ALERT_OFF) === '1'; } catch (e) { return false; } }
  function H_alSetOff(v) { var ls = store('localStorage'); try { if (ls) { if (v) ls.setItem(H_ALERT_OFF, '1'); else ls.removeItem(H_ALERT_OFF); } } catch (e) { /* the choice is kept for this visit only */ } }
  // which card Today shows: 'ask' (Turn on), 'install' (iPhone, add to the Home Screen first), 'blocked' (unblock steps), or '' (on, unsupported, or switched off in this visit)
  function H_alCardKind() {
    if (!state.access) return '';
    var sp = H_alSupport();
    if (sp === 'needs_install') return 'install';
    if (sp === 'blocked') return 'blocked';
    if (sp !== 'ready' || !window.Notification) return '';
    var perm = window.Notification.permission;
    if (perm === 'default') return 'ask';
    if (perm === 'granted' && H_alOff() && !H_al.offNow) return 'ask'; // switched off on an earlier visit: asked again on this open
    return '';
  }
  function H_alSteps(list) { return '<ol class="H_alsteps">' + list.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ol>'; }
  // 3.4.77 (F1): ONE "This phone" card on Today instead of the alerts card (545 px of steps) plus "This phone needs a tap" (140 px). Two rows at most: alerts (steps open on a tap) and the phone-check settings.
  // Every action the two cards had is kept: Turn on, I've turned it on (recheck), Show me how, Check this phone.
  function PH_msg() { return H_al.msg ? '<p class="help" role="status" style="margin:0">' + esc(H_al.msg) + '</p>' : ''; }
  function PH_card() {
    var k = H_alCardKind(), pcOpen = DEMO || !state.access ? [] : CS.phoneCheckOpen(PC_ls()).filter(function (x) { return x !== 'alerts'; });
    if (!k && !pcOpen.length) return '';
    var rows = '', open = !!state.phOpen || !!H_al.msg, msg = PH_msg();
    if (k === 'ask') {
      rows += '<li class="B_row PH_row"><div class="rowi">' + B_tile('info', 'bell') + '<span class="mid"><span class="t">Turn on alerts</span><span class="s">Brownouts, water cuts and rain on the way</span></span>' +
        '<button class="btn btn-primary btn-sm PH_btn" type="button" data-act="alerts-on"' + (H_al.busy ? ' disabled' : '') + '>' + (H_al.busy ? 'Turning on…' : 'Turn on') + '</button></div>' + (msg ? '<div class="PH_msg">' + msg + '</div>' : '') + '</li>';
    } else if (k) {
      var blocked = k === 'blocked', body = blocked ?
        '<p class="sub" style="margin:0">This phone has blocked notifications, so pay notices, brownouts and rain will not reach you. Allow them in the phone settings:</p><p class="help" style="margin:0"><b>Android (Chrome)</b></p>' + H_alSteps(CS.phoneBlockedSteps('android')) + '<p class="help" style="margin:0"><b>iPhone</b></p>' + H_alSteps(CS.phoneBlockedSteps('iphone')) + msg +
        '<div class="row-wrap H_alrow"><button class="btn btn-primary" type="button" data-act="alerts-recheck">I’ve turned it on</button></div>' :
        '<p class="sub" style="margin:0">' + esc(window.C_Push.words('needs_install')) + '</p>' + H_alSteps(CS.IOS_A2HS) + '<a class="btn btn-secondary" href="./install/">' + ICON('plus', 's16') + 'Show me how</a>';
      rows += '<li class="B_row PH_row"><button class="rowi" type="button" data-act="ph-toggle" aria-expanded="' + (open ? 'true' : 'false') + '" aria-controls="PH_alpanel">' + B_tile('warn', 'bell') + '<span class="mid"><span class="t">' + esc(blocked ? 'Alerts are off on this phone' : 'Turn on alerts') + '</span><span class="s">' + esc(blocked ? 'Tap to see how to turn them on' : 'Tap to see how to add Cascade to the Home Screen') + '</span></span><span class="chev turn">' + ICON('chevdown', 's24') + '</span></button>' +
        '<div class="PH_panel' + (blocked ? ' H_alblocked' : ' H_alinstall') + '" id="PH_alpanel"' + (open ? '' : ' hidden') + '>' + body + '</div></li>';
    }
    if (pcOpen.length) rows += '<li class="B_row PH_row"><button class="rowi" type="button" data-act="pc-open">' + B_tile('info', 'wrench') + '<span class="mid"><span class="t">' + esc(CS.plural(pcOpen.length, 'setting') + ' to fix') + '</span><span class="s">One tap · Check this phone</span></span><span class="chev">' + ICON('chev') + '</span></button></li>';
    return '<section class="card glass A_card F_span PH_card" id="PH_card" aria-label="This phone"><ul class="B_list" role="list">' + rows + '</ul></section>';
  }
  // The re-check button: read the permission again. Allowed now: subscribe at once (an allowed permission needs no prompt). Still blocked: say so, calmly.
  function H_alRecheck() {
    var sp = H_alSupport();
    if (sp === 'blocked') { H_al.msg = 'Notifications are still blocked. Check the steps above, then tap again.'; render(); return; }
    H_al.msg = ''; H_al.auto = false; render();
    if (sp === 'ready' && window.Notification && window.Notification.permission === 'granted') { H_alSetOff(false); H_alertsEnable(true); }
  }
  // The switch on More > This phone: hidden where alerts cannot work, a plain sentence where they are blocked, a switch where they can be turned on or off.
  function H_alertsSwitch() {
    var sp = H_alSupport(); if (sp === 'unsupported') return '';
    var words = sp === 'needs_install' || sp === 'blocked' ? window.C_Push.words(sp) : '', on = H_al.on === true;
    if (words) return '<section class="card glass H_alsw" aria-label="Alerts on this phone"><span class="t"><b>Alerts on this phone</b></span><p class="help" style="margin:4px 0 0">' + esc(words) + '</p></section>';
    return '<section class="card glass H_alsw" aria-label="Alerts on this phone"><div class="A_switch"><span id="al-label"><b>Alerts on this phone</b></span><button class="sw" type="button" role="switch" data-act="alerts-switch" aria-checked="' + on + '" aria-labelledby="al-label"' + (H_al.on === null || H_al.busy ? ' disabled' : '') + '><i></i></button></div>' +
      '<p class="help" style="margin:4px 0 0" role="status">' + esc(H_al.msg || (H_al.on === null ? 'Checking…' : on ? 'You will be told about pay notices, brownouts, water interruptions and rain on the way on this phone.' : 'Pay notices, brownouts, water interruptions and rain on the way.')) + '</p></section>';
  }
  function H_alStatus() { // is this phone subscribed? asked once per visit to More; a failure leaves the switch off
    if (H_alSupport() !== 'ready' || H_al.loading || H_al.on !== null) return;
    H_al.loading = true;
    window.C_Push.status({ client: sb, env: H_alEnv() }).then(function (st) { H_al.on = !!st && st.state === 'on'; }).catch(function () { H_al.on = false; }).then(function () { H_al.loading = false; if (current === 'more') renderMore(); });
  }
  function H_alAbsent(e) { return !!e && (e.code === 'PGRST202' || e.status === 404 || /not.?found|PGRST202/i.test(String(e.message || ''))); }
  function H_alTopicRefused(e) { return !!e && (e.code === '22023' || /topic/i.test(String(e.message || ''))); }
  function H_alertsEnable(quiet, fromTap) { // quiet: the automatic subscribe on a phone that already allows alerts; no card, no toast, no message
    if (H_al.busy || H_alSupport() !== 'ready') return Promise.resolve();
    H_al.busy = true; H_al.msg = ''; if (!quiet && !fromTap) { render(); if (current === 'more') renderMore(); }
    var P = window.C_Push, fail = function (sub, reason) { return Promise.resolve(!quiet && sub && sub.unsubscribe ? sub.unsubscribe() : null).catch(function () {}).then(function () { return { ok: false, reason: reason }; }); };
    return Promise.resolve(quiet ? 'granted' : window.Notification.requestPermission()).then(function (perm) {
      if (perm !== 'granted') return { ok: false, reason: perm === 'denied' ? 'blocked' : 'later' };
      return H_pushKey().then(function (key) {
        if (!key) return { ok: false, reason: 'not_configured' };
        return H_swReg().then(function (reg) {
          if (!reg || !reg.pushManager) return { ok: false, reason: 'failed' };
          return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: P.keyBytes(key) }).then(function (sub) {
            var a = P.args(sub, navigator.userAgent), full = Object.assign({}, a, { p_topics: H_alertTopics() });
            var done = function (res) { return res && !res.error && !(res.data && res.data.ok === false) ? { ok: true } : null; };
            return Promise.resolve(sb.rpc('staff_push_subscribe_v1', full)).then(function (res) {
              if (done(res)) return { ok: true };
              if (res && res.error && !H_alTopicRefused(res.error) && !H_alAbsent(res.error)) return fail(sub, 'failed');
              // the server does not know the topic (or the argument) yet: the same call without topics, the paid notice still works
              return Promise.resolve(sb.rpc('staff_push_subscribe_v1', a)).then(function (r2) { return done(r2) ? { ok: true } : fail(sub, r2 && r2.error && H_alAbsent(r2.error) ? 'not_configured' : 'failed'); });
            });
          });
        });
      });
    }).catch(function () { return { ok: false, reason: 'failed' }; }).then(function (out) {
      H_al.busy = false;
      if (quiet) { H_al.on = !!out.ok; if (out.ok) H_al.offNow = false; render(); if (current === 'more') renderMore(); return; }
      if (out.ok) { H_alSetOff(false); H_al.on = true; H_al.msg = ''; toast('Alerts are on'); E_vibe('tap'); }
      else if (out.reason === 'blocked') { H_al.on = false; H_al.msg = ''; toast('Alerts stay off. You can turn them on in your phone settings.'); }
      else if (out.reason === 'later') { H_al.msg = 'The phone did not answer. Tap Turn on again.'; }
      else { H_al.on = false; H_al.msg = P.words(out.reason) || P.words('failed'); }
      render(); if (current === 'more') renderMore();
    });
  }
  function H_alertsDisable() {
    if (H_al.busy || H_alSupport() !== 'ready') return Promise.resolve();
    H_al.busy = true; H_al.msg = ''; renderMore();
    return window.C_Push.disable({ client: sb, env: H_alEnv() }).then(function (r) { if (r && r.ok) { H_al.on = false; H_al.offNow = true; H_alSetOff(true); toast('Alerts are off on this phone'); } else H_al.msg = window.C_Push.words('failed'); }).catch(function () { H_al.msg = window.C_Push.words('failed'); }).then(function () { H_al.busy = false; renderMore(); });
  }
  function H_alReset() { H_alTapDisarm(); H_al = { busy: false, msg: '', on: null, loading: false, auto: false, tapDone: false, offNow: false }; PC = { open: false, busy: false, rows: null, msg: '', camPerm: null }; PC_draw(); }
  function H_alTapDisarm() { if (!H_tapFn) return; H_TAP_EV.forEach(function (t) { document.removeEventListener(t, H_tapFn, true); }); H_tapFn = null; }
  // 3.2.1: after sign-in. Permission already granted: subscribe quietly (once per load) unless the person switched alerts off.
  // Never asked: the first tap anywhere carries the browser prompt (it needs a gesture). Blocked: Today shows how to allow it.
  function H_alAuto() {
    if (DEMO || !state.access || H_al.auto || H_alSupport() !== 'ready' || H_alOff() || !window.Notification) return;
    var perm = window.Notification.permission;
    if (perm === 'granted') {
      H_al.auto = true;
      window.C_Push.status({ client: sb, env: H_alEnv() }).then(function (st) { if (st && st.state === 'on') { H_al.on = true; return; } if (st && st.state === 'off') return H_alertsEnable(true); }).catch(function () {});
    } else if (perm === 'default' && !H_tapFn && !H_al.tapDone) {
      H_tapFn = function (ev) {
        var a = ev && ev.target && ev.target.closest ? ev.target.closest('[data-act]') : null, act = a && a.getAttribute('data-act');
        H_alTapDisarm(); H_al.tapDone = true;
        if (act === 'alerts-on' || /^pc-/.test(act || '')) return; // the card's and the phone check's own buttons answer for themselves
        if (!H_alOff() && H_alSupport() === 'ready' && window.Notification.permission === 'default') H_alertsEnable(false, true);
      };
      H_TAP_EV.forEach(function (t) { document.addEventListener(t, H_tapFn, true); });
    }
  }
  // ---------------------------------------------------------------- s111 Phone check (owner: "a one time checker if notifications and necessary functions are on")
  // Runs once per device after sign-in (CS.phoneCheckDue, key cs_phone_check) and from More > This phone > Check this phone. Every row comes from a real probe
  // (CS.phoneCheckRows); Fix all runs the fixers in order from the one tap (CS.phoneFixPlan: alerts first, so the permission prompt rides the tap), then probes again.
  // The camera is opened only when its permission is 'prompt', and every track is stopped at once. Nothing changes Trust this device.
  var PC_SHELL = 'cs-shell-v188'; // the service worker's cache for this version (sw.js CACHE_NAME; a test keeps them equal)
  var PC = { open: false, busy: false, rows: null, msg: '', camPerm: null };
  function PC_ls() { return store('localStorage'); }
  function PC_cameraPerm() {
    var n = navigator; if (!n.permissions || !n.permissions.query) return Promise.resolve(null);
    return Promise.resolve().then(function () { return n.permissions.query({ name: 'camera' }); }).then(function (r) { return r && r.state ? String(r.state) : null; }, function () { return null; });
  }
  function PC_probe() {
    var n = navigator, sp = H_alSupport(), perm = window.Notification ? window.Notification.permission : '';
    var subP = sp === 'ready' && perm === 'granted' && window.C_Push && !H_alOff() ? Promise.resolve().then(function () { return window.C_Push.status({ client: sb, env: H_alEnv() }); }).then(function (st) { return !!st && st.state === 'on'; }, function () { return false; }) : Promise.resolve(false);
    var hasCam = !!(n.mediaDevices && n.mediaDevices.getUserMedia), camP = hasCam ? PC_cameraPerm() : Promise.resolve(null);
    var stApi = !!(n.storage && n.storage.persisted), stP = stApi ? Promise.resolve().then(function () { return n.storage.persisted(); }).then(function (v) { return v === true; }, function () { return false; }) : Promise.resolve(false);
    var hasSw = !!n.serviceWorker, regP = hasSw ? H_swReg().catch(function () { return null; }) : Promise.resolve(null);
    var cacheP = window.caches && window.caches.has ? Promise.resolve().then(function () { return window.caches.has(PC_SHELL); }).then(function (v) { return v === true; }, function () { return false; }) : Promise.resolve(false);
    return Promise.all([subP, camP, stP, regP, cacheP]).then(function (r) {
      PC.camPerm = r[1];
      return CS.phoneCheckSettle(CS.phoneCheckRows({ ua: n.userAgent, alerts: { support: sp, permission: perm, subscribed: r[0] }, install: { standalone: standalone, ios: isIOS, canPrompt: !!deferredPrompt },
        camera: { has: hasCam, perm: r[1] }, storage: { api: stApi, persisted: r[2] }, update: { sw: hasSw, controller: !!(n.serviceWorker && n.serviceWorker.controller), waiting: !!(r[3] && (r[3].waiting || r[3].installing)), cacheOk: r[4] }, trusted: !!trustOn }), CS.phoneCheckTried(PC_ls()));
    });
  }
  var PC_WORD = { ok: 'OK', tap: 'Needs a tap', no: 'Not possible here' }, PC_ICON = { ok: 'check', tap: 'alert', no: 'info' };
  function PC_draw() {
    var box = $('pc-sheet'); if (!box) return;
    box.hidden = !PC.open; if (!PC.open) { box.innerHTML = ''; return; }
    var rows = PC.rows, plan = rows ? CS.phoneFixPlan(rows) : [];
    box.innerHTML = '<div class="PC_card card"><h2 class="hd" id="pc-h" tabindex="-1">Check this phone</h2><p class="sub" style="margin:0">What Cascade Staff needs on this phone, checked just now.</p>' +
      (!rows ? '<p class="help" role="status">Checking…</p>' : '<ul class="PC_list">' + rows.map(function (r) {
        return '<li class="PC_row PC_' + r.state + '" data-pc="' + esc(r.id) + '"><span class="PC_ic" aria-hidden="true">' + ICON(PC_ICON[r.state], 's16') + '</span><span class="PC_mid"><b>' + esc(r.title) + '</b><span class="PC_st">' + esc(PC_WORD[r.state]) + '</span><span class="sub">' + esc(r.text) + '</span>' +
          (r.steps && r.state !== 'ok' ? '<ol class="H_alsteps">' + r.steps.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ol>' : '') + '</span></li>';
      }).join('') + '</ul>') + (PC.msg ? '<p class="help" role="status" style="margin:0">' + esc(PC.msg) + '</p>' : '') +
      '<div class="row-wrap H_alrow">' + (plan.length ? '<button class="btn btn-primary" type="button" data-act="pc-fix"' + (PC.busy ? ' disabled' : '') + '>' + (PC.busy ? 'Fixing…' : 'Fix all') + '</button>' : '') +
      '<button class="btn btn-secondary" type="button" data-act="pc-run"' + (PC.busy ? ' disabled' : '') + '>Check again</button><button class="btn btn-ghost" type="button" data-act="pc-close">Close</button></div></div>';
  }
  function PC_done(rows) { PC.rows = rows; CS.phoneCheckSave(PC_ls(), rows); PC_draw(); render(); return rows; }
  function PC_run(show) {
    if (show) { PC.open = true; PC.rows = null; PC.msg = ''; PC_draw(); var h = $('pc-h'); if (h && h.focus) h.focus(); }
    return PC_probe().then(PC_done, function () { PC.msg = 'The check could not finish. Try again.'; PC_draw(); });
  }
  function PC_close() { PC.open = false; PC_draw(); }
  // after sign-in: the first time on this device (or after an update that adds a check) the sheet opens when something needs a tap; a phone with open items is re-probed quietly
  function PC_auto() {
    if (DEMO || !state.access) return;
    if (CS.phoneCheckDue(PC_ls())) { PC_probe().then(function (rows) { PC_done(rows); if (rows.some(function (r) { return r.state === 'tap'; })) { PC.open = true; PC_draw(); } }).catch(function () {}); }
    else if (CS.phoneCheckOpen(PC_ls()).length) PC_probe().then(PC_done).catch(function () {});
  }
  // Today: a fixable row other than alerts shows in the This phone card (PH_card) until a real re-check says OK
  var PC_FIX = {
    alerts: function () { return H_alertsEnable(false, true); },
    storage: function () { return navigator.storage && navigator.storage.persist ? navigator.storage.persist() : null; },
    install: function () { var d = deferredPrompt; if (!d || !d.prompt) return null; d.prompt(); return Promise.resolve(d.userChoice).then(function () { deferredPrompt = null; syncInstall(); }); },
    camera: function () {
      if (PC.camPerm !== 'prompt' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return null; // never open the camera just to look when it is already answered
      return navigator.mediaDevices.getUserMedia({ video: true }).then(function (st) { (st && st.getTracks ? st.getTracks() : []).forEach(function (t) { try { t.stop(); } catch (e) { /* stopped */ } }); });
    },
    update: function () {
      return H_swReg().then(function (reg) {
        if (!reg || !reg.update) return null;
        return Promise.resolve(reg.update()).then(function () {
          if (!reg.installing && !reg.waiting && navigator.serviceWorker.controller) return null;
          PC.reload = true; // the new worker takes over (sw.js skips waiting); the page reloads once it does, or after 6 seconds
          return new Promise(function (res) { var go = function () { res(); location.reload(); }; if (navigator.serviceWorker.addEventListener) navigator.serviceWorker.addEventListener('controllerchange', go); setTimeout(go, 6000); });
        });
      });
    }
  };
  function PC_fixAll() {
    if (PC.busy || !PC.rows) return Promise.resolve();
    var plan = CS.phoneFixPlan(PC.rows); if (!plan.length) return Promise.resolve();
    PC.busy = true; PC.msg = '';
    // the first fixer runs inside this tap (the alerts prompt needs it), the rest in order after it
    var first; try { first = Promise.resolve(PC_FIX[plan[0]]()); } catch (e) { first = Promise.resolve(); }
    PC_draw();
    var chain = first.catch(function () {});
    plan.slice(1).forEach(function (id) { chain = chain.then(function () { try { return Promise.resolve(PC_FIX[id]()).catch(function () {}); } catch (e) { return null; } }); });
    return chain.then(function () { CS.phoneCheckSave(PC_ls(), PC.rows, plan); return PC_probe(); }).then(function (rows) { // the tried fixers are kept first, so the re-check settles them
      PC.busy = false; PC_done(rows);
      var left = CS.phoneFixPlan(rows).length + rows.filter(function (r) { return r.state === 'tap' && !r.fix; }).length;
      PC.msg = left ? 'Checked again. The rows that still need a tap say what to do.' : 'Checked again. Everything this phone can do is on.'; PC_draw();
    }, function () { PC.busy = false; PC.msg = 'The check could not finish. Try again.'; PC_draw(); });
  }
  // ---------------------------------------------------------------- Admin hub (owner, admin, finance): every dashboard page, in the groups of the admin home
  function renderHub() { // 3.10.0 (board R6MHub): only the dashboard pages the app lacks, one heading per group, no help lines; the rest open in the app
    var groups = CS.A_hubGroups(role());
    $('v-hub').innerHTML = appbar({ title: 'Admin dashboard', back: '#more' }) + '<div class="screen"><div class="stack">' +
      groups.map(function (g) {
        return '<div class="A_hubgrp"><div class="A_label">' + esc(g.title) + '</div><nav class="card glass list" aria-label="' + esc(g.title) + '">' + g.items.map(function (i) {
          var l = A_hubLink(i.route); return l ? row({ icon: i.icon, title: i.title, sub: i.sub, href: l.href, external: l.external }) : '';
        }).join('') + '</nav></div>';
      }).join('') + '</div></div>';
  }
  // A_loadNotices: notices_v1, probed. A missing RPC hides the card and the tab content (not an error); a failed read keeps what we had.
  var H_nLast = null; // the newest notices_v1 read, so a fix can wait for the answer that is after its write
  var H_nSeq = 0; // only the newest read counts: an older one that lands last must not put the null-weather card back
  function A_loadNotices() {
    if (!state.access) return Promise.resolve();
    state.noticesLoading = !state.notices && !state.noticesAbsent;
    var my = ++H_nSeq;
    return (H_nLast = sb.rpc('notices_v1', { p_property_id: pid() }).then(function (r) {
      if (my !== H_nSeq) return;
      if (r.error) throw r.error;
      CS.assertNoMoney(r.data);
      var v = CS.A_noticesView(r.data, role(), state.payload ? state.payload.today : CS.manilaToday());
      if (!v) throw new Error('shape');
      state.notices = v; state.noticesAbsent = false; state.noticesFailed = false;
    }).catch(function (e) {
      if (my !== H_nSeq) return;
      if (CS.rpcMissing(e)) { state.noticesAbsent = true; state.notices = null; state.noticesFailed = false; } else state.noticesFailed = true; // a missing feature is not a failure; a failed read is
    }).then(function () { if (my !== H_nSeq) return; state.noticesLoading = false; state.noticesDone = true; if (state.layout && (current === 'home' || current === 'calendar')) render(current);
      if (state.notices && !state.notices.weather && !H_wxP && state.payload) H_wxFetch(); })); // self-heal: the server cache is over 60 minutes old, so ask for a fresh one once; the answer re-reads this card
  }
  var NADD_TYPES = [['water', 'Water interruption'], ['maintenance', 'Maintenance'], ['deep_clean', 'Deep cleaning'], ['note', 'Note']]; // a brownout is refused by the server
  function A_noticeAddForm() {
    var a = state.nadd;
    return '<h2 class="ttl" id="cs-h" tabindex="-1">Add a notice</h2><p class="help" style="margin:4px 0 0">No phone numbers, e-mails or amounts.</p><div class="stack" style="margin-top:10px">' +
      '<div class="field"><span class="lbl" id="n-kind-l">What kind of notice</span><div class="H_kinds" role="group" aria-labelledby="n-kind-l">' +
        [['water', 'Water', 'drop'], ['power', 'Power', 'zap']].map(function (k) { return '<button class="H_kind" type="button" data-act="nkind" data-kind="' + k[0] + '" aria-pressed="' + (a.type === k[0]) + '">' + ICON(k[2], 's24') + k[1] + '</button>'; }).join('') + '</div></div>' +
      '<div class="field"><label for="n-type">Or another kind</label><select class="sel" id="n-type" style="max-width:none;text-align:left;text-align-last:left"><option value=""' + (a.type === 'water' || a.type === 'power' ? ' selected' : '') + '>Choose, if not water or power</option>' + NADD_TYPES.filter(function (t) { return t[0] !== 'water'; }).map(function (t) { return '<option value="' + t[0] + '"' + (a.type === t[0] ? ' selected' : '') + '>' + t[1] + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label for="n-title">What is happening</label><div class="input"><input id="n-title" maxlength="80" value="' + esc(a.title) + '" autocomplete="off"></div></div>' +
      '<p class="help" style="margin:-6px 0 0">' + esc(a.type === 'power' ? 'Shows on the calendar. SOCOTECO II notices arrive by themselves. Put the hours in the title.' : CS.A_NOTICE_HINT) + '</p>' +
      '<div class="field"><label for="n-date">Date</label><div class="input"><input id="n-date" type="date" value="' + esc(a.date) + '"></div></div>' +
      '<div class="field"><label for="n-start">Starts (optional)</label><div class="input"><input id="n-start" type="time" value="' + esc(a.start) + '"></div></div>' +
      '<div class="field"><label for="n-hours">Lasts, in hours (optional)</label><div class="input"><input id="n-hours" inputmode="decimal" maxlength="4" value="' + esc(a.hours) + '"></div></div>' +
      '<div class="field"><label for="n-detail">Detail (optional)</label><div class="input"><input id="n-detail" maxlength="200" value="' + esc(a.detail) + '" autocomplete="off"></div></div>' +
      (a.err ? '<div class="errbox" role="alert">' + ICON('alert') + '<span>' + esc(a.err) + '</span></div>' : '') +
      '<div class="row-wrap"><button class="btn btn-primary" type="button" data-act="notice-add-save"' + (a.busy ? ' disabled' : '') + '>' + (a.busy ? 'Saving…' : 'Add notice') + '</button><button class="btn btn-ghost" type="button" data-act="notice-add-cancel">Cancel</button></div></div>' +
      // 3.11.0 (board NoticesAfter): the Telegram way to add one moved here from the end of the Notices list
      '<div class="LC_tip"><p class="help">Saw an advisory from SOCOTECO II or GSCWD? Forward the post to Cassy in Telegram and tap Save. It shows here and on the calendar.</p>' + tgA(LINKS.tgOps, ICON('chat', 's16') + 'Open Cassy OPS', 'LC_link') + '</div>';
  }
  // ---------------------------------------------------------------- s119: who is staying (staff_home_v1 `staying`, set_stay_staying_v1, confirm_stay_staying_suggestion_v1)
  // Nothing is drawn while the server does not send `staying` (the SQL release may come later than this app). Any staff role may type; Cassy's suggestion is only ever a suggestion until someone taps Use these.
  function A_inits(n) { var w = String(n || '').trim().split(/\s+/).filter(Boolean); return esc(((w[0] || '?').charAt(0) + (w.length > 1 ? w[w.length - 1].charAt(0) : '')).toUpperCase()); }
  function A_av(n) { return '<span class="S_av on" aria-hidden="true">' + A_inits(n) + '<span class="S_tk">' + ICON('check', 's12') + '</span></span>'; }
  function A_stayGuest(uid) { var p = state.payload; return p ? [p.current_guest, p.next_guest].filter(function (g) { return g && g.uid === uid; })[0] || null : null; }
  function A_stayKey() { return 'stay-' + (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(16).slice(2)); }
  function A_stayOpen(uid) {
    var g = A_stayGuest(uid), v = g && CS.stayingView(g, state.payload.today); if (!v || !CS.canEditStaying(role())) return;
    state.stay = { uid: uid, names: v.names.join(', '), init: v.names.join(', '), sug: v.suggestion, version: v.version, tonight: v.tonight, err: '', busy: false, key: A_stayKey(), keyNames: null };
    openSheet('stay', 'stay-open'); state.sheet.uid = uid; if ($('stay-names') && $('stay-names').focus) $('stay-names').focus();
  }
  function A_stayForm() {
    var a = state.stay, sug = a.sug.length;
    return '<h2 class="ttl" id="cs-h" tabindex="-1">Edit who is staying</h2>' +
      (sug ? '<div class="S_sg" role="group" aria-label="Cassy suggestion"><div class="S_sgh">' + ICON('sparkles', 's16') + 'Cassy read this in the guest message</div><div class="S_sgv">' + esc(a.sug.join(', ')) + '</div>' +
        '<div class="S_two"><button class="btn btn-primary" type="button" data-act="stay-use"' + (a.busy ? ' disabled' : '') + '>Use these</button><button class="btn btn-secondary" type="button" data-act="stay-no"' + (a.busy ? ' disabled' : '') + '>Not right</button></div><span class="help">Nothing is saved until you choose.</span></div>' : '') +
      '<div class="stack" style="margin-top:10px"><div class="field"><label for="stay-names">' + (sug ? 'Or type it yourself' : a.tonight ? 'Who is staying tonight?' : 'Who is staying?') + '</label><div class="input"><input id="stay-names" maxlength="300" autocomplete="off" aria-describedby="stay-help" value="' + esc(a.names) + '"></div><span class="help" id="stay-help">Names, separated by commas</span></div>' +
      (a.err ? '<div class="errbox" role="alert">' + ICON('alert') + '<span>' + esc(a.err) + '</span></div>' : '') +
      '<button class="btn btn-primary btn-block" type="button" data-act="stay-save"' + (a.busy ? ' disabled' : '') + '>' + (a.busy ? 'Saving…' : 'Save') + '</button><button class="btn btn-ghost btn-block" type="button" data-act="stay-cancel">Cancel</button></div>';
  }
  function A_stayDraw() { if (state.sheet && state.sheet.kind === 'stay') { var had = document.activeElement && document.activeElement.id === 'stay-names'; drawSheet(); var f = had ? $('stay-names') : null; if (f && f.focus) f.focus(); } }
  // kind 'save' = the typed names; kind 'confirm' with accept true/false = the Cassy suggestion. The demo only changes the page in memory and never calls the server.
  function A_staySend(kind, accept) {
    var a = state.stay; if (!a || a.busy) return;
    var names = kind === 'save' ? CS.stayNames(a.names) : [], g = A_stayGuest(a.uid);
    if (kind === 'save' && !names.length) { a.err = 'Type at least one name, or choose Cancel.'; A_stayDraw(); return; }
    var tooMuch = kind === 'save' && CS.stayNamesProblem(names); if (tooMuch) { a.err = tooMuch; A_stayDraw(); return; }
    if (kind === 'save') { var joined = names.join(', '); if (a.keyNames != null && a.keyNames !== joined) a.key = A_stayKey(); a.keyNames = joined; } // the same names retried keep their key; different names get a new one
    var offline = 'Needs a connection. Nothing was saved, and what you typed is still here.';
    if (!DEMO && navigator.onLine === false) { a.err = offline; A_stayDraw(); E_vibe('error'); return; }
    var done = function (msg) { state.stay = null; closeSheet(); toast(msg); E_vibe('tap'); };
    if (DEMO) {
      if (g && g.staying) { var use = kind === 'save' ? names : accept ? a.sug : CS.stayNames(g.staying.names); g.staying = Object.assign({}, g.staying, { names: use.join(', '), source: kind === 'save' || accept ? 'staff' : g.staying.source, suggestion: null, version: (+g.staying.version || 0) + 1 }); }
      done('Demo only. Nothing is saved.'); if (current === 'home') renderHome(); return;
    }
    a.busy = true; a.err = ''; A_stayDraw();
    var call = kind === 'save' ? sb.rpc('set_stay_staying_v1', { p_property: pid(), p_uid: a.uid, p_names: names.join(', '), p_source: CS.canSeeGuestContact(role()) ? 'admin' : 'staff', p_expected_version: a.version, p_reason: 'Typed in the staff app', p_idempotency_key: a.key })
      : sb.rpc('confirm_stay_staying_suggestion_v1', { p_property: pid(), p_uid: a.uid, p_accept: !!accept, p_expected_version: a.version, p_reason: accept ? 'Staff accepted the suggestion' : 'Staff said the suggestion was not right' });
    Promise.resolve(call).then(function (r) {
      if (r.error) throw r.error;
      if (r.data && r.data.ok === false) throw { message: r.data.error || 'not ok', code: r.data.code };
      return loadHome().then(function () { done(kind === 'save' || accept ? 'Saved.' : 'Suggestion cleared.'); });
    }).catch(function (e) {
      a.busy = false; E_vibe('error');
      var m = String((e && (e.error || e.message)) || ''), known = CS.stayErrorText(e), reused = /idempotency_key_reused/.test(m), stale = /version|stale|conflict/i.test(m) || (e && e.code === '40001');
      a.err = CS.rpcMissing(e) ? 'Available after the next update.' : e && e.code === '42501' ? 'You do not have access to change this.' : known ? known : stale ? 'Someone changed this just now. Check the names and save again.' : E_netErr(e) ? 'That did not save. Check your signal and try again.' : 'That did not save. Please try again in a moment.';
      if (reused) { a.key = A_stayKey(); a.keyNames = null; }
      A_stayDraw();
      // the server holds something newer or different: reload, then show what it has now (its names after a stale version)
      if (stale || reused || /no_pending_suggestion|stay_not_found/.test(m) || (e && e.code === 'P0002')) loadHome().then(function () { var gg = A_stayGuest(a.uid), vv = gg && CS.stayingView(gg, state.payload.today); if (vv && state.stay === a) { a.version = vv.version; a.sug = vv.suggestion; if (stale) a.names = vv.names.join(', '); A_stayDraw(); } });
    });
  }
  function A_noticeAddDraw() { if (state.sheet && state.sheet.kind === 'nadd') drawSheet(); }
  function A_noticeAddSave() {
    var a = state.nadd; if (!a || a.busy || !CS.canSeeGuestContact(role())) return;
    var power = a.type === 'power', bad = power ? CS.H_powerProblem(a) : CS.A_noticeAddProblem(a); if (bad) { a.err = bad; A_noticeAddDraw(); return; }
    a.busy = true; a.err = ''; A_noticeAddDraw();
    // Power goes through the same call as a brownout, so its hours and detail are kept and it is alerted like the others. A server that refuses the type gets the
    // brownout flag on the day, as before.
    var call = Promise.resolve(sb.rpc('ops_notice_add_v1', CS.A_noticeAddArgs(pid(), a))).then(function (r) {
      return power && r && r.error && String(r.error.message || '').indexOf('type_not_allowed') >= 0 ? sb.rpc('calendar_day_flag_set_v1', { p_property_id: pid(), p_date: a.date, p_kind: 'brownout', p_label: String(a.title).trim().slice(0, 60) }) : r;
    });
    call.then(function (r) {
      if (r.error) throw r.error;
      if (r.data && r.data.ok === false) throw { message: r.data.error || 'not ok', code: '22023' };
      state.nadd = null; closeSheet(); toast(power ? 'Marked on the calendar for that day.' : 'Notice added.'); E_vibe('tap'); return Promise.all([A_loadNotices(), power ? loadHome() : null]);
    }).catch(function (e) {
      a.busy = false; E_vibe('error');
      a.err = CS.rpcMissing(e) ? 'Available after the next update.' : CS.A_noticeAddError(e);
      A_noticeAddDraw();
    });
  }
  function A_noticeByKey(key) { var v = A_notices(); return v ? v.all.filter(function (n) { return n.key === key; })[0] || null : null; }

  // ---------------------------------------------------------------- data
  // Feel (FC_): the last Today and Tasks badge paint at once on open, then the reads replace them. Kept where the sign-in is kept (this device only when trusted).
  var H_cacheBadge = null;
  function FC_store() { return store(trustOn ? 'localStorage' : 'sessionStorage'); }
  function FC_meta() { return { v: CFG.version, user: String((state.user && (state.user.id || state.user.email)) || ''), pid: pid(), role: String((state.access && state.access.role) || '') }; }
  function FC_drop() { H_cacheBadge = null; CS.FC_clear(store('localStorage')); CS.FC_clear(store('sessionStorage')); }
  function loadAccess() {
    return sb.rpc('current_staff_access').then(function (r) {
      if (r.error) throw r.error;
      var d = r.data; return d && typeof d === 'object' && !Array.isArray(d) && d.role === 'laundry' ? Object.assign({}, d, { role: CS.normRole(d.role) }) : d; // 3.9.0: the old role value 'laundry' is supplies
    });
  }
  function signOutTo(msg) {
    clearTimeout(H_rpT); state.H_q = ''; state.discWait = []; state.prRev = null; state.H_offKey = ''; FC_drop(); try { localStorage.removeItem('cs_inbox_seen_v1'); } catch (e) { /* the inbox script may never have loaded in this session: sign-out clears the seen map itself */ } H_unmount(); H_resetModules(); H_histGen++; H_calReset(); H_alReset(); state.recGo = null; state.monthWant = null; closeSheet(); dropPhotos(); state.replyRecent = []; state.wifi = null; state.cleanDone = null; state.payWait = 0; state.payReqs = null; state.meterDueRaw = null; state.meterDueKey = ''; state.missRows = null; state.missFor = null; state.owedRows = null; state.S_missOpen = false; state.reviewN = 0; state.vf = null; state.vfAbsent = false; state.gn = null; state.gd = null; state.gdMissing = false; state.gnAbsent = false; GN_seq++; GN_gen++; (function () { var tt = $('cs-toast'); if (tt) { clearTimeout(toastTimer); tt.classList.remove('on'); tt.classList.remove('E_hasact'); tt.innerHTML = ''; } })(); state.facts = null; state.factsAbsent = false; V_pend = {}; B_gone = {}; state.bheads = false; state.bookingsOldest = ''; state.bconfirm = ''; state.bmsg = ''; state.progress = null; state.progressAbsent = false; state.bills = null; state.billsAbsent = false; state.supplies = null; state.suppliesAbsent = false; H_bSeq++; state.expenses = null; state.expensesAbsent = false; H_eSeq++; H_idClose(); state.reply = null; var rb = $('rp-body'); if (rb) rb.innerHTML = ''; rpLive(''); state.payload = null; state.bookings = null; state.bookingRows = null; state.bookingsDone = false; state.noticesDone = false; state.notices = null; state.noticesAbsent = false; state.nadd = null; state.fbOpen = false; state.tasks = null; state.access = null; state.layout = null; state.month = null; state.error = ''; CS.rememberRole(store('sessionStorage'), '');
    msg = PH_signOut(msg);
    return sb.auth.signOut().catch(function () {}).then(function () { showSignin(msg); });
  }
  function showSignin(msg) {
    msg = PH_signOut(msg); leaveDoor(); setView('signin'); history.replaceState(null, '', '#signin');
    var e = $('si-err'); e.hidden = !msg; e.innerHTML = msg ? ICON('alert') + '<span>' + esc(msg) + '</span>' : '';
    si.pin = ''; $('si-pass').value = ''; drawDots(msg);
    if (!si.loaded) { si.loaded = true; loadSigninList(); }
  }
  function loadHome(opts) {
    opts = opts || {};
    if (state.loading) return opts.again && state.homeP ? state.homeP.then(function () { return loadHome(); }) : Promise.resolve(); // a fix that needs a read taken AFTER its write waits for the one in flight, then reads again
    state.loading = true;
    var pid = (state.access && state.access.property_ids && state.access.property_ids[0]) || CFG.propertyId;
    return (state.homeP = sb.rpc('staff_home_v1', { p_property_id: pid }).then(function (r) {
      if (r.error) {
        if (r.error.code === '42501' || /forbidden/i.test(r.error.message || '')) return signOutTo('Your access was turned off. Ask the admin.');
        throw r.error;
      }
      try { CS.assertNoMoney(r.data, { allowContact: CS.canSeeGuestContact(state.access && state.access.role) }); } catch (e) { state.payload = null; state.errorKind = 'blocked'; state.error = 'This page was blocked because the data carried an amount or a contact detail. Tell the admin.'; return; }
      if (!CS.canSeeGuestContact(state.access && state.access.role)) r.data.warnings = (r.data.warnings || []).filter(function (w) { return w.kind !== 'verifier'; });
      state.payload = r.data; state.loadedAt = Date.now(); state.error = ''; state.errorKind = ''; V7_again(); V7_prunePrep(r.data);
      CS.FC_save(FC_store(), FC_meta(), { home: CS.FC_stripHome(r.data) }, Date.now()); // feel: the next open paints this at once (names and notes left out)
      H_wxP = null; refreshWeather(); loadPayHint(); loadRateNow(); A_loadBills(); A_loadSupplies(); A_loadExpenses(); loadBookingsToConfirm(); B_loadReview(); A_loadNotices(); H_loadProgress(); V_load(); GN_load(!state.gnSeen && current !== 'more'); A_loadFacts(); R5_afterHome(); // 3.9.0: the long guide devices read waits for More or Guide access (perf); who is staying, faces and reports
    }).catch(function (e) {
      state.errorKind = E_netErr(e) ? 'network' : 'server'; // "No connection" only when the network is the problem
      state.error = state.errorKind === 'network' ? (state.payload ? 'Live information needs a connection. Showing the last update.' : 'Live information needs a connection.') : (state.payload ? 'Could not update. Showing the last update.' : 'Could not update.');
    }).then(function () { state.loading = false; if (state.layout) render(); E_announce(); H_offlineSync(); H_recGo(); }));
  }
  // cleaning_progress_v1 (owner and admin): the "Clean" check of the Turnover card. Probed: a missing RPC hides the row, it is not an error.
  function H_loadProgress() {
    if (!CS.canSeeGuestContact(role()) || state.progressAbsent) return;
    sb.rpc('cleaning_progress_v1').then(function (r) {
      if (r.error) { if (CS.rpcMissing(r.error)) state.progressAbsent = true; state.progress = null; return; }
      state.progress = CS.H_progress(r.data, role());
    }).catch(function () { state.progress = null; }).then(function () { if (current === 'home' && state.layout) renderHome(); });
  }
  // weather-proxy refreshes its own cache. ONE request per loadHome, shared by the Home line and the Notices self-heal (a second caller gets the same promise).
  // When it answers, the Home reading and the Notices card are both redrawn from it. A refusal or a timeout leaves the reading as it was, and nothing retries.
  var H_wxP = null;
  function H_wxFetch() {
    if (H_wxP) return H_wxP;
    H_wxP = sb.auth.getSession().then(function (s) {
      var tok = s.data && s.data.session && s.data.session.access_token; if (!tok) return null;
      return net(CFG.url + '/functions/v1/weather-proxy', { headers: { Authorization: 'Bearer ' + tok, apikey: CFG.key }, cache: 'no-store' })
        .then(function (res) { return res.ok ? res.json() : null; }).then(function (j) {
          if (!(j && j.current && j.current.temp != null)) return null;
          if (state.payload) {
            var c = j.current;
            state.payload.weather = { source: j.source || null, fetched_at: j.fetched_at || new Date().toISOString(), current: { temp: c.temp, emoji: c.emoji, description: c.description, rain_prob: c.rain_prob, today_high: c.today_high, today_low: c.today_low, humidity: c.humidity, uv_label: c.uv_label,
              feels_like: c.feels_like, code: c.code != null ? c.code : j.code, wind_gust_kph: c.wind_gust_kph, uv_index: c.uv_index }, aqi: j.aqi,
              hourly: (Array.isArray(j.hourly) ? j.hourly : []).slice(0, 14).map(function (h) { return { time: h.time, rain_chance_pct: h.rain_chance_pct, temp: h.temp, code: h.code, mm: h.mm }; }) }; // s110: hours, feels-like, gusts, UV and air quality ride the same answer
            render();
          }
          return j;
        });
    }).catch(function () { return null; }).then(function (j) { if (j) A_loadNotices(); return j; });
    return H_wxP;
  }
  function refreshWeather() { if (CS.weatherStale(state.payload && state.payload.weather)) H_wxFetch(); }
  // Payment Request sub-line: how many cleans are ready. SPEC-37's RPC; silent while it is not deployed.
  function loadPayHint() {
    if (state.layout === 'admin' && LINKS.pay && /^(owner|admin|finance)$/.test(role() || '')) { // B1: how many pay requests wait for the owner (the primary button on Today)
      sb.rpc('staff_pay_admin_list_v1').then(function (r) { var d = r.data; if (r.error || !d || d.ok === false) { state.owed = null; return; } state.payReqs = (d.requests || []).filter(function (q) { return q.status === 'requested' || q.status === 'paying'; }); /* audit Dec 22: opened but not paid still waits */ state.payWait = state.payReqs.length; state.owed = CS.AD_owed(d); /* 3.8.0: Owed to staff on the House rows (unrequested; absent on an older server) */ if (current === 'home' && state.layout) renderHome(); }).catch(function () {});
      return;
    }
    if (state.layout !== 'staff' || !LINKS.pay) return; // 3.9.0: supplies asks for pay too (an older server refuses and the row stays away)
    sb.rpc('staff_pay_candidates_v1').then(function (r) {
      var d = r.data; if (r.error || !d || d.ok === false) return;
      var n = (d.sessions || []).length + (d.claims || []).length;
      state.payHint = n ? n + (n === 1 ? ' item ready to request' : ' items ready to request') : 'Nothing waiting to request'; state.payCands = d;
      var s = $('pay-sub'); if (s) s.textContent = state.payHint; S7_payPut();
    }).catch(function () {});
  }

  // Bookings to confirm (SPEC-44): owner/admin/finance only, refreshed when Home loads, no polling. Any error or a missing RPC hides the row (logged once).
  var bkWarned = false;
  function loadBookingsToConfirm() {
    if (state.layout !== 'admin' || !CS.canSeeBookingsToConfirm(state.access && state.access.role)) return;
    var fail = function (e) { state.bookings = null; state.bookingsDone = true; state.bookingsFailed = !CS.rpcMissing(e && e.code ? e : { message: String((e && e.message) || e || '') }); if (!bkWarned) { bkWarned = true; console.warn('bookings to confirm unavailable', e && e.message ? e.message : e); } };
    loadDiscounts();
    sb.rpc('staff_inquiry_payments_v1', { p_property_id: pid() }).then(function (r) {
      if (r.error) return fail(r.error);
      state.bookings = CS.bookingsToConfirmCount(r.data); state.bookingsFailed = false; state.bookingRows = CS.R6B_bookRows(r.data); // 3.10.0 (board R6MTodayAdmin): one row each in Needs you (who, dates, amount, receipt)
      state.bookingsOldest = (Array.isArray(r.data) ? r.data : []).map(function (q) { return String((q && (q.created_at || q.inserted_at || q.submitted_at)) || '').slice(0, 10); }).filter(function (d) { return /^\d{4}-\d{2}-\d{2}$/.test(d); }).sort()[0] || ''; // only a date is kept; the rows are not // the count only; the payment rows are never kept
    }).catch(fail).then(function () { state.bookingsDone = true; if (current === 'home' && state.layout) render('home'); });
  }

  function onReview(v) { var a = CS.PRV_sub(state.prRev); state.prRev = v; if (a !== CS.PRV_sub(v) && current === 'home' && state.layout) renderHome(); } // the monthly pricing review: one row in Needs you while it waits
  // Pricing part two: discounts that wait for the owner's or an admin's yes, one row in Needs you. Any error, or a server without them, shows nothing.
  function loadDiscounts() {
    if (!M_mgr()) return;
    Promise.resolve().then(function () { return sb.rpc('pricing_review_v1', { p_property_id: pid() }); }).then(function (r) { onReview(r && !r.error && r.data && r.data.ok ? r.data : null); }, function () { /* the row stays as it was */ });
    Promise.resolve().then(function () { return sb.rpc('booking_discounts_v1', { p_property_id: pid() }); }).then(function (r) { var l = r && !r.error && r.data && r.data.ok && Array.isArray(r.data.waiting) ? r.data.waiting : []; if (!l.length && !(state.discWait || []).length) return; state.discWait = l; if (current === 'home' && state.layout) renderHome(); }, function () { /* the row stays as it was */ });
  }
  function DC_row() {
    var l = M_mgr() && Array.isArray(state.discWait) ? state.discWait : [], pv = M_mgr() ? CS.PRV_sub(state.prRev) : '', pr = pv ? '<li class="B_row" data-bkey="prev"><a class="rowi" href="#pricing/review">' + B_tile('info', 'clip') + '<span class="mid"><span class="t">Monthly pricing review</span><span class="s num">' + esc(pv) + '</span></span><span class="chev">' + ICON('chev') + '</span></a></li>' : ''; if (!l.length) return pr;
    return '<li class="B_row" data-bkey="disc"><a class="rowi" href="#pricing/confirm">' + B_tile('info', 'cash') + '<span class="mid"><span class="t">' + esc(CS.plural(l.length, 'discount') + ' to confirm') + '</span><span class="s num">' + esc(l.slice(0, 2).map(function (d) { return d.label + ' ' + A_peso(d.amount); }).join(', ') + (l.length > 2 ? ', ' + (l.length - 2) + ' more' : '')) + '</span></span><span class="chev">' + ICON('chev') + '</span></a></li>' + pr;
  }

  // 3.11.4: tonight's price for the Price per night tile (get_rate_card_v1, the public card the booking site reads): a promotion that covers tonight, else the base price.
  function loadRateNow() {
    if (state.layout !== 'admin' || !M_mgr()) return;
    sb.rpc('get_rate_card_v1', { p_property_id: pid() }).then(function (r) {
      var n = r.error ? 0 : CS.HG_rate(r.data, CS.manilaToday()); if (n === (state.rateNow || 0)) return; state.rateNow = n || null; if (current === 'home' && state.layout) renderHome();
    }).catch(function () { /* the tile keeps its plain line */ });
  }

  // ---------------------------------------------------------------- router
  // A mounted module may hold a screen change back (canLeave(hash) === false): the address goes back, the module asks, and its Discard navigates again.
  function H_mayLeave(h) {
    var k = H_mod.mounted, g = k && window[H_MODULES[k].global], here = k + (H_mod.sub ? '/' + H_mod.sub : '');
    if (!g || typeof g.canLeave !== 'function' || h === here) return true;
    var ok = true; try { ok = g.canLeave('#' + h) !== false; } catch (e) { /* never block navigation */ }
    if (!ok) history.replaceState(null, '', '#' + here);
    return ok;
  }
  function route() {
    var h = (location.hash || '').replace(/^#/, ''), parts = h.split('/'), v = parts[0] || 'home';
    if (!state.layout) return;
    if (!H_mayLeave(h)) return; // 3.4.69: a module with unsaved typing asks before the screen changes
    if (v === 'notices') { history.replaceState(null, '', '#calendar/notices'); parts = ['calendar', 'notices']; v = 'calendar'; } // 3.2: the alerts open the Notices tab; #notices is its short name
    if (v === 'stock?low') { if (K_invMay('stock')) state.H_lowOnce = true; history.replaceState(null, '', '#stock'); parts = ['stock']; v = 'stock'; } // one-shot: this visit opens Items on Low, plain #stock keeps the restored view
    if (v === 'calendar' && /^\d{4}-\d{2}-\d{2}\?record=1$/.test(parts[1] || '')) { state.recGo = { checkin: parts[1].slice(0, 10) }; history.replaceState(null, '', '#calendar'); parts = ['calendar']; } // Telegram deep link (contract B4): the date stays in memory, the address goes back to #calendar
    // 3.10.0 (set B): old addresses land on the new homes. Manage's tabs: Today -> Today, Inquiries and Bookings -> Bookings, Money -> Transactions to review, Ops -> Ops in Money, KPIs -> KPIs.
    if (v === 'manage' && parts[1] !== 'kpis') { var mt = parts[1] || ''; history.replaceState(null, '', mt === 'today' ? '#home' : mt === 'inquiries' ? '#bookings/inquiries' : mt === 'bookings' ? '#bookings/all' : mt === 'money' ? '#money/review' : mt === 'ops' ? '#money/ops' : '#money'); route(); return; }
    if (v === 'door' && parts[1] === 'dashboard' && parts[2] === 'pricing' && H_MODULES.pricing.roles.indexOf(role()) >= 0) { history.replaceState(null, '', parts[3] === 'advisor' ? '#pricing/advisor' : '#pricing'); route(); return; } // 3.11.6: the dashboard's two pricing pages are the app's Pricing tab now
    if (v === 'money' && (parts[1] === 'review' || parts[1] === 'ops')) { v = parts[1] === 'review' ? 'mreview' : 'mops'; parts = [v]; } // the address stays #money/review or #money/ops
    if (v === 'templates' && !parts[1] && canReply() && state.layout !== 'staff') { history.replaceState(null, '', '#reply/templates'); parts = ['reply', 'templates']; v = 'reply'; } // 3.10.0 (board R6MCassy): Templates is a part of the Cassy page
    if (v === 'reply' && parts[1] === 'templates') { v = 'templates'; parts = ['templates']; RP_tpl = true; } else if (v === 'templates') RP_tpl = false; // the Cassy page's Templates part is the Templates module under the Cassy segment
    if (v === 'bookings' && !M_mgr() && CS.canSeeBookingsToConfirm(role())) { var bkl = A_hubLink('bookings/inquiries'); if (bkl && !bkl.external) { history.replaceState(null, '', bkl.href); route(); return; } } // finance keeps the dashboard's pending bookings
    if (VIEWS.indexOf(v) < 0 || v === 'signin') v = 'home';
    var lv = CS.suppliesView(role(), v, parts[1]); if (lv !== v) { v = lv; parts = ['home']; history.replaceState(null, '', '#home'); } // s126: supplies has Today and Inventory only; the server stays the real gate
    if (v === 'door' && !(doorDef(parts[1]) && CS.doorFramed(parts[1], state.layout, trustOn) && CS.doorAllowed(parts[1], state.access && state.access.role))) v = 'home'; // role decides; the server stays the real gate
    if (v === 'payrates' && !CS.canEditRates(state.access && state.access.role)) v = 'home';
    if (v === 'reply' && !canReply()) v = 'home';
    if (v === 'hub' && state.layout !== 'admin') v = 'home';
    if (v !== 'stay' || parts[1] !== encodeURIComponent(R5.stayUid || '')) R5_swEnd(false); // 3.11.0: opened again, the people switched off are in their own list
    if (v === 'stay') { if (!R5_mayEdit() || !parts[1]) { v = 'home'; history.replaceState(null, '', '#home'); } else { if (current !== 'stay') R5.back = current === 'calendar' ? '#calendar' : current === 'home' ? '#home' : '#' + current; var su = ''; try { su = decodeURIComponent(parts[1]); } catch (e) { su = ''; } if (su !== R5.stayUid) { R5.menu = null; R5.msg = ''; } R5.stayUid = su; } } // 3.9.0: Who is staying (owner, admin, cleaner)
    if (v === 'reports') { if (!R5_mayReports()) { v = 'home'; history.replaceState(null, '', '#home'); } else { if (current !== 'reports') R5.back = current === 'home' ? '#home' : '#more'; var rs = ''; try { rs = decodeURIComponent(parts[1] || ''); } catch (e) { rs = ''; } R5.repSub = rs; } } // 3.9.0: Reports (owner, admin, finance)
    if (v === 'payex') { if (!PX_may()) { v = 'home'; history.replaceState(null, '', '#home'); } else { if (current !== 'payex') PX.back = current === 'more' ? '#more' : '#home'; PX.sub = parts.slice(1).join('/'); } } // 3.9.3: Pay and expenses (owner, admin, finance)
    if (H_MODULES[v]) { if (H_MODULES[v].roles && H_MODULES[v].roles.indexOf(role()) < 0) v = 'home'; else H_sub = parts.slice(1).join('/'); } // the role is checked before anything is loaded
    if (v === 'calendar' && parts[1] === 'stays') { history.replaceState(null, '', '#calendar'); parts = ['calendar']; } // s82: Month and Stays are one screen
    if (v === 'calendar' && /^\d{4}-\d{2}-\d{2}$/.test(parts[1] || '')) { var dd = parts[1], dp = dd.split('-'); if (!state.payload) state.monthWant = dd; else if (CS.H_monthOk(+dp[0], +dp[1], state.payload.today)) state.month = { y: +dp[0], m: +dp[1] }; state.dayAfter = dd; history.replaceState(null, '', '#calendar'); parts = ['calendar']; } // 3.4.65: #calendar/<date> opens that day's sheet (Stays rows on the guest card; Back from a guest name in Payments)
    if (v !== 'calendar' || CS.A_calTab(parts[1]) !== state.calTab) state.fbOpen = false; // the posts load only on a tap in the current visit to the Notices tab
    if (v !== 'calendar') state.monthWant = null; // a day link left before the first load does not move the calendar later
    if (v === 'calendar') { var tab0 = CS.A_calTab(parts[1]); if (tab0 !== state.calTab) closeSheet(); state.calTab = tab0; }
    if (v === 'door' && DEMO) { toast('Demo: ' + doorDef(parts[1]).title + ' opens in the live app'); history.replaceState(null, '', '#home'); v = 'home'; } // a door would load a real app in the frame
    var sk = [v].concat(parts.slice(1)).join('/'), back = H_scrollKey !== sk ? H_scrollMem[sk] : null; // feel: each screen keeps its place; leaving one notes where it was
    if (H_scrollKey && H_scrollKey !== sk) H_scrollMem[H_scrollKey] = H_scrollNow(); H_scrollKey = sk;
    if (v === 'door') { doorKey = parts[1]; doorRoute = doorKey === 'dashboard' && CS.A_hubRouteOk(parts.slice(2).join('/')) ? parts.slice(2).join('/') : ''; doorAnchor = doorKey === 'manual' && /^[\w.-]{1,80}$/.test(parts[2] || '') ? parts[2] : ''; doorStay = doorKey === 'checklist' && /^\d{4}-\d{2}-\d{2}$/.test(parts[2] || '') ? parts[2] : ''; render('door'); window.scrollTo(0, 0); return; }
    if (v !== current) { MO.reset(v + ':'); US_S.entered = false; } // a new visit to this screen: its entrances may play once more (3.8.0: the admin Today's rise-in too)
    leaveDoor(); render(v); H_recGo();
    if (v === 'home' && state.expensesLate) { state.expensesLate = false; A_loadExpenses(); } // D-479: the Today card read that was skipped while Expenses was open
    if (v === 'calendar' && state.dayAfter) { var d1 = state.dayAfter; state.dayAfter = null; openSheet('day', d1); }
    var t = parts[1] && !H_MODULES[v] && $(parts[1]); if (t) t.scrollIntoView({ block: 'start' }); else window.scrollTo(0, 0);
    if (!t && back > 0 && H_TABKEYS.indexOf(v) >= 0) H_scrollBack(sk, back);
  }
  // Feel: scroll memory for the tabs. The place is put back once the screen is tall enough for it (data drawn later counts); a scroll by the person in the meantime wins.
  var H_TABKEYS = ['home', 'calendar', 'tasks', 'stock', 'kpis', 'more'], H_scrollMem = {}, H_scrollKey = '';
  // 3.8.3 (owner, 19 Dec): the hero Refresh button left Today; a pull down at the top of Today reads the same data it read (A_refresh). Touch only, no library; the page keeps scrolling normally (passive listeners).
  function A_refresh() { state.owedFor = null; if (current === 'home' && !state.loading) E_say = true; var p = loadHome(); loadTasks(); if (current === 'payrates') loadRates(); return Promise.resolve(p); }
  var PTR = { y: 0, x: 0, d: 0, on: false, busy: false, el: null, t: null }, PTR_AT = 64;
  function PTR_el() {
    if (PTR.el) return PTR.el; var d = document.createElement('div'); d.className = 'PTR'; d.setAttribute('role', 'status'); d.setAttribute('aria-live', 'polite'); d.hidden = true;
    var sp = document.createElement('span'), t = document.createElement('span'); sp.className = 'PTR_sp'; sp.setAttribute('aria-hidden', 'true'); t.className = 'PTR_t'; d.appendChild(sp); d.appendChild(t); PTR.t = t; if (document.body && document.body.appendChild) document.body.appendChild(d); return (PTR.el = d);
  }
  function PTR_show(d, text) { var el = PTR_el(); el.hidden = false; el.setAttribute('data-ready', d >= PTR_AT ? '1' : ''); el.style.transform = 'translate(-50%,' + Math.round(Math.min(d, PTR_AT * 1.5) * 0.6 - 44) + 'px)'; PTR.t.textContent = text; }
  function PTR_hide() { if (PTR.el) { PTR.el.hidden = true; PTR.el.removeAttribute('data-busy'); PTR.el.style.transform = ''; } }
  // an open overlay (ID photo, tour, calendar day sheet, install sheet, any dialog) owns the touch: a pull inside it must not reload Today behind it
  function PTR_ovl() { return !!document.querySelector('dialog[open], #H_idfull.on, #cal-sheet.on, #WN_ov:not([hidden]), #pc-sheet:not([hidden]), #a2hs.on'); }
  function PTR_ok() { return current === 'home' && !!state.layout && !state.sheet && !PTR.busy && !PTR_ovl() && H_scrollNow() === 0; }
  document.addEventListener('touchstart', function (e) { var t = e.touches && e.touches[0]; PTR.on = !!t && e.touches.length === 1 && PTR_ok(); if (PTR.on) { PTR.y = t.clientY; PTR.x = t.clientX; PTR.d = 0; } }, { passive: true });
  document.addEventListener('touchmove', function (e) {
    if (!PTR.on) return; var t = e.touches && e.touches[0]; if (!t) return;
    var d = t.clientY - PTR.y; if (d <= 0 || Math.abs(t.clientX - PTR.x) > d || H_scrollNow() > 0) { if (PTR.d) PTR_hide(); PTR.d = 0; if (d <= 0) PTR.on = false; return; } // upward, sideways or already scrolling: a normal scroll
    PTR.d = d; if (d > 12) PTR_show(d, d >= PTR_AT ? 'Release to refresh' : 'Pull to refresh');
  }, { passive: true });
  function PTR_end() {
    if (!PTR.on) return; PTR.on = false; var go = PTR.d >= PTR_AT; PTR.d = 0;
    if (!go) { PTR_hide(); return; }
    PTR.busy = true; PTR_show(PTR_AT, 'Refreshing\u2026'); PTR.el.setAttribute('data-busy', '1');
    var done = function () { PTR.busy = false; PTR_hide(); }; A_refresh().then(done, done);
  }
  document.addEventListener('touchend', PTR_end, { passive: true }); document.addEventListener('touchcancel', function () { if (PTR.on) { PTR.on = false; PTR.d = 0; PTR_hide(); } }, { passive: true });
  function H_scrollNow() { return Math.max(0, Math.round(window.scrollY || window.pageYOffset || 0)); }
  function H_scrollRoom() { var de = document.documentElement; return de ? Math.max(0, (de.scrollHeight || 0) - (window.innerHeight || 0)) : 0; }
  function H_scrollBack(key, y) {
    var n = 0;
    (function go() {
      if (H_scrollKey !== key || H_scrollNow() > 1) return; // left the screen, or the person scrolled first
      var room = H_scrollRoom(); if (room >= y || n >= 25) { window.scrollTo(0, Math.min(y, room)); return; }
      n++; setTimeout(go, 120); // about 3 s for the reads to land
    })();
  }
  // Feel: a tap on the tab already open reads its data again (the same reads as Try again and the return after a minute) and goes back to the top.
  function H_tabTop() {
    delete H_scrollMem[H_scrollKey];
    if (state.layout) { if (current === 'home' && !state.loading) E_say = true; loadHome(); loadTasks(); H_tabRemount(); }
    try { window.scrollTo({ top: 0, behavior: E_reduced() ? 'auto' : 'smooth' }); } catch (e) { window.scrollTo(0, 0); }
  }
  // A module tab (Key figures, the supplies Inventory) is drawn again and reads again; one still loading is left to finish, and one holding a change back (canLeave false) keeps it.
  function H_tabRemount() {
    var k = H_mod.mounted; if (!k || k !== current || !H_MODULES[k]) return false;
    var g = window[H_MODULES[k].global], here = '#' + k + (H_mod.sub ? '/' + H_mod.sub : '');
    try { if (g && typeof g.canLeave === 'function' && g.canLeave(here) === false) return false; } catch (e) { return false; }
    state.H_againOnce = true; H_unmount(); renderModule(k); return true;
  }
  function H_tabTap(ev) {
    var a = ev && ev.target && ev.target.closest && ev.target.closest('a.tab'); if (!a || ev.button || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || a.getAttribute('aria-current') !== 'page') return;
    var href = a.getAttribute('href') || '', key = href.replace(/^#/, ''); delete H_scrollMem[key];
    if ((location.hash || '#home') !== href) return; // on a sub-page of this tab: the link itself goes back to the tab, at the top
    if (ev.preventDefault) ev.preventDefault(); H_tabTop();
  }
  var current = 'home', doorKey = '', doorRoute = '', doorAnchor = '', doorStay = '';
  function render(v) {
    if (v === 'more' && /^(home|calendar|tasks|kpis)$/.test(current)) state.adMore = null; // 3.8.1: More opens with every group closed when reached from a tab; Back from a row keeps the group that was open
    v = v || current; current = v; A_earlyIn();
    if (H_mod.mounted && H_mod.mounted !== v) H_unmount();
    setView(v);
    if (v === 'door') { renderDoor(); return; }
    renderTabs(v === 'hub' || v === 'search' || v === 'reports' || v === 'help' ? 'more' : v === 'weather' ? 'calendar' : v === 'stock' && CS.isSupplies(role()) ? 'stock' : v === 'stock' || v === 'manage' || v === 'guests' || v === 'inbox' || v === 'limited' || v === 'templates' || v === 'supply' || v === 'bills' || v === 'expenses' || v === 'money' || v === 'messages' || v === 'payex' ? '' : v); // B1: a sub-page marks no tab, never Today
    if (v !== 'home' && RCS) { RCS.edit = false; RCS.sel = {}; } // 3.8.6: no stale ticks after leaving Today
    if (H_MODULES[v]) renderModule(v); else if (v === 'search') renderSearch(); else if (v === 'help') renderHelp(); else if (v === 'hub') renderHub(); else if (v === 'home') renderHome(); else if (v === 'calendar') renderCalendar(); else if (v === 'tasks') renderTasks(); else if (v === 'payrates') { renderPayRates(); if (!state.rates) loadRates(); } else if (v === 'reply') { rpLoadWifi(); renderReply(); } else if (v === 'more') renderMore(); else if (v === 'stay') renderStay(); else if (v === 'reports') renderReports(); else if (v === 'payex') renderPayex();
    var typing = document.activeElement && /^(df-(label|kind)|t-(title|due|who|note)|n-(type|title|date|start|hours|detail))$/.test(document.activeElement.id || '');
    if (state.sheet) { if (v !== state.sheet.view) closeSheet(); else if (!typing) drawSheet(); }
  }
  // A door opens in the frame once per visit; coming back to the same door (a re-render) keeps the page where it is.
  function renderDoor() {
    var d = doorDef(doorKey), f = $('door-frame'); if (!d) return;
    var ttl = doorKey === 'checklist' ? H_doorTitle(d.title) : d.title;
    $('door-title').textContent = ttl; f.title = d.title;
    $('door-back').innerHTML = ICON('back', 's24') + 'Back'; $('door-done').hidden = doorKey !== 'checklist'; $('door-done').innerHTML = ICON('check', 's16') + 'Done';
    var tag = doorKey + '/' + doorRoute + '/' + doorAnchor + '/' + doorStay;
    if (f.getAttribute('data-door') !== tag) { GV_drop(); f.setAttribute('data-door', tag); if (doorKey === 'welcome') { setFrame(f, 'about:blank'); GV_open(f, d.url); return; } setFrame(f, doorRoute ? CS.A_hubDoorUrl(d.url, doorRoute) : doorAnchor ? d.url.replace(/#.*$/, '') + '#' + doorAnchor : doorStay ? CS.withStay(d.url, doorStay) : d.url); }
  }
  // MF1: the checklist's bar says which turnover it is ("Cleaning · Ana out 12:00 noon · Ben in 2:00 pm"); Done goes home, the clean-done card waits there.
  function H_doorTitle(fallback) {
    if (!state.payload) return fallback;
    var T = A_houseT(), ds = dayStatusOf(state.payload.today), parts = [];
    if (ds.out) parts.push((ds.out.guest_name || 'Guest') + ' out ' + T.outLabel); if (ds.arrive) parts.push((ds.stay.guest_name || 'Guest') + ' in ' + T.inLabel);
    return parts.length ? 'Cleaning · ' + parts.join(' · ') : fallback;
  }
  function leaveDoor() { var f = $('door-frame'); if (f && f.getAttribute('data-door')) { GV_drop(); f.removeAttribute('data-door'); setFrame(f, 'about:blank'); if (state.layout) { loadHome(); loadTasks(); } } } // what was done inside the door may have changed the pill
  // location.replace on the frame's window: opening or closing a door adds no history entry (so Back is one press, not two).
  function setFrame(f, url) { try { f.contentWindow.location.replace(url); } catch (e) { f.src = url; } }
  function enter() {
    H_histGen++; H_calReset(); H_alReset(); H_resetModules(); state.recGo = null; // a new sign-in starts every module empty, whoever was here before
    CS.rememberRole(store('sessionStorage'), state.access.role); // per tab, so the pay and guest pages opened from here draw the same tab bar
    state.layout = CS.layoutForRole(state.access.role);
    state.name = CS.deriveDisplayName(state.user, state.access);
    if (!/^#(home|calendar|tasks|payrates|reply|ask|more|hub|weather|stock|staffqr|pricing|manage|guests|inbox|limited|templates|notices|search|unlock|kpis|supply|bills|expenses|money|messages|system|analytics|stay|reports|payex|help|bookings)/.test(location.hash) && !/^#doorcode\//.test(location.hash) && location.hash !== '#unit') history.replaceState(null, '', '#home'); // a deep link to Door code history opens it (route() still sends any other role home)
    var fc = CS.FC_read(FC_store(), FC_meta(), Date.now(), CS.manilaToday(new Date())); H_cacheBadge = fc && fc.badge; if (fc && fc.home && !state.payload) { try { CS.assertNoMoney(fc.home, { allowContact: CS.canSeeGuestContact(state.access.role) }); state.payload = fc.home; } catch (e) { FC_drop(); } } // feel: last seen first, then the reads
    route(); loadHome(); loadTasks(); maybeIosHint(); H_tourMaybe(); H_alAuto(); PC_auto(); U_probe();
  }
  function boot() {
    sb.auth.getSession().then(function (s) {
      var sess = s.data && s.data.session;
      if (!sess) { FC_drop(); return showSignin(''); }
      state.user = sess.user;
      return loadAccess().then(function (access) {
        var v = CS.accessVerdict(access);
        if (!v.ok) return signOutTo(v.message);
        state.access = access; enter();
      });
    }).catch(function () { showSignin('No connection. Check your signal and open the app again.'); });
  }

  // ---------------------------------------------------------------- events
  // ---- sign-in screen (D-303.2, D-303.3): name dropdown from staff_signin_list_v1, then a PIN keypad or a password field ----
  var si = { list: [], entry: null, pin: '', busy: false, typed: false, loaded: false };
  var PAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'back'];
  $('si-pad').innerHTML = PAD.map(function (k) {
    if (!k) return '<span class="gap" aria-hidden="true"></span>';
    return k === 'back' ? '<button type="button" class="fn" data-key="back" aria-label="Delete the last digit">' + ICON('backspace', 's24') + '</button>'
      : '<button type="button" data-key="' + k + '">' + k + '</button>';
  }).join('');
  $('si-lock').innerHTML = ICON('lock').replace('class="i"', 'class="i" style="color:var(--fg-3)"');
  function drawDots(bad) {
    var d = $('si-dots'); d.setAttribute('aria-label', 'PIN, ' + si.pin.length + ' of 4 digits');
    Array.prototype.forEach.call(d.children, function (dot, i) { dot.className = i < si.pin.length ? 'on' : ''; });
    d.classList.remove('bad'); if (bad && si.entry && si.entry.kind === 'pin') { void d.offsetWidth; d.classList.add('bad'); }
  }
  function setEntry(entry) {
    si.entry = entry; si.pin = ''; $('si-pass').value = '';
    var pin = !!entry && entry.kind === 'pin', pw = !!entry && entry.kind === 'password';
    $('si-pinbox').hidden = !pin; $('si-passbox').hidden = !pw; $('si-go').hidden = !pw; $('si-topin').hidden = !(pw && entry.wasPin);
    $('si-pinlbl').textContent = entry && entry.label && !si.typed ? 'PIN for ' + entry.label : 'Your PIN';
    var e = $('si-err'); e.hidden = true; drawDots();
    if (pw && !si.typed) $('si-pass').focus();
  }
  function fillPicker() {
    var sel = $('si-who');
    $('si-pick').hidden = si.typed; $('si-typedbox').hidden = !si.typed;
    if (si.typed) { setEntry(CS.typedEntry($('si-typed').value)); return; }
    sel.innerHTML = '<option value="">Choose your name</option>' + si.list.map(function (r) { return '<option value="' + esc(r.handle) + '">' + esc(r.label) + '</option>'; }).join('');
    sel.disabled = false;
    var last = CS.recalledName(store('localStorage'), si.list);
    if (last) { sel.value = last; setEntry(si.list.filter(function (r) { return r.handle === last; })[0]); } else setEntry(null);
  }
  // 3.4.2: ?team=staff|admin install links. Staff sees only team 'staff' names; admin (and no link at all) sees everyone.
  var team = CS.resolveTeam(location.search, store('localStorage'));
  function loadSigninList() {
    return sb.rpc('staff_signin_list_v2').then(function (r) {
      if (r.error && CS.rpcMissing(r.error)) {
        // v2 not live yet: v1 rows carry no team, so signinList tags them admin. The admin link lists everyone; the staff link gets an
        // empty list and falls to the typed name, so it never shows an owner or admin name (a PIN admin like the on-ground admin looks like staff in v1).
        return sb.rpc('staff_signin_list_v1');
      }
      return r;
    }).then(function (r) {
      if (r.error) throw r.error;
      var list = CS.signinForTeam(CS.signinList(r.data), team); if (!list.length) throw new Error('empty');
      si.list = list; si.typed = false;
    }).catch(function () { si.list = []; si.typed = true; si.loaded = false; }).then(fillPicker);
  }
  function submitSignin() {
    if (si.busy) return;
    var entry = si.entry, cred = CS.signinCredentials(entry, entry && entry.kind === 'pin' ? si.pin : $('si-pass').value);
    if (!cred) { showSignin(!entry ? 'Choose your name first.' : entry.kind === 'pin' ? 'Enter your 4-digit PIN.' : 'Type your password.'); return; }
    si.busy = true; $('si-go').disabled = true; trustOn = $('si-trust').checked;
    var bad = entry.kind === 'pin' ? 'That name or PIN is not right.' : 'That name or password is not right.';
    sb.auth.signInWithPassword(cred).then(function (r) {
      if (r.error) { var offline = /fetch|network/i.test(r.error.message || '') || r.error.status === 0; if (!offline) E_vibe('error'); showSignin(offline ? 'No connection.' : bad); return; }
      CS.rememberName(store('localStorage'), entry.handle);
      state.user = r.data.user;
      return loadAccess().then(function (access) {
        var v = CS.accessVerdict(access);
        if (!v.ok) return signOutTo(v.message);
        state.access = access; enter();
      });
    }).catch(function () { showSignin('No connection.'); }).then(function () { si.busy = false; $('si-go').disabled = false; });
  }
  $('si-who').addEventListener('change', function () {
    var h = this.value; setEntry(si.list.filter(function (r) { return r.handle === h; })[0] || null);
  });
  // Use a password instead / Use PIN: same name, other kind, this attempt only (a PIN entry may hold a mailbox password).
  $('si-topw').addEventListener('click', function () { if (si.entry && !si.busy) { setEntry(CS.signinAsKind(si.entry, 'password')); $('si-pass').focus(); } });
  $('si-topin').addEventListener('click', function () { if (si.entry && !si.busy) setEntry(CS.signinAsKind(si.entry, 'pin')); });
  $('si-typed').addEventListener('input', function () { setEntry(CS.typedEntry(this.value)); });
  $('si-pad').addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-key]'); if (!b || si.busy) return;
    si.pin = CS.keypadPress(si.pin, b.getAttribute('data-key')); drawDots();
    if (si.pin.length === 4) submitSignin();
  });
  document.addEventListener('keydown', function (ev) { // a hardware keyboard works the pad too
    if (!$('v-signin').classList.contains('on') || $('si-pinbox').hidden || si.busy || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (/^\d$/.test(ev.key) || ev.key === 'Backspace') {
      if (ev.target && ev.target.tagName === 'INPUT') return;
      si.pin = CS.keypadPress(si.pin, ev.key === 'Backspace' ? 'back' : ev.key); drawDots(); if (si.pin.length === 4) submitSignin();
    }
  });
  $('signin-form').addEventListener('submit', function (ev) { ev.preventDefault(); submitSignin(); });
  $('tabbar').addEventListener('click', H_tabTap);
  $('door-back').addEventListener('click', function () { location.replace(location.pathname + location.search + '#home'); });
  $('door-done').addEventListener('click', function () { location.replace(location.pathname + location.search + '#home'); });
  // MF1: the checklist (same origin) posts cs-clean-done after a successful submit. The door closes and Home shows the clean-done card.
  window.addEventListener('message', function (ev) {
    var d = ev && ev.data; if (!d || typeof d !== 'object' || d.type !== 'cs-clean-done' || ev.origin !== location.origin || state.layout !== 'staff' || current !== 'door' || doorKey !== 'checklist') return;
    var fr = $('door-frame'); if (!fr || !fr.contentWindow || ev.source !== fr.contentWindow) return; // only the open checklist frame may say it
    var n = function (x) { x = Math.floor(+x); return x >= 0 && x < 1000 ? x : 0; };
    state.cleanDone = { id: /^[\w-]{1,64}$/.test(String(d.session_id)) ? String(d.session_id) : '', startedAt: String(d.started_at || ''), finishedAt: String(d.finished_at || ''), issues: n(d.issues), photos: n(d.photos), at: Date.now() };
    location.hash = '#home'; route();
  });
  // The rain row can also be opened without a click (find in page, assistive tech): keep the remembered state in step with details.open.
  // s114 (owner): a card opened by hand closes itself after 5 minutes. The Guest tiers card is always closed until tapped; the Weather card is
  // open by default only when rain is near or a weather warning is up (data-def="1"), and after the auto-close it goes back to that rule.
  var AUTO_CLOSE_MS = 5 * 60 * 1000, autoClose = {};
  function A_autoClose(key, d, after) {
    if (!d.open) { clearTimeout(autoClose[key]); autoClose[key] = 0; return; }
    if (autoClose[key]) return; // a redraw of an open card keeps the first deadline
    autoClose[key] = setTimeout(function () { autoClose[key] = 0; after(); var el = document.getElementById(d.id) || d; if (el && el.open) el.open = false; }, AUTO_CLOSE_MS);
  }
  document.addEventListener('toggle', function (ev) { var d = ev.target; if (d && d.classList && d.classList.contains('T_tiers')) { state.tiersOpen = !!d.open; A_autoClose('tiers', d, function () { state.tiersOpen = undefined; }); } }, true);
  document.addEventListener('toggle', function (ev) { // 3.4.73: the Next card's rows and the House rows remember the person's choice across redraws; the rule's own default is not a choice
    var d = ev.target; if (!(d && d.classList && (d.classList.contains('TC_dis') || d.classList.contains('AD_det')))) return;
    var k = d.getAttribute('data-tc'), def = d.getAttribute('data-def') === '1'; if (!k) return;
    if (!state.tcOpen) state.tcOpen = {};
    if (state.tcOpen[k] === undefined && !!d.open === def) return; state.tcOpen[k] = !!d.open; TC_lsSet(k, !!d.open);
  }, true);
  document.addEventListener('toggle', function (ev) { var d = ev.target; if (d && d.classList && d.classList.contains('S7_pay')) state.s7PayOpen = !!d.open; if (d && d.classList && d.classList.contains('S7_usual')) state.s7UsualOpen = !!d.open; }, true); // 3.8.1; 3.9.0 the pay card
  document.addEventListener('click', function (ev) { // the person's tap only: a redraw of an open card fires toggle too
    var sm = ev.target && ev.target.closest && ev.target.closest('summary'), d = sm && sm.parentNode; if (d && d.classList && d.classList.contains('S7_ready')) state.s7ReadyOpen = !d.open;
  });
  document.addEventListener('click', function (ev) { // 3.8.6: save the open state on the tap itself; the async toggle event comes after a redraw can already have replaced the folds
    var sm = ev.target && ev.target.closest && ev.target.closest('summary.AD_msum, summary.AD_ssum'); if (!sm || !sm.parentNode || !sm.parentNode.classList) return;
    var d = sm.parentNode, o = state.adMore || (state.adMore = { main: '', sub: {} }), will = !d.open;
    if (d.classList.contains('AD_g')) { var g = d.getAttribute('data-g'); if (will) o.main = g; else if (o.main === g) o.main = ''; }
    else o.sub[d.getAttribute('data-sub')] = will;
  }, true);
  document.addEventListener('toggle', function (ev) { // 3.8.1: the admin More folds stay as the person left them across redraws; one group open at a time
    var d = ev.target; if (!d || !d.classList) return; var o = state.adMore || (state.adMore = { main: '', sub: {} });
    if (d.classList.contains('AD_g')) {
      var g = d.getAttribute('data-g');
      if (d.open) { o.main = g; if (document.querySelectorAll) Array.prototype.forEach.call(document.querySelectorAll('details.AD_g[open]'), function (x) { if (x !== d) x.open = false; }); } else if (o.main === g) o.main = '';
    } else if (d.classList.contains('AD_sub')) o.sub[d.getAttribute('data-sub')] = !!d.open;
  }, true);
  document.addEventListener('toggle', function (ev) { var d = ev.target; if (d && d.classList && d.classList.contains('NY_card')) state.nyOpen = !!d.open; else if (d && d.classList && d.classList.contains('AD_msgs')) state.adMsgsOpen = !!d.open; }, true); // 3.8.0: Needs you and Coming up stay as the person left them across redraws
  document.addEventListener('toggle', function (ev) { var d = ev.target; if (d && d.classList && d.classList.contains('RC_fold')) { if (!state.rcOpen) state.rcOpen = {}; state.rcOpen[d.getAttribute('data-rc')] = !!d.open; } }, true); // the standard set stays as the person left it
  document.addEventListener('toggle', function (ev) {
    var d = ev.target; if (!(d && d.classList && d.classList.contains('W_card'))) return;
    var def = d.getAttribute('data-def') === '1';
    if (!(state.wxOpen === undefined && !!d.open === def)) state.wxOpen = !!d.open;
    if (def) { clearTimeout(autoClose.wx); autoClose.wx = 0; return; } // rain near or a warning up: it stays as the person left it
    if (d.classList.contains('W_rain') || (d.querySelector && d.querySelector('.HZ_list'))) { clearTimeout(autoClose.wx); autoClose.wx = 0; return; } // 3.4.73: the card is drawn shut (data-def 0) even then, so the rule reads the card: rain near or a warning list inside means no auto-close
    A_autoClose('wx', d, function () { state.wxOpen = undefined; });
  }, true); // s105: the Weather card stays open or shut across redraws; open by default only when rain is soon (the draw itself is not a choice)
  document.addEventListener('click', function (ev) {
    var gl = ev.target.closest && ev.target.closest('a.RP_idname'); if (gl && !ev.button && !ev.metaKey && !ev.ctrlKey && !ev.shiftKey && !ev.altKey && !ev.defaultPrevented && /(^|\s)RP_idname(\s|$)/.test(gl.getAttribute('class') || '') && state.sheet && state.sheet.kind === 'day' && /^\d{4}-\d{2}-\d{2}$/.test(state.sheet.key || '')) history.replaceState(null, '', '#calendar/' + state.sheet.key); // 3.4.65: this history entry becomes the day, so Back from the guest card reopens the day sheet
    var t = ev.target.closest('[data-act],[data-theme],[data-day],[data-warn],[data-tfilter]'); if (!t) return;
    var a = t.getAttribute('data-act');
    if (t.hasAttribute('data-F-close') && state.sheet && !state.sheet.confirm && E_dirty()) { state.sheet.confirm = true; drawSheet(); var kb = $('F_keep'); if (kb && kb.focus) kb.focus(); } // Close on a sheet with typing in it asks once
    else if (a === 'discard-keep') { if (state.sheet) { state.sheet.confirm = false; drawSheet(); var hh = $('cs-h'); if (hh && hh.focus) hh.focus(); } }
    else if (a === 'refresh') A_refresh();
    else if (a && /^r5-(menu|menu-x|rename|phone|lead|age|save|add|sw)$/.test(a)) R5_act(a, t); // 3.9.0 Who is staying
    else if (a === 'r5-hlog') { var hs = t.getAttribute('data-task'); if (hs) R5_handoffLog(hs, RC_readyShort(hs)); }
    else if (a === 'r5-rkind') { R5.repKind = CS.isSupplies(t.getAttribute('data-k')) ? 'supplies' : 'cleaning'; renderReports(); }
    else if (a === 'r5-rload') R5_loadReports(R5.repKind, true);
    else if (a === 'r6-name') R6_saveName(t.getAttribute('data-uid')); // 3.9.3: Save on the name row in Needs you
    else if (a === 'px-tab') { PX.tab = /^(waiting|paid|all)$/.test(t.getAttribute('data-k') || '') ? t.getAttribute('data-k') : 'all'; renderPayex(); }
    else if (a === 'px-month') PX_month(+t.getAttribute('data-d') || 0);
    else if (a === 'px-retry') { PX.off = {}; PX_load(true); renderPayex(); }
    else if (a === 'px-pic') { var pu = PX.url[t.getAttribute('data-path')]; if (pu && pu.url) Z_open(pu.url, { alt: 'Payment picture' }); }
    else if (a === 'r5-repload') R5_loadReport(t.getAttribute('data-id'), true);
    else if (a === 'r5-review') R5_review(t.getAttribute('data-id'));
    else if (a === 'r5-pic') { var ph = R5.furl['c:' + t.getAttribute('data-path')]; if (ph && ph.url) H_idFull(ph.url); }
    else if (a === 'msg-retry') M_load(true);
    else if (a === 'attn-open') openSheet('attn', 'attn-open');
    else if (a === 'nfilter' || a === 'tfilter') openSheet(a, a); // 3.11.0: the shared Filter sheet
    else if (/^lf-/.test(a || '')) LC_fAct(a, t);
    else if (a === 'checks-open') { if (state.sheet) closeSheet(); openSheet('checks', 'checks-open'); }
    else if (a === 'gname-open') { state.gnSeen = true; if (state.sheet) closeSheet(); openSheet('gname', 'gname-open'); GN_load(); }
    else if (a === 'gn-approve') GN_act('approve', t.getAttribute('data-id'), t.getAttribute('data-ev'));
    else if (a === 'gn-block') GN_act('block', t.getAttribute('data-id'), null);
    else if (a === 'gn-pick') { var gs = state.sheet; if (gs && gs.kind === 'gname') { if (gs.busy || gs.rest) return; (gs.pick = gs.pick || {})[t.getAttribute('data-id')] = true; GN_rest(gs); drawSheet(); } }
    else if (a === 'gn-pass') GN_act('pass', t.getAttribute('data-id'), null);
    else if (a === 'gn-earlier') { var ge = state.sheet; if (ge && ge.kind === 'gname') { if (ge.busy || ge.rest) return; ge.earlier = !ge.earlier; GN_rest(ge); drawSheet(); } }
    else if (a === 'gn-more') { var gm = state.sheet; if (gm && gm.kind === 'gname') { if (gm.busy || gm.rest) return; (gm.more = gm.more || {})[t.getAttribute('data-id')] = true; GN_rest(gm); drawSheet(); } }
    else if (a === 'sphones-open') { state.gnSeen = true; if (state.sheet) closeSheet(); openSheet('sphones', 'sphones-open'); GN_load(); }
    else if (a === 'sp-approve') SP_act('approve', t.getAttribute('data-id'));
    else if (a === 'sp-remove') SP_act('remove', t.getAttribute('data-id'));
    else if (a === 'gn-undo') GN_undo(t.getAttribute('data-task'));
    else if (a === 'check-ack') V_ack([t.getAttribute('data-key')]);
    else if (a === 'checks-all-ask') { if (state.sheet) { state.sheet.askAll = true; state.sheet.askKeys = V_list().map(function (f) { return f.key; }); drawSheet(); var ya = $('V_yes'); if (ya && ya.focus) ya.focus(); } }
    else if (a === 'checks-all-no') { if (state.sheet) { state.sheet.askAll = false; state.sheet.askKeys = null; drawSheet(); } }
    else if (a === 'checks-all-yes') V_ack(state.sheet && state.sheet.askKeys ? state.sheet.askKeys : []); // exactly the checks the person was asked about; one that arrived since stays open
    else if (a === 'day-prev') H_dayGo(-1);
    else if (a === 'day-next') H_dayGo(1);
    else if (a === 'cal-view') { var kv = t.getAttribute('data-view') === 'bookings' ? 'bookings' : 'month'; if (kv === 'bookings') K_state.failed = false; if (kv !== state.calView || kv === 'bookings') { state.calView = kv; K_saveView(); renderCalendar(); } }
    else if (a === 'task-more') { var dm = t.previousElementSibling, dopen = !(dm && dm.classList.contains('open')); if (dm) dm.classList.toggle('open', dopen); t.setAttribute('aria-expanded', String(dopen)); t.textContent = dopen ? 'Less' : 'More'; } // s93: the clamped detail, read in full
    else if (a === 'legend-more') { state.legendOpen = !state.legendOpen; H_legendSave(); var lg = t.closest && t.closest('.H_legend'); if (lg) { lg.setAttribute('data-open', state.legendOpen ? '1' : '0'); t.setAttribute('aria-expanded', String(state.legendOpen)); } }
    else if (a === 'tasks-toggle-done') { state.showDone = !state.showDone; loadTasks(); renderTasks(); }
    else if (a === 'attn-tasks') { var tf0 = t.getAttribute('data-filter'); if (/^(all|mine|due|blocks)$/.test(tf0 || '')) LC_setTask(tf0); closeSheet(); }
    else if (a === 'booking-edit') { var bu = t.getAttribute('data-uid') || ''; closeSheet(); H_editBooking({ uid: bu }); }
    else if (a === 'record-open') { var rk = t.getAttribute('data-checkin') || '', rko = t.getAttribute('data-checkout') || ''; closeSheet(); H_openRecord({ source: 'calendar', checkin: rk, checkout: rko }); }
    else if (a === 'dayform-open') { if (state.sheet) { state.sheet.formOpen = true; drawSheet(); var dk = $('df-kind'); if (dk) dk.focus(); } }
    else if (a === 'haptics') { CS.E_hapticsSet(!CS.E_hapticsOn(store('localStorage')), store('localStorage')); renderMore(); }
    else if (a === 'task-done' || a === 'task-undo') setTaskDone(t.getAttribute('data-task'), a === 'task-done');
    else if (a === 'task-add-open') openAdd();
    else if (a === 'task-edit') { var te = findTask(t.getAttribute('data-task')); if (te && te.own) openAdd(te); }
    else if (a === 'task-own-del') { if (state.add && state.add.id) delOwn(state.add.id); }
    else if (a === 'task-own-undel') delOwn(t.getAttribute('data-task'), true);
    else if (a === 'task-add-cancel') { state.add = null; closeSheet(); }
    else if (a === 'plain') { window.CSTheme.setPlain(!window.CSTheme.plainOn()); renderMore(); }
    else if (a === 'whatsnew') openSheet('news', 'news');
    else if (a === 'contact-open') S7_contactOpen();
    else if (a === 'prob-open') { if (state.sheet) closeSheet(); openSheet('prob', 'prob-open'); }
    else if (a === 'prob-block') { if (state.sheet && state.sheet.kind === 'prob') { state.sheet.pbBlock = !state.sheet.pbBlock; drawSheet(); } }
    else if (a === 'prob-send') { if (t.getAttribute('aria-disabled') === 'true') { var ps0 = state.sheet; if (ps0 && (ps0.busy || ps0.up)) return; var pt = $('pb-t'); if (pt && pt.focus) pt.focus(); toast('Say what is wrong first.'); } else PB_send(); }
    else if (a === 'prob-copy') copyText(t.getAttribute('data-copy') || '').then(function () { toast('Copied. Paste it in the team group.'); }, function () {});
    else if (a === 'prob-photo-x') { if (state.sheet && state.sheet.kind === 'prob') { state.sheet.photo = null; drawSheet(); } }
    else if (a === 'bill-proof') A_billProof(t.getAttribute('data-id'));
    else if (a === 'turnover-open') { if (state.sheet) closeSheet(); openSheet('turnover', 'turnover-open'); }
    else if (a === 'tiers-open') { var tk = t.getAttribute('data-tier'); openSheet('tiers', /^(first|returning|regular|vip)$/.test(tk || '') ? tk : ''); }
    else if (a === 'v7-ans') { V7_answer(t.getAttribute('data-stay') || '', t.getAttribute('data-k') || '', t.getAttribute('data-v') || ''); }
    else if (a === 'v7-tick') { V7_tick(t); }
    else if (a === 'rc-zoom') { var zs = t.getAttribute('data-src') || ''; if (/^https:\/\//.test(zs)) Z_open(zs, { alt: t.getAttribute('data-alt') || 'Item photo' }); } // 17 Dec: Ready for the next booking (RC_)
    else if (a === 'rc-ready') RC_readySet(t.getAttribute('data-stay') || '', !!t.getAttribute('data-v'));
    else if (a === 'rc-short') RC_shortSend(t.getAttribute('data-stay') || '');
    else if (a === 'rc-hide') RC_hide(t.getAttribute('data-stay') || '', t.getAttribute('data-v') || '');
    else if (a === 'gm-undo') { if (window.M_Messages) window.M_Messages.undo(); }
      else if (a === 'rc-unhide') RC_unhide(t.getAttribute('data-task') || '');
    else if (a === 'ireq-open') RC_reqOpen();
    else if (a === 'greq-open') RC_greqOpen(t.getAttribute('data-stay') || '');
    else if (a === 'greq-more') { var MS = state.sheet; if (MS && MS.kind === 'greq') { MS.qAll = !MS.qAll; drawSheet(); } }
    else if (a === 'greq-stay') { var YS = state.sheet; if (YS && YS.kind === 'greq' && !YS.busy) { var yv = t.getAttribute('data-v') || '', yl = YS.stay || (YS.stay = []), yi = yl.indexOf(yv); if (yi >= 0) yl.splice(yi, 1); else if (CS.RC_STAY.some(function (x) { return x.k === yv; })) yl.push(yv); YS.err = ''; E_vibe('tap'); drawSheet(); } }
    else if (a === 'greq-typed') { var TS = state.sheet; if (TS && TS.kind === 'greq') { TS.freeOff = t.getAttribute('data-v') === 'off'; RC_greqList(); } }
    else if (a === 'greq-ch') { var GS = state.sheet; if (GS && GS.kind === 'greq' && !GS.busy) { var gv = t.getAttribute('data-v') || ''; GS.ch = GS.ch === gv || !CS.RC_CHANNEL[gv] ? '' : gv; E_vibe('tap'); drawSheet(); } }
    else if (a === 'greq-send') RC_greqSend();
    else if (a === 'ft-time') FT_pick(t);
    else if (a === 'ft-save') FT_save(t.getAttribute('data-v') === 'fee' ? 'fee' : 'time');
    else if (a === 'ed-open') RC_edOpen(t.getAttribute('data-stay') || ''); // Dec 18: Edit list (board 13)
    else if (a === 'ed-done') RC_edDone(t.getAttribute('data-stay') || '');
    else if (a === 'ed-x' || a === 'ed-un') RC_edX(t.getAttribute('data-stay') || '', t.getAttribute('data-t') || '', t.getAttribute('data-v') || '', +t.getAttribute('data-q0') || 1, a === 'ed-un');
    else if (a === 'ed-q') RC_edQ(t.getAttribute('data-stay') || '', t.getAttribute('data-t') || '', t.getAttribute('data-v') || '', +t.getAttribute('data-q0') || 1, t.getAttribute('data-d') === '-1' ? -1 : 1);
    else if (a === 'ed-add') RC_edAddOpen(t.getAttribute('data-stay') || '', t.getAttribute('data-v') || '');
    else if (a === 'ed-add-send') RC_edAddSend();
    else if (a === 'rc-step') RC_step(t.getAttribute('data-id') || '', t.getAttribute('data-d') === '-1' ? -1 : 1);
    else if (a === 'ireq-send') RC_reqSend();
    else if (a === 'ireq-edit') { ev.preventDefault(); RCS.edit = !RCS.edit; RCS.sel = {}; RC_redraw(); }
    else if (a === 'ireq-pick') { var pk = t.getAttribute('data-id') || ''; RCS.sel = RCS.sel || {}; RCS.sel[pk] = !RCS.sel[pk]; RC_redraw(); }
    else if (a === 'ireq-row') { var rk = t.getAttribute('data-id') || ''; if (RC_irFind(rk)) openSheet('ireqedit', rk); }
    else if (a === 'ireq-edit-save') RC_irEditSave();
    else if (a === 'ireq-rm-sel') { var rs = Object.keys(RCS.sel || {}).filter(function (k) { return RCS.sel[k]; }); if (rs.length) { if (RC_irPrepared(rs).length) { RCS.rmIds = rs; openSheet('ireqrm', 'x'); } else RC_irRemove(rs); } }
    else if (a === 'ireq-rm-one') { var r1 = t.getAttribute('data-id') || ''; if (RC_irPrepared([r1]).length) { RCS.rmIds = [r1]; if (state.sheet) closeSheet(); openSheet('ireqrm', 'x'); } else RC_irRemove([r1]); }
    else if (a === 'ireq-rm-go') RC_irRemove(RCS.rmIds || []);
    else if (a === 'ireq-undo') RC_irUndo(String(t.getAttribute('data-task') || '').split(',').filter(Boolean));
    else if (a === 'ireq-done') RC_resolve(t.getAttribute('data-id') || '', 'done', '');
    else if (a === 'ireq-no') { var nid = t.getAttribute('data-id') || ''; if (state.sheet) closeSheet(); openSheet('ireqno', nid); state.sheet.why = ''; drawSheet(); var wy = $('rc-why'); if (wy) wy.focus(); }
    else if (a === 'ireq-no-send') { var NS = state.sheet; if (NS && NS.kind === 'ireqno') { var why = String(NS.why || '').trim().slice(0, 300); if (!why) { NS.err = 'Write a short reason first.'; sheetLive(NS.err); drawSheet(); } else { NS.busy = true; NS.err = ''; drawSheet(); RC_resolve(NS.key, 'cant_get', why); } } }
    else if (a === 'dr-open') DR_open(t.getAttribute('data-stay') || '');
    else if (a === 'dr-retry') { if (DC()) { DR_stays().forEach(function (r) { DC().need(r.uid, true); }); DR_paint(); } }
    else if (a === 'ph-open') PH_open(t.getAttribute('data-stay') || '');
    else if (a === 'ph-who') { if (state.sheet && state.sheet.kind === 'photo') { state.sheet.who = Number(t.getAttribute('data-i')) || 0; state.sheet.err = ''; drawSheet(); } }
    else if (a === 'ph-rot') PH_rotate();
    else if (a === 'ph-retry') { var phs = state.sheet; if (phs && phs.kind === 'photo') { phs.failed = false; phs.err = ''; phs.comps = null; drawSheet(); PH_read(phs); } }
    else if (a === 'ph-remove') PH_remove();
    else if (a === 'ph-undo') PH_undo();
    else if (a === 's7-copy') S7_copyNow(t);
    else if (a === 'ask-open') RC_askOpen(t.getAttribute('data-stay') || '');
    else if (a === 'ask-mode') { if (state.sheet && state.sheet.kind === 'ask') { state.sheet.mode = t.getAttribute('data-v') === 'will_prepare' ? 'will_prepare' : 'prepared'; E_vibe('tap'); drawSheet(); } }
    else if (a === 'ask-pick') { var AS = state.sheet, pk = t.getAttribute('data-v') || ''; if (AS && AS.kind === 'ask' && CS.RC_ASK_PICKS.indexOf(pk) >= 0) { AS.picks[pk] = !AS.picks[pk]; AS.err = ''; if (t.setAttribute) t.setAttribute('aria-pressed', String(!!AS.picks[pk])); E_vibe('tap'); } }
    else if (a === 'ask-photo-x') { if (state.sheet && state.sheet.kind === 'ask') { state.sheet.photo = null; drawSheet(); } }
    else if (a === 'ask-save') RC_askSave();
    else if (a === 'wn-tour') WN_replay();
    else if (a === 'wn-skip') WN_end();
    else if (a === 'v7-room') { V7_roomSet(!!t.getAttribute('data-v')); }
    else if (a === 'ad-checkin') AD_checkin(t.getAttribute('data-stay') || '');
    else if (a === 'us-set') US_set(t.getAttribute('data-k') || '');
    else if (a === 'un-tap') { var ut = UN(); if (ut) ut.tap(t.getAttribute('data-k') || ''); }
    else if (a === 'un-undo') { var uc2 = $('cs-toast'), uu = UN(); if (uc2 && uc2.classList) uc2.classList.remove('on'); if (uu) uu.undo(t.getAttribute('data-task') || ''); }
    else if (a === 'us-undo') { var tu = $('cs-toast'); if (tu && tu.classList) tu.classList.remove('on'); US_set(t.getAttribute('data-task') || '', true); }
    else if (a === 'us-top') { var uc = $('US_card'); if (uc && uc.scrollIntoView) uc.scrollIntoView({ block: 'start', behavior: MO.ok() ? 'smooth' : 'auto' }); }
    else if (a === 'miss-more') { var mo = !state.S_missOpen, mcd = t.closest && t.closest('.S_miss'); state.S_missOpen = mo; if (mcd && t.setAttribute) { mcd.setAttribute('data-open', mo ? '1' : '0'); t.setAttribute('aria-expanded', String(mo)); t.innerHTML = esc(S_missWord(mo, +t.getAttribute('data-n') || 0)) + ICON('chevdown', 's16'); } else if (current === 'home') renderHome(); } // 3.11.13: the rest of the reports open in place (focus stays on the button)
    else if (a === 'notes-toggle') { var nk = t.getAttribute('data-key') === 'house' ? 'house' : 'next', no = !(state.notesOpen && state.notesOpen[nk]), nc = t.closest && t.closest('.N_card'); (state.notesOpen || (state.notesOpen = {}))[nk] = no; if (nc) nc.setAttribute('data-open', no ? '1' : '0'); t.setAttribute('aria-expanded', String(no)); t.textContent = N_moreWord(no, +t.getAttribute('data-total') || 0); } // s130: the card keeps every note in the page; a shut card hides all but the first 4 and clamps long ones
    else if (a === 'fb-show') { state.fbOpen = true; renderCalendar(); }
    else if (a === 'fb-hide') { state.fbOpen = false; renderCalendar(); }
    else if (a === 'notice-add-open') { if (CS.canSeeGuestContact(role()) && state.notices && !state.noticesAbsent) { state.nadd = { type: 'water', title: '', date: t.getAttribute('data-date') || '', start: '', hours: '', detail: '', err: '', busy: false }; openSheet('nadd', 'notice-add-open'); } }
    else if (a === 'notice-add-cancel') { state.nadd = null; closeSheet(); }
    else if (a === 'stay-open') A_stayOpen(t.getAttribute('data-uid'));
    else if (a === 'stay-cancel') { state.stay = null; closeSheet(); }
    else if (a === 'stay-save') A_staySend('save');
    else if (a === 'stay-use') A_staySend('confirm', true);
    else if (a === 'stay-no') A_staySend('confirm', false);
    else if (a === 'notice-add-save') A_noticeAddSave();
    else if (a === 'notice-tell') { var nt = CS.canSeeGuestContact(role()) ? A_noticeByKey(t.getAttribute('data-nkey')) : null; var gm = nt ? CS.A_guestMessage(nt) : null; if (nt && !gm) toast('Check the notice text first.'); else if (gm) copyText(gm).then(function () { toast('Message copied. Paste it to the guest.'); E_vibe('tap'); }, function () { toast('Copy did not work on this phone.'); }); }
    else if (a === 'notice-cal') { var nd0 = t.getAttribute('data-date'), np = nd0.split('-'); if (CS.monthInRange(+np[0], +np[1], state.payload.today)) state.month = { y: +np[0], m: +np[1] }; state.calTab = 'calendar'; if (location.hash !== '#calendar') { closeSheet(); state.dayAfter = nd0; location.hash = '#calendar'; } else { render('calendar'); openSheet('day', nd0); state.sheet.view = 'calendar'; } } // from another screen the day sheet opens once the calendar has settled, so a Home redraw cannot close it
    else if (a === 'board-ask') { state.bconfirm = t.getAttribute('data-bkey') || ''; state.bmsg = ''; if (current === 'home') renderHome(); var yb = $('B_yes'); if (yb && yb.focus) yb.focus(); }
    else if (a === 'needs-fold') { B_foldSet(!B_foldOpen()); if (current === 'home') renderHome(); }
    else if (a === 'heads-toggle') { state.bheads = !state.bheads; if (current === 'home') renderHome(); }
    else if (a === 'board-no') { state.bfocus = '[data-act="board-ask"][data-bkey="' + state.bconfirm + '"]'; state.bconfirm = ''; if (current === 'home') renderHome(); }
    else if (a === 'board-yes') B_do(t.getAttribute('data-bkey'));
    else if (a === 'notice-resolve') { if (CS.canSeeGuestContact(role())) sb.rpc('ack_verifier_finding_v1', { p_key: t.getAttribute('data-id') }).then(function (r) { if (r.error) throw r.error; if (V_red(t.getAttribute('data-id'))) toast('Snoozed for 3 days'); return A_loadNotices(); }).catch(function () { toast('That did not save. Check your signal and try again.'); }); }
    else if (t.hasAttribute('data-tfilter')) { LC_setTask(t.getAttribute('data-tfilter')); renderTasks(); }
    else if (a === 'task-add-save') saveAdd();
    else if (a === 'rate-save') A_rateOpen();
    else if (a === 'rate-confirm') saveRate();
    else if (a === 'rate-back') closeSheet();
    else if (a === 'rate-who') R6_rateWho(t.getAttribute('data-v'));
    else if (a === 'rates-more') { state.ratesMore = !state.ratesMore; renderPayRates(); }
    else if (a === 'reply-mode') { var R1 = state.reply || (state.reply = newReply()); R1.mode = t.getAttribute('data-mode') === 'image' ? 'image' : 'text'; R1.step = 'form'; R1.err = ''; R1.signout = false; renderReply(); window.scrollTo(0, 0); if (R1.mode === 'text') rpFocus('rp-text'); }
    else if (a === 'reply-platform') { if (state.reply) { state.reply.platform = t.getAttribute('data-platform') === 'airbnb' ? 'airbnb' : 'messenger'; Array.prototype.forEach.call(document.querySelectorAll('#v-reply [data-act="reply-platform"]'), function (b) { b.setAttribute('aria-pressed', String(b === t)); }); } }
    else if (a === 'reply-send') sendReply();
    else if (a === 'wifi-retry') { rpLoadWifi(true); renderReply(); }
    else if (a === 'reply-copy') copyReply(+t.getAttribute('data-i'));
    else if (a === 'reply-link') { var lid = t.getAttribute('data-id'); rpLinkToggle(lid); if (state.reply) state.reply.copied = -1; renderReply(); var lb = document.querySelector('#v-reply [data-act="reply-link"][data-id="' + lid + '"]'); if (lb) lb.focus(); rpLive(rpLinks().indexOf(lid) >= 0 ? 'Link added to the drafts' : 'Link removed from the drafts'); }
    else if (a === 'reply-copy-recent') { var rr = (state.replyRecent || [])[+t.getAttribute('data-i')]; if (rr) copyText(rr.text).then(function () { toast('Copied'); }, function () { toast('Copy did not work on this phone.'); }); }
    else if (a === 'pay-day-hide') { H_payDaySet(null); if (current === 'home') renderHome(); }
    else if (a === 'clean-done-hide') { state.cleanDone = null; if (current === 'home') renderHome(); }
    else if (a === 'tour-open') { openSheet('tour', 'tour-open'); state.sheet.step = 0; drawSheet(); }
    else if (a === 'tour-next') { var TS = state.sheet; if (TS && TS.kind === 'tour') { if ((TS.step || 0) >= H_tourSteps().length - 1) closeSheet(); else { TS.step = (TS.step || 0) + 1; drawSheet(); } } }
    else if (a === 'tour-skip') closeSheet();
    else if (a === 'id-full') { var im = t.querySelector && t.querySelector('img'), ip = t.getAttribute && (t.getAttribute('data-idpath') || t.getAttribute('data-idshow')); if (CS.canSeeGuestContact(role())) { if (im) H_idFull(im.src); else if (ip) A_idOpen(ip); } }
    else if (a === 'id-rot') H_idRotate();
    else if (a === 'id-full-close') H_idClose();
    else if (a === 'attn-ack') H_attnAck(t.getAttribute('data-warn'));
    else if (a === 'reply-back') { if (state.reply) { state.reply.step = 'pick'; state.reply.err = ''; state.reply.signout = false; } renderReply('heading'); }
    else if (a === 'reply-cancel') { var RC = state.reply; if (RC) { try { if (RC.ctl) RC.ctl.abort(); } catch (e) {} RC.busy = false; RC.reqId = ++H_rpSeq; clearTimeout(H_rpT); rpLive('Cancelled'); renderReply(RC.mode === 'text' ? '' : 'heading'); if (RC.mode === 'text') rpFocus('rp-text'); } }
    else if (a === 'nkind') { if (state.nadd) { state.nadd.type = t.getAttribute('data-kind') === 'power' ? 'power' : 'water'; state.nadd.err = ''; A_noticeAddDraw(); } }
    else if (a === 'reply-reset') { state.reply = newReply(); renderReply('heading'); rpLive(''); window.scrollTo(0, 0); }
    else if (a === 'z-prev') Z_gal(-1);
    else if (a === 'z-next') Z_gal(1);
    else if (a === 'r6r-pic') R6R_open(+t.getAttribute('data-i') || 0);
    else if (a === 'r6r-retry') R6R_retry(t.getAttribute('data-id'));
    else if (a === 'z-in') Z_step(1);
    else if (a === 'z-out') Z_step(-1);
    else if (a === 'alerts-on') H_alertsEnable();
    else if (a === 'alerts-recheck') H_alRecheck();
    else if (a === 'ph-toggle') { var php = $('PH_alpanel'), pho = !!php && php.hidden; if (php) { php.hidden = !pho; t.setAttribute('aria-expanded', pho ? 'true' : 'false'); } state.phOpen = pho; } // 3.4.77: the steps open on a tap
    else if (a === 'pc-open' || a === 'pc-run') PC_run(true);
    else if (a === 'pc-fix') PC_fixAll();
    else if (a === 'pc-close') PC_close();
    else if (a === 'alerts-switch') { if (H_al.on) H_alertsDisable(); else H_alertsEnable(); }
    else if (a === 'signout') { signOutTo(''); }
    else if (a === 'sheet-close') closeSheet();
    else if (a === 'copy') copyText(t.getAttribute('data-copy') || '').then(function () { toast('Copied'); }, function () { toast('Copy did not work on this phone. Press and hold the text to copy it.'); });
    else if (a === 'flag-save') flagSave();
    else if (a === 'flag-clear') sheetCall('calendar_day_flag_clear_v1', { p_property_id: pid(), p_id: t.getAttribute('data-id') }, 'Note removed.');
    else if (a === 'warn-ack') warnAck();
    else if (t.hasAttribute('data-day')) { if (/^\d{4}-\d{2}-\d{2}$/.test(t.getAttribute('data-day') || '')) openSheet('day', t.getAttribute('data-day')); } // s115: only a real YYYY-MM-DD opens the day sheet (the KPI unit toggle once sent 'kwh'/'m3' here: title 'undefined NaN undefined')
    else if (t.hasAttribute('data-warn')) openSheet('warn', t.getAttribute('data-warn'));
    else if (a === 'prev') shiftMonth(-1);
    else if (a === 'next') shiftMonth(1);
    else if (t.hasAttribute('data-theme')) { window.CSTheme.set(t.getAttribute('data-theme')); renderMore(); }
  });
  // Reminder and pay-rate forms: remember what is typed (a refresh must not lose it) without redrawing under the keyboard.
  document.addEventListener('input', function (ev) {
    var id = ev.target && ev.target.id, a = state.add, f = state.rateForm;
    if (id === 'sr-q') { state.H_q = ev.target.value; H_searchDraw(); }
    if (id === 'hp-q') { state.HP_q = ev.target.value; HP_draw(); }
    if (id === 'pb-t' && state.sheet && state.sheet.kind === 'prob') { var ps = state.sheet, was = (ps.pbText || '').trim().length >= 3; ps.pbText = ev.target.value; var pbs = document.querySelector && document.querySelector('.PB_send'), pbc = document.querySelector && document.querySelector('.PB_copy'); if (pbc) pbc.setAttribute('data-copy', PB_copy(ps)); if (pbs) { if (ps.pbText.trim().length >= 3 && !ps.busy && !ps.up) pbs.removeAttribute('aria-disabled'); else pbs.setAttribute('aria-disabled', 'true'); } else if (!pbc && was !== (ps.pbText.trim().length >= 3)) drawSheet(); }
    if (id && id.indexOf('r6n-') === 0) { var nu = id.slice(4); R6N.val[nu] = ev.target.value; R6N.err[nu] = false; var nb = $('r6s-' + nu); if (nb) nb.disabled = !String(ev.target.value || '').trim() || !!R6N.busy[nu]; } // 3.9.3: Save stays off while the name is empty
    var RS = state.sheet; // 17 Dec: Request extra items, Can't get, Anything else
    if (RC_isReqSheet(RS) && id === 'rc-q') { RS.q = ev.target.value; RC_reqList(); } else if (RC_isReqSheet(RS) && id === 'rc-free') { RS.free = ev.target.value; RS.err = ''; if (RS.kind === 'greq') { RS.freeOff = false; RC_greqList(); } var rsb = $('rc-send'); if (rsb) rsb.textContent = RC_sendLabel(RS); } else if (RS && RS.kind === 'ireq' && id === 'rc-note') RS.note = ev.target.value;
    else if (RS && RS.kind === 'ireqno' && id === 'rc-why') RS.why = ev.target.value; else if (RS && RS.kind === 'ireqedit' && RS.items && /^rc-ei\d$/.test(id)) RS.items[Number(id.slice(5))].name = ev.target.value; else if (RS && RS.kind === 'ireqedit' && id === 'rc-en') RS.note = ev.target.value; else if (RS && RS.kind === 'ask' && id === 'ask-det') { RS.details = ev.target.value; RS.err = ''; }
    if (state.sheet && id === 'df-label') state.sheet.form.label = ev.target.value; else if (state.sheet && id === 'df-kind') state.sheet.form.kind = ev.target.value;
    if (state.reply && id === 'rp-text') { state.reply.text = ev.target.value; state.reply.err = ''; } else if (state.reply && id === 'rp-name') state.reply.name = ev.target.value;
    if (state.stay && id === 'stay-names') { state.stay.names = ev.target.value; state.stay.err = ''; }
    var na = state.nadd; if (na && /^n-(type|title|date|start|hours|detail)$/.test(id || '')) { na[{ 'n-type': 'type', 'n-title': 'title', 'n-date': 'date', 'n-start': 'start', 'n-hours': 'hours', 'n-detail': 'detail' }[id]] = ev.target.value; na.err = ''; }
    if (a && id === 't-title') a.title = ev.target.value; else if (a && id === 't-due') a.due = ev.target.value; else if (a && id === 't-note') a.note = ev.target.value; else if (a && id === 't-who') a.who = ev.target.value;
    else if (f && /^r-(from|regular|general|transport|run|note)$/.test(id || '')) { f[id.slice(2)] = ev.target.value; f.err = ''; syncRate(); }
  });
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') CS.heldFlush(); }); // leaving the app is not Undo
  document.addEventListener('change', function (ev) {
    if (ev.target && ev.target.hasAttribute && ev.target.hasAttribute('data-H-payday') && ev.target.value) { H_payDaySet({ day: ev.target.value, id: state.cleanDone ? state.cleanDone.id : '' }); state.cleanDone = null; toast('Saved. Today reminds you on that day.'); if (current === 'home') renderHome(); return; }
    if (ev.target && ev.target.id === 'ph-file') { var ph0 = ev.target.files && ev.target.files[0]; if (ph0) PH_file(ph0); return; }
    if (ev.target && ev.target.id === 'ask-file') { var af = ev.target.files && ev.target.files[0]; if (af) RC_askPhoto(af); return; }
    if (ev.target && ev.target.id === 'pb-file') { var pf0 = ev.target.files && ev.target.files[0]; if (pf0) PB_photo(pf0); return; }
    if (ev.target && ev.target.id === 'rp-file') { var f0 = ev.target.files && ev.target.files[0]; if (f0) pickShot(f0); return; }
    if (ev.target && ev.target.id === 'n-type' && state.nadd) { if (ev.target.value) { state.nadd.type = ev.target.value; A_noticeAddDraw(); } return; }
    if (ev.target && ev.target.id === 'df-kind' && state.sheet) { state.sheet.form.kind = ev.target.value; return; }
    if (ev.target && ev.target.id === 't-who' && state.add) state.add.who = ev.target.value;
  });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && current === 'stay' && R5.menu) { R5_menuClose(); return; } if (ev.key === 'Escape') { if (Z_isOpen()) { H_idClose(); return; } if (PC.open) PC_close(); if (state.sheet) E_tryClose(); } else if (ev.key === 'Tab' && Z_isOpen()) Z_trap(ev); else if (Z_isOpen() && Z.gal && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight')) { if (ev.preventDefault) ev.preventDefault(); Z_gal(ev.key === 'ArrowRight' ? 1 : -1); } else if (Z_isOpen() && (ev.key === '+' || ev.key === '=' || ev.key === '-' || ev.key === '_')) { if (ev.preventDefault) ev.preventDefault(); Z_step(ev.key === '+' || ev.key === '=' ? 1 : -1); } });
  // Telegram: the tg:// link opens the app. If the page is still in front ~1.2 s later the app did not open, so t.me opens instead.
  document.addEventListener('click', function (ev) {
    var a = ev.target.closest && ev.target.closest('a[data-tgweb]'), web = a && a.getAttribute('data-tgweb'); if (!web) return;
    // An app chooser or "Open Telegram?" prompt blurs the page without hiding it: that counts as left too, so nothing opens twice.
    var left = false, gone = function (e) { if (e.type === 'blur' || document.visibilityState === 'hidden') left = true; };
    document.addEventListener('visibilitychange', gone); window.addEventListener('pagehide', gone); window.addEventListener('blur', gone);
    setTimeout(function () {
      document.removeEventListener('visibilitychange', gone); window.removeEventListener('pagehide', gone); window.removeEventListener('blur', gone);
      if (left || document.visibilityState !== 'visible') return;
      var w = window.open(web, '_blank'); if (w) { w.opener = null; return; }
      // Pop-up blocked: never navigate the app away; the link itself becomes the web link with a line saying so.
      a.setAttribute('href', web); a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener'); a.removeAttribute('data-tgweb');
      if (!a.nextElementSibling || !a.nextElementSibling.classList.contains('tgnote')) a.insertAdjacentHTML('afterend', '<span class="help tgnote" role="status">Telegram did not open. Tap again to open it in the browser.</span>');
    }, 1200);
  });
  // Gestures (E_): four swipes, each through the one helper CS.E_drag, each with a visible tap twin on the same screen. The thresholds live in lib.js.
  var E_drag = CS.E_drag;
  function E_tr(el, ms) { if (el && el.style) el.style.transition = ms && !E_reduced() ? 'transform ' + ms + 'ms cubic-bezier(0.23,1,0.32,1), opacity ' + ms + 'ms cubic-bezier(0.23,1,0.32,1)' : 'none'; }
  // G4. Slide to start cleaning: 70% of the travel, or a fast flick after 40% of it. The knob follows the finger 1:1 and returns over 200 ms.
  (function A_slideInit() {
    var t0 = 1, travel = function () { return t0; }; // measured once when the drag starts: a redrawn (detached) pill must never read 0 and commit
    E_drag(document, { sel: '[data-slide]', axis: 'x', vw: E_vw, reduced: E_reduced, start: function (a) { t0 = Math.max(1, a.offsetWidth - 56); },
      move: function (a, d) { var k = a.querySelector('.knob'); if (k) { E_tr(k, 0); k.style.transform = 'translateX(' + Math.max(0, Math.min(travel(a), d.dx)) + 'px)'; } },
      reached: function (a, d) { return d.dx >= travel(a) * 0.7; },
      onEdge: function () { E_vibe('edge'); },
      end: function (a, d) {
        var k = a.querySelector('.knob'), go = CS.E_slideCommit(Math.max(0, d.dx), travel(a), d.vx);
        if (k) { E_tr(k, 200); k.style.transform = ''; }
        if (go) { E_vibe('tap'); if (a.getAttribute('target') === '_blank') window.open(a.href, '_blank', 'noopener'); else location.hash = a.getAttribute('href'); }
      },
      cancel: function (a) { var k = a.querySelector('.knob'); if (k) { E_tr(k, 200); k.style.transform = ''; } } });
  })();
  // G2. Pull a bottom sheet down: the grab strip at its top, or its body when scrolled to the top. A form with something typed in it springs back.
  (function E_sheetPull() {
    var scrim = function () { return $('cal-scrim'); };
    E_drag(document, { sel: '#cal-sheet', axis: 'y', vw: E_vw, reduced: E_reduced,
      canStart: function (el, ev) { return !!state.sheet && F_bottomSheet() && !!(ev.target.closest && ev.target.closest('.E_grab, .F_sheethead')); }, // the whole 56 px header is the pull surface; a finger on the body is the body's to scroll
      move: function (el, d) {
        E_tr(el, 0); el.style.transform = 'translateY(' + CS.E_sheetFollow(d.dy) + 'px)';
        var sc = scrim(); if (sc && sc.style) sc.style.opacity = String(Math.max(0, 1 - Math.max(0, d.dy) / Math.max(1, el.offsetHeight || 400)));
      },
      reached: function (el, d) { return d.dy >= 80; },
      onEdge: function () { E_vibe('edge'); },
      end: function (el, d) {
        var S = state.sheet, wants = !!S && CS.E_sheetCommit(d.dy, d.vy), close = wants && !E_dirty();
        E_sheetReset(el, scrim()); // back to the stylesheet: it springs home over --v5-sheet-ms, or carries on out if the sheet closes
        if (wants && !close) E_keep(); // typed text: it springs back and says how to leave
        if (!close) return;
        if (S.kind === 'add') state.add = null; else if (S.kind === 'nadd') state.nadd = null;
        closeSheet();
      },
      cancel: function (el) { E_sheetReset(el, scrim()); } });
  })();
  // G3. Task row: swipe left to mark done (Undo on a finished row). a third of the row (110 px at most), or a fast flick, takes the same path as the box; a shorter swipe past
  // 48 px leaves the row open on its real button. A system check row only ever opens its "Mark handled" button.
  (function E_taskSwipe() {
    var openW = function (el) { return parseInt(el.getAttribute('data-E-w'), 10) || 96; };
    function shut(el) { var w = el.parentNode; if (w && w.classList) { w.classList.remove('E_open'); setTimeout(function () { if (!w.classList.contains('E_open')) w.classList.remove('E_live'); }, 220); } E_tr(el, 200); el.style.transform = ''; }
    function shutAll(except) { Array.prototype.forEach.call(document.querySelectorAll('.E_swipewrap.E_open'), function (w) { var r = w.querySelector('.taskrow'); if (r && r !== except) shut(r); }); }
    E_drag(document, { sel: '.taskrow[data-E-swipe]', axis: 'x', vw: E_vw, reduced: E_reduced, edgeR: CS.E_EDGE_R_TASK,
      start: function (el) { shutAll(el); if (el.parentNode && el.parentNode.classList) el.parentNode.classList.add('E_live'); },
      move: function (el, d) { E_tr(el, 0); el.style.transform = 'translateX(' + (-CS.E_taskFollow(d.dx, openW(el))) + 'px)'; },
      reached: function (el, d) { return el.getAttribute('data-E-verifier') !== '1' && -d.dx >= CS.E_taskDist(el.offsetWidth || 360); },
      onEdge: function () { E_vibe('edge'); },
      end: function (el, d) {
        var ver = el.getAttribute('data-E-verifier') === '1', commit = CS.E_taskCommit(d.dx, el.offsetWidth || 360, d.vx);
        if (!ver && commit) { shut(el); try { var lsw = store('localStorage'); if (lsw) lsw.setItem('cs_swiped', '1'); } catch (e) {} setTaskDone(el.getAttribute('data-task'), el.getAttribute('data-E-swipe') === 'task-done'); }
        else if (commit || CS.E_taskOpens(d.dx)) { E_tr(el, 200); el.style.transform = ''; if (el.parentNode && el.parentNode.classList) el.parentNode.classList.add('E_open'); }
        else shut(el);
      },
      cancel: function (el) { shut(el); } });
    document.addEventListener('pointerdown', function (ev) { // a touch anywhere else closes an open row
      var w = ev.target && ev.target.closest ? ev.target.closest('.E_swipewrap') : null; if (!w || !w.classList || !w.classList.contains('E_open')) shutAll(null);
    });
  })();
  // G1. The month grid: swipe left for the next month, right for the previous one. The arrows above the grid are the tap twin. The sub-tabs (Calendar | Notices) are tap only.
  (function H_monthSwipe() {
    var dirOf = function (d) { return d.dx < 0 ? 1 : -1; };
    E_drag(document, { sel: '.cal, .K_root', axis: 'x', vw: E_vw, reduced: E_reduced,
      canStart: function () { return current === 'calendar' && state.calTab === 'calendar' && !state.sheet && !!state.payload; },
      move: function (el, d) {
        var f = monthStep(dirOf(d)) ? CS.E_tabFollow(d.dx) : 0; E_tr(el, 0); el.style.transform = 'translateX(' + f + 'px)'; el.style.opacity = String(1 - 0.15 * Math.abs(f) / 96);
      },
      reached: function (el, d) { return !!monthStep(dirOf(d)) && CS.E_tabCommit(d.dx, el.offsetWidth || E_vw(), 0); },
      onEdge: function () { E_vibe('edge'); },
      end: function (el, d) {
        E_tr(el, 160); el.style.transform = ''; el.style.opacity = '';
        if (CS.E_tabCommit(d.dx, el.offsetWidth || E_vw(), d.vx) && shiftMonth(dirOf(d), true)) E_vibe('tap');
      },
      cancel: function (el) { E_tr(el, 160); el.style.transform = ''; el.style.opacity = ''; } });
    var hashOf = function (t) { return t === 'calendar' ? '#calendar' : '#calendar/' + t; };
    document.addEventListener('keydown', function (ev) {
      var a = ev.target && ev.target.closest ? ev.target.closest('.LC_tabs a[data-tab]') : null; if (!a || (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight')) return;
      var nb = CS.E_tabNeighbour(a.getAttribute('data-tab'), ev.key === 'ArrowRight' ? 1 : -1); if (!nb) return;
      ev.preventDefault(); E_tabFocus = true; location.hash = hashOf(nb);
    });
  })();
  // G5. The day sheet: swipe left for the next day, right for the previous one; the two arrows in its header are the tap twin. The body follows the finger, the title fades.
  (function H_daySwipe() {
    var dirOf = function (d) { return d.dx < 0 ? 1 : -1; }, body = function () { return $('cs-body'); };
    var rest = function (b, ms) { if (b) { E_tr(b, ms); b.style.transform = ''; b.style.opacity = ''; } };
    E_drag(document, { sel: '#cal-sheet', axis: 'x', vw: E_vw, reduced: E_reduced,
      canStart: function () { return !!state.sheet && state.sheet.kind === 'day' && !!state.payload; },
      move: function (el, d) {
        var b = body(), f = CS.H_dayStep(state.sheet.key, dirOf(d), state.payload.today) ? CS.E_tabFollow(d.dx) : 0; if (b) { E_tr(b, 0); b.style.transform = 'translateX(' + f + 'px)'; b.style.opacity = String(1 - 0.15 * Math.abs(f) / 96); }
      },
      reached: function (el, d) { return !!state.sheet && !!CS.H_dayStep(state.sheet.key, dirOf(d), state.payload.today) && CS.E_tabCommit(d.dx, el.offsetWidth || E_vw(), 0); },
      onEdge: function () { E_vibe('edge'); },
      end: function (el, d) { rest(body(), 160); if (CS.E_tabCommit(d.dx, el.offsetWidth || E_vw(), d.vx)) H_dayGo(dirOf(d), true); },
      cancel: function () { rest(body(), 160); } });
  })();
  window.addEventListener('hashchange', route);
  window.addEventListener('cs-checks-changed', function (ev) { if (state.layout && !(ev && ev.detail && ev.detail.from === 'shell')) { V_load(); loadHome({ again: true }); Y_load(true); } }); // D-463: a check closed on the System page refreshes the Today lists too
  // MF8: no queue. A strip says the screen is the last one that loaded; a write tapped offline says so under its own row.
  function H_offlineSync() {
    var el = $('H_offline'); if (!el) return;
    var off = !!state.layout && current !== 'door' && (navigator.onLine === false || (!!state.error && state.errorKind === 'network' && !!state.payload));
    el.hidden = !off; if (off) el.textContent = 'No connection' + (state.loadedAt ? ' · showing ' + CS.clockLabel(new Date(state.loadedAt).toISOString()) : '');
    if (!off && state.H_offKey) { state.H_offKey = ''; if (current === 'tasks') renderTasks(); }
  }
  window.addEventListener('online', function () { H_offlineSync(); if (state.layout) { loadHome(); loadTasks(); } }); window.addEventListener('offline', H_offlineSync);
  window.addEventListener('scroll', function () { var b = document.querySelector('.view.on .appbar'); if (b) b.classList.toggle('scrolled', window.scrollY > 8); }, { passive: true });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible' || !state.layout) return;
    if (Date.now() - state.loadedAt > 60000) { loadHome(); loadTasks(); } // the new read reads the marks again too
    else if (Date.now() - V7S.at > 30000 && state.payload) { V7_again(); if (current === 'home') renderHome(); } // the marks only, throttled
  });

  // ---------------------------------------------------------------- install: iOS hint once, Android install button
  var deferredPrompt = null;
  var ua = navigator.userAgent || '', isIOS = /iphone|ipad|ipod/i.test(ua), standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferredPrompt = e; syncInstall(); });
  window.addEventListener('appinstalled', function () { deferredPrompt = null; syncInstall(); });
  function syncInstall() {
    var card = $('install-card'), btn = $('install-btn'); if (!card) return;
    card.hidden = standalone; // no prompt and not an iPhone: the card still shows, and links to the install page (it says what this browser can do)
    var lnk = $('install-link'); if (lnk) lnk.hidden = !!(deferredPrompt || isIOS); if (btn) btn.hidden = !(deferredPrompt || isIOS);
    if (btn) btn.onclick = function () {
      if (deferredPrompt) { deferredPrompt.prompt(); deferredPrompt.userChoice.then(function () { deferredPrompt = null; syncInstall(); }); }
      else showA2hs();
    };
  }
  function seen() { if (DEMO) return true; try { return !!localStorage.getItem('cs_a2hs_seen'); } catch (e) { return false; } }
  // Inside Messenger, Facebook, Instagram, Gmail and the like an iPhone cannot add to the Home Screen: show "Open in Safari" (this same address, ?team= kept) instead of the steps.
  var inApp = isIOS && CS.isInAppBrowser(ua);
  function showA2hs() {
    var link = CS.pageLink(location), b = inApp ? CS.openInBrowserLink(ua, link) : null;
    $('a2hs-steps').hidden = inApp; $('a2hs-inapp').hidden = !inApp;
    if (inApp) { $('a2hs-h').textContent = 'Open Cascade Staff in Safari'; $('a2hs-open').hidden = !b; if (b) { $('a2hs-open').href = b.href; $('a2hs-open').textContent = b.label; } $('a2hs-copy').setAttribute('data-copy', link); }
    $('a2hs-share').innerHTML = ICON('share'); $('a2hs-share2').innerHTML = ICON('share'); $('a2hs').classList.add('on'); $('a2hs').setAttribute('aria-hidden', 'false'); $('a2hs-scrim').classList.add('on'); }
  function hideA2hs() { $('a2hs').classList.remove('on'); $('a2hs').setAttribute('aria-hidden', 'true'); $('a2hs-scrim').classList.remove('on'); if (!DEMO) try { localStorage.setItem('cs_a2hs_seen', '1'); } catch (e) {} }
  function maybeIosHint() { if (isIOS && !standalone && !seen()) setTimeout(showA2hs, 800); }
  $('a2hs-ok').addEventListener('click', hideA2hs); $('a2hs-scrim').addEventListener('click', hideA2hs);

  if (!DEMO && 'serviceWorker' in navigator) window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  // Which sibling surfaces are folded into this deployment? Read once, network-first (no-store); 404 or offline-without-cache = none folded.
  if (DEMO) applyFold(null);
  else if (typeof window.fetch === 'function') window.fetch('./fold-manifest.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
    .then(function (m) { applyFold(m); if (state.layout && current !== 'door') render(current); });
  if (!DEMO && typeof window.fetch !== 'function') applyFold(null);
  boot();
})();
