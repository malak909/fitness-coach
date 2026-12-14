// "Last time" on a card: what was logged on a lift before today, as each
// program's day hands it to the screen. Also the wording of the "change
// exercise" list when a bar and dumbbells could convert but nothing is logged.
//
// The 8-week block's side of this is checked through the phone build, in
// selftest-logging.mjs.

import { liftHistory, historyLine, whenLine, agoLine } from './core/history.mjs';
import { pairKey } from './core/ffe.mjs';
import { ffeDay, ffeLogSet, ffeSwapList } from './core/ffe-engine.mjs';
import { rxDay, rxLogSet, rxSwapList } from './core/rx-engine.mjs';
import { liftKey } from './core/lifts.mjs';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`PASS  ${name}${detail ? '  — ' + detail : ''}`); }
  else { fail++; console.log(`FAIL  ${name}${detail ? '  — ' + detail : ''}`); }
};

const bare = () => ({ block: null, sessions: [], states: [], cardio: [], checkins: [], tests: [], custom: [], settings: {}, seq: 1 });
function persist(snap, writes) {
  let s = snap.sessions.find((x) => x.date === writes.session.date && x.session_key === writes.session.session_key);
  if (!s) {
    s = { id: snap.seq++, ...writes.session, status: 'in_progress', sets: [] };
    snap.sessions.push(s);
  }
  if (writes.set) s.sets.push({ id: snap.seq++, ...writes.set });
}

// ================================================================ the lines
console.log('--- how a past workout is written ---');

ok('one weight is said once', historyLine([{ weight: 185, reps: 9 }, { weight: 185, reps: 8 }, { weight: 185, reps: 7 }]) === '185 lb × 9, 8, 7');
ok('a weight that changed part-way is shown where it changed',
  historyLine([{ weight: 185, reps: 9 }, { weight: 185, reps: 8 }, { weight: 175, reps: 8 }]) === '185 lb × 9, 8 · 175 lb × 8',
  historyLine([{ weight: 185, reps: 9 }, { weight: 185, reps: 8 }, { weight: 175, reps: 8 }]));
ok('bodyweight has no weight to say', historyLine([{ weight: null, reps: 12 }, { weight: null, reps: 10 }]) === '12, 10 reps');
ok('a pair shows both rep counts of each set', historyLine([{ weight: 50, reps: 14, repsB: 7 }, { weight: 50, reps: 12, repsB: 5 }]) === '50 lb × 14 + 7, 12 + 5');
ok('half pounds are kept', historyLine([{ weight: 52.5, reps: 10 }]) === '52.5 lb × 10');
ok('nothing logged is an empty line', historyLine([]) === '');
ok('the date is said with its weekday', whenLine('2026-12-07') === 'Mon, Dec 7', whenLine('2026-12-07'));
ok('how long ago, in plain words', agoLine('2026-12-13', '2026-12-14') === 'yesterday' && agoLine('2026-12-07', '2026-12-14') === '7 days ago'
  && agoLine('2026-11-30', '2026-12-14') === '2 weeks ago' && agoLine('2026-09-14', '2026-12-14') === '3 months ago');

{
  const snap = bare();
  const add = (id, date, key, sets) => snap.sessions.push({
    id, date, session_key: 'x', sets: sets.map(([weight, reps, kind], i) => ({ exercise_key: key, set_index: i + 1, weight, reps, kind })),
  });
  add(1, '2026-12-01', 'k', [[135, 10], [135, 9]]);
  add(2, '2026-12-05', 'k', [[95, 5, 'warmup'], [140, 10], [140, 8]]);
  add(3, '2026-12-08', 'other', [[50, 12]]);
  add(4, '2026-12-10', 'k', [[145, 9]]);
  add(5, '2026-12-14', 'k', [[150, 8]]);
  const h = liftHistory(snap, 'k', '2026-12-14');
  ok('newest first', h.map((x) => x.date).join() === '2026-12-10,2026-12-05,2026-12-01', h.map((x) => x.date).join());
  ok('today is not history', !h.some((x) => x.date === '2026-12-14'));
  ok('warm-ups are left out', h[1].line === '140 lb × 10, 8', h[1].line);
  ok('each one says when and how long ago', h[0].when === 'Thu, Dec 10' && h[0].ago === '4 days ago');
  ok('another lift\'s sets are not mixed in', h.every((x) => !/50 lb/.test(x.line)));
  ok('only the last few are kept', liftHistory(snap, 'k', '2026-12-14', 2).length === 2);
  ok('a lift never done has none', liftHistory(snap, 'never', '2026-12-14').length === 0);
}

// ====================================================== Full, Fast, Extended
console.log('\n--- Full, Fast, Extended ---');
{
  const snap = bare();
  const chest = pairKey(1, 'Chest');
  const d1 = '2026-12-07', d2 = '2026-12-14';
  ok('a first workout has no last time', ffeDay(snap, d1, 1).pairs[0].history.length === 0);
  persist(snap, ffeLogSet(snap, { date: d1, workout: 1, pairKey: chest, weight: 50, aReps: 14, bReps: 7 }).writes);
  persist(snap, ffeLogSet(snap, { date: d1, workout: 1, pairKey: chest, weight: 50, aReps: 12, bReps: 5 }).writes);
  ok('the day it is logged, it is still not history', ffeDay(snap, d1, 1).pairs[0].history.length === 0);
  const next = ffeDay(snap, d2, 1).pairs[0];
  ok('the next time, the card shows it', next.history.length === 1 && next.history[0].line === '50 lb × 14 + 7, 12 + 5', next.history[0]?.line);
  ok('with both rep counts marked as a pair', next.history[0].paired === true && next.history[0].ago === '7 days ago');
  ok('the other pairs still have none', ffeDay(snap, d2, 1).pairs[1].history.length === 0);
  ok('and another workout\'s chest pair has its own', ffeDay(snap, d2, 2).pairs[0].history.length === 0);

  // The swap list, with nothing logged to convert from.
  const list = ffeSwapList(bare(), { date: d1, workout: 1, pairKey: chest });
  const twin = list.options.find((o) => /No weight to convert yet/.test(o.short));
  const other = list.options.find((o) => o.short === 'Start light, find it');
  ok('a bar-and-dumbbell twin says there is nothing to convert yet', !!twin, list.options.map((o) => o.short).join(' | '));
  ok('a machine still just says start light', !!other);
}

// ========================================== Daily Grind and Shortcut to Shred
console.log('\n--- Daily Grind and Shortcut to Shred ---');
{
  const snap = bare();
  const bench = liftKey('bench_press');
  const log = (program, week, n, date, weight, reps) =>
    persist(snap, rxLogSet(snap, { program, week, n, date, key: bench, weight, reps }).writes);
  const card = (day) => day.slots.find((s) => s.key === bench);
  const d1 = '2026-12-13', d2 = '2026-12-14';
  ok('a first workout has no last time', card(rxDay(snap, 'grind', d1, { week: 1, n: 1 })).history.length === 0);
  for (const reps of [9, 8, 7]) log('grind', 1, 1, d1, 185, reps);
  ok('the day it is logged, it is still not history', card(rxDay(snap, 'grind', d1, { week: 1, n: 1 })).history.length === 0);

  const again = card(rxDay(snap, 'grind', d2, { week: 1, n: 1 }));
  ok('the next day, the card shows it', again.history[0]?.line === '185 lb × 9, 8, 7' && again.history[0].ago === 'yesterday', again.history[0]?.line);
  ok('and the line under the weight does not repeat the sets', again.basisNote === 'The same weight as last time, which was at these reps.', again.basisNote);

  const shred = card(rxDay(snap, 'shred', d2, { week: 2, n: 1 }));
  ok('the other program shows the same history: it is the same lift', shred.history[0]?.line === '185 lb × 9, 8, 7');
  ok('an estimate from last time says so in a few words', shred.basis === 'est'
    && shred.basisNote === 'Estimated from last time, for 6–8 reps today. Set 1 is the real test.', shred.basisNote);

  log('shred', 2, 1, d2, 195, 7);
  const mid = card(rxDay(snap, 'shred', d2, { week: 2, n: 1 }));
  ok('with a set in today, last time is still on the card', mid.history[0]?.line === '185 lb × 9, 8, 7' && mid.logged.length === 1);

  // A second outing: both are kept, newest first.
  const later = card(rxDay(snap, 'grind', '2026-12-20', { week: 1, n: 1 }));
  ok('two outings, newest first', later.history.length === 2 && later.history[0].line === '195 lb × 7' && later.history[1].line === '185 lb × 9, 8, 7');
  ok('the weight worked out from the older, closer outing still says which', /^Your weight|Dec 13|last time/.test(later.basisNote ?? ''), later.basisNote);

  // The swap list, with nothing logged to convert from.
  const fresh = bare();
  const list = rxSwapList(fresh, { program: 'grind', week: 1, n: 1, date: d1, slot: bench });
  const db = list.options.find((o) => o.key === liftKey('db_bench'));
  ok('dumbbells for the bench: nothing to convert yet, said plainly', db?.short === 'No weight to convert yet. Start light', db?.short);
  const withLog = rxSwapList(snap, { program: 'grind', week: 1, n: 1, date: '2026-12-20', slot: bench });
  ok('once a bench weight is logged, the dumbbells are worked out from it',
    /^Worked out for you: /.test(withLog.options.find((o) => o.key === liftKey('db_bench')).short),
    withLog.options.find((o) => o.key === liftKey('db_bench')).short);
}

console.log(`\nhistory: ${pass}/${pass + fail} pass`);
if (fail) process.exit(1);
