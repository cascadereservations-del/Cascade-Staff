/* Cascade Staff 3.6.0: Front door (#unlock, global U_Unlock). One round button, one tap, the result. 3.9.2 (owner ask, Dec 21): no PIN or password on any door action; being signed in is the check. Every press goes to the server function entry-unlock,
   which checks the account, the grant, the pause switch and the limits, opens the door and tells the owner. Nothing here opens a door by itself.
   3.8.1 (owner ask 2026-12-19: the link as a button in the app): with the eKey link setup the server answers code link_page and the key's
   eKey page address, for this one press only; the phone opens that page at once and the person taps Unlock there. The address is never kept, shown or logged here.
   When the server says in_app (the page's host lets this app frame it), the page opens in a full-screen sheet inside the app with Close and
   Open in browser; otherwise it opens in the browser. The sheet's address lives only in the open sheet and goes when it closes. #unlock/settings is the owner's page (the registered staff with the key each holds,
   the keys on the server as Set or Not set with the host only, "Unlocks from this app", Pause all). No person is named in this file: names, roles and
   keys all come from the server (the registered staff list and the names of the keys it holds). The server decides who is the owner; the page only draws what it is told. Times are Manila time. */
(function () {
  'use strict';
  var S = null;
  var FN = 'entry-unlock', CALL_MS = 15000, UNLOCK_MS = 35000; // the API path may make three TTLock calls
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function icon(n, s) { try { return window.ICON ? window.ICON(n, s || 's16') : ''; } catch (e) { return ''; } }
  function uuid() {
    try { if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID(); } catch (e) { /* fall through */ }
    var h = '0123456789abcdef', s = '', i; for (i = 0; i < 32; i++) s += h[Math.floor(Math.random() * 16)];
    return s.slice(0, 8) + '-' + s.slice(8, 12) + '-4' + s.slice(13, 16) + '-a' + s.slice(17, 20) + '-' + s.slice(20, 32);
  }

  // ---- what each server answer means to the person at the door. An unknown answer is never "opened".
  var WORDS = {
    locked: 'Unlocks are locked for a few minutes. Try again in 15 minutes.', paused: 'Door unlocks are on hold for now. The keypad code or spare key will get you in.',
    too_soon: 'Wait a few seconds, then try again.', too_many: 'Too many unlocks just now. Try again in a few minutes.',
    not_allowed: 'Your account cannot unlock this door.', no_grant: 'Your account cannot unlock this door.', staff_access_denied: 'Your account cannot unlock this door.',
    staff_off: 'Door unlocks are turned off for staff right now. The keypad code or spare key will get you in.',
    no_key: 'The app key is still being set up. The keypad code or spare key will get you in.',
    not_opened: 'Not opened this time. The keypad code or spare key will get you in.',
    not_locked: 'Not locked this time. Check the door.',
    unknown_lock: 'We could not tell if it locked. Check the door.',
    no_api: 'Your account cannot lock the door from the app.',
    backup: 'No answer from the lock. Check the door. Open the TTLock key.',
    backup_lock: 'No answer from the lock. Check the door. Tap Lock on the TTLock key.',
    no_answer: 'No answer from the lock. Check the door.',
    lock_failed: 'Could not reach the door just now. Press Lock again, or check the door.',
    unknown: 'We could not tell if it opened. Check the door before you try again.',
    failed: 'Could not reach the door just now. Try again, or use the keypad code or spare key.'
  };
  var NO_ANSWER = /^(api_unreachable|api_unlock_failed|api_lock_failed|adapter_failed)$/;
  // the answer of a press, as { kind: 'opened' | 'shut' (locked the door) | 'link' | 'backup' | <a WORDS key> }
  function readUnlock(r) {
    if (!r || r.timeout) return { kind: 'unknown' };
    var d = r.data;
    if (r.error || !d || typeof d !== 'object') return { kind: r.status === 403 ? 'staff_access_denied' : 'failed' };
    if (d.ok === true && d.code === 'link_page') return typeof d.open_url === 'string' && /^https:\/\/[a-z0-9.-]+(\/|\?|$)/i.test(d.open_url) ? { kind: d.backup === true ? 'backup' : 'link', url: d.open_url, inApp: d.in_app === true } : { kind: 'failed' };
    // the server got no answer from the lock: never say it did not open
    if (d.ok === true && d.opened !== true && d.locked !== true && NO_ANSWER.test(String(d.code))) return { kind: 'no_answer' };
    if (d.ok === true) return { kind: d.opened === true ? 'opened' : d.locked === true ? 'shut' : d.locked === false ? 'not_locked' : 'not_opened' };
    var e = String(d.error || '');
    return { kind: Object.prototype.hasOwnProperty.call(WORDS, e) && e !== 'unknown' ? e : 'failed' };
  }

  // ---- calling the server function (a timeout and a thrown error come back as answers, never a hang)
  function call(client, body, ms) {
    return new Promise(function (resolve) {
      var done = false, t = setTimeout(function () { fin({ timeout: true }); }, ms || CALL_MS);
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

  var DEMO_STAFF = { on: true };
  // ---- demo answers (memory only).
  function demoAnswer(body, role) {
    var a = body.action;
    if (a === 'mine') return { ok: true, buttons: [{ entry_key: 'front_door', label: 'Front door' }], owner: role === 'owner', paused: false, owner_name: 'Demo owner', staff_on: DEMO_STAFF.on, can_switch: role === 'owner' || role === 'admin', api: role === 'owner' || role === 'admin' };
    if (a === 'staff') { DEMO_STAFF.on = !!body.on; return { ok: true, staff_on: DEMO_STAFF.on }; }
    if (a === 'unlock') return { ok: true, opened: true, code: 'demo' };
    if (a === 'lock') return { ok: true, opened: false, locked: true, code: 'demo' };
    if (a === 'overview') {
      if (role !== 'owner') return { ok: false, error: 'not_owner' };
      var n = Date.now(), at = function (m) { return new Date(n - m * 60000).toISOString(); };
      return { ok: true, paused: false, adapter: 'link', door: { entry_key: 'front_door', label: 'Front door' },
        staff: [{ user_id: 'demo-1', name: 'Demo owner', role: 'owner', owner: true, key_name: 'main' }, { user_id: 'demo-2', name: 'Demo admin', role: 'admin', owner: false, key_name: 'main' },
          { user_id: 'demo-3', name: 'Demo cleaner', role: 'cleaner', owner: false, key_name: 'second' }],
        log: [{ name: 'Demo cleaner', at: at(35), result: 'opened', key_name: 'second' }, { name: 'Demo admin', at: at(300), result: 'wrong_pin', key_name: 'main' }, { name: 'Demo admin', at: at(302), result: 'opened', key_name: 'main' }],
        keys: { links: [{ key: 'main', set: true, host: 'e.linkekey.com' }, { key: 'second', set: true, host: 'e.linkekey.com' }], api: { set: false } } };
    }
    if (a === 'pause' || a === 'resume') return { ok: true, paused: a === 'pause' };
    if (a === 'grant') return { ok: true, user_id: body.user_id, key: body.key };
    if (a === 'api_check') return { ok: true, api: { locks: 1, lock: { alias: 'Front door', battery: 80, gateway: true }, chosen: 'only' } };
    if (a === 'inspect') return { ok: true, page: { host: 'e.linkekey.com', status: 200, title: 'eKey', scripts: ['/js/app.js'], hints: ['button: Click to unlock'] } };
    return { ok: false, error: 'bad_action' };
  }
  function api(o) {
    o = o || {};
    function send(body, ms) {
      if (o.demo) return Promise.resolve().then(function () { return { data: demoAnswer(body, o.role), error: null }; });
      return call(o.client, body, ms);
    }
    return {
      mine: function () { return send({ action: 'mine' }).then(function (r) { var d = r && r.data; return d && d.ok === true && Array.isArray(d.buttons) ? { ok: true, buttons: d.buttons, owner: d.owner === true, paused: d.paused === true, ownerName: typeof d.owner_name === 'string' ? d.owner_name : '', staffOn: d.staff_on !== false, canSwitch: d.can_switch === true, api: d.api === true } : { ok: false }; }); },
      setStaff: function (on) { return send({ action: 'staff', on: !!on }).then(function (r) { var d = r && r.data; return d && d.ok === true ? { ok: true } : { ok: false, error: d && d.error ? String(d.error) : 'failed' }; }); },
      unlock: function (entryKey) { return send({ action: 'unlock', entry_key: entryKey, request_id: uuid() }, UNLOCK_MS).then(readUnlock); },
      lock: function (entryKey) { return send({ action: 'lock', entry_key: entryKey, request_id: uuid() }, UNLOCK_MS).then(function (r) { var x = readUnlock(r); if (x.kind === 'unknown') return { kind: 'unknown_lock' }; if (x.kind === 'failed' || x.kind === 'no_key') return { kind: 'lock_failed' }; if (x.kind === 'backup') x.lock = true; return x; }); },
      overview: function () { return send({ action: 'overview' }).then(function (r) { var d = r && r.data; return d && d.ok === true ? { ok: true, data: d } : { ok: false, owner: !(d && d.error === 'not_owner') }; }); },
      setPaused: function (paused) { return send({ action: paused ? 'pause' : 'resume' }).then(function (r) { var d = r && r.data; return d && d.ok === true ? { ok: true } : { ok: false, error: d && d.error ? String(d.error) : 'failed' }; }); },
      setGrant: function (userId, key) { return send({ action: 'grant', user_id: userId, key: key || null }).then(function (r) { var d = r && r.data; return d && d.ok === true ? { ok: true } : { ok: false, error: d && d.error ? String(d.error) : 'failed' }; }); },
      apiCheck: function () { return send({ action: 'api_check' }, UNLOCK_MS).then(function (r) { var d = r && r.data; return d && d.ok === true && d.api ? { ok: true, api: d.api } : { ok: false, error: d && d.error ? String(d.error) : 'failed' }; }); },
      inspect: function (key) { return send({ action: 'inspect', key: key }, UNLOCK_MS).then(function (r) { var d = r && r.data; return d && d.ok === true && d.page ? { ok: true, page: d.page } : { ok: false, error: d && d.error ? String(d.error) : 'failed' }; }); }
    };
  }

  // ---- Manila time, short
  function when(iso) {
    var ms = Date.parse(iso); if (!isFinite(ms)) return '';
    try { return new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(ms)); } catch (e) { return new Date(ms).toISOString().slice(0, 16).replace('T', ' '); }
  }
  var RESULT = { opened: ['Opened', 'ok'], not_opened: ['Not opened', 'info'], wrong_pin: ['Wrong PIN', 'warn'], no_key: ['Key not set', 'warn'], refused: ['Refused', 'neutral'], pending: ['No answer', 'warn'], locked: ['Locked', 'ok'], not_locked: ['Not locked', 'info'] };
  // a key's label comes from its name on the server ("main" -> "Main key"); no key is named in this file
  var KEY_RE = /^[a-z][a-z0-9_]{0,30}$/;
  function keyLabel(k) { k = String(k || ''); return KEY_RE.test(k) ? k.charAt(0).toUpperCase() + k.slice(1).replace(/_/g, ' ') + ' key' : 'Key'; }
  var ROLE = { owner: 'Owner', admin: 'Admin', finance: 'Finance', inspector: 'Inspector', cleaner: 'Cleaner', maintenance: 'Maintenance' };

  // ---- drawing: the door
  // calm by default: only a real fault is red; a refusal or a hold is a navy note, a slip of the hand is amber
  var CALM = { backup_lock: 1, not_locked: 1, no_api: 1, backup: 1, not_opened: 1, no_key: 1, paused: 1, staff_off: 1, not_allowed: 1, no_grant: 1, staff_access_denied: 1 }, SLIP = { no_answer: 1, lock_failed: 1, too_soon: 1, too_many: 1, locked: 1, unknown: 1, unknown_lock: 1 };
  function noteHtml(kind, w) {
    if (CALM[kind]) return '<p class="note info U_note" role="status">' + icon('info') + '<span>' + esc(w) + '</span></p>';
    return '<p class="' + (SLIP[kind] ? 'U_warn' : 'errbox') + '" role="alert">' + icon('alert') + '<span>' + esc(w) + '</span></p>';
  }
  // 3.9.0: the owner's name from the registered accounts (staff_names_v2, handed over by the app), never the e-mail's first part
  function U_ownerName() { return S && S.o && typeof S.o.ownerName === 'string' ? S.o.ownerName : ''; }
  function doorHtml() {
    var r = S.res, page = r && r.kind === 'link', opened = r && (r.kind === 'opened' || page), cap = S.busy ? 'Checking…' : page ? 'Door page opening · tap Unlock there' : opened ? 'Welcome in · it locks again by itself' : 'Tap to let yourself in';
    var h = '<section class="card glass U_card U_door"><h2 class="hd U_ttl">Cascade front door</h2><p class="sub U_mid">' + (S.owner || S.o.role === 'owner' ? 'You get a heads-up each time' : (S.ownerName ? esc(S.ownerName) + ' gets a heads-up each time' : 'The owner gets a heads-up each time')) + '</p>';
    if (S.paused) return h + '<p class="note info U_note" role="status">' + icon('info') + '<span>' + esc(WORDS.paused) + '</span></p></section>';
    if (S.both) { // owner and admin on the API path: two equal buttons, one tap each, no confirm
      var said = S.busy ? 'Checking\u2026' : r && r.kind === 'opened' ? 'Unlocked' : r && r.kind === 'shut' ? 'Locked' : page ? 'Door page opening \u00b7 tap Unlock there' : 'If the lock does not answer, the TTLock key link shows here.';
      h += '<div class="U_two">' + [['go', 'key', 'Unlock'], ['lock', 'lock', 'Lock']].map(function (x) { return '<button class="btn btn-secondary" type="button" data-u="' + x[0] + '"' + (S.busy ? ' disabled' : '') + '>' + icon(x[1]) + x[2] + '</button>'; }).join('') + '</div><p class="sub U_mid" role="status">' + esc(said) + '</p>';
    } else h += '<button class="U_btn' + (opened ? ' U_open' : '') + '" type="button" data-u="go"' + (S.busy ? ' disabled' : '') + ' aria-label="' + esc(cap) + '"><span class="U_in">' + icon(opened ? 'check' : 'lock', 's24') + '</span></button><p class="U_cap" role="status">' + esc(cap) + '</p>';
    if (r && !opened && r.kind !== 'shut') {
      h += noteHtml(r.kind, WORDS[r.kind === 'backup' && r.lock ? 'backup_lock' : r.kind] || WORDS.failed);
      if (r.kind === 'backup') h += '<button class="btn btn-secondary btn-block" type="button" data-u="backup-open">' + icon('key') + 'Open the TTLock key</button>';
    }
    if (S.owner) h += '<a class="btn btn-ghost btn-block U_link" href="#unlock/settings">' + icon('wrench') + 'Door settings</a>';
    return h + '</section>';
  }
  // 3.8.1 (owner ask, Dec 19): owner and admin accounts can turn door unlocks off for staff at any time. 3.9.1 (Dec 21): back on with one tap too, no PIN or password. On by default.
  function switchHtml() {
    if (!S.canSwitch) return '';
    return '<section class="card glass U_card U_switch" aria-label="Staff door access"><h3 class="hd">Staff door access</h3><p class="sub">' +
      (S.staffOn ? 'On. Staff with a door key can let themselves in.' : 'Off. Only owner and admin accounts can unlock from the app.') + '</p>' +
      (S.staffOn ? '<button class="btn btn-secondary btn-block" type="button" data-u="staff-off">' + icon('lock') + 'Turn off for staff</button>'
                 : '<button class="btn btn-primary btn-block" type="button" data-u="staff-on">' + icon('check') + 'Turn on for staff</button>') + '</section>';
  }
  // ---- drawing: the owner's page
  function settingsHtml() {
    var V = S.ov;
    if (S.phase === 'loading' || !V) return '<div class="skel" style="height:160px"></div>';
    if (V.denied) return '<section class="card glass"><p class="sub" role="alert" style="margin:0">Only the owner can open this page.</p></section>';
    if (V.fail) return '<section class="card glass"><p class="errbox" role="alert">' + icon('alert') + '<span>Could not load.</span></p><button class="btn btn-secondary btn-block" type="button" data-u="reload">Try again</button></section>';
    var d = V.data, links = linksOf(d), h = '';
    if (S.pick) return pickHtml(S.pick, links);
    var staff = Array.isArray(d.staff) ? d.staff : null;
    h += '<section class="card glass U_card" aria-label="Who can unlock"><h3 class="hd">Who can unlock</h3>' + (staff ? (staff.length ? staff.map(function (p) {
      var has = KEY_RE.test(String(p.key_name || ''));
      return '<div class="U_row"><span class="U_k">' + esc(p.name || 'Someone') + '</span><span class="sub">' + esc(ROLE[p.role] || 'Staff') + '</span><span class="pill p-' + (has ? 'ok' : 'neutral') + '">' + esc(has ? keyLabel(p.key_name) : 'No key') + '</span>' +
        (UID.test(String(p.user_id || '')) ? '<button class="btn btn-ghost btn-sm" type="button" data-u="pick" data-user="' + esc(p.user_id) + '">Change</button>' : '') + '</div>';
    }).join('') + '<p class="help">The list comes from the registered staff accounts. Supplies accounts never get a door button. A button works at any hour while its person is signed in.</p>'
      : '<p class="sub" style="margin:0">No staff accounts yet.</p>') : (d.grants || []).map(function (g) {
      return '<div class="U_row"><span class="U_k">' + esc(g.name || 'Someone') + '</span><span class="sub">' + esc(keyLabel(g.key_name)) + '</span></div>';
    }).join('')) + '</section>';
    h += '<section class="card glass U_card" aria-label="Keys on the server"><h3 class="hd">Keys on the server</h3>' + (links.length ? '' : '<p class="sub" style="margin:0">No keys on the server yet.</p>') + links.map(function (s) {
      var k = s.key; return '<div class="U_row"><span class="U_k">' + esc(keyLabel(k)) + '</span><span class="pill p-' + (s.set ? 'ok' : 'warn') + '">' + (s.set ? 'Set' : 'Not set') + '</span>' + (s.set && s.host ? '<span class="sub U_host">' + esc(s.host) + '</span>' : '') +
        (s.set ? '<button class="btn btn-ghost btn-sm" type="button" data-u="inspect" data-key="' + esc(k) + '">Check the link page</button>' : '') + '</div>';
    }).join('') + apiRowHtml(d) + '<p class="help">Checked without opening the door. The key itself is never shown.</p>';
    if (S.page) {
      var p = S.page; h += '<div class="U_page" aria-label="Link page"><p class="sub">' + esc(p.host || '') + ' · ' + esc(String(p.status || '')) + (p.title ? ' · ' + esc(p.title) : '') + '</p>' +
        (p.scripts || []).concat(p.hints || []).slice(0, 12).map(function (x) { return '<p class="help U_mono">' + esc(x) + '</p>'; }).join('') + '</div>';
    }
    h += '</section>';
    // 3.11.15 smart door codes: the lock's own list and the house codes (owner and admin, #doorcode/lock-codes); no digits there
    h += '<section class="card glass U_card" aria-label="Lock codes"><a class="btn btn-ghost btn-block U_link" href="#doorcode/lock-codes">' + icon('lock') + 'Lock codes: the lock\u2019s list and the house codes</a></section>';
    h += '<section class="card glass U_card" aria-label="Unlocks from this app"><h3 class="hd">Unlocks from this app</h3>' + ((d.log || []).length ? d.log.slice(0, 20).map(function (l) {
      var r = RESULT[l.result] || ['Unknown', 'neutral'];
      if (/^not_/.test(l.result) && NO_ANSWER.test(String(l.reason))) r = RESULT.pending; // the lock did not answer: not a fact that it stayed
      if (l.action === 'lock' && !/lock/.test(l.result)) r = ['Lock: ' + r[0].toLowerCase(), r[1]];
      return '<div class="U_row"><span class="U_k">' + esc(l.name || 'Someone') + '</span><span class="pill p-' + r[1] + '">' + esc(r[0]) + '</span><span class="sub">' + esc(when(l.at)) + '</span></div>';
    }).join('') : '<p class="sub" style="margin:0">No unlocks yet.</p>') + '</section>';
    h += '<section class="card glass U_card">' + (d.paused
      ? '<p class="sub">Unlocks are paused. Nobody can open the door from the app.</p><button class="btn btn-primary btn-block" type="button" data-u="resume">' + icon('check') + 'Resume unlocks</button>'
      : '<button class="btn btn-danger btn-block" type="button" data-u="pause"' + (S.busy ? ' disabled' : '') + '>' + icon('xcircle') + 'Pause all unlocks</button>') + '</section>';
    return h;
  }
  var UID = /^[A-Za-z0-9-]{1,64}$/;
  function linksOf(d) { var k = d && d.keys && Array.isArray(d.keys.links) ? d.keys.links : []; return k.filter(function (x) { return x && KEY_RE.test(String(x.key || '')); }); }
  function pickHtml(p, links) { // choose a key for one registered account; the tap saves it
    var h = '<section class="card glass U_card" aria-label="Choose a key"><h2 class="hd U_q">Door key for ' + esc(p.name || 'this account') + '</h2><div class="U_choices">';
    h += links.map(function (s) { return '<button class="btn btn-secondary btn-block" type="button" data-u="pick-key" data-key="' + esc(s.key) + '"' + (p.key === s.key ? ' aria-pressed="true"' : '') + '>' + icon('lock') + esc(keyLabel(s.key)) + (s.set ? '' : ' (not set yet)') + '</button>'; }).join('');
    h += '<button class="btn btn-ghost btn-block" type="button" data-u="pick-key" data-key="none"' + (p.key ? '' : ' aria-pressed="true"') + '>No key</button>';
    return h + '</div><button class="btn btn-ghost btn-block" type="button" data-u="cancel">Cancel</button></section>';
  }
  // ---- Door activity (owner and admin): the lock's own lines, never digits. The job reads the lock hourly, so a line can be up to an hour late.
  // D-499: the door sensors give the Main door and Gate lines; a lock line without a door line is Unlocked or Locked.
  function actWords(x) {
    var who = typeof x.who === 'string' ? x.who : '', m = x.method, door = x.door === 'main' ? 'Main door' : x.door === 'gate' ? 'Gate' : '';
    var how = m === 'passcode' ? (who ? who + '\u2019s code' : 'a code') : m === 'app' || m === 'gateway' ? (who ? who + ', app' : 'app') : m === 'remote' ? 'remote control' : m === 'auto' ? 'by itself' : /^(key|card|fingerprint|inside)$/.test(m) ? m : '';
    // The lock saw the code or the app, not the person at the door: a door line says what was used, never who opened it.
    if (door) return { t: door + (x.action === 'close' ? ' closed' : ' opened'), how: m === 'passcode' ? how + ' used' : m === 'app' || m === 'gateway' ? (who ? who + ' used the app' : 'app used') : how, ic: x.door === 'gate' ? 'house' : 'door' };
    if (x.action === 'failed') return { t: 'Wrong code tried', how: '', ic: 'alert' };
    if (m === 'remote') return { t: 'Remote control used', how: '', ic: 'key' };
    return x.action === 'close' ? { t: 'Locked', how: how, ic: 'lock' } : { t: 'Unlocked', how: how, ic: 'key' };
  }
  function actWhen(iso) { // "7:42 pm", with the date before it on another day
    var ms = Date.parse(iso); if (!isFinite(ms)) return '';
    var d = new Date(ms + 8 * 3600000), h = d.getUTCHours(), t = (h % 12 || 12) + ':' + ('0' + d.getUTCMinutes()).slice(-2) + (h < 12 ? ' am' : ' pm');
    return d.toISOString().slice(0, 10) === new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10) ? t : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()] + ' ' + d.getUTCDate() + ', ' + t;
  }
  function actRow(x) {
    var w = actWords(x);
    return '<div class="U_ev' + (w.ic === 'alert' ? ' U_bad' : '') + '">' + icon(w.ic) + '<span><b>' + esc(w.t) + '</b><span>' + esc((w.how ? w.how + ' \u00b7 ' : '') + actWhen(x.at)) + '</span></span></div>';
  }
  function activityHtml() {
    var A = S.act; if (!A) return '';
    var rows = A.rows || [];
    return '<section class="card glass U_card U_act" aria-label="Door activity"><div class="U_acth"><h3 class="hd U_k">Door activity</h3>' + (rows.length >= 5 ? '<button class="U_all" type="button" data-u="act-all">' + (S.all ? 'Show less' : 'See all') + '</button>' : '') + '</div>' +
      (A.offline ? '<p class="help" role="status">' + (rows.some(function (x) { return x.door; }) ? 'Lock offline. Who opened can show later.' : 'Lock offline. The list can be late.') + '</p>' : '') +
      (A.fail ? '<p class="sub" style="margin:0">Could not load door activity.</p>' : rows.length ? rows.map(actRow).join('') : '<p class="sub" style="margin:0">No door activity read yet.</p>') + '</section>';
  }
  function loadActivity(ST) {
    var c = ST.o.client; if (!(ST.owner || /^(owner|admin)$/.test(ST.o.role || '')) || !c || typeof c.rpc !== 'function') return Promise.resolve();
    return new Promise(function (res) {
      var t = setTimeout(function () { res(null); }, CALL_MS);
      Promise.resolve(c.rpc('staff_door_activity_v1', { p_limit: ST.all ? 200 : 5 })).then(function (r) { clearTimeout(t); res(r); }, function () { clearTimeout(t); res(null); });
    }).then(function (r) {
      if (S !== ST) return;
      var d = r && r.data, e = r && r.error;
      // a server without the function, or an account it refuses: no card
      if ((e && (e.code === 'PGRST202' || e.code === '42883' || e.code === '42501' || /not part of the demo/i.test(String(e.message || '')))) || (d && d.ok === false)) ST.act = null;
      else ST.act = d && d.ok === true && Array.isArray(d.rows) ? { rows: d.rows, offline: d.gateway_online === false } : { fail: true };
      draw();
    });
  }
  function bodyHtml() {
    var h = '<div class="U_root">';
    if (S.sub === 'settings') return h + settingsHtml() + (S.note ? '<p class="help" role="status">' + esc(S.note) + '</p>' : '') + '</div>';
    var note = S.note ? '<p class="help" role="status">' + esc(S.note) + '</p>' : '';
    if (S.phase === 'loading') return h + '<div class="skel" style="height:240px"></div></div>';
    if (S.phase === 'none') return h + '<section class="card glass U_card"><p class="note info U_note" role="status">' + icon('info') + '<span>' + (S.owner ? 'Nobody has a door key yet. You can give keys on Door settings.' : 'Your account has no door button yet. The keypad code or spare key will get you in.') + '</span></p>' +
      (S.owner ? '<a class="btn btn-ghost btn-block U_link" href="#unlock/settings">' + icon('wrench') + 'Door settings</a>' : '') + '</section>' + switchHtml() + note + '</div>';
    if (S.phase === 'fail') return h + '<section class="card glass"><p class="errbox" role="alert">' + icon('alert') + '<span>Could not load.</span></p><button class="btn btn-secondary btn-block" type="button" data-u="reload">Try again</button></section></div>';
    return h + doorHtml() + activityHtml() + switchHtml() + (S.owner || /^(owner|admin)$/.test(S.o.role || '') ? '<a class="btn btn-secondary btn-block U_link" href="#bookings/doors">' + icon('lock') + 'Door codes</a>' : '') + note + '</div>';
  }
  // ---- the door page inside the app: a full-screen sheet with the page in a frame, Close and Open in browser. The address is held here only while it is open.
  var sheetUrl = '';
  function sheetHtml() {
    if (!sheetUrl) return '';
    return '<div class="U_sheet" role="dialog" aria-modal="true" aria-label="Front door page"><div class="U_sheet_bar">' +
      '<button class="btn btn-ghost" type="button" data-u="sheet-close">' + icon('x') + 'Close</button><span class="U_sheet_ttl">Tap Unlock below</span>' +
      '<button class="btn btn-ghost" type="button" data-u="sheet-browser">Open in browser</button></div>' +
      '<iframe class="U_frame" title="Front door page" src="' + esc(sheetUrl) + '" referrerpolicy="no-referrer" allow="geolocation"></iframe></div>';
  }
  function draw() { if (S) S.el.innerHTML = bodyHtml() + sheetHtml(); }

  // ---- flows
  function load() {
    var ST = S; ST.phase = 'loading'; draw();
    if (ST.sub === 'settings') {
      return ST.api.overview().then(function (r) { if (S !== ST) return; ST.phase = 'ok'; ST.ov = r.ok ? { data: r.data } : r.owner === false ? { denied: true } : { fail: true }; draw(); });
    }
    return ST.api.mine().then(function (r) {
      if (S !== ST) return;
      if (!r.ok) { ST.phase = 'fail'; return void draw(); }
      var b = r.buttons.filter(function (x) { return x && /^[a-z_]{2,40}$/.test(String(x.entry_key || '')); });
      ST.entry = b.length ? String(b[0].entry_key) : ''; ST.owner = r.owner; ST.ownerName = U_ownerName() || r.ownerName || ''; ST.paused = r.paused; ST.staffOn = r.staffOn !== false; ST.canSwitch = r.canSwitch === true; ST.both = r.api === true; ST.phase = ST.entry ? 'ok' : 'none'; draw();
      if (ST.phase === 'ok') loadActivity(ST);
    });
  }
  function unlockNow(lock) {
    var ST = S; ST.busy = true; ST.res = null; draw(); // busy stops a double press; the server limits each action too
    return (lock ? ST.api.lock : ST.api.unlock)(ST.entry).then(function (res) {
      if (S !== ST) return; ST.busy = false; if (res.kind === 'paused') ST.paused = true;
      var url = res.kind === 'link' ? res.url : ''; ST.res = url ? { kind: 'link' } : res; // the page address is used once; a backup one waits for its tap
      draw(); vibe(res.kind === 'opened' || res.kind === 'shut' || !!url);
      if (url && res.inApp) { sheetUrl = url; draw(); } // inside the app
      else if (url) openPage(ST, url);                   // the page's host does not allow it: the browser
    });
  }
  function openPage(ST, url) {
    try { if (typeof ST.o.openPage === 'function') return void ST.o.openPage(url); window.location.assign(url); }
    catch (e) { if (S === ST) { ST.res = { kind: 'failed' }; draw(); } }
  }
  function vibe(ok) { try { if (S && typeof S.o.haptic === 'function') S.o.haptic(ok ? 'success' : 'error'); } catch (e) { /* no haptics */ } }
  // ---- the TTLock API row on Door settings (2026-12-22): Set / Not set, and a read-only check (sign-in and lock list, never an unlock)
  var API_WORDS = { api_not_set: 'Not set up yet.', api_token_failed: 'TTLock did not accept the sign-in. Check the four API settings in Supabase.', api_many_locks: 'This account has more than one lock. Add the lock ID setting in Supabase.',
    api_no_lock: 'No lock on this TTLock account.', api_unreachable: 'Could not reach TTLock just now.', api_list_failed: 'TTLock did not send the lock list.' };
  function apiRowHtml(d) {
    var on = !!(d && d.keys && d.keys.api && d.keys.api.set), h = '<div class="U_row"><span class="U_k">TTLock API</span><span class="pill p-' + (on ? 'ok' : 'neutral') + '">' + (on ? 'Set' : 'Not set') + '</span>' +
      (on ? '<button class="btn btn-ghost btn-sm" type="button" data-u="api-check">Check the API</button>' : '') + '</div>';
    if (!on) return h + '<p class="help">Optional. It reads the lock for the house automations and the battery check. The door button stays as it is.</p>';
    var r = S.apiRes; if (!r) return h;
    if (!r.ok) return h + '<p class="help" role="status">' + esc(API_WORDS[r.error] || (/^api_err_/.test(String(r.error)) ? 'TTLock said no (' + String(r.error).replace('api_err_m', '-').replace('api_err_', '') + ').' : 'That did not work. Try again.')) + '</p>';
    var l = r.api && r.api.lock;
    return h + '<p class="help" role="status">' + (l ? esc((l.alias || 'Lock') + (typeof l.battery === 'number' ? ' · battery ' + l.battery + '%' : '') + (l.gateway === true ? ' · gateway on' : l.gateway === false ? ' · no gateway' : '')) + '. The door was not opened.' : esc('Signed in, but the lock was not found. Check the lock ID setting in Supabase.')) + '</p>';
  }
  function settingsAct(a) {
    var ST = S; ST.busy = true; ST.note = ''; draw();
    var p = a.act === 'inspect' ? ST.api.inspect(a.key) : a.act === 'grant' ? ST.api.setGrant(a.user, a.key) : ST.api.setPaused(false);
    return p.then(function (r) {
      if (S !== ST) return; ST.busy = false;
      if (!r.ok) { ST.note = r.error === 'not_allowed' ? 'That account cannot hold a door key.' : 'That did not work. Try again.'; return void draw(); }
      if (a.act === 'inspect') { ST.page = r.page; ST.note = 'Link page checked. The door was not opened.'; return void draw(); }
      if (a.act === 'grant') { var gn = a.key ? keyLabel(a.key) + ' given to ' + (a.name || 'that account') + '.' : 'Door key taken back from ' + (a.name || 'that account') + '.'; ST.note = gn; return load().then(function () { if (S === ST) { ST.note = gn; draw(); } }); }
      ST.note = 'Unlocks are on again.'; return load().then(function () { if (S === ST) { ST.note = 'Unlocks are on again.'; draw(); } });
    });
  }
  function staffAct(on) {
    var ST = S; ST.busy = true; draw();
    return ST.api.setStaff(on).then(function (r) {
      if (S !== ST) return; ST.busy = false;
      if (!r.ok) { ST.note = 'That did not save. Try again.'; return void draw(); }
      var w = on ? 'Door unlocks are on for staff.' : 'Door unlocks are off for staff.';
      return load().then(function () { if (S === ST) { ST.note = w; draw(); } });
    });
  }
  function onClick(ev) {
    var t = ev.target && ev.target.closest ? ev.target.closest('[data-u]') : null; if (!t || !S || S.busy) return;
    var a = t.getAttribute('data-u');
    if (a === 'sheet-close') { sheetUrl = ''; return void draw(); }
    if (a === 'sheet-browser' && sheetUrl) { var su = sheetUrl; sheetUrl = ''; draw(); return void openPage(S, su); }
    if (a === 'reload') return void load();
    if (a === 'go' && S.entry && !S.paused) return void unlockNow();
    if (a === 'lock' && S.entry && !S.paused && S.both) return void unlockNow(true);
    if (a === 'backup-open' && S.res && S.res.kind === 'backup') { var bk = S.res; S.res = null; if (bk.inApp) sheetUrl = bk.url; draw(); if (!bk.inApp) openPage(S, bk.url); return; }
    if (a === 'act-all') { S.all = !S.all; return void loadActivity(S); }
    if (a === 'cancel') { S.pick = null; return void draw(); }
    if (a === 'staff-off' && S.canSwitch) { S.note = ''; return void staffAct(false); }
    if (a === 'staff-on' && S.canSwitch) { S.note = ''; return void staffAct(true); } // 3.9.1 (owner ask, Dec 21): one tap both ways, no PIN or password
    if (S.sub !== 'settings') return;
    if (a === 'pause') {
      var ST = S; ST.busy = true; draw();
      return void ST.api.setPaused(true).then(function (r) { if (S !== ST) return; ST.busy = false; ST.note = r.ok ? 'All unlocks are paused.' : 'That did not save. Try again.'; if (r.ok) return load().then(function () { if (S === ST) { ST.note = 'All unlocks are paused.'; draw(); } }); draw(); });
    }
    if (a === 'resume') return void settingsAct({ act: 'resume' });
    if (a === 'api-check') { var AT = S; AT.busy = true; AT.apiRes = null; draw(); return void AT.api.apiCheck().then(function (r) { if (S !== AT) return; AT.busy = false; AT.apiRes = r; draw(); }); }
    if (a === 'inspect') { var ik = String(t.getAttribute('data-key') || ''); if (!KEY_RE.test(ik)) return; return void settingsAct({ act: 'inspect', key: ik }); }
    if (a === 'pick') {
      var uid = String(t.getAttribute('data-user') || ''), who = S.ov && S.ov.data && Array.isArray(S.ov.data.staff) ? S.ov.data.staff.filter(function (x) { return x && x.user_id === uid; })[0] : null;
      if (!who) return; S.pick = { user: uid, name: String(who.name || ''), key: KEY_RE.test(String(who.key_name || '')) ? String(who.key_name) : '' }; S.note = ''; return void draw();
    }
    if (a === 'pick-key' && S.pick) {
      var pk = String(t.getAttribute('data-key') || ''), key = pk === 'none' ? '' : pk; if (key && !KEY_RE.test(key)) return;
      var pp = S.pick; S.pick = null;
      if (key === pp.key) return void draw();
      return void settingsAct({ act: 'grant', user: pp.user, name: pp.name, key: key });
    }
  }
  function mount(el, o) {
    if (S) unmount(); o = o || {};
    var sub = String(o.sub || '') === 'settings' ? 'settings' : '';
    S = { el: el, o: o, sub: sub, phase: 'loading', busy: false, res: null, entry: '', owner: false, paused: false, ov: null, note: '', page: null, pick: null, ownerName: '', staffOn: true, canSwitch: false, both: false, act: null, all: false,
      api: api({ client: o.client || null, demo: !!o.demo, role: o.role }) };
    if (o.role === 'supplies' || o.role === 'laundry') { S.phase = 'none'; draw(); return Promise.resolve(); } // supplies never has a door button, and makes no call
    el.addEventListener('click', onClick);
    if (sub === 'settings' && typeof o.setTitle === 'function') { try { o.setTitle('Door settings'); } catch (e) { /* the shell title stays */ } }
    return load();
  }
  function unmount() { var ST = S; sheetUrl = ''; if (!ST) return; S = null; try { ST.el.removeEventListener('click', onClick); } catch (e) { /* gone with the screen */ } }
  var out = { mount: mount, unmount: unmount, reset: function () { S = null; }, _state: function () { return S; }, api: api, readUnlock: readUnlock, WORDS: WORDS };
  if (typeof window !== 'undefined') window.U_Unlock = out;
  if (typeof module !== 'undefined' && module.exports) module.exports = out;
})();
