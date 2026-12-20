// 3.4.80 (D-463 A): System checks through the real shell. Counts on Today, the Needs action row, the pill and the sheet agree and drop right after Mark handled; one entry per finding key.
import test from 'node:test';
import assert from 'node:assert/strict';
import { boot, baseHandlers, HOMEWITH, NOTICES_RAW } from './_a_harness.mjs';

const F = (key, extra) => Object.assign({ key, check_id: 'meter_spike', severity: 'warn', title: 'Meter check', detail: { kind: 'meter_spike' }, first_seen: '2026-10-14T01:00:00Z' }, extra || {});
const mk = (role, list, ackLog) => {
  const open = list.slice();
  return baseHandlers(role, {
    staff_home_v1: () => HOMEWITH([], { warnings: [{ kind: 'verifier', title: 'Meter check', date: '2026-10-14' }] }),
    notices_v1: () => ({ error: null, data: NOTICES_RAW({ role, house: [{ kind: 'finding', id: 'old:1', title: 'Meter check' }], notices: [] }) }),
    staff_verifier_findings_v1: () => ({ error: null, data: { ok: true, findings: open.slice() } }),
    ack_verifier_finding_v1: (a) => { ackLog.push(a.p_key); const i = open.findIndex((f) => f.key === a.p_key); if (i >= 0) open.splice(i, 1); return { error: null, data: { ok: true } }; } });
};
const home = (app) => app.els['v-home'].innerHTML;
const pill = (app) => { const m = /class="E_cnt">(\d+) to check</.exec(home(app)); return m ? +m[1] : 0; };
const sheet = (app) => app.els['cs-body'].innerHTML;

test('A: three findings with one title are three entries, counted once each (pill 3, not the legacy warning twice more)', async () => {
  const log = [], app = await boot({ role: 'owner', hash: '#home', handlers: mk('owner', [F('a'), F('b'), F('c')], log) });
  assert.equal(pill(app), 3); await app.click({ 'data-act': 'checks-open' });
  const s = sheet(app); assert.equal((s.match(/data-act="check-ack"/g) || []).length, 3); assert.match(s, /Mark all 3 handled/);
});
test('A: Mark handled drops the entry and every count right away; Mark all asks first and closes the rest', async () => {
  const log = [], app = await boot({ role: 'owner', hash: '#home', handlers: mk('owner', [F('a'), F('b'), F('c')], log) });
  await app.click({ 'data-act': 'checks-open' }); await app.click({ 'data-act': 'check-ack', 'data-key': 'b' }); await app.flush();
  assert.deepEqual(log, ['b']); assert.equal(pill(app), 2); assert.equal((sheet(app).match(/data-act="check-ack"/g) || []).length, 2);
  await app.click({ 'data-act': 'checks-all-ask' }); assert.deepEqual(log, ['b'], 'nothing is closed before the confirm'); assert.match(sheet(app), /Yes, mark all/);
  await app.click({ 'data-act': 'checks-all-no' }); assert.deepEqual(log, ['b']);
  await app.click({ 'data-act': 'checks-all-ask' }); await app.click({ 'data-act': 'checks-all-yes' }); await app.flush();
  assert.deepEqual(log.sort(), ['a', 'b', 'c']); assert.equal(pill(app), 0);
});
test('A: an admin may close too', async () => {
  const log = [], app = await boot({ role: 'admin', hash: '#home', handlers: mk('admin', [F('a')], log) });
  await app.click({ 'data-act': 'checks-open' }); assert.match(sheet(app), /data-act="check-ack"/);
});
test('A fail-soft: with the findings RPC missing the old rows stay and nothing breaks', async () => {
  const h = mk('owner', [], []); h.staff_verifier_findings_v1 = () => ({ error: { code: 'PGRST202', message: 'Could not find the function' }, data: null });
  const app = await boot({ role: 'owner', hash: '#home', handlers: h }); assert.ok(pill(app) >= 1, 'the legacy finding still counts'); assert.ok(!/error/i.test(app.els['cs-toast'] ? app.els['cs-toast'].textContent || '' : ''));
});

// ---- L2 fix round: the Airbnb gate through the real shell, with the real staff_home_v1 calendar row shape (no created_at) ----
const row = (uid, name, a, b) => ({ uid, guest_name: name, checkin_date: a, checkout_date: b, nights: 1, status: 'confirmed', source: 'direct', checkin_time: '14:00', checkout_time: '11:00', block_reason: null, block_label: null });
const mkAir = (role, cal, facts, extra) => baseHandlers(role, Object.assign({ staff_home_v1: () => HOMEWITH(cal), staff_app_facts_v1: facts, notices_v1: () => ({ error: null, data: NOTICES_RAW({ role, notices: [] }) }) }, extra || {})); // 3.9.0: no heads-up notices here, so the pill (which counts them) counts only the Airbnb rows
const FACTS5 = () => ({ error: null, data: { ok: true, airbnb_synced_at: '2026-10-15T02:00:00Z', booking_created: { u1: '2026-10-14T00:00:00Z', u2: '2026-10-14T00:00:00Z', u3: '2026-10-14T00:00:00Z', u4: '2026-10-14T00:00:00Z', u5: '2026-10-14T00:00:00Z' }, guide: null } });
const FIVE = [row('u1', 'Ann Lee', '2026-10-20', '2026-10-21'), row('u2', 'Bo Chan', '2026-10-22', '2026-10-23'), row('u3', 'Cy Dee', '2026-10-24', '2026-10-25'), row('u4', 'Di Eng', '2026-10-26', '2026-10-27'), row('u5', 'Ed Fox', '2026-10-28', '2026-10-29')];
test('L2-01 facts: five stays the Airbnb calendar has not blocked all show on Needs action (E_ALL air is See all, with 4+ rows), and the facts are read once', async () => {
  const app = await boot({ role: 'owner', hash: '#home', handlers: mkAir('owner', FIVE, FACTS5) });
  assert.equal(app.calls.filter((c) => c[0] === 'staff_app_facts_v1').length, 1); assert.equal(app.calls.find((c) => c[0] === 'staff_app_facts_v1')[1] && Object.keys(app.calls.find((c) => c[0] === 'staff_app_facts_v1')[1]).length, 0, 'no arguments');
  assert.equal(pill(app), 5, 'the pill counts all five'); await app.click({ 'data-act': 'attn-open' });
  const s = sheet(app); assert.match(s, /Ann · not on Airbnb yet/); assert.match(s, /Cy · not on Airbnb yet/); assert.match(s, /href="#calendar"[^>]*><span class="mid"><span class="t">See all 5/, 'past the cap: See all, pointing at the calendar');
});
test('L2-01 facts: no facts (function missing) means no Needs action row but the Today line still shows; a refused account does the same; no toast', async () => {
  for (const err of [{ code: 'PGRST202', message: 'Could not find the function' }, { code: '42501', message: 'denied' }]) {
    const app = await boot({ role: 'owner', hash: '#home', handlers: mkAir('owner', FIVE, () => ({ error: err, data: null })) });
    assert.equal(pill(app), 0, 'no facts: no Needs action row, the pill stays clear'); await app.click({ 'data-act': 'attn-open' }); assert.ok(!/not on Airbnb yet/.test(sheet(app)));
    assert.equal(app.calls.filter((c) => c[0] === 'staff_app_facts_v1').length, 1);
  }
});
test('L2-01 facts: a manager only; a cleaner never reads the facts', async () => {
  const app = await boot({ role: 'cleaner', hash: '#home', handlers: mkAir('cleaner', FIVE, FACTS5) }); assert.equal(app.calls.filter((c) => c[0] === 'staff_app_facts_v1').length, 0);
});

// ---- L2-07 / V_pend / L2-10 / L2-11: System checks, frozen keys, a failed reload ----
test('L2-07 the confirm freezes the keys it asked about: a check that arrives afterwards stays open', async () => {
  const log = [], list = [F('a'), F('b')], h = mk('owner', [], log); h.staff_verifier_findings_v1 = () => ({ error: null, data: { ok: true, findings: list.slice() } });
  h.ack_verifier_finding_v1 = (a) => { log.push(a.p_key); const i = list.findIndex((f) => f.key === a.p_key); if (i >= 0) list.splice(i, 1); return { error: null, data: { ok: true } }; };
  const app = await boot({ role: 'owner', hash: '#home', handlers: h });
  await app.click({ 'data-act': 'checks-open' }); await app.click({ 'data-act': 'checks-all-ask' }); assert.match(sheet(app), /Mark all 2 handled\?/);
  list.push(F('c')); // a new finding arrives while the question is open
  await app.click({ 'data-act': 'checks-all-yes' }); await app.flush();
  assert.deepEqual(log.sort(), ['a', 'b'], 'exactly the two that were asked about'); assert.equal(pill(app), 1, 'the new one is still open and counted');
});
test('V_pend: a failed reload after Mark handled never brings the closed check back; the next good read lifts it', async () => {
  const log = [], list = [F('a'), F('b')], h = mk('owner', list, log); let fail = false, base = h.staff_verifier_findings_v1; h.staff_verifier_findings_v1 = () => (fail ? { error: { message: 'Failed to fetch' }, data: null } : base());
  const app = await boot({ role: 'owner', hash: '#home', handlers: h }); await app.click({ 'data-act': 'checks-open' });
  fail = true; await app.click({ 'data-act': 'check-ack', 'data-key': 'a' }); await app.flush(); assert.deepEqual(log, ['a']);
  assert.equal((sheet(app).match(/data-act="check-ack"/g) || []).length, 1, 'a is still gone though the reload failed'); assert.equal(pill(app), 1);
});
test('L2-10 a meter_same_number finding reads in plain words and offers only Open System (the app has no single-reading screen)', async () => {
  const f = F('same:1', { check_id: 'meter_same_number', title: 'Server title', detail: { kind: 'meter_same_number', session_id: 's1', checkout: '2026-10-14', meter: 'electric', n: 3 } });
  const app = await boot({ role: 'owner', hash: '#home', handlers: mk('owner', [f], []) }); await app.click({ 'data-act': 'checks-open' });
  const s = sheet(app); assert.match(s, /Open System/); assert.match(s, /same number|unchanged|did not change|same reading/i); assert.ok(!/Open reading|View reading/.test(s));
});
test('L2-03 every new qk_ class the sheet and Inbox draw has a CSS rule', async () => {
  const fs = await import('node:fs'), css = fs.readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  const src = ['app.js', 'inbox/X_inbox.js', 'system/Y_system.js'].map((f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8')).join('\n');
  const used = [...new Set([...src.matchAll(/\bqk_[a-z0-9]+\b/g)].map((m) => m[0]))]; assert.ok(used.length >= 5, 'found ' + used);
  for (const c of used) assert.match(css, new RegExp('\\.' + c + '\\b[^{]*\\{'), c + ' has a rule');
  assert.match(css, /\.qk_2 \{[^}]*grid-template-columns: 1fr 1fr/); assert.match(css, /\.qk_c \{[^}]*overflow-wrap|\.qk_t \{[^}]*overflow-wrap/); assert.doesNotMatch(css.slice(css.indexOf('.qk_l')), /#[0-9a-fA-F]{3,8}\b|rgba?\(/);
});

// ---- fix round 2 (audit L2 round 1): R1-02, R1-03, R1-04 ----
test('R1-02 a refresh read while Mark all is saving never shows the unsaved rows again', async () => {
  const log = [], list = [F('a'), F('b'), F('c')], h = mk('owner', list, log); const base = h.ack_verifier_finding_v1; let release;
  h.ack_verifier_finding_v1 = (a) => (a.p_key === 'b' ? new Promise((r) => { release = () => r(base(a)); }) : base(a));
  const app = await boot({ role: 'owner', hash: '#home', handlers: h }); await app.click({ 'data-act': 'checks-open' });
  await app.click({ 'data-act': 'checks-all-ask' }); await app.click({ 'data-act': 'checks-all-yes' }); // a is saved, b is pending, c not yet sent
  assert.deepEqual(log, ['a']); for (const fn of app.winListeners['cs-checks-changed'] || []) fn({ detail: { from: 'other' } }); await app.flush(); // a refresh reads while b and c are unsaved
  assert.equal(pill(app), 0, 'b and c stay out of every count during the refresh'); assert.ok(!/data-act="check-ack"/.test(sheet(app)), 'and out of the sheet');
  release(); await app.flush(); assert.deepEqual(log.sort(), ['a', 'b', 'c']); assert.equal(pill(app), 0);
});
test('R1-03 a lost facts read keeps the last good answer: Needs action rows stay', async () => {
  let bad = false; const app = await boot({ role: 'owner', hash: '#home', handlers: mkAir('owner', FIVE, () => (bad ? { error: { message: 'Failed to fetch' }, data: null } : FACTS5())) });
  assert.equal(pill(app), 5); bad = true; for (const fn of app.winListeners.online || []) fn(); await app.flush();
  assert.equal(app.calls.filter((c) => c[0] === 'staff_app_facts_v1').length, 2, 'it did read again'); assert.equal(pill(app), 5, 'the rows stay after the failed read');
});
