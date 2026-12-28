import { aptitude } from './aptitude';
import { overall, POS_ALL, type LineupSlot } from './lineup';
import type { Player } from './types';

/** 公式戦でベンチに入れる人数 */
export const BENCH_SIZE = 20;
/** 20人のうち、投手に使う人数（先発を含む） */
const PITCHERS = 5;

/** 監督まかせのベンチ入り。スタメン・投手5人・控え捕手・内野と外野の控えを確保し、残りは力の順（最後の夏の3年生を少し優先） */
export function chooseBench(roster: readonly Player[], starters: readonly LineupSlot[], size = BENCH_SIZE): string[] {
  const ids = new Set(starters.map((l) => l.playerId));
  const worth = (p: Player) => overall(p) + p.grade * 1.5 - (p.injury ? 40 : 0);
  const rest = roster.filter((p) => !ids.has(p.id)).sort((a, b) => worth(b) - worth(a));
  const add = (n: number, fits: (p: Player) => boolean) => {
    for (const p of rest) {
      if (n <= 0 || ids.size >= size) return;
      if (ids.has(p.id) || !fits(p)) continue;
      ids.add(p.id);
      n--;
    }
  };
  const covers = (list: readonly string[]) => (p: Player) => p.position !== 'P' && list.some((pos) => ['◎', '○'].includes(aptitude(p, pos as Player['position'])));
  // 投手は、他校どうしの試合で投げる5人（力の順）と同じ顔ぶれにする
  const arms = rest.filter((p) => p.position === 'P' && !p.injury).sort((a, b) => overall(b) - overall(a));
  for (const p of arms.slice(0, PITCHERS - 1)) if (ids.size < size) ids.add(p.id);
  add(1, (p) => p.position === 'C');
  add(3, covers(['1B', '2B', '3B', 'SS']));
  add(2, covers(['LF', 'CF', 'RF']));
  add(size, () => true);
  return roster.filter((p) => ids.has(p.id)).map((p) => p.id);
}

/** ベンチ入りの背番号。スタメンは守備位置の番号（投手1〜右翼手9）、10番からは控えの投手・捕手・野手の順 */
export function numberBench(roster: readonly Player[], starters: readonly LineupSlot[], ids: readonly string[]): Record<string, number> {
  const jersey: Record<string, number> = {};
  for (const l of starters) if (l.pos !== 'DH' && ids.includes(l.playerId)) jersey[l.playerId] = POS_ALL.indexOf(l.pos) + 1;
  const taken = new Set(Object.values(jersey));
  const men = roster.filter((p) => ids.includes(p.id) && !jersey[p.id]);
  const order = (p: Player) => (p.position === 'P' ? 0 : p.position === 'C' ? 1 : 2);
  men.sort((a, b) => order(a) - order(b) || b.grade - a.grade || overall(b) - overall(a));
  let n = 1;
  // 1〜9番は、その位置のスタメンがいないときだけ控えに回す
  const free = () => {
    n = Math.max(n, 10);
    while (taken.has(n)) n++;
    return n;
  };
  for (const p of men) {
    jersey[p.id] = free();
    taken.add(jersey[p.id]);
  }
  for (const p of men.slice().reverse()) {
    if (jersey[p.id] <= BENCH_SIZE) continue;
    const gap = Array.from({ length: BENCH_SIZE }, (_, i) => i + 1).find((x) => !taken.has(x));
    if (!gap) break;
    taken.delete(jersey[p.id]);
    taken.add((jersey[p.id] = gap));
  }
  return jersey;
}
