// One-time fix: coachingInsightsIntelligence listed two reads in a different order from the names that receive them (live error "nextCh.docs is not iterable").
// Changes only functions/index.js, keeps its line endings, and stops if the text is not found exactly once.
import { readFileSync, writeFileSync } from 'node:fs';
const p = new URL('../functions/index.js', import.meta.url);
const s = readFileSync(p, 'utf8');
const a = "ctx.col('feeCharges').where('cycle', '==', cyNow).limit(PERIOD_CAP).get(), ctx.col('feeCharges').where('cycle', '==', cyNext).limit(PERIOD_CAP).get(), financeParts(ctx, cyNow + '-01', today),";
const b = "ctx.col('feeCharges').where('cycle', '==', cyNow).limit(PERIOD_CAP).get(), financeParts(ctx, cyNow + '-01', today), ctx.col('feeCharges').where('cycle', '==', cyNext).limit(PERIOD_CAP).get(),";
if (s.includes(b) && !s.includes(a)) { console.log('Already fixed. Nothing changed.'); process.exit(0); }
if (s.split(a).length !== 2) { console.error('Stopped: the text to fix was not found exactly once. Nothing changed.'); process.exit(1); }
writeFileSync(p, s.replace(a, b));
console.log('Fixed. functions/index.js updated.');
