import { addDays } from '../core/calendar';
import { coachAt } from '../game/coach';
import type { CoachChange } from '../game/fame';
import { findSchool } from '../core/schools';
import type { SchoolEntry } from '../core/schools';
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
      name: `<b>${esc(schoolFull(school.name))}</b>`, pref: esc(school.prefecture),
      before: esc(coachAt(s, c.schoolId, addDays(s.date, -1))!.name), after: esc(coachAt(s, c.schoolId, s.date)!.name),
    };
  });
  if (told.length === 1) {
    const [t] = told;
    return [
      [`監督、${t.name}（${t.pref}）の監督が変わったみたいですよ。`, 'SURPRISE'],
      [`全国でも名の知れた${t.before}監督から、${t.after}監督に替わるそうです。`, 'NORMAL'],
    ];
  }
  const lines: EventLine[] = [[`監督、全国の名監督が、${told.length}人変わったみたいですよ。`, 'SURPRISE']];
  for (let i = 0; i < told.length; i += PER_LINE) {
    lines.push([told.slice(i, i + PER_LINE).map((t) => `${t.name}（${t.pref}）<br>　${t.before}監督 → ${t.after}監督`).join('<br>'), 'NORMAL']);
  }
  return lines;
}

/** 県外の学校から、練習試合の依頼が来たときの言葉 */
export function inviteLines(list: readonly SchoolEntry[]): EventLine[] {
  const names = list.map((x) => `<b>${esc(schoolFull(x.name))}</b>（${esc(x.prefecture)}）`).join('と、');
  return [
    [`監督、${names}から、<b>練習試合の依頼</b>が届きました！ 監督の評判を聞いて、ぜひうちと試合がしたいそうです。`, 'JOY'],
    ['今月のうちなら、いつでも来てくれるそうです。「練習試合を行う」の相手の、いちばん上に入れておきますね。', 'SMILE'],
  ];
}

/** 監督の評判を聞いて、県外から来た1年生がいる年の言葉 */
export function recruitLines(s: GameState): EventLine[] {
  const men = s.roster.filter((p) => p.grade === 1 && p.from);
  if (!men.length) return [];
  return [[`監督の評判を聞いて、県外から来てくれた子もいますよ。${men.map((p) => `${esc(p.from!)}の<b>${esc(p.name.family)}${esc(p.name.given)}</b>くん`).join('、')}です。楽しみですね！`, 'JOY']];
}
