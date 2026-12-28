// Machine match: "I bench 135. What do I load on the chest machine?"
//
// Tony, 28 Dec 2026: "The intent of the other workouts is to make sure that
// I'm lifting the proper amount every time so I'm not going low." He had been
// told the app gives no number for a machine ("start light, find it"), which
// is honest and no help at the machine.
//
// So a machine in his gym that has a bar lift behind it gets a number, and the
// number always says where it came from:
//
//   own   he has done both the bar lift and the machine within two months of
//         each other: the ratio between them is his, measured from his log.
//   est   a published ratio, until he has. A starting point, said as one, with
//         a lighter first set to feel the machine out.
//
// The published ratios are from Strength Level's lift-against-lift standards
// (strengthlevel.com/strength-standards/<a>-vs-<b>/lb, read 28 Dec 2026): the
// machine's standard over the bar lift's, for men, between the Novice and
// Intermediate rows, rounded DOWN. They compare everyone who logged one lift
// with everyone who logged the other, on whatever machine they had, so they
// are a starting point and nothing more:
//
//                       novice   intermediate   used
//   chest press / bench   0.81       0.89        0.85
//   sled leg press / squat 1.61      1.73        1.65
//   hack squat / squat    1.04       1.16        1.10
//   belt squat / squat    1.33       1.49        1.30  (a lever machine: kept low)
//   machine shoulder press / shoulder press 1.03  1.18  1.10
//   machine row / bent-over row 1.07  1.15        1.10
//   machine curl / barbell curl 1.21  1.23        1.20
//
// There is no table for the decline press machine, so it uses the chest
// press's, which is the cautious side: a decline is usually the stronger press.
//
// Machines with no bar lift behind them (leg extension, leg curl, calf,
// pulldown, glute drive) get no number here. Their own last weight is the
// only honest one.
//
// A weight means nothing without its reps, so everything is compared through
// the Epley one-rep-max estimate, the same formula the single-lift programs
// already use: 135 for 10 and 150 for 6 are the same bench.

import { DEFAULT_EQUIPMENT, snapWeight } from './equipment.mjs';
import { loadBreakdown } from './progression.mjs';
import { GYM_MACHINES, machineFor, machineKeys } from './gym.mjs';

/** The bar lifts a machine's number can be worked out from, and every key each is logged under. */
export const BAR_LIFTS = [
  { id: 'bench', name: 'Bench press', keys: ['lift_bench_press', 'ffe_w5_chest', 'bb_bench'] },
  { id: 'squat', name: 'Squat', keys: ['lift_squat', 'ffe_w2_legs', 'box_squat'] },
  { id: 'row', name: 'Barbell row', keys: ['lift_bb_row', 'ffe_w5_back', 'bb_row'] },
  { id: 'press', name: 'Barbell shoulder press', keys: ['lift_bb_shoulder_press', 'ohp'] },
  { id: 'curl', name: 'Barbell curl', keys: ['lift_bb_curl', 'ffe_wx_biceps_bar', 'ez_curl'] },
];
const LIFT = Object.fromEntries(BAR_LIFTS.map((l) => [l.id, l]));

/** The machines that have a bar lift behind them. `machine` is the id in core/gym.mjs. */
export const MACHINE_MATCHES = [
  { id: 'chest_press', machine: 'hs_chest_back', name: 'Hammer Strength chest press', from: 'bench', ratio: 0.85,
    keys: ['lift_machine_chest_press', 'ffe_wx_chest_machine', 'machine_chest_press'] },
  { id: 'decline_press', machine: 'hs_decline_press', name: 'Hammer Strength decline press', from: 'bench', ratio: 0.85,
    keys: ['lift_decline_press_machine', 'ffe_wx_chest_decline', 'hs_decline_press'] },
  { id: 'leg_press', machine: 'leg_press', name: 'Leg press', from: 'squat', ratio: 1.65,
    keys: ['lift_leg_press', 'ffe_wx_legs_leg_press', 'leg_press'] },
  { id: 'hack_squat', machine: 'hack_squat', name: 'Hack squat machine', from: 'squat', ratio: 1.1,
    keys: ['lift_hack_squat_machine', 'ffe_wx_legs_hack', 'hack_squat'] },
  { id: 'belt_squat', machine: 'hs_belt_squat', name: 'Hammer Strength belt squat', from: 'squat', ratio: 1.3,
    keys: ['lift_belt_squat', 'ffe_wx_legs_belt', 'belt_squat'] },
  { id: 'row', machine: 'hs_row', name: 'Hammer Strength row', from: 'row', ratio: 1.1,
    keys: ['lift_row_machine', 'ffe_wx_back_row_machine', 'row_machine'] },
  { id: 'shoulder_press', machine: 'hs_shoulder_press', name: 'Hammer Strength shoulder press', from: 'press', ratio: 1.1,
    keys: ['lift_machine_shoulder_press', 'ffe_wx_shoulders_machine', 'machine_shoulder_press'] },
  { id: 'bicep', machine: 'hs_seated_bicep', name: 'Hammer Strength seated bicep', from: 'curl', ratio: 1.2,
    keys: ['lift_curl_machine', 'ffe_wx_biceps_machine', 'curl_machine'] },
];
const BY_KEY = {};
for (const m of MACHINE_MATCHES) for (const k of m.keys) BY_KEY[k] = m;

/** The match a set's key belongs to, or null when its machine has no bar lift behind it. */
export const matchOfKey = (key) => BY_KEY[key] ?? null;

// Every one of these machines takes plates on a peg each side (core/gym.mjs).
const PLATES = { key: 'match_machine', load: 'plate_machine', sides: 2 };

// How far apart, in days, a bar outing and a machine outing can be and still
// be a fair pair. Further than this and one of them is from a different lifter.
export const PAIR_DAYS = 60;
// A lighter opener for a number that is only an estimate.
export const FIRST_SET = 0.7;
// Under this share of the aim, a logged set is called light.
export const LIGHT = 0.8;
// A learned ratio this far from the published one is a typo or another
// exercise logged on the card, not a measurement.
const SANE = [0.5, 2];

const fmt = (n) => (n == null ? '' : Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10));
const lower = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : '');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDate = (iso) => { const [, m, d] = String(iso).split('-').map(Number); return `${MONTHS[m - 1]} ${d}`; };
const days = (a, b) => Math.abs(Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400000));

/** Which program a key belongs to: their sets are done differently, so like is compared with like first. */
const familyOf = (key) => (key.startsWith('ffe_') ? 'ffe' : key.startsWith('lift_') ? 'rx' : 'block');

const REP_CAP = 30;
/** One-rep-max estimate (Epley), the common currency between rep ranges. */
export const e1rm = (weight, reps) => weight * (1 + Math.min(reps, REP_CAP) / 30);
/** A number said at other reps. `n.reps` null means "at whatever reps you do", so it stands as it is. */
export function atReps(n, reps) {
  if (!n || n.weight == null) return null;
  if (n.reps == null || reps == null) return n.weight;
  return e1rm(n.weight, n.reps) / (1 + Math.min(reps, REP_CAP) / 30);
}

/**
 * The times any of `keys` was trained, newest first: one row per workout, its
 * best set. Warm-ups and sets with no weight are left out.
 *   opts: { onOrBefore, except (a session id: today's own) }
 */
export function outingsOf(snap, keys, { onOrBefore = null, except = null } = {}) {
  const want = new Set(keys);
  const rows = [];
  for (const s of snap?.sessions ?? []) {
    if (except != null && s.id === except) continue;
    if (onOrBefore && s.date > onOrBefore) continue;
    let best = null;
    for (const r of s.sets ?? []) {
      if (!want.has(r.exercise_key) || (r.kind ?? 'working') === 'warmup') continue;
      if (!(r.weight > 0) || !(r.reps > 0)) continue;
      const e = e1rm(r.weight, r.reps);
      if (!best || e > best.e1rm) best = { key: r.exercise_key, weight: r.weight, reps: r.reps, e1rm: e };
    }
    if (best) rows.push({ ...best, date: s.date, id: s.id ?? 0, family: familyOf(best.key) });
  }
  return rows.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id));
}

/** The numbers typed in on the Reference tab: { bench: { weight, date } }. */
export const typedLifts = (snap) => {
  const t = snap?.settings?.matchLifts;
  return t && typeof t === 'object' && !Array.isArray(t) ? t : {};
};

/** Check a typed number before it is stored. Returns the clean weight, or throws. */
export function checkTyped(liftId, weight) {
  if (!LIFT[liftId]) throw Object.assign(new Error('No such lift.'), { status: 400 });
  if (weight == null || weight === '') return null;
  const w = Number(weight);
  if (!Number.isFinite(w) || w < 5 || w > 1500) {
    throw Object.assign(new Error('Type the weight in pounds, between 5 and 1500.'), { status: 400 });
  }
  return Math.round(w * 2) / 2;
}

/**
 * Where a bar lift stands now: { lift, name, weight, reps, date, from }.
 *   from 'log'    the best set of the latest workout with it
 *        'typed'  a number typed on the Reference tab, when that is newer than
 *                 the log or there is no log. It has no reps: it is taken as
 *                 "the weight I use", at whatever reps are being done.
 * `prefer` is the program asking (ffe | rx | block): its own sets win when
 * they are not much older than the newest, because like compares best with like.
 */
export function barNow(snap, liftId, { prefer = null, onOrBefore = null, except = null } = {}) {
  const lift = LIFT[liftId];
  if (!lift) return null;
  const all = outingsOf(snap, lift.keys, { onOrBefore, except });
  const newest = all[0] ?? null;
  let logged = newest;
  if (logged && prefer) {
    const mine = all.find((o) => o.family === prefer);
    if (mine && days(logged.date, mine.date) <= 45) logged = mine;
  }
  const t = typedLifts(snap)[liftId];
  // Looking back at an earlier day, a number typed after it was not known yet.
  const typed = t && t.weight > 0 && !(onOrBefore && t.date && t.date > onOrBefore) ? { weight: t.weight, date: t.date ?? '' } : null;
  if (typed && (!newest || typed.date >= newest.date)) {
    return { lift: liftId, name: lift.name, weight: typed.weight, reps: null, date: typed.date || null, from: 'typed' };
  }
  if (!logged) return null;
  return { lift: liftId, name: lift.name, weight: logged.weight, reps: logged.reps, date: logged.date, from: 'log' };
}

/**
 * His own ratio for one machine: its latest workout, against the bar lift's
 * workout nearest before it (the bar lift as it stood when he was on the
 * machine), or the nearest after when there is none before. Null until both
 * exist within PAIR_DAYS.
 * Returns { ratio, machine: { weight, reps, date }, bar: { weight, reps, date } }.
 */
export function ownRatio(snap, match, opts = {}) {
  const lift = LIFT[match.from];
  const bars = outingsOf(snap, lift.keys, opts);
  if (!bars.length) return null;
  for (const m of outingsOf(snap, match.keys, opts).slice(0, 5)) {
    const near = bars.map((x) => ({ x, d: days(x.date, m.date), after: x.date > m.date }));
    const b = near.sort((p, q) => (p.after - q.after) || (p.d - q.d)).find((p) => p.d <= PAIR_DAYS);
    if (!b || b.d > PAIR_DAYS) continue;
    const ratio = m.e1rm / b.x.e1rm;
    if (ratio < match.ratio * SANE[0] || ratio > match.ratio * SANE[1]) continue;
    const pick = ({ weight, reps, date }) => ({ weight, reps, date });
    return { ratio, machine: pick(m), bar: pick(b.x) };
  }
  return null;
}

const sayLoad = (w, equipment) => loadBreakdown(PLATES, w, { equipment }).plain;
// A worked-out number is rounded down to a ten first (a five each side), so it
// is a load that is quick to make and never four small plates deep.
const tidy = (w, equip) => snapWeight(PLATES, Math.floor((w + 1e-9) / 10) * 10, equip);

/**
 * What to load on a matched machine.
 *
 *   key or match id   which machine
 *   reps              the reps it is for (the middle of today's range). Null
 *                     on the Reference tab: "for the same reps as the bar lift".
 *   prefer            ffe | rx | block, see barNow
 *
 * Returns null when the machine has no bar lift behind it or that lift has no
 * number yet. Otherwise { id, name, lift, liftName, bar, basis, ratio, raw, aim,
 * plain, first, firstPlain, note, pair }.
 */
export function matchFor(snap, keyOrId, { reps = null, prefer = null, equipment = null, onOrBefore = null, except = null } = {}) {
  const match = BY_KEY[keyOrId] ?? MACHINE_MATCHES.find((m) => m.id === keyOrId) ?? null;
  if (!match) return null;
  const equip = equipment ?? DEFAULT_EQUIPMENT;
  const opts = { onOrBefore, except };
  const bar = barNow(snap, match.from, { prefer: prefer ?? (BY_KEY[keyOrId] ? familyOf(keyOrId) : null), ...opts });
  if (!bar) return null;

  const own = ownRatio(snap, match, opts);
  const ratio = own ? own.ratio : match.ratio;
  const at = atReps(bar, reps);
  const raw = at * ratio;
  const aim = tidy(raw, equip);
  if (!(aim > 0)) return null;

  const liftName = LIFT[match.from].name;
  const barSays = `${fmt(bar.weight)} lb${bar.reps != null ? ` for ${fmt(bar.reps)}` : ''}`;
  let first = null, note;
  if (own) {
    note = `From your own lifts: ${fmt(own.bar.weight)} for ${fmt(own.bar.reps)} on the ${lower(liftName)} `
      + `and ${fmt(own.machine.weight)} for ${fmt(own.machine.reps)} here.`;
  } else {
    const f = tidy(raw * FIRST_SET, equip);
    first = f > 0 && f < aim ? f : null;
    note = `From your ${lower(liftName)} of ${barSays}. An estimate until you have done both.`;
  }
  return {
    id: match.id, name: match.name, lift: match.from, liftName, bar,
    basis: own ? 'own' : 'est', ratio, raw, aim,
    plain: sayLoad(aim, equip),
    first, firstPlain: first != null ? sayLoad(first, equip) : null,
    note, pair: own,
  };
}

/**
 * The line for "change exercise" and for a card with no weight of its own:
 * { basis: 'match', weight, note, short }, or null.
 */
export function matchDirection(snap, key, opts = {}) {
  const m = matchFor(snap, key, opts);
  if (!m) return null;
  const note = m.basis === 'own'
    ? `${m.note} Set 1 is the real test.`
    : `${m.note}${m.firstPlain ? ` Try ${m.firstPlain} first to feel the machine out.` : ''}`;
  return {
    basis: 'match', weight: m.aim, note,
    short: `${m.basis === 'own' ? 'From your own lifts' : `From your ${lower(m.liftName)}`}: ${m.plain}`,
    match: m,
  };
}

/**
 * After a set on a matched machine: was it light for him? One sentence, or null.
 *
 * Every program here already says "too light" when the reps run past the
 * range. This catches the other case: the reps stopped inside the range
 * because the card said so, on a weight well under what his bar lift says he
 * can do. It cannot know that, so it asks rather than tells.
 *
 * A published ratio stops being used for this once the machine has been done
 * twice: by then his own log knows better than the table does.
 */
export function lightCheck(snap, key, { weight, reps, prefer = null, equipment = null, onOrBefore = null, except = null } = {}) {
  if (!(weight > 0) || !(reps > 0)) return null;
  const m = matchFor(snap, key, { reps, prefer, equipment, onOrBefore, except });
  if (!m || weight >= m.raw * LIGHT || m.aim <= weight) return null;
  if (m.basis === 'est' && outingsOf(snap, BY_KEY[key].keys, { onOrBefore, except }).length >= 2) return null;
  return `That is light next to your ${lower(m.liftName)}, which says about ${m.plain} here. `
    + 'If you had reps left, go up.';
}

/**
 * On a card whose weight is the machine's own: has the bar lift moved on since?
 * One sentence when his own ratio now says clearly more than the card does.
 */
export function movedOn(snap, key, weight, opts = {}) {
  if (!(weight > 0)) return null;
  const m = matchFor(snap, key, opts);
  if (!m || m.basis !== 'own' || m.aim < weight * 1.1) return null;
  return `Your ${lower(m.liftName)} has gone up since you were last on this. By your own numbers it is about ${m.plain} now.`;
}

/** Everything the Reference card shows. */
export function matchCard(snap, equipment, today = null) {
  const equip = equipment ?? DEFAULT_EQUIPMENT;
  const opts = { onOrBefore: today };
  const when = (iso) => (iso ? (iso === today ? 'today' : shortDate(iso)) : null);
  const lifts = BAR_LIFTS.map((l) => {
    const now = barNow(snap, l.id, opts);
    const typed = typedLifts(snap)[l.id]?.weight ?? null;
    const logged = outingsOf(snap, l.keys, opts)[0] ?? null;
    const machines = MACHINE_MATCHES.filter((m) => m.from === l.id).map((m) => {
      const r = now ? matchFor(snap, m.id, { equipment: equip, ...opts }) : null;
      const last = outingsOf(snap, m.keys, opts)[0] ?? null;
      const start = GYM_MACHINES.find((g) => g.id === m.machine)?.start ?? null;
      return {
        id: m.id, name: m.name, start,
        aim: r?.aim ?? null, plain: r?.plain ?? null, first: r?.first ?? null, firstPlain: r?.firstPlain ?? null,
        basis: r?.basis ?? null, note: r?.note ?? null,
        last: last ? { weight: last.weight, reps: last.reps, when: when(last.date) } : null,
      };
    });
    return {
      id: l.id, name: l.name,
      number: now ? { weight: now.weight, reps: now.reps, from: now.from, when: when(now.date) } : null,
      typed,
      // Said when a typed number is being used although there is a log, so it can be handed back.
      logged: logged ? { weight: logged.weight, reps: logged.reps, when: when(logged.date) } : null,
      machines,
    };
  });

  // The rest of the gym's machines: nothing to work a number out from, so
  // their own last weight is the whole answer.
  const matched = new Set(MACHINE_MATCHES.flatMap((m) => m.keys));
  const others = [];
  for (const g of GYM_MACHINES) {
    const keys = machineKeys().filter((k) => machineFor(k)?.id === g.id && !matched.has(k));
    if (!keys.length) continue;
    // One machine, two jobs: only the half with no bar lift is listed here.
    const name = g.id === 'hs_chest_back' ? 'Hammer Strength pulldown'
      : g.id === 'leg_press' ? 'Calf raise on the leg press' : g.name;
    const last = outingsOf(snap, keys, opts)[0] ?? null;
    others.push({
      id: g.id, name,
      last: last ? { weight: last.weight, reps: last.reps, when: when(last.date), plain: sayLoad(last.weight, equip) } : null,
    });
  }
  return { lifts, others };
}
