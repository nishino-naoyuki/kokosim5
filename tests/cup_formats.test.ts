import { describe, expect, it } from 'vitest';
import { buildDhLineup } from '../src/core/lineup';
import { createOpponentRoster, schoolYearOf } from '../src/core/opponents';
import { PREFECTURES, schoolsOf, createCustomSchool, DEFAULT_NEW_UNIFORM } from '../src/core/schools';
import { bracketOf, reportResult, type Bracket } from '../src/core/tournament';
import { AUTUMN_BEFORE_ZONES, CUP_FORMATS } from '../src/data/cupFormats';
import { AUTUMN_ZONES, SUMMER_ZONES, zoneOf } from '../src/data/cupZones';
import { currentQualifier, drawQualifier, homeArea, summerAreas } from '../src/game/qualifier';
import { drawSummer, runCup, wholeDraw } from '../src/game/season';
import type { GameState } from '../src/game/state';
import { bracketPages, bracketPageSvg, pageOfTeam } from '../src/ui/bracketView';
import { drawNote, summerText } from '../src/ui/cupFormatText';

const world = (year = 2026): GameState => ({
  worldSeed: 'fmt', date: { year, month: 6, day: 1 }, school: schoolsOf('鳥取県')[0], roster: [], lastGraduates: [], startYear: year, season: { since: year + 1, cups: {}, tops: {} },
}) as unknown as GameState;
const draw = (areaId: string, year = 2026, seed = 'x'): Bracket => {
  const a = summerAreas(areaId.split('/')[0]).find((x) => x.id === areaId)!;
  return drawSummer(world(year), a.prefecture, a.schools, year, seed);
};
/** 学校が登場する回（1始まり） */
const enters = (b: Bracket, id: string): number => {
  const slot = b.slots.findIndex((t) => t?.id === id);
  for (let r = 0; ; r++) {
    const wide = 2 ** r;
    const other = (Math.floor(slot / wide) ^ 1) * wide;
    if (b.slots.slice(other, other + wide).some(Boolean)) return r + 1;
  }
};
const inBlocks = (b: Bracket, wide: number) => Array.from({ length: b.size / wide }, (_, i) => b.slots.slice(i * wide, (i + 1) * wide).filter((t) => !!t));
const zoneIn = (p: string) => {
  const byId = new Map(schoolsOf(p).map((s) => [s.id, s]));
  return (id: string) => zoneOf(SUMMER_ZONES[p], byId.get(id)!);
};
const seedAt = (b: Bracket, n: number) => b.slots.findIndex((t) => t?.seed === n);

describe('夏の地方大会の、県ごとの方式', () => {
  it('49大会とも、全校が1回ずつ入り、決めた数のシードがつく', () => {
    const seeds = new Map<string, number>();
    for (const p of PREFECTURES) for (const a of summerAreas(p.name)) {
      const b = draw(a.id);
      const teams = b.slots.filter((t) => !!t);
      expect(new Set(teams.map((t) => t!.id)).size, a.id).toBe(a.schools.length);
      expect(teams.length).toBe(a.schools.length);
      seeds.set(p.name, (seeds.get(p.name) ?? 0) + teams.filter((t) => t!.seed).length);
    }
    // 2026年の全国のシード校の数
    const want: Record<number, string> = {
      0: '北海道', 4: '福井 滋賀 奈良 和歌山 鳥取 島根 香川 徳島 愛媛 高知 佐賀 沖縄', 32: '兵庫',
      16: '茨城 埼玉 千葉 東京 神奈川 静岡 大阪 福岡',
    };
    const at = new Map(Object.entries(want).flatMap(([n, l]) => l.split(' ').map((p) => [p, Number(n)] as const)));
    for (const [p, n] of seeds) expect(n, p).toBe(at.get(p === '北海道' ? p : p.replace(/[都府県]$/, '')) ?? 8);
  });

  it('北海道は、1・2回戦が同じ地区の中だけで行われ、地区ごとに決まった数が3回戦（ベスト32）へ進む', () => {
    const zone = zoneIn('北海道');
    // 地区ごとの数は、2026年の実際の大会と同じ
    for (const [id, want] of [['北海道/南北海道', { 札幌: 16, 函館: 6, 室蘭: 6, 小樽: 4 }], ['北海道/北北海道', { 旭川: 8, 名寄: 2, 空知: 6, 十勝: 6, 釧根: 5, 北見: 5 }]] as const) {
      const b = draw(id);
      expect(b.zoned).toEqual({ rounds: 2 });
      expect(b.rounds).toBe(7);
      const pods = inBlocks(b, 4);
      const count: Record<string, number> = {};
      for (const pod of pods) {
        expect(pod.length).toBeGreaterThanOrEqual(1);
        expect(new Set(pod.map((t) => zone(t!.id))).size).toBe(1);
        count[zone(pod[0]!.id)] = (count[zone(pod[0]!.id)] ?? 0) + 1;
      }
      expect(count).toEqual(want);
    }
  });

  it('自分で作った高校は、選んだ地区の中で1・2回戦を戦う', () => {
    const s = createCustomSchool('青空', '北海道', true, DEFAULT_NEW_UNIFORM, '函館');
    const a = homeArea(s);
    const b = drawSummer({ ...world(), school: s }, '北海道', a.schools, 2026, 'x');
    const pod = inBlocks(b, 4).find((l) => l.some((t) => t!.id === 'custom'))!;
    const byId = new Map(a.schools.map((x) => [x.id, x]));
    expect(new Set(pod.map((t) => zoneOf(SUMMER_ZONES.北海道, byId.get(t!.id)!)))).toEqual(new Set(['函館']));
  });

  it('新潟は2回戦まで北と南に分かれ、3年に1度は全県で抽選する', () => {
    const zone = zoneIn('新潟県');
    const mixed = (year: number) => inBlocks(draw('新潟県', year), 4).filter((l) => new Set(l.map((t) => zone(t!.id))).size > 1).length;
    expect([2025, 2026, 2027, 2028, 2029].map((y) => wholeDraw('新潟県', y))).toEqual([false, true, false, false, true]);
    expect(mixed(2027)).toBe(0);
    expect(mixed(2026)).toBeGreaterThan(5);
  });

  it('大阪は3回戦まで北と南に分かれて16校ずつにしぼり、4回戦から抽選をやり直す', () => {
    const zone = zoneIn('大阪府');
    const b = draw('大阪府');
    const pods = inBlocks(b, 8).map((l) => new Set(l.map((t) => zone(t!.id))));
    expect(pods.every((z) => z.size === 1)).toBe(true);
    expect(pods.filter((z) => z.has('北'))).toHaveLength(16);
    expect(b.redraw!.from.map((r) => b.size / 2 ** r)).toEqual([32]);
    // 名前の順からは、表の並びが分からない
    const north = b.redraw!.labels.filter((l) => l[0] === '北');
    expect(new Set(north).size).toBe(16);
    expect(north).not.toEqual([...north].sort());
    for (let n = 1; n <= 16; n++) expect(enters(b, b.slots[seedAt(b, n)]!.id)).toBe(2);
  });

  it('兵庫は16ブロックに第1シードと第2シードが1校ずつ入り、春の優勝校と準優勝校は決勝まで当たらない', () => {
    for (const seed of ['a', 'b', 'c', 'd']) {
      const b = draw('兵庫県', 2026, seed);
      const wide = b.size / 16;
      for (const l of inBlocks(b, wide)) {
        expect(l.filter((t) => t!.seed && t!.seed <= 16)).toHaveLength(1);
        expect(l.filter((t) => t!.seed && t!.seed > 16)).toHaveLength(1);
      }
      for (const h of inBlocks(b, wide / 2)) expect(h.filter((t) => t!.seed)).toHaveLength(1);
      expect(seedAt(b, 1) < b.size / 2).not.toBe(seedAt(b, 2) < b.size / 2);
      expect(b.redraw!.from.map((r) => b.size / 2 ** r)).toEqual([16, 8, 4]);
    }
  });

  it('愛知は準々決勝、岐阜と和歌山は準決勝の前に抽選をやり直し、上位のシードが早く当たることもある', () => {
    for (const [p, left] of [['愛知県', 8], ['岐阜県', 4], ['和歌山県', 4]] as const) {
      const b = draw(p);
      expect(b.redraw!.from.map((r) => b.size / 2 ** r)).toEqual([left]);
      expect(b.redraw!.labels).toHaveLength(left);
      expect([...b.redraw!.labels].sort().join('')).toBe('ABCDEFGH'.slice(0, left));
      const same = Array.from({ length: 30 }, (_, i) => draw(p, 2026, `s${i}`)).filter((x) => seedAt(x, 1) < x.size / 2 === seedAt(x, 2) < x.size / 2).length;
      expect(same).toBeGreaterThan(3);
      expect(same).toBeLessThan(27);
    }
    for (const p of PREFECTURES) if (!['大阪府', '兵庫県', '愛知県', '岐阜県', '和歌山県'].includes(p.name)) for (const a of summerAreas(p.name)) expect(draw(a.id).redraw).toBeUndefined();
  });

  it('長野は、1・2回戦で同じ支部の学校が当たらない', () => {
    const zone = zoneIn('長野県');
    for (const seed of ['a', 'b', 'c']) for (const l of inBlocks(draw('長野県', 2026, seed), 4)) expect(new Set(l.map((t) => zone(t!.id))).size).toBe(l.length);
  });

  it('東東京と愛知のシードは3回戦から、西東京のシードは2回戦から出る', () => {
    for (const [id, round] of [['東京都/東東京', 3], ['愛知県', 3], ['東京都/西東京', 2]] as const) {
      const b = draw(id);
      const seeded = b.slots.filter((t) => t?.seed);
      expect(seeded).toHaveLength(8);
      for (const t of seeded) expect(enters(b, t!.id), id).toBe(round);
    }
  });
});

describe('自校の大会', () => {
  const own = (prefecture: string, area: string): GameState => {
    const school = schoolsOf(prefecture).find((s) => s.area === area)!;
    const roster = createOpponentRoster('mine', school, 2026).map((p, i) => ({ ...p, id: `me${i}` }));
    return { ...world(), date: { year: 2026, month: 7, day: 1 }, school, roster, lineup: buildDhLineup(roster), moundSince: undefined } as unknown as GameState;
  };

  it('北海道では、1・2回戦だけに地区の名前が付き、セーブに残した枠からも同じ表になる', () => {
    const w = own('北海道', '函館');
    w.qualifier = drawQualifier(w);
    const cup = currentQualifier(JSON.parse(JSON.stringify(w)))!;
    expect(cup.path.map((m) => m.name)).toEqual(['函館地区 1回戦', '函館地区 2回戦', '3回戦', '4回戦', '準々決勝', '準決勝', '決勝']);
    expect(cup.sim.bracket.zoned).toEqual({ rounds: 2 });
  });

  it('前の版で始めた夏と秋の大会は、前の枠と方式のまま続く', () => {
    const w = own('愛知県', '名古屋');
    const { redraw, ...old } = drawQualifier(w);
    expect(redraw).toBeDefined();
    w.qualifier = old;
    expect(currentQualifier(w)!.sim.bracket.redraw).toBeUndefined();
    const a = own('岡山県', '岡山');
    a.date = { year: 2026, month: 9, day: 4 };
    a.season!.cups.AUTUMN = { year: 2026, v: 2, stages: {} };
    expect(runCup(a, 'AUTUMN', '岡山県', 2026)!.stages[0].groups).toHaveLength(10);
    a.season!.cups.AUTUMN.format = 2;
    a.date = { year: 2026, month: 9, day: 3 };
    expect(runCup(a, 'AUTUMN', '岡山県', 2026)?.stages[0].groups ?? { length: 14 }).toHaveLength(14);
  });
});

describe('抽選をやり直す大会の表', () => {
  /** 先頭から r 回分を、上の学校の勝ちにして進める */
  const play = (b: Bracket, rounds: number) => {
    for (let r = 0; r < rounds; r++) for (const m of b.matches[r]) if (m.a && m.b && !m.winner) reportResult(b, r, m.index, m.a.id);
  };
  const svg = (b: Bracket, pageKey = 'ALL') => bracketPageSvg({ bracket: b, results: new Map(), pageKey, mineId: null, activeKey: null, label: (t) => t.id, prize: '優勝' });

  it('その回が来るまで、並びも対戦相手も出さない', () => {
    for (const p of ['大阪府', '兵庫県', '愛知県', '岐阜県', '和歌山県']) {
      const b = draw(p);
      const first = b.redraw!.from[0];
      expect(svg(b)).toContain('これから抽選');
      expect(drawNote(b, 0)).toContain('抽選します');
      const tags = () => [...svg(b).matchAll(/data-page="([^"]+)"/g)].map((m) => m[1]);
      expect(tags(), p).toEqual([...tags()].sort());
      play(b, first);
      expect(tags(), p).not.toEqual([...tags()].sort());
      play(b, b.rounds);
      expect(svg(b)).not.toContain('これから抽選');
      expect(drawNote(b, b.rounds)).toBe('');
    }
  });

  it('どの学校も、自分のいるブロックのページに出る', () => {
    for (const p of ['大阪府', '兵庫県', '愛知県', '岐阜県', '和歌山県']) {
      const b = draw(p);
      const keys = bracketPages(b).map((x) => x.key);
      expect(new Set(keys).size).toBe(keys.length);
      for (const t of b.slots) if (t) expect(svg(b, pageOfTeam(b, t.id))).toContain(`>${t.id}<`);
    }
  });

  it('前の版のセーブの枠には、地区も抽選のやり直しも付かない', () => {
    const b = bracketOf(draw('愛知県').slots);
    expect(b.redraw).toBeUndefined();
    expect(svg(b)).not.toContain('これから抽選');
  });
});

describe('秋の県予選の地区', () => {
  it('地区の表と形式の地区がそろい、どの地区にも組の数より多くの学校がいる', () => {
    for (const p of PREFECTURES) for (const f of [CUP_FORMATS[p.name].autumn]) {
      if (!f.zones) continue;
      expect(Object.keys(f.zones).sort(), p.name).toEqual(Object.keys(AUTUMN_ZONES[p.name]).sort());
      const count = new Map<string, number>();
      for (const s of schoolsOf(p.name)) count.set(zoneOf(AUTUMN_ZONES[p.name], s), (count.get(zoneOf(AUTUMN_ZONES[p.name], s)) ?? 0) + 1);
      for (const [z, [blocks, revive]] of Object.entries(f.zones)) expect(count.get(z) ?? 0, `${p.name} ${z}`).toBeGreaterThanOrEqual(blocks + revive + (f.exempt ?? 0));
    }
  });

  it('北海道の秋は、10支部から決まった数ずつ、20校が全道大会へ進む', () => {
    const w = world();
    w.date = { year: 2026, month: 9, day: 29 };
    const run = runCup(w, 'AUTUMN', '北海道', schoolYearOf(w.date))!;
    expect(run.done).toBe(true);
    const count: Record<string, number> = {};
    const byId = new Map(schoolsOf('北海道').map((s) => [s.id, s]));
    for (const id of run.order) {
      const z = zoneOf(AUTUMN_ZONES.北海道, byId.get(id)!);
      count[z] = (count[z] ?? 0) + 1;
    }
    expect(count).toEqual({ 札幌: 7, 函館: 2, 室蘭: 2, 小樽: 1, 空知: 1, 旭川: 2, 名寄: 1, 北見: 1, 十勝: 2, 釧根: 1 });
    for (const g of run.stages[0].groups) expect(new Set(g.sim.bracket.slots.flatMap((t) => (t ? [zoneOf(AUTUMN_ZONES.北海道, byId.get(t.id)!)] : []))).size).toBe(1);
  });

  it('岡山は、リーグ1位の14校と、2位の代表決定戦を勝った6校で20校', () => {
    const w = world();
    w.date = { year: 2026, month: 9, day: 29 };
    const run = runCup(w, 'AUTUMN', '岡山県', 2026)!;
    expect(run.stages.map((s) => [s.id, s.groups.length])).toEqual(expect.arrayContaining([['PRE', 14], ['REV', 6], ['MAIN', 1]]));
    expect(run.stages.find((s) => s.id === 'MAIN')!.groups[0].sim.bracket.slots.filter(Boolean)).toHaveLength(20);
  });

  it('地区割りの前の方式も、続きのセーブのために残っている', () => {
    for (const [p, f] of Object.entries(AUTUMN_BEFORE_ZONES)) {
      expect(f.zones).toBeUndefined();
      expect(CUP_FORMATS[p]).toBeDefined();
    }
  });
});

it('夏の方式の説明は、47都道府県とも空でなく、句点が重ならない', () => {
  for (const p of PREFECTURES) expect(summerText(p.name)).toMatch(/^[^。].*[^。]。$/);
});

it('福岡：3回戦までは北部と南部で別に戦い、4回戦はすべて北部対南部、シード16校は3回戦から出る', () => {
  const side = new Map(schoolsOf('福岡県').map((s) => [s.id, s.district]));
  for (const seed of ['a', 'b', 'c']) {
    const b = draw('福岡県', 2026, seed);
    const blocks = inBlocks(b, 8).map((l) => [...new Set(l.map((t) => side.get(t!.id)))]);
    expect(blocks.every((x) => x.length === 1)).toBe(true);
    for (let i = 0; i < blocks.length; i += 2) expect([blocks[i][0], blocks[i + 1][0]].sort()).toEqual(['北部', '南部']);
    const seeds = b.slots.filter((t) => t?.seed);
    expect(seeds).toHaveLength(16);
    for (const t of seeds) expect(enters(b, t!.id)).toBe(3);
  }
  // 実際の組み合わせ（2025・2026年）で確かめた地区
  const at = (n: string) => schoolsOf('福岡県').find((s) => s.id.endsWith(`_${n}`))?.district;
  for (const n of ['東筑紫学園', '須恵', '福岡魁誠', '新宮', '宇美商']) expect(at(n), n).toBe('北部');
  expect(at('山門')).toBe('南部');
});
