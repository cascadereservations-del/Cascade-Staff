// s129 (Staff 3.4.47, D-390): "Who is staying" fills itself from the guest record: booker, typed names, record companions.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CS, D, read, boot, HOMEWITH, baseHandlers, stayRow, TODAY } from './_a_harness.mjs';

const GUEST = (o) => Object.assign({ uid: 'stay-1', guest_name: 'Ana Reyes', checkin_date: TODAY, checkout_date: '2026-10-17', checkout_time: '12:00', checkin_time: '14:00', nights: 2, repeat: true, stay_count: 2, tier: 'returning', tier_line: null, notes: null, id_photo_path: null }, o || {});
const ST = (names, v) => ({ names, source: 'staff', suggestion: null, version: v == null ? 1 : v });
const C = (...n) => n.map((x) => ({ name: x, has_photo: false }));
const view = (g) => CS.stayingView(GUEST(g), TODAY);
const home = async (cur, role = 'cleaner', nxt = null) => (await boot({ role, hash: '#home', handlers: baseHandlers(role, { staff_home_v1: () => HOMEWITH([stayRow('Ana Reyes', TODAY, '2026-10-17')], { current_guest: cur, next_guest: nxt }) }) })).els['v-home'].innerHTML;
const block = (h) => { const i = h.indexOf('<div class="S_who'); return i < 0 ? '' : h.slice(i, h.indexOf('</div>', i) + 6); };

test('A: nothing typed - the booker is highlighted, the record companions follow, no Add link', () => {
  const v = view({ staying: ST(''), companions: C('Bo Cruz', 'Cy Cruz') });
  assert.equal(v.main, 'Ana Reyes'); assert.deepEqual(v.others, ['Bo Cruz', 'Cy Cruz']); assert.equal(v.bookerLine, null); assert.equal(v.mode, 'booker');
  assert.deepEqual(view({ staying: ST('') }).others, [], 'no companions on record: nothing below');
});

test('B: typed names include the booker (case and spacing ignored) - booker highlighted, typed others then record companions, no repeats', () => {
  const v = view({ staying: ST('  ana   REYES , Bo Cruz'), companions: C('bo  cruz', 'Cy Cruz', 'ANA reyes') });
  assert.equal(v.main, 'Ana Reyes', 'the booker as on the record'); assert.deepEqual(v.others, ['Bo Cruz', 'Cy Cruz']); assert.equal(v.bookerLine, null);
});

test('C: typed names without the booker - first typed highlighted, the rest and the companions follow, the booker has its own line and is not repeated', () => {
  const v = view({ staying: ST('Bo Cruz, Cy Cruz'), companions: C('cy cruz', 'Di Cruz', 'ana reyes') });
  assert.equal(v.main, 'Bo Cruz'); assert.deepEqual(v.others, ['Cy Cruz', 'Di Cruz']); assert.equal(v.bookerLine, 'Ana Reyes'); assert.equal(v.mode, 'other');
  assert.equal(view({ staying: ST('Bo Cruz') }).bookerLine, 'Ana Reyes');
});

// 3.8.3 lane E retired: D: no booker name and nothing typed gives no main name; the link shows for editors o | the staying-names block lived on the classic Today card, which is no longer drawn (the Staying now row opens the guest card)

// 3.8.3 lane E retired: companions absent (server not yet changed), null or malformed: the block shows the b | the staying-names block lived on the classic Today card, which is no longer drawn (the Staying now row opens the guest card)

// 3.8.3 lane E retired: labels: Companion for one name, Companions for several; Staying tonight only on the | the staying-names block lived on the classic Today card, which is no longer drawn (the Staying now row opens the guest card)

// 3.8.3 lane E retired: read-only roles see the block and the companions with no Change control; editors get | the staying-names block lived on the classic Today card, which is no longer drawn (the Staying now row opens the guest card)

// 3.8.3 lane E retired: every name is escaped, in the main line, the companions and the booker', async () => | the staying-names block lived on the classic Today card, which is no longer drawn (the Staying now row opens the guest card)

// 3.8.3 lane E retired: the Up next card draws the same block (case A with the demo companion)', async () => | the staying-names block lived on the classic Today card, which is no longer drawn (the Staying now row opens the guest card)

test('the Change control still opens the sheet prefilled with the typed names only (not the record companions)', async () => {
  const app = await boot({ role: 'cleaner', hash: '#home', handlers: baseHandlers('cleaner', { staff_home_v1: () => HOMEWITH([stayRow('Ana Reyes', TODAY, '2026-10-17')], { current_guest: GUEST({ staying: ST('Bo Cruz', 3), companions: C('Cy Cruz') }) }) }) });
  await app.click({ 'data-act': 'stay-open', 'data-uid': 'stay-1' });
  assert.match(app.els['cs-body'].innerHTML, /<input id="stay-names"[^>]*value="Bo Cruz"/);
});

test('demo: every role keeps the companions; phone, e-mail and Messenger still go only to admin-side roles; case B now, case A next', async () => {
  const now = new Date('2026-10-15T04:30:00Z');
  for (const role of ['owner', 'admin', 'cleaner', 'laundry', 'finance']) {
    const d = (await D.client(role, now).rpc('staff_home_v1')).data, c = d.current_guest, n = d.next_guest;
    assert.deepEqual(c.companions.map((x) => x.name), ['Demo Companion One', 'Demo Companion Two'], role); assert.deepEqual(n.companions.map((x) => x.name), ['Demo Companion Three'], role);
    const vc = CS.stayingView(c, d.today), vn = CS.stayingView(n, d.today);
    assert.equal(vc.main, 'Demo Guest One'); assert.deepEqual(vc.others, ['Demo Companion One', 'Demo Companion Two'], 'case B'); assert.equal(vn.main, 'Demo Guest Two'); assert.deepEqual(vn.others, ['Demo Companion Three'], 'case A');
  }
  for (const role of ['cleaner', 'laundry']) { const c = (await D.client(role, now).rpc('staff_home_v1')).data.current_guest; assert.ok(!('phone' in c) && !('email' in c) && !('messenger' in c), role); }
});

test('CSS: the staying block wraps long names, the Change control has its own column and a 56 x 44 tap box, no nowrap, dead classes gone', () => {
  const css = read('styles.css'), rule = (sel) => new RegExp('(?:^|\\n)' + sel.replace(/[.>+ ]/g, (c) => '\\' + c) + ' \\{([^}]*)\\}').exec(css);
  const chg = rule('.S_chg')[1]; assert.match(chg, /min-width: 56px/); assert.match(chg, /min-height: var\(--touch, 44px\)/); assert.match(chg, /grid-column: 3/); assert.match(chg, /text-decoration: underline/); assert.doesNotMatch(chg, /position: absolute/);
  assert.match(rule('.S_main')[1], /overflow-wrap: anywhere/); assert.match(rule('.S_main')[1], /background: var\(--v5-fill/); assert.match(rule('.S_sub')[1], /overflow-wrap: anywhere/);
  assert.match(rule('.S_who')[1], /grid-template-columns: 36px minmax\(0, 1fr\) auto/); assert.match(rule('.S_who.S_ro')[1], /grid-template-columns: 36px minmax\(0, 1fr\)/);
  for (const c of ['S_who', 'S_k', 'S_main', 'S_sub', 'S_chg']) assert.doesNotMatch(rule('.' + c)[1], /nowrap/, c);
  for (const dead of ['S_line', 'S_person', 'S_mk', 'S_n']) assert.doesNotMatch(css, new RegExp('\\.' + dead + '[ ,.{]'), dead + ' has no user left');
  const app = read('app.js'); assert.doesNotMatch(app, /S_person|S_mk|class="S_line"/);
});

test('release pins: 3.4.70 and cs-shell-v145', () => {
  assert.equal(JSON.parse(read('package.json')).version, '3.11.0'); assert.match(read('app.js'), /version: '3.11.0'/); assert.match(read('sw.js'), /CACHE_NAME = 'cs-shell-v145'/); assert.match(read('app.js'), /var PC_SHELL = 'cs-shell-v145';/);
});

// 3.8.3 lane E retired: F2: no booker name, nothing typed, companions on record - the first companion is hig | the staying-names block lived on the classic Today card, which is no longer drawn (the Staying now row opens the guest card)

// 3.8.3 lane E retired: F1: the ID photo owner is a companion on record - no second "Staying:" line, the nam | the staying-names block lived on the classic Today card, which is no longer drawn (the Staying now row opens the guest card)

// 3.8.3 lane E retired: F1: with g.staying absent (older SQL payload) the owner line still draws', async () | the staying-names block lived on the classic Today card, which is no longer drawn (the Staying now row opens the guest card)

test('F3: the Inventory supply receipt-line card keeps its own align-items (the global .S_line rule is gone)', () => {
  const k = read('kpi/K_kpi.css'); assert.match(k, /\.S_line \{[^}]*align-items: center;/);
  assert.match(k, /\.S_line \{[^}]*font: 400 var\(--v5-t-body\)\/1\.4 var\(--font-ui\);/); assert.match(k, /\.S_line \{[^}]*overflow-wrap: anywhere;/);
});

test('R1-1: the Calendar next-arrival card still says who is staying when the ID is a companion ID and nothing is typed; typed names hide it (old rule)', async () => {
  const cal = async (g, role) => (await boot({ role, hash: '#calendar', handlers: baseHandlers(role, { staff_home_v1: () => HOMEWITH([stayRow('Ana Reyes', TODAY, '2026-10-17')], { next_guest: g }) }) })).els['v-calendar'].innerHTML;
  const n = (h) => (h.match(/Staying: Eliza Acaso/g) || []).length;
  for (const role of ['cleaner', 'owner']) {
    assert.equal(n(await cal(GUEST({ id_photo_name: 'Eliza Acaso', staying: ST(''), companions: C('Eliza Acaso') }), role)), 1, role);
    assert.equal(n(await cal(GUEST({ id_photo_name: 'Eliza Acaso', staying: ST('Bo Cruz'), companions: C('Eliza Acaso') }), role)), 0, role + ' typed names');
  }
});

// s129 round 3: the ID photo owner's name shows exactly once on a guest card (the Staying block or the owner line, never neither, never both)
const OWN = (o) => GUEST(Object.assign({ guest_name: 'Joseph Ewing', id_photo_name: 'Eliza Acaso', staying: ST('') }, o || {}));
const count = (h, s) => h.split(s).length - 1;
// 3.4.73: the Next card is open only for an arrival today or tomorrow, so these cases arrive tomorrow (2026-10-16)
const upnext = async (g, role) => { const h = await home(GUEST({ checkin_date: '2026-10-10' }), role, Object.assign(g, { uid: 'stay-2', checkin_date: '2026-10-16', checkout_date: '2026-10-18' })); return h.slice(h.indexOf('T_upnext')); };

// 3.8.3 lane E retired: R3-1: Today, cleaner, companions key absent, photo owner not in the block - "Staying | the staying-names block lived on the classic Today card, which is no longer drawn (the Staying now row opens the guest card)

// 3.8.3 lane E retired: R3-2: Up next card, same case - the owner line draws once', async () => { | the staying-names block lived on the classic Today card, which is no longer drawn (the Staying now row opens the guest card)

test('R3-3: owner role, photo owner is a companion on record - no owner line, the name appears once', async () => {
  const t = await home(OWN({ companions: C('Eliza Acaso') }), 'owner');
  assert.equal(count(t, 'Staying: Eliza Acaso'), 0); assert.equal(count(t, 'With Eliza'), 1, '3.8.3: the admin card lists the companion by first name once'); assert.equal(count(t, 'Eliza Acaso'), 0);
});

// 3.8.3 lane E retired: R3-4: photo owner differing only in case and spacing from a companion counts as show | the staying-names block lived on the classic Today card, which is no longer drawn (the Staying now row opens the guest card)

// 3.8.3 lane E retired: R3-5: typed names include the photo owner - no owner line, the name appears once', a | the staying-names block lived on the classic Today card, which is no longer drawn (the Staying now row opens the guest card)
