/* Cascade Staff: promotions, guest tiers, the discounts that wait for a yes, and the loss warnings of the Pricing tab (global PR_OFFERS). Boards: Pricing part two (24 Dec 2026).
   Drawn inside PR_pricing.js, which owns the screen and passes itself in as H. The owner's rule: only the nights discount and the tiers he lists apply by themselves; every other
   discount waits for a yes, booking by booking, and the money is sent back by hand. The server checks every step again (guest_offer_save_v1, booking_discount_decide_v1 ...). */
(function () {
  'use strict';
  var W = typeof window !== 'undefined' ? window : {}, DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], FULL = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'], ORDER = [1, 2, 3, 4, 5, 6, 0], ALL = [0, 1, 2, 3, 4, 5, 6];
  var AUD = [['everyone', 'Everyone'], ['returning', 'Returning guests'], ['regular', 'Regular guests'], ['vip', 'VIP guests']];
  function and(l) { return l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1]; }
  function dayWords(wd, names) { var l = ORDER.filter(function (d) { return wd.indexOf(d) >= 0; }); return l.length === 7 ? '' : and(l.map(function (d) { return (names || DAY)[d]; })); }

  W.PR_OFFERS = function (H) {
    var esc = H.esc, peso = H.peso, li = H.li, b = H.b, nights = H.nights;
    function S() { return H.S(); }
    function L() { return W.PR_LIB; }
    function ctx() { var s = S(); return { card: s.card, promos: s.promos, lo: Number(H.cur('lo')), today: s.today, taken: s.taken, costs: s.desk && s.desk.costs }; }
    function offers() { var s = S(), all = s.desk && s.desk.offers || []; return { live: all.filter(function (o) { return o.last_night >= s.today; }), old: all.filter(function (o) { return o.last_night < s.today; }) }; }
    function sellAvg(wd) { var c = S().desk && S().desk.costs, t = c && c.sells; if (!Array.isArray(t) || !wd.length) return null; return wd.reduce(function (a, d) { return a + (Number(t[d]) || 0); }, 0) / wd.length; }

    // ---- warnings
    function math(kind, w, more, btns, each) { // the red and the amber box: the sum behind them, in four lines at most
      var c = S().desk.costs, row = function (t, v, cls) { return '<div' + (cls ? ' class="t"' : '') + '><span>' + esc(t) + '</span><span class="num">' + esc(peso(v)) + '</span></div>'; }, lose = kind === 'lose';
      return '<div class="PR_al ' + (lose ? 'd' : 'w') + '" role="alert"><span class="h">' + H.icon('alert', 's20') + (lose ? 'You would lose money' : 'You would earn less than on Airbnb') + '</span><div class="m">' + row('Guest pays for ' + nights(w.n), w.total) +
        (lose ? row('Cleaning, transport, supplies', c.stay) + row('Power', c.night * w.n) + row('Lost on each ' + (w.n === 1 ? 'one' : w.n) + '-night stay', w.cost - w.total, 1) : row('Airbnb would leave you about', w.bnb) + row('Less for you' + (each ? ', each night' : ''), (w.bnb - w.total) / (each ? w.n : 1), 1)) + '</div>' + (more ? '<p>' + esc(more) + '</p>' : '') + (btns || '') + '</div>';
    }
    function sellWords(wd) { var a = sellAvg(wd), n = a === null ? 0 : Math.round(a * 10); return n >= 7 ? (dayWords(wd, FULL) || 'Your nights') + ' already sell ' + (n >= 10 ? 'nearly every time' : n + ' times out of 10') : ''; }
    function alerts() { // the short list for the strip on the calendar and the closed rows
      var out = [], s = S(), c = s.desk && s.desk.costs, one = function (v) { return L().worth(Number(v), 1, c); }, lo = one(H.cur('lo')), base = one(s.card.base);
      if (lo && lo.kind === 'lose') out.push({ k: 'lim', tab: 'advisor', bad: 1, t: 'Your lowest price is under what a stay costs you' });
      if (base && base.kind === 'lose') out.push({ k: 'rate', tab: 'rates', bad: 1, t: 'The standard rate is under what a stay costs you' });
      if (H.cur('disc')) offers().live.filter(function (o) { return o.active; }).forEach(function (o) { var r = L().offerCheck(o, ctx()).bad; if (!r) return; if (r.w.kind === 'lose') out.push({ k: 'pro', tab: 'rates', bad: 1, t: o.name + ' loses money' }); else if ((sellAvg(o.weekdays) || 0) >= 0.7) out.push({ k: 'pro', tab: 'rates', t: o.name + ' earns less than Airbnb' }); });
      return out.sort(function (x, y) { return (y.bad || 0) - (x.bad || 0); });
    }

    // ---- the closed rows of Rates and offers
    function what(o) { return o.kind === 'pct' ? Number(o.amount) + '% off' : o.kind === 'php' ? peso(o.amount) + ' off' : o.stay_nights - o.pay_nights + ' free'; }
    function when(o) { return o.first_night > S().today ? H.dr(o.first_night, o.last_night) : 'to ' + H.dy(o.last_night); }
    function line(o) { var d = dayWords(o.weekdays), a = o.audience === 'everyone' ? (d ? '' : 'Everyone') : AUD.filter(function (x) { return x[0] === o.audience; })[0][1]; return [a, d, when(o)].filter(Boolean).join(', '); }
    function promoRow(o) { return '<div class="PR_li PR_rule"><button class="sw" type="button" role="switch" data-pr="ofsw" data-v="' + esc(o.id) + '" aria-checked="' + !!o.active + '" aria-label="' + esc(o.name) + '"' + (S().busy ? ' disabled' : '') + '><i></i></button><button type="button" class="PR_go" data-pr="ofopen" data-v="' + esc(o.id) + '"><span class="PR_lt">' + esc(o.name) + '<small>' + esc(line(o)) + '</small></span></button>' + b(what(o)) + '</div>'; }
    function promoHtml() {
      var x = offers(), on = x.live.filter(function (o) { return o.active; }), al = alerts().filter(function (a) { return a.k === 'pro'; });
      return H.R('pro', 'Promotions', al.length ? al[0].t : on.length ? and(on.slice(0, 2).map(function (o) { return o.name; })) + (on.length > 2 ? ', ' + (on.length - 2) + ' more' : '') : 'None on', on.length ? on.length + ' on' : '', (x.live.length ? '<div>' + x.live.map(promoRow).join('') + '</div>' : '') + (x.old.length ? H.fold('ofold', 'Over or ended (' + x.old.length + ')', x.old.slice(0, 30).map(function (o) { return li(o.name, H.dr(o.first_night, o.last_night), b(what(o))); }).join('')) : '') +
        '<p class="help PR_h">You confirm each one, booking by booking.</p><button class="btn btn-primary btn-block" type="button" data-pr="ofnew">Add a promotion</button>', { w: al.length ? (al[0].bad ? 'd' : 'w') : '' });
    }
    function tierWords() { var by = H.cur('tauto'), w = function (k, n) { return Number(H.cur(k + 'on')) ? n + ' ' + H.cur(k) + '% ' + (by.indexOf(k === 'reg' ? 'regular' : 'vip') >= 0 ? 'by itself' : 'you confirm') : ''; }; return [w('reg', 'Regular'), w('vip', 'VIP')].filter(Boolean).join(', ') || 'No tier gets a discount'; }
    function tierFoot() { // what the two tiers take off two ordinary nights, from the figures being typed
      var s = S(), ns = L().quote({ base: s.card.base, tiers: s.card.tiers }, [], L().add(s.today, 40), L().add(s.today, 42)).nights, one = function (k, n) { var p = Math.min(L().num(H.ev(k)), L().num(H.ev('tmax'))); return Number(H.ev(k + 'on')) && p > 0 ? n + ' ' + peso(L().tierOff(p, ns, Number(H.cur('lo'))).off) + ' off' : ''; }, l = [one('reg', 'Regular'), one('vip', 'VIP')].filter(Boolean);
      return l.length ? '2 nights: ' + l.join(', ') + '.' : 'No tier gets a discount.';
    }
    function tierHtml() {
      var tw = S().o.tierWhen || function () { return ''; }, cap = function (t) { return t.charAt(0).toUpperCase() + t.slice(1); }, by = String(H.ev('tauto')), row = function (k, n, t) { return '<div class="PR_li PR_rule"><button class="sw" type="button" role="switch" data-pr="flip" data-v="' + k + 'on" aria-checked="' + !!Number(H.ev(k + 'on')) + '" aria-label="' + n + ' discount"><i></i></button><label class="PR_lt" for="PR_e' + k + '">' + n + '<small>' + esc((tw(t) ? tw(t) + '. ' : '') + (by.indexOf(t) >= 0 ? 'Applies by itself' : 'You confirm each one')) + '</small></label>' + H.inp('PR_e' + k, H.ev(k), '', { pct: 1, max: 4, cls: 'PR_sm' }) + '</div>'; };
      return H.R('tier', 'Guest tiers', tierWords(), '', '<div>' + li('Returning', cap(tw('returning') || 'from the 2nd stay') + '. Standard price and nights discount', b('None')) + row('reg', 'Regular', 'regular') + row('vip', 'VIP', 'vip') + '<div class="PR_li"><label class="PR_lt" for="PR_etmax">The most a tier can get</label>' + H.inp('PR_etmax', H.ev('tmax'), '', { pct: 1, max: 4, cls: 'PR_sm' }) + '</div></div>' +
        H.field('Applies by itself for', 'PR_etauto', '<select class="sel" id="PR_etauto">' + [['vip', 'VIP only'], ['regular,vip', 'Regular and VIP'], ['', 'Nobody, I confirm all']].map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === by ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select>') + '<p class="help PR_h" id="PR_tfoot">' + esc(tierFoot()) + '</p>');
    }

    // ---- to confirm, to send back
    function lists() { var d = S().desk && S().desk.discounts || {}; return { wait: d.waiting || [], send: d.to_send || [], coming: d.coming || [], done: d.answered || [] }; }
    function dates(d) { return H.dr(d.checkin, d.checkout); }
    function ask(d) { var w = L().askWords(d, S().desk.costs), dis = S().busy ? ' disabled' : ''; return '<div class="PR_ask"><div><b>' + esc(w.title) + '</b><p class="help PR_h' + (w.lose ? ' PR_dz' : '') + '">' + esc(w.sub) + '</p></div><div class="PR_two"><button class="btn btn-secondary" type="button" data-pr="dask" data-v="refund|' + esc(d.id) + '"' + dis + '>' + esc(w.yes) + '</button><button class="btn btn-secondary" type="button" data-pr="dask" data-v="offer|' + esc(d.id) + '"' + dis + '>Offer it myself</button></div><button class="btn btn-ghost btn-block" type="button" data-pr="dask" data-v="no|' + esc(d.id) + '"' + dis + '>Not this time</button></div>'; }
    function confHtml() {
      var x = lists(), s = S(), n = x.wait.length, h = x.wait.map(function (d) { var on = s.askId === d.id; return '<div class="PR_li"><span class="PR_lt">' + esc(d.guest || 'A guest') + '<small>' + esc(d.label + '. ' + dates(d)) + '</small></span>' + b(peso(d.amount)) + '<button type="button" class="LC_link" data-pr="dopen" data-v="' + esc(d.id) + '" aria-expanded="' + on + '" aria-label="' + (on ? 'Close ' : 'Open ') + esc(d.guest || 'this guest') + '">' + (on ? 'Close' : 'Open') + '</button></div>' + (on ? ask(d) : ''); }).join('');
      var back = x.done.filter(function (d) { return d.status !== 'sent'; }).concat(x.coming.filter(function (d) { return !d.by_itself; })), word = { offer: 'You offer it yourself', declined: 'Not given', sent: 'Sent back', due: 'Yes. Sent back once confirmed' };
      return H.R('conf', 'To confirm', n ? 'No guest gets it before your yes' : x.send.length ? H.plural(x.send.length, 'amount') + ' to send back' : 'Nothing waits for you', n || '', (n ? '<div>' + h + '</div>' : '<p class="sub PR_h">Nothing waits for your yes.</p>') +
        (x.send.length ? '<div><h3 class="PR_t">To send back</h3>' + x.send.map(function (d) { var sure = s.sentId === d.id; return '<div class="PR_li"><span class="PR_lt">' + esc(d.guest || 'A guest') + '<small>' + esc(d.label + '. Send it with the deposit after ' + H.dd(d.checkout)) + '</small></span>' + b(peso(d.amount)) + '<button type="button" class="LC_link" data-pr="dsent" data-v="' + esc(d.id) + '"' + (s.busy ? ' disabled' : '') + '>' + (sure ? 'Tap again' : 'Mark sent') + '</button></div>'; }).join('') + '</div>' : '') +
        (x.done.length || back.length ? H.fold('dold', 'Answered (' + (x.done.length + x.coming.filter(function (d) { return !d.by_itself; }).length) + ')', back.concat(x.done.filter(function (d) { return d.status === 'sent'; })).slice(0, 30).map(function (d) { return '<div class="PR_li"><span class="PR_lt">' + esc(d.guest || 'A guest') + '<small>' + esc(d.label + '. ' + (word[d.status] || '')) + '</small></span>' + b(peso(d.amount)) + (d.status === 'sent' ? '' : '<button type="button" class="LC_link" data-pr="dask" data-v="reopen|' + esc(d.id) + '"' + (s.busy ? ' disabled' : '') + ' aria-label="Take back the answer for ' + esc(d.guest || 'this guest') + '">Undo</button>') + '</div>'; }).join('')) : '') + '<p class="help PR_h">The app keeps the list. You send the money yourself.</p>', { c: n ? 'todo' : '' });
    }
    function group() {
      if (!S().desk) return ''; var on = !!Number(H.cur('disc'));
      return H.G('Offers', '<div class="PR_kn"><span class="PR_Rt">Discounts on<small><span>Off: only the nights discount stays</span></small></span><button class="sw" type="button" role="switch" data-pr="disc" aria-checked="' + on + '" aria-label="Discounts on"' + (S().busy ? ' disabled' : '') + '><i></i></button></div>' + confHtml() + promoHtml() + tierHtml());
    }

    // ---- the promotion form
    function start(o) {
      var s = S(), t = s.today; s.msg = ''; s.undo = null; s.sure = 0;
      s.form = o ? { id: o.id, name: o.name, kind: o.kind, amt: o.amount == null ? '' : String(Number(o.amount)), stay: String(o.stay_nights || 7), pay: String(o.pay_nights || 6), when: 'dates', a: o.first_night, b: o.last_night, days: '90', aud: o.audience, wd: o.weekdays.slice(), min: String(o.min_nights), tell: o.tell_guests, open: o.weekdays.length < 7 || o.audience !== 'everyone' || o.min_nights > 1 }
        : { id: '', name: '', kind: 'pct', amt: '', stay: '7', pay: '6', when: 'dates', a: t, b: L().add(t, 60), days: '30', aud: 'everyone', wd: ALL.slice(), min: '1', tell: true, open: false };
      show();
    }
    function show() { var s = S(); if (s.o.setTitle) s.o.setTitle(s.form ? (s.form.id ? 'Change a promotion' : 'New promotion') : 'Pricing'); H.draw(); try { W.scrollTo(0, 0); } catch (e) { /* no layout in the tests */ } }
    function close() { S().form = null; show(); }
    function read() { // the form as the server wants it, or the first thing that is wrong
      var f = S().form, t = S().today, n = L().num, o = { name: f.name.trim(), kind: f.kind, amount: f.kind === 'free' ? null : n(f.amt), stay_nights: f.kind === 'free' ? n(f.stay) : null, pay_nights: f.kind === 'free' ? n(f.pay) : null, first_night: f.when === 'days' ? t : f.a, last_night: f.when === 'days' ? (n(f.days) >= 1 && n(f.days) <= 730 ? L().add(t, Math.floor(n(f.days)) - 1) : '') : f.b, weekdays: f.wd.slice().sort(), audience: f.aud, min_nights: n(f.min), tell_guests: !!f.tell }, e = '', whole = function (v, lo, hi) { return v >= lo && v <= hi && v % 1 === 0; };
      if (f.kind === 'pct' && !(o.amount > 0 && o.amount <= 90)) e = 'Type a discount between 1 and 90%.'; else if (f.kind === 'php' && !(o.amount > 0 && o.amount < 100000)) e = 'Type how many pesos come off each night.';
      else if (f.kind === 'free' && !(whole(o.stay_nights, 2, 27) && whole(o.pay_nights, 1, 26) && o.pay_nights < o.stay_nights)) e = 'They pay for fewer nights than they stay, up to 27.';
      else if (f.when === 'days' && !o.last_night) e = 'Type for how many days.'; else if (!L().isDate(o.first_night) || !L().isDate(o.last_night) || o.last_night < o.first_night) e = 'The last night comes after the first.'; else if (o.last_night < t) e = 'Those dates are over.';
      else if (!o.weekdays.length) e = 'Pick at least one night of the week.'; else if (!whole(o.min_nights, 1, 27)) e = 'The shortest stay is 1 to 27 nights.';
      var ne = o.name.length < 3 || o.name.length > 60 ? 'Give it a name guests can read, 3 letters or more.' : ''; return { o: o, e: e, ne: ne };
    }
    function spanWords(x) { var d = L().wday(x.a); return x.n === 1 ? DAY[d] : x.n === 2 ? DAY[d] + ' and ' + DAY[(d + 1) % 7] : x.n < 7 ? DAY[d] + ' to ' + DAY[(d + x.n - 1) % 7] : nights(x.n) + ' from ' + H.dd(x.a); }
    function bits() { // the parts of the form that follow the typing
      var f = S().form, r = read(), c = ctx(), k = r.e ? null : L().offerCheck(r.o, c), h, word = 'Start this promotion', cls = 'btn-primary', act = 'ofsave';
      var end = f.when === 'days' && r.o.last_night ? 'Ends by itself on ' + H.dy(r.o.last_night) + ' ' + (r.o.last_night.slice(0, 4) === S().today.slice(0, 4) ? r.o.last_night.slice(0, 4) : '') : '';
      if (!k) h = '<p class="help PR_h">' + esc(f.amt === '' && f.kind !== 'free' && !f.tried ? 'Type the discount to see what they pay.' : r.e) + '</p>';
      else if (!k.ex.length) h = '<p class="help PR_h">No night in these dates can take it. Nights with your own price never get a discount.</p>';
      else {
        h = '<div>' + k.ex.map(function (x) { return li(spanWords(x), 'Pays first: ' + peso(x.was), b(peso(x.now))); }).join('') + '</div>';
        var bad = k.bad, less = bad && bad.w.kind === 'less', wd = r.o.weekdays, sw = less ? sellWords(wd) : '';
        if (bad && !(less && f.kind === 'free')) {
          var sf = L().safer(r.o, c), t = S().desk.costs.sells, quiet = Array.isArray(t) && sw ? ORDER.slice().filter(function (d) { return wd.indexOf(d) < 0; }).sort(function (x, y) { return t[x] - t[y]; }).slice(0, 2).filter(function (d) { return Number(t[d]) <= 0.6; }) : [];
          h += math(bad.w.kind, bad.w, less ? (sw ? sw + ', so this mostly gives money away.' : 'It pays only on nights that would stay empty.') : '', (sf ? '<button class="btn btn-secondary btn-block" type="button" data-pr="ofuse" data-v="' + sf.amount + '">Use ' + (f.kind === 'pct' ? sf.amount + '% off' : peso(sf.amount) + ' off') + ', ' + esc(peso(sf.ex.now)) + '</button>' : '') + (quiet.length === 2 ? '<button class="btn btn-secondary btn-block" type="button" data-pr="ofmove" data-v="' + quiet.join(',') + '">Move it to ' + esc(dayWords(quiet)) + '</button>' : ''), less);
          word = less ? 'Start at ' + (f.kind === 'pct' ? r.o.amount + '% off' : peso(r.o.amount) + ' off') : S().sure ? 'Tap again to start at a loss' : word; if (!less) cls = S().sure ? 'btn-danger' : cls;
        } else if (k.held) {
          var q = k.held; h += '<div class="PR_al w" role="status"><span class="h">' + H.icon('alert', 's20') + 'Held at your lowest price</span><p>' + esc(nights(q.n) + ' would come to ' + peso(q.raw) + ', or ' + peso(q.raw / q.n) + ' a night. Your lowest is ' + peso(c.lo) + ', so the guest pays ' + peso(q.now) + '.' + (bad ? ' That is ' + peso(bad.w.bnb - bad.now) + ' less than Airbnb would leave you, so it pays when those nights would stay empty.' : '')) + '</p></div>';
        } else if (bad) h += '<div class="PR_al w" role="status"><span class="h">' + H.icon('alert', 's20') + 'You would earn less than on Airbnb</span><p>' + esc(peso(bad.w.bnb - bad.now) + ' less for ' + nights(bad.n) + '. It pays when those nights would stay empty.') + '</p></div>';
        else h += c.costs && Number(c.costs.stay) > 0 ? '<div class="PR_done"><span>Every stay still covers its costs.</span></div>' : '<p class="help PR_h">Your costs are not on record yet, so this can\u2019t be checked for a loss.</p>';
      }
      if (f.id && /^Start (this|at)/.test(word)) word = 'Save the changes';
      return { h: h, end: end, r: r, lose: !!(k && k.bad && k.bad.w.kind === 'lose'), btn: '<button class="btn ' + cls + ' btn-block" type="button" data-pr="' + act + '"' + (S().busy ? ' disabled' : '') + '>' + esc(S().busy ? 'Saving' : word) + '</button>' };
    }
    function formHtml() {
      var f = S().form, x = bits(), num = function (id, v, o) { return H.inp(id, v, '', Object.assign({ cls: 'PR_big', max: 6 }, o)); }, date = function (id, v) { return '<span class="input"><input id="' + id + '" type="date" min="' + S().today + '" value="' + esc(v) + '"></span>'; }, dw = dayWords(f.wd);
      var give = f.kind === 'free' ? '<div class="PR_two">' + H.field('They stay', 'PF_stay', num('PF_stay', f.stay, { max: 2 })) + H.field('They pay for', 'PF_pay', num('PF_pay', f.pay, { max: 2 })) + '</div><p class="help PR_h">The cheapest night is the free one.</p>' : H.field(f.kind === 'pct' ? 'Discount' : 'Off each night', 'PF_amt', num('PF_amt', f.amt, f.kind === 'pct' ? { pct: 1, ph: '10', max: 4 } : { peso: 1, ph: '200' }));
      var wh = f.when === 'days' ? H.field('Days, starting today', 'PF_days', num('PF_days', f.days, { max: 3 })) + '<p class="help PR_h" id="PF_end">' + esc(x.end) + '</p>' : '<div class="PR_two">' + H.field('First night', 'PF_a', date('PF_a', f.a)) + H.field('Last night', 'PF_b', date('PF_b', f.b)) + '</div>';
      var who = '<details class="PR_R PR_who" data-fold="pf"' + (f.open ? ' open' : '') + '><summary><span class="PR_Rt">Who and which nights<small><span id="PF_who">' + esc(whoWords()) + '</span></small></span></summary><div class="PR_Rb">' + H.field('For', 'PF_aud', '<select class="sel" id="PF_aud">' + AUD.map(function (a) { return '<option value="' + a[0] + '"' + (a[0] === f.aud ? ' selected' : '') + '>' + a[1] + '</option>'; }).join('') + '</select>') +
        '<div class="field"><span class="PR_fl" id="PF_wl">Nights it counts</span><div class="PR_wd" role="group" aria-labelledby="PF_wl">' + ORDER.map(function (d) { return '<button type="button" data-pr="ofday" data-v="' + d + '" aria-pressed="' + (f.wd.indexOf(d) >= 0) + '">' + DAY[d] + '</button>'; }).join('') + '</div></div>' + (f.kind === 'free' ? '' : H.field('Shortest stay, in nights', 'PF_min', num('PF_min', f.min, { max: 2 }))) + '</div></details>';
      return '<section class="card glass PR_box">' + H.field('Name guests see', 'PF_name', H.inp('PF_name', f.name, '', { text: 1, max: 60, ph: 'Quiet nights saver', cls: 'PR_w' })) + '<div id="PF_ne">' + H.warn(f.tried ? x.r.ne : '') + '</div><div class="field"><span class="PR_fl">What they get</span>' + H.seg('What they get', 'ofkind', [['pct', '% off'], ['php', '\u20b1 off'], ['free', 'Free night']], f.kind) + '</div>' + give + '<div class="field"><span class="PR_fl">When</span>' + H.seg('When', 'ofwhen', [['dates', 'Set dates'], ['days', 'For a number of days']], f.when) + '</div>' + wh + who + '</section>' +
        '<section class="card glass PR_box"><div><h2 class="PR_t">What they pay if you confirm</h2><p class="help PR_h">They book at the standard price first</p></div><div id="PF_prev">' + x.h + '</div><div class="PR_li"><span class="PR_lt">Tell guests about it<small>\u201cYour host confirms it after you book\u201d</small></span><button class="sw" type="button" role="switch" data-pr="oftell" aria-checked="' + !!f.tell + '" aria-label="Tell guests about it"><i></i></button></div></section><div id="PF_go">' + x.btn + '</div>' + H.msgHtml() + '<button class="btn btn-ghost btn-block" type="button" data-pr="ofcancel"' + (S().busy ? ' disabled' : '') + '>Cancel</button>';
    }
    function whoWords() { var f = S().form, a = AUD.filter(function (x) { return x[0] === f.aud; })[0][1], n = L().num(f.min); return a + ', ' + (dayWords(f.wd) || 'every night') + (f.kind === 'free' ? '' : ', ' + (n > 1 ? n + ' nights or more' : 'any length')); }
    function soft() { var x = bits(), f = S().form; H.put('PF_prev', x.h); H.put('PF_go', x.btn); H.put('PF_end', esc(x.end)); H.put('PF_who', esc(whoWords())); H.put('PF_ne', H.warn(f.tried ? x.r.ne : '')); }

    // ---- acts
    function call(fn, args, done) { // one server call, then the screen reads itself again
      var s = S(); if (s.busy) return; s.busy = 1; s.msg = ''; s.undo = null; H.draw();
      return H.rpc(fn, args).then(function (r) {
        if (S() !== s) return; var bad = r.error || !r.data || r.data.ok === false;
        return H.reload().then(function () { if (S() !== s) return; s.busy = 0; if (bad) s.msg = r.data && L().askMoved(r.data) || (r.data && r.data.outcome === 'already' ? 'Someone already answered this one. The list is up to date now.' : r.data && r.data.outcome === 'denied' ? 'Your account can\u2019t do this one. Ask the owner.' : 'Nothing was saved. Check the connection and try again.'); else done(r.data); H.draw(); H.seen(); if (!bad && s.o.haptic) s.o.haptic('ok'); });
      });
    }
    function save() {
      var s = S(), f = s.form, x = bits(); if (x.r.e || x.r.ne) { f.tried = 1; H.draw(); return; }
      if (x.lose && !s.sure) { s.sure = 1; return soft(); }
      var o = x.r.o; o.id = f.id; s.sure = 0;
      return call('guest_offer_save_v1', { p_offer: o, p_property_id: s.o.propertyId }, function () { s.form = null; s.open['r-pro'] = true; if (s.o.setTitle) s.o.setTitle('Pricing'); s.msg = f.id ? o.name + ' is changed. Bookings already made keep what you confirmed.' : o.name + ' is on. ' + (o.tell_guests ? 'The site and Cassy tell guests within a minute.' : 'Guests are not told about it.'); });
    }
    function click(a, v) {
      var s = S(), f = s.form, o, p;
      if (a === 'ofnew') return start(null), true;
      if (a === 'ofopen') { o = (s.desk.offers || []).filter(function (x) { return x.id === v; })[0]; if (o) start(o); return true; }
      if (a === 'ofsw') { o = (s.desk.offers || []).filter(function (x) { return x.id === v; })[0]; if (o) call('guest_offer_switch_v1', { p_id: v, p_on: !o.active }, function () { s.msg = o.name + (o.active ? ' is off. Bookings already made keep what you confirmed.' : ' is on.'); }); return true; }
      if (a === 'dopen') { s.askId = s.askId === v ? '' : v; H.draw(); return true; }
      if (a === 'dask') { p = v.split('|'); o = lists(); o = o.wait.concat(o.coming, o.done).filter(function (x) { return x.id === p[1]; })[0]; if (o) call('booking_discount_decide_v1', { p_id: p[1], p_answer: p[0], p_seen: Number(o.amount) }, function () { s.askId = ''; s.msg = L().askDone(o, p[0]).replace(' in Pricing', ''); if (p[0] !== 'reopen' && !(p[0] === 'refund' && o.confirmed)) s.undo = { ask: o.id }; }); return true; }
      if (a === 'dsent') { if (s.sentId !== v) { s.sentId = v; H.draw(); return true; } o = lists().send.filter(function (x) { return x.id === v; })[0]; s.sentId = ''; if (o) call('booking_discount_sent_v1', { p_id: v }, function () { s.msg = 'Noted. ' + peso(o.amount) + ' went back to ' + (o.guest || 'the guest') + '.'; }); return true; }
      if (!f || !/^of/.test(a)) return false; s.sure = a === 'ofsave' ? s.sure : 0;
      if (a === 'ofcancel') close(); else if (a === 'ofsave') save(); else if (a === 'ofkind') { f.kind = v; f.amt = ''; H.draw(); } else if (a === 'ofwhen') { f.when = v; H.draw(); } else if (a === 'oftell') { f.tell = !f.tell; H.draw(); }
      else if (a === 'ofday') { p = Number(v); f.wd = f.wd.indexOf(p) >= 0 ? f.wd.filter(function (x) { return x !== p; }) : f.wd.concat(p); f.open = true; H.draw(); } else if (a === 'ofuse') { f.amt = String(v); H.draw(); } else if (a === 'ofmove') { f.wd = v.split(',').map(Number); f.open = true; H.draw(); }
      return true;
    }
    function input(id, v) {
      var f = S().form, k = { PF_name: 'name', PF_amt: 'amt', PF_stay: 'stay', PF_pay: 'pay', PF_days: 'days', PF_a: 'a', PF_b: 'b', PF_aud: 'aud', PF_min: 'min' }[id]; if (!f || !k) return false; f[k] = v; S().sure = 0; soft(); return true;
    }
    return { group: group, alerts: alerts, math: math, sellWords: sellWords, form: formHtml, click: click, input: input, dayWords: dayWords, tierFoot: tierFoot, waiting: function () { return lists().wait; } };
  };
  W.PR_OFFERS.dayWords = dayWords;
})();
