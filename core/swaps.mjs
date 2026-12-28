// "Change exercise" — what to do instead, for today only, and what weight to
// start with.
//
// The bench is taken, so you press dumbbells. Logging that on the bench card
// would be a lie the app then acts on: 55 lb dumbbells written against a
// barbell lift tells next week to load the bar to 55. So a swap is its own
// thing. The card changes for one day, the sets are saved under what was
// actually done, and the planned lift keeps its own numbers.
//
// This file is the list Tony reviewed (two drafts, 13 Dec 2026) and the rules
// for the one question a swap raises at the rack: what weight?
//
//   own     you have done the replacement before: your last weight.
//   calc    the same move between a bar and two dumbbells: worked out with the
//           rule the Arvo calculator uses (see DB_SHARE).
//   plates  a Smith machine: the same plates as on the barbell. Smith bars are
//           lighter than a real bar and differ by machine, so the Smith weight
//           is counted as plates only, like the leg press.
//   total   the same lift on another bar (a hex bar): the total stays.
//   same    the same dumbbells, or the same pin.
//   test    machines and cables: no honest number exists, so none is given.
//   none    bodyweight.
//
// Every future program gets its swaps from here: a pair program (Full, Fast,
// Extended) shows pairs, a single-lift program (the 8-week block) shows lifts.
//
// Daily Grind and Shortcut to Shred are single-lift programs with far more
// lifts than a hand-written table should hold, so their list is by GROUP: the
// lifts that do the same job (core/lifts.mjs). Their weight rule is
// rxDirection in core/rx-engine.mjs, built on the helpers here, with one more
// answer the others never needed:
//
//   est     the reps change every workout, so a lift's own last weight is
//           usually for other reps: estimated from it, and called an estimate.

import { FFE_WORKOUTS, pairKey } from './ffe.mjs';
import { DEFAULT_EQUIPMENT, snapWeight } from './equipment.mjs';
import { loadBreakdown } from './progression.mjs';
import { matchDirection } from './match.mjs';

/**
 * Two dumbbells together, as a share of the same lift on a barbell.
 *
 * The figure the Arvo dumbbell-to-barbell calculator uses, from Saeterbakken,
 * van den Tillaar and Fimland (2011): the dumbbell one-rep max was 17% below
 * the barbell's on the bench press. It was measured on the flat bench press;
 * using it for sets of 12-15 and for other bar-and-dumbbell twins is a
 * starting point, which is why your own number takes over after the first time.
 */
export const DB_SHARE = 0.83;

const fmt = (n) => (n == null ? '—' : Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10));

/** Bar total -> one dumbbell: 83% of the bar split in two, then the pair just below. */
export function barToDumbbell(barTotal, equip = DEFAULT_EQUIPMENT) {
  const rack = equip?.dumbbells ?? DEFAULT_EQUIPMENT.dumbbells;
  const exact = (barTotal * DB_SHARE) / 2;
  const below = Math.floor(exact / rack.step + 1e-9) * rack.step;
  return {
    exact,
    weight: Math.min(rack.max, Math.max(rack.min, below)),
    capped: below > rack.max,
  };
}

/** One dumbbell -> bar total: the pair added together, over 0.83. */
export function dumbbellToBar(each) {
  return (each * 2) / DB_SHARE;
}

/**
 * Carry a weight from one implement to another for the SAME move.
 *
 *   fromImpl / toImpl   'bar' | 'db' | 'smith' | 'hex'
 *   weight              as that implement is logged: the bar's total, one
 *                       dumbbell, the Smith's plates, the hex bar's total
 *   toEx                { key, load, sides?, bar? } of the destination, so the
 *                       answer is something the gym can load, at or below
 *
 * Returns { weight, basis, exact, capped }.
 */
export function convertLoad(fromImpl, weight, toImpl, toEx, equip = DEFAULT_EQUIPMENT) {
  const straight = equip?.bars?.straight ?? DEFAULT_EQUIPMENT.bars.straight;
  // Everything goes through "what this would be on a straight bar".
  const barTotal = fromImpl === 'db' ? dumbbellToBar(weight)
    : fromImpl === 'smith' ? weight + straight
    : weight;
  const basis = fromImpl === 'db' || toImpl === 'db' ? 'calc'
    : fromImpl === 'smith' || toImpl === 'smith' ? 'plates'
    : 'total';

  if (toImpl === 'db') {
    const d = barToDumbbell(barTotal, equip);
    return { weight: d.weight, basis, exact: d.exact, capped: d.capped };
  }
  if (toImpl === 'smith') {
    const plates = Math.max(0, barTotal - straight);
    return { weight: snapWeight(toEx, plates, equip), basis, exact: plates, capped: false };
  }
  // A straight bar or a hex bar: the total, at or below, in plates this gym has.
  return { weight: snapWeight(toEx, barTotal, equip), basis, exact: barTotal, capped: false };
}

/**
 * The last weight known for a lift or a pair: the standing next-time weight if
 * a workout with it was ever finished, otherwise the most recent set.
 */
export function knownWeight(snap, key) {
  const st = (snap.states ?? []).find((s) => s.exercise_key === key);
  if (st?.working_weight != null) return st.working_weight;
  let best = null;
  for (const s of snap.sessions ?? []) {
    for (const r of s.sets ?? []) {
      if (r.exercise_key !== key || r.weight == null) continue;
      if (!best || s.date >= best.date) best = { date: s.date, weight: r.weight };
    }
  }
  return best?.weight ?? null;
}

/** The most recent date a key was trained, or '' — to pick between twins. */
function lastUsed(snap, key) {
  let last = '';
  for (const s of snap.sessions ?? []) {
    if ((s.sets ?? []).some((r) => r.exercise_key === key) && s.date > last) last = s.date;
  }
  return last;
}

// The one-word answer on each row of the list.
export const BASIS_LABEL = {
  own: 'your last weight',
  calc: 'worked out for you',
  plates: 'same plates',
  total: 'same total',
  same: 'same weight',
  start: 'suggested start',
  est: 'estimated',
  match: 'from your bar lift',
  test: 'start light, find it',
  none: 'no weight',
  other: 'something else',
};

// ====================================================================
// Full, Fast, Extended: pairs by body part
// ====================================================================

const SPINE = 'Loads the spine. Pain rules apply: 4–5 lighten or swap, 6+ stop.';

// A pair already in the program, named by the workout it lives in. More than
// one workout means the same equipment with a small difference (calves: toes
// in or out) — the swap picks the closest.
const prog = (from, kit, extra = {}) => ({ from: [].concat(from), kit, ...extra });
// A pair that is not in the program: built on its rule (the harder move
// first, then an easier version with the same weight).
const add = (id, kit, a, b, load, why, extra = {}) => ({ id, kit, a, b, load, why, ...extra });

const W = {
  reverseGrip: 'Reverse grip hits the upper chest with your triceps at a disadvantage. '
    + 'A normal grip lets the whole chest, shoulders and triceps press together.',
  feet: 'Feet low and close makes the quads do nearly all of it. '
    + 'Feet high and wide brings in the glutes and hamstrings, so the same weight moves again.',
  overUnder: 'A wide overhand grip works the upper back. Underhand brings in the biceps and lats for a stronger pull.',
  palmsDownUp: 'Palms down puts the biceps at a weak angle, so the forearms carry it. '
    + 'Turning palms up lets the biceps pull at full strength.',
};

const CATALOG = {
  Chest: [
    ['Press', [
      prog(5, 'Barbell', { move: 'bench', impl: 'bar' }),
      prog(1, 'Dumbbells', { move: 'bench', impl: 'db' }),
      add('chest_smith', 'Smith machine', 'Reverse-grip Smith press', 'Smith bench press', 'plate_machine',
        W.reverseGrip, { sides: 2, move: 'bench', impl: 'smith' }),
      // Tony's gym: Hammer Strength plate machines, a peg each side (core/gym.mjs).
      add('chest_machine', 'Hammer Strength chest press', 'Reverse-grip machine chest press', 'Machine chest press', 'plate_machine',
        'Palms up puts the upper chest to work with your triceps at a weak angle. '
        + 'Turning your hands over lets the whole chest, shoulders and triceps push, so the same weight goes again.',
        { sides: 2 }),
      add('chest_decline', 'Hammer Strength decline press', 'Reverse-grip decline machine press', 'Decline machine press', 'plate_machine',
        'Palms up takes your triceps out of it, so the lower chest works at a disadvantage. '
        + 'Turning your hands over lets the chest and triceps press together, so the same weight goes again.',
        { sides: 2 }),
      add('chest_pushup', 'No equipment', 'Feet-on-bench push-up', 'Push-up', 'bw',
        'Feet up puts more of your bodyweight on your hands and shifts it to the upper chest. '
        + 'Feet on the floor takes weight off, so you can keep going.'),
    ]],
    ['Fly', [
      prog(4, 'Dumbbells'),
      prog(2, 'Cables'),
      prog(3, 'Cables'),
    ]],
  ],

  Back: [
    ['Pulldown', [
      prog(1, 'Pulldown machine'),
      prog(3, 'Pulldown machine'),
      prog(2, 'Cables'),
      add('back_hs_pulldown', 'Hammer Strength pulldown', 'Machine pulldown, elbows out wide', 'Machine pulldown, elbows tucked in',
        'plate_machine',
        'Elbows out wide leaves the upper back and lats doing the pull. '
        + 'Tucking your elbows in lets the biceps help and the lats pull at their strongest angle.',
        { sides: 2 }),
      add('back_pullup', 'Pull-up bar or assisted machine', 'Wide-grip pull-up', 'Chin-up', 'bw',
        'A wide overhand grip leaves the lats doing most of the pull. Underhand brings your biceps in as a strong helper.'),
    ]],
    ['Row', [
      prog(4, 'Dumbbells'),
      prog(5, 'Barbell'),
      add('back_cable_row', 'Cable row', 'Seated cable row, wide overhand grip', 'Seated cable row, underhand grip',
        'machine', W.overUnder),
      add('back_row_machine', 'Hammer Strength row, chest on the pad', 'Machine row, wide overhand grip',
        'Machine row, palms facing in', 'plate_machine',
        'A wide overhand grip makes the upper back pull with your elbows out. '
        + 'Palms in brings the elbows down to your sides, where the lats and biceps are strongest.',
        { sides: 2 }),
    ]],
  ],

  Legs: [
    ['Squat', [
      prog(2, 'Barbell', { move: 'squat', impl: 'bar' }),
      add('legs_smith', 'Smith machine', 'Smith front squat', 'Smith back squat', 'plate_machine',
        'The front squat keeps you upright and puts the load on the quads. '
        + 'The back squat lets your hips and glutes share it, so you are stronger.',
        { sides: 2, move: 'squat', impl: 'smith', caution: SPINE }),
      add('legs_db_squat', 'Dumbbells', 'Dumbbell front squat, dumbbells on your shoulders',
        'Dumbbell squat, dumbbells at your sides', 'db',
        'On your shoulders the dumbbells keep you upright and load the quads. '
        + 'At your sides the weight hangs lower and your hips share the work.'),
      add('legs_leg_press', 'Leg press', 'Leg press, feet low and close', 'Leg press, feet high and wide',
        'plate_machine', W.feet, { sides: 2 }),
      add('legs_hack', 'Hack squat machine', 'Hack squat, feet low and close', 'Hack squat, feet high and wide',
        'plate_machine', W.feet, { sides: 2 }),
      add('legs_belt', 'Hammer Strength belt squat, kinder to the back', 'Belt squat, feet close', 'Belt squat, feet wide',
        'plate_machine',
        'Feet close keeps your knees travelling forward, so the quads do most of it. '
        + 'A wide stance brings the hips and inner thighs in, so the same weight moves again.',
        { sides: 2 }),
      prog(3, 'Cables'),
    ]],
    ['Deadlift, lunge and leg curl', [
      prog(1, 'Barbell', { move: 'rdl_deadlift', impl: 'bar' }),
      prog(5, 'Barbell'),
      add('legs_hex', 'Hex bar, kinder to the back', 'Hex bar Romanian deadlift', 'Hex bar deadlift', 'bar',
        'The Romanian deadlift keeps your knees nearly straight so the hamstrings do the work. '
        + 'The deadlift lets the knees bend and the quads and glutes join in.',
        { bar: 'trap', move: 'rdl_deadlift', impl: 'hex', caution: SPINE }),
      prog(4, 'Dumbbells'),
      add('legs_leg_curl', 'Hammer Strength kneeling leg curl, kinder to the back', 'Kneeling leg curl, toes pointed',
        'Kneeling leg curl, toes pulled up', 'plate_machine',
        'With your toes pointed the calves cannot help, so the hamstrings curl alone. '
        + 'Pulling your toes up lets the calves join in, so the same weight keeps moving.',
        { sides: 2 }),
    ]],
  ],

  Shoulders: [
    [null, [
      prog(1, 'Dumbbells'),
      prog(3, 'Dumbbells'),
      prog(4, 'Dumbbells'),
      prog(5, 'Dumbbells'),
      prog(2, 'Cables'),
      add('shoulders_cable', 'Cables', 'Cable lateral raise', 'Cable upright row', 'machine',
        'Lateral raises isolate the side delts with a long arm. The upright row bends the elbows and brings in the traps.'),
      add('shoulders_machine', 'Hammer Strength shoulder press', 'Machine shoulder press, palms forward',
        'Machine shoulder press, palms facing in', 'plate_machine',
        'Palms forward keeps your elbows out wide, where the side delts do most of the work. '
        + 'Palms in brings the elbows forward so the front delts and upper chest help.',
        { sides: 2 }),
    ]],
  ],

  Traps: [
    [null, [
      prog(1, 'Barbell', { move: 'shrug', impl: 'bar' }),
      prog(5, 'Dumbbells', { move: 'shrug', impl: 'db' }),
      prog(4, 'Dumbbells'),
      prog(2, 'Cables'),
      prog(3, 'Cables'),
      add('traps_smith', 'Smith machine', 'Behind-back Smith shrug', 'Smith shrug', 'plate_machine',
        'Behind your back is the harder, shorter shrug. With the bar in front you get better leverage and can keep shrugging.',
        { sides: 2, move: 'shrug', impl: 'smith' }),
    ]],
  ],

  // Every calf pair is the same two moves: toes turned in or out first, then
  // toes straight. A swap keeps the toes and changes the machine.
  Calves: [
    [null, [
      prog([1, 4], 'Standing calf machine'),
      prog([2, 5], 'Seated calf machine'),
      prog(3, 'Leg press'),
      add('calves_smith', 'Smith machine', 'Smith calf raise on a plate', null, 'plate_machine', null,
        { sides: 2, toes: true }),
      add('calves_db', 'Dumbbells', 'Dumbbell calf raise on a step', null, 'db', null, { toes: true }),
      add('calves_bw', 'No equipment', 'One-leg calf raise on a step', 'Calf raise on a step, both legs', 'bw',
        'One leg carries your whole bodyweight. Two legs halve it, so you can keep going.'),
    ]],
  ],

  Triceps: [
    [null, [
      prog(1, 'Cables'),
      prog(3, 'Cables'),
      prog(5, 'Cables'),
      prog(4, 'Barbell', { move: 'extension_press', impl: 'bar' }),
      prog(2, 'Dumbbells'),
      add('triceps_db', 'Dumbbells', 'Dumbbell lying triceps extension', 'Close-grip dumbbell press', 'db',
        'Extensions make the triceps work alone. Pressing the dumbbells close together lets your chest and shoulders push with them.',
        { move: 'extension_press', impl: 'db' }),
      add('triceps_dip_machine', 'Dip machine', 'Machine dip, upright with elbows tucked in',
        'Machine dip, leaning forward with elbows out', 'machine',
        'Upright with your elbows in, the triceps press alone. Leaning forward lets the chest and shoulders push too.'),
      add('triceps_pushup', 'No equipment', 'Close-grip push-up', 'Push-up', 'bw',
        'Hands close makes the triceps do most of the pressing. A normal width lets the chest take over.'),
    ]],
  ],

  Biceps: [
    [null, [
      prog(1, 'Cables'),
      prog(3, 'Cables'),
      prog(2, 'Dumbbells'),
      prog(4, 'Dumbbells'),
      prog(5, 'Dumbbells'),
      add('biceps_db_reverse', 'Dumbbells, no bench needed', 'Dumbbell reverse curl', 'Dumbbell curl', 'db', W.palmsDownUp),
      // A fixed curl bar or an EZ bar: the total is the number, so no plate call.
      add('biceps_bar', 'Barbell or EZ bar', 'Reverse curl', 'Curl', 'plain', W.palmsDownUp),
      add('biceps_machine', 'Hammer Strength seated bicep', 'Machine curl, overhand grip', 'Machine curl, underhand grip',
        'plate_machine', W.palmsDownUp, { sides: 2 }),
    ]],
  ],

  Forearms: [
    [null, [
      prog(1, 'Dumbbells'),
      prog(4, 'Dumbbells', { move: 'wrist_curl', impl: 'db' }),
      prog(3, 'Barbell', { move: 'wrist_curl', impl: 'bar' }),
      prog([2, 5], 'Barbell', { move: 'reverse_wrist_curl', impl: 'bar' }),
      add('forearms_db_reverse', 'Dumbbells', 'Standing dumbbell reverse wrist curl', 'Dumbbell reverse wrist curl', 'db',
        'Standing, the wrist works with no support through a short, awkward range. '
        + 'Resting your forearms steadies the weight and gives full range, so you can keep curling.',
        { move: 'reverse_wrist_curl', impl: 'db' }),
      add('forearms_cable', 'Cables', 'Behind-back cable wrist curl', 'Cable wrist curl', 'machine',
        'Behind your back the wrist works through a short, awkward range. '
        + 'In front with your forearms supported you get full range and can keep curling.'),
    ]],
  ],

  Abs: [
    [null, [
      prog(1, 'No equipment'),
      prog(5, 'No equipment'),
      prog(2, 'Pull-up bar'),
      prog(3, 'Decline bench'),
      prog(4, 'Plate or dumbbell'),
    ]],
  ],
};

/** The list as numbered on the review page: FFE_SWAPS.Chest[3] is "chest 4". */
export const FFE_SWAPS = Object.fromEntries(Object.entries(CATALOG).map(([muscle, groups]) => {
  const rows = [];
  for (const [group, items] of groups) for (const it of items) rows.push({ ...it, muscle, group, n: rows.length + 1 });
  return [muscle, rows];
}));

const NEW_PREFIX = 'ffe_wx_';
const OTHER_PREFIX = 'ffe_wo_';
/** Where "something else" for a muscle is logged. It never carries a weight forward. */
export const ffeOtherKey = (muscle) => `${OTHER_PREFIX}${muscle.toLowerCase()}`;
export const isFfeOtherKey = (key) => typeof key === 'string' && key.startsWith(OTHER_PREFIX);

const programPair = (n, muscle) => FFE_WORKOUTS.find((w) => w.n === n)?.pairs.find((p) => p.muscle === muscle) ?? null;
const toesOf = (name) => (/toes turned (in|out)/.exec(name ?? '') ?? [])[1] ?? null;

/** The catalog row a program pair sits on. */
function rowOfPlanned(n, muscle) {
  return (FFE_SWAPS[muscle] ?? []).find((r) => r.from?.includes(n)) ?? null;
}

/**
 * Turn one catalog row into the pair to do, for someone who was meant to do
 * workout `n`'s pair for that muscle.
 */
function resolveRow(row, n, planned, snap) {
  const muscle = row.muscle;
  if (row.from) {
    // Twins on the same equipment: keep the toe direction (calves), else the
    // one trained most recently.
    let home = row.from[0];
    if (row.from.length > 1) {
      const wantToes = toesOf(planned?.a?.name);
      const byToes = row.from.find((w) => wantToes && toesOf(programPair(w, muscle)?.a.name) === wantToes);
      if (byToes) home = byToes;
      else {
        home = row.from
          .map((w) => ({ w, last: lastUsed(snap ?? {}, pairKey(w, muscle)) }))
          .sort((a, b) => (a.last < b.last ? 1 : a.last > b.last ? -1 : 0))[0].w;
      }
    }
    const p = programPair(home, muscle);
    if (!p) return null;
    return {
      key: pairKey(home, muscle), n: row.n, group: row.group, kit: row.kit, home,
      aName: p.a.name, bName: p.b.name, load: p.load, sides: p.sides ?? null, bar: p.bar ?? null,
      why: p.why ?? null, caution: p.caution ?? null, move: row.move ?? null, impl: row.impl ?? null,
    };
  }
  let aName = row.a, bName = row.b, why = row.why;
  if (row.toes) {
    const toes = toesOf(planned?.a?.name) ?? 'out';
    aName = `${row.a}, toes turned ${toes}`;
    bName = `${row.a}, toes straight`;
    why = programPair(1, 'Calves')?.why ?? null;
  }
  return {
    key: `${NEW_PREFIX}${row.id}`, n: row.n, group: row.group, kit: row.kit, home: null,
    aName, bName, load: row.load, sides: row.sides ?? null, bar: row.bar ?? null,
    why, caution: row.caution ?? null, move: row.move ?? null, impl: row.impl ?? null,
  };
}

/** The pair a swap row points at, or null if it is not on this muscle's list. */
export function ffeResolveOption(n, planned, optionKey, snap) {
  for (const row of FFE_SWAPS[planned.muscle] ?? []) {
    if (row.from?.includes(n)) continue;          // the planned pair's own row
    const r = resolveRow(row, n, planned, snap);
    if (r && r.key === optionKey) return r;
    // A twin that was not the first pick (the other toe direction) still resolves.
    if (row.from?.some((w) => pairKey(w, planned.muscle) === optionKey)) {
      const p = programPair(Number(optionKey.slice(5, 6)), planned.muscle);
      if (p) return { ...r, key: optionKey, aName: p.a.name, bName: p.b.name };
    }
  }
  return null;
}

const TEST_NOTE = 'No number for this one. Pick a weight you are sure you can do 15 times. '
  + 'Past 15 on the first move, go up next set. Under 12, go down.';

/**
 * What weight to start a replacement pair with, and why.
 * Returns { basis, weight, note, short }.
 */
export function ffeDirection(snap, n, planned, option, equipment) {
  const ex = { key: option.key, load: option.load, sides: option.sides ?? undefined, bar: option.bar ?? undefined };
  const say = (w) => loadBreakdown(ex, w, { equipment }).plain;

  const own = knownWeight(snap, option.key);
  if (own != null) {
    return { basis: 'own', weight: own, note: 'Your last weight on this pair.', short: `Your last weight: ${say(own)}` };
  }
  if (option.load === 'bw') return { basis: 'none', weight: null, note: null, short: 'No weight' };

  const from = rowOfPlanned(n, planned.muscle);
  const theirs = knownWeight(snap, pairKey(n, planned.muscle));
  if (option.move && from?.move === option.move && from.impl !== option.impl && theirs != null) {
    const c = convertLoad(from.impl, theirs, option.impl, ex, equipment);
    if (c.weight != null) {
      const onBar = fmt(Math.round(dumbbellToBar(theirs) * 10) / 10);
      let note;
      if (option.impl === 'db') {
        note = `Your ${from.impl === 'bar' ? 'bar weight' : 'weight there'} is ${fmt(theirs)} lb. `
          + `That works out to ${Math.round(c.exact)} lb in each hand, `
          + (c.capped ? `and the rack stops at ${fmt(c.weight)}, so take the heaviest pair.` : 'so start with the pair just below.');
      } else if (option.impl === 'smith') {
        note = from.impl === 'db'
          ? `Your dumbbells are ${fmt(theirs)} lb each, about ${onBar} lb on a barbell. `
            + 'Load the plates that bar would carry. The Smith bar itself is not counted.'
          : 'The same plates as on your barbell. A Smith bar is lighter than a real one, so this counts the plates only.';
      } else if (from.impl === 'db') {
        note = `Your dumbbells are ${fmt(theirs)} lb each. That works out to ${onBar} lb on a bar, `
          + 'so start with the nearest load below.';
      } else if (from.impl === 'smith') {
        note = 'The same plates as on the Smith machine, plus the bar.';
      } else {
        note = 'The same total as on your other bar, worked out for this one.';
      }
      return { basis: c.basis, weight: c.weight, note, short: `${cap(BASIS_LABEL[c.basis])}: ${say(c.weight)}` };
    }
  }
  // One of the gym's machines with a bar lift behind it (core/match.mjs):
  // worked out from that lift. A pair fails at 12-15 on its first move.
  const matched = matchDirection(snap, option.key, { reps: 13.5, prefer: 'ffe', equipment });
  if (matched) return matched;
  // The same movement on other equipment, and nothing logged to carry over
  // yet: say so, so it is clear the app will work it out once there is.
  if (option.move && from?.move === option.move && from.impl !== option.impl) {
    return {
      basis: 'test', weight: null,
      note: `No weight is logged on the planned pair yet, so there is nothing to convert. ${TEST_NOTE}`,
      short: 'No weight to convert yet. Start light',
    };
  }
  return { basis: 'test', weight: null, note: TEST_NOTE, short: 'Start light, find it' };
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * The list for one card: every other pair for that body part, the same kind
 * of move first, each with its starting weight.
 */
export function ffeSwapOptions(snap, n, plannedKey, equipment) {
  const workout = FFE_WORKOUTS.find((w) => w.n === n);
  const planned = workout?.pairs.find((p) => pairKey(n, p.muscle) === plannedKey);
  if (!planned) return [];
  const mine = rowOfPlanned(n, planned.muscle);
  const rows = (FFE_SWAPS[planned.muscle] ?? []).filter((r) => !r.from?.includes(n));
  // The closest match on top: the same kind of move, then the rest.
  const ordered = [
    ...rows.filter((r) => r.group === mine?.group),
    ...rows.filter((r) => r.group !== mine?.group),
  ];
  return ordered.map((row) => {
    const o = resolveRow(row, n, planned, snap);
    if (!o) return null;
    const d = ffeDirection(snap, n, planned, o, equipment);
    return {
      key: o.key, n: o.n, group: o.group, kit: o.kit,
      name: `${o.aName}, then ${o.bName}`,
      basis: d.basis, short: d.short,
      flag: o.caution ? 'loads the spine' : null,
    };
  }).filter(Boolean);
}

// ====================================================================
// The 8-week block: single lifts
// ====================================================================
//
// [replacement key, rule, { label?, flag? }]. A replacement that is another
// day's lift keeps its own thread ("own"). `label` is the name on the list
// and on the card where the library's own name says it differently.

const LOW_BACK = 'harder on the low back';

export const BLOCK_SWAPS = {
  // ---- Lower A
  box_squat: [
    ['leg_press', 'own'], ['hack_squat', 'test', { label: 'Hack squat machine' }], ['belt_squat', 'test'],
    ['smith_box_squat', 'test'],
  ],
  db_rdl: [['hex_bar_rdl', 'total'], ['back_extension', 'none'], ['bb_rdl', 'total', { flag: LOW_BACK }]],
  rfe_split_squat: [['split_squat', 'same'], ['step_ups', 'own'], ['walking_lunge', 'same']],
  leg_curl: [['leg_curl_other', 'test'], ['ball_leg_curl', 'none'], ['glute_ham_raise', 'none']],
  pallof: [['band_pallof', 'none'], ['dead_bug', 'none'], ['side_plank', 'none']],
  calf_raise: [['calf_raise_other', 'test']],
  // ---- Upper A
  landmine_press: [['half_kneeling_db_press', 'test'], ['machine_shoulder_press', 'test']],
  chest_supported_row: [
    ['seated_cable_row', 'own'], ['row_machine', 'test'], ['incline_db_row', 'test'],
    ['db_row', 'test', { label: 'One-arm dumbbell row' }],
  ],
  db_incline_press: [['db_bench', 'own'], ['machine_incline_press', 'test'], ['pushup_handles', 'none']],
  lat_pulldown: [['pullup', 'own'], ['pulldown_wide', 'same'], ['straight_arm_pulldown', 'test']],
  face_pull: [
    ['band_face_pull', 'none'], ['rear_delt_fly', 'test', { label: 'Rear-delt fly with dumbbells' }],
    ['reverse_pec_deck', 'test'],
  ],
  lateral_raise: [['cable_lateral_raise', 'test'], ['lateral_raise_machine', 'test']],
  triceps_pushdown: [
    ['overhead_triceps', 'test', { label: 'Rope overhead triceps extension' }],
    ['skull_crusher', 'test', { label: 'Lying dumbbell triceps extension' }],
    ['triceps_machine', 'test'], ['close_grip_pushup', 'none'],
  ],
  // ---- Lower B
  trap_bar_dl: [
    ['db_rdl', 'own'], ['back_extension', 'none'],
    ['conventional_dl', 'total', { label: 'Straight-bar deadlift', flag: LOW_BACK }],
  ],
  leg_press: [
    ['box_squat', 'own'], ['hack_squat', 'test', { label: 'Hack squat machine' }], ['belt_squat', 'test'],
    ['smith_squat', 'test'],
  ],
  hip_thrust: [['glute_drive', 'test'], ['hip_thrust_other', 'test'], ['db_glute_bridge', 'test'], ['back_extension', 'none']],
  step_ups: [['rfe_split_squat', 'own'], ['split_squat', 'same'], ['walking_lunge', 'same']],
  suitcase_carry: [['farmer_carry', 'own'], ['side_plank', 'none']],
  copenhagen: [['side_plank', 'none'], ['hip_adduction', 'test']],
  // ---- Upper B
  pullup: [['lat_pulldown', 'own'], ['chinup', 'none', { label: 'Chin-up, assisted if needed' }]],
  db_bench: [
    ['db_incline_press', 'own'], ['machine_chest_press', 'test'], ['hs_decline_press', 'test'], ['pushup', 'none'],
    ['bb_bench', 'calc', { flag: 'harder on the shoulder' }],
  ],
  seated_cable_row: [['chest_supported_row', 'own'], ['row_machine', 'test'], ['db_row', 'test', { label: 'One-arm dumbbell row' }]],
  pushup_or_fly: [['db_flye', 'test'], ['pec_deck', 'test']],
  band_ext_rot: [['cable_ext_rot', 'test'], ['side_lying_ext_rot', 'test']],
  hammer_curl: [['rope_hammer_curl', 'test'], ['db_curl', 'same'], ['ez_curl', 'test'], ['curl_machine', 'test']],
  farmer_carry: [['suitcase_carry', 'own'], ['hex_bar_carry', 'total']],
};

/** The curated entry for one swap, or null when the pair is not on the list. */
export function blockSwapRule(plannedKey, replacementKey) {
  const hit = (BLOCK_SWAPS[plannedKey] ?? []).find(([k]) => k === replacementKey);
  return hit ? { rule: hit[1], label: hit[2]?.label ?? null, flag: hit[2]?.flag ?? null } : null;
}

/**
 * What weight to start a replacement lift with, and why.
 *
 *   planned       the lift the plan called for (its definition)
 *   theirs        where that lift stands now
 *   repl          the replacement (its definition, as it will be done today)
 *   rule          from BLOCK_SWAPS
 *   own           the replacement's own last weight, if it has one
 *
 * Returns { basis, weight, note }. weight null = no number to give.
 */
export function blockDirection({ planned, theirs, repl, rule, own, equipment }) {
  const top = repl.repHigh ?? 12;
  const testNote = `No number for this one. Pick a weight you are sure you can do ${top} times. `
    + `If you get past ${top}, go up next set.`;

  if (own != null) return { basis: 'own', weight: own, note: 'Your last weight on this lift.' };
  if (rule === 'own') {
    // Another day's lift that has not been trained yet: its usual opening offer.
    return { basis: 'start', weight: undefined, note: 'No weight logged on this lift yet, so this is a suggested start.' };
  }
  if (rule === 'none' || repl.load === 'bw' || repl.load === 'band') return { basis: 'none', weight: null, note: null };
  if (theirs == null || rule === 'test') return { basis: 'test', weight: null, note: testNote };

  if (rule === 'same') {
    return {
      basis: 'same', weight: snapWeight(repl, theirs, equipment),
      note: repl.load === 'db' ? `The same dumbbells as your ${lower(planned.name)}.` : `The same pin as your ${lower(planned.name)}.`,
    };
  }
  if (rule === 'total') {
    // Two dumbbells added together, or one bar's total carried to another.
    const total = planned.load === 'db' ? theirs * 2 : theirs;
    return {
      basis: 'total', weight: snapWeight(repl, total, equipment),
      note: planned.load === 'db'
        ? `Your two ${fmt(theirs)} lb dumbbells add up to ${fmt(total)} lb, so that is the total here.`
        : `The same total as your ${lower(planned.name)}.`,
    };
  }
  if (rule === 'calc') {
    if (planned.load === 'db' && repl.load === 'bar') {
      const exact = dumbbellToBar(theirs);
      return {
        basis: 'calc', weight: snapWeight(repl, exact, equipment),
        note: `Your dumbbells are ${fmt(theirs)} lb each. That works out to ${fmt(Math.round(exact * 10) / 10)} lb on a bar, `
          + 'so start with the nearest load below.',
      };
    }
    if (planned.load === 'bar' && repl.load === 'db') {
      const d = barToDumbbell(theirs, equipment);
      return {
        basis: 'calc', weight: d.weight,
        note: `Your bar weight is ${fmt(theirs)} lb. That works out to ${Math.round(d.exact)} lb in each hand, `
          + 'so start with the pair just below.',
      };
    }
  }
  return { basis: 'test', weight: null, note: testNote };
}

const lower = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : '');
