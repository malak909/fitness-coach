// The programs the app knows, and how their rows are told apart.
//
// Every program keeps its logs in the same store (one document on the phone,
// one block's rows on the PC), so a row says whose it is by how its key starts:
//
//   ffe_w…            Full, Fast, Extended: sessions and pair keys
//   grind_<wk>_<n>    Daily Grind sessions
//   shred_<wk>_<n>    Shortcut to Shred sessions
//   lift_<id>         a lift done in Daily Grind or Shortcut to Shred. The two
//                     share lifts, so a bench press logged in one is history
//                     for the other.
//   lifto_<id>        "something else" typed in over a lift, in those two
//   anything else     the 8-week block
//
// The 8-week block is the only program that counts its own attendance and
// scores goals, so it must never be handed another program's rows.

export const PROGRAMS = [
  {
    id: 'ffe',
    name: 'Full, Fast, Extended',
    blurb: '5 full-body workouts. One pair of moves per muscle, both at the same weight.',
  },
  {
    id: 'grind',
    // Run by core/rx-engine.mjs: a list of lifts, each sets x a rep range.
    rx: true,
    name: 'Daily Grind',
    blurb: '5 weeks, 5 full-body workouts a week, done as supersets. The reps change every workout.',
  },
  {
    id: 'shred',
    rx: true,
    name: 'Shortcut to Shred',
    blurb: '6 weeks, 6 workouts a week. A minute of cardio after every set.',
  },
  {
    id: 'block',
    name: '8-week block',
    blurb: 'Your original plan: 4 lifting days, recovery, mobility and the return to running.',
  },
];

// Programs built in the app (core/own.mjs). They run on the same engine and
// screens as Daily Grind and Shortcut to Shred, so each is listed here the
// same way: { id: 'own3', name, blurb, rx: true, own: true }.
let OWN = [];
export const setOwnPrograms = (list) => { OWN = Array.isArray(list) ? list : []; };
export const ownPrograms = () => OWN;
/** Every program there is: the four built in, then the ones built in the app. */
export const allPrograms = () => [...PROGRAMS, ...OWN];

export const programName = (id) => allPrograms().find((p) => p.id === id)?.name ?? id;
export const isKnownProgram = (id) => allPrograms().some((p) => p.id === id);
/** A program run by the rx engine and screens: Daily Grind, Shortcut to Shred, and any built in the app. */
export const isRxId = (id) => !!allPrograms().find((p) => p.id === id)?.rx;

/** A session key or lift key that belongs to a program other than the 8-week block. */
export const isOtherProgramKey = (k) => typeof k === 'string' && /^(ffe_w|grind_|shred_|lift_|lifto_|own\d+_)/.test(k);
