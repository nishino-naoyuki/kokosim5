import { toUtc } from '../core/calendar';
import { nationalCup, nationalHold, u18Title } from '../game/national';
import type { GameState } from '../game/state';
import { schoolFull, type EventLine } from './core';
import { esc } from './format';

/** 日本代表の行事の日に、マネージャーが話す言葉 */
export const NATIONAL_EVENT_TEXT: Record<string, (d: { year: number }) => EventLine[]> = {
  NATIONAL_OFFER: (d) => [
    ['監督、たいへんです！ <b>日本代表の監督</b>をお願いしたい、という連絡が来ました！', 'SURPRISE'],
    [`全国制覇の手腕を見こんで、<b>${u18Title(d.year)}</b>の指揮をとってほしいそうです。`, 'JOY'],
  ],
  NATIONAL_PICK: (d) => [[`監督、いよいよ日本代表の選考です。<b>${u18Title(d.year)}</b>を戦う20人を選びましょう！`, 'SERIOUS']],
};

/** 代表の話で日程が止まったときの言葉（行事の言葉は別に出る）。代表と関係なく止まったなら null */
export function nationalAdvanceLines(s: GameState, matchStop: boolean, event?: string): EventLine[] | null {
  if (event?.startsWith('NATIONAL_') && nationalHold(s)) return [];
  const next = matchStop && s.national?.status === 'PICKED' ? nationalCup(s)?.next : null;
  if (!next) return null;
  const days = Math.round((toUtc(next.date) - toUtc(s.date)) / 86_400_000);
  if (days > 1) return null;
  const foe = next.opponent ? `相手は<b>${esc(schoolFull(next.opponent.name))}</b>です。` : '';
  return [[days <= 0 ? `監督、今日は日本代表の<b>${next.name}</b>です！ ${foe}` : `監督、明日は日本代表の<b>${next.name}</b>です。${foe}先発投手を確かめておきましょう。`, 'SERIOUS']];
}
