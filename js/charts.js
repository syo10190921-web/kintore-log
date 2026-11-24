// 依存なしのSVGチャート（線・点・棒）。ホバー/タップでツールチップ。
import { numDate, fmtMD, esc } from './util.js';

const REG = new Map();
let seq = 0;

function niceTicks(min, max, count = 4) {
  if (min === max) { min -= 1; max += 1; }
  const span = max - min;
  const step0 = span / count;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= step0) || step0;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 1000) / 1000);
  return { lo, hi, ticks };
}

/**
 * series: [{ name, color, type:'line'|'dots'|'bar', points:[{x:dateNum, y, tip?}] }]
 * opts: { height, xMin, xMax, yFmt, zero, legend }
 */
export function chart(series, opts = {}) {
  const id = `c${++seq}`;
  const W = 340, H = opts.height || 170, L = 36, R = 8, T = 10, B = 22;
  const all = series.flatMap(s => s.points);
  if (!all.length) return `<div class="empty">データがありません</div>`;
  let xMin = opts.xMin ?? Math.min(...all.map(p => p.x)), xMax = opts.xMax ?? Math.max(...all.map(p => p.x));
  if (xMin === xMax) { xMin -= 3; xMax += 3; }
  const hasBar = series.some(s => s.type === 'bar');
  let yMin = Math.min(...all.map(p => p.y)), yMax = Math.max(...all.map(p => p.y));
  if (hasBar || opts.zero) yMin = Math.min(0, yMin);
  if (opts.yExtra != null) { yMin = Math.min(yMin, opts.yExtra); yMax = Math.max(yMax, opts.yExtra); }
  const pad = (yMax - yMin) * 0.08 || 1;
  const { lo, hi, ticks } = niceTicks(hasBar || opts.zero ? yMin : yMin - pad, yMax + (hasBar ? 0 : pad));
  const px = (x) => L + (x - xMin) / (xMax - xMin) * (W - L - R);
  const py = (y) => T + (1 - (y - lo) / (hi - lo)) * (H - T - B);
  const yFmt = opts.yFmt || ((v) => String(v));
  let g = `<g class="grid">${ticks.map(t => `<line x1="${L}" x2="${W - R}" y1="${py(t)}" y2="${py(t)}"/>`).join('')}</g>`;
  g += `<g class="axis">${ticks.map(t => `<text x="${L - 4}" y="${py(t) + 3}" text-anchor="end">${esc(yFmt(t))}</text>`).join('')}`;
  const xt = [xMin, Math.round((xMin + xMax) / 2), xMax];
  g += xt.map((x, i) => `<text x="${px(x)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === 2 ? 'end' : 'middle'}">${fmtMD(numDate(x))}</text>`).join('') + '</g>';
  const nBars = Math.max(1, ...series.filter(s => s.type === 'bar').map(s => s.points.length));
  const span = xMax - xMin;
  const bw = Math.max(2, Math.min(14, (W - L - R) / Math.max(span, nBars) * 0.7));
  for (const s of series) {
    const pts = [...s.points].sort((a, b) => a.x - b.x);
    if (s.type === 'bar') {
      g += pts.map(p => { const y0 = py(Math.max(lo, 0)), y1 = py(p.y); const h = Math.max(1, y0 - y1); return `<rect x="${px(p.x) - bw / 2}" y="${y0 - h}" width="${bw}" height="${h}" rx="${Math.min(3, bw / 2)}" fill="${s.color}"/>`; }).join('');
    } else if (s.type === 'line') {
      if (pts.length > 1) g += `<polyline fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${pts.map(p => `${px(p.x).toFixed(1)},${py(p.y).toFixed(1)}`).join(' ')}"/>`;
      if (s.dots !== false) g += pts.map(p => `<circle cx="${px(p.x)}" cy="${py(p.y)}" r="2.6" fill="${s.color}" stroke="var(--surface)" stroke-width="1"/>`).join('');
    } else {
      g += pts.map(p => `<circle cx="${px(p.x)}" cy="${py(p.y)}" r="3.4" fill="${s.color}" stroke="var(--surface)" stroke-width="1.5"/>`).join('');
    }
  }
  if (opts.refLine != null && opts.refLine >= lo && opts.refLine <= hi) {
    g += `<line x1="${L}" x2="${W - R}" y1="${py(opts.refLine)}" y2="${py(opts.refLine)}" stroke="var(--muted)" stroke-dasharray="4 4"/><text x="${W - R}" y="${py(opts.refLine) - 4}" text-anchor="end" font-size="10" fill="var(--muted)">${esc(opts.refLabel || '')}</text>`;
  }
  // ホバー用データ（x ごとにまとめる）
  const byX = new Map();
  for (const s of series) for (const p of s.points) {
    if (!byX.has(p.x)) byX.set(p.x, []);
    byX.get(p.x).push(`${s.name ? esc(s.name) + '：' : ''}${esc(p.tip ?? yFmt(p.y))}`);
  }
  const xs = [...byX.keys()].sort((a, b) => a - b);
  REG.set(id, { xs, byX, px, W, H });
  const legend = opts.legend !== false && series.length > 1
    ? `<div class="legend">${series.map(s => `<span><i class="${s.type === 'dots' ? 'dot' : ''}" style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>` : '';
  return `<div class="chart" data-chart="${id}">${legend}<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.label || 'グラフ')}">${g}<line class="xh" x1="0" x2="0" y1="${T}" y2="${H - B}" stroke="var(--text-2)" stroke-width="1" opacity="0"/><rect x="${L}" y="0" width="${W - L - R}" height="${H}" fill="transparent" data-hit="${id}"/></svg><div class="tip" hidden></div></div>`;
}

function show(evt) {
  const hit = evt.target.closest?.('[data-hit]');
  if (!hit) return;
  const id = hit.dataset.hit, d = REG.get(id);
  if (!d || !d.xs.length) return;
  const wrap = hit.closest('.chart'), svg = wrap.querySelector('svg');
  const r = svg.getBoundingClientRect();
  const sx = (evt.clientX - r.left) / r.width * d.W;
  let best = d.xs[0], bd = Infinity;
  for (const x of d.xs) { const dd = Math.abs(d.px(x) - sx); if (dd < bd) { bd = dd; best = x; } }
  const cx = d.px(best);
  const xh = svg.querySelector('.xh');
  xh.setAttribute('x1', cx); xh.setAttribute('x2', cx); xh.setAttribute('opacity', '0.5');
  const tip = wrap.querySelector('.tip');
  tip.hidden = false;
  tip.innerHTML = `<b>${fmtMD(numDate(best))}</b><br>${d.byX.get(best).join('<br>')}`;
  const left = cx / d.W * r.width;
  tip.style.left = Math.min(Math.max(left, 70), r.width - 70) + 'px';
  tip.style.top = (svg.offsetTop + 6) + 'px';
}
function hide(evt) {
  const hit = evt.target.closest?.('[data-hit]');
  if (!hit) return;
  const wrap = hit.closest('.chart');
  wrap.querySelector('.tip').hidden = true;
  wrap.querySelector('.xh').setAttribute('opacity', '0');
}
export function installChartHandlers(root = document) {
  root.addEventListener('pointermove', show);
  root.addEventListener('pointerdown', show);
  root.addEventListener('pointerleave', hide, true);
}
export function resetCharts() { REG.clear(); }
