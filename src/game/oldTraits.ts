/** 前の版から続けるセーブで、夏の地方大会が、特性の少ない 1.3 までの版で行われたものかを見分ける */
import { champion } from '../core/tournament';
import { PREFECTURES } from '../core/schools';
import { homeArea, koshienDrawDate, otherQualifier, summerAreas } from './qualifier';
import type { GameState } from './state';

const known = new Map<string, boolean>();
/** 調べる大会の数の上限。ふつうは、はじめの数大会で分かる */
const TRIES = 15;

/**
 * セーブに残っている「その夏の甲子園に実際に出た学校」と、作り直した地方大会の優勝校を、校数の少ない県から順に比べる。
 * 2つの作りかたで優勝校が分かれた最初の大会で、実際の代表校と合うほうに決める。結果に合わせて何かを書きかえることはない
 */
export function oldTraitsUntil(s: GameState): number | undefined {
  const fields = (s.koshienFields ?? []).filter((f) => f.cup === 'SUMMER').sort((a, b) => b.year - a.year);
  return fields.find(({ year, ids }) => {
    const key = `${s.worldSeed}/${year}/${ids.join()}`;
    if (!known.has(key)) known.set(key, playedOld(s, year, ids));
    return known.get(key);
  })?.year;
}

function playedOld(s: GameState, year: number, ids: readonly string[]): boolean {
  const home = homeArea(s.school).id;
  const areas = PREFECTURES.flatMap((p) => summerAreas(p.name)).filter((a) => a.id !== home).sort((a, b) => a.schools.length - b.schools.length);
  for (const area of areas.slice(0, TRIES)) {
    const [now, old] = [undefined, year].map((until) => {
      // 比べるための計算で、セーブの順位の控えを書きかえない
      const then = { ...s, date: koshienDrawDate(year), oldTraitsUntil: until, ...(s.season ? { season: { ...s.season, tops: { ...s.season.tops } } } : {}) };
      return champion(otherQualifier(then, area).bracket)?.id;
    });
    if (now === old) continue;
    if (now && ids.includes(now)) return false;
    if (old && ids.includes(old)) return true;
  }
  return false;
}
