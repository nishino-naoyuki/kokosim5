import { expect, it } from 'vitest';
import { bigOf } from '../src/game/guideBig';
import { levelOf } from '../src/game/guideWords';
import { schoolsOf } from '../src/core/schools';
import { createNewGame } from '../src/game/state';

type Man = Parameters<typeof levelOf>[0];
const base = createNewGame(schoolsOf('鳥取県')[0], null, 'guide-big').roster.find((p) => p.position !== 'P')!;
/** 能力をすべて v にした野手 */
const man = (id: string, v: number): { player: Man } => ({ player: { ...base, id, abilities: Object.fromEntries(Object.keys(base.abilities).map((k) => [k, v])) } as unknown as Man });
const crowd = (v: number) => Array.from({ length: 12 }, (_, i) => man(`c${i}`, v));

it('BIG3・BIG4の特集は、とびぬけた選手が3人か4人いる大会だけに載る', () => {
  const stars = ['a', 'b', 'c', 'd'].map((id) => man(id, 99));
  expect(levelOf(stars[0].player)).toBeGreaterThan(levelOf(man('x', 70).player));
  for (const n of [3, 4]) {
    const big = bigOf([...crowd(70), ...stars.slice(0, n)], 'SUMMER')!;
    expect(big.name).toContain(`BIG${n}`);
    expect(big.list.map((x) => x.player.id)).toEqual(['a', 'b', 'c', 'd'].slice(0, n));
  }
  // 2人だけ、5人もいる、差がない、全体の力が足りない
  expect(bigOf([...crowd(70), ...stars.slice(0, 2)], 'SUMMER')).toBeNull();
  expect(bigOf([...crowd(70), ...stars, man('e', 99)], 'SUMMER')).toBeNull();
  expect(bigOf([...crowd(99), ...stars.slice(0, 3)], 'SUMMER')).toBeNull();
  expect(bigOf([...crowd(40), ...['a', 'b', 'c'].map((id) => man(id, 60))], 'SUMMER')).toBeNull();
});
