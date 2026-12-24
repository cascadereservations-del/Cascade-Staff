/* Cascade Staff: the monthly pricing review and the list of every figure (global PR_REVIEW), part of the Advisor. The server works the review out (pricing_review_v1: what moved, what is missing) and takes one
   answer at a time (pricing_review_save_v1), with the amounts that were on the screen: when a figure has moved since, nothing is saved and the new list shows. A server without it answers with an error: no row. */
(function () {
  'use strict';
  var W = window;
  W.PR_REVIEW = function (H) {
    var esc = H.esc, peso = H.peso, li = H.li, b = H.b, NAME = { sup: 'Supplies, a stay', clean: 'Cleaning and transport' };
    function S() { return H.S(); }
    function pl(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
    function day(d) { return H.dl(d); } // 1 January
    function rec() { var r = S().rec; return r && r.cost && r.cost.clean > 0 ? r.cost : null; }
    function load() { var me = S(); if (!me.mgr) return Promise.resolve(); return H.rpc('pricing_review_v1', { p_property_id: me.o.propertyId }).then(function (r) { if (S() !== me) return; me.rev = !r.error && r.data && r.data.ok ? r.data : null; if (!me.form) H.draw(); }); }
    function todo() { var r = S().rev; return r && r.state === 'todo' ? (r.figures || []).length + (r.missing || []).length : 0; }
    function span() { var r = S().rev; return H.span(r.from, r.to); } // September to November

    // ---- the row, first in Your records
    function q(k, t, val, body) { return '<details class="PR_q" data-fold="q-' + k + '"' + (S().open['q-' + k] ? ' open' : '') + '><summary><span class="PR_lt">' + esc(t) + '</span><b class="num">' + val + '</b></summary><div class="PR_qb">' + body + '</div></details>'; }
    function btn(cls, a, t) { return '<button class="btn btn-' + cls + ' btn-block" type="button" data-pr="rvw" data-v="' + esc(JSON.stringify(a)) + '"' + (S().busy ? ' disabled' : '') + '>' + esc(t) + '</button>'; }
    function one(act, f) { var a = {}; a[act] = {}; a[act][f.k] = Number(f.to); return a; }
    function why(f) {
      var c = rec(); if (f.k === 'sup') return 'Your stock list now comes to ' + peso(f.to) + ' a stay. You typed ' + peso(f.from) + '.';
      return 'Your usual cleaning cost ' + peso(f.to) + ', ' + span() + '. ' + (c && c.own ? 'The figure in use is ' : 'The pay rate says ') + peso(f.from) + '. Nobody\u2019s pay changes.';
    }
    function figs(l) {
      var small = l.filter(function (f) { return !f.big; }), c = rec(), all = { use: {} }, more = 0; small.forEach(function (f) { all.use[f.k] = Number(f.to); more += Number(f.to) - Number(f.from); });
      return '<div class="PR_qg"><h3 class="PR_qh">New figures from your records</h3><div>' + l.map(function (f) { return q(f.k, NAME[f.k] || f.k, '<span class="PR_old">' + esc(peso(f.from)) + ' \u2192</span> ' + esc(peso(f.to)), (f.big ? '<p class="PR_warn">A big jump. Look at it first.</p>' : '') + '<p class="help PR_h">' + esc(why(f)) + '</p>' + (f.big ? '<div class="PR_two">' + btn('secondary', one('use', f), 'Use ' + peso(f.to)) + btn('ghost', one('keep', f), 'Keep ' + peso(f.from)) + '</div>' : btn('ghost', one('keep', f), 'Keep ' + peso(f.from)))); }).join('') + '</div>' +
        (small.length ? (c ? '<p class="help PR_h">One night then costs you ' + esc(peso(c.of(1) + more)) + ', not ' + esc(peso(c.of(1))) + '.</p>' : '') + btn('primary', all, small.length === 1 ? 'Use the new figure' : 'Use both new figures') : '') + '</div>';
    }
    function which(m) { // the months themselves; when a late payment makes them unclear, the months that were looked at
      var l = (m.months || []).map(H.mon), t = l.length > 1 ? l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1] : l[0], w = m.k === 'internet' ? 'internet' : m.label;
      if (!t) return 'I looked at ' + span() + '.'; return m.k === 'utilities' ? t + (l.length > 1 ? ' are' : ' is') + ' missing ' + (Number(m.n) === 1 ? 'a power or water bill.' : 'power or water bills.') : t + (l.length > 1 ? ' have' : ' has') + ' no ' + w + ' bill.';
    }
    function gaps(l) {
      var bill = l.filter(function (m) { return m.k !== 'prices' && m.k !== 'site'; }), two = function (a, z) { return '<div class="PR_two">' + a + z + '</div>'; }, link = function (h, t) { return '<a class="btn btn-secondary btn-block" href="' + h + '">' + t + '</a>'; };
      return '<div class="PR_qg"><h3 class="PR_qh">' + (bill.length === l.length ? 'Missing bill' + (l.length > 1 ? 's' : '') : 'Still missing') + '</h3><div>' + l.map(function (m) {
        if (m.k === 'prices') return q(m.k, 'Supplies', esc(pl(m.n, 'price') + ' missing'), '<p class="help PR_h">Until they have a price, a stay looks cheaper than it is.</p>' + two(link('#stock', 'Open the stock list'), btn('ghost', { none: [m.k] }, 'Not now')));
        if (m.k === 'site') return q(m.k, 'Airbnb price on the site', esc('Seen ' + H.dy(m.seen)), '<p class="help PR_h">The site compares itself with this price. Look at Airbnb and type today\u2019s.</p>' + two('<button class="btn btn-secondary btn-block" type="button" data-pr="alert" data-v="rates|air">Check it</button>', btn('ghost', { none: [m.k] }, 'Not now')));
        return q(m.k, m.label || 'A bill', esc(pl(m.n, m.k === 'utilities' ? 'bill' : 'month') + ' missing'), '<p class="help PR_h">' + esc(which(m)) + ' Until it is in, your monthly costs look too low.</p>' + two(link(m.open ? '#bills' : '#expenses/add', m.open ? 'Open Bills' : 'Add the bill'), btn('ghost', { none: [m.k] }, 'No bill')));
      }).join('') + '</div></div>';
    }
    function row() {
      var r = S().rev, n = todo(); if (!r) return ''; if (n) return H.R('rev', 'Monthly review', day(r.on), n + ' to do', (r.figures.length ? figs(r.figures) : '') + (r.missing.length ? gaps(r.missing) : ''), { c: 'todo' });
      return H.R('rev', 'Monthly review', 'Next on ' + day(r.next), r.state === 'done' ? 'Done' : 'Nothing moved', '<p class="help PR_h">' + (r.state === 'done' ? 'All answered for this month.' : 'Your figures still match your records.') + '</p>', { c: 'ok' });
    }

    // ---- every figure and its source, closed, last in Your numbers. o: { cost, small } the monthly costs, once they are read
    function list(o) {
      var s = S(), r = s.rev, c = rec(), n = 0, x, g = function (t, l) { l = l.filter(Boolean); n += l.length; return l.length ? '<div class="PR_qg"><h3 class="PR_qh">' + t + '</h3><div>' + l.join('') + '</div></div>' : ''; }; if (!r || !c) return ''; x = r.src || {};
      var pw = x.power, st = x.site, set = s.desk && s.desk.settings, dt = function (d) { return d ? 'Settings changed ' + H.dy(d) : 'As they started'; }, h =
        g('Updates by itself', [c.fee === null ? '' : li('Airbnb fee', 'From the last 5 stays', b(Math.round(c.fee * 1000) / 10 + '%')), c.night === null ? '' : li('Power, a night', 'From the meter, last 90 days', b(peso(c.night))), pw && Number(pw.php) > 0 ? li('Power price, a kWh', 'From your last power bill, ' + day(pw.on), b('\u20b1' + Number(pw.php).toFixed(2))) : '',
          o ? li('Monthly costs', o.small, b(peso(o.cost))) : '', s.rec.rate === null ? '' : li('Nights sold', 'Every stay up to last night', b(Math.round(s.rec.rate * 100) + '%')), s.rec.airbnb.week ? li('What Airbnb guests paid', 'Your latest one-night stays', b(peso(s.rec.airbnb.week))) : '', x.report ? li('Airbnb monthly report', 'Comes in each month', b(H.mon(x.report))) : '']) +
        g('Checked in the monthly review', [li('Supplies, a stay', c.typed ? 'The figure you set' : 'From the stock list', b(peso(c.supplies))), li('Cleaning and transport', c.own ? 'From the monthly review' : 'The pay rate' + (x.clean_on ? ', since ' + day(x.clean_on) : ''), b(peso(c.clean + c.transport))), st && Number(st.night) > 0 ? li('Airbnb price on the site', st.seen ? 'Seen ' + H.dy(st.seen) : 'You typed it', b(peso(st.night))) : '']) +
        g('You set these', set ? [li('Lowest and highest price', dt(x.limits_on), b(peso(set.lo) + ' to ' + peso(set.hi))), li('Guest tiers', dt(x.limits_on), b([set.tiers.regular, set.tiers.vip].filter(function (t) { return t.on; }).map(function (t) { return t.pct + '%'; }).join(' and ') || 'Off')), li('Longer stays, fees, holidays', 'Change them in this tab', b('Set'))] : []);
      return H.R('src', 'Every figure and its source', pl(n, 'figure'), '', h);
    }
    function costNote() { var c = rec(); return S().rev && c && c.own ? '<p class="help PR_h">Cleaning and transport come from the monthly review, not from the pay rate.</p><button class="btn btn-ghost btn-block" type="button" data-pr="rvrate"' + (S().busy ? ' disabled' : '') + '>Use the pay rate again</button>' : ''; }

    // ---- answers
    function words(a, r) {
      var k = Object.keys(a)[0], ks = k === 'none' ? a.none : Object.keys(a[k] || {}), c = rec(), next = r.state === 'done' ? ' Next review on ' + day(r.next) + '.' : '';
      if (k === 'undo') return 'It is back as it was.'; if (k === 'use') return (ks.length > 1 ? 'Both new figures are in use.' : (ks[0] === 'sup' ? 'Supplies now count ' : 'Cleaning and transport now count ') + peso(a.use[ks[0]]) + '.') + (c ? ' One night costs you ' + peso(c.of(1)) + '.' : '') + next;
      return (k === 'keep' ? 'Kept. It comes back only if it moves again.' : ks[0] === 'prices' || ks[0] === 'site' ? 'Left for this month.' : 'Noted, no bill.') + next;
    }
    function answer(a) {
      var s = S(); if (s.busy) return; s.busy = 1; s.msg = ''; s.undo = null; H.draw();
      return H.rpc('pricing_review_save_v1', { p_answer: a, p_property_id: s.o.propertyId }).then(function (r) {
        if (S() !== s) return; var d = r.data || {}, ok = !r.error && d.ok; if (d.review) s.rev = d.review; if (ok) H.figures(d.settings);
        return Promise.all([ok ? H.reload() : null, ok ? H.records() : null]).then(function () { if (S() !== s) return; s.busy = 0; s.msg = ok ? words(a, d.review) : d.outcome === 'changed' ? 'A figure moved since you opened this. The new list is here.' : d.outcome === 'already' ? 'There is nothing to take back any more.' : 'Nothing was saved. Check the connection and try again.'; s.undo = ok && !a.undo ? { rev: 1 } : null; if (s.o.onReview) s.o.onReview(s.rev); H.draw(); H.seen(); });
      });
    }
    function click(a, v) { if (a === 'rvw') { try { answer(JSON.parse(v)); } catch (e) { /* not an answer */ } return true; } if (a === 'rvrate') { H.payRate(); return true; } return false; }
    return { load: load, row: row, list: list, costNote: costNote, click: click, undo: function () { return answer({ undo: true }); }, todo: todo };
  };
})();
