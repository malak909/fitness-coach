// Jim Stoppani's "Full, Fast, Extended" method, transcribed from the PDF copy
// of the free article (JimStoppani.com, updated March 2, 2022).
//
// The model is nothing like the 8-week block in plan.mjs, which is why this is
// a separate program file rather than more entries in that one:
//
//   - Five full-body workouts, meant to run on consecutive days.
//   - Each workout hits ten muscle groups in a fixed order, one EXTENDED SET
//     pairing per muscle: exercise A with a weight that fails at 12-15 reps,
//     then exercise B — an easier version of the same movement — with the SAME
//     weight, no rest, to failure again.
//   - Two extended sets per muscle. A third is optional; Jim stops at two
//     because every muscle gets hit five days running.
//   - Rest 60 seconds maximum between extended sets.
//
// The article does not say what to do on days 6-7 or how many weeks to run it.
// Nothing here invents an answer: the app simply serves the next workout in
// the 1-5 cycle whenever you show up, so missed days shift the cycle instead
// of breaking it.
//
// `load` uses the same vocabulary as plan.mjs, so the equipment profile and
// every loading call work unchanged: bar | db | machine | bw | plain.

export const FFE_RULES = {
  repLow: 12,
  repHigh: 15,
  extendedSets: 2,
  optionalThird: true,
  restSeconds: 60,
  order: ['Chest', 'Back', 'Legs', 'Shoulders', 'Traps', 'Calves', 'Triceps', 'Biceps', 'Forearms', 'Abs'],
  how: [
    'Pick a weight that gets you 12–15 reps on the first exercise. Take it to failure.',
    'Without changing the weight, switch to the second exercise and rep to failure again. That is one extended set.',
    'Rest no more than 60 seconds, then repeat. Two extended sets per muscle group.',
    'A third extended set is optional.',
    'The exercises are a guide — swap in comparable moves and you get the same effect.',
  ],
  source: 'Jim Stoppani, PhD — jimstoppani.com, "Full, Fast, Extended Method", updated March 2, 2022',
};

// One pairing: same weight for a and b, so progression state lives on the PAIR
// (keyed w<N>_<muscle>), not on either exercise alone.
const P = (muscle, aName, bName, load, extra = {}) => ({
  muscle,
  load,
  a: { name: aName },
  b: { name: bName },
  ...extra,
});

// `caution` marks the pairs that load the spine hard. The pain rails from the
// old block (4-5 modify, 6+ stop) apply to every set logged in this app, and
// these are the lifts where they earn their keep.
const SPINE = 'Loads the spine. Pain rules apply: 4–5 lighten or swap, 6+ stop.';

export const FFE_WORKOUTS = [
  {
    n: 1,
    pairs: [
      P('Chest', 'Reverse-grip dumbbell bench press', 'Dumbbell bench press', 'db'),
      P('Back', 'Overhand pulldown', 'Underhand pulldown', 'machine'),
      P('Legs', 'Romanian deadlift', 'Deadlift', 'bar', { caution: SPINE }),
      P('Shoulders', 'Standing Arnold press', 'Standing dumbbell shoulder press', 'db'),
      P('Traps', 'Behind-back barbell shrug', 'Barbell shrug', 'bar'),
      P('Calves', 'Standing calf raise, toes turned in', 'Standing calf raise, toes forward', 'machine'),
      P('Triceps', 'Rope triceps pressdown', 'Straight-bar triceps pressdown', 'machine'),
      P('Biceps', 'Cable reverse curl', 'Cable curl', 'machine'),
      P('Forearms', 'Standing dumbbell wrist curl', 'Dumbbell wrist curl', 'db'),
      P('Abs', 'Reverse crunch', 'Crunch', 'bw'),
    ],
  },
  {
    n: 2,
    pairs: [
      P('Chest', 'Low-pulley cable crossover', 'High-pulley cable crossover', 'machine'),
      P('Back', 'Rope straight-arm pulldown', 'Straight-bar straight-arm pulldown', 'machine'),
      P('Legs', 'Front squat', 'Back squat', 'bar', { caution: SPINE }),
      P('Shoulders', 'Cable rear delt flye', 'Cable lateral raise', 'machine'),
      P('Traps', 'Cable prone shrug', 'Cable behind-back shrug', 'machine'),
      P('Calves', 'Seated calf raise, toes turned out', 'Seated calf raise, toes straight', 'machine'),
      P('Triceps', 'Prone dumbbell kickback', 'Dumbbell lying triceps extension', 'db'),
      P('Biceps', 'Incline dumbbell curl', 'Standing dumbbell curl', 'db'),
      P('Forearms', 'Standing barbell reverse wrist curl', 'Barbell reverse wrist curl', 'bar'),
      P('Abs', 'Hanging leg raise', 'Lying leg raise', 'bw'),
    ],
  },
  {
    n: 3,
    pairs: [
      P('Chest', 'Cable crossover', 'Reverse-grip cable chest press', 'machine'),
      P('Back', 'Standing pulldown', 'Pulldown', 'machine'),
      P('Legs', 'Cable step-up', 'Cable squat on box', 'machine'),
      P('Shoulders', 'Dumbbell upright row', 'Dumbbell standing shoulder press', 'db'),
      P('Traps', 'Straight-arm pushdown', 'Cable shrug', 'machine'),
      P('Calves', 'Leg press calf raise, toes turned out', 'Leg press calf raise, toes straight', 'machine'),
      P('Triceps', 'Rope triceps pressdown', 'Rope overhead triceps extension', 'machine'),
      P('Biceps', 'Cable concentration curl', 'Behind-back cable curl', 'machine'),
      P('Forearms', 'Barbell behind-back wrist curl', 'Barbell wrist curl', 'bar'),
      P('Abs', 'Decline crunch', 'Crunch', 'bw'),
    ],
  },
  {
    n: 4,
    pairs: [
      P('Chest', 'Incline dumbbell flye', 'Dumbbell flye', 'db'),
      P('Back', 'Incline dumbbell row', 'Dumbbell row', 'db'),
      P('Legs', 'Walking lunge', 'Romanian deadlift', 'db', { caution: SPINE }),
      P('Shoulders', 'Dumbbell lateral raise', 'Dumbbell upright row', 'db'),
      P('Traps', 'Behind-back dumbbell upright row', 'Dumbbell prone incline shrug', 'db'),
      P('Calves', 'Standing calf raise, toes turned out', 'Standing calf raise, toes forward', 'machine'),
      P('Triceps', 'Lying triceps extension', 'Close-grip bench press', 'bar'),
      P('Biceps', 'Dumbbell hammer curl', 'Alternating dumbbell curl', 'db'),
      P('Forearms', 'Dumbbell behind-back wrist curl', 'Dumbbell wrist curl', 'db'),
      P('Abs', 'Overhead weighted crunch', 'Weighted crunch', 'plain'),
    ],
  },
  {
    n: 5,
    pairs: [
      P('Chest', 'Reverse-grip bench press', 'Bench press', 'bar'),
      P('Back', 'Bent-over barbell row, wide overhand grip', 'Underhand barbell row', 'bar', { caution: SPINE }),
      P('Legs', 'Barbell hack squat', 'Deadlift', 'bar', { caution: SPINE }),
      P('Shoulders', 'Bent-over dumbbell lateral raise', 'Dumbbell lateral raise', 'db'),
      P('Traps', 'Dumbbell behind-back shrug', 'Dumbbell shrug', 'db'),
      P('Calves', 'Seated calf raise, toes turned in', 'Seated calf raise, toes straight', 'machine'),
      P('Triceps', 'Reverse-grip triceps pressdown', 'Triceps pressdown', 'machine'),
      P('Biceps', 'Prone incline dumbbell curl', 'Incline dumbbell curl', 'db'),
      P('Forearms', 'Standing barbell reverse wrist curl', 'Barbell reverse wrist curl', 'bar'),
      P('Abs', 'Hip thrust', 'Reverse crunch', 'bw'),
    ],
  },
];

/** Stable key for one pairing: progression state and set logs hang off this. */
export const pairKey = (workoutN, muscle) => `ffe_w${workoutN}_${muscle.toLowerCase()}`;

/** Find a pair by its key. */
export function pairByKey(key) {
  const m = /^ffe_w(\d)_([a-z]+)$/.exec(key);
  if (!m) return null;
  const w = FFE_WORKOUTS.find((x) => x.n === Number(m[1]));
  const pair = w?.pairs.find((p) => p.muscle.toLowerCase() === m[2]);
  return pair ? { workout: w.n, ...pair, key } : null;
}

/**
 * Which workout is next: the one after the last COMPLETED workout, cycling
 * 1 -> 2 -> 3 -> 4 -> 5 -> 1.
 *
 * The article says five consecutive days and nothing about days 6-7, so the
 * app deliberately does not tie workouts to weekdays: show up, get the next
 * one in the cycle. A missed Tuesday moves everything back a day instead of
 * punching a hole in the week.
 */
export function nextWorkoutN(completedCount) {
  return (Math.max(0, completedCount) % 5) + 1;
}
