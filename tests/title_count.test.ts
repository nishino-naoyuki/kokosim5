import { describe, expect, it } from 'vitest';
import VICTORY from '../src/data/brushVictory.json';
import type { MatchLevel, PlayedMatch, SummerChampion } from '../src/game/history';
import { featOf, featText, titleOf, titleText, titleYears } from '../src/game/titleCount';

const match = (date: string, level: MatchLevel, title: string, me: number, foe: number): PlayedMatch => {
  const side = (runs: number) => ({ name: '', line: [], runs, hits: 0, errors: 0 });
  return { date, level, title, stadium: '', first: true, me: side(me), foe: side(foe), bat: [], pit: [], best: [] };
};
const cup = (year: number, mine: boolean, kind?: 'SENBATSU' | 'JINGU'): SummerChampion => ({ ...(kind ? { cup: kind } : {}), year, winner: '', winnerFrom: '', runnerUp: '', runnerUpFrom: '', score: '', mine });

describe('優勝の「○年ぶり○回目」', () => {
  it('初めて・間があいた・続けて、で言い方が変わる', () => {
    expect(titleText([], 2026)).toBe('初優勝');
    expect(titleText([2026], 2026)).toBe('初優勝'); // いま勝った試合が、もう記録に入っていてもよい
    expect(titleText([2027], 2030)).toBe('3年ぶり2回目');
    expect(titleText([2027, 2029], 2030)).toBe('2年連続3回目');
    expect(titleText([2026, 2027, 2028], 2040)).toBe('12年ぶり4回目');
  });
  it('大会ごとに、決勝で勝った年だけを数える', () => {
    const s = {
      date: { year: 2030, month: 7, day: 28 },
      history: [
        match('2027-07-28', 'SUMMER', '夏の福岡大会 決勝', 3, 2), match('2028-07-28', 'SUMMER', '夏の福岡大会 決勝', 1, 2), match('2029-07-26', 'SUMMER', '夏の福岡大会 準決勝', 5, 0),
        match('2030-07-28', 'SUMMER', '夏の福岡大会 決勝', 4, 0), match('2029-05-01', 'SPRING', '春の福岡大会 決勝', 4, 0),
      ],
      champions: [cup(2027, true), cup(2028, false), cup(2030, true, 'SENBATSU'), cup(2029, true, 'JINGU')],
    };
    expect(titleYears(s, 'SUMMER')).toEqual([2027, 2030]);
    expect(titleOf(s, 'SUMMER')).toBe('3年ぶり2回目');
    expect(titleOf(s, 'KOSHIEN')).toBe('夏 3年ぶり2回目'); // 同じ年の春も優勝しているので、どちらの回数かを添える
    expect(titleOf(s, 'SENBATSU')).toBe('初優勝');
    expect(titleOf(s, 'AUTUMN')).toBe('');
    expect(titleOf(s, 'PRACTICE')).toBe('');
  });
  it('連覇は、春と夏をまたいだ続きを先に見て、なければ同じ大会の続きを数える', () => {
    const feat = (level: MatchLevel, spring: number[], summer: number[]) => featText(level, 2030, { own: level === 'SENBATSU' ? spring : summer, spring, summer });
    expect(feat('KOSHIEN', [], [])).toBe('');
    expect(feat('KOSHIEN', [2030], [2030])).toBe('春夏連覇'); // いま勝った試合が、もう記録に入っていてもよい
    expect(feat('SENBATSU', [], [2029])).toBe('夏春連覇');
    expect(feat('KOSHIEN', [], [2029])).toBe('2連覇');
    expect(feat('SENBATSU', [2029, 2028], [])).toBe('3連覇');
    expect(feat('KOSHIEN', [2030], [2029])).toBe('3大会連続優勝');
    expect(feat('SENBATSU', [2029], [2029, 2028])).toBe('4大会連続優勝');
    // 間があいた優勝と、あとの大会の優勝は数えない
    expect(feat('KOSHIEN', [2029], [2028])).toBe('');
    expect(feat('SENBATSU', [], [2030])).toBe('');
    expect(featText('SUMMER', 2030, { own: [2029, 2028], spring: [2030], summer: [2029] })).toBe('3連覇');
  });
  it('連覇も、ゲームの中の記録から数える。出さない大会では空', () => {
    const s = { date: { year: 2030, month: 8, day: 22 }, history: [], champions: [cup(2030, true, 'SENBATSU'), cup(2029, false)] };
    expect(featOf(s, 'KOSHIEN')).toBe('春夏連覇');
    expect(featOf(s, 'SUMMER')).toBe('');
    expect(featOf(s, 'AUTUMN')).toBe('');
  });
  it('使う字は、すべて毛筆の絵がある', () => {
    for (const c of '優勝！初優勝年ぶり連続回目0123456789春夏連覇大会') expect(VICTORY, c).toHaveProperty([c]);
  });
});
