/** 中断中の試合の案内 */
import type { SuspendInfo } from '../game/suspend';
import { esc } from './format';
import { schoolFull, shell } from './core';

/** 「5回表 2-3」。自校の得点が先 */
export const heldText = (h: SuspendInfo): string => `${h.inning}回${h.isBottom ? '裏' : '表'} ${h.mine}-${h.foe}`;

/** 中断中の試合があるのに、試合の画面を開いたとき */
export function renderHeldScreen(h: SuspendInfo): string {
  return shell('match', null, `<div class="fit"><div class="su-empty held-match"><i>⏸️</i><b>中断中の試合があります</b>
    <div class="cup-next"><small>${esc(h.title)}</small><b>${h.inning}回${h.isBottom ? '裏' : '表'} ${h.outs}死　自校 ${h.mine} - ${h.foe} 相手</b><span>相手：${esc(schoolFull(h.opponent))}</span></div>
    <button class="btn-playball" data-act="resume-match">⚾ 続きから再開 ▶</button>
    <button class="btn" data-act="abandon-ask">試合前に戻る</button><span>どちらかを選ぶまで、日程は進みません。</span></div></div>`);
}

const askHtml = (title: string, body: string, buttons: string): string => `<div class="modal-back"><div class="modal held-ask" role="dialog" aria-label="${title}"><div class="modal-head"><h2>${title}</h2></div>
  <p>${body}</p><div class="held-btns">${buttons}</div></div></div>`;
const where = (h: SuspendInfo): string => `${esc(h.title)}　${esc(schoolFull(h.opponent))}戦　<b>${heldText(h)}</b>`;

/** タイトルで「つづきから」を選んだとき */
export const continueHtml = (h: SuspendInfo): string => askHtml('試合の途中から再開しますか？', `${where(h)}<br><small>「いいえ」を選ぶと、この試合の途中の記録は消えて、試合前に戻ります。</small>`,
  '<button class="btn" data-act="abandon-match">いいえ</button><button class="btn primary" data-act="resume-match">はい</button>');

/** 中断中の試合の案内から、試合前に戻るとき */
export const abandonHtml = (h: SuspendInfo): string => askHtml('試合前に戻りますか？', `${where(h)}<br><small>この試合の途中の記録は消えて、元には戻せません。</small>`,
  '<button class="btn" data-act="close-modal">やめない</button><button class="btn danger" data-act="abandon-match">試合前に戻る</button>');
