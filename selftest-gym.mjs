// Tony's gym's plate machines (core/gym.mjs): every exercise tied to one is
// loaded as plates, a peg each side, in whichever program it turns up, and
// the card can say what the machine starts at.

import { GYM_MACHINES, machineFor, machineNote, machineKeys } from './core/gym.mjs';
import { FFE_SWAPS, BLOCK_SWAPS } from './core/swaps.mjs';
import { pairByKey } from './core/ffe.mjs';
import { LIBRARY } from './core/library.mjs';
import { lookupExercise } from './core/engine.mjs';
import { liftOf } from './core/lifts.mjs';
import { loadBreakdown } from './core/progression.mjs';
import { pickerKind, totalOf } from './core/pick.mjs';
import { swapReference } from './core/reference.mjs';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name}${detail !== '' ? '  — ' + JSON.stringify(detail) : ''}`); }
};

ok('twelve machines, each with a name and an area', GYM_MACHINES.length === 12 && GYM_MACHINES.every((m) => m.name && m.area && m.id));
ok('the starting weights are the ones on the machines',
  Object.fromEntries(GYM_MACHINES.map((m) => [m.id, m.start])).hs_row === 12 && machineFor('row_machine').start === 12
  && machineFor('ffe_wx_chest_decline').start === 6 && machineFor('lift_seated_calf_raise').start === 60 && machineFor('belt_squat').start === 68);
ok('the two with no figure in the photo say none', machineFor('hack_squat').start === null && machineFor('leg_press').start === null);
ok('every machine is used by at least one exercise', GYM_MACHINES.every((m) => machineKeys().some((k) => machineFor(k) === m)));

// Every key resolves to a real exercise, and that exercise is loaded as plates with a peg each side.
const defOf = (key) => {
  if (key.startsWith('ffe_wx_')) return Object.values(FFE_SWAPS).flat().find((r) => r.id === key.slice(7)) ?? null;
  if (key.startsWith('ffe_w')) { const p = pairByKey(key); return p ? { load: p.load, sides: p.sides } : null; }
  if (key.startsWith('lift_')) return liftOf(key);
  return lookupExercise(key) ?? LIBRARY[key] ?? null;
};
const bad = machineKeys().filter((k) => { const d = defOf(k); return !d || d.load !== 'plate_machine' || d.sides !== 2; });
ok('every exercise on a gym machine exists and is loaded as plates, a peg each side', bad.length === 0, bad);

// What a card says and does for one of them.
const row = { key: 'row_machine', ...LIBRARY.row_machine };
ok('the weight picker is the plates one', pickerKind(row) === 'plates');
ok('a 45 and a 25 each side is 140 lb of plates', totalOf(row, [45, 25]) === 140);
ok('the call names plates each side, not a pin', /45 \+ 25 each side/.test(loadBreakdown(row, 140).plain), loadBreakdown(row, 140).plain);
ok('the card says which machine and what it starts at',
  machineNote('row_machine') === 'Hammer Strength Iso-Lateral Row. It starts at 12 lb before any plates; the number here is the plates you add.', machineNote('row_machine'));
ok('no starting figure: only the plates line', machineNote('hack_squat') === 'Hack squat machine. The number here is the plates you add.');
ok('an exercise that is not on one says nothing', machineNote('bench_press') === null && machineFor('ffe_w1_chest') === null);

// In the swap lists.
ok('Full, Fast, Extended: the seated calf pairs are plates now', pairByKey('ffe_w2_calves').load === 'plate_machine' && pairByKey('ffe_w5_calves').sides === 2 && pairByKey('ffe_w1_calves').load === 'machine');
ok('the block: the glute drive leads the hip thrust list, the belt squat is on both squat lists',
  BLOCK_SWAPS.hip_thrust[0][0] === 'glute_drive' && BLOCK_SWAPS.box_squat.some((r) => r[0] === 'belt_squat') && BLOCK_SWAPS.leg_press.some((r) => r[0] === 'belt_squat'));
ok('Daily Grind and Shred: the new lifts are in their groups',
  liftOf('belt_squat')?.group === liftOf('hack_squat_machine')?.group && liftOf('kneeling_leg_curl')?.group === liftOf('seated_leg_curl')?.group && liftOf('decline_press_machine')?.group === 'press_decline');
ok('the Reference list names them', swapReference('ffe').find((s) => s.title === 'Chest').rows.some((r) => r.kit === 'Hammer Strength decline press')
  && swapReference('block').find((s) => /hip thrust/i.test(s.title)).rows[0].name === 'Hammer Strength glute drive');

console.log(`\ngym: ${pass}/${pass + fail} pass`);
process.exit(fail ? 1 : 0);
