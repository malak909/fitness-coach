// A program built in the app (core/own.mjs): what the builder may save, and
// that the result runs on the shared engine like Daily Grind does: the day's
// cards, logging, finishing, the next workout, Change exercise, the review.

import { checkOwn, nextOwnId, useOwn, ownRxProgram, ownDefs, OWN_LIMITS } from './core/own.mjs';
import { allPrograms, isRxId, isKnownProgram, programName, isOtherProgramKey, PROGRAMS } from './core/programs.mjs';
import { rxDay, rxLogSet, rxEndWorkout, rxWhere, rxPlan, rxProgress, rxSwapList } from './core/rx-engine.mjs';
import { liftKey } from './core/lifts.mjs';
import { sevenDayReview } from './core/review.mjs';
import { trainingHistory } from './core/progress.mjs';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name}${detail !== '' ? '  — ' + JSON.stringify(detail) : ''}`); }
};
const says = (f) => { try { f(); return null; } catch (e) { return e.message; } };
const L = (lift, sets = 3, lo = 8, hi = 12) => ({ lift, sets, lo, hi });

// ---------------------------------------------------------------- what may be saved
const good = { name: '  Push   Pull ', workouts: [{ name: 'Push', lifts: [L('bench_press'), L('db_shoulder_press', 3, 12, 15)] }, { name: '', lifts: [L('lat_pulldown'), L('db_curl', 2, 15, 20)] }] };
{
  const d = checkOwn(good);
  ok('the name is tidied', d.name === 'Push Pull');
  ok('workouts and exercises come back as given', d.workouts.length === 2 && d.workouts[0].lifts[1].lift === 'db_shoulder_press' && d.workouts[0].lifts[1].lo === 12 && d.workouts[1].lifts[1].sets === 2);
  ok('no name: asked for one', says(() => checkOwn({ ...good, name: ' ' })) === 'Give the program a name.');
  ok('a long name is refused', /30 letters or fewer/.test(says(() => checkOwn({ ...good, name: 'x'.repeat(31) }))));
  ok('no workouts: asked for one', says(() => checkOwn({ name: 'A', workouts: [] })) === 'Add at least one workout.');
  ok('an empty workout says which one', says(() => checkOwn({ name: 'A', workouts: [{ lifts: [L('bench_press')] }, { lifts: [] }] })) === 'Workout 2 has no exercises yet. Add one, or remove the workout.');
  ok('an exercise the app does not know is refused', /"nope" is not an exercise the app knows/.test(says(() => checkOwn({ name: 'A', workouts: [{ lifts: [L('nope')] }] }))));
  ok('the same exercise twice in a workout is refused', says(() => checkOwn({ name: 'A', workouts: [{ lifts: [L('bench_press'), L('bench_press')] }] })) === 'Workout 1 has Bench press twice.');
  ok('but it can be in two workouts', says(() => checkOwn({ name: 'A', workouts: [{ lifts: [L('bench_press')] }, { lifts: [L('bench_press')] }] })) === null);
  ok('sets must be 1 to 6', /1 to 6 sets/.test(says(() => checkOwn({ name: 'A', workouts: [{ lifts: [L('bench_press', 0)] }] }))) && /1 to 6 sets/.test(says(() => checkOwn({ name: 'A', workouts: [{ lifts: [L('bench_press', 7)] }] }))));
  ok('the reps must make a range', /do not make a range/.test(says(() => checkOwn({ name: 'A', workouts: [{ lifts: [L('bench_press', 3, 12, 8)] }] }))));
  ok(`no more than ${OWN_LIMITS.workouts} workouts`, /up to 7 workouts/.test(says(() => checkOwn({ name: 'A', workouts: Array.from({ length: 8 }, () => ({ lifts: [L('bench_press')] })) }))));
  ok('ids count up and are never reused', nextOwnId([]) === 'own1' && nextOwnId([{ id: 'own1' }, { id: 'own4' }]) === 'own5' && nextOwnId([{ id: 'own1' }], 9) === 'own10');
}

// ---------------------------------------------------------------- it becomes a program
const def = { id: 'own1', ...checkOwn(good) };
useOwn([def]);
{
  ok('it joins the list of programs, after the four built in', allPrograms().length === PROGRAMS.length + 1 && allPrograms().at(-1).id === 'own1' && programName('own1') === 'Push Pull');
  ok('it is known, and runs on the shared screens', isKnownProgram('own1') && isRxId('own1') && !isKnownProgram('own2'));
  ok('its blurb says what it is', allPrograms().at(-1).blurb === 'Your own: 2 workouts, 4 exercises. Straight sets.');
  ok('its sessions are not the 8-week block\'s', isOtherProgramKey('own1_1_2') && !isOtherProgramKey('lowerA'));
  ok('a session key names it', JSON.stringify(rxWhere('own1_1_2')) === '{"program":"own1","week":1,"n":2}' && rxWhere('own2_1_1') === null);
  const p = ownRxProgram('own1');
  ok('the engine sees one "week" of two workouts', p.weeks === 1 && p.perWeek === 2 && p.supersets === false && p.prefix === 'own1_');
}

// ---------------------------------------------------------------- it runs
const snap = { block: null, sessions: [], states: [], cardio: [], checkins: [], tests: [], custom: [], settings: {}, seq: 1 };
const persist = (w) => {
  let s = snap.sessions.find((x) => x.date === w.session.date && x.session_key === w.session.session_key);
  if (!s) { s = { id: snap.seq++, ...w.session, status: 'in_progress', sets: [] }; snap.sessions.push(s); }
  if (w.set) s.sets.push({ id: snap.seq++, ...w.set });
  if (w.state) { snap.states = snap.states.filter((x) => x.exercise_key !== w.state.exercise_key); snap.states.push(w.state); }
};
const D1 = '2026-12-28', D2 = '2026-12-29';
{
  const day = rxDay(snap, 'own1', D1);
  ok('day one is workout 1, with no week in its name', day.label === 'Workout 1' && day.week === 1 && day.n === 1 && day.weeks === 1 && day.perWeek === 2, day.label);
  ok('the cards are the exercises, in order, with their sets and reps', day.slots.map((s) => `${s.name} ${s.sets}x${s.repLow}-${s.repHigh}`).join('; ') === 'Bench press 3x8-12; Dumbbell shoulder press 3x12-15', day.slots.map((s) => s.name));
  ok('straight sets, no superset, no last-set technique', day.supersets === false && day.slots.every((s) => s.group == null && s.tech === 'none') && day.head.techLabel === 'straight sets');
  ok('the day says how it runs', day.method.length === 3 && /Straight sets/.test(day.method[0]) && day.head.focus === 'Push');
  ok('each card can be changed for another exercise', day.slots[0].canSwap === true && rxSwapList(snap, { program: 'own1', week: 1, n: 1, date: D1, slot: day.slots[0].plannedKey }).options.length > 3);

  for (const reps of [13, 11, 10]) persist(rxLogSet(snap, { program: 'own1', week: 1, n: 1, date: D1, key: liftKey('bench_press'), weight: 135, reps }).writes);
  for (const reps of [9, 9, 8]) persist(rxLogSet(snap, { program: 'own1', week: 1, n: 1, date: D1, key: liftKey('db_shoulder_press'), weight: 30, reps }).writes);
  const mid = rxDay(snap, 'own1', D1);
  ok('logged sets count toward the workout', mid.progress.setsLogged === 6 && mid.progress.liftsDone === 2 && mid.slots[0].setsRemaining === 0);
  ok('a set is saved under the exercise, shared with every program', snap.sessions[0].session_key === 'own1_1_1' && snap.sessions[0].sets[0].exercise_key === 'lift_bench_press');

  const end = rxEndWorkout(snap, { program: 'own1', week: 1, n: 1, date: D1 });
  for (const st of end.writes.states) { snap.states = snap.states.filter((x) => x.exercise_key !== st.exercise_key); snap.states.push(st); }
  snap.sessions[0].status = 'done';
  const calls = Object.fromEntries(end.reply.decisions.map((d) => [d.name, d.rule]));
  ok('finishing judges each exercise by its own rep range', calls['Bench press'] === 'GO UP' && calls['Dumbbell shoulder press'] === 'GO DOWN', calls);

  const next = rxDay(snap, 'own1', D2);
  ok('the next day is workout 2', next.label === 'Workout 2' && next.slots[0].name === 'Lat pulldown' && next.head.focus === 'Workout 2');
  persist(rxLogSet(snap, { program: 'own1', week: 1, n: 2, date: D2, key: liftKey('lat_pulldown'), weight: 90, reps: 10 }).writes);
  rxEndWorkout(snap, { program: 'own1', week: 1, n: 2, date: D2 });
  snap.sessions[1].status = 'done';
  const again = rxDay(snap, 'own1', '2026-12-30');
  ok('after the last workout it comes round to workout 1', again.label === 'Workout 1' && /starts again at workout 1/.test(again.weekNote ?? ''), again.weekNote);
  ok('and the bench opens at the weight it earned', again.slots[0].weight > 135, again.slots[0].weight);

  const plan = rxPlan(snap, 'own1');
  ok('the Reference page describes it', plan.name === 'Push Pull' && plan.weeksCount === 1 && plan.weeks[0].days.length === 2 && plan.how.length === 4 && plan.weeks[0].days[0].items[0].name === 'Bench press');
  const pr = rxProgress(snap, 'own1', '2026-12-30');
  ok('Progress counts its workouts', pr.everDone === 2 && pr.total === 2 && pr.nextLabel === 'Workout 1', pr.nextLabel);

  const review = sevenDayReview(snap, '2026-12-30', 'own1');
  ok('the weekly review names it and expects its own number of workouts', review.program.name === 'Push Pull' && review.workouts.done === 2 && review.workouts.expected === 2, review.headline);
  const hist = trainingHistory(snap);
  ok('History names the program and the workout', hist[0].program === 'Push Pull' && hist[0].title === 'Workout 2' && hist[1].lifts[0].line === '135 lb × 13, 11, 10', hist[0]);
}

// ---------------------------------------------------------------- changing and deleting
{
  useOwn([{ ...def, name: 'Push Pull v2', workouts: [def.workouts[0]] }]);
  ok('a change takes effect at once', programName('own1') === 'Push Pull v2' && ownRxProgram('own1').perWeek === 1 && rxDay(snap, 'own1', '2026-12-31').perWeek === 1);
  useOwn([]);
  ok('deleted: it is gone from the list', ownDefs().length === 0 && !isKnownProgram('own1') && ownRxProgram('own1') === null);
  ok('and what was logged in it is still in History, under the exercise names', trainingHistory(snap).length === 2 && trainingHistory(snap)[1].lifts[0].name === 'Bench press');
  ok('junk in settings is ignored, not fatal', (useOwn([null, { id: 'bad' }, { id: 'own3' }, 7]), ownDefs().length === 0));
}

// ---------------------------------------------------------------- through the phone's own API
{
  const mem = new Map();
  globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  const { api } = await import('./dist/api.js');
  let bad = null;
  try { await api('/api/own/save', { name: '', workouts: [] }, 'POST'); } catch (e) { bad = e.message; }
  ok('API: a program with no name is refused in plain words', bad === 'Give the program a name.');
  const a = await api('/api/own/save', good, 'POST');
  ok('API: saved, with an id', a.ok && a.id === 'own1' && a.ownPrograms.length === 1);
  ok('API: settings hand it back', (await api('/api/settings')).ownPrograms[0].name === 'Push Pull');
  await api('/api/settings', { program: 'own1' }, 'POST');
  const day = await api('/api/rx/day?program=own1');
  ok('API: its Today is workout 1', day.label === 'Workout 1' && day.slots.length === 2 && day.name === 'Push Pull');
  const set = await api('/api/rx/set', { program: 'own1', week: 1, n: 1, key: day.slots[0].key, weight: 135, reps: 10 }, 'POST');
  ok('API: a set logs', /Set 1/.test(set.reply ?? ''), set.reply);
  const b = await api('/api/own/save', { ...good, id: 'own1', name: 'Push Pull Legs' }, 'POST');
  ok('API: saving again with its id changes it, not copies it', b.id === 'own1' && b.ownPrograms.length === 1 && b.ownPrograms[0].name === 'Push Pull Legs');
  const c = await api('/api/own/save', { name: 'Second', workouts: [{ lifts: [L('squat')] }] }, 'POST');
  const del = await api('/api/own/delete', { id: 'own1' }, 'POST');
  ok('API: deleting the one that is on falls back to Full, Fast, Extended', del.program === 'ffe' && del.ownPrograms.length === 1 && (await api('/api/settings')).program === 'ffe');
  const d = await api('/api/own/save', { name: 'Third', workouts: [{ lifts: [L('squat')] }] }, 'POST');
  ok('API: a deleted program\'s id is not handed out again', c.id === 'own2' && d.id === 'own3');
  ok('API: its logged set is still in History', (await api('/api/progress/all')).history.some((h) => h.lifts.some((l) => l.name === 'Bench press')));
}

console.log(`\nown: ${pass}/${pass + fail} pass`);
process.exit(fail ? 1 : 0);
