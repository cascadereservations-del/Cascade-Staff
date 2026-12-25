/* Cascade Staff (D-479 L3): Scan a receipt. Loaded on the first tap of "Scan a receipt" or "Mark received" in Expenses (expenses/E_expenses.js), never with the screen.
   One page at a time (pick, reading, check, saved, could not read, duplicate, mark received) and one small sheet for a single line. Nothing is saved until the person
   checks the lines. Writes only through the receipt_scan_* functions; the file goes to the ocr-receipt function (mode scan). The server is the real gate and the real maths.
   E_Scan.start(el, ctx) takes over el and returns { destroy }. ctx: { rpc, fn, pid, today, newKey, tell, buzz, online, prepare, now, draftId, exit, manual }.
   It needs window.E_Expenses (its lib: esc, peso, fmtDate, toC) and, for the pack text, window.I_Stock.lib.packSplit when Inventory is loaded (a copy is the fallback). Plain script, no build step. */
(function () {
  'use strict';
  var W = typeof window !== 'undefined' ? window : {};
  var METHODS = [['gcash', 'GCash'], ['bank', 'Bank'], ['cash', 'Cash'], ['card', 'Card']];
  var M = {
    drop: 'The connection dropped before an answer came. Tap again; a repeat is safe.', unclear: 'The server did not answer clearly. Check the list before you try again.',
    unread: 'This receipt could not be read. A task was opened so it is not lost.', limit: 'You have used today’s scans. Enter this one by hand, or scan again tomorrow.',
    big: 'That file is too big. Use a photo or a PDF up to 5 MB.', type: 'Use a JPG, PNG, WebP or PDF.', absent: 'Scanning is not available in this version of the app yet.',
    netRead: 'The connection dropped before the receipt was read. Try again.', openFail: 'The receipt was read but could not be opened. Tap Try again.',
    dup: 'This receipt is already saved, so it is not saved twice.', gone: 'This receipt is not open any more. Check the list.', method: 'Choose how you paid.', l4: 'The card number is the last 4 digits only, or leave it empty.',
    none: 'Every line is left out. Tick at least one line for Cascade.', forbidden: 'Your account is not allowed to do this.'
  };
  function L() { return W.E_Expenses.lib; }
  function esc(s) { return L().esc(s); }
  function peso(v) { return L().peso(v); }
  function ic(n, s) { try { return typeof W.ICON === 'function' ? (W.ICON(n, s || 's16') || '') : ''; } catch (e) { return ''; } }
  function num(v) { if (v === null || v === undefined || v === '') return null; var n = typeof v === 'number' ? v : Number(String(v).replace(/,/g, '')); return isFinite(n) ? n : null; }
  function fmt(n) { return String(Math.round(Number(n) * 100) / 100); }
  function cents(n) { return Math.round(Number(n) * 100); }
  function str(v) { return typeof v === 'string' && v.trim() !== '' ? v.trim() : null; }

  // ------------------------------------------------------------------------------------------------ pure helpers (tested)
  // The same split as Inventory's (stock/I_stock.js, D-479 L4): packSplit(31, 10) = {packs: 3, loose: 1}; null for no pack.
  function packSplit(q, p) {
    var f = W.I_Stock && W.I_Stock.lib && W.I_Stock.lib.packSplit; if (typeof f === 'function') return f(q, p);
    q = num(q); p = num(p); if (q == null || q < 0 || p == null || p <= 1) return null;
    var k = Math.floor(q / p + 1e-9), l = Math.round((q - k * p) * 100) / 100; if (l >= p) { k += 1; l = Math.round((l - p) * 100) / 100; } return { packs: k, loose: l };
  }
  function unitWord(n, u) { u = str(u) || 'unit'; return Number(n) === 1 || /s$/i.test(u) ? u : u + 's'; }
  // "5 packs of 7 = +35 sachets"; '' when the line is sold singly (pack size 1) or has no count.
  function packSum(packs, size, unit) {
    var p = num(packs), z = num(size); if (p == null || z == null || z <= 1 || p <= 0) return '';
    var units = Math.round(p * z * 100) / 100, sp = packSplit(units, z), whole = p === Math.floor(p);
    return (whole || !sp ? fmt(p) + (p === 1 ? ' pack' : ' packs') : sp.packs + (sp.packs === 1 ? ' pack' : ' packs') + (sp.loose ? ' + ' + fmt(sp.loose) : '')) + ' of ' + fmt(z) + ' = +' + fmt(units) + ' ' + unitWord(units, unit);
  }
  function supplies(cats) { var l = Array.isArray(cats) ? cats : [], i; for (i = 0; i < l.length; i++) if (/^supplies$/i.test(String(l[i] && l[i].name || ''))) return l[i].id; return l[0] ? l[0].id : null; }
  // The server's limits for a stock or new line (receipt_scan_post_v1), said before the call.
  function nameWords(v) { var n = String(v).trim().length; return n < 2 ? 'Give it a name, at least 2 letters.' : n > 80 ? 'Use a shorter name, 80 letters at most.' : ''; }
  function qtyWords(v, none) { var n = num(v); return !(n > 0) ? none : /^\d+(\.\d{1,4})?$/.test(String(n)) ? '' : 'Use no more than 4 decimal places.'; }
  var NO_PACKS = 'Enter how many came in, more than zero.', NO_SIZE = 'Enter the units in one pack, more than zero.';
  function lineWords(d) { return d.kind !== 'stock' && d.kind !== 'new' ? '' : (d.kind === 'new' && nameWords(d.new_name)) || qtyWords(d.packs, NO_PACKS) || qtyWords(d.size, NO_SIZE); }
  // One decision per receipt line. A matched line is a stock item; a line with only a Suggested item waits for a tap (kind null: never counted as saved); anything else starts as a new item.
  function decide(l, cats) {
    var it = l && l.item && l.item.id ? l.item : null, sg = !it && l && l.suggest_item && l.suggest_item.id ? l.suggest_item : null, per = it && Number(it.units_per_purchase) > 1 ? Number(it.units_per_purchase) : 1;
    var d = { kind: null, item_id: it ? it.id : null, item_name: it ? it.name : null, unit: it && str(it.unit) || 'pc', packs: num(l.qty) > 0 ? num(l.qty) : 1, size: num(l.pack_size) > 0 ? num(l.pack_size) : per,
      total: num(l.line_total), sugg: sg ? { id: sg.id, name: sg.name } : null, new_name: str(l.description) || '', cat_id: supplies(cats), remember: !!it && l.match_source !== 'alias' };
    if (it) d.kind = 'stock'; else if (!sg) d.kind = 'new';
    return d;
  }
  function decideAll(lines, cats) { return (lines || []).map(function (l) { return decide(l, cats); }); }
  // A line that blocks Save: no kind yet (Suggested, not confirmed), or no usable price.
  function needs(dec) {
    var out = []; dec.forEach(function (d, i) { if (d.kind === 'home') return; if (!d.kind || d.total == null || d.total < 0 || (d.kind === 'expense' && !(d.total > 0))) out.push(i); }); return out;
  }
  function counted(d) { return !!d.kind && d.kind !== 'home' && d.total != null; } // in the Cascade total and in the "n of m lines" count
  function sumCents(dec) { return dec.reduce(function (a, d) { return a + (counted(d) ? cents(d.total) : 0); }, 0); }
  function postLines(dec, lines) {
    return dec.map(function (d, i) {
      var no = lines[i].line_no, o = { line_no: no, kind: d.kind };
      if (d.kind === 'home') return o;
      o.line_total = Number(fmt(d.total));
      if (d.kind === 'stock' || d.kind === 'new') { o.packs = Number(d.packs); o.pack_size = Number(d.size); }
      if (d.kind === 'stock') { o.item_id = d.item_id; o.remember = !!d.remember; }
      if (d.kind === 'new') o.new_item = { name: String(d.new_name).trim(), unit: str(d.unit) || 'pc', category: 'Uncategorised' };
      if (d.kind === 'expense') o.category_id = d.cat_id;
      return o;
    });
  }
  function payment(st) { var o = { method: st.method || null, card_last4: st.method === 'card' && /^\d{4}$/.test(st.l4 || '') ? st.l4 : null }; if (!o.method) delete o.method; return o; }
  function lineLabel(d) {
    if (d.kind === 'home') return 'Home · left out'; if (d.kind === 'stock') return d.item_name || 'Stock item'; if (d.kind === 'new') return d.new_name || 'New item';
    if (d.kind === 'expense') return 'Expense only'; return d.sugg ? d.sugg.name + '?' : 'Choose what it is';
  }
  // The words for a refused save or receive. null for duplicate_receipt (its own page).
  function failWords(x, recv) {
    var c = x && x.error, n = x && x.line_no;
    if (c === 'bad_lines') return x.reason === 'controlled_item' ? 'Line ' + n + ' is a controlled item. Only an owner or admin can save it. ' + (recv ? 'Cancel this order and scan it again, or ask an owner or admin to mark it received.' : 'Count it as an expense only, or leave it out.') : x.reason === 'nothing_to_post' ? M.none : 'Line ' + n + ' could not be saved. Check it and try again.';
    if (c === 'bad_method') return M.method; if (c === 'bad_status') return 'This receipt was already saved or cancelled. Check the list.'; if (c === 'not_found') return M.gone; if (c === 'forbidden') return M.forbidden;
    return 'Nothing was saved. Check the details and try again.';
  }
  function readFail(r) {
    if (r.net) return M.netRead; var c = r.code;
    if (c === 'ocr_failed') return M.unread; if (c === 'daily_limit' || r.status === 429) return M.limit; if (c === 'file_too_large' || r.status === 413) return M.big; if (c === 'bad_type' || r.status === 400 || r.status === 415) return M.type;
    if (r.status === 404) return M.absent; if (r.status === 401 || r.status === 403) return M.forbidden; return 'The receipt could not be read just now. Try again.';
  }

  // ------------------------------------------------------------------------------------------------ the page
  function start(el, ctx) {
    var st = { ctx: ctx, page: 'pick', msg: '', draftId: null, draft: null, lines: [], cats: [], dec: [], paid: true, method: '', l4: '', key: null, busy: false, say: '', sh: null, result: null, auto: false, undone: false, waiting: false, decisions: null, retry: null, view: null, live: null, dead: false };
    var rpc = function (n, a) { return ctx.rpc(n, a); };

    function frame() {
      el.innerHTML = '<div class="RC_root"><div class="RC_live" role="status" aria-live="polite"></div><div class="RC_view"></div></div>';
      st.view = el.querySelector('.RC_view'); st.live = el.querySelector('.RC_live');
    }
    function render(focus) {
      if (st.dead) return; if (!st.view) frame();
      st.view.innerHTML = page() + (st.sh ? sheet() : '');
      if (st.live) st.live.textContent = st.say || '';
      if (focus) { try { var h = el.querySelector(focus === true ? '#RC_h' : focus); if (h && h.focus) h.focus(); } catch (e) { /* ok */ } }
    }
    function go(p, say) { st.page = p; if (p !== 'fail') st.msg = ''; st.say = say || ''; st.sh = null; render(true); }

    // ---- html pieces
    function band(em, t, s, big) { return '<div class="I_band I_hue_use"><button class="btn btn-ghost I_bk" type="button" data-s="back" aria-label="Back"><span aria-hidden="true">‹</span></button><div class="I_bandt"><h2 class="hd I_sht" id="RC_h" tabindex="-1">' + em + ' ' + esc(t) + '</h2><p class="I_bsub">' + esc(s) + '</p></div><span class="I_bigem" aria-hidden="true">' + big + '</span></div>'; }
    function btn(kind, g, t, act, extra) { return '<button class="btn btn-' + kind + '" type="button" data-s="' + act + '"' + (extra || '') + '>' + (g ? ic(g) : '') + esc(t) + '</button>'; }
    function msgBox() { return st.msg ? '<div class="errbox" role="alert">' + ic('alert') + '<span>' + esc(st.msg) + '</span></div>' : ''; }
    function card(t, s, body) { return '<section class="card glass A_card"><div><h3 class="hd RC_h">' + esc(t) + '</h3>' + (s ? '<p class="sub RC_s">' + esc(s) + '</p>' : '') + '</div>' + body + '</section>'; }
    function methodBlock(on) {
      var chips = '<div class="RC_4" role="group" aria-label="How you paid">' + METHODS.map(function (m) { return '<button class="btn btn-secondary I_pk" type="button" data-s="method" data-id="' + m[0] + '" aria-pressed="' + (st.method === m[0]) + '"' + (st.busy ? ' disabled' : '') + '>' + m[1] + '</button>'; }).join('') + '</div>';
      var l4 = st.method === 'card' ? '<div class="field"><label for="RC_l4">Card last 4 digits (optional)</label><div class="input"><input id="RC_l4" data-sf="l4" inputmode="numeric" maxlength="4" autocomplete="off" value="' + esc(st.l4) + '"' + (st.busy ? ' disabled' : '') + '></div></div>' : '';
      return on === false ? '' : '<div class="field"><label>How you paid</label>' + chips + '</div>' + l4;
    }
    function pill(k, g, t) { return '<span class="pill p-' + k + '">' + ic(g) + esc(t) + '</span>'; }

    // ---- pages
    function pagePick() {
      var pair = W.CS && W.CS.PF_pickPair ? W.CS.PF_pickPair({ cls: 'MN_photo', input: 'E_file', attr: 'data-s="file"', icon: function (n) { return ic(n, 's20'); }, accept: 'image/jpeg,image/png,image/webp', camera: 'Take a photo', library: 'Choose a file', libAccept: 'image/jpeg,image/png,image/webp,application/pdf', disabled: st.busy }) : '';
      return '<div class="I_sheet MN_page I_uf"><div class="I_uform I_hue_use MN_form">' + band('🧾', 'Scan a receipt', 'Photo or PDF · nothing is saved until you check it', '📷') + msgBox() + pair +
        '<p class="help">A photo or a PDF. One receipt each time.</p><div class="RC_how"><span>' + ic('checks') + 'Lines are matched to your stock items</span><span>' + ic('house') + 'You tick what was for Cascade</span><span>' + ic('wallet') + 'One expense for the receipt, with how you paid</span></div>' +
        btn('ghost', 'note', 'Enter it by hand instead', 'manual', ' style="width:100%"') + '</div></div>';
    }
    function pageReading() { return '<div class="I_sheet MN_page I_uf"><div class="I_uform I_hue_use">' + band('🧾', 'Scan a receipt', 'Reading the receipt…', '⏳') + '<div class="RC_read" aria-busy="true">Reading the receipt… up to half a minute.</div></div></div>'; }
    function pageFail() {
      return '<div class="I_sheet MN_page I_uf"><div class="I_uform I_hue_use">' + band('🧾', 'Scan a receipt', 'This one did not read', '⚠️') + '<div class="errbox" role="alert">' + ic('alert') + '<span>' + esc(st.msg) + '</span></div>' +
        '<div class="E_two RC_pair">' + btn('primary', 'camera', 'Try again', 'again') + btn('secondary', 'note', 'Enter by hand', 'manual') + '</div></div></div>';
    }
    function pageDup() {
      return '<div class="I_sheet MN_page I_uf"><div class="I_uform I_hue_use">' + band('🧾', 'Already saved', 'Same receipt as one in the books', '🔁') + '<div class="errbox" role="alert">' + ic('alert') + '<span>' + esc(M.dup) + '</span></div><div class="RC_pair2">' + btn('primary', 'back', 'Back to Expenses', 'back') + '</div></div></div>';
    }
    function lineRow(l, d, i) {
      var home = d.kind === 'home', pk = d.kind === 'stock' || d.kind === 'new' ? packSum(d.packs, d.size, d.unit) : '', sg = !d.kind && d.sugg;
      var p = d.kind === 'stock' ? (l.match_source === 'alias' || !d.sugg ? pill('ok', 'check', 'Matched') : '') : d.kind === 'new' ? pill('info', 'plus', 'New item') : d.kind === 'expense' ? pill('info', 'wallet', 'Expense only · ' + catName(d.cat_id)) : sg ? pill('warn', 'alert', 'Suggested · tap to confirm') : !d.kind ? pill('warn', 'alert', 'Tap to choose') : '';
      var q = !d.kind || (d.kind === 'new' && !(Number(d.size) > 1)) ? fmt(d.packs) : d.kind === 'stock' || d.kind === 'new' ? fmt(d.packs) + (Number(d.packs) === 1 ? ' pack' : ' packs') : '1';
      return '<div class="RC_ln' + (home ? ' RC_off' : !d.kind ? ' RC_wait' : '') + '"><button class="RC_tick" type="button" role="checkbox" aria-checked="' + (!home && !!d.kind) + '" aria-label="' + esc((home ? 'Home. Tick to count it for Cascade: ' : d.kind ? 'For Cascade. Untick to leave it out: ' : 'Not counted yet. Tick to accept the suggestion: ') + (l.description || 'line')) + '" data-s="tick" data-i="' + i + '"><span class="chk">' + ic('check') + '</span></button>' +
        '<button class="RC_body" type="button" data-s="line" data-i="' + i + '"><span class="RC_rc">' + esc(l.description || 'Line ' + (i + 1)) + '</span><span class="RC_it">' + esc(lineLabel(d)) + '</span>' + p + (pk ? '<span class="RC_pk">' + esc(pk) + '</span>' : '') + '</button>' +
        '<span class="RC_amt"><b>' + (d.total == null ? '—' : esc(peso(d.total))) + '</b><span>' + esc(home ? '' : q) + '</span></span></div>';
    }
    function catName(id) { var l = st.cats, i; for (i = 0; i < l.length; i++) if (l[i].id === id) return l[i].name; return 'Supplies'; }
    function pageReview() {
      var d0 = st.draft || {}, n = st.lines.length, inTot = st.dec.filter(counted).length, home = st.dec.filter(function (d) { return d.kind === 'home'; }).length, tot = sumCents(st.dec), rt = d0.total != null ? cents(d0.total) : null, need = needs(st.dec), mt = st.paid && !st.method;
      var h = '<div class="I_sheet MN_page I_uf"><div class="I_uform I_hue_use stack">' + band('🧾', st.paid === false ? 'Check the order' : 'Check the receipt', (str(d0.vendor) || 'Receipt') + ' · ' + L().fmtDate(d0.purchased_on) + ' · ' + n + (n === 1 ? ' line' : ' lines') + ' read', '<span class="RC_thumb">' + ic('image', 's24') + '</span>') + msgBox();
      var er = st.earlier && W.CS && W.CS.RM_earlier ? W.CS.RM_earlier(st.earlier) : null;
      if (er) h += '<div class="RC_amber" role="status">' + ic('alert') + '<span>' + esc('Already added? ' + er.why) + '<span class="RC_meta">' + esc([er.what, er.when].filter(Boolean).join(' · ')) + '</span></span></div>';
      h += card('For Cascade', inTot + ' of ' + n + ' lines' + (home ? ' · ' + home + ' home ' + (home === 1 ? 'line' : 'lines') + ' left out' : ''), '<div class="RC_big"><span class="E_num">' + esc(peso(tot / 100)) + '</span>' + (rt != null ? '<span class="RC_of">of ' + esc(peso(rt / 100)) + ' on the receipt</span>' : '') + '</div>' +
        '<div class="RC_paid"><button class="sw" type="button" role="switch" aria-checked="' + !!st.paid + '" data-s="paid"><i></i>' + (st.paid ? 'Paid' : 'Not paid yet') + '</button>' + (d0.card_last4 ? '<span class="RC_meta">Card ending ' + esc(d0.card_last4) + ' · read from the receipt</span>' : '') + '</div>' + (st.paid ? methodBlock() : ''));
      h += card('Lines', 'Tick what was for Cascade. Tap a line to change it.', '<div class="RC_list">' + st.lines.map(function (l, i) { return lineRow(l, st.dec[i], i); }).join('') + '</div>');
      if (need.length) h += '<div class="RC_amber" role="status">' + ic('alert') + '<span>' + need.length + (need.length === 1 ? ' line needs you: ' : ' lines need you: ') + esc(st.lines[need[0]].description || 'line ' + (need[0] + 1)) + '</span></div>';
      else if (rt != null && !home && st.lines.every(function (l) { return num(l.line_total) != null; }) && rt !== tot) h += '<p class="help RC_note" role="status">The lines add up to ' + esc(peso(tot / 100)) + ' and the receipt says ' + esc(peso(rt / 100)) + '. Check the prices.</p>';
      h += '<button class="btn btn-primary btn-block I_save" type="button" data-s="save"' + (need.length || st.busy || mt || tot === 0 ? ' disabled' : '') + (st.busy ? ' aria-busy="true"' : '') + '>' + ic(st.paid ? 'check' : 'clock') + esc(st.busy ? 'Saving…' : st.paid ? 'Save ' + peso(tot / 100) + ' for Cascade' : 'Save as waiting') + '</button>';
      h += mt && !need.length ? '<p class="help">Choose how you paid to save.</p>' : '';
      h += '<p class="help I_sfoot">' + (st.paid ? 'Undo for 15 minutes after saving' : 'Nothing goes into stock or the books until you tap Mark received.') + '</p>' + btn('secondary', 'x', 'Cancel', 'cancel', st.busy ? ' disabled' : '') + '</div></div>';
      return h;
    }
    function pageSaved() {
      var x = st.result || {}, d0 = st.draft || {}, v = str(d0.vendor) || 'Receipt', tot = x.stock_total != null || x.expense_total != null ? (Number(x.stock_total) || 0) + (Number(x.expense_total) || 0) : sumCents(st.dec) / 100;
      var inStock = st.dec.filter(function (d) { return d.kind === 'stock' || d.kind === 'new'; }), packs = inStock.map(function (d) { var s = packSum(d.packs, d.size, d.unit); return s ? (d.item_name || d.new_name) + ' ' + s.replace(/^.* = /, '') : ''; }).filter(Boolean);
      var h = '<div class="I_sheet MN_page I_uf"><div class="I_uform I_hue_use">' + band('🧾', st.undone ? 'Undone' : st.waiting ? 'Saved as waiting' : x.stock_txn_status === 'pending_review' ? 'Saved, needs review' : 'Saved', v, st.undone ? '↩️' : '✅');
      if (st.undone) h += '<div class="okbox RC_ok" role="status">' + ic('checks') + '<span>Undone. Stock and the books are back as they were.</span></div>';
      else if (st.waiting) h += '<div class="okbox RC_ok" role="status">' + ic('clock') + '<span>' + esc('Saved as waiting · ' + v + ' ' + peso(tot) + '. When it arrives, tap Mark received in Needs review.') + '</span></div>';
      else {
        h += '<div class="okbox RC_ok" role="status">' + ic(st.auto ? 'sparkles' : 'checks') + '<span>' + esc((st.auto ? 'Read and saved by itself · ' + v + ' ' + peso(tot) + ' · all ' + st.lines.length + (st.lines.length === 1 ? ' line' : ' lines') + ' matched' : 'Saved ' + peso(tot) + ' · ' + inStock.length + (inStock.length === 1 ? ' item' : ' items') + ' in stock') + (packs.length ? ' · ' + packs.join(', ') : '')) + '</span></div>';
        if (x.stock_txn_status === 'pending_review') h += '<div class="RC_amber" role="status">' + ic('alert') + '<span>Saved, needs review. The stock row waits in Needs review until it is counted.</span></div>';
      }
      h += msgBox() + '<div class="E_two RC_pair">' + (st.undone || st.waiting ? '' : btn('secondary', 'back', st.busy ? 'Undoing…' : 'Undo', 'undo', st.busy ? ' disabled' : '')) + btn('primary', 'check', 'Done', 'done', st.busy ? ' disabled' : '') + '</div>' + (st.undone || st.waiting ? '' : '<p class="help I_sfoot">Undo for 15 minutes after saving</p>') + '</div></div>';
      return h;
    }
    // Mark received: the waiting order's saved decisions, read only. How you paid is the one thing asked.
    function pageRecv() {
      var d0 = st.draft || {}, ds = Array.isArray(st.decisions) ? st.decisions : [], tot = ds.reduce(function (a, d) { return a + (d.kind !== 'home' && d.line_total != null ? cents(d.line_total) : 0); }, 0), mt = !st.method;
      var rows = ds.map(function (d) {
        var l = st.lines.filter(function (x) { return x.line_no === d.line_no; })[0] || {}, label = d.kind === 'home' ? 'Home · left out' : d.kind === 'stock' ? (l.item && l.item.name) || 'Stock item' : d.kind === 'new' ? (d.new_item && d.new_item.name) || 'New item' : 'Expense only', pk = d.kind === 'stock' || d.kind === 'new' ? packSum(d.packs, d.pack_size, l.item && l.item.unit || d.new_item && d.new_item.unit) : '';
        return '<div class="RC_ln' + (d.kind === 'home' ? ' RC_off' : '') + '"><span></span><span class="RC_body"><span class="RC_rc">' + esc(l.description || 'Line ' + d.line_no) + '</span><span class="RC_it">' + esc(label) + '</span>' + (pk ? '<span class="RC_pk">' + esc(pk) + '</span>' : '') + '</span><span class="RC_amt"><b>' + (d.kind === 'home' ? '' : esc(peso(d.line_total))) + '</b></span></div>';
      }).join('');
      return '<div class="I_sheet MN_page I_uf"><div class="I_uform I_hue_use stack">' + band('🛒', 'Mark received', (str(d0.vendor) || 'Order') + ' · ' + L().fmtDate(d0.purchased_on) + ' · ' + ds.length + (ds.length === 1 ? ' line' : ' lines'), '<span class="RC_thumb">' + ic('note', 's24') + '</span>') + msgBox() +
        card('When it arrives', 'The lines you checked are counted now.', '<div class="RC_big"><span class="E_num">' + esc(peso(tot / 100)) + '</span></div>' + methodBlock()) + card('Lines', '', '<div class="RC_list">' + rows + '</div>') +
        '<button class="btn btn-primary btn-block I_save" type="button" data-s="receive"' + (st.busy || mt ? ' disabled' : '') + '>' + ic('check') + esc(st.busy ? 'Saving…' : 'Mark received · ' + peso(tot / 100)) + '</button>' + (mt ? '<p class="help">Choose how you paid to save.</p>' : '') +
        '<div class="E_two RC_pair">' + btn('secondary', 'x', 'Cancel this order', 'cancel-order', st.busy ? ' disabled' : '') + btn('secondary', 'back', 'Back', 'back', st.busy ? ' disabled' : '') + '</div></div></div>';
    }
    function page() { return st.page === 'reading' ? pageReading() : st.page === 'fail' ? pageFail() : st.page === 'dup' ? pageDup() : st.page === 'review' ? pageReview() : st.page === 'saved' ? pageSaved() : st.page === 'recv' ? pageRecv() : pagePick(); }

    // ---- the one-line sheet
    function sheet() {
      var s = st.sh, l = st.lines[s.i], f = s.f, k = s.kind, e = s.errs || {}, opt = function (kind, g, t) { return '<button class="E_opt' + (k === kind ? ' RC_on' : '') + '" type="button" role="radio" aria-checked="' + (k === kind) + '" data-s="sh-kind" data-id="' + kind + '">' + ic(g, 's20') + esc(t) + '</button>'; };
      var d = st.dec[s.i], items = [], seen = {}; [l.item, l.suggest_item].forEach(function (x) { if (x && x.id && !seen[x.id]) { seen[x.id] = 1; items.push(x); } });
      var err = function (n) { return e[n] ? '<p class="err" role="alert">' + esc(e[n]) + '</p>' : ''; };
      var h = '<div class="E_scrim RC_scrim" data-s="sh-x" aria-hidden="true"></div><div class="E_sheet" role="dialog" aria-modal="true" aria-labelledby="RC_sh"><div class="E_grab" aria-hidden="true"></div><div class="E_sh"><h2 class="E_h" id="RC_sh" tabindex="-1">' + esc(l.description || 'Line ' + (s.i + 1)) + '</h2><button class="E_x" type="button" data-s="sh-x" aria-label="Close">' + ic('close', 's20') + '</button></div>';
      h += '<p class="E_sub">' + esc((l.line_total != null ? peso(l.line_total) + ' on the receipt' : 'No price read') + (l.qty != null ? ' · ' + fmt(l.qty) : '')) + '</p>';
      h += '<div class="RC_opts" role="radiogroup" aria-label="What is it?">' + (items.length ? opt('stock', 'box', 'It is a stock item') : '');
      if (k === 'stock' && items.length) h += '<div class="field RC_in"><label for="RC_item">Stock item</label><div class="input"><select id="RC_item" data-sf="item">' + items.map(function (x) { return '<option value="' + esc(x.id) + '"' + (f.item === x.id ? ' selected' : '') + '>' + esc(x.name) + (!l.item || x.id !== l.item.id ? ' (suggested)' : '') + '</option>'; }).join('') + '</select></div>' + err('item') + '</div>';
      h += opt('new', 'plus', 'Add it as a new item');
      if (k === 'new') h += '<div class="field RC_in"><label for="RC_nm">Item name</label><div class="input"><input id="RC_nm" data-sf="name" autocomplete="off" value="' + esc(f.name) + '"></div>' + err('name') + '</div><div class="field RC_in"><label for="RC_un">Counted in (unit)</label><div class="input"><input id="RC_un" data-sf="unit" autocomplete="off" value="' + esc(f.unit) + '"></div></div>';
      h += opt('expense', 'wallet', 'Expense only, no stock');
      if (k === 'expense') h += '<div class="field RC_in"><label for="RC_cat">Category</label><div class="input"><select id="RC_cat" data-sf="cat">' + st.cats.map(function (c) { return '<option value="' + esc(c.id) + '"' + (f.cat === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') + '</select></div></div>';
      h += opt('home', 'house', 'Home: leave it out') + '</div>';
      if (k === 'stock' || k === 'new') {
        h += '<div class="RC_qty"><span class="E_lbl" id="RC_ql">How many came in</span><div class="RC_step" role="group" aria-labelledby="RC_ql"><button type="button" data-s="qty-" aria-label="One less">' + ic('minus') + '</button><input id="RC_pk" data-sf="packs" inputmode="decimal" aria-label="Packs or pieces" value="' + esc(f.packs) + '"><button type="button" data-s="qty+" aria-label="One more">' + ic('plus') + '</button></div></div>' + err('packs');
        h += '<div class="field RC_in"><label for="RC_sz">Units in one pack (1 if sold singly)</label><div class="input"><input id="RC_sz" data-sf="size" inputmode="decimal" autocomplete="off" value="' + esc(f.size) + '"></div>' + err('size') + '</div><p class="E_sub RC_sum" data-sum="1">' + esc(packSum(f.packs, f.size, k === 'stock' ? (d.unit) : f.unit)) + '</p>';
      }
      if (k !== 'home') h += '<div class="field RC_in"><label for="RC_tt">Price for this line (PHP)</label><div class="input"><input id="RC_tt" data-sf="total" inputmode="decimal" autocomplete="off" value="' + esc(f.total) + '"></div>' + err('total') + '</div>';
      if (k === 'stock') h += '<button class="sw RC_sw" type="button" role="switch" aria-checked="' + !!f.remember + '" data-s="sh-rem"><i></i>Remember this name</button><p class="E_sub">Next time “' + esc(l.description || '') + '” fills in by itself.</p>';
      h += '<div class="E_two RC_pair">' + btn('primary', 'check', 'Use this', 'sh-ok', !k ? ' disabled' : '') + btn('secondary', 'back', 'Back', 'sh-x') + '</div></div>';
      return h;
    }
    // ticking a Suggested line is the same as confirming it in the sheet with its defaults
    function acceptSuggestion(d) { d.kind = 'stock'; d.item_id = d.sugg.id; d.item_name = d.sugg.name; d.remember = true; }
    function openSheet(i) {
      var d = st.dec[i], l = st.lines[i], kind = d.kind || (d.sugg ? 'stock' : 'new'); if (kind === 'stock' && !d.item_id && !d.sugg) kind = 'new';
      st.sh = { i: i, kind: kind, errs: {}, f: { item: d.item_id || (d.sugg && d.sugg.id) || '', name: d.new_name || l.description || '', unit: d.unit || 'pc', cat: d.cat_id, packs: fmt(d.packs), size: fmt(d.size), total: d.total == null ? '' : d.total.toFixed(2), remember: d.kind ? d.remember : true } };
      render('#RC_sh');
    }
    function applySheet() {
      var s = st.sh, f = s.f, k = s.kind, e = {}, l = st.lines[s.i], d = st.dec[s.i], o = { kind: k };
      if (k !== 'home') {
        var t = String(f.total).replace(/[,\s]|^(PHP|₱)/gi, ''); if (!/^\d+(\.\d{1,2})?$/.test(t)) e.total = 'Enter the price, up to two decimal places.'; else if (k === 'expense' && !(Number(t) > 0)) e.total = 'An expense needs a price above zero.'; else o.total = Number(t);
      }
      if (k === 'stock' || k === 'new') {
        var p = num(f.packs), z = num(f.size);
        var pw = qtyWords(f.packs, NO_PACKS), zw = qtyWords(f.size, NO_SIZE); if (pw) e.packs = pw; if (zw) e.size = zw;
        o.packs = p; o.size = z;
      }
      if (k === 'stock') { if (!f.item) e.item = 'Choose the stock item.'; var it = [l.item, l.suggest_item].filter(function (x) { return x && x.id === f.item; })[0]; if (it) { o.item_id = it.id; o.item_name = it.name; o.unit = str(l.item && l.item.id === it.id && l.item.unit) || d.unit || 'pc'; } o.remember = !!f.remember; }
      if (k === 'new') { var nw = nameWords(f.name); if (nw) e.name = nw; o.new_name = String(f.name).trim(); o.unit = str(f.unit) || 'pc'; }
      if (k === 'expense') o.cat_id = f.cat;
      if (Object.keys(e).length) { s.errs = e; render(); return; }
      Object.keys(o).forEach(function (key) { d[key] = o[key]; }); st.sh = null; st.say = 'Line changed.'; render();
    }

    // ---- loading a draft, then the actions
    // Does it look like something already in stock? Only a note above the lines: the person decides. No answer means no note.
    function askEarlier() {
      var id = st.draftId; st.earlier = null;
      rpc('receipt_lookalike_v1', { p_draft_id: id }).then(function (res) { var x = res && res.data; if (st.dead || st.draftId !== id || st.page !== 'review' || !x || !x.earlier) return; st.earlier = x.earlier; st.say = 'This may already be in stock.'; render(); });
    }
    function loadDraft(id) {
      st.busy = false; st.page = 'reading'; st.say = 'Opening the receipt.'; render(true);
      rpc('receipt_scan_read_v1', { p_draft_id: id }).then(function (res) {
        if (st.dead) return; var x = res && res.data;
        if (res.error || !x || x.ok === false) { st.retry = id; st.msg = x && x.error === 'not_found' ? M.gone : M.openFail; st.page = 'fail'; st.say = st.msg; render(true); return; }
        st.draftId = id; st.draft = x.draft || {}; st.lines = Array.isArray(x.lines) ? x.lines : []; st.cats = Array.isArray(x.categories) ? x.categories : []; st.decisions = x.decisions;
        st.paid = st.draft.paid !== false; st.method = st.draft.payment_method || ''; st.l4 = st.draft.card_last4 || ''; st.key = ctx.newKey('scan-post');
        var s = st.draft.status;
        if (s === 'scan_waiting') { st.paid = true; go('recv', 'Check the order.'); return; }
        if (s === 'scan_posted') { go('dup', M.dup); return; }
        if (s === 'scan_review') { st.dec = decideAll(st.lines, st.cats); go('review', 'Check the receipt.'); askEarlier(); return; }
        st.msg = M.gone; go('fail', M.gone);
      });
    }
    function scan(file) {
      if (st.busy) return; st.busy = true; st.page = 'reading'; st.say = 'Reading the receipt.'; render(true);
      Promise.resolve(ctx.prepare(file)).then(function (p) {
        if (st.dead) return;
        if (!p || !p.ok) { st.busy = false; st.page = 'pick'; st.msg = (p && p.msg) || M.type; st.say = st.msg; render(true); return; }
        return ctx.fn('ocr-receipt', { mode: 'scan', file_base64: p.img.base64, mime_type: p.mime }).then(function (r) {
          if (st.dead) return; st.busy = false; var d = r.data || {};
          if (r.ok && d.draft_id) {
            st.auto = !!d.auto_saved; st.savedAt = ctx.now(); st.result = d.post || null; st.waiting = false; st.undone = false;
            return rpc('receipt_scan_read_v1', { p_draft_id: d.draft_id }).then(function (res) {
              if (st.dead) return; var x = res && res.data;
              if (res.error || !x || x.ok === false) { st.retry = d.draft_id; st.msg = M.openFail; st.page = 'fail'; st.say = st.msg; render(true); return; }
              st.draftId = d.draft_id; st.draft = x.draft || {}; st.lines = Array.isArray(x.lines) ? x.lines : []; st.cats = Array.isArray(x.categories) ? x.categories : []; st.dec = decideAll(st.lines, st.cats);
              st.paid = st.draft.paid !== false; st.method = st.draft.payment_method || ''; st.l4 = st.draft.card_last4 || ''; st.key = ctx.newKey('scan-post');
              if (st.auto) { ctx.buzz('success'); go('saved', 'Read and saved by itself.'); } else { go('review', 'Check the receipt.'); askEarlier(); }
            });
          }
          if (r.code === 'duplicate_receipt') { if (d.draft_id) loadDraft(d.draft_id); else go('dup', M.dup); return; } // a 409 with a draft id: resume it (review, waiting) or say it is saved (posted)
          st.msg = readFail(r); st.retry = null; go('fail', st.msg);
        });
      }, function () { st.busy = false; st.page = 'pick'; st.msg = M.type; render(true); });
    }
    function finish(res, label) { // the result of a post or a receive
      st.busy = false; var x = res && res.data;
      if (res.error) { st.msg = /failed to fetch|timeout|network|load failed/i.test(String(res.error.message || res.error)) ? M.drop : M.unclear; st.say = st.msg; render(); return; } // the same key stays: a repeat is safe
      if (x && x.ok === false) { st.key = ctx.newKey('scan-post'); if (x.error === 'duplicate_receipt') { go('dup', M.dup); return; } st.msg = failWords(x, st.page === 'recv'); st.say = st.msg; render(); return; }
      st.savedAt = ctx.now(); st.result = x || {}; st.waiting = label === 'wait'; st.undone = false; ctx.buzz('success'); go('saved', label === 'wait' ? 'Saved as waiting.' : 'Saved.');
    }
    function save() {
      if (st.busy) return; var need = needs(st.dec);
      if (need.length) { st.msg = 'Check the marked lines first.'; render(); return; }
      for (var i = 0; i < st.dec.length; i++) { var w = lineWords(st.dec[i]); if (w) { st.msg = 'Line ' + st.lines[i].line_no + ': ' + w; st.say = st.msg; render(); return; } }
      if (sumCents(st.dec) === 0) { st.msg = M.none; render(); return; }
      if (st.paid && !st.method) { st.msg = M.method; render(); return; }
      if (st.paid && st.method === 'card' && st.l4 && !/^\d{4}$/.test(st.l4)) { st.msg = M.l4; render(); return; }
      if (!ctx.online()) { st.msg = 'No connection, so nothing was sent.'; render(); return; }
      st.busy = true; st.msg = ''; st.say = 'Saving.'; render(); var wait = !st.paid;
      rpc(wait ? 'receipt_scan_wait_v1' : 'receipt_scan_post_v1', { p_draft_id: st.draftId, p_lines: postLines(st.dec, st.lines), p_payment: wait ? {} : payment(st), p_idempotency_key: st.key }).then(function (res) { if (!st.dead) finish(res, wait ? 'wait' : 'post'); });
    }
    function receive() {
      if (st.busy) return; if (!st.method) { st.msg = M.method; render(); return; }
      if (st.method === 'card' && st.l4 && !/^\d{4}$/.test(st.l4)) { st.msg = M.l4; render(); return; }
      if (!ctx.online()) { st.msg = 'No connection, so nothing was sent.'; render(); return; }
      st.busy = true; st.msg = ''; st.say = 'Saving.'; render();
      rpc('receipt_scan_receive_v1', { p_draft_id: st.draftId, p_payment: payment(st), p_idempotency_key: st.key }).then(function (res) {
        if (st.dead) return;
        if (!res.error && res.data && res.data.ok !== false) st.dec = (Array.isArray(st.decisions) ? st.decisions : []).map(function (d) { var l = st.lines.filter(function (x) { return x.line_no === d.line_no; })[0] || {}; return { kind: d.kind, item_name: l.item && l.item.name, new_name: d.new_item && d.new_item.name, unit: l.item && l.item.unit || d.new_item && d.new_item.unit, packs: d.packs, size: d.pack_size, total: d.line_total }; });
        finish(res, 'post');
      });
    }
    function cancel() { // Cancel, and the back arrow on a draft that is still open: the server forgets it, then the screen closes whatever it answers
      if (st.busy) return; if (!st.draftId) { ctx.exit({}); return; }
      st.busy = true; render(); rpc('receipt_scan_cancel_v1', { p_draft_id: st.draftId }).then(function (res) { if (st.dead) return; st.busy = false; if (res && res.error) { st.msg = M.drop; st.say = M.drop; render(); return; } ctx.exit({}); });
    }
    function undo() {
      if (st.busy) return; st.busy = true; st.msg = ''; render();
      rpc('receipt_scan_undo_v1', { p_draft_id: st.draftId, p_reason: 'Undone right after saving' }).then(function (res) {
        if (st.dead) return; st.busy = false; var x = res && res.data;
        if (res.error || (x && x.ok === false)) { st.msg = 'This could not be undone. Check the list before you try again.'; st.say = st.msg; render(); return; }
        st.undone = true; ctx.buzz('success'); ctx.tell('Undone.'); go('saved', 'Undone.');
      });
    }
    function done() {
      var x = st.result || {}, tot = x.stock_total != null || x.expense_total != null ? (Number(x.stock_total) || 0) + (Number(x.expense_total) || 0) : sumCents(st.dec) / 100;
      ctx.exit(st.undone || st.waiting ? {} : { saved: true, at: st.savedAt, draftId: st.draftId, amount: tot.toFixed(2), vendor: str(st.draft && st.draft.vendor) || '' });
    }

    // ---- events
    function onClick(ev) {
      var t = ev.target, node = t && t.closest ? t.closest('[data-s]') : null; if (!node || st.dead) return; var a = node.getAttribute('data-s'), id = node.getAttribute('data-id'), i = Number(node.getAttribute('data-i'));
      if (a === 'file') return;
      switch (a) {
        case 'back': if (st.busy) return; if (st.page === 'saved') done(); else if (st.page === 'review') cancel(); else ctx.exit({}); return;
        case 'manual': ctx.manual(); return;
        case 'again': if (st.retry) loadDraft(st.retry); else { st.retry = null; go('pick'); } return;
        case 'method': if (!st.busy) { st.method = id; render(); } return;
        case 'paid': if (!st.busy) { st.paid = !st.paid; st.msg = ''; st.key = ctx.newKey('scan-post'); render(); } return;
        case 'tick': { var d = st.dec[i]; if (!d) return; ctx.buzz('tap'); if (d.kind === 'home' && d.prev) { d.kind = d.prev; } else if (d.kind && d.kind !== 'home') { d.prev = d.kind; d.kind = 'home'; } else if (d.item_id) { d.kind = 'stock'; } else if (d.sugg) { acceptSuggestion(d); } else { d.kind = 'new'; } st.say = d.kind === 'home' ? 'Left out as home.' : 'Counted for Cascade.'; render(); return; }
        case 'line': if (st.dec[i]) openSheet(i); return;
        case 'save': save(); return; case 'receive': receive(); return;
        case 'cancel': cancel(); return;
        case 'cancel-order': cancel(); return;
        case 'undo': undo(); return; case 'done': done(); return;
        case 'sh-x': st.sh = null; render(); return;
        case 'sh-kind': if (st.sh) { st.sh.kind = id; st.sh.errs = {}; render(); } return;
        case 'sh-rem': if (st.sh) { st.sh.f.remember = !st.sh.f.remember; render(); } return;
        case 'qty-': case 'qty+': if (st.sh) { ctx.buzz('tap'); var q = num(st.sh.f.packs) || 0; st.sh.f.packs = fmt(Math.max(1, a === 'qty+' ? q + 1 : q - 1)); render(); } return;
        case 'sh-ok': if (st.sh) applySheet(); return;
        default: return;
      }
    }
    function onInput(ev) {
      var t = ev.target; if (!t || st.dead) return;
      if (ev.type === 'change' && t.getAttribute && t.getAttribute('data-s') === 'file') { var file = t.files && t.files[0]; if (file) scan(file); try { t.value = ''; } catch (e) { /* ok */ } return; }
      var f = t.getAttribute && t.getAttribute('data-sf'); if (!f) return; var v = t.value;
      if (f === 'l4') { st.l4 = String(v).replace(/\D/g, '').slice(0, 4); return; }
      if (!st.sh) return; var s = st.sh; s.f[f] = v; if (s.errs) delete s.errs[f];
      if (f === 'packs' || f === 'size' || f === 'unit') { var n = el.querySelector && el.querySelector('[data-sum]'); if (n) n.textContent = packSum(s.f.packs, s.f.size, s.kind === 'stock' ? (st.dec[s.i].unit) : s.f.unit); }
    }
    el.addEventListener('click', onClick); el.addEventListener('input', onInput); el.addEventListener('change', onInput);
    frame();
    if (ctx.draftId) loadDraft(ctx.draftId); else render(true);
    return {
      destroy: function () { st.dead = true; try { el.removeEventListener('click', onClick); el.removeEventListener('input', onInput); el.removeEventListener('change', onInput); } catch (e) { /* ok */ } },
      _st: st
    };
  }

  var api = { start: start, lib: { packSplit: packSplit, packSum: packSum, decide: decide, decideAll: decideAll, needs: needs, sumCents: sumCents, postLines: postLines, payment: payment, failWords: failWords, readFail: readFail, supplies: supplies, lineLabel: lineLabel, METHODS: METHODS, MESSAGES: M } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.E_Scan = api;
})();
