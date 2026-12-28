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
      P('Calves', 'Seated calf raise, toes turned out', 'Seated calf raise, toes straight', 'plate_machine', { sides: 2 }),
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
      // On the leg press, which takes plates on a peg each side.
      P('Calves', 'Leg press calf raise, toes turned out', 'Leg press calf raise, toes straight', 'plate_machine', { sides: 2 }),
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
      P('Calves', 'Seated calf raise, toes turned in', 'Seated calf raise, toes straight', 'plate_machine', { sides: 2 }),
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

// ------------------------------------------------------------- why the drop
//
// The article gives the principle and two examples: B is "a more
// biomechanically advantageous position" of the same movement, so the muscle
// keeps working at the same weight after A has failed (rope pressdown to a
// straight bar lets the shoulders and chest assist; lateral raises to upright
// rows with the same dumbbells). It does not explain each pairing. The lines
// below are that principle applied to every pair, written for reading between
// sets — the coaching rationale, not Jim's own words.

const CALVES_WHY = 'Turning your toes in or out shifts the load to one side of the calf. '
  + 'Pointing them straight spreads it across the whole muscle, so the same weight keeps moving.';
const FOREARM_SUPPORTED_WHY = 'Standing or behind your back, the wrist works with no support through a short, awkward range. '
  + 'Resting your forearms steadies the weight and gives full range, so you can keep curling.';

const WHY = {
  // Workout 1
  '1_Chest': 'Reverse grip puts the upper chest to work with your triceps at a disadvantage. '
    + 'A normal grip lets your front delts and triceps help, so the same dumbbells go up again.',
  '1_Back': 'Overhand leaves the lats doing most of the pull. Underhand brings your biceps in as a strong helper, so the lats keep working after the overhand grip gives out.',
  '1_Legs': 'The Romanian deadlift keeps your knees nearly straight so the hamstrings do the work. '
    + 'The deadlift lets the knees bend and the quads and glutes join in.',
  '1_Shoulders': 'The Arnold press rotates through a longer path that keeps the front delts loaded. '
    + 'A straight press is shorter and stronger.',
  '1_Traps': 'Behind your back is the harder, shorter shrug. With the bar in front you get better leverage and can keep shrugging.',
  '1_Calves': CALVES_WHY,
  '1_Triceps': 'The rope makes the triceps work alone. The straight bar lets your shoulders and chest assist — this is the article\'s own example.',
  '1_Biceps': 'Palms down puts the biceps at a weak angle, so the forearms and brachialis carry it. Turning palms up lets the biceps pull at full strength.',
  '1_Forearms': FOREARM_SUPPORTED_WHY,
  '1_Abs': 'The reverse crunch lifts your legs with the lower abs. The regular crunch moves only your upper body, which is easier.',
  // Workout 2
  '2_Chest': 'The low pulley works the upper chest at its weakest angle. The high pulley pulls down and across, where the chest is strongest.',
  '2_Back': 'The rope lets your hands travel past your hips for a longer, harder lat squeeze. The straight bar stops shorter, so the same stack is easier.',
  '2_Legs': 'The front squat keeps you upright and puts the load on the quads. The back squat lets your hips and glutes share it, so you are stronger.',
  '2_Shoulders': 'Rear delts are the smallest part of the shoulder. The lateral raise hands the work to the bigger side delts.',
  '2_Traps': 'Leaning forward makes the middle traps work at a weak angle. Standing up for the behind-the-back shrug lets the stronger upper traps take over.',
  '2_Calves': CALVES_WHY,
  '2_Triceps': 'The kickback is hardest with your arm locked out parallel to the floor. Lying extensions put the triceps in a stronger, stretched position.',
  '2_Biceps': 'The incline stretches the biceps and stops any swing. Standing gives a shorter, stronger curl.',
  '2_Forearms': FOREARM_SUPPORTED_WHY,
  '2_Abs': 'Hanging, you also hold your bodyweight and fight the swing. Lying on the floor takes grip and balance out of it.',
  // Workout 3
  '3_Chest': 'Flyes keep your arms long, the weakest lever for the chest. A press bends the elbows and lets the triceps help.',
  '3_Back': 'Standing, you have to brace your whole body to pull. Sitting locks you in so the lats can keep going.',
  '3_Legs': 'Step-ups load one leg at a time and need balance. The box squat uses both legs together.',
  '3_Shoulders': 'The upright row makes the side delts work alone. Pressing overhead brings in the front delts and triceps.',
  '3_Traps': 'The straight-arm pushdown works the lower traps by pulling your shoulders down. The shrug flips to the upper traps, which are far stronger.',
  '3_Calves': CALVES_WHY,
  '3_Triceps': 'The pressdown tires the outer heads. Going overhead stretches the long head, where it is strongest, so it still has work left.',
  '3_Biceps': 'The concentration curl locks your arm and takes away every bit of help. The behind-the-back curl stretches the biceps where they are strongest.',
  '3_Forearms': FOREARM_SUPPORTED_WHY,
  '3_Abs': 'The decline makes you lift against more of your body. Flat is easier, so you keep going.',
  // Workout 4
  '4_Chest': 'Incline flyes target the upper chest, the weaker part. Flat flyes use the whole chest.',
  '4_Back': 'Chest on the bench takes your legs and lower back out of the pull. The standard row lets you brace and use more of your body.',
  '4_Legs': 'Lunges hit one leg at a time and need balance. The Romanian deadlift uses both legs at once.',
  '4_Shoulders': 'Lateral raises isolate the side delts with long arms. The upright row bends the elbows and brings in the traps — the article\'s own second example.',
  '4_Traps': 'The behind-the-back row works the upper traps at an awkward angle. Lying face-down on the incline supports your chest so you can keep shrugging.',
  '4_Calves': CALVES_WHY,
  '4_Triceps': 'Extensions make the triceps work alone. The close-grip bench lets your chest and shoulders press with them.',
  '4_Biceps': 'Hammer curls lean on the brachialis and forearm. Alternating curls turn the palm up for the biceps, and each arm rests while the other works.',
  '4_Forearms': FOREARM_SUPPORTED_WHY,
  '4_Abs': 'Holding the weight overhead makes your body a long lever. Pulling it to your chest shortens it, so the same plate is easier.',
  // Workout 5
  '5_Chest': 'Reverse grip hits the upper chest with your triceps at a disadvantage. A normal grip lets the whole chest, shoulders and triceps press together.',
  '5_Back': 'A wide overhand grip works the upper back. Underhand brings in the biceps and lats for a stronger pull.',
  '5_Legs': 'The hack squat, bar behind your legs, is mostly quads. The deadlift adds your hips and back, so the same bar moves again.',
  '5_Shoulders': 'Bent over, the small rear delts do the work. Standing up hands it to the bigger side delts.',
  '5_Traps': 'Behind your back is the shorter, harder shrug. At your sides you can shrug higher with better leverage.',
  '5_Calves': CALVES_WHY,
  '5_Triceps': 'An underhand grip makes the triceps work at a weak angle. A normal overhand grip is stronger.',
  '5_Biceps': 'Face-down on the incline, your arms hang in front and the biceps work short. Flipping onto your back stretches them, where they are stronger.',
  '5_Forearms': FOREARM_SUPPORTED_WHY,
  '5_Abs': 'Pushing your hips straight up is the hardest way to move your lower body. The reverse crunch curls your knees in, which is easier.',
};

for (const w of FFE_WORKOUTS) {
  for (const p of w.pairs) p.why = WHY[`${w.n}_${p.muscle}`] ?? null;
}

export const FFE_WHY_NOTE =
  'The article gives the principle — the second move is an easier, stronger position of the same movement, '
  + 'so the same weight keeps going — and two examples. The "why the 2nd move works" lines apply that principle to each pair; '
  + 'they are coaching notes, not Jim\'s own words.';

// After the most recent finished workout, the next in the 1-5 cycle. Works
// when workouts are done out of order, which the picker on Today allows.
export function nextAfter(lastN) {
  return lastN >= 1 && lastN <= 5 ? (lastN % 5) + 1 : 1;
}
