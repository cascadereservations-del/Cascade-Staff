// Reports the faults this version has and the live version does not:   node tests/walk-compare.mjs <walk of main> <walk of this version>
// Old faults never stop a release. New ones do, and so does a main screen that no longer opens: exit 1. Also lists the screens that look different, so a person looks only at those.
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const [liveDir, newDir] = process.argv.slice(2);
const read = (d) => JSON.parse(readFileSync(join(d, 'walk.json'), 'utf8'));
const live = read(liveDir), now = read(newDir);
const same = (f) => f.replace(/\d+(\.\d+)?/g, '#');   // 38x44 and 36x44 are the same fault
const old = new Set(Object.keys(live.faults).map(same));
const fresh = Object.entries(now.faults).filter(([f]) => !old.has(same(f)));
const gone = Object.keys(live.faults).length - Object.keys(now.faults).filter((f) => old.has(same(f))).length;
const looks = now.screens.filter((h) => live.pictures[h] && now.pictures[h] && live.pictures[h].sha !== now.pictures[h].sha);
const missing = now.start.filter((h) => live.pictures[h] && !now.pictures[h]);
const added = now.screens.filter((h) => !live.pictures[h]), lost = live.screens.filter((h) => !now.pictures[h]);
const md = [`### ${now.role}: ${fresh.length ? fresh.length + ' new fault' + (fresh.length > 1 ? 's' : '') : 'no new faults'}`, '',
  `${now.screens.length} screens opened, ${now.taps} buttons tapped. ${old.size} old fault${old.size === 1 ? '' : 's'} on the live version, ${Math.max(0, gone)} of them gone.`, '',
  ...fresh.map(([f, where]) => `- **${f.replace(/[|<>*]/g, ' ')}** on ${where.slice(0, 3).join(', ')}${where.length > 3 ? ` and ${where.length - 3} more` : ''}`), '',
  `Screens that look different: ${looks.join(' ') || 'none'}`, ...(added.length ? [`New screens: ${added.join(' ')}`] : []), ...(lost.length ? [`Screens no longer there: ${lost.join(' ')}`] : []), ...missing.map((h) => `- **The main screen ${h} no longer opens**`), ''].join('\n');
console.log(md);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n');
process.exit(fresh.length || missing.length ? 1 : 0);
