/* Cascade Staff 3.9.1: Ask Cassy (#ask), owner and admin only, read only (global AK_Ask). Board BoatPiSSARijEqpttB8dHX, approved Dec 21.
   One question at a time goes to the server function admin-ask-cassy, which checks the account again, offers Cassy only her read tools
   and answers a change request without a model call. Questions and answers live in memory for this screen only; nothing is stored. */
(function () {
  'use strict';
  var FN = 'admin-ask-cassy', CALL_MS = 45000, S = null;
  var NOT_ROLE = 'Not available for your role';
  var SUGGEST = ['Who checks in next?', "What's low on stock?", "This month's figures", 'Any returning guests soon?'];
  var OPEN = { Bookings: ['#bookings', 'Open Bookings'], Guests: ['#guests', 'Open Guests'], Inventory: ['#stock', 'Open Inventory'], KPIs: ['#kpis', 'Open KPIs'] };
  var WORDS = { failed: "Cassy couldn't answer just now. Your question is still in the box.", daily_cap_reached: "Today's questions are used up. Try again tomorrow.", staff_access_denied: NOT_ROLE };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function isMgr(role) { return role === 'owner' || role === 'admin'; }
  function clock(iso) { var d = new Date(iso); if (!isFinite(d)) return ''; var m = new Date(d.getTime() + 8 * 3600000), h = m.getUTCHours(), mi = m.getUTCMinutes(); return ((h % 12) || 12) + ':' + (mi < 10 ? '0' : '') + mi + (h < 12 ? ' AM' : ' PM'); } // Manila, no daylight saving
  function listWords(a) { return a.length < 2 ? (a[0] || '') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }

  // ---- the server answer, shaped. Anything missing becomes an empty field, never a throw.
  function shape(d) {
    d = d && typeof d === 'object' ? d : {};
    var lines = Array.isArray(d.lines) ? d.lines.map(String).filter(Boolean).slice(0, 5) : [];
    var src = Array.isArray(d.sources) ? d.sources.map(String).filter(function (s) { return OPEN.hasOwnProperty(s); }) : [];
    return { decision: String(d.decision || ''), lines: lines, action: String(d.action || ''), sources: src, asOf: String(d.asOf || ''), readOnly: !!d.readOnly };
  }
  function errKind(r) {
    var e = r && r.data && r.data.error ? String(r.data.error) : '';
    if (!e && r && r.status === 429) e = 'daily_cap_reached';
    if (!e && r && r.status === 403) e = 'staff_access_denied';
    return WORDS.hasOwnProperty(e) ? e : 'failed';
  }

  function call(client, body) {
    return new Promise(function (resolve) {
      var done = false, t = setTimeout(function () { fin({ timeout: true }); }, CALL_MS);
      function fin(r) { if (done) return; done = true; clearTimeout(t); resolve(r); }
      try {
        if (!client || !client.functions || typeof client.functions.invoke !== 'function') return fin({ error: { message: 'offline' } });
        Promise.resolve(client.functions.invoke(FN, { body: body })).then(function (r) {
          var st = r && r.error && r.error.context && r.error.context.status;
          fin({ data: r && r.data, error: r && r.error, status: typeof st === 'number' ? st : null });
        }, function (e) { fin({ error: e || { message: 'failed' } }); });
      } catch (e) { fin({ error: e }); }
    });
  }
  function demoAnswer(q) {
    var now = new Date().toISOString();
    if (/^\s*(please\s+)?(log|add|record|create|delete|remove|cancel|change|update|edit|set|move|book|schedule|send|mark|approve|refund|pay)\b/i.test(q)) return { ok: true, readOnly: true, decision: 'Cassy can only look things up, so nothing was changed. Make the change on its own screen.', lines: [], sources: [], asOf: now };
    if (/stock|low/i.test(q)) return { ok: true, decision: 'Demo: 2 items are low.', lines: ['Demo item, 1 left', 'Demo item, 2 left'], sources: ['Inventory'], asOf: now };
    return { ok: true, decision: 'Demo: the next stay is a demo guest from Fri 26 Dec to Sun 28 Dec.', lines: ['2 guests, 2 nights'], sources: ['Bookings'], asOf: now };
  }

  // ---- drawing
  function answerHtml(a) {
    var src = a.sources.length ? '<span class="AK_src">From ' + esc(listWords(a.sources)) + (a.asOf ? ', as of ' + esc(clock(a.asOf)) : '') + '</span>' : '';
    var links = a.sources.slice(0, 2).map(function (s) { return '<a class="AK_lnk" href="' + OPEN[s][0] + '">' + esc(OPEN[s][1]) + '</a>'; }).join('');
    return '<div class="AK_ans card">' + (a.decision ? '<p>' + esc(a.decision) + '</p>' : '') +
      (a.lines.length ? '<ul>' + a.lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>' : '') +
      (a.action ? '<p class="AK_act">' + esc(a.action) + '</p>' : '') + src + links + '</div>';
  }
  function draw() {
    if (!S) return;
    var log = S.log.map(function (t) {
      return '<div class="AK_me"><span class="sr">You asked: </span>' + esc(t.q) + '</div>' + (t.a ? answerHtml(t.a) : '');
    }).join('');
    var tail = S.busy ? '<p class="AK_status" role="status">Checking…</p>' : S.err ? '<div class="AK_err" role="alert"><p>' + esc(WORDS[S.err]) + '</p>' + (S.err === 'failed' ? '<button class="btn btn-secondary" type="button" data-act="ak-retry">Try again</button>' : '') + '</div>' : '';
    S.el.innerHTML = '<div class="AK_root">' +
      '<div class="AK_top"><p class="sub AK_intro">Ask about stays, guests, stock or figures. Cassy can look things up but can\'t change anything.</p><span class="AK_chip">Read only</span></div>' +
      (S.log.length ? '' : '<h2 class="AK_sec">Try asking</h2><div class="AK_sugs">' + SUGGEST.map(function (q, i) { return '<button class="AK_sug" type="button" data-act="ak-sug" data-i="' + i + '">' + esc(q) + '</button>'; }).join('') + '</div>') +
      '<div class="AK_log" role="log" aria-live="polite">' + log + tail + '</div>' +
      '<form class="AK_form"><label class="sr" for="AK_q">Your question</label><input id="AK_q" type="text" maxlength="500" autocomplete="off" placeholder="Type a question" value="' + esc(S.draft) + '"' + (S.busy ? ' disabled' : '') + '>' +
      '<button class="AK_send" type="submit" aria-label="Send"' + (S.busy ? ' disabled' : '') + '>' + (typeof window !== 'undefined' && window.ICON ? window.ICON('send') : '&#10148;') + '</button></form></div>';
  }

  function ask(q) {
    q = String(q || '').trim(); if (!S || !q || S.busy) return;
    var mine = S; S.draft = q; S.err = ''; S.busy = true; draw();
    var p = S.opts.demo ? Promise.resolve({ data: demoAnswer(q) }) : call(S.opts.client, { question: q });
    p.then(function (r) {
      if (S !== mine) return;
      S.busy = false;
      if (r && r.data && r.data.ok) { S.log.push({ q: q, a: shape(r.data) }); S.draft = ''; }
      else S.err = errKind(r);
      draw();
      var f = S.el.querySelector && S.el.querySelector('#AK_q'); if (f && f.focus) f.focus();
    });
  }
  function onClick(ev) {
    var t = ev.target && ev.target.closest ? ev.target.closest('[data-act]') : null; if (!t) return;
    var a = t.getAttribute('data-act');
    if (a === 'ak-sug') ask(SUGGEST[+t.getAttribute('data-i')]);
    if (a === 'ak-retry') ask(S.draft);
  }
  function onSubmit(ev) { if (ev.preventDefault) ev.preventDefault(); if (!S) return; var f = S.el.querySelector('#AK_q'); ask(f ? f.value : S.draft); }
  function onInput(ev) { if (S && ev.target && ev.target.id === 'AK_q') S.draft = ev.target.value; }

  function mount(el, o) {
    if (S) unmount(); o = o || {};
    if (!isMgr(o.role)) { el.innerHTML = '<div class="AK_root"><p class="sub" role="status">' + esc(NOT_ROLE) + '</p></div>'; return; } // no call is made
    S = { el: el, opts: o, log: [], busy: false, err: '', draft: '' };
    el.addEventListener('click', onClick); el.addEventListener('submit', onSubmit); el.addEventListener('input', onInput);
    draw();
  }
  function unmount() { var ST = S; if (!ST) return; S = null; try { ST.el.removeEventListener('click', onClick); ST.el.removeEventListener('submit', onSubmit); ST.el.removeEventListener('input', onInput); } catch (e) { /* gone with the screen */ } }
  var out = { mount: mount, unmount: unmount, reset: function () { S = null; }, _state: function () { return S; }, shape: shape, errKind: errKind, clock: clock, SUGGEST: SUGGEST, FN: FN };
  if (typeof window !== 'undefined') window.AK_Ask = out;
  if (typeof module !== 'undefined' && module.exports) module.exports = out;
})();
