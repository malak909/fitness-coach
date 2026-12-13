// What a card says about its weight, for Daily Grind and Shortcut to Shred.
//
// Small and free of the engine on purpose: the screen calls these again every
// time the weight on the stepper changes, so the plate call, the drop weight
// and the last-set instruction always describe the weight that is actually
// set, not the one the card opened with.
//
// A "spec" is what the loading code needs to know about a lift, and is the
// shape both a lift (core/lifts.mjs) and a card from the day API have:
//   { key, load, sides?, bar?, oneArm?, say? }

import {
  DEFAULT_EQUIPMENT, barWeightFor, loadKindFor, plateSidesFor, platesFrom, snapWeight, stepFor,
} from './equipment.mjs';
import { loadBreakdown } from './progression.mjs';

const fmt = (n) => (n == null ? '—' : Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10));
const dash = (lo, hi) => (lo === hi ? `${lo}` : `${lo}–${hi}`);

const ex = (spec) => ({
  key: spec.key, load: spec.load, sides: spec.sides ?? undefined, bar: spec.bar ?? undefined,
});

/** True when the weight is the body: nothing to load unless you add or assist. */
export const isBodyweight = (spec) => spec?.load === 'bw' || spec?.load === 'band';

/**
 * The line that says what to load, in gym-floor words.
 *   range  { repLow, repHigh } — used only when there is no weight yet, to
 *          say the program's own instruction instead of a number.
 * Returns { plain, kind }.
 */
export function rxBreakdown(spec, weight, equipment = DEFAULT_EQUIPMENT, range = null) {
  const equip = equipment ?? DEFAULT_EQUIPMENT;
  if (weight == null) {
    if (spec.load === 'bw') return { kind: 'bw', plain: 'Bodyweight' };
    if (spec.load === 'band') return { kind: 'band', plain: 'Band: pick the tension that makes the last rep hard' };
    return {
      kind: 'unset',
      plain: range ? `Pick a weight that fails at ${dash(range.repLow, range.repHigh)} reps` : 'Pick a weight',
    };
  }
  const kind = loadKindFor(ex(spec), equip);
  if (kind === 'bar') {
    const bar = barWeightFor(ex(spec), equip);
    // A big barbell lift done lighter than the bar itself (25-30 reps of a
    // shoulder press, say). "Just the bar (45 lb)" would name the wrong weight.
    if (weight < bar - 0.001) {
      return { kind: 'plain', plain: `${fmt(weight)} lb total, lighter than the ${fmt(bar)} lb bar. Use a fixed or EZ bar.` };
    }
  }
  if (kind === 'db' && spec.oneArm) {
    return { kind: 'db', plain: `${fmt(weight)} lb dumbbell, one arm at a time` };
  }
  if (kind === 'plain') {
    return { kind: 'plain', plain: `${fmt(weight)} lb${spec.say ? ' ' + spec.say : ''}` };
  }
  const bd = loadBreakdown(ex(spec), weight, { equipment: equip });
  return { kind: bd.kind, plain: bd.plain };
}

/** The same load as a few words, to sit inside a sentence: "155 lb (45 + 10 each side)". */
export function shortLoad(spec, weight, equipment = DEFAULT_EQUIPMENT) {
  const equip = equipment ?? DEFAULT_EQUIPMENT;
  const kind = loadKindFor(ex(spec), equip);
  const plates = equip.plates ?? DEFAULT_EQUIPMENT.plates;
  if (kind === 'bar') {
    const bar = barWeightFor(ex(spec), equip);
    if (weight < bar - 0.001) return `${fmt(weight)} lb`;
    const { plates: side, achieved } = platesFrom((weight - bar) / 2, plates);
    return side.length ? `${fmt(bar + achieved * 2)} lb (${side.map(fmt).join(' + ')} each side)` : `just the ${fmt(bar)} lb bar`;
  }
  if (kind === 'plate_machine') {
    if (plateSidesFor(ex(spec), equip) === 2) {
      const { plates: side, achieved } = platesFrom(weight / 2, plates);
      return side.length ? `${fmt(achieved * 2)} lb of plates (${side.map(fmt).join(' + ')} each side)` : 'no plates';
    }
    return `${fmt(weight)} lb of plates`;
  }
  if (kind === 'db') return spec.oneArm ? `the ${fmt(weight)} lb dumbbell` : `the ${fmt(weight)} lb dumbbells`;
  if (kind === 'machine') return `pin ${fmt(weight)}`;
  return `${fmt(weight)} lb`;
}

/** The smallest change the + and − buttons make. */
export function rxStep(spec, equipment = DEFAULT_EQUIPMENT) {
  if (spec.load === 'plain' || spec.load === 'bw' || spec.load === 'band') return 5;
  return stepFor(ex(spec), equipment ?? DEFAULT_EQUIPMENT);
}

/**
 * A worked-out weight (an estimate from other reps, a re-aim after set 1)
 * turned into one this gym can load.
 *
 * Plates round DOWN, the way the rest of the app does: the steps are small
 * against a loaded bar, and a guess should err light. Dumbbells, pin stacks
 * and fixed bars go to the NEAREST step, a tie going down: there a step is a
 * big share of the weight (5 lb on a 55 lb dumbbell is 9%), and always
 * rounding down would make every estimate too easy to be a test.
 * Returns null where there is nothing to load (bodyweight, bands).
 */
export function snapLoad(spec, weight, equipment = DEFAULT_EQUIPMENT) {
  if (weight == null || !Number.isFinite(weight)) return null;
  const equip = equipment ?? DEFAULT_EQUIPMENT;
  const kind = loadKindFor(ex(spec), equip);
  const nearest = (step, min) => Math.max(min, Math.round(weight / step - 1e-9) * step);
  switch (kind) {
    case 'bar': {
      const bar = barWeightFor(ex(spec), equip);
      // Lighter than the bar means a fixed bar, which comes in fives.
      return weight < bar ? nearest(5, 5) : snapWeight(ex(spec), weight, equip);
    }
    case 'plate_machine':
      return snapWeight(ex(spec), weight, equip);
    case 'db': {
      const rack = equip.dumbbells ?? DEFAULT_EQUIPMENT.dumbbells;
      return Math.min(rack.max, nearest(rack.step, rack.min));
    }
    case 'machine': {
      const step = stepFor(ex(spec), equip);
      return nearest(step, step);
    }
    case 'plain':
      return nearest(5, 5);
    default:
      return null;
  }
}

// ----------------------------------------------------------------- the drop

// Nearest step to `want` (a tie goes down), but always lighter than `from`.
function nearestLighter(want, step, min, from) {
  let v = Math.round(want / step - 1e-9) * step;
  if (v >= from - 0.001) v = from - step;
  return v >= min - 0.001 ? v : null;
}

/**
 * The drop on anything that takes plates.
 *
 * A drop set has no rest in it, so the weight to drop to is chosen for how
 * fast it can be made, not for being exactly 25% off. Among the loads that
 * are 20-30% lighter:
 *   1. one you reach by only pulling plates OFF (205 is 45 + 25 + 10 a side:
 *      pull the 25s and it is 155);
 *   2. failing that, the one with the fewest plates on each side;
 *   3. then the one closest to 25% off.
 * Only when nothing loadable sits inside 20-30% does it look a little wider.
 *
 *   bar     the bar's own weight (0 for a machine that counts plates only)
 *   paired  plates go on both sides, so the smallest change is two plates
 */
function plateDrop({ weight, bar, plates, paired }) {
  const sides = paired ? 2 : 1;
  const smallest = Math.min(...plates);
  const now = platesFrom((weight - bar) / sides, plates);
  const from = bar + now.achieved * sides;
  if (!(from > bar)) return null;
  const left = (stack) => {
    const have = [...now.plates];
    for (const p of stack) {
      const i = have.indexOf(p);
      if (i < 0) return false;
      have.splice(i, 1);
    }
    return true;
  };
  const within = (lo, hi) => {
    const out = [];
    for (let per = 0; per < now.achieved - 0.001; per += smallest) {
      const total = bar + per * sides;
      if (total < from * lo - 0.001 || total > from * hi + 0.001) continue;
      const stack = platesFrom(per, plates);
      if (Math.abs(stack.achieved - per) > 0.001) continue;
      out.push({ total, count: stack.plates.length, strip: left(stack.plates), off: Math.abs(total - from * 0.75) });
    }
    return out.sort((a, b) => (b.strip - a.strip) || (a.count - b.count) || (a.off - b.off) || (a.total - b.total));
  };
  const best = within(0.7, 0.8)[0] ?? within(0.6, 0.85)[0];
  return best ? best.total : null;
}

/**
 * "Drop the weight 20-30%": what to drop to on a drop set.
 *
 * On plates, the load that is quickest to make (see plateDrop). On anything
 * else, the closest thing to 25% off that exists: a real pair on the dumbbell
 * rack, a pin position on a stack.
 *
 * Returns { weight, pct }, or null when there is no honest drop: bodyweight,
 * or a weight so light that the next thing down is far outside 20-30% (the
 * 10 lb dumbbells: the 5s are half). The programs give those a rest-pause.
 */
export function dropFor(spec, weight, equipment = DEFAULT_EQUIPMENT) {
  if (weight == null || !(weight > 0)) return null;
  const equip = equipment ?? DEFAULT_EQUIPMENT;
  const kind = loadKindFor(ex(spec), equip);
  const plates = equip.plates ?? DEFAULT_EQUIPMENT.plates;
  const want = weight * 0.75;

  let to = null;
  if (kind === 'bar') {
    const bar = barWeightFor(ex(spec), equip);
    if (weight > bar + 0.001) to = plateDrop({ weight, bar, plates, paired: true });
    // Lighter than the Olympic bar means a fixed bar, which comes in fives.
    // The empty bar itself has nothing lighter to go to.
    else if (weight < bar - 0.001) to = nearestLighter(want, 5, 5, weight);
  } else if (kind === 'plate_machine') {
    to = plateDrop({ weight, bar: 0, plates, paired: plateSidesFor(ex(spec), equip) === 2 });
  } else if (kind === 'db') {
    const rack = equip.dumbbells ?? DEFAULT_EQUIPMENT.dumbbells;
    to = nearestLighter(want, rack.step, rack.min, weight);
  } else if (kind === 'machine') {
    const step = stepFor(ex(spec), equip);
    to = nearestLighter(want, step, step, weight);
  } else if (kind === 'plain') {
    to = nearestLighter(want, 5, 5, weight);
  } else {
    return null;
  }
  if (to == null) return null;
  const pct = Math.round((1 - to / weight) * 100);
  if (pct < 15 || pct > 40) return null;
  return { weight: to, pct };
}

// -------------------------------------------------------------- the last set

const REST_PAUSE = 'Go to failure. Rest 15 seconds. Go to failure again.';
const SHRED_PAUSES = 'Go to failure. Run in place 15–20 seconds and go again. Then run in place once more and go again.';

/**
 * What the last set of an exercise is, in the order you do it, with the drop
 * weight worked out.
 *
 *   tech   none | restpause | drop | shred   (from the program, per card)
 *
 * Returns null for `none`, else { kind, label, short, text, drop, because }:
 *   kind     restpause | drop | shred | shred_pauses  — what is actually done
 *   label    two or three words for the heading
 *   short    the same with the weight in it, for one line on the card
 *   text     the steps
 *   drop     { weight, pct } when there is a weight to drop to
 *   because  why a drop became a pause, when it did
 */
export function lastSetPlan(tech, spec, weight, equipment = DEFAULT_EQUIPMENT) {
  if (!tech || tech === 'none') return null;
  if (tech === 'restpause') {
    return { kind: 'restpause', label: 'rest-pause', short: 'rest-pause', text: REST_PAUSE, drop: null, because: null };
  }

  const body = isBodyweight(spec);
  const drop = body ? null : dropFor(spec, weight, equipment);
  const to = drop ? shortLoad(spec, drop.weight, equipment) : null;
  // No weight on the card yet: the instruction, without a number to put in it.
  const unset = !body && weight == null;
  const because = body ? 'Bodyweight moves get the pause, not a drop.'
    : !unset && !drop ? 'Too light to drop 20–30%, so it gets the pause instead.'
    : null;

  if (tech === 'drop') {
    if (unset) {
      return {
        kind: 'drop', label: 'drop set', short: 'drop set, 20–30% lighter', drop: null, because: null,
        text: 'Go to failure. Drop the weight 20–30% and go to failure again. No rest.',
      };
    }
    if (drop) {
      return {
        kind: 'drop', label: 'drop set', short: `drop set, down to ${to}`, drop, because: null,
        text: `Go to failure. Then straight to ${to} and go to failure again. No rest.`,
      };
    }
    return { kind: 'restpause', label: 'rest-pause', short: 'rest-pause', text: REST_PAUSE, drop: null, because };
  }

  // Shortcut to Shred: failure, a short run in place, failure, then the drop.
  if (unset) {
    return {
      kind: 'shred', label: 'pause, then drop', short: 'pause, then drop 20–30%', drop: null, because: null,
      text: 'Go to failure. Run in place 15–20 seconds. Go to failure again. '
        + 'Then drop the weight 20–30% and go to failure once more.',
    };
  }
  if (drop) {
    return {
      kind: 'shred', label: 'pause, then drop', short: `pause, then drop to ${to}`, drop, because: null,
      text: `Go to failure. Run in place 15–20 seconds. Go to failure again. Then drop to ${to} and go to failure once more.`,
    };
  }
  return { kind: 'shred_pauses', label: 'two pauses', short: 'two pauses, no drop', text: SHRED_PAUSES, drop: null, because };
}
