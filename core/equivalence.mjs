// "The benches were busy so I did dumbbells — what weight gets me the same
// thing, and did I hit it?"
//
// That question only has an answer if press strength is ONE number that
// different implements express differently, rather than a separate score per
// machine. This file is that translation.
//
// Three tiers, best first. Which one answered is always reported, because a
// number from your own logs and a number from a textbook ratio deserve
// different amounts of trust:
//
//   logged  - you have done both lifts at a comparable effort, so the ratio
//             between them is measured from YOUR training, not assumed.
//   table   - a published strength ratio for that pair. A starting point.
//   effort  - no honest conversion exists (machine stacks are not comparable
//             to each other, let alone to a barbell). Match reps and RPE
//             instead, and the first tier takes over once there is history.
//
// Never invent a number for a machine. "pin 70" on one machine is not 70 lb of
// anything, and pretending otherwise would put a confident wrong weight in
// front of someone with a back history.

import { increment } from './progression.mjs';

/** The lift each family's numbers are expressed in. */
export const FAMILIES = {
  horizontal_press: { reference: 'bb_bench', label: 'horizontal press' },
  vertical_press: { reference: 'ohp', label: 'overhead press' },
  squat: { reference: 'back_squat', label: 'squat' },
  hinge: { reference: 'conventional_dl', label: 'hinge' },
  row: { reference: 'bb_row', label: 'row' },
};

/**
 * `eq` converts this lift's DISPLAYED weight into the family reference.
 * A dumbbell lift displays one hand, so its eq carries the doubling.
 *
 * null eq = no honest conversion. Machines differ by brand, lever arm and
 * cable routing; bodyweight and unilateral work change the task itself.
 *
 * Ratios are the usual published ones, and they are a starting point: the
 * `logged` tier replaces them with your own as soon as it can.
 */
const MOVE = {
  // --- horizontal press, in barbell bench pounds
  bb_bench: { family: 'horizontal_press', eq: 1.00, note: 'the reference lift' },
  bb_incline_bench: { family: 'horizontal_press', eq: 1.21, note: 'incline runs about 83% of flat' },
  close_grip_bench: { family: 'horizontal_press', eq: 1.18, note: 'close grip runs about 85% of flat' },
  // 2 / 0.83: the share the "change exercise" list uses (core/swaps.mjs DB_SHARE),
  // so the app has one dumbbell rule, not two.
  db_bench: { family: 'horizontal_press', eq: 2.41, perHand: true, note: 'two dumbbells ≈ 83% of the bar' },
  db_flat_bench: { family: 'horizontal_press', eq: 2.41, perHand: true, note: 'two dumbbells ≈ 83% of the bar' },
  db_incline_press: { family: 'horizontal_press', eq: 3.03, perHand: true, note: 'dumbbell incline ≈ 66% of a flat bar' },
  machine_chest_press: { family: 'horizontal_press', eq: null },
  pushup_or_fly: { family: 'horizontal_press', eq: null },
  dips: { family: 'horizontal_press', eq: null },

  // --- overhead
  ohp: { family: 'vertical_press', eq: 1.00, note: 'the reference lift' },
  landmine_press: { family: 'vertical_press', eq: null },

  // --- squat, in back squat pounds
  back_squat: { family: 'squat', eq: 1.00, note: 'the reference lift' },
  front_squat: { family: 'squat', eq: 1.18, note: 'front squat runs about 85% of back' },
  box_squat: { family: 'squat', eq: 1.11, note: 'a box squat runs about 90% of a free squat' },
  goblet_squat: { family: 'squat', eq: 2.86, note: 'a goblet squat is roughly a third of a back squat' },
  hack_squat: { family: 'squat', eq: null },
  leg_press: { family: 'squat', eq: null },
  rfe_split_squat: { family: 'squat', eq: null },
  walking_lunge: { family: 'squat', eq: null },

  // --- hinge, in conventional deadlift pounds
  conventional_dl: { family: 'hinge', eq: 1.00, note: 'the reference lift' },
  trap_bar_dl: { family: 'hinge', eq: 0.95, note: 'high handles let you pull about 5% more' },
  bb_rdl: { family: 'hinge', eq: 1.33, note: 'an RDL runs about 75% of a full pull' },
  db_rdl: { family: 'hinge', eq: 3.33, perHand: true, note: 'dumbbell RDLs sit near 60% of a barbell' },
  hip_thrust: { family: 'hinge', eq: null },
  back_extension: { family: 'hinge', eq: null },

  // --- row
  bb_row: { family: 'row', eq: 1.00, note: 'the reference lift' },
  db_row: { family: 'row', eq: 2.20, perHand: true, note: 'single-arm rows sit near 45% of a bar each' },
  chest_supported_row: { family: 'row', eq: null },
  seated_cable_row: { family: 'row', eq: null },
};

export const movementOf = (key) => MOVE[key] ?? null;

/** Do these two lifts train the same thing closely enough to swap? */
export function sameFamily(aKey, bKey) {
  const a = MOVE[aKey], b = MOVE[bKey];
  return !!(a && b && a.family === b.family);
}

const roundTo = (w, step) => Math.max(step, Math.round(w / step) * step);

/** This lift's weight, expressed in its family's reference lift. */
export function toReference(key, weight) {
  const m = MOVE[key];
  if (!m || m.eq == null || weight == null) return null;
  return Math.round(weight * m.eq);
}

/** What to load on `toKey` to match `refWeight` of the family reference. */
export function fromReference(toEx, refWeight) {
  const m = MOVE[toEx.key];
  if (!m || m.eq == null || refWeight == null) return null;
  return roundTo(refWeight / m.eq, increment(toEx));
}

/**
 * Has this person done both lifts at a comparable effort? If so the ratio
 * between what they actually lifted beats any published number.
 *
 * Deliberately strict: working sets only, RPE within one point, and both
 * lifts seen at least twice. A ratio drawn from one easy set and one brutal
 * one is worse than no ratio at all.
 */
export function learnedRatio(snap, fromKey, toKey) {
  const best = (key) => {
    const rows = [];
    for (const s of snap.sessions ?? []) {
      for (const r of s.sets ?? []) {
        if (r.exercise_key === key && r.weight != null && r.rpe != null && r.reps >= 3) {
          rows.push({ weight: r.weight, rpe: r.rpe, date: s.date });
        }
      }
    }
    return rows;
  };
  const a = best(fromKey), b = best(toKey);
  if (a.length < 2 || b.length < 2) return null;

  // Compare the heaviest honest working set of each, at a matched effort.
  const top = (rows) => rows.slice().sort((x, y) => y.weight - x.weight)[0];
  const ta = top(a), tb = top(b);
  if (Math.abs(ta.rpe - tb.rpe) > 1) return null;

  return { ratio: ta.weight / tb.weight, from: ta, to: tb, sessions: Math.min(a.length, b.length) };
}

/**
 * What to put on `toEx` so it matches where you are on `fromEx`.
 *
 * Returns { weight, basis, confidence, note, reference } — weight null when
 * only effort can be matched. `basis` is always stated so the UI can say where
 * the number came from.
 */
export function equivalentTarget(snap, fromEx, fromWeight, toEx) {
  if (!fromEx || !toEx) return null;
  const famLabel = FAMILIES[MOVE[toEx.key]?.family]?.label ?? null;

  // Tier 1: measured from this person's own training.
  const learned = learnedRatio(snap ?? {}, fromEx.key, toEx.key);
  if (learned && fromWeight != null) {
    return {
      weight: roundTo(fromWeight / learned.ratio, increment(toEx)),
      basis: 'logged',
      confidence: 'from your own logs',
      note: `You have lifted both: ${fmt(learned.from.weight)} on ${fromEx.name} and `
        + `${fmt(learned.to.weight)} on ${toEx.name} at a matched effort.`,
      reference: famLabel,
    };
  }

  // Tier 2: a published ratio, via the family reference.
  const ref = toReference(fromEx.key, fromWeight);
  const converted = ref == null ? null : fromReference(toEx, ref);
  if (converted != null) {
    const m = MOVE[toEx.key];
    return {
      weight: converted,
      basis: 'table',
      confidence: 'an estimate to start from',
      note: m.note ? `Rule of thumb: ${m.note}.` : null,
      reference: famLabel,
    };
  }

  // Tier 3: nothing honest to convert. Match the effort instead.
  const why = MOVE[toEx.key]?.eq == null
    ? `${toEx.name} is a machine or bodyweight movement — its numbers do not compare to a barbell's.`
    : `No reliable conversion between ${fromEx.name} and ${toEx.name}.`;
  return {
    weight: null,
    basis: 'effort',
    confidence: 'match the effort, not the number',
    note: `${why} Do the same reps at the same RPE, and once you have logged both the app will work out your own ratio.`,
    reference: famLabel,
  };
}

function fmt(n) {
  return n == null ? '—' : Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);
}
