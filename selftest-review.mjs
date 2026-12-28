// The weekly review (core/review.mjs): what the last seven days add up to, the
// text behind "Send to coach", and the weight a Full, Fast, Extended card
// opens with after a workout that was never finished.

import { sevenDayReview, coachBrief } from './core/review.mjs';
import { pairKey } from './core/ffe.mjs';
import { ffeDay, ffeLogSet, ffeEndWorkout, ffeSessionKey } from './core/ffe-engine.mjs';
import { liftKey } from './core/lifts.mjs';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`PASS  ${name}${detail ? '  — ' + detail : ''}`); }
  else { fail++; console.log(`FAIL  ${name}${detail ? '  — ' + detail : ''}`); }
};

const bare = () => ({ block: null, sessions: [], states: [], cardio: [], checkins: [], tests: [], custom: [], settings: {}, seq: 1 });
// A logged workout: rows are [key, weight, reps, repsB?, { pain_back… }?].
let nextId = 1;
const workout = (snap, date, key, status, rows) => {
  const count = new Map();
  snap.sessions.push({
    id: nextId++, date, session_key: key, status,
    sets: rows.map(([k, weight, reps, repsB = null, pain = {}]) => {
      count.set(k, (count.get(k) ?? 0) + 1);
      return { id: nextId++, exercise_key: k, set_index: count.get(k), weight, reps, reps_b: repsB, kind: 'working', ...pain };
    }),
  });
};
const TODAY = '2026-12-14';
const chest = pairKey(1, 'Chest'), back = pairKey(1, 'Back'), legs = pairKey(1, 'Legs');
const bench = liftKey('bench_press'), row = liftKey('bb_row'), squat = liftKey('squat');
const find = (list, key) => list.find((x) => x.key === key);

// ================================================================= nothing
console.log('--- an empty week ---');
{
  const r = sevenDayReview(bare(), TODAY, 'ffe');
  ok('says so', r.empty === true && r.headline === 'Nothing logged in the last 7 days.');
  ok('covers seven days ending today', r.from === '2026-12-08' && r.to === TODAY && r.label === 'Dec 8 – Dec 14', r.label);
  ok('and has nothing to suggest', r.suggestions.length === 0);
  ok('old workouts do not make the week', (() => {
    const s = bare(); workout(s, '2026-12-01', ffeSessionKey(1), 'done', [[chest, 50, 14, 7]]);
    return sevenDayReview(s, TODAY, 'ffe').empty === true;
  })());
}

// ==================================================== up, same, first time
console.log('\n--- Full, Fast, Extended: a week against the one before ---');
{
  const s = bare();
  workout(s, '2026-12-01', ffeSessionKey(1), 'done', [[chest, 50, 14, 7], [chest, 50, 12, 5], [back, 100, 13, 6], [back, 100, 12, 6]]);
  workout(s, '2026-12-08', ffeSessionKey(1), 'done', [[chest, 55, 14, 7], [chest, 55, 12, 5], [back, 100, 13, 6], [back, 100, 12, 5], [legs, 135, 13, 8]]);
  const r = sevenDayReview(s, TODAY, 'ffe');
  ok('one workout this week, one the week before', r.workouts.done === 1 && r.workouts.prevDone === 1 && r.workouts.expected === 5);
  ok('a heavier weight for the same reps went up', find(r.up, chest)?.now === '55 lb × 14 + 7, 12 + 5' && find(r.up, chest).before === '50 lb × 14 + 7, 12 + 5', find(r.up, chest)?.now);
  ok('and says when the earlier one was', find(r.up, chest).beforeWhen === 'Tue, Dec 1');
  ok('the same best set is the same, whatever the later sets did', !!find(r.same, back));
  ok('a first time is a first time, not a comparison', find(r.fresh, legs)?.now === '135 lb × 13 + 8' && !find(r.up, legs));
  ok('lifts are named as the card names them', /^Chest: .+, then .+/.test(find(r.up, chest).name), find(r.up, chest).name);
  ok('the headline counts them', r.headline === '1 workout finished of 5. Lifts: 1 up, 1 the same.', r.headline);
  ok('pairs left untouched in a finished workout are listed', r.skipped.length === 1 && r.skipped[0].names.length === 7 && r.skipped[0].names.includes('Abs'), r.skipped[0]?.names.join());
  ok('too few workouts is said, with the number', r.suggestions.some((x) => x === '1 of 5 workouts finished. Full, Fast, Extended is written for 5 a week.'), r.suggestions.join(' | '));
  ok('the log has the workout, written out', r.log.length === 1 && r.log[0].title === 'Full, Fast, Extended · Workout 1'
    && r.log[0].when === 'Tue, Dec 8' && r.log[0].lifts.length === 3 && r.log[0].finished === true);
}

// ===================================================== down, stalled, pain
console.log('\n--- down, stalled, pain, not compared ---');
{
  const s = bare();
  // Bench: three workouts, no progress. Row: went down. Squat: very different reps.
  workout(s, '2026-11-30', 'grind_1_1', 'done', [[bench, 185, 9], [bench, 185, 8], [row, 135, 10], [squat, 225, 4]]);
  workout(s, '2026-12-06', 'grind_1_1', 'done', [[bench, 185, 9], [bench, 185, 7], [row, 135, 10]]);
  workout(s, '2026-12-13', 'grind_1_1', 'done', [[bench, 185, 8], [bench, 185, 7], [row, 125, 9], [squat, 95, 28]]);
  const r = sevenDayReview(s, TODAY, 'grind');
  const st = find(r.stalled, bench);
  ok('three workouts without progress is a stall', !!st && st.lines.length === 3 && st.lines[0].when === 'Mon, Nov 30' && st.lines[2].line === '185 lb × 8, 7', st?.lines.map((l) => l.line).join(' | '));
  ok('with one thing to do about it', /^Bench press has not moved in three workouts\. Take about 10% off/.test(st.suggest), st?.suggest);
  ok('a stalled lift is not also listed as down or the same', !find(r.down, bench) && !find(r.same, bench));
  ok('a lighter, shorter set went down', find(r.down, row)?.before === '135 lb × 10' && find(r.down, row).now === '125 lb × 9');
  ok('one lift down is not worth a warning; two are', !r.suggestions.some((x) => /went down/.test(x)));
  ok('5 reps against 28 is not compared', find(r.uncompared, squat)?.now === '95 lb × 28' && !find(r.up, squat) && !find(r.down, squat));
  ok('the program on screen sets how many a week', r.workouts.expected === 5 && sevenDayReview(s, TODAY, 'shred').workouts.expected === 6);
  ok('a superset program\'s workout is named by week', r.log.at(-1).title === 'Daily Grind · Week 1 · Workout 1', r.log.at(-1).title);

  // Two lifts down: now it is said.
  workout(s, '2026-12-14', 'grind_1_2', 'done', [[liftKey('lat_pulldown'), 100, 15]]);
  workout(s, '2026-12-07', 'grind_1_2', 'done', [[liftKey('lat_pulldown'), 120, 18]]);
  ok('two lifts down gets one calm line', sevenDayReview(s, TODAY, 'grind').suggestions.some((x) => /^2 lifts went down\./.test(x)));
}
{
  const s = bare();
  workout(s, '2026-12-05', 'grind_1_1', 'done', [[bench, 185, 9], [squat, 225, 8]]);
  workout(s, '2026-12-12', 'grind_1_1', 'done', [[bench, 175, 9, null, { pain_shoulder: 5 }], [squat, 225, 8, null, { pain_back: 7, pain_hip: 2 }]]);
  const r = sevenDayReview(s, TODAY, 'grind');
  ok('pain is listed, worst first, with where', r.pain.length === 2 && r.pain[0].key === squat && r.pain[0].pain === 7 && r.pain[0].area === 'lower back' && r.pain[0].stop === true
    && r.pain[1].area === 'shoulder' && r.pain[1].stop === false);
  ok('and leads what to do', /^Stop squat until it is checked: pain hit 7\/10 in the lower back\.$/.test(r.suggestions[0]), r.suggestions[0]);
  ok('4-5 says lighten or change', r.suggestions[1] === 'Bench press hurt (5/10, shoulder). Go lighter next time, or use Change exercise.', r.suggestions[1]);
  ok('the headline mentions it', /Pain on 2 lifts\.$/.test(r.headline), r.headline);
  ok('below 4 is not a finding', (() => {
    const q = bare(); workout(q, '2026-12-12', 'grind_1_1', 'done', [[bench, 175, 9, null, { pain_shoulder: 3 }]]);
    return sevenDayReview(q, TODAY, 'grind').pain.length === 0;
  })());
}

// Many stalls at once are one line, and pairs are named by muscle and workout.
{
  const s = bare();
  const muscles = ['Chest', 'Back', 'Legs', 'Shoulders'];
  for (const date of ['2026-11-28', '2026-12-05', '2026-12-12']) {
    workout(s, date, ffeSessionKey(1), 'done', muscles.map((m, i) => [pairKey(1, m), 50, 13, 6, i === 3 && date === '2026-12-12' ? { pain_shoulder: 4 } : {}]));
  }
  const r = sevenDayReview(s, TODAY, 'ffe');
  ok('three stalls are one line, not three', r.stalled.length === 3
    && r.suggestions.filter((x) => /not moved/.test(x)).length === 1 && /^3 lifts have not moved in three workouts \(listed under Stalled\)\./.test(r.suggestions.find((x) => /not moved/.test(x))),
    r.suggestions.join(' | '));
  ok('a sore lift is a pain finding, not a stall', !find(r.stalled, pairKey(1, 'Shoulders')) && r.pain[0].key === pairKey(1, 'Shoulders'));
  ok('a pair is said by its muscle and workout', r.suggestions[0] === 'The Shoulders pair in workout 1 hurt (4/10, shoulder). Go lighter next time, or use Change exercise.', r.suggestions[0]);
  const two = bare();
  for (const date of ['2026-11-28', '2026-12-05', '2026-12-12']) workout(two, date, ffeSessionKey(1), 'done', [[pairKey(1, 'Chest'), 50, 13, 6]]);
  ok('one stall is named', sevenDayReview(two, TODAY, 'ffe').suggestions[0] === 'The Chest pair in workout 1 has not moved in three workouts. Take about 10% off and build back up, or use Change exercise for two weeks.',
    sevenDayReview(two, TODAY, 'ffe').suggestions[0]);
}

// One rep short is an ordinary day; five more pounds is progress.
{
  const verdict = (before, now) => {
    const s = bare();
    workout(s, '2026-12-05', 'grind_1_1', 'done', [[bench, ...before]]);
    workout(s, '2026-12-12', 'grind_1_1', 'done', [[bench, ...now]]);
    const r = sevenDayReview(s, TODAY, 'grind');
    return find(r.up, bench) ? 'up' : find(r.down, bench) ? 'down' : find(r.same, bench) ? 'same' : 'none';
  };
  ok('one rep short is about the same, not down', verdict([185, 9], [185, 8]) === 'same');
  ok('two reps short is down', verdict([185, 9], [185, 7]) === 'down');
  ok('five more pounds at the same reps is up', verdict([185, 9], [190, 9]) === 'up');
  ok('one more rep at the same weight is up', verdict([185, 9], [185, 10]) === 'up');
  ok('five pounds lighter is about the same; ten is down', verdict([185, 9], [180, 9]) === 'same' && verdict([185, 9], [175, 9]) === 'down');
  ok('heavier for fewer reps can still be the same', verdict([185, 10], [195, 8]) === 'same');
}

// ======================================================= bodyweight, skips
console.log('\n--- bodyweight, repeated skips, a good week ---');
{
  const s = bare();
  const dips = liftKey('dips');
  workout(s, '2026-12-02', 'shred_1_1', 'done', [[dips, null, 12], [dips, null, 10]]);
  workout(s, '2026-12-09', 'shred_1_1', 'done', [[dips, null, 14], [dips, null, 10]]);
  const r = sevenDayReview(s, TODAY, 'shred');
  ok('bodyweight is compared by reps', find(r.up, dips)?.now === '14, 10 reps' && find(r.up, dips).before === '12, 10 reps');
}
{
  const s = bare();
  // Two finished workouts, both leaving out Abs and Calves.
  const muscles = ['Chest', 'Back', 'Legs', 'Shoulders', 'Traps', 'Triceps', 'Biceps', 'Forearms'];
  for (const [date, n] of [['2026-12-10', 1], ['2026-12-12', 2]]) {
    workout(s, date, ffeSessionKey(n), 'done', muscles.map((m) => [pairKey(n, m), 50, 13, 6]));
  }
  const r = sevenDayReview(s, TODAY, 'ffe');
  ok('the same card skipped twice is called out', r.suggestions.some((x) => /^Abs was skipped in 2 workouts\./.test(x)) && r.suggestions.some((x) => /^Calves was skipped in 2 workouts\./.test(x)), r.suggestions.join(' | '));
}
{
  const s = bare();
  const muscles = ['Chest', 'Back', 'Legs', 'Shoulders', 'Traps', 'Triceps', 'Biceps', 'Forearms', 'Calves', 'Abs'];
  ['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12'].forEach((date, i) => {
    workout(s, date, ffeSessionKey(i + 1), 'done', muscles.map((m) => [pairKey(i + 1, m), 50, 13, 6]));
  });
  const r = sevenDayReview(s, TODAY, 'ffe');
  ok('a full first week has nothing to change', r.suggestions.length === 1 && r.suggestions[0] === 'Nothing to change. Keep going as the cards say.', r.suggestions.join(' | '));
  ok('and says it was all first times', r.headline === '5 workouts finished of 5. Everything was a first time, so there is nothing to compare yet.', r.headline);
  ok('nothing is listed as skipped', r.skipped.length === 0 && r.fresh.length === 50);
}

// ================================================================ unfinished
console.log('\n--- a workout that was never finished ---');
{
  const s = bare();
  const d1 = '2026-12-07';
  for (const [a, b] of [[14, 7], [12, 5]]) {
    const out = ffeLogSet(s, { date: d1, workout: 1, pairKey: chest, weight: 55, aReps: a, bReps: b });
    let ses = s.sessions.find((x) => x.date === d1);
    if (!ses) { ses = { id: s.seq++, ...out.writes.session, status: 'in_progress', sets: [] }; s.sessions.push(ses); }
    ses.sets.push({ id: s.seq++, ...out.writes.set });
  }
  const r = sevenDayReview(s, '2026-12-13', 'ffe');
  ok('it is reported, with how to finish it', r.unfinished.length === 1 && r.unfinished[0].when === 'Mon, Dec 7'
    && r.unfinished[0].end.route === '/api/ffe/end' && r.unfinished[0].end.body.workout === 1 && r.unfinished[0].end.body.date === d1);
  ok('and what to do says why', r.suggestions.some((x) => /^Workout 1 from Mon, Dec 7 was not finished\. Finish it below/.test(x)), r.suggestions.join(' | '));
  ok('seen from another program, it says which program it was', sevenDayReview(s, '2026-12-13', 'grind').suggestions
    .some((x) => /^Full, Fast, Extended · Workout 1 from Mon, Dec 7 was not finished\./.test(x)));
  ok('its untouched cards are not also called skipped', r.skipped.length === 0);
  ok('it does not count as a finished workout', r.workouts.done === 0 && r.log[0].finished === false);
  ok('today\'s workout, still under way, is not "unfinished"', sevenDayReview(s, d1, 'ffe').unfinished.length === 0 && sevenDayReview(s, d1, 'ffe').log[0].inProgress === true);

  // The card for that pair, next time: the weight it ended on, and why.
  const next = ffeDay(s, '2026-12-14', 1).pairs[0];
  ok('next time opens at the weight it ended on', next.weight === 55 && next.history[0].finished === false, String(next.weight));
  ok('and says the app has not judged it', next.weightNote === 'The weight you ended on Mon, Dec 7. That workout was not finished, so the app has not judged it.', next.weightNote);
  ok('a pair with no history gets no such note', ffeDay(s, '2026-12-14', 1).pairs[1].weightNote === null && ffeDay(s, '2026-12-14', 1).pairs[1].weight == null);

  // Finishing it (the review's button calls this) lets the rules decide.
  const end = ffeEndWorkout(s, r.unfinished[0].end.body);
  s.sessions[0].status = end.writes.sessionStatus;
  for (const st of end.writes.states) s.states.push({ ...st });
  const after = ffeDay(s, '2026-12-14', 1).pairs[0];
  ok('once finished, the rules set the weight and the note is gone', after.weightNote === null && after.weight === 55 && after.history[0].finished === true, `${after.weight}`);
  ok('and the review no longer lists it', sevenDayReview(s, '2026-12-13', 'ffe').unfinished.length === 0 && sevenDayReview(s, '2026-12-13', 'ffe').workouts.done === 1);
}

// ============================================================ send to coach
console.log('\n--- the text for a coach ---');
{
  const s = bare();
  workout(s, '2026-12-05', 'grind_1_1', 'done', [[bench, 185, 9], [squat, 225, 8]]);
  workout(s, '2026-12-12', 'grind_1_1', 'done', [[bench, 190, 9], [bench, 190, 8], [squat, 225, 8, null, { pain_back: 5 }]]);
  s.cardio.push({ date: '2026-12-11', type: 'row', completed: 1 });
  const r = sevenDayReview(s, TODAY, 'grind');
  const text = coachBrief(r, '  Should I deload the squat?  ');
  ok('says what it is and which days', text.startsWith('WEEKLY TRAINING REVIEW: Dec 8 – Dec 14\nProgram: Daily Grind.'), text.split('\n')[0]);
  ok('asks the coach for something specific', /You are my strength coach\./.test(text) && /Lead with the answer/.test(text));
  ok('carries the question, trimmed', text.includes('\nMY QUESTION: Should I deload the squat?\n'));
  ok('and leaves that line out when there is none', !coachBrief(r).includes('MY QUESTION'));
  ok('lists the pain with the rule it is judged by', /PAIN \(0-10; my rule is 4-5 lighten or swap, 6\+ stop\)\n- Squat: 5\/10, lower back, Sat, Dec 12/.test(text));
  ok('lists what went up, before and after', text.includes('WENT UP\n- Bench press: 185 lb × 9 (Sat, Dec 5) -> 190 lb × 9, 8'));
  ok('counts the cardio, in sessions and minutes', /- Cardio this week: 1 session, \d+ minutes \(the week before: \d+ minutes\)\./.test(text), text.split('\n').find((l) => /Cardio/.test(l)));
  ok('and lists it', /\nCARDIO \(the pain figure is my back and hip the morning after a run, 0-10\)\n- /.test(text));
  ok('includes what the app suggested', text.includes('WHAT THE APP SUGGESTED\n- Squat hurt (5/10, lower back).'));
  ok('ends with the log, set by set, pain marked', /THE LOG[^\n]*\n\nSat, Dec 12: Daily Grind · Week 1 · Workout 1\n  Bench press: 190 lb × 9, 8\n  Squat: 225 lb × 8 \[pain 5\/10 lower back\]$/.test(text), text.split('\n').slice(-4).join(' / '));
  ok('no empty sections and no stray "undefined"', !/undefined|null|NaN/.test(text) && !text.includes('STALLED') && !text.includes('WENT DOWN'));
  ok('an empty week still makes a sensible message', /Nothing logged in these seven days\.$/.test(coachBrief(sevenDayReview(bare(), TODAY, 'ffe'))));
  ok('it carries no name, email or place', !/@|malak|tony/i.test(text));
}

console.log(`\nreview: ${pass}/${pass + fail} pass`);
if (fail) process.exit(1);
