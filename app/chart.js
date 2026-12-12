// A line chart, drawn as SVG, for one lift over a block.
//
// Hand-rolled for the same reason the barbell is: no dependencies, works
// offline inside a WebView, and the numbers come straight from core/ so the
// picture cannot disagree with the log.
//
// Deliberately plain. This is read between sets or on the sofa, not presented:
// one line, the points marked, the records in text beside it. A chart you have
// to study is worse than the sentence it replaced.

const fmt = (n) => (n == null ? '—' : Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10));
const shortDate = (iso) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;

/**
 * `points` as core/analysis.exerciseProgress() produces them.
 * `field` is which number to plot — 'weight' or 'e1rm'.
 *
 * A point reached through a stand-in is drawn hollow, because it was converted
 * rather than measured and the chart should not hide that.
 */
export function lineChart(points, { field = 'weight', height = 170, label = 'lb' } = {}) {
  if (!points?.length) return '';

  const W = 320, H = height;
  const padL = 34, padR = 10, padT = 12, padB = 22;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const vals = points.map((p) => p[field]).filter((v) => v != null);
  if (!vals.length) return '';

  // Pad the range so a flat line does not sit on the floor of the chart.
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (lo === hi) { lo -= 5; hi += 5; }
  const span = hi - lo;
  lo = Math.max(0, lo - span * 0.15);
  hi = hi + span * 0.15;

  const x = (i) => padL + (points.length === 1 ? plotW / 2 : (i / (points.length - 1)) * plotW);
  const y = (v) => padT + plotH - ((v - lo) / (hi - lo)) * plotH;

  const parts = [];

  // Three gridlines and their values: enough to read a level, few enough to ignore.
  for (let g = 0; g <= 2; g++) {
    const v = lo + ((hi - lo) * g) / 2;
    const gy = y(v);
    parts.push(
      `<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${W - padR}" y2="${gy.toFixed(1)}"`
      + ` stroke="currentColor" stroke-width="1" opacity="0.12"/>`,
      `<text x="${padL - 5}" y="${(gy + 3.5).toFixed(1)}" fill="currentColor" opacity="0.55"`
      + ` font-size="9" text-anchor="end">${Math.round(v)}</text>`,
    );
  }

  const drawn = points.map((p, i) => ({ ...p, cx: x(i), cy: p[field] == null ? null : y(p[field]) }))
    .filter((p) => p.cy != null);

  if (drawn.length > 1) {
    parts.push(
      `<polyline fill="none" stroke="#4f9cf9" stroke-width="2.5" stroke-linejoin="round"`
      + ` stroke-linecap="round" points="${drawn.map((p) => `${p.cx.toFixed(1)},${p.cy.toFixed(1)}`).join(' ')}"/>`,
    );
  }

  for (const p of drawn) {
    parts.push(
      p.via
        // Converted from a stand-in: hollow, so an estimate never looks measured.
        ? `<circle cx="${p.cx.toFixed(1)}" cy="${p.cy.toFixed(1)}" r="4" fill="var(--panel)"`
          + ` stroke="#4f9cf9" stroke-width="2"><title>${shortDate(p.date)} · ${fmt(p[field])} ${label}`
          + ` · via ${p.via}</title></circle>`
        : `<circle cx="${p.cx.toFixed(1)}" cy="${p.cy.toFixed(1)}" r="3.5" fill="#4f9cf9">`
          + `<title>${shortDate(p.date)} · ${fmt(p[field])} ${label} × ${p.reps}</title></circle>`,
    );
  }

  // First and last dates only; a label under every point is unreadable at this size.
  parts.push(
    `<text x="${padL}" y="${H - 6}" fill="currentColor" opacity="0.55" font-size="9">${shortDate(points[0].date)}</text>`,
    `<text x="${W - padR}" y="${H - 6}" fill="currentColor" opacity="0.55" font-size="9"`
    + ` text-anchor="end">${shortDate(points[points.length - 1].date)}</text>`,
  );

  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img"`
    + ` aria-label="${points.length} sessions, ${fmt(vals[0])} to ${fmt(vals[vals.length - 1])} ${label}">`
    + parts.join('') + '</svg>';
}
