import { NATION } from '../data/nations';
import { findSchool } from '../core/schools';
import type { FameRank } from './fame';
import { u18Number, u18Title, type NationalResult } from './national';

/** 日程ログに残す、国際大会の結果 */
export function nationText(r: NationalResult): string {
  const place = r.order.indexOf('JPN') + 1;
  const who = r.mine ? '日本代表の監督として' : '日本代表は';
  return `🌏 ${r.year}年 第${u18Number(r.year)}回 ${u18Title(r.year)}は、${NATION.get(r.order[0])!.name}が優勝しました。${who}${place === 1 ? '優勝' : `${place}位`}でした`;
}

/** 日程ログに残す、日本代表の監督の発表 */
export const coachText = ([id, points]: FameRank, ownId: string): string =>
  (id === ownId ? `🌏 名声度${points}ptで、日本代表の監督に選ばれました！` : `🌏 日本代表の監督は、${findSchool(id)?.name ?? ''}高校の監督（名声度${points}pt）に決まりました`);
