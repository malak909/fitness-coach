// The weekly review: what the last seven days of logging add up to.
//
// Tony's question (14 Dec 2026): the cards already say what weight to use next
// time, but who looks at the bigger picture? "Your bench has stalled for three
// weeks", "you keep skipping workout 4". Two answers, both built on this file:
//
//   1. sevenDayReview() the app's own read of the week, on the Progress tab.
//      Fixed rules, on the phone, no internet: what went up, what stalled,
//      where it hurt, what was missed, and one thing to do about each.
//   2. coachBrief()    the same week as plain text, for the "Send to coach"
//      button: the log and what the rules noticed, ready to hand to a coach
//      who can actually think about it.
//
// It is "the last seven days", not "week 3 of the program", on purpose: none of
// these programs is tied to a calendar, and a review that only exists on
// Sundays is one nobody opens. It covers every program at once, because a
// week in which the program was changed is still one week of training.
//
// How two workouts on a lift are compared: by the best set of each, as an
// estimated one-rep max (weight x (1 + reps / 30)), so 185 x 10 counts as more
// than 185 x 8 and as about the same as 195 x 8 (UP_BAND and DOWN_BAND below
// say how far it has to move to count). That is only fair when the
// reps were in the same neighbourhood, so a set of 5 is never judged against a
// set of 28: such a pair is reported as "not compared", not guessed at.

import { ffeSlots } from './ffe-engine.mjs';
import { rxWhere, rxProgram, rxSlots } from './rx-engine.mjs';
import { sessionExercises, lookupExercise } from './engine.mjs';
import { liftOf } from './lifts.mjs';
import { pairByKey } from './ffe.mjs';
import { SESSIONS, SESSIONS_PER_WEEK } from './plan.mjs';
import { programName as nameOfProgram } from './programs.mjs';
import { historyLine, whenLine } from './history.mjs';
import { cardioWeek } from './cardio.mjs';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * How far the best set has to move to count. Not the same both ways, on
 * purpose: five more pounds, or one more rep, is progress someone worked for
 * (about +2.7% at 185 x 9), while one rep short on a given day is ordinary
 * (about -2.6%) and is not worth calling a decline. So "up" is anything past
 * 1.5%, and "down" takes a clear 4%: two reps short, or ten pounds off.
 */
export const UP_BAND = 0.015;
export const DOWN_BAND = 0.04;
/** Best-set reps further apart than this ratio are not compared. */
export const REPS_RATIO = 1.5;
/** A lift is stalled when this many workouts in a row brought nothing. */
export const STALL_OUTINGS = 3;
/** Stalls are only looked for inside this many days. */
const STALL_DAYS = 42;

const addDays = (iso, n) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
const shortDate = (iso) => { const [, m, d] = iso.split('-').map(Number); return `${MONTHS[m - 1]} ${d}`; };
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const lower = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : '');
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');
const programName = (id) => nameOfProgram(id);

const AREAS = [['pain_back', 'lower back'], ['pain_hip', 'hip'], ['pain_shoulder', 'shoulder']];
function painOf(row) {
  let best = { pain: 0, area: null };
  for (const [field, area] of AREAS) if ((row[field] ?? 0) > best.pain) best = { pain: row[field], area };
  return best;
}

export const working = (s) => (s.sets ?? []).filter((r) => (r.kind ?? 'working') !== 'warmup' && r.reps != null);
export const asSets = (rows) => [...rows]
  .sort((a, b) => (a.set_index ?? 0) - (b.set_index ?? 0))
  .map((r) => ({ weight: r.weight ?? null, reps: r.reps, repsB: r.reps_b ?? null }));

/** How many workouts a week the program on screen asks for. */
function expectedPerWeek(programId) {
  if (programId === 'ffe') return 5;
  if (programId === 'block') return SESSIONS_PER_WEEK;
  try { return rxProgram(programId).perWeek; } catch { return null; }
}

/**
 * Which workout a logged session was, what was on its list that day (swaps
 * included), and how to finish it if it was left open.
 */
export function describe(snap, s) {
  const key = String(s.session_key);
  try {
    if (key.startsWith('ffe_w')) {
      const n = Number(key.slice(5));
      return {
        program: 'ffe', title: `Workout ${n}`,
        short: `Workout ${n}`,
        slots: ffeSlots(snap, n, s.date).map((sl) => ({
          key: sl.key, short: sl.muscle,
          // Every workout has its own pair for a muscle, so the workout is named too.
          said: sl.other ? sl.aName : `the ${sl.muscle} pair in workout ${n}`,
          name: sl.other || sl.bName == null ? `${sl.muscle}: ${sl.aName}` : `${sl.muscle}: ${sl.aName}, then ${sl.bName}`,
        })),
        end: { route: '/api/ffe/end', body: { date: s.date, workout: n } },
      };
    }
    const at = rxWhere(key);
    if (at) {
      const p = rxProgram(at.program);
      return {
        // A program with no weeks to it (one built in the app) is just "Workout 2".
        program: at.program, title: p.weeks === 1 ? `${p.unit} ${at.n}` : `Week ${at.week} · ${p.unit} ${at.n}`,
        short: p.weeks === 1 ? `${p.unit} ${at.n}` : `Week ${at.week} · ${p.unit} ${at.n}`,
        slots: rxSlots(snap, p, at.week, at.n, s.date).map((sl) => ({ key: sl.key, short: sl.name, name: sl.name, said: lower(sl.name) })),
        end: { route: '/api/rx/end', body: { program: at.program, week: at.week, n: at.n, date: s.date } },
      };
    }
    if (SESSIONS[key]) {
      return {
        program: 'block', title: SESSIONS[key].name,
        short: SESSIONS[key].name,
        slots: sessionExercises(snap, key, s.date).map((e) => ({ key: e.key, short: e.name, name: e.name, said: lower(e.name) })),
        end: { route: '/api/session/end', body: { date: s.date, sessionKey: key } },
      };
    }
  } catch { /* a workout this build cannot place: fall through and name what it can */ }
  return { program: null, title: 'Workout', short: 'A workout', slots: [], end: null };
}

/** A name for a logged key that is on nobody's list today (older data, an added lift). */
export function nameOfKey(key) {
  try {
    const pair = pairByKey(key);
    if (pair) return `${pair.muscle}: ${pair.a.name}, then ${pair.b.name}`;
    return liftOf(key)?.name ?? lookupExercise(key)?.name ?? 'Something else';
  } catch { return 'Something else'; }
}

/** The best set of a workout on one lift: by estimated one-rep max, or by reps with no weight. */
export function bestOf(sets) {
  let top = null;
  for (const s of sets) {
    if (!(s.reps > 0)) continue;
    const loaded = s.weight != null && s.weight > 0;
    const score = loaded ? s.weight * (1 + s.reps / 30) : s.reps;
    if (!top || (loaded && !top.loaded) || (loaded === top.loaded && score > top.score)) {
      top = { loaded, score, weight: s.weight ?? null, reps: s.reps };
    }
  }
  return top;
}

/** now against before: 'up' | 'down' | 'same', or null when it would not be a fair comparison. */
function compare(now, before) {
  if (!now || !before || now.loaded !== before.loaded) return null;
  // No weight: by reps, and again one rep short is not a decline.
  if (!now.loaded) return now.reps > before.reps ? 'up' : now.reps <= before.reps - 2 ? 'down' : 'same';
  if (Math.max(now.reps, before.reps) / Math.min(now.reps, before.reps) > REPS_RATIO) return null;
  const change = now.score / before.score - 1;
  return change > UP_BAND ? 'up' : change < -DOWN_BAND ? 'down' : 'same';
}

/**
 * The last seven days, read.
 *
 *   snap        the whole log, every program
 *   today       the last day of the seven
 *   programId   the program on screen, for how many workouts a week it asks
 */
export function sevenDayReview(snap, today, programId = 'ffe') {
  const from = addDays(today, -6);
  const prevFrom = addDays(today, -13);
  const all = (snap.sessions ?? []).filter((s) => working(s).length || s.status === 'done');
  const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.id ?? 0) - (b.id ?? 0));
  const inWeek = all.filter((s) => s.date >= from && s.date <= today).sort(byDate);
  const prevDone = all.filter((s) => s.date >= prevFrom && s.date < from && s.status === 'done').length;

  // Every time each lift was trained, oldest first, for the comparisons.
  const outings = new Map();
  for (const s of [...all].sort(byDate)) {
    const rows = working(s);
    for (const key of new Set(rows.map((r) => r.exercise_key))) {
      const mine = rows.filter((r) => r.exercise_key === key);
      const sets = asSets(mine);
      if (!outings.has(key)) outings.set(key, []);
      outings.get(key).push({
        date: s.date, sets, best: bestOf(sets), line: historyLine(sets),
        pain: mine.map(painOf).reduce((a, b) => (b.pain > a.pain ? b : a), { pain: 0, area: null }),
      });
    }
  }

  // ---- the workouts of the week, written out
  const log = [];
  const names = new Map();
  const said = new Map();
  const unfinished = [];
  const skipped = [];
  for (const s of inWeek) {
    const d = describe(snap, s);
    const rows = working(s);
    const keys = [...new Set(rows.map((r) => r.exercise_key))];
    const listed = d.slots.filter((sl) => keys.includes(sl.key));
    const extra = keys.filter((k) => !d.slots.some((sl) => sl.key === k))
      .map((k) => ({ key: k, short: nameOfKey(k), name: nameOfKey(k), said: lower(nameOfKey(k)) }));
    const lifts = [...listed, ...extra].map((sl) => {
      names.set(sl.key, sl.name);
      said.set(sl.key, sl.said ?? lower(sl.name));
      const mine = rows.filter((r) => r.exercise_key === sl.key);
      const pain = mine.map(painOf).reduce((a, b) => (b.pain > a.pain ? b : a), { pain: 0, area: null });
      return { key: sl.key, name: sl.name, said: sl.said ?? lower(sl.name), line: historyLine(asSets(mine)), pain: pain.pain, area: pain.area };
    });
    const finished = s.status === 'done';
    const open = !finished && s.date === today;
    const missed = finished || !open ? d.slots.filter((sl) => !keys.includes(sl.key)).map((sl) => sl.short) : [];
    const entry = {
      date: s.date, when: whenLine(s.date), program: d.program,
      title: d.program ? `${programName(d.program)} · ${d.title}` : d.title,
      finished, inProgress: open, lifts,
    };
    log.push(entry);
    if (!finished && !open && rows.length) {
      // "Workout 3" is enough inside the program on screen; one from another
      // program says which program.
      const short = d.program && d.program !== programId ? entry.title : d.short;
      unfinished.push({ date: s.date, when: entry.when, title: entry.title, short, end: d.end });
    }
    // A finished workout with cards left untouched. An unfinished one is
    // reported as unfinished instead: everything after where it stopped would
    // otherwise be listed as skipped.
    if (finished && missed.length && rows.length) skipped.push({ date: s.date, when: entry.when, title: entry.title, names: missed });
  }

  // ---- each lift trained this week, against the time before
  const up = [], same = [], down = [], stalled = [], fresh = [], uncompared = [];
  for (const [key, list] of outings) {
    const mineThisWeek = list.filter((o) => o.date >= from && o.date <= today);
    if (!mineThisWeek.length) continue;
    const now = mineThisWeek[mineThisWeek.length - 1];
    const earlier = list.filter((o) => o.date < now.date).reverse(); // newest first
    const name = names.get(key) ?? nameOfKey(key);
    if (!earlier.length) { fresh.push({ key, name, now: now.line }); continue; }
    // The most recent earlier workout that is a fair comparison.
    const fair = earlier.slice(0, 6).filter((o) => compare(now.best, o.best) != null);
    if (!fair.length) {
      uncompared.push({ key, name, now: now.line, before: earlier[0].line, beforeWhen: whenLine(earlier[0].date) });
      continue;
    }
    const before = fair[0];
    const verdict = compare(now.best, before.best);
    const item = { key, name, now: now.line, before: before.line, beforeWhen: whenLine(before.date) };

    // Stalled: flat again, and the workout before was no better than the one
    // before that. A clear drop is "down", not a stall. Pain is its own
    // finding, so a sore week is neither.
    const third = fair[1];
    const recent = third && third.date >= addDays(now.date, -STALL_DAYS);
    if (STALL_OUTINGS === 3 && recent && verdict === 'same' && now.pain.pain < 4
      && compare(before.best, third.best) !== 'up' && compare(now.best, third.best) !== 'up') {
      stalled.push({
        ...item,
        lines: [third, before, now].map((o) => ({ when: whenLine(o.date), line: o.line })),
        suggest: `${cap(said.get(key) ?? lower(name))} has not moved in three workouts. Take about 10% off and build back up, or use Change exercise for two weeks.`,
      });
      continue;
    }
    (verdict === 'up' ? up : verdict === 'down' ? down : same).push(item);
  }

  // ---- where it hurt
  const pain = [];
  for (const entry of log) {
    for (const l of entry.lifts) {
      if (l.pain < 4) continue;
      const had = pain.find((p) => p.key === l.key);
      if (had && had.pain >= l.pain) continue;
      const item = {
        key: l.key, name: l.name, pain: l.pain, area: l.area, when: entry.when, stop: l.pain >= 6,
        suggest: l.pain >= 6
          ? `Stop ${l.said} until it is checked: pain hit ${l.pain}/10${l.area ? ` in the ${l.area}` : ''}.`
          : `${cap(l.said)} hurt (${l.pain}/10${l.area ? `, ${l.area}` : ''}). Go lighter next time, or use Change exercise.`,
      };
      if (had) Object.assign(had, item); else pain.push(item);
    }
  }
  pain.sort((a, b) => b.pain - a.pain);

  // ---- the same card skipped more than once
  const skipCount = new Map();
  for (const s of skipped) for (const n of s.names) skipCount.set(n, (skipCount.get(n) ?? 0) + 1);
  const repeats = [...skipCount].filter(([, n]) => n >= 2).map(([name, times]) => ({ name, times }));

  const done = log.filter((e) => e.finished).length;
  const expected = expectedPerWeek(programId);
  // Runs and other cardio, from any program (core/cardio.mjs).
  const cw = cardioWeek(snap, today);
  const cardio = cw.sessions;

  // ---- what to do, most important first
  const suggestions = [];
  for (const p of pain) suggestions.push(p.suggest);
  for (const u of unfinished) {
    suggestions.push(`${u.short} from ${u.when} was not finished. Finish it below, so the app can set next time's weights from it.`);
  }
  // One or two stalls are named. More than that is one line: a page of the
  // same sentence is how a review stops being read.
  if (stalled.length <= 2) for (const s of stalled) suggestions.push(s.suggest);
  else {
    suggestions.push(`${stalled.length} lifts have not moved in three workouts (listed under Stalled). `
      + `Pick the one or two that matter most: take about 10% off and build back up, or use Change exercise for two weeks.`);
  }
  if (down.length >= 2) {
    suggestions.push(`${plural(down.length, 'lift')} went down. If sleep or food was short this week, hold those weights next time instead of pushing them.`);
  }
  if (expected && log.length && done < expected - 1) {
    suggestions.push(`${done} of ${expected} workouts finished. ${programName(programId)} is written for ${expected} a week.`);
  }
  for (const r of repeats) suggestions.push(`${r.name} was skipped in ${r.times} workouts. If it is the equipment, use Change exercise instead of leaving it out.`);
  // A run that left the back or hip sore the next morning.
  for (const c of cw.rows) {
    if (c.pain != null && c.pain >= 4) {
      suggestions.push(`${c.head} on ${c.when} left your back or hip at ${c.pain}/10 the next morning. Keep the next one shorter or easier until that is 3 or less.`);
    }
  }
  if (!suggestions.length && log.length) suggestions.push('Nothing to change. Keep going as the cards say.');
  if (!suggestions.length && cw.sessions) suggestions.push('Nothing to change. Log a workout and the lifts show up here too.');

  const counted = [];
  if (up.length) counted.push(`${up.length} up`);
  if (same.length) counted.push(`${same.length} the same`);
  if (down.length) counted.push(`${down.length} down`);
  if (stalled.length) counted.push(`${stalled.length} stalled`);
  const cardioSay = !cw.sessions ? ''
    : ` Cardio: ${plural(cw.sessions, 'session')}, ${cw.minutes} minutes.`
      + (cw.runs.longest != null && cw.runs.bestBefore != null && cw.runs.longest > cw.runs.bestBefore
        ? ` Longest run yet: ${cw.runs.longest} minutes, up from ${cw.runs.bestBefore}.` : '');
  const headline = !log.length
    ? (cw.sessions ? `No workouts in the last 7 days.${cardioSay}` : 'Nothing logged in the last 7 days.')
    : `${plural(done, 'workout')} finished${expected ? ` of ${expected}` : ''}.`
      + (counted.length ? ` Lifts: ${counted.join(', ')}.` : fresh.length ? ' Everything was a first time, so there is nothing to compare yet.' : '')
      + (pain.length ? ` Pain on ${plural(pain.length, 'lift')}.` : '')
      + cardioSay;

  return {
    from, to: today, label: `${shortDate(from)} – ${shortDate(today)}`,
    program: { id: programId, name: programName(programId) },
    empty: !log.length && !cw.sessions,
    headline, suggestions,
    workouts: { done, expected, prevDone, started: unfinished.length, cardio },
    cardio: cw,
    up, same, down, stalled, fresh, uncompared, pain, skipped, unfinished,
    log,
  };
}

/**
 * The week as plain text, for a coach. Self-contained: it says what it is,
 * what is being asked, what the app's rules noticed, and then the log itself,
 * so it reads the same pasted into a new chat as into a long-running one.
 * `question` is whatever the lifter typed to ask, if anything.
 */
export function coachBrief(review, question = '') {
  const r = review;
  const out = [];
  const say = (s = '') => out.push(s);
  say(`WEEKLY TRAINING REVIEW: ${r.label}`);
  say(`Program: ${r.program.name}.`);
  say();
  say('You are my strength coach. Below is my last seven days from my training app: what the app\'s fixed rules noticed, then the full log. '
    + 'Tell me what to change next week, any lift I should take weight off or swap, and anything in the pain notes I should act on. '
    + 'Lead with the answer and be direct.');
  const q = String(question ?? '').trim();
  if (q) { say(); say(`MY QUESTION: ${q}`); }

  say();
  say('SUMMARY');
  say(`- ${r.headline}`);
  say(`- The week before: ${plural(r.workouts.prevDone, 'workout')} finished.`);
  if (r.cardio?.sessions) {
    say(`- Cardio this week: ${plural(r.cardio.sessions, 'session')}, ${r.cardio.minutes} minutes (the week before: ${r.cardio.prevMinutes} minutes).`);
  }

  const group = (title, items, line) => {
    if (!items.length) return;
    say();
    say(title);
    for (const i of items) say(`- ${line(i)}`);
  };
  group('CARDIO (the pain figure is my back and hip the morning after a run, 0-10)', r.cardio?.rows ?? [],
    (c) => `${c.when}: ${c.head}${c.sub ? ', ' + c.sub : ''}${c.after ? ', after ' + c.after : ''}${c.pain != null ? `, next morning ${c.pain}/10` : ''}`);
  group('PAIN (0-10; my rule is 4-5 lighten or swap, 6+ stop)', r.pain,
    (p) => `${p.name}: ${p.pain}/10${p.area ? `, ${p.area}` : ''}, ${p.when}`);
  group('STALLED (three workouts in a row with no progress)', r.stalled,
    (s) => `${s.name}: ${s.lines.map((l) => `${l.when} ${l.line}`).join(' | ')}`);
  group('WENT DOWN', r.down, (i) => `${i.name}: ${i.before} (${i.beforeWhen}) -> ${i.now}`);
  group('WENT UP', r.up, (i) => `${i.name}: ${i.before} (${i.beforeWhen}) -> ${i.now}`);
  group('ABOUT THE SAME', r.same, (i) => `${i.name}: ${i.before} (${i.beforeWhen}) -> ${i.now}`);
  group('NOT COMPARED (the reps were too different from last time)', r.uncompared,
    (i) => `${i.name}: ${i.before} (${i.beforeWhen}) -> ${i.now}`);
  group('FIRST TIME ON THESE', r.fresh, (i) => `${i.name}: ${i.now}`);
  group('STARTED BUT NOT FINISHED', r.unfinished, (u) => `${u.title}, ${u.when}`);
  group('SKIPPED INSIDE A FINISHED WORKOUT', r.skipped, (s) => `${s.title}, ${s.when}: ${s.names.join(', ')}`);
  group('WHAT THE APP SUGGESTED', r.suggestions, (s) => s);

  say();
  say('THE LOG (weight x reps for each set; "14 + 7" is a set of two moves back to back at one weight)');
  if (!r.log.length) say('Nothing logged in these seven days.');
  for (const e of r.log) {
    say();
    say(`${e.when}: ${e.title}${e.finished ? '' : e.inProgress ? ' (in progress)' : ' (not finished)'}`);
    for (const l of e.lifts) say(`  ${l.name}: ${l.line}${l.pain >= 1 ? ` [pain ${l.pain}/10${l.area ? ` ${l.area}` : ''}]` : ''}`);
    if (!e.lifts.length) say('  No sets logged.');
  }
  return out.join('\n');
}
