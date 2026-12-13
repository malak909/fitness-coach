// Jim Stoppani's "Daily Grind", gym version: the rules of the program, from
// the free overview article on jimstoppani.com.
//
// The exercise lists are NOT here. Which lifts make up each workout comes from
// the paid members' area, and this code is public, so they are read from a
// file on your own device instead (see core/rx-lists.mjs). Everything in this
// file is the method, which the free article gives:
//
//   - Five weeks. Five full-body workouts a week, back to back, then two days
//     of active rest.
//   - Every workout is SUPERSETS: exercise A, straight into exercise B with no
//     rest, then 30-60 seconds. A and B are different lifts with their own
//     weights, which is nothing like the Full, Fast, Extended pair (two
//     versions of one move at one weight).
//   - Four sets of each exercise; three on the last superset of workouts 1
//     and 4.
//   - The exercises never change. The REPS do, every workout: five rep ranges
//     rotate through the five workouts across the five weeks, so each workout
//     meets each range exactly once.
//   - Weeks 2-5 add a technique to the last set of every exercise: a drop set
//     on the 3-6 and 8-10 days, a rest-pause on the 12-15, 18-20 and 25-30
//     days. Bodyweight moves take the rest-pause either way. Week 1 has none.
//
// What the article does not say, and so is not invented here: which weekday is
// which, and what weight to start with when the reps change. The app serves
// the next workout whenever you show up, and core/rx-engine.mjs estimates the
// weight from your last time on the lift and says that it is an estimate.

import { badLists, liftRef, setCount, noRepeats, cleanNotes, cleanGaps } from './rx-lists.mjs';

/** Rep range by [week][workout], as the schedule table has it. */
export const GRIND_SCHEME = [
  ['8-10', '18-20', '12-15', '3-6', '25-30'],
  ['3-6', '25-30', '18-20', '12-15', '8-10'],
  ['25-30', '8-10', '3-6', '18-20', '12-15'],
  ['18-20', '12-15', '25-30', '8-10', '3-6'],
  ['12-15', '3-6', '8-10', '25-30', '18-20'],
];

const DROP_RANGES = new Set(['3-6', '8-10']);

/** The last-set technique: none in week 1, then by rep range. */
export function grindTechnique(week, range) {
  if (week <= 1) return 'none';
  return DROP_RANGES.has(range) ? 'drop' : 'restpause';
}

/**
 * Check the Daily Grind part of a list file and put it in the shape the
 * engine reads:
 *   { workouts: [{ n, pairs: [{ a: { lift, as }, b: { lift, as }, sets }] }], notes, gaps }
 * Five workouts, each a list of supersets [A, B] or [A, B, sets].
 */
function readLists(data) {
  if (!data || !Array.isArray(data.workouts)) throw badLists('Daily Grind: the file has no list of workouts.');
  const workouts = [];
  for (let n = 1; n <= 5; n++) {
    const w = data.workouts.find((x) => Number(x?.n) === n);
    if (!w || !Array.isArray(w.pairs) || !w.pairs.length) throw badLists(`Daily Grind: workout ${n} is missing or empty.`);
    const pairs = w.pairs.map((p, i) => {
      const where = `Daily Grind, workout ${n}, superset ${i + 1}`;
      if (!Array.isArray(p) || p.length < 2) throw badLists(`${where}: a superset is two lifts.`);
      return { a: liftRef(p[0], where), b: liftRef(p[1], where), sets: setCount(p[2] ?? 4, where) };
    });
    noRepeats(pairs.flatMap((p) => [p.a.lift, p.b.lift]), `Daily Grind, workout ${n}`);
    workouts.push({ n, pairs });
  }
  return { workouts, notes: cleanNotes(data.notes), gaps: cleanGaps(data.gaps) };
}

const split = (range) => range.split('-').map(Number);

/**
 * One workout as the cards to do, in order: A then B of each superset.
 * `group` is the superset's number; `pos` is A or B.
 */
function slots(lists, week, n) {
  const workout = lists?.workouts?.find((w) => w.n === n);
  const range = GRIND_SCHEME[week - 1]?.[n - 1];
  if (!workout || !range) return [];
  const [repLow, repHigh] = split(range);
  const tech = grindTechnique(week, range);
  return workout.pairs.flatMap((p, i) => [['A', p.a], ['B', p.b]].map(([pos, x]) => ({
    lift: x.lift,
    as: x.as,
    note: lists.notes?.[x.lift] ?? null,
    sets: p.sets,
    repLow,
    repHigh,
    tech,
    group: i + 1,
    pos,
  })));
}

const TECH_LABEL = { none: 'no drop set or rest-pause', drop: 'drop set on the last set', restpause: 'rest-pause on the last set' };

/** What kind of day this is, for the top bar and the day card. */
function headline(week, n) {
  const range = GRIND_SCHEME[week - 1]?.[n - 1] ?? '';
  const tech = grindTechnique(week, range);
  return { reps: range.replace('-', '–'), tech, techLabel: TECH_LABEL[tech], focus: 'Full body' };
}

/** How today works, in the order you need it. */
function method(week, n, lists) {
  const h = headline(week, n);
  const sets = lists?.workouts?.find((w) => w.n === n)?.pairs.map((p) => p.sets) ?? [];
  const short = sets.length && sets.at(-1) < sets[0];
  const lines = [
    `${h.reps} reps on everything today.`,
    'Each pair is a superset: do A, go straight to B with no rest, then rest 30–60 seconds.'
      + ` Four rounds${short ? ` (${sets.at(-1) === 3 ? 'three' : sets.at(-1)} on the last pair)` : ''}.`,
    `Weight: pick one that makes you fail at ${h.reps} reps on set 1. Keep it for every set, even when the later sets fall short.`,
  ];
  if (h.tech === 'drop') {
    lines.push('Last set of each exercise is a drop set: go to failure, drop the weight 20–30%, and go to failure again with no rest. '
      + 'Each card names the weight to drop to. Bodyweight moves get a rest-pause instead.');
  } else if (h.tech === 'restpause') {
    lines.push('Last set of each exercise is a rest-pause: go to failure, rack it for about 15 seconds, and go to failure again.');
  } else {
    lines.push('Week 1 has no drop sets or rest-pauses. Jim suggests adding them from week 2 only if week 1 did not wipe you out.');
  }
  return lines;
}

/** What to say when a week's last workout is finished. */
function weekDone(week) {
  return week >= 5
    ? 'All five weeks are done. Jim allows running the five weeks once more before switching programs.'
    : `Week ${week} is done. The program takes two days of active rest here. Advanced lifters can skip one or both.`;
}

export const GRIND = {
  id: 'grind',
  name: 'Daily Grind',
  author: 'Jim Stoppani',
  prefix: 'grind_',
  weeks: 5,
  perWeek: 5,
  unit: 'Workout',
  supersets: true,
  readLists,
  slots,
  headline,
  method,
  weekDone,
  // After a set that is not the last one.
  between: (slot, partner) => (slot.pos === 'A'
    ? `Straight to ${partner ?? 'the second exercise'}, no rest.`
    : 'Rest 30–60 seconds, then the next round.'),
  plan: {
    tagline: '5 weeks · 5 full-body workouts a week · supersets',
    how: [
      'Five weeks. Five full-body workouts a week, one a day, back to back. Then two days of active rest.',
      'Every workout is supersets: do exercise A, go straight to exercise B with no rest, then rest 30–60 seconds. That is one round.',
      'Four rounds of each superset. The last superset of workouts 1 and 4 is three rounds.',
      'The exercises never change. The reps do, every workout: 3–6, 8–10, 12–15, 18–20 or 25–30. The table below shows which.',
      'Weight: pick one that makes you fail inside the rep range on set 1. Keep that weight for every set, '
        + 'even if the later sets fall short. Get as close as you can.',
      'Weeks 2–5, last set of each exercise, on 3–6 and 8–10 days: a drop set. Go to failure, drop the weight 20–30%, '
        + 'and go to failure again with no rest.',
      'Weeks 2–5, last set of each exercise, on 12–15, 18–20 and 25–30 days: a rest-pause. Go to failure, '
        + 'rack it for 10–20 seconds (about 15), and go to failure again.',
      'Bodyweight moves take the rest-pause on every day.',
      'Week 1 has no drop sets or rest-pauses. Jim suggests adding them from week 2 only if week 1 did not wipe you out.',
      'Crowded gym: straight sets are fine if supersets are not practical. Most pairs are built to share one station.',
      'Advanced lifters can skip one or both rest days and roll into the next week, and can repeat the five weeks once before switching programs.',
    ],
    why: [
      'Trained lifters have a shorter window of muscle-building after a workout, so hitting every muscle daily opens it more often.',
      'The study Jim cites: powerlifters who split the same weekly work over 6 sessions instead of 3 gained about twice the strength '
        + 'and about 10% more muscle in 12 weeks.',
      'Five weeks is meant to push you past what you can keep up, on purpose, then back off before it becomes overtraining. '
        + 'Nutrition is critical. Jim: if you will not take it seriously, skip this program.',
      'Full-body training and supersets push fat loss: supersets may burn about 35% more calories during and after the workout than straight sets.',
    ],
    facts: [
      ['Equipment', 'Commercial gym or well-equipped home gym. A separate resistance-band "At Home" version exists.'],
      ['Cardio', 'Optional: cardio between supersets, Tabata between superset pairs, or HIIT at the end.'],
      ['Nutrition', 'Dieting 101 or Intermittent Fasting for fat loss. Muscle-Building Nutrition Rules for size.'],
      ['Who it is for', 'Not beginners, and not anyone returning after months or years off. Jim suggests Beginner to Advanced first.'],
    ],
    gaps: [
      'The program does not say what weight to use when the reps change. The app estimates it from your last time on that lift '
        + 'and says so on the card. Set 1 is the real test.',
      'The program has no warm-up or cooldown of its own. The ones on Today are from your original plan.',
      'It does not tie workouts to weekdays, so the app serves the next workout whenever you show up.',
      'The reps you get after a rest-pause or a drop are not logged. A set is the weight and the reps to the first failure.',
    ],
    source: 'Jim Stoppani, PhD, jimstoppani.com: the Daily Grind overview article (gym version). '
      + 'The exercise lists are from the members\' area and are loaded from your own file.',
  },
};
