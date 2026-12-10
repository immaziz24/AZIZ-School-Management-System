// One-time, safe to re-run: adds the "Feature Manager (draft)" screen to Super Admin.
// Edits public/admin.mjs, public/admin.html and .htaccess in place (keeps line endings).
import fs from 'node:fs';
const edit = (file, check, fn) => {
  const raw = fs.readFileSync(file, 'utf8'); if (check.test(raw)) return console.log('already done: ' + file);
  const nl = raw.includes('\r\n') ? '\r\n' : '\n'; const out = fn(raw, nl);
  if (out === raw) throw new Error('could not edit ' + file); fs.writeFileSync(file, out); console.log('edited: ' + file);
};
edit('public/admin.mjs', /name === 'planregistry'/, (s) => s
  .replace("plantools: 'Plan tools',", "plantools: 'Plan tools', planregistry: 'Feature Manager (draft)',")
  .replace(/(    else if \(name === 'plantools'\)[^\n]*\n)/, (m) => m + "    else if (name === 'planregistry') { const m = await import('./plan-registry-admin.mjs?v=fp2-1'); await m.viewPlanRegistry({ h, show, toast }); }" + (s.includes('\r\n') ? '\r\n' : '\n')));
edit('public/admin.html', /data-r="planregistry"/, (s, nl) => s.replace(/(\s*<a class="item" data-r="plantools" href="#\/plantools">Plan tools<\/a>)/, (m) => m + nl + '      <a class="item" data-r="planregistry" href="#/planregistry">Feature Manager (draft)</a>'));
edit('.htaccess', /plan-registry-admin\\\.mjs/, (s) => s.replace('|plans2-admin\\.mjs|', '|plans2-admin\\.mjs|plan-registry-admin\\.mjs|'));
