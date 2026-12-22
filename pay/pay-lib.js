/* Cascade Staff - Payment Request pure helpers (SPEC-37 sections 7.A and 7.B). No DOM, no network.
   The server computes the money; everything here is display and request shaping. */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CSPay = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var MAX_EXTRA = 5000, MAX_LINES = 20;

  function peso(n) {
    var v = Math.round(Number(n) * 100) / 100;
    var s = (Math.abs(v) % 1 === 0 ? Math.abs(v).toFixed(0) : Math.abs(v).toFixed(2)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (v < 0 ? '-' : '') + '₱' + s;
  }
  function plain(n) { return peso(n).replace('₱', ''); } // 1,340 (the Telegram block uses bare numbers)
  function dateLabel(iso) { // 2026-10-02 -> Oct 2 Fri
    var a = String(iso).slice(0, 10).split('-'), d = new Date(Date.UTC(+a[0], +a[1] - 1, +a[2]));
    return MONTHS[+a[1] - 1] + ' ' + +a[2] + ' ' + DAYS[d.getUTCDay()];
  }
  function shortDate(iso) { var a = String(iso).slice(0, 10).split('-'); return MONTHS[+a[1] - 1] + ' ' + +a[2]; }
  function typeLabel(t) { return t === 'supplies' || t === 'laundry' ? 'Supplies run' : t === 'deep_clean' ? 'Deep clean' : t === 'mid_stay' ? 'Mid-stay clean' : 'Turnover'; }
  function round2(n) { return Math.round(Number(n) * 100) / 100; }

  // An extra the staff member typed: description 3-500 characters, amount above 0 and up to 5,000.
  function parseExtra(e) {
    var d = String((e && e.description) || '').trim(), a = round2(String((e && e.amount) == null ? '' : e.amount).replace(/,/g, ''));
    if (d.length < 3 || d.length > 500) return null;
    if (!(a > 0) || a > MAX_EXTRA) return null;
    return { description: d, amount: a, receipt: !!(e && (e.receipt || e.receipt_path || e.file)), receipt_path: (e && e.receipt_path) || null };
  }
  function sessionAmount(s, transportOn) { return round2(Number(s.base) + (transportOn && s.transport != null ? Number(s.transport) : 0)); }

  // sel = { sessions: {id: {on, transport}}, claims: {id: bool}, extras: [{description, amount, receipt_path?}] }
  function chosen(cands, sel) {
    sel = sel || {};
    var sessions = ((cands && cands.sessions) || []).filter(function (s) { return sel.sessions && sel.sessions[s.id] && sel.sessions[s.id].on; })
      .map(function (s) { var on = !!sel.sessions[s.id].transport && s.transport != null; return { s: s, transport: on, amount: sessionAmount(s, on) }; });
    var claims = ((cands && cands.claims) || []).filter(function (c) { return sel.claims && sel.claims[c.id]; });
    var extras = ((sel.extras) || []).map(parseExtra).filter(Boolean);
    // s94: pay ahead - a checkout with no report yet, keyed by its date. cands.advance = [{checkout_date, guest, base, transport}]
    var advance = ((cands && cands.advance) || []).filter(function (a) { return sel.advance && sel.advance[a.checkout_date] && sel.advance[a.checkout_date].on; })
      .map(function (a) { var on = !!sel.advance[a.checkout_date].transport && a.transport != null; return { a: a, transport: on, amount: round2(Number(a.base) + (on ? Number(a.transport) : 0)) }; });
    return { sessions: sessions, claims: claims, extras: extras, advance: advance };
  }
  function advanceBody(ch) { return ch.advance.map(function (x) { return { checkout_date: x.a.checkout_date, transport: x.transport }; }); }
  function computeTotal(cands, sel) {
    var c = chosen(cands, sel), t = 0;
    c.sessions.forEach(function (x) { t += x.amount; });
    c.claims.forEach(function (x) { t += Number(x.amount); });
    c.extras.forEach(function (x) { t += x.amount; });
    c.advance.forEach(function (x) { t += x.amount; });
    return round2(t);
  }
  function lineCount(cands, sel) { var c = chosen(cands, sel); return c.sessions.length + c.claims.length + c.extras.length + c.advance.length; }

  // The body of POST /functions/v1/notify-cleaner-payment (SPEC-37 5.2). receiptPaths maps extra index -> uploaded path.
  function buildPayload(cands, sel, key, receiptPaths) {
    var c = chosen(cands, sel);
    var body = {
      sessions: c.sessions.map(function (x) { return { id: x.s.id, transport: x.transport }; }),
      claim_ids: c.claims.map(function (x) { return x.id; }),
      extras: c.extras.map(function (x, i) {
        var o = { description: x.description, amount: x.amount };
        var p = (receiptPaths && receiptPaths[i]) || x.receipt_path; if (p) o.receipt_path = p;
        return o;
      }),
      idempotency_key: key
    }, adv = advanceBody(c); // s99d: check-outs with no report yet; absent for an older server unless she ticked one
    if (cands && (cands.role === 'supplies' || cands.role === 'laundry')) return { sessions: c.sessions.map(function (x) { return { id: x.s.id }; }), idempotency_key: key }; // 3.9.0 (contract change 9): supplies sends its runs only; claims, extras and advance are refused
    if (adv.length) body.advance = adv;
    return body;
  }

  // The cleaner's own shape (SPEC-37 section 6): a heading, one line per clean, Other expenses, Total. Bare numbers, as in the cleaner's message.
  function reviewBlock(cands, sel) {
    var c = chosen(cands, sel), lines = [], total = computeTotal(cands, sel);
    if (c.sessions.length || c.advance.length) {
      lines.push('Cleaning services');
      c.sessions.forEach(function (x) {
        var guest = x.s.guest ? ' (' + x.s.guest + ')' : '';
        var tail = x.transport ? ' (' + plain(x.s.base) + ' + ' + plain(x.s.transport) + ' transport)' : '';
        lines.push(dateLabel(x.s.date) + guest + ' = ' + plain(x.amount) + tail);
      });
      c.advance.forEach(function (x) {
        lines.push(dateLabel(x.a.checkout_date) + ' = ' + plain(x.amount) + (x.transport ? ' (' + plain(x.a.base) + ' + ' + plain(x.a.transport) + ' transport)' : '') + ' · no report yet');
      });
    }
    if (c.claims.length || c.extras.length) {
      lines.push('Other expenses');
      c.claims.forEach(function (x) { lines.push(x.description + ' = ' + plain(x.amount) + (x.receipt === true ? ' · receipt below' : x.receipt === false ? ' · no receipt' : '')); });
      c.extras.forEach(function (x) { lines.push(x.description + ' = ' + plain(x.amount) + (x.receipt ? ' · receipt below' : ' · no receipt')); });
    }
    lines.push('Total: ' + peso(total));
    return { lines: lines, text: lines.join('\n'), total: total };
  }

  // A key names ONE submission: it is kept across retries of a send that failed (so a double tap or a bad signal never makes two
  // requests) and dropped once the server says ok, so the next request is a new submission, not a replay of the last. A changed
  // selection is not a retry either, so it gets a new key. Receipt paths are not part of the selection (they upload under the key).
  function newKey(cryptoObj) {
    var c = cryptoObj || (typeof crypto !== 'undefined' ? crypto : null);
    if (c && c.randomUUID) return c.randomUUID();
    var b = new Uint8Array(16); if (c && c.getRandomValues) c.getRandomValues(b); else for (var i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var h = Array.prototype.map.call(b, function (x) { return (x < 16 ? '0' : '') + x.toString(16); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }

  // The key is also written to sessionStorage under the selection signature (try/catch, it may be missing or throw): a reload after a
  // lost reply, then the same lines entered again, must not make a second request. Spent on ok (settle); extras-only requests have no
  // session or claim for the server to refuse the second time, so the key is their only guard. storage: pass null to turn it off.
  var STORE_KEY = 'cs-pay-inflight';
  function keyKeeper(cryptoObj, storage) {
    var key = null, sig = null;
    var st = storage;
    if (st === undefined) { try { st = typeof sessionStorage !== 'undefined' ? sessionStorage : null; } catch (e) { st = null; } }
    function read() { try { var m = st && JSON.parse(st.getItem(STORE_KEY) || '{}'); return m && typeof m === 'object' ? m : {}; } catch (e) { return {}; } }
    function write(m) { try { if (st) st.setItem(STORE_KEY, JSON.stringify(m)); } catch (e) { /* no storage: the in-memory key still guards this page */ } }
    return {
      forSelection: function (cands, sel) {
        var c = chosen(cands, sel);
        var s = JSON.stringify([c.sessions.map(function (x) { return [x.s.id, x.transport]; }), c.claims.map(function (x) { return x.id; }),
          c.extras.map(function (x) { return [x.description, x.amount]; }), c.advance.map(function (x) { return [x.a.checkout_date, x.transport]; })]);
        if (!key || s !== sig) {
          var m = read();
          key = typeof m[s] === 'string' && m[s] ? m[s] : newKey(cryptoObj); sig = s;
          m[s] = key; write(m);
        }
        return key;
      },
      settle: function (res) {
        // card_failed and key_cancelled: the server has cancelled this submission for good, so the same key can never be sent again
        if (res && (res.ok || res.reason === 'card_failed' || res.reason === 'key_cancelled')) { var m = read(); if (sig) delete m[sig]; write(m); key = null; sig = null; } // sent (or already sent): the key is spent
      }
    };
  }

  // The words after a send (SPEC-37 7.A). ok -> {ok:true, refresh:false}; the two taken reasons ask for a refreshed list.
  // replay:true means the server already had this submission: say "already sent" with the ORIGINAL ref, never a fresh success.
  function resultMessage(res) {
    if (res && res.ok && res.replay) return { ok: true, replay: true, refresh: false, text: 'This request was already sent, so nothing new was made. Finance has it for ' + peso(res.total) + ' (Ref ' + String(res.ref || '').replace(/^CASCADE-/, '') + '). You will see it in OPS when it is paid.' };
    if (res && res.ok) return { ok: true, refresh: false, text: 'Sent. Finance has your request for ' + peso(res.total) + ' (Ref ' + String(res.ref || '').replace(/^CASCADE-/, '') + '). You will see it in OPS when it is paid.' };
    var r = (res && res.reason) || 'unknown';
    if (r === 'session_taken' || r === 'claim_taken') return { ok: false, refresh: true, text: 'One of these was already sent or paid. The list is refreshed - check and send again.' };
    if (r === 'advance_taken') return { ok: false, refresh: true, text: 'One of these check-outs is already in another request. The list is refreshed - check and send again.' };
    if (r === 'advance_not_owed') return { ok: false, refresh: true, text: 'One of these check-outs is no longer waiting for a report. The list is refreshed - check and send again.' };
    if (r === 'no_rate') return { ok: false, refresh: false, text: 'There is no pay rate set yet for one of these check-outs, so nothing was sent. ' + ((typeof window !== 'undefined' && window.CS && window.CS.N_ask) ? window.CS.N_ask('Tell') : 'Tell the owner.') };
    if (r === 'transport_not_allowed') return { ok: false, refresh: false, text: 'Transport cannot be added to one of these check-outs. Switch it off and send again.' };
    if (r === 'card_failed' || r === 'key_cancelled') return { ok: false, refresh: true, kept: true, text: 'Finance could not be reached, so nothing was sent. Your list is refreshed - check and send again in a few minutes.' };
    if (r === 'too_many_lines') return { ok: false, refresh: false, text: 'A request holds up to ' + MAX_LINES + ' lines. Send the older ones first, then make a second request.' };
    if (r === 'offline') return { ok: false, refresh: false, text: 'No connection, so nothing was sent. Try again when you have signal.' };
    return { ok: false, refresh: false, text: 'Nothing was sent (' + r + '). ' + ((typeof window !== 'undefined' && window.CS && window.CS.N_ask) ? window.CS.N_ask('Tell') : 'Tell the owner.') };
  }
  function requestStatus(r) {
    if (!r) return { label: '', tone: 'neutral' };
    if (r.status === 'paid') return { label: 'Paid ' + (r.paid_at ? shortDate(r.paid_at) : ''), tone: 'ok' };
    if (r.status === 'cancelled') return { label: 'Cancelled', tone: 'neutral' };
    if (r.status === 'paying') return { label: 'Being paid', tone: 'info' };
    return { label: 'Waiting for payment', tone: 'warn' };
  }

  // Photo size for the receipt upload: longest side 1600 px, never enlarged. The server caps a file at 5 MB.
  function fitSize(w, h, max) {
    max = max || 1600; var k = Math.min(1, max / Math.max(w, h));
    return { w: Math.round(w * k), h: Math.round(h * k) };
  }
  // s127: the payment screenshot, shared by the staff pay page and the bills screen. A picture goes down to a JPEG of 1600 px at most, is sent to upload-photo, and the server's own
  // path and sha256 come back ({path, sha256}). o: {net (fetch), url, key, token, propertyId, fileName}. Errors: 'image', 'blob', 'upload', 'nosha'.
  function toJpegBlob(file) { return PF_shrink(file, { quality: 0.85 }); }
  // v7 streamline: the one shrink for every photo path. The picture is drawn on a canvas with the longest side at most o.max (1600 px), never enlarged, and
  // re-encoded as a JPEG (which also drops location data). o: {max, quality (each screen keeps its own), white (fill white first, so a transparent PNG
  // does not turn black, and never under 1 px), as ('blob' (default) or 'base64'), win}. Rejects with Error('image') or Error('blob'); PF_err words both.
  function PF_shrink(file, o) {
    o = o || {}; var W = o.win || (typeof window !== 'undefined' ? window : self), max = o.max || 1600;
    return new Promise(function (res, rej) {
      var u = W.URL.createObjectURL(file), img = new W.Image();
      img.onload = function () { W.URL.revokeObjectURL(u); res(img); }; img.onerror = function () { W.URL.revokeObjectURL(u); rej(new Error('image')); }; img.src = u;
    }).then(function (img) {
      var w = img.naturalWidth, h = img.naturalHeight, z, cv = W.document.createElement('canvas'), cx;
      if (o.white) { var k = Math.min(1, max / Math.max(w, h, 1)); z = { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) }; } else z = fitSize(w, h, max);
      cv.width = z.w; cv.height = z.h; cx = cv.getContext('2d');
      if (o.white) { cx.fillStyle = '#FFFFFF'; cx.fillRect(0, 0, z.w, z.h); }
      cx.drawImage(img, 0, 0, z.w, z.h);
      if (o.as === 'base64') return { base64: cv.toDataURL('image/jpeg', o.quality).replace(/^data:[^,]*,/, ''), mime: 'image/jpeg' };
      return new Promise(function (res, rej) { cv.toBlob(function (bl) { bl ? res(bl) : rej(new Error('blob')); }, 'image/jpeg', o.quality); });
    });
  }
  function uploadPhoto(file, o) {
    return toJpegBlob(file).then(function (blob) {
      return o.net(o.url + '/functions/v1/upload-photo', { method: 'POST', headers: { Authorization: 'Bearer ' + o.token, apikey: o.key, 'Content-Type': 'image/jpeg', 'x-cascade-file-name': o.fileName || 'payment-proof.jpg', 'x-cascade-property-id': o.propertyId, 'x-cascade-submission-id': newKey() }, body: blob })
        .then(function (r) { return r.json(); }).then(function (j) { if (!j || !j.ok || !j.path) throw new Error('upload'); if (!j.sha256) throw new Error('nosha'); return { path: j.path, sha256: j.sha256 }; });
    });
  }

  // ---- PF_ (v7 streamline): the one shared payment-proof and photo pieces. Mark as Paid, Bills and Add payment pick, check and read a proof with these;
  // the expense, supply, meter and ID screens take the picker and the error words. One set of error words for every photo path.
  var PF_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'], PF_IMAGES = ['image/jpeg', 'image/png', 'image/webp'], PF_MAX = 10 * 1024 * 1024;
  var PF_WORDS = {
    none: 'No file picked.', empty: 'That file is empty.', type: 'Only a JPEG, PNG, WebP photo or a PDF.', type_image: 'Only a JPEG, PNG or WebP photo.',
    size: 'That file is over 10 MB. Send a smaller photo or a screenshot.', open: 'That file could not be opened.', image: 'That picture could not be opened. Take it again.',
    upload: 'The photo could not be sent. Check the connection and try again.'
  };
  // '' when the file may go up, else the words to show. o: {types (default PF_TYPES), max (bytes, default 10 MB)}. The server checks again.
  function PF_check(f, o) {
    o = o || {}; var types = o.types || PF_TYPES, max = o.max || PF_MAX;
    if (!f) return PF_WORDS.none;
    if (types.indexOf(f.type) < 0) return types.indexOf('application/pdf') < 0 ? PF_WORDS.type_image : PF_WORDS.type;
    if (!(f.size > 0)) return PF_WORDS.empty;
    if (f.size > max) return PF_WORDS.size;
    return '';
  }
  // The words for an error code from toJpegBlob or uploadPhoto ('image', 'blob', 'upload', 'nosha') or PF_check's own; an unknown code gets the upload words.
  function PF_err(code) { return code === 'image' || code === 'blob' ? PF_WORDS.image : PF_WORDS[code] || PF_WORDS.upload; }
  // The camera-or-library button pair is CS.PF_pickPair in lib.js (every page loads lib.js, not every page loads this file).
  // Read a payment screenshot with the staff-payment-proof edge function, the call pattern of record/R_payments.js: parameters in headers (x-mode plus ids),
  // the picture as the raw body with its own Content-Type. Resolves, never throws: {ok:true, read:{amount, reference, date, channel}|null, note, prior:[...]} or {ok:false, code}.
  // code 'unsupported' means this server does not know the mode yet (invalid_mode, or a 404 for the function): the caller says nothing and the admin types the values.
  function PF_read(client, mode, ids, file, ms) {
    if (!client || !client.functions || typeof client.functions.invoke !== 'function') return Promise.resolve({ ok: false, code: 'network' });
    var h = { 'x-mode': mode }; Object.keys(ids || {}).forEach(function (k) { if (ids[k]) h[k] = String(ids[k]); });
    var opts = { headers: h }; if (file && file.blob) { h['Content-Type'] = file.mime; opts.body = file.blob; }
    var done = false;
    return new Promise(function (resolve) {
      var fin = function (r) { if (done) return; done = true; clearTimeout(t); resolve(r); }, t = setTimeout(function () { fin({ ok: false, code: 'network' }); }, ms || 30000);
      var code = function (e) { var c = e && e.context; if (e && e.context && e.context.status === 404) return Promise.resolve('unsupported');
        if (!c || typeof c.json !== 'function') return Promise.resolve(''); return Promise.resolve().then(function () { return c.json(); }).then(function (j) { return j && typeof j.error === 'string' ? j.error : ''; }, function () { return ''; }); };
      try {
        Promise.resolve(client.functions.invoke('staff-payment-proof', opts)).then(function (r) {
          r = r || {};
          if (r.error) return code(r.error).then(function (c) { fin({ ok: false, code: c === 'invalid_mode' ? 'unsupported' : c || 'network' }); });
          var d = r.data; if (!d || d.ok !== true) { fin({ ok: false, code: (d && d.error) === 'invalid_mode' ? 'unsupported' : (d && d.error) || 'bad_answer' }); return; }
          fin({ ok: true, read: d.read ? PF_fields(d.read) : null, note: d.note || '', prior: Object.prototype.toString.call(d.prior_use) === '[object Array]' ? d.prior_use.filter(function (x) { return x && typeof x === 'object'; }) : [] });
        }, function () { fin({ ok: false, code: 'network' }); });
      } catch (e) { fin({ ok: false, code: 'network' }); }
    });
  }
  function PF_fields(d) { // every unknown stays null, never 0
    var n = d.amount === null || d.amount === undefined || d.amount === '' ? null : Number(d.amount), ref = d.reference == null ? '' : String(d.reference).replace(/^\s+|\s+$/g, '');
    return { amount: isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null, reference: ref ? ref.slice(0, 64) : null, date: /^\d{4}-\d{2}-\d{2}/.test(String(d.date || '')) ? String(d.date).slice(0, 10) : null, channel: d.channel ? String(d.channel).slice(0, 40) : null };
  }
  // Fill only the empty fields. form: the screen's own values; map: {formKey: readKey}. Returns the keys it filled (to label "From screenshot").
  function PF_fill(form, read, map) {
    var out = []; if (!form || !read) return out;
    Object.keys(map).forEach(function (k) {
      var v = read[map[k]]; if (v === null || v === undefined || v === '') return;
      if (String(form[k] == null ? '' : form[k]).replace(/\s/g, '') !== '') return;
      form[k] = typeof v === 'number' ? (v % 1 === 0 ? String(v) : v.toFixed(2)) : String(v); out.push(k);
    });
    return out;
  }
  // The reuse warning: the server's prior_use says the picture or the reference was seen on another payment. Words only; the server still refuses a reuse on save.
  function PF_priorWords(prior) {
    var x = prior && prior[0]; if (!x) return '';
    var on = x.ref ? ' on request ' + String(x.ref).slice(0, 20) : x.booking_id ? ' on booking DIR ' + String(x.booking_id).slice(0, 8).toUpperCase() : ' on another payment';
    return (x.match === 'reference' ? 'That reference was used before' : 'This screenshot was used before') + on + '. Check it is the screenshot of this payment.';
  }

  // ---- P_ (s82 lane P): the shared chrome of both pay pages, so they look like the rest of the app (F7). Strings only; the caller passes ICON and esc.
  // Badge counts and "I came from the app" travel in the URL hash the shell links with: pay/#tasks=2&cal=2 (a hash with either key means the link was the shell's).
  function P_hashCounts(hash) {
    var o = { tasks: 0, cal: 0 };
    String(hash || '').replace(/^#/, '').split('&').forEach(function (p) { var kv = p.split('='); if ((kv[0] === 'tasks' || kv[0] === 'cal') && /^\d{1,3}$/.test(kv[1] || '')) o[kv[0]] = +kv[1]; });
    return o;
  }
  function P_fromShell(hash) { return /(^#|&)(tasks|cal)=/.test(String(hash || '')); }
  // The pages send "no-referrer", so document.referrer is empty even from the app: the hash is the second witness.
  function P_backIsHistory(referrer, origin, hash, histLen) {
    if (!(histLen > 1)) return false;
    var r = String(referrer || ''), o = String(origin || '');
    return (!!o && !!r && (r === o || r.indexOf(o + '/') === 0)) || P_fromShell(hash);
  }
  // keys: CS.tabKeys(role) when the role is known (supplies has Today and Inventory only); left out, the standard five.
  function P_tabs(hash, ICON, esc, keys) {
    var n = P_hashCounts(hash);
    var all = { home: ['home', '../#home', 'Today', 'house', 0, ''], calendar: ['calendar', '../#calendar', 'Calendar', 'calendar', n.cal, ' warnings'], tasks: ['tasks', '../#tasks', 'Tasks', 'tasks', n.tasks, ' due'],
      stock: ['stock', '../#stock', 'Inventory', 'box', 0, ''], kpis: ['kpis', '../#kpis', 'KPIs', 'dash', 0, ''], more: ['more', '../#more', 'More', 'more', 0, ''] };
    var tabs = (keys && keys.length ? keys : ['home', 'calendar', 'tasks', 'kpis', 'more']).filter(function (k) { return all[k]; }).map(function (k) { return all[k]; });
    return tabs.map(function (t) {
      return '<a class="tab" href="' + t[1] + '"' + (t[0] === 'home' ? ' aria-current="page"' : '') + '><span class="ico">' + ICON(t[3], 's24') + '</span>' + esc(t[2]) +
        (t[4] ? '<span class="badge" aria-label="' + t[4] + t[5] + '">' + t[4] + '</span>' : '') + '</a>';
    }).join('');
  }
  // back: an in-page href (e.g. "#back") that the page handles itself; left out, Back is the app's home or the browser's Back (P_wireBack).
  function P_shell(title, inner, o) {
    o = o || {}; var ICON = o.icon, esc = o.esc;
    return '<header class="appbar"><a class="iconbtn" href="' + esc(o.back || '../#home') + '" aria-label="Back"' + (o.back ? '' : ' data-p-back="1"') + '>' + ICON('back', 's24') + '</a><h1 class="ttl">' + esc(title) + '</h1></header>' +
      '<div class="screen">' + inner + '</div><nav class="tabbar" aria-label="Primary">' + P_tabs(o.hash, ICON, esc, o.keys) + '</nav>';
  }
  function P_wireBack(win) {
    var d = win && win.document; if (!d || !d.addEventListener) return;
    d.addEventListener('click', function (ev) {
      var a = ev.target && ev.target.closest && ev.target.closest('a[data-p-back]');
      if (!a || ev.defaultPrevented) return; // a page that handled Back itself (inside a pay view) has already prevented it
      var l = win.location || {}, h = win.history || {};
      if (P_backIsHistory(d.referrer, l.origin, l.hash, h.length)) { ev.preventDefault(); h.back(); }
    });
  }
  function P_param(search, name) { var m = new RegExp('[?&]' + name + '=([^&#]*)').exec(String(search || '')); try { return m ? decodeURIComponent(m[1]) : ''; } catch (e) { return ''; } }
  function P_hash(win) { try { return (win && win.location && win.location.hash) || ''; } catch (e) { return ''; } }
  function P_plural(n, one, many) { return n + ' ' + (n === 1 ? one : many || one + 's'); }

  return {
    P_hashCounts: P_hashCounts, P_fromShell: P_fromShell, P_backIsHistory: P_backIsHistory, P_tabs: P_tabs, P_shell: P_shell, P_wireBack: P_wireBack, P_param: P_param, P_hash: P_hash, P_plural: P_plural,
    peso: peso, plain: plain, dateLabel: dateLabel, shortDate: shortDate, typeLabel: typeLabel, parseExtra: parseExtra, sessionAmount: sessionAmount,
    advanceBody: advanceBody, chosen: chosen, computeTotal: computeTotal, lineCount: lineCount, buildPayload: buildPayload, reviewBlock: reviewBlock, newKey: newKey, keyKeeper: keyKeeper,
    resultMessage: resultMessage, requestStatus: requestStatus, fitSize: fitSize, toJpegBlob: toJpegBlob, uploadPhoto: uploadPhoto,
    PF_TYPES: PF_TYPES, PF_IMAGES: PF_IMAGES, PF_WORDS: PF_WORDS, PF_check: PF_check, PF_err: PF_err, PF_shrink: PF_shrink, PF_read: PF_read, PF_fields: PF_fields, PF_fill: PF_fill, PF_priorWords: PF_priorWords,
    MAX_EXTRA: MAX_EXTRA, MAX_LINES: MAX_LINES
  };
});
