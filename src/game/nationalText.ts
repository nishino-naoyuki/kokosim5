import { NATION } from '../data/nations';
import { u18Number, u18Title, type NationalResult } from './national';

/** 日程ログに残す、国際大会の結果 */
export function nationText(r: NationalResult): string {
  const place = r.order.indexOf('JPN') + 1;
  const who = r.mine ? '日本代表の監督として' : '日本代表は';
  return `🌏 ${r.year}年 第${u18Number(r.year)}回 ${u18Title(r.year)}は、${NATION.get(r.order[0])!.name}が優勝しました。${who}${place === 1 ? '優勝' : `${place}位`}でした`;
}
