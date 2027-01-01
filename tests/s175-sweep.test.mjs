// s175: 3.11.0. s163 walks every screen of every role in ?demo; the screens 3.11.0 changed open more in place (Filter sheets, the day sheet, More menus, the staying
// switches, Needs you rows). This opens each of those too: every button of every screen once, per role, and checks what it shows by the same rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { D, boot } from './_a_harness.mjs';

const VIEWS = ['#home', '#calendar', '#calendar/notices', '#bookings', '#payex', '#payex/q/demo-req-0', '#payex/q/demo-req-1', '#tasks', '#more', '#money', '#guests', '#stay', '#kpis', '#search', '#help', '#bills', '#system', '#unlock', '#payrates', '#mreview'];
const BROKEN = /\b(undefined|NaN|null)\b|Invalid Date|\[object Object\]/;
const REAL = /\b(Ana|Liza|Ken|Rex|Joy|Mae|Faye|Gio|Hana|Maria|Mariah|Jun Sample|Rene)\b/; // names 3.9 and 3.10 still had in the demo: every person in ?demo reads as made up
const SKIP = /sign-?out|reload|update|theme/; // the bookings list is a script of its own, which this harness does not fetch: its fallback sentence is not a fault here
const nav = async (app, hash) => { app.location.hash = hash; for (const f of app.winListeners.hashchange || []) f(); for (let i = 0; i < 5; i++) { await app.flush(); await new Promise((r) => setTimeout(r, 1)); } };
const demoApp = (role) => {
  const dc = D.client(role);
  return boot({ role, hash: '#home', demo: true, handlers: new Proxy({}, { get: (t, name) => (typeof name === 'string' ? (a) => dc.rpc(name, a) : undefined) }), user: { id: 'demo-' + role } });
};
const shown = (app) => Object.keys(app.els).filter((k) => /^v-|^cs-body$/.test(k)).map((k) => app.els[k].innerHTML || '').join(' ');
const press = async (app, a) => { // a fuller stand-in for the tapped button than app.click gives (some handlers mark the button itself)
  const b = { getAttribute: (k) => (k in a ? a[k] : null), hasAttribute: (k) => k in a, setAttribute() {}, removeAttribute() {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, style: {}, textContent: '', innerHTML: '', focus() {}, closest: () => b, querySelector: () => null, querySelectorAll: () => [], parentElement: null };
  for (const f of app.listeners.click || []) f({ target: b, preventDefault() {}, stopPropagation() {} }); for (let i = 0; i < 3; i++) await app.flush();
};
const words = (h) => h.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const acts = (h) => [...h.matchAll(/<(?:button|a|summary)\b[^>]*\bdata-(?:act|day|tfilter)="[^>]*>/g)].filter((m) => !/\sdisabled[\s>]/.test(m[0])).map((m) => Object.fromEntries([...m[0].matchAll(/\s(data-[\w-]+)="([^"]*)"/g)].map((x) => [x[1], x[2]])));
const sig = (a) => Object.keys(a).sort().map((k) => (k === 'data-act' || k === 'data-k' ? k + '=' + a[k] : k)).join(' ');

for (const role of ['owner', 'admin', 'finance', 'cleaner', 'supplies']) {
  test(role + ': every button of every screen in ?demo opens something whole: no undefined, NaN or null, no "laundry", made-up names only', async () => {
    const app = await demoApp(role), seen = new Set(); let n = 0;
    const check = (at) => {
      const html = shown(app), t = words(html).replace(/Laundry is now called Supplies|The booking calendar could not load, so the month is shown/g, '').replace(/Good (morning|afternoon|evening), Ana|Your name and sign out Ana A Ana|Sign out Ana|Signed in as Ana/g, ''), m = t.match(new RegExp('.{0,40}' + BROKEN.source + '.{0,30}'));
      assert.equal(m, null, at + ': shows ' + (m && m[0]));
      assert.deepEqual((html.match(/(?:href|aria-label|placeholder)="[^"]*"/g) || []).filter((x) => BROKEN.test(x)), [], at + ': a link or a label carries a broken value');
      const w = t.match(/.{0,50}(laundry|This page was blocked|could not load).{0,20}/i); assert.equal(w, null, at + ': ' + (w && w[0]));
      const r = t.match(new RegExp('.{0,40}' + REAL.source + '.{0,20}')); assert.equal(r, null, at + ': a name that reads as real: ' + (r && r[0]));
    };
    for (const h of VIEWS) {
      await nav(app, h); check(role + ' ' + h);
      for (const a of acts(shown(app))) {
        const s = sig(a); if (seen.has(s) || SKIP.test(s)) continue; seen.add(s);
        await nav(app, h); await press(app, a); n++; check(role + ' ' + h + ' > ' + s);
      }
    }
    assert.ok(n > 15, role + ': ' + n + ' buttons opened');
  });
}
