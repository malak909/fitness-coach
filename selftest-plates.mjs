// Hard assertions on the weight breakdown and the drawn barbell.
//
// This is the part of the app you obey without thinking while standing at a
// rack, so it gets real assertions rather than printed output you have to
// eyeball. If the plate math is wrong you load the wrong bar.

import { loadBreakdown, loadingCall, platesFor } from './core/progression.mjs';
import { ALL_EXERCISES } from './core/plan.mjs';
import { barbellSvg, loadGlyph, loadedSvg } from './app/plates.js';
import { plateCalc, stepWeight, convertWeight, shownWeight, UNIT, START_LB } from './core/platecalc.mjs';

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

// ------------------------------------------------------- the plate calculator
// Plan tab: "what goes on each side?" for a barbell, a hex bar and a leg press.
{
  const side = (o) => plateCalc(o).groups.map((g) => `${g.count}x${g.plate}`).join(' ');

  // The mock-up's own numbers.
  const b = plateCalc({ implement: 'barbell', unit: 'lb', weight: 225 });
  eq('calc 225: two 45s a side', side({ weight: 225 }), '2x45');
  eq('calc 225: bar, total, exact', [b.bar, b.total, b.exact], [45, 225, true]);
  eq('calc 225 is 102 kg', [b.otherTotal, b.otherUnit], [102, 'kg']);
  const lp = plateCalc({ implement: 'legpress', weight: 450 });
  eq('leg press 450: five 45s a side', side({ implement: 'legpress', weight: 450 }), '5x45');
  eq('leg press counts plates only', [lp.bar, lp.total, lp.belowBar], [null, 450, false]);
  // The Leg press workout card and the calculator name the same plates.
  for (const w of [0, 90, 150, 155, 200, 270, 360, 450]) {
    eq(`leg press ${w}: the card matches the calculator`,
      loadBreakdown(ALL_EXERCISES.leg_press, w).perSide, plateCalc({ implement: 'legpress', weight: w }).perSide);
  }
  eq('the calculator opens on the mock-up weights', START_LB, { barbell: 225, hex: 225, legpress: 450 });

  // Same plates as a workout card names for the same weight.
  for (const w of [45, 95, 135, 140, 185, 225, 275, 315, 365, 405]) {
    eq(`calc ${w} matches the workout card`, plateCalc({ weight: w }).perSide, loadBreakdown(BAR, w).perSide);
  }

  eq('185 = a 45 and a 25', side({ weight: 185 }), '1x45 1x25');
  eq('365 = three 45s and a 25', side({ weight: 365 }), '3x45 1x25');
  eq('the empty bar', [plateCalc({ weight: 45 }).perSide, plateCalc({ weight: 45 }).exact], [[], true]);

  // A weight the plates cannot make: the closest one, said out loud.
  const odd = plateCalc({ weight: 138 });
  eq('138 -> closest is 140', [odd.total, odd.exact, odd.asked], [140, false, 138]);
  eq('136 -> closest is 135', plateCalc({ weight: 136 }).total, 135);
  eq('a tie goes down, never up', plateCalc({ weight: 137.5 }).total, 135);
  const light = plateCalc({ weight: 30 });
  eq('lighter than the bar', [light.belowBar, light.total, light.perSide], [true, 45, []]);
  eq('nothing typed', plateCalc({ weight: '' }).total, 45);
  eq('nonsense typed', plateCalc({ weight: 'abc' }).total, 45);
  eq('an empty sled', plateCalc({ implement: 'legpress', weight: 0 }).total, 0);
  const huge = plateCalc({ weight: 99999 });
  eq('past the limit is capped and flagged', [huge.capped, huge.total <= UNIT.lb.max], [true, true]);

  // The hex bar's own weight changes what goes on, not the total.
  eq('hex bar 45: 225 is two 45s', side({ implement: 'hex', weight: 225, bar: 45 }), '2x45');
  eq('hex bar 55: 225 is 45 + 35 + 5', side({ implement: 'hex', weight: 225, bar: 55 }), '1x45 1x35 1x5');
  eq('hex bar 55 still totals 225', plateCalc({ implement: 'hex', weight: 225, bar: 55 }).total, 225);
  eq('hex bar 60: 225 is closest at 225', plateCalc({ implement: 'hex', weight: 225, bar: 60 }).total, 225);

  // A gym missing plates: the calculator uses what is there.
  eq('no 2.5s: 140 is not makeable', plateCalc({ weight: 140, plates: [45, 25, 10, 5] }).total, 135);
  eq('no 35s: 115 is 25 + 10', side({ weight: 115, plates: [45, 25, 10, 5, 2.5] }), '1x25 1x10');

  // Kilos: a 20 kg bar, and 20s as "a plate".
  eq('100 kg = two 20s a side', side({ unit: 'kg', weight: 100 }), '2x20');
  eq('102.5 kg', side({ unit: 'kg', weight: 102.5 }), '2x20 1x1.25');
  eq('60 kg = a 20', side({ unit: 'kg', weight: 60 }), '1x20');
  eq('100 kg is 220 lb', plateCalc({ unit: 'kg', weight: 100 }).otherTotal, 220);

  // lb <-> kg keeps the load, as close as the other plates allow.
  eq('225 lb -> 102.5 kg', convertWeight({ weight: 225, from: 'lb', to: 'kg' }), 102.5);
  eq('and back to 225 lb', convertWeight({ weight: 102.5, from: 'kg', to: 'lb' }), 225);
  eq('135 lb -> 60 kg', convertWeight({ weight: 135, from: 'lb', to: 'kg' }), 60);
  eq('leg press 450 lb -> 205 kg of plates', convertWeight({ implement: 'legpress', weight: 450, from: 'lb', to: 'kg' }), 205);
  eq('same unit is left alone', convertWeight({ weight: 137, from: 'lb', to: 'lb' }), 137);
  // ...but converting there and back is not safe, which is why the calculator
  // keeps each weight as it was typed and only converts what it shows.
  eq('60 kg is nearer 130 lb than 135', convertWeight({ weight: 60, from: 'kg', to: 'lb' }), 130);
  for (const w of [45, 95, 135, 185, 225, 315, 405]) {
    const typed = { v: w, u: 'lb' };
    ok(`${w} lb shows in kilos as something loadable`, plateCalc({ unit: 'kg', weight: shownWeight(typed, { unit: 'kg' }) }).exact);
    eq(`${w} lb is still ${w} after a look at kilos`, shownWeight(typed, { unit: 'lb' }), w);
  }
  eq('135 lb shows as 60 kg', shownWeight({ v: 135, u: 'lb' }, { unit: 'kg' }), 60);
  eq('62.5 kg shows as 140 lb', shownWeight({ v: 62.5, u: 'kg' }, { unit: 'lb' }), 140);
  eq('a leg press weight converts as plates only', shownWeight({ v: 450, u: 'lb' }, { implement: 'legpress', unit: 'kg' }), 205);
  eq('a missing entry is zero, not a crash', shownWeight(null, { unit: 'lb' }), 0);

  // + and −: one big plate on or off each side.
  eq('+ from 225', stepWeight({ weight: 225, dir: 1 }), 315);
  eq('− from 225', stepWeight({ weight: 225, dir: -1 }), 135);
  eq('− stops at the empty bar', stepWeight({ weight: 100, dir: -1 }), 45);
  eq('− on a 55 lb hex bar stops at 55', stepWeight({ implement: 'hex', bar: 55, weight: 100, dir: -1 }), 55);
  eq('+ on the leg press', stepWeight({ implement: 'legpress', weight: 450, dir: 1 }), 540);
  eq('− empties the sled, no further', stepWeight({ implement: 'legpress', weight: 45, dir: -1 }), 0);
  eq('+ from an odd weight starts at what is loaded', stepWeight({ weight: 138, dir: 1 }), 230);
  eq('+ in kilos is a pair of 20s', stepWeight({ unit: 'kg', weight: 100, dir: 1 }), 140);
  eq('+ never passes the limit', stepWeight({ weight: UNIT.lb.max, dir: 1 }), UNIT.lb.max);
}
{
  // The picture is drawn from the same per-side list.
  const r = plateCalc({ weight: 185 });
  const svg = loadedSvg({ kind: 'barbell', perSide: r.perSide, unit: 'lb', caption: '45 lb bar', label: 'Barbell with 45 and 25' });
  ok('calc picture is an svg', svg.startsWith('<svg') && svg.endsWith('</svg>'));
  eq('calc picture draws each plate on both sides', [(svg.match(/>45</g) || []).length, (svg.match(/>25</g) || []).length], [2, 2]);
  ok('calc picture carries its caption', svg.includes('>45 lb bar<'));
  ok('calc picture is described for a screen reader', svg.includes('aria-label="Barbell with 45 and 25"'));
  ok('a hex bar is drawn as a frame', loadedSvg({ kind: 'hex', perSide: [45] }).includes('<polygon'));
  ok('a barbell has no frame', !loadedSvg({ kind: 'barbell', perSide: [45] }).includes('<polygon'));
  ok('the empty bar draws', loadedSvg({ kind: 'barbell', perSide: [] }).includes('<svg'));
  ok('ten plates a side still draw', (loadedSvg({ kind: 'legpress', perSide: Array(10).fill(45) }).match(/var\(--accent\)/g) || []).length === 20);
  ok('small kilo plates are labelled whole', loadedSvg({ kind: 'barbell', perSide: [20, 1.25], unit: 'kg' }).includes('>1.25<'));
  ok('a caption cannot break the markup', !loadedSvg({ caption: '<b>"x"' }).includes('<b>'));
  ok('odd plates do not crash the picture', loadedSvg({ perSide: [33, 7], unit: 'lb' }).includes('<svg'));
}

// -------------------------------------------------------------------- report
if (fails.length) {
  console.log(`\nplates: ${pass} passed, ${fails.length} FAILED\n`);
  for (const f of fails) console.log('  ✗ ' + f);
  process.exit(1);
}
console.log(`plates: ${pass}/${pass} pass — plate math, breakdown text, barbell drawing and the plate calculator`);
