// Progression rules and loading calls, exactly as the coach prompt specifies them.
// Every decision names the rule that triggered it.

import { startingWeight } from './starting.mjs';
import { ALL_EXERCISES, setsForWeek, BLOCK_WEEKS } from './plan.mjs';
import {
  DEFAULT_EQUIPMENT, barWeightFor, loadKindFor, overrideFor, plateSidesFor, platesFrom, snapWeight, stepFor,
} from './equipment.mjs';

export const PLATES = [45, 35, 25, 10, 5, 2.5];
export const DEFAULT_BAR = 45;

/** Governing pain for a set = the worst of the three tracked areas. */
export function setPain(s) {
  return Math.max(s.pain_back ?? 0, s.pain_hip ?? 0, s.pain_shoulder ?? 0);
}

/** Roll a session's sets for one exercise into the facts the rules need. */
export function summarize(sets, exercise, week) {
  if (!sets.length) return null;
  const target = setsForWeek(exercise, week);
  const reps = sets.map((s) => s.reps ?? 0);
  const rpes = sets.map((s) => s.rpe).filter((r) => r != null);
  const pains = sets.map(setPain);
  return {
    count: sets.length,
    targetSets: target,
    weight: sets[sets.length - 1].weight,
    reps,
    minReps: Math.min(...reps),
    maxReps: Math.max(...reps),
    maxRpe: rpes.length ? Math.max(...rpes) : null,
    maxPain: pains.length ? Math.max(...pains) : 0,
    allAtTop: sets.length >= target && reps.every((r) => r >= exercise.repHigh),
    missedBottom: reps.some((r) => r < exercise.repLow),
    formBroke: sets.some((s) => s.form_clean === 0),
  };
}

/**
 * Apply the progression rules. Order matters: the protective rules win.
 *
 *   SWAP       pain 4+ on the same movement 2 sessions in a row
 *   GO DOWN    missed bottom of range 2 sessions in a row, form broke, or pain 4-5
 *   HOLD       in range but not at top, or RPE 9
 *   GO UP      all sets at top of range, RPE <=8, clean form, pain <=3
 *
 * `prev` is the previous session's summary for the same exercise, or null.
 *
 * `equipment` is the gym profile. Omitted, the rules behave exactly as they did
 * when every gym was assumed identical; supplied, every weight they produce is
 * one this gym can actually load.
 */
export function decide({ exercise, current, prev, week, equipment }) {
  if (!current) return null;

  const nameRule = (rule, reason, weight, extra = {}) => ({
    rule,
    reason,
    nextWeight: weight,
    ...extra,
  });

  // Red flag first — this is not a progression decision, it's a stop.
  if (current.maxPain >= 6) {
    return nameRule(
      'STOP',
      `Pain hit ${current.maxPain}/10 on this movement. Stop it and get it checked — no coaching around it.`,
      current.weight,
      { redFlag: true },
    );
  }

  if (current.maxPain >= 4 && prev && prev.maxPain >= 4) {
    return nameRule(
      'SWAP',
      `Pain ${prev.maxPain}/10 last session and ${current.maxPain}/10 this session — two in a row on the same movement.`,
      current.weight,
      { swapTo: exercise.swapTo ?? null },
    );
  }

  if (current.maxPain >= 4 && current.maxPain <= 5) {
    return nameRule(
      'GO DOWN',
      `Pain ${current.maxPain}/10 — modify. Drop 5–10%.`,
      down(current.weight, exercise, equipment),
    );
  }

  if (current.formBroke) {
    return nameRule('GO DOWN', 'Form broke on at least one set. Drop 5–10%.', down(current.weight, exercise, equipment));
  }

  if (current.missedBottom && prev && prev.missedBottom) {
    return nameRule(
      'GO DOWN',
      `Missed the bottom of ${exercise.repLow} reps two sessions in a row. Drop 5–10%.`,
      down(current.weight, exercise, equipment),
    );
  }

  // Week 8 is a deload — hold the weight whatever the reps say.
  if (week === BLOCK_WEEKS) {
    return nameRule('HOLD', 'Deload week — same weights, fewer sets. No load changes.', current.weight);
  }

  if (current.maxRpe != null && current.maxRpe >= 9) {
    return nameRule('HOLD', `RPE ${current.maxRpe} — same weight, add reps.`, current.weight);
  }

  if (current.allAtTop && (current.maxRpe == null || current.maxRpe <= 8) && current.maxPain <= 3) {
    const step = increment(exercise, equipment);
    return nameRule(
      'GO UP',
      `All ${current.count} sets at ${exercise.repHigh} reps, RPE ${current.maxRpe ?? '—'}, pain ${current.maxPain}. Add ${step} lb.`,
      current.weight == null ? null : settle(current.weight + step, exercise, equipment),
      { step },
    );
  }

  return nameRule(
    'HOLD',
    `In range but not all sets at ${exercise.repHigh}. Same weight, add reps.`,
    current.weight,
  );
}

/**
 * +5 lb upper, +5-10 lb lower. Barbell lower lifts take the 10.
 *
 * A gym can only make the jump its kit allows: on a stack that moves in 10s,
 * "add 5" is not a smaller step, it is no step at all. So the real step wins
 * whenever it is coarser than the prescribed one.
 */
export function increment(exercise, equip) {
  const base = exercise.region === 'lower' ? (exercise.load === 'bar' ? 10 : 5) : 5;
  if (!equip) return base;
  const real = stepFor(exercise, equip);
  return real > base ? real : base;
}

function down(weight, exercise, equip) {
  if (weight == null) return null;
  return settle(weight * 0.925, exercise, equip); // middle of the 5-10% drop
}

/**
 * Turn a computed weight into one that exists.
 *
 * Two steps, and the order is the point. Round to the nearest 2.5 first, so a
 * 5-10% drop lands on the number a human would have picked, then snap to what
 * the gym can actually load. Snapping alone would round 124.875 down to 120 and
 * quietly take an extra plate off every deload.
 */
function settle(w, exercise, equip) {
  const r = round(w);
  if (r == null || !exercise) return r;
  return snapWeight(exercise, r, equip ?? DEFAULT_EQUIPMENT);
}

function round(w) {
  if (w == null) return null;
  return Math.round(w / 2.5) * 2.5;
}

/**
 * Early deload check: sleep, energy or joint pain trending down over a week.
 * `days` = check-ins for the week, oldest first.
 */
export function earlyDeloadCheck(days, painAvgThisWeek, painAvgLastWeek) {
  const reasons = [];
  const energies = days.map((d) => d.energy).filter((e) => e != null);
  const sleeps = days.map((d) => d.sleep_hours).filter((s) => s != null);

  if (energies.length >= 4 && avg(energies.slice(-3)) < avg(energies.slice(0, 3)) - 0.5) {
    reasons.push('energy trending down across the week');
  }
  if (sleeps.length >= 4 && avg(sleeps.slice(-3)) < avg(sleeps.slice(0, 3)) - 0.75) {
    reasons.push('sleep trending down across the week');
  }
  if (painAvgThisWeek != null && painAvgLastWeek != null && painAvgThisWeek > painAvgLastWeek + 0.75) {
    reasons.push('joint pain trending up vs. last week');
  }

  return reasons.length
    ? { trigger: true, rule: 'EARLY DELOAD', reason: reasons.join('; ') + '. Pull the deload forward.' }
    : { trigger: false };
}

function avg(xs) {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
}

/**
 * Loading call. One of these formats, nothing else — the math is done here,
 * never shown as a bar + plate equation.
 */
/**
 * Everything needed to SHOW a load, not merely print it.
 *
 * One function, so the drawn barbell, the written call and the logged weight can
 * never disagree with each other: loadingCall() below is a thin wrapper that
 * returns this object's `text`, and the phone app draws its plate graphic from
 * the same `perSide` array.
 *
 * Returns { kind, weight, total, bar, perSide, plain, text, exact }
 *   kind     how the load is applied: bar|db|machine|landmine|bw|band|plain|unset
 *   weight   the weight asked for
 *   total    what it actually weighs once loaded (bar + plates x 2)
 *   bar      the bar's own weight — kind 'bar' only
 *   perSide  the plates for ONE sleeve, heaviest first: what you physically hang
 *   plain    a sentence to follow while tired and mid-set, e.g.
 *            "45 lb bar + 45 each side = 135 lb"
 *   exact    false when the available plates cannot hit the asked-for weight
 *   text     the terse one-line call (the long-standing format, unchanged)
 */
export function loadBreakdown(exercise, weight, opts = {}) {
  const none = { bar: null, perSide: [], exact: true };
  if (weight == null) {
    // A band has no number to wait for; asking for "RPE 7" of one is noise.
    if (exercise.load === 'band') {
      return {
        kind: 'band', weight: null, total: null, ...none,
        plain: 'Band — pick the tension that makes the last rep hard',
        text: 'band — pick the tension that makes the last rep hard',
      };
    }
    return exercise.load === 'bw'
      ? { kind: 'unset', weight: null, total: null, ...none, plain: 'Bodyweight', text: 'bodyweight' }
      : {
          kind: 'unset', weight: null, total: null, ...none,
          plain: 'Pick a weight that feels like RPE 7', text: 'pick a weight at RPE 7',
        };
  }
  const equip = opts.equipment ?? DEFAULT_EQUIPMENT;
  const plateSet = equip.plates ?? DEFAULT_EQUIPMENT.plates;
  switch (loadKindFor(exercise, opts.equipment ? equip : null)) {
    case 'bar': {
      const bar = opts.barWeight ?? barWeightFor(exercise, equip);
      const justTheBar = {
        kind: 'bar', weight, total: bar, bar, perSide: [],
        plain: `Just the bar (${fmt(bar)} lb)`, text: `just the bar (${bar} lb)`,
      };
      if (weight <= bar) return { ...justTheBar, exact: weight === bar };
      const { plates, achieved } = platesFrom((weight - bar) / 2, plateSet);
      if (!plates.length) return { ...justTheBar, exact: false };
      const total = bar + achieved * 2;
      const exact = Math.abs(total - weight) <= 0.01;
      const perSideText = plates.map(fmt).join(' + ');
      return {
        kind: 'bar', weight, total, bar, perSide: plates, exact,
        plain: `${fmt(bar)} lb bar + ${perSideText} each side = ${fmt(total)} lb`,
        text: `${fmt(total)} lb -> each side: ${perSideText}${exact ? '' : ` (nearest to ${weight})`}`,
      };
    }
    case 'db': {
      // The rack has a top end. Saying "55s" at a gym whose heaviest pair is 50
      // sends you hunting for a dumbbell that does not exist, so name the
      // ceiling instead and let the UI offer a swap.
      const rack = equip.dumbbells ?? DEFAULT_EQUIPMENT.dumbbells;
      const overRack = weight > rack.max;
      return {
        kind: 'db', weight, total: weight, ...none, exact: !overRack,
        plain: overRack
          ? `${fmt(weight)} lb each hand — the rack stops at ${fmt(rack.max)}. Add reps, or swap the movement.`
          : `${fmt(weight)} lb dumbbell in each hand`,
        text: `${fmt(weight)}s -> one in each hand`,
      };
    }
    case 'machine': {
      const step = overrideFor(exercise, equip).step ?? equip.machineStep ?? DEFAULT_EQUIPMENT.machineStep;
      const onStep = Math.abs(weight / step - Math.round(weight / step)) < 0.001;
      return {
        kind: 'machine', weight, total: weight, ...none, exact: onStep,
        plain: onStep
          ? `Set the pin to ${fmt(weight)}`
          : `Set the pin to ${fmt(Math.round(weight / step) * step)} — this stack moves in ${fmt(step)}s`,
        text: `pin ${fmt(weight)}`,
      };
    }
    case 'plate_machine': {
      // Plate-loaded, so the number tracked is what you hang on it, not a total
      // resistance. The carriage weighs something we cannot know, which is
      // exactly why this is a separate kind from a barbell.
      if (plateSidesFor(exercise, opts.equipment ? equip : null) === 2) {
        // A peg each side (a leg press): called the way a bar is, per side,
        // because that is how the plates go on. Same greedy rule as the bar
        // and as the plate calculator, so all three name the same plates.
        const { plates, achieved } = platesFrom(weight / 2, plateSet);
        const total = achieved * 2;
        const each = plates.map(fmt).join(' + ');
        return {
          kind: 'plate_machine', sides: 2, weight, total, bar: null, perSide: plates,
          exact: Math.abs(total - weight) <= 0.01,
          plain: plates.length ? `${each} each side = ${fmt(total)} lb of plates` : 'No plates on it yet',
          text: plates.length ? `${fmt(total)} in plates -> each side: ${each}` : 'no plates yet',
        };
      }
      const { plates, achieved } = platesFrom(weight, plateSet);
      const list = plates.length ? plates.map(fmt).join(' + ') : 'nothing yet';
      return {
        kind: 'plate_machine', weight, total: achieved, bar: null, perSide: plates,
        exact: Math.abs(achieved - weight) <= 0.01,
        plain: `Load ${list} = ${fmt(achieved)} lb of plates`,
        text: `${fmt(achieved)} in plates: ${list}`,
      };
    }
    case 'landmine': {
      const { plates } = platesFrom(weight, plateSet);
      return {
        kind: 'landmine', weight, total: weight, ...none, perSide: plates,
        plain: `${fmt(weight)} lb on the end of the bar`, text: `${fmt(weight)} on the end`,
      };
    }
    case 'bw':
      if (weight > 0) {
        return {
          kind: 'bw', weight, total: weight, ...none,
          plain: `Bodyweight, holding ${fmt(weight)} lb`, text: `bodyweight +${fmt(weight)}`,
        };
      }
      if (weight < 0) {
        return {
          kind: 'bw', weight, total: weight, ...none,
          plain: `Assisted by ${fmt(Math.abs(weight))} lb`, text: `assist ${fmt(Math.abs(weight))}`,
        };
      }
      return { kind: 'bw', weight, total: 0, ...none, plain: 'Bodyweight', text: 'bodyweight' };
    case 'band':
      return {
        kind: 'band', weight, total: null, ...none,
        plain: 'Band — pick the tension that makes the last rep hard',
        text: 'band — pick the tension that makes the last rep hard',
      };
    default:
      return {
        kind: 'plain', weight, total: weight, ...none,
        plain: `${fmt(weight)} lb`, text: `${fmt(weight)} lb`,
      };
  }
}

export function loadingCall(exercise, weight, opts = {}) {
  return loadBreakdown(exercise, weight, opts).text;
}

/** Greedy plate selection for one side. */
export function platesFor(perSide) {
  const plates = [];
  let left = perSide;
  for (const p of PLATES) {
    while (left >= p - 0.001) {
      plates.push(p);
      left -= p;
    }
  }
  return { plates, achieved: perSide - left };
}

function fmt(n) {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);
}

/** Rest between sets: 2-3 min on main lifts, 60-90 s on accessories. */
export function restFor(exercise) {
  return exercise.main ? '2–3 min' : '60–90 s';
}

/**
 * The same rest as one number, for a countdown.
 * Takes the low end of the range: the timer exists to stop a 2-minute rest
 * becoming 6 while you scroll, not to hold you back from starting when ready.
 */
export function restSecondsFor(exercise) {
  return exercise.main ? 150 : 75;
}

/** The full prescription for one exercise on a given week. */
export function prescribe(exercise, state, week, { bodyweight, equipment } = {}) {
  const sets = setsForWeek(exercise, week);
  // Once you have lifted it, history decides. Before that, suggest a starting
  // point rather than handing the judgement call back — see core/starting.mjs.
  const logged = state?.working_weight ?? null;
  // A suggested opening weight is computed from bodyweight ratios, so it needs
  // snapping to real kit. A logged weight does not: it is what you actually
  // lifted, and rounding somebody's own history would be a lie.
  const opening = startingWeight(exercise, { bodyweight });
  const weight = logged ?? (equipment ? snapWeight(exercise, opening, equipment) : opening);
  const suggested = logged == null && weight != null;
  const repTarget =
    exercise.repLow === exercise.repHigh
      ? `${exercise.repLow}`
      : `${exercise.repLow}–${exercise.repHigh}`;
  return {
    key: exercise.key,
    name: exercise.name,
    sets,
    repTarget,
    repLow: exercise.repLow,
    repHigh: exercise.repHigh,
    unit: exercise.unit,
    perSide: !!exercise.perSide,
    main: !!exercise.main,
    notes: exercise.notes ?? null,
    weight,
    // true when nobody has lifted this yet and the number is our opening offer,
    // so the UI can say so instead of presenting a guess as a prescription.
    suggested,
    load: exercise.load,
    // With `key` and `load`, enough for the screen to redo the plate call
    // when the weight is changed on the stepper (same function, same answer).
    barWeight: exercise.barWeight ?? null,
    sides: exercise.sides ?? null,
    bar: exercise.bar ?? null,
    // JSON-serializable, so the PC app gets the same drawable breakdown over HTTP
    // as the phone app gets in-process. The UI never recomputes plate math.
    breakdown: loadBreakdown(exercise, weight, { equipment }),
    call: loadingCall(exercise, weight, { equipment }),
    rest: restFor(exercise),
    restSeconds: restSecondsFor(exercise),
    step: increment(exercise, equipment),
    lastDecision: state?.last_decision ?? null,
    swappedTo: state?.swapped_to ?? null,
    // Where this lift came from, set by sessionExercises() when you changed the
    // card. Carried through here because prescribe() builds a fresh object and
    // the UI needs to say "swapped for X" and offer to undo it.
    added: !!exercise.added,
    replacedKey: exercise.replacedKey ?? null,
    replacedName: exercise.replacedName ?? null,
    deloaded: week === BLOCK_WEEKS && sets < exercise.sets,
  };
}

/** Parse gym-floor shorthand: "squat 135x10 RPE 7 pain 1" */
export function parseShorthand(line, candidates) {
  const text = String(line || '').trim();
  if (!text) return { error: 'empty' };

  const wx = text.match(/(\d+(?:\.\d+)?)\s*[x×]\s*(\d+)/i);
  if (!wx) return { error: 'need a weight x reps, e.g. "squat 135x10 RPE 7 pain 1"' };

  const rpe = text.match(/rpe\s*(\d+(?:\.\d+)?)/i);
  const pain = text.match(/pain\s*(\d+)/i);

  // The exercise is whatever words come before the weight.
  const label = text.slice(0, wx.index).trim().toLowerCase();
  const match = matchExercise(label, candidates);

  return {
    exerciseKey: match?.key ?? null,
    exerciseName: match?.name ?? null,
    ambiguous: match?.ambiguous ?? false,
    label,
    weight: Number(wx[1]),
    reps: Number(wx[2]),
    rpe: rpe ? Number(rpe[1]) : null,
    pain: pain ? Number(pain[1]) : null,
    error: match ? null : `no exercise in today's session matches "${label}"`,
  };
}

function matchExercise(label, candidates) {
  if (!label) return null;
  // Candidates may be keys or whole exercise objects: a session can now contain
  // library lifts, which ALL_EXERCISES does not know about.
  const list = candidates.map((c) => (typeof c === 'string' ? ALL_EXERCISES[c] : c)).filter(Boolean);
  const words = label.split(/\s+/).filter(Boolean);

  const scored = list
    .map((e) => {
      const hay = (e.name + ' ' + e.key.replace(/_/g, ' ')).toLowerCase();
      let score = 0;
      for (const w of words) if (hay.includes(w)) score += w.length;
      return { e, score };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score);

  if (!scored.length) return null;
  const top = scored[0];
  return {
    key: top.e.key,
    name: top.e.name,
    ambiguous: scored.length > 1 && scored[1].score === top.score,
  };
}
