// Lifts you can add to a session, or swap in when the plan's choice is not
// available or does not feel right that day.
//
// The 8-week block in plan.mjs is still the program. This is the rest of the
// gym, so that "the rack is taken" or "I want to bench today" is a thirty-second
// substitution the app keeps progressing, rather than a reason to stop logging.
//
// Every entry carries the same fields a plan exercise does, because everything
// downstream — prescribe, decide, the plate maths — reads them identically.
// `cautions` is shown when the lift is picked: the block avoided some of these
// deliberately, and swapping one in should be an informed choice, not a trap.

export const LIBRARY = {
  // ---------------------------------------------------------------- press
  bb_bench: {
    key: 'bb_bench', name: 'Barbell bench press',
    sets: 3, repLow: 5, repHigh: 8,
    load: 'bar', unit: 'reps', main: true, region: 'upper',
    cautions: 'Flat barbell bench is the most shoulder-demanding press here. '
      + 'Your block uses neutral-grip dumbbells for a reason — watch the shoulder score.',
  },
  bb_incline_bench: {
    key: 'bb_incline_bench', name: 'Barbell incline bench press',
    sets: 3, repLow: 6, repHigh: 10,
    load: 'bar', unit: 'reps', main: true, region: 'upper',
  },
  db_flat_bench: {
    key: 'db_flat_bench', name: 'Flat dumbbell bench press',
    sets: 3, repLow: 8, repHigh: 12,
    load: 'db', unit: 'reps', region: 'upper',
  },
  ohp: {
    key: 'ohp', name: 'Standing overhead press',
    sets: 3, repLow: 5, repHigh: 8,
    load: 'bar', unit: 'reps', main: true, region: 'upper',
    cautions: 'Overhead with a straight bar was left out of your block on purpose. '
      + 'Stop at the first shoulder twinge.',
  },
  machine_chest_press: {
    key: 'machine_chest_press', name: 'Hammer Strength chest press',
    sets: 3, repLow: 8, repHigh: 12,
    load: 'plate_machine', sides: 2, unit: 'reps', region: 'upper',
  },
  dips: {
    key: 'dips', name: 'Dip (assisted if needed)',
    sets: 3, repLow: 5, repHigh: 10,
    load: 'bw', unit: 'reps', region: 'upper',
    cautions: 'Deep dips load the front of the shoulder hard. Keep the range short.',
  },
  close_grip_bench: {
    key: 'close_grip_bench', name: 'Close-grip bench press',
    sets: 3, repLow: 6, repHigh: 10,
    load: 'bar', unit: 'reps', region: 'upper',
  },

  // ----------------------------------------------------------------- pull
  bb_row: {
    key: 'bb_row', name: 'Barbell bent-over row',
    sets: 3, repLow: 6, repHigh: 10,
    load: 'bar', unit: 'reps', region: 'upper',
    cautions: 'Bent-over rowing puts the low back under load for every rep. '
      + 'Chest-supported is the safer swap if the back is talking.',
  },
  db_row: {
    key: 'db_row', name: 'Single-arm dumbbell row',
    sets: 3, repLow: 8, repHigh: 12, perSide: true,
    load: 'db', unit: 'reps', region: 'upper',
  },
  chinup: {
    key: 'chinup', name: 'Chin-up (assisted if needed)',
    sets: 3, repLow: 5, repHigh: 10,
    load: 'bw', unit: 'reps', region: 'upper',
  },
  straight_arm_pulldown: {
    key: 'straight_arm_pulldown', name: 'Straight-arm pulldown',
    sets: 3, repLow: 12, repHigh: 15,
    load: 'machine', unit: 'reps', region: 'upper',
  },
  shrug: {
    key: 'shrug', name: 'Dumbbell shrug',
    sets: 3, repLow: 10, repHigh: 15,
    load: 'db', unit: 'reps', region: 'upper',
  },
  rear_delt_fly: {
    key: 'rear_delt_fly', name: 'Rear-delt fly',
    sets: 3, repLow: 12, repHigh: 15,
    load: 'db', unit: 'reps', region: 'upper',
  },

  // ---------------------------------------------------------------- lower
  back_squat: {
    key: 'back_squat', name: 'Barbell back squat',
    sets: 3, repLow: 5, repHigh: 8,
    load: 'bar', unit: 'reps', main: true, region: 'lower',
    cautions: 'Your block uses a box squat to keep depth honest and spare the hips. '
      + 'Free squatting removes that guardrail.',
  },
  front_squat: {
    key: 'front_squat', name: 'Barbell front squat',
    sets: 3, repLow: 5, repHigh: 8,
    load: 'bar', unit: 'reps', main: true, region: 'lower',
  },
  conventional_dl: {
    key: 'conventional_dl', name: 'Conventional deadlift',
    sets: 3, repLow: 3, repHigh: 6,
    load: 'bar', unit: 'reps', main: true, region: 'lower',
    cautions: 'The block deliberately uses a trap bar with high handles instead — '
      + 'far less low-back shear. Think hard before swapping this in.',
  },
  bb_rdl: {
    key: 'bb_rdl', name: 'Barbell Romanian deadlift',
    sets: 3, repLow: 6, repHigh: 10,
    load: 'bar', unit: 'reps', region: 'lower',
  },
  goblet_squat: {
    key: 'goblet_squat', name: 'Goblet squat',
    sets: 3, repLow: 8, repHigh: 12,
    load: 'db', unit: 'reps', region: 'lower',
  },
  walking_lunge: {
    key: 'walking_lunge', name: 'Walking lunge',
    sets: 3, repLow: 8, repHigh: 12, perSide: true,
    load: 'db', unit: 'reps', region: 'lower',
  },
  leg_extension: {
    key: 'leg_extension', name: 'Leg extension',
    sets: 3, repLow: 10, repHigh: 15,
    load: 'plate_machine', sides: 2, unit: 'reps', region: 'lower',
  },
  hack_squat: {
    key: 'hack_squat', name: 'Hack squat',
    sets: 3, repLow: 8, repHigh: 12,
    load: 'plate_machine', sides: 2, unit: 'reps', region: 'lower',
  },
  back_extension: {
    key: 'back_extension', name: 'Back extension',
    sets: 3, repLow: 10, repHigh: 15,
    load: 'bw', unit: 'reps', region: 'lower',
  },
  glute_ham_raise: {
    key: 'glute_ham_raise', name: 'Nordic or glute-ham raise',
    sets: 3, repLow: 5, repHigh: 10,
    load: 'bw', unit: 'reps', region: 'lower',
  },

  // ----------------------------------------------------------------- arms
  bb_curl: {
    key: 'bb_curl', name: 'Barbell curl',
    sets: 3, repLow: 8, repHigh: 12,
    load: 'bar', unit: 'reps', region: 'upper', barWeight: 45,
  },
  db_curl: {
    key: 'db_curl', name: 'Dumbbell curl',
    sets: 3, repLow: 10, repHigh: 12,
    load: 'db', unit: 'reps', region: 'upper',
  },
  skull_crusher: {
    key: 'skull_crusher', name: 'Skull crusher',
    sets: 3, repLow: 10, repHigh: 12,
    load: 'db', unit: 'reps', region: 'upper',
  },
  overhead_triceps: {
    key: 'overhead_triceps', name: 'Overhead triceps extension',
    sets: 3, repLow: 10, repHigh: 15,
    load: 'machine', unit: 'reps', region: 'upper',
  },

  // ----------------------------------------------------------------- core
  plank: {
    key: 'plank', name: 'Plank',
    sets: 3, repLow: 30, repHigh: 60,
    load: 'bw', unit: 's', region: 'core',
  },
  dead_bug: {
    key: 'dead_bug', name: 'Dead bug',
    sets: 3, repLow: 8, repHigh: 12, perSide: true,
    load: 'bw', unit: 'reps', region: 'core',
  },
  cable_crunch: {
    key: 'cable_crunch', name: 'Cable crunch',
    sets: 3, repLow: 12, repHigh: 15,
    load: 'machine', unit: 'reps', region: 'core',
  },
  side_plank: {
    key: 'side_plank', name: 'Side plank',
    sets: 2, repLow: 20, repHigh: 45, perSide: true,
    load: 'bw', unit: 's', region: 'core',
  },

  // ------------------------------------------------- the "change exercise" list
  // Replacements named in core/swaps.mjs that were not already above. A swap
  // keeps the planned lift's sets and reps, so the numbers here only matter
  // if one is ever added to a day on its own. `start` is there for the kinds
  // of load the starting-weight table has no fallback for; on a swap a machine
  // opens with no number anyway.
  // ---- lower
  smith_box_squat: {
    key: 'smith_box_squat', name: 'Smith machine box squat',
    sets: 4, repLow: 6, repHigh: 10,
    load: 'plate_machine', sides: 2, unit: 'reps', region: 'lower', start: { lb: 90 },
  },
  smith_squat: {
    key: 'smith_squat', name: 'Smith machine squat',
    sets: 3, repLow: 10, repHigh: 12,
    load: 'plate_machine', sides: 2, unit: 'reps', region: 'lower', start: { lb: 90 },
  },
  hex_bar_rdl: {
    key: 'hex_bar_rdl', name: 'Hex bar Romanian deadlift',
    sets: 3, repLow: 8, repHigh: 12,
    load: 'bar', bar: 'trap', unit: 'reps', region: 'lower',
  },
  split_squat: {
    key: 'split_squat', name: 'Split squat, back foot on the floor',
    sets: 3, repLow: 8, repHigh: 10, perSide: true,
    load: 'db', unit: 'reps', region: 'lower',
  },
  leg_curl_other: {
    key: 'leg_curl_other', name: 'Hammer Strength kneeling leg curl',
    sets: 3, repLow: 10, repHigh: 12,
    load: 'plate_machine', sides: 2, unit: 'reps', region: 'lower',
  },
  // Tony's gym (core/gym.mjs): plate machines the block had no row for.
  belt_squat: {
    key: 'belt_squat', name: 'Hammer Strength belt squat',
    sets: 3, repLow: 8, repHigh: 12,
    load: 'plate_machine', sides: 2, unit: 'reps', region: 'lower',
  },
  glute_drive: {
    key: 'glute_drive', name: 'Hammer Strength glute drive',
    sets: 3, repLow: 8, repHigh: 12,
    load: 'plate_machine', sides: 2, unit: 'reps', region: 'lower',
  },
  hs_decline_press: {
    key: 'hs_decline_press', name: 'Hammer Strength decline press',
    sets: 3, repLow: 8, repHigh: 12,
    load: 'plate_machine', sides: 2, unit: 'reps', region: 'upper',
  },
  ball_leg_curl: {
    key: 'ball_leg_curl', name: 'Stability-ball leg curl',
    sets: 3, repLow: 10, repHigh: 12,
    load: 'bw', unit: 'reps', region: 'lower',
  },
  calf_raise_other: {
    key: 'calf_raise_other', name: 'Calf raise on another machine, toes straight',
    sets: 3, repLow: 12, repHigh: 15,
    load: 'machine', unit: 'reps', region: 'lower',
  },
  hip_thrust_other: {
    key: 'hip_thrust_other', name: 'Hip thrust, whichever of bar or machine is free',
    sets: 3, repLow: 8, repHigh: 12,
    load: 'plain', unit: 'reps', region: 'lower', start: { lb: 95 },
  },
  db_glute_bridge: {
    key: 'db_glute_bridge', name: 'Dumbbell glute bridge',
    sets: 3, repLow: 8, repHigh: 12,
    load: 'plain', unit: 'reps', region: 'lower', start: { lb: 40 },
  },
  hip_adduction: {
    key: 'hip_adduction', name: 'Hip adduction machine',
    sets: 2, repLow: 12, repHigh: 15,
    load: 'machine', unit: 'reps', region: 'lower',
  },
  hex_bar_carry: {
    key: 'hex_bar_carry', name: 'Hex bar carry',
    sets: 3, repLow: 40, repHigh: 40,
    load: 'bar', bar: 'trap', unit: 'm', region: 'core',
  },
  // ---- upper
  half_kneeling_db_press: {
    key: 'half_kneeling_db_press', name: 'Half-kneeling one-arm dumbbell press, palm facing in',
    sets: 4, repLow: 6, repHigh: 10, perSide: true,
    load: 'db', unit: 'reps', region: 'upper',
  },
  machine_shoulder_press: {
    key: 'machine_shoulder_press', name: 'Hammer Strength shoulder press, palms facing in',
    sets: 4, repLow: 6, repHigh: 10,
    load: 'plate_machine', sides: 2, unit: 'reps', region: 'upper',
  },
  row_machine: {
    key: 'row_machine', name: 'Hammer Strength row, chest on the pad',
    sets: 4, repLow: 8, repHigh: 12,
    load: 'plate_machine', sides: 2, unit: 'reps', region: 'upper',
  },
  incline_db_row: {
    key: 'incline_db_row', name: 'Incline dumbbell row, chest on the bench',
    sets: 4, repLow: 8, repHigh: 12,
    load: 'db', unit: 'reps', region: 'upper',
  },
  machine_incline_press: {
    key: 'machine_incline_press', name: 'Machine incline press or chest press',
    sets: 3, repLow: 8, repHigh: 12,
    load: 'machine', unit: 'reps', region: 'upper',
  },
  pushup_handles: {
    key: 'pushup_handles', name: 'Push-up on handles',
    sets: 3, repLow: 8, repHigh: 15,
    load: 'bw', unit: 'reps', region: 'upper',
  },
  pushup: {
    key: 'pushup', name: 'Push-up',
    sets: 4, repLow: 8, repHigh: 15,
    load: 'bw', unit: 'reps', region: 'upper',
  },
  close_grip_pushup: {
    key: 'close_grip_pushup', name: 'Close-grip push-up',
    sets: 2, repLow: 8, repHigh: 15,
    load: 'bw', unit: 'reps', region: 'upper',
  },
  pulldown_wide: {
    key: 'pulldown_wide', name: 'Pulldown with a wide or underhand bar',
    sets: 3, repLow: 10, repHigh: 12,
    load: 'machine', unit: 'reps', region: 'upper',
  },
  band_face_pull: {
    key: 'band_face_pull', name: 'Band face pull or band pull-apart',
    sets: 3, repLow: 12, repHigh: 15,
    load: 'band', unit: 'reps', region: 'upper',
  },
  reverse_pec_deck: {
    key: 'reverse_pec_deck', name: 'Reverse pec deck',
    sets: 3, repLow: 12, repHigh: 15,
    load: 'machine', unit: 'reps', region: 'upper',
  },
  cable_lateral_raise: {
    key: 'cable_lateral_raise', name: 'Cable lateral raise',
    sets: 3, repLow: 12, repHigh: 15,
    load: 'machine', unit: 'reps', region: 'upper',
  },
  lateral_raise_machine: {
    key: 'lateral_raise_machine', name: 'Lateral raise machine',
    sets: 3, repLow: 12, repHigh: 15,
    load: 'machine', unit: 'reps', region: 'upper',
  },
  triceps_machine: {
    key: 'triceps_machine', name: 'Triceps extension machine or dip machine',
    sets: 2, repLow: 12, repHigh: 15,
    load: 'machine', unit: 'reps', region: 'upper',
  },
  db_flye: {
    key: 'db_flye', name: 'Dumbbell flye',
    sets: 3, repLow: 10, repHigh: 15,
    load: 'db', unit: 'reps', region: 'upper',
  },
  pec_deck: {
    key: 'pec_deck', name: 'Pec deck',
    sets: 3, repLow: 10, repHigh: 15,
    load: 'machine', unit: 'reps', region: 'upper',
  },
  cable_ext_rot: {
    key: 'cable_ext_rot', name: 'Cable external rotation',
    sets: 3, repLow: 15, repHigh: 15, perSide: true,
    load: 'machine', unit: 'reps', region: 'upper',
  },
  side_lying_ext_rot: {
    key: 'side_lying_ext_rot', name: 'Side-lying dumbbell external rotation',
    sets: 3, repLow: 15, repHigh: 15, perSide: true,
    load: 'db', unit: 'reps', region: 'upper', start: { each: 5 },
  },
  rope_hammer_curl: {
    key: 'rope_hammer_curl', name: 'Rope hammer curl on the cable',
    sets: 2, repLow: 10, repHigh: 12,
    load: 'machine', unit: 'reps', region: 'upper',
  },
  ez_curl: {
    key: 'ez_curl', name: 'EZ-bar curl',
    sets: 2, repLow: 10, repHigh: 12,
    load: 'bar', unit: 'reps', region: 'upper',
  },
  curl_machine: {
    key: 'curl_machine', name: 'Hammer Strength seated bicep curl',
    sets: 2, repLow: 10, repHigh: 12,
    load: 'plate_machine', sides: 2, unit: 'reps', region: 'upper',
  },
  // ---- core
  band_pallof: {
    key: 'band_pallof', name: 'Band Pallof press',
    sets: 3, repLow: 10, repHigh: 10, perSide: true,
    load: 'band', unit: 'reps', region: 'core',
  },
};

/** For the picker: grouped, so a long flat list is not the only way in. */
export const LIBRARY_GROUPS = [
  { label: 'Press', keys: ['bb_bench', 'bb_incline_bench', 'db_flat_bench', 'ohp', 'machine_chest_press', 'close_grip_bench', 'dips'] },
  { label: 'Pull', keys: ['bb_row', 'db_row', 'chinup', 'straight_arm_pulldown', 'rear_delt_fly', 'shrug'] },
  { label: 'Legs', keys: ['back_squat', 'front_squat', 'conventional_dl', 'bb_rdl', 'goblet_squat', 'walking_lunge', 'leg_extension', 'hack_squat', 'back_extension', 'glute_ham_raise'] },
  { label: 'Arms', keys: ['bb_curl', 'db_curl', 'skull_crusher', 'overhead_triceps'] },
  { label: 'Core', keys: ['plank', 'dead_bug', 'cable_crunch', 'side_plank'] },
];

import { movementOf, FAMILIES, sameFamily } from './equivalence.mjs';

/**
 * The picker's payload. When swapping a specific lift, the ones that train the
 * same movement come first and are marked: those are the swaps where the app
 * can tell you an equivalent weight instead of shrugging. Everything else is
 * still offered — a swap the app cannot convert is better than not training.
 */
export function libraryFor(forKey = null) {
  const mv = forKey ? movementOf(forKey) : null;
  const family = mv?.family ?? null;
  const same = [];

  if (family) {
    for (const key of Object.keys(LIBRARY)) {
      if (key !== forKey && sameFamily(forKey, key)) same.push(key);
    }
  }

  const groups = [];
  if (same.length) {
    groups.push({
      label: `Same movement — ${FAMILIES[family].label}`,
      keys: same,
      convertible: true,
    });
  }
  for (const g of LIBRARY_GROUPS) {
    const keys = g.keys.filter((k) => !same.includes(k) && k !== forKey);
    if (keys.length) groups.push({ ...g, keys });
  }

  return { library: LIBRARY, groups, forKey, movement: family ? FAMILIES[family].label : null };
}
