// The Weekly review card: the top of the Progress tab, in every program.
//
// What the last seven days add up to (core/review.mjs): what to do first, then
// the evidence for it, folded away. And one button, "Send to coach", that
// hands the same week to a coach as plain text.
//
// Nothing leaves the phone until that button is tapped, and what leaves is
// exactly the text under "See what gets sent".

import { coachBrief } from './core/review.mjs';

let C = null; // { el, api, toast, render, program() }
export function mountReview(ctx) { C = ctx; }

// The question typed for the coach survives a redraw, but is not saved.
let question = '';

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older WebViews, and pages that are not allowed the clipboard.
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.append(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    return ok;
  }
}

// The phone's own share sheet where there is one (pick the Claude app, or
// anything else that takes text); otherwise the clipboard.
async function sendToCoach(text) {
  const { toast } = C;
  if (window.AndroidShell?.shareText) {
    window.AndroidShell.shareText('Weekly training review', text);
    return;
  }
  if (navigator.share) {
    try { await navigator.share({ title: 'Weekly training review', text }); return; }
    catch (e) { if (e?.name === 'AbortError') return; /* otherwise fall through to copying */ }
  }
  toast(await copyText(text)
    ? 'Copied. Paste it into your coach chat.'
    : 'Could not copy it. Open "See what gets sent" and copy the text from there.', 'ok');
}

function fold(el, title, kids, open = false) {
  const d = el('details', { class: 'rev-fold' }, [el('summary', { text: title }), ...kids]);
  if (open) d.open = true;
  return d;
}

export async function reviewCard() {
  const { el, api, toast, render } = C;
  const r = await api(`/api/weekly?program=${encodeURIComponent(C.program())}`);
  const card = el('div', { class: 'card review' });
  card.append(el('div', { class: 'spread', style: 'align-items:baseline' }, [
    el('h2', { style: 'margin:0', text: 'Weekly review' }),
    el('span', { class: 'small muted', text: `Last 7 days · ${r.label}` }),
  ]));

  if (r.empty) {
    card.append(el('p', { class: 'small', style: 'margin:8px 0 0', text: 'Nothing logged in the last 7 days.' }));
    card.append(el('p', { class: 'small muted', style: 'margin:4px 0 0', text:
      'Log a workout and this fills in: what went up, what stalled, where it hurt, what was missed, and what to do about each.' }));
    return card;
  }

  card.append(el('p', { class: 'rev-head', text: r.headline }));

  // What to do, first.
  card.append(el('div', { class: 'rev-do' }, [
    el('div', { class: 'hist-t', text: 'What to do' }),
    ...r.suggestions.slice(0, 6).map((s) => el('div', { class: 'rev-line', text: s })),
    r.suggestions.length > 6
      ? el('div', { class: 'small muted', style: 'margin-top:6px', text: `And ${r.suggestions.length - 6} more, in the sections below.` })
      : null,
  ]));

  // A workout left open: one tap runs the same finish as the Today screen.
  for (const u of r.unfinished) {
    if (!u.end) continue;
    card.append(el('button', {
      type: 'button', class: 'btn sm', style: 'margin:8px 0 0',
      text: `Finish ${u.when}'s workout`,
      onclick: async (ev) => {
        const button = ev.currentTarget;
        button.disabled = true;
        try {
          await api(u.end.route, u.end.body, 'POST');
          toast('Finished. Next time\'s weights are set from it.', 'ok');
          render();
        } catch (e) { toast(e.message, 'stop'); button.disabled = false; }
      },
    }));
  }

  // The evidence, folded away.
  const change = (i) => el('div', { class: 'rev-item' }, [
    el('div', { class: 'small', style: 'font-weight:600', text: i.name }),
    el('div', { class: 'small muted', text: `${i.beforeWhen}: ${i.before}` }),
    el('div', { class: 'small', text: `This week: ${i.now}` }),
  ]);
  const folds = el('div', { style: 'margin-top:10px' });
  if (r.cardio?.sessions) {
    folds.append(fold(el, `Cardio: ${r.cardio.sessions}, ${r.cardio.minutes} minutes`, r.cardio.rows.map((c) => el('div', { class: 'rev-item' }, [
      el('div', { class: 'small', style: 'font-weight:600', text: c.head }),
      el('div', { class: 'small muted', text: [c.when, c.sub, c.after ? `after ${c.after}` : null, c.pain != null ? `next morning ${c.pain}/10` : null].filter(Boolean).join(' · ') }),
    ]))));
  }
  if (r.pain.length) {
    folds.append(fold(el, `Pain on ${r.pain.length}`, r.pain.map((p) => el('div', { class: 'rev-item' }, [
      el('div', { class: 'small', style: 'font-weight:600', text: p.name }),
      el('div', { class: 'small' + (p.stop ? ' warn-text' : ''), text: `${p.pain}/10${p.area ? `, ${p.area}` : ''} · ${p.when}` }),
    ])), true));
  }
  if (r.stalled.length) {
    folds.append(fold(el, `Stalled: ${r.stalled.length}`, r.stalled.map((s) => el('div', { class: 'rev-item' }, [
      el('div', { class: 'small', style: 'font-weight:600', text: s.name }),
      ...s.lines.map((l) => el('div', { class: 'small muted', text: `${l.when}: ${l.line}` })),
    ])), true));
  }
  if (r.down.length) folds.append(fold(el, `Went down: ${r.down.length}`, r.down.map(change)));
  if (r.up.length) folds.append(fold(el, `Went up: ${r.up.length}`, r.up.map(change)));
  if (r.same.length) folds.append(fold(el, `About the same: ${r.same.length}`, r.same.map(change)));
  if (r.uncompared.length) {
    folds.append(fold(el, `Not compared: ${r.uncompared.length}`, [
      el('div', { class: 'small muted', style: 'margin:4px 0', text:
        'Last time was at very different reps, so comparing the two would not be fair.' }),
      ...r.uncompared.map(change),
    ]));
  }
  if (r.fresh.length) {
    folds.append(fold(el, `First time: ${r.fresh.length}`, r.fresh.map((i) => el('div', { class: 'rev-item' }, [
      el('div', { class: 'small', style: 'font-weight:600', text: i.name }),
      el('div', { class: 'small', text: i.now }),
    ]))));
  }
  if (r.skipped.length) {
    folds.append(fold(el, `Skipped inside a workout: ${r.skipped.length}`, r.skipped.map((s) => el('div', { class: 'rev-item' }, [
      el('div', { class: 'small', style: 'font-weight:600', text: `${s.when} · ${s.title}` }),
      el('div', { class: 'small muted', text: s.names.join(', ') }),
    ]))));
  }
  folds.append(fold(el, `The workouts: ${r.log.length}`, r.log.map((e) => el('div', { class: 'rev-item' }, [
    el('div', { class: 'small', style: 'font-weight:600', text: `${e.when} · ${e.title}` }),
    el('div', { class: 'small muted', text:
      `${e.finished ? 'Finished' : e.inProgress ? 'In progress' : 'Not finished'} · ${e.lifts.length} lift${e.lifts.length === 1 ? '' : 's'} logged` }),
  ]))));
  // ---- Send to coach
  const brief = () => coachBrief(r, question);
  const preview = el('pre', { class: 'rev-pre', text: brief() });
  const ask = el('textarea', {
    class: 'rev-ask', rows: '2', placeholder: 'Anything you want to ask? (optional)',
    'aria-label': 'A question for your coach, optional',
  });
  ask.value = question;
  ask.addEventListener('input', () => { question = ask.value; preview.textContent = brief(); });

  const send = el('div', { class: 'rev-send' }, [
    el('div', { class: 'small', style: 'font-weight:600', text: 'Want a second opinion?' }),
    el('p', { class: 'small muted', style: 'margin:2px 0 8px', text:
      'The app only follows fixed rules. Send this week to a coach who can think about it: '
      + 'your Claude coach chat, or anyone else. It goes as plain text.' }),
    ask,
    el('div', { class: 'row', style: 'gap:8px;margin-top:8px' }, [
      el('button', { type: 'button', class: 'btn primary', text: 'Send to coach', onclick: () => sendToCoach(brief()) }),
      el('button', {
        type: 'button', class: 'btn sm', text: 'Copy',
        onclick: async () => toast(await copyText(brief()) ? 'Copied.' : 'Could not copy it.', 'ok'),
      }),
    ]),
    fold(el, 'See what gets sent', [preview]),
    el('p', { class: 'small muted', style: 'margin:6px 0 0', text:
      'Nothing leaves this phone until you tap Send or Copy.' }),
  ]);
  // The headline and "What to do" are the review. The evidence and the coach
  // text sit one tap down, so History, Lifts and Cardio are not pushed off
  // the screen by them.
  card.append(fold(el, 'The whole week, and Send to coach', [folds, send]));
  return card;
}
