import { addDays } from '../core/calendar';
import { coachAt } from '../game/coach';
import type { CoachChange } from '../game/fame';
import { findSchool } from '../core/schools';
import type { GameState } from '../game/state';
import { schoolFull, type EventLine } from './core';
import { esc } from './format';

/** 1枚の話に入れる学校の数 */
const PER_LINE = 2;

/** 4月1日に、名のある監督が替わったことを、マネージャーが話す言葉。s は4月1日のゲーム */
export function coachChangeLines(s: GameState, changes: readonly CoachChange[]): EventLine[] {
  const told = changes.map((c) => {
    const school = findSchool(c.schoolId)!;
    return {
      name: `<b>${esc(schoolFull(school.name))}</b>`, pref: esc(school.prefecture), place: c.place,
      before: esc(coachAt(s, c.schoolId, addDays(s.date, -1))!.name), after: esc(coachAt(s, c.schoolId, s.date)!.name),
    };
  });
  if (told.length === 1) {
    const [t] = told;
    return [
      [`監督、${t.name}（${t.pref}）の監督が変わったみたいですよ。`, 'SURPRISE'],
      [`名声度が全国${t.place}位だった${t.before}監督から、${t.after}監督に替わるそうです。`, 'NORMAL'],
    ];
  }
  const lines: EventLine[] = [[`監督、名声度が全国TOP100の監督が、${told.length}人変わったみたいですよ。`, 'SURPRISE']];
  for (let i = 0; i < told.length; i += PER_LINE) {
    lines.push([told.slice(i, i + PER_LINE).map((t) => `${t.name}（${t.pref}・${t.place}位）<br>　${t.before}監督 → ${t.after}監督`).join('<br>'), 'NORMAL']);
  }
  return lines;
}
