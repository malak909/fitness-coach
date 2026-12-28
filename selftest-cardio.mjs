// Cardio on any day, in any program (core/cardio.mjs), and through the phone's
// own API: a run instead of the gym, extra cardio after a workout, the
// morning-after question, and what the weekly review says about it.

import {
  cardioRow, cardioHead, cardioSub, cardioName, runNote, longestRunBefore, cardioOn, painOwed,
  cardioWeek, runSeries, addDays, dayLabel, CARDIO_TYPES,
} from './core/cardio.mjs';
import { sevenDayReview, coachBrief } from './core/review.mjs';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name}${detail !== '' ? '  — ' + JSON.stringify(detail) : ''}`); }
};
const throws = (f) => { try { f(); return null; } catch (e) { return e.message; } };

const TODAY = '2026-12-28';
let seq = 1;
const add = (rows, body) => { const r = { id: seq++, week: 0, ...cardioRow(body, TODAY) }; rows.push(r); return r; };

// ---- what the form sends
{
  const r = cardioRow({ type: 'run', minutes: 32, feel: 'steady' }, TODAY);
  ok('a run today: the date, the seconds, by hand', r.date === TODAY && r.duration_sec === 1920 && r.free === 1 && r.type === 'run' && r.completed === 1);
  ok('it starts with no morning-after answer', r.next_morning_pain === null);
  ok('reads "Run · 32 minutes"', cardioHead(r) === 'Run · 32 minutes' && cardioSub(r) === 'steady', cardioHead(r));
  ok('one minute is singular', cardioHead(cardioRow({ type: 'bike', minutes: 1 }, TODAY)) === 'Bike · 1 minute');
  const y = cardioRow({ type: 'walk', minutes: 45, date: addDays(TODAY, -1), miles: '3.1', notes: ' with the ruck ' }, TODAY);
  ok('yesterday, with the distance and a note', y.date === '2026-12-27' && cardioHead(y) === 'Walk · 45 minutes' && cardioSub(y) === '3.1 miles · with the ruck', cardioSub(y));
  const o = cardioRow({ type: 'other', minutes: 60, name: 'Basketball', feel: 'hard' }, TODAY);
  ok('something else keeps the name typed in', cardioName(o) === 'Basketball' && cardioHead(o) === 'Basketball · 60 minutes');
  ok('something else with no name is still cardio', cardioName(cardioRow({ type: 'other', minutes: 20 }, TODAY)) === 'Something else');
  ok('after a workout is remembered', cardioRow({ type: 'bike', minutes: 15, after: 'Workout 1' }, TODAY).after === 'Workout 1');
  ok('no kind: asked for it', throws(() => cardioRow({ minutes: 20 }, TODAY)) === 'Pick what kind of cardio it was.');
  ok('no minutes: asked for them', throws(() => cardioRow({ type: 'run', minutes: 0 }, TODAY)) === 'How many minutes was it?');
  ok('more than ten hours is a slip', /more than ten hours/.test(throws(() => cardioRow({ type: 'run', minutes: 3200 }, TODAY))));
  ok('tomorrow is refused', throws(() => cardioRow({ type: 'run', minutes: 20, date: '2026-12-29' }, TODAY)) === 'That date is in the future.');
  ok('seven kinds, run first', CARDIO_TYPES.length === 7 && CARDIO_TYPES[0].id === 'run' && CARDIO_TYPES.some((t) => t.name === 'Walk or ruck'));
  ok('a day reads as a day', dayLabel('2026-12-28') === 'Mon, Dec 28');
}

// ---- runs next to the ones before
{
  const rows = [];
  const a = add(rows, { type: 'run', minutes: 25, date: '2026-12-18' });
  const b = add(rows, { type: 'run', minutes: 28, date: '2026-12-23' });
  add(rows, { type: 'bike', minutes: 90, date: '2026-12-24' });
  const c = add(rows, { type: 'run', minutes: 32 });
  ok('the first run says so', runNote(rows, a) === 'Your first run in the log.');
  ok('a longer run is the longest so far', runNote(rows, c) === 'Your longest run so far, up from 28.' && longestRunBefore(rows, c) === 28, runNote(rows, c));
  ok('a bike ride does not count as a run', longestRunBefore(rows, c) === 28 && runNote(rows, rows[2]) === null);
  const d = add(rows, { type: 'run', minutes: 20 });
  ok('a shorter one names the longest', runNote(rows, d) === 'Your longest is 32.');
  const snap = { cardio: rows };
  ok('today lists today only', cardioOn(snap, TODAY).length === 2 && cardioOn(snap, '2026-12-24').length === 1);
  ok('the chart is every run, oldest first', runSeries(snap).map((r) => r.minutes).join() === '25,28,32,20');

  // ---- the morning after
  ok('nothing is asked about today\'s runs', painOwed(snap, TODAY).length === 0);
  ok('tomorrow morning, both of today\'s runs are asked about', painOwed(snap, addDays(TODAY, 1)).length === 2);
  ok('a run from five days ago is not asked about any more', !painOwed(snap, TODAY).some((r) => r.id === b.id));
  c.next_morning_pain = 2; d.next_morning_pain = 5;
  ok('answered ones are not asked again', painOwed(snap, addDays(TODAY, 1)).length === 0);

  // ---- the week
  const w = cardioWeek(snap, TODAY);
  ok('the week: sessions and minutes', w.sessions === 4 && w.minutes === 28 + 90 + 32 + 20, w);
  ok('the week before', w.prevSessions === 1 && w.prevMinutes === 25);
  ok('runs: count, longest, and the best before this week', w.runs.count === 3 && w.runs.longest === 32 && w.runs.bestBefore === 25, w.runs);

  // ---- in the weekly review, with no workout at all
  const review = sevenDayReview({ block: null, sessions: [], states: [], cardio: rows, checkins: [], tests: [], custom: [], settings: {} }, TODAY, 'ffe');
  ok('a week of only cardio is not "nothing logged"', review.empty === false && /^No workouts in the last 7 days\. Cardio: 4 sessions, 170 minutes\./.test(review.headline), review.headline);
  ok('the longest run is called out', /Longest run yet: 32 minutes, up from 25\./.test(review.headline));
  ok('a sore morning after a run is something to act on', review.suggestions.some((s) => /Run · 20 minutes on Mon, Dec 28 left your back or hip at 5\/10/.test(s)), review.suggestions);
  const text = coachBrief(review);
  ok('the coach gets each session', /\nCARDIO[^\n]*\n- Wed, Dec 23: Run · 28 minutes\n- Thu, Dec 24: Bike · 90 minutes\n/.test(text) && /Run · 32 minutes, next morning 2\/10/.test(text), text.split('\n').filter((l) => /Run|Bike/.test(l)));
  ok('no name, place or account in it', !/malak|tony|@/i.test(text));

  const none = sevenDayReview({ block: null, sessions: [], states: [], cardio: [], checkins: [], tests: [], custom: [], settings: {} }, TODAY, 'ffe');
  ok('nothing at all still says nothing logged', none.empty === true && none.headline === 'Nothing logged in the last 7 days.');
}

// ---- through the phone's own API, with no 8-week block
{
  const mem = new Map();
  globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  const { api } = await import('./dist/api.js');
  const first = await api('/api/cardio/today');
  ok('API: an empty day', first.today.length === 0 && first.painOwed.length === 0 && first.lastRun === null);
  const y = await api('/api/cardio/free', { type: 'run', minutes: 28, date: addDays(first.date, -1), feel: 'easy' }, 'POST');
  ok('API: a run logged for yesterday, with no block started', y.ok && y.head === 'Run · 28 minutes' && y.note === 'Your first run in the log.');
  const t = await api('/api/cardio/free', { type: 'run', minutes: 32, feel: 'steady' }, 'POST');
  ok('API: today\'s run is the longest so far', t.note === 'Your longest run so far, up from 28.');
  let now = await api('/api/cardio/today');
  ok('API: today shows it, and asks about yesterday\'s', now.today.length === 1 && now.today[0].head === 'Run · 32 minutes' && now.today[0].free === true && now.painOwed.length === 1 && now.lastRun.minutes === 32, now);
  await api('/api/cardio/pain', { id: now.painOwed[0].id, nextMorningPain: 2 }, 'POST');
  now = await api('/api/cardio/today');
  ok('API: the answer is taken once', now.painOwed.length === 0);
  await api('/api/cardio/free/edit', { id: t.id, minutes: 33 }, 'POST');
  ok('API: fixing the minutes', (await api('/api/cardio/today')).today[0].head === 'Run · 33 minutes');
  let bad = null;
  try { await api('/api/cardio/free', { type: 'run', minutes: 0 }, 'POST'); } catch (e) { bad = e.message; }
  ok('API: no minutes is refused in plain words', bad === 'How many minutes was it?');

  // the next workout is still next: a run does not use one up
  const ffe = await api('/api/ffe/day');
  ok('API: after a run, workout 1 is still the next workout', ffe.workout === 1 && ffe.next === 1 && ffe.sessionDone === false);

  // starting the 8-week block keeps the runs logged by hand
  await api('/api/block', { startDate: first.date });
  const kept = await api('/api/cardio/today');
  ok('API: starting the 8-week block keeps the runs', kept.today.length === 1 && kept.lastRun.minutes === 33);
  const week = await api('/api/weekly?program=ffe');
  ok('API: the weekly review counts them', week.cardio.sessions === 2 && week.cardio.runs.longest === 33 && week.empty === false, week.headline);

  await api('/api/cardio/free/edit', { id: t.id, remove: true }, 'POST');
  ok('API: a mistaken entry can be deleted', (await api('/api/cardio/today')).today.length === 0);
}

console.log(`\ncardio: ${pass}/${pass + fail} pass`);
process.exit(fail ? 1 : 0);
