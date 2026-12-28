// The app's own workouts for Daily Grind and Shortcut to Shred
// (core/rx-builtin.mjs): that they say what the programs say, and the engine
// run on them end to end. selftest-rx.mjs checks the rules on made-up
// workouts; this file is the one that changes if a workout does.

import { GRIND, GRIND_SCHEME, grindTechnique } from './core/grind.mjs';
import { SHRED, SHRED_SCHEME, shredFocus } from './core/shred.mjs';
import { LIFTS, GROUPS, liftKey, liftOtherKey, swapCandidates } from './core/lifts.mjs';
import { PROGRAMS, isOtherProgramKey, isRxId } from './core/programs.mjs';
import { ALL_EXERCISES, SESSIONS } from './core/plan.mjs';
import { LIBRARY } from './core/library.mjs';
import { FFE_WORKOUTS, pairKey } from './core/ffe.mjs';
import {
  rxDay, rxLogSet, rxEndWorkout, rxSwapList, rxSwapAction, rxPlan, rxProgress, rxWhere, rxSessionKey,
  epley1rm, epleyWeight, weightFor, lastOuting, setsLine, rxCheckLists,
} from './core/rx-engine.mjs';
import { BUILTIN_LISTS } from './core/rx-builtin.mjs';
import { dropFor, lastSetPlan, snapLoad, rxBreakdown, shortLoad } from './core/rx-load.mjs';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`PASS  ${name}${detail ? '  — ' + detail : ''}`); }
  else { fail++; console.log(`FAIL  ${name}${detail ? '  — ' + detail : ''}`); }
};
const throws = (fn) => { try { fn(); return null; } catch (e) { return e; } };

const lists = rxCheckLists(BUILTIN_LISTS);
const GRIND_WORKOUTS = lists.grind.workouts;
const SHRED_DAYS = lists.shred.days;

// A snapshot, and the way the adapters persist to it. The engine uses the
// app's own workouts when it is handed no others.
const fresh = () => ({ block: null, sessions: [], states: [], cardio: [], checkins: [], tests: [], custom: [], settings: {}, seq: 1 });
let snap = fresh();
function persist(writes) {
  if (writes.session) {
    let s = snap.sessions.find((x) => x.date === writes.session.date && x.session_key === writes.session.session_key);
    if (!s) {
      s = { id: snap.seq++, ...writes.session, status: 'in_progress', sets: [] };
      snap.sessions.push(s);
    }
    if (writes.set) s.sets.push({ id: snap.seq++, ...writes.set });
  }
  for (const st of writes.states ?? []) {
    const ex = snap.states.find((x) => x.exercise_key === st.exercise_key);
    if (ex) Object.assign(ex, st);
    else snap.states.push({ ...st });
  }
}
const log = (program, week, n, date, id, weight, reps, extra = {}) => {
  const r = rxLogSet(snap, { program, week, n, date, key: liftKey(id), weight, reps, ...extra });
  persist(r.writes);
  return r.reply;
};
function finish(program, week, n, date) {
  const out = rxEndWorkout(snap, { program, week, n, date });
  const s = snap.sessions.find((x) => x.date === date && x.session_key === out.reply.sessionKey);
  s.status = out.writes.sessionStatus;
  persist({ states: out.writes.states });
  return out.reply;
}
function swap(input) {
  const out = rxSwapAction(snap, input);
  snap.custom = snap.custom.filter((c) => !out.writes.remove.includes(c.id));
  if (out.writes.add) snap.custom.push({ id: snap.seq++, ...out.writes.add });
  return out.reply;
}
const card = (day, id) => day.slots.find((s) => s.key === liftKey(id));

// ============================================================ program shape
console.log('--- the programs as written ---');

ok('Daily Grind: five workouts', GRIND_WORKOUTS.length === 5);
ok('Daily Grind: 6, 6, 5, 6, 6 supersets', GRIND_WORKOUTS.map((w) => w.pairs.length).join() === '6,6,5,6,6');
ok('Daily Grind: four sets, three on the last superset of workouts 1 and 4',
  GRIND_WORKOUTS.every((w) => w.pairs.every((p, i) => p.sets === ((w.n === 1 || w.n === 4) && i === w.pairs.length - 1 ? 3 : 4))));
const RANGES = ['12-15', '18-20', '25-30', '3-6', '8-10'];
ok('Daily Grind: every week uses each rep range once', GRIND_SCHEME.every((row) => [...row].sort().join() === RANGES.join()));
ok('Daily Grind: every workout meets each rep range once in five weeks',
  [0, 1, 2, 3, 4].every((n) => GRIND_SCHEME.map((row) => row[n]).sort().join() === RANGES.join()));
ok('Daily Grind: week 1 has no drop sets or rest-pauses', RANGES.every((r) => grindTechnique(1, r) === 'none'));
ok('Daily Grind: drop sets on the low-rep days', grindTechnique(2, '3-6') === 'drop' && grindTechnique(5, '8-10') === 'drop');
ok('Daily Grind: rest-pauses on the high-rep days',
  ['12-15', '18-20', '25-30'].every((r) => grindTechnique(3, r) === 'restpause'));
ok('Daily Grind: 12 cards on workout 1, 10 on workout 3', GRIND.slots(lists.grind, 1, 1).length === 12 && GRIND.slots(lists.grind, 1, 3).length === 10);
ok('Daily Grind: "dumbbell curl or barbell curl" is shown as written and says how to pick the bar',
  GRIND.slots(lists.grind, 1, 1)[3].as === 'Dumbbell curl or barbell curl' && /Barbell curl/.test(GRIND.slots(lists.grind, 1, 1)[3].note));

ok('Shred: 36 days', SHRED_DAYS.length === 36);
ok('Shred: 7 or 8 exercises a day', SHRED_DAYS.every((d) => d.rows.length === 7 || d.rows.length === 8));
ok('Shred: three or four sets each', SHRED_DAYS.every((d) => d.rows.every((r) => r.sets === 3 || r.sets === 4)));
ok('Shred: the split repeats, days 4-6 = days 1-3', shredFocus(4) === shredFocus(1) && shredFocus(6) === 'Back, traps, biceps, forearms');
ok('Shred: days 1-3 get heavier, days 4-6 lighter',
  SHRED_SCHEME.map((r) => r.join('/')).join(' ') === '9-11/12-15 6-8/16-20 2-5/21-30 9-11/12-15 6-8/16-20 2-5/21-30');
const sd = (w, d) => SHRED.slots(lists.shred, w, d);
ok('Shred: bench opens every day 1 at the week\'s heavy reps',
  [1, 2, 3, 4, 5, 6].every((w) => sd(w, 1)[0].lift === 'bench_press' && `${sd(w, 1)[0].repLow}-${sd(w, 1)[0].repHigh}` === SHRED_SCHEME[w - 1][0]));
ok('Shred: the odd ranges are kept (week 2 abs at 7-8 on a 6-8 day)', sd(2, 1)[5].lift === 'rope_cable_crunch' && sd(2, 1)[5].repLow === 7);
ok('Shred: leg extension is 3 sets in week 2, 4 otherwise', sd(2, 5)[3].sets === 3 && sd(1, 5)[3].sets === 4 && sd(3, 5)[3].sets === 4);
ok('Shred: week 2 day 5 ends on the leg press calf raise, week 1 on the donkey',
  sd(2, 5).at(-1).lift === 'leg_press_calf_raise' && sd(1, 5).at(-1).lift === 'donkey_calf_raise');
ok('Shred: the deadlift is last on week 4 day 2, fifth in week 5',
  sd(4, 2).at(-1).lift === 'deadlift' && sd(4, 2).at(-1).as === 'Barbell deadlift' && sd(5, 2)[4].lift === 'deadlift');
ok('Shred: phase 2 changes the exercises and keeps the key lifts',
  sd(4, 1)[1].lift === 'incline_bench' && sd(1, 1)[1].lift === 'incline_db_press' && sd(4, 1)[0].lift === 'bench_press');

const used = new Set([
  ...GRIND_WORKOUTS.flatMap((w) => w.pairs.flatMap((p) => [p.a.lift, p.b.lift])),
  ...SHRED_DAYS.flatMap((d) => d.rows.map((r) => r.lift)),
]);
ok('every lift a program names is in the catalog', [...used].every((id) => LIFTS[id]));
ok('the two programs use 96 different lifts', used.size === 96, `${used.size} of ${Object.keys(LIFTS).length} in the catalog`);
ok('every program lift has at least two things to swap to',
  [...used].every((id) => swapCandidates(id).length >= 2),
  [...used].filter((id) => swapCandidates(id).length < 2).join());
ok('a swap list never offers the lift itself, or the same lift twice',
  [...used].every((id) => {
    const ids = swapCandidates(id).map((c) => c.lift.id);
    return !ids.includes(id) && new Set(ids).size === ids.length;
  }));
ok('the same movement on other equipment comes first', swapCandidates('bench_press').slice(0, 2).map((c) => c.lift.id).join() === 'db_bench,smith_bench');
ok('every group has a title and at least one lift', Object.values(GROUPS).every((g) => g.title && g.lifts.length));
ok('plate machines say they have a peg each side',
  Object.values(LIFTS).filter((l) => l.load === 'plate_machine').every((l) => l.sides === 2));
ok('a lift that names a movement says what it is done with', Object.values(LIFTS).every((l) => !l.move || ['bar', 'db', 'smith', 'hex'].includes(l.impl)));
ok('spine lifts carry the caution', ['squat', 'deadlift', 'bb_row', 'bb_hack_squat'].every((id) => /spine/i.test(LIFTS[id].caution)));
ok('the abs hip thrust says it is not the glute one', /abs move/i.test(LIFTS.smith_hip_thrust.cue));

ok('four programs, two of them run by this engine',
  PROGRAMS.length === 4 && PROGRAMS.filter((p) => isRxId(p.id)).map((p) => p.id).join() === 'grind,shred');
ok('the other programs\' keys are told apart from the block\'s',
  ['ffe_w3', 'ffe_w3_chest', 'ffe_wx_chest_smith', 'grind_2_3', 'shred_6_6', 'lift_bench_press', 'lift_bench_press@8-10', 'lifto_bench_press']
    .every(isOtherProgramKey));
ok('no 8-week block key looks like another program\'s',
  ![...Object.keys(ALL_EXERCISES), ...Object.keys(LIBRARY), ...Object.keys(SESSIONS)].some(isOtherProgramKey));
ok('every Full, Fast, Extended key still counts as another program\'s',
  FFE_WORKOUTS.every((w) => w.pairs.every((p) => isOtherProgramKey(pairKey(w.n, p.muscle)))));
ok('session keys round-trip', JSON.stringify(rxWhere(rxSessionKey(SHRED, 4, 6))) === JSON.stringify({ program: 'shred', week: 4, n: 6 })
  && rxWhere('ffe_w2') === null && rxWhere('lowerA') === null);

// ============================================================== the maths
console.log('\n--- weights, estimates and the drop ---');

ok('Epley: 185 x 9 is about a 240 max', Math.abs(epley1rm(185, 9) - 240.5) < 0.01);
ok('Epley back down: 240.5 for 9 reps is 185', Math.abs(epleyWeight(240.5, 9) - 185) < 0.01);
ok('a worked-out weight on plates is rounded DOWN to what loads',
  snapLoad(LIFTS.bench_press, 209.3) === 205 && snapLoad(LIFTS.leg_press, 447) === 445 && snapLoad(LIFTS.smith_bench, 138) === 135);
ok('on dumbbells, a stack or a fixed bar it goes to the nearest step, a tie going down',
  snapLoad(LIFTS.db_bench, 93.4) === 95 && snapLoad(LIFTS.db_bench, 92.5) === 90 && snapLoad(LIFTS.db_bench, 59.1) === 60
  && snapLoad(LIFTS.lat_pulldown, 87) === 85 && snapLoad(LIFTS.bb_curl, 47.9) === 50 && snapLoad(LIFTS.db_bench, 140) === 100);
ok('a big barbell lift can go lighter than the bar, in fives', snapLoad(LIFTS.bb_shoulder_press, 38) === 40 && snapLoad(LIFTS.bb_shoulder_press, 37) === 35);
ok('bodyweight has nothing to round', snapLoad(LIFTS.dips, 20) === null);

const drop = (id, w) => dropFor(LIFTS[id], w)?.weight ?? null;
ok('drop: 205 strips the 25s to 155', drop('bench_press', 205) === 155);
ok('drop: 185 strips the 25s to 135', drop('bench_press', 185) === 135);
ok('drop: 315 strips a 45 a side to 225', drop('bench_press', 315) === 225);
ok('drop: 225 has no strip inside 20-30%, so the fewest plates: 165', drop('bench_press', 225) === 165);
ok('drop: 60 goes to the empty bar', drop('bench_press', 60) === 45);
ok('drop: leg press 450 strips a 45 a side to 360', drop('leg_press', 450) === 360);
ok('drop: 60 lb dumbbells go to the 45s', drop('db_shrug', 60) === 45);
ok('drop: a 120 pin goes to 90', drop('lat_pulldown', 120) === 90);
ok('drop: a fixed 80 lb bar goes to 60', drop('bb_curl', 80) === 60);
ok('drop: always lighter, and never far outside 20-30%',
  [45, 50, 60, 95, 115, 135, 155, 185, 205, 225, 245, 275, 315, 365, 405].every((w) => {
    const d = dropFor(LIFTS.bench_press, w);
    return d == null || (d.weight < w && d.pct >= 15 && d.pct <= 40);
  }));
ok('drop: the 10 lb dumbbells are too light to drop', drop('db_lateral_raise', 10) === null);
ok('drop: bodyweight has none', drop('dips', 25) === null);
ok('drop: nothing to drop from an empty bar or no weight', drop('bench_press', 45) === null && drop('bench_press', null) === null);
ok('drop: a fixed bar lighter than the Olympic one drops in fives', drop('bb_shoulder_press', 40) === 30);
ok('the drop is said in plates', shortLoad(LIFTS.bench_press, 155) === '155 lb (45 + 10 each side)', shortLoad(LIFTS.bench_press, 155));

const plan = (tech, id, w) => lastSetPlan(tech, LIFTS[id], w);
ok('last set: none in week 1', plan('none', 'bench_press', 205) === null);
ok('last set: a drop set names the weight', plan('drop', 'bench_press', 205).kind === 'drop'
  && /155 lb \(45 \+ 10 each side\)/.test(plan('drop', 'bench_press', 205).text), plan('drop', 'bench_press', 205).text);
ok('last set: a drop set with no weight yet says 20–30%', /20–30%/.test(plan('drop', 'bench_press', null).text));
ok('last set: bodyweight takes a rest-pause on a drop day', plan('drop', 'dips', null).kind === 'restpause'
  && /Bodyweight/.test(plan('drop', 'dips', null).because));
ok('last set: rest-pause is 15 seconds', /Rest 15 seconds/.test(plan('restpause', 'squat', 135).text));
ok('last set: Shred is pause, then the drop', plan('shred', 'bench_press', 185).kind === 'shred'
  && /Run in place 15–20 seconds/.test(plan('shred', 'bench_press', 185).text) && /135 lb/.test(plan('shred', 'bench_press', 185).text));
ok('last set: Shred, very light, is two pauses and no drop', plan('shred', 'db_lateral_raise', 10).kind === 'shred_pauses');
ok('last set: Shred, bodyweight, is two pauses', plan('shred', 'crunch', null).kind === 'shred_pauses');

ok('a load is said in gym-floor words', rxBreakdown(LIFTS.bench_press, 205).plain === '45 lb bar + 45 + 35 each side = 205 lb');
ok('one dumbbell held in both hands says so', rxBreakdown(LIFTS.db_overhead_triceps_ext, 60).plain === '60 lb dumbbell, held in both hands');
ok('a one-arm lift says so', rxBreakdown(LIFTS.db_concentration_curl, 25).plain === '25 lb dumbbell, one arm at a time');
ok('a curl bar is a total', rxBreakdown(LIFTS.bb_curl, 65).plain === '65 lb total, bar included');
ok('lighter than the bar is not called "just the bar"', /lighter than the 45 lb bar/.test(rxBreakdown(LIFTS.bb_shoulder_press, 35).plain));
ok('no weight yet speaks the program', rxBreakdown(LIFTS.squat, null, undefined, { repLow: 3, repHigh: 6 }).plain === 'Pick a weight that fails at 3–6 reps');

// ======================================================= Daily Grind, day 1
console.log('\n--- Daily Grind: a first workout ---');

const d1 = '2026-12-14';
let day = rxDay(snap, 'grind', d1);
ok('a fresh start is week 1, workout 1', day.week === 1 && day.n === 1 && day.label === 'Week 1 · Workout 1');
ok('8-10 reps, no technique in week 1', day.head.reps === '8–10' && day.head.tech === 'none');
ok('cards are numbered as supersets', day.slots.map((s) => s.tag).join() === '1A,1B,2A,2B,3A,3B,4A,4B,5A,5B,6A,6B');
ok('each card knows its partner', card(day, 'bench_press').partner.tag === '1B' && card(day, 'bb_row').partner.name === 'Bench press');
ok('no invented weight', day.slots.every((s) => s.weight == null));
ok('the card speaks the program, not a number', card(day, 'bench_press').breakdown.plain === 'Pick a weight that fails at 8–10 reps');
ok('no last-set technique in week 1', day.slots.every((s) => s.lastSet == null));
ok('the last superset is three sets', card(day, 'cable_toe_raise').sets === 3 && card(day, 'bench_press').sets === 4);
ok('the day says how it works', day.method.length === 4 && /superset/.test(day.method[1]) && /Week 1 has no drop sets/.test(day.method[3]));
ok('the warm-up and cooldown come along', day.warmup?.steps?.length === 5 && !!day.cooldown?.text);
ok('cautions and cues reach the card', /spine/i.test(card(day, 'squat').caution) && card(day, 'cable_toe_raise').cue.length > 20);

let r = log('grind', 1, 1, d1, 'bench_press', 185, 9);
ok('set 1 in range: keep the weight, straight to B', /inside 8–10/.test(r.reply) && /Keep 185 lb/.test(r.reply) && /Straight to 1B/.test(r.reply), r.reply);
r = log('grind', 1, 1, d1, 'bb_row', 135, 13);
ok('set 1 past the range: light, and a heavier weight is named', /light/.test(r.reply) && /= 145 lb/.test(r.reply), r.reply);
r = log('grind', 1, 1, d1, 'squat', 225, 5);
ok('set 1 under the range: heavy, and a lighter weight is named', /heavy/.test(r.reply) && /= 200 lb/.test(r.reply), r.reply);
r = log('grind', 1, 1, d1, 'bench_press', 185, 7);
ok('a later set falling short is not a weight call', !/heavy|light/.test(r.reply) && /Set 2 in/.test(r.reply), r.reply);
r = log('grind', 1, 1, d1, 'bb_row', 150, 9);
ok('the B exercise says to rest', /Rest 30–60 seconds/.test(r.reply), r.reply);
log('grind', 1, 1, d1, 'bench_press', 185, 6);
r = log('grind', 1, 1, d1, 'bench_press', 185, 6);
ok('the last set closes the lift and names what is next', /Bench press done: 4 sets/.test(r.reply) && /1B · Barbell bent-over row/.test(r.reply), r.reply);

r = log('grind', 1, 1, d1, 'bb_shoulder_press', 95, 9, { painShoulder: 6 });
ok('pain six stops the movement', r.stop === true && /Stop/.test(r.reply), r.reply);
r = log('grind', 1, 1, d1, 'bb_lying_triceps_ext', 60, 9, { painShoulder: 4 });
ok('pain four warns against failure work', /Do not push/.test(r.reply), r.reply);
r = log('grind', 1, 1, d1, 'weighted_crunch', 25, 14);
ok('a plain weight steps in fives', /30 lb/.test(r.reply), r.reply);
ok('logging the wrong card is refused', throws(() => rxLogSet(snap, { program: 'grind', week: 1, n: 1, date: d1, key: liftKey('deadlift'), weight: 1, reps: 1 }))?.status === 400);
ok('reps are required', throws(() => rxLogSet(snap, { program: 'grind', week: 1, n: 1, date: d1, key: liftKey('squat'), weight: 1 }))?.status === 400);
ok('an unknown program is refused', throws(() => rxDay(snap, 'nope', d1))?.status === 400);

day = rxDay(snap, 'grind', d1);
ok('logged sets show on the card', card(day, 'bench_press').logged.length === 4 && card(day, 'bench_press').setsRemaining === 0);
ok('the card follows the last weight logged', card(day, 'bb_row').weight === 150 && card(day, 'bb_row').basis === 'today');
ok('a card with sets on it cannot be swapped', card(day, 'bench_press').canSwap === false && card(day, 'seated_calf_raise').canSwap === true);

let end = finish('grind', 1, 1, d1);
const dec = Object.fromEntries(end.decisions.map((x) => [x.name, x]));
ok('bench held: 9 is inside 8-10', dec['Bench press'].rule === 'HOLD' && dec['Bench press'].to === 185, dec['Bench press'].reason);
ok('row goes up to the weight that landed in range on set 2', dec['Barbell bent-over row'].rule === 'GO UP'
  && dec['Barbell bent-over row'].to === 150 && /150 lb landed inside it/.test(dec['Barbell bent-over row'].reason), dec['Barbell bent-over row'].reason);
ok('squat goes down: nothing landed, so it is worked out from set 1', dec.Squat.rule === 'GO DOWN' && dec.Squat.to === 200, dec.Squat.call);
ok('shoulder pain is a red flag, not a weight call', dec['Barbell shoulder press'].rule === 'STOP' && end.redFlags.length === 1);
ok('pain four comes back lighter', dec['Barbell lying triceps extension'].rule === 'GO DOWN' && dec['Barbell lying triceps extension'].to === 55);
ok('what is remembered is per lift AND rep range',
  snap.states.some((s) => s.exercise_key === 'lift_bench_press@8-10' && s.working_weight === 185));
ok('the summary names the next workout and its reps', end.summary.some((s) => /Next: Week 1 · Workout 2, 18–20 reps/.test(s)), end.summary.join(' | '));
ok('finishing nothing is refused', throws(() => rxEndWorkout(snap, { program: 'grind', week: 1, n: 3, date: d1 }))?.status === 404);

// ==================================================== the reps change
console.log('\n--- when the reps change ---');

day = rxDay(snap, 'grind', '2026-12-15');
ok('the next day serves workout 2 at 18-20', day.n === 2 && day.head.reps === '18–20' && day.label === 'Week 1 · Workout 2');
ok('workout 1 shows as done this week', rxDay(snap, 'grind', '2026-12-15', { week: 1, n: 1 }).doneInWeek[0] === true);

// Week 2, workout 1: the same lifts at 3-6 reps, with a drop set.
const w2 = rxDay(snap, 'grind', '2026-12-21', { week: 2, n: 1 });
const bench2 = card(w2, 'bench_press');
ok('week 2 workout 1 is 3-6 reps with a drop set', w2.head.reps === '3–6' && w2.head.tech === 'drop');
ok('bench at 3-6 is ESTIMATED from 185 x 9', bench2.weight === 205 && bench2.basis === 'est', `${bench2.weight} ${bench2.basis}`);
ok('and the card says it is an estimate', bench2.basisNote === 'Estimated from last time, for 3–6 reps today. Set 1 is the real test.', bench2.basisNote);
ok('with the sets it came from in the Last time box', bench2.history[0].line === '185 lb × 9, 7, 6, 6' && bench2.history[0].when === 'Mon, Dec 14', bench2.history[0]?.line);
ok('the drop is worked out from that weight', bench2.lastSet.kind === 'drop' && bench2.lastSet.drop.weight === 155, bench2.lastSet.short);
ok('the previous outing sits beside it', bench2.previous?.date === d1 && bench2.previous.sets.length === 4);
ok('a lift never done has no number', card(w2, 'seated_calf_raise').weight == null && card(w2, 'seated_calf_raise').basis == null);
ok('the estimate uses the best set, not the last',
  card(w2, 'bb_row').weight === snapLoad(LIFTS.bb_row, epleyWeight(epley1rm(135, 13), 4.5)), `${card(w2, 'bb_row').weight}`);

// The same lift in the other program: 9 reps is inside Shred's 9-11.
const s11 = rxDay(snap, 'shred', '2026-12-21');
ok('Shred starts at week 1, day 1', s11.week === 1 && s11.n === 1 && s11.head.focus === 'Chest, triceps, abs');
ok('a lift logged in Daily Grind is history in Shred', card(s11, 'bench_press').weight === 185 && card(s11, 'bench_press').basis === 'last',
  card(s11, 'bench_press').basisNote);
ok('Shred cards are numbered 1 to 7 and are not supersets', s11.slots.map((s) => s.tag).join() === '1,2,3,4,5,6,7' && s11.slots.every((s) => s.group == null));
ok('Shred: every card has the long last set', s11.slots.every((s) => s.lastSet != null));
ok('Shred: bench drops to 135 after the pause', card(s11, 'bench_press').lastSet.drop.weight === 135);
ok('Shred: dips get two pauses', card(s11, 'dips').lastSet.kind === 'shred_pauses');
ok('Shred: the day says cardio after every set', /1 minute of cardio/.test(s11.method[1]));

// Own weight at these reps beats an estimate: the row went up to 150 for 8-10.
const again = rxDay(snap, 'grind', '2027-01-18', { week: 1, n: 1 });
ok('the same lift at the same reps opens at its own decided weight',
  card(again, 'bb_row').weight === 150 && card(again, 'bb_row').basis === 'own' && card(again, 'squat').weight === 200);

ok('weightFor: nothing known gives nothing', weightFor(fresh(), LIFTS.bench_press, 8, 10, undefined).weight === null);
ok('lastOuting finds the latest session with the lift', lastOuting(snap, 'lift_bench_press').best.reps === 9);
{
  // 185 x 9 two weeks ago, 205 x 5 yesterday: a 9-11 day goes by the 185 x 9.
  const s2 = fresh();
  s2.sessions.push(
    { id: 1, date: '2026-12-01', session_key: 'grind_1_1', status: 'done', sets: [{ exercise_key: 'lift_bench_press', set_index: 1, weight: 185, reps: 9 }] },
    { id: 2, date: '2026-12-13', session_key: 'grind_2_1', status: 'done', sets: [{ exercise_key: 'lift_bench_press', set_index: 1, weight: 205, reps: 5 }] },
  );
  const a = weightFor(s2, LIFTS.bench_press, 9, 11, undefined);
  ok('the estimate goes by the closest reps, not just the latest session', a.weight === 185 && a.basis === 'last' && a.note === 'Last time, Dec 1: 185 lb × 9.', a.note);
  const b = weightFor(s2, LIFTS.bench_press, 2, 5, undefined);
  ok('and a 2-5 day goes by the 205 x 5', b.weight === 205 && b.basis === 'last', b.note);
  const c = weightFor(s2, LIFTS.bench_press, 25, 30, undefined);
  ok('a 25-30 day is estimated from the higher-rep one', c.basis === 'est' && /Estimated from Dec 1: 185 lb × 9/.test(c.note) && c.weight === 125, `${c.weight} ${c.note}`);
}
ok('sets are summed up in one line', setsLine([{ weight: 185, reps: 9 }, { weight: 185, reps: 7 }]) === '185 lb × 9, 7'
  && setsLine([{ weight: 135, reps: 13 }, { weight: 150, reps: 9 }]) === '135×13, 150×9');

// ============================================================ the schedule
console.log('\n--- the schedule ---');

ok('any workout of any week can be opened', rxDay(snap, 'grind', '2026-12-15', { week: 4, n: 5 }).label === 'Week 4 · Workout 5');
ok('opening one does not change what is next', rxDay(snap, 'grind', '2026-12-15', { week: 4, n: 5 }).next.n === 2);
ok('a nonsense pick falls back to the schedule', rxDay(snap, 'grind', '2026-12-15', { week: 9, n: 9 }).n === 2);

// Finish workout 4 out of turn: the schedule carries on from there.
log('grind', 1, 4, '2026-12-15', 'deadlift', 225, 5);
ok('a workout in progress today is the one served', rxDay(snap, 'grind', '2026-12-15').n === 4);
finish('grind', 1, 4, '2026-12-15');
day = rxDay(snap, 'grind', '2026-12-16');
ok('after finishing workout 4, workout 5 is next', day.n === 5 && day.week === 1);
ok('finished today: the page is done, with the next one as a preview', rxDay(snap, 'grind', '2026-12-15').sessionDone === true);
ok('but opening one on purpose is never "done for today"', rxDay(snap, 'grind', '2026-12-15', { week: 1, n: 5 }).sessionDone === false);

log('grind', 1, 5, '2026-12-16', 'dips', null, 20);
end = finish('grind', 1, 5, '2026-12-16');
ok('the week\'s last workout says the week is done, and the two rest days', end.summary.some((s) => /Week 1 is done/.test(s) && /two days of active rest/.test(s)));
day = rxDay(snap, 'grind', '2026-12-19');
ok('then week 2 workout 1', day.week === 2 && day.n === 1 && day.label === 'Week 2 · Workout 1');
ok('and the top of week 2 says so', /Week 1 is done/.test(day.weekNote ?? ''), day.weekNote);
ok('week 2 starts with nothing ticked', day.doneInWeek.every((x) => x === false));
ok('bodyweight logs with no weight and holds', snap.sessions.at(-1).sets[0].weight === null);
ok('a lift done before but with no number shows it in the Last time box',
  card(rxDay(snap, 'shred', '2026-12-21'), 'dips').history[0]?.line === '20 reps' && card(rxDay(snap, 'shred', '2026-12-21'), 'dips').basisNote == null,
  card(rxDay(snap, 'shred', '2026-12-21'), 'dips').history[0]?.line);

// Run a whole program to its end and check it wraps.
snap = fresh();
let date = 1;
for (let w = 1; w <= 6; w++) {
  for (let n = 1; n <= 6; n++) {
    const dISO = `2027-02-${String(date++).padStart(2, '0')}`;
    const first = SHRED.slots(lists.shred, w, n)[0].lift;
    log('shred', w, n, dISO, first, 100, SHRED.slots(lists.shred, w, n)[0].repLow);
    end = finish('shred', w, n, dISO);
  }
}
ok('36 Shred workouts finish in order', rxProgress(snap, 'shred', '2027-03-08').doneCount === 36);
ok('the last one says all six weeks are done', end.summary.some((s) => /All six weeks are done/.test(s)));
ok('and the schedule wraps to week 1, day 1', rxDay(snap, 'shred', '2027-03-08').label === 'Week 1 · Day 1');
ok('week 3 into 4 announces phase 2', /phase 2/.test(SHRED.weekDone(3)));
ok('bench came round again at the same reps in week 4: its own weight',
  card(rxDay(snap, 'shred', '2027-03-08', { week: 1, n: 1 }), 'bench_press').basis === 'own');

// ============================================================ change exercise
console.log('\n--- can\'t do this ---');

snap = fresh();
// History: a finished bench press at 8-10.
log('grind', 1, 1, '2026-12-14', 'bench_press', 225, 9);
finish('grind', 1, 1, '2026-12-14');

const sd1 = '2026-12-28';
const at = { program: 'grind', week: 1, n: 1, date: sd1 };
let list = rxSwapList(snap, { ...at, slot: liftKey('bench_press') });
const opt = (id) => list.options.find((o) => o.key === liftKey(id));
ok('the list is for the planned lift', list.planned === 'Bench press' && list.options.length >= 4);
ok('dumbbells first, with the Arvo rule: 225 is the 90s',
  list.options[0].key === liftKey('db_bench') && list.options[0].basis === 'calc' && /90 lb dumbbell in each hand/.test(list.options[0].short), list.options[0].short);
ok('the Smith machine takes the same plates', opt('smith_bench').basis === 'plates' && /180 lb of plates/.test(opt('smith_bench').short), opt('smith_bench').short);
// 1.19: the gym's chest machine has the bench behind it (core/match.mjs): 85% of 225 is 190 of plates.
ok('the chest machine is worked out from the bench', opt('machine_chest_press').basis === 'match'
  && /^From your bench press: 45 \+ 45 \+ 5 each side = 190 lb of plates/.test(opt('machine_chest_press').short), opt('machine_chest_press').short);
ok('bodyweight needs no weight', opt('pushup').basis === 'none');
ok('rows say what equipment they need', opt('db_bench').kit === 'Dumbbells' && opt('smith_bench').kit === 'Smith machine');
ok('the closest are grouped first', list.options.every((o) => o.group === 'Closest'));
ok('the planned lift is not on its own list', !opt('bench_press'));

let rep = swap({ ...at, slot: liftKey('bench_press'), action: 'swap', optionKey: liftKey('db_bench') });
ok('the swap is taken', rep.ok && rep.name === 'Dumbbell bench press');
day = rxDay(snap, 'grind', sd1, { week: 1, n: 1 });
let top = day.slots[0];
ok('the card is now the replacement, in the same slot', top.name === 'Dumbbell bench press' && top.tag === '1A' && top.key === liftKey('db_bench'));
ok('it says what it stands in for', top.swap.instead === 'Bench press' && top.swap.other === false);
ok('it opens at the worked-out weight and says why', top.weight === 90 && /93 lb in each hand/.test(top.swap.note), top.swap.note);
ok('it keeps the slot\'s sets and reps', top.sets === 4 && top.repTarget === '8–10');
ok('the row beside it still pairs with it', day.slots[1].partner.name === 'Dumbbell bench press');

r = rxLogSet(snap, { ...at, key: liftKey('db_bench'), weight: 90, reps: 9 });
persist(r.writes);
ok('sets are saved under what was done', snap.sessions.at(-1).sets[0].exercise_key === 'lift_db_bench');
ok('logging the planned lift is refused while it is swapped out',
  throws(() => rxLogSet(snap, { ...at, key: liftKey('bench_press'), weight: 225, reps: 9 }))?.status === 400);
ok('it cannot be put back once a set is on it', throws(() => rxSwapAction(snap, { ...at, slot: liftKey('bench_press'), action: 'undo' }))?.status === 409);
end = finish('grind', 1, 1, sd1);
ok('the summary says it was a replacement', end.decisions[0].swapped === 'Bench press' && end.decisions[0].name === 'Dumbbell bench press');
ok('the planned lift\'s own weight is untouched',
  snap.states.find((s) => s.exercise_key === 'lift_bench_press@8-10').working_weight === 225
  && snap.states.some((s) => s.exercise_key === 'lift_db_bench@8-10' && s.working_weight === 90));
// The weight was not changed, and a later, tired set landed in range: no proof.
{
  const keep = snap;
  snap = fresh();
  log('grind', 1, 1, '2026-12-14', 'squat', 185, 14);
  log('grind', 1, 1, '2026-12-14', 'squat', 185, 9);
  const e = finish('grind', 1, 1, '2026-12-14');
  ok('a tired set landing at the SAME weight does not make it right', e.decisions[0].rule === 'GO UP' && e.decisions[0].to === 205, e.decisions[0].reason);
  snap = fresh();
  log('grind', 1, 1, '2026-12-14', 'squat', 225, 5);
  log('grind', 1, 1, '2026-12-14', 'squat', 195, 8);
  const e2 = finish('grind', 1, 1, '2026-12-14');
  ok('too heavy, then a lighter weight that landed: that weight', e2.decisions[0].rule === 'GO DOWN' && e2.decisions[0].to === 195, e2.decisions[0].reason);
  snap = fresh();
  log('grind', 1, 1, '2026-12-14', 'squat', 185, 9);
  log('grind', 1, 1, '2026-12-14', 'squat', 165, 8);
  const e3 = finish('grind', 1, 1, '2026-12-14');
  ok('in range, then lighter because tired: set 1\'s weight stands', e3.decisions[0].rule === 'HOLD' && e3.decisions[0].to === 185, e3.decisions[0].reason);
  snap = fresh();
  log('grind', 1, 1, '2026-12-14', 'db_curl', 100, 14);
  const e4 = finish('grind', 1, 1, '2026-12-14');
  ok('the heaviest pair on the rack cannot go up', e4.decisions[0].rule === 'HOLD' && /heaviest there is/.test(e4.decisions[0].reason), e4.decisions[0].reason);
  snap = keep;
}
ok('a swap is for one day: tomorrow the plan is back', rxDay(snap, 'grind', '2026-12-29', { week: 1, n: 1 }).slots[0].name === 'Bench press');
list = rxSwapList(snap, { ...at, date: '2026-12-29', slot: liftKey('bench_press') });
ok('next time the replacement offers its own weight', opt('db_bench').basis === 'own' && /Your last weight: 90 lb/.test(opt('db_bench').short), opt('db_bench').short);

// Undo, something else, later.
const sd2 = '2026-12-30';
const at2 = { program: 'grind', week: 1, n: 1, date: sd2 };
swap({ ...at2, slot: liftKey('squat'), action: 'swap', optionKey: liftKey('leg_press') });
ok('swapped to the leg press', card(rxDay(snap, 'grind', sd2, { week: 1, n: 1 }), 'leg_press')?.swap.instead === 'Squat');
swap({ ...at2, slot: liftKey('squat'), action: 'undo' });
ok('put back while nothing is logged', !!card(rxDay(snap, 'grind', sd2, { week: 1, n: 1 }), 'squat'));
ok('an off-list replacement is refused',
  throws(() => rxSwapAction(snap, { ...at2, slot: liftKey('squat'), action: 'swap', optionKey: liftKey('db_curl') }))?.status === 400);
ok('"something else" needs a name', throws(() => rxSwapAction(snap, { ...at2, slot: liftKey('squat'), action: 'other', name: '  ' }))?.status === 400);

swap({ ...at2, slot: liftKey('squat'), action: 'other', name: 'Belt squat' });
day = rxDay(snap, 'grind', sd2, { week: 1, n: 1 });
const other = day.slots.find((s) => s.key === liftOtherKey('squat'));
ok('"something else" takes the slot under the typed name', other?.name === 'Belt squat' && other.swap.other === true && other.tag === '2A');
ok('it asks only for what was used, with no technique', other.breakdown.plain === 'Put in the weight you used' && other.lastSet == null);
r = rxLogSet(snap, { ...at2, key: other.key, weight: 200, reps: 10 });
persist(r.writes);
ok('its set carries the typed name', snap.sessions.at(-1).sets.at(-1).notes === 'Belt squat');
end = finish('grind', 1, 1, sd2);
ok('and nothing is remembered from it', !snap.states.some((s) => s.exercise_key.startsWith('lifto_')) && end.decisions[0].rule === 'HOLD');

// "Do it later" moves the whole superset.
const sd3 = '2027-01-04';
const at3 = { program: 'grind', week: 1, n: 1, date: sd3 };
swap({ ...at3, slot: liftKey('bench_press'), action: 'later' });
day = rxDay(snap, 'grind', sd3, { week: 1, n: 1 });
ok('later: the superset goes to the end, both exercises',
  day.slots.at(-2).name === 'Bench press' && day.slots.at(-1).name === 'Barbell bent-over row' && day.slots.at(-1).later === true);
ok('later: the cards are renumbered as they now stand',
  day.slots[0].tag === '1A' && day.slots[0].name === 'Squat' && day.slots.at(-2).tag === '6A' && day.slots.at(-1).tag === '6B');
swap({ ...at3, slot: liftKey('bb_row'), action: 'undo_later' });
day = rxDay(snap, 'grind', sd3, { week: 1, n: 1 });
ok('later: either card puts the pair back in order', day.slots[0].name === 'Bench press' && day.slots.every((s) => !s.later));

// A lift already in today's workout is not offered, and is refused.
const sAt = { program: 'shred', week: 1, n: 1, date: sd3 };
list = rxSwapList(snap, { ...sAt, slot: liftKey('close_grip_bench') });
ok('a lift already on today\'s list is not offered twice', !opt('dips') && !!opt('dip_machine'));
ok('"also works" options are grouped after the closest', list.options.at(-1).group === 'Also works' && list.options[0].group === 'Closest');
ok('and picking one anyway is refused',
  throws(() => rxSwapAction(snap, { ...sAt, slot: liftKey('close_grip_bench'), action: 'swap', optionKey: liftKey('dips') }))?.status === 400);
swap({ ...sAt, slot: liftKey('incline_db_press'), action: 'later' });
day = rxDay(snap, 'shred', sd3, { week: 1, n: 1 });
ok('later in Shred moves the one card', day.slots.at(-1).name === 'Incline dumbbell press' && day.slots.filter((s) => s.later).length === 1
  && day.slots.map((s) => s.tag).join() === '1,2,3,4,5,6,7');

// Carrying a weight the other way, and flags.
snap = fresh();
log('grind', 1, 4, '2027-01-05', 'db_alt_shoulder_press', 50, 5);   // 3-6 reps that day
list = rxSwapList(snap, { program: 'shred', week: 4, n: 2, date: '2027-01-06', slot: liftKey('db_shoulder_press') });
ok('the barbell press is already in that Shred workout, so it is not offered', opt('bb_shoulder_press') == null);
ok('there, the same dumbbells at other reps are an estimate', opt('db_alt_shoulder_press').basis === 'est'
  && /Estimated: 45 lb/.test(opt('db_alt_shoulder_press').short), opt('db_alt_shoulder_press').short);
list = rxSwapList(snap, { program: 'grind', week: 1, n: 4, date: '2027-01-06', slot: liftKey('db_alt_shoulder_press') });
ok('the same move on the same equipment: the same weight', opt('db_shoulder_press').basis === 'same'
  && /Same weight: 50 lb dumbbell in each hand/.test(opt('db_shoulder_press').short), opt('db_shoulder_press').short);
ok('dumbbells to a bar: 2 x 50 / 0.83 = 120', opt('bb_shoulder_press').basis === 'calc' && /= 120 lb/.test(opt('bb_shoulder_press').short), opt('bb_shoulder_press').short);
ok('to the Smith machine: the plates that bar would carry', opt('smith_shoulder_press').basis === 'calc'
  && /75 lb of plates/.test(opt('smith_shoulder_press').short), opt('smith_shoulder_press').short);
list = rxSwapList(snap, { program: 'grind', week: 1, n: 4, date: '2027-01-06', slot: liftKey('deadlift') });
ok('a spine lift is flagged on the list', opt('hex_bar_deadlift').flag === 'loads the spine' && opt('lying_leg_curl').flag == null);
ok('the hex bar is offered for the deadlift', opt('hex_bar_deadlift').kit.includes('Hex bar'));

// ============================================================ plan, progress
console.log('\n--- the Plan and Progress pages ---');

const gp = rxPlan(fresh(), 'grind'), sp = rxPlan(fresh(), 'shred');
ok('Plan: five weeks of five, six weeks of six', gp.weeks.length === 5 && gp.weeks[0].days.length === 5 && sp.weeks.length === 6 && sp.weeks[5].days.length === 6);
ok('Plan: Daily Grind tags are 1A 1B', gp.weeks[0].days[0].items.slice(0, 2).map((i) => i.tag).join() === '1A,1B');
ok('Plan: each cell knows its reps and technique', gp.weeks[1].days[0].reps === '3–6' && gp.weeks[1].days[0].tech === 'drop');
ok('Plan: Shred shows the phase', sp.weeks[0].phase === 1 && sp.weeks[3].phase === 2);
ok('Plan: says how it runs, what it leaves out, and where it came from',
  [gp, sp].every((p) => p.how.length >= 8 && p.gaps.length >= 3 && /jimstoppani\.com/.test(p.source) && /coaching notes/.test(p.liftNotes)));
ok('Plan: Daily Grind keeps Jim\'s reasons', gp.why.length === 4);

const pr = rxProgress(snap, 'shred', '2027-01-06');
ok('Progress: nothing finished yet is said plainly', pr.everDone === 0 && pr.total === 36 && pr.nextLabel === 'Week 1 · Day 1');
ok('Progress: one section per day of the week, named by body part', pr.sections.length === 6 && pr.sections[1].title === 'Day 2 · Shoulders, legs, calves');

console.log(`\nthe workouts: ${pass}/${pass + fail} pass`);
if (fail) process.exit(1);
