// Views for the 8-week block, in the same shape as Full, Fast, Extended.
//
// Tony asked for the block to work exactly like the FFE screen: open the app,
// today's workout IS the page — warm-up, every exercise in order with the
// weight spelled out as the thing you physically do, sets logged inline with
// steppers, any logged set fixable with a tap, a Finish button that gives each
// lift its next-time call, then the cooldown. Same three tabs. The old
// session screen, Log, Review and Goals tabs are not used in this layout.
//
// "The same" also means every workout can be logged, on any day:
//   - a switcher at the top opens any of the block's workouts, exactly like
//     the 1-5 row in FFE. The plan pins each workout to a weekday, and the
//     first cut of this screen showed only that day's — so on a Saturday the
//     lifting days could not be reached at all;
//   - the two checklist days (Wednesday recovery, Saturday mobility) have no
//     sets, and had no way to be logged as done. They finish like any other.
//
// Everything the block's rules need still reaches them: weight and reps per
// set, pain through the one-tap "felt off", and the run gate's next-morning
// pain, which is asked for on Today the morning after a run.

import { stepperRow, feltPanel, warmupCard, weighInCard } from './ffe-view.js';
import { liveBreakdown } from './load-line.js';
import { flowToday, loadBox, resetFlow, restSeconds, KIT } from './flow.js';
import { weightPanel, pickerKind } from './weight-picker.js';
import { cardioFor } from './cardio.js';
import { machineNote } from './core/gym.mjs';
import { swapPanel, swapLines } from './swap-picker.js';
import { historyBox } from './history.js';

let C = null; // { el, api, toast, render, collapsible, setTopbar, dayQuery, equipment }
export function mountBlock(ctx) { C = ctx; }

const draft = new Map();
let lastSummary = null;
let picked = null; // workout opened from the switcher; null = whatever today calls for

const fmt = (n) => (n == null ? '—' : Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10));

// Chip labels: the plan's own names are too long for a row of buttons.
export const SHORT = {
  lowerA: 'Lower A', upperA: 'Upper A', recovery: 'Recovery',
  lowerB: 'Lower B', upperB: 'Upper B', mobility: 'Mobility', off: 'Rest',
};
const FULL_DAY = { Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' };

/** Forget the screen's own state — after the block is started over. */
export function resetBlockView() { draft.clear(); picked = null; lastSummary = null; resetFlow(); }

// What the reps field means for this exercise.
const unitWord = (ex) => (ex.unit === 's' ? 'Seconds' : ex.unit === 'm' ? 'Meters' : 'Reps');
const unitStep = (ex) => (ex.unit === 's' || ex.unit === 'm' ? 5 : 1);
const unitSuffix = (ex) => (ex.unit === 's' ? ' s' : ex.unit === 'm' ? ' m' : '');

// Weight that cannot be set: bands, and plain bodyweight moves. An assisted
// pull-up (negative weight) keeps its stepper — the assistance is the load.
const hasWeight = (ex, w) => ex.load !== 'band' && !(ex.load === 'bw' && w == null);

function d4(ex) {
  if (!draft.has(ex.key)) {
    const last = ex.logged.filter((s) => s.kind !== 'warmup').at(-1);
    const mid = ex.repLow != null && ex.repHigh != null ? Math.round((ex.repLow + ex.repHigh) / 2) : 10;
    draft.set(ex.key, {
      weight: last?.weight ?? ex.weight,
      reps: last?.reps ?? mid,
      felt: null,
      coach: null,
      busy: false,
      editing: null,
      more: false,
      picking: false, // the "change exercise" list is open
      how: false,     // "How to do it" is open
      weighing: false, // the weight picker is open
    });
  }
  return draft.get(ex.key);
}

// The day to load: an explicit ?date= from the URL, plus the picked workout.
function dayUrl() {
  const base = C.dayQuery ? C.dayQuery() : '/api/day';
  return picked ? `${base}${base.includes('?') ? '&' : '?'}session=${picked}` : base;
}

function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(y, m - 1, d + n);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}

// ------------------------------------------------------------------- Today

export async function viewBlockToday() {
  const { el, api, toast, render, setTopbar } = C;
  const day = await api(dayUrl());
  const onSchedule = day.session.key === day.scheduledKey;
  setTopbar(
    onSchedule ? `${day.session.day} — ${day.session.name}` : day.session.name,
    `${day.weekLabel} · target RPE ${day.targetRpe}`,
  );
  const wrap = el('div');

  // Cardio logged by hand, on top of what the plan calls for.
  const cz = await cardioFor({ askPain: false, freeOnly: true });
  if (cz.open) { wrap.append(cz.formCard()); return wrap; }
  for (const n of cz.top) wrap.append(n);

  const isDone = day.status === 'done';
  const lifting = day.exercises.length > 0 && !day.session.rest && !(isDone && !picked);
  if (!lifting) wrap.append(workoutSwitcher(day));

  // The run gate only moves the runs up when back and hip are 3/10 or less
  // the morning after. That answer has to be asked for, so it is, here.
  try {
    const dash = await api('/api/dashboard');
    for (const run of (dash.awaitingPain ?? []).filter((r) => r.date < day.date)) wrap.append(runPainCard(run));
  } catch { /* nothing awaiting */ }

  if (lastSummary) wrap.append(summaryCard(lastSummary));

  const done = day.status === 'done';
  const checklistOnly = !day.exercises.length && !!day.session.checklist;

  // One workout a day, like FFE: once today's is finished the page becomes
  // "done" plus a preview of the next training day, not a form. The finished
  // workout is still one tap away on the switcher, for fixing or adding a set.
  if (done && !picked) {
    if (!lastSummary) {
      wrap.append(el('div', { class: 'card' }, [
        el('h2', { text: 'Done for today' }),
        el('p', { class: 'small muted', text: checklistOnly
          ? `${day.session.name} is logged as done. To change that, tap it in the row above.`
          : `${day.session.name} is finished and the next-time weights are set. To fix or add a set, tap it in the row above.` }),
      ]));
    }
    // The day's cardio often happens after the lifting; keep it loggable.
    if (day.cardio) wrap.append(cardioCard(day));
    wrap.append(el('div', { class: 'card tight' }, [cz.button({ label: 'Log other cardio' })]));
    const next = await upNextCard(day);
    if (next) wrap.append(next);
    return wrap;
  }

  if (day.session.rest) {
    // Full, Fast, Extended has no rest day: its Today is always a workout. The
    // block's Sunday is off (church), and a page with no workout on it is what
    // "it's not doing it" looked like on the phone. So the rest day says so,
    // and the next workout is one big button away for anyone training anyway.
    const next = await nextTrainingDay(day);
    const kids = [
      el('h2', { text: day.session.name }),
      el('p', { class: 'small muted', text: 'Rest day — nothing to lift today. Recovery is part of the program.' }),
    ];
    if (next) {
      const nextName = SHORT[next.session.key] ?? next.session.name;
      kids.push(el('p', { class: 'small', style: 'margin:12px 0 8px', text:
        `Want to train anyway? Next up is ${nextName}, ${FULL_DAY[next.session.day] ?? next.session.day}'s workout. `
        + 'Do it now and it counts as today\'s.' }));
      kids.push(el('button', {
        class: 'btn primary wide', text: `Do ${nextName} now`,
        onclick: () => { picked = next.session.key; lastSummary = null; draft.clear(); render(); },
      }));
    }
    wrap.append(el('div', { class: 'card' }, kids));
    if (day.cardio) wrap.append(cardioCard(day));
    wrap.append(el('div', { class: 'card tight' }, [cz.button({ label: 'Log a run or other cardio' })]));
    if (next) wrap.append(upNextPreview(next));
    return wrap;
  }

  // A lifting day: one step on screen at a time (flow.js).
  if (day.exercises.length) {
    const sets = day.exercises.reduce((a, e) => a + e.logged.filter((x) => x.kind !== 'warmup').length, 0);
    const of = day.exercises.reduce((a, e) => a + (e.sets ?? 0), 0);
    const circuitNote = () => (day.session.circuit ? el('div', { class: 'card tight' }, [
      el('p', { class: 'small', style: 'margin:0', text:
        `Circuit — ${day.session.rounds ?? 3} rounds: one set of each exercise in order, then go round again. `
        + 'Log each set as you do it.' }),
    ]) : null);
    const checklist = () => (day.session.checklist ? checklistCard(day) : null);
    wrap.append(flowToday({
      id: `block:${day.date}:${day.session.key}`,
      head: {
        label: onSchedule ? `Today · ${FULL_DAY[day.session.day] ?? day.session.day}` : 'You opened this one',
        title: day.session.name,
        sub: `${day.exercises.length} exercises · ${day.weekLabel} · target RPE ${day.targetRpe}`,
      },
      picker: () => workoutSwitcher(day),
      picked: picked != null,
      // No note: in this program the warm-up is simply part of the plan.
      warmup: done ? null : day.warmup,
      warmNote: null,
      startActions: [() => cz.button({ label: 'Log other cardio' })],
      items: day.exercises.map((ex, i) => exItem(day, ex, i)),
      // A lifting day needs at least one set: ending an empty workout is a misclick.
      finish: !done && sets > 0 ? {
        label: 'Finish workout',
        hint: `${sets} of ${of} sets logged`,
        run: async () => {
          try {
            lastSummary = await api('/api/session/end', { date: day.date, sessionKey: day.session.key, status: 'done' }, 'POST');
            toast('Workout saved. Next-time weights are set.', 'ok');
            draft.clear();
            resetFlow();
            picked = null; // back to what today calls for
            render();
          } catch (e) { toast(e.message, 'stop'); }
        },
      } : null,
      // Opened from the chips after it was finished: every card, for fixing.
      reopened: done,
      reopenedNote: `${day.session.name} is finished. Fixing, deleting or adding a set recalculates its next-time weights.`,
      startExtras: [circuitNote, checklist],
      endExtras: [
        checklist,
        () => (day.cardio ? cardioCard(day) : null),
        () => C.collapsible(day.cooldown.title, el('p', { class: 'small', text: day.cooldown.text })),
      ],
    }));
    return wrap;
  }

  // A recovery or mobility day: a checklist, not sets. The page as it was.
  if (!done) wrap.append(warmupCard(day.warmup, !day.exercises.some((e) => e.logged.length), null));

  // Recovery and mobility days are a checklist, not sets.
  if (day.session.checklist) wrap.append(checklistCard(day));

  if (day.session.circuit && day.exercises.length) {
    wrap.append(el('div', { class: 'card tight' }, [
      el('p', { class: 'small', style: 'margin:0', text:
        `Circuit — ${day.session.rounds ?? 3} rounds: one set of each exercise in order, then go round again. `
        + 'Log each set as you do it.' }),
    ]));
  }

  day.exercises.forEach((ex, i) => wrap.append(exerciseCard(day, ex, i)));

  if (day.cardio) wrap.append(cardioCard(day));

  const logged = day.exercises.reduce((a, e) => a + e.logged.filter((s) => s.kind !== 'warmup').length, 0);
  const target = day.exercises.reduce((a, e) => a + (e.sets ?? 0), 0);

  if (done) {
    // Opened from the switcher after it was finished: say what touching it does.
    const kids = [el('p', { class: 'small muted', style: 'margin:0', text: checklistOnly
      ? `${day.session.name} is logged as done.`
      : `${day.session.name} is finished. Fixing, deleting or adding a set recalculates its next-time weights.` })];
    if (checklistOnly) {
      // A checklist day has no sets to delete, so a mis-tapped Finish needs
      // its own way back.
      kids.push(el('button', {
        class: 'btn sm', style: 'margin-top:8px', text: 'Not done after all',
        onclick: async (ev) => {
          ev.target.disabled = true;
          try {
            await api('/api/session/status', { date: day.date, sessionKey: day.session.key, status: 'in_progress' }, 'POST');
            toast(`${day.session.name} reopened.`, 'ok');
            render();
          } catch (e) { toast(e.message, 'stop'); ev.target.disabled = false; }
        },
      }));
    }
    wrap.append(el('div', { class: 'card tight' }, kids));
  } else if (checklistOnly || logged > 0) {
    // Finish line. A lifting day needs at least one set — ending an empty
    // workout is a misclick, not a decision. A checklist day has no sets at
    // all, so its Finish is always there.
    wrap.append(el('div', { class: 'card' }, [
      el('div', { class: 'spread' }, [
        el('span', { class: 'small muted', text: checklistOnly
          ? 'Tick it off, then log the day as done.'
          : `${logged} of ${target} sets logged` }),
        el('button', {
          class: 'btn primary', text: 'Finish workout',
          onclick: async (ev) => {
            ev.target.disabled = true;
            try {
              if (checklistOnly) {
                await api('/api/session/status', { date: day.date, sessionKey: day.session.key, status: 'done' }, 'POST');
                lastSummary = null;
                toast(`${day.session.name} logged as done.`, 'ok');
              } else {
                lastSummary = await api('/api/session/end',
                  { date: day.date, sessionKey: day.session.key, status: 'done' }, 'POST');
                toast('Workout saved. Next-time weights are set.', 'ok');
              }
              draft.clear();
              picked = null; // back to what today calls for
              render();
            } catch (e) { toast(e.message, 'stop'); ev.target.disabled = false; }
          },
        }),
      ]),
    ]));
  }

  wrap.append(C.collapsible(day.cooldown.title, el('p', { class: 'small', text: day.cooldown.text })));
  return wrap;
}

// What the flow needs to know about one exercise: where it stands, and its card.
function exItem(day, ex, i) {
  const d = d4(ex);
  const working = ex.logged.filter((s) => s.kind !== 'warmup');
  const last = working.at(-1);
  const circuit = !!day.session.circuit;
  return {
    id: ex.slotKey ?? ex.key,
    no: i + 1,
    title: ex.name,
    short: ex.name,
    line: `${ex.sets} sets × ${ex.repTarget}${unitSuffix(ex)}${ex.perSide ? ' per side' : ''}`,
    sub: hasWeight(ex, ex.weight) && ex.weight != null ? `${fmt(ex.weight)} lb` : null,
    kit: KIT[ex.load] ?? null,
    done: ex.setsRemaining === 0,
    logged: working.length,
    target: ex.sets,
    // A circuit goes round: one set of each, then again.
    group: circuit ? 'circuit' : null,
    groupLabel: circuit ? 'Circuit' : null,
    restSec: circuit ? 0 : restSeconds(ex.rest),
    restWord: ex.rest ? `Rest · ${ex.rest}` : 'Rest',
    lastLine: last ? `${last.weight != null ? fmt(last.weight) + ' lb × ' : ''}${fmt(last.reps)}${unitSuffix(ex)}` : null,
    coach: d.coach,
    loadText: ex.breakdown?.plain ?? (ex.weight != null ? `${fmt(ex.weight)} lb` : null),
    card: () => exerciseCard(day, ex, i),
  };
}

// Open any workout in the block, on any day. Today's is marked; a tick means
// it is already logged this week.
function workoutSwitcher(day) {
  const { el, render } = C;
  return el('div', { class: 'card tight' }, [
    el('div', { class: 'small', style: 'font-weight:600;margin-bottom:6px', text: 'Workout' }),
    el('div', { class: 'chips', style: 'flex-wrap:wrap' }, day.workouts.map((w) => {
      const name = SHORT[w.key] ?? w.name;
      return el('button', {
        class: 'chip sm' + (w.key === day.session.key ? ' sel' : ''),
        text: `${name}${w.doneThisWeek ? ' ✓' : ''}${w.today ? ' ·today' : ''}`,
        'aria-label': `${w.name}${w.today ? ', today' : `, usually ${w.day}`}${w.doneThisWeek ? ', done this week' : ''}`,
        onclick: () => {
          if (picked === w.key) return;
          picked = w.key;
          lastSummary = null;
          draft.clear();
          render();
        },
      });
    })),
  ]);
}

// The next training day on the calendar, skipping rest days — the block's
// answer to FFE's "Up next: workout N".
async function nextTrainingDay(day) {
  const { api } = C;
  for (let i = 1; i <= 3; i++) {
    let next;
    try { next = await api(`/api/day?date=${addDays(day.date, i)}`); } catch { return null; }
    if (!next.session.rest) return next;
  }
  return null;
}

async function upNextCard(day) {
  const next = await nextTrainingDay(day);
  return next ? upNextPreview(next) : null;
}

function upNextPreview(next) {
  const { el, collapsible } = C;
  const body = el('div');
  for (const item of next.session.checklist ?? []) {
    body.append(el('div', { class: 'small muted', style: 'padding:3px 0', text: '· ' + item }));
  }
  next.exercises.forEach((ex, n) => {
    body.append(el('div', { class: 'spread', style: 'padding:6px 0;border-bottom:1px solid var(--line)' }, [
      el('span', { class: 'small', style: 'flex:1', text: `${n + 1} · ${ex.name}` }),
      el('span', { class: 'small muted', text: ex.weight != null ? `${fmt(ex.weight)} lb` : '' }),
    ]));
  });
  if (next.cardio) {
    body.append(el('div', { class: 'small muted', style: 'padding-top:6px', text: `Cardio: ${next.cardio.prescription ?? next.cardio.label}` }));
  }
  return collapsible(`Up next: ${next.session.day} — ${next.session.name}`, body);
}

function exerciseCard(day, ex, i) {
  const { el, api, toast, render } = C;
  const d = d4(ex);
  const working = ex.logged.filter((s) => s.kind !== 'warmup');
  const allDone = ex.setsRemaining === 0;
  const card = el('div', { class: 'card' + (allDone ? ' tight' : '') });
  const redraw = () => card.replaceWith(exerciseCard(day, ex, i));

  card.append(el('div', { class: 'spread' }, [
    el('strong', { style: 'font-size:15px', text: `${i + 1} · ${ex.name}` }),
    el('span', {
      class: 'pill' + (allDone ? ' ok' : ''),
      text: allDone ? `${working.length} sets ✓` : `set ${working.length + 1} of ${ex.sets}`,
    }),
  ]));

  const tags = [];
  if (ex.main) tags.push(el('span', { class: 'pill accent', text: 'main lift' }));
  if (ex.deloaded) tags.push(el('span', { class: 'pill', text: 'deload' }));
  // A swap made from the "change exercise" list says so on its own line below;
  // this pill is for one made any other way.
  if (ex.replacedName && !ex.swap) tags.push(el('span', { class: 'pill warn', text: `swapped for ${ex.replacedName}` }));
  if (tags.length) card.append(el('div', { class: 'row', style: 'gap:6px;margin-top:4px' }, tags));

  // "Change exercise": change the card for today, or change it back.
  const change = async (body, msg) => {
    try {
      await api('/api/session/exercise', { date: day.date, sessionKey: day.session.key, ...body }, 'POST');
      draft.delete(ex.key);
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
    swap: ex.swap,
    later: ex.later,
    onBack: ex.swap && ex.canSwap ? () => change({ action: 'undo', exerciseKey: ex.key }, 'The planned lift is back.') : null,
    onOrder: ex.later ? () => change({ action: 'undo_later', exerciseKey: ex.slotKey }, 'Back in order.') : null,
  })) card.append(line);

  if (d.picking) {
    card.append(swapPanel(C, {
      load: () => api(`/api/session/swaps?date=${day.date}&session=${day.session.key}&for=${ex.key}`),
      onPick: (key) => change({ action: 'swap', exerciseKey: key, replaces: ex.key }, 'Swapped for today.'),
      onLater: ex.later || i === day.exercises.length - 1
        ? null
        : () => change({ action: 'later', exerciseKey: ex.slotKey }, 'Moved to the end of today.'),
      onOther: (name) => change({ action: 'other', replaces: ex.key, name }, 'Logged as something else for today.'),
      onClose: () => { d.picking = false; redraw(); },
    }));
    return card;
  }

  // Plates, the dumbbell rack or the pin: the weight is picked the way it is loaded.
  const pk = hasWeight(ex, d.weight) ? pickerKind(ex, C.equipment?.()) : null;
  if (d.weighing && pk) {
    card.append(weightPanel(C, {
      spec: ex, weight: d.weight, equipment: C.equipment?.(), name: ex.name,
      onUse: (w) => { d.weight = w; d.weighing = false; redraw(); },
      onCancel: () => { d.weighing = false; redraw(); },
    }));
    return card;
  }

  card.append(el('div', { class: 'small', style: 'margin-top:4px', text:
    `${ex.sets} sets × ${ex.repTarget}${unitSuffix(ex)}${ex.perSide ? ' per side' : ''} · rest ${ex.rest}` }));
  if (ex.notes && d.how) card.append(el('div', { class: 'flow-how' }, [el('p', { text: ex.notes })]));

  // What to put on the bar, in gym-floor words — for the weight on the
  // stepper, not only the one the plan opened with (see load-line.js).
  const bd = d.weight === ex.weight ? ex.breakdown : liveBreakdown(ex, d.weight, C.equipment?.());
  card.append(loadBox(bd, hasWeight(ex, d.weight) ? d.weight : null, 'Pick a weight that feels like RPE 7',
    pk && (!allDone || d.more) ? () => { d.weighing = true; d.felt = null; redraw(); } : null));
  // One of the gym's plate machines: which one, and what it starts at.
  if (machineNote(ex.key)) card.append(el('div', { class: 'small muted', text: machineNote(ex.key) }));
  if (ex.suggested) {
    card.append(el('div', { class: 'small muted', text: 'Suggested start — adjust it until it feels like RPE 7.' }));
  }
  // A replacement says where its weight came from.
  if (ex.swap?.note) card.append(el('div', { class: 'small muted', text: ex.swap.note }));
  if (ex.standsIn?.theirCall) {
    card.append(el('div', { class: 'small muted', text: `Standing in for ${ex.standsIn.name} (${ex.standsIn.theirCall}).` }));
  }
  // What was logged on this lift last time, where the sets are entered.
  if (!ex.swap?.other) card.append(historyBox(C, ex.history, d, redraw));

  // Logged sets — tap to fix or delete.
  for (const s of ex.logged) {
    if (d.editing?.id === s.id) {
      card.append(setEditor(ex, s, d, redraw));
      continue;
    }
    const warm = s.kind === 'warmup';
    card.append(el('button', {
      class: 'logged-row',
      style: 'display:flex;width:100%;justify-content:space-between;align-items:center;gap:8px;'
        + 'margin:3px 0;padding:8px 10px;border:1px solid var(--line);border-radius:8px;'
        + 'background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;min-height:44px',
      'aria-label': `${warm ? 'Warm-up set' : `Set ${s.setIndex}`}: tap to fix or delete`,
      onclick: () => { d.editing = { id: s.id, weight: s.weight, reps: s.reps, confirmDelete: false }; redraw(); },
    }, [
      el('span', { class: 'small' + (warm ? ' muted' : ''), text:
        `${warm ? 'warm-up' : '✓'} ${s.weight != null ? fmt(s.weight) + ' lb × ' : ''}${fmt(s.reps)}${unitSuffix(ex)}`
        + `${s.pain >= 4 ? ` · pain ${s.pain}/10` : ''}` }),
      el('span', { class: 'small muted', style: 'flex:0 0 auto', text: 'fix ✎' }),
    ]));
  }

  if (d.coach) card.append(el('p', { class: 'small', style: 'margin:6px 0 0;color:var(--accent)', text: d.coach }));

  // All prescribed sets in: offer one more quietly instead of a full form.
  if (allDone && !d.more) {
    card.append(el('button', {
      class: 'btn sm', style: 'margin-top:8px', text: 'Log another set',
      onclick: () => { d.more = true; redraw(); },
    }));
    return card;
  }

  // No picker for this load (assistance, a carry, a landmine): the plain stepper.
  if (hasWeight(ex, d.weight) && !pk) {
    card.append(stepperRow('Weight', d.weight, {
      step: ex.step ?? 5, min: ex.load === 'bw' ? -300 : 0,
      onSet: (v) => { d.weight = v; redraw(); },
    }));
  }
  card.append(stepperRow(unitWord(ex), d.reps, { step: unitStep(ex), min: 0, onSet: (v) => { d.reps = v; redraw(); } }));

  if (d.felt) card.append(feltPanel(d, redraw));

  card.append(el('button', {
      class: 'btn primary wide', style: 'margin-top:10px', text: `Log set ${working.length + 1}`,
      onclick: async (ev) => {
        if (d.busy) return;
        d.busy = true; ev.target.disabled = true;
        const pains = {};
        if (d.felt && d.felt.areas.size) {
          const lvl = d.felt.level ?? 4;
          for (const a of d.felt.areas) pains['pain' + a] = lvl;
        }
        try {
          const r = await api('/api/set', {
            date: day.date, sessionKey: day.session.key, exerciseKey: ex.key,
            weight: hasWeight(ex, d.weight) ? d.weight : null, reps: d.reps,
            painBack: pains.painBack ?? 0, painHip: pains.painHip ?? 0, painShoulder: pains.painShoulder ?? 0,
          }, 'POST');
          d.coach = r.call || null;
          d.felt = null;
          d.more = false;
          if (r.stop) toast(r.call, 'stop');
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
    ex.canSwap && !ex.swap ? el('button', {
      class: 'btn sm', text: 'Change exercise',
      onclick: () => { d.picking = true; d.felt = null; redraw(); },
    }) : null,
    ex.notes ? el('button', {
      class: 'btn sm', text: d.how ? 'Hide how' : 'How to do it', 'aria-expanded': String(!!d.how),
      onclick: () => { d.how = !d.how; redraw(); },
    }) : null,
  ]));
  return card;
}

// Same editor as Full, Fast, Extended: steppers, Save, two-tap Delete, Cancel.
function setEditor(ex, s, d, redraw) {
  const { el, api, toast, render } = C;
  const e = d.editing;
  const box = el('div', { style: 'border:1px solid var(--accent);border-radius:10px;padding:9px 10px;margin:4px 0' });
  box.append(el('div', { class: 'small', style: 'font-weight:600;margin-bottom:4px', text: 'Fix this set' }));
  if (hasWeight(ex, e.weight)) {
    box.append(stepperRow('Weight', e.weight, {
      step: ex.step ?? 5, min: ex.load === 'bw' ? -300 : 0, onSet: (v) => { e.weight = v; redraw(); },
    }));
  }
  box.append(stepperRow(unitWord(ex), e.reps, { step: unitStep(ex), min: 0, onSet: (v) => { e.reps = v; redraw(); } }));

  const send = async (body, msg) => {
    try {
      const r = await api('/api/set/edit', { id: s.id, ...body }, 'POST');
      draft.delete(ex.key);
      lastSummary = null;
      toast(msg + (r.redecided ? ' Next-time weights recalculated.' : r.reopened ? ' Workout reopened.' : ''), 'ok');
      render();
    } catch (err) { toast(err.message, 'stop'); }
  };

  box.append(el('div', { class: 'row', style: 'margin-top:8px;gap:8px' }, [
    el('button', { class: 'btn primary', text: 'Save', onclick: () => send({ weight: e.weight, reps: e.reps }, 'Set fixed.') }),
    el('button', {
      class: 'btn', style: e.confirmDelete ? 'border-color:var(--stop);color:var(--stop)' : '',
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

function checklistCard(day) {
  const { el } = C;
  const body = el('div');
  day.session.checklist.forEach((item, i) => {
    // Per day AND per workout: two checklist days opened on one date must not
    // share their ticks.
    const key = `blk-cl:${day.date}:${day.session.key}:${i}`;
    const box = el('input', { type: 'checkbox' });
    box.checked = localStorage.getItem(key) === '1';
    const row = el('label', { class: 'check' + (box.checked ? ' on' : '') }, [box, el('span', { text: item })]);
    box.addEventListener('change', () => {
      localStorage.setItem(key, box.checked ? '1' : '0');
      row.classList.toggle('on', box.checked);
    });
    body.append(row);
  });
  if (day.session.circuit && (day.session.rounds ?? 1) > 1) {
    body.append(el('p', { class: 'small', style: 'margin:8px 0 0', text:
      `Circuit — ${day.session.rounds} rounds: go down the list once, then round again.` }));
  }
  if (day.session.circuitNote) body.append(el('p', { class: 'small muted', text: day.session.circuitNote }));
  return el('div', { class: 'card' }, [el('h2', { text: day.session.name }), body]);
}

function cardioCard(day) {
  const { el, api, toast, render } = C;
  const c = day.cardio;
  const card = el('div', { class: 'card' });
  card.append(el('h2', { text: c.type === 'run' ? 'Run' : 'Cardio' }));
  card.append(el('div', { style: 'font-size:15px;font-weight:700;color:var(--accent)', text: c.prescription ?? c.label }));
  if (c.type === 'run') {
    card.append(el('div', { class: 'small muted', text:
      `Run week ${c.runWeek} of 8. Runs only move up when your back and hip are 3/10 or less the morning after.` }));
  }
  // Only this workout's kind of cardio: with any workout openable on any day,
  // Saturday's logged run must not tick Monday's bike as done.
  const mine = (day.cardioLogged ?? []).filter((r) => r.type === c.type);
  for (const r of mine) {
    card.append(el('div', { class: 'small', style: 'margin-top:4px', text:
      `✓ Done${r.duration_sec ? ` · ${Math.round(r.duration_sec / 60)} min` : ''}` }));
  }
  if (!mine.length) {
    let minutes = c.minutes ?? 20;
    const form = el('div');
    const build = () => {
      form.innerHTML = '';
      form.append(stepperRow('Minutes', minutes, { step: 5, min: 0, onSet: (v) => { minutes = v; build(); } }));
      form.append(el('button', {
        class: 'btn primary', style: 'margin-top:8px', text: 'Log it',
        onclick: async (ev) => {
          ev.target.disabled = true;
          try {
            await api('/api/cardio', {
              date: day.date, type: c.type, detail: c.prescription ?? c.label,
              durationSec: minutes != null ? minutes * 60 : null, completed: true,
            }, 'POST');
            toast(c.type === 'run' ? 'Run logged. Tomorrow morning, rate your back and hip here.' : 'Cardio logged.', 'ok');
            render();
          } catch (e) { toast(e.message, 'stop'); ev.target.disabled = false; }
        },
      }));
    };
    build();
    card.append(form);
  }
  return card;
}

function runPainCard(run) {
  const { el, api, toast, render } = C;
  return el('div', { class: 'card', style: 'border-left:3px solid var(--warn)' }, [
    el('div', { style: 'font-size:14.5px;font-weight:600', text: `Morning after your run on ${run.date}: back and hip, worst of the two?` }),
    el('div', { class: 'small muted', style: 'margin:2px 0 6px', text: '3 or less and the runs move up next week.' }),
    el('div', { class: 'chips', style: 'flex-wrap:wrap' }, [0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => el('button', {
      class: 'chip sm', text: n === 8 ? '8+' : String(n),
      onclick: async () => {
        try {
          await api('/api/cardio/pain', { id: run.id, nextMorningPain: n }, 'POST');
          toast(n <= 3 ? 'Logged — that counts toward moving the runs up.' : 'Logged — the runs hold until it settles.', n <= 3 ? 'ok' : '');
          render();
        } catch (e) { toast(e.message, 'stop'); }
      },
    }))),
  ]);
}

function summaryCard(r) {
  const { el } = C;
  const card = el('div', { class: 'card' }, [
    el('div', { class: 'spread' }, [
      el('h2', { text: '✓ Finished. Next time:' }),
      el('button', { class: 'btn sm', text: '✕', onclick: (e) => { lastSummary = null; e.target.closest('.card').remove(); } }),
    ]),
    ...(r.summary ?? []).map((s) => el('p', { class: 'small muted', style: 'margin:2px 0', text: s })),
  ]);
  for (const dcn of r.decisions ?? []) {
    card.append(el('div', { style: 'padding:7px 0;border-top:1px solid var(--line)' }, [
      el('div', { class: 'spread' }, [
        el('strong', { style: 'font-size:14px', text: dcn.exercise }),
        el('span', { class: 'pill ' + (dcn.rule === 'GO UP' ? 'ok' : dcn.rule === 'STOP' ? 'stop' : dcn.rule === 'GO DOWN' || dcn.rule === 'SWAP' ? 'warn' : ''), text: dcn.rule }),
      ]),
      el('div', { class: 'small muted', text: dcn.reason }),
      dcn.call && dcn.rule !== 'HOLD' ? el('div', { class: 'small', text: dcn.call }) : null,
    ]));
  }
  return card;
}

// ------------------------------------------------------------ Progress tab

export async function viewBlockProgress() {
  const { el, api, setTopbar, collapsible } = C;
  const [dash, plan, dump] = await Promise.all([api('/api/dashboard'), api('/api/plan'), api('/api/export')]);
  setTopbar('Progress', 'where the 8-week block stands');
  const wrap = el('div');

  const counted = dash.attendance?.counted ?? 0;
  wrap.append(el('div', { class: 'card' }, [
    el('h2', { text: `Week ${dash.week} of ${dash.weeks}` }),
    el('p', { class: 'small', text: `${counted} of 48 sessions done.` }),
    el('p', { class: 'small', text:
      `Runs: week ${dash.runWeek} of 8${dash.behindBy ? ` — ${dash.behindBy} week${dash.behindBy === 1 ? '' : 's'} behind, `
        + 'held back until your back and hip settle the morning after' : '.'}` }),
  ]));

  // What goes on the bar next time, by training day.
  const states = new Map((dump.states ?? []).map((s) => [s.exercise_key, s]));
  for (const s of plan.sessions) {
    if (!s.exercises.length) continue;
    const body = el('div');
    let any = false;
    for (const ex of s.exercises) {
      const st = states.get(ex.key);
      if (!st || (st.working_weight == null && !st.last_decision)) continue;
      any = true;
      const dec = st.last_decision;
      body.append(el('div', { class: 'spread', style: 'padding:6px 0;border-bottom:1px solid var(--line)' }, [
        el('span', { class: 'small', style: 'flex:1', text: ex.name }),
        el('span', { class: 'small', style: 'font-weight:600', text: st.working_weight != null ? `${fmt(st.working_weight)} lb` : '—' }),
        dec ? el('span', { class: 'pill ' + (dec === 'GO UP' ? 'ok' : dec === 'STOP' ? 'stop' : dec === 'GO DOWN' || dec === 'SWAP' ? 'warn' : ''), text: dec }) : null,
      ]));
    }
    if (any) wrap.append(collapsible(`${s.day} — ${s.name}`, body));
  }

  wrap.append(await weighInCard());
  return wrap;
}
