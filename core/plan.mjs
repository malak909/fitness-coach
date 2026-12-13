// The 8-week block, transcribed from "Tony's Fitness Coach — Prompt & Training Plan".
// Single source of truth for the app. Edit here to change the program.

export const BLOCK_WEEKS = 8;
export const SESSIONS_PER_WEEK = 6;
export const ATTENDANCE_TARGET = 40; // of 48

// load: how a weight call is phrased on the gym floor.
//   bar | db | machine | landmine | bw | band
// unit: reps | s | m
// perSide: target applies to each side
// main: counts toward the "main lifts +10%" week-8 goal

export const SESSIONS = {
  lowerA: {
    key: 'lowerA',
    name: 'Lower A',
    focus: 'squat focus',
    day: 'Mon',
    minutes: 75,
    cardio: { type: 'bike', label: '10 min easy bike', minutes: 10 },
    exercises: [
      {
        key: 'box_squat',
        name: 'Goblet or safety-bar box squat',
        sets: 4, repLow: 6, repHigh: 10,
        load: 'bar', unit: 'reps', main: true, region: 'lower',
        notes: 'Box keeps depth consistent and protects hips',
      },
      {
        key: 'db_rdl',
        name: 'Dumbbell Romanian deadlift',
        sets: 3, repLow: 8, repHigh: 12,
        load: 'db', unit: 'reps', region: 'lower',
        notes: 'Stop where the hamstrings stop, not the back',
      },
      {
        key: 'rfe_split_squat',
        name: 'Rear-foot elevated split squat',
        sets: 3, repLow: 8, repHigh: 10, perSide: true,
        load: 'db', unit: 'reps', region: 'lower',
        notes: 'Hold the bench for balance if needed',
      },
      {
        key: 'leg_curl',
        name: 'Lying or seated leg curl',
        sets: 3, repLow: 10, repHigh: 12,
        load: 'machine', unit: 'reps', region: 'lower',
      },
      {
        key: 'pallof',
        name: 'Pallof press',
        sets: 3, repLow: 10, repHigh: 10, perSide: true,
        load: 'machine', unit: 'reps', region: 'core',
        notes: 'Anti-rotation core',
      },
      {
        key: 'calf_raise',
        name: 'Calf raise',
        sets: 3, repLow: 12, repHigh: 15,
        load: 'machine', unit: 'reps', region: 'lower',
      },
    ],
  },

  upperA: {
    key: 'upperA',
    name: 'Upper A',
    focus: 'press focus',
    day: 'Tue',
    minutes: 85,
    cardio: { type: 'run', label: 'Run 1 — walk-run intervals', runSlot: 1 },
    exercises: [
      {
        key: 'landmine_press',
        name: 'Landmine press (half-kneeling)',
        sets: 4, repLow: 6, repHigh: 10, perSide: true,
        load: 'landmine', unit: 'reps', main: true, region: 'upper',
        notes: 'Shoulder-friendly substitute for overhead press',
      },
      {
        key: 'chest_supported_row',
        name: 'Chest-supported row',
        sets: 4, repLow: 8, repHigh: 12,
        load: 'machine', unit: 'reps', main: true, region: 'upper',
        notes: 'Takes the lower back out of rowing',
      },
      {
        key: 'db_incline_press',
        name: 'Neutral-grip DB incline press',
        sets: 3, repLow: 8, repHigh: 12,
        load: 'db', unit: 'reps', region: 'upper',
      },
      {
        key: 'lat_pulldown',
        name: 'Lat pulldown, neutral grip',
        sets: 3, repLow: 10, repHigh: 12,
        load: 'machine', unit: 'reps', region: 'upper',
      },
      {
        key: 'face_pull',
        name: 'Cable face pull',
        sets: 3, repLow: 12, repHigh: 15,
        load: 'machine', unit: 'reps', region: 'upper',
        notes: 'Shoulder health',
      },
      {
        key: 'lateral_raise',
        name: 'DB lateral raise',
        sets: 3, repLow: 12, repHigh: 15,
        load: 'db', unit: 'reps', region: 'upper',
        notes: 'Light, no swinging',
      },
      {
        key: 'triceps_pushdown',
        name: 'Cable triceps pushdown',
        sets: 2, repLow: 12, repHigh: 15,
        load: 'machine', unit: 'reps', region: 'upper',
      },
    ],
  },

  recovery: {
    key: 'recovery',
    name: 'Recovery and rehab',
    focus: 'circuit, 3 rounds',
    day: 'Wed',
    minutes: 70,
    circuit: true,
    rounds: 3,
    cardio: { type: 'zone2', label: '30–40 min Zone 2 bike or incline walk', minutes: 35 },
    checklist: [
      'McGill curl-up x5/side (10 s holds)',
      'Side plank 20–30 s/side',
      'Bird dog x8/side (5 s holds)',
      'Clamshells or banded lateral walks x12/side',
      'Prone Y-T-W raises x8 each',
      'Hip airplanes x5/side, holding a rack',
    ],
    circuitNote: 'Then 30–40 min Zone 2 (you can talk in full sentences, about 60–70% of max HR)',
    exercises: [],
  },

  lowerB: {
    key: 'lowerB',
    name: 'Lower B',
    focus: 'hinge focus',
    day: 'Thu',
    minutes: 85,
    cardio: { type: 'run', label: 'Run 2 — easy walk-run, shorter', runSlot: 2 },
    exercises: [
      {
        key: 'trap_bar_dl',
        name: 'Trap bar deadlift (high handles)',
        sets: 4, repLow: 5, repHigh: 8,
        load: 'bar', barWeight: 45, unit: 'reps', main: true, region: 'lower',
        notes: 'High handles cut back strain; swap to hip thrust if back is 4+',
        swapTo: 'hip_thrust',
      },
      {
        key: 'leg_press',
        name: 'Leg press',
        sets: 3, repLow: 10, repHigh: 12,
        // Plate-loaded, a peg each side (Tony's gym, 13 Dec 2026): the call
        // names the plates per side instead of a pin. The number logged is
        // the plates only — the sled's own weight is not in it.
        load: 'plate_machine', sides: 2, unit: 'reps', region: 'lower',
        notes: "Don't let the hips curl off the pad",
      },
      {
        key: 'hip_thrust',
        name: 'Barbell or machine hip thrust',
        sets: 3, repLow: 8, repHigh: 12,
        load: 'bar', unit: 'reps', region: 'lower',
      },
      {
        key: 'step_ups',
        name: 'Step-ups (knee-height box)',
        sets: 3, repLow: 8, repHigh: 8, perSide: true,
        load: 'db', unit: 'reps', region: 'lower',
      },
      {
        key: 'suitcase_carry',
        name: 'Suitcase carry',
        sets: 3, repLow: 40, repHigh: 40, perSide: true,
        load: 'db', unit: 'm', region: 'core',
        notes: 'Anti-lean core',
      },
      {
        key: 'copenhagen',
        name: 'Copenhagen plank, short lever',
        sets: 2, repLow: 15, repHigh: 20, perSide: true,
        load: 'bw', unit: 's', region: 'core',
        notes: 'Adductors and hip stability',
      },
    ],
  },

  upperB: {
    key: 'upperB',
    name: 'Upper B',
    focus: 'pull focus',
    day: 'Fri',
    minutes: 85,
    cardio: { type: 'row', label: 'AFT row intervals', rowIntervals: true },
    exercises: [
      {
        key: 'pullup',
        name: 'Neutral-grip pull-up (assisted if needed)',
        sets: 4, repLow: 5, repHigh: 10,
        load: 'bw', unit: 'reps', main: true, region: 'upper',
      },
      {
        key: 'db_bench',
        name: 'Flat DB bench, neutral grip',
        sets: 4, repLow: 8, repHigh: 12,
        load: 'db', unit: 'reps', main: true, region: 'upper',
      },
      {
        key: 'seated_cable_row',
        name: 'Seated cable row',
        sets: 3, repLow: 10, repHigh: 12,
        load: 'machine', unit: 'reps', region: 'upper',
      },
      {
        key: 'pushup_or_fly',
        name: 'Push-up or cable fly',
        sets: 3, repLow: 10, repHigh: 15,
        load: 'machine', unit: 'reps', region: 'upper',
      },
      {
        key: 'band_ext_rot',
        name: 'Band external rotation',
        sets: 3, repLow: 15, repHigh: 15, perSide: true,
        load: 'band', unit: 'reps', region: 'upper',
        notes: 'Rotator cuff',
      },
      {
        key: 'hammer_curl',
        name: 'DB hammer curl',
        sets: 2, repLow: 10, repHigh: 12,
        load: 'db', unit: 'reps', region: 'upper',
      },
      {
        key: 'farmer_carry',
        name: 'Farmer carry',
        sets: 3, repLow: 40, repHigh: 40,
        load: 'db', unit: 'm', region: 'core',
      },
    ],
  },

  mobility: {
    key: 'mobility',
    name: 'Full mobility flow',
    focus: '15–20 min, after the run',
    day: 'Sat',
    minutes: 70,
    circuit: true,
    rounds: 1,
    cardio: { type: 'run', label: 'Run 3 — longest easy walk-run', runSlot: 3 },
    checklist: [
      "World's greatest stretch x5/side",
      'Pigeon or figure-4 60 s/side',
      'Couch stretch 60 s/side',
      'Thread-the-needle x8/side',
      'Doorway pec stretch 45 s/side',
      "Child's pose with side reach 60 s",
    ],
    exercises: [],
  },

  off: {
    key: 'off',
    name: 'Off (church)',
    focus: 'rest',
    day: 'Sun',
    minutes: 0,
    rest: true,
    cardio: { type: 'walk', label: 'Optional easy walk' },
    exercises: [],
  },
};

// Weekday (0 = Sun) -> session key
export const WEEK_MAP = {
  0: 'off',
  1: 'lowerA',
  2: 'upperA',
  3: 'recovery',
  4: 'lowerB',
  5: 'upperB',
  6: 'mobility',
};

export const WARMUP = {
  title: 'Warm-up (every day, 10 min)',
  steps: [
    '3 min bike or row, easy',
    'Cat-cow x10, 90/90 hip switches x8/side, half-kneeling hip flexor stretch 30 s/side',
    'Dead bug x8/side, bird dog x8/side, glute bridge x12',
    'Band pull-aparts x15, wall slides x10, open books x8/side',
    '2 light ramp-up sets of the first lift',
  ],
};

export const COOLDOWN = {
  title: 'Cooldown (every day, 5 min)',
  text: 'Hamstring stretch, hip flexor stretch, figure-4, doorway pec stretch, 30–45 s each.',
};

// Return-to-run progression. Advance a week only if back and hips are <= 3/10
// the morning after every run; otherwise repeat the week.
export const RUN_PROGRESSION = [
  { week: 1, label: '1 (test)', run1: '8 x (1 min run / 2 min walk)', run2: '6 x (1 / 2)', run3: 'Longest pain-free easy run test' },
  { week: 2, label: '2', run1: '8 x (2 min run / 2 min walk)', run2: '6 x (2 / 2)', run3: '8 x (2 / 1.5)' },
  { week: 3, label: '3', run1: '6 x (3 min run / 1.5 min walk)', run2: '5 x (3 / 1.5)', run3: '6 x (4 / 1.5)' },
  { week: 4, label: '4', run1: '5 x (5 min run / 1 min walk)', run2: '4 x (4 / 1)', run3: '4 x (6 / 1)' },
  { week: 5, label: '5', run1: '3 x (8 min run / 1 min walk)', run2: '3 x (6 / 1)', run3: '2 x (12 / 1)' },
  { week: 6, label: '6', run1: '15 min continuous', run2: '2 x (8 / 1)', run3: '18–20 min continuous' },
  { week: 7, label: '7', run1: '18 min continuous', run2: '15 min continuous', run3: '20–25 min continuous' },
  { week: 8, label: '8 (deload + test)', run1: '15 min easy', run2: '2 x (8 / 1)', run3: '20 min run test' },
];

export const RUN_RULES = [
  'Pace: easy enough to talk in full sentences. On a treadmill, set a 1% incline.',
  'Surface: treadmill or the track first. Avoid cobblestones and hills until week 4.',
  'Shoes: if your current pair has more than about 500 miles on it, replace it before week 1.',
  'If the profile restricts running, do the same intervals on the bike or elliptical.',
];

// AFT row after Upper B: 5 min easy, then 4-6 x 500 m at goal 5K pace,
// 2 min easy between. Add one rep every two weeks.
export function rowIntervals(week) {
  const reps = Math.min(6, 4 + Math.floor((Math.max(1, week) - 1) / 2));
  return {
    warmup: '5 min easy',
    reps,
    distance: 500,
    rest: '2 min easy between',
    label: `5 min easy, then ${reps} x 500 m at goal 5K pace, 2 min easy between`,
  };
}

export const BLOCK_PHASES = [
  { weeks: '1', focus: 'Test baselines, find working weights, learn the movements', effort: 'RPE 7' },
  { weeks: '2–7', focus: 'Double progression: add reps, then weight', effort: 'RPE 7–8, last set up to 9' },
  { weeks: '8', focus: 'Deload (same weights, ~40% fewer sets) and retest', effort: 'RPE 6, tests at RPE 8' },
];

export const TESTS = [
  { key: 'row_5k', name: '5,000 m row time', unit: 'mm:ss', lowerIsBetter: true },
  { key: 'longest_run', name: 'Longest pain-free easy run', unit: 'min', lowerIsBetter: false },
  { key: 'bodyweight', name: 'Bodyweight', unit: 'lb', lowerIsBetter: true },
  { key: 'waist', name: 'Waist', unit: 'in', lowerIsBetter: true },
  { key: 'plank', name: 'Plank hold', unit: 's', lowerIsBetter: false },
  { key: 'reps_box_squat', name: 'Reps at fixed weight — goblet/box squat', unit: 'reps', lowerIsBetter: false },
  { key: 'reps_trap_bar_dl', name: 'Reps at fixed weight — trap bar deadlift', unit: 'reps', lowerIsBetter: false },
  { key: 'reps_landmine_press', name: 'Reps at fixed weight — landmine press', unit: 'reps', lowerIsBetter: false },
  { key: 'reps_pullup', name: 'Reps at fixed weight — pull-up', unit: 'reps', lowerIsBetter: false },
];

export const TESTS_NOTE = 'No 1-rep maxes.';

export const WEEK8_GOALS = [
  { key: 'pain', name: 'Pain', target: 'Back, hip, shoulder average 2/10 or less; no 6+ flare' },
  { key: 'attendance', name: 'Attendance', target: '40 of 48 sessions or more' },
  { key: 'running', name: 'Running', target: '20 min continuous, easy, next-day pain 3 or less' },
  { key: 'row', name: 'Row', target: '5K faster than week 1' },
  { key: 'strength', name: 'Strength', target: "Main lifts' working weight up 10% vs. week 1" },
  { key: 'cut', name: 'Cut', target: 'Down 4–8 lb and 1" or more off the waist, strength holding' },
  { key: 'mobility', name: 'Mobility', target: 'Done 5 or more days a week' },
];

export const GOALS_VERDICT =
  'Hit 5 of 7 and the next block progresses with more run volume and heavier loads. ' +
  'Miss pain or attendance and the next block changes exercises, not load.';

export const SESSION_RULES = [
  'Every lift starts at RPE 7 in week 1, which means about 3 reps left in the tank.',
  'Rest is 2–3 min on main lifts and 60–90 s on accessories.',
  'If a day gets cut short, keep the warm-up and the first two lifts and drop the cardio.',
  'Saturday can move to Sunday.',
];

export const PAIN_SCALE = [
  { range: '0–3', action: 'OK, continue', level: 'ok' },
  { range: '4–5', action: 'Modify: less load or range, or swap the exercise', level: 'warn' },
  { range: '6+', action: 'Stop that movement. Sharp, radiating, numbness or tingling — get it checked.', level: 'stop' },
];

// Every exercise in the block, keyed, for lookups.
export const ALL_EXERCISES = Object.fromEntries(
  Object.values(SESSIONS).flatMap((s) => s.exercises.map((e) => [e.key, { ...e, sessionKey: s.key }])),
);

export const MAIN_LIFTS = Object.values(ALL_EXERCISES).filter((e) => e.main).map((e) => e.key);

export function sessionForDate(date) {
  return SESSIONS[WEEK_MAP[date.getDay()]];
}

export function weekOf(startDateISO, dateISO) {
  const start = new Date(startDateISO + 'T00:00:00');
  const d = new Date(dateISO + 'T00:00:00');
  const days = Math.floor((d - start) / 86400000);
  if (days < 0) return 0;
  return Math.min(BLOCK_WEEKS, Math.floor(days / 7) + 1);
}

// Week 8 is a deload: same weights, ~40% fewer sets.
export function setsForWeek(exercise, week) {
  if (week === BLOCK_WEEKS) return Math.max(1, Math.ceil(exercise.sets * 0.6));
  return exercise.sets;
}

export function targetRpeForWeek(week) {
  if (week <= 1) return 7;
  if (week === BLOCK_WEEKS) return 6;
  return 8;
}
