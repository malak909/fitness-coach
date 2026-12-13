// The plate call for a weight that was changed on the stepper.
//
// A workout card arrives with the call for the weight the plan chose ("45 lb
// bar + 10 + 10 each side = 85 lb"). Tap + and that sentence is about a weight
// that is no longer set: the 8-week card went on showing the old plates, and
// the Full, Fast, Extended card dropped to a bare "95 lb". Either way the one
// line that says what to put on stopped being true at exactly the moment it
// was needed.
//
// So the card works the call out again, with the same function the plan used
// (core/progression.mjs loadBreakdown) and the same gym profile, which is why
// the two cannot disagree. Returns null when it cannot (no profile loaded, or
// no weight yet), and the card falls back to the plain number.

import { loadBreakdown } from './core/progression.mjs';

/**
 * spec       { key, load, barWeight?, sides? } — an exercise or a pairing as
 *            the day API describes it
 * weight     the weight now on the stepper
 * equipment  the gym profile (bar weights, plates), or null if not loaded
 */
export function liveBreakdown(spec, weight, equipment) {
  if (!spec || weight == null || !equipment) return null;
  try {
    const bd = loadBreakdown({
      key: spec.key,
      load: spec.load,
      barWeight: spec.barWeight ?? undefined,
      sides: spec.sides ?? undefined,
      // A named bar that is not the straight one (the hex bar on a swap).
      bar: spec.bar ?? undefined,
    }, weight, { equipment });
    // Lighter than the bar itself (a fixed 30 lb curl bar, or a stepper still
    // on its way up): "just the bar (45 lb)" would name a different weight
    // from the one on the stepper, so the card says the number instead.
    if (bd.kind === 'bar' && !bd.perSide.length && !bd.exact) return null;
    return bd;
  } catch {
    return null;
  }
}
