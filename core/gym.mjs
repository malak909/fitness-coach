// The plate-loaded machines in Tony's gym, from his photos (28 Dec 2026).
//
// The swap lists used to say "Chest press machine" or "Row machine" and treat
// each as a pin stack: one number, 5 lb steps, "start light, find it". His are
// Hammer Strength plate machines, so the call has to be in plates, and each
// has a starting weight printed on it before any plate goes on.
//
// The exercise tables (core/swaps.mjs, core/library.mjs, core/lifts.mjs,
// core/ffe.mjs) now load these as plates with a peg each side. This file is
// the list itself, for the Reference tab, and which exercise uses which
// machine, so a card can say what its machine starts at.
//
// The weight the app tracks on a plate machine is the plates only, the same
// as the leg press: the starting weight differs from machine to machine, so
// adding it in would make a number that means nothing anywhere else.

export const GYM_MACHINES = [
  { id: 'hs_decline_press', area: 'Chest', name: 'Hammer Strength Iso-Lateral Decline Press', start: 6 },
  { id: 'hs_chest_back', area: 'Chest and back', name: 'Hammer Strength Iso-Lateral Chest/Back', start: 7, note: 'Chest press on one side, pulldown on the other.' },
  { id: 'hs_row', area: 'Back', name: 'Hammer Strength Iso-Lateral Row', start: 12 },
  { id: 'hs_shoulder_press', area: 'Shoulders', name: 'Hammer Strength Iso-Lateral Shoulder Press', start: 10 },
  { id: 'hs_seated_bicep', area: 'Biceps', name: 'Hammer Strength Seated Bicep', start: 4 },
  { id: 'hs_leg_extension', area: 'Quads', name: 'Hammer Strength Iso-Lateral Leg Extension', start: 4 },
  { id: 'hs_kneeling_leg_curl', area: 'Hamstrings', name: 'Hammer Strength Iso-Lateral Kneeling Leg Curl', start: 8 },
  { id: 'hs_glute_drive', area: 'Glutes', name: 'Hammer Strength Glute Drive', start: 45 },
  { id: 'hs_belt_squat', area: 'Legs', name: 'Hammer Strength Belt Squat', start: 68 },
  { id: 'hack_squat', area: 'Legs', name: 'Hack squat machine', start: null },
  { id: 'leg_press', area: 'Legs', name: 'Angled leg press', start: null },
  { id: 'hs_seated_calf', area: 'Calves', name: 'Hammer Strength Seated Calf', start: 60 },
];
const BY_ID = Object.fromEntries(GYM_MACHINES.map((m) => [m.id, m]));

// Which machine an exercise is done on, by the key its sets are logged under.
// Full, Fast, Extended pairs added by the swap list are ffe_wx_<id>; Daily
// Grind and Shortcut to Shred lifts are lift_<id>; the rest are the block's.
const USES = {
  hs_decline_press: ['ffe_wx_chest_decline', 'hs_decline_press', 'lift_decline_press_machine'],
  hs_chest_back: ['ffe_wx_chest_machine', 'ffe_wx_back_hs_pulldown', 'machine_chest_press', 'lift_machine_chest_press', 'lift_pulldown_machine'],
  hs_row: ['ffe_wx_back_row_machine', 'row_machine', 'lift_row_machine'],
  hs_shoulder_press: ['ffe_wx_shoulders_machine', 'machine_shoulder_press', 'lift_machine_shoulder_press'],
  hs_seated_bicep: ['ffe_wx_biceps_machine', 'curl_machine', 'lift_curl_machine'],
  hs_leg_extension: ['leg_extension', 'lift_leg_extension'],
  hs_kneeling_leg_curl: ['ffe_wx_legs_leg_curl', 'leg_curl_other', 'lift_kneeling_leg_curl'],
  hs_glute_drive: ['glute_drive'],
  hs_belt_squat: ['ffe_wx_legs_belt', 'belt_squat', 'lift_belt_squat'],
  hack_squat: ['ffe_wx_legs_hack', 'hack_squat', 'lift_hack_squat_machine'],
  leg_press: ['ffe_wx_legs_leg_press', 'ffe_w3_calves', 'leg_press', 'lift_leg_press', 'lift_leg_press_calf_raise'],
  hs_seated_calf: ['ffe_w2_calves', 'ffe_w5_calves', 'lift_seated_calf_raise'],
};
const MACHINE_OF = {};
for (const [id, keys] of Object.entries(USES)) for (const k of keys) MACHINE_OF[k] = id;

/** The machine an exercise key is done on, or null. */
export const machineFor = (key) => BY_ID[MACHINE_OF[key]] ?? null;

/** One line for a card: which machine, and what it starts at. Null when it is not one of these. */
export function machineNote(key) {
  const m = machineFor(key);
  if (!m) return null;
  return m.start != null
    ? `${m.name}. It starts at ${m.start} lb before any plates; the number here is the plates you add.`
    : `${m.name}. The number here is the plates you add.`;
}

/** Every exercise key that is done on one of these machines. */
export const machineKeys = () => Object.keys(MACHINE_OF);
