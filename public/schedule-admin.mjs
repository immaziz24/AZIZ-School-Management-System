// Super Admin: Timetable planner oversight (Academic Scheduling ATS140, ATS150). Totals and error records per place, never anyone's timetable.
// The pause switch stops changes in the planner (everywhere, or for one place); published timetables keep working. No reason box: the Super Admin's own action.
export async function viewScheduleAdmin({ h, show, toast, callFn }) {
  const box = h('div', {}); show(h('div', {}, h('h2', {}, 'Timetable planner'), h('p', { class: 'muted' }, 'Counts and errors from every place that uses the planner. You never see or change a timetable here.'), box));
  const load = async () => {
    box.replaceChildren(h('p', { class: 'muted' }, 'Loading.')); let r; try { r = await callFn('scheduleOversight', { action: 'summary' }); } catch (e) { box.replaceChildren(h('p', { class: 'muted' }, 'Could not load: ' + ((e && e.message) || 'error'))); return; }
    const set = async (data, msg) => { try { await callFn('scheduleOversight', { action: 'setFlag', ...data }); toast(msg); load(); } catch (e) { toast((e && e.message) || 'Could not change it.'); } };
    const when = (n) => (n ? new Date(n).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
    box.replaceChildren(
      h('div', { class: 'row', style: 'gap:.6rem;flex-wrap:wrap;margin:.5rem 0' }, ...[['Places', r.totals.places], ['With a published timetable', r.totals.published], ['Errors in 7 days', r.totals.errors7d], ['Waiting to publish', r.totals.queued]].map(([l, v]) => h('div', { class: 'card', style: 'padding:.7rem 1rem;min-width:9rem' }, h('div', { style: 'font-size:1.5rem;font-weight:700' }, String(v)), h('div', { class: 'muted' }, l)))),
      h('div', { class: 'card', style: 'padding:.8rem 1rem;margin:.5rem 0' }, h('b', {}, r.flag.paused ? 'Planner changes are PAUSED everywhere' : 'Planner changes are on everywhere'), ' ',
        h('button', { class: 'btn' + (r.flag.paused ? ' gold' : ''), onclick: () => set({ paused: !r.flag.paused }, r.flag.paused ? 'Planner changes are on again.' : 'Planner changes are paused everywhere.') }, r.flag.paused ? 'Turn changes back on' : 'Pause changes everywhere')),
      r.places.length ? h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, ...['Place', 'Kind', 'Live version', 'Last published', 'Errors (7 days)', 'Last error', 'Waiting', ''].map((x) => h('th', {}, x)))),
        h('tbody', {}, ...r.places.map((p) => h('tr', {}, h('td', {}, p.name), h('td', {}, p.kind), h('td', {}, p.activeVersion ? 'v' + p.activeVersion : '—'), h('td', {}, when(p.publishedAt)), h('td', {}, String(p.errors7d)), h('td', {}, p.lastError || '—'), h('td', {}, String(p.queued)),
          h('td', {}, h('button', { class: 'btn sm', onclick: () => set({ place: p.place, paused: !p.paused }, p.paused ? 'Changes are on again for ' + p.name + '.' : 'Changes are paused for ' + p.name + '.') }, p.paused ? 'Turn on' : 'Pause')))))) : h('p', { class: 'muted' }, 'No place has saved a period setup yet.'));
  };
  load();
}
