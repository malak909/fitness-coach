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
//   - Barbell to dumbbells and back (Tony, 14 Dec 2026: "there is no conversion
//     from dumbbell to barbell and vice versa"). The rule was already in the
//     app, but only inside the "change exercise" list, where it needs a logged
//     weight to work from, so with an empty log it never showed. Here it works
//     on any number: the Barbell tab says what that is in dumbbells, and a
//     fourth tab, Dumbbells, takes one dumbbell's weight and shows the bar.
//     Same rule both ways (core/swaps.mjs, DB_SHARE).
//   - "Drop the weight 20-30%" (Tony, with a screenshot of that instruction):
//     after a set at 205 he wants the burnout weight worked out, not to do the
//     percentage himself at the bar. Three buttons under the answer name the
//     lighter loads; tapping one shows its plates, and one tap goes back.

import { plateCalc, stepWeight, shownWeight, dropWeights, UNIT, IMPLEMENTS, START_LB, LB_PER_KG } from './core/platecalc.mjs';
import { barToDumbbell, dumbbellToBar, DB_SHARE } from './core/swaps.mjs';
import { loadedSvg } from './plates.js';

const KEY = 'calc:v1';
const NAMES = { barbell: 'Barbell', hex: 'Hex bar', legpress: 'Leg press', db: 'Dumbbells' };
// The tabs: the three things that take plates, then dumbbells, which do not,
// and are here for what they come to on a barbell.
const TABS = [...IMPLEMENTS, 'db'];
const START = { ...START_LB, db: 50 };
// A kilo rack, for when the calculator is showing kilos. The pound rack is the
// gym profile's.
const KG_RACK = { min: 2.5, max: 60, step: 2.5 };
const LB_RACK = { min: 5, max: 100, step: 5 };
const PCT = Math.round(DB_SHARE * 100);

const fmt = (n) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100));

// What the calculator was last set to. Kept on the device so it opens where it
// was left; nothing here is training data, so it is not part of a backup.
function restore() {
  const w = {};
  for (const k of TABS) w[k] = { v: START[k], u: 'lb' };
  const fresh = { imp: 'barbell', unit: 'lb', w, hexKg: UNIT.kg.hex };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!raw || typeof raw !== 'object') return fresh;
    for (const k of TABS) {
      const e = raw.w?.[k];
      if (e && Number.isFinite(e.v) && e.v >= 0) w[k] = { v: e.v, u: e.u === 'kg' ? 'kg' : 'lb' };
    }
    return {
      imp: TABS.includes(raw.imp) ? raw.imp : fresh.imp,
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
  const rackIn = (unit) => (unit === 'lb' ? profile()?.dumbbells ?? LB_RACK : KG_RACK);
  const onRack = (v, unit) => {
    const r = rackIn(unit);
    return Math.min(r.max, Math.max(r.min, Math.round(v / r.step) * r.step));
  };
  const answer = (weight) => plateCalc({
    implement: S.imp, unit: S.unit, weight, bar: barIn(S.imp, S.unit), plates: platesIn(S.unit),
  });
  // The current weight, in the unit on screen. For dumbbells that is ONE
  // dumbbell, and a look at the other unit lands on a pair that rack has.
  const shown = () => {
    if (S.imp === 'db') {
      const e = S.w.db;
      if (e.u === S.unit) return e.v;
      return onRack(e.u === 'lb' ? e.v / LB_PER_KG : e.v * LB_PER_KG, S.unit);
    }
    return shownWeight(S.w[S.imp], {
      implement: S.imp, unit: S.unit, bar: barIn(S.imp, S.unit), plates: platesIn(S.unit),
    });
  };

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
  // Says what the number is, on the one tab where that is not obvious.
  const weightLabel = el('div', { class: 'small muted', style: 'margin:8px 0 -4px;text-align:center' });

  function drawControls() {
    segImp.innerHTML = '';
    segImp.classList.add('four');
    for (const k of TABS) {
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
    weightLabel.textContent = S.imp === 'db' ? 'The weight of one dumbbell' : '';
    weightLabel.hidden = S.imp !== 'db';
    if (S.imp === 'db') {
      input.setAttribute('aria-label', 'Weight of one dumbbell');
      minus.setAttribute('aria-label', 'The next pair down');
      plus.setAttribute('aria-label', 'The next pair up');
    } else {
      const big = fmt([...platesIn(S.unit)].sort((a, b) => b - a)[0]);
      input.setAttribute('aria-label', 'Weight');
      minus.setAttribute('aria-label', `Take one ${big} off each side`);
      plus.setAttribute('aria-label', `Add one ${big} to each side`);
    }
  }

  // The same loads in the other gym's plates. Only what is shown changes;
  // the weights stay as they were typed.
  function setUnit(u) {
    if (u === S.unit) return;
    S.unit = u; keep();
    drawAll();
  }

  // Dumbbells: what one of them, in each hand, comes to on a barbell.
  function drawDumbbells(blank) {
    const unit = S.unit;
    const each = blank ? 0 : shown();
    const exact = each > 0 ? dumbbellToBar(each) : 0;
    const r = plateCalc({ implement: 'barbell', unit, weight: exact, bar: barIn('barbell', unit), plates: platesIn(unit) });
    const sideText = r.groups.map((g) => `${g.count} × ${fmt(g.plate)} ${unit}`).join(' · ');
    out.innerHTML = '';
    out.append(el('div', { class: 'calc-pic', html: loadedSvg({
      kind: 'barbell', perSide: r.perSide, unit, caption: `${fmt(r.bar)} ${unit} bar`,
      label: `Barbell${sideText ? ` with ${sideText} on each side` : ', nothing on it'}`,
    }) }));
    if (blank || !(each > 0)) {
      out.append(el('p', { class: 'calc-side', text: 'Type the weight of one dumbbell to see it on a barbell.' }));
      return;
    }
    out.append(el('p', { class: 'calc-side', text: `On a barbell: ${fmt(r.total)} ${unit}` }));
    out.append(el('p', { class: 'small', style: 'margin:0 0 4px', text: sideText ? `Each side: ${sideText}` : 'Just the bar, nothing on it.' }));
    out.append(el('p', { class: 'small muted', style: 'margin:0', text:
      `A ${fmt(each)} ${unit} dumbbell in each hand is ${fmt(each * 2)} ${unit} together. `
      + `The same lift on a barbell works out to ${fmt(Math.round(exact))} ${unit}`
      + (Math.abs(r.total - exact) >= 0.5 ? `, and ${fmt(r.total)} is the closest these plates make.` : '.') }));
    out.append(el('p', { class: 'small muted', style: 'margin:4px 0 0', text:
      `Why more: two dumbbells are harder to steady, so together they come to about ${PCT}% of the bar. `
      + 'It is a starting point, measured on the bench press. Your first set is the real test.' }));
  }

  // On the Barbell tab: the same lift with a dumbbell in each hand.
  function dumbbellBox(total) {
    const unit = S.unit;
    if (!(total > 0)) return null;
    const d = barToDumbbell(total, { dumbbells: rackIn(unit) });
    return el('div', { class: 'calc-hex' }, [
      el('div', { class: 'small', style: 'font-weight:600;margin-bottom:4px', text: 'The same lift with dumbbells' }),
      el('div', { class: 'calc-db', text: `${fmt(d.weight)} ${unit} in each hand` }),
      el('p', { class: 'small muted', style: 'margin:4px 0 0', text: d.capped
        ? `It works out to ${fmt(Math.round(d.exact))} ${unit} a hand, and the rack stops at ${fmt(d.weight)}, so that is the heaviest pair.`
        : `${PCT}% of ${fmt(total)} ${unit}, split in two, is ${fmt(Math.round(d.exact * 10) / 10)} ${unit} a hand. That is the pair at or just below it.` }),
      el('p', { class: 'small muted', style: 'margin:4px 0 0', text:
        'A starting point, measured on the bench press. To go the other way, use the Dumbbells tab.' }),
    ]);
  }

  function drawOut(blank = false) {
    if (S.imp === 'db') { drawDumbbells(blank); return; }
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

    if (S.imp === 'barbell') {
      const box = dumbbellBox(r.total);
      if (box) out.append(box);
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
    if (S.imp === 'db') {
      const rack = rackIn(S.unit);
      const v = Math.min(rack.max, Math.max(rack.min, onRack(shown(), S.unit) + dir * rack.step));
      S.w.db = { v, u: S.unit }; keep();
      input.value = fmt(v);
      drawOut();
      return;
    }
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
    el('p', { class: 'small muted', style: 'margin:2px 0 10px', text:
      'Type a weight and see what goes on each side. Barbell and Dumbbells also convert one to the other.' }),
    segImp,
    segUnit,
    weightLabel,
    weightRow,
    out,
  ]);
}

/** For tests: forget the remembered settings. */
export function resetCalc() { S = null; }
