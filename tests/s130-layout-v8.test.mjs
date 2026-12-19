// Staff 3.4.86 (layout v8, owner approved 2026-12-15): the 25 tightening changes across every tab. Rendered where the harness can, CSS by rule.
import test from 'node:test';
import assert from 'node:assert/strict';
import { read, boot, HOMEWITH, baseHandlers, stayRow } from './_a_harness.mjs';

const GUEST = (o) => Object.assign({ uid: 'stay-1', guest_name: 'Ana Reyes', checkin_date: '2026-10-13', checkout_date: '2026-10-16', checkout_time: '12:00', checkin_time: '14:00', nights: 3, repeat: true, stay_count: 2, tier: 'returning', id_photo_path: null }, o || {});
const home = async (g, role) => (await boot({ role: role || 'cleaner', hash: '#home', handlers: baseHandlers(role || 'cleaner', { staff_home_v1: () => HOMEWITH([stayRow('Ana Reyes', '2026-10-13', '2026-10-16')], { current_guest: g }) }) })).els['v-home'].innerHTML;
const css = read('styles.css');

test('Today: Out tomorrow with no nights after it; the staying line is inline with no initials; chips split by count', async () => {
  const h = (await home(GUEST())).replace(/ /g, ' ');
  assert.match(h, /<strong class="A_key">Out tomorrow 12:00 noon<\/strong><\/p>/, 'owner 2026-12-15: drop "1 night" so the line stays beside the photo');
  assert.doesNotMatch(h, /A_key">Out tomorrow[^<]*<\/strong> · /);
  assert.match(css, /\.TC_chips\.TC_n2 \{[^}]*repeat\(2, minmax\(0, 1fr\)\)/); assert.match(css, /\.TC_chips\.TC_n1 \{[^}]*justify-content: start/);
  assert.match(css, /\.TC_btn \{ min-height: 40px;/);
});

test('Calendar: the Month and Bookings switch sits in the month row; warnings are one card; Edit booking and Add guest details share a row', () => {
  const app = read('app.js');
  assert.match(app, /<div class="calhdr K_hdr"><div class="K_nav">/); assert.match(css, /\.calhdr\.K_hdr \{[^}]*justify-content: space-between/);
  assert.match(app, /<ul class="wlist W_one">/); assert.match(app, /<li class="W_fold"><details><summary class="wbtn">/); assert.match(app, /if \(sys\.length > 1\)/, 'one system check stays a plain row');
  assert.match(css, /\.W_fold > details\[open\] \.W_show \{ display: none; \}/); assert.match(css, /\.W_fold > details > summary > \.W_show \{ flex: none; margin-left: auto; \}/, 'Show sits on the right');
  assert.match(app, /'<div class="G_acts">' \+ acts \+ '<\/div>'/); assert.match(css, /\.G_acts \{[^}]*grid-auto-flow: column; grid-auto-columns: minmax\(0, 1fr\)/);
});

test('More: a search bar with no heading; the phone check lives under This phone even once the app is installed', async () => {
  const h = (await boot({ role: 'cleaner', hash: '#more', handlers: baseHandlers('cleaner') })).els['v-more'].innerHTML;
  assert.match(h, /<a class="card glass M_search" href="#search">/); assert.doesNotMatch(h, /<div class="A_label">Search<\/div>/);
  assert.doesNotMatch(css, /\.F_group:has\(> #install-card\[hidden\]\) \{ display: none; \}/, 'that rule hid the whole This phone group once installed');
});

test('Inventory on the laundry home: two 56 px buttons side by side, no sub-lines', () => {
  assert.match(css, /\.K_inv-row\.K_inv2 \{[^}]*repeat\(2, minmax\(0, 1fr\)\)/); assert.match(css, /\.K_inv2 > \.K_inv-btn \{[^}]*min-height: 56px/);
  assert.match(read('app.js'), /'<div class="K_inv-row' \+ \(two \? ' K_inv2' : ''\)/);
});

test('KPIs: one Electricity or Water switch moves both charts; no empty month row on Utility', () => {
  const k = read('kpi/K_kpi.js');
  assert.match(k, /if \(act === 'unit'\) \{ memory\.day = memory\.avg = /); assert.match(k, /'<div class="KU_unit">' \+ segTabs\('unit', 'Electricity or water, both charts'/);
  assert.match(k, /'<div class="K_head">' \+ \(mo \?/); assert.match(read('kpi/K_kpi.css'), /\.KU_tiles > \.KU_row:last-child:nth-child\(odd\) \{ grid-column: 1 \/ -1; \}/);
});

test('Tasks: the + sits filled in the top bar for managers; Calendar header wraps rather than overflow; three tiles only without a phone number', () => {
  assert.match(read('app.js'), /'<button class="iconbtn A_add" type="button" data-act="' \+ esc\(o\.add\.act\)/);
  assert.match(css, /\.calhdr\.K_hdr \{[^}]*flex-wrap: wrap/); assert.match(read('app.js'), /t\.length === 3 && !\/T_call\/\.test/);
});
