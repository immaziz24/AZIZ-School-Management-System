// One-time, safe to re-run: adds the "Plan overview" screen and the tab bar that joins the plan screens in Super Admin.
// Edits public/admin.mjs, public/admin.html and .htaccess in place (keeps line endings). Run apply-registry-screen.mjs first.
import fs from 'node:fs';
const edit = (file, check, fn) => {
  const raw = fs.readFileSync(file, 'utf8'); if (check.test(raw)) return console.log('already done: ' + file);
  const nl = raw.includes('\r\n') ? '\r\n' : '\n'; const out = fn(raw, nl);
  if (out === raw) throw new Error('could not edit ' + file); fs.writeFileSync(file, out); console.log('edited: ' + file);
};
edit('public/admin.mjs', /name === 'planhub'/, (s, nl) => {
  let o = s.replace("planregistry: 'Feature Manager (draft)',", "planregistry: 'Feature Manager (draft)', planhub: 'Plan overview',");
  o = o.replace(/(    else if \(name === 'planregistry'\)[^\r\n]*\r?\n)/, (m) => m + "    else if (name === 'planhub') { const m = await import('./plan-hub-admin.mjs?v=fp4-1'); await m.viewPlanHub({ h, show, toast }); }" + nl);
  o = o.replace("  addEventListener('hashchange', route);", "  addEventListener('hashchange', route);" + nl + "  import('./plan-hub-admin.mjs?v=fp4-1').then((m) => m.installPlanBar(h)).catch(() => {}); // one tab bar above every plan screen");
  return o;
});
edit('public/admin.html', /data-r="planhub"/, (s, nl) => s.replace(/(\s*<a class="item" data-r="plans" href="#\/plans">Plans and pricing<\/a>)/, (m) => nl + '      <a class="item" data-r="planhub" href="#/planhub">Plan overview</a>' + m));
edit('.htaccess', /plan-hub-admin\\\.mjs/, (s) => s.replace('|plans2-admin\\.mjs|', '|plans2-admin\\.mjs|plan-hub-admin\\.mjs|'));
