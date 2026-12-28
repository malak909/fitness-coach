// Session engine for the Full, Fast, Extended program. Pure functions over the
// same snapshot the rest of core/ uses; mutations come back as plain writes for
// the caller to persist, exactly like engine.mjs does for the 8-week block.
//
// What carries over from the block, deliberately:
//   - the PAIN RAILS. 4-5 means lighten or swap, 6+ means stop that movement.
//     They were written for a back/hip/shoulder history, and this program
//     deadlifts and squats to failure five days a week — the rails matter
//     MORE here, not less.
//   - the equipment profile. Every recommended weight is one the gym can load.
//
// What does not carry over: RPE targets, rep-range double progression, the run
// gate. This program has one dial — the weight that fails exercise A at 12-15
// reps — and one rule for B: same weight, no rest, to failure.

import { FFE_WORKOUTS, FFE_RULES, FFE_WHY_NOTE, pairKey, nextAfter } from './ffe.mjs';
import { WARMUP, COOLDOWN } from './plan.mjs';
import { loadBreakdown } from './progression.mjs';
import { snapWeight, stepFor } from './equipment.mjs';
import { equipOf, todayISO } from './engine.mjs';
import { ffeResolveOption, ffeDirection, ffeSwapOptions, ffeOtherKey } from './swaps.mjs';
import { lightCheck, movedOn } from './match.mjs';
import { liftHistory } from './history.mjs';

// What the loading code needs to know about a pairing: both moves share one
// implement and one weight. `sides` marks a plate machine with a peg each
// side (the leg press), whose plates are called per side; `bar` names a bar
// that is not the straight one (the hex bar).
const exOf = (key, p) => ({ key, load: p.load, sides: p.sides ?? undefined, bar: p.bar ?? undefined });

const SESSION_PREFIX = 'ffe_w';
export const ffeSessionKey = (n) => `${SESSION_PREFIX}${n}`;

const isFfeSession = (s) => typeof s.session_key === 'string' && s.session_key.startsWith(SESSION_PREFIX);

/** Workouts finished so far, which is all the cycle position needs. */
export function ffeCompletedCount(snap) {
  return snap.sessions.filter((s) => isFfeSession(s) && s.status === 'done').length;
}

const worstPain = (s) => Math.max(s.pain_back ?? 0, s.pain_hip ?? 0, s.pain_shoulder ?? 0);

/**
 * The pairs actually being done in workout `n` on one date: the program's ten,
 * plus whatever was changed that day with "change exercise".
 *
 * A swap is "the bench was taken today", not a change to the program, so the
 * changes live in `snap.custom` against a date and tomorrow the plan is back.
 * Each slot keeps `plannedKey` — the pair the program called for — while `key`
 * is what the sets are saved under: the replacement's own key, so the planned
 * pair's numbers are never touched by work that was not done on it.
 *
 *   swap   another pair for the same body part (core/swaps.mjs)
 *   other  "something else": a name typed in, logged, nothing carried forward
 *   later  do it at the end of today's workout instead
 */
export function ffeSlots(snap, n, dateISO) {
  const workout = FFE_WORKOUTS.find((w) => w.n === n);
  if (!workout) return [];
  const mods = (snap.custom ?? [])
    .filter((c) => c.session_key === ffeSessionKey(n) && c.date === dateISO)
    .sort((a, b) => (a.id ?? 0) - (b.id ?? 0));

  const slots = workout.pairs.map((p) => {
    const plannedKey = pairKey(n, p.muscle);
    let slot = {
      key: plannedKey, plannedKey, planned: p, muscle: p.muscle,
      aName: p.a.name, bName: p.b.name, load: p.load, sides: p.sides ?? null, bar: p.bar ?? null,
      why: p.why ?? null, caution: p.caution ?? null,
      move: null, impl: null, kit: null, swap: false, other: false, later: null,
    };
    const planned = slot;
    for (const m of mods) {
      if (m.kind === 'swap' && m.replaces === plannedKey) {
        const o = ffeResolveOption(n, p, m.exercise_key, snap);
        if (o) slot = { ...planned, ...o, plannedKey, planned: p, muscle: p.muscle, swap: true, other: false };
      } else if (m.kind === 'other' && m.replaces === plannedKey) {
        slot = {
          ...planned, key: ffeOtherKey(p.muscle), load: 'plain', sides: null, bar: null,
          aName: m.name || 'Something else', bName: null, why: null, caution: null,
          swap: true, other: true,
        };
      }
    }
    const moved = mods.filter((m) => m.kind === 'later' && m.exercise_key === plannedKey).pop();
    slot.later = moved ? (moved.id ?? 1) : null;
    return slot;
  });

  // "Do it later" goes to the end of today's list, in the order it was asked.
  return [
    ...slots.filter((s) => s.later == null),
    ...slots.filter((s) => s.later != null).sort((a, b) => a.later - b.later),
  ];
}

/**
 * Today's workout. If one is already in progress today, keep serving it —
 * otherwise serve the next workout in the 1-5 cycle.
 */
export function ffeDay(snap, dateISO = todayISO(), pick = null) {
  const equipment = equipOf(snap);
  const keyN = (s) => Number(s.session_key.slice(SESSION_PREFIX.length));
  const open = snap.sessions.find(
    (s) => s.date === dateISO && isFfeSession(s) && s.status !== 'done',
  );
  const doneToday = snap.sessions.find(
    (s) => s.date === dateISO && isFfeSession(s) && s.status === 'done',
  );

  // Next in the cycle = the one after the most recently FINISHED workout, so
  // doing workout 3 out of turn moves the cycle on to 4, as it should.
  const finished = snap.sessions
    .filter((s) => isFfeSession(s) && s.status === 'done')
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id));
  const next = finished.length ? nextAfter(keyN(finished[finished.length - 1])) : 1;

  // An explicit pick from the 1-5 switcher wins; otherwise whatever is in
  // progress today; otherwise the next in the cycle.
  const picked = Number(pick);
  const n = picked >= 1 && picked <= 5 ? picked : open ? keyN(open) : next;
  const session = snap.sessions.find((s) => s.date === dateISO && s.session_key === ffeSessionKey(n));
  const sets = session?.sets ?? [];

  const pairs = ffeSlots(snap, n, dateISO).map((sl, i) => {
    const key = sl.key;
    // "Something else" is a different exercise every time, so nothing is
    // remembered for it.
    const st = sl.other ? null : snap.states.find((x) => x.exercise_key === key);
    const logged = sets
      .filter((s) => s.exercise_key === key)
      .map((s) => ({
        id: s.id,
        setIndex: s.set_index,
        weight: s.weight,
        aReps: s.reps,
        bReps: s.reps_b ?? null,
        pain: worstPain(s),
      }));
    // The weight you ended on last time is the opening offer this time. No
    // history yet means no number: the program's own instruction — pick what
    // fails at 12-15 — beats any guess of ours.
    let weight = logged.length ? logged[logged.length - 1].weight : (st?.working_weight ?? null);
    // The "Last time" box: what was logged on this pair before today.
    // "Something else" is a different exercise every time, so it has none.
    const history = sl.other ? [] : liftHistory(snap, key, dateISO);
    // The last workout with this pair was never finished, so the rules never
    // ran on it and the weight above is from before it, or missing. The weight
    // that workout ended on is the better offer, and the card says why.
    let weightNote = null;
    const lastOut = history[0];
    if (!logged.length && lastOut && !lastOut.finished) {
      const ended = [...lastOut.sets].reverse().find((x) => x.weight != null)?.weight ?? null;
      if (ended != null) {
        weight = ended;
        weightNote = `The weight you ended on ${lastOut.when}. That workout was not finished, so the app has not judged it.`;
      }
    }

    // A replacement says where its weight came from. One that has never been
    // lifted opens at the planned pair's weight carried across, where there is
    // an honest way to carry it (a bar to dumbbells, the same plates on a
    // Smith machine); a machine gets no number at all.
    let swap = null;
    if (sl.swap) {
      const d = sl.other
        ? {
            basis: 'other', weight: null,
            note: 'Logged as something else. The planned pair keeps its own numbers, and nothing carries over from this.',
          }
        : ffeDirection(snap, n, sl.planned, sl, equipment);
      if (!logged.length && weight == null && d.weight != null) weight = d.weight;
      swap = { instead: sl.planned.a.name, basis: d.basis, note: d.note, other: sl.other };
    }

    const ex = exOf(key, sl);
    // No history yet: say the program's own instruction, not the block's
    // RPE language — this program has no RPE anywhere in it.
    // "Something else" could be anything, so it is only asked what was used.
    const breakdown = weight == null && sl.load !== 'bw'
      ? {
          kind: 'unset', weight: null, total: null, bar: null, perSide: [], exact: true,
          plain: sl.other ? 'Put in the weight you used' : 'Pick a weight that fails at 12–15 reps',
          text: sl.other ? 'put in the weight you used' : 'pick a weight that fails at 12–15',
        }
      : loadBreakdown(ex, weight, { equipment });
    return {
      key,
      // The pair the program called for in this slot: what a swap, a "do it
      // later" or a "put it back" is addressed to.
      plannedKey: sl.plannedKey,
      order: i + 1,
      muscle: sl.muscle,
      aName: sl.aName,
      bName: sl.bName,
      load: sl.load,
      // With `load`, enough for the screen to redo the plate call when the
      // weight is changed on the stepper.
      sides: sl.sides ?? null,
      bar: sl.bar ?? null,
      caution: sl.caution ?? null,
      why: sl.why ?? null,
      weight,
      breakdown,
      step: stepFor(ex, equipment),
      lastDecision: st?.last_decision ?? null,
      lastReason: st?.last_reason ?? null,
      logged,
      history,
      weightNote,
      // The machine's own weight stands, but the bar lift has moved on since (core/match.mjs).
      matchNote: !sl.other && !logged.length && st?.working_weight != null && weight === st.working_weight
        ? movedOn(snap, key, weight, { reps: 13.5, prefer: 'ffe', equipment, onOrBefore: dateISO, except: session?.id ?? null })
        : null,
      setsTarget: FFE_RULES.extendedSets,
      setsRemaining: Math.max(0, FFE_RULES.extendedSets - logged.length),
      thirdOptional: FFE_RULES.optionalThird,
      swap,
      later: sl.later != null,
      // Changed or put back only while nothing is logged on the card: sets
      // stay with the pair they were done on.
      canSwap: logged.length === 0,
    };
  });

  const doneSets = pairs.reduce((a, p) => a + p.logged.length, 0);
  return {
    workout: n,
    next,
    cycle: `Workout ${n} of 5`,
    rules: FFE_RULES,
    whyNote: FFE_WHY_NOTE,
    // The program itself has no warm-up; this is the one from Tony's original
    // plan, built around his back, hip and shoulder history.
    warmup: WARMUP,
    cooldown: COOLDOWN,
    // "Done for today" only when he has not deliberately opened a workout.
    sessionDone: !(picked >= 1 && picked <= 5) && !!doneToday && !open,
    thisWorkoutDone: session?.status === 'done',
    pairs,
    progress: {
      pairsDone: pairs.filter((p) => p.setsRemaining === 0).length,
      pairsTotal: pairs.length,
      setsLogged: doneSets,
      setsTotal: pairs.length * FFE_RULES.extendedSets,
    },
  };
}

/**
 * Log one extended set: weight, reps on A, reps on B. Returns { reply, writes }
 * for the caller to persist — reply is the one line worth reading between sets.
 */
export function ffeLogSet(snap, input) {
  const date = input.date || todayISO();
  const n = Number(input.workout);
  const workout = FFE_WORKOUTS.find((w) => w.n === n);
  if (!workout) throw Object.assign(new Error(`No workout ${input.workout}.`), { status: 400 });
  // Today's cards, not the program's: a swapped-in pair logs under its own key.
  const slots = ffeSlots(snap, n, date);
  const p = slots.find((x) => x.key === input.pairKey);
  if (!p) throw Object.assign(new Error(`${input.pairKey} is not in workout ${n}.`), { status: 400 });

  const num = (x) => (x === '' || x == null ? null : Number(x));
  const weight = num(input.weight);
  const aReps = num(input.aReps);
  const bReps = num(input.bReps);
  if (aReps == null) throw Object.assign(new Error('Reps on the first exercise are required.'), { status: 400 });

  const log = snap.sessions.find((s) => s.date === date && s.session_key === ffeSessionKey(n));
  const existing = (log?.sets ?? []).filter((s) => s.exercise_key === input.pairKey);
  const equipment = equipOf(snap);

  const row = {
    exercise_key: input.pairKey,
    set_index: existing.length + 1,
    weight,
    reps: aReps,
    reps_b: bReps,
    rpe: null,
    pain_back: num(input.painBack) ?? 0,
    pain_hip: num(input.painHip) ?? 0,
    pain_shoulder: num(input.painShoulder) ?? 0,
    form_clean: 1,
    kind: 'working',
    // "Something else" has no name of its own, so the set carries what was typed.
    notes: input.notes ?? (p.other ? p.aName : null),
  };

  const pain = worstPain(row);
  const ex = exOf(input.pairKey, p);
  const setsSoFar = existing.length + 1;
  let reply;
  let stop = false;

  if (pain >= 6) {
    stop = true;
    reply = `Pain ${pain}/10 — stop ${p.muscle.toLowerCase()} for today. Sharp, radiating, numbness or tingling: get it checked.`;
  } else if (pain >= 4) {
    reply = `Pain ${pain}/10 — lighten the ${p.muscle.toLowerCase()} pair or swap the movement. Do not push a ${pain} to failure.`;
  } else if (setsSoFar >= FFE_RULES.extendedSets) {
    // The muscle is done, so "next set: X" would point at a set that does not
    // exist. A window miss on the last set becomes a next-time note instead.
    const note = p.other ? ''
      : aReps > FFE_RULES.repHigh
        ? ' That weight is light — it goes up next time.'
        : aReps < FFE_RULES.repLow
          ? ' That weight is heavy — it comes down next time.'
          : '';
    reply = `${p.muscle} done — ${setsSoFar} extended sets.${note} Third is optional; Jim stops at two. Next muscle: ${nextMuscle(slots, p)}.`;
  } else if (aReps > FFE_RULES.repHigh && weight != null) {
    const up = snapWeight(ex, weight + stepFor(ex, equipment), equipment);
    reply = `${aReps} on the first move is past the 12–15 window — too light. Next set: ${loadBreakdown(ex, up, { equipment }).plain}.`;
  } else if (aReps < FFE_RULES.repLow && weight != null) {
    const down = snapWeight(ex, Math.round((weight * 0.9) / 2.5) * 2.5, equipment);
    reply = `Failed at ${aReps} — that weight is heavy for the 12–15 window. Next set: ${loadBreakdown(ex, down, { equipment }).plain}.`;
  } else {
    reply = `Set ${setsSoFar} in: ${aReps} on the 1st move${bReps != null ? ` + ${bReps} on the 2nd` : ''}. Rest 60 seconds max, then set ${setsSoFar + 1}.`;
    // Inside the window, on a weight well under what his bar lift says (core/match.mjs).
    const light = p.other ? null : lightCheck(snap, input.pairKey, {
      weight, reps: aReps, prefer: 'ffe', equipment, onOrBefore: date, except: log?.id ?? null,
    });
    if (light) reply = `Set ${setsSoFar} in: ${aReps} on the 1st move. ${light} Rest 60 seconds max, then set ${setsSoFar + 1}.`;
  }

  return {
    reply: { ok: true, reply, stop, pain, setNumber: setsSoFar },
    writes: {
      session: { date, week: null, session_key: ffeSessionKey(n) },
      set: row,
      // No state write here, deliberately. The card prefills from today's
      // logged sets, and the next-time weight is written when the workout is
      // finished. If a set could move the stored weight, deleting a typo
      // would leave the typo behind as next session's starting weight.
      state: null,
    },
  };
}

function nextMuscle(slots, slot) {
  const i = slots.indexOf(slot);
  return slots[i + 1] ? slots[i + 1].muscle : 'none — that was the last one';
}

/**
 * End the workout: one decision per muscle for the NEXT time this workout
 * comes around in the cycle. The program's only dial: a weight that fails
 * exercise A inside 12-15 reps.
 *
 * A swapped-in pair gets its decision under its own key. The planned pair is
 * left exactly as it was: it was not trained, so it has nothing to decide.
 */
export function ffeEndWorkout(snap, { date = todayISO(), workout } = {}) {
  const n = Number(workout);
  const w = FFE_WORKOUTS.find((x) => x.n === n);
  if (!w) throw Object.assign(new Error(`No workout ${workout}.`), { status: 400 });
  const log = snap.sessions.find((s) => s.date === date && s.session_key === ffeSessionKey(n));
  if (!log || !(log.sets ?? []).length) {
    throw Object.assign(new Error('Nothing logged for this workout yet.'), { status: 404 });
  }
  const equipment = equipOf(snap);

  const decisions = [];
  const redFlags = [];
  const stateWrites = [];

  for (const p of ffeSlots(snap, n, date)) {
    const key = p.key;
    const sets = (log.sets ?? []).filter((s) => s.exercise_key === key);
    if (!sets.length) continue;
    const ex = exOf(key, p);
    const last = sets[sets.length - 1];
    const weight = last.weight;
    const maxPain = Math.max(...sets.map(worstPain));
    const aFirst = sets[0].reps ?? 0;

    let rule, reason, next = weight;
    if (maxPain >= 6) {
      rule = 'STOP';
      reason = `Pain hit ${maxPain}/10. Stop this movement and get it checked — no coaching around it.`;
      redFlags.push({ muscle: p.muscle, pain: maxPain });
    } else if (p.other) {
      // Typed in, not on any list: there is no "next time" for it to have.
      rule = 'HOLD';
      reason = `Something else today (${p.aName}). The planned pair keeps its own weight.`;
    } else if (maxPain >= 4) {
      rule = 'GO DOWN';
      next = weight != null ? snapWeight(ex, Math.round((weight * 0.9) / 2.5) * 2.5, equipment) : null;
      reason = `Pain ${maxPain}/10 — come back lighter or swap the movement.`;
    } else if (weight != null && aFirst > FFE_RULES.repHigh) {
      rule = 'GO UP';
      next = snapWeight(ex, weight + stepFor(ex, equipment), equipment);
      reason = `First set hit ${aFirst} before failing — past the 12–15 window.`;
    } else if (weight != null && aFirst < FFE_RULES.repLow) {
      rule = 'GO DOWN';
      next = snapWeight(ex, Math.round((weight * 0.9) / 2.5) * 2.5, equipment);
      reason = `First set failed at ${aFirst} — under the 12–15 window.`;
    } else {
      rule = 'HOLD';
      reason = aFirst
        ? `Failed at ${aFirst} — inside the 12–15 window. Same weight next time.`
        : 'Same weight next time.';
    }

    decisions.push({
      muscle: p.muscle,
      pairKey: key,
      rule,
      reason,
      from: weight,
      to: next,
      call: !p.other && next != null ? loadBreakdown(ex, next, { equipment }).plain : null,
      // Said on the summary, so "Chest — GO UP" is not read as the planned pair.
      swapped: p.swap ? (p.other ? p.aName : `${p.aName}, then ${p.bName}`) : null,
    });
    if (p.other) continue;
    stateWrites.push({
      exercise_key: key,
      working_weight: next ?? weight,
      week1_weight: null,
      last_decision: rule,
      last_reason: reason,
      swapped_to: null,
    });
  }

  const totalSets = (log.sets ?? []).length;
  const up = decisions.filter((d) => d.rule === 'GO UP').length;
  return {
    reply: {
      ok: true,
      workout: n,
      decisions,
      redFlags,
      summary: [
        `Workout ${n}: ${decisions.length} muscle group${decisions.length === 1 ? '' : 's'}, ${totalSets} extended set${totalSets === 1 ? '' : 's'}.`,
        redFlags.length
          ? `${redFlags.length} red flag(s) — see above.`
          : `${up} weight(s) go up next time this workout comes around.`,
      ],
    },
    writes: { sessionStatus: 'done', states: stateWrites },
  };
}

// ------------------------------------------------------------ change exercise

/** The list behind "change exercise" on one card: other pairs for that body part. */
export function ffeSwapList(snap, { date = todayISO(), workout, pairKey: plannedKey } = {}) {
  const n = Number(workout);
  const w = FFE_WORKOUTS.find((x) => x.n === n);
  const p = w?.pairs.find((x) => pairKey(n, x.muscle) === plannedKey);
  if (!p) throw Object.assign(new Error(`${plannedKey} is not in workout ${workout}.`), { status: 400 });
  return {
    date,
    muscle: p.muscle,
    planned: `${p.a.name}, then ${p.b.name}`,
    options: ffeSwapOptions(snap, n, plannedKey, equipOf(snap)),
  };
}

/**
 * Change one card for today, or change it back.
 *
 *   input: { date, workout, pairKey (the PLANNED pair), action, optionKey?, name? }
 *   action: swap | other | later | undo | undo_later
 *
 * Returns { reply, writes: { remove: [custom row ids], add: row | null } }.
 * Refused while sets are logged on the card: those sets belong to the pair
 * they were done on, and moving the card out from under them would orphan them.
 */
export function ffeSwapAction(snap, input) {
  const date = input.date || todayISO();
  const n = Number(input.workout);
  const w = FFE_WORKOUTS.find((x) => x.n === n);
  const p = w?.pairs.find((x) => pairKey(n, x.muscle) === input.pairKey);
  if (!p) throw Object.assign(new Error(`${input.pairKey} is not in workout ${input.workout}.`), { status: 400 });

  const sessionKey = ffeSessionKey(n);
  const mine = (snap.custom ?? []).filter((c) => c.session_key === sessionKey && c.date === date);
  const swapRows = mine.filter((c) => (c.kind === 'swap' || c.kind === 'other') && c.replaces === input.pairKey);
  const laterRows = mine.filter((c) => c.kind === 'later' && c.exercise_key === input.pairKey);
  const ids = (rows) => rows.map((r) => r.id).filter((id) => id != null);

  const slot = ffeSlots(snap, n, date).find((s) => s.plannedKey === input.pairKey);
  const log = snap.sessions.find((s) => s.date === date && s.session_key === sessionKey);
  const logged = (log?.sets ?? []).filter((s) => s.exercise_key === slot.key).length;
  const busy = () => Object.assign(
    new Error('Sets are already logged on this card today. Delete them first, then change it.'),
    { status: 409 },
  );
  const row = (kind, exerciseKey, replaces, name = null) => ({
    session_key: sessionKey, date, kind, exercise_key: exerciseKey, replaces, name,
  });

  switch (input.action) {
    case 'later':
      return { reply: { ok: true, action: 'later' }, writes: { remove: ids(laterRows), add: row('later', input.pairKey, null) } };
    case 'undo_later':
      return { reply: { ok: true, action: 'undo_later' }, writes: { remove: ids(laterRows), add: null } };
    case 'undo':
      if (logged) throw busy();
      return { reply: { ok: true, action: 'undo' }, writes: { remove: ids(swapRows), add: null } };
    case 'swap': {
      if (logged) throw busy();
      const o = ffeResolveOption(n, p, input.optionKey, snap);
      if (!o) throw Object.assign(new Error('That replacement is not on the list for this body part.'), { status: 400 });
      return {
        reply: { ok: true, action: 'swap', key: o.key, name: `${o.aName}, then ${o.bName}` },
        writes: { remove: ids(swapRows), add: row('swap', o.key, input.pairKey) },
      };
    }
    case 'other': {
      if (logged) throw busy();
      const name = String(input.name ?? '').trim().slice(0, 80);
      if (!name) throw Object.assign(new Error('Type what you are doing instead first.'), { status: 400 });
      return {
        reply: { ok: true, action: 'other', key: ffeOtherKey(p.muscle), name },
        writes: { remove: ids(swapRows), add: row('other', ffeOtherKey(p.muscle), input.pairKey, name) },
      };
    }
    default:
      throw Object.assign(new Error(`unknown action "${input.action}"`), { status: 400 });
  }
}
