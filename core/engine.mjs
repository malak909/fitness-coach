// The session engine: today's prescription, the live set-by-set call, and
// "end session". Pure functions over a snapshot (see analysis.mjs for its shape).
// Mutations are returned as plain descriptions for the caller to persist, so the
// same code drives SQLite on the PC and IndexedDB on the phone.

import {
  SESSIONS, WEEK_MAP, WARMUP, COOLDOWN, ALL_EXERCISES, BLOCK_WEEKS,
  rowIntervals, weekOf, setsForWeek, targetRpeForWeek,
} from './plan.mjs';
import {
  prescribe, summarize, decide, loadingCall, loadBreakdown, restFor, increment, setPain, parseShorthand,
} from './progression.mjs';
import { runGate } from './analysis.mjs';

export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function sessionKeyForDate(dateISO) {
  return WEEK_MAP[new Date(dateISO + 'T00:00:00').getDay()];
}

const round = (w) => (w == null ? null : Math.round(w / 2.5) * 2.5);

/** Everything the Today screen needs for one date. */
export function dayPlan(snap, dateISO = todayISO()) {
  const block = snap.block;
  const week = weekOf(block.start_date, dateISO) || 1;
  const sessionKey = sessionKeyForDate(dateISO);
  const session = SESSIONS[sessionKey];
  const log = snap.sessions.find((s) => s.date === dateISO && s.session_key === sessionKey);
  const loggedSets = log?.sets ?? [];
  const gate = runGate(snap, week);

  const exercises = session.exercises.map((ex) => {
    const st = snap.states.find((s) => s.exercise_key === ex.key);
    const p = prescribe(ex, st, week);
    const done = loggedSets.filter((s) => s.exercise_key === ex.key);
    return {
      ...p,
      logged: done.map((s) => ({
        id: s.id, setIndex: s.set_index, weight: s.weight, reps: s.reps, rpe: s.rpe,
        painBack: s.pain_back, painHip: s.pain_hip, painShoulder: s.pain_shoulder,
        formClean: s.form_clean !== 0, pain: setPain(s),
      })),
      setsRemaining: Math.max(0, p.sets - done.length),
    };
  });

  let cardio = session.cardio ? { ...session.cardio } : null;
  if (cardio?.type === 'run') {
    cardio.prescription = gate.prescription[`run${cardio.runSlot}`];
    cardio.runWeek = gate.runWeek;
    cardio.behindBy = gate.behindBy;
    cardio.gateRule = gate.rule;
  } else if (cardio?.rowIntervals) {
    cardio.prescription = rowIntervals(week).label;
  } else if (cardio) {
    cardio.prescription = cardio.label;
  }

  return {
    date: dateISO,
    week,
    weekLabel: week === 1 ? 'Week 1 — test and calibrate'
      : week === BLOCK_WEEKS ? `Week ${BLOCK_WEEKS} — deload and retest`
      : `Week ${week} — build`,
    targetRpe: targetRpeForWeek(week),
    deloadWeek: week === BLOCK_WEEKS,
    session: {
      key: session.key, name: session.name, focus: session.focus, day: session.day,
      minutes: session.minutes, rest: !!session.rest, circuit: !!session.circuit,
      rounds: session.rounds ?? null, checklist: session.checklist ?? null,
      circuitNote: session.circuitNote ?? null,
    },
    exercises,
    cardio,
    cardioLogged: snap.cardio.filter((c) => c.date === dateISO),
    warmup: WARMUP,
    cooldown: COOLDOWN,
    status: log?.status ?? null,
    sessionLogId: log?.id ?? null,
    checkin: snap.checkins.find((c) => c.date === dateISO) ?? null,
    block: { id: block.id, label: block.label, startDate: block.start_date, weeks: block.weeks },
  };
}

/**
 * Validate a set and work out the coaching reply plus the writes to persist.
 * `input`: { date, exerciseKey, weight, reps, rpe, painBack, painHip, painShoulder, formClean, notes }
 * Returns { reply, writes } or throws with .status/.message.
 */
export function logSet(snap, input) {
  const date = input.date || todayISO();
  const week = weekOf(snap.block.start_date, date) || 1;
  const sessionKey = input.sessionKey || sessionKeyForDate(date);
  const session = SESSIONS[sessionKey];
  const ex = session.exercises.find((e) => e.key === input.exerciseKey);
  if (!ex) {
    throw Object.assign(new Error(`${input.exerciseKey} is not in ${session.name}`), { status: 400 });
  }

  const n = (x) => (x === '' || x == null ? null : Number(x));
  const i = (x) => (x === '' || x == null ? null : Math.round(Number(x)));

  const log = snap.sessions.find((s) => s.date === date && s.session_key === sessionKey);
  const existing = (log?.sets ?? []).filter((s) => s.exercise_key === ex.key);

  const row = {
    exercise_key: ex.key,
    set_index: existing.length + 1,
    weight: n(input.weight),
    reps: i(input.reps),
    rpe: n(input.rpe),
    pain_back: i(input.painBack) ?? 0,
    pain_hip: i(input.painHip) ?? 0,
    pain_shoulder: i(input.painShoulder) ?? 0,
    form_clean: input.formClean === false ? 0 : 1,
    notes: input.notes || null,
  };

  const all = [...existing, row];
  const target = setsForWeek(ex, week);
  const worstPain = Math.max(...all.map(setPain));
  const thisPain = setPain(row);
  const lastRpe = row.rpe;

  let call, cue = null, stop = false;
  if (worstPain >= 6) {
    stop = true;
    call = `Stop ${ex.name}. Pain ${worstPain}/10 — get it checked. No coaching around it.`;
  } else if (thisPain >= 4) {
    call = `Pain ${thisPain}/10 — drop to ${loadingCall(ex, round(row.weight * 0.9))} or cut the range.`;
    cue = ex.swapTo
      ? `If it stays 4+, swap to ${ALL_EXERCISES[ex.swapTo]?.name}.`
      : 'If it stays 4+, swap the movement.';
  } else if (all.length >= target) {
    const s = summarize(all, ex, week);
    const d = decide({ exercise: ex, current: s, prev: null, week });
    const changed = d.nextWeight != null && d.nextWeight !== s.weight;
    call = `${ex.name} done — ${all.length} sets. Next time: ${d.rule}${changed ? ` to ${loadingCall(ex, d.nextWeight)}` : ''}.`;
  } else {
    let next = row.weight;
    if (lastRpe != null && lastRpe <= 6 && row.reps >= ex.repHigh) {
      next = next + increment(ex);
      cue = 'That was easy — moving up mid-session.';
    } else if (lastRpe != null && lastRpe >= 9.5) {
      next = round(next * 0.9);
      cue = 'RPE too high for a working set — backing off.';
    }
    const reps = ex.repLow === ex.repHigh ? `${ex.repLow}` : `${ex.repLow}–${ex.repHigh}`;
    // Reps first, then the load spelled out. The old order ran the terse call
    // straight into the rep range — "135 lb -> each side: 45, 6–10" — where the
    // "45, 6–10" reads as one number you are meant to do something with.
    call = `Set ${all.length + 1} of ${target} — ${reps}${ex.perSide ? '/side' : ''} reps. `
      + `${loadBreakdown(ex, next).plain}. Rest ${restFor(ex)}.`;
  }

  const st = snap.states.find((s) => s.exercise_key === ex.key);
  return {
    reply: { ok: true, setIndex: row.set_index, setsDone: all.length, setsTarget: target, call, cue, stop, worstPain },
    writes: {
      session: { date, week, session_key: sessionKey, status: log?.status ?? 'in_progress' },
      set: row,
      // Week 1 keeps recalibrating the baseline; later weeks preserve it.
      state: {
        exercise_key: ex.key,
        working_weight: row.weight,
        week1_weight: week === 1 ? row.weight : (st?.week1_weight ?? null),
        last_decision: st?.last_decision ?? null,
        last_reason: st?.last_reason ?? null,
        swapped_to: st?.swapped_to ?? null,
      },
    },
  };
}

/** Shorthand entry: "squat 135x10 rpe 7 pain 1" -> the same shape logSet takes. */
export function fromShorthand(line, dateISO = todayISO()) {
  const sessionKey = sessionKeyForDate(dateISO);
  const candidates = SESSIONS[sessionKey].exercises.map((e) => e.key);
  const parsed = parseShorthand(line, candidates);
  if (parsed.error) return { parsed, error: parsed.error };
  return {
    parsed,
    input: {
      date: dateISO, sessionKey, exerciseKey: parsed.exerciseKey,
      weight: parsed.weight, reps: parsed.reps, rpe: parsed.rpe,
      painBack: parsed.pain, painHip: parsed.pain, painShoulder: parsed.pain,
    },
  };
}

/** "end session": apply the rules, produce tracker rows and the writes to persist. */
export function endSession(snap, { date = todayISO(), sessionKey, status, notes } = {}) {
  const key = sessionKey || sessionKeyForDate(date);
  const session = SESSIONS[key];
  const week = weekOf(snap.block.start_date, date) || 1;
  const log = snap.sessions.find((s) => s.date === date && s.session_key === key);
  if (!log) throw Object.assign(new Error('Nothing logged for that session yet.'), { status: 404 });

  const sets = log.sets ?? [];
  const dailyRows = [];
  const decisions = [];
  const redFlags = [];
  const stateWrites = [];

  for (const ex of session.exercises) {
    const mine = sets.filter((s) => s.exercise_key === ex.key);
    if (!mine.length) continue;

    const current = summarize(mine, ex, week);

    // The previous session for this exercise, for the "2 in a row" rules.
    const earlier = snap.sessions
      .filter((s) => s.date < date && (s.sets ?? []).some((r) => r.exercise_key === ex.key))
      .sort((a, b) => (a.date < b.date ? -1 : 1));
    const prevSession = earlier[earlier.length - 1];
    const prev = prevSession
      ? summarize(prevSession.sets.filter((r) => r.exercise_key === ex.key), ex, prevSession.week)
      : null;

    const d = decide({ exercise: ex, current, prev, week });

    dailyRows.push({
      date, exercise: ex.name,
      weight: current.weight,
      setsXReps: `${current.count}x${current.reps.join('/')}`,
      rpe: current.maxRpe,
      painBack: Math.max(...mine.map((s) => s.pain_back ?? 0)),
      painHip: Math.max(...mine.map((s) => s.pain_hip ?? 0)),
      painShoulder: Math.max(...mine.map((s) => s.pain_shoulder ?? 0)),
    });

    decisions.push({
      exercise: ex.name, exerciseKey: ex.key,
      rule: d.rule, reason: d.reason,
      from: current.weight, to: d.nextWeight,
      call: d.nextWeight != null ? loadingCall(ex, d.nextWeight) : null,
      swapTo: d.swapTo ? (ALL_EXERCISES[d.swapTo]?.name ?? d.swapTo) : null,
    });

    if (d.redFlag) redFlags.push(`${ex.name}: pain ${current.maxPain}/10 — stop and get it checked.`);

    const st = snap.states.find((s) => s.exercise_key === ex.key);
    stateWrites.push({
      exercise_key: ex.key,
      working_weight: d.rule === 'STOP' ? current.weight : d.nextWeight,
      week1_weight: week === 1 ? current.weight : (st?.week1_weight ?? null),
      last_decision: d.rule,
      last_reason: d.reason,
      swapped_to: d.swapTo ?? null,
    });
  }

  const finalStatus = status
    || (dailyRows.length >= Math.max(2, Math.ceil(session.exercises.length / 2)) ? 'done' : 'partial');

  const rpes = dailyRows.map((r) => r.rpe).filter((x) => x != null);
  const pains = dailyRows.flatMap((r) => [r.painBack, r.painHip, r.painShoulder]);
  const avgRpe = rpes.length ? Math.round((rpes.reduce((a, b) => a + b, 0) / rpes.length) * 10) / 10 : null;
  const worstPain = pains.length ? Math.max(...pains) : 0;

  const summary = [
    `${session.name}, week ${week}: ${dailyRows.length} exercises, ${sets.length} sets, average top-set RPE ${avgRpe ?? '—'}.`,
    worstPain >= 4
      ? `Worst pain ${worstPain}/10 — ${worstPain >= 6 ? 'stop that movement and get it checked' : 'modify next session'}.`
      : `Pain stayed at ${worstPain}/10. ${decisions.filter((d) => d.rule === 'GO UP').length} lift(s) go up next time.`,
  ];

  return {
    reply: {
      ok: true, status: finalStatus, date, week, session: session.name,
      dailyRows,
      cardioRow: snap.cardio.filter((c) => c.date === date),
      checkinRow: snap.checkins.find((c) => c.date === date) ?? null,
      decisions, redFlags, summary,
    },
    writes: { sessionId: log.id, date, sessionKey: key, status: finalStatus, notes: notes || null, states: stateWrites },
  };
}

export function trackerText(dailyRows) {
  const w = (n) => (n == null ? '—' : Number.isInteger(n) ? n : Math.round(n * 10) / 10);
  return dailyRows
    .map((r) => `${r.date} | ${r.exercise} | ${w(r.weight)} lb | ${r.setsXReps} | RPE ${r.rpe ?? '—'} | pain b${r.painBack}/h${r.painHip}/s${r.painShoulder}`)
    .join('\n');
}
