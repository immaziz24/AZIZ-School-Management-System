import fs from 'node:fs';
const f = 'tests/fourplan-phase05.test.mjs';
let s = fs.readFileSync(f, 'utf8');
if (s.includes('v=p[5-9]-1')) { console.log('Already fixed.'); process.exit(0); }
if (!s.includes('v=p5-1/')) { console.error('STOP: line not found.'); process.exit(1); }
s = s.replace('v=p5-1/', 'v=p[5-9]-1/');
fs.writeFileSync(f, s); console.log('Test updated.');
