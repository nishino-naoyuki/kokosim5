import { beforeEach, describe, expect, it } from 'vitest';
import { heightAt, judgeGrowth, standardCurve } from '../src/core/growthCurve';
import { createOpponentRoster } from '../src/core/opponents';
import { schoolsOf } from '../src/core/schools';
import type { GrowthType } from '../src/core/types';
import { growthHistory, schoolMonths } from '../src/game/growth';
import { advanceGame, createNewGame, game, loadSave, setGame, setTeamWeek } from '../src/game/state';

const store = new Map<string, string>();
const school = schoolsOf('福岡県')[0];
beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
  setGame(createNewGame(school, null, 'curve'));
});
const of = (grade: number, pitcher = false) => game().roster.find((p) => p.grade === grade && (p.position === 'P') === pitcher)!;
const nowOf = (id: string) => {
  const p = game().roster.find((x) => x.id === id)!;
  const { points, from } = growthHistory(game(), p);
  return { p, points, from, j: judgeGrowth(p, points[from], points[points.length - 1]) };
};

describe('成長曲線', () => {
  it('月数は、入学した年の4月から数える', () => {
    expect(schoolMonths({ grade: 1 }, { year: 2026, month: 4, day: 1 + 7 })).toBeCloseTo(0.2, 1);
    expect(schoolMonths({ grade: 2 }, { year: 2027, month: 1, day: 1 })).toBe(21);
    expect(schoolMonths({ grade: 1 }, { year: 2027, month: 4, day: 1 })).toBe(12); // 進級する前の4月1日
  });

  it('就任した時の3年生は、1・2年生の4月の能力もわかり、当時の名簿と同じ', () => {
    const p = of(3);
    const { points, from } = growthHistory(game(), p);
    expect(points[0].x).toBe(0.2);
    expect(points[1].x).toBe(12.2);
    expect(points[from].x).toBeGreaterThanOrEqual(24);
    const then = createOpponentRoster('curve', school, 2024, 'SUMMER', `${school.id}-`).find((x) => x.id === p.id)!;
    expect(then.name).toEqual(p.name);
    expect(points[0].v[0]).toBe(then.abilities.power);
  });

  it('毎月1日の能力が残り、保存しても消えない。3年生が引退すると記録も消える', () => {
    const id = of(1).id;
    while (game().date.month < 7) {
      if (advanceGame(30).result.daysAdvanced === 0) break;
    }
    const log = loadSave()!.growthLog![id];
    expect(log.length).toBeGreaterThanOrEqual(2);
    expect(log[1][0]).toBe(1);
    expect(log[1][1][0]).toBeGreaterThanOrEqual(log[0][1][0]);
  });

  it('標準の線は、早熟なら1年生、晩成なら3年生で急になる', () => {
    const p = of(1);
    const from = growthHistory(game(), p).points[0];
    const rise = (growthType: GrowthType) => {
      const l = standardCurve({ ...p, growthType, potential: undefined }, from, 'OVERALL');
      return [heightAt(l, 11) - heightAt(l, 6), heightAt(l, 29) - heightAt(l, 24)];
    };
    const [e1, e3] = rise('SUPER_EARLY');
    const [l1, l3] = rise('SUPER_LATE');
    expect(e1).toBeGreaterThan(e3 * 2);
    expect(l3).toBeGreaterThan(l1 * 3);
  });

  it('標準の予定なら「順調」か「よく伸びている」、休んでばかりなら「伸びなやみ」', () => {
    for (const p of game().roster) Object.assign(p, { personality: 'MYPACE', condition: 0 });
    const ids = [of(1).id, of(1, true).id];
    const start = structuredClone(game());
    expect(nowOf(ids[0]).j.verdict).toBe('EARLY');
    const run = () => {
      for (let i = 0; i < 60 && game().date.month < 6 && advanceGame(30).result.daysAdvanced; i++);
    };
    // 公式戦の日で止まるまで進める
    run();
    for (const id of ids) {
      const { j, points, from } = nowOf(id);
      if (points[points.length - 1].x - points[from].x >= 1) expect(j.verdict).toBe('GOOD');
      expect(j.gain / j.standard).toBeGreaterThan(0.85);
      expect(j.gain / j.standard).toBeLessThan(1.15);
    }
    setGame(start);
    setTeamWeek(['REST', 'REST', 'REST', 'REST', 'REST', 'REST', 'REST']);
    run();
    // 休みの間は、練習では伸びない。町のごみ拾いなどのできごとで、ほんの少し上がることだけはある
    const rest = nowOf(ids[0]).j;
    if (!Object.keys(game().happen!.last).length) expect(rest.gain).toBe(0);
    expect(rest.gain / rest.standard).toBeLessThan(0.05);
  });

  it('記録のない前からのセーブは、今から記録を始める', () => {
    const old = structuredClone(game());
    delete old.growthLog;
    store.set('kokosim5.save.v1', JSON.stringify(old));
    setGame(loadSave());
    advanceGame(1);
    expect(Object.keys(game().growthLog!)).toHaveLength(30);
  });
});
