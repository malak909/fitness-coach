// One workout, one step at a time. Shared by all four programs.
//
// The Today screen used to be every card of the workout, all open at once: the
// week and workout chips, the warm-up, the program's rules, then ten full
// logging forms in a column. Nothing said which card was "now", a finished
// card looked much like an unfinished one, and the first exercise started a
// screen and a half down. Tony's words: "during the session, I need to know
// what's the next workout that I need to do. If I did complete it, it needs
// to kind of hide it."
//
// So the same cards are now shown through one frame:
//
//   before you start   which workout it is, one Start button, what is in it
//   warm-up            step one: tick it off or skip it
//   now                ONE open card, the exercise to do
//   after a set        what you just did, a rest clock, what comes next
//   done               finished exercises fold into a single line
//   up next            a short list; tap one to jump to it
//   finish             when everything is done the big button is Finish
//
// Three things came from Tony's notes after a Daily Grind workout:
//   - the rest clock is a dial. Turn it to your own time, tap Start, and that
//     is the rest from then on (the program's 30 to 60 seconds was too short
//     while he builds up);
//   - a superset is on screen as a superset: both exercises, the one to do now
//     open, the other folded down to its weight, its logged sets, and its own
//     "Change exercise". Either one can go first;
//   - the rest comes when the round is finished, whichever went first.
//
// This file owns only that frame. Each program still builds its own cards (a
// pair of moves, a single lift, a superset slot) and still talks to its own
// API; it hands them over as `items` and this decides which one is on screen.

import { barbellSvg } from './plates.js';

let C = null; // { el, collapsible }
export function mountFlow(ctx) { C = ctx; }

const fmt = (n) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10));

/**
 * What to load, as the thing you look at between sets: the bar drawn with its
 * plates, the number, then the sentence that says what to pick up.
 *
 *   bd        the breakdown from core (loadBreakdown), or null
 *   weight    the weight on the stepper, or null when there is none
 *   fallback  what to say when there is no weight yet
 *   onChange  opens the weight picker; null when this load has none
 */
export function loadBox(bd, weight, fallback, onChange = null) {
  const { el } = C;
  const box = el('div', { class: 'flow-load' });
  if (bd?.kind === 'bar' && Array.isArray(bd.perSide) && bd.bar != null) {
    box.append(el('div', { class: 'barbell-wrap', html: barbellSvg(bd.perSide, { bar: bd.bar, scale: 0.8 }) }));
  }
  const shown = bd?.total ?? weight;
  if (weight != null && weight > 0 && shown != null) box.append(el('div', { class: 'flow-load-big', text: `${fmt(shown)} lb` }));
  const say = bd?.plain ?? (weight == null ? fallback : null);
  if (say) box.append(el('div', { class: 'flow-load-say', text: say }));
  else if (weight != null && weight <= 0) box.append(el('div', { class: 'flow-load-say', text: `${fmt(weight)} lb` }));
  if (onChange) {
    box.append(el('button', {
      class: 'btn sm flow-load-change', text: weight == null ? 'Set the weight' : 'Change',
      'aria-label': weight == null ? 'Set the weight' : 'Change the weight',
      onclick: onChange,
    }));
  }
  return box;
}

// What the screen remembers between redraws, per workout. Lost on a restart,
// which is fine: "started" and "now" are worked out again from the sets logged.
const states = new Map();
function stateOf(id) {
  if (!states.has(id)) {
    states.set(id, {
      started: false,    // Start was tapped
      cur: null,         // the item picked from "Up next", or the one a set was just logged on
      doneOpen: false,   // the Done line is unfolded
      moreOpen: false,   // "Up next" shows the whole list
      pickerOpen: null,  // "Do a different workout" is open (null = the caller's default)
      lead: null,        // the member of a superset picked to go first
      rest: null,        // { from, until, total, set, paused, base, key, word, title, line, coach, itemDone }
      counts: null,      // sets logged per item at the last draw
      toTop: false,
    });
  }
  return states.get(id);
}
/** Forget every workout's place: after the program changes or the log is erased. */
export function resetFlow() { states.clear(); stopClock(); }

const isoDay = () => new Date().toISOString().slice(0, 10); // the same day the warm-up ticks use
const warmKey = () => `fc-wu:${isoDay()}`;
const warmState = () => { try { return localStorage.getItem(warmKey()); } catch { return null; } };
const setWarm = (v) => { try { localStorage.setItem(warmKey(), v); } catch { /* private mode: asked again next time */ } };

let clock = null;
function stopClock() { if (clock) { clearInterval(clock); clock = null; } }
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const left = (rest) => Math.max(0, Math.ceil((rest.until - Date.now()) / 1000));

// ---- the rest you set yourself ------------------------------------------
//
// Kept on the device, one figure per kind of rest (a Daily Grind superset, a
// 90-second lift, a 2-minute lift), so a longer rest between supersets does
// not also stretch something else.
export const DIAL = { min: 15, max: 300, step: 15 };
const clampRest = (s) => Math.min(DIAL.max, Math.max(DIAL.min, Math.round(s / DIAL.step) * DIAL.step));
const restKeyOf = (specId, item, sec) => `fc-rest:${item.restKey ?? `${String(specId).split(':')[0]}:${sec}`}`;
/** Your own rest for this kind, in seconds, or null when you have not set one. */
export function savedRest(key) {
  try {
    const n = Number(localStorage.getItem(key));
    return Number.isFinite(n) && n >= DIAL.min && n <= DIAL.max ? n : null;
  } catch { return null; }
}
function saveRest(key, sec) {
  try { if (sec == null) localStorage.removeItem(key); else localStorage.setItem(key, String(sec)); } catch { /* not kept */ }
}

/**
 * The dial, drawn: a ring that is full at five minutes, an arc for the time on
 * it, and the knob at the end of the arc. Minute marks round the outside.
 */
export function dialSvg(sec) {
  const R = 92, CX = 110, CY = 110, C = 2 * Math.PI * R;
  const f = Math.min(1, Math.max(0, sec / DIAL.max));
  const a = f * 2 * Math.PI;
  const kx = CX + R * Math.sin(a), ky = CY - R * Math.cos(a);
  let ticks = '';
  for (let m = 1; m <= 5; m++) {
    const t = (m * 60 / DIAL.max) * 2 * Math.PI;
    const x1 = CX + (R - 13) * Math.sin(t), y1 = CY - (R - 13) * Math.cos(t);
    const x2 = CX + (R - 21) * Math.sin(t), y2 = CY - (R - 21) * Math.cos(t);
    ticks += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" class="dial-tick"/>`;
  }
  return `<svg viewBox="0 0 220 220" aria-hidden="true">`
    + `<circle cx="${CX}" cy="${CY}" r="${R}" class="dial-track"/>`
    + `<circle cx="${CX}" cy="${CY}" r="${R}" class="dial-arc" stroke-dasharray="${(C * f).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 ${CX} ${CY})"/>`
    + ticks
    + `<circle cx="${kx.toFixed(1)}" cy="${ky.toFixed(1)}" r="13" class="dial-knob"/></svg>`;
}

/** Where on the dial a touch is, as seconds: straight up is five minutes. */
export function dialSeconds(dx, dy) {
  let deg = Math.atan2(dx, -dy) * 180 / Math.PI;
  if (deg < 0) deg += 360;
  const v = Math.round(deg / (360 / (DIAL.max / DIAL.step))) * DIAL.step;
  return v <= 0 ? DIAL.max : clampRest(v);
}

/**
 * Which item is "now".
 *
 * The one you are on until it is finished, then the first unfinished one in
 * the order the workout gives them. Inside a group (a superset's A and B, or a
 * circuit) it is the member with the fewest sets logged, so A is followed by
 * B and a circuit goes round. `lead` is the member picked to go first: the
 * machine for A is taken, so B opens the round.
 */
export function pickNow(items, cur, lead = null) {
  const open = items.filter((i) => !i.done);
  if (!open.length) return null;
  const at = items.find((i) => i.id === cur) ?? null;
  let now = at && !at.done ? at : null;
  // Finished one half of a group: its partner comes before anything else.
  if (!now && at && at.group != null) now = open.find((i) => i.group === at.group) ?? null;
  if (!now) now = open[0];
  if (now.group != null) {
    const g = open.filter((i) => i.group === now.group);
    const led = lead == null ? null : g.find((i) => i.id === lead);
    if (led) return led;
    const fewest = Math.min(...g.map((i) => i.logged));
    now = g.find((i) => i.logged === fewest) ?? now;
  }
  return now;
}

/**
 * How long to rest after a set on `hit`, with `next` the item that follows.
 *
 * A single lift rests its own time. In a group there is no rest while a
 * partner is a set behind (A, then straight to B); the rest comes once the
 * round is level, whichever member went first, and it is the group's rest.
 * Returns { sec, word } or null for "no rest".
 */
export function restAfter(items, hit, next) {
  if (!next) return null;
  if (hit.group == null) return hit.restSec > 0 ? { sec: hit.restSec, word: hit.restWord ?? 'Rest' } : null;
  if (next.id !== hit.id && next.group === hit.group && next.logged < hit.logged) return null;
  const g = items.filter((i) => i.group === hit.group);
  const longest = g.reduce((a, i) => ((i.restSec ?? 0) > (a.restSec ?? 0) ? i : a), hit);
  return longest.restSec > 0 ? { sec: longest.restSec, word: longest.restWord ?? 'Rest' } : null;
}

/** A set was just logged on `hit`: line up what comes next, and the rest before it. */
function afterSet(st, spec, hit) {
  const items = spec.items;
  st.started = true;
  st.lead = null;
  const next = pickNow(items, hit.id);
  st.cur = next?.id ?? null;
  const r = restAfter(items, hit, next);
  if (r) {
    const key = restKeyOf(spec.id, hit, r.sec);
    const total = savedRest(key) ?? r.sec;
    st.rest = {
      from: hit.id, until: Date.now() + total * 1000, total, set: total, paused: false, base: r.sec, key,
      word: r.word, title: hit.title, line: hit.lastLine ?? null, coach: hit.coach ?? null, itemDone: hit.done,
      setNo: hit.logged,
    };
  } else st.rest = null;
  st.toTop = true;
}

/**
 * The Today screen for a workout that is not finished (or one reopened to fix).
 *
 * spec:
 *   id            unique per workout on screen ("ffe:3", "grind:2:1", "block:2026-12-28:lowerA")
 *   head          { label, title, sub }                  the start card
 *   picker        () => element                           the program's week / workout chips
 *   picked        true when a workout other than the scheduled one is open
 *   warmup        { title, steps } or null,  warmNote      the note under the title
 *   items         [{ id, no, title, line, kit, short, done, logged, target, group, groupLabel,
 *                    restSec, restWord, restKey, lastLine, coach, loadText, card: () => element,
 *                    peek: ({ onLead, leadText }) => element }]
 *                 `peek` is the folded-down card for a superset partner. With it, a
 *                 group is shown whole; without it, one card at a time as before.
 *   finish        { label, hint, run: async () => void } or null when nothing is logged yet
 *   reopened      true for a finished workout opened again: every card shown, for fixing
 *   reopenedNote  the sentence that says what fixing a set does
 *   startActions  [() => element]   in the start card, under Start (log a run instead)
 *   startExtras   [() => element]   under the start card (the week's note, how today works)
 *   endExtras     [() => element]   at the bottom of the workout (cardio, cool-down)
 */
export function flowToday(spec) {
  const { el } = C;
  const st = stateOf(spec.id);
  const items = spec.items;

  // Spot the set that was logged since the last draw: the views re-render the
  // whole screen after a set, and that is the moment to rest and move on.
  if (st.counts && !spec.reopened) {
    const hit = items.find((i) => st.counts[i.id] != null && i.logged > st.counts[i.id]);
    if (hit) afterSet(st, spec, hit);
  }
  st.counts = Object.fromEntries(items.map((i) => [i.id, i.logged]));
  if (st.rest && !items.some((i) => i.id === st.rest.from)) st.rest = null;

  const root = el('div', { class: 'flow' });
  const paint = (toTop) => {
    stopClock();
    root.innerHTML = '';
    for (const n of build(spec, st, paint)) if (n) root.append(n);
    if (toTop) requestAnimationFrame(() => window.scrollTo(0, 0));
  };
  paint(st.toTop);
  st.toTop = false;
  return root;
}

function build(spec, st, paint) {
  const { el, collapsible } = C;
  const items = spec.items;
  const open = items.filter((i) => !i.done);
  const doneItems = items.filter((i) => i.done);
  const anyLogged = items.some((i) => i.logged > 0);
  const out = [];
  const extras = (list) => (list ?? []).map((f) => { try { return f(); } catch { return null; } });
  const pickerOpen = st.pickerOpen ?? !!spec.picked;

  // ---- a finished workout, opened again to fix something: every card, as before
  if (spec.reopened) {
    out.push(spec.picker());
    if (spec.reopenedNote) {
      out.push(el('div', { class: 'card tight' }, [el('p', { class: 'small muted', style: 'margin:0', text: spec.reopenedNote })]));
    }
    for (const it of items) out.push(it.card());
    out.push(...extras(spec.endExtras));
    return out;
  }

  // ---- before you start
  if (!st.started && !anyLogged) {
    const card = el('div', { class: 'card flow-start' }, [
      el('div', { class: 'flow-label accent', text: spec.head.label }),
      el('h2', { class: 'flow-title', text: spec.head.title }),
      el('p', { class: 'muted', style: 'margin:0 0 12px', text: spec.head.sub }),
      el('button', {
        class: 'btn primary wide flow-go', text: 'Start workout',
        onclick: () => { st.started = true; paint(true); },
      }),
      ...extras(spec.startActions),
      el('button', {
        class: 'flow-link center', text: pickerOpen ? 'Hide the other workouts' : 'Do a different workout',
        'aria-expanded': String(pickerOpen),
        onclick: () => { st.pickerOpen = !pickerOpen; paint(false); },
      }),
    ]);
    out.push(card);
    if (pickerOpen) out.push(spec.picker());
    out.push(...extras(spec.startExtras));
    out.push(el('div', { class: 'card flow-list' }, [
      el('div', { class: 'flow-label', text: 'What is in it' }),
      ...items.map((it) => el('div', { class: 'flow-row plain' }, [
        el('span', { class: 'flow-no', text: String(it.no) }),
        el('span', { class: 'flow-tx' }, [el('strong', { text: it.title }), el('span', { text: it.line })]),
        it.kit ? el('span', { class: 'flow-kit', text: it.kit }) : null,
      ])),
    ]));
    return out;
  }

  // ---- the workout
  const warm = warmState();
  const warming = !!spec.warmup && !warm && !anyLogged;
  const now = warming || st.rest ? null : pickNow(items, st.cur, st.lead);
  if (now) st.cur = now.id;
  const total = items.length;
  const pct = Math.round((doneItems.length / total) * 100);

  out.push(el('div', { class: 'flow-prog', role: 'status' }, [
    el('span', { class: 'small muted', text: `${doneItems.length} of ${total} done` }),
    el('div', { class: 'flow-bar' }, [el('i', { style: `width:${pct}%` })]),
  ]));

  // Finished things: one line, unfold to see or fix them.
  const names = [];
  if (spec.warmup && warm === 'done') names.push('Warm-up');
  for (const it of doneItems) names.push(it.short ?? it.title);
  if (names.length) {
    out.push(el('div', { class: 'flow-done' + (st.doneOpen ? ' open' : '') }, [
      el('button', {
        class: 'flow-done-head', 'aria-expanded': String(st.doneOpen),
        onclick: () => { st.doneOpen = !st.doneOpen; paint(false); },
      }, [
        el('strong', { text: '✓ Done' }),
        el('span', { class: 'flow-done-names', text: names.join(', ') }),
        doneItems.length ? el('span', { class: 'flow-link', text: st.doneOpen ? 'hide' : 'show' }) : null,
      ]),
      ...(st.doneOpen ? doneItems.map((it) => it.card()) : []),
    ]));
  }

  const upNext = (title, skip) => {
    const skipIds = [].concat(skip ?? []);
    const rest = open.filter((i) => !skipIds.includes(i.id));
    if (!rest.length) return null;
    const shown = st.moreOpen ? rest : rest.slice(0, 3);
    const box = el('div', { class: 'card flow-list' }, [el('div', { class: 'flow-label', text: title })]);
    for (const it of shown) {
      box.append(el('button', {
        class: 'flow-row', 'aria-label': `Go to ${it.title}`,
        onclick: () => { st.cur = it.id; st.lead = it.id; st.rest = null; setWarmIfWarming(); paint(true); },
      }, [
        el('span', { class: 'flow-no', text: String(it.no) }),
        el('span', { class: 'flow-tx' }, [el('strong', { text: it.title }), el('span', { text: [it.line, it.sub].filter(Boolean).join(' · ') })]),
        el('span', { class: 'flow-chev', text: '›' }),
      ]));
    }
    if (rest.length > shown.length) {
      box.append(el('button', { class: 'flow-row', onclick: () => { st.moreOpen = true; paint(false); } }, [
        el('span', { class: 'flow-no dash', text: `+${rest.length - shown.length}` }),
        el('span', { class: 'flow-tx' }, [el('span', { text: rest.slice(shown.length).map((i) => i.short ?? i.title).join(', ') })]),
        el('span', { class: 'flow-chev', text: '›' }),
      ]));
    }
    return box;
  };
  // Jumping to an exercise from the warm-up step means the warm-up is over.
  const setWarmIfWarming = () => { if (warming) setWarm('skip'); };

  if (warming) {
    // ---- step one: the warm-up
    const date = isoDay();
    const box = el('div', { class: 'card' }, [
      el('div', { class: 'spread' }, [el('strong', { style: 'font-size:15px', text: spec.warmup.title })]),
      spec.warmNote ? el('p', { class: 'small muted', style: 'margin:4px 0 2px', text: spec.warmNote }) : null,
    ]);
    spec.warmup.steps.forEach((step, i) => {
      const key = `ffe-wu:${date}:${i}`;
      const tick = el('input', { type: 'checkbox' });
      try { tick.checked = localStorage.getItem(key) === '1'; } catch { /* unticked */ }
      const row = el('label', { class: 'check' + (tick.checked ? ' on' : '') }, [tick, el('span', { text: step })]);
      tick.addEventListener('change', () => {
        try { localStorage.setItem(key, tick.checked ? '1' : '0'); } catch { /* not kept */ }
        row.classList.toggle('on', tick.checked);
      });
      box.append(row);
    });
    box.append(el('button', {
      class: 'btn primary wide', style: 'margin-top:10px', text: 'Warm-up done',
      onclick: () => { setWarm('done'); paint(true); },
    }));
    box.append(el('button', { class: 'flow-link center', text: 'Skip the warm-up', onclick: () => { setWarm('skip'); paint(true); } }));
    out.push(el('div', { class: 'flow-now' }, [el('div', { class: 'flow-label accent', text: 'Now · Warm-up' }), box]));
    out.push(upNext('Up next', null));
  } else if (st.rest) {
    // ---- after a set: what you did, the clock, what is next
    const r = st.rest;
    const next = pickNow(items, st.cur);
    out.push(el('div', { class: 'card tight' }, [
      el('div', { class: 'flow-ok', text: r.itemDone ? `✓ ${r.title} is done` : `✓ ${r.title}: set ${r.setNo} logged` }),
      r.line ? el('div', { class: 'small muted', text: r.line }) : null,
      r.coach ? el('div', { class: 'small', style: 'margin-top:4px;color:var(--accent)', text: r.coach }) : null,
    ]));
    const go = () => { st.rest = null; paint(true); };
    out.push(restCard(r, go));
    if (next) {
      const same = next.id === r.from;
      out.push(el('div', { class: 'flow-now' }, [
        el('div', { class: 'flow-label accent', text:
          same ? `Next · set ${next.logged + 1} of ${next.target}` : `Next · ${items.indexOf(next) + 1} of ${total}${next.groupLabel ? ' · ' + next.groupLabel : ''}` }),
        el('div', { class: 'card' }, [
          el('div', { class: 'flow-next' }, [
            el('strong', { text: next.title }),
            next.line ? el('span', { class: 'small muted', text: next.line }) : null,
          ]),
          next.loadText ? el('div', { class: 'flow-load' }, [el('div', { class: 'flow-load-say', text: same && next.sub ? `The same weight: ${next.loadText}` : next.loadText })]) : null,
          // A superset: the other half, and where it stands.
          ...(next.group == null ? [] : items.filter((i) => i.group === next.group && i.id !== next.id).map((m) => el('div', {
            class: 'small muted', style: 'margin-top:6px',
            text: `With it: ${m.title} · ${m.done ? 'done' : `${m.logged} of ${m.target} sets done`}`,
          }))),
          el('button', {
            class: 'btn primary wide', style: 'margin-top:10px',
            text: same ? `Start set ${next.logged + 1}` : `Start ${next.short ?? next.title}`, onclick: go,
          }),
        ]),
      ]));
      out.push(upNext('After that', next.id));
    }
  } else if (now) {
    // ---- the exercise to do now
    // A superset is shown as one: the member to do now open, the others folded
    // down to what they are loaded with, what is logged on them, and their own
    // "Change exercise". Any of them can be picked to go first.
    const mates = now.group == null ? [] : items.filter((i) => i.group === now.group && i.id !== now.id && i.peek);
    const shown = mates.length ? items.filter((i) => i.id === now.id || mates.includes(i)) : [now];
    out.push(el('div', { class: 'flow-now' }, [
      el('div', { class: 'flow-label accent', text: `Now · ${items.indexOf(now) + 1} of ${total}${now.groupLabel ? ' · ' + now.groupLabel : ''}` }),
      ...shown.map((it) => (it.id === now.id ? it.card() : it.peek({
        // Offered while the round has not started on either: once one of them
        // is a set ahead, the other is simply next.
        onLead: it.done || it.logged > now.logged ? null : () => { st.cur = it.id; st.lead = it.id; paint(true); },
        leadText: 'Do this one first',
      }))),
    ]));
    out.push(upNext('Up next', shown.map((i) => i.id)));
  } else if (spec.finish) {
    // ---- nothing left: the big button is Finish
    out.push(el('div', { class: 'flow-now' }, [
      el('div', { class: 'flow-label accent', text: 'That was the last one' }),
      el('div', { class: 'card' }, [
        el('p', { style: 'margin:0 0 10px', text: 'Every exercise is done. Finish to save the workout and set next time\'s weights.' }),
        finishButton(spec, 'btn primary wide', spec.finish.label),
      ]),
    ]));
  }

  // Leaving early is a decision, so it is offered, quietly, once a set is in.
  if (spec.finish && open.length && !warming) {
    out.push(el('div', { class: 'card tight' }, [
      el('div', { class: 'spread', style: 'align-items:center' }, [
        el('span', { class: 'small muted', text: spec.finish.hint ?? '' }),
        finishButton(spec, 'btn sm', 'Finish early'),
      ]),
    ]));
  }

  out.push(...extras(spec.endExtras));
  out.push(collapsible('Do a different workout', spec.picker(), !!spec.picked));
  return out;
}

/**
 * The rest, as a dial.
 *
 * It starts by itself at your own time for this kind of rest (the program's,
 * until you set one) and counts down. Turn the dial, or tap the 15-second
 * buttons, and it stops and shows the time you are setting; Start runs it and
 * keeps it as your rest from then on.
 */
function restCard(r, go) {
  const { el } = C;
  const face = el('div', { class: 'flow-clock', 'aria-live': 'off' });
  const ring = el('div', { class: 'dial-ring' });
  const dial = el('div', {
    class: 'flow-dial', role: 'slider', tabindex: '0', 'aria-label': 'Rest time',
    'aria-valuemin': String(DIAL.min), 'aria-valuemax': String(DIAL.max),
  }, [ring, face]);
  const note = el('div', { class: 'small muted flow-rest-note' });
  const start = el('button', { class: 'btn primary wide flow-rest-start' });
  const back = el('button', { class: 'flow-link center flow-rest-back' });
  const skip = el('button', { class: 'btn sm', text: 'Skip', onclick: go });

  const show = () => {
    const s = r.paused ? r.set : left(r);
    face.textContent = r.paused || s > 0 ? mmss(s) : 'Go';
    ring.innerHTML = dialSvg(s);
    dial.setAttribute?.('aria-valuenow', String(s));
    dial.setAttribute?.('aria-valuetext', r.paused ? `${mmss(s)}, not started` : `${mmss(s)} left`);
    dial.classList?.toggle('setting', r.paused);
    start.textContent = `Start ${mmss(r.set)}`;
    start.hidden = !r.paused;
    skip.hidden = r.paused;
    const mine = savedRest(r.key);
    note.textContent = r.paused ? `Set to ${mmss(r.set)}. Tap Start, and this is your rest from now on.`
      : mine != null && mine !== r.base ? `Your rest: ${mmss(mine)}.`
      : 'Turn the dial to set your own rest.';
    back.textContent = `Use the program's ${mmss(r.base)}`;
    back.hidden = r.paused || mine == null || mine === r.base;
  };
  const choose = (sec) => { r.set = clampRest(sec); r.paused = true; show(); };
  const run = (sec, keep) => {
    r.total = sec; r.set = sec; r.paused = false; r.until = Date.now() + sec * 1000;
    if (keep) saveRest(r.key, sec === r.base ? null : sec);
    show();
  };
  start.addEventListener('click', () => run(r.set, true));
  back.addEventListener('click', () => { saveRest(r.key, null); run(r.base, false); });

  // Dragging round the dial. A drag does not jump across the top: past five
  // minutes it stays at five, and below fifteen seconds it stays at fifteen.
  let dragging = false;
  const at = (ev) => {
    const b = dial.getBoundingClientRect();
    return dialSeconds(ev.clientX - (b.left + b.width / 2), ev.clientY - (b.top + b.height / 2));
  };
  dial.addEventListener('pointerdown', (ev) => {
    dragging = true;
    try { dial.setPointerCapture(ev.pointerId); } catch { /* no capture: the move events still arrive over the dial */ }
    choose(at(ev));
    ev.preventDefault?.();
  });
  dial.addEventListener('pointermove', (ev) => {
    if (!dragging) return;
    let v = at(ev);
    if (r.set >= DIAL.max * 0.75 && v <= DIAL.max * 0.25) v = DIAL.max;
    else if (r.set <= DIAL.max * 0.25 && v >= DIAL.max * 0.75) v = DIAL.min;
    if (v !== r.set) choose(v);
  });
  const drop = () => { dragging = false; };
  dial.addEventListener('pointerup', drop);
  dial.addEventListener('pointercancel', drop);
  dial.addEventListener('keydown', (ev) => {
    const d = ev.key === 'ArrowUp' || ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowDown' || ev.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    ev.preventDefault?.();
    choose((r.paused ? r.set : r.total) + d * DIAL.step);
  });

  // The buttons do what one click of the dial does.
  const step = (d) => choose((r.paused ? r.set : r.total) + d * DIAL.step);
  show();
  clock = setInterval(() => {
    if (!face.isConnected) { stopClock(); return; }
    if (!r.paused) show();
  }, 500);
  return el('div', { class: 'card flow-rest' }, [
    el('div', { class: 'flow-label center', text: r.word }),
    dial,
    el('div', { class: 'row', style: 'justify-content:center;margin-top:6px' }, [
      el('button', { class: 'btn sm', text: '−15 sec', 'aria-label': '15 seconds less', onclick: () => step(-1) }),
      el('button', { class: 'btn sm', text: '+15 sec', 'aria-label': '15 seconds more', onclick: () => step(1) }),
      skip,
    ]),
    start,
    note,
    back,
  ]);
}

function finishButton(spec, cls, text) {
  const { el } = C;
  return el('button', {
    class: cls, text,
    onclick: async (ev) => {
      const b = ev.currentTarget;
      b.disabled = true;
      try { await spec.finish.run(); } finally { if (b.isConnected) b.disabled = false; }
    },
  });
}

/** How many seconds a rest like "90 s", "2 min" or "60–90 s" is. The lower figure of a range. */
export function restSeconds(text, fallback = 75) {
  const m = /(\d+(?:\.\d+)?)\s*(?:[–-]\s*\d+(?:\.\d+)?)?\s*(min|m\b|sec|s\b)/i.exec(String(text ?? ''));
  if (!m) return fallback;
  const n = Number(m[1]);
  return Math.round(/^m/i.test(m[2]) ? n * 60 : n);
}

/** The words for what a card is loaded with, for the lists. */
export const KIT = {
  bar: 'Barbell', db: 'Dumbbells', machine: 'Machine', plate_machine: 'Plates', bw: 'No equipment',
  band: 'Band', plain: 'Weight', landmine: 'Landmine',
};
