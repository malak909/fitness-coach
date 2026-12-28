// The list behind "change exercise", shared by both programs' cards.
//
// Tony's case: every bench is taken, so he presses dumbbells. He asked for a
// button on the card, a short list of what to do instead for that body part,
// and the weight to start with said on the row — "if I'm benching 225, do I
// grab the 80s or the 60s?" (the 90s: see core/swaps.mjs).
//
// One-handed, mid-workout: big rows, the closest match on top, and the two
// ways out that are not a swap at the bottom — do it later, or something else.

// How the weight on a row was found, as a colour: yours, worked out, a test
// set, or no weight.
const TAG = {
  own: 'own', start: 'own',
  calc: 'calc', plates: 'calc', total: 'calc', same: 'calc', est: 'calc', match: 'calc',
  test: 'test', none: 'none',
};

/**
 * ctx   { el, toast }
 * opts  {
 *   load()         async -> { options: [{ key, group?, kit?, name, basis, short, flag? }] }
 *   onPick(key)    async — swap to that option
 *   onLater()      async, or null to leave the row out (the card is already last)
 *   laterText      what "Do it later" moves, where it is more than this card
 *   onOther(name)  async — log something typed in instead
 *   onClose()
 * }
 */
export function swapPanel({ el, toast }, opts) {
  const box = el('div', { class: 'swap-panel' });
  let busy = false;
  let typing = false;
  let typed = '';
  let options = null;
  let error = null;

  // One tap at a time: a second tap on a slow phone must not swap twice.
  const run = async (fn) => {
    if (busy) return;
    busy = true;
    try { await fn(); } catch (e) { toast(e.message, 'stop'); busy = false; }
  };

  const way = (title, sub, onclick) => el('button', { class: 'swap-opt', type: 'button', onclick }, [
    el('span', { class: 'swap-name', text: title }),
    el('span', { class: 'swap-kit', text: sub }),
  ]);

  function draw() {
    box.innerHTML = '';
    box.append(el('div', { class: 'spread', style: 'align-items:center' }, [
      el('strong', { style: 'font-size:14.5px', text: 'Do this instead, today only' }),
      el('button', { class: 'btn sm', type: 'button', text: 'Cancel', onclick: opts.onClose }),
    ]));
    box.append(el('p', { class: 'small muted', style: 'margin:2px 0 8px', text:
      'The planned one keeps its own numbers and is back next time.' }));

    if (error) {
      box.append(el('p', { class: 'small warn-text', text: error }));
    } else if (!options) {
      box.append(el('p', { class: 'small muted', text: 'Loading the list…' }));
    } else {
      let group = null;
      for (const o of options) {
        if (o.group && o.group !== group) {
          group = o.group;
          box.append(el('div', { class: 'swap-group', text: group }));
        }
        box.append(el('button', {
          class: 'swap-opt', type: 'button',
          'aria-label': `${o.kit ? o.kit + ': ' : ''}${o.name}. ${o.short}${o.flag ? '. ' + o.flag : ''}`,
          onclick: () => run(() => opts.onPick(o.key)),
        }, [
          o.kit ? el('span', { class: 'swap-kit', text: o.kit }) : null,
          el('span', { class: 'swap-name', text: o.name }),
          el('span', { class: 'swap-how' }, [
            el('span', { class: `swap-tag ${TAG[o.basis] ?? 'none'}`, text: o.short }),
            o.flag ? el('span', { class: 'swap-tag stop', text: o.flag }) : null,
          ]),
        ]));
      }
    }

    // Always the last two lines.
    box.append(el('div', { class: 'swap-group', text: 'Or' }));
    if (opts.onLater) {
      box.append(way('Do it later', opts.laterText ?? 'Moves this card to the end of today. Nothing else changes.',
        () => run(opts.onLater)));
    }
    if (!typing) {
      box.append(way('Something else', 'Type what you are doing. No weight is suggested for it.',
        () => { typing = true; draw(); box.querySelector('input')?.focus(); }));
    } else {
      const input = el('input', {
        type: 'text', maxlength: '80', placeholder: 'What are you doing instead?',
        'aria-label': 'What you are doing instead', autocomplete: 'off', enterkeyhint: 'done', value: typed,
        oninput: (e) => { typed = e.target.value; },
        onkeydown: (e) => { if (e.key === 'Enter') use(); },
      });
      const use = () => {
        const name = typed.trim();
        if (!name) { toast('Type what you are doing instead first.', 'stop'); input.focus(); return; }
        run(() => opts.onOther(name));
      };
      box.append(el('div', { class: 'swap-other' }, [
        input,
        el('button', { class: 'btn primary', type: 'button', text: 'Use it', onclick: use }),
      ]));
    }
  }

  draw();
  opts.load().then(
    (r) => { options = r.options ?? []; draw(); },
    (e) => { error = e.message || 'Could not load the list.'; draw(); },
  );
  return box;
}

/**
 * The line under a changed card's title: what it stands in for, the one-line
 * reason for its weight, and the way back while nothing is logged on it.
 *
 *   swap     { instead, note, flag?, other? } from the day API, or null
 *   later    the card was moved to the end of today
 *   onBack   put the planned one back (null once sets are logged)
 *   onOrder  put it back in order (null if it was not moved)
 */
export function swapLines({ el }, { swap, later, onBack, onOrder }) {
  const out = [];
  if (swap) {
    out.push(el('div', { class: 'swap-banner' }, [
      el('span', { class: 'small warn-text', style: 'font-weight:600', text: `Today only, instead of ${swap.instead}` }),
      onBack ? el('button', { class: 'btn sm', type: 'button', text: 'put it back', onclick: onBack }) : null,
    ]));
    if (swap.flag) out.push(el('div', { class: 'small warn-text', text: `Heads up: ${swap.flag}.` }));
  }
  if (later) {
    out.push(el('div', { class: 'swap-banner' }, [
      el('span', { class: 'small muted', text: 'Moved to the end for today.' }),
      onOrder ? el('button', { class: 'btn sm', type: 'button', text: 'back in order', onclick: onOrder }) : null,
    ]));
  }
  return out;
}
