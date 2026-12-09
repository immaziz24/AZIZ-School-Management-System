// Gap fixes, batch 13: hostel visitors and incidents (144), phone-notification delivery state (150) and the storage ledger (157). Pure functions.

export const INCIDENT_KINDS = [['health', 'Health'], ['discipline', 'Discipline'], ['safety', 'Safety'], ['property', 'Property'], ['other', 'Other']];
export const TIME_TEXT = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

// A visitor to a boarder. Time out stays empty until the visitor leaves.
export function visitorLine(item) {
  return item.date + ' - ' + item.visitor + (item.relation ? ' (' + item.relation + ')' : '') + ' visited ' + item.studentName
    + ' - in ' + item.timeIn + (item.timeOut ? ', out ' + item.timeOut : ', still inside') + (item.note ? ' (' + item.note + ')' : '');
}
export const stillInside = (items) => items.filter((v) => !v.timeOut && v.date);

export function incidentLine(item) {
  const label = (INCIDENT_KINDS.find(([key]) => key === item.kind) ?? [0, 'Other'])[1];
  return item.date + ' - ' + label + ' - ' + item.studentName + ' - ' + item.detail
    + (item.status === 'resolved' ? ' - RESOLVED' + (item.resolvedOn ? ' ' + item.resolvedOn : '') + (item.action ? ' (' + item.action + ')' : '') : ' - OPEN');
}
export function incidentSummary(items) {
  const open = items.filter((i) => i.status !== 'resolved').length;
  return items.length ? open + ' open, ' + (items.length - open) + ' resolved.' : 'No incidents recorded.';
}
// Open incidents first, then newest.
export const incidentOrder = (a, b) => (a.status === 'resolved') - (b.status === 'resolved') || String(b.date).localeCompare(String(a.date));

// What the owner sees for one notice or fee reminder sent to phones.
export function deliveryLine(entry) {
  const what = entry.title ? '"' + entry.title + '"' : 'A notification';
  const when = entry.day ? entry.day + ' - ' : '';
  switch (entry.state) {
    case 'sent': return when + what + ': sent to ' + entry.sent + ' phone' + (entry.sent === 1 ? '' : 's') + '.';
    case 'held': return when + what + ': held for quiet hours. It goes out when they end' + (entry.releaseOn ? ' (' + entry.releaseOn + ')' : '') + '.';
    case 'no-phones': return when + what + ': no family phone has notifications turned on, so nothing was sent.';
    case 'limited': return when + what + ': not sent. Your school sent too many phone notifications this hour.';
    case 'failed': return when + what + ': could not be sent. Try again.';
    default: return when + what + ': waiting.';
  }
}
export function deliverySummary(entries) {
  const count = (state) => entries.filter((e) => e.state === state).length;
  if (!entries.length) return 'No phone notifications yet.';
  return entries.length + ' recent: ' + count('sent') + ' sent, ' + count('held') + ' held, ' + (count('no-phones') + count('limited') + count('failed')) + ' not delivered.';
}

// The storage ledger: every time extra storage is added or ended, with the allowance before and after.
export function ledgerLine(entry, mbText) {
  const size = mbText ? mbText(entry.mb) : entry.mb + ' MB';
  const money = entry.kind === 'grant' ? (entry.invoiced ? ', invoiced Rs ' + entry.invoiced : '') : (entry.creditInr ? ', credit Rs ' + entry.creditInr : '');
  return entry.day + ' - ' + (entry.kind === 'grant' ? 'Added ' : 'Ended ') + size + ' - allowance ' + (mbText ? mbText(entry.before) : entry.before) + ' to ' + (mbText ? mbText(entry.after) : entry.after) + money;
}
