// The weight picker's sums (core/pick.mjs): plates onto a bar or a machine,
// the dumbbell rack, the pin stack. "Two 45s a side" has to say 225.

import { pickerKind, platesInfo, totalOf, pileFor, rackOf, stackStep } from './core/pick.mjs';
import { normalizeEquipment } from './core/equipment.mjs';
import { loadBreakdown } from './core/progression.mjs';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name}${detail !== '' ? '  — ' + JSON.stringify(detail) : ''}`); }
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const bar = { key: 'bench_press', load: 'bar' };
const hex = { key: 'legs_hex', load: 'bar', bar: 'trap' };
const press = { key: 'leg_press', load: 'plate_machine', sides: 2 };
const onePeg = { key: 'some_machine', load: 'plate_machine' };
const db = { key: 'db_bench', load: 'db' };
const pin = { key: 'lat_pulldown', load: 'machine' };

// ---- which picker
ok('a bar is picked by plates', pickerKind(bar) === 'plates');
ok('a plate machine is picked by plates', pickerKind(press) === 'plates');
ok('dumbbells are picked off the rack', pickerKind(db) === 'rack');
ok('a pin machine is the stack', pickerKind(pin) === 'stack');
ok('bodyweight, a band and a plain number have no picker',
  pickerKind({ key: 'pushup', load: 'bw' }) === null && pickerKind({ key: 'band', load: 'band' }) === null && pickerKind({ key: 'ez', load: 'plain' }) === null);

// ---- a bar: the app does the adding
ok('just the bar is 45', totalOf(bar, []) === 45);
ok('one 45 a side is 135', totalOf(bar, [45]) === 135);
ok('two 45s a side is 225', totalOf(bar, [45, 45]) === 225);
ok('a 45, a 25 and a 2.5 a side is 190', totalOf(bar, [45, 25, 2.5]) === 190);
ok('225 opens as two 45s a side', same(pileFor(bar, 225), [45, 45]), pileFor(bar, 225));
ok('185 opens as a 45 and a 25 a side', same(pileFor(bar, 185), [45, 25]), pileFor(bar, 185));
ok('no weight yet opens with the bar empty', same(pileFor(bar, null), []) && same(pileFor(bar, 45), []));
ok('lighter than the bar opens with the bar empty', same(pileFor(bar, 30), []));
ok('a typed total that cannot be made comes down to one that can', totalOf(bar, pileFor(bar, 200)) === 200 && totalOf(bar, pileFor(bar, 201)) === 200);
ok('the picked total is the one the card will say', /= 225 lb/.test(loadBreakdown(bar, totalOf(bar, [45, 45])).plain), loadBreakdown(bar, 225).plain);

// ---- the hex bar uses its own weight from the gym profile
{
  const gym = normalizeEquipment({ bars: { trap: 60 } });
  ok('hex bar: 60 lb bar and a 45 a side is 150', totalOf(hex, [45], gym) === 150 && platesInfo(hex, gym).bar === 60);
  ok('hex bar: 150 opens as one 45 a side', same(pileFor(hex, 150, gym), [45]));
  ok('a gym with no 2.5s offers none', !platesInfo(bar, normalizeEquipment({ plates: [45, 25, 10, 5] })).plates.includes(2.5));
}

// ---- plate machines count the plates only
ok('leg press: no bar, a peg each side', platesInfo(press).bar === 0 && platesInfo(press).sides === 2 && !platesInfo(press).isBar);
ok('leg press: two 45s a side is 180 of plates', totalOf(press, [45, 45]) === 180);
ok('leg press: 450 opens as five 45s a side', same(pileFor(press, 450), [45, 45, 45, 45, 45]));
ok('one peg: two 45s is 90', totalOf(onePeg, [45, 45]) === 90 && platesInfo(onePeg).sides === 1);
ok('one peg: 70 opens as a 45 and a 25', same(pileFor(onePeg, 70), [45, 25]));

// ---- the dumbbell rack
ok('the default rack is 5 to 100 in fives', rackOf().length === 20 && rackOf()[0] === 5 && rackOf()[19] === 100);
ok('a rack that stops at 50', same(rackOf(normalizeEquipment({ dumbbells: { min: 10, max: 50, step: 10 } })), [10, 20, 30, 40, 50]));

// ---- the pin stack
ok('the stack moves in the gym\'s steps', stackStep(pin) === 5 && stackStep(pin, normalizeEquipment({ machineStep: 10 })) === 10);

console.log(`\npick: ${pass}/${pass + fail} pass`);
process.exit(fail ? 1 : 0);
