import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const G = createRequire(import.meta.url)('../guest/guest-lib.js');

test('uid comes from the hash, decoded; junk is empty', () => {
  assert.equal(G.uidFromHash('#1418fb94e984-99c4%40airbnb.com'), '1418fb94e984-99c4@airbnb.com');
  assert.equal(G.uidFromHash('#cascade-direct-bd29'), 'cascade-direct-bd29');
  assert.equal(G.uidFromHash(''), '');
  assert.equal(G.uidFromHash('#%E0%A4%A'), '');
});

test('the sheet starts from the proposal with every ID photo kept', () => {
  const s = G.sheetFrom({ phone: '09171234567', email: null, guests: 3, nationality: 'Filipino', companions: ['Carla Dizon'], ids: [{ image: 1, name: 'Ana Reyes', id_type: 'passport', own: true }] });
  assert.deepEqual(s, { phone: '09171234567', email: '', guests: '3', nationality: 'Filipino', companions: [{ name: 'Carla Dizon', on: true }], ids: [{ image: 1, name: 'Ana Reyes', readName: 'Ana Reyes', srvOwn: true, id_type: 'passport', own: true, on: true }] });
  assert.deepEqual(G.sheetFrom(null).ids, []);
});

test('save body sends only kept ID photos and ticked companions; screenshots never leave', () => {
  const images = [{ base64: 'SHOT', mime: 'image/jpeg', src: 'data:' }, { base64: 'ID1', mime: 'image/jpeg', src: 'data:' }, { base64: 'ID2', mime: 'image/jpeg', src: 'data:' }];
  const sheet = { phone: ' 0917 ', email: '', guests: '2', nationality: '', companions: [{ name: 'Carla', on: true }, { name: 'Dan', on: false }, { name: ' ', on: true }],
    ids: [{ image: 1, name: 'Ana Reyes', id_type: 'passport', on: true }, { image: 2, name: 'Eve Lim', id_type: 'other', on: false }] };
  const b = G.saveBody('u1', sheet, images);
  assert.deepEqual(b, { action: 'save', uid: 'u1', phone: '0917', email: null, companions: ['Carla'],
    ids: [{ name: 'Ana Reyes', id_type: 'passport', image: { base64: 'ID1', mime: 'image/jpeg', src: 'data:' } }] });
  assert.ok(!JSON.stringify(b).includes('SHOT'));
  assert.equal(G.hasAnything(b), true);
  assert.equal(G.hasAnything(G.saveBody('u1', { phone: '', email: '', guests: '3', nationality: 'Filipino', companions: [], ids: [] }, [])), false); // shown, never saved
});

test('result lines say what landed, then what did not and why', () => {
  assert.deepEqual(G.resultLines([{ what: 'companion', ok: true }, { what: 'companion', ok: true }, { what: 'id_photo', ok: true }, { what: 'email', ok: false, reason: 'email_kept' }]),
    ['Saved: 2 companions.', 'Saved: ID photo.', 'Not saved: email (an email is already on file, so it was kept).']);
  assert.deepEqual(G.resultLines([]), ['Nothing needed saving. The record already had these details.']);
});

test('error text: known codes, offline, and a fallback that names the code', () => {
  assert.match(G.errorText(403, 'staff_access_denied'), /owner and admins/);
  assert.match(G.errorText(0, undefined), /No connection/);
  assert.match(G.errorText(500, 'weird'), /weird/);
  assert.match(G.errorText(429, 'too_many_reads'), /paused/);
  for (const c of ['no_guest_record', 'read_failed', 'bad_field', 'too_many_reads']) assert.doesNotMatch(G.errorText(400, c), /!/);
});

// s78 (D-320.5): the empty ID box, IDs added by hand, companions with an optional ID photo.
test('mode comes from ?for=id or ?for=companion', () => {
  assert.equal(G.modeFromSearch('?for=id'), 'id');
  assert.equal(G.modeFromSearch('?x=1&for=companion'), 'companion');
  assert.equal(G.modeFromSearch('?for=idx'), '');
  assert.equal(G.modeFromSearch(''), '');
});

test('the server verdict on whose ID it is stands; an unread photo is offered unticked; chat screenshots never', () => {
  const p = { ids: [{ image: 0, name: 'Carla D', id_type: 'national_id', own: false }], images: ['id', 'other', 'chat'], companions: ['Carla D'] };
  const s = G.sheetFrom(p, true);
  assert.deepEqual(s.ids.map((d) => [d.image, d.own, d.on, !!d.unread]), [[0, false, true, false], [1, true, false, true]], 'Fable repro: a different name is never forced to the guest');
  assert.equal(G.sheetFrom({ ids: [{ image: 0, name: 'Alya Reyes', id_type: 'passport', own: true }] }, true).ids[0].own, true);
  assert.deepEqual(s.companions.map((c) => c.on), [true]);
});

test('an ID switched to the guest while it reads another name needs an explicit yes, and is not also a companion', () => {
  const images = [{ base64: 'A' }];
  const sheet = G.sheetFrom({ ids: [{ image: 0, name: 'Carla D', id_type: 'national_id', own: false }], companions: ['Carla D'] }, true);
  sheet.ids[0].own = true; // the person picked "The guest (Alya Reyes)"
  assert.equal(G.ownNeedsYes(sheet.ids[0]), true);
  assert.match(G.sheetProblem(sheet, 'Alya Reyes'), /Yes, this is Alya Reyes/);
  assert.deepEqual(G.saveBody('u', sheet, images, 'Alya Reyes').ids, [], 'never sent as the guest without the yes');
  sheet.ids[0].ownYes = true;
  assert.equal(G.sheetProblem(sheet, 'Alya Reyes'), '');
  const b = G.saveBody('u', sheet, images, 'Alya Reyes');
  assert.deepEqual([b.ids.map((d) => d.name), b.companions], [['Alya Reyes'], []]);
  sheet.ids[0].own = false; // back to "A companion": the read name goes with it and no yes is needed
  assert.equal(G.sheetProblem(sheet, 'Alya Reyes'), '');
  assert.deepEqual(G.saveBody('u', sheet, images, 'Alya Reyes').ids.map((d) => d.name), ['Carla D']);
});

test('save body: own ID goes under the name on file, a companion photo under its row; an unticked companion takes its photo', () => {
  const images = [{ base64: 'A' }, { base64: 'B' }, { base64: 'C' }];
  const sheet = { phone: '', email: '', companions: [{ name: ' Carla Dizon ', on: true }, { name: 'Dan', on: false }],
    ids: [{ image: 0, name: 'ANGELEEN M CRUZ', id_type: 'passport', own: true, on: true },
      { image: 1, name: '', id_type: 'other', own: false, on: true, comp: 0 },
      { image: 2, name: '', id_type: 'other', own: false, on: true, comp: 1 }] };
  assert.equal(G.sheetProblem(sheet, 'Angel Cruz'), '');
  const b = G.saveBody('u1', sheet, images, 'Angel Cruz');
  assert.deepEqual(b.ids.map((d) => [d.name, d.image.base64]), [['Angel Cruz', 'A'], ['Carla Dizon', 'B']]);
  assert.deepEqual(b.companions, ['Carla Dizon']);
  const bad = { phone: '', email: '', companions: [], ids: [{ image: 0, name: ' ', id_type: 'other', own: false, on: true }] };
  assert.match(G.sheetProblem(bad, 'X'), /Type the name/);
  assert.equal(G.sheetProblem({ ...bad, ids: [{ ...bad.ids[0], on: false }] }, 'X'), '', 'an unticked photo needs no name');
});

// ---------------------------------------------------------------------------------------------- S2: ?for=id camera first, no read
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

test('S2 idLive is true only for features.add_id === true', () => {
  assert.equal(G.idLive({ features: { add_id: true } }), true);
  for (const c of [null, {}, { features: {} }, { features: { add_id: 'true' } }, { features: { add_id: 1 } }]) assert.equal(G.idLive(c), false);
});
test('S2 one row per person: main guest, others on file, those added here; add_id body carries only the photo', () => {
  const ctx = { stay: { guest_name: 'Demo Guest' }, on_file: { name: 'Demo Guest', id_on_file: true, companions: [{ id: 'c1', name: 'Demo Partner', photo: false }, { name: 'Demo Old', photo: true }] } };
  const rows = G.idPeople(ctx, [{ id: 'c9', name: 'Demo New' }], { 'c:c1': true });
  assert.deepEqual(rows.map((r) => [r.name, r.has]), [['Demo Guest', true], ['Demo Partner', true], ['Demo Old', true], ['Demo New', false]]);
  assert.deepEqual(rows.map((r) => r.target), ['own', { companion_id: 'c1' }, { name: 'Demo Old' }, { companion_id: 'c9' }]);
  const b = G.addIdBody('u1', { name: ' Demo Z ' }, { base64: 'AAA', mime: 'image/jpeg', src: 'data:x' });
  assert.deepEqual(b, { action: 'add_id', uid: 'u1', target: { name: 'Demo Z' }, image: { base64: 'AAA', mime: 'image/jpeg' } });
  assert.equal(G.addIdBody('u1', 'own', { base64: 'A', mime: 'image/jpeg' }).target, 'own');
  assert.equal(G.idSubtitle('1 → 4 Dec', 3), '1 → 4 Dec · 3 guests'); assert.equal(G.idSubtitle('x', 1), 'x · 1 guest');
  for (const c of ['bad_target', 'bad_companion', 'companion_not_found']) assert.doesNotMatch(G.errorText(400, c), /Something went wrong/);
});

// The real page run in a fake window (demo path: no Supabase). Demo names only.
async function pagePage(search, features, post) {
  const nm = { value: '' }, calls = [], handlers = {}, root = { innerHTML: '', addEventListener: (t, f) => { handlers[t] = f; }, querySelector: () => null, querySelectorAll: () => [] };
  const ctxBody = { ok: true, stay: { checkin: '2026-12-01', checkout: '2026-12-04', booked_guests: 3, guest_name: 'Demo Guest' }, on_file: { name: 'Demo Guest', id_on_file: false, companions: [{ id: 'c1', name: 'Demo Partner', photo: false }] }, ...(features ? { features } : {}) };
  const fetch = async (url, init) => { const b = JSON.parse(init.body); calls.push(b); const r = b.action === 'context' ? ctxBody : post(b); return { status: r.status || 200, json: async () => r.body || r }; };
  class Img { set src(v) { this.naturalWidth = 100; this.naturalHeight = 100; setTimeout(() => this.onload()); } }
  const win = { CS: { esc: (x) => String(x), dayLabel: (d) => d, shrinkSize: () => ({ w: 10, h: 10 }), trustedFromStorage: () => false, authStorage: () => null, recalledRole: () => '', tabKeys: () => ['home'] },
    ICON: (n) => '<i data-i="' + n + '"></i>', CSDemo: { active: true, fetch, client: () => ({ auth: { getSession: async () => ({ data: { session: { access_token: 't' } } }) } }) },
    location: { hash: '#u1', search }, document: { getElementById: (id) => (id === 'gd' ? root : id === 'gd-newname' ? { focus() {}, get value() { return nm.value; } } : { focus() {}, value: '' }), createElement: () => ({ getContext: () => ({ fillRect() {}, drawImage() {} }), toDataURL: () => 'data:image/jpeg;base64,QUJD' }), querySelector: () => null },
    Image: Img, URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} }, addEventListener() {}, scrollTo() {}, scrollY: 0 };
  win.window = win; const c = vm.createContext(win); vm.runInContext(readFileSync(new URL('../guest/guest-lib.js', import.meta.url), 'utf8'), c); vm.runInContext(readFileSync(new URL('../guest/guest.js', import.meta.url), 'utf8'), c);
  const wait = () => new Promise((r) => setTimeout(r, 20));
  await wait();
  const pick = async (key) => { await handlers.change({ target: { getAttribute: (n) => (n === 'data-idpick' ? key : null), files: [{}], value: '' } }); await wait(); await wait(); };
  const click = async (act) => { await handlers.click({ target: { closest: () => ({ getAttribute: (n) => (n === 'data-act' ? act : null), hasAttribute: () => false }) } }); await wait(); };
  return { root, calls, pick, click, nm };
}

test('S2 ?for=id with add_id live: rows, no Read button, a save sends add_id and never extract', async () => {
  const p = await pagePage('?for=id', { add_id: true }, () => ({ ok: true, saved: [{ what: 'id_photo', ok: true }] }));
  const h = () => p.root.innerHTML;
  assert.match(h(), /Add guest IDs/); assert.match(h(), /2026-12-01 → 2026-12-04 · 3 guests/); assert.match(h(), /Demo Partner/);
  assert.match(h(), /Add a guest/); assert.match(h(), /Saved as taken\. Cassy doesn’t read ID photos\./); assert.match(h(), /<\/i>Done</);
  assert.doesNotMatch(h(), /Read the details|Fill in by hand/);
  assert.equal((h().match(/btn-primary/g) || []).length, 1, 'Done is the only primary button');
  await p.pick('own'); await p.pick('c:c1');
  const adds = p.calls.filter((b) => b.action === 'add_id');
  assert.deepEqual(adds.map((b) => b.target), ['own', { companion_id: 'c1' }]); assert.equal(adds[0].image.base64, 'QUJD');
  assert.ok(!p.calls.some((b) => b.action === 'extract' || b.action === 'save'), 'no read, no save');
  assert.equal((h().match(/ID on file/g) || []).length, 2);
});
test('S2 Add a guest asks the name first: no name, no request', async () => {
  const p = await pagePage('?for=id', { add_id: true }, () => ({ ok: true, saved: [{ what: 'id_photo', ok: true }], companion_id: 'c7' }));
  await p.click('idadd'); assert.match(p.root.innerHTML, /gd-newname/);
  await p.pick('new'); assert.ok(!p.calls.some((b) => b.action === 'add_id')); assert.match(p.root.innerHTML, /full name first/);
});
test('S2 a refused save shows words and keeps the row open', async () => {
  const p = await pagePage('?for=id', { add_id: true }, () => ({ status: 413, body: { ok: false, error: 'image_too_large' } }));
  await p.pick('own'); assert.match(p.root.innerHTML, /too large/); assert.doesNotMatch(p.root.innerHTML, /ID on file/); assert.match(p.root.innerHTML, /data-idpick="own"/);
});
test('S2 fallback: without features.add_id ?for=id keeps the reader', async () => {
  for (const f of [null, { add_id: false }]) { const p = await pagePage('?for=id', f, () => ({})); assert.match(p.root.innerHTML, /Read the details/); assert.doesNotMatch(p.root.innerHTML, /Add guest IDs|data-idpick/); }
});
test('S2 for=companion and the plain mode keep the reader even when add_id is live', async () => {
  const plain = await pagePage('', { add_id: true }, () => ({})); assert.match(plain.root.innerHTML, /Read the details/); assert.doesNotMatch(plain.root.innerHTML, /data-idpick/);
  const comp = await pagePage('?for=companion', { add_id: true }, () => ({})); assert.match(comp.root.innerHTML, /Check before saving/); assert.doesNotMatch(comp.root.innerHTML, /data-idpick/);
});
test('S2 Add a guest with a name sends add_id {name}, then the new row shows ID on file', async () => {
  const p = await pagePage('?for=id', { add_id: true }, () => ({ ok: true, saved: [{ what: 'id_photo', ok: true }], companion_id: 'c7' }));
  await p.click('idadd'); p.nm.value = ' Demo New Guest '; await p.pick('new');
  const a = p.calls.filter((b) => b.action === 'add_id'); assert.equal(a.length, 1); assert.deepEqual(a[0].target, { name: 'Demo New Guest' });
  assert.match(p.root.innerHTML, /Demo New Guest/); assert.match(p.root.innerHTML, /ID on file/); assert.match(p.root.innerHTML, /Add a guest/);
});
