/* Cascade Staff: the history on the Unit tab, owner and admin only (global UH_History). Approved mockup 1 Jan 2027.
   UN_unit.js loads this file when a manager opens the Unit tab. One read: unit_history_v1. Charts are inline SVG, times are Manila time.
   Nothing here writes. Every text from the data goes through esc. */
(function () {
  'use strict';
  var W = typeof window !== 'undefined' ? window : {}, DAY = 86400, AGAIN = 300000, OLD = 3600;
  var X = null, S = blank(), DLG = null; // X: {esc, icon, when, draw, rpc}, given by UN_unit
  function blank() { return { d: null, got: 0, busy: false, fail: false, off: false, range: '24', unit: 'kwh', plan: false, rules: false, health: false, sheet: -1, srange: '24' }; }

  // ---- pure parts
  function num(v) { return v === null || v === undefined || v === '' || !isFinite(Number(v)) ? null : Number(v); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function mn(t) { var d = new Date((t + 28800) * 1000); return { h: d.getUTCHours(), m: d.getUTCMinutes(), date: d.getUTCDate(), wd: d.getUTCDay(), mon: d.getUTCMonth(), k: Math.floor((t + 28800) / DAY) }; }
  function dayStart(k) { return k * DAY - 28800; }
  function clockText(t) { var a = mn(t); return (a.h % 12 || 12) + ':' + (a.m < 10 ? '0' : '') + a.m + (a.h < 12 ? ' am' : ' pm'); }
  function hourLabel(t) { var h = mn(t).h; return (h % 12 || 12) + (h < 12 ? ' am' : ' pm'); }
  function f1(v) { return (Math.round(v * 10) / 10).toFixed(1).replace('-', '\u2212'); }
  function r1(v) { return Math.round(v * 10) / 10; }
  // [[t, door, action]] to [[from, to]] of "open", each door on its own
  function openings(doors, door, a, b) {
    var out = [], from = null, first = true; // only a first "close" means: open from the start; a second "close" in a row adds nothing
    arr(doors).forEach(function (x) { if (x[1] !== door) return; if (x[2] === 'open') { if (from === null) from = x[0]; } else { if (from !== null || first) out.push([from === null ? a : from, x[0]]); from = null; } first = false; });
    if (from !== null) out.push([from, b]);
    return clip(out, a, b);
  }
  function clip(iv, a, b) { return arr(iv).filter(function (x) { return x[1] > a && x[0] < b; }).map(function (x) { return [Math.max(a, x[0]), Math.min(b, x[1])]; }); }
  // Guest out: the main door closes, the gate opens within 3 minutes, or closes when it was open for 5 minutes or more (opened just before = somebody came in); it ends at the next main door opening; 10 minutes or more. open: it did not end yet.
  function outings(doors, now) {
    var l = arr(doors), out = [], cur = null;
    l.forEach(function (x) {
      if (x[1] !== 'main') return;
      if (x[2] === 'open') { if (cur) { cur[1] = x[0]; cur.open = false; cur = null; } return; }
      var came = l.some(function (g) { return g[1] === 'gate' && g[2] === 'open' && g[0] <= x[0] && x[0] - g[0] <= 300; });
      if (l.some(function (g) { return g[1] === 'gate' && g[0] >= x[0] && g[0] - x[0] <= 180 && (g[2] === 'open' || !came); })) { if (cur) { cur[1] = x[0]; cur.open = false; } cur = [x[0], now]; cur.open = true; out.push(cur); } // a second leaving without an opening: the opening was missed
    });
    return out.filter(function (o) { return o[1] - o[0] >= 600; });
  }
  // [[t, v]] cut where readings are more than gap seconds apart, or have no value
  function segments(pts, gap) {
    var out = [], cur = [], last = null;
    arr(pts).forEach(function (p) {
      if (num(p[1]) === null) { if (cur.length) out.push(cur); cur = []; last = null; return; }
      if (last !== null && p[0] - last > gap) { out.push(cur); cur = []; }
      cur.push(p); last = p[0];
    });
    if (cur.length) out.push(cur);
    return out;
  }
  // one line, or step, for each segment; a segment of one reading is a dot
  function line(pts, gap, xf, yf, cls, step) {
    return segments(pts, gap).map(function (s) {
      if (s.length === 1 && !step) return '<circle class="UH_dot ' + cls + '" cx="' + xf(s[0][0]) + '" cy="' + yf(s[0][1]) + '" r="2.5"/>';
      return '<path class="' + cls + '" d="' + s.map(function (p, i) { return !i ? 'M' + xf(p[0]) + ' ' + yf(p[1]) : step ? 'H' + xf(p[0]) + 'V' + yf(p[1]) : 'L' + xf(p[0]) + ' ' + yf(p[1]); }).join('') + (s.length === 1 ? 'h2' : '') + '"/>';
    }).join('');
  }
  // one slot for each calendar day from the first recorded day to today, at most 14; a day with no row stays empty
  function daySlots(days, now) {
    var by = {}, today = mn(now).k, first = today, out = [];
    arr(days).forEach(function (x) { var k = mn(x.t).k; by[k] = x; if (k < first) first = k; });
    for (var k = Math.max(first, today - 13); k <= today; k++) out.push({ k: k, t: dayStart(k), today: k === today, row: by[k] || null });
    return out;
  }
  function energy(row) {
    if (!row) return null;
    var p = 0, a = arr(row.ac); Object.keys(row.p || {}).forEach(function (n) { p += num(row.p[n]) || 0; });
    var lo = num(a[0]), mid = num(a[1]), hi = num(a[2]); // null = the sensors do not cover the day: no estimate, never 0
    if (mid === null) return { plugs: p, lo: null, mid: null, hi: null, run: null };
    return { plugs: p, lo: Math.min(lo || 0, mid), mid: mid, hi: Math.max(hi || 0, mid), run: num(row.run) };
  }
  function nice(v, parts) { var raw = (v || 1) / parts, p = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), m = raw / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; }
  function scale(a, b, x0, x1) { return function (t) { return r1(x0 + (t - a) / (b - a) * (x1 - x0)); }; }
  function grid(Xf, Y, ticks, L, right) { return ticks.map(function (v) { return '<line class="UH_grid" x1="' + L + '" x2="' + right + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/><text x="' + (L - 6) + '" y="' + (Y(v) + 4.5) + '" text-anchor="end">' + v + '</text>'; }).join(''); }
  function yRange(lists, fallback) {
    var v = []; lists.forEach(function (l) { arr(l).forEach(function (p) { if (num(p[1]) !== null) v.push(p[1]); }); });
    if (!v.length) return { lo: fallback[0], hi: fallback[1], ticks: [fallback[0], fallback[1]] };
    var lo = Math.min.apply(null, v), hi = Math.max.apply(null, v), step = nice(Math.max(hi - lo, 2), 4);
    lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step; if (hi === lo) hi = lo + step;
    var t = []; for (var x = lo; x <= hi + step / 2; x += step) t.push(Math.round(x * 100) / 100);
    return { lo: lo, hi: hi, ticks: t };
  }
  function svg(w, h, label, body) { return '<svg class="UH_ch" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" role="img" aria-label="' + X.esc(label) + '">' + body + '</svg>'; }
  function hourLabels(Xf, a, b, step, h, top) {
    var o = '';
    for (var t = a - ((a + 28800) % step) + step; t < b; t += step) o += '<line class="UH_grid" x1="' + Xf(t) + '" x2="' + Xf(t) + '" y1="' + top + '" y2="' + (h - 22) + '"/><text x="' + Xf(t) + '" y="' + (h - 5) + '" text-anchor="middle">' + hourLabel(t) + '</text>';
    return o;
  }
  function col(d, i) { return arr(d.hours).map(function (r) { return [r[0] + 1800, r[i]]; }); }

  // ---- charts
  function tempChart(d, w) {
    var now = d.now, wk = S.range === '7', a = wk ? dayStart(mn(now).k - 6) : now - DAY, b = wk ? dayStart(mn(now).k + 1) : now + 6 * 3600;
    var bed = wk ? col(d, 1) : arr(d.bed), kit = wk ? col(d, 3) : arr(d.k10), out = col(d, 4).filter(function (p) { return p[0] >= a && p[0] <= now; }), fc = arr(d.fc).filter(function (p) { return p[0] > now && p[0] <= b; });
    var inRange = function (l) { return l.filter(function (p) { return p[0] >= a && p[0] <= b; }); }; bed = inRange(bed); kit = inRange(kit);
    var H = 214, L = 30, R = 8, T = 24, B = 24, yr = yRange([bed, kit, out, fc], [22, 34]), Xf = scale(a, b, L, w - R), Y = function (v) { return r1(T + (yr.hi - v) / (yr.hi - yr.lo) * (H - T - B)); };
    var band = function (cls, iv, y, h, min) { return clip(iv, a, b).map(function (x) { return '<rect class="' + cls + '" x="' + Xf(x[0]) + '" y="' + y + '" width="' + Math.max(min, r1(Xf(x[1]) - Xf(x[0]))) + '" height="' + h + '"/>'; }).join(''); };
    var o = band('UH_out', outings(d.doors, now), T, H - T - B, 0) + grid(Xf, Y, yr.ticks, L, w - R);
    if (wk) for (var i = 0; i < 7; i++) { var t = a + i * DAY; o += '<line class="UH_grid" x1="' + Xf(t) + '" x2="' + Xf(t) + '" y1="' + T + '" y2="' + (H - B + 4) + '"/><text x="' + Xf(t + 43200) + '" y="' + (H - 5) + '" text-anchor="middle">' + mn(t).date + '</text>'; }
    else o += hourLabels(Xf, a, b, 21600, H, T);
    o += band('UH_ac', d.ac, H - B - 7, 5, 2);
    o += line(out, 5400, Xf, Y, 'UH_lout') + line(out.slice(-1).concat(fc), 5400, Xf, Y, 'UH_lfc') + line(kit, wk ? 5400 : 1800, Xf, Y, 'UH_lkit');
    // the bed sensor reports on a change only: a step line that runs on to now
    var lastBed = bed.length ? bed[bed.length - 1] : null;
    o += wk ? line(bed, 5400, Xf, Y, 'UH_lbed') : line(lastBed && now - lastBed[0] < 14400 ? bed.concat([[now, lastBed[1]]]) : bed, 14400, Xf, Y, 'UH_lbed', true);
    o += '<line class="UH_now" x1="' + Xf(now) + '" x2="' + Xf(now) + '" y1="' + T + '" y2="' + (H - B) + '"/><text x="' + Xf(now) + '" y="' + (T - 8) + '" text-anchor="middle">Now</text>';
    var peak = null; if (!wk) bed.forEach(function (p) { if (num(p[1]) !== null && (!peak || p[1] > peak[1])) peak = p; });
    if (peak) o += '<line class="UH_scrub" x1="' + Xf(peak[0]) + '" x2="' + Xf(peak[0]) + '" y1="' + T + '" y2="' + (H - B) + '"/><circle class="UH_dbed" cx="' + Xf(peak[0]) + '" cy="' + Y(peak[1]) + '" r="4.5"/>';
    return { svg: svg(w, H, 'Temperature, ' + (wk ? 'last 7 days' : 'last 24 hours and the next 6 hours') + ': at the bed, kitchen, outside, forecast, aircon estimate and probably out.', o), peak: peak };
  }
  function near(pts, t) { var best = null; arr(pts).forEach(function (p) { if (num(p[1]) !== null && (!best || Math.abs(p[0] - t) < Math.abs(best[0] - t))) best = p; }); return best && Math.abs(best[0] - t) <= 5400 ? best[1] : null; }
  function presChart(d, w, hours) {
    var b = d.now, a = b - hours * 3600, L = 84, R = 6, T = 22, RH = 30, H = T + RH * 6 + 24, Xf = scale(a, b, L, w - R), names = ['State', 'Gate', 'Main door', 'Lock entry', 'Kitchen', 'TV sensor'];
    var o = hourLabels(Xf, a, b, hours > 24 ? 43200 : 21600, H, T);
    o += names.map(function (n, i) { return '<text class="UH_rl' + (i === 5 ? ' UH_weak' : '') + '" x="0" y="' + (T + i * RH + 19) + '">' + n + '</text><line class="UH_grid" x1="' + L + '" x2="' + (w - R) + '" y1="' + (T + (i + 1) * RH) + '" y2="' + (T + (i + 1) * RH) + '"/>'; }).join('');
    var bar = function (cls, i, x, h, min) { return '<rect class="' + cls + '" x="' + Xf(x[0]) + '" y="' + (T + i * RH + (RH - h) / 2) + '" width="' + Math.max(min, r1(Xf(x[1]) - Xf(x[0]))) + '" height="' + h + '" rx="2"/>'; };
    var out = clip(outings(d.doors, b), a, b), inside = [], from = a;
    out.forEach(function (x) { if (x[0] - from > 60) inside.push([from, x[0]]); from = x[1]; }); if (b - from > 60) inside.push([from, b]);
    // no door line and no outing: the state is not known, so no "inside" bar
    if (arr(d.doors).length) o += inside.map(function (x) { return bar('UH_in', 0, x, 18, 3); }).join('');
    o += out.map(function (x) { return bar('UH_sout', 0, x, 18, 3); }).join('');
    var lo = out[out.length - 1]; if (lo && lo[1] >= b && w - Xf(lo[0]) > 110) o += '<text class="UH_onout" x="' + (Xf(lo[0]) + 8) + '" y="' + (T + 19.5) + '">Probably out</text>';
    o += openings(d.doors, 'gate', a, b).map(function (x) { return bar('UH_door', 1, x, 14, 3); }).join('') + openings(d.doors, 'main', a, b).map(function (x) { return bar('UH_door', 2, x, 14, 3); }).join('');
    var lk = arr(d.lock).filter(function (x) { return x[1] === 'open' && x[0] >= a && x[0] <= b; });
    o += lk.map(function (x) { return '<circle class="UH_lock" cx="' + Xf(x[0]) + '" cy="' + (T + 3 * RH + RH / 2) + '" r="5"/>'; }).join('');
    if (!lk.length) o += '<text x="' + (L + 8) + '" y="' + (T + 3 * RH + 19.5) + '">No entry in this time</text>';
    var cuts = lk.length ? [[T - 4, H - 24]] : [[T - 4, T + 3 * RH], [T + 4 * RH, H - 24]]; // the restart line does not cross that text
    o += clip(d.kit, a, b).map(function (x) { return bar('UH_kit', 4, x, 14, 2); }).join('') + clip(d.tv, a, b).map(function (x) { return bar('UH_tv', 5, x, 12, 2); }).join('');
    var rs = arr(d.restart).filter(function (t) { return t > a && t <= b; });
    o += rs.map(function (t) { return cuts.map(function (c) { return '<line class="UH_scrub" x1="' + Xf(t) + '" x2="' + Xf(t) + '" y1="' + c[0] + '" y2="' + c[1] + '" stroke-dasharray="3 3"/>'; }).join(''); }).join('');
    if (rs.length) { var x = Math.max(L + 50, Math.min(w - 60, Xf(rs[rs.length - 1]))); o += '<text x="' + x + '" y="13" text-anchor="middle">Restart ' + clockText(rs[rs.length - 1]) + '</text>'; }
    return svg(w, H, 'Time line of the last ' + hours + ' hours: state, gate, main door, lock entry, kitchen presence and TV sensor.', o);
  }
  function elecChart(d, w, pesos) {
    var m = pesos ? d.rate : 1, slots = daySlots(d.days, d.now), H = 196, L = 34, R = 6, T = 22, B = 24;
    var top = 0; slots.forEach(function (s) { var e = energy(s.row); if (e) top = Math.max(top, (e.plugs + e.hi) * m); });
    var step = nice(top, 3), hi = step * Math.max(1, Math.ceil(top / step)), ticks = []; for (var v = 0; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 100) / 100);
    var Y = function (x) { return r1(T + (hi - x) / hi * (H - T - B)); }, bw = (w - L - R) / slots.length, bar = Math.min(24, Math.max(6, r1(bw * 0.65)));
    var o = '<defs><pattern id="UH_hx" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect class="UH_hxbg" width="6" height="6"/><line class="UH_hxl" x1="0" y1="0" x2="0" y2="6"/></pattern></defs>' + grid(null, Y, ticks, L, w - R);
    slots.forEach(function (s, i) {
      var cx = r1(L + bw * i + bw / 2), x = r1(cx - bar / 2), e = energy(s.row), label = s.today ? 'Today' : String(mn(s.t).date);
      if (bw >= 26 || (slots.length - 1 - i) % 2 === 0) o += '<text x="' + cx + '" y="' + (H - 5) + '" text-anchor="middle">' + (bw < 40 && s.today ? mn(s.t).date : label) + '</text>';
      if (!e) return;
      var yp = Y(e.plugs * m), ym = Y((e.plugs + e.mid) * m);
      o += '<rect class="UH_plug" x="' + x + '" y="' + yp + '" width="' + bar + '" height="' + Math.max(2, r1(Y(0) - yp)) + '" rx="2"/>';
      if (e.mid > 0) {
        o += '<rect class="UH_est" fill="url(#UH_hx)" x="' + x + '" y="' + ym + '" width="' + bar + '" height="' + Math.max(1, r1(yp - 2 - ym)) + '" rx="3"/>';
        if (e.hi - e.lo > 0.3) { var y1 = Y((e.plugs + e.lo) * m), y2 = Y((e.plugs + e.hi) * m); o += '<path class="UH_whisk" d="M' + cx + ' ' + y1 + 'V' + y2 + 'M' + (cx - 5) + ' ' + y1 + 'h10M' + (cx - 5) + ' ' + y2 + 'h10"/>'; }
      }
      var tot = (e.plugs + e.mid) * m; if (e.mid !== null && (bw >= 30 || s.today)) o += '<text class="UH_val" x="' + cx + '" y="' + (Y((e.plugs + Math.max(e.mid, e.hi)) * m) - 6) + '" text-anchor="middle">' + (pesos || tot >= 10 ? Math.round(tot) : f1(tot)) + '</text>';
    });
    return svg(w, H, 'Electricity for each day in ' + (pesos ? 'pesos' : 'kWh') + ': plugs measured and aircon estimate with its low to high range.', o);
  }

  // ---- the sensor cards: name, unit, decimals, the hourly column, the report list
  var CARDS = [['At the bed', '\u00b0C', 1, 1, 'bed', 1], ['Bed humidity', '%', 0, 2, 'bed', 2], ['Kitchen', '\u00b0C', 1, 3, 'k10', 1], ['Fine dust', '\u00b5g/m\u00b3', 0, 5], ['Refrigerator', 'W', 0, 6], ['Voltage', 'V', 0, 7]];
  function series(d, c, week) {
    var l = !week && c[4] ? arr(d[c[4]]).map(function (p) { return [p[0], p[c[5]]]; }) : col(d, c[3]), a = d.now - (week ? 7 : 1) * DAY;
    return l.filter(function (p) { return p[0] >= a && num(p[1]) !== null; });
  }
  function show(c, v) { return c[2] ? f1(v) : String(Math.round(v)); }
  function ago(t, now) { var m = Math.max(0, Math.round((now - t) / 60)); return m < 90 ? m + ' min ago' : X.when(t, now); }
  function spark(pts, a, b, w) {
    if (!pts.length) return '';
    var v = pts.map(function (p) { return p[1]; }), lo = Math.min.apply(null, v), rng = Math.max.apply(null, v) - lo || 1, H = 34, Xf = scale(a, b, 2, w - 2);
    return '<svg class="UH_ch" viewBox="0 0 ' + w + ' ' + H + '" width="' + w + '" height="' + H + '" aria-hidden="true">' + line(pts, 14400, Xf, function (x) { return r1(3 + (lo + rng - x) / rng * (H - 6)); }, 'UH_sp') + '</svg>';
  }
  function tiles(d) {
    return CARDS.map(function (c, i) {
      var p = series(d, c), last = p[p.length - 1];
      if (!last) return '<button type="button" class="UH_tile" data-uh="sheet:' + i + '"><span class="UH_tn">' + c[0] + '</span><b>No data</b><span class="UH_tn">Last 24 hours</span></button>';
      var v = p.map(function (x) { return x[1]; });
      return '<button type="button" class="UH_tile" data-uh="sheet:' + i + '" aria-label="' + c[0] + ', ' + show(c, last[1]) + ' ' + c[1] + ', history"><span class="UH_tn">' + c[0] + '</span><b class="num">' + show(c, last[1]) + '<small> ' + c[1] + '</small></b>' + spark(p, d.now - DAY, d.now, 120) +
        '<span class="UH_tn">' + show(c, Math.min.apply(null, v)) + ' to ' + show(c, Math.max.apply(null, v)) + '</span><span class="UH_tn">' + ago(c[4] ? last[0] : Math.min(last[0] + 3600, d.now), d.now) + '</span></button>';
    }).join('');
  }
  function sheetHtml(d, i, w) {
    var c = CARDS[i], week = S.srange === '7', p = series(d, c, week), b = d.now, a = b - (week ? 7 : 1) * DAY, reports = !week && !!c[4];
    var head = '<div class="UH_hd"><h2 class="ttl" tabindex="-1" autofocus>' + c[0] + '</h2><button type="button" class="UH_x" data-uh="close" aria-label="Close">' + X.icon('x', 's24') + '</button></div>' + seg([['24 hours', 'srange:24', !week], ['7 days', 'srange:7', week]], 'Time range');
    if (!p.length) return head + '<p class="sub">No readings in this time.</p>';
    var v = p.map(function (x) { return x[1]; }), last = p[p.length - 1], H = 190, L = 40, R = 8, T = 14, B = 24, yr = yRange([p], [0, 1]), Xf = scale(a, b, L, w - R), Y = function (x) { return r1(T + (yr.hi - x) / (yr.hi - yr.lo) * (H - T - B)); };
    var o = clip(outings(d.doors, b), a, b).map(function (x) { return '<rect class="UH_out" x="' + Xf(x[0]) + '" y="' + T + '" width="' + r1(Xf(x[1]) - Xf(x[0])) + '" height="' + (H - T - B) + '"/>'; }).join('') + grid(Xf, Y, yr.ticks, L, w - R);
    if (week) for (var k = 0; k < 7; k++) { var t = dayStart(mn(b).k - 6 + k); if (t > a) o += '<text x="' + Xf(t) + '" y="' + (H - 5) + '">' + mn(t).date + '</text>'; }
    else o += hourLabels(Xf, a, b, 21600, H, T);
    o += line(p, 14400, Xf, Y, 'UH_lbed', reports) + (reports ? p.map(function (x) { return '<circle class="UH_pt" cx="' + Xf(x[0]) + '" cy="' + Y(x[1]) + '" r="1.6"/>'; }).join('') : '');
    var gap = 0; p.forEach(function (x, n) { if (n) gap = Math.max(gap, x[0] - p[n - 1][0]); });
    return head + '<div class="UH_big"><b class="num">' + show(c, last[1]) + ' ' + c[1] + '</b><span>' + ago(c[4] ? last[0] : Math.min(last[0] + 3600, b), b) + '</span></div>' + svg(w, H, c[0] + ', history', o) +
      '<ul class="UH_lg"><li><i class="UH_sw UH_sbed"></i>' + c[0] + '</li>' + (reports ? '<li><i class="UH_sw UH_sdot"></i>One report</li>' : '') + '<li><i class="UH_sw UH_saway"></i>Probably out</li></ul>' +
      tri([[show(c, Math.min.apply(null, v)), 'Lowest'], [show(c, Math.max.apply(null, v)), 'Highest'], [p.length, reports ? 'Reports' : 'Hours']]) +
      '<p class="sub">' + (reports ? 'Longest gap between reports: ' + Math.round(gap / 60) + ' min.' : 'One value for each hour.') + '</p>';
  }

  // ---- the cards
  function tri(a) { return '<div class="UN_tri">' + a.map(function (x) { return '<div><b class="num">' + X.esc(x[0]) + '</b><span>' + X.esc(x[1]) + '</span></div>'; }).join('') + '</div>'; }
  function seg(items, label) { return '<div class="UH_seg" role="group" aria-label="' + label + '">' + items.map(function (x) { return '<button type="button" data-uh="' + x[1] + '" aria-pressed="' + x[2] + '">' + x[0] + '</button>'; }).join('') + '</div>'; }
  function head(ic, tile, h, sub) { return '<div class="UN_hd"><span class="UN_sq UH_t-' + tile + '">' + X.icon(ic, 's24') + '</span><div><h3>' + h + '</h3><p class="sub">' + sub + '</p></div></div>'; }
  function card(label, body, cls) { return '<section class="card' + (cls ? ' ' + cls : '') + '" aria-label="' + label + '">' + body + '</section>'; }
  function listHead(h, sub) { return '<div class="UN_h"><h3>' + h + '</h3><p class="sub">' + sub + '</p></div>'; }
  function btn(ic, text, v, on) { return '<button type="button" class="btn btn-secondary btn-block" data-uh="' + v + '" aria-expanded="' + on + '">' + X.icon(ic) + X.esc(text) + '</button>'; }
  function legend(items) { return '<ul class="UH_lg">' + items.map(function (x) { return '<li><i class="UH_sw UH_s' + x[0] + '"></i>' + x[1] + (x[2] !== undefined ? '<b class="num">' + x[2] + '</b>' : '') + '</li>'; }).join('') + '</ul>'; }

  // what proves that the guest is out, or what was seen last
  function proofs(d, out) {
    var when = function (t) { return X.when(t, d.now); }, tv = arr(d.tv), kit = arr(d.kit), opens = arr(d.lock).filter(function (x) { return x[1] === 'open'; }), lk = opens[opens.length - 1];
    var kEnd = kit.length ? Math.max.apply(null, kit.map(function (x) { return x[1]; })) : null, li = function (ic, text, weak) { return '<li' + (weak ? ' class="UH_wk"' : '') + '>' + X.icon(ic) + '<span>' + X.esc(text) + '</span></li>'; };
    if (!out) {
      var m = arr(d.doors).filter(function (x) { return x[1] === 'main'; }).pop();
      var l = (m ? li('door', 'Main door: ' + (m[2] === 'open' ? 'opened ' : 'closed ') + when(m[0]), true) : '') + (lk ? li('lock', 'Lock: last entry ' + when(lk[0]), true) : '') + (kEnd ? li('walk', 'Kitchen: last movement ' + when(Math.min(kEnd, d.now)), true) : '');
      return { n: null, html: l ? '<ul class="UH_proof">' + l + '</ul>' : '' };
    }
    var a = out[0], lockOk = !lk || lk[0] <= a, kitOk = kEnd !== null && kEnd <= a + 300, seen = tv.filter(function (x) { return x[0] >= a; }), longest = seen.reduce(function (s, x) { return Math.max(s, x[1] - x[0]); }, 0);
    var html = li('check', 'Main door closed, then the gate: ' + when(a)) +
      li(lockOk ? 'check' : 'help', lockOk ? lk ? 'Lock: no entry since ' + when(lk[0]) : 'Lock: no entry in 48 hours' : 'Lock: an entry at ' + when(lk[0]), !lockOk) +
      li(kitOk ? 'check' : 'help', kEnd === null ? 'Kitchen: no readings' : kitOk ? 'Kitchen: no movement since ' + when(kEnd) : 'Kitchen: movement at ' + when(Math.min(kEnd, d.now)), !kitOk) +
      (seen.length ? li('help', 'TV sensor: ' + seen.length + (seen.length === 1 ? ' signal' : ' signals') + ', up to ' + Math.round(longest) + ' s. Weak sign, not counted.', true) : '');
    return { n: 1 + (lockOk ? 1 : 0) + (kitOk ? 1 : 0), html: '<ul class="UH_proof">' + html + '</ul>' };
  }
  // The live state wins. "Guest is probably out" only when the live answer, the kitchen and a fresh read all agree; a missing value is not agreement.
  // In a stay the server sends no live door time (only open or closed), so S.out also has the history read again after 1 minute.
  function liveAgrees(d, o, out) {
    var l = o.live || {}, z = l.zones || {}, m = l.main || {};
    return !S.fail && d.now - d.at <= OLD && [1, 2, 3, 4].every(function (k) { return z[k] === 'off'; }) && m.s === 'off' && !(m.at > out[0] + 10)
      && arr(d.kit).length > 0 && arr(d.kit).every(function (k) { return k[1] <= out[0] + 300; });
  }
  // the kitchen sensor does not see the bed well: a sleeping guest gives the same readings as an empty unit, so the words say "probably"
  function stateCard(d, o) {
    var outs = outings(d.doors, d.now), last = outs[outs.length - 1], out = last && last.open && o.inStay ? last : null, w = o.words;
    S.out = !!out;
    if (out && !liveAgrees(d, o, out)) return o.stat(w, o.tri);
    var p = proofs(d, out), x = p.html;
    if (out) {
      var bed = arr(d.bed).length ? d.bed[d.bed.length - 1][1] : null, od = near(col(d, 4), d.now);
      w = { tone: 'due', icon: 'logout', h: 'Guest is probably out', p: 'Main door and gate closed ' + X.when(out[0], d.now) + '. A sleeping guest does not show here.' };
      x += tri([[num(bed) === null ? 'No data' : f1(bed) + ' \u00b0C', 'At the bed'], [num(od) === null ? 'No data' : f1(od) + ' \u00b0C', 'Outside'], [p.n + ' of 3', 'Signs']]);
    } else x += o.tri;
    return o.stat(w, x);
  }
  function tempCard(d, w) {
    var ch = tempChart(d, w), last = function (l, i) { var p = arr(l).filter(function (x) { return num(x[i]) !== null; }).pop(); return p ? f1(p[i]) + '\u00b0' : '\u2013'; }, wk = S.range === '7', pk = ch.peak;
    var note = '';
    if (pk) { var k = near(d.k10, pk[0]), od = near(col(d, 4), pk[0]); note = '<p class="UH_tip"><b>' + X.esc(X.when(pk[0], d.now)) + '</b><span>Highest at the bed ' + f1(pk[1]) + '\u00b0' + (k === null ? '' : ' \u00b7 Kitchen ' + f1(k) + '\u00b0') + (od === null ? '' : ' \u00b7 Outside ' + f1(od) + '\u00b0') + '</span></p>'; }
    var first = arr(d.hours)[0];
    return card('Temperature', head('thermo', 'teal', 'Temperature', 'The bed is the room value.') + seg([['24 hours', 'range:24', !wk], ['7 days', 'range:7', wk]], 'Time range') +
      legend([['bed', 'Bed', last(d.bed, 1)], ['kit', 'Kitchen', last(d.k10, 1)], ['outl', 'Outside', last(arr(d.hours), 4)], ['fc', 'Forecast'], ['ac', 'Aircon runs, estimate'], ['away', 'Probably out']]) + ch.svg + note +
      '<p class="sub">' + (wk && first ? 'Recorded from ' + mn(first[0]).date + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][mn(first[0]).mon] + '. ' : '') + 'Outside is a city model, not a sensor.</p>', 'UH_card');
  }
  function presCard(d, w, hours) {
    var lk = arr(d.lock).filter(function (x) { return x[1] === 'open'; }).pop();
    return card('Who was here', head('door', 'plum', 'Who was here', 'Last ' + hours + ' hours, from the sensors.') + presChart(d, w, hours) + legend([['in', 'Inside'], ['away', 'Probably out'], ['door', 'Open'], ['lock', 'Lock entry'], ['tv', 'TV signal, weak']]) +
      '<p class="sub">' + (lk ? 'Last lock entry: ' + X.esc(X.when(lk[0], d.now) + ', ' + lk[2]) + '. ' : '') + 'The lock shows an entry from outside, not a leaving.</p>', 'UH_card');
  }
  function elecCard(d, w) {
    var rate = num(d.rate) > 0, pesos = rate && S.unit === 'php', slots = daySlots(d.days, d.now), n = slots.filter(function (s) { return s.row; }).length;
    var head_ = head('zap', 'orange', 'Electricity', 'The aircon has no meter: estimate.');
    if (!n) return card('Electricity', head_ + '<p class="sub">No day recorded yet.</p>', 'UH_card');
    var y = slots.length > 1 ? slots[slots.length - 2] : null, e = y && energy(y.row), m = pesos ? d.rate : 1, q = function (v) { return pesos ? '\u20b1' + Math.round(v * m) : f1(v); };
    var said = e && e.mid === null ? 'Yesterday: No estimate for the aircon. Plugs ' + q(e.plugs) + (pesos ? '' : ' kWh') + '. ' : e ? 'Yesterday: about ' + q(e.plugs + e.mid) + (pesos ? '' : ' kWh') + ' (' + q(e.plugs + e.lo) + ' to ' + q(e.plugs + e.hi) + '). Plugs ' + q(e.plugs) + (pesos ? '' : ' kWh') + (e.run === null ? '. ' : '. The aircon ran about ' + Math.round(e.run) + ' h, from commands and the dew point. ') : '';
    return card('Electricity', head_ + (rate ? seg([['kWh', 'unit:kwh', !pesos], ['Pesos', 'unit:php', pesos]], 'Unit') : '') + elecChart(d, w, pesos) + legend([['plug', 'Plugs, measured'], ['est', 'Aircon, estimate'], ['whisk', 'Low to high. The number is the middle.']]) +
      '<p class="sub">' + X.esc(said) + n + (n === 1 ? ' day' : ' days') + ' recorded. No house meter value yet.</p>', 'UH_card');
  }
  var CMD = { aircon_off: 'Aircon off', cool_25: 'Aircon on, 25\u00b0', cool_27: 'Aircon on, 27\u00b0', cool_28: 'Aircon on, 28\u00b0', purifier_on: 'Air purifier on', purifier_off: 'Air purifier off', exhaust_on: 'Exhaust on', exhaust_off: 'Exhaust off', lamp_on: 'Floor lamp on', lamp_off: 'Floor lamp off', tv_on: 'TV on', tv_off: 'TV off', kettle_on: 'Kettle plug on', kettle_off: 'Kettle plug off', stove_on: 'Stove on', stove_off: 'Stove off' };
  function rulesCard(d, all) {
    var l = arr(d.rules), rows = l.slice(0, all || S.rules ? (all && !S.rules ? 6 : 20) : 4).map(function (r) {
      var cmd = String(r[1] || ''), why = String(r[2] || '').replace(/guest (is )?out/i, 'guest is probably out'), k = num(r[3]), good = k !== null && (cmd.indexOf('cool') === 0 && k <= -0.5 || cmd === 'aircon_off' && k >= 0.5);
      var soon = k === null && /^(cool|aircon)/.test(cmd) && d.now - r[0] < 1500; // measured after 10 minutes, the server job and the app each add up to 5
      var pr = k === null ? '<span class="UN_v">' + X.icon('help') + (soon ? 'No proof yet' : 'No proof') + '</span>' : '<span class="UN_v' + (good ? ' UN_ok' : '') + '">' + X.icon(good ? 'check' : 'help') + 'Kitchen ' + (k > 0 ? '+' : '') + f1(k) + '\u00b0</span>';
      return '<div class="rowi"><span class="mid"><span class="t">' + X.esc(CMD[cmd] || cmd) + '</span><span class="s">' + X.esc(X.when(r[0], d.now) + (why ? ' \u00b7 ' + why.charAt(0).toUpperCase() + why.slice(1) : '')) + '</span></span>' + pr + '</div>';
    }).join('');
    return card('What the rules did', listHead('What the rules did', 'Each command, its reason and its proof.') + (rows || '<p class="sub UH_foot">No command recorded.</p>') +
      (l.length > 4 ? '<div class="UH_foot">' + btn('checks', S.rules ? 'Show fewer' : 'Show all ' + Math.min(20, l.length) + ' commands', 'rules', S.rules) + '</div>' : ''), 'list');
  }
  var HL = { 'Door lock': ['lock', 'gray'], 'Bedside sensor': ['thermo', 'teal'], 'Kitchen sensor': ['user', 'teal'], 'TV wall sensor': ['play', 'gray'], 'Air purifier': ['wind', 'teal'], 'Plugs (4 meters)': ['zap', 'teal'], 'Main door contact': ['door', 'plum'], 'Gate contact': ['gate', 'plum'], 'Lamp button': ['sun', 'gray'], 'Wall keys': ['switch', 'gray'] };
  // the door contacts report on a change only: none since the restart means we do not know that they work
  function notProven(d) {
    var rs = arr(d.restart), t = rs.length ? rs[rs.length - 1] : null, h = arr(d.health).filter(function (x) { return x[0] === 'Main door contact' || x[0] === 'Gate contact'; });
    return t && h.length && h.every(function (x) { return num(x[1]) === null || x[1] < t; }) ? t : null;
  }
  function healthCard(d) {
    var order = Object.keys(HL), l = arr(d.health).slice().sort(function (a, b) { return order.indexOf(a[0]) - order.indexOf(b[0]); }), open = S.health, t = notProven(d);
    var rows = (open ? l : l.slice(0, 4)).map(function (h) {
      var a = HL[h[0]] || ['wifi', 'gray'], at = num(h[1]), m = at === null ? null : Math.round((d.now - at) / 60), bt = num(h[2]);
      return '<div class="rowi"><span class="lead UN_g-' + a[1] + '">' + X.icon(a[0], 's24') + '</span><span class="mid"><span class="t">' + X.esc(h[0]) + '</span><span class="s">' + X.esc((m === null ? 'No report time' : m < 90 ? Math.max(0, m) + ' min ago' : 'No change since ' + X.when(at, d.now)) + (bt === null ? '' : ' \u00b7 battery ' + Math.round(bt) + '%')) + '</span></span></div>';
    }).join('');
    return card('Device health', listHead('Device health', 'The last report of each device.') + (t ? '<div class="UH_foot"><p class="UN_amber">' + X.icon('alert') + '<span>' + X.esc('Main door and gate contacts: no change since the restart (' + X.when(t, d.now) + '). Not proven alive.') + '</span></p></div>' : '') +
      (rows || '<p class="sub UH_foot">No report yet.</p>') + (l.length > 4 ? '<div class="UH_foot">' + btn('wifi', S.health ? 'Show fewer' : 'Show all ' + l.length + ' devices', 'health', S.health) + '</div>' : ''), 'list');
  }
  function sensorsCard(d) { return card('Sensors', '<div class="UN_h UH_h0"><h3>Sensors</h3><p class="sub">Tap a card to see its history.</p></div><div class="UH_tiles">' + tiles(d) + '</div>', 'UH_card UH_sens'); }

  // ---- the page
  // o: {inStay, words, tri, stat(words, inner), off, plan, now, width}. Returns the Unit tab; with no history yet, the tab as before plus one short card.
  function render(d, o) {
    var base = o.stat(o.words, o.tri) + o.off + o.plan;
    if (!d) return base + (S.off ? '' : note(S.fail ? 'History did not load.' : 'Loading history\u2026', S.fail));
    if (d.empty) return base + note('No history yet. It shows after the first readings arrive.');
    // two columns on a desktop: the app's box is 960 px, too narrow for the three columns of the mockup
    var wide = o.width >= 900, w = wide ? o.width - 308 - 14 - 32 : Math.max(260, Math.min(560, o.width - 32));
    d = Object.assign({}, d, { now: o.now }); // the clock of the page, so an old history looks old
    var old = num(d.at) !== null && o.now - d.at > OLD ? '<p class="UN_amber">' + X.icon('clock') + '<span>' + X.esc('History is old. Last reading ' + X.when(d.at, o.now) + '.') + '</span></p>' : '';
    if (old && (o.off || notProven(d))) old = '<p class="sub">' + X.esc('History is old. Last reading ' + X.when(d.at, o.now) + '.') + '</p>'; // one amber area on the page
    var plan = '<div class="UH_plan">' + btn('pin', S.plan ? 'Close the floor plan' : 'Open the floor plan', 'plan', S.plan) + '</div>' + (S.plan ? o.plan : '');
    var state = stateCard(d, o) + o.off + old;
    if (!wide) return state + tempCard(d, w) + presCard(d, w, 24) + elecCard(d, w) + rulesCard(d) + healthCard(d) + sensorsCard(d) + plan;
    return '<div class="UH_wide"><div>' + state + rulesCard(d, true) + healthCard(d) + '</div><div>' + tempCard(d, w) + presCard(d, w, 48) + elecCard(d, w) + '</div></div>' + sensorsCard(d) + plan;
  }
  function note(text, retry) { return card('History', '<p class="sub">' + X.esc(text) + '</p>' + (retry ? btn('refresh', 'Try again', 'retry', false) : ''), 'UH_card'); }

  // the charts have the width of their box: draw again when it changes (the shell widens it after the first draw on a desktop)
  var RO = null, BOX = null, WIDTH = 0;
  function unwatch() { if (RO) RO.disconnect(); RO = BOX = null; }
  function watch(box) {
    if (!box || box === BOX || !W.ResizeObserver) return;
    unwatch(); BOX = box; RO = new W.ResizeObserver(function () { if (box.clientWidth && box.clientWidth !== WIDTH) X.draw(); }); RO.observe(box);
  }
  function load(force) {
    if (S.busy || S.off || (!force && S.got && Date.now() - S.got < (S.out ? 60000 : AGAIN))) return Promise.resolve();
    var me = S; S.busy = true;
    var p; try { p = Promise.resolve(X.rpc('unit_history_v1', {})); } catch (e) { p = Promise.resolve({ error: e }); }
    return p.then(function (r) { return r; }, function (e) { return { error: e || {} }; }).then(function (r) {
      if (me !== S) return; S.busy = false; S.got = Date.now(); var d = r && r.data, er = r && r.error;
      if (er && /^(PGRST202|42883)$/.test(String(er.code)) || !er && d && d.ok === false) { S.off = true; S.d = null; }
      else if (!er && d && d.ok === true) { S.d = d; S.fail = false; }
      else S.fail = true;
      X.draw();
    });
  }
  function close() { var x = DLG; DLG = null; S.sheet = -1; if (x) { try { x.close(); } catch (e) { /* not open */ } if (x.parentNode) x.parentNode.removeChild(x); } }
  function fill() { if (!DLG || S.sheet < 0 || !S.d) return; var w = Math.max(260, Math.min(448, (W.innerWidth || 375) - 32)); DLG.innerHTML = sheetHtml(Object.assign({}, S.d, { now: Math.max(num(S.d.now) || 0, Date.now() / 1000) }), S.sheet, w); }
  function openSheet(i) {
    if (typeof document === 'undefined' || !S.d || !CARDS[i]) return;
    close(); var x = document.createElement('dialog'); if (!x.showModal) return;
    DLG = x; S.sheet = i; S.srange = '24'; x.className = 'sheet on UH_sheet'; x.setAttribute('aria-label', CARDS[i][0]);
    x.addEventListener('click', function (ev) {
      var b = ev.target.closest && ev.target.closest('[data-uh]');
      if (b) { var v = b.getAttribute('data-uh'); if (v === 'close') close(); else if (v.indexOf('srange:') === 0) { S.srange = v.slice(7); fill(); var n = x.querySelector('[data-uh="' + v + '"]'); if (n) n.focus(); } return; }
      if (ev.target === x) { var r = x.getBoundingClientRect(); if (ev.clientY < r.top || ev.clientY > r.bottom || ev.clientX < r.left || ev.clientX > r.right) close(); }
    });
    x.addEventListener('close', function () { if (DLG === x) { close(); } });
    fill(); document.body.appendChild(x); x.showModal();
  }
  function click(v) {
    var p = String(v || '').split(':');
    if (p[0] === 'range') S.range = p[1] === '7' ? '7' : '24';
    else if (p[0] === 'unit') S.unit = p[1] === 'php' ? 'php' : 'kwh';
    else if (p[0] === 'plan' || p[0] === 'rules' || p[0] === 'health') S[p[0]] = !S[p[0]];
    else if (p[0] === 'retry') { S.fail = false; load(true); }
    else if (p[0] === 'sheet') return openSheet(Number(p[1]));
    else return;
    X.draw();
  }

  W.UH_History = {
    page: function (x, o) { X = x; load(); watch(o.box); WIDTH = o.box ? o.box.clientWidth : 0; o.width = WIDTH || o.width || 375; return render(S.d, o); },
    click: click, close: function () { close(); unwatch(); },
    reset: function () { close(); unwatch(); S = blank(); },
    _t: { outings: outings, openings: openings, segments: segments, daySlots: daySlots, energy: energy, mn: mn, dayStart: dayStart, nice: nice, CARDS: CARDS,
      state: function () { return S; }, render: function (x, d, o) { X = x; return render(d, o); }, sheet: function (x, d, i, w, range) { X = x; S.srange = range || '24'; return sheetHtml(d, i, w); } }
  };
})();
