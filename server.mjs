// Zero-dependency HTTP server for the PC. All training logic lives in core/ and is
// shared with the phone app; this file is only the SQLite adapter plus routing.
// Run: node server.mjs   (or start.cmd on Windows)

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, dirname, normalize, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkInterfaces } from 'node:os';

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
import { q, openSession, setting, putSetting } from './db.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const PUBLIC = join(here, 'public');
const PORT = Number(process.env.PORT || 4178);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

const num = (x) => (x === '' || x == null ? null : Number(x));
const int = (x) => (x === '' || x == null ? null : Math.round(Number(x)));

function requireBlock() {
  const b = q.activeBlock.get();
  if (!b) throw Object.assign(new Error('No active block. Start one first.'), { status: 409, code: 'no_block' });
  return b;
}

/**
 * The 8-week block's view: its own sessions and lift states only. The other
 * programs' rows share these tables, told apart by how a key starts
 * (core/programs.mjs), and without this the block's attendance counted their
 * workouts.
 */
function snapshot() {
  const s = fullSnapshot();
  return {
    ...s,
    sessions: s.sessions.filter((x) => !isOtherProgramKey(x.session_key)),
    states: s.states.filter((x) => !isOtherProgramKey(x.exercise_key)),
  };
}

const putState = (blockId, st) => q.upsertState.run(
  blockId, st.exercise_key, st.working_weight, st.week1_weight,
  st.last_decision, st.last_reason, st.swapped_to,
);

/** After a finished Daily Grind or Shred workout's sets change: decide it again. */
function rxRedecide(blockId, sessionKey, date) {
  const out = rxEndWorkout(fullSnapshot(), { ...rxWhere(sessionKey), date });
  for (const st of out.writes.states) putState(blockId, st);
}

/** Programs built in the app (core/own.mjs), as stored. */
function storedOwn() {
  try { const v = JSON.parse(setting('ownPrograms', '[]')); return Array.isArray(v) ? v : []; } catch { return []; }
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

/** Everything in the active block, in the plain shape core/ expects. */
function fullSnapshot() {
  const block = requireBlock();
  return {
    block,
    sessions: q.sessionsInBlock.all(block.id).map((s) => ({ ...s, sets: q.setsFor.all(s.id) })),
    cardio: q.cardioInBlock.all(block.id),
    checkins: q.checkinsInBlock.all(block.id),
    tests: q.testsInBlock.all(block.id),
    states: q.statesInBlock.all(block.id),
    custom: q.customInBlock.all(block.id),
    // The gym profile. Without this the engine falls back to a generic gym and
    // the equipment settings would be write-only — stored, read back by the
    // settings screen, and ignored by every loading call.
    // And the bar-lift numbers typed on the Reference tab (core/match.mjs).
    // And which programs are grouped by equipment (core/stations.mjs).
    settings: { equipment: storedEquipment(), matchLifts: storedMatch(), gymOrder: storedOrder() },
  };
}

/** The bar-lift numbers typed on the Reference tab: { bench: { weight, date } }. */
function storedOrder() {
  try { const v = JSON.parse(setting('gymOrder', '{}')); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; }
}

function storedMatch() {
  try { const v = JSON.parse(setting('matchLifts', '{}')); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; }
}

/** The saved equipment profile, normalized. Bad JSON falls back to defaults. */
function storedEquipment() {
  return normalizeEquipment(setting('equipment', null));
}

function persistSet(blockId, writes) {
  const s = writes.session;
  const log = openSession(blockId, s.date, s.week, s.session_key);
  const r = writes.set;
  q.insertSet.run(
    log.id, r.exercise_key, r.set_index, r.weight, r.reps, r.rpe,
    r.pain_back, r.pain_hip, r.pain_shoulder, r.form_clean, r.kind, r.notes,
  );
  const st = writes.state;
  q.upsertState.run(
    blockId, st.exercise_key, st.working_weight, st.week1_weight,
    st.last_decision, st.last_reason, st.swapped_to,
  );
  return log.id;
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

  'GET /api/block': () => ({ block: q.activeBlock.get() ?? null, all: q.allBlocks.all(), today: todayISO() }),

  'POST /api/block': (body) => {
    const old = q.activeBlock.get();
    // The block starts itself now (no form), so starting weight and waist
    // default to the latest weigh-in on or before the start date. The cut
    // goal is scored against them.
    const prior = old ? q.checkinsInBlock.all(old.id).filter((c) => c.date <= body.startDate) : [];
    const latest = (f) => [...prior].reverse().find((c) => c[f] != null)?.[f] ?? null;
    q.deactivateBlocks.run();
    q.insertBlock.run(
      body.label || `8-week block from ${body.startDate}`,
      body.startDate, BLOCK_WEEKS,
      num(body.startWeight) ?? latest('bodyweight'), num(body.startWaist) ?? latest('waist'),
    );
    const b = q.activeBlock.get();
    q.upsertRunState.run(b.id, 1, 0);
    // Every table here is scoped to a block, so a new block used to hide the
    // Full, Fast, Extended log and the whole bodyweight history. They are not
    // the old block's to keep: the program's rows move onto the new block, and
    // check-ins are copied across (the old block keeps its own record),
    // stamped week 0 where they predate the new start.
    if (old) {
      q.moveOtherSessions.run(b.id, old.id);
      q.moveOtherStates.run(b.id, old.id);
      q.moveOtherCustom.run(b.id, old.id);
      for (const c of q.checkinsInBlock.all(old.id)) {
        q.copyCheckin.run(b.id, weekOf(b.start_date, c.date), c.id);
      }
    }
    return { ok: true, block: b };
  },

  'GET /api/day': (_b, url) => dayPlan(
    snapshot(), url.searchParams.get('date') || todayISO(), url.searchParams.get('session'),
  ),

  'POST /api/set': (body) => {
    const snap = snapshot();
    const { reply, writes } = logSet(snap, body);
    reply.sessionLogId = persistSet(snap.block.id, writes);
    // A set added to a workout that was already finished: work its next-time
    // calls out again, so "done" never means "decided on half the sets".
    const was = snap.sessions.find((s) => s.id === reply.sessionLogId);
    if (was?.status === 'done') {
      const out = endSession(snapshot(), { date: was.date, sessionKey: was.session_key, status: 'done', notes: was.notes });
      for (const st of out.writes.states) {
        q.upsertState.run(snap.block.id, st.exercise_key, st.working_weight, st.week1_weight,
          st.last_decision, st.last_reason, st.swapped_to);
      }
      reply.redecided = true;
    }
    return reply;
  },

  'DELETE /api/set': (body) => {
    q.deleteSet.run(int(body.id));
    return { ok: true };
  },

  'POST /api/shorthand': (body) => {
    const date = body.date || todayISO();
    const { parsed, input, error } = fromShorthand(body.line, date, snapshot());
    if (error) return { ok: false, parsed, error };
    if (body.preview) return { ok: true, parsed };
    const snap = snapshot();
    const { reply, writes } = logSet(snap, input);
    reply.sessionLogId = persistSet(snap.block.id, writes);
    return { ...reply, parsed };
  },

  // Remove a mis-logged set. The progression rules read this log to pick your
  // next weight, so a number you did not actually lift has to be removable.
  'DELETE /api/set': (body) => {
    const block = requireBlock();
    const row = q.setById.get(body.id);
    if (!row) throw Object.assign(new Error('no such set'), { status: 404 });
    q.deleteSet.run(body.id);
    // Re-number what is left so set 2 does not become set 3's ghost.
    const left = q.setsFor.all(row.session_log_id).filter((s) => s.exercise_key === row.exercise_key);
    for (const [i, s] of left.entries()) q.renumberSet.run(i + 1, s.id);
    return { ok: true, removed: body.id, block: block.id };
  },

  'GET /api/library': (_b, url) => libraryFor(url?.searchParams?.get('for') ?? null),

  // One lift's line, stand-in sessions converted in so the thread is continuous.
  'GET /api/progress': (_b, url) => {
    const snap = snapshot();
    const keys = url.searchParams.get('keys')?.split(',').filter(Boolean)
      ?? MAIN_LIFTS;
    return { lifts: keys.map((k) => exerciseProgress(snap, k)).filter(Boolean) };
  },

  // Change what is on today's card: swap a lift out, add one, drop one.
  'POST /api/session/exercise': (body) => {
    const block = requireBlock();
    const date = body.date || todayISO();
    const sessionKey = body.sessionKey || sessionKeyForDate(date);
    const { action, exerciseKey, replaces } = body;

    if (action === 'undo') {
      // Sets stay with the lift they were done on: put it back only while
      // nothing is logged on the replacement.
      assertNoSetsToday(snapshot(), { date, sessionKey, exerciseKey });
      q.dropCustomFor.run(block.id, date, exerciseKey);
      return { ok: true, undone: exerciseKey };
    }
    // "Do it later": the card moves to the end of today's list. `exerciseKey`
    // is the plan lift the card started as.
    if (action === 'later' || action === 'undo_later') {
      q.dropCustomKind.run(block.id, date, sessionKey, 'later', exerciseKey);
      if (action === 'later') q.addCustom.run(block.id, sessionKey, date, 'later', exerciseKey, null);
      return { ok: true, action, exerciseKey };
    }
    // "Something else": a name typed in, logged in the planned lift's slot.
    if (action === 'other') {
      const name = String(body.name ?? '').trim().slice(0, 80);
      if (!name) throw Object.assign(new Error('Type what you are doing instead first.'), { status: 400 });
      if (!replaces) throw Object.assign(new Error('Which lift is this instead of?'), { status: 400 });
      assertNoSetsToday(snapshot(), { date, sessionKey, exerciseKey: replaces });
      q.addCustomNamed.run(block.id, sessionKey, date, 'other', `other_${replaces}`, replaces, name);
      return { ok: true, action, exerciseKey: `other_${replaces}`, replaces, name };
    }
    if (!['add', 'swap', 'remove'].includes(action)) {
      throw Object.assign(new Error(`unknown action "${action}"`), { status: 400 });
    }
    if (action !== 'remove' && !lookupExercise(exerciseKey)) {
      throw Object.assign(new Error(`no exercise called "${exerciseKey}"`), { status: 400 });
    }
    if (action === 'swap' && replaces) assertNoSetsToday(snapshot(), { date, sessionKey, exerciseKey: replaces });
    q.addCustom.run(block.id, sessionKey, date, action, exerciseKey, replaces ?? null);
    return { ok: true, action, exerciseKey, replaces: replaces ?? null };
  },

  // The list behind "change exercise" on one card.
  'GET /api/session/swaps': (_b, url) => blockSwapList(snapshot(), {
    date: url.searchParams.get('date') || todayISO(),
    sessionKey: url.searchParams.get('session') || null,
    exerciseKey: url.searchParams.get('for'),
  }),

  'POST /api/session/end': (body) => {
    const snap = snapshot();
    const { reply, writes } = endSession(snap, body);
    q.endSession.run(writes.status, writes.notes, writes.sessionId);
    for (const st of writes.states) {
      q.upsertState.run(
        snap.block.id, st.exercise_key, st.working_weight, st.week1_weight,
        st.last_decision, st.last_reason, st.swapped_to,
      );
    }
    return reply;
  },

  'POST /api/session/status': (body) => {
    const block = requireBlock();
    const date = body.date || todayISO();
    const key = body.sessionKey || sessionKeyForDate(date);
    const log = openSession(block.id, date, weekOf(block.start_date, date) || 1, key);
    q.endSession.run(body.status, body.notes || null, log.id);
    return { ok: true };
  },

  'POST /api/cardio': (body) => {
    const block = requireBlock();
    const date = body.date || todayISO();
    const week = weekOf(block.start_date, date) || 1;
    q.insertCardio.run(
      block.id, date, week, body.type, body.detail || null,
      num(body.distanceM), int(body.durationSec), int(body.avgHr),
      int(body.nextMorningPain), body.completed === false ? 0 : 1, body.notes || null,
    );
    return { ok: true, gate: runGate(snapshot(), week + 1) };
  },

  'POST /api/cardio/pain': (body) => {
    q.setNextMorningPain.run(int(body.nextMorningPain), int(body.id));
    const snap = snapshot();
    return { ok: true, gate: runGate(snap, weekOf(snap.block.start_date, todayISO()) || 1) };
  },

  // ---- cardio on any day, in any program (core/cardio.mjs)
  'GET /api/cardio/today': (_b, url) => cardioToday(fullSnapshot(), url?.searchParams?.get('date') || todayISO()),

  'POST /api/cardio/free': (body) => {
    const block = requireBlock();
    let made;
    try { made = cardioRow(body, todayISO()); } catch (e) { throw Object.assign(e, { status: 400 }); }
    const info = q.insertFreeCardio.run(
      block.id, made.date, weekOf(block.start_date, made.date) || 0, made.type, made.detail,
      made.distance_m, made.duration_sec, made.notes, made.feel, made.after,
    );
    const snap = fullSnapshot();
    const row = snap.cardio.find((c) => c.id === Number(info.lastInsertRowid));
    return { ok: true, id: row.id, head: cardioHead(row), note: runNote(snap.cardio, row) };
  },

  'POST /api/cardio/free/edit': (body) => {
    const row = q.cardioById.get(int(body.id));
    if (!row) throw Object.assign(new Error('That entry is not in the log any more.'), { status: 404 });
    if (row.free !== 1) throw Object.assign(new Error('That one is part of the 8-week block. Change it there.'), { status: 400 });
    if (body.remove) q.deleteCardio.run(row.id);
    else {
      const m = Number(body.minutes);
      if (!Number.isFinite(m) || m <= 0 || m > 600) throw Object.assign(new Error('How many minutes was it?'), { status: 400 });
      q.updateCardioMinutes.run(Math.round(m * 60), row.id);
    }
    return { ok: true };
  },

  'GET /api/cardio': () => {
    const snap = snapshot();
    return {
      rows: snap.cardio,
      awaitingPain: snap.cardio.filter((r) => r.type === 'run' && r.next_morning_pain == null),
      gate: runGate(snap, weekOf(snap.block.start_date, todayISO()) || 1),
    };
  },

  'POST /api/checkin': (body) => {
    const block = requireBlock();
    const date = body.date || todayISO();
    q.upsertCheckin.run(
      block.id, date, weekOf(block.start_date, date) || 1,
      num(body.bodyweight), num(body.waist), num(body.sleepHours), int(body.energy),
      body.mobilityDone ? 1 : 0,
      int(body.painBack), int(body.painHip), int(body.painShoulder), body.notes || null,
    );
    // No starting numbers yet: the first weigh-in inside the block is them.
    if (date >= block.start_date) q.fillStartNumbers.run(num(body.bodyweight), num(body.waist), block.id);
    return { ok: true, checkin: q.checkinOn.get(block.id, date) };
  },

  'GET /api/checkin': () => ({ rows: q.checkinsInBlock.all(requireBlock().id) }),

  'POST /api/test': (body) => {
    const block = requireBlock();
    q.upsertTest.run(block.id, int(body.week), body.testKey, num(body.value), body.raw || null, body.notes || null);
    return { ok: true, rows: q.testsInBlock.all(block.id) };
  },

  'GET /api/test': () => ({ rows: q.testsInBlock.all(requireBlock().id), tests: TESTS, note: TESTS_NOTE }),

  'GET /api/review': (_b, url) => {
    const snap = snapshot();
    const week = int(url.searchParams.get('week')) || weekOf(snap.block.start_date, todayISO()) || 1;
    return weeklyReview(snap, week);
  },

  'GET /api/goals': () => {
    const snap = snapshot();
    return scoreGoals(snap, { asOfWeek: weekOf(snap.block.start_date, todayISO()) || 1 });
  },

  'GET /api/block-review': () => blockReview(snapshot()),

  'GET /api/dashboard': () => {
    const snap = snapshot();
    const week = weekOf(snap.block.start_date, todayISO()) || 1;
    const gate = runGate(snap, week);
    return {
      week, weeks: BLOCK_WEEKS,
      attendance: attendance(snap),
      goals: scoreGoals(snap, { asOfWeek: week }),
      runWeek: gate.runWeek, behindBy: gate.behindBy,
      awaitingPain: snap.cardio.filter((r) => r.type === 'run' && r.next_morning_pain == null),
      lifts: liftsForWeek(snap, week),
      checkinToday: snap.checkins.some((c) => c.date === todayISO()),
      // Bodyweight and waist are a monthly measurement, not a daily chore.
      lastWeighIn: snap.checkins.filter((c) => c.bodyweight != null).map((c) => c.date).sort().pop() ?? null,
    };
  },

  // Everything, both programs: this is the backup, and the Progress pages
  // read their history from it. The block-only view would silently leave the
  // Full, Fast, Extended log out of both.
  'GET /api/export': () => {
    const snap = fullSnapshot();
    return { exportedAt: new Date().toISOString(), ...snap };
  },

  // Your filled-in prompt if it's here, else the public template.
  'GET /api/prompt': async () => {
    for (const f of ['coach-prompt.txt', 'coach-prompt.template.txt']) {
      try {
        return { text: await readFile(join(here, f), 'utf8'), filled: f === 'coach-prompt.txt' };
      } catch { /* try the next one */ }
    }
    throw Object.assign(new Error('No coach prompt file found.'), { status: 404 });
  },

  // ---- Full, Fast, Extended -------------------------------------------
  // SQLite scopes everything to a block, so the PC keeps that requirement;
  // the week column is satisfied from the block's own calendar.

  'GET /api/ffe/plan': () => ({ rules: FFE_RULES, workouts: FFE_WORKOUTS }),

  'GET /api/ffe/day': (_b, url) => ffeDay(fullSnapshot(), url.searchParams.get('date') || todayISO(), url.searchParams.get('workout')),

  'POST /api/ffe/set': (body) => {
    const block = requireBlock();
    const { reply, writes } = ffeLogSet(fullSnapshot(), body);
    const w = writes.session;
    const week = weekOf(block.start_date, w.date) || 1;
    const log = openSession(block.id, w.date, week, w.session_key);
    const r = writes.set;
    q.insertSetB.run(
      log.id, r.exercise_key, r.set_index, r.weight, r.reps, r.reps_b, r.rpe,
      r.pain_back, r.pain_hip, r.pain_shoulder, r.form_clean, r.kind, r.notes,
    );
    const st = writes.state;
    if (st) {
      q.upsertState.run(
        block.id, st.exercise_key, st.working_weight, st.week1_weight,
        st.last_decision, st.last_reason, st.swapped_to,
      );
    }
    if (log.status === 'done') {
      const out = ffeEndWorkout(fullSnapshot(), { date: w.date, workout: Number(w.session_key.slice(5)) });
      for (const s2 of out.writes.states) {
        q.upsertState.run(block.id, s2.exercise_key, s2.working_weight, s2.week1_weight,
          s2.last_decision, s2.last_reason, s2.swapped_to);
      }
      reply.redecided = true;
    }
    reply.sessionLogId = log.id;
    return reply;
  },

  // "Change exercise": the other pairs for that body part, each with the weight
  // it would start at.
  'GET /api/ffe/swaps': (_b, url) => ffeSwapList(fullSnapshot(), {
    date: url.searchParams.get('date') || todayISO(),
    workout: url.searchParams.get('workout'),
    pairKey: url.searchParams.get('pair'),
  }),

  // Change one card for today (swap, something else, do it later) or change
  // it back: rows in session_custom against today's date.
  'POST /api/ffe/swap': (body) => {
    const block = requireBlock();
    const { reply, writes } = ffeSwapAction(fullSnapshot(), body);
    for (const id of writes.remove) q.dropCustom.run(block.id, id);
    const a = writes.add;
    if (a) q.addCustomNamed.run(block.id, a.session_key, a.date, a.kind, a.exercise_key, a.replaces, a.name);
    return reply;
  },

  // 8-week block: same contract as the phone's /api/set/edit.
  'POST /api/set/edit': (body) => {
    const block = requireBlock();
    const row = q.setById.get(int(body.id));
    // Never another program's sets: those have their own routes.
    if (!row || isOtherProgramKey(row.exercise_key)) {
      throw Object.assign(new Error('That set is not there any more.'), { status: 404 });
    }
    if (body.remove) {
      q.deleteSet.run(row.id);
      const left = q.setsFor.all(row.session_log_id).filter((s) => s.exercise_key === row.exercise_key);
      for (const [i, s] of left.entries()) q.renumberSet.run(i + 1, s.id);
    } else {
      q.updateSetB.run(
        body.weight !== undefined ? num(body.weight) : row.weight,
        body.reps !== undefined ? int(body.reps) : row.reps,
        row.reps_b, row.id,
      );
    }
    const put = (st) => q.upsertState.run(block.id, st.exercise_key, st.working_weight, st.week1_weight,
      st.last_decision, st.last_reason, st.swapped_to);
    let session = snapshot().sessions.find((s) => s.id === row.session_log_id);
    let redecided = false, reopened = false;
    if (session?.status === 'done' && !session.sets.length) {
      q.endSession.run('in_progress', session.notes, session.id);
      reopened = true;
      session = { ...session, status: 'in_progress' };
    }
    if (session?.status === 'done') {
      const out = endSession(snapshot(), { date: session.date, sessionKey: session.session_key, status: 'done', notes: session.notes });
      for (const st of out.writes.states) put(st);
      redecided = true;
    } else {
      put(rederiveState(snapshot(), row.exercise_key));
    }
    return { ok: true, removed: !!body.remove, redecided, reopened };
  },

  // Same contract as the phone: fix or remove, re-decide a finished workout.
  'POST /api/ffe/set/edit': (body) => {
    const block = requireBlock();
    const row = q.setById.get(int(body.id));
    if (!row || !String(row.exercise_key).startsWith('ffe_w')) {
      throw Object.assign(new Error('That set is not there any more.'), { status: 404 });
    }
    if (body.remove) {
      q.deleteSet.run(row.id);
      const left = q.setsFor.all(row.session_log_id).filter((s) => s.exercise_key === row.exercise_key);
      for (const [i, s] of left.entries()) q.renumberSet.run(i + 1, s.id);
    } else {
      q.updateSetB.run(
        body.weight !== undefined ? num(body.weight) : row.weight,
        body.aReps !== undefined ? int(body.aReps) : row.reps,
        body.bReps !== undefined ? int(body.bReps) : row.reps_b,
        row.id,
      );
    }
    const session = fullSnapshot().sessions.find((s) => s.id === row.session_log_id);
    let redecided = false, reopened = false;
    if (session?.status === 'done') {
      if (session.sets.length) {
        const out = ffeEndWorkout(fullSnapshot(), { date: session.date, workout: Number(session.session_key.slice(5)) });
        for (const st of out.writes.states) {
          q.upsertState.run(block.id, st.exercise_key, st.working_weight, st.week1_weight,
            st.last_decision, st.last_reason, st.swapped_to);
        }
        redecided = true;
      } else {
        q.endSession.run('in_progress', null, session.id);
        reopened = true;
      }
    }
    return { ok: true, removed: !!body.remove, redecided, reopened };
  },

  'POST /api/ffe/end': (body) => {
    const block = requireBlock();
    const out = ffeEndWorkout(fullSnapshot(), body);
    const date = body.date || todayISO();
    const log = q.sessionOn.get(block.id, date, `ffe_w${body.workout}`);
    if (log) q.endSession.run('done', null, log.id);
    for (const st of out.writes.states) {
      q.upsertState.run(
        block.id, st.exercise_key, st.working_weight, st.week1_weight,
        st.last_decision, st.last_reason, st.swapped_to,
      );
    }
    return out.reply;
  },

  // ---- Daily Grind and Shortcut to Shred -------------------------------
  // One set of routes for both, told apart by ?program= (or body.program).

  // The plan needs no block: it is not tied to a start date.
  'GET /api/rx/plan': (_b, url) => rxPlan({}, url.searchParams.get('program')),

  'GET /api/rx/day': (_b, url) => rxDay(
    fullSnapshot(), url.searchParams.get('program'), url.searchParams.get('date') || todayISO(),
    { week: url.searchParams.get('week'), n: url.searchParams.get('n') },
  ),

  // The weekly review: the last seven days, every program, read by fixed
  // rules (core/review.mjs). Also what "Send to coach" is built from.
  // History, each lift over time, and cardio, for the Progress tab.
  'GET /api/progress/all': () => progressAll(fullSnapshot()),

  'GET /api/weekly': (_b, url) => sevenDayReview(
    fullSnapshot(), url.searchParams.get('date') || todayISO(), url.searchParams.get('program') || 'ffe',
  ),

  'GET /api/rx/progress': (_b, url) => rxProgress(
    fullSnapshot(), url.searchParams.get('program'), url.searchParams.get('date') || todayISO(),
  ),

  'POST /api/rx/set': (body) => {
    const block = requireBlock();
    const { reply, writes } = rxLogSet(fullSnapshot(), body);
    const w = writes.session;
    const log = openSession(block.id, w.date, weekOf(block.start_date, w.date) || 1, w.session_key);
    const r = writes.set;
    q.insertSetB.run(
      log.id, r.exercise_key, r.set_index, r.weight, r.reps, r.reps_b, r.rpe,
      r.pain_back, r.pain_hip, r.pain_shoulder, r.form_clean, r.kind, r.notes,
    );
    // A set added to a workout that was already finished: decide it again.
    if (log.status === 'done') {
      rxRedecide(block.id, w.session_key, w.date);
      reply.redecided = true;
    }
    reply.sessionLogId = log.id;
    return reply;
  },

  // "Change exercise": the lifts that can stand in, each with its starting weight.
  'GET /api/rx/swaps': (_b, url) => rxSwapList(fullSnapshot(), {
    program: url.searchParams.get('program'),
    week: url.searchParams.get('week'),
    n: url.searchParams.get('n'),
    slot: url.searchParams.get('slot'),
    date: url.searchParams.get('date') || todayISO(),
  }),

  // "Group by equipment" for one program: on, or back to the program's order.
  'POST /api/rx/order': (body) => {
    const id = String(body.program ?? '').slice(0, 60);
    if (!id) throw new Error('Which program?');
    const all = storedOrder();
    if (body.on) all[id] = true; else delete all[id];
    putSetting('gymOrder', JSON.stringify(all));
    return { ok: true, on: !!body.on };
  },

  'POST /api/rx/swap': (body) => {
    const block = requireBlock();
    const { reply, writes } = rxSwapAction(fullSnapshot(), body);
    for (const id of writes.remove) q.dropCustom.run(block.id, id);
    const a = writes.add;
    if (a) q.addCustomNamed.run(block.id, a.session_key, a.date, a.kind, a.exercise_key, a.replaces, a.name);
    return reply;
  },

  // Same contract as the phone: fix or remove, re-decide a finished workout.
  'POST /api/rx/set/edit': (body) => {
    const block = requireBlock();
    const row = q.setById.get(int(body.id));
    const session = row ? fullSnapshot().sessions.find((s) => s.id === row.session_log_id) : null;
    if (!row || !session || !rxWhere(session.session_key)) {
      throw Object.assign(new Error('That set is not there any more.'), { status: 404 });
    }
    if (body.remove) {
      q.deleteSet.run(row.id);
      const left = q.setsFor.all(row.session_log_id).filter((s) => s.exercise_key === row.exercise_key);
      for (const [i, s] of left.entries()) q.renumberSet.run(i + 1, s.id);
    } else {
      q.updateSetB.run(
        body.weight !== undefined ? num(body.weight) : row.weight,
        body.reps !== undefined ? int(body.reps) : row.reps,
        row.reps_b, row.id,
      );
    }
    let redecided = false, reopened = false;
    if (session.status === 'done') {
      if (q.setsFor.all(session.id).length) {
        rxRedecide(block.id, session.session_key, session.date);
        redecided = true;
      } else {
        q.endSession.run('in_progress', null, session.id);
        reopened = true;
      }
    }
    return { ok: true, removed: !!body.remove, redecided, reopened };
  },

  'POST /api/rx/end': (body) => {
    const block = requireBlock();
    const out = rxEndWorkout(fullSnapshot(), body);
    const log = q.sessionOn.get(block.id, body.date || todayISO(), out.reply.sessionKey);
    if (log) q.endSession.run('done', null, log.id);
    for (const st of out.writes.states) putState(block.id, st);
    return out.reply;
  },

  'GET /api/settings': () => ({
    equipment: storedEquipment(),
    defaults: DEFAULT_EQUIPMENT,
    program: setting('program', 'ffe'),
    // Programs taken off the Programs tab. Hidden, never deleted.
    ownPrograms: storedOwn(),
    hiddenPrograms: (() => { try { const v = JSON.parse(setting('hiddenPrograms', '[]')); return Array.isArray(v) ? v : []; } catch { return []; } })(),
  }),

  // ---- programs built in the app (core/own.mjs)
  'POST /api/own/save': (body) => {
    let def;
    try { def = checkOwn(body); } catch (e) { throw Object.assign(e, { status: 400 }); }
    const list = storedOwn();
    let id = typeof body.id === 'string' && list.some((x) => x.id === body.id) ? body.id : null;
    if (!id) { id = nextOwnId(list, Number(setting('ownSeq', '0')) || 0); putSetting('ownSeq', String(Number(id.slice(3)))); }
    const next = [...list.filter((x) => x.id !== id), { id, ...def }].sort((a, b) => Number(a.id.slice(3)) - Number(b.id.slice(3)));
    putSetting('ownPrograms', JSON.stringify(next));
    useOwn(next);
    return { ok: true, id, ownPrograms: next };
  },

  // Removes the program, not what was logged in it.
  // ---- machine match (core/match.mjs): a bar lift, and what that is on each machine
  'GET /api/match': () => matchCard(fullSnapshot(), storedEquipment(), todayISO()),

  // The number to work from when the log has none. No weight hands it back.
  'POST /api/match/set': (body) => {
    const w = checkTyped(body.lift, body.weight);
    const all = storedMatch();
    if (w == null) delete all[body.lift]; else all[body.lift] = { weight: w, date: todayISO() };
    putSetting('matchLifts', JSON.stringify(all));
    return matchCard(fullSnapshot(), storedEquipment(), todayISO());
  },

  'POST /api/own/delete': (body) => {
    const next = storedOwn().filter((x) => x.id !== body.id);
    putSetting('ownPrograms', JSON.stringify(next));
    if (setting('program', 'ffe') === body.id) putSetting('program', 'ffe');
    useOwn(next);
    return { ok: true, ownPrograms: next, program: setting('program', 'ffe') };
  },

  'POST /api/settings': (body) => {
    // Normalize before storing, so a malformed profile is rejected here rather
    // than halfway through a session.
    if (body.equipment !== undefined) {
      putSetting('equipment', JSON.stringify(normalizeEquipment(body.equipment)));
    }
    for (const [k, v] of Object.entries(body)) {
      if (k !== 'equipment') putSetting(k, typeof v === 'string' ? v : JSON.stringify(v));
    }
    return { ok: true, equipment: storedEquipment() };
  },
};

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 1_000_000) throw Object.assign(new Error('body too large'), { status: 413 });
    chunks.push(c);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('invalid JSON body'), { status: 400 });
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const key = `${req.method} ${url.pathname}`;
  const send = (code, obj) => {
    res.writeHead(code, { 'content-type': MIME['.json'], 'cache-control': 'no-store' });
    res.end(JSON.stringify(obj));
  };

  if (routes[key]) {
    try {
      // Programs built in the app have to exist before anything looks one up.
      useOwn(storedOwn());
      send(200, await routes[key](req.method === 'GET' ? null : await readBody(req), url));
    } catch (err) {
      send(err.status || 500, { error: err.message, code: err.code ?? null });
    }
    return;
  }

  if (url.pathname.startsWith('/api/')) return send(404, { error: 'no such endpoint' });
  if (req.method !== 'GET') return send(405, { error: 'method not allowed' });

  // Static files.
  //   /        -> public/  the PC app (talks to this server)
  //   /phone/  -> dist/    the on-device app (stores in the phone's IndexedDB)
  //   /core/*  -> core/    shared modules, for the PC app's imports
  let base = PUBLIC;
  let rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  if (rel === 'phone' || rel === 'phone/') {
    res.writeHead(302, { location: '/phone/index.html' });
    return res.end();
  }
  if (rel.startsWith('phone/')) { base = join(here, 'dist'); rel = rel.slice(6); }
  else if (rel.startsWith('core/')) { base = join(here, 'core'); rel = rel.slice(5); }

  const path = join(base, normalize(rel).replace(/^(\.\.[/\\])+/, ''));
  if (!path.startsWith(base)) return send(403, { error: 'forbidden' });

  try {
    const data = await readFile(path);
    res.writeHead(200, {
      'content-type': MIME[extname(path)] || 'application/octet-stream',
      'cache-control': 'no-store',
    });
    res.end(data);
  } catch {
    res.writeHead(404, { 'content-type': MIME['.txt'] });
    res.end('not found');
  }
});

server.listen(PORT, '0.0.0.0', () => {
  const lan = Object.values(networkInterfaces()).flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254'))
    .map((i) => i.address);
  console.log('');
  console.log('  Next Set');
  console.log(`  On this PC:    http://localhost:${PORT}`);
  for (const ip of lan) console.log(`  On your phone: http://${ip}:${PORT}`);
  if (!q.activeBlock.get()) console.log('\n  No block yet — open the app and start one.');
  console.log('\n  Ctrl+C to stop.\n');
});
