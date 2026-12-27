// Staff 3.4.88 (owner 2026-12-15, "Make them text"): the Calendar "Next 14 days" rows say Settled in and Next as coloured text, the tier as coloured words, no pills. 3.11.0 (board CalendarAfter): Here now and Next as one word, the tier in the line under the name.
import test from 'node:test';
import assert from 'node:assert/strict';
import { read, boot, HOMEWITH, baseHandlers, stayRow, TODAY } from './_a_harness.mjs';

const cur = { uid: 'stay-1', guest_name: 'Ana Reyes', checkin_date: '2026-10-14', checkout_date: '2026-10-17', checkout_time: '12:00', nights: 3, repeat: true, stay_count: 2, tier: 'returning' };

test('Calendar list: the Now row ends in the words Here now, not a pill', async () => {
  const cal = (await boot({ role: 'owner', hash: '#calendar', handlers: baseHandlers('owner', { staff_home_v1: () => HOMEWITH([stayRow('Ana Reyes', '2026-10-14', '2026-10-17')], { current_guest: cur }) }) })).els['v-calendar'].innerHTML;
  assert.match(cal, /<span class="LC_st LC_ok">Here now<\/span><svg/);
  assert.doesNotMatch(cal, /class="pill p-(info|ok)">[\s\S]{0,200}?(Settled in|Here now|Next)<\/span>/);
  assert.match(cal, /Until 17 Oct, 12:00 noon[^<]*Returning<\/span>/);
});

test('3.4.88 CSS: the list tier has no chip background, the time bar keeps its own height rule', () => {
  const css = read('styles.css');
  assert.match(css, /\.TC_tier \{ flex: none; justify-self: start; display: inline-flex; align-items: center; gap: 4px; font: [^}]*color: var\(--v5-ink-2\); \}/);
  assert.doesNotMatch(css, /\.TC_tier\.T_c-vip \{/);
  assert.match(css, /\.TC_tlb > \.TC_s \{ display: block; height: 14px; \}/);
  assert.doesNotMatch(css, /\n\.TC_s \{ display: block; height: 14px; \}/);
});
