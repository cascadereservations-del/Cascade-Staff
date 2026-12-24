/* Cascade Staff: Pricing (#pricing, #pricing/rates, #pricing/confirm, #pricing/advisor), owner and admin; finance sees the advisor only (global PR_Pricing). Boards: canvas 9WZZ1Mmctmf6jSxRVvsjPZ (Dec 23) and Pricing part two (Dec 24):
   groups that start closed, promotions and guest tiers (PR_offers.js), Automatic prices, editable fees, loss warnings. It writes only through the server functions: save_rate_promotion_v1 and end_rate_promotion_v1 (a night's
   own price), publish_rate_card_v1 (standard rate and stay discounts), pricing_settings_save_v1 (limits, rules, tiers, the mode), booking_policy_set_v1 (fees and deposit, owner only). The server checks each again.
   What is typed is a draft until Put it live. Bookings already made keep the price stored with them. On a server without pricing_desk_v1 the tab works as before: limits and rules stay on this phone, no offers. */
(function () {
  'use strict';
  var W = typeof window !== 'undefined' ? window : {}, S = null, KEEP = null, DRAFT = null, // DRAFT: changes typed but not published, kept while the app stays open
       CALL_MS = 20000, AHEAD = 12, LONG = 28;
  var OLD_KEY = 'cascade.priceAdvisor.v1', KEY = 'cs_pricing_v1'; // OLD_KEY: the dashboard advisor's figures on this phone (same address), so what was typed there is still here
  var MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  // It starts with no price idea: nothing on record shows yet that a weekend or holiday raise, or a last-minute cut, pays (owner, Dec 24: hold the Saturday idea).
  var RULES = { moved: 0, mode: 1, won: 0, w: 10, hon: 0, h: 0, lon: 0, l: 10, bon: 0, b: 5, hol: null, lo: '', hi: '', keep: '', over: '', useExp: 1, sup: '' }, FIGS = ['keep', 'over', 'sup', 'useExp']; // FIGS: what someone typed for the Advisor, shared by every phone (price_advisor_settings_save_v1); limits and rules are pricing_settings
  var OF = null, RV = null; // PR_offers.js and PR_review.js, tied to this screen
  function L() { return W.PR_LIB; }
  function V() { return W.PR_ADVICE; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function icon(n, c) { return W.ICON ? W.ICON(n, c || 's16') : ''; }
  function peso(n) { return '\u20b1' + Math.round(Number(n)).toLocaleString('en-PH'); }
  function rng(l) { var a = Math.min.apply(null, l), b = Math.max.apply(null, l); return a === b ? peso(a) : peso(a) + ' to ' + peso(b); }
  function nights(n) { return n + (n === 1 ? ' night' : ' nights'); }
  function dd(d) { return Number(d.slice(8)) + ' ' + MON[Number(d.slice(5, 7)) - 1].slice(0, 3); }
  function dw(d) { return WD[new Date(d + 'T00:00:00Z').getUTCDay()] + ' ' + dd(d); }
  function dy(d) { return dd(d) + (S && d.slice(0, 4) === S.today.slice(0, 4) ? '' : ' ' + d.slice(0, 4)); }
  function dr(a, b) { return a === b ? dy(a) : a.slice(0, 7) === b.slice(0, 7) ? Number(a.slice(8)) + ' to ' + dy(b) : (a.slice(0, 4) === b.slice(0, 4) ? dd(a) : dy(a)) + ' to ' + dy(b); }
  function dl(d) { return Number(d.slice(8)) + ' ' + MON[Number(d.slice(5, 7)) - 1]; }
  function mname(m) { return MON[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(0, 4); }
  function isMgr(r) { return r === 'owner' || r === 'admin'; }
  function cat(c) { var s = String(c).replace(/_/g, ' '); return s.charAt(0).toUpperCase() + s.slice(1); }

  // ---- what stays on this phone
  function ls() { try { return S && S.o.demo ? null : W.localStorage || null; } catch (e) { return null; } }
  function readKept() {
    var k = {}, i; for (i in RULES) k[i] = RULES[i]; if (KEEP) { for (i in KEEP) k[i] = KEEP[i]; return k; } var s = ls(); if (!s) return k;
    try { var o = JSON.parse(s.getItem(OLD_KEY) || 'null') || {}; if (/^\d+$/.test(o.minPrice)) k.lo = o.minPrice; if (/^\d+$/.test(o.maxPrice)) k.hi = o.maxPrice; if (/^\d+$/.test(o.overhead)) k.over = o.overhead; } catch (e) { /* nothing kept */ }
    try { take(k, was(JSON.parse(s.getItem(KEY) || 'null') || {}), Object.keys(RULES)); } catch (e) { /* nothing kept */ }
    return k;
  }
  function take(k, n, ks) { ks.forEach(function (i) { if (Object.prototype.hasOwnProperty.call(n, i) && (i === 'hol' ? Array.isArray(n[i]) : n[i] !== null && typeof n[i] !== 'object')) k[i] = n[i]; }); }
  function was(n) { if (n.sup !== undefined || n.w === undefined) return n; if (Number(n.w) === 10) delete n.won; if (Number(n.h) === 15) { delete n.h; delete n.hon; } if (Number(n.l) === 10) delete n.lon; return n; } // kept by 3.11.6 or 3.11.7: starting values nobody changed give way to today's
  function keep() { KEEP = S.k; var s = ls(); try { if (s) s.setItem(KEY, JSON.stringify(S.k)); } catch (e) { /* kept for this visit only */ } share(); }
  function share() { // a burst of typing is one save
    var me = S, o = {}; if (!S.ev || !S.mgr || FIGS.every(function (i) { return S.k[i] === (S.sent || {})[i]; })) return; FIGS.forEach(function (i) { o[i] = S.k[i]; }); clearTimeout(S.stm);
    S.stm = setTimeout(function () { S.sent = o; rpc('price_advisor_settings_save_v1', { p_property_id: me.o.propertyId, p_settings: o }).then(function (r) { if (r.error && S === me) { S.sent = {}; say('Not saved for the other phones yet. Check the connection.'); } }); }, 700);
  }
  function phoneLim(k) { k = k || S.k; var b = S.card ? Number(S.card.base) : 0, lo = L().num(k.lo), hi = L().num(k.hi); return { lo: lo > 0 ? lo : Math.round(b * 0.6 / 50) * 50, hi: hi > 0 ? hi : Math.round(b * 2.5 / 50) * 50 }; } // wide until the owner sets his own, so a slip of the finger (178 or 17,800) is still caught

  // ---- settings: what is live (cur) and what is typed (ev). One list for the server's settings, the fees, and the phone's own copy on an older server.
  var SET = { lo: ['Lowest price', 'php'], hi: ['Highest price', 'php'], won: ['Raise on weekends', 'sw'], w: ['Weekend raise', 'pct'], wd: ['Weekend nights', 'days'], hon: ['Raise on holidays', 'sw'], h: ['Holiday raise', 'pct'], lon: ['Lower when still open', 'sw'], l: ['Lower when still open by', 'pct'], bon: ['Raise beside a booking', 'sw'], b: ['Raise beside a booking by', 'pct'], hol: ['Holidays and festivals', 'list'],
    regon: ['Regular discount', 'sw'], reg: ['Regular discount', 'pct'], vipon: ['VIP discount', 'sw'], vip: ['VIP discount', 'pct'], tmax: ['The most a tier can get', 'pct'], tauto: ['Applies by itself for', 'who'], dep: ['Refundable deposit', 'php'], early: ['Early check-in, an hour', 'php'], late: ['Late check-out, an hour', 'php'] };
  var FEES = { dep: 'deposit_required', early: 'early_fee_per_hour', late: 'late_fee_per_hour' };
  function cur(k) {
    var s = S.desk && S.desk.settings, f; if (!s) return k === 'lo' || k === 'hi' ? phoneLim()[k] : k === 'wd' ? [6] : k === 'ln' ? 2 : k === 'hol' ? S.k.hol || L().HOL : k === 'mode' ? (Number(S.k.mode) ? 'suggest' : 'off') : S.k[k];
    if (FEES[k]) { f = S.desk.fees || {}; return f[{ dep: 'deposit', early: 'early', late: 'late' }[k]]; }
    return k === 'disc' ? (s.discounts_on ? 1 : 0) : k === 'won' ? +s.weekend.on : k === 'w' ? s.weekend.pct : k === 'wd' ? s.weekend.days : k === 'hon' ? +s.holiday.on : k === 'h' ? s.holiday.pct : k === 'lon' ? +s.soon.on : k === 'l' ? s.soon.pct : k === 'ln' ? s.soon.days : k === 'bon' ? +s.beside.on : k === 'b' ? s.beside.pct : k === 'hol' ? s.holidays :
      k === 'regon' ? +s.tiers.regular.on : k === 'reg' ? s.tiers.regular.pct : k === 'vipon' ? +s.tiers.vip.on : k === 'vip' ? s.tiers.vip.pct : k === 'tmax' ? s.tier_max : k === 'tauto' ? s.auto_tiers.slice().sort().join(',') : s[k]; // lo, hi, mode
  }
  function ev(k) { return Object.prototype.hasOwnProperty.call(S.e, k) ? S.e[k] : cur(k); }
  function iv(k) { var v = ev(k); return SET[k][1] === 'php' && typeof v === 'number' ? v.toLocaleString('en-PH') : v; } // in a box: 2,400 until someone types
  function same(k, v) { var c = cur(k), t = SET[k][1]; return t === 'php' || t === 'pct' ? L().num(v) === Number(c) : JSON.stringify(v) === JSON.stringify(c); }
  function edit(k, v) { S.sure = 0; if (same(k, v)) delete S.e[k]; else S.e[k] = v; }
  function dayL(l) { return W.PR_OFFERS ? W.PR_OFFERS.dayWords(l) || 'every night' : l.map(function (d) { return WD[d]; }).join(', '); }
  function sv(k, v) { var t = SET[k][1], n = L().num(v); return t === 'php' ? (n >= 0 ? peso(n) : '?') : t === 'pct' ? (n >= 0 ? n + '%' : '?') : t === 'sw' ? (Number(v) ? 'on' : 'off') : t === 'days' ? dayL(v) : t === 'list' ? v.length + (v.length === 1 ? ' date' : ' dates') : { vip: 'VIP only', 'regular,vip': 'Regular and VIP', '': 'nobody' }[v] || v; }
  function outOf(get) { // the server's shape of the groups that hold an edited value; get(k) says which value goes in
    var o = {}, t = S.desk.settings.tiers, has = function () { return [].some.call(arguments, function (k) { return Object.prototype.hasOwnProperty.call(S.e, k); }); }, n = function (k) { return L().num(get(k)); }, on = function (k) { return !!Number(get(k)); };
    if (has('lo')) o.lo = n('lo'); if (has('hi')) o.hi = n('hi'); if (has('tmax')) o.tier_max = n('tmax'); if (has('tauto')) o.auto_tiers = String(get('tauto')).split(',').filter(Boolean); if (has('hol')) o.holidays = get('hol');
    if (has('won', 'w', 'wd')) o.weekend = { on: on('won'), pct: n('w'), days: get('wd') }; if (has('hon', 'h')) o.holiday = { on: on('hon'), pct: n('h') }; if (has('lon', 'l')) o.soon = { on: on('lon'), pct: n('l'), days: Number(cur('ln')) }; if (has('bon', 'b')) o.beside = { on: on('bon'), pct: n('b') };
    if (has('regon', 'reg', 'vipon', 'vip')) o.tiers = { returning: t.returning, regular: { on: on('regon'), pct: n('reg') }, vip: { on: on('vipon'), pct: n('vip') } }; return o;
  }
  function setBad() { // the first thing wrong in what is typed, in words
    var n = function (k) { return L().num(ev(k)); }, bs = S.draft ? L().num(S.draft.base) : Number(S.card.base), x; if (!(bs > 0)) bs = Number(S.card.base);
    if (['w', 'h', 'l', 'b'].some(function (k) { return !(n(k) >= 0 && n(k) <= 50); })) return 'A rule can\u2019t move the price by more than 50%.';
    if (!(n('lo') > 0) || !(n('hi') > 0)) return 'Type both limits in pesos.'; if (n('lo') >= n('hi')) return 'The lowest price has to be under the highest.'; if (n('lo') > bs || n('hi') < bs) return 'Your standard rate, ' + peso(bs) + ', has to sit between the limits.'; x = (S.card.upcoming || []).filter(function (u) { return n('lo') > Number(u.base) || n('hi') < Number(u.base); })[0]; if (x) return 'The rate from ' + dy(x.effective_from) + ', ' + peso(x.base) + ', has to sit between the limits too.';
    if (Number(ev('won')) && !ev('wd').length) return 'Pick at least one weekend night.';
    if (!S.desk) return ''; if (['reg', 'vip', 'tmax'].some(function (k) { return !(n(k) >= 0 && n(k) <= 50); })) return 'A tier discount is between 0 and 50%.'; x = Math.max(Number(ev('regon')) ? n('reg') : 0, Number(ev('vipon')) ? n('vip') : 0); if (x > n('tmax')) return 'A tier has more than the most a tier can get, ' + n('tmax') + '%.';
    return ['dep', 'early', 'late'].some(function (k) { return Object.prototype.hasOwnProperty.call(S.e, k) && !(n(k) >= 0 && n(k) <= 100000); }) ? 'Type the fees and the deposit in pesos.' : '';
  }
  function lim() { return { lo: Number(cur('lo')), hi: Number(cur('hi')) }; }
  function limE() { var a = L().num(ev('lo')), z = L().num(ev('hi')), l = lim(); return { lo: a > 0 ? a : l.lo, hi: z > 0 ? z : l.hi }; }
  function mode() { return cur('mode'); }
  function rules() { var r = {}; ['won', 'w', 'wd', 'hon', 'h', 'lon', 'l', 'ln', 'bon', 'b', 'hol'].forEach(function (k) { r[k] = cur(k); }); return r; }
  function costs() { return S.desk && S.desk.costs || null; }

  // ---- server
  function run(f) {
    return new Promise(function (res) {
      var done = false, tm = setTimeout(function () { fin({ error: { message: 'timeout' } }); }, CALL_MS);
      function fin(r) { if (done) return; done = true; clearTimeout(tm); res(r || { error: { message: 'empty' } }); }
      try { Promise.resolve(f()).then(fin, function (e) { fin({ error: e || { message: 'failed' } }); }); } catch (e) { fin({ error: e }); }
    });
  }
  function tbl(n) { var c = S.o.client; return S.o.demo ? c.pricingTable(n) : c.from(n); }
  function rpc(n, a) { return run(function () { return S.o.client.rpc(n, a); }); }
  function table(n, cols, by, k) { return run(function () { return tbl(n).select(cols).eq('property_id', S.o.propertyId).order(by, { ascending: false }).limit(k); }); }
  function pub(path) { return run(function () { return S.o.pub(path).then(function (d) { return { data: d }; }); }); }
  function loadPrices() {
    var me = S;
    return Promise.all([rpc('get_rate_card_v1', { p_property_id: S.o.propertyId }), S.mgr ? table('rate_promotions', 'id, name, first_night, last_night, nightly_rate, active, updated_at', 'first_night', 200) : { data: [] }, rpc('pricing_desk_v1', { p_property_id: S.o.propertyId })]).then(function (r) {
      var old = r[2].error && (r[2].error.code === 'PGRST202' || /could not find the function/i.test(r[2].error.message || '')); // a server from before part two
      if (S !== me) return; if (r[0].error || !r[0].data || !(Number(r[0].data.base) > 0) || r[1].error || (!old && (r[2].error || !r[2].data || !r[2].data.ok))) { S.err = 1; return; }
      S.err = 0; S.desk = old ? null : r[2].data; oneCost(); S.card = r[0].data; S.rows = r[1].data || []; S.promos = S.rows.filter(function (p) { return p.active && p.last_night >= S.today; }).sort(function (a, b) { return a.first_night < b.first_night ? -1 : 1; });
      if (S.o.onRate) S.o.onRate(S.card); if (!S.draft) S.draft = fresh(); bring();
    });
  }
  function load() {
    var me = S; S.err = 0; draw();
    loadPrices().then(function () { if (S === me) { draw(); if (S.tab === 'advisor') loadAdv(); } });
    loadEv(); if (!S.mgr) return; if (RV) RV.load();
    pub('availability').then(function (r) { if (S !== me) return; if (r.error || !Array.isArray(r.data)) S.calErr = 1; else { S.calErr = 0; S.taken = {}; r.data.forEach(function (e) { if (e.checkin_date < e.checkout_date) L().range(e.checkin_date, L().add(e.checkout_date, -1)).forEach(function (d) { S.taken[d] = 1; }); }); } draw(); });
    pub('rate-card?checkin=' + L().add(S.today, 30) + '&checkout=' + L().add(S.today, 31)).then(function (r) { if (S !== me) return; S.fees = r.data && !r.error ? { dep: r.data.security_deposit, st: r.data.stay_times || {} } : null; if (S.tab === 'rates' && !S.form) draw(); });
    run(function () { return tbl('app_settings').select('key,value').in('key', ['airbnb_price']); }).then(function (r) {
      if (S !== me) return; var v = r.data && r.data[0] && r.data[0].value; if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { v = null; } }
      S.bnb = { read: !r.error, night: v && Number(v.night) > 0 ? Number(v.night) : null, seen: v && v.seen || '' }; if (S.draft && S.draft.bnb === null) S.draft.bnb = S.bnb.night ? String(S.bnb.night) : ''; if (S.tab === 'rates' && !S.form) draw();
    });
    table('booking_rate_policy_versions', 'id, effective_from, effective_to, nightly_rate, terms, approved_at', 'effective_from', 20).then(function (r) { if (S !== me) return; S.vers = r.error ? null : r.data; if (S.tab === 'rates' && !S.form) draw(); });
  }
  function loadEv() { // the records behind the advice, and the figures someone typed. A server without it answers with an error: the Advisor then works as before
    var me = S; if (!V()) return Promise.resolve();
    return rpc('price_advisor_evidence_v1', { p_property_id: S.o.propertyId }).then(function (r) { if (S !== me || r.error || !r.data || !Array.isArray(r.data.stays)) return; S.ev = r.data; S.sent = {}; FIGS.forEach(function (i) { S.sent[i] = RULES[i]; }); if (r.data.settings) { take(S.k, r.data.settings, FIGS); take(S.sent, r.data.settings, FIGS); KEEP = S.k; } readEv(); if (!S.form) draw(); });
  }
  function figures(o) { S.sent = {}; FIGS.forEach(function (i) { S.sent[i] = S.k[i]; }); S.sent.sup = S.k.sup = String((o || {}).sup || ''); keep(); } // the review changed a figure on the server: this phone takes it over
  function payRate() { var me = S; S.busy = 1; S.msg = ''; S.undo = null; draw(); return rpc('price_advisor_settings_save_v1', { p_property_id: S.o.propertyId, p_settings: { clean: '' } }).then(function (r) { if (S !== me) return; return Promise.all([loadPrices(), loadEv(), RV.load()]).then(function () { if (S !== me) return; S.busy = 0; S.msg = r.error ? 'Nothing was saved. Check the connection and try again.' : 'Cleaning and transport follow the pay rate again.'; draw(); seen(); }); }); }
  function readEv() { S.rec = V().read(S.ev, S.k.sup); S.chk = V().check(S.ev, S.rec); oneCost(); }
  function oneCost() { var c = S.desk && S.desk.costs, r = S.rec && S.rec.cost; if (c && r && r.clean > 0) { c.stay = Math.round(r.stay); if (r.night !== null) c.night = Math.round(r.night); } } // the warnings count with the Advisor's figure, also while the supplies are being typed
  function loadAdv() {
    var me = S, a = S.adv, tag = a.from + a.to; if (a.tag === tag && !a.err) return; a.tag = tag; a.data = null; a.err = 0; a.occ = {}; draw();
    rpc('price_advisor_inputs_v1', { p_property_id: S.o.propertyId, p_from: a.from + '-01', p_to: a.to + '-01' }).then(function (r) { if (S !== me || a.tag !== tag) return; if (r.error || !r.data || !Array.isArray(r.data.months)) a.err = 1; else { a.data = r.data; a.months = r.data.months.map(L().month); a.costs = L().costs(r.data.expenses); } draw(); });
  }

  // ---- shared pieces
  function skel(h) { return '<div class="skel" style="height:' + h + 'px"></div>'; }
  function errHtml(w, act) { return '<p class="errbox" role="alert">' + icon('alert') + '<span>' + esc(w) + '</span></p><button class="btn btn-secondary btn-block" type="button" data-pr="' + act + '">Try again</button>'; }
  function warn(w) { return w ? '<p class="PR_warn" role="alert">' + esc(w) + '</p>' : ''; }
  function msgHtml() { return S.msg ? '<div class="PR_done" role="status" id="PR_msg"><span>' + esc(S.msg) + '</span>' + (S.undo ? '<button type="button" class="LC_link" data-pr="undo">Undo</button>' : '') + '</div>' : ''; }
  function li(t, small, right, cls) { return '<div class="PR_li' + (cls ? ' ' + cls : '') + '"><span class="PR_lt">' + esc(t) + (small ? '<small>' + esc(small) + '</small>' : '') + '</span>' + right + '</div>'; }
  function b(x, id) { return '<b class="num"' + (id ? ' id="' + id + '"' : '') + '>' + esc(x) + '</b>'; }
  function inp(id, v, label, o) { o = o || {}; return '<span class="input PR_in' + (o.cls ? ' ' + o.cls : '') + '">' + (o.peso ? '<span aria-hidden="true">\u20b1</span>' : '') + '<input id="' + id + '" type="text" inputmode="' + (o.text ? 'text' : 'decimal') + '" autocomplete="off" maxlength="' + (o.max || 9) + '"' + (label ? ' aria-label="' + esc(label) + '"' : '') + ' placeholder="' + esc(o.ph || '') + '" value="' + esc(v) + '">' + (o.pct ? '<span aria-hidden="true">%</span>' : '') + '</span>'; }
  function field(label, id, html, help) { return '<div class="field"><label for="' + id + '">' + esc(label) + '</label>' + html + (help ? '<p class="help PR_h">' + esc(help) + '</p>' : '') + '</div>'; }
  function box(title, sub, html, id) { return '<section class="card glass PR_box"' + (id ? ' id="' + id + '"' : '') + '><div><h2 class="PR_t">' + esc(title) + '</h2>' + (sub ? '<p class="help PR_h">' + esc(sub) + '</p>' : '') + '</div>' + html + '</section>'; }
  function fold(k, t, html) { return '<details class="PR_fold" data-fold="' + k + '"' + (S.open[k] ? ' open' : '') + '><summary>' + esc(t) + '</summary><div class="PR_fb">' + html + '</div></details>'; }
  // a closed row and its group: the figure that matters stays in view, the rest opens under it. o.w: 'w' or 'd', the small line is a warning. o.c: 'todo' (amber, waits for him), 'ok' (green, done or passed) or 'bad' (red), a soft colour behind the figure
  function R(k, t, small, val, body, o) { var w = o && o.w; return '<details class="PR_R" id="PR_R_' + k + '" data-fold="r-' + k + '"' + (S.open['r-' + k] ? ' open' : '') + '><summary><span class="PR_Rt">' + esc(t) + (small ? '<small' + (w ? ' class="' + w + '"' : '') + '>' + (w ? icon('alert') : '') + '<span>' + esc(small) + '</span></small>' : '') + '</span>' + (val === '' ? '' : o && o.c ? '<b class="num PR_ch ' + o.c + '">' + esc(val) + '</b>' : b(val)) + '</summary><div class="PR_Rb">' + body + '</div></details>'; }
  // the group's own tint: money green, records indigo, offers plum, extras clay, the market teal (the app's own tile colours, 14% strong behind the icon)
  var TINT = { Prices: ['green', 'cash'], Offers: ['plum', 'star'], Extras: ['clay', 'clock'], 'Your records': ['indigo', 'book'], 'Your numbers': ['green', 'wallet'], 'The market': ['teal', 'dash'], 'Nightly prices': ['indigo', 'calendar'] };
  function G(title, html) { var c = TINT[title]; return (title ? '<h2 class="PR_GH">' + (c ? '<i class="PR_gi" style="--tile:var(--v5-tile-' + c[0] + ')" aria-hidden="true">' + icon(c[1]) + '</i>' : '') + esc(title) + '</h2>' : '') + '<section class="card glass PR_G">' + html + '</section>'; }
  function seg(name, act, list, on) { return '<div class="LC_seg PR_seg" role="radiogroup" aria-label="' + esc(name) + '">' + list.map(function (x) { return '<button type="button" role="radio" data-pr="' + act + '" data-v="' + x[0] + '" aria-checked="' + (x[0] === on) + '" aria-pressed="' + (x[0] === on) + '">' + esc(x[1]) + '</button>'; }).join('') + '</div>'; }

  // ---- Calendar
  function sugOf(d) { return L().suggest(d, { card: S.card, rules: S.r || (S.r = rules()), lim: lim(), today: S.today, taken: S.taken || {} }); }
  function priceAt(d) { var p = L().own(S.promos, d), a = S.card.auto || {}; return p ? Number(p.nightly_rate) : Number(a[d] || L().cardOn(S.card, d).base); }
  function sel() { return S.a ? L().range(S.a, S.b) : []; }
  function calHtml() {
    var m = S.m, pad = (new Date(m + '-01T00:00:00Z').getUTCDay() + 6) % 7, h = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(function (x) { return '<span class="dow" aria-hidden="true">' + x + '</span>'; }).join(''), i;
    for (i = 0; i < pad; i++) h += '<span></span>';
    for (i = 1; i <= L().monthDays(m); i++) {
      var d = m + '-' + ('0' + i).slice(-2), past = d < S.today, bk = !!(S.taken && S.taken[d]), off = past || bk || !S.taken, mine = !off && L().own(S.promos, d), g = !off && !mine && mode() === 'suggest' ? sugOf(d) : null, up = g && g.m ? (g.p > priceAt(d) ? 1 : -1) : 0;
      h += '<button type="button" class="PR_d' + (past ? ' past' : bk ? ' bk' : mine ? ' own' : '') + (S.a && d >= S.a && d <= S.b ? ' sel' : '') + '" data-pr="day" data-v="' + d + '"' + (off ? ' disabled' : '') + ' aria-pressed="' + !!(S.a && d >= S.a && d <= S.b) + '" aria-label="' + esc(dw(d) + ', ' + (past ? 'past' : bk ? 'booked' : peso(priceAt(d)) + (mine ? ', your price' : up ? ', suggested ' + peso(g.p) : ''))) + '"><span class="PR_n">' + i + '</span>' + (off ? '' : '<span class="PR_p num">' + Math.round(priceAt(d)).toLocaleString('en-PH') + '</span>') + (up ? '<span class="PR_s num ' + (up > 0 ? 'hi' : 'lo') + '">' + g.p.toLocaleString('en-PH') + '</span>' : '') + '</button>';
    }
    var first = m <= S.today.slice(0, 7), last = m >= L().monthAdd(S.today.slice(0, 7), AHEAD);
    return '<section class="PR_cal" aria-label="Price calendar"><div class="PR_mh"><button type="button" class="PR_nav" data-pr="prev" aria-label="Previous month"' + (first ? ' disabled' : '') + '>' + icon('back', 's24') + '</button><h2 id="PR_month">' + esc(mname(m)) + '</h2><button type="button" class="PR_nav" data-pr="next" aria-label="Next month"' + (last ? ' disabled' : '') + '>' + icon('chev', 's24') + '</button></div>' +
      '<div class="PR_g" role="group" aria-labelledby="PR_month">' + h + '</div><p class="PR_key"><span><i class="k own"></i>Your price</span><span><i class="k bk"></i>Booked</span>' + (mode() === 'suggest' && moving().length ? '<span><b class="hi">1,960</b>Could be higher</span><span><b class="lo">1,600</b>Could be lower</span>' : '') + '</p>' + (S.calErr ? errHtml('The bookings did not load, so no night can be priced yet.', 'again') : '') + '</section>';
  }
  function calc() { // everything the price box says, from what is picked and typed
    var T = sel(), base = Number(L().cardOn(S.card, S.a).base), v = L().num(S.val), typed = String(S.val).trim() !== '', l = lim(), out = { T: T, base: base, l: l, typed: typed, mine: T.filter(function (d) { return L().own(S.promos, d); }) };
    if (S.unit === 'pct' && typed) { out.pctBad = !(v > 0 && v < 100); v = out.pctBad ? NaN : L().tierRate(base, v); }
    out.v = Math.round(v); out.to = S.rep || !out.mine.length ? T : T.filter(function (d) { return !L().own(S.promos, d); });
    out.bad = !typed ? '' : out.pctBad ? 'Type a % between 0 and 100.' : !(v > 0) ? 'Type a price in pesos, like 1,950.' : out.v < l.lo ? peso(out.v) + ' is under your lowest price, ' + peso(l.lo) + '. Change the limit in Advisor first.' : out.v > l.hi ? peso(out.v) + ' is over your highest price, ' + peso(l.hi) + '. Change the limit in Advisor first.' : '';
    out.w = typed && !out.bad ? L().worth(out.v, 1, costs()) : null; // a guest can book one of these nights alone
    var nm = S.nm.trim(); if (!out.bad && nm && nm.length < 3) out.bad = 'A name guests see has 3 letters or more.';
    out.no = !typed || !!out.bad || !out.to.length || S.busy; out.want = {}; if (typed && !out.bad) out.to.forEach(function (d) { out.want[d] = { p: out.v, n: nm || defName(out.v, base) }; });
    return out;
  }
  function defName(p, base) { return p > base ? 'Seasonal rate' : 'Special rate'; } // the server asks for a name; Cassy may say it to a guest
  function after(want) { return L().runs(want).map(function (r) { return { first_night: r.a, last_night: r.b, nightly_rate: r.p, name: r.n }; }).concat(S.promos); } // own() takes the first match, so the new prices win
  function qWords(q) { return q.mine === q.n ? 'No stay discount on a price you set' : q.pct ? q.pct + '% stay discount' + (q.mine ? ' on the other nights' : ' included') : q.n === 1 ? 'No stay discount for one night' : 'No stay discount'; }
  function saveBits() { // the parts that change while typing; the boxes being typed in are never redrawn
    var c = calc(), q2 = c.typed && !c.bad && c.to.length ? L().quote(S.card, after(c.want), S.a, L().add(S.b, 1)) : null, long = c.T.length >= LONG;
    var clash = c.typed && c.mine.length ? '<div class="PR_warn"><span>' + esc(nights(c.mine.length) + (c.mine.length === 1 ? ' already has' : ' already have') + ' your price, ' + rng(c.mine.map(priceAt)) + '.') + '</span>' + seg('Nights already priced', 'rep', [['0', 'Keep it'], ['1', 'Replace it']], S.rep ? '1' : '0') + '</div>' : '';
    return { hint: c.typed && !c.bad ? (S.unit === 'pct' ? peso(c.v) + ' a night' : c.v === c.base ? 'The same as the standard rate' : Math.abs(Math.round((c.v / c.base - 1) * 100)) + '% ' + (c.v > c.base ? 'over' : 'under') + ' the standard rate') : '', bad: warn(c.bad) + clash + ownWarn(c),
      btn: '<button class="btn ' + (S.sure && c.w && c.w.kind === 'lose' ? 'btn-danger' : 'btn-primary') + ' btn-block" type="button" data-pr="save"' + (c.no ? ' disabled' : '') + '>' + (S.busy ? 'Saving' : S.sure && c.w && c.w.kind === 'lose' ? 'Tap again to save at a loss' : c.no ? 'Save this price' : 'Save ' + esc(peso(c.v)) + ' for ' + nights(c.to.length)) + '</button>',
      pay: (function () { var q = L().quote(S.card, S.promos, S.a, L().add(S.b, 1)); return long ? '<p class="sub PR_h">A stay of ' + LONG + ' nights or more is priced by the host, not by the site or Cassy.</p>' : li('Now', qWords(q), b(peso(q.total))) + (q2 ? li('After you save', qWords(q2), b(peso(q2.total))) : ''); })() };
  }
  function ownWarn(c) { // the owner's own price against his costs and against Airbnb
    if (!c.w || !c.w.kind || !OF) return ''; var up = Math.min(c.l.hi, Math.max(c.l.lo, Math.ceil((c.w.kind === 'less' ? c.w.bnb : Math.max(c.w.cost, c.w.bnb || 0)) / 50) * 50)), wd = c.T.map(L().wday).filter(function (d, i, a) { return a.indexOf(d) === i; }), sw = OF.sellWords(wd);
    return OF.math(c.w.kind, c.w, c.w.kind === 'less' && sw ? sw + '.' : '', up > c.v ? '<button class="btn btn-secondary btn-block" type="button" data-pr="useval" data-v="' + up + '">Use ' + esc(peso(up)) + ' instead</button>' : '');
  }
  function priceHtml() {
    if (!S.a) return '';
    var c = calc(), x = saveBits(), ideas = mode() === 'suggest' ? c.T.map(function (d) { return L().own(S.promos, d) ? null : { d: d, s: sugOf(d) }; }).filter(function (z) { return z && z.s.m; }) : [], why = [];
    ideas.forEach(function (z) { z.s.why.forEach(function (w) { if (why.indexOf(w) < 0) why.push(w); }); });
    return '<section class="card glass PR_box" id="PR_price"><div class="PR_top"><div><h2 class="PR_t">' + nights(c.T.length) + '</h2><p class="help PR_h">' + esc(S.a === S.b ? dw(S.a) : dw(S.a) + ' to ' + dw(S.b)) + '</p></div><button type="button" class="PR_nav" data-pr="clear" aria-label="Clear the nights">' + icon('x', 's24') + '</button></div>' +
      li('Price now', '', b(rng(c.T.map(priceAt)))) + (ideas.length ? li('Suggested', why.join(', ') + (ideas.length < c.T.length ? ', ' + ideas.length + ' of ' + nights(c.T.length) : ''), b(rng(ideas.map(function (z) { return z.s.p; })))) + '<button class="btn btn-secondary btn-block" type="button" data-pr="sug"' + (S.busy ? ' disabled' : '') + '>Save the suggestion</button>' : '') +
      '<div class="field"><label for="PR_val">' + (S.unit === 'pct' ? '% off the standard rate' : 'Your own price a night') + '</label>' + inp('PR_val', S.val, '', { peso: S.unit !== 'pct', pct: S.unit === 'pct', cls: 'PR_big', ph: S.unit === 'pct' ? '10' : Math.round(c.base).toLocaleString('en-PH') }) + '<div class="PR_hr"><p class="help PR_h" id="PR_hint" role="status">' + esc(x.hint) + '</p><button type="button" class="LC_link" data-pr="unit">' + (S.unit === 'pct' ? 'Type a price' : 'Type a % off') + '</button></div></div>' +
      field('Name guests see, optional', 'PR_nm', inp('PR_nm', S.nm, '', { text: 1, max: 80, ph: 'Tuna Festival weekend' })) + '<div id="PR_bad">' + x.bad + '</div><div id="PR_btn">' + x.btn + '</div>' + (c.mine.length ? '<button class="btn btn-ghost btn-block" type="button" data-pr="std"' + (S.busy ? ' disabled' : '') + '>Back to the standard rate</button>' : '') + '</section>' +
      box('What guests pay', (S.a === S.b ? dw(S.a) : dw(S.a) + ' to ' + dw(S.b)) + ', on the site and from Cassy', '<div id="PR_pay">' + x.pay + '</div>');
  }
  function mineHtml() {
    var list = S.promos, old = S.rows.filter(function (p) { return !p.active || p.last_night < S.today; });
    var row = function (p, live) { var r = dr(p.first_night, p.last_night); return '<div class="PR_li"><button type="button" class="PR_go"' + (live ? ' data-pr="open" data-v="' + esc(p.id) + '"' : ' disabled') + '><span class="PR_lt">' + esc(r) + '<small>' + esc(p.name + (live ? '' : p.active ? ', over' : ', ended')) + '</small></span></button>' + b(peso(p.nightly_rate)) + (live ? '<button type="button" class="LC_link" data-pr="del" data-v="' + esc(p.id) + '"' + (S.busy ? ' disabled' : '') + ' aria-label="Remove the price of ' + esc(r) + '">Remove</button>' : '') + '</div>'; };
    return R('mine', 'Your prices', list.length ? list.slice(0, 2).map(function (p) { return dr(p.first_night, p.last_night); }).join(', ') + (list.length > 2 ? ', ' + (list.length - 2) + ' more' : '') : 'None yet', list.length || '', (list.length ? list.map(function (p) { return row(p, true); }).join('') : '<p class="sub PR_h">Every night follows the standard rate, ' + esc(peso(S.card.base)) + '.</p>') + (old.length ? fold('old', 'Over or ended (' + old.length + ')', old.slice(0, 30).map(function (p) { return row(p, false); }).join('')) : ''));
  }
  function liveHtml() { // the old page's "Preview a stay": the price the live site gives, asked for on a tap
    var q = S.live, h = '<div class="PR_two">' + field('Check-in', 'PR_li', '<span class="input"><input id="PR_li" type="date" min="' + S.today + '" value="' + esc(S.li) + '"></span>') + field('Check-out', 'PR_lo', '<span class="input"><input id="PR_lo" type="date" min="' + S.today + '" value="' + esc(S.lo) + '"></span>') + '</div><button class="btn btn-secondary btn-block" type="button" data-pr="live"' + (S.liveBusy ? ' disabled' : '') + '>' + (S.liveBusy ? 'Asking the site' : 'Get the live price') + '</button>';
    if (q && q.err) h += warn(q.err); else if (q) h += (q.nights || []).map(function (n) { return li(dw(n.date), n.source === 'promo' ? n.promo : '', b(peso(n.rate))); }).join('') + li('Total for ' + nights(q.n), 'Standard rate for the same nights: ' + peso(q.standard_total), b(peso(q.total)));
    return R('live', 'Check a stay', 'See what a guest would pay', '', h);
  }
  var MODES = [['off', 'Off'], ['suggest', 'Suggest'], ['auto', 'Automatic']];
  function moving() { return ['won', 'hon', 'lon', 'bon'].filter(function (k) { return Number(cur(k)) && L().num(cur({ won: 'w', hon: 'h', lon: 'l', bon: 'b' }[k])) > 0; }); } // the raises and cuts that are on and not 0%
  function autoRows() { // what Automatic would change over the next 60 days, by its reason; the server worked the prices out
    var pv = S.desk && S.desk.auto_preview || {}, r = rules(), by = [], n = 0;
    Object.keys(pv).sort().forEach(function (d) { if (L().own(S.promos, d) || (S.taken && S.taken[d])) return; n++; var s = L().suggest(d, { card: S.card, rules: r, lim: lim(), today: S.today, taken: S.taken || {} }), w = s.why[0] === 'Weekend' ? 'Weekend nights' : s.why[0] || 'Other nights', g = by.filter(function (x) { return x.w === w; })[0]; if (!g) by.push(g = { w: w, a: d, b: d, p: [], n: 0 }); g.b = d; g.n++; g.p.push(Number(pv[d])); });
    if (!moving().length) return li('No price will change', 'Every raise and cut is off. Switch one on in Advisor, under What moves the price', '');
    return li(mode() === 'auto' ? 'Nights with a moved price' : 'First changes tonight', 'In the next 60 days', b(n ? nights(n) : 'None')) + by.slice(0, 4).map(function (g) { return li(g.w, dr(g.a, g.b), b(rng(g.p))); }).join('');
  }
  function dynHtml() {
    var m = mode(), v = S.want || m, l = lim(), still = !moving().length, says = { off: 'Every night follows the standard rate, unless you price it.', suggest: still ? 'No ideas yet: every raise and cut is off. Switch one on in Advisor.' : 'You see ideas on the calendar. Nothing changes until you save.', auto: still ? 'Once a raise or cut is on, prices update by themselves every night, between ' + peso(l.lo) + ' and ' + peso(l.hi) + '.' : 'Prices update by themselves every night, between ' + peso(l.lo) + ' and ' + peso(l.hi) + '.' };
    return R('dyn', 'Dynamic pricing', still && m !== 'off' ? 'No raise or cut is on' : m === 'auto' ? 'Between ' + peso(l.lo) + ' and ' + peso(l.hi) : m === 'suggest' ? 'Ideas only, you save them' : 'Standard rate every night', MODES.filter(function (x) { return x[0] === m; })[0][1], seg('Dynamic pricing', 'mode', S.desk ? MODES : MODES.slice(0, 2), v) + '<p class="help PR_h">' + esc(says[v]) + '</p>' +
      (v === 'auto' ? '<div>' + autoRows() + '</div><div class="PR_done"><span>Your own prices stay. Booked stays keep their price.</span></div>' : '') + (v === 'auto' && m !== 'auto' ? '<button class="btn btn-primary btn-block" type="button" data-pr="autoon"' + (S.busy ? ' disabled' : '') + '>Turn on Automatic</button><button class="btn btn-ghost btn-block" type="button" data-pr="autono">Keep ' + (m === 'off' ? 'it off' : 'Suggest') + '</button>' : ''));
  }
  function strip() { var a = OF && S.desk ? OF.alerts() : []; return a.length ? '<button type="button" class="PR_AL' + (a[0].bad ? ' d' : '') + '" data-pr="alert" data-v="' + a[0].tab + '|' + a[0].k + '">' + icon('alert', 's20') + '<span>' + esc(a[0].t + (a.length > 1 ? ', and ' + (a.length - 1) + ' more' : '')) + '</span></button>' : ''; }
  function calTab() {
    return strip() + calHtml() + msgHtml() + (S.a ? priceHtml() : S.taken ? '<p class="sub PR_hint">Tap the first night, then the last night, to price them.</p>' : '') + G('Nightly prices', dynHtml() + mineHtml() + liveHtml()) + '<p class="help PR_h">Airbnb isn\u2019t linked. Set the same price there yourself. Bookings already made keep their price.</p>';
  }

  // ---- Rates and offers
  function fresh() { return { base: Math.round(S.card.base).toLocaleString('en-PH'), tiers: (S.card.tiers || []).slice().sort(function (a, c) { return a.min_nights - c.min_nights; }).map(function (x) { return { min: String(x.min_nights), pct: String(x.pct) }; }), bnb: S.bnb ? (S.bnb.night ? String(S.bnb.night) : '') : null, from: S.today, reason: '' }; }
  function diff() {
    var D = S.draft, F = fresh(), out = { card: [], bnb: null }, name = function (m) { return nights(Number(m)) + ' or more'; };
    if (L().num(D.base) !== L().num(F.base)) out.card.push(['Standard rate', peso(L().num(F.base)), L().num(D.base) > 0 ? peso(L().num(D.base)) : '?']);
    D.tiers.forEach(function (x, i) { var was = F.tiers[i]; if (!was) { if (x.min !== '' || x.pct !== '') out.card.push([x.min ? name(x.min) : 'New discount', 'none', (x.pct || '?') + '%']); } else if (L().num(x.pct) !== Number(was.pct)) out.card.push([name(was.min), was.pct + '%', L().num(x.pct) === 0 ? 'none' : (x.pct || '?') + '%']); });
    if (D.bnb !== null && L().num(D.bnb) !== Number(F.bnb || NaN) && !(D.bnb === '' && !F.bnb)) out.bnb = ['Airbnb price', F.bnb ? peso(F.bnb) : 'none', L().num(D.bnb) > 0 ? peso(L().num(D.bnb)) : '?'];
    return out;
  }
  function lossNow() { // what the typed limits and rates would lose money on: the lowest price, the standard rate for one night, each stay discount at its shortest stay
    var c = costs(), D = S.draft, l = limE(), out = {}, w, bs = L().num(D ? D.base : S.card.base); if (!c || !(Number(c.stay) > 0)) return out;
    w = L().worth(l.lo, 1, c); if (w && w.kind === 'lose') out.lo = w; if (!(bs > 0) || !D) return out; w = L().worth(bs, 1, c); if (w && w.kind) out.base = w;
    D.tiers.forEach(function (x) { var n = L().num(x.min), p = L().num(x.pct), t; if (out.tier || !(n > 1) || !(p > 0 && p < 100)) return; t = L().worth(L().tierRate(bs, p) * n, n, c); if (t && t.kind === 'lose') out.tier = t; }); return out;
  }
  function pubBits() { // everything typed and not live yet, on both tabs
    var x = diff(), D = S.draft, set = Object.keys(S.e), all = x.card.concat(x.bnb ? [x.bnb] : []).concat(set.map(function (k) { return [SET[k][0], sv(k, cur(k)), sv(k, S.e[k])]; })), any = all.length, e = '', l = lossNow(), lose = (l.lo && set.indexOf('lo') >= 0) || (x.card.length && ((l.base && l.base.kind === 'lose') || l.tier));
    if (x.bnb && !(L().num(D.bnb) >= 500 && L().num(D.bnb) < 100000)) e = 'Type the Airbnb price a night in pesos.';
    if (!e && x.card.length) e = L().cardError({ base: D.base, tiers: D.tiers, from: D.from, reason: D.reason, today: S.today, upcoming: S.card.upcoming, lim: limE() });
    var ask = e.indexOf('Say why') === 0; if ((!e || ask) && set.length) { var sb = setBad(); if (sb) { e = sb; ask = false; } } // the reason is asked for, not scolded about
    return { e: e, any: any, card: x.card.length, title: any ? any + (any === 1 ? ' change' : ' changes') + ', not live yet' : '', html: all.map(function (r) { return li(r[0], '', b(r[1] + ' \u2192 ' + r[2])); }).join('') + (S.moved ? '<p class="help PR_h">These were kept on this phone until now. Live, every phone uses them.</p>' : '') + (e && any && !ask ? warn(e) : ''),
      lose: lose, btn: '<button class="btn ' + (S.sure && lose ? 'btn-danger' : 'btn-primary') + ' btn-block" type="button" data-pr="publish"' + (!any || e || S.busy ? ' disabled' : '') + '>' + (S.busy ? 'Putting it live' : S.sure && lose ? 'Tap again to save at a loss' : x.card.length && D.from > S.today && L().isDate(D.from) ? 'Put it live from ' + esc(dy(D.from)) : 'Put it live') + '</button>' + (any ? '<button class="btn btn-ghost btn-block" type="button" data-pr="discard"' + (S.busy ? ' disabled' : '') + '>Discard ' + (any === 1 ? 'it' : 'them') + '</button>' : '') };
  }
  function pubHtml() {
    var pb = pubBits(), D = S.draft; if (!S.mgr) return '';
    return '<section class="card glass PR_box" id="PR_live"' + (pb.any ? '' : ' hidden') + '><h2 class="PR_t" id="PR_lt">' + esc(pb.title) + '</h2><div id="PR_pub">' + pb.html + '</div><div id="PR_why"' + (pb.card ? '' : ' hidden') + '>' + field('For stays from', 'PR_from', '<span class="input"><input id="PR_from" type="date" min="' + S.today + '" value="' + esc(D.from) + '"></span>') + field('Why, for the history', 'PR_reason', inp('PR_reason', D.reason, '', { text: 1, max: 200, ph: 'New rate for February' })) + '<p class="help PR_h">The text Google shows for the site has its price typed in. Ask for it to be updated when the standard rate changes.</p></div><div id="PR_go">' + pb.btn + '</div></section>';
  }
  function rateWarn() { // under the nightly rate, while it is being typed
    var l = lossNow(), x = diff().card.length; if (!OF || !x) return ''; var w = l.base && l.base.kind === 'lose' ? l.base : l.tier || l.base; return w ? OF.math(w.kind, w, '') : '';
  }
  function limWarn() {
    var l = lossNow().lo; if (!OF || !l) return warn(setBad()); var was = Number(cur('lo')), safe = was >= l.cost ? was : Math.ceil(l.cost / 50) * 50;
    return OF.math('lose', l, '', safe > l.total ? '<button class="btn btn-secondary btn-block" type="button" data-pr="uselo" data-v="' + safe + '">Use ' + esc(peso(safe)) + ' instead</button>' : '');
  }
  function tierLine(x) { var bs = L().num(S.draft.base), p = L().num(x.pct); return bs > 0 && p > 0 && p < 100 ? peso(L().tierRate(bs, p)) + ' a night' : p === 0 ? 'No discount' : 'Type a %'; }
  function ratesTab() {
    var D = S.draft, up = (S.card.upcoming || []), st = S.fees && S.fees.st || {}, live = (S.card.tiers || []).length;
    var tiers = D.tiers.map(function (x, i) { return i < live ? '<div class="PR_li"><label class="PR_lt" for="PR_t' + i + '">' + esc(nights(Number(x.min)) + ' or more') + '<small id="PR_ts' + i + '">' + esc(tierLine(x)) + '</small></label>' + inp('PR_t' + i, x.pct, '', { pct: 1, max: 5, cls: 'PR_sm' }) + '</div>' : '<div class="PR_li PR_new">' + inp('PR_n' + i, x.min, 'Discount starts at how many nights', { ph: 'Nights', max: 2, cls: 'PR_sm' }) + '<small id="PR_ts' + i + '">' + esc(tierLine(x)) + '</small>' + inp('PR_t' + i, x.pct, 'Discount in %', { pct: 1, max: 5, cls: 'PR_sm' }) + '</div>'; }).join('');
    var fee = function (n) { return S.fees === undefined ? '\u2026' : Number(n) >= 0 && n != null ? peso(n) : 'Not read'; }, df = S.desk && S.desk.fees, own = !!(df && df.can_edit), pcts = (S.card.tiers || []).map(function (x) { return Number(x.pct); }).sort(function (a, c) { return a - c; }), first = (S.card.tiers || []).map(function (x) { return Number(x.min_nights); }).sort(function (a, c) { return a - c; })[0];
    var fr = function (k, t, w) { return '<div class="PR_li"><label class="PR_lt" for="PR_e' + k + '">' + t + '<small>' + w + '</small></label>' + inp('PR_e' + k, iv(k), '', { peso: 1, max: 7 }) + '</div>'; };
    var vs = S.vers && S.vers.length ? fold('vers', 'Rate history (' + S.vers.length + ')', S.vers.map(function (v) { return li(v.effective_to ? dr(v.effective_from, v.effective_to) : 'From ' + dy(v.effective_from), ((v.terms && v.terms.tiers) || []).map(function (x) { return x.pct + '% from ' + x.min_nights; }).join(', ') + (v.approved_at ? '. Published ' + dy(String(v.approved_at).slice(0, 10)) : ''), b(peso(v.nightly_rate))); }).join('')) : '';
    var al = OF && S.desk ? OF.alerts().filter(function (a) { return a.k === 'rate'; })[0] : null;
    var rate = '<div><div class="PR_li"><label class="PR_lt" for="PR_base">Standard rate<small>Every night without its own price</small></label>' + inp('PR_base', D.base, '', { peso: 1, max: 6 }) + '</div>' + tiers + '</div><div id="PR_rwarn">' + rateWarn() + '</div><button class="btn btn-ghost btn-block" type="button" data-pr="addtier">Add a stay discount</button>' + up.map(function (u) { return li('From ' + dy(u.effective_from), 'Already set to start', b(peso(u.base))); }).join('') + vs;
    var bnb = S.bnb && S.bnb.read ? '<div class="PR_li"><label class="PR_lt" for="PR_bnb">Airbnb price a night<small>' + esc(S.bnb.seen ? 'Seen ' + dy(S.bnb.seen) + '. The line hides 60 days later' : 'Not saved here yet. The site uses the price seen on 23 Dec') + '</small></label>' + inp('PR_bnb', D.bnb == null ? '' : D.bnb, '', { peso: 1, max: 6, ph: '1,840' }) + '</div><p class="help PR_h">For the \u201cYou save about\u201d line on the site. Guests see it only when we cost less.</p>' + (S.rec && S.rec.airbnb.week && S.rec.airbnb.week !== L().num(D.bnb) ? '<button class="btn btn-secondary btn-block" type="button" data-pr="usebnb" data-v="' + S.rec.airbnb.week + '">Use ' + esc(peso(S.rec.airbnb.week)) + ' from your latest bookings</button>' : '') : '<p class="sub PR_h">' + (S.bnb ? 'The saved Airbnb price did not load.' : 'Loading') + '</p>';
    var fees = own ? '<div>' + fr('early', 'Early check-in', 'Each hour before 2 PM') + fr('late', 'Late check-out', 'Each hour after 12 noon') + fr('dep', 'Refundable deposit', 'Every new direct booking') + '</div><p class="help PR_h">The site, Cassy and the guest guide change together. Bookings already made keep their deposit.</p>'
      : '<div>' + li('Early check-in', 'Each hour before 2 PM', b(df ? peso(df.early) : fee(st.early_fee_per_hour))) + li('Late check-out', 'Each hour after 12 noon', b(df ? peso(df.late) : fee(st.late_fee_per_hour))) + li('Refundable deposit', 'Every direct booking', b(df ? peso(df.deposit) : fee(S.fees && S.fees.dep))) + '</div><p class="help PR_h">' + (df ? 'Only the owner can change these.' : 'Shown for reference. They can\u2019t change from here yet.') + '</p>';
    return msgHtml() + G('Prices', R('rate', 'Nightly rate', al ? al.t : pcts.length ? first + ' nights or more: ' + (pcts.length > 1 ? pcts[0] + '% to ' + pcts[pcts.length - 1] : pcts[0]) + '% off' : 'No stay discounts', peso(S.card.base), rate, { w: al ? 'd' : '' }) + R('air', 'Airbnb price', 'For the \u201cYou save\u201d line on the site', S.bnb && S.bnb.night ? peso(S.bnb.night) : '', bnb)) +
      (OF ? OF.group() : '') + G('Extras', R('fee', 'Fees and deposit', df ? 'Early ' + peso(df.early) + ', late ' + peso(df.late) + ' an hour' : 'Early check-in, late check-out, deposit', df ? peso(df.deposit) : S.fees ? fee(S.fees.dep) : '', fees)) + pubHtml();
  }

  // ---- Advisor
  function advCalc() {
    var a = S.adv, cs = a.costs.map(function (c) { var o = a.edit[c.cat] || {}; return { cat: c.cat, rows: c.rows, est: c.est, months: c.months, of: c.of, on: o.on === undefined ? c.on : o.on, v: o.v === undefined ? (c.monthly === null ? '' : String(Math.round(c.monthly))) : o.v }; }), share = L().feeShare(S.rec && S.rec.cost.fee !== null ? { months: a.data.months, airbnb_fee: { rate: S.rec.cost.fee } } : a.data), fee = a.fee === '' ? share : L().num(a.fee) / 100;
    var occ = a.months.map(function (m) { var o = a.occ[m.month]; return o === undefined ? (S.rec ? S.rec.rate : m.occ) : isFinite(L().num(o)) ? L().num(o) / 100 : null; }), exp = Number(S.k.useExp) ? cs.reduce(function (t, c) { return t + (c.on && L().num(c.v) > 0 ? L().num(c.v) : 0); }, 0) : 0, over = L().num(S.k.over) || 0;
    return { costs: cs, share: share, fee: fee, occ: occ, exp: exp, over: over, r: L().need({ months: a.months, occ: occ, keep: String(S.k.keep).trim() === '' ? NaN : L().num(S.k.keep), cost: exp + over, fee: fee, lim: lim(), floor: S.rec && fee >= 0 && fee < 1 ? S.rec.cost.of(1) / (1 - fee) : 0 }) };
  }
  function needBits(c) {
    var r = c.r, base = Number(S.card.base), why = { keep: 'Type what you want to keep each month.', fee: 'Type the Airbnb fee in %, between 0 and 99.', months: 'No month has an expected occupancy yet. Type one under Month by month.', nights: 'Every month is at 0%, so there is no night to price.' };
    if (S.chk && S.chk.failed) return '<p class="sub PR_h">On hold until the Advisor check passes.</p>';
    if (!r.ok) return '<p class="sub PR_h">' + esc(why[r.why]) + '</p>';
    var up = r.price > base;
    return '<p class="help PR_h">You\u2019d need about</p><p class="PR_need num">' + esc(peso(r.price)) + ' a night</p><p class="help PR_h">' + esc(r.held === 'cost' ? 'Held at what a one-night stay costs you.' : r.held ? 'Held at your ' + r.held + ' price.' : up ? peso(r.price - base) + ' more than today\u2019s ' + peso(base) + '. Stay discounts would lower what you keep.' : 'Your ' + peso(base) + ' already covers this.') + '</p>' + (up && S.mgr ? '<button class="btn btn-primary btn-block" type="button" data-pr="use" data-v="' + r.price + '">Try it as the standard rate</button>' : '');
  }
  function costWhen() { var e = S.adv.data && S.adv.data.expenses || {}, k = Number(e.months_covered); return !Number(S.k.useExp) || !(k > 0) ? '' : k === 1 ? 'From the last full month' : 'Average of the last ' + k + ' full months'; }
  function sells(c) { var n = 0, k = 0; S.adv.months.forEach(function (m, i) { if (c.occ[i] !== null) { k++; n += Math.min(1, Math.max(0, c.occ[i])) * m.sellable; } }); return li('Nights you expect to sell', S.rec ? 'A month, from your own average' + (S.rec.off ? '. Within ' + nights(S.rec.off.usual) + ' in 3 of 4 months' : '') : 'A month, from last year', b(k ? String(Math.round(n / k * 10) / 10) : 'Not known')); }
  function sumBits(c) { var r = c.r; return !r.ok ? '<p class="sub PR_h">Fill in the boxes above first.</p>' : li('What you want to keep', r.k + (r.k === 1 ? ' month' : ' months'), b(peso(r.keep))) + li('Costs', '', b(peso(r.cost))) + li('Needed from guests', 'After a ' + (Math.round(c.fee * 1000) / 10) + '% fee', b(peso(r.gross))) + li('Nights you expect to sell', Math.round(r.nights / r.sell * 100) + '% of ' + nights(r.sell), b(String(Math.round(r.nights * 10) / 10))) + li('Kept at that price', '', b(peso(r.left_over))); }
  function sw(k, t, s) { return '<div class="PR_li PR_rule"><button class="sw" type="button" role="switch" data-pr="flip" data-v="' + k + 'on" aria-checked="' + !!Number(ev(k + 'on')) + '" aria-label="' + esc(t) + '"><i></i></button><label class="PR_lt" for="PR_e' + k + '">' + esc(t) + '<small>' + esc(s) + '</small></label>' + inp('PR_e' + k, ev(k), '', { pct: 1, max: 2, cls: 'PR_sm' }) + '</div>'; }
  function holWords(x) { if (x.k) return 'Every year, Thursday to Saturday night'; var y = function (d) { return Number(d.slice(3)) + ' ' + MON[Number(d.slice(0, 2)) - 1].slice(0, 3); }; return x.a.length === 5 ? 'Every year, ' + y(x.a) + ' to ' + y(x.b) : dr(x.a, x.b); }
  function rulesRows() { // Limits and What moves the price
    var hol = ev('hol'), n = S.nh, l = lim(), al = OF && S.desk ? OF.alerts().filter(function (a) { return a.k === 'lim'; })[0] : null, on = moving(), wdl = ev('wd'), name = { won: 'weekends', hon: 'holidays', lon: 'last minute', bon: 'beside a booking' }, ws = on.map(function (k) { return name[k]; }).join(', ');
    var limits = S.mgr ? '<div><div class="PR_li"><label class="PR_lt" for="PR_elo">Lowest price</label>' + inp('PR_elo', iv('lo'), '', { peso: 1, max: 6 }) + '</div><div class="PR_li"><label class="PR_lt" for="PR_ehi">Highest price</label>' + inp('PR_ehi', iv('hi'), '', { peso: 1, max: 6 }) + '</div></div><div id="PR_lwarn">' + limWarn() + '</div><p class="help PR_h">Your prices, ideas and extra discounts stay between these. The discount for a longer stay comes off after.</p>' : li('Lowest price', '', b(peso(l.lo))) + li('Highest price', '', b(peso(l.hi)));
    var days = S.desk ? '<div class="PR_wd" role="group" aria-label="Weekend nights">' + [1, 2, 3, 4, 5, 6, 0].map(function (d) { return '<button type="button" data-pr="wday" data-v="' + d + '" aria-pressed="' + (wdl.indexOf(d) >= 0) + '">' + WD[d] + '</button>'; }).join('') + '</div>' : '';
    var move = '<div>' + sw('w', 'Raise on weekends', 'The nights you pick: ' + dayL(wdl)) + days + sw('h', 'Raise on holidays and festivals', 'The dates you list below') + sw('l', 'Lower when still open', 'Tonight and the next ' + nights(Number(cur('ln')))) + sw('b', 'Raise beside a booking', 'The night before or after a stay') + '</div><p class="help PR_h">' + (S.desk ? 'For the ideas on the calendar, and for Automatic when it is on.' : 'For the ideas on the calendar. Kept on this phone.') + '</p>' +
      fold('hol', 'Holidays and festivals (' + hol.length + ')', hol.map(function (x, k) { return '<div class="PR_li"><span class="PR_lt">' + esc(x.n) + '<small>' + esc(holWords(x)) + '</small></span><button type="button" class="LC_link" data-pr="holdel" data-v="' + k + '" aria-label="Remove ' + esc(x.n) + '">Remove</button></div>'; }).join('') + '<div class="PR_box PR_bare">' + field('Name', 'PR_hn', inp('PR_hn', n.n, '', { text: 1, max: 40, ph: 'Tuna Festival' })) + '<div class="PR_two">' + field('First night', 'PR_ha', '<span class="input"><input id="PR_ha" type="date" min="' + S.today + '" value="' + esc(n.a) + '"></span>') + field('Last night', 'PR_hb', '<span class="input"><input id="PR_hb" type="date" min="' + S.today + '" value="' + esc(n.b) + '"></span>') + '</div>' + warn(n.err) + '<button class="btn btn-secondary btn-block" type="button" data-pr="holadd">Add these dates</button></div>');
    return { lim: R('lim', 'Limits', al ? al.t : 'Never past these', peso(l.lo) + ' to ' + peso(l.hi), limits, { w: al ? 'd' : '' }), move: S.mgr ? G('The market', R('mov', 'What moves the price', ws ? ws.charAt(0).toUpperCase() + ws.slice(1) : 'Nothing', on.length ? on.length + ' on' : 'Off', move)) : '' };
  }
  // ---- what the records show, the check behind it and what a stay costs (PR_advice.js does the sums)
  function pc(x) { return Math.round(x * 100) + '%'; }
  function ck(ok, t, small) { return '<div class="PR_li PR_ckr"><span class="PR_ci' + (ok === 1 ? '' : ok ? ' note' : ' bad') + '">' + icon(ok === 1 ? 'check' : 'alert') + '</span><span class="PR_lt">' + esc(t) + '<small>' + esc(small) + '</small></span></div>'; }
  function checkWords(x) {
    var n = x.n, few = n.clean === false ? 'no cleaning rate on record' : n.power === false ? 'too few meter readings for the power' : n.stale ? 'no new meter reading for over a month' : n.known === false ? 'no supplies figure' : n.ride === false ? 'no transport rate on record' : '', pr = n.unpriced ? n.unpriced + (n.unpriced === 1 ? ' supply has' : ' supplies have') + ' no price yet' : '';
    if (x.k === 'records') return x.ok === 0 ? ['Your records don\u2019t agree', mname(n.month) + ': Airbnb says it paid ' + peso(n.airbnb) + ', the app has ' + peso(n.app)] : x.ok < 0 && n.gap ? ['An Airbnb report is missing', mname(n.gap) + ' is not in yet. The ' + n.months + (n.months === 1 ? ' report' : ' reports') + ' on record match'] : x.ok < 0 ? ['Airbnb\u2019s own totals are not in yet', 'So the payouts are not compared with a report'] : ['Your records agree', (n.months === 1 ? 'The payouts match your Airbnb report of ' : 'The payouts match all ' + n.months + ' Airbnb reports, the last for ') + mname(n.last)];
    if (x.k === 'sums') return x.ok ? ['The sums agree', nights(n.nights) + ' sold. This phone and the server count the same'] : ['The sums don\u2019t agree', n.twice ? 'Two stays hold the night of ' + dy(n.twice) : n.nights === n.server ? 'The payouts add up to ' + peso(n.paid) + ' here and ' + peso(n.sent) + ' on the server' : 'This phone counts ' + nights(n.nights) + ' sold, the server ' + n.server];
    if (x.k === 'costs') return x.ok === 1 ? ['The costs are complete', 'Cleaning, transport, supplies and power'] : ['Part of the costs is an estimate', pr && few ? pr + ', and ' + few : pr || few.charAt(0).toUpperCase() + few.slice(1)];
    return x.ok === 1 ? ['Every empty night was open', 'None shows as blocked'] : ['Some empty nights may have been closed', nights(n.nights) + '. If they all were, you were ' + pc(n.most) + ' full, not ' + pc(n.rate)];
  }
  function supWords() { var c = S.rec.cost; return (c.typed ? 'Your figure' : 'Estimate from the stock list') + (c.unpriced && !c.typed ? ', ' + c.unpriced + (c.unpriced === 1 ? ' item has' : ' items have') + ' no price' : ''); }
  function labelWords(x) {
    var n = x.n, d = x.k === 'day' ? ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][n.day] + 's' : '';
    if (x.k === 'floor') return ['Your lowest price', x.v === 'no' ? (n.clean ? 'The power or the Airbnb fee is not known yet' : 'There is no cleaning rate on record') : peso(n.ask) + ' on Airbnb for one night' + (n.typed ? '' : n.unpriced ? '. Supplies are too low: ' + n.unpriced + (n.unpriced === 1 ? ' item has' : ' items have') + ' no price' : '. Supplies come from the stock list')];
    if (x.k === 'long') return x.v === 'no' ? ['Longer stays', 'Too few stays of 7 nights or more'] : ['Longer stays leave more', peso(n.long.left) + ' a night for 7 nights or more, ' + peso(n.one.left) + ' for one: the cleaning is paid once'];
    if (x.k === 'nights') return ['Nights you will sell', x.v === 'no' ? (n.usual ? 'Your months differ too much from each other' : 'Too few months on record') : 'Your average was right within ' + nights(n.usual) + ' in 3 of 4 months'];
    if (x.k === 'day') return [d + (n.up ? ' sell better' : ' sell less'), x.v === 'no' ? 'It depends on whether ' + (n.maybe === 1 ? '1 empty night was' : nights(n.maybe).replace(' ', ' empty ') + ' were') + ' closed' : 'Clear in both halves of your records'];
    return ['Holidays and seasons', 'Each has come only once or twice'];
  }
  function changeBody() { // the owner's choice of 24 Dec 2026: no price idea yet, only what the records can carry
    var P = { sure: ['Sure', 'p-ok'], likely: ['Likely', 'p-info'], no: ['Not enough yet', 'p-neutral'] };
    return S.chk.failed ? '<p class="sub PR_h">On hold until the check below passes.</p>' : '<p class="help PR_h">How sure I am of each thing so far.</p><div>' + V().labels(S.rec).map(function (x) { var q = labelWords(x); return li(q[0], q[1], '<span class="pill PR_lb ' + P[x.v][1] + '">' + P[x.v][0] + '</span>'); }).join('') + '</div>';
  }
  function bnbNow() { var a = S.rec && S.rec.airbnb; return !a ? '' : (a.week ? li('What Airbnb guests paid lately', 'One night, Sunday to Friday', b(peso(a.week))) : '') + (a.sat ? li('On Saturdays', 'Your latest Saturday stays', b(peso(a.sat))) : ''); }
  function recRows() {
    if (!S.rec) return ''; var r = S.rec, c = S.chk, sat = r.week[6], w = r.week.slice(0, 6).reduce(function (q, x) { return { o: q.o + x.open, s: q.s + x.sold }; }, { o: 0, s: 0 }), full = function (t, x) { return x.o ? li(t, x.s + ' of ' + nights(x.o), b(pc(x.s / x.o))) : ''; }, left = function (t, g) { return g.stays >= 8 ? li(t, 'Left a night after the costs of ' + g.stays + ' stays', b(peso(g.left))) : ''; };
    return G('Your records', (RV ? RV.row() : '') + R('chg', 'What I would change', c.failed ? 'On hold until the check below passes' : 'And how sure I am', c.failed ? 'On hold' : 'Nothing', changeBody(), { c: c.failed ? 'bad' : '' }) + R('rec', 'What your records show', c.failed ? 'No advice until the check below passes' : 'Every night since ' + dy(r.from), pc(r.rate) + ' full', '<div>' + full('Nights sold', { o: r.all.open, s: r.all.sold }) + full('Saturdays', { o: sat.open, s: sat.sold }) + full('Other nights', w) + left('One-night stays', r.one) + left('Stays of 7 nights or more', r.long) + bnbNow() + '</div>', { w: c.failed ? 'd' : '' }) +
      R('chk', 'Advisor check', 'Runs on every visit', c.failed ? c.failed + ' failed' : 'Passed' + (function (k) { return k ? ', ' + k + (k === 1 ? ' note' : ' notes') : ''; })(c.rows.filter(function (x) { return x.ok < 0; }).length), '<div>' + c.rows.map(function (x) { var q = checkWords(x); return ck(x.ok, q[0], q[1]); }).join('') + '</div><p class="help PR_h">If a check fails, the advice is held back. There are no past ideas to compare with yet.</p>', { c: c.failed ? 'bad' : 'ok' }));
  }
  function costBits() { var c = S.rec.cost, k = V().ask(c, 1), d = costs(); return [1, 2, 7].map(function (n) { return li(n === 1 ? '1 night costs' : n + ' nights cost', n > 1 ? '' : c.night === null ? 'Without power: too few meter readings' : 'Power is about ' + peso(c.night) + ' of it', b(peso(c.of(n)))); }).join('') + (d && Number(d.airbnb) > 0 ? li('Airbnb leaves you', 'A night, after its fee' + airWhen(d), b(peso(d.airbnb))) : '') + (k ? li('The least to ask on Airbnb', 'For one night, after its ' + Math.round(c.fee * 1000) / 10 + '% fee', b(peso(k))) : ''); }
  function airWhen(d) { return d.from && d.to ? ', ' + MON[Number(d.from.slice(5, 7)) - 1] + ' to ' + MON[Number(d.to.slice(5, 7)) - 1] : ''; }
  function costRow() { // what the warnings count with, from the owner's own records
    var c = costs(), e, r = S.rec && S.rec.cost.clean > 0 ? S.rec.cost : null, ok = r || (c && Number(c.stay) > 0); if (!S.desk && !r) return ''; var at = function (n) { return r ? r.of(n) : Number(c.stay) + Number(c.night) * n; }; e = r && (S.ev.costs || {}).supplies;
    return R('cost', 'What a stay costs you', ok ? 'One night. Two nights cost ' + peso(at(2)) : 'Not enough on record yet', ok ? peso(at(1)) : '', !ok ? '<p class="help PR_h">It fills in once the records hold a cleaning rate, or three months of stays and expenses. Until then nothing is checked for a loss.</p>' :
      r ? '<div>' + li('Cleaning and transport', r.own ? 'From the monthly review' : 'What you pay for each stay', b(peso(r.clean + r.transport))) + (S.mgr ? '<div class="PR_li"><label class="PR_lt" for="PR_sup">Supplies<small id="PR_ss">' + esc(supWords()) + '</small></label>' + inp('PR_sup', S.k.sup, '', { peso: 1, max: 6, ph: e ? String(Math.round(e)) : '0' }) + '</div>' : li('Supplies', supWords(), b(peso(r.supplies)))) + '</div><div id="PR_cb">' + costBits() + '</div><p class="help PR_h">Every warning uses these numbers.</p>' + (RV ? RV.costNote() : '') :
      '<div>' + li('Each stay', 'Cleaning, transport, supplies', b(peso(c.stay))) + li('Each night', 'Power', b(peso(c.night))) + [1, 2, 7].map(function (n) { return li(n === 1 ? '1 night costs' : n + ' nights cost', '', b(peso(at(n)))); }).join('') + (Number(c.airbnb) > 0 ? li('Airbnb leaves you', 'A night, after its fee', b(peso(c.airbnb))) : '') + '</div><p class="help PR_h">From your own expenses, ' + esc(MON[Number(c.from.slice(5, 7)) - 1] + ' to ' + MON[Number(c.to.slice(5, 7)) - 1]) + ', ' + c.stays + ' stays. Every warning uses these numbers.</p>');
  }
  function advTab() {
    var a = S.adv, now = S.today.slice(0, 7), opt = function (id, v, min) { var o = ''; for (var i = min; i <= 18; i++) { var m = L().monthAdd(now, i); o += '<option value="' + m + '"' + (m === v ? ' selected' : '') + '>' + esc(mname(m).slice(0, 3) + ' ' + m.slice(0, 4)) + '</option>'; } return '<select class="sel" id="' + id + '">' + o + '</select>'; };
    var rr = rulesRows(), wrap = function (small, val, html) { return msgHtml() + recRows() + G('Your numbers', R('need', 'What a night should cost', small, val, html) + costRow() + rr.lim + (RV ? RV.list(a.data && !a.err ? (function (c) { return { cost: c.exp + c.over, small: costWhen() || 'What you typed' }; })(advCalc()) : null) : '')) + rr.move + pubHtml(); }, per = '<div class="PR_two">' + field('From', 'PR_mf', opt('PR_mf', a.from, 0)) + field('To', 'PR_mt', opt('PR_mt', a.to, 0)) + '</div>' + warn(a.bad);
    if (a.err) return wrap('Did not load', '', per + errHtml('Last year\u2019s figures did not load. Check the connection.', 'adv'));
    if (!a.data) return wrap('Loading', '', per + skel(220));
    var c = advCalc(), stays = a.months.reduce(function (t, m) { return t + m.stays; }, 0);
    var cost = '<label class="PR_li PR_ck"><input type="checkbox" id="PR_useexp"' + (Number(S.k.useExp) ? ' checked' : '') + '><span class="PR_lt">Count the costs on record<small>Monthly average of the ' + esc((a.data.expenses || {}).months_covered || 0) + ' months up to ' + esc((a.data.expenses || {}).window_end ? dy(a.data.expenses.window_end) : 'now') + '</small></span></label>' + c.costs.map(function (x, i) { return '<div class="PR_li PR_ck"><label class="PR_tick"><input type="checkbox" id="PR_c' + i + '" aria-label="Count ' + esc(cat(x.cat)) + '"' + (x.on ? ' checked' : '') + (Number(S.k.useExp) ? '' : ' disabled') + '></label><label class="PR_lt" for="PR_v' + i + '">' + esc(cat(x.cat)) + '<small>' + x.rows + (x.rows === 1 ? ' entry' : ' entries') + (x.months !== null && x.of && x.months < x.of ? ', in ' + x.months + ' of ' + x.of + ' months: is a bill missing?' : '') + (x.est ? ', mostly estimates' : '') + '</small></label>' + inp('PR_v' + i, x.v, '', { peso: 1, max: 8 }) + '</div>'; }).join('') + '<div class="PR_li"><label class="PR_lt" for="PR_over">Other fixed costs<small>Not in the records</small></label>' + inp('PR_over', S.k.over, '', { peso: 1, max: 8, ph: '0' }) + '</div><p class="help PR_h">Balancing entries, refunds, Airbnb adjustments, loans and \u201cother\u201d start switched off.</p>';
    var months = a.months.map(function (m, i) { var pr = S.promos.filter(function (p) { return p.first_night.slice(0, 7) <= m.month && p.last_night.slice(0, 7) >= m.month; }), o = a.occ[m.month]; return '<div class="PR_mo"><h3>' + esc(mname(m.month)) + '</h3><div class="PR_li"><label class="PR_lt" for="PR_o' + i + '">Expected occupancy<small>' + esc((S.rec ? 'Your average since ' + dy(S.rec.from) + '. ' : '') + (m.occ === null ? 'No history for last year' : 'Last year ' + m.lyNights + ' of ' + nights(m.lySell) + (m.partial ? ', partly on record' : ''))) + '</small></label>' + inp('PR_o' + i, o === undefined ? (function (q) { return q === null ? '' : String(Math.round(q * 1000) / 10); })(S.rec ? S.rec.rate : m.occ) : o, '', { pct: 1, max: 5, cls: 'PR_sm' }) + '</div>' +
      li('Nights we can sell', m.held ? nights(m.held) + ' held for repairs, brownouts or the owner' : '', b(String(m.sellable))) + (m.payout ? li('Paid out a night last year', '', b(peso(m.payout))) : '') + li('Standard rate', pr.length ? nights(L().range(m.month + '-01', m.month + '-' + L().monthDays(m.month)).filter(function (d) { return L().own(pr, d); }).length) + ' with your own price' : '', b(peso(L().cardOn(S.card, m.month + '-01').base))) + '</div>'; }).join('');
    var kp = L().num(S.k.keep);
    return wrap(c.r.ok && kp > 0 ? 'To keep ' + peso(kp) + ' a month' : 'From what you want to keep each month', c.r.ok ? peso(c.r.price) : '', '<p class="help PR_h">It changes no price.</p>' + per + field('Keep each month', 'PR_keep', inp('PR_keep', S.k.keep, '', { peso: 1, max: 8, ph: '20,000' })) + '<div><div id="PR_cl">' + li('Monthly costs', costWhen(), b(peso(c.exp + c.over))) + '</div><div id="PR_nl">' + sells(c) + '</div><div class="PR_li"><label class="PR_lt" for="PR_fee">Airbnb fee<small>Spread over all nights. Direct bookings pay none</small></label>' + inp('PR_fee', a.fee, '', { pct: 1, max: 5, cls: 'PR_sm', ph: c.share === null ? '' : String(Math.round(c.share * 1000) / 10) }) + '</div></div><div id="PR_nb">' + needBits(c) + '</div><div class="PR_folds">' +
      fold('sum', 'How it adds up', '<div id="PR_sum">' + sumBits(c) + '</div>') + fold('cost', 'Costs it counts', cost) + fold('mon', 'Month by month', months) + '</div><p class="help PR_h">Built on ' + (S.rec ? S.rec.stays + ' stays since ' + esc(dy(S.rec.from)) : stays + (stays === 1 ? ' stay' : ' stays') + ' from last year' + (stays < 10 ? ', so treat it as a rough guide' : '')) + '.</p>');
  }

  // ---- drawing
  function draw() {
    if (!S) return; var ok = S.card && S.promos, foc = null; try { foc = document.activeElement && S.el.contains(document.activeElement) ? document.activeElement : null; } catch (e) { /* none */ }
    var fk = foc && (foc.id ? '#' + foc.id : foc.getAttribute('data-pr') ? '[data-pr="' + foc.getAttribute('data-pr') + '"]' + (foc.getAttribute('data-v') ? '[data-v="' + foc.getAttribute('data-v') + '"]' : '') : '');
    S.r = null;
    var tabs = S.mgr ? '<div class="LC_seg" role="tablist" aria-label="Pricing">' + [['calendar', 'Calendar'], ['rates', 'Rates and offers'], ['advisor', 'Advisor']].map(function (x) { return '<button type="button" role="tab" data-pr="tab" data-v="' + x[0] + '" aria-selected="' + (S.tab === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div>' : '';
    if (S.form && ok && !S.err) { S.el.innerHTML = '<div class="stack PR_root PR_form">' + OF.form() + '</div>'; refocus(fk); return; }
    S.el.innerHTML = '<div class="stack PR_root">' + tabs + (S.err ? errHtml('The prices did not load. Check the connection.', 'again') : !ok ? skel(420) : S.tab === 'rates' ? ratesTab() : S.tab === 'advisor' ? advTab() : calTab()) + '</div>';
    refocus(fk);
  }
  function refocus(fk) { if (fk) { try { var n = S.el.querySelector(fk); if (n && !n.disabled) n.focus({ preventScroll: true }); } catch (e) { /* the control is gone */ } } }
  function put(id, h) { var n = S.el.querySelector('#' + id); if (n) n.innerHTML = h; }
  function soft(kind) { // after typing: only the words around the boxes change
    if (kind === 'price') { var x = saveBits(); put('PR_hint', esc(x.hint)); put('PR_bad', x.bad); put('PR_btn', x.btn); put('PR_pay', x.pay); }
    if (kind === 'pub') { // rates, tiers, fees, limits and rules share one box of changes
      var p = pubBits(), y = S.el.querySelector('#PR_why'), z = S.el.querySelector('#PR_live'); put('PR_lt', esc(p.title)); put('PR_pub', p.html); put('PR_go', p.btn); if (y) y.hidden = !p.card; if (z) z.hidden = !p.any; put('PR_rwarn', rateWarn()); put('PR_lwarn', limWarn()); if (OF) put('PR_tfoot', esc(OF.tierFoot()));
      S.draft.tiers.forEach(function (t, i) { put('PR_ts' + i, esc(tierLine(t))); });
    }
    if (kind === 'adv') { var c = advCalc(); put('PR_cl', li('Monthly costs', costWhen(), b(peso(c.exp + c.over)))); put('PR_nl', sells(c)); put('PR_nb', needBits(c)); put('PR_sum', sumBits(c)); }
  }
  function seen() { try { var n = S.el.querySelector('#PR_msg'); if (n) n.scrollIntoView({ block: 'center' }); } catch (e) { /* no layout in the tests */ } } // the answer and its Undo come into view
  function say(t) { if (S && S.o.toast) S.o.toast(t); }
  function failWords(e) { var m = String(e && (e.message || e.code) || ''); return e && e.code === '42501' ? 'Only the owner and admin can change prices.' : /overlap|23P01|exclusion/i.test(m + (e && e.code || '')) ? 'Another price already covers one of those nights. The list is up to date now, so try again.' : /later rate card/i.test(m) ? 'New rates are already set to start on a later day. Pick that day or a later one.' : ''; }

  // ---- acts
  function step(s) {
    if (s.op === 'end') return rpc('end_rate_promotion_v1', { p_id: s.id, p_reason: 'Price removed in the Pricing tab' });
    return rpc('save_rate_promotion_v1', { p_id: s.id || null, p_name: s.n, p_first_night: s.a < S.today && !s.id ? S.today : s.a, p_last_night: s.b, p_nightly_rate: s.p, p_reason: 'Price set in the Pricing tab', p_property_id: S.o.propertyId });
  }
  function steps(list) { // one at a time, in order; a step that fails stops the rest
    var done = [], me = S;
    return list.reduce(function (pr, s) { return pr.then(function (err) { if (err || S !== me) return err || { message: 'closed' }; return step(s).then(function (r) { if (r.error) return r.error; s.newId = s.id || r.data; done.push(s); return null; }); }); }, Promise.resolve(null)).then(function (err) { return { err: err, done: done }; });
  }
  function change(want, words) {
    if (S.busy) return; var me = S, list = L().plan(S.promos, want, S.today); if (!list.length) return; S.busy = 1; S.msg = ''; S.undo = null; draw();
    return steps(list).then(function (r) {
      if (S !== me) return; if (!r.err) return finish(words, L().back(r.done));
      var undo = r.done.length ? steps(L().back(r.done)) : Promise.resolve({ err: null }); // half a change is never left behind
      return undo.then(function (u) { if (S !== me) return; return loadPrices().then(function () { if (S !== me) return; S.busy = 0; S.msg = u.err ? 'Only part of that was saved. Check the nights on the calendar before you go on.' : failWords(r.err) || 'Nothing was saved. Check the connection and try again.'; draw(); }); });
    });
  }
  function finish(words, undo) { var me = S; return loadPrices().then(function () { if (S !== me) return; S.busy = 0; S.a = S.b = ''; S.val = S.nm = ''; S.rep = 0; S.msg = words; S.undo = undo && undo.length ? { steps: undo } : null; draw(); seen(); if (S.o.haptic) S.o.haptic('ok'); }); }
  function undo() {
    var u = S.undo, me = S; if (!u || S.busy) return; S.undo = null; S.busy = 1; S.msg = 'Putting it back'; draw();
    if (u.rev) { S.busy = 0; return RV.undo(); }
    if (u.steps) return steps(u.steps).then(function (r) { if (S !== me) return; return loadPrices().then(function () { if (S !== me) return; S.busy = 0; S.msg = r.err ? 'The old prices did not all come back. Check the nights on the calendar.' : 'The old prices are back.'; draw(); }); });
    if (u.ask) return rpc('booking_discount_decide_v1', { p_id: u.ask, p_answer: 'reopen' }).then(function (r) { if (S !== me) return; return loadPrices().then(function () { if (S !== me) return; S.busy = 0; S.msg = r.error || !r.data || !r.data.ok ? 'That answer can\u2019t be taken back any more.' : 'It waits for your yes again.'; draw(); }); });
    return sendAll(u).then(function (r) { if (S !== me) return; S.busy = 0; S.draft = null; return loadPrices().then(function () { if (S !== me) return; S.msg = r.err ? 'Not everything came back. Check it here.' : u.card || u.bnb ? 'The old rates are back.' : 'It is back as it was.'; S.draft = fresh(); draw(); }); });
  }
  function setSave(ch, why) { return rpc('pricing_settings_save_v1', { p_changes: ch, p_reason: why, p_property_id: S.o.propertyId }).then(function (r) { return r.error || (r.data && r.data.ok ? null : { message: 'refused' }); }); }
  function phoneSave(l) { l.forEach(function (x) { S.k[x[0]] = x[1]; }); keep(); return Promise.resolve(null); } // an older server: the limits and rules stay here
  // u: { set: the settings that change, phone: [[key, value]], fees: [[key, amount]], card, bnb }, in that order, one at a time. done holds what went through.
  function sendAll(u) {
    var done = {}, jobs = [];
    if (u.set) jobs.push(['set', function () { return setSave(u.set, 'Changed in the Pricing tab'); }]); if (u.phone) jobs.push(['phone', function () { return phoneSave(u.phone); }]);
    (u.fees || []).forEach(function (f, i) { jobs.push(['fee' + i, function () { return rpc('booking_policy_set_v1', { p_key: FEES[f[0]], p_value: f[1], p_reason: 'Changed in the Pricing tab' }).then(function (r) { return r.error || (r.data && r.data.ok ? null : { message: 'refused', code: r.data && r.data.outcome === 'denied' ? '42501' : '' }); }); }]); });
    if (u.card || u.bnb) jobs.push(['card', function () { return send(u.card, u.bnb); }]);
    return jobs.reduce(function (pr, j) { return pr.then(function (err) { return err || j[1]().then(function (e) { if (!e || e.half) done[j[0]] = 1; return e; }); }); }, Promise.resolve(null)).then(function (err) { return { err: err, done: done }; });
  }
  // One switch on the spot (the discounts knob, the pricing mode), with its own Undo.
  function flipSet(ch, old, words) {
    var me = S; if (S.busy) return; S.busy = 1; S.msg = ''; S.undo = null; draw();
    return setSave(ch, 'Changed in the Pricing tab').then(function (e) { if (S !== me) return; return loadPrices().then(function () { if (S !== me) return; S.busy = 0; S.msg = e ? failWords(e) || 'Nothing was saved. Check the connection and try again.' : words; S.undo = e ? null : { set: old }; draw(); seen(); }); });
  }
  function send(card, bnb) { // null when all went through, else the error
    var one = card ? rpc('publish_rate_card_v1', { p_base: card.base, p_tiers: card.tiers, p_effective_from: card.from, p_reason: card.reason, p_idempotency_key: 'app-rate-card-' + S.o.now() + '-' + Math.random().toString(36).slice(2, 10), p_deposit_pct: Number(S.card.deposit_pct) || 100, p_property_id: S.o.propertyId }) : Promise.resolve({});
    return one.then(function (r) { if (r.error || !bnb) return r.error || null; return run(function () { return tbl('app_settings').upsert({ key: 'airbnb_price', value: bnb, updated_at: new Date(S.o.now()).toISOString() }, { onConflict: 'key' }); }).then(function (q) { if (!q.error) S.bnb = { read: true, night: bnb.night, seen: bnb.seen }; return q.error ? { message: q.error.message, code: q.error.code, half: !!card } : null; }); });
  }
  function publish() {
    var D = S.draft, x = diff(), p = pubBits(), me = S; if (S.busy || p.e || !p.any) return; if (p.lose && !S.sure) { S.sure = 1; return soft('pub'); }
    var card = x.card.length ? { base: L().num(D.base), tiers: L().tiersOut(D.tiers), from: D.from, reason: D.reason.trim() } : null, bnb = x.bnb ? { night: L().num(D.bnb), seen: S.today } : null, old = L().cardOn(S.card, D.from), was = S.bnb && S.bnb.night ? { night: S.bnb.night, seen: S.bnb.seen || S.today } : null;
    var ks = Object.keys(S.e), fk = ks.filter(function (k) { return FEES[k]; }), rest = ks.length > fk.length, u = { card: card, bnb: bnb, set: rest && S.desk ? outOf(ev) : null, phone: rest && !S.desk ? ks.map(function (k) { return [k, S.e[k]]; }) : null, fees: fk.map(function (k) { return [k, L().num(S.e[k])]; }) };
    var way = { card: card && { base: Number(old.base), tiers: old.tiers, from: D.from, reason: 'Undo in the Pricing tab' }, bnb: bnb && was, set: u.set && outOf(cur), phone: u.phone && ks.map(function (k) { return [k, S.k[k]]; }), fees: fk.map(function (k) { return [k, Number(cur(k))]; }) };
    S.busy = 1; S.sure = 0; S.msg = ''; S.undo = null; draw();
    return sendAll(u).then(function (r) {
      if (S !== me) return; var e = r.err, back = { set: r.done.set && way.set, phone: r.done.phone && way.phone, fees: way.fees.filter(function (f, i) { return r.done['fee' + i]; }) };
      if (e && !e.half) return (r.done.set || r.done.phone || back.fees.length ? sendAll(back) : Promise.resolve({})).then(function (q) { if (S !== me) return; return loadPrices().then(function () { if (S !== me) return; S.busy = 0; S.msg = q.err ? 'Only part of that went live. Check the figures here before you go on.' : failWords(e) || 'Nothing was published. Check the connection and try again.'; draw(); seen(); }); }); // half a change is never left behind
      S.draft = null; S.e = {}; moved(); return loadPrices().then(function () { if (S !== me) return; S.busy = 0; S.draft = fresh(); if (e) { S.msg = 'The rates are live, but the Airbnb price was not saved.'; return draw(); }
        S.msg = card && card.from > S.today ? 'Set. Stays from ' + dy(card.from) + ' use the new rates.' : card ? 'Live. The site and Cassy use the new rates within a minute.' : bnb && !ks.length ? 'Saved. The site uses the new Airbnb price.' : fk.length ? 'Live. The site, Cassy and the guest guide use the new amounts.' : 'Live.'; S.undo = way.card || way.bnb || way.set || way.phone || way.fees.length ? way : null; draw(); seen(); if (S.o.haptic) S.o.haptic('ok');
        table('booking_rate_policy_versions', 'id, effective_from, effective_to, nightly_rate, terms, approved_at', 'effective_from', 20).then(function (q) { if (S === me && !q.error) { S.vers = q.data; if (S.tab === 'rates' && !S.form) draw(); } }); });
    });
  }
  // The limits and dates typed before part two sit on this phone only: they come up once as changes to put live, never by themselves.
  function moved() { if (S.desk && !S.k.moved) { S.moved = 0; S.k.moved = 1; keep(); } }
  function bring() { if (!S.desk || !S.mgr || S.k.moved || S.brought) return; S.brought = 1; ['lo', 'hi'].forEach(function (k) { if (L().num(S.k[k]) > 0) edit(k, S.k[k]); }); if (Array.isArray(S.k.hol)) edit('hol', S.k.hol); S.moved = Object.keys(S.e).length ? 1 : 0; }
  function pick(d) {
    var wall = S.a && S.a === S.b && d > S.a && L().range(S.a, d).some(function (x) { return S.taken[x]; }), two = S.a && S.a === S.b && d > S.a && !wall;
    if (S.a === d && S.b === d) { S.a = S.b = ''; } else if (two) S.b = d; else S.a = S.b = d;
    S.val = S.nm = ''; S.rep = 0; S.msg = ''; S.undo = null; draw();
  }
  function live() {
    var me = S; if (!L().isDate(S.li) || !L().isDate(S.lo) || S.lo <= S.li) { S.live = { err: 'The check-out comes after the check-in.' }; return draw(); }
    S.liveBusy = 1; draw(); return pub('rate-card?checkin=' + S.li + '&checkout=' + S.lo).then(function (r) { if (S !== me) return; S.liveBusy = 0; S.live = r.error || !r.data || !r.data.quote ? { err: r.data && r.data.error === 'invalid_stay_length' ? 'A stay is 1 to 60 nights.' : 'The live price could not be read just now.' } : r.data.quote; draw(); });
  }
  function useRate(v) { S.draft = S.draft || fresh(); S.draft.base = String(v); S.draft.from = S.today; S.msg = peso(v) + ' came from the advisor. Nothing is live until you say so.'; S.open['r-rate'] = true; S.undo = null; go('rates'); try { S.el.scrollIntoView({ block: 'start' }); } catch (e) { /* no layout in the tests */ } }
  function go(t) { S.tab = t; if (S.o.setSub) S.o.setSub(t === 'calendar' ? '' : t); draw(); if (t === 'advisor') loadAdv(); }
  function onClick(evt) {
    var n = evt.target && evt.target.closest ? evt.target.closest('[data-pr]') : null; if (!S || !n || n.disabled) return; var a = n.getAttribute('data-pr'), v = n.getAttribute('data-v'), p;
    if (a === 'tab') { S.msg = ''; S.undo = null; return go(v); }
    if (a === 'again') return load();
    if (a === 'adv') { S.adv.tag = ''; return loadAdv(); }
    if (a === 'undo') return undo();
    if (OF && OF.click(a, v)) return; if (RV && RV.click(a, v)) return;
    if (a !== 'publish' && a !== 'save') S.sure = 0;
    if (a === 'mode') { if (S.busy || v === mode()) { S.want = ''; return draw(); } if (!S.desk) { S.k.mode = v === 'off' ? 0 : 1; keep(); return draw(); } if (v === 'auto') { S.want = 'auto'; return draw(); } S.want = ''; return flipSet({ mode: v }, { mode: mode() }, v === 'off' ? 'Dynamic pricing is off. Every night follows the standard rate, unless you price it.' : 'You see ideas on the calendar. Prices no longer change by themselves.'); }
    if (a === 'autoon') { S.want = ''; return flipSet({ mode: 'auto' }, { mode: mode() }, 'Automatic is on. The site and Cassy use the prices within a minute.'); }
    if (a === 'autono') { S.want = ''; return draw(); }
    if (a === 'disc') { p = Number(cur('disc')); return flipSet({ discounts_on: !p }, { discounts_on: !!p }, p ? 'Discounts are off. Only the nights discount stays.' : 'Discounts are on.'); }
    if (a === 'alert') { p = v.split('|'); S.open['r-' + p[1]] = true; go(p[0]); try { S.el.querySelector('#PR_R_' + p[1]).scrollIntoView({ block: 'start' }); } catch (e) { /* no layout in the tests */ } return; }
    if (a === 'useval') { S.unit = 'php'; S.val = String(v); return draw(); }
    if (a === 'uselo') { edit('lo', v); return draw(); }
    if (a === 'wday') { p = Number(v); var w = ev('wd'); edit('wd', (w.indexOf(p) >= 0 ? w.filter(function (x) { return x !== p; }) : w.concat(p)).sort()); return draw(); }
    if (a === 'prev' || a === 'next') { S.m = L().monthAdd(S.m, a === 'next' ? 1 : -1); return draw(); }
    if (a === 'day') return pick(v);
    if (a === 'clear') { S.a = S.b = ''; S.val = S.nm = ''; return draw(); }
    if (a === 'unit') { S.unit = S.unit === 'pct' ? 'php' : 'pct'; S.val = ''; return draw(); }
    if (a === 'rep') { S.rep = Number(v); return soft('price'); }
    if (a === 'save') { p = calc(); if (p.no) return; if (p.w && p.w.kind === 'lose' && !S.sure) { S.sure = 1; return soft('price'); } S.sure = 0; return change(p.want, 'Saved ' + peso(p.v) + ' for ' + nights(p.to.length) + '. The site and Cassy use it within a minute.'); }
    if (a === 'sug') { p = {}; sel().forEach(function (d) { if (L().own(S.promos, d)) return; var g = sugOf(d); if (g.m) p[d] = { p: g.p, n: g.why.indexOf('Weekend') >= 0 ? 'Weekend rate' : g.why[0] && L().onHol(rules().hol, d) ? g.why[0] + ' rate' : defName(g.p, Number(S.card.base)) }; }); return change(p, 'Saved the suggestion for ' + nights(Object.keys(p).length) + '. The site and Cassy use it within a minute.'); }
    if (a === 'std') { p = {}; sel().forEach(function (d) { p[d] = null; }); return change(p, 'Back to the standard rate.'); }
    if (a === 'del' || a === 'open') { var r = S.promos.filter(function (x) { return String(x.id) === v; })[0]; if (!r) return; var from = r.first_night < S.today ? S.today : r.first_night; if (a === 'open') { S.m = from.slice(0, 7); S.a = from; S.b = r.last_night; S.val = String(Math.round(r.nightly_rate)); S.unit = 'php'; S.nm = r.name; S.rep = 1; S.msg = ''; draw(); try { S.el.querySelector('.PR_cal').scrollIntoView({ block: 'start' }); } catch (e) { /* no layout in the tests */ } return; } p = {}; L().range(r.first_night, r.last_night).forEach(function (d) { p[d] = null; }); return change(p, 'Your price for ' + dd(from) + (from === r.last_night ? '' : ' to ' + dd(r.last_night)) + ' is removed.'); }
    if (a === 'live') return live();
    if (a === 'addtier') { S.draft.tiers.push({ min: '', pct: '' }); return draw(); }
    if (a === 'discard') { S.draft = fresh(); S.e = {}; moved(); S.msg = ''; return draw(); }
    if (a === 'publish') return publish();
    if (a === 'use') return useRate(Number(v));
    if (a === 'usebnb') { S.draft.bnb = String(v); return draw(); }
    if (a === 'flip') { edit(v, Number(ev(v)) ? 0 : 1); return draw(); }
    if (a === 'holdel') { edit('hol', ev('hol').filter(function (x, i) { return i !== Number(v); })); return draw(); }
    if (a === 'holadd') { var h = S.nh; h.b = h.b || h.a; h.err = h.n.trim().length < 3 ? 'Give the dates a name.' : !L().isDate(h.a) || !L().isDate(h.b) || h.b < h.a ? 'Pick the first and the last night.' : ''; if (!h.err) { edit('hol', ev('hol').concat([{ n: h.n.trim(), a: h.a, b: h.b }])); S.nh = { n: '', a: '', b: '', err: '' }; } return draw(); }
  }
  function onInput(evt) {
    var n = evt.target, id = n && n.id || '', v = n && n.value, m; if (!S || !id) return;
    if (OF && OF.input(id, v)) return;
    if (id === 'PR_val') { S.val = v; S.sure = 0; return soft('price'); } if (id === 'PR_nm') { S.nm = v; return soft('price'); }
    if (id === 'PR_li') { S.li = v; return; } if (id === 'PR_lo') { S.lo = v; return; }
    if (/^PR_(base|bnb|from|reason|[tn]\d+)$/.test(id)) S.sure = 0;
    if (id === 'PR_base') { S.draft.base = v; return soft('pub'); } if (id === 'PR_bnb') { S.draft.bnb = v; return soft('pub'); } if (id === 'PR_from') { S.draft.from = v; return soft('pub'); } if (id === 'PR_reason') { S.draft.reason = v; return soft('pub'); }
    if ((m = /^PR_([tn])(\d+)$/.exec(id))) { S.draft.tiers[+m[2]][m[1] === 't' ? 'pct' : 'min'] = v; return soft('pub'); }
    if (id === 'PR_hn') { S.nh.n = v; return; } if (id === 'PR_ha') { S.nh.a = v; return; } if (id === 'PR_hb') { S.nh.b = v; return; }
    if ((m = /^PR_e([a-z]+)$/.exec(id)) && SET[m[1]]) { edit(m[1], v); return soft('pub'); }
    if (id === 'PR_sup') { if (v.trim() !== '' && !(L().num(v) >= 0)) return; S.k.sup = v.trim() === '' ? '' : String(L().num(v)); readEv(); keep(); put('PR_cb', costBits()); put('PR_ss', esc(supWords())); put('PR_lwarn', limWarn()); return S.adv.data ? soft('adv') : undefined; }
    if (id === 'PR_keep' || id === 'PR_over') { S.k[id === 'PR_keep' ? 'keep' : 'over'] = v; keep(); return soft('adv'); }
    if (id === 'PR_fee') { S.adv.fee = v.trim(); return soft('adv'); }
    if ((m = /^PR_v(\d+)$/.exec(id))) { var c = S.adv.costs[+m[1]].cat; (S.adv.edit[c] = S.adv.edit[c] || {}).v = v; return soft('adv'); }
    if ((m = /^PR_o(\d+)$/.exec(id))) { S.adv.occ[S.adv.months[+m[1]].month] = v; return soft('adv'); }
  }
  function onChange(evt) {
    var n = evt.target, id = n && n.id || '', m; if (!S || !id) return;
    if (id === 'PR_mf' || id === 'PR_mt') { var a = S.adv; a[id === 'PR_mf' ? 'from' : 'to'] = n.value; a.bad = a.to < a.from ? 'The last month comes after the first.' : L().monthAdd(a.from, 11) < a.to ? 'Pick at most 12 months.' : ''; if (a.bad) return draw(); return loadAdv(); }
    if (id === 'PR_useexp') { S.k.useExp = n.checked ? 1 : 0; keep(); return draw(); }
    if ((m = /^PR_c(\d+)$/.exec(id))) { var c = S.adv.costs[+m[1]].cat; (S.adv.edit[c] = S.adv.edit[c] || {}).on = n.checked; return soft('adv'); }
    if (n.type === 'date' || id === 'PF_aud' || id === 'PR_etauto') onInput(evt); // some phones send only change for a date
  }
  function onToggle(evt) { var k = evt.target && evt.target.getAttribute && evt.target.getAttribute('data-fold'); if (!S || !k) return; if (k === 'pf') { if (S.form) S.form.open = !!evt.target.open; } else S.open[k] = !!evt.target.open; }

  function mount(el, o) {
    if (S) unmount(); o = o || {}; var mgr = isMgr(o.role);
    if (!mgr && o.role !== 'finance') { el.innerHTML = '<p class="sub" role="status">Not available for your role</p>'; return; }
    var today = o.today, m = today.slice(0, 7);
    S = { el: el, o: o, mgr: mgr, today: today, tab: !mgr ? 'advisor' : o.sub === 'rates' || o.sub === 'confirm' ? 'rates' : o.sub === 'advisor' || o.sub === 'review' ? 'advisor' : 'calendar', desk: null, e: {}, sure: 0, want: '', form: null, askId: '', sentId: '', m: m, a: '', b: '', val: '', nm: '', rep: 0, unit: 'php', msg: '', undo: null, busy: 0, err: 0, open: {}, li: '', lo: '', live: null, draft: null, bnb: null, nh: { n: '', a: '', b: '', err: '' }, adv: { from: m, to: '', data: null, err: 0, edit: {}, occ: {}, fee: '', tag: '', bad: '' } };
    S.li = L().add(today, 7); S.lo = L().add(today, 10); S.adv.to = L().monthAdd(m, 2); S.k = readKept(); if (mgr && DRAFT) { S.draft = DRAFT.d; S.e = DRAFT.e; } if (o.sub === 'confirm') S.open['r-conf'] = true; if (o.sub === 'review') S.open['r-rev'] = true;
    OF = W.PR_OFFERS ? W.PR_OFFERS({ S: function () { return S; }, esc: esc, icon: icon, peso: peso, li: li, b: b, inp: inp, field: field, seg: seg, fold: fold, warn: warn, R: R, G: G, nights: nights, dd: dd, dy: dy, dr: dr, cur: cur, ev: ev, draw: draw, put: put, rpc: rpc, reload: loadPrices, seen: seen, msgHtml: msgHtml, plural: function (n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); } }) : null;
    RV = W.PR_REVIEW ? W.PR_REVIEW({ S: function () { return S; }, esc: esc, peso: peso, li: li, b: b, R: R, dy: dy, dl: dl, mon: function (d) { return MON[Number(d.slice(5, 7)) - 1]; }, span: function (x, y) { var p = MON[Number(x.slice(5, 7)) - 1], q = MON[Number(y.slice(5, 7)) - 1]; return p === q ? p : p + ' to ' + q; }, draw: draw, rpc: rpc, reload: loadPrices, records: loadEv, figures: figures, payRate: payRate, seen: seen }) : null;
    el.addEventListener('click', onClick); el.addEventListener('input', onInput); el.addEventListener('change', onChange); el.addEventListener('toggle', onToggle, true); load();
  }
  function unmount() { var X = S; if (!X) return; try { DRAFT = X.card && X.draft && (diff().card.length || diff().bnb || Object.keys(X.e).length) ? { d: X.draft, e: X.e } : null; if (X.form && X.o.setTitle) X.o.setTitle('Pricing'); } catch (e) { DRAFT = null; } S = null; try { X.el.removeEventListener('click', onClick); X.el.removeEventListener('input', onInput); X.el.removeEventListener('change', onChange); X.el.removeEventListener('toggle', onToggle, true); X.el.innerHTML = ''; } catch (e) { /* gone with the screen */ } }
  function canLeave() { // a change that is half way through finishes first
    if (S && S.busy) { say('One moment, saving the prices'); return false; } return true;
  }
  W.PR_Pricing = { mount: mount, unmount: unmount, canLeave: canLeave, reset: function () { unmount(); KEEP = null; DRAFT = null; }, _state: function () { return S; } };
})();
