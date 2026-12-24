/* Cascade Staff - admin "Pay staff" (Lane C, s81). Owner, admin and finance pay a staff payment request from a bank app by QR Ph:
   the payout QR is fetched for ONE open request (staff_pay_payout_qr_v1), the amount is set on this device (C_QrPh), the QR is drawn big enough
   to scan, then the admin adds the payment screenshot and the request is marked PAID by staff_pay_admin_settle_v1 only with that screenshot.
   The payout payload lives in this closure only: never in storage, a cache, the URL, the console or the page text. Leaving the view clears it. */
(function () {
  'use strict';
  var CS = window.CS, P = window.CSPay, A = window.C_PayAdmin, ICON = window.ICON, esc = CS.esc;
  var CFG = { url: 'https://qkgfhsdppslwunarczeq.supabase.co', key: 'sb_publishable_JFuRYZ9csmQULcMRmHXDSg_Abo9UeCj', propertyId: '6ae230f4-c189-4547-84b1-cb6e0b2cc9bd' };
  var $ = function (id) { return document.getElementById(id); };
  var DEMO = !!(window.CSDemo && window.CSDemo.active);
  var root = $('C_pay_admin');

  // ?demo: synthetic list and a made-up static payload (a ZZ account that is not a payment), no network, no storage.
  var DEMO_STATIC = (function () {
    var t = function (i, v) { return i + ('0' + v.length).slice(-2) + v; };
    var b = t('00', '01') + t('01', '11') + t('27', t('00', 'com.p2pqrpay') + t('01', 'ZZTESTPHZZZ') + t('02', '99964403') + t('03', '9990000111122223')) + t('52', '6016') + t('53', '608') + t('58', 'PH') + t('59', 'ZZ DEMO PAYEE') + t('60', 'DEMOCITY') + '6304';
    return b + window.C_QrPh.crc16(b);
  })();
  function demoClient() {
    var list = [{ id: 'demo-1', ref: 'DEMO0001', status: 'requested', payee_name: 'Demo Cleaner', total: 1235, created_at: '2026-10-13T02:00:00Z', has_qr: true, lines: [{ kind: 'clean', date: '2026-10-10', type: 'turnover', amount: 500 }, { kind: 'clean', date: '2026-10-12', type: 'deep_clean', amount: 735 }] },
      { id: 'demo-0', ref: 'DEMO0000', status: 'paid', payee_name: 'Demo Cleaner', total: 900, created_at: '2026-10-08T02:00:00Z', paid_at: '2026-10-09T04:00:00Z', paid_by_name: 'Demo Admin', has_qr: true, lines: [] }];
    var unreq = [{ payee_user_id: 'demo-u2', payee_name: 'Marites', has_qr: true, total: 1340, sessions: [{ id: 'demo-us1', date: '2026-10-11', type: 'turnover', base: 500, transport: 100 }, { id: 'demo-us2', date: '2026-10-12', type: 'deep_clean', base: 735, transport: null }], claims: [{ id: 'demo-uc1', date: '2026-10-12', description: 'Trash bags', amount: 105, receipt: true }] }];
    var adv = [{ checkout_date: '2026-10-14', guest: 'Shasha', base: 500, transport: 150 }, { checkout_date: '2026-10-17', guest: 'Abe', base: 500, transport: 150 }, { checkout_date: '2026-10-19', guest: 'Shaneen', base: 500, transport: 150 }];
    return {
      // v7 board 6: the screenshot read (staff-payment-proof, mode read_pay_request) answers sample values in ?demo; nothing leaves the page
      functions: { invoke: function (name, o) {
        var h = (o && o.headers) || {};
        if (name !== 'staff-payment-proof' || h['x-mode'] !== 'read_pay_request') return Promise.resolve({ data: null, error: { message: 'demo' } });
        var q = list.filter(function (x) { return x.id === h['x-pay-request-id']; })[0];
        return Promise.resolve({ data: { ok: true, outcome: 'read', read: { amount: q ? q.total : 1235, reference: '1234 5678 9012', date: '2026-10-14', channel: 'Demo Bank' }, note: null, prior_use: [] }, error: null });
      } },
      auth: { getSession: function () { return Promise.resolve({ data: { session: { access_token: 'demo', user: { id: 'demo-me' } } } }); } },
      rpc: function (name, a) {
        if (name === 'staff_pay_admin_list_v1') return Promise.resolve({ data: { ok: true, requests: list, unrequested: unreq, advance_candidates: adv }, error: null });
        if (name === 'staff_pay_admin_create_v2') { var ad = (a.p_advance || []).map(function (x) { return { kind: 'advance', date: x.checkout_date, type: 'turnover', guest: 'Shasha', amount: x.transport ? 650 : 500 }; }); list.unshift({ id: 'demo-3', ref: 'DEMO0003', status: 'requested', payee_name: 'Demo Cleaner', total: ad.reduce(function (t, x) { return t + x.amount; }, 0), created_at: '2026-10-20T02:00:00Z', has_qr: true, lines: ad }); return Promise.resolve({ data: { ok: true, id: 'demo-3', ref: 'DEMO0003' }, error: null }); }
        if (name === 'staff_pay_admin_create_v1') { var u = unreq.splice(0, 1)[0]; list.unshift({ id: 'demo-2', ref: 'DEMO0002', status: 'requested', payee_name: u ? u.payee_name : 'Marites', total: u ? u.total : 0, created_at: '2026-10-13T02:00:00Z', has_qr: true, lines: [] }); return Promise.resolve({ data: { ok: true, id: 'demo-2', ref: 'DEMO0002' }, error: null }); }
        if (name === 'staff_pay_payout_qr_v1') { var q = list.filter(function (x) { return x.id === a.p_request_id; })[0] || list[0]; return Promise.resolve({ data: { ok: true, id: q.id, ref: q.ref, status: 'requested', payee_name: q.payee_name, total: q.total, payout_qrph: DEMO_STATIC }, error: null }); }
        if (name === 'staff_pay_admin_step_v1') return Promise.resolve({ data: { ok: true, status: a.p_step === 'pay' ? 'paying' : 'requested' }, error: null });
        if (name === 'staff_pay_admin_settle_v1') return Promise.resolve({ data: { ok: true, status: 'paid' }, error: null });
        return Promise.resolve({ data: null, error: { code: 'PGRST202' } });
      }
    };
  }
  if (!DEMO && !window.supabase) { root.innerHTML = shell('Pay staff', '<div class="errbox">' + ICON('alert') + '<span>Live information needs a connection. Open the app again when you have signal.</span></div>'); return; }
  var sb = DEMO ? demoClient() : window.supabase.createClient(CFG.url, CFG.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });

  var S = { listNote: '', unreq: null, u: null, K: P.keyKeeper(undefined, null), me: null, listMsg: '', confirmTake: '', sentMarked: false, view: 'list', list: null, loadErr: '', req: null, qr: null, noQr: false, showStatic: false, form: { file: null, amount: '', reference: '', override: false, uploaded: null }, busy: false, msg: '', msgOk: false, copied: '' };

  function shell(title, inner, back) { return P.P_shell(title, inner, { back: back, icon: ICON, esc: esc, hash: P.P_hash(window) }).replace(' aria-current="page"', ''); } // B3: a pay page is not "Today", so no tab is marked // F7: the app's own bar and tab bar, badges from the hash
  P.P_wireBack(window);
  function net() { return (DEMO ? function () { return Promise.resolve({ json: function () { return Promise.resolve({ ok: true, path: 'demo/path', sha256: new Array(65).join('d') }); } }); } : window.fetch).apply(window, arguments); }
  function token() { return sb.auth.getSession().then(function (s) { var t = s.data && s.data.session && s.data.session.access_token; if (!t) throw new Error('signin'); S.me = (s.data.session.user && s.data.session.user.id) || S.me; return t; }); }
  var payTok = 0; // each openPay call owns the screen until another starts or the pay view is left: a late answer from an older call is dropped
  function clearSecrets() { payTok++; S.qr = null; S.noQr = false; S.showStatic = false; }

  // ---------------------------------------------------------------- list
  function loadList() {
    return token().then(function () { return sb.rpc('staff_pay_admin_list_v1'); }).then(function (res) {
      if (res.error) { S.loadErr = A.isAbsent(res.error) ? 'notready' : /42501|not_authorized/.test(String(res.error.code) + String(res.error.message)) ? 'denied' : 'offline'; return; }
      var d = res.data;
      if (!d || d.ok === false) { S.loadErr = d && d.reason === 'not_authorized' ? 'denied' : 'offline'; return; }
      S.loadErr = ''; S.list = d.requests || [];
      S.adv = Array.isArray(d.advance_candidates) ? d.advance_candidates : []; S.payees = Array.isArray(d.payees) ? d.payees : []; // s94: absent on the older server, so no Pay ahead group
      S.unreq = Array.isArray(d.unrequested) ? d.unrequested : null; // P_: absent on the older server, so the NOT YET REQUESTED group is simply not drawn
    }).catch(function (e) { S.loadErr = e && e.message === 'signin' ? 'signin' : 'offline'; });
  }
  // Who may press Pay: a requested row, or a paying row this signed-in person started. Anyone else's (or Telegram's) paying row has no Pay button.
  function ds(iso) { return CS.dayShort(String(iso).slice(0, 10)); } // "Fri 2 Oct"
  function dm(iso) { return CS.dayLabel(C_manilaDay(iso)); } // B3: "15 Oct", the shell's own style (CS.dayLabel)
  function C_manilaDay(v) { v = String(v || ''); return v.length > 10 ? CS.manilaDayOf(v) || v.slice(0, 10) : v; } // figures check: a time is shown on its Manila day, not the UTC one
  function theirs(r) { return r.status === 'paying' && !(S.me && r.paying_by_user_id === S.me); }
  function row(r, firstId) {
    var first = r.id === firstId; // one filled button per screen: the first row that renders a Pay button
    var st = A.status(r), other = theirs(r), who = r.paying_by_name || 'Someone';
    if (other) {
      return '<div class="rowi C_row" style="cursor:default"><span class="lead">' + ICON('cash') + '</span><span class="mid"><span class="t">' + esc(r.payee_name) + ' · <span class="num">' + esc(P.peso(r.total)) + '</span></span>' +
        '<span class="s num">Ref ' + esc(r.ref) + '</span></span></div>' +
        '<div class="C_rowstatus"><span class="pill p-info">' + ICON('info', 's16') + esc(who) + ' is paying this now.</span>' +
        (r.sent_said_at ? '<p class="help" role="alert">' + esc(who) + ' may already have sent this. Ask ' + esc(who) + ' before doing anything.</p>' :
        S.confirmTake === r.id
          ? '<p class="help" role="alert">Check with ' + esc(who) + ' first. Only one person should send the money.</p><div class="row-wrap"><button class="btn btn-primary btn-sm" type="button" data-act="takeover" data-id="' + esc(r.id) + '">Yes, I am paying it</button><button class="btn btn-ghost btn-sm" type="button" data-act="takecancel">Cancel</button></div>'
          : '<div class="row-wrap"><button class="btn btn-secondary btn-sm" type="button" data-act="takeover-ask" data-id="' + esc(r.id) + '">I am paying it instead</button></div>') + '</div>';
    }
    // the whole card is the button (F15); the status pill sits under it
    return '<button type="button" class="rowi C_row P_row" data-act="pay" data-id="' + esc(r.id) + '"><span class="lead">' + ICON('cash') + '</span><span class="mid"><span class="P_amt num">' + esc(P.peso(r.total)) + '</span><span class="t">' + esc(r.payee_name) + '</span>' +
      '<span class="s num">Ref ' + esc(r.ref) + (r.created_at ? ' · sent ' + esc(dm(r.created_at)) : '') + '</span></span><span class="P_go btn ' + (first ? 'btn-primary' : 'btn-ghost') + '">Pay</span></button>' +
      '<div class="C_rowstatus"><span class="pill p-' + st.tone + '">' + ICON(st.glyph, 's16') + esc(st.label) + '</span></div>';
  }
  // PAID RECENTLY: date, ref and who paid. Not tappable: it is a record, so "did I already pay them?" has an answer.
  function paidRow(r) {
    var by = r.paid_by_name || r.paying_by_name;
    return '<div class="rowi C_row P_row" style="cursor:default"><span class="lead">' + ICON('checks') + '</span><span class="mid"><span class="P_amt num">' + esc(P.peso(r.total)) + '</span><span class="t">' + esc(r.payee_name) + '</span>' +
      '<span class="s num">' + (r.paid_at ? 'Paid ' + esc(dm(r.paid_at)) + ' · ' : '') + 'Ref ' + esc(r.ref) + (by ? ' · by ' + esc(by) : '') + '</span></span></div>';
  }
  function unreqRow(u) {
    var n = (u.sessions || []).length, m = (u.claims || []).length, bits = [];
    if (n) bits.push(P.P_plural(n, 'clean'));
    if (m) bits.push(P.P_plural(m, 'expense'));
    return '<button type="button" class="rowi C_row P_row" data-act="unreq" data-id="' + esc(u.payee_user_id) + '"><span class="lead">' + ICON('cash') + '</span><span class="mid"><span class="P_amt num">' + esc(P.peso(CS.AD_unreqTotal(u))) + '</span><span class="t">' + esc(u.payee_name) + '</span>' +
      '<span class="s">' + esc(bits.join(' · ')) + ' · not requested yet</span></span><span class="P_go btn btn-ghost">Review</span></button>';
  }
  // s94: who can be paid ahead. advance_candidates carry no payee, so the choice comes from the staff already in the list (d.payees, else those with unpaid work).
  function payees() {
    var out = [], seen = {};
    (S.payees || []).concat((S.unreq || []).map(function (u) { return { user_id: u.payee_user_id, name: u.payee_name, has_qr: u.has_qr }; })).forEach(function (p) {
      var id = p.user_id || p.payee_user_id; if (!id || seen[id]) return; seen[id] = 1; out.push({ id: id, name: p.name || p.payee_name || 'Staff', has_qr: p.has_qr });
    });
    return out;
  }
  function aheadRow() {
    var n = (S.adv || []).length;
    return '<button type="button" class="rowi C_row P_row" data-act="ahead"><span class="lead">' + ICON('cash') + '</span><span class="mid"><span class="t">Pay ahead</span><span class="s">' + esc(P.P_plural(n, 'turnover') + ' with no report yet') + '</span></span><span class="P_go btn btn-ghost">Choose</span></button>';
  }
  function group(title, rows) { return '<div class="P_group"><div class="cap up">' + title + '</div><div class="card list">' + rows + '</div></div>'; }
  function renderList() {
    var open = (S.list || []).filter(function (r) { return r.status === 'requested' || r.status === 'paying'; }), paid = (S.list || []).filter(function (r) { return r.status === 'paid'; });
    var firstPay = open.filter(function (r) { return !theirs(r); })[0];
    var un = (S.unreq || []).filter(function (u) { return (u.sessions || []).length + (u.claims || []).length > 0; });
    var ahead = (S.adv || []).length && payees().length;
    var inner = '<div class="stack">' + (S.listMsg ? '<div class="errbox" role="alert">' + ICON('alert') + '<span>' + esc(S.listMsg) + '</span></div>' : '') + (S.listNote ? '<div class="okbox" role="status">' + ICON('checks') + '<span>' + esc(S.listNote) + '</span></div>' : '') +
      (open.length || un.length || ahead || paid.length ? (open.length ? group('To pay', open.map(function (r) { return row(r, firstPay && firstPay.id); }).join('')) : '') + (un.length ? group('Not yet requested', un.map(unreqRow).join('')) : '') + (ahead ? group('Pay ahead (no report yet)', aheadRow()) : '') + (paid.length ? group('Paid recently', paid.map(paidRow).join('')) : '')
        : '<div class="card empty"><div class="disc">' + ICON('checks') + '</div><h2 class="hd">Nothing to pay right now</h2><p>Unpaid cleans appear here as soon as a report is sent.</p></div>') + '</div>';
    root.innerHTML = shell('Pay staff', inner);
  }

  // ---------------------------------------------------------------- pay ahead: one staff member's unpaid work that is in no request yet
  function uCands() { return { sessions: S.u.p.sessions || [], claims: S.u.p.claims || [], advance: S.adv || [] }; }
  function openAhead() {
    var ps = payees(); if (!ps.length) return;
    var one = ps.length === 1 ? ps[0] : null; // several staff: nobody is chosen until the admin says who cleaned (the server's order is not a hint)
    var p = { payee_user_id: one ? one.id : null, payee_name: one ? one.name : '', has_qr: one ? one.has_qr : undefined, sessions: [], claims: [], ahead: true };
    S.listMsg = ''; S.listNote = ''; S.u = { p: p, sel: { sessions: {}, claims: {}, extras: [], advance: {} }, busy: false, msg: '' }; S.view = 'unreq'; renderUnreq();
  }
  function openUnreq(uid) {
    var p = (S.unreq || []).filter(function (x) { return x.payee_user_id === uid; })[0]; if (!p) return;
    var sel = { sessions: {}, claims: {}, extras: [], advance: {} };
    (p.sessions || []).forEach(function (s) { sel.sessions[s.id] = { on: true, transport: s.transport != null }; }); // figures check: on wherever the rate has one, as on the person's own page (D-350), so both ask for the same pesos
    (p.claims || []).forEach(function (c) { sel.claims[c.id] = true; });
    S.listMsg = ''; S.listNote = ''; S.u = { p: p, sel: sel, busy: false, msg: '' }; S.view = 'unreq'; renderUnreq();
  }
  function renderUnreq() {
    var U = S.u, p = U.p, c = uCands(), total = P.computeTotal(c, U.sel), lines = P.lineCount(c, U.sel), over = lines > P.MAX_LINES;
    var cleans = (p.sessions || []).map(function (s) {
      var st = U.sel.sessions[s.id] || { on: false, transport: false }, amt = P.sessionAmount(s, st.on && st.transport);
      var opt = s.transport != null ? '<div class="opt"><button class="sw P_tr" type="button" role="switch" aria-checked="' + !!st.transport + '" aria-label="' + esc('Add ' + P.peso(s.transport) + ' transport for ' + ds(s.date)) + '" data-act="u-sw" data-id="' + esc(s.id) + '"><span>Transport +' + esc(P.peso(s.transport)) + '</span><i aria-hidden="true"></i></button></div>' : '';
      return '<div class="payrow"><button class="chk" type="button" role="checkbox" aria-checked="' + !!st.on + '" aria-label="' + esc(ds(s.date) + ' clean') + '" data-act="u-ses" data-id="' + esc(s.id) + '">' + ICON('check', 's16') + '</button>' +
        '<div><div class="t"><span>' + esc(ds(s.date) + ' · ' + P.typeLabel(s.type)) + '</span><span class="val">' + esc(P.peso(amt)) + '</span></div><span class="s">Base ' + esc(P.peso(s.base)) + '</span>' + opt + '</div></div>';
    }).join('');
    var claims = (p.claims || []).map(function (x) {
      return '<div class="payrow"><button class="chk" type="button" role="checkbox" aria-checked="' + !!U.sel.claims[x.id] + '" aria-label="' + esc(x.description) + '" data-act="u-clm" data-id="' + esc(x.id) + '">' + ICON('check', 's16') + '</button>' +
        '<div><div class="t"><span>' + esc(x.description) + '</span><span class="val">' + esc(P.peso(x.amount)) + '</span></div><span class="s">Expense · ' + esc(dm(x.date)) + (x.receipt ? ' · receipt saved' : '') + '</span></div></div>';
    }).join('');
    var advRows = (S.adv || []).map(function (a) {
      var st = U.sel.advance[a.checkout_date] || { on: false, transport: false }, amt = Math.round((Number(a.base) + (st.on && st.transport && a.transport != null ? Number(a.transport) : 0)) * 100) / 100;
      var opt = a.transport != null ? '<div class="opt"><button class="sw P_tr" type="button" role="switch" aria-checked="' + !!st.transport + '" aria-label="' + esc('Add ' + P.peso(a.transport) + ' transport for ' + ds(a.checkout_date)) + '" data-act="u-asw" data-id="' + esc(a.checkout_date) + '"><span>Transport +' + esc(P.peso(a.transport)) + '</span><i aria-hidden="true"></i></button></div>' : '';
      return '<div class="payrow"><button class="chk" type="button" role="checkbox" aria-checked="' + !!st.on + '" aria-label="' + esc(ds(a.checkout_date) + ' turnover, no report yet') + '" data-act="u-ases" data-id="' + esc(a.checkout_date) + '">' + ICON('check', 's16') + '</button>' +
        '<div><div class="t"><span>' + esc(ds(a.checkout_date) + ' · Turnover') + '</span><span class="val">' + esc(P.peso(amt)) + '</span></div><span class="s">Base ' + esc(P.peso(a.base)) + (a.guest ? ' · ' + esc(a.guest) + ' checked out' : '') + ' · report owed</span>' + opt + '</div></div>';
    }).join('');
    var pick = '';
    if (p.ahead && payees().length > 1) pick = '<div class="field"><label for="A_payee">Who cleaned</label><select class="sel" id="A_payee" style="max-width:none;text-align:left;text-align-last:left"><option value=""' + (p.payee_user_id ? '' : ' selected') + '>Choose who cleaned</option>' + payees().map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === p.payee_user_id ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') + '</select></div>';
    var inner = '<div class="stack"><p class="help P_sub">' + (p.ahead ? (p.payee_user_id ? 'Tick what you want to pay ahead to ' + esc(p.payee_name) + '. They are still asked for each report.' : 'Choose who cleaned, then tick what to pay ahead.') : esc(p.payee_name) + ' has not asked for this yet. Tick what you want to pay now.') + '</p>' + pick +
      (cleans || claims ? '<div class="P_group"><div class="cap up">Unpaid work</div><div class="card list">' + cleans + claims + '</div></div>' : '') +
      (advRows ? '<div class="P_group"><div class="cap up">Pay ahead (no report yet)</div><div class="card list">' + advRows + '</div><p class="help">They are still asked to send each report.</p></div>' : '') +
      (p.has_qr === false ? '<div class="infobox">' + ICON('info') + '<span>' + esc(p.payee_name) + ' has not saved a payout QR yet. You can still pay their usual account and add the screenshot.</span></div>' : '') +
      (over ? '<div class="errbox">' + ICON('alert') + '<span>A request holds up to ' + P.MAX_LINES + ' lines. Untick some and pay the rest next.</span></div>' : '') +
      (U.msg ? '<div class="errbox" role="alert">' + ICON('alert') + '<span>' + esc(U.msg) + '</span></div>' : '') + '</div>' +
      '<div class="sticky"><div class="total"><span class="cap up">Total to pay</span><span class="amt num">' + esc(P.peso(total)) + '</span></div>' + (p.self ? '<p class="help" role="status">This is your own work. Another admin pays it.</p></div>' : 
      '<button class="btn btn-primary btn-block" type="button" data-act="u-pay"' + (total > 0 && !over && !U.busy && p.payee_user_id ? '' : ' disabled') + '>' + ICON('cash') + (U.busy ? 'Making the request…' : 'Pay now') + '</button></div>');
    root.innerHTML = shell(p.payee_user_id ? 'Pay ' + p.payee_name : 'Pay ahead', inner, '#back');
  }
  function createRequest() {
    var U = S.u; if (!U || U.busy || U.p.self || !U.p.payee_user_id) return;
    var c = uCands(), ch = P.chosen(c, U.sel); if (!ch.sessions.length && !ch.claims.length && !ch.advance.length) return;
    var key = S.K.forSelection(c, U.sel); U.busy = true; U.msg = ''; renderUnreq();
    token().then(function () {
      var a = { p_payee_user_id: U.p.payee_user_id, p_sessions: ch.sessions.map(function (x) { return { id: x.s.id, transport: x.transport }; }), p_claim_ids: ch.claims.map(function (x) { return x.id; }), p_idempotency_key: key };
      // v2 carries the pay-ahead dates; before the SQL lands (or with nothing ahead) v1 does the same job
      return Promise.resolve(sb.rpc('staff_pay_admin_create_v2', Object.assign({ p_advance: P.advanceBody(ch) }, a))).then(function (r) {
        if (r && r.error && A.isAbsent(r.error) && !ch.advance.length) return sb.rpc('staff_pay_admin_create_v1', a);
        return r;
      });
    }).then(function (res) {
      U.busy = false; var d = res.data, left = S.u !== U || S.view !== 'unreq'; // left: the view was closed while the call was in flight, so this answer only refreshes the list
      if (res.error || !d) {
        if (left) return loadList().then(render);
        U.msg = A.isAbsent(res.error) ? 'Paying ahead is not switched on yet. ' + ((typeof window !== 'undefined' && window.CS && window.CS.N_ask) ? window.CS.N_ask() : 'Ask the owner.') + '' : res.error && (/42501|not_authorized/.test(String(res.error.code) + String(res.error.message)) || res.error.status === 403) ? A.refusal({ reason: 'not_authorized' }) : A.refusal({ reason: 'offline' }); return renderUnreq();
      }
      if (d.ok === false) {
        if (left) return loadList().then(render);
        if (d.reason === 'session_taken' || d.reason === 'claim_taken' || d.reason === 'advance_taken' || d.reason === 'advance_not_owed') { S.view = 'list'; S.listMsg = A.refusal(d); S.listNote = ''; return loadList().then(render); }
        U.msg = A.refusal(d); return renderUnreq();
      }
      S.K.settle(d);
      return loadList().then(function () { // straight on into the normal Pay flow for the new request
        if (S.u !== U || S.view !== 'unreq') return render(); // left meanwhile: the request exists, the list shows it, nothing is opened
        if (!S.loadErr && (S.list || []).some(function (x) { return x.id === d.id; })) return openPay(d.id);
        S.view = 'list'; S.listMsg = ''; S.listNote = 'Request ' + (d.ref || '') + ' was made. Open it from To pay.'; render();
      });
    }).catch(function (e) { U.busy = false; if (S.u !== U || S.view !== 'unreq') return loadList().then(render); U.msg = e && e.message === 'signin' ? 'Sign in to the Staff app first.' : A.refusal({ reason: 'offline' }); renderUnreq(); });
  }

  // ---------------------------------------------------------------- pay one request
  function openPay(id) {
    var r = (S.list || []).filter(function (x) { return x.id === id; })[0]; if (!r || theirs(r)) return;
    S.listMsg = ''; S.listNote = ''; S.req = r; S.view = 'pay'; S.msg = ''; S.copied = ''; S.confirmSent = false; S.confirmCancel = false; S.form = { file: null, amount: String(A.copyAmount(r.total)), reference: '', override: false, uploaded: null, amountAuto: true, from: {}, prior: [], reading: false, readNote: '' }; clearSecrets();
    var tok = payTok, live = function () { return tok === payTok; }; // taken after clearSecrets, which advances the token
    root.innerHTML = shell('Pay ' + r.payee_name, '<div class="skel" style="height:320px;margin-top:16px"></div>', '#back');
    // Claim the payment FIRST. If the server says someone else has it, nothing is drawn: no QR, no Mark as paid.
    function backToList(res) { if (!live()) return; S.listNote = ''; S.listMsg = A.refusal(res); S.view = 'list'; clearSecrets(); return loadList().then(render); }
    return sb.rpc('staff_pay_admin_step_v1', { p_request_id: id, p_step: 'pay' }).then(function (s) {
      var d = s.data;
      if (!live()) { // the view was left before this answer: the server has claimed the request for this admin, so hand it back (the same not_sent step as I am not paying this now)
        if (!s.error && d && d.ok !== false) sb.rpc('staff_pay_admin_step_v1', { p_request_id: id, p_step: 'not_sent' }).then(function () { redrawCard(id); return loadList(); }).then(function () { if (S.view === 'list') render(); }, function () {});
        return;
      }
      if (s.error || !d || d.ok === false) return backToList(d || { reason: 'offline' });
      r.status = 'paying'; r.paying_by_user_id = d.paying_by_user_id || S.me; S.sentMarked = !!r.sent_said_at; redrawCard(id);
      return sb.rpc('staff_pay_payout_qr_v1', { p_request_id: id }).then(function (res) {
        var q = res.data; if (!live()) { if (q) q.payout_qrph = null; return; }
        if (res.error || !q || q.ok === false) return backToList(q || { reason: A.isAbsent(res.error) ? 'unknown' : 'offline' });
        if (q.payout_qrph) { try { S.qr = A.qrs(q.payout_qrph, q.total); S.qr.total = q.total; } catch (e) { S.qr = null; S.noQr = true; S.msg = 'The saved QR could not be read, so use the account you usually pay.'; } }
        else S.noQr = true;
        q.payout_qrph = null; // not kept on the response either
        renderPay();
      });
    }).catch(function () { if (!live()) return; S.msg = A.refusal({ reason: 'offline' }); renderPay(); });
  }
  // ONLY the payer's own tap on "I have sent it" calls this (P_ s83: Save QR, Copy amount and a picked screenshot no longer say "sent"; there is no bank link).
  // It tells the server once, so a take-over or a Telegram cancel is refused from then on. The payer can still step back with "I have not sent it".
  function markSent() {
    if (!S.req || S.sentMarked) return;
    S.sentMarked = true;
    sb.rpc('staff_pay_admin_step_v1', { p_request_id: S.req.id, p_step: 'sent' }).then(function (s) {
      var d = s.data;
      if (s.error || !d || d.ok === false) { S.sentMarked = false; if (d && (d.reason === 'not_yours' || d.reason === 'not_paying')) { S.msg = A.refusal(d); S.msgOk = false; renderPay(); } return; }
      S.req.sent_said_at = S.req.sent_said_at || 'now'; renderPay();
    }, function () { S.sentMarked = false; S.msg = A.refusal({ reason: 'offline' }); S.msgOk = false; renderPay(); });
  }
  // Keep the Telegram Finance card in step (it names the Staff-app payer and drops the buttons, or gets them back). Best effort, never blocks the screen.
  function redrawCard(id) {
    if (DEMO) return;
    token().then(function (tok) { return net(CFG.url + '/functions/v1/notify-cleaner-payment', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, apikey: CFG.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'card', request_id: id }) }); }).catch(function () {});
  }
  function takeOver(id) {
    S.confirmTake = '';
    return sb.rpc('staff_pay_admin_step_v1', { p_request_id: id, p_step: 'takeover' }).then(function (s) {
      var d = s.data;
      if (s.error || !d || d.ok === false) { S.listMsg = A.refusal(d || { reason: 'offline' }); return loadList().then(render); }
      var r = (S.list || []).filter(function (x) { return x.id === id; })[0]; if (r) { r.paying_by_user_id = S.me; r.status = 'paying'; }
      S.listMsg = ''; return openPay(id);
    }).catch(function () { S.listMsg = A.refusal({ reason: 'offline' }); render(); });
  }
  // ---- v7 board 6: Mark as Paid reads the screenshot. staff-payment-proof in mode read_pay_request, by this request's id (the call pattern of record/R_payments.js through CSPay.PF_read).
  // Only empty fields are filled (the amount the page set from the request counts as empty until the admin types), each labelled From screenshot and still editable;
  // a reuse (prior_use) shows a warning. A failed read, or a server that does not know the mode yet, changes nothing: the admin types the values as before.
  var READ_MODE = 'read_pay_request', readGen = 0;
  function readShot(file) {
    var f = S.form, gen = ++readGen, tok = payTok, req = S.req;
    f.from = {}; f.prior = []; f.readNote = ''; f.reading = false;
    if (!req || !sb.functions || P.PF_check(file, { types: P.PF_IMAGES })) return Promise.resolve(); // nothing to read: the admin types, as before
    f.reading = true;
    return P.PF_read(sb, READ_MODE, { 'x-pay-request-id': req.id, 'x-receipt-filename': String(file.name || 'screenshot').replace(/[^ -~]/g, '_').slice(0, 120) }, { mime: file.type, blob: file }, 30000).then(function (r) {
      if (gen !== readGen || tok !== payTok || S.form !== f || f.file !== file || S.view !== 'pay') return; // a newer pick, another request or a closed view: drop it
      f.reading = false;
      if (r.ok) {
        var probe = { amount: f.amountAuto ? '' : f.amount, reference: f.reference };
        P.PF_fill(probe, r.read, { amount: 'amount', reference: 'reference' }).forEach(function (k) { f[k] = probe[k]; f.from[k] = true; f.reveal = true; if (k === 'amount') f.amountAuto = false; });
        f.prior = r.prior || [];
        if (!r.read) f.readNote = 'The screenshot could not be read. Type the amount and reference.';
      }
      renderPay();
    });
  }
  function C_readLine(f) {
    if (!f.file) return '';
    if (f.reading) return '<p class="help C_reading" role="status">Reading the screenshot…</p>';
    var w = P.PF_priorWords(f.prior);
    return (w ? '<div class="errbox C_used" role="alert">' + ICON('alert') + '<span>' + esc(w) + '</span></div>' : '') + (f.readNote ? '<p class="help" role="status">' + esc(f.readNote) + '</p>' : '');
  }
  function C_fromTag(f, k, total) {
    if (!f.from || !f.from[k]) return '';
    var amt = Number(String(f.amount).replace(/,/g, '')), m = k === 'amount' && isFinite(amt) ? (Math.abs(amt - Number(total)) < 0.005 ? '<span class="help C_match">Matches the request</span>' : '<span class="help C_differ">Differs from the request (' + esc(P.peso(total)) + ')</span>') : '';
    return '<span class="C_from' + (f.reveal ? ' M_rev' : '') + '" id="C_from_' + k + '"><span class="pill p-info">From screenshot</span>' + m + '</span>';
  }
  function renderPay() {
    var r = S.req, total = Number(r.total);
    var amountBlock = '<div class="C_amountbox"><div class="cap up">Amount to pay ' + esc(r.payee_name) + '</div><div class="C_amount num" id="C_amttext">' + esc(P.peso(total)) + '</div>' +
      '<button class="btn btn-secondary btn-sm" type="button" data-act="copyamt">' + ICON('clip', 's16') + 'Copy amount</button><span class="help C_copied" role="status">' + esc(S.copied) + '</span></div>';
    var steps = '<p class="help C_steps"><b>In your bank app:</b> open it, choose Pay by QR, pick the saved QR, check the amount, send.</p>';
    var qrBlock = S.qr
      ? '<div class="C_qrbox"><div class="cap up">' + esc(r.payee_name) + '\'s payout QR</div><div class="C_qrframe">' + (S.showStatic ? S.qr.staticSvg : S.qr.dynamicSvg) + '</div><p class="help" style="text-align:center">' +
        (S.showStatic ? 'This QR has no amount. Type ' + esc(P.peso(total)) + ' in your bank app.' : 'The amount is already in this QR.') + '</p></div>' +
        '<div class="row-wrap C_actions">' + (S.showStatic ? '' : '<button class="btn btn-primary" type="button" data-act="saveqr">' + ICON('share', 's16') + 'Save QR to photos</button>') + '</div>' +
        steps +
        '<p class="help">Delete the QR photo from your phone once you have paid.</p>' +
        '<details class="C_fallback"><summary>If your bank ignores the amount</summary><div class="stack">' +
        '<p class="help">Some banks scan the QR but leave the amount empty. Use the QR with no amount and type the amount yourself.</p>' +
        '<button class="btn btn-secondary" type="button" data-act="togglestatic">' + (S.showStatic ? 'Show the QR with the amount' : 'Show the QR without an amount') + '</button>' +
        '<div class="C_amountbox"><div class="C_amount num">' + esc(P.peso(total)) + '</div><button class="btn btn-secondary btn-sm" type="button" data-act="copyamt">' + ICON('clip', 's16') + 'Copy amount</button>' +
        '<button class="btn btn-secondary btn-sm" type="button" data-act="copyref">' + ICON('clip', 's16') + 'Copy reference</button></div></div></details>'
      : '<div class="infobox">' + ICON('info') + '<span>' + (S.noQr ? esc(r.payee_name) + '\'s payout QR is not saved yet. Pay their usual account for the amount above, then add the screenshot.' : esc(S.msg || 'The QR could not be loaded. Go back and try again.')) + '</span></div>' +
        '<div class="row-wrap C_actions"><button class="btn btn-secondary btn-sm" type="button" data-act="copyref">' + ICON('clip', 's16') + 'Copy reference</button></div>' + steps;
    var f = S.form;
    var proof = '<div class="card"><div class="cap up">After you have paid</div>' +
      (S.sentMarked ? '' : S.confirmSent
        ? '<div class="infobox" role="alert">' + ICON('info') + '<span>Has the money left your bank app? Nobody else can take this over once you say yes.</span></div><div class="row-wrap"><button class="btn btn-primary" type="button" data-act="sent-yes">' + ICON('check', 's16') + 'Yes, I sent it</button><button class="btn btn-secondary" type="button" data-act="sent-no">Not yet</button></div>'
        : '<p class="help" style="margin:6px 0 10px">Tap this once the money has left your bank app. Nothing else on this screen says it was sent.</p><button class="btn btn-secondary btn-block" type="button" data-act="sent">' + ICON('check', 's16') + 'I have sent it</button>') +
      '<p class="help" style="margin:10px 0">Add the payment screenshot. The request is marked paid only with it.</p>' +
      '<div class="row-wrap"><button class="btn btn-secondary" type="button" data-act="pickfile">' + ICON('camera', 's16') + (f.file ? 'Change screenshot' : 'Add the screenshot') + '</button>' + (f.file ? '<span class="help">' + esc(f.file.name || 'screenshot') + '</span>' : '') + '</div>' +
      C_readLine(f) +
      '<div class="field"><label for="C_amt">Amount shown in the screenshot</label><div class="input"><span>PHP</span><input id="C_amt" inputmode="decimal" value="' + esc(f.amount) + '"></div>' + C_fromTag(f, 'amount', total) + '</div>' +
      '<div class="field"><label for="C_ref">Reference number from the screenshot</label><div class="input"><input id="C_ref" autocomplete="off" autocapitalize="characters" value="' + esc(f.reference) + '" placeholder="Reference"></div>' + C_fromTag(f, 'reference') + '</div>' +
      '<p class="help C_hint">If the screenshot can\'t be read, type the amount and reference yourself. Mark as Paid stays off until both are filled.</p>' +
      (f.override ? '<label class="C_check"><input type="checkbox" id="C_ovr"' + (f.override === 'on' ? ' checked' : '') + '> The amount in the screenshot is right</label>' : '') +
      (S.msg ? '<div class="' + (S.msgOk ? 'okbox' : 'errbox' + (S.shake ? ' M_shake' : '')) + '" role="alert">' + ICON(S.msgOk ? 'checks' : 'alert') + '<span>' + esc(S.msg) + '</span></div>' : '') + '</div>';
    var inner = '<div class="stack">' + amountBlock + qrBlock + proof + '</div>' +
      '<div class="sticky"><button class="btn btn-primary btn-block" type="button" id="C_done" data-act="settle"' + (A.ready(f) && !S.busy ? '' : ' disabled') + '>' + ICON('checks') + (S.busy ? '<span class="M_in">Saving…</span>' : 'Mark as paid') + '</button>' +
      (S.sentMarked ? '<p class="help" id="C_sentnote" role="status">Marked as sent, so nobody else can take this over. If you have not sent it, tap I have not sent it. You can cancel the request after that.</p>' : '') +
      '<button class="btn btn-ghost" type="button" data-act="unpay" style="width:100%"' + (S.busy ? ' disabled' : '') + '>' + (S.sentMarked ? 'I have not sent it' : 'I am not paying this now') + '</button>' +
      (S.sentMarked ? '' : S.confirmCancel
        ? '<div class="infobox" role="alert">' + ICON('info') + '<span>Cancel request ' + esc(r.ref) + '? The cleans and claims go back to unpaid work.</span></div><div class="row-wrap"><button class="btn btn-secondary" type="button" data-act="cancel-yes"' + (S.busy ? ' disabled' : '') + '>Yes, cancel the request</button><button class="btn btn-ghost" type="button" data-act="cancel-no">Keep it</button></div>'
        : '<button class="btn btn-ghost" type="button" data-act="cancel-ask" style="width:100%"' + (S.busy ? ' disabled' : '') + '>Cancel this request</button>') + '</div>' +
      '<input type="file" id="C_file" accept="image/*" hidden>';
    root.innerHTML = shell('Pay ' + r.payee_name, inner, '#back');
    f.reveal = false; S.shake = false; // motion: the From screenshot tags and the error shake play once, on the render that brought them
  }
  function renderDone() {
    clearSecrets();
    var r = S.req, f = S.form, amt = Number(String(f.amount).replace(/,/g, '')), ref = A.reference(f.reference);
    root.innerHTML = shell('Paid', '<div class="stack"><div class="okbox M_ok" role="status">' + ICON('checks') + '<span>Marked paid. ' + esc(r.payee_name) + ' is told by message, in Telegram and in the app.</span></div>' +
      '<div><div class="cap up" style="margin-bottom:6px">What was recorded</div><div class="card P_rec">' +
      '<div class="row"><span>Paid to</span><b>' + esc(r.payee_name) + '</b></div><div class="row"><span>Amount</span><b>' + esc(P.peso(amt)) + '</b></div>' +
      '<div class="row"><span>Request</span><b>' + esc(r.ref) + '</b></div><div class="row"><span>Bank reference</span><b>' + esc(ref) + '</b></div><div class="row"><span>Screenshot</span><b>Saved</b></div></div>' +
      '<p class="help" style="margin-top:8px">The phone alert says a payment was sent and never shows the amount.</p></div></div>' +
      '<div class="sticky"><button class="btn btn-primary btn-block" type="button" data-act="tolist">Back to the list</button></div>', '#back');
  }

  // ---------------------------------------------------------------- screenshot, upload, settle
  // s127: the JPEG conversion and the upload call are shared with the bills screen (CSPay.uploadPhoto); this page only keeps the answer for its form.
  function uploadProof(file, tok) {
    if (S.form.uploaded) return Promise.resolve(S.form.uploaded);
    return P.uploadPhoto(file, { net: net, url: CFG.url, key: CFG.key, token: tok, propertyId: CFG.propertyId, fileName: 'payment-proof.jpg' }).then(function (up) { S.form.uploaded = up; return up; });
  }
  // F_: one short buzz after a successful settle (silent no-op where vibration is missing or switched off; nothing stored in demo)
  function F_tap() { try { CS.E_buzz('tap', { navigator: navigator, storage: window.CSDemo && window.CSDemo.active ? null : window.localStorage, doc: document }); } catch (e) {} }
  function settle() {
    if (S.busy || !A.ready(S.form)) return;
    S.busy = true; S.msg = ''; renderPay();
    token().then(function (tok) {
      return uploadProof(S.form.file, tok).then(function (up) {
        return sb.rpc('staff_pay_admin_settle_v1', { p_request_id: S.req.id, p_proof: A.proof(up.path, up.sha256, S.form.amount, S.form.reference, S.form.override === 'on') }).then(function (res) {
          S.busy = false;
          var d = res.data;
          if (res.error || !d) { S.msg = A.refusal({ reason: 'offline' }); S.msgOk = false; S.shake = true; return renderPay(); }
          if (d.ok) { S.view = 'done'; F_tap(); notifyPaid(tok, S.req.id); return renderDone(); }
          if (d.reason === 'amount_mismatch') S.form.override = S.form.override || 'ask';
          if (d.reason === 'no_stored_proof') S.form.uploaded = null;
          S.msg = A.refusal(d); S.msgOk = false; S.shake = true; renderPay();
        });
      });
    }).catch(function (e) { S.busy = false; S.msg = e && e.message === 'nosha' ? 'Pay staff is not fully switched on yet. ' + ((typeof window !== 'undefined' && window.CS && window.CS.N_ask) ? window.CS.N_ask() : 'Ask the owner.') + '' : 'The screenshot could not be sent, so nothing was marked paid. Add it again.'; S.msgOk = false; S.shake = true; renderPay(); });
  }
  // The database trigger already asks for the notice; this second ask is harmless (the notice is claimed once) and covers a trigger that cannot reach the function.
  function notifyPaid(tok, id) {
    if (DEMO) return;
    net(CFG.url + '/functions/v1/notify-cleaner-payment', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, apikey: CFG.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'paid', request_id: id }) }).catch(function () {});
  }

  // ---------------------------------------------------------------- small actions
  function say(text) { S.copied = text; var h = root.querySelectorAll('.C_copied'); for (var i = 0; i < h.length; i++) h[i].textContent = text; }
  // "Copied" is shown in words. If the phone refuses the clipboard, the amount on screen is selected so a long press can copy it.
  function selectShown() { try { var el = $('C_amttext'), sel = window.getSelection && window.getSelection(); if (el && sel && document.createRange) { var rg = document.createRange(); rg.selectNodeContents(el); sel.removeAllRanges(); sel.addRange(rg); } } catch (e) { /* the amount is on screen to type */ } }
  function copy(text, label) {
    var fail = function () { say('Copy did not work. The amount is selected: press and hold to copy it.'); selectShown(); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { say(label + ' copied'); }, fail);
    else { var t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); try { if (document.execCommand('copy')) say(label + ' copied'); else fail(); } catch (e) { fail(); } document.body.removeChild(t); }
  }
  function saveQr() {
    if (!S.qr) return;
    var cv = document.createElement('canvas'); S.qr.dynamicPng(cv);
    cv.toBlob(function (blob) {
      if (!blob) return;
      var file = new File([blob], 'cascade-pay-' + S.req.ref + '.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file] }).catch(function () {}); return; }
      var u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = file.name; document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(u); }, 10000); say('QR saved. Look in Photos or Downloads.');
    }, 'image/png');
  }
  // Admin cancel: only before the payer said "sent" (the server refuses with money_may_be_sent otherwise; then "I have not sent it" comes first).
  function cancelReq() {
    var r = S.req; if (!r || S.busy) return; S.confirmCancel = false; S.busy = true; renderPay();
    return sb.rpc('staff_pay_admin_step_v1', { p_request_id: r.id, p_step: 'cancel' }).then(function (s) {
      var d = s.data; S.busy = false;
      if (d && d.reason === 'money_may_be_sent') { S.view = 'list'; S.listNote = ''; S.listMsg = 'Request ' + r.ref + ' was not cancelled: the money may already be sent. If it is yours, open it and tap I have not sent it first.'; clearSecrets(); return loadList().then(renderList); }
      if (s.error || !d || d.ok === false) { S.msg = A.refusal(d || { reason: 'offline' }); S.msgOk = false; return renderPay(); }
      clearSecrets(); redrawCard(r.id); S.view = 'list'; S.listMsg = ''; S.listNote = 'Request ' + r.ref + ' is cancelled. Its cleans and claims are back under Not yet requested.';
      return loadList().then(renderList);
    }, function () { S.busy = false; S.msg = A.refusal({ reason: 'offline' }); S.msgOk = false; renderPay(); });
  }
  function unpay() {
    var id = S.req.id;
    clearSecrets();
    var go = function () { S.view = 'list'; return loadList().then(renderList); };
    if (S.req.status === 'paying') return sb.rpc('staff_pay_admin_step_v1', { p_request_id: id, p_step: 'not_sent' }).then(function (s) { if (s.data && s.data.ok === false) S.listMsg = A.refusal(s.data); else redrawCard(id); return go(); }, go);
    return go();
  }

  function C_dropFrom(k) { if (S.form.from && S.form.from[k]) { delete S.form.from[k]; var n = $('C_from_' + k); if (n && n.parentNode) n.parentNode.removeChild(n); } } // typed over: no longer the screenshot's value
  root.addEventListener('input', function (ev) {
    var t = ev.target;
    if (t.id === 'C_amt') { S.form.amount = t.value; S.form.amountAuto = false; C_dropFrom('amount'); } else if (t.id === 'C_ref') { S.form.reference = t.value; C_dropFrom('reference'); } else if (t.id === 'C_ovr') S.form.override = t.checked ? 'on' : 'ask'; else return;
    var b = $('C_done'); if (b) b.disabled = !(A.ready(S.form) && !S.busy);
  });
  root.addEventListener('change', function (ev) {
    if (ev.target.id === 'A_payee' && S.u) { var pp = payees().filter(function (x) { return x.id === ev.target.value; })[0]; if (pp) { S.u.p.payee_user_id = pp.id; S.u.p.payee_name = pp.name; S.u.p.has_qr = pp.has_qr; renderUnreq(); } return; }
    if (ev.target.id === 'C_file' && ev.target.files && ev.target.files[0]) { S.form.file = ev.target.files[0]; S.form.uploaded = null; var rd = readShot(S.form.file); renderPay(); return rd; }
  });
  root.addEventListener('click', function (ev) {
    var t = ev.target.closest('[data-act]'); if (!t) return;
    var a = t.getAttribute('data-act');
    if (a === 'pay') openPay(t.getAttribute('data-id'));
    else if (a === 'unreq') openUnreq(t.getAttribute('data-id'))
    else if (a === 'ahead') openAhead();
    else if (a === 'u-ases') { var as = S.u.sel.advance[t.getAttribute('data-id')] || (S.u.sel.advance[t.getAttribute('data-id')] = { on: false, transport: false }); as.on = !as.on; renderUnreq(); }
    else if (a === 'u-asw') { var aw = S.u.sel.advance[t.getAttribute('data-id')] || (S.u.sel.advance[t.getAttribute('data-id')] = { on: false, transport: false }); aw.transport = !aw.transport; renderUnreq(); }
    else if (a === 'u-ses') { var us = S.u.sel.sessions[t.getAttribute('data-id')]; us.on = !us.on; renderUnreq(); }
    else if (a === 'u-sw') { var uw = S.u.sel.sessions[t.getAttribute('data-id')]; uw.transport = !uw.transport; renderUnreq(); }
    else if (a === 'u-clm') { var uc = t.getAttribute('data-id'); S.u.sel.claims[uc] = !S.u.sel.claims[uc]; renderUnreq(); }
    else if (a === 'u-pay') createRequest();
    else if (a === 'takeover-ask') { S.confirmTake = t.getAttribute('data-id'); renderList(); }
    else if (a === 'takecancel') { S.confirmTake = ''; renderList(); }
    else if (a === 'takeover') takeOver(t.getAttribute('data-id'));
    else if (a === 'copyamt') { copy(A.copyAmount(S.req.total), 'Amount'); }
    else if (a === 'cancel-ask') { S.confirmCancel = true; renderPay(); }
    else if (a === 'cancel-no') { S.confirmCancel = false; renderPay(); }
    else if (a === 'cancel-yes') cancelReq();
    else if (a === 'sent') { S.confirmSent = true; renderPay(); }
    else if (a === 'sent-no') { S.confirmSent = false; renderPay(); }
    else if (a === 'sent-yes') { S.confirmSent = false; markSent(); }
    else if (a === 'copyref') copy('CASCADE-' + S.req.ref, 'Reference');
    else if (a === 'saveqr') saveQr();
    else if (a === 'togglestatic') { S.showStatic = !S.showStatic; renderPay(); }
    else if (a === 'pickfile') { var f = $('C_file'); if (f) f.click(); }
    else if (a === 'settle') settle();
    else if (a === 'unpay') unpay();
    else if (a === 'tolist') { S.view = 'list'; S.loadErr = ''; S.list = null; render(); loadList().then(render); }
    else if (a === 'retry') { S.loadErr = ''; S.list = null; render(); loadList().then(render); }
  });
  root.addEventListener('click', function (ev) { // the app bar Back inside a pay view returns to the list, not out of the page
    var b = ev.target.closest('.appbar a'); if (b && S.view !== 'list') { ev.preventDefault(); if (S.u && S.u.busy && S.view === 'unreq') return; /* the request is being made: stay until it answers */ clearSecrets(); S.view = 'list'; loadList().then(render); }
  });
  window.addEventListener('pagehide', function () { clearSecrets(); S.form = { file: null, amount: '', reference: '', override: false, uploaded: null }; root.innerHTML = ''; });

  function render() {
    if (S.loadErr) {
      var msg = { signin: 'Sign in to the Staff app first, then open Pay staff.', denied: 'Paying staff is for the owner, admin and finance.', notready: 'Pay staff is not switched on yet. ' + ((typeof window !== 'undefined' && window.CS && window.CS.N_ask) ? window.CS.N_ask() : 'Ask the owner.') + '', offline: 'No connection.' }[S.loadErr];
      root.innerHTML = shell('Pay staff', '<div class="errbox">' + ICON('alert') + '<span>' + esc(msg) + '</span></div>' + (S.loadErr === 'signin' ? '<a class="btn btn-primary btn-block" href="../#signin" style="margin-top:12px">Sign in</a>' : S.loadErr === 'offline' ? '<button class="btn btn-secondary" type="button" data-act="retry" style="margin-top:12px">Try again</button>' : ''));
      return;
    }
    if (!S.list) { root.innerHTML = shell('Pay staff', '<div class="stack" style="margin-top:16px"><div class="skel" style="height:96px"></div><div class="skel" style="height:96px"></div></div>'); return; }
    if (S.view === 'list') renderList(); else if (S.view === 'unreq' && S.u) renderUnreq();
  }
  render();
  // 3.9.3 (Pay and expenses): ?req=<id> opens that request's Pay step (QR, then Mark as paid), ?u=<user id> that person's work not asked for yet. Anything else: the list.
  function deepLink() {
    var q = String((window.location && window.location.search) || ''), m = /[?&]req=([0-9a-fA-F-]{36})(?=&|$)/.exec(q), u = /[?&]u=([0-9a-fA-F-]{36})(?=&|$)/.exec(q);
    if (!S.loadErr && m && (S.list || []).some(function (x) { return x.id === m[1] && !theirs(x) && (x.status === 'requested' || x.status === 'paying'); })) return openPay(m[1]);
    if (!S.loadErr && u && (S.unreq || []).some(function (x) { return x.payee_user_id === u[1]; })) return openUnreq(u[1]);
    render();
  }
  loadList().then(deepLink);
})();
