// The Progress tab's look-back section: History, Lifts, Cardio.
// Read-only: to fix a set, open that workout from Today.

let C = null; // { el, api }
export function mountProgress(ctx) { C = ctx; }

const ui = { seg: 'History', open: null, more: false };
export function resetProgress() { ui.open = null; ui.more = false; }

const DIR = { up: ['↑', 'ok'], down: ['↓', 'warn'], same: ['=', ''], new: ['·', ''] };

/** The section, as one element that redraws itself. */
export async function progressSection() {
  const { el, api } = C;
  const data = await api('/api/progress/all');
  const root = el('div', { class: 'prog' });
  const draw = (toTop) => {
    root.innerHTML = '';
    for (const n of build(data, draw)) if (n) root.append(n);
    if (toTop) requestAnimationFrame(() => root.scrollIntoView({ block: 'start' }));
  };
  draw(false);
  return root;
}

function bars(points, label) {
  const { el } = C;
  const hi = Math.max(...points.map((p) => p.v), 1);
  return el('div', { class: 'prog-chart', role: 'img', 'aria-label': label }, points.map((p) => el('div', { class: 'prog-col' }, [
    el('strong', { text: p.top }),
    el('i', { style: `height:${Math.max(4, Math.round(84 * p.v / hi))}px` }),
    el('span', { text: p.bottom }),
  ])));
}
const shortDay = (when) => when.replace(/^\w+, /, ''); // "Mon, Dec 21" -> "Dec 21"

function build(data, draw) {
  const { el } = C;
  const out = [];
  const back = (label) => el('button', { class: 'btn wide', style: 'margin-bottom:12px', text: label, onclick: () => { ui.open = null; draw(true); } });

  // ---- one day, opened
  if (ui.open?.kind === 'day') {
    const d = data.history.find((h) => h.id === ui.open.id);
    if (d) {
      out.push(el('div', { class: 'card' }, [
        el('div', { class: 'spread', style: 'align-items:center' }, [
          el('strong', { style: 'font-size:16.5px', text: d.title }),
          d.program ? el('span', { class: 'pill', text: d.program }) : null,
        ]),
        el('div', { class: 'small muted', text: [d.when, d.sub].filter(Boolean).join(' · ') }),
        d.kind === 'cardio' && d.morningAfter != null
          ? el('div', { class: 'small', style: 'margin-top:4px', text: `Back and hip the next morning: ${d.morningAfter}/10` }) : null,
      ]));
      if (d.lifts.length) {
        out.push(el('div', { class: 'card flow-list' }, d.lifts.map((l) => el('div', { class: 'flow-row plain' }, [
          el('span', { class: 'flow-tx' }, [
            el('strong', { text: l.name }),
            el('span', { text: l.line }),
            l.pain >= 4 ? el('span', { class: 'warn-text', text: `pain ${l.pain}/10${l.area ? `, ${l.area}` : ''}` }) : null,
          ]),
        ]))));
        out.push(el('p', { class: 'small muted center', text: 'Weight × reps, set by set. To fix a set, open this workout from Today.' }));
      }
      out.push(back('Back to History'));
      return out;
    }
    ui.open = null;
  }

  // ---- one lift, opened
  if (ui.open?.kind === 'lift') {
    const l = data.lifts.find((x) => x.key === ui.open.key);
    if (l) {
      const recent = l.outings.slice(-8);
      const weighted = recent.every((o) => o.weight != null);
      out.push(el('div', { class: 'card' }, [
        el('strong', { style: 'font-size:16.5px', text: l.name }),
        el('div', { class: 'small muted', text: l.sub }),
        bars(recent.map((o) => ({ v: weighted ? o.weight : o.reps, top: String(weighted ? o.weight : o.reps), bottom: shortDay(o.when) })),
          `${l.name}: ${weighted ? 'weight' : 'reps'} each time`),
        el('div', { class: 'small muted center', text: weighted ? 'The weight of your best set each time, in pounds' : 'Your best set each time, in reps' }),
      ]));
      out.push(el('div', { class: 'card flow-list' }, [
        el('div', { class: 'flow-label', text: `Every time, newest first · ${l.outings.length}` }),
        ...[...l.outings].reverse().map((o) => el('div', { class: 'flow-row plain' }, [
          el('span', { class: 'flow-tx' }, [el('strong', { text: o.when }), el('span', { text: o.line })]),
        ])),
      ]));
      out.push(back('Back to Lifts'));
      return out;
    }
    ui.open = null;
  }

  // ---- the three lists
  out.push(el('div', { class: 'seg three', role: 'tablist', style: 'margin-bottom:12px' }, ['History', 'Lifts', 'Cardio'].map((s) => el('button', {
    class: ui.seg === s ? 'sel' : '', role: 'tab', 'aria-selected': String(ui.seg === s), text: s,
    onclick: () => { ui.seg = s; ui.more = false; draw(false); },
  }))));

  if (ui.seg === 'History') {
    if (!data.history.length) {
      out.push(el('div', { class: 'card tight' }, [el('p', { class: 'small muted', style: 'margin:0', text: 'Nothing logged yet. Every workout and run you log shows up here, newest first.' })]));
      return out;
    }
    const shown = ui.more ? data.history : data.history.slice(0, 10);
    const box = el('div', { class: 'card flow-list' });
    for (const d of shown) {
      box.append(el('button', { class: 'flow-row', 'aria-label': `${d.title}, ${d.when}`, onclick: () => { ui.open = { kind: 'day', id: d.id }; draw(true); } }, [
        el('span', { class: 'flow-no' + (d.kind === 'workout' && d.finished ? ' done' : ''), text: d.kind === 'cardio' ? '♥' : d.finished ? '✓' : '…' }),
        el('span', { class: 'flow-tx' }, [el('strong', { text: d.title }), el('span', { text: [d.when, d.program, d.sub].filter(Boolean).join(' · ') })]),
        el('span', { class: 'flow-chev', text: '›' }),
      ]));
    }
    if (data.history.length > shown.length) {
      box.append(el('button', { class: 'flow-row', onclick: () => { ui.more = true; draw(false); } }, [
        el('span', { class: 'flow-no dash', text: `+${data.history.length - shown.length}` }),
        el('span', { class: 'flow-tx' }, [el('span', { text: 'Show the earlier ones' })]),
        el('span', { class: 'flow-chev', text: '›' }),
      ]));
    }
    out.push(box);
  } else if (ui.seg === 'Lifts') {
    if (!data.lifts.length) {
      out.push(el('div', { class: 'card tight' }, [el('p', { class: 'small muted', style: 'margin:0', text: 'No lifts logged yet. Each one you log gets a line here, and a chart once you have done it twice.' })]));
      return out;
    }
    const shown = ui.more ? data.lifts : data.lifts.slice(0, 12);
    const box = el('div', { class: 'card flow-list' }, [el('div', { class: 'flow-label', text: 'Most recent first' })]);
    for (const l of shown) {
      const [mark, cls] = DIR[l.dir];
      box.append(el('button', { class: 'flow-row', 'aria-label': `${l.name}: ${l.sub}`, onclick: () => { ui.open = { kind: 'lift', key: l.key }; draw(true); } }, [
        el('span', { class: 'flow-tx' }, [el('strong', { text: l.name }), el('span', { text: l.sub })]),
        el('span', { class: 'prog-dir ' + cls, text: mark }),
        el('span', { class: 'flow-chev', text: '›' }),
      ]));
    }
    if (data.lifts.length > shown.length) {
      box.append(el('button', { class: 'flow-row', onclick: () => { ui.more = true; draw(false); } }, [
        el('span', { class: 'flow-no dash', text: `+${data.lifts.length - shown.length}` }),
        el('span', { class: 'flow-tx' }, [el('span', { text: 'Show all lifts' })]),
        el('span', { class: 'flow-chev', text: '›' }),
      ]));
    }
    out.push(box);
  } else {
    const c = data.cardio;
    if (!c.total) {
      out.push(el('div', { class: 'card tight' }, [el('p', { class: 'small muted', style: 'margin:0', text: 'No cardio logged yet. Log a run or anything else from Today and it shows up here.' })]));
      return out;
    }
    if (c.runs.length) {
      const recent = c.runs.slice(-8);
      out.push(el('div', { class: 'card' }, [
        el('div', { class: 'flow-label', text: `Runs · ${c.runs.length}` }),
        bars(recent.map((r) => ({ v: r.minutes, top: String(r.minutes), bottom: shortDay(r.when) })), 'Minutes of each run'),
        el('div', { class: 'small muted center', text: `Minutes each run. Your longest so far: ${c.longest}.` }),
      ]));
    }
    if (c.others.length) {
      out.push(el('div', { class: 'card flow-list' }, [
        el('div', { class: 'flow-label', text: `Other cardio · ${c.others.length}` }),
        ...c.others.slice(0, 12).map((o) => el('div', { class: 'flow-row plain' }, [
          el('span', { class: 'flow-tx' }, [el('strong', { text: o.head }), el('span', { text: [o.when, o.sub].filter(Boolean).join(' · ') })]),
        ])),
      ]));
    }
  }
  return out;
}
