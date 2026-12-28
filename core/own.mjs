// A program you build yourself.
//
// Tony asked for a Programs tab "so I can add and delete anything else on
// there". Switching and taking off the list cover the programs the app ships
// with; this is the adding. A program built here is a short list of workouts,
// each a list of lifts with sets and a rep range. It runs on the same engine
// and screens as Daily Grind and Shortcut to Shred (core/rx-engine.mjs), so
// it gets everything they have without a line of its own: the one-step flow,
// the weight picker, Change exercise, Last time, the weekly review, History.
//
// The lifts come from the same catalog (core/lifts.mjs), and a set is saved
// under the lift's own key, so a bench press done here and one done in Daily
// Grind are one history.
//
// What it stores is only the definition:
//   { id: 'own1', name, workouts: [{ name, lifts: [{ lift, sets, lo, hi }] }] }
// kept in settings. Deleting a program removes that; the sets logged under it
// stay in the log.

import { LIFTS } from './lifts.mjs';
import { setOwnPrograms } from './programs.mjs';

export const OWN_LIMITS = { workouts: 7, lifts: 12, sets: 6, name: 30 };
/** The rep ranges the builder offers. Any whole-number range is accepted. */
export const REP_CHOICES = [[5, 8], [8, 12], [12, 15], [15, 20]];

const bad = (message) => Object.assign(new Error(message), { status: 400 });
const dash = (lo, hi) => (lo === hi ? `${lo}` : `${lo}–${hi}`);

/**
 * Check what the builder sent and return the definition to store (without id).
 * Throws an Error with a plain sentence that says what to fix.
 */
export function checkOwn(body) {
  const name = String(body?.name ?? '').trim().replace(/\s+/g, ' ');
  if (!name) throw bad('Give the program a name.');
  if (name.length > OWN_LIMITS.name) throw bad(`Keep the name to ${OWN_LIMITS.name} letters or fewer.`);
  const list = Array.isArray(body?.workouts) ? body.workouts : [];
  if (!list.length) throw bad('Add at least one workout.');
  if (list.length > OWN_LIMITS.workouts) throw bad(`A program here can have up to ${OWN_LIMITS.workouts} workouts.`);
  const workouts = list.map((w, i) => {
    const where = `Workout ${i + 1}`;
    const lifts = Array.isArray(w?.lifts) ? w.lifts : [];
    if (!lifts.length) throw bad(`${where} has no exercises yet. Add one, or remove the workout.`);
    if (lifts.length > OWN_LIMITS.lifts) throw bad(`${where} has more than ${OWN_LIMITS.lifts} exercises.`);
    const seen = new Set();
    return {
      name: String(w?.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 24),
      lifts: lifts.map((l) => {
        const lift = LIFTS[l?.lift];
        if (!lift) throw bad(`${where}: "${l?.lift}" is not an exercise the app knows.`);
        if (seen.has(lift.id)) throw bad(`${where} has ${lift.name} twice.`);
        seen.add(lift.id);
        const sets = Number(l.sets), lo = Number(l.lo), hi = Number(l.hi);
        if (!Number.isInteger(sets) || sets < 1 || sets > OWN_LIMITS.sets) throw bad(`${where}, ${lift.name}: 1 to ${OWN_LIMITS.sets} sets.`);
        if (!Number.isInteger(lo) || !Number.isInteger(hi) || lo < 1 || hi > 50 || lo > hi) throw bad(`${where}, ${lift.name}: the reps do not make a range.`);
        return { lift: lift.id, sets, lo, hi };
      }),
    };
  });
  return { name, workouts };
}

/** The next free id: own1, own2, ... Never reuses a number, so an old log is never mistaken for a new program. */
export function nextOwnId(defs, everUsed = 0) {
  const top = Math.max(everUsed, 0, ...(defs ?? []).map((d) => Number(String(d.id).slice(3)) || 0));
  return `own${top + 1}`;
}

const blurbOf = (d) => {
  const n = d.workouts.length;
  const lifts = d.workouts.reduce((a, w) => a + w.lifts.length, 0);
  return `Your own: ${n} workout${n === 1 ? '' : 's'}, ${lifts} exercise${lifts === 1 ? '' : 's'}. Straight sets.`;
};

// ---- the registry: what the engine and the screens look programs up in
let defs = [];
let stamp = '[]';
const built = new Map();

/** Make these the programs that exist. Called with whatever settings holds, before anything reads a program. */
export function useOwn(list) {
  const clean = (Array.isArray(list) ? list : []).filter((d) => d && /^own\d+$/.test(d.id) && Array.isArray(d.workouts));
  const next = JSON.stringify(clean);
  if (next === stamp) return;
  stamp = next;
  defs = clean;
  built.clear();
  setOwnPrograms(defs.map((d) => ({ id: d.id, name: d.name, blurb: blurbOf(d), rx: true, own: true })));
}
export const ownDefs = () => defs;

/** The engine's view of one: the same shape as core/grind.mjs and core/shred.mjs export. */
export function ownRxProgram(id) {
  if (built.has(id)) return built.get(id);
  const d = defs.find((x) => x.id === id);
  if (!d) return null;
  const lists = { workouts: d.workouts.map((w, i) => ({ n: i + 1, name: w.name, lifts: w.lifts })), notes: {}, gaps: [] };
  const workout = (n) => lists.workouts.find((w) => w.n === n) ?? null;
  const count = d.workouts.length;
  const p = {
    id: d.id, name: d.name, author: 'You', prefix: `${d.id}_`, own: true,
    weeks: 1, perWeek: count, unit: 'Workout', supersets: false,
    lists,
    readLists: (x) => x,
    slots: (ls, _week, n) => (ls?.workouts?.find((w) => w.n === n)?.lifts ?? []).map((l) => ({
      lift: l.lift, as: null, note: null, sets: l.sets, repLow: l.lo, repHigh: l.hi, tech: 'none', group: null, pos: null,
    })),
    headline: (_week, n) => {
      const w = workout(n);
      const los = (w?.lifts ?? []).map((l) => l.lo), his = (w?.lifts ?? []).map((l) => l.hi);
      return {
        reps: los.length ? dash(Math.min(...los), Math.max(...his)) : '',
        tech: 'none', techLabel: 'straight sets', focus: w?.name || `Workout ${n}`,
      };
    },
    method: () => [
      'Straight sets: do a set, rest, do the next.',
      'Rest about 90 seconds between sets. Take longer on the heavy ones.',
      'Weight: pick one that puts set 1 inside the rep range. Past the top of the range on set 1, and it goes up next time. Short of the range, and it comes down.',
    ],
    weekDone: () => (count === 1
      ? 'That is the whole program. It comes round again next time.'
      : `That was the last of the ${count} workouts. Next time starts again at workout 1.`),
    between: () => 'Rest about 90 seconds, then the next set.',
    plan: {
      tagline: `Your own · ${count} workout${count === 1 ? '' : 's'} · straight sets`,
      how: [
        `${count === 1 ? 'One workout' : `${count} workouts`}, done in order. The app serves the next one whenever you show up.`,
        'Each exercise is straight sets at its own rep range. Rest about 90 seconds between sets.',
        'The weight follows set 1: past the top of the range it goes up next time, short of the range it comes down, inside the range it stays.',
        'Change it any time from the Programs tab. Your logged sets stay with each exercise.',
      ],
      why: [],
      facts: [],
      gaps: ['This is a program you built, so there is no written method behind it. The app applies the same weight rule it uses for the others.'],
      source: 'Built in the app.',
    },
  };
  built.set(id, p);
  return p;
}
export const ownRxAll = () => defs.map((d) => ownRxProgram(d.id));
