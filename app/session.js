// The screen you actually stand in front of between sets.
//
// The old UI was a list of accordions: to log one set you opened a card, typed
// into three boxes, tapped three 0-10 pain scales (33 buttons) and a checkbox,
// then hit Log. That is maybe twenty seconds of fiddling per set, which is the
// documented way workout logging dies - friction, not missing features.
//
// So this screen does one exercise at a time and asks for the fewest taps that
// still feed the rules engine honestly:
//   reps     a big stepper, pre-filled with the target
//   RPE      five buttons, not a number field
//   pain     one button; the 0-10 joint scales only appear if you say "some"
// A clean set is three taps. A set that hurt still collects everything
// core/progression.mjs needs to decide GO DOWN / SWAP / STOP.
//
// The weight is shown as a drawn barbell, because "135 lb" is arithmetic and
// "45 bar, one 45 each side" is an instruction.

import { loadBreakdown } from './core/progression.mjs';
import { barbellSvg, loadGlyph } from './plates.js';

const REST_KEY = 'coach.rest.deadline';

// Entry state per exercise, kept while the session is open so stepping away to
// another exercise and back does not lose what you had typed.
const drafts = new Map();

export const session = { active: false, idx: 0, lastReply: null, toTop: false };

let ctx = null;          // { el, toast, api, refresh, finish }
let restTick = null;
let wakeLock = null;

export function configure(c) { ctx = c; }

// ----------------------------------------------------------------- session mode

export function enter(day) {
  session.active = true;
  session.idx = firstUnfinished(day);
  session.toTop = true;
  session.lastReply = null;
  // A countdown that finished during some earlier session is stale news, and it
  // would otherwise sit there saying "Go" before you have lifted anything.
  if (restLeft() === 0) stopRest();
  keepScreenAwake();
}

export function leave() {
  session.active = false;
  session.lastReply = null;
  drafts.clear();
  stopRest();
  releaseScreen();
}

function firstUnfinished(day) {
  const i = day.exercises.findIndex((e) => e.setsRemaining > 0);
  return i === -1 ? 0 : i;
}

// A phone that locks every 30 seconds between sets is unusable in a gym. Best
// effort only: not every browser has this, and the WebView may refuse it.
async function keepScreenAwake() {
  try {
    if ('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen');
  } catch { /* fine - the screen just dims as usual */ }
}
function releaseScreen() {
  try { wakeLock?.release(); } catch { /* already gone */ }
  wakeLock = null;
}

// ---------------------------------------------------------------- rest timer

// Stored as a deadline, not a countdown, so backgrounding the app, locking the
// phone or the WebView being suspended cannot make the timer lie.
function startRest(seconds) {
  localStorage.setItem(REST_KEY, String(Date.now() + seconds * 1000));
}
function restLeft() {
  const at = Number(localStorage.getItem(REST_KEY) || 0);
  if (!at) return null;
  return Math.max(0, Math.round((at - Date.now()) / 1000));
}
function stopRest() {
  localStorage.removeItem(REST_KEY);
  if (restTick) { clearInterval(restTick); restTick = null; }
}
function bumpRest(delta) {
  const at = Number(localStorage.getItem(REST_KEY) || 0);
  if (at) localStorage.setItem(REST_KEY, String(Math.max(Date.now(), at + delta * 1000)));
}
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

// --------------------------------------------------------------------- render

export function renderSession(day) {
  const { el } = ctx;
  const ex = day.exercises[session.idx];
  if (!ex) return el('div', { class: 'card', text: 'Nothing programmed for today.' });

  const wrap = el('div', { class: 'sess' });
  wrap.append(sessionHeader(day, ex));
  wrap.append(loadPanel(day, ex));
  wrap.append(entryPanel(day, ex));
  wrap.append(changePanel(day, ex));
  wrap.append(navPanel(day, ex));
  // What the coach said and the rest clock ride together in one sticky footer.
  // Both belong to the set you just finished, and putting them in the flow put
  // them below the fold — which is useless for the one thing you need to read
  // right after logging.
  wrap.append(footerBar());
  return wrap;
}

function footerBar() {
  const { el } = ctx;
  const left = restLeft();
  const r = session.lastReply;
  if (!r && left == null) return el('div', { hidden: true });

  const bar = el('div', { class: 'footer-bar' });
  if (r) bar.append(replyPanel(r));
  if (left != null) bar.append(restRow(left));
  return bar;
}

function sessionHeader(day, ex) {
  const { el } = ctx;
  const total = day.exercises.length;
  const doneSets = day.exercises.reduce(
    (a, e) => a + e.logged.filter((s) => s.kind !== 'warmup').length, 0);
  const allSets = day.exercises.reduce((a, e) => a + e.sets, 0);
  const pct = allSets ? Math.round((doneSets / allSets) * 100) : 0;

  return el('div', { class: 'sess-head' }, [
    el('div', { class: 'sess-head-row' }, [
      el('button', {
        class: 'icon-btn', title: 'Back to today', 'aria-label': 'Back to today',
        text: '‹', onclick: () => { leave(); ctx.refresh(); },
      }),
      // The session name is already in the title bar above; this line carries
      // position instead. The dots below show progress, so a progress bar here
      // only added a second blue bar that looked like the same thing.
      el('div', { class: 'sess-where' }, [
        el('strong', { text: `Exercise ${session.idx + 1} of ${total}` }),
        el('span', { class: 'muted', text: ` · ${doneSets}/${allSets} sets · ${pct}%` }),
      ]),
      el('button', { class: 'btn ghost sm', text: 'Finish', onclick: () => openFinish(day) }),
    ]),
    el('div', { class: 'sess-dots' }, day.exercises.map((e, i) => el('button', {
      class: 'dot' + (e.setsRemaining === 0 ? ' done' : '') + (i === session.idx ? ' here' : ''),
      title: e.name, 'aria-label': e.name,
      onclick: () => { session.idx = i; session.toTop = true; ctx.refresh(); },
    }))),
  ]);
}

// The weight, as a thing you can act on.
function loadPanel(day, ex) {
  const { el } = ctx;
  const d = draftFor(ex);
  const panel = el('div', { class: 'load-panel' });

  const redraw = () => {
    panel.replaceChildren(...loadPanelBody(day, ex, d, redraw));
  };
  redraw();
  return panel;
}

function loadPanelBody(day, ex, d, redraw) {
  const { el } = ctx;
  const out = [];
  const setNo = ex.logged.length + 1;

  out.push(el('div', { class: 'ex-title' }, [
    el('h2', { text: ex.name }),
    el('div', { class: 'ex-sub' }, [
      ex.main ? el('span', { class: 'pill accent', text: 'main lift' }) : null,
      el('span', {
        class: 'pill' + (ex.setsRemaining === 0 ? ' ok' : ''),
        text: ex.setsRemaining === 0 ? 'all sets done' : `set ${setNo} of ${ex.sets}`,
      }),
      ex.deloaded ? el('span', { class: 'pill', text: 'deload' }) : null,
      ex.replacedName ? el('span', { class: 'pill warn', text: `swapped for ${ex.replacedName}` }) : null,
      ex.added ? el('span', { class: 'pill warn', text: 'added' }) : null,
    ]),
  ]));

  // Weight, adjustable. Week 1 is calibration and any week can need a change
  // mid-session, so this is a control, not a label.
  //
  // Stepping starts from the empty bar rather than from zero, so the first tap
  // on a barbell lift lands on a weight that exists.
  const bar = ex.breakdown?.bar ?? undefined;
  const bd = loadBreakdown({ load: ex.load, barWeight: bar }, d.weight);
  const floor = ex.load === 'bar' ? (bar ?? 45) : 0;
  const adjustable = ex.load !== 'band' && !(ex.load === 'bw' && d.weight == null);

  out.push(el('div', { class: 'weight-row' }, [
    adjustable ? el('button', {
      class: 'step-btn', text: '−', 'aria-label': 'Less weight',
      onclick: () => {
        d.weight = Math.max(floor, (d.weight == null ? floor : Number(d.weight)) - ex.step);
        redraw();
      },
    }) : null,
    el('div', { class: 'weight-main' }, [
      // Tappable to type: week 1 is calibration and the steppers alone would mean
      // thirteen taps to reach 135 from nothing.
      d.editing === 'weight'
        ? numberInput(d.weight, {
            step: ex.step, cls: 'num-input big', label: 'Weight in pounds',
            onDone: (v) => { if (v != null) d.weight = Math.max(0, v); d.editing = null; redraw(); },
          })
        : el('button', {
            class: 'weight-num', title: 'Tap to type the weight',
            onclick: () => { d.editing = 'weight'; redraw(); },
          }, [
            el('span', { text: bd.total == null ? '—' : fmt(bd.total) }),
            el('span', { class: 'unit', text: ' lb' }),
          ]),
      bd.exact === false && bd.weight != null
        ? el('div', { class: 'small warn-text', text: `closest the plates reach to ${fmt(bd.weight)}` })
        : null,
      d.weight == null
        ? el('div', { class: 'small muted', text: 'Tap to set your working weight' })
        // A starting suggestion is not a prescription, and saying so is the
        // difference between "the app was wrong" and "the first guess was light".
        : (ex.suggested && !ex.logged.length && Number(d.weight) === Number(ex.weight)
            ? el('div', { class: 'small muted', text: 'starting point — change it if it is wrong' })
            : null),
    ]),
    adjustable ? el('button', {
      class: 'step-btn', text: '+', 'aria-label': 'More weight',
      onclick: () => {
        d.weight = d.weight == null ? floor : Number(d.weight) + ex.step;
        redraw();
      },
    }) : null,
  ]));

  // The picture. This is the part the old screen was missing.
  if (bd.kind === 'bar') {
    out.push(el('div', { class: 'barbell-wrap', html: barbellSvg(bd.perSide, { bar: bd.bar }) }));
  } else {
    const glyph = loadGlyph(bd.kind);
    if (glyph) out.push(el('div', { class: 'glyph-wrap', html: glyph }));
  }

  out.push(el('p', { class: 'load-plain', text: bd.plain }));

  // Targets and what the rules said last time.
  const repUnit = ex.unit === 'reps' ? 'reps' : ex.unit === 's' ? 'seconds' : 'metres';
  out.push(el('div', { class: 'target-row' }, [
    el('div', {}, [
      el('span', { class: 'lbl', text: 'Target' }),
      el('span', { text: `${ex.repTarget} ${repUnit}${ex.perSide ? ' each side' : ''} @ RPE ${day.targetRpe}` }),
    ]),
    ex.lastDecision ? el('div', {}, [
      el('span', { class: 'lbl', text: 'Last session' }),
      el('span', { class: 'pill ' + ruleClass(ex.lastDecision), text: ex.lastDecision }),
    ]) : null,
  ]));

  if (ex.notes) out.push(el('p', { class: 'small muted', text: ex.notes }));

  if (ex.standsIn) out.push(standsInPanel(ex, ex.standsIn));
  out.push(setRows(ex, day));

  return out.filter(Boolean);
}

/**
 * The answer to "the benches were busy, what gets me the same thing?"
 *
 * Shows the lift being stood in for, where you are on it, what that works out
 * to here, and — always — where the number came from. A ratio measured from
 * your own logs and one copied off a chart are not the same claim, and the
 * screen should not present them as if they were.
 */
function standsInPanel(ex, s) {
  const { el } = ctx;
  const unit = ex.perSide || ex.load === 'db' ? ' each hand' : '';

  return el('div', { class: 'standsin ' + s.basis }, [
    el('div', { class: 'si-head' }, [
      el('span', { class: 'lbl', text: 'Standing in for' }),
      el('strong', { text: s.name }),
      s.theirCall ? el('span', { class: 'muted small', text: ` · ${s.theirCall}` }) : null,
    ]),

    s.weight != null
      ? el('div', { class: 'si-goal' }, [
          el('div', { class: 'si-target' }, [
            el('span', { class: 'lbl', text: 'Your goal here' }),
            el('strong', { text: `${fmt(s.weight)} lb${unit} × ${ex.repTarget}` }),
          ]),
          el('div', { class: 'si-basis', text: s.confidence }),
          s.note ? el('p', { class: 'small muted', text: s.note }) : null,
          el('p', { class: 'si-pay', text: `Hit that and it counts as ${fmt(s.theirWeight)} lb on ${s.name.toLowerCase()}.` }),
        ])
      : el('div', { class: 'si-goal' }, [
          el('div', { class: 'si-target' }, [
            el('span', { class: 'lbl', text: 'Your goal here' }),
            el('strong', { text: `${ex.repTarget} reps at the same effort` }),
          ]),
          el('div', { class: 'si-basis', text: s.confidence }),
          s.note ? el('p', { class: 'small muted', text: s.note }) : null,
        ]),
  ]);
}

/**
 * The sets as rows you fill in, which is the whole point.
 *
 * "3 x 10 at 185, but the third was only 8" has to be a thing you can see, not
 * a counter that says "set 3 of 3". Every planned set gets a row: done rows
 * show what you actually lifted and whether it hit the target, the next one is
 * the live row, and the rest are still to come.
 */
function setRows(ex, day) {
  const { el } = ctx;
  const rows = el('div', { class: 'setrows' });

  const warmups = ex.logged.filter((s) => s.kind === 'warmup');
  const working = ex.logged.filter((s) => s.kind !== 'warmup');
  const planned = Math.max(ex.sets, working.length);
  const prev = ex.previous?.sets ?? [];

  rows.append(el('div', { class: 'setrows-head' }, [
    el('span', { text: 'Sets' }),
    el('span', { class: 'muted', text: `target ${ex.repTarget} @ RPE ${day.targetRpe}` }),
  ]));

  // Warm-ups sit above the working sets, unnumbered, visibly out of the count —
  // they are part of the record but not of the judgement.
  for (const w of warmups) {
    rows.append(el('div', { class: 'setrow warmup' }, [
      el('span', { class: 'sr-i', text: '·' }),
      el('span', { class: 'sr-main' }, [
        el('span', { class: 'sr-did', text: `${fmt(w.weight)} lb × ${w.reps}` }),
        el('span', { class: 'sr-note', text: 'warm-up — not counted' }),
      ]),
      el('button', {
        class: 'sr-undo', title: 'Delete this warm-up', 'aria-label': 'Delete this warm-up', text: '×',
        onclick: () => removeSet(day, ex, w),
      }),
    ]));
  }

  for (let i = 1; i <= planned; i++) {
    const done = working[i - 1];
    const isNext = !done && i === working.length + 1;
    // Last time's matching set, so the comparison is in front of you mid-set
    // rather than in a chart afterwards.
    const was = prev[i - 1];
    const lastText = was ? `last ${fmt(was.weight)}×${was.reps}${was.rpe != null ? ` @${was.rpe}` : ''}` : '';

    if (done) {
      const v = verdict(done.reps, ex);
      const beat = was?.reps != null && done.reps != null && done.weight != null && was.weight != null
        && (done.weight > was.weight || (done.weight === was.weight && done.reps > was.reps));
      rows.append(el('div', { class: 'setrow done ' + v.cls }, [
        el('span', { class: 'sr-i', text: String(i) }),
        el('span', { class: 'sr-main' }, [
          el('span', { class: 'sr-did' }, [
            `${fmt(done.weight)} lb × ${done.reps}`,
            beat ? el('span', { class: 'sr-beat', title: 'Beat last time', text: '▲' }) : null,
          ]),
          el('span', { class: 'sr-note', text: [v.label, lastText].filter(Boolean).join(' · ') }),
        ]),
        el('span', { class: 'sr-rpe', text: done.rpe != null ? `RPE ${done.rpe}` : '' }),
        done.pain >= 4 ? el('span', { class: 'pill warn', text: `pain ${done.pain}` }) : null,
        // Logging the wrong number and being stuck with it is how a log stops
        // matching reality, and the rules read this log to pick your next weight.
        el('button', {
          class: 'sr-undo', title: `Delete set ${i}`, 'aria-label': `Delete set ${i}`, text: '×',
          onclick: () => removeSet(day, ex, done),
        }),
      ]));
    } else {
      rows.append(el('div', { class: 'setrow' + (isNext ? ' next' : ' todo') }, [
        el('span', { class: 'sr-i', text: String(i) }),
        el('span', { class: 'sr-main' }, [
          el('span', { class: 'sr-did', text: `${ex.repTarget} ${ex.unit === 'reps' ? 'reps' : ex.unit}` }),
          el('span', { class: 'sr-note', text: [isNext ? 'up next' : 'to do', lastText].filter(Boolean).join(' · ') }),
        ]),
      ]));
    }
  }

  if (ex.previous) {
    rows.append(el('p', { class: 'small muted prev-when', text: `"last" is ${ex.previous.date}.` }));
  }
  return rows;
}

/** How a logged set landed against the range the rules actually care about. */
function verdict(reps, ex) {
  if (reps == null) return { cls: '', label: '' };
  if (ex.repHigh != null && reps >= ex.repHigh) return { cls: 'top', label: 'top of range' };
  if (ex.repLow != null && reps < ex.repLow) {
    const short = ex.repLow - reps;
    return { cls: 'short', label: `${short} short of ${ex.repLow}` };
  }
  return { cls: 'ok', label: 'in range' };
}

async function removeSet(day, ex, set) {
  try {
    await ctx.api('/api/set', { id: set.id, date: day.date }, 'DELETE');
    session.lastReply = null;
    await ctx.refresh();
    ctx.toast(`Set removed from ${ex.name}.`);
  } catch (e) {
    ctx.toast(e.message, 'stop');
  }
}

// Three taps for a clean set.
function entryPanel(day, ex) {
  const { el } = ctx;
  const d = draftFor(ex);
  const panel = el('div', { class: 'entry' });

  const redraw = () => panel.replaceChildren(...entryBody(day, ex, d, redraw));
  redraw();
  return panel;
}

function entryBody(day, ex, d, redraw) {
  const { el } = ctx;
  const out = [];
  const repUnit = ex.unit === 'reps' ? 'Reps' : ex.unit === 's' ? 'Seconds' : 'Metres';

  // Reps: pre-filled, but always labelled with where the number came from, so a
  // pre-fill can never be mistaken for something you actually did. After a set
  // it carries your last one forward — that beats the target as a guess — and
  // says so rather than still claiming to be the target.
  // Warm-up or working. This is not cosmetic: a light set of 5 reads to the
  // rules as "missed the bottom of the range" and would cost you weight next
  // week, so warm-ups have to be marked before they are logged.
  out.push(el('div', { class: 'chips kind-row' }, [
    el('button', {
      class: 'chip wide' + (d.kind !== 'warmup' ? ' sel' : ''), text: 'Working set',
      onclick: () => { d.kind = 'working'; redraw(); },
    }),
    el('button', {
      class: 'chip wide' + (d.kind === 'warmup' ? ' sel warn' : ''), text: 'Warm-up',
      onclick: () => { d.kind = 'warmup'; redraw(); },
    }),
  ]));

  const repSource = d.repsTouched
    ? 'yours'
    : ex.logged.length ? 'same as your last set' : 'target — change if different';

  out.push(el('div', { class: 'entry-block' }, [
    el('div', { class: 'entry-lbl' }, [
      el('span', { text: repUnit }),
      el('span', { class: 'muted small', text: repSource }),
    ]),
    el('div', { class: 'rep-row' }, [
      el('button', {
        class: 'step-btn', text: '−', 'aria-label': 'Fewer reps',
        onclick: () => { d.reps = Math.max(0, d.reps - 1); d.repsTouched = true; redraw(); },
      }),
      d.editing === 'reps'
        ? numberInput(d.reps, {
            step: 1, cls: 'num-input', label: `${repUnit} completed`,
            onDone: (v) => {
              if (v != null) { d.reps = Math.max(0, Math.round(v)); d.repsTouched = true; }
              d.editing = null; redraw();
            },
          })
        : el('button', {
            class: 'rep-num' + (d.repsTouched ? ' touched' : ''), text: String(d.reps),
            title: 'Tap to type',
            onclick: () => { d.editing = 'reps'; redraw(); },
          }),
      el('button', {
        class: 'step-btn', text: '+', 'aria-label': 'More reps',
        onclick: () => { d.reps += 1; d.repsTouched = true; redraw(); },
      }),
    ]),
  ]));

  // RPE as buttons. A numeric keypad for "how hard was that" is a tax.
  out.push(el('div', { class: 'entry-block' }, [
    el('div', { class: 'entry-lbl' }, [
      el('span', { text: 'How hard?' }),
      el('span', { class: 'muted small', text: rpeHint(d.rpe) }),
    ]),
    el('div', { class: 'chips' }, [6, 7, 8, 9, 10].map((n) => el('button', {
      class: 'chip' + (d.rpe === n ? ' sel' : '') + (n >= 9 ? ' hard' : ''),
      text: String(n),
      onclick: () => { d.rpe = d.rpe === n ? null : n; redraw(); },
    }))),
  ]));

  // Pain: one tap in the common case. The full scales appear only when needed,
  // which is what keeps the honest answer cheap to give.
  out.push(el('div', { class: 'entry-block' }, [
    el('div', { class: 'entry-lbl' }, [el('span', { text: 'Any pain?' })]),
    el('div', { class: 'chips' }, [
      el('button', {
        class: 'chip wide' + (!d.hurt ? ' sel ok' : ''), text: 'None',
        onclick: () => { d.hurt = false; d.back = 0; d.hip = 0; d.shoulder = 0; redraw(); },
      }),
      el('button', {
        class: 'chip wide' + (d.hurt ? ' sel warn' : ''), text: 'Some',
        onclick: () => { d.hurt = true; redraw(); },
      }),
    ]),
  ]));

  if (d.hurt) {
    for (const [k, label] of [['back', 'Lower back'], ['hip', 'Hips'], ['shoulder', 'Shoulder']]) {
      out.push(el('div', { class: 'pain-block' }, [
        el('div', { class: 'entry-lbl' }, [
          el('span', { text: label }),
          el('span', { class: 'pill ' + painClass(d[k]), text: String(d[k]) }),
        ]),
        el('div', { class: 'scale' }, range(0, 10).map((n) => el('button', {
          class: (d[k] === n ? 'sel ' : '') + (n >= 6 ? 'stop' : n >= 4 ? 'warn' : ''),
          text: String(n),
          onclick: () => {
            d[k] = n; redraw();
            if (n >= 6) ctx.toast('Pain 6+: stop this movement and get it looked at.', 'stop');
            else if (n >= 4) ctx.toast('Pain 4–5: drop the load or the range, or swap it out.', 'warn');
          },
        }))),
      ]));
    }
  }

  // Form, one tap, default held.
  out.push(el('div', { class: 'chips form-row' }, [
    el('button', {
      class: 'chip wide' + (d.form ? ' sel ok' : ''), text: 'Form held',
      onclick: () => { d.form = true; redraw(); },
    }),
    el('button', {
      class: 'chip wide' + (!d.form ? ' sel warn' : ''), text: 'Form broke',
      onclick: () => { d.form = false; redraw(); },
    }),
  ]));

  const workingDone = ex.logged.filter((s) => s.kind !== 'warmup').length;
  out.push(el('button', {
    class: 'btn primary huge',
    text: d.kind === 'warmup' ? 'Log warm-up'
      : ex.setsRemaining === 0 ? 'Log an extra set' : `Log set ${workingDone + 1}`,
    onclick: (ev) => logSet(ev.currentTarget, day, ex, d),
  }));

  return out;
}

async function logSet(button, day, ex, d) {
  button.disabled = true;
  try {
    const res = await ctx.api('/api/set', {
      date: day.date,
      exerciseKey: ex.key,
      weight: d.weight == null || d.weight === '' ? null : d.weight,
      reps: d.reps,
      rpe: d.rpe,
      painBack: d.back, painHip: d.hip, painShoulder: d.shoulder,
      formClean: d.form,
      kind: d.kind,
    });

    session.lastReply = {
      call: res.call, cue: res.cue ?? null, stop: !!res.stop,
      set: `${fmt(d.weight)} × ${d.reps}`, exercise: ex.name,
    };

    // Rest starts from the confirmed set, not from opening the screen. A warm-up
    // does not earn a working-set rest; you are warming up, not recovering.
    if (!res.stop && d.kind !== 'warmup') startRest(ex.restSeconds);

    // Keep the weight (likely the same next set), clear what must be re-answered.
    d.repsTouched = false;
    d.rpe = null;
    // Warm-up is a per-set choice, never a mode you can get stuck in.
    d.kind = 'working';

    const wasLast = ex.setsRemaining <= 1;
    await ctx.refresh();
    if (res.stop) ctx.toast(res.call, 'stop');
    else if (wasLast) ctx.toast(`${ex.name} done.`, 'ok');
  } catch (e) {
    ctx.toast(e.message, 'stop');
    button.disabled = false;
  }
}

// The coach talking back, right where you just logged.
function replyPanel(r) {
  const { el } = ctx;
  return el('div', { class: 'reply ' + (r.stop ? 'stop' : 'ok') }, [
    el('div', { class: 'reply-set', text: `${r.exercise} · ${r.set}` }),
    el('div', { class: 'reply-call', text: r.call }),
    r.cue ? el('div', { class: 'reply-cue', text: r.cue }) : null,
  ]);
}

// Change what is on the card: the rack is taken, the shoulder is complaining,
// or you want to bench today. Any of those beats not logging at all.
function changePanel(day, ex) {
  const { el } = ctx;
  return el('div', { class: 'change-row' }, [
    el('button', {
      class: 'btn ghost sm', text: 'Swap this lift',
      onclick: () => openPicker(day, { action: 'swap', replaces: ex.key, title: `Swap out ${ex.name}` }),
    }),
    el('button', {
      class: 'btn ghost sm', text: 'Add a lift',
      onclick: () => openPicker(day, { action: 'add', title: 'Add a lift to today' }),
    }),
    ex.replacedName || ex.added
      ? el('button', {
          class: 'btn ghost sm', text: 'Undo',
          title: ex.replacedName ? `Put ${ex.replacedName} back` : 'Remove this lift',
          onclick: () => applyChange(day, { action: 'undo', exerciseKey: ex.key }),
        })
      : null,
  ].filter(Boolean));
}

async function openPicker(day, { action, replaces, title }) {
  const { el } = ctx;
  let cat;
  try {
    // Asking "for" the lift being replaced puts the same-movement options
    // first — the ones where an equivalent weight can actually be worked out.
    cat = await ctx.api(`/api/library${replaces ? `?for=${encodeURIComponent(replaces)}` : ''}`);
  } catch (e) {
    return ctx.toast(e.message, 'stop');
  }

  const sheet = el('div', { class: 'sheet-wrap', onclick: (e) => { if (e.target === sheet) sheet.remove(); } });
  const body = el('div', { class: 'sheet' });

  body.append(el('div', { class: 'sheet-head' }, [
    el('strong', { text: title }),
    el('button', { class: 'icon-btn', text: '×', 'aria-label': 'Close', onclick: () => sheet.remove() }),
  ]));

  for (const g of cat.groups) {
    body.append(el('h3', { class: 'sheet-group' + (g.convertible ? ' convertible' : ''), text: g.label }));
    if (g.convertible) {
      body.append(el('p', { class: 'small muted sheet-hint', text: 'These train the same thing, so the app can tell you the weight that matches where you are.' }));
    }
    for (const key of g.keys) {
      const def = cat.library[key];
      if (!def) continue;
      const already = day.exercises.some((e) => e.key === key);
      body.append(el('button', {
        class: 'sheet-item' + (already ? ' already' : ''),
        disabled: already,
        onclick: () => { sheet.remove(); applyChange(day, { action, exerciseKey: key, replaces }); },
      }, [
        el('span', { class: 'si-name', text: def.name }),
        el('span', { class: 'si-meta', text: already ? 'already on today' : `${def.sets}×${def.repLow}–${def.repHigh}` }),
        // The block left some of these out on purpose; say so at the moment of
        // choosing rather than burying it in a doc.
        def.cautions ? el('span', { class: 'si-caution', text: def.cautions }) : null,
      ].filter(Boolean)));
    }
  }

  sheet.append(body);
  document.body.append(sheet);
}

/**
 * The last thing before the rules run: how it actually went.
 *
 * The per-set numbers say what you lifted; they do not say the session felt
 * terrible, or that the swap worked better than the plan. That is the bit you
 * would tell a trainer on the way out, and it is the bit worth having in six
 * weeks when you are deciding what the next block looks like.
 */
function openFinish(day) {
  const { el } = ctx;
  const done = day.exercises.reduce(
    (a, e) => a + e.logged.filter((s) => s.kind !== 'warmup').length, 0);
  const planned = day.exercises.reduce((a, e) => a + e.sets, 0);
  const picked = { feel: null, notes: '', hurt: false, back: 0, hip: 0, shoulder: 0 };

  const sheet = el('div', { class: 'sheet-wrap', onclick: (e) => { if (e.target === sheet) sheet.remove(); } });
  const body = el('div', { class: 'sheet' });

  body.append(el('div', { class: 'sheet-head' }, [
    el('strong', { text: 'Finish the session' }),
    el('button', { class: 'icon-btn', text: '×', 'aria-label': 'Close', onclick: () => sheet.remove() }),
  ]));

  body.append(el('p', { class: 'small muted', text: `${done} of ${planned} sets logged.` }));

  // What the rules are about to do, before they do it — no surprises.
  const short = day.exercises.filter((e) => e.logged.length && e.logged.length < e.sets);
  if (short.length) {
    body.append(el('div', { class: 'callout warn' }, [
      el('div', { class: 'small', text: `Unfinished: ${short.map((e) => `${e.name} (${e.logged.length}/${e.sets})`).join(', ')}.` }),
      el('div', { class: 'small muted', text: 'That is fine — the rules only judge the sets you actually did.' }),
    ]));
  }

  body.append(el('h3', { class: 'sheet-group', text: 'How did that go?' }));
  const feelRow = el('div', { class: 'chips' });
  for (const [val, label] of [['easy', 'Easy'], ['solid', 'Solid'], ['hard', 'Hard'], ['rough', 'Rough']]) {
    feelRow.append(el('button', {
      class: 'chip wide', text: label,
      onclick: (e) => {
        picked.feel = val;
        for (const c of feelRow.children) c.classList.remove('sel');
        e.currentTarget.classList.add('sel');
      },
    }));
  }
  body.append(feelRow);

  // Pain per set catches what stopped a set. This catches what you are walking
  // out with — often not the same thing, and it is what the weekly pain trend
  // and the next session's guidance are actually built from.
  body.append(el('h3', { class: 'sheet-group', text: 'Anything hurting now?' }));
  const painWrap = el('div');
  const drawPain = () => {
    const kids = [el('div', { class: 'chips' }, [
      el('button', {
        class: 'chip wide' + (!picked.hurt ? ' sel ok' : ''), text: 'Nothing',
        onclick: () => { picked.hurt = false; picked.back = 0; picked.hip = 0; picked.shoulder = 0; drawPain(); },
      }),
      el('button', {
        class: 'chip wide' + (picked.hurt ? ' sel warn' : ''), text: 'Some aches',
        onclick: () => { picked.hurt = true; drawPain(); },
      }),
    ])];

    if (picked.hurt) {
      for (const [k, label] of [['back', 'Lower back'], ['hip', 'Hips'], ['shoulder', 'Shoulder']]) {
        kids.push(el('div', { class: 'pain-block' }, [
          el('div', { class: 'entry-lbl' }, [
            el('span', { text: label }),
            el('span', { class: 'pill ' + painClass(picked[k]), text: String(picked[k]) }),
          ]),
          el('div', { class: 'scale' }, range(0, 10).map((n) => el('button', {
            class: (picked[k] === n ? 'sel ' : '') + (n >= 6 ? 'stop' : n >= 4 ? 'warn' : ''),
            text: String(n),
            onclick: () => { picked[k] = n; drawPain(); },
          }))),
        ]));
      }
    }
    painWrap.replaceChildren(...kids);
  };
  drawPain();
  body.append(painWrap);

  body.append(el('h3', { class: 'sheet-group', text: 'What worked, what did not' }));
  const notes = el('textarea', {
    class: 'notes', rows: '3',
    placeholder: 'e.g. box squat felt strong, shoulder grumbled on the last press set',
  });
  notes.addEventListener('input', () => { picked.notes = notes.value; });
  body.append(notes);

  body.append(el('button', {
    class: 'btn primary huge', text: 'Finish and show my adjustments',
    onclick: (e) => {
      e.currentTarget.disabled = true;
      sheet.remove();
      const note = [picked.feel ? `Felt ${picked.feel}.` : '', picked.notes.trim()]
        .filter(Boolean).join(' ');
      ctx.finish({
        notes: note || null,
        feel: picked.feel,
        pain: { back: picked.back, hip: picked.hip, shoulder: picked.shoulder },
      });
    },
  }));
  body.append(el('button', {
    class: 'btn wide', text: 'Not yet — back to the workout',
    onclick: () => sheet.remove(),
  }));

  sheet.append(body);
  document.body.append(sheet);
}

async function applyChange(day, change) {
  try {
    await ctx.api('/api/session/exercise', { date: day.date, ...change });
    session.lastReply = null;
    session.toTop = true;
    await ctx.refresh();
    ctx.toast(change.action === 'undo' ? 'Put back.' : 'Session updated.', 'ok');
  } catch (e) {
    ctx.toast(e.message, 'stop');
  }
}

function navPanel(day, ex) {
  const { el } = ctx;
  const last = session.idx >= day.exercises.length - 1;
  const next = day.exercises[session.idx + 1];

  return el('div', { class: 'sess-nav' }, [
    el('button', {
      class: 'btn ghost', text: '‹ Previous', disabled: session.idx === 0,
      onclick: () => { session.idx -= 1; session.lastReply = null; session.toTop = true; ctx.refresh(); },
    }),
    last
      ? el('button', { class: 'btn primary', text: 'Finish workout', onclick: () => openFinish(day) })
      : el('button', {
          class: 'btn next-btn' + (ex.setsRemaining === 0 ? ' primary' : ''),
          onclick: () => { session.idx += 1; session.lastReply = null; session.toTop = true; ctx.refresh(); },
        }, [
          // Two lines: exercise names are long and a single line either wrapped
          // awkwardly or truncated to the point of being unrecognisable.
          el('span', { class: 'next-lbl', text: 'Next ›' }),
          el('span', { class: 'next-nm', text: next.name }),
        ]),
  ]);
}

// Never a full-screen overlay: rest belongs to the set you just did, so the
// exercise has to stay readable behind it.
function restRow(left) {
  const { el } = ctx;
  const bar = el('div', { class: 'rest-bar' + (left === 0 ? ' ready' : '') });
  const time = el('span', { class: 'rest-time', text: left === 0 ? 'Go' : mmss(left) });

  bar.append(
    el('span', { class: 'rest-lbl', text: left === 0 ? 'Rested' : 'Rest' }),
    time,
    el('button', { class: 'chip sm', text: '−15', onclick: () => bumpRest(-15) }),
    el('button', { class: 'chip sm', text: '+15', onclick: () => bumpRest(15) }),
    el('button', { class: 'chip sm', text: 'Skip', onclick: () => { stopRest(); ctx.refresh(); } }),
  );

  if (restTick) clearInterval(restTick);
  restTick = setInterval(() => {
    const s = restLeft();
    if (s == null) { clearInterval(restTick); restTick = null; return; }
    time.textContent = s === 0 ? 'Go' : mmss(s);
    if (s === 0) {
      bar.classList.add('ready');
      bar.querySelector('.rest-lbl').textContent = 'Rested';
      clearInterval(restTick); restTick = null;
      if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
    }
  }, 500);

  return bar;
}

// ---------------------------------------------------------------------- bits

function draftFor(ex) {
  const existing = drafts.get(ex.key);
  if (existing) return existing;
  // Seed from the last set actually logged today, not from the target. It is
  // the better guess, and it keeps the "same as your last set" label honest
  // when the page has been reloaded mid-session and the draft is gone.
  const last = ex.logged.length ? ex.logged[ex.logged.length - 1] : null;
  const d = {
    weight: last?.weight ?? ex.weight,
    reps: last?.reps ?? ex.repLow ?? 0,
    repsTouched: false,
    editing: null,
    kind: 'working',
    rpe: null,
    hurt: false, back: 0, hip: 0, shoulder: 0,
    form: true,
  };
  drafts.set(ex.key, d);
  return d;
}

/**
 * An inline number field, used instead of window.prompt().
 *
 * prompt() looked fine in a browser and did absolutely nothing inside the
 * Android shell: a WebView drops JS dialogs unless the host app implements
 * onJsPrompt. Typing a weight is how week 1 calibration works, so "silently
 * does nothing" was not survivable. This needs no native support, and it also
 * gets the numeric keypad instead of a grey system box.
 *
 * onDone(value) receives a number, or null meaning "left unchanged".
 */
function numberInput(value, { step = 1, cls = 'num-input', label = 'value', onDone }) {
  const { el } = ctx;
  const input = el('input', {
    class: cls, type: 'number', inputmode: 'decimal', step: String(step),
    value: value == null ? '' : String(value), 'aria-label': label,
  });

  let settled = false;              // blur also fires after Enter; only commit once
  const finish = (commit) => {
    if (settled) return;
    settled = true;
    const raw = input.value.trim();
    onDone(commit && raw !== '' && !Number.isNaN(Number(raw)) ? Number(raw) : null);
  };

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); finish(true); }
    else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
  });
  input.addEventListener('blur', () => finish(true));
  requestAnimationFrame(() => { input.focus(); input.select(); });
  return input;
}

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const fmt = (n) => (n == null ? '—' : Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10));
const painClass = (p) => (p >= 6 ? 'stop' : p >= 4 ? 'warn' : 'ok');
const ruleClass = (r) =>
  r === 'GO UP' ? 'ok' : r === 'GO DOWN' ? 'warn' : (r === 'SWAP' || r === 'STOP') ? 'stop' : '';

function rpeHint(rpe) {
  if (rpe == null) return 'reps left in the tank';
  return { 6: '4 left', 7: '3 left', 8: '2 left', 9: '1 left', 10: 'nothing left' }[rpe] ?? '';
}
