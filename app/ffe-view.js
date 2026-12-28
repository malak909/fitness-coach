// Views for the Full, Fast, Extended program: Today (the workout, logged
// inline), the Plan reference, and Progress.
//
// Built to the layout Tony asked for after rejecting the busy version: open
// the app, see today's workout top to bottom in the order you lift it, each
// pairing showing the recommended weight as the thing you physically do, log
// weight x reps in one tap, keep scrolling. No dashboard, no stats tiles.
//
// A set here is an EXTENDED set: reps on the first exercise, then reps on the
// easier drop move at the same weight. Two numbers, one row.

import { liveBreakdown } from './load-line.js';
import { swapPanel, swapLines } from './swap-picker.js';
import { historyBox } from './history.js';
import { flowToday, loadBox, resetFlow, KIT } from './flow.js';
import { weightPanel, pickerKind } from './weight-picker.js';
import { cardioFor } from './cardio.js';
import { machineNote } from './core/gym.mjs';

let C = null; // { el, api, toast, render, collapsible, setTopbar }
export function mountFfe(ctx) { C = ctx; }

// Per-pair input drafts and the last coach line, kept across re-renders so
// logging one set does not wipe what you were about to type into the next.
const draft = new Map();
let lastSummary = null; // decisions card after "Finish workout"
let picked = null;      // workout chosen on the 1-5 switcher; null = next in the cycle

const fmt = (n) => (n == null ? '—' : Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10));

function d4(key, pair) {
  if (!draft.has(key)) {
    const last = pair.logged[pair.logged.length - 1];
    draft.set(key, {
      weight: pair.weight,
      aReps: last?.aReps ?? 13,         // middle of the 12-15 window
      // "Something else" is one move, so it has no second count.
      bReps: pair.bName == null ? null : (last?.bReps ?? 6),
      picking: false,                    // the "change exercise" list is open
      how: false,                        // "How to do it" is open
      weighing: false,                   // the weight picker is open
      felt: null,                        // { areas:Set, level:number } when open
      coach: null,
      busy: false,
    });
  }
  return draft.get(key);
}

// ---------------------------------------------------------------- controls

export function stepperRow(label, value, { step = 1, min = 0, onSet }) {
  const { el } = C;
  let editing = false;
  const row = el('div', { class: 'row', style: 'gap:10px;flex-wrap:nowrap;align-items:center' });
  const build = () => {
    row.innerHTML = '';
    row.append(
      el('span', { class: 'small', style: 'flex:0 0 66px;font-weight:600', text: label }),
      el('button', {
        class: 'step-btn', text: '−', 'aria-label': `Less ${label}`,
        onclick: () => onSet(Math.max(min, (value ?? 0) - step)),
      }),
      editing
        ? el('input', {
            class: 'num-input', type: 'number', inputmode: 'decimal', value: value ?? '',
            style: 'width:76px;text-align:center;font-size:17px',
            onblur: (e) => { const v = e.target.value; onSet(v === '' ? null : Math.max(min, Number(v))); },
            onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); },
          })
        : el('strong', {
            style: 'min-width:64px;text-align:center;font-size:18px;cursor:pointer',
            text: value == null ? '· · ·' : fmt(value),
            onclick: () => { editing = true; build(); row.querySelector('input')?.focus(); },
          }),
      el('button', {
        class: 'step-btn', text: '+', 'aria-label': `More ${label}`,
        onclick: () => onSet((value ?? 0) + step),
      }),
    );
  };
  build();
  return row;
}

export function feltPanel(d, redraw) {
  const { el } = C;
  const f = d.felt;
  const area = (name) => el('button', {
    class: 'chip sm' + (f.areas.has(name) ? ' sel warn' : ''),
    text: name,
    onclick: () => { f.areas.has(name) ? f.areas.delete(name) : f.areas.add(name); redraw(); },
  });
  const level = (n, label) => el('button', {
    class: 'chip sm' + (f.level === n ? ' sel warn' : ''),
    text: label,
    onclick: () => { f.level = n; redraw(); },
  });
  return el('div', { class: 'field', style: 'border:1px solid var(--warn);border-radius:10px;padding:9px 10px;margin-top:8px' }, [
    el('div', { class: 'small', style: 'font-weight:600;margin-bottom:6px', text: 'Where, and how bad? Logged with this set.' }),
    el('div', { class: 'chips', style: 'margin-bottom:6px' }, [area('Back'), area('Hip'), area('Shoulder')]),
    el('div', { class: 'chips' }, [
      level(3, '3 — ok'), level(4, '4'), level(5, '5'), level(7, '6+ stop'),
    ]),
  ]);
}

// ------------------------------------------------------------------- Today

export async function viewFfeToday() {
  const { el, api, toast, render, setTopbar } = C;
  const day = await api(picked ? `/api/ffe/day?workout=${picked}` : '/api/ffe/day');
  setTopbar(day.cycle, '1st move to failure, then the 2nd — same weight');
  const wrap = el('div');

  // Cardio, any day: the form takes the screen while it is open; otherwise
  // the morning-after question and today's cardio lead the page.
  const cz = await cardioFor();
  if (cz.open) { wrap.append(cz.formCard()); return wrap; }
  for (const n of cz.top) wrap.append(n);

  // The workout itself: one step on screen at a time (flow.js). The chips for
  // the other workouts sit behind "Do a different workout".
  if (!day.sessionDone) {
    if (lastSummary) wrap.append(summaryCard(lastSummary));
    wrap.append(flowToday({
      id: `ffe:${day.workout}`,
      head: {
        label: day.workout === day.next ? 'Next in order' : 'You opened this one',
        title: `Workout ${day.workout} of 5`,
        sub: `${day.pairs.length} exercises · ${day.pairs[0]?.setsTarget ?? 2} sets each · 1st move to failure, then the 2nd`,
      },
      picker: () => workoutSwitcher(day),
      picked: picked != null,
      warmup: day.warmup,
      warmNote: FFE_WARMUP_NOTE,
      startActions: [() => cz.button()],
      items: day.pairs.map((pair) => pairItem(day, pair)),
      // Only once something is logged: ending an empty workout is a misclick.
      finish: day.progress.setsLogged > 0 && !day.thisWorkoutDone ? {
        label: `Finish workout ${day.workout}`,
        hint: `${day.progress.setsLogged} of ${day.progress.setsTotal} sets · ${day.progress.pairsDone} of ${day.progress.pairsTotal} muscles done`,
        run: async () => {
          try {
            lastSummary = await api('/api/ffe/end', { workout: day.workout }, 'POST');
            draft.clear();
            resetFlow();
            picked = null; // back to the cycle: the next workout is up
            toast('Workout saved. Next-time weights are set.', 'ok');
            render();
          } catch (e) { toast(e.message, 'stop'); }
        },
      } : null,
      // Re-opened a finished workout from the chips: every card, for fixing.
      reopened: day.thisWorkoutDone,
      reopenedNote: `Workout ${day.workout} is finished. Fixing, deleting or adding a set recalculates its next-time weights.`,
      endExtras: [() => C.collapsible(day.cooldown.title, el('p', { class: 'small', text: day.cooldown.text }))],
    }));
    return wrap;
  }

  wrap.append(workoutSwitcher(day));

  if (lastSummary) {
    wrap.append(summaryCard(lastSummary));
  }

  // One workout a day: once today's is finished, tomorrow's is a PREVIEW, not
  // a form. Serving loggable cards right after "finish" is how a five-day
  // program quietly becomes two-a-days.
  if (day.sessionDone) {
    if (!lastSummary) {
      wrap.append(el('div', { class: 'card' }, [
        el('h2', { text: 'Done for today' }),
        el('p', { class: 'small muted', text: 'Today\'s workout is finished and the next-time weights are set. To fix a set, tap that workout\'s number above.' }),
      ]));
    }
    const preview = el('div');
    for (const pair of day.pairs) {
      preview.append(el('div', { style: 'padding:6px 0;border-bottom:1px solid var(--line)' }, [
        el('div', { class: 'spread' }, [
          el('strong', { style: 'font-size:13.5px', text: `${pair.order} · ${pair.muscle}` }),
          el('span', { class: 'small muted', text: pair.weight != null ? `${fmt(pair.weight)} lb` : '' }),
        ]),
        el('div', { class: 'small muted', text: `${pair.aName}, then ${pair.bName}` }),
      ]));
    }
    // Extra cardio after lifting goes with today, next to the workout.
    wrap.append(el('div', { class: 'card' }, [
      el('div', { class: 'flow-label accent', text: cz.any ? 'More cardio?' : 'Doing cardio after this?' }),
      el('p', { class: 'small muted', style: 'margin:4px 0 0', text: 'It is saved with today, next to the workout.' }),
      cz.button({ label: 'Add cardio', after: lastSummary ? `Workout ${lastSummary.workout}` : null }),
    ]));
    wrap.append(C.collapsible(`Up next: workout ${day.workout}`, preview));
    return wrap;
  }

  return wrap;
}

// What the flow needs to know about one pair: where it stands, and its card.
function pairItem(day, pair) {
  const d = d4(pair.key, pair);
  const last = pair.logged[pair.logged.length - 1];
  const single = pair.bName == null;
  const w = pair.weight;
  return {
    id: pair.plannedKey ?? pair.key,
    no: pair.order,
    title: pair.muscle,
    short: pair.muscle,
    line: single ? pair.aName : `${pair.aName}, then ${pair.bName}`,
    sub: pair.load === 'bw' || w == null ? null : `${fmt(w)} lb`,
    kit: KIT[pair.load] ?? null,
    done: pair.setsRemaining === 0,
    logged: pair.logged.length,
    target: pair.setsTarget,
    group: null,
    restSec: 60, // the program: no more than 60 seconds between extended sets
    restWord: 'Rest · no more than 60 seconds',
    lastLine: !last ? null
      : single ? `${last.weight != null ? fmt(last.weight) + ' lb × ' : ''}${fmt(last.aReps)} reps`
        : `${last.weight != null ? fmt(last.weight) + ' lb × ' : ''}${fmt(last.aReps)} on the 1st, ${last.bReps != null ? fmt(last.bReps) + ' on the 2nd' : '2nd not logged'}`,
    coach: d.coach,
    loadText: pair.breakdown?.plain ?? (pair.load === 'bw' ? 'No weight' : w != null ? `${fmt(w)} lb` : 'Pick a weight that fails at 12–15 reps'),
    card: () => pairCard(day, pair),
  };
}

// Open any of the five workouts. The cycle still decides what is "next"; this
// is for the day the gym is busy, or you want to see what is coming.
function workoutSwitcher(day) {
  const { el, render } = C;
  return el('div', { class: 'card tight' }, [
    el('div', { class: 'spread' }, [
      el('span', { class: 'small', style: 'font-weight:600', text: 'Workout' }),
      el('div', { class: 'chips' }, [1, 2, 3, 4, 5].map((n) => el('button', {
        class: 'chip sm' + (n === day.workout ? ' sel' : ''),
        text: n === day.next ? `${n} ·next` : String(n),
        'aria-label': n === day.next ? `Workout ${n}, next in the cycle` : `Workout ${n}`,
        onclick: () => {
          if (n === day.workout) return;
          picked = n === day.next ? null : n;
          lastSummary = null;
          render();
        },
      }))),
    ]),
  ]);
}

const FFE_WARMUP_NOTE =
  'From your original plan, built around your back, hip and shoulder. The Stoppani program has no warm-up of its own.';

// The 10-minute warm-up from the original plan, which was written for a
// back/hip/shoulder history. The Stoppani article has none, and this program
// takes deadlifts and squats to failure. Ticks are per day, so tomorrow starts
// unticked.
export function warmupCard(warmup, open = true, note = FFE_WARMUP_NOTE) {
  const { el } = C;
  const date = new Date().toISOString().slice(0, 10);
  const body = el('div');
  if (note) body.append(el('p', { class: 'small muted', style: 'margin:0 0 4px', text: note }));
  warmup.steps.forEach((step, i) => {
    const key = `ffe-wu:${date}:${i}`;
    const box = el('input', { type: 'checkbox' });
    box.checked = localStorage.getItem(key) === '1';
    const row = el('label', { class: 'check' + (box.checked ? ' on' : '') }, [box, el('span', { text: step })]);
    box.addEventListener('change', () => {
      localStorage.setItem(key, box.checked ? '1' : '0');
      row.classList.toggle('on', box.checked);
    });
    body.append(row);
  });
  return C.collapsible(warmup.title, body, open);
}

function pairCard(day, pair) {
  const { el, api, toast, render } = C;
  const d = d4(pair.key, pair);
  const done = pair.setsRemaining === 0;
  const card = el('div', { class: 'card' + (done ? ' tight' : '') });

  const redraw = () => { const fresh = pairCard(day, pair); card.replaceWith(fresh); };

  card.append(el('div', { class: 'spread' }, [
    el('strong', { style: 'font-size:15px', text: `${pair.order} · ${pair.muscle}` }),
    el('span', {
      class: 'pill' + (done ? ' ok' : ''),
      text: done ? `${pair.logged.length} sets ✓` : `set ${pair.logged.length + 1} of ${pair.setsTarget}`,
    }),
  ]));

  // "Change exercise": change the card for today, or change it back. Always
  // addressed to the pair the program called for in this slot.
  const change = async (body, msg) => {
    try {
      await api('/api/ffe/swap', { workout: day.workout, pairKey: pair.plannedKey, ...body }, 'POST');
      draft.delete(pair.key);
      lastSummary = null;
      toast(msg, 'ok');
      render();
    } catch (e) {
      // Thrown on, so the list can let go of its "busy" and take another tap.
      if (d.picking) throw e;
      toast(e.message, 'stop');
    }
  };
  for (const line of swapLines(C, {
    swap: pair.swap,
    later: pair.later,
    onBack: pair.swap && pair.canSwap ? () => change({ action: 'undo' }, 'The planned pair is back.') : null,
    onOrder: pair.later ? () => change({ action: 'undo_later' }, 'Back in order.') : null,
  })) card.append(line);

  if (d.picking) {
    card.append(swapPanel(C, {
      load: () => api(`/api/ffe/swaps?workout=${day.workout}&pair=${pair.plannedKey}`),
      onPick: (key) => change({ action: 'swap', optionKey: key }, 'Swapped for today.'),
      onLater: pair.later || pair.order === day.pairs.length
        ? null
        : () => change({ action: 'later' }, 'Moved to the end of today.'),
      onOther: (name) => change({ action: 'other', name }, 'Logged as something else for today.'),
      onClose: () => { d.picking = false; redraw(); },
    }));
    return card;
  }

  // Plates, the dumbbell rack or the pin: the weight is picked the way it is loaded.
  const pk = pair.load === 'bw' ? null : pickerKind(pair, C.equipment?.());
  if (d.weighing && pk) {
    card.append(weightPanel(C, {
      spec: pair, weight: d.weight, equipment: C.equipment?.(), name: pair.muscle,
      onUse: (w) => { d.weight = w; d.weighing = false; redraw(); },
      onCancel: () => { d.weighing = false; redraw(); },
    }));
    return card;
  }

  const single = pair.bName == null; // "something else": one move, typed in
  const moveLine = (num, name, note) => el('div', { style: 'display:flex;gap:9px;align-items:baseline;margin-top:5px' }, [
    el('span', { class: 'pill accent', style: 'flex:0 0 auto', text: num }),
    el('div', {}, [
      el('div', { style: 'font-size:14.5px;font-weight:600', text: name }),
      el('div', { class: 'small muted', text: note }),
    ]),
  ]);
  if (single) {
    card.append(moveLine('did', pair.aName, 'Log the weight and reps you did'));
  } else {
    card.append(moveLine('1st', pair.aName, 'Until you can\'t do another rep — aim to fail at 12–15'));
    card.append(moveLine('2nd', pair.bName, 'Straight away: same weight, no rest, until you can\'t do another'));
  }
  if (pair.why && d.how) {
    card.append(el('div', { class: 'flow-how' }, [el('p', {}, [el('strong', { text: 'Why the 2nd move works: ' }), pair.why])]));
  }
  if (pair.caution) card.append(el('div', { class: 'small warn-text', style: 'margin-top:3px', text: pair.caution }));

  // What to put on the bar, in gym-floor words. This is the whole point — so
  // it follows the stepper instead of going blank when the weight is changed
  // (see load-line.js).
  const bd = d.weight === pair.weight
    ? pair.breakdown
    : liveBreakdown(pair, d.weight, C.equipment?.());
  card.append(loadBox(bd, pair.load === 'bw' ? null : d.weight, 'Pick a weight that fails at 12–15 reps',
    pk && !done ? () => { d.weighing = true; d.felt = null; redraw(); } : null));
  // One of the gym's plate machines: which one, and what it starts at.
  if (machineNote(pair.key)) card.append(el('div', { class: 'small muted', text: machineNote(pair.key) }));
  // A replacement says where its weight came from.
  if (pair.swap?.note) card.append(el('div', { class: 'small muted', text: pair.swap.note }));
  // The machine's own weight, and the bar lift behind it has gone up since (core/match.mjs).
  if (pair.matchNote && d.weight === pair.weight) card.append(el('div', { class: 'small flow-match', text: pair.matchNote }));
  // So does a weight carried over from a workout that was never finished.
  if (pair.weightNote && d.weight === pair.weight) card.append(el('div', { class: 'small muted', text: pair.weightNote }));
  // What was logged on this pair last time, where the sets are entered.
  if (!pair.swap?.other) card.append(historyBox(C, pair.history, d, redraw));

  // Logged sets. Tap one to fix it: a mistyped weight would otherwise become
  // next session's starting point.
  for (const s of pair.logged) {
    if (d.editing?.id === s.id) {
      card.append(setEditor(day, pair, s, redraw));
      continue;
    }
    card.append(el('button', {
      class: 'logged-row',
      style: 'display:flex;width:100%;justify-content:space-between;align-items:center;gap:8px;'
        + 'margin:3px 0;padding:8px 10px;border:1px solid var(--line);border-radius:8px;'
        + 'background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;min-height:44px',
      'aria-label': `Set ${s.setIndex ?? ''}: tap to fix or delete`,
      onclick: () => {
        d.editing = { id: s.id, weight: s.weight, aReps: s.aReps, bReps: s.bReps, confirmDelete: false };
        redraw();
      },
    }, [
      el('span', { class: 'small', text:
        (single
          ? `✓ ${s.weight != null ? fmt(s.weight) + ' lb — ' : ''}${fmt(s.aReps)} reps`
          : `✓ ${fmt(s.weight)} lb — ${fmt(s.aReps)} on the 1st, ${s.bReps != null ? fmt(s.bReps) + ' on the 2nd' : '2nd not logged'}`)
        + (s.pain >= 4 ? ` · pain ${s.pain}/10` : '') }),
      el('span', { class: 'small muted', style: 'flex:0 0 auto', text: 'fix ✎' }),
    ]));
  }

  if (d.coach) card.append(el('p', { class: 'small', style: 'margin:6px 0 0;color:var(--accent)', text: d.coach }));

  const canLogMore = pair.logged.length < pair.setsTarget + (pair.thirdOptional ? 1 : 0);
  if (!canLogMore) return card;
  if (done) {
    // Two sets in: offer the optional third quietly instead of a full form.
    card.append(el('button', {
      class: 'btn sm', style: 'margin-top:8px', text: 'Optional third set',
      onclick: () => { pair.setsRemaining = 1; redraw(); },
    }));
    return card;
  }

  // A bodyweight pair has no weight to pick; offering a stepper for it is
  // exactly the kind of noise this screen exists to remove.
  // No picker for this load (a typed-in exercise): the plain stepper.
  if (pair.load !== 'bw' && !pk) {
    card.append(stepperRow('Weight', d.weight, {
      step: pair.step, min: 0,
      onSet: (v) => { d.weight = v; redraw(); },
    }));
  }
  card.append(stepperRow(single ? 'Reps' : '1st reps', d.aReps, { step: 1, min: 0, onSet: (v) => { d.aReps = v; redraw(); } }));
  if (!single) card.append(stepperRow('2nd reps', d.bReps, { step: 1, min: 0, onSet: (v) => { d.bReps = v; redraw(); } }));

  if (d.felt) card.append(feltPanel(d, redraw));

  card.append(el('button', {
      class: 'btn primary wide', style: 'margin-top:10px', text: `Log set ${pair.logged.length + 1}`,
      onclick: async (ev) => {
        if (d.busy) return;
        d.busy = true; ev.target.disabled = true;
        const pains = {};
        if (d.felt && d.felt.areas.size) {
          const lvl = d.felt.level ?? 4;
          for (const a of d.felt.areas) pains['pain' + a] = lvl;
        }
        try {
          const r = await api('/api/ffe/set', {
            workout: day.workout, pairKey: pair.key,
            weight: d.weight, aReps: d.aReps, bReps: d.bReps,
            painBack: pains.painBack ?? 0, painHip: pains.painHip ?? 0, painShoulder: pains.painShoulder ?? 0,
          }, 'POST');
          d.coach = r.reply;
          d.felt = null;
          if (r.stop) toast(r.reply, 'stop');
          else if (r.redecided) toast('Set added. Next-time weights recalculated.', 'ok');
          render();
        } catch (e) { toast(e.message, 'stop'); }
        d.busy = false;
      },
    }));
  card.append(el('div', { class: 'flow-minor' }, [
    el('button', {
      class: 'btn sm' + (d.felt ? ' warn' : ''),
      text: d.felt ? 'Never mind' : 'Felt off',
      onclick: () => { d.felt = d.felt ? null : { areas: new Set(), level: null }; redraw(); },
    }),
    // The equipment is taken: open the list of what to do instead. Only
    // before a set is logged, and not on a card that is already a swap (that
    // one says "put it back" at the top).
    pair.canSwap && !pair.swap ? el('button', {
      class: 'btn sm', text: 'Change exercise',
      onclick: () => { d.picking = true; d.felt = null; redraw(); },
    }) : null,
    pair.why ? el('button', {
      class: 'btn sm', text: d.how ? 'Hide how' : 'How to do it', 'aria-expanded': String(!!d.how),
      onclick: () => { d.how = !d.how; redraw(); },
    }) : null,
  ]));

  return card;
}

// Inline editor for one logged set: same steppers as logging, plus Save,
// Delete (two taps, so a thumb slip at the rack cannot erase a set) and Cancel.
function setEditor(day, pair, s, redraw) {
  const { el, api, toast, render } = C;
  const d = draft.get(pair.key);
  const e = d.editing;
  const box = el('div', { style: 'border:1px solid var(--accent);border-radius:10px;padding:9px 10px;margin:4px 0' });
  box.append(el('div', { class: 'small', style: 'font-weight:600;margin-bottom:4px', text: 'Fix this set' }));
  if (pair.load !== 'bw') {
    box.append(stepperRow('Weight', e.weight, { step: pair.step, min: 0, onSet: (v) => { e.weight = v; redraw(); } }));
  }
  const single = pair.bName == null;
  box.append(stepperRow(single ? 'Reps' : '1st reps', e.aReps, { step: 1, min: 0, onSet: (v) => { e.aReps = v; redraw(); } }));
  if (!single) box.append(stepperRow('2nd reps', e.bReps, { step: 1, min: 0, onSet: (v) => { e.bReps = v; redraw(); } }));

  const send = async (body, msg) => {
    try {
      const r = await api('/api/ffe/set/edit', { id: s.id, ...body }, 'POST');
      d.editing = null;
      // The card's input row should follow the corrected numbers.
      draft.delete(pair.key);
      lastSummary = null;
      toast(msg + (r.redecided ? ' Next-time weights recalculated.' : r.reopened ? ' Workout reopened.' : ''), 'ok');
      render();
    } catch (err) { toast(err.message, 'stop'); }
  };

  box.append(el('div', { class: 'row', style: 'margin-top:8px;gap:8px' }, [
    el('button', {
      class: 'btn primary', text: 'Save',
      onclick: () => send({ weight: e.weight, aReps: e.aReps, bReps: e.bReps }, 'Set fixed.'),
    }),
    el('button', {
      class: 'btn' + (e.confirmDelete ? ' warn' : ''),
      style: e.confirmDelete ? 'border-color:var(--stop);color:var(--stop)' : '',
      text: e.confirmDelete ? 'Tap again to delete' : 'Delete',
      onclick: () => {
        if (!e.confirmDelete) { e.confirmDelete = true; redraw(); return; }
        send({ remove: true }, 'Set deleted.');
      },
    }),
    el('button', { class: 'btn sm', text: 'Cancel', onclick: () => { d.editing = null; redraw(); } }),
  ]));
  return box;
}

function summaryCard(r) {
  const { el } = C;
  const card = el('div', { class: 'card' }, [
    el('div', { class: 'spread' }, [
      el('h2', { text: `✓ Workout ${r.workout} is finished` }),
      el('button', { class: 'btn sm', text: '✕', onclick: (e) => { lastSummary = null; e.target.closest('.card').remove(); } }),
    ]),
    ...r.summary.map((s) => el('p', { class: 'small muted', style: 'margin:2px 0', text: s })),
  ]);
  for (const dcn of r.decisions) {
    card.append(el('div', { style: 'padding:7px 0;border-top:1px solid var(--line)' }, [
      el('div', { class: 'spread' }, [
        el('strong', { style: 'font-size:14px', text: dcn.muscle }),
        el('span', { class: 'pill ' + (dcn.rule === 'GO UP' ? 'ok' : dcn.rule === 'STOP' ? 'stop' : dcn.rule === 'GO DOWN' ? 'warn' : ''), text: dcn.rule }),
      ]),
      dcn.swapped ? el('div', { class: 'small warn-text', text: `Today's replacement: ${dcn.swapped}` }) : null,
      el('div', { class: 'small muted', text: dcn.reason }),
      dcn.call && dcn.rule !== 'HOLD' ? el('div', { class: 'small', text: dcn.call }) : null,
    ]));
  }
  return card;
}

// Bodyweight entry. Lives on Progress only: Tony does not want it on every
// workout screen, but it is still the number the cut is measured by.
export async function weighInCard() {
  const { el, api, toast, render } = C;
  let rows = [];
  try {
    rows = (await api('/api/checkin')).rows ?? [];
  } catch { /* no block yet — still offer the weigh-in; saving creates one */ }
  const last = rows.filter((r) => r.bodyweight != null).at(-1);
  const daysSince = last ? Math.floor((Date.now() - new Date(last.date)) / 86400000) : Infinity;

  let weight = last?.bodyweight ?? null;
  const card = el('div', { class: 'card tight' });
  const build = () => {
    card.innerHTML = '';
    card.append(el('div', { class: 'spread' }, [
      el('span', { style: 'font-size:14.5px;font-weight:600', text: last ? `Log bodyweight — last was ${fmt(last.bodyweight)} lb${daysSince === 0 ? ' today' : ` ${daysSince} day${daysSince === 1 ? '' : 's'} ago`}` : 'Log bodyweight' }),
      el('div', { class: 'row', style: 'flex-wrap:nowrap;gap:8px' }, [
        el('input', {
          class: 'num-input', type: 'number', inputmode: 'decimal', placeholder: 'lb',
          style: 'width:74px;text-align:center', value: weight ?? '',
          oninput: (e) => { weight = e.target.value === '' ? null : Number(e.target.value); },
        }),
        el('button', {
          class: 'btn sm primary', text: 'Save',
          onclick: async (ev) => {
            if (weight == null) return;
            ev.target.disabled = true;
            try {
              await saveCheckin({ bodyweight: weight });
              toast('Weigh-in saved.', 'ok');
              render();
            } catch (e) { toast(e.message, 'stop'); ev.target.disabled = false; }
          },
        }),
      ]),
    ]));
  };
  build();
  return card;

  async function saveCheckin(body) {
    try {
      await api('/api/checkin', body, 'POST');
    } catch (e) {
      if (e.data?.code !== 'no_block') throw e;
      // FFE has no "start a block" ceremony, but the storage layer scopes
      // check-ins to one. Make it silently and move on.
      await api('/api/block', { startDate: new Date().toISOString().slice(0, 10) }, 'POST');
      await api('/api/checkin', body, 'POST');
    }
  }
}

// ---------------------------------------------------------------- Plan tab

export async function viewFfePlan(topCard) {
  const { el, api, setTopbar, collapsible } = C;
  const p = await api('/api/ffe/plan');
  setTopbar('The program', 'Full, Fast, Extended — Jim Stoppani');
  const wrap = el('div');

  // The plate calculator, handed in by ui.js so both programs share one.
  if (topCard) wrap.append(topCard);

  wrap.append(el('div', { class: 'card' }, [
    el('h2', { text: 'How it runs' }),
    ...p.rules.how.map((h) => el('p', { class: 'small', style: 'margin:4px 0', text: '· ' + h })),
    el('p', { class: 'small muted', style: 'margin-top:8px', text:
      'Five full-body workouts, meant for consecutive days. The article does not say what to do on '
      + 'days six and seven, so this app simply serves the next workout in the cycle whenever you show up.' }),
    el('p', { class: 'small muted', text:
      'Why the 2nd move works, on each pair: the article gives the principle — the second move is an easier, stronger '
      + 'position of the same movement, so the same weight keeps going — and two examples. The line on each pair '
      + 'applies that principle; they are coaching notes, not Jim\'s own words.' }),
    el('p', { class: 'small muted', text: p.rules.source }),
  ]));

  for (const w of p.workouts) {
    const body = el('div');
    for (const pr of w.pairs) {
      body.append(el('div', { style: 'padding:7px 0;border-bottom:1px solid var(--line)' }, [
        el('div', { class: 'spread' }, [
          el('strong', { style: 'font-size:13.5px', text: pr.muscle }),
          el('span', { class: 'small muted', text: '2 sets · 12–15 → failure' }),
        ]),
        el('div', { class: 'small', text: pr.a.name }),
        el('div', { class: 'small muted', text: `then ${pr.b.name}` }),
        pr.why ? el('div', { class: 'small', style: 'margin-top:3px', text: 'Why the 2nd move works: ' + pr.why }) : null,
      ]));
    }
    body.append(el('p', { class: 'small muted', style: 'margin:6px 0 0', text:
      'A: pick a weight that fails at 12–15. B: same weight, no rest, to failure. Rest 60 seconds max between sets.' }));
    wrap.append(collapsible(`Workout ${w.n}`, body));
  }

  return wrap;
}

// ------------------------------------------------------------ Progress tab

export async function viewFfeProgress() {
  const { el, api, setTopbar, collapsible } = C;
  const [day, plan] = await Promise.all([api('/api/ffe/day'), api('/api/ffe/plan')]);
  setTopbar('Progress', 'where the weights stand');
  const wrap = el('div');

  // How much lifting has actually happened. One line, not a dashboard.
  let doneCount = 0, weekCount = 0;
  let checkins = [];
  let states = new Map();
  try {
    const dump = await api('/api/export');
    const sessions = (dump.sessions ?? []).filter((s) => String(s.session_key).startsWith('ffe_w') && s.status === 'done');
    doneCount = sessions.length;
    const weekAgo = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);
    weekCount = sessions.filter((s) => s.date >= weekAgo).length;
    checkins = dump.checkins ?? [];
    states = new Map((dump.states ?? []).map((s) => [s.exercise_key, s]));
  } catch { /* no data yet */ }

  wrap.append(el('div', { class: 'card' }, [
    el('h2', { text: doneCount ? `${doneCount} workout${doneCount === 1 ? '' : 's'} logged` : 'No finished workout yet' }),
    el('p', { class: 'small muted', text: doneCount
      ? `${weekCount} in the last seven days · next up: workout ${day.workout}.`
      : 'Where each weight stands shows up here once a workout is finished.' }),
  ]));

  // Current weights, per workout, with the standing decision — read from the
  // progression state, so every workout shows, not just today's. The question
  // this answers: "what am I putting on the bar next time?"
  for (const w of plan.workouts) {
    const body = el('div');
    let any = false;
    const today = day.workout === w.n;
    for (const pr of w.pairs) {
      const key = `ffe_w${w.n}_${pr.muscle.toLowerCase()}`;
      const st = states.get(key);
      const weight = st?.working_weight ?? null;
      const dec = st?.last_decision ?? null;
      if (weight == null && !dec) continue;
      any = true;
      body.append(el('div', { class: 'spread', style: 'padding:6px 0;border-bottom:1px solid var(--line)' }, [
        el('span', { class: 'small', style: 'flex:1', text: pr.muscle }),
        el('span', { class: 'small', style: 'font-weight:600', text: weight != null ? `${fmt(weight)} lb` : '—' }),
        dec ? el('span', { class: 'pill ' + (dec === 'GO UP' ? 'ok' : dec === 'STOP' ? 'stop' : dec === 'GO DOWN' ? 'warn' : ''), text: dec }) : null,
      ]));
    }
    if (any) wrap.append(collapsible(`Workout ${w.n} weights`, body, today));
  }

  wrap.append(await weighInCard());

  // Bodyweight, plainly.
  const weights = checkins.filter((c) => c.bodyweight != null);
  if (weights.length) {
    const first = weights[0], lastW = weights[weights.length - 1];
    const delta = Math.round((lastW.bodyweight - first.bodyweight) * 10) / 10;
    wrap.append(el('div', { class: 'card' }, [
      el('h2', { text: 'Bodyweight' }),
      el('p', { class: 'small', text:
        `${fmt(lastW.bodyweight)} lb as of ${lastW.date}` +
        (weights.length > 1 ? ` — ${delta === 0 ? 'flat' : (delta > 0 ? 'up ' : 'down ') + Math.abs(delta) + ' lb'} since ${first.date}.` : '.') }),
    ]));
  }

  return wrap;
}
