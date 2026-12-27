// Staff 3.11.0 "less clutter", the screens of app.js, each against its approved board: TodayAfter, CalendarAfter, DayAfter, NoticesAfter, the one switch style, and no endless loops.
// Every function a board moved is checked where it lives now, per role; the gates and the calls are the ones of 3.10.0.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CS, read, boot, HOMEWITH, baseHandlers, stayRow, TODAY, NOTICES_RAW } from './_a_harness.mjs';

const css = read('styles.css'), src = read('app.js'), NEW = css.slice(css.indexOf('/* 3.11.0 less clutter, the screens of app.js'));
const home = (a) => a.els['v-home'].innerHTML, cal = (a) => a.els['v-calendar'].innerHTML, sheet = (a) => a.els['cs-body'].innerHTML;
const ny = (h) => h.slice(h.indexOf('id="NY_card"'), h.indexOf('<span>Guests'));
const task = (o) => Object.assign({ source: 'follow_up_tasks', id: 't1', kind: 'reminder', title: 'Fix the gate latch', priority: 'normal', status: 'open', due_at: '2026-10-14T09:00:00Z', mine: true, blocks_arrival: false, detail: null, assignee_label: null, created_at: '2026-10-01T00:00:00Z' }, o);
const tasks = (l) => () => ({ error: null, data: { ok: true, manager: true, today: TODAY, tasks: l } });

test('the board helper: one row per kind, red then amber then grey, and the weights still add up', () => {
  const T = '2026-10-15', att = CS.E_attention({ role: 'owner', today: T, ready: { payload: true, tasks: true, bookings: true, notices: true }, info: true, tasks: [1, 2, 3].map((n) => task({ id: 'r' + n, title: 'Job ' + n, blocks_arrival: true })), bookings: 2, review: 1,
    air: [{ key: 'a', who: 'Ana', first: '2026-10-16', ranges: [{ from: '2026-10-16', to: '2026-10-18' }] }, { key: 'b', who: 'Ben', first: '2026-11-02', ranges: [{ from: '2026-11-02', to: '2026-11-04' }] }], warnings: [], house: [], notices: [] });
  const b = CS.A_board(att, { flat: true }), plain = CS.A_board(att);
  assert.deepEqual(b.rows.map((r) => r.group), ['risk', 'air', 'confirm', 'review']); assert.deepEqual(b.rows.map((r) => r.tone), ['bad', 'warn', 'info', 'info']);
  assert.equal(b.rows.reduce((a, r) => a + r.weight, 0), att.n); assert.equal(b.n, plain.n); assert.equal(b.urgent, 4, 'three red tasks and the block that starts within 3 days');
  assert.match(b.rows[0].sub, /^Blocks the next arrival.*\. 2 more like this$/); assert.equal(b.rows[1].title, 'Block 16 to 18 Oct on Airbnb'); assert.equal(b.rows[1].sub, 'Ana. 1 more stay after this one');
  assert.ok(plain.rows.length <= 5, 'the other callers keep their capped board'); assert.equal(CS.LC_nights(['2026-12-24', '2026-12-25', '2026-12-26']), '24, 25 and 26 Dec'); assert.equal(CS.LC_nights(['2026-12-31', '2027-01-01']), '31 Dec and 1 Jan');
});

test('TodayAfter: Needs you is one flat card with See all, Add a request and Add a notice as links at its foot; finance gets See all only; staff have none', async () => {
  for (const role of ['owner', 'admin', 'finance']) {
    const h = ny(home(await boot({ role, hash: '#home', handlers: baseHandlers(role, { tasks_list_v1: tasks([task({ blocks_arrival: true })]) }) })));
    assert.match(h, /<section class="B_card LC_ny" id="B_card"/, role + ': the list is not a card'); assert.match(h, /id="NY_pre">1 is urgent</, role);
    assert.match(h, /data-act="attn-open" aria-haspopup="dialog">See all <span id="NY_all" class="num">\d+</, role);
    const mgr = role !== 'finance'; assert.equal(/data-act="ireq-open">Add a request</.test(h), mgr, role); assert.equal(/data-act="notice-add-open"[^>]*>Add a notice</.test(h), mgr, role);
    assert.match(h, /lead B_t-bad LC_tl/, role + ': the red tile');
  }
  for (const role of ['cleaner', 'laundry']) assert.doesNotMatch(home(await boot({ role, hash: '#home', handlers: baseHandlers(role) })), /NY_card|LC_foot|LC_ny/, role);
  assert.match(css, /\.NY_card \.NY_body > \.card \{[^}]*border-radius: 0; box-shadow: none; background: none/, 'the pay requests and the names lose their own card inside');
});

test('TodayAfter: open Airbnb nights are one row that opens to the calendar link, Copy dates, the how-to and the next stays', async () => {
  const at = src.indexOf('  function LC_airRow('), fn = src.slice(at, src.indexOf('  function LC_foot(', at));
  assert.match(fn, /if \(!H_recOk\(\) \|\| !state\.payload\) return ''/, 'the same gate as the old line'); for (const s of ['LC_airHow(', 'LC_airActs(', 'Next to block', "' on Airbnb'"]) assert.ok(fn.includes(s), s);
  const acts = src.slice(src.indexOf('  function LC_airActs('), at); assert.match(acts, /L\.AIRBNB_URL/); assert.match(acts, /data-ra="copy" data-rc="' \+ esc\(copy\)/, 'the copy goes through R_Record, as before'); assert.match(acts, /rel="noopener noreferrer"/);
});

test('CalendarAfter: one switch, the month row with Bookings as a link, the key under the grid, one card for the next 14 days; the cleaner and supplies keep their gates', async () => {
  const over = { staff_home_v1: () => HOMEWITH([stayRow('Ana Reyes', TODAY, '2026-10-17'), stayRow('Ben Cruz', '2026-10-17', '2026-10-20')], { current_guest: { uid: 'g1', guest_name: 'Ana Reyes', source: 'direct', checkin_date: TODAY, checkout_date: '2026-10-17', nights: 2 }, next_guest: { uid: 'g2', guest_name: 'Ben Cruz', source: 'airbnb', checkin_date: '2026-10-17', checkout_date: '2026-10-20', nights: 3 } }) };
  for (const role of ['owner', 'cleaner']) {
    const h = cal(await boot({ role, hash: '#calendar', handlers: baseHandlers(role, over) }));
    assert.match(h, /<nav class="LC_seg LC_tabs" aria-label="View"><a href="#calendar"[^>]*aria-current="page">Calendar<\/a><a href="#calendar\/notices"[^>]*>Notices <span class="LC_n num">\d+</, role);
    assert.ok(h.indexOf('data-view="bookings"') < h.indexOf('class="cal"') && h.indexOf('class="cal"') < h.indexOf('H_legend') && h.indexOf('H_legend') < h.indexOf('id="agenda"'), role + ': the order of the board');
    assert.equal((h.match(/role="list" aria-label="Next 14 days"/g) || []).length, 1, role); assert.match(h, /Until 17 Oct, 12:00 noon\. [^<]*<\/span><\/span><span class="LC_st LC_inf">Today’s guest</, role); assert.match(h, /2:00 pm, 3 nights\. Direct<\/span><\/span><span class="LC_st LC_inf">Next</, role);
    assert.doesNotMatch(h, /K_view|A_tabs/, role);
    assert.equal(/Stays before 8 Oct<\/span><span class="s">Open the admin dashboard/.test(h), role === 'owner', role + ': the dashboard row is for owner and admin');
  }
  const s = cal(await boot({ role: 'laundry', hash: '#calendar/next', handlers: baseHandlers('laundry', over) })); assert.doesNotMatch(s, /LC_tabs|cal-tab/, 'supplies: no switch, as before');
  assert.match(NEW, /\.cal \.d\.s-booked\.arr\.dep \.n[^{]*\{ color: var\(--A_gfg/, 'the number of a turnover day takes the ink of the half it sits on'); assert.match(NEW, /\.cal \.d \.A_marks \{ top: 4px; right: 4px; bottom: auto; \}/, 'the marks leave the number'); assert.match(NEW, /\.cal \.d \.A_tag \{ top: auto; bottom: 5px;/, '3.11.3: the name sits at the bottom, clear of the date');
});

test('DayAfter: the order of the board for the owner, no money for the cleaner, and every old function on the sheet', async () => {
  const over = { staff_home_v1: () => HOMEWITH([stayRow('Ana Reyes', '2026-10-13', '2026-10-17'), stayRow('Ben Cruz', '2026-10-17', '2026-10-20')], { next_guest: { uid: 'g2', guest_name: 'Ben Cruz', source: 'direct', checkin_date: '2026-10-17', checkout_date: '2026-10-20', nights: 3 } }) };
  const R = { lib: { canRecord: (r) => r === 'owner' || r === 'admin', airbnbBlockMissing: () => ['2026-10-17', '2026-10-18'], runsOf: () => [{ from: '2026-10-17', to: '2026-10-19' }], AIRBNB_URL: 'https://www.airbnb.com/x' }, setHost() {} };
  const o = await boot({ role: 'owner', hash: '#calendar', winInit: (w) => { w.R_Record = R; }, handlers: baseHandlers('owner', over) }); await o.click({ 'data-day': '2026-10-17' }); const b = sheet(o);
  assert.ok(b.indexOf('Turnover day') > 0 && b.indexOf('Ana Reyes leaves') > b.indexOf('Turnover day') && b.indexOf('>Cleaning<') > b.indexOf('Ana Reyes leaves') && b.indexOf('Ben Cruz arrives') > b.indexOf('>Cleaning<'), 'leaves, cleaning, arrives');
  assert.ok(b.indexOf('Not blocked on Airbnb yet') > 0 && b.indexOf('Not blocked on Airbnb yet') < b.indexOf('Turnover day'), 'the Airbnb row first'); assert.match(b, /17 to 19 Oct, 2 nights<[^]*>Open Airbnb<\/a><button class="LC_link" type="button" data-ra="copy" data-rc="Block on Airbnb: 17 to 19 Oct \(2 nights\)">Copy dates</);
  assert.match(b, /12:00 noon to 2:00 pm/); assert.match(b, /class="TC_tl" role="img"/, 'the Out, Clean, In bar is inside Cleaning'); assert.match(b, /data-act="notice-add-open" data-date="2026-10-17"/); assert.match(b, /data-act="dayform-open"/);
  const c = await boot({ role: 'cleaner', hash: '#calendar', winInit: (w) => { w.R_Record = R; }, handlers: baseHandlers('cleaner', over) }); await c.click({ 'data-day': '2026-10-17' });
  assert.match(sheet(c), /Ana Reyes leaves[^]*Ben Cruz arrives/); assert.doesNotMatch(sheet(c), /₱|Paid|Still owed|Deposit|data-rp=|record-open|dayform-open|notice-add-open|booking-edit|Not blocked on Airbnb/, 'the cleaner sees no money and no admin control');
  await o.click({ 'data-day': '2026-10-28' }); const free = sheet(o); assert.match(free, /<b>Free<\/b>/); assert.match(free, /No turnover this day\./); assert.equal((free.match(/btn-primary/g) || []).length, 1, 'one large button'); assert.match(free, /data-act="record-open"[^>]*>Log a booking</);
  const fn = src.slice(src.indexOf('  function daySheet('), src.indexOf('  // ---- D-463 system checks: one entry per finding key')); // the parts that need the payments read
  for (const s of ["LC_kv('Paid'", "LC_kv('Still owed'", "LC_kv('Deposit'", "LC_kv('Guest ID'", 'data-rp="add"', "'Payments and receipts'", "'Edit booking'", 'Set the door code in Cassy', 'Second arrival: ', 'Also held on the calendar', 'data-act="flag-clear"', 'data-act="notice-tell"', 'H_noticeLink(']) assert.ok(fn.includes(s), s);
  assert.match(fn, /var f = main \? LC_payFacts\(main\) : null/); assert.match(src, /function LC_payFacts\(st\) \{ if \(!window\.R_Payments \|\| !H_recOk\(\)/, 'money only where Payments may draw it');
});

test('NoticesAfter: the count, Filter and Add, one list, the sources; the filter ticks narrow it and Clear brings all back; the Telegram way is inside Add', async () => {
  const raw = NOTICES_RAW({ role: 'admin', house: [{ kind: 'finding', id: 'V1:x', title: 'System check', detail: 'Airbnb block runs too long' }, { kind: 'low_stock', id: 'i1', title: 'Towels are low, 4 left', detail: 'Reorder below 6' }] });
  const a = await boot({ role: 'admin', hash: '#calendar/notices', handlers: baseHandlers('admin', { notices_v1: () => ({ error: null, data: raw }) }) }); let h = cal(a); const n = +/<span class="LC_cnt">(\d+) coming up</.exec(h)[1];
  assert.equal((h.match(/<li class="LC_ni">/g) || []).length + (/class="card glass LC_wx"/.test(h) ? 1 : 0), n, 'the count is what the list shows'); assert.equal((h.match(/<ul class="card glass list LC_nl"/g) || []).length, 1);
  for (const s of [/data-act="notice-tell"[^>]*>Tell the guest</, /data-act="notice-cal"[^>]*>Open on calendar</, /data-act="notice-resolve" data-id="V1:x">Mark handled</, /href="#tasks">Go to Tasks</, />Airbnb block runs too long<\/span><span class="s">System check</, /Check the sources<\/h2>/]) assert.match(h, s);
  await a.click({ 'data-act': 'nfilter' }); assert.match(sheet(a), /<h2 class="hd" id="cs-h" tabindex="-1">Filter<\/h2>/); for (const k of ['weather', 'power', 'water', 'house']) assert.match(sheet(a), new RegExp('role="checkbox" aria-checked="false" data-act="lf-tick" data-k="' + k + '"'));
  await a.click({ 'data-act': 'lf-tick', 'data-k': 'power' }); assert.match(sheet(a), /aria-checked="true" data-act="lf-tick" data-k="power"/); assert.match(sheet(a), /data-act="lf-show">Show 1 notice</);
  h = cal(a); assert.match(h, /Showing <b>power<\/b>, 1 notice/); assert.match(h, /LC_badge num" aria-hidden="true">1</); assert.equal((h.match(/<li class="LC_ni">/g) || []).length, 1); assert.doesNotMatch(h, /LC_wx"/);
  await a.click({ 'data-act': 'lf-show' }); await a.click({ 'data-act': 'lf-clear', 'data-kind': 'nfilter' }); assert.doesNotMatch(cal(a), /Showing <b>/); assert.match(cal(a), new RegExp('>' + n + ' coming up<'));
  await a.click({ 'data-act': 'notice-add-open', 'data-date': TODAY }); assert.match(sheet(a), /Saw an advisory from SOCOTECO II or GSCWD\?[^]*Open Cassy OPS/);
  const c = await boot({ role: 'cleaner', hash: '#calendar/notices', handlers: baseHandlers('cleaner', { notices_v1: () => ({ error: null, data: raw }) }) }); h = cal(c); assert.doesNotMatch(h, /notice-add-open|notice-tell|notice-resolve|Towels are low|Airbnb block/);
  await c.click({ 'data-act': 'nfilter' }); assert.doesNotMatch(sheet(c), /data-k="house"/, 'no House kind for the cleaner');
});

test('Tasks: three switches; Blocks the next arrival is a tick in Filter, and a Needs you row still opens on it', async () => {
  const a = await boot({ role: 'admin', hash: '#tasks', handlers: baseHandlers('admin', { tasks_list_v1: tasks([task({ blocks_arrival: true }), task({ id: 't2', title: 'Buy bulbs' })]) }) }), v = () => a.els['v-tasks'].innerHTML;
  assert.equal((v().match(/data-tfilter=/g) || []).length, 3); assert.match(v(), /<div class="LC_seg" role="group" aria-label="Show tasks">/); assert.match(v(), /data-act="tfilter" aria-haspopup="dialog"/); assert.match(v(), /Buy bulbs/);
  await a.click({ 'data-act': 'attn-tasks', 'data-filter': 'blocks' }); a.location.hash = '#tasks'; await a.click({ 'data-act': 'tfilter' }); assert.match(sheet(a), /aria-checked="true" data-act="lf-tick" data-k="blocks"/);
  await a.click({ 'data-act': 'lf-tick', 'data-k': 'blocks' }); await a.click({ 'data-act': 'lf-tick', 'data-k': 'blocks' }); assert.doesNotMatch(v(), /Buy bulbs/); assert.match(v(), /Showing <b>blocks the next arrival<\/b>, 1 task</);
  await a.click({ 'data-tfilter': 'mine' }); assert.match(v(), /Buy bulbs/, 'a switch starts clean, as the chips did');
});

test('one switch style on Reports, Pay and expenses and Cassy; no other endless loop than loading, weather and the rabbit; the new CSS keeps the house rules', () => {
  for (const s of ['class="LC_seg R5_seg" role="tablist"', 'class="LC_seg R6_seg" role="group"', 'class="LC_seg RP_seg" role="group"']) assert.ok(src.includes(s), s);
  for (const line of css.split('\n').filter((l) => /infinite/.test(l))) assert.match(line, /\.skel|PTR_|H_bar|\.runbar|C_reading|S7_wash/, line.slice(0, 80));
  for (const k of ['US_ring', 'P_ping', 'TC_nowp']) assert.match(css, new RegExp('animation: ' + k + ' [^;]* 3;'), k);
  assert.doesNotMatch(read('unlock/U_unlock.css'), /infinite/);
  const body = NEW.replace(/\/\*[^]*?\*\//g, ''); assert.ok(body.length > 2000); assert.doesNotMatch(body, /#[0-9a-fA-F]{3,8}\b|rgba?\(|nowrap|font-size: ?\d|\u2014/);
  for (const m of body.matchAll(/gap: ([^;]+);/g)) for (const v of m[1].split(' ')) assert.ok(['0', '4px', '8px', '12px', '16px', '24px'].includes(v), 'gap ' + m[1]);
  for (const s of src.split('\n').filter((l) => /LC_|3\.11\.0/.test(l))) assert.ok(!s.includes('\u2014'), s.slice(0, 80));
});
