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
