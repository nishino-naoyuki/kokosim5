import type { TeamUniform } from '../core/types';
import type { PlayerStyleOptions } from './matchPlayers';

const num = (hex: string): number => parseInt(hex.replace('#', ''), 16) || 0;

/** 学校のユニフォームを、3Dの選手に着せる設定へ変える。試合・練習で共通 */
export function playerStyle(u: TeamUniform): PlayerStyleOptions {
  return {
    capColor: num(u.capColor),
    visorColor: num(u.capBrimColor ?? u.capColor),
    helmetColor: num(u.helmetColor ?? u.capColor),
    shirtColor: num(u.shirtColor),
    pantsColor: num(u.pantsColor),
    undershirtColor: num(u.underShirtColor),
    accentColor: num(u.accentLineColor ?? u.capColor),
    uniformPattern: u.style ?? 'NORMAL',
    socksColor: num(u.socksBaseColor ?? u.underShirtColor),
    socksLine: { type: u.socksType ?? 'PLAIN', color: u.socksLineColor ?? '#fbfbfd', trim: u.socksTrimColor },
  };
}
