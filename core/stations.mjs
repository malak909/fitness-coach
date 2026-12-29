// Where in the gym an exercise is done, and an order for a workout that keeps
// each place together.
//
// Tony, after a Daily Grind workout: "I went from cables to dumbbells, then
// back to the cable machine. Setting up again takes time." The program's order
// is by muscle, not by where things stand, so workout 2 opens at the cables,
// leaves, and comes back to them twice.
//
// A STATION is a place you set up at: the cables, the dumbbell rack, a bar,
// one machine. It is read off the lift's own equipment line (`kit` in
// core/lifts.mjs), so nothing here has to be kept in step with the catalog.
// Bodyweight moves and bands have no station: they are done wherever you are.
//
// A UNIT is what moves as one: a superset (both exercises), or a single lift.
// The order never splits a superset and never changes what is in the workout,
// how many sets, or the reps. It only changes which unit comes after which.

/** Where a lift is done: { id, name }, or null when it needs no set-up. */
export function stationOf(lift) {
  const kit = String(lift?.kit ?? '').trim();
  if (!kit || lift?.load === 'band') return null;
  const k = kit.toLowerCase();
  if (k.startsWith('barbell') || k.startsWith('hex bar') || k === 'preacher bench') return { id: 'bar', name: 'Barbell' };
  if (k.includes('dumbbell')) return { id: 'db', name: 'Dumbbells' };
  if (k === 'cables') return { id: 'cable', name: 'Cables' };
  if (k === 'smith machine') return { id: 'smith', name: 'Smith machine' };
  if (k === 'dip bars') return { id: 'dip', name: 'Dip bars' };
  if (k.startsWith('pull-up bar')) return { id: 'pullup', name: 'Pull-up bar' };
  if (k === 'back extension bench') return { id: 'backext', name: 'Back extension bench' };
  // Everything else done with bodyweight needs nothing set up: the floor, a
  // bench, a ball, a wheel.
  if (lift.load === 'bw') return null;
  // One plate is carried to wherever you are.
  if (k === 'one plate') return null;
  // A machine is its own place, under its own name.
  return { id: 'm:' + k, name: kit.replace(/^Hammer Strength /, '').replace(/^./, (c) => c.toUpperCase()) };
}

const idsOf = (unit) => new Set(unit.stations.filter(Boolean).map((s) => s.id));

/**
 * The order that keeps each station together.
 *
 *   units   [{ stations: [station | null, …] }]   in the program's order
 *   returns the same units, reordered
 *
 * The first unit stays first: the programs open with their biggest lift. After
 * each unit, the next is one that shares a station with where you are standing
 * (fewest new set-ups first, then the most in common, then the program's
 * order). When nothing left shares a station, the program's order carries on.
 */
export function gymOrder(units) {
  const left = units.map((u, i) => ({ u, i, ids: idsOf(u) }));
  const out = [];
  let here = new Set();
  while (left.length) {
    let best = 0;
    if (out.length && here.size) {
      let score = null;
      left.forEach((c, at) => {
        const shared = [...c.ids].filter((id) => here.has(id)).length;
        if (!shared) return;
        const fresh = c.ids.size - shared;
        const s = [fresh, -shared, c.i];
        if (score == null || s[0] < score[0] || (s[0] === score[0] && (s[1] < score[1] || (s[1] === score[1] && s[2] < score[2])))) {
          score = s; best = at;
        }
      });
    }
    const [next] = left.splice(best, 1);
    out.push(next.u);
    // A unit with no station (bodyweight) leaves you standing where you were.
    if (next.ids.size) here = next.ids;
  }
  return out;
}

/** How many times each station is walked to: a run of units that use it counts once. */
function visits(units) {
  const count = new Map();
  let prev = new Set();
  for (const u of units) {
    const ids = idsOf(u);
    if (!ids.size) continue;
    for (const id of ids) if (!prev.has(id)) count.set(id, (count.get(id) ?? 0) + 1);
    prev = ids;
  }
  return count;
}

const listOf = (words) => (words.length <= 1 ? words.join('')
  : words.slice(0, -1).join(', ') + ' and ' + words[words.length - 1]);

/**
 * What grouping does to one workout, in words.
 *
 *   returns { changes, together: [station names], setups: { program, grouped }, grouped: [units] }
 *
 * `together` is the stations the program's order leaves and comes back to,
 * which the grouped order visits fewer times.
 */
export function gymOrderGain(units) {
  const grouped = gymOrder(units);
  const changes = grouped.some((u, i) => u !== units[i]);
  const before = visits(units), after = visits(grouped);
  const names = new Map();
  for (const u of units) for (const s of u.stations) if (s) names.set(s.id, s.name);
  const together = [...before.keys()]
    .filter((id) => (after.get(id) ?? 0) < before.get(id))
    .map((id) => names.get(id));
  const sum = (m) => [...m.values()].reduce((a, b) => a + b, 0);
  // A different order that saves no walk is not worth leaving the program's for.
  if (!changes || !together.length) {
    return { changes: false, together: [], setups: { program: sum(before), grouped: sum(before) }, grouped: units };
  }
  return { changes, together, setups: { program: sum(before), grouped: sum(after) }, grouped };
}

const THE = (name) => `the ${name.toLowerCase()}`;

/** The sentence for the card that offers it, and the one that says it is on. */
export function gymOrderWords(gain) {
  const places = listOf(gain.together.map(THE));
  if (!gain.changes || !gain.together.length) return null;
  return {
    offer: `The program's order leaves ${places} and comes back. Grouped, that work is back to back, so you set up once.`,
    on: `The work at ${places} is back to back. Same exercises, sets and reps.`,
  };
}
