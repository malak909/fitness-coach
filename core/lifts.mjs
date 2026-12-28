// The lifts Daily Grind and Shortcut to Shred are built from, and the ones
// that can stand in for them when the equipment is taken.
//
// This is a catalog of exercises, not either program: which lifts a workout
// uses is in a list file on your own device (core/rx-lists.mjs), and that file
// names lifts by the ids here.
//
// The two programs are lists of single lifts (sets x a rep range), and they
// share most of them: bench press, squat, deadlift, pulldowns, curls. So a
// lift is defined once, here, and both programs point at it by id. A set is
// logged under `lift_<id>` whichever program it was done in, which is what
// lets a bench press in one program suggest a weight in the other.
//
// A lift belongs to one GROUP: the lifts that do the same job. "Can't do
// this" on a card lists the rest of its group (the closest first), then the
// group's `also` lifts. That is the whole swap list for these programs; the
// weight each row starts at is worked out in core/rx-engine.mjs.
//
//   load     bar | db | machine | plate_machine | bw | plain | band
//            (the same words the other programs use, so every loading call
//            works unchanged). `plain` is a weight that is just a number: a
//            fixed or EZ curl bar, one dumbbell held in both hands, a plate.
//   sides    2 on a plate machine with a peg each side (Smith machine, leg press)
//   bar      'trap' for the hex bar
//   move     the same movement on different equipment share a move id, and
//   impl     bar | db | smith | hex says which equipment. A weight can be
//            carried between two lifts with the same move (a 225 bench is the
//            90 lb dumbbells), and only between those.
//   oneArm   done one arm at a time
//   say      for `plain` loads, what the number is ("dumbbell, held in both hands")
//   cue      one line on how to do it, for the names that do not explain
//            themselves. These are coaching notes, not Jim Stoppani's words.
//   caution  a warning that belongs on the card

const SPINE = 'Loads the spine. Pain rules apply: 4–5 lighten or swap, 6+ stop.';
const LOW_BACK = 'Works the lower back directly. Pain rules apply: 4–5 lighten or swap, 6+ stop.';
const NECK = 'Behind the neck is hard on some shoulders. If it pinches, pull to the front instead.';
const CUFF = 'Small rotator-cuff muscles. Go light and strict, and stop when the form slips, even on the heavy days.';

const BAR_TOTAL = 'total, bar included';
const ONE_DB = 'dumbbell, held in both hands';

const lift = (id, name, load, kit, more = {}) => ({ id, name, load, kit, ...more });
// A peg each side: a Smith machine, and the leg press.
const smith = { sides: 2 };

const G = (id, title, lifts, also = []) => ({ id, title, lifts, also });

const CATALOG = [
  // ------------------------------------------------------------------ chest
  G('press_flat', 'Flat press', [
    lift('bench_press', 'Bench press', 'bar', 'Barbell', { move: 'bench', impl: 'bar' }),
    lift('db_bench', 'Dumbbell bench press', 'db', 'Dumbbells', { move: 'bench', impl: 'db' }),
    lift('smith_bench', 'Smith machine bench press', 'plate_machine', 'Smith machine',
      { ...smith, move: 'bench', impl: 'smith' }),
    lift('machine_chest_press', 'Chest press machine', 'plate_machine', 'Hammer Strength chest press', smith),
    lift('reverse_grip_bench', 'Reverse-grip bench press', 'bar', 'Barbell', {
      cue: 'Underhand grip, palms toward your face, a little wider than your shoulders. Use a spotter or the safety bars.',
    }),
    lift('pushup', 'Push-up', 'bw', 'No equipment'),
  ]),
  G('press_incline', 'Incline press', [
    lift('incline_bench', 'Incline bench press', 'bar', 'Barbell', { move: 'incline_press', impl: 'bar' }),
    lift('incline_db_press', 'Incline dumbbell press', 'db', 'Dumbbells', { move: 'incline_press', impl: 'db' }),
    lift('smith_incline_bench', 'Smith machine incline press', 'plate_machine', 'Smith machine',
      { ...smith, move: 'incline_press', impl: 'smith' }),
    lift('machine_incline_press', 'Incline chest press machine', 'machine', 'Incline press machine'),
    lift('decline_pushup', 'Feet-on-bench push-up', 'bw', 'No equipment'),
  ], ['machine_chest_press']),
  G('press_decline', 'Decline press', [
    lift('smith_decline_bench', 'Smith machine decline bench press', 'plate_machine', 'Smith machine',
      { ...smith, move: 'decline_press', impl: 'smith' }),
    lift('decline_db_press', 'Decline dumbbell press', 'db', 'Dumbbells', { move: 'decline_press', impl: 'db' }),
    lift('decline_bench', 'Decline bench press', 'bar', 'Barbell', { move: 'decline_press', impl: 'bar' }),
    lift('decline_press_machine', 'Decline press machine', 'plate_machine', 'Hammer Strength decline press', smith),
  ], ['dips', 'machine_chest_press']),
  G('chest_fly', 'Chest fly', [
    lift('db_flye', 'Dumbbell flye', 'db', 'Dumbbells'),
    lift('incline_db_flye', 'Incline dumbbell flye', 'db', 'Dumbbells'),
    lift('cable_crossover', 'Cable crossover', 'machine', 'Cables'),
    lift('high_cable_crossover', 'High-pulley cable crossover', 'machine', 'Cables'),
    lift('low_cable_crossover', 'Low-pulley cable crossover', 'machine', 'Cables'),
    lift('incline_cable_flye', 'Incline cable flye', 'machine', 'Cables', {
      cue: 'An incline bench between two low pulleys. Bring the handles up and together over your chest.',
    }),
    lift('pec_deck', 'Pec deck machine', 'machine', 'Pec deck'),
  ]),
  G('dips', 'Dips', [
    lift('dips', 'Dips', 'bw', 'Dip bars'),
    lift('dip_machine', 'Dip machine', 'machine', 'Dip machine'),
    lift('bench_dip', 'Bench dip', 'bw', 'A bench'),
  ], ['machine_chest_press', 'close_grip_pushup']),

  // ---------------------------------------------------------------- triceps
  G('triceps_press', 'Triceps press', [
    lift('close_grip_bench', 'Close-grip bench press', 'bar', 'Barbell', { move: 'cg_bench', impl: 'bar' }),
    lift('smith_close_grip_bench', 'Smith machine close-grip bench press', 'plate_machine', 'Smith machine',
      { ...smith, move: 'cg_bench', impl: 'smith' }),
    lift('db_close_grip_press', 'Close-grip dumbbell press', 'db', 'Dumbbells', {
      move: 'cg_bench', impl: 'db',
      cue: 'Press the dumbbells while squeezing them together over your chest.',
    }),
    lift('close_grip_pushup', 'Close-grip push-up', 'bw', 'No equipment'),
  ], ['dip_machine', 'dips']),
  G('triceps_ext', 'Triceps extension', [
    lift('bb_lying_triceps_ext', 'Barbell lying triceps extension', 'plain', 'Barbell or EZ bar',
      { move: 'lying_ext', impl: 'bar', say: BAR_TOTAL }),
    lift('db_lying_triceps_ext', 'Dumbbell lying triceps extension', 'db', 'Dumbbells',
      { move: 'lying_ext', impl: 'db' }),
    lift('lying_cable_triceps_ext', 'Lying cable triceps extension', 'machine', 'Cables', {
      cue: 'Lie on a bench with your head toward a low pulley. Straighten your arms without moving your elbows.',
    }),
    lift('db_overhead_triceps_ext', 'Dumbbell overhead triceps extension', 'plain', 'One dumbbell', { say: ONE_DB }),
    lift('overhead_cable_triceps_ext', 'Overhead cable triceps extension', 'machine', 'Cables'),
    lift('db_kickback', 'Dumbbell kickback', 'db', 'Dumbbells'),
    lift('triceps_machine', 'Triceps extension machine', 'machine', 'Triceps machine'),
  ]),
  G('pressdown', 'Triceps pressdown', [
    lift('triceps_pressdown', 'Triceps pressdown', 'machine', 'Cables'),
    lift('rope_pressdown', 'Rope triceps pressdown', 'machine', 'Cables'),
    lift('reverse_grip_pressdown', 'Reverse-grip triceps pressdown', 'machine', 'Cables'),
  ], ['triceps_machine', 'db_kickback', 'close_grip_pushup']),

  // ------------------------------------------------------------------- back
  G('row', 'Row', [
    lift('bb_row', 'Barbell bent-over row', 'bar', 'Barbell', { move: 'row', impl: 'bar', caution: SPINE }),
    lift('db_bent_row', 'Bent-over dumbbell row', 'db', 'Dumbbells', { move: 'row', impl: 'db' }),
    lift('incline_db_row', 'Incline dumbbell row', 'db', 'Dumbbells and an incline bench', {
      cue: 'Chest on an incline bench, which takes your lower back out of it.',
    }),
    lift('one_arm_db_row', 'One-arm dumbbell row', 'db', 'One dumbbell and a bench', { oneArm: true }),
    lift('smith_row', 'Smith machine bent-over row', 'plate_machine', 'Smith machine',
      { ...smith, move: 'row', impl: 'smith', caution: SPINE }),
    lift('one_arm_smith_row', 'One-arm Smith machine row', 'plate_machine', 'Smith machine', {
      ...smith, oneArm: true,
      cue: 'Stand side-on to the bar, bend over and row it with one hand in the middle.',
    }),
  ], ['row_machine', 'seated_cable_row']),
  G('row_seated', 'Seated row', [
    lift('seated_cable_row', 'Seated cable row', 'machine', 'Cable row'),
    lift('seated_cable_row_wide', 'Seated cable row (wide-grip)', 'machine', 'Cable row'),
    lift('row_machine', 'Row machine, chest on the pad', 'plate_machine', 'Hammer Strength row', smith),
  ], ['incline_db_row', 'one_arm_db_row']),
  G('pulldown', 'Pulldown', [
    lift('lat_pulldown', 'Lat pulldown', 'machine', 'Pulldown machine'),
    lift('wide_grip_pulldown', 'Wide-grip lat pulldown', 'machine', 'Pulldown machine'),
    lift('reverse_grip_pulldown', 'Reverse-grip lat pulldown', 'machine', 'Pulldown machine'),
    lift('neutral_grip_pulldown', 'Close-grip pulldown, palms facing in', 'machine', 'Pulldown machine'),
    lift('behind_neck_pulldown', 'Behind the neck lat pulldown', 'machine', 'Pulldown machine', { caution: NECK }),
    lift('pulldown_machine', 'Machine pulldown', 'plate_machine', 'Hammer Strength pulldown', smith),
    lift('pullup', 'Pull-up, assisted if needed', 'bw', 'Pull-up bar or assisted machine'),
  ]),
  G('straight_arm', 'Straight-arm pulldown', [
    lift('straight_arm_pulldown', 'Straight-arm pulldown', 'machine', 'Cables'),
    lift('rope_straight_arm_pulldown', 'Rope straight-arm pulldown', 'machine', 'Cables'),
    lift('db_pullover', 'Dumbbell pullover', 'plain', 'One dumbbell', { say: ONE_DB }),
    lift('pullover_machine', 'Pullover machine', 'machine', 'Pullover machine'),
  ]),

  // -------------------------------------------------------------- shoulders
  G('shoulder_press', 'Shoulder press', [
    lift('bb_shoulder_press', 'Barbell shoulder press', 'bar', 'Barbell', { move: 'ohp', impl: 'bar' }),
    lift('db_shoulder_press', 'Dumbbell shoulder press', 'db', 'Dumbbells', { move: 'ohp', impl: 'db' }),
    lift('db_alt_shoulder_press', 'Dumbbell alternating shoulder press', 'db', 'Dumbbells', { move: 'ohp', impl: 'db' }),
    lift('smith_shoulder_press', 'Smith machine shoulder press', 'plate_machine', 'Smith machine',
      { ...smith, move: 'ohp', impl: 'smith' }),
    lift('machine_shoulder_press', 'Shoulder press machine', 'plate_machine', 'Hammer Strength shoulder press', smith),
  ]),
  G('lateral_raise', 'Lateral raise', [
    lift('db_lateral_raise', 'Dumbbell lateral raise', 'db', 'Dumbbells'),
    lift('cable_lateral_raise', 'Cable lateral raise', 'machine', 'Cables', { oneArm: true }),
    lift('lateral_raise_machine', 'Lateral raise machine', 'machine', 'Lateral raise machine'),
  ], ['db_upright_row']),
  G('upright_row', 'Upright row', [
    lift('smith_upright_row', 'Smith machine upright row', 'plate_machine', 'Smith machine',
      { ...smith, move: 'upright_row', impl: 'smith' }),
    lift('smith_one_arm_upright_row', 'Smith machine one-arm upright row', 'plate_machine', 'Smith machine', {
      ...smith, oneArm: true,
      cue: 'Stand side-on to the bar and pull it up with one hand in the middle, elbow leading.',
    }),
    lift('db_upright_row', 'Dumbbell upright row', 'db', 'Dumbbells', { move: 'upright_row', impl: 'db' }),
    lift('bb_upright_row', 'Barbell upright row', 'plain', 'Barbell or EZ bar',
      { move: 'upright_row', impl: 'bar', say: BAR_TOTAL }),
    lift('cable_upright_row', 'Cable upright row', 'machine', 'Cables'),
  ], ['db_lateral_raise']),
  G('front_raise', 'Front raise', [
    lift('bb_front_raise', 'Barbell front raise', 'plain', 'Barbell or EZ bar',
      { move: 'front_raise', impl: 'bar', say: BAR_TOTAL }),
    lift('cable_front_raise', 'Cable front raise', 'machine', 'Cables'),
    lift('db_front_raise', 'Dumbbell front raise', 'db', 'Dumbbells', { move: 'front_raise', impl: 'db' }),
    lift('plate_front_raise', 'Plate front raise', 'plain', 'One plate', { say: 'plate' }),
  ]),
  G('rear_delt', 'Rear delts', [
    lift('lying_cable_rear_delt_flye', 'Lying cable rear delt flye', 'machine', 'Cables', {
      cue: 'Lie face-up on a bench between two high pulleys, arms crossed above your chest. '
        + 'Pull the handles out and down to your sides.',
    }),
    lift('db_bent_lateral_raise', 'Dumbbell bent-over lateral raise', 'db', 'Dumbbells'),
    lift('reverse_pec_deck', 'Reverse pec deck', 'machine', 'Pec deck'),
    lift('cable_rear_delt_flye', 'Standing cable rear delt flye', 'machine', 'Cables'),
    lift('face_pull', 'Face pull', 'machine', 'Cables'),
  ]),
  G('lower_trap', 'Lower traps', [
    lift('straight_arm_pushdown', 'Straight-arm pushdown', 'machine', 'Cables', {
      cue: 'A shrug in reverse. Hold the bar at your thighs with straight arms, let your shoulders rise, then push them down.',
    }),
    lift('straight_arm_dip', 'Straight-arm dip', 'bw', 'Dip bars', {
      cue: 'On the dip bars with your arms locked. Let your body sink between your shoulders, then push your shoulders down to rise.',
    }),
    lift('y_raise', 'Y-raise', 'db', 'Dumbbells and an incline bench', {
      cue: 'Chest on an incline bench. Raise light dumbbells up and out into a Y, thumbs up.',
    }),
    lift('cable_y_raise', 'Cable Y-raise', 'machine', 'Cables'),
  ]),
  G('rotator_ext', 'Shoulder rotation, outward', [
    lift('cable_ext_rotation', 'Cable external rotation', 'machine', 'Cables', {
      oneArm: true, caution: CUFF,
      cue: 'Elbow pinned to your side and bent 90°. Turn your forearm outward, away from your body.',
    }),
    lift('db_ext_rotation', 'Side-lying dumbbell external rotation', 'plain', 'One light dumbbell',
      { oneArm: true, caution: CUFF, say: 'dumbbell' }),
    lift('band_ext_rotation', 'Band external rotation', 'band', 'Band', { caution: CUFF }),
  ]),
  G('rotator_int', 'Shoulder rotation, inward', [
    lift('cable_int_rotation', 'Cable internal rotation', 'machine', 'Cables', {
      oneArm: true, caution: CUFF,
      cue: 'Elbow pinned to your side and bent 90°. Turn your forearm inward, across your body.',
    }),
    lift('db_int_rotation', 'Side-lying dumbbell internal rotation', 'plain', 'One light dumbbell',
      { oneArm: true, caution: CUFF, say: 'dumbbell' }),
    lift('band_int_rotation', 'Band internal rotation', 'band', 'Band', { caution: CUFF }),
  ]),

  // ------------------------------------------------------------------ traps
  G('shrug', 'Shrug', [
    lift('bb_shrug', 'Barbell shrug', 'bar', 'Barbell', { move: 'shrug', impl: 'bar' }),
    lift('db_shrug', 'Dumbbell shrug', 'db', 'Dumbbells', { move: 'shrug', impl: 'db' }),
    lift('smith_shrug', 'Smith machine shrug', 'plate_machine', 'Smith machine',
      { ...smith, move: 'shrug', impl: 'smith' }),
    lift('smith_behind_back_shrug', 'Smith machine behind-back shrug', 'plate_machine', 'Smith machine', smith),
    lift('prone_incline_db_shrug', 'Prone incline dumbbell shrug', 'db', 'Dumbbells and an incline bench', {
      cue: 'Chest on an incline bench, arms hanging. Shrug your shoulder blades up and back.',
    }),
    lift('hex_bar_shrug', 'Hex bar shrug', 'bar', 'Hex bar', { bar: 'trap', move: 'shrug', impl: 'hex' }),
    lift('cable_shrug', 'Cable shrug', 'machine', 'Cables'),
  ]),

  // ------------------------------------------------------------------- legs
  G('squat', 'Squat and leg press', [
    lift('squat', 'Squat', 'bar', 'Barbell', { move: 'squat', impl: 'bar', caution: SPINE }),
    lift('smith_squat', 'Smith machine squat', 'plate_machine', 'Smith machine',
      { ...smith, move: 'squat', impl: 'smith', caution: SPINE }),
    lift('leg_press', 'Leg press', 'plate_machine', 'Leg press', smith),
    lift('hack_squat_machine', 'Hack squat machine', 'plate_machine', 'Hack squat machine', smith),
    lift('belt_squat', 'Belt squat', 'plate_machine', 'Hammer Strength belt squat', smith),
    lift('bb_hack_squat', 'Barbell hack squat', 'bar', 'Barbell', {
      caution: SPINE,
      cue: 'The bar starts on the floor behind your legs. Stand up with it, back flat, like a deadlift from behind.',
    }),
    lift('db_squat', 'Dumbbell squat', 'db', 'Dumbbells', { cue: 'Dumbbells hanging at your sides.' }),
  ]),
  G('deadlift', 'Deadlift', [
    lift('deadlift', 'Deadlift', 'bar', 'Barbell', { move: 'deadlift', impl: 'bar', caution: SPINE }),
    lift('hex_bar_deadlift', 'Hex bar deadlift', 'bar', 'Hex bar, kinder to the back',
      { bar: 'trap', move: 'deadlift', impl: 'hex', caution: SPINE }),
    lift('db_rdl', 'Dumbbell Romanian deadlift', 'db', 'Dumbbells', { caution: SPINE }),
  ], ['back_extension', 'lying_leg_curl', 'leg_press']),
  G('lunge', 'Lunge and step-up', [
    lift('db_walking_lunge', 'Dumbbell walking lunge', 'db', 'Dumbbells'),
    lift('step_up', 'Step-up', 'db', 'Dumbbells and a bench or box', {
      cue: 'Holding dumbbells, step up onto a bench or box. Finish one leg, then do the other.',
    }),
    lift('db_split_squat', 'Dumbbell split squat', 'db', 'Dumbbells'),
    lift('db_reverse_lunge', 'Dumbbell reverse lunge', 'db', 'Dumbbells'),
  ], ['leg_press', 'leg_extension']),
  G('leg_ext', 'Leg extension', [
    lift('leg_extension', 'Leg extension', 'plate_machine', 'Hammer Strength leg extension', smith),
  ], ['leg_press', 'hack_squat_machine', 'db_squat', 'step_up']),
  G('leg_curl', 'Leg curl', [
    lift('lying_leg_curl', 'Lying leg curl', 'machine', 'Leg curl machine'),
    lift('seated_leg_curl', 'Seated leg curl', 'machine', 'Leg curl machine'),
    lift('kneeling_leg_curl', 'Kneeling leg curl', 'plate_machine', 'Hammer Strength kneeling leg curl', smith),
    lift('ball_leg_curl', 'Exercise-ball leg curl', 'bw', 'Exercise ball'),
  ], ['db_rdl', 'back_extension']),
  G('lower_back', 'Lower back', [
    lift('back_extension', 'Back extension', 'bw', 'Back extension bench', { caution: LOW_BACK }),
    lift('back_extension_machine', 'Back extension machine', 'machine', 'Back extension machine', { caution: LOW_BACK }),
    lift('superman', 'Superman', 'bw', 'No equipment'),
  ]),

  // ----------------------------------------------------------------- calves
  G('calf_standing', 'Calf raise, legs straight', [
    lift('standing_calf_raise', 'Standing calf raise', 'machine', 'Standing calf machine'),
    lift('smith_standing_calf_raise', 'Smith machine standing calf raise', 'plate_machine', 'Smith machine', smith),
    lift('leg_press_calf_raise', 'Leg press calf raise', 'plate_machine', 'Leg press', smith),
    lift('donkey_calf_raise', 'Donkey calf raise', 'machine', 'Donkey calf machine', {
      cue: 'Bent over at the hips with the pad on your lower back. No donkey machine? Tap Change exercise.',
    }),
    lift('db_calf_raise', 'Dumbbell calf raise on a step', 'db', 'Dumbbells'),
    lift('one_leg_calf_raise', 'One-leg calf raise on a step', 'bw', 'No equipment'),
  ]),
  G('calf_seated', 'Calf raise, seated', [
    lift('seated_calf_raise', 'Seated calf raise', 'plate_machine', 'Hammer Strength seated calf', smith),
    lift('smith_seated_calf_raise', 'Smith machine seated calf raise', 'plate_machine', 'Smith machine', {
      ...smith,
      cue: 'Sit on a bench with the padded bar across your knees and the balls of your feet on a plate or step.',
    }),
    lift('db_seated_calf_raise', 'Seated calf raise, dumbbells on your knees', 'db', 'Dumbbells'),
  ], ['leg_press_calf_raise', 'standing_calf_raise']),
  G('toe_raise', 'Toe raise (front of the shin)', [
    lift('cable_toe_raise', 'Cable toe raise', 'machine', 'Cables', {
      cue: 'For the front of the shin. Sit facing a low pulley with the strap over your toes and pull your toes back toward you.',
    }),
    lift('wall_toe_raise', 'Toe raise against a wall', 'bw', 'No equipment', {
      cue: 'Back against a wall, feet a step out. Lift your toes as high as you can.',
    }),
    lift('db_toe_raise', 'Seated dumbbell toe raise', 'plain', 'One dumbbell', {
      say: 'dumbbell between your feet',
      cue: 'Sit on a bench holding a dumbbell between your feet and lift your toes.',
    }),
  ]),

  // ----------------------------------------------------------------- biceps
  G('curl_free', 'Curl, bar or dumbbells', [
    lift('db_curl', 'Dumbbell curl', 'db', 'Dumbbells', { move: 'curl', impl: 'db' }),
    lift('bb_curl', 'Barbell curl', 'plain', 'Barbell or EZ bar', { move: 'curl', impl: 'bar', say: BAR_TOTAL }),
    lift('seated_bb_curl', 'Seated barbell curl', 'plain', 'Barbell', {
      say: BAR_TOTAL,
      cue: 'Seated, the bar starts on your thighs, so it is only the top half of the curl. You can go heavier than standing.',
    }),
    lift('bb_preacher_curl', 'Barbell preacher curl', 'plain', 'Preacher bench', { say: BAR_TOTAL }),
    lift('incline_db_curl', 'Incline dumbbell curl', 'db', 'Dumbbells and an incline bench'),
    lift('db_concentration_curl', 'Dumbbell concentration curl', 'db', 'One dumbbell', { oneArm: true }),
  ], ['cable_curl', 'curl_machine']),
  G('curl_cable', 'Curl, cable or machine', [
    lift('cable_curl', 'Cable curl', 'machine', 'Cables'),
    lift('behind_back_cable_curl', 'Behind-back cable curl', 'machine', 'Cables', {
      oneArm: true,
      cue: 'Face away from a low pulley with your arm behind you, so the curl starts from a stretch.',
    }),
    lift('high_cable_curl', 'High cable curl', 'machine', 'Cables', {
      cue: 'Between two high pulleys, arms out to your sides. Curl the handles toward your ears.',
    }),
    lift('curl_machine', 'Curl machine', 'plate_machine', 'Hammer Strength seated bicep', smith),
  ], ['db_curl', 'incline_db_curl']),
  G('hammer', 'Hammer and reverse curl', [
    lift('hammer_curl', 'Hammer curl', 'db', 'Dumbbells'),
    lift('rope_hammer_curl', 'Rope cable hammer curl', 'machine', 'Cables'),
    lift('bb_reverse_curl', 'Barbell reverse curl', 'plain', 'Barbell or EZ bar',
      { move: 'reverse_curl', impl: 'bar', say: BAR_TOTAL }),
    lift('db_reverse_curl', 'Dumbbell reverse curl', 'db', 'Dumbbells', { move: 'reverse_curl', impl: 'db' }),
    lift('cable_reverse_curl', 'Cable reverse curl', 'machine', 'Cables'),
  ]),

  // --------------------------------------------------------------- forearms
  G('wrist_curl', 'Wrist curl', [
    lift('bb_wrist_curl', 'Barbell wrist curl', 'plain', 'Barbell', { move: 'wrist_curl', impl: 'bar', say: BAR_TOTAL }),
    lift('db_wrist_curl', 'Dumbbell wrist curl', 'db', 'Dumbbells', { move: 'wrist_curl', impl: 'db' }),
    lift('bb_behind_back_wrist_curl', 'Barbell behind-back wrist curl', 'plain', 'Barbell', {
      say: BAR_TOTAL,
      cue: 'Standing, the bar held behind you, palms facing back. Curl your wrists up.',
    }),
    lift('cable_wrist_curl', 'Cable wrist curl', 'machine', 'Cables'),
  ]),
  G('reverse_wrist_curl', 'Reverse wrist curl', [
    lift('standing_reverse_wrist_curl', 'Standing reverse wrist curl', 'plain', 'Barbell', {
      say: BAR_TOTAL,
      cue: 'Standing, the bar in front of your thighs, palms facing back. Lift your knuckles up.',
    }),
    lift('db_reverse_wrist_curl', 'Dumbbell reverse wrist curl', 'db', 'Dumbbells', { move: 'reverse_wrist_curl', impl: 'db' }),
    lift('bb_reverse_wrist_curl', 'Barbell reverse wrist curl', 'plain', 'Barbell',
      { move: 'reverse_wrist_curl', impl: 'bar', say: BAR_TOTAL }),
    lift('cable_reverse_wrist_curl', 'Cable reverse wrist curl', 'machine', 'Cables'),
  ]),

  // -------------------------------------------------------------------- abs
  G('abs_crunch', 'Crunch', [
    lift('crunch', 'Crunch', 'bw', 'No equipment'),
    lift('weighted_crunch', 'Weighted crunch', 'plain', 'Plate or dumbbell', { say: 'plate or dumbbell, held on your chest' }),
    lift('rope_cable_crunch', 'Rope cable crunch', 'machine', 'Cables'),
    lift('smith_crunch', 'Smith machine crunch', 'plate_machine', 'Smith machine', {
      ...smith,
      cue: 'Lie under the bar and hold it with straight arms above your chest. Crunch up, pushing the bar higher.',
    }),
    lift('crossover_crunch', 'Crossover crunch', 'bw', 'No equipment', {
      cue: 'A crunch with a twist: elbow toward the opposite knee.',
    }),
    lift('crunch_machine', 'Ab crunch machine', 'machine', 'Ab machine'),
  ]),
  G('abs_lower', 'Lower abs', [
    lift('reverse_crunch', 'Reverse crunch', 'bw', 'No equipment'),
    lift('hanging_leg_raise', 'Hanging leg raise', 'bw', 'Pull-up bar'),
    lift('smith_hip_thrust', 'Smith machine hip thrust', 'plate_machine', 'Smith machine', {
      ...smith,
      cue: 'An abs move, not the glute one. Lie on your back under the bar, feet on the bar, '
        + 'and push it up by lifting your hips off the floor.',
    }),
    lift('lying_leg_raise', 'Lying leg raise', 'bw', 'No equipment'),
    lift('floor_hip_thrust', 'Hip thrust on the floor', 'bw', 'No equipment', {
      cue: 'On your back, legs straight up. Lift your hips off the floor.',
    }),
  ]),
  G('abs_oblique', 'Obliques', [
    lift('cable_oblique_pushdown', 'Cable oblique pushdown', 'machine', 'Cables', {
      cue: 'Side-on to a high pulley, the handle at your side with a straight arm. Crunch sideways to push it down toward your knee.',
    }),
    lift('oblique_cable_crunch', 'Oblique cable crunch', 'machine', 'Cables'),
    lift('cable_woodchopper', 'Cable woodchopper', 'machine', 'Cables'),
    lift('oblique_crunch', 'Oblique crunch', 'bw', 'No equipment'),
    lift('db_side_bend', 'Dumbbell side bend', 'plain', 'One dumbbell', { say: 'dumbbell, one side at a time' }),
  ]),
  G('abs_rollout', 'Roll-out', [
    lift('bb_rollout', 'Barbell roll out', 'bw', 'Barbell with round plates', {
      cue: 'Kneel with your hands on a loaded barbell. Roll it out as far as you can control, then pull it back with your abs.',
    }),
    lift('ab_wheel_rollout', 'Ab wheel roll-out', 'bw', 'Ab wheel'),
    lift('ball_rollout', 'Exercise-ball roll-out', 'bw', 'Exercise ball'),
  ], ['crunch', 'reverse_crunch']),
];

// ----------------------------------------------------------------- lookups

const KEY_PREFIX = 'lift_';
const OTHER_PREFIX = 'lifto_';

/** The key a lift's sets are saved under. */
export const liftKey = (id) => `${KEY_PREFIX}${id}`;
/** Where "something else" typed over a planned lift is saved. Nothing carries forward from it. */
export const liftOtherKey = (id) => `${OTHER_PREFIX}${id}`;
export const isLiftOtherKey = (key) => typeof key === 'string' && key.startsWith(OTHER_PREFIX);
export const isLiftKey = (key) => typeof key === 'string' && (key.startsWith(KEY_PREFIX) || key.startsWith(OTHER_PREFIX));

/** Every lift by id, each knowing its group and its log key. */
export const LIFTS = {};
/** The groups, in the order above: { id, title, lifts: [ids], also: [ids] }. */
export const GROUPS = {};

for (const g of CATALOG) {
  GROUPS[g.id] = { id: g.id, title: g.title, lifts: g.lifts.map((l) => l.id), also: g.also };
  for (const l of g.lifts) {
    if (LIFTS[l.id]) throw new Error(`lifts.mjs: "${l.id}" is defined twice`);
    LIFTS[l.id] = { ...l, group: g.id, key: liftKey(l.id) };
  }
}
for (const g of Object.values(GROUPS)) {
  for (const id of g.also) if (!LIFTS[id]) throw new Error(`lifts.mjs: group "${g.id}" also-lists unknown lift "${id}"`);
}

/** A lift from its id or its log key, or null. */
export function liftOf(idOrKey) {
  if (typeof idOrKey !== 'string') return null;
  const id = idOrKey.startsWith(KEY_PREFIX) ? idOrKey.slice(KEY_PREFIX.length) : idOrKey;
  return LIFTS[id] ?? null;
}

/**
 * What could stand in for a lift, closest first:
 *   1. the same movement on other equipment (a weight can be carried across),
 *   2. the rest of its group, in the order the group lists them,
 *   3. the group's `also` lifts.
 * Returns [{ lift, closest }] — `closest` is false for the `also` lifts.
 */
export function swapCandidates(id) {
  const me = LIFTS[id];
  if (!me) return [];
  const g = GROUPS[me.group];
  const own = g.lifts.filter((x) => x !== id).map((x) => LIFTS[x]);
  const sameMove = own.filter((l) => me.move && l.move === me.move);
  const rest = own.filter((l) => !sameMove.includes(l));
  const seen = new Set([id]);
  const out = [];
  for (const l of [...sameMove, ...rest]) {
    if (seen.has(l.id)) continue;
    seen.add(l.id);
    out.push({ lift: l, closest: true });
  }
  for (const x of g.also) {
    if (seen.has(x)) continue;
    seen.add(x);
    out.push({ lift: LIFTS[x], closest: false });
  }
  return out;
}

export const LIFT_NOTES =
  'The short how-to lines under some lifts are coaching notes for the names that do not explain themselves. '
  + 'They are not Jim Stoppani\'s own words.';
