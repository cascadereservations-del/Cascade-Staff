// Staff 3.11.2: Staff QR codes (#staffqr), owner and admin only. A person's saved pay QR, shown for a bonus; added or replaced from a photo.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { read, boot, baseHandlers } from './_a_harness.mjs';
const require = createRequire(import.meta.url);
const P = require('../pay/C_qrph.js'), QR = require('../pay/C_qr.js');
const tick = () => new Promise((r) => setTimeout(r, 0)), settle = async () => { for (let i = 0; i < 12; i++) await tick(); };
const tlv = (i, v) => i + ('0' + v.length).slice(-2) + v;
const demoCode = (bic, acc, name, amt) => { const b = tlv('00', '01') + tlv('01', '11') + tlv('27', tlv('00', 'com.p2pqrpay') + tlv('01', bic) + tlv('02', '99964403') + tlv('03', acc)) + tlv('52', '6016') + tlv('53', '608') + (amt ? tlv('54', amt) : '') + tlv('58', 'PH') + tlv('59', name) + tlv('60', 'CITY') + '6304'; return b + P.crc16(b); };
const ANA = demoCode('LAUIPHM2XXX', '9990000111124021', 'ANA TEST'), NEW = demoCode('GXCHPHM2XXX', '9990000111127718', 'BERTA TEST');
const NAMES = { ok: true, people: [{ user_id: 'o', role: 'owner', display_name: 'Olga Owner' }, { user_id: 'ad', role: 'admin', display_name: 'Carla Admin' }, { user_id: 's', role: 'supplies', display_name: null }, { user_id: 'c', role: 'cleaner', display_name: 'Ana <Test>' }] };

function load(win = {}) { Object.assign(win, { C_QrPh: P, C_QR: QR }); vm.runInNewContext(read('staffqr/QC_staffqr.js'), { window: win, Promise, setTimeout, clearTimeout, decodeURIComponent, encodeURIComponent, JSON, Math, Number, String, Array, Object, RegExp }); return win.QC_StaffQr; }
function screen(role, sub, over = {}, win = {}) {
  const calls = [], on = {}, parts = {}, saved = { c: { payout_bank_label: 'MariBank', has_qr: true, qr_payload: ANA } }, toasts = [], titles = [];
  const el = { innerHTML: '', addEventListener: (k, f) => { on[k] = f; }, removeEventListener: (k) => { delete on[k]; }, querySelector: (q) => (parts[q] ||= { clicked: 0, click() { this.clicked++; } }) };
  const rpc = (n, a) => { calls.push([n, a]); const h = over[n]; if (h) return Promise.resolve(h(a)); return Promise.resolve({ data: n === 'staff_names_v2' ? NAMES : n === 'staff_payout_details_v1' ? saved[a.p_user_id] || { payout_bank_label: null, has_qr: false, qr_payload: null } : { ok: true } }); };
  const Q = load(win); Q.mount(el, { role, sub, client: { rpc }, toast: (t) => toasts.push(t), setTitle: (t) => titles.push(t) });
  const act = (a) => on.click({ target: { closest: () => ({ getAttribute: () => a }) } });
  return { Q, el, calls, on, parts, toasts, titles, act };
}

test('every other role: no screen, no call, no Today row', async () => {
  for (const role of ['cleaner', 'supplies', 'finance', 'inspector', undefined]) { const s = screen(role, ''); await settle(); assert.match(s.el.innerHTML, /Not available for your role/); assert.equal(s.calls.length, 0); }
  assert.match(read('app.js'), /staffqr: \{ src: 'staffqr\/QC_staffqr\.js'[^\n]*roles: \['owner', 'admin'\]/);
  for (const role of ['owner', 'admin', 'finance', 'cleaner', 'supplies']) {
    const app = await boot({ role, hash: '#home', handlers: baseHandlers(role) }), has = app.els['v-home'].innerHTML.includes('href="#staffqr"');
    assert.equal(has, role === 'owner' || role === 'admin', role);
  }
});

test('the list: registered accounts without the owner, by role; bank name or "No QR yet"; the code itself is never kept for the list', async () => {
  const s = screen('admin', ''); await settle(); const h = s.el.innerHTML;
  assert.deepEqual([...h.matchAll(/<span class="t">([^<]*)<\/span><span class="s">([^<]*)</g)].map((m) => m[1] + ' | ' + m[2]), ['Ana &lt;Test&gt; | Cleaner \u00b7 MariBank', 'No name yet | Supplies \u00b7 No QR yet', 'Carla Admin | Admin \u00b7 No QR yet']);
  assert.doesNotMatch(h, /Olga|000201/); assert.ok(!JSON.stringify(s.Q._state().det).includes('000201')); assert.equal(s.Q._state().pay, '');
});

test('one person: bank, name and last four digits, the code drawn; an amount goes into the code, a wrong one does not', async () => {
  const s = screen('owner', 'c'); await settle();
  assert.deepEqual(s.calls.filter((c) => c[0] === 'staff_payout_details_v1').map((c) => c[1].p_user_id), ['c'], 'only this person is read'); assert.deepEqual(s.titles, ['Ana <Test>']);
  assert.match(s.el.innerHTML, /<b>MariBank<\/b><span class="num">ANA TEST \u00b7 ends 4021<\/span>/); assert.match(s.el.innerHTML, /<svg/); assert.match(s.el.innerHTML, /No amount in this code/); assert.doesNotMatch(s.el.innerHTML, /9990000111124021/);
  s.on.input({ target: { id: 'QC_amt', value: '1,500' } }); assert.equal(s.parts['#QC_in'].textContent, '\u20b11,500 is in this code');
  assert.equal(P.decode(s.Q.codeFor(ANA, 1500, P)).amount, '1500.00'); assert.equal(s.parts['#QC_fr'].innerHTML.includes('<svg'), true);
  s.on.input({ target: { id: 'QC_amt', value: '12x' } }); assert.equal(s.parts['#QC_in'].textContent, 'Type an amount like 500'); assert.equal(s.parts['[data-act="qc-photo"]'].disabled, true);
  for (const [t, v] of [['', ''], ['0', null], ['-5', null], ['5.555', null], ['\u20b1500', 500], ['99.5', 99.5]]) assert.equal(s.Q.amountOf(t), v, t);
  s.Q.unmount(); assert.equal(s.Q._state(), null); assert.equal(s.el.innerHTML, '', 'nothing stays behind on sign-out');
});

const phone = (raw) => ({ createImageBitmap: () => Promise.resolve({ close() {} }), BarcodeDetector: Object.assign(class { detect() { return Promise.resolve(raw ? [{ rawValue: raw }] : []); } }, { getSupportedFormats: () => Promise.resolve(['qr_code']) }) });
test('adding one from a photo: shown first, saved only on Save, with the bank name; a wrong picture saves nothing', async () => {
  const s = screen('admin', 'ad', {}, phone(NEW)); await settle();
  assert.match(s.el.innerHTML, /No QR yet/); assert.match(s.el.innerHTML, /Add from a photo/); s.act('qc-pick'); assert.equal(s.parts['#QC_file'].clicked, 1);
  s.on.change({ target: { id: 'QC_file', files: [{}] } }); await settle();
  assert.match(s.el.innerHTML, /Is this Carla\u2019s code\?/); assert.match(s.el.innerHTML, /BERTA TEST \u00b7 ends 7718/); assert.match(s.el.innerHTML, /value="GCash"/); assert.ok(!s.calls.some((c) => c[0] === 'save_staff_details_v1'), 'nothing is saved yet');
  s.act('qc-save'); await settle();
  assert.deepEqual(JSON.parse(JSON.stringify(s.calls.find((c) => c[0] === 'save_staff_details_v1')[1])), { p_user_id: 'ad', p_patch: { payout_qrph: NEW, payout_bank_label: 'GCash' }, p_expected_version: null, p_reason: 'payout QR added in the staff app' });
  assert.deepEqual(s.toasts, ['QR saved for Carla']); assert.match(s.el.innerHTML, /Save QR to photos/); assert.match(s.el.innerHTML, /Replace this QR/);
  for (const [raw, words] of [['', /No QR code was found/], ['https://example.com', /not a bank or wallet QR Ph code/], [NEW.slice(0, -1) + (NEW.endsWith('0') ? '1' : '0'), /not a bank or wallet QR Ph code/], [demoCode('GXCHPHM2XXX', '9990000111127718', 'B', '500.00'), /already has an amount/]]) {
    const b = screen('admin', 'ad', {}, phone(raw)); await settle(); b.on.change({ target: { id: 'QC_file', files: [{}] } }); await settle();
    assert.match(b.el.innerHTML, words); assert.doesNotMatch(b.el.innerHTML, /data-act="qc-save"/); assert.equal(b.calls.filter((c) => c[0] === 'save_staff_details_v1').length, 0);
  }
});

test('a refused or failed save keeps the code on screen and says so; a failed read never shows "No QR yet"', async () => {
  for (const [error, words] of [[{ code: '42501' }, /Only the owner and admin/], [{ message: 'x' }, /was not saved/]]) {
    const s = screen('admin', 'ad', { save_staff_details_v1: () => ({ error }) }, phone(NEW)); await settle(); s.on.change({ target: { id: 'QC_file', files: [{}] } }); await settle(); s.act('qc-save'); await settle();
    assert.match(s.el.innerHTML, words); assert.match(s.el.innerHTML, /data-act="qc-save"/); assert.deepEqual(s.toasts, []);
  }
  const f = screen('admin', 'c', { staff_payout_details_v1: () => ({ error: { message: 'x' } }) }); await settle(); assert.match(f.el.innerHTML, /could not be read/); assert.match(f.el.innerHTML, /Try again/); assert.doesNotMatch(f.el.innerHTML, /No QR yet/);
  const n = screen('admin', '', { staff_names_v2: () => ({ error: { message: 'x' } }) }); await settle(); assert.match(n.el.innerHTML, /staff list did not load/);
  const bad = screen('admin', 'c', { staff_payout_details_v1: () => ({ data: { has_qr: true, qr_payload: ANA.slice(0, -4) + '0000' } }) }); await settle(); assert.match(bad.el.innerHTML, /does not check out/); assert.doesNotMatch(bad.el.innerHTML, /QC_fr/);
});

test('a phone that cannot read a QR from a photo gets the Staff page of the Admin dashboard instead', async () => {
  const s = screen('admin', 'ad'); await settle(); assert.match(s.el.innerHTML, /href="#door\/dashboard\/staff"/); assert.doesNotMatch(s.el.innerHTML, /data-act="qc-pick"/);
});
