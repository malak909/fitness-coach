// Views for the 8-week block, in the same shape as Full, Fast, Extended.
//
// Tony asked for the block to work exactly like the FFE screen: open the app,
// today's workout IS the page — warm-up, every exercise in order with the
// weight spelled out as the thing you physically do, sets logged inline with
// steppers, any logged set fixable with a tap, a Finish button that gives each
// lift its next-time call, then the cooldown. Same three tabs. The old
// session screen, Log, Review and Goals tabs are not used in this layout.
//
// Everything the block's rules need still reaches them: weight and reps per
// set, pain through the one-tap "felt off", and the run gate's next-morning
// pain, which is asked for on Today the morning after a run.

import { stepperRow, feltPanel, warmupCard, weighInCard } from './ffe-view.js';

let C = null; // { el, api, toast, render, collapsible, setTopbar }
export function mountBlock(ctx) { C = ctx; }

const draft = new Map();
let lastSummary = null;

const fmt = (n) => (n == null ? '—' : Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10));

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
    });
  }
  return draft.get(ex.key);
}

// ------------------------------------------------------------------- Today

export async function viewBlockToday() {
  const { el, api, toast, render, setTopbar } = C;
  // ?date=YYYY-MM-DD opens another day (back-logging a missed session).
  const day = await api(C.dayQuery ? C.dayQuery() : '/api/day');
  setTopbar(`${day.session.day} — ${day.session.name}`, `${day.weekLabel} · target RPE ${day.targetRpe}`);
  const wrap = el('div');

  // The run gate only moves the runs up when back and hip are 3/10 or less
  // the morning after. That answer has to be asked for, so it is, here.
  try {
    const dash = await api('/api/dashboard');
    for (const run of (dash.awaitingPain ?? []).filter((r) => r.date < day.date)) wrap.append(runPainCard(run));
  } catch { /* nothing awaiting */ }

  if (lastSummary) wrap.append(summaryCard(lastSummary));

  const done = day.status === 'done';
  if (done && !lastSummary) {
    wrap.append(el('div', { class: 'card' }, [
      el('h2', { text: 'Done for today' }),
      el('p', { class: 'small muted', text:
        'Next-time weights are set. To fix a set, tap it below — fixing it recalculates them.' }),
    ]));
  }

  if (day.session.rest) {
    wrap.append(el('div', { class: 'card' }, [
      el('h2', { text: day.session.name }),
      el('p', { class: 'small muted', text: day.session.focus || 'Rest day. Recovery is part of the program.' }),
    ]));
    if (day.cardio) wrap.append(cardioCard(day));
    return wrap;
  }

  if (!done) wrap.append(warmupCard(day.warmup, !day.exercises.some((e) => e.logged.length)));

  // Mobility days are a checklist, not sets.
  if (day.session.checklist) wrap.append(checklistCard(day));

  if (day.session.circuit && day.exercises.length) {
    wrap.append(el('div', { class: 'card tight' }, [
      el('p', { class: 'small', style: 'margin:0', text:
        `Circuit — ${day.session.rounds ?? 3} rounds: one set of each exercise in order, then go round again. `
        + 'Log each set as you do it.' }),
    ]));
  }

  day.exercises.forEach((ex, i) => wrap.append(exerciseCard(day, ex, i, done)));

  if (day.cardio) wrap.append(cardioCard(day));

  const logged = day.exercises.reduce((a, e) => a + e.logged.filter((s) => s.kind !== 'warmup').length, 0);
  const target = day.exercises.reduce((a, e) => a + (e.sets ?? 0), 0);
  if (!done && logged > 0) {
    wrap.append(el('div', { class: 'card' }, [
      el('div', { class: 'spread' }, [
        el('span', { class: 'small muted', text: `${logged} of ${target} sets logged` }),
        el('button', {
          class: 'btn primary', text: 'Finish workout',
          onclick: async (ev) => {
            ev.target.disabled = true;
            try {
              lastSummary = await api('/api/session/end',
                { date: day.date, sessionKey: day.session.key, status: 'done' }, 'POST');
              draft.clear();
              toast('Workout saved. Next-time weights are set.', 'ok');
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

function exerciseCard(day, ex, i, sessionDone) {
  const { el, api, toast, render } = C;
  const d = d4(ex);
  const working = ex.logged.filter((s) => s.kind !== 'warmup');
  const allDone = ex.setsRemaining === 0;
  const card = el('div', { class: 'card' + (allDone ? ' tight' : '') });
  const redraw = () => card.replaceWith(exerciseCard(day, ex, i, sessionDone));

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
  if (ex.replacedName) tags.push(el('span', { class: 'pill warn', text: `swapped for ${ex.replacedName}` }));
  if (tags.length) card.append(el('div', { class: 'row', style: 'gap:6px;margin-top:4px' }, tags));

  card.append(el('div', { class: 'small', style: 'margin-top:4px', text:
    `${ex.sets} sets × ${ex.repTarget}${unitSuffix(ex)}${ex.perSide ? ' per side' : ''} · rest ${ex.rest}` }));
  if (ex.notes) card.append(el('div', { class: 'small muted', text: ex.notes }));

  // What to put on the bar, in gym-floor words.
  card.append(el('div', {
    style: 'margin:8px 0 2px;font-size:15px;font-weight:700;color:var(--accent)',
    text: ex.breakdown?.plain ?? (ex.weight != null ? `${fmt(ex.weight)} lb` : 'Pick a weight that feels like RPE 7'),
  }));
  if (ex.suggested) {
    card.append(el('div', { class: 'small muted', text: 'Suggested start — adjust it until it feels like RPE 7.' }));
  }
  if (ex.standsIn?.theirCall) {
    card.append(el('div', { class: 'small muted', text: `Standing in for ${ex.standsIn.name} (${ex.standsIn.theirCall}).` }));
  }
  if (ex.previous?.sets?.length) {
    card.append(el('div', { class: 'small muted', text:
      `Last time (${ex.previous.date}): ${ex.previous.sets.map((s) => `${fmt(s.weight)}×${fmt(s.reps)}`).join(', ')}` }));
  }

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

  // A finished day shows its sets for fixing, not a form.
  if (sessionDone) return card;
  if (allDone && !d.more) {
    card.append(el('button', {
      class: 'btn sm', style: 'margin-top:8px', text: 'Log another set',
      onclick: () => { d.more = true; redraw(); },
    }));
    return card;
  }

  if (hasWeight(ex, d.weight)) {
    card.append(stepperRow('Weight', d.weight, {
      step: ex.step ?? 5, min: ex.load === 'bw' ? -300 : 0,
      onSet: (v) => { d.weight = v; redraw(); },
    }));
  }
  card.append(stepperRow(unitWord(ex), d.reps, { step: unitStep(ex), min: 0, onSet: (v) => { d.reps = v; redraw(); } }));

  if (d.felt) card.append(feltPanel(d, redraw));

  card.append(el('div', { class: 'row', style: 'margin-top:9px' }, [
    el('button', {
      class: 'btn primary', text: `Log set ${working.length + 1}`,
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
  const date = day.date;
  const body = el('div');
  day.session.checklist.forEach((item, i) => {
    const key = `blk-cl:${date}:${i}`;
    const box = el('input', { type: 'checkbox' });
    box.checked = localStorage.getItem(key) === '1';
    const row = el('label', { class: 'check' + (box.checked ? ' on' : '') }, [box, el('span', { text: item })]);
    box.addEventListener('change', () => {
      localStorage.setItem(key, box.checked ? '1' : '0');
      row.classList.toggle('on', box.checked);
    });
    body.append(row);
  });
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
  for (const r of day.cardioLogged ?? []) {
    card.append(el('div', { class: 'small', style: 'margin-top:4px', text:
      `✓ Done${r.duration_sec ? ` · ${Math.round(r.duration_sec / 60)} min` : ''}` }));
  }
  if (!(day.cardioLogged ?? []).length) {
    let minutes = 20;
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
      el('h2', { text: 'Next time' }),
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
