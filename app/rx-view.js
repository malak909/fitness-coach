// Views for Daily Grind and Shortcut to Shred: Today (the workout, logged
// inline), the Plan reference, and Progress.
//
// The same page Tony approved for the other two programs: open the app and
// today's workout is the page, top to bottom in the order you lift it, every
// card saying what to load in gym-floor words, a set logged in one tap, any
// logged set fixable, Finish, cooldown. Same three tabs.
//
// What is new on these cards, because these programs need it:
//   - the reps change every workout, so each card says where its weight came
//     from ("Estimated from your last time: 185 lb × 9");
//   - the last set of an exercise can be a drop set or a rest-pause, so the
//     card names the weight to drop to, and spells the steps out when that
//     set is the next one;
//   - Daily Grind is supersets, so its cards come in pairs under one heading.
//
// One file serves both programs; `program` says which ('grind' | 'shred').
//
// The exercise lists are not part of the app (core/rx-lists.mjs says why), so
// until the program file has been loaded on this device, each tab shows how
// to load it instead.

import { stepperRow, feltPanel, warmupCard, weighInCard } from './ffe-view.js';
import { swapPanel, swapLines } from './swap-picker.js';
import { rxBreakdown, lastSetPlan } from './core/rx-load.mjs';

let C = null; // { el, api, toast, render, collapsible, setTopbar, equipment }
export function mountRx(ctx) { C = ctx; }

// Each program keeps its own screen state, so switching between them on the
// Plan tab does not carry one's half-typed set into the other.
const screens = new Map();
function screenOf(program) {
  if (!screens.has(program)) screens.set(program, { draft: new Map(), lastSummary: null, picked: null });
  return screens.get(program);
}

const fmt = (n) => (n == null ? '—' : Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10));
const lower = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : '');
const WARMUP_NOTE =
  'From your original plan, built around your back, hip and shoulder. This program has no warm-up of its own.';
const RULE_PILL = { 'GO UP': 'ok', STOP: 'stop', 'GO DOWN': 'warn' };

// A lift turns up in more than one workout (and at different reps), so a
// card's draft belongs to the workout it is in.
function draftOf(v, day, slot) {
  const id = `${day.week}_${day.n}:${slot.key}`;
  if (!v.draft.has(id)) {
    const last = slot.logged[slot.logged.length - 1];
    v.draft.set(id, {
      weight: last ? last.weight : slot.weight,
      reps: last?.reps ?? Math.round((slot.repLow + slot.repHigh) / 2),
      picking: false, // the "can't do this" list is open
      felt: null,
      coach: null,
      busy: false,
      editing: null,
      more: false,
    });
  }
  return { id, d: v.draft.get(id) };
}

// Nothing to load: a band, or bodyweight with no weight added or taken off.
const hasWeight = (slot, w) => slot.load !== 'band' && !(slot.load === 'bw' && w == null);

// ---------------------------------------------------------- the program file

// Pick the file, hand its text to the app, say what was loaded. The same
// hidden-input approach as "Import backup", which is known to work in the
// Android app.
function pickProgramFile() {
  const { el, api, toast, render } = C;
  const input = el('input', { type: 'file', accept: '.json,application/json', style: 'display:none' });
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const r = await api('/api/rx/lists', { doc: await file.text() }, 'POST');
      for (const s of screens.values()) { s.draft.clear(); s.picked = null; s.lastSummary = null; }
      toast(`Loaded: ${r.names.join(' and ')}.`, 'ok');
      render();
    } catch (e) { toast(e.message, 'stop'); }
    finally { input.remove(); }
  });
  document.body.append(input);
  input.click();
}

// What a tab shows until the lists are on this device.
function loadCard(name) {
  const { el } = C;
  return el('div', { class: 'card' }, [
    el('h2', { text: `${name}: load your program file` }),
    el('p', { class: 'small', text:
      `The workouts for ${name} are not on this device yet. Its exercise lists come from Jim Stoppani's members' area, `
      + 'so they are not part of the published app. They are in your own program file.' }),
    el('button', { class: 'btn primary wide', text: 'Load the program file', onclick: pickProgramFile }),
    el('p', { class: 'small muted', style: 'margin:10px 0 0', text:
      'Pick the file called "Stoppani programs (private).json". One file covers Daily Grind and Shortcut to Shred, '
      + 'and it is a one-time step: the lists are then saved on this device with your logs.' }),
  ]);
}

// ------------------------------------------------------------------- Today

export async function viewRxToday(program) {
  const { el, api, toast, render, setTopbar, collapsible } = C;
  const v = screenOf(program);
  const at = v.picked ? `&week=${v.picked.week}&n=${v.picked.n}` : '';
  const day = await api(`/api/rx/day?program=${program}${at}`);
  if (!day.loaded) {
    setTopbar(day.name, 'Program file not loaded yet');
    return el('div', {}, [loadCard(day.name)]);
  }
  setTopbar(day.label, day.supersets
    ? `${day.name} · ${day.head.reps} reps`
    : `${day.head.focus} · ${day.head.reps} reps`);
  const wrap = el('div');

  wrap.append(switcher(program, day));
  if (v.lastSummary) wrap.append(summaryCard(v, v.lastSummary));

  // One workout a day: once today's is finished the page is "done" plus a
  // look at the next one, not another form to fill in.
  if (day.sessionDone) {
    if (!v.lastSummary) {
      wrap.append(el('div', { class: 'card' }, [
        el('h2', { text: 'Done for today' }),
        el('p', { class: 'small muted', text:
          'Today\'s workout is finished. To fix a set, tap its week and number above.' }),
      ]));
    }
    if (day.weekNote) wrap.append(el('div', { class: 'card tight' }, [el('p', { class: 'small', style: 'margin:0', text: day.weekNote })]));
    const preview = el('div');
    for (const s of day.slots) {
      preview.append(el('div', { class: 'spread', style: 'padding:6px 0;border-bottom:1px solid var(--line)' }, [
        el('span', { class: 'small', style: 'flex:1', text: `${s.tag} · ${s.name}` }),
        el('span', { class: 'small muted', style: 'flex:0 0 auto', text: `${s.sets} × ${s.repTarget}` }),
      ]));
    }
    wrap.append(collapsible(`Up next: ${day.label}, ${day.head.reps} reps`, preview));
    return wrap;
  }

  if (day.weekNote) {
    wrap.append(el('div', { class: 'card tight' }, [el('p', { class: 'small', style: 'margin:0', text: day.weekNote })]));
  }

  const fresh = day.progress.setsLogged === 0;
  wrap.append(warmupCard(day.warmup, fresh, WARMUP_NOTE));

  // How today works, in the program's own terms. Open until the first set.
  const how = el('div');
  day.method.forEach((line, i) => how.append(el('p', {
    class: 'small', style: i === 0 ? 'margin:2px 0 6px;font-weight:600' : 'margin:4px 0', text: i === 0 ? line : '· ' + line,
  })));
  wrap.append(collapsible(`Today: ${day.head.reps} reps · ${day.head.techLabel}`, how, fresh));

  if (day.supersets) {
    // Pairs under one heading, in the order they now stand.
    const groups = [];
    for (const s of day.slots) {
      const last = groups[groups.length - 1];
      if (last && last.no === s.group) last.slots.push(s);
      else groups.push({ no: s.group, slots: [s] });
    }
    for (const g of groups) {
      const box = el('div', { class: 'superset' });
      const a = g.slots[0];
      box.append(el('div', { class: 'superset-head' }, [
        el('strong', { text: `Superset ${g.no}` }),
        el('span', { class: 'small muted', text:
          `${a.sets} rounds · A, then B with no rest, then rest 30–60 sec` }),
      ]));
      for (const s of g.slots) box.append(liftCard(program, day, s));
      wrap.append(box);
    }
  } else {
    for (const s of day.slots) wrap.append(liftCard(program, day, s));
  }

  const unit = lower(day.unit);
  if (day.thisWorkoutDone) {
    wrap.append(el('div', { class: 'card tight' }, [
      el('p', { class: 'small muted', style: 'margin:0', text:
        `${day.label} is finished. Fixing, deleting or adding a set works its weights out again.` }),
    ]));
  } else if (day.progress.setsLogged > 0) {
    // Only once something is logged: ending an empty workout is a misclick.
    wrap.append(el('div', { class: 'card' }, [
      el('div', { class: 'spread' }, [
        el('span', { class: 'small muted', text:
          `${day.progress.setsLogged} of ${day.progress.setsTotal} sets · ${day.progress.liftsDone} of ${day.progress.liftsTotal} lifts done` }),
        el('button', {
          class: 'btn primary', text: `Finish ${unit} ${day.n}`,
          onclick: async (ev) => {
            ev.target.disabled = true;
            try {
              v.lastSummary = await api('/api/rx/end', { program, week: day.week, n: day.n }, 'POST');
              v.draft.clear();
              v.picked = null; // back to the schedule: the next workout is up
              toast('Workout saved.', 'ok');
              render();
            } catch (e) { toast(e.message, 'stop'); ev.target.disabled = false; }
          },
        }),
      ]),
    ]));
  }

  wrap.append(collapsible(day.cooldown.title, el('p', { class: 'small', text: day.cooldown.text })));
  return wrap;
}

// Open any workout of any week. The schedule still decides what is "next";
// this is for the day the gym is busy, or for looking ahead.
function switcher(program, day) {
  const { el, render } = C;
  const v = screenOf(program);
  const go = (week, n) => {
    if (week === day.week && n === day.n) return;
    v.picked = { week, n };
    v.lastSummary = null;
    v.draft.clear();
    render();
  };
  const row = (label, chips) => el('div', { style: 'margin-top:2px' }, [
    el('div', { class: 'small', style: 'font-weight:600;margin:4px 0 5px', text: label }),
    el('div', { class: 'chips', style: 'flex-wrap:wrap' }, chips),
  ]);
  const weeks = [];
  for (let w = 1; w <= day.weeks; w++) {
    const now = w === day.next.week;
    weeks.push(el('button', {
      class: 'chip sm' + (w === day.week ? ' sel' : ''),
      text: now ? `${w} ·now` : String(w),
      'aria-label': `Week ${w}${now ? ', the week you are in' : ''}`,
      onclick: () => go(w, now ? day.next.n : 1),
    }));
  }
  const days = [];
  for (let n = 1; n <= day.perWeek; n++) {
    const next = day.week === day.next.week && n === day.next.n;
    const done = day.doneInWeek[n - 1];
    days.push(el('button', {
      class: 'chip sm' + (n === day.n ? ' sel' : ''),
      text: `${n}${done ? ' ✓' : ''}${next ? ' ·next' : ''}`,
      'aria-label': `${day.unit} ${n}${done ? ', done' : ''}${next ? ', next in order' : ''}`,
      onclick: () => go(day.week, n),
    }));
  }
  return el('div', { class: 'card tight' }, [row('Week', weeks), row(day.unit, days)]);
}

function liftCard(program, day, slot) {
  const { el, api, toast, render } = C;
  const v = screenOf(program);
  const { id, d } = draftOf(v, day, slot);
  const allDone = slot.setsRemaining === 0;
  const card = el('div', { class: 'card' + (allDone ? ' tight' : '') });
  const redraw = () => card.replaceWith(liftCard(program, day, slot));

  card.append(el('div', { class: 'spread' }, [
    el('strong', { style: 'font-size:15px', text: `${slot.tag} · ${slot.name}` }),
    el('span', {
      class: 'pill' + (allDone ? ' ok' : ''), style: 'flex:0 0 auto',
      text: allDone ? `${slot.logged.length} sets ✓` : `set ${slot.logged.length + 1} of ${slot.sets}`,
    }),
  ]));

  // "Can't do this": change the card for today, or change it back. Always
  // addressed to the lift the program called for in this slot.
  const change = async (body, msg) => {
    try {
      await api('/api/rx/swap', { program, week: day.week, n: day.n, slot: slot.plannedKey, ...body }, 'POST');
      v.draft.delete(id);
      v.lastSummary = null;
      toast(msg, 'ok');
      render();
    } catch (e) {
      // Thrown on, so the list can let go of its "busy" and take another tap.
      if (d.picking) throw e;
      toast(e.message, 'stop');
    }
  };
  for (const line of swapLines(C, {
    swap: slot.swap,
    later: slot.later,
    onBack: slot.swap && slot.canSwap ? () => change({ action: 'undo' }, 'The planned lift is back.') : null,
    onOrder: slot.later ? () => change({ action: 'undo_later' }, 'Back in order.') : null,
  })) card.append(line);

  if (d.picking) {
    const lastOne = slot.order === day.slots.length
      || (slot.group != null && slot.group === day.slots[day.slots.length - 1].group);
    card.append(swapPanel(C, {
      load: () => api(`/api/rx/swaps?program=${program}&week=${day.week}&n=${day.n}&slot=${slot.plannedKey}`),
      onPick: (key) => change({ action: 'swap', optionKey: key }, 'Swapped for today.'),
      onLater: slot.later || lastOne ? null : () => change({ action: 'later' }, 'Moved to the end of today.'),
      laterText: slot.group != null
        ? 'Moves this superset, both exercises, to the end of today. Nothing else changes.'
        : undefined,
      onOther: (name) => change({ action: 'other', name }, 'Logged as something else for today.'),
      onClose: () => { d.picking = false; redraw(); },
    }));
    return card;
  }

  // The dose, and what comes straight after a set.
  const then = slot.group == null ? '1 min of cardio after each set'
    : slot.pos === 'A' ? `then straight to ${slot.partner?.tag ?? 'B'}`
    : 'then rest 30–60 sec';
  card.append(el('div', { class: 'small', style: 'margin-top:4px', text:
    `${slot.sets} sets × ${slot.repTarget} reps · ${then}` }));
  if (slot.cue) card.append(el('div', { class: 'small muted', text: slot.cue }));
  if (slot.note) card.append(el('div', { class: 'small muted', text: slot.note }));
  if (slot.caution) card.append(el('div', { class: 'small warn-text', style: 'margin-top:3px', text: slot.caution }));

  // What to load, for the weight on the stepper, not only the one the card
  // opened with: worked out again here, by the same function the engine used.
  const equipment = C.equipment?.() ?? undefined;
  const bd = d.weight === slot.weight ? slot.breakdown : rxBreakdown(slot, d.weight, equipment, slot);
  card.append(el('div', { style: 'margin:8px 0 2px;font-size:15px;font-weight:700;color:var(--accent)', text: bd.plain }));
  // One line on where that number came from: the sets it was worked out from.
  if (slot.basisNote) card.append(el('div', { class: 'small muted', text: slot.basisNote }));
  if (slot.swap?.note) card.append(el('div', { class: 'small muted', text: slot.swap.note }));
  if (slot.load === 'bw' && d.weight == null && !slot.logged.length) {
    card.append(el('div', { class: 'small muted', text:
      `Past ${slot.repHigh} reps, add weight. Short of ${slot.repLow}, take off some of your bodyweight, or just get what you can.` }));
  }

  // The last set. One line while it is still ahead; the steps, set apart,
  // when it is the set about to be done.
  const last = allDone ? null : lastSetPlan(slot.tech, slot, d.weight, equipment);
  if (last) {
    const isNext = slot.logged.length === slot.sets - 1;
    if (isNext) {
      card.append(el('div', { class: 'lastset now' }, [
        el('div', { style: 'font-weight:700;font-size:13.5px', text: `Set ${slot.sets} is the last one: ${last.label}` }),
        el('div', { class: 'small', style: 'margin-top:2px', text: last.text }),
        last.because ? el('div', { class: 'small muted', text: last.because }) : null,
      ]));
    } else {
      card.append(el('div', { class: 'lastset' }, [
        el('span', { class: 'small', text: `Last set: ${last.short}.` }),
      ]));
    }
  }

  // Logged sets. Tap one to fix it.
  for (const s of slot.logged) {
    if (d.editing?.id === s.id) {
      card.append(setEditor(program, v, id, slot, s, d, redraw));
      continue;
    }
    card.append(el('button', {
      class: 'logged-row',
      style: 'display:flex;width:100%;justify-content:space-between;align-items:center;gap:8px;'
        + 'margin:3px 0;padding:8px 10px;border:1px solid var(--line);border-radius:8px;'
        + 'background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;min-height:44px',
      'aria-label': `Set ${s.setIndex}: tap to fix or delete`,
      onclick: () => { d.editing = { id: s.id, weight: s.weight, reps: s.reps, confirmDelete: false }; redraw(); },
    }, [
      el('span', { class: 'small', text:
        `✓ ${s.weight != null ? fmt(s.weight) + ' lb × ' : ''}${fmt(s.reps)}${s.weight == null ? ' reps' : ''}`
        + `${s.pain >= 4 ? ` · pain ${s.pain}/10` : ''}` }),
      el('span', { class: 'small muted', style: 'flex:0 0 auto', text: 'fix ✎' }),
    ]));
  }

  if (d.coach) card.append(el('p', { class: 'small', style: 'margin:6px 0 0;color:var(--accent)', text: d.coach }));

  // Every planned set is in: offer one more quietly instead of a full form.
  if (allDone && !d.more) {
    card.append(el('button', {
      class: 'btn sm', style: 'margin-top:8px', text: 'Log another set',
      onclick: () => { d.more = true; redraw(); },
    }));
    return card;
  }

  if (hasWeight(slot, d.weight)) {
    card.append(stepperRow('Weight', d.weight, {
      step: slot.step ?? 5, min: slot.load === 'bw' ? -300 : 0,
      onSet: (v2) => { d.weight = v2; redraw(); },
    }));
  }
  card.append(stepperRow('Reps', d.reps, { step: 1, min: 0, onSet: (v2) => { d.reps = v2; redraw(); } }));

  if (d.felt) card.append(feltPanel(d, redraw));

  const setNo = slot.logged.length + 1;
  card.append(el('div', { class: 'row', style: 'margin-top:9px' }, [
    el('button', {
      class: 'btn primary', text: `Log set ${setNo}`,
      onclick: async (ev) => {
        if (d.busy) return;
        d.busy = true; ev.target.disabled = true;
        const pains = {};
        if (d.felt && d.felt.areas.size) {
          const lvl = d.felt.level ?? 4;
          for (const a of d.felt.areas) pains['pain' + a] = lvl;
        }
        try {
          const r = await api('/api/rx/set', {
            program, week: day.week, n: day.n, key: slot.key,
            weight: hasWeight(slot, d.weight) ? d.weight : null, reps: d.reps,
            painBack: pains.painBack ?? 0, painHip: pains.painHip ?? 0, painShoulder: pains.painShoulder ?? 0,
          }, 'POST');
          d.coach = r.reply;
          d.felt = null;
          d.more = false;
          if (r.stop) toast(r.reply, 'stop');
          else if (r.redecided) toast('Set added. Weights worked out again.', 'ok');
          render();
        } catch (e) { toast(e.message, 'stop'); }
        d.busy = false;
      },
    }),
    el('button', {
      class: 'btn sm' + (d.felt ? ' warn' : ''),
      text: d.felt ? 'never mind' : 'felt off',
      onclick: () => { d.felt = d.felt ? null : { areas: new Set(), level: null }; redraw(); },
    }),
    // Bodyweight: no stepper until weight is added or taken off.
    slot.load === 'bw' && d.weight == null ? el('button', {
      class: 'btn sm', text: 'add weight',
      onclick: () => { d.weight = 0; redraw(); },
    }) : null,
    // The equipment is taken: open the list of what to do instead. Only
    // before a set is logged, and not on a card that is already a swap.
    slot.canSwap && !slot.swap ? el('button', {
      class: 'btn sm', text: 'can\'t do this',
      onclick: () => { d.picking = true; d.felt = null; redraw(); },
    }) : null,
  ]));
  return card;
}

// Same editor as the other programs: steppers, Save, two-tap Delete, Cancel.
function setEditor(program, v, id, slot, s, d, redraw) {
  const { el, api, toast, render } = C;
  const e = d.editing;
  const box = el('div', { style: 'border:1px solid var(--accent);border-radius:10px;padding:9px 10px;margin:4px 0' });
  box.append(el('div', { class: 'small', style: 'font-weight:600;margin-bottom:4px', text: 'Fix this set' }));
  if (hasWeight(slot, e.weight)) {
    box.append(stepperRow('Weight', e.weight, {
      step: slot.step ?? 5, min: slot.load === 'bw' ? -300 : 0, onSet: (x) => { e.weight = x; redraw(); },
    }));
  }
  box.append(stepperRow('Reps', e.reps, { step: 1, min: 0, onSet: (x) => { e.reps = x; redraw(); } }));

  const send = async (body, msg) => {
    try {
      const r = await api('/api/rx/set/edit', { id: s.id, ...body }, 'POST');
      v.draft.delete(id);
      v.lastSummary = null;
      toast(msg + (r.redecided ? ' Weights worked out again.' : r.reopened ? ' Workout reopened.' : ''), 'ok');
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

function summaryCard(v, r) {
  const { el } = C;
  const card = el('div', { class: 'card' }, [
    el('div', { class: 'spread' }, [
      el('h2', { text: `${r.label}: done` }),
      el('button', { class: 'btn sm', text: '✕', onclick: (e) => { v.lastSummary = null; e.target.closest('.card').remove(); } }),
    ]),
    ...r.summary.map((s) => el('p', { class: 'small muted', style: 'margin:2px 0', text: s })),
  ]);
  for (const dcn of r.decisions) {
    card.append(el('div', { style: 'padding:7px 0;border-top:1px solid var(--line)' }, [
      el('div', { class: 'spread' }, [
        el('strong', { style: 'font-size:14px', text: dcn.name }),
        el('span', { class: 'pill ' + (RULE_PILL[dcn.rule] ?? ''), style: 'flex:0 0 auto', text: dcn.rule }),
      ]),
      dcn.swapped ? el('div', { class: 'small warn-text', text: `Today only, instead of ${dcn.swapped}` }) : null,
      el('div', { class: 'small muted', text: dcn.reason }),
      dcn.call ? el('div', { class: 'small', text: dcn.call }) : null,
    ]));
  }
  return card;
}

// ---------------------------------------------------------------- Plan tab

export async function viewRxPlan(program, topCard) {
  const { el, api, setTopbar, collapsible } = C;
  const p = await api(`/api/rx/plan?program=${program}`);
  setTopbar('The program', `${p.name} · ${p.author}`);
  const wrap = el('div');

  // The plate calculator, handed in by ui.js so every program shares one.
  if (topCard) wrap.append(topCard);

  const line = (text) => el('p', { class: 'small', style: 'margin:4px 0', text: '· ' + text });
  const sub = (text) => el('p', { class: 'small', style: 'margin:12px 0 4px;font-weight:600', text });
  const card = el('div', { class: 'card' }, [
    el('h2', { text: 'How it runs' }),
    el('p', { class: 'small muted', style: 'margin:-6px 0 6px', text: p.tagline }),
    ...p.how.map(line),
  ]);

  card.append(sub('The reps, week by week'));
  card.append(schemeTable(p));

  if (p.why?.length) {
    card.append(sub('Why it works, in Jim\'s terms'));
    for (const w of p.why) card.append(line(w));
  }
  for (const [label, text] of p.facts ?? []) {
    card.append(el('p', { class: 'small', style: 'margin:6px 0 0' }, [el('strong', { text: `${label}: ` }), text]));
  }
  card.append(sub('What the program leaves out, and what the app does about it'));
  for (const g of p.gaps ?? []) card.append(line(g));
  card.append(el('p', { class: 'small muted', style: 'margin-top:8px', text: p.liftNotes }));
  card.append(el('p', { class: 'small muted', text: p.source }));
  wrap.append(card);

  // No lists on this device: the rules above still stand, and this is how to
  // get the workouts.
  if (!p.loaded) {
    wrap.append(loadCard(p.name));
    return wrap;
  }

  const dayBlock = (d, withHead) => {
    const body = el('div');
    if (withHead) {
      body.append(el('div', { class: 'small', style: 'font-weight:700;margin:10px 0 2px', text:
        `${d.label} · ${d.focus} · ${d.reps} reps` }));
    }
    for (const it of d.items) {
      body.append(el('div', { class: 'spread', style: 'padding:6px 0;border-bottom:1px solid var(--line)' }, [
        el('span', { class: 'small', style: 'flex:1', text: `${it.tag} · ${it.name}` }),
        el('span', { class: 'small muted', style: 'flex:0 0 auto', text: withHead ? `${it.sets} × ${it.reps}` : `${it.sets} sets` }),
      ]));
    }
    return body;
  };

  if (p.supersets) {
    // The exercises are the same every week; only the reps move (table above).
    for (const d of p.weeks[0].days) {
      const body = dayBlock(d, false);
      body.append(el('p', { class: 'small muted', style: 'margin:6px 0 0', text:
        'A, then B with no rest, then rest 30–60 seconds. The reps for each week are in the table above.' }));
      wrap.append(collapsible(d.label, body));
    }
  } else {
    for (const w of p.weeks) {
      const body = el('div');
      for (const d of w.days) body.append(dayBlock(d, true));
      wrap.append(collapsible(`Week ${w.week}${w.phase ? ` · phase ${w.phase}` : ''}`, body));
    }
  }

  wrap.append(el('div', { class: 'card tight' }, [
    el('div', { class: 'spread', style: 'align-items:center' }, [
      el('span', { class: 'small muted', style: 'flex:1', text:
        'These workouts came from your program file. Load it again only if you are given a newer one.' }),
      el('button', { class: 'btn sm', style: 'flex:0 0 auto', text: 'Load a file', onclick: pickProgramFile }),
    ]),
  ]));
  return wrap;
}

// The rep scheme as the program's own table.
function schemeTable(p) {
  const { el } = C;
  const cell = (text, head = false) => el(head ? 'th' : 'td', { text });
  const rows = [];
  if (p.supersets) {
    rows.push(el('tr', {}, [cell('Week', true), ...p.weeks[0].days.map((d) => cell(String(d.n), true))]));
    for (const w of p.weeks) {
      rows.push(el('tr', {}, [
        cell(String(w.week), true),
        ...w.days.map((d) => cell(d.reps + (d.tech === 'drop' ? ' *' : d.tech === 'restpause' ? ' ^' : ''))),
      ]));
    }
  } else {
    rows.push(el('tr', {}, [cell('Week', true), cell('Days 1–3', true), cell('Days 4–6', true)]));
    for (const w of p.weeks) {
      rows.push(el('tr', {}, [cell(String(w.week), true), cell(w.days[0].reps), cell(w.days[3].reps)]));
    }
  }
  const box = el('div', {}, [el('table', { class: 'scheme' }, rows)]);
  if (p.supersets) {
    box.append(el('p', { class: 'small muted', style: 'margin:4px 0 0', text:
      'Across the top: workout 1 to 5.  * drop set on the last set.  ^ rest-pause on the last set.' }));
  }
  return box;
}

// ------------------------------------------------------------ Progress tab

export async function viewRxProgress(program) {
  const { el, api, setTopbar, collapsible } = C;
  const pr = await api(`/api/rx/progress?program=${program}`);
  setTopbar('Progress', pr.name);
  const wrap = el('div');
  if (!pr.loaded) {
    wrap.append(loadCard(pr.name));
    return wrap;
  }

  // How far in. Sentences, not a dashboard.
  wrap.append(el('div', { class: 'card' }, [
    el('h2', { text: pr.everDone ? `Week ${pr.week} of ${pr.weeks}` : 'Nothing logged yet' }),
    el('p', { class: 'small', text: pr.everDone
      ? `${pr.doneCount} of ${pr.total} workouts done. Next up: ${pr.nextLabel}.`
      : `${pr.total} workouts over ${pr.weeks} weeks. Progress shows up here after the first one.` }),
    pr.everDone ? el('p', { class: 'small muted', text: `${pr.lastSeven} in the last seven days.` }) : null,
  ]));

  // What was done last on each lift of this week: the number to beat.
  for (const s of pr.sections) {
    if (!s.lifts.some((l) => l.last)) continue;
    const body = el('div');
    for (const l of s.lifts) {
      body.append(el('div', { style: 'padding:6px 0;border-bottom:1px solid var(--line)' }, [
        el('div', { class: 'small', style: 'font-weight:600', text: l.name }),
        el('div', { class: 'small muted', text: l.last ?? 'Not done yet' }),
      ]));
    }
    wrap.append(collapsible(`${s.title}${s.done ? ' ✓' : ''}: last time on each lift`, body, s.current));
  }

  wrap.append(await weighInCard());

  let rows = [];
  try { rows = (await api('/api/checkin')).rows ?? []; } catch { /* none yet */ }
  const weights = rows.filter((c) => c.bodyweight != null);
  if (weights.length) {
    const first = weights[0], lastW = weights[weights.length - 1];
    const delta = Math.round((lastW.bodyweight - first.bodyweight) * 10) / 10;
    wrap.append(el('div', { class: 'card' }, [
      el('h2', { text: 'Bodyweight' }),
      el('p', { class: 'small', text:
        `${fmt(lastW.bodyweight)} lb as of ${lastW.date}`
        + (weights.length > 1 ? `, ${delta === 0 ? 'flat' : (delta > 0 ? 'up ' : 'down ') + Math.abs(delta) + ' lb'} since ${first.date}.` : '.') }),
    ]));
  }
  return wrap;
}
