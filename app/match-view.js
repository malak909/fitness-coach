// Machine match, on the Reference tab: a bar lift he already does, and what
// that comes to on each of the gym's machines. The rules are core/match.mjs;
// this is the card.
//
// It reads his log by itself. The one thing it asks for is a number to work
// from when the log has none (he benches, but not in this app yet), and that
// number is used on the workout cards too.

let C = null; // { el, api, toast, onChange }
export function mountMatch(ctx) { C = ctx; }

let editing = null; // { lift, value } while a number is being typed
let data = null;
export function resetMatch() { editing = null; data = null; }

const fmt = (n) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10));
const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);
// "45 + 10 each side = 110 lb of plates" -> the plates, without the sum.
const platesOf = (plain) => String(plain ?? '').split(' = ')[0];

/** The card. Fetches once per visit to the tab; redraws itself after a save. */
export async function matchCardView() {
  const { el, api } = C;
  const card = el('div', { class: 'card match' });
  try { data = await api('/api/match'); } catch { data = null; }
  if (!data) return null;
  const draw = () => { card.innerHTML = ''; fill(card, draw); };
  draw();
  return card;
}

function fill(card, redraw) {
  const { el } = C;
  card.append(el('h2', { text: 'Machine match' }));
  card.append(el('p', { class: 'small muted', style: 'margin:2px 0 4px', text:
    'What to load on a machine, worked out from a bar lift you already do.' }));
  for (const l of data.lifts) card.append(liftBlock(l, redraw));

  if (data.others?.length) {
    const d = el('details', { class: 'rev-fold', style: 'margin-top:10px' }, [
      el('summary', { text: `Machines with no bar lift to compare · ${data.others.length}` }),
      el('p', { class: 'small muted', style: 'margin:4px 0', text:
        'Nothing to work these out from, so your own last weight is the number.' }),
    ]);
    for (const o of data.others) {
      d.append(el('div', { class: 'rev-item' }, [
        el('div', { class: 'small', style: 'font-weight:600', text: o.name }),
        el('div', { class: 'small muted', text: o.last
          ? `Last time: ${platesOf(o.last.plain)}, ${fmt(o.last.weight)} lb for ${fmt(o.last.reps)} (${o.last.when})`
          : 'Nothing logged yet. Start light and find it.' }),
      ]));
    }
    card.append(d);
  }

  card.append(el('details', { class: 'rev-fold' }, [
    el('summary', { text: 'How these numbers are worked out' }),
    el('p', { class: 'small muted', style: 'margin:4px 0', text:
      'Estimate: a published ratio between the bar lift and the machine (Strength Level\'s standards, between novice and intermediate, rounded down). '
      + 'Machines differ, so it comes with a lighter first set.' }),
    el('p', { class: 'small muted', style: 'margin:4px 0', text:
      'From your own lifts: once you have done both within two months of each other, the app uses the ratio between your two numbers instead, and the number moves when your bar lift does.' }),
    el('p', { class: 'small muted', style: 'margin:4px 0', text:
      'The numbers are plates only. The machine\'s own starting weight is not counted.' }),
  ]));
}

function liftBlock(l, redraw) {
  const { el } = C;
  const box = el('div', { class: 'match-lift' });
  const n = l.number;
  const isEditing = editing?.lift === l.id;

  const head = el('div', { class: 'spread', style: 'align-items:baseline;gap:8px' }, [
    el('strong', { style: 'font-size:15px', text: n ? `${l.name}: ${fmt(n.weight)} lb${n.reps != null ? ` for ${fmt(n.reps)}` : ''}` : l.name }),
    isEditing ? null : el('button', {
      class: 'flow-link', style: 'min-height:36px;flex:0 0 auto', text: n ? 'Change' : 'Add my number',
      'aria-label': n ? `Change the ${lower(l.name)} number` : `Add my ${lower(l.name)} number`,
      onclick: () => { editing = { lift: l.id, value: n ? String(n.weight) : '' }; redraw(); },
    }),
  ]);
  box.append(head);

  if (isEditing) { box.append(editor(l, redraw)); return box; }

  if (!n) {
    box.append(el('div', { class: 'small muted', text:
      `Nothing logged yet. Add the weight you use and ${l.machines.length === 1 ? 'its machine gets a number' : 'its machines get a number'}: ${l.machines.map((m) => m.name).join(', ')}.` }));
    return box;
  }
  box.append(el('div', { class: 'small muted', text: n.from === 'typed'
    ? `The number you typed${n.when ? ` (${n.when})` : ''}. A newer workout in your log replaces it.`
    : `Your best set last time, from your log (${n.when}).` }));

  for (const m of l.machines) {
    const kids = [el('div', { class: 'match-name', text: m.name })];
    if (m.aim != null) {
      kids.push(el('div', { class: 'match-aim', text: `Aim for ${fmt(m.aim)} lb of plates` }));
      kids.push(el('div', { class: 'match-plates', text: platesOf(m.plain) }));
      if (m.firstPlain) kids.push(el('div', { class: 'small muted', text: `First set: ${platesOf(m.firstPlain)} (${fmt(m.first)})` }));
      kids.push(el('span', { class: 'match-tag' + (m.basis === 'own' ? ' own' : ''), text: m.basis === 'own' ? 'From your own lifts' : 'Estimate' }));
      if (m.basis === 'own') kids.push(el('div', { class: 'small muted', text: m.note }));
      else if (m.last) kids.push(el('div', { class: 'small muted', text: `Your last time here: ${fmt(m.last.weight)} lb for ${fmt(m.last.reps)} (${m.last.when}).` }));
    } else {
      kids.push(el('div', { class: 'small muted', text: 'No number: too light to work out. Start light and find it.' }));
    }
    box.append(el('div', { class: 'match-machine' }, kids));
  }
  return box;
}

function editor(l, redraw) {
  const { el, api, toast, onChange } = C;
  const input = el('input', {
    type: 'number', inputmode: 'decimal', min: '5', step: '5', class: 'match-input',
    'aria-label': `${l.name}, pounds`, placeholder: 'lb', value: editing.value, enterkeyhint: 'done',
  });
  input.addEventListener('input', () => { editing.value = input.value; });
  const send = async (weight, msg) => {
    try {
      data = await api('/api/match/set', { lift: l.id, weight }, 'POST');
      editing = null;
      toast(msg, 'ok');
      onChange?.();
      redraw();
    } catch (e) { toast(e.message, 'stop'); }
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); send(editing.value, 'Saved.'); } });
  const row = el('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;margin-top:6px;align-items:center' }, [
    input,
    el('button', { class: 'btn primary', text: 'Save', onclick: () => send(editing.value, 'Saved.') }),
    el('button', { class: 'btn sm', text: 'Cancel', onclick: () => { editing = null; redraw(); } }),
  ]);
  const box = el('div', {}, [
    el('div', { class: 'small muted', text: `The weight you use on the ${lower(l.name)}, in pounds, bar included.` }),
    row,
  ]);
  // A typed number can be handed back: to the log if there is one, else to nothing.
  if (l.typed != null) {
    box.append(el('button', {
      class: 'flow-link', style: 'min-height:36px', text: l.logged ? `Use my log instead (${fmt(l.logged.weight)} lb for ${fmt(l.logged.reps)}, ${l.logged.when})` : 'Remove my number',
      onclick: () => send(null, l.logged ? 'Using your log.' : 'Removed.'),
    }));
  }
  requestAnimationFrame(() => { try { input.focus(); input.select(); } catch { /* not focusable */ } });
  return box;
}
