import { NATION } from '../data/nations';
import { findSchool } from '../core/schools';
import { dateKey, type GameDate } from '../core/calendar';
import type { CoachChange, FameRank } from './fame';
import { u18Number, u18Title, type NationalResult } from './national';

/** 日程ログに残す、国際大会の結果 */
export function nationText(r: NationalResult): string {
  const place = r.order.indexOf('JPN') + 1;
  const who = r.mine ? '日本代表の監督として' : '日本代表は';
  return `🌏 ${r.year}年 第${u18Number(r.year)}回 ${u18Title(r.year)}は、${NATION.get(r.order[0])!.name}が優勝しました。${who}${place === 1 ? '優勝' : `${place}位`}でした`;
}

/** 日程ログに残す、日本代表の監督の発表。name は監督の名前 */
export const coachText = ([id, points]: FameRank, ownId: string, name = ''): string =>
  (id === ownId ? `🌏 名声度${points}ptで、日本代表の監督に選ばれました！` : `🌏 日本代表の監督は、${findSchool(id)?.name ?? ''}高校の${name}監督（名声度${points}pt）に決まりました`);

/** 日程ログに残す、監督の交代 */
export const changeText = ({ schoolId, place }: CoachChange, before: string, after: string, d: GameDate): string =>
  `🔁 ${dateKey(d)} ${findSchool(schoolId)?.name ?? ''}高校の監督が、${before}監督（名声度${place}位）から${after}監督に替わりました`;
