// "The benches were busy so I did dumbbells — what matches, and did I hit it?"
//
// These assertions pin the translation between implements, the three tiers it
// can answer from, and the round trip back onto the lift being stood in for.
// A wrong number here puts the wrong weight in someone's hands.

const data = new Map();
function later(fn) { setTimeout(fn, 0); }
globalThis.indexedDB = {
  open() {
    const req = { result: null, onsuccess: null, onupgradeneeded: null, onerror: null };
    later(() => {
      req.result = {
        objectStoreNames: { contains: () => true },
        createObjectStore() {},
        transaction() {
          const t = { oncomplete: null, onerror: null, onabort: null, error: null };
          const store = {
            get(k) { const r = {}; later(() => { r.result = data.get(k); later(() => t.oncomplete?.()); }); return r; },
            put(v, k) { const r = {}; later(() => { data.set(k, v); later(() => t.oncomplete?.()); }); return r; },
            delete(k) { const r = {}; later(() => { data.delete(k); later(() => t.oncomplete?.()); }); return r; },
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
const { equivalentTarget, toReference, fromReference, learnedRatio, sameFamily, movementOf } =
  await import('./dist/core/equivalence.mjs');
const { LIBRARY } = await import('./dist/core/library.mjs');
const { ALL_EXERCISES } = await import('./dist/core/plan.mjs');

let pass = 0; const fails = [];
const ok = (label, cond, extra = '') => {
  if (cond) { pass++; console.log(`PASS  ${label}${extra ? '  — ' + extra : ''}`); return; }
  fails.push(label + (extra ? '  — ' + extra : ''));
  console.log(`FAIL  ${label}${extra ? '  — ' + extra : ''}`);
};
const near = (a, b, tol = 1) => a != null && Math.abs(a - b) <= tol;

console.log('--- equivalence: one strength number, many implements ---\n');

const bench = LIBRARY.bb_bench;
const dbBench = LIBRARY.db_flat_bench;
const machine = LIBRARY.machine_chest_press;

// ------------------------------------------------- the table tier
{
  const e = equivalentTarget({}, bench, 185, dbBench);
  ok('barbell 185 converts to dumbbells', e.weight != null, `${e.weight} each hand`);
  // Two dumbbells at 83% of the bar: 185 x 0.83 / 2 = 76.8 -> 75 on a 5 lb rack.
  ok('and lands where the ratio says', near(e.weight, 76.8, 3), String(e.weight));
  ok('it says the number is an estimate', e.basis === 'table', e.basis);
  ok('and explains the rule of thumb', /83%/.test(e.note ?? ''), e.note);
  ok('it names what hitting it is worth', e.reference === 'horizontal press', e.reference);
}

// The round trip has to come back to roughly where it started, or the thread
// drifts every time someone swaps.
for (const w of [135, 185, 225, 275]) {
  const toDb = equivalentTarget({}, bench, w, dbBench).weight;
  const back = fromReference(bench, toReference('db_flat_bench', toDb));
  ok(`${w} lb survives the round trip through dumbbells`, near(back, w, 6), `${w} -> ${toDb}s -> ${back}`);
}

// ------------------------------------------------- machines are not convertible
{
  const e = equivalentTarget({}, bench, 185, machine);
  ok('a machine gets no invented weight', e.weight === null);
  ok('and is told to match the effort', e.basis === 'effort', e.basis);
  ok('with an honest reason', /machine/i.test(e.note), e.note);
  ok('machine chest press has no conversion factor', movementOf('machine_chest_press').eq === null);
  ok('but is still the same movement family', sameFamily('bb_bench', 'machine_chest_press'));
}

// ------------------------------------------------- families
ok('bench and dumbbell bench are the same movement', sameFamily('bb_bench', 'db_flat_bench'));
ok('bench and back squat are not', !sameFamily('bb_bench', 'back_squat'));
ok('trap bar and conventional are the same movement', sameFamily('trap_bar_dl', 'conventional_dl'));
ok('a trap bar is worth slightly less than a straight bar',
  toReference('trap_bar_dl', 300) < 300, String(toReference('trap_bar_dl', 300)));
ok('a front squat is worth more than the same weight on the back',
  toReference('front_squat', 225) > 225, String(toReference('front_squat', 225)));

// Every convertible lift must round-trip through its own reference, or the
// table contradicts itself.
{
  const bad = [];
  for (const key of Object.keys({ ...ALL_EXERCISES, ...LIBRARY })) {
    const m = movementOf(key);
    if (!m || m.eq == null) continue;
    const ex = ALL_EXERCISES[key] ?? LIBRARY[key];
    const ref = toReference(key, 200);
    const back = fromReference(ex, ref);
    if (!near(back, 200, 6)) bad.push(`${key}: 200 -> ref ${ref} -> ${back}`);
  }
  ok('every convertible lift round-trips through its reference', bad.length === 0, bad.join('; '));
}

// ------------------------------------------------- the logged tier beats the table
{
  // Two sessions of each, at a matched effort: 185 on the bar, 70s on dumbbells.
  const snap = {
    sessions: [
      { date: '2026-11-02', sets: [
        { exercise_key: 'bb_bench', weight: 185, reps: 6, rpe: 8 },
        { exercise_key: 'db_flat_bench', weight: 70, reps: 8, rpe: 8 },
      ] },
      { date: '2026-11-09', sets: [
        { exercise_key: 'bb_bench', weight: 180, reps: 6, rpe: 8 },
        { exercise_key: 'db_flat_bench', weight: 65, reps: 8, rpe: 8 },
      ] },
    ],
  };
  const learned = learnedRatio(snap, 'bb_bench', 'db_flat_bench');
  ok('a ratio is learned from matched sets', learned != null, learned && `${learned.ratio.toFixed(2)}`);
  ok('and it is this lifter\'s own 185:70', near(learned.ratio, 185 / 70, 0.05), String(learned?.ratio));

  const e = equivalentTarget(snap, bench, 185, dbBench);
  ok('the learned ratio is used over the table', e.basis === 'logged', e.basis);
  ok('and gives this lifter 70s, not the generic 75', near(e.weight, 70, 2), String(e.weight));
  ok('it says the number came from their logs', /your own logs/i.test(e.confidence), e.confidence);
}

// One matched pair is not enough, and mismatched efforts are not comparable.
{
  const thin = { sessions: [{ date: '2026-11-02', sets: [
    { exercise_key: 'bb_bench', weight: 185, reps: 6, rpe: 8 },
    { exercise_key: 'db_flat_bench', weight: 70, reps: 8, rpe: 8 },
  ] }] };
  ok('one session each is not enough to learn a ratio', learnedRatio(thin, 'bb_bench', 'db_flat_bench') === null);

  const mismatched = { sessions: [
    { date: '2026-11-02', sets: [
      { exercise_key: 'bb_bench', weight: 185, reps: 6, rpe: 9.5 },
      { exercise_key: 'db_flat_bench', weight: 40, reps: 8, rpe: 6 },
    ] },
    { date: '2026-11-09', sets: [
      { exercise_key: 'bb_bench', weight: 185, reps: 6, rpe: 9.5 },
      { exercise_key: 'db_flat_bench', weight: 40, reps: 8, rpe: 6 },
    ] },
  ] };
  ok('an easy set and a brutal one are not compared',
    learnedRatio(mismatched, 'bb_bench', 'db_flat_bench') === null);
}

// ------------------------------------------- end to end, through the real app
await api('/api/block', { startDate: '2026-12-07', startWeight: 212, startWaist: 38.5 });
const mon = '2026-12-07';
{
  // Put barbell bench on Monday, work up to 185, then swap it out next week.
  await api('/api/session/exercise', { date: mon, action: 'add', exerciseKey: 'bb_bench' });
  for (let i = 0; i < 3; i++) {
    await api('/api/set', { date: mon, exerciseKey: 'bb_bench', weight: 185, reps: 6, rpe: 8,
      painBack: 0, painHip: 0, painShoulder: 0, formClean: true });
  }
  await api('/api/session/end', { date: mon });

  const next = '2026-12-14';
  await api('/api/session/exercise', { date: next, action: 'add', exerciseKey: 'bb_bench' });
  await api('/api/session/exercise', { date: next, action: 'swap', exerciseKey: 'db_flat_bench', replaces: 'bb_bench' });

  const day = await api(`/api/day?date=${next}`);
  const db = day.exercises.find((e) => e.key === 'db_flat_bench');
  ok('the stand-in is on the card', !!db);
  ok('it knows what it stands in for', db.standsIn?.key === 'bb_bench', db.standsIn?.name);
  ok('it carries where you are on that lift', db.standsIn.theirWeight === 185, String(db.standsIn?.theirWeight));
  ok('it prescribes the matching dumbbells', near(db.weight, 74, 4), `${db.weight} each hand`);
  ok('and the weight shown IS that target', db.weight === db.standsIn.weight);
  ok('barbell bench is not also on the card', !day.exercises.some((e) => e.key === 'bb_bench'));

  // Do the dumbbell work and finish: the bench thread must move.
  for (let i = 0; i < 3; i++) {
    await api('/api/set', { date: next, exerciseKey: 'db_flat_bench', weight: db.weight, reps: 12, rpe: 7,
      painBack: 0, painHip: 0, painShoulder: 0, formClean: true });
  }
  const end = await api('/api/session/end', { date: next });
  const sub = end.substitutions?.find((s) => s.instead_of.includes('bench'));
  ok('the session reports the stand-in', !!sub, sub && `${sub.did} -> ${sub.counts_as} lb`);
  ok('and says what it counted as on the bar', sub?.counts_as != null, String(sub?.counts_as));

  // The swap was for that day only.
  const later = await api('/api/day?date=2026-12-21');
  ok('next week the plan lift is back', !later.exercises.some((e) => e.key === 'db_flat_bench'));

  // And the bench thread advanced from dumbbell work.
  await api('/api/session/exercise', { date: '2026-12-21', action: 'add', exerciseKey: 'bb_bench' });
  const back = await api('/api/day?date=2026-12-21');
  const bb = back.exercises.find((e) => e.key === 'bb_bench');
  ok('the bench moved off dumbbell work', bb.weight > 185, `${bb.weight} lb`);
  ok('and is a measured number, not a suggestion', bb.suggested === false);
}

console.log(fails.length ? `\n${fails.length} FAILED` : `\nAll ${pass} equivalence checks passed.`);
if (fails.length) process.exitCode = 1;
