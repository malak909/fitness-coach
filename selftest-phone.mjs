// Exercises the built phone app (dist/) in Node by shimming IndexedDB.
// Proves the on-device API gives the same answers as the PC server.
// Run: node build.mjs && node selftest-phone.mjs

// ---- minimal IndexedDB shim: one database, one object store ----
const data = new Map();

function later(fn) { setTimeout(fn, 0); }

globalThis.indexedDB = {
  open() {
    const req = { result: null, onsuccess: null, onerror: null, onupgradeneeded: null };
    later(() => {
      req.result = {
        objectStoreNames: { contains: () => true },
        createObjectStore() {},
        transaction() {
          const t = { oncomplete: null, onerror: null, onabort: null, error: null };
          const store = {
            get(k) {
              const r = { result: undefined };
              later(() => { r.result = data.get(k); later(() => t.oncomplete?.()); });
              return r;
            },
            put(v, k) {
              const r = { result: undefined };
              later(() => { data.set(k, v); later(() => t.oncomplete?.()); });
              return r;
            },
            delete(k) {
              const r = { result: undefined };
              later(() => { data.delete(k); later(() => t.oncomplete?.()); });
              return r;
            },
          };
          t.objectStore = () => store;
          return t;
        },
      };
      req.onsuccess?.();
    });
    return req;
  },
};

const { api } = await import('./dist/api.js');

const ok = (label, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  — ' + extra : ''}`);
  if (!cond) process.exitCode = 1;
};

console.log('--- phone build: on-device API ---\n');

// No block yet
let threw = null;
try { await api('/api/day'); } catch (e) { threw = e; }
ok('refuses before a block exists', threw?.code === 'no_block');

await api('/api/block', { startDate: '2026-12-07', startWeight: 212, startWaist: 38.5 });
const blk = await api('/api/block');
ok('block saved', blk.block?.start_date === '2026-12-07');

// Monday, week 1 — four top-of-range sets at RPE 7
const mon = '2026-12-07';
const day = await api(`/api/day?date=${mon}`);
ok('Monday is Lower A', day.session.name === 'Lower A', `${day.session.day} ${day.session.name}`);
ok('week 1 label', day.week === 1 && day.weekLabel.includes('calibrate'));

let last;
for (let i = 0; i < 4; i++) {
  last = await api('/api/set', { date: mon, exerciseKey: 'box_squat', weight: 135, reps: 10, rpe: 7, painBack: 1 });
}
ok('plate math in the call', last.call.includes('each side'), last.call);
ok('4th set closes the exercise with GO UP', last.call.includes('GO UP'), last.call);

const sh = await api('/api/shorthand', { line: 'rdl 60x12 rpe 7 pain 1', date: mon });
ok('shorthand matched', sh.parsed?.exerciseKey === 'db_rdl', sh.call);
ok('dumbbell call names both hands', sh.call.includes('in each hand'), sh.call);

const flag = await api('/api/set', { date: mon, exerciseKey: 'pallof', weight: 40, reps: 10, rpe: 6, painBack: 7 });
ok('pain 7 stops the movement', flag.stop === true, flag.call);

const end = await api('/api/session/end', { date: mon });
const squat = end.decisions.find((d) => d.exerciseKey === 'box_squat');
ok('end session: GO UP 135 -> 145', squat.rule === 'GO UP' && squat.to === 145, `${squat.from} -> ${squat.to}`);
ok('end session: red flag raised', end.redFlags.length === 1, end.redFlags[0]);
ok('tracker rows produced', end.dailyRows.length === 3, `${end.dailyRows.length} rows`);

// Next Monday should prescribe the new weight
const nextMon = await api('/api/day?date=2026-12-14');
const bs = nextMon.exercises.find((e) => e.key === 'box_squat');
ok('next session prescribes 145', bs.weight === 145 && bs.call.includes('145'), bs.call);
ok('carries the rule forward', bs.lastDecision === 'GO UP');

// Week 8 deload
const w8 = await api('/api/day?date=2027-01-25');
const bs8 = w8.exercises.find((e) => e.key === 'box_squat');
ok('week 8 is deload', w8.week === 8 && bs8.deloaded === true);
ok('deload cuts sets 4 -> 3', bs8.sets === 3, `${bs8.sets} sets`);

// Run gate
for (const [date, mins] of [['2026-12-08', 24], ['2026-12-10', 18], ['2026-12-12', 22]]) {
  await api('/api/cardio', { date, type: 'run', detail: 'wk1', durationSec: mins * 60 });
}
let c = await api('/api/cardio');
ok('runs awaiting next-morning pain', c.awaitingPain.length === 3);
for (const r of c.awaitingPain) await api('/api/cardio/pain', { id: r.id, nextMorningPain: 2 });
c = await api('/api/cardio');
ok('pain logged, none outstanding', c.awaitingPain.length === 0);

// A 6/10 run must hold the gate
await api('/api/cardio', { date: '2026-12-09', type: 'run', detail: 'sore', durationSec: 900, nextMorningPain: 6 });
const rev1 = await api('/api/review?week=1');
ok('gate holds after a 6/10 run', rev1.cardio.runWeek === 1, `run week ${rev1.cardio.runWeek}`);
ok('review backs off on a 6+ flare', rev1.bottomLine.verdict === 'back off', rev1.bottomLine.why);

// Check-ins
for (let d = 7; d <= 12; d++) {
  await api('/api/checkin', {
    date: `2026-12-${String(d).padStart(2, '0')}`,
    bodyweight: 212 - (d - 7) * 0.9, waist: 38.5 - (d - 7) * 0.2,
    sleepHours: 7, energy: 4, mobilityDone: true,
    painBack: 2, painHip: 1, painShoulder: 1,
  });
}
const ck = await api('/api/checkin');
ok('six check-ins, upsert not duplicate', ck.rows.length === 6);
await api('/api/checkin', { date: '2026-12-07', bodyweight: 211, mobilityDone: true });
ok('same-day check-in updates', (await api('/api/checkin')).rows.length === 6);

// Tests + goals
await api('/api/test', { week: 1, testKey: 'row_5k', value: 1385, raw: '23:05' });
await api('/api/test', { week: 8, testKey: 'row_5k', value: 1322, raw: '22:02' });
const g = await api('/api/goals');
const row = g.goals.find((x) => x.key === 'row');
ok('row goal scored from the tests', row.hit === true, row.actual);
const pain = g.goals.find((x) => x.key === 'pain');
ok('pain goal blocked by the 7/10 flare', pain.hit === false, pain.actual);
ok('blocking miss drives the verdict', g.nextBlock.includes('changes exercises'), g.nextBlock);

const strength = g.goals.find((x) => x.key === 'strength');
const sq = strength.detail.find((m) => m.key === 'box_squat');
ok('strength baseline is the settled week-1 weight', sq.start === 135, `baseline ${sq.start}, now ${sq.now}`);

// Review + block review
const br = await api('/api/block-review');
ok('block review pairs week 1 and week 8', br.tests.some((t) => t.key === 'row_5k' && t.week1 && t.week8));

// Dashboard, storage, export/import round trip
const dash = await api('/api/dashboard');
ok('dashboard counts attendance', dash.attendance.counted >= 1, `${dash.attendance.counted}/48`);

const st = await api('/api/storage');
ok('storage reports what is held', st.counts.sets === 6, JSON.stringify(st.counts));

const dump = await api('/api/export');
ok('export carries the data', dump.sessions.length === 1 && dump.checkins.length === 6);

await api('/api/block', { startDate: '2027-03-01' });
const fresh = await api('/api/export');
ok('a new block clears the old block\'s training log', fresh.sessions.length === 0 && fresh.cardio.length === 0,
  `${fresh.sessions.length} sessions, ${fresh.cardio.length} cardio`);
ok('but keeps the bodyweight history', fresh.checkins.length === 6, `${fresh.checkins.length} check-ins`);
ok('stamped as before the new block', fresh.checkins.every((c) => c.week === 0));
const imp = await api('/api/import', { doc: dump });
ok('import restores it', (await api('/api/export')).sessions.length === 1, imp.summary);
const after = await api('/api/day?date=2026-12-14');
ok('imported state still prescribes 145',
  after.exercises.find((e) => e.key === 'box_squat').weight === 145);

// Persistence across a "reload": new module instance, same database
const mod2 = await import('./dist/api.js?reload=1');
const d2 = await mod2.api('/api/block');
ok('data survives a reload', d2.block?.start_date === '2026-12-07', d2.block?.start_date);

console.log(process.exitCode ? '\nFAILURES above.' : '\nAll phone-build checks passed.');

// ---------------------------------------------------------------- equipment
// The point of this block: the equipment profile must reach the engine. The
// settings existed once before and nothing read them, so a weight that changes
// when the trap bar does is the only proof that matters.
const def = await api('/api/settings');
ok('equipment defaults to a generic gym', def.equipment.bars.trap === 45, `trap ${def.equipment.bars.trap}`);

// Thursday in week 1 of the restored block is the lower-B day that pulls.
const beforeKit = await api('/api/day?date=2026-12-10');
const pullBefore = beforeKit.exercises.find((e) => e.key === 'trap_bar_dl');
ok('the trap bar pull is on the card', !!pullBefore, pullBefore?.name);
ok('and starts on a 45 lb bar', pullBefore.breakdown.bar === 45, `bar ${pullBefore.breakdown.bar}`);

await api('/api/settings', { equipment: { bars: { trap: 55 }, machineStep: 10 } }, 'POST');
const saved = await api('/api/settings');
ok('the trap bar weight persists', saved.equipment.bars.trap === 55, `trap ${saved.equipment.bars.trap}`);

const afterKit = await api('/api/day?date=2026-12-10');
const pullAfter = afterKit.exercises.find((e) => e.key === 'trap_bar_dl');
ok('the day view now loads a 55 lb bar', pullAfter.breakdown.bar === 55, pullAfter.breakdown.plain);
ok('the plate call changed with it',
  pullAfter.breakdown.plain !== pullBefore.breakdown.plain,
  `${pullBefore.breakdown.plain}  ->  ${pullAfter.breakdown.plain}`);
ok('and the total is still the asked-for weight',
  pullAfter.breakdown.total === pullAfter.weight,
  `${pullAfter.breakdown.total} vs ${pullAfter.weight}`);

const machine = afterKit.exercises.find((e) => e.load === 'machine');
if (machine) {
  ok('a 10 lb stack sets a 10 lb step', machine.step === 10, `step ${machine.step}`);
}

// It has to survive a backup, or the first restore silently reverts the gym.
const dump2 = await api('/api/export');
await api('/api/block', { startDate: '2027-06-01' });
await api('/api/import', { doc: dump2 });
const restored = await api('/api/settings');
ok('equipment survives export and import', restored.equipment.bars.trap === 55, `trap ${restored.equipment.bars.trap}`);

console.log(process.exitCode ? '\nFAILURES above (equipment).' : 'Equipment checks passed too.');

// ------------------------------------------------- Full, Fast, Extended
// Through the built dist/ app: the program serves, logs, decides, and the
// mode flag defaults to FFE so the phone opens on the new layout.
const st2 = await api('/api/settings');
ok('the app opens in FFE mode by default', st2.program === 'ffe', `program ${st2.program}`);

const fplan = await api('/api/ffe/plan');
ok('five workouts ship on the phone', fplan.workouts.length === 5);

let fday = await api('/api/ffe/day?date=2026-12-21');
ok('a fresh cycle starts at workout 1', fday.workout === 1, fday.cycle);
ok('ten pairings on the card', fday.pairs.length === 10);

const chestKey = fday.pairs[0].key;
let fr = await api('/api/ffe/set', { date: '2026-12-21', workout: 1, pairKey: chestKey, weight: 50, aReps: 14, bReps: 7 }, 'POST');
ok('an extended set logs with a rest call', fr.reply.includes('Rest 60 seconds') && fr.reply.includes('1st move'), fr.reply);
fr = await api('/api/ffe/set', { date: '2026-12-21', workout: 1, pairKey: chestKey, weight: 50, aReps: 16, bReps: 6 }, 'POST');
ok('second set closes the muscle', fr.reply.includes('Chest done'), fr.reply);

const fend = await api('/api/ffe/end', { date: '2026-12-21', workout: 1 }, 'POST');
const chestDec = fend.decisions.find((d) => d.muscle === 'Chest');
ok('the workout ends with a decision per muscle', !!chestDec, chestDec?.rule);

fday = await api('/api/ffe/day?date=2026-12-22');
ok('the cycle advances to workout 2', fday.workout === 2, fday.cycle);

// The logs survive a backup round trip alongside everything else.
const dump3 = await api('/api/export');
await api('/api/import', { doc: dump3 });
fday = await api('/api/ffe/day?date=2026-12-22');
ok('FFE history survives export and import', fday.workout === 2);

console.log(process.exitCode ? '\nFAILURES above (ffe).' : 'FFE checks passed too.');

// ------------------------------------------------- fixing a mistyped set
// Through the built app: a wrong number must be fixable, deletable, and must
// not survive as next session's starting weight.
{
  const D = '2026-12-23';
  let day = await api(`/api/ffe/day?date=${D}&workout=5`);
  const chest5 = day.pairs[0].key;

  // Fat-fingered 500 instead of 50.
  let r = await api('/api/ffe/set', { date: D, workout: 5, pairKey: chest5, weight: 500, aReps: 13, bReps: 6 }, 'POST');
  day = await api(`/api/ffe/day?date=${D}&workout=5`);
  const bad = day.pairs[0].logged[0];
  ok('the typo is on the card', bad.weight === 500);

  await api('/api/ffe/set/edit', { id: bad.id, weight: 50 }, 'POST');
  day = await api(`/api/ffe/day?date=${D}&workout=5`);
  ok('a logged set can be fixed', day.pairs[0].logged[0].weight === 50, `now ${day.pairs[0].logged[0].weight}`);
  ok('and the card prefills from the fixed number', day.pairs[0].weight === 50);

  // A second set, then delete it.
  await api('/api/ffe/set', { date: D, workout: 5, pairKey: chest5, weight: 50, aReps: 99, bReps: 6 }, 'POST');
  day = await api(`/api/ffe/day?date=${D}&workout=5`);
  const extra = day.pairs[0].logged[1];
  await api('/api/ffe/set/edit', { id: extra.id, remove: true }, 'POST');
  day = await api(`/api/ffe/day?date=${D}&workout=5`);
  ok('a logged set can be deleted', day.pairs[0].logged.length === 1);

  // Finish, then discover a typo: the next-time decision must follow the fix.
  const end = await api('/api/ffe/end', { date: D, workout: 5 }, 'POST');
  ok('finished as HOLD on 13 reps', end.decisions.find((x) => x.muscle === 'Chest').rule === 'HOLD');
  day = await api(`/api/ffe/day?date=${D}&workout=5`);
  ok('a finished workout can be re-opened from the switcher', day.thisWorkoutDone === true);
  const r2 = await api('/api/ffe/set/edit', { id: day.pairs[0].logged[0].id, aReps: 18 }, 'POST');
  ok('fixing a finished workout re-decides it', r2.redecided === true);
  const prog = await api('/api/export');
  const st = prog.states.find((s) => s.exercise_key === chest5);
  ok('and the next-time weight follows the corrected reps', st.last_decision === 'GO UP' && st.working_weight > 50,
    `${st.last_decision} -> ${st.working_weight}`);

  // Deleting the only set of a finished workout reopens it.
  const r3 = await api('/api/ffe/set/edit', { id: day.pairs[0].logged[0].id, remove: true }, 'POST');
  ok('removing every set reopens the workout', r3.reopened === true);
}
console.log(process.exitCode ? '\nFAILURES above (edit).' : 'Set-fixing checks passed too.');

// ------------------------------------------- the 8-week block, same layout
// The switch must work both ways, and a block set must be fixable like an
// FFE set — including a deleted typo not surviving as the starting weight.
{
  await api('/api/settings', { program: 'block' }, 'POST');
  ok('switching to the block sticks', (await api('/api/settings')).program === 'block');
  await api('/api/settings', { program: 'ffe' }, 'POST');
  ok('and switching back works', (await api('/api/settings')).program === 'ffe');

  await api('/api/block', { startDate: '2027-01-04', startWeight: 212 }, 'POST');
  const D = '2027-01-04'; // a Monday: Lower A
  let day = await api(`/api/day?date=${D}`);
  const ex = day.exercises.find((e) => e.load === 'bar');
  const before = ex.weight;
  await api('/api/set', { date: D, exerciseKey: ex.key, weight: 1350, reps: 8 }, 'POST');
  day = await api(`/api/day?date=${D}`);
  const typo = day.exercises.find((e) => e.key === ex.key);
  ok('a block typo shows up', typo.logged[0].weight === 1350 && typo.weight === 1350);

  await api('/api/set/edit', { id: typo.logged[0].id, weight: 135 }, 'POST');
  day = await api(`/api/day?date=${D}`);
  const fixed = day.exercises.find((e) => e.key === ex.key);
  ok('a block set can be fixed, and the prescription follows', fixed.logged[0].weight === 135 && fixed.weight === 135,
    `logged ${fixed.logged[0].weight}, prescribed ${fixed.weight}`);

  await api('/api/set/edit', { id: fixed.logged[0].id, remove: true }, 'POST');
  day = await api(`/api/day?date=${D}`);
  const gone = day.exercises.find((e) => e.key === ex.key);
  ok('deleting it leaves no trace in the starting weight', gone.logged.length === 0 && gone.weight === before,
    `back to ${gone.weight} (was ${before})`);

  // Finish with a set, then fix it: the decision follows the fix.
  await api('/api/set', { date: D, exerciseKey: ex.key, weight: 135, reps: ex.repLow - 3 }, 'POST');
  await api('/api/session/end', { date: D, sessionKey: day.session.key, status: 'done' }, 'POST');
  day = await api(`/api/day?date=${D}`);
  const id = day.exercises.find((e) => e.key === ex.key).logged[0].id;
  const r = await api('/api/set/edit', { id, reps: ex.repHigh }, 'POST');
  ok('fixing a finished block session re-decides it', r.redecided === true);
}
console.log(process.exitCode ? '\nFAILURES above (block).' : 'Block layout checks passed too.');

// ------------------------------------- nothing erases the other program
// The regression this guards: "Start block" (and the first bodyweight logged
// with no block yet) used to empty every list in the document, taking the
// Full, Fast, Extended log and its next-time weights with it.
{
  const isFfe = (k) => String(k).startsWith('ffe_w');
  const before = await api('/api/export');
  const ffeSessions = before.sessions.filter((s) => isFfe(s.session_key)).length;
  const ffeStates = before.states.filter((s) => isFfe(s.exercise_key)).length;
  const weighIns = before.checkins.length;
  const nextBefore = (await api('/api/ffe/day?date=2027-02-01')).next;
  ok('there is FFE history to lose', ffeSessions > 0 && ffeStates > 0, `${ffeSessions} workouts, ${ffeStates} weights`);

  await api('/api/block', { startDate: '2027-02-01' }, 'POST');
  const after = await api('/api/export');
  ok('starting a block keeps every FFE workout', after.sessions.filter((s) => isFfe(s.session_key)).length === ffeSessions);
  ok('and every FFE next-time weight', after.states.filter((s) => isFfe(s.exercise_key)).length === ffeStates);
  ok('and the bodyweight history', after.checkins.length === weighIns, `${after.checkins.length} of ${weighIns}`);
  ok('while the old block\'s own sessions are gone', after.sessions.every((s) => isFfe(s.session_key)));
  ok('FFE still knows where its cycle is', (await api('/api/ffe/day?date=2027-02-01')).next === nextBefore);

  // A phone that has never started a block: bodyweight must not need one.
  await api('/api/import', { doc: { block: null, sessions: [] } }, 'POST');
  ok('a clean phone has no block', (await api('/api/export')).block == null);
  const D = '2027-02-10';
  const k = (await api(`/api/ffe/day?date=${D}`)).pairs[0].key;
  await api('/api/ffe/set', { date: D, workout: 1, pairKey: k, weight: 50, aReps: 13, bReps: 6 }, 'POST');
  await api('/api/ffe/end', { date: D, workout: 1 }, 'POST');
  await api('/api/checkin', { date: D, bodyweight: 210 }, 'POST');
  const ex = await api('/api/export');
  ok('bodyweight logs without a block', ex.checkins.length === 1 && ex.checkins[0].bodyweight === 210);
  ok('and does not quietly start one', ex.block == null);
  ok('and the FFE workout is still there', ex.sessions.length === 1 && ex.states.some((s) => isFfe(s.exercise_key)));

  // A set added after Finish re-decides the workout.
  const more = await api('/api/ffe/set', { date: D, workout: 1, pairKey: k, weight: 50, aReps: 13, bReps: 5 }, 'POST');
  ok('an FFE set added after Finish re-decides it', more.redecided === true);
}

// ------------------------------- the 8-week block: every workout, any day
// What Tony asked for: log each workout like the other program. The block
// pins workouts to weekdays, so on a Saturday the lifting days could not be
// opened, and the two checklist days could not be logged as done at all.
{
  const D0 = '2027-03-01';   // a Monday
  const SAT = '2027-03-06';
  await api('/api/block', { startDate: D0, startWeight: 212 }, 'POST');

  let day = await api(`/api/day?date=${SAT}`);
  ok('Saturday calls for the mobility day', day.session.key === 'mobility' && day.scheduledKey === 'mobility');
  ok('the switcher lists every workout and marks today\'s',
    day.workouts.length === 7 && day.workouts.filter((w) => w.today).map((w) => w.key).join() === 'mobility');

  day = await api(`/api/day?date=${SAT}&session=lowerA`);
  ok('any workout can be opened on any day', day.session.key === 'lowerA' && day.exercises.length > 0, day.session.name);
  const ex = day.exercises[0];
  await api('/api/set', { date: SAT, sessionKey: 'lowerA', exerciseKey: ex.key, weight: 135, reps: ex.repHigh }, 'POST');

  day = await api(`/api/day?date=${SAT}`);
  ok('a workout under way is what a reload shows', day.session.key === 'lowerA', day.session.name);

  const end = await api('/api/session/end', { date: SAT, sessionKey: 'lowerA', status: 'done' }, 'POST');
  ok('it finishes with its next-time call', end.decisions.length === 1, end.decisions[0]?.rule);

  day = await api(`/api/day?date=${SAT}`);
  ok('then the day goes back to what the calendar says', day.session.key === 'mobility');
  ok('and the switcher ticks Lower A as done this week',
    day.workouts.find((w) => w.key === 'lowerA').doneThisWeek === true);

  // The checklist day: no sets, still loggable.
  await api('/api/session/status', { date: SAT, sessionKey: 'mobility', status: 'done' }, 'POST');
  day = await api(`/api/day?date=${SAT}`);
  ok('a checklist day can be logged as done', day.status === 'done');
  await api('/api/session/status', { date: SAT, sessionKey: 'mobility', status: 'in_progress' }, 'POST');
  ok('and un-done again', (await api(`/api/day?date=${SAT}`)).status === 'in_progress');
  await api('/api/session/status', { date: SAT, sessionKey: 'mobility', status: 'done' }, 'POST');

  const dash = await api('/api/dashboard');
  ok('attendance counts the two block workouts, not the FFE one', dash.attendance.counted === 2,
    `counted ${dash.attendance.counted}`);

  const more = await api('/api/set', { date: SAT, sessionKey: 'lowerA', exerciseKey: ex.key, weight: 135, reps: ex.repHigh }, 'POST');
  ok('a set added to a finished block workout re-decides it', more.redecided === true);

  // The preview of the next training day skips Sunday's rest.
  const sun = await api('/api/day?date=2027-03-07');
  const mon = await api('/api/day?date=2027-03-08');
  ok('Sunday is rest and Monday is Lower A again', sun.session.rest === true && mon.session.key === 'lowerA');
}
console.log(process.exitCode ? '\nFAILURES above (any-day).' : 'Any-workout, any-day checks passed too.');

// ------------------------- the block starts itself: its starting numbers
// There is no start form any more. Opening the 8-week program starts the
// block that day with no starting weight or waist typed in, so they come from
// the weigh-ins — the cut goal is scored against them.
{
  await api('/api/import', { doc: { block: null, sessions: [], checkins: [] } }, 'POST');
  await api('/api/checkin', { date: '2027-04-01', bodyweight: 214, waist: 39 }, 'POST');
  await api('/api/checkin', { date: '2027-04-03', bodyweight: 213 }, 'POST');
  await api('/api/checkin', { date: '2027-04-09', bodyweight: 211 }, 'POST'); // after the start
  let b = (await api('/api/block', { startDate: '2027-04-05' }, 'POST')).block;
  ok('a block started with no numbers takes the last weigh-in before it', b.start_weight === 213, `${b.start_weight}`);
  ok('and the last waist measured', b.start_waist === 39, `${b.start_waist}`);

  await api('/api/import', { doc: { block: null, sessions: [], checkins: [] } }, 'POST');
  b = (await api('/api/block', { startDate: '2027-05-03' }, 'POST')).block;
  ok('with no weigh-ins at all it starts without them', b.start_weight == null && b.start_waist == null);
  await api('/api/checkin', { date: '2027-05-01', bodyweight: 230 }, 'POST'); // before the start
  ok('a weigh-in from before the start is not the starting weight', (await api('/api/block')).block.start_weight == null);
  await api('/api/checkin', { date: '2027-05-04', bodyweight: 209.5 }, 'POST');
  b = (await api('/api/block')).block;
  ok('the first weigh-in inside the block becomes the starting weight', b.start_weight === 209.5, `${b.start_weight}`);
  await api('/api/checkin', { date: '2027-05-06', bodyweight: 208, waist: 38 }, 'POST');
  b = (await api('/api/block')).block;
  ok('a later one does not move it', b.start_weight === 209.5, `${b.start_weight}`);
  ok('but fills the waist that was still missing', b.start_waist === 38, `${b.start_waist}`);
  b = (await api('/api/block', { startDate: '2027-06-07', startWeight: 205, startWaist: 37 }, 'POST')).block;
  ok('numbers typed in still win', b.start_weight === 205 && b.start_waist === 37);
}
console.log(process.exitCode ? '\nFAILURES above (starting numbers).' : 'Starting-number checks passed too.');

// ------------------------------------------- the leg press takes plates
// Tony's leg press is plate-loaded with a peg each side. Its cards say what
// goes on each side, like a bar, instead of "Set the pin to ...", and they
// carry what the screen needs to redo that call when the weight is changed.
{
  await api('/api/import', { doc: { block: null, sessions: [], checkins: [] } }, 'POST');
  await api('/api/block', { startDate: '2027-07-05' }, 'POST');          // a Monday
  const day = await api('/api/day?date=2027-07-08&session=lowerB');
  const lp = day.exercises.find((e) => e.key === 'leg_press');
  ok('the 8-week Leg press card names plates per side', lp.breakdown.plain === '45 + 25 + 5 each side = 150 lb of plates', lp.breakdown.plain);
  ok('it is not a pin call any more', !/pin/i.test(lp.breakdown.plain + lp.call));
  ok('its stepper moves a plate on both sides', lp.step === 5, String(lp.step));
  ok('the card can redo the call itself', lp.load === 'plate_machine' && lp.sides === 2);
  const dl = day.exercises.find((e) => e.key === 'trap_bar_dl');
  ok('a bar lift carries its bar weight for the same reason', dl.load === 'bar' && dl.barWeight === 45 && dl.sides == null);

  const set = await api('/api/set', { date: '2027-07-08', sessionKey: 'lowerB', exerciseKey: 'leg_press', weight: 160, reps: 12 }, 'POST');
  ok('logging a leg press set still works', set.sessionLogId != null);
  const again = (await api('/api/day?date=2027-07-08&session=lowerB')).exercises.find((e) => e.key === 'leg_press');
  ok('and the set is on the card', again.logged.length === 1 && again.logged[0].weight === 160);

  // Full, Fast, Extended: the calf raises done on the leg press.
  const D = '2027-07-09';
  let calves = (await api(`/api/ffe/day?date=${D}&workout=3`)).pairs.find((p) => /Leg press calf raise/.test(p.aName));
  ok('FFE has its leg press pairing', !!calves && calves.load === 'plate_machine' && calves.sides === 2, calves?.key);
  ok('with no history it still asks for a weight that fails at 12-15', /12–15/.test(calves.breakdown.plain));
  await api('/api/ffe/set', { date: D, workout: 3, pairKey: calves.key, weight: 180, aReps: 14, bReps: 8 }, 'POST');
  calves = (await api(`/api/ffe/day?date=${D}&workout=3`)).pairs.find((p) => p.key === calves.key);
  ok('then it names the plates per side', calves.breakdown.plain === '45 + 45 each side = 180 lb of plates', calves.breakdown.plain);
  ok('and steps a plate on both sides', calves.step === 5, String(calves.step));
}
console.log(process.exitCode ? '\nFAILURES above (leg press).' : 'Leg press checks passed too.');

// ------------------------------------------------ can't do this, on the phone
// The swap through the app's own API, the way the cards call it: the list, the
// change for today, the sets under the replacement, the way back.
{
  await api('/api/import', { doc: { block: null, sessions: [], checkins: [] } }, 'POST');
  const rejects = async (fn) => { try { await fn(); return null; } catch (e) { return e; } };
  const D = '2027-08-02';
  const bench = 'ffe_w5_chest';

  // A bench weight to carry across.
  await api('/api/ffe/set', { date: '2027-07-28', workout: 5, pairKey: bench, weight: 225, aReps: 13, bReps: 6 }, 'POST');
  await api('/api/ffe/end', { date: '2027-07-28', workout: 5 }, 'POST');

  const list = await api(`/api/ffe/swaps?date=${D}&workout=5&pair=${bench}`);
  ok('the bench card lists what to do instead', list.options.length === 7 && list.muscle === 'Chest', `${list.options.length} options`);
  ok('dumbbells first, at the 90s for a 225 bench', /90 lb dumbbell in each hand/.test(list.options[0].short), list.options[0].short);

  await api('/api/ffe/swap', { date: D, workout: 5, pairKey: bench, action: 'swap', optionKey: list.options[0].key }, 'POST');
  let card = (await api(`/api/ffe/day?date=${D}&workout=5`)).pairs[0];
  ok('the card changes for today', card.key === 'ffe_w1_chest' && card.plannedKey === bench && card.weight === 90, `${card.key} ${card.weight}`);
  ok('and says why that weight', /93 lb in each hand/.test(card.swap?.note ?? ''), card.swap?.note);

  await api('/api/ffe/swap', { date: D, workout: 5, pairKey: bench, action: 'undo' }, 'POST');
  card = (await api(`/api/ffe/day?date=${D}&workout=5`)).pairs[0];
  ok('put it back restores the bench', card.key === bench && card.swap == null && card.weight === 225);

  await api('/api/ffe/swap', { date: D, workout: 5, pairKey: bench, action: 'later' }, 'POST');
  let day = await api(`/api/ffe/day?date=${D}&workout=5`);
  ok('do it later moves it to the end', day.pairs[9].plannedKey === bench && day.pairs[9].later === true && day.pairs[0].muscle === 'Back');
  await api('/api/ffe/swap', { date: D, workout: 5, pairKey: bench, action: 'undo_later' }, 'POST');

  await api('/api/ffe/swap', { date: D, workout: 5, pairKey: bench, action: 'other', name: 'Pec deck' }, 'POST');
  card = (await api(`/api/ffe/day?date=${D}&workout=5`)).pairs[0];
  ok('something else carries the typed name', card.aName === 'Pec deck' && card.bName == null && card.swap.other === true);
  await api('/api/ffe/set', { date: D, workout: 5, pairKey: card.key, weight: 100, aReps: 12, bReps: null }, 'POST');
  const e1 = await rejects(() => api('/api/ffe/swap', { date: D, workout: 5, pairKey: bench, action: 'undo' }, 'POST'));
  ok('a card with a set on it cannot be changed back', e1?.status === 409, e1?.message);
  await api('/api/ffe/end', { date: D, workout: 5 }, 'POST');
  const dump = await api('/api/export');
  const benchState = dump.states.find((s) => s.exercise_key === bench);
  ok('the bench keeps its own number through all of it', benchState.working_weight === 225, String(benchState.working_weight));
  ok('nothing is remembered for something else', !dump.states.some((s) => s.exercise_key === 'ffe_wo_chest'));
  ok('the change is stored against its day', dump.custom.some((c) => c.kind === 'other' && c.date === D && c.name === 'Pec deck'));

  // The 8-week block, same idea, single lifts. Starting it must not clear
  // the other program's change for today.
  await api('/api/block', { startDate: '2027-08-02' }, 'POST');          // a Monday
  ok('starting a block leaves the other program\'s swaps alone',
    (await api('/api/export')).custom.some((c) => c.session_key === 'ffe_w5' && c.kind === 'other'));
  const fri = '2027-08-06';
  const opts = await api(`/api/session/swaps?date=${fri}&session=upperB&for=db_bench`);
  ok('the block card lists its replacements', opts.options.map((o) => o.key).join() === 'db_incline_press,machine_chest_press,pushup,bb_bench', opts.options.map((o) => o.key).join());
  await api('/api/session/exercise', { date: fri, sessionKey: 'upperB', action: 'swap', exerciseKey: 'machine_chest_press', replaces: 'db_bench' }, 'POST');
  let b = (await api(`/api/day?date=${fri}&session=upperB`)).exercises[1];
  ok('a machine swaps in with no number', b.key === 'machine_chest_press' && b.weight === null && b.swap?.basis === 'test' && b.breakdown.plain === 'Start light and find it', `${b.key} ${b.weight}`);
  ok('and can be put back', b.canSwap === true && b.slotKey === 'db_bench');
  await api('/api/session/exercise', { date: fri, sessionKey: 'upperB', action: 'undo', exerciseKey: 'machine_chest_press' }, 'POST');
  await api('/api/session/exercise', { date: fri, sessionKey: 'upperB', action: 'later', exerciseKey: 'db_bench' }, 'POST');
  let dayB = await api(`/api/day?date=${fri}&session=upperB`);
  ok('do it later works on the block too', dayB.exercises.at(-1).key === 'db_bench' && dayB.exercises.at(-1).later === true);
  await api('/api/session/exercise', { date: fri, sessionKey: 'upperB', action: 'undo_later', exerciseKey: 'db_bench' }, 'POST');
  await api('/api/session/exercise', { date: fri, sessionKey: 'upperB', action: 'other', replaces: 'db_bench', name: 'Floor press' }, 'POST');
  b = (await api(`/api/day?date=${fri}&session=upperB`)).exercises[1];
  ok('something else takes the slot on the block', b.name === 'Floor press' && b.swap.other === true && b.sets === 4);
  const set = await api('/api/set', { date: fri, sessionKey: 'upperB', exerciseKey: b.key, weight: 50, reps: 10 }, 'POST');
  ok('and logs like any other card', set.sessionLogId != null);
  const e2 = await rejects(() => api('/api/session/exercise', { date: fri, sessionKey: 'upperB', action: 'undo', exerciseKey: b.key }, 'POST'));
  ok('with a set on it, it stays', e2?.status === 409, e2?.message);
  const e3 = await rejects(() => api('/api/session/exercise', { date: fri, sessionKey: 'upperB', action: 'other', replaces: 'pullup', name: ' ' }, 'POST'));
  ok('a blank name is refused', e3?.status === 400, e3?.message);
}
console.log(process.exitCode ? '\nFAILURES above (can\'t do this).' : 'Swap checks passed too.');

// ----------------------------- Daily Grind and Shortcut to Shred, on the phone
{
  console.log('\n--- Daily Grind and Shortcut to Shred ---\n');
  const rejects = async (fn) => { try { await fn(); return null; } catch (e) { return e; } };
  // Made-up workouts in the right shape: the real lists are never in the repo.
  const { FIXTURE } = await import('./selftest-rx-fixture.mjs');
  const before = await api('/api/export');
  const ffeBefore = before.sessions.filter((s) => String(s.session_key).startsWith('ffe_w')).length;
  const blockBefore = (await api('/api/dashboard')).attendance.counted;

  await api('/api/settings', { program: 'grind' }, 'POST');
  ok('the program can be switched to Daily Grind', (await api('/api/settings')).program === 'grind');

  // Before the program file is loaded: the rules, and how to load the file.
  ok('no program file yet: Today has no cards', (await api('/api/rx/day?program=grind')).loaded === false);
  let gplan = await api('/api/rx/plan?program=grind');
  ok('but the plan page has the rules and the rep table', gplan.loaded === false && gplan.how.length >= 8
    && gplan.weeks.length === 5 && gplan.weeks[1].days[0].reps === '3–6' && gplan.weeks[0].days[0].items.length === 0);
  ok('the app says the lists are not loaded', JSON.stringify((await api('/api/rx/lists')).loaded) === '{"grind":false,"shred":false}');
  const noSet = await rejects(() => api('/api/rx/set', { program: 'grind', week: 1, n: 1, key: 'lift_incline_bench', weight: 100, reps: 9 }, 'POST'));
  ok('and nothing can be logged without them', noSet?.status === 409 && noSet?.code === 'no_lists', noSet?.message);
  const wrong = await rejects(() => api('/api/rx/lists', { doc: JSON.stringify(before) }, 'POST'));
  ok('a backup is refused as a program file, in words', wrong?.status === 400 && /backup of your logs/.test(wrong?.message ?? ''), wrong?.message);

  const loaded = await api('/api/rx/lists', { doc: JSON.stringify(FIXTURE) }, 'POST');
  ok('the program file loads both programs', loaded.ok && loaded.names.join() === 'Daily Grind,Shortcut to Shred' && loaded.loaded.grind && loaded.loaded.shred);
  gplan = await api('/api/rx/plan?program=grind');
  ok('now the plan page has five weeks of five workouts, written out', gplan.loaded && gplan.weeks.every((w) => w.days.length === 5 && w.days[0].items.length === 12));
  const splan = await api('/api/rx/plan?program=shred');
  ok('and Shred has six weeks of six days', splan.loaded && splan.weeks.length === 6 && splan.weeks.every((w) => w.days.length === 6));

  const D = '2027-09-06';
  let day = await api(`/api/rx/day?program=grind&date=${D}`);
  ok('Daily Grind opens on week 1, workout 1', day.loaded && day.label === 'Week 1 · Workout 1' && day.slots.length === 12, day.label);
  const press = 'lift_incline_bench';
  let r = await api('/api/rx/set', { program: 'grind', week: 1, n: 1, date: D, key: press, weight: 185, reps: 9 }, 'POST');
  ok('a set logs and answers', r.ok && /Keep 185 lb/.test(r.reply), r.reply);
  r = await api('/api/rx/set', { program: 'grind', week: 1, n: 1, date: D, key: press, weight: 1850, reps: 8 }, 'POST');
  day = await api(`/api/rx/day?program=grind&date=${D}`);
  const typo = day.slots[0].logged.at(-1);
  ok('a typo is on the card', typo.weight === 1850 && day.slots[0].weight === 1850);
  await api('/api/rx/set/edit', { id: typo.id, weight: 185 }, 'POST');
  day = await api(`/api/rx/day?program=grind&date=${D}`);
  ok('and can be fixed', day.slots[0].logged.at(-1).weight === 185 && day.slots[0].weight === 185);

  const end = await api('/api/rx/end', { program: 'grind', week: 1, n: 1, date: D }, 'POST');
  ok('finishing gives a line per lift', end.decisions.length === 1 && end.decisions[0].rule === 'HOLD', end.decisions[0]?.reason);
  let dump = await api('/api/export');
  ok('the weight is remembered for those reps', dump.states.some((s) => s.exercise_key === 'lift_incline_bench@8-10' && s.working_weight === 185));
  ok('the workout is marked done', dump.sessions.some((s) => s.session_key === 'grind_1_1' && s.status === 'done'));

  // Fixing a set in a finished workout decides it again.
  day = await api(`/api/rx/day?program=grind&date=${D}&week=1&n=1`);
  const fixed = await api('/api/rx/set/edit', { id: day.slots[0].logged[0].id, reps: 14 }, 'POST');
  dump = await api('/api/export');
  ok('fixing a finished workout works its weights out again', fixed.redecided === true
    && dump.states.find((s) => s.exercise_key === 'lift_incline_bench@8-10').working_weight > 185);
  const more = await api('/api/rx/set', { program: 'grind', week: 1, n: 1, date: D, key: 'lift_deadlift', weight: 135, reps: 9 }, 'POST');
  ok('adding a set to a finished workout decides it again too', more.redecided === true
    && (await api('/api/export')).states.some((s) => s.exercise_key === 'lift_deadlift@8-10'));
  day = await api(`/api/rx/day?program=grind&date=${D}&week=1&n=1`);
  const gone = await api('/api/rx/set/edit', { id: day.slots.find((s) => s.key === 'lift_deadlift').logged[0].id, remove: true }, 'POST');
  ok('a set can be deleted', gone.removed === true);

  // The next day, and the next week's estimate.
  day = await api('/api/rx/day?program=grind&date=2027-09-07');
  ok('the schedule moves on', day.label === 'Week 1 · Workout 2' && day.head.reps === '18–20');
  day = await api('/api/rx/day?program=grind&date=2027-09-13&week=2&n=1');
  ok('next week\'s press is an estimate, with its drop', day.slots[0].basis === 'est' && day.slots[0].lastSet?.kind === 'drop',
    `${day.slots[0].weight} ${day.slots[0].lastSet?.short}`);

  // The same lift, the other program.
  const shred = await api('/api/rx/day?program=shred&date=2027-09-13');
  ok('Shred opens on week 1, day 1 and knows the press from Daily Grind',
    shred.label === 'Week 1 · Day 1' && shred.slots[0].key === press && shred.slots[0].weight != null, `${shred.slots[0].weight} ${shred.slots[0].basis}`);

  // Can't do this.
  const S = '2027-09-14';
  const list = await api(`/api/rx/swaps?program=shred&week=1&n=1&date=${S}&slot=${press}`);
  ok('the swap list offers dumbbells first', list.options[0].key === 'lift_incline_db_press' && list.options[0].basis === 'calc', list.options[0].short);
  await api('/api/rx/swap', { program: 'shred', week: 1, n: 1, date: S, slot: press, action: 'swap', optionKey: 'lift_incline_db_press' }, 'POST');
  let card = (await api(`/api/rx/day?program=shred&date=${S}&week=1&n=1`)).slots[0];
  ok('the card changes for today', card.key === 'lift_incline_db_press' && card.plannedKey === press && card.swap?.instead === 'Incline bench press');
  await api('/api/rx/swap', { program: 'shred', week: 1, n: 1, date: S, slot: press, action: 'undo' }, 'POST');
  await api('/api/rx/swap', { program: 'shred', week: 1, n: 1, date: S, slot: press, action: 'other', name: 'Floor press' }, 'POST');
  card = (await api(`/api/rx/day?program=shred&date=${S}&week=1&n=1`)).slots[0];
  ok('something else takes the slot', card.name === 'Floor press' && card.swap.other === true);
  await api('/api/rx/set', { program: 'shred', week: 1, n: 1, date: S, key: card.key, weight: 150, reps: 10 }, 'POST');
  const stuck = await rejects(() => api('/api/rx/swap', { program: 'shred', week: 1, n: 1, date: S, slot: press, action: 'undo' }, 'POST'));
  ok('with a set on it, it stays', stuck?.status === 409, stuck?.message);
  await api('/api/rx/swap', { program: 'shred', week: 1, n: 1, date: S, slot: 'lift_dips', action: 'later' }, 'POST');
  ok('do it later moves the card to the end',
    (await api(`/api/rx/day?program=shred&date=${S}&week=1&n=1`)).slots.at(-1).key === 'lift_dips');

  const pr = await api('/api/rx/progress?program=grind&date=2027-09-14');
  ok('progress says where the program stands', pr.loaded && pr.doneCount === 1 && pr.total === 25 && pr.nextLabel === 'Week 1 · Workout 2');
  ok('and what was done last on a lift', pr.sections[0].lifts[0].last?.includes('185 lb'), pr.sections[0].lifts[0].last);

  // Nothing here touched the other two programs.
  dump = await api('/api/export');
  ok('Full, Fast, Extended keeps every workout', dump.sessions.filter((s) => String(s.session_key).startsWith('ffe_w')).length === ffeBefore);
  ok('the 8-week block does not count these workouts', (await api('/api/dashboard')).attendance.counted === blockBefore);
  const bday = await api('/api/day?date=2027-09-06');
  ok('and still serves its own day', !!bday.session?.key);

  // Starting the block over keeps both new programs' logs, and the lists.
  const rxSessions = dump.sessions.filter((s) => /^(grind|shred)_/.test(s.session_key)).length;
  const rxStates = dump.states.filter((s) => /^lift_/.test(s.exercise_key)).length;
  await api('/api/block', { startDate: '2027-09-20' }, 'POST');
  dump = await api('/api/export');
  ok('starting a block keeps Daily Grind and Shred workouts',
    rxSessions > 0 && dump.sessions.filter((s) => /^(grind|shred)_/.test(s.session_key)).length === rxSessions);
  ok('and their remembered weights', rxStates > 0 && dump.states.filter((s) => /^lift_/.test(s.exercise_key)).length === rxStates);
  ok('and today\'s changes', dump.custom.some((c) => c.session_key === 'shred_1_1' && c.kind === 'other'));
  ok('and the loaded program file', (await api('/api/rx/lists')).loaded.grind === true);

  // The lists travel with a backup, and an older backup does not wipe them.
  ok('a backup carries the lists', dump.programs?.grind?.workouts?.length === 5 && dump.programs?.shred?.days?.length === 36);
  const old = structuredClone(dump);
  delete old.programs;
  await api('/api/import', { doc: old });
  ok('restoring a backup made before program files keeps the lists on the device', (await api('/api/rx/lists')).loaded.shred === true);
  await api('/api/import', { doc: { ...structuredClone(dump), programs: {} } });
  ok('a backup that says there are none is believed', (await api('/api/rx/lists')).loaded.grind === false);
  await api('/api/import', { doc: dump });
  ok('and the full backup brings them back', (await api('/api/rx/day?program=grind&date=2027-09-21')).loaded === true);

  await api('/api/settings', { program: 'ffe' }, 'POST');
}
console.log(process.exitCode ? '\nFAILURES above (Daily Grind, Shred).' : 'Daily Grind and Shred checks passed too.');
