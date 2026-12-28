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
import { LIBRARY } from './library.mjs';
import { equivalentTarget, toReference, fromReference, learnedRatio } from './equivalence.mjs';
import { runGate } from './analysis.mjs';
import { normalizeEquipment } from './equipment.mjs';
import { BLOCK_SWAPS, blockSwapRule, blockDirection } from './swaps.mjs';
import { liftHistory } from './history.mjs';
import { matchDirection } from './match.mjs';

/**
 * The gym profile for this block, from settings.
 *
 * Equipment lives in settings rather than on the block because it describes the
 * gym, not the program: changing gyms mid-block must not mean starting over.
 */
export const equipOf = (snap) => normalizeEquipment(snap?.settings?.equipment ?? snap?.settings ?? null);

export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function sessionKeyForDate(dateISO) {
  return WEEK_MAP[new Date(dateISO + 'T00:00:00').getDay()];
}

const round = (w) => (w == null ? null : Math.round(w / 2.5) * 2.5);

/** Everything the Today screen needs for one date. */
/** Any exercise the app knows about: the block's own, or one from the library. */
export function lookupExercise(key) {
  return ALL_EXERCISES[key] ?? LIBRARY[key] ?? null;
}

/**
 * The exercises actually being done in a session, which is the plan plus
 * whatever you changed. Swaps, additions and removals live in `snap.custom`
 * rather than being written back over the plan, so the program stays readable
 * and a change is always reversible.
 *
 * `custom` rows are applied in the order they were made, so a swap of a swap
 * does what you would expect.
 */
export function sessionExercises(snap, sessionKey, dateISO = null) {
  const base = SESSIONS[sessionKey]?.exercises ?? [];
  const mods = (snap.custom ?? [])
    // A swap is "the rack was busy today", not a change to the program, so it
    // applies to its own day only. Rows written before dates existed carry an
    // empty date and still apply to their session, which is what they meant.
    .filter((c) => c.session_key === sessionKey && (!c.date || !dateISO || c.date === dateISO))
    .sort((a, b) => (a.id ?? 0) - (b.id ?? 0));

  // `slotKey` is the plan lift a card started as: what "do it later" and "put
  // it back" are addressed to, whatever is standing in the slot by then.
  let list = base.map((e) => ({ ...e, slotKey: e.key }));
  const later = new Map();
  for (const m of mods) {
    if (m.kind === 'remove') {
      list = list.filter((e) => e.key !== m.exercise_key);
      continue;
    }
    if (m.kind === 'later') {
      later.set(m.exercise_key, m.id ?? 1);
      continue;
    }
    if (m.kind === 'other') {
      // "Something else": a name typed in. It takes the slot's sets and reps
      // so it can be logged like any other card, and carries nothing forward.
      const i = list.findIndex((e) => e.key === m.replaces);
      if (i >= 0) {
        const was = list[i];
        list[i] = {
          key: m.exercise_key, name: m.name || 'Something else',
          sets: was.sets, repLow: was.repLow, repHigh: was.repHigh,
          unit: was.unit, perSide: !!was.perSide, load: 'plain', region: was.region,
          slotKey: was.slotKey ?? was.key,
          replacedKey: m.replaces, replacedName: was.name, other: true,
        };
      }
      continue;
    }
    const def = lookupExercise(m.exercise_key);
    if (!def) continue;                       // library entry gone: leave the plan alone
    if (list.some((e) => e.key === def.key)) continue;  // already there, nothing to do
    if (m.kind === 'swap') {
      const i = list.findIndex((e) => e.key === m.replaces);
      // Keep the slot's set count and rep range: you swapped the implement, not
      // the dose. Keeping the reps is also what makes the equivalent weight
      // mean anything — "the same thing with dumbbells" is same reps, matched load.
      if (i >= 0) {
        // On the "change exercise" list (core/swaps.mjs)? Then the list says how
        // its weight is found and what it is called.
        const curated = blockSwapRule(m.replaces, def.key);
        // A hold swapped for a rep exercise (or back) keeps its own numbers:
        // "10 reps" of a side plank is not a prescription.
        const sameUnit = (def.unit ?? 'reps') === (list[i].unit ?? 'reps');
        const keepDose = !curated || sameUnit;
        list[i] = {
          ...def,
          ...(curated?.label ? { name: curated.label } : {}),
          sets: list[i].sets,
          repLow: keepDose ? list[i].repLow : def.repLow,
          repHigh: keepDose ? list[i].repHigh : def.repHigh,
          slotKey: list[i].slotKey ?? m.replaces,
          replacedKey: m.replaces, replacedName: list[i].name,
          swapRule: curated?.rule ?? null, swapFlag: curated?.flag ?? null,
        };
      } else list.push({ ...def, added: true, slotKey: def.key });
    } else if (m.kind === 'add') {
      list.push({ ...def, added: true, slotKey: def.key });
    }
  }
  // "Do it later": to the end of today's list, in the order it was asked.
  if (later.size) {
    const moved = list
      .filter((e) => later.has(e.slotKey))
      .sort((a, b) => later.get(a.slotKey) - later.get(b.slotKey));
    list = [...list.filter((e) => !later.has(e.slotKey)), ...moved.map((e) => ({ ...e, later: true }))];
  }
  return list;
}

/**
 * The last time this lift was actually trained before `before`, as working sets.
 *
 * Hevy's best single idea: your previous numbers sit beside today's, so the
 * comparison is in front of you mid-set instead of in a chart afterwards.
 */
export function previousOuting(snap, exerciseKey, before) {
  const earlier = (snap.sessions ?? [])
    .filter((s) => s.date < before && (s.sets ?? []).some((r) => r.exercise_key === exerciseKey))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  const last = earlier[earlier.length - 1];
  if (!last) return null;

  const sets = last.sets
    .filter((r) => r.exercise_key === exerciseKey && (r.kind ?? 'working') !== 'warmup')
    .map((r) => ({ weight: r.weight, reps: r.reps, rpe: r.rpe }));
  return sets.length ? { date: last.date, sets } : null;
}

export function dayPlan(snap, dateISO = todayISO(), pick = null) {
  const block = snap.block;
  const week = weekOf(block.start_date, dateISO) || 1;

  // Which workout this is. The plan pins each one to a weekday, but a missed
  // Monday must not make Lower A unreachable until next week — so, like the
  // 1-5 switcher in Full, Fast, Extended, any workout can be opened and logged
  // on any day. An explicit pick wins; otherwise a workout already under way
  // today (so a reload mid-session does not bounce back to the weekday's);
  // otherwise the weekday's own.
  const scheduledKey = sessionKeyForDate(dateISO);
  const underway = snap.sessions
    .filter((s) => s.date === dateISO && s.status === 'in_progress'
      && SESSIONS[s.session_key] && (s.sets ?? []).length)
    .sort((a, b) => a.id - b.id);
  const sessionKey = pick && SESSIONS[pick]
    ? pick
    : (underway.length ? underway[underway.length - 1].session_key : scheduledKey);
  const session = SESSIONS[sessionKey];
  const log = snap.sessions.find((s) => s.date === dateISO && s.session_key === sessionKey);
  const loggedSets = log?.sets ?? [];
  const gate = runGate(snap, week);
  const equipment = equipOf(snap);

  const exercises = sessionExercises(snap, sessionKey, dateISO).map((ex) => {
    // "Something else" is a different exercise every time: nothing is
    // remembered for it.
    const st = ex.other ? null : snap.states.find((s) => s.exercise_key === ex.key);
    const p = prescribe(ex, st, week, { bodyweight: block.start_weight, equipment });
    const done = loggedSets.filter((s) => s.exercise_key === ex.key);

    // A replacement from the "change exercise" list says where its weight came
    // from, and opens at that weight until something is logged on it: its own
    // last weight, or the planned lift's carried across where there is an
    // honest way to carry it. A machine gets no number at all. The planned
    // lift keeps its own numbers either way.
    let swap = null;
    let standsIn = null;
    if (ex.replacedKey && ex.other) {
      swap = {
        instead: ex.replacedName, basis: 'other', flag: null, other: true,
        note: 'Logged as something else. The planned lift keeps its own numbers, and nothing carries over from this.',
      };
      p.suggested = false;
      // It could be anything, so it is only asked what was used.
      if (p.weight == null) {
        p.breakdown = { ...p.breakdown, plain: 'Put in the weight you used', text: 'put in the weight you used' };
        p.call = p.breakdown.text;
      }
    } else if (ex.replacedKey && ex.swapRule) {
      const original = lookupExercise(ex.replacedKey);
      const origState = snap.states.find((s) => s.exercise_key === ex.replacedKey);
      const theirs = origState?.working_weight
        ?? (original ? prescribe(original, null, week, { bodyweight: block.start_weight, equipment }).weight : null);
      let dir = blockDirection({
        planned: original ?? { name: ex.replacedName, load: null },
        theirs, repl: ex, rule: ex.swapRule, own: st?.working_weight ?? null, equipment,
      });
      // One of the gym's machines with a bar lift behind it (core/match.mjs):
      // that lift's number beats "start light" and a generic opening offer.
      if (dir.basis === 'test' || dir.basis === 'start') {
        const m = matchDirection(snap, ex.key, {
          reps: ((ex.repLow ?? 10) + (ex.repHigh ?? 12)) / 2, prefer: 'block', equipment, onOrBefore: dateISO, except: log?.id ?? null,
        });
        if (m) dir = { basis: 'match', weight: m.weight, note: m.note };
      }
      swap = { instead: ex.replacedName, basis: dir.basis, note: dir.note, flag: ex.swapFlag ?? null, other: false };
      // `undefined` = another day's lift with nothing logged yet: its usual
      // opening offer stands.
      if (!done.length && st?.working_weight == null && dir.weight !== undefined) {
        p.weight = dir.weight;
        p.suggested = false;
        p.breakdown = loadBreakdown(ex, dir.weight, { equipment });
        if (dir.basis === 'test') {
          p.breakdown = { ...p.breakdown, plain: 'Start light and find it', text: 'start light and find it' };
        }
        p.call = p.breakdown.text;
      }
    } else if (ex.replacedKey) {
      // A swap made outside that list (the library picker): the lift takes its
      // target from the planned lift's thread, translated into this implement.
      // equivalentTarget() prefers a ratio measured from this person's own
      // logs over any published one.
      const original = lookupExercise(ex.replacedKey);
      const origState = snap.states.find((s) => s.exercise_key === ex.replacedKey);
      const origWeight = origState?.working_weight
        ?? (original ? prescribe(original, null, week, { bodyweight: block.start_weight, equipment }).weight : null);
      const eq = original ? equivalentTarget(snap, original, origWeight, ex) : null;
      if (eq) {
        standsIn = {
          key: ex.replacedKey, name: original.name,
          theirWeight: origWeight,
          theirCall: origWeight != null ? loadBreakdown(original, origWeight, { equipment }).plain : null,
          ...eq,
        };
        // Only override when nothing has been logged here today; once you have
        // lifted, what is on the bar is what you chose, not what we suggested.
        if (eq.weight != null && !done.length) {
          p.weight = eq.weight;
          p.suggested = true;
          p.breakdown = loadBreakdown(ex, eq.weight, { equipment });
          p.call = p.breakdown.text;
        }
      }
    }

    return {
      ...p,
      standsIn,
      swap,
      // The plan lift this card started as, and whether today's changes can
      // still be made to it: only while nothing is logged on the card.
      slotKey: ex.slotKey ?? ex.key,
      later: !!ex.later,
      canSwap: !done.length && !ex.added && (ex.replacedKey ? !!(ex.swapRule || ex.other) : !!BLOCK_SWAPS[ex.key]),
      logged: done.map((s) => ({
        id: s.id, setIndex: s.set_index, weight: s.weight, reps: s.reps, rpe: s.rpe,
        painBack: s.pain_back, painHip: s.pain_hip, painShoulder: s.pain_shoulder,
        formClean: s.form_clean !== 0, pain: setPain(s),
        kind: s.kind ?? 'working',
      })),
      // What you did last time on this lift, so you can see whether you are
      // beating it while you are beating it, rather than afterwards.
      previous: previousOuting(snap, ex.key, dateISO),
      // The same, as the "Last time" box on the card shows it, with the few
      // times before that (core/history.mjs).
      history: ex.other ? [] : liftHistory(snap, ex.key, dateISO),
      // Warm-ups do not count against the prescribed sets.
      setsRemaining: Math.max(0, p.sets - done.filter((s) => (s.kind ?? 'working') !== 'warmup').length),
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
    // For the workout switcher: every workout in week order, which one the
    // calendar says is today's, and which are already logged this week.
    scheduledKey,
    workouts: Object.values(SESSIONS).map((s) => ({
      key: s.key, name: s.name, day: s.day, rest: !!s.rest,
      today: s.key === scheduledKey,
      doneThisWeek: snap.sessions.some((x) => x.week === week && x.session_key === s.key
        && (x.status === 'done' || x.status === 'partial')),
    })),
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
  // The date matters: a swap belongs to its own day, so without it last
  // Monday's "the rack was taken" would still be standing in the slot today.
  const ex = sessionExercises(snap, sessionKey, date).find((e) => e.key === input.exerciseKey);
  if (!ex) {
    throw Object.assign(new Error(`${input.exerciseKey} is not in ${session.name}`), { status: 400 });
  }

  const equipment = equipOf(snap);
  const n = (x) => (x === '' || x == null ? null : Number(x));
  const i = (x) => (x === '' || x == null ? null : Math.round(Number(x)));

  const log = snap.sessions.find((s) => s.date === date && s.session_key === sessionKey);
  const existing = (log?.sets ?? []).filter((s) => s.exercise_key === ex.key);

  const row = {
    exercise_key: ex.key,
    set_index: existing.length + 1,
    kind: input.kind === 'warmup' ? 'warmup' : 'working',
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
  // Warm-ups are part of the record but not of the judgement: they are light by
  // design, so counting them would read as missed reps and cost you weight.
  // Pain is the exception — a warm-up that hurts is exactly the warning you want.
  const working = all.filter((s) => s.kind !== 'warmup');
  const target = setsForWeek(ex, week);
  const worstPain = Math.max(...all.map(setPain));
  const thisPain = setPain(row);
  const lastRpe = row.rpe;

  let call, cue = null, stop = false;
  if (worstPain >= 6) {
    stop = true;
    call = `Stop ${ex.name}. Pain ${worstPain}/10 — get it checked. No coaching around it.`;
  } else if (thisPain >= 4) {
    call = `Pain ${thisPain}/10 — drop to ${loadingCall(ex, round(row.weight * 0.9), { equipment })} or cut the range.`;
    cue = ex.swapTo
      ? `If it stays 4+, swap to ${ALL_EXERCISES[ex.swapTo]?.name}.`
      : 'If it stays 4+, swap the movement.';
  } else if (row.kind === 'warmup') {
    call = `Warm-up logged. It stays out of the maths — your working sets decide the weight.`;
  } else if (working.length >= target) {
    const s = summarize(working, ex, week);
    const d = decide({ exercise: ex, current: s, prev: null, week, equipment });
    const changed = d.nextWeight != null && d.nextWeight !== s.weight;
    // Read back the actual sets, then say what it means. "3 sets" tells you
    // nothing; "10, 10, 8" is the thing you want to see, and the sentence after
    // it is what you would get from a coach rather than a spreadsheet.
    const reps = working.map((r) => r.reps).join(', ');
    const at = row.weight != null ? ` at ${loadBreakdown(ex, row.weight, { equipment }).plain.replace(/^.*= /, '')}` : '';
    call = `${ex.name} done — ${reps}${at}. Next time: ${d.rule}`
      + `${changed ? ` to ${loadBreakdown(ex, d.nextWeight, { equipment }).plain}` : ', same weight'}.`;
    cue = d.reason;
  } else {
    let next = row.weight;
    if (lastRpe != null && lastRpe <= 6 && row.reps >= ex.repHigh) {
      next = next + increment(ex, equipment);
      cue = 'That was easy — moving up mid-session.';
    } else if (lastRpe != null && lastRpe >= 9.5) {
      next = round(next * 0.9);
      cue = 'RPE too high for a working set — backing off.';
    }
    const reps = ex.repLow === ex.repHigh ? `${ex.repLow}` : `${ex.repLow}–${ex.repHigh}`;
    // Reps first, then the load spelled out. The old order ran the terse call
    // straight into the rep range — "135 lb -> each side: 45, 6–10" — where the
    // "45, 6–10" reads as one number you are meant to do something with.
    call = `Set ${working.length + 1} of ${target} — ${reps}${ex.perSide ? '/side' : ''} reps. `
      + `${loadBreakdown(ex, next, { equipment }).plain}. Rest ${restFor(ex)}.`;
  }

  const st = snap.states.find((s) => s.exercise_key === ex.key);
  return {
    reply: {
      ok: true, setIndex: row.set_index, kind: row.kind,
      setsDone: working.length, setsTarget: target, call, cue, stop, worstPain,
    },
    writes: {
      session: { date, week, session_key: sessionKey, status: log?.status ?? 'in_progress' },
      set: row,
      // Week 1 keeps recalibrating the baseline; later weeks preserve it.
      // A warm-up never moves the working weight — it is deliberately light.
      state: {
        exercise_key: ex.key,
        working_weight: row.kind === 'warmup' ? (st?.working_weight ?? null) : row.weight,
        week1_weight: week === 1 && row.kind !== 'warmup' ? row.weight : (st?.week1_weight ?? null),
        last_decision: st?.last_decision ?? null,
        last_reason: st?.last_reason ?? null,
        swapped_to: st?.swapped_to ?? null,
      },
    },
  };
}

/** Shorthand entry: "squat 135x10 rpe 7 pain 1" -> the same shape logSet takes. */
export function fromShorthand(line, dateISO = todayISO(), snap = { custom: [] }) {
  const sessionKey = sessionKeyForDate(dateISO);
  const candidates = sessionExercises(snap, sessionKey, dateISO);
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

/**
 * Translate a stand-in's settled weight back into the lift it replaced, using
 * the same ratio that set its target so the round trip is consistent. Returns
 * null when no honest conversion exists — a machine stack is not bench pounds.
 */
function backToOriginal(snap, standIn, standInWeight, original) {
  const learned = learnedRatio(snap, original.key, standIn.key);
  if (learned) return Math.round(standInWeight * learned.ratio);
  const ref = toReference(standIn.key, standInWeight);
  return ref == null ? null : fromReference(original, ref);
}

/** "end session": apply the rules, produce tracker rows and the writes to persist. */
export function endSession(snap, { date = todayISO(), sessionKey, status, notes } = {}) {
  const key = sessionKey || sessionKeyForDate(date);
  const session = SESSIONS[key];
  const week = weekOf(snap.block.start_date, date) || 1;
  const log = snap.sessions.find((s) => s.date === date && s.session_key === key);
  if (!log) throw Object.assign(new Error('Nothing logged for that session yet.'), { status: 404 });

  const equipment = equipOf(snap);
  const sets = log.sets ?? [];
  const dailyRows = [];
  const decisions = [];
  const redFlags = [];
  const stateWrites = [];
  const substitutions = [];

  // `key`, not `sessionKey`: the argument is optional and is resolved above.
  const effective = sessionExercises(snap, key, date);
  for (const ex of effective) {
    // Decisions are made on working sets only; warm-ups stay in the record.
    const mine = sets.filter((s) => s.exercise_key === ex.key && (s.kind ?? 'working') !== 'warmup');
    if (!mine.length) continue;

    const current = summarize(mine, ex, week);

    // The previous session for this exercise, for the "2 in a row" rules.
    const earlier = snap.sessions
      .filter((s) => s.date < date && (s.sets ?? []).some((r) => r.exercise_key === ex.key))
      .sort((a, b) => (a.date < b.date ? -1 : 1));
    const prevSession = earlier[earlier.length - 1];
    const prev = prevSession
      ? summarize(prevSession.sets.filter((r) => r.exercise_key === ex.key && (r.kind ?? 'working') !== 'warmup'), ex, prevSession.week)
      : null;

    const d = decide({ exercise: ex, current, prev, week, equipment });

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
      call: d.nextWeight != null ? loadingCall(ex, d.nextWeight, { equipment }) : null,
      swapTo: d.swapTo ? (ALL_EXERCISES[d.swapTo]?.name ?? d.swapTo) : null,
    });

    if (d.redFlag) redFlags.push(`${ex.name}: pain ${current.maxPain}/10 — stop and get it checked.`);

    const st = snap.states.find((s) => s.exercise_key === ex.key);
    const settled = d.rule === 'STOP' ? current.weight : d.nextWeight;
    // "Something else" was typed in for one day: it has no next time to set.
    if (!ex.other) {
      stateWrites.push({
        exercise_key: ex.key,
        working_weight: settled,
        week1_weight: week === 1 ? current.weight : (st?.week1_weight ?? null),
        last_decision: d.rule,
        last_reason: d.reason,
        swapped_to: d.swapTo ?? null,
      });
    }

    // A replacement from the "change exercise" list leaves the planned lift
    // alone: its sets were saved under what was actually done, and the planned
    // lift keeps its own numbers.
    //
    // A swap made outside that list keeps the older rule — one thread per
    // movement. A lift done as a stand-in still advances the lift it replaced,
    // translated back through the same ratio that set its target.
    if (ex.replacedKey && settled != null && !ex.swapRule && !ex.other) {
      const original = lookupExercise(ex.replacedKey);
      const origState = snap.states.find((s) => s.exercise_key === ex.replacedKey);
      const back = original ? backToOriginal(snap, ex, settled, original) : null;
      if (back != null) {
        stateWrites.push({
          exercise_key: ex.replacedKey,
          working_weight: back,
          week1_weight: week === 1 ? back : (origState?.week1_weight ?? null),
          last_decision: d.rule,
          last_reason: `From ${ex.name} standing in for it: ${d.reason}`,
          swapped_to: null,
        });
        substitutions.push({
          did: ex.name, instead_of: original.name,
          lifted: current.weight, counts_as: back, rule: d.rule,
        });
      } else {
        // No honest conversion. Say so rather than guessing a bench number.
        substitutions.push({
          did: ex.name, instead_of: original?.name ?? ex.replacedKey,
          lifted: current.weight, counts_as: null, rule: d.rule,
        });
      }
    }
  }

  const finalStatus = status
    || (dailyRows.length >= Math.max(2, Math.ceil(effective.length / 2)) ? 'done' : 'partial');

  const rpes = dailyRows.map((r) => r.rpe).filter((x) => x != null);
  const pains = dailyRows.flatMap((r) => [r.painBack, r.painHip, r.painShoulder]);
  const avgRpe = rpes.length ? Math.round((rpes.reduce((a, b) => a + b, 0) / rpes.length) * 10) / 10 : null;
  const worstPain = pains.length ? Math.max(...pains) : 0;

  // Plain sentences. RPE is only mentioned when it was actually logged — the
  // one-tap layout does not ask for it, and "average RPE —" says nothing.
  const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const ups = decisions.filter((d) => d.rule === 'GO UP').length;
  const summary = [
    `${session.name}, week ${week}: ${count(dailyRows.length, 'exercise')}, ${count(sets.length, 'set')}`
      + `${avgRpe != null ? `, average top-set RPE ${avgRpe}` : ''}.`,
    worstPain >= 4
      ? `Worst pain ${worstPain}/10 — ${worstPain >= 6 ? 'stop that movement and get it checked' : 'modify next session'}.`
      : `${worstPain === 0 ? 'No pain reported.' : `Pain stayed at ${worstPain}/10.`} `
        + `${ups === 0 ? 'No lifts go' : ups === 1 ? '1 lift goes' : `${ups} lifts go`} up next time.`,
  ];

  return {
    reply: {
      ok: true, status: finalStatus, date, week, session: session.name,
      dailyRows,
      cardioRow: snap.cardio.filter((c) => c.date === date),
      checkinRow: snap.checkins.find((c) => c.date === date) ?? null,
      decisions, redFlags, summary, substitutions,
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

/**
 * Work an exercise's stored state out again from the logs, after a logged set
 * was fixed or deleted.
 *
 * logSet() writes the working weight the moment a set is logged, so a typo
 * (500 for 50) would otherwise survive its own deletion as next session's
 * starting weight. This takes the most recent session that still holds a
 * working set of the exercise: finished, its end-of-session decision stands;
 * in progress, its last working set is the weight, exactly what logSet would
 * have written. Nothing left anywhere means no stored weight, and the
 * starting-weight suggestion takes over again.
 */
export function rederiveState(snap, exerciseKey) {
  const st = snap.states.find((s) => s.exercise_key === exerciseKey);
  const isWorking = (r) => r.exercise_key === exerciseKey && (r.kind ?? 'working') !== 'warmup';
  const sessions = snap.sessions
    .filter((s) => (s.sets ?? []).some(isWorking))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id));
  const last = sessions[sessions.length - 1];
  const keep = { swapped_to: st?.swapped_to ?? null };
  if (!last) {
    return { exercise_key: exerciseKey, working_weight: null, week1_weight: null,
      last_decision: null, last_reason: null, ...keep };
  }
  if (last.status === 'done') {
    const out = endSession(snap, { date: last.date, sessionKey: last.session_key, status: 'done', notes: last.notes });
    const decided = out.writes.states.find((s) => s.exercise_key === exerciseKey);
    if (decided) return decided;
  }
  const working = last.sets.filter(isWorking);
  const weight = working[working.length - 1].weight;
  return {
    exercise_key: exerciseKey,
    working_weight: weight,
    week1_weight: last.week === 1 ? weight : (st?.week1_weight ?? null),
    last_decision: st?.last_decision ?? null,
    last_reason: st?.last_reason ?? null,
    ...keep,
  };
}

// ------------------------------------------------------------ change exercise

/**
 * The list behind "change exercise" on one card: the replacements chosen for
 * that lift (core/swaps.mjs), each with the weight it would open at today.
 * `exerciseKey` is the plan lift on the card.
 */
export function blockSwapList(snap, { date = todayISO(), sessionKey, exerciseKey } = {}) {
  const key = sessionKey || sessionKeyForDate(date);
  const week = weekOf(snap.block.start_date, date) || 1;
  const equipment = equipOf(snap);
  const opts = { bodyweight: snap.block.start_weight, equipment };
  const today = sessionExercises(snap, key, date);
  const planned = today.find((e) => e.key === exerciseKey);
  if (!planned) {
    throw Object.assign(new Error(`${exerciseKey} is not on today's ${SESSIONS[key]?.name ?? 'workout'}.`), { status: 400 });
  }
  const theirs = snap.states.find((s) => s.exercise_key === exerciseKey)?.working_weight
    ?? prescribe(planned, null, week, opts).weight;

  const options = (BLOCK_SWAPS[exerciseKey] ?? []).map(([replKey, rule, extra]) => {
    const def = lookupExercise(replKey);
    // Already on today's card: swapping to it would do nothing.
    if (!def || today.some((e) => e.key === replKey)) return null;
    const sameUnit = (def.unit ?? 'reps') === (planned.unit ?? 'reps');
    const repl = {
      ...def, sets: planned.sets,
      repLow: sameUnit ? planned.repLow : def.repLow, repHigh: sameUnit ? planned.repHigh : def.repHigh,
    };
    const own = snap.states.find((s) => s.exercise_key === replKey)?.working_weight ?? null;
    let dir = blockDirection({ planned, theirs, repl, rule, own, equipment });
    let matched = null;
    if (dir.basis === 'test' || dir.basis === 'start') {
      matched = matchDirection(snap, replKey, {
        reps: ((repl.repLow ?? 10) + (repl.repHigh ?? 12)) / 2, prefer: 'block', equipment, onOrBefore: date,
      });
      if (matched) dir = { basis: 'match', weight: matched.weight, note: matched.note };
    }
    const weight = dir.weight === undefined ? prescribe(def, null, week, opts).weight : dir.weight;
    const say = weight != null ? loadBreakdown(repl, weight, { equipment }).plain : null;
    const short = matched ? matched.short
      : dir.basis === 'own' ? `Your last weight: ${say}`
      : dir.basis === 'start' ? (say ? `Suggested start: ${say}` : 'No weight yet')
      : dir.basis === 'same' ? `${repl.load === 'db' ? 'Same dumbbells' : 'Same pin'}: ${say}`
      : dir.basis === 'total' ? `Same total: ${say}`
      : dir.basis === 'calc' ? `Worked out: ${say}`
      : dir.basis === 'none' ? 'No weight'
      : 'Start light, find it';
    // Another day's lift says which day, so "your last weight" has a source.
    const home = rule === 'own' ? SESSIONS[ALL_EXERCISES[replKey]?.sessionKey]?.name : null;
    return {
      key: replKey, name: extra?.label ?? def.name, kit: home ? `From ${home}` : null,
      basis: dir.basis, short, flag: extra?.flag ?? null,
    };
  }).filter(Boolean);

  return { date, sessionKey: key, planned: planned.name, options };
}

/**
 * A card can be changed, or changed back, only while nothing is logged on it
 * today: sets stay with the lift they were done on.
 */
export function assertNoSetsToday(snap, { date, sessionKey, exerciseKey }) {
  const log = snap.sessions.find((s) => s.date === date && s.session_key === sessionKey);
  if ((log?.sets ?? []).some((r) => r.exercise_key === exerciseKey)) {
    throw Object.assign(
      new Error('Sets are already logged on this card today. Delete them first, then change it.'),
      { status: 409 },
    );
  }
}
