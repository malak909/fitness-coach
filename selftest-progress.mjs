// The Progress tab's look-back (core/progress.mjs): every day trained, each
// lift over time, and cardio. Read from the same log the cards write.

import { trainingHistory, liftTrends, cardioHistory, progressAll } from './core/progress.mjs';
import { pairKey } from './core/ffe.mjs';
import { liftKey } from './core/lifts.mjs';
import { cardioRow } from './core/cardio.mjs';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name}${detail !== '' ? '  — ' + JSON.stringify(detail) : ''}`); }
};

const snap = { block: null, sessions: [], states: [], cardio: [], checkins: [], tests: [], custom: [], settings: {} };
let id = 1;
const session = (date, key, status, lifts) => {
  const sets = [];
  for (const [exercise_key, rows] of lifts) rows.forEach(([weight, reps, reps_b, extra], i) => sets.push({ id: id++, exercise_key, set_index: i + 1, weight, reps, reps_b: reps_b ?? null, kind: 'working', ...(extra ?? {}) }));
  snap.sessions.push({ id: id++, date, session_key: key, status, sets });
};
const chest1 = pairKey(1, 'Chest'), legs1 = pairKey(1, 'Legs'), abs1 = pairKey(1, 'Abs');
const TODAY = '2026-12-28';

// Three passes at workout 1, a Daily Grind day, and some cardio.
session('2026-11-30', 'ffe_w1', 'done', [[chest1, [[45, 13, 6], [45, 12, 5]]], [legs1, [[115, 14, 6], [115, 12, 6]]], [abs1, [[null, 15, 12], [null, 13, 10]]]]);
session('2026-12-07', 'ffe_w1', 'done', [[chest1, [[50, 16, 8], [50, 14, 6]]], [legs1, [[125, 13, 6], [125, 12, 5]]], [abs1, [[null, 15, 12], [null, 14, 10]]]]);
session('2026-12-21', 'ffe_w1', 'in_progress', [[chest1, [[55, 14, 7], [55, 12, 5]]], [legs1, [[125, 12, 5, { pain_back: 5 }]]]]);
session('2026-12-22', 'grind_1_1', 'done', [[liftKey('bench_press'), [[185, 9], [185, 8]]], [liftKey('bb_row'), [[135, 10], [135, 10]]]]);
snap.sessions.push({ id: id++, date: '2026-12-23', session_key: 'ffe_w2', status: 'in_progress', sets: [] }); // opened, nothing logged
let cid = 1;
const cardio = (body) => snap.cardio.push({ id: cid++, week: 0, ...cardioRow(body, TODAY) });
cardio({ type: 'run', minutes: 25, date: '2026-12-18', feel: 'easy' });
cardio({ type: 'run', minutes: 28, date: '2026-12-23' });
cardio({ type: 'bike', minutes: 15, date: '2026-12-22', after: 'Week 1 · Workout 1' });
cardio({ type: 'run', minutes: 32, feel: 'steady' });
snap.cardio[1].next_morning_pain = 2;

// ---------------------------------------------------------------- History
{
  const h = trainingHistory(snap);
  ok('every workout and cardio session, and nothing empty', h.length === 8, h.map((x) => x.title));
  ok('newest first', h[0].date === TODAY && h[h.length - 1].date === '2026-11-30');
  ok('a workout and the cardio after it on one day: the workout first', h.findIndex((x) => x.date === '2026-12-22' && x.kind === 'workout') < h.findIndex((x) => x.date === '2026-12-22' && x.kind === 'cardio'));
  const w = h.find((x) => x.date === '2026-12-07');
  ok('a workout says which one, in which program', w.title === 'Workout 1' && w.program === 'Full, Fast, Extended' && w.when === 'Mon, Dec 7');
  ok('and how much was done', w.sub === '6 sets' && w.finished === true);
  ok('each exercise by name, in the workout\'s order, with its sets', w.lifts.length === 3 && /^Chest: Reverse-grip dumbbell bench press/.test(w.lifts[0].name) && w.lifts[0].line === '50 lb × 16 + 8, 14 + 6', w.lifts[0]);
  ok('bodyweight sets have no weight', w.lifts[2].line === '15 + 12, 14 + 10 reps', w.lifts[2].line);
  const open = h.find((x) => x.date === '2026-12-21');
  ok('an unfinished one says so, and carries its pain', open.sub === '3 sets · not finished' && open.finished === false && open.lifts[1].pain === 5 && open.lifts[1].area === 'lower back');
  const g = h.find((x) => x.kind === 'workout' && x.date === '2026-12-22');
  ok('a Daily Grind day reads the same way', g.program === 'Daily Grind' && /Week 1/.test(g.title) && g.lifts[0].name === 'Bench press' && g.lifts[0].line === '185 lb × 9, 8', g);
  const run = h.find((x) => x.date === '2026-12-23');
  ok('a run: minutes, and the morning after', run.kind === 'cardio' && run.title === 'Run · 28 minutes' && run.morningAfter === 2);
  ok('cardio after a workout says after what', h.find((x) => x.kind === 'cardio' && x.date === '2026-12-22').sub === 'after Week 1 · Workout 1');
  ok('the list can be cut short', trainingHistory(snap, { limit: 3 }).length === 3);
}

// ---------------------------------------------------------------- Lifts
{
  const l = liftTrends(snap);
  ok('one line per lift trained', l.length === 5, l.map((x) => x.name));
  ok('most recently trained first', l[0].last === '2026-12-22' && l[l.length - 1].last === '2026-12-07');
  const chest = l.find((x) => x.key === chest1);
  ok('the weight of the best set each time, oldest first', chest.outings.map((o) => o.weight).join() === '45,50,55' && chest.outings[0].when === 'Mon, Nov 30');
  ok('up, with from and to and how long', chest.dir === 'up' && chest.sub === '45 → 55 lb in 3 weeks', chest.sub);
  const legs = l.find((x) => x.key === legs1);
  ok('a lift that went up then held is still up from where it started', legs.dir === 'up' && legs.sub === '115 → 125 lb in 3 weeks', legs.sub);
  const abs = l.find((x) => x.key === abs1);
  ok('bodyweight is tracked by reps', abs.outings[0].weight === null && abs.dir === 'same' && abs.sub === '15 reps, the same across 2 times', abs.sub);
  const bench = l.find((x) => x.key === liftKey('bench_press'));
  ok('done once: says so, no arrow', bench.dir === 'new' && bench.sub === 'Once so far: 185 lb × 9, 8', bench.sub);
  ok('each time keeps its full line', chest.outings[2].line === '55 lb × 14 + 7, 12 + 5');
  snap.sessions.push({ id: id++, date: '2026-12-27', session_key: 'ffe_w1', status: 'done', sets: [{ id: id++, exercise_key: chest1, set_index: 1, weight: 50, reps: 12, reps_b: 5, kind: 'working' }] });
  ok('the arrow compares the first time with the latest', liftTrends(snap).find((x) => x.key === chest1).outings.at(-1).weight === 50 && liftTrends(snap).find((x) => x.key === chest1).dir === 'up');
  snap.sessions.pop();
  ok('warm-up sets are not history', (() => {
    const s2 = structuredClone(snap);
    s2.sessions[0].sets.push({ id: 999, exercise_key: chest1, set_index: 0, weight: 300, reps: 3, kind: 'warmup' });
    return liftTrends(s2).find((x) => x.key === chest1).outings[0].weight === 45;
  })());
}

// ---------------------------------------------------------------- Cardio
{
  const c = cardioHistory(snap);
  ok('runs, oldest first, for the chart', c.runs.map((r) => r.minutes).join() === '25,28,32' && c.longest === 32);
  ok('other cardio, newest first', c.others.length === 1 && c.others[0].head === 'Bike · 15 minutes' && c.others[0].sub === 'after Week 1 · Workout 1');
  ok('totals', c.total === 4 && c.minutes === 100);
  ok('an empty log is empty, not an error', progressAll({ sessions: [], cardio: [] }).history.length === 0 && progressAll({}).lifts.length === 0 && progressAll({}).cardio.total === 0);
}

// ---------------------------------------------------------------- through the phone's API
{
  const mem = new Map();
  globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  const { api } = await import('./dist/api.js');
  const empty = await api('/api/progress/all');
  ok('API: nothing logged yet', empty.history.length === 0 && empty.lifts.length === 0 && empty.cardio.total === 0);
  const day = await api('/api/ffe/day');
  const p = day.pairs[0];
  await api('/api/ffe/set', { workout: day.workout, pairKey: p.key, weight: 55, aReps: 13, bReps: 6 }, 'POST');
  await api('/api/cardio/free', { type: 'run', minutes: 32 }, 'POST');
  const all = await api('/api/progress/all');
  ok('API: the set and the run are in History', all.history.length === 2 && all.history[0].kind === 'workout' && all.history[0].lifts[0].line === '55 lb × 13 + 6' && all.history[1].title === 'Run · 32 minutes', all.history);
  ok('API: the lift has its first outing, the run is on the chart', all.lifts.length === 1 && all.lifts[0].dir === 'new' && all.cardio.runs.length === 1);
}

console.log(`\nprogress: ${pass}/${pass + fail} pass`);
process.exit(fail ? 1 : 0);
