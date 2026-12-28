// Build your own program: name it, add workouts, pick the exercises, set the
// sets and reps. (What a program is and how it runs: core/own.mjs.)
//
// It opens inside the Programs tab and takes its place until Save or Cancel.

import { GROUPS, LIFTS } from './core/lifts.mjs';
import { OWN_LIMITS, REP_CHOICES, useOwn } from './core/own.mjs';
import { ownPrograms } from './core/programs.mjs';

let C = null; // { el, api, toast, render, program(), switchProgram(id), afterChange() }
export function mountOwn(ctx) { C = ctx; }

let B = null;          // the program being built, or null
let confirmDelete = null;
export const building = () => !!B;
export function resetOwn() { B = null; confirmDelete = null; }

const blankLift = (lift) => ({ lift, sets: 3, lo: 8, hi: 12 });
const dash = (lo, hi) => (lo === hi ? `${lo}` : `${lo}–${hi}`);

function open(def = null) {
  B = def
    ? { id: def.id, name: def.name, workouts: def.workouts.map((w) => ({ name: w.name ?? '', lifts: w.lifts.map((l) => ({ ...l })) })), at: 0, picking: false, q: '' }
    : { id: null, name: '', workouts: [{ name: '', lifts: [] }], at: 0, picking: false, q: '' };
  C.render();
  requestAnimationFrame(() => window.scrollTo(0, 0));
}

/** The programs built in the app, as rows for the Programs list, each with Change and Delete. */
export function ownRows(defs) {
  const { el, api, toast, render } = C;
  return ownPrograms().map((p) => ({
    ...p,
    actions: () => [
      el('button', { class: 'flow-link', style: 'min-height:var(--tap);display:block', text: `Change ${p.name}`, onclick: () => open(defs.find((d) => d.id === p.id)) }),
      el('button', {
        class: 'flow-link', style: 'min-height:var(--tap);display:block;color:var(--stop)',
        text: confirmDelete === p.id ? 'Tap again to delete it. Your logged sets stay.' : `Delete ${p.name}`,
        onclick: async () => {
          if (confirmDelete !== p.id) { confirmDelete = p.id; render(); return; }
          try {
            const r = await api('/api/own/delete', { id: p.id }, 'POST');
            confirmDelete = null;
            useOwn(r.ownPrograms);
            toast(`${p.name} is deleted. What you logged in it is kept.`, 'ok');
            await C.afterChange(r.program);
          } catch (e) { toast(e.message, 'stop'); }
        },
      }),
    ],
  }));
}

/** The "Add" card on the Programs tab. */
export function addCard() {
  const { el } = C;
  return el('div', { class: 'card flow-list' }, [
    el('div', { class: 'flow-label', text: 'Add' }),
    el('button', { class: 'flow-row', onclick: () => open() }, [
      el('span', { class: 'flow-tx' }, [el('strong', { text: 'Build your own program' }), el('span', { text: 'Name it, then pick the exercises, sets and reps' })]),
      el('span', { class: 'flow-chev', text: '›' }),
    ]),
  ]);
}

// ------------------------------------------------------------- the builder

export function builderView() {
  const { el, api, toast, render } = C;
  const root = el('div');
  const draw = () => {
    root.innerHTML = '';
    for (const n of B.picking ? picker(draw) : form(draw)) if (n) root.append(n);
  };

  function form() {
    const out = [];
    const w = B.workouts[B.at];
    const name = el('input', { type: 'text', maxlength: String(OWN_LIMITS.name), placeholder: 'Name it, like Push Pull Legs', 'aria-label': 'Program name', value: B.name, style: 'width:100%;margin-top:8px' });
    name.addEventListener('input', () => { B.name = name.value; });
    out.push(el('div', { class: 'card' }, [
      el('div', { class: 'flow-label accent', text: B.id ? 'Change your program' : 'Build your own program' }),
      name,
      el('p', { class: 'small muted', style: 'margin:8px 0 0', text:
        'Workouts are done in order, one each time you show up. Every exercise is straight sets at the reps you pick.' }),
    ]));

    // which workout is being edited
    const tabs = el('div', { class: 'chips', style: 'flex-wrap:wrap' }, B.workouts.map((x, i) => el('button', {
      class: 'chip sm' + (i === B.at ? ' sel' : ''), text: `Workout ${i + 1}${x.lifts.length ? ` · ${x.lifts.length}` : ''}`,
      'aria-pressed': String(i === B.at), onclick: () => { B.at = i; draw(); },
    })));
    if (B.workouts.length < OWN_LIMITS.workouts) {
      tabs.append(el('button', { class: 'chip sm', text: '+ Add a workout', onclick: () => { B.workouts.push({ name: '', lifts: [] }); B.at = B.workouts.length - 1; draw(); } }));
    }
    const wname = el('input', { type: 'text', maxlength: '24', placeholder: 'What is this day? Push, Legs... (optional)', 'aria-label': `Name of workout ${B.at + 1}`, value: w.name, style: 'width:100%;margin-top:10px' });
    wname.addEventListener('input', () => { w.name = wname.value; });
    const box = el('div', { class: 'card' }, [el('div', { class: 'flow-label', style: 'margin-bottom:7px', text: 'Workouts' }), tabs, wname]);

    if (!w.lifts.length) box.append(el('p', { class: 'small muted', style: 'margin:12px 0 0', text: 'No exercises in this workout yet.' }));
    w.lifts.forEach((l, i) => {
      const lift = LIFTS[l.lift];
      const step = (d) => el('button', { class: 'btn sm', text: d > 0 ? '+' : '−', 'aria-label': `${d > 0 ? 'One more set' : 'One set fewer'} of ${lift.name}`, onclick: () => { l.sets = Math.min(OWN_LIMITS.sets, Math.max(1, l.sets + d)); draw(); } });
      box.append(el('div', { class: 'own-lift' }, [
        el('div', { class: 'spread', style: 'align-items:center' }, [
          el('span', { class: 'flow-tx' }, [el('strong', { text: `${i + 1} · ${lift.name}` }), el('span', { text: lift.kit ?? '' })]),
          i > 0 ? el('button', { class: 'btn sm', text: '↑', 'aria-label': `Move ${lift.name} up`, onclick: () => { [w.lifts[i - 1], w.lifts[i]] = [w.lifts[i], w.lifts[i - 1]]; draw(); } }) : null,
          el('button', { class: 'btn sm', text: '✕', 'aria-label': `Remove ${lift.name}`, onclick: () => { w.lifts.splice(i, 1); draw(); } }),
        ]),
        el('div', { class: 'row', style: 'gap:8px;margin-top:6px;align-items:center' }, [
          step(-1), el('strong', { style: 'min-width:54px;text-align:center', text: `${l.sets} set${l.sets === 1 ? '' : 's'}` }), step(1),
        ]),
        el('div', { class: 'chips', style: 'flex-wrap:wrap;margin-top:6px' }, REP_CHOICES.map(([lo, hi]) => el('button', {
          class: 'chip sm' + (l.lo === lo && l.hi === hi ? ' sel' : ''), text: `${dash(lo, hi)} reps`, 'aria-pressed': String(l.lo === lo && l.hi === hi),
          onclick: () => { l.lo = lo; l.hi = hi; draw(); },
        }))),
      ]));
    });
    if (w.lifts.length < OWN_LIMITS.lifts) {
      box.append(el('button', { class: 'btn wide', style: 'margin-top:12px', text: 'Add an exercise', onclick: () => { B.picking = true; B.q = ''; draw(); window.scrollTo(0, 0); } }));
    }
    if (B.workouts.length > 1) {
      box.append(el('button', { class: 'flow-link center', text: `Remove workout ${B.at + 1}`, onclick: () => { B.workouts.splice(B.at, 1); B.at = Math.max(0, B.at - 1); draw(); } }));
    }
    out.push(box);

    const empty = B.workouts.findIndex((x) => !x.lifts.length);
    const hint = !B.name.trim() ? 'Give it a name to save it.' : empty >= 0 ? `Workout ${empty + 1} has no exercises yet.` : null;
    if (hint) out.push(el('p', { class: 'small muted center', style: 'margin:0 0 8px', text: hint }));
    out.push(el('button', {
      class: 'btn primary wide flow-go', text: B.id ? 'Save the changes' : 'Save the program',
      onclick: async (ev) => {
        const b = ev.currentTarget; b.disabled = true;
        try {
          const r = await api('/api/own/save', { id: B.id, name: B.name, workouts: B.workouts.map((x) => ({ name: x.name, lifts: x.lifts })) }, 'POST');
          const isNew = !B.id, saved = B.name.trim();
          useOwn(r.ownPrograms);
          B = null;
          toast(isNew ? `${saved} is saved. Tap Switch to start it.` : `${saved} is changed.`, 'ok');
          await C.afterChange(null);
        } catch (e) { toast(e.message, 'stop'); b.disabled = false; }
      },
    }));
    out.push(el('button', { class: 'flow-link center', text: 'Cancel', onclick: () => { B = null; render(); } }));
    return out;
  }

  function picker() {
    const w = B.workouts[B.at];
    const taken = new Set(w.lifts.map((l) => l.lift));
    const search = el('input', { type: 'search', placeholder: 'Search, like row or curl', 'aria-label': 'Search exercises', value: B.q, style: 'width:100%;margin-top:8px' });
    const results = el('div');
    const add = (id) => { w.lifts.push(blankLift(id)); B.picking = false; draw(); toast(`${LIFTS[id].name} added: 3 sets of 8–12. Change that on its row.`, 'ok'); };
    const liftRow = (id) => el('button', { class: 'flow-row', ...(taken.has(id) ? { disabled: '' } : {}), 'aria-label': `Add ${LIFTS[id].name}`, onclick: () => add(id) }, [
      el('span', { class: 'flow-tx' }, [el('strong', { text: LIFTS[id].name }), el('span', { text: taken.has(id) ? 'Already in this workout' : (LIFTS[id].kit ?? '') })]),
      el('span', { class: 'flow-chev', text: taken.has(id) ? '✓' : '+' }),
    ]);
    const fill = () => {
      results.innerHTML = '';
      const q = B.q.trim().toLowerCase();
      if (q) {
        const hits = Object.values(LIFTS).filter((l) => `${l.name} ${l.kit ?? ''}`.toLowerCase().includes(q)).slice(0, 30);
        results.append(el('div', { class: 'card flow-list' }, hits.length
          ? hits.map((l) => liftRow(l.id))
          : [el('p', { class: 'small muted', style: 'margin:8px 0', text: 'Nothing by that name. Try a shorter word, or look through the groups.' })]));
        return;
      }
      for (const g of Object.values(GROUPS)) {
        results.append(el('details', { class: 'card tight own-group' }, [
          el('summary', { text: `${g.title} · ${g.lifts.length}` }),
          ...g.lifts.map(liftRow),
        ]));
      }
    };
    search.addEventListener('input', () => { B.q = search.value; fill(); });
    fill();
    return [
      el('div', { class: 'card' }, [
        el('div', { class: 'flow-label accent', text: `Add to workout ${B.at + 1}` }),
        search,
        el('button', { class: 'flow-link center', text: 'Back to the program', onclick: () => { B.picking = false; draw(); } }),
      ]),
      results,
    ];
  }

  draw();
  return root;
}
