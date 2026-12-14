// Warm-up sets, previous-session numbers, and per-lift progress.
//
// The warm-up assertions are the important ones. Before set kinds existed,
// logging a light set of 5 before your working sets would read to the rules as
// "missed the bottom of the range" and quietly cost you weight the next week.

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
const { lineChart } = await import('./dist/chart.js');

let pass = 0; const fails = [];
const ok = (label, cond, extra = '') => {
  if (cond) { pass++; console.log(`PASS  ${label}${extra ? '  — ' + extra : ''}`); return; }
  fails.push(label); console.log(`FAIL  ${label}${extra ? '  — ' + extra : ''}`);
};

const set = (o) => api('/api/set', {
  painBack: 0, painHip: 0, painShoulder: 0, formClean: true, ...o,
});

console.log('--- logging: warm-ups, previous sets, progress ---\n');

await api('/api/block', { startDate: '2026-12-07', startWeight: 212, startWaist: 38.5 });
const mon = '2026-12-07';

// ------------------------------------------------------------ warm-up sets
{
  // A warm-up of 5 reps, well under the 6–10 range, before four clean top sets.
  // Before set kinds, that one set alone flipped GO UP into GO DOWN.
  const w = await set({ date: mon, exerciseKey: 'box_squat', weight: 95, reps: 5, rpe: 4, kind: 'warmup' });
  ok('a warm-up is accepted', w.ok === true);
  ok('and marked as one', w.kind === 'warmup', w.kind);
  ok('it does not consume a working set', w.setsDone === 0, `setsDone ${w.setsDone}`);
  ok('and says so rather than coaching off it', /warm-up/i.test(w.call), w.call);

  const after = await api(`/api/day?date=${mon}`);
  const sq = after.exercises.find((e) => e.key === 'box_squat');
  ok('the warm-up is in the record', sq.logged.length === 1 && sq.logged[0].kind === 'warmup');
  ok('but all four working sets are still owed', sq.setsRemaining === 4, String(sq.setsRemaining));
  ok('and it did not become the working weight', sq.weight !== 95, `${sq.weight} lb`);

  let last;
  for (let i = 0; i < 4; i++) {
    last = await set({ date: mon, exerciseKey: 'box_squat', weight: 135, reps: 10, rpe: 7 });
  }
  ok('the fourth working set closes the exercise', /done/i.test(last.call), last.call);
  ok('and the warm-up is not read back as a set', !last.call.includes('5, 10'), last.call);
  ok('four clean top sets still earn GO UP', last.call.includes('GO UP'), last.call);

  const end = await api('/api/session/end', { date: mon });
  const d = end.decisions.find((x) => x.exerciseKey === 'box_squat');
  ok('end of session agrees: GO UP', d.rule === 'GO UP', `${d.rule} ${d.from} -> ${d.to}`);
  ok('and it judged 135, not the 95 warm-up', d.from === 135, String(d.from));
}

// A warm-up that hurts is still a warning — pain is the one thing it carries.
{
  const w = await set({ date: mon, exerciseKey: 'leg_curl', weight: 40, reps: 8, rpe: 4, kind: 'warmup', painBack: 7 });
  ok('pain in a warm-up still stops the movement', w.stop === true, w.call);
}

// ------------------------------------------------- previous session numbers
{
  const next = '2026-12-14';
  const day = await api(`/api/day?date=${next}`);
  const sq = day.exercises.find((e) => e.key === 'box_squat');
  ok('this lift carries what you did last time', !!sq.previous, sq.previous?.date);
  ok('from the right session', sq.previous.date === mon, sq.previous?.date);
  ok('with every working set', sq.previous.sets.length === 4, String(sq.previous?.sets.length));
  ok('and the warm-up left out of it', !sq.previous.sets.some((s) => s.weight === 95));
  ok('the numbers are the ones lifted', sq.previous.sets[0].weight === 135 && sq.previous.sets[0].reps === 10);

  ok('the card\'s Last time box says it in one line', sq.history[0]?.line === '135 lb × 10, 10, 10, 10' && sq.history[0].date === mon, sq.history[0]?.line);
  ok('and when that was', /^Mon, Dec 7$/.test(sq.history[0].when) && sq.history[0].ago === '7 days ago', `${sq.history[0]?.when} · ${sq.history[0]?.ago}`);

  const fresh = day.exercises.find((e) => e.key === 'pallof');
  ok('a lift never done has no "last time"', fresh.previous === null && fresh.history.length === 0);
}

// ------------------------------------------------------------ progress line
{
  const next = '2026-12-14';
  for (let i = 0; i < 4; i++) {
    await set({ date: next, exerciseKey: 'box_squat', weight: 145, reps: 10, rpe: 8 });
  }
  await api('/api/session/end', { date: next });

  const { lifts } = await api('/api/progress?keys=box_squat');
  const sq = lifts[0];
  ok('the lift has a line', sq.points.length === 2, `${sq.points.length} points`);
  ok('in date order', sq.points[0].date < sq.points[1].date);
  ok('plotting the top set', sq.points[0].weight === 135 && sq.points[1].weight === 145);
  ok('with an estimated 1RM', sq.points[1].e1rm > 145, String(sq.points[1].e1rm));
  ok('records show the heaviest', sq.records.heaviest.weight === 145);
  ok('and the change since the first session', sq.records.change === 7, `${sq.records.change}%`);
  ok('no stand-ins in this run', sq.records.viaStandIn === 0);

  const svg = lineChart(sq.points, { field: 'weight' });
  ok('it draws', svg.startsWith('<svg') && svg.endsWith('</svg>'));
  ok('with a point per session', (svg.match(/<circle/g) || []).length === 2);
  ok('and no unresolved holes', !svg.includes('NaN') && !svg.includes('undefined'));
  ok('an empty history draws nothing', lineChart([]) === '');
  ok('a single session still draws', lineChart([sq.points[0]]).includes('<circle'));
}

// ------------------------- a stand-in session joins the line it stood in for
{
  const third = '2026-12-21';
  await api('/api/session/exercise', { date: third, action: 'swap', exerciseKey: 'goblet_squat', replaces: 'box_squat' });
  const day = await api(`/api/day?date=${third}`);
  const gob = day.exercises.find((e) => e.key === 'goblet_squat');
  ok('the stand-in is prescribed from the squat thread', gob.weight > 0, `${gob.weight} lb`);
  for (let i = 0; i < 4; i++) {
    await set({ date: third, exerciseKey: 'goblet_squat', weight: gob.weight, reps: 10, rpe: 8 });
  }

  const { lifts } = await api('/api/progress?keys=box_squat');
  const sq = lifts[0];
  ok('the stand-in day is on the squat line', sq.points.length === 3, `${sq.points.length} points`);
  const standIn = sq.points[2];
  ok('and is marked as converted, not measured', !!standIn.via, standIn.via);
  ok('keeping what was actually lifted', standIn.lifted === gob.weight, String(standIn.lifted));
  ok('the records count it as a stand-in', sq.records.viaStandIn === 1);

  const svg = lineChart(sq.points);
  ok('a converted point is drawn hollow', svg.includes('fill="var(--panel)"'));
}

console.log(fails.length ? `\n${fails.length} FAILED` : `\nAll ${pass} logging checks passed.`);
if (fails.length) process.exitCode = 1;
