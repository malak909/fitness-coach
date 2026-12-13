// What your gym actually has.
//
// Every loading call in this app used to assume a generic gym: a 45 lb bar, a
// full plate tree down to 2.5s, dumbbells at every 5 lb forever, and a pin
// stack on anything called a machine. None of that is reliably true, and each
// wrong assumption produces a confident number you cannot physically load.
//
// The failure is quiet, which is what makes it worth fixing. If the trap bar is
// really 55 lb, "225 -> each side: 45 + 45" is a 215 lb pull called 225, every
// session, and the strength numbers at the end of the block are wrong by a
// constant nobody can see. If the dumbbells stop at 50, "GO UP to 52.5" is a
// prescription you cannot fill, so you either round it yourself or stop
// logging.
//
// So this file holds one profile, read from settings, and everything that turns
// a weight into an instruction goes through it. Defaults reproduce the previous
// hardcoded behaviour exactly, so an empty profile changes nothing.

/** The generic gym the app assumed before any of this was configurable. */
export const DEFAULT_EQUIPMENT = {
  // Bar weights, in pounds. A straight bar is reliably 45; a trap bar is NOT
  // reliably anything — open-frame hex bars run 45 to 60 and the weight is
  // rarely stamped on them. Default 45 and let it be corrected, because
  // guessing 55 would be just as wrong, only differently.
  bars: { straight: 45, trap: 45, ez: 25 },

  // Plates available, one side, heaviest first. A gym without 2.5s cannot make
  // 140 from 135, which changes what "go up" is allowed to mean.
  plates: [45, 35, 25, 10, 5, 2.5],

  // The dumbbell rack. `step` is the gap between pairs, `max` the heaviest pair.
  dumbbells: { min: 5, max: 100, step: 5 },

  // Selectorised machines: the gap between pin positions. Many stacks jump 10
  // or 15 lb, so rounding a decision to 2.5 invents a hole that is not there.
  machineStep: 5,

  // Assisted pull-up / dip machines: the gap on the assistance stack.
  assistStep: 5,

  // Per-exercise overrides, keyed by exercise key. This is where a machine that
  // is actually plate-loaded, or a bar that is not the standard one, gets
  // recorded:  { leg_press: { load: 'plate_machine', step: 45 } }
  perExercise: {},

  // Kit that is simply absent. A missing landmine is not a loading question,
  // it is a swap question, so this only flags it for the UI to act on.
  missing: [],
};

const BAR_KINDS = new Set(['straight', 'trap', 'ez']);

/**
 * Accept whatever is in settings and return a usable profile.
 *
 * Settings arrive from SQLite as strings and from IndexedDB as whatever was
 * last written, possibly by an older version of the app. Anything unparseable
 * falls back to the default rather than throwing: a malformed profile must not
 * be able to stop you logging a set.
 */
export function normalizeEquipment(raw) {
  const d = DEFAULT_EQUIPMENT;
  if (raw == null) return { ...d };
  let src = raw;
  if (typeof src === 'string') {
    try { src = JSON.parse(src); } catch { return { ...d }; }
  }
  if (typeof src !== 'object') return { ...d };

  const num = (v, fallback) => {
    const n = typeof v === 'string' ? Number(v) : v;
    return Number.isFinite(n) && n > 0 ? n : fallback;
  };

  const bars = { ...d.bars };
  for (const k of BAR_KINDS) {
    if (src.bars && src.bars[k] !== undefined) bars[k] = num(src.bars[k], d.bars[k]);
  }
  // Older settings stored these two flat. Keep reading them so an upgrade does
  // not silently drop a bar weight somebody already corrected.
  if (src.barWeight !== undefined) bars.straight = num(src.barWeight, bars.straight);
  if (src.trapBarWeight !== undefined) bars.trap = num(src.trapBarWeight, bars.trap);

  const plates = Array.isArray(src.plates) && src.plates.length
    ? [...new Set(src.plates.map((p) => num(p, 0)).filter((p) => p > 0))].sort((a, b) => b - a)
    : [...d.plates];

  const db = src.dumbbells ?? {};
  const dumbbells = {
    min: num(db.min, d.dumbbells.min),
    max: num(db.max, d.dumbbells.max),
    step: num(db.step, d.dumbbells.step),
  };
  if (dumbbells.max < dumbbells.min) dumbbells.max = dumbbells.min;

  const perExercise = {};
  if (src.perExercise && typeof src.perExercise === 'object') {
    for (const [key, v] of Object.entries(src.perExercise)) {
      if (!v || typeof v !== 'object') continue;
      const o = {};
      if (typeof v.load === 'string') o.load = v.load;
      if (v.step !== undefined) o.step = num(v.step, undefined);
      if (v.barWeight !== undefined) o.barWeight = num(v.barWeight, undefined);
      if (typeof v.bar === 'string' && BAR_KINDS.has(v.bar)) o.bar = v.bar;
      if (Number(v.sides) === 1 || Number(v.sides) === 2) o.sides = Number(v.sides);
      if (Object.keys(o).length) perExercise[key] = o;
    }
  }

  return {
    bars,
    plates,
    dumbbells,
    machineStep: num(src.machineStep, d.machineStep),
    assistStep: num(src.assistStep, d.assistStep),
    perExercise,
    missing: Array.isArray(src.missing) ? src.missing.filter((s) => typeof s === 'string') : [],
  };
}

/** The override recorded for one exercise, or an empty object. */
export function overrideFor(exercise, equip) {
  return (equip?.perExercise && exercise?.key && equip.perExercise[exercise.key]) || {};
}

/** What this exercise is loaded with, after any override. */
export function loadKindFor(exercise, equip) {
  return overrideFor(exercise, equip).load ?? exercise?.load ?? 'plain';
}

/**
 * How many pegs a plate-loaded machine's plates are split across.
 *
 * A leg press has a peg each side, so its plates go on in pairs — the call is
 * "45 + 25 each side", the smallest change is a plate on BOTH sides, and an
 * odd total cannot be made. A machine with one horn takes its plates one at a
 * time, which is what every plate-loaded machine was assumed to be before.
 */
export function plateSidesFor(exercise, equip) {
  const sides = overrideFor(exercise, equip).sides ?? exercise?.sides;
  return sides === 2 ? 2 : 1;
}

/**
 * The bar this exercise uses, in pounds.
 *
 * Order matters: an explicit per-exercise weight wins, then a named bar kind
 * from the profile, then the weight baked into the exercise definition, then
 * the straight bar. The plan marks the trap bar deadlift with barWeight: 45,
 * which is a default and not a measurement — so the profile's trap bar, once
 * set, has to outrank it.
 */
export function barWeightFor(exercise, equip) {
  const o = overrideFor(exercise, equip);
  if (o.barWeight != null) return o.barWeight;
  const bars = equip?.bars ?? DEFAULT_EQUIPMENT.bars;
  const kind = o.bar ?? barKindOf(exercise);
  if (kind && bars[kind] != null) {
    // Only prefer the profile over the exercise's own figure when the profile
    // actually says something different from the generic default.
    if (kind !== 'straight' || exercise?.barWeight == null) return bars[kind];
    if (bars.straight !== DEFAULT_EQUIPMENT.bars.straight) return bars.straight;
  }
  return exercise?.barWeight ?? bars.straight ?? DEFAULT_EQUIPMENT.bars.straight;
}

/**
 * Which named bar an exercise uses: said outright (`bar: 'trap'`, for lifts
 * whose key does not spell it out), otherwise inferred from the key.
 */
export function barKindOf(exercise) {
  if (exercise?.bar && BAR_KINDS.has(exercise.bar)) return exercise.bar;
  const key = exercise?.key ?? '';
  if (/trap_bar/.test(key)) return 'trap';
  if (/^ez_|_ez_|ez_curl/.test(key)) return 'ez';
  return 'straight';
}

/** Greedy plate selection for one side, against the plates this gym has. */
export function platesFrom(perSide, plateSet) {
  const plates = [];
  let left = perSide;
  for (const p of plateSet) {
    while (left >= p - 0.001) {
      plates.push(p);
      left -= p;
    }
  }
  return { plates, achieved: perSide - left };
}

/**
 * The nearest weight this gym can actually make, at or below the asked-for one
 * where the implement is discrete.
 *
 * Rounding DOWN rather than to-nearest is deliberate for loaded implements: the
 * rules only ever raise a weight when the last session was clean at the top of
 * the range, and overshooting that into a weight you cannot hold is worse than
 * undershooting by one plate. Dumbbells and stacks round to nearest, since
 * their steps are small and uniform.
 */
export function snapWeight(exercise, weight, equip = DEFAULT_EQUIPMENT) {
  if (weight == null) return null;
  const kind = loadKindFor(exercise, equip);
  const o = overrideFor(exercise, equip);

  switch (kind) {
    case 'bar': {
      const bar = barWeightFor(exercise, equip);
      if (weight <= bar) return bar;
      const { achieved } = platesFrom((weight - bar) / 2, equip.plates ?? DEFAULT_EQUIPMENT.plates);
      return bar + achieved * 2;
    }
    case 'plate_machine': {
      // A plate-loaded machine has a starting resistance we cannot know, so the
      // number tracked is the plates hung on it. Round to what the tree holds —
      // per side, where the machine has a peg each side.
      const sides = plateSidesFor(exercise, equip);
      const { achieved } = platesFrom(weight / sides, equip.plates ?? DEFAULT_EQUIPMENT.plates);
      return achieved * sides;
    }
    case 'db': {
      const r = equip.dumbbells ?? DEFAULT_EQUIPMENT.dumbbells;
      const step = o.step ?? r.step;
      const snapped = Math.round(weight / step) * step;
      return Math.min(r.max, Math.max(r.min, snapped));
    }
    case 'machine': {
      const step = o.step ?? equip.machineStep ?? DEFAULT_EQUIPMENT.machineStep;
      return Math.max(step, Math.round(weight / step) * step);
    }
    case 'bw': {
      // Negative is assistance, positive is added load.
      const step = o.step ?? (weight < 0
        ? (equip.assistStep ?? DEFAULT_EQUIPMENT.assistStep)
        : (equip.dumbbells?.step ?? DEFAULT_EQUIPMENT.dumbbells.step));
      return Math.round(weight / step) * step;
    }
    case 'landmine': {
      const { achieved } = platesFrom(weight, equip.plates ?? DEFAULT_EQUIPMENT.plates);
      return achieved;
    }
    default:
      return weight;
  }
}

/**
 * The smallest jump this implement can actually make, for the +/- steppers and
 * for turning "go up" into a real number.
 */
export function stepFor(exercise, equip = DEFAULT_EQUIPMENT) {
  const kind = loadKindFor(exercise, equip);
  const o = overrideFor(exercise, equip);
  if (o.step != null) return o.step;
  switch (kind) {
    case 'bar':
    case 'plate_machine':
    case 'landmine': {
      const plates = equip.plates ?? DEFAULT_EQUIPMENT.plates;
      const smallest = plates.length ? Math.min(...plates) : 2.5;
      const paired = kind === 'bar' || (kind === 'plate_machine' && plateSidesFor(exercise, equip) === 2);
      return paired ? smallest * 2 : smallest;
    }
    case 'db':
      return equip.dumbbells?.step ?? DEFAULT_EQUIPMENT.dumbbells.step;
    case 'machine':
      return equip.machineStep ?? DEFAULT_EQUIPMENT.machineStep;
    case 'bw':
      return equip.assistStep ?? DEFAULT_EQUIPMENT.assistStep;
    default:
      return 5;
  }
}

/** True when the gym is missing the kit this exercise needs. */
export function isUnavailable(exercise, equip) {
  const missing = equip?.missing ?? [];
  if (!missing.length) return false;
  if (exercise?.key && missing.includes(exercise.key)) return true;
  const kind = loadKindFor(exercise, equip);
  if (kind === 'landmine' && missing.includes('landmine')) return true;
  if (kind === 'band' && missing.includes('bands')) return true;
  if (barKindOf(exercise) === 'trap' && missing.includes('trap_bar')) return true;
  return false;
}
