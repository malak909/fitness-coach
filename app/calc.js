// The plate calculator card on the Plan tab.
//
// Tony's ask, with a mock-up: the "Your gym — equipment" settings were
// information he did not need. What he needs standing at the rack is a quick
// reference — pick barbell, hex bar or leg press, type the weight, and see
// what goes on each side, drawn. So that is what sits where the settings were.
//
// Three decisions worth knowing:
//   - Typing redraws only the result, never the page: a re-render would drop
//     the keyboard after every digit.
//   - Switching lb <-> kg converts the weight ("the program says 225 lb, what
//     is that in these plates?") instead of resetting it — for display only.
//     Each weight is kept as typed, with its unit, so a look at kilos and
//     back cannot turn 135 lb into 130.
//   - The one setting that survived is the hex bar's own weight, because the
//     answer is wrong without it and it is asked for exactly where it matters.
//     In pounds it is saved to the gym profile, so the trap bar deadlift card
//     uses the same number.
//   - "Drop the weight 20-30%" (Tony, with a screenshot of that instruction):
//     after a set at 205 he wants the burnout weight worked out, not to do the
//     percentage himself at the bar. Three buttons under the answer name the
//     lighter loads; tapping one shows its plates, and one tap goes back.

import { plateCalc, stepWeight, shownWeight, dropWeights, UNIT, IMPLEMENTS, START_LB } from './core/platecalc.mjs';
import { loadedSvg } from './plates.js';

const KEY = 'calc:v1';
const NAMES = { barbell: 'Barbell', hex: 'Hex bar', legpress: 'Leg press' };

const fmt = (n) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100));

// What the calculator was last set to. Kept on the device so it opens where it
// was left; nothing here is training data, so it is not part of a backup.
function restore() {
  const w = {};
  for (const k of IMPLEMENTS) w[k] = { v: START_LB[k], u: 'lb' };
  const fresh = { imp: 'barbell', unit: 'lb', w, hexKg: UNIT.kg.hex };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!raw || typeof raw !== 'object') return fresh;
    for (const k of IMPLEMENTS) {
      const e = raw.w?.[k];
      if (e && Number.isFinite(e.v) && e.v >= 0) w[k] = { v: e.v, u: e.u === 'kg' ? 'kg' : 'lb' };
    }
    return {
      imp: IMPLEMENTS.includes(raw.imp) ? raw.imp : fresh.imp,
      unit: raw.unit === 'kg' ? 'kg' : 'lb',
      w,
      hexKg: UNIT.kg.hexBars.includes(raw.hexKg) ? raw.hexKg : fresh.hexKg,
    };
  } catch { return fresh; }
}
let S = null;
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* private mode: fine */ } };

/**
 * ctx: {
 *   el, toast,
 *   equipment()   the gym profile (bar weights and plates, in pounds) or null
 *   saveHexBar(lb)  async — store the hex bar's weight in that profile
 * }
 */
export function plateCalcCard({ el, toast, equipment, saveHexBar }) {
  if (!S) S = restore();
  const profile = () => (equipment ? equipment() : null) ?? null;

  const platesIn = (unit) => (unit === 'lb' ? profile()?.plates ?? UNIT.lb.plates : UNIT.kg.plates);
  const barIn = (imp, unit) => {
    if (imp === 'legpress') return null;
    if (unit === 'kg') return imp === 'hex' ? S.hexKg : UNIT.kg.bar;
    const bars = profile()?.bars ?? {};
    return imp === 'hex' ? bars.trap ?? UNIT.lb.hex : bars.straight ?? UNIT.lb.bar;
  };
  const answer = (weight) => plateCalc({
    implement: S.imp, unit: S.unit, weight, bar: barIn(S.imp, S.unit), plates: platesIn(S.unit),
  });
  // The current weight, in the unit on screen.
  const shown = () => shownWeight(S.w[S.imp], {
    implement: S.imp, unit: S.unit, bar: barIn(S.imp, S.unit), plates: platesIn(S.unit),
  });

  const segImp = el('div', { class: 'seg', role: 'group', 'aria-label': 'What you are loading' });
  const segUnit = el('div', { class: 'seg', role: 'group', 'aria-label': 'Pounds or kilos' });
  const input = el('input', {
    class: 'calc-input', type: 'number', inputmode: 'decimal', min: '0', step: 'any',
    'aria-label': 'Weight', autocomplete: 'off', enterkeyhint: 'done',
  });
  const minus = el('button', { class: 'calc-step', text: '−', type: 'button' });
  const plus = el('button', { class: 'calc-step', text: '+', type: 'button' });
  const out = el('div', { class: 'calc-out', 'aria-live': 'polite' });
  const weightRow = el('div', { class: 'calc-weight' }, [minus, input, plus]);

  function drawControls() {
    segImp.innerHTML = '';
    for (const k of IMPLEMENTS) {
      segImp.append(el('button', {
        type: 'button', class: k === S.imp ? 'sel' : '', text: NAMES[k], 'aria-pressed': String(k === S.imp),
        onclick: () => { if (S.imp === k) return; S.imp = k; keep(); drawAll(); },
      }));
    }
    segUnit.innerHTML = '';
    for (const u of ['lb', 'kg']) {
      segUnit.append(el('button', {
        type: 'button', class: u === S.unit ? 'sel' : '', text: u, 'aria-pressed': String(u === S.unit),
        onclick: () => setUnit(u),
      }));
    }
    const big = fmt([...platesIn(S.unit)].sort((a, b) => b - a)[0]);
    minus.setAttribute('aria-label', `Take one ${big} off each side`);
    plus.setAttribute('aria-label', `Add one ${big} to each side`);
  }

  // The same loads in the other gym's plates. Only what is shown changes;
  // the weights stay as they were typed.
  function setUnit(u) {
    if (u === S.unit) return;
    S.unit = u; keep();
    drawAll();
  }

  function drawOut(blank = false) {
    const unit = S.unit;
    const r = answer(blank ? 0 : shown());
    const sideText = r.groups.map((g) => `${g.count} × ${fmt(g.plate)} ${unit}`).join(' · ');
    const caption = S.imp === 'legpress' ? 'leg press sled'
      : `${fmt(r.bar)} ${unit} ${S.imp === 'hex' ? 'hex bar' : 'bar'}`;
    const spoken = `${NAMES[S.imp]}${sideText ? ` with ${sideText} on each side` : ', nothing on it'}`;

    out.innerHTML = '';
    out.append(el('div', { class: 'calc-pic', html: loadedSvg({ kind: S.imp, perSide: r.perSide, unit, caption, label: spoken }) }));

    if (blank) {
      out.append(el('p', { class: 'calc-side', text: 'Type a weight to see the plates.' }));
      return;
    }

    // Said before the answer, because the answer below is for a different
    // number than the one typed.
    if (r.capped) {
      out.append(el('p', { class: 'calc-note', text: `This goes up to ${fmt(UNIT[unit].max)} ${unit}. Showing that.` }));
    } else if (r.belowBar) {
      out.append(el('p', { class: 'calc-note', text:
        `${fmt(r.asked)} ${unit} is lighter than the ${S.imp === 'hex' ? 'hex bar' : 'bar'} itself, which is ${fmt(r.bar)} ${unit}.` }));
    } else if (!r.exact) {
      out.append(el('p', { class: 'calc-note', text:
        `${fmt(r.asked)} ${unit} can't be made with these plates. The closest is ${fmt(r.total)} ${unit}:` }));
    }

    out.append(el('p', { class: 'calc-side', text: sideText
      ? `Each side: ${sideText}`
      : (S.imp === 'legpress' ? 'Each side: nothing yet' : 'Each side: nothing — just the bar') }));

    const both = `${fmt(r.total)} ${unit} (${fmt(r.otherTotal)} ${r.otherUnit})`;
    if (S.imp === 'legpress') {
      out.append(el('p', { class: 'small muted', style: 'margin:0', text: `Total ${both} of plates.` }));
      out.append(el('p', { class: 'small muted', style: 'margin:4px 0 0', text:
        'Plates only: the sled\'s own weight is not counted, because it is different on every machine.' }));
    } else {
      out.append(el('p', { class: 'small muted', style: 'margin:0', text:
        `${S.imp === 'hex' ? 'Hex bar' : 'Bar'} ${fmt(r.bar)} ${unit}. Total ${both}` }));
    }

    const drop = dropPicker();
    if (drop) out.append(drop);

    if (S.imp === 'hex') out.append(hexBarPicker());
  }

  // "Drop the weight 20-30%" for a burnout set: the lighter loads, named, so
  // nobody is doing percentages at the bar. While a drop is showing, the
  // buttons keep working from the weight that was dropped FROM — 30% after
  // 20% is 30% off the set weight, not a drop of a drop.
  function dropPicker() {
    const unit = S.unit;
    const args = { implement: S.imp, unit, bar: barIn(S.imp, unit), plates: platesIn(unit) };
    const dropped = S.drop && S.drop.imp === S.imp ? S.drop : null;
    const base = dropped ? shownWeight(dropped.base, args) : shown();
    const drops = dropWeights({ ...args, weight: base });
    if (!drops.length) return null;
    const now = answer(shown()).total;

    const row = el('div', { class: 'chips', style: 'flex-wrap:wrap' }, drops.map((d) => el('button', {
      type: 'button',
      class: 'chip sm' + (dropped && Math.abs(d.weight - now) < 0.01 ? ' sel' : ''),
      text: `${fmt(d.weight)} ${unit} · ${d.pct}% off`,
      'aria-label': `Drop ${d.pct} percent, to ${fmt(d.weight)} ${unit}`,
      onclick: () => {
        if (!dropped) S.drop = { imp: S.imp, base: { ...S.w[S.imp] } };
        S.w[S.imp] = { v: d.weight, u: unit }; keep();
        input.value = fmt(d.weight);
        drawOut();
      },
    })));

    const kids = [
      el('div', { class: 'small', style: 'font-weight:600;margin-bottom:6px', text: 'Burnout: drop the weight 20–30%' }),
      row,
    ];
    if (dropped) {
      kids.push(el('p', { class: 'small muted', style: 'margin:6px 0 0', text:
        `Dropped from ${fmt(base)} ${unit}. The plates above are for the lighter weight.` }));
      kids.push(el('button', {
        type: 'button', class: 'btn sm', style: 'margin-top:8px', text: `Back to ${fmt(base)} ${unit}`,
        onclick: () => {
          S.w[S.imp] = { ...dropped.base }; S.drop = null; keep();
          input.value = fmt(shown());
          drawOut();
        },
      }));
    } else {
      kids.push(el('p', { class: 'small muted', style: 'margin:6px 0 0', text:
        `From ${fmt(now)} ${unit}. Tap one to see its plates.` }));
    }
    return el('div', { class: 'calc-hex' }, kids);
  }

  // A hex bar is the one bar whose weight nobody can assume.
  function hexBarPicker() {
    const unit = S.unit;
    const now = barIn('hex', unit);
    const options = [...new Set([...UNIT[unit].hexBars, now])].sort((a, b) => a - b);
    const row = el('div', { class: 'chips', style: 'flex-wrap:wrap' }, options.map((v) => el('button', {
      type: 'button', class: 'chip sm' + (v === now ? ' sel' : ''), text: `${fmt(v)} ${unit}`,
      onclick: async () => {
        if (v === now) return;
        if (unit === 'kg') { S.hexKg = v; keep(); drawOut(); return; }
        try {
          await saveHexBar(v);
          drawOut();
        } catch (e) { toast(e.message || 'Could not save the hex bar weight.', 'stop'); }
      },
    })));
    return el('div', { class: 'calc-hex' }, [
      el('div', { class: 'small', style: 'font-weight:600;margin-bottom:6px', text: 'How heavy is the hex bar itself?' }),
      row,
      el('p', { class: 'small muted', style: 'margin:6px 0 0', text: unit === 'lb'
        ? 'They run 45 to 65 lb and are rarely marked. The trap bar deadlift on Today uses this number too.'
        : 'They run 20 to 30 kg and are rarely marked.' }),
    ]);
  }

  function drawAll() {
    drawControls();
    input.value = fmt(shown());
    drawOut();
  }

  input.addEventListener('input', () => {
    const text = input.value.trim();
    const v = Number(text);
    if (text === '' || !Number.isFinite(v) || v < 0) { drawOut(true); return; }
    // A typed weight is a new starting point, not a drop from the old one.
    S.drop = null;
    S.w[S.imp] = { v, u: S.unit }; keep();
    drawOut();
  });
  // Tapping the box selects the number, so the next digit replaces it. Then,
  // once the keyboard is up and half the screen is gone, the box moves to the
  // top of what is left — so the picture and the answer under it stay in view
  // instead of sitting behind the keys.
  input.addEventListener('focus', () => {
    try { input.select(); } catch { /* not selectable */ }
    setTimeout(() => {
      if (document.activeElement === input) weightRow.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }, 350);
  });
  // "Done" on the keypad puts the keyboard away.
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
  input.addEventListener('blur', () => { input.value = fmt(shown()); drawOut(); });

  const step = (dir) => {
    const v = stepWeight({
      implement: S.imp, unit: S.unit, weight: shown(), bar: barIn(S.imp, S.unit), plates: platesIn(S.unit), dir,
    });
    S.drop = null;
    S.w[S.imp] = { v, u: S.unit }; keep();
    input.value = fmt(v);
    drawOut();
  };
  minus.addEventListener('click', () => step(-1));
  plus.addEventListener('click', () => step(1));

  drawAll();
  return el('div', { class: 'card calc' }, [
    el('h2', { text: 'Plate calculator' }),
    el('p', { class: 'small muted', style: 'margin:2px 0 10px', text: 'Type a weight and see what goes on each side.' }),
    segImp,
    segUnit,
    weightRow,
    out,
  ]);
}

/** For tests: forget the remembered settings. */
export function resetCalc() { S = null; }
