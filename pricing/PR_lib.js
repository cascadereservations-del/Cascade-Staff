/* Cascade Staff: the Pricing tab's arithmetic (global PR_LIB). Pure: no request, no storage, no clock of its own.
   The price rules are the server's own (stay site, _shared/cascade-core/pricing.ts): a night with its own price costs that price, every other night the standard rate less the
   discount of the stay's length, and the card in force on the check-in date prices the whole stay. A night's own price is a row of rate_promotions, so the booking site, Cassy and
   a booking request already read it. The advisor's sums are the Admin dashboard's (price_advisor_inputs_v1), moved here unchanged. */
(function () {
  'use strict';
  var DAY = 86400000, FAR = 100000;
  function t(d) { return Date.parse(d + 'T00:00:00Z'); }
  function add(d, k) { return new Date(t(d) + k * DAY).toISOString().slice(0, 10); }
  function span(a, b) { return Math.round((t(b) - t(a)) / DAY); }
  function isDate(d) { return /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) && isFinite(t(d)) && new Date(t(d)).toISOString().slice(0, 10) === d; }
  function range(a, b) { var o = []; for (var d = a; d <= b && o.length < 800; d = add(d, 1)) o.push(d); return o; } // both ends in
  function monthAdd(m, k) { var p = m.split('-').map(Number), d = new Date(Date.UTC(p[0], p[1] - 1 + k, 1)); return d.toISOString().slice(0, 7); }
  function monthDays(m) { var p = m.split('-').map(Number); return new Date(Date.UTC(p[0], p[1], 0)).getUTCDate(); }
  function num(v) { var s = String(v == null ? '' : v).replace(/[\u20b1,\s]/g, ''); return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN; }

  // ---- the card and a stay's price
  function cardOn(card, checkin) {
    var v = (card.upcoming || []).filter(function (u) { return u.effective_from <= checkin; }).sort(function (a, b) { return a.effective_from < b.effective_from ? 1 : -1; })[0];
    return v ? { base: Number(v.base), tiers: v.tiers || [], promotions: card.promotions } : card;
  }
  function tierPct(card, n) { var p = 0; (card.tiers || []).slice().sort(function (a, b) { return a.min_nights - b.min_nights; }).forEach(function (x) { if (n >= Number(x.min_nights)) p = Number(x.pct); }); return p; }
  function tierRate(base, pct) { return Math.round(base * (1 - pct / 100)); }
  function own(promos, d) { return (promos || []).filter(function (p) { return p.first_night <= d && d <= p.last_night; })[0] || null; }
  function quote(cardToday, promos, checkin, checkout) {
    var card = cardOn(cardToday, checkin), n = Math.max(1, span(checkin, checkout)), pct = tierPct(card, n), rate = tierRate(Number(card.base), pct), mine = 0, total = 0;
    range(checkin, add(checkout, -1)).forEach(function (d) { var p = own(promos, d); if (p) { mine++; total += Number(p.nightly_rate); } else total += rate; });
    return { n: n, total: total, pct: pct, rate: rate, mine: mine };
  }

  // ---- suggestions. rules: { won, w, wd ('56' = Friday and Saturday), hon, h, lon, l, bon, b, hol: [...] }; lim: { lo, hi }
  // A date in the list is yearly ('MM-DD'), Holy Week (worked out from Easter), or typed by the owner ('YYYY-MM-DD').
  var HOL = [{ n: 'Christmas', a: '12-24', b: '12-25' }, { n: 'New Year', a: '12-30', b: '01-01' }, { n: 'Holy Week', k: 'easter' }];
  function easter(y) { var a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), q = h + l - 7 * m + 114; return y + '-' + ('0' + Math.floor(q / 31)).slice(-2) + '-' + ('0' + (q % 31 + 1)).slice(-2); }
  function onHol(list, d) {
    return (list || []).filter(function (x) {
      if (x.k === 'easter') { var e = easter(Number(d.slice(0, 4))); return d >= add(e, -3) && d <= add(e, -1); } // the nights of Thursday to Saturday
      if (x.a.length === 5) { var m = d.slice(5); return x.a <= x.b ? m >= x.a && m <= x.b : m >= x.a || m <= x.b; }
      return d >= x.a && d <= x.b;
    })[0] || null;
  }
  function clamp(p, lim) { return Math.min(lim.hi, Math.max(lim.lo, p)); }
  function suggest(d, o) { // o: { card, rules, lim, today, taken: {date: 1} }
    var base = Number(cardOn(o.card, d).base), r = o.rules, m = 0, why = [], h = r.hon ? onHol(r.hol, d) : null, wd = new Date(t(d)).getUTCDay();
    if (h) { m += Number(r.h) || 0; why.push(h.n); } else if (r.won && (r.wd === undefined ? '56' : String(r.wd)).indexOf(wd) >= 0) { m += Number(r.w) || 0; why.push('Weekend'); }
    if (r.lon && d >= o.today && d <= add(o.today, 2)) { m -= Number(r.l) || 0; why.push('Still open'); }
    if (r.bon && (o.taken[add(d, -1)] || o.taken[add(d, 1)])) { m += Number(r.b) || 0; why.push('Beside a booking'); }
    var p = m ? clamp(Math.round(base * (1 + m / 100) / 10) * 10, o.lim) : base;
    return { p: p, m: p === base ? 0 : m, why: why };
  }

  // ---- saving prices: what has to change on the server so that every night in `want` ({date: {p, n} | null}, null = back to the standard rate) holds it.
  // Two rows may never share a night (the server refuses), so a row that is in the way is ended or shortened first. Each step carries its own way back.
  function runs(want) {
    var out = [];
    Object.keys(want).sort().forEach(function (d) { var w = want[d], r = out[out.length - 1]; if (!w) return; if (r && add(r.b, 1) === d && r.p === w.p && r.n === w.n) r.b = d; else out.push({ a: d, b: d, p: w.p, n: w.n }); });
    return out;
  }
  function plan(promos, want, today) {
    var ends = [], trims = [], adds = [];
    (promos || []).forEach(function (p) {
      var hit = false, left = [];
      range(p.first_night, p.last_night).forEach(function (d) { if (Object.prototype.hasOwnProperty.call(want, d)) { hit = true; return; } var r = left[left.length - 1]; if (r && add(r[1], 1) === d) r[1] = d; else left.push([d, d]); });
      if (!hit) return;
      left = left.filter(function (r) { return r[1] >= today; }); // nights already over need no price
      if (!left.length) ends.push({ op: 'end', id: p.id, was: p });
      else { trims.push({ op: 'save', id: p.id, a: left[0][0], b: left[0][1], p: Number(p.nightly_rate), n: p.name, was: p }); left.slice(1).forEach(function (r) { adds.push({ op: 'save', id: null, a: r[0], b: r[1], p: Number(p.nightly_rate), n: p.name }); }); }
    });
    return ends.concat(trims, adds, runs(want).map(function (r) { return { op: 'save', id: null, a: r.a, b: r.b, p: r.p, n: r.n }; }));
  }
  // done: the steps that went through, each with the id the server gave. The way back runs in the opposite order.
  function back(done) {
    return done.slice().reverse().map(function (s) {
      if (s.op === 'end') return { op: 'save', id: null, a: s.was.first_night, b: s.was.last_night, p: Number(s.was.nightly_rate), n: s.was.name }; // an ended row can't be opened again: the same price goes in as a new one
      if (s.was) return { op: 'save', id: s.id, a: s.was.first_night, b: s.was.last_night, p: Number(s.was.nightly_rate), n: s.was.name, was: { first_night: s.a, last_night: s.b, nightly_rate: s.p, name: s.n } };
      return { op: 'end', id: s.newId, was: { first_night: s.a, last_night: s.b, nightly_rate: s.p, name: s.n } };
    });
  }

  // ---- the rate card draft: the first thing that is wrong, in words, or ''
  function cardError(o) { // { base, tiers: [{min, pct}], from, reason, today, upcoming, lim }
    var b = num(o.base), seen = {}, ts = [], msg = '';
    if (!(b > 0) || b >= FAR) return 'Type the standard rate in pesos.';
    if (b < o.lim.lo || b > o.lim.hi) return 'The standard rate has to sit between your lowest and highest price. Change those in Advisor first.';
    o.tiers.forEach(function (x) {
      var m = num(x.min), p = num(x.pct); if (msg) return; if (p === 0) return; // 0 takes the discount off
      if (!(m >= 2) || m % 1) msg = 'A stay discount starts at 2 nights or more.'; else if (!(p > 0 && p <= 60)) msg = 'A stay discount is between 0 and 60%.'; else if (seen[m]) msg = 'Two discounts start at ' + m + ' nights.';
      seen[m] = 1; ts.push([m, p]);
    });
    if (msg) return msg;
    ts.sort(function (a, c) { return a[0] - c[0]; }); for (var i = 1; i < ts.length; i++) if (ts[i][1] < ts[i - 1][1]) return 'A longer stay should never get a smaller discount.';
    if (!isDate(o.from) || o.from < o.today) return 'New rates start today or later.';
    var last = (o.upcoming || []).map(function (u) { return u.effective_from; }).sort().pop(); if (last && last > o.from) return 'New rates are already set to start on ' + last + '. Pick that day or a later one.';
    return String(o.reason || '').trim().length < 3 ? 'Say why in a few words, for the history.' : '';
  }
  function tiersOut(list) { return list.map(function (x) { return { min_nights: num(x.min), pct: num(x.pct) }; }).filter(function (x) { return x.pct > 0; }).sort(function (a, b) { return a.min_nights - b.min_nights; }); }

  // ---- the advisor (the dashboard's advisor.ts, same sums): r is what price_advisor_inputs_v1 answers
  var OFF = ['unaccounted', 'guest_refund', 'airbnb_adjustment', 'cohost_fee', 'loan', 'other']; // costs that start switched off
  function n0(v) { var x = v == null || v === '' ? NaN : Number(v); return isFinite(x) ? x : null; }
  function month(m) { // one month: nights we can sell, and how full last year's was
    var cov = Number(m.ly_days_covered) || 0, a = n0(m.ly_airbnb_nights), d = n0(m.ly_direct_nights), ok = cov > 0 && a !== null && d !== null, sell = ok ? Math.max(0, cov - (n0(m.ly_held_nights) || 0)) : null, occ = ok ? a + d : null;
    var lm = String(m.ly_month || '').slice(0, 7);
    return { month: String(m.month).slice(0, 7), sellable: Math.max(0, (Number(m.days) || 0) - (Number(m.held_nights) || 0)), held: Number(m.held_nights) || 0, stays: Number(m.ly_stays) || 0, lyNights: occ, lySell: sell, occ: sell > 0 ? Math.min(1, occ / sell) : null,
      payout: Number(m.ly_paid_nights) > 0 && n0(m.ly_payout_total) !== null ? Number(m.ly_payout_total) / Number(m.ly_paid_nights) : null, partial: cov > 0 && !!lm && cov < monthDays(lm) };
  }
  function costs(e) { var k = Number(e && e.months_covered) > 0 ? Number(e.months_covered) : null; return ((e && e.categories) || []).map(function (c) { var tot = Number(c.total) || 0; return { cat: String(c.category), rows: Number(c.rows) || 0, monthly: k ? tot / k : null, on: OFF.indexOf(c.category) < 0, est: tot > 0 && Number(c.estimate_total) / tot > 0.5 }; }); }
  function feeShare(r) { // what Airbnb keeps, spread over all nights: direct bookings pay no fee
    var rate = n0(r.airbnb_fee && r.airbnb_fee.rate), a = 0, all = 0; if (rate === null) return null;
    (r.months || []).forEach(function (m) { var x = n0(m.ly_airbnb_nights), y = n0(m.ly_direct_nights); if (x !== null && y !== null) { a += x; all += x + y; } });
    return all > 0 ? a / all * rate : rate;
  }
  function need(o) { // { months, occ: [share|null], keep, cost (both a month), fee (share), lim, floor (what a one-night stay costs, fee included) }
    var ms = o.months.map(function (m, i) { var q = o.occ[i]; return { month: m.month, occ: q, sell: m.sellable, n: q === null ? null : Math.min(1, Math.max(0, q)) * m.sellable, price: null }; }), inn = ms.filter(function (m) { return m.n !== null; });
    var out = { ok: false, why: '', months: ms, left: ms.filter(function (m) { return m.n === null; }).map(function (m) { return m.month; }) };
    if (!(o.keep >= 0)) { out.why = 'keep'; return out; } if (!(o.fee >= 0 && o.fee < 1)) { out.why = 'fee'; return out; }
    if (!inn.length) { out.why = 'months'; return out; }
    var sum = function (f) { return inn.reduce(function (a, m) { return a + f(m); }, 0); }, nights = sum(function (m) { return m.n; }), sell = sum(function (m) { return m.sell; }); if (!(nights > 0)) { out.why = 'nights'; return out; }
    var after = (o.keep + o.cost) * inn.length, gross = after / (1 - o.fee), avg = nights / sell, w = sum(function (m) { return m.n * (m.n / m.sell / avg || 0); });
    inn.forEach(function (m) { if (m.n > 0 && w > 0) { m.raw = gross * (m.n / m.sell / avg) / w; m.price = clamp(Math.ceil(m.raw / 10) * 10, o.lim); m.held = m.raw > o.lim.hi ? 'highest' : m.raw < o.lim.lo ? 'lowest' : ''; } });
    var raw = Math.ceil(gross / nights / 10) * 10; out.ok = true; out.price = clamp(raw, o.lim); out.held = raw > o.lim.hi ? 'highest' : raw < o.lim.lo ? 'lowest' : ''; if (o.floor > out.price) { out.price = Math.ceil(o.floor / 10) * 10; out.held = 'cost'; } out.k = inn.length; out.nights = nights; out.sell = sell; out.after = after; out.gross = gross; out.cost = o.cost * inn.length; out.keep = o.keep * inn.length;
    out.left_over = out.price * nights * (1 - o.fee) - out.cost; return out;
  }

  var api = { add: add, span: span, isDate: isDate, range: range, monthAdd: monthAdd, monthDays: monthDays, num: num, cardOn: cardOn, tierPct: tierPct, tierRate: tierRate, own: own, quote: quote, HOL: HOL, easter: easter, onHol: onHol, suggest: suggest,
    runs: runs, plan: plan, back: back, cardError: cardError, tiersOut: tiersOut, month: month, costs: costs, feeShare: feeShare, need: need };
  if (typeof window !== 'undefined') window.PR_LIB = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
