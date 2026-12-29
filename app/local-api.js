// On-device implementation of the server's JSON API.
//
// Exposes the same `api(path, body, method)` signature the UI already uses, so the
// phone app runs the identical interface with no server. Every route delegates to
// core/, which is the same code the PC server calls.

import {
  SESSIONS, WARMUP, COOLDOWN, RUN_PROGRESSION, RUN_RULES, BLOCK_PHASES,
  TESTS, TESTS_NOTE, WEEK8_GOALS, SESSION_RULES, PAIN_SCALE, ALL_EXERCISES,
  BLOCK_WEEKS, MAIN_LIFTS, weekOf,
} from './core/plan.mjs';
import { restFor } from './core/progression.mjs';
import { libraryFor } from './core/library.mjs';
import { DEFAULT_EQUIPMENT, normalizeEquipment } from './core/equipment.mjs';
import { FFE_WORKOUTS, FFE_RULES } from './core/ffe.mjs';
import { ffeDay, ffeLogSet, ffeEndWorkout, ffeSwapList, ffeSwapAction } from './core/ffe-engine.mjs';
import { isOtherProgramKey } from './core/programs.mjs';
import {
  rxDay, rxLogSet, rxEndWorkout, rxSwapList, rxSwapAction, rxPlan, rxProgress, rxWhere,
} from './core/rx-engine.mjs';
import { sevenDayReview } from './core/review.mjs';
import { progressAll } from './core/progress.mjs';
import { matchCard, checkTyped } from './core/match.mjs';
import { checkOwn, nextOwnId, useOwn } from './core/own.mjs';
import { cardioRow, cardioOn, painOwed, runNote, cardioHead, cardioSub, dayLabel, minutesOf } from './core/cardio.mjs';
import {
  weeklyReview, scoreGoals, runGate, blockReview, attendance, liftsForWeek, exerciseProgress,
} from './core/analysis.mjs';
import {
  dayPlan, logSet, endSession, fromShorthand, todayISO, sessionKeyForDate, lookupExercise, rederiveState,
  blockSwapList, assertNoSetsToday,
} from './core/engine.mjs';
import * as store from './store.js';

export const isLocal = true;

const num = (x) => (x === '' || x == null ? null : Number(x));
const int = (x) => (x === '' || x == null ? null : Math.round(Number(x)));

function fail(message, status = 400, code = null) {
  throw Object.assign(new Error(message), { status, data: { error: message, code }, code });
}

async function doc() {
  const d = await store.load();
  // Programs built in the app have to exist before anything looks one up.
  useOwn(d.settings?.ownPrograms ?? []);
  return d;
}

async function requireBlock() {
  const d = await doc();
  if (!d.block) fail('No active block. Start one first.', 409, 'no_block');
  return d;
}

/** What Today shows about cardio: what is logged for the day, and any morning-after answer owed. */
function cardioToday(snap, today) {
  const rows = snap.cardio ?? [];
  const lastRun = [...rows].reverse().find((c) => c.type === 'run' && c.completed !== 0 && c.date <= today) ?? null;
  return {
    date: today,
    today: cardioOn(snap, today).map((r) => ({
      id: r.id, head: cardioHead(r), sub: cardioSub(r), note: runNote(rows, r), free: r.free === 1,
      minutes: minutesOf(r), after: r.after ?? null,
    })),
    painOwed: painOwed(snap, today).map((r) => ({ id: r.id, date: r.date, when: dayLabel(r.date), head: cardioHead(r) })),
    lastRun: lastRun ? { when: dayLabel(lastRun.date), minutes: minutesOf(lastRun), date: lastRun.date } : null,
  };
}

// Every program keeps its logs in the one stored document, told apart by how
// a key starts (core/programs.mjs). The 8-week block owns whatever is not
// another program's.

/**
 * The 8-week block's view of the document: its own sessions and lift states
 * only. Without this, its attendance ("N of 48 sessions") counted Full, Fast,
 * Extended workouts too.
 */
// Older saved documents predate session customisation; default it rather than
// letting sessionExercises() see undefined.
const snapOf = (d) => ({
  ...d,
  custom: d.custom ?? [],
  sessions: d.sessions.filter((s) => !isOtherProgramKey(s.session_key)),
  states: d.states.filter((s) => !isOtherProgramKey(s.exercise_key)),
});

/** Full, Fast, Extended reads the whole document and filters by key itself. */
const ffeSnapOf = (d) => d;

/**
 * Daily Grind and Shortcut to Shred read the whole document too: they share
 * lifts, so a bench press logged in one is history for the other.
 */
const rxSnapOf = (d) => ({ ...d, custom: d.custom ?? [] });

/** After a finished workout's sets change: work its next-time weights out again. */
function rxRedecide(d, session) {
  const at = rxWhere(session.session_key);
  const out = rxEndWorkout(rxSnapOf(d), { ...at, date: session.date });
  for (const st of out.writes.states) putState(d, st);
}

function findOrMakeSession(d, date, week, sessionKey) {
  let s = d.sessions.find((x) => x.date === date && x.session_key === sessionKey);
  if (!s) {
    s = { id: d.seq++, date, week, session_key: sessionKey, status: 'in_progress', notes: null, sets: [] };
    d.sessions.push(s);
    d.sessions.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id));
  }
  return s;
}

function putState(d, st) {
  const existing = d.states.find((x) => x.exercise_key === st.exercise_key);
  if (!existing) {
    d.states.push({ ...st, updated_at: new Date().toISOString() });
    return;
  }
  existing.working_weight = st.working_weight;
  // Week 1 recalibrates the baseline; later weeks pass null and keep it.
  if (st.week1_weight != null) existing.week1_weight = st.week1_weight;
  if (st.last_decision != null) existing.last_decision = st.last_decision;
  if (st.last_reason != null) existing.last_reason = st.last_reason;
  if (st.swapped_to != null) existing.swapped_to = st.swapped_to;
  existing.updated_at = new Date().toISOString();
}

const routes = {
  'GET /api/plan': () => ({
    sessions: Object.values(SESSIONS).map((s) => ({
      key: s.key, name: s.name, focus: s.focus, day: s.day, minutes: s.minutes,
      rest: !!s.rest, circuit: !!s.circuit, rounds: s.rounds ?? null,
      checklist: s.checklist ?? null, circuitNote: s.circuitNote ?? null,
      cardio: s.cardio ?? null,
      exercises: s.exercises.map((e) => ({
        key: e.key, name: e.name, sets: e.sets,
        reps: e.repLow === e.repHigh ? `${e.repLow}` : `${e.repLow}–${e.repHigh}`,
        unit: e.unit, perSide: !!e.perSide, main: !!e.main, load: e.load,
        notes: e.notes ?? null, rest: restFor(e),
      })),
    })),
    warmup: WARMUP, cooldown: COOLDOWN,
    runProgression: RUN_PROGRESSION, runRules: RUN_RULES,
    phases: BLOCK_PHASES, tests: TESTS, testsNote: TESTS_NOTE,
    week8Goals: WEEK8_GOALS, sessionRules: SESSION_RULES, painScale: PAIN_SCALE,
    mainLifts: MAIN_LIFTS.map((k) => ALL_EXERCISES[k].name),
  }),

  'GET /api/block': async () => {
    const d = await doc();
    return { block: d.block ?? null, all: d.block ? [d.block] : [], today: todayISO() };
  },

  'POST /api/block': async (body) =>
    store.update((d) => {
      // The block starts itself now (no form), so starting weight and waist
      // default to the latest weigh-in on or before the start date. The cut
      // goal is scored against them.
      const prior = d.checkins.filter((c) => c.date <= body.startDate);
      const latest = (f) => [...prior].reverse().find((c) => c[f] != null)?.[f] ?? null;
      d.block = {
        id: 1,
        label: body.label || `8-week block from ${body.startDate}`,
        start_date: body.startDate,
        weeks: BLOCK_WEEKS,
        start_weight: num(body.startWeight) ?? latest('bodyweight'),
        start_waist: num(body.startWaist) ?? latest('waist'),
        active: 1,
        created_at: new Date().toISOString(),
      };
      // Starting a block clears the BLOCK's previous training log — and
      // nothing else. This line used to empty every list in the document,
      // which silently erased Full, Fast, Extended workouts, their next-time
      // weights and the whole bodyweight history the moment "Start block" was
      // tapped (or the first bodyweight was logged with no block yet).
      d.sessions = d.sessions.filter((s) => isOtherProgramKey(s.session_key));
      d.states = d.states.filter((s) => isOtherProgramKey(s.exercise_key));
      d.cardio = (d.cardio ?? []).filter((c) => c.free === 1);
      for (const c of d.cardio) c.week = weekOf(body.startDate, c.date) || 0;
      d.tests = [];
      // Today's "change exercise" changes in the other program are not the
      // block's to clear either.
      d.custom = (d.custom ?? []).filter((c) => isOtherProgramKey(c.session_key));
      // Check-ins stay: bodyweight is one history across both programs. They
      // are re-stamped against the new start date, so anything from before
      // this block is week 0, which the block's weekly maths ignores.
      for (const c of d.checkins) c.week = weekOf(body.startDate, c.date);
      return { ok: true, block: d.block };
    }),

  'GET /api/day': async (_b, params) => {
    const d = await requireBlock();
    return dayPlan(snapOf(d), params.get('date') || todayISO(), params.get('session'));
  },

  'POST /api/set': async (body) => {
    const d = await requireBlock();
    const { reply, writes } = logSet(snapOf(d), body);
    const w = writes.session;
    const session = findOrMakeSession(d, w.date, w.week, w.session_key);
    session.sets.push({ id: d.seq++, ...writes.set, created_at: new Date().toISOString() });
    putState(d, writes.state);
    // A set added to a workout that was already finished: work its next-time
    // calls out again, so "done" never means "decided on half the sets".
    if (session.status === 'done') {
      const out = endSession(snapOf(d), {
        date: session.date, sessionKey: session.session_key, status: 'done', notes: session.notes,
      });
      for (const st of out.writes.states) putState(d, st);
      reply.redecided = true;
    }
    await store.save();
    reply.sessionLogId = session.id;
    return reply;
  },

  'DELETE /api/set': async (body) =>
    store.update((d) => {
      for (const s of d.sessions) {
        const i = s.sets.findIndex((r) => r.id === int(body.id));
        if (i >= 0) {
          s.sets.splice(i, 1);
          s.sets.forEach((r, n) => { r.set_index = n + 1; });
          break;
        }
      }
      return { ok: true };
    }),

  'POST /api/shorthand': async (body) => {
    const d = await requireBlock();
    const date = body.date || todayISO();
    const { parsed, input, error } = fromShorthand(body.line, date, snapOf(d));
    if (error) return { ok: false, parsed, error };
    if (body.preview) return { ok: true, parsed };
    const res = await routes['POST /api/set'](input);
    return { ...res, parsed };
  },

  // Remove a mis-logged set. The progression rules read this log to pick your
  // next weight, so a number you did not actually lift has to be removable.
  'DELETE /api/set': async (body) => {
    const d = await requireBlock();
    const session = d.sessions.find((s) => (s.sets ?? []).some((r) => r.id === body.id));
    if (!session) fail('no such set', 404);
    const row = session.sets.find((r) => r.id === body.id);
    session.sets = session.sets.filter((r) => r.id !== body.id);
    // Re-number what is left so set 2 does not become set 3's ghost.
    session.sets
      .filter((r) => r.exercise_key === row.exercise_key)
      .forEach((r, i) => { r.set_index = i + 1; });
    await store.save();
    return { ok: true, removed: body.id };
  },

  // Fix or remove a logged set in the 8-week block — the same contract as the
  // Full, Fast, Extended route. A finished session is re-decided from the
  // corrected sets; otherwise the lift's stored weight is worked out again,
  // so a deleted typo cannot linger as next session's starting weight.
  'POST /api/set/edit': async (body) => {
    const d = await requireBlock();
    const id = int(body.id);
    const session = d.sessions.find(
      (s) => !isOtherProgramKey(s.session_key) && (s.sets ?? []).some((r) => r.id === id),
    );
    if (!session) fail('That set is not there any more.', 404);
    const row = session.sets.find((r) => r.id === id);
    if (body.remove) {
      session.sets = session.sets.filter((r) => r.id !== id);
      session.sets.filter((r) => r.exercise_key === row.exercise_key).forEach((r, i) => { r.set_index = i + 1; });
    } else {
      if (body.weight !== undefined) row.weight = num(body.weight);
      if (body.reps !== undefined) row.reps = int(body.reps);
    }
    let redecided = false, reopened = false;
    if (session.status === 'done' && !session.sets.length) {
      session.status = 'in_progress';
      reopened = true;
    }
    if (session.status === 'done') {
      const out = endSession(snapOf(d), { date: session.date, sessionKey: session.session_key, status: 'done', notes: session.notes });
      for (const st of out.writes.states) putState(d, st);
      redecided = true;
    } else {
      putState(d, rederiveState(snapOf(d), row.exercise_key));
    }
    await store.save();
    return { ok: true, removed: !!body.remove, redecided, reopened };
  },

  'GET /api/library': async (_b, params) => libraryFor(params?.get('for') ?? null),

  // One lift's line, stand-in sessions converted in so the thread is continuous.
  'GET /api/progress': async (_b, params) => {
    const d = await requireBlock();
    const keys = params.get('keys')?.split(',').filter(Boolean) ?? MAIN_LIFTS;
    return { lifts: keys.map((k) => exerciseProgress(snapOf(d), k)).filter(Boolean) };
  },

  // Change what is on today's card: swap a lift out, add one, drop one.
  'POST /api/session/exercise': async (body) => {
    const d = await requireBlock();
    const date = body.date || todayISO();
    const sessionKey = body.sessionKey || sessionKeyForDate(date);
    const { action, exerciseKey, replaces } = body;
    d.custom ||= [];

    const stamp = () => new Date().toISOString();
    const sameDay = (c) => c.date === date && c.session_key === sessionKey;

    if (action === 'undo') {
      // Sets stay with the lift they were done on: put it back only while
      // nothing is logged on the replacement.
      assertNoSetsToday(snapOf(d), { date, sessionKey, exerciseKey });
      d.custom = d.custom.filter((c) => !(c.date === date && c.exercise_key === exerciseKey && c.kind !== 'later'));
      await store.save();
      return { ok: true, undone: exerciseKey };
    }
    // "Do it later": the card moves to the end of today's list. `exerciseKey`
    // is the plan lift the card started as.
    if (action === 'later' || action === 'undo_later') {
      d.custom = d.custom.filter((c) => !(sameDay(c) && c.kind === 'later' && c.exercise_key === exerciseKey));
      if (action === 'later') {
        d.custom.push({
          id: d.seq++, session_key: sessionKey, date, kind: 'later',
          exercise_key: exerciseKey, replaces: null, created_at: stamp(),
        });
      }
      await store.save();
      return { ok: true, action, exerciseKey };
    }
    // "Something else": a name typed in, logged in the planned lift's slot.
    if (action === 'other') {
      const name = String(body.name ?? '').trim().slice(0, 80);
      if (!name) fail('Type what you are doing instead first.', 400);
      if (!replaces) fail('Which lift is this instead of?', 400);
      assertNoSetsToday(snapOf(d), { date, sessionKey, exerciseKey: replaces });
      d.custom.push({
        id: d.seq++, session_key: sessionKey, date, kind: 'other',
        exercise_key: `other_${replaces}`, replaces, name, created_at: stamp(),
      });
      await store.save();
      return { ok: true, action, exerciseKey: `other_${replaces}`, replaces, name };
    }
    if (!['add', 'swap', 'remove'].includes(action)) fail(`unknown action "${action}"`, 400);
    if (action !== 'remove' && !lookupExercise(exerciseKey)) fail(`no exercise called "${exerciseKey}"`, 400);
    if (action === 'swap' && replaces) assertNoSetsToday(snapOf(d), { date, sessionKey, exerciseKey: replaces });

    d.custom.push({
      id: d.seq++, session_key: sessionKey, date, kind: action,
      exercise_key: exerciseKey, replaces: replaces ?? null,
      created_at: new Date().toISOString(),
    });
    await store.save();
    return { ok: true, action, exerciseKey, replaces: replaces ?? null };
  },

  // The list behind "change exercise" on one card.
  'GET /api/session/swaps': async (_b, params) => {
    const d = await requireBlock();
    return blockSwapList(snapOf(d), {
      date: params.get('date') || todayISO(),
      sessionKey: params.get('session') || null,
      exerciseKey: params.get('for'),
    });
  },

  'POST /api/session/end': async (body) => {
    const d = await requireBlock();
    const { reply, writes } = endSession(snapOf(d), body);
    const session = d.sessions.find((s) => s.id === writes.sessionId);
    if (session) {
      session.status = writes.status;
      session.notes = writes.notes;
      session.ended_at = new Date().toISOString();
    }
    for (const st of writes.states) putState(d, st);
    await store.save();
    return reply;
  },

  'POST /api/session/status': async (body) => {
    const d = await requireBlock();
    const date = body.date || todayISO();
    const key = body.sessionKey || sessionKeyForDate(date);
    const s = findOrMakeSession(d, date, weekOf(d.block.start_date, date) || 1, key);
    s.status = body.status;
    s.notes = body.notes || null;
    await store.save();
    return { ok: true };
  },

  'POST /api/cardio': async (body) => {
    const d = await requireBlock();
    const date = body.date || todayISO();
    const week = weekOf(d.block.start_date, date) || 1;
    d.cardio.push({
      id: d.seq++, date, week,
      type: body.type, detail: body.detail || null,
      distance_m: num(body.distanceM), duration_sec: int(body.durationSec),
      avg_hr: int(body.avgHr), next_morning_pain: int(body.nextMorningPain),
      completed: body.completed === false ? 0 : 1, notes: body.notes || null,
      created_at: new Date().toISOString(),
    });
    d.cardio.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id));
    await store.save();
    return { ok: true, gate: runGate(snapOf(d), week + 1) };
  },

  // The morning after a run. Asked in every program now, so no block needed.
  'POST /api/cardio/pain': async (body) => {
    const d = await doc();
    const row = (d.cardio ?? []).find((c) => c.id === int(body.id));
    if (row) row.next_morning_pain = int(body.nextMorningPain);
    await store.save();
    return { ok: true, gate: d.block ? runGate(snapOf(d), weekOf(d.block.start_date, todayISO()) || 1) : null };
  },

  // ---- cardio on any day, in any program (core/cardio.mjs)
  'GET /api/cardio/today': async (_b, params) => {
    const d = await doc();
    const today = params?.get('date') || todayISO();
    return cardioToday({ cardio: d.cardio ?? [] }, today);
  },

  'POST /api/cardio/free': async (body) => {
    const d = await doc();
    let made;
    try { made = cardioRow(body, todayISO()); } catch (e) { fail(e.message); }
    d.cardio = d.cardio ?? [];
    const row = { id: d.seq++, week: d.block ? (weekOf(d.block.start_date, made.date) || 0) : 0, ...made, created_at: new Date().toISOString() };
    d.cardio.push(row);
    d.cardio.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id));
    await store.save();
    return { ok: true, id: row.id, head: cardioHead(row), note: runNote(d.cardio, row) };
  },

  // Fix the minutes, or take a mistaken entry out. Only rows logged by hand.
  'POST /api/cardio/free/edit': async (body) => {
    const d = await doc();
    const row = (d.cardio ?? []).find((c) => c.id === int(body.id));
    if (!row) fail('That entry is not in the log any more.', 404);
    if (row.free !== 1) fail('That one is part of the 8-week block. Change it there.');
    if (body.remove) d.cardio = d.cardio.filter((c) => c !== row);
    else {
      const m = Number(body.minutes);
      if (!Number.isFinite(m) || m <= 0 || m > 600) fail('How many minutes was it?');
      row.duration_sec = Math.round(m * 60);
    }
    await store.save();
    return { ok: true };
  },

  'GET /api/cardio': async () => {
    const d = await requireBlock();
    return {
      rows: d.cardio,
      awaitingPain: d.cardio.filter((r) => r.type === 'run' && r.next_morning_pain == null),
      gate: runGate(snapOf(d), weekOf(d.block.start_date, todayISO()) || 1),
    };
  },

  // No block required: bodyweight is logged from both programs, and Full, Fast,
  // Extended has no block at all. Week 0 means "not inside a block".
  'POST /api/checkin': async (body) => {
    const d = await doc();
    const date = body.date || todayISO();
    const week = d.block ? (weekOf(d.block.start_date, date) || 1) : 0;
    const row = {
      date, week,
      bodyweight: num(body.bodyweight), waist: num(body.waist),
      sleep_hours: num(body.sleepHours), energy: int(body.energy),
      mobility_done: body.mobilityDone ? 1 : 0,
      pain_back: int(body.painBack), pain_hip: int(body.painHip), pain_shoulder: int(body.painShoulder),
      notes: body.notes || null,
    };
    const existing = d.checkins.find((c) => c.date === date);
    if (existing) Object.assign(existing, row);
    else {
      d.checkins.push({ id: d.seq++, ...row, created_at: new Date().toISOString() });
      d.checkins.sort((a, b) => (a.date < b.date ? -1 : 1));
    }
    // No starting numbers yet: the first weigh-in inside the block is them.
    if (d.block && date >= d.block.start_date) {
      if (d.block.start_weight == null && row.bodyweight != null) d.block.start_weight = row.bodyweight;
      if (d.block.start_waist == null && row.waist != null) d.block.start_waist = row.waist;
    }
    await store.save();
    return { ok: true, checkin: d.checkins.find((c) => c.date === date) };
  },

  'GET /api/checkin': async () => ({ rows: (await doc()).checkins }),

  'POST /api/test': async (body) => {
    const d = await requireBlock();
    const week = int(body.week);
    const row = { week, test_key: body.testKey, value: num(body.value), raw: body.raw || null, notes: body.notes || null };
    const existing = d.tests.find((t) => t.week === week && t.test_key === body.testKey);
    if (existing) Object.assign(existing, row);
    else d.tests.push({ id: d.seq++, ...row, created_at: new Date().toISOString() });
    await store.save();
    return { ok: true, rows: d.tests };
  },

  'GET /api/test': async () => ({ rows: (await requireBlock()).tests, tests: TESTS, note: TESTS_NOTE }),

  'GET /api/review': async (_b, params) => {
    const d = await requireBlock();
    const week = int(params.get('week')) || weekOf(d.block.start_date, todayISO()) || 1;
    return weeklyReview(snapOf(d), week);
  },

  'GET /api/goals': async () => {
    const d = await requireBlock();
    return scoreGoals(snapOf(d), { asOfWeek: weekOf(d.block.start_date, todayISO()) || 1 });
  },

  'GET /api/block-review': async () => blockReview(snapOf(await requireBlock())),

  'GET /api/dashboard': async () => {
    const d = await requireBlock();
    const week = weekOf(d.block.start_date, todayISO()) || 1;
    const gate = runGate(snapOf(d), week);
    return {
      week, weeks: BLOCK_WEEKS,
      attendance: attendance(snapOf(d)),
      goals: scoreGoals(snapOf(d), { asOfWeek: week }),
      runWeek: gate.runWeek, behindBy: gate.behindBy,
      awaitingPain: d.cardio.filter((r) => r.type === 'run' && r.next_morning_pain == null),
      lifts: liftsForWeek(snapOf(d), week),
      checkinToday: d.checkins.some((c) => c.date === todayISO()),
      // Bodyweight and waist are a monthly measurement, not a daily chore.
      lastWeighIn: d.checkins.filter((c) => c.bodyweight != null).map((c) => c.date).sort().pop() ?? null,
    };
  },

  'GET /api/export': () => store.exportDoc(),

  'POST /api/import': async (body) => ({ ok: true, summary: await store.importDoc(body.doc) }),

  'GET /api/prompt': async () => {
    const res = await fetch('coach-prompt.txt');
    if (!res.ok) fail('Coach prompt not cached yet — open the app once with a connection.', 503);
    return { text: await res.text() };
  },

  // ---- Full, Fast, Extended -------------------------------------------
  // No block required: this program has no start date, no weeks, no goals
  // grid. Open the app, get the next workout in the 1-5 cycle, lift, log.

  'GET /api/ffe/plan': () => ({ rules: FFE_RULES, workouts: FFE_WORKOUTS }),

  'GET /api/ffe/day': async (_b, params) =>
    ffeDay(ffeSnapOf(await doc()), params?.get('date') || todayISO(), params?.get('workout')),

  'POST /api/ffe/set': async (body) => {
    const d = await doc();
    const { reply, writes } = ffeLogSet(ffeSnapOf(d), body);
    const w = writes.session;
    const session = findOrMakeSession(d, w.date, w.week ?? 1, w.session_key);
    session.sets.push({ id: d.seq++, ...writes.set, created_at: new Date().toISOString() });
    if (writes.state) putState(d, writes.state);
    if (session.status === 'done') {
      const out = ffeEndWorkout(ffeSnapOf(d), { date: session.date, workout: Number(session.session_key.slice(5)) });
      for (const st of out.writes.states) putState(d, st);
      reply.redecided = true;
    }
    await store.save();
    reply.sessionLogId = session.id;
    return reply;
  },

  // "Change exercise": the other pairs for that body part, each with the weight
  // it would start at.
  'GET /api/ffe/swaps': async (_b, params) =>
    ffeSwapList(ffeSnapOf(await doc()), {
      date: params?.get('date') || todayISO(),
      workout: params?.get('workout'),
      pairKey: params?.get('pair'),
    }),

  // Change one card for today (swap, something else, do it later) or change
  // it back. The change is a row in `custom` against today's date; the
  // program itself is never rewritten.
  'POST /api/ffe/swap': async (body) => {
    const d = await doc();
    const { reply, writes } = ffeSwapAction(ffeSnapOf(d), body);
    d.custom ||= [];
    if (writes.remove.length) d.custom = d.custom.filter((c) => !writes.remove.includes(c.id));
    if (writes.add) d.custom.push({ id: d.seq++, ...writes.add, created_at: new Date().toISOString() });
    await store.save();
    return reply;
  },

  // Fix or remove a logged set. If the workout was already finished, its
  // next-time weights are worked out again from the corrected sets — a typo
  // must not decide what goes on the bar next time. Removing the last set of
  // a finished workout reopens it rather than counting a workout with nothing
  // in it.
  'POST /api/ffe/set/edit': async (body) => {
    const d = await doc();
    const id = int(body.id);
    const session = d.sessions.find(
      (s) => String(s.session_key).startsWith('ffe_w') && (s.sets ?? []).some((r) => r.id === id),
    );
    if (!session) fail('That set is not there any more.', 404);
    const row = session.sets.find((r) => r.id === id);
    const num = (x) => (x === '' || x == null ? null : Number(x));
    if (body.remove) {
      session.sets = session.sets.filter((r) => r.id !== id);
      session.sets.filter((r) => r.exercise_key === row.exercise_key).forEach((r, i) => { r.set_index = i + 1; });
    } else {
      if (body.weight !== undefined) row.weight = num(body.weight);
      if (body.aReps !== undefined) row.reps = num(body.aReps);
      if (body.bReps !== undefined) row.reps_b = num(body.bReps);
    }
    let redecided = false, reopened = false;
    if (session.status === 'done') {
      if (session.sets.length) {
        const out = ffeEndWorkout(ffeSnapOf(d), { date: session.date, workout: Number(session.session_key.slice(5)) });
        for (const st of out.writes.states) putState(d, st);
        redecided = true;
      } else {
        session.status = 'in_progress';
        reopened = true;
      }
    }
    await store.save();
    return { ok: true, removed: !!body.remove, redecided, reopened };
  },

  'POST /api/ffe/end': async (body) => {
    const d = await doc();
    const out = ffeEndWorkout(ffeSnapOf(d), body);
    const date = body.date || todayISO();
    const s = d.sessions.find((x) => x.date === date && x.session_key === `ffe_w${body.workout}`);
    if (s) s.status = out.writes.sessionStatus;
    for (const st of out.writes.states) putState(d, st);
    await store.save();
    return out.reply;
  },

  // ---- Daily Grind and Shortcut to Shred -------------------------------
  // One set of routes for both, told apart by ?program= (or body.program).
  // No block required: open the app, get the next workout in week order.

  'GET /api/rx/plan': async (_b, params) => rxPlan(rxSnapOf(await doc()), params?.get('program')),

  'GET /api/rx/day': async (_b, params) =>
    rxDay(rxSnapOf(await doc()), params?.get('program'), params?.get('date') || todayISO(),
      { week: params?.get('week'), n: params?.get('n') }),

  // The weekly review: the last seven days, every program, read by fixed
  // rules (core/review.mjs). Also what "Send to coach" is built from.
  // History, each lift over time, and cardio, for the Progress tab.
  'GET /api/progress/all': async () => progressAll(rxSnapOf(await doc())),

  'GET /api/weekly': async (_b, params) => {
    const d = await doc();
    return sevenDayReview(rxSnapOf(d), params?.get('date') || todayISO(), params?.get('program') || d.settings?.program || 'ffe');
  },

  'GET /api/rx/progress': async (_b, params) =>
    rxProgress(rxSnapOf(await doc()), params?.get('program'), params?.get('date') || todayISO()),

  'POST /api/rx/set': async (body) => {
    const d = await doc();
    const { reply, writes } = rxLogSet(rxSnapOf(d), body);
    const w = writes.session;
    const session = findOrMakeSession(d, w.date, w.week ?? 1, w.session_key);
    session.sets.push({ id: d.seq++, ...writes.set, created_at: new Date().toISOString() });
    // A set added to a workout that was already finished: decide it again.
    if (session.status === 'done') {
      rxRedecide(d, session);
      reply.redecided = true;
    }
    await store.save();
    reply.sessionLogId = session.id;
    return reply;
  },

  // "Change exercise": the lifts that can stand in, each with its starting weight.
  'GET /api/rx/swaps': async (_b, params) =>
    rxSwapList(rxSnapOf(await doc()), {
      program: params?.get('program'),
      week: params?.get('week'),
      n: params?.get('n'),
      slot: params?.get('slot'),
      date: params?.get('date') || todayISO(),
    }),

  // Change one card for today, or change it back: a row in `custom` against
  // today's date. The program itself is never rewritten.
  // "Group by equipment" for one program (core/stations.mjs): on, or back to
  // the program's own order.
  'POST /api/rx/order': async (body) => {
    const id = String(body.program ?? '').slice(0, 60);
    if (!id) throw new Error('Which program?');
    return store.update((d) => {
      d.settings = d.settings ?? {};
      const all = { ...(d.settings.gymOrder ?? {}) };
      if (body.on) all[id] = true; else delete all[id];
      d.settings.gymOrder = all;
      return { ok: true, on: !!body.on };
    });
  },

  'POST /api/rx/swap': async (body) => {
    const d = await doc();
    const { reply, writes } = rxSwapAction(rxSnapOf(d), body);
    d.custom ||= [];
    if (writes.remove.length) d.custom = d.custom.filter((c) => !writes.remove.includes(c.id));
    if (writes.add) d.custom.push({ id: d.seq++, ...writes.add, created_at: new Date().toISOString() });
    await store.save();
    return reply;
  },

  // Fix or remove a logged set: the same contract as the other programs.
  'POST /api/rx/set/edit': async (body) => {
    const d = await doc();
    const id = int(body.id);
    const session = d.sessions.find((s) => rxWhere(s.session_key) && (s.sets ?? []).some((r) => r.id === id));
    if (!session) fail('That set is not there any more.', 404);
    const row = session.sets.find((r) => r.id === id);
    if (body.remove) {
      session.sets = session.sets.filter((r) => r.id !== id);
      session.sets.filter((r) => r.exercise_key === row.exercise_key).forEach((r, i) => { r.set_index = i + 1; });
    } else {
      if (body.weight !== undefined) row.weight = num(body.weight);
      if (body.reps !== undefined) row.reps = int(body.reps);
    }
    let redecided = false, reopened = false;
    if (session.status === 'done') {
      if (session.sets.length) {
        rxRedecide(d, session);
        redecided = true;
      } else {
        session.status = 'in_progress';
        reopened = true;
      }
    }
    await store.save();
    return { ok: true, removed: !!body.remove, redecided, reopened };
  },

  'POST /api/rx/end': async (body) => {
    const d = await doc();
    const out = rxEndWorkout(rxSnapOf(d), body);
    const date = body.date || todayISO();
    const s = d.sessions.find((x) => x.date === date && x.session_key === out.reply.sessionKey);
    if (s) {
      s.status = out.writes.sessionStatus;
      s.ended_at = new Date().toISOString();
    }
    for (const st of out.writes.states) putState(d, st);
    await store.save();
    return out.reply;
  },

  // The gym profile. Stored in the block document rather than separately so it
  // travels with an export and comes back on import: re-entering the plate tree
  // after restoring a backup is exactly the chore that stops people restoring.
  'GET /api/settings': async () => {
    const d = await doc();
    return {
      equipment: normalizeEquipment(d.settings?.equipment ?? null),
      defaults: DEFAULT_EQUIPMENT,
      // Which program the app runs. Full, Fast, Extended is the one in use;
      // the 8-week block stays available behind this switch.
      program: d.settings?.program ?? 'ffe',
      // Programs taken off the Programs tab. Hidden, never deleted.
      hiddenPrograms: Array.isArray(d.settings?.hiddenPrograms) ? d.settings.hiddenPrograms : [],
      // Programs built in the app (core/own.mjs).
      ownPrograms: Array.isArray(d.settings?.ownPrograms) ? d.settings.ownPrograms : [],
    };
  },

  'POST /api/settings': async (body) =>
    store.update((d) => {
      d.settings = d.settings ?? {};
      if (body.equipment !== undefined) d.settings.equipment = normalizeEquipment(body.equipment);
      for (const [k, v] of Object.entries(body)) if (k !== 'equipment') d.settings[k] = v;
      return { ok: true, equipment: normalizeEquipment(d.settings.equipment) };
    }),

  // ---- programs built in the app (core/own.mjs)
  'POST /api/own/save': async (body) => {
    let def;
    try { def = checkOwn(body); } catch (e) { fail(e.message); }
    return store.update((d) => {
      d.settings = d.settings ?? {};
      const list = Array.isArray(d.settings.ownPrograms) ? d.settings.ownPrograms : [];
      let id = typeof body.id === 'string' && list.some((x) => x.id === body.id) ? body.id : null;
      if (!id) { id = nextOwnId(list, d.settings.ownSeq ?? 0); d.settings.ownSeq = Number(id.slice(3)); }
      const next = [...list.filter((x) => x.id !== id), { id, ...def }].sort((a, b) => Number(a.id.slice(3)) - Number(b.id.slice(3)));
      d.settings.ownPrograms = next;
      useOwn(next);
      return { ok: true, id, ownPrograms: next };
    });
  },

  // ---- machine match (core/match.mjs): a bar lift, and what that is on each machine
  'GET /api/match': async () => {
    const d = await doc();
    return matchCard(rxSnapOf(d), normalizeEquipment(d.settings?.equipment ?? null), todayISO());
  },

  // The number to work from when the log has none. No weight hands it back.
  'POST /api/match/set': async (body) => {
    const w = checkTyped(body.lift, body.weight);
    return store.update((d) => {
      d.settings = d.settings ?? {};
      const all = { ...(d.settings.matchLifts ?? {}) };
      if (w == null) delete all[body.lift]; else all[body.lift] = { weight: w, date: todayISO() };
      d.settings.matchLifts = all;
      return matchCard(rxSnapOf(d), normalizeEquipment(d.settings.equipment ?? null), todayISO());
    });
  },

  // Removes the program, not what was logged in it.
  'POST /api/own/delete': async (body) => store.update((d) => {
    d.settings = d.settings ?? {};
    const next = (d.settings.ownPrograms ?? []).filter((x) => x.id !== body.id);
    d.settings.ownPrograms = next;
    if (d.settings.program === body.id) d.settings.program = 'ffe';
    d.settings.hiddenPrograms = (d.settings.hiddenPrograms ?? []).filter((x) => x !== body.id);
    useOwn(next);
    return { ok: true, ownPrograms: next, program: d.settings.program ?? 'ffe' };
  }),

  'GET /api/storage': async () => {
    const d = await doc();
    let estimate = null;
    try {
      if (navigator.storage?.estimate) estimate = await navigator.storage.estimate();
    } catch { /* not supported */ }
    return {
      savedAt: d.savedAt,
      persistent: await navigator.storage?.persisted?.().catch(() => false) ?? false,
      warning: store.storageWarning,
      usageBytes: estimate?.usage ?? null,
      counts: {
        sessions: d.sessions.length,
        sets: d.sessions.reduce((a, s) => a + (s.sets?.length ?? 0), 0),
        cardio: d.cardio.length,
        checkins: d.checkins.length,
        tests: d.tests.length,
      },
    };
  },
};

/** Same shape as fetch-based api(): api(path, body, method). */
export async function api(path, body, method) {
  const verb = method || (body ? 'POST' : 'GET');
  const [pathname, query = ''] = path.split('?');
  const params = new URLSearchParams(query);
  const handler = routes[`${verb} ${pathname}`];
  if (!handler) fail(`no such endpoint: ${verb} ${pathname}`, 404);
  return handler(body, params);
}
