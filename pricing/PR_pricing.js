/* Cascade Staff: Pricing (#pricing, #pricing/rates, #pricing/advisor), owner and admin; finance sees the advisor only (global PR_Pricing). The design approved on Dec 23 (canvas 9WZZ1Mmctmf6jSxRVvsjPZ), fitted to the phone.
   It replaces the dashboard's Rate settings and Price advisor pages and writes only through their server functions: save_rate_promotion_v1 and end_rate_promotion_v1 (a night's own price),
   publish_rate_card_v1 (standard rate and stay discounts). The server checks owner or admin again. Bookings already made keep the price stored with them.
   Suggestions are worked out here and change nothing until someone saves them. The price limits and the suggestion rules are shared by every phone once the server keeps them
   (price_advisor_settings_save_v1); on a server without it they stay on this phone, and the Advisor shows only what it did before price_advisor_evidence_v1. */
(function () {
  'use strict';
  var W = typeof window !== 'undefined' ? window : {}, S = null, KEEP = null, DRAFT = null, // DRAFT: rate changes typed but not published, kept while the app stays open
       CALL_MS = 20000, AHEAD = 12, LONG = 28;
  var OLD_KEY = 'cascade.priceAdvisor.v1', KEY = 'cs_pricing_v1'; // OLD_KEY: the dashboard advisor's figures on this phone (same address), so what was typed there is still here
  var MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  // every raise and cut starts off: the owner holds the Saturday raise until he knows which blocked nights were closed (24 Dec 2026), and nothing shows yet that a holiday raise or a last-minute cut pays
  var RULES = { mode: 1, won: 0, w: 10, wd: '6', hon: 1, h: 0, lon: 0, l: 10, bon: 0, b: 5, hol: null, lo: '', hi: '', keep: '', over: '', useExp: 1, sup: '' };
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
  function mname(m) { return MON[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(0, 4); }
  function isMgr(r) { return r === 'owner' || r === 'admin'; }
  function cat(c) { var s = String(c).replace(/_/g, ' '); return s.charAt(0).toUpperCase() + s.slice(1); }

  // ---- what stays on this phone
  function ls() { try { return S && S.o.demo ? null : W.localStorage || null; } catch (e) { return null; } }
  function readKept() {
    var k = {}, i; for (i in RULES) k[i] = RULES[i]; if (KEEP) { for (i in KEEP) k[i] = KEEP[i]; return k; } var s = ls(); if (!s) return k;
    try { var o = JSON.parse(s.getItem(OLD_KEY) || 'null') || {}; if (/^\d+$/.test(o.minPrice)) k.lo = o.minPrice; if (/^\d+$/.test(o.maxPrice)) k.hi = o.maxPrice; if (/^\d+$/.test(o.overhead)) k.over = o.overhead; } catch (e) { /* nothing kept */ }
    try { take(k, old(JSON.parse(s.getItem(KEY) || 'null') || {})); } catch (e) { /* nothing kept */ }
    return k;
  }
  function take(k, n) { for (var i in RULES) if (Object.prototype.hasOwnProperty.call(n, i) && (i === 'hol' ? Array.isArray(n[i]) : n[i] !== null && typeof n[i] !== 'object')) k[i] = n[i]; return k; }
  function old(n) { if (n.wd !== undefined || n.w === undefined) return n; if (Number(n.w) === 10) delete n.won; if (Number(n.h) === 15) delete n.h; if (Number(n.l) === 10) delete n.lon; return n; } // kept by an earlier version: starting values nobody changed give way to today's
  function keep() { KEEP = S.k; var s = ls(); try { if (s) s.setItem(KEY, JSON.stringify(S.k)); } catch (e) { /* kept for this visit only */ } share(); }
  function share() { // every phone reads the same rules; a burst of typing is one save
    var me = S; if (!S.ev || !S.mgr) return; clearTimeout(S.stm);
    S.stm = setTimeout(function () { rpc('price_advisor_settings_save_v1', { p_property_id: me.o.propertyId, p_settings: me.k }, me).then(function (r) { if (r.error && S === me) say('Not saved for the other phones yet. Check the connection.'); }); }, 700);
  }
  function kept() { return S.ev ? 'Every phone uses these.' : 'Kept on this phone.'; }
  function lim(k) { k = k || S.k; var b = S.card ? Number(S.card.base) : 0, lo = L().num(k.lo), hi = L().num(k.hi); return { lo: lo > 0 ? lo : Math.round(b * 0.6 / 50) * 50, hi: hi > 0 ? hi : Math.round(b * 2.5 / 50) * 50 }; } // wide until the owner sets his own, so a slip of the finger (178 or 17,800) is still caught
  function rules(k) { k = k || S.k; var r = {}, i; for (i in k) r[i] = k[i]; r.hol = k.hol || L().HOL; return r; }

  // ---- server
  function run(f) {
    return new Promise(function (res) {
      var done = false, tm = setTimeout(function () { fin({ error: { message: 'timeout' } }); }, CALL_MS);
      function fin(r) { if (done) return; done = true; clearTimeout(tm); res(r || { error: { message: 'empty' } }); }
      try { Promise.resolve(f()).then(fin, function (e) { fin({ error: e || { message: 'failed' } }); }); } catch (e) { fin({ error: e }); }
    });
  }
  function tbl(n) { var c = S.o.client; return S.o.demo ? c.pricingTable(n) : c.from(n); }
  function rpc(n, a, me) { me = me || S; return run(function () { return me.o.client.rpc(n, a); }); }
  function table(n, cols, by, k) { return run(function () { return tbl(n).select(cols).eq('property_id', S.o.propertyId).order(by, { ascending: false }).limit(k); }); }
  function pub(path) { return run(function () { return S.o.pub(path).then(function (d) { return { data: d }; }); }); }
  function loadPrices() {
    var me = S;
    return Promise.all([rpc('get_rate_card_v1', { p_property_id: S.o.propertyId }), S.mgr ? table('rate_promotions', 'id, name, first_night, last_night, nightly_rate, active, updated_at', 'first_night', 200) : { data: [] }]).then(function (r) {
      if (S !== me) return; if (r[0].error || !r[0].data || !(Number(r[0].data.base) > 0) || r[1].error) { S.err = 1; return; }
      S.err = 0; S.card = r[0].data; S.rows = r[1].data || []; S.promos = S.rows.filter(function (p) { return p.active && p.last_night >= S.today; }).sort(function (a, b) { return a.first_night < b.first_night ? -1 : 1; });
      if (S.o.onRate) S.o.onRate(S.card); if (!S.draft) S.draft = fresh();
    });
  }
  function load() {
    var me = S; S.err = 0; draw();
    loadPrices().then(function () { if (S === me) { draw(); if (S.tab === 'advisor') loadAdv(); } });
    loadEv(); if (!S.mgr) return;
    pub('availability').then(function (r) { if (S !== me) return; if (r.error || !Array.isArray(r.data)) S.calErr = 1; else { S.calErr = 0; S.taken = {}; r.data.forEach(function (e) { if (e.checkin_date < e.checkout_date) L().range(e.checkin_date, L().add(e.checkout_date, -1)).forEach(function (d) { S.taken[d] = 1; }); }); } draw(); });
    pub('rate-card?checkin=' + L().add(S.today, 30) + '&checkout=' + L().add(S.today, 31)).then(function (r) { if (S !== me) return; S.fees = r.data && !r.error ? { dep: r.data.security_deposit, st: r.data.stay_times || {} } : null; if (S.tab === 'rates') draw(); });
    run(function () { return tbl('app_settings').select('key,value').in('key', ['airbnb_price']); }).then(function (r) {
      if (S !== me) return; var v = r.data && r.data[0] && r.data[0].value; if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { v = null; } }
      S.bnb = { read: !r.error, night: v && Number(v.night) > 0 ? Number(v.night) : null, seen: v && v.seen || '' }; if (S.draft && S.draft.bnb === null) S.draft.bnb = S.bnb.night ? String(S.bnb.night) : ''; if (S.tab === 'rates') draw();
    });
    table('booking_rate_policy_versions', 'id, effective_from, effective_to, nightly_rate, terms, approved_at', 'effective_from', 20).then(function (r) { if (S !== me) return; S.vers = r.error ? null : r.data; if (S.tab === 'rates') draw(); });
  }
  function loadEv() { // the records behind the advice, and the shared rules. A server without it answers with an error: the Advisor then works as before
    var me = S; if (!V()) return;
    rpc('price_advisor_evidence_v1', { p_property_id: S.o.propertyId }).then(function (r) { if (S !== me || r.error || !r.data || !Array.isArray(r.data.stays)) return; S.ev = r.data; if (r.data.settings) { take(S.k, r.data.settings); KEEP = S.k; } readEv(); draw(); });
  }
  function readEv() { S.rec = V().read(S.ev, S.k.sup); S.chk = V().check(S.ev, S.rec); }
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
  function seg(name, act, list, on) { return '<div class="LC_seg PR_seg" role="radiogroup" aria-label="' + esc(name) + '">' + list.map(function (x) { return '<button type="button" role="radio" data-pr="' + act + '" data-v="' + x[0] + '" aria-checked="' + (x[0] === on) + '" aria-pressed="' + (x[0] === on) + '">' + esc(x[1]) + '</button>'; }).join('') + '</div>'; }

  // ---- Calendar
  function sugOf(d) { return L().suggest(d, { card: S.card, rules: S.r || (S.r = rules()), lim: lim(), today: S.today, taken: S.taken || {} }); }
  function priceAt(d) { var p = L().own(S.promos, d); return p ? Number(p.nightly_rate) : Number(L().cardOn(S.card, d).base); }
  function sel() { return S.a ? L().range(S.a, S.b) : []; }
  function calHtml() {
    var m = S.m, pad = (new Date(m + '-01T00:00:00Z').getUTCDay() + 6) % 7, h = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(function (x) { return '<span class="dow" aria-hidden="true">' + x + '</span>'; }).join(''), i;
    for (i = 0; i < pad; i++) h += '<span></span>';
    for (i = 1; i <= L().monthDays(m); i++) {
      var d = m + '-' + ('0' + i).slice(-2), past = d < S.today, bk = !!(S.taken && S.taken[d]), off = past || bk || !S.taken, mine = !off && L().own(S.promos, d), g = !off && !mine && Number(S.k.mode) === 1 ? sugOf(d) : null, up = g && g.m ? (g.p > priceAt(d) ? 1 : -1) : 0;
      h += '<button type="button" class="PR_d' + (past ? ' past' : bk ? ' bk' : mine ? ' own' : '') + (S.a && d >= S.a && d <= S.b ? ' sel' : '') + '" data-pr="day" data-v="' + d + '"' + (off ? ' disabled' : '') + ' aria-pressed="' + !!(S.a && d >= S.a && d <= S.b) + '" aria-label="' + esc(dw(d) + ', ' + (past ? 'past' : bk ? 'booked' : peso(priceAt(d)) + (mine ? ', your price' : up ? ', suggested ' + peso(g.p) : ''))) + '"><span class="PR_n">' + i + '</span>' + (off ? '' : '<span class="PR_p num">' + Math.round(priceAt(d)).toLocaleString('en-PH') + '</span>') + (up ? '<span class="PR_s num ' + (up > 0 ? 'hi' : 'lo') + '">' + g.p.toLocaleString('en-PH') + '</span>' : '') + '</button>';
    }
    var first = m <= S.today.slice(0, 7), last = m >= L().monthAdd(S.today.slice(0, 7), AHEAD);
    return '<section class="PR_cal" aria-label="Price calendar"><div class="PR_mh"><button type="button" class="PR_nav" data-pr="prev" aria-label="Previous month"' + (first ? ' disabled' : '') + '>' + icon('back', 's24') + '</button><h2 id="PR_month">' + esc(mname(m)) + '</h2><button type="button" class="PR_nav" data-pr="next" aria-label="Next month"' + (last ? ' disabled' : '') + '>' + icon('chev', 's24') + '</button></div>' +
      '<div class="PR_g" role="group" aria-labelledby="PR_month">' + h + '</div><p class="PR_key"><span><i class="k own"></i>Your price</span><span><i class="k bk"></i>Booked</span>' + (Number(S.k.mode) === 1 ? '<span><b class="hi">1,960</b>Could be higher</span><span><b class="lo">1,600</b>Could be lower</span>' : '') + '</p>' + (S.calErr ? errHtml('The bookings did not load, so no night can be priced yet.', 'again') : '') + '</section>';
  }
  function calc() { // everything the price box says, from what is picked and typed
    var T = sel(), base = Number(L().cardOn(S.card, S.a).base), v = L().num(S.val), typed = String(S.val).trim() !== '', l = lim(), out = { T: T, base: base, l: l, typed: typed, mine: T.filter(function (d) { return L().own(S.promos, d); }) };
    if (S.unit === 'pct' && typed) { out.pctBad = !(v > 0 && v < 100); v = out.pctBad ? NaN : L().tierRate(base, v); }
    out.v = Math.round(v); out.to = S.rep || !out.mine.length ? T : T.filter(function (d) { return !L().own(S.promos, d); });
    out.bad = !typed ? '' : out.pctBad ? 'Type a % between 0 and 100.' : !(v > 0) ? 'Type a price in pesos, like 1,950.' : out.v < l.lo ? peso(out.v) + ' is under your lowest price, ' + peso(l.lo) + '. Change the limit in Advisor first.' : out.v > l.hi ? peso(out.v) + ' is over your highest price, ' + peso(l.hi) + '. Change the limit in Advisor first.' : '';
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
    return { hint: c.typed && !c.bad ? (S.unit === 'pct' ? peso(c.v) + ' a night' : c.v === c.base ? 'The same as the standard rate' : Math.abs(Math.round((c.v / c.base - 1) * 100)) + '% ' + (c.v > c.base ? 'over' : 'under') + ' the standard rate') : '', bad: warn(c.bad) + clash,
      btn: '<button class="btn btn-primary btn-block" type="button" data-pr="save"' + (c.no ? ' disabled' : '') + '>' + (S.busy ? 'Saving' : c.no ? 'Save this price' : 'Save ' + esc(peso(c.v)) + ' for ' + nights(c.to.length)) + '</button>',
      pay: (function () { var q = L().quote(S.card, S.promos, S.a, L().add(S.b, 1)); return long ? '<p class="sub PR_h">A stay of ' + LONG + ' nights or more is priced by the host, not by the site or Cassy.</p>' : li('Now', qWords(q), b(peso(q.total))) + (q2 ? li('After you save', qWords(q2), b(peso(q2.total))) : ''); })() };
  }
  function priceHtml() {
    if (!S.a) return '';
    var c = calc(), x = saveBits(), ideas = Number(S.k.mode) === 1 ? c.T.map(function (d) { return L().own(S.promos, d) ? null : { d: d, s: sugOf(d) }; }).filter(function (z) { return z && z.s.m; }) : [], why = [];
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
    return box('Your prices', '', (list.length ? list.map(function (p) { return row(p, true); }).join('') : '<p class="sub PR_h">None yet. Every night follows the standard rate, ' + esc(peso(S.card.base)) + '.</p>') + (old.length ? fold('old', 'Over or ended (' + old.length + ')', old.slice(0, 30).map(function (p) { return row(p, false); }).join('')) : ''));
  }
  function liveHtml() { // the old page's "Preview a stay": the price the live site gives, asked for on a tap
    var q = S.live, h = '<div class="PR_two">' + field('Check-in', 'PR_li', '<span class="input"><input id="PR_li" type="date" min="' + S.today + '" value="' + esc(S.li) + '"></span>') + field('Check-out', 'PR_lo', '<span class="input"><input id="PR_lo" type="date" min="' + S.today + '" value="' + esc(S.lo) + '"></span>') + '</div><button class="btn btn-secondary btn-block" type="button" data-pr="live"' + (S.liveBusy ? ' disabled' : '') + '>' + (S.liveBusy ? 'Asking the site' : 'Get the live price') + '</button>';
    if (q && q.err) h += warn(q.err); else if (q) h += (q.nights || []).map(function (n) { return li(dw(n.date), n.source === 'promo' ? n.promo : '', b(peso(n.rate))); }).join('') + li('Total for ' + nights(q.n), 'Standard rate for the same nights: ' + peso(q.standard_total), b(peso(q.total)));
    return '<section class="card glass PR_box">' + fold('live', 'Check a stay on the live site', '<div class="PR_box PR_bare">' + h + '</div>') + '</section>';
  }
  function calTab() {
    var on = Number(S.k.mode) === 1;
    return '<section class="PR_mode"><div><h2 class="PR_t">Dynamic pricing</h2><p class="help PR_h">' + (on ? 'You see ideas. Nothing changes until you save.' : 'Every night follows the standard rate, unless you price it.') + '</p></div>' + seg('Dynamic pricing', 'mode', [['0', 'Off'], ['1', 'Suggest']], on ? '1' : '0') + '</section>' + calHtml() + msgHtml() + (S.a ? priceHtml() : S.taken ? '<p class="sub PR_hint">Tap the first night, then the last night, to price them.</p>' : '') + mineHtml() + liveHtml() + '<p class="help PR_h">Airbnb isn\u2019t linked. Set the same price there yourself. Bookings already made keep their price.</p>';
  }

  // ---- Rates and fees
  function fresh() { return { base: Math.round(S.card.base).toLocaleString('en-PH'), tiers: (S.card.tiers || []).slice().sort(function (a, c) { return a.min_nights - c.min_nights; }).map(function (x) { return { min: String(x.min_nights), pct: String(x.pct) }; }), bnb: S.bnb ? (S.bnb.night ? String(S.bnb.night) : '') : null, from: S.today, reason: '' }; }
  function diff() {
    var D = S.draft, F = fresh(), out = { card: [], bnb: null }, name = function (m) { return nights(Number(m)) + ' or more'; };
    if (L().num(D.base) !== L().num(F.base)) out.card.push(['Standard rate', peso(L().num(F.base)), L().num(D.base) > 0 ? peso(L().num(D.base)) : '?']);
    D.tiers.forEach(function (x, i) { var was = F.tiers[i]; if (!was) { if (x.min !== '' || x.pct !== '') out.card.push([x.min ? name(x.min) : 'New discount', 'none', (x.pct || '?') + '%']); } else if (L().num(x.pct) !== Number(was.pct)) out.card.push([name(was.min), was.pct + '%', L().num(x.pct) === 0 ? 'none' : (x.pct || '?') + '%']); });
    if (D.bnb !== null && L().num(D.bnb) !== Number(F.bnb || NaN) && !(D.bnb === '' && !F.bnb)) out.bnb = ['Airbnb price', F.bnb ? peso(F.bnb) : 'none', L().num(D.bnb) > 0 ? peso(L().num(D.bnb)) : '?'];
    return out;
  }
  function pubBits() {
    var x = diff(), D = S.draft, any = x.card.length || x.bnb, all = x.card.concat(x.bnb ? [x.bnb] : []), e = '';
    if (x.bnb && !(L().num(D.bnb) >= 500 && L().num(D.bnb) < 100000)) e = 'Type the Airbnb price a night in pesos.';
    if (!e && x.card.length) e = L().cardError({ base: D.base, tiers: D.tiers, from: D.from, reason: D.reason, today: S.today, upcoming: S.card.upcoming, lim: lim() });
    var ask = e.indexOf('Say why') === 0; // the reason is asked for, not scolded about
    return { e: e, any: any, card: x.card.length, html: '<p class="help PR_h">' + (any ? 'Nothing is live yet.' : 'No changes yet.') + '</p>' + all.map(function (r) { return li(r[0], '', b(r[1] + ' \u2192 ' + r[2])); }).join('') + (e && any && !ask ? warn(e) : ''),
      btn: '<button class="btn btn-primary btn-block" type="button" data-pr="publish"' + (!any || e || S.busy ? ' disabled' : '') + '>' + (S.busy ? 'Publishing' : x.card.length && D.from > S.today && L().isDate(D.from) ? 'Publish from ' + esc(dy(D.from)) : 'Publish the changes') + '</button>' + (any ? '<button class="btn btn-ghost btn-block" type="button" data-pr="discard"' + (S.busy ? ' disabled' : '') + '>Discard them</button>' : '') };
  }
  function tierLine(x) { var bs = L().num(S.draft.base), p = L().num(x.pct); return bs > 0 && p > 0 && p < 100 ? peso(L().tierRate(bs, p)) + ' a night' : p === 0 ? 'No discount' : 'Type a %'; }
  function ratesTab() {
    var D = S.draft, up = (S.card.upcoming || []), st = S.fees && S.fees.st || {}, live = (S.card.tiers || []).length, pb = pubBits();
    var tiers = D.tiers.map(function (x, i) { return i < live ? '<div class="PR_li"><label class="PR_lt" for="PR_t' + i + '">' + esc(nights(Number(x.min)) + ' or more') + '<small id="PR_ts' + i + '">' + esc(tierLine(x)) + '</small></label>' + inp('PR_t' + i, x.pct, '', { pct: 1, max: 5, cls: 'PR_sm' }) + '</div>' : '<div class="PR_li PR_new">' + inp('PR_n' + i, x.min, 'Discount starts at how many nights', { ph: 'Nights', max: 2, cls: 'PR_sm' }) + '<small id="PR_ts' + i + '">' + esc(tierLine(x)) + '</small>' + inp('PR_t' + i, x.pct, 'Discount in %', { pct: 1, max: 5, cls: 'PR_sm' }) + '</div>'; }).join('');
    var fee = function (n) { return S.fees === undefined ? '\u2026' : Number(n) >= 0 && n != null ? peso(n) : 'Not read'; };
    var vs = S.vers && S.vers.length ? fold('vers', 'Rate history (' + S.vers.length + ')', S.vers.map(function (v) { return li(v.effective_to ? dr(v.effective_from, v.effective_to) : 'From ' + dy(v.effective_from), ((v.terms && v.terms.tiers) || []).map(function (x) { return x.pct + '% from ' + x.min_nights; }).join(', ') + (v.approved_at ? '. Published ' + dy(String(v.approved_at).slice(0, 10)) : ''), b(peso(v.nightly_rate))); }).join('')) : '';
    return msgHtml() + box('Nightly rate', '', '<div class="PR_li"><label class="PR_lt" for="PR_base">Standard rate<small>Every night without its own price</small></label>' + inp('PR_base', D.base, '', { peso: 1, max: 6 }) + '</div>' + tiers + '<button class="btn btn-ghost btn-block" type="button" data-pr="addtier">Add a stay discount</button>' + up.map(function (u) { return li('From ' + dy(u.effective_from), 'Already set to start', b(peso(u.base))); }).join('') + vs) +
      box('Fees and deposit', 'Shown for reference. Cassy and the guest guide have these amounts typed in, so they can\u2019t change from here yet.', li('Early check-in', 'Each hour before 2 PM. The host agrees it with the guest', b(fee(st.early_fee_per_hour))) + li('Late check-out', 'Each hour after 12 noon. The host agrees it with the guest', b(fee(st.late_fee_per_hour))) + li('Refundable deposit', 'Every direct booking', b(fee(S.fees && S.fees.dep)))) +
      box('Compared with Airbnb', 'For the \u201cYou save about\u201d line on the site. Guests see it only when we cost less.', S.bnb && S.bnb.read ? '<div class="PR_li"><label class="PR_lt" for="PR_bnb">Airbnb price a night<small>' + esc(S.bnb.seen ? 'Seen ' + dy(S.bnb.seen) + '. The line hides 60 days later' : 'Not saved here yet. The site uses the price seen on 23 Dec') + '</small></label>' + inp('PR_bnb', D.bnb == null ? '' : D.bnb, '', { peso: 1, max: 6, ph: '1,840' }) + '</div>' + (S.rec && S.rec.airbnb.week && S.rec.airbnb.week !== L().num(D.bnb) ? '<button class="btn btn-secondary btn-block" type="button" data-pr="usebnb" data-v="' + S.rec.airbnb.week + '">Use ' + esc(peso(S.rec.airbnb.week)) + ' from your latest bookings</button>' : '') : '<p class="sub PR_h">' + (S.bnb ? 'The saved Airbnb price did not load.' : 'Loading') + '</p>') +
      box('Put it live', '', '<div id="PR_pub">' + pb.html + '</div><div id="PR_why"' + (pb.card ? '' : ' hidden') + '>' + field('For stays from', 'PR_from', '<span class="input"><input id="PR_from" type="date" min="' + S.today + '" value="' + esc(D.from) + '"></span>') + field('Why, for the history', 'PR_reason', inp('PR_reason', D.reason, '', { text: 1, max: 200, ph: 'New rate for February' })) + '<p class="help PR_h">The text Google shows for the site has its price typed in. Ask for it to be updated when the standard rate changes.</p></div><div id="PR_go">' + pb.btn + '</div>', 'PR_live');
  }

  // ---- Advisor
  function advCalc() {
    var a = S.adv, cs = a.costs.map(function (c) { var o = a.edit[c.cat] || {}; return { cat: c.cat, rows: c.rows, est: c.est, on: o.on === undefined ? c.on : o.on, v: o.v === undefined ? (c.monthly === null ? '' : String(Math.round(c.monthly))) : o.v }; }), share = L().feeShare(S.rec && S.rec.cost.fee !== null ? { months: a.data.months, airbnb_fee: { rate: S.rec.cost.fee } } : a.data), fee = a.fee === '' ? share : L().num(a.fee) / 100;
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
  function sells(c) { var n = 0, k = 0; S.adv.months.forEach(function (m, i) { if (c.occ[i] !== null) { k++; n += Math.min(1, Math.max(0, c.occ[i])) * m.sellable; } }); return li('Nights you expect to sell', S.rec ? 'A month, from your own average' + (S.rec.off ? '. Usually within ' + nights(S.rec.off.usual) : '') : 'A month, from last year', b(k ? String(Math.round(n / k * 10) / 10) : 'Not known')); }
  function sumBits(c) { var r = c.r; return !r.ok ? '<p class="sub PR_h">Fill in the boxes above first.</p>' : li('What you want to keep', r.k + (r.k === 1 ? ' month' : ' months'), b(peso(r.keep))) + li('Costs', '', b(peso(r.cost))) + li('Needed from guests', 'After a ' + (Math.round(c.fee * 1000) / 10) + '% fee', b(peso(r.gross))) + li('Nights you expect to sell', Math.round(r.nights / r.sell * 100) + '% of ' + nights(r.sell), b(String(Math.round(r.nights * 10) / 10))) + li('Kept at that price', '', b(peso(r.left_over))); }
  function sw(k, t, s) { return '<div class="PR_li PR_rule"><button class="sw" type="button" role="switch" data-pr="flip" data-v="' + k + 'on" aria-checked="' + !!Number(S.k[k + 'on']) + '" aria-label="' + esc(t) + '"><i></i></button><label class="PR_lt" for="PR_r' + k + '">' + esc(t) + '<small>' + esc(s) + '</small></label>' + inp('PR_r' + k, S.k[k], '', { pct: 1, max: 2, cls: 'PR_sm' }) + '</div>'; }
  function holWords(x) { if (x.k) return 'Every year, Thursday to Saturday night'; var y = function (d) { return Number(d.slice(3)) + ' ' + MON[Number(d.slice(0, 2)) - 1].slice(0, 3); }; return x.a.length === 5 ? 'Every year, ' + y(x.a) + ' to ' + y(x.b) : dr(x.a, x.b); }
  function rulesBad() { var l = lim(), n = function (k) { return L().num(S.k[k]); }, bs = Number(S.card.base); return ['w', 'h', 'l', 'b'].some(function (k) { return !(n(k) >= 0 && n(k) <= 50); }) ? 'A rule can\u2019t move the price by more than 50%.' : l.lo >= l.hi ? 'The lowest price has to be under the highest.' : l.lo > bs || l.hi < bs ? 'Your standard rate, ' + peso(bs) + ', has to sit between the limits.' : ''; }
  // ---- what the records show, the check behind it and what a stay costs (PR_advice.js does the sums)
  function pc(x) { return Math.round(x * 100) + '%'; }
  function ck(ok, t, small) { return '<div class="PR_li PR_ckr"><span class="PR_ci' + (ok === 1 ? '' : ok ? ' note' : ' bad') + '">' + icon(ok === 1 ? 'check' : 'alert') + '</span><span class="PR_lt">' + esc(t) + '<small>' + esc(small) + '</small></span></div>'; }
  function checkWords(x) {
    var n = x.n, few = n.power === false ? 'too few meter readings for the power' : '', pr = n.unpriced ? n.unpriced + (n.unpriced === 1 ? ' supply has' : ' supplies have') + ' no price yet' : '';
    if (x.k === 'records') return x.ok === 0 ? ['Your records don\u2019t agree', mname(n.month) + ': Airbnb says it paid ' + peso(n.airbnb) + ', the app has ' + peso(n.app)] : x.ok < 0 ? ['Airbnb\u2019s own totals are not in yet', 'So the payouts are not compared with a report'] : ['Your records agree', (n.months === 1 ? 'The payouts match your Airbnb report of ' : 'The payouts match all ' + n.months + ' Airbnb reports, the last for ') + mname(n.last)];
    if (x.k === 'sums') return x.ok ? ['The sums agree', nights(n.nights) + ' sold, counted twice, two ways'] : ['The sums don\u2019t agree', 'This phone counts ' + nights(n.nights) + ' sold, the server ' + n.server];
    if (x.k === 'costs') return x.ok === 1 ? ['The costs are complete', 'Cleaning, transport, supplies and power'] : ['Part of the costs is an estimate', pr && few ? pr + ', and ' + few : pr || 'There are ' + few];
    return x.ok === 1 ? ['Every empty night was open', 'None shows as blocked'] : ['Some empty nights may have been closed', nights(n.nights) + '. If they all were, you were ' + pc(n.most) + ' full, not ' + pc(n.rate)];
  }
  function labelWords(x) {
    var n = x.n, d = x.k === 'day' ? ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][n.day] + 's' : '';
    if (x.k === 'floor') return ['Your lowest price', x.v === 'no' ? 'The power or the Airbnb fee is not known yet' : peso(n.ask) + ' on Airbnb for one night' + (n.typed ? '' : '. Supplies are an estimate')];
    if (x.k === 'long') return x.v === 'no' ? ['Longer stays', 'Too few stays of 7 nights or more'] : ['Longer stays leave more', peso(n.long.left) + ' a night for 7 nights or more, ' + peso(n.one.left) + ' for one'];
    if (x.k === 'nights') return ['Nights you will sell', x.v === 'no' ? 'Too few months on record' : 'Your average is usually right within ' + nights(n.usual) + ' a month'];
    if (x.k === 'day') return [d + (n.up ? ' sell better' : ' sell less'), x.v === 'no' ? 'It depends on whether ' + (n.maybe === 1 ? '1 empty night was' : nights(n.maybe).replace(' ', ' empty ') + ' were') + ' closed' : 'Clear in both halves of your records'];
    return ['Holidays and seasons', 'Each has come only once or twice'];
  }
  function changeBox() { // the owner's choice of 24 Dec 2026: no price idea yet, only what the records can carry
    var held = S.chk.failed, P = { sure: ['Sure', 'p-ok'], likely: ['Likely', 'p-info'], no: ['Not enough yet', 'p-neutral'] };
    return box('What I would change', held ? 'On hold until the check below passes.' : 'Nothing for now. This is how sure I am so far.', held ? '' : '<div>' + V().labels(S.rec).map(function (x) { var q = labelWords(x); return li(q[0], q[1], '<span class="pill PR_lb ' + P[x.v][1] + '">' + P[x.v][0] + '</span>'); }).join('') + '</div>', 'PR_chg');
  }
  function bnbNow() { var a = S.rec && S.rec.airbnb; return !a ? '' : (a.week ? li('Your Airbnb price now', 'Sunday to Friday, from your latest one-night stays', b(peso(a.week))) : '') + (a.sat ? li('On Saturdays', 'From your latest Saturday stays', b(peso(a.sat))) : ''); }
  function adviceBoxes() {
    if (!S.rec) return ''; var r = S.rec, c = S.chk, sat = r.week[6], w = r.week.slice(0, 6).reduce(function (q, x) { return { o: q.o + x.open, s: q.s + x.sold }; }, { o: 0, s: 0 }), full = function (t, x) { return x.o ? li(t, x.s + ' of ' + nights(x.o), b(pc(x.s / x.o))) : ''; }, left = function (t, g) { return g.stays >= 8 ? li(t, 'Left a night after the costs of ' + g.stays + ' stays', b(peso(g.left))) : ''; };
    return changeBox() + box('What your records show', 'Every night since ' + dy(r.from) + '.', (c.failed ? '<p class="PR_warn" role="alert">I can\u2019t advise on price until the check below passes.</p>' : '') + '<div>' + full('Nights sold', { o: r.all.open, s: r.all.sold }) + full('Saturdays', { o: sat.open, s: sat.sold }) + full('Other nights', w) + left('One-night stays', r.one) + left('Stays of 7 nights or more', r.long) + bnbNow() + '</div>', 'PR_rec') +
      box('Advisor check', c.failed ? c.failed + ' failed' : 'Passed', '<div>' + c.rows.map(function (x) { var q = checkWords(x); return ck(x.ok, q[0], q[1]); }).join('') + ck(-1, 'No past ideas yet', 'Once you use one, this shows what it said and what happened') + '</div><p class="help PR_h">Runs each time you open Pricing. If a check fails, the advice is held back.</p>', 'PR_chk');
  }
  function costBits() { var c = S.rec.cost, k = V().ask(c, 1); return li('One night', c.night === null ? 'Without power: too few meter readings' : 'Power is about ' + peso(c.night) + ' of it', b(peso(c.of(1)))) + li('Two nights', '', b(peso(c.of(2)))) + (k ? li('The least to ask on Airbnb', 'For one night, after its ' + Math.round(c.fee * 1000) / 10 + '% fee', b(peso(k))) : ''); }
  function supWords() { var c = S.rec.cost; return (c.typed ? 'Your figure' : 'Estimate from the stock list') + (c.unpriced && !c.typed ? ', ' + c.unpriced + (c.unpriced === 1 ? ' item has' : ' items have') + ' no price' : ''); }
  function costBox() {
    if (!S.rec) return ''; var c = S.rec.cost, e = (S.ev.costs || {}).supplies;
    return box('What a stay costs you', '', '<div>' + li('Cleaning and transport', 'What you pay for each stay', b(peso(c.clean + c.transport))) + '<div class="PR_li"><label class="PR_lt" for="PR_sup">Supplies<small id="PR_ss">' + esc(supWords()) + '</small></label>' + inp('PR_sup', S.k.sup, '', { peso: 1, max: 6, ph: e ? String(Math.round(e)) : '0' }) + '</div><div id="PR_cb">' + costBits() + '</div></div>', 'PR_cost');
  }
  function days() { return '<div class="PR_days" role="group" aria-label="Nights this rule raises">' + [1, 2, 3, 4, 5, 6, 0].map(function (i) { return '<button type="button" data-pr="wd" data-v="' + i + '" aria-pressed="' + (String(S.k.wd).indexOf(i) >= 0) + '">' + WD[i] + '</button>'; }).join('') + '</div>'; }
  function rulesTab() {
    var hol = S.k.hol || L().HOL, D = {}, i; // the limits' own words while empty
    for (i in S.k) D[i] = S.k[i]; D.lo = ''; D.hi = ''; var l0 = lim(D), n = S.nh;
    return box('What moves the price', 'For the ideas on the calendar. ' + kept(), sw('w', 'Raise on weekends', 'The nights you pick here') + days() + sw('h', 'Raise on holidays and festivals', 'The dates you list below') + sw('l', 'Lower when still open', 'Tonight and the next 2 nights') + sw('b', 'Raise beside a booking', 'The night before or after a stay') +
      fold('hol', 'Holidays and festivals (' + hol.length + ')', hol.map(function (x, k) { return '<div class="PR_li"><span class="PR_lt">' + esc(x.n) + '<small>' + esc(holWords(x)) + '</small></span><button type="button" class="LC_link" data-pr="holdel" data-v="' + k + '" aria-label="Remove ' + esc(x.n) + '">Remove</button></div>'; }).join('') + '<div class="PR_box PR_bare">' + field('Name', 'PR_hn', inp('PR_hn', n.n, '', { text: 1, max: 60, ph: 'Tuna Festival' })) + '<div class="PR_two">' + field('First night', 'PR_ha', '<span class="input"><input id="PR_ha" type="date" min="' + S.today + '" value="' + esc(n.a) + '"></span>') + field('Last night', 'PR_hb', '<span class="input"><input id="PR_hb" type="date" min="' + S.today + '" value="' + esc(n.b) + '"></span>') + '</div>' + warn(n.err) + '<button class="btn btn-secondary btn-block" type="button" data-pr="holadd">Add these dates</button></div>')) +
      box('Limits', 'Your prices stay between these. ' + kept(), '<div class="PR_li"><label class="PR_lt" for="PR_lo_">Lowest price</label>' + inp('PR_lo_', S.k.lo, '', { peso: 1, max: 6, ph: l0.lo.toLocaleString('en-PH') }) + '</div><div class="PR_li"><label class="PR_lt" for="PR_hi_">Highest price</label>' + inp('PR_hi_', S.k.hi, '', { peso: 1, max: 6, ph: l0.hi.toLocaleString('en-PH') }) + '</div><div id="PR_rbad">' + warn(rulesBad()) + '</div>');
  }
  function advTab() {
    var a = S.adv, now = S.today.slice(0, 7), opt = function (id, v, min) { var o = ''; for (var i = min; i <= 18; i++) { var m = L().monthAdd(now, i); o += '<option value="' + m + '"' + (m === v ? ' selected' : '') + '>' + esc(mname(m).slice(0, 3) + ' ' + m.slice(0, 4)) + '</option>'; } return '<select class="sel" id="' + id + '">' + o + '</select>'; };
    var per = '<div class="PR_two">' + field('From', 'PR_mf', opt('PR_mf', a.from, 0)) + field('To', 'PR_mt', opt('PR_mt', a.to, 0)) + '</div>' + warn(a.bad);
    if (a.err) return box('What should a night cost?', '', per + errHtml('Last year\u2019s figures did not load. Check the connection.', 'adv')) + rulesTab();
    if (!a.data) return box('What should a night cost?', '', per + skel(220)) + rulesTab();
    var c = advCalc(), stays = a.months.reduce(function (t, m) { return t + m.stays; }, 0);
    var cost = '<label class="PR_li PR_ck"><input type="checkbox" id="PR_useexp"' + (Number(S.k.useExp) ? ' checked' : '') + '><span class="PR_lt">Count the costs on record<small>Monthly average of the ' + esc((a.data.expenses || {}).months_covered || 0) + ' months up to ' + esc((a.data.expenses || {}).window_end ? dy(a.data.expenses.window_end) : 'now') + '</small></span></label>' + c.costs.map(function (x, i) { return '<div class="PR_li PR_ck"><label class="PR_tick"><input type="checkbox" id="PR_c' + i + '" aria-label="Count ' + esc(cat(x.cat)) + '"' + (x.on ? ' checked' : '') + (Number(S.k.useExp) ? '' : ' disabled') + '></label><label class="PR_lt" for="PR_v' + i + '">' + esc(cat(x.cat)) + '<small>' + x.rows + (x.rows === 1 ? ' entry' : ' entries') + (x.est ? ', mostly estimates' : '') + '</small></label>' + inp('PR_v' + i, x.v, '', { peso: 1, max: 8 }) + '</div>'; }).join('') + '<div class="PR_li"><label class="PR_lt" for="PR_over">Other fixed costs<small>Not in the records</small></label>' + inp('PR_over', S.k.over, '', { peso: 1, max: 8, ph: '0' }) + '</div><p class="help PR_h">Balancing entries, refunds, Airbnb adjustments, loans and \u201cother\u201d start switched off.</p>';
    var months = a.months.map(function (m, i) { var pr = S.promos.filter(function (p) { return p.first_night.slice(0, 7) <= m.month && p.last_night.slice(0, 7) >= m.month; }), o = a.occ[m.month]; return '<div class="PR_mo"><h3>' + esc(mname(m.month)) + '</h3><div class="PR_li"><label class="PR_lt" for="PR_o' + i + '">Expected occupancy<small>' + esc((S.rec ? 'Your average since ' + dy(S.rec.from) + '. ' : '') + (m.occ === null ? 'No history for last year' : 'Last year ' + m.lyNights + ' of ' + nights(m.lySell) + (m.partial ? ', partly on record' : ''))) + '</small></label>' + inp('PR_o' + i, o === undefined ? (function (q) { return q === null ? '' : String(Math.round(q * 1000) / 10); })(S.rec ? S.rec.rate : m.occ) : o, '', { pct: 1, max: 5, cls: 'PR_sm' }) + '</div>' +
      li('Nights we can sell', m.held ? nights(m.held) + ' held for repairs, brownouts or the owner' : '', b(String(m.sellable))) + (m.payout ? li('Paid out a night last year', '', b(peso(m.payout))) : '') + li('Standard rate', pr.length ? nights(L().range(m.month + '-01', m.month + '-' + L().monthDays(m.month)).filter(function (d) { return L().own(pr, d); }).length) + ' with your own price' : '', b(peso(L().cardOn(S.card, m.month + '-01').base))) + '</div>'; }).join('');
    return adviceBoxes() + box('What should a night cost?', 'From what you want to keep each month. It changes no price.', per + field('Keep each month', 'PR_keep', inp('PR_keep', S.k.keep, '', { peso: 1, max: 8, ph: '20,000' })) + '<div id="PR_cl">' + li('Monthly costs', '', b(peso(c.exp + c.over))) + '</div><div id="PR_nl">' + sells(c) + '</div><div class="PR_li"><label class="PR_lt" for="PR_fee">Airbnb fee<small>Spread over all nights. Direct bookings pay none</small></label>' + inp('PR_fee', a.fee, '', { pct: 1, max: 5, cls: 'PR_sm', ph: c.share === null ? '' : String(Math.round(c.share * 1000) / 10) }) + '</div><div id="PR_nb">' + needBits(c) + '</div>') +
      '<section class="card glass PR_box">' + fold('sum', 'How it adds up', '<div id="PR_sum">' + sumBits(c) + '</div>') + fold('cost', 'Costs it counts', cost) + fold('mon', 'Month by month', months) + '<p class="help PR_h">Built on ' + (S.rec ? S.rec.stays + ' stays since ' + esc(dy(S.rec.from)) : stays + (stays === 1 ? ' stay' : ' stays') + ' from last year' + (stays < 10 ? ', so treat it as a rough guide' : '')) + '.</p></section>' + costBox() + rulesTab();
  }

  // ---- drawing
  function draw() {
    if (!S) return; var ok = S.card && S.promos, foc = null; try { foc = document.activeElement && S.el.contains(document.activeElement) ? document.activeElement : null; } catch (e) { /* none */ }
    var fk = foc && (foc.id ? '#' + foc.id : foc.getAttribute('data-pr') ? '[data-pr="' + foc.getAttribute('data-pr') + '"]' + (foc.getAttribute('data-v') ? '[data-v="' + foc.getAttribute('data-v') + '"]' : '') : '');
    S.r = null;
    var tabs = S.mgr ? '<div class="LC_seg" role="tablist" aria-label="Pricing">' + [['calendar', 'Calendar'], ['rates', 'Rates and fees'], ['advisor', 'Advisor']].map(function (x) { return '<button type="button" role="tab" data-pr="tab" data-v="' + x[0] + '" aria-selected="' + (S.tab === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div>' : '';
    S.el.innerHTML = '<div class="stack PR_root">' + tabs + (S.err ? errHtml('The prices did not load. Check the connection.', 'again') : !ok ? skel(420) : S.tab === 'rates' ? ratesTab() : S.tab === 'advisor' ? advTab() : calTab()) + '</div>';
    if (fk) { try { var n = S.el.querySelector(fk); if (n && !n.disabled) n.focus({ preventScroll: true }); } catch (e) { /* the control is gone */ } }
  }
  function put(id, h) { var n = S.el.querySelector('#' + id); if (n) n.innerHTML = h; }
  function soft(kind) { // after typing: only the words around the boxes change
    if (kind === 'price') { var x = saveBits(); put('PR_hint', esc(x.hint)); put('PR_bad', x.bad); put('PR_btn', x.btn); put('PR_pay', x.pay); }
    if (kind === 'pub') { var p = pubBits(), y = S.el.querySelector('#PR_why'); put('PR_pub', p.html); put('PR_go', p.btn); if (y) y.hidden = !p.card; S.draft.tiers.forEach(function (t, i) { put('PR_ts' + i, esc(tierLine(t))); }); }
    if (kind === 'adv') { var c = advCalc(); put('PR_cl', li('Monthly costs', '', b(peso(c.exp + c.over)))); put('PR_nl', sells(c)); put('PR_nb', needBits(c)); put('PR_sum', sumBits(c)); }
    if (kind === 'rules') { put('PR_rbad', warn(rulesBad())); if (S.adv.data) soft('adv'); }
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
    if (u.steps) return steps(u.steps).then(function (r) { if (S !== me) return; return loadPrices().then(function () { if (S !== me) return; S.busy = 0; S.msg = r.err ? 'The old prices did not all come back. Check the nights on the calendar.' : 'The old prices are back.'; draw(); }); });
    return send(u.card, u.bnb).then(function (r) { if (S !== me) return; S.busy = 0; S.draft = null; return loadPrices().then(function () { if (S !== me) return; S.msg = r ? 'The old rates did not come back. Check them here.' : 'The old rates are back.'; S.draft = fresh(); draw(); }); });
  }
  function send(card, bnb) { // null when all went through, else the error
    var one = card ? rpc('publish_rate_card_v1', { p_base: card.base, p_tiers: card.tiers, p_effective_from: card.from, p_reason: card.reason, p_idempotency_key: 'app-rate-card-' + S.o.now() + '-' + Math.random().toString(36).slice(2, 10), p_deposit_pct: Number(S.card.deposit_pct) || 100, p_property_id: S.o.propertyId }) : Promise.resolve({});
    return one.then(function (r) { if (r.error || !bnb) return r.error || null; return run(function () { return tbl('app_settings').upsert({ key: 'airbnb_price', value: bnb, updated_at: new Date(S.o.now()).toISOString() }, { onConflict: 'key' }); }).then(function (q) { if (!q.error) S.bnb = { read: true, night: bnb.night, seen: bnb.seen }; return q.error ? { message: q.error.message, code: q.error.code, half: !!card } : null; }); });
  }
  function publish() {
    var D = S.draft, x = diff(), p = pubBits(), me = S; if (S.busy || p.e || !p.any) return; S.busy = 1; S.msg = ''; S.undo = null; draw();
    var card = x.card.length ? { base: L().num(D.base), tiers: L().tiersOut(D.tiers), from: D.from, reason: D.reason.trim() } : null, bnb = x.bnb ? { night: L().num(D.bnb), seen: S.today } : null, old = L().cardOn(S.card, D.from), was = S.bnb && S.bnb.night ? { night: S.bnb.night, seen: S.bnb.seen || S.today } : null;
    var u = { card: card && { base: Number(old.base), tiers: old.tiers, from: D.from, reason: 'Undo in the Pricing tab' }, bnb: bnb && was };
    return send(card, bnb).then(function (e) {
      if (S !== me) return; if (e && !e.half) { S.busy = 0; S.msg = failWords(e) || 'Nothing was published. Check the connection and try again.'; return draw(); }
      S.draft = null; return loadPrices().then(function () { if (S !== me) return; S.busy = 0; S.draft = fresh(); if (e) { S.msg = 'The rates are live, but the Airbnb price was not saved.'; return draw(); }
        S.msg = card && card.from > S.today ? 'Set. Stays from ' + dy(card.from) + ' use the new rates.' : card ? 'Live. The site and Cassy use the new rates within a minute.' : 'Saved. The site uses the new Airbnb price.'; S.undo = u.card || u.bnb ? u : null; draw(); seen(); if (S.o.haptic) S.o.haptic('ok');
        table('booking_rate_policy_versions', 'id, effective_from, effective_to, nightly_rate, terms, approved_at', 'effective_from', 20).then(function (r) { if (S === me && !r.error) { S.vers = r.data; if (S.tab === 'rates') draw(); } }); });
    });
  }
  function pick(d) {
    var wall = S.a && S.a === S.b && d > S.a && L().range(S.a, d).some(function (x) { return S.taken[x]; }), two = S.a && S.a === S.b && d > S.a && !wall;
    if (S.a === d && S.b === d) { S.a = S.b = ''; } else if (two) S.b = d; else S.a = S.b = d;
    S.val = S.nm = ''; S.rep = 0; S.msg = ''; S.undo = null; draw();
  }
  function live() {
    var me = S; if (!L().isDate(S.li) || !L().isDate(S.lo) || S.lo <= S.li) { S.live = { err: 'The check-out comes after the check-in.' }; return draw(); }
    S.liveBusy = 1; draw(); return pub('rate-card?checkin=' + S.li + '&checkout=' + S.lo).then(function (r) { if (S !== me) return; S.liveBusy = 0; S.live = r.error || !r.data || !r.data.quote ? { err: r.data && r.data.error === 'invalid_stay_length' ? 'A stay is 1 to 60 nights.' : 'The live price could not be read just now.' } : r.data.quote; draw(); });
  }
  function useRate(v) { S.draft = S.draft || fresh(); S.draft.base = String(v); S.draft.from = S.today; S.msg = peso(v) + ' came from the advisor. Nothing is live until you publish.'; S.undo = null; go('rates'); try { S.el.scrollIntoView({ block: 'start' }); } catch (e) { /* no layout in the tests */ } }
  function go(t) { S.tab = t; if (S.o.setSub) S.o.setSub(t === 'calendar' ? '' : t); draw(); if (t === 'advisor') loadAdv(); }
  function onClick(ev) {
    var n = ev.target && ev.target.closest ? ev.target.closest('[data-pr]') : null; if (!S || !n || n.disabled) return; var a = n.getAttribute('data-pr'), v = n.getAttribute('data-v'), p;
    if (a === 'tab') { S.msg = ''; S.undo = null; return go(v); }
    if (a === 'again') return load();
    if (a === 'adv') { S.adv.tag = ''; return loadAdv(); }
    if (a === 'undo') return undo();
    if (a === 'mode') { S.k.mode = Number(v); keep(); return draw(); }
    if (a === 'prev' || a === 'next') { S.m = L().monthAdd(S.m, a === 'next' ? 1 : -1); return draw(); }
    if (a === 'day') return pick(v);
    if (a === 'clear') { S.a = S.b = ''; S.val = S.nm = ''; return draw(); }
    if (a === 'unit') { S.unit = S.unit === 'pct' ? 'php' : 'pct'; S.val = ''; return draw(); }
    if (a === 'rep') { S.rep = Number(v); return soft('price'); }
    if (a === 'save') { p = calc(); if (p.no) return; return change(p.want, 'Saved ' + peso(p.v) + ' for ' + nights(p.to.length) + '. The site and Cassy use it within a minute.'); }
    if (a === 'sug') { p = {}; sel().forEach(function (d) { if (L().own(S.promos, d)) return; var g = sugOf(d); if (g.m) p[d] = { p: g.p, n: g.why.indexOf('Weekend') >= 0 ? 'Weekend rate' : g.why[0] && L().onHol(rules().hol, d) ? g.why[0] + ' rate' : defName(g.p, Number(S.card.base)) }; }); return change(p, 'Saved the suggestion for ' + nights(Object.keys(p).length) + '. The site and Cassy use it within a minute.'); }
    if (a === 'std') { p = {}; sel().forEach(function (d) { p[d] = null; }); return change(p, 'Back to the standard rate.'); }
    if (a === 'del' || a === 'open') { var r = S.promos.filter(function (x) { return String(x.id) === v; })[0]; if (!r) return; var from = r.first_night < S.today ? S.today : r.first_night; if (a === 'open') { S.m = from.slice(0, 7); S.a = from; S.b = r.last_night; S.val = String(Math.round(r.nightly_rate)); S.unit = 'php'; S.nm = r.name; S.rep = 1; S.msg = ''; draw(); try { S.el.querySelector('.PR_cal').scrollIntoView({ block: 'start' }); } catch (e) { /* no layout in the tests */ } return; } p = {}; L().range(r.first_night, r.last_night).forEach(function (d) { p[d] = null; }); return change(p, 'Your price for ' + dd(from) + (from === r.last_night ? '' : ' to ' + dd(r.last_night)) + ' is removed.'); }
    if (a === 'live') return live();
    if (a === 'addtier') { S.draft.tiers.push({ min: '', pct: '' }); return draw(); }
    if (a === 'discard') { S.draft = fresh(); S.msg = ''; return draw(); }
    if (a === 'publish') return publish();
    if (a === 'use') return useRate(Number(v));
    if (a === 'usebnb') { S.draft.bnb = String(v); return draw(); }
    if (a === 'wd') { var ws = String(S.k.wd); S.k.wd = ws.indexOf(v) >= 0 ? ws.replace(v, '') : ws + v; keep(); return draw(); }
    if (a === 'flip') { S.k[v] = Number(S.k[v]) ? 0 : 1; keep(); return draw(); }
    if (a === 'holdel') { S.k.hol = (S.k.hol || L().HOL).filter(function (x, i) { return i !== Number(v); }); keep(); return draw(); }
    if (a === 'holadd') { var h = S.nh; h.b = h.b || h.a; h.err = h.n.trim().length < 3 ? 'Give the dates a name.' : !L().isDate(h.a) || !L().isDate(h.b) || h.b < h.a ? 'Pick the first and the last night.' : ''; if (!h.err) { S.k.hol = (S.k.hol || L().HOL).concat([{ n: h.n.trim(), a: h.a, b: h.b }]); S.nh = { n: '', a: '', b: '', err: '' }; keep(); } return draw(); }
  }
  function onInput(ev) {
    var n = ev.target, id = n && n.id || '', v = n && n.value, m; if (!S || !id) return;
    if (id === 'PR_val') { S.val = v; return soft('price'); } if (id === 'PR_nm') { S.nm = v; return soft('price'); }
    if (id === 'PR_li') { S.li = v; return; } if (id === 'PR_lo') { S.lo = v; return; }
    if (id === 'PR_base') { S.draft.base = v; return soft('pub'); } if (id === 'PR_bnb') { S.draft.bnb = v; return soft('pub'); } if (id === 'PR_from') { S.draft.from = v; return soft('pub'); } if (id === 'PR_reason') { S.draft.reason = v; return soft('pub'); }
    if ((m = /^PR_([tn])(\d+)$/.exec(id))) { S.draft.tiers[+m[2]][m[1] === 't' ? 'pct' : 'min'] = v; return soft('pub'); }
    if (id === 'PR_hn') { S.nh.n = v; return; } if (id === 'PR_ha') { S.nh.a = v; return; } if (id === 'PR_hb') { S.nh.b = v; return; }
    if (id === 'PR_lo_' || id === 'PR_hi_') { S.k[id === 'PR_lo_' ? 'lo' : 'hi'] = v; if (!rulesBad()) keep(); return soft('rules'); }
    if ((m = /^PR_r([whlb])$/.exec(id))) { S.k[m[1]] = v; if (!rulesBad()) keep(); return soft('rules'); }
    if (id === 'PR_sup') { if (v.trim() !== '' && !(L().num(v) >= 0)) return; S.k.sup = v.trim() === '' ? '' : String(L().num(v)); readEv(); keep(); put('PR_cb', costBits()); put('PR_ss', esc(supWords())); return S.adv.data ? soft('adv') : undefined; }
    if (id === 'PR_keep' || id === 'PR_over') { S.k[id === 'PR_keep' ? 'keep' : 'over'] = v; keep(); return soft('adv'); }
    if (id === 'PR_fee') { S.adv.fee = v.trim(); return soft('adv'); }
    if ((m = /^PR_v(\d+)$/.exec(id))) { var c = S.adv.costs[+m[1]].cat; (S.adv.edit[c] = S.adv.edit[c] || {}).v = v; return soft('adv'); }
    if ((m = /^PR_o(\d+)$/.exec(id))) { S.adv.occ[S.adv.months[+m[1]].month] = v; return soft('adv'); }
  }
  function onChange(ev) {
    var n = ev.target, id = n && n.id || '', m; if (!S || !id) return;
    if (id === 'PR_mf' || id === 'PR_mt') { var a = S.adv; a[id === 'PR_mf' ? 'from' : 'to'] = n.value; a.bad = a.to < a.from ? 'The last month comes after the first.' : L().monthAdd(a.from, 11) < a.to ? 'Pick at most 12 months.' : ''; if (a.bad) return draw(); return loadAdv(); }
    if (id === 'PR_useexp') { S.k.useExp = n.checked ? 1 : 0; keep(); return draw(); }
    if ((m = /^PR_c(\d+)$/.exec(id))) { var c = S.adv.costs[+m[1]].cat; (S.adv.edit[c] = S.adv.edit[c] || {}).on = n.checked; return soft('adv'); }
    if (n.type === 'date') onInput(ev); // some phones send only change for a date
  }
  function onToggle(ev) { var k = ev.target && ev.target.getAttribute && ev.target.getAttribute('data-fold'); if (S && k) S.open[k] = !!ev.target.open; }

  function mount(el, o) {
    if (S) unmount(); o = o || {}; var mgr = isMgr(o.role);
    if (!mgr && o.role !== 'finance') { el.innerHTML = '<p class="sub" role="status">Not available for your role</p>'; return; }
    var today = o.today, m = today.slice(0, 7);
    S = { el: el, o: o, mgr: mgr, today: today, tab: !mgr ? 'advisor' : o.sub === 'rates' || o.sub === 'advisor' ? o.sub : 'calendar', m: m, a: '', b: '', val: '', nm: '', rep: 0, unit: 'php', msg: '', undo: null, busy: 0, err: 0, open: {}, li: '', lo: '', live: null, draft: null, bnb: null, nh: { n: '', a: '', b: '', err: '' }, adv: { from: m, to: '', data: null, err: 0, edit: {}, occ: {}, fee: '', tag: '', bad: '' } };
    S.li = L().add(today, 7); S.lo = L().add(today, 10); S.adv.to = L().monthAdd(m, 2); S.k = readKept(); if (mgr) S.draft = DRAFT;
    el.addEventListener('click', onClick); el.addEventListener('input', onInput); el.addEventListener('change', onChange); el.addEventListener('toggle', onToggle, true); load();
  }
  function unmount() { var X = S; if (!X) return; try { DRAFT = X.card && X.draft && (diff().card.length || diff().bnb) ? X.draft : null; } catch (e) { DRAFT = null; } S = null; try { X.el.removeEventListener('click', onClick); X.el.removeEventListener('input', onInput); X.el.removeEventListener('change', onChange); X.el.removeEventListener('toggle', onToggle, true); X.el.innerHTML = ''; } catch (e) { /* gone with the screen */ } }
  function canLeave() { // a change that is half way through finishes first
    if (S && S.busy) { say('One moment, saving the prices'); return false; } return true;
  }
  W.PR_Pricing = { mount: mount, unmount: unmount, canLeave: canLeave, reset: function () { unmount(); KEEP = null; DRAFT = null; }, _state: function () { return S; } };
})();
