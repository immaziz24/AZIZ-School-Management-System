// AZIZ One release gate (ECO259 to ECO261): reads docs/release-blockers.json and fails if any blocker is still "open".
// Run from the project folder:  node scripts/release-gate.mjs
import { readFileSync } from 'node:fs';
const file = new URL('../docs/release-blockers.json', import.meta.url);
const { blockers } = JSON.parse(readFileSync(file, 'utf8'));
const open = blockers.filter((b) => b.state === 'open');
for (const b of blockers) console.log((b.state === 'open' ? 'OPEN     ' : b.state === 'accepted' ? 'ACCEPTED ' : 'CLOSED   ') + b.id + '  ' + b.title + (b.ownerOnly ? '  [owner only]' : ''));
if (open.length) { console.log('\nNOT READY: ' + open.length + ' open blocker(s).'); process.exit(1); }
console.log('\nREADY: no open blockers.');
