// A weekend switches on Weekly maintenance while the page boots, and that change saves a draft.
// That boot switch must save no draft, or the Resume question asks about it (found on Saturday 2026-12-19:
// a fresh page asked about its own empty draft and held every photo upload). The clock is fixed, so this runs on any day.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { browserSuite, closeBrowser, openPage, draftOf } from './s120_browser.mjs';

const t0 = await browserSuite(test, assert);
after(async () => { await closeBrowser(); });

const SATURDAY = new Date('2026-12-19T10:00:00+08:00'), MONDAY = new Date('2026-12-21T10:00:00+08:00');
const json = body => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
const answers = { handler: rec => rec.url.includes('/functions/v1/upload-photo') ? json({ ok: true, path: 'p/x', signedUrl: 'https://drive.example.test/up-x' }) : null };
const uploads = t => t.calls.filter(c => c.method === 'POST' && c.url.includes('/upload-photo'));

async function bootAt(when, opts = {}) {
  const t = await openPage({ ...opts, answers });
  await t.page.clock.setFixedTime(when);
  await t.boot();
  await t.page.waitForFunction(() => window.__s120 && window.__s120.state, null, { timeout: 15000 });
  return t;
}
async function jpeg(t) {
  const b64 = await t.page.evaluate(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 300; c.getContext('2d').fillRect(0, 0, 400, 300); return c.toDataURL('image/jpeg', 0.8).split(',')[1]; });
  return { name: 'cap.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(b64, 'base64') };
}
const modalOpen = t => t.page.evaluate(() => document.getElementById('draft-modal').classList.contains('open'));

for (const [day, when] of [['Saturday', SATURDAY], ['Monday', MONDAY]]) {
  t0(`R13 weekend: on a ${day} a fresh page asks no Resume question and a section photo uploads`, async () => {
    const t = await bootAt(when);
    try {
      assert.equal(await t.page.evaluate(() => document.getElementById('weekly-toggle').checked), day === 'Saturday', 'Weekly maintenance is on only on the weekend');
      assert.equal(await modalOpen(t), false, 'no question about a draft the page made itself');
      assert.equal(await t.stored(), null, 'switching Weekly on at boot saves no draft');
      await t.page.setInputFiles('#bedroom-photo-cap', await jpeg(t));
      await t.page.waitForFunction(() => __s120.state.bedroomPhotos[0] && __s120.state.bedroomPhotos[0].status === 'done', null, { timeout: 20000 });
      assert.equal(uploads(t).length, 1);
    } finally { await t.close(); }
  });
}

t0('R13 weekend: on a Saturday a draft saved before the page opened is still asked about', async () => {
  const t = await openPage({ draft: draftOf(), answers });
  await t.page.clock.setFixedTime(SATURDAY);
  await t.boot();
  try {
    await t.page.waitForSelector('#draft-modal.open', { timeout: 15000 });
  } finally { await t.close(); }
});
