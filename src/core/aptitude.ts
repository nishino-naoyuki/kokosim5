import { hash32 } from './hash';
import type { Player, Position } from './types';

/** 守備適性：◎本職、○守れる、△苦手、×守れない */
export type AptitudeMark = '◎' | '○' | '△' | '×';

type SubArea = '一' | '二' | '三' | '遊' | '外';
const AREA: Record<SubArea, Position[]> = { 一: ['1B'], 二: ['2B'], 三: ['3B'], 遊: ['SS'], 外: ['LF', 'CF', 'RF'] };

/** 本職のほかに守れる位置。選手一覧・オーダー・おまかせ編成で同じものを使う */
function subAreas(p: Player): [SubArea, '○' | '△'][] {
  switch (p.position) {
    case 'P': return hash32(p.id) % 2 === 0 ? [['外', '△']] : [['一', '△']];
    case 'C': return [['一', '○'], ['外', '△']];
    case '1B': return [['三', '△'], ['外', '○']];
    case '2B': return [['遊', '○'], ['三', '△']];
    case 'SS': return [['二', '○'], ['三', '○']];
    case '3B': return [['一', '○'], ['二', '△']];
    default: return [['外', '○'], ['一', '△']];
  }
}

/** 「二○ 三○」の形 */
export const subPositions = (p: Player): string => subAreas(p).map(([a, m]) => a + m).join(' ');

export function aptitude(p: Player, pos: Position): AptitudeMark {
  // 指名打者は守らないので、だれでもよい
  if (p.position === pos || pos === 'DH') return '◎';
  return subAreas(p).find(([a]) => AREA[a].includes(pos))?.[1] ?? '×';
}
