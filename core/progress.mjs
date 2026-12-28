// Looking back: every day you trained, each lift over time, and your cardio.
//
// The log always held this. What was missing was a way to read it: there was
// the "Last time" box on a card (four sessions of one lift), and the weekly
// review (seven days). Nothing answered "what did I do on the 17th?" or "is
// my bench going up?". Tony: "my workout history, how am I reviewing that?"
//
// Pure, over the same snapshot the engines read. It adds nothing to what is
// stored; everything already logged shows up the day this ships.

import { working, asSets, describe, nameOfKey, bestOf } from './review.mjs';
import { historyLine, whenLine } from './history.mjs';
import { cardioHead, cardioSub, runSeries, minutesOf, dayLabel } from './cardio.mjs';
import { allPrograms } from './programs.mjs';

const programName = (id) => allPrograms().find((p) => p.id === id)?.name ?? null;
const byDateDesc = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.id ?? 0) - (a.id ?? 0));
const byDateAsc = (a, b) => -byDateDesc(a, b);
const fmt = (n) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10));
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const AREAS = [['pain_back', 'lower back'], ['pain_hip', 'hip'], ['pain_shoulder', 'shoulder']];
const worstPain = (rows) => {
  let best = { pain: 0, area: null };
  for (const r of rows) for (const [f, area] of AREAS) if ((r[f] ?? 0) > best.pain) best = { pain: r[f], area };
  return best;
};

/**
 * Every workout and every cardio session, newest first.
 * [{ id, kind: 'workout'|'cardio', date, when, title, sub, finished, lifts: [{ name, line, pain, area }] }]
 */
export function trainingHistory(snap, { limit = 120 } = {}) {
  const out = [];
  for (const s of snap.sessions ?? []) {
    const rows = working(s);
    if (!rows.length && s.status !== 'done') continue;
    const d = describe(snap, s);
    const keys = [...new Set(rows.map((r) => r.exercise_key))];
    const named = (key) => d.slots.find((sl) => sl.key === key)?.name ?? nameOfKey(key);
    // In the order the workout lists them, then anything else that was logged.
    const ordered = [...d.slots.map((sl) => sl.key).filter((k) => keys.includes(k)), ...keys.filter((k) => !d.slots.some((sl) => sl.key === k))];
    const finished = s.status === 'done';
    out.push({
      id: `w${s.id}`, kind: 'workout', date: s.date, when: dayLabel(s.date),
      title: d.title, program: programName(d.program),
      sub: [rows.length ? plural(rows.length, 'set') : 'no sets', finished ? null : 'not finished'].filter(Boolean).join(' · '),
      finished,
      lifts: ordered.map((key) => {
        const mine = rows.filter((r) => r.exercise_key === key);
        const p = worstPain(mine);
        return { name: named(key), line: historyLine(asSets(mine)), pain: p.pain, area: p.area };
      }),
    });
  }
  for (const c of snap.cardio ?? []) {
    if (c.completed === 0) continue;
    out.push({
      id: `c${c.id}`, kind: 'cardio', date: c.date, when: dayLabel(c.date),
      title: cardioHead(c), program: null,
      sub: [c.after ? `after ${c.after}` : null, cardioSub(c)].filter(Boolean).join(' · '),
      finished: true,
      lifts: [],
      morningAfter: c.type === 'run' ? (c.next_morning_pain ?? null) : null,
    });
  }
  // A workout and the cardio after it on one day: the workout first.
  out.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : a.kind === b.kind ? 0 : a.kind === 'workout' ? -1 : 1));
  return out.slice(0, limit);
}

/**
 * Each lift, every time it was trained: the weight of its best set, oldest
 * first, and which way it is going.
 * [{ key, name, last, outings: [{ date, when, weight, reps, line }], dir, sub }]
 */
export function liftTrends(snap) {
  const names = new Map();
  const by = new Map();
  for (const s of [...(snap.sessions ?? [])].sort(byDateAsc)) {
    const rows = working(s);
    if (!rows.length) continue;
    const d = describe(snap, s);
    for (const key of new Set(rows.map((r) => r.exercise_key))) {
      const sets = asSets(rows.filter((r) => r.exercise_key === key));
      const best = bestOf(sets);
      if (!best) continue;
      names.set(key, d.slots.find((sl) => sl.key === key)?.name ?? names.get(key) ?? nameOfKey(key));
      if (!by.has(key)) by.set(key, []);
      by.get(key).push({ date: s.date, when: dayLabel(s.date), weight: best.loaded ? best.weight : null, reps: best.reps, line: historyLine(sets) });
    }
  }
  const out = [];
  for (const [key, outings] of by) {
    const first = outings[0], last = outings[outings.length - 1];
    const val = (o) => (o.weight != null ? o.weight : o.reps);
    const unit = last.weight != null ? ' lb' : ' reps';
    let dir = 'same', sub;
    if (outings.length === 1) {
      dir = 'new';
      sub = `Once so far: ${last.line}`;
    } else {
      const a = val(first), b = val(last);
      dir = b > a ? 'up' : b < a ? 'down' : 'same';
      const span = spanWords(first.date, last.date);
      sub = dir === 'same'
        ? `${fmt(b)}${unit}, the same across ${outings.length} times`
        : `${fmt(a)} → ${fmt(b)}${unit} ${span}`;
    }
    out.push({ key, name: names.get(key), last: last.date, lastWhen: last.when, outings, dir, sub });
  }
  return out.sort((a, b) => (a.last < b.last ? 1 : a.last > b.last ? -1 : a.name < b.name ? -1 : 1));
}

function spanWords(fromIso, toIso) {
  const days = Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 86400000);
  if (days < 7) return days <= 1 ? 'since last time' : `in ${days} days`;
  const weeks = Math.round(days / 7);
  return `in ${plural(weeks, 'week')}`;
}

/** Runs for the chart, and every other cardio session, newest first. */
export function cardioHistory(snap) {
  const runs = runSeries(snap);
  const others = (snap.cardio ?? []).filter((c) => c.completed !== 0 && c.type !== 'run').sort(byDateDesc)
    .map((c) => ({ id: c.id, date: c.date, when: dayLabel(c.date), head: cardioHead(c), sub: [c.after ? `after ${c.after}` : null, cardioSub(c)].filter(Boolean).join(' · ') }));
  const longest = runs.length ? Math.max(...runs.map((r) => r.minutes)) : null;
  return {
    runs, others, longest,
    total: runs.length + others.length,
    minutes: (snap.cardio ?? []).filter((c) => c.completed !== 0).reduce((a, c) => a + (minutesOf(c) ?? 0), 0),
  };
}

/** Everything the Progress tab's History, Lifts and Cardio need, in one call. */
export function progressAll(snap) {
  return { history: trainingHistory(snap), lifts: liftTrends(snap), cardio: cardioHistory(snap) };
}
