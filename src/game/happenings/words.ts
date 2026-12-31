import { hash32 } from '../../core/hash';
import { Rng } from '../../core/rng';
import type { Player } from '../../core/types';
import type { Alumnus } from '../alumni';
import { fill } from '../wordPool';

/**
 * できごとの文。型に入る言葉は2通り。
 * {food} … wordPool.ts の言葉の蔵　[朝の|昼の|夜の] … その文だけの言いかえ
 * %A＝「2年の«山田翔太»」 %a＝「«山田»」（2人目は B・b、3人目は C・c）　%O＝「«高木修»さん」 %o＝「«高木»さん」
 */
export function expand(text: string): string[] {
  const m = /\[([^\]]+)\]/.exec(text);
  return m ? m[1].split('|').flatMap((w) => expand(text.replace(m[0], w))) : fill(text);
}

const pools = new Map<string, readonly string[]>();
/** 言葉を並べ替えて、同じ型が続かないように、型ごとに1つずつ取り出した列 */
export function linesOf(lines: readonly string[], seed: string): readonly string[] {
  const key = `${seed}/${hash32(lines.join('/'))}`;
  let out = pools.get(key);
  if (!out) {
    const rng = new Rng(`${key}/lines`);
    const frames = rng.shuffle(lines.map((l) => rng.shuffle(expand(l))));
    const list: string[] = [];
    for (let i = 0; frames.some((f) => i < f.length); i++) for (const f of frames) if (i < f.length) list.push(f[i]);
    if (pools.size > 120) pools.clear();
    pools.set(key, (out = list));
  }
  return out;
}

export const nameOf = (p: Pick<Player, 'name'>): string => `${p.name.family}${p.name.given}`;
/** 名前を入れる */
export function named(text: string, who: readonly Player[], ob?: Alumnus): string {
  return text
    .replace(/%([A-C])/g, (_, c: string) => { const p = who[c.charCodeAt(0) - 65]; return p ? `${p.grade}年の«${nameOf(p)}»` : '部員'; })
    .replace(/%([a-c])/g, (_, c: string) => { const p = who[c.charCodeAt(0) - 97]; return p ? `«${p.name.family}»` : '部員'; })
    .replace(/%O/g, ob ? `«${ob.family}${ob.given}»さん` : 'OB')
    .replace(/%o/g, ob ? `«${ob.family}»さん` : 'OB');
}
