'use strict';
// Feature 156: email alerts for custom approval workflows. When a request reaches a new step, the people with that
// role in the school are emailed; when it is approved or rejected, the sender is emailed. Sent through the platform's
// Resend settings. Only requests made with the step-based model (a "chain") are handled.
const ROLE_NAMES = { teacher: 'Teacher', principal: 'Principal', accountant: 'Accountant', office: 'Office staff', staff: 'Non-teaching staff', owner: 'Owner' };

// Pure: what to send for one change of a request. No reads, no writes.
function plan(before, after) {
  if (!after || !Array.isArray(after.chain)) return null;
  if (before && before.stage === after.stage) return null;
  if (after.chain.includes(after.stage)) {
    return { kind: 'step', role: after.stage, skip: [after.author, ...(after.deciders || [])],
      subject: 'Approval needed: ' + after.label,
      text: (after.name || 'A staff member') + ' sent a request that now waits for you (' + ROLE_NAMES[after.stage] + ', step ' + (after.step + 1) + ' of ' + after.chain.length + ').\n\n'
        + 'Workflow: ' + after.label + '\nDetails: ' + after.details + (after.amount ? '\nAmount: INR ' + after.amount.toLocaleString('en-IN') : '')
        + '\n\nSign in to the school app and open Approvals to decide.' };
  }
  if (['approved', 'rejected'].includes(after.stage)) {
    const keys = Object.keys(after.decisions || {}).sort();
    const last = keys.length ? after.decisions[keys[keys.length - 1]] : null;
    return { kind: 'final', uid: after.author,
      subject: 'Your request was ' + after.stage + ': ' + after.label,
      text: 'Your request "' + after.details + '" (' + after.label + ') was ' + after.stage
        + (last ? ' by the ' + (ROLE_NAMES[last.role] || 'approver') + (last.note ? '. Note: ' + last.note : '') : '') + '.\n\nSign in to the school app to see the full history.' };
  }
  return null;
}

function makeFlowNotifier({ db, getAuth, sendEmail, logger }) {
  const emailOf = async (uid) => { try { return (await getAuth().getUser(uid)).email || ''; } catch { return ''; } };
  return async function notify(schoolId, before, after) {
    const p = plan(before, after);
    if (!p) return { sent: 0 };
    const school = (await db.doc('schools/' + schoolId).get()).data() || {};
    const prefix = school.name ? school.name + ': ' : '';
    let uids = [];
    if (p.kind === 'final') uids = [p.uid];
    else {
      const members = await db.collection('schools/' + schoolId + '/members').where('role', '==', p.role).where('active', '==', true).get();
      uids = members.docs.map((m) => m.id).filter((id) => !p.skip.includes(id));
    }
    let sent = 0;
    for (const uid of uids.slice(0, 20)) {
      const to = await emailOf(uid);
      if (!to || to.endsWith('@login.aziz.school')) continue;
      const result = await sendEmail({ to, subject: prefix + p.subject, text: p.text }).catch((e) => ({ ok: false, error: String(e) }));
      if (result.ok) sent += 1; else logger.warn('Workflow email not sent', { schoolId, uid, hint: result.hint || result.error || '' });
    }
    return { sent };
  };
}

module.exports = { plan, makeFlowNotifier, ROLE_NAMES };
