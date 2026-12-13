// The plate calculator: "what do I hang on it to make N?"
//
// A quick reference for the things in a gym that take plates — a barbell, a
// hex bar and a leg press — in pounds or in kilos. It replaced the "Your gym"
// settings card: nobody standing at a rack wants to maintain a profile of the
// plate tree, they want to know what goes on each side.
//
// The breakdown comes from the same greedy rule the workout cards use
// (platesFrom), so the calculator and a card can never name different plates
// for the same weight.

import { platesFrom } from './equipment.mjs';

export const LB_PER_KG = 2.2046226;

/**
 * What each unit's gym looks like. Kilo plates stop at 20 on purpose: every
 * kilo gym has 20s, not every one has 25s, and "two 45s a side" then maps onto
 * "two 20s a side" the way a lifter already counts plates.
 */
export const UNIT = {
  lb: { plates: [45, 35, 25, 10, 5, 2.5], bar: 45, hex: 45, hexBars: [45, 55, 60, 65], max: 1500 },
  kg: { plates: [20, 15, 10, 5, 2.5, 1.25], bar: 20, hex: 20, hexBars: [20, 25, 30], max: 700 },
};

export const IMPLEMENTS = ['barbell', 'hex', 'legpress'];

/** Where each one opens: two plates a side on a bar, five a side on the sled. */
export const START_LB = { barbell: 225, hex: 225, legpress: 450 };

const other = (unit) => (unit === 'kg' ? 'lb' : 'kg');
const toOther = (value, unit) => (unit === 'kg' ? value * LB_PER_KG : value / LB_PER_KG);
const plateSet = (unit, plates) => {
  const base = Array.isArray(plates) && plates.length ? plates : (UNIT[unit] ?? UNIT.lb).plates;
  return [...base].filter((p) => p > 0).sort((a, b) => b - a);
};
const barFor = (implement, unit, bar) => {
  if (implement === 'legpress') return 0;
  const u = UNIT[unit] ?? UNIT.lb;
  return bar != null && bar > 0 ? bar : (implement === 'hex' ? u.hex : u.bar);
};

/**
 * What to load for `weight`.
 *
 *   implement  'barbell' | 'hex' | 'legpress'
 *   unit       'lb' | 'kg'
 *   weight     the total wanted. On a leg press that is plates only — the sled
 *              weighs something different on every machine, so it is left out,
 *              exactly as the app logs a plate-loaded machine.
 *   bar        the bar's own weight (defaults per unit); ignored for the sled
 *   plates     the plates available, one side (defaults per unit)
 *
 * Returns { implement, unit, asked, bar, perSide, groups, total, exact,
 *           belowBar, capped, otherUnit, otherTotal }
 *   perSide    plates for ONE side, heaviest first
 *   groups     the same, counted: [{ plate: 45, count: 2 }]
 *   total      what it weighs once loaded — the closest the plates can make
 *   exact      false when `weight` itself cannot be made
 *   belowBar   the weight asked for is lighter than the empty bar
 *   capped     the weight asked for is past what the calculator draws
 */
export function plateCalc({ implement = 'barbell', unit = 'lb', weight = 0, bar = null, plates = null } = {}) {
  const u = UNIT[unit] ? unit : 'lb';
  const set = plateSet(u, plates);
  const barW = barFor(implement, u, bar);
  const n = Number(weight);
  const asked = Number.isFinite(n) && n > 0 ? Math.min(n, UNIT[u].max) : 0;

  // One side, to the nearest thing the smallest pair can make. A tie goes
  // down: a calculator should not round anyone up into a heavier bar.
  const smallest = set[set.length - 1];
  const want = Math.max(0, (asked - barW) / 2);
  const snapped = Math.round(want / smallest - 1e-9) * smallest;
  const { plates: perSide, achieved } = platesFrom(snapped, set);
  const total = barW + achieved * 2;

  const groups = [];
  for (const p of perSide) {
    const last = groups[groups.length - 1];
    if (last && last.plate === p) last.count += 1;
    else groups.push({ plate: p, count: 1 });
  }

  return {
    implement, unit: u, asked,
    bar: implement === 'legpress' ? null : barW,
    perSide, groups, total,
    exact: Math.abs(total - asked) < 0.01,
    belowBar: implement !== 'legpress' && asked < barW - 0.01,
    capped: Number.isFinite(n) && n > UNIT[u].max,
    otherUnit: other(u),
    otherTotal: Math.round(toOther(total, u)),
  };
}

/**
 * One tap of + or −: a pair of the big plates goes on or comes off, starting
 * from what is actually loaded. Never below the empty bar (or an empty sled).
 */
export function stepWeight({ implement = 'barbell', unit = 'lb', weight = 0, bar = null, plates = null, dir = 1 } = {}) {
  const u = UNIT[unit] ? unit : 'lb';
  const big = plateSet(u, plates)[0];
  const now = plateCalc({ implement, unit: u, weight, bar, plates }).total;
  const floor = barFor(implement, u, bar);
  return Math.min(UNIT[u].max, Math.max(floor, now + (dir < 0 ? -1 : 1) * big * 2));
}

/**
 * The same load in the other unit, as close as that unit's plates can make it.
 * This is the question a kilo gym asks: the program says 225 lb — what is that
 * in these plates? (102.5 kg: two 20s and a 1.25 a side.)
 * `bar` and `plates` describe the unit being converted TO.
 */
export function convertWeight({ implement = 'barbell', weight = 0, from = 'lb', to = 'kg', bar = null, plates = null } = {}) {
  if (from === to) return weight;
  return plateCalc({ implement, unit: to, weight: toOther(weight, from), bar, plates }).total;
}

/**
 * A weight as it was entered — { v, u }: the number and the unit it was typed
 * in — shown in whichever unit the calculator is set to.
 *
 * Showing never rewrites the entry. Converting it in place would drift:
 * 135 lb is closest to 60 kg, but 60 kg is closest to 130 lb, so a peek at
 * kilos and back would quietly turn 135 into 130.
 */
export function shownWeight(entry, { implement = 'barbell', unit = 'lb', bar = null, plates = null } = {}) {
  if (!entry || !Number.isFinite(entry.v)) return 0;
  return entry.u === unit
    ? entry.v
    : convertWeight({ implement, weight: entry.v, from: entry.u === 'kg' ? 'kg' : 'lb', to: unit, bar, plates });
}

/** The cuts offered for a burnout set, in percent. */
export const DROP_CUTS = [20, 25, 30];

/**
 * "Drop the weight 20-30%": what to strip the bar down to for a burnout set.
 *
 * Each cut comes off what is actually loaded (the closest the plates make to
 * the weight asked for) and is then snapped to something loadable the same
 * way the calculator snaps anything: nearest, a tie going down. A cut that
 * lands on the empty bar, or on the same load as a smaller cut, is left out —
 * a button that changes nothing is not a choice.
 *
 * Returns [{ pct, weight }]: the total to load (plates only on a leg press).
 */
export function dropWeights({ implement = 'barbell', unit = 'lb', weight = 0, bar = null, plates = null, cuts = DROP_CUTS } = {}) {
  const from = plateCalc({ implement, unit, weight, bar, plates });
  const floor = implement === 'legpress' ? 0 : from.bar;
  if (!(from.total > floor)) return [];
  const out = [];
  for (const pct of cuts) {
    const r = plateCalc({ implement, unit, weight: from.total * (1 - pct / 100), bar, plates });
    if (r.total <= floor + 0.001 || r.total >= from.total - 0.001) continue;
    if (out.some((o) => Math.abs(o.weight - r.total) < 0.001)) continue;
    out.push({ pct, weight: r.total });
  }
  return out;
}
