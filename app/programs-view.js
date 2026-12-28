// The Programs tab: which program is on, switching, and the list itself.
//
// Until 1.18 the switch was a row of chips at the top of the Plan tab, among
// the calculators and the rules. Tony asked for it on its own tab, "so I can
// add and delete anything else on there". Choosing a program is a decision,
// not something you look up.
//
// Taking a program off the list hides it; nothing is deleted. Each program
// keeps its own place and its whole log, so it comes back exactly as it was.

import { PROGRAMS } from './core/programs.mjs';

let C = null; // { el, api, toast, render, setTopbar, program(), switchProgram(id), extras?() }
export function mountPrograms(ctx) { C = ctx; }

let menu = null; // the program whose "⋮" is open
/** Fold any open "⋮" away: after a program is saved, deleted or switched. */
export function closeProgramMenu() { menu = null; }

/** Where each program stands, in a few words. A program that cannot say is left blank. */
async function statusOf(p) {
  const { api } = C;
  try {
    if (p.id === 'ffe') { const d = await api('/api/ffe/day'); return `Workout ${d.next} of 5 is next`; }
    if (p.rx) { const pr = await api(`/api/rx/progress?program=${p.id}`); return pr.everDone ? `${pr.nextLabel} is next` : 'Not started'; }
    if (p.id === 'block') {
      const b = (await api('/api/block')).block;
      if (!b) return 'Not started';
      const days = Math.floor((Date.now() - new Date(b.start_date + 'T12:00:00').getTime()) / 86400000);
      const week = Math.floor(days / 7) + 1;
      return week > 8 ? 'The 8 weeks are over' : `Week ${Math.max(1, week)} of 8`;
    }
    if (p.status) return await p.status();
  } catch { /* not started, or nothing to say */ }
  return p.id === 'block' ? 'Not started' : '';
}

export async function viewPrograms() {
  const { el, api, toast, render, setTopbar } = C;
  // Building or changing one of your own takes the tab until Save or Cancel.
  if (C.building?.()) { setTopbar('Programs', 'Your own program'); return C.builder(); }
  setTopbar('Programs', 'Switch, add or take one off the list');
  const wrap = el('div');
  const s = await api('/api/settings');
  const hidden = new Set(s.hiddenPrograms ?? []);
  const all = [...PROGRAMS, ...((await C.extras?.(s)) ?? [])];
  const on = C.program();
  const lines = Object.fromEntries(await Promise.all(all.map(async (p) => [p.id, await statusOf(p)])));
  const setHidden = async (next, msg) => {
    try { await api('/api/settings', { hiddenPrograms: [...next] }, 'POST'); menu = null; toast(msg, 'ok'); render(); }
    catch (e) { toast(e.message, 'stop'); }
  };

  const list = el('div', { class: 'card flow-list' }, [el('div', { class: 'flow-label', text: 'Your programs' })]);
  for (const p of all.filter((x) => !hidden.has(x.id) || x.id === on)) {
    const isOn = p.id === on;
    list.append(el('div', { class: 'flow-row plain prog-row' }, [
      el('span', { class: 'flow-tx' }, [el('strong', { text: p.name }), el('span', { text: lines[p.id] || p.blurb })]),
      isOn
        ? el('span', { class: 'pill ok', text: 'on now' })
        : el('button', { class: 'btn sm', text: 'Switch', 'aria-label': `Switch to ${p.name}`, onclick: () => C.switchProgram(p.id) }),
      el('button', {
        class: 'prog-more', text: '⋮', 'aria-label': `More about ${p.name}`, 'aria-expanded': String(menu === p.id),
        onclick: () => { menu = menu === p.id ? null : p.id; render(); },
      }),
    ]));
    if (menu === p.id) {
      list.append(el('div', { class: 'flow-how', style: 'margin:0 0 10px' }, [
        el('p', { text: p.blurb }),
        isOn
          ? el('p', { class: 'muted', text: 'This one is on. Switch to another program before taking it off the list.' })
          : el('button', {
              class: 'flow-link', style: 'min-height:var(--tap)', text: `Take ${p.name} off the list`,
              onclick: () => setHidden(new Set([...hidden, p.id]), `${p.name} is off the list. Its log is kept.`),
            }),
        isOn ? null : el('p', { class: 'muted', text: 'Nothing is deleted. Its log and its place are kept, and you can bring it back below.' }),
        ...(p.actions ? p.actions() : []),
      ]));
    }
  }
  wrap.append(list);
  wrap.append(el('p', { class: 'small muted', style: 'margin:0 4px 12px', text: 'Switching keeps your place in each program, and every set you logged.' }));

  const add = (await C.addCards?.()) ?? [];
  for (const n of add) wrap.append(n);

  const off = all.filter((p) => hidden.has(p.id) && p.id !== on);
  if (off.length) {
    const box = el('div', { class: 'card flow-list' }, [el('div', { class: 'flow-label', text: 'Taken off the list' })]);
    for (const p of off) {
      box.append(el('div', { class: 'flow-row plain' }, [
        el('span', { class: 'flow-tx' }, [el('strong', { text: p.name }), el('span', { text: 'Log kept' })]),
        el('button', {
          class: 'btn sm', text: 'Bring back', 'aria-label': `Bring ${p.name} back`,
          onclick: () => { const next = new Set(hidden); next.delete(p.id); setHidden(next, `${p.name} is back on the list.`); },
        }),
      ]));
    }
    wrap.append(box);
  }
  return wrap;
}
