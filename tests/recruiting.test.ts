import { describe, expect, it } from 'vitest';
import { overall } from '../src/core/lineup';
import { opponentCores } from '../src/core/opponents';
import { allSchools, type SchoolEntry } from '../src/core/schools';
import type { Player } from '../src/core/types';

/** 全国の部員を総合の順に並べ、上位100人のいる学校を返す */
function top100(seed: string, schoolYear: number): Record<'P' | 'F', SchoolEntry[]> {
  const men = { P: [] as { s: SchoolEntry; v: number }[], F: [] as { s: SchoolEntry; v: number }[] };
  for (const s of allSchools()) {
    for (const p of opponentCores(seed, s, { schoolYear, term: 'SUMMER', months: 3 })) if (!p.monster) men[p.position === 'P' ? 'P' : 'F'].push({ s, v: overall(p as Player) });
  }
  const top = (list: { s: SchoolEntry; v: number }[]) => list.sort((a, b) => b.v - a.v).slice(0, 100).map((x) => x.s);
  return { P: top(men.P), F: top(men.F) };
}

describe('有力な選手の集まり方（推薦）', () => {
  const years = (['a', 'b', 'c'] as const).flatMap((seed) => [2026, 2029].map((y) => top100(seed, y)));
  const share = (role: 'P' | 'F', is: (s: SchoolEntry) => boolean) => years.reduce((n, y) => n + y[role].filter(is).length, 0) / years.length;

  it.each(['P', 'F'] as const)('%s：全国の上位100人に、無名の公立校の選手はほとんどいない（怪物を除く）', (role) => {
    // 直す前は、投手12.3人・打者7.2人
    expect(share(role, (s) => s.isPublic && s.basis !== 'RECORD')).toBeLessThan(1);
  });

  it.each(['P', 'F'] as const)('%s：大半は実績のある強豪。実績のある公立にも、少しはいる', (role) => {
    expect(share(role, (s) => s.basis === 'RECORD')).toBeGreaterThan(95);
    const famousPublic = share(role, (s) => s.isPublic && s.basis === 'RECORD');
    expect(famousPublic).toBeGreaterThan(3);
    expect(famousPublic).toBeLessThan(20);
  });
});
