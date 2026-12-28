// Building a weight from what you can see, instead of typing a total.
//
// The cards used to take a weight one way: a number, moved 5 lb at a time or
// typed. To put two 45s a side on the bar you had to know that is 225 first.
// Tony: "what about if I want to just add two plates of forty-fives with the
// barbell, how much is that going to be? It's not letting me do that."
//
// So the weight is picked the way it is loaded:
//   plates   a bar or a plate-loaded machine: tap plates on, the app adds
//   rack     dumbbells: tap the pair you picked up
//   stack    a pin machine: the number, in the stack's own steps
// The sums are here, pure, so the screen and the tests share them. They use
// the same gym profile and plate maths as every loading call (equipment.mjs).

import {
  DEFAULT_EQUIPMENT, loadKindFor, plateSidesFor, barWeightFor, platesFrom, stepFor,
} from './equipment.mjs';

const eq = (equip) => equip ?? DEFAULT_EQUIPMENT;

/** How this exercise's weight is picked, or null when it is just a number. */
export function pickerKind(ex, equip) {
  const kind = loadKindFor(ex, eq(equip));
  if (kind === 'bar' || kind === 'plate_machine') return 'plates';
  if (kind === 'db') return 'rack';
  if (kind === 'machine') return 'stack';
  return null;
}

/** What a pile of plates is hung on: the bar's own weight, and how many piles there are. */
export function platesInfo(ex, equip) {
  const e = eq(equip);
  const isBar = loadKindFor(ex, e) === 'bar';
  return {
    isBar,
    bar: isBar ? barWeightFor(ex, e) : 0,          // a plate machine counts plates only
    sides: isBar ? 2 : plateSidesFor(ex, e),       // one pile, or a peg each side
    plates: [...(e.plates ?? DEFAULT_EQUIPMENT.plates)].sort((a, b) => b - a),
  };
}

/** The total for `pile` (the plates on ONE side, or the one pile). */
export function totalOf(ex, pile, equip) {
  const { bar, sides } = platesInfo(ex, equip);
  return bar + sides * pile.reduce((a, p) => a + p, 0);
}

/** The plates that make `weight`, heaviest first: where the picker opens. */
export function pileFor(ex, weight, equip) {
  if (weight == null) return [];
  const { bar, sides, plates } = platesInfo(ex, equip);
  const each = (weight - bar) / sides;
  return each > 0 ? platesFrom(each, plates).plates : [];
}

/** Every pair on the dumbbell rack, lightest first. */
export function rackOf(equip) {
  const r = eq(equip).dumbbells ?? DEFAULT_EQUIPMENT.dumbbells;
  const out = [];
  for (let w = r.min; w <= r.max + 1e-9; w += r.step) out.push(Math.round(w * 100) / 100);
  return out;
}

/** The gap between pin positions on this machine. */
export function stackStep(ex, equip) {
  return stepFor(ex, eq(equip));
}
