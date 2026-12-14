// The "Last time" box on an exercise card, shared by every program.
//
// What was logged on this lift the last time it was trained (core/history.mjs),
// placed where the sets are entered, so the numbers to beat are in view while
// lifting. It stays put after today's sets go in, for the same reason. One
// tap shows the few times before that.
//
//   history   from the day's card: [{ when, ago, line, paired }], newest first
//   d         the card's own draft state; d.histOpen remembers the tap
//   redraw    redraws the card

export function historyBox({ el }, history, d, redraw) {
  const list = history ?? [];
  if (!list.length) {
    // One quiet line: on a first workout every card has this.
    return el('div', { class: 'hist empty' }, [
      el('span', { class: 'hist-t', text: 'Last time' }),
      el('span', { class: 'small muted', text: 'no sets logged yet' }),
    ]);
  }
  const [last, ...earlier] = list;
  const box = el('div', { class: 'hist' }, [
    el('div', { class: 'hist-head' }, [
      el('span', { class: 'hist-t', text: 'Last time' }),
      el('span', { class: 'small muted', text: `${last.when} · ${last.ago}` }),
    ]),
    el('div', { class: 'hist-line', text: last.line }),
  ]);
  if (last.paired) {
    box.append(el('div', { class: 'small muted', text: 'Each set: reps on the 1st move + reps on the 2nd.' }));
  }
  if (earlier.length) {
    if (d.histOpen) {
      for (const h of earlier) {
        box.append(el('div', { class: 'hist-row' }, [
          el('span', { class: 'small muted hist-date', text: h.when }),
          el('span', { class: 'small', text: h.line }),
        ]));
      }
    }
    box.append(el('button', {
      type: 'button', class: 'hist-more', 'aria-expanded': String(!!d.histOpen),
      text: d.histOpen ? 'Hide earlier' : `Show ${earlier.length} earlier`,
      onclick: () => { d.histOpen = !d.histOpen; redraw(); },
    }));
  }
  return box;
}
