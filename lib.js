/* Cascade Staff - pure helpers (no DOM, no network). Loaded as a classic script in the browser (window.CS) and
   required by node --test (module.exports). Every date here is a Manila calendar date as 'YYYY-MM-DD'. */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CS = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---- sign-in rules (copied from CH-Cleaners-Checklist/index.html:5060-5080) -------------------------------------
  var STAFF_DOMAIN = 'staff.cascade.invalid';
  var STAFF_PIN_PREFIX = '8888';
  var STAFF_PIN_RE = /^\d{4}$/;
  // 4 digits get the prefix (Supabase Auth wants 8 characters); a mailbox owner's or admin's own password is sent as typed.
  function staffAuthPassword(pin) { var p = String(pin == null ? '' : pin); return STAFF_PIN_RE.test(p) ? STAFF_PIN_PREFIX + p : p; }
  function staffLoginEmail(raw) {
    var v = String(raw == null ? '' : raw).trim();
    if (v.indexOf('@') >= 0) return v.toLowerCase();
    var slug = v.normalize('NFKD').replace(/[^ -~]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '');
    return slug + '@' + STAFF_DOMAIN;
  }
  // The checklist reads display_name; the dashboard reads name. Cover both, then the e-mail's local part.
  // 3.8.3: a real mailbox (not a PIN login) is never turned into a name (an e-mail local part); the role word is shown instead.
  function deriveDisplayName(user, access) {
    user = user || {};
    var um = user.user_metadata || {}, am = user.app_metadata || {};
    var meta = um.display_name || am.display_name || um.name || (access && (access.display_name || access.name));
    if (meta) return String(meta).trim();
    var email = String(user.email || '');
    if (email && !/@staff\.cascade\.invalid$/i.test(email)) return RC_ROLE_WORD[access && access.role] || 'Staff';
    var local = email.split('@')[0];
    var spaced = local.replace(/[._]+/g, ' ').trim();
    return spaced.replace(/\b\w/g, function (c) { return c.toUpperCase(); }) || 'Staff';
  }

  // Greeting name: the profile's display first name, or a kinship title plus the next word. An e-mail/handle fallback is never greeted (returns '').
  // 3.4.77 (F5): the second argument is the current_staff_access() answer; a name it carries is read through the same guards (nothing is invented when neither source has one).
  function greetingName(user, access) {
    user = user || {};
    var um = user.user_metadata || {}, am = user.app_metadata || {};
    var meta = um.display_name || am.display_name || um.name || (access && (access.display_name || access.name));
    var ws = meta ? String(meta).trim().split(/\s+/) : [], w = ws[0] || '';
    var email = String(user.email || '').toLowerCase(), local = email.split('@')[0];
    // a handle-like first word (digits, @ . _) or the e-mail local part is not a name; PIN staff slugs are real first names
    if (!w || /[\d@._]/.test(w)) return '';
    if (w.toLowerCase() === local && !/@staff\.cascade\.invalid$/.test(email)) return '';
    // kinship title + a second word: greet with both, joined by a no-break space so the hero never strands the name
    // the second word passes the same guards (no handle, phone number or e-mail part); otherwise the bare title
    var w2 = ws[1] || '';
    if (w2 && !/[\d@._]/.test(w2) && (w2.toLowerCase() !== local || /@staff\.cascade\.invalid$/.test(email)) && /^(mama|papa|lola|lolo|tita|tito|ate|kuya|nanay|tatay|manang|manong)$/i.test(w)) return w + '\u00A0' + w2;
    return w;
  }

  // ---- sign-in screen (D-303.2, D-303.3) ------------------------------------------------------------------------------
  var LAST_SIGNIN_KEY = 'cs_last_signin';
  // 'pin' for the checklist accounts (slug@staff.cascade.invalid, password '8888' + 4 digits); anything else is a mailbox password account.
  function signinKind(handle) { return /@staff\.cascade\.invalid$/i.test(String(handle || '').trim()) ? 'pin' : 'password'; }
  // The rows of staff_signin_list_v1() -> [{label, handle, kind}]. Rows without a name or a handle are dropped; the kind is trusted
  // only when it is one of the two known values, else it is worked out from the handle.
  function signinList(rows) {
    return (Array.isArray(rows) ? rows : []).map(function (r) {
      r = r || {};
      var handle = String(r.handle == null ? '' : r.handle).trim().toLowerCase(), label = String(r.label == null ? '' : r.label).trim();
      var kind = r.kind === 'pin' || r.kind === 'password' ? r.kind : signinKind(handle);
      return { label: label, handle: handle, kind: kind, team: r.team === 'staff' ? 'staff' : 'admin' };
    }).filter(function (r) { return r.label && r.handle.indexOf('@') > 0; });
  }
  // Install links ?team=staff|admin (3.4.2). A valid param wins and is stored; else the stored value; else 'admin' (everyone, as before).
  var TEAM_KEY = 'cs-team';
  function teamValue(v) { return v === 'staff' || v === 'admin' ? v : null; }
  function resolveTeam(search, storage) {
    var m = /[?&]team=([^&#]*)/.exec(String(search || '')), t = m ? teamValue(decodeURIComponent(m[1])) : null;
    if (t) { try { storage.setItem(TEAM_KEY, t); } catch (e) {} return t; }
    try { t = teamValue(storage.getItem(TEAM_KEY)); } catch (e) {}
    return t || 'admin';
  }
  // The staff link shows only team 'staff' rows; 'admin' or anything else shows everyone.
  function signinForTeam(list, team) { return team === 'staff' ? (list || []).filter(function (r) { return r.team === 'staff'; }) : (list || []); }
  // Fallback when the list cannot load: a typed name or e-mail still signs in the old way.
  function typedEntry(text) {
    var t = String(text == null ? '' : text).trim();
    if (!t) return null;
    var handle = staffLoginEmail(t);
    return handle.charAt(0) === '@' ? null : { label: t, handle: handle, kind: signinKind(handle) };
  }
  // The on-screen keypad: a digit appends (at most 4), 'back' removes the last, 'clear' empties.
  function keypadPress(pin, key) {
    var p = String(pin == null ? '' : pin);
    if (key === 'back') return p.slice(0, -1);
    if (key === 'clear') return '';
    return /^\d$/.test(String(key)) && p.length < 4 ? p + key : p;
  }
  // The pair sent to Supabase Auth, or null while the secret is not complete (a PIN needs exactly 4 digits, a password anything).
  function signinCredentials(entry, secret) {
    if (!entry || !entry.handle) return null;
    var s = String(secret == null ? '' : secret);
    if (entry.kind === 'pin') return STAFF_PIN_RE.test(s) ? { email: entry.handle, password: staffAuthPassword(s) } : null;
    return s ? { email: entry.handle, password: staffAuthPassword(s) } : null; // a 4-digit value is padded too: a real password is 6+ characters
  }
  // "Use a password instead" / "Use PIN": the same handle for this attempt only. A PIN entry may really hold a mailbox password, so it must never lock the person out.
  // 'password' sends the typed value as-is, except an exactly-4-digit value is padded like a PIN; 'pin' goes back to 4 digits. The caller's entry is not changed, and a fresh pick starts from its own kind.
  function signinAsKind(entry, kind) {
    if (!entry || !entry.handle || (kind !== 'pin' && kind !== 'password')) return entry || null;
    var o = {}; for (var k in entry) o[k] = entry[k];
    o.kind = kind; o.wasPin = !!entry.wasPin || entry.kind === 'pin'; return o;
  }
  // supabase-js storage adapter. Default storage key on purpose (the dashboard on this origin reads the same one). "Trust this device"
  // ON writes localStorage (persisted); OFF writes sessionStorage (gone when the browser session ends). Reads look in both, and a write
  // clears the other side so one session never lives in two places. Storage can be missing or throw (private mode): every call is guarded.
  function authStorage(local, session, isTrusted) {
    function get(s, k) { try { return s ? s.getItem(k) : null; } catch (e) { return null; } }
    function put(s, k, v) { try { if (s) s.setItem(k, v); } catch (e) {} }
    function del(s, k) { try { if (s) s.removeItem(k); } catch (e) {} }
    return {
      getItem: function (k) { var v = get(session, k); return v != null ? v : get(local, k); },
      setItem: function (k, v) { var on = isTrusted(); put(on ? local : session, k, v); del(on ? session : local, k); },
      removeItem: function (k) { del(local, k); del(session, k); }
    };
  }
  // After a reload: was the live session saved as untrusted (sessionStorage)? Then keep refreshing it there.
  function trustedFromStorage(local, session) {
    try { for (var i = 0; session && i < session.length; i++) if (/^sb-.+-auth-token$/.test(session.key(i))) return false; } catch (e) {}
    return true;
  }
  // s110: the sub-pages (guest/, pay/) draw the tab bar for the role the app saw last (supplies has Today and Inventory only). Unknown or blocked storage: the standard bar.
  var ROLE_KEY = 'cs_role';
  function rememberRole(storage, role) { try { if (!storage) return; if (role) storage.setItem(ROLE_KEY, normRole(String(role))); else storage.removeItem(ROLE_KEY); } catch (e) {} }
  function recalledRole(storage) { var r = ''; try { r = normRole((storage && storage.getItem(ROLE_KEY)) || ''); } catch (e) {} return ADMIN_ROLES.indexOf(r) >= 0 || STAFF_ROLES.indexOf(r) >= 0 ? r : ''; }
  function rememberName(storage, handle) { try { if (handle) storage.setItem(LAST_SIGNIN_KEY, String(handle)); } catch (e) {} }
  function recalledName(storage, list) {
    var h = null; try { h = storage.getItem(LAST_SIGNIN_KEY); } catch (e) {}
    return h && (list || []).some(function (r) { return r.handle === h; }) ? h : null;
  }

  // ---- doors (D-304.3) --------------------------------------------------------------------------------------------------
  // A door on this origin opens inside the app (same-origin frame, one storage partition on iPhone Home Screen and Android);
  // a door on another origin, or not http(s), opens externally.
  function doorTarget(url, origin) {
    try { var u = new URL(url, origin); return /^https?:$/.test(u.protocol) && u.origin === origin ? 'frame' : 'external'; } catch (e) { return 'external'; }
  }
  // Which doors exist, who may open them in the frame, and whether the door reads supabase-js's localStorage session (the dashboard).
  // A localStorage door only works in the frame while "Trust this device" is ON; OFF keeps the session in sessionStorage, so it opens
  // externally instead. Looked up by own property only: #door/constructor, #door/__proto__ and #door/toString are nothing.
  var DOOR_RULES = {
    checklist: { layouts: ['staff', 'admin'], localKey: false },
    dashboard: { layouts: ['admin'], localKey: true },
    manual: { layouts: ['staff', 'admin'], localKey: false },
    inventory: { layouts: ['admin'], localKey: true }, // the folded admin build reads the same localStorage session as the dashboard
    guide: { layouts: ['staff', 'admin'], localKey: false },
    adminguide: { layouts: ['admin'], localKey: false }, // encrypted on its own; no session needed
    booking: { layouts: ['staff', 'admin'], localKey: false }, welcome: { layouts: ['staff', 'admin'], localKey: false } // 3.14.0: what guests see, from the Today card only
  };
  // Who sees which door (D-324): role decides, the server stays the real gate. Order = order on the home screen.
  var ALL_ROLES = ['owner', 'admin', 'finance', 'cleaner', 'inspector', 'maintenance'];
  var DOOR_ROLES = {
    checklist: ALL_ROLES, manual: ALL_ROLES.concat('supplies', 'laundry'), guide: ALL_ROLES.concat('supplies', 'laundry'), // s110: supplies reads the manual and the guide, never opens the checklist ('laundry' = the old role value, 3.9.0)
    dashboard: ['owner', 'admin', 'finance'],
    inventory: ['owner', 'admin'],
    adminguide: ['owner', 'admin'],
    booking: ALL_ROLES.concat('supplies', 'laundry'), welcome: ALL_ROLES.concat('supplies', 'laundry')
  };
  var DOOR_ORDER = ['checklist', 'dashboard', 'manual', 'inventory', 'guide', 'adminguide'];
  function doorAllowed(key, role) { return Object.prototype.hasOwnProperty.call(DOOR_ROLES, key) && DOOR_ROLES[key].indexOf(role) >= 0; }
  function doorsForRole(role) { return DOOR_ORDER.filter(function (k) { return doorAllowed(k, role); }); }
  // Where each door lives once its surface is folded into this app: key -> [surface in fold-manifest.json, relative url].
  var FOLD_DOORS = {
    checklist: ['checklist', './checklist/'], dashboard: ['admin', './admin/#/today'], inventory: ['admin', './admin/#/inventory'],
    manual: ['manual', './manual/'], guide: ['guide', './guide/staff/'], adminguide: ['guide', './guide/admin/']
  };
  // 3.14.0: the guest guide reads its saved values from this object while the app shows it (window.__csGuide), never from the phone. A session signs the person in as staff;
  // without one it is the guide as a guest finds it. Either way the visit is not counted (cg_staffdev).
  function GV_seed(r, now) {
    var o = { cg_staffdev: '1' }; if (!r || r.ok !== true || !/^[a-f0-9]{64}$/.test(r.token || '')) return o;
    var j = { ch_v2_token: r.token, ch_v2_guestName: String(r.name || '').trim().slice(0, 60) || 'Staff', ch_v2_isAdmin: true, ch_v2_verified: true, ch_v2_firstSeenMs: now };
    Object.keys(j).forEach(function (k) { o[k] = JSON.stringify(j[k]); }); return o;
  }
  function GV_time(h) { return h >= 5 && h < 10 ? 'am' : h >= 10 && h < 16 ? 'day' : h >= 16 && h < 19 ? 'pm' : 'night'; }
  // fold-manifest.json -> {doorKey: relativeUrl} for the surfaces that were folded (null, 404 or junk = nothing folded).
  function foldedDoorUrls(manifest) {
    var out = {}, s = manifest && typeof manifest === 'object' && manifest.surfaces && typeof manifest.surfaces === 'object' ? manifest.surfaces : {};
    Object.keys(FOLD_DOORS).forEach(function (k) { var e = s[FOLD_DOORS[k][0]]; if (e && e.files > 0 && (k !== 'adminguide' || e.adminGuide === true)) out[k] = FOLD_DOORS[k][1]; });
    return out;
  }
  // A folded sibling that sends its TOP window "up" (../) would load the shell inside its own frame. If this window is framed by a
  // same-origin parent, return where that parent should go (its own path and query, so ?demo survives, at #home); else null.
  function framedParentTarget(win) {
    try {
      var par = win.parent;
      if (par && par !== win && par.location.origin === win.location.origin) return par.location.pathname + par.location.search + '#home';
    } catch (e) { /* cross-origin parent: leave it alone */ }
    return null;
  }
  function doorRule(key) { return Object.prototype.hasOwnProperty.call(DOOR_RULES, key) ? DOOR_RULES[key] : null; }
  function doorFramed(key, layout, trusted) {
    var r = doorRule(key);
    return !!r && r.layouts.indexOf(layout) >= 0 && (!r.localKey || !!trusted);
  }
  // The row link for a door: an in-app route (#door/<key>) for a frame door, the URL itself for an external one.
  function doorLink(key, url, origin, trusted) {
    var r = doorRule(key);
    return doorTarget(url, origin) === 'frame' && r && (!r.localKey || trusted) ? { href: '#door/' + key, external: false } : { href: url, external: true };
  }

  // ---- roles ---------------------------------------------------------------------------------------------------------
  var ADMIN_ROLES = ['owner', 'admin', 'finance'];
  var STAFF_ROLES = ['cleaner', 'inspector', 'maintenance', 'supplies', 'laundry'];
  // 3.9.0 (owner, 21 Dec): the laundry role is now called supplies. The server answers 'supplies', or 'laundry' until its data step runs; the app reads both as one role.
  function normRole(role) { return role === 'laundry' ? 'supplies' : role; }
  function isSupplies(role) { return role === 'supplies' || role === 'laundry'; }
  // s110: the tab bar by role. KPIs sits after Tasks; supplies has Today and Inventory only (s126).
  function tabKeys(role) { return isSupplies(role) ? ['home', 'stock'] : STAFF_ROLES.indexOf(role) >= 0 ? ['home', 'calendar', 'tasks', 'more'] : ['home', 'calendar', 'tasks', 'kpis', 'more']; } // v7: the staff tab bar has no KPIs tab (KPIs stay one tap away under More) ; s126: supplies sees Today and Inventory only
  // s126: where a supplies link to a hidden screen lands: Today. Calendar stays open only for the guest card (house, next) and Notices. Other roles: unchanged.
  function suppliesView(role, v, sub) { return isSupplies(role) && (['kpis', 'more', 'hub', 'search', 'tasks', 'reply', 'limited', 'templates'].indexOf(v) >= 0 || (v === 'calendar' && ['house', 'next', 'notices'].indexOf(sub) < 0)) ? 'home' : v; }
  // s110: who sees the Admin segment of the KPIs tab (money): owner, admin and finance.
  function kpiAdmin(role) { return ADMIN_ROLES.indexOf(role) >= 0; }
  function layoutForRole(role) {
    if (ADMIN_ROLES.indexOf(role) >= 0) return 'admin';
    if (STAFF_ROLES.indexOf(role) >= 0) return 'staff';
    return null; // unknown role: stay on the sign-in screen
  }
  // current_staff_access() -> {ok, message}. null = no profile; disabled or a revoked session = turned off.
  function accessVerdict(access) {
    if (!access) return { ok: false, message: 'This account has no staff profile. Ask the admin.' };
    if (access.disabled || access.session_current === false) return { ok: false, message: 'Your access was turned off. Ask the admin.' };
    if (!layoutForRole(access.role)) return { ok: false, message: 'This account has no staff profile. Ask the admin.' };
    return { ok: true, message: '' };
  }

  // ---- "no guest money" belt and braces (D-289) ---------------------------------------------------------------------
  // The client refuses to render a payload that carries a money or contact KEY. Keys are matched as whole words so a key like
  // "grid_line" or "feels_like" is fine while "total_amount", "guest_phone" or "deposit" is not.
  var MONEY_TOKEN = /^(amount|deposit|total|phone|mobile|contact|email|price|fee|payout|cost|balance|refund|paid)s?$/;
  function keyTokens(key) {
    return String(key).replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  }
  function moneyKeys(value, path, out) {
    out = out || []; path = path || '$';
    if (Array.isArray(value)) { value.forEach(function (v, i) { moneyKeys(v, path + '[' + i + ']', out); }); return out; }
    if (value && typeof value === 'object') {
      Object.keys(value).forEach(function (k) {
        if (keyTokens(k).some(function (t) { return MONEY_TOKEN.test(t); })) out.push(path + '.' + k + (k === 'paid' && /\.arrival_ready$/.test(path) && (typeof value[k] === 'boolean' || value[k] === null) ? '#bool' : ''));
        moneyKeys(value[k], path + '.' + k, out);
      });
    }
    return out;
  }
  // s77: owner and admin may receive the guest's phone and e-mail on the two guest cards, nowhere else. Money keys stay refused for
  // every role, and a contact key anywhere else (or for any other role) still blocks the page.
  var CONTACT_OK = /^\$\.(current_guest|next_guest)\.(phone|email)$/;
  var ARRIVAL_OK = /\.arrival_ready\.paid#bool$/; // s82: whether the stay is paid, as true or false, for owner and admin; never an amount
  function canSeeGuestContact(role) { return role === 'owner' || role === 'admin'; }
  function assertNoMoney(payload, opts) {
    var allow = !!(opts && opts.allowContact);
    var bad = moneyKeys(payload).filter(function (p) { return !(allow && (CONTACT_OK.test(p) || ARRIVAL_OK.test(p))); });
    if (bad.length) throw new Error('payload carries money or contact keys: ' + bad.join(', '));
    return true;
  }

  // ---- dates (Manila) -------------------------------------------------------------------------------------------------
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  function manilaParts(now) {
    var d = new Date((now instanceof Date ? now : new Date(now == null ? Date.now() : now)).getTime() + 8 * 3600 * 1000);
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), min: d.getUTCMinutes() };
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function manilaToday(now) { var p = manilaParts(now); return p.y + '-' + pad(p.m) + '-' + pad(p.d); }
  function utc(iso) { var a = String(iso).slice(0, 10).split('-'); return Date.UTC(+a[0], +a[1] - 1, +a[2]); }
  function isoOf(ms) { var d = new Date(ms); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
  function addDays(iso, n) { return isoOf(utc(iso) + n * 86400000); }
  function daysBetween(a, b) { return Math.round((utc(b) - utc(a)) / 86400000); }
  function weekdayIndex(iso) { return new Date(utc(iso)).getUTCDay(); } // 0 = Sunday
  // 3.4.78 (D-461, frame F): the check-out dates (YYYY-MM-DD) from staff_pay_candidates_v1.missing_reports that are 3 to 7 days behind today (D-462: the gentle nudge, 3 days of leeway), oldest first, at most 2 (the two newest of them when more).
  // The rows are dates only (no guest marker: the RPC sends distinct checkout_date from get_missed_cleanings(prop, 30), which can include a stay-less block), so the 7-day cap is what keeps an old owner block from showing for a month.
  // Anything that is not a date is ignored; a non-list is an empty list. The row is a calm reminder: nothing here blocks or counts.
  function meterDueDates(list, today) {
    if (!Array.isArray(list) || !/^\d{4}-\d{2}-\d{2}$/.test(String(today || ''))) return [];
    var seen = {}, out = list.filter(function (d) { return typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !seen[d] && (seen[d] = 1) && daysBetween(d, today) >= 3 && daysBetween(d, today) <= 7; }).sort();
    return out.slice(-2);
  }
  // missing_report_nudge (Dec 23, owner: "Staff should be notified on the app and gently nudge to send the reports"): the rows of staff_reports_missing_v1
  // ({checkout_date, checkin_date, days_late}), cleaned: real dates only, 0 to 7 days late, one per check-out, oldest first, at most 3. A non-list is an empty list.
  function missingList(list, today) {
    if (!Array.isArray(list) || !/^\d{4}-\d{2}-\d{2}$/.test(String(today || ''))) return [];
    var seen = {}, D = /^\d{4}-\d{2}-\d{2}$/;
    return list.filter(function (r) {
      if (!r || !D.test(String(r.checkout_date || '')) || seen[r.checkout_date]) return false;
      var late = daysBetween(r.checkout_date, today); if (late < 0 || late > 7) return false;
      seen[r.checkout_date] = 1; return true;
    }).map(function (r) { return { checkout_date: r.checkout_date, checkin_date: D.test(String(r.checkin_date || '')) ? r.checkin_date : '', days_late: daysBetween(r.checkout_date, today) }; })
      .sort(function (a, b) { return a.checkout_date < b.checkout_date ? -1 : 1; }).slice(0, 3);
  }
  // 3.11.13 (owner 25 Dec: "modify the top up to indicate how many report were not yet sent"): every cleaning report not sent yet, for the one Today card.
  // missing = staff_reports_missing_v1 rows (0 to 7 days, with the stay); owed = reports_owed from staff_pay_candidates_v1 ([{date}], any age, the check-out date).
  // One row per check-out date (a date in both keeps its stay), newest first, nothing capped. An owed date from today on is left out: that clean is not done yet.
  function reportsDue(missing, owed, today) {
    var D = /^\d{4}-\d{2}-\d{2}$/; if (!D.test(String(today || ''))) return [];
    var by = {};
    (Array.isArray(missing) ? missing : []).forEach(function (r) {
      if (!r || !D.test(String(r.checkout_date || '')) || by[r.checkout_date]) return;
      var late = daysBetween(r.checkout_date, today); if (late < 0 || late > 7) return;
      by[r.checkout_date] = { checkout_date: r.checkout_date, checkin_date: D.test(String(r.checkin_date || '')) ? r.checkin_date : '', days_late: late };
    });
    (Array.isArray(owed) ? owed : []).forEach(function (r) {
      var d = r ? String(r.date || '').slice(0, 10) : ''; if (!D.test(d) || by[d]) return;
      var late = daysBetween(d, today); if (late < 1) return;
      by[d] = { checkout_date: d, checkin_date: '', days_late: late };
    });
    return Object.keys(by).sort().reverse().map(function (k) { return by[k]; });
  }
  // "Stay 19-21 Dec" for a missing report's row, or "" when the check-in is unknown
  function missingStay(r) { return r && r.checkin_date && r.checkin_date < r.checkout_date ? 'Stay ' + A_rangeLabel(r.checkin_date, r.checkout_date) : ''; }
  // a door address that opens the checklist on one stay: ?stay=YYYY-MM-DD before any #, added once
  function withStay(url, date) {
    var u = String(url || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) || !u) return u;
    var h = u.indexOf('#'), base = h >= 0 ? u.slice(0, h) : u, tail = h >= 0 ? u.slice(h) : '';
    base = base.replace(/([?&])stay=[^&]*&?/, '$1').replace(/[?&]$/, '');
    return base + (base.indexOf('?') >= 0 ? '&' : '?') + 'stay=' + date + tail;
  }
  function dayLabel(iso) { var a = String(iso).split('-'); return +a[2] + ' ' + MONTHS[+a[1] - 1].slice(0, 3); } // 5 Oct
  function dayLong(iso) { var a = String(iso).split('-'); return DAYS[weekdayIndex(iso)] + ' ' + +a[2] + ' ' + MONTHS[+a[1] - 1]; } // Monday 5 October
  // "26-27 Oct" for the nights from 26 to 27 Oct, "26 Oct" for one night, "30 Oct-1 Nov" across a month
  function A_rangeLabel(a, b) { if (!a) return ''; if (!b || b === a) return dayLabel(a); var x = String(a).split('-'), y = String(b).split('-'); return x[1] === y[1] ? +x[2] + '-' + dayLabel(b) : dayLabel(a) + '-' + dayLabel(b); }
  function dayShort(iso) { return DAYS[weekdayIndex(iso)].slice(0, 3) + ' ' + dayLabel(iso); } // Thu 8 Oct
  function monthTitle(y, m) { return MONTHS[m - 1] + ' ' + y; }
  function monthShortYear(ym) { var a = String(ym).split('-'); return MONTHS[+a[1] - 1].slice(0, 3) + ' ' + a[0]; } // 2026-06 -> Jun 2026
  function greeting(now) { var h = manilaParts(now).h; return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; }
  // '14:00:00' -> '2:00 pm'; '12:00:00' -> '12:00 noon'; null stays null.
  function fmtTime(t) {
    if (!t) return null;
    var m = /^(\d{1,2}):(\d{2})/.exec(String(t)); if (!m) return null;
    var h = +m[1], min = m[2];
    if (h === 12 && min === '00') return '12:00 noon';
    var ap = h >= 12 ? 'pm' : 'am'; var h12 = h % 12 === 0 ? 12 : h % 12;
    return h12 + ':' + min + ' ' + ap;
  }
  function fmt24(t) { var m = /^(\d{1,2}):(\d{2})/.exec(String(t || '')); return m ? pad(+m[1]) + ':' + m[2] : null; }
  function ordinal(n) {
    var v = n % 100, s = ['th', 'st', 'nd', 'rd'];
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }
  function agoLabel(iso, now) {
    var s = Math.max(0, Math.round(((now instanceof Date ? now.getTime() : (now == null ? Date.now() : now)) - new Date(iso).getTime()) / 1000));
    if (s < 60) return 'just now';
    if (s < 3600) return plural(Math.round(s / 60), 'min') + ' ago';
    if (s < 86400) return plural(Math.round(s / 3600), 'hour') + ' ago';
    return plural(Math.round(s / 86400), 'day') + ' ago';
  }
  function clockLabel(iso) { var p = manilaParts(new Date(iso)); return pad(p.h) + ':' + pad(p.min); }

  // ---- month grid (Monday first) ---------------------------------------------------------------------------------------
  // Returns [{iso|null}] with leading blanks so index % 7 is the weekday column (Mo = 0).
  function monthGrid(y, m) {
    var first = y + '-' + pad(m) + '-01';
    var lead = (weekdayIndex(first) + 6) % 7;
    var next = m === 12 ? (y + 1) + '-01-01' : y + '-' + pad(m + 1) + '-01';
    var n = daysBetween(first, next), cells = [], i;
    for (i = 0; i < lead; i++) cells.push({ iso: null });
    for (i = 0; i < n; i++) cells.push({ iso: addDays(first, i) });
    while (cells.length % 7) cells.push({ iso: null });
    return cells;
  }
  // Classify one day against the calendar rows. A stay holds the nights checkin..checkout-1; the check-out day is free.
  function dayState(iso, rows) {
    var out = { stay: null, blocked: false, cont: false, startsHere: false };
    (rows || []).forEach(function (r) {
      if (iso < r.checkin_date || iso >= r.checkout_date) return;
      if (r.status === 'blocked') out.blocked = true;
      else if (r.status === 'confirmed' && !out.stay) {
        out.stay = r; out.startsHere = iso === r.checkin_date; out.cont = addDays(iso, 1) < r.checkout_date;
      }
    });
    return out;
  }
  // ---- calendar day status (s77 contract): one primary per night, booked > blocked > free, plus any number of secondary flags.
  // dayFlags is payload.day_flags; when the payload has none (older SQL) brownouts come from the warnings as before.
  var FLAG_KINDS = ['brownout', 'maintenance', 'deep_clean', 'other'];
  var FLAG_NAME = { brownout: 'Brownout', maintenance: 'Maintenance', deep_clean: 'Deep cleaning', other: 'Note' };
  function blockWhy(r) { var l = r && String(r.block_label || '').trim(); return l || 'Blocked'; }
  // Every reason on a night held by more than one block, each once: "Direct booking BD296460 · Maintenance".
  function blocksWhy(list) { var out = []; (list || []).forEach(function (r) { var w = blockWhy(r); if (out.indexOf(w) < 0) out.push(w); }); return out.length > 1 ? out.filter(function (w) { return w !== 'Blocked'; }).join(' · ') : out[0] || ''; }
  function flagsFor(iso, dayFlags, warnings) {
    if (Array.isArray(dayFlags)) return dayFlags.filter(function (f) { return f && f.date === iso && FLAG_KINDS.indexOf(f.kind) >= 0; });
    return (warnings || []).filter(function (w) { return w.kind === 'brownout' && w.detail && w.detail.date === iso; })
      .map(function () { return { date: iso, kind: 'brownout', label: 'Brownout', source: 'auto', id: null }; });
  }
  // ---- stays (s78, D-320): one stay per guest, shown through its checkout day.
  // Two confirmed rows for the same guest are ONE stay when they chain under the exact same name (an extension), or overlap from
  // two channels (a direct booking and its Airbnb copy; there the name may be the other plus more words: "Bia" / "Bia Cruz").
  // The label row is the one with confirmed payment: direct first, then the Airbnb reservation.
  // ponytail: names only (the calendar rows carry no guest id); two different people with the same name back to back would merge.
  function nameKey(n) { return String(n || '').trim().toLowerCase().replace(/\s+/g, ' '); }
  function sameGuest(a, b) {
    var x = nameKey(a && a.guest_name), y = nameKey(b && b.guest_name);
    return !!x && !!y && (x === y || x.indexOf(y + ' ') === 0 || y.indexOf(x + ' ') === 0);
  }
  var PAID_RANK = { direct: 0, airbnb: 1 };
  function paidRank(r) { return Object.prototype.hasOwnProperty.call(PAID_RANK, r.source) ? PAID_RANK[r.source] : 2; }
  function mergeStays(rows) {
    var list = (rows || []).filter(function (r) { return r && r.status === 'confirmed' && r.checkin_date && r.checkout_date; })
      .sort(function (a, b) { return a.checkin_date < b.checkin_date ? -1 : a.checkin_date > b.checkin_date ? 1 : 0; });
    var groups = [];
    list.forEach(function (r) {
      // A merge must never hide a turnover or a clash: chained rows (one checks out the day the other checks in) join only on the
      // exact same name; overlapping rows join only across two channels (a direct booking and its Airbnb copy). Two rows from one
      // channel on the same nights stay apart and show as a clash.
      var g = groups.filter(function (x) {
        return x.rows.some(function (y) {
          if (r.checkin_date < y.checkout_date && r.checkout_date > y.checkin_date) return r.source !== y.source && sameGuest(y, r);
          return (r.checkin_date === y.checkout_date || r.checkout_date === y.checkin_date) && !!nameKey(r.guest_name) && nameKey(r.guest_name) === nameKey(y.guest_name);
        });
      })[0];
      if (g) { g.rows.push(r); if (r.checkout_date > g.to) g.to = r.checkout_date; } else groups.push({ from: r.checkin_date, to: r.checkout_date, rows: [r] });
    });
    return groups.map(function (g, i) {
      var best = g.rows.slice().sort(function (a, b) { return paidRank(a) - paidRank(b); })[0], s = {};
      Object.keys(best).forEach(function (k) { s[k] = best[k]; });
      s.checkin_date = g.from; s.checkout_date = g.to; s.nights = daysBetween(g.from, g.to); s.rows = g.rows;
      s.tone = i % 2; // neighbours alternate two looks so a turnover day shows two distinct halves
      return s;
    });
  }
  // What one calendar day holds. The night (checkin..checkout-1) gives the primary: booked > blocked > free. On top: the stay that
  // checks out this morning (out), whether the night's stay arrives today (arrive), a turnover (one guest out, another in) and a
  // clash (two different guests on the same night: a real overlap, shown red).
  function dayStatus(iso, rows, dayFlags, warnings, stays) {
    stays = stays || mergeStays(rows);
    var nights = stays.filter(function (s) { return iso >= s.checkin_date && iso < s.checkout_date; }), stay = nights[0] || null;
    var out = stays.filter(function (s) { return s.checkout_date === iso; })[0] || null;
    var blocks = (rows || []).filter(function (r) { return r.status === 'blocked' && iso >= r.checkin_date && iso < r.checkout_date; });
    var block = blocks[0] || null, primary = stay ? 'booked' : block ? 'blocked' : 'free', arrive = !!stay && stay.checkin_date === iso;
    return { primary: primary, stay: stay, block: block, blocks: blocks, blockWhy: blocksWhy(blocks), startsHere: arrive, cont: !!stay && addDays(iso, 1) < stay.checkout_date,
      arrive: arrive, out: out, turnover: !!(out && arrive), clash: nights.slice(1), clashIn: nights.slice(1).filter(function (s) { return s.checkin_date === iso; }),
      why: stay ? (stay.guest_name || 'Guest') : block ? blocksWhy(blocks) : 'Open for a booking', flags: flagsFor(iso, dayFlags, warnings) };
  }
  // The day in words for the cell's label and the sheet: "Ana checks out, Ben arrives".
  function dayMoves(ds) {
    var w = [];
    if (ds.out) w.push((ds.out.guest_name || 'Guest') + ' checks out');
    if (ds.arrive) w.push((ds.stay.guest_name || 'Guest') + ' arrives');
    (ds.clashIn || []).forEach(function (s) { w.push((s.guest_name || 'Guest') + ' arrives'); });
    return w.join(', ');
  }
  function flagName(kind) { return FLAG_NAME[kind] || 'Note'; }
  // "Blocked nights" list: the nights a block holds with no confirmed stay on them, said with the reason.
  // A block that mirrors a stay (Airbnb copy of a direct booking) shows only its extra nights, e.g. one night after checkout.
  function nightsWord(n) { return n === 1 ? 'one night' : n === 2 ? 'two nights' : n + ' nights'; }
  function blockedLines(rows, today) {
    var stays = (rows || []).filter(function (r) { return r.status === 'confirmed'; }), out = [];
    function stayOn(d) { for (var i = 0; i < stays.length; i++) if (d >= stays[i].checkin_date && d < stays[i].checkout_date) return stays[i]; return null; }
    (rows || []).filter(function (r) { return r.status === 'blocked' && r.checkout_date > (today || ''); }).forEach(function (r) {
      var segs = [], cur = null, covered = 0, d;
      for (d = r.checkin_date; d < r.checkout_date; d = addDays(d, 1)) {
        if (stayOn(d)) { covered++; cur = null; continue; }
        if (cur && addDays(cur.to, 1) === d) cur.to = d; else { cur = { from: d, to: d }; segs.push(cur); }
      }
      if (!segs.length) { out.push({ from: r.checkin_date, to: addDays(r.checkout_date, -1), why: blockWhy(r), note: 'same nights as the stay', extra: false }); return; }
      segs.forEach(function (sg) {
        var n = daysBetween(sg.from, sg.to) + 1, note = '';
        if (covered) {
          var after = stays.some(function (st) { return st.checkout_date === sg.from; }), before = stays.some(function (st) { return st.checkin_date === addDays(sg.to, 1); });
          note = after ? nightsWord(n) + ' after checkout' : before ? nightsWord(n) + ' before check-in' : '';
        }
        out.push({ from: sg.from, to: sg.to, why: blockWhy(r), note: note, extra: !!covered });
      });
    });
    return out.sort(function (a, b) { return a.from < b.from ? -1 : a.from > b.from ? 1 : 0; });
  }
  function blockedLineText(l) {
    return (l.from === l.to ? dayLabel(l.from) : dayLabel(l.from) + ' to ' + dayLabel(l.to)) + ' · ' + l.why + (l.note ? ' · ' + l.note : '');
  }
  function canFlagDays(role) { return role === 'owner' || role === 'admin'; }
  // A missing RPC (not deployed yet): PostgREST says PGRST202, or the gateway answers 404.
  function rpcMissing(err) { return !!err && (err.code === 'PGRST202' || err.status === 404 || err.code === '404' || /could not find the function/i.test(err.message || '')); }

  // Guest card contact (owner/admin payload only): what to show, or null when the payload has none of it.
  // Messenger opens the guest's thread when the payload has one, else the Page inbox; only an https thread URL is used.
  var MESSENGER_INBOX = 'https://business.facebook.com/latest/inbox/all';
  function guestContact(g) {
    if (!g) return null;
    var phone = String(g.phone == null ? '' : g.phone).trim(), email = String(g.email == null ? '' : g.email).trim();
    var m = g.messenger && typeof g.messenger === 'object' ? g.messenger : null;
    var run = /\+?\(?\d[\d\s().-]{5,}\d/.exec(phone), dial = run ? run[0].replace(/[\s().-]/g, '') : ''; // only the first phone-like run is dialled: two numbers or a note around one never join into one
    var out = { phone: phone || null, tel: /^\+?[0-9]{7,15}$/.test(dial) ? 'tel:' + dial : null, email: email || null,
      messenger: m ? (/^https:\/\/[^\s"'<>]+$/i.test(String(m.thread_url || '')) ? m.thread_url : MESSENGER_INBOX) : null };
    return out.phone || out.email || out.messenger ? out : null;
  }

  // Telegram: the app link first (tg://), the t.me web page as the fallback when the app does not open.
  function tgLink(channelId, post) {
    var id = String(channelId).replace(/\D/g, ''), p = post != null && post !== '' ? String(post).replace(/\D/g, '') : '1'; // Telegram documents post= as required for privatepost
    return { app: 'tg://privatepost?channel=' + id + (p ? '&post=' + p : ''), web: 'https://t.me/c/' + id + (p ? '/' + p : '') };
  }

  // What a warning means in plain words, where to go to fix it, and whether it can be marked handled here.
  var DASH = 'https://cascadereservations-del.github.io/cascade-admin-dashboard/#/';
  var CHECKS = [
    [/airbnb block runs past/i, 'Our Airbnb block covers nights with no guest. Unblocking those nights on Airbnb opens them for sale again.', 'Bookings calendar', 'bookings/calendar'],
    [/overlap/i, 'Two confirmed stays share at least one night, so one guest may have no room. Moving or cancelling one booking clears it.', 'Bookings calendar', 'bookings/calendar'],
    [/no calendar block/i, 'A booking is confirmed but its nights are still open on a booking calendar. Blocking those nights keeps a second guest from taking them.', 'Bookings calendar', 'bookings/calendar'],
    [/calendar hold/i, 'Nights are held on the calendar with no live booking behind them. Releasing the hold opens them for sale again.', 'Bookings calendar', 'bookings/calendar'],
    [/ledger/i, 'The same money appears more than once in the ledger, so totals may read high until the copy is removed.', 'Finance transactions', 'finance/transactions'],
    [/clean/i, 'A guest has checked out and no cleaning is logged for that turnover yet.', 'Operations', 'operations'],
    [/\bID\b/, 'A guest arrives soon and no ID photo is on file yet. The guest card shows what is there.', 'the guest card', '#calendar/next']
  ];
  // The safe facts L2 sends with a system check (ref, first name, dates, a count), as short lines.
  function factLines(f) {
    if (!f || typeof f !== 'object') return [];
    var span = function (a, b) { return a && b ? dayLabel(a) + ' to ' + dayLabel(b) : a ? dayLabel(a) : ''; }, out = [];
    if (f.guest_first) out.push('Guest: ' + f.guest_first);
    if (f.ref) out.push('Booking ' + f.ref);
    if (f.from) out.push('Stay: ' + span(f.from, f.to));
    if (f.block_from) out.push('Calendar block: ' + span(f.block_from, f.block_to));
    if (f.n != null && isFinite(+f.n)) out.push(plural(+f.n, 'case') + ' found');
    return out;
  }
  function warningInfo(w, role) {
    var admin = role === 'owner' || role === 'admin' || role === 'finance', d = (w && w.detail) || {}, out = { head: '', meaning: '', details: [], go: null, resolvable: false };
    if (w.kind === 'brownout') {
      var b = brownoutText(w); out.head = b.head; out.details = b.rest ? b.rest.split(' · ') : [];
      out.meaning = 'SOCOTECO has scheduled a power interruption. A charged EcoFlow and a short note to the guest ahead of time keep the stay comfortable.';
      if (admin) out.go = { label: 'Go to Notices', href: DASH + 'operations/notices', external: true };
      return out;
    }
    if (w.kind === 'inventory') {
      var l = lowStockText(w); out.head = l.head; out.details = [l.rest];
      out.meaning = 'This item is below its reorder level. A restock before the next turnover keeps the house ready.';
      if (admin) out.go = { label: 'Go to Inventory', href: DASH + 'inventory', external: true };
      return out;
    }
    out.head = 'System check'; out.details = [w.title].concat(factLines(w.facts), d.check_id ? ['Check ' + d.check_id] : [], d.status === 'acknowledged' || w.acknowledged === true ? ['Marked as seen, not fixed yet'] : []);
    out.meaning = 'An automatic check found something that needs a person.';
    for (var i = 0; i < CHECKS.length; i++) if (CHECKS[i][0].test(w.title || '') || (i === 0 && d.check_id === 'V1m')) {
      out.meaning = CHECKS[i][1];
      var internal = CHECKS[i][3].charAt(0) === '#';
      if (internal || admin) out.go = { label: 'Go to ' + CHECKS[i][2], href: internal ? CHECKS[i][3] : DASH + CHECKS[i][3], external: !internal };
      break;
    }
    if (!out.go && admin) out.go = { label: 'Go to System health', href: DASH + 'settings/health', external: true };
    out.resolvable = (role === 'owner' || role === 'admin') && d.status !== 'acknowledged' && w.acknowledged !== true;
    return out;
  }
  // The finding key for ack_verifier_finding_v1: from the warning when the payload carries it, else the matching Tasks row.
  function findingKey(w, tasks) {
    if (w.key) return w.key; if (w.detail && w.detail.key) return w.detail.key;
    var cid = w.detail && w.detail.check_id; // finding keys start with "<check_id>:"
    var hit = (tasks || []).filter(function (t) { return t.source === 'verifier_findings' && t.title === w.title && t.status !== 'done' && (!cid || String(t.id).indexOf(cid + ':') === 0); });
    return hit.length === 1 ? hit[0].id : null;
  }

  // ---- D-463 B: direct stays whose nights no Airbnb block covers yet. Nights before Manila today never count (a stay under way counts only its remaining nights).
  // rows = the calendar rows (staff_home_v1 calendar: no booking time on them); today = Manila day; o.now (ms); o.facts = staff_app_facts_v1 answer or null (A1.2, A1.3):
  //   facts.booking_created["<uid>"] = when the stay was booked, facts.airbnb_synced_at = our last good read of the Airbnb calendar.
  // Gate (A1.3): a stay with a booking time shows once Airbnb's calendar has synced after it AND it is at least 3 hours old (Airbnb imports ours every few hours).
  // A stay missing from the map: on Today always; on Needs action (o.strict) only when its check-in is not today. No facts at all: the Today line only, ungated.
  // -> [{ key, who (first name), first, to (the day after the last open night), nights:[iso], ranges:[{from,to,n}], inDays }] soonest first
  var A_AIR_WAIT = 3 * 3600000;
  function A_nightRanges(nights) { var out = []; (nights || []).forEach(function (n) { var l = out[out.length - 1]; if (l && l.to === n) { l.to = addDays(n, 1); l.n++; } else out.push({ from: n, to: addDays(n, 1), n: 1 }); }); return out; }
  // The Today line for the stays after the first: each stay with each run of open nights (never first-to-last across a gap), as on Needs action.
  function A_moreStaysText(more) { return (more || []).map(function (g) { return g.who + ' ' + (Array.isArray(g.ranges) && g.ranges.length ? g.ranges : [{ from: g.first, to: g.to }]).map(function (r) { return A_rangeLabel(r.from, r.to); }).join(', '); }).join(', '); }
  function A_airbnbGaps(rows, today, o) {
    o = o || {}; var out = [], list = Array.isArray(rows) ? rows : [], iso = /^\d{4}-\d{2}-\d{2}$/, f = o.facts && typeof o.facts === 'object' && !Array.isArray(o.facts) ? o.facts : null;
    if (!iso.test(String(today || ''))) return out;
    if (!f && o.strict) return out; // the Needs action row needs the facts; the amber line on Today does not
    var map = f && f.booking_created && typeof f.booking_created === 'object' ? f.booking_created : {}, sync = f ? Date.parse(f.airbnb_synced_at || '') : NaN, now = o.now != null ? +o.now : Date.now();
    var air = list.filter(function (r) { return r && r.source === 'airbnb' && (r.status === 'blocked' || r.status === 'confirmed') && iso.test(String(r.checkin_date)) && iso.test(String(r.checkout_date)); });
    list.forEach(function (r) {
      if (!r || r.source !== 'direct' || r.status !== 'confirmed' || !iso.test(String(r.checkin_date)) || !iso.test(String(r.checkout_date)) || r.checkout_date <= today) return;
      var from = r.checkin_date < today ? today : r.checkin_date, nights = [], d;
      for (d = from; d < r.checkout_date; d = addDays(d, 1)) { var dd = d; if (!air.some(function (b) { return b.checkin_date <= dd && dd < b.checkout_date; })) nights.push(d); }
      if (!nights.length) return;
      if (f) {
        var made = Object.prototype.hasOwnProperty.call(map, r.uid) ? Date.parse(map[r.uid]) : NaN;
        if (isFinite(made)) { if (!(isFinite(sync) && sync > made && now - made >= A_AIR_WAIT)) return; }
        else if (o.strict && r.checkin_date === today) return; // no booking time: a stay that starts today is not a Needs action row
      }
      out.push({ key: 'air:' + (r.uid || r.id || '') + ':' + r.checkin_date, who: String(r.guest_name || '').trim().split(/\s+/)[0] || 'Guest', first: nights[0], to: addDays(nights[nights.length - 1], 1), nights: nights, ranges: A_nightRanges(nights), inDays: daysBetween(today, nights[0]) });
    });
    return out.sort(function (a, b) { return a.first < b.first ? -1 : a.first > b.first ? 1 : 0; });
  }
  // ---- D-463 system checks: staff_verifier_findings_v1 entries, each with its own plain reason (no guest name or text is ever in a detail).
  var V_KINDS = ['meter_chain_broken', 'meter_photo_date', 'meter_same_number', 'meter_late_entry', 'meter_spike', 'meter_span_twice', 'meter_gap_by_flag'];
  function V_kind(f) {
    var d = (f && f.detail) || {}, c = [f && f.check_id, d.kind, d.check, String((f && f.key) || '').split(':')[0]], i;
    for (i = 0; i < c.length; i++) if (V_KINDS.indexOf(c[i]) >= 0) return c[i];
    return '';
  }
  function V_n(x) { var n = +x; return x == null || x === '' || !isFinite(n) ? null : n; }
  function V_trim(n, dp) { return String(Math.round(n * Math.pow(10, dp)) / Math.pow(10, dp)); }
  // -> { title, sub, meter: bool } ; a check this app has no words for falls back to the server title
  function V_reason(f) {
    var d = (f && f.detail) || {}, k = V_kind(f), title = (f && f.title) || 'System check', sub = '', co = typeof d.checkout === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d.checkout) ? d.checkout.slice(0, 10) : '', cw = co ? 'Checkout ' + dayLabel(co) : '';
    if (k === 'meter_chain_broken') {
      var m = d.meter === 'water' ? 'water' : 'electric', a = V_n(m === 'water' ? d.water_before : d.before), b = V_n(m === 'water' ? d.water_prev : d.prev), u = m === 'water' ? ' m³' : '';
      if (a != null && b != null) {
        var diff = b - a, dp = m === 'water' ? 2 : 0, mag = V_trim(Math.abs(diff), dp);
        title = diff < 0 ? (m === 'water' ? 'Water' : 'Electric') + ' meter went backwards by ' + mag + (m === 'water' ? ' m³' : '') : mag + (m === 'water' ? ' m³ of water' : ' electric units') + ' not explained';
        sub = [cw, V_trim(a, dp) + ', then ' + V_trim(b, dp)].filter(Boolean).join(' · ');
        if (d.meter === 'both') sub += ' · the water meter also differs';
      } else { title = 'A meter reading does not follow the last one'; sub = cw; }
      return { title: title, sub: sub, meter: true };
    }
    if (k === 'meter_photo_date') {
      var t = typeof d.taken === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d.taken) ? d.taken.slice(0, 10) : '';
      if (co && t) { var n = daysBetween(co, t), an = Math.abs(n); title = 'Photo is ' + plural(an, 'day') + (n < 0 ? ' before' : ' after') + ' checkout'; sub = cw + ' · photo taken ' + dayLabel(t); }
      else { title = 'The meter photo date does not match checkout'; sub = cw; }
      return { title: title, sub: sub, meter: true };
    }
    if (k === 'meter_same_number') { // the guard writes meter (electric | water | both) and n, the number that did not move
      var sm = d.meter === 'water' ? 'Water' : d.meter === 'both' ? 'Both meters' : 'Electric', sn = V_n(d.n);
      title = sm + (d.meter === 'both' ? ' show' : ' meter shows') + ' the same number as last time';
      sub = [cw, sn != null ? 'still ' + V_trim(sn, d.meter === 'water' ? 2 : 0) : ''].filter(Boolean).join(' · ');
      return { title: title, sub: sub, meter: true };
    }
    if (k === 'meter_late_entry') {
      var dn = V_n(d.days);
      title = dn != null ? 'Reading sent ' + plural(Math.round(dn), 'day') + ' after checkout' : 'Reading sent late'; sub = cw;
      return { title: title, sub: sub, meter: true };
    }
    if (k === 'meter_spike') {
      var kw = V_n(d.kwh_per_day), wm = V_n(d.m3_per_day), dys = V_n(d.days), per = dys != null && dys > 1 ? ' a day over ' + plural(Math.round(dys), 'day') : ' in a day';
      title = kw != null && kw > 0 ? 'High use: ' + V_trim(kw, kw >= 10 ? 0 : 1) + ' kWh' + (dys != null && dys > 1 ? ' a day' : ' in a day') : wm != null && wm > 0 ? 'High water use: ' + V_trim(wm, 2) + ' m³' + (dys != null && dys > 1 ? ' a day' : ' in a day') : 'High use at checkout';
      sub = [cw, kw != null && kw > 0 && wm != null && wm > 0 ? 'water ' + V_trim(wm, 2) + ' m³' + per : (dys != null && dys > 1 ? 'over ' + plural(Math.round(dys), 'day') : '')].filter(Boolean).join(' · ');
      return { title: title, sub: sub, meter: true };
    }
    if (k === 'meter_span_twice') return { title: 'Two readings cover the same days', sub: cw, meter: true }; // R2: red; the finding lists the rows
    if (k === 'meter_gap_by_flag') return { title: 'The gap matches a flagged reading', sub: cw, meter: true }; // R2: yellow
    return { title: title, sub: '', meter: false };
  }
  // The answer of staff_verifier_findings_v1 -> [{ key, check_id, severity, title, sub, meter, last_seen, reopen_cause }] or null when it is not the contract shape (never read as "none").
  function V_clean(d) {
    if (!d || typeof d !== 'object' || Array.isArray(d) || d.ok === false || !Array.isArray(d.findings)) return null;
    var seen = {}, out = [];
    d.findings.forEach(function (f) {
      if (!f || typeof f !== 'object' || !f.key || seen[f.key]) return; seen[f.key] = 1;
      var r = V_reason(f); out.push({ key: String(f.key), check_id: f.check_id ? String(f.check_id) : '', severity: f.severity ? String(f.severity) : '', title: r.title, sub: r.sub, meter: r.meter, last_seen: f.last_seen || null, reopen_cause: f.reopen_cause ? String(f.reopen_cause) : null });
    });
    return out;
  }

  // ---- D-471: guide names waiting for a tap (staff_guide_names_v1, owner and admin) ----
  // Typed names come from a guest's phone: any script, any length, possibly empty. Nothing here builds markup; the screen escapes every value it draws.
  var GN_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], GN_LEVELS = { near: 1, two: 1, held: 1, none: 1, clear: 1 };
  function GN_str(v, max) { return typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : ''; }
  function GN_id(v) { return typeof v === 'string' && /^[\w-]{1,64}$/.test(v) ? v : ''; }
  function GN_day(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m && +m[2] >= 1 && +m[2] <= 12 ? { y: +m[1], m: +m[2] - 1, d: +m[3] } : null; }
  // "11 to 13 Dec", "30 Nov to 2 Dec"
  function GN_range(a, b) {
    var x = GN_day(a), y = GN_day(b); if (!x) return ''; if (!y) return x.d + ' ' + GN_MON[x.m];
    return x.y === y.y && x.m === y.m ? x.d + ' to ' + y.d + ' ' + GN_MON[y.m] : x.d + ' ' + GN_MON[x.m] + ' to ' + y.d + ' ' + GN_MON[y.m];
  }
  function GN_stay(s) {
    if (!s || typeof s !== 'object') return null; var id = GN_id(s.calendar_event_id); if (!id) return null;
    return { id: id, guest: GN_str(s.guest_name, 80) || 'Guest', checkin: GN_str(s.checkin_date, 10), checkout: GN_str(s.checkout_date, 10), inHouse: s.in_house === true, opensOn: GN_str(s.opens_on, 10) };
  }
  // -> { names:[{id,name,level,note,firstSeen,closesAt,phones,passUntil,passN,closed,likely|null}], stays:[...], requests:[{id,name,created}], fuse, mode } or null when the answer is not the contract shape (never read as "none")
  // Guide access: passUntil is '' unless the server sent a time, passN is 0..2, closed is true only for the literal true (an older server sends none of the three, so a name looks exactly as before).
  // At most 20 live names and 30 minus the live ones closed ("Earlier names"); requests are staff phones asking to be remembered (at most 5 are open on the server).
  function GN_pn(v) { var n = Math.floor(+v); return n >= 1 && n <= 2 ? n : 0; }
  function GN_clean(d) {
    if (!d || typeof d !== 'object' || Array.isArray(d) || d.ok === false || !Array.isArray(d.names)) return null;
    var seen = {}, names = [], stays = [], requests = [], live = 0, shut = 0, nLive = d.names.filter(function (n) { return n && typeof n === 'object' && n.closed !== true; }).length, shutMax = Math.max(0, 30 - Math.min(20, nLive)); // the server sends at most 30 names, live first: closed ones get what the live ones leave
    d.names.forEach(function (n) {
      if (!n || typeof n !== 'object') return; var id = GN_id(n.id); if (!id || seen[id]) return;
      var closed = n.closed === true; if (closed ? shut >= shutMax : live >= 20) return; seen[id] = 1; if (closed) shut++; else live++;
      var ph = Math.floor(+n.phones), pu = GN_str(n.pass_until, 40); if (pu && !isFinite(Date.parse(pu))) pu = '';
      names.push({ id: id, name: GN_str(n.typed_name, 60), level: GN_LEVELS[n.level] ? n.level : 'none', note: GN_str(n.note, 160), firstSeen: GN_str(n.first_seen_at, 40), closesAt: GN_str(n.closes_at, 40), phones: ph >= 1 && ph <= 99 ? ph : 1, passUntil: pu, passN: GN_pn(n.pass_n), closed: closed, likely: GN_stay(n.likely) });
    });
    (Array.isArray(d.stays) ? d.stays : []).forEach(function (s) { var o = GN_stay(s); if (o && stays.length < 12) stays.push(o); });
    (Array.isArray(d.requests) ? d.requests : []).forEach(function (r) { var o = GN_req(r); if (o && requests.length < 5 && !requests.some(function (x) { return x.id === o.id; })) requests.push(o); });
    return { names: names, stays: stays, requests: requests, fuse: d.fuse === true, mode: GN_str(d.mode, 20) };
  }
  function GN_req(r) { if (!r || typeof r !== 'object') return null; var id = GN_id(r.id); return id ? { id: id, name: GN_str(r.name, 60), created: GN_str(r.created_at, 40) } : null; }
  // live names first (the list people act on), then the folded "Earlier names"; a count or a header uses the live list only (ML-34)
  function GN_live(names) { return (names || []).filter(function (g) { return !g.closed; }); }
  function GN_earlier(names) { return (names || []).filter(function (g) { return g.closed; }); }
  // staff_guide_devices_v1 -> { staff:[{id,name,status,created,lastUsed}], guests:[{id,guest,proof,lastUsed,lastCheckout}], flags:{pass24,staff_dev,guest_dev}, single } or null (not the contract shape: every switch reads as off)
  function GN_devices(d) {
    if (!d || typeof d !== 'object' || Array.isArray(d) || d.ok === false || !Array.isArray(d.staff) || !Array.isArray(d.guests)) return null;
    var f = d.flags && typeof d.flags === 'object' ? d.flags : {}, staff = [], guests = [], seen = {};
    d.staff.forEach(function (x) { if (!x || typeof x !== 'object' || staff.length >= 40) return; var id = GN_id(x.id); if (!id || seen[id] || (x.status !== 'requested' && x.status !== 'active')) return; seen[id] = 1; staff.push({ id: id, name: GN_str(x.name, 60), status: x.status, created: GN_str(x.created_at, 40), lastUsed: GN_str(x.last_used_at, 40) }); });
    d.guests.forEach(function (x) { if (!x || typeof x !== 'object' || guests.length >= 30) return; var id = GN_id(x.id); if (!id || seen[id]) return; seen[id] = 1; guests.push({ id: id, guest: GN_str(x.guest_name, 80), proof: x.proof === 'strong' ? 'strong' : 'soft', lastUsed: GN_str(x.last_used_at, 40), lastCheckout: GN_str(x.last_checkout, 10) }); });
    return { staff: staff, guests: guests, flags: { pass24: f.pass24 === true, staff_dev: f.staff_dev === true, guest_dev: f.guest_dev === true }, single: d.single_property === true };
  }
  var GN_DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  function GN_manila(iso) { var t = Date.parse(iso); return isFinite(t) ? new Date(t + 8 * 3600000) : null; }
  // "Sat 5 Dec, 3:10 pm" in Manila time; '' when the time is missing
  function GN_time(iso) {
    var m = GN_manila(iso); if (!m) return ''; var h = m.getUTCHours(), mi = m.getUTCMinutes();
    return GN_DOW[m.getUTCDay()] + ' ' + m.getUTCDate() + ' ' + GN_MON[m.getUTCMonth()] + ', ' + (h % 12 || 12) + ':' + (mi < 10 ? '0' : '') + mi + ' ' + (h < 12 ? 'am' : 'pm');
  }
  // "24-hour pass, ends Sat 5 Dec, 3:10 pm." '' when no pass is live (missing, unreadable or past)
  function GN_passLine(iso, now) { var t = Date.parse(iso); return isFinite(t) && t > now ? 'Guide open until ' + GN_time(iso) + '.' : ''; }
  // Allow 24 hours: the first pass says so, the second says "more"; none after two. flagOn is the pass24 switch the server reported
  function GN_passLabel(passN, flagOn) { return flagOn !== true || passN >= 2 ? '' : passN >= 1 ? 'Allow 24 more hours' : 'Allow 24 hours'; }
  // "Asked 3 minutes ago (Sat 5 Dec, 3:10 pm)." the request time, so an admin can match it to a person
  function GN_asked(iso, now) { var m = GN_n(iso, now), t = GN_time(iso); if (m == null) return ''; return 'Asked ' + (m < 1 ? 'just now' : GN_unit(m) + ' ago') + ' (' + t + ').'; }
  // "2 Dec" for the date added, Manila day
  function GN_dayOf(iso) { var m = GN_manila(iso); return m ? m.getUTCDate() + ' ' + GN_MON[m.getUTCMonth()] : ''; }
  // "today", "yesterday", "3 Dec", "never"
  function GN_lastUsed(iso, now) {
    var m = GN_manila(iso); if (!m) return 'never'; var n = new Date(now + 8 * 3600000), a = Date.UTC(m.getUTCFullYear(), m.getUTCMonth(), m.getUTCDate()), b = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()), d = Math.round((b - a) / 86400000);
    return d <= 0 ? 'today' : d === 1 ? 'yesterday' : GN_dayOf(iso);
  }
  function GN_n(iso, now) { var t = Date.parse(iso); return isFinite(t) ? Math.floor((now - t) / 60000) : null; } // whole minutes since
  function GN_unit(min) { var h = Math.floor(min / 60), dd = Math.floor(h / 24); return min < 60 ? plural(min, 'minute') : h < 48 ? plural(h, 'hour') : plural(dd, 'day'); }
  // "Entered 4 minutes ago." / "Entered just now."
  function GN_entered(iso, now) { var m = GN_n(iso, now); if (m == null) return ''; return m < 1 ? 'Entered just now.' : 'Entered ' + GN_unit(m) + ' ago.'; }
  // "Waiting 4 minutes" (the row's second line)
  function GN_waiting(iso, now) { var m = GN_n(iso, now); if (m == null) return 'Waiting for you'; return m < 1 ? 'Waiting under a minute' : 'Waiting ' + GN_unit(m); }
  // "Closes in 24 hours if you do nothing." '' when the time is missing or past
  function GN_closes(iso, now) {
    var t = Date.parse(iso); if (!isFinite(t) || t <= now) return ''; var h = Math.ceil((t - now) / 3600000);
    return (t - now < 3600000 ? 'Closes in under an hour' : 'Closes in ' + plural(Math.min(h, 24), 'hour')) + ' if you do nothing.';
  }

  // Guest initial for the bar; Airbnb first names only, never more.
  function initialOf(name) { var s = String(name || '').trim(); return s ? s.charAt(0).toUpperCase() : ''; }
  function sourceLabel(src) { return src === 'airbnb' ? 'Airbnb' : src === 'direct' ? 'Direct' : src === 'manual' ? 'Manual' : ''; }
  function stayDates(r) {
    var a = dayLabel(r.checkin_date) + ' → ' + dayLabel(r.checkout_date);
    var n = r.nights != null ? r.nights : daysBetween(r.checkin_date, r.checkout_date);
    return a + ' · ' + plural(n, 'night');
  }
  // Month range that holds data: 7 days back to 60 forward (the RPC window).
  function monthInRange(y, m, today) {
    var first = y + '-' + pad(m) + '-01';
    var last = addDays(m === 12 ? (y + 1) + '-01-01' : y + '-' + pad(m + 1) + '-01', -1);
    return last >= addDays(today, -7) && first <= addDays(today, 60);
  }

  // ---- guest card helpers ---------------------------------------------------------------------------------------------
  // Notes are one text field "YYYY-MM-DD: point | point || YYYY-MM-DD: point" (the dashboard's ImportantNotes parses it too).
  var PRIORITY = [[/^turnover report/i, 0], [/security|incident|complaint|damage|dispute|concern/i, 0], [/allerg|asthma|medical|wheelchair|disab/i, 1], [/special request|requested/i, 1], [/courtesy|benefit|goodwill|complimentary/i, 2], [/early check|late check|checkout/i, 3]];
  function isTurnover(p) { return /^turnover report/i.test(p); }
  // ---- s130 notes model: ONE parser; parseNotes, keyPoints, keyNote and goodToKnow all read it ------------------------------
  // Stored text (guest_profile_details.stay_preferences): chunks joined with " || " (line breaks split too); " | " splits points, one note each.
  // A note is: optional "YYYY-MM-DD: ", optional mark "!" "!!" "!!!" + space, optional kind "Request: " / "Suggestion: " / "Issue: " (s131; no word = Note), optional "[turnover YYYY-MM-DD] " (a marker for a cleaning-report row, s131), the text, optional " [addressed YYYY-MM-DD]".
  var NOTE_MAX = 600, NOTES_MAX = 4000, NOTES_WARN = 3600, NOTE_SHOW = 4, NOTE_CLAMP_CHARS = 110, NOTE_MARKS = ['', '!', '!!', '!!!'], NOTE_KINDS = ['note', 'request', 'suggestion', 'issue'];
  // A note marked [hidden] is kept from the staff roles: only owner, admin and finance read it.
  function noteVisible(n, role) { return !(n && n.hidden && ADMIN_ROLES.indexOf(role) < 0); }
  function noteChunks(text) { return String(text == null ? '' : text).split(/ \|\| |\r\n|\r|\n/); }
  // The keyword rank stays for DISPLAY only: rank 0 reads as !!!, rank 1 as !!, anything else as regular.
  function rankLevel(t) { var r = pointPriority(t); return r === 0 ? 3 : r === 1 ? 2 : 0; }
  function noteOf(p, date, card) {
    var t = p, mark = 0, kind = 'note', kp = '', turn = null, addr = false, addrOn = null, a = /\s*\[addressed(?: (\d{4}-\d{2}-\d{2}))?\]$/i.exec(t), m, ro, hid = null;
    // v7: a "[hidden]" marker before the text (before or after the mark, the kind word or the turnover marker) is never shown; it keeps the note from the staff roles (noteVisible) and is written back where it stood
    var hideAt = function (pos) { var h = /^\[hidden\]\s*/i.exec(t); if (h && !hid) { hid = { pos: pos, raw: h[0] }; t = t.slice(h[0].length); } };
    if (a) { addr = true; addrOn = a[1] || null; t = t.slice(0, a.index); }
    hideAt(0); m = /^(!{1,3})\s+/.exec(t); if (m) { mark = m[1].length; t = t.slice(m[0].length); }
    hideAt(1); m = /^(suggestion|request|issue):\s*/i.exec(t); if (m) { kind = m[1].toLowerCase(); kp = m[0]; t = t.slice(m[0].length); }
    hideAt(2); m = /^\[turnover (\d{4}-\d{2}-\d{2})\]\s*/.exec(t); if (m) { turn = m[1]; t = t.slice(m[0].length); }
    hideAt(3);
    t = t.trim(); if (!t && hid) return { text: '', date: date, mark: 0, level: 0, kind: 'note', suggestion: false, turn: null, addressed: false, addressedOn: null, readOnly: null, hidden: true, hraw: p }; // only "[hidden]" was typed: an empty hidden note, stored back as it was
    if (!t) return { text: p, date: date, mark: 0, level: rankLevel(p), kind: 'note', suggestion: false, turn: null, addressed: false, addressedOn: null, readOnly: null }; // only markers were typed ("Suggestion:", "[addressed]"): keep them as a plain note, never drop the text
    ro = card ? (isTurnover(t) ? 'turnover' : /^VIP\s+-\s/i.test(t) ? 'vip' : null) : null; // the card string also holds chunks the server joins in: read-only rows
    var o = { text: t, date: date, mark: mark, level: ro ? 0 : mark || rankLevel(t), kind: kind, kp: kp, suggestion: kind === 'suggestion', turn: turn, addressed: addr, addressedOn: addrOn, readOnly: ro };
    if (hid) { o.hidden = true; o.hpos = hid.pos; o.hk = hid.raw; }
    return o;
  }
  function parseChunk(chunk, card, pend) {
    var hk = /^\[hidden\]\s*(?=\d{4}-\d{2}-\d{2}:)/i.exec(chunk), m = /^(\d{4}-\d{2}-\d{2}):\s*([\s\S]*)$/.exec(hk ? chunk.slice(hk[0].length) : chunk), date = m ? m[1] : pend || null, out = [];
    if (!m) hk = null; // v7: "[hidden] 2026-10-10: ..." hides every note of the chunk; the marker is written back before the date
    (m ? m[2] : chunk).split(' | ').forEach(function (p) { p = p.trim(); if (!p) return; var n = noteOf(p, date, card); if (n && hk && !n.hidden) { n.hidden = true; n.hpos = -1; n.hk = hk[0]; } if (n) out.push(n); });
    if (card && out.some(function (n) { return n.readOnly === 'turnover'; })) out.forEach(function (n) { n.readOnly = 'turnover'; n.level = 0; }); // every piece of a turnover-report chunk is from the report
    return { date: date, notes: out, lone: !!m && !out.length };
  }
  // The chunks in order. A date typed alone on its line ("2026-01-02:" then the note on the next line) dates the next undated chunk, so the date is not lost.
  // A lone date nothing consumes (the next chunk is dated or lone too, or none follows; in the card string a " || " boundary also ends it) stays as a plain note, so it is stored back byte for byte.
  function parseChunks(text, card) {
    var pend = null, pg = null, raw = '', out = [];
    var flush = function () { if (pg) { pg.notes = [{ text: raw, date: null, mark: 0, level: 0, kind: 'note', suggestion: false, turn: null, addressed: false, addressedOn: null, readOnly: null }]; pg.lone = false; } pg = null; pend = null; };
    String(text == null ? '' : text).split(' || ').forEach(function (seg) {
      if (card) flush();
      seg.split(/\r\n|\r|\n/).forEach(function (c) {
        var g = parseChunk(c, card, pend);
        if (g.lone) { flush(); pend = g.date; pg = g; raw = c.trim(); }
        else if (g.notes.length) { if (/^\d{4}-\d{2}-\d{2}:/.test(c)) flush(); else { pg = null; pend = null; } }
        out.push(g);
      });
    });
    flush();
    return out;
  }
  // Notes in stored order; i is the stored position (the id the edit helpers take). opts.card flags the server-joined read-only chunks.
  function parseNoteList(text, opts) {
    var out = [], card = !!(opts && opts.card);
    if (!text) return out;
    parseChunks(text, card).forEach(function (g) { g.notes.forEach(function (n) { n.i = out.length; out.push(n); }); });
    return out;
  }
  function noteCmp(a, b) {
    if (a.addressed !== b.addressed) return a.addressed ? 1 : -1;
    if (!a.addressed && a.level !== b.level) return b.level - a.level;
    var da = a.date || '', db = b.date || '';
    if (da !== db) return !da ? 1 : !db ? -1 : da < db ? 1 : -1;
    if (a.addressed) { var oa = a.addressedOn || '', ob = b.addressedOn || ''; if (oa !== ob) return oa < ob ? 1 : -1; }
    return a.i - b.i;
  }
  // Open notes: level 3 to 0, newest first, undated last, ties in stored order. Addressed notes after all of them, newest first.
  function sortNotes(list) { return (list || []).slice().sort(noteCmp); }
  function noteKind(n) { return NOTE_KINDS.indexOf(n && n.kind) >= 0 ? n.kind : n && n.suggestion ? 'suggestion' : 'note'; }
  // The kind word as stored: "Request: ", "Suggestion: ", "Issue: " (a note with no word is a Note). A stored prefix is written back exactly as it was read (parse keeps it, notesEdit carries it) until the kind is changed.
  function kindPrefix(n) { var k = noteKind(n); return k === 'note' ? '' : n.kp && n.kp.toLowerCase().indexOf(k + ':') === 0 ? n.kp : k.charAt(0).toUpperCase() + k.slice(1) + ': '; }
  function noteLine(n) {
    if (n.hidden && n.hraw != null) return (n.date ? n.date + ': ' : '') + n.hraw;
    var h = function (pos) { return n.hidden && (n.hpos || 0) === pos ? n.hk || '[hidden] ' : ''; }; // v7: the [hidden] marker goes back where it was read (a new hidden note: first)
    return h(-1) + (n.date ? n.date + ': ' : '') + h(0) + (n.mark ? NOTE_MARKS[n.mark] + ' ' : '') + h(1) + kindPrefix(n) + h(2) + (n.turn ? '[turnover ' + n.turn + '] ' : '') + h(3) + n.text + (n.addressed ? ' [addressed' + (n.addressedOn ? ' ' + n.addressedOn : '') + ']' : '');
  }
  function serializeNotes(list) { return (list || []).map(noteLine).join(' || '); }
  // What a person typed, made safe to store: "|" becomes "/", line breaks a space, trimmed, 600 characters (cap: a stored longer note keeps its own length when it is edited).
  // keep: the text was not edited, so it is stored as it is (a stored "AC|fan" stays "AC|fan").
  function noteInput(o, cap, keep) {
    o = o || {};
    var t = String(o.text == null ? '' : o.text);
    if (!keep) t = t.replace(/[\r\n]+/g, ' ').replace(/\|/g, '/').replace(/\[addressed/gi, '(addressed').replace(/\[turnover/gi, '(turnover');
    t = t.trim(); cap = cap > NOTE_MAX ? cap : NOTE_MAX;
    var kind = noteKind(o); return { text: keep ? t : t.slice(0, cap).trim(), mark: Math.max(0, Math.min(3, o.mark | 0)), kind: kind, suggestion: kind === 'suggestion', turn: /^\d{4}-\d{2}-\d{2}$/.test(o.turn || '') ? o.turn : null, date: o.date || null, addressed: !!o.addressed, addressedOn: o.addressed ? o.addressedOn || null : null };
  }
  // The longest an edited note may be: 600, or its own length when it was stored longer (never cut without the person editing it).
  function noteCap(n) { return Math.max(NOTE_MAX, n && n.text ? n.text.length : 0); }
  function noteFull(inp, today) { var n = noteInput(inp); if (n.addressed && !n.addressedOn) n.addressedOn = today || null; return n; }
  function notesAdd(stored, inp, today) {
    var n = noteFull(inp, today); if (!n.text) return String(stored || '');
    if (!n.date) n.date = today || null;
    var l = parseNoteList(stored); l.push(n); return serializeNotes(l);
  }
  // The same string comes back when the note is unchanged (nothing to write); a missing index changes nothing.
  function notesEdit(stored, i, inp, today) {
    var l = parseNoteList(stored), old = l[i]; if (!old) return String(stored || '');
    inp = inp || {};
    // Compare what the sheet holds with the stored note BEFORE any cleaning: nothing changed means the stored string is returned untouched.
    var txt = String(inp.text == null ? '' : inp.text), edited = txt.trim() !== old.text, mk = Math.max(0, Math.min(3, inp.mark | 0));
    if (!edited && noteKind(inp) === noteKind(old) && mk === old.mark && (inp.date || null) === (old.date || null) && !!inp.addressed === old.addressed && (!inp.addressed || !inp.addressedOn || inp.addressedOn === old.addressedOn)) return String(stored || '');
    var n = noteInput(inp, noteCap(old), !edited); if (!n.text) return String(stored || '');
    if (noteKind(inp) === noteKind(old)) n.kp = old.kp; // the kind did not change: "request:towels" stays as typed
    n.turn = old.turn; // a marked cleaning-report note stays linked to its report
    if (old.hidden) { n.hidden = true; n.hpos = old.hpos; n.hk = old.hk; } // v7: an edit keeps a [hidden] note hidden from the staff roles
    if (n.addressed && old.addressed && !n.addressedOn) n.addressedOn = old.addressedOn; // still addressed: a bare [addressed] stays bare, only ticking it now stamps today
    else if (n.addressed && !old.addressed && !n.addressedOn) n.addressedOn = today || null;
    if (noteLine(old) === noteLine(n)) return String(stored || '');
    l[i] = n; return serializeNotes(l);
  }
  function notesDelete(stored, i) { var l = parseNoteList(stored); if (!l[i]) return String(stored || ''); l.splice(i, 1); return serializeNotes(l); }
  function notesRoom(stored) { var used = String(stored || '').length; return { used: used, left: NOTES_MAX - used, warn: used >= NOTES_WARN, over: used > NOTES_MAX }; }
  // "8 on file · 1 marked !!! · 1 open suggestion" for Add guest details; zero parts are left out; null when there are no notes.
  function notesSummary(text) {
    var l = parseNoteList(text); if (!l.length) return null;
    var hi = l.filter(function (n) { return !n.addressed && n.level === 3; }).length, sg = l.filter(function (n) { return !n.addressed && n.suggestion; }).length, s = [l.length + ' on file'];
    if (hi) s.push(hi + ' marked !!!');
    if (sg) s.push(sg + ' open ' + (sg === 1 ? 'suggestion' : 'suggestions'));
    return s.join(' · ');
  }
  function noteDateLabel(iso) { return iso ? dayLabel(iso) + ' ' + String(iso).slice(0, 4) : ''; }
  // ---- s131: cleaning-report rows (read-only, from the server-joined card string) and the marker note an owner or admin saves for one ----------
  // A marker is a stored note "YYYY-MM-DD: ! Issue: [turnover YYYY-MM-DD] <the cleaner's words> [addressed ...]". It carries the importance, the kind and Addressed;
  // the cleaner's words are copied unchanged. The raw row is hidden wherever a marker for the same date and the same words exists.
  function turnBody(t) { return String(t == null ? '' : t).replace(/^turnover report:\s*/i, '').trim(); }
  function turnKey(date, t) { return (date || '') + '|' + turnBody(t).replace(/\s+/g, ' ').toLowerCase(); }
  function turnCovered(list) { var have = {}; list.forEach(function (n) { if (n.turn) have[turnKey(n.turn, n.text)] = 1; }); return function (n) { return n.readOnly === 'turnover' && !!have[turnKey(n.date, n.text)]; }; }
  // The raw cleaning-report rows of a card string, in order: {date, body, k, covered}. k counts the rows with the same date (the id the edit screen takes).
  function turnoverRows(card) {
    var list = parseNoteList(card, { card: true }), cov = turnCovered(list), count = {}, out = [];
    list.forEach(function (n) { if (n.readOnly !== 'turnover' || !n.date) return; var k = count[n.date] = (count[n.date] || 0) + 1; out.push({ date: n.date, body: turnBody(n.text), k: k - 1, covered: cov(n), addressed: n.addressed }); });
    return out;
  }
  // Add a marker note for a cleaning-report row. The cleaner's words go in as they are (never cleaned or cut).
  function notesAddTurn(stored, inp, today) {
    var n = noteInput(inp, NOTE_MAX, true); if (!n.text || !n.turn) return String(stored || '');
    n.text = turnBody(n.text); if (!n.date) n.date = n.turn;
    if (n.addressed && !n.addressedOn) n.addressedOn = today || null;
    var l = parseNoteList(stored); l.push(n); return serializeNotes(l);
  }
  // The card list: sorted; the first 4 unless open. A long note may be clamped to 3 lines, so a short list still gets the button then.
  function notesView(text, open, role) { // v7: role keeps [hidden] notes from the staff roles (no role: hidden notes are left out)
    var all = parseNoteList(text, { card: true }), hid = turnCovered(all); all = sortNotes(all.filter(function (n) { return !hid(n) && noteVisible(n, role) && !(n.hidden && !n.text); })); var clamped = all.some(function (n) { return n.text.length > NOTE_CLAMP_CHARS; });
    return { all: all, shown: open ? all : all.slice(0, NOTE_SHOW), total: all.length, button: all.length > NOTE_SHOW || clamped, open: !!open };
  }
  // s115: the points that matter, strongest first (level 3, 2), then ONE turnover report (the newest); addressed notes never.
  function keyPoints(text) {
    var out = [], tr = null;
    parseNoteList(text).forEach(function (n, i) {
      if (n.addressed) return;
      var o = { p: n.text, rank: n.level === 3 ? 0 : n.level === 2 ? 1 : 2, i: i, d: n.date || '' };
      if (isTurnover(n.text)) { if (!tr || o.d > tr.d) tr = o; return; }
      if (n.level >= 2) out.push(o);
    });
    if (tr) { tr.t = 1; out.push(tr); }
    return out.sort(function (a, b) { return (a.t ? 1.5 : a.rank) - (b.t ? 1.5 : b.rank) || a.i - b.i; });
  }
  function pointPriority(p) { for (var i = 0; i < PRIORITY.length; i++) if (PRIORITY[i][0].test(p)) return PRIORITY[i][1]; return 4; }
  // Older shape kept for its callers and tests: one group per chunk, strongest keyword first. Built on the same parser, so the two cannot disagree.
  function parseNotes(text) {
    if (!text) return [];
    return parseChunks(text, false).map(function (g) {
      return { date: g.date, points: g.notes.map(function (n, i) { return { p: n.text, rank: pointPriority(n.text), i: i }; }).sort(function (a, b) { return a.rank - b.rank || a.i - b.i; }).map(function (x) { return { p: x.p, rank: x.rank }; }) };
    }).filter(function (g) { return g.points.length; });
  }
  // Returning pill text, or null when the guest is unknown or on a first stay.
  function returningLabel(g, compact) {
    if (!g || g.repeat !== true) return null;
    var tail = g.stay_count ? ' · ' + ordinal(g.stay_count) + ' stay' : '';
    return (compact ? 'Returning' : 'Returning guest') + tail;
  }
  // s95 tiers: chip text from staff_home_v1 current_guest/next_guest.tier or guests.tier; null (nothing drawn) for null or any value we do not know.
  function tierLabel(t) { return t === 'returning' ? 'Returning' : t === 'regular' ? 'Regular' : t === 'vip' ? 'VIP' : null; }
  // The benefits line the server wrote (guest_tier_line_v1); only shown with a known tier.
  function tierLine(g) { return g && tierLabel(g.tier) && typeof g.tier_line === 'string' && g.tier_line.trim() ? g.tier_line.trim() : null; }
  // s95: the three tier pieces of a guest card as markup. The older "Returning · Nth stay" pill is only the fallback when there is no tier line, so the tier shows once.
  function tierParts(g, compact, pill) {
    var l = tierLabel(g && g.tier), line = tierLine(g), ret = l || line ? null : returningLabel(g, compact);
    return { chip: l ? pill('tier-' + g.tier, g.tier === 'vip' ? 'star' : 'repeat', l) : '', line: line ? '<p class="sub T_line T_' + g.tier + '">' + esc(line) + '</p>' : '', ret: ret ? pill('tier-returning', 'repeat', ret) : '' };
  }
  // s105 SPEC-46: the ribbon at the top of a Today card for a returning, regular or VIP guest; null for a first stay or an unknown tier. One map (tier -> words, glyph); the stay ordinal is optional.
  var RIBBON = { returning: ['Welcome back', 'repeat'], regular: ['Regular guest', 'sparkles'], vip: ['VIP guest', 'star'] };
  function tierRibbon(g) {
    var t = g && g.tier, r = Object.prototype.hasOwnProperty.call(RIBBON, t) ? RIBBON[t] : null; if (!r) return null;
    var n = g.stay_count > 0 ? Math.round(+g.stay_count) : 0;
    return { tier: t, icon: r[1], text: r[0] + (n > 1 ? ' · ' + ordinal(n) + ' stay' : '') };
  }
  // s110: one tag per guest tier with its own glyph and the ordinal of THIS stay (stay_count includes the current stay; tiers count completed stays, so "4th stay" never reads as 4 done). First stay only when the data says so
  // (tier first, repeat false, or one stay); an unknown tier with no count and no repeat flag gives null, never a guessed label.
  var BADGE = { first: ['First stay', 'sprout'], returning: ['Returning', 'repeat'], regular: ['Regular', 'star'], vip: ['VIP', 'crown'] };
  function tierBadge(g) {
    if (!g) return null;
    var n = Math.round(+g.stay_count); n = n > 0 ? n : 0;
    var t = Object.prototype.hasOwnProperty.call(BADGE, g.tier) ? g.tier : null;
    // s119: the stay number is derived once and wins over a stale tier or a repeat flag, so the chip can never say first stay and returning together.
    if (t === 'first' && n > 1) t = null;
    if (!t) {
      if (n > 1 || (g.repeat === true && !n)) t = 'returning';
      else if (g.repeat === false || (n === 1 && g.repeat !== true) || g.tier === 'first') t = 'first';
      else return null;
    }
    var first = t === 'first', c = first ? 1 : n, tail = !c || (!first && c === 1) ? '' : (t === 'returning' ? ordinal(c) + ' stay' : c + ' stays'); // one stay under a non-first tier: the word alone, never '1st stay'
    return { tier: t, icon: BADGE[t][1], word: BADGE[t][0], count: c || null, text: first ? 'First stay' : BADGE[t][0] + (tail ? ' · ' + tail : '') };
  }
  // s119: the staying line. g.staying = { names, source, suggestion, version } from staff_home_v1; absent (older server) gives null and the card draws nothing new.
  // names and suggestion are comma-separated text (an array is accepted); the result lists are trimmed, de-duplicated and capped.
  var STAY_MAX = 300, STAY_NAME_MAX = 60, STAY_COUNT_MAX = 8;
  function stayNames(v) {
    var a = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[,;\n]/) : [], seen = {}, out = [];
    a.forEach(function (x) { x = String(x == null ? '' : x).replace(/\s+/g, ' ').trim(); var k = x.toLowerCase(); if (x && !seen[k]) { seen[k] = 1; out.push(x); } });
    return out;
  }
  // Plain message when the typed names would not fit (8 names, 60 characters each, 300 joined with ', '); null when fine. Nothing is cut silently.
  function stayNamesProblem(names) {
    if (names.length > STAY_COUNT_MAX) return 'Up to ' + STAY_COUNT_MAX + ' names can be saved. Please remove some.';
    if (names.some(function (x) { return x.length > STAY_NAME_MAX; })) return 'Each name can be up to ' + STAY_NAME_MAX + ' characters.';
    return names.join(', ').length > STAY_MAX ? 'Names can be up to ' + STAY_MAX + ' characters. Please shorten the list.' : null;
  }
  // Roles that may write who is staying (submit_cleaning permission); the others see the names read-only.
  function canEditStaying(role) { return role === 'owner' || role === 'admin' || role === 'inspector' || role === 'cleaner'; }
  // The calm line for each answer the server can give to a staying call (ok:false error text or RPC error); null = not one of ours.
  function stayErrorText(e) {
    var m = String((e && (e.error || e.message)) || ''), c = e && e.code;
    if (/no_pending_suggestion/.test(m)) return 'That suggestion is no longer there.';
    if (/names_too_long/.test(m)) return 'Names can be up to ' + STAY_MAX + ' characters.';
    if (/stay_not_found/.test(m) || c === 'P0002') return 'This stay is no longer on the calendar.';
    if (/names_contact/.test(m)) return 'Please leave phone numbers and e-mail addresses out. Type names only.';
    if (/idempotency_key_reused/.test(m)) return 'That did not go through. Please try saving again.';
    return null;
  }
  // s129 (D-390): the block fills itself from the guest record. main = the one highlighted name; others = typed names then the record's companions, no repeats, never main, never the booker;
  // bookerLine is set only when someone other than the booker stays. g.companions may be absent (older server): then only the booker and the typed names show.
  function stayingView(g, today) {
    if (!g || !g.uid || !g.staying || typeof g.staying !== 'object') return null;
    var st = g.staying, names = stayNames(st.names), sug = stayNames(st.suggestion), bk = stayNames([g.guest_name])[0] || '', bkKey = bk.toLowerCase();
    // 3.4.87 (owner 2026-12-15, "Dan Sahak · with Dan"): a name typed as one word that is the booker's first name is the booker, not a second guest
    var first1 = function (full) { var w = String(full || '').toLowerCase().split(' '); return w.length > 1 ? w[0] : null; }, bkFirst = first1(bk);
    var isBk = function (x) { var k = x.toLowerCase(); return k === bkKey || (!!bkFirst && k === bkFirst); };
    var inList = names.some(isBk);
    var comp = Array.isArray(g.companions) ? g.companions.map(function (x) { return x && x.name; }) : [], cn = stayNames(comp);
    // no booker name and nothing typed: the first companion on record is highlighted (mode other); 'empty' only when there is no name data at all
    var mode = !names.length && !bk ? (cn.length ? 'other' : 'empty') : !names.length || inList ? 'booker' : 'other';
    var main = mode === 'empty' ? null : mode === 'booker' ? bk : names.length ? names[0] : cn[0], seen = {};
    seen[(main || '').toLowerCase()] = 1; if (mode === 'other') seen[bkKey] = 1;
    var mFirst = first1(main), skip1 = {}; if (mFirst) skip1[mFirst] = 1; if (bkFirst && (mode === 'booker' || mode === 'other')) skip1[bkFirst] = 1; // a one-word first name of main or the booker is that person again
    var others = stayNames(names.concat(comp)).filter(function (x) { var k = x.toLowerCase(); if (seen[k] || (k.indexOf(' ') < 0 && skip1[k])) return false; seen[k] = 1; return true; });
    return { mode: mode, names: names, suggestion: sug, version: st.version == null ? null : st.version, tonight: !!today && g.checkin_date === today, uid: g.uid, booker: g.guest_name || 'Guest', main: main, others: others, bookerLine: mode === 'other' && bk ? bk : null };
  }
  // s105 SPEC-46 section 1: perks to give, from ONE map, cumulative by tier. phase 'arrival' = prepare before arrival, 'house' = what to give during the stay. opts.id: an ID is on file (the no-ID-again line needs it).
  // At most 4 lines: over that, the ID line goes first, then the last ones. No prices, no discounts, no exclamation marks.
  var PERKS = {
    id: ['No need to ask for ID again, one is on file', 'returning', 'arrival'],
    std: ['Returning-guest freebie: 1 chocolate and 2 extra bottles of water', 'returning', 'arrival'], // D-360 (owner 2026-11-08): returning, regular and VIP guests only; a first stay gets the standard amenities, no freebie
    early1: ['First hour of early check-in or late check-out free, if the calendar allows', 'returning', 'both', 'regular'],
    early2: ['Up to 2 hours early or late free, if the calendar allows', 'regular', 'both'],
    prefs: ['Set saved preferences before arrival (pillows, AC temperature)', 'regular', 'arrival'],
    note: ['Handwritten welcome note', 'vip', 'arrival'],
    refresh: ['Mid-stay refresh, any stay length', 'vip', 'house'],
    first: ['First call on the dates they ask about', 'vip', 'house']
  };
  var TIER_RANK = { first: 0, returning: 1, regular: 2, vip: 3 };
  function tierPerks(tier, opts) {
    var rk = TIER_RANK[tier] || 0; opts = opts || {}; // a first stay or an unknown tier gets no perk lines (D-360)
    var phase = opts.phase === 'house' ? 'house' : 'arrival', out = [];
    Object.keys(PERKS).forEach(function (k) {
      var p = PERKS[k], from = TIER_RANK[p[1]], upto = p[3] ? TIER_RANK[p[3]] : 9, ph = p[2];
      if (rk >= (from || 0) && rk < upto && (ph === 'both' || ph === phase) && (k !== 'id' || opts.id)) out.push({ k: k, text: p[0] });
    });
    while (out.length > 4) { var i = out.map(function (x) { return x.k; }).indexOf('id'); out.splice(i >= 0 ? i : out.length - 1, 1); }
    return out.map(function (x) { return x.text; });
  }
  // s111: the shared photo viewer's zoom maths (app.js Z_). Scale 1..5; double-tap toggles 1 <-> 2.5; zoomAt keeps the point under the finger still and the photo
  // inside its box (pan limited to the overflow, (s - 1) * size / 2 each way). w/h unknown (0) = no pan.
  var ZOOM_MAX = 5, ZOOM_TAP = 2.5;
  function zoomClamp(s) { s = Number(s); return !(s > 1) ? 1 : s > ZOOM_MAX ? ZOOM_MAX : s; }
  function zoomStep(s, dir) { return zoomClamp(dir > 0 ? s * 1.5 : s / 1.5); }
  function zoomToggle(s) { return s > 1.01 ? 1 : ZOOM_TAP; }
  function zoomPan(z, w, h) {
    var mx = Math.max(0, (z.s - 1) * (Number(w) || 0) / 2), my = Math.max(0, (z.s - 1) * (Number(h) || 0) / 2);
    return { s: z.s, x: Math.max(-mx, Math.min(mx, Number(z.x) || 0)), y: Math.max(-my, Math.min(my, Number(z.y) || 0)) };
  }
  // cx, cy: the zoom point measured from the box centre (px)
  function zoomAt(z, s1, cx, cy, w, h) {
    var s = zoomClamp(s1), k = s / (z.s || 1), x = (cx || 0) - ((cx || 0) - (z.x || 0)) * k, y = (cy || 0) - ((cy || 0) - (z.y || 0)) * k;
    return zoomPan({ s: s, x: s === 1 ? 0 : x, y: s === 1 ? 0 : y }, w, h);
  }
  // s111: the Today "Guest tiers" card. The rule per tier (D-360 thresholds) and every perk the tier gets, arrival and house together, no ID line (it depends on the guest).
  // s113: the D-360 thresholds in ONE place. stays counts the current stay; nights is the guest's total nights where the payload has it (total_nights).
  // The guide's rule lines and the progress line under a guest's badge both come from here.
  var TIER_RULES = { returning: { stays: 2 }, regular: { stays: 4, nights: 10 }, vip: { stays: 7, nights: 20 } };
  var TIER_ORDER = ['first', 'returning', 'regular', 'vip'], TIER_WORD = { first: 'First stay', returning: 'Returning', regular: 'Regular', vip: 'VIP' };
  function tierRule(t) {
    var r = TIER_RULES[t]; if (!r) return '1st stay. The standard amenities.';
    return r.nights ? r.stays + ' or more stays, or ' + r.nights + ' or more nights.' : 'From the ' + ordinal(r.stays) + ' stay.';
  }
  function tierWhen(t) { var r = TIER_RULES[t]; return !r ? '1st stay' : r.nights ? r.stays + ' stays or ' + r.nights + ' nights' : 'from the ' + ordinal(r.stays) + ' stay'; }
  // the tier the counts reach (the server decides the real tier; this is for the progress line and its tests)
  function tierFromCounts(stays, nights) {
    var s = Math.round(+stays) || 0, n = nights == null || nights === '' || !isFinite(+nights) ? null : +nights, out = 'first';
    ['returning', 'regular', 'vip'].forEach(function (t) { var r = TIER_RULES[t]; if (s >= r.stays || (r.nights && n != null && n >= r.nights)) out = t; });
    return out;
  }
  // "Returning · 2 more stays to Regular (4 stays or 10 nights)". Tier from CS.tierBadge (the server's tier, or what the count says); nights only where the guest record has a total.
  function tierProgress(g) {
    var b = tierBadge(g); if (!b) return null;
    var t = b.tier, s = Math.round(+(g && g.stay_count)) || (t === 'first' ? 1 : 0), n = g && g.total_nights != null && isFinite(+g.total_nights) ? Math.round(+g.total_nights) : null;
    // the badge right above already names the tier, so the line starts with what comes next
    if (t === 'vip') return 'Top tier';
    if (t === 'first') return null; // s119 v4 B1: the chip says First stay and nothing repeats or contradicts it
    var next = TIER_ORDER[TIER_ORDER.indexOf(t) + 1], r = TIER_RULES[next], left = Math.max(1, r.stays - s), nl = n != null && r.nights ? Math.max(1, r.nights - n) : null;
    if (!s) return 'Next: ' + TIER_WORD[next] + ' (' + tierWhen(next) + ')'; // no stay count sent: never guess how many are left
    return left + ' more ' + (left === 1 ? 'stay' : 'stays') + (nl != null ? ' or ' + nl + ' more ' + (nl === 1 ? 'night' : 'nights') : '') + ' to ' + TIER_WORD[next] + ' (' + tierWhen(next) + ')';
  }
  function tierGuide() {
    return ['first', 'returning', 'regular', 'vip'].map(function (t) {
      var b = tierBadge({ tier: t }), seen = {}, perks = tierPerks(t, { phase: 'arrival' }).concat(tierPerks(t, { phase: 'house' })).filter(function (p) { if (seen[p]) return false; seen[p] = 1; return true; });
      return { tier: t, icon: b.icon, word: b.word, rule: tierRule(t), when: tierWhen(t), perks: perks };
    });
  }
  // s111: Phone check (app.js PC_). Run once per device (key cs_phone_check, version bumped when a check is added); each probe result maps to a row:
  // 'ok' | 'tap' (needs a tap, fix: true when Fix all can do it here, steps when the person must go elsewhere) | 'no' (not possible here). A row is OK only from a real probe.
  var PHONE_CHECK_KEY = 'cs_phone_check', PHONE_CHECK_VER = 1, PHONE_FIX_ORDER = ['alerts', 'storage', 'install', 'camera', 'update'];
  var IOS_A2HS = ['Open this page in Safari.', 'Tap Share (the square with an arrow pointing up).', 'Scroll down and tap Add to Home Screen, then Add.', 'Open Cascade Staff from your Home Screen.'];
  function phoneCheckRead(ls) { try { var v = ls ? JSON.parse(ls.getItem(PHONE_CHECK_KEY) || 'null') : null; return v && typeof v === 'object' ? v : null; } catch (e) { return null; } }
  function phoneCheckDue(ls) { var v = phoneCheckRead(ls); return !(v && Number(v.v) >= PHONE_CHECK_VER); }
  // tried: the fixers Fix all already ran (added through addTried); kept until that row reads OK, so a browser that said no is not asked again
  function phoneCheckSave(ls, rows, addTried) {
    try {
      if (!ls) return true; rows = rows || [];
      var ok = {}; rows.forEach(function (r) { if (r.state === 'ok') ok[r.id] = 1; });
      var tried = phoneCheckTried(ls).concat(addTried || []).filter(function (x, i, a) { return PHONE_FIX_ORDER.indexOf(x) >= 0 && a.indexOf(x) === i && !ok[x]; });
      ls.setItem(PHONE_CHECK_KEY, JSON.stringify({ v: PHONE_CHECK_VER, at: Date.now(), need: rows.filter(function (r) { return r.state === 'tap'; }).length, open: rows.filter(function (r) { return r.state === 'tap' && r.fix; }).map(function (r) { return r.id; }), tried: tried }));
      return true;
    } catch (e) { return false; }
  }
  function phoneCheckTried(ls) { var v = phoneCheckRead(ls); return v && Array.isArray(v.tried) ? v.tried.filter(function (x) { return PHONE_FIX_ORDER.indexOf(x) >= 0; }) : []; }
  // A row whose fixer ran and that the browser answered without asking (soft: storage persist, an update with nothing waiting) is 'no', not a tap again.
  // It never makes a row OK: OK comes only from a real probe.
  function phoneCheckSettle(rows, tried) {
    tried = tried || [];
    return (rows || []).map(function (r) { return r.state === 'tap' && r.fix && r.soft && tried.indexOf(r.id) >= 0 ? Object.assign({}, r, { state: 'no', fix: false, steps: null, text: 'This browser decides this one.' }) : r; });
  }
  // s113: the last result in a few words for the Settings row: "All good", "2 need a tap", or not checked yet. An older save has no need count: its open list stands in.
  function phoneCheckSummary(ls) {
    var v = phoneCheckRead(ls); if (!v || !(Number(v.v) >= 1)) return 'Not checked on this phone yet';
    var n = typeof v.need === 'number' ? v.need : phoneCheckOpen(ls).length;
    return n ? n + (n === 1 ? ' needs a tap' : ' need a tap') : 'All good';
  }
  function phoneCheckOpen(ls) { var v = phoneCheckRead(ls); return v && Array.isArray(v.open) ? v.open.filter(function (x) { return PHONE_FIX_ORDER.indexOf(x) >= 0; }) : []; }
  function phoneBlockedSteps(ua) {
    ua = String(ua || '');
    if (/iphone|ipad|ipod/i.test(ua)) return ['Open Settings.', 'Tap Notifications, then Cascade Staff.', 'Turn on Allow Notifications.', 'Come back and tap I’ve turned it on.'];
    return ['Tap the icon left of the web address (or open the app info on the Home Screen icon).', 'Tap Permissions, then Notifications.', 'Choose Allow.', 'Come back and tap I’ve turned it on.'];
  }
  // p: { ua, alerts: { support, permission, subscribed }, install: { standalone, ios, canPrompt }, camera: { has, perm }, storage: { api, persisted }, update: { sw, controller, waiting, cacheOk }, trusted }
  function phoneCheckRows(p) {
    p = p || {}; var a = p.alerts || {}, i = p.install || {}, c = p.camera || {}, s = p.storage || {}, u = p.update || {}, rows = [];
    var row = function (id, title, state, text, extra) { rows.push(Object.assign({ id: id, title: title, state: state, text: text, fix: false, steps: null }, extra || {})); };
    if (a.support === 'unsupported' || !a.support) row('alerts', 'Alerts', 'no', 'This browser cannot show alerts from a web app.');
    else if (a.support === 'needs_install') row('alerts', 'Alerts', 'tap', 'On iPhone, alerts work only in the app opened from the Home Screen.', { steps: IOS_A2HS });
    else if (a.support === 'blocked') row('alerts', 'Alerts', 'tap', 'Notifications are blocked for this app. Only the phone settings can allow them again.', { steps: phoneBlockedSteps(p.ua) });
    else if (a.permission === 'granted' && a.subscribed === true) row('alerts', 'Alerts', 'ok', 'Alerts are on. Brownouts, water interruptions, rain and pay notices reach this phone.');
    else row('alerts', 'Alerts', 'tap', 'Alerts are off. One tap turns them on.', { fix: true });
    if (i.standalone) row('install', 'Installed as an app', 'ok', 'Cascade Staff opens as an app on this phone.');
    else if (i.ios) row('install', 'Installed as an app', 'tap', 'Add Cascade Staff to the Home Screen so it opens as an app.', { steps: IOS_A2HS });
    else if (i.canPrompt) row('install', 'Installed as an app', 'tap', 'One tap installs Cascade Staff on this phone.', { fix: true });
    else row('install', 'Installed as an app', 'tap', 'Install it from the browser menu.', { steps: ['Open the browser menu (three dots).', 'Tap Install app or Add to Home screen.', 'Open Cascade Staff from your Home Screen.'] });
    if (!c.has) row('camera', 'Camera', 'no', 'No camera is available here for meter photos and receipts.');
    else if (c.perm === 'granted') row('camera', 'Camera', 'ok', 'The camera is allowed for meter photos and receipts.');
    else if (c.perm === 'denied') row('camera', 'Camera', 'tap', 'The camera is blocked for this app.', { steps: /iphone|ipad|ipod/i.test(String(p.ua || '')) ? ['Open Settings, then Safari, then Camera.', 'Choose Allow.'] : ['Tap the icon left of the web address.', 'Tap Permissions, then Camera, then Allow.'] });
    else if (c.perm === 'prompt') row('camera', 'Camera', 'tap', 'The camera has not been allowed yet. One tap asks once.', { fix: true });
    else row('camera', 'Camera', 'no', 'This phone asks for the camera when you take the first photo. Allow it then.');
    if (!s.api) row('storage', 'Storage kept', 'no', 'This browser does not say whether it keeps the app data.');
    else if (s.persisted === true) row('storage', 'Storage kept', 'ok', 'The phone keeps the app data, so drafts and sign-in are not cleared to save space.');
    else row('storage', 'Storage kept', 'tap', 'The phone may clear the app data to save space. One tap asks to keep it.', { fix: true, soft: true });
    if (!u.sw) row('update', 'Up to date', 'no', 'This browser cannot keep the app ready offline.');
    else if (u.controller && !u.waiting && u.cacheOk === true) row('update', 'Up to date', 'ok', 'This is the latest version, ready to work offline.');
    else row('update', 'Up to date', 'tap', u.waiting ? 'A newer version is ready. One tap loads it.' : 'The app is not fully ready offline yet. One tap loads the latest version.', { fix: true, soft: !u.waiting });
    if (p.trusted) row('trust', 'Trusted device', 'ok', 'This phone keeps you signed in (Trust this device is on).');
    else row('trust', 'Trusted device', 'tap', 'Trust this device is off, so you sign in again after the app is closed. That is right for a shared phone.', { steps: ['To change it: sign out, then turn on Trust this device when you sign in.'] });
    return rows;
  }
  function phoneFixPlan(rows) { var need = {}; (rows || []).forEach(function (r) { if (r.state === 'tap' && r.fix) need[r.id] = 1; }); return PHONE_FIX_ORDER.filter(function (id) { return need[id]; }); }
  // s96 SPEC-47: the notes that matter (rank 0 incident/complaint, 1 special request): the strongest one first, and how many other notes there are.
  function keyNote(text) {
    var n = parseNoteList(text).filter(function (x) { return !x.addressed; }).length, key = keyPoints(text)[0];
    return key ? { p: key.p, rank: key.rank, mark: key.rank === 0 ? '!!!' : '!!', more: n - 1 } : null; // s130: the level mark takes the place of the Important:/Request: labels
  }
  // s96 SPEC-47: topics a guest asked about (card key `notable`, topic keys only), in plain words; absent or empty gives null, max 3, the third after a dot
  var TOPIC_LABELS = { directions: 'directions', links: 'links', wifi: 'Wi-Fi', brownout: 'brownout', guest_count: 'guest count', early_checkin: 'early check-in', late_checkout: 'late check-out', parking: 'parking', pets: 'pets', id: 'ID', complaint: 'a concern' };
  // s97 SPEC-47b: where to put the stored ID photo inside a square face frame so the face box fills it. box = {x,y,w,h} normalised 0-1 in the STORED
  // (unrotated) frame; rot = clockwise degrees the photo is shown at. Returns the unrotated <img> size and top-left (px, in the frame) to be turned by
  // CSS rotate(rot) about its own centre. No box (null, src 'none', bad numbers) = the fallback: 2.2x the cover scale around 22% / 45% of the UPRIGHT image.
  // opts (3.4.70, owner: "enlarge guest photo a little and optimize its position"): fill = share of the frame the face box takes (default 1, the old tight crop);
  // eye = where the face centre sits down the frame (default 0.5). The Today face uses fill 0.7, eye 0.52: room around the face, a little more above it for hair (the box runs forehead to chin).
  function faceFrame(box, imgW, imgH, rot, frame, opts) {
    var W = Number(imgW), H = Number(imgH), F = Number(frame), d = ((Number(rot) || 0) % 360 + 360) % 360;
    var fill = opts && opts.fill > 0 && opts.fill <= 1 ? opts.fill : 1, eye = opts && opts.eye > 0 && opts.eye < 1 ? opts.eye : 0.5;
    if (!(W > 0) || !(H > 0) || !(F > 0) || d % 90) return null;
    var ok = box && box.src !== 'none' && ['x', 'y', 'w', 'h'].every(function (k) { return typeof box[k] === 'number' && isFinite(box[k]); }) && box.w > 0 && box.h > 0;
    var tw = d === 90 || d === 270 ? H : W, th = d === 90 || d === 270 ? W : H, cover = F / Math.min(tw, th), s, cx, cy;
    if (ok) {
      var b = d === 90 ? { x: 1 - box.y - box.h, y: box.x, w: box.h, h: box.w } : d === 180 ? { x: 1 - box.x - box.w, y: 1 - box.y - box.h, w: box.w, h: box.h } : d === 270 ? { x: box.y, y: 1 - box.x - box.w, w: box.h, h: box.w } : box;
      s = Math.max(fill * F / Math.max(box.w * W, box.h * H), cover); cx = b.x + b.w / 2; cy = b.y + b.h / 2;
    } else { s = 2.2 * cover; cx = 0.22; cy = 0.45; }
    var ox = Math.min(0, Math.max(F - tw * s, F / 2 - cx * tw * s)), oy = Math.min(0, Math.max(F - th * s, (ok ? eye : 0.5) * F - cy * th * s)); // keep the frame covered
    var w = W * s, h = H * s; // the turned image's box is (ox, oy, tw*s, th*s); the unturned one shares its centre
    return { scale: s, w: w, h: h, left: ox + tw * s / 2 - w / 2, top: oy + th * s / 2 - h / 2, fallback: !ok };
  }
  // 3.11.5: the face alone. id-face-locate stores the face with 35% added on every side (its PAD), so that box reaches past the portrait into the print beside it. This takes the margin off again
  // and keeps 92% of the face: a frame drawn round it stays inside the portrait. A side that touches the edge of the photo lost part of its margin, so the face is measured from the other side.
  // null (the caller draws initials, never the ID) when there is no box or its shape in the photo is no face: more than twice as long as it is wide, or the other way round.
  // 3.11.20 (owner, 27 Dec): a face that is a very small part of the photo (a profile picture of a view, not an ID) is a blur when it fills the frame. Then the whole photo is shown, as close to the
  // face as the edges allow. The found box (with its margin) is under 10% of the photo in width and height; the portrait on an ID is far larger. null: not such a face.
  function faceWide(box) {
    if (!box || box.src === 'none' || !(box.w > 0 && box.w < 0.1) || !(box.h > 0 && box.h < 0.1)) return null;
    return { x: box.x + box.w / 2 - 0.5, y: box.y + box.h / 2 - 0.5, w: 1, h: 1, src: 'v' };
  }
  function faceCore(box, imgW, imgH) {
    var W = Number(imgW), H = Number(imgH), PAD = 0.35, KEEP = 0.92;
    if (!(W > 0) || !(H > 0) || !box || box.src === 'none' || !['x', 'y', 'w', 'h'].every(function (k) { return typeof box[k] === 'number' && isFinite(box[k]); }) || !(box.w > 0) || !(box.h > 0)) return null;
    var side = function (a, len) {
      var lo = a <= 0.0005, hi = a + len >= 0.9995, n = len / (lo === hi ? 1 + 2 * PAD : 1 + 1.5 * PAD), c = lo === hi ? a + len / 2 : lo ? a + len - (PAD + 0.5) * n : a + (PAD + 0.5) * n;
      return { c: c, n: n };
    }, x = side(box.x, box.w), y = side(box.y, box.h), r = x.n * W / (y.n * H);
    if (r > 2 || r < 0.5) return null;
    return { x: x.c - x.n * KEEP / 2, y: y.c - y.n * KEEP / 2, w: x.n * KEEP, h: y.n * KEEP, src: 'v' };
  }
  // s127: today_bills_v1 to what the Today bills card draws. null (nothing drawn) for anything that is not the contract shape; a missing peso is null, never 0.
  function billsToday(raw) {
    var o = function (v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : null; }, n = function (v) { if (v === null || v === undefined || v === '') return null; v = Number(v); return isFinite(v) ? v : null; };
    var r = o(raw), e = r && o(r.electric), w = r && o(r.water); if (!e || !w || !/^\d{4}-\d{2}-\d{2}/.test(String(r.since || ''))) return null;
    var t = Date.parse(r.last_reading_at), last = isFinite(t) ? new Date(t + 8 * 3600000).toISOString().slice(0, 10) : '';
    if (n(e.kwh) == null || n(w.php) == null || n(w.m3) == null) return null;
    var day = function (v) { return /^\d{4}-\d{2}-\d{2}/.test(String(v || '')) ? String(v).slice(0, 10) : ''; }, mon = function (v) { v = String(v == null ? '' : v).trim(); return v && v.length <= 20 ? v : ''; }; // s131: the keys the meter-cycle release adds; a payload without them draws as before
    return { since: String(r.since).slice(0, 10), waterSince: day(r.water_since), waiting: mon(r.waiting_for), waterWaiting: mon(r.water_waiting_for), canPayList: r.can_pay_list === true ? true : r.can_pay_list === false ? false : null, checkBills: r.check_bills === true,
      last: last, ePhp: n(e.php), eKwh: n(e.kwh), wPhp: n(w.php), wM3: n(w.m3), due: (Array.isArray(r.due) ? r.due : []).map(billEntry).filter(Boolean),
      // s143: the keys the Money release adds (cycle_from, cycle_from_assumed, next_reading, last_bill per meter; last_paid). A payload without them has v2 false and draws as before.
      meters: { electric: billMeter(e), water: billMeter(w) }, lastPaid: billLastPaid(r.last_paid), v2: !!(billDay(e.cycle_from) || billDay(w.cycle_from) || Array.isArray(r.last_paid)) };
  }
  function billDay(v) { return /^\d{4}-\d{2}-\d{2}/.test(String(v || '')) ? String(v).slice(0, 10) : ''; }
  function billNum(v) { if (v === null || v === undefined || v === '') return null; v = Number(v); return isFinite(v) ? v : null; }
  function billLastBill(x) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
    return { id: String(x.id || ''), period: String(x.period || ''), from: billDay(x.from), to: billDay(x.to), toAssumed: x.to_assumed === true, usage: billNum(x.usage), est: billNum(x.estimate_php), paid: billNum(x.paid_php),
      paidOn: billDay(x.paid_on), paidBy: String(x.paid_by_name || '').trim(), status: String(x.status || ''), hasProof: x.has_proof === true };
  }
  function billMeter(m) { return { from: billDay(m.cycle_from), fromAssumed: m.cycle_from_assumed === true, next: billDay(m.next_reading), last: billLastBill(m.last_bill) }; }
  function billLastPaid(a) {
    return (Array.isArray(a) ? a : []).filter(function (x) { return x && typeof x === 'object' && /^(electric|water|internet|netflix)$/.test(String(x.kind)); })
      .map(function (x) { return { kind: x.kind, period: String(x.period || ''), paid: billNum(x.paid_php), paidOn: billDay(x.paid_on) }; });
  }
  // s143: "21 Oct \u2013 21 Nov"; assumed marks an end date the app worked out itself: "21 Oct \u2013 ~21 Nov". Empty when either date is missing.
  function rangeLabel(from, to, assumed) { var f = billDay(from), t = billDay(to); return f && t ? dayLabel(f) + ' \u2013 ' + (assumed ? '~' : '') + dayLabel(t) : ''; }
  // s143: the LAST BILL line under a meter on the bills card: {range, tone 'ok'|'due', text}. Whole pesos (frames 1-3). Paid shows what was paid. An open bill is "To pay" with its range marked "· est." while its end date is assumed (frame 1);
  // when every last bill ends on an assumed date (the "Dates assumed" row is showing, frame 3) the range stays plain and the amount reads "<peso> est.". null draws nothing.
  function billLast(m, allAssumed) {
    var l = m && m.last; if (!l || l.status === 'skipped') return null;
    var range = rangeLabel(l.from, l.to, l.toAssumed); if (!range) return null;
    if (l.status === 'paid') return { range: range, tone: 'ok', text: '✓ Paid' + (l.paid == null ? '' : ' ' + billPeso(l.paid)) };
    var amt = l.est == null ? '' : billPeso(Math.round(l.est));
    if (allAssumed && l.toAssumed) return { range: range, tone: 'due', text: amt ? amt + ' est.' : '' };
    return { range: range + (l.toAssumed ? ' · est.' : ''), tone: 'due', text: amt ? 'To pay ' + amt : '' };
  }
  // s143: where each meter's cycle starts. null for an old payload (the card keeps its old since logic). same: both meters share one date and one assumed flag, so the card title carries it; else each column says its own.
  function billsCycle(b) {
    var E = b && b.meters && b.meters.electric, W = b && b.meters && b.meters.water; if (!b || !b.v2 || !E || !W || (!E.from && !W.from)) return null;
    var e = { from: E.from || b.since, assumed: E.fromAssumed }, w = { from: W.from || b.waterSince || b.since, assumed: W.fromAssumed };
    return { e: e, w: w, same: e.from === w.from && e.assumed === w.assumed };
  }
  function sinceWord(from, assumed) { return 'since ' + (assumed ? 'about ' : '') + dayLabel(from); }
  // s143: the state C row ("Dates assumed (the 21st)"): shown to those who may set the dates, when every meter that has a last bill ends it on an assumed date. Returns the sentence or ''.
  function billsAssumedKinds(b) { // the meters whose last bill ends on an assumed date, when that holds for every meter that has a last bill; else []
    if (!b || !b.v2 || !b.meters) return [];
    var ks = ['electric', 'water'].filter(function (k) { return billLast(b.meters[k]); });
    return ks.length && ks.every(function (k) { return b.meters[k].last.toAssumed; }) ? ks : [];
  }
  function billsAssumedRow(b, role) {
    if (!b || !b.v2 || b.canPayList === false || !billsMayPay(role)) return '';
    var ks = billsAssumedKinds(b); if (!ks.length) return '';
    var days = [], d; ks.forEach(function (k) { d = +b.meters[k].last.to.slice(8, 10); if (days.indexOf(d) < 0) days.push(d); });
    return 'Dates assumed (the ' + days.map(ordinal).join(' and ') + '). Type the real ones from the bills.';
  }
  // s143: a paid row leaves To pay (the server keeps only due and paying there); the paid ones that have no Last bill line (internet, subscription) show as one quiet line.
  // Returns {lead, items:[{emoji, word, month}]} or null. lead is the month when all share it.
  function billsPaidLine(b) {
    if (!b || !b.v2 || b.canPayList === false) return null;
    var open = {}; b.due.forEach(function (e) { open[e.kind] = 1; });
    var seen = {}, items = b.lastPaid.filter(function (x) { if (x.kind === 'electric' || x.kind === 'water' || open[x.kind] || seen[x.kind]) return false; seen[x.kind] = 1; return true; });
    if (!items.length) return null;
    var mon = function (p) { return /^\d{4}-\d{2}$/.test(p) ? MONTHS[+p.slice(5, 7) - 1] : ''; }, same = items.every(function (x) { return x.period === items[0].period; });
    return { lead: same ? mon(items[0].period) : '', items: items.map(function (x) { return { emoji: BILL_TILE[x.kind][0], word: BILL_LABEL[x.kind], month: same ? '' : mon(x.period).slice(0, 3) }; }) };
  }
  // s127: one bill of the To pay list on Today. Anything that is not the contract shape is dropped; a missing peso is null, never 0.
  var BILL_LABEL = { electric: 'Electricity', water: 'Water', internet: 'Internet', netflix: 'Subscription' }, BILL_TILE = { electric: ['⚡', 'e'], water: ['💧', 'w'], internet: ['🌐', 'n'], netflix: ['📺', 's'] };
  function billEntry(x) {
    if (!x || typeof x !== 'object' || !x.id || !BILL_TILE[x.kind] || !/^(due|paying|paid)$/.test(String(x.status))) return null;
    var n = function (v) { if (v === null || v === undefined || v === '') return null; v = Number(v); return isFinite(v) ? v : null; }, d = n(x.due_day), t = String(x.label == null ? '' : x.label).trim();
    return { id: String(x.id), kind: x.kind, label: t || BILL_LABEL[x.kind], period: String(x.period || ''), status: x.status, est: n(x.estimate_php), paid: n(x.paid_php), isEst: x.is_estimate === true, dueDay: d >= 1 && d <= 31 ? Math.round(d) : null,
      payingBy: String(x.paying_by_name || '').trim(), paidBy: String(x.paid_by_name || '').trim(), paidAt: String(x.paid_at || ''), canPay: x.can_pay === true,
      from: billDay(x.from), to: billDay(x.to), toAssumed: x.to_assumed === true, paidOn: billDay(x.paid_on), v2: 'to_assumed' in x || 'paid_on' in x }; // s143: the period the bill covers and the day it was paid (the old server sends neither)
  }
  function billPeso(v) { v = Number(v) || 0; return '₱' + v.toLocaleString('en-PH', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 }); }
  // What one To pay row says and does. ctx: {today, since, mayProof}. action: 'pay' (button), 'proof' (the row opens the screenshot) or '' (nothing to tap).
  function billRow(e, ctx) {
    var t = BILL_TILE[e.kind], r = { id: e.id, kind: e.kind, label: e.label, emoji: t[0], tile: t[1], status: e.status, amount: '', sub: '', action: '' };
    if (e.status === 'paid') {
      var day = e.paidOn || manilaDayOf(e.paidAt);
      r.sub = ['Paid ' + (e.paid == null ? '' : billPeso(e.paid)), day ? (day === (ctx && ctx.today) ? 'today' : dayLabel(day)) : '', e.paidBy].filter(Boolean).join(' · ');
      r.action = ctx && ctx.mayProof ? 'proof' : ''; return r;
    }
    r.amount = e.est == null ? '' : billPeso(e.v2 && e.isEst ? Math.round(e.est) : e.est); // s143: an estimate is a whole-peso figure, the same as its Last bill line
    if (e.status === 'paying') { r.sub = e.canPay ? 'You are paying this now' : (e.payingBy || 'Someone') + ' is paying this now'; r.action = e.canPay ? 'pay' : ''; return r; }
    if (e.v2) { // s143 (frame 1): meters say "Due 27th · estimate", the rest "November · due 28th"
      var late = e.dueDay && /^\d{4}-\d{2}$/.test(e.period) ? e.period + '-' + ('0' + e.dueDay).slice(-2) : ''; if (!(late && ctx && ctx.today && late < ctx.today)) late = ''; // figures check: a bill past its due day says so and since when
      var meter = e.kind === 'electric' || e.kind === 'water', mon = /^\d{4}-\d{2}$/.test(e.period) ? MONTHS[+e.period.slice(5, 7) - 1] : '';
      r.late = !!late;
      r.sub = (late ? [meter ? '' : mon, (meter ? 'Overdue' : 'overdue') + ' since ' + dayLabel(late), meter && e.isEst ? 'estimate' : ''] : meter ? [e.dueDay ? 'Due ' + ordinal(e.dueDay) : '', e.isEst ? 'estimate' : ''] : [mon, e.dueDay ? 'due ' + ordinal(e.dueDay) : '']).filter(Boolean).join(' · ');
      r.action = e.canPay ? 'pay' : ''; return r;
    }
    r.sub = [e.isEst && ctx && ctx.last ? 'est. to ' + dayLabel(ctx.last) : '', e.dueDay ? 'due ' + ordinal(e.dueDay) : ''].filter(Boolean).join(' · ');
    r.action = e.canPay ? 'pay' : ''; return r;
  }
  function billsMayPay(role) { return /^(owner|admin|finance)$/.test(role || ''); }
  function notableLine(g) {
    var n = g && Array.isArray(g.notable) ? g.notable : [], seen = {}, l = [];
    n.forEach(function (x) { var k = x && x.topic; if (l.length < 3 && typeof k === 'string' && Object.prototype.hasOwnProperty.call(TOPIC_LABELS, k) && !seen[k]) { seen[k] = 1; l.push(TOPIC_LABELS[k]); } });
    return l.length ? 'Asked about: ' + l.slice(0, 2).join(', ') + (l[2] ? ' · ' + l[2] : '') : null;
  }
  function earlierLine(g) {
    var e = (g && g.earlier_stays) || [];
    if (!e.length) return null;
    return 'Earlier stays: ' + e.map(function (s) { return monthShortYear(s.month) + (s.nights != null ? ' · ' + plural(s.nights, 'night') : ''); }).join(', ');
  }
  // Dec 18 (3.5.1): the booked or corrected count, 1 to 3, or null. The same rule as G_clampGuests on the guest page: a booked 4 reads 3 here and there.
  function bookedGuests(g) {
    var sy = g && g.staying && typeof g.staying === 'object' ? g.staying : null, n = null;
    [[sy, 'guest_count'], [g, 'guest_count'], [sy, 'booked_guests'], [g, 'booked_guests'], [g, 'num_guests'], [g, 'guests']].forEach(function (s) { var v = s[0] && s[0][s[1]]; if (n === null && typeof v === 'number' && Math.round(v) >= 1) n = Math.min(3, Math.round(v)); });
    return n;
  }
  // Dec 18 (3.5.1, owner: "2 guests" on the guest card, "1 guest" on Today, "1 of 1" beside the ID): ONE count for every place. The larger of the booked or corrected count and the names on record,
  // so a booking for 2 with one name typed reads 2 everywhere and the ID line says 1 of 2.
  function stayGuestCount(g, today, canContact) {
    var b = bookedGuests(g) || 0, sv = stayingView(g, today), named = sv && sv.main ? 1 + sv.others.length : 0;
    if (!named && canContact && g && Array.isArray(g.companions)) { var me = String(g.guest_name || '').trim().toLowerCase(), others = g.companions.filter(function (x) { return x && String(x.name || '').trim() && String(x.name || '').trim().toLowerCase() !== me; }); named = g.companions.length ? 1 + others.length : 0; } // guest_companions holds the main guest's own row too
    var n = Math.min(3, Math.max(b, named));
    return n >= 1 ? n : null;
  }
  // s79: "With: Ana, Ben (ID on file for 1 of 2)". Owner/admin only: the key is absent for cleaners, and so is the line.
  function companionsLine(g) {
    var c = g && g.companions;
    if (!Array.isArray(c) || !c.length) return null;
    var names = c.map(function (x) { return String((x && x.name) || '').trim(); }).filter(Boolean);
    if (!names.length) return null;
    var withId = c.filter(function (x) { return x && x.has_photo === true; }).length;
    var of = Math.max(c.length, bookedGuests(g) || 0); // Dec 18: a booking for 2 with one person on record reads 1 of 2, not 1 of 1
    return 'With: ' + names.join(', ') + ' (ID on file for ' + withId + ' of ' + of + ')';
  }
  // s116: the ID photo can belong to a companion (the booker booked for someone else). Server key id_photo_name; null when it is the booker's own or unknown.
  function photoOwnerName(g) {
    var n = g && g.id_photo_name != null ? String(g.id_photo_name).trim().replace(/\s+/g, ' ') : '';
    return n && nameKey(n) !== nameKey(g.guest_name) ? n : null;
  }
  function stayingLine(g) { var n = photoOwnerName(g); return n ? 'Staying: ' + n : null; }
  function idOfLine(g) { var n = photoOwnerName(g); return n ? 'ID of ' + n + ', travelling with ' + (String(g.guest_name || '').trim() || 'the booker') : null; }
  // What the Today card says about the stay: in the house, arriving today, or nobody.
  function todayCardState(payload, today) {
    var cur = payload && payload.current_guest, nxt = payload && payload.next_guest;
    // Today-Calendar 3.4.73: one vocabulary on Today and Calendar. Now = green check "Settled in" (3.4.77, was "In the house"); Next = blue clock "Arrives ...".
    if (cur) return { kind: 'house', guest: cur, label: 'Now', pill: { tone: 'ok', text: 'Settled in' } };
    if (nxt && nxt.checkin_date === today) return { kind: 'arriving', guest: nxt, label: 'Next', pill: { tone: 'info', text: 'Arrives today' } };
    if (nxt) return { kind: 'next', guest: nxt, label: 'Next', pill: { tone: 'info', text: 'Arrives ' + dayLabel(nxt.checkin_date) } }; // s126 (D-388): the empty night has its own card (app.js A_vacant); this one is only the next guest
    return { kind: 'none', guest: null, label: 'No guest tonight', pill: null };
  }

  // ---- warnings ---------------------------------------------------------------------------------------------------------
  // Order: brownouts, then red findings, then low stock, then the other findings; weather is added by the screen, last.
  function warningRank(w) {
    if (w.kind === 'brownout') return 0;
    if (w.kind === 'verifier' && w.severity === 'alert') return 1;
    if (w.kind === 'inventory') return 2;
    return 3;
  }
  function orderWarnings(list) {
    return (list || []).map(function (w, i) { return { w: w, i: i }; })
      .sort(function (a, b) { return warningRank(a.w) - warningRank(b.w) || a.i - b.i; }).map(function (x) { return x.w; });
  }
  function brownoutText(w) {
    var d = w.detail || {}, t = fmt24(d.time);
    var head = 'Brownout ' + (d.date ? dayShort(d.date) : '') + (t ? ' ' + t : '') + (d.hours ? ', ' + (+d.hours) + ' h' : '');
    var bits = [];
    if (w.title && !/^brownout\b/i.test(w.title)) bits.push(w.title);
    if (d.grid_line) bits.push('feeder ' + d.grid_line);
    if (d.posted_by) bits.push('posted by ' + d.posted_by);
    return { head: head.replace(/\s+/g, ' ').trim(), rest: bits.join(' · ') };
  }
  function lowStockParts(w) { var d = w.detail || {}; return { name: String(w.title || '').replace(/^Low stock:\s*/i, ''), qty: d.qty != null ? +d.qty : null, unit: d.unit || '', below: d.reorder_below != null ? +d.reorder_below : null }; }
  function lowStockText(w) {
    var d = w.detail || {};
    var name = String(w.title || '').replace(/^Low stock:\s*/i, '');
    var qty = d.qty != null ? ', ' + (+d.qty) + (d.unit ? ' ' + d.unit : '') : '';
    var below = d.reorder_below != null ? ' (reorder below ' + (+d.reorder_below) + ')' : '';
    return { head: 'Low stock', rest: name + qty + below };
  }
  // s117: two or more low-stock warnings become ONE row, "N items running low". shop = names already on the shopping list (lower case); they are not counted. A warning may also say detail.on_list.
  function lowName(w) { return String(w.title || '').replace(/^Low stock:\s*/i, ''); }
  function lowFoldRow(names) {
    var n = names.length, cap = function (t) { t = String(t || ''); return t.charAt(0).toUpperCase() + t.slice(1); };
    return { title: n + ' items running low', sub: names.slice(0, 3).map(cap).join(', ') + (n > 3 ? ' and ' + (n - 3) + ' more' : ''), count: n };
  }
  function foldLowStock(list, shop) {
    var low = [], rest = [], lc = {}; (shop || []).forEach(function (x) { lc[String(x).toLowerCase()] = 1; });
    (list || []).forEach(function (w) {
      if (!w || w.kind !== 'inventory') { rest.push(w); return; }
      if ((w.detail && (w.detail.on_list || w.detail.optional === true || w.detail.is_optional === true)) || lc[lowName(w).toLowerCase()]) return; // s136: an optional item never raises a low alert (the server leaves it out too)
      low.push(w);
    });
    if (low.length === 1) rest.push(low[0]);
    else if (low.length) { var f = lowFoldRow(low.map(lowName)); rest.push({ kind: 'inventory', severity: 'warn', title: f.title, detail: { folded: f.count, sub: f.sub } }); }
    return rest;
  }
  // s136: the Today "Supplies" card from supply_reminders_today_v1 ([{ at, by_name, items: [{ item_id, name, level }], note }], newest first).
  // Items from every reminder of the day, once each; the line under it is the newest reminder. Nothing to show (or not the contract shape): null.
  function supplyNames(names) {
    var n = names.length, low = function (t, i) { t = String(t); return i && /^[A-Z][a-z]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t; }, l = names.slice(0, n > 3 ? 3 : n).map(low);
    if (n === 1) return l[0] + ' is running low';
    return (n > 3 ? l.join(', ') + ' and ' + (n - 3) + ' more' : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1]) + ' are running low';
  }
  function supplyClock(iso) { var t = Date.parse(iso); if (!isFinite(t)) return ''; var p = manilaParts(new Date(t)); return (p.h % 12 === 0 ? 12 : p.h % 12) + ':' + pad(p.min) + ' ' + (p.h >= 12 ? 'PM' : 'AM'); }
  function suppliesToday(data) {
    var list = Array.isArray(data) ? data : data && Array.isArray(data.reminders) ? data.reminders : null; if (!list) return null;
    var rows = list.filter(function (r) { return r && Array.isArray(r.items) && r.items.some(function (i) { return i && i.name; }); }); if (!rows.length) return null;
    var seen = {}, names = [];
    rows.forEach(function (r) { r.items.forEach(function (i) { if (!i || !i.name) return; var k = String(i.item_id || i.name).toLowerCase(); if (!seen[k]) { seen[k] = 1; names.push(String(i.name)); } }); });
    var top = rows[0], at = supplyClock(top.at), by = String(top.by_name || '').trim() || 'staff';
    return { title: supplyNames(names), sub: 'Reminder from ' + by + (at ? ', ' + at : '') + '. Added to shopping.', note: String(top.note || '').trim().slice(0, 200), count: rows.length };
  }
  // One line for the home screen: "3 warnings · brownouts 11 and 15 Oct · low stock".
  function warningSummary(list) {
    var n = (list || []).length;
    if (!n) return { count: 0, text: 'No warnings today' };
    var bo = list.filter(function (w) { return w.kind === 'brownout' && w.detail && w.detail.date; }).map(function (w) { return w.detail.date; });
    var parts = [];
    if (bo.length) {
      var days = bo.map(function (d) { return +d.split('-')[2]; });
      var mon = MONTHS[+bo[0].split('-')[1] - 1].slice(0, 3);
      parts.push((bo.length === 1 ? 'brownout ' : 'brownouts ') + (days.length > 1 ? days.slice(0, -1).join(', ') + ' and ' + days[days.length - 1] : days[0]) + ' ' + mon);
    }
    if (list.some(function (w) { return w.kind === 'inventory'; })) parts.push('low stock');
    var v = list.filter(function (w) { return w.kind === 'verifier'; }).length;
    if (v) parts.push(plural(v, 'system check'));
    return { count: n, text: plural(n, 'warning') + (parts.length ? ' · ' + parts.join(' · ') : '') };
  }
  function weatherLine(weather, today) {
    var c = weather && weather.current;
    if (!c || c.temp == null) return null;
    var t = Math.round(+c.temp) + '°' + (c.description ? ' ' + String(c.description).toLowerCase() : '');
    return (today ? dayLong(today) + ' · ' : '') + t;
  }
  function rainLine(weather) {
    var c = weather && weather.current;
    if (!c || c.rain_prob == null) return null;
    var hi = c.today_high != null ? Math.round(+c.today_high) : null, lo = c.today_low != null ? Math.round(+c.today_low) : null;
    return { head: 'Rain ' + Math.round(+c.rain_prob) + '% today', rest: hi != null && lo != null ? lo + ' to ' + hi + '°' : '' };
  }
  // s96 SPEC-47: glyph for the condition (the strip showed a cloud for everything)
  function weatherIcon(desc) { var d = String(desc || ''); return /rain|shower|drizzle|storm|thunder/i.test(d) ? 'rain' : /clear|sunny|fair/i.test(d) ? 'sun' : 'cloud'; }
  // s96 SPEC-47: rain is likely when the rain-watch notice is up, or the chance today is 60 percent or more on a reading under an hour old. Null otherwise.
  // view = the notices view (weather.watch, weather.hours); returns the window text, the peak hour and the day's range for the alert row.
  function rainAlert(payload, view, now) {
    var w = payload && payload.weather, c = w && w.current, nw = view && view.weather, watch = nw && nw.watch ? nw.watch : null;
    var prob = c && c.rain_prob != null && c.rain_prob !== '' ? +c.rain_prob : null;
    if (!watch && !(prob != null && prob >= 60 && !weatherStale(w, now))) return null;
    var peak = null; ((nw && nw.hours) || []).forEach(function (h) { if (h && h.pct > 0 && (!peak || h.pct > peak.pct)) peak = h; });
    return { src: watch ? 'watch' : 'chance', window: watch ? String(watch.text || '').replace(/^Rain watch,?\s*/i, '') || 'today' : 'today', pct: watch && watch.peak != null ? watch.peak : (peak ? peak.pct : prob), peakAt: peak ? peak.label : '',
      hi: c && c.today_high != null ? Math.round(+c.today_high) : null, lo: c && c.today_low != null ? Math.round(+c.today_low) : null };
  }
  // s105: the Weather card on Today. Same inputs as rainAlert (payload.weather.current, notices view hours/watch), nothing new from the server. Null when there is no reading.
  // action: when the rain starts, from the watch window ("2 to 5 pm" gives "2 pm") or else the first hour at 50 percent or more; asOf only when the reading is old.
  function wxCard(payload, view, now) {
    var w = payload && payload.weather, c = w && w.current; if (!c || c.temp == null || !isFinite(+c.temp)) return null;
    var ra = rainAlert(payload, view, now), rl = rainLine(w), nw = view && view.weather, old = !!(w.fetched_at && weatherStale(w, now));
    var hours = ((nw && nw.hours) || []).slice(0, 12).filter(function (h) { return h && h.label; }).map(function (h) { return { label: String(h.label), pct: Math.max(0, Math.min(100, +h.pct || 0)) }; });
    var when = null;
    if (ra) {
      var m = /(\d{1,2}(?::\d{2})?)(?:\s*(am|pm))?/i.exec(ra.window), sfx = m && (m[2] || (/\b(am|pm)\b/i.exec(ra.window) || [])[1]);
      if (m && sfx) when = m[1] + ' ' + sfx.toLowerCase();
      else { var f = hours.filter(function (h) { return h.pct >= 50; })[0]; if (f) when = f.label; }
    }
    // soon: rain starts within 3 hours, or already has; no readable start time counts as soon. Start passed: the window end decides (end not passed = may start any time, end passed = over).
    var soon = !!ra, wm = when && /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i.exec(when), ended = false, anyTime = false;
    if (ra && wm) {
      var np = manilaParts(now instanceof Date ? now : new Date(now == null ? Date.now() : now)), mins = function (m) { return ((+m[1] % 12) + (/pm/i.test(m[3]) ? 12 : 0)) * 60 + (+m[2] || 0); };
      var nowMin = np.h * 60 + np.min, st = mins(wm) - nowMin; soon = st <= 180;
      if (st < 0 && ra.src === 'watch') { // the window end ("2 to 5 pm"): the last clock time in the text; same am/pm as the end when the start has none
        var all = []; String(ra.window).replace(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/gi, function (x, h, mi, ap) { all.push([x, h, mi, ap]); return x; });
        var e = all.length > 1 ? all[all.length - 1] : null, ep = e && (e[3] || (all[0][3]) || (wm[3]));
        if (e && ep) { if (mins([0, e[1], e[2], ep]) <= nowMin) { soon = false; ended = true; } else anyTime = true; }
      }
    }
    return { temp: Math.round(+c.temp), desc: c.description ? String(c.description) : '', hi: ra ? ra.hi : (c.today_high != null ? Math.round(+c.today_high) : null), lo: ra ? ra.lo : (c.today_low != null ? Math.round(+c.today_low) : null),
      rain: !!ra, soon: soon, window: ra ? ra.window : '', pct: ra ? ra.pct : null, peakAt: ra ? ra.peakAt : '', head: rl && !(ra && (ra.src === 'watch' || ra.peakAt)) ? rl.head : '', hours: hours.some(function (h) { return h.pct > 0; }) ? hours : [],
      action: !ra || ended ? '' : anyTime ? 'Rain may start any time. Bring towels and mats in now.' : 'Bring towels and mats in before ' + (when || 'the rain'), asOf: old ? clockLabel(w.fetched_at) : '', hourly: wxHourly(payload, view, now), hazards: wxHazards(payload, view, now) };
  }
  // s110: the next 12 hours for the Today strip. Prefers the weather-proxy hours the Home already fetched (time, rain chance, temperature, condition code);
  // else the notices_v1 hours (time and rain chance only). icon: condition code, else the rain chance. A missing temperature stays null.
  function wxNum(v) { return v == null || v === '' || !isFinite(+v) ? null : +v; }
  function wxIcon(code, pct, h) {
    var night = h != null && (h < 6 || h >= 18);
    if (code != null) return code >= 95 ? 'zap' : (code >= 51 && code <= 67) || (code >= 80 && code <= 82) ? 'rain' : code <= 1 ? (night ? 'moon' : 'sun') : 'cloud';
    return pct >= 50 ? 'rain' : 'cloud';
  }
  function wxHourly(payload, view, now) {
    var ms0 = now instanceof Date ? now.getTime() : (now == null ? Date.now() : now), rows = payload && payload.weather && payload.weather.hourly, nw = view && view.weather, out = [];
    (Array.isArray(rows) ? rows : []).forEach(function (r) {
      var t = r && Date.parse(r.time); if (!isFinite(t) || t + 3600000 <= ms0) return;
      var pct = wxNum(r.rain_chance_pct), tp = wxNum(r.temp), code = wxNum(r.code), h = manilaParts(new Date(t)).h;
      out.push({ ms: t, label: A_hour12(r.time), pct: pct == null ? null : Math.max(0, Math.min(100, Math.round(pct))), temp: tp == null ? null : Math.round(tp), icon: wxIcon(code, pct, h) });
    });
    out.sort(function (a, b) { return a.ms - b.ms; }); out = out.slice(0, 12);
    if (!out.length) ((nw && nw.hours) || []).slice(0, 12).forEach(function (x) {
      var m = /^(\d{1,2}) (am|pm)$/.exec(String(x && x.label)), h = m ? (+m[1] % 12) + (m[2] === 'pm' ? 12 : 0) : null;
      if (m) out.push({ ms: 0, label: x.label, pct: Math.max(0, Math.min(100, Math.round(+x.pct || 0))), temp: null, icon: wxIcon(null, +x.pct || 0, h) });
    });
    return out.map(function (x) { return { label: x.label, pct: x.pct, temp: x.temp, icon: x.icon }; });
  }
  // s110: weather warnings beyond rain, ordered by kind (thunder, wind, heavy rain, heat, haze, UV). Real fields only: description / condition and code, wind_gust_kph, feels_like,
  // aqi, uv_index or uv_label, hourly code and mm. staff_home_v1 alone carries the description and uv_label; the weather-proxy reading the Home loads adds the rest.
  // A reading over an hour old says nothing about the sky now. A missing field gives no warning. strip: worth the coloured strip on top of Today (the milder ones stay in the Weather card).
  // Heat follows PAGASA heat index bands on the feels-like value: 33 to 41 extreme caution, 42 to 51 danger, 52 and over extreme danger.
  function wxHazards(payload, view, now) {
    var w = payload && payload.weather, nw = view && view.weather, cur = w && w.current && !weatherStale(w, now) ? w.current : null, out = [];
    if (nw && weatherStale(nw, now)) nw = null; // the notices reading ages out too: an old storm or haze row must not show hours later
    if (!cur && !nw) return out;
    var desc = String((cur && cur.description) || (nw && nw.condition) || ''), code = wxNum(cur && cur.code != null ? cur.code : nw && nw.code), gust = wxNum(cur && cur.wind_gust_kph), feels = wxNum(cur && cur.feels_like);
    var aqi = wxNum(cur && w.aqi != null ? w.aqi : (nw ? nw.aqi : null)), uv = wxNum(cur && cur.uv_index), uvl = String((cur && cur.uv_label) || '');
    var ms0 = now instanceof Date ? now.getTime() : (now == null ? Date.now() : now), soon = [], mm = 0;
    (cur && Array.isArray(w.hourly) ? w.hourly : []).forEach(function (r) { var t = r && Date.parse(r.time); if (isFinite(t) && t + 3600000 > ms0 && t < ms0 + 6 * 3600000) soon.push(r); });
    soon.forEach(function (r) { mm = Math.max(mm, wxNum(r.mm) || 0); });
    ((nw && nw.hours) || []).slice(0, 6).forEach(function (r) { mm = Math.max(mm, wxNum(r && r.mm) || 0); });
    var add = function (kind, level, word, detail, advice, icon) { out.push({ kind: kind, level: level, word: word, detail: detail, advice: advice, icon: icon, strip: level >= 2 || kind === 'haze' }); };
    var thunderNow = (code != null && code >= 95) || /thunder|storm/i.test(desc), thunderSoon = soon.some(function (r) { return wxNum(r.code) != null && wxNum(r.code) >= 95; });
    if (thunderNow) add('storm', 3, 'Thunderstorm', '', 'It is best to close the windows, unplug sensitive devices and keep the EcoFlow charged.', 'zap');
    else if (thunderSoon) add('storm', 2, 'Thunderstorm possible', 'In the next few hours', 'It is best to close the windows and keep the EcoFlow charged.', 'zap');
    if (gust != null && gust >= 50) add('wind', gust >= 70 ? 3 : 2, 'Strong wind', 'Gusts to ' + Math.round(gust) + ' km/h', 'Keeping the windows shut and light items inside helps.', 'wind');
    if ((code != null && (code === 65 || code === 67 || code === 82)) || /heavy rain|torrential|downpour/i.test(desc) || mm >= 7.6) add('rain', 2, 'Heavy rain', '', 'It is best to keep the windows shut and check the entrance for water.', 'rain');
    if (feels != null && feels >= 33) {
      var lv = feels >= 52 ? 3 : feels >= 42 ? 2 : 1;
      add('heat', lv, lv === 3 ? 'Extreme heat' : lv === 2 ? 'Dangerous heat' : 'Hot today', 'Feels like ' + Math.round(feels) + '°, ' + (lv === 3 ? 'extreme danger' : lv === 2 ? 'danger' : 'extreme caution'), 'Setting the AC early before an arrival and keeping cold water ready helps.', 'thermo');
    }
    if (aqi != null && aqi >= 101) add('haze', 1, aqi >= 151 ? 'Haze, poor air' : 'Hazy air', 'Air quality ' + Math.round(aqi), 'Keeping the windows shut and the AC on keeps the air in the house clean.', 'haze');
    var hr = manilaParts(ms0).h; // the Open-Meteo fallback gives the day's peak UV, so only in daylight
    if (hr >= 8 && hr <= 16 && ((uv != null && uv >= 8) || /^(very high|extreme)$/i.test(uvl))) add('uv', 1, 'Very high UV', uv != null ? 'UV ' + Math.round(uv) : '', 'Closing the curtains on the sunny side helps the AC keep up.', 'sun');
    return out;
  }
  // s105: while a guest is in the house, the next stay is a returning, regular or VIP guest arriving in 0 to 2 days: who, which day, the ribbon words and the arrival perks. Null otherwise (a first stay draws nothing).
  // s109: the incoming guest as its own card under the in-house one, every tier (first stays too), within 14 days; ribbon is null for a first stay.
  function nextPrep(payload, today) {
    var cur = payload && payload.current_guest, n = payload && payload.next_guest; if (!cur || !n || !n.checkin_date) return null;
    var d = daysBetween(today, n.checkin_date); if (!(d >= 0 && d <= 14)) return null;
    return { name: n.guest_name || 'Guest', day: d === 0 ? 'today' : d === 1 ? 'tomorrow' : dayLabel(n.checkin_date), ribbon: tierRibbon(n), perks: tierPerks(n.tier, { id: !!n.id_photo_path, phase: 'arrival' }), guest: n };
  }
  // s105: the "Good to know" block of the Today card. Notes: every unique important (rank 0) and request (rank 1) point, strongest first, 3 shown, 90 characters each;
  // `more` counts every other unique note. Phone and the companion count only when canContact (owner/admin); guests from a count the server sends, else 1 + companions. id: the photo path exists.
  function goodToKnow(g, canContact, role) { // v7: role keeps [hidden] notes from the staff roles (no role: hidden notes are left out)
    var seen = {}, total = 0, cut = function (t) { if (t.length <= 90) return t; var w = t.slice(0, 89).replace(/\s+\S*$/, ''); return (w.length < 69 ? t.slice(0, 89) : w) + '…'; }; // a word boundary that would drop more than 20 characters is not worth it
    // s131: every open note marked ! or higher (strongest, then newest), plus the newest open cleaning-report issue; the raw report row is left out where a marker note covers it. At most 3 are shown.
    var all = parseNoteList(g && g.notes, { card: true }), hid = turnCovered(all), open = [];
    all.forEach(function (x) { if (x.addressed || hid(x) || !noteVisible(x, role) || !x.text) return; var k = x.text.toLowerCase(); if (!seen[k]) { seen[k] = 1; total++; open.push(x); } });
    var lev = sortNotes(open.filter(function (x) { return !x.readOnly && x.level >= 1; })), iss = null;
    open.forEach(function (x) { if (x.readOnly !== 'turnover' && !(x.turn && x.kind === 'issue')) return; if (!iss || (x.turn || x.date || '') > (iss.turn || iss.date || '')) iss = x; });
    var pick = lev.slice(0, 3); if (iss && pick.indexOf(iss) < 0) pick = lev.slice(0, 2).concat([iss]); // the newest open turnover issue always has a row
    var key = sortNotes(pick).map(function (x) {
      var raw = x.readOnly === 'turnover', lv = raw ? 0 : x.level;
      return { p: cut(raw ? turnBody(x.text) : x.text), rank: lv === 3 ? 0 : lv === 2 ? 1 : 2, mark: NOTE_MARKS[lv] || '', kind: raw ? 'issue' : noteKind(x), src: raw || x.turn ? 'from the ' + dayLabel(raw ? x.date : x.turn) + ' turnover' : '' };
    });
    var c = canContact ? guestContact(g) : null, n = null;
    // s120 (D-373): the staff correction (guest_count) wins, then the number Airbnb booked (booked_guests), then the older server counts, then 1 + companions below. staff_home_v1 puts the first two on `staying`.
    n = bookedGuests(g);
    if (n === null && canContact && g && Array.isArray(g.companions)) { var me = String(g.guest_name || '').trim().toLowerCase(), others = g.companions.filter(function (x) { return x && String(x.name || '').trim().toLowerCase() !== me; }); if (others.length) n = Math.min(3, 1 + others.length); } // guest_companions holds the main guest's own row too
    return { notes: key.slice(0, 3), more: total - key.length, phone: c && c.phone ? c.phone : null, tel: c && c.tel ? c.tel : null, guests: n, id: !!(g && g.id_photo_path) || !!(g && g.arrival_ready && g.arrival_ready.id === true), idKnown: !!(g && (g.id_photo_path || (g.arrival_ready && g.arrival_ready.id === true) || g.guest_id !== null)) }; // idKnown false: no ID photo and the stay is not linked to a guest record (guest_id null), so the pill says nothing rather than No ID yet
  }
  // 60 minutes: the same age at which notices_v1 stops sending its weather (SQL: c_at > now() - interval '60 minutes'). Never higher than the server rule.
  var WEATHER_STALE_MIN = 60;
  function weatherStale(weather, now) {
    if (!weather || !weather.fetched_at) return true;
    return ((now instanceof Date ? now.getTime() : (now == null ? Date.now() : now)) - new Date(weather.fetched_at).getTime()) > WEATHER_STALE_MIN * 60000;
  }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  // ---- tasks (D-301) ----------------------------------------------------------------------------------------------------
  // tasks_list_v1 returns ONE list over reminders, follow-ups, work orders, cleaning issues and open checks. The server already
  // limits and redacts it for the role; these helpers only group and word it.
  var TASK_KIND_LABEL = { reminder: 'Reminder', guest_follow_up: 'Guest follow-up', system: 'System task', cleaning_issue: 'Cleaning issue', guest_report: 'Guest report', work_order: 'Work order', verifier: 'Check needs a person' };
  function taskKindLabel(kind) { return Object.prototype.hasOwnProperty.call(TASK_KIND_LABEL, kind) ? TASK_KIND_LABEL[kind] : 'Task'; }
  // The Manila day of a timestamp; null when there is none or it does not parse (never "today").
  function manilaDayOf(ts) { if (!ts) return null; var t = new Date(ts).getTime(); return isFinite(t) ? manilaToday(new Date(t)) : null; }
  function taskDue(dueAt, today) { var d = manilaDayOf(dueAt); return d === null ? 'none' : d < today ? 'overdue' : d === today ? 'today' : 'later'; }
  // "Was due 4 Oct", "Due today 3:00 PM", "Due 9 Oct". A due time of exactly 00:00 Manila means "that day", so no time is shown.
  function taskDueLabel(dueAt, today) {
    var d = manilaDayOf(dueAt); if (d === null) return '';
    var p = manilaParts(new Date(dueAt)), time = p.h === 0 && p.min === 0 ? null : fmtTime(pad(p.h) + ':' + pad(p.min));
    var day = d === today ? 'today' : d === addDays(today, 1) ? 'tomorrow' : dayLabel(d);
    return (d < today ? 'Was due ' + dayLabel(d) : 'Due ' + day) + (time ? ' ' + time : '');
  }
  // The date input of a reminder form -> the instant for 00:00 Manila that day. null when empty or not a date.
  function dueFromDate(iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return null;
    var t = Date.parse(iso + 'T00:00:00+08:00'); return isFinite(t) ? new Date(t).toISOString() : null;
  }
  var TASK_GROUPS = [['overdue', 'Overdue'], ['today', 'Today'], ['later', 'Coming up'], ['none', 'No due date'], ['done', 'Done recently']];
  var PRIORITY_RANK = { urgent: 0, high: 1, normal: 2, low: 3 };
  // Open tasks by due state (overdue first), then the done ones. Empty groups are left out. Inside a group: due time, priority, age.
  function taskGroups(tasks, today) {
    var by = {}; TASK_GROUPS.forEach(function (g) { by[g[0]] = []; });
    (Array.isArray(tasks) ? tasks : []).forEach(function (t) { by[t.status === 'done' ? 'done' : taskDue(t.due_at, today)].push(t); });
    function cmp(a, b) {
      var da = a.due_at || '9999', db = b.due_at || '9999';
      return da < db ? -1 : da > db ? 1 : ((PRIORITY_RANK[a.priority] == null ? 2 : PRIORITY_RANK[a.priority]) - (PRIORITY_RANK[b.priority] == null ? 2 : PRIORITY_RANK[b.priority])) ||
        (String(a.created_at) < String(b.created_at) ? -1 : 1);
    }
    return TASK_GROUPS.map(function (g) { return { key: g[0], label: g[1], tasks: by[g[0]].sort(cmp) }; }).filter(function (g) { return g.tasks.length > 0; });
  }
  // The number on the Tasks tab: open tasks that are overdue or due today.
  function taskDueCount(tasks, today) {
    return (Array.isArray(tasks) ? tasks : []).filter(function (t) { var s = taskDue(t.due_at, today); return t.status !== 'done' && (s === 'overdue' || s === 'today'); }).length;
  }
  // E_: the word on a priority pill ("high" is a raw value). Normal and low priority get no pill.
  function taskPriorityLabel(p) { return p === 'urgent' ? 'Urgent' : p === 'high' ? 'High priority' : ''; }
  function reminderProblem(title) {
    var t = String(title == null ? '' : title).trim();
    return t.length < 3 ? 'Give the reminder a short title.' : t.length > 200 ? 'Keep the title under 200 characters.' : '';
  }

  // ---- pay rates (D-301) ------------------------------------------------------------------------------------------------
  // cleaner_rate_schedule is the one source; this screen only ADDS a dated row through admin_add_pay_rate_v1 (owner and admin).
  function canEditRates(role) { return role === 'owner' || role === 'admin'; }
  // Unknown stays null, never 0.
  function rateNum(v) { if (v == null || v === '') return null; var n = Number(v); return isFinite(n) ? n : null; }
  // "₱500 per clean · ₱1,000 per deep clean · ₱150 transport when ticked". peso is the formatter (CSPay.peso).
  function rateLine(r, peso) {
    var reg = rateNum(r && r.regular_rate), gen = rateNum(r && r.general_rate), tr = rateNum(r && r.transport_rate);
    if (gen === null) gen = reg;
    return (reg === null ? '-' : peso(reg)) + ' per clean · ' + (gen === null ? '-' : peso(gen)) + ' per deep clean · ' + (tr === null ? 'transport included' : peso(tr) + ' transport when ticked');
  }
  // The earliest start the server accepts: the day after the latest row if that row starts today or later, else today.
  function earliestRateStart(history, today) {
    var latest = null; (Array.isArray(history) ? history : []).forEach(function (h) { if (h && h.effective_from && (latest === null || h.effective_from > latest)) latest = h.effective_from; });
    return latest !== null && latest >= today ? addDays(latest, 1) : today;
  }
  // Mirrors admin_add_pay_rate_v1's checks. '' = fine, else the sentence to show. i = {from, regular, general, transport, note} as typed.
  function rateProblem(i, earliest, today) {
    function money(s) { var t = String(s == null ? '' : s).replace(/,/g, '').trim(); return t === '' ? NaN : Number(t); }
    function fee(n, max) { return isFinite(n) && n >= 1 && n <= max && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6; }
    var reg = money(i.regular), gen = money(i.general), trText = String(i.transport == null ? '' : i.transport).trim(), tr = money(i.transport), note = String(i.note == null ? '' : i.note).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(i.from || ''))) return 'Pick the date the new rate starts.';
    if (i.from < earliest) return 'A new rate starts on ' + earliest + ' or later: history is never changed.';
    if (i.from > addDays(today, 366)) return 'The start date is more than a year away.';
    if (!fee(reg, 10000)) return 'The cleaning fee is between 1 and 10,000.';
    if (!fee(gen, 10000)) return 'The deep clean fee is between 1 and 10,000.';
    if (trText !== '' && tr !== 0 && !fee(tr, 2000)) return 'The transport fee is between 1 and 2,000, or leave it empty when the fee already includes transport.';
    if (note.length < 3) return 'Say why (a few words), for the audit history.';
    if (note.length > 500) return 'Keep the note under 500 characters.';
    return '';
  }
  // 3.9.3 set A (board R6PayRates): the cleaner rate reads as one cleaning fee per stay, a mid-stay clean paid the same fee as its own line; the supplies rate is per run.
  function R6_rateLine(r, peso) {
    var reg = rateNum(r && r.regular_rate), gen = rateNum(r && r.general_rate), tr = rateNum(r && r.transport_rate);
    if (gen === null) gen = reg;
    return (reg === null ? '-' : peso(reg)) + ' cleaning fee per stay \u00b7 ' + (gen === null ? '-' : peso(gen)) + ' per deep clean \u00b7 same fee for a mid-stay clean \u00b7 ' + (tr === null ? 'transport included' : peso(tr) + ' transport when ticked');
  }
  function R6_runLine(r, peso) { var n = rateNum(r && r.rate); return (n === null ? '-' : peso(n)) + ' per supplies run'; }
  // Mirrors admin_add_role_pay_rate_v1's checks (date, 1 to 10,000 with at most 2 decimals, a note of 3 to 500). '' = fine.
  function R6_runProblem(i, earliest, today) {
    var t = String(i && i.run == null ? '' : i.run).replace(/,/g, '').trim(), n = t === '' ? NaN : Number(t), note = String(i && i.note == null ? '' : i.note).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(i && i.from || ''))) return 'Pick the date the new rate starts.';
    if (i.from < earliest) return 'A new rate starts on ' + earliest + ' or later: history is never changed.';
    if (i.from > addDays(today, 366)) return 'The start date is more than a year away.';
    if (!(isFinite(n) && n >= 1 && n <= 10000 && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6)) return 'The supplies run rate is between 1 and 10,000.';
    if (note.length < 3) return 'Say why (a few words), for the audit history.';
    if (note.length > 500) return 'Keep the note under 500 characters.';
    return '';
  }
  function R6_runArgs(propertyId, i) { return { p_property_id: propertyId, p_role: 'supplies', p_effective_from: i.from, p_rate: Number(String(i.run == null ? '' : i.run).replace(/,/g, '').trim()), p_note: String(i.note == null ? '' : i.note).trim() }; }
  // admin_pay_rates_v1 roles.supplies (r5 server; laundry the same object): {in_force, next, history} or null on an older server.
  function R6_supRates(d) { var r = d && d.roles && typeof d.roles === 'object' ? d.roles.supplies || d.roles.laundry : null; return r && typeof r === 'object' ? { in_force: r.in_force || null, next: r.next || null, history: Array.isArray(r.history) ? r.history : [] } : null; }
  // One history list, newest first: the cleaner rows and the supplies rows, each with its role word.
  function R6_rateHist(d, peso) {
    var sup = R6_supRates(d), out = [];
    (Array.isArray(d && d.history) ? d.history : []).forEach(function (h) { if (h && h.effective_from) out.push({ from: h.effective_from, line: 'Cleaner \u00b7 ' + R6_rateLine(h, peso) + (h.note ? ' \u00b7 ' + h.note : '') }); });
    (sup ? sup.history : []).forEach(function (h) { if (h && h.effective_from) out.push({ from: h.effective_from, line: 'Supplies \u00b7 ' + R6_runLine(h, peso) + (h.note ? ' \u00b7 ' + h.note : '') }); });
    return out.sort(function (a, b) { return String(b.from).localeCompare(String(a.from)); });
  }
  // The RPC arguments for a typed form (transport empty or 0 -> null: the fee already includes it).
  function rateArgs(propertyId, i) {
    function money(s) { var t = String(s == null ? '' : s).replace(/,/g, '').trim(); return t === '' ? null : Number(t); }
    var tr = money(i.transport);
    return { p_property_id: propertyId, p_effective_from: i.from, p_regular: money(i.regular), p_general: money(i.general), p_transport: tr === 0 ? null : tr, p_note: String(i.note == null ? '' : i.note).trim() };
  }

  // ---- Cassy reply (s76): owner and admin draft warm guest replies from pasted text or a screenshot ---------------------------
  // The drafts carry prices and booking terms, so the button is owner and admin only; the function re-checks (403 staff_access_denied).
  var REPLY_MAX_TEXT = 4000, REPLY_MAX_IMAGE_BYTES = 4000000, REPLY_MAX_EDGE = 1600, REPLY_NAME_MAX = 80;
  // s82 decision 5: Cassy reply is open to every signed-in staff role. The guest-details uploader (ID photos, companions) stays owner and admin.
  function canDraftReply(role) { return ALL_ROLES.indexOf(role) >= 0; }
  function canAddGuestDetails(role) { return role === 'owner' || role === 'admin'; }
  // SPEC-44: pending direct bookings the host must confirm. Money roles only; cleaners, inspectors and maintenance never see the row or call the RPC.
  var INQUIRIES_URL = 'https://cascadereservations-del.github.io/cascade-admin-dashboard/#/bookings/inquiries';
  function canSeeBookingsToConfirm(role) { return role === 'owner' || role === 'admin' || role === 'finance'; }
  // staff_inquiry_payments_v1 returns an array of pending bookings. Anything else (error, null, {ok:false}) is 0, so the row hides.
  // A whole number passes through, so the stored count can go back through the same gate.
  function bookingsToConfirmCount(data) { return Array.isArray(data) ? data.length : (Number.isInteger(data) && data > 0 ? data : 0); }
  // E_: hubLink = the in-app door for bookings/inquiries ({href, external}); the old stand-alone dashboard URL is only the fallback when no dashboard is folded in.
  function bookingsToConfirmRow(role, data, hubLink) {
    var n = canSeeBookingsToConfirm(role) ? bookingsToConfirmCount(data) : 0;
    return n > 0 ? { count: n > 99 ? '99+' : String(n), n: n, href: hubLink && hubLink.href ? hubLink.href : INQUIRIES_URL, external: hubLink && hubLink.href ? !!hubLink.external : true } : null;
  }
  // Longest edge capped at max, aspect kept, never enlarged, never 0.
  function shrinkSize(w, h, max) {
    max = max || REPLY_MAX_EDGE; w = Math.max(1, Math.round(Number(w) || 0)); h = Math.max(1, Math.round(Number(h) || 0));
    var long = Math.max(w, h); if (long <= max) return { w: w, h: h };
    var k = max / long; return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
  }
  // '' = fine, else the sentence to show before anything is sent. i = {mode: 'text'|'image', text, image: {base64, mime}|null}
  function replyProblem(i) {
    i = i || {};
    if (i.mode === 'image') return i.image && i.image.base64 ? '' : 'Choose a screenshot first.';
    var t = String(i.text == null ? '' : i.text).trim();
    return !t ? 'Paste what the guest sent first.' : t.length > REPLY_MAX_TEXT ? 'That message is longer than 4,000 characters. Paste just the guest’s latest messages.' : '';
  }
  // The request body for guest-reply-draft: exactly one of text or image, guest_name null when empty, platform messenger unless airbnb.
  function replyBody(i) {
    i = i || {}; var name = String(i.guestName == null ? '' : i.guestName).trim().slice(0, REPLY_NAME_MAX);
    var b = i.mode === 'image' ? { image: { base64: String(i.image && i.image.base64 || ''), mime: i.image && i.image.mime || 'image/jpeg' } } : { text: String(i.text == null ? '' : i.text).trim() };
    b.guest_name = name || null; b.platform = i.platform === 'airbnb' ? 'airbnb' : 'messenger';
    return b;
  }
  // Error code (or status, or 'network') -> one warm sentence. Never shows the raw code.
  var REPLY_ERRORS = {
    empty: 'Paste what the guest sent first.',
    both: 'Send either the text or a screenshot, not both.',
    too_long: 'That message is longer than 4,000 characters. Paste just the guest’s latest messages.',
    bad_image: 'That picture could not be read. Try another screenshot, or paste the text instead.',
    bad_json: 'That did not send properly. Try again.',
    invalid_or_expired_session: 'Your sign-in has run out. Sign out, then sign in again.',
    staff_access_denied: 'Only owner and admin accounts can draft guest replies.',
    image_too_large: 'That picture is too large. Try a smaller screenshot, or paste the text instead.',
    no_guest_message: 'No guest message could be found in that. Try a clearer screenshot, or paste the text instead.',
    draft_failed: 'Cassy could not write a draft just now. Wait a moment and try again.',
    network: 'No connection. Check your signal and try again.'
  };
  var REPLY_STATUS = { 401: 'invalid_or_expired_session', 403: 'staff_access_denied', 413: 'image_too_large', 422: 'no_guest_message', 502: 'draft_failed' };
  function replyErrorText(status, code) {
    var k = REPLY_ERRORS[code] ? code : REPLY_STATUS[status] || (status === 0 || status == null ? 'network' : '');
    return REPLY_ERRORS[k] || 'That did not work. Try again in a moment.';
  }
  // A 200 body -> what the screen draws, or null when the shape is wrong (the screen then says draft_failed).
  // s82 H: the server returns options [{label, text}] (2 or 3); an older server returns replies [string]; the oldest a single draft. All three draw the same cards.
  function replyResult(j) {
    if (!j || j.ok !== true) return null;
    var opts = (Array.isArray(j.options) ? j.options : []).filter(function (o) { return o && typeof o.text === 'string' && o.text.trim(); })
      .map(function (o) { return { label: typeof o.label === 'string' ? o.label.trim().slice(0, 24) : '', text: o.text }; });
    if (!opts.length) {
      var many = (Array.isArray(j.replies) ? j.replies : []).filter(function (r) { return typeof r === 'string' && r.trim(); });
      if (!many.length && typeof j.draft === 'string' && j.draft.trim()) many = [j.draft];
      opts = many.map(function (t) { return { label: '', text: t }; });
    }
    if (!opts.length) return null;
    opts = opts.slice(0, 3);
    return { guestName: typeof j.guest_name === 'string' && j.guest_name ? j.guest_name : '', platform: j.platform === 'airbnb' ? 'airbnb' : 'messenger', guestText: String(j.guest_text == null ? '' : j.guest_text), header: typeof j.header === 'string' ? j.header : '',
      options: opts, replies: opts.map(function (o) { return o.text; }) };
  }
  function clampText(s, n) { s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; }

  // ---- install page (s80): which of five states the one-link install page shows ----------------------------------------------
  // A chat app's built-in browser (Messenger, Facebook, Instagram, Telegram on some phones, an Android WebView) cannot install anything. An iPhone
  // web view carries no "Safari/" token in its user agent, which is how it gives itself away.
  var INAPP_RE = /FBAN|FBAV|FB_IAB|FBIOS|FB4A|FBSS|Messenger|Orca-Android|Instagram|Snapchat|MicroMessenger|Line\/|Telegram|GSA\/|; wv\)/i;
  var IOS_RE = /iPhone|iPad|iPod/i;
  function isInAppBrowser(ua) { ua = String(ua || ''); return INAPP_RE.test(ua) || (IOS_RE.test(ua) && !/Safari\//.test(ua)); }
  // e = { ua, standalone, installed, prompt (a beforeinstallprompt was caught), touchPoints }. -> installed | inapp | ios | prompt | unsupported
  function installState(e) {
    e = e || {}; var ua = String(e.ua || '');
    if (e.standalone || e.installed) return 'installed';
    if (isInAppBrowser(ua)) return 'inapp';
    if (IOS_RE.test(ua) || (/Macintosh/.test(ua) && e.touchPoints > 1)) return 'ios'; // iPadOS asks for the desktop site by default
    if (e.prompt) return 'prompt';
    return 'unsupported';
  }
  // The button that leaves a chat app's browser for the phone's own: Android opens Chrome (and falls back to the page itself), iPhone opens Safari.
  // null on a desktop or for a non-https address: the Copy link button is all there is then.
  function openInBrowserLink(ua, url) {
    var m = /^https:\/\/([^\s#]+)$/.exec(String(url || '')); if (!m) return null;
    if (/android/i.test(ua)) return { label: 'Open in Chrome', href: 'intent://' + m[1] + '#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=' + encodeURIComponent(url) + ';end' };
    if (IOS_RE.test(ua)) return { label: 'Open in Safari', href: 'x-safari-https://' + m[1] };
    return null;
  }
  var INSTALL_URL = 'https://cascadereservations-del.github.io/Cascade-Staff/install/';
  // The links staff paste into guest replies most often (3.4.3; directions and Facebook 3.4.10). Add a row here and the Cassy reply
  // screen lists it with a Copy button and an "Add to the reply" switch. guest = the words the guest sees in front of the link.
  // s109: info rows (info: true) are text, not a link. s140: a server row (server: true) carries NO text in this public file: the app
  // reads it with the staff session (app_settings) and passes it in as extra[id]; unloaded = no text, no Copy, left out of drafts.
  // shortcut: the times line is the house fallback (2:00 pm / 12:00 noon), not notices_v1.house_times; edit it here if the house times change.
  var COMMON_LINKS = [
    { id: 'guide', label: 'Welcome guide', guest: 'Our welcome guide', url: 'https://tinyurl.com/WelcomeToCascade' },
    { id: 'site', label: 'Direct booking site', guest: 'Book direct with us', url: 'https://tinyurl.com/Stay-at-Cascade' },
    { id: 'nav', label: 'Turn-by-turn directions', guest: 'Directions to Cascade (Google Maps)', url: 'https://www.google.com/maps/dir/?api=1&destination=6.1545469,125.1852321&travelmode=driving' },
    { id: 'facebook', label: 'Facebook page', guest: 'Our Facebook page', url: 'https://www.facebook.com/profile.php?id=61578158229299' },
    { id: 'wifi', info: true, server: true, label: 'Wi-Fi details (booked guests)', guest: 'Wi-Fi', url: '' },
    { id: 'address', info: true, server: true, label: 'Full address (booked guests)', guest: 'Address', url: '' }, // 3.9.0: app_settings house_address (read like the Wi-Fi), never typed here
    { id: 'area', info: true, server: true, label: 'Location (before booking)', guest: 'Location', url: '' }, // 3.9.0: app_settings house_area
    { id: 'times', info: true, server: true, label: 'Check-in and check-out', guest: 'Check-in and check-out', url: '' } // 3.9.0: from the house times the app reads (notices_v1 house_times)
  ];
  // Only known link ids survive (a stored list may be stale), in COMMON_LINKS order, no repeats.
  function replyLinkIds(raw) { var want = Array.isArray(raw) ? raw : []; return COMMON_LINKS.filter(function (l) { return want.indexOf(l.id) >= 0; }).map(function (l) { return l.id; }); }
  // The draft as it is copied: the text, a blank line, then one "Label: link" line per chosen link. No links chosen = the text unchanged.
  // s140: the text of a row: a server row takes it from extra[id] (loaded by the app), every other row from the list above.
  function linkText(l, extra) { return l.server ? String((extra && extra[l.id]) || '') : l.url; }
  // s140: the Wi-Fi line as staff paste it; '' unless both parts came back from the server.
  function wifiLine(ssid, password) {
    var s = typeof ssid === 'string' ? ssid.trim() : '', p = typeof password === 'string' ? password.trim() : '';
    return s && p ? 'Network ' + s + ', password ' + p : '';
  }
  function withLinks(text, ids, extra) {
    var keep = replyLinkIds(ids), t = String(text == null ? '' : text);
    var rows = COMMON_LINKS.filter(function (l) { return keep.indexOf(l.id) >= 0 && linkText(l, extra); });
    if (!rows.length) return t;
    return t.replace(/\s+$/, '') + '\n\n' + rows.map(function (l) { return l.guest + ': ' + linkText(l, extra); }).join('\n');
  }
  // The page the person is on, as the Open-in-Safari / Copy link buttons should carry it: same address, ?team= kept, no fragment.
  function pageLink(loc) { return String(loc && loc.href || '').replace(/#.*$/, ''); }

  // ---- v5 shell (Lane A, s81). Everything new carries the A_ prefix. Pure; the screens in app.js only draw what these return. ------------------------
  // The house times: check-out 12:00 noon, check-in 2:00 pm (turnover window 12:00 to 2:00 pm). Read from notices_v1.house_times; this is the one fallback.
  var A_HOUSE_FALLBACK = { check_out: '12:00', check_in: '14:00' };
  function A_hhmm(t, fb) { var m = /^(\d{1,2}):(\d{2})/.exec(String(t || '')); return m && +m[1] < 24 && +m[2] < 60 ? pad(+m[1]) + ':' + m[2] : fb; }
  function A_houseTimes(h) {
    var out = A_hhmm(h && h.check_out, A_HOUSE_FALLBACK.check_out), inn = A_hhmm(h && h.check_in, A_HOUSE_FALLBACK.check_in);
    if (+out.slice(0, 2) * 60 + +out.slice(3) >= +inn.slice(0, 2) * 60 + +inn.slice(3)) { out = A_HOUSE_FALLBACK.check_out; inn = A_HOUSE_FALLBACK.check_in; } // a window that runs backwards is junk
    return { check_out: out, check_in: inn, outLabel: fmtTime(out), inLabel: fmtTime(inn), outMin: +out.slice(0, 2) * 60 + +out.slice(3), inMin: +inn.slice(0, 2) * 60 + +inn.slice(3) };
  }
  // Where "now" (Manila) sits against the turnover window: before check-out, inside the window, or after check-in.
  function A_turnoverClock(now, houseTimes) {
    var t = A_houseTimes(houseTimes), p = manilaParts(now), m = p.h * 60 + p.min;
    var phase = m < t.outMin ? 'before' : m < t.inMin ? 'window' : 'after';
    return { phase: phase, minsToOut: Math.max(0, t.outMin - m), minsToIn: Math.max(0, t.inMin - m), times: t };
  }
  // 'noon', '2 pm', '2:30 pm': short enough for one line in a third of a phone
  function A_shortTime(hhmm) { var m = /^(\d{2}):(\d{2})$/.exec(String(hhmm || '')); if (!m) return ''; var h = +m[1]; if (h === 12 && m[2] === '00') return 'noon'; return (h % 12 === 0 ? 12 : h % 12) + (m[2] === '00' ? '' : ':' + m[2]) + ' ' + (h >= 12 ? 'pm' : 'am'); }
  function A_hm(mins) { var h = Math.floor(mins / 60), m = mins % 60; return h ? h + ' h ' + m + ' m' : m + ' m'; }
  function A_turnoverLine(clock, arrivesToday) {
    if (!arrivesToday) return 'No arrival today';
    if (clock.phase === 'after') return 'Check-in time has passed';
    return 'Next guest in ' + A_hm(clock.minsToIn);
  }

  // ---- notices_v1 (Lane B builds the RPC; the client reads it and trusts nothing) ----
  var A_NOTICE_TYPES = { power: { icon: 'zap', word: 'Power' }, water: { icon: 'drop', word: 'Water' }, internet: { icon: 'wifioff', word: 'Internet' }, rain: { icon: 'rain', word: 'Rain' },
    deep_clean: { icon: 'sparkles', word: 'Deep clean' }, blocked: { icon: 'lock', word: 'Blocked' }, note: { icon: 'note', word: 'Note' } };
  var A_NOTICE_SOURCE = { socoteco: 'SOCOTECO II', gscwd: 'GSCWD', manual: 'Added by hand', system: 'System' };
  var A_WEATHER_SOURCE = { pirate: 'Pirate Weather', google: 'Google Weather', 'open-meteo': 'Open-Meteo' };
  function A_hour12(iso) { var d = new Date(iso); if (isNaN(d.getTime())) return ''; var p = manilaParts(d); return (p.h % 12 === 0 ? 12 : p.h % 12) + (p.h >= 12 ? ' pm' : ' am'); }
  // '2 to 5 pm' when both ends share am or pm, '10 am to 2 pm' when they do not.
  function A_hourSpan(a, b) { if (!A_hour12(a) || !A_hour12(b)) return ''; var x = A_hour12(a).split(' '), y = A_hour12(b).split(' '); return x[1] === y[1] ? x[0] + ' to ' + y[0] + ' ' + y[1] : x.join(' ') + ' to ' + y.join(' '); }
  function A_titleHasTime(t) { return /\d{1,2}(:\d{2})? ?(am|pm)\b/i.test(String(t || '')); } // E_: the title already says the time, so the sub does not
  function A_timeRange(s, e) { var a = fmtTime(A_hhmm(s, null)), b = fmtTime(A_hhmm(e, null)); return a && b ? a + ' to ' + b : a || ''; }
  // The server filters by role; this filters again. A cleaner (any staff layout) never gets `house` or `inbox_open`, even if the payload carries them.
  // s109: the server has no internet notice type (notice_type check); a note or maintenance notice that names the internet is shown as one.
  // It needs BOTH an internet word and an outage word ("Reset the router if slow" or "Wi-Fi password changed" is not an outage), and only a plain note is re-typed.
  // shortcut: matched on words, upgrade to a real 'internet' notice_type when one is added server side.
  var INTERNET_RE = /\b(internet|wi-?fi|fib(er|re)|pldt|converge|globe ?at ?home|sky ?fiber|modem|router)\b/i;
  var OUTAGE_RE = /\b(no|down|outage|interrupt\w*|offline|maintenance|repair\w*|cut|walang|wala|mawawala|disconnect\w*)\b/i;
  function isInternetNotice(text) { var t = String(text == null ? '' : text); return INTERNET_RE.test(t) && OUTAGE_RE.test(t); }
  // s109: today's and tomorrow's brownouts, water cuts and internet outages, as the coloured strip on top of Today.
  var UTIL_WORD = { power: 'Brownout', water: 'Water interruption', internet: 'Internet interruption' };
  function utilAlerts(view, today) {
    if (!view || !today) return [];
    var tm = addDays(today, 1);
    return (view.list || []).filter(function (n) { return n && UTIL_WORD[n.type] && (n.date === today || n.date === tm); }).map(function (n) {
      var t = A_timeRange(n.start, n.end);
      return { key: n.key, type: n.type, word: UTIL_WORD[n.type], when: (n.date === today ? 'Today' : 'Tomorrow') + (t ? ' · ' + t : ''), title: n.title, source: n.source || '' };
    });
  }
  function A_noticesView(raw, role, today) {
    if (!raw || typeof raw !== 'object' || raw.ok === false || Array.isArray(raw)) return null;
    var mgr = canSeeGuestContact(role), times = A_houseTimes(raw.house_times);
    var w = raw.weather && typeof raw.weather === 'object' ? raw.weather : null, weather = null;
    if (w && typeof w.temp_c === 'number') {
      weather = { source: A_WEATHER_SOURCE[w.source] || '', temp: Math.round(w.temp_c), condition: String(w.condition || ''), code: typeof w.code === 'number' ? w.code : null, rain: typeof w.rain_chance_pct === 'number' ? Math.round(w.rain_chance_pct) : null,
        aqi: typeof w.aqi === 'number' ? Math.round(w.aqi) : null, fetched_at: w.fetched_at || null,
        hours: (Array.isArray(w.hourly) ? w.hourly : []).slice(0, 12).filter(function (h) { return h && h.time; }).map(function (h) { return { label: A_hour12(h.time), pct: typeof h.rain_chance_pct === 'number' ? Math.round(h.rain_chance_pct) : 0, mm: typeof h.mm === 'number' ? h.mm : 0 }; }),
        watch: null };
      var rw = w.rain_watch;
      if (rw && rw.from && rw.to && A_hourSpan(rw.from, rw.to)) weather.watch = { text: 'Rain watch, ' + A_hourSpan(rw.from, rw.to), peak: typeof rw.peak_pct === 'number' ? Math.round(rw.peak_pct) : null };
    }
    var list = [];
    if (weather && weather.watch) list.push({ key: 'rain-watch', type: 'rain', group: 'weather', title: weather.watch.text, sub: weather.watch.peak != null ? weather.watch.peak + '% chance today' : 'Showers likely',
      date: today || null, detail: 'Close the windows and bring in anything drying outside before the rain.', source: weather.source, tell: false });
    (Array.isArray(raw.notices) ? raw.notices : []).forEach(function (n) {
      if (!n || typeof n !== 'object' || !n.id || !n.title) return;
      var type = A_NOTICE_TYPES[n.type] ? n.type : 'note'; if (type === 'note' && isInternetNotice(n.title + ' ' + (n.detail || ''))) type = 'internet';
      var date = /^\d{4}-\d{2}-\d{2}$/.test(String(n.date || '')) ? n.date : null;
      if (today && date && date < today) return;
      var src = A_NOTICE_SOURCE[n.source] || '';
      list.push({ key: 'n:' + n.id, id: String(n.id), type: type, group: type === 'power' || type === 'water' ? type : 'other', title: String(n.title), date: date, start: n.start_time || null, end: n.end_time || null,
        sub: [date ? dayShort(date) : '', A_titleHasTime(n.title) ? '' : A_timeRange(n.start_time, n.end_time), src].filter(Boolean).join(' · '), detail: n.detail ? String(n.detail) : '', source: src, raw: String(n.source || ''), url: H_noticeUrl(n.url), tell: canSeeGuestContact(role) && (type === 'power' || type === 'water' || type === 'rain') });
    });
    list.sort(function (a, b) { return (a.type === 'rain' && a.key === 'rain-watch' ? 0 : 1) - (b.type === 'rain' && b.key === 'rain-watch' ? 0 : 1) || String(a.date || '9999').localeCompare(String(b.date || '9999')) || String(a.start || '').localeCompare(String(b.start || '')); });
    var house = mgr ? (Array.isArray(raw.house) ? raw.house : []).filter(function (h) { return h && (h.kind === 'low_stock' || h.kind === 'finding') && h.title; })
      .map(function (h) { return { key: 'h:' + h.kind + ':' + h.id, id: String(h.id || ''), kind: h.kind, type: 'house', group: 'house', title: String(h.title), sub: h.detail ? String(h.detail) : '', detail: h.detail ? String(h.detail) : '' }; }) : [];
    var srcs = raw.sources && typeof raw.sources === 'object' ? raw.sources : {};
    return { sources: { water: A_sourceUrl('water', srcs, 'water_page'), power: A_sourceUrl('power', srcs, 'power_page') }, times: times, weather: weather, list: list, house: house, all: list.concat(house), inbox: mgr && typeof raw.inbox_open === 'number' ? raw.inbox_open : null, mgr: mgr,
      counts: { all: list.length + house.length, weather: list.filter(function (x) { return x.group === 'weather'; }).length + (weather ? 1 : 0), power: list.filter(function (x) { return x.group === 'power'; }).length,
        water: list.filter(function (x) { return x.group === 'water'; }).length, house: house.length } };
  }
  // The two source pages are PINNED here. The setting behind notices_v1.sources is staff-writable, so it is never trusted: a payload value counts only when it
  // parses to https on www.facebook.com, m.facebook.com or facebook.com, with no query, no hash, no credentials, no port and exactly the pinned page's path
  // (case-insensitive, optional trailing slash). What is returned is always the pinned address itself, never the payload's spelling.
  var A_PINNED = { water: 'https://www.facebook.com/gscwaterdistrict/', power: 'https://www.facebook.com/socoteco2.EC/' };
  function A_facebookUrl(u, key) {
    if (!Object.prototype.hasOwnProperty.call(A_PINNED, key) || typeof u !== 'string' || u.length > 300 || u.indexOf('?') >= 0 || u.indexOf('#') >= 0) return null;
    try {
      var x = new URL(u), want = new URL(A_PINNED[key]).pathname.replace(/\/$/, '').toLowerCase();
      var ok = x.protocol === 'https:' && (x.hostname === 'www.facebook.com' || x.hostname === 'm.facebook.com' || x.hostname === 'facebook.com') && !x.username && !x.password && !x.port && !x.search && !x.hash && x.pathname.replace(/\/$/, '').toLowerCase() === want;
      return ok ? A_PINNED[key] : null;
    } catch (e) { return null; }
  }
  // A page whose entry is in the payload falls back to the pinned address when the value is not good; no sources at all (an older server) draws nothing.
  function A_sourceUrl(key, srcs, field) { var present = !!srcs && Object.prototype.hasOwnProperty.call(srcs, field); return A_facebookUrl(present ? srcs[field] : null, key) || (present ? A_PINNED[key] : null); }
  // Facebook's own Page Plugin for the water page: built only from a validated page URL, width capped at 500.
  function A_fbPluginUrl(page, width) {
    var p = A_facebookUrl(page, 'water'); if (!p) return null;
    var w = Math.max(180, Math.min(500, Math.round(+width) || 340));
    return 'https://www.facebook.com/plugins/page.php?href=' + encodeURIComponent(p) + '&tabs=timeline&width=' + w + '&height=600&small_header=true&adapt_container_width=true&hide_cover=true&show_facepile=false';
  }
  function A_noticeFilters(view) {
    var f = [['all', 'All ' + view.counts.all], ['weather', 'Weather'], ['power', 'Power'], ['water', 'Water']];
    if (view.mgr) f.push(['house', 'House']);
    return f;
  }
  // What the calendar draws on a day for notices: the notices dated that day plus the day's own brownout / deep-clean flags, one glyph per kind.
  function A_dayMarks(iso, view, flags) {
    var seen = {}, out = [];
    var add = function (k) { if (!seen[k]) { seen[k] = 1; out.push(k); } };
    ((view && view.list) || []).forEach(function (n) { if (n.date === iso && n.key !== 'rain-watch') add(n.type); });
    (flags || []).forEach(function (f) { if (f.date === iso || f.date == null) add(f.kind === 'brownout' ? 'power' : f.kind === 'deep_clean' ? 'deep_clean' : f.kind === 'maintenance' ? 'blocked' : 'note'); });
    return out.slice(0, 3);
  }
  function A_noticeDay(view, iso) { return ((view && view.list) || []).filter(function (n) { return n.date === iso && n.key !== 'rain-watch'; }); }
  // A ready-to-send, calm sentence for the guest (owner and admin only; it is copied, never sent by the app).
  function A_guestMessage(n) {
    var title = String((n && n.title) || 'a change');
    if (/\[hidden\]/i.test(title + ' ' + String((n && n.detail) || ''))) return null; // the server hid something in that text: check it before it reaches a guest
    var hasTime = /\d{1,2}(:\d{2})? ?(am|pm)\b/i.test(title), when = n && n.date ? ' on ' + dayShort(n.date) + (n.start && !hasTime ? ' ' + A_timeRange(n.start, n.end) : '') : '';
    return 'Hello, a quick note about your stay: ' + title + when + '. We will keep the house comfortable and tell you if anything changes.';
  }
  // a flag the notice of the same kind already says (an automatic brownout flag and the power notice) is said once
  function A_flagDup(flag, notices) { var t = flag.kind === 'brownout' ? 'power' : flag.kind === 'deep_clean' ? 'deep_clean' : ''; return !!t && (notices || []).some(function (n) { return n.type === t; }); }
  // ops_notice_add_v1: argument names are exactly p_type, p_title, p_date, p_start_time, p_duration_hours, p_detail, p_property_id.
  // The server is the real gate (it refuses phones, e-mails, amounts and a brownout); this only catches the empty and the oversize.
  function A_noticeAddProblem(f) {
    if (['water', 'power', 'maintenance', 'deep_clean', 'note'].indexOf(f.type) < 0) return 'Choose what kind of notice this is.';
    if (!String(f.title || '').trim()) return 'Add a short title.';
    if (String(f.title).trim().length > 80) return 'Keep the title to 80 characters.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(f.date || ''))) return 'Pick the date.';
    if (String(f.detail || '').length > 200) return 'Keep the detail to 200 characters.';
    var h = String(f.hours || '').trim(); if (h && !(+h > 0 && +h <= 72)) return 'Hours must be between 1 and 72.';
    return null;
  }
  function A_noticeAddArgs(propertyId, f) {
    var h = String(f.hours || '').trim();
    return { p_property_id: propertyId, p_type: f.type === 'power' ? 'brownout' : f.type, p_title: String(f.title).trim(), p_date: f.date, p_start_time: f.start || null, p_duration_hours: h ? +h : null, p_detail: String(f.detail || '').trim() || null };
  }
  // the server's refusal, said plainly (its own words when short and clean, else a calm default)
  var A_NOTICE_HINT = 'Put the date in the date field. No phone numbers, e-mails or amounts in the text.';
  var A_REFUSALS = [['type_not_allowed', 'Choose water, maintenance, deep cleaning or note.'], ['title_length', 'Keep the title between 1 and 80 characters.'], ['detail_length', 'Keep the detail to 200 characters.'],
    ['contact_or_amount_not_allowed', 'A number in the text reads as a phone number or an amount (meter readings do too), or there is an e-mail. Write it without those.'], ['date_out_of_range', 'Pick a date that is not too far from today.'], ['duration_out_of_range', 'Hours must be between 1 and 72.']];
  // The server's refusal said plainly. Only a refusal (22023 / P0001) is echoed; a known code becomes a plain sentence; anything else is a connection problem.
  function A_noticeAddError(e) {
    var code = e && e.code, msg = String((e && e.message) || '');
    if (code === '42501') return 'Only an owner or admin can add a notice.';
    if (code !== '22023' && code !== 'P0001') return 'No connection. Try again.';
    for (var i = 0; i < A_REFUSALS.length; i++) if (msg.indexOf(A_REFUSALS[i][0]) >= 0) return A_REFUSALS[i][1];
    return msg && msg.length <= 160 && !/[{}<>]|pgrst|sqlstate/i.test(msg) ? msg : 'The notice was not accepted. ' + A_NOTICE_HINT;
  }
  function A_plainRefusal(msg) { return A_noticeAddError({ code: '22023', message: msg }); }
  var A_CAL_TABS = ['calendar', 'notices']; // s82 H: Month and Stays are one screen; the segmented control is tap only (no swipe), these two are its tap twin and the arrow keys
  function A_calTab(part) { return part === 'notices' ? 'notices' : 'calendar'; }
  var A_SHADES = [1, 2, 3, 4, 6]; // tokens.css has --v5-g1..g4 and g6; g5 does not exist
  function A_stayShade(i) { var n = A_SHADES[((i % A_SHADES.length) + A_SHADES.length) % A_SHADES.length]; return '--A_g:var(--v5-g' + n + ');--A_gfg:var(--v5-g' + n + '-fg)'; }

  // ---- admin hub: every dashboard route, in the same groups as the admin home. Route strings are the real ones in the dashboard's routes.tsx. ----
  var A_ROLE_ACTIONS = { owner: ['manage_staff', 'read_finance', 'read_operations', 'manage_operations', 'manage_inventory', 'publish_rate_policy'], admin: ['manage_staff', 'read_finance', 'read_operations', 'manage_operations', 'manage_inventory', 'publish_rate_policy'],
    finance: ['read_finance', 'read_operations'] };
  // 6th field 'native' = the Staff app has this screen itself, for every role that sees the item: the hub hides it, the route stays valid for links (A_hubLink) and A_hubNative points at the screen.
  // 3.10.0 (board R6MHub): the hub keeps only what the app lacks (accounting, audit log and staff access; pricing until 3.11.6). Every other dashboard route is marked native: hidden from the hub,
  // still a valid route for links (A_hubLink, #door/dashboard/...), and its screen is in the app (Where it went: More, Inventory, Reports, Money, KPIs, System health).
  var A_HUB = [
    { title: 'Accounting', sub: '', items: [['finance', 'Finance', 'What needs a decision', 'wallet', 'read_finance'], ['finance/transactions', 'Transactions', 'Money in and out', 'cash', 'read_finance'], ['finance/journals', 'Journals', 'Entries', 'book', 'read_finance'],
      ['finance/statements', 'Statements', 'Reports', 'clip', 'read_finance'], ['finance/reconciliation', 'Reconciliation', 'Match the bank', 'checks', 'read_finance'], ['finance/book', 'Account book', 'Every account', 'book', 'read_finance'],
      ['finance/setup', 'Accounting setup', 'Accounts and rules', 'wrench', 'read_finance']] },
    { title: 'Pricing', sub: '', items: [['pricing', 'Pricing', 'The rate card', 'cash', 'publish_rate_policy', 'native'], ['pricing/advisor', 'Price advisor', 'Suggestions only, never changes a price', 'sparkles', 'read_finance', 'native']] }, // 3.11.6: both are the app's own Pricing tab (#pricing)
    { title: 'Audit log and staff access', sub: '', items: [['settings', 'Staff', 'Team and access', 'users', 'manage_staff'], ['settings/audit', 'Audit log', 'Who changed what', 'book', 'manage_staff'], ['settings/guest-contact', 'Guest contact', 'Who may see phones', 'lock', 'manage_staff']] },
    { title: 'In the app', sub: '', items: [['bookings', 'Bookings', 'Reservations and payments', 'clip', 'read_operations', 'native'], ['bookings/inquiries', 'Inquiries', 'Guests who asked and have not booked', 'chat', 'read_operations', 'native'],
      ['guests', 'Guests', 'Guest records', 'users', 'manage_operations', 'native'], ['guests/conversations', 'Conversations', 'Messages from guests', 'chat', 'manage_operations', 'native'], ['search', 'Search', 'Find a guest, booking or task', 'search', 'read_operations', 'native'],
      ['today', 'Today', 'The dashboard home', 'dash', 'read_operations', 'native'], ['bookings/calendar', 'Booking calendar', 'Every stay on one grid', 'calendar', 'read_operations', 'native'], ['insights', 'Insights', 'How the house is doing', 'star', 'read_finance', 'native'],
      ['inventory/counts', 'Stock counts', 'Count the shelves', 'tasks', 'manage_inventory', 'native'], ['inventory/purchases', 'Purchases', 'What was bought', 'bag', 'read_operations', 'native'],
      ['operations', 'Cleaning', 'Turnovers and inspections', 'sparkles', 'read_operations', 'native'], ['operations/work-orders', 'Work orders', 'Repairs', 'wrench', 'read_operations', 'native'],
      ['inventory', 'Inventory', 'Stock levels and usage', 'box', 'read_operations', 'native'], ['operations/tasks', 'Tasks', 'Everything that needs a person', 'tasks', 'read_operations', 'native'], ['operations/notices', 'Notices', 'Brownouts, water and house notes', 'bell', 'read_operations', 'native'],
      ['settings/health', 'System health', 'Checks and findings', 'checks', 'read_operations', 'native'], ['settings/pay-rates', 'Pay rates', 'What a clean pays', 'cash', 'manage_staff', 'native']] }
  ];
  function A_hubRoutes() { var r = []; A_HUB.forEach(function (g) { g.items.forEach(function (i) { r.push(i[0]); }); }); return r; }
  function A_hubGroups(role) {
    var acts = Object.prototype.hasOwnProperty.call(A_ROLE_ACTIONS, role) ? A_ROLE_ACTIONS[role] : [];
    return A_HUB.map(function (g) { return { title: g.title, sub: g.sub, items: g.items.filter(function (i) { return !i[5] && acts.indexOf(i[4]) >= 0; }).map(function (i) { return { route: i[0], title: i[1], sub: i[2], icon: i[3] }; }) }; })
      .filter(function (g) { return g.items.length; });
  }
  // "Already in this app": the Staff screens that replaced hub pages. Each row shows only for a role that could see the page it replaced (Pay rates: owner and admin).
  function A_hubNative(role) {
    var acts = Object.prototype.hasOwnProperty.call(A_ROLE_ACTIONS, role) ? A_ROLE_ACTIONS[role] : [];
    return [['home', 'Today', 'The day at a glance', 'house', '#home', 'read_operations'], ['calendar', 'Calendar', 'Stays, the booking calendar and notices', 'calendar', '#calendar', 'read_operations'], ['tasks', 'Tasks', 'Everything that needs a person', 'tasks', '#tasks', 'read_operations'],
      ['stock', 'Inventory', 'Stock levels and usage', 'box', '#stock', 'read_operations'], ['payrates', 'Pay rates', 'What a clean pays', 'cash', '#payrates', 'manage_staff']]
      .filter(function (n) { return acts.indexOf(n[5]) >= 0; }).map(function (n) { return { key: n[0], title: n[1], sub: n[2], icon: n[3], href: n[4] }; });
  }
  function A_hubRouteOk(route) { return typeof route === 'string' && A_hubRoutes().indexOf(route) >= 0; }
  // base 'https://x/#/today' or './admin/#/today' + 'bookings/calendar' -> '.../#/bookings/calendar'; null for a route that is not in the list.
  function A_hubDoorUrl(base, route) { return A_hubRouteOk(route) ? String(base || '').replace(/#.*$/, '') + '#/' + route : null; }

  // ---- what's new: only what this person can use ----
  // 3.11.4: the price of one night from get_rate_card_v1: a promotion that covers the day, else the base. 0 when the card cannot be read.
  function HG_rate(card, day) {
    if (!card || typeof card !== 'object') return 0;
    var p = (Array.isArray(card.promotions) ? card.promotions : []).filter(function (x) { return x && x.first_night <= day && x.last_night >= day && Number(x.nightly_rate) > 0; })[0], n = Number(p ? p.nightly_rate : card.base);
    return n > 0 && isFinite(n) ? n : 0;
  }
  var GV_NEW = ['See what guests see (3.14.0)', 'A new card on Today opens the booking site and the guest guide inside the app. The guide signs you in with your own name. Tap Back to return.'];
  function A_whatsNew(role, flags) {
    flags = flags || {};
    if (isSupplies(role)) return [{ title: 'Laundry is now called Supplies', text: 'Same work, new name: your lane, hand-off, reports and pay now say Supplies. Names in the app come from the people registered in Staff.' }, { title: 'A simpler app', text: 'Supplies: just Today and Inventory. Today shows what to pack, a progress bar, and Mark ready to tell the cleaning team. Sign out is at the bottom of Today. New in 3.9.0: everyone staying, with a face and a Call button when there is a number, and your pay with an Ask button.' }, { title: GV_NEW[0], text: GV_NEW[1] }]; // s126; 3.7.0 To do; 3.9.0 the role is supplies
    var admin = layoutForRole(role) === 'admin', mgr = canSeeGuestContact(role), items = [
      ['Laundry is now called Supplies (3.9.0)', 'The team that packs the linen and supplies is called Supplies everywhere in the app. Names come from the people registered in Staff, so a rename there shows on every screen.'],
      admin ? ['What happened last in the unit (3.15.0)', 'The Unit card on Today has three new lines: the last guest event, the last automation and the last aircon command, each with its time. The automation and aircon lines can be 5 minutes late.'] : null,
      GV_NEW,
      ['A new cleaning checklist (3.11.34)', 'Photo cards you can do in any order. Four named photos before and after, the meter photos fill in the numbers, and only the house care that is due is asked. The last tap, Room is ready, marks the room and sends the report. There is a short form for a late report.'],
      mgr ? ['Floor plan on Today (3.13.0)', 'While a guest is checked in, Today shows the floor plan of the unit. From check-out it shows the unit status. Swipe the card, or tap a name under it, to change.'] : null,
      admin ? ['Unit history (3.12.0)', 'The Unit page shows if the guest is probably in or out, temperature, electricity for each day, what the rules did, and the health of each sensor. The aircon use is an estimate.'] : null,
      mgr ? ['Letter signature (3.11.35)', 'Cassy, Templates, House details has a box for the name that signs the welcome letter in the Guest Guide.'] : null,
      mgr ? ['A question before you switch (3.11.31)', 'While a guest is checked in, or presence is detected, Control asks before it switches a plug or the aircon. Tap Cancel if it was a mistake. An empty unit does not ask.'] : null,
      mgr ? ['Unit control (3.11.28)', 'The Unit page has Control. Switch the lamp, TV, stove, kettle plug, air purifier and aircon, or All on and All off, also in a guest stay. It shows after the unit is set up for it. Devices shows each battery.'] : role === 'cleaner' ? ['Batteries, power and internet (3.11.28)', 'The Unit page shows the battery of the door lock and door sensors, and if power and internet are on. Tell admin when a battery is amber.'] : null,
      admin ? ['Needs you starts closed (3.11.25)', 'The card says how many things wait and how many are urgent. Tap it to open the list.'] : null,
      role === 'cleaner' ? ['Zones on the check-out day (3.11.24)', 'From the start of the check-out day you see the zones on Today and on the Unit page, also while the guest is still inside. You get a notice at 6 am. Do not go in until the guest has left.'] : mgr ? ['Staff see zones on the check-out day (3.11.24)', 'From the start of the check-out day the cleaner sees the zones, also while the guest is still inside, and gets a notice at 6 am. On all other days of a stay the cleaner sees only Checked in.'] : null,
      role === 'cleaner' ? ['Today follows the check-in (3.11.23)', 'When the guest checks in, To do today and Room ready change by themselves, so there is nothing more to mark.'] : null,
      admin ? null : ['Your own tasks (3.11.23)', 'Tap + on Tasks to add a task for yourself. You can edit or delete the tasks you made. A task from an admin you mark done or not done.'],
      mgr ? ['Check-in from the door code (3.11.23)', 'The first use of the guest\u2019s door code is now also the check-in, so the cards change by themselves. Staff can keep their own tasks on Tasks. The Unit page has a button to open Home Assistant when its address is set.'] : null,
      mgr ? ['Front door (3.11.22)', 'The Front door page now lists the last door activity, with See all. Where the lock API is turned on for your role, it has two buttons, Unlock and Lock. If the lock does not answer, a button opens the TTLock key.'] : null,
      mgr || role === 'cleaner' ? ['Did the door code open the door? (3.11.22)', 'After the room is marked ready, the Room ready card asks. Tap Yes or No, or "I did not try it yet". When the lock already saw the code used, the card says so and does not ask.'] : null,
      mgr ? ['Bookings and Today (3.11.21)', 'Bookings has three tabs: Bookings, Door code and Inquiries. Door code lists each confirmed guest, with no code first. Edit under a guest photo changes or removes the ID photo, with Undo for 10 seconds.'] : null,
      role === 'cleaner' ? ['A calmer Today (3.11.21)', 'One Room ready card says what happens next. What does the guest need lists the items, with Copy for Messenger. The door code is on both guest cards. Your pay opens when you tap it.'] : null,
      mgr ? ['Guest messages (3.11.18)', 'More, then Guest messages: every message by moment of the stay, with how and when it goes. Read, copy, change or add a message there.'] : null,
      mgr || role === 'cleaner' ? ['Unit status (3.11.17)', 'The Unit page says if the unit is empty, occupied or being cleaned, and when the power or internet is out. ' + (mgr ? 'It also has the doors, zones, power, air and batteries. From 28 Dec owner and admin also see the zones in a guest stay, without times. On the arrival day you can tap Ready in Unit status.' : 'Doors and zones show only when no guest stays.') + ' It shows after the sensors are linked.'] : null,
      role === 'finance' ? null : ['Receipts remember your stock items (3.11.16)', 'Report supply keeps the match you confirm. When every item on a receipt was matched before, the stock is updated by itself, with Undo. If the receipt looks added already, the app shows the earlier entry and asks once. The purchase date can be changed on the check page.'],
      mgr ? ['Door code safeguards (3.11.13)', 'A door code never leaves by itself when something looks wrong. A booking missing or cancelled, or a booking change during the stay: the code stays and Needs you asks you to keep or remove it, with whether the guest checked in, when the code was last used and the sensor. A code used in the hour before check-out keeps working up to 6 hours and ends by itself when the guest checks out, the room is ready or the next guest arrives; Remove code ends it now. Removing asks once. The Door code card has +1 h and +2 h for a late check-out, and Airbnb stays now get their code by themselves.'] : null,
      mgr ? ['Door codes read the lock (3.11.15)', 'Each Door code card now says what the lock itself has: on the lock, no end date, not in the lock\u2019s list, or couldn\u2019t check, with when it was checked and when the code was used. A code you type is checked on the lock at once, no keypad test needed. Tick the house codes once in Door settings, Lock codes.'] : null,
      role === 'cleaner' ? ['Door codes read the lock (3.11.15)', 'The guest card shows the door code only when it is on the lock. If it says Not in the lock\u2019s list, tell admin.'] : null,
      admin ? null : ['Clearer words about payments and reports (3.11.14)', 'The Pay screen, the payment message and the staff guide say plainly what a payment covers, with its dates, and ask kindly for any cleaning report not sent yet.'],
      admin ? null : ['Cleaning reports in one card (3.11.13)', 'Today shows how many cleaning reports are not sent yet in one card, with Send the report on each.'],
      mgr ? ['Door code on the guest card (3.11.12)', 'The Now and Next guest cards, on the Calendar and on Today, show the stay\u2019s door code and where it stands: set, on the lock, tested, sent. Tap it to open the Door code card on that day.'] : null,
      role === 'cleaner' ? ['Door code on the guest card (3.11.12)', 'The Now and Next guest cards on the Calendar show the door code of the guest in the house and of the next guest, and where it stands, so you can test it and help a guest at the door. Tap it to open that day.'] : null,
      mgr ? ['Door codes (3.11.11)', 'Each stay now has a Door code section on its day sheet: a suggested code, or type your own. Codes stay off the lock until the lock test passes, so the card says Waiting for the lock test for now. After that, a code starts when the unit is marked ready or at check-in time, whichever comes first, and Allow check-in now lets a guest in early. You get an alert when the lock battery is low or the lock cannot be reached, and Door code history shows the battery and the lock connection.'] : null,
      admin ? ['Average daily rate graph (3.11.8)', 'KPIs, Admin now shows how the average price of a sold night moves. It opens by month, and Week shows the last 12 weeks. Every month lists each price with its nights sold.'] : null,
      mgr ? ['One Pricing tab (3.11.6)', 'Tap nights on a calendar to give them their own price, see a suggested price, change the standard rate and the lower rate for longer stays, and work out what a night should cost. The booking site and Cassy follow within a minute, and Undo puts it back. It is under Money on Today and in More.'] : null,
      admin ? ['Reports and who is staying (3.9.0)', 'Cleaning and supplies reports are in More and on Today, with Mark reviewed. A pay request shows open at the top of Today, and Needs you lists what waits. Who is staying shows the booker, the lead guest and everyone with them; change it in one place.'] : null,
      admin ? null : ['Who is staying (3.9.0)', 'Next guest and Staying now show everyone, with a face and a Call button when there is a number. Edit changes who is staying. Your pay is open on Today.'],
      admin ? null : ['A simpler Today (3.7.0)', 'To do today comes first, with a progress bar, Start cleaning and Get ready for the next guest. Your pay and Contact admin are one tap each.'],
      mgr ? ['Edit Prepare for one stay', 'Guest request opens a short dialog of what guests ask for most. Edit list on Prepare adds or removes items for this stay only, and the supplies and cleaning teams get one alert when you tap Done.'] : null,
      ['One standard set', 'The supplies and cleaning teams tick the same standard set: the linen and what is left for the guest. The cleaning team sees what supplies packed.' + (mgr ? ' Guest request puts what a guest requested on both lists as Extra items, and Inventory says what is left for guests.' : ' What a guest requested shows as Extra items · Requested by guest.')],
      ['Ready for the next booking', 'Prepare on Today is the list for the next guest: perks first, then extra items, then the standard set with photos. Request extra items for what is missing.'],
      ['Undo works every time', 'After you mark a task done, Undo brings it back, even on a slow connection.'],
      ['Earlier months', 'The calendar goes back a year. ' + (mgr ? 'Days before last week are dashed: older stays are in the admin dashboard.' : 'Days before last week are dashed: older stays are not shown here.')],
      ['Cassy reply shows its progress', 'While a reply is written you see the step, the usual time and a Cancel button.'],
      ['Better on a tablet', 'More now lays out in two even columns with a label on every group.'],
      ['Swipes that work', 'Swipe the month grid for the next month, a task left to mark it done, and pull a sheet down by its title bar to close it. Every swipe has a button too.'],
      ['One calendar', 'Month and Stays are one screen: the month, then the next 14 days. Notices is the other tab.'],
      ['Search', 'In More, find a task or a page of the manual.'], ['A short tour', 'In More, “Show the tour” plays three short cards.'],
      ['Plain bars', 'In More, switch glass off for a calmer, easier-to-read screen. It turns on by itself on slower phones.']];
    if (flags.notices) items.push(['Notices', 'Rain watch, brownouts and water interruptions show on Today and on the calendar. Tap the weather for the forecast.']);
    items.push(['Cassy reply', 'Draft a warm reply to a guest message. You get two or three drafts to pick from.']);
    items.push(['Common links', 'The Cassy reply screen lists the Welcome guide, the Direct booking site, turn-by-turn directions and the Facebook page, each with a Copy button. Switch any of them on under the drafts to add them to the reply you copy.']);
    items.push(['Install on iPhone', 'Opened inside Messenger or Facebook, the app now shows Open in Safari. The Home Screen steps match the latest iPhone Safari.']);
    if (admin) items.push(['Expenses, with receipts', 'The Expenses page shows what the month cost. Add an expense, scan or upload its receipt, and open any row to see the receipt or fix the details.']);
    if (admin) items.push(['Clearer KPIs', 'Four headline numbers with a 12-month trend, last year beside each month, and the nights already booked ahead.']);
    items.push(['Cleaning fee', 'Ask for payment for your cleans and expenses. When you finish a clean, a card on Today takes you there.']);
    if (mgr) items.push(['Add a notice from Today', 'The Notices card has an Add a notice button. Water and Power are the first two choices.']);
    items.push(['Alerts turn on by themselves', 'Alerts now turn on by themselves when this phone allows them. If they are blocked, Today shows how to allow them.']);
    items.push(['Inventory at a glance', 'Each item says what it needs: a count, or a place on the shopping list. One tap records use or a count.']);
    items.push(['Suppliers and photos', 'Suppliers, price history and item photos are in Inventory.']);
    items.push(['Staff and admin sign-in links', 'Staff now have their own install link that lists only staff names at sign-in. The admin link still lists everyone.']);
    items.push(['Fewer kitchen photos', 'The kitchen photo card now asks for two photos, and Today shows no button on a day without a turnover.']);
    items.push(['A calmer look', 'Solid cards, one clear accent colour and an easier-to-read font. Today, Notices and Pay staff are easier to scan.']);
    if (admin) items.push(['Admin hub', 'More lists the dashboard pages the app does not have itself, in short groups.']);
    if (mgr) items.push(['Arrival checks', 'Each arriving guest shows whether the ID, the payment and the door code are in place.']);
    if (flags.notices && mgr) items.push(['Tell the guest', 'On a notice, copy a ready message to send to the guest yourself.']);
    if (mgr) items.push(['Log a booking', 'A guest who booked through Facebook, by phone or in person goes on the calendar in one sheet, from the chat or from a day. Nothing saves until you tap Save.']);
    return items.filter(Boolean).map(function (i) { return { title: i[0], text: i[1] }; });
  }

  // ================================================================ E_ streamline pass (s81, lane E) ================================================
  // ---- the one notification pill: what needs a person, counted once ----
  // Groups in priority order. n counts rows in the first six; notices are shown in the sheet but never counted (the Notices card carries them).
  var E_SECTIONS = [['risk', 'Turnover at risk'], ['overdue', 'Overdue'], ['due', 'Due today'], ['clash', 'Clash days'], ['air', 'Airbnb dates'], ['miss', 'Reports not in'], ['confirm', 'To confirm'], ['pay', 'Pay staff'], ['review', 'To review'], ['inbox', 'Inbox'], ['gname', 'Guide names'], ['warn', 'Warnings'], ['find', 'Findings'], ['stock', 'Low stock'], ['notice', 'Notices today and tomorrow']];
  var E_MAX_ROWS = 3;
  // "Brownout Fri 16 Oct, 1:00 to 4:00 pm": the one time format used everywhere (not the 24-hour "13:00, 3 h" of the Stays list)
  function E_brownTitle(w, b) {
    var d = w.detail || {}, m = /^(\d{1,2}):(\d{2})/.exec(String(d.time || '')), h = +d.hours, head = 'Brownout' + (d.date ? ' ' + dayShort(d.date) : '');
    if (!m) return b.head;
    var s = +m[1] * 60 + +m[2], e = h > 0 ? s + Math.round(h * 60) : null;
    var from = fmtTime(pad(+m[1]) + ':' + m[2]), to = e != null && e < 1440 ? fmtTime(pad(Math.floor(e / 60)) + ':' + pad(e % 60)) : '';
    if (!to) return head + ', ' + from;
    var sa = from.slice(-2), sb = to.slice(-2); return head + ', ' + (sa === sb ? from.slice(0, -3) : from) + ' to ' + to; // "1:00 to 4:00 pm", "10:00 am to 1:00 pm"
  }
  function E_warnKey(w) { return w.kind + '|' + (w.title || '') + '|' + ((w.detail && w.detail.date) || '') + (w.kind === 'verifier' && (w.key || (w.detail && w.detail.key)) ? '|' + (w.key || w.detail.key) : ''); } // D-463: two checks with one title are two rows, each with its own key
  function E_dueSub(t, today) { var l = t.due_at ? taskDueLabel(t.due_at, today) : ''; return l; }
  // i = { role, today, error, lastAt, ready:{payload,tasks,bookings,notices}, tasks:[open or all tasks], clashDays:[iso], bookings:n, inbox:n|null, warnings:[], notices:[A_noticesView list] }
  // -> { phase: 'loading'|'clear'|'items'|'offline', n, top, topWord, tone, sections:[{key,label,rows,shown,more}], pill:{text,short,dot,glyph,aria}, empty }
  function E_attention(i) {
    i = i || {}; var role = i.role, today = i.today || manilaToday(), rd = i.ready || {};
    var money = layoutForRole(role) === 'admin', mgr = canSeeGuestContact(role), canBk = canSeeBookingsToConfirm(role);
    var by = { risk: [], overdue: [], due: [], clash: [], air: [], miss: [], confirm: [], pay: [], review: [], inbox: [], gname: [], warn: [], find: [], stock: [], notice: [] }, taken = {}, vfOn = mgr && Array.isArray(i.vf);
    // D-463: with the server's findings list loaded, a verifier_findings task is that finding: it is the Findings row, never also a risk, overdue or due row
    i = Object.assign({}, i); if (vfOn) i.tasks = (Array.isArray(i.tasks) ? i.tasks : []).filter(function (t) { return !(t && t.source === 'verifier_findings'); });
    (Array.isArray(i.tasks) ? i.tasks : []).forEach(function (t) {
      if (!t || t.status === 'done') return;
      var key = t.source + ':' + t.id, due = taskDue(t.due_at, today);
      if (t.blocks_arrival) { taken[key] = 1; by.risk.push({ group: 'risk', id: key, glyph: 'alert', title: t.title, sub: 'Blocks the next arrival' + (E_dueSub(t, today) ? ' · ' + E_dueSub(t, today) : ''), go: { kind: 'tasks', filter: 'blocks' } }); }
    });
    (Array.isArray(i.tasks) ? i.tasks : []).forEach(function (t) {
      if (!t || t.status === 'done' || taken[t.source + ':' + t.id] || taskDue(t.due_at, today) !== 'overdue') return;
      by.overdue.push({ group: 'overdue', id: t.source + ':' + t.id, glyph: 'alert', title: t.title, sub: E_dueSub(t, today), go: { kind: 'tasks', filter: 'due' } });
    });
    // due today is counted too, so the pill and the Tasks tab badge (overdue + due today) always agree
    (Array.isArray(i.tasks) ? i.tasks : []).forEach(function (t) {
      if (!t || t.status === 'done' || taken[t.source + ':' + t.id] || taskDue(t.due_at, today) !== 'today') return;
      by.due.push({ group: 'due', id: t.source + ':' + t.id, glyph: 'clock', title: t.title, sub: E_dueSub(t, today) || 'Due today', go: { kind: 'tasks', filter: 'due' } });
    });
    if (money && Array.isArray(i.clashes)) { // s91: one row per overlapping pair of bookings, from the app: { key, a, b, from, to (last night), nights, first (first clash night) }
      i.clashes.forEach(function (c) {
        if (!c || !c.key || typeof c.first !== 'string' || c.first < today || c.first > addDays(today, 59)) return;
        by.clash.push({ group: 'clash', id: c.key, glyph: 'alert', title: 'Clash: ' + c.a + ' and ' + c.b + ' overlap', sub: A_rangeLabel(c.from, c.to) + ' · ' + plural(c.nights, 'night') + ' · one booking needs to move', go: { kind: 'day', date: c.first }, when: c.first, near: c.first <= addDays(today, 3) });
      });
    } else if (money) {
      var seen = {}; (Array.isArray(i.clashDays) ? i.clashDays : []).slice().sort().forEach(function (d) {
        if (typeof d !== 'string' || d < today || d > addDays(today, 59) || seen[d]) return; seen[d] = 1;
        by.clash.push({ group: 'clash', id: d, glyph: 'alert', title: 'Two guests on ' + dayShort(d), sub: 'One booking needs to move', go: { kind: 'day', date: d }, when: d, near: d <= addDays(today, 3) });
      });
    }
    if (/^(owner|admin)$/.test(role || '') && Array.isArray(i.air)) i.air.forEach(function (g) { // D-463: a direct stay whose nights are still open on Airbnb
      if (!g || !g.key || typeof g.first !== 'string' || g.first > addDays(today, 365)) return;
      (Array.isArray(g.ranges) && g.ranges.length ? g.ranges : [{ from: g.first, to: g.to }]).forEach(function (r) { // one row per run of open nights, never first-to-last across a gap
        by.air.push({ group: 'air', id: g.key + ':' + r.from, glyph: 'calendar', word: 'Airbnb block', title: 'Block ' + A_rangeLabel(r.from, r.to), sub: g.who + ' · not on Airbnb yet', go: { kind: 'day', date: r.from }, when: r.from, who: g.who, to: r.to, near: r.from <= addDays(today, 3) });
      });
    });
    // missing_report_nudge (Dec 23): a check-out with no cleaning report, for the first 3 days (from day 4 it is the Follow-ups task missed-cleaning-alert opens)
    if (money) missingList(i.missing, today).forEach(function (r) {
      if (r.days_late > 3) return; var st = missingStay(r);
      by.miss.push({ group: 'miss', id: 'miss:' + r.checkout_date, glyph: 'clip', word: 'Report not in', title: 'Cleaning report not in · ' + dayLabel(r.checkout_date) + ' check-out', sub: (st ? st + ' · ' : '') + 'The cleaner has a reminder in the app', go: { kind: 'day', date: r.checkout_date }, when: r.checkout_date });
    });
    var bn = canBk ? bookingsToConfirmCount(i.bookings) : 0;
    if (bn > 0) by.confirm.push({ group: 'confirm', id: 'confirm', glyph: 'clip', n: bn, title: plural(bn, 'booking') + ' to confirm', sub: typeof i.oldest === 'string' && /^\d{4}-\d{2}-\d{2}/.test(i.oldest) ? 'Oldest waiting since ' + dayLabel(i.oldest.slice(0, 10)) : 'Open the pending bookings', go: { kind: 'bookings' } });
    // s91: pay requests waiting and transactions waiting for review (owner, admin, finance); each is one row with its count
    var pn = money && typeof i.pay === 'number' && i.pay > 0 ? Math.floor(i.pay) : 0, rn = money && typeof i.review === 'number' && i.review > 0 ? Math.floor(i.review) : 0;
    if (pn > 0) by.pay.push({ group: 'pay', id: 'pay', glyph: 'wallet', n: pn, title: plural(pn, 'pay request') + ' waiting', sub: 'Pay by QR, then add the proof', go: { kind: 'pay' } });
    if (rn > 0) by.review.push({ group: 'review', id: 'review', glyph: 'cash', n: rn, title: plural(rn, 'transaction') + ' to review', sub: 'Check each one, then approve', go: { kind: 'review' } });
    var inn = mgr && typeof i.inbox === 'number' && i.inbox > 0 ? Math.floor(i.inbox) : 0;
    if (inn > 0) by.inbox.push({ group: 'inbox', id: 'inbox', glyph: 'chat', n: inn, title: inn === 1 ? '1 message to answer' : inn + ' messages to answer', sub: 'Guests waiting for a reply', go: { kind: 'inbox' } });
    // D-471: guide names waiting for a tap (owner and admin only; the list comes from staff_guide_names_v1, null when the function is missing or refused)
    var gnl = mgr && Array.isArray(i.gname) ? i.gname : [];
    if (!gnl.length && mgr && i.gfuse === true) by.gname.push({ group: 'gname', id: 'gname', glyph: 'chat', n: 0, title: 'Many guide names today', sub: 'New ones are not listed.', go: { kind: 'gname' } }); // C3: the 40-name fuse is blown and the list is empty
    if (gnl.length) { var gnow = typeof i.now === 'number' ? i.now : Date.now(), gold = gnl.reduce(function (a, g) { var t = Date.parse(g.firstSeen); return isFinite(t) && (a == null || t < a) ? t : a; }, null);
      by.gname.push({ group: 'gname', id: 'gname', glyph: 'chat', n: gnl.length, title: gnl.length === 1 ? '1 guide name to check' : (gnl.length >= 20 ? '20 or more' : gnl.length) + ' guide names to check', sub: GN_waiting(gold == null ? '' : new Date(gold).toISOString(), gnow), go: { kind: 'gname' } }); }
    var sreq = mgr ? Math.floor(+i.sreq) : 0; // guide access: staff phones waiting to be remembered; its own row only when no guide name needs a look (the name sheet has a button for them)
    if (sreq >= 1 && !gnl.length && i.gfuse !== true) by.gname.push({ group: 'gname', id: 'gname', glyph: 'chat', n: Math.min(sreq, 5), title: sreq === 1 ? '1 phone to remember' : Math.min(sreq, 5) + ' phones to remember', sub: 'Staff asked to be remembered', go: { kind: 'sphones' } });
    var brown = {};
    orderWarnings(foldLowStock((Array.isArray(i.warnings) ? i.warnings : []).filter(function (w) { return w && w.kind && (w.kind !== 'verifier' || (mgr && !vfOn)); }), i.shopNames)).forEach(function (w) {
      if (w.kind === 'brownout') {
        var b = brownoutText(w), d = w.detail && w.detail.date; if (d) brown[d] = 1;
        if (i.info) return; // s91: on the Needs action board a brownout is information (Heads-up), not an action
        by.warn.push({ group: 'warn', id: E_warnKey(w), glyph: 'alert', word: 'Brownout' + (d ? ' ' + dayShort(d).split(' ')[0] : ''), title: E_brownTitle(w, b), sub: b.rest, go: { kind: 'notices' } });
      } else if (w.kind === 'inventory') {
        if (w.detail && w.detail.folded) { by.warn.push({ group: 'warn', id: 'low-stock', glyph: 'box', word: 'Low stock', title: w.title, sub: w.detail.sub, go: { kind: 'inventory' }, stock: { name: w.title, text: '', sub: w.detail.sub } }); return; }
        var l = lowStockText(w); by.warn.push({ group: 'warn', id: E_warnKey(w), glyph: 'alert', word: 'Low stock', title: 'Low stock · ' + l.rest, sub: 'Inventory', go: { kind: 'inventory' }, stock: lowStockParts(w) });
      } else by.warn.push({ group: 'warn', id: E_warnKey(w), glyph: 'info', word: 'System check', title: 'System check · ' + (w.title || ''), sub: 'Needs a person to look', go: { kind: 'warn', key: E_warnKey(w) } });
    });
    // s91: house items from notices_v1. The same finding or low-stock item can arrive as a payload warning too; a warning that already says it wins, so nothing is counted twice.
    var allW = Array.isArray(i.warnings) ? i.warnings : [], hasInv = allW.some(function (w) { return w && w.kind === 'inventory'; }), wvKeys = {};
    allW.forEach(function (w) { if (w && w.kind === 'verifier') { var k = findingKey(w, i.tasks); if (k) wvKeys[k] = 1; wvKeys['t:' + w.title] = 1; } });
    var houseLow = [];
    (mgr && Array.isArray(i.house) ? i.house : []).forEach(function (h) {
      if (!h || !h.title) return;
      if (h.kind === 'finding') { if (vfOn) return; if (wvKeys[h.id] || wvKeys['t:' + h.title]) return; by.find.push({ group: 'find', id: h.id, glyph: 'alert', word: 'Finding', title: h.title, sub: h.detail || 'Needs a person to look', go: { kind: 'finding', key: h.id } }); }
      else if (h.kind === 'low_stock') { if (hasInv) return; houseLow.push(h); }
    });
    if (houseLow.length === 1) { var h = houseLow[0]; by.stock.push({ group: 'stock', id: h.key || h.id, glyph: 'box', word: 'Low stock', title: h.title, sub: h.detail || 'Inventory', go: { kind: 'inventory' }, stock: { name: String(h.title).replace(/^Low stock:\s*/i, ''), text: h.detail ? String(h.detail) : '' } }); }
    else if (houseLow.length) { var hf = lowFoldRow(houseLow.map(lowName)); by.stock.push({ group: 'stock', id: 'low-stock', glyph: 'box', word: 'Low stock', title: hf.title, sub: hf.sub, go: { kind: 'inventory' }, stock: { name: hf.title, text: '', sub: hf.sub } }); }
    if (vfOn) i.vf.forEach(function (f) { by.find.push({ group: 'find', id: f.key, glyph: 'alert', word: 'Finding', title: f.title, sub: f.sub || 'Needs a person to look', go: { kind: 'checks', key: f.key }, vf: true, red: f.severity === 'red' }); }); // D-463: the server's own list is the one source when it answers
    var tomorrow = addDays(today, 1);
    (Array.isArray(i.notices) ? i.notices : []).forEach(function (n) {
      if (!n || !n.date || (n.date !== today && n.date !== tomorrow)) return;
      if (n.type === 'power' && brown[n.date]) return; // the brownout warning already says it
      by.notice.push({ group: 'notice', id: n.key, glyph: (A_NOTICE_TYPES[n.type] || A_NOTICE_TYPES.note).icon, title: n.title, sub: n.sub || '', go: { kind: 'notices' } });
    });
    var counted = ['risk', 'overdue', 'due', 'clash', 'air', 'miss', 'confirm', 'pay', 'review', 'inbox', 'gname', 'warn', 'find', 'stock'], n = 0, first = null;
    counted.forEach(function (k) { n += by[k].length; if (!first && by[k].length) first = k; });
    var top = '', word = '', tone = 'ok';
    if (first) {
      var rs = by[first], c = rs.length;
      top = first === 'risk' ? 'Turnover at risk' : first === 'overdue' ? c + ' overdue' : first === 'due' ? c + ' due today' : first === 'clash' ? (c === 1 ? 'Clash day' : c + ' clash days') : first === 'confirm' ? rs[0].n + ' to confirm' : first === 'inbox' ? rs[0].n + ' in inbox' : first === 'gname' ? rs[0].title : rs[0].word;
      word = first === 'risk' ? (c === 1 ? '1 blocks arrival' : c + ' block arrival') : first === 'overdue' ? 'Overdue' : first === 'due' ? 'Due today' : first === 'due' ? 'Due today' : first === 'clash' ? (c === 1 ? 'Clash day' : 'Clash days') : first === 'confirm' ? 'To confirm' : first === 'inbox' ? 'In inbox' : first === 'gname' ? 'Guide name' : rs[0].word;
      if (first === 'pay' || first === 'review') { word = first === 'pay' ? 'To pay' : 'To review'; top = rs[0].title; } else if (first === 'find' || first === 'stock') { word = first === 'find' ? 'Finding' : 'Low stock'; top = rs[0].title; }
      tone = first === 'risk' || first === 'overdue' || first === 'clash' ? 'danger' : 'warn';
    }
    var sections = E_SECTIONS.filter(function (s) { return by[s[0]].length; }).map(function (s) {
      var rows = by[s[0]]; return { key: s[0], label: s[1], rows: rows, shown: rows.slice(0, E_MAX_ROWS), more: rows.length > E_MAX_ROWS ? rows.length : 0 };
    });
    // a source this role depends on that failed (a missing feature is not a failure) means the pill cannot say All clear
    var fl = i.failed || {}, failed = !!fl.tasks || (money && (!!fl.notices || (canBk && !!fl.bookings)));
    var ready = !!rd.payload && !!rd.tasks && (!money || ((!canBk || !!rd.bookings) && !!rd.notices)), offlineKind = !i.errorKind || i.errorKind === 'network';
    var phase = i.error ? (offlineKind ? 'offline' : 'stale') : !ready ? 'loading' : failed && !n ? 'stale' : n ? 'items' : 'clear';
    var shown = n > 99 ? '99+' : String(n), pill;
    if (phase === 'loading') pill = { text: 'Loading', short: 'Loading', dot: 'idle', glyph: 'refresh', aria: 'Loading what needs attention' };
    else if (phase === 'offline') pill = { text: 'No connection', short: 'No connection', dot: 'idle', glyph: 'info', aria: 'No connection.' + (i.lastAt ? ' Showing the last update from ' + clockLabel(i.lastAt) + '.' : '') + ' Opens the list' };
    else if (phase === 'stale') pill = { text: 'Could not update', short: 'Could not update', dot: 'idle', glyph: 'info', aria: 'Could not update.' + (i.lastAt ? ' Showing the last update from ' + clockLabel(i.lastAt) + '.' : '') + ' Opens the list' };
    else if (phase === 'clear') pill = { text: 'All clear', short: 'All clear', dot: 'ok', glyph: 'check', aria: 'All clear. Nothing needs attention. Opens the list' };
    else pill = { text: (first === 'risk' && n === by.risk.length + by.overdue.length + by.due.length ? shown + (n === 1 ? ' task' : ' tasks') : shown) + ' · ' + word, short: shown + ' to check', dot: tone === 'danger' ? 'bad' : 'warn', glyph: tone === 'danger' ? 'alert' : 'clock',
      aria: n === 1 ? '1 thing to look at: ' + top.toLowerCase() + '. Opens the list' : shown + ' things to look at. Most urgent: ' + top.toLowerCase() + '. Opens the list' };
    var empty = !sections.length;
    return { partial: failed && n > 0, phase: phase, n: n, top: top, topWord: word, tone: tone, sections: sections, pill: pill, empty: empty, say: phase === 'items' ? shown + (n === 1 ? ' thing' : ' things') + ' to look at' : phase === 'clear' ? 'All clear' : phase === 'offline' ? 'No connection' : phase === 'stale' ? 'Could not update' : '' };
  }

  // ================================================================ s91: the "Needs action" board on Home (owner, admin, finance) ================================================
  // Built from the same CS.E_attention result as the pill, so the two always agree: board.n === att.n (every row carries a weight = the items it stands for).
  // Tiers, most urgent first: 1 red (blocks the next arrival, overdue, a clash within 3 days), 2 a guest is waiting (inbox, then bookings to confirm),
  // 3.4.77 (W1): one line under the greeting about the guest in the house: first name only, nights still to go. '' when nobody is in the house or the name is empty.
  function A_guestLine(guest, today) {
    var first = String((guest && guest.guest_name) || '').trim().split(/\s+/)[0]; if (!first || !guest.checkout_date || !today) return '';
    var n = daysBetween(today, guest.checkout_date);
    if (guest.checkin_date === today) return first + (/s$/i.test(first) ? '\u2019' : '\u2019s') + ' stay starts today' + (n > 0 ? ' · ' + plural(n, 'night') : ''); // the calendar cannot say that the guest came in
    return first + ' is settled in' + (n > 0 ? ' · ' + plural(n, 'night') + ' to go' : n === 0 ? ' · checks out today' : '');
  }
  // 3 due today and later clashes, 4 information (pay, system checks, low stock, review). Soonest first inside a tier. Two or more system checks, or low-stock items, fold into one row.
  // At most 5 rows: with more, the first 4 and one "See all N" row that opens the attention sheet.
  function A_spanShort(a, b) { // '13:00','16:00' -> '1-4 pm'; '10:00','14:30' -> '10 am-2:30 pm'
    var x = /^(\d{1,2}):(\d{2})/.exec(String(a || '')), y = /^(\d{1,2}):(\d{2})/.exec(String(b || '')); if (!x) return '';
    function one(m, mer) { var h = +m[1] % 12 || 12; return h + (+m[2] ? ':' + m[2] : '') + (mer ? ' ' + (+m[1] >= 12 ? 'pm' : 'am') : ''); }
    if (!y) return one(x, true);
    return (+x[1] >= 12) === (+y[1] >= 12) ? one(x, false) + '-' + one(y, true) : one(x, true) + '-' + one(y, true);
  }
  function B_cap(t) { t = String(t || ''); return t.charAt(0).toUpperCase() + t.slice(1); }
  function B_stockTitle(r) {
    var s = r.stock || {};
    if (s.qty != null) return B_cap(s.name) + ': ' + s.qty + (s.unit ? ' ' + s.unit : '') + ' left' + (s.below != null ? ' (reorder at ' + s.below + ')' : '');
    return B_cap(s.name || r.title) + (s.text ? ': ' + s.text : '');
  }
  // o.flat (3.11.0, board TodayAfter; Needs you on the admin Today): one row per kind, red first, then amber (due today, a clash, an Airbnb block within 3 days), the rest grey; no cap and no See all row (it is a link at the foot).
  function A_board(att, o) {
    if (o && o.flat) return LC_board(A_board(att));
    var cand = [], finds = [], stocks = [], ix = 0; att = att || {};
    function add(o) { o.i = ix++; o.count = o.count || 0; cand.push(o); }
    (att.sections || []).forEach(function (s) {
      var r = s.rows || [], k = s.key; if (k === 'notice' || !r.length) return;
      r.forEach(function (x) {
        if (k === 'find' || (k === 'warn' && x.go && x.go.kind === 'warn')) finds.push(x);
        else if (k === 'stock' || (k === 'warn' && x.go && x.go.kind === 'inventory')) stocks.push(x);
      });
      if (k === 'risk') r.forEach(function (x) { add({ key: 'risk:' + x.id, group: 'risk', tier: 1, tone: 'bad', glyph: 'alert', title: 'At risk: ' + x.title, sub: x.sub || '', weight: 1, go: x.go }); });
      else if (k === 'overdue' || k === 'due') add({ key: k, group: k, tier: k === 'overdue' ? 1 : 3, tone: k === 'overdue' ? 'bad' : 'warn', glyph: k === 'overdue' ? 'alert' : 'clock', title: (k === 'overdue' ? 'Overdue: ' : 'Due today: ') + plural(r.length, 'task'),
        sub: r[0].title + (r.length > 1 ? ' and ' + (r.length - 1) + ' more' : ''), weight: r.length, go: { kind: 'tasks', filter: 'due' } });
      else if (k === 'clash') r.forEach(function (x) { add({ key: 'clash:' + x.id, group: 'clash', tier: x.near ? 1 : 3, tone: x.near ? 'bad' : 'warn', glyph: 'alert', title: x.title, sub: x.sub || '', when: x.when, weight: 1, go: x.go }); });
      else if (k === 'air') r.forEach(function (x) { add({ key: 'air:' + x.id, group: 'air', tier: x.near ? 2.8 : 3.2, tone: 'warn', glyph: 'calendar', title: x.title, sub: x.sub || '', when: x.when, weight: 1, go: x.go, near: !!x.near, who: x.who || '', to: x.to || '' }); });
      else if (k === 'miss') r.forEach(function (x) { add({ key: 'miss:' + x.id, group: 'miss', tier: 3, tone: 'warn', glyph: 'clip', title: x.title, sub: x.sub || '', when: x.when, weight: 1, go: x.go }); });
      else if (k === 'inbox') add({ key: 'inbox', group: 'inbox', tier: 2, tone: 'warn', glyph: 'chat', title: r[0].title, sub: r[0].sub, count: r[0].n, weight: 1, go: r[0].go });
      else if (k === 'gname') add({ key: 'gname', group: 'gname', tier: 2, tone: 'warn', glyph: 'chat', title: r[0].title, sub: r[0].sub, count: r[0].n, weight: 1, go: r[0].go });
      else if (k === 'confirm') add({ key: 'confirm', group: 'confirm', tier: 2.5, tone: 'warn', glyph: 'clip', title: r[0].title, sub: r[0].sub, count: r[0].n, weight: 1, go: r[0].go });
      else if (k === 'pay' || k === 'review') add({ key: k, group: k, tier: 4, tone: 'info', glyph: r[0].glyph, title: r[0].title, sub: r[0].sub, count: r[0].n, weight: 1, go: r[0].go });
      else if (k === 'warn') r.forEach(function (x) { if (!x.go || (x.go.kind !== 'warn' && x.go.kind !== 'inventory')) add({ key: 'warn:' + x.id, group: 'warn', tier: 3, tone: 'warn', glyph: x.glyph, title: x.title, sub: x.sub || '', weight: 1, go: x.go }); });
    });
    if (finds.length === 1) { var f = finds[0]; add({ key: f.group + ':' + f.id, group: f.group, tier: 4, tone: 'info', glyph: 'alert', title: String(f.title).replace(/^System check · /, ''), sub: f.vf ? f.sub : 'Each one opens its fix', weight: 1, go: f.go, single: true, red: !!f.red }); }
    else if (finds.length) { var vf = finds[0].vf; add({ key: 'find:all', group: 'find', tier: 4, tone: 'info', glyph: 'alert', title: finds.length + ' system checks', sub: vf ? 'Read each one and close it here' : 'Each one opens its fix', count: finds.length, weight: finds.length, go: vf ? { kind: 'checks', key: null } : { kind: 'finding', key: null } }); }
    if (stocks.length === 1) add({ key: stocks[0].group + ':' + stocks[0].id, group: 'stock', tier: 4, tone: 'info', glyph: 'box', title: B_stockTitle(stocks[0]), sub: (stocks[0].stock && stocks[0].stock.sub) || 'Inventory', weight: 1, go: { kind: 'inventory' } });
    else if (stocks.length) add({ key: 'stock:all', group: 'stock', tier: 4, tone: 'info', glyph: 'box', title: stocks.length + ' items low', sub: stocks.slice(0, 2).map(function (x) { return (x.stock && x.stock.name) || x.title; }).map(B_cap).join(', ') + (stocks.length > 2 ? ' and ' + (stocks.length - 2) + ' more' : ''), count: stocks.length, weight: stocks.length, go: { kind: 'inventory' } });
    cand.sort(function (a, b) { return a.tier - b.tier || String(a.when || '~').localeCompare(String(b.when || '~')) || a.i - b.i; });
    var n = cand.reduce(function (a, r) { return a + r.weight; }, 0), rows = cand;
    if (cand.length > 5) {
      var rest = cand.slice(4), w = rest.reduce(function (a, r) { return a + r.weight; }, 0);
      rows = cand.slice(0, 4).concat([{ key: 'more', group: 'more', tier: 9, tone: 'info', glyph: 'tasks', title: 'See all ' + n, sub: w + ' more to look at', count: 0, weight: w, go: { kind: 'all' }, more: true }]);
    }
    var urg = cand.filter(function (r) { return r.tier < 2; });
    return { n: n, rows: rows, all: cand, top: rows.some(function (r) { return r.tier < 3; }), urgent: urg.length, urgentRisk: urg.filter(function (r) { return r.group === 'risk'; }).length };
  }
  // 3.11.0 (board TodayAfter): the board as Needs you draws it. b = A_board(att); every row keeps its weight, so the count stays the same number.
  function LC_board(b) {
    var by = {}, rows = [], ord = { risk: 1, overdue: 1, clash: 1, due: 2, air: 3, inbox: 5, confirm: 5, gname: 6 };
    b.all.forEach(function (r) {
      var was = by[r.group], x;
      if (was && (r.group === 'risk' || r.group === 'air')) { was.weight += r.weight; was.more = (was.more || 0) + 1; was.urg += r.group === 'risk' || r.near ? 1 : 0; return; }
      x = Object.assign({}, r); delete x.more; rows.push(x); if (!was) by[r.group] = x;
      if (r.group === 'risk') { x.title = String(r.title).replace(/^At risk: /, ''); x.sub = String(r.sub).replace(/ \u00b7 (.)/g, function (m, c) { return ', ' + c.toLowerCase(); }); }
      if (r.group === 'clash') x.sub = String(r.sub).replace(/(\w)-(\d)/g, '$1 to $2').replace(/ \u00b7 /g, ', ');
      if (r.group === 'miss') { x.title = String(r.title).replace(/ \u00b7 /, ', '); x.sub = String(r.sub).replace(/ \u00b7 (?=The cleaner)/, '. ').replace(/ \u00b7 /g, ', '); } // 3.10.0's report not in, in the flat list's own words
      x.urg = r.tier < 2 ? r.weight : r.group === 'due' ? r.weight : r.group === 'clash' || (r.group === 'air' && r.near) ? 1 : 0;
    });
    rows.forEach(function (r) {
      if (r.group === 'risk' && r.more) r.sub += '. ' + r.more + ' more like this';
      if (r.group === 'air') { r.title = 'Block ' + R6B_range(r.when, r.to) + ' on Airbnb'; r.sub = r.who + (r.more ? '. ' + plural(r.more, 'more stay') + ' after this one' : ''); }
      r.folded = r.more || 0; delete r.more; r.tone = r.tone === 'bad' ? 'bad' : r.urg ? 'warn' : 'info'; r.rank = r.urg ? ord[r.group] || 4 : (ord[r.group] || 4) >= 5 ? ord[r.group] : r.group === 'air' ? 4 : 8;
    });
    rows.sort(function (a, c) { return a.rank - c.rank || a.i - c.i; });
    return { n: b.n, rows: rows, all: b.all, top: b.top, urgent: rows.reduce(function (a, r) { return a + r.urg; }, 0), urgentRisk: b.urgentRisk };
  }
  function LC_nights(l) { // the nights to block, in words: "24, 25 and 26 Dec", "30, 31 Dec and 1 Jan"
    var p = (l || []).map(function (d, i, a) { return i + 1 < a.length && a[i + 1].slice(0, 7) === d.slice(0, 7) ? String(+d.slice(8, 10)) : dayLabel(d); });
    return p.length < 2 ? p.join('') : p.slice(0, -1).join(', ') + ' and ' + p[p.length - 1];
  }
  // The informational group: notices_v1 notices still in the future (a brownout or a water cut is information, not an action). gone = notice keys just closed.
  // Only a notice that has an id and was added by hand (manual or staff) can be closed, and only by an owner or admin.
  function A_heads(view, role, o) {
    o = o || {}; var gone = o.gone || {}, mgr = role === 'owner' || role === 'admin';
    return (view && Array.isArray(view.list) ? view.list : []).filter(function (n) { return !gone[n.key]; }).map(function (n) {
      return { key: n.key, id: n.id || '', type: n.type, title: n.title, sub: [n.date && n.date !== o.today ? dayShort(n.date) : '', A_spanShort(n.start, n.end), n.detail || n.source].filter(Boolean).join(' · '), detail: n.detail || '', date: n.date || null, url: n.url || null,
        closable: mgr && !!n.id && (n.raw === 'manual' || n.raw === 'staff') };
    });
  }

  // ================================================================ H_ shell pass (s82, lane H) ================================================
  // A notice link is only ever an https address with no credentials; anything else is dropped (the notice then links to its source page as before).
  function H_noticeUrl(u) {
    if (typeof u !== 'string' || u.length > 500) return null;
    try { var x = new URL(u); return x.protocol === 'https:' && !x.username && !x.password && x.hostname.indexOf('.') > 0 ? x.href : null; } catch (e) { return null; }
  }
  // F11: the row title is the kind and the day, the sub-line the time and the place, so a title stays on one line at 320 px.
  var H_HEADS = { power: 'Brownout', water: 'Water off' };
  function H_noticeHead(n) {
    var time = n && n.date && H_HEADS[n.type] ? A_timeRange(n.start, n.end) : '';
    if (!time) return { title: n ? String(n.title || '') : '', sub: n ? String(n.sub || '') : '' };
    return { title: H_HEADS[n.type] + ' · ' + dayShort(n.date), sub: [time, n.source].filter(Boolean).join(' · ') };
  }
  // F13: on a very small phone the weather line is "29° cloudy".
  function H_weatherShort(temp, desc, narrow) {
    var d = String(desc || '').toLowerCase().trim();
    if (narrow && d.indexOf(' ') > 0) d = d.split(/\s+/).pop();
    return Math.round(+temp) + '° ' + d;
  }
  // The "Next 14 days" list: stays that arrive or leave in the window, by the day that matters. skip(st) drops the stays already drawn as full cards.
  function H_agenda(stays, today, span, skip) {
    var end = addDays(today, span || 14), out = [];
    (stays || []).forEach(function (st) {
      if (!st || st.checkout_date < today || (skip && skip(st))) return;
      var arrives = st.checkin_date > today && st.checkin_date <= end, leaves = st.checkout_date >= today && st.checkout_date <= end;
      if (!arrives && !leaves && st.checkin_date !== today) return;
      var kind = st.checkin_date >= today ? 'arrive' : 'house', day = kind === 'arrive' ? st.checkin_date : st.checkout_date;
      out.push({ st: st, kind: kind, day: day });
    });
    return out.sort(function (a, b) { return a.day < b.day ? -1 : a.day > b.day ? 1 : String(a.st.guest_name || '') < String(b.st.guest_name || '') ? -1 : 1; });
  }
  // MF2: three booleans per stay, owner and admin only, and only when the server sent the field. Anything else is "no row".
  function H_ready(raw, role, noId) { // noId (s105): the Today card already owns the ID state; the chips and the line leave it out
    var r0 = H_ready0(raw, role); if (!r0 || !noId) return r0;
    r0.id = null; return r0.paid === null && r0.door_code === null ? null : r0;
  }
  function H_ready0(raw, role) {
    if (!canSeeGuestContact(role) || !raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    // each of the three is true, false or null; null is "not known yet" and draws nothing at all (never as missing)
    var r = {}; ['id', 'paid', 'door_code'].forEach(function (k) { r[k] = typeof raw[k] === 'boolean' ? raw[k] : null; });
    ['owed', 'paid_amount'].forEach(function (k) { if (typeof raw[k] === 'number' && isFinite(raw[k]) && raw[k] >= 0) r[k] = raw[k]; }); // 3.4.72: the amounts, when the server sends them
    if (r.door_code === false && typeof raw.door_miss === 'string' && raw.door_miss) r.door_miss = raw.door_miss; // door codes (draft): the next step in words ("Door code to send")
    return r.id === null && r.paid === null && r.door_code === null ? null : r;
  }
  function H_readyChips(r) {
    if (!r) return [];
    var out = []; if (r.id !== null) out.push({ key: 'id', ok: r.id, word: r.id ? 'ID on file' : 'No ID yet' });
    if (r.paid !== null) out.push({ key: 'paid', ok: r.paid, word: r.paid ? 'Paid' : r.owed > 0 && r.paid_amount > 0 ? '\u20b1' + r.owed.toLocaleString('en-US') + ' owed \u00b7 \u20b1' + r.paid_amount.toLocaleString('en-US') + ' paid' : 'Not paid yet' }); // 3.4.72: no "Not paid yet" once part is paid
    if (r.door_code !== null) out.push({ key: 'door_code', ok: r.door_code, word: r.door_code ? 'Door code set' : r.door_miss || 'No door code' });
    return out;
  }
  // Today-Calendar 3.4.73 (lane U): short readiness chips, one word each, so three fit one row at 375 px. Same facts as H_readyChips; "Part paid" when some money is in.
  function T_readyShort(r) {
    if (!r) return [];
    var out = []; if (r.id !== null) out.push({ key: 'id', ok: r.id, word: r.id ? 'ID' : 'No ID' });
    if (r.paid !== null) out.push({ key: 'paid', ok: r.paid, word: r.paid ? 'Paid' : r.owed > 0 && r.paid_amount > 0 ? 'Part paid' : 'Not paid' });
    if (r.door_code !== null) out.push({ key: 'door_code', ok: r.door_code, word: r.door_code ? 'Door code' : 'No code' });
    return out;
  }
  // The Next card on Today opens in full only when the arrival is today or tomorrow, or when nobody is in the house (then the Next guest is the main card, see todayCardState). Otherwise it is a summary.
  function T_nextOpen(payload, today) {
    var n = payload && payload.next_guest; if (!n || !n.checkin_date) return false;
    if (!(payload && payload.current_guest)) return true;
    return daysBetween(today, n.checkin_date) <= 1;
  }
  // ---- v7 Today (15 Dec, board 7/7b): pure helpers for the decision card, the ready ring, the turnover timeline and the Prepare list. Prefix V7_. ----
  // A note that must never be folded away: marked !! or !!! by a person, or one that names an allergy.
  function V7_isSafety(n) { return !!n && (n.mark >= 2 || /allerg/i.test(String(n.text || ''))); }
  // The open notes of a stay a role may read: not addressed, not a raw report row a marker covers, and a note marked [hidden] never for a staff role.
  function V7_openNotes(g, role) {
    var all = parseNoteList(g && g.notes, { card: true }), hid = turnCovered(all);
    return all.filter(function (x) { return !x.addressed && !hid(x) && noteVisible(x, role) && !!x.text; });
  }
  // Allergy and safety notes, strongest first, each said once.
  // 3.9.3 set A (board R6WToday): strict = only a real allergy or safety note stays red; an important note about anything else (the quiet side, a mirror) stays with the guest card notes
  var R6_SAFE = /allerg|anaphyla|epi-?pen|asthma|diabet|seizure|epilep|pregnan|wheelchair|mobility|medical|medicine|injur|unsafe|safety|hazard|danger|fire|smoke|gas leak|choking|peanut|shellfish|gluten|lactose/i;
  function V7_alerts(g, role, strict) {
    var seen = {};
    return sortNotes(V7_openNotes(g, role).filter(function (n) { return V7_isSafety(n) && (!strict || R6_SAFE.test(String(n.text || ''))); })).filter(function (x) { var k = x.text.toLowerCase(); if (seen[k]) return false; seen[k] = 1; return true; })
      .map(function (x) { return { text: x.text, mark: NOTE_MARKS[x.mark] || '', allergy: /allerg/i.test(x.text) }; });
  }
  // Guest requests (notes of kind Request) still open: each one becomes a decision card. key is stable across redraws (the stored date and the words).
  function V7_requests(g, role) {
    var seen = {};
    return V7_openNotes(g, role).filter(function (x) { return x.kind === 'request' && !x.readOnly; }).filter(function (x) { var k = (x.date || '') + '|' + x.text.toLowerCase(); if (seen[k]) return false; seen[k] = 1; return true; })
      .map(function (x) { return { key: (x.date || '') + '|' + x.text, text: x.text, date: x.date, i: x.i }; });
  }
  // The ready ring: ID, Paid, Door code (CS.H_ready, owner and admin only) and Room (cleaned for this arrival). A fact not known yet (null) is left out, never counted as missing.
  function V7_ring(r, room) {
    var out = [];
    if (r && r.id !== null && r.id !== undefined) out.push({ key: 'id', ok: !!r.id, word: 'ID', miss: 'No ID yet' });
    if (r && r.paid !== null && r.paid !== undefined) out.push({ key: 'paid', ok: !!r.paid, word: 'Paid', miss: r.owed > 0 && r.paid_amount > 0 ? 'Part paid' : 'Not paid yet' });
    if (r && r.door_code !== null && r.door_code !== undefined) out.push({ key: 'door_code', ok: !!r.door_code, word: 'Door code', miss: r.door_miss || 'No door code yet' });
    if (room === true || room === false) out.push({ key: 'room', ok: room, word: 'Room', miss: 'Room not cleaned yet' });
    if (!out.length) return null;
    var done = out.filter(function (x) { return x.ok; }).length, first = out.filter(function (x) { return !x.ok; })[0];
    return { items: out, done: done, total: out.length, line: first ? first.miss : 'All ready' };
  }
  // The turnover day as one bar: the leaving guest until check-out, the cleaning window, the arrival; water and power notices of that day drawn over it.
  // o: { outMin, inMin, notices: [{type, start, end}], nowMin (null when the day is not today) }. Positions are percentages of the span shown.
  function V7_min(t) { var m = /^(\d{1,2}):(\d{2})/.exec(String(t || '')); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; }
  function V7_timeline(o) {
    o = o || {}; var outM = +o.outMin, inM = +o.inMin; if (!(outM >= 0) || !(inM > outM)) return null;
    var ns = (o.notices || []).map(function (n) { var a = V7_min(n.start), b = V7_min(n.end); return a === null ? null : { type: n.type, a: a, b: b !== null && b > a ? b : Math.min(1440, a + 60) }; }).filter(Boolean);
    var from = Math.max(0, Math.min.apply(null, [outM - 240].concat(ns.map(function (x) { return x.a; })))), to = Math.min(1440, Math.max.apply(null, [inM + 120].concat(ns.map(function (x) { return x.b; }))));
    from = Math.floor(from / 60) * 60; to = Math.ceil(to / 60) * 60;
    var span = to - from, pc = function (m) { return Math.round((Math.max(from, Math.min(to, m)) - from) / span * 1000) / 10; };
    return {
      from: from, to: to,
      segs: [{ kind: 'stay', left: 0, width: pc(outM) }, { kind: 'clean', left: pc(outM), width: Math.round((pc(inM) - pc(outM)) * 10) / 10 }, { kind: 'in', left: pc(inM), width: Math.round((100 - pc(inM)) * 10) / 10 }],
      notices: ns.map(function (x) { return { type: x.type, left: pc(x.a), width: Math.round((pc(x.b) - pc(x.a)) * 10) / 10, label: (x.type === 'water' ? 'No water ' : 'Brownout ') + A_hourWord(x.a) + ' to ' + A_hourWord(x.b) }; }),
      now: o.nowMin != null && o.nowMin >= from && o.nowMin <= to ? pc(o.nowMin) : null
    };
  }
  function A_hourWord(m) { var h = Math.floor(m / 60), mm = m % 60; return (h % 12 === 0 ? 12 : h % 12) + (mm ? ':' + pad(mm) : ''); } // 9, 3, 1:30 (the line already says the range)
  // Prepare: tasks only. Issue notes from a cleaning report (turnover marker), the returning-guest perks for the arrival, and water or power notices that fall on the stay or the turnover day.
  // notices: the notices_v1 list ({ id, key, type, date, start, end, title }). Requests are not tasks: they are decision cards (V7_requests).
  function V7_prepare(g, notices, today, role) {
    if (!g) return [];
    var out = [], ci = g.checkin_date, co = g.checkout_date || ci, seen = {};
    var add = function (t) { if (!seen[t.id]) { seen[t.id] = 1; out.push(t); } };
    (notices || []).forEach(function (n) {
      if (!n || (n.type !== 'water' && n.type !== 'power') || !n.date || n.key === 'rain-watch' || !ci || n.date < ci || n.date > co) return;
      var at = fmtTime(A_hhmm(n.start, null)), rng = A_timeRange(n.start, n.end), when = n.date === today ? 'today' : dayShort(n.date);
      add({ id: 'n:' + (n.id || n.key || n.title || '') + '|' + n.date, src: n.type, due: n.date, tag: (n.type === 'water' ? 'Water notice, ' : 'Power notice, ') + when,
        title: n.type === 'water' ? (at ? 'Fill the water drums before ' + at : 'Fill the water drums') : (at ? 'Check the emergency lights before ' + at : 'Check the emergency lights'),
        sub: (n.type === 'water' ? 'No water' : 'Brownout') + (rng ? ' ' + rng : '') + (n.date === ci ? ', on the arrival day.' : '.') });
    });
    V7_openNotes(g, role).forEach(function (x) {
      if (x.kind !== 'issue' || !x.turn) return;
      add({ id: 'i:' + x.turn + '|' + x.text.toLowerCase(), src: 'issue', due: ci, tag: 'Last turnover, ' + dayLabel(x.turn), title: x.text, sub: '' });
    });
    var tl = tierLabel(g.tier);
    tierPerks(g.tier, { id: !!g.id_photo_path, phase: 'arrival' }).forEach(function (p) { add({ id: 'p:' + p, src: 'perk', due: ci, tag: (tl || 'Returning') + ' guest', title: p, sub: '' }); });
    return out;
  }
  // "0 of 3 done · fill the water drums first": ticks is the set of done ids (saved per stay on this device).
  function V7_prepCount(tasks, ticks) {
    var t = ticks || {}, done = (tasks || []).filter(function (x) { return !!t[x.id]; }).length, next = (tasks || []).filter(function (x) { return !t[x.id]; })[0];
    return { done: done, total: (tasks || []).length, line: done + ' of ' + (tasks || []).length + ' done' + (next ? ' · ' + next.title.charAt(0).toLowerCase() + next.title.slice(1) + (done ? ' next' : ' first') : '') };
  }
  // Something on the list falls today, or the arrival is today: the row stays open.
  function V7_dueToday(tasks, today) { return (tasks || []).some(function (x) { return x.due === today; }); }
  // The per-stay key the Prepare ticks and the decision answers are saved under (nothing personal: the stay id, or the arrival date).
  function V7_stayKey(g) { return String((g && (g.uid || g.checkin_date)) || 'none').replace(/[^0-9A-Za-z_-]/g, '').slice(0, 64) || 'none'; }
  // Calendar "Next 14 days" in time order under three headers. Now = the stay in the house, Next = the next arrival, Later = everything else in the window by day (other stays, open nights, blocked nights).
  // stays: merged stays (CS.mergeStays); ng/cg: payload next_guest / current_guest; blocked: CS.blockedLines output. Returns [{group, kind: 'stay'|'open'|'block', day, st?, g?, from?, to?, nights?, line?, leaves?}].
  function T_agendaGroups(stays, today, span, ng, cg, blocked) {
    var end = addDays(today, span || 14), out = [], list = stays || [];
    function same(st, g) { return !!g && st.guest_name === g.guest_name && st.checkin_date === g.checkin_date; }
    function find(g) { for (var i = 0; i < list.length; i++) if (same(list[i], g)) return list[i]; return null; }
    if (cg) out.push({ group: 'now', kind: 'stay', day: cg.checkin_date, st: find(cg) || cg, g: cg });
    if (ng) out.push({ group: 'next', kind: 'stay', day: ng.checkin_date, st: find(ng) || ng, g: ng });
    H_agenda(list, today, span, function (st) { return same(st, ng) || same(st, cg); }).forEach(function (a) { out.push({ group: 'later', kind: 'stay', day: a.day, st: a.st, leaves: a.kind !== 'arrive' }); });
    (blocked || []).forEach(function (l) { if (l.to >= today && l.from < end) out.push({ group: 'later', kind: 'block', day: l.from < today ? today : l.from, line: l }); });
    // open nights: every night in [today, end) that no confirmed stay and no block holds, as runs of two or more nights, or one night
    var occ = function (d) {
      for (var i = 0; i < list.length; i++) if (d >= list[i].checkin_date && d < list[i].checkout_date) return true;
      for (var j = 0; j < (blocked || []).length; j++) if (d >= blocked[j].from && d <= blocked[j].to) return true;
      var gs = [cg, ng]; for (var k = 0; k < gs.length; k++) if (gs[k] && gs[k].checkin_date && gs[k].checkout_date && d >= gs[k].checkin_date && d < gs[k].checkout_date) return true; // the guest in the house and the next guest hold their nights even when the merged list lacks them
      return false;
    }, run = null, d;
    for (d = today; d < end; d = addDays(d, 1)) {
      if (occ(d)) { run = null; continue; }
      if (run) run.to = d; else { run = { from: d, to: d }; out.push({ group: 'later', kind: 'open', day: d, open: run }); }
    }
    out.forEach(function (e) { if (e.open) { e.nights = daysBetween(e.open.from, e.open.to) + 1; e.from = e.open.from; e.to = addDays(e.open.to, 1); } });
    var rank = { now: 0, next: 1, later: 2 }, ord = { stay: 0, block: 1, open: 2 };
    return out.map(function (e, i) { return { e: e, i: i }; }).sort(function (a, b) {
      return rank[a.e.group] - rank[b.e.group] || (rank[a.e.group] === 2 ? (a.e.day < b.e.day ? -1 : a.e.day > b.e.day ? 1 : ord[a.e.kind] - ord[b.e.kind]) : 0) || a.i - b.i;
    }).map(function (x) { return x.e; });
  }
  function H_readyOk(r) { return !!r && H_readyChips(r).every(function (c) { return c.ok; }); }
  function H_readyLine(r) { return H_readyChips(r).map(function (c, i) { return i ? c.word.charAt(0).toLowerCase() + c.word.slice(1) : c.word; }).join(' · '); }
  // 1:42 pm (Manila)
  function H_clock12(iso) { var d = new Date(iso); if (isNaN(d.getTime())) return ''; var p = manilaParts(d); return (p.h % 12 === 0 ? 12 : p.h % 12) + ':' + pad(p.min) + ' ' + (p.h >= 12 ? 'pm' : 'am'); }
  // cleaning_progress_v1 (owner and admin): null = the feature or the answer is absent, so the row is hidden.
  function H_progress(raw, role) {
    if (!canSeeGuestContact(role) || !raw || typeof raw !== 'object' || raw.ok === false) return null;
    var a = raw.active;
    if (!a || typeof a !== 'object') return { active: null };
    var step = Math.floor(+a.step), of = Math.floor(+a.of);
    if (!(step >= 0) || !(of > 0)) return { active: null };
    return { active: { step: Math.min(step, of), of: of, label: typeof a.label === 'string' ? a.label.slice(0, 40) : '', name: typeof a.cleaner_name === 'string' ? a.cleaner_name.split(/\s+/)[0] : '', at: a.updated_at || a.started_at || null } };
  }
  // The "Clean" check row of the admin Turnover card. Fifteen minutes into the window with no progress it turns amber.
  function H_cleanLine(prog, clock) {
    if (!prog) return null;
    if (prog.active && prog.active.step >= prog.active.of) return { tone: 'ok', text: 'Clean finished' + (prog.active.at ? ' ' + H_clock12(prog.active.at) : '') }; // the last step was ticked
    if (prog.active) { var a = prog.active; return { tone: 'ok', text: (a.name ? a.name + ' · ' : '') + 'step ' + a.step + ' of ' + a.of + (a.at ? ' · ' + clockLabel(a.at) : '') }; }
    var late = !!clock && clock.phase !== 'before' && (clock.phase === 'after' || clock.times.inMin - clock.minsToIn - clock.times.outMin >= 15);
    return { tone: late ? 'warn' : 'idle', text: 'Not started' };
  }
  function H_houseLine(view, today) {
    if (!view) return null;
    var n = (view.list || []).filter(function (x) { return x.date === today && (x.type === 'power' || x.type === 'water' || x.type === 'internet') && x.key !== 'rain-watch'; })[0];
    if (!n) return { tone: 'ok', text: 'Clear' };
    var t = A_timeRange(n.start, n.end);
    return { tone: 'warn', text: (n.type === 'power' ? 'Brownout' : n.type === 'water' ? 'Water off' : 'Internet down') + (t ? ' ' + t : '') };
  }
  // F16: what the staff Turnover card says under the three steps.
  function H_untilLine(clock, arrivesToday) {
    if (clock.phase === 'after') return 'Checked in';
    if (clock.phase === 'window') return arrivesToday ? Math.floor(clock.minsToIn / 60) + ' h ' + (clock.minsToIn % 60) + ' min until check-in' : 'Clean until ' + A_shortTime(clock.times.check_in);
    return 'Clean from ' + A_shortTime(clock.times.check_out);
  }
  // MF5 search. Staff: tasks and the manual. Owner and admin: guests too. A cleaner is never handed a guest, whatever the caller passes.
  function H_manualIndex(raw) {
    var list = Array.isArray(raw) ? raw : raw && typeof raw === 'object' ? (raw.entries || raw.headings || raw.items || []) : [];
    return (Array.isArray(list) ? list : []).map(function (e) {
      var t = e && (e.title || e.heading || e.h), id = e && (e.id || e.anchor);
      return typeof t === 'string' && t.trim() && typeof id === 'string' && /^[\w.-]{1,80}$/.test(id) ? { title: t.trim().slice(0, 100), id: id } : null;
    }).filter(Boolean).slice(0, 400);
  }
  function H_search(query, src, role) {
    var q = String(query == null ? '' : query).trim().toLowerCase(), out = { tasks: [], guests: [], manual: [] };
    if (q.length < 2) return out;
    var has = function (t) { return String(t || '').toLowerCase().indexOf(q) >= 0; };
    out.tasks = (src.tasks || []).filter(function (t) { return t && t.status !== 'done' && (has(t.title) || has(t.detail)); }).slice(0, 5);
    out.manual = (src.manual || []).filter(function (h) { return has(h.title); }).slice(0, 5);
    if (canSeeGuestContact(role)) out.guests = (src.stays || []).filter(function (st) { return st && has(st.guest_name); }).slice(0, 5);
    return out;
  }
  // 3.1.1: how far the calendar goes. Ahead: the 60 days the server sends. Back: a year, so earlier months can be looked at (the server sends only the last 7 days of stays; older ones are in the dashboard).
  var H_DATA_BACK = 7;
  function H_monthOk(y, m, today) {
    var first = y + '-' + pad(m) + '-01', last = addDays(m === 12 ? (y + 1) + '-01-01' : y + '-' + pad(m + 1) + '-01', -1);
    return last >= addDays(today, -366) && first <= addDays(today, 60);
  }
  function H_dataFrom(today) { return addDays(today, -H_DATA_BACK); }
  // The day before / after in the day sheet; null at the edge of the months the calendar offers.
  function H_dayStep(iso, dir, today) {
    var d = addDays(iso, dir), a = d.split('-');
    return H_monthOk(+a[0], +a[1], today) ? d : null;
  }
  // The wait for a Cassy reply: honest steps on a timer (seconds since the tap).
  function H_waitStep(sec) { return sec < 4 ? 'Reading the message' : sec < 12 ? 'Writing the reply' : 'Almost there'; }
  // Manual brownout and maintenance day flags of the next 14 days, as notices, so a hand-added one shows in the list it was added from. Automatic flags already have their notice.
  function H_withFlags(view, flags, today) {
    if (!view || !Array.isArray(flags) || !today) return view;
    var end = addDays(today, 14), have = {}; (view.list || []).forEach(function (n) { have[n.type + '|' + n.date] = 1; });
    var extra = flags.filter(function (f) { return f && f.source === 'manual' && f.id && (f.kind === 'brownout' || f.kind === 'maintenance') && /^\d{4}-\d{2}-\d{2}$/.test(String(f.date || '')) && f.date >= today && f.date <= end; }).map(function (f) {
      var type = f.kind === 'brownout' ? 'power' : 'blocked'; if (have[type + '|' + f.date]) return null;
      return { key: 'f:' + f.id, id: String(f.id), type: type, group: type === 'power' ? 'power' : 'other', title: String(f.label || flagName(f.kind)), date: f.date, start: null, end: null, sub: dayShort(f.date) + ' · Added by hand', detail: '', source: 'Added by hand', tell: false, url: null, fromFlag: true };
    }).filter(Boolean);
    if (!extra.length) return view;
    var out = {}; Object.keys(view).forEach(function (k) { out[k] = view[k]; });
    out.list = (view.list || []).concat(extra).sort(function (a, b) { return (a.key === 'rain-watch' ? 0 : 1) - (b.key === 'rain-watch' ? 0 : 1) || String(a.date || '9999').localeCompare(String(b.date || '9999')) || String(a.start || '').localeCompare(String(b.start || '')); });
    out.all = out.list.concat(view.house || []);
    out.counts = Object.assign({}, view.counts, { all: view.counts.all + extra.length, power: view.counts.power + extra.filter(function (x) { return x.group === 'power'; }).length });
    return out;
  }
  // A power notice is saved as a brownout: a short title and a date, and the same limits as the others.
  function H_powerProblem(f) {
    if (!String(f.title || '').trim()) return 'Add a short title, for example the hours.';
    if (String(f.title).trim().length > 60) return 'Keep the title to 60 characters.';
    return A_noticeAddProblem(f);
  }

  // ---- feel (FC_): the last Today and the Tasks badge, kept for an instant first paint, then replaced by the reads. Allow-listed fields only:
  // no guest names, phone numbers, e-mails, ID photo paths, notes or message text, and no warnings (their titles can name a guest). One key, this
  // app version, this user, property and role, 24 hours at most, and only for the same Manila day. Anything else reads as nothing (and is removed).
  var FC_KEY = 'cs_last_v1', FC_MAX_MS = 24 * 3600000;
  function FC_pick(o, keys) { var out = {}; if (!o || typeof o !== 'object') return out; keys.forEach(function (k) { if (Object.prototype.hasOwnProperty.call(o, k)) out[k] = o[k]; }); return out; }
  function FC_guest(g) {
    if (!g || typeof g !== 'object') return null;
    var o = FC_pick(g, ['uid', 'checkin_date', 'checkout_date', 'checkin_time', 'checkout_time', 'nights', 'source', 'repeat', 'stay_count', 'tier', 'status']);
    o.guest_name = 'Guest'; o.notes = ''; o.companions = []; // the real names and notes arrive with the read
    if (Array.isArray(g.earlier_stays)) o.earlier_stays = g.earlier_stays.map(function (e) { return FC_pick(e, ['month', 'nights']); });
    if (g.arrival_ready && typeof g.arrival_ready === 'object') { o.arrival_ready = {}; ['id', 'paid', 'door_code'].forEach(function (k) { if (Object.prototype.hasOwnProperty.call(g.arrival_ready, k)) o.arrival_ready[k] = g.arrival_ready[k] === true; }); } // flags only, and only the ones the read had (staff never get paid)
    if (g.staying && typeof g.staying === 'object') { o.staying = FC_pick(g.staying, ['source', 'version', 'guest_count', 'booked_guests']); o.staying.names = ''; o.staying.suggestion = null; }
    return o;
  }
  function FC_stripHome(p) {
    if (!p || typeof p !== 'object' || typeof p.today !== 'string') return null;
    return { today: p.today, generated_at: p.generated_at || null, weather: p.weather || null, current_guest: FC_guest(p.current_guest), next_guest: FC_guest(p.next_guest), warnings: [],
      calendar: (Array.isArray(p.calendar) ? p.calendar : []).map(function (c) { var o = FC_pick(c, ['checkin_date', 'checkout_date', 'status', 'source', 'uid', 'block_reason']); if (c && c.guest_name) o.guest_name = 'Guest'; if (c && c.block_label) o.block_label = 'Blocked'; return o; }), // a block's own words can name a guest: the read brings them
      day_flags: (Array.isArray(p.day_flags) ? p.day_flags : []).map(function (f) { var o = FC_pick(f, ['date', 'kind', 'source', 'id']); if (f && Object.prototype.hasOwnProperty.call(f, 'label')) o.label = flagName(f.kind); return o; }) }; // a typed label is free text too: the kind's own word stands in
  }
  function FC_get(st) { try { var r = st && st.getItem(FC_KEY); return r ? JSON.parse(r) : null; } catch (e) { return null; } }
  function FC_clear(st) { try { if (st) st.removeItem(FC_KEY); } catch (e) { /* blocked storage keeps nothing anyway */ } }
  function FC_same(a, m) { return !!(a && m && a.v === m.v && a.user === m.user && a.pid === m.pid && a.role === m.role && m.user); }
  // meta = { v, user, pid, role }; part = { home } or { badge: { today, due, late } }
  function FC_save(st, meta, part, now) {
    if (!st || !meta || !meta.user) return false;
    var c = FC_get(st); if (!FC_same(c, meta)) c = { v: meta.v, user: meta.user, pid: meta.pid, role: meta.role };
    if (part && part.home) c.home = part.home; if (part && part.badge) c.badge = { today: part.badge.today, due: Math.max(0, Math.floor(+part.badge.due) || 0), late: part.badge.late === true };
    c.at = now; try { st.setItem(FC_KEY, JSON.stringify(c)); return true; } catch (e) { return false; }
  }
  function FC_read(st, meta, now, today) {
    var c = FC_get(st); if (!c) return null;
    if (!FC_same(c, meta) || !(now - c.at >= 0 && now - c.at <= FC_MAX_MS)) { FC_clear(st); return null; } // another version, person, property or role, or too old
    var home = c.home && c.home.today === today ? c.home : null, badge = c.badge && c.badge.today === today ? c.badge : null;
    return home || badge ? { home: home, badge: badge } : null;
  }

  // ---- haptics: three words, one guard. A silent no-op where navigator.vibrate is missing (iOS Safari), when switched off, or when the page is hidden. ----
  var E_PATTERNS = { tap: [10], error: [30, 60, 30], edge: [6] };
  var E_SAME = { success: 'tap', ok: 'tap' }; // the words the lazy modules already say (stock, expenses, suppliers) buzz as a tap
  var E_hapMem = true; // the switch for this page load; demo keeps only this (no storage)
  function E_hapticsOn(storage) {
    if (!E_hapMem) return false;
    try { return !(storage && storage.getItem('cs_haptics') === '0'); } catch (e) { return true; }
  }
  function E_hapticsSet(on, storage) { E_hapMem = !!on; try { if (storage) storage.setItem('cs_haptics', on ? '1' : '0'); } catch (e) { /* blocked storage: the choice lasts until the page closes */ } return E_hapMem; }
  // env = { navigator, storage, doc }; returns true only when a buzz was asked for
  function E_buzz(kind, env) {
    env = env || {}; if (Object.prototype.hasOwnProperty.call(E_SAME, kind)) kind = E_SAME[kind]; var nav = env.navigator, p = Object.prototype.hasOwnProperty.call(E_PATTERNS, kind) ? E_PATTERNS[kind] : null;
    if (!p || !nav || !('vibrate' in nav) || typeof nav.vibrate !== 'function') return false;
    if (!E_hapticsOn(env.storage)) return false;
    if (env.doc && env.doc.visibilityState && env.doc.visibilityState !== 'visible') return false;
    try { nav.vibrate(p.slice()); return true; } catch (e) { return false; }
  }

  // ---- gestures: the numbers, then the one helper (E_drag) that every swipe goes through ----
  var E_EDGE = 24, E_EDGE_R_TASK = 12, E_LOCK = 10, E_RATIO = 1.0, E_WINDOW = 100; // s82 H: the browser has already arbitrated at 45 degrees (pan-y), so the lock is the same line; 12 px on the right edge for task rows
  var E_nowFn = function () { return Date.now(); };
  function E_setClock(fn) { E_nowFn = typeof fn === 'function' ? fn : function () { return Date.now(); }; } // tests freeze it
  function E_lockOf(dx, dy) { var ax = Math.abs(dx), ay = Math.abs(dy); return ax > E_LOCK && ax > E_RATIO * ay ? 'x' : ay > E_LOCK && ay > E_RATIO * ax ? 'y' : ''; }
  function E_inEdge(x, w, l, r) { return x < (l == null ? E_EDGE : l) || x > w - (r == null ? E_EDGE : r); }
  // px/ms over the last 100 ms of {t,x,y} samples (the pointerup sample is never in the list: a pause before lifting must not zero a deliberate swipe)
  function E_velocity(s) {
    var n = s.length; if (n < 2) return { vx: 0, vy: 0 };
    var last = s[n - 1], a = s[n - 2], k; for (k = n - 2; k >= 0; k--) { if (last.t - s[k].t <= E_WINDOW) a = s[k]; else break; }
    var dt = last.t - a.t; return dt > 0 ? { vx: (last.x - a.x) / dt, vy: (last.y - a.y) / dt } : { vx: 0, vy: 0 };
  }
  function E_tabFollow(dx) { return Math.max(-96, Math.min(96, dx * 0.6)); } // the content follows the finger at 0.6x, capped at 96 px
  // a fast flick commits only past a 48 px floor and only the way the finger went: a 13 px twitch or a drag flicked back is not a swipe
  function E_tabCommit(dx, w, vx) { return Math.abs(dx) >= Math.min(0.2 * w, 64) || (Math.abs(dx) >= 32 && Math.abs(vx) >= 0.3 && (vx < 0) === (dx < 0)); }
  function E_sheetFollow(dy) { return dy >= 0 ? dy : Math.max(-16, dy * 0.2); }
  function E_sheetCommit(dy, vy) { return dy >= 80 || (dy >= 40 && vy >= 0.4); }
  function E_taskFollow(dx, open) { var a = -dx; return a <= 0 ? 0 : a <= open ? a : open + (a - open) * 0.25; } // px the row has moved left
  function E_taskDist(w) { return Math.min(0.33 * w, 110); }
  function E_taskCommit(dx, w, vx) { return -dx >= E_taskDist(w) || (-dx >= 40 && -vx >= 0.35); }
  function E_taskOpens(dx) { return -dx > 48; }
  function E_slideCommit(dx, travel, vx) { return dx >= 0.7 * travel || (dx >= 0.4 * travel && vx >= 0.6); }
  // E_drag(root, o): pointer events only, first pointer only, no main-button-less starts. o = { sel, axis:'x'|'y', vw(), reduced(), canStart(el, ev),
  //   start(el), move(el, d), reached(el, d) -> bool (fires onEdge once per drag), onEdge(el, d), end(el, d), cancel(el) }.  d = { dx, dy, vx, vy }
  function E_drag(root, o) {
    var g = null, swallow = { el: null, until: 0 };
    function stamp(ev) { return typeof ev.timeStamp === 'number' ? ev.timeStamp : Date.now(); }
    function dOf(ev) { var dx = ev.clientX - g.x0, dy = ev.clientY - g.y0, v = E_velocity(g.s); return { dx: dx, dy: dy, vx: v.vx, vy: v.vy }; }
    function down(ev) {
      if (ev.pointerType === 'mouse') return; // swipes are for a finger or a pen: a mouse drag is selecting text, never a task done (the buttons are the mouse's way)
      swallow.el = null; // a new touch starts fresh: the click it makes is a real tap, never the tail of the last drag
      if (ev.button > 0) return;
      if (g) { if (ev.isPrimary === false) return; var old = g; g = null; if (old.lock && o.cancel) o.cancel(old.el); } // the dropped gesture hands its row or sheet back // a second finger is ignored; a new primary touch means the last pointerup was lost: start over
      var el = ev.target && ev.target.closest ? ev.target.closest(o.sel) : null; if (!el || (o.canStart && !o.canStart(el, ev))) return;
      if (o.axis === 'x' && E_inEdge(ev.clientX, o.vw ? o.vw() : 360, E_EDGE, o.edgeR == null ? E_EDGE : o.edgeR)) return;
      g = { el: el, id: ev.pointerId, x0: ev.clientX, y0: ev.clientY, lock: '', s: [{ t: stamp(ev), x: ev.clientX, y: ev.clientY }], edged: false, reduced: !!(o.reduced && o.reduced()) };
    }
    function move(ev) {
      if (!g || ev.pointerId !== g.id) return;
      g.s.push({ t: stamp(ev), x: ev.clientX, y: ev.clientY }); if (g.s.length > 12) g.s.shift();
      if (!g.lock) {
        var L = E_lockOf(ev.clientX - g.x0, ev.clientY - g.y0); if (!L) return;
        if (L !== o.axis) { g = null; return; } // the other direction is the page's to scroll
        g.lock = L; try { if (g.el.setPointerCapture && ev.pointerId != null) g.el.setPointerCapture(ev.pointerId); } catch (e) {}
        if (o.start) o.start(g.el);
      }
      var d = dOf(ev); if (o.move) o.move(g.el, d); // reduced motion keeps the 1:1 follow (a control that does not move under the finger feels broken); only release animations are dropped
      var over = o.reached ? !!o.reached(g.el, d) : false;
      if (over && !g.edged) { g.edged = true; if (o.onEdge) o.onEdge(g.el, d); } else if (!over) g.edged = false;
    }
    function up(ev) {
      if (!g || ev.pointerId !== g.id) return;
      var G = g; g = null; if (!G.lock) return;
      var d = { dx: ev.clientX - G.x0, dy: ev.clientY - G.y0 }, v = E_velocity(G.s); d.vx = v.vx; d.vy = v.vy; d.reduced = G.reduced; // the lift itself is not a velocity sample
      swallow = { el: G.el, until: E_nowFn() + 400 }; // the click that follows a drag is ours to swallow, for 400 ms at most
      if (G.el.isConnected === false) { if (o.cancel) o.cancel(G.el); return; } // the screen was redrawn under the finger: a stale node never commits
      if (o.end) o.end(G.el, d);
    }
    function cancel(ev) { if (!g || ev.pointerId !== g.id) return; var G = g; g = null; if (G.lock && o.cancel) o.cancel(G.el); }
    function click(ev) { if (swallow.el && E_nowFn() < swallow.until && swallow.el.contains && swallow.el.contains(ev.target)) { swallow.el = null; ev.preventDefault(); ev.stopPropagation(); } }
    root.addEventListener('pointerdown', down); root.addEventListener('pointermove', move); root.addEventListener('pointerup', up); root.addEventListener('pointercancel', cancel);
    root.addEventListener('click', click, true);
    return { down: down, move: move, up: up, cancel: cancel, busy: function () { return !!g; } };
  }
  // F_ the width class: chosen by the room there is (the layout width over the root text size, so a big text size lands in a narrower class), never by device or orientation.
  // The same thresholds are the rem media queries in styles.css: 22.5 rem (360 px), 37.5 rem (600 px), 52.5 rem (840 px).
  function F_widthClass(widthPx, rootPx) { var w = (+widthPx || 0) / (+rootPx > 0 ? +rootPx : 16); return w < 22.5 ? 'F_compact' : w < 37.5 ? 'F_phone' : w < 52.5 ? 'F_medium' : 'F_wide'; }
  // the order of the three calendar views, for the swipe and for the arrow keys; no wrap
  function E_tabNeighbour(cur, dir) { var i = A_CAL_TABS.indexOf(cur) + dir; return i < 0 || i >= A_CAL_TABS.length ? null : A_CAL_TABS[i]; }

  // v7 server fields (docs/migrations/20261215000000_v7_today_marks.sql): a release that is not applied yet answers with a missing function (PGRST202, 404),
  // a missing table (42P01, PGRST205), column (42703, PGRST204) or function signature (42883). Any of these turns the server off for the session; the device keeps the marks.
  function V7_absent(err) {
    if (!err) return false;
    if (rpcMissing(err)) return true;
    var c = String(err.code || '');
    return c === '42P01' || c === '42703' || c === '42883' || c === 'PGRST204' || c === 'PGRST205' || /does not exist|schema cache/i.test(String(err.message || ''));
  }
  // The marks read: {ticks: {id: 1}, answers: {key: 'yes'|'no'}, room: {day, at}|null, roomOk}; anything malformed is left out, never guessed.
  function V7_marks(d) {
    if (!d || typeof d !== 'object' || d.ok === false) return null;
    var t = {}, a = {}, o = function (x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; };
    Object.keys(o(d.ticks)).forEach(function (k) { if (d.ticks[k] === true || d.ticks[k] === 1) t[String(k).slice(0, 200)] = 1; });
    Object.keys(o(d.answers)).forEach(function (k) { var v = d.answers[k]; if (v === 'yes' || v === 'no') a[String(k).slice(0, 300)] = v; });
    var r = d.room_ready && typeof d.room_ready === 'object' && /^\d{4}-\d{2}-\d{2}$/.test(String(d.room_ready.day || '')) ? { day: String(d.room_ready.day), at: String(d.room_ready.at || '') } : null;
    var out = { ticks: t, answers: a, room: r, roomOk: Object.prototype.hasOwnProperty.call(d, 'room_ready') };
    // s140 (3.8.0): checked {in, out} for the stay, set by hand from the Unit status card. An older server sends no key: no marks, and the key stays off the answer.
    if (Object.prototype.hasOwnProperty.call(d, 'checked')) { var ck = o(d.checked); out.checked = { in: US_mark(ck.in), out: US_mark(ck.out) }; }
    return out;
  }
  // ---- Ready for the next booking (17 Dec boards Main, Cleaner, Request, Admin, Flow, Returning, Ask, Tour). Pure helpers, prefix RC_.
  // The Prepare row grows into a checklist per role (L = supplies prepares, the lane key kept from laundry; C = cleaner sets out, the owner and admins see both), item requests,
  // the returning-guest memory, the Anything else ask and the What's new tour. Nothing here keeps or reads a phone, e-mail, ID or door code.
  function RC_lane(role) { return isSupplies(role) ? 'L' : ADMIN_ROLES.indexOf(role) >= 0 ? 'both' : 'C'; }
  var RC_ROLE_WORD = { supplies: 'Supplies', laundry: 'Supplies', cleaner: 'Cleaner', owner: 'Owner', admin: 'Admin', finance: 'Finance', inspector: 'Inspector', maintenance: 'Maintenance' };
  function RC_roleWord(r) { return RC_ROLE_WORD[r] || 'Staff'; }
  // The other team for a request or a hand-off: supplies <-> cleaner.
  function RC_otherRole(role) { return isSupplies(role) ? 'cleaner' : 'supplies'; }
  function RC_lf(s) { s = String(s || ''); return /^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s; } // "Extra pillow" -> "extra pillow"; "AC at 24°C" stays
  function RC_first(name) { return String(name || '').trim().split(/\s+/)[0] || ''; }
  // The picture for a thing with no photo: by its words, then by its group.
  var RC_EM = [[/chocolate|choco/i, '\uD83C\uDF6B'], [/water|gallon/i, '\uD83D\uDCA7'], [/pillow|sheet|bed\b|linen/i, '\uD83D\uDECF\uFE0F'], [/note|card/i, '\u2709\uFE0F'], [/mat\b/i, '\uD83E\uDDFA'], [/blanket|duvet/i, '\uD83D\uDECC'],
    [/towel/i, '\uD83D\uDEC1'], [/tissue|toilet|paper/i, '\uD83E\uDDFB'], [/soap|shampoo|conditioner|wash/i, '\uD83E\uDDF4'], [/coffee|kape|nescaf|tea\b/i, '\u2615'], [/flower/i, '\uD83C\uDF3C'], [/fruit/i, '\uD83C\uDF4E'],
    [/snack|biscuit|cookie/i, '\uD83C\uDF6A'], [/prefer/i, '\uD83D\uDECF\uFE0F'], [/\bAC\b|aircon|temperature/i, '\u2744\uFE0F'], [/slipper/i, '\uD83D\uDC61'], [/birthday|cake/i, '\uD83C\uDF82'], [/trash|garbage/i, '\uD83D\uDDD1\uFE0F'], [/sponge|detergent|bleach|cleaner/i, '\uD83E\uDDFD']];
  function RC_emoji(name, category) {
    var n = String(name || ''), i; for (i = 0; i < RC_EM.length; i++) if (RC_EM[i][0].test(n)) return RC_EM[i][1];
    return /^linen/i.test(String(category || '')) ? '\uD83D\uDECF\uFE0F' : /kitchen/i.test(String(category || '')) ? '\u2615' : '\uD83D\uDCE6';
  }
  // get_inventory_catalogue_v1 -> what the checklist and the request sheet need. No price key is read. usage = what one booking uses (usagePerTurnover).
  function RC_catalogue(d) {
    var l = d && Array.isArray(d.items) ? d.items : null; if (!l) return null;
    var n = function (v) { return v === null || v === undefined || v === '' || !isFinite(Number(v)) ? null : Number(v); };
    return l.filter(function (r) { return r && r.id && r.name && r.active !== false; }).map(function (r) {
      var u = n(r.usagePerTurnover), cat = String(r.category || 'Other');
      return { id: String(r.id), name: String(r.name).slice(0, 80), category: cat, qty: n(r.qty), reorder: n(r.reorderBelow), consumable: !!r.consumable, linen: /^linen/i.test(cat.trim()),
        usage: u !== null && u > 0 ? u : null, photo: typeof r.photo === 'string' && /^items\//.test(r.photo) ? r.photo : null,
        guest: !('guestQty' in r) ? undefined : r.guestQty === null || !isFinite(Number(r.guestQty)) ? null : Math.max(0, Math.min(20, Math.round(Number(r.guestQty)))) }; // board 9: what is left for the guest per booking (null = the default rule; undefined = an older server without the key)
    }).sort(function (a, b) { return a.name.localeCompare(b.name); });
  }
  // Stock words for the request sheet: Out, Low · 3 left, OK.
  function RC_level(c) {
    if (!c || c.qty === null) return 'OK';
    if (c.qty <= 0) return 'Out';
    return c.reorder !== null && c.qty <= c.reorder ? 'Low · ' + c.qty + ' left' : 'OK';
  }
  // Tier perks as things to prepare, per team. A first stay gets none (D-360). The cleaner's list keeps the arrival lines that are not things (ID, saved preferences).
  var RC_PERK = {
    id: { C: [['id', 'No need to ask for ID again, one is on file', '', null]] },
    std: { L: [['choc', 'Chocolate', 'For the welcome table', 1], ['water', 'Water bottles, extra', 'On top of the standard set', 2]], C: [['std', 'Chocolate and 2 extra water', 'On the welcome table', null]] },
    prefs: { C: [['prefs', 'Set saved preferences before arrival', 'Pillows, AC temperature', null]] },
    note: { L: [['note', 'Welcome note card', 'The cleaner writes it', 1]], C: [['note', 'Welcome note', 'Handwritten, on the pillow', null]] }
  };
  function RC_perkKeys(tier, hasId) {
    var rk = TIER_RANK[tier] || 0, out = [];
    Object.keys(PERKS).forEach(function (k) { var p = PERKS[k], from = TIER_RANK[p[1]], upto = p[3] ? TIER_RANK[p[3]] : 9; if (rk >= (from || 0) && rk < upto && (k !== 'id' || hasId)) out.push(k); });
    return out;
  }
  function RC_perks(tier, lane, hasId) {
    var pre = lane === 'L' ? 'L:' : '', out = [];
    RC_perkKeys(tier, hasId).forEach(function (k) { ((RC_PERK[k] || {})[lane] || []).forEach(function (x) { out.push({ id: pre + 'p:' + x[0], grp: 'perk', title: x[1], sub: x[2], qty: x[3], em: RC_emoji(x[1]), itemId: null, photo: null, key: x[0] }); }); });
    return out;
  }
  // The perks line under the guest's name (board Main): the things they get, in short words. Saved preferences show as Last time.
  var RC_GP = { std: 'chocolate and 2 extra water', note: 'handwritten welcome note', refresh: 'mid-stay refresh' };
  function RC_guestPerks(tier) {
    var t = tierLabel(tier); if (!t) return null;
    var w = RC_perkKeys(tier, false).filter(function (k) { return RC_GP[k]; }).map(function (k) { return RC_GP[k]; });
    return w.length ? { label: t + ' perks:', line: w.join(', ') + '.' } : null;
  }
  // The standard set (board 9): what stays in the unit for the guest, plus the linen. guestQty n > 0 sets out n per booking, 0 is off; null keeps the default rule
  // (linen one booking uses, rounded, under half a piece left out; consumables off, so a staff supply like detergent never shows). An older server without guestQty:
  // the linen rule and the three things the cleaning checklist sets out (2 water, 2 coffee 3-in-1, 2 coffee sticks, 2 guest kits).
  // Board 10: every row goes to both teams one by one, supplies packs it (L:s:<id>), the cleaner sets it out (s:<id>, which also names the supplies tick as pk).
  var RC_STD_NAMES = [/^bottled water$/i, /^coffee \(3-in-1\)$/i, /^(coffee|sugar).*stick/i, /^toiletries\b/i];
  function RC_stdQty(c, keyed) {
    if (keyed && c.guest > 0) return c.guest;
    if (keyed && c.guest === 0) return 0;
    if (!keyed && RC_STD_NAMES.some(function (re) { return re.test(c.name); })) return 2;
    return c.linen && c.usage !== null && c.usage >= 0.5 ? Math.max(1, Math.round(c.usage)) : 0;
  }
  function RC_std(cat, lane) {
    var keyed = (cat || []).some(function (c) { return c.guest !== undefined; });
    var rows = (cat || []).map(function (c) { return { c: c, q: RC_stdQty(c, keyed) }; }).filter(function (r) { return r.q > 0; })
      .sort(function (a, b) { return (b.c.linen ? 1 : 0) - (a.c.linen ? 1 : 0) || a.c.name.localeCompare(b.c.name); });
    return rows.map(function (r) {
      var c = r.c, x = { id: (lane === 'L' ? 'L:s:' : 's:') + c.id, grp: 'std', title: c.name, sub: c.linen ? 'Linen' : 'Left for guests', qty: r.q, em: RC_emoji(c.name, c.category), itemId: c.id, photo: c.photo };
      if (lane !== 'L') { x.pk = 'L:s:' + c.id; x.sub = ''; }
      return x;
    });
  }
  // The cleaner's row says whether supplies packed it (board 10).
  function RC_packed(x, ticks) { return x && x.pk ? (ticks && ticks[x.pk] ? 'Packed' : 'Not packed') : ''; }
  // The folded standard set says only the count, "<done> of <total>" (phraseology: Ready is for a whole side only; each cleaner row says Packed or Not packed).
  function RC_stdLine(gr, ticks) {
    var t = ticks || {}, l = gr && gr.items || [], done = l.filter(function (x) { return !!t[x.id]; }).length;
    return done + ' of ' + l.length;
  }
  // "Sheets, towels, toilet paper, coffee and 4 more"
  function RC_names(list, max) { var l = (list || []).filter(Boolean), m = max || 4, w = l.slice(0, m).map(function (x, i) { return i ? RC_lf(x) : x; }).join(', '); return l.length <= m ? w : w + ' and ' + (l.length - m) + ' more'; }
  // guest_prep_memory_v1 -> {returning, vip, last: {arrive, depart} | null, items: [{label, qty, source}]}; anything malformed is left out. Labels only: no contact data is kept.
  var RC_MEM_SRC = { last_ticks: 'Prepared last time', last_request: 'Requested last time', last_answer: 'Requested last time', preference: 'Saved preference', 'default': 'Returning guest perk' };
  function RC_memory(d) {
    if (!d || typeof d !== 'object' || d.ok === false) return null;
    var day = /^\d{4}-\d{2}-\d{2}$/, ls = d.last_stay && typeof d.last_stay === 'object' && day.test(String(d.last_stay.arrive || '')) && day.test(String(d.last_stay.depart || '')) ? { arrive: String(d.last_stay.arrive), depart: String(d.last_stay.depart) } : null, seen = {};
    // 3.5.2: a past stay request (early check-in, late check-out, extra bed) is not something to prepare again, so it is left out.
    var items = (Array.isArray(d.items) ? d.items : []).filter(function (x) { return x && typeof x.label === 'string' && x.label.trim() && RC_MEM_SRC[x.source] && !RC_isStayAsk(x.label); }).map(function (x) {
      var q = Math.round(Number(x.qty)); return { label: x.label.trim().slice(0, 80), qty: q >= 1 && q <= 20 ? q : null, source: x.source };
    }).filter(function (x) { var k = x.label.toLowerCase(); if (seen[k]) return false; seen[k] = 1; return true; });
    return { returning: d.returning === true, vip: d.vip === true, last: ls, items: items.slice(0, 12) };
  }
  // "12 to 15 Oct" (the month once when both days share it)
  function RC_range(ls) { if (!ls) return ''; var a = dayLabel(ls.arrive), b = dayLabel(ls.depart); return (a.split(' ')[1] === b.split(' ')[1] ? a.split(' ')[0] : a) + ' to ' + b; }
  // The Last time line under the guest's name: "extra pillow, AC at 24°C, requested a bath mat." The returning default is a perk, not a memory.
  function RC_lastLine(mem) {
    var l = (mem && mem.items || []).filter(function (x) { return x.source !== 'default'; }).slice(0, 4).map(function (x) { return (x.source === 'last_request' ? 'requested ' : '') + RC_lf(x.label); });
    return l.length ? l.join(', ') + '.' : '';
  }
  // A memory line's tick key: a short stable hash of its label (FNV-1a, base 36), so a label that may say something personal (an allergy) is never a key on the phone or the server.
  function RC_hash(t) { var h = 0x811c9dc5, s = String(t == null ? '' : t); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul ? Math.imul(h, 16777619) : (h * 16777619) | 0; } return ('000000' + (h >>> 0).toString(36)).slice(-7); }
  // The Prepare ticks kept per stay (cs-prep-<stay key>) go once the stay is more than 2 days past. idx {stay key: last day}; keys: the storage keys on this phone;
  // guests: Today's stays (the checkout day is recorded for a stay that has ticks here); a key with no day yet is dated today. -> {index, drop: [storage keys to remove]}
  function RC_prepPrune(idx, keys, guests, today) {
    var day = /^\d{4}-\d{2}-\d{2}$/, out = {}, drop = []; if (!day.test(String(today || ''))) return { index: idx || {}, drop: drop };
    Object.keys(idx || {}).forEach(function (k) { if (day.test(String(idx[k]))) out[k] = String(idx[k]); });
    var has = {}; (keys || []).forEach(function (k) { if (typeof k === 'string') has[k] = 1; });
    (guests || []).forEach(function (g) { if (!g) return; var d = day.test(String(g.checkout_date || '')) ? String(g.checkout_date) : day.test(String(g.checkin_date || '')) ? String(g.checkin_date) : today, sk = V7_stayKey(g); if ((has['cs-prep-' + sk] || out[sk]) && (!out[sk] || out[sk] < d)) out[sk] = d; });
    (keys || []).forEach(function (k) { if (typeof k === 'string' && k.indexOf('cs-prep-') === 0 && k.length > 8 && !out[k.slice(8)]) out[k.slice(8)] = today; });
    var cut = addDays(today, -2); Object.keys(out).forEach(function (sk) { if (out[sk] < cut) { drop.push('cs-prep-' + sk); delete out[sk]; } });
    return { index: out, drop: drop };
  }
  function RC_memItems(mem, lane, perks) {
    var pre = lane === 'L' ? 'L:' : '', taken = {}, std = (perks || []).some(function (p) { return p.key === 'std' || p.key === 'choc'; });
    (perks || []).forEach(function (p) { taken[p.title.toLowerCase()] = 1; });
    return (mem && mem.items || []).filter(function (x) { return !(x.source === 'default' && std) && !taken[x.label.toLowerCase()]; }).map(function (x) {
      return { id: pre + 'm:' + RC_hash(x.label.toLowerCase()), grp: 'mem', title: x.label, sub: RC_MEM_SRC[x.source], qty: x.qty, em: RC_emoji(x.label), itemId: null, photo: null, src: x.source };
    });
  }
  // item_requests_v1 -> [{id, stay, who, role, items: [{itemId, name, qty}], note, status, at, resolvedAt, resolvedNote, source 'staff'|'guest', channel}]. The requester is a first name or the role word.
  // source 'guest' (board 11): an owner or admin put down what the guest asked for; channel says where (airbnb, messenger, call) or is null. An older server sends neither: staff.
  function RC_requests(d) {
    var l = d && d.ok !== false && Array.isArray(d.requests) ? d.requests : null; if (!l) return null;
    return l.filter(function (r) { return r && r.id && Array.isArray(r.items) && r.status !== 'removed'; }).map(function (r) {
      var items = r.items.filter(function (x) { return x && typeof x.name === 'string' && x.name.trim(); }).slice(0, 10).map(function (x) { var q = Math.round(Number(x.qty)); return { itemId: x.item_id ? String(x.item_id) : null, name: x.name.trim().slice(0, 80), qty: q >= 1 ? Math.min(20, q) : 1 }; });
      var st = r.status === 'done' || r.status === 'cant_get' ? r.status : 'open';
      return { id: String(r.id), stay: r.stay_key ? String(r.stay_key) : null, who: N_first(r.requester_name) || RC_roleWord(r.requester_role), role: normRole(String(r.requester_role || '')), items: items,
        note: String(r.note || '').slice(0, 500), status: st, at: r.created_at ? String(r.created_at) : '', resolvedAt: r.resolved_at ? String(r.resolved_at) : '', resolvedNote: String(r.resolved_note || '').slice(0, 300),
        source: r.source === 'guest' ? 'guest' : 'staff', channel: RC_CHANNEL[r.channel] ? r.channel : null };
    }).filter(function (r) { return r.items.length; });
  }
  // Which requests a team prepares: supplies prepares what the cleaner or an admin asked for; the cleaner sets out what supplies or an admin asked for. Own requests are under My requests.
  // A guest request (board 11) is on both teams' lists, the owner's or admin's own too.
  function RC_forLane(reqs, lane, sk, mine) {
    var m = mine || {};
    return (reqs || []).filter(function (r) { return r.status !== 'cant_get' && (!r.stay || r.stay === sk) && (r.source === 'guest' || (!m[r.id] && (lane === 'L' ? !isSupplies(r.role) : isSupplies(r.role) || ADMIN_ROLES.indexOf(r.role) >= 0))); });
  }
  // Where the guest asked (board 11 chips). The value is what the server keeps.
  var RC_CHANNEL = { airbnb: 'Airbnb chat', messenger: 'Messenger', call: 'Call or text' };
  function RC_guestSub(r) { return 'Added by ' + r.who + (r.channel && RC_CHANNEL[r.channel] ? ' · ' + RC_CHANNEL[r.channel] : ''); }
  // Phraseology (fixed words): an extra items group is "Extra items · Requested by <first name>" (sub "<Role word> · <time>") or "Extra items · Requested by guest" (sub "Added by <who> · <channel>").
  function RC_reqTitle(r) { return 'Extra items · Requested by ' + (r.source === 'guest' ? 'guest' : r.who); }
  function RC_reqSub(r) { return r.source === 'guest' ? RC_guestSub(r) : [RC_roleWord(r.role), r.at ? H_clock12(r.at) : ''].filter(Boolean).join(' · '); }
  // Who a staff request alerts (s137_other_side_v1: owners, admins and the other side; the requester is skipped). "Request sent. <this> are notified."
  function RC_notified(role, names) { // 3.9.0: names (CS.S7_names) put the registered accounts in place of the role words
    var c = S7_who(names, 'staff'), l = S7_who(names, 'supplies'), o = S7_who(names, 'owner'), cap = function (x) { return x.charAt(0).toUpperCase() + x.slice(1); };
    return isSupplies(role) ? cap(c) + ', ' + o + ' and admins' : role === 'cleaner' || role === 'inspector' ? cap(l) + ', ' + o + ' and admins'
      : role === 'owner' || role === 'admin' ? cap(l) + ', ' + c + ' and admins' : cap(l) + ', ' + c + ', ' + o + ' and admins';
  }
  // item_request_guest_v1's arguments. ch: one of the chip values, or nothing.
  function RC_guestArgs(pid, sk, items, note, ch) {
    var t = String(note || '').trim().slice(0, 500);
    return { p_property_id: pid, p_stay_key: sk, p_items: items, p_note: t || null, p_channel: RC_CHANNEL[ch] ? ch : null };
  }
  // The status line of a request, on its own line. ticked: someone ticked one of its items in the checklist.
  function RC_reqStatus(r, o) {
    o = o || {};
    if (r.status === 'done') return { tone: 'ok', text: 'Done' + (r.resolvedNote ? ': ' + r.resolvedNote : '') };
    if (r.status === 'cant_get') return { tone: 'warn', text: 'Can\u2019t get' + (r.resolvedNote ? ': ' + r.resolvedNote : '') };
    if (o.ticked) return { tone: 'info', text: (o.by || 'The team') + ' is on it' };
    return { tone: 'info', text: o.mine ? 'Sent, waiting' : 'New' };
  }
  // The checklist of one team for one stay. o: {g, lane 'L'|'C', tasks (V7_prepare, cleaner only), mem (RC_memory), reqs (RC_requests), mine {id: 1}, cat (RC_catalogue)}
  // -> [{key, title, aside, items, fold}] in the board's order: perks, from last stay, asked for, before arrival, the standard set (folded).
  // ---- Edit list for one stay (Dec 18 board 13, owner and admin). Kept as marks on the stay (staff_prep_tick_v1 / staff_stay_marks_v1, every phone reads them):
  //   E:x:<target>              left out for this stay (target S<itemId> a standard row, P<perk key> a perk, A<k> an added row)
  //   E:q:<target>:<n>          how many for this stay (1..20); two marks for one target (a change half saved): the larger wins
  //   E:a:<k>:<itemId|->:<name> added for this stay, from stock (itemId) or typed (-); its count is E:q:A<k>:<n>, 1 when none
  // Never a tick: RC_count and RC_stdLine count group rows only; the ready and request regexes are anchored (L:ready:, (^|:)r:).
  var RC_EDIT_RE = /^E:(x|q|a):/;
  function RC_isEdit(k) { return RC_EDIT_RE.test(String(k || '')); }
  function RC_editName(v) { return String(v || '').replace(/[\u0000-\u001f:]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80); }
  function RC_edits(ticks) {
    var t = ticks || {}, out = { x: {}, q: {}, add: [] }, seen = {};
    Object.keys(t).sort().forEach(function (k) {
      if (!t[k]) return; var m;
      if ((m = /^E:x:([SPA][0-9A-Za-z_-]{1,64})$/.exec(k))) out.x[m[1]] = 1;
      else if ((m = /^E:q:([SPA][0-9A-Za-z_-]{1,64}):(\d{1,2})$/.exec(k))) { var n = +m[2]; if (n >= 1 && n <= 20 && !(out.q[m[1]] >= n)) out.q[m[1]] = n; }
      else if ((m = /^E:a:([0-9A-Za-z]{4,16}):([0-9A-Za-z-]{1,40}):(.{1,80})$/.exec(k)) && !seen[m[1]]) { seen[m[1]] = 1; var nm = RC_editName(m[3]); if (nm) out.add.push({ k: m[1], itemId: m[2] === '-' ? null : m[2], name: nm }); }
    });
    return out;
  }
  function RC_editKey(e) { return 'E:a:' + e.k + ':' + (e.itemId || '-') + ':' + RC_editName(e.name); }
  function RC_groups(o) {
    var g = o.g || {}, lane = o.lane === 'L' ? 'L' : 'C', pre = lane === 'L' ? 'L:' : '', out = [], tw = tierLabel(g.tier), ed = RC_edits(o.ticks);
    var perks = RC_perks(g.tier, lane, !!g.id_photo_path).filter(function (x) { return !ed.x['P' + x.key]; });
    if (perks.length) out.push({ key: 'perk', title: tw + ' perks' + (lane === 'C' ? ' to set out' : ''), aside: '', items: perks });
    var mi = RC_memItems(o.mem, lane, perks); if (mi.length) out.push({ key: 'mem', title: o.mem && o.mem.last ? 'From last stay' : 'Saved for this guest', aside: RC_range(o.mem && o.mem.last), items: mi });
    var asked = {}; (o.mem && o.mem.items || []).forEach(function (x) { if (x.source === 'last_request') asked[x.label.toLowerCase()] = 1; });
    RC_forLane(o.reqs, lane, o.sk, o.mine).forEach(function (r) {
      var gst = r.source === 'guest';
      out.push({ key: 'req', req: r.id, guest: gst, title: RC_reqTitle(r), aside: RC_reqSub(r), note: r.note, items: r.items.map(function (x, i) {
        return { id: pre + 'r:' + r.id + ':' + i, grp: 'req', title: x.name, sub: !gst && asked[x.name.toLowerCase()] ? 'Also requested last stay' : '', qty: x.qty, em: RC_emoji(x.name), itemId: x.itemId, photo: null };
      }) });
    });
    var tk = lane === 'C' ? (o.tasks || []).filter(function (t) { return t.src !== 'perk'; }) : [];
    if (tk.length) out.push({ key: 'task', title: 'Before arrival', aside: '', items: tk.map(function (t) { return { id: t.id, grp: 'task', title: t.title, sub: t.sub, tag: t.tag, src: t.src, qty: null, em: '', itemId: null, photo: null, due: t.due }; }) });
    var ad = ed.add.filter(function (a) { return !ed.x['A' + a.k]; }).map(function (a) {
      var x = { id: pre + 'a:' + a.k, grp: 'add', title: a.name, sub: a.itemId ? '' : 'Not in stock', qty: ed.q['A' + a.k] || 1, em: RC_emoji(a.name), itemId: a.itemId, photo: null, ek: 'A' + a.k };
      if (lane !== 'L') { x.pk = 'L:a:' + a.k; x.sub = ''; } return x;
    });
    if (ad.length) out.push({ key: 'add', title: 'Extra items · Added for this stay', aside: '', items: ad });
    var st = RC_std(o.cat, lane).filter(function (x) { return !ed.x['S' + x.itemId]; }).map(function (x) {
      var q = ed.q['S' + x.itemId]; if (q && q !== x.qty) { x.qty = q; x.chg = true; if (lane === 'L') x.sub = 'Changed for this stay'; } return x;
    });
    if (st.length) out.push({ key: 'std', lane: lane, title: 'Standard set', aside: '', fold: true, items: st });
    return out;
  }
  // The photos for the lines that name a stock item (the catalogue holds the storage path).
  function RC_withPhotos(groups, cat) {
    var by = {}; (cat || []).forEach(function (c) { by[c.id] = c; });
    (groups || []).forEach(function (gr) { gr.items.forEach(function (x) { var c = x.itemId && by[x.itemId]; if (c && !x.photo) x.photo = c.photo; }); });
    return groups;
  }
  // Counts. Supplies: "6 of 14 done · water bottles short"; the cleaner: "4 of 8 done · set out the pillows next".
  function RC_count(groups, ticks, lane, short) {
    var t = ticks || {}, all = [];
    (groups || []).forEach(function (gr) { gr.items.forEach(function (x) { all.push(x); }); });
    var done = all.filter(function (x) { return !!t[x.id]; }).length, next = all.filter(function (x) { return !t[x.id] && x.key !== 'id'; })[0]; // the ID line only informs: never the next thing to do
    var line = lane === 'L' ? done + ' of ' + all.length + ' done' + (short && short.length ? ' · ' + RC_lf(short[0].name) + ' short' : '')
      : done + ' of ' + all.length + ' done' + (next ? ' · ' + RC_lf(next.title) + (done ? ' next' : ' first') : '');
    return { done: done, total: all.length, line: line, next: next || null };
  }
  function RC_groupCount(gr, ticks) { if (gr.key === 'std') return RC_stdLine(gr, ticks); var t = ticks || {}; return gr.items.filter(function (x) { return !!t[x.id]; }).length + ' of ' + gr.items.length; }
  // What the shelf is short of: each stock item's need over the lines (the extra water perk counts on the water item) against what is on hand.
  function RC_short(groups, cat) {
    var need = {}, by = {}, perkOn = {}, water = (cat || []).filter(function (c) { return c.consumable && /water/i.test(c.name); })[0];
    (cat || []).forEach(function (c) { by[c.id] = c; });
    (groups || []).forEach(function (gr) { gr.items.forEach(function (x) {
      var id = x.itemId || (x.key === 'water' && water ? water.id : null); if (!id || !(x.qty > 0)) return;
      need[id] = (need[id] || 0) + x.qty; if (x.grp === 'perk') perkOn[id] = 1;
    }); });
    return Object.keys(need).filter(function (id) { return by[id] && by[id].qty !== null && by[id].qty < need[id]; }).map(function (id) {
      return { id: id, name: by[id].name, have: Math.max(0, by[id].qty), need: need[id], perk: !!perkOn[id] };
    });
  }
  function RC_shortNote(s, tierWord) { return s ? s.name + ' short. ' + s.have + ' on the shelf, ' + s.need + ' needed' + (s.perk ? ' with the ' + (tierWord ? tierWord + ' perks' : 'perks') : '') + '.' : ''; }
  // The supplies hand-off is a tick on the shared per-stay marks: L:ready:<Manila minute>. The latest one says when.
  function RC_readyKey(iso) { var d = new Date(iso); if (isNaN(d.getTime())) return null; var p = manilaParts(d); return 'L:ready:' + p.y + '-' + pad(p.m) + '-' + pad(p.d) + 'T' + pad(p.h) + ':' + pad(p.min); }
  function RC_readyAt(ticks) {
    var k = Object.keys(ticks || {}).filter(function (x) { return /^L:ready:\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(x) && ticks[x]; }).sort().pop();
    if (!k) return null; var m = /T(\d{2}):(\d{2})$/.exec(k), h = +m[1];
    return { key: k, day: k.slice(8, 18), clock: (h % 12 === 0 ? 12 : h % 12) + ':' + m[2] + ' ' + (h >= 12 ? 'pm' : 'am') };
  }
  // Request extra items: the lines sent. sel: {itemId: {name, qty}}; free: the typed thing. 1 to 10 lines, each 1 to 20.
  var RC_REQ_MAX = 10;
  // stay: the stay request keys picked (RC_STAY), each one line with its fee in the name.
  // names (3.5.3): a stay request's line once its time is saved ({late: 'Late check-out to 2:00 PM · fee due'}); without it the 3.5.2 line.
  function RC_reqItems(sel, free, stay, names) {
    var items = Object.keys(sel || {}).filter(function (id) { return sel[id] && sel[id].qty > 0; }).map(function (id) { return { item_id: /^q:/.test(id) ? null : id, name: String(sel[id].name || '').slice(0, 80), qty: Math.max(1, Math.min(20, Math.round(sel[id].qty))) }; });
    var f = String(free || '').trim().slice(0, 80); if (f) items.push({ item_id: null, name: f, qty: 1 });
    RC_STAY.forEach(function (x) { if ((stay || []).indexOf(x.k) >= 0) items.push({ item_id: null, name: String((names && names[x.k]) || x.line).slice(0, 80), qty: 1 }); });
    return { items: items, err: !items.length ? 'none' : items.length > RC_REQ_MAX ? 'many' : '' };
  }
  // The guest request dialog (Dec 18 board 12): the six things guests ask for most, each matched to a stock item by name when one is there.
  // A returning guest's past asks (RC_memory items from last_request) come first. -> [{key, title, sub, name, em, itemId, photo, one, many}], 8 at most.
  // key: the stock item's id, or 'q:<k>' for an ask with no stock item (it goes as a typed line, item_id null).
  var RC_QUICK = [
    { k: 'towel', title: 'Extra towels', re: /\bbath towel|\btowel/i, one: 'towel', many: 'towels', em: '\ud83d\udec1' },
    { k: 'pillow', title: 'Extra pillow', re: /\bpillow(?!\s*(case|cover|slip))/i, one: 'pillow', many: 'pillows', em: '\ud83d\udecf\ufe0f' },
    { k: 'blanket', title: 'Extra blanket', re: /\bblanket|\bcomforter|\bduvet/i, one: 'blanket', many: 'blankets', em: '\ud83e\udde3' },
    { k: 'water', title: 'Bottled water', re: /\bwater\b/i, one: 'bottle of water', many: 'bottles of water', em: '\ud83d\udca7' },
    { k: 'coffee', title: 'Coffee', re: /\bcoffee/i, one: 'coffee', many: 'coffees', em: '\u2615' },
    { k: 'toiletries', title: 'Toiletries', re: /\btoiletr|\btoothbrush|\bamenit/i, one: 'toiletries set', many: 'toiletries sets', em: '\ud83e\uddf4' }
  ];
  // 3.5.2 (board 15): stay requests. Each goes as one typed line (early and late with "fee due"; the extra bed is in the room rate, owner 18 Dec, so it only says "to prepare"), so supplies and the cleaner see it on the checklist;
  // the owner or admin charges it in Edit booking. The booking times do not change by themselves. A stay request is never offered back as a suggestion.
  var RC_STAY = [
    { k: 'early', title: 'Early check-in', line: 'Early check-in \u00b7 fee due' },
    { k: 'late', title: 'Late check-out', line: 'Late check-out \u00b7 fee due' },
    { k: 'bed', title: 'Extra bed', line: 'Extra bed \u00b7 to prepare' }
  ];
  // ---- 3.5.3: early check-in and late check-out times and their fees (approved boards FeeDue and TimesPaid). Prefix FT_. Pure.
  // A time in the words of the boards: '14:00' -> '2:00 PM', '12:00' -> '12:00 NN', '11:30' -> '11:30 AM'. Anything else is ''.
  function FT_word(t) { var m = V7_min(t); if (m === null) return ''; var h = Math.floor(m / 60), mi = pad(m % 60); if (h === 12 && mi === '00') return '12:00 NN'; return (h % 12 === 0 ? 12 : h % 12) + ':' + mi + ' ' + (h >= 12 ? 'PM' : 'AM'); }
  function FT_hhmm(m) { return pad(Math.floor(m / 60)) + ':' + pad(m % 60); }
  // The pills: whole hours. An arrival from the earliest a guest can ask for (9:00 AM, booking settings since the Dec 23 release) up to the house time;
  // a leaving, four hours on from the house time (12:00 NN to 3:00 PM). house: A_houseTimes().
  var FT_EARLIEST = 9 * 60;
  function FT_picks(which, house) { var h = house || A_houseTimes(null), out = [], m; if (which === 'early') { for (m = Math.min(FT_EARLIEST, h.inMin); m <= h.inMin; m += 60) out.push(FT_hhmm(m)); return out; } for (var i = 0; i < 4; i++) out.push(FT_hhmm(h.outMin + i * 60)); return out; }
  // Hours outside the house time (early: before the check-in; late: after the check-out). Never below 0.
  function FT_hours(which, t, house) { var h = house || A_houseTimes(null), m = V7_min(t); if (m === null) return 0; return Math.max(0, which === 'early' ? h.inMin - m : m - h.outMin) / 60; }
  function FT_hoursWord(n) { return n + (n === 1 ? ' hour' : ' hours'); }
  function FT_peso(n) { var v = Math.round(Number(n) * 100) / 100, s = (Math.round(v) === v ? String(v) : v.toFixed(2)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); return '\u20b1' + s; }
  // Another live stay on the same day: for a late check-out one that checks in on the check-out day, for an early check-in one that checks out on the check-in day.
  // stays: the merged stays (CS.mergeStays); the stay itself is never counted.
  function FT_other(which, st, stays) {
    if (!st) return false;
    return (stays || []).some(function (x) {
      if (!x || x.status === 'cancelled' || (x.checkin_date === st.checkin_date && x.checkout_date === st.checkout_date)) return false;
      return which === 'late' ? x.checkin_date === st.checkout_date : x.checkout_date === st.checkin_date;
    });
  }
  // The note under the pills. {due, text}: due '₱400 due' (null with no hours or no rate), text ' · 2 hours × ₱200. Nobody checks in that day.'
  function FT_note(which, hrs, rate, other) {
    var day = which === 'late' ? (other ? 'Another guest checks in that day.' : 'Nobody checks in that day.') : (other ? 'Another guest checks out that day.' : 'Nobody checks out that day.');
    if (!(hrs > 0)) return { due: null, text: day };
    if (!(rate > 0)) return { due: null, text: FT_hoursWord(hrs) + (which === 'late' ? ' after the check-out. ' : ' before the check-in. ') + day };
    return { due: FT_peso(Math.floor(hrs * rate)) + ' due', text: ' \u00b7 ' + FT_hoursWord(hrs) + ' \u00d7 ' + FT_peso(rate) + '. ' + day };
  }
  // booking_times_set_v1's arguments: the picked end moves, the other end keeps the stay's own time; the house time goes as null.
  function FT_args(pid, g, which, t, house, key, reason) {
    var h = house || A_houseTimes(null), m = V7_min(t), own = function (x) { var v = V7_min(x); return v === null ? null : FT_hhmm(v); };
    var ci = which === 'early' ? (m === null || m === h.inMin ? null : FT_hhmm(m)) : own(g && g.checkin_time), co = which === 'late' ? (m === null || m === h.outMin ? null : FT_hhmm(m)) : own(g && g.checkout_time);
    if (ci !== null && V7_min(ci) === h.inMin) ci = null; if (co !== null && V7_min(co) === h.outMin) co = null;
    return { p_property_id: pid, p_uid: g && g.uid ? String(g.uid) : null, p_checkin_time: ci, p_checkout_time: co, p_reason: String(reason || 'Guest request in the Staff app').slice(0, 500), p_idempotency_key: key };
  }
  // The checklist line once the time is saved: 'Late check-out to 2:00 PM · fee due', 'Early check-in at 12:00 NN'; no fee words for Airbnb or the house time.
  function FT_line(which, t, fee) { return (which === 'late' ? 'Late check-out to ' : 'Early check-in at ') + FT_word(t) + (fee ? ' \u00b7 fee due' : ''); }
  function FT_air(st) { return !!st && st.source === 'airbnb'; }
  // The time words of a stay (Next card, day sheet, the cleaner's view). end 'out': a check-out after the house time -> Leaves 2:00 PM · late, Cleaning after 2:00 PM.
  // end 'in': an arrival before the house time -> Arrives 12:00 NN · early; an Airbnb arrival at its own time -> Arrives 12:00 NN · from Airbnb. [{tone, icon, text}]
  function FT_chips(st, end, house) {
    var h = house || A_houseTimes(null); if (!st) return [];
    if (end === 'out') { var o = V7_min(st.checkout_time); if (o === null || o <= h.outMin) return []; var w = FT_word(st.checkout_time); return [{ tone: 'warn', icon: 'logout', text: 'Leaves ' + w + ' \u00b7 late' }, { tone: 'info', icon: 'sparkles', text: 'Cleaning after ' + w }]; }
    var i = V7_min(st.checkin_time); if (i === null || i === h.inMin) return [];
    if (FT_air(st)) return [{ tone: 'warn', icon: 'clock', text: 'Arrives ' + FT_word(st.checkin_time) + ' \u00b7 from Airbnb' }];
    return i < h.inMin ? [{ tone: 'warn', icon: 'clock', text: 'Arrives ' + FT_word(st.checkin_time) + ' \u00b7 early' }] : [];
  }
  // Airbnb stays: where a fee would show, "Fee collected by Airbnb" (only when the stay has a time of its own outside the house times).
  function FT_airFee(st, end, house) { return FT_air(st) && (end === 'out' ? FT_chips(st, 'out', house).length > 0 : FT_chips(st, 'in', house).length > 0); }
  function RC_isStayAsk(label) { return /\b(early\s*check[\s-]*in|late\s*check[\s-]*out|extra\s*bed)\b/i.test(String(label || '')); }
  // Suggestions, best first: this guest's past asks (Requested last time, Saved preference), then the house order (Often asked by guests).
  // The dialog shows the first 3 and a Show more for the rest (RC_QUICK_SHOW).
  var RC_QUICK_SHOW = 3;
  function RC_quickRows(cat, mem) {
    var c = (cat || []).slice().sort(function (a, b) { return (b.guest ? 1 : 0) - (a.guest ? 1 : 0) || a.name.localeCompare(b.name); }), used = {}, rows = [];
    var find = function (re) { for (var i = 0; i < c.length; i++) if (!used[c[i].id] && re.test(c[i].name)) return c[i]; return null; };
    var why = {}, past = (mem && mem.items || []).filter(function (x) { return (x.source === 'last_request' || x.source === 'last_answer' || x.source === 'preference') && x.label && !RC_isStayAsk(x.label); }).map(function (x) { if (!why[x.label]) why[x.label] = RC_MEM_SRC[x.source]; return x.label; });
    var quick = RC_QUICK.map(function (q) { var it = find(q.re); if (it) used[it.id] = 1; return { key: it ? it.id : 'q:' + q.k, title: q.title, sub: it ? 'Often asked by guests' : 'Often asked \u00b7 not in stock', stock: it ? it.name : '', name: it ? it.name : q.title, em: q.em, itemId: it ? it.id : null, photo: it ? it.photo : null, one: q.one, many: q.many, asked: false }; });
    var front = [];
    past.forEach(function (lb) {
      var l = lb.toLowerCase(), q = quick.filter(function (r) { return !r.asked && (r.name.toLowerCase() === l || r.title.toLowerCase() === l || RC_QUICK.some(function (z) { return z.title === r.title && z.re.test(lb); })); })[0];
      if (q) { q.asked = true; q.why = why[lb]; front.push(q); return; }
      var it = c.filter(function (x) { return !used[x.id] && x.name.toLowerCase() === l; })[0]; if (it) used[it.id] = 1;
      if (front.length < 4) front.push({ key: it ? it.id : 'q:p' + RC_hash(l).slice(0, 8), title: lb, stock: it ? it.name : '', name: it ? it.name : lb, em: RC_emoji(lb), itemId: it ? it.id : null, photo: it ? it.photo : null, one: '', many: '', asked: true, why: why[lb] });
    });
    front.forEach(function (r) { r.sub = (r.why || 'Requested last time') + (r.itemId && r.stock && r.stock !== r.title ? ' \u00b7 ' + r.stock : ''); });
    rows = front.concat(quick.filter(function (r) { return !r.asked; }));
    var seen = {}; return rows.filter(function (r) { if (seen[r.key]) return false; seen[r.key] = 1; return true; }).slice(0, 8);
  }
  // The dialog's button: "Add 2 towels" for one quick line, else "Add 3 items"; "Add" with nothing picked.
  function RC_greqLabel(lines, quick) {
    var l = (lines || []).filter(function (x) { return x && x.qty > 0; }); if (!l.length) return 'Add';
    if (l.length === 1) { var q = (quick || []).filter(function (r) { return r.key === l[0].key; })[0]; if (q && q.one) return 'Add ' + l[0].qty + ' ' + (l[0].qty === 1 ? q.one : q.many); }
    return 'Add ' + l.length + (l.length === 1 ? ' item' : ' items');
  }
  // An older server without item_request_create_v1: the stock lines go as supply_remind_v1 (owners and admins, shopping list), the typed thing in its note. null = nothing it can send.
  function RC_remindArgs(pid, items, note) {
    var ids = (items || []).filter(function (x) { return x.item_id; }).map(function (x) { return x.item_id; }); if (!ids.length) return null;
    var extra = (items || []).filter(function (x) { return !x.item_id; }).map(function (x) { return x.name; }), t = [String(note || '').trim(), extra.length ? 'Also: ' + extra.join(', ') : ''].filter(Boolean).join(' ');
    return { p_property_id: pid, p_item_ids: ids.slice(0, RC_REQ_MAX), p_note: t.slice(0, 200) || null };
  }
  // The Anything else ask (board Ask)
  var RC_ASK_PICKS = ['Flowers', 'Birthday note', 'Fruit', 'Snacks', 'Extra towels', 'Something else'];
  function RC_askArgs(pid, sk, a) {
    a = a || {}; var mode = a.mode === 'will_prepare' ? 'will_prepare' : 'prepared', picks = RC_ASK_PICKS.filter(function (p) { return a.picks && a.picks[p]; }), det = String(a.details || '').trim().slice(0, 500);
    if (!picks.length && !det && !a.photo) return { err: 'empty' };
    return { args: { p_property_id: pid, p_stay_key: sk, p_mode: mode, p_picks: picks, p_details: det || null, p_photo_path: a.photo || null } };
  }
  function RC_answers(d) {
    var l = d && d.ok !== false && Array.isArray(d.answers) ? d.answers : null; if (!l) return null;
    return l.filter(function (x) { return x && (x.mode === 'prepared' || x.mode === 'will_prepare'); }).map(function (x) {
      return { id: x.id ? String(x.id) : '', who: RC_first(x.answered_by_name || x.name) || RC_roleWord(x.role), role: String(x.role || ''), mode: x.mode, picks: (Array.isArray(x.picks) ? x.picks : []).filter(function (p) { return typeof p === 'string'; }).map(function (p) { return p.slice(0, 40); }),
        details: String(x.details || '').slice(0, 500), photo: !!x.photo_path, at: x.created_at ? String(x.created_at) : '', mine: x.mine === true };
    });
  }
  // "flowers, fruit · sunflowers in the blue vase"
  function RC_answerLine(a) { return [a.picks.map(RC_lf).join(', '), a.details].filter(Boolean).join(' · ') + (a.photo ? ' (photo)' : ''); }
  // The What's new tour (board Tour): steps per role; each moves on only when the person taps the thing named.
  var RC_TOUR = {
    prep: ['Your checklist for the next guest', 'Perks first, then extra items. Tap the Prepare row to open it.', 'Tap the row to go on'],
    photo: ['Tap a photo to zoom', 'Each item shows its picture. Tap one to see it large, then close it.', 'Tap a photo to go on'],
    tick: ['Tick one item', 'Practice only: nothing is ticked. Tick each item when it is done, and the count at the top follows.', 'Tick an item to go on'],
    req: ['Request extra items', 'Request extra items for this stay. Owner, admins and the other side get one alert each.', 'Tap Request extra items to go on'],
    ask: ['Tell us what you will prepare', 'Flowers, a birthday note, anything extra. It is kept for the next visit.', 'Tap the row to go on'],
    today: ['Tap Today again to refresh', 'Tap Today in the tab bar at any time for the latest.', 'Tap Today to go on'],
    perks: ['Perks on the guest card', 'The tier perks and what the guest had last time show under the name.', 'Tap the perks to go on'],
    greq: ['Add a guest request', 'Pick what the guest asked for. It goes on both checklists as Extra items · Requested by guest, and the supplies and cleaning teams get one alert each.', 'Tap Guest request to go on'],
    ireq: ['Extra items requested', 'Extra items requested by staff and guests: who, what and when.', 'Tap Extra items requested to go on'],
    done: ['Mark one Done', 'Practice only: nothing is changed. Done notifies the requester.', 'Tap Done to go on'],
    news: ['Find What\u2019s new under More', 'Play this tour again from What\u2019s new.', 'Tap More to finish']
  };
  function RC_tourSteps(role) {
    var l = RC_lane(role), ks = l === 'L' ? ['prep', 'photo', 'tick', 'req'] : l === 'C' ? ['prep', 'photo', 'tick', 'ask', 'today'] : ['perks', 'prep', 'greq', 'ireq', 'done', 'today', 'news'];
    return ks.map(function (k) { return { key: k, title: RC_TOUR[k][0], text: RC_TOUR[k][1], hint: RC_TOUR[k][2] }; });
  }
  // Dec 18 (3.5.2, owner: "the guide or tour should only show once... it becomes annoying if it shows on every open of the app"): once per phone and role, NOT per app version.
  // The old key carried the version, so 3.4.99, 3.5.0 and 3.5.1 each played it again. RC_TOUR_ID changes only when the tour's own steps change.
  var RC_TOUR_ID = 'rc1';
  function RC_tourKey(role) { return 'cs-wn-' + RC_TOUR_ID + '-' + String(role || 'none').replace(/[^a-z]/g, ''); }
  // Seen: the new key, or any older per-version key for this role (cs-wn-3.5.1-admin), so a phone that saw it on 3.5.1 never sees it again.
  function RC_tourSeen(ls, role) {
    if (!ls) return true; var r = String(role || 'none').replace(/[^a-z]/g, '');
    try {
      if (ls.getItem(RC_tourKey(role)) === '1') return true;
      var n = typeof ls.length === 'number' ? ls.length : 0;
      for (var i = 0; i < n; i++) { var k = ls.key(i); if (k && /^cs-wn-[0-9.]+-[a-z]+$/.test(k) && k.slice(k.lastIndexOf('-') + 1) === r && ls.getItem(k) === '1') return true; }
    } catch (e) { return true; } // storage that cannot be read: never show it, rather than show it every time
    return false;
  }
  // A practice step: the tap is shown, never sent (no tick, no Done).
  function RC_tourPractice(key) { return key === 'tick' || key === 'done'; }
  // The next step to show from i on whose target is on the page; -1 ends the tour.
  function RC_tourNext(steps, i, has) { for (var k = Math.max(0, i); k < (steps || []).length; k++) if (!has || has(steps[k].key)) return k; return -1; }
  // v7 streamline: the one camera-or-library picker. Two labels, each wrapping its own file input, so a tap opens the picker with no script; the camera one asks for
  // the back camera. o: {cls (wrapper class), btn (button class), icon(name) -> svg, camera, library (button words), input (input class, default sr), camId, libId,
  // attr (extra input attributes, already escaped), accept (default image/*), libAccept (the library input's own accept), multiple (library only), disabled}
  function PF_pickPair(o) {
    o = o || {}; var acc = o.accept || 'image/*', ic = typeof o.icon === 'function' ? o.icon : function () { return ''; }, b = o.btn || 'btn btn-secondary';
    var inp = function (id, a, cap, more) { return '<input class="' + (o.input || 'sr') + '"' + (id ? ' id="' + id + '"' : '') + (o.attr ? ' ' + o.attr : '') + ' type="file" accept="' + a + '"' + (cap ? ' capture="environment"' : '') + (more || '') + (o.disabled ? ' disabled' : '') + '>'; };
    return '<div class="' + (o.cls || 'row-wrap') + '"><label class="' + b + '">' + ic('camera') + esc(o.camera || 'Take a photo') + inp(o.camId, acc, true) + '</label>' +
      '<label class="' + b + '">' + ic('image') + esc(o.library || 'Choose a photo') + inp(o.libId, o.libAccept || acc, false, o.multiple ? ' multiple' : '') + '</label></div>';
  }
  // ---- 3.7.0 (Round 7 boards: Today, Laundry, Supplies, States): simpler staff and supplies screens. Pure helpers, prefix RB_ (the fun progress bar) and S7_.
  // The fun progress bar: a rabbit runs along the bar as steps or linen items are ticked off. Umbrella on a rainy day, sun hat on a hot one; a slow turtle when the
  // cleaning report runs late. The weather is the same forecast the title card reads (wxCard plus payload.weather.current). Nothing here reads a clock.
  var RB_RAIN_PCT = 50, RB_HOT_C = 33;
  // Late: the report is due this many minutes after the guest leaves (the departure time after any approved late check-out). No other due time exists in the app.
  var RB_LATE_MIN = 180;
  function RB_rainCode(c) { c = c == null || c === '' ? NaN : +c; return isFinite(c) && ((c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95); }
  // wx: {rain (the title card's rain flag), pct (chance of rain today), code (weather code), hi (today's high, C)}
  function RB_gear(wx) {
    if (!wx || typeof wx !== 'object') return '';
    var pct = wx.pct == null || wx.pct === '' ? NaN : +wx.pct, hi = wx.hi == null || wx.hi === '' ? NaN : +wx.hi;
    if (wx.rain === true || (isFinite(pct) && pct >= RB_RAIN_PCT) || RB_rainCode(wx.code)) return 'umbrella';
    return isFinite(hi) && hi >= RB_HOT_C ? 'hat' : '';
  }
  // Late only on the day itself, when the clean is not finished and the clock is past departure + RB_LATE_MIN. outMin: the departure in minutes after midnight
  // (the guest's own check-out time when it is later than the house time, so a late check-out moves the due time with it and never makes the cleaner late).
  function RB_late(o) {
    o = o || {}; if (o.finished || o.day == null || o.day !== o.today) return false;
    var out = +o.outMin, now = +o.nowMin; return isFinite(out) && isFinite(now) && now > out + RB_LATE_MIN;
  }
  // {done, total, late, wx} -> {pct, runner, gear, text, rain, sun}. No total known: 0 % and "Not started", or 100 % and "All done" once done.
  function RB_state(o) {
    o = o || {}; var total = Math.max(0, Math.floor(+o.total) || 0), done = Math.max(0, Math.floor(+o.done) || 0);
    var pct = total ? Math.round(Math.min(done, total) / total * 100) : (done ? 100 : 0), gear = RB_gear(o.wx);
    return { pct: pct, runner: o.late ? 'turtle' : 'rabbit', gear: gear, rain: gear === 'umbrella', sun: gear === 'hat', late: !!o.late,
      text: total ? Math.min(done, total) + ' of ' + total : (done ? 'All done' : 'Not started') };
  }
  // The markup (the checklist copies the same): role progressbar, track, fill with a sheen, the flag at the end, the runner (rabbit hopping with dust, or the
  // bigger turtle rocking), rain drops on a rainy day, a glow on the sun hat. label: what is counted ("Cleaning steps done"). Motion is CSS only (.runbar in styles.css).
  function RB_html(st, label) {
    st = st || RB_state({}); var w = st.pct + '%', gear = st.gear === 'umbrella' ? '\u2602\uFE0F' : st.gear === 'hat' ? '\uD83D\uDC52' : '';
    return '<div class="runbar' + (st.late ? ' late' : '') + (!st.late && st.pct === 0 ? ' idle' : st.pct >= 100 ? ' done' : '') + (st.rain ? ' rain' : st.sun ? ' sun' : '') + '" role="progressbar" aria-label="' + esc(label || 'Progress') + '" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + st.pct + '" aria-valuetext="' + esc(st.text + (st.late ? ', running late' : '')) + '">' +
      '<div class="rtrack">' + (st.rain ? '<span class="drops" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></span>' : '') + '<i class="rfill" style="width:' + w + '"><i class="sheen"></i></i><span class="flag" aria-hidden="true">\uD83C\uDFC1</span>' +
      '<span class="runner" style="left:' + w + '" aria-hidden="true">' + (st.late ? '' : '<span class="dust"><i></i><i></i><i></i></span>') + '<span class="rb">' + (st.late ? '\uD83D\uDC22' : '\uD83D\uDC07') + '</span>' + (gear ? '<span class="gear">' + gear + '</span>' : '') + '</span></div>' +
      '<span class="rcount num" aria-hidden="true">' + esc(st.text) + '</span></div>';
  }
  // 3.8.1: the cleaner's progress as the checklist left it on this phone (localStorage cs_rb_progress_v1, counts only). Today's note gives the step; an older note
  // gives only the number of steps, so the bar reads "0 of 47" before the clean starts. Anything unreadable: null (the bar keeps "Not started").
  function S7_rbLocal(raw, today) {
    var o = null; try { o = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { o = null; }
    if (!o || typeof o !== 'object') return null;
    var of = Math.floor(+o.total), step = Math.floor(+o.done);
    if (!(of > 0) || !(step >= 0) || step > of) return null;
    return { step: o.day === today ? step : 0, of: of };
  }
  // 3.8.1: the people with the guest for the staff Today: first names with adult or child, never the main guest again (guest_companions holds the guest's own row,
  // sometimes with the first name only, so a row matching the guest's full name or first name is left out).
  function S7_with(g) {
    var full = String((g && g.guest_name) || '').trim().toLowerCase(), first = full.split(/\s+/)[0] || '', out = [];
    (Array.isArray(g && g.companions) ? g.companions : []).forEach(function (x) {
      var nm = String((x && x.name) || '').trim(), lo = nm.toLowerCase(); if (!nm || lo === full || (first && lo === first)) return;
      var a = x.age_group === 'adult' ? 'adult' : x.age_group === 'child' ? 'child' : '', f = nm.split(/\s+/)[0];
      if (out.some(function (o) { return o.name === f; })) return;
      out.push({ name: f, age: a });
    });
    return out;
  }
  // Names come from the registered accounts (staff_names_v2 {by_role}, staff_names_v1 rows {role, label}, or task_assignees_v1 rows {user_id, role, label}), never typed in the app.
  // The first account of each role; none: null. 3.9.0 (round 5): the owner has its own key; "admin" still falls back to the owner when no admin is registered.
  function N_first(s) { var w = String(s || '').trim().split(/\s+/); return (w.length > 1 && /^(mama|nanay|tatay|ate|kuya|tita|tito|lola|lolo|manang|manong|ma'?am|sir|ms|mrs|mr)\.?$/i.test(w[0]) ? w[0] + ' ' + w[1] : w[0]) || null; } // 3.8.1: a title stays with its name ("Mama Ana", not "Mama")
  // 3.9.0 (supplies rename): the supplies account is under "supplies" (role 'supplies', or 'laundry' before the server's data step). An account with no display name
  // (needs_name, staff_names_v2) is listed in needs [{user_id, role}] so the owner and admin get "Add a name for this account"; its slot stays null (the team word stands in).
  function S7_names(rows) {
    var out = { staff: null, supplies: null, admin: null, owner: null, finance: null, needs: [] }, first = N_first, KEY = { cleaner: 'staff', supplies: 'supplies', laundry: 'supplies', admin: 'admin', owner: 'owner', finance: 'finance' };
    (Array.isArray(rows) ? rows : []).forEach(function (r) {
      if (r && r.needs_name) { var rr = normRole(String(r.role || '')); if (!out.needs.some(function (x) { return x.user_id === r.user_id && x.role === rr; })) out.needs.push({ user_id: r.user_id || null, role: rr }); return; }
      if (!r || !r.label) return; var k = KEY[r.role] || null;
      if (k && !out[k]) out[k] = first(r.label);
    });
    if (!out.admin) out.admin = out.owner;
    return out;
  }
  // staff_names_v2 (round 5): {ok, people:[{user_id, role, display_name}], by_role:{owner:[names], admin:[...], ...}} as the rows S7_names reads. null for any other answer.
  function N_rowsV2(d) {
    if (!d || typeof d !== 'object' || d.ok === false) return null; var rows = [];
    if (Array.isArray(d.people)) d.people.forEach(function (x) { if (x && typeof x.display_name === 'string' && x.display_name.trim()) rows.push({ role: x.role, label: x.display_name.trim() }); else if (x && x.needs_name === true) rows.push({ role: x.role, user_id: x.user_id || null, needs_name: true }); });
    if (!rows.some(function (r) { return r.label; }) && d.by_role && typeof d.by_role === 'object') Object.keys(d.by_role).forEach(function (k) { (Array.isArray(d.by_role[k]) ? d.by_role[k] : []).forEach(function (n) { if (typeof n === 'string' && n.trim()) rows.push({ role: k, label: n.trim() }); }); });
    return rows.length ? rows : null;
  }
  // The names other screens and pages read (pay pages, modules): set once Today knows them, kept on this phone so a page opened alone has them too. Never typed in the app.
  var N_MEM = null, N_LS = 'cs_names_v2';
  function N_set(names, ls) { if (!names || typeof names !== 'object') return; N_MEM = names; try { if (ls) ls.setItem(N_LS, JSON.stringify(names)); } catch (e) { /* this visit only */ } }
  function N_get(ls) { if (N_MEM) return N_MEM; try { var r = ls ? JSON.parse(ls.getItem(N_LS) || 'null') : null; if (r && typeof r === 'object') { if (!r.supplies && r.laundry) r.supplies = r.laundry; N_MEM = r; } } catch (e) { /* none */ } return N_MEM || {}; } // 3.9.0: names kept by an older build under "laundry" read as supplies
  // "Ask <owner>." for a page that cannot help: the registered owner, else the admin, else the role words.
  function N_askLine(names, verb) { var n = names && (names.owner || names.admin); return (verb || 'Ask') + ' ' + (n || 'the owner') + '.'; }
  // The same, from this phone's kept names (pay pages and modules): "Ask <owner>." / "Tell <owner>."
  function N_ask(verb) { var ls = null; try { ls = typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { ls = null; } return N_askLine(N_get(ls), verb); }
  // Receipts to stock: the server's "earlier" entry as three short lines (never a price). Used by Report supply and by the scan in Expenses.
  function RM_earlier(e) {
    e = e || {}; var its = Array.isArray(e.items) ? e.items : [], more = its.length - 3, by = String(e.added_by || '').trim(), on = manilaDayOf(e.added_at);
    return {
      why: e.waiting ? 'This order is already saved and waiting for delivery.' : e.kind === 'photo' ? 'This receipt photo is already in stock.' : e.kind === 'order' ? 'This order number is already in stock.' : e.kind === 'parcel' ? 'This parcel number is already in stock.' : 'The same item was already added for this day.',
      what: its.slice(0, 3).map(function (i) { return String(i.name || 'Item') + ' +' + String(Math.round(Number(i.units) * 100) / 100 || 0) + (i.unit ? ' ' + i.unit : ''); }).join(', ') + (more > 0 ? ' and ' + more + ' more' : ''),
      when: [String(e.vendor || '').trim(), e.purchased_on ? 'bought ' + dayLabel(String(e.purchased_on).slice(0, 10)) : '', on ? 'added ' + dayLabel(on) + (by ? ' by ' + by : '') : ''].filter(Boolean).join(' · ')
    };
  }
  function N_who(key) { var ls = null; try { ls = typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { ls = null; } return S7_who(N_get(ls), key); }
  // A registered name, else a team word, never a role word standing in for a person (3.9.0, owner 21 Dec): "the cleaning team", "the supplies team", "the admin", "the owner".
  function S7_who(names, key) { if (key === 'laundry') key = 'supplies'; var n = names && names[key]; return n || (key === 'staff' ? 'the cleaning team' : key === 'supplies' ? 'the supplies team' : key === 'owner' ? 'the owner' : 'the admin'); }
  // 3.9.0: "Supplies account" / "Cleaner account" for the Add a name row (the kind of account, never a person's name)
  function N_needSub(role) { var t = isSupplies(role) ? 'the supplies team' : role === 'cleaner' ? 'the cleaning team' : ''; return RC_roleWord(normRole(role)) + ' account' + (t ? ' \u00b7 shows as ' + t : ''); }
  function S7_cap(s) { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); }
  // Contact admin: only the ways whose data exists. c: {name, phone, messenger, msgHref}. A phone keeps digits and one leading +; Messenger only on its own hosts.
  function S7_contactOptions(c) {
    c = c || {}; var out = [], ph = String(c.phone || '').replace(/[^\d+]/g, '').replace(/(?!^)\+/g, ''), fb = String(c.messenger || '').trim(), nm = String(c.name || '').trim();
    if (c.msgHref && /^#[\w/-]+$/.test(String(c.msgHref))) out.push({ kind: 'msg', label: 'Message in app', href: String(c.msgHref) });
    if (ph.replace(/\D/g, '').length >= 7) out.push({ kind: 'call', label: nm ? 'Call ' + nm : 'Call', href: 'tel:' + ph });
    if (/^https:\/\/(m\.me|(www\.)?messenger\.com|(www\.|m\.)?facebook\.com)\/[^\s"'<>]+$/i.test(fb)) out.push({ kind: 'fb', label: 'Messenger', href: fb });
    return out;
  }
  // The cleaner's Get ready card: the Prepare groups (RC_groups) put under four plain headings. Usual items (the standard set), "<guest> asked for" (guest requests),
  // "<name> asked for" (the other team's request), You asked for (my own requests), Extra for this stay (perks, last stay, added, before arrival). Items keep their ids.
  function S7_readyGroups(groups, o) {
    o = o || {}; var order = [], by = {}, mine = o.mine || {}, guest = String(o.guest || '').trim().split(/\s+/)[0] || 'The guest';
    var put = function (key, title, items) { if (!items.length) return; if (!by[key]) { by[key] = { key: key, title: title, items: [] }; order.push(key); } by[key].items = by[key].items.concat(items); };
    var KEYS = ['usual', 'guest', 'other', 'mine', 'extra'];
    (groups || []).forEach(function (gr) {
      if (!gr || !Array.isArray(gr.items)) return;
      if (gr.key === 'std') put('usual', 'Usual items', gr.items);
      else if (gr.key === 'req' && gr.guest) put('guest', (String(o.other || '').trim().split(/\s+/)[0].toLowerCase() === guest.toLowerCase() ? 'Guest ' : '') + guest + ' asked for', gr.items); // 3.8.3 (board "KEN ASKED FOR"): the first name alone; "Guest" is added only when a staff member shares it (3.8.1 audit)
      else if (gr.key === 'req' && mine[gr.req]) put('mine', 'You asked for', gr.items);
      else if (gr.key === 'req') put('other', S7_cap(o.other || 'The team') + ' asked for', gr.items);
      else put('extra', 'Extra for this stay', gr.items);
    });
    return KEYS.filter(function (k) { return by[k]; }).map(function (k) { return by[k]; });
  }
  // This month's own pay for the Your pay row (the cleaner's own figures only): what was paid, what waits with finance, and what is still to ask for.
  // cands: staff_pay_candidates_v1 (sessions {base, transport}, claims {amount}); mine: staff_pay_my_requests_v1 requests {total, status, created_at, paid_at, months}.
  // figures check: earned is the work done this month: the request lines dated this month (months, by the server) and what is not asked for yet and dated this month. Work from an earlier month
  // that is asked for or paid in this one is not this month's. known is false when the requests could not be read or an older server sends no months: the line is then not drawn.
  // 3.11.21: the Room ready card shows one status. o: {done, out: a guest leaves today, left: marked as gone, arrives: a guest arrives today, nowMin, outM, inM}
  function S7_roomState(o) {
    if (o.done) return 'done';
    if (o.out && !o.left && o.nowMin < o.outM) return 'wait';
    if (o.arrives && o.nowMin >= o.inM) return 'late';
    if (o.arrives && o.inM - o.nowMin < 60) return 'soon';
    return 'due';
  }
  // The note under the button. writes: the server's lock_writes (undefined = not read). Never says a code starts now (D-494 is not built).
  function S7_roomNote(o) {
    if (o.writes !== true || !o.arrives) return 'Admin sees it on Today.';
    if (o.out && o.nowMin < o.outM) return o.first + '\u2019s door code waits for the check-out time, ' + o.outW + '.';
    if (o.nowMin >= o.inM) return 'Admin sees it on Today.';
    return o.first + '\u2019s door code starts in about 5 minutes. If you do not mark it, the code starts at ' + o.inW + '.';
  }
  // 3.11.21: the list as text for Messenger. items: [{name, qty}]
  function S7_copyText(first, when, items, note) {
    var out = ['For ' + first + ', arrives ' + when + ':'];
    (items || []).forEach(function (x) { if (x && x.name) out.push('- ' + x.name + (Number(x.qty) > 1 ? ' x' + Number(x.qty) : '')); });
    var n = String(note || '').trim(); if (n) out.push(n);
    return out.join('\n');
  }
  // 3.11.21: an action that waits ms before it runs, so Undo can stop it. flush() runs it at once.
  function undoable(fn, ms, setT, clearT) {
    var done = false, t = setT(run, ms);
    function run() { if (done) return; done = true; fn(); }
    return { undo: function () { if (done) return false; done = true; clearT(t); return true; }, flush: function () { if (done) return; clearT(t); run(); } };
  }
  // 3.11.21: the one "Remove ID photo" that waits for Undo. who: {gid, cid, uid, own, name, path}. Any other change of that photo cancels it before it sends.
  var held = null;
  function heldSame(w, b) {
    var cid = b.companion_id || b.cid || (b.target && b.target.companion_id), low = function (s) { return String(s || '').trim().toLowerCase(); };
    if (b.path) return b.path === w.path;
    if (cid) return cid === w.cid;
    var bare = function (u) { return String(u || '').replace(/^(direct:|cascade-direct-)/, ''); }; // one direct stay has two uid spellings
    if (b.target === 'own') return !!w.own && (b.uid ? bare(b.uid) === bare(w.uid) : b.guest_id === w.gid);
    return !!(b.target && b.target.name) && b.guest_id === w.gid && low(b.target.name) === low(w.name);
  }
  function holdRemove(who, send, ms, setT, clearT, cancelled) {
    if (held) { if (heldSame(held.who, who)) held.h.undo(); else held.h.flush(); }
    var me = { who: who, cancelled: cancelled };
    held = me; me.h = undoable(function () { if (held === me) held = null; send(); }, ms, setT, clearT);
  }
  function heldDrop() { var x = held; held = null; return !!x && x.h.undo(); }
  function heldFlush() { if (held) held.h.flush(); }
  function settlePhoto(body) { var x = held; if (!x || !heldSame(x.who, body)) return; if (heldDrop() && x.cancelled) x.cancelled(body); }
  // 3.11.21 Door code tab: stays in house or arriving in the next 30 days; a guest with no code first, then by arrival. rows: [{uid, checkin, checkout, needs}]
  function S7_doorRows(rows, today, nowMin) {
    var last = new Date(Date.parse(today + 'T00:00:00Z') + 30 * 86400000).toISOString().slice(0, 10);
    var list = (rows || []).filter(function (r) { return r.uid && r.checkout >= today && r.checkin <= last && !r.out && !(r.checkout === today && nowMin >= r.outM); })
      .sort(function (a, b) { return (b.needs ? 1 : 0) - (a.needs ? 1 : 0) || (a.checkin < b.checkin ? -1 : a.checkin > b.checkin ? 1 : 0); });
    return { list: list, needs: list.filter(function (r) { return r.needs; }).length };
  }
  function S7_payMonth(cands, mine, today) {
    var mon = String(today || '').slice(0, 7), n = function (v) { v = Number(v); return isFinite(v) ? v : 0; }, r2 = function (v) { return Math.round(v * 100) / 100; };
    var ask = 0, paid = 0, wait = 0, earned = 0, known = !!cands && Array.isArray(mine), inMon = function (d) { return String(d || '').slice(0, 7) === mon; }, at = function (ts) { return manilaDayOf(ts) || String(ts || ''); };
    ((cands && cands.sessions) || []).forEach(function (s) { if (!s) return; var v = n(s.base) + (s.transport != null ? n(s.transport) : 0); ask += v; if (inMon(s.date)) earned += v; });
    ((cands && cands.claims) || []).forEach(function (c) { if (!c) return; ask += n(c.amount); if (inMon(c.date)) earned += n(c.amount); });
    (Array.isArray(mine) ? mine : []).forEach(function (q) {
      if (!q) return;
      if (q.status === 'rejected' || q.status === 'cancelled') return;
      if (q.months && typeof q.months === 'object') earned += n(q.months[mon]); else known = false;
      if (q.status !== 'paid') wait += n(q.total); else if (inMon(at(q.paid_at || q.created_at))) paid += n(q.total);
    });
    return { paid: r2(paid), waiting: r2(wait), toAsk: r2(ask), earned: r2(earned), known: known };
  }
  // "1 hour to clean", "1 h 30 min to clean": from departure to arrival on the day.
  function S7_window(outMin, inMin) {
    var m = +inMin - +outMin; if (!isFinite(m) || m <= 0) return '';
    var h = Math.floor(m / 60), r = m % 60;
    return (h && !r ? plural(h, 'hour') : h ? h + ' h ' + r + ' min' : r + ' min') + ' to clean';
  }
  // ---- 3.8.0 (admin round 4, owner approved "build, keep KPIs tab"): the simpler owner, admin and finance Today. Pure helpers, prefix US_ (the Unit status card),
  // NY_ (Needs you), AD_ (the rest of the admin Today). Nothing here keeps a phone, an e-mail or an ID; guest first names come from the stay itself.
  // A stay mark {at, by}: by is a user id (never shown); anything malformed is no mark.
  function US_mark(x) { return x && typeof x === 'object' && !Array.isArray(x) && x.at && !isNaN(new Date(x.at).getTime()) ? { at: String(x.at), by: x.by ? String(x.by) : '' } : null; }
  // 'in 1 h 35 min', 'in 20 min', 'in 2 h', 'now'
  function US_left(mins) { mins = Math.round(+mins); if (!(mins > 0)) return 'now'; var h = Math.floor(mins / 60), m = mins % 60; return 'in ' + (h ? h + ' h' + (m ? ' ' + m + ' min' : '') : m + ' min'); }
  function US_first(g) { return String((g && g.guest_name) || 'Guest').trim().split(/\s+/)[0] || 'Guest'; }
  function US_hm(m) { return fmtTime(pad(Math.floor(m / 60)) + ':' + pad(m % 60)); }
  // The Unit status card: Guest in > Check-out > Cleaning > Ready. o: {today, cg, ng, nowMin, outMin, inMin (house times), checked: {in, out} marks of the stay in the house
  // (staff_stay_marks_v1, s140) or null on an older server, can: this person may set a step, came: the sensors saw the check-in of today (the clock alone never says Guest in), progress (H_progress), room (room ready today), roomAt}. A missing mark falls back to the clock
  // (A_turnoverClock's rule: past the check-out time counts as out). Returns {kind: turnover | stay | vacant, chip, tone, line, stops, cur, pct, target, hand}.
  // stops[i] = {key: in | out | clean | ready, label, sub, state: done | cur | todo, hand: set by hand, settable: in | out | ready}.
  function US_state(o) {
    o = o || {}; var today = o.today, cg = o.cg, ng = o.ng, now = +o.nowMin || 0, ck = o.checked || {}, cin = US_mark(ck.in), cout = US_mark(ck.out), pr = o.progress && o.progress.active;
    var outM = V7_min(cg && cg.checkout_time); if (outM === null) outM = +o.outMin; var inM = V7_min(ng && ng.checkin_time); if (inM === null) inM = +o.inMin;
    var arrives = !!(ng && ng.checkin_date === today), room = !!o.room || !!(pr && pr.of > 0 && pr.step >= pr.of), started = !!(pr && pr.step > 0);
    var readyFor = arrives ? 'for ' + US_first(ng) + ', ' + US_hm(inM) : '', sh = !!o.short; // 3.9.3 set A (board R6WUnit): o.short = one short word under each step, so no line wraps
    var dd = function (d) { return sh ? dayShort(d).split(' ').slice(0, 2).join(' ') : dayShort(d); };
    // 3.11.20 (owner, 27 Dec): the day a guest arrives starts with Ready, so an owner or admin can mark it here when nobody did after the cleaning. o.came === 0: no check-in seen yet, which does not say that the room is ready. o.unitReady: the rules say ready, also from a mark or a report of an earlier day.
    var ready = room || !!o.unitReady, arrival = function (g, sub, open, set) {
      return [{ key: 'ready', label: 'Ready', sub: ready ? (o.roomAt ? H_clock12(o.roomAt) : 'done') : o.can ? 'tap when ready' : 'not yet', state: ready ? 'done' : 'cur', hand: false, settable: 'ready' },
        { key: 'in', label: 'Check-in', sub: sub, state: open || ready ? 'cur' : 'todo', hand: false, settable: set },
        { key: 'out', label: 'Check-out', sub: dd(g.checkout_date), state: 'todo', hand: false, settable: '' }, { key: 'clean', label: 'Cleaning', sub: sh ? 'next' : 'after check-out', state: 'todo', hand: false, settable: '' }];
    };
    if (cg && cg.checkout_date === today) {
      var outDone = !!cout || now >= outM, s = [];
      s.push({ key: 'in', label: 'Guest in', sub: sh ? US_first(cg) : US_first(cg) + ' · since ' + dayLabel(cg.checkin_date), state: 'done', hand: !!cin, settable: '' });
      s.push({ key: 'out', label: outDone ? 'Checked out' : 'Check-out', sub: cout ? H_clock12(cout.at) + ' · set by hand' : outDone ? 'due ' + US_hm(outM) : US_left(outM - now), state: outDone ? 'done' : 'cur', hand: !!cout, settable: 'out' });
      s.push({ key: 'clean', label: 'Cleaning', sub: room ? 'done' : started ? (sh ? pr.step + ' of ' + pr.of : 'step ' + pr.step + ' of ' + pr.of) : outDone ? (sh ? 'now' : 'not started') : (sh ? 'next' : 'after check-out'), state: room ? 'done' : outDone ? 'cur' : 'todo', hand: false, settable: '' });
      s.push({ key: 'ready', label: 'Ready', sub: sh ? (room ? (o.roomAt ? H_clock12(o.roomAt) : 'done') : arrives ? US_hm(inM) : '') : room ? (o.roomAt ? H_clock12(o.roomAt) : 'done') + (readyFor ? ' · ' + readyFor : '') : readyFor, state: room ? 'done' : 'todo', hand: false, settable: 'ready' });
      var cur = -1; s.forEach(function (x, i) { if (cur < 0 && x.state !== 'done') cur = i; });
      if (cur >= 0 && s[cur].state === 'todo') s[cur].state = 'cur';
      var chip = !outDone ? 'Check-out due ' + US_hm(outM) : !room ? (started ? 'Cleaning in progress' : 'Cleaning next') : 'Ready';
      return { kind: 'turnover', chip: chip, tone: room ? 'ok' : 'warn', line: '', stops: s, cur: cur, pct: cur < 0 ? 100 : Math.round(cur / 3 * 100), target: outDone ? null : outM, hand: !!cout };
    }
    if (cg && cg.checkout_date > today) {
      var nn = cg.nights != null ? +cg.nights : daysBetween(cg.checkin_date, cg.checkout_date), k = Math.max(1, Math.min(daysBetween(cg.checkin_date, today) + 1, nn));
      var inToday = cg.checkin_date === today, cinM = V7_min(cg.checkin_time); if (cinM === null) cinM = +o.inMin;
      var inDone = !inToday || !!cin || !!o.came, due = !inDone && now >= cinM, ask = due && (o.came == null || !ready), // 3.11.20: nothing recorded the check-in (the room was not marked ready): the card says so and asks for the tap
         outT = US_hm(V7_min(cg.checkout_time) === null ? +o.outMin : V7_min(cg.checkout_time));
      var st = [{ key: 'in', label: 'Guest in', sub: US_first(cg) + (sh ? '' : cin ? ' · set by hand' : ' · night ' + k + ' of ' + nn), state: 'done', hand: !!cin, settable: inToday ? 'in' : '' },
        { key: 'out', label: 'Check-out', sub: dd(cg.checkout_date), state: 'cur', hand: false, settable: '' },
        { key: 'clean', label: 'Cleaning', sub: sh ? 'next' : 'after check-out', state: 'todo', hand: false, settable: '' }, { key: 'ready', label: 'Ready', sub: '', state: 'todo', hand: false, settable: '' }];
      if (!inDone) st = arrival(cg, ask ? (o.can ? 'tap when in' : 'not set') : due ? 'due ' + US_hm(cinM) : ready ? US_left(cinM - now) : US_hm(cinM), due, 'in');
      return { kind: 'stay', chip: inDone ? 'Guest in · ' + US_first(cg) : ask ? 'Check-in not set' : due ? 'Today\u2019s guest' : 'Arrives ' + US_hm(cinM), tone: inDone ? 'in' : 'info', line: 'Night ' + k + ' of ' + nn + ' · check-out ' + dayShort(cg.checkout_date) + ', ' + outT, stops: st, cur: inDone || ready ? 1 : 0, pct: inDone || ready ? 33 : 0, target: inDone || due ? null : cinM, hand: !!cin };
    }
    var next = ng && ng.checkin_date >= today ? 'Next: ' + US_first(ng) + ', ' + (arrives ? 'today' : dayShort(ng.checkin_date)) + ' ' + US_hm(inM) : 'No arrival booked';
    return { kind: 'vacant', chip: ready ? 'Vacant · ready' : 'Vacant', tone: ready ? 'ok' : 'info', line: next, stops: arrives ? arrival(ng, now >= inM ? 'due ' + US_hm(inM) : US_hm(inM), now >= inM, '') : [], cur: !arrives ? -1 : ready ? 1 : 0, pct: arrives && ready ? 33 : 0, target: arrives && now < inM ? inM : null, hand: false };
  }
  // Needs you: one row per kind of thing waiting. o: {pay: requests waiting, bookings: n to confirm, inbox: open chats, ireq: open item requests, air: direct stays not blocked
  // on Airbnb, board: Needs action rows, sys: system checks that need a look}. The count is the number of rows; preview is one line of short words.
  function NY_items(o) {
    o = o || {}; var n = function (v) { v = Math.floor(+v); return v > 0 ? v : 0; }, items = [];
    if (n(o.pay)) items.push({ key: 'pay', words: n(o.pay) === 1 ? 'Pay request' : n(o.pay) + ' pay requests' });
    if (n(o.bookings)) items.push({ key: 'bookings', words: plural(n(o.bookings), 'booking') });
    if (n(o.air)) items.push({ key: 'air', words: 'Airbnb block' });
    if (n(o.inbox)) items.push({ key: 'inbox', words: plural(n(o.inbox), 'chat') });
    if (n(o.ireq)) items.push({ key: 'ireq', words: plural(n(o.ireq), 'item request') });
    if (n(o.board)) items.push({ key: 'board', words: plural(n(o.board), 'thing') + ' to check' });
    if (n(o.sys)) items.push({ key: 'sys', words: plural(n(o.sys), 'system check') });
    if (n(o.heads)) items.push({ key: 'heads', words: plural(n(o.heads), 'notice') }); // heads-up notices (a brownout, a water advisory): the board shows them, Add a notice sits with them
    return { items: items, count: items.length, preview: items.map(function (x) { return x.words; }).join(' · ') };
  }
  // 3.9.0 (round 5, board R5Today): one count rule for the pill, the Needs you number and its line. o: counts per kind (report, inbox, bookings, air, ireq, tasks, clash, checks,
  // stock, review, gname, warn, sys, heads). The count is their sum; the line names the kinds in plain words: "Report, messages and 2 notices". Pay requests are not here: they have their own card.
  var NY_WORDS = [['pay', 'pay request', 'pay requests'], ['report', 'report', 'reports'], ['miss', 'a cleaning report not in', 'cleaning reports not in'], ['door', 'a door code', 'door codes'], ['inbox', 'messages', 'messages'], ['bookings', 'a booking', 'bookings'], ['disc', 'a discount', 'discounts'], ['prev', 'pricing review', 'pricing review'], ['air', 'Airbnb block', 'Airbnb blocks'], ['tasks', 'a task', 'tasks'], ['clash', 'a clash day', 'clash days'],
    ['ireq', 'an item request', 'item requests'], ['review', 'money to review', 'money to review'], ['gname', 'guide names', 'guide names'], ['warn', 'a warning', 'warnings'], ['checks', 'a system check', 'system checks'], ['sys', 'a system check', 'system checks'], ['stock', 'low stock', 'low stock'], ['heads', '1 notice', 'notices'], ['names', 'a name', 'names']]; // 3.9.0: an account with no display name (staff_names_v2 needs_name). 3.9.3 (board R6Today): pay requests count inside Needs you; "2 names"
  function PRV_sub(r) { // the monthly pricing review in one line: "2 new figures, 1 missing bill"; '' when nothing waits
    if (!r || r.state !== 'todo') return ''; var f = (r.figures || []).length, m = r.missing || [], has = function (k) { return m.some(function (x) { return x.k === k; }); }, b = m.filter(function (x) { return x.k !== 'prices' && x.k !== 'site'; }).reduce(function (q, x) { return q + (Number(x.n) || 1); }, 0);
    return [f ? plural(f, 'new figure') : '', b ? plural(b, 'missing bill') : '', has('prices') ? 'supplies without a price' : '', has('site') ? 'an old Airbnb price' : ''].filter(Boolean).join(', ');
  }
  function NY_line(o) {
    o = o || {}; var n = function (v) { v = Math.floor(+v); return v > 0 ? v : 0; }, parts = [], count = 0;
    NY_WORDS.forEach(function (w) { var c = n(o[w[0]]); if (!c) return; count += c; parts.push(c === 1 ? w[1] : (/^(heads|report|miss|pay|names|door)$/.test(w[0]) ? c + ' ' : '') + w[2]); });
    var line = parts.length < 2 ? parts.join('') : parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1];
    return { count: count, line: line ? line.charAt(0).toUpperCase() + line.slice(1) : '' };
  }
  // The board rows (CS.A_board) as NY_line kinds, by their group, each with its weight.
  var NY_GROUP = { risk: 'tasks', overdue: 'tasks', due: 'tasks', clash: 'clash', air: 'air', miss: 'miss', inbox: 'inbox', gname: 'gname', confirm: 'bookings', review: 'review', warn: 'warn', find: 'checks', stock: 'stock', ireq: 'ireq', notice: 'heads' }; // a notice row is a notice, never a warning
  function NY_fromBoard(rows) { var o = {}; (Array.isArray(rows) ? rows : []).forEach(function (r) { if (!r || r.more || r.group === 'pay') return; var k = NY_GROUP[r.group] || 'warn'; o[k] = (o[k] || 0) + (r.weight || 1); }); return o; }

  // ---- 3.9.3 round 6 (boards R6TodayClosed, R6Today, R6Pay, R6PayItem, R6PayPaid). Pure helpers, prefix R6_. Every name comes from the data.
  // Who may save a name for an account with none (staff-users, update with the name only): an owner any account; an admin their own account and any account that is not an owner or an admin.
  function R6_mayName(me, myRole, x) {
    if (!x || !x.user_id) return false; if (myRole === 'owner') return true;
    if (myRole === 'admin') return x.user_id === me || !/^(owner|admin)$/.test(String(x.role || ''));
    return false;
  }
  // the grey line under the name field: the kind of account, and the sign-in login when the names read gives one
  function R6_needGrey(x) { var w = RC_roleWord(normRole(String((x && x.role) || ''))), l = x && (x.login || x.handle || x.sign_in_name); return l ? w + ' \u00b7 ' + String(l) : w + ' account'; }
  // "2 cleans, 1 expense", "1 supplies run", "3 cleans": what a request (lines) or the work not asked for yet (sessions, claims) pays
  function R6_what(o) {
    var c = 0, e = 0, s = 0;
    (Array.isArray(o && o.lines) ? o.lines : []).forEach(function (l) { var k = l && l.kind; if (k === 'claim') e++; else if (k === 'supplies' || k === 'laundry') s++; else if (k === 'clean' || k === 'advance') c++; });
    (Array.isArray(o && o.sessions) ? o.sessions : []).forEach(function (x) { if (x && isSupplies(x.type)) s++; else c++; });
    e += Array.isArray(o && o.claims) ? o.claims.length : 0;
    var parts = []; if (c) parts.push(plural(c, 'clean')); if (s) parts.push(plural(s, 'supplies run')); if (e) parts.push(plural(e, 'expense'));
    return parts.join(', ');
  }
  function R6_manilaDay(iso) { var t = new Date(iso); if (!iso || isNaN(t.getTime())) return ''; return new Date(t.getTime() + 8 * 3600000).toISOString().slice(0, 10); }
  // the ledger rows a paid request wrote (source cleaner_fee, notes "... Pay request <ref>.") are that request, so they leave the expense list: nothing counts twice
  function R6_feeRef(r) { var m = r && r.source === 'cleaner_fee' && /Pay request ([A-Z0-9-]+)\./.exec(String(r.notes || '')); return m ? m[1] : null; }
  // The Pay and expenses screen as groups. list: staff_pay_admin_list_v1; hist: staff_pay_history_v1 for the month (null on an older server); paidExp and reviewExp:
  // expenses_screen_v1 rows for the month and for To review; month 'YYYY-MM'. Rows: {kind req|unreq|exp, id, who, what, amount, day, href key}.
  function R6_groups(list, hist, paidExp, reviewExp, month) {
    var L = list && list.ok !== false ? list : {}, H = hist && hist.ok !== false ? hist : null, reqs = Array.isArray(L.requests) ? L.requests : [];
    var open = H && Array.isArray(H.open) ? H.open : reqs.filter(function (r) { return r && (r.status === 'requested' || r.status === 'paying'); });
    var paidReq = (H && Array.isArray(H.requests) ? H.requests : reqs.filter(function (r) { return r && r.status === 'paid'; })).filter(function (r) { return r && r.status === 'paid' && R6_manilaDay(r.paid_at).slice(0, 7) === month; });
    var refs = {}; paidReq.forEach(function (r) { if (r.ref) refs[r.ref] = 1; });
    var req = function (r, paid) { return { kind: 'req', id: r.id, who: String(r.payee_name || '').trim() || 'Staff', what: R6_what(r), amount: Number(r.total) || 0, day: R6_manilaDay(paid ? r.paid_at : r.created_at), at: paid ? r.paid_at : r.created_at, paid: !!paid, lines: R6B_payFor(r) }; }; // 3.10.0 (board R6MPayFor): a request says what it pays, waiting or paid (run 2: a paid one had no stay dates)
    var exp = function (r) { return { kind: 'exp', id: r.id, who: String(r.title || r.payee || r.label || 'Expense'), by: r.by || '', method: r.method || '', amount: Number(r.amount) || 0, day: String(r.date || '').slice(0, 10), at: r.created_at || r.date, review: r.status === 'pending_review' }; };
    var byNew = function (a, b) { return String(b.day).localeCompare(String(a.day)) || String(b.at || '').localeCompare(String(a.at || '')); };
    var waiting = open.map(function (r) { return req(r, false); }).sort(byNew);
    var review = (Array.isArray(reviewExp) ? reviewExp : []).filter(function (r) { return r && r.status === 'pending_review' && !r.hidden; }).map(exp).sort(byNew);
    // set A pay rule (PR 126): a clean whose report has no fee (fee_amount 0, a second check-out report for the same stay) is not unpaid work
    var noFee = function (x) { return !!x && Object.prototype.hasOwnProperty.call(x, 'fee_amount') && x.fee_amount !== null && Number(x.fee_amount) === 0; };
    var notAsked = (Array.isArray(L.unrequested) ? L.unrequested : []).map(function (u) {
      if (!u || !(u.sessions || []).some(noFee)) return u;
      var gone = u.sessions.filter(noFee), cut = gone.reduce(function (t, x) { return t + (Number(x.base) || 0); }, 0); // the server's total holds the base alone
      return Object.assign({}, u, { sessions: u.sessions.filter(function (x) { return !noFee(x); }), total: Math.max(0, (Number(u.total) || 0) - cut) });
    }).filter(function (u) { return u && ((u.sessions || []).length + (u.claims || []).length) > 0; }).map(function (u) {
      var d = (u.sessions || []).concat(u.claims || []).map(function (x) { return String(x.date || ''); }).sort().pop() || '';
      return { kind: 'unreq', id: u.payee_user_id, who: String(u.payee_name || '').trim() || 'Staff', what: R6_what(u), amount: AD_unreqTotal(u), day: d.slice(0, 10), at: d };
    }).sort(byNew);
    var paid = paidReq.map(function (r) { return req(r, true); }).concat((Array.isArray(paidExp) ? paidExp : []).filter(function (r) {
      if (!r || r.status !== 'confirmed' || r.hidden || String(r.date || '').slice(0, 7) !== month) return false;
      var f = R6_feeRef(r); return !(f && (H || refs[f])); // with the history read every such row is a paid request already; without it, only the requests shown
    }).map(exp)).sort(byNew);
    var sum = function (a) { return a.reduce(function (t, x) { return t + x.amount; }, 0); };
    return { waiting: waiting, review: review, notAsked: notAsked, paid: paid, waitingTotal: sum(waiting), paidTotal: sum(paid), history: !!H };
  }
  // ---- 3.9.3 set A (boards R6Reports, R6Report, R6ReportIncomplete, R6ReportOld, R6ReportSupplies): the report photos by group. Pure. Prefix R6R_.
  // photo_groups [{key, name, expected, photos: [{path, label}], missing: [label]}] in the server's order; without it (an older server or report) the flat photos are one
  // "Photos" group. The meters group (key meters, or a name with "meter") is drawn on its own, full width, above its readings. An incomplete report puts every missing
  // tile first, in one Missing group; a complete one keeps a missing tile in its own group. n numbers the photos 1..total in the order they are drawn.
  function R6R_isMeter(g) { return !!g && (String(g.key || '').toLowerCase() === 'meters' || /meter/i.test(String(g.name || ''))); }
  function R6R_view(r) {
    r = r || {}; var raw = Array.isArray(r.photo_groups) && r.photo_groups.length ? r.photo_groups : null, inc = Array.isArray(r.incomplete) ? r.incomplete.filter(function (x) { return typeof x === 'string' && x.trim(); }).map(function (x) { return x.trim(); }) : [];
    var path = function (p) { return typeof p === 'string' ? p : p && typeof p.path === 'string' ? p.path : ''; };
    var gs = raw ? raw.filter(function (g) { return g && typeof g === 'object'; }).map(function (g) {
      return { key: String(g.key || ''), name: String(g.name || 'Photos').trim() || 'Photos', meters: R6R_isMeter(g), photos: (Array.isArray(g.photos) ? g.photos : []).map(function (p) { return { path: path(p), label: p && typeof p === 'object' ? String(p.label || '') : '' }; }).filter(function (p) { return p.path; }),
        missing: (Array.isArray(g.missing) ? g.missing : []).map(function (m) { return String(m == null ? '' : m).trim(); }).filter(Boolean) };
    }) : [{ key: 'photos', name: 'Photos', meters: false, photos: (Array.isArray(r.photos) ? r.photos : []).map(function (p) { return { path: path(p), label: '' }; }).filter(function (p) { return p.path; }), missing: [] }];
    var top = inc.length ? gs.reduce(function (a, g) { return a.concat(g.missing); }, []) : [];
    var list = [], body = gs.filter(function (g) { return !g.meters; }), met = gs.filter(function (g) { return g.meters; });
    var draw = function (g) { return { name: g.name, meters: g.meters, count: g.photos.length + (top.length ? 0 : g.missing.length), tiles: g.photos.map(function (p) { list.push({ path: p.path, group: g.name, label: p.label }); return { kind: 'photo', path: p.path, label: p.label, n: list.length }; }).concat(top.length ? [] : g.missing.map(function (m) { return { kind: 'miss', label: m }; })) }; };
    var groups = body.map(draw).filter(function (g) { return g.tiles.length; }), meters = met.map(draw).filter(function (g) { return g.tiles.length; });
    var sent = list.length, exp = Number(r.photos_expected), got = r.photos_sent != null && isFinite(+r.photos_sent) ? +r.photos_sent : sent;
    var head = isFinite(exp) && exp > 0 && got < exp ? got + ' of ' + exp + ' photos' : plural(sent + (top.length ? 0 : gs.reduce(function (a, g) { return a + (g.meters ? 0 : g.missing.length); }, 0)), 'photo');
    return { groups: groups, meters: meters, missingTop: top, list: list, total: list.length, head: head, incomplete: inc, inDrive: r.in_drive === true, driveUrl: typeof r.drive_url === 'string' && /^https:\/\//.test(r.drive_url) ? r.drive_url : null, sent: got };
  }
  // The cleaner's notes: [{text, urgent}] urgent first (r6), a plain string (an older server, notes_text, or a supplies note) as one line each; [] when none.
  function R6R_notes(r) {
    var n = r && r.notes, out = [];
    if (Array.isArray(n)) n.forEach(function (x) { var t = x && typeof x === 'object' ? String(x.text || '').trim() : typeof x === 'string' ? x.trim() : ''; if (t) out.push({ text: t, urgent: !!(x && x.urgent === true) }); });
    else { var s = typeof n === 'string' ? n : r && typeof r.notes_text === 'string' ? r.notes_text : ''; s.split(/\r?\n/).forEach(function (l) { l = l.trim(); if (l) out.push({ text: l, urgent: false }); }); }
    return out.filter(function (x) { return x.urgent; }).concat(out.filter(function (x) { return !x.urgent; }));
  }
  // A supplies hand-off item's state (board R6ReportSupplies): short = Can't get, not packed = Not packed, else Set out.
  function R6R_item(x) { return x && x.short === true ? { word: 'Can\u2019t get', tone: 'warn' } : x && x.done === false ? { word: 'Not packed', tone: 'warn' } : { word: 'Set out', tone: 'ok' }; }
  // The Reports list row (board R6Reports): the photo count or "Photos are in Drive" after the sender, and the chips: problems, missing photos, else Incomplete.
  function R6R_rowSub(r) { var by = R5_repBy(r); if (r && r.in_drive === true) return by + ' \u00b7 Photos are in Drive'; var n = r && r.photo_count != null && isFinite(+r.photo_count) ? Math.max(0, Math.floor(+r.photo_count)) : null; return n === null ? by : by + ' \u00b7 ' + plural(n, 'photo'); }
  function R6R_chips(r, supplies) {
    var out = [], n = Math.max(0, Math.floor(+(r && r.issues) || 0)), m = Math.max(0, Math.floor(+(r && r.missing_count) || 0));
    if (n) out.push(supplies ? plural(n, 'item') + ' short' : plural(n, 'problem'));
    if (m) out.push(plural(m, 'photo') + ' missing'); else if (r && r.incomplete === true) out.push('Incomplete');
    return out;
  }
  // One request's lines as rows: a clean (its transport as its own row when stored), a supplies run, an expense (its receipt), paid ahead.
  function R6_lines(r) {
    var out = [];
    (Array.isArray(r && r.lines) ? r.lines : []).forEach(function (l) {
      if (!l) return; var amt = Number(l.amount) || 0, tr = Number(l.transport) || 0, d = String(l.date || l.checkout_date || '').slice(0, 10), g = N_first(l.guest);
      var day = d ? dayLabel(d) : '';
      if (l.kind === 'claim') out.push({ title: 'Expense: ' + String(l.description || 'expense'), sub: day + (l.receipt_path ? ' \u00b7 receipt' : ''), amount: amt, receipt: l.receipt_path || null });
      else if (l.kind === 'supplies' || l.kind === 'laundry') out.push({ title: 'Supplies run', sub: [day, g ? 'for ' + g : ''].filter(Boolean).join(' \u00b7 '), amount: amt });
      else {
        var t = l.kind === 'advance' ? 'Turnover, paid ahead' : l.type === 'deep_clean' ? 'Deep clean' : l.type === 'mid_stay' ? 'Mid-stay clean' : 'Turnover';
        out.push({ title: t, sub: [day, g ? 'before ' + g : ''].filter(Boolean).join(' \u00b7 '), amount: tr > 0 && tr < amt ? amt - tr : amt });
        if (tr > 0 && tr < amt) out.push({ title: 'Transport', sub: day, amount: tr });
      }
    });
    return out;
  }
  // ---- 3.10.0 round 6 set B (boards R6MTodayAdmin, R6MPayFor). Pure helpers, prefix R6B_.
  // "28 to 30 Dec", "31 Dec to 3 Jan": a stay's dates, short
  function R6B_range(a, b) {
    if (!/^\d{4}-\d{2}-\d{2}/.test(String(a || ''))) return ''; var x = dayLabel(String(a).slice(0, 10));
    if (!/^\d{4}-\d{2}-\d{2}/.test(String(b || ''))) return x; var y = dayLabel(String(b).slice(0, 10));
    return String(a).slice(0, 7) === String(b).slice(0, 7) ? x.split(' ')[0] + ' to ' + y : x + ' to ' + y;
  }
  function R6B_cents(v) { var t = String(v == null ? '' : v).replace(/,/g, '').trim(); if (!/^-?\d+(\.\d{1,2})?$/.test(t)) return null; return Math.round(Number(t) * 100); }
  function R6B_peso(c) { return '\u20b1' + (c / 100).toLocaleString('en-PH', { maximumFractionDigits: 2 }); }
  // staff_inquiry_payments_v1 rows -> the Today rows of Needs you: who, dates, the amount and the receipt against it. btn: 'confirm' when the receipt matches, 'review' when it is short, '' otherwise.
  // Only what the row says is kept (no reference, no receipt path). A row with no id is left out.
  function R6B_bookRows(data) {
    return (Array.isArray(data) ? data : []).map(function (o) {
      o = o || {}; var id = typeof o.id === 'string' || typeof o.id === 'number' ? String(o.id) : ''; if (!id || !/^[\w-]{1,80}$/.test(id)) return null;
      var e = R6B_cents(o.expected_amount), sent = o.receipt_sent === true || (o.receipt_sent == null && !!o.comparison_id), r = sent ? R6B_cents(o.candidate_amount) : null, word = '', btn = '';
      if (!sent) word = 'no receipt yet'; else if (r === null || r <= 0) word = 'receipt sent'; else if (e === null) word = 'receipt sent'; else if (r === e) { word = 'receipt matches'; btn = 'confirm'; } else if (r < e) { word = R6B_peso(e - r) + ' short'; btn = 'review'; } else word = R6B_peso(r - e) + ' over';
      return { id: id, name: String(o.guest_name || '').trim() || 'Guest', sub: [R6B_range(o.checkin_date, o.checkout_date), e !== null ? R6B_peso(e) : '', word].filter(Boolean).join(' \u00b7 '), btn: btn };
    }).filter(Boolean);
  }
  // A pay request's lines, one each with its amount (board R6MPayFor): "Cleaning fee · stay 12 to 15 Oct · ₱500", "Transport · 12 Oct · ₱75", "Mid-stay clean · 14 Oct · ₱500", "Dish soap · receipt · ₱75".
  function R6B_payFor(r) {
    var out = [], p = function (n) { return '\u20b1' + (Number(n) || 0).toLocaleString('en-PH', { maximumFractionDigits: 2 }); };
    (Array.isArray(r && r.lines) ? r.lines : []).forEach(function (l) {
      if (!l) return; var amt = Number(l.amount) || 0, tr = Number(l.transport) || 0, d = String(l.date || l.checkout_date || '').slice(0, 10), day = /^\d{4}-\d{2}-\d{2}$/.test(d) ? dayLabel(d) : '';
      var stay = l.checkin_date && l.checkout_date ? 'stay ' + R6B_range(l.checkin_date, l.checkout_date) : day ? 'check-out ' + day : ''; // no stay dates (an older server): the clean's day is the check-out
      if (l.kind === 'claim') out.push([String(l.description || 'Expense'), l.receipt_path ? 'receipt' : day, p(amt)].filter(Boolean).join(' \u00b7 '));
      else if (l.kind === 'supplies' || l.kind === 'laundry') out.push(['Supplies run', day, p(amt)].filter(Boolean).join(' \u00b7 '));
      else {
        var t = l.type === 'deep_clean' ? 'Deep clean' : l.type === 'mid_stay' ? 'Mid-stay clean' : l.kind === 'advance' ? 'Cleaning fee, paid ahead' : 'Cleaning fee', fee = tr > 0 && tr < amt ? amt - tr : amt;
        out.push([t, l.type === 'mid_stay' || l.type === 'deep_clean' ? day : stay, p(fee)].filter(Boolean).join(' \u00b7 '));
        if (tr > 0 && tr < amt) out.push(['Transport', day, p(tr)].filter(Boolean).join(' \u00b7 '));
      }
    });
    return out;
  }
  // ---- 3.9.0 round 5 (boards R5Today, R5Staff, R5Laundry, R5Calendar, R5Stay, R5Reports, R5Report). Pure helpers, prefix R5_. Every name comes from the data.
  // ---- 3.11.0 less clutter (boards FilterA, FilterOn). One Filter sheet for every screen: groups of ticks, Clear, Close and Show.
  // o: { id, title, groups: [{ t, opts: [{ k, t, n }] }], on: { key: true }, show, attr, pre, icon(name, size) }. attr + pre make the action names: tick, clear, close, show.
  function LC_filterHtml(o) {
    var at = o.attr || 'data-act', pre = o.pre || 'lf-', on = o.on || {}, ic = o.icon || function () { return ''; };
    var act = function (a) { return ' ' + at + '="' + pre + a + '"'; };
    return '<div class="F_sheethead LC_fh"><h2 class="hd" id="' + esc(o.id || 'LC_ft') + '" tabindex="-1">' + esc(o.title || 'Filter') + '</h2><button class="LC_link" type="button"' + act('clear') + '>Clear</button>' +
      '<button class="btn btn-secondary btn-sm F_close" type="button"' + act('close') + '>' + ic('close', 's16') + 'Close</button></div>' +
      o.groups.filter(function (g) { return g.opts.length; }).map(function (g) {
        return '<div role="group" aria-label="' + esc(g.t) + '"><p class="LC_lbl">' + esc(g.t) + '</p><div class="card list LC_opts">' + g.opts.map(function (x) {
          return '<button class="LC_opt" type="button" role="checkbox" aria-checked="' + !!on[x.k] + '"' + act('tick') + ' data-k="' + esc(x.k) + '"><span class="LC_ck" aria-hidden="true">' + (on[x.k] ? ic('check', 's16') : '') + '</span><span class="LC_ot">' + esc(x.t) + '</span>' + (x.n == null ? '' : '<span class="LC_n num">' + x.n + '</span>') + '</button>';
        }).join('') + '</div></div>';
      }).join('') + '<div class="LC_fbar"><button class="btn btn-primary btn-block" type="button"' + act('show') + '>' + esc(o.show || 'Show') + '</button></div>';
  }
  function LC_onCount(on) { return Object.keys(on || {}).filter(function (k) { return on[k]; }).length; }
  function R5_first(s) { return N_first(s) || ''; } // 3.9.0 (supplies rename): a title stays with its name ("Mama Ana", never "Mama" alone), as N_first
  function R5_and(a) { a = a.filter(Boolean); return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
  function R5_same(a, b) { return !!a && !!b && String(a).trim().toLowerCase() === String(b).trim().toLowerCase(); }
  // 3.9.4: staff_stay_id_photos_v1 {ok, photos:[{companion_id, name, path, box}]} -> [{id, name, path, box}], one per file; [] for any other answer. 3.11.0: box is where the face is on that photo (null: not found)
  function R5_idPhotos(d) {
    if (!d || d.ok !== true || !Array.isArray(d.photos)) return []; var seen = {};
    return d.photos.filter(function (x) { var ok = !!x && typeof x.path === 'string' && !!x.path && typeof x.name === 'string' && !!x.name.trim() && !seen[x.path]; if (ok) seen[x.path] = 1; return ok; }).map(function (x) { var b = x.box; return { id: x.companion_id || null, name: x.name.trim(), path: x.path, box: b && typeof b === 'object' && b.src !== 'none' && b.w > 0 && b.h > 0 ? b : null }; });
  }
  // The same person under two spellings: "Mark" or "Cruz, Mark" on the booking, "Mark Anthony Cruz" on the ID. One name is the start of the other, word by word, also with a comma turned round, or first and last agree.
  function R5_alike(a, b) {
    var k = function (s) { var p = String(s || '').split(','); return nameKey(p.length === 2 ? p[1] + ' ' + p[0] : p.join(' ')).split(' ').filter(Boolean); }, x = k(a), y = k(b), t; if (!x.length || !y.length) return false;
    if (x.length > y.length) { t = x; x = y; y = t; } return x.every(function (w, i) { return w === y[i]; }) || (x.length > 1 && x[0] === y[0] && x[x.length - 1] === y[y.length - 1]);
  }
  // staff_stay_people_v1 {ok, booker:{name, phone}, booker_staying, names_set, lead_set, people:[{companion_id, name, age_group, is_lead, phone, face_path, has_id}], off:[...]} -> the view every card draws.
  // null for any other answer. The lead comes first. booker marks the person who booked, in people or in off. 3.11.0: names_set false means nobody has said who is staying, so the person who booked counts as
  // staying; off is everyone switched off for this stay, the booker included. An older server sends neither: then nothing says "not staying" (bookerOff stays false).
  function R5_people(d) {
    if (!d || typeof d !== 'object' || d.ok === false || !Array.isArray(d.people)) return null;
    var bk = d.booker && typeof d.booker === 'object' ? { name: String(d.booker.name || '').trim(), phone: typeof d.booker.phone === 'string' && d.booker.phone.trim() ? d.booker.phone.trim() : null } : { name: '', phone: null };
    var one = function (x) {
      var age = x.age_group === 'adult' || x.age_group === 'child' ? x.age_group : null, nm = String(x.name).trim(), isB = R5_same(nm, bk.name);
      return { id: x.companion_id || null, name: nm, age: age, lead: x.is_lead === true, phone: typeof x.phone === 'string' && x.phone.trim() ? x.phone.trim() : isB ? bk.phone : null, face: typeof x.face_path === 'string' && x.face_path ? x.face_path : null, hasId: x.has_id === true, booker: isB };
    }, named = function (x) { return x && String(x.name || '').trim(); };
    var ppl = d.people.filter(named).map(one), off = (Array.isArray(d.off) ? d.off : []).filter(named).map(one), isB = function (x) { return x.booker; };
    var only = function (l) { return l.length === 1 ? l[0] : null; };
    ppl = ppl.filter(function (x) { return x.id || /\s/.test(x.name) || !only(ppl.filter(function (y) { return y !== x && y.id && R5_alike(x.name, y.name); })); }); // a typed "Rita" is the Rita Cruz on record, once
    var stays = !!bk.name && ppl.some(function (x) { return !x.id || x.booker; });
    if (typeof d.booker_staying === 'boolean') stays = d.booker_staying; // contract change 7: the server says it when it knows
    if (bk.name && !ppl.concat(off).some(isB)) { // the booking and the ID spell the booker differently: still one person, when exactly one fits
      var same = only(ppl.concat(off).filter(function (x) { return R5_alike(x.name, bk.name); }));
      if (same) { same.booker = true; same.phone = same.phone || bk.phone; stays = ppl.indexOf(same) >= 0; if (stays && d.lead_set === false) ppl.forEach(function (x) { x.lead = x === same; }); }
    }
    var me = { id: null, name: bk.name, age: null, lead: false, phone: bk.phone, face: null, hasId: false, booker: true };
    if (d.names_set === false && bk.name && !ppl.some(isB)) { // nobody has said: the booker is in, and leads unless a person chose someone
      if (d.lead_set !== true) { ppl.forEach(function (x) { x.lead = false; }); me.lead = true; }
      ppl.unshift(me); stays = true;
    } else if (!stays && bk.name && !ppl.some(isB) && !off.some(isB)) off.unshift(me);
    if (d.lead_set === false && ppl.some(function (x) { return x.lead && x.age === 'child'; })) { // a child never leads by itself while a grown-up stays
      var ad = ppl.filter(function (x) { return x.age !== 'child'; })[0]; if (ad) ppl.forEach(function (x) { x.lead = x === ad; });
    }
    if (ppl.length && !ppl.some(function (x) { return x.lead; })) (ppl.filter(function (x) { return x.age !== 'child'; })[0] || ppl[0]).lead = true;
    ppl.sort(function (a, b) { return (b.lead ? 1 : 0) - (a.lead ? 1 : 0); });
    // idKnown: the server sends people[].has_id (review round); an older server does not, and then nothing about IDs is shown (never "ID needed" on a guess)
    var idKnown = d.people.concat(Array.isArray(d.off) ? d.off : []).some(function (x) { return x && typeof x.has_id === 'boolean'; });
    return { booker: bk, people: ppl, lead: ppl[0] || null, others: ppl.slice(1), off: off, bookerStays: stays || !bk.name, bookerOff: !!bk.name && !stays && d.names_set === true, leadSet: typeof d.lead_set === 'boolean' ? d.lead_set : null, leadLocked: d.lead_locked === true || (typeof d.lead_locked !== 'boolean' && d.lead_set === true), idKnown: idKnown };
  }
  // 3.11.0 (boards on the Who is staying page): "2 companions: Leo and Mia", at most two names. The person who booked is never called a companion.
  function R5_compLine(v) {
    var c = v ? v.others.filter(function (x) { return !x.booker; }) : []; if (!c.length) return '';
    var n = c.slice(0, 2).map(function (x) { return R5_first(x.name); }); if (c.length > 2) n.push(c.length - 2 + ' more');
    return plural(c.length, 'companion') + ': ' + R5_and(n);
  }
  // Who booked, when that is not the person on top of the card: ['Booked by ', 'Mark Cruz', ', not staying']. null when the booker leads, or nobody is on the list.
  function R5_byLine(v) { return !v || !v.lead || v.lead.booker || !v.booker.name ? null : ['Booked by ', v.booker.name, v.bookerOff ? ', not staying' : v.people.some(function (x) { return x.booker; }) ? ', staying too' : '']; }
  // "3 people · Ana, Mia and Leo" (the Who is staying row on the admin Today).
  function R5_countLine(v) { if (!v || !v.people.length) return ''; return plural(v.people.length, 'person', 'people') + ' \u00b7 ' + R5_and(v.people.map(function (x) { return R5_first(x.name); })); }
  // "3 people · ID 0 of 2" (the Calendar row): IDs on file among the adults (a child needs none).
  function R5_idLine(v) {
    if (!v || !v.people.length) return ''; var ad = v.people.filter(function (x) { return x.age !== 'child'; });
    return plural(v.people.length, 'person', 'people') + (ad.length && v.idKnown ? ' \u00b7 ID ' + ad.filter(function (x) { return x.hasId; }).length + ' of ' + ad.length : '');
  }
  // A tel: link from a phone the server sent (digits and one leading +), null when there is none.
  function R5_tel(ph) { var d = String(ph || '').replace(/[^\d+]/g, '').replace(/(?!^)\+/g, ''); return d.replace(/\D/g, '').length >= 7 ? 'tel:' + d : null; }
  // cleaning_reports_v1 rows: "12 Oct · before Ana" / "<by> · sent 1:05 pm" / "12 Oct · <by> · 1 issue", and the rows grouped by month (newest first).
  function R5_repDay(r) { var at = r && r.submitted_at ? new Date(r.submitted_at) : null; return at && !isNaN(at.getTime()) ? at.toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }) : ''; }
  // "before <the arriving guest>": next_guest_first when the server sends the key (review round; null when no stay followed), else guest_first as in older answers
  function R5_repTitle(r) { var d = R5_repDay(r), who = r && ('next_stay_uid' in r || 'next_guest_first' in r) ? r.next_guest_first : r && r.guest_first; return [d ? dayLabel(d) : '', who ? 'before ' + R5_first(who) : ''].filter(Boolean).join(' \u00b7 ') || 'Report'; }
  // 3.9.0 (supplies server): by_name is the registered name or null, never a role word; null shows the team ("Supplies team" / "Cleaning team")
  function R5_byName(r) { return r && r.by_name ? R5_first(r.by_name) : r ? (isSupplies(r.kind) ? 'Supplies team' : 'Cleaning team') : ''; }
  function R5_repBy(r) { return [R5_byName(r), r && r.submitted_at ? 'sent ' + H_clock12(r.submitted_at) : ''].filter(Boolean).join(' \u00b7 '); }
  function R5_repSub(r) { var d = R5_repDay(r), n = Math.max(0, Math.floor(+(r && r.issues) || 0)); return [d ? dayLabel(d) : '', R5_byName(r), n ? plural(n, 'issue') : ''].filter(Boolean).join(' \u00b7 '); }
  function R5_repMonths(rows) {
    var out = [], at = {}; (Array.isArray(rows) ? rows : []).slice().sort(function (a, b) { return String(b.submitted_at || '').localeCompare(String(a.submitted_at || '')); }).forEach(function (r) {
      var d = R5_repDay(r), k = d.slice(0, 7) || '?'; if (!at[k]) { at[k] = { key: k, label: d ? MONTHS[+d.slice(5, 7) - 1] : 'Earlier', rows: [] }; out.push(at[k]); } at[k].rows.push(r);
    });
    return out;
  }
  // The reports Needs you lists: cleaning reports not reviewed yet, newest first.
  function R5_toReview(rows) { return (Array.isArray(rows) ? rows : []).filter(function (r) { return r && r.id && !r.reviewed_at && !isSupplies(r.kind); }).sort(function (a, b) { return String(b.submitted_at || '').localeCompare(String(a.submitted_at || '')); }); }
  // figures check: what one person can still ask for, transport included: the same pesos their own pay page asks for (D-350), since the server's total is the base and the expenses alone.
  function AD_unreqTotal(u) {
    var t = Number(u && u.total); if (!isFinite(t)) return 0;
    return ((u && u.sessions) || []).reduce(function (s, x) { var v = Number(x && x.transport); return s + (isFinite(v) && v > 0 ? v : 0); }, t);
  }
  // Owed to staff (staff_pay_admin_list_v1 unrequested: per person, cleans and expenses done but not asked for yet). null when the key is absent, the read failed or nothing is owed.
  function AD_owed(d) {
    if (!d || typeof d !== 'object' || d.ok === false || !Array.isArray(d.unrequested)) return null;
    var tot = 0, cl = 0, ex = 0;
    d.unrequested.forEach(function (r) { if (!r) return; var t = AD_unreqTotal(r); if (t > 0) tot += t; cl += Array.isArray(r.sessions) ? r.sessions.length : 0; ex += Array.isArray(r.claims) ? r.claims.length : 0; });
    if (!(tot > 0)) return null;
    var what = [cl ? plural(cl, 'clean') : '', ex ? plural(ex, 'expense') : ''].filter(Boolean).join(' and ');
    return { total: Math.round(tot * 100) / 100, cleans: cl, claims: ex, line: (what ? 'for ' + what + ' ' : '') + 'not yet asked for' };
  }
  // "Ana (adult) and Mia (child)": the people with the guest (guest_companions, owner and admin only), first names, adult or child when the owner set it (s140).
  // The main guest's own row is left out (guest_companions holds it too).
  function AD_companions(g) {
    var me = String((g && g.guest_name) || '').trim().toLowerCase(), list = Array.isArray(g && g.companions) ? g.companions : [], out = [];
    list.forEach(function (x) {
      var nm = String((x && x.name) || '').trim(); if (!nm || nm.toLowerCase() === me) return;
      var a = x.age_group === 'adult' || x.age_group === 'child' ? x.age_group : ''; out.push(nm.split(/\s+/)[0] + (a ? ' (' + a + ')' : ''));
    });
    return out.length ? out.length === 1 ? out[0] : out.slice(0, -1).join(', ') + ' and ' + out[out.length - 1] : '';
  }
  // The guest's contact as buttons (owner and admin, D-319): Messenger, Call, Email, each only when its data exists.
  function AD_contactBtns(g) {
    var c = guestContact(g); if (!c) return [];
    var out = [];
    if (c.messenger) out.push({ kind: 'fb', label: 'Messenger', href: c.messenger, external: true });
    if (c.tel) out.push({ kind: 'call', label: 'Call', href: c.tel, external: false });
    if (c.email && /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(c.email)) out.push({ kind: 'mail', label: 'Email', href: 'mailto:' + c.email, external: false });
    return out;
  }
  // The More groups for the owner, admin and finance, in this fixed order (no reordering by height).
  var AD_MORE_GROUPS = [['guests', 'Guests and bookings'], ['money', 'Money and stock'], ['house', 'House and system'], ['guides', 'Help'], ['phone', 'This phone and you']]; // 3.8.4: the board AdminMore names and order
  return {
    isInAppBrowser: isInAppBrowser, installState: installState, openInBrowserLink: openInBrowserLink, INSTALL_URL: INSTALL_URL, COMMON_LINKS: COMMON_LINKS, linkText: linkText, wifiLine: wifiLine, replyLinkIds: replyLinkIds, withLinks: withLinks, pageLink: pageLink,
    taskKindLabel: taskKindLabel, manilaDayOf: manilaDayOf, taskDue: taskDue, taskDueLabel: taskDueLabel, dueFromDate: dueFromDate, taskGroups: taskGroups,
    taskDueCount: taskDueCount, reminderProblem: reminderProblem, canEditRates: canEditRates, rateNum: rateNum, rateLine: rateLine,
    earliestRateStart: earliestRateStart, rateProblem: rateProblem, rateArgs: rateArgs, R6_rateLine: R6_rateLine, R6_runLine: R6_runLine, R6_runProblem: R6_runProblem, R6_runArgs: R6_runArgs, R6_supRates: R6_supRates, R6_rateHist: R6_rateHist,
    canSeeBookingsToConfirm: canSeeBookingsToConfirm, bookingsToConfirmCount: bookingsToConfirmCount, bookingsToConfirmRow: bookingsToConfirmRow, INQUIRIES_URL: INQUIRIES_URL,
    canDraftReply: canDraftReply, canAddGuestDetails: canAddGuestDetails, shrinkSize: shrinkSize, replyProblem: replyProblem, replyBody: replyBody, replyErrorText: replyErrorText, replyResult: replyResult, clampText: clampText,
    REPLY_MAX_IMAGE_BYTES: REPLY_MAX_IMAGE_BYTES, REPLY_MAX_EDGE: REPLY_MAX_EDGE,
    staffAuthPassword: staffAuthPassword, staffLoginEmail: staffLoginEmail, deriveDisplayName: deriveDisplayName, greetingName: greetingName, A_guestLine: A_guestLine,
    signinKind: signinKind, signinList: signinList, resolveTeam: resolveTeam, signinForTeam: signinForTeam, typedEntry: typedEntry, keypadPress: keypadPress, signinCredentials: signinCredentials, signinAsKind: signinAsKind,
    authStorage: authStorage, trustedFromStorage: trustedFromStorage, rememberName: rememberName, rememberRole: rememberRole, recalledRole: recalledRole, recalledName: recalledName, doorTarget: doorTarget, doorLink: doorLink, doorRule: doorRule, doorFramed: doorFramed, doorAllowed: doorAllowed, doorsForRole: doorsForRole, foldedDoorUrls: foldedDoorUrls, GV_seed: GV_seed, GV_time: GV_time, framedParentTarget: framedParentTarget, FOLD_DOORS: FOLD_DOORS,
    RC_lane: RC_lane, RC_hash: RC_hash, RC_prepPrune: RC_prepPrune, RC_roleWord: RC_roleWord, RC_otherRole: RC_otherRole, RC_lf: RC_lf, RC_emoji: RC_emoji, RC_catalogue: RC_catalogue, RC_level: RC_level, RC_perks: RC_perks, RC_guestPerks: RC_guestPerks, RC_std: RC_std, RC_names: RC_names, RC_memory: RC_memory, RC_range: RC_range, RC_lastLine: RC_lastLine, RC_memItems: RC_memItems,
    RC_requests: RC_requests, RC_forLane: RC_forLane, RC_reqStatus: RC_reqStatus, RC_groups: RC_groups, RC_edits: RC_edits, RC_editKey: RC_editKey, RC_editName: RC_editName, RC_isEdit: RC_isEdit, RC_withPhotos: RC_withPhotos, RC_count: RC_count, RC_groupCount: RC_groupCount, RC_short: RC_short, RC_shortNote: RC_shortNote, RC_readyKey: RC_readyKey, RC_readyAt: RC_readyAt,
    RC_packed: RC_packed, RC_stdLine: RC_stdLine, RC_CHANNEL: RC_CHANNEL, RC_guestSub: RC_guestSub, RC_reqTitle: RC_reqTitle, RC_reqSub: RC_reqSub, RC_notified: RC_notified, RC_guestArgs: RC_guestArgs,
    RC_reqItems: RC_reqItems, S7_roomState: S7_roomState, S7_roomNote: S7_roomNote, holdRemove: holdRemove, heldDrop: heldDrop, heldFlush: heldFlush, settlePhoto: settlePhoto, undoable: undoable, S7_doorRows: S7_doorRows, S7_copyText: S7_copyText, RC_QUICK: RC_QUICK, RC_STAY: RC_STAY, RC_isStayAsk: RC_isStayAsk, FT_word: FT_word, FT_picks: FT_picks, FT_hours: FT_hours, FT_hoursWord: FT_hoursWord, FT_peso: FT_peso, FT_other: FT_other, FT_note: FT_note, FT_args: FT_args, FT_line: FT_line, FT_air: FT_air, FT_chips: FT_chips, FT_airFee: FT_airFee, RC_QUICK_SHOW: RC_QUICK_SHOW, RC_quickRows: RC_quickRows, RC_greqLabel: RC_greqLabel, RC_REQ_MAX: RC_REQ_MAX, RC_remindArgs: RC_remindArgs, RC_ASK_PICKS: RC_ASK_PICKS, RC_askArgs: RC_askArgs, RC_answers: RC_answers, RC_answerLine: RC_answerLine, RC_tourSteps: RC_tourSteps, RC_tourKey: RC_tourKey, RC_tourSeen: RC_tourSeen, RC_TOUR_ID: RC_TOUR_ID, RC_tourNext: RC_tourNext, RC_tourPractice: RC_tourPractice,
    layoutForRole: layoutForRole, normRole: normRole, isSupplies: isSupplies, isLaundry: isSupplies, tabKeys: tabKeys, suppliesView: suppliesView, laundryView: suppliesView, kpiAdmin: kpiAdmin, accessVerdict: accessVerdict, assertNoMoney: assertNoMoney, moneyKeys: moneyKeys,
    parseNoteList: parseNoteList, noteVisible: noteVisible, sortNotes: sortNotes, noteLine: noteLine, serializeNotes: serializeNotes, noteInput: noteInput, noteCap: noteCap, notesAdd: notesAdd, notesEdit: notesEdit, notesDelete: notesDelete, notesRoom: notesRoom, notesSummary: notesSummary, notesView: notesView, noteDateLabel: noteDateLabel, noteKind: noteKind, NOTE_KINDS: NOTE_KINDS, turnoverRows: turnoverRows, turnBody: turnBody, notesAddTurn: notesAddTurn, NOTE_MAX: NOTE_MAX, NOTES_MAX: NOTES_MAX, NOTES_WARN: NOTES_WARN, NOTE_SHOW: NOTE_SHOW,
    manilaToday: manilaToday, manilaParts: manilaParts, addDays: addDays, daysBetween: daysBetween, weekdayIndex: weekdayIndex, meterDueDates: meterDueDates, missingList: missingList, reportsDue: reportsDue, missingStay: missingStay, withStay: withStay,
    dayLabel: dayLabel, dayLong: dayLong, dayShort: dayShort, monthTitle: monthTitle, monthShortYear: monthShortYear, greeting: greeting,
    fmtTime: fmtTime, fmt24: fmt24, ordinal: ordinal, plural: plural, agoLabel: agoLabel, clockLabel: clockLabel,
    monthGrid: monthGrid, dayState: dayState, dayStatus: dayStatus, mergeStays: mergeStays, sameGuest: sameGuest, dayMoves: dayMoves, blockWhy: blockWhy, flagName: flagName, FLAG_KINDS: FLAG_KINDS, blockedLines: blockedLines, blockedLineText: blockedLineText,
    A_moreStaysText: A_moreStaysText, canFlagDays: canFlagDays, guestContact: guestContact, canSeeGuestContact: canSeeGuestContact, MESSENGER_INBOX: MESSENGER_INBOX, rpcMissing: rpcMissing, tgLink: tgLink, warningInfo: warningInfo, findingKey: findingKey, A_airbnbGaps: A_airbnbGaps, V_kind: V_kind, V_reason: V_reason, V_clean: V_clean, GN_clean: GN_clean, GN_live: GN_live, GN_earlier: GN_earlier, GN_devices: GN_devices, GN_time: GN_time, GN_passLine: GN_passLine, GN_passLabel: GN_passLabel, GN_asked: GN_asked, GN_dayOf: GN_dayOf, GN_lastUsed: GN_lastUsed, GN_range: GN_range, GN_entered: GN_entered, GN_waiting: GN_waiting, GN_closes: GN_closes, initialOf: initialOf, sourceLabel: sourceLabel, stayDates: stayDates, monthInRange: monthInRange,
    billRow: billRow, billPeso: billPeso, billsAssumedKinds: billsAssumedKinds, billsMayPay: billsMayPay, tierRibbon: tierRibbon, tierBadge: tierBadge, stayNames: stayNames, stayNamesProblem: stayNamesProblem, canEditStaying: canEditStaying, stayErrorText: stayErrorText, stayingView: stayingView, wxHazards: wxHazards, wxHourly: wxHourly, nextPrep: nextPrep, utilAlerts: utilAlerts, isInternetNotice: isInternetNotice, tierPerks: tierPerks, tierGuide: tierGuide, TIER_RULES: TIER_RULES, tierRule: tierRule, tierWhen: tierWhen, tierFromCounts: tierFromCounts, tierProgress: tierProgress, phoneCheckSummary: phoneCheckSummary, phoneCheckRows: phoneCheckRows, phoneFixPlan: phoneFixPlan, phoneCheckDue: phoneCheckDue, phoneCheckSave: phoneCheckSave, phoneCheckTried: phoneCheckTried, phoneCheckSettle: phoneCheckSettle, phoneCheckOpen: phoneCheckOpen, phoneCheckRead: phoneCheckRead, phoneBlockedSteps: phoneBlockedSteps, PHONE_CHECK_KEY: PHONE_CHECK_KEY, PHONE_CHECK_VER: PHONE_CHECK_VER, IOS_A2HS: IOS_A2HS, zoomClamp: zoomClamp, zoomStep: zoomStep, zoomToggle: zoomToggle, zoomPan: zoomPan, zoomAt: zoomAt, ZOOM_MAX: ZOOM_MAX, faceFrame: faceFrame, faceCore: faceCore, faceWide: faceWide, billsToday: billsToday, rangeLabel: rangeLabel, billLast: billLast, billsCycle: billsCycle, sinceWord: sinceWord, billsAssumedRow: billsAssumedRow, billsPaidLine: billsPaidLine, parseNotes: parseNotes, returningLabel: returningLabel, tierLabel: tierLabel, tierLine: tierLine, tierParts: tierParts, keyNote: keyNote, TOPIC_LABELS: TOPIC_LABELS, notableLine: notableLine, weatherIcon: weatherIcon, rainAlert: rainAlert, wxCard: wxCard, goodToKnow: goodToKnow, earlierLine: earlierLine, companionsLine: companionsLine, bookedGuests: bookedGuests, stayGuestCount: stayGuestCount, photoOwnerName: photoOwnerName, nameKey: nameKey, stayingLine: stayingLine, idOfLine: idOfLine, todayCardState: todayCardState,
    orderWarnings: orderWarnings, brownoutText: brownoutText, lowStockText: lowStockText, foldLowStock: foldLowStock, suppliesToday: suppliesToday, warningSummary: warningSummary,
    weatherLine: weatherLine, rainLine: rainLine, weatherStale: weatherStale, WEATHER_STALE_MIN: WEATHER_STALE_MIN, esc: esc,
    A_HOUSE_FALLBACK: A_HOUSE_FALLBACK, A_houseTimes: A_houseTimes, A_turnoverClock: A_turnoverClock, A_turnoverLine: A_turnoverLine, A_hm: A_hm, A_NOTICE_TYPES: A_NOTICE_TYPES, A_noticesView: A_noticesView, A_noticeFilters: A_noticeFilters, A_dayMarks: A_dayMarks, A_noticeDay: A_noticeDay, A_guestMessage: A_guestMessage, A_CAL_TABS: A_CAL_TABS, A_calTab: A_calTab, A_stayShade: A_stayShade, A_hubGroups: A_hubGroups, A_hubNative: A_hubNative, A_hubRoutes: A_hubRoutes, A_hubRouteOk: A_hubRouteOk, A_hubDoorUrl: A_hubDoorUrl, A_whatsNew: A_whatsNew, HG_rate: HG_rate, A_shortTime: A_shortTime, A_PINNED: A_PINNED, A_noticeAddError: A_noticeAddError, A_NOTICE_HINT: A_NOTICE_HINT, A_flagDup: A_flagDup, A_facebookUrl: A_facebookUrl, A_fbPluginUrl: A_fbPluginUrl, A_noticeAddProblem: A_noticeAddProblem, A_noticeAddArgs: A_noticeAddArgs, A_plainRefusal: A_plainRefusal, A_hour12: A_hour12, A_timeRange: A_timeRange,
    taskPriorityLabel: taskPriorityLabel, E_attention: E_attention, A_board: A_board, A_heads: A_heads, A_rangeLabel: A_rangeLabel, A_spanShort: A_spanShort, E_warnKey: E_warnKey, FC_KEY: FC_KEY, FC_stripHome: FC_stripHome, FC_save: FC_save, FC_read: FC_read, FC_clear: FC_clear, E_buzz: E_buzz, E_hapticsOn: E_hapticsOn, E_hapticsSet: E_hapticsSet, E_PATTERNS: E_PATTERNS,
    H_monthOk: H_monthOk, H_dataFrom: H_dataFrom, H_waitStep: H_waitStep, H_withFlags: H_withFlags, H_powerProblem: H_powerProblem, H_noticeUrl: H_noticeUrl, H_noticeHead: H_noticeHead, H_weatherShort: H_weatherShort, H_agenda: H_agenda, H_ready: H_ready, H_readyChips: H_readyChips, T_readyShort: T_readyShort, T_nextOpen: T_nextOpen, V7_isSafety: V7_isSafety, V7_alerts: V7_alerts, V7_requests: V7_requests, V7_ring: V7_ring, V7_min: V7_min, V7_timeline: V7_timeline, V7_prepare: V7_prepare, V7_prepCount: V7_prepCount, V7_dueToday: V7_dueToday, V7_stayKey: V7_stayKey, V7_absent: V7_absent, V7_marks: V7_marks, PF_pickPair: PF_pickPair, T_agendaGroups: T_agendaGroups, H_readyOk: H_readyOk, H_clock12: H_clock12, H_readyLine: H_readyLine, H_progress: H_progress, H_cleanLine: H_cleanLine, H_houseLine: H_houseLine, H_untilLine: H_untilLine, H_manualIndex: H_manualIndex, H_search: H_search, H_dayStep: H_dayStep,
    RB_state: RB_state, RB_html: RB_html, RB_gear: RB_gear, RB_late: RB_late, RB_rainCode: RB_rainCode, RB_LATE_MIN: RB_LATE_MIN, RB_RAIN_PCT: RB_RAIN_PCT, RB_HOT_C: RB_HOT_C,
    R6_mayName: R6_mayName, R6_needGrey: R6_needGrey, R6_what: R6_what, R6_manilaDay: R6_manilaDay, R6_feeRef: R6_feeRef, R6_groups: R6_groups, R6_lines: R6_lines, R6R_view: R6R_view, R6R_notes: R6R_notes, R6R_item: R6R_item, R6R_rowSub: R6R_rowSub, R6R_chips: R6R_chips, R6R_isMeter: R6R_isMeter,
    LC_filterHtml: LC_filterHtml, LC_onCount: LC_onCount, LC_board: LC_board, E_brownTitle: E_brownTitle, LC_nights: LC_nights,
    US_mark: US_mark, US_left: US_left, US_state: US_state, NY_items: NY_items, NY_line: NY_line, PRV_sub: PRV_sub, AD_unreqTotal: AD_unreqTotal, NY_fromBoard: NY_fromBoard, R6B_range: R6B_range, R6B_bookRows: R6B_bookRows, R6B_payFor: R6B_payFor, R5_first: R5_first, R5_byName: R5_byName, R5_and: R5_and, R5_people: R5_people, R5_compLine: R5_compLine, R5_byLine: R5_byLine, R5_countLine: R5_countLine, R5_idLine: R5_idLine, R5_tel: R5_tel, R5_repDay: R5_repDay, R5_repTitle: R5_repTitle, R5_repBy: R5_repBy, R5_repSub: R5_repSub, R5_repMonths: R5_repMonths, R5_toReview: R5_toReview, AD_owed: AD_owed, AD_companions: AD_companions, AD_contactBtns: AD_contactBtns, AD_MORE_GROUPS: AD_MORE_GROUPS, R5_idPhotos: R5_idPhotos,
    S7_rbLocal: S7_rbLocal, S7_with: S7_with, S7_names: S7_names, S7_who: S7_who, N_first: N_first, N_rowsV2: N_rowsV2, N_needSub: N_needSub, N_set: N_set, N_get: N_get, N_askLine: N_askLine, N_ask: N_ask, RM_earlier: RM_earlier, N_who: N_who, S7_contactOptions: S7_contactOptions, S7_readyGroups: S7_readyGroups, S7_payMonth: S7_payMonth, S7_window: S7_window,
    E_drag: E_drag, E_lockOf: E_lockOf, E_inEdge: E_inEdge, E_velocity: E_velocity, E_tabFollow: E_tabFollow, E_tabCommit: E_tabCommit, E_sheetFollow: E_sheetFollow, E_sheetCommit: E_sheetCommit,
    E_taskFollow: E_taskFollow, E_taskCommit: E_taskCommit, E_taskDist: E_taskDist, E_EDGE_R_TASK: E_EDGE_R_TASK, E_taskOpens: E_taskOpens, E_slideCommit: E_slideCommit, E_tabNeighbour: E_tabNeighbour, F_widthClass: F_widthClass, E_setClock: E_setClock
  };
});
