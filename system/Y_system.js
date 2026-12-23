/* Cascade Staff 3.4.71: System (#system), owner and admin only, read only (global Y_System). One server read, system_status_v1, drawn after the page; Refresh asks again,
   nothing polls. It shows which jobs and checks are working, late, failing or silent, and the open findings. No switch, no run-now button, no acknowledge: a finding is
   acknowledged in Telegram. A failed read says it could not load and never a default "all fine". Times are Manila time (M_MSG, shared with the guest-message screens). */
(function () {
  'use strict';
  var S = null;
  function L() { return window.M_MSG; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function icon(n, s) { try { return window.ICON ? window.ICON(n, s || 's16') : ''; } catch (e) { return ''; } }
  function isMgr(role) { return role === 'owner' || role === 'admin'; }
  var RPC_MS = 15000;
  var NOT_ROLE = 'Not available for your role', FAIL_WORDS = 'Could not load.';
  var STATES = {
    ok: { word: 'OK', tone: 'ok', icon: 'check' }, late: { word: 'Late', tone: 'warn', icon: 'clock' },
    failing: { word: 'Failing', tone: 'danger', icon: 'alert' }, no_signal: { word: 'No signal', tone: 'neutral', icon: 'info' }
  };
  function known(s) { return Object.prototype.hasOwnProperty.call(STATES, s); }
  function stateOf(s) { return known(s) ? STATES[s] : { word: 'Unknown', tone: 'neutral', icon: 'info' }; } // an unknown state is shown as unknown, never as fine
  var WORST = { failing: 0, late: 2, no_signal: 3, ok: 4 }; // 3.11.0 (board SystemAfter): worst first; an unknown state sits right after failing, never beside the fine ones
  function rank(s) { return known(s) ? WORST[s] : 1; }

  // ---- "last worked 12 min ago": relative inside a day, then the Manila day and hour (M_MSG.fmtAt). '' when unknown (never a made-up time).
  function rel(iso, now) {
    var ms = typeof iso === 'string' ? Date.parse(iso) : NaN; if (!isFinite(ms)) return '';
    now = now == null ? L().now() : now; var diff = now - ms;
    if (diff < 0) diff = 0;
    if (diff < 60000) return 'just now';
    if (diff < 3600000) return Math.floor(diff / 60000) + ' min ago';
    if (L().dayNo(ms) === L().dayNo(now) && diff < 86400000) return Math.floor(diff / 3600000) + ' h ago';
    return L().fmtAt(iso, now).replace(/^(Today|Yesterday)/, function (w) { return w.toLowerCase(); }); // it always stands inside a sentence
  }

  // ---- the answer, checked. Anything that is not the contract shape is a failed read, never a quiet empty list.
  function clean(d) {
    if (!d || typeof d !== 'object' || Array.isArray(d) || !Array.isArray(d.jobs) || !Array.isArray(d.findings)) return null; // the counts are worked out below from the rows; a missing or wrong counts object is never read as 0
    var jobs = [], finds = [];
    d.jobs.forEach(function (j) {
      if (j && typeof j === 'object' && j.key) jobs.push({ key: String(j.key), area: j.area ? String(j.area) : '', name: j.name ? String(j.name) : String(j.key), state: String(j.state || ''),
        last_success_at: j.last_success_at || null, last_run_at: j.last_run_at || null, expected_every_minutes: j.expected_every_minutes == null ? null : j.expected_every_minutes, interval_known: j.interval_known === true, detail: j.detail ? String(j.detail) : '' });
    });
    d.findings.forEach(function (f) { if (f && typeof f === 'object' && f.key) finds.push({ key: String(f.key), severity: f.severity ? String(f.severity) : '', title: f.title ? String(f.title) : 'Finding', area: f.area ? String(f.area) : '', opened_at: f.opened_at || null, reopen_cause: f.reopen_cause ? String(f.reopen_cause) : null }); });
    var c = { ok: 0, late: 0, failing: 0, no_signal: 0, unknown: 0, open_findings: finds.length };
    jobs.forEach(function (j) { if (known(j.state)) c[j.state]++; else c.unknown++; }); // a job in a state we do not know needs a look: it is never counted as fine
    return { generated_at: d.generated_at || null, jobs: jobs, findings: finds, counts: c };
  }
  function needJobs(d) { var c = d.counts; return (c.late || 0) + (c.failing || 0) + (c.unknown || 0); } // late, failing and unknown-state jobs
  function needCount(d) { return needJobs(d) + (d.counts.open_findings || 0); } // what needs a look: those jobs plus open findings; a job that has never reported is shown, not alarmed
  function summaryWords(d) {
    var j = needJobs(d), f = d.counts.open_findings || 0, p = [];
    if (j) p.push(j + (j === 1 ? ' job' : ' jobs')); if (f) p.push(f + (f === 1 ? ' finding' : ' findings'));
    if (p.length) return p.join(' and ') + (j + f === 1 ? ' needs a look' : ' need a look');
    return d.counts.no_signal > 0 ? 'All OK. ' + d.counts.no_signal + ' ' + (d.counts.no_signal === 1 ? 'has' : 'have') + ' not reported yet' : 'All OK';
  }
  // st: { phase: 'idle'|'loading'|'ok'|'fail'|'denied', data }. Today's quiet link text; '' while nothing is known.
  function todayLinkText(st) {
    if (!st || st.phase === 'idle' || st.phase === 'loading') return '';
    if (st.phase === 'fail') return 'System: could not check';
    if (st.phase !== 'ok' || !st.data) return '';
    var n = needCount(st.data); return n > 0 ? 'System: ' + n + (n === 1 ? ' needs a look' : ' need a look') : 'System: all OK';
  }
  function todayLinkHtml(st, role) {
    if (!isMgr(role)) return ''; var w = todayLinkText(st); if (!w) return '';
    return '<a class="Y_today' + (st.phase === 'fail' || (st.data && needCount(st.data) > 0) ? ' Y_look' : '') + '" href="#system">' + icon('checks') + '<span>' + esc(w) + '</span></a>';
  }

  // ---- calling the server (a timeout and a thrown error both come back as an error, never a hang)
  function callRpc(client, name, args) {
    return new Promise(function (resolve) {
      var done = false, t = setTimeout(function () { fin({ data: null, error: { message: 'timeout' } }); }, RPC_MS);
      function fin(r) { if (done) return; done = true; clearTimeout(t); resolve(r); }
      try {
        if (!client || typeof client.rpc !== 'function') return fin({ data: null, error: { message: 'offline' } });
        Promise.resolve(client.rpc(name, args)).then(function (r) { fin(r || { data: null, error: { message: 'failed to fetch' } }); }, function (e) { fin({ data: null, error: e || { message: 'failed to fetch' } }); });
      } catch (e) { fin({ data: null, error: e }); }
    });
  }
  function errCode(e) { return e && (e.code || (e.error && e.error.code)) || ''; }
  function errMsg(e) { return String((e && (e.message || (e.error && e.error.message))) || e || ''); }
  function denied(e) { return String(errCode(e)) === '42501' || /not_allowed|permission denied/i.test(errMsg(e)); }

  // ---- demo data (memory only): one job of each state and one open finding, in the contract shape
  function demoStatus() {
    var n = L().now(), at = function (min) { return new Date(n - min * 60000).toISOString(); };
    return { generated_at: new Date(n).toISOString(), jobs: [
      { key: 'calendar_sync', area: 'Bookings and calendar', name: 'Calendar sync', state: 'ok', last_success_at: at(12), last_run_at: at(12), expected_every_minutes: 30, interval_known: true, detail: null },
      { key: 'guest_messages', area: 'Guest messages', name: 'Guest message sender', state: 'late', last_success_at: at(190), last_run_at: at(5), expected_every_minutes: 60, interval_known: true, detail: 'Has not finished a run on time' },
      { key: 'nightly_check', area: 'Monitoring', name: 'Nightly check', state: 'failing', last_success_at: at(3000), last_run_at: at(20), expected_every_minutes: 1440, interval_known: true, detail: 'The last 3 runs stopped with an error' },
      { key: 'rain_alert', area: 'Power and weather', name: 'Rain alert', state: 'no_signal', last_success_at: null, last_run_at: null, expected_every_minutes: null, interval_known: false, detail: 'Has not reported yet' }
    ], findings: [
      { key: 'd1', severity: 'red', title: 'Guest message sender stopped', area: null, opened_at: at(40) },
      { key: 'd2', severity: 'red', title: 'Payout total differs from the ledger', area: null, opened_at: at(4400), reopen_cause: 'snooze_ended' },
      { key: 'd3', severity: 'yellow', title: 'A monitor has not reported for a day', area: null, opened_at: at(1500) },
      { key: 'd4', severity: 'red', title: 'Cleaner pay is above the usual range', area: null, opened_at: at(300) }],
    counts: { ok: 1, late: 1, failing: 1, no_signal: 1, open_findings: 4 } };
  }
  function api(o) {
    o = o || {};
    function status() {
      var p = o.demo ? Promise.resolve().then(function () { return { data: demoStatus(), error: null }; }) : callRpc(o.client, 'system_status_v1', {});
      return p.then(function (r) {
        if (r && r.error) return denied(r.error) ? { ok: false, denied: true, words: NOT_ROLE } : { ok: false, words: FAIL_WORDS };
        var d = clean(r && r.data); return d ? { ok: true, data: d } : { ok: false, words: FAIL_WORDS };
      });
    }
    // D-463: the plain reason of each finding (staff_verifier_findings_v1), by key. null when the function is missing or the read fails: the old lines stay.
    function reasons() {
      var C = typeof window !== 'undefined' && window.CS; if (o.demo) return Promise.resolve({ d1: { title: 'Guest message sender stopped', sub: 'No guest message went out for 3 hours.' }, d2: { title: 'Payout total differs from the ledger', sub: 'The payout is 1,200 less than the ledger shows.' }, d3: { title: 'A monitor has not reported for a day', sub: 'The nightly check sent nothing since yesterday.' }, d4: { title: 'Cleaner pay is above the usual range', sub: 'This week is 40% above the 8-week average.' } });
      if (!C || !C.V_clean) return Promise.resolve(null);
      return callRpc(o.client, 'staff_verifier_findings_v1', {}).then(function (r) {
        if (!r || r.error) return null; var l = C.V_clean(r.data); if (!l) return null;
        var m = {}; l.forEach(function (f) { m[f.key] = f; }); return m;
      });
    }
    function ack(key) { return callRpc(o.client, 'ack_verifier_finding_v1', { p_key: key }).then(function (r) { return !(r && r.error) && !(r && r.data && r.data.ok === false); }); }
    // R1: { ok, code (the error code, if any), closed (the server found no open finding: it closed since the page drew) }
    function accept(key, why) { return callRpc(o.client, 'accept_verifier_finding_v1', { p_key: key, p_reason: why }).then(function (r) { var e = r && r.error, d = r && r.data; return { ok: !e && !(d && d.ok === false), code: e && e.code ? String(e.code) : '', closed: !e && !!d && d.ok !== false && d.outcome === 'not_found' }; }); }
    return { status: status, reasons: reasons, ack: ack, accept: accept };
  }

  // ---- drawing
  function failBox(words) { return '<div class="M_fail Y_fail" role="alert"><span>' + esc(words) + '</span><button class="btn btn-ghost btn-sm M_btn" type="button" data-sy="refresh">Try again</button></div>'; }
  // 3.11.0 (board SystemAfter): one card of findings and one card of jobs, a row each. The group name is in the sub line; the status is a word on the right, coloured only when it needs someone.
  function row(t, sub, extra) { return '<span class="mid"><span class="t">' + esc(t) + '</span>' + (sub ? '<span class="s">' + esc(sub) + '</span>' : '') + (extra || '') + '</span>'; }
  function sent(a) { return a.filter(Boolean).map(function (x) { x = String(x).replace(/[.\s]+$/, ''); return x.charAt(0).toUpperCase() + x.slice(1); }).join('. '); }
  function jobHtml(j, now) {
    var st = stateOf(j.state), when = !j.last_success_at ? (j.last_run_at ? 'last ran ' + rel(j.last_run_at, now) : 'has not reported yet') : 'last worked ' + rel(j.last_success_at, now), same = j.detail.toLowerCase().replace(/[.\s]+$/, '') === when;
    return '<div class="rowi Y_job"><span class="Y_ic Y_ic-' + st.tone + '" aria-hidden="true">' + icon(st.icon, 's20') + '</span>' + row(j.name, sent([j.area, same ? '' : j.detail, when])) + '<b class="Y_w Y_w-' + st.tone + '">' + esc(st.word) + '</b></div>';
  }
  var BACK = { snooze_ended: 'Back: the 3-day snooze ended and it is still wrong.', changed: 'Back: the figures behind it changed.', came_back: 'Back: it was fixed, then came back.' };
  var BACK_S = { snooze_ended: 'Back after a 3-day snooze', changed: 'Back, the figures changed', came_back: 'Back after a fix' };
  // The first finding is open; the others are rows that open the same links with their full text.
  function findHtml(f, now, i) {
    var rs = S && S.vf && S.vf[f.key], back = (rs && rs.reopen_cause) || f.reopen_cause, mine = rs && S && S.o && S.o.role && isMgr(S.o.role), red = f.severity === 'red', t = rs ? rs.title : f.title, dis = S && S.busy ? ' disabled' : '';
    var opened = f.opened_at ? 'Opened ' + rel(f.opened_at, now) : '', sub = rs && rs.sub, more = back && BACK[back] ? '<span class="s">' + esc(BACK[back]) + '</span>' : '', acts = '';
    if (mine && S.acceptKey === f.key) {
      var txt = S.acceptText || '';
      acts = '<div class="Y_acc"><label class="M_tt" id="sy-why-l" for="sy-why">Why is this correct?</label><textarea id="sy-why" class="Y_ta" rows="2" data-sy-text="1" aria-labelledby="sy-why-l">' + esc(txt) + '</textarea><span class="M_why">It stays closed until the figures behind it change.</span>' +
        '<span class="Y_two"><button class="btn btn-primary btn-sm M_btn" type="button" data-sy="acc-save" data-key="' + esc(f.key) + '"' + (txt.trim().length < 3 || S.busy ? ' disabled' : '') + '>' + icon('check') + 'Save reason</button><button class="btn btn-secondary btn-sm M_btn" type="button" data-sy="acc-no">Keep open</button></span></div>';
    } else if (mine) {
      acts = '<span class="LC_links"><button class="LC_link" type="button" data-sy="ack" data-key="' + esc(f.key) + '"' + dis + ' aria-label="' + esc((red ? 'Snooze 3 days: ' : 'Mark handled: ') + t) + '">' + (red ? 'Snooze 3 days' : 'Mark handled') + '</button>' +
        '<button class="LC_link" type="button" data-sy="acc-open" data-key="' + esc(f.key) + '"' + dis + ' aria-label="' + esc('Accept with a reason: ' + t) + '">Accept</button></span>';
    }
    if (i === 0) return '<div class="Y_find Y_first" data-find="' + esc(f.key) + '">' + row(t, sent([sub, opened]), more) + acts + '</div>';
    if (!acts && !more) return '<div class="Y_find Y_first" data-find="' + esc(f.key) + '">' + row(t, sent([sub, opened])) + '</div>';
    return '<details class="Y_find" data-find="' + esc(f.key) + '"' + (S.acceptKey === f.key || (S.open && S.open[f.key]) ? ' open' : '') + '><summary class="rowi">' + row(t, sent([sub || opened, back && BACK_S[back]])) + '<span class="chev turn" aria-hidden="true">' + icon('chev') + '</span></summary><div class="Y_in">' + (sub && opened ? '<span class="s">' + esc(opened) + '</span>' : '') + more + acts + '</div></details>';
  }
  // D-463: the findings this page can close (an owner or admin, with each one's reason read). Mark all asks first, for exactly the checks listed when it asked (one that arrives later stays open).
  function ackable(d) { return S && S.vf && S.o && isMgr(S.o.role) ? d.findings.filter(function (f) { return S.vf[f.key]; }).map(function (f) { return f.key; }) : []; }
  function markAllHtml(ak) {
    if (S.askAll && S.askKeys) return '<div class="qk_ask" role="alert"><span>' + esc('Mark all ' + S.askKeys.length + ' handled? Red ones come back in 3 days if still wrong.') + '</span><span class="row-wrap"><button class="btn btn-primary btn-sm M_btn" type="button" data-sy="all-yes"' + (S.busy ? ' disabled' : '') + '>Yes, mark all</button><button class="btn btn-secondary btn-sm M_btn" type="button" data-sy="all-no">Keep</button></span></div>';
    return '';
  }
  function head(t, n, right) { return '<div class="Y_hd"><h2 class="hd">' + esc(t) + ' <span class="M_n">' + n + '</span></h2>' + (right || '') + '</div>'; }
  function bodyHtml() {
    var h = '<div class="M_root Y_root">';
    if (S.phase === 'denied') return h + '<section class="card glass"><p class="sub" role="alert" style="margin:0">' + esc(NOT_ROLE) + '</p></section></div>';
    if (S.phase === 'fail') return h + failBox(S.words) + '</div>';
    if (S.phase !== 'ok') return h + '<div class="skel" style="height:120px"></div></div>';
    var d = S.data, now = L().now(), ak = ackable(d), mgr = S.vf && S.o && isMgr(S.o.role), jobs = d.jobs.map(function (j, k) { return [rank(j.state), k, j]; }).sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    h += '<div class="Y_top"><p class="sub">' + esc(sent([summaryWords(d), d.generated_at ? 'Checked ' + rel(d.generated_at, now) : ''])) + '</p><button class="LC_link" type="button" data-sy="refresh"' + (S.busy ? ' disabled' : '') + '>' + icon('refresh') + (S.busy ? 'Checking…' : 'Refresh') + '</button></div>';
    if (!d.jobs.length && !d.findings.length) h += '<section class="card glass"><p class="sub" style="margin:0">No jobs are listed. That does not mean everything is fine.</p></section>';
    if (d.findings.length) h += '<section aria-label="To look at">' + head('To look at', d.findings.length, ak.length > 1 && !S.askAll ? '<button class="LC_link" type="button" data-sy="all-ask"' + (S.busy ? ' disabled' : '') + ' aria-label="' + esc('Mark all ' + ak.length + ' handled') + '">Mark all handled</button>' : '') + markAllHtml(ak) +
      '<div class="card glass list Y_card">' + d.findings.map(function (f, k) { return findHtml(f, now, k); }).join('') + '</div>' + (mgr ? '' : '<p class="help">To acknowledge a finding, use Telegram.</p>') + '</section>';
    if (jobs.length) h += '<section aria-label="Jobs">' + head('Jobs', jobs.length) + '<div class="card glass list Y_card">' + jobs.map(function (x) { return jobHtml(x[2], now); }).join('') + '</div></section>';
    return h + '<p class="help M_live" role="status">' + esc(S.note || '') + '</p></div>';
  }
  // 3.11.0: a finding the person opened stays open when the page draws again, and the focus stays on the link that was used (or goes into the reason field).
  function draw() {
    if (!S) return; var q = S.el.querySelectorAll ? S.el.querySelectorAll('details[data-find]') : []; S.open = S.open || {}; [].forEach.call(q, function (x) { S.open[x.getAttribute('data-find')] = x.open; });
    S.el.innerHTML = bodyHtml(); var f = S.focus, n = f && S.el.querySelector ? S.el.querySelector(f) : null; S.focus = ''; if (n && n.focus) n.focus();
  }
  function load() {
    var ST = S; if (!ST || ST.busy) return Promise.resolve();
    ST.busy = true; if (ST.phase !== 'ok') ST.phase = 'loading'; draw();
    return ST.api.status().then(function (r) { return r.ok ? ST.api.reasons().then(function (m) { ST.vf = m; return r; }, function () { ST.vf = null; return r; }) : r; }).then(function (r) {
      if (S !== ST) return; ST.busy = false;
      if (r.ok) { ST.phase = 'ok'; ST.data = r.data; ST.note = 'Updated'; } else if (r.denied) { ST.phase = 'denied'; ST.data = null; ST.note = ''; } else { ST.phase = 'fail'; ST.words = r.words; ST.data = null; ST.note = ''; }
      draw(); try { if (L().announce && ST.note) L().announce(ST.note); } catch (e) { /* no live region here */ }
    });
  }
  // D-463: one event after a close, for the other side to reload its list (the shell's Today lists listen; this page listens for the shell's sheet).
  function changed() { try { if (typeof window !== 'undefined' && typeof CustomEvent === 'function') window.dispatchEvent(new CustomEvent('cs-checks-changed', { detail: { from: 'system' } })); } catch (e) { /* no window events here */ } }
  function onChanged(ev) { if (S && S.phase === 'ok' && !S.busy && !(ev && ev.detail && ev.detail.from === 'system')) load(); }
  function onClick(ev) {
    var t = ev.target && ev.target.closest ? ev.target.closest('[data-sy]') : null; if (!t || !S || S.phase === 'denied') return;
    if (t.getAttribute('data-sy') === 'refresh') return void load();
    var act = t.getAttribute('data-sy');
    if (act === 'all-ask' && S.data) { S.askAll = true; S.askKeys = ackable(S.data); S.focus = '[data-sy="all-yes"]'; return void draw(); }
    if (act === 'acc-open' && isMgr(S.o.role)) { S.acceptKey = t.getAttribute('data-key'); S.acceptText = ''; S.focus = '#sy-why'; return void draw(); }
    if (act === 'acc-no') { S.focus = '[data-sy="acc-open"][data-key="' + String(S.acceptKey).replace(/["\\]/g, '') + '"]'; S.acceptKey = null; return void draw(); }
    if (act === 'all-no') { S.askAll = false; S.askKeys = null; S.focus = '[data-sy="all-ask"]'; return void draw(); }
    if (act === 'all-yes' && isMgr(S.o.role) && !S.busy && S.askKeys && S.askKeys.length) {
      var keys = S.askKeys, bad = false, ST = S; S.askAll = false; S.askKeys = null; S.busy = true; draw();
      return void keys.reduce(function (p, k) { return p.then(function () { return ST.api.ack(k).then(function (ok) { if (!ok) bad = true; }); }); }, Promise.resolve()).then(function () {
        changed(); if (S !== ST) return; ST.busy = false; var msg = bad ? 'Some did not save. Try again.' : 'All marked handled.';
        return load().then(function () { if (S !== ST) return; ST.note = msg; draw(); try { if (L().announce) L().announce(msg); } catch (e) { /* no live region here */ } });
      });
    }
    if (act === 'acc-save' && isMgr(S.o.role) && !S.busy) { // R1: Accept keeps the finding closed until the figures behind it change; the reason is 3 or more characters
      var ak2 = t.getAttribute('data-key'), why = (S.acceptText || '').trim(), AS = S; if (why.length < 3) return;
      S.busy = true; draw();
      return void S.api.accept(ak2, why).then(function (r) {
        var ok = r.ok; if (S !== AS) { if (ok) changed(); return; } AS.busy = false; if (ok) { AS.acceptKey = null; AS.acceptText = ''; } // an error keeps the typed text
        var msg = ok ? (r.closed ? 'This finding is already closed.' : 'Accepted. It stays closed until the figures change.') : r.code === '42501' ? 'Only the owner or an admin can accept this.' : r.code === '22023' ? 'Give a reason of 3 or more letters.' : 'That did not save. Try again.';
        if (!ok) { AS.note = msg; draw(); return; }
        changed(); return load().then(function () { if (S !== AS) return; AS.note = msg; draw(); try { if (L().announce) L().announce(msg); } catch (e) { /* no live region here */ } });
      });
    }
    if (t.getAttribute('data-sy') === 'ack' && isMgr(S.o.role) && !S.busy) { // D-463: closing one never changes a reading; a failed write says so and keeps the row
      var key = t.getAttribute('data-key'); S.busy = true; draw();
      return void S.api.ack(key).then(function (ok) { if (!S) { if (ok) changed(); return; } S.busy = false; S.note = ok ? (sevOf(key) === 'red' ? 'Snoozed for 3 days.' : 'Marked handled.') : 'That did not save. Try again.'; draw(); try { if (L().announce) L().announce(S.note); } catch (e) { /* no live region here */ } if (ok) { var AN = S.note, AS2 = S; S.busy = false; changed(); return load().then(function () { if (S === AS2) { AS2.note = AN; draw(); } }); } });
    }
  }
  function onInput(e) { if (S && e.target && e.target.hasAttribute('data-sy-text')) { S.acceptText = e.target.value; var b = S.el.querySelector('[data-sy="acc-save"]'); if (b) b.disabled = S.busy || e.target.value.trim().length < 3; } }
  function sevOf(key) { var l = S && S.data ? S.data.findings : [], i; for (i = 0; i < l.length; i++) if (l[i].key === key) return l[i].severity; return ''; }
  function mount(el, o) {
    if (S) unmount(); o = o || {};
    var ST = S = { el: el, o: o, phase: 'loading', data: null, words: '', busy: false, note: '', api: api({ client: o.client || null, demo: !!o.demo }) };
    if (!isMgr(o.role)) { ST.phase = 'denied'; draw(); return Promise.resolve(); } // a role that may not open it never makes the call
    el.addEventListener('input', onInput); el.addEventListener('click', onClick); try { window.addEventListener('cs-checks-changed', onChanged); } catch (e) { /* no window events here */ }
    draw();
    return load();
  }
  function unmount() { var ST = S; if (!ST) return; S = null; try { ST.el.removeEventListener('click', onClick); ST.el.removeEventListener('input', onInput); window.removeEventListener('cs-checks-changed', onChanged); } catch (e) { /* gone with the screen */ } }
  var out = { mount: mount, unmount: unmount, reset: function () { S = null; }, _state: function () { return S; }, api: api, todayLinkText: todayLinkText, todayLinkHtml: todayLinkHtml, summaryWords: summaryWords, needCount: needCount, rel: rel, stateOf: stateOf, clean: clean, isMgr: isMgr, NOT_ROLE: NOT_ROLE };
  if (typeof window !== 'undefined') window.Y_System = out;
  if (typeof module !== 'undefined' && module.exports) module.exports = out;
})();
