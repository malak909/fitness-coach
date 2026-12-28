// What to put on the bar on day one.
//
// Week 1 used to say "pick a weight at RPE 7", which hands the single hardest
// judgement call straight back to the lifter. A coach does not do that — a coach
// says "start here" and corrects you on the second set. That is the whole point
// of week 1 being a calibration week: it needs a number to calibrate FROM.
//
// These are deliberately light. Starting 20 lb under costs one easy session.
// Starting 20 lb over, on a body with a back, hip and shoulder history, costs a
// week. Every one is a first guess the app immediately starts correcting from
// what actually happens.

/**
 * Per exercise, one of:
 *   pct   fraction of bodyweight, for lifts that scale with the person
 *   lb    absolute pounds on the bar or the stack
 *   each  absolute pounds per dumbbell
 *   assist  pounds of assistance (negative load), for assisted bodyweight work
 *   none  bodyweight or band: there is no number to give
 * `min` floors the result for the pct lifts, so a light lifter still gets a
 * sane starting point rather than something that cannot be loaded.
 */
export const STARTING = {
  // --- Lower A, squat focus
  box_squat:           { pct: 0.40, min: 65 },
  db_rdl:              { each: 30 },
  rfe_split_squat:     { each: 25 },
  leg_curl:            { lb: 50 },
  pallof:              { lb: 25 },
  calf_raise:          { lb: 90 },

  // --- Upper A, press focus
  landmine_press:      { lb: 25 },
  chest_supported_row: { lb: 70 },
  db_incline_press:    { each: 30 },
  lat_pulldown:        { lb: 80 },
  face_pull:           { lb: 25 },
  lateral_raise:       { each: 10 },
  triceps_pushdown:    { lb: 30 },

  // --- Lower B, hinge focus
  trap_bar_dl:         { pct: 0.55, min: 95 },
  leg_press:           { lb: 150 },
  hip_thrust:          { pct: 0.45, min: 65 },
  step_ups:            { each: 25 },
  suitcase_carry:      { each: 40 },
  copenhagen:          { none: true },

  // --- Upper B, pull focus
  pullup:              { assist: 40 },
  db_bench:            { each: 35 },
  seated_cable_row:    { lb: 70 },
  pushup_or_fly:       { lb: 25 },
  band_ext_rot:        { none: true },
  hammer_curl:         { each: 20 },
  farmer_carry:        { each: 50 },
};

/**
 * A fallback for anything not in the table — notably a lift added from the
 * library mid-block. Keyed on how the load is applied, which is the only thing
 * known for certain about an unfamiliar exercise.
 */
const BY_LOAD = {
  bar:      { pct: 0.35, min: 45 },
  db:       { each: 20 },
  machine:  { lb: 50 },
  // A plate machine with a peg each side: one 25 a side, on the light side.
  plate_machine: { lb: 50 },
  landmine: { lb: 25 },
  bw:       { none: true },
  band:     { none: true },
};

/** Round to something you can actually load. */
function loadable(weight, load) {
  if (load === 'bar') return Math.round(weight / 5) * 5;   // 2.5 a side
  return Math.round(weight / 5) * 5;
}

/**
 * The suggested first working weight, or null when there is no number to give
 * (bodyweight and band work).
 *
 * `bodyweight` comes from the block's starting weight. Without it the pct
 * lifts fall back to their floor, which is the conservative direction.
 */
export function startingWeight(exercise, { bodyweight } = {}) {
  const rule = STARTING[exercise.key] ?? exercise.start ?? BY_LOAD[exercise.load] ?? { none: true };
  if (rule.none) return null;
  if (rule.assist != null) return -rule.assist;
  if (rule.each != null) return rule.each;
  if (rule.lb != null) return rule.lb;
  if (rule.pct != null) {
    const bw = Number(bodyweight);
    if (!bw || Number.isNaN(bw)) return rule.min ?? null;
    return Math.max(rule.min ?? 0, loadable(bw * rule.pct, exercise.load));
  }
  return null;
}
