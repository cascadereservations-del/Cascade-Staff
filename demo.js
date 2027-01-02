/* Cascade Staff - demo mode (s80). Open any page with ?demo (and &role=owner|admin|cleaner|signin) and the app runs on the synthetic data below:
   no Supabase client is ever created, nothing goes over the network, nothing is written to storage, every write says "Demo: nothing was saved".
   For design review: a reviewer who cannot sign in with a PIN can still see every layout.
   ONE guard: CSDemo.active (true only when the address has ?demo). Without it this file does nothing; every call site tests that one flag.
   Pure functions (fixtures, the fake client) work in Node too, so tests/demo.test.mjs can run them. Loaded after lib.js. */
(function (root, factory) {
  var api = factory(root, typeof module !== 'undefined' && module.exports ? require('./lib.js') : root.CS);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CSDemo = api;
})(typeof self !== 'undefined' ? self : this, function (root, CS) {
  'use strict';
  var ROLES = ['owner', 'admin', 'finance', 'cleaner', 'supplies'], VIEWS = ['owner', 'admin', 'finance', 'cleaner', 'supplies', 'signin'], BAR = ['owner', 'admin', 'cleaner', 'supplies', 'signin']; // s127: finance opens by address (?demo&role=finance); the bar keeps its five buttons
  var NOTE = 'Demo: nothing was saved';

  // ---- the one guard -----------------------------------------------------------------------------------------------------
  function isDemo(search) {
    var m = /[?&]demo(?:=([^&]*))?(?:&|$)/.exec(String(search || '')); return !!m && !/^(0|false|no|off)$/i.test(m[1] || ''); // identical to isDemo in theme.js
  }
  function roleFrom(search) {
    try { var r = new URLSearchParams(String(search || '')).get('role'); if (r === 'laundry') r = 'supplies'; return VIEWS.indexOf(r) >= 0 ? r : 'owner'; } catch (e) { return 'owner'; } // 3.9.0: ?role=laundry (the old name) opens supplies
  }
  // ?demo&empty = no guest in the house tonight (the next guest stays); ?demo&empty=none = no next guest either. Without ?demo it is always '' (s126).
  function emptyFrom(search) {
    try { if (!isDemo(search)) return ''; var v = new URLSearchParams(String(search || '')).get('empty'); return v == null ? '' : v === 'none' ? 'none' : 'next'; } catch (e) { return ''; }
  }
  // door codes (draft): ?demo&door=<state> shows one Door code state on the next stay and moves that stay to today (a turnover day), so the screens can be pictured:
  // set, send, wait (lock test not passed yet), offline, auto, done; for the cleaner ready, waiting, tested, failed. Without it the next stay keeps its usual dates.
  // The check-in start (owner, 24 Dec): started-ready (unit ready this morning, the code started then), allow-now (not started, the earlier guest still in:
  // Allow check-in now asks once), waiting-ready (the next stay arrives tomorrow, the unit was marked ready today: the code waits for check-in day) and, for
  // the cleaner, opening (the same day: Test opened the waiting code for the test). 3.11.12, the guest card's Door code row on the Now card: now-nocode (the guest in the
  // house never had a code) and now-removed (the code came off the lock at check-out); the next stay then shows On the lock, to send.
  // 3.11.13 door code safeguards (owner 25 Dec, "Build with both picks"), on the guest in the house (or the next stay for missing-unknown): missing (the booking
  // dropped off, Airbnb's cancellation email, checked in, sensor not connected), missing-inside (the sensor sees someone), missing-unknown (the next stay,
  // cancelled in the app, never used, sensor unknown), checkout-hold (used in the hour before check-out: kept up to 6 hours, Remove code only), change (check-out moved earlier during the
  // stay), late (+1 h / +2 h), late-behind (a later check-out the lock does not have yet, lock writes off), needs (the Needs you rows: a missing booking and
  // a held check-out and a held change). Made-up names (Guest A, Guest B, Guest C) and codes only.
  var SG_STATES = ['missing', 'missing-inside', 'missing-unknown', 'checkout-hold', 'change', 'late', 'late-behind', 'needs'];
  var DOOR_STATES = ['set', 'send', 'wait', 'offline', 'auto', 'done', 'ready', 'waiting', 'tested', 'failed', 'clash', 'off', 'started-ready', 'allow-now', 'waiting-ready', 'opening', 'now-nocode', 'now-removed'].concat(SG_STATES); // clash: the lock refused a code and took another by itself; off: the owner's switch is off, the feature hides
  // 3.11.15 smart door codes: ?demo&door=lk-<state> gives the next stay (arriving today) the lock's own word as door_lock_view_v1 answers it: lk-on,
  // lk-noend, lk-differs, lk-notfound, lk-unclear, lk-taken, lk-couldnt, lk-suggested, lk-link, lk-ask, lk-checking, lk-gw (gateway offline); lk-stillopen is the
  // guest in the house, whose permanent code still opens after check-out (review fix: a turnover day, the next guest arriving today); lk-missing and lk-endsearly
  // (review fix) raise the two critical Needs you rows for the next stay. Made-up names (Guest A, Guest B) and codes (4821, 6390, 7254, 8547, 1357) only.
  var LK_STATES = ['lk-on', 'lk-noend', 'lk-differs', 'lk-stillopen', 'lk-notfound', 'lk-unclear', 'lk-taken', 'lk-couldnt', 'lk-suggested', 'lk-link', 'lk-ask', 'lk-checking', 'lk-gw',
    'lk-missing', 'lk-endsearly'];
  DOOR_STATES = DOOR_STATES.concat(LK_STATES);
  function doorFrom(search) { try { if (!isDemo(search)) return ''; var v = new URLSearchParams(String(search || '')).get('door'); return DOOR_STATES.indexOf(v) >= 0 ? v : ''; } catch (e) { return ''; } }
  // ?demo&lock=low|down: the lock's state on top of Door code history (battery at 25% with the team to-do open, or the lock unreachable); without it all is fine
  function lockFrom(search) { try { if (!isDemo(search)) return ''; var v = new URLSearchParams(String(search || '')).get('lock'); return v === 'low' || v === 'down' ? v : ''; } catch (e) { return ''; } }
  var active = isDemo(root.location && root.location.search);

  // ---- links: keep ?demo&role= on every in-app link so a click never leaves demo mode ---------------------------------------
  // null = leave the link alone (an anchor on the page, another site, a tg: or mailto: link, or already a demo link).
  function demoHref(href, role, keep) {
    href = String(href == null ? '' : href);
    if (!href || href.charAt(0) === '#' || /^([a-z][a-z0-9+.-]*:|\/\/)/i.test(href)) return null;
    var h = href.indexOf('#'), hash = h >= 0 ? href.slice(h) : '', rest = h >= 0 ? href.slice(0, h) : href;
    if (/[?&]demo(=|&|$)/.test(rest)) return null;
    return rest + (rest.indexOf('?') >= 0 ? '&' : '?') + 'demo&role=' + role + (keep || '') + hash;
  }
  // Where the role switcher goes: the same screen on the app root, else the app home.
  function switchUrl(loc, role, rootPath) {
    var onRoot = loc.pathname === rootPath || loc.pathname === rootPath + 'index.html';
    return rootPath + '?demo&role=' + role + (onRoot ? loc.hash || '' : '#home');
  }
  var LABEL = { owner: 'Owner', admin: 'Admin', finance: 'Finance', cleaner: 'Cleaner', supplies: 'Supplies', signin: 'Sign in' };
  function barHtml(role) {
    return '<span class="pill p-brand demo-pill">Demo data</span><div class="demo-roles" role="group" aria-label="View as">' +
      BAR.map(function (v) { return '<button type="button" data-demo-role="' + v + '" aria-pressed="' + (v === role) + '">' + LABEL[v] + '</button>'; }).join('') + '</div>';
  }

  // ---- a calm "nothing was saved" note: the same element the app uses for Copied (id cs-toast) -------------------------------
  var timer = 0, hook = null; // hook: tests listen for the note
  function toast(msg) {
    if (hook) hook(msg || NOTE);
    var doc = root.document; if (!doc) return;
    var t = doc.getElementById('cs-toast');
    if (t && t.classList && t.classList.contains('E_hasact')) return; // an Undo toast keeps its words and its full time; the app adds the demo note itself
    if (!t) { t = doc.createElement('div'); t.id = 'cs-toast'; t.className = 'toast'; t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite'); doc.body.appendChild(t); }
    t.textContent = msg || NOTE; t.classList.add('on');
    clearTimeout(timer); timer = setTimeout(function () { t.classList.remove('on'); t.textContent = ''; }, 2500);
  }

  // ---- a placeholder ID card, drawn inline (never a real document) ----------------------------------------------------------
  function idPlaceholder() {
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200"><rect width="320" height="200" rx="14" fill="#E9E1D2"/><text x="18" y="34" font-family="sans-serif" font-size="14" font-weight="700" fill="#6B5D48">DEMO ID - NOT A REAL DOCUMENT</text>' +
      '<rect x="18" y="52" width="86" height="108" rx="8" fill="#CFC3AD"/><circle cx="61" cy="94" r="21" fill="#B5A68B"/><path d="M26 160c4-32 70-32 70 0z" fill="#B5A68B"/>' +
      '<rect x="124" y="60" width="170" height="12" rx="6" fill="#CFC3AD"/><rect x="124" y="86" width="130" height="12" rx="6" fill="#CFC3AD"/><rect x="124" y="112" width="150" height="12" rx="6" fill="#CFC3AD"/><rect x="124" y="138" width="90" height="12" rx="6" fill="#CFC3AD"/></svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  // ---- fixtures: every date is relative to today (Manila), every name and number is made up ------------------------------------
  function build(role, now, empty) {
    if (role === 'laundry') role = 'supplies'; var r = role === 'cleaner' || role === 'admin' || role === 'supplies' || role === 'finance' ? role : 'owner', admin = r !== 'cleaner' && r !== 'supplies', priv = r === 'owner' || r === 'admin', today = CS.manilaToday(now), stamp = (now instanceof Date ? now : new Date()).toISOString();
    var d = function (n) { return CS.addDays(today, n); }, at = function (n, hm) { return d(n) + 'T' + hm + ':00+08:00'; };
    var guest = function (o) { // the server sends a cleaner no phone, e-mail or Messenger link; companions go to every staff role (s129, D-390)
      if (!priv) { delete o.phone; delete o.email; delete o.messenger; } // 3.10.0 run 2: owner and admin only, as staff_guest_contact_v1 (finance's Today was blocked in the demo)
      return o;
    };
    var g1 = guest({ uid: 'demo-stay-1', guest_name: 'Demo Guest One', checkin_date: d(-1), checkout_date: d(2), checkin_time: '14:00:00', checkout_time: '12:00:00', nights: 3, source: 'airbnb',
      repeat: true, stay_count: 2, earlier_stays: [{ month: d(-120).slice(0, 7), nights: 2 }], notes: noteSeed(today).g1,
      tier: 'returning', id_photo_path: 'demo/id-1', id_photo_name: 'Demo Companion One', companions: [{ name: 'Demo Companion One', has_photo: true }, { name: 'Demo Companion Two', has_photo: false }].map(function (c, i) { return admin && r !== 'finance' ? Object.assign(c, { age_group: i ? 'child' : 'adult' }) : c; }), // s140: age_group for owner and admin only
      phone: '0900-000-0000', email: 'demo.guest.one@example.invalid', messenger: {} });
    var g2 = guest({ uid: 'demo-stay-2', guest_name: 'Demo Guest Two', checkin_date: d(2), checkout_date: d(5), checkin_time: '14:00:00', checkout_time: '12:00:00', nights: 3, source: 'direct',
      repeat: true, tier: 'vip', stay_count: 8, earlier_stays: [], notes: noteSeed(today).g2 + ' || ' + d(-9) + ': Turnover report: Faucet is leaking in the CR', id_photo_path: null, companions: [{ name: 'Demo Companion Three', has_photo: false }], phone: '0900-000-0001', email: 'demo.guest.two@example.invalid' });
    var dsg = doorFrom(root.location && root.location.search);
    if (dsg && SG_STATES.indexOf(dsg) < 0) { g1.checkout_date = d(0); g1.nights = 1; g2.checkin_date = d(0); g2.checkout_date = d(3); } // ?demo&door=: the next stay arrives today
    if (dsg === 'checkout-hold') { g1.checkout_date = d(0); g1.nights = 1; } // the safeguards: the guest in the house leaves today (its code held at check-out)
    if (/[?&]unit=early_in(&|$)/.test(String(root.location && root.location.search || ''))) { g2.checkin_date = d(0); g2.checkout_date = d(3); } // 3.11.30: with &empty, the next guest came today before the check-in time
    if (/^(waiting-ready|opening)$/.test(doorFrom(root.location && root.location.search))) { g2.checkin_date = d(1); g2.checkout_date = d(4); } // ... or tomorrow, the unit ready today
    g1.staying = { names: 'Demo Guest One, Demo Companion One', source: 'staff', suggestion: null, version: 1, guest_count: null, booked_guests: 2 }; // s119: sample staying data (names typed by staff; the next stay has only a Cassy suggestion)
    g2.staying = { names: '', source: null, suggestion: 'Demo Guest Two, Demo Companion Three', version: 0, guest_count: 2, booked_guests: 3 };
    if (admin) { g1.guest_id = '00000000-0000-4000-8000-0000000000d1'; g2.guest_id = '00000000-0000-4000-8000-0000000000d2'; } // s120: the Guests tile links to the guest page (the demo guest page knows these two ids)
    if (priv) { g1.arrival_ready = { id: true, paid: true, door_code: true }; g2.arrival_ready = { id: false, paid: false, door_code: true }; }
    var row = function (name, a, b, src) { return { guest_name: name, checkin_date: d(a), checkout_date: d(b), status: 'confirmed', source: src }; };
    var block = function (a, b, why, label) { return { guest_name: null, checkin_date: d(a), checkout_date: d(b), status: 'blocked', source: 'manual', block_reason: why, block_label: label }; };
    var home = {
      today: today, generated_at: stamp,
      weather: { fetched_at: stamp, current: { temp: 29, emoji: '', description: 'Partly cloudy', rain_prob: 40, today_high: 32, today_low: 26, humidity: 70, uv_label: 'High', feels_like: 39, code: 2, wind_gust_kph: 36, uv_index: 9 }, aqi: 112,
        hourly: (function () { // s110: sample hours for the Today strip and warnings (feels-like 39 is a caution only, UV 9 and air quality 112 raise the haze row)
          var t0 = Math.ceil((now instanceof Date ? now : new Date()).getTime() / 3600000) * 3600000, out = [], i;
          for (i = 0; i < 14; i++) { var wet = i >= 4 && i <= 6; out.push({ time: new Date(t0 + i * 3600000).toISOString(), rain_chance_pct: wet ? 60 + i * 3 : 10 + (i % 4) * 5, temp: 30 - (i > 6 ? i - 6 : 0), code: wet ? 61 : 2, mm: wet ? 1.4 : 0 }); }
          return out;
        })() },
      current_guest: g1, next_guest: g2,
      calendar: [row('Demo Guest Zero', -8, -5, 'airbnb'), Object.assign(row('Demo Guest One', -1, 2, 'airbnb'), { checkout_date: g1.checkout_date }, { uid: 'demo-stay-1' } /* 3.11.21: the Door code tab lists stays by uid */), Object.assign(row('Demo Guest Two', 2, 5, 'direct'), { uid: 'demo-stay-2', checkin_date: g2.checkin_date, checkout_date: g2.checkout_date }),
        row('Demo Guest Three', 9, 12, 'airbnb'), row('Demo Guest Four', 10, 13, 'direct'), row('Demo Guest Six', 18, 20, 'direct'), row('Demo Guest Six', 20, 22, 'direct'),
        block(14, 16, 'maintenance', 'Maintenance'), block(24, 26, 'owner', 'Owner stay')],
      day_flags: [{ date: d(3), kind: 'brownout', label: 'Brownout', source: 'auto', id: null }, { date: d(6), kind: 'deep_clean', label: 'Deep clean', source: 'manual', id: 'demo-flag-1' },
        { date: d(15), kind: 'maintenance', label: 'Aircon service', source: 'manual', id: 'demo-flag-2' }],
      warnings: [{ kind: 'brownout', title: 'Brownout', severity: 'warn', detail: { date: d(3), time: '13:00', hours: 3, grid_line: 'Feeder 0', posted_by: 'Demo' } },
        { kind: 'inventory', title: 'Low stock: Demo towels', severity: 'warn', detail: { qty: 4, unit: 'pcs', reorder_below: 6 } },
        { kind: 'verifier', title: 'Demo check: Airbnb block runs past the last guest night', severity: 'alert', key: 'V1m:demo', detail: { check_id: 'V1m' } }]
    };
    if (empty) { // s126: an empty night for the vacant card; the stays leave the calendar too, so nothing else says someone is in the house
      home.current_guest = null; home.calendar = home.calendar.filter(function (x) { return x.guest_name !== 'Demo Guest One'; });
      if (empty === 'none') { home.next_guest = null; home.calendar = home.calendar.filter(function (x) { return x.guest_name !== 'Demo Guest Two'; }); }
    }
    if (!admin) home.warnings = home.warnings.filter(function (w) { return w.kind !== 'verifier'; }); // the server sends a cleaner no system checks
    // notices_v1 (Lane B builds it): house times 12:00 noon / 2:00 pm, weather with a rain watch, power and water notices, house items and the inbox count for owner and admin only.
    var hr = function (h, pct, mm) { return { time: at(0, (h < 10 ? '0' : '') + h + ':00'), rain_chance_pct: pct, mm: mm, code: pct > 50 ? 61 : 2 }; };
    var notices = { generated_at: stamp, role: r, house_times: { check_out: '12:00', check_in: '14:00' },
      weather: { source: 'open-meteo', fetched_at: stamp, temp_c: 29, condition: 'Partly cloudy', code: 2, rain_chance_pct: 70, aqi: 42,
        hourly: [hr(10, 10, 0), hr(11, 20, 0), hr(12, 30, 0), hr(13, 40, 0), hr(14, 70, 1.2), hr(15, 80, 2.4), hr(16, 70, 1.6), hr(17, 40, 0.2), hr(18, 20, 0)], rain_watch: { from: at(0, '14:00'), to: at(0, '17:00'), peak_pct: 80 } },
      notices: [{ id: 'demo-n1', type: 'power', title: 'Brownout 1:00 to 4:00 pm', date: d(3), start_time: '13:00', end_time: '16:00', duration_hours: 3, source: 'socoteco', detail: 'San Isidro feeder · line maintenance' },
        { id: 'demo-n2', type: 'water', title: 'No water 9:00 am to 3:00 pm', date: d(5), start_time: '09:00', end_time: '15:00', duration_hours: 6, source: 'gscwd', detail: 'Pipe repair. Fill the water drums the day before.', url: 'https://www.facebook.com/gscwaterdistrict/posts/demo' },
        { id: 'demo-n3', type: 'deep_clean', title: 'Deep clean', date: d(6), start_time: null, end_time: null, duration_hours: null, source: 'manual', detail: null }],
      house: admin ? [{ kind: 'low_stock', id: 'demo-towels', title: 'Low stock: Demo towels, 4 left', detail: 'Reorder below 6' }, { kind: 'finding', id: 'V1m:demo', title: 'System check', detail: 'Airbnb block runs past the last guest night' }] : [],
      inbox_open: admin ? 2 : null, sources: { water_page: 'https://www.facebook.com/gscwaterdistrict/', power_page: 'https://www.facebook.com/socoteco2.EC/' } };
    var task = function (o) {
      return Object.assign({ source: 'follow_up_tasks', kind: 'reminder', detail: null, priority: 'normal', status: 'open', due_at: null, assignee_id: null, assignee_label: null, mine: false,
        created_at: at(-2, '09:00'), completed_at: null, version: 1, blocks_arrival: false }, o);
    };
    var all = [
      task({ id: 'demo-t1', title: 'Demo: restock the guest towels', detail: 'Check the linen cupboard.', due_at: at(0, '17:00'), assignee_id: 'demo-u-1', assignee_label: 'Demo Cleaner', mine: r === 'cleaner' }),
      task({ id: 'demo-t2', kind: 'cleaning_issue', title: 'Demo: shower drain is slow', priority: 'high', due_at: at(-1, '17:00'), blocks_arrival: true }),
      task({ id: 'demo-t3', kind: 'work_order', title: 'Demo: replace the hallway bulb', due_at: at(4, '12:00') }),
      task({ id: 'demo-t4', kind: 'guest_follow_up', title: 'Demo: ask Demo Guest One about the late check-out', assignee_id: 'demo-u-2', assignee_label: 'Demo Admin' }),
      task({ source: 'verifier_findings', id: 'V1m:demo', kind: 'verifier', title: 'Demo check: Airbnb block runs past the last guest night', priority: 'high', detail: 'Demo finding. Nothing here is real.' }),
      task({ id: 'demo-t6', title: 'Demo: buy new sponges', detail: 'Two packs.', assignee_id: admin ? 'demo-u-2' : 'demo-u-1', assignee_label: admin ? 'Demo Admin' : 'Demo Cleaner', mine: true, own: true }),
      task({ id: 'demo-t5', title: 'Demo: wash the pool-side cushions', status: 'done', completed_at: at(-1, '10:00') })
    ];
    var mine = function (t) { return t.mine || (!t.assignee_id && t.kind !== 'guest_follow_up' && t.kind !== 'verifier'); };
    return {
      role: r,
      access: { role: r, disabled: false, session_current: true, property_ids: ['demo-property'] },
      user: { id: 'demo-user-' + r, email: 'demo.' + r + '@example.invalid', user_metadata: { display_name: 'Demo ' + r.charAt(0).toUpperCase() + r.slice(1) } },
      home: home, notices: notices,
      tasks: function (includeDone) { return { ok: true, manager: admin, today: today, tasks: all.filter(function (t) { return (includeDone || t.status !== 'done') && (admin || mine(t)); }) }; },
      assignees: { ok: true, staff: [{ user_id: 'demo-u-1', label: 'Demo Cleaner', role: 'cleaner' }, { user_id: 'demo-u-2', label: 'Demo Admin', role: 'admin' }] },
      // 3.10.0 (board R6MPayFor): one waiting pay request, so Pay and expenses and the admin Today show what each line pays for, with its stay dates (made-up rows)
      // 3.10.0 run 2: a paid request for the Paid list, as staff_pay_history_v1 gives it (its cleaning-fee expense row, dx2, is then the same pay and not shown twice)
      paidReq: function () { return { id: 'demo-req-0', ref: 'PR-DEMO-0', status: 'paid', payee_name: 'Demo Cleaner', total: 1200, created_at: at(-2, '09:10'), paid_at: at(-1, '10:30'), paid_by_name: 'Demo Admin', has_qr: true, has_proof: true,
        lines: [{ kind: 'clean', date: d(-9), type: 'turnover', description: 'Turnover clean', amount: 1200, transport: 75, checkin_date: d(-12), checkout_date: d(-9) }] }; },
      // missing_report_nudge (3.10.0 run 2): Demo Guest Zero's check-out has no report, so the demo shows the nudge and its Send the report button
      missing: [{ checkout_date: d(-5), checkin_date: d(-8) }],
      payReq: function () { return { id: 'demo-req-1', ref: 'PR-DEMO-1', status: 'requested', payee_name: 'Demo Cleaner', total: 1150, created_at: at(0, '09:40'), has_qr: true, has_proof: false,
        lines: [{ kind: 'clean', date: d(-1), type: 'turnover', description: 'Turnover clean', amount: 575, transport: 75, checkin_date: d(-4), checkout_date: d(-1) },
          { kind: 'clean', date: d(-2), type: 'mid_stay', description: 'Mid-stay clean', amount: 500, transport: 0, checkin_date: null, checkout_date: null },
          { kind: 'claim', date: d(-1), description: 'Dish soap and sponges', amount: 75, receipt_path: 'demo/receipt.jpg' }] }; },
      rates: { ok: true, today: today,
        in_force: { effective_from: d(-90), regular_rate: 400, general_rate: 800, transport_rate: 100, note: 'Demo rate' },
        next: { effective_from: d(30), regular_rate: 420, general_rate: 840, transport_rate: 100, note: 'Demo rate change' },
        history: [{ effective_from: d(30), regular_rate: 420, general_rate: 840, transport_rate: 100, note: 'Demo rate change' }, { effective_from: d(-90), regular_rate: 400, general_rate: 800, transport_rate: 100, note: 'Demo rate' },
          { effective_from: d(-400), regular_rate: 350, general_rate: 700, transport_rate: null, note: 'Demo first rate' }] },
      signin: [{ label: 'Demo Cleaner', handle: 'demo.cleaner@staff.cascade.invalid', kind: 'pin' }, { label: 'Demo Supplies', handle: 'demo.supplies@staff.cascade.invalid', kind: 'pin' }, { label: 'Demo Admin', handle: 'demo.admin@example.invalid', kind: 'password' }, { label: 'Demo Owner', handle: 'demo.owner@example.invalid', kind: 'password' }],
      pay: { ok: true, reports_owed: [{ date: '2026-10-14', ref: 'DEMO0002', status: 'paid' }, { date: '2026-10-17', ref: 'DEMO0002', status: 'paid' }, { date: '2026-10-19', ref: 'DEMO0002', status: 'paid' }], sessions: [{ id: 'demo-s1', date: d(-3), type: 'turnover', base: 400, transport: 100, guest: 'Demo Guest Zero' }, { id: 'demo-s2', date: d(-1), type: 'deep_clean', base: 800, transport: null }],
        claims: [{ id: 'demo-c1', date: d(-2), description: 'Demo: dish soap for the kitchen', amount: 35 }], missing_reports: [d(-6)], advance: [{ checkout_date: d(0), base: 400, transport: 100 }, { checkout_date: d(1), base: 400, transport: null }],
        requests: [{ total: 450, ref: 'CASCADE-DEMO001', created_at: d(-9) + 'T10:00:00Z', status: 'paid', paid_at: d(-8) + 'T10:00:00Z' }] },
      stay: { guest_name: 'Demo Guest One', checkin: d(-1), checkout: d(2) },
      kpi: kpiFixture(r, today),
      items: [['d1', 'Toilet paper', 'Bathroom', 'rolls', true, null], ['d2', 'Hand soap', 'Bathroom', 'bottles', true, null], ['d3', 'Water bottles', 'Kitchen', 'bottles', true, 2], ['d4', 'Coffee sachets', 'Kitchen', 'sachets', true, 2], ['d5', 'Garbage bags', 'Cleaning', 'pcs', true, null], ['d6', 'Bath towels', 'Linen', 'pcs', false, null]]
        .map(function (x) { return { id: x[0], name: x[1], category: x[2], unit: x[3], consumable: x[4], active: true, qty: 12, guestQty: x[5], usagePerTurnover: x[0] === 'd6' ? 2 : null }; }), // board 9: water and coffee are left for guests, 2 each; towels follow their use
      // Extra items requested (boards Admin and 11): one from the cleaner, one guest request an admin put down (Airbnb chat), both for the next stay
      ireqs: [{ id: 'demo-r1', stay_key: 'demo-stay-2', requester_name: 'Demo Cleaner', requester_role: 'cleaner', items: [{ item_id: 'd6', name: 'Bath towels', qty: 1 }], note: '', status: 'open', created_at: today + 'T01:14:00Z', source: 'staff', channel: null },
        { id: 'demo-r2', stay_key: 'demo-stay-2', requester_name: 'Demo Owner', requester_role: 'owner', items: [{ item_id: null, name: 'Chocolates', qty: 2 }], note: '', status: 'open', created_at: today + 'T02:30:00Z', source: 'guest', channel: 'airbnb' }]
    };
  }
  // s134: expenses_screen_v1 as the contract says (SPEC 6). p_limit 0 is the summary only (the Today card). Memory only: nothing is ever saved.
  function expensesFixture(today, args) {
    var d = function (n) { return CS.addDays(today, n); }, ym = today.slice(0, 7), month = ym + '-01', summary = !!(args && args.p_limit === 0);
    var rows = [
      { id: 'dx1', date: d(0), amount: '540.00', category: 'supplies', label: 'Supplies', payee: 'Sample hardware', notes: 'Light bulbs and tape', status: 'confirmed', chip: 'receipt', has_receipt: true, locked: false, amount_locked: false, stock: null, lookalike_id: null, created_at: d(0) + 'T02:00:00Z', receipt_ref: { kind: 'txn', id: 'dx1', mime: 'image/jpeg' }, receipt_can: { add: false, replace: true, remove: true } },
      { id: 'dx2', date: d(-1), amount: '1200.00', category: 'cleaning', label: 'Cleaning', payee: 'Sample cleaner', notes: 'Pay request PR-DEMO-0.', source: 'cleaner_fee', status: 'confirmed', chip: 'staff_pay', has_receipt: false, locked: true, amount_locked: true, stock: null, lookalike_id: null, created_at: d(-1) + 'T02:00:00Z', receipt_ref: null, receipt_can: { add: false, replace: false, remove: false } },
      { id: 'dx3', date: d(-2), amount: '3420.00', category: 'supplies', label: 'Supplies', payee: 'Sample market', notes: 'Stock bought', status: 'confirmed', chip: 'stock', has_receipt: false, locked: false, amount_locked: true, stock: { lines: 4, items: 4 }, lookalike_id: null, created_at: d(-2) + 'T02:00:00Z', receipt_ref: null, receipt_can: { add: true, replace: false, remove: false } },
      { id: 'dx4', date: d(-3), amount: '540.00', category: 'supplies', label: 'Supplies', payee: 'Sample hardware', notes: 'Light bulbs and an extension cord', status: 'pending_review', chip: 'telegram', has_receipt: false, locked: false, amount_locked: false, stock: null, lookalike_id: 'dx1', created_at: d(-3) + 'T02:00:00Z', receipt_ref: null, receipt_can: { add: true, replace: false, remove: false } },
      { id: 'dx5', date: d(-4), amount: '1850.00', category: 'utilities', label: 'Utilities', payee: 'Demo power company', notes: 'Electric bill', status: 'confirmed', chip: 'bill', has_receipt: true, locked: true, amount_locked: true, stock: null, lookalike_id: null, created_at: d(-4) + 'T02:00:00Z', receipt_ref: { kind: 'bill', id: 'demo-bill-1', mime: 'image/jpeg' }, receipt_can: { add: false, replace: false, remove: false } },
      { id: 'dx6', date: d(-5), amount: '800.00', category: 'supplies', label: 'Supplies', payee: 'Demo shop', notes: 'Cleaning supplies, some items not priced', status: 'pending_review', chip: 'stock', has_receipt: false, locked: false, amount_locked: true, stock: { lines: 3, items: 3 }, s134_incomplete: true, lookalike_id: null, lookalike: null, created_at: d(-5) + 'T02:00:00Z', receipt_ref: null, receipt_can: { add: false, replace: false, remove: false } }];
    // newest first by (created_at, id), the cursor the server pages on (p_before + p_before_id)
    rows.sort(function (a, b) { return a.created_at === b.created_at ? (a.id < b.id ? 1 : -1) : (a.created_at < b.created_at ? 1 : -1); });
    var paged = args && args.p_before ? rows.filter(function (r) { return r.created_at < args.p_before || (r.created_at === args.p_before && (!args.p_before_id || r.id < args.p_before_id)); }) : rows, lim = args && args.p_limit > 0 ? args.p_limit : 100, more = paged.length > lim;
    rows = paged.slice(0, lim).map(function (r) { var bill = r.chip === 'bill'; // s143: who paid, how, the period a bill covers and a plain title
      return Object.assign({}, r, { title: bill ? 'Electricity bill' : r.notes, by: bill ? 'Zz Finance' : 'Zz Cleaner', method: bill ? 'gcash' : null, covers: bill ? { from: CS.addDays(r.date, -35), to: CS.addDays(r.date, -4) } : null }); });
    var cats = [{ slug: 'supplies', label: 'Supplies' }, { slug: 'cleaning', label: 'Cleaning' }, { slug: 'utilities', label: 'Utilities' }, { slug: 'maintenance', label: 'Maintenance' }, { slug: 'other', label: 'Other' }];
    return { ok: true, month: month, total: 7010, count: 4, prev_total: 41200, basis: 47413, basis_months: [d(-90).slice(0, 7), d(-30).slice(0, 7)], pending: { count: 2, total: 1340 }, pending_all: { count: 2, total: 1340 },
      by_category: [{ category: 'supplies', label: 'Supplies', txn_type: 'expense', total: 3960, count: 2 }, { category: 'utilities', label: 'Utilities', txn_type: 'expense', total: 1850, count: 1 }, { category: 'cleaning', label: 'Cleaning', txn_type: 'expense', total: 1200, count: 1 }],
      rows: summary ? [] : rows, unpriced: { count: 0, items: [] }, unlinked: 2, categories: cats, can_write: true, more: summary ? false : more };
  }
  // s110: kpi_tab_v1 as the contract says. The admin key is ABSENT for every role but owner and admin (demo has no finance view).
  function kpiFixture(r, today) {
    var k = { ok: true, month: today.slice(0, 7) + '-01',
      // s111 rev 2: use per DAY between readings; nights booked from the calendar (same 22 as the Admin occupancy below)
      utility: { kwh_month: 412, kwh_per_day: 13.7, m3_month: 13.2, m3_per_day: 0.44, nights_booked: 22, nights_in_month: 30,
        last_reading: { recorded_at: today + 'T02:00:00Z', delta_kwh: 38.2, days: 3, kwh_per_day: 12.7, delta_m3: 1.3, m3_per_day: 0.43, flag: null },
        per_stay: [[14.2, 0.45, 3], [18.4, 0.52, 2], [12.6, 0.38, 4], [24.1, 0.7, 1], [16, 0.5, 3], [13.3, 0.41, 5], [15.1, 0.47, 2], [12.7, 0.43, 3]].map(function (v, i) { var d = CS.addDays(today, -3 * (7 - i)); return { checkout_date: d, from: CS.addDays(d, -v[2]), to: d, recorded_at: d + 'T04:00:00Z', days: v[2], kwh: Math.round(v[0] * v[2] * 10) / 10, kwh_per_day: v[0], m3: Math.round(v[1] * v[2] * 100) / 100, m3_per_day: v[1] }; }),
        per_month: [[38, 1.2, 4], [41, 1.3, 5], [36, 1.1, 3], [0, 0, 0], [44, 1.4, 6], [39, 1.2, 4], [146, 1.5, 2], [42, 1.3, 4], [0, 0, 0], [40, 1.2, 5], [45, 1.32, 4], [41, 1.3, 5]] // s113: per stay over about 3 nights; one outlier month (146 kWh, a meter misread) to show the outlier marker
          .map(function (v, i, all) { var m = new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1 - (all.length - 1 - i), 1)); return { month: m.toISOString().slice(0, 7), stays: v[2], kwh: v[0] ? v[0] * v[2] : null, m3: v[1] ? Math.round(v[1] * v[2] * 100) / 100 : null, kwh_per_stay: v[0] || null, m3_per_stay: v[1] || null, kwh_per_day: v[0] ? (v[0] > 100 ? 13.6 : Math.round(v[0] / 3 * 10) / 10) : null, m3_per_day: v[1] ? Math.round(v[1] / 3 * 100) / 100 : null }; }),
        brownouts: { count: 2, hours: 9 }, water_cuts: { count: 1, hours: 5 }, internet_cuts: { count: 1, hours: 2 } },
      inventory: { low_now: 5, restocks_month: 3, turnovers_month: 9,
        per_turnover: [{ item_id: 'd1', name: 'Toilet paper', used_per_turnover: 2.1, usual: 2 }, { item_id: 'd3', name: 'Water bottles', used_per_turnover: 4.6, usual: 4 }, { item_id: 'd4', name: 'Coffee sachets', used_per_turnover: 3, usual: 4 }],
        runs_out: [{ item_id: 'd2', name: 'Hand soap', days_left: 4 }, { item_id: 'd5', name: 'Garbage bags', days_left: 21 }] } };
    if (r === 'owner' || r === 'admin') k.admin = { rate: { php_per_kwh: 11.25, effective_from: CS.addDays(today, -20), source: 'auto', source_url: 'https://www.facebook.com/socoteco2.EC/' }, last_reading_cost: 429.75, kpi_source: 'ledger', kpi_ledger_from: today.slice(0, 7), month_kwh_cost: 4635, supplies_month: 4950, supply_cost_per_turnover: 550, cleaning_pay_month: 6300,
      net_month: 38420, revenue_month: 61900, costs_month: 23480, occupancy: 0.73, sold_nights: 22, sellable_nights: 30, adr: 2814, direct_share: 0.41,
      target: { net_target: 30000, costs_basis: 24100, revenue_needed: 54100, adr: 2814, nights_in_month: 30, nights_on_books: 22, needed_occupancy: 0.64, needed_adr: 2459, set_by: null, set_at: CS.addDays(today, -6) + 'T03:00:00Z' } };
    s127(k, r, today);
    return k;
  }
  // s127: utility bills, usage by month and by guest, as the contract says (docs/s127/CONTRACT.md). Invented names, hand-set numbers at the demo rate of 11.25. Money only in `admin`.
  function cycleOf(today) { // the 21st to the 21st that holds today
    var m0 = today.slice(0, 8) + '01', from = +today.slice(8, 10) >= 21 ? today.slice(0, 8) + '21' : CS.addDays(m0, -1).slice(0, 8) + '21', to = +today.slice(8, 10) >= 21 ? CS.addDays(m0, 31).slice(0, 8) + '21' : today.slice(0, 8) + '21';
    return { from: from, to: to, dim: CS.daysBetween(from, to), last: CS.addDays(today, -1) };
  }
  function s127(k, r, today) {
    var cy = cycleOf(today), days = Math.max(1, CS.daysBetween(cy.from, cy.last)), mk = function (n) { return new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1 + n, 1)).toISOString().slice(0, 7); };
    var KWH = [372, 380, null, 349, 380, 338], M3 = [5.9, 5.8, null, 6.2, 8.9, 5.5], chg = function (a, i) { for (var j = i - 1; j >= 0; j--) if (a[j] != null) return a[i] != null ? Math.round((a[i] / a[j] - 1) * 100) : null; return null; };
    k.utility.usage_months = KWH.map(function (v, i) { var now = i === KWH.length - 1; return { month: mk(i - (KWH.length - 1)), kwh: v, m3: M3[i], kwh_change_pct: chg(KWH, i), m3_change_pct: chg(M3, i), forecast: now, kwh_so_far: now ? 214 : null, m3_so_far: now ? 3.5 : null }; });
    // per guest night (Addendum 1): hand-set guest nights, the current month over what is used so far, the change against the previous month that has a figure
    var GN = [19, 21, 0, 21, 22, 12];
    var perN = function (a, so, dp) { return a.map(function (v, i) { var u = i === a.length - 1 ? so : v; return u != null && GN[i] > 0 ? Math.round(u / GN[i] * Math.pow(10, dp)) / Math.pow(10, dp) : null; }); };
    var PK = perN(KWH, 214, 1), PM = perN(M3, 3.5, 2);
    k.utility.usage_months.forEach(function (m, i) { m.guest_nights = GN[i]; m.kwh_per_night = PK[i]; m.m3_per_night = PM[i]; m.kwh_night_change_pct = chg(PK, i); m.m3_night_change_pct = chg(PM, i); });
    if (!k.admin) return;
    var stay = function (n, name, tier, nights, kwh, m3, path, box) { return { from: CS.addDays(CS.addDays(today, -n), -nights), to: CS.addDays(today, -n), nights: nights, kwh: kwh, m3: m3, cost_php: Math.round(kwh * 1125) / 100, guest_name: name, tier: tier, id_photo_path: path, id_face_box: box }; };
    var box = { x: 0.08, y: 0.29, w: 0.222, h: 0.355, src: 'v' }; // the head on the demo ID with 35% on every side, as the server stores it
    k.admin.bills = {
      electric: { cycle_from: cy.from, cycle_to: cy.to, days: days, days_in_cycle: cy.dim, kwh: 383, rate: 11.25, fixed_php: 5.6, so_far_php: 4314.35, forecast_kwh: 409, forecast_php: 4606.85, per_day_kwh: 13.2, per_day_php: 148.5, last_reading_at: cy.last + 'T02:00:00Z' },
      water: { cycle_from: cy.from, cycle_to: cy.to, days: days, m3: 7.2, so_far_php: 212, forecast_m3: 7.7, forecast_php: 212, per_day_m3: 0.25, min_php: 212, min_m3: 10, next_php: 23.05, next_upto: 20 } };
    k.admin.rate.checked_at = today + 'T01:00:00Z'; k.admin.rate.effective_from = today.slice(0, 8) + '01'; k.admin.rate_year_avg = 10.78;
    k.admin.rate_history = [11.25, 11.8, 11.65, 9.59, 11.16, 10].map(function (v, i, a) { return { month: mk(-i), php_per_kwh: v, change_pct: i < a.length - 1 ? Math.round((v / a[i + 1] - 1) * 1000) / 10 : null }; });
    k.admin.water_rate = { min_php: 212, min_m3: 10, next_php: 23.05, next_upto: 20, source_url: 'https://gensanwater.gov.ph/water-rates/' };
    k.admin.stays = [stay(1, 'Demo Guest One', 'returning', 1, 10, 0.11, 'demo/id-1', box), stay(2, 'Demo Guest Two', 'vip', 1, 11, 0.21, 'demo/id-1', box), stay(6, 'Demo Guest Three', null, 2, 37, 0.72, 'demo/id-1', null), stay(8, 'Demo Guest Four', 'regular', 4, 37, 0.22, null, null), stay(12, 'Demo Guest Five', null, 3, 25, 0.57, null, null)];
  }

  // s130: the demo notes, one source for the guest card (build), the Edit notes screen (G_guests) and Add guest details. g1 is legacy free text with line breaks; g2 has 8 notes:
  // every level, a suggestion, an addressed note and a long one.
  function noteSeed(today) {
    var d = function (n) { return CS.addDays(today, n); };
    return {
      g1: ['Likes the room cool, AC at 24', 'Allergic to feather pillows, please use the foam ones', 'Arriving late on the first night, around 10 pm'].join('\n'),
      g2: CS.serializeNotes([
        { date: d(-100), mark: 3, text: 'Severe shellfish allergy. No seafood snacks in the welcome tray.' },
        { date: d(-20), mark: 2, text: 'Asked for the quiet side: switch the hallway light off by 9 pm.' },
        { date: d(-20), mark: 2, suggestion: true, text: 'A full-length mirror near the door would help.' },
        { date: d(-100), mark: 1, text: 'Likes two extra pillows and the AC at 24.' },
        { date: d(-20), mark: 0, text: 'Arrived late, around 10 pm. Self check-in went fine.' },
        { date: d(-100), mark: 0, text: 'Travels for work, usually three nights. Books direct after the first Airbnb stay and pays by GCash when booking.' },
        { date: d(-200), mark: 0, text: 'First stay. Left the unit very tidy.' },
        { date: d(-200), mark: 0, suggestion: true, text: 'The shower drain was slow.', addressed: true, addressedOn: d(-100) }
      ])
    };
  }

  // ---- the stand-in for the Supabase client: same four calls the pages make, answered from the fixtures ---------------------------
  var WRITES = ['admin_save_transaction_v2', 'expense_void_v1', 'expense_receipt_set_v1', 'admin_review_transaction_v1', 'calendar_day_flag_set_v1', 'calendar_day_flag_clear_v1', 'ack_verifier_finding_v1', 'accept_verifier_finding_v1', 'task_set_done_v1', 'task_add_reminder_v1', 'task_own_save_v1', 'task_own_delete_v1', 'admin_add_pay_rate_v1', 'ops_notice_add_v1', 'ops_notice_close_v1',
    'record_inventory_usage', 'record_inventory_receipt_v1', 'inventory_receipt_undo_v1', 'inventory_receipt_cancel_v1', 'inventory_item_photo_set_v1', 'utility_rate_set_v1', 'admin_resolve_report_block_v1', 'admin_request_meter_resend_v1', 'kpi_target_set_v1']; // s110: stock, rate and meter-check writes say "nothing was saved"
  var clone = function (x) { return JSON.parse(JSON.stringify(x)); };
  function admin_(v) { return v === 'owner' || v === 'admin'; }
  function RCPT() { var m = /[?&]rcpt=(\w+)/.exec(root.location && root.location.search || ''); return m ? m[1] : ''; }
  function EARLIER(X) { return { kind: 'item', waiting: false, vendor: 'Sample Mart', purchased_on: X.home.today, added_at: X.home.today + 'T01:10:00Z', added_by: 'Demo Admin', items: [{ name: 'Hand soap', units: 2, unit: 'bottles' }, { name: 'Toilet paper', units: 24, unit: 'rolls' }] }; }
  function client(role, now, empty) {
    if (role === 'laundry') role = 'supplies'; // 3.9.0: the old role name
    var demoOff = {}, demoVer = 1, DEMO_STAY = { 'demo-stay-1': [['demo-c0', 'Demo Guest One', 'adult'], ['demo-c1', 'Demo Companion One', null], ['demo-c2', 'Demo Companion Two', 'child']],
      'demo-stay-2': [['demo-c3', 'Demo Lead Guest', 'adult'], ['demo-c4', 'Demo Companion Three', 'adult'], [null, 'Demo Guest Two', null]] }; // 3.11.0: who is on the demo stays, and who is switched off
    var doorSaid = {}; // the door code answers, memory only
    var view = VIEWS.indexOf(role) >= 0 ? role : 'owner', D = function () { return build(view, now, empty == null ? emptyFrom(root.location && root.location.search) : empty); }, doneSet = {}, demoQr = { 'demo-u-1': { label: 'MariBank', qr: '00020101021127630012com.p2pqrpay0111ZZTESTPHZZZ020899964403031699900001111240215204601653036085802PH5912DEMO CLEANER6009DEMO CITY6304437D' }, 'demo-u-3': { label: 'GCash', qr: '00020101021127630012com.p2pqrpay0111ZZTESTPHZZZ020899964403031699900001111277185204601653036085802PH5913DEMO SUPPLIES6009DEMO CITY63048F5F' } }, v7m = {}, v7room = {}, gnDone = {}, gnPass = {}, spDone = {}, acked = {}, closed = {}; // doneSet: this page load only, so a task marked done leaves the list and Undo brings it back, like the live app
    var done = function (data) { return Promise.resolve({ data: clone(data), error: null }); };
    // s127: the bills of the demo. Invented names and numbers, kept in memory for this page load. Refusals can be seen: a second payment with the same demo screenshot is a duplicate,
    // and an amount more than a quarter away from the estimate asks once. Owner, admin and finance may pay; only owner and admin may edit.
    var BS = (/[?&]bills=([ABC])(?:&|$)/.exec(String(root.location && root.location.search || '')) || [0, ''])[1], assumed = { electric: BS !== 'B', water: BS === 'C' }, rdate = {}, usedShot = {};
    // s143: a reading date is the day on the paper bill. addMonths keeps the anchor day and clamps at month end (31 Jan -> 28 Feb).
    var addMonths = function (iso, n) { var y = +iso.slice(0, 4), m = +iso.slice(5, 7) - 1, d = +iso.slice(8, 10), last = new Date(Date.UTC(y, m + n + 1, 0)).getUTCDate(); return new Date(Date.UTC(y, m + n, Math.min(d, last))).toISOString().slice(0, 10); };
    var mSince = function (today) { var c = cycleOf(today); return new Date(Date.UTC(+c.from.slice(0, 4), +c.from.slice(5, 7) - 2, 21)).toISOString().slice(0, 10); }; // the day the open cycle began (the older demo's "since")
    // s143: ?bills=A|B|C reproduces the three frames of the mockup (tests/fixtures/s143_today_bills_new.json) whatever the demo date: the cycle, the last bills, the paid days and the so-far figures are the frame's own.
    var FRAMES = { A: { to: '2026-11-21', per: '2026-11', est: { electric: 4269.51, water: 212 }, use: { electric: 331, water: 0 }, so: { electric: [310, 26], water: [212, 0] }, paidOn: { water: '2026-11-25' }, due: { electric: 27, water: 30, internet: 28, netflix: 25 }, lr: '2026-11-25T10:00:00+00:00' },
      B: { to: '2026-11-21', per: '2026-11', est: { electric: 4269.51, water: 212 }, use: { electric: 331, water: 0 }, so: { electric: [1520, 126], water: [212, 4.1] }, paidOn: { electric: '2026-11-27', water: '2026-11-25', internet: '2026-11-28', netflix: '2026-11-25' }, paid: { electric: 4270 }, due: { electric: 27, water: 30, internet: 28, netflix: 25 }, lr: '2026-12-01T09:00:00+00:00' },
      C: { to: '2026-12-21', per: '2026-12', est: { electric: 3980, water: 212 }, use: { electric: 334, water: 3.4 }, so: { electric: [180, 15], water: [212, 0.6] }, paidOn: {}, due: { electric: 27, water: 27, internet: 28, netflix: 25 }, lr: '2026-12-23T09:00:00+00:00' } }, FR = BS ? FRAMES[BS] : null;
    var mTo = function (kind, today) { return rdate[kind] || (FR ? FR.to : mSince(today)); };
    var bills = null, mayPay = view === 'owner' || view === 'admin' || view === 'finance', mayEdit = view === 'owner' || view === 'admin';
    var SCHED = { electric: { label: 'Electricity', payee_name: 'Zz Power Co', number_label: 'Account number', number: 'Account ••••••', note: 'Electricity', amount_php: null, remind_day: 27, amount_fixed: false },
      water: { label: 'Water', payee_name: 'Zz Water Co', number_label: 'Account number', number: 'Account ••••••', note: 'Water', amount_php: null, remind_day: 28, amount_fixed: false },
      internet: { label: 'Internet', payee_name: 'Zz Internet Co', number_label: 'GCash number', number: '09•• ••• ••••', note: 'Internet', amount_php: 1500, remind_day: 27, amount_fixed: true },
      netflix: { label: 'Streaming', payee_name: 'Zz Stream Co', number_label: 'Account number', number: 'Account ••••••', note: 'Streaming', amount_php: 449, remind_day: 10, amount_fixed: true } };
    var me = 'Demo ' + view.charAt(0).toUpperCase() + view.slice(1);
    function seedBills(today) {
      if (bills) return bills; var ago = new Date(Date.parse(today + 'T04:00:00Z') - 10 * 86400000).toISOString();
      var mk = function (id, kind, est, due, isEst, o) { return Object.assign({ id: 'demo-bill-' + id, kind: kind, label: SCHED[kind].label, period: (kind === 'electric' || kind === 'water' ? cycleOf(today).from : today).slice(0, 7), status: 'due', estimate_php: est, paid_php: null, is_estimate: isEst, due_day: due, paying_by_name: null, paid_by_name: null, paid_at: null }, o || {}); };
      var list = [mk('e', 'electric', 2140, 27, true), mk('w', 'water', 430, 30, true, { status: 'paying', paying_by_name: 'Zz Payer' }), mk('i', 'internet', 1500, 28, false), mk('n', 'netflix', 449, 10, false, { status: 'paid', paid_php: 449, paid_by_name: 'Zz Finance', paid_at: ago })];
      var pay = function (b) { b.status = 'paid'; b.paying_by_name = null; b.paid_php = b.estimate_php; b.paid_by_name = 'Zz Finance'; b.paid_at = ago; };
      var unpay = function (b) { b.status = 'due'; b.paying_by_name = null; b.paid_php = null; b.paid_by_name = null; b.paid_at = null; };
      if (BS === 'A') { list.forEach(unpay); pay(list[1]); } if (BS === 'B') list.forEach(pay);
      if (BS === 'C') list.forEach(unpay);
      list.forEach(function (b) { b.paid_on = b.paid_at ? b.paid_at.slice(0, 10) : null; if (b.kind === 'electric' || b.kind === 'water') { b.to = mTo(b.kind, today); b.from = addMonths(b.to, -1); b.to_assumed = assumed[b.kind]; } else { b.from = null; b.to = null; b.to_assumed = false; } });
      if (FR) list.forEach(function (b) { b.period = FR.per; b.due_day = FR.due[b.kind]; if (FR.est[b.kind] != null) b.estimate_php = FR.est[b.kind]; if (b.status === 'paid') { b.paid_php = FR.paid && FR.paid[b.kind] != null ? FR.paid[b.kind] : b.estimate_php; b.paid_on = FR.paidOn[b.kind] || b.paid_on; b.paid_at = b.paid_on + 'T04:00:00Z'; } });
      return (bills = list);
    }
    function ent(b) { return Object.assign({}, b, { can_pay: mayPay && (b.status === 'due' || (b.status === 'paying' && b.paying_by_name === me)) }); }
    function billList(today) { return seedBills(today).map(ent); }
    function billCall(name, a, today) {
      var list = seedBills(today), b = list.filter(function (x) { return x.id === a.p_bill_id; })[0];
      if (/^bill_pay_|^bill_proof/.test(name)) { if (!mayPay) return { ok: false, reason: 'not_authorized' }; if (!b) return { ok: false, reason: 'not_found' }; }
      if (name === 'bill_proof_v1') return b.status === 'paid' ? { ok: true, path: 'demo/proof.jpg' } : { ok: false, reason: 'no_proof' };
      if (name === 'bill_pay_open_v1') {
        if (b.status === 'paid') return { ok: false, reason: 'already_paid', bill: ent(b) }; if (b.status === 'paying' && b.paying_by_name !== me) return { ok: false, reason: 'paying_by_other', name: b.paying_by_name };
        b.status = 'paying'; b.paying_by_name = me; var sc = SCHED[b.kind], month = new Date(b.period + '-01T00:00:00Z').toLocaleString('en-US', { month: 'long', timeZone: 'UTC' });
        var meterB = b.kind === 'electric' || b.kind === 'water';
        return { ok: true, bill: Object.assign(ent(b), { reading_date: meterB ? b.to : null, reading_date_assumed: meterB ? b.to_assumed : false }), pay: { payee_name: sc.payee_name, number_label: sc.number_label, number: sc.number, note: sc.note + ', ' + month, amount_php: b.estimate_php, amount_editable: b.is_estimate, method_default: 'gcash' }, can_edit: mayEdit };
      }
      if (name === 'bill_pay_cancel_v1' || name === 'bill_pay_skip_v1') {
        if (b.status === 'paid') return { ok: false, reason: 'already_paid' }; if (b.status === 'paying' && b.paying_by_name !== me) return { ok: false, reason: 'not_payer', name: b.paying_by_name }; toast(NOTE);
        if (name === 'bill_pay_skip_v1') bills = bills.filter(function (x) { return x !== b; }); else { b.status = 'due'; b.paying_by_name = null; } return { ok: true, bill: ent(b) };
      }
      if (name === 'bill_pay_settle_v1') {
        var p = a.p_proof || {}; if (b.status === 'paid') return { ok: false, reason: 'already_paid', bill: ent(b) }; if (b.paying_by_name !== me) return { ok: false, reason: 'not_payer', name: b.paying_by_name };
        var meter = b.kind === 'electric' || b.kind === 'water', today1 = CS.manilaToday(), prev = CS.addDays(today1, -40);
        if (p.paid_on != null && (!/^\d{4}-\d{2}-\d{2}$/.test(p.paid_on) || p.paid_on > today1 || (meter && p.paid_on < (p.reading_date || b.to || '')))) return { ok: false, reason: 'paid_on_invalid' };
        if (p.method != null && ['gcash', 'bank', 'cash', 'card', 'other'].indexOf(p.method) < 0) return { ok: false, reason: 'bad_method' };
        if (meter && !p.reading_date && b.to_assumed) return { ok: false, reason: 'reading_date_required' }; if (meter && p.reading_date && (!/^\d{4}-\d{2}-\d{2}$/.test(p.reading_date) || p.reading_date > today1 || p.reading_date <= prev)) return { ok: false, reason: 'reading_date_invalid' };
        if (!(p.amount > 0)) return { ok: false, reason: 'bad_amount' }; if (usedShot[p.sha256]) return { ok: false, reason: 'duplicate_proof' };
        if ((p.amount < b.estimate_php * 0.5 || p.amount > b.estimate_php * 2) && p.confirmed !== true) return { ok: false, reason: 'confirm_amount', read: p.amount, estimate_php: b.estimate_php };
        usedShot[p.sha256] = 1; b.status = 'paid'; b.paid_php = p.amount; b.paid_by_name = me; b.paid_at = new Date().toISOString(); b.paid_on = p.paid_on || today1; b.method = p.method || null; if (meter && p.reading_date) { b.to = p.reading_date; b.to_assumed = false; assumed[b.kind] = false; rdate[b.kind] = p.reading_date; } toast(NOTE); return Object.assign({ ok: true, bill: ent(b), paid_php: p.amount }, meter && p.reading_value != null && Math.abs(p.reading_value - (b.kind === 'electric' ? 4655 : 48)) > (b.kind === 'electric' ? 30 : 3) ? { reading_warn: true } : {});
      }
      if (!mayEdit) return { ok: false, reason: 'not_authorized' }; var c = SCHED[a.p_kind]; if (!c) return { ok: false, reason: 'bad_kind' };
      if (name === 'bill_schedule_get_v1') return Object.assign({ ok: true, kind: a.p_kind }, c);
      var keys = Object.keys(a.p_patch || {}), bad = keys.filter(function (k) { return ['payee_name', 'number', 'note', 'amount_php', 'remind_day'].indexOf(k) < 0; })[0]; if (bad) return { ok: false, reason: 'bad_key', key: bad };
      var rd = a.p_patch.remind_day; if (rd != null && !(rd >= 1 && rd <= 28)) return { ok: false, reason: 'bad_value', key: 'remind_day' };
      keys.forEach(function (k) { c[k] = a.p_patch[k]; }); toast(NOTE); return { ok: true, kind: a.p_kind, changed: keys };
    }
    // s143: bill_reading_set_v1, the contract's refusals and shapes (tests/fixtures/s143_pay_open.json reading_set). The target is the oldest bill of the kind that is not paid; none open = a new cycle row.
    function readingSet(a, today) {
      if (!mayPay) return { ok: false, reason: 'not_authorized' }; if (a.p_kind !== 'electric' && a.p_kind !== 'water') return { ok: false, reason: 'bad_kind' };
      var list = seedBills(today), open = list.filter(function (x) { return x.kind === a.p_kind && x.status !== 'paid'; })[0], d = a.p_reading_date, from = open ? open.from : mTo(a.p_kind, today);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d || ''))) return { ok: false, reason: 'reading_date_invalid', before: today };
      if (d > today) return { ok: false, reason: 'reading_date_invalid', before: today }; if (d <= from) return { ok: false, reason: 'reading_date_invalid', after: from };
      if (a.p_reading_value != null && !(Number(a.p_reading_value) >= 0)) return { ok: false, reason: 'reading_value_invalid' };
      var est = Math.round((a.p_kind === 'electric' ? 4270 : 212) * Math.max(1, CS.daysBetween(from, d)) / 30), out = { ok: true, bill_id: open ? open.id : 'demo-bill-new-' + a.p_kind, period: d.slice(0, 7), from: from, to: d, estimate_php: est, next_reading: addMonths(d, 1), reading_warn: null, preview: a.p_preview === true };
      if (a.p_preview === true) return out;
      if (!open) { open = { id: out.bill_id, kind: a.p_kind, label: SCHED[a.p_kind].label, period: out.period, status: 'due', estimate_php: est, paid_php: null, is_estimate: true, due_day: 27, paying_by_name: null, paid_by_name: null, paid_at: null, paid_on: null, from: from }; list.push(open); }
      open.to = d; open.to_assumed = false; open.estimate_php = est; open.period = out.period; assumed[a.p_kind] = false; rdate[a.p_kind] = d; toast(NOTE); return out;
    }
    var ownGone = {}; // 3.11.23: own tasks deleted in this demo
    var unCmds = []; // unit control in this demo: memory only, the made-up unit does it at once
    function UN_cmd(a) {
      if (!admin_(view)) return { ok: false, reason: 'not_authorized' };
      unCmds.unshift({ id: unCmds.length + 1, at: Math.floor(Date.now() / 1000), device: a.p_device, action: a.p_action, who: 'Demo Admin', st: /^(aircon|all)$/.test(a.p_device) ? 'sent' : 'done' });
      toast(NOTE); return { ok: true, id: unCmds[0].id };
    }
    function UN_demo() {
      var q = /[?&]unit=(\w+)/.exec((root.location && root.location.search) || ''), st = q ? q[1] : 'occupied', n = Math.floor(Date.now() / 1000), H = 3600, mgr = admin_(view), g = D().home, cg = g.current_guest || {}, ng = g.next_guest || {};
      var at = function (d, t) { return d ? Math.floor(Date.parse(d + 'T' + t + ':00+08:00') / 1000) : null; }, stay = /^(occupied|out|check|power_stay)$/.test(st), net = /^power/.test(st) ? 'power_out' : /^(offline|cloud)$/.test(st) ? st : '';
      if (st === 'guest_in' || st === 'early_in') st = 'ready';
      var offs = /^off(_air|_none|_ok)?$/.test(st) ? st : ''; if (offs) st = 'empty'; // still on after the check-out: ?unit=off, off_air, off_none, off_ok
      if (st === 'not_set_up') return { ok: true, state: st, role: view };
      var o = { ok: true, role: view, state: net || (/^(check|out)$/.test(st) ? 'occupied' : st), stay: stay, check: st === 'check', test: false, at: st === 'no_signal' ? n - 40 * 60 : n - 50, now: n, co: stay ? at(cg.checkout_date, '12:00') : null, next: ng.checkin_date ? { at: at(ng.checkin_date, '14:00'), name: String(ng.guest_name || '').split(' ')[0] } : null,
        net: net ? { since: n - 1.2 * H, until: st === 'power_plan' ? n + 2 * H : null } : null }, live2 = !net && st !== 'no_signal', live = live2 && !stay;
      if (live) Object.assign(o, { since: n - 2 * H, zones: { 1: 'off', 2: 'off', 3: /^(team|somebody)$/.test(st) ? 'on' : 'off', 4: 'off' }, zone_since: { 1: n - 3 * H, 2: n - 3 * H, 3: n - 600, 4: n - 3 * H } });
      if (live || (mgr && stay)) o.doors = { main: { s: st === 'door_open' ? 'on' : 'off' }, gate: { s: 'off' } }; if (live) { o.doors.main.at = n - 1800; o.doors.gate.at = n - 1860; }
      if (offs) o.off = { at: n - 1800, tv: offs === 'off' ? 'on' : offs === 'off_none' ? null : 'off', lamp: 'off', stove: 'off', on: offs === 'off' ? ['tv'] : [], unknown: offs === 'off_none' ? ['tv'] : [], air: offs === 'off_air' ? 'bad' : 'ok', air_at: n - 600, bad_at: n - 600 };
      if (q && q[1] === 'early_in') o.early = true; if (q && /^(guest_in|early_in)$/.test(q[1])) { o.guest_in = true; if (mgr) o.in_at = n - 1800; }
      Object.assign(o, { batt: { lock: /[?&]lock=low/.test((root.location && root.location.search) || '') ? 25 : 40, main: 86, gate: 95 }, cuts: { power: [n - 26 * H, n - 24 * H], net: [0, 0] } }); if (live) Object.assign(o, { room: { t: 28.4, bed: { t: 25.9 } }, pm: 9, on: st === 'team' ? ['lamp'] : [] });
      if (!mgr) return o;
      Object.assign(o, { ctl: { lamp: { s: 'on', w: 4 }, tv: { s: 'on', w: 6, fail: true }, stove: { s: 'off' }, kettle: { s: 'off' }, purifier: { s: stay ? 'on' : 'off' }, air: { cmd: stay ? 'cool_25' : 'aircon_off', at: n - 3000 } },
        can: live2, log: unCmds.concat([{ id: -1, at: n - 900, device: 'lamp', action: 'on', who: 'Demo Admin', st: 'done' }, { id: -2, at: n - 3000, device: 'aircon', action: stay ? 'on' : 'off', who: 'Demo Owner', st: 'sent' }, { id: -3, at: n - 3100, device: 'tv', action: 'off', who: 'Demo Admin', st: 'no_answer' }]).slice(0, 4) });
      unCmds.slice().reverse().forEach(function (c) { var keys = c.device === 'all' ? ['lamp', 'tv', 'stove', 'kettle'] : [c.device];
        keys.forEach(function (k) { if (k !== 'aircon') o.ctl[k] = { s: c.action }; }); if (c.device === 'aircon' || c.device === 'all') o.ctl.air = { cmd: c.action === 'on' ? 'cool_25' : 'aircon_off', at: c.at }; });
      Object.assign(o, { name: stay ? String(cg.guest_name || '').split(' ')[0] : null, room: { t: 28.4, h: 51, bed: { t: 25.9, h: 59 } }, pm: 9, kwh: 2.4, plugs_n: 4, batt: { lock: /[?&]lock=low/.test((root.location && root.location.search) || '') ? 25 : 40, main: 86, gate: 95, keys: 100, lampb: 51, bed: 88 }, online: { gateway: true, bed: true, zone: true, purifier: true, lock: true, vent: false }, cuts: { power: [n - 26 * H, n - 24 * H], net: [0, 0] }, taps: { way: st === 'ready', not_guest: st === 'occupied' },
        plugs: [['fridge', 1.3, 92], ['tv', 0.3, 6], ['stove', 0.7, 0], ['lamp', 0.1, 4]].map(function (p) { return { k: p[0], ok: true, kwh: p[1], w: p[2] }; }), w: 102 });
      if (stay && live2) o.zones = { 1: 'on', 2: 'off', 3: 'off', 4: 'off', tv: 'on' }; if (!stay) o.lux = 0;
      o.last = stay ? { guest: [n - 2400, 'back'], rule: [n - 2420, 'back'], air: [n - 2420, 'cool_25'] } : { guest: [n - 2 * H, 'left'], rule: [n - 2 * H + 60, 'checkout'], air: [n - 3000, 'aircon_off'] };
      if (q && q[1] === 'out') { o.zones = { 1: 'off', 2: 'off', 3: 'off', 4: 'off', tv: 'off' }; o.last = { guest: [n - 3 * H, 'out'], rule: [n - 2.5 * H, 'away'], air: [n - 2.5 * H, 'cool_27'] }; }
      return o;
    }
    // 3.12.0 Unit history: made-up values, the shape of unit_history_v1
    function UH_demo() {
      var n = Math.floor(Date.now() / 1000), H = 3600, day0 = Math.floor((n + 8 * H) / 86400) * 86400 - 8 * H, q = function (v) { return Math.round(v * 10) / 10; };
      var wave = function (t, base, amp) { return q(base + amp * Math.sin((t % 86400) / 86400 * 6.283)); };
      var seq = function (from, to, step, f) { var o = [], t; for (t = from; t <= to; t += step) o.push(f(t)); return o; }, out = n - 2 * H;
      var at = function (hoursAgo) { return n - Math.round(hoursAgo * H); };
      return { ok: true, role: view, now: n, at: n - 60, rate: 12,
        bed: seq(n - 24 * H, n - 600, 1800, function (t) { return [t, wave(t, 27, 2), 58 + t % 7]; }), k10: seq(n - 24 * H, n - 600, 600, function (t) { return [t, wave(t, 28, 2.5)]; }),
        hours: seq(day0 - 6 * 86400, n - H, H, function (t) { return [t, wave(t, 27, 2), 60, wave(t, 28, 2), wave(t, 29, 3), 8 + t % 9000 / 1000 | 0, 90 + t % 11, 228 + t % 5]; }), fc: seq(n + H, n + 30 * H, H, function (t) { return [t, wave(t, 29, 3)]; }),
        days: seq(day0 - 5 * 86400, day0, 86400, function (t) { var k = (t / 86400) % 3; return { t: t, p: { fridge: 1.3, tv: 0.2 + k / 10, stove: 0.5, kettle: 0.4, lamp: 0.1 }, ac: [4 + k, 7 + k * 2, 12 + k * 3], run: 8 + k * 2 }; }),
        ac: [[at(14), at(9)], [at(1.5), at(0.5)]], kit: [[at(20), at(19.6)], [at(7), at(6.4)], [at(2.3), at(2.05)]], tv: [[at(1.4), at(1.4) + 40], [at(0.7), at(0.7) + 25]],
        doors: [[at(8), 'main', 'open'], [at(8) + 40, 'main', 'close'], [out - 20, 'main', 'open'], [out, 'main', 'close'], [out + 30, 'gate', 'open'], [out + 90, 'gate', 'close']].sort(function (a, b) { return a[0] - b[0]; }),
        lock: [[at(8), 'open', 'passcode']], restart: [at(20)],
        rules: [[at(0.6), 'aircon_off', 'unit empty', 0.8], [at(1.5), 'cool_25', 'bed is warm', -1.1], [at(2), 'lamp_off', 'nobody in the room', null], [at(9), 'aircon_off', 'guest out', 0.1], [at(14), 'cool_27', 'night', -0.9]],
        health: [['Door lock', at(0.2), 40], ['Bedside sensor', at(0.1), 88], ['Kitchen sensor', at(0.1), null], ['TV wall sensor', at(0.7), null], ['Air purifier', at(0.05), null], ['Plugs (4 meters)', at(0.05), null], ['Main door contact', out, 86], ['Gate contact', out + 90, 95], ['Lamp button', at(30), 51], ['Wall keys', at(50), 100]] };
    }
    function rpc(name, args) {
      var X = D();
      if (name === 'task_set_done_v1' && args && args.p_id) doneSet[args.p_id] = !!args.p_done; // memory only: nothing is ever saved
      if (name === 'task_own_delete_v1' && args && args.p_id) ownGone[args.p_id] = !args.p_undo; // memory only
      if ((name === 'ack_verifier_finding_v1' || name === 'accept_verifier_finding_v1') && args && args.p_key) acked[args.p_key] = 1; if (name === 'ops_notice_close_v1' && args && args.p_id) closed[args.p_id] = 1; // memory only, so the reload drops the row
      if (name === 'staff_guide_name_decide_v1' && args) { // D-471: memory only; a reload drops the decided name, Undo (reopen) brings it back
        if (!admin_(view)) return Promise.resolve({ data: null, error: { code: '42501', message: 'not authorized' } });
        if (args.p_action === 'pass') { var gpn = ((gnPass[args.p_id] || {}).n || 0) + 1; if (gpn > 2) return done({ ok: false, reason: 'limit', status: 'pending' }); gnPass[args.p_id] = { n: gpn, until: new Date(Date.now() + 24 * 3600000).toISOString() }; return done({ ok: true, status: 'pending', affected: args.p_id === 'demo-gn-2' ? 2 : 1, already: false, pass_until: gnPass[args.p_id].until, pass_n: gpn }); } // guide access: memory only
        gnDone[args.p_id] = args.p_action === 'reopen' ? 0 : 1; return done({ ok: true, status: args.p_action === 'approve' ? 'approved' : args.p_action === 'block' ? 'blocked' : 'pending', affected: args.p_id === 'demo-gn-2' && args.p_action !== 'reopen' ? 2 : 1, already: false });
      }
      if (name === 'staff_guide_device_decide_v1' && args) { // guide access: memory only; a reload brings the phones back
        if (!admin_(view)) return Promise.resolve({ data: null, error: { code: '42501', message: 'not authorized' } });
        spDone[args.p_id] = args.p_action === 'approve' ? 'active' : 'removed'; return done({ ok: true, status: spDone[args.p_id], already: false });
      }
      if (name === 'inventory_receipt_manual_v1') { toast(NOTE); return done({ ok: true, draft_id: 'demo-manual', purchase_count: 1, new_items: [] }); } // the answer carries the entry id, so the demo shows Undo too
      if (name === 'save_guest_profile_v1') return done({ ok: true, version: ((args && args.p_expected_version) || 0) + 1 }); // s130: a note save works in the demo (the Edit notes screen keeps the text in memory), and the version moves on
      // v7 Today marks (migration 20261215000000_v7_today_marks): Prepare ticks, request answers (owner and admin) and room ready, in memory only, so a reload drops them
      if (name === 'staff_stay_marks_v1') { var m7 = v7m[(args && args.p_stay_key) || ''] || {}; return done({ ok: true, ticks: m7.ticks || {}, answers: admin_(view) ? m7.answers || {} : {}, room_ready: v7room[(args && args.p_day) || ''] || null, checked: m7.checked || { in: null, out: null } }); }
      // s140 (Stay_At PR 97): checked in and checked out set by hand (owner and admin), and adult or child on a companion; memory only
      if (name === 'staff_stay_checked_v1') {
        if (!admin_(view)) return done({ ok: false, reason: 'not_authorized' });
        var kc = args && args.p_kind, sc = v7m[(args && args.p_stay_key) || ''] = v7m[(args && args.p_stay_key) || ''] || { ticks: {}, answers: {} }; if (kc !== 'checked_in' && kc !== 'checked_out') return done({ ok: false, reason: 'bad_kind' });
        sc.checked = sc.checked || { in: null, out: null }; var at7 = new Date().toISOString(); sc.checked[kc === 'checked_in' ? 'in' : 'out'] = args.p_on === false ? null : { at: at7, by: 'demo-user-1' };
        toast(NOTE); return done({ ok: true, kind: kc, on: args.p_on !== false, at: at7, by: 'demo-user-1' });
      }
      if (name === 'set_companion_age_v1') { if (!admin_(view)) return done({ ok: false, reason: 'not_authorized' }); toast(NOTE); return done({ ok: true, age_group: args && args.p_age_group || null }); }
      if ((name === 'staff_prep_tick_v1' || name === 'staff_request_answer_v1') && args && args.p_stay_key) {
        var s7 = v7m[args.p_stay_key] = v7m[args.p_stay_key] || { ticks: {}, answers: {} };
        if (name === 'staff_prep_tick_v1') { if (args.p_done) s7.ticks[args.p_item_id] = true; else delete s7.ticks[args.p_item_id]; }
        else { if (!admin_(view)) return Promise.resolve({ data: null, error: { code: '42501', message: 'not authorized' } }); if (args.p_answer) s7.answers[args.p_request_key] = args.p_answer; else delete s7.answers[args.p_request_key]; }
        toast(NOTE); return done({ ok: true });
      }
      if (name === 'staff_room_ready_v1' && args && args.p_day) { if (args.p_ready) v7room[args.p_day] = { day: args.p_day, at: new Date().toISOString() }; else delete v7room[args.p_day]; toast(NOTE); return done({ ok: true, room_ready: v7room[args.p_day] || null }); }
      if (name === 'set_stay_staying_v1' && args && DEMO_STAY[args.p_uid]) { // 3.11.0: the staying switches, in memory only
        var onn = String(args.p_names || '').toLowerCase().split(/\s*,\s*/); demoOff[args.p_uid] = DEMO_STAY[args.p_uid].map(function (x) { return x[1].toLowerCase(); }).filter(function (n) { return onn.indexOf(n) < 0; });
        toast(NOTE); return done({ ok: true, version: ++demoVer, names: args.p_names });
      }
      if (WRITES.indexOf(name) >= 0) { toast(NOTE); return done({ ok: true }); }
      switch (name) {
        case 'current_staff_access': return done(X.access);
        case 'staff_stay_people_v1': { // 3.11.0: the booker stays (stay 1); booked for someone else (stay 2)
          var pu = String(args && args.p_stay_uid || ''), all = DEMO_STAY[pu], pb = pu === 'demo-stay-1' ? 'Demo Guest One' : 'Demo Guest Two'; if (!all) return Promise.resolve({ data: null, error: { code: 'P0002', message: 'stay_not_found' } });
          var isOff = function (x) { return (demoOff[pu] || (pu === 'demo-stay-1' ? [] : ['demo guest two'])).indexOf(x.name.toLowerCase()) >= 0; };
          var pp = all.map(function (x) { return { companion_id: x[0], name: x[1], age_group: x[2], phone: null, has_id: x[0] === 'demo-c0', is_lead: false }; }), inn = pp.filter(function (x) { return !isOff(x); }); if (inn[0]) inn[0].is_lead = true;
          return done({ ok: true, booker: { name: pb, phone: null }, booker_staying: inn.some(function (x) { return x.name === pb; }), names_set: pu !== 'demo-stay-1' || !!demoOff[pu], lead_set: false, version: demoVer, people: inn, off: pp.filter(function (x) { return isOff(x) && x.companion_id; }) }); }
        case 'staff_stay_id_photos_v1': return done({ ok: true, photos: args && args.p_stay_uid === 'demo-stay-1' ? [{ companion_id: 'demo-c1', name: 'Demo Companion One', path: 'demo/id-1' }, { companion_id: 'demo-c2', name: 'Demo Companion Two', path: 'demo/id-2' }] : [] }); // 3.9.4: the ID photos of everyone on the stay
        case 'staff_home_v1': X.home.warnings = X.home.warnings.filter(function (w) { return !(w.kind === 'verifier' && acked[w.key]); }); return done(X.home);
        case 'notices_v1': X.notices.house = X.notices.house.filter(function (h) { return !(h.kind === 'finding' && acked[h.id]); }); X.notices.notices = X.notices.notices.filter(function (n) { return !closed[n.id]; }); return done(X.notices);
        case 'staff_guide_usage_v1': case 'staff_guide_guests_v1': case 'staff_site_funnel_v1': { // D-463 D: invented Analytics figures (owner and admin only)
          if (!admin_(view)) return Promise.resolve({ data: null, error: { code: '42501', message: 'not authorized' } });
          var ad = function (n) { return CS.addDays(X.home.today, n); };
          if (name === 'staff_site_funnel_v1') return done({ ok: true, days: 30, since: ad(-29), first_event_at: ad(-20) + 'T02:00:00Z', likely_automatic: 6200, page_views: 923, sessions: 214, steps: [{ event: 'hero_check_dates', sessions: 9, events: 12 }, { event: 'date_range_selected', sessions: 6, events: 8 }, { event: 'guest_details_started', sessions: 5, events: 6 }, { event: 'guest_details_valid', sessions: 4, events: 4 }, { event: 'payment_method_viewed', sessions: 3, events: 3 }, { event: 'receipt_selected', sessions: 2, events: 2 }, { event: 'reservation_submit', sessions: 2, events: 2 }, { event: 'reservation_success', sessions: 2, events: 2 }], errors: [{ code: 'receipt_too_big', n: 1 }], contact: { airbnb_outbound: 4, contact_outbound: 2 } });
          if (name === 'staff_guide_guests_v1') return done({ total: 3, guests: [['Guest A.', -3, 0, -4, 14, true, true, '11111111-1111-4111-8111-111111111111'], ['Guest B.', -9, -7, -10, 9, true, false, 'demo-b'], ['Guest C.', -14, -12, -15, 3, false, true, '33333333-3333-4333-8333-333333333333']].map(function (g) { return { thread_id: g[7], guest_label: g[0], checkin_date: ad(g[1]), checkout_date: ad(g[2]), first_seen: ad(g[3]) + 'T03:00:00Z', opens: g[4], checklist_done: g[5], messaged: g[6] }; }) });
          return done({ first_event_at: ad(-26) + 'T01:00:00Z', devices: 14, verified_stays: 5, opens: 41, by_day: [0, 3, 5, 8, 12, 20, 26].map(function (k) { return { day: ad(-k), devices: 1 + k % 4, events: 4 + k }; }),
            sections: [{ section: 'wifi', views: 33, devices: 12, avg_seconds: 18 }, { section: 'checklist', views: 21, devices: 7, avg_seconds: 95 }, { section: 'house_rules', views: 12, devices: 9, avg_seconds: 41 }],
            top_taps: [{ target: 'wifi_copy', section: 'wifi', taps: 24, devices: 11 }, { target: 'map_open', section: 'nearby', taps: 9, devices: 4 }],
            funnel: { verify_start: 9, verify_ok: 5, browse_guest: 7, checklist_done: 3, message_sent: 4 }, searches_without_result: [{ target: 'jollibee', n: 3 }] });
        }
        case 'staff_app_facts_v1': { // D-463 A1.2: invented facts (owner and admin only); no stay is in booking_created, so the demo shows its Airbnb gaps on Needs action
          if (!admin_(view)) return Promise.resolve({ data: null, error: { code: '42501', message: 'not authorized' } });
          var fd = function (n) { return CS.addDays(X.home.today, n); };
          return done({ ok: true, airbnb_synced_at: new Date().toISOString(), booking_created: {}, guide: { first_event_at: fd(-20) + 'T01:00:00Z', sign_ins_30d: 4, sign_ins_outside_stay_30d: 3 } }); }
        case 'staff_guide_names_v1': { // D-471: invented names (owner and admin only): one close match, one with no booking
          if (!admin_(view)) return Promise.resolve({ data: null, error: { code: '42501', message: 'not authorized' } });
          var gd = function (n) { return CS.addDays(X.home.today, n); }, gt = function (min) { return new Date(Date.now() - min * 60000).toISOString(); };
          var gl = [{ id: 'demo-gn-1', typed_name: 'Demo Gest', level: 'near', note: 'Close to a name on a booking.', first_seen_at: gt(4), closes_at: new Date(Date.now() + 24 * 3600000 - 4 * 60000).toISOString(), phones: 1, likely: { calendar_event_id: 'demo-ev-1', guest_name: 'Demo Guest A', checkin_date: gd(-1), checkout_date: gd(1), in_house: true } },
            { id: 'demo-gn-2', typed_name: 'Demo Typo', level: 'none', note: 'No booking name looks like this.', first_seen_at: gt(12), closes_at: new Date(Date.now() + 24 * 3600000 - 12 * 60000).toISOString(), phones: 2, likely: null },
            { id: 'demo-gn-3', typed_name: 'Demo Old', level: 'none', note: 'No booking name looks like this.', first_seen_at: gt(40 * 60), closes_at: gt(16 * 60), phones: 1, likely: null, closed: true, pass_n: 0 }].filter(function (g) { return !gnDone[g.id]; }).map(function (g) { var ps = gnPass[g.id]; return ps ? Object.assign({}, g, { pass_until: ps.until, pass_n: ps.n, closed: false, closes_at: ps.until }) : g; });
          return done({ fuse: false, mode: 'on', names: gl, requests: spDone['demo-sp-1'] ? [] : [{ id: 'demo-sp-1', name: 'Demo Phone', created_at: gt(3) }], stays: [{ calendar_event_id: 'demo-ev-1', guest_name: 'Demo Guest A', checkin_date: gd(-1), checkout_date: gd(1), in_house: true, opens_on: gd(-4) }, { calendar_event_id: 'demo-ev-2', guest_name: 'Guest Sample', checkin_date: gd(3), checkout_date: gd(5), in_house: false, opens_on: gd(0) }] }); }
        case 'staff_guide_devices_v1': { // guide access: invented phones (owner and admin only); every switch on so the screens can be seen
          if (!admin_(view)) return Promise.resolve({ data: null, error: { code: '42501', message: 'not authorized' } });
          var pt = function (h) { return new Date(Date.now() - h * 3600000).toISOString(); };
          var ps = [{ id: 'demo-sp-1', name: 'Demo Phone', status: 'requested', created_at: pt(0.05), last_used_at: null }, { id: 'demo-sp-2', name: 'Sample Admin', status: 'active', created_at: pt(24 * 5), last_used_at: pt(1) }, { id: 'demo-sp-3', name: 'Sample Cleaner', status: 'active', created_at: pt(24 * 3), last_used_at: pt(26) }].filter(function (x) { return spDone[x.id] ? (x.id === 'demo-sp-1' && spDone[x.id] === 'active') : true; }).map(function (x) { return x.id === 'demo-sp-1' && spDone[x.id] === 'active' ? Object.assign({}, x, { status: 'active', last_used_at: null }) : x; }).filter(function (x) { return spDone[x.id] !== 'removed'; });
          var pg = [{ id: 'demo-pg-1', guest_name: 'Demo Guest A', proof: 'strong', last_used_at: pt(30), last_checkout: CS.addDays(X.home.today, -20) }, { id: 'demo-pg-2', guest_name: 'Guest Sample', proof: 'soft', last_used_at: pt(24 * 9), last_checkout: CS.addDays(X.home.today, -60) }].filter(function (x) { return spDone[x.id] !== 'removed'; });
          return done({ staff: ps, guests: pg, flags: { pass24: true, staff_dev: true, guest_dev: true } }); }
        case 'staff_verifier_findings_v1': { // D-463: invented meter checks, one of each kind; ack_verifier_finding_v1 hides one in memory only
          if (!admin_(view)) return Promise.resolve({ data: null, error: { code: '42501', message: 'not authorized' } });
          var vd = function (n) { return CS.addDays(X.home.today, n); }, vf = function (key, check, sev, title, detail) { return { key: key, check_id: check, severity: sev, title: title, detail: detail, reopen_cause: key === 'meter_chain_broken:demo-2' ? 'snooze_ended' : null, first_seen: vd(-3) + 'T02:00:00Z', last_seen: vd(0) + 'T02:00:00Z' }; };
          return done({ ok: true, findings: [
            vf('meter_chain_broken:demo-1', 'meter_chain_broken', 'red', 'Meter reading does not follow the last', { meter: 'electric', before: 1793, prev: 1780, reading: 1801, checkout: vd(-20) }),
            vf('meter_chain_broken:demo-2', 'meter_chain_broken', 'red', 'Meter reading does not follow the last', { meter: 'electric', before: 3522, prev: 3536, reading: 3560, checkout: vd(-45) }),
            vf('meter_photo_date:demo-3', 'meter_photo_date', 'yellow', 'Meter photo date', { taken: vd(-6), checkout: vd(-11) }),
            vf('meter_spike:demo-4', 'meter_spike', 'yellow', 'High use at checkout', { kwh_per_day: 20, m3_per_day: 0.72, days: 1, checkout: vd(-30) }),
            vf('meter_same_number:demo-7', 'meter_same_number', 'yellow', 'Meter shows the same number', { meter: 'electric', n: 3522, checkout: vd(-25) }),
            vf('meter_late_entry:demo-5', 'meter_late_entry', 'yellow', 'Reading sent late', { days: 7, checkout: vd(-14) }),
            vf('meter_chain_broken:demo-6', 'meter_chain_broken', 'red', 'Meter reading does not follow the last', { meter: 'water', water_before: 212.4, water_prev: 209.9, checkout: vd(-60) })
          ].filter(function (f) { return !acked[f.key]; }) }); }
        case 'set_guest_photo_rotation_v1': return done({ ok: true, path: args && args.p_path, rotation: args && args.p_rotation }); // s91: memory only, like every demo write
        case 'cleaning_progress_v1': return done(admin_(view) ? { ok: true, active: { step: 4, of: 9, label: 'Bathroom', started_at: new Date().toISOString(), updated_at: new Date().toISOString(), cleaner_name: 'Demo Cleaner' } } : { ok: false });
        case 'tasks_list_v1': { var tl = X.tasks(true), inc = !!(args && args.p_include_done); tl.tasks = tl.tasks.filter(function (t) { return !ownGone[t.id]; }); tl.tasks = tl.tasks.map(function (t) { return doneSet[t.id] === undefined ? t : Object.assign({}, t, { status: doneSet[t.id] ? 'done' : 'open' }); }).filter(function (t) { return inc || t.status !== 'done'; }); return done(tl); }
        case 'task_assignees_v1': return done(X.assignees);
        case 'staff_names_v2': return done({ ok: true, people: [{ user_id: 'demo-u-0', role: 'owner', display_name: 'Demo Owner' }, { user_id: 'demo-u-2', role: 'admin', display_name: 'Demo Admin' }, { user_id: 'demo-u-1', role: 'cleaner', display_name: 'Demo Cleaner' }, { user_id: 'demo-u-3', role: 'supplies', display_name: 'Demo Supplies' }],
          by_role: { owner: ['Demo Owner'], admin: ['Demo Admin'], finance: [], inspector: [], cleaner: ['Demo Cleaner'], supplies: ['Demo Supplies'], laundry: ['Demo Supplies'], maintenance: [] } }); // 3.9.0: made-up names, the shape of the server's staff_names_v2
        case 'staff_names_v1': return done({ ok: true, staff: X.assignees.staff.map(function (a) { return { role: a.role, label: a.label }; }) }); // 3.8.1: names only, any role
        // 3.11.2: Staff QR codes, made-up codes with a bank code no bank has; a saved one lives in memory only
        case 'staff_payout_details_v1': { if (!admin_(view)) return Promise.resolve({ data: null, error: { code: '42501', message: 'manage_staff denied' } }); var pq = demoQr[args && args.p_user_id] || {}; return done({ payout_bank_label: pq.label || null, has_qr: !!pq.qr, qr_payload: pq.qr || null }); }
        case 'save_staff_details_v1': { if (!admin_(view)) return Promise.resolve({ data: null, error: { code: '42501', message: 'manage_staff denied' } }); demoQr[args.p_user_id] = { label: args.p_patch.payout_bank_label, qr: args.p_patch.payout_qrph }; return done({ ok: true, userId: args.p_user_id, version: 2 }); }
        // 3.11.6: Pricing, made-up prices kept in memory only; the checks are the server's (owner and admin write, two prices never share a night)
        // door codes (draft): made-up codes on two stays, kept in memory only; the server's shapes (staff_door_code_v1 and friends)
        case 'staff_door_codes_missing_v1': case 'staff_door_code_keep_v1': case 'staff_door_code_remove_v1': case 'staff_door_code_hold_answer_v1': case 'staff_door_code_late_v1': // 3.11.13 safeguards
        case 'staff_door_code_set_v2': case 'staff_door_code_check_v1': case 'staff_door_lock_codes_v1': case 'staff_door_lock_link_v1': case 'staff_door_lock_house_v1': // 3.11.15
        case 'staff_door_code_v1': case 'staff_door_code_set_v1': case 'staff_door_code_sent_v1': case 'staff_door_code_test_v1': case 'staff_door_code_history_v1': case 'staff_door_code_peek_v1': case 'staff_door_code_allow_v1': case 'staff_door_lock_stats_v1': return done(DC_demo(name, args || {}, view, X));
        case 'staff_door_activity_v1': { if (!admin_(view)) return done({ ok: false, reason: 'not_authorized' }); var dm = function (min, door, action, method, who) { return { at: new Date(Date.now() - min * 60000).toISOString(), door: door, action: action, method: method || null, who: who || null }; };
          return done({ ok: true, gateway_online: true, rows: [dm(4, 'main', 'close'), dm(5, 'main', 'open', 'passcode', 'Guest A'), dm(6, 'gate', 'close'), dm(7, 'gate', 'open'), dm(55, null, 'failed', 'passcode'), dm(140, 'main', 'open', 'app', 'Demo admin')].slice(0, args && args.p_limit || 5) }); }
        case 'staff_door_code_tested_said_v1': { if (args && args.p_said) doorSaid[args.p_stay_uid] = { said: args.p_said, said_at: new Date().toISOString(), by: 'Demo' };
          return done(Object.assign({ ok: true, has_code: true, started: true, from: new Date(Date.now() - 3600000).toISOString(), proof_at: null, said: null }, doorSaid[args && args.p_stay_uid])); }
        case 'unit_status_v1': return done(UN_demo()); case 'unit_history_v1': return done(admin_(view) ? UH_demo() : { ok: false, reason: 'not_authorized' }); case 'unit_tap_v1': return done({ ok: true, id: 1 }); case 'unit_cmd_v1': return done(UN_cmd(args || {})); // unit status: made-up readings; ?unit=<state> picks one
        case 'get_rate_card_v1': return done(PR_card());
        case 'price_advisor_inputs_v1': return admin_(view) || view === 'finance' ? done(PR_adv(args)) : PR_no();
        case 'pricing_desk_v1': return admin_(view) || view === 'finance' ? done(PR_desk(view)) : done({ ok: false, outcome: 'denied' });
        case 'booking_discounts_v1': return admin_(view) ? done(PR_disc()) : done({ ok: false, outcome: 'denied' });
        case 'pricing_settings_save_v1': case 'guest_offer_save_v1': case 'guest_offer_switch_v1': case 'booking_discount_decide_v1': case 'booking_discount_sent_v1': case 'booking_policy_set_v1': { if (!admin_(view)) return PR_no(); toast(NOTE); return done(PR_two(name, args || {}, view)); }
        case 'price_advisor_evidence_v1': return admin_(view) || view === 'finance' ? done(PR_ev()) : PR_no();
        case 'price_advisor_settings_save_v1': { if (!admin_(view)) return PR_no(); PR_d().set = Object.assign({}, PR_d().set, JSON.parse(JSON.stringify(args.p_settings))); return done(PR_d().set); }
        case 'pricing_review_v1': return admin_(view) ? done(PR_rev()) : done({ ok: false, outcome: 'denied' });
        case 'pricing_review_save_v1': { if (!admin_(view)) return PR_no(); toast(NOTE); return done(PR_revSave(args.p_answer)); }
        case 'save_rate_promotion_v1': case 'end_rate_promotion_v1': case 'publish_rate_card_v1': { if (!admin_(view)) return PR_no(); var pw = PR_write(name, args || {}); if (!pw.error) toast(NOTE); return Promise.resolve(pw); }
        case 'admin_pay_rates_v1': return done(X.rates);
        case 'staff_pay_admin_list_v1': return done(admin_(view) || view === 'finance' ? { ok: true, requests: [X.payReq()], unrequested: [{ payee_user_id: 'demo-cleaner', payee_name: 'Demo Cleaner', total: 1150, sessions: [{ id: 'demo-s1' }, { id: 'demo-s2' }], claims: [{ id: 'demo-c1' }] }] } : { ok: false, error: 'forbidden' }); // s140: Owed to staff on the admin Today
        case 'staff_pay_candidates_v1': return done(X.pay);
        case 'staff_pay_my_requests_v1': return done({ ok: true, requests: [] }); // figures check: the earned line needs a good read of the person's own requests
        case 'staff_reports_missing_v1': return done({ ok: true, missing: X.missing || [] }); // missing_report_nudge: one check-out without a report (X.missing)
        case 'staff_signin_list_v1': return done(X.signin);
        case 'kpi_tab_v1': return done(X.kpi);
        // the average daily rate graph: invented prices, the running month the same as the demo's Per night; one month and one week with no night sold
        case 'get_hospitality_series_v1': case 'get_hospitality_metrics_v1': { if (!X.kpi.admin) return Promise.resolve({ data: null, error: { code: '42501', message: 'not authorized' } });
          var ar = [2480, 2525, 2590, null, 2310, 2405, 2660, 2700, 2645, 2730, 2790, 2814], an = [14, 17, 19, 0, 23, 21, 18, 20, 16, 21, 19, 22], at0 = X.home.today;
          if (name === 'get_hospitality_series_v1') return done({ financeVisible: true, asOf: at0, pace: [], months: ar.map(function (v, i) { return { month: new Date(Date.UTC(+at0.slice(0, 4), +at0.slice(5, 7) - 12 + i, 1)).toISOString().slice(0, 10), capacity_nights: 30, sold_nights: an[i], adr: v }; }) });
          var ai = Math.max(0, Math.min(11, 11 - Math.floor(CS.daysBetween(args.p_start, at0) / 7))), awk = [5, 4, 6, 0, 3, 5, 7, 4, 5, 6, 2, 5];
          return done({ financeVisible: true, metrics: { capacity_nights: { value: '7' }, sold_nights: { value: String(awk[ai]) }, adr: { value: awk[ai] ? String(ar[ai] || 2600) : null } } }); }
        // D-479: the receipt scan, memory only (one sample receipt: matched, pack, LLM suggestion, unmatched, home line)
        case 'receipt_scan_read_v1': return done(admin_(view) || view === 'finance' ? { ok: true, draft: { id: 'demo-draft', status: 'scan_review', vendor: 'Sample Mart', purchased_on: X.home.today, total: 512.5, paid: true, payment_method: null, card_last4: null, receipt_path: 'demo/receipt.jpg', transaction_id: null, created_at: new Date().toISOString() }, lines: [{ line_no: 1, description: 'BREEZE 6+1 SACHET', qty: 5, pack_size: 7, line_total: 175.5, match_item_id: 'demo-i1', match_score: 0.94, match_source: 'alias', suggest_item_id: null, suggest_confidence: null, item: { id: 'demo-i1', name: 'Breeze sachet', unit: 'sachets', units_per_purchase: 7, purchase_unit: 'pack' }, suggest_item: null }, { line_no: 2, description: 'GARBAGE BAG LRG 10S', qty: 2, pack_size: 10, line_total: 98, match_item_id: null, match_score: 0.62, match_source: null, suggest_item_id: 'demo-i2', suggest_confidence: 0.81, item: null, suggest_item: { id: 'demo-i2', name: 'Garbage Bags (Large)' } }, { line_no: 3, description: 'LIGHT BULB LED 9W WARM WHITE LONG NAME', qty: 1, pack_size: null, line_total: 145, match_item_id: null, match_score: null, match_source: null, suggest_item_id: null, suggest_confidence: null, item: null, suggest_item: null }, { line_no: 4, description: 'CHOCOLATE BAR', qty: 2, pack_size: null, line_total: 94, match_item_id: null, match_score: null, match_source: null, suggest_item_id: null, suggest_confidence: null, item: null, suggest_item: null }], categories: [{ id: 'demo-c1', name: 'Supplies' }, { id: 'demo-c2', name: 'Maintenance' }, { id: 'demo-c3', name: 'Repairs' }], decisions: null } : { ok: false, error: 'forbidden' });
        case 'receipt_scan_waiting_v1': return done(admin_(view) || view === 'finance' ? { ok: true, rows: [{ id: 'demo-wait', vendor: 'Hardware Depot', purchased_on: X.home.today, total: 1280, line_count: 3, created_at: new Date().toISOString() }] } : { ok: false, error: 'forbidden' });
        case 'receipt_scan_post_v1': case 'receipt_scan_receive_v1': return done({ ok: true, status: 'scan_posted', stock_txn_id: 'demo-t1', stock_txn_status: 'confirmed', expense_txn_ids: ['demo-t2'], new_items: [] });
        case 'receipt_scan_wait_v1': return done({ ok: true, status: 'scan_waiting' });
        case 'receipt_scan_cancel_v1': return done({ ok: true, status: 'cancelled' });
        case 'receipt_scan_undo_v1': return done({ ok: true, status: 'scan_undone' });
        case 'staff_pay_history_v1': return done(admin_(view) || view === 'finance' ? { ok: true, open: [X.payReq()], requests: [X.paidReq()] } : { ok: false, reason: 'not_authorized' });
        case 'expenses_screen_v1': return done(admin_(view) || view === 'finance' ? expensesFixture(X.home.today, args) : { ok: false, error: 'forbidden' });
        case 'today_bills_v1': { // s131: the cycle stays open from the last bill's reading date (the 21st a month back) until the next bill is entered; staff who may not pay get one check row instead of the list
          var cb = cycleOf(X.home.today), sy = +cb.from.slice(0, 4), sm = +cb.from.slice(5, 7), since = new Date(Date.UTC(sy, sm - 2, 21)).toISOString().slice(0, 10), mon = new Date(Date.UTC(sy, sm - 1, 1)).toLocaleString('en-US', { month: 'long', timeZone: 'UTC' });
          var all = billList(X.home.today), meterOut = function (kind, php, use) { // s143: cycle_from, next_reading and the last bill of the meter (only for those who may pay)
            var so = FR ? FR.so[kind] : null, cf = mTo(kind, X.home.today), lb = all.filter(function (x) { return x.kind === kind; })[0], o = Object.assign({ php: so ? so[0] : php }, so ? (kind === 'electric' ? { kwh: so[1] } : { m3: so[1] }) : use, { cycle_from: cf, cycle_from_assumed: assumed[kind], next_reading: addMonths(cf, 1) });
            if (mayPay && lb) o.last_bill = { id: lb.id, period: lb.period, from: lb.from, to: lb.to, to_assumed: lb.to_assumed, usage: FR ? FR.use[kind] : kind === 'electric' ? 331 : 7.2, estimate_php: lb.estimate_php, paid_php: lb.paid_php, paid_on: lb.paid_on || null, paid_by_name: lb.paid_by_name, status: lb.status, has_proof: lb.status === 'paid' };
            return o; };
          var out = { since: since, water_since: since, waiting_for: mon, water_waiting_for: mon, can_pay_list: mayPay, check_bills: !mayPay, last_reading_at: cb.last + 'T02:00:00Z', electric: meterOut('electric', 4621, { kwh: 383 }), water: meterOut('water', 212, { m3: 7.2 }), due: mayPay ? all.filter(function (x) { return x.status !== 'paid'; }) : [] };
          if (mayPay) out.last_paid = all.filter(function (x) { return x.status === 'paid'; }).map(function (x) { return { kind: x.kind, period: x.period, paid_php: x.paid_php, paid_on: x.paid_on }; });
          if (BS) { out.last_reading_at = FR.lr; out.waiting_for = null; out.water_waiting_for = null; out.since = mTo('electric', X.home.today); out.water_since = mTo('water', X.home.today); } // a mockup frame: the Money keys carry the cycle, nothing waits
          return done(out); }
        case 'bill_reading_set_v1': return done(readingSet(args || {}, X.home.today));
        case 'bill_pay_open_v1': case 'bill_pay_settle_v1': case 'bill_pay_cancel_v1': case 'bill_pay_skip_v1': case 'bill_proof_v1': case 'bill_schedule_get_v1': case 'bill_schedule_set_v1': return done(billCall(name, args || {}, X.home.today));
        case 'get_inventory_catalogue_v1': return done({ ok: true, items: X.items });
        case 'item_requests_v1': return done({ ok: true, requests: args && args.p_scope === 'mine' ? (admin_(view) ? X.ireqs.filter(function (r) { return r.requester_role === view; }) : []) : X.ireqs });
        case 'prep_list_changed_v1': if (!admin_(view)) return done({ ok: false, reason: 'not_authorized' }); return done({ ok: true, push: false }); // Dec 18: no alert leaves the demo
        case 'item_request_guest_v1': if (!admin_(view)) return done({ ok: false, reason: 'not_authorized' }); toast(NOTE); return done({ ok: true, request_id: 'demo-guest-request' }); // memory only: nothing is added
        case 'booking_times_set_v1': { // 3.5.3: the time is not kept in the demo; the answer says what a real save would
          if (!admin_(view)) return done({ ok: false, outcome: 'denied' });
          var tk = args && args.p_idempotency_key; if (typeof tk !== 'string' || tk.length < 16) return done({ ok: false, outcome: 'invalid_input', field: 'idempotency_key' });
          var tmn = function (t) { var m = /^(\d{2}):(\d{2})/.exec(String(t || '')); return m ? +m[1] * 60 + +m[2] : null; }, ti = tmn(args.p_checkin_time), to = tmn(args.p_checkout_time), teh = ti === null ? 0 : Math.max(0, 840 - ti) / 60, tlh = to === null ? 0 : Math.max(0, to - 720) / 60;
          var tair = !/^(direct:|cascade-direct-)/.test(String(args.p_uid || '')) && String(args.p_uid || '') !== 'demo-stay-2'; toast(NOTE);
          return done({ ok: true, outcome: 'saved', already_processed: false, kind: tair ? 'airbnb' : 'direct', uid: args.p_uid, checkin_time: args.p_checkin_time, checkout_time: args.p_checkout_time, early_hours: teh, late_hours: tlh,
            fee_due: tair ? null : { fee_early_checkin: teh * 100, fee_late_checkout: tlh * 200, total: teh * 100 + tlh * 200, early_per_hour: 100, late_per_hour: 200 }, fees_collected_by: tair ? 'airbnb' : 'cascade', clash: false, clash_early: false, clash_late: false, beyond_caps: false }); }
        case 'staff_booking_folio_v1': // 3.5.3: the guest request dialog reads only the policy rates here; Edit booking has its own demo (booking/BK_lib.js)
          return done(admin_(view) ? { ok: true, outcome: 'folio', kind: 'direct', money: true, fees: { early_per_hour: 100, late_per_hour: 200, free_hours: 0 } } : { ok: false, outcome: 'denied' });
        case 'supply_reminders_today_v1': return done([{ at: X.home.today + 'T14:14:00+08:00', by_name: 'Demo Cleaner', items: [{ item_id: 'demo-tp', name: 'Toilet paper', level: 'low' }, { item_id: 'demo-water', name: 'Drinking water', level: 'out' }], note: 'Guests arrive tomorrow' }]); // s136: the Today Supplies card
        case 'admin_report_blocks_v1': return admin_(view) ? done([{ reading_id: 'demo-reading-1', session_id: 'demo-s1', cleaner_name: 'Demo Cleaner', checkout_date: CS.addDays(X.home.today, -1), recorded_at: X.home.today + 'T02:00:00Z', typed_electric: 4310, typed_water: 812, prev_electric: 4272, prev_water: 805, photo_electric: 4301, photo_water: 812, photo_note_electric: 'Last digit unclear', photo_note_water: null, photo_path_electric: null, photo_path_water: null, resend_requested_at: null }]) : Promise.resolve({ data: null, error: { code: '42501', message: 'not authorized' } });
        // Receipts to stock: ?demo&rcpt=auto (every line matched before: it goes in by itself), again (one that is already in), nodate (the date could not be read)
        case 'inventory_receipt_draft_v1': if (RCPT() === 'auto' || RCPT() === 'again') return done({ ok: true, draft: { id: 'demo-draft', vendor: 'Sample Mart', purchased_on: X.home.today, receipt_path: 'demo/receipt.jpg', status: 'draft', lines: [
          { line_no: 1, description: 'LIQ HAND SOAP 1 + 1 500ML', qty: 1, pack_size: 2, pack_factor: 2, remembered: true, auto: true, match: { item_id: 'd2', name: 'Hand soap', unit: 'bottles', photo_path: null } },
          { line_no: 2, description: 'TOILET TISSUE 12S', qty: 2, pack_size: 12, pack_factor: 12, remembered: true, auto: true, match: { item_id: 'd1', name: 'Toilet paper', unit: 'rolls', photo_path: null } }] } });
          return done({ ok: true, draft: { id: args && args.p_draft_id || 'demo-draft', vendor: 'Demo Hardware', purchased_on: RCPT() === 'nodate' ? null : X.home.today, receipt_path: 'demo/receipt.jpg', status: 'draft', lines: [
          { line_no: 1, description: 'TOILET TISSUE 12S', qty: 2, pack_size: 12, pack_factor: 12, remembered: true, auto: true, match: { item_id: 'd1', name: 'Toilet paper', unit: 'rolls', photo_path: null } },
          { line_no: 2, description: 'LIQ HAND SOAP 500ML', qty: 3, match: { item_id: 'd2', name: 'Hand soap', unit: 'bottles', photo_path: null } },
          { line_no: 3, description: 'SCENTED CANDLE VANILLA', qty: 1, match: null }] } });
        case 'receipt_lookalike_v1': return done({ ok: true, earlier: RCPT() === 'again' ? EARLIER(X) : null });
        case 'inventory_receipt_confirm_v2': if (RCPT() === 'again' && !(args && args.p_add_anyway)) return done({ ok: false, error: 'already_added', earlier: EARLIER(X) }); toast(NOTE); return done({ ok: true, purchase_count: (args && args.p_lines || []).filter(function (l) { return !l.skip; }).length, new_items: [], undo_token: 'demo-undo' });
        case 'staff_inquiry_payments_v1': return done([{}, {}]); // a count of two pending bookings; the rows themselves are never shown
        default: return Promise.resolve({ data: null, error: { code: 'PGRST202', message: 'not part of the demo' } });
      }
    }
    var session = function () { return Promise.resolve({ data: { session: view === 'signin' ? null : { access_token: 'demo', user: D().user } } }); };
    return {
      demo: true, rpc: rpc,
      auth: {
        getSession: session,
        signOut: function () { view = 'signin'; return Promise.resolve({ error: null }); },
        // any sign-in works in the demo: the name picked decides the role, and the page reloads as that role
        signInWithPassword: function (cred) {
          var m = /demo\.(cleaner|supplies|laundry|finance|admin|owner)@/.exec(String((cred && cred.email) || '')), next = m ? (m[1] === 'laundry' ? 'supplies' : m[1]) : 'owner';
          if (root.location && root.document) { root.location.replace(switchUrl(root.location, next, rootPath()) .replace(/#.*$/, '') + '#home'); return new Promise(function () {}); }
          view = next; return Promise.resolve({ data: { user: D().user }, error: null });
        }
      },
      functions: { invoke: function (name, o) {
        // 3.10.0: Report a problem answers as the server does, and the app's own "Sent" toast is the one shown (nothing is saved)
        if (name === 'report-problem') return Promise.resolve({ data: { ok: true, id: 'demo-wo-1', created: true, posted: true }, error: null });
        toast(NOTE); // memory only: the demo reads no receipt and stores no photo
        var mode = o && o.body && o.body.mode; // s134: the receipt modes of Expenses
        if (name === 'ocr-receipt' && mode === 'attach') return Promise.resolve({ data: { ok: true, receipt_path: 'demo/receipt.jpg', sha256: 'demo', mime: 'image/jpeg', suggest: { amount: 640, date: RCPT() === 'year' ? CS.manilaToday() : null, date_read: RCPT() === 'year' ? (+CS.manilaToday().slice(0, 4) - 3) + CS.manilaToday().slice(4) : null, vendor: 'Sample shop', category: 'supplies', line_items: [], confidence: 0.9 }, stock_hint: { count: 0, names: [] } }, error: null });
        if (name === 'ocr-receipt' && mode === 'sign') return Promise.resolve({ data: { ok: true, links: ((o && o.body && o.body.ids) || []).reduce(function (m, k) { m[k] = { url: idPlaceholder(), kind: 'txn', mime: 'image/jpeg' }; return m; }, {}) }, error: null });
        return Promise.resolve({ data: name === 'ocr-receipt' ? { ok: true, draft_id: 'demo-draft' } : { ok: true, path: 'demo/photo.jpg' }, error: null });
      } },
      pricingTable: function (t) { return PR_from(t, admin_(view)); }, // 3.11.6: the three tables the Pricing tab reads; not named from(), which the other screens look for to know they are not in the demo
      storage: { from: function () { return { createSignedUrl: function () { return Promise.resolve({ data: { signedUrl: idPlaceholder() }, error: null }); } }; } }
    };
  }

  // ---- 3.11.6 Pricing: the public price list of the booking site (about the live one), two made-up prices and a made-up year of figures; everything lives in memory until the page is closed
  var PRD = null;
  // ---- door codes (draft): one record per demo stay, the state from ?demo&door= (or the usual one), changed in memory by the taps
  var DCD = null;
  function DC_rec(X) {
    if (DCD) return DCD; var t = PR_day(0), st = doorFrom(root.location && root.location.search) || 'send', g2 = X.home.next_guest, iso = function (d, hm) { return d + 'T' + hm + ':00+08:00'; }, now = new Date().toISOString();
    var base = function (o) { return Object.assign({ code: null, kind: 'generated', generated_from: 'phone', lock_name: '', lock_status: 'pending', lock_error: null, on_lock_at: null, test_started_at: null, tested_at: null, sent_at: null, sent_by_role: null, proposed: null, proposed_from: null, required: true, lock_writes: true, auto_send_direct: false, ev: [] }, o); };
    var g2v = { valid_from: iso(CS.addDays(g2.checkin_date, -1), '00:00'), valid_to: iso(g2.checkout_date, '12:00') }, onl = { code: '4821', lock_status: 'on_lock', on_lock_at: iso(CS.addDays(t, -1), '10:04'), lock_name: 'Guest Demo ' + g2.checkin_date.slice(5) };
    var two = st === 'set' ? { proposed: '4821', proposed_from: 'phone' } : st === 'wait' ? { code: '4821', lock_writes: false, lock_error: 'Waiting for the lock test' } : st === 'offline' ? { code: '4821', lock_status: 'failed', lock_error: 'Lock offline' }
      : st === 'auto' ? Object.assign({ auto_send_direct: true }, onl) : st === 'done' ? Object.assign({ ready_at: iso(t, '09:20'), tested_at: iso(t, '09:40'), sent_at: iso(CS.addDays(t, -1), '14:00'), sent_by_role: 'automatic' }, onl)
      : st === 'clash' ? Object.assign({}, onl, { code: '7350', generated_from: 'random', last_clash_at: iso(CS.addDays(t, -1), '10:09') })
      : st === 'waiting' ? Object.assign({ test_started_at: now }, onl) : st === 'tested' ? Object.assign({ ready_at: iso(t, '09:10'), tested_at: iso(t, '09:30') }, onl) : st === 'failed' ? Object.assign({ test_started_at: iso(t, '09:00') }, onl)
      : st === 'started-ready' || st === 'waiting-ready' ? Object.assign({ ready_at: iso(t, '09:20') }, onl) : st === 'opening' ? Object.assign({ ready_at: iso(t, '09:20'), state: 'opening', test_started_at: now }, onl) : onl;
    DCD = { 'demo-stay-1': base({ code: '5307', lock_status: 'on_lock', source: 'airbnb', tested_at: iso(CS.addDays(t, -1), '13:10'), sent_at: iso(CS.addDays(t, -2), '15:00'), sent_by_role: 'admin', valid_from: iso(CS.addDays(t, -2), '00:00'), valid_to: iso(X.home.current_guest ? X.home.current_guest.checkout_date : t, '12:00'), lock_name: 'Guest Demo One' }),
      'demo-stay-2': base(Object.assign({ source: /^(set|send|wait|offline|clash|started-ready|allow-now|waiting-ready)$/.test(st) ? 'airbnb' : 'direct', state: st }, g2v, two)) }; // the Airbnb boards (set, send, offline) and the direct ones (auto, done)
    // 3.11.13 safeguards: the server's evidence and questions (staff_door_code_v1 owner/admin keys missing, checkout, hold, late), on the guest in the house
    if (SG_STATES.indexOf(st) >= 0) {
      var g1s = X.home.current_guest, s1 = DCD['demo-stay-1'], ago = function (min) { return new Date(Date.now() - min * 60000).toISOString(); };
      var ev = function (o) { return Object.assign({ first: 'Guest A', checkin_date: g1s.checkin_date, checkout_date: g1s.checkout_date, source: 'airbnb', stay_uid: 'demo-stay-1',
        checked_in: { yes: true, how: 'guest_in', guest_in_at: iso(g1s.checkin_date, '14:10') }, last_used_at: iso(CS.addDays(t, -1), '21:10'), uses: 3, sensor: { state: 'not_connected' } }, o); };
      Object.assign(s1, { code: '4821', lock_status: 'on_lock', tested_at: iso(g1s.checkin_date, '11:30'), sent_at: iso(CS.addDays(g1s.checkin_date, -1), '15:00'), sent_by_role: 'admin', valid_to: iso(g1s.checkout_date, '12:00') });
      if (st === 'missing' || st === 'missing-inside') s1.sg = { missing_since: ago(26 * 60), missing: ev({ missing_since: ago(26 * 60), hours_missing: 26, cancel_mail: true, cancelled_in_app: false, row_gone: false, kept_at: null, in_house: true, ends_at: s1.valid_to, on_lock: true,
        sensor: st === 'missing-inside' ? { state: 'present', seen_at: ago(2), source: 'demo' } : { state: 'not_connected' } }) };
      if (st === 'missing-unknown') { var s2 = DCD['demo-stay-2']; Object.assign(s2, { code: '4821', lock_status: 'on_lock', source: 'direct' });
        s2.sg = { missing_since: ago(4 * 60), missing: ev({ first: 'Guest A', checkin_date: g2.checkin_date, checkout_date: g2.checkout_date, source: 'direct', stay_uid: 'demo-stay-2', checked_in: { yes: false, how: null, guest_in_at: null }, last_used_at: null, uses: 0,
          sensor: { state: 'unknown', seen_at: ago(180), source: 'demo' }, missing_since: ago(4 * 60), hours_missing: 4, cancel_mail: false, cancelled_in_app: true, row_gone: false, kept_at: null, in_house: false, on_lock: true }) }; }
      if (st === 'checkout-hold') { Object.assign(s1, { valid_to: iso(t, '14:00') }); s1.sg = { checkout: ev({ last_used_at: iso(t, '11:20'), hold_since: iso(t, '11:52'), checkout_was: iso(t, '12:00'), held_to: iso(t, '14:00'), on_lock: true, lock_behind: false }) }; }
      if (st === 'change' || st === 'needs') s1.sg = { hold: ev({ first: 'Guest B', hold_since: ago(90), valid_from: s1.valid_from, valid_to: s1.valid_to, new_from: null, new_to: iso(CS.addDays(g1s.checkout_date, -1), '12:00'), kept_at: null }) };
      if (st === 'late') s1.sg = { late: { checkout_at: iso(g1s.checkout_date, '12:00'), options: [{ hours: 1, to: '13:00', ok: true, why: null }, { hours: 2, to: '14:00', ok: true, why: null }], next_at: null, ended: false, lock_behind: false, lock_end_was: null } };
      if (st === 'late-behind') { Object.assign(s1, { lock_status: 'pending', lock_writes: false, valid_to: iso(g1s.checkout_date, '13:00') });
        s1.sg = { late: { checkout_at: iso(g1s.checkout_date, '13:00'), options: [{ hours: 1, to: '14:00', ok: true, why: null }, { hours: 2, to: '15:00', ok: true, why: null }], next_at: null, ended: false, lock_behind: true, lock_end_was: iso(g1s.checkout_date, '12:00') } }; }
      if (st === 'needs') DCD.list = { stays: [ev({ missing_since: ago(26 * 60), hours_missing: 26, cancel_mail: true, cancelled_in_app: false, row_gone: false, kept_at: null, in_house: true, on_lock: true, stay_uid: 'demo-stay-1' })],
        // a held check-out (the 6-hour rule): Remove code only, it ends by itself
        checkouts: [ev({ first: 'Guest C', stay_uid: 'demo-stay-8', last_used_at: iso(t, '11:20'), hold_since: iso(t, '11:52'), checkout_was: iso(t, '12:00'), held_to: iso(t, '18:00'), on_lock: true, lock_behind: false })],
        changes: [Object.assign({}, s1.sg.hold, { stay_uid: 'demo-stay-9' })] };
      else DCD.list = { stays: (['demo-stay-1', 'demo-stay-2'].map(function (u) { var q = DCD[u].sg; return q && q.missing ? q.missing : null; }).filter(Boolean)), checkouts: s1.sg && s1.sg.checkout ? [s1.sg.checkout] : [], changes: s1.sg && s1.sg.hold ? [s1.sg.hold] : [] };
    }
    // 3.11.15: the lock's own word (door_lock_view_v1), its typed answer and Send (door_code_send_view_v1), on the next stay; lk-stillopen on the guest in the house
    if (LK_STATES.indexOf(st) >= 0) {
      var s2l = DCD['demo-stay-2'], mins = function (m) { return new Date(Date.now() - m * 60000).toISOString(); }, g2o = X.home.next_guest, ck = mins(18);
      var lkOn = { code: '4821', kind: 'custom', lock_status: 'on_lock', on_lock_at: ck, ttlock_pwd_id: 70001 };
      var L = function (o) { return Object.assign({ first: 'Guest A', checked_at: ck, uses: { n: 0 }, house_confirmed: false }, o); };
      var co2 = iso(g2o.checkout_date, '12:00'), ci2 = iso(g2o.checkin_date, '14:00');
      var one = {
        'lk-on': [lkOn, L({ state: 'on_lock', pwd_id: 70001 }), { due: true, can: true, on_lock: true, stale: false, using: false }],
        'lk-gw': [lkOn, L({ state: 'on_lock', pwd_id: 70001, gateway_offline: true }), { due: true, can: true, on_lock: true, stale: false, using: false }],
        'lk-noend': [lkOn, L({ state: 'no_end', pwd_id: 70001, no_end: true, amber: true, delete_after: co2, entry_name: 'Guest A' }), { due: true, can: true, on_lock: true, stale: false, using: false }],
        // review fix: already sent, so the guest card row shows the amber "Lock ends before check-out" (never green "On the lock · sent")
        'lk-differs': [Object.assign({}, lkOn, { sent_at: iso(CS.addDays(t, -1), '15:00'), sent_by_role: 'admin' }), L({ state: 'window_differs', pwd_id: 70001, lock_from: ci2, lock_to: iso(CS.addDays(g2o.checkout_date, -1), '12:00'), end_vs: 'before', amber: true }), { due: false, can: false, on_lock: true, stale: false, using: false }],
        'lk-endsearly': [lkOn, L({ state: 'window_differs', pwd_id: 70001, lock_from: ci2, lock_to: iso(CS.addDays(g2o.checkout_date, -1), '12:00'), end_vs: 'before', amber: true }), { due: true, can: true, on_lock: true, stale: false, using: false }],
        'lk-missing': [{ code: '4821', kind: 'custom', lock_status: 'pending' }, L({ state: 'not_found', amber: true }), { due: true, can: false, on_lock: false, stale: false, using: false }],
        'lk-notfound': [{ code: '6390', kind: 'custom', lock_status: 'pending' }, L({ state: 'not_found', amber: true }), { due: true, can: false, on_lock: false, stale: false, using: false }],
        'lk-unclear': [{ code: '8547', kind: 'custom', lock_status: 'pending' }, L({ state: 'unclear' }), { due: true, can: false, on_lock: false, stale: false, using: false }],
        'lk-taken': [Object.assign({}, lkOn, { code: '1357' }), L({ state: 'taken_over', pwd_id: 70001 }), { due: true, can: true, on_lock: true, stale: false, using: false }],
        'lk-couldnt': [lkOn, L({ state: 'couldnt_check', pwd_id: 70001, checked_at: mins(13 * 60), last_seen_at: iso(t, '09:00') }), { due: true, can: false, on_lock: false, stale: false, using: false }],
        'lk-suggested': [{ code: null, kind: null, lock_status: null }, L({ state: 'suggested', proposed: '4821' }), null],
        'lk-link': [{ code: null, kind: null, lock_status: null }, L({ state: 'suggested_link', suggestion: { pwd_id: 70002, name: 'Guest A 24-27', start_at: ci2, end_at: co2 } }), null],
        'lk-ask': [{ code: null, kind: null, lock_status: null }, L({ state: 'ask', ask: { pwd_id: 70001, name: 'Guest A' } }), null],
        'lk-checking': [{ code: null, kind: null, lock_status: null }, L({ state: 'checking', checking: true }), null]
      };
      if (st === 'lk-stillopen') {
        var s1l = DCD['demo-stay-1'], g1o = X.home.current_guest;
        Object.assign(s1l, { lock_writes: false, code: '4821', kind: 'custom', lock_status: 'on_lock', sent_at: iso(CS.addDays(g1o.checkin_date, -1), '15:00'), sent_by_role: 'admin', ttlock_pwd_id: 70001 });
        s1l.lk = L({ state: 'still_open', first: 'Guest B', pwd_id: 70001, no_end: true, delete_after: iso(g1o.checkout_date, '12:00'), entry_name: 'Guest B', uses: { n: 3, first_at: iso(g1o.checkin_date, '14:10'), last_at: iso(t, '09:05') } });
        s1l.send = { due: false, can: false, on_lock: false, stale: false, using: true };
        var on2 = one['lk-on']; Object.assign(s2l, on2[0], { source: 'airbnb', proposed: null, lock_writes: false }); s2l.lk = on2[1]; s2l.send = on2[2]; // the next guest arrives today
      } else {
        var o2 = one[st]; Object.assign(s2l, o2[0], { source: 'airbnb', proposed: null, lock_writes: false }); s2l.lk = o2[1]; s2l.send = o2[2];
        if (st === 'lk-ask') s2l.typed = { answer: 'ask', at: mins(1), answered_at: mins(1) };
        if (st === 'lk-checking') s2l.typed = { waiting: true, at: mins(0) };
      }
      DCD.lockList = { ok: true, read: { read_at: ck, tried_at: ck, failed: false, never: false, gateway_offline: false, house_confirmed_at: null, checking: false },
        entries: [{ pwd_id: 70004, name: 'Front door family', no_end: true, kind: 'unsorted', opens: true }, { pwd_id: 70009, name: 'Spare for the cleaner', no_end: true, kind: 'unsorted', opens: true },
          { pwd_id: 70001, name: 'Guest A', no_end: true, kind: 'guest', stay_uid: 'demo-stay-2', first: 'Guest A', opens: true },
          { pwd_id: 70002, name: 'Guest B 22-24', no_end: false, start_at: iso(CS.addDays(t, -2), '14:00'), end_at: iso(t, '12:00'), kind: 'guest', stay_uid: 'demo-stay-1', first: 'Guest B', opens: true }],
        needs: st === 'lk-stillopen' ? [{ reason: 'still_open', stay_uid: 'demo-stay-1', first: 'Guest B', pwd_id: 70001, name: 'Guest B', checkout_at: iso(t, '12:00') }]
          : st === 'lk-missing' ? [{ reason: 'missing', stay_uid: 'demo-stay-2', first: 'Guest A', checkout_at: co2 }]
          : st === 'lk-endsearly' ? [{ reason: 'ends_early', stay_uid: 'demo-stay-2', first: 'Guest A', pwd_id: 70001, name: 'Guest A', checkout_at: co2 }] : [] };
    }
    // the Now card's own states, the shape staff_door_code_v1 gives (it reads the active code only): no code and no lock_status; a removed code still counts its entries
    var off1 = { code: null, kind: null, generated_from: null, lock_name: null, lock_status: null, on_lock_at: null, tested_at: null, sent_at: null, sent_by_role: null };
    if (st === 'now-nocode') Object.assign(DCD['demo-stay-1'], off1);
    if (st === 'now-removed') { var g1 = X.home.current_guest, out1 = iso(g1 ? g1.checkout_date : t, '12:00');
      Object.assign(DCD['demo-stay-1'], off1, { removed: { code: null, kind: 'generated', generated_from: 'phone', lock_name: 'Guest Demo One', lock_status: 'removed', valid_from: DCD['demo-stay-1'].valid_from, valid_to: out1, removed_at: out1, removed_reason: 'ended' },
        ev: [{ at: iso(CS.addDays(t, -2), '10:02'), kind: 'set', by_role: 'admin' }, { at: iso(CS.addDays(t, -2), '10:04'), kind: 'on_lock', by_role: 'system' }, { at: iso(CS.addDays(t, -2), '15:00'), kind: 'sent', by_role: 'admin' },
          { at: iso(CS.addDays(t, -1), '13:10'), kind: 'tested', by_role: 'cleaner' }, { at: out1, kind: 'removed', by_role: 'system', detail: { reason: 'ended' } }] }); }
    return DCD;
  }
  function DC_demo(name, a, view, X) {
    var all = DC_rec(X), r = all[a.p_stay_uid], mg = view === 'owner' || view === 'admin', cl = view === 'cleaner' || view === 'supplies', t = PR_day(0), stay = a.p_stay_uid === 'demo-stay-2' ? X.home.next_guest : X.home.current_guest;
    if (doorFrom(root.location && root.location.search) === 'off') return { ok: false, reason: 'off' };
    if (name === 'staff_door_lock_stats_v1') {
      if (!mg) return { ok: false, reason: 'not_authorized' }; var lk = lockFrom(root.location && root.location.search), ago = function (min) { return new Date(Date.now() - min * 60000).toISOString(); }, ar = all['demo-stay-2'];
      return { ok: true, battery: lk === 'low' ? 25 : 76, battery_at: ago(12), gateway_online: lk !== 'down', connection: lk === 'down' ? 'down' : 'ok', down_since: lk === 'down' ? ago(45) : null, last_ok_at: lk === 'down' ? ago(50) : ago(4),
        last_entry_at: ago(95), last_entry_type: 'passcode', codes_on_lock: 3, active: { stay_uid: 'demo-stay-2', first_name: (X.home.next_guest.guest_name || 'Guest').split(' ')[0], lock_status: ar.lock_status, tested_at: ar.tested_at, sent_at: ar.sent_at }, battery_todo_open: lk === 'low', lock_writes: ar.lock_writes };
    }
    // 3.11.12: the cleaner's view-only row on the Now and Next guest cards, as staff_door_code_peek_v1 answers (cleaner role only; those two stays only)
    if (name === 'staff_door_code_peek_v1') {
      if (view !== 'cleaner') return { ok: false, reason: 'not_authorized' }; if (!r || !stay) return { ok: false, reason: 'not_now_or_next' }; var pr = r.code && !r.removed ? r : null;
      var pon = r.lk ? /^(on_lock|no_end|window_differs|taken_over|still_open)$/.test(r.lk.state) : null; // 3.11.15: digits only "On the lock"
      if (r.lk && !pon) pr = null;
      return { ok: true, slot: a.p_stay_uid === 'demo-stay-2' ? 'next' : 'now', lock: r.lk ? (pon ? 'on_lock' : 'not_found') : undefined, code: pr ? pr.code : null, lock_status: pr ? pr.lock_status : null, lock_writes: r.lock_writes, tested: !!(pr && pr.tested_at), sent: !!(pr && pr.sent_at),
        sends_itself: r.source === 'direct' && r.auto_send_direct === true, required: !pr && stay.checkin_date >= t };
    }
    // 3.11.15: the lock's own list, the check, the house ticks (made-up entries, memory only)
    if (name === 'staff_door_lock_codes_v1') { if (!mg) return { ok: false, reason: 'not_authorized' }; return all.lockList || { ok: true, read: { read_at: null, never: true, failed: false }, entries: [], needs: [] }; }
    if (name === 'staff_door_code_check_v1' && !a.p_stay_uid) { if (!mg) return { ok: false, reason: 'not_authorized' }; toast(NOTE); return { ok: true, checking: false, reason: 'demo' }; }
    if (name === 'staff_door_lock_house_v1') { if (!mg) return { ok: false, reason: 'not_authorized' }; var LL = all.lockList; if (LL) { LL.entries.forEach(function (e) { if (e.no_end && e.kind !== 'guest') e.kind = (a.p_house || []).indexOf(e.pwd_id) >= 0 ? 'house' : a.p_add ? e.kind : 'unsorted'; }); if (!a.p_add) LL.read.house_confirmed_at = new Date().toISOString(); } toast(NOTE); return LL || { ok: true, entries: [], needs: [], read: {} }; }
    if (name === 'staff_door_codes_missing_v1') { if (!mg) return { ok: false, reason: 'not_authorized' }; var L = all.list || { stays: [], checkouts: [], changes: [] }; return { ok: true, stays: L.stays, checkouts: L.checkouts, changes: L.changes }; }
    if (!mg && !cl) return { ok: false, reason: 'not_authorized' }; if (!r || !stay) return { ok: false, reason: 'stay_not_found' };
    var on = function () { return r.lock_status === 'on_lock'; }, test = function () { return !on() ? 'not_on_lock' : r.tested_at ? 'tested' : r.state === 'opening' ? 'opening' : r.state === 'failed' ? 'failed' : r.test_started_at && Date.now() - Date.parse(r.test_started_at) < 300000 ? 'waiting' : r.test_started_at ? 'failed' : 'ready'; };
    // when the code starts, as door_code_start_v1 works it out: the earlier of unit ready and the check-in time, ready on an earlier day waits for check-in day,
    // Allow check-in now at once; other_until = the earlier guest still in the unit (the Allow confirm)
    var iso = function (d, hm) { return d + 'T' + hm + ':00+08:00'; }, hr = function (x) { var v = Date.parse(x); return new Date(v - v % 3600000).toISOString(); };
    var startOf = function () {
      var ci = iso(stay.checkin_date, String(stay.checkin_time || '14:00').slice(0, 5)), day0 = iso(stay.checkin_date, '00:00'), now = Date.now(), cg = X.home.current_guest;
      var o = { at: ci, why: 'checkin', checkin_at: ci, ready_at: r.ready_at || null, ready_how: r.ready_at ? 'ready' : null, ready_by_role: r.ready_at ? 'cleaner' : null, allowed_at: r.allowed_at || null, allowed_by_role: r.allowed_by_role || null, other_until: null, test_open: r.state === 'opening' };
      if (r.ready_at) { var v = hr(r.ready_at); if (Date.parse(v) < Date.parse(day0)) { o.at = day0; o.why = 'checkin_day'; } else if (Date.parse(v) < Date.parse(ci)) { o.at = v; o.why = 'ready'; } }
      if (r.allowed_at) { o.at = hr(r.allowed_at); o.why = 'allowed'; }
      o.started = Date.parse(o.at) <= now; o.waits_for_day = o.why === 'checkin_day' && !o.started; o.allow_too_early = stay.checkin_date > CS.addDays(t, 1); // Allow opens the day before check-in day
      if (cg && cg.uid !== stay.uid && cg.checkin_date <= t) { var co = iso(cg.checkout_date, String(cg.checkout_time || '12:00').slice(0, 5)); if (Date.parse(co) > now) o.other_until = co; }
      return o;
    };
    var shape = function () {
      var tday = stay.checkin_date === t || (!!r.ready_at && stay.checkin_date > t);
      if (cl) return { ok: true, code: tday && on() && !r.tested_at ? r.code : null, tested_at: r.tested_at, test_started_at: r.test_started_at, test: test(), test_day: tday };
      return { ok: true, code: r.code, kind: r.kind, generated_from: r.generated_from, lock_name: r.lock_name, lock_status: r.lock_status, lock_error: r.lock_error, on_lock_at: r.on_lock_at, valid_from: a.p_stay_uid === 'demo-stay-2' ? startOf().at : r.valid_from, valid_to: r.valid_to, test_started_at: r.test_started_at, tested_at: r.tested_at, test: test(),
        sent_at: r.sent_at, sent_by_role: r.sent_by_role, proposed: r.code === r.proposed ? null : r.proposed || (r.code ? null : '4821'), proposed_from: r.code ? null : 'phone', source: r.source, required: !r.code && stay.checkin_date >= t, lock_writes: r.lock_writes, auto_send_direct: r.auto_send_direct,
        start: startOf(), last_clash_at: r.last_clash_at || null, history_n: r.code ? 1 + (r.on_lock_at ? 1 : 0) + (r.sent_at ? 1 : 0) + (r.tested_at ? 1 : 0) + r.ev.length : r.ev.length,
        missing_since: r.sg && r.sg.missing_since || null, missing: r.sg && r.sg.missing || null, checkout: r.sg && r.sg.checkout || null, hold: r.sg && r.sg.hold || null, late: r.sg && r.sg.late || null, last_used_at: r.sg && (r.sg.missing || r.sg.checkout || r.sg.hold || {}).last_used_at || null,
        lock: r.lk || undefined, typed: r.typed || undefined, send: r.send || undefined }; // 3.11.15
    };
    if (name === 'staff_door_code_v1') return shape();
    if (name === 'staff_door_code_check_v1') { if (!mg) return { ok: false, reason: 'not_authorized' }; if (r.lk) r.lk.checked_at = new Date().toISOString(); toast(NOTE); return { ok: true, checking: false, reason: 'demo' }; }
    if (name === 'staff_door_code_set_v2' || name === 'staff_door_lock_link_v1') { // the demo pretends the lock has the digits
      if (!mg) return { ok: false, reason: 'not_authorized' }; var c2 = name === 'staff_door_lock_link_v1' ? (r.typed && r.typed.answer === 'ask' ? '4821' : '6390') : a.p_code == null ? '4821' : String(a.p_code);
      if (!/^\d{4,9}$/.test(c2)) return { ok: false, reason: 'invalid' }; Object.assign(r, { code: c2, kind: 'custom', lock_status: 'on_lock', sent_at: null }); r.typed = { answer: 'linked', at: new Date().toISOString(), answered_at: new Date().toISOString() };
      r.lk = { state: 'on_lock', first: 'Guest A', checked_at: new Date().toISOString(), uses: { n: 0 }, pwd_id: 70001 }; r.send = { due: true, can: true, on_lock: true, stale: false, using: false }; toast(NOTE); return shape();
    }
    // 3.11.13 safeguards: the answers change only the demo's memory
    if (name === 'staff_door_code_test_v1') { if (!on()) return { ok: false, reason: 'not_on_lock' }; r.state = startOf().started ? '' : 'opening'; r.test_started_at = new Date().toISOString(); toast(NOTE); return shape(); }
    if (!mg) return { ok: false, reason: 'not_authorized' };
    if (name === 'staff_door_code_set_v1') {
      var c = a.p_code == null ? '4821' : String(a.p_code); if (!/^\d{4,9}$/.test(c)) return { ok: false, reason: 'invalid' }; if (/^(\d)\1+$/.test(c) || c === '1234' || c === '4321') return { ok: false, reason: 'weak' }; if (c === '2580' || c === '5307') return { ok: false, reason: 'in_use' };
      r.ev.push({ at: new Date().toISOString(), kind: r.code ? 'changed' : 'set', by_role: view }); r.proposed = '4821'; r.code = c; r.kind = a.p_code == null ? 'generated' : 'custom'; r.lock_status = r.lock_writes ? 'on_lock' : 'pending'; r.tested_at = null; r.test_started_at = null; r.sent_at = null; toast(NOTE); return shape();
    }
    if (name === 'staff_door_code_keep_v1' || name === 'staff_door_code_remove_v1') {
      // the 6-hour rule: a held check-out has no Keep (not_missing), only Remove code
      var q = r.sg || {}; if (!q.missing && !(q.checkout && name === 'staff_door_code_remove_v1')) return { ok: false, reason: 'not_missing' }; toast(NOTE);
      if (all.list) ['stays', 'checkouts'].forEach(function (k) { all.list[k] = all.list[k].filter(function (x) { return x.stay_uid !== a.p_stay_uid; }); });
      if (name === 'staff_door_code_remove_v1') { r.code = null; r.lock_status = null; r.sg = null; return { ok: true, on_lock: true, lock_delete: r.lock_writes !== false }; }
      q.missing.kept_at = new Date().toISOString(); return { ok: true, missing: q.missing, checkout: q.checkout || null };
    }
    if (name === 'staff_door_code_hold_answer_v1') { var hq = r.sg && r.sg.hold; if (!hq) return { ok: false, reason: 'no_hold' }; toast(NOTE); if (a.p_apply) { r.valid_to = hq.new_to || r.valid_to; r.sg.hold = null; } else hq.kept_at = new Date().toISOString();
      if (all.list) all.list.changes = all.list.changes.filter(function (x) { return x.stay_uid !== a.p_stay_uid; }); return shape(); }
    if (name === 'staff_door_code_late_v1') { var lq = r.sg && r.sg.late, oo = lq && lq.options.filter(function (x) { return x.hours === a.p_hours; })[0]; if (!oo) return { ok: false, reason: 'no_code' }; if (!oo.ok) return { ok: false, reason: oo.why };
      toast(NOTE); var nt = Date.parse(lq.checkout_at) + a.p_hours * 3600000, off = r.lock_writes === false; if (off && !lq.lock_behind) lq.lock_end_was = lq.checkout_at; lq.lock_behind = off; lq.checkout_at = new Date(nt).toISOString(); r.valid_to = lq.checkout_at;
      var hh = function (ms) { var x = new Date(ms + 8 * 3600000); return String(x.getUTCHours()).padStart(2, '0') + ':' + String(x.getUTCMinutes()).padStart(2, '0'); }; lq.options = [1, 2].map(function (h) { return { hours: h, to: hh(nt + h * 3600000), ok: true, why: null }; });
      return Object.assign(shape(), { saved_to: hh(nt) }); }
    if (name === 'staff_door_code_allow_v1') { if (!r.code) return { ok: false, reason: 'no_code' }; if (startOf().started) return { ok: false, reason: 'started' }; if (startOf().allow_too_early) return { ok: false, reason: 'too_early' }; r.allowed_at = new Date().toISOString(); r.allowed_by_role = view; r.ev.push({ at: r.allowed_at, kind: 'allowed_early', by_role: view }); toast(NOTE); return shape(); }
    if (name === 'staff_door_code_sent_v1') { if (!r.code) return { ok: false, reason: 'no_code' }; r.sent_at = a.p_sent ? new Date().toISOString() : null; r.sent_by_role = a.p_sent ? view : null; toast(NOTE); return shape(); }
    if (name === 'staff_door_code_history_v1') {
      var ev = function (o, extra) { var e = [{ at: o.set_at, kind: 'set', by_role: 'system' }]; if (o.on_lock_at) e.push({ at: o.on_lock_at, kind: 'on_lock', by_role: 'system' }); if (o.sent_at) e.push({ at: o.sent_at, kind: 'sent', by_role: o.sent_by_role }); if (o.tested_at) e.push({ at: o.tested_at, kind: 'tested', by_role: 'cleaner' }); return e.concat(extra || []); };
      var code = function (rr, setAt) { var o = { code: rr.code, kind: rr.kind, generated_from: rr.generated_from, lock_name: rr.lock_name, valid_from: rr.valid_from, valid_to: rr.valid_to, lock_status: rr.lock_status, set_by_role: 'system', set_at: setAt, on_lock_at: rr.on_lock_at, tested_at: rr.tested_at, tested_by_role: rr.tested_at ? 'cleaner' : null, sent_at: rr.sent_at, sent_by_role: rr.sent_by_role, removed_at: null, removed_reason: null }; o.events = ev(o, rr.ev); return o; };
      var me = { stay_uid: a.p_stay_uid, this_stay: true, first_name: (stay.guest_name || 'Guest').split(' ')[0], checkin_date: stay.checkin_date, checkout_date: stay.checkout_date, source: r.source, codes: r.code ? [code(r, CS.addDays(t, -2) + 'T02:02:00Z')] : r.removed ? [Object.assign({ set_by_role: 'admin', set_at: r.ev[0].at, on_lock_at: r.ev[1].at, tested_at: r.ev[3].at, tested_by_role: 'cleaner', sent_at: r.ev[2].at, sent_by_role: 'admin', events: r.ev }, r.removed)] : [] };
      var old = { stay_uid: 'demo-stay-0', this_stay: false, first_name: 'Demo', checkin_date: PR_day(-8), checkout_date: PR_day(-5), source: 'airbnb', codes: [{ code: null, kind: 'custom', generated_from: null, lock_name: 'Guest Demo Zero', valid_from: PR_day(-9) + 'T16:00:00Z', valid_to: PR_day(-5) + 'T04:00:00Z', lock_status: 'removed', set_by_role: 'admin', set_at: PR_day(-10) + 'T03:00:00Z', removed_at: PR_day(-5) + 'T04:00:00Z', removed_reason: 'ended',
        events: [{ at: PR_day(-10) + 'T03:00:00Z', kind: 'set', by_role: 'admin' }, { at: PR_day(-10) + 'T03:05:00Z', kind: 'on_lock', by_role: 'system' }, { at: PR_day(-9) + 'T07:00:00Z', kind: 'sent', by_role: 'admin' }, { at: PR_day(-8) + 'T06:12:00Z', kind: 'entry', by_role: 'system' }, { at: PR_day(-5) + 'T04:00:00Z', kind: 'removed', by_role: 'system', detail: { reason: 'ended' } }] }] };
      return { ok: true, stays: [me, old] };
    }
    return { ok: false, reason: 'invalid_input' };
  }
  function PR_day(n) { return CS.addDays(CS.manilaToday(new Date()), n); }
  function PR_d() {
    if (PRD) return PRD; var T = [[2, 5], [5, 10], [7, 15], [14, 20], [28, 25]].map(function (x) { return { min_nights: x[0], pct: x[1] }; }), fri = 24; while (new Date(PR_day(fri) + 'T00:00:00Z').getUTCDay() !== 5) fri++;
    PRD = { set: { sup: '100' }, kept: {}, n: 3, card: { base: 1780, tiers: T }, bnb: null, vers: [{ id: 'demo-v2', effective_from: PR_day(-20), effective_to: null, nightly_rate: 1780, terms: { tiers: T }, approved_at: PR_day(-21) + 'T02:00:00Z' }, { id: 'demo-v1', effective_from: PR_day(-140), effective_to: PR_day(-21), nightly_rate: 1700, terms: { tiers: [{ min_nights: 7, pct: 10 }] }, approved_at: PR_day(-141) + 'T02:00:00Z' }],
      rows: [{ id: 'demo-p1', name: 'Demo festival weekend', first_night: PR_day(fri), last_night: PR_day(fri + 1), nightly_rate: 2100, active: true, updated_at: PR_day(-2) + 'T02:00:00Z' }, { id: 'demo-p2', name: 'Demo opening offer', first_night: PR_day(-30), last_night: PR_day(-25), nightly_rate: 1500, active: true, updated_at: PR_day(-40) + 'T02:00:00Z' }] };
    return PRD;
  }
  function PR_no() { return Promise.resolve({ data: null, error: { code: '42501', message: 'publish_rate_policy denied' } }); }
  function PR_card() { var d = PR_d(), t = PR_day(0); return { base: d.card.base, currency: 'PHP', tiers: d.card.tiers, deposit_pct: 100, promotions: d.rows.filter(function (p) { return p.active && p.last_night >= t; }), upcoming: d.up ? [d.up] : [], auto: PR_two_().set.mode === 'auto' ? PR_auto() : {} }; }
  function PR_write(n, a) {
    var d = PR_d(), t = PR_day(0), bad = function (m, c) { return { data: null, error: { code: c || '22023', message: m } }; };
    if (n === 'publish_rate_card_v1') {
      if (a.p_effective_from < t || !(a.p_base > 0) || String(a.p_reason || '').length < 3) return bad('invalid rate card');
      if (a.p_effective_from > t) d.up = { base: a.p_base, tiers: a.p_tiers, effective_from: a.p_effective_from }; else { d.card = { base: a.p_base, tiers: a.p_tiers }; }
      d.vers.unshift({ id: 'demo-v' + (++d.n), effective_from: a.p_effective_from, effective_to: null, nightly_rate: a.p_base, terms: { tiers: a.p_tiers }, approved_at: new Date().toISOString() }); return { data: { ok: true }, error: null };
    }
    var row = d.rows.filter(function (p) { return p.id === a.p_id; })[0];
    if (n === 'end_rate_promotion_v1') { if (!row || !row.active) return bad('promotion not found', 'P0002'); row.active = false; return { data: null, error: null }; }
    if (String(a.p_name || '').length < 3 || a.p_last_night < t || a.p_first_night > a.p_last_night) return bad('invalid promotion');
    if (d.rows.some(function (p) { return p.active && p !== row && p.first_night <= a.p_last_night && a.p_first_night <= p.last_night; })) return bad('dates overlap another promotion', '23P01');
    if (!row) { row = { id: 'demo-p' + (++d.n), active: true }; d.rows.push(row); }
    row.name = a.p_name; row.first_night = a.p_first_night; row.last_night = a.p_last_night; row.nightly_rate = a.p_nightly_rate; row.updated_at = new Date().toISOString(); return { data: row.id, error: null };
  }
  // ---- Pricing part two: promotions, tiers, discounts that wait for a yes, limits and rules. Invented costs, guests and bookings.
  var PR2 = null;
  function PR_two_() {
    if (PR2) return PR2; var all = [0, 1, 2, 3, 4, 5, 6], of = function (id, name, kind, amount, st, py, a, b, wd, on) { return { id: id, name: name, kind: kind, amount: amount, stay_nights: st, pay_nights: py, first_night: PR_day(a), last_night: PR_day(b), weekdays: wd, audience: 'everyone', min_nights: 1, tell_guests: true, active: on }; };
    var dc = function (id, bk, guest, label, src, tier, amt, a, b, total, stays, conf, st, self) { return { id: id, booking_id: bk, guest: guest, label: label, source: src, tier: tier, amount: amt, held: amt === 1491, checkin: PR_day(a), checkout: PR_day(b), nights: b - a, total: total, stays: stays, confirmed: conf, status: st, by_itself: !!self }; };
    PR2 = { n: 0, fees: { deposit: 800, early: 100, late: 200 }, set: { discounts_on: true, tiers: { returning: { on: false, pct: 0 }, regular: { on: true, pct: 3 }, vip: { on: true, pct: 5 } }, tier_max: 5, auto_tiers: ['vip'], lo: 1300, hi: 2400, mode: 'suggest', weekend: { on: false, pct: 10, days: [6] }, holiday: { on: false, pct: 0 }, soon: { on: false, pct: 10, days: 2 }, beside: { on: false, pct: 5 }, holidays: [{ n: 'Christmas', a: '12-24', b: '12-25' }, { n: 'New Year', a: '12-30', b: '01-01' }, { n: 'Holy Week', k: 'easter' }] },
      offers: [of('demo-o1', 'Quiet nights saver', 'pct', 10, null, null, 12, 66, [1, 4], true), of('demo-o2', 'Stay 7, pay 6', 'free', null, 7, 6, 0, 89, all, true), of('demo-o3', 'Weekend saver', 'pct', 25, null, null, 15, 65, [5, 6], false), of('demo-o4', 'Demo rainy days', 'php', 200, null, null, -60, -20, all, true)],
      disc: [dc('demo-dc1', 'n-demo-q1', 'Sample Guest D', 'Regular 3%', 'tier', 'regular', 153, 5, 8, 5073, 4, false, 'waiting'), dc('demo-dc2', 'n-demo-q9', 'Sample Guest E', 'Stay 7, pay 6', 'offer', null, 1491, 18, 25, 10591, 1, true, 'waiting'), dc('demo-dc3', 'n-demo-q8', 'Sample Guest A', 'VIP 5%', 'tier', 'vip', 254, 6, 9, 5073, 8, true, 'due', true)] };
    return PR2;
  }
  function PR_auto() { // what Automatic would charge, by the app's own copy of the server's sum
    var L = root.PR_LIB, s = PR_two_().set, d = PR_d(), out = {}, i, x, p, r; if (!L) return out; r = { won: s.weekend.on, w: s.weekend.pct, wd: s.weekend.days, hon: s.holiday.on, h: s.holiday.pct, lon: s.soon.on, l: s.soon.pct, ln: s.soon.days, bon: s.beside.on, b: s.beside.pct, hol: s.holidays };
    for (i = 0; i <= 60; i++) { x = PR_day(i); p = L.suggest(x, { card: { base: d.card.base, tiers: d.card.tiers, upcoming: d.up ? [d.up] : [] }, rules: r, lim: s, today: PR_day(0), taken: {} }); if (p.m) out[x] = p.p; } return out;
  }
  function PR_disc() { var w = function (k) { return PR_two_().disc.filter(k); }; return JSON.parse(JSON.stringify({ ok: true, waiting: w(function (d) { return d.status === 'waiting'; }), to_send: w(function (d) { return d.status === 'due' && d.confirmed; }), coming: w(function (d) { return d.status === 'due' && !d.confirmed; }), answered: w(function (d) { return /^(offer|declined|sent)$/.test(d.status); }) })); }
  function PR_desk(view) { var p = PR_two_(), y = PR_day(0).slice(0, 8) + '01', mgr = view !== 'finance'; return JSON.parse(JSON.stringify({ ok: true, settings: p.set, costs: { from: CS.addDays(y, -91).slice(0, 8) + '01', to: CS.addDays(y, -1), stays: 24, nights: 46, stay: (Number(PR_d().set.clean) || 540) + (Number(PR_d().set.sup) || 115), night: 190, month: 1800, airbnb: 1500, sells: [0.6, 0.4, 0.5, 0.6, 0.5, 0.8, 0.9] }, auto_preview: PR_auto(), fees: { deposit: p.fees.deposit, early: p.fees.early, late: p.fees.late, can_edit: view === 'owner' }, offers: mgr ? p.offers : null, discounts: mgr ? PR_disc() : null })); }
  function PR_two(n, a, view) {
    var p = PR_two_(), k, row;
    if (n === 'pricing_settings_save_v1') { for (k in a.p_changes) p.set[k] = a.p_changes[k]; return { ok: true, settings: p.set }; }
    if (n === 'booking_policy_set_v1') { if (view !== 'owner') return { ok: false, outcome: 'denied' }; p.fees[{ deposit_required: 'deposit', early_fee_per_hour: 'early', late_fee_per_hour: 'late' }[a.p_key]] = a.p_value; return { ok: true }; }
    if (n === 'guest_offer_save_v1') { row = p.offers.filter(function (o) { return o.id === a.p_offer.id; })[0]; if (!row) { row = { active: true }; p.offers.unshift(row); } var id = row.id || 'demo-n' + (++p.n); for (k in a.p_offer) row[k] = a.p_offer[k]; row.id = id; return { ok: true, offer: row }; }
    if (n === 'guest_offer_switch_v1') { p.offers.forEach(function (o) { if (o.id === a.p_id) o.active = a.p_on; }); return { ok: true, active: a.p_on }; }
    row = p.disc.filter(function (d) { return d.id === a.p_id; })[0]; if (!row) return { ok: false, outcome: 'denied' };
    if (n === 'booking_discount_sent_v1') { row.status = 'sent'; return { ok: true, amount: row.amount }; }
    if (a.p_answer !== 'reopen' && row.status !== 'waiting') return { ok: false, outcome: 'already' }; row.status = { refund: 'due', offer: 'offer', no: 'declined', reopen: 'waiting' }[a.p_answer]; return { ok: true, status: row.status };
  }
  function PR_adv(a) { // an invented year: the months asked for, each with last year's nights
    var out = [], y = Number(a.p_from.slice(0, 4)), m = Number(a.p_from.slice(5, 7)), i = 0, k; for (; i < 12; i++) { k = y + '-' + ('0' + m).slice(-2) + '-01'; if (k > a.p_to) break; var days = new Date(Date.UTC(y, m, 0)).getUTCDate(); out.push({ month: k, days: days, held_nights: i === 1 ? 2 : 0, ly_month: (y - 1) + k.slice(4), ly_days_covered: days, ly_airbnb_nights: 9 + i % 4, ly_direct_nights: 3 + i % 2, ly_held_nights: 0, ly_stays: 5 + i % 3, ly_paid_nights: 9, ly_payout_total: 13500 + i * 300 }); if (++m > 12) { m = 1; y++; } }
    return { months: out, airbnb_fee: { rate: 0.03 }, expenses: { months_covered: 6, window_end: PR_day(-1), categories: [{ category: 'cleaning', total: 21000, rows: 24, estimate_total: 0 }, { category: 'electricity', total: 16800, rows: 6, estimate_total: 0 }, { category: 'supplies', total: 7200, rows: 31, estimate_total: 5000 }, { category: 'guest_refund', total: 1800, rows: 2, estimate_total: 0 }] } };
  }
  function PR_rev() { // the monthly review, made up: supplies and cleaning cost more than the figures in use, and one internet bill is not in
    var d = PR_d(), T = PR_day(0), on = T.slice(0, 8) + '01', nx = new Date(Date.UTC(Number(T.slice(0, 4)), Number(T.slice(5, 7)), 1)).toISOString().slice(0, 10), fig = [['sup', Number(d.set.sup) || 115, 115], ['clean', Number(d.set.clean) || 540, 600]].filter(function (f) { return f[1] !== f[2] && d.kept[f[0]] !== f[2]; }).map(function (f) { return { k: f[0], from: f[1], to: f[2], big: false }; }), mis = d.kept.internet ? [] : [{ k: 'internet', label: 'Internet', n: 1, months: [CS.addDays(on, -40).slice(0, 8) + '01'], open: false }];
    return JSON.parse(JSON.stringify({ ok: true, state: fig.length || mis.length ? 'todo' : 'done', on: on, next: nx, from: CS.addDays(on, -91).slice(0, 8) + '01', to: CS.addDays(on, -1), figures: fig, missing: mis, undo: !!d.old, src: { clean_on: PR_day(-200), typed_on: PR_day(-40), site: { night: 1840, seen: PR_day(-1) }, power: { php: 11.7, on: on }, limits_on: PR_day(-3), report: CS.addDays(on, -1).slice(0, 8) + '01' } }));
  }
  function PR_revSave(a) {
    var d = PR_d(), was = JSON.stringify({ set: d.set, kept: d.kept }), o; if (a.undo) { if (!d.old) return { ok: false, outcome: 'already', review: PR_rev() }; o = JSON.parse(d.old); d.set = o.set; d.kept = o.kept; d.old = ''; return { ok: true, review: PR_rev(), settings: d.set }; }
    d.old = was; d.set = Object.assign({}, d.set); d.kept = Object.assign({}, d.kept); for (o in a.use || {}) d.set[o] = String(a.use[o]); for (o in a.keep || {}) d.kept[o] = a.keep[o]; (a.none || []).forEach(function (k) { d.kept[k] = 1; }); return { ok: true, review: PR_rev(), settings: d.set };
  }
  function PR_ev() { // a made-up year of stays, drawn by a fixed pattern: Saturdays nearly always sold, one closed week with a reason, a few nights blocked without one
    var H = PR_day(-400), T = PR_day(0), out = [], d = H, i = 0, sold = 0, paid = 0, held = [], maybe = []; while (d < T) {
      var w = new Date(d + 'T00:00:00Z').getUTCDay(), n = [1, 1, 2, 1, 3, 1, 2, 7, 1][i % 9], gap = [0, 1, 0, 0, 1, 0, 1, 1, 0, 0, 1][i % 11] && w !== 6; i++;
      if (i === 60) { for (var k = 0; k < 7; k++) held.push(CS.addDays(d, k)); d = CS.addDays(d, 7); continue; }
      if (gap) { if (i % 5 === 0) maybe.push(d); d = CS.addDays(d, 1); continue; }
      var b = CS.addDays(d, n), pay = Math.round((w === 6 ? 1560 : 1480) * n * (n >= 7 ? 0.86 : n > 1 ? 0.95 : 1)); out.push({ a: d, b: b, ch: i % 17 === 0 ? 'direct' : 'airbnb', on: CS.addDays(d, -(i % 12)), paid: pay, cut: false }); paid += pay; for (k = d; k < b && k < T; k = CS.addDays(k, 1)) sold++; d = b;
    }
    var m = T.slice(0, 7), ms = [], q; for (q = 1; q <= 3; q++) { m = CS.addDays(m + '-01', -1).slice(0, 7); ms.unshift({ month: m + '-01', gross: 40000, fee: 7000, paid: 33000, nights: 21, app_paid: 33000 }); }
    return { today: T, history_start: H, stays: out, held: held, maybe_closed: maybe, check: { nights: sold, paid: paid }, months: ms, costs: { clean: Number(PR_d().set.clean) || 450, transport: Number(PR_d().set.clean) ? 0 : 90, clean_own: !!Number(PR_d().set.clean), supplies: 115, supplies_unpriced: 0, power_night: 190, fee: 0.15 }, settings: PR_d().set || null };
  }
  function PR_from(t, may) { // select().eq().in().order().limit(), and one upsert, as the client library answers them
    var d = PR_d(), rows = t === 'rate_promotions' ? (may ? d.rows : []) : t === 'booking_rate_policy_versions' ? (may ? d.vers : []) : t === 'app_settings' && d.bnb ? [d.bnb] : [], q = { select: function () { return q; }, eq: function () { return q; }, in: function () { return q; }, order: function () { return q; }, limit: function () { return q; },
      upsert: function (v) { if (!may) return PR_no(); d.bnb = v; toast(NOTE); return Promise.resolve({ data: null, error: null }); }, then: function (ok, no) { return Promise.resolve({ data: JSON.parse(JSON.stringify(rows)), error: null }).then(ok, no); } };
    return q;
  }
  function PR_quote(url) { // the live price of a stay, in the shape of the booking site's own answer
    var g = function (k) { var m = new RegExp('[?&]' + k + '=([\\d-]+)').exec(url); return m ? m[1] : ''; }, a = g('checkin'), b = g('checkout'), c = PR_card(), fe = PR_two_().fees, out = { security_deposit: fe.deposit, stay_times: { early_fee_per_hour: fe.early, late_fee_per_hour: fe.late } }, x = a, n = 0, pct = 0, i, ns = []; if (!a || !b || b <= a) return out;
    while (x < b && n < 61) { n++; x = CS.addDays(x, 1); } c.tiers.forEach(function (t) { if (n >= t.min_nights) pct = t.pct; }); var rate = Math.round(c.base * (1 - pct / 100)), total = 0;
    for (i = 0, x = a; i < n; i++, x = CS.addDays(x, 1)) { var p = c.promotions.filter(function (r) { return r.first_night <= x && x <= r.last_night; })[0]; ns.push(p ? { date: x, rate: Number(p.nightly_rate), source: 'promo', promo: p.name } : { date: x, rate: c.auto[x] ? Math.round(c.auto[x] * (1 - pct / 100)) : rate, source: pct ? 'tier' : 'standard' }); total += ns[i].rate; }
    out.quote = { n: n, nights: ns, total: total, standard_total: c.base * n }; return out;
  }

  // ---- fetch: the edge functions the pages call, answered locally. A data: address is the placeholder picture (no network). --------
  function reply(status, o) { return Promise.resolve({ ok: status >= 200 && status < 300, status: status, json: function () { return Promise.resolve(o); } }); }
  function demoFetch(url, init) {
    url = String(url);
    if (/^data:/i.test(url)) return typeof root.fetch === 'function' ? root.fetch(url) : reply(200, {});
    var fn = /\/functions\/v1\/([\w-]+)/.exec(url), name = fn && fn[1], body = null, X = build('owner');
    try { body = init && typeof init.body === 'string' ? JSON.parse(init.body) : null; } catch (e) { body = null; }
    if (name === 'guest-reply-draft') {
      var said = (body && body.text) || 'Hi po, is an early check-in possible tomorrow? We land at 9 in the morning.';
      return reply(200, { ok: true, guest_name: (body && body.guest_name) || 'Demo Guest One', platform: body && body.platform === 'airbnb' ? 'airbnb' : 'messenger', guest_text: said, header: 'Three drafts for you. Copy one and send it yourself.',
        options: [{ label: 'Short', text: 'Hello, check-in starts at 2 in the afternoon. We will tell you if the house is ready sooner.' }, { label: 'Warm', text: 'Good morning, and thank you for letting us know. Check-in starts at 2 in the afternoon. If the house is ready sooner, we will tell you, and your bags are welcome here from the morning.' }, { label: 'With details', text: 'Thank you for the message. We cannot promise an early check-in yet, and we will confirm the morning after the cleaning is done. Your bags are welcome from 9 if you arrive first, and there is shade and water on the porch.' }],
        replies: ['Good morning, and thank you for letting us know. Check-in starts at 2 in the afternoon. If the house is ready sooner, we will tell you, and your bags are welcome here from the morning.',
          'Thank you for the message. We cannot promise an early check-in yet, and we will confirm the morning after the cleaning is done. Your bags are welcome from 9 if you arrive first.'] });
    }
    if (name === 'staff-guest-details') {
      var on = { name: 'Demo Guest One', phone: '', email: '', id_on_file: false, companions: [], guest_id: '00000000-0000-4000-8000-0000000000d1', stay_preferences: noteSeed(CS.manilaToday(new Date())).g1 }, act = body && body.action; // guest_id and stay_preferences are demo-only: the live context does not send them yet
      if (act === 'extract') return reply(200, { ok: true, stay: X.stay, on_file: on, proposal: { phone: '0900-000-0000', email: 'demo.guest.one@example.invalid', guests: 2, nationality: 'Demo', companions: ['Demo Companion One'], ids: [], images: ((body && body.images) || []).map(function () { return 'other'; }) } });
      if (act === 'save') { toast(NOTE); return reply(200, { ok: true, saved: [] }); }
      return reply(200, { ok: true, stay: X.stay, on_file: on });
    }
    if (name === 'availability') return reply(200, X.home.calendar.map(function (c) { return { checkin_date: c.checkin_date, checkout_date: c.checkout_date }; }).concat([{ checkin_date: PR_day(19), checkout_date: PR_day(22) }])); // 3.11.6: nights that are taken, nothing about who
    if (name === 'rate-card') return reply(200, PR_quote(url));
    if (name === 'notify-cleaner-payment') { toast(NOTE); return reply(200, { ok: true, total: 0, ref: 'CASCADE-DEMO0001' }); }
    if (name === 'upload-photo') return reply(200, { ok: true, path: 'demo/receipt.jpg' });
    if (/manual\/index\.json/.test(url)) return reply(200, [{ title: 'Aircon does not cool', id: 'aircon' }, { title: 'Hot water heater', id: 'heater' }, { title: 'Brownout: what to do', id: 'brownout' }]);
    if (name === 'weather-proxy') {
      var lat = Number(body && body.lat), lon = Number(body && body.lon), here = !!body && body.lat != null && isFinite(lat) && isFinite(lon); // "Here" is a POST body, never a query string
      return reply(200, { source: 'demo', fetched_at: new Date().toISOString(), current: X.home.weather.current, // s112: the same answer, labelled with the place it is for
        place: here ? { label: 'Near you', lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100, kind: 'here' } : { label: 'Cascade, Bria Homes, General Santos', lat: 6.1545, lon: 125.1852, kind: 'cascade' } });
    }
    return reply(404, { error: 'not part of the demo' });
  }

  // ---- s112: the demo has no real GPS. The Weather "Here" tab asks this instead: a made-up spot about 3 km from the house, answered after a short pause.
  var geo = { getCurrentPosition: function (ok) { setTimeout(function () { ok({ coords: { latitude: 6.13187, longitude: 125.16422, accuracy: 40 }, timestamp: Date.now() }); }, 300); } };

  // ---- the page furniture: a "Demo data" pill and a role switcher on every screen -------------------------------------------------
  var STYLE = '.demo-bar{position:sticky;top:0;z-index:40;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px;padding:2px 8px;background:var(--card);border-bottom:1px solid var(--border-strong)}' +
    '.demo-roles{display:flex;flex-wrap:wrap;gap:4px}.demo-bar{flex-wrap:nowrap}.demo-bar .pill{min-height:26px;padding:0 6px;flex:none}.demo-roles{flex-wrap:nowrap;gap:2px;overflow-x:auto;max-width:100vw;min-width:0}.demo-roles button{flex:none;white-space:nowrap;min-height:44px;min-width:44px;padding:0 5px;border-radius:var(--r-md);border:1px solid var(--border);background:var(--muted);color:var(--fg);font:600 13px/18px var(--font-ui);cursor:pointer}' +
    '.demo-roles button[aria-pressed="true"]{background:var(--primary);border-color:var(--primary);color:var(--primary-fg)}.demo-on .appbar{top:var(--demo-h,52px)}';
  var scriptDir = ''; try { if (root.document && root.document.currentScript) scriptDir = new URL('./', root.document.currentScript.src).pathname; } catch (e) {}
  function rootPath() { return scriptDir || '/'; }

  function mount() {
    var doc = root.document; if (!doc || !active || doc.getElementById('demo-bar')) return;
    var role = roleFrom(root.location.search), em = emptyFrom(root.location.search), keep = em ? '&empty' + (em === 'none' ? '=none' : '') : '', st = doc.createElement('style'), bar = doc.createElement('div');
    st.textContent = STYLE; doc.head.appendChild(st);
    bar.id = 'demo-bar'; bar.className = 'demo-bar'; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Demo controls'); bar.innerHTML = barHtml(role);
    doc.body.insertBefore(bar, doc.body.firstChild); doc.documentElement.classList.add('demo-on');
    var size = function () { doc.documentElement.style.setProperty('--demo-h', bar.offsetHeight + 'px'); }; size(); root.addEventListener('resize', size);
    bar.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-demo-role]'); if (!b) return;
      root.location.assign(switchUrl(root.location, b.getAttribute('data-demo-role'), rootPath()));
    });
    // every in-app link keeps ?demo&role=, including the ones the app draws later
    var fix = function () { Array.prototype.forEach.call(doc.querySelectorAll('a[href]'), function (a) { var h = demoHref(a.getAttribute('href'), role, keep); if (h) a.setAttribute('href', h); }); }, queued = false;
    fix();
    new MutationObserver(function () { if (queued) return; queued = true; (root.requestAnimationFrame || root.setTimeout)(function () { queued = false; fix(); }); }).observe(doc.body, { childList: true, subtree: true });
  }
  if (active && root.document) { if (root.document.body) mount(); else root.document.addEventListener('DOMContentLoaded', mount); }

  return {
    active: active, ROLES: ROLES, VIEWS: VIEWS, NOTE: NOTE, WRITES: WRITES, isDemo: isDemo, roleFrom: roleFrom, emptyFrom: emptyFrom, role: function () { return roleFrom(root.location && root.location.search); },
    onNote: function (fn) { hook = fn; }, demoHref: demoHref, switchUrl: switchUrl, barHtml: barHtml, build: build, noteSeed: noteSeed, client: client, fetch: demoFetch, toast: toast, idPlaceholder: idPlaceholder, geo: geo
  };
});
