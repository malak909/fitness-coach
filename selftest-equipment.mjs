// Equipment profile: does the gym's actual kit change the numbers, and does an
// empty profile still behave exactly as the app did before it existed?

import {
  DEFAULT_EQUIPMENT, normalizeEquipment, barWeightFor, snapWeight, stepFor, platesFrom, isUnavailable, plateSidesFor,
} from './core/equipment.mjs';
import { loadBreakdown, loadingCall, decide, increment } from './core/progression.mjs';
import { ALL_EXERCISES } from './core/plan.mjs';

let pass = 0, fail = 0;
const eq = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) { pass++; console.log(`PASS  ${name}  — ${g}`); }
  else { fail++; console.log(`FAIL  ${name}\n      got  ${g}\n      want ${w}`); }
};

const box = ALL_EXERCISES.box_squat;
const trap = ALL_EXERCISES.trap_bar_dl;
const rdl = ALL_EXERCISES.db_rdl;
const curl = ALL_EXERCISES.leg_curl;

// ---------------------------------------------------------- an empty profile
// The whole safety argument for this change: no profile, no behaviour change.
const d = normalizeEquipment(null);
eq('default bars', d.bars, DEFAULT_EQUIPMENT.bars);
eq('default plates', d.plates, [45, 35, 25, 10, 5, 2.5]);
eq('no profile: 145 on the bar', loadingCall(box, 145), '145 lb -> each side: 45 + 5');
eq('no profile: trap bar is 45', barWeightFor(trap, d), 45);
eq('no profile: pin call', loadingCall(curl, 70), 'pin 70');
eq('no profile: dumbbells', loadingCall(rdl, 35), '35s -> one in each hand');

// ------------------------------------------------------------- the trap bar
// The reason any of this exists: an unweighed trap bar was silently costing
// 10 lb a pull.
const trap55 = normalizeEquipment({ bars: { trap: 55 } });
eq('trap bar set to 55', barWeightFor(trap, trap55), 55);
eq('a straight-bar lift is untouched', barWeightFor(box, trap55), 45);
eq(
  '225 on a 55 lb trap bar',
  loadBreakdown(trap, 225, { equipment: trap55 }).perSide,
  [45, 35, 5],
);
eq('and it still totals 225', loadBreakdown(trap, 225, { equipment: trap55 }).total, 225);
eq(
  'the plain call names the real bar',
  loadBreakdown(trap, 225, { equipment: trap55 }).plain,
  '55 lb bar + 45 + 35 + 5 each side = 225 lb',
);

// Legacy flat keys, as the old settings route wrote them.
eq('legacy trapBarWeight is still read', normalizeEquipment({ trapBarWeight: '60' }).bars.trap, 60);
eq('legacy barWeight is still read', normalizeEquipment({ barWeight: 35 }).bars.straight, 35);

// --------------------------------------------------------- a thinner plate tree
const noSmall = normalizeEquipment({ plates: [45, 25, 10, 5] });
eq('plates sorted heaviest first', noSmall.plates, [45, 25, 10, 5]);
eq('no 2.5s: 100 is not makeable', snapWeight(box, 100, noSmall), 95);
eq('no 2.5s: smallest bar jump is 10', stepFor(box, noSmall), 10);
eq('with 2.5s: smallest bar jump is 5', stepFor(box, d), 5);
eq('greedy fill', platesFrom(40, [45, 25, 10, 5]).plates, [25, 10, 5]);

// ------------------------------------------------------------ dumbbell rack
const smallRack = normalizeEquipment({ dumbbells: { min: 10, max: 50, step: 5 } });
eq('rack ceiling', snapWeight(rdl, 65, smallRack), 50);
eq('rack floor', snapWeight(rdl, 5, smallRack), 10);
eq(
  'over the rack says so instead of inventing a dumbbell',
  loadBreakdown(rdl, 65, { equipment: smallRack }).plain,
  '65 lb each hand — the rack stops at 50. Add reps, or swap the movement.',
);
eq('and is flagged inexact', loadBreakdown(rdl, 65, { equipment: smallRack }).exact, false);
eq('inside the rack is exact', loadBreakdown(rdl, 45, { equipment: smallRack }).exact, true);
const rack10 = normalizeEquipment({ dumbbells: { min: 10, max: 120, step: 10 } });
eq('a rack that jumps 10 forces a 10 lb increment', increment(rdl, rack10), 10);

// --------------------------------------------------------------- pin stacks
const stack10 = normalizeEquipment({ machineStep: 10 });
eq('stack snaps to 10s', snapWeight(curl, 75, stack10), 80);
eq('go up by the stack, not by 5', increment(curl, stack10), 10);
eq(
  'an off-stack number is called out',
  loadBreakdown(curl, 75, { equipment: stack10 }).plain,
  'Set the pin to 80 — this stack moves in 10s',
);
eq('an on-stack number reads normally', loadBreakdown(curl, 80, { equipment: stack10 }).plain, 'Set the pin to 80');

// -------------------------------------------------- a plate-loaded "machine"
const plateLoaded = normalizeEquipment({ perExercise: { leg_curl: { load: 'plate_machine' } } });
const pl = loadBreakdown(curl, 70, { equipment: plateLoaded });
eq('plate-loaded names the plates', pl.plain, 'Load 45 + 25 = 70 lb of plates');
eq('plate-loaded is not a pin', pl.kind, 'plate_machine');

// ------------------------------------- a plate machine with a peg each side
// The leg press: its plates go on in pairs, so it is called per side, like a
// bar — not as a pin, and not as one pile of plates.
{
  const lp = ALL_EXERCISES.leg_press;
  eq('the leg press is plate-loaded, a peg each side', [lp.load, lp.sides, plateSidesFor(lp, d)], ['plate_machine', 2, 2]);
  const b = loadBreakdown(lp, 150, { equipment: d });
  eq('leg press 150 is called per side', b.plain, '45 + 25 + 5 each side = 150 lb of plates');
  eq('and is drawn per side', [b.kind, b.sides, b.perSide, b.total, b.exact], ['plate_machine', 2, [45, 25, 5], 150, true]);
  eq('the terse call says the same', loadingCall(lp, 150), '150 in plates -> each side: 45 + 25 + 5');
  eq('leg press 270 is three 45s a side', loadBreakdown(lp, 270, { equipment: d }).plain, '45 + 45 + 45 each side = 270 lb of plates');
  eq('an empty sled says so', loadBreakdown(lp, 0, { equipment: d }).plain, 'No plates on it yet');
  eq('no profile behaves the same', loadBreakdown(lp, 150).plain, '45 + 25 + 5 each side = 150 lb of plates');
  eq('the smallest change is a plate on BOTH sides', stepFor(lp, d), 5);
  eq('GO UP on the leg press is a real jump', increment(lp, d), 5);
  eq('an odd total snaps down to a pair', snapWeight(lp, 152, d), 150);
  eq('a loadable weight is left alone', snapWeight(lp, 155, d), 155);
  const odd = loadBreakdown(lp, 152, { equipment: d });
  eq('an odd logged weight shows what is on it, flagged', [odd.total, odd.exact], [150, false]);
  const no25 = normalizeEquipment({ plates: [45, 25, 10] });
  eq('a tree with no small plates: 10 a side is the step', stepFor(lp, no25), 20);
  eq('and 150 comes down to 140', snapWeight(lp, 150, no25), 140);

  // One horn is still one pile — the old behaviour, and still the default
  // for a machine merely switched to plates.
  eq('one horn: plates are not split', plateSidesFor(curl, plateLoaded), 1);
  eq('one horn: the step is one plate', stepFor(curl, plateLoaded), 2.5);
  const twoSided = normalizeEquipment({ perExercise: { leg_curl: { load: 'plate_machine', sides: 2 } } });
  eq('a profile can say a machine has two pegs', loadBreakdown(curl, 70, { equipment: twoSided }).plain, '35 each side = 70 lb of plates');
  eq('and one peg, for a lift the plan thinks has two',
    loadBreakdown(lp, 70, { equipment: normalizeEquipment({ perExercise: { leg_press: { sides: 1 } } }) }).plain,
    'Load 45 + 25 = 70 lb of plates');
  eq('a pin leg press can still be said in the profile',
    loadBreakdown(lp, 150, { equipment: normalizeEquipment({ perExercise: { leg_press: { load: 'machine' } } }) }).plain,
    'Set the pin to 150');
  eq('junk sides are ignored', normalizeEquipment({ perExercise: { leg_curl: { load: 'plate_machine', sides: 7 } } }).perExercise.leg_curl,
    { load: 'plate_machine' });
}

// ------------------------------------------------- the rules stay achievable
const allTop = {
  count: 4, targetSets: 4, weight: 135, reps: [8, 8, 8, 8], minReps: 8, maxReps: 8,
  maxRpe: 7, maxPain: 1, allAtTop: true, missedBottom: false, formBroke: false,
};
eq(
  'GO UP with no profile is unchanged',
  decide({ exercise: box, current: allTop, prev: null, week: 3 }).nextWeight,
  145,
);
eq(
  'GO UP without 2.5s lands on a loadable weight',
  decide({ exercise: box, current: allTop, prev: null, week: 3, equipment: noSmall }).nextWeight,
  145,
);
const pain5 = { ...allTop, maxPain: 5, allAtTop: false };
eq(
  'GO DOWN still lands on 125, not 120',
  decide({ exercise: box, current: pain5, prev: null, week: 3 }).nextWeight,
  125,
);
eq(
  'GO DOWN on a thin plate tree is still loadable',
  decide({ exercise: box, current: pain5, prev: null, week: 3, equipment: noSmall }).nextWeight,
  125,
);

// ------------------------------------------------------------- missing kit
const noLandmine = normalizeEquipment({ missing: ['landmine'] });
eq('a missing landmine is flagged', isUnavailable(ALL_EXERCISES.landmine_press, noLandmine), true);
eq('and nothing else is', isUnavailable(box, noLandmine), false);
eq('an empty profile flags nothing', isUnavailable(ALL_EXERCISES.landmine_press, d), false);

// ------------------------------------------------- junk must not break logging
eq('malformed JSON falls back', normalizeEquipment('{not json').bars.straight, 45);
eq('a string profile is parsed', normalizeEquipment('{"bars":{"trap":55}}').bars.trap, 55);
eq('nonsense types fall back', normalizeEquipment({ bars: { trap: 'heavy' } }).bars.trap, 45);
eq('negative weights are refused', normalizeEquipment({ bars: { trap: -10 } }).bars.trap, 45);
eq('an empty plate list falls back', normalizeEquipment({ plates: [] }).plates, DEFAULT_EQUIPMENT.plates);
eq('max below min is corrected', normalizeEquipment({ dumbbells: { min: 20, max: 5 } }).dumbbells.max, 20);
eq('a number is not a profile', normalizeEquipment(42).bars.straight, 45);

console.log(`\nequipment: ${pass}/${pass + fail} pass`);
if (fail) process.exit(1);
