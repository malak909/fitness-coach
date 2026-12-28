// Cardio on Today, in every program: log a run (or anything else) for today
// or an earlier day, see what is logged, and answer the morning-after question.
// The rules and wording live in core/cardio.mjs; this is the screen.

import { CARDIO_TYPES, FEELS, addDays } from './core/cardio.mjs';

let C = null; // { el, api, toast, render }
export function mountCardio(ctx) { C = ctx; }

// The form, while it is open. Kept across redraws so a tap does not wipe it.
let form = null;
let fixing = null; // { id, minutes, confirmDelete } for "Fix it"
export function resetCardio() { form = null; fixing = null; }

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const todayISO = () => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };

/**
 * What Today needs to know about cardio, fetched once per draw.
 *   open        the form is on screen: show formCard() and nothing else
 *   formCard()  the form
 *   top         nodes for the top of Today: the morning-after question(s), then what is logged today
 *   button(o)   a button that opens the form. o = { label, after, wide }
 * askPain false and freeOnly true are for the 8-week block, which asks about its
 * own runs and shows its own prescribed cardio.
 */
export async function cardioFor({ askPain = true, freeOnly = false } = {}) {
  const { api } = C;
  let data = { today: [], painOwed: [], lastRun: null, date: todayISO() };
  try { data = await api('/api/cardio/today'); } catch { /* Today still shows without it */ }
  return {
    open: !!form,
    formCard: () => formCard(data),
    top: [...(askPain ? data.painOwed.map(painCard) : []), ...data.today.filter((r) => !freeOnly || r.free).map(doneCard)],
    button: (o) => openButton(o),
    any: data.today.length > 0,
  };
}

function openButton({ label = 'Log a run or other cardio', after = null, wide = true, cls = 'btn' } = {}) {
  const { el, render } = C;
  return el('button', {
    class: `${cls}${wide ? ' wide' : ''}`, style: wide ? 'margin-top:8px' : '', text: label,
    onclick: () => {
      form = { type: after ? 'bike' : 'run', when: 'today', date: null, minutes: after ? 15 : 30, feel: 'steady', name: '', miles: '', notes: '', more: false, after };
      render();
      requestAnimationFrame(() => window.scrollTo(0, 0));
    },
  });
}

// ------------------------------------------------------------- the form

function formCard(data) {
  const { el, api, toast, render } = C;
  const f = form;
  const card = el('div', { class: 'card' });
  const draw = () => {
    card.innerHTML = '';
    const chips = (label, key, list) => el('div', {}, [
      el('div', { class: 'flow-label', style: 'margin-top:12px', text: label }),
      el('div', { class: 'chips', style: 'flex-wrap:wrap;margin-top:7px' }, list.map(([id, name]) => el('button', {
        class: 'chip sm' + (f[key] === id ? ' sel' : ''), text: name, 'aria-pressed': String(f[key] === id),
        onclick: () => { f[key] = id; draw(); },
      }))),
    ]);
    card.append(el('h2', { style: 'margin:0', text: 'Log cardio' }));
    card.append(el('p', { class: 'small muted', style: 'margin:2px 0 0', text: f.after ? `After ${f.after}` : 'Instead of a workout, or on top of one' }));
    card.append(chips('What was it', 'type', CARDIO_TYPES.map((t) => [t.id, t.name])));
    if (f.type === 'other') {
      const name = el('input', { type: 'text', maxlength: '40', placeholder: 'What was it? (hike, basketball...)', 'aria-label': 'What was it', value: f.name, style: 'margin-top:8px;width:100%' });
      name.addEventListener('input', () => { f.name = name.value; });
      card.append(name);
    }
    if (!f.after) {
      card.append(chips('When', 'when', [['today', 'Today'], ['yesterday', 'Yesterday'], ['other', 'Another day']]));
      if (f.when === 'other') {
        const d = el('input', { type: 'date', 'aria-label': 'Which day', max: data.date, value: f.date ?? addDays(data.date, -2), style: 'margin-top:8px;width:100%' });
        f.date = d.value;
        d.addEventListener('change', () => { f.date = d.value; });
        card.append(d);
      }
    }
    // Minutes: a stepper, with a quicker jump beside it.
    const step = (d) => el('button', { class: d === 1 || d === -1 ? 'step-btn' : 'btn sm', text: d === 1 ? '+' : d === -1 ? '−' : (d > 0 ? `+${d}` : `−${-d}`), 'aria-label': `${d > 0 ? 'Add' : 'Take off'} ${Math.abs(d)} minute${Math.abs(d) === 1 ? '' : 's'}`, onclick: () => { f.minutes = Math.max(1, f.minutes + d); draw(); } });
    card.append(el('div', { class: 'flow-label', style: 'margin-top:14px', text: 'Minutes' }));
    card.append(el('div', { class: 'row', style: 'gap:10px;flex-wrap:nowrap;align-items:center;margin-top:6px' }, [
      step(-5), step(-1), el('strong', { style: 'min-width:54px;text-align:center;font-size:24px', text: String(f.minutes) }), step(1), step(5),
    ]));
    card.append(chips('How hard', 'feel', FEELS.map((x) => [x, cap(x)])));

    if (f.more) {
      const miles = el('input', { type: 'number', inputmode: 'decimal', step: '0.1', min: '0', placeholder: 'Miles (optional)', 'aria-label': 'Miles', value: f.miles, style: 'margin-top:10px;width:100%' });
      miles.addEventListener('input', () => { f.miles = miles.value; });
      const notes = el('input', { type: 'text', maxlength: '200', placeholder: 'A note (optional)', 'aria-label': 'A note', value: f.notes, style: 'margin-top:8px;width:100%' });
      notes.addEventListener('input', () => { f.notes = notes.value; });
      card.append(miles, notes);
    } else {
      card.append(el('button', { class: 'flow-link', style: 'min-height:var(--tap);margin-top:6px', text: 'Add the distance or a note', onclick: () => { f.more = true; draw(); } }));
    }

    const type = CARDIO_TYPES.find((t) => t.id === f.type);
    card.append(el('button', {
      class: 'btn primary wide flow-go', style: 'margin-top:12px', text: `Log the ${type.verb}`,
      onclick: async (ev) => {
        const b = ev.currentTarget; b.disabled = true;
        const date = f.after || f.when === 'today' ? data.date : f.when === 'yesterday' ? addDays(data.date, -1) : f.date;
        try {
          const r = await api('/api/cardio/free', {
            type: f.type, name: f.name, date, minutes: f.minutes, feel: f.feel, miles: f.miles, notes: f.notes, after: f.after,
          }, 'POST');
          form = null;
          toast(`${r.head} logged.${r.note ? ' ' + r.note : ''}`, 'ok');
          render();
        } catch (e) { toast(e.message, 'stop'); b.disabled = false; }
      },
    }));
    card.append(el('button', { class: 'flow-link center', text: 'Cancel', onclick: () => { form = null; render(); } }));
    if (data.lastRun) {
      card.append(el('p', { class: 'small muted center', style: 'margin:4px 0 0', text:
        `Your last run was ${data.lastRun.minutes} minutes, ${data.lastRun.date === data.date ? 'today' : 'on ' + data.lastRun.when}.` }));
    }
  };
  draw();
  return card;
}

// ------------------------------------------------------------- what is logged today

function doneCard(row) {
  const { el, api, toast, render } = C;
  const card = el('div', { class: 'card tight' });
  const draw = () => {
    card.innerHTML = '';
    card.append(el('div', { class: 'flow-ok', style: 'font-size:16px', text: `✓ ${row.head}` }));
    const sub = [row.after ? `after ${row.after}` : null, row.sub, row.note].filter(Boolean).join(' · ');
    if (sub) card.append(el('div', { class: 'small muted', text: cap(sub) }));
    if (!row.free) return;
    if (fixing?.id !== row.id) {
      card.append(el('button', { class: 'flow-link', style: 'min-height:36px', text: 'Fix it', onclick: () => { fixing = { id: row.id, minutes: row.minutes ?? 30, confirmDelete: false }; draw(); } }));
      return;
    }
    const send = async (body, msg) => {
      try { await api('/api/cardio/free/edit', { id: row.id, ...body }, 'POST'); fixing = null; toast(msg, 'ok'); render(); }
      catch (e) { toast(e.message, 'stop'); }
    };
    const step = (d) => el('button', { class: 'step-btn', text: d > 0 ? '+' : '−', 'aria-label': d > 0 ? 'One more minute' : 'One minute less', onclick: () => { fixing.minutes = Math.max(1, fixing.minutes + d); draw(); } });
    card.append(el('div', { class: 'row', style: 'gap:10px;flex-wrap:nowrap;align-items:center;margin-top:8px' }, [
      el('span', { class: 'small', style: 'flex:0 0 66px;font-weight:600', text: 'Minutes' }), step(-1),
      el('strong', { style: 'min-width:54px;text-align:center;font-size:20px', text: String(fixing.minutes) }), step(1),
    ]));
    card.append(el('div', { class: 'row', style: 'margin-top:8px;gap:8px' }, [
      el('button', { class: 'btn primary', text: 'Save', onclick: () => send({ minutes: fixing.minutes }, 'Fixed.') }),
      el('button', {
        class: 'btn', style: fixing.confirmDelete ? 'border-color:var(--stop);color:var(--stop)' : '',
        text: fixing.confirmDelete ? 'Tap again to delete' : 'Delete',
        onclick: () => { if (!fixing.confirmDelete) { fixing.confirmDelete = true; draw(); return; } send({ remove: true }, 'Deleted.'); },
      }),
      el('button', { class: 'btn sm', text: 'Cancel', onclick: () => { fixing = null; draw(); } }),
    ]));
  };
  draw();
  return card;
}

// ------------------------------------------------------------- the morning after a run

function painCard(run) {
  const { el, api, toast, render } = C;
  return el('div', { class: 'card', style: 'border-left:3px solid var(--warn)' }, [
    el('div', { style: 'font-size:14.5px;font-weight:600', text: `The morning after your run on ${run.when}: back and hip, the worse of the two?` }),
    el('div', { class: 'small muted', style: 'margin:2px 0 6px', text: '0 is nothing. It goes in your weekly review and to your coach.' }),
    el('div', { class: 'chips', style: 'flex-wrap:wrap' }, [0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => el('button', {
      class: 'chip sm', text: n === 8 ? '8+' : String(n), 'aria-label': `${n === 8 ? '8 or more' : n} out of 10`,
      onclick: async () => {
        try {
          await api('/api/cardio/pain', { id: run.id, nextMorningPain: n }, 'POST');
          toast(n <= 3 ? 'Logged. That run sat fine.' : 'Logged. Keep the next run shorter or easier until it settles.', n <= 3 ? 'ok' : '');
          render();
        } catch (e) { toast(e.message, 'stop'); }
      },
    }))),
  ]);
}
