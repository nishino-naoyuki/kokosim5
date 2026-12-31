/** 球種ごとの制球とキレの表 */
import './traitPanel.css';
import { pitchSkill, pitchTypesOf } from '../core/pitchTypes';
import type { Player } from '../core/types';
import { rank } from './format';

const cell = (v: number): string => `<td><span><span>${rank(v)}</span><span class="bar"><i style="width:${Math.round(v)}%"></i></span></span></td>`;
/** 直球のキレは、打者の手元での伸び。mark を渡すと、その球種の名前の横に印を付ける */
export const pitchTable = (p: Player, mark?: { type: string | null; text: string }): string => `<table class="pk"><thead><tr><th>持ち球</th><th>制球</th><th>キレ</th></tr></thead><tbody>${pitchTypesOf(p).map((t) => {
  const s = pitchSkill(p, t);
  return `<tr><th>${t}${mark?.type === t ? `<small>${mark.text}</small>` : ''}</th>${cell(s.control)}${cell(s.sharp)}</tr>`;
}).join('')}</tbody></table>`;
