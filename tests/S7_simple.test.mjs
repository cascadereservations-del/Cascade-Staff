// 3.7.0 (Round 7 boards Today, Laundry, Supplies, States): the simpler staff (cleaner) and laundry Today, the fun progress bar (CS.RB_*),
// Contact admin (S7_contactOpen), and no typed person names. The clock is frozen by the harness (2026-10-15 12:30 Manila).
import test from 'node:test';
import assert from 'node:assert/strict';
import { CS, read, boot, baseHandlers, HOMEWITH, stayRow, TODAY } from './_a_harness.mjs';

// ---------------------------------------------------------------------------------------------- 1. the fun bar, pure
test('RB_state: the percent, rabbit or turtle, umbrella, hat or nothing, and the words', () => {
  assert.deepEqual(CS.RB_state({ done: 3, total: 9 }), { pct: 33, runner: 'rabbit', gear: '', rain: false, sun: false, late: false, text: '3 of 9' });
  assert.equal(CS.RB_state({ done: 12, total: 9 }).pct, 100, 'never past the flag');
  assert.equal(CS.RB_state({ done: 0, total: 0 }).text, 'Not started'); assert.equal(CS.RB_state({ done: 1, total: 0 }).text, 'All done');
  assert.equal(CS.RB_state({ done: 1, total: 4, late: true }).runner, 'turtle');
  // rain: the same forecast says rain likely (50 percent or more, or a rain code); hat: 33 C or more and no rain
  assert.equal(CS.RB_state({ wx: { pct: 50 } }).gear, 'umbrella'); assert.equal(CS.RB_state({ wx: { pct: 49 } }).gear, '');
  assert.equal(CS.RB_state({ wx: { rain: true } }).gear, 'umbrella'); assert.equal(CS.RB_state({ wx: { code: 61 } }).gear, 'umbrella'); assert.equal(CS.RB_state({ wx: { code: 95 } }).gear, 'umbrella');
  assert.equal(CS.RB_state({ wx: { code: 3 } }).gear, '');
  assert.equal(CS.RB_state({ wx: { hi: 33 } }).gear, 'hat'); assert.equal(CS.RB_state({ wx: { hi: 32.9 } }).gear, '');
  assert.equal(CS.RB_state({ wx: { hi: 35, pct: 70 } }).gear, 'umbrella', 'rain wins over heat');
  assert.equal(CS.RB_RAIN_PCT, 50); assert.equal(CS.RB_HOT_C, 33); assert.equal(CS.RB_LATE_MIN, 180);
});

test('RB_late: late only on the day, unfinished, and more than 3 hours after departure; an approved late check-out moves departure, so it never makes her late', () => {
  const day = { finished: false, day: TODAY, today: TODAY };
  assert.equal(CS.RB_late(Object.assign({ outMin: 720, nowMin: 900 }, day)), false, 'noon out, 3 pm now: on time');
  assert.equal(CS.RB_late(Object.assign({ outMin: 720, nowMin: 901 }, day)), true, 'one minute past noon + 3 hours');
  assert.equal(CS.RB_late(Object.assign({ outMin: 840, nowMin: 901 }, day)), false, 'late check-out at 2 pm: the clock starts at 2 pm');
  assert.equal(CS.RB_late({ finished: true, day: TODAY, today: TODAY, outMin: 720, nowMin: 1200 }), false, 'finished is never late');
  assert.equal(CS.RB_late({ finished: false, day: '2026-10-14', today: TODAY, outMin: 720, nowMin: 1200 }), false, 'not today');
});

test('RB_html: a labelled progressbar with the track, the fill and its sheen, the flag, the runner and the weather', () => {
  const h = CS.RB_html(CS.RB_state({ done: 2, total: 4, wx: { pct: 80 } }), 'Items packed');
  assert.match(h, /^<div class="runbar rain" role="progressbar" aria-label="Items packed" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50" aria-valuetext="2 of 4">/);
  assert.match(h, /<span class="drops" aria-hidden="true">(<i><\/i>){6}<\/span>/); assert.match(h, /<i class="rfill" style="width:50%"><i class="sheen"><\/i><\/i>/);
  assert.match(h, /<span class="flag" aria-hidden="true">🏁<\/span>/); assert.match(h, /<span class="dust">(<i><\/i>){3}<\/span><span class="rb">🐇<\/span><span class="gear">☂️<\/span>/);
  const late = CS.RB_html(CS.RB_state({ done: 1, total: 4, late: true, wx: { hi: 34 } }), 'Cleaning report');
  assert.match(late, /class="runbar late sun"/); assert.match(late, /aria-valuetext="1 of 4, running late"/); assert.match(late, /<span class="rb">🐢<\/span><span class="gear">👒<\/span>/); assert.doesNotMatch(late, /dust/);
  const css = read('styles.css'), b = css.slice(css.indexOf('/* ---- 3.7.0'), css.indexOf('/* B4 notices'));
  assert.match(b, /@media \(prefers-reduced-motion: reduce\) \{[^@]*\.runbar \.sheen, \.runbar \.dust, \.runbar \.drops \{ display: none; \}[^@]*\.runbar \.rb, \.runbar \.gear \{ animation: none; \}/, 'all motion off under reduced motion');
  assert.doesNotMatch(b, /font-size:\s*[\d.]+px|#[0-9a-fA-F]{3,8}\b|rgba?\(/, 'tokens only, no px type');
  for (const m of b.matchAll(/min-height: (\d+)px/g)) assert.ok(+m[1] >= 32, m[0]);
});

// ---------------------------------------------------------------------------------------------- 2. the Today screens
const ben = { uid: 'g-ben', guest_name: 'Ben Cruz', source: 'direct', checkin_date: TODAY, checkout_date: '2026-10-18', nights: 3 };
const turnover = () => HOMEWITH([stayRow('Ana Reyes', '2026-10-12', TODAY), stayRow('Ben Cruz', TODAY, '2026-10-18')], { next_guest: ben });
const homeOf = async (role, more) => (await boot({ role, hash: '#home', handlers: baseHandlers(role, Object.assign({ staff_home_v1: turnover }, more || {})) })).els['v-home'].innerHTML;
const HIDDEN = /Cassy · OPS|Open Cassy on ChatGPT|Cassy reply|>Templates<|href="#limited"|href="#inbox"|id="T_tiers"|id="T_bills"|Updated [^<]*· v\d+\.\d+\.\d+|<span class="t">Weather<\/span>|Start or continue today|H_wxstrip|aria-label="Turnover today"/;

test('cleaner Today: weather in the title card, To do today with Start cleaning and the bar, then the guest cards, Get ready, Your pay; none of the hidden rows', async () => {
  const h = await homeOf('cleaner');
  assert.doesNotMatch(h, HIDDEN);
  const i = ['aria-label="To do today"', 'aria-label="Next arrival"', 'data-tc="prep"', 'Need supplies?', 'class="card A_card F_span paycard S7_pay"'].map((s) => h.indexOf(s));
  assert.ok(i.every((x, k) => x > 0 && (k === 0 || x > i[k - 1])), 'order (3.11.21 mockup: To do, the guest, what they need, supplies, pay): ' + i);
  assert.match(h, /<h2 class="S7_h">Clean for Ben<\/h2><p class="S7_sub num">Ana leaves at noon · Ben arrives at 2\spm<\/p>/);
  assert.match(h, /2 hours to clean/); assert.match(h, /aria-label="Cleaning report"/); assert.doesNotMatch(h, /<details class="hownote">/); /* 3.9.3 (board R6Staff): the rabbit stays, its fold is switched off */
  assert.equal((h.match(/data-primary="start-cleaning"/g) || []).length, 1); assert.match(h, /<a class="btn btn-secondary btn-block S7_rbtn" href="https:\/\/[^"]+" target="_blank" rel="noopener">/);
  assert.match(h, /<details class="card A_card F_span paycard S7_pay"><summary class="rowi"[^>]*>/, '3.11.21: Your pay is closed until tapped');
  assert.doesNotMatch(h, /V7_bar/, 'no second Mark room ready bar');
});

test('laundry Today: alerts now shown, To do above the next-guest card, the packing list open, the bar on the packed count, Mark ready and tell the cleaner', async () => {
  const h = await homeOf('laundry');
  assert.doesNotMatch(h, HIDDEN); assert.doesNotMatch(h, /S7_pay|Start cleaning/);
  assert.ok(h.indexOf('aria-label="To do today"') > 0 && h.indexOf('aria-label="To do today"') < h.indexOf('aria-label="Next arrival"'));
  assert.match(h, /aria-label="Items packed"/); assert.match(h, /data-act="rc-ready" data-stay="[^"]+" data-v="1">Mark ready and tell the cleaning team<\/button>/); // 3.9.0: no name registered, the team word
  assert.match(h, /The cleaning team cleans at noon · Ben arrives at 2\spm/);
  assert.match(read('app.js'), /function S7_staffBody\(\) \{[^]*?A_utilBar\(\)/, 'water and power alerts for laundry too');
});

const sheetOf = async (over) => { const app = await boot({ role: 'cleaner', hash: '#home', handlers: baseHandlers('cleaner', Object.assign({ staff_home_v1: turnover }, over)) }); await app.click({ 'data-act': 'ireq-open' }); return app.els['cs-body'].innerHTML; };

test('names come from the registered accounts: the cleaner, supplies and admin by role; none typed', async () => {
  const rows = { error: null, data: { staff: [{ user_id: 'a', role: 'cleaner', label: 'Rosa Diaz' }, { user_id: 'b', role: 'laundry', label: 'Lena Ong' }, { user_id: 'c', role: 'owner', label: 'Oscar Lee' }] } };
  const v2 = () => ({ error: null, data: { ok: true, people: [{ user_id: 'a', role: 'cleaner', display_name: 'Rosa Diaz' }, { user_id: 'b', role: 'supplies', display_name: 'Lena Ong' }, { user_id: 'c', role: 'owner', display_name: 'Oscar Lee' }] } });
  for (const r of ['laundry', 'supplies']) { const l = await homeOf(r, { staff_names_v2: v2 }); assert.match(l, />Mark ready and tell Rosa<\/button>/, r); assert.match(l, /Rosa cleans at noon/, r); }
  assert.match(await sheetOf({ staff_names_v2: v2 }), /Goes to Lena\./); // 3.11.21: the name alone, on the sheet that sends
  assert.deepEqual(CS.S7_names(rows.data.staff), { staff: 'Rosa', supplies: 'Lena', admin: 'Oscar', owner: 'Oscar', finance: null, needs: [] });
  assert.equal(CS.S7_who(null, 'staff'), 'the cleaning team'); assert.equal(CS.S7_who(null, 'supplies'), 'the supplies team'); assert.equal(CS.S7_who(null, 'laundry'), 'the supplies team'); assert.equal(CS.S7_who(null, 'admin'), 'the admin');
  assert.match(await sheetOf({ task_assignees_v1: () => rows }), /Goes to the supplies team\./, 'staff never read task_assignees_v1 (owner and admin only)');
});

test('admin Today keeps every row the staff Today hides', async () => {
  const h = await homeOf('admin');
  for (const re of [/id="slot-inbox"/, /Updated [^<]*· v\d+\.\d+\.\d+/, /id="US_card"/, /id="NY_card"/]) assert.match(h, re);
  assert.doesNotMatch(h, /aria-label="Turnover today"/, '3.8.3: the board AdminToday has no Turnover card');
  // 3.8.0 (admin revamp): Cassy reply and the tier guide moved to More (Guests and bookings; Guides and Cassy)
  assert.doesNotMatch(h, /id="T_tiers"|H_wxstrip/); const more = (await boot({ role: 'admin', hash: '#more', handlers: baseHandlers('admin') })).els['v-more'].innerHTML;
  assert.match(more, /href="#reply"/); assert.match(more, /href="#help"/); /* 3.10.0 (board R6MHelp): the tier guide is on the Help page */
  assert.doesNotMatch(h, /S7_todo|S7_pay|S7_ready|data-act="contact-open"/);
});

test('no typed person names in app.js, lib.js or index.html outside comments', () => {
  const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '').split('\n').map((l) => l.replace(/(^|[^:'"])\/\/.*$/, '$1')).join('\n');
  for (const f of ['app.js', 'lib.js', 'index.html']) assert.doesNotMatch(strip(read(f)), /Honey|Saning|Marifel|Lloyd/, f);
});

// ---------------------------------------------------------------------------------------------- 3. Contact admin
test('Contact admin: only the ways that have data; never a link that is not tel, Messenger or an app route', async () => {
  assert.deepEqual(CS.S7_contactOptions({ name: 'Ann', phone: '0917 123 4567', messenger: 'https://m.me/x' }).map((o) => o.kind), ['call', 'fb']);
  assert.deepEqual(CS.S7_contactOptions({ name: 'Ann', phone: '0917 123 4567' }), [{ kind: 'call', label: 'Call Ann', href: 'tel:09171234567' }]);
  assert.deepEqual(CS.S7_contactOptions({ phone: '12', messenger: 'javascript:alert(1)', msgHref: 'https://x' }), [], 'too short a number, an unsafe link and an outside route are all left out');
  assert.deepEqual(CS.S7_contactOptions({ msgHref: '#limited' }).map((o) => o.label), ['Message in app']);
  assert.doesNotMatch(await homeOf('cleaner'), /data-act="contact-open"/, 'no contact data: no button');
  const demo = await boot({ role: 'cleaner', hash: '#more', demo: true, handlers: baseHandlers('cleaner') });
  assert.match(demo.els['v-more'].innerHTML, /data-act="contact-open"[^>]*>[^]*?Contact admin<\/span>/); // 3.8.3: Contact admin is a More row, not a Today button
  await demo.click({ 'data-act': 'contact-open' });
  const b = demo.els['cs-body'].innerHTML;
  assert.match(b, /<h2 class="ttl" id="cs-h" tabindex="-1">Contact admin<\/h2>/); assert.match(b, /href="tel:09000000000"/); assert.doesNotMatch(b, /Messenger|Message in app/, 'only what has data');
});

test('3.8.1: the cleaner bar reads the checklist count on the same phone; today only, sane numbers', () => {
  assert.deepEqual(CS.S7_rbLocal(JSON.stringify({ done: 4, total: 9, day: '2026-12-19' }), '2026-12-19'), { step: 4, of: 9 });
  assert.deepEqual(CS.S7_rbLocal({ done: 4, total: 9, day: '2026-12-18' }, '2026-12-19'), { step: 0, of: 9 }, 'yesterday counts as not started');
  assert.equal(CS.S7_rbLocal('{bad', '2026-12-19'), null); assert.equal(CS.S7_rbLocal({ done: 10, total: 9 }, 'x'), null); assert.equal(CS.S7_rbLocal({ done: 1, total: 0 }, 'x'), null);
  assert.match(read('checklist/index.html'), /localStorage\.setItem\('cs_rb_progress_v1'/); assert.match(read('app.js'), /state\.progress\.active \|\| S7_localPr\(\)/);
});

test('3.8.1: companions never repeat the guest, first names with adult or child, a title stays with its name', () => {
  const g = { guest_name: 'Raymond Dardo', companions: [{ name: 'Raymond Dardo', age_group: 'adult' }, { name: 'Nica Dardo', age_group: 'adult' }, { name: 'Leo', age_group: 'child' }, { name: 'Nica' }] };
  assert.deepEqual(CS.S7_with(g), [{ name: 'Nica', age: 'adult' }, { name: 'Leo', age: 'child' }]);
  assert.deepEqual(CS.S7_with({ guest_name: 'Ann' }), []);
  assert.deepEqual(CS.S7_names([{ role: 'laundry', label: 'Mama Ana Cruz' }, { role: 'cleaner', label: 'Bea Cruz' }]), { staff: 'Bea', supplies: 'Mama Ana', admin: null, owner: null, finance: null, needs: [] }); // 3.9.0: owner and finance keys; laundry is supplies
});

test('3.8.1: staff Today layout fixes (board Today): Report a problem beside Need supplies?, no empty Notices, centred links, face circle', () => {
  const app = read('app.js'), css = read('styles.css'), body = /function S7_staffBody\(\) \{[^]*?\n  \}/.exec(app)[0];
  assert.doesNotMatch(body, /A_noticesCard\(\)|S7_notices|S7_inv|S7_shortcuts|S7_contactBtn|A_suppliesCard|slot-paid-notice|slot-owed/, '3.8.3 (board): Notices, Inventory, Shortcuts, Guides, Contact admin, the supplies reminder and the thanks cards left Today'); assert.match(app, /id: 'staffx'[^]{0,1500}?Notices[^]*?#stock[^]*?Contact admin/, 'More: From the house keeps Notices, Inventory and Contact admin');
  assert.match(app, /data-act="prob-open" aria-haspopup="dialog">' \+ ICON\('alert', 's16'\) \+ 'Report a problem<\/button>/); assert.match(app, /sb\.functions\.invoke\('report-problem'/, '3.10.0 (board R6MProblem): in the app; Send saves it for Needs you and the team group'); assert.match(app, /tgA\(LINKS\.tgOps, ICON\('send', 's16'\) \+ 'Copy and open the team group'/, 'when the server cannot take it, the team Telegram group as before');
  assert.match(css, /\.S7_link \{ align-self: center;[^}]*text-decoration: none/); assert.match(css, /\.S7_faces > \.T_face\[data-facepx\] \{ width: 56px; height: 56px; border-radius: 50%/);
  assert.match(css, /#v-home \.S7_twx \{ margin-top: 0;/); assert.match(css, /details\.paycard:not\(\[open\]\) > summary \{ border-bottom: 0; \}/);
});

test('3.9.0: the cleaner and supplies get names from staff_names_v2 (supplies, else the old laundry key); staff_names_v1 is never asked; title stays with the name', async () => {
  const v2 = (key) => () => ({ error: null, data: { ok: true, people: [], by_role: Object.assign({ owner: [], admin: ['Dana Admin'], finance: [], inspector: [], cleaner: ['Rosa Diaz'], maintenance: [] }, { [key]: ['Mama Ana Cruz'] }) } });
  const denied = () => ({ error: { code: '42501', message: 'manage_operations denied' }, data: null });
  for (const key of ['supplies', 'laundry']) {
    const app = await boot({ role: 'cleaner', hash: '#home', handlers: baseHandlers('cleaner', { staff_home_v1: turnover, staff_names_v2: v2(key), task_assignees_v1: denied }) });
    await app.click({ 'data-act': 'ireq-open' });
    assert.match(app.els['cs-body'].innerHTML, /Goes to Mama Ana\./, key);
    assert.ok(!app.calls.some((x) => x[0] === 'staff_names_v1'), key + ': staff_names_v1 never existed on the server, 3.9.0 never asks for it');
  }
  const l = await homeOf('supplies', { staff_names_v2: v2('supplies'), task_assignees_v1: denied });
  assert.match(l, />Mark ready and tell Rosa<\/button>/);
  assert.match(await sheetOf({ task_assignees_v1: denied }), /Goes to the supplies team\./, 'before the database release: the team word, never a role word or a typed name');
  const app = read('app.js');
  for (const w of ["'Tell laundry: '", "'Packed by laundry'", "'Set out by the cleaner'", "toast('Laundry is told.')", "? 'the cleaner' : 'laundry'", "'staff_names_v1'"]) assert.ok(!app.includes(w), 'role word typed on a staff screen, or the old names read: ' + w);
});
