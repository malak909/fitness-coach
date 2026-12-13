// The exercise lists for Daily Grind and Shortcut to Shred are not in this
// app's code, on purpose.
//
// The rules of both programs come from Jim Stoppani's free articles, and they
// are here (core/grind.mjs, core/shred.mjs). Which exercise goes on which day,
// in what order, for how many sets, comes from the paid members' area. This
// app's code and web page are public, so those lists stay out of both: they
// live in one file on your own device, and the app reads them from there.
//
//   Plan tab → Program → Daily Grind (or Shortcut to Shred) → Load the program file
//
// Once loaded, the lists are saved with your logs (and travel with a backup),
// so it is one step per device.
//
// The file:
//
//   {
//     "app": "fitness-coach", "kind": "program-lists", "version": 1,
//     "programs": {
//       "grind": {
//         "workouts": [ { "n": 1, "pairs": [ [A, B, sets], ... ] }, ... five of them ],
//         "notes":    { "<lift id>": "a line for that lift's card" },
//         "gaps":     [ "a line for the Plan page" ]
//       },
//       "shred": {
//         "days": [ { "week": 1, "day": 1, "rows": [ [lift, sets, "9-11"], ... ] }, ... 36 of them ],
//         "notes": {}, "gaps": []
//       }
//     }
//   }
//
// A lift is its id from core/lifts.mjs ("bench_press"), or [id, "the name as
// the program writes it"] where the program's wording differs. A Shred row can
// carry that name as a fourth item. Either program can be left out.
//
// This module is the checking both programs share. Every message it throws is
// one a person can act on, because the person loading a file is not a
// programmer and the file may be an old or a hand-edited one.

import { LIFTS } from './lifts.mjs';

export const LISTS_KIND = 'program-lists';

export const badLists = (message) => Object.assign(new Error(message), { status: 400, code: 'bad_lists' });

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** "bench_press" or ["bench_press", "Bench Press (as written)"] -> { lift, as }. */
export function liftRef(x, where) {
  const id = Array.isArray(x) ? x[0] : x;
  if (typeof id !== 'string' || !LIFTS[id]) {
    throw badLists(`${where}: this app has no lift called "${String(id)}". The file may be for a newer version of the app.`);
  }
  const as = Array.isArray(x) ? text(x[1], 80) : '';
  return { lift: id, as: as || null };
}

/** A whole number of sets, 1 to 10. */
export function setCount(v, where) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 10) throw badLists(`${where}: sets should be a whole number from 1 to 10, not "${String(v)}".`);
  return n;
}

/** "9-11" -> { reps: "9-11", repLow: 9, repHigh: 11 }. */
export function repRange(v, where) {
  const m = /^(\d{1,3})-(\d{1,3})$/.exec(String(v ?? '').trim());
  const lo = m ? Number(m[1]) : NaN, hi = m ? Number(m[2]) : NaN;
  if (!m || lo < 1 || hi < lo) throw badLists(`${where}: reps should look like 9-11, not "${String(v)}".`);
  return { reps: `${lo}-${hi}`, repLow: lo, repHigh: hi };
}

/** A lift can be on a workout once: its sets are saved under its own name. */
export function noRepeats(ids, where) {
  const seen = new Set();
  for (const id of ids) {
    if (seen.has(id)) throw badLists(`${where}: ${LIFTS[id].name} is listed twice.`);
    seen.add(id);
  }
}

/** { "<lift id>": "a line" } for cards; unknown lifts and empty lines are dropped. */
export function cleanNotes(obj) {
  const out = {};
  if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
    for (const [id, line] of Object.entries(obj)) {
      const t = text(line, 300);
      if (LIFTS[id] && t) out[id] = t;
    }
  }
  return out;
}

/** Up to ten lines for the Plan page. */
export function cleanGaps(arr) {
  return (Array.isArray(arr) ? arr : []).map((g) => text(g, 400)).filter(Boolean).slice(0, 10);
}
