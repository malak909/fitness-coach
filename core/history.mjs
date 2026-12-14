// "Last time" on a card: what was logged on this lift the last few times it
// was trained, so the numbers to beat are in front of you while you lift.
//
// Tony's ask (14 Dec 2026): "going back to bench press: hey, last time you did
// 185 for three sets of reps. Show exactly what you logged for the last
// session." So this is the log itself, not a judgement of it: the date, how
// long ago that was, and every working set as it was entered.
//
// One function serves every program, because a set is saved the same way in
// all of them: under the key of what was actually done. A swapped card shows
// the history of the lift it was swapped TO; the planned lift keeps its own.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const fmt = (n) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10));
const parts = (iso) => iso.split('-').map(Number);
const dayNumber = (iso) => { const [y, m, d] = parts(iso); return Math.round(Date.UTC(y, m - 1, d) / 86400000); };

/** "Mon, Dec 7" */
export function whenLine(iso) {
  const [y, m, d] = parts(iso);
  return `${DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}, ${MONTHS[m - 1]} ${d}`;
}

/** "yesterday", "3 days ago", "2 weeks ago", "3 months ago" */
export function agoLine(iso, today) {
  const n = dayNumber(today) - dayNumber(iso);
  if (n <= 0) return 'today';
  if (n === 1) return 'yesterday';
  if (n < 14) return `${n} days ago`;
  if (n < 60) return `${Math.round(n / 7)} weeks ago`;
  return `${Math.round(n / 30)} months ago`;
}

/**
 * The sets of one outing as a line.
 *
 *   185 lb × 9, 8, 7, 6            one weight, said once
 *   185 lb × 9, 8 · 175 lb × 8     the weight changed part-way
 *   12, 10, 8 reps                 bodyweight
 *   90 lb × 14 + 6, 12 + 5         a Full, Fast, Extended pair: the reps on
 *                                  the first move + the second
 */
export function historyLine(sets) {
  const done = sets.filter((s) => s.reps != null);
  if (!done.length) return '';
  const reps = (s) => (s.repsB != null ? `${fmt(s.reps)} + ${fmt(s.repsB)}` : fmt(s.reps));
  // Runs of the same weight, in the order they were done.
  const runs = [];
  for (const s of done) {
    const last = runs[runs.length - 1];
    if (last && last.weight === s.weight) last.reps.push(reps(s));
    else runs.push({ weight: s.weight, reps: [reps(s)] });
  }
  return runs
    .map((r) => (r.weight != null ? `${fmt(r.weight)} lb × ${r.reps.join(', ')}` : `${r.reps.join(', ')} reps`))
    .join(' · ');
}

/**
 * The last `limit` times `key` was trained before `today`, newest first.
 * Working sets only: warm-ups are not what you are trying to beat.
 *
 * Each: { date, when, ago, line, paired, finished, sets: [{ weight, reps, repsB }] }
 * `paired` says the reps are two numbers a set (first move + second move).
 * `finished` says that workout was ended, so its rules ran and set a weight.
 */
export function liftHistory(snap, key, today, limit = 4) {
  const hits = [];
  for (const s of snap.sessions ?? []) {
    if (!(s.date < today)) continue;
    const rows = (s.sets ?? []).filter((r) => r.exercise_key === key && (r.kind ?? 'working') !== 'warmup' && r.reps != null);
    if (rows.length) hits.push({ s, rows });
  }
  hits.sort((a, b) => (a.s.date < b.s.date ? 1 : a.s.date > b.s.date ? -1 : (b.s.id ?? 0) - (a.s.id ?? 0)));
  return hits.slice(0, limit).map(({ s, rows }) => {
    const sets = [...rows]
      .sort((a, b) => (a.set_index ?? 0) - (b.set_index ?? 0))
      .map((r) => ({ weight: r.weight ?? null, reps: r.reps, repsB: r.reps_b ?? null }));
    return {
      date: s.date,
      when: whenLine(s.date),
      ago: agoLine(s.date, today),
      line: historyLine(sets),
      paired: sets.some((x) => x.repsB != null),
      finished: s.status === 'done',
      sets,
    };
  });
}
