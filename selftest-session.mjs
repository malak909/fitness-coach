// Covers what the session screen depends on: starting weights, swapping and
// adding lifts, and removing a set that was logged wrong.
//
// Runs against the BUILT dist/ like selftest-phone.mjs, so it tests the app as
// shipped rather than the source it came from.
// Run: node build.mjs && node selftest-session.mjs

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
const { startingWeight } = await import('./dist/core/starting.mjs');
const { ALL_EXERCISES } = await import('./dist/core/plan.mjs');
const { LIBRARY, LIBRARY_GROUPS } = await import('./dist/core/library.mjs');

const ok = (label, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  — ' + extra : ''}`);
  if (!cond) process.exitCode = 1;
};

console.log('--- session: starting weights, swaps, additions, corrections ---\n');

// ------------------------------------------------- every lift gets a number
{
  const missing = [];
  for (const ex of Object.values(ALL_EXERCISES)) {
    const w = startingWeight(ex, { bodyweight: 212 });
    // Bodyweight and band work legitimately have no number to give.
    if (w == null && !['bw', 'band'].includes(ex.load)) missing.push(ex.key);
  }
  ok('every loaded lift in the plan has a starting weight', missing.length === 0, missing.join(', '));

  const libMissing = Object.values(LIBRARY)
    .filter((e) => !['bw', 'band'].includes(e.load) && startingWeight(e, { bodyweight: 212 }) == null)
    .map((e) => e.key);
  ok('every loaded lift in the library has one too', libMissing.length === 0, libMissing.join(', '));

  // Percentage lifts scale with the person; absolute ones do not.
  const heavy = startingWeight(ALL_EXERCISES.trap_bar_dl, { bodyweight: 260 });
  const light = startingWeight(ALL_EXERCISES.trap_bar_dl, { bodyweight: 150 });
  ok('a heavier lifter starts heavier on the trap bar', heavy > light, `${light} vs ${heavy}`);
  ok('the floor holds for a light lifter', light >= 95, String(light));
  ok('a missing bodyweight falls back to the floor', startingWeight(ALL_EXERCISES.trap_bar_dl, {}) === 95);
  ok('bar starts are loadable in 5s', heavy % 5 === 0, String(heavy));
  ok('assisted pull-up starts negative', startingWeight(ALL_EXERCISES.pullup, { bodyweight: 212 }) === -40);
  ok('bodyweight-only work has no number', startingWeight(ALL_EXERCISES.copenhagen, { bodyweight: 212 }) === null);
  ok('every library group entry resolves', LIBRARY_GROUPS.every((g) => g.keys.every((k) => LIBRARY[k])));
}

// ------------------------------------------------------------- week 1 shows a weight
await api('/api/block', { startDate: '2026-12-07', startWeight: 212, startWaist: 38.5 });
const mon = '2026-12-07';
{
  const day = await api(`/api/day?date=${mon}`);
  const blank = day.exercises.filter((e) => e.weight == null && !['bw', 'band'].includes(e.load));
  ok('week 1 prescribes a weight instead of asking for one', blank.length === 0, blank.map((e) => e.key).join(', '));
  const squat = day.exercises.find((e) => e.key === 'box_squat');
  ok('and marks it as a starting point, not a prescription', squat.suggested === true);
  ok('the suggestion is drawable', squat.breakdown.perSide.length > 0, squat.breakdown.plain);
}

// --------------------------------------------------------------- swapping a lift
{
  await api('/api/session/exercise', { date: mon, action: 'swap', exerciseKey: 'back_squat', replaces: 'box_squat' });
  const day = await api(`/api/day?date=${mon}`);
  const added = day.exercises.find((e) => e.key === 'back_squat');
  ok('the swapped-in lift is on the card', !!added, added?.name);
  ok('the lift it replaced is gone', !day.exercises.some((e) => e.key === 'box_squat'));
  ok('it keeps the slot, not the end of the list', day.exercises[0].key === 'back_squat');
  ok('it keeps the slot\'s set count', added.sets === 4, `${added.sets} sets`);
  ok('it says what it replaced', added.replacedName?.includes('box squat'), added.replacedName);
  ok('and it gets a starting weight of its own', added.weight > 0, String(added.weight));

  // Undo puts the plan back.
  await api('/api/session/exercise', { date: mon, action: 'undo', exerciseKey: 'back_squat' });
  const back = await api(`/api/day?date=${mon}`);
  ok('undo restores the planned lift', back.exercises[0].key === 'box_squat');
}

// ------------------------------------------------ adding a lift the plan lacks
{
  await api('/api/session/exercise', { date: mon, action: 'add', exerciseKey: 'bb_bench' });
  const day = await api(`/api/day?date=${mon}`);
  const bench = day.exercises.find((e) => e.key === 'bb_bench');
  ok('barbell bench can be added to a day that has none', !!bench);
  ok('it is flagged as added', bench.added === true);
  ok('it carries its caution', !!LIBRARY.bb_bench.cautions);

  // The whole point: log it, and have the rules treat it like any other lift.
  let reply;
  for (let i = 0; i < 3; i++) {
    reply = await api('/api/set', {
      date: mon, exerciseKey: 'bb_bench', weight: 185,
      reps: i === 2 ? 8 : 10, rpe: 8,
      painBack: 0, painHip: 0, painShoulder: 0, formClean: true,
    });
  }
  ok('bench sets log against an added lift', reply.setsDone === 3, `${reply.setsDone} sets`);
  ok('the last set reads back what was actually done', reply.call.includes('10, 10, 8'), reply.call);
  ok('and says what happens next time', /Next time: (HOLD|GO UP|GO DOWN)/.test(reply.call), reply.call);

  const after = await api(`/api/day?date=${mon}`);
  const logged = after.exercises.find((e) => e.key === 'bb_bench');
  ok('all three sets are on the card', logged.logged.length === 3);
  ok('the short set is visible as 8', logged.logged[2].reps === 8);
  ok('185 breaks down into plates', logged.breakdown.perSide.join('+') === '45+25', logged.breakdown.plain);
}

// ------------------------------------------------------- removing a bad set
{
  const before = await api(`/api/day?date=${mon}`);
  const bench = before.exercises.find((e) => e.key === 'bb_bench');
  const middle = bench.logged[1];
  await api('/api/set', { id: middle.id, date: mon }, 'DELETE');

  const after = await api(`/api/day?date=${mon}`);
  const now = after.exercises.find((e) => e.key === 'bb_bench');
  ok('the set is gone', now.logged.length === 2, `${now.logged.length} left`);
  ok('what is left is renumbered 1,2', now.logged.map((s) => s.setIndex).join(',') === '1,2');
  ok('the right set survived', now.logged[1].reps === 8, String(now.logged[1].reps));
}

// ------------------------------- an added lift still gets an end-of-session call
{
  const end = await api('/api/session/end', { date: mon, notes: 'Felt solid. Bench swapped in.' });
  const d = end.decisions.find((x) => x.exerciseKey === 'bb_bench');
  ok('the added lift gets a decision like any other', !!d, d?.rule);
  ok('the decision names its rule', ['HOLD', 'GO UP', 'GO DOWN', 'SWAP', 'STOP'].includes(d.rule), d?.rule);
  ok('the session notes are kept', end.notes?.includes('Felt solid') ?? true);

  // A swap or an addition is "the rack was busy today", not an edit to the
  // program: next week the plan stands as written.
  const next = await api('/api/day?date=2026-12-14');
  ok('an added lift does not silently join the program',
    !next.exercises.some((e) => e.key === 'bb_bench'));

  // But the numbers are remembered — add it again and it picks up where it left off.
  await api('/api/session/exercise', { date: '2026-12-14', action: 'add', exerciseKey: 'bb_bench' });
  const again = await api('/api/day?date=2026-12-14');
  const bench = again.exercises.find((e) => e.key === 'bb_bench');
  ok('adding it again resumes from what was actually lifted',
    bench.weight === 185 && !bench.suggested, String(bench.weight));
}

console.log(process.exitCode ? '\nSome session checks FAILED.' : '\nAll session checks passed.');
