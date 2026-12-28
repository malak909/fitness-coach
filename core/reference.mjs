// Look-up lists for the Reference tab, built from the same tables the cards
// use, so the page cannot say something the app does not do.

import { FFE_SWAPS, BLOCK_SWAPS, BASIS_LABEL } from './swaps.mjs';
import { FFE_WORKOUTS } from './ffe.mjs';
import { lookupExercise } from './engine.mjs';
import { LIBRARY } from './library.mjs';
import { GROUPS, LIFTS } from './lifts.mjs';
import { isRxId } from './programs.mjs';

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/**
 * "What to do instead", whole: every Change exercise option the program has.
 * Returns [{ title, note?, rows: [{ name, kit, tag }] }].
 */
export function swapReference(programId) {
  if (programId === 'ffe') {
    return Object.entries(FFE_SWAPS).map(([muscle, rows]) => ({
      title: muscle,
      rows: rows.map((r) => {
        if (r.from) {
          const p = FFE_WORKOUTS.find((w) => w.n === r.from[0])?.pairs.find((x) => x.muscle === muscle);
          return {
            name: p ? `${p.a.name}, then ${p.b.name}` : r.kit, kit: r.kit,
            tag: `workout${r.from.length > 1 ? 's' : ''} ${r.from.join(' and ')}`,
          };
        }
        return { name: r.b ? `${r.a}, then ${r.b}` : r.a, kit: r.kit, tag: 'added' };
      }),
    }));
  }
  if (isRxId(programId)) {
    return Object.values(GROUPS).map((g) => ({
      title: g.title,
      note: g.also.length ? `Also offered: ${g.also.map((id) => LIFTS[id].name).join(', ')}.` : null,
      rows: g.lifts.map((id) => ({ name: LIFTS[id].name, kit: LIFTS[id].kit, tag: null })),
    }));
  }
  // The 8-week block: one list per planned lift.
  return Object.entries(BLOCK_SWAPS).map(([planned, list]) => ({
    title: lookupExercise(planned)?.name ?? planned,
    rows: list.map(([key, rule, opt]) => ({
      name: opt?.label ?? lookupExercise(key)?.name ?? LIBRARY[key]?.name ?? key,
      kit: opt?.flag ? cap(opt.flag) : null,
      tag: BASIS_LABEL[rule] ?? null,
    })),
  }));
}
