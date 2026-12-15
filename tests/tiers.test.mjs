// s95 returning-guest tiers (Staff 3.4.11): the pure helpers in lib.js and the way app.js draws them on the Today and guest cards.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const CS = createRequire(import.meta.url)('../lib.js');

test('tierLabel: the three tiers map to chip text, everything else draws nothing', () => {
  assert.equal(CS.tierLabel('returning'), 'Returning');
  assert.equal(CS.tierLabel('regular'), 'Regular');
  assert.equal(CS.tierLabel('vip'), 'VIP');
  for (const x of [null, undefined, '', 'gold', 'VIP', 0]) assert.equal(CS.tierLabel(x), null, String(x));
});

test('tierLine: trimmed text only with a known tier; null and blank draw nothing', () => {
  assert.equal(CS.tierLine({ tier: 'regular', tier_line: '  Late checkout when free  ' }), 'Late checkout when free');
  assert.equal(CS.tierLine({ tier: 'vip', tier_line: null }), null);
  assert.equal(CS.tierLine({ tier: 'vip', tier_line: '   ' }), null);
  assert.equal(CS.tierLine({ tier: null, tier_line: 'Orphan line' }), null);
  assert.equal(CS.tierLine({ tier: 'vip', tier_line: 5 }), null);
  assert.equal(CS.tierLine(null), null);
});

test('app.js draws ONE tier (CS.tierBadge, 3.4.87 as text) in both cards; the server benefits line and the ribbon are gone (s119 v4)', () => {
  const app = read('app.js');
  assert.doesNotMatch(app, /CS\.tierParts|A_ribbon|T_ribbon|tp\.line/);
  assert.match(app, /<h2 class="A_name' \+ A_nm\(g\) \+ '">' \+ esc\(g\.guest_name \|\| 'Guest'\) \+ '<\/h2><\/div><p class="sub num T_when">/); assert.match(app, /TC_st\('now', st\.pill\.text, g\)/); assert.match(app, /TC_st\('next', when, n\)/); assert.match(app, /chips \|\| A_idPill\(g\)/); // 3.4.73: the face (left), pill, name and dates in the id column; the chips (or the ID pill) and two buttons under it
  assert.match(app, /A_staying\(g, true\) \+ A_grid\(g, 'house'\) \+ A_goodToKnow\(g, 'house'\) \+ A_perks\(g, 'house'\) \+ \(nl \?/); // s109: the fact grid sits above Good to know (3.4.73: inside Read notes)
  assert.match(app, /<h3 class="ttl' \+ A_nm\(g\) \+ '">' \+ esc\(g\.guest_name \|\| 'Guest'\) \+ '<\/h3><\/div><\/div>' \+ \(CS\.tierBadge\(g\) \? '<div class="TC_st G_tier">' \+ TC_tierTxt\(g\) \+ '<\/div>' : ''\) \+ A_ownerLine\(g, true\) \+ A_perks\(g, kind === 'house' \? 'house' : 'arriving'\)/); // s109: the guest card lists the perks
});

const pill = (tone, icon, text) => '<span class="pill p-' + tone + '">' + icon + CS.esc(text) + '</span>';
test('tierParts: tier + line shows once (no older Returning pill); no tier keeps the older pill; hostile line is escaped', () => {
  const a = CS.tierParts({ tier: 'regular', tier_line: 'Late checkout when free', repeat: true, stay_count: 3 }, true, pill);
  assert.match(a.chip, /Regular/); assert.match(a.line, /Late checkout when free/); assert.equal(a.ret, '');
  const b = CS.tierParts({ tier: null, repeat: true, stay_count: 3 }, true, pill);
  assert.equal(b.chip, ''); assert.equal(b.line, ''); assert.match(b.ret, /Returning · 3rd stay/);
  const c = CS.tierParts({ tier: 'vip', tier_line: '<img src=x onerror=1>' }, false, pill);
  assert.ok(!c.line.includes('<img')); assert.match(c.line, /&lt;img src=x onerror=1&gt;/);
  const d = CS.tierParts({ tier: 'vip', tier_line: null, repeat: true, stay_count: 2 }, false, pill);
  assert.match(d.chip, /star/); assert.match(d.chip, /p-tier-vip/); assert.equal(d.ret, '', 's96: a tier chip means no older Returning pill');
});

test('guests list chip: one tier chip from CS.tierBadge (s120), and only the manual VIP pill carries the star glyph', () => {
  const src = read('guests/G_guests.js');
  assert.ok(src.includes("root.CS.tierBadge({ tier: tier, stay_count: stays })"));
  assert.ok(src.includes("flags.push(G_tierChip(g.tier, g.total_stays, d.vip))"));
  assert.ok(src.includes("p-brand\">' + G_glyph('star') + 'VIP"));
});
