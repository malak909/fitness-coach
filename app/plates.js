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

// ------------------------------------------------- the plate calculator's picture
//
// barbellSvg() above draws the bar a workout card asks for. This draws whatever
// the calculator is set to — a barbell, a hex bar or a leg press sled — at a
// fixed width, so the picture does not jump about as the weight is typed, and
// in the accent colour so the plates read on the dark theme as well as the
// light one. Plates are seen edge-on, heaviest nearest the middle, mirrored.

// Height and thickness by rank: 0 is the full-size plate.
const RANK_H = [1.00, 0.86, 0.72, 0.54, 0.42, 0.32];
const RANK_W = [20, 18, 17, 15, 14, 13];
const RANKS = {
  lb: { 45: 0, 35: 1, 25: 2, 10: 3, 5: 4, 2.5: 5 },
  kg: { 25: 0, 20: 0, 15: 1, 10: 2, 5: 3, 2.5: 4, 1.25: 5 },
};
const rankOf = (weight, unit) => {
  const r = (RANKS[unit] ?? RANKS.lb)[weight];
  if (r != null) return r;
  // A plate this gym has that the table does not: place it by size.
  const big = unit === 'kg' ? 20 : 45;
  return Math.max(0, Math.min(5, Math.round((1 - Math.min(1, weight / big)) * 5)));
};

const C_BAR = '#8a929c';
const C_DARK = '#6c757f';
const C_INK = '#06203d';

/**
 * kind     'barbell' | 'hex' | 'legpress'
 * perSide  plates on ONE side, heaviest first — from core/platecalc.mjs
 * unit     'lb' | 'kg' (decides how big each plate is drawn)
 * caption  the line under the picture ("45 lb bar")
 * label    what a screen reader says instead of the picture
 */
export function loadedSvg({ kind = 'barbell', perSide = [], unit = 'lb', caption = '', label = '' } = {}) {
  const W = 340, H = 150, PAD = 6, midY = 62, MAX_H = 112;
  const GAP = 2, COLLAR = 5, END = 7, S_MIN = 96, S_MAX = 134;

  const stack = perSide.map((w) => { const r = rankOf(w, unit); return { w, h: RANK_H[r] * MAX_H, t: RANK_W[r] }; });
  const needed = stack.reduce((a, p) => a + p.t + GAP, 0);
  const room = S_MAX - COLLAR - END - 3;
  const f = needed > room ? room / needed : 1;           // many plates: thinner, same sleeve
  const sleeve = Math.min(S_MAX, Math.max(S_MIN, needed * f + COLLAR + END + 3));
  const xl = PAD + sleeve, xr = W - PAD - sleeve;        // where each sleeve meets the middle
  const n = (v) => Math.round(v * 100) / 100;
  const parts = [];
  const rect = (x, y, w, h, rx, fill, extra = '') =>
    `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${rx}" fill="${fill}"${extra}/>`;

  if (kind === 'hex') {
    // Seen from above: you stand inside the frame, a handle at each hand.
    const d = Math.min(28, (xr - xl) * 0.28), hh = 38;
    parts.push(rect(PAD, midY - 4, xl - PAD, 8, 4, C_BAR), rect(xr, midY - 4, W - PAD - xr, 8, 4, C_BAR));
    parts.push(
      `<polygon points="${n(xl)},${midY} ${n(xl + d)},${midY - hh} ${n(xr - d)},${midY - hh} ${n(xr)},${midY} `
      + `${n(xr - d)},${midY + hh} ${n(xl + d)},${midY + hh}" fill="none" stroke="${C_BAR}" stroke-width="7" stroke-linejoin="round"/>`,
    );
    for (const x of [xl + d + 8, xr - d - 8]) {
      parts.push(`<line x1="${n(x)}" y1="${midY - 15}" x2="${n(x)}" y2="${midY + 15}" stroke="${C_DARK}" stroke-width="6" stroke-linecap="round"/>`);
    }
  } else if (kind === 'legpress') {
    // The sled, with a peg each side. Its own weight is not part of the number.
    parts.push(rect(PAD, midY - 4, xl - PAD + 4, 8, 4, C_BAR), rect(xr - 4, midY - 4, W - PAD - xr + 4, 8, 4, C_BAR));
    parts.push(rect(xl, midY - 36, xr - xl, 72, 10, 'var(--panel-2)', ` stroke="${C_BAR}" stroke-width="3"`));
    for (const dy of [-14, 0, 14]) {
      parts.push(`<line x1="${n(xl + 14)}" y1="${midY + dy}" x2="${n(xr - 14)}" y2="${midY + dy}" stroke="${C_DARK}" stroke-width="3" stroke-linecap="round" opacity=".7"/>`);
    }
  } else {
    parts.push(rect(PAD, midY - 4, W - PAD * 2, 8, 4, C_BAR));
    for (let i = -2; i <= 2; i++) parts.push(rect(W / 2 + i * 7 - 1, midY - 6, 2, 12, 0, C_DARK));
  }

  // Where the sleeve begins.
  parts.push(rect(xl - 3, midY - 11, 6, 22, 2, C_DARK), rect(xr - 3, midY - 11, 6, 22, 2, C_DARK));

  let cursor = 3;
  for (const p of stack) {
    const t = p.t * f;
    const text = String(p.w);
    const upright = text.length >= 3;                    // "2.5" runs up the plate, "45" across it
    const fits = upright ? t >= 11 : t >= 14;
    for (const side of [1, -1]) {
      const x = side === 1 ? xr + cursor : xl - cursor - t;
      const cx = n(x + t / 2);
      parts.push(rect(x, midY - p.h / 2, t, p.h, 2.5, 'var(--accent)', ' stroke="rgba(6,32,61,.4)" stroke-width=".75"'));
      if (fits) {
        parts.push(
          `<text x="${cx}" y="${midY}" fill="${C_INK}" font-size="${upright ? 10 : 11}" font-weight="700" text-anchor="middle"`
          + ` dominant-baseline="central"${upright ? ` transform="rotate(-90 ${cx} ${midY})"` : ''}>${text}</text>`,
        );
      }
    }
    cursor += t + GAP * f;
  }
  // Collars, pinning each stack.
  if (stack.length) {
    parts.push(rect(xr + cursor, midY - 10, COLLAR, 20, 2, C_DARK), rect(xl - cursor - COLLAR, midY - 10, COLLAR, 20, 2, C_DARK));
  }

  if (caption) {
    parts.push(`<text x="${W / 2}" y="${H - 8}" fill="currentColor" font-size="12.5" text-anchor="middle">${escapeXml(caption)}</text>`);
  }

  return `<svg class="calc-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img"`
    + ` aria-label="${escapeXml(label || caption)}">${parts.join('')}</svg>`;
}

function escapeXml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}
