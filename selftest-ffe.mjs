// The Full, Fast, Extended engine against the PDF's own rules: 12-15 window on
// exercise A, same weight on B, two extended sets, 1-5 cycle, pain rails.

import { FFE_WORKOUTS, FFE_RULES, pairKey, pairByKey, nextWorkoutN } from './core/ffe.mjs';
import { ffeDay, ffeLogSet, ffeEndWorkout, ffeCompletedCount, ffeSessionKey } from './core/ffe-engine.mjs';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`PASS  ${name}${detail ? '  — ' + detail : ''}`); }
  else { fail++; console.log(`FAIL  ${name}${detail ? '  — ' + detail : ''}`); }
};

// Minimal in-memory snapshot + persist, the way local-api does it.
const snap = { block: null, sessions: [], states: [], cardio: [], checkins: [], tests: [], custom: [], settings: {}, seq: 1 };
function persist(writes) {
  if (writes.session) {
    let s = snap.sessions.find((x) => x.date === writes.session.date && x.session_key === writes.session.session_key);
    if (!s) {
      s = { id: snap.seq++, ...writes.session, status: 'in_progress', sets: [] };
      snap.sessions.push(s);
    }
    if (writes.set) s.sets.push({ id: snap.seq++, ...writes.set });
  }
  const states = writes.states ?? (writes.state ? [writes.state] : []);
  for (const st of states) {
    const ex = snap.states.find((x) => x.exercise_key === st.exercise_key);
    if (ex) Object.assign(ex, st);
    else snap.states.push({ ...st });
  }
}
function endPersist(date, n, out) {
  const s = snap.sessions.find((x) => x.date === date && x.session_key === ffeSessionKey(n));
  s.status = out.writes.sessionStatus;
  persist({ states: out.writes.states });
}

// ------------------------------------------------------------ program shape
ok('five workouts', FFE_WORKOUTS.length === 5);
ok('ten pairs each', FFE_WORKOUTS.every((w) => w.pairs.length === 10));
ok('every workout follows the article order',
  FFE_WORKOUTS.every((w) => w.pairs.map((p) => p.muscle).join()=== FFE_RULES.order.join()));
ok('pair keys round-trip', pairByKey(pairKey(3, 'Triceps')).a.name === 'Rope triceps pressdown');
ok('cycle: after zero workouts, workout 1', nextWorkoutN(0) === 1);
ok('cycle: after four, workout 5', nextWorkoutN(4) === 5);
ok('cycle: after five, back to 1', nextWorkoutN(5) === 1);
ok('spine lifts carry the caution', FFE_WORKOUTS[0].pairs[2].caution != null);

// --------------------------------------------------------------- a fresh day
const d1 = '2026-12-14';
let day = ffeDay(snap, d1);
ok('fresh start serves workout 1', day.workout === 1, day.cycle);
ok('ten pairs on the card', day.pairs.length === 10);
ok('no invented weight', day.pairs[0].weight == null);
ok('unset speaks the program, not RPE',
  day.pairs[0].breakdown.plain === 'Pick a weight that fails at 12–15 reps', day.pairs[0].breakdown.plain);
ok('two extended sets per pair', day.pairs[0].setsTarget === 2);

// ---------------------------------------------------------- logging a chest set
const chest = pairKey(1, 'Chest');
let r = ffeLogSet(snap, { date: d1, workout: 1, pairKey: chest, weight: 50, aReps: 14, bReps: 7 });
persist(r.writes);
ok('set one lands with a rest call', r.reply.reply.includes('Rest 60 seconds max') && r.reply.reply.includes('2nd'), r.reply.reply);

day = ffeDay(snap, d1);
ok('the set shows on the card', day.pairs[0].logged.length === 1);
ok('B reps are kept', day.pairs[0].logged[0].bReps === 7);
ok('weight sticks for set two', day.pairs[0].weight === 50);

r = ffeLogSet(snap, { date: d1, workout: 1, pairKey: chest, weight: 50, aReps: 12, bReps: 5 });
persist(r.writes);
ok('set two says the muscle is done and names the next',
  r.reply.reply.includes('Chest done') && r.reply.reply.includes('Back'), r.reply.reply);

// ------------------------------------------------- the 12-15 window, live
const back = pairKey(1, 'Back');
r = ffeLogSet(snap, { date: d1, workout: 1, pairKey: back, weight: 100, aReps: 18, bReps: 9 });
persist(r.writes);
ok('18 reps -> too light, next weight named',
  r.reply.reply.includes('too light') && r.reply.reply.includes('105'), r.reply.reply);

const legs = pairKey(1, 'Legs');
r = ffeLogSet(snap, { date: d1, workout: 1, pairKey: legs, weight: 185, aReps: 8, bReps: 4 });
persist(r.writes);
ok('8 reps -> too heavy, drop named', r.reply.reply.includes('heavy'), r.reply.reply);

// ----------------------------------------------------------------- pain rails
const shoulders = pairKey(1, 'Shoulders');
r = ffeLogSet(snap, { date: d1, workout: 1, pairKey: shoulders, weight: 30, aReps: 13, bReps: 6, painShoulder: 6 });
persist(r.writes);
ok('pain six stops the movement', r.reply.stop === true && r.reply.reply.includes('stop'), r.reply.reply);

const traps = pairKey(1, 'Traps');
r = ffeLogSet(snap, { date: d1, workout: 1, pairKey: traps, weight: 135, aReps: 13, bReps: 8, painBack: 4 });
persist(r.writes);
ok('pain four warns against failure work', r.reply.reply.includes('Do not push'), r.reply.reply);

// ------------------------------------------------------------- end of workout
const end = ffeEndWorkout(snap, { date: d1, workout: 1 });
endPersist(d1, 1, end);
const dec = Object.fromEntries(end.reply.decisions.map((x) => [x.muscle, x]));
ok('chest held: 14 is inside the window', dec.Chest.rule === 'HOLD', dec.Chest.reason);
ok('back goes up: 18 on the first set', dec.Back.rule === 'GO UP' && dec.Back.to === 105, `${dec.Back.from} -> ${dec.Back.to}`);
ok('legs go down: 8 on the first set', dec.Legs.rule === 'GO DOWN' && dec.Legs.to === 165, `${dec.Legs.from} -> ${dec.Legs.to}`);
ok('shoulder pain is a red flag, not a weight call', dec.Shoulders.rule === 'STOP' && end.reply.redFlags.length === 1);
ok('trap pain goes down, not up', dec.Traps.rule === 'GO DOWN');
ok('decisions carry a loadable call', dec.Back.call.includes('105'), dec.Back.call);

// --------------------------------------------------------------- the cycle
ok('one workout completed', ffeCompletedCount(snap) === 1);
day = ffeDay(snap, '2026-12-15');
ok('next day serves workout 2', day.workout === 2, day.cycle);

// Blast through 2-5 so workout 1 comes around again.
for (let n = 2; n <= 5; n++) {
  const date = `2026-12-${15 + n - 1}`;
  const k = pairKey(n, 'Chest');
  const rr = ffeLogSet(snap, { date, workout: n, pairKey: k, weight: 40, aReps: 13, bReps: 6 });
  persist(rr.writes);
  const e = ffeEndWorkout(snap, { date, workout: n });
  endPersist(date, n, e);
}
ok('five workouts completed', ffeCompletedCount(snap) === 5);
day = ffeDay(snap, '2026-12-20');
ok('cycle wraps to workout 1', day.workout === 1);
ok('and remembers the back went up to 105', day.pairs[1].weight === 105, `back weight ${day.pairs[1].weight}`);
ok('chest still at its held weight', day.pairs[0].weight === 50);

// ------------------------------------------------- equipment reaches the calls
snap.settings = { equipment: { machineStep: 10, dumbbells: { min: 5, max: 50, step: 5 } } };
day = ffeDay(snap, '2026-12-20');
const backPair = day.pairs[1];
ok('a ten-pound stack makes the step ten', backPair.step === 10, `step ${backPair.step}`);
const rUp = ffeLogSet(snap, { date: '2026-12-20', workout: 1, pairKey: back, weight: 100, aReps: 18, bReps: 9 });
ok('too-light now jumps a whole pin', rUp.reply.reply.includes('110'), rUp.reply.reply);

// ---------------------------------------- why the drop, warm-up, any workout
ok('every one of the 50 pairs explains its drop',
  FFE_WORKOUTS.every((w) => w.pairs.every((p) => typeof p.why === 'string' && p.why.length > 30)));
let dw = ffeDay(snap, '2026-12-20');
ok('the card carries the why', dw.pairs[0].why?.includes('grip'), dw.pairs[0].why?.slice(0, 50));
ok('the day carries the warm-up from the original plan', dw.warmup?.steps?.length === 5, dw.warmup?.title);
ok('and the cooldown', !!dw.cooldown?.text);

const pick3 = ffeDay(snap, '2026-12-20', 3);
ok('any workout can be opened', pick3.workout === 3, pick3.cycle);
ok('opening one out of turn does not change what is next', pick3.next === dw.next, `next ${pick3.next}`);
const bogus = ffeDay(snap, '2026-12-20', 9);
ok('a nonsense pick falls back to the cycle', bogus.workout === dw.workout);

// Finish workout 3 out of turn: the cycle continues from 3, not from the count.
const k3 = pairKey(3, 'Chest');
persist(ffeLogSet(snap, { date: '2026-12-20', workout: 3, pairKey: k3, weight: 40, aReps: 13, bReps: 6 }).writes);
endPersist('2026-12-20', 3, ffeEndWorkout(snap, { date: '2026-12-20', workout: 3 }));
const after3 = ffeDay(snap, '2026-12-21');
ok('after finishing workout 3, workout 4 is next', after3.workout === 4 && after3.next === 4, after3.cycle);

console.log(`\nffe: ${pass}/${pass + fail} pass`);
if (fail) process.exit(1);
