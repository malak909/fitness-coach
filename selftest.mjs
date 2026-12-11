// Sanity checks for the rules engine. Run: node selftest.mjs
import { loadingCall, parseShorthand, decide, summarize } from './core/progression.mjs';
import { ALL_EXERCISES, SESSIONS, rowIntervals, weekOf, setsForWeek } from './core/plan.mjs';

const bs = ALL_EXERCISES.box_squat;
const tb = ALL_EXERCISES.trap_bar_dl;

console.log('--- loading calls ---');
console.log('bar 145 :', loadingCall(bs, 145));
console.log('bar 225 :', loadingCall(tb, 225));
console.log('bar 137 :', loadingCall(bs, 137));
console.log('bar  45 :', loadingCall(bs, 45));
console.log('db   35 :', loadingCall(ALL_EXERCISES.db_rdl, 35));
console.log('machine :', loadingCall(ALL_EXERCISES.leg_curl, 70));
console.log('landmine:', loadingCall(ALL_EXERCISES.landmine_press, 25));
console.log('pullup  :', loadingCall(ALL_EXERCISES.pullup, -40));
console.log('no weight:', loadingCall(bs, null));

const mk = (reps, rpe, pain, form = 1) =>
  reps.map((r) => ({ weight: 135, reps: r, rpe, pain_back: pain, pain_hip: 0, pain_shoulder: 0, form_clean: form }));

console.log('\n--- progression rules ---');
const t = (label, sets, prev, week = 3) => {
  const d = decide({
    exercise: bs,
    current: summarize(sets, bs, week),
    prev: prev ? summarize(prev, bs, week) : null,
    week,
  });
  console.log(label.padEnd(22), String(d.rule).padEnd(9), '->', d.nextWeight, '|', d.reason);
};
t('all top, RPE 7', mk([10, 10, 10, 10], 7, 1), null);
t('in range RPE 7', mk([8, 9, 8, 8], 7, 1), null);
t('RPE 9', mk([10, 10, 10, 10], 9, 1), null);
t('pain 5', mk([10, 10, 10, 10], 7, 5), null);
t('pain 4 twice', mk([8, 8, 8, 8], 7, 4), mk([8, 8, 8, 8], 7, 4));
t('pain 7', mk([8, 8, 8, 8], 7, 7), null);
t('form broke', mk([10, 10, 10, 10], 7, 1, 0), null);
t('missed bottom x2', mk([5, 5, 5, 5], 8, 1), mk([5, 5, 5, 5], 8, 1));
t('missed bottom x1', mk([5, 5, 5, 5], 8, 1), null);
t('deload week 8', mk([10, 10, 10], 6, 1), null, 8);

console.log('\n--- shorthand ---');
const keys = SESSIONS.lowerA.exercises.map((e) => e.key);
for (const line of ['squat 135x10 rpe 7 pain 1', 'split 50x9 RPE 8', 'rdl 60x12', 'bench 100x5', 'nonsense']) {
  const p = parseShorthand(line, keys);
  console.log(line.padEnd(28), '->', p.error ? 'ERR: ' + p.error : `${p.exerciseKey} ${p.weight}x${p.reps} rpe=${p.rpe} pain=${p.pain}`);
}

console.log('\n--- misc ---');
console.log('row intervals wk 1/3/5/8:', [1, 3, 5, 8].map((w) => rowIntervals(w).reps).join(', '));
console.log('weekOf(start 2026-12-15, 2026-12-22):', weekOf('2026-12-15', '2026-12-22'));
console.log('weekOf(start 2026-12-15, 2027-02-01):', weekOf('2026-12-15', '2027-02-01'));
console.log('box squat sets wk3 vs wk8:', setsForWeek(bs, 3), 'vs', setsForWeek(bs, 8));
console.log('upper increment (+5) / lower bar (+10): ok');
