/** 調子の5段階。数字は -5（絶不調）〜 +5（絶好調） */
export const condLabel = (c: number): string => (c >= 3 ? '絶好調' : c >= 1 ? '好調' : c === 0 ? '普通' : c >= -2 ? '不調' : '絶不調');
const condTone = (c: number): string => (c >= 3 ? 'c-top' : c >= 1 ? 'c-good' : c === 0 ? 'c-mid' : c >= -2 ? 'c-bad' : 'c-low');

/**
 * 調子のアイコン。矢印の向きは11段階（+5は真上、0は右、-5は真下）、色は5段階。
 * withLabel を付けると、右に言葉も出す
 */
export function condIcon(c: number, withLabel = false): string {
  const label = condLabel(c);
  const deg = -Math.max(-5, Math.min(5, c)) * 18;
  return `<span class="cond ${condTone(c)}" title="調子：${label}" role="img" aria-label="調子 ${label}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11"/><path transform="rotate(${deg} 12 12)" d="M4.6 9.9h7.2V5.6L20 12l-8.2 6.4v-4.3H4.6z"/></svg>${withLabel ? `<b>${label}</b>` : ''}</span>`;
}

/** 投手の残り体力の棒 */
export const stamBar = (pct: number): string =>
  `<span class="stam-bar ${pct < 40 ? 'low' : pct < 75 ? 'mid' : ''}" title="残り体力 ${pct}%"><i style="width:${Math.max(4, pct)}%"></i><b>${pct}%</b></span>`;
