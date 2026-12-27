// 3.11.21, release R1 of the app refinements: the pure pickers, and the two behaviours a screen must keep.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CS, boot, baseHandlers, HOMEWITH, stayRow } from './_a_harness.mjs';

test('room ready status: wait, late, soon, due, done', () => {
  const o = (x) => Object.assign({ done: false, out: false, left: false, arrives: true, nowMin: 600, outM: 720, inM: 840 }, x);
  assert.equal(CS.S7_roomState(o({ done: true })), 'done');
  assert.equal(CS.S7_roomState(o({ out: true })), 'wait');
  assert.equal(CS.S7_roomState(o({ out: true, left: true })), 'due');
  assert.equal(CS.S7_roomState(o({ nowMin: 810 })), 'soon');
  assert.equal(CS.S7_roomState(o({ nowMin: 840 })), 'late');
  assert.equal(CS.S7_roomState(o({})), 'due');
});

test('room note follows lock_writes; it never says a code starts now', () => {
  const o = (writes, x) => CS.S7_roomNote(Object.assign({ writes, arrives: true, out: false, nowMin: 600, outM: 720, inM: 840, outW: '12:00 pm', inW: '2:00 pm', first: 'Sam' }, x));
  assert.match(o(true), /starts in about 5 minutes\. If you do not mark it, the code starts at 2:00 pm\./);
  assert.match(o(true, { out: true }), /waits for the check-out time, 12:00 pm\./);
  for (const w of [false, undefined]) { assert.equal(o(w), 'Admin sees it on Today.'); assert.equal(o(w, { out: true }), 'Admin sees it on Today.'); }
  for (const w of [true, false, undefined]) assert.doesNotMatch(o(w), /starts now/);
});

test('copied text: heading, items with a count above one, then the note', () => {
  assert.equal(CS.S7_copyText('Sam', 'today 2:00 pm', [{ name: 'Towel', qty: 2 }, { name: 'Soap', qty: 1 }, { name: '' }], ' Extra pillow '), 'For Sam, arrives today 2:00 pm:\n- Towel x2\n- Soap\nExtra pillow');
  assert.equal(CS.S7_copyText('Sam', 'today', [], ''), 'For Sam, arrives today:');
});

test('door code tab: in house and next 30 days, no code first, then by arrival, with the count', () => {
  const r = (uid, checkin, checkout, needs) => ({ uid, checkin, checkout, needs });
  const s = CS.S7_doorRows([r('late', '2026-10-20', '2026-10-22'), r('house', '2026-10-14', '2026-10-16'), r('gone', '2026-10-10', '2026-10-14'), r('far', '2026-11-15', '2026-11-16', true), r('none', '2026-11-14', '2026-11-15', true), r('', '2026-10-16', '2026-10-17', true)], '2026-10-15');
  assert.deepEqual(s.list.map((x) => x.uid), ['none', 'house', 'late']);
  assert.equal(s.needs, 1);
  const d = (uid, outM, out) => ({ uid, checkin: '2026-10-14', checkout: '2026-10-15', outM, out, needs: true });
  assert.deepEqual(CS.S7_doorRows([d('gone', 720), d('later', 840), d('marked', 840, true)], '2026-10-15', 750).list.map((x) => x.uid), ['later']);
});

test('Undo stops the remove; without Undo it runs once, also when flushed', () => {
  let run = 0, timer = null;
  const make = () => CS.undoable(() => run++, 10000, (f) => (timer = f), () => { timer = null; });
  const a = make(); assert.equal(a.undo(), true); assert.equal(timer, null); a.flush(); assert.equal(run, 0);
  const b = make(); timer(); b.flush(); assert.equal(run, 1); assert.equal(b.undo(), false);
  const c = make(); c.flush(); assert.equal(run, 2); assert.equal(timer, null);
});

test('Your pay is closed until the person opens it', async () => {
  const cal = [stayRow('Sample Guest', '2026-10-16', '2026-10-18', { uid: 'u-next' })];
  const a = await boot({ role: 'cleaner', hash: '#home', handlers: baseHandlers('cleaner', { staff_home_v1: () => HOMEWITH(cal) }) });
  const h = a.els['v-home'].innerHTML;
  assert.match(h, /<details class="card A_card F_span paycard S7_pay">/);
});

test('the Door code tab lists a confirmed stay from the calendar rows', async () => {
  const rows = [stayRow('Sam Sample', '2026-10-14', '2026-10-17', { uid: 'stay-1' }), stayRow('Rita Sample', '2026-10-20', '2026-10-22', { uid: 'stay-2' })];
  let win; const D = { init() {}, rows: () => [], stay() {}, guest: () => 'view', lib: { get: () => ({ d: { code: '', required: true } }) } };
  const app = await boot({ role: 'owner', hash: '#home', winInit: (w) => { win = w; w.DC_Door = D; }, handlers: baseHandlers('owner', { staff_home_v1: () => HOMEWITH(rows) }) });
  const host = {}; win.N_DOORS.mount(host); await app.flush();
  assert.match(host.innerHTML, /2 confirmed guests have no door code[^]*>Sam<[^]*>Rita</);
});

const PGID = '0a1b2c3d-0000-4000-8000-000000000001', PCID = '0a1b2c3d-0000-4000-8000-0000000000c1';
async function photoApp() {
  const timers = [];
  const rows = [stayRow('Sam Sample', '2026-10-14', '2026-10-17', { uid: 'stay-1' })];
  const guest = { uid: 'stay-1', guest_id: PGID, guest_name: 'Sam Sample', checkin_date: '2026-10-14', checkout_date: '2026-10-17', id_photo_path: PCID + '/a.jpg' };
  const app = await boot({ role: 'owner', hash: '#home', handlers: baseHandlers('owner', { staff_home_v1: () => HOMEWITH(rows, { current_guest: guest }), list_guest_companions_v1: () => ({ error: null, data: [{ id: PCID, name: 'Sam Sample', id_photo_path: PCID + '/a.jpg' }] }) }),
    fnHandlers: { 'staff-guest-details': () => ({ error: null, data: { ok: true } }) },
    ctxExtra: { setTimeout: (f, ms) => { if (ms === 10000) { const t = { f }; timers.push(t); return t; } return setTimeout(f, ms > 1000 ? 0 : ms).unref(); }, clearTimeout: (t) => { if (t && t.f) t.f = null; else clearTimeout(t); } } });
  const removes = () => app.calls.filter((c) => c[0] === 'fn:staff-guest-details' && c[1].action === 'remove_id').length;
  const open = async () => { await app.click({ 'data-act': 'ph-open', 'data-stay': 'stay-1' }); await app.flush(); };
  const remove = async () => { await open(); await app.click({ 'data-act': 'ph-remove' }); await app.flush(); };
  const fire = async () => { for (const t of timers) if (t.f) { const f = t.f; t.f = null; f(); } await app.flush(); };
  return { app, open, remove, fire, removes };
}

test('a held photo remove is cancelled by a replace of the same person', async () => {
  const p = await photoApp(); await p.remove(); await p.open();
  for (const fn of p.app.listeners.change) fn({ target: { id: 'ph-file', files: [{}], getAttribute: () => null } });
  await p.app.flush(); await p.fire();
  assert.equal(p.removes(), 0);
});

test('remove twice for one person sends one call', async () => {
  const p = await photoApp(); await p.remove(); await p.remove(); await p.fire();
  assert.equal(p.removes(), 1);
});

test('sign-out drops a held remove and says so', async () => {
  const p = await photoApp(); await p.remove(); await p.app.click({ 'data-act': 'signout' }); await p.app.flush(); await p.fire();
  assert.equal(p.removes(), 0);
  assert.match(p.app.els['si-err'].innerHTML, /ID photo was not removed/);
});
