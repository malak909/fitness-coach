// Weekly review, week-8 goal scoring, and the return-to-run gate.
// Pure: every function takes a `snap` (see snapshot shape below) and returns data.
// No database, no DOM — shared by the PC server and the phone app.
//
// snap = {
//   block:    { id, label, start_date, weeks, start_weight, start_waist },
//   sessions: [ { id, date, week, session_key, status, notes, sets: [setRow] } ],
//   cardio:   [ cardioRow ], checkins: [ checkinRow ],
//   tests:    [ testRow ],   states:   [ stateRow ],
// }

import { LIBRARY } from './library.mjs';
import { toReference, fromReference } from './equivalence.mjs';
import {
  ALL_EXERCISES, MAIN_LIFTS, RUN_PROGRESSION, SESSIONS, WEEK_MAP,
  BLOCK_WEEKS, SESSIONS_PER_WEEK, ATTENDANCE_TARGET, WEEK8_GOALS, GOALS_VERDICT,
  setsForWeek,
} from './plan.mjs';
import { summarize, decide, earlyDeloadCheck, setPain } from './progression.mjs';

const num = (x) => (x == null || x === '' ? null : Number(x));
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10);

const sessionsIn = (snap, week) => snap.sessions.filter((s) => s.week === week);
const checkinsIn = (snap, week) => snap.checkins.filter((c) => c.week === week);
const cardioIn = (snap, week) => snap.cardio.filter((c) => c.week === week);

/** All sets for one exercise across the block, oldest first, each tagged with its date/week. */
export function exerciseHistory(snap, key) {
  const out = [];
  for (const s of snap.sessions) {
    for (const row of s.sets || []) {
      if (row.exercise_key === key) out.push({ ...row, date: s.date, week: s.week });
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.id ?? 0) - (b.id ?? 0)));
}

/**
 * The return-to-run gate: move up a week only if back and hips were <= 3/10
 * the morning after every run. Otherwise repeat the week.
 */
export function runGate(snap, calendarWeek) {
  const runs = snap.cardio.filter((c) => c.type === 'run' && c.completed !== 0);
  let runWeek = 1;
  const history = [];

  for (let w = 1; w < calendarWeek; w++) {
    const wk = runs.filter((c) => c.week === w);
    const scored = wk.filter((c) => c.next_morning_pain != null);
    const worst = scored.length ? Math.max(...scored.map((c) => c.next_morning_pain)) : null;

    let verdict;
    if (wk.length === 0) {
      verdict = { advance: false, why: 'no runs logged' };
    } else if (scored.length < wk.length) {
      verdict = { advance: false, why: `${wk.length - scored.length} run(s) missing next-morning pain` };
    } else if (worst <= 3) {
      verdict = { advance: true, why: `worst next-morning pain ${worst}/10` };
      runWeek = Math.min(BLOCK_WEEKS, runWeek + 1);
    } else {
      verdict = { advance: false, why: `next-morning pain hit ${worst}/10 — repeat the week` };
    }
    history.push({ calendarWeek: w, runWeekAfter: runWeek, ...verdict });
  }

  return {
    runWeek,
    behindBy: Math.max(0, calendarWeek - runWeek),
    prescription: RUN_PROGRESSION.find((p) => p.week === runWeek) ?? RUN_PROGRESSION[0],
    history,
    rule: 'Move up a week only if the back and hips are at 3/10 or below the morning after every run.',
  };
}

/** Pain numbers for a week, from check-ins and from the set logs. */
export function painForWeek(snap, week) {
  const checkins = checkinsIn(snap, week);
  const areas = {
    back: avg(checkins.map((c) => num(c.pain_back)).filter((x) => x != null)),
    hip: avg(checkins.map((c) => num(c.pain_hip)).filter((x) => x != null)),
    shoulder: avg(checkins.map((c) => num(c.pain_shoulder)).filter((x) => x != null)),
  };

  let flare = 0;
  const inSession = [];
  for (const s of sessionsIn(snap, week)) {
    for (const set of s.sets || []) {
      const p = setPain(set);
      inSession.push(p);
      if (p > flare) flare = p;
    }
  }
  for (const c of checkins) {
    for (const p of [c.pain_back, c.pain_hip, c.pain_shoulder]) {
      if (p != null && p > flare) flare = p;
    }
  }

  const all = Object.values(areas).filter((x) => x != null);
  return {
    byArea: { back: r1(areas.back), hip: r1(areas.hip), shoulder: r1(areas.shoulder) },
    average: r1(avg(all)),
    inSessionAverage: r1(avg(inSession)),
    worstFlare: flare,
  };
}

/** Per-exercise decisions for a week: what went up, held, dropped, and why. */
export function liftsForWeek(snap, week) {
  const out = [];
  for (const key of Object.keys(ALL_EXERCISES)) {
    const ex = ALL_EXERCISES[key];
    const rows = exerciseHistory(snap, key);
    if (!rows.length) continue;

    const byDate = new Map();
    for (const r of rows) {
      if (!byDate.has(r.date)) byDate.set(r.date, []);
      byDate.get(r.date).push(r);
    }
    const dates = [...byDate.keys()].sort();
    const thisWeek = dates.filter((d) => byDate.get(d)[0].week === week);
    if (!thisWeek.length) continue;

    const lastDate = thisWeek[thisWeek.length - 1];
    const idx = dates.indexOf(lastDate);
    const current = summarize(byDate.get(lastDate), ex, week);
    const prevDate = idx > 0 ? dates[idx - 1] : null;
    const prev = prevDate ? summarize(byDate.get(prevDate), ex, byDate.get(prevDate)[0].week) : null;
    const d = decide({ exercise: ex, current, prev, week });

    out.push({
      key, name: ex.name, main: !!ex.main, region: ex.region,
      weight: current.weight, reps: current.reps,
      maxRpe: current.maxRpe, maxPain: current.maxPain,
      setsDone: current.count, setsTarget: current.targetSets,
      rule: d?.rule ?? null, reason: d?.reason ?? null,
      nextWeight: d?.nextWeight ?? null, redFlag: !!d?.redFlag,
      swapTo: d?.swapTo ?? null,
    });
  }
  return out.sort((a, b) => Number(b.main) - Number(a.main) || a.name.localeCompare(b.name));
}

export function attendance(snap) {
  const done = snap.sessions.filter((s) => s.status === 'done').length;
  const partial = snap.sessions.filter((s) => s.status === 'partial').length;
  const skipped = snap.sessions.filter((s) => s.status === 'skipped').length;
  const planned = BLOCK_WEEKS * SESSIONS_PER_WEEK;
  return {
    done, partial, skipped, planned,
    counted: done + partial,
    target: ATTENDANCE_TARGET,
    onPace: done + partial >= ATTENDANCE_TARGET,
    remaining: Math.max(0, ATTENDANCE_TARGET - (done + partial)),
  };
}

export function weeklyReview(snap, week) {
  const block = snap.block;
  const pain = painForWeek(snap, week);
  const painLast = week > 1 ? painForWeek(snap, week - 1) : null;
  const lifts = liftsForWeek(snap, week);
  const cardio = cardioIn(snap, week);
  const cardioLast = week > 1 ? cardioIn(snap, week - 1) : [];
  const checkins = checkinsIn(snap, week);
  const att = attendance(snap);
  const gate = runGate(snap, week + 1);

  const minutes = (xs) => Math.round(xs.reduce((a, c) => a + (c.duration_sec || 0), 0) / 60);
  const runMin = minutes(cardio.filter((c) => c.type === 'run'));
  const runMinLast = minutes(cardioLast.filter((c) => c.type === 'run'));

  const weights = checkins.map((c) => num(c.bodyweight)).filter((x) => x != null);
  const waists = checkins.map((c) => num(c.waist)).filter((x) => x != null);
  const mobilityDays = checkins.filter((c) => c.mobility_done).length;

  const deload = earlyDeloadCheck(checkins, pain.average, painLast?.average ?? null);
  const redFlags = lifts.filter((l) => l.redFlag);

  let verdict, why;
  if (redFlags.length || pain.worstFlare >= 6) {
    verdict = 'back off';
    why = `Pain reached ${pain.worstFlare}/10. Stop the movements that caused it and get checked.`;
  } else if (deload.trigger) {
    verdict = 'back off';
    why = deload.reason;
  } else if (!att.onPace && week >= 4) {
    verdict = 'adjust';
    why = `${att.counted} of ${att.planned} sessions in — ${att.remaining} more needed to clear 40.`;
  } else if (gate.behindBy >= 2) {
    verdict = 'adjust';
    why = `Running is ${gate.behindBy} weeks behind the calendar. Hold the run volume and keep lifting.`;
  } else if (pain.average != null && pain.average > 3) {
    verdict = 'adjust';
    why = `Pain averaging ${pain.average}/10 — above the 3/10 line. Modify, don't add load.`;
  } else {
    verdict = 'on track';
    why = `Pain ${pain.average ?? '—'}/10, ${att.counted} sessions logged, run week ${gate.runWeek}.`;
  }

  const goals = scoreGoals(snap, { asOfWeek: week });

  return {
    week,
    block: { id: block.id, label: block.label, startDate: block.start_date },
    bottomLine: { verdict, why },
    lifts: {
      up: lifts.filter((l) => l.rule === 'GO UP'),
      held: lifts.filter((l) => l.rule === 'HOLD'),
      down: lifts.filter((l) => l.rule === 'GO DOWN'),
      swap: lifts.filter((l) => l.rule === 'SWAP' || l.rule === 'STOP'),
      all: lifts,
    },
    cardio: {
      runMinutes: runMin,
      runMinutesLastWeek: runMinLast,
      change: runMinLast ? runMin - runMinLast : null,
      sessions: cardio.length,
      nextWeek: gate.prescription,
      runWeek: gate.runWeek,
      behindBy: gate.behindBy,
      gateRule: gate.rule,
    },
    pain: {
      ...pain,
      lastWeekAverage: painLast?.average ?? null,
      trend: pain.average != null && painLast?.average != null ? r1(pain.average - painLast.average) : null,
    },
    body: {
      bodyweight: weights.length ? weights[weights.length - 1] : null,
      bodyweightStart: block.start_weight ?? null,
      bodyweightChange: weights.length && block.start_weight
        ? r1(weights[weights.length - 1] - block.start_weight) : null,
      waist: waists.length ? waists[waists.length - 1] : null,
      waistStart: block.start_waist ?? null,
      waistChange: waists.length && block.start_waist
        ? r1(waists[waists.length - 1] - block.start_waist) : null,
      daysLogged: checkins.length,
    },
    mobility: { days: mobilityDays, target: 5, onPace: mobilityDays >= 5 },
    attendance: att,
    goalProgress: goals.goals,
    earlyDeload: deload,
    nextWeek: buildNextWeek(lifts, gate, week),
    fixOneThing: pickOneFix({ pain, att, gate, lifts, mobilityDays, checkins }),
  };
}

function buildNextWeek(lifts, gate, week) {
  const next = Math.min(BLOCK_WEEKS, week + 1);
  const days = [];
  for (let d = 1; d <= 6; d++) {
    const s = SESSIONS[WEEK_MAP[d]];
    if (!s || s.rest) continue;
    const changes = s.exercises
      .map((e) => {
        const l = lifts.find((x) => x.key === e.key);
        if (!l || !l.rule || l.rule === 'HOLD') return null;
        return { name: e.name, rule: l.rule, nextWeight: l.nextWeight };
      })
      .filter(Boolean);
    days.push({
      day: s.day,
      session: s.name,
      sets: s.exercises.length ? `${setsForWeek(s.exercises[0], next)} sets on the main lift` : null,
      changes,
    });
  }
  return { week: next, deload: next === BLOCK_WEEKS, runWeek: gate.runWeek, runPrescription: gate.prescription, days };
}

function pickOneFix({ pain, att, gate, lifts, mobilityDays, checkins }) {
  if (pain.worstFlare >= 6) return 'Get the 6+ pain looked at before the next session on that movement.';
  const swap = lifts.find((x) => x.rule === 'SWAP');
  if (swap) return `Swap ${swap.name} — pain 4+ two sessions running.`;
  if (checkins.length < 5) return `Only ${checkins.length} check-ins logged. The rules need the data.`;
  if (gate.history.some((h) => h.why.includes('missing next-morning pain')))
    return 'Log next-morning pain after every run — the run gate cannot advance without it.';
  if (mobilityDays < 5) return `Mobility ${mobilityDays}/7 days. Goal is 5+.`;
  if (!att.onPace) return `Attendance needs ${att.remaining} more sessions to clear 40.`;
  if (pain.average != null && pain.average > 2)
    return `Pain averaging ${pain.average}/10 — the week-8 goal is 2 or less.`;
  return 'Nothing flagged. Keep the logs complete.';
}

/** Score the seven week-8 minimum goals. */
export function scoreGoals(snap, { asOfWeek = BLOCK_WEEKS } = {}) {
  const block = snap.block;
  const att = attendance(snap);
  const testOf = (week, key) => snap.tests.find((t) => t.week === week && t.test_key === key);

  // 1. Pain
  const painVals = [];
  let worstFlare = 0;
  for (let w = 1; w <= asOfWeek; w++) {
    const p = painForWeek(snap, w);
    if (p.average != null) painVals.push(p.average);
    if (p.worstFlare > worstFlare) worstFlare = p.worstFlare;
  }
  const painAvg = r1(avg(painVals));
  const painHit = painAvg != null && painAvg <= 2 && worstFlare < 6;

  // 3. Running — 20 min continuous, easy, next-day pain <= 3
  // Runs from before this block (week 0: logged by hand earlier) are history, not this block's.
  const runs = snap.cardio.filter((c) => c.type === 'run' && (c.week ?? 1) >= 1);
  const longRuns = runs.filter(
    (c) => (c.duration_sec || 0) >= 20 * 60 && c.next_morning_pain != null && c.next_morning_pain <= 3,
  );
  const bestRun = runs.reduce((m, c) => Math.max(m, Math.round((c.duration_sec || 0) / 60)), 0);

  // 4. Row — 5K faster than week 1
  const row1 = testOf(1, 'row_5k');
  const row8 = testOf(BLOCK_WEEKS, 'row_5k');
  const rowHit = row1?.value != null && row8?.value != null && row8.value < row1.value;

  // 5. Strength — main lifts up 10% vs week 1
  const mainRows = MAIN_LIFTS.map((k) => {
    const st = snap.states.find((s) => s.exercise_key === k);
    const start = st?.week1_weight ?? null;
    const now = st?.working_weight ?? null;
    const pct = start && now ? r1(((now - start) / start) * 100) : null;
    return { key: k, name: ALL_EXERCISES[k]?.name ?? k, start, now, pct, hit: pct != null && pct >= 10 };
  });
  const scoredMain = mainRows.filter((m) => m.pct != null);
  const strengthHit = scoredMain.length > 0 && scoredMain.every((m) => m.hit);

  // 6. Cut — down 4-8 lb and >= 1" waist
  // Only check-ins made inside this block. Bodyweight history now survives a
  // new block (it is shared with Full, Fast, Extended), and anything logged
  // before this block's start date carries week 0.
  const inBlock = snap.checkins.filter((c) => (c.week ?? 0) >= 1);
  const bw = inBlock.map((c) => num(c.bodyweight)).filter((x) => x != null);
  const wa = inBlock.map((c) => num(c.waist)).filter((x) => x != null);
  const bwNow = bw.length ? bw[bw.length - 1] : null;
  const waNow = wa.length ? wa[wa.length - 1] : null;
  const bwDrop = bwNow != null && block.start_weight ? r1(block.start_weight - bwNow) : null;
  const waDrop = waNow != null && block.start_waist ? r1(block.start_waist - waNow) : null;
  const cutHit = bwDrop != null && bwDrop >= 4 && waDrop != null && waDrop >= 1;

  // 7. Mobility — 5+ days a week
  const weeksWithData = [...new Set(inBlock.map((c) => c.week))].filter((w) => w <= asOfWeek);
  const mobilityWeeks = weeksWithData.map((w) => ({
    week: w,
    days: inBlock.filter((c) => c.week === w && c.mobility_done).length,
  }));
  const mobilityAvg = r1(avg(mobilityWeeks.map((m) => m.days)));
  const mobilityHit = mobilityAvg != null && mobilityAvg >= 5;

  const goals = [
    { ...WEEK8_GOALS[0], hit: painHit, blocking: true,
      actual: painAvg == null ? 'no data' : `average ${painAvg}/10, worst flare ${worstFlare}/10` },
    { ...WEEK8_GOALS[1], hit: att.onPace, blocking: true,
      actual: `${att.counted} of ${att.planned} sessions (${att.done} full, ${att.partial} partial)` },
    { ...WEEK8_GOALS[2], hit: longRuns.length > 0,
      actual: longRuns.length
        ? `${Math.round((longRuns[longRuns.length - 1].duration_sec || 0) / 60)} min continuous, next-day pain ${longRuns[longRuns.length - 1].next_morning_pain}/10`
        : bestRun ? `longest run ${bestRun} min — not yet 20 min with pain <= 3` : 'no runs logged' },
    { ...WEEK8_GOALS[3], hit: rowHit,
      actual: row1?.value == null ? 'no week-1 5K on file'
        : row8?.value == null ? `week 1: ${fmtTime(row1.value)} — week 8 not tested`
        : `${fmtTime(row1.value)} -> ${fmtTime(row8.value)}` },
    { ...WEEK8_GOALS[4], hit: strengthHit, detail: mainRows,
      actual: scoredMain.length
        ? scoredMain.map((m) => `${m.name}: ${m.pct > 0 ? '+' : ''}${m.pct}%`).join('; ')
        : 'no week-1 working weights on file' },
    { ...WEEK8_GOALS[5], hit: cutHit,
      actual: bwDrop == null && waDrop == null ? 'no bodyweight or waist on file'
        : `${bwDrop != null ? `${bwDrop} lb down` : 'weight n/a'}, ${waDrop != null ? `${waDrop}" off the waist` : 'waist n/a'}` },
    { ...WEEK8_GOALS[6], hit: mobilityHit, detail: mobilityWeeks,
      actual: mobilityAvg == null ? 'no data' : `${mobilityAvg} days/week average` },
  ];

  const hits = goals.filter((g) => g.hit).length;
  const blockingMissed = goals.filter((g) => g.blocking && !g.hit).map((g) => g.name);

  let nextBlock;
  if (blockingMissed.length) {
    nextBlock = `Missed ${blockingMissed.join(' and ')} — next block changes exercises, not load.`;
  } else if (hits >= 5) {
    nextBlock = 'Hit 5 of 7 — next block progresses: more run volume, heavier loads.';
  } else {
    nextBlock = `${hits} of 7 hit. Below the 5-of-7 line — repeat the block's loading rather than progressing.`;
  }

  return { asOfWeek, hits, of: goals.length, goals, verdict: GOALS_VERDICT, nextBlock };
}

function fmtTime(sec) {
  if (sec == null) return '—';
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Block review at week 8: week 1 vs week 8 tests side by side. */
export function blockReview(snap) {
  const keys = [...new Set(snap.tests.map((t) => t.test_key))];
  const tests = keys.map((key) => {
    const a = snap.tests.find((t) => t.test_key === key && t.week === 1);
    const b = snap.tests.find((t) => t.test_key === key && t.week === BLOCK_WEEKS);
    return {
      key,
      week1: a?.raw ?? (a?.value != null ? String(a.value) : null),
      week8: b?.raw ?? (b?.value != null ? String(b.value) : null),
      delta: a?.value != null && b?.value != null ? r1(b.value - a.value) : null,
    };
  });
  return { tests, goals: scoreGoals(snap, { asOfWeek: BLOCK_WEEKS }) };
}

/**
 * One lift's history as a line you can plot, plus the records worth knowing.
 *
 * The thing a general tracker cannot do: a session done on a stand-in still
 * belongs to this lift's line, converted through the same ratio that set its
 * target. Swap to dumbbells for a month and the press line keeps climbing
 * instead of going flat and then jumping when you get a rack back.
 *
 * Estimated 1RM is Epley (w x (1 + reps/30)), capped at 12 reps because the
 * formula stops meaning anything much past that.
 */
export function exerciseProgress(snap, key, { includeStandIns = true } = {}) {
  const ex = ALL_EXERCISES[key] ?? LIBRARY[key] ?? null;
  if (!ex) return null;

  const e1rm = (w, reps) =>
    w == null || reps == null || reps < 1 ? null : Math.round(w * (1 + Math.min(reps, 12) / 30));

  const points = [];
  for (const s of snap.sessions ?? []) {
    // Sets of this lift, or of whatever stood in for it that day.
    const direct = (s.sets ?? []).filter(
      (r) => r.exercise_key === key && (r.kind ?? 'working') !== 'warmup' && r.weight != null,
    );
    const standIn = includeStandIns
      ? (snap.custom ?? [])
          .filter((c) => c.kind === 'swap' && c.replaces === key && c.date === s.date)
          .flatMap((c) => (s.sets ?? []).filter(
            (r) => r.exercise_key === c.exercise_key && (r.kind ?? 'working') !== 'warmup' && r.weight != null,
          ).map((r) => ({ ...r, via: c.exercise_key })))
      : [];

    for (const [rows, via] of [[direct, null], [standIn, 'stand-in']]) {
      if (!rows.length) continue;
      // The top set carries the day: it is what the rules judged.
      const top = rows.slice().sort((a, b) => (b.weight - a.weight) || (b.reps - a.reps))[0];
      const raw = top.weight;
      const asThisLift = via
        ? (fromReference(ex, toReference(top.exercise_key, raw)) ?? null)
        : raw;
      if (asThisLift == null) continue;

      points.push({
        date: s.date,
        week: s.week ?? null,
        weight: asThisLift,
        reps: top.reps,
        rpe: top.rpe,
        e1rm: e1rm(asThisLift, top.reps),
        sets: rows.length,
        volume: rows.reduce((a, r) => a + (r.weight ?? 0) * (r.reps ?? 0), 0),
        // Converted rather than measured, so a run of substitutions is visible.
        via: via ? (ALL_EXERCISES[top.exercise_key]?.name ?? LIBRARY[top.exercise_key]?.name ?? top.exercise_key) : null,
        lifted: via ? raw : null,
      });
    }
  }

  points.sort((a, b) => (a.date < b.date ? -1 : 1));
  if (!points.length) return { key, name: ex.name, points: [], records: null };

  const best = (pick) => points.reduce((a, p) => ((pick(p) ?? -1) > (pick(a) ?? -1) ? p : a), points[0]);
  const heaviest = best((p) => p.weight);
  const strongest = best((p) => p.e1rm);
  const first = points[0];
  const last = points[points.length - 1];

  return {
    key,
    name: ex.name,
    points,
    records: {
      heaviest: { weight: heaviest.weight, reps: heaviest.reps, date: heaviest.date },
      bestE1rm: { e1rm: strongest.e1rm, weight: strongest.weight, reps: strongest.reps, date: strongest.date },
      first: { weight: first.weight, date: first.date },
      latest: { weight: last.weight, date: last.date },
      change: first.weight ? Math.round(((last.weight - first.weight) / first.weight) * 100) : null,
      sessions: points.length,
      viaStandIn: points.filter((p) => p.via).length,
    },
  };
}
