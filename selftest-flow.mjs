// The workout flow (app/flow.js): which step is on screen, and when.
//
// The screen itself is checked in a browser before a release. This checks the
// rules that decide what the screen shows, with a stand-in for the page: one
// open card, finished ones folded, a rest after a set, B straight after A in
// a superset, Finish when nothing is left.

// ---- a stand-in for the page -------------------------------------------
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) };
globalThis.window = { scrollTo() {} };
globalThis.requestAnimationFrame = (f) => f();

function el(tag, props = {}, kids = []) {
  const n = {
    tag, cls: '', text: '', on: {}, attrs: {}, kids: [], isConnected: true, checked: false, disabled: false,
    classList: { toggle() {} },
    addEventListener(k, f) { n.on[k] = f; },
    append(...c) { for (const x of c) if (x != null && x !== false) n.kids.push(x); },
    set innerHTML(v) { n.kids = []; n.html = v; },
    get innerHTML() { return n.html ?? ''; },
    set textContent(v) { n.text = v; },
    get textContent() { return n.text; },
  };
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.cls = v;
    else if (k === 'html') n.html = v;
    else if (k === 'text') n.text = v;
    else if (k.startsWith('on')) n.on[k.slice(2)] = v;
    else n.attrs[k] = v;
  }
  for (const c of [].concat(kids)) if (c != null && c !== false) n.kids.push(c);
  return n;
}
const walk = (n, out = []) => { if (n && typeof n === 'object') { out.push(n); for (const k of n.kids ?? []) walk(k, out); } return out; };
const textOf = (n) => walk(n).map((x) => x.text).filter(Boolean).join(' | ');
const button = (root, label) => walk(root).find((x) => x.tag === 'button' && x.text === label)
  ?? walk(root).find((x) => x.tag === 'button' && textOf(x).includes(label));
const tap = async (root, label) => {
  const b = button(root, label);
  if (!b) throw new Error(`no button "${label}" in: ${textOf(root).slice(0, 300)}`);
  await b.on.click({ currentTarget: b, target: b });
};
const collapsible = (title, body) => el('div', { class: 'card tight' }, [el('strong', { text: title }), body]);

const { mountFlow, flowToday, resetFlow, pickNow, restSeconds, loadBox } = await import('./app/flow.js');
mountFlow({ el, collapsible });

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name}${detail ? '  — ' + detail : ''}`); }
};

// ---- which one is "now" ------------------------------------------------
{
  const it = (id, logged, target, group = null) => ({ id, logged, target, done: logged >= target, group });
  let items = [it('a', 0, 2), it('b', 0, 2), it('c', 0, 2)];
  ok('nothing logged: the first one', pickNow(items, null).id === 'a');
  items = [it('a', 1, 2), it('b', 0, 2), it('c', 0, 2)];
  ok('mid-exercise: stays on it', pickNow(items, 'a').id === 'a');
  items = [it('a', 2, 2), it('b', 0, 2), it('c', 0, 2)];
  ok('finished one: the next in order', pickNow(items, 'a').id === 'b');
  ok('jumped ahead: the one that was picked', pickNow(items, 'c').id === 'c');
  items = [it('a', 2, 2), it('b', 0, 2), it('c', 2, 2)];
  ok('finished the one jumped to: back to the first unfinished', pickNow(items, 'c').id === 'b');
  ok('everything done: nothing', pickNow([it('a', 2, 2)], 'a') === null);

  // a superset: A, then B, then A again
  items = [it('1A', 0, 4, 's1'), it('1B', 0, 4, 's1'), it('2A', 0, 4, 's2'), it('2B', 0, 4, 's2')];
  ok('superset: starts on A', pickNow(items, null).id === '1A');
  items[0] = it('1A', 1, 4, 's1');
  ok('superset: after A comes B', pickNow(items, '1A').id === '1B');
  items[1] = it('1B', 1, 4, 's1');
  ok('superset: after B, A again', pickNow(items, '1B').id === '1A');
  items[0] = it('1A', 4, 4, 's1'); items[1] = it('1B', 3, 4, 's1');
  ok('superset: A finished first, B is still owed its last round', pickNow(items, '1A').id === '1B');
  items[1] = it('1B', 4, 4, 's1');
  ok('superset: both finished, on to the next pair', pickNow(items, '1B').id === '2A');

  // a circuit: one set of each, then round again
  items = [it('x', 1, 3, 'c'), it('y', 1, 3, 'c'), it('z', 0, 3, 'c')];
  ok('circuit: the one a round behind', pickNow(items, 'y').id === 'z');
}

// ---- rest times, as the plans write them -------------------------------
ok('rest "90 s"', restSeconds('90 s') === 90);
ok('rest "2 min"', restSeconds('2 min') === 120);
ok('rest "2–3 min": the lower figure', restSeconds('2–3 min') === 120);
ok('rest "60-90 s": the lower figure', restSeconds('60-90 s') === 60);
ok('rest "2 min easy between"', restSeconds('2 min easy between') === 120);
ok('rest with no number: the fallback', restSeconds('as needed') === 75 && restSeconds(null, 60) === 60);

// ---- the weight box ----------------------------------------------------
{
  const bar = loadBox({ kind: 'bar', bar: 45, perSide: [45], total: 135, plain: '45 lb bar + 45 each side = 135 lb' }, 135, 'x');
  ok('weight box: a bar is drawn, with the number and the sentence',
    /<svg/.test(walk(bar)[1]?.html ?? '') && textOf(bar).includes('135 lb') && textOf(bar).includes('each side'));
  const none = loadBox(null, null, 'Pick a weight that fails at 12–15 reps');
  ok('weight box: no weight yet says what to do', textOf(none) === 'Pick a weight that fails at 12–15 reps');
  const db = loadBox({ kind: 'db', total: 55, plain: '55 lb dumbbell in each hand' }, 55, 'x');
  ok('weight box: dumbbells have no bar drawing', !walk(db).some((n) => /<svg/.test(n.html ?? '')) && textOf(db).includes('55 lb dumbbell'));
}

// ---- the screen, step by step ------------------------------------------
{
  resetFlow(); store.clear();
  const logged = { chest: 0, back: 0, abs: 0 };
  let cards = [];        // which cards were drawn at the last paint
  let finished = 0;
  const spec = (over = {}) => ({
    id: 'test:1',
    head: { label: 'Next in order', title: 'Workout 1 of 5', sub: '3 exercises' },
    picker: () => el('div', { class: 'card tight' }, [el('button', { class: 'chip', text: '2' })]),
    picked: false,
    warmup: { title: 'Warm-up (10 min)', steps: ['Bike', 'Stretch'] },
    warmNote: null,
    items: ['chest', 'back', 'abs'].map((id, i) => ({
      id, no: i + 1, title: id[0].toUpperCase() + id.slice(1), short: id[0].toUpperCase() + id.slice(1), line: `${id} move`,
      sub: '50 lb', kit: 'Dumbbells', done: logged[id] >= 2, logged: logged[id], target: 2, group: null,
      restSec: id === 'abs' ? 0 : 60, restWord: 'Rest', lastLine: '50 lb × 13', coach: 'Same weight.', loadText: '50 lb dumbbell in each hand',
      card: () => { cards.push(id); return el('div', { class: 'card' }, [el('button', { text: `Log set ${logged[id] + 1}` })]); },
    })),
    finish: Object.values(logged).some((n) => n > 0) ? { label: 'Finish workout 1', hint: 'sets', run: async () => { finished++; } } : null,
    endExtras: [() => el('div', { text: 'Cooldown' })],
    ...over,
  });
  const draw = (over) => { cards = []; return flowToday(spec(over)); };

  let root = draw();
  ok('before: which workout, Start, and what is in it', /Next in order/.test(textOf(root)) && !!button(root, 'Start workout') && /What is in it/.test(textOf(root)));
  ok('before: no card is drawn, and the chips are tucked away', cards.length === 0 && !walk(root).some((n) => n.cls === 'chip'));
  await tap(root, 'Do a different workout');
  ok('before: "Do a different workout" shows the chips', walk(root).some((n) => n.cls === 'chip'));

  cards = [];
  await tap(root, 'Start workout');
  ok('start: the warm-up is the step on screen', /Now · Warm-up/.test(textOf(root)) && !!button(root, 'Warm-up done') && cards.length === 0);
  await tap(root, 'Warm-up done');
  ok('warm-up done: exactly one card, the first exercise', cards.join() === 'chest' && /Now · 1 of 3/.test(textOf(root)));
  ok('warm-up done: it is on the Done line', /✓ Done \| Warm-up/.test(textOf(root)));
  ok('up next: the others, by name', /Up next/.test(textOf(root)) && /Back/.test(textOf(root)) && /Abs/.test(textOf(root)));
  ok('nothing logged: no Finish yet', !button(root, 'Finish early'));

  // a set is logged: the view draws the whole screen again
  logged.chest = 1;
  root = draw();
  ok('after a set: no card, a rest, and what is next', cards.length === 0 && /Chest: set 1 logged/.test(textOf(root)) && /Next · set 2 of 2/.test(textOf(root)));
  ok('after a set: the coach line and the set are shown', /Same weight\./.test(textOf(root)) && /50 lb × 13/.test(textOf(root)));
  ok('after a set: leaving early is offered', !!button(root, 'Finish early'));
  cards = [];
  await tap(root, 'Start set 2');
  ok('Start set 2: back on the same card', cards.join() === 'chest');

  logged.chest = 2;
  root = draw();
  ok('exercise finished: says so, next is 2 of 3', /Chest is done/.test(textOf(root)) && /Next · 2 of 3/.test(textOf(root)) && !!button(root, 'Start Back'));
  ok('exercise finished: on the Done line, folded', /✓ Done \| Warm-up, Chest/.test(textOf(root)) && cards.length === 0);
  cards = [];
  await tap(root, 'Skip');
  ok('Skip the rest: on to Back', cards.join() === 'back');

  // the Done line unfolds
  cards = [];
  await tap(root, '✓ Done');
  ok('Done line: unfolds to the finished card', cards.includes('chest') && cards.includes('back'));
  await tap(root, '✓ Done');

  // jump ahead from Up next
  cards = [];
  const row = walk(root).find((n) => n.tag === 'button' && n.attrs['aria-label'] === 'Go to Abs');
  await row.on.click({ currentTarget: row });
  ok('jump: the picked one is now', cards.join() === 'abs' && /Now · 3 of 3/.test(textOf(root)));

  // no rest after this one (restSec 0): straight back to the card
  logged.abs = 1;
  root = draw();
  ok('no rest set: no clock, the card again', cards.join() === 'abs' && !/Rest/.test(textOf(root).replace('Up next', '')));
  logged.abs = 2;
  root = draw();
  ok('finished the one jumped to: back to Back', cards.join() === 'back');

  logged.back = 1; root = draw(); await tap(root, 'Start set 2');
  logged.back = 2; root = draw();
  ok('all done: no card, no rest, the button is Finish', cards.length === 0 && /That was the last one/.test(textOf(root)) && !!button(root, 'Finish workout 1') && !button(root, 'Finish early'));
  await tap(root, 'Finish workout 1');
  ok('Finish runs the program\'s own finish', finished === 1);

  // a finished workout opened again: every card, for fixing
  root = draw({ reopened: true, reopenedNote: 'Workout 1 is finished.' });
  ok('reopened: every card, the chips and the note', cards.join() === 'chest,back,abs' && /Workout 1 is finished\./.test(textOf(root)) && walk(root).some((n) => n.cls === 'chip'));

  // a fresh workout the same day: the warm-up is not asked twice
  resetFlow();
  for (const k of Object.keys(logged)) logged[k] = 0;
  root = draw();
  cards = [];
  await tap(root, 'Start workout');
  ok('same day, second workout: straight to the first exercise', cards.join() === 'chest' && !/Now · Warm-up/.test(textOf(root)));

  // skipped is not "done"
  resetFlow(); store.clear();
  root = draw();
  await tap(root, 'Start workout');
  await tap(root, 'Skip the warm-up');
  ok('a skipped warm-up is not listed as done', !/✓ Done/.test(textOf(root)));

  // sets already logged (the app was closed mid-workout): no start screen, no warm-up
  resetFlow(); store.clear();
  logged.chest = 1;
  root = draw();
  ok('reopened mid-workout: straight to the card it was on', cards.join() === 'chest' && !button(root, 'Start workout'));
}

resetFlow();
console.log(`\nflow: ${pass}/${pass + fail} pass`);
process.exit(fail ? 1 : 0);
