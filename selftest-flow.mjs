// The workout flow (app/flow.js): which step is on screen, and when.
//
// The screen itself is checked in a browser before a release. This checks the
// rules that decide what the screen shows, with a stand-in for the page: one
// open card, finished ones folded, a rest after a set, B straight after A in
// a superset, Finish when nothing is left.

// ---- a stand-in for the page -------------------------------------------
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k),
};
globalThis.window = { scrollTo() {} };
globalThis.requestAnimationFrame = (f) => f();

function el(tag, props = {}, kids = []) {
  const n = {
    tag, cls: '', text: '', on: {}, attrs: {}, kids: [], isConnected: true, checked: false, disabled: false,
    classList: { toggle(c, on) { n.flags[c] = !!on; } }, flags: {},
    setAttribute(k, v) { n.attrs[k] = String(v); },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 220, height: 220 }),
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

const { mountFlow, flowToday, resetFlow, pickNow, restSeconds, loadBox, restAfter, dialSeconds, dialSvg, savedRest, DIAL } = await import('./app/flow.js');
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

// ---- a superset: either one first, and the rest when the round is level ----
{
  const it = (id, logged, group, restSec = 45) => ({ id, logged, target: 4, done: logged >= 4, group, restSec, restWord: 'Rest · 30 to 60 seconds' });
  let items = [it('1A', 0, 's1'), it('1B', 0, 's1'), it('2A', 0, 's2'), it('2B', 0, 's2')];
  ok('lead: B picked to go first is the one on screen', pickNow(items, '1B', '1B').id === '1B');
  ok('lead: without it, A opens the round', pickNow(items, '1B').id === '1A');
  ok('lead: it only counts inside its own superset', pickNow(items, '2A', '1B').id === '2A');

  items = [it('1A', 1, 's1'), it('1B', 0, 's1')];
  ok('rest: none after A while B is a set behind', restAfter(items, items[0], pickNow(items, '1A')) === null);
  items = [it('1A', 1, 's1'), it('1B', 1, 's1')];
  ok('rest: after B, the round is level', restAfter(items, items[1], pickNow(items, '1B'))?.sec === 45);
  items = [it('1A', 0, 's1'), it('1B', 1, 's1')];
  ok('rest: B first, none after B', restAfter(items, items[1], pickNow(items, '1B')) === null);
  items = [it('1A', 1, 's1'), it('1B', 1, 's1')];
  ok('rest: B first, the rest comes after A', restAfter(items, items[0], pickNow(items, '1A'))?.sec === 45);
  items = [it('1A', 4, 's1'), it('1B', 4, 's1'), it('2A', 0, 's2'), it('2B', 0, 's2')];
  ok('rest: after the last round, before the next superset', restAfter(items, items[0], pickNow(items, '1A'))?.sec === 45);
  ok('rest: nothing left, no rest', restAfter([it('1A', 4, 's1')], it('1A', 4, 's1'), null) === null);
  const circuit = [it('x', 1, 'c', 0), it('y', 1, 'c', 0)];
  ok('rest: a circuit with no rest still has none', restAfter(circuit, circuit[1], circuit[0]) === null);
  const single = { id: 'a', logged: 1, target: 3, done: false, group: null, restSec: 90, restWord: 'Rest · about 90 seconds' };
  ok('rest: a single lift rests its own time', restAfter([single], single, single)?.sec === 90);
}

// ---- the dial -----------------------------------------------------------
ok('dial: straight up is five minutes', dialSeconds(0, -80) === 300);
ok('dial: a quarter turn is 1:15', dialSeconds(80, 0) === 75);
ok('dial: half way is 2:30', dialSeconds(0, 80) === 150);
ok('dial: three quarters is 3:45', dialSeconds(-80, 0) === 225);
ok('dial: the first click is 15 seconds', dialSeconds(Math.sin(Math.PI / 10) * 80, -Math.cos(Math.PI / 10) * 80) === 15);
ok('dial: every position is a 15-second step from 0:15 to 5:00', (() => {
  for (let d = 0; d < 360; d++) {
    const v = dialSeconds(Math.sin(d * Math.PI / 180) * 90, -Math.cos(d * Math.PI / 180) * 90);
    if (v < DIAL.min || v > DIAL.max || v % DIAL.step) return false;
  }
  return true;
})());
ok('dial: drawn with a ring, an arc and a knob', /dial-track/.test(dialSvg(75)) && /dial-arc/.test(dialSvg(75)) && /dial-knob/.test(dialSvg(75)));

// ---- the superset on screen, and the rest you set yourself --------------
{
  resetFlow(); store.clear();
  store.set(`fc-wu:${new Date().toISOString().slice(0, 10)}`, 'skip');
  const logged = { a1: 0, b1: 0, a2: 0, b2: 0 };
  let cards = [], peeks = [];
  const spec = () => ({
    id: 'grind:1:2',
    head: { label: 'Next in order', title: 'Workout 2', sub: '4 lifts' },
    picker: () => el('div'), picked: false, warmup: null,
    items: [['a1', '1A', 's1'], ['b1', '1B', 's1'], ['a2', '2A', 's2'], ['b2', '2B', 's2']].map(([id, no, g]) => ({
      id, no, title: 'Lift ' + no, short: 'Lift ' + no, line: '2 sets', done: logged[id] >= 2, logged: logged[id], target: 2,
      group: g, groupLabel: 'Superset ' + g.slice(1), restSec: 45, restWord: 'Rest · 30 to 60 seconds', lastLine: '50 lb × 10',
      card: () => { cards.push(id); return el('div', { class: 'card' }, [el('button', { text: `Log ${id}` })]); },
      peek: (ctx) => {
        peeks.push(id);
        return el('div', { class: 'card flow-peek' }, [ctx.onLead ? el('button', { text: `${ctx.leadText}: ${id}`, onclick: ctx.onLead }) : null]);
      },
    })),
    finish: null,
  });
  const draw = () => { cards = []; peeks = []; return flowToday(spec()); };
  const upNext = (root) => textOf(walk(root).filter((n) => n.cls === 'card flow-list').pop() ?? {});

  let root = draw();
  await tap(root, 'Start workout');
  ok('superset: A is open and B is folded beside it', cards.join() === 'a1' && peeks.join() === 'b1' && /Now · 1 of 4 · Superset 1/.test(textOf(root)));
  ok('superset: B is not also listed under Up next', !/Lift 1B/.test(upNext(root)) && /Lift 2A/.test(upNext(root)));
  ok('superset: B offers to go first', !!button(root, 'Do this one first: b1'));

  cards = []; peeks = [];
  await tap(root, 'Do this one first: b1');
  ok('B first: B is open, A is folded', cards.join() === 'b1' && peeks.join() === 'a1');
  logged.b1 = 1; root = draw();
  ok('B first: no rest after B, straight to A', cards.join() === 'a1' && peeks.join() === 'b1' && !walk(root).some((n) => n.cls === 'flow-dial'));
  ok('B first: B, a set ahead, has no "first" button', !button(root, 'Do this one first: b1'));
  logged.a1 = 1; root = draw();
  const dial = walk(root).find((n) => n.cls === 'flow-dial');
  ok('round level: the rest, as a dial, at the program\'s time', !!dial && cards.length === 0 && /Rest · 30 to 60 seconds/.test(textOf(root)) && /0:4[45]/.test(textOf(dial)));
  ok('rest: the next card names its partner and where it stands', /With it: Lift 1B · 1 of 2 sets done/.test(textOf(root)));
  const start = () => walk(root).find((n) => n.cls.includes('flow-rest-start'));
  ok('rest: running by itself, so no Start button', start().hidden === true && !!button(root, 'Skip'));

  // turn the dial to 1:15 and start it
  await dial.on.pointerdown({ clientX: 202, clientY: 110, pointerId: 1 });
  ok('dial turned: it stops at 1:15 and asks for Start', /1:15/.test(textOf(dial)) && start().hidden === false && start().text === 'Start 1:15' && dial.flags.setting === true);
  ok('dial turned: nothing is saved until Start', savedRest('fc-rest:grind:45') === null);
  // a drag does not jump across the top
  await dial.on.pointermove({ clientX: 110, clientY: 202, pointerId: 1 });  // round the bottom
  await dial.on.pointermove({ clientX: 18, clientY: 110, pointerId: 1 });   // up the left side
  await dial.on.pointermove({ clientX: 110, clientY: 18, pointerId: 1 });   // straight up
  await dial.on.pointermove({ clientX: 138, clientY: 22, pointerId: 1 });   // just past the top
  ok('dial dragged past the top: it stays at five minutes', start().text === 'Start 5:00');
  await dial.on.pointerup({ pointerId: 1 });
  await dial.on.pointerdown({ clientX: 202, clientY: 110, pointerId: 2 });
  await dial.on.pointerup({ pointerId: 2 });
  await tap(root, '+15 sec');
  ok('+15 sec: one click more on the dial', start().text === 'Start 1:30');
  await tap(root, '−15 sec');
  await start().on.click({});
  ok('Start: it runs from 1:15 and that is saved', savedRest('fc-rest:grind:45') === 75 && start().hidden === true && /1:1[45]/.test(textOf(dial)) && /Your rest: 1:15\./.test(textOf(root)));

  // the next rest opens at the saved time
  cards = [];
  await tap(root, 'Skip');
  logged.a1 = 2; root = draw();
  logged.b1 = 2; root = draw();
  ok('the next rest: starts at your 1:15, not the program\'s 45 seconds', /1:1[45]/.test(textOf(walk(root).find((n) => n.cls === 'flow-dial'))));
  ok('the next rest: the program\'s time is one tap away', !!button(root, 'Use the program\'s 0:45'));
  await tap(root, 'Use the program\'s 0:45');
  ok('back to the program\'s time: saved figure gone, clock at 0:45', savedRest('fc-rest:grind:45') === null && /0:4[45]/.test(textOf(walk(root).find((n) => n.cls === 'flow-dial'))));

  // a finished partner still shows, folded, with no "first" button
  await tap(root, 'Skip');
  logged.a2 = 2; logged.b2 = 1; root = draw();
  ok('one half finished: the other is open and the finished one is still shown', cards.join() === 'b2' && peeks.join() === 'a2' && !button(root, 'Do this one first: a2'));
}

resetFlow();
console.log(`\nflow: ${pass}/${pass + fail} pass`);
process.exit(fail ? 1 : 0);
