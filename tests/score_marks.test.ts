import { describe, expect, it } from 'vitest';
import { scoreMarks, markPlaces } from '../src/core/schoolMark';
import { gameName, realName, SINGLE_NAMES } from '../src/core/schoolNames';
import { allSchools } from '../src/core/schools';
import { SCHOOL_DATA } from '../src/data/schoolData';

const mark = (real: string): string => markPlaces(real).map((i) => [...real][i]).join('');

describe('得点表示の校名の略', () => {
  it('商業・工業・学園・方角などは、その字を2文字目にする', () => {
    expect(['佐賀商', '佐賀商業', '佐賀工', '佐賀学園', '佐賀北', '佐賀西', '佐賀東'].map(mark)).toEqual(['佐商', '佐商', '佐工', '佐学', '佐北', '佐西', '佐東']);
    expect(['大阪桐蔭', '仙台育英', '東海大相模', '日大三', '健大高崎', '花咲徳栄', '早稲田実', '国学院久我山', '八戸学院光星'].map(mark)).toEqual(['大桐', '仙育', '東相', '日三', '健高', '花徳', '早実', '国久', '八光']);
    expect(['作新学院', '近大付', '横浜', '関', '明大明治'].map(mark)).toEqual(['作新', '近大', '横浜', '関', '明大']);
  });
  it('全国の学校が2文字（1文字の校名は1文字）に収まる', () => {
    for (const s of allSchools()) {
      const real = realName(s.name);
      expect([...mark(real)].length, real).toBe(Math.min(2, [...real].length));
    }
  });
  it('画面に出ている校名の字を使う（1文字目と2文字目の入れ替えに合わせる）', () => {
    expect(scoreMarks(gameName('佐賀商'), gameName('佐賀学園'))).toEqual(['賀商', '賀学']);
    expect(scoreMarks(gameName('大阪桐蔭'), gameName('横浜'))).toEqual(['阪桐', '浜横']);
    expect(scoreMarks(gameName('関'), gameName('横浜'))[0]).toBe('関田');
  });
  it('同じ略になる両校は、違う文字が出るところまで読んで分ける', () => {
    expect(scoreMarks('佐賀商業', '佐世保商業')).toEqual(['佐賀', '佐世']);
    expect(scoreMarks('あい', 'あいう')).toEqual(['あい', 'あう']);
  });
  it('日本代表の試合は、国の短い名前', () => {
    expect(scoreMarks('日本', 'アメリカ')).toEqual(['日本', '米国']);
  });
});

describe('校名の反転', () => {
  it('1文字の校名に付けた「田」は、反転すると消える。もともと「田」で終わる校名は変わらない', () => {
    expect(realName(gameName('関'))).toBe('関');
    expect(realName(gameName('秋田'))).toBe('秋田');
    expect(realName(gameName('田辺'))).toBe('田辺');
  });
  it('学校データの全部の校名が、反転でもとの校名に戻る', () => {
    const real = Object.values(SCHOOL_DATA).flatMap((t) => t.trim().split('\n').map((l) => l.split('|')[0]));
    expect(real.length).toBeGreaterThan(3600);
    for (const n of real) expect(realName(gameName(n))).toBe(n);
    expect(new Set(real.filter((n) => [...n].length === 1))).toEqual(new Set(SINGLE_NAMES));
  });
});
