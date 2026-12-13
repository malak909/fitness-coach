// A made-up program file, in the right shape, for the tests.
//
// These are NOT Jim Stoppani's workouts. The real exercise lists for Daily
// Grind and Shortcut to Shred come from the paid members' area and are never
// in this repository (see core/rx-lists.mjs). The tests only need lists that
// exercise every path: supersets, a superset with fewer sets, a lift written
// under another name, a note on a card, a bodyweight lift, odd rep ranges on a
// few rows, a set count that differs one week.

const GRIND = {
  workouts: [
    { n: 1, pairs: [
      ['incline_bench', 'bb_shrug'],
      ['deadlift', ['hammer_curl', 'Hammer curl or rope hammer curl']],
      ['close_grip_bench', 'db_pullover'],
      ['bb_curl', 'db_lateral_raise'],
      ['leg_extension', 'db_reverse_wrist_curl'],
      ['incline_cable_flye', 'cable_curl', 3],
    ] },
    { n: 2, pairs: [
      ['lat_pulldown', 'db_bench'],
      ['leg_press', 'crunch'],
      ['db_shoulder_press', 'triceps_pressdown'],
      ['seated_cable_row', 'db_curl'],
      ['standing_calf_raise', 'face_pull'],
    ] },
    { n: 3, pairs: [
      ['lying_leg_curl', 'bb_wrist_curl'],
      ['incline_db_press', 'wide_grip_pulldown'],
      ['hack_squat_machine', 'reverse_crunch'],
      ['cable_lateral_raise', 'rope_pressdown'],
      ['incline_db_curl', 'seated_calf_raise'],
      ['back_extension', 'cable_wrist_curl'],
    ] },
    { n: 4, pairs: [
      ['squat', 'db_alt_shoulder_press'],
      ['reverse_grip_pulldown', 'bench_dip'],
      ['smith_shrug', 'smith_standing_calf_raise'],
      ['y_raise', 'bb_reverse_curl'],
      ['db_kickback', 'hanging_leg_raise'],
      ['cable_woodchopper', 'wall_toe_raise', 3],
    ] },
    { n: 5, pairs: [
      ['dips', 'straight_arm_pulldown'],
      ['one_arm_db_row', 'db_calf_raise'],
      ['db_upright_row', 'lying_leg_raise'],
      ['rope_hammer_curl', 'pec_deck'],
      ['db_close_grip_press', 'step_up'],
      ['cable_reverse_wrist_curl', 'superman'],
    ] },
  ],
  notes: {
    hammer_curl: 'The program says dumbbells or the rope. For the rope, tap "can\'t do this" and pick Rope cable hammer curl.',
  },
  gaps: ['A line from the list file, for the Plan page.'],
};

// Shortcut to Shred needs all 36 days. Built from two phases of six day
// templates: [lift, sets, tag, name as written]. Rows tagged "odd" take a
// different rep range from the day's on the heavy days of weeks 2, 3, 5 and 6.
const PHASE_1 = {
  1: [['incline_bench', 4], ['db_bench', 3, 'odd'], ['machine_chest_press', 3], ['dips', 4], ['crunch', 3]],
  2: [['bb_shoulder_press', 4], ['db_alt_shoulder_press', 3], ['leg_press', 4], ['db_split_squat', 3, 'odd'], ['smith_standing_calf_raise', 3]],
  3: [['bb_row', 4], ['lat_pulldown', 3], ['db_shrug', 4], ['hammer_curl', 3], ['cable_wrist_curl', 3]],
  4: [['db_flye', 3], ['cable_crossover', 3], ['triceps_pressdown', 3], ['db_kickback', 3], ['reverse_crunch', 3]],
  5: [['db_lateral_raise', 3], ['db_front_raise', 3], ['seated_leg_curl', 4], ['leg_extension', 4], ['db_seated_calf_raise', 3]],
  6: [['wide_grip_pulldown', 3], ['straight_arm_pulldown', 3], ['cable_shrug', 4], ['incline_db_curl', 3], ['bb_reverse_curl', 3]],
};
const PHASE_2 = {
  1: [['incline_bench', 4], ['db_flye', 3, 'odd'], ['bench_dip', 4], ['smith_close_grip_bench', 4], ['lying_leg_raise', 3]],
  2: [['bb_shoulder_press', 4], ['db_shoulder_press', 3], ['hack_squat_machine', 4], ['step_up', 3, 'odd'], ['db_calf_raise', 3]],
  3: [['bb_row', 4, null, 'Bent-over barbell row'], ['pullup', 3], ['bb_shrug', 4], ['cable_curl', 3], ['db_wrist_curl', 3]],
  4: [['low_cable_crossover', 3], ['pec_deck', 3], ['rope_pressdown', 3], ['db_lying_triceps_ext', 3], ['oblique_crunch', 3]],
  5: [['cable_lateral_raise', 3], ['plate_front_raise', 3], ['seated_leg_curl', 4], ['leg_extension', 4], ['one_leg_calf_raise', 3]],
  6: [['reverse_grip_pulldown', 3], ['db_pullover', 3], ['smith_shrug', 4], ['curl_machine', 3], ['rope_hammer_curl', 3]],
};
const HEAVY = ['9-11', '6-8', '2-5'];
const LIGHT = ['12-15', '16-20', '21-30'];
const ODD = [null, '8-10', '4-6'];

const days = [];
for (let week = 1; week <= 6; week++) {
  const step = (week - 1) % 3;
  for (let day = 1; day <= 6; day++) {
    const rows = (week <= 3 ? PHASE_1 : PHASE_2)[day].map(([lift, sets, tag, as]) => {
      const reps = day <= 3 ? ((tag === 'odd' && ODD[step]) || HEAVY[step]) : LIGHT[step];
      // One set count that differs for a single week.
      const n = week === 5 && day === 3 && lift === 'bb_shrug' ? 3 : sets;
      return as ? [lift, n, reps, as] : [lift, n, reps];
    });
    days.push({ week, day, rows });
  }
}

export const FIXTURE = {
  app: 'fitness-coach',
  kind: 'program-lists',
  version: 1,
  note: 'Made-up workouts for the tests. Not a real program.',
  programs: {
    grind: GRIND,
    shred: { days, notes: {}, gaps: [] },
  },
};
