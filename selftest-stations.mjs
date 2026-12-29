// Gym flow (core/stations.mjs): where each exercise is done, and the order
// that keeps each place together. The rule itself, then Daily Grind, Shortcut
// to Shred and a program built in the app with it on and off.

import { stationOf, gymOrder, gymOrderGain, gymOrderWords } from './core/stations.mjs';
import { LIFTS, liftKey } from './core/lifts.mjs';
import { rxDay, rxSlots, rxProgram, rxSwapAction, rxLogSet, rxEndWorkout, gymOrderOn, rxSessionKey } from './core/rx-engine.mjs';
import { BUILTIN_LISTS } from './core/rx-builtin.mjs';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name}${detail !== '' ? '  — ' + JSON.stringify(detail) : ''}`); }
};
const D = '2026-12-29';
const snapOf = (gymOrder = {}) => ({ block: null, sessions: [], states: [], cardio: [], checkins: [], tests: [], custom: [], settings: { gymOrder }, seq: 1 });
const st = (id) => stationOf(LIFTS[id])?.name ?? null;

// ---- where a lift is done ----------------------------------------------
ok('cables are one station', st('incline_cable_flye') === 'Cables' && st('triceps_pressdown') === 'Cables' && st('cable_toe_raise') === 'Cables');
ok('every dumbbell lift is the dumbbell rack', ['db_bench', 'one_arm_db_row', 'db_overhead_triceps_ext', 'incline_db_curl', 'db_ext_rotation', 'weighted_crunch'].every((id) => st(id) === 'Dumbbells'),
  ['db_bench', 'one_arm_db_row', 'db_overhead_triceps_ext', 'incline_db_curl', 'db_ext_rotation', 'weighted_crunch'].map(st));
ok('a bar is a bar: straight, EZ, hex, preacher, and the roll-out', ['bench_press', 'bb_curl', 'hex_bar_deadlift', 'bb_preacher_curl', 'bb_rollout', 'bb_wrist_curl'].every((id) => st(id) === 'Barbell'),
  ['bench_press', 'bb_curl', 'hex_bar_deadlift', 'bb_preacher_curl', 'bb_rollout', 'bb_wrist_curl'].map(st));
ok('the Smith machine is its own place', st('smith_bench') === 'Smith machine' && st('smith_hip_thrust') === 'Smith machine');
ok('a machine is its own place, under its own name', st('lat_pulldown') === 'Pulldown machine' && st('leg_press') === 'Leg press' && st('machine_chest_press') === 'Chest press');
ok('the two leg press moves share the leg press', st('leg_press') === st('leg_press_calf_raise'));
ok('bodyweight on the floor has no station', st('pushup') === null && st('reverse_crunch') === null && st('ab_wheel_rollout') === null);
ok('bodyweight that needs a place has one', st('dips') === 'Dip bars' && st('pullup') === 'Pull-up bar' && st('back_extension') === 'Back extension bench');
ok('a band and a carried plate have none', st('band_ext_rotation') === null && st('plate_front_raise') === null);
ok('every lift in the catalog resolves without error', Object.values(LIFTS).every((l) => { const s = stationOf(l); return s === null || (s.id && s.name); }));
ok('a typed-in "something else" has none', stationOf({ id: null, load: 'plain', kit: null }) === null && stationOf(null) === null);

// ---- the order ----------------------------------------------------------
const S = { c: { id: 'cable', name: 'Cables' }, d: { id: 'db', name: 'Dumbbells' }, b: { id: 'bar', name: 'Barbell' }, m: { id: 'm:x', name: 'X machine' }, n: { id: 'm:y', name: 'Y machine' } };
const U = (name, ...stations) => ({ name, stations });
const names = (units) => units.map((u) => u.name).join(' ');
{
  const w = [U('1', S.c, S.c), U('2', S.m, S.d), U('3', S.b, S.b), U('4', S.b, S.c), U('5', S.c, S.c), U('6', S.n, S.b)];
  ok('the cables work is brought together, then the bar work', names(gymOrder(w)) === '1 5 4 3 6 2', names(gymOrder(w)));
  const g = gymOrderGain(w);
  ok('it says which stations it keeps together', g.changes && g.together.join() === 'Cables,Barbell', g.together);
  ok('fewer set-ups than the program\'s order', g.setups.grouped < g.setups.program, g.setups);
  ok('the sentence names them', /leaves the cables and the barbell and comes back/.test(gymOrderWords(g).offer) && /Same exercises, sets and reps/.test(gymOrderWords(g).on));
  ok('the units themselves are untouched', gymOrder(w).every((u) => w.includes(u)) && gymOrder(w).length === w.length);
}
ok('the first unit always stays first', names(gymOrder([U('1', S.b), U('2', S.c), U('3', S.d), U('4', S.c)])) === '1 2 4 3');
ok('already grouped: nothing moves', names(gymOrder([U('1', S.b), U('2', S.b), U('3', S.c), U('4', S.c)])) === '1 2 3 4'
  && gymOrderGain([U('1', S.b), U('2', S.b), U('3', S.c), U('4', S.c)]).changes === false);
ok('nothing shared: the program\'s order', names(gymOrder([U('1', S.b), U('2', S.c), U('3', S.d)])) === '1 2 3');
ok('a bodyweight unit is not pulled forward, and does not break a run', names(gymOrder([U('1', S.c), U('2', null), U('3', S.d), U('4', S.c)])) === '1 4 2 3',
  names(gymOrder([U('1', S.c), U('2', null), U('3', S.d), U('4', S.c)])));
ok('a bodyweight unit leaves you where you were', names(gymOrder([U('1', S.c), U('2', null), U('3', S.c)])) === '1 2 3' || names(gymOrder([U('1', S.c), U('2', null), U('3', S.c)])) === '1 3 2');
ok('the one that needs nothing new set up goes first', names(gymOrder([U('1', S.c), U('2', S.c, S.b), U('3', S.c)])) === '1 3 2');
ok('one unit, or none', names(gymOrder([U('1', S.c)])) === '1' && gymOrder([]).length === 0 && gymOrderWords(gymOrderGain([])) === null);
ok('a different order that saves no walk is not used', (() => {
  const g = gymOrderGain([U('1', S.c, S.b), U('2', S.d), U('3', S.b)]);
  return g.changes ? g.together.length > 0 : g.grouped.map((u) => u.name).join(' ') === '1 2 3';
})());

// ---- Daily Grind --------------------------------------------------------
const tags = (day) => day.slots.map((s) => `${s.tag} ${s.name}`);
{
  const off = rxDay(snapOf(), 'grind', D, { week: 1, n: 2 });
  ok('off: the program\'s order, and the offer says what grouping would do',
    off.slots[2].name === 'Lat pulldown' && off.gymFlow.on === false && off.gymFlow.changes === true && /leaves the cables and the barbell/.test(off.gymFlow.text), off.gymFlow);
  ok('each card says where it is done', off.slots[0].station === 'Cables' && off.slots[2].station === 'Pulldown machine' && off.slots[3].station === 'Dumbbells');

  const on = rxDay(snapOf({ grind: true }), 'grind', D, { week: 1, n: 2 });
  ok('on: the three cable supersets are back to back', on.slots.slice(0, 6).filter((s) => s.station === 'Cables').length === 5 && on.slots[2].name === 'Behind-back cable curl', tags(on));
  ok('on: the pulldown and dumbbell superset is last', on.slots[10].name === 'Lat pulldown' && on.slots[11].name === 'Dumbbell overhead triceps extension');
  ok('on: numbered as they now stand, 1A to 6B', on.slots.map((s) => s.tag).join() === '1A,1B,2A,2B,3A,3B,4A,4B,5A,5B,6A,6B');
  ok('on: every superset is still its own two exercises', (() => {
    const pairs = BUILTIN_LISTS.grind.workouts[1].pairs.map((p) => [p[0], p[1]].map((x) => liftKey(Array.isArray(x) ? x[0] : x)).join('+'));
    const got = []; for (let i = 0; i < on.slots.length; i += 2) got.push(on.slots[i].key + '+' + on.slots[i + 1].key);
    return got.length === pairs.length && got.every((g) => pairs.includes(g)) && on.slots.every((s, i) => s.pos === (i % 2 ? 'B' : 'A'));
  })());
  ok('on: same exercises, sets and reps as the program', on.slots.map((s) => `${s.key}:${s.sets}:${s.repTarget}`).sort().join() === off.slots.map((s) => `${s.key}:${s.sets}:${s.repTarget}`).sort().join());
  ok('on: the card says it is on, and what it did', on.gymFlow.on === true && /^The work at the cables and the barbell is back to back/.test(on.gymFlow.text), on.gymFlow.text);

  const w1 = rxDay(snapOf({ grind: true }), 'grind', D, { week: 1, n: 1 });
  const w1off = rxDay(snapOf(), 'grind', D, { week: 1, n: 1 });
  ok('a workout that is already in order does not move', tags(w1).join() === tags(w1off).join() && w1.gymFlow.changes === false && w1.gymFlow.text === null && w1.gymFlow.on === true);
  ok('it is per program: Daily Grind on leaves Shortcut to Shred alone', gymOrderOn(snapOf({ grind: true }), rxProgram('shred')) === false);
  for (let n = 1; n <= 5; n++) {
    const a = rxDay(snapOf(), 'grind', D, { week: 3, n }), b = rxDay(snapOf({ grind: true }), 'grind', D, { week: 3, n });
    ok(`workout ${n}: grouped has the same twelve cards, first superset first`, a.slots.length === b.slots.length && a.slots[0].key === b.slots[0].key && a.slots[1].key === b.slots[1].key
      && a.slots.map((s) => s.key).sort().join() === b.slots.map((s) => s.key).sort().join());
  }
}

// ---- it holds still through a workout -----------------------------------
{
  const snap = snapOf({ grind: true });
  const p = rxProgram('grind');
  const key = 'grind_w1_d2';
  const before = rxSlots(snap, p, 1, 2, D).map((s) => s.plannedKey);
  // swap the lat pulldown for something at another station
  const day = rxDay(snap, 'grind', D, { week: 1, n: 2 });
  const pull = day.slots.find((s) => s.name === 'Lat pulldown');
  const r = rxSwapAction(snap, { program: 'grind', week: 1, n: 2, date: D, slot: pull.plannedKey, action: 'other', name: 'Rows on the cables' });
  snap.custom.push({ id: snap.seq++, ...r.writes.add });
  ok('a card changed mid-workout does not reshuffle the rest', rxSlots(snap, p, 1, 2, D).map((s) => s.plannedKey).join() === before.join());

  // "do it later" still moves a superset to the end, after the grouping
  const second = rxDay(snap, 'grind', D, { week: 1, n: 2 }).slots[2];
  const l = rxSwapAction(snap, { program: 'grind', week: 1, n: 2, date: D, slot: second.plannedKey, action: 'later' });
  snap.custom.push({ id: snap.seq++, ...l.writes.add });
  const after = rxDay(snap, 'grind', D, { week: 1, n: 2 });
  ok('"do it later" still sends that superset to the end', after.slots[10].plannedKey === second.plannedKey && after.slots[10].later === true && after.slots[10].tag === '6A', tags(after));
  void key;
}

// ---- logging and finishing are the same either way ----------------------
{
  const run = (gymOrder) => {
    const snap = snapOf(gymOrder);
    let id = 1;
    const session = { id: id++, date: D, session_key: null, status: 'open', sets: [] };
    const day0 = rxDay(snap, 'grind', D, { week: 1, n: 2 });
    for (const s of day0.slots) {
      const out = rxLogSet({ ...snap, sessions: session.session_key ? [session] : [] }, { program: 'grind', week: 1, n: 2, date: D, key: s.key, weight: s.load === 'bw' ? null : 50, reps: 9 });
      session.session_key = out.sessionKey ?? session.session_key ?? 'grind_w1_d2';
      session.sets.push({ id: id++, exercise_key: s.key, weight: s.load === 'bw' ? null : 50, reps: 9, set_index: session.sets.filter((x) => x.exercise_key === s.key).length + 1, kind: 'working' });
    }
    return { day0, session };
  };
  const a = run({}), b = run({ grind: true });
  ok('a set logs on every card in either order', a.session.sets.length === 12 && b.session.sets.length === 12);
  ok('the same lifts are logged, only in a different order', a.session.sets.map((s) => s.exercise_key).sort().join() === b.session.sets.map((s) => s.exercise_key).sort().join()
    && a.session.sets.map((s) => s.exercise_key).join() !== b.session.sets.map((s) => s.exercise_key).join());
  void rxEndWorkout;

  // what the reply says comes next follows the round, not the letter
  const snap = snapOf();
  const day = rxDay(snap, 'grind', D, { week: 1, n: 2 });
  const [A, B] = day.slots;
  const sessionKey = rxSessionKey(rxProgram('grind'), 1, 2);
  const say = (done, key) => rxLogSet({ ...snap, sessions: done.length ? [{ id: 1, date: D, session_key: sessionKey, status: 'open',
    sets: done.map((k, i) => ({ id: 90 + i, exercise_key: k, weight: 20, reps: 19, set_index: 1, kind: 'working' })) }] : [] },
    { program: 'grind', week: 1, n: 2, date: D, key, weight: 20, reps: 19 }).reply.reply;
  ok('A first: the reply sends you straight to B', /Straight to 1B/.test(say([], A.key)), say([], A.key));
  ok('then B: the reply says rest', /Rest 30–60 seconds/.test(say([A.key], B.key)), say([A.key], B.key));
  ok('B first: the reply sends you straight to A', /Straight to 1A/.test(say([], B.key)), say([], B.key));
  ok('then A: the reply says rest, not "straight to B"', /Rest 30–60 seconds/.test(say([B.key], A.key)) && !/Straight to/.test(say([B.key], A.key)), say([B.key], A.key));
}

// ---- Shortcut to Shred: single lifts ------------------------------------
{
  const off = rxDay(snapOf(), 'shred', D, { week: 1, n: 1 });
  const on = rxDay(snapOf({ shred: true }), 'shred', D, { week: 1, n: 1 });
  ok('Shred: on keeps the same lifts and the first one first', on.slots[0].key === off.slots[0].key && on.slots.map((s) => s.key).sort().join() === off.slots.map((s) => s.key).sort().join());
  ok('Shred: single lifts are numbered 1, 2, 3 in the order shown', on.slots.map((s) => s.tag).join() === on.slots.map((_, i) => String(i + 1)).join());
  ok('Shred: the offer is only made when it changes something', off.gymFlow.changes === (on.slots.map((s) => s.key).join() !== off.slots.map((s) => s.key).join()), [off.gymFlow, on.slots.map((s) => s.name), off.slots.map((s) => s.name)]);
}

console.log(`\nstations: ${pass}/${pass + fail} pass`);
process.exit(fail ? 1 : 0);
