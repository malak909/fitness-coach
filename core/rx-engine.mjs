// Session engine for the programs that are a list of lifts, each a number of
// sets at a rep range: Daily Grind and Shortcut to Shred. Pure functions over
// the same snapshot the rest of core/ uses; changes come back as plain writes
// for the caller to persist, exactly like ffe-engine.mjs.
//
// What these two programs share, and why one engine serves both:
//
//   - A workout is single lifts, not pairs at one weight. Daily Grind groups
//     them two at a time into supersets; Shortcut to Shred does straight sets
//     with cardio between. Either way a card is ONE lift with its own weight.
//   - The reps change from workout to workout (3-6 one day, 25-30 the next),
//     so "the weight you used last time" is almost never the weight for today.
//     That is the problem this file exists to solve. For each card:
//       1. your own weight at these reps, if you have done the lift at them;
//       2. otherwise an ESTIMATE from your last time on the lift at other
//          reps (the Epley formula), always called an estimate on the card;
//       3. otherwise no number, and the program's own instruction.
//     Set 1 is the test either way: outside the range, the app says what to
//     change to for the rest.
//   - The last set of an exercise can carry a technique (drop set,
//     rest-pause). The weight to drop to is worked out in rx-load.mjs.
//
// What carries over from the other programs, deliberately: the pain rails
// (4-5 lighten or swap, 6+ stop), the gym profile, and "change exercise".
//
// The workouts themselves (which lifts, what order, how many sets) are in
// core/rx-builtin.mjs, checked once when this file loads. The rules that turn
// them into a day's work are in core/grind.mjs and core/shred.mjs.
//
// Keys: a session is `<prefix><week>_<n>` ("grind_2_3"). A set is saved under
// its lift's key ("lift_bench_press") whichever program it was done in. What
// the engine remembers for next time is per lift AND rep range
// ("lift_bench_press@8-10"), because a weight means nothing without its reps.

import { GRIND } from './grind.mjs';
import { SHRED } from './shred.mjs';
import { LIFTS, liftOf, liftOtherKey, swapCandidates, LIFT_NOTES } from './lifts.mjs';
import { BUILTIN_LISTS } from './rx-builtin.mjs';
import { ownRxProgram, ownRxAll } from './own.mjs';
import { liftHistory } from './history.mjs';
import { WARMUP, COOLDOWN } from './plan.mjs';
import { equipOf, todayISO } from './engine.mjs';
import { convertLoad, dumbbellToBar } from './swaps.mjs';
import { matchDirection, lightCheck, movedOn } from './match.mjs';
import { stationOf, gymOrderGain, gymOrderWords } from './stations.mjs';
import {
  rxBreakdown, snapLoad, rxStep, lastSetPlan, isBodyweight,
} from './rx-load.mjs';

const RX = { grind: GRIND, shred: SHRED };
export const RX_PROGRAMS = Object.keys(RX);
export const isRxProgram = (id) => Object.prototype.hasOwnProperty.call(RX, id);

const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const fmt = (n) => (n == null ? '—' : Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10));
const dash = (lo, hi) => (lo === hi ? `${lo}` : `${lo}–${hi}`);
const lower = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : '');
const worstPain = (s) => Math.max(s.pain_back ?? 0, s.pain_hip ?? 0, s.pain_shoulder ?? 0);

export function rxProgram(id) {
  // The two built in, or one built in the app (core/own.mjs).
  const p = RX[id] ?? ownRxProgram(id);
  if (!p) throw fail(`No program called "${id}".`);
  return p;
}

// ---------------------------------------------------------------- the lists

/**
 * Check raw lists (the shape in core/rx-builtin.mjs) and put them in the
 * shape the engine works with: { grind, shred }. Throws, naming the line, if a
 * lift is unknown or a set count or rep range makes no sense.
 */
export function rxCheckLists(raw) {
  const out = {};
  for (const p of Object.values(RX)) {
    if (raw?.[p.id] != null) out[p.id] = p.readLists(raw[p.id]);
  }
  return out;
}

// The app's own workouts. A mistake in them stops the app at start-up, where
// the tests catch it, rather than on the gym floor.
const BUILT = rxCheckLists(BUILTIN_LISTS);

/**
 * A program's workouts. `snap.testLists` exists for the tests alone, which run
 * the engine on made-up workouts so that they check the rules, not the lists.
 */
const listsOf = (snap, p) => snap?.testLists?.[p.id] ?? BUILT[p.id] ?? p.lists;

// ------------------------------------------------------------------ position

export const rxSessionKey = (p, week, n) => `${p.prefix}${week}_${n}`;
// A program with no weeks to it (one built in the app) is just "Workout 2".
const posLabel = (p, pos) => (p.weeks === 1 ? `${p.unit} ${pos.n}` : `Week ${pos.week} · ${p.unit} ${pos.n}`);
const validPos = (p, week, n) => Number.isInteger(week) && Number.isInteger(n)
  && week >= 1 && week <= p.weeks && n >= 1 && n <= p.perWeek;

function nextPos(p, pos) {
  const i = (pos.week - 1) * p.perWeek + (pos.n - 1) + 1;
  const j = i % (p.weeks * p.perWeek);
  return { week: Math.floor(j / p.perWeek) + 1, n: (j % p.perWeek) + 1 };
}

/** This program's sessions, oldest first, each with the week and workout its key names. */
function sessionsOf(snap, p) {
  const re = new RegExp(`^${p.prefix}(\\d+)_(\\d+)$`);
  return (snap.sessions ?? [])
    .map((s) => {
      const m = re.exec(s.session_key ?? '');
      return m ? { s, week: Number(m[1]), n: Number(m[2]) } : null;
    })
    .filter(Boolean)
    .sort((a, b) => (a.s.date < b.s.date ? -1 : a.s.date > b.s.date ? 1 : (a.s.id ?? 0) - (b.s.id ?? 0)));
}

/**
 * Where you are: the workout after the last one FINISHED, in week order,
 * wrapping from the last workout back to week 1. Nothing is tied to a
 * weekday, so a missed day moves the schedule back instead of leaving a hole.
 *
 * `done` is the set of workouts finished in the current run through the
 * program: everything since week 1's first workout was last finished.
 */
function whereAmI(snap, p) {
  const all = sessionsOf(snap, p);
  const finished = all.filter((x) => x.s.status === 'done');
  const last = finished[finished.length - 1] ?? null;
  const next = last ? nextPos(p, last) : { week: 1, n: 1 };
  let start = 0;
  finished.forEach((x, i) => { if (x.week === 1 && x.n === 1) start = i; });
  const run = finished.slice(start);
  return {
    all, finished, last, next,
    done: new Set(run.map((x) => `${x.week}_${x.n}`)),
    total: p.weeks * p.perWeek,
  };
}

// -------------------------------------------------------------------- weights

const rangeKey = (liftKey, lo, hi) => `${liftKey}@${lo}-${hi}`;
const specOf = (l) => ({
  key: l.key, load: l.load, sides: l.sides ?? null, bar: l.bar ?? null, oneArm: !!l.oneArm, say: l.say ?? null,
});

/** One-rep-max estimate from a set taken to failure (Epley). */
export const epley1rm = (weight, reps) => weight * (1 + reps / 30);
/** The weight that should fail at `reps`, from a one-rep-max estimate. */
export const epleyWeight = (oneRm, reps) => oneRm / (1 + reps / 30);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDate = (iso) => {
  const [, m, d] = iso.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}`;
};

/** "185 lb × 9, 8, 7" — one weight said once, or each set in full when it changed. */
export function setsLine(sets) {
  const done = sets.filter((s) => s.reps != null);
  if (!done.length) return '';
  const same = done.every((s) => s.weight === done[0].weight);
  if (same) return `${done[0].weight != null ? fmt(done[0].weight) + ' lb × ' : ''}${done.map((s) => fmt(s.reps)).join(', ')}`;
  return done.map((s) => `${s.weight != null ? fmt(s.weight) + '×' : ''}${fmt(s.reps)}`).join(', ');
}

/**
 * The times a lift was trained on or before `onOrBefore`, newest first, in
 * any program and at any reps, leaving out one session (today's own).
 * Each is { date, sets: [{ weight, reps }], best } — `best` is the set with
 * the highest one-rep-max estimate, which is normally the first, fresh one.
 */
export function outings(snap, liftKey, { onOrBefore = null, except = null } = {}, limit = Infinity) {
  const hits = [];
  for (const s of snap.sessions ?? []) {
    if (except != null && s.id === except) continue;
    if (onOrBefore && s.date > onOrBefore) continue;
    const rows = (s.sets ?? []).filter((r) => r.exercise_key === liftKey && (r.kind ?? 'working') !== 'warmup');
    if (rows.length) hits.push({ s, rows });
  }
  hits.sort((a, b) => (a.s.date < b.s.date ? 1 : a.s.date > b.s.date ? -1 : (b.s.id ?? 0) - (a.s.id ?? 0)));
  return hits.slice(0, limit).map(({ s, rows }) => {
    const sets = rows.map((r) => ({ weight: r.weight, reps: r.reps }));
    let best = null;
    for (const r of sets) {
      if (r.weight == null || !(r.weight > 0) || !(r.reps > 0)) continue;
      const e = epley1rm(r.weight, r.reps);
      if (!best || e > best.e1rm) best = { ...r, e1rm: e };
    }
    return { date: s.date, sets, best };
  });
}

/** The last time a lift was trained, or null. */
export function lastOuting(snap, liftKey, opts = {}) {
  return outings(snap, liftKey, opts, 1)[0] ?? null;
}

/**
 * The outing to work today's weight out from: of the last six, the one whose
 * reps were closest to today's. 185 x 9 from two weeks ago says more about a
 * 9-11 day than 205 x 5 from yesterday does. A tie goes to the newer one.
 */
function sourceFor(snap, lift, lo, hi, opts) {
  const mid = (lo + hi) / 2;
  const recent = outings(snap, lift.key, opts, 6).filter((o) => o.best);
  if (!recent.length) return null;
  const miss = (o) => (o.best.reps >= lo && o.best.reps <= hi ? 0 : Math.abs(Math.log(o.best.reps / mid)));
  return recent.map((o, i) => ({ o, i, m: miss(o) })).sort((a, b) => (a.m - b.m) || (a.i - b.i))[0].o;
}

const outingLine = (o) => `${shortDate(o.date)}: ${setsLine(o.sets)}`;

/**
 * The opening weight for a lift at a rep range, and where it came from.
 * Returns { weight, basis, note }:
 *   own   decided the last time this lift was finished at these reps
 *   last  a recent time was at these reps already: the same weight
 *   est   estimated from a recent time at other reps
 *   null  nothing to go on (or bodyweight)
 * `note` is the one line for the card: the sets the number came from.
 */
export function weightFor(snap, lift, lo, hi, equipment, opts = {}) {
  const src = isBodyweight(lift) ? null : sourceFor(snap, lift, lo, hi, opts);
  const inRange = src && src.best.reps >= lo && src.best.reps <= hi;
  const st = (snap.states ?? []).find((x) => x.exercise_key === rangeKey(lift.key, lo, hi));
  if (st?.working_weight != null) {
    return {
      weight: st.working_weight, basis: 'own', from: inRange ? src.date : null,
      note: `Your weight for ${dash(lo, hi)} reps.${inRange ? ` Last time, ${outingLine(src)}.` : ''}`,
    };
  }
  if (!src) return { weight: null, basis: null, note: null, from: null };
  if (inRange) return { weight: src.best.weight, basis: 'last', from: src.date, note: `Last time, ${outingLine(src)}.` };
  const w = snapLoad(specOf(lift), epleyWeight(src.best.e1rm, (lo + hi) / 2), equipment);
  if (w == null || !(w > 0)) return { weight: null, basis: null, note: null, from: null };
  return { weight: w, basis: 'est', from: src.date, note: `Estimated from ${outingLine(src)}. Set 1 is the real test.` };
}

/**
 * Set 1 missed the range: the weight that should land in the middle of it,
 * always at least one step in the right direction. Null when there is nowhere
 * to go (the lightest pair, the heaviest pair).
 */
function reaim(spec, weight, reps, lo, hi, equipment) {
  if (weight == null) return null;
  const step = rxStep(spec, equipment);
  const raw = epleyWeight(epley1rm(weight, reps), (lo + hi) / 2);
  let to = snapLoad(spec, raw, equipment);
  if (reps > hi) {
    if (to == null || to <= weight) to = snapLoad(spec, weight + step, equipment);
    return to != null && to > weight ? to : null;
  }
  if (reps < lo) {
    if (to == null || to >= weight) to = snapLoad(spec, weight - step, equipment);
    return to != null && to < weight && to > 0 ? to : null;
  }
  return null;
}

// ---------------------------------------------------------------------- slots

const FLAGS = [[/spine/i, 'loads the spine'], [/lower back/i, 'works the lower back'], [/behind the neck/i, 'hard on some shoulders']];
const flagOf = (lift) => (lift?.caution ? (FLAGS.find(([re]) => re.test(lift.caution))?.[1] ?? null) : null);

/**
 * The cards actually being done in one workout on one date: the program's
 * lifts, plus whatever was changed that day with "change exercise".
 *
 * Each slot keeps `planned` — the lift the program called for — while `lift`
 * and `key` are what is being done and what its sets are saved under, so the
 * planned lift's numbers are never touched by work that was not done on it.
 *
 *   swap   another lift from the same group (core/lifts.mjs)
 *   other  "something else": a name typed in, logged, nothing carried forward
 *   later  to the end of today's workout. In a superset both exercises move.
 *
 * With "group by equipment" on for this program (core/stations.mjs), the units
 * are put in the order that keeps each station together before anything is
 * moved to the end. The order is worked out from the PLANNED lifts, so it does
 * not shuffle under you when a card is swapped mid-workout.
 */

/** A workout's cards as the units that move as one: a superset, or one lift. */
function unitsOf(slots) {
  const units = [];
  for (const s of slots) {
    const last = units[units.length - 1];
    if (s.group != null && last && last.group === s.group) last.slots.push(s);
    else units.push({ group: s.group, slots: [s] });
  }
  for (const u of units) u.stations = u.slots.map((s) => stationOf(s.planned));
  return units;
}

/** Whether Tony has asked for this program's workouts grouped by equipment. */
export const gymOrderOn = (snap, p) => !!snap?.settings?.gymOrder?.[p.id];

/**
 * For the card that offers it: whether grouping changes this workout, whether
 * it is on, and the sentence that says what it does.
 */
function gymFlowOf(snap, p, week, n) {
  const planned = p.slots(listsOf(snap, p), week, n).map((b) => ({ group: b.group ?? null, planned: LIFTS[b.lift] }));
  const words = gymOrderWords(gymOrderGain(unitsOf(planned)));
  const on = gymOrderOn(snap, p);
  return { on, changes: !!words, text: words ? (on ? words.on : words.offer) : null };
}

export function rxSlots(snap, p, week, n, dateISO) {
  const lists = listsOf(snap, p);
  const sessionKey = rxSessionKey(p, week, n);
  const mods = (snap.custom ?? [])
    .filter((c) => c.session_key === sessionKey && c.date === dateISO)
    .sort((a, b) => (a.id ?? 0) - (b.id ?? 0));

  const slots = p.slots(lists, week, n).map((b) => {
    const planned = LIFTS[b.lift];
    let slot = {
      planned, plannedKey: planned.key, lift: planned, key: planned.key,
      name: b.as ?? planned.name, plannedName: b.as ?? planned.name, note: b.note ?? null,
      sets: b.sets, repLow: b.repLow, repHigh: b.repHigh, tech: b.tech,
      group: b.group ?? null, pos: b.pos ?? null,
      swap: false, other: false, later: null,
    };
    for (const m of mods) {
      if (m.replaces !== planned.key) continue;
      if (m.kind === 'swap') {
        const to = liftOf(m.exercise_key);
        if (to) slot = { ...slot, lift: to, key: to.key, name: to.name, note: null, swap: true, other: false };
      } else if (m.kind === 'other') {
        slot = {
          ...slot, key: liftOtherKey(planned.id), name: m.name || 'Something else', note: null,
          // Whatever it is, it is logged as a plain number.
          lift: { id: null, key: liftOtherKey(planned.id), name: m.name || 'Something else', load: 'plain', kit: null },
          swap: true, other: true,
        };
      }
    }
    const moved = mods.filter((m) => m.kind === 'later' && m.exercise_key === planned.key).pop();
    slot.later = moved ? (moved.id ?? 1) : null;
    return slot;
  });

  // A superset moves as one: either card's "do it later" takes both.
  for (const s of slots) {
    if (s.group == null) continue;
    const ids = slots.filter((x) => x.group === s.group && x.later != null).map((x) => x.later);
    if (ids.length) s.later = Math.max(...ids);
  }
  const lined = gymOrderOn(snap, p) ? gymOrderGain(unitsOf(slots)).grouped.flatMap((u) => u.slots) : slots;
  const ordered = [
    ...lined.filter((s) => s.later == null),
    ...lined.filter((s) => s.later != null).sort((a, b) => a.later - b.later),
  ];

  // Number them as they now stand: supersets 1A 1B 2A…, single lifts 1 2 3….
  let g = 0, lastGroup = null;
  ordered.forEach((s, i) => {
    s.order = i + 1;
    if (s.group != null) {
      if (s.group !== lastGroup) { g += 1; lastGroup = s.group; }
      s.groupNo = g;
      s.tag = `${g}${s.pos}`;
    } else {
      s.groupNo = null;
      s.tag = String(i + 1);
    }
  });
  for (const s of ordered) {
    const mate = s.group == null ? null : ordered.find((x) => x.group === s.group && x !== s);
    s.partner = mate ? { tag: mate.tag, name: mate.name } : null;
  }
  return ordered;
}

// ---------------------------------------------------------------- change exercise

const TEST_NOTE = (lo, hi) => `No number for this one. Pick a weight you are sure you can do ${hi} times. `
  + `Past ${hi} on set 1, go up. Under ${lo}, go down.`;

/**
 * What weight to start a replacement lift with, and why.
 * Returns { basis, weight, note, short }.
 *
 *   own/last  the replacement's own weight at these reps
 *   est       estimated from the replacement's own history at other reps
 *   calc      the same move between a bar and dumbbells (the Arvo rule, swaps.mjs)
 *   plates    the same move on a Smith machine: the same plates
 *   total     the same move on another bar: the same total
 *   same      the same move on the same equipment: the same weight
 *   test      no honest number: start light and find it
 *   none      bodyweight
 */
export function rxDirection(snap, planned, option, lo, hi, equipment, opts = {}) {
  const spec = specOf(option);
  const say = (w) => rxBreakdown(spec, w, equipment).plain;

  const mine = weightFor(snap, option, lo, hi, equipment, opts);
  if (mine.basis === 'own' || mine.basis === 'last') {
    return { basis: 'own', weight: mine.weight, note: mine.note, short: `Your last weight: ${say(mine.weight)}` };
  }
  if (mine.basis === 'est') {
    return { basis: 'est', weight: mine.weight, note: mine.note, short: `Estimated: ${say(mine.weight)}` };
  }
  if (isBodyweight(option)) return { basis: 'none', weight: null, note: null, short: 'No weight' };

  // The same movement on other equipment: carry the planned lift's weight over.
  if (planned && option.move && planned.move === option.move) {
    const theirs = weightFor(snap, planned, lo, hi, equipment, opts);
    if (theirs.weight != null) {
      const rough = theirs.basis === 'est' ? ' That weight is itself an estimate, so set 1 is the real test.' : '';
      const from = lower(planned.name);
      if (planned.impl === option.impl) {
        const w = snapLoad(spec, theirs.weight, equipment);
        if (w != null && w > 0) {
          return { basis: 'same', weight: w, note: `The same weight as your ${from}.${rough}`, short: `Same weight: ${say(w)}` };
        }
      } else {
        const c = convertLoad(planned.impl, theirs.weight, option.impl, spec, equipment);
        // A fixed bar is loaded in fives, which the general rule knows nothing about.
        const w = option.load === 'plain' ? snapLoad(spec, c.exact, equipment) : c.weight;
        if (w != null && w > 0) {
          const onBar = fmt(Math.round(dumbbellToBar(theirs.weight) * 10) / 10);
          let note;
          if (option.impl === 'db') {
            note = `Your ${from} is ${fmt(theirs.weight)} lb. That works out to ${Math.round(c.exact)} lb in each hand, `
              + (c.capped ? `and the rack stops at ${fmt(w)}, so take the heaviest pair.` : 'so start with the pair just below.');
          } else if (option.impl === 'smith') {
            note = planned.impl === 'db'
              ? `Your dumbbells are ${fmt(theirs.weight)} lb each, about ${onBar} lb on a barbell. `
                + 'Load the plates that bar would carry. The Smith bar itself is not counted.'
              : 'The same plates as on your barbell. A Smith bar is lighter than a real one, so this counts the plates only.';
          } else if (planned.impl === 'db') {
            note = `Your dumbbells are ${fmt(theirs.weight)} lb each. That works out to ${onBar} lb on a bar, `
              + 'so start with the nearest load below.';
          } else if (planned.impl === 'smith') {
            note = 'The same plates as on the Smith machine, plus the bar.';
          } else {
            note = `The same total as your ${from}, worked out for this bar.`;
          }
          const word = { calc: 'Worked out for you', plates: 'Same plates', total: 'Same total' }[c.basis] ?? 'Worked out for you';
          return { basis: c.basis, weight: w, note: note + rough, short: `${word}: ${say(w)}` };
        }
      }
    }
  }
  // One of the gym's machines with a bar lift behind it (core/match.mjs):
  // worked out from that lift, by his own ratio or a published one.
  const matched = matchDirection(snap, option.key, { reps: (lo + hi) / 2, prefer: 'rx', equipment, ...opts });
  if (matched) return matched;
  // The same movement on other equipment, and nothing logged to carry over
  // yet: say so, so it is clear the app will work it out once there is.
  if (planned && option.move && planned.move === option.move && planned.impl !== option.impl) {
    return {
      basis: 'test', weight: null,
      note: `No weight is logged on the ${lower(planned.name)} yet, so there is nothing to convert. ${TEST_NOTE(lo, hi)}`,
      short: 'No weight to convert yet. Start light',
    };
  }
  return { basis: 'test', weight: null, note: TEST_NOTE(lo, hi), short: 'Start light, find it' };
}

function findSlot(snap, p, week, n, date, plannedKey) {
  const slots = rxSlots(snap, p, week, n, date);
  const slot = slots.find((s) => s.plannedKey === plannedKey);
  if (!slot) throw fail(`${plannedKey} is not in ${lower(posLabel(p, { week, n }))}.`);
  return { slots, slot };
}

/** The list behind "change exercise" on one card. */
export function rxSwapList(snap, input) {
  const p = rxProgram(input.program);
  const week = Number(input.week), n = Number(input.n);
  const date = input.date || todayISO();
  const { slots, slot } = findSlot(snap, p, week, n, date, input.slot);
  const equipment = equipOf(snap);
  const session = (snap.sessions ?? []).find((s) => s.date === date && s.session_key === rxSessionKey(p, week, n));
  const opts = { onOrBefore: date, except: session?.id ?? null };
  // A lift already on today's list cannot be done twice under one key.
  const taken = new Set(slots.flatMap((s) => [s.planned.id, s.lift.id]));
  const options = swapCandidates(slot.planned.id)
    .filter(({ lift }) => !taken.has(lift.id))
    .map(({ lift, closest }) => {
      const d = rxDirection(snap, slot.planned, lift, slot.repLow, slot.repHigh, equipment, opts);
      return {
        key: lift.key, group: closest ? 'Closest' : 'Also works', kit: lift.kit, name: lift.name,
        basis: d.basis, short: d.short, flag: flagOf(lift),
      };
    });
  return { date, planned: slot.plannedName, options };
}

/**
 * Change one card for today, or change it back.
 *
 *   input: { program, week, n, date, slot (the PLANNED lift's key), action, optionKey?, name? }
 *   action: swap | other | later | undo | undo_later
 *
 * Returns { reply, writes: { remove: [custom row ids], add: row | null } }.
 * Swapping is refused while sets are logged on the card: those sets belong to
 * the lift they were done on.
 */
export function rxSwapAction(snap, input) {
  const p = rxProgram(input.program);
  const week = Number(input.week), n = Number(input.n);
  const date = input.date || todayISO();
  const { slots, slot } = findSlot(snap, p, week, n, date, input.slot);
  const sessionKey = rxSessionKey(p, week, n);

  const mine = (snap.custom ?? []).filter((c) => c.session_key === sessionKey && c.date === date);
  const swapRows = mine.filter((c) => (c.kind === 'swap' || c.kind === 'other') && c.replaces === slot.plannedKey);
  // "Do it later" belongs to the whole superset, so undoing it clears both.
  const groupKeys = slot.group == null ? [slot.plannedKey] : slots.filter((s) => s.group === slot.group).map((s) => s.plannedKey);
  const laterRows = mine.filter((c) => c.kind === 'later' && groupKeys.includes(c.exercise_key));
  const ids = (rows) => rows.map((r) => r.id).filter((id) => id != null);

  const log = (snap.sessions ?? []).find((s) => s.date === date && s.session_key === sessionKey);
  const logged = (log?.sets ?? []).filter((s) => s.exercise_key === slot.key).length;
  const busy = () => fail('Sets are already logged on this card today. Delete them first, then change it.', 409);
  const row = (kind, exerciseKey, replaces, name = null) => ({
    session_key: sessionKey, date, kind, exercise_key: exerciseKey, replaces, name,
  });

  switch (input.action) {
    case 'later':
      return { reply: { ok: true, action: 'later' }, writes: { remove: ids(laterRows), add: row('later', slot.plannedKey, null) } };
    case 'undo_later':
      return { reply: { ok: true, action: 'undo_later' }, writes: { remove: ids(laterRows), add: null } };
    case 'undo':
      if (logged) throw busy();
      return { reply: { ok: true, action: 'undo' }, writes: { remove: ids(swapRows), add: null } };
    case 'swap': {
      if (logged) throw busy();
      const to = liftOf(input.optionKey);
      const onList = to && swapCandidates(slot.planned.id).some(({ lift }) => lift.id === to.id);
      if (!onList) throw fail('That replacement is not on the list for this lift.');
      const taken = slots.some((s) => s !== slot && (s.planned.id === to.id || s.lift.id === to.id));
      if (taken) throw fail(`${to.name} is already in today's workout.`);
      return {
        reply: { ok: true, action: 'swap', key: to.key, name: to.name },
        writes: { remove: ids(swapRows), add: row('swap', to.key, slot.plannedKey) },
      };
    }
    case 'other': {
      if (logged) throw busy();
      const name = String(input.name ?? '').trim().slice(0, 80);
      if (!name) throw fail('Type what you are doing instead first.');
      const key = liftOtherKey(slot.planned.id);
      return {
        reply: { ok: true, action: 'other', key, name },
        writes: { remove: ids(swapRows), add: row('other', key, slot.plannedKey, name) },
      };
    }
    default:
      throw fail(`unknown action "${input.action}"`);
  }
}

// ------------------------------------------------------------------------ day

/**
 * Today's workout. An explicit pick from the week and workout rows wins;
 * otherwise whatever is in progress today; otherwise the next in order.
 *
 *   pick   { week, n } or null
 */
export function rxDay(snap, programId, dateISO = todayISO(), pick = null) {
  const p = rxProgram(programId);
  const equipment = equipOf(snap);
  const here = whereAmI(snap, p);

  const open = here.all.filter((x) => x.s.date === dateISO && x.s.status !== 'done').pop() ?? null;
  const doneToday = here.all.some((x) => x.s.date === dateISO && x.s.status === 'done');
  const pw = Number(pick?.week), pn = Number(pick?.n);
  const picked = validPos(p, pw, pn);
  const pos = picked ? { week: pw, n: pn } : open ? { week: open.week, n: open.n } : here.next;

  const sessionKey = rxSessionKey(p, pos.week, pos.n);
  const session = (snap.sessions ?? []).find((s) => s.date === dateISO && s.session_key === sessionKey) ?? null;
  const sets = session?.sets ?? [];
  const opts = { onOrBefore: dateISO, except: session?.id ?? null };

  const slots = rxSlots(snap, p, pos.week, pos.n, dateISO).map((sl) => {
    const spec = specOf(sl.lift);
    const range = { repLow: sl.repLow, repHigh: sl.repHigh };
    const logged = sets
      .filter((s) => s.exercise_key === sl.key)
      .map((s) => ({ id: s.id, setIndex: s.set_index, weight: s.weight, reps: s.reps, pain: worstPain(s) }));

    // Where the opening weight comes from, in order: today's own sets, then
    // this lift's history, then (for a replacement) the planned lift's.
    let weight = null, basis = null, basisNote = null, basisFrom = null, swap = null, matchNote = null;
    const matchOpts = { reps: (sl.repLow + sl.repHigh) / 2, prefer: 'rx', equipment, ...opts };
    if (sl.other) {
      swap = {
        instead: sl.plannedName, basis: 'other', other: true, flag: null,
        note: 'Logged as something else. The planned lift keeps its own numbers, and nothing carries over from this.',
      };
    } else if (sl.swap) {
      const d = rxDirection(snap, sl.planned, sl.lift, sl.repLow, sl.repHigh, equipment, opts);
      weight = d.weight; basis = d.basis; basisNote = d.note;
      swap = { instead: sl.plannedName, basis: d.basis, note: d.note, other: false, flag: flagOf(sl.lift) };
    } else {
      const w = weightFor(snap, sl.lift, sl.repLow, sl.repHigh, equipment, opts);
      weight = w.weight; basis = w.basis; basisNote = w.note; basisFrom = w.from;
      // A machine never done before, with a bar lift behind it: that lift's number.
      if (weight == null) {
        const m = matchDirection(snap, sl.key, matchOpts);
        if (m) { weight = m.weight; basis = 'match'; basisNote = m.note; }
      }
    }
    // The machine's own weight stands, but the bar lift has moved on since.
    if (!sl.other && !logged.length && (basis === 'own' || basis === 'last' || basis === 'est')) {
      matchNote = movedOn(snap, sl.key, weight, matchOpts);
    }
    if (logged.length) {
      weight = logged[logged.length - 1].weight;
      basis = 'today';
    }

    const breakdown = sl.other && weight == null
      ? { kind: 'unset', plain: 'Put in the weight you used' }
      : rxBreakdown(spec, weight, equipment, range);
    const previous = sl.other ? null : lastOuting(snap, sl.key, opts);
    // The "Last time" box on the card (core/history.mjs). "Something else" is
    // a different exercise every time, so it has none.
    const history = sl.other ? [] : liftHistory(snap, sl.key, dateISO);
    // The line under the weight says where the number came from. The sets
    // themselves are in the box, so they are spelled out here only when the
    // number was worked out from an older outing than the one the box shows.
    if (!sl.swap) {
      const reps = dash(sl.repLow, sl.repHigh);
      const fromLast = basisFrom != null && basisFrom === history[0]?.date;
      if (basis === 'own') basisNote = `Your weight for ${reps} reps.`;
      else if (basis === 'last') {
        basisNote = fromLast ? 'The same weight as last time, which was at these reps.'
          : `The weight you used ${shortDate(basisFrom)}, at these reps.`;
      } else if (basis === 'est' && fromLast) {
        basisNote = `Estimated from last time, for ${reps} reps today. Set 1 is the real test.`;
      }
    }
    const tech = sl.other ? 'none' : sl.tech;
    return {
      key: sl.key,
      plannedKey: sl.plannedKey,
      order: sl.order,
      tag: sl.tag,
      group: sl.groupNo,
      pos: sl.pos,
      partner: sl.partner,
      name: sl.name,
      // Where it is done, for the lists: "Cables", "Dumbbells", a machine's name.
      station: sl.other ? null : (stationOf(sl.lift)?.name ?? null),
      cue: sl.other ? null : (sl.lift.cue ?? null),
      caution: sl.other ? null : (sl.lift.caution ?? null),
      note: sl.note,
      // With `key`, enough for the screen to redo the plate call and the drop
      // weight when the stepper moves.
      ...spec,
      sets: sl.sets,
      repLow: sl.repLow,
      repHigh: sl.repHigh,
      repTarget: dash(sl.repLow, sl.repHigh),
      tech,
      lastSet: lastSetPlan(tech, spec, weight, equipment),
      weight,
      basis,
      // The one line under the weight: the sets it came from. A swap says its
      // own; once a set is logged today, today's sets are the history.
      basisNote: sl.swap || basis === 'today' ? null : basisNote,
      matchNote,
      breakdown,
      step: rxStep(spec, equipment),
      previous: previous ? { date: previous.date, sets: previous.sets } : null,
      history,
      logged,
      setsRemaining: Math.max(0, sl.sets - logged.length),
      swap,
      later: sl.later != null,
      // Changed or put back only while nothing is logged on the card.
      canSwap: logged.length === 0,
    };
  });

  const head = p.headline(pos.week, pos.n);
  const doneSets = slots.reduce((a, s) => a + s.logged.length, 0);
  const isNext = pos.week === here.next.week && pos.n === here.next.n;
  return {
    program: p.id,
    name: p.name,
    unit: p.unit,
    supersets: !!p.supersets,
    weeks: p.weeks,
    perWeek: p.perWeek,
    week: pos.week,
    n: pos.n,
    label: posLabel(p, pos),
    next: here.next,
    nextLabel: posLabel(p, here.next),
    // For the two rows of buttons at the top: which workouts of the week on
    // show are finished in this run through the program.
    doneInWeek: Array.from({ length: p.perWeek }, (_, i) => here.done.has(`${pos.week}_${i + 1}`)),
    doneCount: here.done.size,
    total: here.total,
    head,
    method: p.method(pos.week, pos.n, listsOf(snap, p)),
    // Said when the workout on show is the first of a new week.
    weekNote: isNext && pos.n === 1 && here.last && here.last.n === p.perWeek ? p.weekDone(here.last.week) : null,
    warmup: WARMUP,
    cooldown: COOLDOWN,
    // "Done for today" only when a workout has not been opened on purpose.
    sessionDone: !picked && doneToday && !open,
    thisWorkoutDone: session?.status === 'done',
    // "Group by equipment" (core/stations.mjs): on or off, and what it does today.
    gymFlow: gymFlowOf(snap, p, pos.week, pos.n),
    slots,
    progress: {
      liftsDone: slots.filter((s) => s.setsRemaining === 0).length,
      liftsTotal: slots.length,
      setsLogged: doneSets,
      setsTotal: slots.reduce((a, s) => a + s.sets, 0),
    },
  };
}

// --------------------------------------------------------------------- logging

/**
 * Log one set: weight and the reps to the first failure. Returns
 * { reply, writes } — reply is the one line worth reading before the next set.
 *
 *   input: { program, week, n, date?, key (the card's key), weight, reps, painBack?, painHip?, painShoulder? }
 */
export function rxLogSet(snap, input) {
  const p = rxProgram(input.program);
  const week = Number(input.week), n = Number(input.n);
  if (!validPos(p, week, n)) throw fail(`No ${lower(p.unit)} ${input.n} in week ${input.week}.`);
  const date = input.date || todayISO();
  const slots = rxSlots(snap, p, week, n, date);
  const slot = slots.find((s) => s.key === input.key);
  if (!slot) throw fail(`${input.key} is not in ${lower(posLabel(p, { week, n }))} today.`);

  const num = (x) => (x === '' || x == null ? null : Number(x));
  const weight = num(input.weight);
  const reps = num(input.reps);
  if (reps == null) throw fail('Reps are required.');

  const sessionKey = rxSessionKey(p, week, n);
  const log = (snap.sessions ?? []).find((s) => s.date === date && s.session_key === sessionKey);
  const existing = (log?.sets ?? []).filter((s) => s.exercise_key === slot.key);
  const equipment = equipOf(snap);
  const spec = specOf(slot.lift);

  const row = {
    exercise_key: slot.key,
    set_index: existing.length + 1,
    weight,
    reps,
    reps_b: null,
    rpe: null,
    pain_back: num(input.painBack) ?? 0,
    pain_hip: num(input.painHip) ?? 0,
    pain_shoulder: num(input.painShoulder) ?? 0,
    form_clean: 1,
    kind: 'working',
    // "Something else" has no name of its own, so the set carries what was typed.
    notes: slot.other ? slot.name : null,
  };

  const pain = worstPain(row);
  const k = existing.length + 1;
  const lo = slot.repLow, hi = slot.repHigh;
  const loaded = weight != null && !isBodyweight(slot.lift) && !slot.other;
  // In a superset, what comes next goes by where the round stands, not by
  // letter: either exercise can open it (the other's machine was taken).
  let turn = slot;
  if (slot.group != null) {
    const mate = slots.find((s) => s.group === slot.group && s !== slot);
    const mateSets = mate ? (log?.sets ?? []).filter((s) => s.exercise_key === mate.key).length : 0;
    const owed = !!mate && mateSets < k && mateSets < mate.sets;
    turn = { ...slot, pos: owed ? 'A' : 'B' };
  }
  const after = p.between(turn, slot.partner ? `${slot.partner.tag}, ${lower(slot.partner.name)}` : null);
  let reply, stop = false;

  if (pain >= 6) {
    stop = true;
    reply = `Pain ${pain}/10. Stop ${lower(slot.name)} for today. Sharp, radiating, numbness or tingling: get it checked.`;
  } else if (pain >= 4) {
    reply = `Pain ${pain}/10. Lighten ${lower(slot.name)} or swap it. Do not push a ${pain} to failure.`;
  } else if (k >= slot.sets) {
    // The lift is done, so there is no "next set" to aim. A miss on set 1 is
    // dealt with when the workout is finished.
    const nextUp = slots[slots.indexOf(slot) + 1];
    reply = `${slot.name} done: ${k} sets.`
      + (nextUp ? ` Next: ${nextUp.tag} · ${nextUp.name}.` : ' That was the last one.');
  } else if (k === 1 && loaded && reps > hi) {
    const up = reaim(spec, weight, reps, lo, hi, equipment);
    reply = `${reps} reps is past ${dash(lo, hi)}, so that weight is light. `
      + (up != null ? `For the rest: ${rxBreakdown(spec, up, equipment).plain}.` : 'It is the heaviest there is, so keep it and take every set to failure.');
  } else if (k === 1 && loaded && reps < lo) {
    const down = reaim(spec, weight, reps, lo, hi, equipment);
    reply = `Failed at ${reps}, under ${dash(lo, hi)}, so that weight is heavy. `
      + (down != null ? `For the rest: ${rxBreakdown(spec, down, equipment).plain}.` : 'It is the lightest there is, so keep it and get what you can.');
  } else if (k === 1 && loaded) {
    reply = `Set 1: ${reps} reps, inside ${dash(lo, hi)}. Keep ${fmt(weight)} lb for every set, even if the later ones fall short. ${after}`;
  } else {
    reply = `Set ${k} in. ${after}`;
  }
  // Inside the range, on a weight well under what his bar lift says (core/match.mjs).
  if (!stop && pain < 4 && loaded && k < slot.sets && reps >= lo && reps <= hi) {
    const light = lightCheck(snap, slot.key, { weight, reps, prefer: 'rx', equipment, onOrBefore: date, except: log?.id ?? null });
    if (light) reply = `Set ${k}: ${reps} reps. ${light} ${after}`;
  }

  return {
    reply: { ok: true, reply, stop, pain, setNumber: k },
    writes: {
      session: { date, week: null, session_key: sessionKey },
      set: row,
      // No state write here, deliberately: the card prefills from today's own
      // sets, and what is remembered for next time is decided when the
      // workout is finished. A typo that is then deleted leaves nothing behind.
      state: null,
    },
  };
}

/**
 * Finish the workout: one line per lift for the next time it comes up AT
 * THESE REPS.
 *
 *   - Set 1 is the test, because it is the fresh one: the program's rule is
 *     a weight that fails inside the range on set 1. Inside it, the weight
 *     stands.
 *   - Set 1 missed, the weight was changed, and the new weight then landed
 *     inside the range: that weight is the answer. (A later set landing at
 *     the SAME weight proves nothing. It is the same weight, tired.)
 *   - Otherwise the weight that should land is worked out from the best set
 *     of the day.
 *
 * A swapped-in lift is decided under its own key. The planned lift is left
 * exactly as it was: it was not trained, so it has nothing to decide.
 */
export function rxEndWorkout(snap, input = {}) {
  const p = rxProgram(input.program);
  const week = Number(input.week), n = Number(input.n);
  if (!validPos(p, week, n)) throw fail(`No ${lower(p.unit)} ${input.n} in week ${input.week}.`);
  const date = input.date || todayISO();
  const sessionKey = rxSessionKey(p, week, n);
  const log = (snap.sessions ?? []).find((s) => s.date === date && s.session_key === sessionKey);
  if (!log || !(log.sets ?? []).length) throw fail('Nothing logged for this workout yet.', 404);
  const equipment = equipOf(snap);

  const decisions = [];
  const redFlags = [];
  const states = [];

  for (const slot of rxSlots(snap, p, week, n, date)) {
    const sets = (log.sets ?? []).filter((s) => s.exercise_key === slot.key);
    if (!sets.length) continue;
    const spec = specOf(slot.lift);
    const first = sets[0];
    const weight = first.weight;
    const reps = first.reps ?? 0;
    const lo = slot.repLow, hi = slot.repHigh;
    const range = dash(lo, hi);
    const maxPain = Math.max(...sets.map(worstPain));
    const loaded = weight != null && !isBodyweight(slot.lift);
    const set1 = reps > hi ? `got ${reps}, past ${range}`
      : reps < lo ? `failed at ${reps}, under ${range}`
      : `got ${reps}, inside ${range}`;
    // A weight changed to after set 1, in the direction set 1 called for,
    // that then landed inside the range: the heaviest such.
    const landed = sets
      .filter((s) => s.weight != null && s.reps >= lo && s.reps <= hi
        && (reps < lo ? s.weight < weight : s.weight > weight))
      .sort((a, b) => b.weight - a.weight)[0] ?? null;
    // Otherwise, the set that says most about what you can lift.
    const best = sets
      .filter((s) => s.weight != null && s.weight > 0 && s.reps > 0)
      .sort((a, b) => epley1rm(b.weight, b.reps) - epley1rm(a.weight, a.reps))[0] ?? first;

    let rule = 'HOLD', reason, next = weight;
    if (maxPain >= 6) {
      rule = 'STOP';
      reason = `Pain hit ${maxPain}/10. Stop this movement and get it checked. No coaching around it.`;
      redFlags.push({ name: slot.name, pain: maxPain });
    } else if (slot.other) {
      reason = `Something else today (${slot.name}). The planned lift keeps its own numbers.`;
    } else if (maxPain >= 4) {
      rule = 'GO DOWN';
      next = loaded ? snapLoad(spec, weight * 0.9, equipment) : weight;
      reason = `Pain ${maxPain}/10. Come back lighter, or swap the movement.`;
    } else if (loaded && landed) {
      rule = landed.weight > weight ? 'GO UP' : 'GO DOWN';
      next = landed.weight;
      reason = `Set 1 ${set1}. ${fmt(landed.weight)} lb landed inside it${reps >= lo && reps <= hi ? ' too' : ''}.`;
    } else if (loaded && reps >= lo && reps <= hi) {
      reason = `Set 1 ${set1}. This is your weight for ${range} reps.`;
    } else if (loaded) {
      // Aim from the set that says most about what you can lift, then call
      // it by where it lands against the weight set 1 was done with.
      const to = reaim(spec, best.weight, best.reps, lo, hi, equipment);
      if (to != null && to !== weight) { rule = to > weight ? 'GO UP' : 'GO DOWN'; next = to; }
      reason = `Set 1 ${set1}.${to == null ? (reps > hi ? ' It is the heaviest there is.' : ' It is the lightest there is.') : ''}`;
    } else {
      reason = `Set 1: ${reps} reps.`;
    }

    decisions.push({
      name: slot.name,
      tag: slot.tag,
      liftKey: slot.key,
      reps: range,
      rule,
      reason,
      from: weight,
      to: next,
      call: !slot.other && rule !== 'HOLD' && rule !== 'STOP' && next != null
        ? `Next time at ${range} reps: ${rxBreakdown(spec, next, equipment).plain}`
        : null,
      // Said on the summary, so a replacement is not read as the planned lift.
      swapped: slot.swap ? slot.plannedName : null,
    });
    if (slot.other || next == null) continue;
    states.push({
      exercise_key: rangeKey(slot.key, lo, hi),
      working_weight: next,
      week1_weight: null,
      last_decision: rule,
      last_reason: reason,
      swapped_to: null,
    });
  }

  const totalSets = (log.sets ?? []).length;
  const here = { week, n };
  const after = nextPos(p, here);
  const summary = [
    `${decisions.length} lift${decisions.length === 1 ? '' : 's'}, ${totalSets} set${totalSets === 1 ? '' : 's'}.`,
  ];
  if (redFlags.length) summary.push(`${redFlags.length} red flag${redFlags.length === 1 ? '' : 's'}: see below.`);
  if (n === p.perWeek) summary.push(p.weekDone(week));
  const head = p.headline(after.week, after.n);
  summary.push(`Next: ${posLabel(p, after)}, ${head.reps} reps.`);

  return {
    reply: {
      ok: true,
      program: p.id,
      week, n,
      sessionKey,
      label: posLabel(p, here),
      decisions,
      redFlags,
      summary,
    },
    writes: { sessionStatus: 'done', states },
  };
}

// --------------------------------------------------------------- plan, progress

/**
 * The program as a reference page: how it runs, the rep scheme, and every
 * workout written out.
 */
export function rxPlan(snap, programId) {
  const p = rxProgram(programId);
  const lists = listsOf(snap, p);
  const weeks = [];
  for (let week = 1; week <= p.weeks; week++) {
    const days = [];
    for (let n = 1; n <= p.perWeek; n++) {
      const head = p.headline(week, n);
      const base = p.slots(lists, week, n);
      // Tags as the program numbers them: 1A 1B for supersets, 1 2 3 for the rest.
      const items = base.map((b, i) => {
        const l = LIFTS[b.lift];
        return {
          tag: b.group != null ? `${b.group}${b.pos}` : String(i + 1),
          group: b.group ?? null,
          name: b.as ?? l.name,
          sets: b.sets,
          reps: dash(b.repLow, b.repHigh),
          cue: l.cue ?? null,
        };
      });
      days.push({ n, label: `${p.unit} ${n}`, focus: head.focus, reps: head.reps, tech: head.tech, techLabel: head.techLabel, items });
    }
    weeks.push({ week, phase: p.headline(week, 1).phase ?? null, days });
  }
  return {
    id: p.id,
    name: p.name,
    author: p.author,
    unit: p.unit,
    supersets: !!p.supersets,
    weeksCount: p.weeks,
    perWeek: p.perWeek,
    ...p.plan,
    // What the lists say about themselves, after the program's own notes.
    gaps: [...p.plan.gaps, ...(lists.gaps ?? [])],
    liftNotes: LIFT_NOTES,
    weeks,
  };
}

/**
 * Where the program stands: how far in, and for each lift of the current
 * week, what was done on it last (in either program).
 */
export function rxProgress(snap, programId, dateISO = todayISO()) {
  const p = rxProgram(programId);
  const here = whereAmI(snap, p);
  const weekAgo = (() => {
    const [y, m, d] = dateISO.split('-').map(Number);
    const t = new Date(y, m - 1, d - 6);
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  })();
  const lists = listsOf(snap, p);
  const sections = [];
  for (let n = 1; n <= p.perWeek; n++) {
    const head = p.headline(here.next.week, n);
    const lifts = p.slots(lists, here.next.week, n).map((b) => {
      const l = LIFTS[b.lift];
      const out = lastOuting(snap, l.key);
      return {
        name: b.as ?? l.name,
        last: out ? `${setsLine(out.sets)} · ${shortDate(out.date)}` : null,
      };
    });
    sections.push({
      n,
      title: `${p.unit} ${n}${p.supersets ? '' : ` · ${head.focus}`}`,
      current: n === here.next.n,
      done: here.done.has(`${here.next.week}_${n}`),
      lifts,
    });
  }
  return {
    program: p.id,
    name: p.name,
    unit: p.unit,
    week: here.next.week,
    weeks: p.weeks,
    next: here.next,
    nextLabel: posLabel(p, here.next),
    doneCount: here.done.size,
    total: here.total,
    everDone: here.finished.length,
    lastSeven: here.finished.filter((x) => x.s.date >= weekAgo && x.s.date <= dateISO).length,
    sections,
  };
}

/** Which program, week and workout a session key names, or null if it is not one of these programs'. */
export function rxWhere(sessionKey) {
  for (const p of [...Object.values(RX), ...ownRxAll()]) {
    const m = new RegExp(`^${p.prefix}(\\d+)_(\\d+)$`).exec(sessionKey ?? '');
    if (m) return { program: p.id, week: Number(m[1]), n: Number(m[2]) };
  }
  return null;
}
