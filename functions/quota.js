// Pricing PRC048 and PRC050: the server keeps the student and staff counts that the plan limits are checked against.
const portalsAllowed = (billing) => !billing || billing.plan !== 'light';

async function recount(db, schoolId, updatedAt) {
  const base = 'schools/' + schoolId;
  if (!(await db.doc(base).get()).exists) return false; // The school is being deleted: do not write anything back.
  const [students, staff] = await Promise.all(['students', 'staff'].map(async (n) => (await db.collection(base + '/' + n).count().get()).data().count));
  await db.doc(base + '/usage/main').set({ students, staff, updatedAt }, { merge: true });
  return true;
}

// For a database trigger. Only an added or removed record changes the count.
const countChanged = (event) => Boolean(event.data && event.data.before.exists !== event.data.after.exists);

module.exports = { portalsAllowed, recount, countChanged };
