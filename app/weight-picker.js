// The weight picker on a workout card: tap plates onto the bar, tap the pair
// of dumbbells, or set the pin. The app does the adding. (Sums: core/pick.mjs.)
//
// It opens in place of the card's form, the same way "Change exercise" does,
// and hands back one number: the weight the card then logs.

import { pickerKind, platesInfo, totalOf, pileFor, rackOf, stackStep } from './core/pick.mjs';
import { loadBreakdown } from './core/progression.mjs';
import { barbellSvg } from './plates.js';

export { pickerKind };

const fmt = (n) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10));

/**
 * spec       { key, load, sides?, bar?, barWeight? }: the exercise as the day API describes it
 * weight     the weight on the card now, or null
 * equipment  the gym profile, or null for the default gym
 * name       what is being loaded, for the heading
 * onUse(w)   the weight chosen;  onCancel()
 */
export function weightPanel({ el }, { spec, weight, equipment, name, onUse, onCancel }) {
  const kind = pickerKind(spec, equipment);
  const box = el('div', { class: 'wpick' });
  const say = (w) => {
    try { return loadBreakdown(spec, w, { equipment: equipment ?? undefined }).plain; } catch { return `${fmt(w)} lb`; }
  };
  const foot = (w, label) => [
    el('button', {
      class: 'btn primary wide', style: 'margin-top:12px', text: label,
      ...(w == null ? { disabled: '' } : {}),
      onclick: () => { if (w != null) onUse(w); },
    }),
    el('button', { class: 'flow-link center', text: 'Cancel', onclick: onCancel }),
  ];

  if (kind === 'plates') {
    const info = platesInfo(spec, equipment);
    let pile = pileFor(spec, weight, equipment);
    let typing = false;
    const draw = () => {
      box.innerHTML = '';
      const total = totalOf(spec, pile, equipment);
      const where = info.isBar ? 'on the bar' : 'on the machine';
      const each = info.sides === 2 ? 'each side' : 'the machine';
      box.append(el('div', { class: 'flow-label', text: `What is ${where}? · ${name}` }));
      const head = el('div', { class: 'flow-load center' });
      if (info.isBar) head.append(el('div', { class: 'barbell-wrap', html: barbellSvg(pile, { bar: info.bar, scale: 0.8 }) }));
      head.append(el('div', { class: 'wpick-total', text: `${fmt(total)} lb` }));
      head.append(el('div', { class: 'flow-load-say', text: total > 0 ? say(total) : 'Nothing on it yet' }));
      box.append(head);

      box.append(el('div', { class: 'flow-label', style: 'margin-top:12px', text:
        pile.length ? `On ${each} now · tap one to take it off` : `On ${each} now` }));
      box.append(el('div', { class: 'wpick-on' }, pile.length
        ? pile.map((p, i) => el('button', {
            class: 'chip sm sel-outline', text: `${fmt(p)} ✕`, 'aria-label': `Take a ${fmt(p)} off`,
            onclick: () => { pile.splice(i, 1); draw(); },
          }))
        : [el('span', { class: 'small muted', text: info.isBar ? 'Just the bar' : 'No plates' })]));

      box.append(el('div', { class: 'flow-label', style: 'margin-top:12px', text:
        info.sides === 2 ? 'Add one to each side' : 'Add a plate' }));
      box.append(el('div', { class: 'wpick-grid three' }, info.plates.map((p) => el('button', {
        class: 'wpick-cell', 'aria-label': `Add a ${fmt(p)}`,
        onclick: () => { pile.push(p); pile.sort((a, b) => b - a); draw(); },
      }, [el('strong', { text: fmt(p) }), el('span', { text: `+${fmt(p * info.sides)} lb` })]))));

      const links = el('div', { class: 'spread', style: 'margin-top:8px;align-items:center' }, [
        el('button', { class: 'flow-link', style: 'min-height:var(--tap)', text: typing ? 'Back to the plates' : 'Type the total instead', onclick: () => { typing = !typing; draw(); } }),
        el('button', { class: 'flow-link', style: 'min-height:var(--tap)', text: info.isBar ? 'Empty the bar' : 'Take them all off', onclick: () => { pile = []; draw(); } }),
      ]);
      box.append(links);
      if (typing) {
        const input = el('input', { class: 'num-input', type: 'number', inputmode: 'decimal', placeholder: 'Total in lb', 'aria-label': 'Total weight in pounds', style: 'width:100%;font-size:17px' });
        const set = () => { const v = Number(input.value); if (input.value !== '' && Number.isFinite(v) && v >= 0) { pile = pileFor(spec, v, equipment); typing = false; draw(); } };
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') set(); });
        box.append(input, el('button', { class: 'btn wide', style: 'margin-top:6px', text: 'Work out the plates', onclick: set }));
      }
      for (const n of foot(total, `Use ${fmt(total)} lb`)) box.append(n);
    };
    draw();
    return box;
  }

  if (kind === 'rack') {
    const rack = rackOf(equipment);
    let pick = weight != null && rack.includes(weight) ? weight : null;
    const draw = () => {
      box.innerHTML = '';
      box.append(el('div', { class: 'flow-label', text: `Which dumbbells? · ${name}` }));
      box.append(el('div', { class: 'flow-load center' }, [
        el('div', { class: 'wpick-total', text: pick == null ? 'Pick a pair' : `${fmt(pick)} lb` }),
        pick == null ? null : el('div', { class: 'flow-load-say', text: say(pick) }),
      ]));
      box.append(el('div', { class: 'flow-label', style: 'margin-top:12px', text: 'Your rack' }));
      box.append(el('div', { class: 'wpick-grid four' }, rack.map((w) => el('button', {
        class: 'wpick-cell' + (w === pick ? ' sel' : ''), 'aria-label': `The ${fmt(w)}s`, 'aria-pressed': String(w === pick),
        onclick: () => { pick = w; draw(); },
      }, [el('strong', { text: fmt(w) })]))));
      for (const n of foot(pick, pick == null ? 'Pick a pair above' : `Use the ${fmt(pick)}s`)) box.append(n);
    };
    draw();
    return box;
  }

  // A pin stack, or any plain number: the stack's own steps, big and small.
  const step = kind === 'stack' ? stackStep(spec, equipment) : 5;
  let w = weight ?? step * 4;
  const draw = () => {
    box.innerHTML = '';
    box.append(el('div', { class: 'flow-label', text: `${kind === 'stack' ? 'Where is the pin?' : 'How much?'} · ${name}` }));
    box.append(el('div', { class: 'flow-load center' }, [
      el('div', { class: 'wpick-total', text: `${fmt(w)} lb` }),
      el('div', { class: 'flow-load-say', text: say(w) }),
    ]));
    const move = (d) => el('button', {
      class: 'wpick-cell', 'aria-label': `${d > 0 ? 'Add' : 'Take off'} ${fmt(Math.abs(d))} pounds`,
      onclick: () => { w = Math.max(step, Math.round((w + d) * 100) / 100); draw(); },
    }, [el('strong', { text: `${d > 0 ? '+' : '−'}${fmt(Math.abs(d))}` })]);
    box.append(el('div', { class: 'wpick-grid four', style: 'margin-top:12px' }, [move(-step * 4), move(-step), move(step), move(step * 4)]));
    for (const n of foot(w, `Use ${fmt(w)} lb`)) box.append(n);
  };
  draw();
  return box;
}
