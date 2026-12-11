// Phase 09: runs the evidence for each of the 25 capabilities and writes docs/fourplan-acceptance-report.md.
// node scripts\acceptance-report.mjs        (changes nothing except that one report file)
// Status words: VERIFIED (every test passed, no known gap) | PARTIAL (tests pass but a known gap remains) | FAILING (a test failed) | NOT STARTED.
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
const T = (f) => 'tests/' + f + '.test.mjs';
const P3 = [T('fourplan-phase03')]; const P4 = [T('fourplan-phase04'), T('fourplan-autoprice')]; const P5 = [T('fourplan-phase05'), T('fourplan-phase05b'), T('fourplan-phase05c'), T('fourplan-gate05.local')];
const P6 = [T('fourplan-phase06'), T('fourplan-phase06-real'), T('fourplan-phase06-gaps')]; const P7 = [T('fourplan-phase07'), T('fourplan-gst')];
const CAPS = [
  [1, 'Create subscription plans', [...P4, T('plancfg')], 'The four plans (Light, Starter, Elite, Growth) can be edited, but there is no screen to create a fifth plan: plan ids are fixed in code.'],
  [2, 'Edit names and descriptions', [...P4, T('plancfg')], ''],
  [3, 'One-time setup fees', [...P4, T('plancfg')], ''],
  [4, 'Monthly prices', [...P4, T('plancfg')], ''],
  [5, 'Quarterly prices', [...P4, T('plancfg')], ''],
  [6, 'Half-yearly prices', [...P4, T('plancfg')], ''],
  [7, 'Annual prices', [...P4, T('plancfg')], ''],
  [8, 'Manage all 158 IDs', [...P3, T('fourplan-phase05c')], ''],
  [9, 'Enable/disable eligible features', [...P3, T('fourplan-phase08')], 'Per-school on/off exists; the owner must approve the dependency list and the readiness of each feature before publishing.'],
  [10, 'Cumulative inheritance', [...P3, T('fourplan-phase05b')], ''],
  [11, 'Student capacity', [...P4, T('plancfg'), T('quota')], ''],
  [12, 'Staff capacity', [...P4, T('plancfg'), T('quota')], ''],
  [13, 'Storage quotas', [...P4, T('plancfg')], 'Storage limits are enforced by Storage rules; uploads go straight from the browser, so there is no atomic server reservation.'],
  [14, 'Paid add-ons', [T('fourplan-phase06-real'), T('fourplan-phase07')], 'Add-on prices are editable, but add-on invoices do not carry GST yet.'],
  [15, 'Discounts and coupons', [T('billing'), T('fourplan-phase07')], ''],
  [16, 'Free trial duration', [T('billing'), T('fourplan-phase06-real')], 'Trial length (30, 60 or 90 days) is chosen at sign-up. It is not a plan setting the owner edits and publishes.'],
  [17, 'School-specific pricing', P6, 'A special agreed price is kept by the code, but there is no dedicated screen to set one.'],
  [18, 'Upgrades', P6, ''],
  [19, 'Downgrades', P6, ''],
  [20, 'Proration', P7, ''],
  [21, 'Price history', [T('plancfg'), T('fourplan-gate05.local')], 'Price history exists for plan prices. The pricing-management build (drafts, schedule, restore) requested later is not built.'],
  [22, 'Protect existing agreements', [...P6, T('fourplan-gate05.local')], ''],
  [23, 'Preview public changes', [T('fourplan-phase05'), T('fourplan-gate05.local')], ''],
  [24, 'Publish to public website', P5, ''],
  [25, 'Plan subscribers and recurring revenue', P7, 'GST is off by default, and refund management and cancellation management are not built.'],
];
const files = [...new Set(CAPS.flatMap((c) => c[2]))]; const res = {};
for (const f of files) {
  if (!fs.existsSync(f)) { res[f] = { ok: false, why: 'missing file' }; continue; }
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', f], { encoding: 'utf8', timeout: 240000 });
  const pass = Number((r.stdout.match(/^# pass (\d+)/m) || [])[1] || 0); const fail = Number((r.stdout.match(/^# fail (\d+)/m) || [])[1] || 0);
  res[f] = { ok: r.status === 0 && fail === 0 && pass > 0, pass, fail }; if (!res[f].ok && pass + fail === 0) console.log('   (no test result read: ' + String(r.stderr || r.stdout).split('\n').slice(0, 3).join(' | ').slice(0, 200) + ')');
  console.log((res[f].ok ? 'PASS ' : 'FAIL ') + f + '  (' + pass + ' passed, ' + fail + ' failed)');
}
const rows = CAPS.map(([id, name, tests, gap]) => {
  const bad = tests.filter((f) => !res[f].ok); const status = bad.length ? (bad.length === tests.length ? 'FAILING' : 'FAILING') : gap ? 'PARTIAL' : 'VERIFIED';
  return { id, name, status, evidence: tests.map((f) => f.replace('tests/', '')).join(', '), note: bad.length ? 'Failed: ' + bad.join(', ') : gap };
});
const count = (s) => rows.filter((r) => r.status === s).length;
let md = '# AZIZ four-plan roadmap: Phase 09 acceptance report\n\nGenerated ' + new Date().toISOString() + '\n\nVerified ' + count('VERIFIED') + ', partial ' + count('PARTIAL') + ', failing ' + count('FAILING') + ' of 25.\n\n';
md += 'Automatic tests only. Browser, real-device, staging, real-payment and owner-approval checks are separate and not counted here.\n\n| ID | Capability | Status | Evidence | Gap or note |\n|---|---|---|---|---|\n';
for (const r of rows) md += '| ' + String(r.id).padStart(2, '0') + ' | ' + r.name + ' | ' + r.status + ' | ' + r.evidence + ' | ' + r.note + ' |\n';
fs.mkdirSync('docs', { recursive: true }); fs.writeFileSync('docs/fourplan-acceptance-report.md', md);
console.log('\n' + rows.map((r) => String(r.id).padStart(2, '0') + ' ' + r.status.padEnd(9) + r.name).join('\n'));
console.log('\nVerified ' + count('VERIFIED') + ', partial ' + count('PARTIAL') + ', failing ' + count('FAILING') + ' of 25. Report: docs\\fourplan-acceptance-report.md');
