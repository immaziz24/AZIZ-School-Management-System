import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const live = /redesign v2/.test(read('public/site/pricing.js'));
const skip = live ? false : 'run scripts/apply-pricing-redesign.mjs first';
test('cards: no setup fee or first-year amount on the plan cards', { skip }, () => {
  const js = read('public/site/pricing.js'); const draw = js.slice(js.indexOf('function draw('), js.indexOf('function drawOnboarding'));
  assert.ok(!/setupFee|firstYear|Setup fee|First year/.test(draw));
  assert.match(js, /Start free trial/); assert.match(js, /Explore features/);
});
test('onboarding: mandatory fee is disclosed under the cards and in a details window', { skip }, () => {
  const h = read('public/site/pricing.html'); const js = read('public/site/pricing.js');
  assert.match(h, /A separate one-time onboarding and implementation fee applies when activating a paid subscription\./);
  assert.match(h, /View onboarding &amp; pricing details/); assert.match(h, /Professional Onboarding &amp; Implementation/);
  assert.match(js, /setupFee/); assert.match(js, /not part of renewals/);
});
test('page: required sections are present, in order', { skip }, () => {
  const h = read('public/site/pricing.html'); const at = (s) => h.indexOf(s);
  const order = ['id="cycles"', 'id="plan-cards"', 'id="onb-open"', 'id="calc"', 'id="compare"', 'id="features"', 'From registration to a', 'Your solution.', 'id="faq-list"', 'starts here.'];
  order.forEach((s, i) => { assert.ok(at(s) > 0, s); if (i) assert.ok(at(s) > at(order[i - 1]), s + ' is out of order'); });
  assert.ok(!/bg3d|importmap/.test(h), 'no 3D scene on this page');
});
test('page: four billing cycles, 18 questions, 14 quick rows, no hardcoded prices', { skip }, () => {
  const h = read('public/site/pricing.html'); const js = read('public/site/pricing.js');
  for (const c of ['Monthly', 'Quarterly', 'Half-yearly', 'Yearly']) assert.ok(h.includes('value="' + c + '"'));
  assert.equal((js.match(/^    \['[^'\n]*\?', /gm) || []).length, 18);
  assert.ok(!/\b(999|1,999|2,499|3,999|19,999|49,999|8,999)\b/.test(h + js), 'prices come from the server');
  assert.ok(!/innerHTML|insertAdjacentHTML/.test(js));
});
