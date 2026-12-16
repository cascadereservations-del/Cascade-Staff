/* Cascade Staff 3.4.93 (s137, social posts Phase A): Posts (#posts), owner and admin only (global PO_Posts).
   One post a week is drafted on Monday (photo, caption, hashtags). Here an owner or admin edits, approves or skips it; nothing is posted without an approval.
   Three tabs: To approve (drafts, then Coming up), Scheduled (approved, posting, failed) and Posted (published, skipped). Every read and write is a server RPC:
   social_posts_list_v1, social_post_save_v1 (an edit of an approved post sends it back to To approve) and social_post_decide_v1 (approve, skip, unapprove, retry).
   ?demo shows the mockup's example in memory: nothing goes over the network and nothing is saved. Times are Manila (UTC+8, no daylight saving). */
(function () {
  'use strict';
  var root = typeof window !== 'undefined' ? window : {};
  var S = null, mountN = 0, clockFn = function () { return Date.now(); }; // tests set the clock
  var NOT_ROLE = 'Not available for your role', DEMO_NOTE = 'Demo: nothing was saved', WHERE = 'Instagram, then the Facebook Page.', WAITS = 'Waits for the Instagram link';
  var KINDS = { tip: 'Stay tip', feature: 'Room feature', guest_love: 'Guest love' };
  var WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var MAX_CAP = 2200, MAX_TAGS = 12, TAG_RE = /^#[A-Za-z0-9_]{1,40}$/, H8 = 8 * 3600000, DAY_MS = 86400000, AHEAD = 14;
  var REASON = {
    not_authorized: 'Only an owner or admin can do this.', locked: 'This post can no longer be changed. Reload to see where it is.', not_found: 'This post is gone. Reload and try again.',
    bad_caption: 'Write a caption of 1 to 2,200 characters.', bad_hashtags: 'Use up to 12 hashtags. Each starts with # and has only letters, numbers or _.',
    bad_time: 'Pick a time in the next 14 days.', other: 'That did not save. Check your signal and try again.'
  };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function gi(name, size) { return root.ICON ? root.ICON(name, size) : ''; } // the shell's line icons
  function isMgr(role) { return role === 'owner' || role === 'admin'; }
  function list(v) { return Array.isArray(v) ? v.filter(function (x) { return x && typeof x === 'object'; }) : []; }
  function kindLabel(k) { return Object.prototype.hasOwnProperty.call(KINDS, k) ? KINDS[k] : 'Post'; }
  function num(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function mp(ms) { var d = new Date(ms + H8); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), wd: d.getUTCDay(), h: d.getUTCHours(), min: d.getUTCMinutes() }; } // Manila wall clock
  function ymd(ms) { var p = mp(ms); return p.y + '-' + pad(p.m) + '-' + pad(p.d); }
  function dayMs(s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) - H8 : NaN; } // Manila midnight of a date
  function dayText(s) { var ms = dayMs(s); if (!isFinite(ms)) return ''; var p = mp(ms); return WD[p.wd] + ' ' + p.d + ' ' + MON[p.m - 1]; } // Mon 22 Dec
  function clock(h, min) { return (h % 12 === 0 ? 12 : h % 12) + (min ? ':' + pad(min) : '') + ' ' + (h >= 12 ? 'PM' : 'AM'); } // 6 PM, 6:30 PM
  function whenText(iso) { var ms = Date.parse(iso); if (!isFinite(ms)) return ''; var p = mp(ms); return WD[p.wd] + ' ' + p.d + ' ' + MON[p.m - 1] + ', ' + clock(p.h, p.min); } // Wed 17 Dec, 6 PM
  function mondayOf(ms) { var p = mp(ms), base = Date.UTC(p.y, p.m - 1, p.d) - H8; return ymd(base - ((p.wd + 6) % 7) * DAY_MS); }
  function picAlt(key) { var t = String(key || '').replace(/\.[a-z]+$/i, '').replace(/[_-]+/g, ' ').replace(/\d+/g, '').replace(/\s+/g, ' ').trim(); return t ? t.charAt(0).toUpperCase() + t.slice(1) + ' photo' : 'Photo for the post'; }
  function isMissing(e) { var c = String(e && e.code || ''), m = String(e && e.message || ''); return c === 'PGRST202' || c === '42883' || c === 'PGRST205' || c === '42P01' || !!(e && e.status === 404) || /could not find the function|does not exist|schema cache/i.test(m); }
  function isDenied(e) { return !!e && (String(e.code) === '42501' || /permission denied|not.?authorized|not allowed/i.test(String(e.message || ''))); }

  // ---- the answer, checked ----
  function post(p) {
    var tags = Array.isArray(p.hashtags) ? p.hashtags.filter(function (t) { return typeof t === 'string' && t; }) : [];
    return { id: p.id == null ? '' : String(p.id), kind: String(p.kind || ''), label: kindLabel(p.kind), photoKey: String(p.photo_key || ''), image: /^https:\/\//.test(String(p.image_url || '')) ? String(p.image_url) : '',
      caption: String(p.caption == null ? '' : p.caption), tags: tags, status: String(p.status || ''), at: String(p.publish_at || ''), approvedBy: String(p.approved_by_name || '').trim(), stuck: p.stuck === true,
      link: /^https:\/\/(www\.)?instagram\.com\//.test(String(p.ig_permalink || '')) ? String(p.ig_permalink) : '', fb: !!p.fb_post_id, error: String(p.error || '') };
  }
  function model(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    return { live: raw.publish_live === true, approve: list(raw.to_approve).map(post), scheduled: list(raw.scheduled).map(post), posted: list(raw.posted).map(post).slice(0, 20),
      coming: list(raw.coming_up).map(function (c) { return { day: String(c.week_start || ''), label: kindLabel(c.kind) }; }).filter(function (c) { return dayText(c.day); }).slice(0, 2) };
  }
  // A failed post's error is a short Meta code or message: said in plain words, never shown raw.
  function failWords(e) {
    var s = String(e || '');
    if (/waiting_for_meta/.test(s)) return WAITS + '.';
    if (/token|oauth|\b190\b|session|permission/i.test(s)) return 'Instagram or Facebook refused the link to the account. It needs to be connected again.';
    if (/image|photo|media|9004|aspect|2207/i.test(s)) return 'Instagram could not use the photo.';
    if (/rate|limit|\b4\b|\b17\b|\b32\b|\b613\b/i.test(s)) return 'Instagram asked us to wait. Try again later.';
    if (/timeout|network|fetch|5\d\d/i.test(s)) return 'Instagram did not answer in time.';
    return 'Instagram or Facebook did not accept the post.';
  }
  function parseTags(s) { // "#a b, #c" -> ['#a', '#b', '#c']; null when one is not a hashtag or there are more than 12
    var out = [], bad = false;
    String(s || '').split(/[\s,]+/).filter(Boolean).forEach(function (w) { var t = w.charAt(0) === '#' ? w : '#' + w; if (!TAG_RE.test(t)) bad = true; else if (out.indexOf(t) < 0) out.push(t); });
    return bad || out.length > MAX_TAGS ? null : out;
  }

  // ---- views ----
  function note(t) { return '<p class="sub PO_note" role="status">' + esc(t) + '</p>'; }
  function pic(p) {
    return '<div class="PO_pic">' + (p.image && !S.demo ? '<img src="' + esc(p.image) + '" alt="' + esc(picAlt(p.photoKey)) + '" loading="lazy" decoding="async">' : '<span>' + esc(picAlt(p.photoKey)) + '</span>') + '</div>';
  }
  function kindLine(p) { var ms = Date.parse(p.at); return isFinite(ms) && mondayOf(ms) === mondayOf(clockFn()) ? 'This week: ' + p.label.toLowerCase() : p.label; }
  function btn(act, id, label, cls) { var busy = !!S.busy; return '<button class="btn PO_b ' + cls + '" type="button" data-po="' + act + '" data-id="' + esc(id) + '"' + (busy ? ' disabled' : '') + '>' + esc(label) + '</button>'; }
  function card(p, tab) {
    var lines = '<div class="PO_where">' + esc(WHERE + (whenText(p.at) ? ' ' + whenText(p.at) : '')) + '</div>', acts = '';
    if (tab === 'approve') acts = btn('approve', p.id, 'Approve', 'btn-primary PO_go') + btn('edit', p.id, 'Edit', 'PO_edit') + btn('skip', p.id, 'Skip', 'PO_skipb');
    else if (p.status === 'approved') {
      if (p.approvedBy) lines += '<div class="PO_s">' + esc('Approved by ' + p.approvedBy) + '</div>';
      if (!S.m.live) lines += '<div class="PO_s">' + esc(WAITS) + '</div>';
      acts = btn('edit', p.id, 'Edit', 'PO_edit') + btn('unapprove', p.id, 'Undo approval', 'PO_skipb');
    } else if (p.status === 'publishing' && p.stuck) { lines += '<div class="PO_fail">' + gi('alert', 's16') + '<span>Posting stopped partway. Retry carries on without posting twice.</span></div>'; acts = btn('retry', p.id, 'Retry', 'btn-primary PO_go'); }
    else if (p.status === 'publishing') lines += '<div class="PO_s" role="status">Posting now.</div>';
    else if (p.status === 'failed') { lines += '<div class="PO_fail">' + gi('alert', 's16') + '<span>' + esc(failWords(p.error)) + '</span></div>'; acts = btn('retry', p.id, 'Retry', 'btn-primary PO_go'); }
    var err = S.err && S.err.id === p.id ? '<div class="errbox PO_err" role="alert">' + gi('alert') + '<span>' + esc(S.err.text) + '</span></div>' : '';
    return '<article class="card glass PO_card" data-post="' + esc(p.id) + '">' + pic(p) + '<div class="PO_body"><div class="PO_kind">' + esc(kindLine(p)) + '</div><p class="PO_cap">' + esc(p.caption) + '</p>' +
      (p.tags.length ? '<p class="PO_tags">' + esc(p.tags.join(' ')) + '</p>' : '') + lines + (acts ? '<div class="PO_acts">' + acts + '</div>' : '') + err + '</div></article>';
  }
  function approveHtml() {
    var m = S.m, out = m.approve.length ? m.approve.map(function (p) { return card(p, 'approve'); }).join('') : note('Nothing to approve. The next post is drafted on Monday.');
    if (m.coming.length) out += '<h2 class="PO_h">Coming up</h2><div class="card glass list PO_list">' + m.coming.map(function (c) { return '<div class="PO_up"><span class="PO_upt">' + esc(c.label) + '</span><span class="PO_s">' + esc('Drafts ' + dayText(c.day)) + '</span></div>'; }).join('') + '</div>';
    return out;
  }
  function scheduledHtml() { var m = S.m; return m.scheduled.length ? m.scheduled.map(function (p) { return card(p, 'scheduled'); }).join('') : note('Nothing scheduled. An approved post waits here until it goes out.'); }
  function postedHtml() {
    var m = S.m; if (!m.posted.length) return note('Nothing posted yet.');
    return '<div class="card glass list PO_list">' + m.posted.map(function (p) {
      var skip = p.status === 'skipped', w = whenText(p.at), sub = skip ? 'Skipped' + (w ? '. Was set for ' + w : '') : 'Posted' + (w ? ' ' + w : '');
      var right = skip ? '' : p.link ? '<a class="PO_link" href="' + esc(p.link) + '" target="_blank" rel="noopener noreferrer">View on Instagram</a>' : p.fb ? '<span class="PO_s">On the Facebook Page</span>' : '';
      return '<div class="PO_up' + (skip ? ' PO_off' : '') + '"><span class="PO_upt"><span>' + esc(p.label) + '</span><span class="PO_s">' + esc(sub) + '</span></span>' + right + '</div>';
    }).join('') + '</div>';
  }
  function tabs() {
    var n = S.m ? S.m.approve.length : 0;
    return '<div class="PO_tabs" role="group" aria-label="Posts">' + [['approve', 'To approve' + (n ? ' ' + n : '')], ['scheduled', 'Scheduled'], ['posted', 'Posted']].map(function (t) {
      return '<button class="chip PO_tab" type="button" data-po="tab" data-v="' + t[0] + '" aria-pressed="' + (S.tab === t[0]) + '">' + esc(t[1]) + '</button>';
    }).join('') + '</div>';
  }
  function body() {
    if (S.denied) return note(NOT_ROLE);
    if (S.absent) return note('Not available yet. Posts arrive with the next server update.');
    if (S.loadErr) return '<div class="errbox PO_err" role="alert">' + gi('alert') + '<span>The posts could not be loaded.</span></div><button class="btn btn-secondary PO_retry" type="button" data-po="reload">Try again</button>';
    if (!S.m) return '<div class="skel" style="height:320px"></div>';
    return S.tab === 'scheduled' ? scheduledHtml() : S.tab === 'posted' ? postedHtml() : approveHtml();
  }
  function draw() {
    if (!S) return;
    S.el.innerHTML = '<div class="PO_root"><div class="PO_main"' + (S.edit ? ' inert' : '') + '>' + (S.denied || S.absent ? '' : tabs()) + body() + '</div><div data-po-layer>' + sheetHtml() + '</div></div>';
    if (S.edit && !S.edit.focused) { S.edit.focused = true; focus('#PO_sh_t'); }
    else if (S.refocus) { var k = S.refocus; S.refocus = ''; focus(k); }
  }
  function focus(sel) { try { var n = S.el.querySelector && S.el.querySelector(sel); if (n && n.focus) n.focus({ preventScroll: true }); } catch (e) { /* focus is a courtesy */ } }

  // ---- the edit sheet ----
  function dayOptions() { var t = dayMs(ymd(clockFn())), out = [], i; for (i = 0; i <= AHEAD; i++) out.push(ymd(t + i * DAY_MS)); return out; }
  function timeOptions(cur) { var out = [], i; for (i = 0; i < 48; i++) out.push(pad(Math.floor(i / 2)) + ':' + (i % 2 ? '30' : '00')); if (cur && out.indexOf(cur) < 0) { out.push(cur); out.sort(); } return out; }
  function sheetHtml() {
    var e = S.edit; if (!e) return '';
    var days = dayOptions(); if (e.day && days.indexOf(e.day) < 0) days.unshift(e.day);
    var dsel = days.map(function (d) { return '<option value="' + d + '"' + (d === e.day ? ' selected' : '') + '>' + esc(dayText(d)) + '</option>'; }).join('');
    var tsel = timeOptions(e.time).map(function (t) { var hm = t.split(':'); return '<option value="' + t + '"' + (t === e.time ? ' selected' : '') + '>' + esc(clock(+hm[0], +hm[1])) + '</option>'; }).join('');
    var dis = e.saving ? ' disabled' : '';
    return '<div class="scrim on" data-po="close"></div><div class="sheet on PO_sheet" role="dialog" aria-modal="true" aria-labelledby="PO_sh_t">' +
      '<div class="F_sheethead"><h2 class="hd PO_sht" id="PO_sh_t" tabindex="-1">Edit post</h2><button class="btn btn-secondary btn-sm F_close" type="button" data-po="close"' + dis + '>' + gi('close', 's16') + 'Close</button></div>' +
      '<div class="PO_form">' +
      '<div class="field"><label for="PO_cap">Caption</label><textarea class="ta PO_ta" id="PO_cap" maxlength="' + MAX_CAP + '"' + dis + '>' + esc(e.caption) + '</textarea><span class="help PO_count" id="PO_cnt">' + esc(countText(e.caption)) + '</span></div>' +
      '<div class="field"><label for="PO_tg">Hashtags</label><div class="input"><input id="PO_tg" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + esc(e.tags) + '"' + dis + '></div><span class="help">Up to 12, with a space between them.</span></div>' +
      '<div class="field"><span class="lbl" id="PO_when">Day and time</span><div class="PO_whenrow"><div class="input"><select id="PO_day" aria-label="Day"' + dis + '>' + dsel + '</select></div><div class="input"><select id="PO_tm" aria-label="Time"' + dis + '>' + tsel + '</select></div></div><span class="help">Manila time, within the next 14 days.</span></div>' +
      (e.err ? '<div class="errbox" role="alert">' + gi('alert') + '<span>' + esc(e.err) + '</span></div>' : '') +
      '<button class="btn btn-primary btn-block" type="button" data-po="save"' + dis + '>' + (e.saving ? 'Saving…' : 'Save') + '</button></div></div>';
  }
  function countText(c) { return num(String(c || '').length) + ' / ' + num(MAX_CAP); }
  function openEdit(id) {
    var p = find(id); if (!p) return; var ms = Date.parse(p.at), pm = isFinite(ms) ? mp(ms) : null;
    S.err = null; S.edit = { id: p.id, approved: p.status === 'approved', caption: p.caption, tags: p.tags.join(' '), day: isFinite(ms) ? ymd(ms) : ymd(clockFn()), time: pm ? pad(pm.h) + ':' + pad(pm.min) : '18:00', err: '', saving: false, focused: false };
    draw();
  }
  function closeEdit() { if (!S.edit || S.edit.saving) return; var id = S.edit.id; S.edit = null; S.refocus = '[data-po="edit"][data-id="' + id + '"]'; draw(); }
  function atIso(day, time) { var d = dayMs(day), hm = /^(\d{2}):(\d{2})$/.exec(String(time || '')); return isFinite(d) && hm ? new Date(d + (+hm[1]) * 3600000 + (+hm[2]) * 60000).toISOString() : ''; }
  function save() {
    var e = S.edit; if (!e || e.saving) return;
    var cap = String(e.caption || '').trim(), tags = parseTags(e.tags), at = atIso(e.day, e.time), ms = Date.parse(at), now = clockFn();
    e.err = !cap || cap.length > MAX_CAP ? REASON.bad_caption : !tags ? REASON.bad_hashtags : !(ms > now) || ms > now + AHEAD * DAY_MS ? REASON.bad_time : '';
    if (e.err) { e.focused = true; draw(); return; } // the alert box speaks for itself
    e.saving = true; e.focused = true; draw(); var tok = S.n;
    call('social_post_save_v1', { p_id: e.id, p_caption: cap, p_hashtags: tags, p_publish_at: at }).then(function (r) {
      if (!S || tok !== S.n || S.edit !== e) return;
      var d = r.data;
      if (r.error || !d || d.ok !== true) { e.saving = false; e.err = r.error ? (isDenied(r.error) ? REASON.not_authorized : REASON.other) : REASON[d && d.reason] || REASON.other; draw(); return; }
      var again = e.approved || d.was_approved === true; S.edit = null; if (again) S.tab = 'approve';
      say((again ? 'Saved. It needs approval again.' : 'Saved.'), true); reload();
    });
  }

  // ---- data ----
  function call(name, args) {
    if (S.demo) return Promise.resolve().then(function () { return { data: demoRpc(name, args), error: null }; });
    var c = S.opts.client; if (!c || typeof c.rpc !== 'function') return Promise.resolve({ data: null, error: { message: 'no client' } });
    try { return Promise.resolve(c.rpc(name, args)).then(function (r) { return r || { data: null, error: { message: 'failed to fetch' } }; }, function (e) { return { data: null, error: e || { message: 'failed to fetch' } }; }); } catch (e) { return Promise.resolve({ data: null, error: e }); }
  }
  function reload() {
    var tok = S.n, seq = ++S.seq; S.loadErr = false;
    call('social_posts_list_v1', { p_property_id: S.opts.propertyId || null }).then(function (r) {
      if (!S || tok !== S.n || seq !== S.seq) return;
      var e = r.error, d = r.data;
      if (e && isMissing(e)) S.absent = true;
      else if (isDenied(e) || (d && d.ok === false && d.reason === 'not_authorized')) S.denied = true;
      else if (e || !d || d.ok !== true || !model(d)) { if (!S.m) S.loadErr = true; else say('The list could not be refreshed. Check your signal.'); }
      else S.m = model(d);
      draw();
    });
  }
  function find(id) { var m = S.m; if (!m) return null; return m.approve.concat(m.scheduled, m.posted).filter(function (p) { return p.id === id; })[0] || null; }
  function say(t, ok) { var o = S.opts; if (S.demo && ok) t += ' ' + DEMO_NOTE; if (o.toast) { try { o.toast(t); } catch (e) { /* a toast is a courtesy */ } } if (ok && o.haptic) { try { o.haptic('success'); } catch (e) { /* no haptics */ } } }
  function decide(id, action) {
    if (S.busy) return; S.busy = id; S.err = null; draw(); var tok = S.n;
    call('social_post_decide_v1', { p_id: id, p_action: action }).then(function (r) {
      if (!S || tok !== S.n) return; S.busy = '';
      var d = r.data;
      if (r.error || !d || d.ok !== true) { S.err = { id: id, text: r.error ? (isDenied(r.error) ? REASON.not_authorized : 'That did not go through. Check your signal and try again.') : REASON[d && d.reason] || 'That did not go through. Reload and try again.' }; draw(); return; }
      var p = d.post ? post(d.post) : null, w = p && whenText(p.at);
      say(action === 'approve' ? 'Approved.' + (w ? ' It posts ' + w + '.' : '') : action === 'skip' ? 'Skipped. This post will not go out.' : action === 'unapprove' ? 'Approval undone. It is back in To approve.' : 'It will be tried again.', true);
      reload();
    });
  }

  // ---- demo: the mockup's example, in memory only ----
  function demoState() {
    var now = clockFn(), mon = dayMs(mondayOf(now)), wed = mon + 2 * DAY_MS + 18 * 3600000; if (wed <= now) wed = Math.min(mon + 7 * DAY_MS - 60000, Math.ceil(now / 3600000) * 3600000 + 3600000); // this week's post: Wednesday 6 PM, or the next hour once that has passed
    var wk = dayMs(mondayOf(wed)), iso = function (ms) { return new Date(ms).toISOString(); }, base = 'https://cascadereservations-del.github.io/Stay_At_CascadeGSC/assets/images/social/';
    return { live: false, coming: [{ week_start: ymd(wk + 7 * DAY_MS), kind: 'tip' }, { week_start: ymd(wk + 14 * DAY_MS), kind: 'guest_love' }], posts: [
      { id: 'demo-post-1', kind: 'feature', photo_key: 'living-room', image_url: base + 'living-room.jpg', caption: 'Slow mornings, warm light, and coffee that tastes better here. Your hideaway in General Santos is ready when you are.', hashtags: ['#CascadeHideaway', '#GenSan', '#StaycationPH'], status: 'draft', publish_at: iso(wed) },
      { id: 'demo-post-0', kind: 'tip', photo_key: 'kitchen', image_url: base + 'kitchen.jpg', caption: 'Arrive hungry. Our kitchen has everything you need for a slow breakfast in.', hashtags: ['#CascadeHideaway', '#GenSan'], status: 'published', publish_at: iso(wed - 7 * DAY_MS), ig_permalink: 'https://www.instagram.com/', fb_post_id: 'demo' },
      { id: 'demo-post-00', kind: 'guest_love', photo_key: 'bedroom', image_url: base + 'bedroom.jpg', caption: 'Thank you to every guest who made our home feel like theirs this month.', hashtags: ['#CascadeHideaway'], status: 'skipped', publish_at: iso(wed - 14 * DAY_MS) }] };
  }
  function demoRpc(name, a) {
    var D = S.D, me = S.opts.role, p = function (id) { return D.posts.filter(function (x) { return x.id === id; })[0]; };
    if (!isMgr(me)) return { ok: false, reason: 'not_authorized' };
    if (name === 'social_posts_list_v1') {
      var out = function (x) { return Object.assign({ kind_label: kindLabel(x.kind), approved_by_name: x.status === 'approved' ? 'Demo Owner' : null }, x); };
      return { ok: true, publish_live: D.live, coming_up: D.coming, to_approve: D.posts.filter(function (x) { return x.status === 'draft'; }).map(out),
        scheduled: D.posts.filter(function (x) { return /^(approved|publishing|failed)$/.test(x.status); }).map(out), posted: D.posts.filter(function (x) { return /^(published|skipped)$/.test(x.status); }).map(out) };
    }
    var x = p(a && a.p_id); if (!x) return { ok: false, reason: 'not_found' };
    if (name === 'social_post_save_v1') {
      if (!/^(draft|approved)$/.test(x.status)) return { ok: false, reason: 'locked' };
      var was = x.status === 'approved'; x.caption = a.p_caption; x.hashtags = a.p_hashtags; x.publish_at = a.p_publish_at; x.status = 'draft'; return { ok: true, was_approved: was, post: x };
    }
    if (name === 'social_post_decide_v1') {
      var act = a.p_action, ok = (act === 'approve' && x.status === 'draft') || (act === 'skip' && /^(draft|approved)$/.test(x.status)) || (act === 'unapprove' && x.status === 'approved') || (act === 'retry' && (x.status === 'failed' || (x.status === 'publishing' && x.stuck === true)));
      if (!ok) return { ok: false, reason: 'locked' };
      x.status = act === 'approve' || act === 'retry' ? 'approved' : act === 'skip' ? 'skipped' : 'draft';
      if (act === 'approve' && Date.parse(x.publish_at) <= clockFn()) x.publish_at = new Date(clockFn() + 5 * 60000).toISOString();
      return { ok: true, post: x };
    }
    return { ok: false, reason: 'not_found' };
  }

  // ---- events ----
  function onClick(ev) {
    var t = ev && ev.target && ev.target.closest ? ev.target.closest('[data-po]') : null; if (!S || !t) return;
    var a = t.getAttribute('data-po'), v = t.getAttribute('data-v'), id = t.getAttribute('data-id');
    if (a === 'tab') { if (v !== 'approve' && v !== 'scheduled' && v !== 'posted') return; S.tab = v; S.err = null; S.refocus = '.PO_tab[aria-pressed="true"]'; draw(); return; }
    if (a === 'reload') { S.loadErr = false; draw(); reload(); return; }
    if (a === 'edit') { openEdit(id); return; }
    if (a === 'close') { closeEdit(); return; }
    if (a === 'save') { save(); return; }
    if (a === 'approve' || a === 'skip' || a === 'unapprove' || a === 'retry') decide(id, a);
  }
  function onInput(ev) { // the sheet keeps its fields in memory, so a redraw never loses typing
    var t = ev && ev.target, e = S && S.edit; if (!t || !e || e.saving) return;
    if (t.id === 'PO_cap') { e.caption = String(t.value || '').slice(0, MAX_CAP); var c = S.el.querySelector && S.el.querySelector('#PO_cnt'); if (c) c.textContent = countText(e.caption); }
    else if (t.id === 'PO_tg') e.tags = String(t.value || '');
    else if (t.id === 'PO_day') e.day = String(t.value || '');
    else if (t.id === 'PO_tm') e.time = String(t.value || '');
  }
  function onKey(ev) { if (S && S.edit && ev && ev.key === 'Escape') closeEdit(); }

  function mount(el, o) {
    if (S) unmount(); o = o || {};
    if (!isMgr(o.role)) { el.innerHTML = '<div class="PO_root">' + note(NOT_ROLE) + '</div>'; return; } // any other role never reaches a read
    S = { el: el, opts: o, demo: !!o.demo, tab: o.sub === 'scheduled' || o.sub === 'posted' ? o.sub : 'approve', m: null, busy: '', err: null, edit: null, refocus: '', seq: 0, n: ++mountN };
    if (S.demo) S.D = demoState();
    el.addEventListener('click', onClick); el.addEventListener('input', onInput); el.addEventListener('change', onInput); el.addEventListener('keydown', onKey);
    draw(); reload();
  }
  function unmount() { var ST = S; if (!ST) return; S = null; try { ['click', 'input', 'change', 'keydown'].forEach(function (k, i) { ST.el.removeEventListener(k, [onClick, onInput, onInput, onKey][i]); }); } catch (e) { /* gone with the screen */ } }
  var out = { mount: mount, unmount: unmount, reset: function () { S = null; }, _state: function () { return S; }, _setClock: function (f) { clockFn = f; },
    model: model, whenText: whenText, dayText: dayText, parseTags: parseTags, failWords: failWords, isMgr: isMgr, NOT_ROLE: NOT_ROLE, WAITS: WAITS, KINDS: KINDS };
  if (typeof window !== 'undefined') window.PO_Posts = out;
  if (typeof module !== 'undefined' && module.exports) module.exports = out;
})();
