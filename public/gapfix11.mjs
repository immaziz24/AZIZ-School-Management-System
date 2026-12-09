// Gap fixes, batch 11: wording for the benchmark screen (155), the AI draft box (098) and the web-host steps for a custom domain (067). Pure functions.

export const AI_KINDS = [['tagline', 'Tagline'], ['about', 'About and history'], ['vision', 'Vision'], ['mission', 'Mission'], ['news', 'News and announcements'], ['facilities', 'Facilities'], ['seoDesc', 'Search engine description']];
export const AI_NOT_CONFIGURED = 'AI writing is not switched on for this platform yet. You can still use "Generate starter text from my school records" above.';
export const aiErrorText = (error) => (error?.code === 'functions/invalid-argument' ? (error.message || 'Check what you typed.')
  : error?.code === 'functions/resource-exhausted' ? 'You have used the drafts allowed this hour. Try again later.'
  : error?.code === 'functions/permission-denied' ? 'Only the school owner can do this.'
  : 'Could not write a draft. Check the functions are deployed and try again.');

const BAND_TEXT = { 'top quarter': 'in the top quarter of the schools that joined', 'above the middle': 'above the middle of the schools that joined', 'below the middle': 'below the middle of the schools that joined', 'bottom quarter': 'in the bottom quarter of the schools that joined' };
export function benchmarkLine(row, minSchools = 5) {
  if (!row || row.status === 'no-data') return (row?.label ?? 'This measure') + ': not enough records yet to compare.';
  if (row.status === 'suppressed') return row.label + ': you are included. The comparison appears once at least ' + minSchools + ' schools have joined, so no school can be picked out.';
  return row.label + ': yours ' + row.own + '%, ' + (BAND_TEXT[row.band] ?? row.band) + '. Middle of the group ' + row.median + '% (the middle half of schools are between ' + row.p25 + '% and ' + row.p75 + '%), ' + row.n + ' schools.';
}
export const benchmarkErrorText = (error) => (error?.code === 'functions/failed-precondition' ? (error.message || 'Switch on the comparison first.')
  : error?.code === 'functions/resource-exhausted' ? 'Please wait a little before asking again.'
  : 'Could not load the comparison. Check the functions are deployed and try again.');

// What the platform administrator does at the web host once a school's records are in place. The school's own steps stay in the school app.
export function hostingerAttachSteps(domain) {
  const host = String(domain || '').trim().toLowerCase();
  return [
    'Domain: ' + host,
    '1. Sign in to the Hostinger dashboard (hPanel) that hosts azizschoolmanagementsystem.com.',
    '2. Open the Domains section of that hosting plan and add ' + host + ' as a parked (alias) domain, so it shows the same school app. Hostinger has a help article called "How to park a domain at Hostinger".',
    '3. Turn on the free SSL certificate for ' + host + ' and wait for it to show as active. The exact button names can differ a little in hPanel.',
    '4. Back here, press "Check from the server". When the records and the secure certificate are found, and the school has added its TXT proof, the request is verified automatically within half an hour. You can also press "verified" yourself.',
    'If the school has not added the TXT proof, ask it to press "Show me the steps" in its Domains screen and add the extra TXT record.',
  ];
}
