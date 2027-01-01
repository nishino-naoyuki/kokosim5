/** 全国の大会を実際に計算して、集計の日に数え終えていることを確かめる。時間がかかるので、季節ごとにファイルを分けて同時に流す */
import { expect, it } from 'vitest';
import { addDays, dateKey } from '../src/core/calendar';
import { schoolsOf } from '../src/core/schools';
import { tallyDays, tallyFame, tallyJobs } from '../src/game/fame';
import { createNewGame } from '../src/game/state';

it('明治神宮大会の翌日には、秋の大会がすべて終わっていて、数えてある。前もって1つずつ計算しても、まとめて計算しても同じ', () => {
  const date = tallyDays(2026)[5];
  const make = () => {
    const s = createNewGame(schoolsOf('福岡県')[0], null, 'full');
    s.date = addDays(date, -20);
    return s;
  };
  const plain = make();
  tallyFame(plain, date);
  const { cups } = plain.season!.fame!.years[2027];
  const count: Record<string, number> = {};
  for (const c of cups) count[c.split('/')[0]] = (count[c.split('/')[0]] ?? 0) + 1;
  expect(count).toEqual({ AUTUMN: 47, AUTUMN_AREA: 10, JINGU: 1 });
  expect(plain.season!.fame!.table!.date).toEqual(date);

  const split = make();
  const before = JSON.stringify(split);
  const jobs = tallyJobs(split, 30);
  expect(jobs.length).toBeGreaterThan(45);
  for (const job of jobs) job();
  // 先に計算しただけでは、ゲームの記録は変わらない
  expect(JSON.stringify(split)).toBe(before);
  expect(tallyJobs(split, 30)).toHaveLength(0);
  tallyFame(split, date);
  expect(split.season!.fame!.table).toEqual(plain.season!.fame!.table);
  expect([...split.season!.fame!.years[2027].cups].sort()).toEqual([...cups].sort());
  for (const [k, v] of Object.entries(split.season!.tops)) expect(plain.season!.tops[k] ?? v, k).toBe(v);
  expect(dateKey(split.date)).toBe(dateKey(addDays(date, -20)));
}, 240_000);
