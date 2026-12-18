// Autosave writes nothing while a visit has no work of its own: a fresh page used to store a draft after 60 s,
// and the next reload asked "Resume?" about an empty visit. Real work (even only typed text) is still saved within 60 s.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { browserSuite, closeBrowser, openPage } from './s120_browser.mjs';

const t0 = await browserSuite(test, assert);
after(async () => { await closeBrowser(); });

const MONDAY = new Date('2026-12-21T10:00:00+08:00'), SATURDAY = new Date('2026-12-19T10:00:00+08:00');

// the page runs on a fake clock from the start; boot finishes, then time moves on by hand
async function bootAt(when) {
  const t = await openPage();
  await t.page.clock.install({ time: when });
  await t.boot();
  await t.page.waitForFunction(() => window.__s120 && window.__s120.state, null, { timeout: 15000 });
  await t.page.clock.runFor(2000);   // lets the boot promises and timers settle
  return t;
}

t0('autosave: a fresh page stores no draft after 60 s and a reload asks no Resume question', async () => {
  for (const when of [MONDAY, SATURDAY]) {
    const t = await bootAt(when);
    try {
      await t.page.clock.runFor(130000);   // two autosave ticks
      assert.equal(await t.stored(), null, 'no work, no draft');
      await t.page.reload({ waitUntil: 'domcontentloaded' });
      await t.page.waitForFunction(() => window.__s120 && window.__s120.state, null, { timeout: 15000 });
      await t.page.clock.runFor(2000);
      assert.equal(await t.page.evaluate(() => document.getElementById('draft-modal').classList.contains('open')), false, 'no Resume question');
    } finally { await t.close(); }
  }
});

t0('autosave: only typed text is saved by the next 60 s tick', async () => {
  const t = await bootAt(MONDAY);
  try {
    await t.page.evaluate(() => { const e = document.getElementById('lastGuestName'); e.value = 'Typed Guest'; });   // no event: only the autosave tick can see it
    assert.equal(await t.stored(), null, 'nothing saved before the tick');
    await t.page.clock.runFor(61000);
    const d = JSON.parse(await t.stored());
    assert.equal(d.lastGuestName, 'Typed Guest');
  } finally { await t.close(); }
});

t0('autosave: after boot, a weekend cleaning date still switches Weekly on and saves a draft', async () => {
  const t = await bootAt(MONDAY);
  try {
    assert.equal(await t.page.evaluate(() => document.getElementById('weekly-toggle').checked), false);
    await t.page.evaluate(() => { const e = document.getElementById('cleaningDate'); e.value = '2026-12-26'; e.dispatchEvent(new Event('change', { bubbles: true })); });
    assert.equal(await t.page.evaluate(() => document.getElementById('weekly-toggle').checked), true, 'Weekly is on');
    const d = JSON.parse(await t.stored());
    assert.equal(d.isWeeklyIncluded, true);
    assert.equal(d.cleaningDate, '2026-12-26');
  } finally { await t.close(); }
});
