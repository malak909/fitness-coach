// Jim Stoppani's "Shortcut to Shred": the rules of the program, from the free
// overview article on jimstoppani.com.
//
// The exercise lists are NOT here. Which lifts make up each day comes from the
// paid members' area, and this code is public, so they are read from a file on
// your own device instead (see core/rx-lists.mjs). Everything in this file is
// the method, which the free article gives:
//
//   - Six weeks, six workouts a week, in two three-week phases.
//   - A three-day split done twice a week. Days 1 and 4: chest, triceps, abs.
//     Days 2 and 5: shoulders, legs, calves. Days 3 and 6: back, traps,
//     biceps, forearms. Days 1-3 are mostly the big lifts and get HEAVIER each
//     week (9-11, then 6-8, then 2-5 reps); days 4-6 are mostly single-joint
//     moves and get LIGHTER (12-15, then 16-20, then 21-30).
//   - Weeks 4-6 repeat the rep scheme with mostly different exercises.
//   - Straight sets, not supersets. After EVERY set, one minute of cardio
//     ("cardioacceleration"), then straight into the next set.
//   - The last set of each exercise: to failure, run in place 15-20 seconds,
//     to failure again, then drop the weight 20-30% and go once more.
//     Bodyweight or very light moves do two of the run-in-place pauses instead.
//
// A list file gives every day in full (lift, sets, reps), in the order the
// program has them, rather than "phase 1, with exceptions": the order, the set
// counts and the odd rep ranges on a few accessory moves ARE the program.
//
// What the article does not say, and so is not invented here: what the seventh
// day is, and what weight to start with when the reps change. core/rx-engine.mjs
// estimates the weight from your last time on the lift and says so.

import { badLists, liftRef, setCount, repRange, noRepeats, cleanNotes, cleanGaps } from './rx-lists.mjs';

export const SHRED_FOCUS = {
  1: 'Chest, triceps, abs',
  2: 'Shoulders, legs, calves',
  3: 'Back, traps, biceps, forearms',
};
/** The body parts for a day: days 4-6 repeat days 1-3. */
export const shredFocus = (day) => SHRED_FOCUS[((day - 1) % 3) + 1];

/** The headline rep range by week: [days 1-3, days 4-6]. */
export const SHRED_SCHEME = [
  ['9-11', '12-15'],
  ['6-8', '16-20'],
  ['2-5', '21-30'],
  ['9-11', '12-15'],
  ['6-8', '16-20'],
  ['2-5', '21-30'],
];

/**
 * Check the Shortcut to Shred part of a list file and put it in the shape the
 * engine reads:
 *   { days: [{ week, day, rows: [{ lift, as, sets, reps, repLow, repHigh }] }], notes, gaps }
 * All 36 days, each a list of rows [lift, sets, "9-11"] or [lift, sets, "9-11", name as written].
 */
function readLists(data) {
  if (!data || !Array.isArray(data.days)) throw badLists('Shortcut to Shred: the file has no list of days.');
  const days = [];
  for (let week = 1; week <= 6; week++) {
    for (let day = 1; day <= 6; day++) {
      const d = data.days.find((x) => Number(x?.week) === week && Number(x?.day) === day);
      if (!d || !Array.isArray(d.rows) || !d.rows.length) throw badLists(`Shortcut to Shred: week ${week}, day ${day} is missing or empty.`);
      const rows = d.rows.map((r, i) => {
        const where = `Shortcut to Shred, week ${week}, day ${day}, exercise ${i + 1}`;
        if (!Array.isArray(r) || r.length < 3) throw badLists(`${where}: a row is a lift, its sets and its reps.`);
        const ref = liftRef(r[3] ? [r[0], r[3]] : r[0], where);
        return { ...ref, sets: setCount(r[1], where), ...repRange(r[2], where) };
      });
      noRepeats(rows.map((r) => r.lift), `Shortcut to Shred, week ${week}, day ${day}`);
      days.push({ week, day, rows });
    }
  }
  return { days, notes: cleanNotes(data.notes), gaps: cleanGaps(data.gaps) };
}

const dayOf = (lists, week, day) => lists?.days?.find((d) => d.week === week && d.day === day) ?? null;

/** One day as the cards to do, in the program's order. */
function slots(lists, week, day) {
  const d = dayOf(lists, week, day);
  if (!d) return [];
  return d.rows.map((r) => ({
    lift: r.lift, as: r.as, note: lists.notes?.[r.lift] ?? null,
    sets: r.sets, repLow: r.repLow, repHigh: r.repHigh,
    // Every exercise, every week: the last set is the long one.
    tech: 'shred',
    group: null, pos: null,
  }));
}

/** What kind of day this is, for the top bar and the day card. */
function headline(week, day) {
  const range = SHRED_SCHEME[week - 1]?.[day <= 3 ? 0 : 1] ?? '';
  return {
    reps: range.replace('-', '–'),
    tech: 'shred',
    techLabel: 'cardio after every set',
    focus: shredFocus(day),
    phase: week <= 3 ? 1 : 2,
    heavy: day <= 3,
  };
}

/** How today works, in the order you need it. */
function method(week, day, lists) {
  const h = headline(week, day);
  const d = dayOf(lists, week, day);
  const odd = d ? d.rows.some((r) => r.reps.replace('-', '–') !== h.reps) : false;
  return [
    `${h.focus}. ${h.reps} reps today${odd ? ' (a few moves differ: each card says its own)' : ''}.`,
    'After every set: 1 minute of cardio, then straight into the next set. Running in place, jump rope, '
      + 'jumping jacks, step-ups, kettlebell swings or a cardio machine all count.',
    `Weight: pick one that makes you fail inside the rep range. ${h.heavy
      ? 'Days 1–3 get heavier each week.'
      : 'Days 4–6 get lighter each week as the reps go up.'}`,
    'Last set of each exercise: go to failure, run in place 15–20 seconds, go to failure again, then drop the weight '
      + '20–30% and go to failure once more. Each card names the weight to drop to.',
    'Bodyweight or very light moves: no drop. Run in place 15–20 seconds and go again, twice.',
  ];
}

/** What to say when a week's last workout is finished. */
function weekDone(week) {
  return week >= 6
    ? 'All six weeks are done.'
    : `Week ${week} is done: all six workouts.${week === 3 ? ' Week 4 starts phase 2, with mostly different exercises.' : ''}`;
}

export const SHRED = {
  id: 'shred',
  name: 'Shortcut to Shred',
  author: 'Jim Stoppani',
  prefix: 'shred_',
  weeks: 6,
  perWeek: 6,
  unit: 'Day',
  supersets: false,
  readLists,
  slots,
  headline,
  method,
  weekDone,
  // After a set that is not the last one.
  between: () => 'One minute of cardio, then the next set.',
  plan: {
    tagline: '6 weeks · 6 workouts a week · cardio between sets',
    how: [
      'Six weeks, in two three-week phases. Six workouts a week.',
      'A three-day split, done twice a week. Days 1 and 4: chest, triceps, abs. Days 2 and 5: shoulders, legs, calves. '
        + 'Days 3 and 6: back, traps, biceps, forearms.',
      'Days 1–3 are mainly the big multi-joint lifts (presses, rows, squats) and get heavier each week: 9–11 reps, then 6–8, then 2–5.',
      'Days 4–6 are mainly single-joint moves (flyes, raises, extensions, pulldowns) and get lighter each week: 12–15 reps, then 16–20, then 21–30.',
      'Weeks 4–6 repeat the rep scheme with mostly different exercises. The key strength lifts stay.',
      'After every working set: 1 minute of cardio, then straight into the next set. Use lower-body or full-body moves you can '
        + 'push hard for a minute: running in place, jump rope, jumping jacks, step-ups, kettlebell swings or a cardio machine.',
      'Last set of each exercise: take it to failure, rack it, run in place 15–20 seconds, rep out to failure again, '
        + 'then drop the weight 20–30% and rep out to failure once more.',
      'Bodyweight or very light moves: instead of the drop, do two of those pauses. Run in place 15–20 seconds, rep out, and repeat once.',
      'Weight: pick a load that makes you fail inside the rep range.',
      'A few accessory moves use a slightly different rep range in some weeks. Each card shows its own.',
    ],
    why: [],
    facts: [
      ['Equipment', 'Commercial gym or well-equipped home gym.'],
      ['Rest', 'There is none in the usual sense: the minute of cardio is the rest between sets.'],
      ['Meal plan', 'Shortcut to Shred Diet, Dieting 101, or Intermittent Fasting.'],
      ['Who it is for', 'Not beginners, and not anyone returning after months or years off. Jim suggests Beginner to Advanced first.'],
    ],
    gaps: [
      'The program does not say what weight to use when the reps change. The app estimates it from your last time on that lift '
        + 'and says so on the card. Set 1 is the real test.',
      'It has no warm-up or cooldown of its own. The ones on Today are from your original plan.',
      'It says six workouts a week and nothing about the seventh day, so the app serves the next workout whenever you show up.',
      'The cardio minutes are not logged, and neither are the reps you get after a pause or a drop. '
        + 'A set is the weight and the reps to the first failure.',
    ],
    source: 'Jim Stoppani, PhD, jimstoppani.com: the Shortcut to Shred overview article. '
      + 'The exercise lists are from the members\' area and are loaded from your own file.',
  },
};
