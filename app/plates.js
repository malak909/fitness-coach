// Draws a loaded barbell.
//
// The point of this file: "135 lb" is not an instruction, it is arithmetic
// homework. What you actually need standing at the rack is "45 bar, one 45 each
// side" — and ideally a picture of it, so you can check the bar at a glance
// instead of recounting. StrongLifts proved the pattern; this is that, for the
// plates core/progression.mjs says to use.
//
// Every number drawn here comes from the `breakdown` object core/ already built.
// Nothing is recomputed, so the picture cannot drift from the logged weight.

// Plate geometry, keyed by weight. Heavier = taller and wider, matching how a
// real plate looks, so the shape alone is readable before you read the number.
const PLATE = {
  45:  { h: 1.00, w: 30, fill: '#1f2430', text: '#f2f4f8' },
  35:  { h: 0.88, w: 26, fill: '#2b3a4a', text: '#f2f4f8' },
  25:  { h: 0.74, w: 24, fill: '#3c4a5a', text: '#f2f4f8' },
  10:  { h: 0.56, w: 20, fill: '#5a6676', text: '#f2f4f8' },
  5:   { h: 0.44, w: 18, fill: '#7d8794', text: '#11151c' },
  2.5: { h: 0.34, w: 16, fill: '#a8b0ba', text: '#11151c' },
};
const FALLBACK = { h: 0.5, w: 20, fill: '#5a6676', text: '#f2f4f8' };
const geom = (w) => PLATE[w] ?? FALLBACK;

const fmt = (n) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10));

const BAR_H = 9;          // the bar itself
const MAX_PLATE_H = 108;  // a 45 at full height
const GAP = 2.5;          // between plates
const SLEEVE = 34;        // bar visible between the centre and the first plate
const END = 16;           // bar sticking out past the last plate

/**
 * SVG of a bar loaded with `perSide` on each sleeve, seen from the side.
 * Returns '' when there is nothing barbell-shaped to draw.
 *
 * `perSide` is the array core/ produced; it is NOT re-derived from a total here.
 */
export function barbellSvg(perSide, { bar = 45, scale = 1 } = {}) {
  if (!Array.isArray(perSide)) return '';

  const stack = perSide.map(geom);
  const stackW = stack.reduce((a, g) => a + g.w + GAP, 0);
  const half = SLEEVE + stackW + END;
  const W = half * 2;
  const H = MAX_PLATE_H + 26;
  const midY = MAX_PLATE_H / 2 + 4;

  const parts = [];

  // The bar, full width, behind everything.
  parts.push(
    `<rect x="0" y="${midY - BAR_H / 2}" width="${W}" height="${BAR_H}" rx="${BAR_H / 2}" fill="#8a929c"/>`,
  );
  // Knurling in the middle, so the centre of the bar reads as the centre.
  for (let i = -2; i <= 2; i++) {
    parts.push(
      `<rect x="${half + i * 7 - 1}" y="${midY - BAR_H / 2 - 2}" width="2" height="${BAR_H + 4}" fill="#6c757f"/>`,
    );
  }

  // Plates, heaviest nearest the middle, mirrored onto both sleeves.
  let cursor = SLEEVE;
  perSide.forEach((weight, i) => {
    const g = stack[i];
    const h = Math.max(22, g.h * MAX_PLATE_H);
    const y = midY - h / 2;
    const label = fmt(weight);
    // Font has to shrink for a 3-character label on a narrow plate.
    const fs = label.length > 2 ? 10 : 13;

    for (const side of [1, -1]) {
      const x = side === 1 ? half + cursor : half - cursor - g.w;
      parts.push(
        `<g><rect x="${x}" y="${y}" width="${g.w}" height="${h}" rx="3" fill="${g.fill}"/>` +
        `<text x="${x + g.w / 2}" y="${midY}" fill="${g.text}" font-size="${fs}" font-weight="700"` +
        ` text-anchor="middle" dominant-baseline="central">${label}</text></g>`,
      );
    }
    cursor += g.w + GAP;
  });

  // Collars, pinning the stack.
  for (const side of [1, -1]) {
    const x = side === 1 ? half + cursor : half - cursor - 7;
    parts.push(`<rect x="${x}" y="${midY - 13}" width="7" height="26" rx="2" fill="#6c757f"/>`);
  }

  // The bar's own weight, under the middle, because it is part of the total and
  // the single most common thing to forget.
  parts.push(
    `<text x="${half}" y="${MAX_PLATE_H + 20}" fill="currentColor" font-size="11" opacity="0.75"` +
    ` text-anchor="middle">${fmt(bar)} lb bar</text>`,
  );

  return (
    `<svg class="barbell" viewBox="0 0 ${W} ${H}" width="${Math.round(W * scale)}"` +
    ` preserveAspectRatio="xMidYMid meet" role="img"` +
    ` aria-label="${ariaLabel(perSide, bar)}">${parts.join('')}</svg>`
  );
}

function ariaLabel(perSide, bar) {
  if (!perSide.length) return `Just the ${fmt(bar)} pound bar`;
  return `${fmt(bar)} pound bar with ${perSide.map(fmt).join(' and ')} pounds on each side`;
}

/**
 * One dumbbell / plate / stack icon for the loads that are not a barbell, so
 * every exercise gets a picture rather than only the barbell lifts.
 */
export function loadGlyph(kind) {
  const svg = (inner, w = 64, h = 64) =>
    `<svg class="glyph" viewBox="0 0 ${w} ${h}" role="img" aria-hidden="true">${inner}</svg>`;
  switch (kind) {
    case 'db':
      return svg(
        '<rect x="26" y="29" width="12" height="6" rx="3" fill="#8a929c"/>' +
        '<rect x="14" y="18" width="10" height="28" rx="3" fill="#1f2430"/>' +
        '<rect x="40" y="18" width="10" height="28" rx="3" fill="#1f2430"/>',
      );
    case 'machine':
      return svg(
        '<rect x="20" y="12" width="24" height="8" rx="2" fill="#3c4a5a"/>' +
        '<rect x="20" y="22" width="24" height="8" rx="2" fill="#3c4a5a"/>' +
        '<rect x="20" y="32" width="24" height="8" rx="2" fill="#7d8794"/>' +
        '<rect x="20" y="42" width="24" height="8" rx="2" fill="#7d8794"/>' +
        '<circle cx="48" cy="26" r="4" fill="#e0b341"/>',
      );
    case 'bw':
      return svg(
        '<circle cx="32" cy="18" r="7" fill="#5a6676"/>' +
        '<rect x="28" y="27" width="8" height="18" rx="4" fill="#5a6676"/>' +
        '<rect x="13" y="29" width="16" height="6" rx="3" fill="#5a6676"/>' +
        '<rect x="35" y="29" width="16" height="6" rx="3" fill="#5a6676"/>',
      );
    case 'band':
      return svg(
        '<path d="M16 46 C 16 16, 48 16, 48 46" stroke="#7d8794" stroke-width="6" fill="none"' +
        ' stroke-linecap="round"/>',
      );
    case 'landmine':
      return svg(
        '<rect x="10" y="40" width="36" height="6" rx="3" fill="#8a929c"' +
        ' transform="rotate(-25 28 43)"/>' +
        '<rect x="40" y="16" width="11" height="26" rx="3" fill="#1f2430"/>',
      );
    default:
      return '';
  }
}
