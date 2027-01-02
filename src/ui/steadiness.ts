/**
 * 学校の安定度。隠しの値なので、ふだんは画面に出さない。
 * 裏技：高校の詳細か監督就任の画面で、ランクの丸い印を続けて7回押すと出る。もう一度7回押すか、アプリを開き直すと消える。間が1秒あくと、数え直し
 */
import type { SchoolEntry } from '../core/schools';
import { registerActions, requestRender } from './core';

const KNOCKS = 7;
let knocks = 0;
let knockedAt = 0;
let shown = false;
/** 押したあとに、開いている高校の詳細を作り直す */
let reopen: ((id: string) => void) | null = null;
export function onSteadinessToggle(fn: (id: string) => void): void {
  reopen = fn;
}

/** ランクの丸い印。押せることは見た目に出さない */
export const crest = (rank: string, popupId = ''): string => `<b class="su-crest rk-${rank}" data-act="crest-knock" data-id="${popupId}">${rank}</b>`;

/** 裏技を使ったときだけ印の右に出す */
export const steadinessNote = (s: Pick<SchoolEntry, 'steadiness'>): string =>
  shown ? `<span class="su-steady">安定度<br><b class="st5">${'★'.repeat(s.steadiness)}<i>${'★'.repeat(5 - s.steadiness)}</i></b></span>` : '';

registerActions({
  'crest-knock': (el) => {
    const now = Date.now();
    knocks = now - knockedAt < 1000 ? knocks + 1 : 1;
    knockedAt = now;
    if (knocks < KNOCKS) return;
    knocks = 0;
    shown = !shown;
    if (el.dataset.id) reopen?.(el.dataset.id);
    else requestRender();
  },
});
