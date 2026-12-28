import { RETIRE_X, VERDICTS, judgeGrowth, metricLabel, metricValue, metricsFor, standardCurve, typeHint, type CurveMetric } from '../core/growthCurve';
import type { Player } from '../core/types';
import { growthHistory } from '../game/growth';
import { game } from '../game/state';
import { registerActions } from './core';
import { growthLabel } from './format';

/** 選手詳細の「成長」。実際の動きと、同じ成長タイプの標準を重ねる */
let metric: CurveMetric = 'OVERALL';

/** 育て始めてからの伸びの評価（総合力） */
export function judgeNow(p: Player) {
  const { points, from } = growthHistory(game(), p);
  return judgeGrowth(p, points[from], points[points.length - 1]);
}

const W = 360;
const H = 104;
const PAD = { l: 24, r: 34, t: 6, b: 16 };
/** 入学からの月数を「2年6月」にする */
const monthText = (x: number): string => {
  const m = Math.floor(x + 0.001);
  return `${Math.floor(m / 12) + 1}年${((m + 3) % 12) + 1}月`;
};

function chart(p: Player, m: CurveMetric): string {
  const { points, from } = growthHistory(game(), p);
  const real = points.map((q) => ({ x: q.x, y: metricValue(p, q.v, m) }));
  const std = standardCurve(p, points[from], m);
  const all = [...real, ...std].map((q) => q.y);
  const lo = Math.max(0, Math.floor((Math.min(...all) - 2) / 5) * 5);
  const hi = Math.max(lo + 15, Math.min(100, Math.ceil((Math.max(...all) + 2) / 5) * 5));
  const px = (x: number) => +(PAD.l + (x / RETIRE_X) * (W - PAD.l - PAD.r)).toFixed(1);
  const py = (y: number) => +(H - PAD.b - ((y - lo) / (hi - lo)) * (H - PAD.t - PAD.b)).toFixed(1);
  const path = (line: { x: number; y: number }[]) => line.map((q, i) => `${i ? 'L' : 'M'}${px(q.x)} ${py(q.y)}`).join('');
  const step = hi - lo > 40 ? 20 : hi - lo > 15 ? 10 : 5;
  const ticks = Array.from({ length: Math.floor(hi / step) - Math.ceil(lo / step) + 1 }, (_, i) => (Math.ceil(lo / step) + i) * step);
  const now = real[real.length - 1];
  const took = real[from];
  return `<svg class="gc-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${metricLabel(m)}の成長曲線。${monthText(real[0].x)} ${real[0].y.toFixed(1)}、今 ${now.y.toFixed(1)}">
    ${ticks.map((t) => `<path d="M${PAD.l} ${py(t)}H${W - PAD.r}" stroke="#e2e8f0"/><text x="${PAD.l - 5}" y="${py(t) + 4}" text-anchor="end">${t}</text>`).join('')}
    ${[1, 2, 3].map((g) => `${g > 1 ? `<path d="M${px((g - 1) * 12)} ${PAD.t}V${H - PAD.b}" stroke="#cbd5e1"/>` : ''}<text x="${(px((g - 1) * 12) + px(Math.min(RETIRE_X, g * 12))) / 2}" y="${H - 4}" text-anchor="middle">${g}年生</text>`).join('')}
    ${from > 0 ? `<path d="M${px(took.x)} ${PAD.t}V${H - PAD.b}" stroke="#b45309" stroke-dasharray="2 3"/><text x="${px(took.x) - 4}" y="${PAD.t + 10}" text-anchor="end">就任</text>` : ''}
    <path d="${path(std)}" fill="none" stroke="#64748b" stroke-width="2" stroke-dasharray="6 4"/>
    <path d="${path(real)}" fill="none" stroke="#2563eb" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${px(now.x)}" cy="${py(now.y)}" r="5" fill="#2563eb" stroke="#fff" stroke-width="2"/>
    <text class="val" x="${px(now.x) + 8}" y="${py(now.y) + (real.length > 1 && now.y >= std[0].y ? -6 : 16)}">${now.y.toFixed(1)}</text>
    ${real.map((q, i) => `<rect class="hit" x="${px(q.x) - 7}" y="0" width="14" height="${H}" data-act="gc-point" data-text="${i === real.length - 1 ? '今' : monthText(q.x)}　${q.y.toFixed(1)}"><title>${i === real.length - 1 ? '今' : monthText(q.x)} ${q.y.toFixed(1)}</title></rect>`).join('')}
  </svg>`;
}

function inner(p: Player): string {
  const list = metricsFor(p);
  const m = list.includes(metric) ? metric : 'OVERALL';
  const { points, from } = growthHistory(game(), p);
  const j = judgeGrowth(p, points[from], points[points.length - 1], m);
  const v = VERDICTS[j.verdict];
  return `<div class="gc-top"><select aria-label="見る能力" data-gc="${p.id}">${list.map((k) => `<option value="${k}" ${k === m ? 'selected' : ''}>${metricLabel(k)}</option>`).join('')}</select>
      <span class="badge ${v.cls}">${v.label}</span><span>${from ? '就任から' : '入部から'} <b>+${j.gain.toFixed(1)}</b><br>標準は +${j.standard.toFixed(1)}</span></div>
    <p class="gc-key"><i></i>実際<i class="std"></i>${growthLabel(p)}の標準<b class="gc-read">${typeHint(p)}</b></p>
    ${chart(p, m)}`;
}

export const growthHtml = (p: Player): string => `<div class="pd-grow">${inner(p)}</div>`;

document.addEventListener('change', (ev) => {
  const el = (ev.target as HTMLElement).closest<HTMLSelectElement>('[data-gc]');
  const p = el && game().roster.find((x) => x.id === el.dataset.gc);
  if (!el || !p) return;
  metric = el.value as CurveMetric;
  el.closest('.pd-grow')!.innerHTML = inner(p);
});

registerActions({
  'gc-point': (el) => {
    el.closest('.pd-grow')!.querySelector('.gc-read')!.textContent = el.dataset.text!;
  },
});
