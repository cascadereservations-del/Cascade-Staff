/* Cascade Staff - the full weather screen (s82 lane W). Plain script, no build step, no chart library, no canvas.
   Mounted by the shell: W_Weather.mount(el, { client, demo, role, sub, navigate, toast, haptic }) and W_Weather.unmount().
   Data: the weather-proxy Edge Function through client.functions.invoke. The last good answer is kept in localStorage 'cs_w_wx'.
   Every top-level name carries the W_ prefix. Not built here: tides, typhoon tracking, phone-location mode. */
(function (root) {
  'use strict';

  var W_KEY = 'cs_w_wx';
  var W_FRESH_MS = 15 * 60000;          // refetch on return to the screen after this long
  var W_OLD_MS = 3 * 3600000;           // older than this shows "offline copy"
  var W_GUST_KPH = 62, W_RAIN_PCT = 70, W_HOURS_SHOWN = 24, W_LOOKAHEAD = 6;
  var W_LAT = 6.15, W_LNG = 125.19;     // the house to two decimals (s112: the server's default is Cascade, 6.1545, 125.1852); no pin is sent to Windy, never the phone's place
  var W_TIMEOUT_MS = 15000;             // a call that has not answered by then counts as failed
  var W_TAB_KEY = 'cs_w_tab';           // s112: only the last tab choice is kept; coordinates are never stored
  var W_GEO = { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 };
  var W_WHERE = { cascade: 'Cascade, Bria Homes', here: 'Near you (about 1 km)' };
  var W_PARTS = ['tabs', 'hero','alerts', 'hours', 'days', 'sun', 'map', 'src'];
  var W_HOUSE = { out: 12 * 60, inn: 14 * 60 }; // fallback turnover window, noon to 2:00 pm; the shell may pass opts.houseTimes
  var W_LAYERS = [['rain', 'Rain'], ['wind', 'Wind'], ['temp', 'Temp']];
  var W_SOURCES = { pirate_weather: 'PirateWeather', google_weather: 'Google Weather', open_meteo: 'Open-Meteo', google: 'Google Weather', demo: 'Sample data' };
  var W_COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  var W_DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  // ---------- small pure helpers ----------
  function W_esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function W_num(v) { if (v == null || v === '') return null; var n = Number(v); return isFinite(n) ? n : null; }
  function W_round(v) { var n = W_num(v); return n == null ? null : Math.round(n); }
  function W_pad(n) { return (n < 10 ? '0' : '') + n; }
  function W_manila(ms) { var d = new Date(ms + 8 * 3600000); return { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), dow: d.getUTCDay() }; }
  function W_clock(ms) { var p = W_manila(ms); return ((p.h % 12) || 12) + ':' + W_pad(p.mi) + (p.h < 12 ? ' am' : ' pm'); } // 3.11.0: 12-hour, "9:17 pm"
  function W_ampm(t) { return String(t == null ? '' : t).replace(/\s*([AP])\.?M\.?$/i, function (x, a) { return ' ' + a.toLowerCase() + 'm'; }); }
  function W_span(a, b) { var x = W_hourWord(a), y = W_hourWord(b); return (x.slice(-2) === y.slice(-2) ? x.slice(0, -3) : x) + ' to ' + y; } // "2 to 5 am", "11 pm to 2 am"
  function W_hourWord(ms) { var h = W_manila(ms).h; return ((h % 12) || 12) + (h < 12 ? ' am' : ' pm'); }
  function W_isDayHour(ms) { var h = W_manila(ms).h; return h >= 6 && h < 18; }
  function W_compass(deg) { var n = W_num(deg); return n == null ? '' : W_COMPASS[Math.round((((n % 360) + 360) % 360) / 22.5) % 16]; }

  /** Thresholds, one place. */
  function W_aqiWord(aqi) {
    var n = W_num(aqi); if (n == null) return null;
    if (n <= 50) return 'Good'; if (n <= 100) return 'Moderate'; if (n <= 150) return 'Poor for sensitive people';
    if (n <= 200) return 'Poor'; if (n <= 300) return 'Very poor'; return 'Hazardous';
  }
  function W_uvWord(uv) {
    var n = W_num(uv); if (n == null) return null;
    if (n <= 2) return 'Low'; if (n <= 5) return 'Moderate'; if (n <= 7) return 'High'; if (n <= 10) return 'Very high'; return 'Extreme';
  }
  /** A condition sentence to a WMO code, same reading as the server (used only when a payload carries no code). */
  function W_textToCode(desc) {
    var d = String(desc == null ? '' : desc).toLowerCase(); if (!d) return null;
    if (d.indexOf('thunder') >= 0 || d.indexOf('storm') >= 0) return 95;
    if (d.indexOf('drizzle') >= 0) return 51;
    if (d.indexOf('heavy rain') >= 0) return 65;
    if (d.indexOf('shower') >= 0) return 80;
    if (d.indexOf('rain') >= 0) return 63;
    if (d.indexOf('fog') >= 0 || d.indexOf('mist') >= 0) return 45;
    if (d.indexOf('mostly cloudy') >= 0 || d.indexOf('overcast') >= 0) return 3;
    if (d.indexOf('partly cloudy') >= 0) return 2;
    if (d.indexOf('mainly clear') >= 0 || d.indexOf('mostly clear') >= 0) return 1;
    if (d.indexOf('cloudy') >= 0) return 3;
    if (d.indexOf('clear') >= 0 || d.indexOf('sunny') >= 0) return 0;
    return null;
  }
  /** WMO code to a scene group. Wind turns clear or partly cloudy into 'windy'. */
  function W_group(code, wind, gust) {
    var c = W_num(code), g = 'neutral';
    if (c != null) {
      if (c === 0 || c === 1) g = 'clear'; else if (c === 2) g = 'partly'; else if (c === 3) g = 'overcast';
      else if (c >= 95) g = 'storm'; else if (c === 45 || c === 48) g = 'fog';
      else if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82)) g = 'rain'; else g = 'overcast';
    }
    if ((g === 'clear' || g === 'partly') && ((W_num(gust) || 0) >= 45 || (W_num(wind) || 0) >= 30)) g = 'windy';
    return g;
  }
  function W_groupWord(g) { return { clear: 'Clear', partly: 'Partly cloudy', overcast: 'Cloudy', rain: 'Rain', storm: 'Thunderstorm', fog: 'Fog', windy: 'Windy', neutral: 'Cloudy' }[g] || 'Cloudy'; }

  /** "5:47 AM" to minutes after midnight; null when unreadable. */
  function W_minutesOf(text) {
    var m = /^\s*(\d{1,2})(?::(\d{2}))?\s*([ap]m)?/i.exec(String(text == null ? '' : text)); if (!m || (m[2] == null && !m[3])) return null;
    var h = +m[1], mi = m[2] == null ? 0 : +m[2]; if (m[3]) { h = h % 12; if (m[3].toLowerCase() === 'pm') h += 12; }
    return h * 60 + mi;
  }
  function W_hhmm(text) { var m = /^(\d{1,2}):(\d{2})$/.exec(String(text || '')); return m ? (+m[1]) * 60 + (+m[2]) : null; }
  /** The house turnover window, as minutes after midnight (Manila). opts.houseTimes = { check_out:'12:00', check_in:'14:00' } when the shell has it. */
  function W_window(houseTimes) {
    var a = houseTimes && W_hhmm(houseTimes.check_out), b = houseTimes && W_hhmm(houseTimes.check_in);
    return a != null && b != null && b > a ? { out: a, inn: b } : W_HOUSE;
  }
  function W_inTurnover(nowMs, houseTimes) { var p = W_manila(nowMs), t = p.h * 60 + p.mi, w = W_window(houseTimes); return t >= w.out && t < w.inn; }

  // ---------- parse: any payload (new, or the old 12-hour / 5-day one) to one screen model; null when there is nothing to show ----------
  function W_parse(raw, nowMs, cacheAt) {
    if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch (e) { return null; } }
    var c = raw && raw.current; if (!c || typeof c !== 'object' || W_num(c.temp) == null) return null;
    var m = { raw: raw, temp: W_round(c.temp), feels: W_round(c.feels_like), desc: c.description ? String(c.description) : '', humidity: W_round(c.humidity),
      wind: W_round(c.wind_kph), gust: W_round(c.wind_gust_kph), windDir: W_num(c.wind_dir), uv: W_round(c.uv_index), uvLabel: c.uv_label ? String(c.uv_label) : null,
      pressure: W_round(c.pressure_mb), visibility: W_num(c.visibility), aqi: W_round(raw.aqi), hi: W_round(c.today_high), lo: W_round(c.today_low),
      sunrise: c.sunrise ? String(c.sunrise) : null, sunset: c.sunset ? String(c.sunset) : null, rainNow: W_round(c.rain_prob),
      source: raw.source ? String(raw.source) : null, hourlySource: raw.hourly_source ? String(raw.hourly_source) : null };
    m.here = !!(raw.place && raw.place.kind === 'here'); m.note = raw.note ? String(raw.note) : null; // s112: which place the server answered for
    m.code = W_num(c.code); if (m.code == null) m.code = W_num(raw.code); if (m.code == null) m.code = W_textToCode(m.desc);
    var fetched = Date.parse(raw.fetched_at || ''); m.fetchedMs = isFinite(fetched) ? fetched : (W_num(cacheAt) || nowMs);
    m.ageMs = Math.max(0, nowMs - m.fetchedMs); m.offlineCopy = m.ageMs > W_OLD_MS;
    // day or night: the server's flag, else sunrise / sunset, else 06:00 to 18:00
    if (typeof c.is_day === 'boolean') m.isDay = c.is_day;
    else { var rise = W_minutesOf(m.sunrise), set = W_minutesOf(m.sunset), p = W_manila(nowMs), t = p.h * 60 + p.mi; m.isDay = rise != null && set != null ? t >= rise && t < set : p.h >= 6 && p.h < 18; }
    // hours still ahead, soonest first, at most 24
    var hrs = [], rows = Array.isArray(raw.hourly) ? raw.hourly : [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i], ms = Date.parse(r && r.time); if (!isFinite(ms) || ms + 3600000 <= nowMs) continue;
      hrs.push({ ms: ms, pct: W_round(r.rain_chance_pct), temp: W_round(r.temp), code: W_num(r.code), mm: W_num(r.mm) });
    }
    hrs.sort(function (a, b) { return a.ms - b.ms; }); m.hours = hrs.slice(0, W_HOURS_SHOWN);
    m.nowMs = nowMs;
    var next = m.hours.slice(0, W_LOOKAHEAD), mx = null, thunderSoon = false;
    next.forEach(function (h) { if (h.pct != null && (mx == null || h.pct > mx)) mx = h.pct; if (h.code != null && h.code >= 95) thunderSoon = true; });
    m.rain6 = mx; m.thunderSoon = thunderSoon;
    // days
    var fc = Array.isArray(raw.forecast) ? raw.forecast : [], days = [], k, tp = W_manila(nowMs), todayMs = Date.parse(tp.y + '-' + W_pad(tp.mo) + '-' + W_pad(tp.d) + 'T00:00:00+08:00');
    for (k = 0; k < fc.length; k++) {
      var d = fc[k]; if (!d || W_num(d.high) == null || W_num(d.low) == null) continue;
      var dayMs = Date.parse(String(d.date || '') + 'T00:00:00+08:00');
      var diff = isFinite(dayMs) ? Math.round((dayMs - todayMs) / 86400000) : null;
      if (diff != null && diff < 0) continue; // a day that is over
      var label = diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : diff != null ? W_DOW[W_manila(dayMs).dow] : (d.label ? String(d.label) : '');
      days.push({ label: label, high: W_round(d.high), low: W_round(d.low), code: W_num(d.code) != null ? W_num(d.code) : W_textToCode(d.description), desc: d.description ? String(d.description) : '',
        rain: W_round(d.rain_prob), fh: W_round(d.feels_like_high), fl: W_round(d.feels_like_low), wind: W_round(d.wind_kph), gust: W_round(d.wind_gust_kph),
        uv: W_round(d.uv_index), uvLabel: d.uv_label ? String(d.uv_label) : null, sunrise: d.sunrise ? String(d.sunrise) : null, sunset: d.sunset ? String(d.sunset) : null });
    }
    m.days = days.slice(0, 7);
    var rw = raw.rain_watch; m.rainWatch = rw && isFinite(Date.parse(rw.from)) && isFinite(Date.parse(rw.to)) && Date.parse(rw.to) > nowMs ? { from: Date.parse(rw.from), to: Date.parse(rw.to), peak: W_round(rw.peak_pct) } : null;
    return m;
  }

  /** The alert lines: thunder, strong gusts, rain likely. Each has a kind, a glyph name and plain words. Calm voice, never colour alone. */
  function W_alerts(m, houseTimes) {
    var out = [];
    if (!m) return out;
    var live = !m.offlineCopy; // an old copy cannot say what the sky is doing now: only the hours still ahead count
    if (live && m.code != null && m.code >= 95) out.push({ kind: 'thunder', glyph: 'zap', text: 'Thunderstorms are nearby. It is safest to stay indoors and keep appliances unplugged.' });
    else if (m.thunderSoon) out.push({ kind: 'thunder', glyph: 'zap', text: 'Thunderstorms are possible in the next few hours. It is wise to stay close to shelter.' });
    if (live && m.gust != null && m.gust >= W_GUST_KPH) out.push({ kind: 'gust', glyph: 'alert', text: 'Strong gusts of ' + m.gust + ' km/h. Loose items outside are best secured.' });
    if (m.rain6 != null && m.rain6 >= W_RAIN_PCT) out.push({ kind: 'rain', glyph: 'rain', text: 'Rain is likely in the next 6 hours (' + m.rain6 + '%).' });
    var rainy = out.some(function (a) { return a.kind === 'rain' || a.kind === 'thunder'; }) || !!m.rainWatch;
    if (rainy && W_inTurnover(m.nowMs, houseTimes)) out.push({ kind: 'turnover', glyph: 'house', text: 'Close the windows and bring in anything drying outside before the rain.' });
    return out;
  }

  // ---------- the built-in sample (demo mode only): relative to the clock it is given, so it never looks old ----------
  function W_sample(nowMs, here) {
    var base = Math.floor(nowMs / 3600000) * 3600000, hours = [], i;
    for (i = 0; i < 30; i++) {
      var ms = base + i * 3600000, h = W_manila(ms).h, wet = i >= 5 && i <= 7;
      hours.push({ time: new Date(ms).toISOString(), rain_chance_pct: wet ? 70 + (i - 5) * 5 : (i % 5 === 0 ? 25 : 10), mm: wet ? 1.8 : 0, code: wet ? 63 : (h >= 6 && h < 18 ? 2 : 1), temp: Math.round(28 + 4 * Math.sin(((h - 9) / 24) * 2 * Math.PI)) });
    }
    var fc = [], codes = [2, 63, 3, 61, 2, 0, 80], hi = [32, 30, 31, 29, 32, 33, 31], lo = [25, 25, 25, 24, 25, 25, 24];
    for (i = 0; i < 7; i++) {
      var dm = nowMs + i * 86400000, p = W_manila(dm);
      fc.push({ date: p.y + '-' + W_pad(p.mo) + '-' + W_pad(p.d), label: i === 0 ? 'Today' : (i === 1 ? 'Tomorrow' : W_DOW[p.dow]), high: hi[i], low: lo[i], code: codes[i], description: W_groupWord(W_group(codes[i], 0, 0)),
        feels_like_high: hi[i] + 4, feels_like_low: lo[i] + 1, rain_prob: [40, 80, 30, 65, 20, 5, 55][i], wind_kph: 14 + i, wind_gust_kph: 28 + i, uv_index: [7, 5, 6, 4, 8, 9, 6][i], uv_label: W_uvWord([7, 5, 6, 4, 8, 9, 6][i]), sunrise: '5:47 AM', sunset: '5:51 PM' });
    }
    var rows = hours.slice(0, 24), wetRows = rows.filter(function (r) { return r.rain_chance_pct >= W_RAIN_PCT; });
    return { source: 'demo', hourly_source: 'demo', fetched_at: new Date(nowMs).toISOString(), code: 2, aqi: 42, location: 'General Santos City, PH',
      place: here ? { label: 'Near you', lat: here.lat, lon: here.lon, kind: 'here' } : { label: 'Cascade, Bria Homes, General Santos', lat: 6.1545, lon: 125.1852, kind: 'cascade' },
      current: { temp: 29, feels_like: 34, description: 'Partly cloudy', code: 2, is_day: W_isDayHour(nowMs), humidity: 78, wind_kph: 14, wind_gust_kph: 28, wind_dir: 70, uv_index: 7, uv_label: 'High', pressure_mb: 1009, visibility: 9.5,
        sunrise: '5:47 AM', sunset: '5:51 PM', today_high: 32, today_low: 25, rain_prob: 40 },
      hourly: hours, forecast: fc,
      rain_watch: wetRows.length ? { from: wetRows[0].time, to: new Date(Date.parse(wetRows[wetRows.length - 1].time) + 3600000).toISOString(), peak_pct: Math.max.apply(null, wetRows.map(function (r) { return r.rain_chance_pct; })) } : null };
  }

  // ---------- drawing ----------
  var W_CLOUD = 'M9 24.5a5.5 5.5 0 0 1-.4-11 7.5 7.5 0 0 1 14.6 1.6 4.7 4.7 0 0 1-.7 9.4z';
  function W_cloud(dx, dy, cls) { return '<path class="W_cloud ' + (cls || '') + '" transform="translate(' + dx + ' ' + dy + ')" d="' + W_CLOUD + '"/>'; }
  /** The picture for a group, on a 32 x 32 grid. Colours come from the W_ classes (tokens only). */
  function W_art(g, night) {
    var sun = '<circle class="W_sun" cx="16" cy="16" r="6"/><path class="W_ray" d="M16 3v3M16 26v3M3 16h3M26 16h3M6.8 6.8l2.1 2.1M23.1 23.1l2.1 2.1M25.2 6.8l-2.1 2.1M8.9 23.1l-2.1 2.1"/>';
    var moon = '<path class="W_moon" d="M21 4a12 12 0 1 0 8 20 10 10 0 0 1-8-20z"/>';
    var stars = '<circle class="W_star" cx="6" cy="7" r="1"/><circle class="W_star" cx="12" cy="3" r="1"/><circle class="W_star" cx="27" cy="12" r="1"/>';
    switch (g) {
      case 'clear': return night ? moon + stars : sun;
      case 'partly': return (night ? '<path class="W_moon" d="M14 3a7 7 0 1 0 6 11 6 6 0 0 1-6-11z"/>' : '<circle class="W_sun" cx="12" cy="11" r="5"/><path class="W_ray" d="M12 2v2M3 11h2M5.6 4.6l1.4 1.4M18.4 4.6L17 6"/>') + W_cloud(2, 3);
      case 'rain': return W_cloud(0, -4) + '<path class="W_drop" d="M11 24l-1.5 4M17 24l-1.5 4M23 24l-1.5 4"/>';
      case 'storm': return W_cloud(0, -5, 'W_dark') + '<path class="W_bolt" d="M17 17l-6 8h5l-2 6 8-10h-5z"/>';
      case 'fog': return W_cloud(0, -5) + '<path class="W_fogline" d="M5 23h22M9 28h14"/>';
      case 'windy': return (night ? moon : sun) + '<path class="W_gust" d="M3 22h16a3 3 0 1 1-3 3M3 27h9"/>';
      default: return W_cloud(6, -4, 'W_far') + W_cloud(0, 1);
    }
  }
  function W_svg(g, night, cls, label) { return '<svg class="W_ico ' + (cls || '') + '" viewBox="0 0 32 32" ' + (label ? 'role="img" aria-label="' + W_esc(label) + '"' : 'aria-hidden="true"') + ' focusable="false">' + W_art(g, night) + '</svg>'; }
  function W_glyph(name) { return typeof root.ICON === 'function' ? root.ICON(name, 's16') : ''; }

  function W_section(title, inner, id) { return '<section class="W_sec" aria-labelledby="' + id + '"><h2 class="A_label" id="' + id + '">' + W_esc(title) + '</h2>' + inner + '</section>'; }

  // 3.11.0 (board WeatherAfter): rain is said once on the screen, as a band in the card: the rain watch when there is one, else the next 6 hours when rain is likely
  function W_rainBand(m) {
    var rw = m.rainWatch, soon = m.rain6 != null && m.rain6 >= W_RAIN_PCT; if (!rw && !soon) return '';
    var pct = rw ? rw.peak : m.rain6;
    return '<div class="W_band" role="status"><span class="W_ag" aria-hidden="true">' + W_glyph('rain') + '</span><span><b>' + W_esc(rw ? 'Rain likely, ' + W_span(rw.from, rw.to) : 'Rain likely in the next 6 hours') + '</b>' + (pct != null ? '<span class="W_s">Up to ' + pct + '% chance</span>' : '') + '</span></div>';
  }
  function W_hero(m, S) {
    var g = W_group(m.code, m.wind, m.gust), tone = m.isDay ? 'day' : 'night', band = W_rainBand(m), facts = [], low = function (t) { t = String(t || ''); return t.charAt(0).toLowerCase() + t.slice(1); };
    var asOf = W_WHERE[m.here ? 'here' : 'cascade'] + ', as of ' + W_clock(m.fetchedMs) + (m.offlineCopy ? ', offline copy' : '');
    function fact(k, v, s) { facts.push('<div><span class="W_k">' + W_esc(k) + '</span><b class="W_v">' + W_esc(v) + '</b>' + s.filter(Boolean).map(function (x) { return '<span class="W_s">' + W_esc(x) + '</span>'; }).join('') + '</div>'); }
    if (m.humidity != null) fact('Humidity', m.humidity + '%', []);
    if (m.wind != null || m.gust != null) fact('Wind km/h', String(m.wind != null ? m.wind : '–'), [m.gust != null ? 'gusts ' + m.gust : '', m.wind != null && m.windDir != null ? 'from ' + W_compass(m.windDir) : '']);
    if (m.uv != null) fact('UV', String(m.uv), [low(m.uvLabel || W_uvWord(m.uv))]);
    if (m.aqi != null) fact('Air', String(m.aqi), [low(W_aqiWord(m.aqi))]);
    var hl = [m.feels != null ? 'Feels like ' + m.feels + '°' : '', m.hi != null && m.lo != null ? 'High ' + m.hi + '°, low ' + m.lo + '°' : '', !band && m.rain6 != null ? 'Rain next 6 hours ' + m.rain6 + '%' : ''].filter(Boolean).join('. ');
    return '<section class="card glass W_hero" data-tone="' + tone + '" data-group="' + g + '" aria-label="Weather now">' +
      '<div class="W_nowr"><div class="W_main"><span class="W_temp">' + m.temp + '°</span><span class="W_cond">' + W_esc(m.desc || W_groupWord(g)) + '</span>' + (hl ? '<span class="W_hl">' + W_esc(hl) + '</span>' : '') + '<span class="W_asof">' + W_esc(asOf) + '</span></div>' +
      '<div class="W_scene" aria-hidden="true">' + W_svg(g, !m.isDay, 'W_big') + '</div></div>' +
      (S.failed ? '<p class="W_note">Could not refresh. Showing the saved forecast.</p>' : '') +
      (S.tab === 'here' && !m.here ? '<p class="W_note">' + (m.note === 'here_limit' ? 'Near-you weather is used up for today; showing Cascade.' : 'The forecast near you is not available right now. Showing Cascade.') + '</p>' : '') +
      band + (facts.length ? '<div class="W_four">' + facts.join('') + '</div>' : '') + '</section>';
  }

  function W_alertBlock(m, houseTimes) {
    var list = W_alerts(m, houseTimes).filter(function (a) { return a.kind !== 'rain'; }), html = list.map(function (a) {
      return '<div class="W_alert W_' + a.kind + '" role="status"><span class="W_ag" aria-hidden="true">' + W_glyph(a.glyph) + '</span><span>' + W_esc(a.text) + '</span></div>';
    }).join('');
    return html ? '<div class="W_alerts">' + html + '</div>' : '';
  }

  function W_hoursBlock(m) {
    if (!m.hours.length) return '';
    var items = m.hours.map(function (h, i) {
      var g = W_group(h.code != null ? h.code : m.code, 0, 0);
      return '<li class="W_h"><span class="W_ht">' + (i === 0 && h.ms <= m.nowMs ? 'Now' : W_hourWord(h.ms)) + '</span>' + W_svg(g, !W_isDayHour(h.ms), '', W_groupWord(g)) + (h.temp != null ? '<span class="W_hd">' + h.temp + '°</span>' : '') +
        '<span class="W_hr' + (h.pct != null && h.pct >= 50 ? ' wet' : '') + '">' + (h.pct != null ? h.pct + '%' : '&nbsp;') + '</span></li>'; // s110: the chance of rain on every hour, not only from 20 percent
    }).join('');
    return W_section('Next 24 hours', '<div class="card glass W_stripcard"><ul class="W_strip" role="list" tabindex="0" aria-label="Next 24 hours, scroll sideways">' + items + '</ul></div>', 'W_t_hours');
  }

  function W_daysBlock(m, open) {
    if (!m.days.length) return '';
    var min = Math.min.apply(null, m.days.map(function (d) { return d.low; })), max = Math.max.apply(null, m.days.map(function (d) { return d.high; })), span = Math.max(1, max - min);
    var rows = m.days.map(function (d, i) {
      var g = W_group(d.code, 0, 0), on = !!open[i], more = [];
      if (d.fl != null && d.fh != null) more.push(['Feels like', d.fl + '° to ' + d.fh + '°']);
      if (d.wind != null) more.push(['Wind', d.wind + ' km/h']);
      if (d.gust != null) more.push(['Gusts', d.gust + ' km/h']);
      if (d.uv != null) more.push(['UV', d.uv + (d.uvLabel ? ' · ' + d.uvLabel : '')]);
      if (d.sunrise) more.push(['Sunrise', W_ampm(d.sunrise)]);
      if (d.sunset) more.push(['Sunset', W_ampm(d.sunset)]);
      var left = Math.round((d.low - min) / span * 100), wid = Math.max(6, Math.round((d.high - d.low) / span * 100));
      var main = '<span class="W_dn">' + W_esc(d.label) + '</span><span class="W_di">' + W_svg(g, false) + '<span class="W_dr">' + (d.rain != null ? d.rain + '%' : '&nbsp;') + '</span></span>' +
        '<span class="W_lo">' + d.low + '°</span><span class="W_bar" aria-hidden="true"><i style="left:' + left + '%;width:' + wid + '%"></i></span><span class="W_hi">' + d.high + '°</span>';
      var label = d.label + ', ' + W_groupWord(g) + ', low ' + d.low + ', high ' + d.high + (d.rain != null ? ', rain ' + d.rain + ' percent' : '');
      var btn = more.length ? '<button type="button" class="W_day" data-w-day="' + i + '" aria-expanded="' + on + '" aria-label="' + W_esc(label) + '">' + main + '</button>'
        : '<div class="W_day W_flat" role="group" aria-label="' + W_esc(label) + '">' + main + '</div>';
      var det = more.length ? '<dl class="W_more"' + (on ? '' : ' hidden') + '>' + more.map(function (r) { return '<div><dt>' + W_esc(r[0]) + '</dt><dd>' + W_esc(r[1]) + '</dd></div>'; }).join('') + '</dl>' : '';
      return '<li class="W_dli">' + btn + det + '</li>';
    }).join('');
    return W_section(m.days.length + ' days', '<div class="card glass W_dcard"><ul class="W_days" role="list">' + rows + '</ul></div>', 'W_t_days');
  }

  function W_sunBlock(m) {
    var rows = [];
    function row(k, v) { rows.push('<div><dt>' + W_esc(k) + '</dt><dd>' + W_esc(v) + '</dd></div>'); }
    if (m.sunrise) row('Sunrise', W_ampm(m.sunrise));
    if (m.sunset) row('Sunset', W_ampm(m.sunset));
    if (m.uv != null) row('UV index', m.uv + ' · ' + (m.uvLabel || W_uvWord(m.uv)));
    if (m.aqi != null) row('Air quality', m.aqi + ' · ' + W_aqiWord(m.aqi));
    if (m.pressure != null) row('Pressure', m.pressure + ' hPa');
    if (m.visibility != null) row('Visibility', m.visibility + ' km');
    return rows.length ? W_section('Sun and air', '<div class="card glass"><dl class="W_facts">' + rows.join('') + '</dl></div>', 'W_t_sun') : '';
  }

  function W_mapUrl(layer) {
    return 'https://embed.windy.com/embed2.html?lat=' + W_LAT + '&lon=' + W_LNG + '&zoom=8&level=surface&overlay=' + layer +
      '&product=ecmwf&menu=&message=true&calendar=now&pressure=&type=map&location=coordinates&detail=&metricWind=km%2Fh&metricTemp=%C2%B0C&radarRange=-1';
  }
  function W_mapBlock(S) {
    var btns = W_LAYERS.map(function (l) { return '<button type="button" class="chip W_layer" data-w-layer="' + l[0] + '" aria-pressed="' + (S.layer === l[0]) + '">' + l[1] + '</button>'; }).join('');
    var body = '<iframe class="W_map" title="Live weather map (Windy), ' + W_esc(S.layer) + '" src="' + W_esc(W_mapUrl(S.layer)) + '" loading="lazy" referrerpolicy="no-referrer" sandbox="allow-scripts allow-same-origin"></iframe>'; // owner 2026-10-27: no tap; it reloads on each visit (accepted data cost)
    return W_section('Live map', '<div class="card glass W_mapcard"><div class="W_layers" role="group" aria-label="Map layer">' + btns + '</div>' + body + '</div>', 'W_t_map');
  }

  function W_sourceBlock(m, S) {
    var src = W_SOURCES[m.source] || 'the weather service', parts = ['Forecast: ' + src];
    if (m.hourlySource && W_SOURCES[m.hourlySource] && W_SOURCES[m.hourlySource] !== src) parts.push('hourly: ' + W_SOURCES[m.hourlySource]);
    if (m.aqi != null && m.source !== 'demo') parts.push('air quality: Open-Meteo');
    return '<div class="W_src"><p class="help">' + W_esc(parts.join(' · ') + ' · as of ' + W_clock(m.fetchedMs) + (m.offlineCopy ? ' (offline copy)' : '')) + '</p>' +
      (S.demo ? '' : '<button type="button" class="btn btn-ghost" data-w-refresh="1"' + (S.busy ? ' disabled' : '') + '>' + (S.busy ? 'Refreshing' : 'Refresh') + '</button>') + '</div>';
  }

  /** s112: the two places, Cascade (the house, the default) and Here (the phone, asked only on a tap), and a line that says where. */
  function W_tabsBlock(S) {
    return '<div class="LC_seg" role="tablist" aria-label="Forecast place">' + [['cascade', 'Cascade'], ['here', 'Here']].map(function (t) {
      return '<button type="button" role="tab" data-w-tab="' + t[0] + '" aria-selected="' + (S.tab === t[0]) + '">' + t[1] + '</button>'; }).join('') +
      '</div>' + (S.model ? '' : '<p class="W_where help">' + W_esc(W_WHERE[S.tab]) + '</p>'); // 3.11.0: with a forecast the card itself says where and when
  }

  /** The screen in named parts. Each part is rewritten only when its markup changed, so the map, the focus and the announced alerts stay put. */
  function W_parts(S) {
    var m = S.model, o = {}, n; for (n = 0; n < W_PARTS.length; n++) o[W_PARTS[n]] = '';
    o.tabs = W_tabsBlock(S);
    if (S.tab === 'here' && (S.geoErr || S.locating) && !m) {
      o.hero = S.locating ? '<div class="card glass W_empty" role="status"><p class="sub">Finding your location.</p></div>'
        : '<div class="card glass W_empty" role="status"><p class="sub">' + ({ denied: 'Location is off for this app, so the forecast near you cannot be shown.', area: 'Near-you weather works inside the Philippines.' }[S.geoErr] || 'Your location could not be found just now.') +
          '</p><button type="button" class="btn btn-primary" data-w-tab="cascade">Use Cascade</button></div>';
      return o;
    }
    if (S.tab === 'here' && S.hereTap && !m) { // a remembered Here without a granted permission: one tap, never a prompt on open
      o.hero = '<div class="card glass W_empty" role="status"><p class="sub">The forecast near you needs your location.</p><button type="button" class="btn btn-primary" data-w-locate="1">Show weather near me</button></div>';
      return o;
    }
    if (!m) {
      o.hero = S.busy && !S.failed ? '<div class="card glass W_empty" role="status"><p class="sub">Loading the forecast.</p></div>'
        : '<div class="card glass W_empty" role="status"><p class="W_big2">No connection</p><p class="sub">The weather did not load. Check your connection and try again.</p><button type="button" class="btn btn-primary" data-w-retry="1">Try again</button></div>';
      return o;
    }
    o.hero = W_hero(m, S); o.alerts = W_alertBlock(m, S.houseTimes); o.hours = W_hoursBlock(m); o.days = W_daysBlock(m, S.open); o.sun = W_sunBlock(m); o.map = W_mapBlock(S); o.src = W_sourceBlock(m, S);
    return o;
  }
  function W_page(S) { var o = W_parts(S); return '<div class="W_wrap">' + W_PARTS.map(function (k) { return '<div class="W_part" data-w-part="' + k + '">' + o[k] + '</div>'; }).join('') + '</div>'; }

  // ---------- the screen ----------
  var W_S = null;
  function W_nowMs() { return Date.now(); }
  function W_store(fn) { try { return fn(root.localStorage); } catch (e) { return null; } }

  function W_render() {
    var S = W_S; if (!S || S.dead) return;
    S.model = S.raw ? W_parse(S.raw, W_nowMs(), S.cacheAt) : null;
    if (!S.built) { S.el.innerHTML = '<div class="W_wrap">' + W_PARTS.map(function (k) { return '<div class="W_part" data-w-part="' + k + '"></div>'; }).join('') + '</div>'; S.built = true; S.parts = {}; S.last = {}; }
    var o = W_parts(S);
    W_PARTS.forEach(function (k) {
      if (S.last[k] === o[k]) return;
      var node = S.parts[k] || (S.parts[k] = S.el.querySelector('[data-w-part="' + k + '"]')); if (!node) return;
      var strip = k === 'hours' && node.querySelector ? node.querySelector('.W_strip') : null, left = strip ? strip.scrollLeft : 0;
      node.innerHTML = o[k]; S.last[k] = o[k];
      if (left && node.querySelector) { var s2 = node.querySelector('.W_strip'); if (s2) s2.scrollLeft = left; }
    });
    if (S.focusSel) { var f = S.el.querySelector(S.focusSel); if (f && !f.disabled) { f.focus(); S.focusSel = null; } } // the tapped control was rewritten: give focus back
  }

  function W_load() {
    var S = W_S; if (!S || S.demo) return;
    if (!S.client || !S.client.functions || typeof S.client.functions.invoke !== 'function') { S.failed = true; W_render(); return; }
    if (S.busy) return;
    S.busy = true; W_render();
    var tok = S.req = (S.req || 0) + 1, timer = null;
    var done = function (ok, data, status) {
      if (W_S !== S || S.dead || S.req !== tok) return;
      S.req = tok + 1; if (timer) clearTimeout(timer);
      S.busy = false; S.lastTry = W_nowMs();
      if (ok && W_parse(data, W_nowMs())) {
        S.raw = typeof data === 'string' ? JSON.parse(data) : data; S.cacheAt = W_nowMs(); S.failed = false; S.lastOk = S.cacheAt;
        if (S.tab === 'cascade') W_store(function (ls) { ls.setItem(W_KEY, JSON.stringify({ at: S.cacheAt, j: S.raw })); }); // a Here answer stays in memory only
      } else { S.failed = true; if (S.tab === 'here' && status === 400 && !S.raw) S.geoErr = 'area'; }
      W_render();
      if (S.failed && S.raw && S.manual && S.toast) S.toast('Could not refresh. Showing the saved forecast.');
      S.manual = false;
    };
    var here = S.tab === 'here' && S.coords; // the rounded coordinates go only in this request body
    var p; try { p = Promise.resolve(here ? S.client.functions.invoke('weather-proxy', { body: { lat: S.coords.lat, lon: S.coords.lon } }) : S.client.functions.invoke('weather-proxy')); } catch (e) { p = Promise.reject(e); }
    timer = S.timer = setTimeout(function () { done(false); }, S.timeoutMs);
    p.then(function (r) { var cx = r && r.error && r.error.context; done(!!(r && !r.error && r.data), r && r.data, cx && cx.status); }, function () { done(false); });
  }

  function W_click(ev) {
    var S = W_S; if (!S || S.dead || !ev || !ev.target || !ev.target.closest) return;
    var t = ev.target.closest('[data-w-day],[data-w-layer],[data-w-retry],[data-w-refresh],[data-w-tab],[data-w-locate]'); if (!t) return;
    var v;
    if ((v = t.getAttribute('data-w-tab')) != null) { S.focusSel = '[data-w-tab="' + v + '"]'; S.picked = true; if (v !== 'here' && S.tab === 'cascade') W_load(); else W_setTab(v === 'here' ? 'here' : 'cascade'); } // a tap wins over the remembered-Here permission check still running
    else if ((v = t.getAttribute('data-w-day')) != null) {
      var on = S.open[+v] = !S.open[+v], more = t.nextElementSibling;
      if (t.setAttribute && more) { t.setAttribute('aria-expanded', String(on)); more.hidden = !on; S.last.days = W_daysBlock(S.model, S.open); } // in place: focus and scroll stay
      else W_render();
    }
    else if ((v = t.getAttribute('data-w-layer')) != null) { S.layer = v; S.focusSel = '[data-w-layer="' + v + '"]'; W_render(); }
    else if (t.getAttribute('data-w-retry') != null) { S.failed = false; W_load(); }
    else if (t.getAttribute('data-w-locate') != null) { S.focusSel = '[data-w-tab="here"]'; W_locate(); }
    else if (t.getAttribute('data-w-refresh') != null) { S.manual = true; S.focusSel = '[data-w-refresh="1"]'; W_load(); }
  }

  function W_keepTab(v) { if (W_S && !W_S.demo) W_store(function (ls) { ls.setItem(W_TAB_KEY, v); }); } // the demo stores nothing

  /** s112: switch place. Each tab keeps its own answer in memory; an answer still on its way for the other tab is dropped. */
  function W_setTab(tab, noAsk) {
    var S = W_S; if (!S || S.tab === tab) { if (S && tab === 'here' && (S.geoErr || S.hereTap)) W_locate(); return; }
    S.keep[S.tab] = { raw: S.raw, cacheAt: S.cacheAt, lastOk: S.lastOk, failed: S.failed };
    S.req = (S.req || 0) + 1; if (S.timer) clearTimeout(S.timer); S.busy = false; S.geoErr = null; S.locating = false; S.hereTap = false; S.geoTok = (S.geoTok || 0) + 1;
    var k = S.keep[tab] || {}; S.tab = tab; S.raw = k.raw || null; S.cacheAt = k.cacheAt || null; S.lastOk = k.lastOk || 0; S.failed = !!k.failed;
    if (tab === 'cascade') { W_keepTab('cascade'); W_render(); if (!S.demo && (!S.lastOk || W_nowMs() - S.lastOk >= W_FRESH_MS)) W_load(); return; }
    if (noAsk) { S.hereTap = true; W_render(); return; }
    W_locate();
  }
  /** Ask the phone where it is (only after a tap on Here, or when Here was the last choice and worked). Two decimals before anything else sees it. */
  function W_locate() {
    var S = W_S; if (!S || S.dead) return;
    var geo = S.geo, tok = S.geoTok = (S.geoTok || 0) + 1;
    S.geoErr = null; S.hereTap = false;
    if (!geo || typeof geo.getCurrentPosition !== 'function') { S.geoErr = 'unavailable'; W_render(); return; }
    S.locating = true; W_render();
    var live = function () { return W_S === S && !S.dead && S.geoTok === tok && S.tab === 'here'; };
    try {
      geo.getCurrentPosition(function (pos) {
        if (!live()) return;
        var c = pos && pos.coords, lat = c && W_num(c.latitude), lon = c && W_num(c.longitude);
        S.locating = false;
        if (lat == null || lon == null) { S.geoErr = 'unavailable'; W_render(); return; }
        S.coords = { lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 };
        W_keepTab('here');
        if (S.demo) { S.raw = W_sample(W_nowMs(), S.coords); S.cacheAt = W_nowMs(); W_render(); return; }
        W_load();
      }, function (err) {
        if (!live()) return;
        S.locating = false; S.geoErr = err && err.code === 1 ? 'denied' : 'unavailable'; // 2 unavailable, 3 timeout
        W_keepTab('cascade');
        W_render();
      }, W_GEO);
    } catch (e) { S.locating = false; S.geoErr = 'unavailable'; W_render(); }
  }

  function W_visible() {
    var S = W_S; if (!S || S.dead || S.demo || (root.document && root.document.hidden)) return;
    if (S.tab === 'here' && !S.coords) return; // no place yet: nothing to refresh, and never a silent location prompt
    if (!S.lastOk || W_nowMs() - S.lastOk >= W_FRESH_MS) W_load();
    else W_render(); // the clock moves: "as of", the hours still ahead
  }

  function mount(el, opts) {
    opts = opts || {}; unmount();
    var S = W_S = { el: el, client: opts.client || null, demo: !!opts.demo, toast: opts.toast || null, houseTimes: opts.houseTimes || null, timeoutMs: opts.timeoutMs > 0 ? opts.timeoutMs : W_TIMEOUT_MS, raw: null, cacheAt: null, failed: false, busy: false,
      open: {}, layer: 'rain', dead: false, lastOk: 0, model: null, manual: false, tab: 'cascade', keep: {}, coords: null, geoErr: null, locating: false };
    // the demo has no real GPS: CSDemo.geo answers with a made-up spot near the house
    S.geo = opts.geo || (S.demo ? root.CSDemo && root.CSDemo.geo : root.navigator && root.navigator.geolocation) || null;
    S.clickFn = W_click; el.addEventListener('click', S.clickFn);
    if (root.document && root.document.addEventListener) { S.visFn = W_visible; root.document.addEventListener('visibilitychange', S.visFn); }
    if (S.demo) { S.raw = W_sample(W_nowMs()); S.cacheAt = W_nowMs(); W_render(); return; } // the sample only: no network, no storage
    var c = W_store(function (ls) { return JSON.parse(ls.getItem(W_KEY) || 'null'); });
    if (c && c.j && W_parse(c.j, W_nowMs(), c.at)) { S.raw = c.j; S.cacheAt = W_num(c.at); }
    var here = W_store(function (ls) { return ls.getItem(W_TAB_KEY); }) === 'here'; // Here worked last time
    W_render(); if (!here) { W_load(); return; }
    // L1: locate on open only when the browser says the permission is granted; otherwise the Here tab waits for one tap (no prompt on open)
    var perms = opts.permissions || (root.navigator && root.navigator.permissions) || null, q;
    try { q = perms && typeof perms.query === 'function' ? Promise.resolve(perms.query({ name: 'geolocation' })) : Promise.resolve(null); } catch (e) { q = Promise.resolve(null); }
    q.then(function (r) { return r && r.state; }, function () { return null; }).then(function (st) { if (W_S === S && !S.dead && S.tab === 'cascade' && !S.busy && !S.picked) W_setTab('here', st !== 'granted'); });
  }
  function unmount() {
    var S = W_S; if (!S) return;
    S.dead = true; if (S.timer) clearTimeout(S.timer); try { S.el.removeEventListener('click', S.clickFn); } catch (e) { /* element already gone */ }
    if (S.visFn && root.document && root.document.removeEventListener) root.document.removeEventListener('visibilitychange', S.visFn);
    W_S = null;
  }

  var api = { mount: mount, unmount: unmount, lib: { parse: W_parse, alerts: W_alerts, sample: W_sample, group: W_group, aqiWord: W_aqiWord, uvWord: W_uvWord, textToCode: W_textToCode,
    compass: W_compass, inTurnover: W_inTurnover, mapUrl: W_mapUrl, page: W_page, KEY: W_KEY, TAB_KEY: W_TAB_KEY, GEO: W_GEO, GUST: W_GUST_KPH, RAIN: W_RAIN_PCT } };
  root.W_Weather = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
