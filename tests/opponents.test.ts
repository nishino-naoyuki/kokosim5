import { describe, expect, it } from 'vitest';
import { fullName } from '../src/core/names';
import { activeMonsters, createOpponentRoster, monsterOf, opponentPowers, powersOfRoster, schoolYearOf, seasonOf, termOf } from '../src/core/opponents';
import { powerTotal } from '../src/core/schoolPower';
import { allSchools, findSchool, schoolsOf, type SchoolEntry } from '../src/core/schools';

const school = schoolsOf('福岡県')[20];
const avg = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const sd = (v: number[]) => Math.sqrt(avg(v.map((x) => (x - avg(v)) ** 2)));
const count = (list: { grade: number }[]) => [1, 2, 3].map((g) => list.filter((p) => p.grade === g).length);

describe('相手校の部員', () => {
  it('同じゲーム・同じ学校・同じ時期なら、いつ作っても同じ部員になる', () => {
    const base = createOpponentRoster('w', school, 2026);
    expect(createOpponentRoster('w', school, 2026)).toEqual(base);
    expect(createOpponentRoster('w2', school, 2026)).not.toEqual(base);
    expect(createOpponentRoster('w', schoolsOf('福岡県')[21], 2026).map((p) => p.faceSeed)).not.toEqual(base.map((p) => p.faceSeed));
  });

  it('4月に10人が入って30人、9月に3年生が抜けて20人になる', () => {
    expect(count(createOpponentRoster('w', school, 2026, 'SUMMER'))).toEqual([10, 10, 10]);
    expect(count(createOpponentRoster('w', school, 2026, 'AUTUMN'))).toEqual([10, 10, 0]);
    expect([[4, 7], [4, 8], [8, 31], [9, 1], [12, 31], [3, 1]].map(([month, day]) => termOf({ year: 2026, month, day })))
      .toEqual(['AUTUMN', 'SUMMER', 'SUMMER', 'AUTUMN', 'AUTUMN', 'AUTUMN']);
    expect(seasonOf({ year: 2027, month: 2, day: 1 })).toEqual({ schoolYear: 2026, term: 'AUTUMN', months: 10 });
  });

  it('夏・新チーム・次の年と進んでも、同じ選手が同じ名前と顔で残り、能力は下がらない', () => {
    for (const year of [2026, 2027, 2028]) {
      const summer = new Map(createOpponentRoster('w', school, year).map((p) => [p.id, p]));
      const autumn = new Map(createOpponentRoster('w', school, year, 'AUTUMN').map((p) => [p.id, p]));
      const next = createOpponentRoster('w', school, year + 1);
      for (const p of autumn.values()) {
        const old = summer.get(p.id)!;
        expect([p.name, p.faceSeed, p.personality, p.grade]).toEqual([old.name, old.faceSeed, old.personality, old.grade]);
        expect(p.abilities.contact).toBeGreaterThanOrEqual(old.abilities.contact);
      }
      for (const p of next) {
        const old = autumn.get(p.id);
        expect(Boolean(old)).toBe(p.grade > 1);
        if (!old) continue;
        expect([p.name, p.faceSeed, p.position, p.grade]).toEqual([old.name, old.faceSeed, old.position, old.grade + 1]);
        expect(p.abilities.contact).toBeGreaterThanOrEqual(old.abilities.contact);
      }
    }
  });

  it('どの学年にも投手が必ず1人はいて、捕手もいる。1校の中に同姓同名はいない', () => {
    const pitchers = new Set<number>();
    for (const s of allSchools().filter((_, i) => i % 9 === 0)) {
      const roster = createOpponentRoster('w', s, 2026);
      for (const g of [1, 2, 3]) {
        const men = roster.filter((p) => p.grade === g);
        const n = men.filter((p) => p.position === 'P').length;
        expect(n).toBeGreaterThanOrEqual(1);
        pitchers.add(n);
        expect(men.some((p) => p.position === 'C')).toBe(true);
      }
      expect(new Set(roster.map((p) => fullName(p.name))).size).toBe(30);
    }
    expect(pitchers.size).toBeGreaterThan(2);
  });

  it('年度は4月8日の入学式で変わる', () => {
    expect(schoolYearOf({ year: 2027, month: 4, day: 7 })).toBe(2026);
    expect(schoolYearOf({ year: 2027, month: 4, day: 8 })).toBe(2027);
    expect(schoolYearOf({ year: 2027, month: 1, day: 10 })).toBe(2026);
  });
});

describe('学校の今の戦力（部員の平均）', () => {
  const totals = (s: SchoolEntry) => Array.from({ length: 12 }, (_, i) => powerTotal(opponentPowers('g', s, { schoolYear: 2020 + i * 3, term: 'SUMMER' })));

  it('名簿の選手から求めた値と、いつも同じになる', () => {
    for (const s of schoolsOf('佐賀県')) {
      for (const term of ['SUMMER', 'AUTUMN'] as const) expect(opponentPowers('g', s, { schoolYear: 2027, term })).toEqual(powersOfRoster(createOpponentRoster('g', s, 2027, term), term));
    }
  });

  it('投手力は投手だけの平均で、ほかの3つは全員の平均で決まる', () => {
    const roster = createOpponentRoster('g', school, 2026);
    const change = (pitcher: boolean) => roster.map((p) => ((p.position === 'P') === pitcher ? { ...p, abilities: { ...p.abilities, control: 97, breaking: 97, form: 97 } } : p));
    const base = powersOfRoster(roster, 'SUMMER');
    expect(powersOfRoster(change(false), 'SUMMER')).toEqual(base);
    expect(powersOfRoster(change(true), 'SUMMER').pitching).toBeGreaterThan(base.pitching);
  });

  it('長い目で見ると学校データの戦力に近い。安定度が高いほど、年による差が小さい', () => {
    const spread = [1, 2, 3, 4, 5].map((n) => {
      const some = allSchools().filter((s) => s.steadiness === n && s.total >= 30 && s.total <= 74).slice(0, 40);
      const rows = some.map((s) => ({ s, t: totals(s) }));
      expect(Math.abs(avg(rows.map((r) => avg(r.t) - r.s.total)))).toBeLessThan(2.5);
      return avg(rows.map((r) => sd(r.t)));
    });
    for (let i = 1; i < 5; i++) expect(spread[i]).toBeLessThan(spread[i - 1]);
    // 新入生の幅は安定度1で15点ぶん（-10〜+5）。チームは3学年の平均なので、ならされて小さくなる
    expect(spread[0]).toBeGreaterThan(2.4);
    expect(spread[4]).toBeLessThan(2);
  });

  it('全国の順位は毎年変わるが、強い学校はだいたい上位にいる', () => {
    const top = (year: number) => allSchools().map((s) => ({ s, t: powerTotal(opponentPowers('g', s, { schoolYear: year, term: 'SUMMER' })) })).sort((a, b) => b.t - a.t).slice(0, 50).map((x) => x.s);
    const [a, b] = [top(2026), top(2029)];
    expect(a.map((s) => s.id)).not.toEqual(b.map((s) => s.id));
    expect(avg(a.map((s) => s.total))).toBeGreaterThan(60);
  });
});

describe('相手校に入る怪物', () => {
  const found = Array.from({ length: 400 }, (_, i) => monsterOf('g', 2026 + i)).flatMap((m, i) => (m ? [{ m, year: 2026 + i }] : []));

  it('全国で5年に1度ほど、強さに関係なくどの高校にも入り、3年間そこにいる', () => {
    expect(found.length).toBeGreaterThan(54);
    expect(found.length).toBeLessThan(106);
    const totals = found.map(({ m }) => findSchool(m.schoolId)?.total ?? 28);
    expect(Math.min(...totals)).toBeLessThan(34);
    for (const { m, year } of found.slice(0, 12)) {
      const s = findSchool(m.schoolId)!;
      for (const later of [0, 1, 2]) {
        const monster = createOpponentRoster('g', s, year + later).filter((p) => p.monster);
        expect(monster).toHaveLength(1);
        expect(monster[0].grade).toBe(later + 1);
        expect(monster[0].monster).toBe(m.kind);
        expect(monster[0].position === 'P').toBe(m.kind === 'PITCHER');
        expect(activeMonsters('g', { schoolYear: year + later, term: 'SUMMER' }).get(s.id)).toEqual({ kind: m.kind, grade: later + 1 });
      }
      expect(createOpponentRoster('g', s, year + 3).some((p) => p.monster && p.grade === 3)).toBe(false);
      expect(createOpponentRoster('g', s, year).filter((p) => p.grade === 1 && p.position === 'P').length).toBeGreaterThanOrEqual(1);
    }
  });
});
