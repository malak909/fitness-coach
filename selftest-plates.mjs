// Hard assertions on the weight breakdown and the drawn barbell.
//
// This is the part of the app you obey without thinking while standing at a
// rack, so it gets real assertions rather than printed output you have to
// eyeball. If the plate math is wrong you load the wrong bar.

import { loadBreakdown, loadingCall, platesFor } from './core/progression.mjs';
import { ALL_EXERCISES } from './core/plan.mjs';
import { barbellSvg, loadGlyph } from './app/plates.js';

let pass = 0;
const fails = [];

function eq(label, got, want) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) { pass++; return; }
  fails.push(`${label}\n     got  ${g}\n     want ${w}`);
}
function ok(label, cond) {
  if (cond) { pass++; return; }
  fails.push(`${label}\n     expected truthy`);
}

const BAR = { load: 'bar' };              // default 45 lb bar
const TRAP = { load: 'bar', barWeight: 45 };

// ---------------------------------------------------- the user's own example
// "Bench press 135lbs need to break it down by barbell 45. and 2 2 45lbs"
{
  const b = loadBreakdown(BAR, 135);
  eq('135 per side', b.perSide, [45]);
  eq('135 total', b.total, 135);
  eq('135 bar', b.bar, 45);
  eq('135 exact', b.exact, true);
  eq('135 plain', b.plain, '45 lb bar + 45 each side = 135 lb');
}

// ------------------------------------------------------------- plate maths
eq('45 = just the bar', loadBreakdown(BAR, 45).perSide, []);
eq('45 plain', loadBreakdown(BAR, 45).plain, 'Just the bar (45 lb)');
eq('95 per side', loadBreakdown(BAR, 95).perSide, [25]);
eq('155 per side', loadBreakdown(BAR, 155).perSide, [45, 10]);
eq('185 per side', loadBreakdown(BAR, 185).perSide, [45, 25]);
eq('225 per side', loadBreakdown(BAR, 225).perSide, [45, 45]);
eq('225 total', loadBreakdown(BAR, 225).total, 225);
eq('100 per side', loadBreakdown(BAR, 100).perSide, [25, 2.5]);
eq('100 total', loadBreakdown(BAR, 100).total, 100);
eq('315 per side', loadBreakdown(BAR, 315).perSide, [45, 45, 45]);

// Heaviest first, always: that is the order you physically load a sleeve.
for (const w of [95, 135, 155, 185, 225, 245, 315, 405]) {
  const { perSide } = loadBreakdown(BAR, w);
  const sorted = [...perSide].sort((a, b) => b - a);
  eq(`${w} loads heaviest-first`, perSide, sorted);
}

// Every breakdown's own arithmetic must close: bar + 2 x plates === total.
for (const w of [45, 50, 95, 100, 135, 137, 155, 185, 225, 227.5, 315]) {
  const b = loadBreakdown(BAR, w);
  const sum = b.bar + b.perSide.reduce((a, p) => a + p, 0) * 2;
  eq(`${w} total matches its plates`, sum, b.total);
  ok(`${w} never overshoots what was asked`, b.total <= w + 0.001);
}

// Unreachable weights are flagged rather than quietly rounded.
{
  const b = loadBreakdown(BAR, 137);
  eq('137 rounds down to 135', b.total, 135);
  eq('137 is flagged inexact', b.exact, false);
}
eq('exact weight is not flagged', loadBreakdown(BAR, 185).exact, true);

// A heavier bar changes every call that uses it - the trap bar caveat.
eq('60 lb bar, 225', loadBreakdown({ load: 'bar', barWeight: 60 }, 225).perSide, [45, 35, 2.5]);
eq('60 lb bar total', loadBreakdown({ load: 'bar', barWeight: 60 }, 225).total, 225);
eq('trap bar 225', loadBreakdown(TRAP, 225).perSide, [45, 45]);

// --------------------------------------------------------- the other loads
eq('dumbbell', loadBreakdown({ load: 'db' }, 35).plain, '35 lb dumbbell in each hand');
eq('machine', loadBreakdown({ load: 'machine' }, 70).plain, 'Set the pin to 70');
eq('landmine', loadBreakdown({ load: 'landmine' }, 25).plain, '25 lb on the end of the bar');
eq('assisted', loadBreakdown({ load: 'bw' }, -40).plain, 'Assisted by 40 lb');
eq('weighted bw', loadBreakdown({ load: 'bw' }, 25).plain, 'Bodyweight, holding 25 lb');
eq('plain bodyweight', loadBreakdown({ load: 'bw' }, 0).plain, 'Bodyweight');
eq('no weight yet', loadBreakdown(BAR, null).plain, 'Pick a weight that feels like RPE 7');
eq('bodyweight unset', loadBreakdown({ load: 'bw' }, null).plain, 'Bodyweight');

// ------------------------------------------- loadingCall must not have moved
// These exact strings were verified end to end against the live app before the
// breakdown was factored out; loadingCall now derives from it, so they pin the
// refactor rather than the formatting.
const bs = ALL_EXERCISES.box_squat;
eq('call 145', loadingCall(bs, 145), '145 lb -> each side: 45 + 5');
eq('call 225', loadingCall(ALL_EXERCISES.trap_bar_dl, 225), '225 lb -> each side: 45 + 45');
eq('call 137', loadingCall(bs, 137), '135 lb -> each side: 45 (nearest to 137)');
eq('call 45', loadingCall(bs, 45), 'just the bar (45 lb)');
eq('call db', loadingCall(ALL_EXERCISES.db_rdl, 35), '35s -> one in each hand');
eq('call machine', loadingCall(ALL_EXERCISES.leg_curl, 70), 'pin 70');
eq('call landmine', loadingCall(ALL_EXERCISES.landmine_press, 25), '25 on the end');
eq('call pullup', loadingCall(ALL_EXERCISES.pullup, -40), 'assist 40');
eq('call unset', loadingCall(bs, null), 'pick a weight at RPE 7');

// platesFor is still its own contract.
eq('platesFor 70', platesFor(70), { plates: [45, 25], achieved: 70 });

// ------------------------------------------------------------- the drawing
{
  const svg = barbellSvg([45, 25], { bar: 45 });
  ok('draws an svg', svg.startsWith('<svg') && svg.endsWith('</svg>'));
  // Mirrored: one plate of each weight per sleeve, so two of each on the bar.
  eq('two 45s drawn', (svg.match(/>45</g) || []).length, 2);
  eq('two 25s drawn', (svg.match(/>25</g) || []).length, 2);
  ok('states the bar weight', svg.includes('45 lb bar'));
  ok('is labelled for screen readers', svg.includes('aria-label="45 pound bar with 45 and 25 pounds on each side"'));
  ok('no unresolved template holes', !svg.includes('undefined') && !svg.includes('NaN'));
}
{
  const bare = barbellSvg([], { bar: 45 });
  ok('empty bar still draws', bare.includes('<svg'));
  ok('empty bar is labelled', bare.includes('Just the 45 pound bar'));
}
{
  // The drawing is fed straight from the breakdown, which is the whole point:
  // the picture cannot disagree with the number.
  const b = loadBreakdown(BAR, 185);
  const svg = barbellSvg(b.perSide, { bar: b.bar });
  ok('185 draws a 45', svg.includes('>45<'));
  ok('185 draws a 25', svg.includes('>25<'));
  ok('185 draws no 10', !svg.includes('>10<'));
}
ok('odd plate sizes do not crash', barbellSvg([20, 15], { bar: 45 }).includes('<svg'));
for (const kind of ['db', 'machine', 'bw', 'band', 'landmine']) {
  ok(`glyph for ${kind}`, loadGlyph(kind).includes('<svg'));
}
eq('no glyph for a barbell', loadGlyph('bar'), '');

// -------------------------------------------------------------------- report
if (fails.length) {
  console.log(`\nplates: ${pass} passed, ${fails.length} FAILED\n`);
  for (const f of fails) console.log('  ✗ ' + f);
  process.exit(1);
}
console.log(`plates: ${pass}/${pass} pass — plate math, breakdown text and barbell drawing`);
