/* Cascade Staff - KPIs tab (s110, D-358). Mounted by the shell as window.K_Kpi.mount(el, { client, demo, role, propertyId, navigate, toast }).
   Utility and Inventory for every role; Admin (rates, costs, meter checks) for owner, admin and finance. Data: kpi_tab_v1 (docs/s110/contracts.md).
   Money rule: the `admin` key is read ONLY for owner, admin and finance and drawn only on the Admin segment. A cleaner or supplies payload that carries it is ignored.
   Plain ES5, no build step. Pure helpers are exported on K_Kpi.lib so tests/s110-kpi-inventory.test.mjs can run them in Node. */
(function (root) {
  'use strict';
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var ADMIN = ['owner', 'admin', 'finance'];

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function gi(name, size) { return root.ICON ? root.ICON(name, size) : ''; }
  function num(v) { if (v === null || v === undefined || v === '') return null; var n = Number(v); return isFinite(n) ? n : null; }
  function fmt(n, d) { var k = Math.pow(10, d == null ? 1 : d), v = Math.round(Number(n) * k) / k; return String(v); }
  function group(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function peso(n) { var v = Math.round(Number(n)); return '₱' + group(v); }
  function pesoRate(n) { return '₱' + Number(n).toFixed(2); }
  function isAdminRole(role) { return ADMIN.indexOf(role) >= 0; }
  function canSetRate(role) { return role === 'owner' || role === 'admin'; }

  function monthParts(month) { var m = /^(\d{4})-(\d{2})/.exec(String(month || '')); return m ? { y: +m[1], m: +m[2] } : null; }
  function monthLabel(month) { var p = monthParts(month); return p && p.m >= 1 && p.m <= 12 ? MONTHS[p.m - 1] + ' ' + p.y : ''; }
  function daysIn(month) { var p = monthParts(month); return p ? new Date(Date.UTC(p.y, p.m, 0)).getUTCDate() : 30; }
  function dateLabel(iso) { return dayMonth(iso); } // 3.11.0: "24 Dec" everywhere
  function plural(n, one, many) { return n + ' ' + (Math.abs(n) === 1 ? one : many || one + 's'); }

  // Used per turnover against the usual: the bar is scaled to the largest figure on the list; over = more than 110% of usual.
  function usageRows(rows) {
    var list = (rows || []).map(function (r) { return { name: String((r && r.name) || ''), used: num(r && r.used_per_turnover), usual: num(r && r.usual) }; }).filter(function (r) { return r.name && r.used != null; });
    var scale = Math.max.apply(null, list.map(function (r) { return Math.max(r.used, r.usual || 0); }).concat([0]));
    return list.map(function (r) { r.pct = scale > 0 ? Math.max(4, Math.round(r.used / scale * 100)) : 4; r.over = r.usual != null && r.usual > 0 && r.used > r.usual * 1.1; r.overPct = r.usual > 0 ? Math.round((r.used / r.usual - 1) * 100) : 0; return r; });
  }
  function monthShort(m) { var p = monthParts(m); return p && p.m >= 1 && p.m <= 12 ? MONTHS[p.m - 1].slice(0, 3) + ' ' + p.y : ''; }
  function dayMonth(iso) { var p = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return p ? +p[3] + ' ' + MONTHS[+p[2] - 1].slice(0, 3) : ''; }
  function prevMonth(month) { var p = monthParts(month); if (!p) return ''; var y = p.m === 1 ? p.y - 1 : p.y, m = p.m === 1 ? 12 : p.m - 1; return y + '-' + (m < 10 ? '0' : '') + m; }

  /* s113, the chart standard (docs/s113/contract.md B, C, F): plain inline SVG line charts. The plot is a 0..100 viewBox drawn with preserveAspectRatio="none";
     every label, dot and value is HTML placed by percent outside the scaled SVG, so text never stretches. The s111 bars hung from the top because their class
     .K_bar is also the booking calendar's bar (calendar/K_bookcal.css: align-self: start; min-height: 2rem), loaded on every screen; the chart classes are KU_ now. */
  var PLOT = { top: 0, bottom: 100, height: 100, pad: 4 };
  // the smallest 1, 2, 2.5 or 5 x 10^n at or above v
  function niceMax(v) {
    v = Number(v); if (!(v > 0) || !isFinite(v)) return 1;
    var p = Math.pow(10, Math.floor(Math.log(v) / Math.LN10)); if (p * 10 <= v) p *= 10; if (p > v) p /= 10;
    var c = [1, 2, 2.5, 5, 10];
    for (var i = 0; i < c.length; i++) { var x = Math.round(c[i] * p * 1e9) / 1e9; if (x >= v - 1e-9) return x; }
    return 10 * p;
  }
  // ticks for a niceMax value: 4 steps for 1 and 2 x 10^n, 5 for 2.5 and 5 x 10^n, so every tick is a round number and there are 3-4 gridlines between 0 and the top
  function ticksFor(max) {
    var p = Math.pow(10, Math.floor(Math.log(max) / Math.LN10)), m = Math.round(max / p * 100) / 100, n = m === 2.5 || m === 5 ? 5 : 4, out = [];
    for (var k = 0; k <= n; k++) out.push(Math.round(k * max / n * 1e6) / 1e6);
    return out;
  }
  // linear-interpolated percentile of the numbers in vals (nulls skipped); null for none
  function percentile(vals, q) {
    var s = (vals || []).map(num).filter(function (v) { return v != null; }).sort(function (a, b) { return a - b; }); if (!s.length) return null;
    var i = (s.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i);
    return s[lo] + (s[hi] - s[lo]) * (i - lo);
  }
  function median(vals) { return percentile(vals, 0.5); }
  function yOf(v, max, min) { return PLOT.bottom - (v - (min || 0)) / (max - (min || 0)) * PLOT.height; }
  function xOf(i, n) { return n <= 1 ? 50 : PLOT.pad + i * (100 - 2 * PLOT.pad) / (n - 1); }
  function r2(v) { return Math.round(v * 100) / 100; }
  // values (null = gap) -> points on the plot. o.max fixes the top (the 12-month chart); a value above it is drawn at the top edge and marked over.
  function lineModel(vals, o) {
    o = o || {}; var list = (vals || []).map(num), have = list.filter(function (v) { return v != null; });
    var max = o.max != null ? o.max : niceMax(Math.max.apply(null, have.concat([0])));
    var pts = list.map(function (v, i) { var x = r2(xOf(i, list.length)); return v == null ? { i: i, x: x, v: null, y: null } : { i: i, x: x, v: v, y: r2(yOf(Math.min(v, max), max)), over: v > max }; });
    var segs = [], cur = []; pts.forEach(function (p) { if (p.v == null) { if (cur.length) segs.push(cur); cur = []; } else cur.push(p); }); if (cur.length) segs.push(cur);
    return { max: max, ticks: ticksFor(max), pts: pts, segs: segs, n: have.length };
  }
  // the use per day between readings: y from 0 to nice(largest); the shaded usual range is the middle half (25th-75th percentile); labels on the latest and the highest point
  function dayModel(vals) {
    var m = lineModel(vals), live = m.pts.filter(function (p) { return p.v != null; });
    if (!live.length) return m;
    var p25 = percentile(vals, 0.25), p75 = percentile(vals, 0.75), last = live[live.length - 1], hi = live.reduce(function (a, b) { return b.v > a.v ? b : a; }, live[0]);
    m.band = { lo: p25, hi: p75, y0: r2(yOf(p25, m.max)), y1: r2(yOf(p75, m.max)) }; m.latest = last.i; m.highest = hi.i;
    return m;
  }
  // the average per stay, 12 months: top = nice(max(85th percentile x 1.4, the latest value)) so one outlier month does not flatten the rest; typical = the median
  function monthModel(vals, latestIdx) {
    var have = (vals || []).map(num).filter(function (v) { return v != null; }); if (!have.length) return lineModel(vals);
    var latest = latestIdx != null && num(vals[latestIdx]) != null ? num(vals[latestIdx]) : have[have.length - 1];
    var m = lineModel(vals, { max: niceMax(Math.max(percentile(have, 0.85) * 1.4, latest)) }), typ = median(have);
    m.typical = { v: typ, y: r2(yOf(Math.min(typ, m.max), m.max)) }; m.overs = m.pts.filter(function (p) { return p.over; }).map(function (p) { return p.i; });
    return m;
  }
  // the average daily rate: prices sit close together, so the axis runs from a round price below the lowest to one above the highest (at most 4 steps), never from 0.
  // A period with no sold night has no price: null, a gap in the line.
  function rateModel(vals, avg) {
    var have = (vals || []).map(num).filter(function (v) { return v != null; }); if (!have.length) return lineModel(vals);
    var all = have.concat(avg != null ? [avg] : []), lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), step = 25, k = 1;
    while (Math.ceil((hi + step * 0.2) / step) - Math.floor((lo - step * 0.2) / step) > 4) { step = [25, 50, 100, 200, 250, 500][k] || step * 2; k++; }
    var min = Math.max(0, Math.floor((lo - step * 0.2) / step) * step), max = Math.ceil((hi + step * 0.2) / step) * step, m = lineModel(vals, { max: max }), at = function (v) { return r2(yOf(v, max, min)); };
    m.min = min; m.ticks = []; for (var t = min; t <= max; t += step) m.ticks.push(t);
    m.pts.forEach(function (p) { if (p.v != null) p.y = at(p.v); });
    if (avg != null) m.typical = { v: avg, y: at(avg) };
    var live = m.pts.filter(function (p) { return p.v != null; }); m.lowest = live.reduce(function (a, b) { return b.v < a.v ? b : a; }).i; m.highest = live.reduce(function (a, b) { return b.v > a.v ? b : a; }).i;
    return m;
  }
  // x labels: at most 4 (first, last, two between), each index once
  function xPick(n) { if (n <= 0) return []; var out = [0, Math.round((n - 1) / 3), Math.round(2 * (n - 1) / 3), n - 1]; return out.filter(function (x, i) { return out.indexOf(x) === i; }); }
  function pathOf(seg) { return seg.map(function (p) { return p.x + ',' + p.y; }).join(' '); }
  function areaOf(seg) { return 'M' + seg[0].x + ',' + PLOT.bottom + ' L' + pathOf(seg).replace(/ /g, ' L') + ' L' + seg[seg.length - 1].x + ',' + PLOT.bottom + ' Z'; }
  var VE = ' vector-effect="non-scaling-stroke"';
  // o: { id, title, tabs, unit, dec, model, aria(p) -> words per point, values: [index] labelled, x: [{ i, text, em }], em: index, key, summary, caption, foot }
  function lineChart(o) {
    var m = o.model, d = o.dec, h = '<div class="card glass K_chart KU_chart" id="' + esc(o.id) + '"><div class="K_chart-h"><b>' + esc(o.title) + '</b></div>' + (o.tabs || '');
    if (!m.n) return h + '<p class="K_sub">' + esc(o.empty || 'No readings yet.') + '</p>' + (o.foot || '') + '</div>';
    var svg = '<svg class="KU_svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">' +
      m.ticks.map(function (t) { var y = r2(yOf(t, m.max, m.min)); return '<line class="' + (t === 0 ? 'KU_base' : 'KU_grid') + '" x1="0" x2="100" y1="' + y + '" y2="' + y + '"' + VE + '></line>'; }).join('') +
      (m.band ? '<rect class="KU_band"' + VE + ' x="0" width="100" y="' + m.band.y1 + '" height="' + r2(Math.max(0.6, m.band.y0 - m.band.y1)) + '"></rect>' : '') +
      (m.typical ? '<line class="KU_typ" x1="0" x2="100" y1="' + m.typical.y + '" y2="' + m.typical.y + '"' + VE + '></line>' : '') +
      m.segs.filter(function (s) { return s.length > 1; }).map(function (s) { return (o.area === false ? '' : '<path class="KU_area" d="' + areaOf(s) + '"></path>') + '<polyline class="KU_line" points="' + pathOf(s) + '"' + VE + '></polyline>'; }).join('') + '</svg>';
    var dots = m.pts.filter(function (p) { return p.v != null; }).map(function (p) {
      return '<span class="KU_pt' + (p.i === o.em ? ' KU_pt-em' : '') + (p.over ? ' KU_pt-over' : '') + '" style="left:' + p.x + '%;top:' + p.y + '%" role="img" aria-label="' + esc(o.aria(p)) + '"></span>';
    }).join('');
    var lab = (o.values || []).filter(function (i, k, a) { return a.indexOf(i) === k && m.pts[i] && m.pts[i].v != null; }).map(function (i) {
      var p = m.pts[i], other = (o.values || []).filter(function (j) { return j !== i && m.pts[j] && m.pts[j].v != null; })[0], q = other != null ? m.pts[other] : null;
      var below = !p.over && i === o.em && q && Math.abs(q.x - p.x) < 16 && Math.abs(q.y - p.y) < 14 && p.y < 80 || i === m.lowest && i !== o.em; // the latest steps under its dot when the highest one sits close beside it
      return '<span class="KU_val' + (i === o.em ? ' KU_val-em' : '') + (below ? ' KU_val-below' : '') + (p.x > 80 ? ' KU_val-r' : p.x < 20 ? ' KU_val-l' : '') + '" style="left:' + p.x + '%;top:' + p.y + '%" aria-hidden="true">' + esc((p.over ? '↑ ' : '') + (o.val ? o.val(p.v) : fmt(p.v, d))) + '</span>';
    }).join('');
    h += (o.key ? '<p class="KU_key" aria-hidden="true">' + o.key + '</p>' : '') +
      '<div class="KU_fig" role="group" aria-label="' + esc(o.summary) + '"><div class="KU_yax" aria-hidden="true">' + m.ticks.map(function (t) { return '<span style="top:' + r2(yOf(t, m.max, m.min)) + '%">' + esc(o.val ? group(t) : fmt(t, d)) + '</span>'; }).join('') + '</div>' +
      '<div class="KU_plot">' + svg + dots + lab + '</div></div>' +
      '<div class="KU_xax" aria-hidden="true">' + o.x.map(function (x) { var p = m.pts[x.i]; return '<span class="KU_x' + (p.x < 15 ? ' KU_x0' : p.x > 85 ? ' KU_xn' : '') + (x.em ? ' KU_xem' : '') + '" style="left:' + p.x + '%">' + esc(x.text) + '</span>'; }).join('') + '</div>' +
      (S && S.opts && S.opts.r6 ? '' : '<p class="K_cap">' + esc(o.caption) + '</p>') + (o.foot || '') + '</div>'; // 3.10.0 (board R6MKpis): the chart note leaves
    return h;
  }
  // a tiny trend line for a tile: no axis, the latest point dotted
  function spark(vals, label) {
    var m = lineModel(vals); if (m.n < 2) return '';
    var live = m.pts.filter(function (p) { return p.v != null; }), last = live[live.length - 1];
    return '<span class="KU_spark" role="img" aria-label="' + esc(label) + '"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">' +
      m.segs.filter(function (s) { return s.length > 1; }).map(function (s) { return '<polyline class="KU_line" points="' + pathOf(s) + '"' + VE + '></polyline>'; }).join('') + '</svg><i style="left:' + last.x + '%;top:' + last.y + '%"></i></span>';
  }
  // the change chip: plain words first, the colour only repeats them (lower use reads ok, higher reads warn); within 5% is "about the same"
  function change(now, prev) {
    var a = num(now), b = num(prev); if (a == null || b == null || b <= 0) return null;
    var pct = Math.round((a / b - 1) * 100);
    return Math.abs(pct) < 5 ? { dir: 'same', pct: 0 } : { dir: pct < 0 ? 'down' : 'up', pct: Math.abs(pct) };
  }
  function chip(c, monthName) {
    if (!c) return '';
    return '<span class="KU_chip KU_chip-' + c.dir + '">' + esc(c.dir === 'same' ? 'same as ' + monthName : c.dir + ' ' + c.pct + '% vs ' + monthName) + '</span>';
  }
  // the ring gauge: an SVG circle of circumference 100, so the dash is the percent
  function ring(pct) {
    var p = Math.max(0, Math.min(100, Math.round(pct)));
    return '<span class="KU_ring" aria-hidden="true"><svg viewBox="0 0 36 36" focusable="false"><circle class="KU_ring-t" cx="18" cy="18" r="15.9155"></circle>' + (p ? '<circle class="KU_ring-f" cx="18" cy="18" r="15.9155" stroke-dasharray="' + p + ' 100" transform="rotate(-90 18 18)"></circle>' : '') + '</svg><b>' + p + '%</b></span>';
  }
  // 3.11.0 (board KpiAfter): the app's one switch style (LC_seg in styles.css)
  function segTabs(act, label, on, list) {
    return '<div class="LC_seg" role="tablist" aria-label="' + esc(label) + '">' + list.map(function (s) { return '<button type="button" role="tab" data-kact="' + act + '" data-' + (act === 'seg' ? 'seg' : 'kunit') + '="' + s[0] + '" data-kf="' + act + '-' + s[0] + '" aria-selected="' + (on === s[0]) + '">' + s[1] + '</button>'; }).join('') + '</div>';
  }
  function daysTone(d) { return d != null && d <= 5 ? 'bad' : d != null && d <= 10 ? 'warn' : 'ok'; }
  function rateCost(kwh, rate) { var k = num(kwh), r = num(rate); return k != null && r != null ? k * r : null; }

  /* s127: utility bills, rate history, usage by month and by guest. Every key is optional: an older server sends none and the screen stays as it was. */
  var UP = 'up', DOWN = 'down', TIERS = ['returning', 'regular', 'vip'];
  function isoDay(v) { return /^\d{4}-\d{2}-\d{2}/.test(String(v || '')) ? String(v).slice(0, 10) : ''; }
  function obj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : null; }
  function billE(e) {
    e = obj(e); if (!e) return null;
    return { from: isoDay(e.cycle_from), to: isoDay(e.cycle_to), days: num(e.days), cycleDays: num(e.days_in_cycle), kwh: num(e.kwh), rate: num(e.rate), fixed: num(e.fixed_php), soFar: num(e.so_far_php), fKwh: num(e.forecast_kwh), fPhp: num(e.forecast_php), perKwh: num(e.per_day_kwh), perPhp: num(e.per_day_php), last: e.last_reading_at ? String(e.last_reading_at) : '' };
  }
  function billW(w) {
    w = obj(w); if (!w) return null;
    return { from: isoDay(w.cycle_from), to: isoDay(w.cycle_to), days: num(w.days), m3: num(w.m3), soFar: num(w.so_far_php), fM3: num(w.forecast_m3), fPhp: num(w.forecast_php), perM3: num(w.per_day_m3), min: num(w.min_php), minM3: num(w.min_m3), next: num(w.next_php), nextUpto: num(w.next_upto) };
  }
  // a face box is only kept when all four numbers are real; the screen then asks CS.faceFrame, exactly as the Today card does
  function faceBox(b) { b = obj(b); return b && ['x', 'y', 'w', 'h'].every(function (k) { return typeof b[k] === 'number' && isFinite(b[k]); }) ? { x: b.x, y: b.y, w: b.w, h: b.h, src: b.src ? String(b.src) : '' } : null; }
  function stayRows(rows) {
    return (Array.isArray(rows) ? rows : []).filter(obj).map(function (s) {
      return { from: isoDay(s.from), to: isoDay(s.to), nights: num(s.nights), kwh: num(s.kwh), m3: num(s.m3), cost: num(s.cost_php), name: s.guest_name ? String(s.guest_name).trim() : '', tier: TIERS.indexOf(s.tier) >= 0 ? s.tier : '', path: s.id_photo_path ? String(s.id_photo_path) : '', box: faceBox(s.id_face_box) };
    }).filter(function (s) { return s.to; }).slice(0, 5);
  }
  function s127Admin(out, a) {
    var b = obj(a.bills); out.bills = b ? { e: billE(b.electric), w: billW(b.water) } : null;
    var yr = num(a.rate_year_avg); out.yearAvg = yr != null && yr > 0 ? yr : null;
    out.rateHistory = (Array.isArray(a.rate_history) ? a.rate_history : []).filter(function (r) { return obj(r) && /^\d{4}-\d{2}/.test(String(r.month || '')) && num(r.php_per_kwh) != null; }).map(function (r) { return { month: String(r.month).slice(0, 7), php: num(r.php_per_kwh), pct: num(r.change_pct) }; }).slice(0, 6);
    var w = obj(a.water_rate); out.waterRate = w && num(w.min_php) != null ? { min: num(w.min_php), minM3: num(w.min_m3), next: num(w.next_php), nextUpto: num(w.next_upto), url: /^https:\/\//.test(String(w.source_url || '')) ? String(w.source_url) : '' } : null;
    out.stays = stayRows(a.stays);
  }
  function usageMonths(rows) {
    return (Array.isArray(rows) ? rows : []).filter(function (r) { return obj(r) && /^\d{4}-\d{2}/.test(String(r.month || '')); }).map(function (r) {
      // per guest night (Addendum 1): absent on an older server, so `pn` says whether this row carries the keys at all
      return { month: String(r.month).slice(0, 7), kwh: num(r.kwh), m3: num(r.m3), kwhPct: num(r.kwh_change_pct), m3Pct: num(r.m3_change_pct), forecast: r.forecast === true, kwhSoFar: num(r.kwh_so_far), m3So: num(r.m3_so_far),
        pn: r.kwh_per_night !== undefined || r.m3_per_night !== undefined, nights: num(r.guest_nights), kwhNight: num(r.kwh_per_night), m3Night: num(r.m3_per_night), kwhNightPct: num(r.kwh_night_change_pct), m3NightPct: num(r.m3_night_change_pct) };
    }).slice(-6);
  }
  // the change in words (3.11.0: no arrows): up is warn, down is ok, no value is a dash, a change that rounds to zero is a plain 0%
  function arrowOf(pct, dec) {
    var p = num(pct); if (p == null) return null;
    var n = fmt(Math.abs(p), dec == null ? 0 : dec), z = +n === 0;
    return { cls: z ? '' : p > 0 ? 'K_warn' : 'K_ok', ico: z ? '' : p > 0 ? UP : DOWN, n: n };
  }
  function arrowText(pct, dec) { var a = arrowOf(pct, dec); return a ? (a.ico ? a.ico + ' ' : '') + a.n + '%' : '–'; }
  function manilaDay(iso) { var t = Date.parse(iso); return isFinite(t) ? new Date(t + 8 * 3600000).toISOString().slice(0, 10) : ''; }
  function checkedWhen(iso) {
    var d = manilaDay(iso); if (!d) return '';
    var t = manilaToday(); return d === t ? 'today' : d === new Date(Date.parse(t) - 86400000).toISOString().slice(0, 10) ? 'yesterday' : 'on ' + dayMonth(d);
  }
  function monthName(m) { var p = monthParts(m); return p && p.m >= 1 && p.m <= 12 ? MONTHS[p.m - 1] : ''; }
  // the stays that fall in this bill's cycle (a stay counts from the day it ended)
  function inCycle(stays, from) { return from ? stays.filter(function (s) { return s.to >= from; }) : []; }
  // kWh and m3 with thousands separators (fmt rounds like the rest of the file; the sign and decimals are kept)
  function fmtU(n, d) { var p = fmt(n, d).split('.'); return group(p[0]) + (p[1] ? '.' + p[1] : ''); }
  // the small per-night number under a month: fixed decimals (0.40, not 0.4); a dash when there is none
  function nightTxt(v, d) { if (v == null) return '–'; var p = (Math.round(v * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d).split('.'); return group(p[0]) + '.' + p[1]; }
  // one stay use divided by its nights, for the bars: null when the nights or the figure is missing
  function perNight(v, nights) { return v != null && nights != null && nights > 0 ? v / nights : null; }

  // One kpi_tab_v1 payload to what the screen draws. `admin` survives only for owner, admin and finance; anything else is dropped here, before any drawing.
  function normalize(raw, role) {
    if (!raw || typeof raw !== 'object' || raw.ok === false) return null;
    var u = raw.utility || {}, inv = raw.inventory || {}, lr = u.last_reading && typeof u.last_reading === 'object' ? u.last_reading : null;
    var out = {
      month: String(raw.month || ''),
      // s111 rev 2: use per DAY between readings (a reading covers every day since the previous one, not only the guest nights); nights booked come from the calendar (= Admin occupancy)
      utility: { kwh: num(u.kwh_month), perDay: num(u.kwh_per_day), m3: num(u.m3_month), m3PerDay: num(u.m3_per_day), booked: num(u.nights_booked), monthNights: num(u.nights_in_month),
        last: lr ? { at: lr.recorded_at || null, delta: num(lr.delta_kwh), days: num(lr.days), perDay: num(lr.kwh_per_day), m3: num(lr.delta_m3), m3PerDay: num(lr.m3_per_day), flag: lr.flag ? String(lr.flag) : '' } : null,
        perMonth: (Array.isArray(u.per_month) ? u.per_month : []).filter(function (r) { return r && monthParts(r.month); }).map(function (r) { return { month: String(r.month).slice(0, 7), stays: num(r.stays) || 0, kwh: num(r.kwh_per_stay), m3: num(r.m3_per_stay), kwhDay: num(r.kwh_per_day), m3Day: num(r.m3_per_day) }; }).slice(-12),
        perStay: (Array.isArray(u.per_stay) ? u.per_stay : []).filter(function (s) { return s && typeof s === 'object'; }).map(function (s) { return { date: String(s.to || s.checkout_date || s.recorded_at || '').slice(0, 10), from: s.from ? String(s.from).slice(0, 10) : '', days: num(s.days), kwh: num(s.kwh_per_day), m3: num(s.m3_per_day) }; }).slice(-8),
        brownouts: { count: num(u.brownouts && u.brownouts.count) || 0, hours: num(u.brownouts && u.brownouts.hours) || 0 },
        water: { count: num(u.water_cuts && u.water_cuts.count) || 0, hours: num(u.water_cuts && u.water_cuts.hours) || 0 },
        internet: u.internet_cuts && typeof u.internet_cuts === 'object' ? { count: num(u.internet_cuts.count) || 0, hours: num(u.internet_cuts.hours) || 0 } : null }, // null: an older server, so no row
      inventory: { low: num(inv.low_now), restocks: num(inv.restocks_month), turnovers: num(inv.turnovers_month), usage: usageRows(inv.per_turnover),
        runsOut: (inv.runs_out || []).map(function (r) { return { name: String((r && r.name) || ''), days: num(r && r.days_left) }; }).filter(function (r) { return r.name && r.days != null; }).slice(0, 3) },
      admin: null
    };
    out.utility.usageMonths = usageMonths(u.usage_months); // s127: no money in this key, so every role may read it
    if (isAdminRole(role) && raw.admin && typeof raw.admin === 'object') {
      var a = raw.admin, rt = a.rate && typeof a.rate === 'object' ? a.rate : null;
      out.admin = { rate: rt && num(rt.php_per_kwh) != null ? { php: num(rt.php_per_kwh), from: rt.effective_from || '', source: rt.source || '', url: /^https:\/\//.test(String(rt.source_url || '')) ? String(rt.source_url) : '', checked: rt.checked_at ? String(rt.checked_at) : '' } : null,
        lastCost: num(a.last_reading_cost), monthCost: num(a.month_kwh_cost), supplies: num(a.supplies_month), perTurnover: num(a.supply_cost_per_turnover), cleaning: num(a.cleaning_pay_month) };
      // Amendment 1: the month at a glance. A key that is absent draws nothing; a key that is present but empty draws "Not yet". Kept only here, inside the admin role check.
      var has = function (k) { return Object.prototype.hasOwnProperty.call(a, k); };
      if (has('net_month')) out.admin.net = { net: num(a.net_month), revenue: has('revenue_month') ? num(a.revenue_month) : null, costs: has('costs_month') ? num(a.costs_month) : null };
      if (has('occupancy')) out.admin.occupancy = { pct: num(a.occupancy), sold: num(a.sold_nights), sellable: num(a.sellable_nights) };
      if (has('adr')) out.admin.adr = num(a.adr);
      if (has('direct_share')) out.admin.direct = num(a.direct_share);
      // s134: where the month's cost figures come from, what is waiting for review and what cleaning fees are still unpaid. Absent keys draw nothing.
      out.admin.kpiSource = a.kpi_source === 'legacy' ? 'legacy' : a.kpi_source === 'ledger' ? 'ledger' : '';
      out.admin.ledgerFrom = /^\d{4}-(0[1-9]|1[0-2])/.test(String(a.kpi_ledger_from || '')) ? String(a.kpi_ledger_from).slice(0, 7) : ''; // 'YYYY-MM': the month the expense log took over the cost figures
      out.admin.costsPending = a.costs_pending_month && typeof a.costs_pending_month === 'object' ? { count: num(a.costs_pending_month.count) || 0, total: num(a.costs_pending_month.total) || 0 } : null;
      out.admin.cleaningOpen = num(a.cleaning_pay_open);
      s127Admin(out.admin, a);
      if (a.target && typeof a.target === 'object') { var tg = a.target; out.admin.target = { net: num(tg.net_target) || 0, costs: num(tg.costs_basis), need: num(tg.revenue_needed), adr: num(tg.adr), monthNights: num(tg.nights_in_month), onBooks: num(tg.nights_on_books), occ: num(tg.needed_occupancy), needAdr: num(tg.needed_adr), at: tg.set_at || '' }; }
    }
    return out;
  }
  function stateMsg(kind) {
    return { forbidden: 'This page is not open to your account. ' + ((typeof window !== 'undefined' && window.CS && window.CS.N_ask) ? window.CS.N_ask() : 'Ask the owner.') + '', offline: 'No connection. Check your signal and try again.', error: 'The figures could not be loaded. Try again in a moment.', missing: 'Key figures are not available in this version yet.' }[kind] || 'The figures could not be loaded.';
  }
  function errKind(e) { var c = e && (e.code || ''), m = String((e && e.message) || ''); if (c === '42501' || /denied|forbidden|not authorized/i.test(m)) return 'forbidden'; if (c === 'PGRST202' || c === '42883' || /could not find the function/i.test(m)) return 'missing'; if (/fetch|network|offline/i.test(m)) return 'offline'; return 'error'; }

  // Meter checks (admin_report_blocks_v1): the same rows the admin dashboard card shows.
  function normBlocks(rows) {
    if (!Array.isArray(rows)) return [];
    return rows.filter(function (r) { return r && r.reading_id; }).map(function (r) {
      return { id: String(r.reading_id), cleaner: r.cleaner_name ? String(r.cleaner_name) : '', checkout: r.checkout_date ? String(r.checkout_date) : '', at: r.recorded_at || '',
        typedE: num(r.typed_electric), typedW: num(r.typed_water), prevE: num(r.prev_electric), prevW: num(r.prev_water), photoE: num(r.photo_electric), photoW: num(r.photo_water),
        pathE: r.photo_path_electric ? String(r.photo_path_electric) : '', pathW: r.photo_path_water ? String(r.photo_path_water) : '',
        reason: r.reason ? String(r.reason) : '', asked: r.resend_requested_at || '' };
    });
  }
  function correctionProblem(row, e, w) {
    var en = num(String(e == null ? '' : e).trim()), wn = num(String(w == null ? '' : w).trim());
    if (en == null || wn == null) return 'Enter both the electric and the water number.';
    if (row.prevE != null && en < row.prevE) return 'The electric number cannot be below the last reading.';
    if (row.prevW != null && wn < row.prevW) return 'The water number cannot be below the last reading.';
    return null;
  }
  function blockCall(id, action, e, w, note) { return { fn: 'admin_resolve_report_block_v1', args: { p_reading_id: id, p_action: action, p_electric: e == null ? null : num(e), p_water: w == null ? null : num(w), p_note: String(note || '').trim() || null } }; }
  function resendCall(id, note) { return { fn: 'admin_request_meter_resend_v1', args: { p_reading_id: id, p_note: String(note || '').trim() || null } }; }
  function rateCall(php, from, note) { return { fn: 'utility_rate_set_v1', args: { p_php_per_kwh: num(php), p_effective_from: from, p_note: String(note || '').trim() || null } }; }
  function rateProblem(php, from) {
    var n = num(String(php == null ? '' : php).trim().replace(',', '.'));
    if (n == null || n <= 0 || n >= 100) return 'Enter the rate in pesos per kWh, for example 11.25.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(from || ''))) return 'Choose the date the rate starts.';
    return null;
  }

  /* ---------------------------------------------------------------- the screen */
  var S = null; // the live mount
  var memory = { seg: 'utility', avg: 'kwh', day: 'kwh', cost: 'kwh', adr: 'month' }; // the segment survives a re-mount in the same visit

  function manilaToday() { return new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10); }
  function r6() { return !!(S && S.opts && S.opts.r6); }
  function mount(el, opts) {
    unmount();
    opts = opts || {};
    S = { el: el, opts: opts, role: opts.role, client: opts.client || null, pid: opts.propertyId, data: null, state: 'loading', seg: memory.seg, blocks: null, blocksOk: false, vals: {}, rate: null, busy: '', msg: {}, photos: {}, listeners: [], adr: {}, dead: false };
    if (S.seg === 'admin' && !isAdminRole(S.role)) S.seg = 'utility';
    var on = function (t, fn) { el.addEventListener(t, fn); S.listeners.push([t, fn]); };
    on('click', onClick); on('input', onInput); on('submit', onSubmit);
    draw(); load();
    return S;
  }
  function unmount() { if (!S) return; S.listeners.forEach(function (l) { try { S.el.removeEventListener(l[0], l[1]); } catch (e) { /* gone already */ } }); S.dead = true; S = null; }
  function reset() { memory.seg = 'utility'; memory.avg = 'kwh'; memory.day = 'kwh'; memory.cost = 'kwh'; memory.adr = 'month'; }

  function load() {
    var me = S; if (!me || !me.client) { if (me) { me.state = 'missing'; draw(); } return; }
    me.state = me.data ? 'ready' : 'loading';
    Promise.resolve().then(function () { return me.client.rpc('kpi_tab_v1', { p_property_id: me.pid, p_month: null }); }).then(function (r) {
      if (S !== me) return;
      if (r && r.error) { me.state = errKind(r.error); draw(); return; }
      var d = normalize(r && r.data, me.role);
      if (!d) { me.state = r && r.data && r.data.error === 'forbidden' ? 'forbidden' : 'error'; draw(); return; }
      me.data = d; me.state = 'ready'; draw();
      if (isAdminRole(me.role)) { loadBlocks(); loadRates(); }
    }, function (e) { if (S === me) { me.state = errKind(e); draw(); } });
  }
  function loadBlocks() {
    var me = S; if (!me || !me.client) return;
    Promise.resolve().then(function () { return me.client.rpc('admin_report_blocks_v1', { p_property_id: me.pid }); }).then(function (r) {
      if (S !== me) return;
      if (!r || r.error) { me.blocksOk = false; me.blocks = null; draw(); return; } // finance, or an older server: the card stays away
      me.blocks = normBlocks(r.data); me.blocksOk = true; draw(); signBlocks();
    }, function () { if (S === me) { me.blocksOk = false; draw(); } });
  }
  // Photos: private bucket cleaning-photos, signed for 15 minutes, exactly like the admin dashboard card. A photo that will not sign leaves a plain note; the card still works.
  function signBlocks() {
    var me = S; if (!me || !me.blocks || !me.client || !me.client.storage) return;
    var paths = []; me.blocks.forEach(function (b) { [b.pathE, b.pathW].forEach(function (p) { if (p && !me.photos[p] && paths.indexOf(p) < 0) paths.push(p); }); });
    if (!paths.length) return;
    Promise.resolve().then(function () { return me.client.storage.from('cleaning-photos').createSignedUrls(paths, 900); }).then(function (r) {
      if (S !== me) return;
      ((r && r.data) || []).forEach(function (s) { if (s && s.path && s.signedUrl && /^(https:|data:image\/)/.test(s.signedUrl)) me.photos[s.path] = s.signedUrl; });
      draw();
    }, function () { /* photos are a help, not a gate */ });
  }

  /* The average daily rate by month or week. Every figure is the server's own `adr` (room revenue / nights sold, before Airbnb's fee, cleaning fee out), the one behind the
     Per night tile, so the two cannot disagree. Months: one get_hospitality_series_v1 call; weeks (Monday to Sunday): get_hospitality_metrics_v1 a week, two at a time. */
  function isoAdd(iso, n) { return new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10); }
  function weekStarts(today, n) { var mon = isoAdd(today, -((new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7)), out = []; for (var i = n - 1; i >= 0; i--) out.push(isoAdd(mon, -7 * i)); return out; }
  function rateRow(from, sold, adr) { sold = num(sold); adr = num(adr); return { from: from, nights: sold, adr: sold > 0 && adr > 0 ? adr : null }; }
  function monthRates(d) { return (d && Array.isArray(d.months) ? d.months : []).filter(function (m) { return m && monthParts(m.month) && num(m.capacity_nights) !== 0; }).map(function (m) { return rateRow(String(m.month).slice(0, 10), m.sold_nights, m.adr); }).slice(-RATE_N); }
  function weekRate(from, d) { var m = (d && d.metrics) || {}; return m.capacity_nights && num(m.capacity_nights.value) === 0 ? null : rateRow(from, m.sold_nights && m.sold_nights.value, m.adr && m.adr.value); }
  // sold nights with no price on record are not "none sold"
  function rateWord(r) { return r.adr != null ? peso(r.adr) : r.nights === 0 ? 'None sold' : 'No price'; }
  // the average over the whole chart, each period by its nights (not an average of averages)
  function rateAvg(rows) { var n = 0, t = 0; rows.forEach(function (r) { if (r.adr != null) { n += r.nights; t += r.adr * r.nights; } }); return n ? t / n : null; }
  var RATE_N = 12;
  function loadRates() {
    var me = S, kind = memory.adr; if (!me || !me.client || !me.data || !me.data.admin || me.seg !== 'admin') return;
    var box = me.adr[kind]; if (box && box.st !== 'error') return;
    me.adr[kind] = { st: 'loading' }; draw();
    var done = function (rows) { if (S !== me) return; me.adr[kind] = rows ? { st: 'ready', rows: rows } : { st: 'error' }; drawKeep(); };
    var call = function (fn, args) { return Promise.resolve().then(function () { return me.client.rpc(fn, args); }).then(function (r) { if (!r || r.error || !r.data) throw r && r.error; return r.data; }); };
    if (kind === 'month') { call('get_hospitality_series_v1', { p_property_id: me.pid, p_months: RATE_N }).then(function (d) { done(Array.isArray(d.months) ? monthRates(d) : null); }, function () { done(null); }); return; }
    var weeks = weekStarts(manilaToday(), RATE_N), out = [], next = 0;
    var lane = function () { if (next >= weeks.length || S !== me) return null; var i = next++; return call('get_hospitality_metrics_v1', { p_property_id: me.pid, p_start: weeks[i], p_end_exclusive: isoAdd(weeks[i], 7) }).then(function (d) { if (!d.metrics) throw d; out[i] = weekRate(weeks[i], d); return lane(); }); };
    Promise.all([lane(), lane()]).then(function () { done(out.filter(Boolean)); }, function () { done(null); });
  }
  // the rates arrive a moment later: the button or the box a person is in keeps the focus (and the keyboard) through that redraw
  function drawKeep() {
    var doc = S.el.ownerDocument, a = doc && doc.activeElement, sel = a && S.el.contains(a) ? (a.id ? '[id="' + a.id + '"]' : attr(a, 'data-kf') ? '[data-kf="' + attr(a, 'data-kf') + '"]' : '') : '', at = null; try { at = sel ? a.selectionStart : null; } catch (e) { /* not a text box */ }
    draw(); var b = sel ? S.el.querySelector(sel) : null; if (!b) return;
    b.focus({ preventScroll: true }); try { if (at != null) b.setSelectionRange(at, at); } catch (e) { /* not a text box */ }
  }
  function weekLabel(from) { var to = isoAdd(from, 6); return (from.slice(0, 7) === to.slice(0, 7) ? String(+from.slice(8, 10)) : dayMonth(from)) + ' to ' + dayMonth(to); }
  function rateCard() {
    var kind = memory.adr, wk = kind === 'week', box = S.adr[kind] || { st: 'loading' }, tabs = segTabs('adr', 'Average daily rate by', kind, [['month', 'Month'], ['week', 'Week']]), title = 'Average daily rate';
    var shell = function (x) { return '<div class="card glass K_chart KU_chart" id="K_adr"><div class="K_chart-h"><b>' + title + '</b></div>' + tabs + x + '</div>'; };
    if (box.st === 'loading') return shell('<div class="skel" style="height:190px"></div>');
    if (box.st === 'error') return shell('<p class="K_sub" role="alert">The rates could not be loaded. <button class="btn btn-ghost btn-sm" type="button" data-kact="adr-retry">Try again</button></p>');
    if (!box.rows.length) return shell('<p class="K_sub">No nights sold yet.</p>');
    var rows = box.rows, n = rows.length, em = n - 1, avg = rateAvg(rows), m = rateModel(rows.map(function (r) { return r.adr; }), avg);
    var name = function (r) { return wk ? weekLabel(r.from) : MONTHS[+r.from.slice(5, 7) - 1] + (r.from.slice(0, 4) === rows[em].from.slice(0, 4) ? '' : ' ' + r.from.slice(0, 4)); }, short = function (r) { return wk ? dayMonth(r.from) : MONTHS[+r.from.slice(5, 7) - 1].slice(0, 3); };
    var words = function (r) { return r.adr != null ? peso(r.adr) + ' a night, ' + plural(r.nights, 'night') + ' sold' : r.nights === 0 ? 'no nights sold' : 'no price on record'; }, span = 'the ' + n + (wk ? '-week' : '-month') + ' average';
    var table = '<table class="K_rt"><thead><tr><th scope="col">' + (wk ? 'Week' : 'Month') + '</th><th scope="col">A night</th><th scope="col">Nights sold</th></tr></thead><tbody>' + rows.slice().reverse().map(function (r) { return '<tr><th scope="row">' + esc(name(r)) + '</th><td>' + esc(rateWord(r)) + '</td><td>' + esc(r.nights != null ? r.nights : '–') + '</td></tr>'; }).join('') + '</tbody></table>' +
      '<p class="K_sub">' + esc('Room price before Airbnb\u2019s fee, without the cleaning fee. ' + (wk ? 'This week' : 'This month') + ' counts the nights already booked.') + '</p>';
    return lineChart({ id: 'K_adr', title: title, dec: 0, val: peso, model: m, em: em, area: false, tabs: tabs, empty: 'No nights sold yet.',
      aria: function (p) { return name(rows[p.i]) + ': ' + words(rows[p.i]); }, values: [em, m.highest, m.lowest].filter(function (i, k) { return !k || i != null && rows[em].adr == null || i != null && peso(rows[i].adr) !== peso(rows[em].adr); }), x: xPick(n).map(function (i) { return { i: i, text: short(rows[i]), em: i === em }; }),
      key: avg != null ? '<i class="KU_ktyp"></i>' + esc(n + '-' + kind + ' average ' + peso(avg)) : '', summary: title + ' by ' + kind + '. ' + name(rows[em]) + ': ' + words(rows[em]) + (avg != null ? '; ' + span + ' is ' + peso(avg) : '') + '.', caption: '',
      foot: fold('adr', wk ? 'Every week' : 'Every month', '', table) });
  }
  function stat(label, value, sub, tone) {
    return '<div class="K_stat"><span class="K_lab">' + esc(label) + '</span><span class="K_val">' + esc(value) + '</span>' + (sub ? '<span class="K_sub' + (tone ? ' K_' + tone : '') + '">' + esc(sub) + '</span>' : '') + '</div>';
  }
  function lineRow(icon, tone, title, sub, big, small) {
    return '<div class="K_line"><span class="K_ic K_ic-' + tone + '" aria-hidden="true">' + gi(icon, 's16') + '</span><span class="K_mid"><b>' + esc(title) + '</b><span>' + esc(sub) + '</span></span><span class="K_end"><b>' + esc(big) + '</b><span>' + esc(small) + '</span></span></div>';
  }
  var EW = [['kwh', 'Electricity'], ['m3', 'Water']];
  function unitOf(kind) { return kind === 'm3' ? 'm\u00b3' : 'kWh'; }
  // Chart C: average use per stay in each of the last 12 months, a line with gaps for months with no reading. One outlier month is drawn at the top edge with an up
  // arrow and its true value, and named under the chart; the typical line is the median. Months on x every 3rd, the current month bold.
  function avgCard(u, month) {
    var rows = u.perMonth; if (!rows.length) return '';
    var hasW = rows.some(function (r) { return r.m3 != null || r.m3Day != null; }), kind = hasW && memory.avg === 'm3' ? 'm3' : 'kwh', unit = unitOf(kind), d = kind === 'm3' ? 2 : 1, cur = String(month).slice(0, 7);
    if (!rows.some(function (r) { return r.month === cur; })) cur = rows[rows.length - 1].month;
    var em = rows.map(function (r) { return r.month; }).indexOf(cur), now = rows[em], bits = [], n = rows.length;
    if (now.kwh != null) bits.push(fmt(now.kwh, 1) + ' kWh');
    if (now.m3 != null) bits.push(fmt(now.m3, 2) + ' m³');
    var sum = now.stays && bits.length ? 'This month: ' + bits.join(' and ') + ' per stay over ' + plural(now.stays, 'stay') + '.' : 'No stay has been read this month yet.';
    // s115: per DAY (use divided by the days between checkouts) when the server sends it; an older server falls back to per stay
    var perDay = rows.some(function (r) { return r.kwhDay != null || r.m3Day != null; }), vk = perDay ? kind + 'Day' : kind, per = perDay ? 'a day' : 'per stay', ttl = perDay ? 'Average per day' : 'Average per stay';
    var vals = rows.map(function (r) { return r[vk]; }), m = monthModel(vals, em), word = kind === 'm3' ? 'water' : 'electricity';
    if (perDay) { var nd = rows[em][vk]; sum = nd != null ? 'This month: ' + fmt(nd, d) + ' ' + unit + ' a day' + (now.stays ? ' over ' + plural(now.stays, 'stay') : '') + '.' : 'No reading this month yet.'; }
    var xs = rows.map(function (r, i) { return { i: i, text: MONTHS[monthParts(r.month).m - 1].slice(0, 3), em: i === em }; }).filter(function (x) { return (n - 1 - x.i) % 3 === 0 || x.em; });
    var odd = (m.overs || []).map(function (i) { return '<p class="K_sub KU_odd">' + gi('alert', 's16') + '<span>' + esc(fmt(vals[i], d) + ' ' + unit + ' in ' + MONTHS[monthParts(rows[i].month).m - 1] + ': unusually high, check that month’s readings.') + '</span></p>'; }).join('');
    return lineChart({ id: 'K_avg', title: ttl + ', last 12 months, ' + unit, dec: d, model: m, em: em, area: false, // gaps would cut the area into blocks
      tabs: '', // 3.4.86: one Electricity and Water switch above both charts (utilityPanel)
      aria: function (p) { var r = rows[p.i]; return monthShort(r.month) + ': ' + fmt(p.v, d) + ' ' + unit + ' ' + per + ', ' + plural(r.stays, 'stay') + (p.over ? ', unusually high' : '') + (p.i === em ? ', this month' : ''); },
      values: [em].concat(m.overs || []), x: xs,
      key: m.typical ? '<i class="KU_ktyp"></i>' + esc('typical ' + fmt(m.typical.v, d) + ' ' + unit) : '',
      summary: 'Average ' + word + ' ' + per + ', last 12 months, ' + unit + '. ' + (now[vk] != null ? 'This month ' + fmt(now[vk], d) + '. ' : '') + (m.typical ? 'Typical ' + fmt(m.typical.v, d) + '.' : ''),
      caption: perDay ? 'Each point is the use per day in that month (meter use divided by the days between checkouts). The dashed line is the typical month. A month with no readings is a gap.' : 'Each point is the average per stay in that month. The dashed line is the typical month. A month with no reading is a gap.', foot: odd + '<p class="K_sub" id="K_avg-sum">' + esc(sum) + '</p>' });
  }
  // Chart B: use per day between the last 8 counted readings, a line with a soft area; the shaded band is the usual range (middle half of the 8); no average line.
  function dayCard(u) {
    var rows = u.perStay; if (!rows.length) return '';
    var hasW = rows.some(function (r) { return r.m3 != null; }), kind = hasW && memory.day === 'm3' ? 'm3' : 'kwh', unit = unitOf(kind), d = kind === 'm3' ? 2 : 1;
    var vals = rows.map(function (r) { return r[kind]; }), m = dayModel(vals), name = function (i) { return rows[i].date ? dayMonth(rows[i].date) : 'Reading ' + (i + 1); };
    return lineChart({ id: 'K_day', title: 'Use per day, last ' + plural(rows.length, 'reading') + ', ' + unit, dec: d, model: m, em: m.latest,
      tabs: '',
      aria: function (p) { var r = rows[p.i]; return (r.from && r.date ? dayMonth(r.from) + '–' + dayMonth(r.date) : name(p.i)) + ': ' + fmt(p.v, d) + ' ' + unit + ' a day' + (r.days ? ' over ' + plural(r.days, 'day') : '') + (p.i === m.latest ? ', latest reading' : '') + (p.i === m.highest && p.i !== m.latest ? ', highest' : ''); },
      values: m.latest != null ? [m.latest, m.highest] : [], x: xPick(rows.length).map(function (i) { return { i: i, text: name(i), em: i === m.latest }; }),
      key: m.band ? '<i class="KU_kband"></i>' + esc('usual ' + fmt(m.band.lo, d) + ' to ' + fmt(m.band.hi, d) + ' ' + unit) : '',
      summary: (kind === 'm3' ? 'Water' : 'Electricity') + ' per day, last ' + plural(rows.length, 'reading') + ', ' + unit + '. ' + (m.latest != null ? 'Latest ' + fmt(vals[m.latest], d) + ' on ' + name(m.latest) + '. ' : '') + (m.band ? 'Usual range ' + fmt(m.band.lo, d) + ' to ' + fmt(m.band.hi, d) + '.' : ''),
      caption: 'Each point is the use since the previous reading, divided by the days in between. The shaded band is the usual range.' });
  }
  // A tile: small caps label, big number and unit, one line of context, the change chip, a sparkline where it fits
  function tile(id, label, big, unit, ctx, extra) {
    return '<div class="card glass KU_tile" id="' + id + '"><span class="K_lab">' + esc(label) + '</span><span class="KU_big"><b>' + esc(big) + '</b>' + (unit ? '<span>' + esc(unit) + '</span>' : '') + '</span>' +
      (ctx ? '<span class="K_sub">' + esc(ctx) + '</span>' : '') + (extra || '') + '</div>';
  }
  function cmpWord(c) { return !c ? '' : c.dir === 'same' ? 'about the same as' : c.dir === 'down' ? 'lower than' : 'higher than'; }
  function utilityPanel(d) {
    var u = d.utility, nm = u.monthNights != null ? u.monthNights : daysIn(d.month), h = '', pm = prevMonth(d.month);
    var prev = u.perMonth.filter(function (r) { return r.month === pm; })[0] || null, pName = pm ? MONTHS[monthParts(pm).m - 1].slice(0, 3) : '';
    var cE = change(u.perDay, prev && prev.kwhDay), cW = change(u.m3PerDay, prev && prev.m3Day), last8 = function (k) { return u.perStay.map(function (r) { return r[k]; }); };
    h += '<h2 class="K_h">Utility · ' + esc(monthLabel(d.month) || 'this month') + '</h2><div class="K_grid2 KU_tiles">' +
      tile('K_tE', 'Electricity', u.perDay != null ? fmt(u.perDay) : u.kwh != null ? fmt(u.kwh, 0) : 'No reading', u.perDay != null ? 'kWh a day' : u.kwh != null ? 'kWh' : '',
        u.perDay != null ? (u.kwh != null ? fmt(u.kwh, 0) + '\u00a0kWh this month' : '') : 'A day figure needs two readings', chip(cE, pName) + spark(last8('kwh'), 'Electricity per day, last readings')) +
      (u.m3 != null || u.m3PerDay != null ? tile('K_tW', 'Water', u.m3PerDay != null ? fmt(u.m3PerDay, 2) : fmt(u.m3, 1), u.m3PerDay != null ? 'm³ a day' : 'm³',
        u.m3PerDay != null ? (u.m3 != null ? fmt(u.m3, 1) + '\u00a0m³ this month' : '') : 'A day figure needs two readings', chip(cW, pName) + spark(last8('m3'), 'Water per day, last readings')) : '') +
      '<div class="card glass KU_row KU_row-ring" id="K_tN">' + (u.booked != null && nm > 0 ? ring(u.booked / nm * 100) + '<span class="KU_rowtx"><span class="K_lab">Nights booked</span><span class="KU_rowv">' + esc(u.booked + '\u00a0of\u00a0' + nm) + '</span></span>' : '<span class="KU_rowtx"><span class="K_lab">Nights booked</span><span class="KU_big"><b>Not yet</b></span></span>') + '</div>';
    if (u.last) {
      var l = u.last, n1 = l.days === 1; // one day: the "a day" figure repeats the number, so it is left out
      var rowE = l.delta != null ? fmt(l.delta) + '\u00a0kWh' + (l.perDay != null && !n1 ? ' · ' + fmt(l.perDay) + '\u00a0a\u00a0day' : '') : l.perDay != null ? fmt(l.perDay) + '\u00a0kWh a\u00a0day' : '';
      var rowW = l.m3 != null ? fmt(l.m3, 2) + '\u00a0m³' + (l.m3PerDay != null && !n1 ? ' · ' + fmt(l.m3PerDay, 2) + '\u00a0a\u00a0day' : '') : '';
      var lr = function (ico, lab, t) { return t ? '<span class="KU_lr"><i aria-hidden="true">' + ico + '</i><span class="sr">' + lab + ' </span>' + esc(t) + '</span>' : ''; };
      h += '<div class="card glass KU_row KU_row-last" id="K_last"><span class="KU_rowhd"><span class="K_lab">Last reading</span></span><span class="KU_lrl"><span class="KU_big"><b>' + esc(l.at ? dayMonth(l.at) : 'Recorded') + '</b></span>' + (l.days ? '<span class="K_sub">' + esc('over ' + plural(l.days, 'day')) + '</span>' : '') + '</span>' +
        '<span class="KU_lrr">' + lr('⚡', 'Electricity', rowE) + lr('💧', 'Water', rowW) + '</span>' + (l.flag ? '<span class="K_sub K_warn KU_lflag">' + gi('alert', 's16') + ' This reading is being checked.</span>' : '') + '</div>';
    }
    h += '</div>';
    var means = [cE ? 'Electricity is ' + cmpWord(cE) + ' last month.' : '', cW ? 'Water is ' + cmpWord(cW) + ' last month.' : ''].filter(Boolean).join(' ');
    if (means) h += '<p class="KU_means" id="K_means"><b>What this means</b> ' + esc(means) + '</p>';
    var hasW = u.perStay.some(function (r) { return r.m3 != null; }) || u.perMonth.some(function (r) { return r.m3 != null || r.m3Day != null; }), dc = dayCard(u), ac = avgCard(u, d.month);
    if (hasW && (dc || ac)) h += '<div class="KU_unit">' + segTabs('unit', 'Electricity or water, both charts', memory.day === 'm3' ? 'm3' : 'kwh', EW) + '</div>'; // 3.4.86 (layout v8): one switch changes both charts
    h += dc + ac + '<div class="card glass K_lines">' + lineRow('zap', 'warn', 'Brownouts', 'Feeder notices', String(u.brownouts.count), u.brownouts.count ? fmt(u.brownouts.hours, 0) + '\u00a0h total' : 'none') +
      lineRow('drop', 'info', 'Water interruptions', 'GSCWD notices', String(u.water.count), u.water.count ? fmt(u.water.hours, 0) + '\u00a0h total' : 'none') +
      (u.internet ? lineRow('wifioff', 'purple', 'Internet outages', 'From notices', String(u.internet.count), u.internet.count ? fmt(u.internet.hours, 0) + '\u00a0h total' : 'none') : '') + '</div>';
    return h;
  }
  function inventoryPanel(d) {
    var v = d.inventory, h = '<h2 class="K_h">Inventory · ' + esc(monthLabel(d.month) || 'this month') + '</h2><div class="K_grid3">' +
      '<div class="K_mini' + (v.low ? ' K_mini-bad' : '') + '"><b>' + esc(v.low != null ? v.low : '0') + '</b><span>Low now</span></div>' +
      '<div class="K_mini"><b>' + esc(v.restocks != null ? v.restocks : '0') + '</b><span>Restocks</span></div>' +
      '<div class="K_mini"><b>' + esc(v.turnovers != null ? v.turnovers : '0') + '</b><span>Turnovers</span></div></div>';
    if (v.usage.length) {
      var worst = v.usage.filter(function (r) { return r.over; }).sort(function (a, b) { return b.overPct - a.overPct; })[0];
      h += '<div class="card glass K_chart" id="K_usage"><div class="K_chart-h"><b>Used per turnover vs usual</b></div><div class="K_use">' + v.usage.map(function (r) {
        return '<div class="K_use-row"><span>' + esc(r.name) + '</span><span class="K_track"><span class="K_fill' + (r.over ? ' K_fill-hi' : '') + '" style="width:' + r.pct + '%"></span></span><span class="K_use-n">' + esc(fmt(r.used) + (r.usual != null ? ' / ' + fmt(r.usual) : '')) + (r6() && r.over ? ' <b class="K_over">' + esc(r.overPct + '% over') + '</b>' : '') + '</span></div>';
      }).join('') + '</div>' + (r6() ? '' : '<p class="K_sub">' + esc(worst ? 'Gold is above the usual amount. ' + worst.name + ' ran ' + worst.overPct + '% over.' : 'Everything is close to the usual amount.') + '</p>') + '</div>'; // 3.10.0 (board R6MKpisInv): the over shows on its row
    }
    if (v.runsOut.length) {
      h += '<div class="card glass K_lines" id="K_runs"><div class="K_line K_line-h"><b>Runs out first</b><span>Days left</span></div>' + v.runsOut.map(function (r) {
        return '<div class="K_line K_line-s"><span>' + esc(r.name) + '</span><b class="K_t-' + daysTone(r.days) + '">' + (daysTone(r.days) === 'bad' ? gi('alert', 's16') + '<span class="sr">Runs out soon: </span>' : '') + esc(plural(Math.round(r.days), 'day')) + '</b></div>'; // rule 14: red is never the only sign
      }).join('') + '</div>';
    }
    return h;
  }
  // s127: the face (or the first initial on the tier colour). The photo is placed by the shell's Today loader through data-facepath (a signed URL, cropped to the face box);
  // a stay with no located face never shows the ID, only the initial.
  function faceHtml(s, px) {
    var nm = s.name || 'Guest', ini = (root.Array && Array.from ? Array.from(nm)[0] : nm.charAt(0)) || 'G', cls = 'KG_face' + (s.tier ? ' KG_' + s.tier : '');
    var fr = s.path && s.box && root.CS && root.CS.faceFrame ? root.CS.faceFrame(s.box, 1, 1, 0, 1) : null;
    if (fr && !fr.fallback) return '<span class="' + cls + '" aria-hidden="true" data-facepath="' + esc(s.path) + '" data-facebox="' + esc(JSON.stringify([s.box.x, s.box.y, s.box.w, s.box.h, 'v'])) + '" data-facepx="' + px + '">' + esc(ini.toUpperCase()) + '</span>';
    return '<span class="' + cls + '" aria-hidden="true">' + esc(ini.toUpperCase()) + '</span>';
  }
  // ---- 3.11.0 (board KpiAfter): "What a month costs" is one switch, one card and rows for the rest. Words, no emoji.
  function kv(k, v, cls) { return '<div class="K_kv"><span>' + esc(k) + '</span><b' + (cls ? ' class="' + cls + '"' : '') + '>' + esc(v) + '</b></div>'; }
  function chev(turn) { return '<span class="chev' + (turn ? ' turn' : '') + '" aria-hidden="true">' + gi('chev', 's16') + '</span>'; }
  function mid(t, sub) { return '<span class="mid"><span class="t">' + esc(t) + '</span>' + (sub ? '<span class="s num">' + esc(sub) + '</span>' : '') + '</span>'; }
  // a closed row that opens in place; what is open stays open when the screen draws again (draw)
  function fold(id, t, sub, body) { return '<details class="K_fold" data-kfold="' + id + '"' + (S.open && S.open[id] ? ' open' : '') + '><summary class="rowi">' + mid(t, sub) + chev(true) + '</summary><div class="K_fbody">' + body + '</div></details>'; }
  function openRow(act, t, sub, on) { return '<button class="rowi" type="button" data-kact="' + act + (on ? '-close' : '-open') + '" data-kf="' + act + '" aria-expanded="' + !!on + '">' + mid(t, sub) + chev(true) + '</button>'; }
  function changeWord(pct, dec) { var a = arrowOf(pct, dec); return a ? (a.ico ? a.ico + ' ' + a.n + '%' : 'no change') : ''; }
  function rateFrom(r) { return r ? 'From ' + dateLabel(r.from) + (r.source === 'auto' ? ', read from the SOCOTECO II post' : r.source === 'manual' ? ', entered by hand' : '') + '.' : ''; }
  function srcLine(when, url) {
    if (!when && !url) return '';
    return '<div class="K_src">' + (when ? '<span class="K_sub">' + esc('Checked ' + when + '.') + '</span>' : '') + (url ? '<a class="LC_link" href="' + esc(url) + '" target="_blank" rel="noopener">See the source</a>' : '') + '</div>';
  }
  // The bill so far and where it will end. s128: a cost the server could not work out (no rate on file) is never "Not yet" beside a rate: the usage is the figure and one line says the cost waits for the rate.
  function billTop(lab, soFar, use, days, fPhp, fUse) {
    if (/^0 /.test(days || '')) return '<span class="K_lab">' + esc(lab) + '</span><div class="K_top"><span class="K_big">No reading yet</span></div>' + (soFar != null ? '<p class="K_sub">' + esc(peso(soFar) + ' is due even with no use.') + '</p>' : ''); // figures check: the fixed charge or the minimum is not a cost so far
    var noCost = (soFar == null && use) || (fPhp == null && fUse), end = fPhp != null ? peso(fPhp) : fUse;
    var line = [soFar != null && use ? use + (days ? ' over ' + days : '') : days ? 'over ' + days : '', fPhp != null && fUse ? 'about ' + fUse + ' by the end' : ''].filter(Boolean).join(', ');
    return '<span class="K_lab">' + esc(lab) + '</span><div class="K_top"><span class="K_big">' + esc(soFar != null ? peso(soFar) : use || 'Not yet') + '</span>' + (end ? '<span class="K_sub">' + esc('about ' + end + ' by the end') + '</span>' : '') + '</div>' +
      (line ? '<p class="K_sub">' + esc(line.charAt(0).toUpperCase() + line.slice(1)) + '</p>' : '') + (noCost ? '<p class="K_sub">Cost shows when the rate is in.</p>' : '');
  }
  function elecCard(a) {
    var rate = a.rate, b = a.bills && a.bills.e, h = a.rateHistory, cur = rate && rate.from ? String(rate.from).slice(0, 7) : '', out = '', now = rate ? pesoRate(rate.php) + ' per kWh' : 'No rate on file';
    if (b) out = billTop('This bill so far' + (b.from && b.to ? ', ' + dayMonth(b.from) + ' to ' + dayMonth(b.to) : ''), b.soFar, b.kwh != null ? fmtU(b.kwh, 0) + '\u00a0kWh' : '', b.days != null ? plural(b.days, 'day') : '', b.fPhp, b.fKwh != null ? fmtU(b.fKwh, 0) + '\u00a0kWh' : '') + '<div class="K_kvs">' + kv('Rate now', now);
    else out = '<span class="K_lab">' + esc(rate && monthLabel(rate.from) ? monthLabel(rate.from) + ' rate' : 'Latest SOCOTECO II rate') + '</span><div class="K_top"><span class="K_big">' + esc(now) + '</span></div><p class="K_sub">' + esc(rate ? rateFrom(rate) : 'Add the rate to see what a reading costs.') + '</p><div class="K_kvs">';
    if (h.length > 1 && h[0].month === cur && h[0].pct != null) out += kv('Against ' + monthName(h[1].month), changeWord(h[0].pct, 1), arrowOf(h[0].pct, 1).cls);
    if (b && b.perKwh != null) out += kv('Guests use', 'about ' + (b.perPhp != null ? peso(b.perPhp) + ' a day, ' + fmtU(b.perKwh, 1) + '\u00a0kWh' : fmtU(b.perKwh, 1) + '\u00a0kWh a day'));
    return '<div class="card glass K_note K_cost" id="K_bill">' + out + '</div>' + (rate ? srcLine(rate.checked && !canSetRate(S.role) ? checkedWhen(rate.checked) : '', rate.url) : '') + '</div>';
  }
  function waterCard(a, um) {
    var wr = a.waterRate, b = a.bills && a.bills.w, min = wr ? wr.min : b && b.min, minM3 = wr ? wr.minM3 : b && b.minM3, next = wr ? wr.next : b && b.next, upto = wr ? wr.nextUpto : b && b.nextUpto, out = '', cur = um[um.length - 1], prev = um[um.length - 2];
    if (b) out = billTop('This bill so far' + (b.from ? ', since ' + dayMonth(b.from) : ''), b.soFar, b.m3 != null ? fmtU(b.m3, 1) + '\u00a0m³' : '', b.days != null ? plural(b.days, 'day') : '', b.fPhp, b.fM3 != null ? fmtU(b.fM3, 1) + '\u00a0m³' : '');
    else out = '<span class="K_lab">Gensan Water District rate</span><div class="K_top"><span class="K_big">' + esc(min != null ? peso(min) + ' minimum' : 'No rate on file') + '</span></div>';
    var in_ = b && b.m3 != null && b.minM3 != null ? (b.m3 <= b.minM3 ? (b.fM3 != null && b.fM3 > b.minM3 ? 'Inside the minimum so far; the forecast goes past it.' : 'Still inside the minimum.') : 'Past the minimum.' + (b.next != null ? ' The next m³ costs ' + pesoRate(b.next) + '.' : '')) : '';
    if (in_) out += '<p class="K_sub">' + esc(in_) + '</p>';
    out += '<div class="K_kvs">' + (b && min != null ? kv('Rate now', peso(min) + ' minimum') : '') + (cur && prev && cur.m3Pct != null ? kv('Use against ' + monthName(prev.month), changeWord(cur.m3Pct, 0), arrowOf(cur.m3Pct, 0).cls) : '') + (b && b.perM3 != null ? kv('Guests use', 'about ' + fmtU(b.perM3, 2) + '\u00a0m³ a day') : '') + '</div>';
    if (min != null && (minM3 != null || next != null)) out += '<p class="K_sub">' + esc('Gensan Water District: ' + (minM3 != null ? 'the minimum covers the first ' + fmtU(minM3, 0) + '\u00a0m³' : '') + (next != null ? (minM3 != null ? ', then ' : '') + pesoRate(next) + ' per m³' + (upto != null ? ' up to ' + fmtU(upto, 0) + '\u00a0m³' : '') : '') + '.') + '</p>';
    return '<div class="card glass K_note K_cost" id="K_wbill">' + out + srcLine('', wr && wr.url) + '</div>';
  }
  function rateFold(a) {
    var h = a.rateHistory; if (!h.length) return '';
    var body = '<p class="K_sub">' + esc([a.bills && a.bills.e ? rateFrom(a.rate) : '', a.yearAvg != null ? 'This year\u2019s average is ' + pesoRate(a.yearAvg) + '.' : ''].filter(Boolean).join(' ')) + '</p>';
    return fold('rates', 'Rate by month', h.length > 1 ? monthName(h[h.length - 1].month).slice(0, 3) + ' to ' + monthName(h[0].month).slice(0, 3) : monthName(h[0].month), body + '<div class="K_cmp" id="K_chg" role="table" aria-label="Rate per kWh by month and change from the month before">' +
      '<span class="K_cmp-h">Month</span><span class="K_cmp-h">Rate</span><span class="K_cmp-h">Change</span>' + h.map(function (r) {
        var ar = arrowOf(r.pct, 1);
        return '<span>' + esc(monthName(r.month).slice(0, 3)) + '</span><span>' + esc(pesoRate(r.php)) + '</span><span class="' + (ar && ar.cls ? ar.cls : 'K_dim') + '">' + esc(arrowText(r.pct, 1)) + '</span>';
      }).join('') + '</div>');
  }
  function lastRow(d, a) {
    var l = d.utility.last, b = a.bills && a.bills.e, day = l && l.at ? dayMonth(manilaDay(l.at) || l.at) : b && b.last ? dayMonth(manilaDay(b.last)) : '';
    var t = l && l.delta != null ? [day, fmt(l.delta) + ' kWh' + (l.days ? ' over ' + plural(l.days, 'day') : ''), a.lastCost == null ? 'the cost needs a rate on file' : ''].filter(Boolean).join(', ') : 'No consumption report yet';
    return '<div class="rowi" id="K_lastcost" style="cursor:default">' + mid('Last reading', t) + (l && l.delta != null && a.lastCost != null ? '<b class="num K_lastamt">' + esc(peso(a.lastCost)) + '</b>' : '') + '</div>'; // 3.10.0 (board R6MKpisAdmin)
  }
  function costSection(d, a) {
    var um = d.utility.usageMonths || [], b = a.bills || {}, hasW = !!(a.waterRate || b.w || um.some(function (r) { return r.m3 != null || r.m3So != null; })), kind = hasW && memory.cost === 'm3' ? 'm3' : 'kwh', e = kind === 'kwh', set = canSetRate(S.role);
    var rows = (e ? rateFold(a) + lastRow(d, a) + (set ? openRow('rate', 'Update rate', a.rate && a.rate.checked ? 'Checked ' + checkedWhen(a.rate.checked) : '', S.rate) : '') : '') + usageFold(um, a.stays || [], kind, inCycle(a.stays || [], b.e && b.e.from));
    return '<h2 class="K_h">What a month costs</h2>' + (hasW ? segTabs('cost', 'Electricity or water', kind, EW) : '') + (e ? elecCard(a) : waterCard(a, um)) + (rows ? '<div class="card glass list K_rows">' + rows + '</div>' : '') +
      (e && set ? (S.rate ? rateForm() : S.msg.rate ? '<p class="K_sub K_ok" role="status">' + esc(S.msg.rate) + '</p>' : '') : '');
  }
  // This month so far, against the month before at the same pace.
  function usageHero(um, kind) {
    var e = kind === 'kwh', dec = e ? 0 : 1, unit = '\u00a0' + unitOf(kind), cur = um[um.length - 1], prev = um.length > 1 ? um[um.length - 2] : null, pn = prev ? monthName(prev.month) : '', ar = arrowOf(e ? cur.kwhPct : cur.m3Pct, 0), all = e ? cur.kwh : cur.m3;
    var used = cur.forecast ? (e ? cur.kwhSoFar : cur.m3So) : all, end = cur.forecast && all != null ? 'about ' + fmtU(all, dec) + unit + ' by month end' : '';
    var base = ar && pn ? (ar.ico ? (ar.ico === UP ? 'Up ' : 'Down ') + ar.n + '% against ' + pn : 'No change against ' + pn) : '', line = base ? base + (cur.forecast ? ' at this pace' : '') + (end ? ', ' + end : '') + '.' : end ? 'At this pace, ' + end + '.' : '';
    return '<div class="K_part" id="K_use"><span class="K_lab">' + esc(monthName(cur.month) + (cur.forecast ? ' so far' : '')) + '</span><b class="K_val">' + esc(used != null ? fmtU(used, dec) + unit : 'No reading yet') + '</b>' + (line ? '<p class="K_sub">' + esc(line) + '</p>' : '') + '</div>';
  }
  // Five months of use as bars: the tallest month is full height; the current month is a forecast with its used-so-far part solid; a month with no counted reading is hatched.
  function usageChart(um, kind) {
    var rows = um.slice(-5), e = kind === 'kwh', unit = e ? 'kWh' : 'm³', dec = e ? 0 : 1, so = e ? 'kwhSoFar' : 'm3So', pc = e ? 'kwhPct' : 'm3Pct', nk = e ? 'kwhNight' : 'm3Night', npc = e ? 'kwhNightPct' : 'm3NightPct', nd = e ? 1 : 2, vals = rows.map(function (r) { return r[kind]; });
    if (!vals.some(function (v) { return v != null; })) return '';
    var max = Math.max.apply(null, vals.filter(function (v) { return v != null; }).concat([0])), aria = [], missing = [], hasN = rows.some(function (r) { return r.pn; }); // an older server sends no per-night keys: the chart is then drawn as before
    var cols = rows.map(function (r) {
      var v = r[kind], na = v == null, fc = r.forecast && !na, ar = arrowOf(typeof r[npc] === 'number' ? r[npc] : r[pc], 0), mn = monthName(r.month), hh = na ? 30 : max > 0 ? Math.round(v / max * 100) : 0, sf = fc && r[so] != null && v > 0 ? Math.min(100, Math.round(r[so] / v * 100)) : 100;
      aria.push(mn + ' ' + (na ? 'not counted' : (fc ? 'forecast ' : '') + fmtU(v, dec)) + (hasN && r[nk] != null ? ', ' + nightTxt(r[nk], nd) + ' a night' + (fc ? ' so far' : '') : '')); if (na && !r.forecast) missing.push(mn);
      return '<div class="KB_col' + (r.forecast ? ' KB_now' : '') + '"><span class="KB_v">' + esc(na ? '–' : fmtU(v, dec)) + '</span><span class="KB_bar ' + (e ? 'KB_e' : 'KB_w') + (fc ? ' KB_fc' : '') + (na ? ' KB_na' : '') + '" style="--h:' + hh + (fc ? ';--sf:' + sf + '%' : '') + '"></span>' +
        '<span class="KB_m">' + esc(mn.slice(0, 3)) + '</span>' + (hasN ? '<span class="KB_n">' + esc(nightTxt(r[nk], nd)) + '</span>' : '') + '<span class="KB_c' + (ar && ar.cls ? ' ' + ar.cls : '') + '">' + (ar ? esc((ar.ico ? ar.ico + ' ' : '') + ar.n + '%') : '–') + '</span></div>';
    }).join('');
    var fcRow = rows.filter(function (r) { return r.forecast; })[0];
    var fcNote = fcRow ? ' ' + monthName(fcRow.month) + ' is a forecast; the solid part is used so far.' : '', miss = missing.length ? ' ' + missing.join(' and ') + (missing.length > 1 ? ' have' : ' has') + ' no counted meter reading.' : '';
    var cap = !e ? (hasN ? 'Small number: m³ per guest night, with its change.' : '') : (hasN ? 'Small number: kWh per guest night. Under it, its change from the month before, so a busy month does not look like waste.' : 'Under each month, its change from the month before.') + fcNote + miss;
    return '<div class="K_part" id="' + (e ? 'K_ume' : 'K_umw') + '"><span class="K_lab">' + (e ? 'Electricity' : 'Water') + ' by month, ' + unit + '</span><div class="KB_cols" role="img" aria-label="' + esc((e ? 'Electricity used each month in kWh' : 'Water used each month in cubic metres') + (hasN ? ', and per guest night: ' : ': ') + aria.join(hasN ? '; ' : ', ')) + '">' + cols + '</div>' + (cap ? '<p class="K_sub">' + esc(cap) + '</p>' : '') + '</div>';
  }
  function guestsCard(stays, kind, on) {
    if (!stays.length) return '';
    var e = kind === 'kwh', n = stays.map(function (s) { return perNight(e ? s.kwh : s.m3, s.nights); }), mx = Math.max.apply(null, n.filter(function (v) { return v != null; }).concat([0]));
    return '<div class="K_part" id="K_ugs"><span class="K_lab">Use by guest, last ' + esc(stays.length === 1 ? 'stay' : stays.length + ' stays') + '</span>' +
      (e && on.length ? '<div class="KG_stack" role="group" aria-label="Guests on this bill">' + on.slice(0, 4).map(function (s) { return faceHtml(s, 32); }).join('') + '<span class="K_sub">' + esc((on.length > 4 ? '+ more stays' : plural(on.length, 'stay')) + ' on this bill') /* shortcut: the server sends at most 5 stays, so an exact +N would lie in a busy cycle; show the number when it sends a stay count */ + '</span></div>' : '') +
      '<div class="KG_list">' + stays.map(function (s, i) {
        var use = e ? (s.kwh != null ? fmtU(s.kwh, s.kwh < 10 ? 1 : 0) + '\u00a0kWh' : '') : s.m3 != null ? fmtU(s.m3, 2) + '\u00a0m³' : '';
        return '<div class="KG_row">' + faceHtml(s, 44) + '<div class="KG_who"><b>' + esc(s.name || 'Guest') + '</b><span class="K_sub">' + esc(dayMonth(s.to) + (s.nights != null ? ', ' + plural(s.nights, 'night') : '')) + '</span><span class="KG_bars" aria-hidden="true">' + (n[i] != null && mx > 0 ? '<i class="' + (e ? 'KG_e' : 'KG_w') + '" style="--w:' + Math.round(n[i] / mx * 100) + '%"></i>' : '') + '</span></div>' +
          '<div class="KG_num"><b>' + esc(e ? (s.cost != null ? peso(s.cost) : '–') : use || '–') + '</b>' + (e && use ? '<span class="K_sub">' + esc(use) + '</span>' : '') + '</div></div>';
      }).join('') + '</div><p class="K_sub">' + esc('The bar is ' + unitOf(kind) + ' a night.') + '</p></div>';
  }
  function usageFold(um, stays, kind, on) {
    if (!um.length && !stays.length) return '';
    var c = um[um.length - 1], k = c && (c.forecast ? c.kwhSoFar : c.kwh), m = c && (c.forecast ? c.m3So : c.m3), sub = [k != null ? fmtU(k, 0) + '\u00a0kWh' : '', m != null ? fmtU(m, 1) + '\u00a0m³' : ''].filter(Boolean).join(' and ');
    return fold('usage', 'Usage tracking', sub ? sub + ' so far' : '', (um.length ? usageHero(um, kind) + usageChart(um, kind) : '') + guestsCard(stays, kind, on));
  }
  // 3.11.0 (board KpiAfter): the month, three figures, the rows; then what a month costs; then the rest of the money, folded; meter checks only when a reading needs a look (3.10.0).
  function adminPanel(d) {
    var a = d.admin; if (!a) return '<div class="card glass K_note"><p class="K_p">' + esc('The money figures are not available yet.') + '</p></div>';
    var bills = a.bills, fc = [bills && bills.e ? ['Electricity, this bill (forecast)', bills.e.fPhp] : null, bills && bills.w ? ['Water, this bill (forecast)', bills.w.fPhp] : null].filter(Boolean);
    var more = fc.concat([
      ['Electricity this month (estimate)', a.monthCost], ['Supplies bought', a.supplies, a.kpiSource === 'legacy' ? (a.ledgerFrom ? 'Before ' + MONTHS_LONG[+a.ledgerFrom.slice(5, 7) - 1] + ': from stock receipts' : 'Earlier months: from stock receipts') : ''], ['Supplies used per turnover', a.perTurnover],
      ['Cleaning pay', a.cleaning, a.kpiSource === 'ledger' ? 'Cleaning fees for cleans this month' + (a.cleaningOpen > 0 ? ', ' + peso(a.cleaningOpen) + ' requested, not paid yet' : '') : '']
    ]).map(function (r) { return '<div class="K_line K_line-s"><span>' + esc(r[0]) + (r[2] ? '<span class="K_sub K_grey">' + esc(r[2]) + '</span>' : '') + '</span><b>' + esc(r[1] != null ? peso(r[1]) : 'Not yet') + '</b></div>'; }).join('');
    var sum = [a.supplies != null ? 'Supplies ' + peso(a.supplies) : '', a.cleaning != null ? 'cleaning ' + peso(a.cleaning) : ''].filter(Boolean).join(', ');
    return monthGlance(a) + costSection(d, a) + '<div class="card glass list K_rows">' + fold('money', 'Money in utility and stock', sum, more) +
      (canSetRate(S.role) ? '<a class="rowi" href="#manage/kpis">' + mid('Open the full key figures', '') + chev() + '</a>' : '') + '</div>' + metersCard();
  }
  var MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function pctOf(v) { return v != null ? Math.round(v * 100) + '%' : 'Not yet'; }
  // The month at a glance: the net card with its target bar, then occupancy, average rate and direct bookings in one row, then the doors. Only the parts the server sent.
  function targetBar(net, t) {
    if (!t || net == null) return '';
    var goal = t.net > 0 ? 'the ' + peso(t.net) + ' target' : 'break-even', left = t.net - net, pct = left <= 0 ? 100 : t.net > 0 ? Math.max(0, Math.round(net / t.net * 100)) : 0;
    return '<span class="K_bar100" aria-hidden="true"><i style="width:' + pct + '%"></i></span><span class="K_sub">' + esc(left <= 0 ? 'Past ' + goal : peso(left) + ' to go to ' + goal) + '</span>';
  }
  function monthGlance(a) {
    var h = '', wait = a.costsPending && a.costsPending.count > 0 ? peso(a.costsPending.total) + ' of expenses waiting for review' : '';
    if (a.net) {
      var n = a.net, bits = [n.revenue != null ? 'Revenue ' + peso(n.revenue) : '', n.costs != null ? 'costs ' + peso(n.costs) : ''].filter(Boolean);
      h += '<div class="K_money" id="K_net"><span class="K_lab">Net this month so far</span><span class="K_big">' + esc(n.net != null ? peso(n.net) : 'Not yet') + '</span><span class="K_sub">' + esc(bits.join(', ') || 'Revenue and costs are not in yet.') + '</span>' + targetBar(n.net, a.target) + '</div>';
    }
    var tiles = '';
    if (a.occupancy) { var o = a.occupancy; tiles += stat('Occupancy', pctOf(o.pct), o.pct != null && o.sold != null && o.sellable != null ? o.sold + '\u00a0of\u00a0' + o.sellable : ''); }
    if ('adr' in a) tiles += stat('Per night', a.adr != null ? peso(a.adr) : 'Not yet', a.adr != null ? 'average' : '');
    if ('direct' in a) tiles += stat('Direct', pctOf(a.direct), a.direct != null ? 'of nights' : '');
    var rows = (a.net ? '<a class="rowi" href="#expenses">' + mid('See expenses', wait) + chev() + '</a>' : '') + targetRow(a.target);
    return h + (tiles ? '<div class="card glass K_glance" id="K_glance">' + tiles + '</div>' : '') + ('adr' in a ? rateCard() : '') + (rows ? '<div class="card glass list K_rows">' + rows + '</div>' : '') + (S.msg.tgt && !S.tgt ? '<p class="K_sub K_ok" role="status">' + esc(S.msg.tgt) + '</p>' : '');
  }
  // s111 rev 2: the Target. The owner sets a monthly net target (0 = break-even); the server works out the revenue needed from the
  // last 3 months' costs and what that means in occupancy at the average rate, or in rate for the nights already booked. Unknown parts read "Not enough data yet".
  var NED = 'Not enough data yet';
  function targetLines(t) {
    if (!t) return null;
    var goal = t.net > 0 ? peso(t.net) + ' net' : 'Break-even', parts = [];
    if (t.need == null) return { goal: goal, line: NED + '.', basis: 'Costs basis: ' + (t.costs != null ? 'average of the last 3 months, ' + peso(t.costs) : NED.toLowerCase()) + '.' };
    parts.push(t.occ == null || t.adr == null ? 'occupancy: ' + NED.toLowerCase() : t.occ > 1 ? 'more nights than the month has at ' + peso(t.adr) + ' a night before Airbnb fees' : 'about ' + Math.round(t.occ * 100) + '% occupancy at ' + peso(t.adr) + ' a night before Airbnb fees');
    parts.push(t.needAdr == null || !t.onBooks ? 'a rate for the booked nights: ' + NED.toLowerCase() : peso(t.needAdr) + ' a night for the ' + plural(t.onBooks, 'night') + ' already booked');
    var sum = t.costs != null ? ' (' + peso(t.costs) + ' costs + ' + peso(t.net) + ' target)' : '';
    return { goal: goal, line: 'To reach ' + peso(t.need) + ' in revenue this month' + sum + ': ' + parts.join(', or ') + '.', basis: 'Costs basis: ' + (t.costs != null ? 'average of the last 3 months, ' + peso(t.costs) : NED.toLowerCase()) + '.' };
  }
  // 3.11.0 (board KpiAfter): one row; the sum behind the target and the form open under it. A role that may not set it (finance) still reads the sum.
  function targetRow(t) {
    if (!t) return '';
    var L = targetLines(t), sum = '<p class="K_p">' + esc(L.line) + '</p><p class="K_sub">' + esc(L.basis) + '</p>';
    if (!canSetRate(S.role)) return fold('target', 'Target', L.goal, sum);
    return openRow('tgt', 'Set target', L.goal, S.tgt) + (S.tgt ? '<div class="K_fbody" id="K_target">' + sum + targetForm() + '</div>' : '');
  }
  function targetForm() {
    return '<form class="K_form K_tform" data-kform="tgt" novalidate><div class="field"><label for="K_f_tgt">Monthly net target, pesos</label><div class="input"><input id="K_f_tgt" inputmode="decimal" autocomplete="off" value="' + esc(S.vals.tgt || '') + '"></div></div>' +
      '<p class="K_sub">0 means break-even: income covers the costs. Centavos are kept, up to 2 decimals.</p>' + (S.tgt.err ? '<p class="K_sub K_bad" role="alert">' + esc(S.tgt.err) + '</p>' : '') +
      '<div class="K_btns"><button class="btn btn-primary" type="submit"' + (S.busy === 'tgt' ? ' disabled' : '') + '>' + (S.busy === 'tgt' ? 'Saving…' : 'Save the target') + '</button><button class="btn btn-ghost" type="button" data-kact="tgt-close">Cancel</button></div></form>';
  }
  function targetProblem(v) {
    var s = String(v == null ? '' : v).trim().replace(/[₱,\s]/g, ''), n = s === '' ? null : num(s);
    if (n == null || n < 0 || n > 10000000 || !/^\d*(\.\d{0,2})?$/.test(s)) return 'Enter an amount from 0 to 10,000,000 pesos, up to 2 decimals. 0 means break-even.';
    return null;
  }
  function targetCall(pid, v) { return { fn: 'kpi_target_set_v1', args: { p_property_id: pid, p_monthly_net_target: num(String(v).trim().replace(/[₱,\s]/g, '')) } }; } // kpi_target_set_v1 keeps 2 dp (numeric(12,2)); targetProblem refuses more, so nothing is rounded here
  function rateForm() {
    var f = S.vals;
    return '<form class="card glass K_form" data-kform="rate" novalidate><h3 class="K_fh">Update the rate</h3>' +
      '<div class="field"><label for="K_f_php">Pesos per kWh</label><div class="input"><input id="K_f_php" inputmode="decimal" autocomplete="off" value="' + esc(f.php || '') + '"></div></div>' +
      '<div class="field"><label for="K_f_from">Starts on</label><div class="input"><input id="K_f_from" type="date" value="' + esc(f.from || manilaToday()) + '"></div></div>' +
      '<div class="field"><label for="K_f_rnote">Note (optional)</label><div class="input"><input id="K_f_rnote" autocomplete="off" maxlength="120" value="' + esc(f.rnote || '') + '"></div></div>' +
      (S.rate.err ? '<p class="K_sub K_bad" role="alert">' + esc(S.rate.err) + '</p>' : '') +
      '<div class="K_btns"><button class="btn btn-primary" type="submit"' + (S.busy === 'rate' ? ' disabled' : '') + '>' + (S.busy === 'rate' ? 'Saving…' : 'Save the rate') + '</button><button class="btn btn-ghost" type="button" data-kact="rate-close">Cancel</button></div></form>';
  }
  function photoBox(label, path) {
    var url = path && S.photos[path];
    return '<div class="K_ph">' + (url ? '<button class="K_phb" type="button" data-kact="zoom" data-path="' + esc(path) + '" data-alt="' + esc(label + ' meter photo') + '" aria-label="' + esc('Zoom the ' + label.toLowerCase() + ' meter photo') + '"><img src="' + esc(url) + '" alt="' + esc(label + ' meter photo') + '" loading="lazy" decoding="async" draggable="false"></button>' :'<span class="K_sub">' + esc(path ? 'Photo loading' : 'No photo') + '</span>') + '</div>';
  }
  function metersCard() {
    if (!S.blocksOk) return '';
    var rows = S.blocks || [];
    var h = '<h2 class="K_h">Meter checks</h2>';
    if (!rows.length && r6()) return ''; // 3.10.0 (board R6MKpisAdmin): shown only when a reading needs a look
    if (!rows.length) return h + '<div class="card glass K_note" id="K_meters"><p class="K_p">' + gi('check', 's16') + ' No meter readings need a look. Thank you.</p></div>';
    return h + '<div id="K_meters" class="K_meters">' + rows.map(function (b) {
      var fix = S.vals['fix:' + b.id], pair = function (name, typed, photo) { return '<div class="K_pair"><span>' + name + '</span><b>' + esc(typed != null ? fmt(typed, 2) : '–') + '</b><span class="K_sub">' + esc('Photo reads ' + (photo != null ? fmt(photo, 2) : 'unclear')) + '</span></div>'; };
      var head = b.reason === 'meter_order' ? 'Meter number out of order' : 'Typed numbers and photos do not match';
      return '<section class="card glass K_meter" data-block="' + esc(b.id) + '"><h3 class="K_fh">' + esc(head) + '</h3><p class="K_sub">' + esc([b.cleaner ? 'Reported by ' + b.cleaner.split(/\s+/)[0] : '', b.checkout ? 'stay ending ' + dateLabel(b.checkout) : ''].filter(Boolean).join(', ')) + '</p>' +
        '<div class="K_pairs">' + pair('Electric typed', b.typedE, b.photoE) + pair('Water typed', b.typedW, b.photoW) + '</div>' +
        '<div class="K_phs">' + photoBox('Electric', b.pathE) + photoBox('Water', b.pathW) + '</div>' +
        (b.asked ? '<p class="K_sub K_ok">' + esc('A new photo was asked for on ' + dateLabel(b.asked) + '.') + '</p>' : '') +
        (S.msg['b:' + b.id] ? '<p class="K_sub K_bad" role="alert">' + esc(S.msg['b:' + b.id]) + '</p>' : '') +
        (fix ? '<div class="K_fixrow"><div class="field"><label for="K_fe_' + esc(b.id) + '">Electric</label><div class="input"><input id="K_fe_' + esc(b.id) + '" data-fix="e" data-id="' + esc(b.id) + '" inputmode="decimal" autocomplete="off" value="' + esc(fix.e) + '"></div></div>' +
          '<div class="field"><label for="K_fw_' + esc(b.id) + '">Water</label><div class="input"><input id="K_fw_' + esc(b.id) + '" data-fix="w" data-id="' + esc(b.id) + '" inputmode="decimal" autocomplete="off" value="' + esc(fix.w) + '"></div></div></div>' +
          '<div class="K_btns"><button class="btn btn-primary" type="button" data-kact="fix-save" data-id="' + esc(b.id) + '"' + (S.busy === b.id ? ' disabled' : '') + '>Save the corrected numbers</button><button class="btn btn-ghost" type="button" data-kact="fix-close" data-id="' + esc(b.id) + '">Cancel</button></div>'
          : '<div class="K_btns"><button class="btn btn-secondary" type="button" data-kact="typed-ok" data-id="' + esc(b.id) + '"' + (S.busy === b.id ? ' disabled' : '') + '>Typed numbers are right</button>' +
            '<button class="btn btn-secondary" type="button" data-kact="fix-open" data-id="' + esc(b.id) + '">Correct the numbers</button>' +
            (S.noResend ? '' : '<button class="btn btn-ghost" type="button" data-kact="resend" data-id="' + esc(b.id) + '"' + (S.busy === b.id ? ' disabled' : '') + '>Ask for a new photo</button>') + '</div>') + '</section>';
    }).join('') + '</div>';
  }

  function draw() {
    if (!S) return;
    if (S.el.querySelectorAll) { S.open = S.open || {}; [].forEach.call(S.el.querySelectorAll('details[data-kfold]'), function (x) { S.open[x.getAttribute('data-kfold')] = x.open; }); } // 3.11.0: a fold stays as the person left it
    var d = S.data, adm = isAdminRole(S.role), seg = S.seg, body;
    var segs = [['utility', 'Utility'], ['inventory', 'Inventory']].concat(adm ? [['admin', 'Admin']] : []);
    var head = '<div class="K_head">' + segTabs('seg', 'Key figures', seg, segs) + '</div>';
    if (S.state === 'loading' && !d) body = '<div class="skel" style="height:120px"></div><div class="skel" style="height:96px"></div>';
    else if (!d) body = '<div class="errbox" role="alert">' + gi('alert') + '<span>' + esc(stateMsg(S.state)) + (S.state === 'error' || S.state === 'offline' ? ' <button class="btn btn-ghost btn-sm" type="button" data-kact="retry">Try again</button>' : '') + '</span></div>';
    else body = seg === 'admin' && adm ? adminPanel(d) : seg === 'inventory' ? inventoryPanel(d) : utilityPanel(d);
    S.el.innerHTML = '<div class="K_wrap">' + head + '<div class="K_body" role="tabpanel">' + body + '</div><div class="sr" role="status" aria-live="polite" data-k-live></div></div>';
    if (S.opts.faces && seg === 'admin' && adm) { try { S.opts.faces(S.el); } catch (e) { /* the initials stay */ } }
  }

  /* ---------------------------------------------------------------- events */
  function attr(t, n) { return t && t.getAttribute ? t.getAttribute(n) : null; }
  function say(t) { if (S && S.opts.toast) S.opts.toast(t); }
  function onInput(ev) {
    var t = ev.target; if (!S || !t) return;
    var id = t.id || '', fix = attr(t, 'data-fix');
    if (id === 'K_f_php') S.vals.php = t.value; else if (id === 'K_f_from') S.vals.from = t.value; else if (id === 'K_f_rnote') S.vals.rnote = t.value; else if (id === 'K_f_tgt') S.vals.tgt = t.value;
    else if (fix) { var f = S.vals['fix:' + attr(t, 'data-id')]; if (f) f[fix] = t.value; }
  }
  function blockOf(id) { return (S.blocks || []).filter(function (b) { return b.id === id; })[0] || null; }
  // 3.11.0: a redraw replaces the button that was pressed; the focus goes to the same one in the new drawing
  function onClick(ev) {
    onTap(ev); var t = ev.target && ev.target.closest ? ev.target.closest('[data-kf]') : null, k = attr(t, 'data-kf'), n = S && k && S.el.querySelector ? S.el.querySelector('[data-kf="' + k + '"]') : null; if (n && n.focus) n.focus({ preventScroll: true });
  }
  function onTap(ev) {
    var t = ev.target && ev.target.closest ? ev.target.closest('[data-kact]') : null; if (!S || !t) return;
    var act = attr(t, 'data-kact'), id = attr(t, 'data-id'), b;
    if (act === 'seg') { var s = attr(t, 'data-seg'); if (s === 'admin' && !isAdminRole(S.role)) return; S.seg = s; memory.seg = s; draw(); loadRates(); return; }
    if (act === 'adr') { memory.adr = attr(t, 'data-kunit') === 'week' ? 'week' : 'month'; draw(); loadRates(); return; }
    if (act === 'adr-retry') { loadRates(); return; }
    if (act === 'avg') { memory.avg = attr(t, 'data-avg') === 'm3' ? 'm3' : 'kwh'; draw(); return; }
    if (act === 'unit') { memory.day = memory.avg = attr(t, 'data-kunit') === 'm3' ? 'm3' : 'kwh'; draw(); return; }
    if (act === 'cost') { memory.cost = attr(t, 'data-kunit') === 'm3' ? 'm3' : 'kwh'; draw(); return; }
    if (act === 'day') { memory.day = attr(t, 'data-kunit') === 'm3' ? 'm3' : 'kwh'; draw(); return; }
    if (act === 'zoom') { var src = S.photos[attr(t, 'data-path')]; if (src && root.CSZoom) root.CSZoom.open(src, { alt: attr(t, 'data-alt') || 'Meter photo', opener: t }); return; }
    if (act === 'tgt-open') { if (!canSetRate(S.role)) return; var tg0 = S.data && S.data.admin && S.data.admin.target; S.tgt = { err: '' }; S.vals.tgt = tg0 && tg0.net ? String(tg0.net) : ''; draw(); return; }
    if (act === 'tgt-close') { S.tgt = null; draw(); return; }
    if (act === 'retry') { S.state = 'loading'; draw(); load(); return; }
    if (act === 'rate-open') { if (!canSetRate(S.role)) return; S.rate = { err: '' }; S.vals.php = S.data && S.data.admin && S.data.admin.rate ? String(S.data.admin.rate.php) : ''; S.vals.from = manilaToday(); draw(); return; }
    if (act === 'rate-close') { S.rate = null; draw(); return; }
    if (act === 'fix-open') { b = blockOf(id); if (b) { S.vals['fix:' + id] = { e: b.photoE != null ? String(b.photoE) : '', w: b.photoW != null ? String(b.photoW) : '' }; draw(); } return; }
    if (act === 'fix-close') { delete S.vals['fix:' + id]; delete S.msg['b:' + id]; draw(); return; }
    if (act === 'typed-ok') { blockRun(id, blockCall(id, 'typed_is_right', null, null, ''), 'Kept the typed numbers.'); return; }
    if (act === 'fix-save') {
      b = blockOf(id); var f = S.vals['fix:' + id]; if (!b || !f) return;
      var prob = correctionProblem(b, f.e, f.w); if (prob) { S.msg['b:' + id] = prob; draw(); return; }
      blockRun(id, blockCall(id, 'correct_numbers', f.e, f.w, ''), 'Saved the corrected numbers.'); return;
    }
    if (act === 'resend') { blockRun(id, resendCall(id, ''), 'Asked for a new photo.', true); return; }
  }
  function blockRun(id, call, ok, keep) {
    var me = S; if (!me || me.busy) return; me.busy = id; delete me.msg['b:' + id]; draw();
    Promise.resolve().then(function () { return me.client.rpc(call.fn, call.args); }).then(function (r) {
      if (S !== me) return; me.busy = '';
      var bad = !r || r.error || (r.data && r.data.ok === false);
      if (bad) {
        if (r && r.error && errKind(r.error) === 'missing' && call.fn === 'admin_request_meter_resend_v1') me.noResend = true;
        me.msg['b:' + id] = r && r.data && r.data.message ? String(r.data.message) : r && r.error && errKind(r.error) === 'missing' ? 'This is not available yet.' : 'The server did not accept this. Nothing was changed.'; draw(); return;
      }
      delete me.vals['fix:' + id];
      if (keep) { var b = blockOf(id); if (b) b.asked = new Date().toISOString(); } else me.blocks = (me.blocks || []).filter(function (x) { return x.id !== id; });
      say(ok); draw();
    }, function () { if (S === me) { me.busy = ''; me.msg['b:' + id] = 'No connection. Nothing was changed.'; draw(); } });
  }
  function onSubmit(ev) {
    var f = ev.target && ev.target.closest ? ev.target.closest('[data-kform]') : ev.target; if (ev.preventDefault) ev.preventDefault();
    if (S && S.tgt && !S.busy && attr(f, 'data-kform') === 'tgt') { targetSubmit(); return; }
    if (!S || !S.rate || S.busy || attr(f, 'data-kform') !== 'rate') return;
    var me = S, prob = rateProblem(me.vals.php, me.vals.from); if (prob) { me.rate.err = prob; draw(); return; }
    var c = rateCall(String(me.vals.php).replace(',', '.'), me.vals.from, me.vals.rnote);
    me.busy = 'rate'; me.rate.err = ''; draw();
    Promise.resolve().then(function () { return me.client.rpc(c.fn, c.args); }).then(function (r) {
      if (S !== me) return; me.busy = '';
      if (!r || r.error || (r.data && r.data.ok === false)) { me.rate.err = r && r.data && r.data.error === 'invalid_rate' ? 'That rate is not in range. Check the number.' : 'The rate was not saved. Try again.'; draw(); return; }
      me.rate = null; me.msg.rate = 'Rate saved. The costs below use it.'; say('Rate saved'); load();
    }, function () { if (S === me) { me.busy = ''; me.rate.err = 'No connection. The rate was not saved.'; draw(); } });
  }

  function targetSubmit() {
    var me = S; if (!canSetRate(me.role)) return;
    var prob = targetProblem(me.vals.tgt); if (prob) { me.tgt.err = prob; draw(); return; }
    var c = targetCall(me.pid, me.vals.tgt); me.busy = 'tgt'; me.tgt.err = ''; draw();
    Promise.resolve().then(function () { return me.client.rpc(c.fn, c.args); }).then(function (r) {
      if (S !== me) return; me.busy = '';
      if (!r || r.error || (r.data && r.data.ok === false)) { var e = r && r.data && r.data.error; me.tgt.err = e === 'invalid_target' ? 'That amount is not in range. Check the number.' : e === 'forbidden' ? 'Only the owner or an admin can set the target.' : 'The target was not saved. Try again.'; draw(); return; }
      me.tgt = null; me.msg.tgt = 'Target saved.'; say('Target saved'); load();
    }, function () { if (S === me) { me.busy = ''; me.tgt.err = 'No connection. The target was not saved.'; draw(); } });
  }

  root.K_Kpi = { mount: mount, unmount: unmount, reset: reset, lib: {
    esc: esc, normalize: normalize, niceMax: niceMax, ticksFor: ticksFor, percentile: percentile, median: median, lineModel: lineModel, dayModel: dayModel, monthModel: monthModel, xPick: xPick, change: change, prevMonth: prevMonth, yOf: yOf, PLOT: PLOT, targetLines: targetLines, targetProblem: targetProblem, targetCall: targetCall, usageRows: usageRows, daysTone: daysTone, rateCost: rateCost, monthLabel: monthLabel, daysIn: daysIn, isAdminRole: isAdminRole, canSetRate: canSetRate,
    usageMonths: usageMonths, fmtU: fmtU, nightTxt: nightTxt, arrowOf: arrowOf, arrowText: arrowText, manilaDay: manilaDay, inCycle: inCycle, perNight: perNight, normBlocks: normBlocks, correctionProblem: correctionProblem, blockCall: blockCall, resendCall: resendCall, rateCall: rateCall, rateProblem: rateProblem, errKind: errKind, peso: peso, pesoRate: pesoRate,
    rateModel: rateModel, weekStarts: weekStarts, monthRates: monthRates, weekRate: weekRate, rateAvg: rateAvg
  } };
})(typeof window !== 'undefined' ? window : this);
