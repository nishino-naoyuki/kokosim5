import { addDays, dateKey } from '../core/calendar';
import type { Gift } from './happenings/types';
import { ownCups, type Qualifier } from './qualifier';
import { isPreOnly } from './season';
import type { GameState } from './state';

/** 商店街からの寄付。終わった大会の、実際の順位だけで決める。同じ大会では1度だけ */

/** 県の大会での順位 → 金額 */
const PREF: readonly (readonly [place: number, amount: number])[] = [[1, 250_000], [2, 150_000], [4, 100_000], [8, 50_000]];
const NATIONAL: readonly (readonly [place: number, amount: number])[] = [[1, 1_000_000], [2, 500_000], [4, 300_000], [8, 200_000]];
const SUMMER_RATE = 1.5;
export const ENTRY_GIFT = { KOSHIEN: 600_000, SENBATSU: 500_000 } as const;
const amountOf = (table: typeof PREF, place: number): number => table.find(([p]) => place <= p)?.[1] ?? 0;

/** 終わった大会の順位（1・2・4・8・16…）。負けた回の、残っていた校数で数える。まだ終わっていないか、県大会に届かなければ null */
export function placeOf(cup: Qualifier): number | null {
  if (cup.next || cup.status === 'ALIVE' || cup.status === 'WAIT') return null;
  if (cup.stageId === 'PRE' || cup.stageId === 'REV') return null;
  if (cup.stageId === 'THIRD' || cup.stageId === 'DECIDER') return 4;
  const last = cup.path.filter((m) => m.score).at(-1);
  if (!last) return null;
  return last.score!.won && last.round === cup.sim.bracket.rounds - 1 ? 1 : last.score!.won ? null : 2 ** (cup.sim.bracket.rounds - last.round);
}

function giftOf(s: GameState, cup: Qualifier): Omit<Gift, 'date'> | null {
  const key = `${cup.year}/${cup.kind}`;
  const place = placeOf(cup);
  if (place === null) return null;
  const base = { key, title: cup.title, place };
  if (cup.kind === 'SUMMER') {
    return place === 1 ? { ...base, kind: 'KOSHIEN_ENTRY', amount: ENTRY_GIFT.KOSHIEN } : { ...base, kind: 'PREF', amount: amountOf(PREF, place) * SUMMER_RATE };
  }
  if (cup.kind === 'KOSHIEN' || cup.kind === 'SENBATSU' || cup.kind === 'JINGU') return { ...base, kind: 'NATIONAL', amount: amountOf(NATIONAL, place) * (cup.kind === 'JINGU' ? 0.5 : 1) };
  // 北海道と東京は、支部などの予選のあとの本大会を「県大会」と見る
  const pref = s.school.prefecture;
  const whole = cup.kind === 'SPRING' || cup.kind === 'AUTUMN' ? !isPreOnly(cup.kind, pref) : cup.kind === 'SPRING_AREA' ? isPreOnly('SPRING', pref) : cup.kind === 'AUTUMN_AREA' && isPreOnly('AUTUMN', pref);
  return whole ? { ...base, kind: 'PREF', amount: amountOf(PREF, place) } : null;
}

const KEPT = 24;
/** 終わった大会から、まだ決めていない寄付を決める。届くのは3日後 */
export function planGifts(s: GameState, first = false): void {
  const h = s.happen;
  if (!h) return;
  const add = (key: string, gift: Omit<Gift, 'date' | 'key'> | null) => {
    if (h.given.includes(key)) return;
    h.given.push(key);
    if (gift?.amount && !first) h.gifts.push({ ...gift, key, date: dateKey(addDays(s.date, 3)) });
  };
  for (const cup of ownCups(s)) {
    const gift = giftOf(s, cup);
    if (gift) add(gift.key, gift);
    else if (placeOf(cup) !== null || cup.status === 'OUT') add(`${cup.year}/${cup.kind}`, null);
  }
  const spring = s.season?.senbatsu;
  if (spring?.own) add(`${spring.year}/SENBATSU_ENTRY`, { kind: 'SENBATSU_ENTRY', title: '春のセンバツ', place: 0, amount: ENTRY_GIFT.SENBATSU });
  if (h.given.length > KEPT) h.given = h.given.slice(-KEPT);
}
