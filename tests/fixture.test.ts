import { describe, expect, it } from 'vitest';
import { schoolsOf } from '../src/core/schools';
import { swapHead } from '../src/core/schoolNames';
import { billingLabel, billingTitles, createFixture, filterOpponents, fixtureKey, practiceOpponents } from '../src/game/fixture';
import { PRACTICE_STADIUMS } from '../src/render/stadium';

const self = schoolsOf('福岡県')[0];
const world = { worldSeed: 'w', date: { year: 2026, month: 6, day: 1 }, school: self } as Parameters<typeof createFixture>[0];
const stadium = { ...PRACTICE_STADIUMS.practiceA };

describe('練習試合の相手選び', () => {
  it('自校と同じ県の、自校以外のすべての学校から選べる', () => {
    const list = practiceOpponents(self);
    expect(list).toHaveLength(schoolsOf('福岡県').length - 1);
    expect(list.every((s) => s.prefecture === '福岡県' && s.id !== self.id)).toBe(true);
    // 県外へ広げるときは、県を渡すだけでよい
    expect(practiceOpponents(self, '佐賀県')).toHaveLength(schoolsOf('佐賀県').length);
  });

  it('並べ替え・しぼり込み・校名での検索ができる', () => {
    const list = practiceOpponents(self);
    const run = (o: Partial<Parameters<typeof filterOpponents>[2]>) => filterOpponents(list, 40, { group: 'ALL', sort: 'STRONG', query: '', ...o });
    const sorted = (v: number[]) => v.every((x, i) => i === 0 || v[i - 1] <= x);
    expect(sorted(run({}).map((s) => -s.total))).toBe(true);
    expect(sorted(run({ sort: 'WEAK' }).map((s) => s.total))).toBe(true);
    expect(sorted(run({ sort: 'NEAR' }).map((s) => Math.abs(s.total - 40)))).toBe(true);
    expect(run({ group: 'PRIVATE' }).length + run({ group: 'PUBLIC' }).length).toBe(list.length);
    expect(run({ group: 'PUBLIC' }).every((s) => s.isPublic)).toBe(true);
    const target = list[5];
    for (const query of [target.name, swapHead(target.name), ` ${target.name} `]) expect(run({ query })).toContain(target);
    expect(run({ query: 'ありえない校名' })).toEqual([]);
  });

  it('相手の名簿とスタメンは、同じ日の同じ相手ならいつ作っても同じで、9つの守備位置と指名打者がそろう', () => {
    const rival = practiceOpponents(self)[3];
    const a = createFixture(world, rival, stadium);
    expect(createFixture(world, rival, stadium)).toEqual(a);
    // 練習試合にもコールドゲームがある
    expect(a.mercyRule).toBe(true);
    expect(new Set(a.starters.map((s) => s.pos)).size).toBe(10);
    expect(a.starters.filter((s) => s.pos === 'DH')).toHaveLength(1);
    expect(a.starters.every((s) => a.roster.some((p) => p.id === s.playerId))).toBe(true);
  });

  it('相手・日付・ゲームが変われば、別の試合として作り直す', () => {
    const rival = practiceOpponents(self)[3];
    const key = fixtureKey(world, rival.id);
    expect(createFixture(world, rival, stadium).key).toBe(key);
    expect(fixtureKey(world, self.id)).not.toBe(key);
    expect(fixtureKey({ ...world, date: { ...world.date, day: 2 } }, rival.id)).not.toBe(key);
    expect(fixtureKey({ ...world, worldSeed: 'x' }, rival.id)).not.toBe(key);
  });

  it('試合の種類から、画面に出す名前を作る', () => {
    expect(billingLabel({ kind: 'PRACTICE' })).toBe('練習試合');
    const cup = { kind: 'TOURNAMENT', tournament: '福岡大会', round: '1回戦' } as const;
    expect(billingLabel(cup)).toBe('福岡大会 1回戦');
    expect(billingTitles(cup)).toEqual({ tournamentTitle: '福岡大会 1回戦', roundName: '1回戦' });
  });
});
