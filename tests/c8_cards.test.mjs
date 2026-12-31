// The card checklist (Dec 31 2026): the rules as pure functions, then the whole clean, a late report and the "guest is almost here" version tapped through in a real browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { c8Block } from './c8_block.mjs';
import { openPage, browserSuite, closeBrowser, MANILA_TODAY } from './s120_browser.mjs';
const html = readFileSync(new URL('../checklist/index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const fnText = name => { const m = new RegExp(`\\n(async )?function ${name}\\(`).exec(html); assert.ok(m, name); return html.slice(m.index + 1, html.indexOf('\n}\n', m.index) + 3); };
const care = new Function(html.slice(html.indexOf('const WEEKLY_ITEMS = ['), html.indexOf('\n];\n', html.indexOf('const WEEKLY_ITEMS = [')) + 4) + fnText('weekOfMonth') + 'const CARE_PHASE = 7, state = {};' + c8Block + 'return { due: (log, day, free) => C8_careDue(WEEKLY_ITEMS, log, day, free).map(i => i.id), after: C8_careLogAfter, items: WEEKLY_ITEMS };')();
const fit = new Function(fnText('C8_meterFit') + 'return C8_meterFit;')();

test('house care: weekly lines are due at once, never more than 4, and not again before 7 days', () => {
  for (const d of ['2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25']) { const l = care.due({}, d, false); assert.ok(l.includes('weekly_4') && l.includes('weekly_5'), d); assert.ok(l.length <= 4, d); }
  const log = { weekly_4: { done: '2027-01-04' }, weekly_5: { done: '2027-01-04' } };
  assert.ok(!care.due(log, '2027-01-10', false).includes('weekly_4')); assert.ok(care.due(log, '2027-01-11', false).includes('weekly_4'));
});
test('house care: the declogger waits for a free night, also when the calendar is not known', () => {
  for (const free of [false, null]) assert.ok(!care.due({}, '2027-01-11', free).includes('weekly_9'));
  assert.ok(care.due({ weekly_4: { done: '2027-01-11' }, weekly_5: { done: '2027-01-11' } }, '2027-01-11', true).includes('weekly_9'));
});
test('house care: Next clean comes back first, and Done starts the count again', () => {
  const items = care.items.filter(i => i.id === 'weekly_3');
  const log = care.after({}, items, { checklist: {}, notNeeded: { weekly_3: true } }, '2027-01-11'); assert.deepEqual(log, { weekly_3: { later: 1 } });
  assert.equal(care.due(log, '2027-01-26', false)[0], 'weekly_3');
  assert.deepEqual(care.after(log, items, { checklist: { weekly_3: true }, notNeeded: {} }, '2027-01-26'), { weekly_3: { done: '2027-01-26' } });
});
test('meters: a number is used only when it can be right after the last one; a lost decimal point is put back', () => {
  assert.deepEqual(fit(4836.2, 4812.6, null, 900), { v: 4836.2, sure: true });
  assert.deepEqual(fit(48362, 4812.6, null, 900), { v: 4836.2, sure: true });
  assert.deepEqual(fit(321067, 318.214, null, 90), { v: 321.067, sure: true });
  assert.equal(fit(4836.2, 318.214, null, 90), null, 'the electric number never lands on the water meter');
  assert.equal(fit(4700, 4812.6, null, 900), null, 'lower than last time'); assert.equal(fit(4900, 4812.6, 4850, 900), null, 'past the next stay');
  assert.equal(fit(null, 1, null, 9), null); assert.deepEqual(fit(500, null, null, 900), { v: 500, sure: false });
});

const J = b => ({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
const STOCK = [['i-w', 'Bottled Water'], ['i-c', 'Coffee (3-in-1)'], ['i-s', 'Sugar & Creamer Sticks'], ['i-k', 'Toiletries (toothbrush, toothpaste, soap)']].map(([id, name]) => ({ id, name, category: 'Kitchen supplies', unit: 'pcs', is_active: true, is_consumable: true, qty_on_hand: 20 }));
const calls = (t, n) => t.calls.filter(c => c.url.includes(n)).map(c => JSON.parse(c.body || '{}'));
/* reader: what the meter reader answers for a photo; a photo's first letter says which picture it is (w = the small plain one, the water meter) */
async function start({ readyFails = false, reader } = {}) {
  const t = await openPage({ viewport: { width: 390, height: 844 }, answers: { handler: r => {
    if (r.url.includes('verify-meter-photo')) { const q = JSON.parse(r.body); return reader ? J(reader(q)) : J({ ok: true, status: 'pass', meter: q.meter, reading: q.path.startsWith('w') ? 321.067 : 48362 }); }
    if (r.url.includes('last-readings')) return J({ ok: true, electric: 4812.6, water: 318.214, date: '2026-12-20', next: null });
    if (r.url.includes('/upload-photo')) { const b = JSON.parse(r.body); return J({ ok: true, path: (b.fileData && b.fileData.length < 14000 ? 'w' : 'e') + '/' + b.fileName, signedUrl: 'https://drive.example.test/' + b.fileName }); }
    if (r.url.includes('/inventory_items')) return J(r.url.includes('is_consumable=eq.false') ? [] : STOCK);
    if (r.url.includes('staff_room_ready_v1')) return readyFails ? { status: 500, body: '{}' } : J({ ok: true });
    if (r.url.includes('record_restock_v1')) return J({ ok: true, rows: 4 });
    return undefined;
  } } });
  await t.boot(); await t.page.waitForFunction(() => window.__s120 && document.getElementById('c8-stops').children.length > 0);
  await t.page.fill('#lastGuestName', 'Joy Santos');
  const pic = await t.page.evaluate(() => { const c = document.createElement('canvas'); c.width = 480; c.height = 360; const x = c.getContext('2d'); const make = busy => { x.fillStyle = '#889'; x.fillRect(0, 0, 480, 360); if (busy) for (let i = 0; i < 900; i++) { x.fillStyle = `hsl(${(i * 47) % 360},70%,${25 + (i * 13) % 50}%)`; x.fillRect((i * 37) % 480, (i * 91) % 360, 40, 26); } return c.toDataURL('image/jpeg', 0.9).split(',')[1]; }; return [make(true), make(false)]; });
  t.busy = { name: 'a.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(pic[0], 'base64') }; t.plain = { ...t.busy, buffer: Buffer.from(pic[1], 'base64') };
  t.next = async () => (await t.page.textContent('#btn-next')).trim();
  t.go = async p => { await t.page.evaluate(p => { const b = document.createElement('button'); b.dataset.c8Go = p; document.body.append(b); b.click(); b.remove(); }, p); await t.page.waitForTimeout(80); };
  t.photo = async (key, place) => { const n = await t.page.evaluate(k => __s120.state[k + 'Photos'].length, key); const [ch] = await Promise.all([t.page.waitForEvent('filechooser'), t.page.click(`#c8-ph-${key} [data-c8-place="${place}"]`)]); await ch.setFiles(t.busy); await t.page.waitForFunction(([k, n]) => __s120.state[k + 'Photos'].length === n + 1 && __s120.state[k + 'Photos'][n].uploaded, [key, n]); };
  t.tickAll = async p => { for (const b of await t.page.locator(`#phase-${p} .c8-job:not(.checked) .c8-tk`).all().then(l => l.reverse())) await b.click(); };
  t.meters = async () => { await t.page.setInputFiles('#c8-meter-files', [t.plain, t.busy]); await t.page.waitForFunction(() => document.getElementById('electricMeterReading').value && document.getElementById('waterMeterReading').value, null, { timeout: 15000 }); await t.page.waitForFunction(() => __s120.state.meterPhotos.every(p => p && p.uploaded)); };
  t.clean = async () => {
    const p = t.page, four = ['bed', 'living', 'kitchen', 'bath'];
    await t.go(1); for (const x of four) await t.photo('preclean', x); await p.click('#cond-clear-btn'); await t.meters();
    await t.go(2); await t.tickAll(2); await p.click('#phase-2 [data-ans="none"]'); await t.go(7); await t.tickAll(7); await t.go(3); await t.tickAll(3);
    await t.go(4); await t.tickAll(4); await p.click('#conf-ok-check_7_5'); await t.photo('kitchen', 'k_utensils'); await p.click('#conf-ok-check_utensils_complete');
    await p.click('#btn-open-supply-usage'); await p.click('#sus-save-btn:not([disabled])'); await p.waitForFunction(() => __s120.state.supplyLogSaved);
    await t.go(5); await t.tickAll(5); for (const x of four) await t.photo('afterclean', x);
    await t.go(6); for (const b of await p.locator('#phase-6 .c8-tile').all()) await b.click();
  };
  return t;
}
const t0 = await browserSuite(test, assert);

t0('the whole clean: every card in any order, the button names what is missing, one tap marks the room ready and sends one report', async () => {
  const t = await start(), p = t.page;
  try {
    assert.equal(await t.next(), 'Start: Before you touch anything');
    await t.go(6); assert.equal(await p.isDisabled('#btn-submit'), true, 'Room is ready stays closed'); assert.equal(await t.next(), 'Still to do: last look inside');
    await t.go(1); assert.equal(await t.next(), 'Still to do: before photos: bed, living, kitchen, bathroom');
    await t.clean();
    assert.equal(await p.isDisabled('#btn-submit'), false); assert.equal(await p.textContent('#btn-submit'), 'Room is ready'); assert.equal(await p.isHidden('#btn-next'), true);
    await p.click('#btn-submit'); await p.waitForSelector('#success-screen.visible', { timeout: 20000 });
    assert.deepEqual(calls(t, 'staff_room_ready_v1'), [{ p_day: MANILA_TODAY(), p_ready: true }]);
    assert.deepEqual(calls(t, 'record_restock_v1')[0].p_rows.map(r => [r.item_id, r.used_qty]), [['i-w', 2], ['i-c', 2], ['i-s', 2], ['i-k', 2]]);
    const sent = calls(t, 'submit-cleaning'); assert.equal(sent.length, 1);
    const b = sent[0]; assert.equal(b.completionRate, 100);
    for (const k of ['section_preclean', 'section_afterclean']) assert.deepEqual(b.photos[k].map(x => x.place), ['Bed', 'Living', 'Kitchen', 'Bathroom']);
    assert.equal(b.photos.section_kitchen.length, 1); assert.equal(b.photos.section_meter.length, 2);
    assert.ok(b.checklistDetails.every(s => s.title && s.icon && s.items.every(i => typeof i.text === 'string' && typeof i.checked === 'boolean' && typeof i.critical === 'boolean')), 'the dashboard shape is kept');
    assert.match(b.emailHtml, /Room ready at/); assert.match(b.emailHtml, /2 Bottled Water, 2 Coffee \(3-in-1\), 2 Coffee sticks, 2 Guest kits/); assert.match(b.emailHtml, /read from the photo/); assert.match(b.emailHtml, /Nothing needs a look/);
    assert.deepEqual(t.errors, []);
  } finally { await t.close(); }
});
t0('e-mail: the place for the stay cost is marked for the server, and no peso is worked out on the phone', async () => {
  const t = await start(), p = t.page;
  try {
    await t.clean(); await p.click('#btn-submit'); await p.waitForSelector('#success-screen.visible', { timeout: 20000 });
    const h = calls(t, 'submit-cleaning')[0].emailHtml;
    assert.equal(h.split('<!--C8:COSTS-->').length, 2); assert.doesNotMatch(h, /₱/); assert.equal(calls(t, 'kpi_tab_v1').length, 0);
  } finally { await t.close(); }
});
t0('meters: two photos picked the wrong way round land on the right meter, with the numbers filled in; she can change them', async () => {
  const t = await start(), p = t.page;
  try {
    await t.go(1); await t.meters();
    assert.deepEqual([await p.inputValue('#electricMeterReading'), await p.inputValue('#waterMeterReading')], ['4836.2', '321.067']);
    assert.deepEqual(await p.evaluate(() => __s120.state.meterPhotos.map(x => x.name.split('_')[0] + x.fileId[0])), ['electrice', 'waterw'], 'the file names follow the meter');
    await p.fill('#electricMeterReading', '4837.1'); assert.match(await p.textContent('#c8-mnote-0'), /You typed/);
    assert.deepEqual(await p.evaluate(() => __s120.state.meterFrom), { 0: 'typed', 1: 'photo' });
    await p.waitForTimeout(1200); assert.equal(await p.inputValue('#electricMeterReading'), '4837.1', 'her number is never written over');
  } finally { await t.close(); }
});
t0('meters: a reader that cannot help leaves the box to her, and the photo is still required', async () => {
  const t = await start({ reader: () => ({ ok: false }) }), p = t.page;
  try {
    await t.go(1); await p.setInputFiles('#meter-photo-0', t.busy); await p.waitForFunction(() => /type the number/i.test(document.getElementById('c8-mnote-0').textContent));
    await p.fill('#electricMeterReading', '4836.2'); await p.fill('#waterMeterReading', '321.067'); await p.click('#cond-clear-btn');
    assert.ok((await p.evaluate(() => document.getElementById('nav-cue').textContent)).includes('meters: water photo'));
  } finally { await t.close(); }
});
t0('photos from the gallery are asked about by place; a problem needs words or a photo; Not needed counts as an answer', async () => {
  const t = await start(), p = t.page;
  try {
    await t.go(1); await p.setInputFiles('#preclean-photo-file', [t.busy]); await p.click('#c8-ph-preclean .c8-ask [data-c8-to="kitchen"]');
    assert.equal(await p.evaluate(() => __s120.state.precleanPhotos[0].slot), 'kitchen'); assert.match(await p.textContent('#c8-ph-preclean .c8-tip'), /Still needed: Bed, Living, Bathroom/);
    await t.go(3); const row = p.locator('#item-wrap-check_5_9'); await row.locator('.c8-open').click(); await row.locator('.flag-btn').click();
    assert.equal(await p.evaluate(() => document.getElementById('btn-next').textContent.includes('make the bed')), true);
    for (const id of ['check_5_2', 'check_4_1', 'check_4_5', 'check_5_10']) await p.locator(`#item-wrap-${id} .c8-tk`).click();
    assert.equal(await t.next(), 'Still to do: count the hangers'); await p.fill('#issue-note-check_5_9', 'Only 6 left');
    assert.equal(await t.next(), 'Still to do: water the plants only if dry'); const pl = p.locator('#item-wrap-check_1_8'); await pl.locator('.c8-open').click(); await pl.locator('[data-st="skip"]').click();
    assert.match(await t.next(), /^Next: /);
  } finally { await t.close(); }
});
t0('late report: five questions, never marks today\'s room, and says it is from memory', async () => {
  const t = await start(), p = t.page, day = new Date(Date.now() - 3 * 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
  try {
    await p.fill('#cleaningDate', day); await p.dispatchEvent('#cleaningDate', 'change'); await p.waitForSelector('#c8-late-link:not([hidden])'); assert.equal(await p.isVisible('#c8-rush-link'), false);
    await t.go(8); await p.click('[data-late="did:yes"]'); await p.click('[data-late="find:no"]');
    for (const k of ['preclean', 'afterclean']) { await p.setInputFiles(`#${k}-photo-file`, [t.busy, t.busy, t.busy, t.busy]); await p.waitForFunction(k => __s120.state[k + 'Photos'].length === 4, k); for (const x of ['bed', 'living', 'kitchen', 'bath']) await p.locator(`#c8-ph-${k} .c8-ask [data-c8-to="${x}"]`).click(); }
    assert.equal(await p.textContent('#c8-late-send'), 'Still to do: meter photos and numbers', 'both meter photos are required');
    await t.meters(); await p.click('[data-late="used:usual"]'); await p.waitForFunction(() => document.getElementById('c8-late-send').textContent === 'Send the late report');
    await p.click('#c8-late-send'); await p.waitForSelector('#success-screen.visible', { timeout: 20000 });
    assert.deepEqual(calls(t, 'staff_room_ready_v1'), []); const b = calls(t, 'submit-cleaning')[0];
    assert.equal(b.formData.cleaningDate, day); assert.equal(b.reportKind.late, true); assert.ok(b.allNotes.some(n => n.section === 'Late report' && /from memory/.test(n.text))); assert.ok(!b.checklistDetails.some(s => s.title === 'Confirm & Leave' || s.title === 'House care')); assert.match(b.emailHtml, /Late report, from memory/);
  } finally { await t.close(); }
});
t0('guest is almost here: four checks mark the room ready, the form stays open and is not sent twice as ready; no signal is said', async () => {
  const t = await start({ readyFails: true }), p = t.page;
  try {
    await t.go(9); assert.equal(await p.isDisabled('#c8-rush-ready'), true); for (const r of ['bed', 'fresh', 'safe', 'door']) await p.click(`[data-c8-rush="${r}"]`);
    await p.click('#c8-rush-ready'); await p.waitForFunction(() => /signal is back/.test(document.getElementById('c8-rush-s').textContent), null, { timeout: 20000 });
    assert.equal(await p.evaluate(() => localStorage.getItem('ch_ready_wait_v1')), MANILA_TODAY(), 'it waits on this phone'); assert.equal(calls(t, 'submit-cleaning').length, 0);
    await t.go(0); assert.equal(await p.isVisible('#c8-rush-link'), false);
  } finally { await t.close(); }
});
test.after(() => closeBrowser());
