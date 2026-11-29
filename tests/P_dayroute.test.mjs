// 3.4.65 integration: #calendar/<date> opens that day's sheet, and a guest name in Payments makes Back return to the day.
import test from 'node:test';
import assert from 'node:assert/strict';
import { boot, HOMEWITH, baseHandlers, stayRow } from './_a_harness.mjs';

const H = (role) => baseHandlers(role, { staff_home_v1: () => HOMEWITH([stayRow('Ana', '2026-10-14', '2026-10-17')]) });
const hop = async (app, h) => { app.location.hash = h; for (const f of app.winListeners.hashchange || []) f(); await app.flush(); };
const open = (app) => !!app.els['cal-sheet'] && app.els['cal-sheet'].getAttribute('aria-hidden') === 'false'; // never drawn = closed
const nameClick = async (app) => { const a = { getAttribute: (n) => (n === 'class' ? 'RP_idname' : n === 'href' ? '#guests/33333333-4444-4555-8666-777777777777' : null) };
  for (const fn of app.listeners.click || []) fn({ target: { closest: (s) => (s === 'a.RP_idname' ? a : null) } }); await app.flush(); };

test('day route: #calendar/<date> opens the day sheet and the address goes back to #calendar', async () => {
  const app = await boot({ role: 'admin', hash: '#calendar/2026-10-16', handlers: H('admin') });
  assert.equal(open(app), true, 'the day sheet is open');
  assert.equal(app.location.hash, '#calendar');
  await hop(app, '#calendar/2026-10-16'); assert.equal(open(app), true, 'arriving from another hash also opens it');
});

test('day route: a malformed date or a laundry user gets no day sheet', async () => {
  const bad = await boot({ role: 'admin', hash: '#calendar/2026-10-1x', handlers: H('admin') });
  assert.equal(open(bad), false);
  const ln = await boot({ role: 'laundry', hash: '#calendar/2026-10-16', handlers: H('laundry') });
  assert.equal(open(ln), false, 'laundry has Today and Inventory only'); assert.equal(ln.location.hash, '#home');
});

test('Back from the guest card: a guest-name tap in an open day sheet turns this entry into #calendar/<date>', async () => {
  const app = await boot({ role: 'admin', hash: '#calendar', handlers: H('admin') });
  await app.click({ 'data-day': '2026-10-16' }); assert.equal(open(app), true);
  await nameClick(app); assert.equal(app.location.hash, '#calendar/2026-10-16', 'the entry Back returns to');
  await hop(app, '#guests/33333333-4444-4555-8666-777777777777'); assert.equal(open(app), false, 'the guest card replaces the sheet');
  await hop(app, '#calendar/2026-10-16'); assert.equal(open(app), true, 'Back reopens the day sheet');
});

test('Back hook: other clicks in a day sheet, and a name tap with no day sheet, leave the address alone', async () => {
  const app = await boot({ role: 'admin', hash: '#calendar', handlers: H('admin') });
  await nameClick(app); assert.equal(app.location.hash, '#calendar', 'no sheet open');
  await app.click({ 'data-day': '2026-10-16' }); await app.click({ 'data-act': 'noop-x' });
  assert.equal(app.location.hash, '#calendar', 'an ordinary button is not a guest link');
});

// Opus audit fix round (F1 to F3)
const monthShown = (app) => (/(January|February|March|April|May|June|July|August|September|October|November|December) 2026/.exec(app.els['v-calendar'] ? app.els['v-calendar'].innerHTML : '') || [])[1];
test('F1: a past stay within a year moves the calendar to its month; one older than a year stays on this month', async () => {
  const app = await boot({ role: 'admin', hash: '#calendar', handlers: H('admin') });
  await hop(app, '#calendar/2026-07-14'); assert.equal(monthShown(app), 'July', 'three months back is offered (H_monthOk)'); assert.equal(open(app), true);
  const old = await boot({ role: 'admin', hash: '#calendar', handlers: H('admin') });
  await hop(old, '#calendar/2025-08-01'); assert.equal(monthShown(old), 'October', 'past a year back the grid does not move');
});
test('F3: a cold start on #calendar/<date> lands on that month once the first load is in', async () => {
  const app = await boot({ role: 'admin', hash: '#calendar/2026-08-20', handlers: H('admin') });
  assert.equal(monthShown(app), 'August'); assert.equal(open(app), true);
});
test('F2: a modifier-click on the guest name (new tab) leaves this tab address alone', async () => {
  const app = await boot({ role: 'admin', hash: '#calendar', handlers: H('admin') });
  await app.click({ 'data-day': '2026-10-16' });
  const a = { getAttribute: (n) => (n === 'class' ? 'RP_idname' : null) };
  for (const k of ['ctrlKey', 'metaKey', 'shiftKey']) for (const fn of app.listeners.click || []) fn({ [k]: true, target: { closest: (s) => (s === 'a.RP_idname' ? a : null) } });
  await app.flush(); assert.equal(app.location.hash, '#calendar');
});
test('N1: a cold-start day link left for another screen before the first load does not move the calendar later', async () => {
  let release; const gate = new Promise((r) => { release = r; });
  const base = H('admin'), slow = Object.assign({}, base, { staff_home_v1: async () => { await gate; return base.staff_home_v1(); } });
  const app = await boot({ role: 'admin', hash: '#calendar/2026-08-20', handlers: slow });
  await hop(app, '#tasks'); release(); await app.flush();
  await hop(app, '#calendar'); assert.equal(monthShown(app), 'October', 'the old day link is forgotten');
});
