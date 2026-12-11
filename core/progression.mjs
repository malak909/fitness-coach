// Progression rules and loading calls, exactly as the coach prompt specifies them.
// Every decision names the rule that triggered it.

import { ALL_EXERCISES, setsForWeek, BLOCK_WEEKS } from './plan.mjs';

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
 */
export function decide({ exercise, current, prev, week }) {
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
      down(current.weight),
    );
  }

  if (current.formBroke) {
    return nameRule('GO DOWN', 'Form broke on at least one set. Drop 5–10%.', down(current.weight));
  }

  if (current.missedBottom && prev && prev.missedBottom) {
    return nameRule(
      'GO DOWN',
      `Missed the bottom of ${exercise.repLow} reps two sessions in a row. Drop 5–10%.`,
      down(current.weight),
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
    const step = increment(exercise);
    return nameRule(
      'GO UP',
      `All ${current.count} sets at ${exercise.repHigh} reps, RPE ${current.maxRpe ?? '—'}, pain ${current.maxPain}. Add ${step} lb.`,
      current.weight == null ? null : round(current.weight + step),
      { step },
    );
  }

  return nameRule(
    'HOLD',
    `In range but not all sets at ${exercise.repHigh}. Same weight, add reps.`,
    current.weight,
  );
}

/** +5 lb upper, +5-10 lb lower. Barbell lower lifts take the 10. */
export function increment(exercise) {
  if (exercise.region === 'lower') return exercise.load === 'bar' ? 10 : 5;
  return 5;
}

function down(weight) {
  if (weight == null) return null;
  return round(weight * 0.925); // middle of the 5-10% drop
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
export function loadingCall(exercise, weight, opts = {}) {
  if (weight == null) {
    if (exercise.load === 'bw') return 'bodyweight';
    return 'pick a weight at RPE 7';
  }
  switch (exercise.load) {
    case 'bar': {
      const bar = opts.barWeight ?? exercise.barWeight ?? DEFAULT_BAR;
      if (weight <= bar) return `just the bar (${bar} lb)`;
      const perSide = (weight - bar) / 2;
      const { plates, achieved } = platesFor(perSide);
      const total = bar + achieved * 2;
      if (!plates.length) return `just the bar (${bar} lb)`;
      const note = Math.abs(total - weight) > 0.01 ? ` (nearest to ${weight})` : '';
      return `${fmt(total)} lb -> each side: ${plates.map(fmt).join(' + ')}${note}`;
    }
    case 'db':
      return `${fmt(weight)}s -> one in each hand`;
    case 'machine':
      return `pin ${fmt(weight)}`;
    case 'landmine':
      return `${fmt(weight)} on the end`;
    case 'bw':
      if (weight > 0) return `bodyweight +${fmt(weight)}`;
      if (weight < 0) return `assist ${fmt(Math.abs(weight))}`;
      return 'bodyweight';
    case 'band':
      return 'band — pick the tension that makes the last rep hard';
    default:
      return `${fmt(weight)} lb`;
  }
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

/** The full prescription for one exercise on a given week. */
export function prescribe(exercise, state, week) {
  const sets = setsForWeek(exercise, week);
  const weight = state?.working_weight ?? null;
  const repTarget =
    exercise.repLow === exercise.repHigh
      ? `${exercise.repLow}`
      : `${exercise.repLow}–${exercise.repHigh}`;
  return {
    key: exercise.key,
    name: exercise.name,
    sets,
    repTarget,
    unit: exercise.unit,
    perSide: !!exercise.perSide,
    main: !!exercise.main,
    notes: exercise.notes ?? null,
    weight,
    call: loadingCall(exercise, weight),
    rest: restFor(exercise),
    lastDecision: state?.last_decision ?? null,
    swappedTo: state?.swapped_to ?? null,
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
  const list = candidates.map((k) => ALL_EXERCISES[k]).filter(Boolean);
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
