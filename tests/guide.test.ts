import { describe, expect, it, vi } from 'vitest';
import { addDays, type GameDate } from '../src/core/calendar';
import { createOpponentRoster } from '../src/core/opponents';
import { findSchool, schoolsOf } from '../src/core/schools';
import { forgetGuides, guideState, makeGuide, readable, type Guide, type GuideRef } from '../src/game/guide';
import { drawDate, drawQualifier, homeArea, otherQualifier, summerAreas } from '../src/game/qualifier';
import { drawDay, runCup, startSeason } from '../src/game/season';
import { createNewGame, type GameState } from '../src/game/state';

/** 自校は鳥取。調べる大会には出ていない */
function world(date: GameDate, pref = '鳥取県'): GameState {
  const s = createNewGame(schoolsOf(pref)[0], null, 'guide');
  s.season = startSeason(s.date);
  s.date = date;
  return s;
}
const fresh = (w: GameState, ref: GuideRef): Guide => {
  forgetGuides();
  return makeGuide(w, ref)!;
};
const same = (g: Guide): string => JSON.stringify({ ...g, key: '' });
const day = (month: number, d: number, year = 2026): GameDate => ({ year, month, day: d });

describe('大会ガイド', () => {
  it('抽選の日と大会が終わったあとで、同じ記事になる（あとの結果が入らない）。セーブも書き換えない', () => {
    const cases: [GuideRef, GameDate, GameDate][] = [
      [{ kind: 'SUMMER', area: '佐賀県', stage: 'MAIN' }, drawDate(2026, '佐賀県'), day(8, 1)],
      [{ kind: 'SUMMER', area: '兵庫県', stage: 'MAIN' }, drawDate(2026, '兵庫県'), day(8, 1)],
      [{ kind: 'SPRING', area: '佐賀県', stage: 'MAIN' }, drawDay('SPRING', 2026, '佐賀県'), day(6, 1)],
      [{ kind: 'AUTUMN', area: '千葉県', stage: 'PRE' }, drawDay('AUTUMN', 2026, '千葉県'), day(10, 10)],
      [{ kind: 'AUTUMN_AREA', area: '四国', stage: 'MAIN' }, drawDay('AUTUMN_AREA', 2026, '四国'), day(11, 20)],
    ];
    for (const [ref, from, to] of cases) {
      const label = `${ref.kind} ${ref.area}`;
      const before = world(from);
      const kept = JSON.stringify(before);
      expect(guideState({ ...before, date: addDays(from, -1) }, ref).ready, label).toBe(false);
      const first = fresh(before, ref);
      expect(JSON.stringify(before), label).toBe(kept);
      expect(first.marks[0].mark, label).toBe('◎');
      expect(same(fresh(world(to), ref)), label).toBe(same(first));
      expect(JSON.stringify(first), label).not.toMatch(/undefined|NaN|null年/);
      // 総合力やランクなど、ゲームの数字を出さない
      const words = JSON.stringify([first.headline, first.lead, first.marks, first.blocks, first.cards, first.men.map((m) => [m.tag, m.text])]);
      expect(words, label).not.toMatch(/総合\d|ランク|戦力は\d|は、は|。。|、。|のの/);
      expect(first.lead.length, label).toBeGreaterThanOrEqual(4);
      expect(first.blocks.length, label).toBeGreaterThanOrEqual(2);
      expect(first.blocks.reduce((n, b) => n + b.count, 0), label).toBe(first.teams);
    }
  }, 60000);

  it('秋の県大会の記事は、予選が終わって組み合わせが決まった日に出る', () => {
    const ref: GuideRef = { kind: 'AUTUMN', area: '千葉県', stage: 'MAIN' };
    const done = guideState(world(day(10, 10)), ref);
    expect(done.ready).toBe(true);
    const at = (done as { date: GameDate }).date;
    expect(guideState(world(addDays(at, -1)), ref).ready).toBe(false);
    const g = fresh(world(at), ref);
    expect(g.stage).toBe('県大会');
    expect(same(fresh(world(day(10, 10)), ref))).toBe(same(g));
  }, 60000);

  it('ガイドを開いても、そのあとの大会の結果は変わらない', async () => {
    const play = async (open: boolean): Promise<string> => {
      vi.resetModules();
      const [state, season, guide, q, schools] = await Promise.all([import('../src/game/state'), import('../src/game/season'), import('../src/game/guide'), import('../src/game/qualifier'), import('../src/core/schools')]);
      const s = state.createNewGame(schools.schoolsOf('鳥取県')[0], null, 'same');
      s.season = season.startSeason(s.date);
      const area = q.summerAreas('佐賀県')[0];
      if (open) {
        guide.makeGuide({ ...s, date: day(7, 15) }, { kind: 'SUMMER', area: '佐賀県', stage: 'MAIN' });
        guide.makeGuide({ ...s, date: day(10, 25) }, { kind: 'AUTUMN_AREA', area: '四国', stage: 'MAIN' });
      }
      const summer = q.otherQualifier({ ...s, date: day(8, 1) }, area);
      const autumn = season.runCup({ ...s, date: day(11, 20) }, 'AUTUMN_AREA', '四国', 2026)!;
      return JSON.stringify([[...summer.results], autumn.order, autumn.stages.map((x) => x.groups.map((g) => [...g.sim.results]))]);
    };
    expect(await play(true)).toBe(await play(false));
  }, 60000);

  it('選手の名前と能力は、対戦するときの名簿と同じ', () => {
    const w = world(day(7, 20));
    const g = fresh(w, { kind: 'SUMMER', area: '佐賀県', stage: 'MAIN' });
    expect(g.men).toHaveLength(12);
    const { squads } = otherQualifier(w, summerAreas('佐賀県')[0]);
    for (const m of g.men) {
      const p = squads.get(m.school)!.roster.find((x) => x.id === m.player.id)!;
      expect([m.player.name, m.player.abilities, m.player.grade]).toEqual([p.name, p.abilities, p.grade]);
      expect(createOpponentRoster(w.worldSeed, findSchool(m.school)!, 2026, 'SUMMER', undefined, 3).find((x) => x.id === p.id)!.abilities).toEqual(p.abilities);
    }
  }, 30000);

  it('途中で抽選をやり直す大会では、並び順を漏らさない', () => {
    const w = world(day(7, 12));
    const g = fresh(w, { kind: 'SUMMER', area: '兵庫県', stage: 'MAIN' });
    const labels = g.blocks.map((b) => b.label);
    expect(labels).toEqual([...labels].sort());
    expect(labels.every((l) => !l.includes('・'))).toBe(true);
    expect(g.lead.join('')).toContain('抽選するため');
  }, 30000);

  it('自校の記事は、抽選の日の戦力で書き、そのあと部員が育っても変わらない', () => {
    const w = world(drawDate(2026, '鳥取県'));
    w.qualifier = drawQualifier(w);
    const ref: GuideRef = { kind: 'SUMMER', area: homeArea(w.school).id, stage: 'MAIN' };
    const first = fresh(w, ref);
    for (const p of w.roster) p.abilities.power = p.abilities.arm = 97;
    w.date = addDays(w.date, 20);
    expect(same(fresh(w, ref))).toBe(same(first));
    expect(first.teams).toBe(schoolsOf('鳥取県').length);
  }, 30000);

  it('入学式の日は、まだ読める記事がない。春の抽選のあとに1つ目が出る', () => {
    const w = world(day(4, 8));
    expect(readable(w)).toEqual([]);
    expect(readable({ ...w, date: day(5, 2) }).map((r) => r.kind)).toEqual(['SPRING']);
    expect(runCup({ ...w, date: day(5, 2) }, 'SPRING', '鳥取県')).not.toBeNull();
  });
});
