/* Tony's Fitness Coach — front end. Vanilla JS, no framework. */

// `api` comes from the build: net-api.js talks to the PC server over HTTP,
// local-api.js runs the same routes on-device against IndexedDB. Same signature.
import { api, isLocal } from './api.js';
import * as sess from './session.js';
import { lineChart } from './chart.js';
import { loadBreakdown } from './core/progression.mjs';
import { mountFfe, viewFfeToday, viewFfePlan, viewFfeProgress } from './ffe-view.js';
import { mountBlock, viewBlockToday, viewBlockProgress, resetBlockView, SHORT as BLOCK_SHORT } from './block-view.js';
import { BUILD } from './build-info.js';

const $ = (s, r = document) => r.querySelector(s);
const el = (t, props = {}, kids = []) => {
  const n = document.createElement(t);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k === 'html') n.innerHTML = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v != null && v !== false) n.setAttribute(k, v);
  }
  for (const c of [].concat(kids)) if (c != null && c !== false) n.append(c);
  return n;
};
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let toastTimer;
function toast(msg, kind = '') {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast ' + kind;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, kind === 'stop' ? 9000 : 4200);
}

const state = {
  tab: 'today', plan: null, day: null, draft: {}, logTab: 'cardio', progressField: 'weight',
  // The gym profile, loaded once when the plan tab is first opened. equipDirty
  // keeps the card open and the Save button live across re-renders.
  equip: null, equipDirty: false,
};
const todayISO = () => new Date().toLocaleDateString('en-CA');

// An explicit date to work on, for the session you forgot to log on the day.
// Both API implementations already take ?date=; this is the UI passing it.
// It lives in the URL so a reload keeps it, and viewToday() shows a banner
// whenever it is not today — sets get written against this date, so it must be
// impossible to mistake last Monday's screen for this morning's.
const VIEW_DATE = (() => {
  const d = new URLSearchParams(location.search).get('date');
  return d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
})();
const dayQuery = () => (VIEW_DATE ? `/api/day?date=${VIEW_DATE}` : '/api/day');
const fmtW = (n) => (n == null ? '—' : (Number.isInteger(n) ? n : Math.round(n * 10) / 10));
const painClass = (p) => (p == null ? '' : p >= 6 ? 'stop' : p >= 4 ? 'warn' : 'ok');

// ------------------------------------------------------------ shell

$('#tabs').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-tab]');
  if (!b) return;
  state.tab = b.dataset.tab;
  for (const x of $('#tabs').children) x.classList.toggle('active', x === b);
  render();
});
$('#tb-refresh').addEventListener('click', () => render(true));

// The session screen is handed the same helpers the rest of the UI uses, rather
// than importing ui.js back — that would be a cycle.
sess.configure({
  el, toast, api,
  refresh: () => render(),
  finish: (opts) => endSessionNow(opts),
});

async function endSessionNow({ notes = null, status = null, feel = null, pain = null } = {}) {
  const date = state.day?.date ?? todayISO();
  try {
    // How you walked out goes in first, so the weekly pain trend and the next
    // session's guidance are built from it rather than from a separate daily
    // form nobody fills in.
    if (pain || feel) {
      await api('/api/checkin', {
        date,
        painBack: pain?.back ?? 0, painHip: pain?.hip ?? 0, painShoulder: pain?.shoulder ?? 0,
        notes: notes || null,
      }).catch(() => { /* the session still ends; the check-in is not the point */ });
    }
    const res = await api('/api/session/end', { date, notes, status });
    sess.leave();
    showEndSession(res);
  } catch (e) {
    toast(e.message, 'warn');
  }
}

async function render(force) {
  const view = $('#view');

  // Which program the app runs decides the whole layout. Loaded once; the
  // switch on the Plan tab re-renders through here.
  if (state.program == null) {
    try {
      const s = await api('/api/settings');
      state.program = s.program ?? 'ffe';
      state.equip = state.equip ?? s.equipment;
    } catch { state.program = 'ffe'; }
    applyProgramTabs();
  }

  if (state.program === 'ffe' || state.program === 'block') {
    // Re-rendering the same tab (logging a set) keeps the scroll position:
    // you are standing at a rack, and the page jumping after every set is
    // how you lose your place. Changing tabs starts at the top.
    const sameTab = state._ffeTab === state.tab;
    const y = sameTab ? window.scrollY : 0;
    state._ffeTab = state.tab;
    try {
      const views = state.program === 'ffe'
        ? { today: viewFfeToday, plan: viewFfePlanTab, progress: viewFfeProgress }
        : { today: viewBlockToday, plan: viewBlockPlanTab, progress: viewBlockProgress };
      const node = await (views[state.tab] ?? views.today)();
      view.innerHTML = '';
      view.append(node);
      window.scrollTo(0, y);
    } catch (e) {
      view.innerHTML = '';
      // No block yet: start one, dated today, and open it. Full, Fast,
      // Extended has no start screen, and the block's was where the 8-week
      // program "wasn't doing it" — a form between choosing the program and
      // seeing a workout. Starting weight and waist come from the weigh-ins;
      // a different start date is on the Plan tab (Start over). One attempt
      // per try, so a failure shows its reason instead of looping.
      if (e.data?.code === 'no_block' && state.program === 'block' && !autoStartTried) {
        autoStartTried = true;
        let failed = null;
        try {
          await api('/api/block', { startDate: todayISO() });
          toast('Your 8-week block starts today — week 1 of 8.', 'ok');
        } catch (e2) { failed = e2; }
        if (failed) { view.append(startFailedCard(failed)); return; }
        await render(true);
        autoStartTried = false; // armed again for next time (say, after erasing the data)
        return;
      }
      view.append(e.data?.code === 'no_block' ? startFailedCard(e) : errCard(e));
    }
    return;
  }

  if (force || !state.plan) {
    view.innerHTML = '<div class="loading">Loading…</div>';
    try { state.plan = await api('/api/plan'); } catch (e) { view.innerHTML = ''; view.append(errCard(e)); return; }
  }

  // Mid-workout, the session screen owns the view. It deliberately does NOT
  // scroll to the top on every re-render: you are standing at a rack, and having
  // the page jump after each logged set is how you lose your place.
  if (sess.session.active && state.tab === 'today') {
    try {
      const day = await api(dayQuery());
      state.day = day;
      setTopbar(`${day.session.name}`, `${day.weekLabel} · target RPE ${day.targetRpe}`);
      document.body.classList.add('in-session');
      // Hold the scroll across a re-render (logging a set must not move the
      // page under your thumb), but start at the top when the exercise changes.
      const y = sess.session.toTop ? 0 : window.scrollY;
      sess.session.toTop = false;
      view.innerHTML = '';
      view.append(sess.renderSession(day));
      window.scrollTo(0, y);
      return;
    } catch (e) {
      sess.leave();
      view.innerHTML = ''; view.append(errCard(e));
      return;
    }
  }
  document.body.classList.remove('in-session');

  try {
    const fn = { today: viewToday, log: viewLog, review: viewReview, goals: viewGoals, plan: viewPlan }[state.tab];
    const node = await fn();
    view.innerHTML = '';
    view.append(node);
    window.scrollTo(0, 0);
  } catch (e) {
    if (e.data?.code === 'no_block') { view.innerHTML = ''; view.append(await viewStartBlock()); return; }
    view.innerHTML = ''; view.append(errCard(e));
  }
}

function errCard(e) {
  return el('div', { class: 'card' }, [
    el('h2', { text: 'Something broke' }),
    el('p', { class: 'small muted', text: e.message || String(e) }),
    el('button', { class: 'btn', onclick: () => render(true), text: 'Try again' }),
  ]);
}

// The block starts itself the first time it is opened (see render()).
let autoStartTried = false;

// If that ever fails, say so in words a screenshot can carry back, and keep
// the way out to the other program right there.
function startFailedCard(e) {
  const wrap = el('div');
  wrap.append(el('div', { class: 'card' }, [
    el('h2', { text: 'The 8-week block did not start' }),
    el('p', { class: 'small muted', text: `Reason: ${e.message || String(e)}` }),
    el('button', {
      class: 'btn primary wide', text: 'Try again',
      onclick: () => { autoStartTried = false; render(true); },
    }),
  ]));
  wrap.append(programCard());
  return wrap;
}

function setTopbar(title, sub) {
  $('#tb-title').textContent = title;
  $('#tb-sub').textContent = sub || '';
}

// ------------------------------------------------------------ start block

async function viewStartBlock() {
  setTopbar('Fitness Coach', 'No block started');
  const wrap = el('div');
  wrap.append(el('div', { class: 'card' }, [
    el('h1', { text: 'Start your 8-week block' }),
    el('p', { class: 'small muted', text: 'Week 1 calibrates, weeks 2–7 build, week 8 deloads and retests. Starting weight and waist are what the cut goal is scored against — put them in now if you have them.' }),
    field('Start date (a Monday works best)', el('input', { type: 'date', id: 'f-start', value: todayISO() })),
    el('div', { class: 'grid2' }, [
      field('Starting weight (lb)', el('input', { type: 'number', id: 'f-weight', inputmode: 'decimal', step: '0.1', placeholder: 'e.g. 212' })),
      field('Starting waist (in)', el('input', { type: 'number', id: 'f-waist', inputmode: 'decimal', step: '0.1', placeholder: 'e.g. 38' })),
    ]),
    el('button', {
      class: 'btn primary wide', text: 'Start block',
      onclick: async (ev) => {
        ev.target.disabled = true;
        try {
          await api('/api/block', {
            startDate: $('#f-start').value,
            startWeight: $('#f-weight').value,
            startWaist: $('#f-waist').value,
          });
          toast('Block started. Week 1 is calibration — find RPE 7.', 'ok');
          state.tab = 'today';
          for (const x of $('#tabs').children) x.classList.toggle('active', x.dataset.tab === 'today');
          render(true);
        } catch (e) { toast(e.message, 'stop'); ev.target.disabled = false; }
      },
    }),
  ]));
  // The switch back, right here: no block yet must never mean no way out.
  wrap.append(programCard());
  return wrap;
}

function field(labelText, input) {
  return el('div', { class: 'field' }, [el('label', { text: labelText }), input]);
}

// ------------------------------------------------------------ TODAY

async function viewToday() {
  const [day, dash] = await Promise.all([api(dayQuery()), api('/api/dashboard')]);
  state.day = day;
  setTopbar(`${day.session.day} — ${day.session.name}`, `${day.weekLabel} · target RPE ${day.targetRpe}`);

  const wrap = el('div');

  // Loud, because every set logged from here is dated to this day, not today.
  if (VIEW_DATE && VIEW_DATE !== todayISO()) {
    wrap.append(el('div', { class: 'card tight' }, [
      el('div', { class: 'callout warn' }, [
        el('div', { text: `You are working on ${day.session.day} ${VIEW_DATE} — not today.` }),
        el('div', { class: 'small muted', text: 'Anything you log is saved against that date.' }),
        el('button', {
          class: 'btn sm', text: 'Back to today',
          onclick: () => { location.search = ''; },
        }),
      ]),
    ]));
  }

  // Nudges that actually matter, in priority order.
  if (dash.awaitingPain.length) {
    const r = dash.awaitingPain[dash.awaitingPain.length - 1];
    wrap.append(el('div', { class: 'card tight' }, [
      el('div', { class: 'callout warn' }, [
        el('div', { text: `Next-morning pain missing for your run on ${r.date}.` }),
        el('div', { class: 'small muted', text: 'The run gate cannot advance without it.' }),
        painScale('gate-pain', null, (v) => {
          api('/api/cardio/pain', { id: r.id, nextMorningPain: v })
            .then((res) => { toast(`Logged. Run week ${res.gate.runWeek}.`, 'ok'); render(true); })
            .catch((e) => toast(e.message, 'stop'));
        }),
      ]),
    ]));
  }
  // Bodyweight and waist are a monthly measurement. Nagging for them daily made
  // the app about the scale, when the point is the training — and pain now comes
  // out of the end-of-session review, where you actually notice it.
  const daysSinceWeighIn = dash.lastWeighIn
    ? Math.round((Date.parse(todayISO()) - Date.parse(dash.lastWeighIn)) / 86400000)
    : null;
  if (daysSinceWeighIn == null || daysSinceWeighIn >= 28) {
    wrap.append(el('div', { class: 'card tight row' }, [
      el('span', { class: 'small', text: daysSinceWeighIn == null
        ? 'No bodyweight or waist on record yet.'
        : `Last weigh-in was ${daysSinceWeighIn} days ago.` }),
      el('button', { class: 'btn sm', text: 'Measure', onclick: () => { state.tab = 'log'; state.logTab = 'checkin'; syncTabs(); render(); } }),
    ]));
  }

  // Header stats
  wrap.append(el('div', { class: 'card' }, [
    el('div', { class: 'spread' }, [
      el('div', {}, [
        el('h1', { text: `${day.session.name}` }),
        el('div', { class: 'small muted', text: `${day.session.focus} · ~${day.session.minutes} min` }),
      ]),
      el('div', { class: 'row' }, [
        el('span', { class: 'pill accent', text: `Week ${day.week}/8` }),
        day.deloadWeek ? el('span', { class: 'pill warn', text: 'Deload' }) : null,
      ]),
    ]),
    el('hr'),
    el('div', { class: 'grid3 small' }, [
      stat('Sessions', `${dash.attendance.counted}/48`, dash.attendance.onPace ? 'ok' : ''),
      stat('Run week', `${dash.runWeek}/8`, dash.behindBy >= 2 ? 'warn' : ''),
      stat('Goals', `${dash.goals.hits}/7`, dash.goals.hits >= 5 ? 'ok' : ''),
    ]),
  ]));

  if (day.session.rest) {
    wrap.append(el('div', { class: 'card' }, [
      el('h2', { text: 'Rest day' }),
      el('p', { class: 'small muted', text: 'Off (church). Optional easy walk. Saturday can move here if it got missed.' }),
    ]));
  }

  // Warm-up
  wrap.append(collapsible(day.warmup.title, el('div', {}, day.warmup.steps.map((s, i) =>
    checkItem(`warm-${day.date}-${i}`, `${i + 1}. ${s}`)))));

  // Cardio
  if (day.cardio) {
    const c = day.cardio;
    const done = day.cardioLogged.length > 0;
    wrap.append(el('div', { class: 'card' }, [
      el('div', { class: 'spread' }, [
        el('h2', { text: 'Cardio' }),
        done ? el('span', { class: 'pill ok', text: 'Logged' }) : null,
      ]),
      el('div', { class: 'call', text: c.prescription || c.label }),
      c.behindBy >= 1 ? el('div', { class: 'small muted', text: `Run week ${c.runWeek} of calendar week ${day.week} — ${c.behindBy} behind. ${c.gateRule}` }) : null,
      el('button', {
        class: 'btn sm', text: done ? 'Log another' : 'Log this cardio',
        onclick: () => { state.tab = 'log'; state.logTab = 'cardio'; state.draft.cardioType = c.type; syncTabs(); render(); },
      }),
    ]));
  }

  // Circuit / mobility checklist days
  if (day.session.checklist) {
    const body = el('div');
    if (day.session.rounds > 1) body.append(el('p', { class: 'small muted', text: `${day.session.rounds} rounds.` }));
    for (let r = 1; r <= (day.session.rounds || 1); r++) {
      if (day.session.rounds > 1) body.append(el('h3', { text: `Round ${r}` }));
      day.session.checklist.forEach((item, i) =>
        body.append(checkItem(`circ-${day.date}-${r}-${i}`, item)));
    }
    if (day.session.circuitNote) body.append(el('p', { class: 'small muted', text: day.session.circuitNote }));
    wrap.append(el('div', { class: 'card' }, [el('h2', { text: day.session.name }), body]));
  }

  // Lifts — a preview you can judge before committing, then one button in.
  // Logging happens on the session screen (session.js), not here: a list of
  // accordions is the wrong shape for something you use between working sets.
  if (day.exercises.length) {
    // Working sets only, so the numerator matches the denominator: warm-ups are
    // not part of the prescribed work.
    const loggedSets = day.exercises.reduce(
      (a, e) => a + e.logged.filter((s) => s.kind !== 'warmup').length, 0);
    const allSets = day.exercises.reduce((a, e) => a + e.sets, 0);
    const started = loggedSets > 0;

    const lifts = el('div', { class: 'card' }, [
      el('div', { class: 'spread' }, [
        el('h2', { text: 'Lifts' }),
        el('span', {
          class: 'pill' + (loggedSets === allSets ? ' ok' : ''),
          text: `${loggedSets}/${allSets} sets`,
        }),
      ]),
    ]);

    if (day.week === 1) {
      lifts.append(el('p', { class: 'small muted', text: 'Week 1: find the weight that hits the bottom of the rep range at RPE 7 — about 3 reps left in the tank. Log it and the app prescribes from it.' }));
    }

    lifts.append(el('div', { class: 'preview' }, day.exercises.map((ex, i) => el('button', {
      class: 'prev-row' + (ex.setsRemaining === 0 ? ' done' : ''),
      onclick: () => { sess.enter(day); sess.session.idx = i; render(); },
    }, [
      el('span', { class: 'prev-i', text: ex.setsRemaining === 0 ? '✓' : String(i + 1) }),
      el('span', { class: 'prev-main' }, [
        el('span', { class: 'prev-nm', text: ex.name }),
        el('span', { class: 'prev-call', text: ex.call }),
      ]),
      el('span', { class: 'prev-sets', text: `${ex.sets}×${ex.repTarget}` }),
    ]))));

    lifts.append(el('button', {
      class: 'btn primary huge',
      text: started
        ? (loggedSets === allSets ? 'Review the session' : 'Continue workout')
        : 'Start workout',
      onclick: () => { sess.enter(day); render(); },
    }));
    if (!started) {
      lifts.append(el('p', { class: 'small muted center', text: 'Warm up first — it is the card below.' }));
    }
    wrap.append(lifts);

    // Shorthand still here for anyone who would rather type than tap, but out of
    // the way: it is the fallback now, not the main path.
    wrap.append(collapsible('Log by typing instead', el('div', {}, [
      el('p', { class: 'small muted', text: 'Type a set the way you would tell your coach.' }),
      el('div', { class: 'row' }, [
        el('input', { id: 'sh-line', placeholder: 'squat 135x10 rpe 7 pain 1', style: 'flex:1;min-width:180px', autocapitalize: 'off', autocomplete: 'off' }),
        el('button', {
          class: 'btn primary', text: 'Log',
          onclick: async (ev) => {
            const line = $('#sh-line').value.trim();
            if (!line) return;
            ev.target.disabled = true;
            try {
              const res = await api('/api/shorthand', { line, date: day.date });
              if (!res.ok) { toast(res.error, 'warn'); return; }
              $('#sh-line').value = '';
              toast(res.call, res.stop ? 'stop' : 'ok');
              await render(true);
            } catch (e) { toast(e.message, 'stop'); }
            finally { ev.target.disabled = false; }
          },
        }),
      ]),
    ])));
  }

  // Cooldown
  wrap.append(collapsible(day.cooldown.title, el('p', { class: 'small', text: day.cooldown.text })));

  // End session
  if (day.exercises.length || day.session.checklist) {
    wrap.append(el('div', { class: 'card' }, [
      el('h2', { text: 'End session' }),
      el('p', { class: 'small muted', text: 'Applies the progression rules, saves the decisions for next time, and gives you tracker-ready rows.' }),
      el('button', {
        class: 'btn primary wide', text: 'End session',
        onclick: async (ev) => {
          ev.target.disabled = true;
          try {
            const res = await api('/api/session/end', { date: day.date });
            showEndSession(res);
          } catch (e) { toast(e.message, 'warn'); ev.target.disabled = false; }
        },
      }),
      el('div', { class: 'row', style: 'margin-top:8px' }, [
        el('button', {
          class: 'btn sm', text: 'Mark skipped',
          onclick: async () => {
            await api('/api/session/status', { date: day.date, status: 'skipped' });
            toast('Marked skipped.'); render(true);
          },
        }),
      ]),
    ]));
  }

  return wrap;
}

function syncTabs() {
  for (const x of $('#tabs').children) x.classList.toggle('active', x.dataset.tab === state.tab);
}

function stat(label, value, kind) {
  return el('div', {}, [
    el('div', { class: 'muted', style: 'font-size:11.5px;text-transform:uppercase;letter-spacing:.04em', text: label }),
    el('div', { class: 'mono', style: 'font-size:19px;font-weight:700', text: value }),
  ]);
}

function collapsible(title, body, open = false) {
  const card = el('div', { class: 'card tight' });
  const inner = el('div', { style: open ? '' : 'display:none' }, [body]);
  const head = el('div', {
    class: 'spread', style: 'cursor:pointer',
    onclick: () => { const o = inner.style.display === 'none'; inner.style.display = o ? '' : 'none'; chev.textContent = o ? '▾' : '▸'; },
  }, [el('strong', { style: 'font-size:14.5px', text: title })]);
  const chev = el('span', { class: 'muted', text: open ? '▾' : '▸' });
  head.append(chev);
  card.append(head, inner);
  return card;
}

function checkItem(key, text) {
  const on = localStorage.getItem('chk:' + key) === '1';
  const box = el('input', { type: 'checkbox' });
  box.checked = on;
  const row = el('label', { class: 'check' + (on ? ' on' : '') }, [box, el('span', { text })]);
  box.addEventListener('change', () => {
    localStorage.setItem('chk:' + key, box.checked ? '1' : '0');
    row.classList.toggle('on', box.checked);
  });
  return row;
}

function inputBound(type, obj, key, attrs = {}) {
  const i = el('input', { type, value: obj[key] ?? '', ...attrs });
  i.addEventListener('input', () => { obj[key] = i.value; });
  return i;
}

function painScale(id, value, onPick) {
  const wrap = el('div', { class: 'scale' });
  for (let n = 0; n <= 10; n++) {
    const b = el('button', { type: 'button', text: String(n) });
    const mark = () => {
      for (const c of wrap.children) c.className = '';
      b.className = 'sel ' + (n >= 6 ? 'stop' : n >= 4 ? 'warn' : '');
    };
    if (value === n) mark();
    b.addEventListener('click', () => {
      mark();
      onPick(n);
      if (n >= 6) toast('Pain 6+: stop that movement and get it checked. No coaching around it.', 'stop');
      else if (n >= 4) toast('Pain 4–5: modify — less load or range, or swap the exercise.', 'warn');
    });
    wrap.append(b);
  }
  return wrap;
}

function ruleClass(rule) {
  return rule === 'GO UP' ? 'ok' : rule === 'GO DOWN' ? 'warn' : (rule === 'SWAP' || rule === 'STOP') ? 'stop' : '';
}

function showEndSession(res) {
  const wrap = el('div');
  setTopbar('Session ended', `${res.session} · week ${res.week}`);

  if (res.redFlags.length) {
    wrap.append(el('div', { class: 'card' }, [
      el('div', { class: 'callout stop' }, [
        el('div', { class: 'big', text: 'Red flag' }),
        ...res.redFlags.map((f) => el('div', { class: 'small', text: f })),
      ]),
    ]));
  }

  wrap.append(el('div', { class: 'card' }, [
    el('h2', { text: 'Summary' }),
    ...res.summary.map((s) => el('p', { class: 'small', text: s })),
  ]));

  // What you actually did instead, and what it counted as. Without this a swap
  // looks like a gap in the record rather than the same work by another route.
  if (res.substitutions?.length) {
    wrap.append(el('div', { class: 'card' }, [
      el('h2', { text: 'Stand-ins' }),
      ...res.substitutions.map((s) => el('p', { class: 'small' }, [
        el('strong', { text: s.did }),
        el('span', { text: ` instead of ${s.instead_of} — ${fmtW(s.lifted)} lb` }),
        s.counts_as != null
          ? el('span', { class: 'ok-text', text: ` · counts as ${fmtW(s.counts_as)} lb on ${s.instead_of.toLowerCase()}` })
          : el('span', { class: 'muted', text: ' · no honest conversion, so it is logged on its own' }),
      ])),
    ]));
  }

  wrap.append(el('div', { class: 'card' }, [
    el('h2', { text: 'Next session' }),
    el('div', { class: 'tablewrap' }, [tableFrom(
      ['Exercise', 'Rule', 'Next', 'Why'],
      res.decisions.map((d) => [
        d.exercise,
        el('span', { class: 'pill ' + ruleClass(d.rule), text: d.rule }),
        d.swapTo ? `swap → ${d.swapTo}` : (d.call || '—'),
        el('span', { class: 'small muted', text: d.reason }),
      ]),
    )]),
  ]));

  wrap.append(el('div', { class: 'card' }, [
    el('h2', { text: 'Daily Log rows' }),
    el('p', { class: 'small muted', text: 'Paste these into the Project chat or your sheet.' }),
    el('pre', { text: res.dailyRows.map((r) =>
      `${r.date} | ${r.exercise} | ${fmtW(r.weight)} lb | ${r.setsXReps} | RPE ${r.rpe ?? '—'} | pain b${r.painBack}/h${r.painHip}/s${r.painShoulder}`
    ).join('\n') }),
    el('button', {
      class: 'btn sm', text: 'Copy',
      onclick: (ev) => {
        const text = res.dailyRows.map((r) =>
          `${r.date} | ${r.exercise} | ${fmtW(r.weight)} lb | ${r.setsXReps} | RPE ${r.rpe ?? '—'} | pain b${r.painBack}/h${r.painHip}/s${r.painShoulder}`).join('\n');
        navigator.clipboard?.writeText(text).then(() => toast('Copied.', 'ok'), () => toast('Copy blocked — select the text instead.', 'warn'));
      },
    }),
  ]));

  wrap.append(el('button', { class: 'btn wide', text: 'Back to today', onclick: () => render(true) }));
  $('#view').innerHTML = '';
  $('#view').append(wrap);
  window.scrollTo(0, 0);
}

function tableFrom(headers, rows) {
  const t = el('table');
  t.append(el('thead', {}, [el('tr', {}, headers.map((h) => el('th', { text: h })))]));
  t.append(el('tbody', {}, rows.map((r) => el('tr', {}, r.map((c) =>
    el('td', {}, [typeof c === 'string' || typeof c === 'number' ? String(c ?? '—') : (c ?? '—')]))))));
  return t;
}

// ------------------------------------------------------------ LOG

async function viewLog() {
  setTopbar('Log', 'Cardio, check-in, tests');
  const wrap = el('div');

  const tabs = el('div', { class: 'row', style: 'margin-bottom:12px' });
  for (const [k, label] of [['cardio', 'Cardio'], ['checkin', 'Check-in'], ['tests', 'Tests']]) {
    tabs.append(el('button', {
      class: 'btn sm' + (state.logTab === k ? ' primary' : ''), text: label,
      onclick: () => { state.logTab = k; render(); },
    }));
  }
  wrap.append(tabs);

  if (state.logTab === 'cardio') wrap.append(await logCardio());
  else if (state.logTab === 'checkin') wrap.append(await logCheckin());
  else wrap.append(await logTests());

  return wrap;
}

async function logCardio() {
  const data = await api('/api/cardio');
  const wrap = el('div');

  if (data.awaitingPain.length) {
    const card = el('div', { class: 'card' }, [
      el('h2', { text: 'Next-morning pain needed' }),
      el('p', { class: 'small muted', text: 'The run gate only advances when every run that week came back at 3/10 or below.' }),
    ]);
    for (const r of data.awaitingPain) {
      card.append(el('div', { style: 'margin-bottom:12px' }, [
        el('label', { text: `${r.date} — ${r.detail || r.type}` }),
        painScale(`np-${r.id}`, null, (v) => {
          api('/api/cardio/pain', { id: r.id, nextMorningPain: v })
            .then((res) => { toast(`Logged. Run week ${res.gate.runWeek}.`, 'ok'); render(); })
            .catch((e) => toast(e.message, 'stop'));
        }),
      ]));
    }
    wrap.append(card);
  }

  const d = (state.draft.cardio ||= {});
  d.type ||= state.draft.cardioType || 'run';

  const typeSel = el('select', { id: 'c-type' }, [
    ['run', 'Run'], ['row', 'Row / AFT intervals'], ['bike', 'Bike'],
    ['zone2', 'Zone 2'], ['walk', 'Walk'],
  ].map(([v, l]) => el('option', { value: v, selected: d.type === v }, [l])));
  typeSel.addEventListener('change', () => { d.type = typeSel.value; });

  wrap.append(el('div', { class: 'card' }, [
    el('h2', { text: 'Log cardio' }),
    field('Date', el('input', { type: 'date', id: 'c-date', value: todayISO() })),
    field('Type', typeSel),
    field('What you did', inputBound('text', d, 'detail', { placeholder: 'e.g. 8 x (2 min run / 2 min walk)' })),
    el('div', { class: 'grid3' }, [
      field('Minutes', inputBound('number', d, 'minutes', { inputmode: 'decimal', step: '0.5' })),
      field('Distance (m)', inputBound('number', d, 'distance', { inputmode: 'numeric' })),
      field('Avg HR', inputBound('number', d, 'hr', { inputmode: 'numeric' })),
    ]),
    el('p', { class: 'small muted', text: 'Next-morning pain goes in tomorrow — the app will ask.' }),
    el('button', {
      class: 'btn primary wide', text: 'Save cardio',
      onclick: async (ev) => {
        ev.target.disabled = true;
        try {
          const res = await api('/api/cardio', {
            date: $('#c-date').value, type: d.type, detail: d.detail,
            durationSec: d.minutes ? Math.round(Number(d.minutes) * 60) : null,
            distanceM: d.distance || null, avgHr: d.hr || null,
          });
          state.draft.cardio = { type: d.type };
          toast(`Saved. Run week ${res.gate.runWeek} of 8.`, 'ok');
          render();
        } catch (e) { toast(e.message, 'stop'); ev.target.disabled = false; }
      },
    }),
  ]));

  wrap.append(el('div', { class: 'card' }, [
    el('h2', { text: 'Run gate' }),
    el('div', { class: 'spread' }, [
      el('span', { class: 'small', text: 'Current run week' }),
      el('span', { class: 'pill accent', text: `${data.gate.runWeek} / 8` }),
    ]),
    el('p', { class: 'small muted', style: 'margin-top:8px', text: data.gate.rule }),
    data.gate.history.length ? el('div', { class: 'tablewrap' }, [tableFrom(
      ['Week', 'Advanced?', 'Why'],
      data.gate.history.map((h) => [
        String(h.calendarWeek),
        el('span', { class: 'pill ' + (h.advance ? 'ok' : 'warn'), text: h.advance ? 'yes' : 'no' }),
        el('span', { class: 'small muted', text: h.why }),
      ]),
    )]) : null,
  ]));

  if (data.rows.length) {
    wrap.append(el('div', { class: 'card' }, [
      el('h2', { text: 'History' }),
      el('div', { class: 'tablewrap' }, [tableFrom(
        ['Date', 'Wk', 'Type', 'What', 'Min', 'Next-day pain'],
        data.rows.slice().reverse().map((r) => [
          r.date, String(r.week), r.type, r.detail || '—',
          r.duration_sec ? String(Math.round(r.duration_sec / 60)) : '—',
          r.next_morning_pain == null ? el('span', { class: 'pill warn', text: 'missing' })
            : el('span', { class: 'pill ' + painClass(r.next_morning_pain), text: String(r.next_morning_pain) }),
        ]),
      )]),
    ]));
  }

  return wrap;
}

async function logCheckin() {
  const [data, day] = await Promise.all([api('/api/checkin'), api('/api/day')]);
  const today = day.checkin;
  const d = (state.draft.checkin ||= {
    bodyweight: today?.bodyweight ?? '', waist: today?.waist ?? '',
    sleepHours: today?.sleep_hours ?? '', energy: today?.energy ?? '',
    mobility: !!today?.mobility_done,
    back: today?.pain_back ?? 0, hip: today?.pain_hip ?? 0, shoulder: today?.pain_shoulder ?? 0,
  });

  const wrap = el('div');
  const mob = el('input', { type: 'checkbox', id: 'ck-mob' });
  mob.checked = d.mobility;
  mob.addEventListener('change', () => { d.mobility = mob.checked; });

  wrap.append(el('div', { class: 'card' }, [
    el('h2', { text: 'Daily check-in' }),
    today ? el('p', { class: 'small muted', text: 'Already logged today — saving again updates it.' }) : null,
    field('Date', el('input', { type: 'date', id: 'ck-date', value: todayISO() })),
    el('div', { class: 'grid2' }, [
      field('Bodyweight (lb)', inputBound('number', d, 'bodyweight', { inputmode: 'decimal', step: '0.1' })),
      field('Waist (in) — weekly', inputBound('number', d, 'waist', { inputmode: 'decimal', step: '0.1' })),
    ]),
    el('div', { class: 'grid2' }, [
      field('Sleep (hours)', inputBound('number', d, 'sleepHours', { inputmode: 'decimal', step: '0.25' })),
      field('Energy (1–5)', inputBound('number', d, 'energy', { inputmode: 'numeric', min: '1', max: '5' })),
    ]),
    el('div', { class: 'inline-check', style: 'margin:4px 0 12px' }, [
      mob, el('label', { for: 'ck-mob', text: 'Mobility done today' }),
    ]),
    ...[['back', 'Pain — lower back'], ['hip', 'Pain — hips'], ['shoulder', 'Pain — shoulder']].map(([k, label]) =>
      el('div', { class: 'painrow' }, [el('label', { text: label }), painScale(`ck-${k}`, d[k], (v) => { d[k] = v; })])),
    el('button', {
      class: 'btn primary wide', style: 'margin-top:6px', text: 'Save check-in',
      onclick: async (ev) => {
        ev.target.disabled = true;
        try {
          await api('/api/checkin', {
            date: $('#ck-date').value,
            bodyweight: d.bodyweight, waist: d.waist,
            sleepHours: d.sleepHours, energy: d.energy,
            mobilityDone: d.mobility,
            painBack: d.back, painHip: d.hip, painShoulder: d.shoulder,
          });
          toast('Check-in saved.', 'ok');
          state.draft.checkin = null;
          render();
        } catch (e) { toast(e.message, 'stop'); ev.target.disabled = false; }
      },
    }),
  ]));

  if (data.rows.length) {
    wrap.append(el('div', { class: 'card' }, [
      el('h2', { text: 'Recent' }),
      el('div', { class: 'tablewrap' }, [tableFrom(
        ['Date', 'Wt', 'Waist', 'Sleep', 'Energy', 'Mob', 'Pain b/h/s'],
        data.rows.slice(-14).reverse().map((r) => [
          r.date, fmtW(r.bodyweight), fmtW(r.waist), fmtW(r.sleep_hours),
          r.energy ?? '—', r.mobility_done ? '✓' : '—',
          `${r.pain_back ?? '—'}/${r.pain_hip ?? '—'}/${r.pain_shoulder ?? '—'}`,
        ]),
      )]),
    ]));
  }

  return wrap;
}

async function logTests() {
  const data = await api('/api/test');
  const wrap = el('div');
  const d = (state.draft.tests ||= { week: 1 });

  const weekSel = el('select', { id: 't-week' }, [1, 8].map((w) =>
    el('option', { value: String(w), selected: String(d.week) === String(w) }, [`Week ${w}`])));
  weekSel.addEventListener('change', () => { d.week = weekSel.value; render(); });

  const card = el('div', { class: 'card' }, [
    el('h2', { text: 'Tests' }),
    el('p', { class: 'small muted', text: data.note }),
    field('Which test week', weekSel),
  ]);

  for (const t of data.tests) {
    const existing = data.rows.find((r) => r.test_key === t.key && String(r.week) === String(d.week));
    const isTime = t.unit === 'mm:ss';
    const inp = el('input', {
      type: isTime ? 'text' : 'number',
      inputmode: isTime ? 'text' : 'decimal', step: '0.1',
      placeholder: isTime ? 'mm:ss' : t.unit,
      value: existing ? (existing.raw ?? existing.value ?? '') : '',
      id: `t-${t.key}`,
    });
    card.append(field(`${t.name} (${t.unit})`, inp));
  }

  card.append(el('button', {
    class: 'btn primary wide', text: `Save week ${d.week} tests`,
    onclick: async (ev) => {
      ev.target.disabled = true;
      try {
        for (const t of data.tests) {
          const raw = $(`#t-${t.key}`).value.trim();
          if (!raw) continue;
          let value;
          if (t.unit === 'mm:ss' && raw.includes(':')) {
            const [m, s] = raw.split(':');
            value = Number(m) * 60 + Number(s);
          } else value = Number(raw);
          if (Number.isNaN(value)) continue;
          await api('/api/test', { week: d.week, testKey: t.key, value, raw });
        }
        toast('Tests saved.', 'ok');
        render();
      } catch (e) { toast(e.message, 'stop'); ev.target.disabled = false; }
    },
  }));
  wrap.append(card);

  if (data.rows.length) {
    const keys = [...new Set(data.rows.map((r) => r.test_key))];
    wrap.append(el('div', { class: 'card' }, [
      el('h2', { text: 'Week 1 vs week 8' }),
      el('div', { class: 'tablewrap' }, [tableFrom(
        ['Test', 'Week 1', 'Week 8'],
        keys.map((k) => {
          const name = data.tests.find((t) => t.key === k)?.name ?? k;
          const a = data.rows.find((r) => r.test_key === k && r.week === 1);
          const b = data.rows.find((r) => r.test_key === k && r.week === 8);
          return [name, a?.raw ?? (a?.value ?? '—'), b?.raw ?? (b?.value ?? '—')];
        }),
      )]),
    ]));
  }

  return wrap;
}

// ------------------------------------------------------------ REVIEW

/**
 * Each main lift as a line, with its records.
 *
 * The thing a general tracker cannot draw: a session done on a stand-in is
 * converted in, so swapping to dumbbells for a month shows as the line
 * continuing rather than a gap and a jump. Those points are drawn hollow,
 * because they were converted rather than measured.
 */
async function progressCard() {
  let data;
  try {
    data = await api('/api/progress');
  } catch {
    return null;                       // a missing chart must not break the review
  }
  const lifts = (data.lifts ?? []).filter((l) => l.points.length);
  if (!lifts.length) {
    return el('div', { class: 'card' }, [
      el('h2', { text: 'Lift progress' }),
      el('p', { class: 'small muted', text: 'Nothing plotted yet — log a main lift and the line starts here.' }),
    ]);
  }

  const card = el('div', { class: 'card' }, [
    el('div', { class: 'spread' }, [
      el('h2', { text: 'Lift progress' }),
      el('div', { class: 'chips sm-chips' }, [
        el('button', {
          class: 'chip sm' + (state.progressField === 'weight' ? ' sel' : ''), text: 'Top set',
          onclick: () => { state.progressField = 'weight'; render(); },
        }),
        el('button', {
          class: 'chip sm' + (state.progressField === 'e1rm' ? ' sel' : ''), text: 'Est. 1RM',
          onclick: () => { state.progressField = 'e1rm'; render(); },
        }),
      ]),
    ]),
  ]);

  for (const lift of lifts) {
    const rec = lift.records;
    const up = rec.change != null && rec.change > 0;
    card.append(el('div', { class: 'lift-chart' }, [
      el('div', { class: 'spread' }, [
        el('strong', { text: lift.name }),
        el('span', {
          class: 'pill ' + (up ? 'ok' : ''),
          text: rec.change == null ? `${rec.sessions} sessions` : `${up ? '+' : ''}${rec.change}%`,
        }),
      ]),
      el('div', { class: 'chart-wrap', html: lineChart(lift.points, { field: state.progressField }) }),
      el('div', { class: 'recs small' }, [
        stat('Heaviest', `${fmtW(rec.heaviest.weight)} × ${rec.heaviest.reps}`),
        stat('Est. 1RM', `${fmtW(rec.bestE1rm.e1rm)} lb`),
        stat('Now', `${fmtW(rec.latest.weight)} lb`),
      ]),
      rec.viaStandIn
        ? el('p', { class: 'small muted', text: `${rec.viaStandIn} of ${rec.sessions} sessions were a stand-in, converted back onto this lift (hollow points).` })
        : null,
    ]));
  }
  return card;
}

async function viewReview() {
  const w = state.reviewWeek;
  const r = await api('/api/review' + (w ? `?week=${w}` : ''));
  state.reviewWeek = r.week;
  setTopbar('Weekly review', `Week ${r.week} · ${r.block.label}`);
  const wrap = el('div');

  const charts = await progressCard();
  if (charts) wrap.append(charts);

  const vClass = r.bottomLine.verdict === 'on track' ? 'ok' : r.bottomLine.verdict === 'adjust' ? 'warn' : 'stop';
  wrap.append(el('div', { class: 'card' }, [
    el('div', { class: 'callout ' + vClass }, [
      el('div', { class: 'big', text: '1. ' + r.bottomLine.verdict.replace(/^./, (c) => c.toUpperCase()) }),
      el('div', { class: 'small', text: r.bottomLine.why }),
    ]),
    el('div', { class: 'row' }, [
      el('button', {
        class: 'btn sm', text: '← Prev week', disabled: r.week <= 1,
        onclick: () => { state.reviewWeek = r.week - 1; render(); },
      }),
      el('button', {
        class: 'btn sm', text: 'Next week →', disabled: r.week >= 8,
        onclick: () => { state.reviewWeek = r.week + 1; render(); },
      }),
    ]),
  ]));

  if (r.earlyDeload.trigger) {
    wrap.append(el('div', { class: 'card tight' }, [
      el('div', { class: 'callout warn' }, [
        el('div', { class: 'big', text: 'EARLY DELOAD' }),
        el('div', { class: 'small', text: r.earlyDeload.reason }),
      ]),
    ]));
  }

  // 2. Lifts
  const liftCard = el('div', { class: 'card' }, [el('h2', { text: '2. Lifts' })]);
  if (!r.lifts.all.length) liftCard.append(el('p', { class: 'small muted', text: 'Nothing logged this week.' }));
  else {
    liftCard.append(el('div', { class: 'row', style: 'margin-bottom:10px' }, [
      el('span', { class: 'pill ok', text: `${r.lifts.up.length} up` }),
      el('span', { class: 'pill', text: `${r.lifts.held.length} held` }),
      el('span', { class: 'pill warn', text: `${r.lifts.down.length} down` }),
      r.lifts.swap.length ? el('span', { class: 'pill stop', text: `${r.lifts.swap.length} swap/stop` }) : null,
    ]));
    liftCard.append(el('div', { class: 'tablewrap' }, [tableFrom(
      ['Exercise', 'Done', 'RPE', 'Pain', 'Rule', 'Why'],
      r.lifts.all.map((l) => [
        l.name, `${fmtW(l.weight)} x ${l.reps.join('/')}`,
        l.maxRpe ?? '—',
        el('span', { class: 'pill ' + painClass(l.maxPain), text: String(l.maxPain) }),
        el('span', { class: 'pill ' + ruleClass(l.rule), text: l.rule ?? '—' }),
        el('span', { class: 'small muted', text: l.reason ?? '' }),
      ]),
    )]));
  }
  wrap.append(liftCard);

  // 3. Running
  wrap.append(el('div', { class: 'card' }, [
    el('h2', { text: '3. Running and cardio' }),
    el('p', { class: 'small' }, [
      `${r.cardio.runMinutes} run minutes across ${r.cardio.sessions} cardio sessions`,
      r.cardio.change != null
        ? el('span', { class: 'muted', text: ` (${r.cardio.change >= 0 ? '+' : ''}${r.cardio.change} vs. last week)` })
        : null,
    ]),
    el('div', { class: 'spread small' }, [
      el('span', { class: 'muted', text: 'Run week' }),
      el('span', { class: 'pill ' + (r.cardio.behindBy >= 2 ? 'warn' : 'accent'), text: `${r.cardio.runWeek} / 8` }),
    ]),
    el('h3', { text: "Next week's target" }),
    el('div', { class: 'tablewrap' }, [tableFrom(
      ['Tue', 'Thu', 'Sat (long)'],
      [[r.cardio.nextWeek.run1, r.cardio.nextWeek.run2, r.cardio.nextWeek.run3]],
    )]),
    el('p', { class: 'small muted', text: r.cardio.gateRule }),
  ]));

  // 4. Pain
  wrap.append(el('div', { class: 'card' }, [
    el('h2', { text: '4. Pain trend' }),
    el('div', { class: 'grid3' }, [
      painStat('Lower back', r.pain.byArea.back),
      painStat('Hips', r.pain.byArea.hip),
      painStat('Shoulder', r.pain.byArea.shoulder),
    ]),
    el('hr'),
    el('div', { class: 'spread small' }, [
      el('span', { class: 'muted', text: 'Week average' }),
      el('span', {}, [
        el('span', { class: 'pill ' + painClass(r.pain.average), text: String(r.pain.average ?? '—') }),
        r.pain.trend != null
          ? el('span', { class: 'small muted', style: 'margin-left:8px', text: `${r.pain.trend > 0 ? '+' : ''}${r.pain.trend} vs. last week` })
          : null,
      ]),
    ]),
    el('div', { class: 'spread small', style: 'margin-top:6px' }, [
      el('span', { class: 'muted', text: 'Worst flare' }),
      el('span', { class: 'pill ' + painClass(r.pain.worstFlare), text: String(r.pain.worstFlare) }),
    ]),
  ]));

  // 5. Body
  wrap.append(el('div', { class: 'card' }, [
    el('h2', { text: '5. Bodyweight and waist' }),
    el('div', { class: 'grid2' }, [
      el('div', {}, [
        el('label', { text: 'Bodyweight' }),
        el('div', { class: 'mono', style: 'font-size:19px;font-weight:700', text: fmtW(r.body.bodyweight) + ' lb' }),
        el('div', { class: 'small muted', text: r.body.bodyweightChange != null ? `${r.body.bodyweightChange > 0 ? '+' : ''}${r.body.bodyweightChange} lb from start` : 'no start weight on file' }),
      ]),
      el('div', {}, [
        el('label', { text: 'Waist' }),
        el('div', { class: 'mono', style: 'font-size:19px;font-weight:700', text: fmtW(r.body.waist) + '"' }),
        el('div', { class: 'small muted', text: r.body.waistChange != null ? `${r.body.waistChange > 0 ? '+' : ''}${r.body.waistChange}" from start` : 'no start waist on file' }),
      ]),
    ]),
    el('p', { class: 'small muted', style: 'margin-top:10px', text: `${r.body.daysLogged}/7 days checked in · mobility ${r.mobility.days}/7 (goal 5+)` }),
  ]));

  // 6. Goals
  wrap.append(el('div', { class: 'card' }, [
    el('h2', { text: '6. Progress to week 8' }),
    ...r.goalProgress.map((g) => el('div', { class: 'goal' }, [
      el('div', { class: 'mark', text: g.hit ? '✓' : '○' }),
      el('div', {}, [
        el('div', { class: 'gname', text: g.name }),
        el('div', { class: 'gactual', text: g.actual }),
      ]),
    ])),
  ]));

  // 7. Next week
  const nw = el('div', { class: 'card' }, [
    el('h2', { text: `7. Week ${r.nextWeek.week} plan` }),
    r.nextWeek.deload ? el('p', { class: 'small' }, [el('span', { class: 'pill warn', text: 'Deload' }), ' Same weights, ~40% fewer sets, then retest.']) : null,
  ]);
  for (const day of r.nextWeek.days) {
    nw.append(el('div', { style: 'padding:9px 0;border-bottom:1px solid var(--line)' }, [
      el('div', { class: 'spread' }, [
        el('strong', { style: 'font-size:14.5px', text: `${day.day} — ${day.session}` }),
      ]),
      day.changes.length
        ? el('div', { class: 'small', style: 'margin-top:4px' }, day.changes.map((c) =>
            el('div', {}, [
              el('span', { class: 'pill ' + ruleClass(c.rule), text: c.rule }),
              el('span', { style: 'margin-left:7px', text: `${c.name}${c.nextWeight != null ? ` → ${fmtW(c.nextWeight)} lb` : ''}` }),
            ])))
        : el('div', { class: 'small muted', style: 'margin-top:4px', text: 'No changes — same weights, add reps.' }),
    ]));
  }
  nw.append(el('div', { class: 'callout', style: 'margin-top:12px' }, [
    el('div', { class: 'small muted', text: 'One thing to fix' }),
    el('div', { text: r.fixOneThing }),
  ]));
  wrap.append(nw);

  return wrap;
}

// ------------------------------------------------------------ GOALS

async function viewGoals() {
  const [g, dash] = await Promise.all([api('/api/goals'), api('/api/dashboard')]);
  setTopbar('Week 8 goals', `${g.hits} of ${g.of} on pace · week ${dash.week}/8`);
  const wrap = el('div');

  wrap.append(el('div', { class: 'card' }, [
    el('div', { class: 'spread' }, [
      el('h1', { text: `${g.hits} / ${g.of}` }),
      el('span', { class: 'pill ' + (g.hits >= 5 ? 'ok' : 'warn'), text: g.hits >= 5 ? 'above the line' : 'below 5 of 7' }),
    ]),
    el('p', { class: 'small muted', text: g.verdict }),
    el('div', { class: 'callout ' + (g.hits >= 5 ? 'ok' : 'warn') }, [el('div', { text: g.nextBlock })]),
  ]));

  const card = el('div', { class: 'card' });
  for (const goal of g.goals) {
    card.append(el('div', { class: 'goal' }, [
      el('div', { class: 'mark', style: `color:var(--${goal.hit ? 'ok' : 'muted'})`, text: goal.hit ? '✓' : '○' }),
      el('div', { style: 'min-width:0' }, [
        el('div', { class: 'gname' }, [
          goal.name,
          goal.blocking ? el('span', { class: 'pill stop', style: 'margin-left:7px', text: 'blocking' }) : null,
        ]),
        el('div', { class: 'gtarget', text: goal.target }),
        el('div', { class: 'gactual', text: goal.actual }),
      ]),
    ]));
  }
  wrap.append(card);

  const strength = g.goals.find((x) => x.key === 'strength');
  if (strength?.detail?.length) {
    wrap.append(el('div', { class: 'card' }, [
      el('h2', { text: 'Main lifts vs. week 1' }),
      el('div', { class: 'tablewrap' }, [tableFrom(
        ['Lift', 'Week 1', 'Now', 'Change'],
        strength.detail.map((m) => [
          m.name, fmtW(m.start), fmtW(m.now),
          m.pct == null ? '—' : el('span', { class: 'pill ' + (m.hit ? 'ok' : ''), text: `${m.pct > 0 ? '+' : ''}${m.pct}%` }),
        ]),
      )]),
    ]));
  }

  wrap.append(el('div', { class: 'card' }, [
    el('h2', { text: 'Attendance' }),
    el('div', { class: 'spread' }, [
      el('span', { class: 'mono', style: 'font-size:22px;font-weight:700', text: `${dash.attendance.counted} / ${dash.attendance.planned}` }),
      el('span', { class: 'pill ' + (dash.attendance.onPace ? 'ok' : 'warn'), text: `target ${dash.attendance.target}` }),
    ]),
    el('p', { class: 'small muted', text: `${dash.attendance.done} full, ${dash.attendance.partial} partial, ${dash.attendance.skipped} skipped. ${dash.attendance.remaining} more needed to clear 40.` }),
  ]));

  if (dash.week >= 8) {
    wrap.append(el('button', {
      class: 'btn wide', text: 'Block review — week 1 vs week 8',
      onclick: async () => {
        const br = await api('/api/block-review');
        const w = el('div');
        w.append(el('div', { class: 'card' }, [
          el('h2', { text: 'Tests: week 1 vs week 8' }),
          el('div', { class: 'tablewrap' }, [tableFrom(['Test', 'Week 1', 'Week 8', 'Δ'],
            br.tests.map((t) => [t.key, t.week1 ?? '—', t.week8 ?? '—', t.delta ?? '—']))]),
        ]));
        w.append(el('div', { class: 'card' }, [
          el('h2', { text: 'Next block' }),
          el('p', { text: br.goals.nextBlock }),
        ]));
        w.append(el('button', { class: 'btn wide', text: 'Back', onclick: () => render(true) }));
        $('#view').innerHTML = ''; $('#view').append(w);
      },
    }));
  }

  wrap.append(el('button', {
    class: 'btn wide', style: 'margin-top:4px', text: 'Export all data (JSON)',
    onclick: () => window.open('/api/export', '_blank'),
  }));

  return wrap;
}

function painStat(label, v) {
  return el('div', {}, [
    el('label', { text: label }),
    el('div', {}, [el('span', { class: 'pill ' + painClass(v), style: 'font-size:14px', text: String(v ?? '—') })]),
  ]);
}

// ------------------------------------------------------------ PLAN

// ------------------------------------------------------------------ equipment
// What your gym actually has. Every loading call reads this, so a wrong entry is
// not cosmetic: an unweighed trap bar makes every pull lighter than the number
// says, and the strength scores at the end of the block inherit the error
// silently.
//
// Built for standing at the rack with one hand free: steppers and chips, no
// typing, and every number spelled out as the thing you physically do.

const PLATE_SIZES = [45, 35, 25, 10, 5, 2.5];
const fmtLb = (n) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10));

/** A labelled +/- stepper. Returns the row; `onChange` gets the new value. */
function stepRow(label, value, { min, max, step, unit = 'lb', hint, onChange }) {
  const clamp = (v) => Math.min(max, Math.max(min, v));
  return el('div', { class: 'field' }, [
    el('div', { class: 'spread', style: 'gap:10px' }, [
      // The label shrinks; the controls never do. A wrapped stepper puts the
      // "+" on its own line, which is the one thing this screen cannot afford.
      el('span', { style: 'font-size:14.5px;font-weight:600;flex:1;min-width:0', text: label }),
      el('div', { class: 'row', style: 'gap:10px;flex:0 0 auto;flex-wrap:nowrap' }, [
        el('button', {
          class: 'step-btn', text: '−', 'aria-label': `Less ${label}`,
          onclick: () => onChange(clamp(value - step)),
        }),
        el('strong', { style: 'min-width:66px;text-align:center;font-size:17px', text: `${fmtLb(value)} ${unit}` }),
        el('button', {
          class: 'step-btn', text: '+', 'aria-label': `More ${label}`,
          onclick: () => onChange(clamp(value + step)),
        }),
      ]),
    ]),
    hint ? el('p', { class: 'small muted', style: 'margin:4px 0 0', text: hint }) : null,
  ]);
}

/** A row of mutually exclusive chips. */
function chipRow(label, options, selected, onPick, hint) {
  return el('div', { class: 'field' }, [
    el('div', { style: 'font-size:14.5px;font-weight:600;margin-bottom:6px', text: label }),
    el('div', { class: 'chips' }, options.map((o) => el('button', {
      class: 'chip sm' + (o.value === selected ? ' sel' : ''),
      text: o.label,
      onclick: () => onPick(o.value),
    }))),
    hint ? el('p', { class: 'small muted', style: 'margin:5px 0 0', text: hint }) : null,
  ]);
}

function equipmentCard(machines = []) {
  const e = state.equip;
  const redraw = () => { state.equipDirty = true; render(); };

  const body = el('div');

  body.append(el('p', { class: 'small muted', style: 'margin-top:0' , text:
    'Everything below changes what the app tells you to load. Defaults are a '
    + 'generic gym — correct anything that is wrong and the calls follow.' }));

  // --- bars
  body.append(stepRow('Straight bar', e.bars.straight, {
    min: 15, max: 75, step: 5, onChange: (v) => { e.bars.straight = v; redraw(); },
  }));
  body.append(stepRow('Trap bar', e.bars.trap, {
    min: 35, max: 75, step: 5,
    hint: 'Hex bars run 45 to 60 lb and are almost never stamped. Weigh it once, '
      + 'or stand on a scale holding it — until then every trap bar pull is off by the difference.',
    onChange: (v) => { e.bars.trap = v; redraw(); },
  }));

  // --- plates. Which pairs exist decides the smallest change you can make.
  const smallest = e.plates.length ? Math.min(...e.plates) : 2.5;
  body.append(el('div', { class: 'field' }, [
    el('div', { style: 'font-size:14.5px;font-weight:600;margin-bottom:6px', text: 'Plates on the tree' }),
    el('div', { class: 'chips', style: 'flex-wrap:wrap' }, PLATE_SIZES.map((w) => el('button', {
      class: 'chip sm' + (e.plates.includes(w) ? ' sel' : ''),
      text: fmtLb(w),
      onclick: () => {
        e.plates = e.plates.includes(w) ? e.plates.filter((x) => x !== w) : [...e.plates, w].sort((a, b) => b - a);
        if (!e.plates.length) e.plates = [45];
        redraw();
      },
    }))),
    el('p', { class: 'small muted', style: 'margin:5px 0 0', text:
      `Smallest pair is ${fmtLb(smallest)} lb, so the smallest change you can make on a bar `
      + `is ${fmtLb(smallest * 2)} lb — one on each side.` }),
  ]));

  // --- dumbbells
  body.append(stepRow('Heaviest dumbbells', e.dumbbells.max, {
    min: 20, max: 200, step: 5,
    hint: 'Above this the app stops prescribing a dumbbell that is not on the rack, '
      + 'and tells you to add reps or swap instead.',
    onChange: (v) => { e.dumbbells.max = v; redraw(); },
  }));
  body.append(chipRow('Dumbbells go up in', [
    { label: '5 lb', value: 5 }, { label: '10 lb', value: 10 }, { label: '2.5 lb', value: 2.5 },
  ], e.dumbbells.step, (v) => { e.dumbbells.step = v; redraw(); }));

  // --- stacks
  body.append(chipRow('Pin stacks move in', [
    { label: '5 lb', value: 5 }, { label: '10 lb', value: 10 }, { label: '15 lb', value: 15 },
  ], e.machineStep, (v) => { e.machineStep = v; redraw(); },
  'If the stack jumps 10, "add 5" is not a smaller step — it is no step at all, '
    + 'so the app will add a whole plate instead.'));

  // --- per-machine: pin or plate-loaded. The caller says which machines the
  // current program actually uses; an empty list hides the section.
  if (machines.length) {
    const rows = el('div');
    for (const m of machines) {
      const kind = e.perExercise[m.key]?.load === 'plate_machine' ? 'plate_machine' : 'machine';
      rows.append(el('div', { class: 'spread', style: 'padding:8px 0;border-bottom:1px solid var(--line)' }, [
        el('span', { style: 'font-size:14px;flex:1;padding-right:8px', text: m.name }),
        el('div', { class: 'chips' }, [
          { label: 'Pin', value: 'machine' }, { label: 'Plates', value: 'plate_machine' },
        ].map((o) => el('button', {
          class: 'chip sm' + (o.value === kind ? ' sel' : ''),
          text: o.label,
          onclick: () => {
            if (o.value === 'machine') delete e.perExercise[m.key];
            else e.perExercise[m.key] = { ...(e.perExercise[m.key] || {}), load: 'plate_machine' };
            redraw();
          },
        }))),
      ]));
    }
    body.append(el('div', { class: 'field' }, [
      el('div', { style: 'font-size:14.5px;font-weight:600;margin-bottom:2px', text: 'Machines at your gym' }),
      el('p', { class: 'small muted', style: 'margin:0 0 4px', text:
        'A pin machine gets "set the pin to 70". A plate-loaded one gets the plates named, '
        + 'because hanging 70 lb on a sled is not the same as 70 on a stack.' }),
      rows,
    ]));
  }

  // --- what it means right now, in the words the session screen will use
  const preview = el('div', { class: 'field', style: 'border-top:1px solid var(--line);padding-top:10px' }, [
    el('div', { style: 'font-size:14.5px;font-weight:600;margin-bottom:6px', text: 'So, in practice' }),
    ...equipmentPreview(e).map((line) => el('p', { class: 'small', style: 'margin:3px 0', text: '· ' + line })),
  ]);
  body.append(preview);

  body.append(el('div', { class: 'row', style: 'margin-top:10px' }, [
    el('button', {
      class: 'btn', text: state.equipDirty ? 'Save equipment' : 'Saved',
      onclick: async () => {
        try {
          const r = await api('/api/settings', { equipment: e }, 'POST');
          state.equip = r.equipment ?? e;
          state.equipDirty = false;
          // The day view is built from these numbers, so drop it and let it rebuild.
          state.day = null;
          toast('Equipment saved — loading calls updated.', 'ok');
          render();
        } catch (err) {
          toast(err.message || 'Could not save equipment.', 'stop');
        }
      },
    }),
    state.equipDirty ? el('span', { class: 'small warn-text', text: 'Unsaved changes' }) : null,
  ]));

  return collapsible('Your gym — equipment', body, state.equipDirty === true);
}

/** Concrete sentences for the current profile, using the real breakdown code. */
function equipmentPreview(e) {
  const lines = [];
  const trap = { key: 'trap_bar_dl', load: 'bar', barWeight: e.bars.trap };
  const bd = loadBreakdown(trap, 225, { equipment: e });
  lines.push(`Trap bar deadlift at 225 lb: ${bd.plain}.`);
  const sq = loadBreakdown({ key: 'box_squat', load: 'bar' }, 145, { equipment: e });
  lines.push(`Box squat at 145 lb: ${sq.plain}.`);
  lines.push(`Dumbbells: nothing heavier than ${fmtLb(e.dumbbells.max)} lb a hand will be prescribed.`);
  lines.push(`Machines: pins called to the nearest ${fmtLb(e.machineStep)} lb.`);
  return lines;
}

// The tab bar follows the program. Full, Fast, Extended needs exactly three
// ideas: do today's workout, read the program, see where the weights stand.
function applyProgramTabs() {
  const tabs = $('#tabs');
  // Both programs use the same three tabs.
  const defs = [['today', 'Today'], ['plan', 'Plan'], ['progress', 'Progress']];
  if (!defs.some((d) => d[0] === state.tab)) state.tab = 'today';
  tabs.innerHTML = '';
  for (const [k, label] of defs) {
    tabs.append(el('button', { 'data-tab': k, class: k === state.tab ? 'active' : '' }, [el('span', { text: label })]));
  }
}

// Switch between the two programs the app knows. Logs are keyed differently
// per program, so flipping back and forth loses nothing.
function programCard() {
  const pick = (value, label) => el('button', {
    class: 'chip sm' + (state.program === value ? ' sel' : ''), text: label,
    onclick: async () => {
      if (state.program === value) return;
      try {
        await api('/api/settings', { program: value }, 'POST');
        state.program = value; state.tab = 'today'; state._ffeTab = null; state.day = null;
        applyProgramTabs();
        toast(label + ' is now the program.', 'ok');
        render(true);
      } catch (e) { toast(e.message, 'stop'); }
    },
  });
  return el('div', { class: 'card' }, [
    el('h2', { text: 'Program' }),
    el('p', { class: 'small muted', text: 'Each program keeps its own logs — switching loses nothing.' }),
    el('div', { class: 'chips' }, [pick('ffe', 'Full, Fast, Extended'), pick('block', '8-week block')]),
  ]);
}

async function viewFfePlanTab() {
  if (!state.equip) {
    try { state.equip = (await api('/api/settings')).equipment; } catch { /* card not offered */ }
  }
  const wrap = await viewFfePlan(state.equip ? equipmentCard([]) : null);
  // Same place on both programs: the switch is the first thing on Plan.
  wrap.prepend(programCard());
  wrap.append(await dataCard());
  wrap.append(versionCard());
  return wrap;
}

// The block's Plan tab: the existing program reference, with the program
// switch at the TOP — it was missing entirely, which is how choosing the
// block became a one-way door.
async function viewBlockPlanTab() {
  if (!state.plan) state.plan = await api('/api/plan');
  const wrap = await viewPlan();
  const dates = await blockDatesCard();
  if (dates) wrap.prepend(dates);
  wrap.prepend(programCard());
  wrap.append(versionCard());
  return wrap;
}

// When this block runs. It starts itself the day the program is first opened
// (there is no start form any more), so this is where a different start date
// goes: "Start over", which takes two taps because it clears the block's log.
async function blockDatesCard() {
  let b = null;
  try { b = (await api('/api/block')).block; } catch { return null; }
  if (!b) return null;
  const long = (iso) => new Date(iso + 'T12:00:00')
    .toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const plus = (iso, n) => { const t = new Date(iso + 'T12:00:00'); t.setDate(t.getDate() + n); return t.toLocaleDateString('en-CA'); };
  const end = plus(b.start_date, b.weeks * 7 - 1);
  const today = todayISO();
  const days = Math.round((new Date(today + 'T12:00:00') - new Date(b.start_date + 'T12:00:00')) / 86400000);
  const where = days < 0 ? `It starts ${long(b.start_date)} and ends ${long(end)}.`
    : today > end ? `It started ${long(b.start_date)} and ended ${long(end)}. Start over to run it again.`
    : `It started ${long(b.start_date)} — this is week ${Math.floor(days / 7) + 1} of ${b.weeks}. It ends ${long(end)}.`;

  const input = el('input', { type: 'date', value: today });
  let armed = false;
  const btn = el('button', {
    class: 'btn wide', text: 'Start over from this date',
    onclick: async () => {
      if (!input.value) { toast('Pick a start date first.', 'warn'); return; }
      if (!armed) {
        armed = true;
        btn.textContent = 'Tap again to start over';
        btn.style.cssText = 'border-color:var(--stop);color:var(--stop)';
        return;
      }
      btn.disabled = true;
      try {
        await api('/api/block', { startDate: input.value });
        resetBlockView();
        toast(`8-week block restarted from ${long(input.value)}.`, 'ok');
        state.tab = 'today';
        for (const x of $('#tabs').children) x.classList.toggle('active', x.dataset.tab === 'today');
        render(true);
      } catch (e) { toast(e.message, 'stop'); btn.disabled = false; }
    },
  });
  return el('div', {}, [
    el('div', { class: 'card' }, [
      el('h2', { text: 'Your 8-week block' }),
      el('p', { class: 'small', style: 'margin:4px 0 0', text: where }),
    ]),
    collapsible('Start over from a different date', el('div', {}, [
      el('p', { class: 'small muted', style: 'margin:6px 0', text:
        'Runs the 8 weeks again from the date you pick — a Monday works best. Workouts logged in the 8-week block '
        + 'are cleared. Full, Fast, Extended and your weigh-ins stay.' }),
      field('Start date', input),
      btn,
    ])),
  ]);
}

async function viewPlan() {
  const p = state.plan;
  setTopbar('The plan', '8-week block');
  const wrap = el('div');

  // Loaded here rather than at boot: it is only needed on this tab, and a failure
  // to read it must not stop the rest of the plan rendering.
  if (!state.equip) {
    try {
      state.equip = (await api('/api/settings')).equipment;
    } catch { /* fall through — the card is simply not offered */ }
  }

  // First thing on the page, because a wrong bar weight makes every number
  // below it wrong too.
  if (state.equip) {
    wrap.append(equipmentCard([...new Map(
      p.sessions.flatMap((s) => s.exercises).filter((x) => x.load === 'machine').map((x) => [x.key, x]),
    ).values()]));
  }

  // Same shape as the Full, Fast, Extended Plan page: one "How it runs" card in
  // plain lines, then one closed card per workout. The old page was five tables
  // stacked twice as long as the other program's, which read as "nothing changed".
  const DAY = { Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' };
  const short = (s) => BLOCK_SHORT[s.key] ?? s.name;
  const train = p.sessions.filter((s) => !s.rest);
  const off = p.sessions.find((s) => s.rest);
  const line = (text, style = 'margin:4px 0') => el('p', { class: 'small', style, text: '· ' + text });

  wrap.append(el('div', { class: 'card' }, [
    el('h2', { text: 'How it runs' }),
    line(`${train.length} workouts a week, each with a home day: `
      + train.map((s) => `${short(s)} ${DAY[s.day] ?? s.day}`).join(', ') + '.'
      + (off ? ` ${DAY[off.day] ?? off.day} is ${off.name.toLowerCase()}${off.cardio ? ' — ' + off.cardio.label.toLowerCase() : ''}.` : '')),
    ...p.phases.map((ph) => line(`Week${/\D/.test(ph.weeks) ? 's' : ''} ${ph.weeks} — ${ph.focus}. Effort: ${ph.effort}.`)),
    ...p.sessionRules.map((r) => line(r)),
    el('p', { class: 'small', style: 'margin:10px 0 2px;font-weight:600', text: 'If something hurts (pain out of 10)' }),
    ...p.painScale.map((s) => el('div', { class: 'spread', style: 'padding:6px 0;border-bottom:1px solid var(--line);gap:10px' }, [
      el('span', { class: 'pill ' + (s.level === 'stop' ? 'stop' : s.level === 'warn' ? 'warn' : 'ok'), text: s.range }),
      el('span', { class: 'small', style: 'text-align:right;flex:1', text: s.action }),
    ])),
    el('p', { class: 'small muted', style: 'margin-top:8px', text:
      'Today opens on the home-day workout, and you can pick any of the others on any day and log it the same way — just like Full, Fast, Extended.' }),
  ]));

  for (const s of train) {
    const body = el('div');
    const intro = [s.focus ? s.focus[0].toUpperCase() + s.focus.slice(1) : null,
      s.minutes ? `about ${s.minutes} min in all` : null].filter(Boolean).join(' · ');
    if (intro) body.append(el('p', { class: 'small muted', style: 'margin:6px 0 2px', text: intro }));
    for (const e of s.exercises) {
      const amount = `${e.sets} sets × ${e.reps}${e.unit === 's' ? ' s' : e.unit === 'm' ? ' m' : ''}${e.perSide ? ' a side' : ''}`;
      body.append(el('div', { style: 'padding:7px 0;border-bottom:1px solid var(--line)' }, [
        el('div', { class: 'spread', style: 'align-items:flex-start;gap:10px' }, [
          el('strong', { style: 'font-size:13.5px', text: e.name }),
          el('span', { class: 'small muted', style: 'white-space:nowrap', text: amount }),
        ]),
        el('div', { class: 'small muted', text: (e.main ? 'Main lift · ' : '') + 'rest ' + e.rest }),
        e.notes ? el('div', { class: 'small', style: 'margin-top:3px', text: e.notes }) : null,
      ]));
    }
    for (const c of s.checklist ?? []) {
      body.append(el('div', { class: 'small', style: 'padding:7px 0;border-bottom:1px solid var(--line)', text: c }));
    }
    // The recovery circuit's note already says what the cardio is.
    if (s.circuitNote) body.append(el('p', { class: 'small muted', style: 'margin:6px 0 0', text: s.circuitNote }));
    else if (s.cardio) {
      body.append(el('p', { class: 'small muted', style: 'margin:6px 0 0', text: `Cardio: ${s.cardio.label}`
        + (s.cardio.type === 'run' ? ' — the week-by-week intervals are under Return-to-run, below.' : '.') }));
    }
    wrap.append(collapsible(`${short(s)} — ${DAY[s.day] ?? s.day}`, body));
  }

  wrap.append(collapsible(p.warmup.title,
    el('div', {}, p.warmup.steps.map((x, i) => el('p', { class: 'small', text: `${i + 1}. ${x}` })))));
  wrap.append(collapsible(p.cooldown.title, el('p', { class: 'small', text: p.cooldown.text })));

  // Week by week, as lines a phone can show — the old four-column table ran off
  // the right edge.
  const runDay = Object.fromEntries(p.sessions.filter((s) => s.cardio?.runSlot).map((s) => [s.cardio.runSlot, s.day]));
  const runBody = el('div', {}, [
    el('p', { class: 'small', style: 'margin:6px 0', text:
      'Move up a week only if the back and hips are at 3/10 or below the morning after every run. Otherwise repeat the week.' }),
  ]);
  for (const r of p.runProgression) {
    runBody.append(el('div', { style: 'padding:7px 0;border-bottom:1px solid var(--line)' }, [
      el('strong', { style: 'font-size:13.5px', text: 'Week ' + r.label }),
      ...[r.run1, r.run2, r.run3].map((x, i) => el('div', { class: 'small', text: `Run ${i + 1} (${runDay[i + 1] ?? '—'}): ${x}` })),
    ]));
  }
  runBody.append(...p.runRules.map((r) => el('p', { class: 'small muted', style: 'margin:6px 0 0', text: '· ' + r })));
  wrap.append(collapsible('Return-to-run progression', runBody));

  wrap.append(collapsible('Tests (week 1 and week 8)', el('div', {}, [
    ...p.tests.map((t) => el('p', { class: 'small', style: 'margin:4px 0', text: `· ${t.name} (${t.unit})` })),
    el('p', { class: 'small muted', text: p.testsNote }),
  ])));

  wrap.append(collapsible('Coach prompt', el('div', {}, [
    el('p', { class: 'small muted', text: "Paste into a Claude Project's instructions. Fill the [brackets] first." }),
    el('button', {
      class: 'btn sm', text: 'Copy prompt',
      onclick: async () => {
        try {
          const { text } = await api('/api/prompt');
          navigator.clipboard?.writeText(text).then(() => toast('Prompt copied.', 'ok'),
            () => { const w = window.open('', '_blank'); w.document.write('<pre>' + esc(text) + '</pre>'); });
        } catch (e) { toast(e.message, 'warn'); }
      },
    }),
  ])));

  wrap.append(await dataCard());
  return wrap;
}

// ------------------------------------------------------------ data / storage

async function dataCard() {
  const card = el('div', { class: 'card' }, [el('h2', { text: 'Your data' })]);

  if (isLocal) {
    let s = null;
    try { s = await api('/api/storage'); } catch { /* no block yet */ }
    if (s) {
      card.append(el('p', { class: 'small muted', text:
        `${s.counts.sessions} sessions · ${s.counts.sets} sets · ${s.counts.cardio} cardio · ${s.counts.checkins} check-ins` }));
      card.append(el('div', { class: 'spread small' }, [
        el('span', { class: 'muted', text: 'Stored on this device' }),
        el('span', { class: 'pill ' + (s.persistent ? 'ok' : 'warn'), text: s.persistent ? 'protected' : 'evictable' }),
      ]));
      if (s.savedAt) {
        card.append(el('p', { class: 'small muted', style: 'margin-top:6px',
          text: 'Last saved ' + new Date(s.savedAt).toLocaleString() }));
      }
      if (!s.persistent) {
        card.append(el('button', {
          class: 'btn sm', style: 'margin-top:8px', text: 'Ask Android to protect it',
          onclick: async (ev) => {
            const ok = await requestPersist();
            toast(ok ? 'Protected — Android will not evict it.' : 'Android declined. Export regularly.', ok ? 'ok' : 'warn');
            ev.target.disabled = true;
          },
        }));
      }
      if (s.warning) {
        card.append(el('div', { class: 'callout warn' }, [el('div', { class: 'small', text: s.warning })]));
      }
    }
    card.append(el('p', { class: 'small muted', style: 'margin-top:10px', text:
      'Your logs live on this phone only. Export is your backup — do it after each week.' }));
  }

  card.append(el('div', { class: 'row', style: 'margin-top:10px' }, [
    el('button', { class: 'btn sm', text: 'Export backup', onclick: exportBackup }),
    isLocal ? el('button', { class: 'btn sm', text: 'Import backup', onclick: importBackup }) : null,
  ]));

  return card;
}

async function exportBackup() {
  try {
    const data = await api('/api/export');
    const text = JSON.stringify(data, null, 2);
    const name = `fitness-coach-${todayISO()}.json`;

    // A WebView ignores <a download> on a blob: URL, so inside the shell the save
    // goes through the native bridge instead. Without this, export would appear
    // to work and write nothing — and export is the only backup of the logs.
    if (window.AndroidShell?.saveText) {
      window.AndroidShell.saveText(name, 'application/json', text);
      return; // the shell raises its own toast once the file is written
    }

    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = el('a', { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    toast('Backup saved to Downloads.', 'ok');
  } catch (e) { toast(e.message, 'stop'); }
}

function importBackup() {
  const input = el('input', { type: 'file', accept: '.json,application/json', style: 'display:none' });
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const doc = JSON.parse(await file.text());
      if (!confirm('Importing replaces everything currently in the app. Continue?')) return;
      const res = await api('/api/import', { doc });
      toast('Imported ' + res.summary, 'ok');
      render(true);
    } catch (e) { toast('Import failed: ' + e.message, 'stop'); }
    finally { input.remove(); }
  });
  document.body.append(input);
  input.click();
}

async function requestPersist() {
  try {
    if (navigator.storage?.persist) return await navigator.storage.persist();
  } catch { /* unsupported */ }
  return false;
}

// ------------------------------------------------------------ app chrome

// Offline / install affordances. Harmless on the PC build.
let installPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  showInstallBar();
});

function showInstallBar() {
  if (!installPrompt || $('#installbar')) return;
  const bar = el('div', { id: 'installbar', class: 'installbar' }, [
    el('span', { class: 'small', text: 'Add to your home screen for one-tap access.' }),
    el('button', {
      class: 'btn sm primary', text: 'Install',
      onclick: async () => {
        bar.remove();
        const p = installPrompt;
        installPrompt = null;
        await p.prompt();
      },
    }),
    el('button', { class: 'btn sm', text: '✕', onclick: () => bar.remove() }),
  ]);
  document.body.append(bar);
}

function markConnection() {
  const online = navigator.onLine;
  document.body.classList.toggle('offline', !online);
  const dot = $('#tb-net');
  if (dot) {
    dot.textContent = online ? '' : 'offline';
    dot.hidden = online;
  }
}
window.addEventListener('online', markConnection);
window.addEventListener('offline', markConnection);

// True when the page is running inside the Android shell, which passes ?shell=android.
const IN_SHELL = new URLSearchParams(location.search).get('shell') === 'android';

// ------------------------------------------------------------------ updates
//
// Tony kept opening the app after a release and seeing the old one. The
// service worker does update itself, but only when the app is opened fresh;
// a phone that just switches back to the app never asks. So the web app now:
//   - shows which version it is (Plan tab, bottom), on every surface;
//   - asks the server for version.json on open and whenever it comes back to
//     the foreground, and if the server has a different build, shows an
//     "Update now" bar under the header;
//   - on that tap, drops the offline copy — never the logs, which live in
//     IndexedDB — fetches everything fresh and reloads.
// The Android app cannot do this: it has no internet permission by design, so
// it says how to update instead.

const SURFACE = IN_SHELL ? 'Android app' : isLocal ? 'Web app' : 'PC app';
let lastUpdateCheck = 0;

async function publishedVersion() {
  // A unique URL each time, so no cache — the browser's or an older service
  // worker's — can answer in place of the server.
  const res = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`the server said ${res.status}`);
  return res.json();
}

async function checkForUpdate({ quiet = true } = {}) {
  if (IN_SHELL || !isLocal) return { supported: false };
  lastUpdateCheck = Date.now();
  navigator.serviceWorker?.getRegistration?.().then((r) => r?.update()).catch(() => {});
  try {
    const live = await publishedVersion();
    const newer = !!live.hash && live.hash !== BUILD.hash;
    if (newer) showUpdateBar(live.release);
    return { supported: true, newer, live };
  } catch (e) {
    if (!quiet) throw e;
    return { supported: true, error: e.message };
  }
}

function showUpdateBar(release) {
  if ($('#updatebar')) return;
  const bar = el('div', { id: 'updatebar', class: 'updatebar', role: 'status' }, [
    el('span', { text: `New version ready${release && release !== BUILD.release ? ` — ${release}` : ''}` }),
    el('button', {
      class: 'btn sm primary', text: 'Update now',
      onclick: (e) => { e.target.disabled = true; e.target.textContent = 'Updating…'; installUpdate(); },
    }),
  ]);
  document.body.insertBefore(bar, $('#view'));
}

// Load the newest version: unregister the service worker and delete its
// caches (Cache Storage only — the logs in IndexedDB are not touched), let a
// fresh worker download everything again, then reload under it.
async function installUpdate() {
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
    if (window.caches) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
    if ('serviceWorker' in navigator && window.isSecureContext) {
      const took = new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }));
      await navigator.serviceWorker.register('sw.js');
      await Promise.race([took, new Promise((r) => setTimeout(r, 6000))]);
    }
  } catch { /* a plain reload still fetches from the network */ }
  location.reload();
}

function versionCard() {
  const kids = [
    el('h2', { text: 'App version' }),
    el('p', { class: 'small', style: 'font-size:15px;font-weight:600', text: `Fitness Coach ${BUILD.release} · ${SURFACE}` }),
  ];
  if (IN_SHELL) {
    kids.push(el('p', { class: 'small muted', text:
      'The Android app does not update itself. To get a new version, open the same GitHub Releases '
      + 'page you downloaded it from, get the newest FitnessCoach.apk and tap it. It installs over this '
      + 'one and your logs stay. Compare the number above with the newest release to know if you need to.' }));
  } else if (isLocal) {
    kids.push(el('p', { class: 'small muted', text:
      'Updates itself: when a new version is published, a bar appears at the top with an Update now button.' }));
    kids.push(el('button', {
      class: 'btn sm', text: 'Check for updates',
      onclick: async (ev) => {
        const b = ev.target;
        b.disabled = true; b.textContent = 'Checking…';
        try {
          const r = await checkForUpdate({ quiet: false });
          if (r.newer) { b.textContent = 'Updating…'; installUpdate(); return; }
          toast(`You have the latest version (${BUILD.release}).`, 'ok');
        } catch (e) {
          toast(navigator.onLine === false ? 'No connection — check again when you have signal.' : `Could not check: ${e.message}`, 'stop');
        }
        b.disabled = false; b.textContent = 'Check for updates';
      },
    }));
  } else {
    kids.push(el('p', { class: 'small muted', text: 'Runs from this PC. It shows the newest version whenever the folder is rebuilt.' }));
  }
  kids.push(el('p', { class: 'small muted', style: 'margin-top:6px', text: `Build ${BUILD.hash}` }));
  return el('div', { class: 'card' }, kids);
}

async function boot() {
  markConnection();
  if (IN_SHELL) document.body.classList.add('shell');
  if (isLocal) {
    // Ask once, quietly, so Android does not evict the only copy of the logs.
    requestPersist();
    // In the native shell every asset is already on the device, served by
    // WebViewAssetLoader. A service worker there would only add a layer that can
    // intercept those same requests. It is what makes the *web* build work
    // offline; the shell does not need it.
    if (!IN_SHELL && 'serviceWorker' in navigator && window.isSecureContext) {
      // When a new version's worker takes over, reload once so the update shows
      // on THIS open, not the next one. Only when a worker was already in
      // charge: the very first install has nothing stale to replace. Never
      // mid-workout, where a reload could eat a set being typed — the update
      // simply lands on the next open instead.
      // Just opened (first 15 seconds): reload straight into it — nothing has
      // been typed yet. Any later, a reload could eat a set being entered, so
      // show the Update now bar and let Tony choose the moment.
      const hadController = !!navigator.serviceWorker.controller;
      const bootAt = Date.now();
      let reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || reloaded) return;
        if (Date.now() - bootAt < 15000 && !sess.session.active) {
          reloaded = true;
          location.reload();
        } else {
          showUpdateBar(null);
        }
      });
      navigator.serviceWorker.register('sw.js')
        .then((reg) => reg.update())
        .catch(() => { /* not fatal */ });
    }
  }
  await render();

  // Look for a newer version now, and every time the app comes back to the
  // foreground — switching back to an open app is how a phone is mostly used,
  // and it never reloads on its own.
  if (isLocal && !IN_SHELL) {
    checkForUpdate();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && Date.now() - lastUpdateCheck > 30000) checkForUpdate();
    });
    window.addEventListener('online', () => checkForUpdate());
  }
}

mountFfe({ el, api, toast, render, collapsible, setTopbar });
mountBlock({ el, api, toast, render, collapsible, setTopbar, dayQuery });
boot();
