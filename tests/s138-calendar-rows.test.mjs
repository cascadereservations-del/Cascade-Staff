// Staff 3.4.88 (owner 2026-12-15, "Make them text"): the Calendar "Next 14 days" rows say Settled in and Next as coloured text, the tier as coloured words, no pills.
import test from 'node:test';
import assert from 'node:assert/strict';
import { read, boot, HOMEWITH, baseHandlers, stayRow, TODAY } from './_a_harness.mjs';

const cur = { uid: 'stay-1', guest_name: 'Ana Reyes', checkin_date: TODAY, checkout_date: '2026-10-17', checkout_time: '12:00', nights: 2, repeat: true, stay_count: 2, tier: 'returning' };

test('Calendar list: the Now row ends in blue "Settled in" text, not a pill', async () => {
  const cal = (await boot({ role: 'owner', hash: '#calendar', handlers: baseHandlers('owner', { staff_home_v1: () => HOMEWITH([stayRow('Ana Reyes', TODAY, '2026-10-17')], { current_guest: cur }) }) })).els['v-calendar'].innerHTML;
  assert.match(cal, /<span class="TC_s TC_sn"><svg[^>]*data-i="check"[^>]*><\/svg><span>Settled in<\/span><\/span><svg/);
  assert.doesNotMatch(cal, /class="pill p-(info|ok)">[\s\S]{0,200}?(Settled in|Next)<\/span>/);
  assert.match(cal, /<span class="TC_tier TC_t-returning">/);
});

test('3.4.88 CSS: the list tier has no chip background, the time bar keeps its own height rule', () => {
  const css = read('styles.css');
  assert.match(css, /\.TC_tier \{ flex: none; justify-self: start; display: inline-flex; align-items: center; gap: 4px; font: [^}]*color: var\(--v5-ink-2\); \}/);
  assert.doesNotMatch(css, /\.TC_tier\.T_c-vip \{/);
  assert.match(css, /\.TC_tlb > \.TC_s \{ display: block; height: 14px; \}/);
  assert.doesNotMatch(css, /\n\.TC_s \{ display: block; height: 14px; \}/);
});
