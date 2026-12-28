// "Change exercise": the swap list, the weight each replacement starts at, and
// the promise that the planned lift keeps its own numbers.
//
// The numbers here are the ones on the list Tony reviewed: a 225 lb bench
// works out to 93 lb a hand, so the card says the 90s.

import { FFE_WORKOUTS, pairKey } from './core/ffe.mjs';
import { ffeDay, ffeLogSet, ffeEndWorkout, ffeSlots, ffeSwapList, ffeSwapAction, ffeSessionKey } from './core/ffe-engine.mjs';
import {
  FFE_SWAPS, BLOCK_SWAPS, DB_SHARE, barToDumbbell, dumbbellToBar, convertLoad, knownWeight,
  blockSwapRule, ffeOtherKey,
} from './core/swaps.mjs';
import { SESSIONS, ALL_EXERCISES } from './core/plan.mjs';
import { LIBRARY } from './core/library.mjs';
import {
  dayPlan, logSet, endSession, sessionExercises, lookupExercise, blockSwapList, assertNoSetsToday,
} from './core/engine.mjs';
import { dropWeights } from './core/platecalc.mjs';

let pass = 0; const fails = [];
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`PASS  ${name}${detail ? '  — ' + detail : ''}`); }
  else { fails.push(name); console.log(`FAIL  ${name}${detail ? '  — ' + detail : ''}`); }
};
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}`);
const throws = (name, fn, status) => {
  try { fn(); ok(name, false, 'did not throw'); } catch (e) { ok(name, e.status === status, `${e.status}: ${e.message}`); }
};

// ---------------------------------------------------------------- the rule
ok('two dumbbells are 83% of the bar', DB_SHARE === 0.83);
eq('225 on the bar -> the 90s', barToDumbbell(225).weight, 90);
ok('and says it worked out to 93', Math.round(barToDumbbell(225).exact) === 93);
eq('135 -> the 55s', barToDumbbell(135).weight, 55);
eq('115 -> the 45s, the pair just below', barToDumbbell(115).weight, 45);
eq('205 -> the 85s', barToDumbbell(205).weight, 85);
ok('past the rack: the heaviest pair, and it says so', barToDumbbell(275).weight === 100 && barToDumbbell(275).capped);
ok('the 55s work out to 132.5 on a bar', Math.abs(dumbbellToBar(55) - 132.53) < 0.01);
const BAR = { key: 'x', load: 'bar' };
eq('which loads as 130, at or below', convertLoad('db', 55, 'bar', BAR).weight, 130);
eq('a Smith machine takes the same plates', convertLoad('bar', 225, 'smith', { key: 's', load: 'plate_machine', sides: 2 }).weight, 180);
eq('a hex bar takes the same total', convertLoad('bar', 185, 'hex', { key: 'h', load: 'bar', bar: 'trap' }).weight, 185);
eq('and the hex bar\'s own weight is used', convertLoad('bar', 185, 'hex', { key: 'h', load: 'bar', bar: 'trap' },
  { bars: { straight: 45, trap: 55, ez: 25 }, plates: [45, 35, 25, 10, 5, 2.5], dumbbells: { min: 5, max: 100, step: 5 } }).weight, 185);

// ------------------------------------------------------------- the FFE list
const rows = Object.values(FFE_SWAPS).flat();
eq('76 options on the list', rows.length, 76);
eq('47 of them are pairs already in the program', rows.filter((r) => r.from).length, 47);
eq('29 are additions', rows.filter((r) => r.id).length, 29);
{
  // Every program pair is on the list once.
  const seen = new Map();
  for (const r of rows) for (const n of r.from ?? []) {
    const k = pairKey(n, r.muscle);
    seen.set(k, (seen.get(k) ?? 0) + 1);
  }
  const all = FFE_WORKOUTS.flatMap((w) => w.pairs.map((p) => pairKey(w.n, p.muscle)));
  ok('every one of the 50 program pairs is on it exactly once', all.every((k) => seen.get(k) === 1) && seen.size === 50,
    all.filter((k) => seen.get(k) !== 1).join(', '));
  ok('every addition says why its 2nd move works, or is a calf pair',
    rows.filter((r) => r.id).every((r) => r.toes || (typeof r.why === 'string' && r.why.length > 30)));
  ok('numbers match the review page: chest 4 is the chest press machine', FFE_SWAPS.Chest[3].id === 'chest_machine');
  ok('legs 12 is the leg curl machine, after the belt squat joined the squats', FFE_SWAPS.Legs[11].id === 'legs_leg_curl' && FFE_SWAPS.Legs[5].id === 'legs_belt');
  ok('the gym\'s plate machines are loaded as plates, a peg each side',
    ['chest_machine', 'chest_decline', 'back_hs_pulldown', 'back_row_machine', 'legs_hack', 'legs_belt', 'legs_leg_curl', 'shoulders_machine', 'biceps_machine']
      .every((id) => { const r = rows.find((x) => x.id === id); return r && r.load === 'plate_machine' && r.sides === 2; }));
  ok('no addition calls the 2nd move a drop', !rows.some((r) => /\bdrop\b/i.test(`${r.a} ${r.b} ${r.why}`)));
}

const snap = { block: null, sessions: [], states: [], cardio: [], checkins: [], tests: [], custom: [], settings: {}, seq: 1 };
function persist(writes) {
  if (writes.session) {
    let s = snap.sessions.find((x) => x.date === writes.session.date && x.session_key === writes.session.session_key);
    if (!s) { s = { id: snap.seq++, ...writes.session, status: 'in_progress', sets: [] }; snap.sessions.push(s); }
    if (writes.set) s.sets.push({ id: snap.seq++, ...writes.set });
  }
  for (const st of writes.states ?? []) {
    const ex = snap.states.find((x) => x.exercise_key === st.exercise_key);
    if (ex) Object.assign(ex, st); else snap.states.push({ ...st });
  }
}
function finish(date, n) {
  const out = ffeEndWorkout(snap, { date, workout: n });
  snap.sessions.find((x) => x.date === date && x.session_key === ffeSessionKey(n)).status = 'done';
  persist({ states: out.writes.states });
  return out.reply;
}
function change(input) {
  const { reply, writes } = ffeSwapAction(snap, input);
  snap.custom = snap.custom.filter((c) => !writes.remove.includes(c.id));
  if (writes.add) snap.custom.push({ id: snap.seq++, ...writes.add });
  return reply;
}

// ------------------------------------------- a first swap, nothing lifted yet
const mon = '2026-12-14';
const chest5 = pairKey(5, 'Chest');
{
  const list = ffeSwapList(snap, { date: mon, workout: 5, pairKey: chest5 });
  eq('the bench card offers eight other chest pairs', list.options.length, 8);
  ok('the same kind of move first: dumbbells on top', list.options[0].key === pairKey(1, 'Chest'), list.options[0].name);
  ok('then the Smith machine, the two plate machines and push-ups',
    list.options.slice(1, 5).map((o) => o.kit).join() === 'Smith machine,Hammer Strength chest press,Hammer Strength decline press,No equipment');
  ok('flyes come after the presses', list.options.slice(5).every((o) => o.group === 'Fly'));
  ok('the bench itself is not offered', !list.options.some((o) => o.key === chest5));
  ok('with nothing lifted yet, the dumbbells are a test set', list.options[0].basis === 'test', list.options[0].short);
  ok('push-ups need no weight', list.options[4].basis === 'none');
}

// Bench 225 for two sets and finish, so the bench has a number to carry.
persist(ffeLogSet(snap, { date: mon, workout: 5, pairKey: chest5, weight: 225, aReps: 13, bReps: 6 }).writes);
persist(ffeLogSet(snap, { date: mon, workout: 5, pairKey: chest5, weight: 225, aReps: 12, bReps: 5 }).writes);
finish(mon, 5);
eq('the bench stands at 225', knownWeight(snap, chest5), 225);

// --------------------------------------- next time: the bench is taken
const sat = '2026-12-19';
{
  const list = ffeSwapList(snap, { date: sat, workout: 5, pairKey: chest5 });
  const [db, smith, machine] = list.options;
  ok('dumbbells are worked out from the bar', db.basis === 'calc', db.short);
  ok('and it names the 90s', /90 lb dumbbell in each hand/.test(db.short), db.short);
  ok('the Smith machine takes the same plates', smith.basis === 'plates' && /45 \+ 45 each side/.test(smith.short), smith.short);
  // 1.19: the gym's chest machine has the bench behind it, so it gets a number
  // worked out from the bench (core/match.mjs). 225 for 12 is about 215 at the
  // middle of the window, and 85% of that is 180 of plates.
  ok('the chest machine is worked out from the bench', machine.basis === 'match' && /^From your bench press: 45 \+ 45 each side/.test(machine.short), machine.short);

  const r = change({ date: sat, workout: 5, pairKey: chest5, action: 'swap', optionKey: db.key });
  ok('the swap is accepted', r.ok && r.key === pairKey(1, 'Chest'), r.name);

  const day = ffeDay(snap, sat, 5);
  const card = day.pairs[0];
  ok('the chest card is now the dumbbell pair', card.aName === 'Reverse-grip dumbbell bench press' && card.key === pairKey(1, 'Chest'));
  ok('it still knows what it stands in for', card.plannedKey === chest5 && card.swap?.instead === 'Reverse-grip bench press');
  eq('it opens at the 90s', card.weight, 90);
  ok('and says so in gym words', card.breakdown.plain === '90 lb dumbbell in each hand', card.breakdown.plain);
  ok('the note explains the sum', /225 lb/.test(card.swap.note) && /93 lb in each hand/.test(card.swap.note), card.swap.note);
  ok('the why belongs to the dumbbell pair', /dumbbells/.test(card.why ?? ''), card.why);
  ok('the other nine cards are untouched', day.pairs.slice(1).every((p) => !p.swap && p.key === p.plannedKey));
  ok('a swapped card can still be put back', card.canSwap === true);

  // Log on the replacement.
  const rr = ffeLogSet(snap, { date: sat, workout: 5, pairKey: card.key, weight: 90, aReps: 16, bReps: 7 });
  persist(rr.writes);
  ok('the set is saved under the replacement', rr.writes.set.exercise_key === pairKey(1, 'Chest'));
  ok('the coach line still works', /too light/.test(rr.reply.reply) && /95 lb dumbbell/.test(rr.reply.reply), rr.reply.reply);
  throws('logging on the planned pair is refused: it is not on today\'s card',
    () => ffeLogSet(snap, { date: sat, workout: 5, pairKey: chest5, weight: 225, aReps: 12, bReps: 5 }), 400);
  throws('once a set is logged the card cannot be put back',
    () => change({ date: sat, workout: 5, pairKey: chest5, action: 'undo' }), 409);
  throws('or swapped again',
    () => change({ date: sat, workout: 5, pairKey: chest5, action: 'swap', optionKey: 'ffe_wx_chest_smith' }), 409);

  persist(ffeLogSet(snap, { date: sat, workout: 5, pairKey: card.key, weight: 95, aReps: 13, bReps: 6 }).writes);
  const end = finish(sat, 5);
  const dec = end.decisions.find((d) => d.muscle === 'Chest');
  ok('the decision is the replacement\'s', dec.pairKey === pairKey(1, 'Chest') && dec.rule === 'GO UP', `${dec.rule} ${dec.from}->${dec.to}`);
  ok('and the summary says which pair it was', /dumbbell/.test(dec.swapped ?? ''), dec.swapped);
  eq('the bench keeps its own number', snap.states.find((s) => s.exercise_key === chest5).working_weight, 225);
  eq('the dumbbell pair has its own', snap.states.find((s) => s.exercise_key === pairKey(1, 'Chest')).working_weight, 100);

  // The swap was for that day only.
  const next = ffeDay(snap, '2026-12-24', 5);
  ok('next time the bench is back', next.pairs[0].key === chest5 && !next.pairs[0].swap && next.pairs[0].weight === 225);
  // And workout 1's own card opens at what the swap left behind.
  eq('workout 1 opens at the dumbbell weight', ffeDay(snap, '2026-12-25', 1).pairs[0].weight, 100);
  // A later swap is "your last weight", not worked out again.
  const again = ffeSwapList(snap, { date: '2026-12-24', workout: 5, pairKey: chest5 }).options[0];
  ok('from the second time on it is your own last weight', again.basis === 'own' && /100 lb dumbbell/.test(again.short), again.short);
}

// ------------------------------------------------ put it back, do it later
{
  const d = '2026-12-26';
  change({ date: d, workout: 5, pairKey: chest5, action: 'swap', optionKey: 'ffe_wx_chest_smith' });
  let card = ffeDay(snap, d, 5).pairs[0];
  ok('the Smith pair is on the card', card.key === 'ffe_wx_chest_smith' && card.load === 'plate_machine' && card.sides === 2);
  eq('at the same plates as the bar', card.weight, 180);
  ok('named per side, like the leg press', card.breakdown.plain === '45 + 45 each side = 180 lb of plates', card.breakdown.plain);
  ok('with the reason', /Smith bar is lighter/.test(card.swap.note), card.swap.note);

  change({ date: d, workout: 5, pairKey: chest5, action: 'undo' });
  card = ffeDay(snap, d, 5).pairs[0];
  ok('put it back restores the bench', card.key === chest5 && !card.swap);

  change({ date: d, workout: 5, pairKey: chest5, action: 'later' });
  let day = ffeDay(snap, d, 5);
  ok('do it later moves the card to the end', day.pairs[9].plannedKey === chest5 && day.pairs[9].later === true);
  ok('and renumbers the list', day.pairs[0].muscle === 'Back' && day.pairs[0].order === 1 && day.pairs[9].order === 10);
  ok('its numbers are untouched', day.pairs[9].weight === 225 && day.pairs[9].key === chest5);
  change({ date: d, workout: 5, pairKey: pairKey(5, 'Legs'), action: 'later' });
  day = ffeDay(snap, d, 5);
  ok('two moved cards keep the order they were moved in',
    day.pairs[8].muscle === 'Chest' && day.pairs[9].muscle === 'Legs');
  change({ date: d, workout: 5, pairKey: chest5, action: 'undo_later' });
  change({ date: d, workout: 5, pairKey: pairKey(5, 'Legs'), action: 'undo_later' });
  ok('undo puts the order back', ffeDay(snap, d, 5).pairs[0].key === chest5);
  ok('nothing is left behind', snap.custom.filter((c) => c.date === d).length === 0);
}

// ------------------------------------------------------- something else
{
  const d = '2026-12-27';
  const tri = pairKey(5, 'Triceps');
  throws('something else needs a name', () => change({ date: d, workout: 5, pairKey: tri, action: 'other', name: '  ' }), 400);
  change({ date: d, workout: 5, pairKey: tri, action: 'other', name: 'Bench dips' });
  const card = ffeDay(snap, d, 5).pairs.find((p) => p.muscle === 'Triceps');
  ok('the typed name is on the card', card.aName === 'Bench dips' && card.bName === null && card.swap.other === true);
  ok('it has no weight to offer', card.weight == null && card.key === ffeOtherKey('Triceps'));
  const r = ffeLogSet(snap, { date: d, workout: 5, pairKey: card.key, weight: null, aReps: 15, bReps: null });
  persist(r.writes);
  ok('the set carries what was done', r.writes.set.notes === 'Bench dips');
  const end = finish(d, 5);
  ok('nothing is remembered for it', !snap.states.some((s) => s.exercise_key === ffeOtherKey('Triceps')));
  ok('the summary still lists it', end.decisions.some((x) => x.muscle === 'Triceps' && /Bench dips/.test(x.reason)));
  ok('the planned triceps pair was never given a weight', !snap.states.some((s) => s.exercise_key === tri));
}

// ------------------------------------------------- twins, toes and bars
{
  const d = '2026-12-28';
  // Seated calf raise, toes out (workout 2) -> the standing machine keeps the toes.
  const calf = ffeSwapList(snap, { date: d, workout: 2, pairKey: pairKey(2, 'Calves') }).options;
  ok('calves: the standing machine keeps toes turned out', calf[0].key === pairKey(4, 'Calves') && /toes turned out/.test(calf[0].name), calf[0].name);
  ok('calves: the seated machine itself is not offered', !calf.some((o) => o.kit === 'Seated calf machine'));
  ok('calves: the Smith option names the toes too', /Smith calf raise on a plate, toes turned out/.test(calf.find((o) => o.kit === 'Smith machine').name));
  // Workout 5 turns the toes in.
  const calf5 = ffeSwapList(snap, { date: d, workout: 5, pairKey: pairKey(5, 'Calves') }).options;
  ok('calves: toes in goes to the toes-in standing pair', calf5[0].key === pairKey(1, 'Calves'), calf5[0].name);

  // Forearms 4 is the same pair in workouts 2 and 5: the one trained last wins.
  let fore = ffeSwapList(snap, { date: d, workout: 1, pairKey: pairKey(1, 'Forearms') }).options;
  ok('forearms: the twin defaults to workout 2', fore.some((o) => o.key === pairKey(2, 'Forearms')));
  persist(ffeLogSet(snap, { date: d, workout: 5, pairKey: pairKey(5, 'Forearms'), weight: 45, aReps: 13, bReps: 6 }).writes);
  fore = ffeSwapList(snap, { date: '2026-12-29', workout: 1, pairKey: pairKey(1, 'Forearms') }).options;
  const twin = fore.find((o) => o.key === pairKey(5, 'Forearms'));
  ok('forearms: after training it in workout 5, that one is offered', !!twin && twin.basis === 'own', twin?.short);

  // Deadlift at 185 -> the hex bar keeps the total, on its own bar weight.
  persist(ffeLogSet(snap, { date: '2026-12-30', workout: 1, pairKey: pairKey(1, 'Legs'), weight: 185, aReps: 12, bReps: 6 }).writes);
  snap.settings = { equipment: { bars: { straight: 45, trap: 55, ez: 25 } } };
  const hex = ffeSwapList(snap, { date: '2026-12-31', workout: 1, pairKey: pairKey(1, 'Legs') }).options.find((o) => o.key === 'ffe_wx_legs_hex');
  ok('legs: the hex bar keeps the total', hex.basis === 'total', hex.short);
  ok('and is loaded for a 55 lb hex bar', /55 lb bar \+ 45 \+ 10 \+ 10 each side = 185 lb/.test(hex.short), hex.short);
  ok('and is flagged', hex.flag === 'loads the spine');
  snap.settings = {};

  // Dumbbells first, bar second: workout 1's chest pair carried to the bench.
  const fresh = { ...snap, sessions: [], states: [{ exercise_key: pairKey(1, 'Chest'), working_weight: 55 }], custom: [] };
  const bar = ffeSwapList(fresh, { date: d, workout: 1, pairKey: pairKey(1, 'Chest') }).options[0];
  ok('dumbbells to a bar: the 55s become 130', bar.basis === 'calc' && /= 130 lb/.test(bar.short), bar.short);
  change({ date: d, workout: 1, pairKey: pairKey(1, 'Chest'), action: 'swap', optionKey: pairKey(5, 'Chest') });
  ok('and its own number wins once it exists', ffeDay(snap, d, 1).pairs[0].swap.basis === 'own');
  change({ date: d, workout: 1, pairKey: pairKey(1, 'Chest'), action: 'undo' });

  throws('a pair from another body part is refused',
    () => change({ date: d, workout: 1, pairKey: pairKey(1, 'Chest'), action: 'swap', optionKey: pairKey(1, 'Back') }), 400);
  throws('an unknown action is refused', () => change({ date: d, workout: 1, pairKey: pairKey(1, 'Chest'), action: 'nope' }), 400);
  ok('every option on every card resolves',
    FFE_WORKOUTS.every((w) => w.pairs.every((p) => {
      const list = ffeSwapList(snap, { date: d, workout: w.n, pairKey: pairKey(w.n, p.muscle) }).options;
      return list.length >= 4 && list.every((o) => o.key && o.name && o.short && !/undefined|null/.test(o.name));
    })));
  ok('and every one can be swapped in and put back',
    FFE_WORKOUTS.every((w) => w.pairs.every((p) => {
      const k = pairKey(w.n, p.muscle);
      const date = '2027-02-01';
      return ffeSwapList(snap, { date, workout: w.n, pairKey: k }).options.every((o) => {
        change({ date, workout: w.n, pairKey: k, action: 'swap', optionKey: o.key });
        const slot = ffeSlots(snap, w.n, date).find((s) => s.plannedKey === k);
        const good = slot.key === o.key && slot.swap === true;
        change({ date, workout: w.n, pairKey: k, action: 'undo' });
        return good;
      });
    })));
}

// ================================================================ the block
const blk = {
  block: { id: 1, label: 'test', start_date: '2026-12-07', weeks: 8, start_weight: 212, start_waist: 38 },
  sessions: [], states: [], cardio: [], checkins: [], tests: [], custom: [], settings: {}, seq: 1,
};
function blkLog(input) {
  const { reply, writes } = logSet(blk, input);
  const w = writes.session;
  let s = blk.sessions.find((x) => x.date === w.date && x.session_key === w.session_key);
  if (!s) { s = { id: blk.seq++, date: w.date, week: w.week, session_key: w.session_key, status: 'in_progress', sets: [] }; blk.sessions.push(s); }
  s.sets.push({ id: blk.seq++, ...writes.set });
  const st = blk.states.find((x) => x.exercise_key === writes.state.exercise_key);
  if (st) Object.assign(st, writes.state); else blk.states.push({ ...writes.state });
  return reply;
}
function blkEnd(date, sessionKey) {
  const out = endSession(blk, { date, sessionKey, status: 'done' });
  blk.sessions.find((s) => s.id === out.writes.sessionId).status = 'done';
  for (const st of out.writes.states) {
    const ex = blk.states.find((x) => x.exercise_key === st.exercise_key);
    if (ex) Object.assign(ex, st); else blk.states.push({ ...st });
  }
  return out.reply;
}
const custom = (row) => blk.custom.push({ id: blk.seq++, ...row });

{
  eq('all 26 lifts in the block have a list', Object.keys(BLOCK_SWAPS).sort(), Object.keys(ALL_EXERCISES).sort());
  const bad = [];
  for (const [planned, list] of Object.entries(BLOCK_SWAPS)) {
    const session = SESSIONS[ALL_EXERCISES[planned].sessionKey];
    for (const [k, rule] of list) {
      if (!lookupExercise(k)) bad.push(`${planned}->${k}: unknown lift`);
      if (session.exercises.some((e) => e.key === k)) bad.push(`${planned}->${k}: already in that workout`);
      if (!['own', 'same', 'total', 'calc', 'test', 'none'].includes(rule)) bad.push(`${planned}->${k}: rule ${rule}`);
      if (rule === 'own' && !ALL_EXERCISES[k]) bad.push(`${planned}->${k}: "own" must be another day's lift`);
    }
  }
  ok('every replacement is a real lift, from another day or the library', bad.length === 0, bad.join('; '));
  ok('the library holds the ones the plan lacks', !!LIBRARY.row_machine && !!LIBRARY.hex_bar_rdl && !!LIBRARY.curl_machine);
  ok('the rule is looked up per pair', blockSwapRule('db_bench', 'bb_bench').rule === 'calc' && blockSwapRule('db_bench', 'ohp') === null);
}

// Friday, Upper B: dumbbell bench at 60s, then next week the dumbbells are gone.
const fri = '2026-12-11', fri2 = '2026-12-18';
for (let i = 0; i < 4; i++) blkLog({ date: fri, sessionKey: 'upperB', exerciseKey: 'db_bench', weight: 60, reps: 10, rpe: 8 });
blkEnd(fri, 'upperB');
const benchBefore = blk.states.find((s) => s.exercise_key === 'db_bench').working_weight;
{
  const list = blockSwapList(blk, { date: fri2, sessionKey: 'upperB', exerciseKey: 'db_bench' });
  eq('the dumbbell bench offers five replacements', list.options.map((o) => o.key), ['db_incline_press', 'machine_chest_press', 'hs_decline_press', 'pushup', 'bb_bench']);
  ok('another day\'s lift says which day', list.options[0].kit === 'From Upper A', list.options[0].kit);
  ok('a machine gets no number', list.options[1].basis === 'test' && list.options[1].short === 'Start light, find it');
  ok('a push-up has no weight', list.options[3].basis === 'none');
  const bb = list.options[4];
  const want = Math.floor((benchBefore * 2 / 0.83 - 45) / 5) * 5 + 45;
  ok('the barbell is worked out from the dumbbells', bb.basis === 'calc' && bb.short.includes(`= ${want} lb`), bb.short);
  ok('and is flagged', bb.flag === 'harder on the shoulder');

  custom({ session_key: 'upperB', date: fri2, kind: 'swap', exercise_key: 'bb_bench', replaces: 'db_bench' });
  const day = dayPlan(blk, fri2, 'upperB');
  const card = day.exercises.find((e) => e.key === 'bb_bench');
  ok('the barbell is on the card, in the bench\'s slot', !!card && day.exercises[1].key === 'bb_bench');
  ok('it keeps the slot\'s sets and reps', card.sets === 4 && card.repLow === 8 && card.repHigh === 12);
  eq('it opens at the worked-out weight', card.weight, want);
  ok('with the reason and the flag', /works out to/.test(card.swap.note) && card.swap.flag === 'harder on the shoulder', card.swap.note);
  ok('and says what it replaces', card.swap.instead === 'Flat DB bench, neutral grip' && card.slotKey === 'db_bench');
  ok('it is not passed off as a suggested start', card.suggested === false);
  ok('the old stand-in maths is not used for a listed swap', card.standsIn === null);

  for (let i = 0; i < 4; i++) blkLog({ date: fri2, sessionKey: 'upperB', exerciseKey: 'bb_bench', weight: want, reps: 12, rpe: 7 });
  throws('a card with sets on it cannot be put back',
    () => assertNoSetsToday(blk, { date: fri2, sessionKey: 'upperB', exerciseKey: 'bb_bench' }), 409);
  const end = blkEnd(fri2, 'upperB');
  eq('the dumbbell bench keeps its own number', blk.states.find((s) => s.exercise_key === 'db_bench').working_weight, benchBefore);
  ok('the barbell has its own thread', blk.states.find((s) => s.exercise_key === 'bb_bench').working_weight >= want);
  ok('nothing is converted back onto the planned lift', (end.substitutions ?? []).length === 0);

  const later = dayPlan(blk, '2026-12-25', 'upperB');
  ok('next week the dumbbell bench is back', later.exercises[1].key === 'db_bench' && !later.exercises[1].swap);
  // The fix that came with this: a swap belongs to its own day.
  const r = blkLog({ date: '2026-12-25', sessionKey: 'upperB', exerciseKey: 'db_bench', weight: benchBefore, reps: 10, rpe: 8 });
  ok('and last week\'s swap does not block logging it', r.ok === true);
}

// The other rules, read straight off the card.
{
  const mon2 = '2026-12-14';
  blk.states.push({ exercise_key: 'rfe_split_squat', working_weight: 25 }, { exercise_key: 'db_rdl', working_weight: 50 });
  custom({ session_key: 'lowerA', date: mon2, kind: 'swap', exercise_key: 'split_squat', replaces: 'rfe_split_squat' });
  custom({ session_key: 'lowerA', date: mon2, kind: 'swap', exercise_key: 'hex_bar_rdl', replaces: 'db_rdl' });
  custom({ session_key: 'lowerA', date: mon2, kind: 'swap', exercise_key: 'hack_squat', replaces: 'box_squat' });
  custom({ session_key: 'lowerA', date: mon2, kind: 'swap', exercise_key: 'side_plank', replaces: 'pallof' });
  const day = dayPlan(blk, mon2, 'lowerA');
  const by = Object.fromEntries(day.exercises.map((e) => [e.key, e]));
  ok('same dumbbells: the split squat takes the 25s', by.split_squat.weight === 25 && by.split_squat.swap.basis === 'same', by.split_squat.swap.note);
  ok('same total: two 50s are 100 on the hex bar', by.hex_bar_rdl.weight === 100 && by.hex_bar_rdl.swap.basis === 'total', by.hex_bar_rdl.breakdown.plain);
  ok('the hex bar is loaded as a bar', /lb bar \+ 25 \+ 2\.5 each side = 100 lb/.test(by.hex_bar_rdl.breakdown.plain), by.hex_bar_rdl.breakdown.plain);
  ok('a machine opens with no number', by.hack_squat.weight === null && by.hack_squat.swap.basis === 'test');
  ok('and says to start light', by.hack_squat.breakdown.plain === 'Start light and find it' && /sure you can do 10 times/.test(by.hack_squat.swap.note), by.hack_squat.swap.note);
  ok('the list\'s own name is on the card', by.hack_squat.name === 'Hack squat machine');
  ok('a hold keeps its own seconds, not the slot\'s reps', by.side_plank.repLow === 20 && by.side_plank.repHigh === 45 && by.side_plank.sets === 3);
  ok('planned cards can be swapped, added ones cannot', by.leg_curl.canSwap === true);

  // Do it later, and something else.
  custom({ session_key: 'lowerA', date: mon2, kind: 'later', exercise_key: 'box_squat', replaces: null });
  let list = sessionExercises(blk, 'lowerA', mon2);
  ok('do it later moves the slot to the end, replacement and all', list.at(-1).key === 'hack_squat' && list.at(-1).later === true);
  custom({ session_key: 'lowerA', date: mon2, kind: 'other', exercise_key: 'other_calf_raise', replaces: 'calf_raise', name: 'Tibialis raises' });
  list = sessionExercises(blk, 'lowerA', mon2);
  const other = list.find((e) => e.other);
  ok('something else takes the slot\'s sets and reps', other.name === 'Tibialis raises' && other.sets === 3 && other.repLow === 12 && other.load === 'plain');
  blkLog({ date: mon2, sessionKey: 'lowerA', exerciseKey: 'other_calf_raise', weight: 20, reps: 15, rpe: 7 });
  blkLog({ date: mon2, sessionKey: 'lowerA', exerciseKey: 'other_calf_raise', weight: 20, reps: 15, rpe: 7 });
  blkLog({ date: mon2, sessionKey: 'lowerA', exerciseKey: 'other_calf_raise', weight: 20, reps: 15, rpe: 7 });
  const end = blkEnd(mon2, 'lowerA');
  ok('it is in the summary', end.decisions.some((d) => d.exercise === 'Tibialis raises'));
  const card = dayPlan(blk, mon2, 'lowerA').exercises.find((e) => e.swap?.other);
  ok('and says nothing carries over', card.swap.other === true && /nothing carries over/.test(card.swap.note));
  const again = dayPlan({ ...blk, sessions: blk.sessions.filter((s) => s.date !== mon2) }, mon2, 'lowerA').exercises.find((e) => e.swap?.other);
  ok('no weight is offered for it another time', again.weight == null, String(again.weight));
  ok('the calf raise never got a number from it', !blk.states.some((s) => s.exercise_key === 'calf_raise'));
}

// A swap made outside the list keeps the older rule: one thread per movement.
{
  const b2 = {
    block: blk.block, sessions: [], states: [{ exercise_key: 'box_squat', working_weight: 135 }],
    cardio: [], checkins: [], tests: [], settings: {},
    custom: [{ id: 1, session_key: 'lowerA', date: '2026-12-21', kind: 'swap', exercise_key: 'back_squat', replaces: 'box_squat' }],
  };
  const card = dayPlan(b2, '2026-12-21', 'lowerA').exercises[0];
  ok('a library swap off the list still stands in the old way', card.key === 'back_squat' && card.standsIn?.key === 'box_squat' && card.swap === null);
}

// ------------------------------------------------- drop the weight 20-30%
eq('205 drops to 165, 155 and 145', dropWeights({ weight: 205 }).map((d) => d.weight), [165, 155, 145]);
eq('each one says its cut', dropWeights({ weight: 205 }).map((d) => d.pct), [20, 25, 30]);
eq('225 drops to 180, 170 and 155', dropWeights({ weight: 225 }).map((d) => d.weight), [180, 170, 155]);
eq('a leg press drops its plates', dropWeights({ implement: 'legpress', weight: 450 }).map((d) => d.weight), [360, 335, 315]);
eq('kilos work the same', dropWeights({ unit: 'kg', weight: 100 }).map((d) => d.weight), [80, 75, 70]);
eq('an empty bar has nothing to drop', dropWeights({ weight: 45 }), []);
eq('nor does a bar with almost nothing on it', dropWeights({ weight: 50 }), []);
ok('a drop is always loadable in 5s', dropWeights({ weight: 315 }).every((d) => d.weight % 5 === 0));
ok('and always lighter than the set', dropWeights({ weight: 135 }).every((d) => d.weight < 135));

console.log(fails.length ? `\nswaps: ${fails.length} FAILED\n  ${fails.join('\n  ')}` : `\nswaps: ${pass}/${pass} pass`);
if (fails.length) process.exit(1);
