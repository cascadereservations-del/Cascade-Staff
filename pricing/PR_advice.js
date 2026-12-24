/* Cascade Staff: what the price Advisor can say from the stays on record (global PR_ADVICE). Pure: no request, no storage, no clock of its own. Input: what price_advisor_evidence_v1 answers.
   Nights are counted one by one from the list of stays. A night held for a known reason (repairs, a brownout, the owner) was never for sale. A night that may have been closed (Airbnb shows it blocked and nobody
   said why, or it lies in a run of a week or more without a guest) still counts as unsold, and the check says how much that could change. */
(function () {
  'use strict';
  var DAY = 86400000, GAP = 7, OLD = 35; // OLD: a meter reading older than this many days gets a note
  function t(d) { return Date.parse(d + 'T00:00:00Z'); }
  function add(d, k) { return new Date(t(d) + k * DAY).toISOString().slice(0, 10); }
  function wd(d) { return new Date(t(d)).getUTCDay(); }
  function med(l) { var a = l.slice().sort(function (x, y) { return x - y; }), i = a.length >> 1; return !a.length ? null : a.length % 2 ? a[i] : (a[i - 1] + a[i]) / 2; }
  function has(v) { return v !== null && v !== undefined && v !== '' && isFinite(Number(v)); }
  function tally() { return { open: 0, sold: 0, maybe: 0 }; }
  function rate(x, k) { var n = x ? x.open - (k || 0) * x.maybe : 0; return n > 0 ? x.sold / n : null; } // k = 1: as if every night that may have been closed was closed
  // the range a share could really have, 19 times out of 20 (Wilson); a small count gives a wide one
  function range95(k, n, zz) { if (!(n > 0)) return null; var z = zz || 1.96, p = k / n, d = 1 + z * z / n, c = (p + z * z / (2 * n)) / d, h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d; return [Math.max(0, c - h), Math.min(1, c + h)]; }
  // a weekday stands out when 30 nights or more say so (2.69 and not 1.96: seven weekdays are looked at, and one of seven looks odd by luck far more often than 1 in 20), its range leaves the usual rate out, and both halves of the history agree
  function side(w, all, k) {
    var n = w.open - k * w.maybe, r = range95(w.sold, n, 2.69), a = rate(all, k); if (!r || n < 30 || a === null) return 0;
    var up = r[0] > a, dn = r[1] < a; if (!up && !dn) return 0;
    return w.half.every(function (h, i) { var x = rate(h, k), y = rate(all.half[i], k); return x !== null && y !== null && (up ? x > y : x < y); }) ? (up ? 1 : -1) : 0;
  }
  // 1 or -1: it stands out whether or not the nights that may have been closed were closed. lean: it does only if they were open (or only if they were closed), so it is not enough yet
  function standsOut(w, all) { var a = side(w, all, 0), b = side(w, all, 1); w.lean = a !== b ? a || b : 0; return a === b ? a : 0; }

  // ---- what a stay costs. sup: the supplies figure the owner typed, or '' for the stock list's own
  function cost(ev, sup) {
    var c = (ev && ev.costs) || {}, w = function (v) { return Math.round(Number(v) || 0); }, s = w(has(sup) ? sup : c.supplies), clean = w(c.clean), tr = w(c.transport); // whole pesos, so every screen adds up to the same figure
    return { known: has(sup) || has(c.supplies), ride: has(c.transport), own: !!c.clean_own, stale: !!(ev && c.power_to) && t(ev.today) - t(c.power_to) > OLD * DAY, clean: clean, transport: tr, supplies: s, typed: has(sup), unpriced: Number(c.supplies_unpriced) || 0, stay: clean + tr + s, night: has(c.power_night) ? w(c.power_night) : null, fee: has(c.fee) ? Number(c.fee) : null, of: function (n) { return this.stay + (this.night || 0) * n; } };
  }
  function ask(c, n) { return c.fee === null ? null : Math.ceil(c.of(n) / (1 - c.fee) / 10) * 10; } // what a guest has to pay on Airbnb for the stay to cover itself

  function read(ev, sup) {
    if (!ev || !ev.history_start || !Array.isArray(ev.stays) || !ev.stays.length) return null;
    var T = ev.today, H = ev.history_start, held = {}, maybe = {}, by = {}, days = [], c = cost(ev, sup), paid = 0, twice = '', d, i;
    (ev.held || []).forEach(function (x) { held[x] = 1; }); (ev.maybe_closed || []).forEach(function (x) { maybe[x] = 1; });
    ev.stays.forEach(function (s) { if (s.a < T && has(s.paid)) paid += Number(s.paid); for (var x = s.a; x < s.b && x < T; x = add(x, 1)) { if (by[x] && !twice) twice = x; by[x] = s; } });
    for (d = H; d < T && days.length < 4000; d = add(d, 1)) if (by[d] || !held[d]) days.push(d);
    for (i = 0; i < days.length; i++) { var j = i; while (j < days.length && !by[days[j]]) j++; if (j - i >= GAP) days.slice(i, j).forEach(function (x) { maybe[x] = 1; }); if (j > i) i = j; } // a week or more without a guest
    var all = { open: 0, sold: 0, maybe: 0, half: [tally(), tally()] }, week = [], months = {}; for (i = 0; i < 7; i++) week.push({ open: 0, sold: 0, maybe: 0, half: [tally(), tally()] });
    days.forEach(function (x, k) { var h = k < days.length / 2 ? 0 : 1, m = x.slice(0, 7); months[m] = months[m] || tally(); [all, week[wd(x)], all.half[h], week[wd(x)].half[h], months[m]].forEach(function (q) { q.open++; if (by[x]) q.sold++; else if (maybe[x]) q.maybe++; }); });
    week.forEach(function (w) { w.out = standsOut(w, all); });

    // what is left of a night after the stay's own costs, by length of stay; stays cut short say nothing about a price
    var done = ev.stays.filter(function (s) { return s.b <= T && !s.cut && has(s.paid); }).map(function (s) { var n = Math.round((t(s.b) - t(s.a)) / DAY); return { n: n, a: s.a, left: Number(s.paid) - c.of(n) }; });
    var group = function (lo, hi) { var g = done.filter(function (s) { return s.n >= lo && s.n <= hi; }), n = g.reduce(function (q, s) { return q + s.n; }, 0); return { stays: g.length, nights: n, left: n ? g.reduce(function (q, s) { return q + s.left; }, 0) / n : null }; };

    // the price guests pay on Airbnb now, from the last one-night stays: the payout with the fee put back
    var one = ev.stays.filter(function (s) { return s.ch === 'airbnb' && !s.cut && has(s.paid) && add(s.a, 1) === s.b && s.a <= T; }).sort(function (x, y) { return x.a < y.a ? 1 : -1; });
    var now = function (sat, k) { var l = one.filter(function (s) { return (wd(s.a) === 6) === sat; }).slice(0, k).map(function (s) { return Number(s.paid) / (1 - c.fee); }); return c.fee === null || l.length < 3 ? null : Math.round(med(l)); };

    // how far the plain average was off, month by month, each time knowing only the months before it
    var ks = Object.keys(months).sort().filter(function (m) { return m < T.slice(0, 7); }), miss = [], so = 0, op = 0;
    ks.forEach(function (m, q) { if (q >= 3 && op) miss.push(Math.abs(so / op * months[m].open - months[m].sold)); so += months[m].sold; op += months[m].open; });
    miss.sort(function (x, y) { return x - y; });
    return { from: H, to: add(T, -1), all: all, week: week, stays: ev.stays.filter(function (s) { return s.a < T; }).length, nights: all.sold, paid: Math.round(paid * 100) / 100, rate: rate(all), most: rate(all, 1),
      twice: twice, cost: c, longer: longer(done), one: group(1, 1), two: group(2, 2), few: group(3, 6), long: group(7, 9999), airbnb: { week: now(false, 10), sat: now(true, 5) },
      off: miss.length >= 6 ? { months: miss.length, usual: Math.ceil(miss[Math.ceil(miss.length * 0.75) - 1]), worst: Math.round(miss[miss.length - 1]) } : null };
  }

  // ---- how sure each piece of advice is: 'sure' = plain sums from the owner's own bills and payouts, with nothing estimated in them; 'likely' = 30 nights or 8 stays or more, the same in both halves of the history, and clearly more than luck;
  // 'no' = not enough yet, with what is missing. (A figure from someone else would be an outside estimate; the app holds none.) These say what the records can carry; none of them is a price idea.
  function mv(l) { var n = l.length, m = l.reduce(function (q, x) { return q + x; }, 0) / n; return { n: n, m: m, v: l.reduce(function (q, x) { return q + (x - m) * (x - m); }, 0) / (n - 1) / n }; }
  function longer(done) { // do stays of a week or more leave more a night than one-night stays? 2.4 = the margin for as few as 8 stays
    var one = done.filter(function (s) { return s.n === 1; }), far = done.filter(function (s) { return s.n >= 7; }), per = function (l) { return mv(l.map(function (s) { return s.left / s.n; })); }; if (one.length < 8 || far.length < 8) return false;
    var a = per(one), b = per(far), h = far.length >> 1; return b.m - a.m > 2.4 * Math.sqrt(a.v + b.v) && per(far.slice(0, h)).m > a.m && per(far.slice(h)).m > a.m;
  }
  function labels(r) {
    var out = [{ k: 'floor', v: r.cost.fee === null || r.cost.night === null || !(r.cost.clean > 0) ? 'no' : r.cost.typed || (r.cost.known && !r.cost.unpriced) ? (r.cost.stale || !r.cost.ride ? 'likely' : 'sure') : 'likely', n: { ask: ask(r.cost, 1), typed: r.cost.typed, unpriced: r.cost.unpriced, clean: r.cost.clean > 0 } },
      { k: 'long', v: r.longer ? 'likely' : 'no', n: { one: r.one, long: r.long } }, { k: 'nights', v: r.off && r.off.usual <= 3 ? 'likely' : 'no', n: { usual: r.off && r.off.usual } }];
    r.week.forEach(function (w, i) { if (w.out || w.lean) out.push({ k: 'day', v: w.out ? 'likely' : 'no', n: { day: i, up: (w.out || w.lean) > 0, maybe: r.all.maybe } }); });
    return out.concat([{ k: 'holidays', v: 'no', n: {} }]);
  }

  // ---- the check. Each row: { k, ok: 1 passed | 0 failed | -1 passed with a note, n: the figures its words need }. A failed row holds the advice back.
  function check(ev, r) {
    var ms = (ev && ev.months) || [], gap = '', dif = function (m) { return m ? Math.round((Number(m.paid) - Number(m.app_paid)) * 100) : 0; }, nx = function (m, k) { var p = m.split('-').map(Number), q = p[0] * 12 + p[1] - 1 + k; return Math.floor(q / 12) + '-' + ('0' + (q % 12 + 1)).slice(-2); }, mo = function (m) { return m.month.slice(0, 7); };
    var bad = null; for (var i = 0; i < ms.length; i++) { // a payout sent on the last day of a month can land in the next one: two months in a row that cancel out agree
      if (i && !gap && nx(mo(ms[i - 1]), 1) !== mo(ms[i])) gap = nx(mo(ms[i - 1]), 1);
      if (dif(ms[i])) { if (ms[i + 1] && nx(mo(ms[i]), 1) === mo(ms[i + 1]) && dif(ms[i]) + dif(ms[i + 1]) === 0) i++; else { bad = ms[i]; break; } }
    }
    if (ms.length && !gap && ev.today && mo(ms[ms.length - 1]) < nx(ev.today.slice(0, 7), -2)) gap = nx(mo(ms[ms.length - 1]), 1); // the report of a month comes in the month after it
    var ck = (ev && ev.check) || {}, out = [];
    out.push({ k: 'records', ok: bad ? 0 : ms.length && !gap ? 1 : -1, n: bad ? { month: bad.month.slice(0, 7), airbnb: Number(bad.paid), app: Number(bad.app_paid) } : { months: ms.length, gap: gap, last: ms.length ? ms[ms.length - 1].month.slice(0, 7) : '' } });
    if (!r) return { rows: out, failed: out.filter(function (x) { return !x.ok; }).length };
    out.push({ k: 'sums', ok: !r.twice && Number(ck.nights) === r.nights && Math.abs(Number(ck.paid) - r.paid) < 0.01 ? 1 : 0, n: { nights: r.nights, server: Number(ck.nights), twice: r.twice, paid: r.paid, sent: Number(ck.paid) } });
    out.push({ k: 'costs', ok: r.cost.night === null || r.cost.stale || !r.cost.known || !r.cost.ride || !(r.cost.clean > 0) || r.cost.unpriced && !r.cost.typed ? -1 : 1, n: { unpriced: r.cost.typed ? 0 : r.cost.unpriced, power: r.cost.night !== null, stale: r.cost.stale, known: r.cost.known, ride: r.cost.ride, clean: r.cost.clean > 0 } });
    out.push({ k: 'closed', ok: r.all.maybe ? -1 : 1, n: { nights: r.all.maybe, rate: r.rate, most: r.most } });
    return { rows: out, failed: out.filter(function (x) { return !x.ok; }).length };
  }

  var api = { labels: labels, range95: range95, standsOut: standsOut, cost: cost, ask: ask, read: read, check: check };
  if (typeof window !== 'undefined') window.PR_ADVICE = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
