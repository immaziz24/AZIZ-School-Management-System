// One-time, safe to re-run: puts the plan gate on the family password-reset function in functions/index.js.
// Only this one function is changed. Deploy it by name only after the owner says yes.
import fs from 'node:fs';
const f = 'functions/index.js'; const raw = fs.readFileSync(f, 'utf8');
if (raw.includes('requireFamilyPortal')) { console.log('already done'); process.exit(0); }
const nl = raw.includes('\r\n') ? '\r\n' : '\n';
const needle = "  const relation = request.data?.relation === 'student' ? 'student' : 'parent';" + nl;
if (raw.split(needle).length !== 2) throw new Error('place not found exactly once');
const out = raw.replace(needle, needle + "  await require('./school-entitlement').requireFamilyPortal(db, HttpsError, schoolId, relation); // Four-plan Phase 03: Light has no parent or student logins." + nl);
fs.writeFileSync(f, out); console.log('edited ' + f);
