// A small in-memory stand-in for Firestore, used by the Mark 5 batch D tests to run the real function text. Synthetic data only.
// Supports doc get/set/update/create/delete, collections with where/orderBy/limit/select/count/get, transactions, and increment/delete markers.
export class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
export const FieldValue = { increment: (n) => ({ __inc: n }), delete: () => ({ __del: true }) };
export const Timestamp = { now: () => ({ toMillis: () => Date.now() }), fromMillis: (ms) => ({ toMillis: () => ms }) };
const merge = (old, patch) => { const out = { ...(old || {}) }; for (const [k, v] of Object.entries(patch)) { if (v && v.__inc !== undefined) out[k] = (Number(out[k]) || 0) + v.__inc; else if (v && v.__del) delete out[k]; else out[k] = v; } return out; };
const getField = (d, f) => f.split('.').reduce((o, k) => (o === undefined || o === null ? undefined : o[k]), d);
const cmp = (a, op, b) => (op === '==' ? a === b : op === '!=' ? a !== undefined && a !== b : op === 'in' ? b.includes(a) : op === '<' ? a < b : op === '<=' ? a <= b : op === '>' ? a > b : op === '>=' ? a >= b : false);
export function makeDb(initial = {}) {
  const store = new Map(Object.entries(initial)); const writes = [];
  const snapOf = (path) => { const has = store.has(path); return { id: path.split('/').pop(), exists: has, ref: refOf(path), data: () => (has ? { ...store.get(path) } : undefined), get: (f) => (has ? getField(store.get(path), f) : undefined) }; };
  const refOf = (path) => ({ path, id: path.split('/').pop(), get: async () => snapOf(path), set: async (v, opt) => { writes.push(['set', path, v]); store.set(path, opt && opt.merge ? merge(store.get(path), v) : { ...v }); },
    create: async (v) => { if (store.has(path)) throw new Error('already exists'); writes.push(['create', path, v]); store.set(path, { ...v }); }, update: async (v) => { if (!store.has(path)) throw new Error('not found'); writes.push(['update', path, v]); store.set(path, merge(store.get(path), v)); },
    delete: async () => { writes.push(['delete', path]); store.delete(path); }, collection: (name) => queryOf(path + '/' + name) });
  const rows = (path, filters, order, max) => { const r = [...store.entries()].filter(([p]) => p.startsWith(path + '/') && !p.slice(path.length + 1).includes('/')).filter(([, d]) => filters.every(([f, op, v]) => cmp(getField(d, f), op, v)));
    if (order) r.sort((a, b) => { const x = getField(a[1], order[0]); const y = getField(b[1], order[0]); return (x > y ? 1 : x < y ? -1 : 0) * (order[1] === 'desc' ? -1 : 1); }); return r.slice(0, max); };
  const queryOf = (path, filters = [], order = null, max = Infinity) => ({ path, where: (f, op, v) => queryOf(path, [...filters, [f, op, v]], order, max), orderBy: (f, dir) => queryOf(path, filters, [f, dir || 'asc'], max), limit: (n) => queryOf(path, filters, order, n), select: () => queryOf(path, filters, order, max),
    doc: (id) => refOf(path + '/' + id), count: () => ({ get: async () => ({ data: () => ({ count: rows(path, filters, order, max).length }) }) }),
    get: async () => { const docs = rows(path, filters, order, max).map(([p]) => snapOf(p)); return { docs, size: docs.length, empty: docs.length === 0 }; } });
  const db = { doc: (path) => refOf(path), collection: (path) => queryOf(path),
    runTransaction: async (fn) => { const pending = []; const tx = { get: async (x) => x.get(), set: (ref, v, opt) => pending.push(['set', ref, v, opt]), update: (ref, v) => pending.push(['update', ref, v]), delete: (ref) => pending.push(['delete', ref]) };
      const out = await fn(tx); for (const [k, ref, v, opt] of pending) { if (k === 'set') await ref.set(v, opt); else if (k === 'update') await ref.update(v); else await ref.delete(); } return out; } };
  return { db, store, writes };
}
