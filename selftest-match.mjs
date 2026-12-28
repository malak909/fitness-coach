// Machine match (core/match.mjs): a bar lift, and what that comes to on each
// of the gym's machines. The rule itself, then the same number turning up in
// every program: on "change exercise", on the card, and after a light set.

import {
  BAR_LIFTS, MACHINE_MATCHES, matchOfKey, e1rm, atReps, outingsOf, barNow, ownRatio, matchFor,
  matchDirection, lightCheck, movedOn, matchCard, checkTyped, PAIR_DAYS,
} from './core/match.mjs';
import { machineFor, GYM_MACHINES } from './core/gym.mjs';
import { FFE_SWAPS } from './core/swaps.mjs';
import { pairByKey, pairKey } from './core/ffe.mjs';
import { LIBRARY } from './core/library.mjs';
import { lookupExercise, blockSwapList, dayPlan } from './core/engine.mjs';
import { liftOf, liftKey } from './core/lifts.mjs';
import { ffeDay, ffeLogSet, ffeSwapList, ffeSwapAction, ffeSessionKey } from './core/ffe-engine.mjs';
import { rxDay, rxLogSet, rxSwapList, rxSwapAction } from './core/rx-engine.mjs';
import { checkOwn, useOwn } from './core/own.mjs';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name}${detail !== '' ? '  — ' + JSON.stringify(detail) : ''}`); }
};
const says = (f) => { try { f(); return null; } catch (e) { return e.message; } };

const empty = (settings = {}) => ({ block: null, sessions: [], states: [], cardio: [], checkins: [], tests: [], custom: [], settings, seq: 1 });
const typed = (lifts, date = '2026-12-28') => empty({ matchLifts: Object.fromEntries(Object.entries(lifts).map(([k, w]) => [k, { weight: w, date }])) });
let seq = 1;
const outing = (date, key, weight, reps) => ({ id: seq++, date, session_key: 'x', status: 'done', sets: [{ exercise_key: key, weight, reps, kind: 'working' }] });

// ---------------------------------------------------------------- the tables
const defOf = (key) => {
  if (key.startsWith('ffe_wx_')) return Object.values(FFE_SWAPS).flat().find((r) => r.id === key.slice(7)) ?? null;
  if (key.startsWith('ffe_w')) { const p = pairByKey(key); return p ? { load: p.load, sides: p.sides } : null; }
  if (key.startsWith('lift_')) return liftOf(key);
  return lookupExercise(key) ?? LIBRARY[key] ?? null;
};
{
  const machineKeys = MACHINE_MATCHES.flatMap((m) => m.keys.map((k) => [m, k]));
  const bad = machineKeys.filter(([m, k]) => { const d = defOf(k); return !d || d.load !== 'plate_machine' || d.sides !== 2 || machineFor(k)?.id !== m.machine; });
  ok('every matched exercise exists, takes plates a peg each side, and is on the machine it names', bad.length === 0, bad.map((b) => b[1]));
  const barBad = BAR_LIFTS.flatMap((l) => l.keys).filter((k) => { const d = defOf(k); return !d || !['bar', 'plain'].includes(d.load); });
  ok('every bar lift exists and is a bar', barBad.length === 0, barBad);
  ok('eight machines have a bar lift behind them', MACHINE_MATCHES.length === 8 && MACHINE_MATCHES.every((m) => BAR_LIFTS.some((l) => l.id === m.from)));
  ok('each one of every program\'s three key kinds', MACHINE_MATCHES.every((m) => m.keys.length === 3 && m.keys.some((k) => k.startsWith('lift_')) && m.keys.some((k) => k.startsWith('ffe_wx_'))));
  const r = Object.fromEntries(MACHINE_MATCHES.map((m) => [m.id, m.ratio]));
  ok('the published ratios, rounded down', r.chest_press === 0.85 && r.decline_press === 0.85 && r.leg_press === 1.65 && r.hack_squat === 1.1
    && r.belt_squat === 1.3 && r.row === 1.1 && r.shoulder_press === 1.1 && r.bicep === 1.2);
  ok('a key finds its match, and a machine with no bar lift finds none', matchOfKey('lift_leg_press').id === 'leg_press'
    && matchOfKey('lift_leg_extension') === null && matchOfKey('lift_pulldown_machine') === null && matchOfKey('ffe_w3_calves') === null);
}

// ---------------------------------------------------------------- reps
ok('135 for 10 is 180 at one rep', e1rm(135, 10) === 180);
ok('and 150 for 6 is the same bench', Math.round(atReps({ weight: 135, reps: 10 }, 6)) === 150);
ok('a typed number has no reps: it stands as it is', atReps({ weight: 135, reps: null }, 12) === 135 && atReps({ weight: 135, reps: 10 }, null) === 135);

// ---------------------------------------------------------------- a typed number, nothing logged
{
  const s = typed({ bench: 135, squat: 225 });
  const chest = matchFor(s, 'chest_press');
  ok('bench 135: the chest machine is 110 of plates, an estimate', chest.aim === 110 && chest.basis === 'est' && chest.plain === '45 + 10 each side = 110 lb of plates', chest);
  ok('with a lighter first set', chest.first === 80 && /35 \+ 5 each side/.test(chest.firstPlain), chest.firstPlain);
  ok('and it says where it came from', chest.note === 'From your bench press of 135 lb. An estimate until you have done both.', chest.note);
  ok('the decline press uses the same figure', matchFor(s, 'decline_press').aim === 110);
  const leg = matchFor(s, 'leg_press');
  ok('squat 225: the leg press is 370, four 45s and a 5 each side', leg.aim === 370 && /^45 \+ 45 \+ 45 \+ 45 \+ 5 each side/.test(leg.plain), leg.plain);
  ok('first set 250', leg.first === 250, leg.first);
  ok('the hack squat is 240 and the belt squat 290', matchFor(s, 'hack_squat').aim === 240 && matchFor(s, 'belt_squat').aim === 290,
    [matchFor(s, 'hack_squat').aim, matchFor(s, 'belt_squat').aim]);
  ok('worked-out numbers land on a ten', MACHINE_MATCHES.every((m) => { const r = matchFor(s, m.id); return !r || (r.aim % 10 === 0 && (r.first == null || r.first % 10 === 0)); }));
  ok('a lift with no number gives its machines none', matchFor(s, 'row') === null && matchFor(s, 'bicep') === null);
  ok('by exercise key too', matchFor(s, 'ffe_wx_legs_leg_press').aim === 370 && matchFor(s, 'lift_leg_extension') === null);
  ok('nothing at all: nothing', matchFor(empty(), 'chest_press') === null);
}

// ---------------------------------------------------------------- the log, and typed against it
{
  const s = empty();
  s.sessions.push(outing('2026-12-10', 'lift_bench_press', 135, 10));
  const now = barNow(s, 'bench');
  ok('the log gives the bench: the best set of the last workout', now.from === 'log' && now.weight === 135 && now.reps === 10 && now.date === '2026-12-10');
  ok('for the same reps: 85% of it', matchFor(s, 'chest_press').aim === 110);
  ok('for heavier reps the number goes up with it', matchFor(s, 'chest_press', { reps: 5 }).aim === 130, matchFor(s, 'chest_press', { reps: 5 }).aim);
  s.settings.matchLifts = { bench: { weight: 185, date: '2026-12-01' } };
  ok('an older typed number loses to the log', barNow(s, 'bench').from === 'log');
  s.settings.matchLifts = { bench: { weight: 185, date: '2026-12-20' } };
  ok('a newer one wins', barNow(s, 'bench').from === 'typed' && barNow(s, 'bench').weight === 185);
  s.sessions.push(outing('2026-12-22', 'ffe_w5_chest', 150, 13));
  ok('and a workout after that replaces it again', barNow(s, 'bench').from === 'log' && barNow(s, 'bench').weight === 150);
  ok('the program asking gets its own sets when they are recent', barNow(s, 'bench', { prefer: 'rx' }).weight === 135 && barNow(s, 'bench', { prefer: 'ffe' }).weight === 150);
  s.sessions.push(outing('2027-03-01', 'ffe_w5_chest', 160, 13));
  ok('but not when they are months older', barNow(s, 'bench', { prefer: 'rx' }).weight === 160);
  ok('a date limit and "not this session" are honoured', barNow(s, 'bench', { onOrBefore: '2026-12-15' }).weight === 135
    && outingsOf(s, ['ffe_w5_chest'], { except: s.sessions.at(-1).id }).length === 1);
}
ok('a typed number is checked', checkTyped('bench', '135') === 135 && checkTyped('bench', 132.4) === 132.5 && checkTyped('squat', '') === null && checkTyped('squat', null) === null
  && /between 5 and 1500/.test(says(() => checkTyped('bench', 'abc'))) && /between 5 and 1500/.test(says(() => checkTyped('bench', 2000)))
  && says(() => checkTyped('deadlift', 100)) === 'No such lift.');

// ---------------------------------------------------------------- his own ratio
{
  const s = empty();
  s.sessions.push(outing('2026-12-01', 'lift_bench_press', 135, 10));
  s.sessions.push(outing('2026-12-05', 'lift_machine_chest_press', 140, 10));
  const m = matchFor(s, 'chest_press');
  ok('done both: the ratio is his', m.basis === 'own' && Math.abs(m.ratio - 140 / 135) < 1e-9 && m.aim === 140 && m.first === null, m);
  ok('and it names the two sets', m.note === 'From your own lifts: 135 for 10 on the bench press and 140 for 10 here.', m.note);
  s.sessions.push(outing('2026-12-20', 'lift_bench_press', 155, 10));
  ok('the bench goes up, the machine number goes up with it', matchFor(s, 'chest_press').aim === 160, matchFor(s, 'chest_press').aim);
  ok('a card still at the old weight is told', /^Your bench press has gone up since you were last on this\. By your own numbers it is about 45 \+ 35 each side/.test(movedOn(s, 'lift_machine_chest_press', 140, { reps: 10 })));
  ok('one at the new weight is not', movedOn(s, 'lift_machine_chest_press', 160, { reps: 10 }) === null);
  ok('an estimate never says that', movedOn(typed({ bench: 185 }), 'lift_machine_chest_press', 100, { reps: 10 }) === null);
  ok('different reps on the two are compared fairly', (() => {
    const t = empty(); t.sessions.push(outing('2026-12-01', 'lift_squat', 225, 5)); t.sessions.push(outing('2026-12-03', 'lift_leg_press', 360, 12));
    const r = ownRatio(t, MACHINE_MATCHES.find((x) => x.id === 'leg_press'));
    return r && Math.abs(r.ratio - (360 * 1.4) / (225 * (1 + 5 / 30))) < 1e-9;
  })());
  const far = empty();
  far.sessions.push(outing('2026-06-01', 'lift_bench_press', 135, 10));
  far.sessions.push(outing('2026-12-05', 'lift_machine_chest_press', 140, 10));
  ok(`more than ${PAIR_DAYS} days apart is not a pair: back to the estimate`, matchFor(far, 'chest_press').basis === 'est');
  const typo = empty();
  typo.sessions.push(outing('2026-12-01', 'lift_bench_press', 135, 10));
  typo.sessions.push(outing('2026-12-05', 'lift_machine_chest_press', 14, 10));
  ok('a ratio far from the published one is a typo, not a measurement', matchFor(typo, 'chest_press').basis === 'est');
  typo.sessions.push(outing('2026-12-04', 'lift_machine_chest_press', 120, 10));
  ok('and the workout before it is used instead', matchFor(typo, 'chest_press').basis === 'own' && matchFor(typo, 'chest_press').pair.machine.weight === 120);
}

// ---------------------------------------------------------------- a light set
{
  const s = typed({ bench: 135 });
  const light = lightCheck(s, 'lift_machine_chest_press', { weight: 70, reps: 10 });
  ok('well under the bench\'s number: it asks', light === 'That is light next to your bench press, which says about 45 + 10 each side = 110 lb of plates here. If you had reps left, go up.', light);
  ok('within a fifth of it: nothing', lightCheck(s, 'lift_machine_chest_press', { weight: 95, reps: 10 }) === null && lightCheck(s, 'lift_machine_chest_press', { weight: 110, reps: 10 }) === null);
  ok('a machine with no bar lift: nothing', lightCheck(s, 'lift_leg_extension', { weight: 10, reps: 10 }) === null);
  ok('no weight or reps: nothing', lightCheck(s, 'lift_machine_chest_press', { weight: null, reps: 10 }) === null && lightCheck(s, 'lift_machine_chest_press', { weight: 70, reps: 0 }) === null);
  s.sessions.push(outing('2026-11-01', 'lift_machine_chest_press', 70, 10));
  ok('done once before: the table still speaks', lightCheck(s, 'lift_machine_chest_press', { weight: 70, reps: 10 }) !== null);
  s.sessions.push(outing('2026-11-08', 'lift_machine_chest_press', 70, 10));
  ok('done twice: his log knows better than the table, so it stays quiet', lightCheck(s, 'lift_machine_chest_press', { weight: 70, reps: 10 }) === null);
  const own = empty();
  own.sessions.push(outing('2026-12-01', 'lift_bench_press', 135, 10));
  own.sessions.push(outing('2026-12-05', 'lift_machine_chest_press', 140, 10));
  own.sessions.push(outing('2026-12-12', 'lift_machine_chest_press', 140, 10));
  own.sessions.push(outing('2026-12-20', 'lift_bench_press', 165, 10));
  ok('his own ratio always speaks: the bench went up and the machine did not', /which says about 45 \+ 35 \+ 5 each side = 170 lb/.test(lightCheck(own, 'lift_machine_chest_press', { weight: 130, reps: 10 }) ?? ''),
    lightCheck(own, 'lift_machine_chest_press', { weight: 130, reps: 10 }));
}

// ---------------------------------------------------------------- the Reference card
{
  const s = typed({ bench: 135 }, '2026-12-28');
  s.sessions.push(outing('2026-12-20', 'lift_squat', 225, 8));
  s.sessions.push(outing('2026-12-21', 'lift_leg_extension', 90, 12));
  const c = matchCard(s, null, '2026-12-28');
  ok('five bar lifts, in order', c.lifts.map((l) => l.id).join() === 'bench,squat,row,press,curl');
  const bench = c.lifts[0], squat = c.lifts[1];
  ok('the bench is the typed number, and says so', bench.number.from === 'typed' && bench.number.weight === 135 && bench.number.when === 'today' && bench.typed === 135 && bench.logged === null);
  ok('its two machines have a number, a first set and the machine\'s start', bench.machines.length === 2 && bench.machines[0].aim === 110 && bench.machines[0].first === 80 && bench.machines[0].start === 7 && bench.machines[1].start === 6);
  ok('the squat is from the log, with its reps and date', squat.number.from === 'log' && squat.number.reps === 8 && squat.number.when === 'Dec 20' && squat.typed === null);
  ok('and gives the leg press, hack squat and belt squat', squat.machines.map((m) => m.id).join() === 'leg_press,hack_squat,belt_squat' && squat.machines.every((m) => m.aim > 0 && m.basis === 'est'));
  ok('a lift with no number lists its machines with none', c.lifts[2].number === null && c.lifts[2].machines.length === 1 && c.lifts[2].machines[0].aim === null);
  ok('the machines with no bar lift are listed apart', c.others.map((o) => o.id).join() === 'hs_chest_back,hs_leg_extension,hs_kneeling_leg_curl,hs_glute_drive,leg_press,hs_seated_calf', c.others.map((o) => o.id));
  ok('named for the half that has none', c.others[0].name === 'Hammer Strength pulldown' && c.others[4].name === 'Calf raise on the leg press');
  const ext = c.others.find((o) => o.id === 'hs_leg_extension');
  ok('each with its own last weight, or nothing yet', ext.last.weight === 90 && ext.last.when === 'Dec 21' && /45 each side/.test(ext.last.plain) && c.others[5].last === null);
  ok('every gym machine is on the card once, matched or not', GYM_MACHINES.every((g) => MACHINE_MATCHES.some((m) => m.machine === g.id) || c.others.some((o) => o.id === g.id)));
}

// ================================================================ in the programs
const persistTo = (snap) => (w) => {
  let s = snap.sessions.find((x) => x.date === w.session.date && x.session_key === w.session.session_key);
  if (!s) { s = { id: snap.seq++, ...w.session, status: 'in_progress', sets: [] }; snap.sessions.push(s); }
  if (w.set) s.sets.push({ id: snap.seq++, ...w.set });
};

// ---------------------------------------------------------------- Full, Fast, Extended
{
  const D = '2026-12-28';
  const chest5 = pairKey(5, 'Chest');
  const none = ffeSwapList(empty(), { date: D, workout: 5, pairKey: chest5 }).options.find((o) => o.key === 'ffe_wx_chest_machine');
  ok('FFE, nothing known: the chest machine is still "start light"', none.basis === 'test' && none.short === 'Start light, find it', none.short);

  const snap = typed({ bench: 135 }, D);
  const persist = persistTo(snap);
  const opt = ffeSwapList(snap, { date: D, workout: 5, pairKey: chest5 }).options.find((o) => o.key === 'ffe_wx_chest_machine');
  ok('FFE: with a bench number, the list gives the chest machine one', opt.basis === 'match' && opt.short === 'From your bench press: 45 + 10 each side = 110 lb of plates', opt.short);
  const pull = ffeSwapList(snap, { date: D, workout: 1, pairKey: pairKey(1, 'Back') }).options.find((o) => o.key === 'ffe_wx_back_hs_pulldown');
  ok('FFE: a machine with no bar lift behind it still gets none', pull.basis === 'test', pull.short);

  const { writes } = ffeSwapAction(snap, { date: D, workout: 5, pairKey: chest5, action: 'swap', optionKey: 'ffe_wx_chest_machine' });
  snap.custom.push({ id: snap.seq++, ...writes.add });
  const card = ffeDay(snap, D, 5).pairs.find((p) => p.key === 'ffe_wx_chest_machine');
  ok('FFE: the card opens at that number', card.weight === 110 && card.swap.basis === 'match', [card.weight, card.swap]);
  ok('FFE: and says it is an estimate, with a lighter first set', /^From your bench press of 135 lb\. An estimate until you have done both\. Try 35 \+ 5 each side = 80 lb of plates first/.test(card.swap.note), card.swap.note);

  const r1 = ffeLogSet(snap, { date: D, workout: 5, pairKey: 'ffe_wx_chest_machine', weight: 60, aReps: 13, bReps: 5 });
  ok('FFE: a set in the window on a light weight is asked about', /^Set 1 in: 13 on the 1st move\. That is light next to your bench press, which says about 45 \+ 10 each side = 110 lb of plates here\. If you had reps left, go up\. Rest 60 seconds max, then set 2\.$/.test(r1.reply.reply), r1.reply.reply);
  const r2 = ffeLogSet(snap, { date: D, workout: 5, pairKey: 'ffe_wx_chest_machine', weight: 110, aReps: 13, bReps: 5 });
  ok('FFE: at the number, the usual line', /^Set 1 in: 13 on the 1st move \+ 5 on the 2nd\. Rest 60 seconds max/.test(r2.reply.reply), r2.reply.reply);
  const r3 = ffeLogSet(snap, { date: D, workout: 5, pairKey: 'ffe_wx_chest_machine', weight: 60, aReps: 18, bReps: 5 });
  ok('FFE: past the window, the program\'s own "too light" speaks', /past the 12–15 window/.test(r3.reply.reply) && !/next to your bench/.test(r3.reply.reply), r3.reply.reply);
  const r4 = ffeLogSet(snap, { date: D, workout: 5, pairKey: 'ffe_wx_chest_machine', weight: 60, aReps: 13, bReps: 5, painBack: 5 });
  ok('FFE: pain speaks before any of it', /^Pain 5\/10/.test(r4.reply.reply));
  persist(r1.writes);
  ok('FFE: once a set is logged the card follows the sets', ffeDay(snap, D, 5).pairs.find((p) => p.key === 'ffe_wx_chest_machine').weight === 60);
}

// FFE: the machine has its own weight, and the bench has gone up since.
{
  const D = '2026-12-28';
  const chest5 = pairKey(5, 'Chest'), machine = 'ffe_wx_chest_machine';
  const snap = empty();
  const done = (id, date, key, weight) => snap.sessions.push({ id, date, session_key: ffeSessionKey(5), status: 'done', sets: [{ id: id * 10, exercise_key: key, set_index: 1, weight, reps: 13, reps_b: 6, kind: 'working' }] });
  done(1, '2026-12-01', chest5, 135);
  done(2, '2026-12-03', machine, 140);
  done(3, '2026-12-20', chest5, 165);
  snap.states.push({ exercise_key: machine, working_weight: 140 }, { exercise_key: chest5, working_weight: 165 });
  snap.seq = 100;
  const { writes } = ffeSwapAction(snap, { date: D, workout: 5, pairKey: chest5, action: 'swap', optionKey: machine });
  snap.custom.push({ id: snap.seq++, ...writes.add });
  const card = ffeDay(snap, D, 5).pairs.find((p) => p.key === machine);
  ok('FFE: a machine with its own weight keeps it', card.weight === 140 && card.swap.basis === 'own', [card.weight, card.swap]);
  ok('FFE: and is told the bench has moved on', /^Your bench press has gone up since you were last on this\. By your own numbers it is about 45 \+ 35 each side = 160 lb of plates now\.$/.test(card.matchNote ?? ''), card.matchNote);
  const same = ffeDay(snap, '2026-12-04', 5).pairs.find((p) => p.key === chest5);
  ok('FFE: a bar pair never gets that line', same.matchNote === null);
}

// ---------------------------------------------------------------- Daily Grind and Shortcut to Shred
{
  const D = '2026-12-28';
  const at = { program: 'grind', week: 1, n: 1, date: D };
  const bench = liftKey('bench_press'), machine = liftKey('machine_chest_press');
  const snap = typed({ bench: 135 }, D);
  const persist = persistTo(snap);
  const slot0 = rxDay(snap, 'grind', D, { week: 1, n: 1 }).slots.find((s) => s.key === bench);
  const mid = (slot0.repLow + slot0.repHigh) / 2;
  const opt = rxSwapList(snap, { ...at, slot: bench }).options.find((o) => o.key === machine);
  ok('Daily Grind: the list gives the chest machine the bench\'s number', opt.basis === 'match' && opt.short === 'From your bench press: 45 + 10 each side = 110 lb of plates', opt.short);
  const out = rxSwapAction(snap, { ...at, slot: bench, action: 'swap', optionKey: machine });
  snap.custom.push({ id: snap.seq++, ...out.writes.add });
  const card = rxDay(snap, 'grind', D, { week: 1, n: 1 }).slots.find((s) => s.key === machine);
  ok('Daily Grind: the card opens at it', card.weight === 110 && card.swap.basis === 'match' && /An estimate until you have done both/.test(card.swap.note), [card.weight, card.swap]);

  const lightReps = Math.round(mid);
  const r1 = rxLogSet(snap, { ...at, key: machine, weight: 60, reps: lightReps });
  ok('Daily Grind: a set in the range on a light weight is asked about', new RegExp(`^Set 1: ${lightReps} reps\\. That is light next to your bench press, which says about 45 \\+ 10 each side = 110 lb of plates here\\. If you had reps left, go up\\.`).test(r1.reply.reply), r1.reply.reply);
  const r2 = rxLogSet(snap, { ...at, key: machine, weight: 110, reps: lightReps });
  ok('Daily Grind: at the number, the usual line', /^Set 1: \d+ reps, inside/.test(r2.reply.reply), r2.reply.reply);
  const r3 = rxLogSet(snap, { ...at, key: machine, weight: 60, reps: slot0.repHigh + 6 });
  ok('Daily Grind: past the range, the program\'s own "light" speaks', /so that weight is light/.test(r3.reply.reply) && !/next to your bench/.test(r3.reply.reply), r3.reply.reply);
  for (let i = 1; i < card.sets; i++) persist(rxLogSet(snap, { ...at, key: machine, weight: 60, reps: lightReps }).writes);
  const last = rxLogSet(snap, { ...at, key: machine, weight: 60, reps: lightReps });
  ok('Daily Grind: nothing to go up to after the last set, so it is not said', !/go up/.test(last.reply.reply), last.reply.reply);
}

// ---------------------------------------------------------------- a program built in the app
{
  const D = '2026-12-28';
  useOwn([{ id: 'own1', ...checkOwn({ name: 'Machines', workouts: [{ name: 'Legs', lifts: [
    { lift: 'leg_press', sets: 3, lo: 10, hi: 12 }, { lift: 'leg_extension', sets: 3, lo: 10, hi: 12 }, { lift: 'machine_chest_press', sets: 3, lo: 8, hi: 12 }] }] }) }]);
  const snap = typed({ squat: 225 }, D);
  const day = rxDay(snap, 'own1', D);
  const leg = day.slots.find((s) => s.key === liftKey('leg_press'));
  ok('own program: a planned machine never done opens at the squat\'s number', leg.weight === 370 && leg.basis === 'match', [leg.weight, leg.basis]);
  ok('own program: and the card says where it came from', /^From your squat of 225 lb\. An estimate until you have done both\. Try 45 \+ 45 \+ 35 each side = 250 lb of plates first/.test(leg.basisNote), leg.basisNote);
  ok('own program: a machine with no bar lift has no number', day.slots.find((s) => s.key === liftKey('leg_extension')).weight === null);
  ok('own program: nor one whose bar lift has no number', day.slots.find((s) => s.key === liftKey('machine_chest_press')).weight === null);

  // His own machine weight stands; the squat has gone up since.
  snap.sessions.push({ id: 90, date: '2026-12-01', session_key: 'grind_1_2', status: 'done', sets: [{ exercise_key: liftKey('squat'), weight: 225, reps: 11, kind: 'working' }] });
  snap.sessions.push({ id: 91, date: '2026-12-02', session_key: 'own1_1_1', status: 'done', sets: [{ exercise_key: liftKey('leg_press'), weight: 360, reps: 11, kind: 'working' }] });
  snap.sessions.push({ id: 92, date: '2026-12-20', session_key: 'grind_1_2', status: 'done', sets: [{ exercise_key: liftKey('squat'), weight: 275, reps: 11, kind: 'working' }] });
  snap.settings = {};
  const again = rxDay(snap, 'own1', D).slots.find((s) => s.key === liftKey('leg_press'));
  ok('own program: the machine\'s own weight still opens the card', again.weight === 360 && again.basis === 'last', [again.weight, again.basis]);
  ok('own program: with a line that the squat has moved on', /^Your squat has gone up since you were last on this\. By your own numbers it is about 45 \+ 45 \+ 45 \+ 45 \+ 35 \+ 5 each side = 440 lb of plates now\.$/.test(again.matchNote ?? ''), again.matchNote);
  useOwn([]);
}

// ---------------------------------------------------------------- the 8-week block
{
  const D = '2026-12-18'; // a Friday: Upper B
  const mk = (settings) => ({ ...empty(settings), block: { id: 1, label: 't', start_date: '2026-12-07', weeks: 8, start_weight: 212, start_waist: 38 } });
  const plain = blockSwapList(mk({}), { date: D, sessionKey: 'upperB', exerciseKey: 'db_bench' }).options.find((o) => o.key === 'machine_chest_press');
  ok('block, nothing known: the chest machine is "start light"', plain.basis === 'test' && plain.short === 'Start light, find it');
  const blk = mk({ matchLifts: { bench: { weight: 135, date: D }, squat: { weight: 225, date: D } } });
  const list = blockSwapList(blk, { date: D, sessionKey: 'upperB', exerciseKey: 'db_bench' });
  const chest = list.options.find((o) => o.key === 'machine_chest_press'), decline = list.options.find((o) => o.key === 'hs_decline_press');
  ok('block: with a bench number both chest machines get one', chest.basis === 'match' && chest.short === 'From your bench press: 45 + 10 each side = 110 lb of plates' && decline.basis === 'match', [chest.short, decline.short]);
  ok('block: push-ups and the bar bench are unchanged', list.options.find((o) => o.key === 'pushup').basis === 'none' && list.options.find((o) => o.key === 'bb_bench').basis !== 'match');
  const legs = blockSwapList(blk, { date: '2026-12-21', sessionKey: 'lowerA', exerciseKey: 'box_squat' });
  ok('block: the squat\'s machines come from the squat number', ['leg_press', 'hack_squat', 'belt_squat'].every((k) => legs.options.find((o) => o.key === k)?.basis === 'match'),
    legs.options.map((o) => `${o.key}:${o.basis}`));
  blk.custom.push({ id: 5, date: D, session_key: 'upperB', kind: 'swap', exercise_key: 'machine_chest_press', replaces: 'db_bench' });
  const card = dayPlan(blk, D, 'upperB').exercises.find((e) => e.key === 'machine_chest_press');
  ok('block: the swapped card opens at the number and says why', card && card.weight === 110 && card.swap.basis === 'match' && /An estimate until you have done both/.test(card.swap.note), card && [card.weight, card.swap]);
}

console.log(`\nmatch: ${pass}/${pass + fail} pass`);
process.exit(fail ? 1 : 0);
