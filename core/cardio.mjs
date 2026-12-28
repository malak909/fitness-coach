// Cardio on any day, in any program.
//
// Until 1.18 only the 8-week block could log cardio, and only the session its
// plan called for. Tony went for a 32-minute run instead of the gym, his
// longest yet, and had nowhere to put it: "sometimes I would just go for a
// run, or I will work out and then after that do extra cardio."
//
// So a cardio row can now be logged from Today in every program, for today or
// an earlier day, on its own or after a workout. It is the same row the block
// has always written (type, minutes, the morning-after pain for a run), with
// three more fields:
//   free    1 = logged by hand, not the block's prescribed session. These
//           rows survive "Start over" on the block: they are his history.
//   feel    easy | steady | hard
//   after   the workout it followed (a session key), or null
// A run on its own does not use up a workout: the three Stoppani programs go
// in order, not by the calendar, so the next workout simply stays next. In
// the block a run logged here is that day's run, because it is the same list.

export const CARDIO_TYPES = [
  { id: 'run', name: 'Run', verb: 'run' },
  { id: 'walk', name: 'Walk or ruck', verb: 'walk' },
  { id: 'bike', name: 'Bike', verb: 'ride' },
  { id: 'row', name: 'Row', verb: 'row' },
  { id: 'stairs', name: 'Stairs', verb: 'climb' },
  { id: 'swim', name: 'Swim', verb: 'swim' },
  { id: 'other', name: 'Something else', verb: 'session' },
];
export const FEELS = ['easy', 'steady', 'hard'];
const TYPE = Object.fromEntries(CARDIO_TYPES.map((t) => [t.id, t]));

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const parse = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
const fmtIso = (t) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
export const addDays = (iso, n) => { const t = parse(iso); t.setDate(t.getDate() + n); return fmtIso(t); };
export const dayLabel = (iso) => { const t = parse(iso); return `${DAYS[t.getDay()]}, ${MONTHS[t.getMonth()]} ${t.getDate()}`; };

export const minutesOf = (row) => (row?.duration_sec != null ? Math.round(row.duration_sec / 60) : null);
const done = (row) => row && row.completed !== 0;

/** What a row is called: the type's name, or what was typed for "something else". */
export function cardioName(row) {
  // The block's own rows carry types this list does not have (zone 2, intervals).
  if (TYPE[row.type] && !(row.type === 'other' && row.detail)) return row.type === 'walk' ? 'Walk' : TYPE[row.type].name;
  return row.detail || 'Cardio';
}

/** "Run · 32 minutes" */
export function cardioHead(row) {
  const m = minutesOf(row);
  return m != null ? `${cardioName(row)} · ${m} minute${m === 1 ? '' : 's'}` : cardioName(row);
}

/** The small line under it: how it felt, the distance, the note. */
export function cardioSub(row) {
  const bits = [];
  if (row.feel) bits.push(row.feel);
  if (row.distance_m) bits.push(`${Math.round(row.distance_m / 160.934) / 10} miles`);
  if (row.free !== 1 && row.detail && row.detail !== cardioName(row)) bits.push(row.detail);
  if (row.notes) bits.push(row.notes);
  return bits.join(' · ');
}

/**
 * Check what the form sent and turn it into a row (without id).
 * Throws an Error with a plain sentence when something is off.
 */
export function cardioRow(body, today) {
  const type = TYPE[body.type] ? body.type : null;
  if (!type) throw new Error('Pick what kind of cardio it was.');
  const minutes = Number(body.minutes);
  if (!Number.isFinite(minutes) || minutes <= 0) throw new Error('How many minutes was it?');
  if (minutes > 600) throw new Error('That is more than ten hours. Check the minutes.');
  const date = body.date || today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('That date does not look right.');
  if (date > today) throw new Error('That date is in the future.');
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 40) : '';
  const miles = body.miles === '' || body.miles == null ? null : Number(body.miles);
  if (miles != null && (!Number.isFinite(miles) || miles < 0 || miles > 200)) throw new Error('That distance does not look right.');
  return {
    date,
    type,
    detail: type === 'other' ? (name || null) : null,
    distance_m: miles ? Math.round(miles * 1609.34) : null,
    duration_sec: Math.round(minutes * 60),
    avg_hr: null,
    next_morning_pain: null,
    completed: 1,
    notes: typeof body.notes === 'string' && body.notes.trim() ? body.notes.trim().slice(0, 200) : null,
    free: 1,
    feel: FEELS.includes(body.feel) ? body.feel : null,
    after: typeof body.after === 'string' && body.after ? body.after : null,
  };
}

/** The longest run before this one, in minutes, or null when it is the first. */
export function longestRunBefore(rows, row) {
  const earlier = (rows ?? []).filter((r) => done(r) && r.type === 'run' && r.id !== row.id
    && (r.date < row.date || (r.date === row.date && (r.id ?? 0) < (row.id ?? Infinity))));
  const best = Math.max(0, ...earlier.map((r) => minutesOf(r) ?? 0));
  return earlier.length ? best : null;
}

/** What to say about a run next to the ones before it. */
export function runNote(rows, row) {
  if (row.type !== 'run') return null;
  const m = minutesOf(row), before = longestRunBefore(rows, row);
  if (m == null) return null;
  if (before == null) return 'Your first run in the log.';
  if (m > before) return `Your longest run so far, up from ${before}.`;
  if (m === before) return `The same as your longest, ${before}.`;
  return `Your longest is ${before}.`;
}

/** Everything logged for one day, oldest first. */
export const cardioOn = (snap, date) => (snap.cardio ?? []).filter((c) => c.date === date && done(c));

/**
 * Runs whose morning-after answer is still owed: logged before today, within
 * the last few days (an answer about a run a week ago is a guess, not a
 * measurement).
 */
export function painOwed(snap, today, days = 3) {
  const from = addDays(today, -days);
  return (snap.cardio ?? []).filter((c) => done(c) && c.type === 'run' && c.next_morning_pain == null && c.date < today && c.date >= from);
}

/**
 * The last 7 days of cardio next to the 7 before, for the weekly review.
 * Returns { sessions, minutes, prevMinutes, runs: { count, minutes, longest, bestBefore }, rows }.
 */
export function cardioWeek(snap, today) {
  const all = (snap.cardio ?? []).filter(done);
  const from = addDays(today, -6), prevFrom = addDays(today, -13);
  const rows = all.filter((c) => c.date >= from && c.date <= today);
  const prev = all.filter((c) => c.date >= prevFrom && c.date < from);
  const mins = (list) => list.reduce((a, c) => a + (minutesOf(c) ?? 0), 0);
  const runs = rows.filter((c) => c.type === 'run');
  const longest = runs.length ? Math.max(...runs.map((r) => minutesOf(r) ?? 0)) : null;
  const earlierRuns = all.filter((c) => c.type === 'run' && c.date < from);
  return {
    sessions: rows.length,
    minutes: mins(rows),
    prevSessions: prev.length,
    prevMinutes: mins(prev),
    runs: {
      count: runs.length,
      minutes: mins(runs),
      longest,
      bestBefore: earlierRuns.length ? Math.max(...earlierRuns.map((r) => minutesOf(r) ?? 0)) : null,
    },
    rows: rows.map((c) => ({ date: c.date, when: dayLabel(c.date), head: cardioHead(c), sub: cardioSub(c), pain: c.next_morning_pain ?? null, after: c.after ?? null })),
  };
}

/** Every run, oldest first, for the chart: { date, when, minutes }. */
export function runSeries(snap) {
  return (snap.cardio ?? []).filter((c) => done(c) && c.type === 'run' && minutesOf(c) != null)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.id ?? 0) - (b.id ?? 0)))
    .map((c) => ({ id: c.id, date: c.date, when: dayLabel(c.date), minutes: minutesOf(c), feel: c.feel ?? null, pain: c.next_morning_pain ?? null }));
}
