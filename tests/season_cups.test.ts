import { describe, expect, it } from 'vitest';
import { dateKey, toUtc, type GameDate } from '../src/core/calendar';
import { drawApart, drawLateSeeds, drawTwoDistricts, leagueOf, leagueTable, type Entrant } from '../src/core/cupDraw';
import { Rng } from '../src/core/rng';
import { PREFECTURES, schoolsOf } from '../src/core/schools';
import { champion, generateBracket, type Bracket } from '../src/core/tournament';
import { autumnDates, berths, CUP_FORMATS, hostOf, jinguDates, KINKI_DECIDER, REGION_NAMES, regionPrefs, REGIONS, type Region } from '../src/data/cupFormats';
import { summerAreas, summerOf } from '../src/game/qualifier';
import { runCup, senbatsuField, startSeason, topsOf, type CupRun, type SeasonWorld } from '../src/game/season';
import { createNewGame } from '../src/game/state';

/** 自校は大会に入れない（新しい年度の4月5日の）世界。全国の大会の計算だけを確かめる */
const world = (date: GameDate, seed = 'cups'): SeasonWorld => Object.assign(createNewGame(schoolsOf('鳥取県')[0], null, seed), { date, qualifier: undefined });
const END: GameDate = { year: 2027, month: 4, day: 5 };
const names = PREFECTURES.map((p) => p.name);
const teams = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `t${i}`, name: `t${i}` }));
const ids = (b: Bracket) => b.slots.flatMap((t) => (t ? [t.id] : []));
/** その学校が初めて戦う回（0始まり） */
const firstGame = (b: Bracket, id: string) => b.matches.findIndex((r) => r.some((m) => !m.isBye && (m.a?.id === id || m.b?.id === id)));
const stage = (r: CupRun, id: string) => r.stages.find((s) => s.id === id);

describe('都道府県の方式のデータ', () => {
  it('47都道府県がそろい、出典と説明があって、数のつじつまが合う', () => {
    expect(Object.keys(CUP_FORMATS).sort()).toEqual([...names].sort());
    for (const p of names) {
      const { autumn: f, summer, src } = CUP_FORMATS[p];
      const n = schoolsOf(p).length;
      expect(src.length, p).toBeGreaterThan(0);
      for (const u of src) expect(u, p).toMatch(/^https?:\/\//);
      expect(f.note, p).not.toBe('');
      // 北海道の夏は、シードがあるか確かめられていない
      if (p !== '北海道') expect(summer.seeds, p).toBeGreaterThan(0);
      if (f.type === 'ALL') continue;
      const pre = n - (f.exempt ?? 0);
      expect(f.blocks! * (f.type === 'LEAGUE' ? f.take ?? 2 : 1), p).toBeLessThanOrEqual(pre);
      if (f.type === 'BLOCK') expect(f.blocks! + 2 * (f.revive ?? 0), `${p} 敗者復活の相手が足りる`).toBeLessThanOrEqual(pre);
      if (f.split) expect(f.split.reduce((a, b) => a + b), p).toBe(f.blocks);
    }
    expect(names.filter((p) => CUP_FORMATS[p].summer.from === 2).sort()).toEqual(['愛知県', '東京都', '福岡県'].sort());
  });

  it('どの県も1つの地区に入り、地区大会と選抜の枠が実際の数と合う', () => {
    expect(REGION_NAMES.flatMap((r) => regionPrefs(r, false)).sort()).toEqual([...names].sort());
    const total = (r: (typeof REGION_NAMES)[number], spring: boolean) => regionPrefs(r, spring).reduce((n, p) => n + berths(p, 2026, spring), 0);
    expect(Object.fromEntries(REGION_NAMES.map((r) => [r, total(r, false)]))).toEqual({ 北海道: 20, 東北: 18, 関東: 15, 東京: 64, 北信越: 16, 東海: 12, 近畿: 14, 中国: 16, 四国: 12, 九州: 16 });
    expect(total('関東', true)).toBe(17);
    // 一般枠29＋神宮枠1＋21世紀枠2＝32
    expect(REGION_NAMES.reduce((n, r) => n + REGIONS[r].senbatsu, 0) + 1).toBe(29);
    for (const p of KINKI_DECIDER) expect(berths(p, 2026, false)).toBe(2);
  });
});

describe('組み合わせの抽選', () => {
  it('スーパーシードは3回戦から出て、ほかの学校は遅くとも2回戦から、全校が1回ずつ入る', () => {
    for (const [n, k] of [[176, 8], [140, 9], [133, 7], [70, 8], [200, 16]] as const) {
      for (let seed = 0; seed < 5; seed++) {
        const b = drawLateSeeds(teams(n), k, 2, new Rng(`late${n}/${seed}`))!;
        expect(new Set(ids(b)).size, `${n}`).toBe(n);
        const late = b.slots.flatMap((t) => (t && firstGame(b, t.id) === 2 ? [t.id] : []));
        expect(late.sort()).toEqual(teams(k).map((t) => t.id).sort());
        for (const id of ids(b)) if (!late.includes(id)) expect(firstGame(b, id)).toBeLessThanOrEqual(1);
      }
    }
    // 空き枠が足りないときは、ふつうのシードにまかせる
    expect(drawLateSeeds(teams(120), 7, 2, new Rng('full'))).toBeNull();
  });

  it('福岡の北部と南部は、3回戦まで同じ地区どうしで戦い、4回戦で必ず別の地区と当たる', () => {
    const side = (d: string, n: number) => teams(n).map((t) => ({ id: d + t.id, name: d + t.id }));
    for (let seed = 0; seed < 5; seed++) {
      const b = drawTwoDistricts(side('N', 63), side('S', 72), new Rng(`two${seed}`))!;
      expect(new Set(ids(b)).size).toBe(135);
      for (let i = 0; i < 256; i += 16) {
        const half = (at: number) => new Set(b.slots.slice(at, at + 8).flatMap((t) => (t ? [t.id[0]] : [])));
        expect([...half(i), ...half(i + 8)].sort()).toEqual(['N', 'S']);
      }
      const seeds = ['N', 'S'].flatMap((d) => Array.from({ length: 8 }, (_, i) => `${d}t${i}`));
      for (const id of ids(b)) expect(firstGame(b, id) === 2, id).toBe(seeds.includes(id));
      // 32枠の山に、北と南のシードが1校ずつ
      for (let i = 0; i < 256; i += 32) expect(b.slots.slice(i, i + 32).flatMap((t) => (t?.seed ? [t.id[0]] : [])).sort()).toEqual(['N', 'S']);
    }
    expect(drawTwoDistricts(side('N', 20), side('S', 72), new Rng('x'))).toBeNull();
  });

  it('16シードは、8強までシードどうしが当たらない位置に入る', () => {
    const b = generateBracket(teams(150).map((t, i) => ({ ...t, seed: i < 16 ? i + 1 : undefined })), new Rng('s16'));
    const at = b.slots.flatMap((t, i) => (t?.seed ? [Math.floor(i / (b.size / 16))] : []));
    expect(new Set(at).size).toBe(16);
  });

  it('地区大会は、同じ県の学校を1回戦で当てない', () => {
    for (let seed = 0; seed < 10; seed++) {
      const entrants: Entrant[] = ['a', 'b', 'c', 'd', 'e', 'f'].flatMap((p) => [1, 2, 3].map((place) => ({ team: { id: `${p}${place}`, name: `${p}${place}` }, from: p, place })));
      const b = drawApart(entrants, new Rng(`apart${seed}`));
      expect(new Set(ids(b)).size).toBe(18);
      for (const m of b.matches[0]) if (m.a && m.b) expect(m.a.id[0]).not.toBe(m.b.id[0]);
    }
  });

  it('地区大会は、県の1位どうしが初戦で当たらず、同じ県の1位と2位は左右の山に分かれる', () => {
    const field = (prefs: string, counts: (p: string) => number): Entrant[] => [...prefs].flatMap((p) => Array.from({ length: counts(p) }, (_, i) => ({ team: { id: `${p}${i + 1}`, name: '' }, from: p, place: p === 'a' && !i ? 0 : i + 1 })));
    const place = (id: string) => Number(id[1]);
    for (let seed = 0; seed < 8; seed++) {
      const kyushu = drawApart(field('abcdefgh', () => 2), new Rng(`k${seed}`));
      for (const m of kyushu.matches[0]) expect([place(m.a!.id), place(m.b!.id)].sort()).toEqual([1, 2]);
      const left = ids(kyushu).slice(0, 8).map((x) => x[0]);
      expect(new Set(left).size).toBe(8);
      // 北信越と中国：1位の初戦は3位か4位
      const chugoku = drawApart(field('abcde', (p) => (p === 'a' ? 4 : 3)), new Rng(`c${seed}`), true);
      for (const m of chugoku.matches[0]) if ([m.a, m.b].some((t) => place(t!.id) === 1)) expect(Math.max(place(m.a!.id), place(m.b!.id))).toBeGreaterThanOrEqual(3);
      // 東海と四国：1位の4校は2回戦から、1回戦は2位と3位
      const tokai = drawApart(field('abcd', () => 3), new Rng(`t${seed}`));
      expect(tokai.matches[0].filter((m) => m.isBye).map((m) => place((m.a ?? m.b)!.id))).toEqual([1, 1, 1, 1]);
    }
  });

  it('秋の地区大会は、地区ごとの開催県と日程で行う。日付は、年が変わっても同じ曜日のころになる', () => {
    const md = (r: Region, y: number) => [autumnDates(r, y).draw, ...autumnDates(r, y).days].map((d) => `${d.month}/${d.day}`).join(' ');
    expect(md('九州', 2026)).toBe('10/16 10/24 10/27 10/30 11/1');
    expect(md('東京', 2026)).toBe('9/30 10/3 10/10 10/17 10/24 11/1 11/5');
    expect(['関東', '近畿', '九州', '四国'].map((r) => [hostOf(r as Region, 2026), hostOf(r as Region, 2027)])).toEqual([['群馬県', '千葉県'], ['京都府', '滋賀県'], ['熊本県', '佐賀県'], ['香川県', '徳島県']]);
    for (let y = 2026; y < 2040; y++) for (const r of REGION_NAMES) {
      const { draw, days } = autumnDates(r, y);
      const all = [draw, ...days];
      for (let i = 1; i < all.length; i++) expect(toUtc(all[i])).toBeGreaterThan(toUtc(all[i - 1]));
      expect(draw.month * 100 + draw.day).toBeGreaterThanOrEqual(930);
      expect(toUtc(days.at(-1)!)).toBeLessThan(toUtc(jinguDates(y).draw));
      expect(new Date(toUtc(days[0])).getUTCDay()).toBe(new Date(toUtc(autumnDates(r, 2026).days[0])).getUTCDay());
      expect(jinguDates(y).days.every((d) => d.month === 11)).toBe(true);
    }
    // 開催県が1校多いのは、関東・北信越・中国。ほかの地区は開催県も同じ数
    expect(REGION_NAMES.filter((r) => REGIONS[r].autumn[1] > REGIONS[r].autumn[0])).toEqual(['関東', '北信越', '中国']);
  });

  it('リーグ戦は総当たりで、全校が同じ相手と1回ずつ当たる', () => {
    for (const n of [3, 4, 5, 6]) {
      const b = leagueOf(teams(n));
      const pairs = b.matches.flat().filter((m) => m.a && m.b && !m.isBye).map((m) => [m.a!.id, m.b!.id].sort().join());
      expect(new Set(pairs).size).toBe(pairs.length);
      expect(pairs.length).toBe((n * (n - 1)) / 2);
    }
  });
});

describe('秋の県予選', () => {
  const w = world(END);
  const runs = new Map(names.map((p) => [p, runCup(w, 'AUTUMN', p, 2026)!]));

  it('47都道府県とも、方式どおりの校数で、9月のうちに終わる', () => {
    for (const p of names) {
      const r = runs.get(p)!;
      const f = CUP_FORMATS[p].autumn;
      expect(r?.done, p).toBe(true);
      const count = (id: string) => stage(r, id)?.groups.reduce((n, g) => n + ids(g.sim.bracket).length, 0) ?? 0;
      const all = schoolsOf(p).length - (p === '鳥取県' ? 1 : 0);
      expect(count('PRE'), p).toBe(f.type === 'ALL' ? 0 : all - (f.exempt ?? 0));
      expect(count('MAIN'), p).toBe(f.preOnly ? 0 : f.type === 'BLOCK' ? (f.exempt ?? 0) + f.blocks! + (f.revive ?? 0) : f.type === 'LEAGUE' ? (f.exempt ?? 0) + f.blocks! * (f.take ?? 2) + (f.revive ?? 0) : all);
      expect(stage(r, 'REV')?.groups.length ?? 0, p).toBe(f.revive ?? 0);
      // 日程：3位決定戦は決勝と同じ日。ほかは前の試合から中1日以上
      const days = r.plan.filter((x) => x.id !== 'THIRD').flatMap((x) => x.dates);
      days.forEach((d, i) => {
        expect(d.month, `${p} ${dateKey(d)}`).toBe(9);
        if (i) expect(toUtc(d) - toUtc(days[i - 1]), p).toBeGreaterThanOrEqual(2 * 86_400_000);
      });
    }
  });

  it('予選の勝者と敗者復活の勝者だけが、県大会に進む', () => {
    for (const p of ['宮城県', '千葉県', '静岡県']) {
      const r = runs.get(p)!;
      const main = new Set(ids(stage(r, 'MAIN')!.groups[0].sim.bracket));
      for (const id of ['PRE', 'REV']) for (const g of stage(r, id)!.groups) expect(main.has(champion(g.sim.bracket)!.id), p).toBe(true);
      const exempt = topsOf(w, 'SUMMER', summerAreas(p)[0].id, 2026)!.slice(0, CUP_FORMATS[p].autumn.exempt ?? 0);
      for (const id of exempt) {
        expect(main.has(id)).toBe(true);
        expect(stage(r, 'PRE')!.groups.some((g) => ids(g.sim.bracket).includes(id))).toBe(false);
      }
    }
  });

  it('神奈川はリーグ戦の上位2校、岡山は1位と代表決定戦を勝った2位、鳥取や栃木は予選に負けても県大会に出る', () => {
    for (const p of ['岡山県', '神奈川県']) {
      const r = runs.get(p)!;
      const main = ids(stage(r, 'MAIN')!.groups[0].sim.bracket);
      for (const g of stage(r, 'PRE')!.groups) {
        expect(g.sim.bracket.league).toBe(true);
        const table = leagueTable(g.sim);
        expect(table.map((t) => main.includes(t.team.id))).toEqual(table.map((t, i) => i < 1 || (p === '神奈川県' ? i < 2 : stage(r, 'REV')!.groups.some((x) => champion(x.sim.bracket)!.id === t.team.id))));
      }
    }
    for (const p of ['鳥取県', '栃木県']) {
      const main = stage(runs.get(p)!, 'MAIN')!.groups[0].sim.bracket;
      const seeds = main.slots.filter((t) => t?.seed).map((t) => t!.id);
      for (const g of stage(runs.get(p)!, 'PRE')!.groups) {
        expect(seeds).toContain(champion(g.sim.bracket)!.id);
        for (const id of ids(g.sim.bracket)) expect(ids(main)).toContain(id);
      }
    }
  });

  it('3校以上が地区大会に出る県は、3位決定戦で3位を決める', () => {
    const r = runs.get('宮城県')!;
    expect(r.order[2]).toBe(champion(stage(r, 'THIRD')!.groups[0].sim.bracket)!.id);
    expect(stage(runs.get('山梨県')!, 'THIRD')).toBeUndefined();
  });

  it('途中の日に見た結果が、あとから変わらない', () => {
    for (const p of ['愛知県', '兵庫県', '岡山県']) {
      const mid = runCup({ ...w, season: startSeason({ year: 2026, month: 4, day: 8 }), date: { year: 2026, month: 9, day: 15 } }, 'AUTUMN', p, 2026)!;
      expect(mid.done).toBe(false);
      for (const s of mid.stages) for (const [i, g] of s.groups.entries()) {
        const end = stage(runs.get(p)!, s.id)!.groups[i].sim;
        expect(ids(g.sim.bracket)).toEqual(ids(end.bracket));
        for (const [k, x] of g.sim.results) expect([x.scoreA, x.scoreB]).toEqual([end.results.get(k)!.scoreA, end.results.get(k)!.scoreB]);
      }
    }
  });
});

describe('大会のつながり', () => {
  const w = world(END);

  it('春の上位が夏の、夏の上位が秋の、秋の上位が翌年の春のシードになる', () => {
    const seedsOf = (b: Bracket) => b.slots.flatMap((t) => (t?.seed ? [t] : [])).sort((a, b) => a.seed! - b.seed!).map((t) => t.id);
    const summer = summerOf(w, summerAreas('山梨県')[0], 2026)!.bracket;
    expect(seedsOf(summer)).toEqual(topsOf(w, 'SPRING', '山梨県', 2026)!.slice(0, seedsOf(summer).length));
    expect(seedsOf(summer).length).toBe(8);
    const autumn = stage(runCup(w, 'AUTUMN', '山梨県', 2026)!, 'MAIN')!.groups[0].sim.bracket;
    expect(seedsOf(autumn)).toEqual(topsOf(w, 'SUMMER', '山梨県', 2026)!.slice(0, 8));
    const next = { ...w, date: { year: 2027, month: 6, day: 1 } };
    const spring = stage(runCup(next, 'SPRING', '山梨県', 2027)!, 'MAIN')!.groups[0].sim.bracket;
    expect(seedsOf(spring)).toEqual(topsOf(next, 'AUTUMN', '山梨県', 2026)!.slice(0, 8));
  });

  it('福岡の夏は、北部と南部の春の上位8校ずつが3回戦から出て、4回戦で北部と南部が当たる', () => {
    const b = summerOf(w, summerAreas('福岡県')[0], 2026)!.bracket;
    const north = new Set(schoolsOf('福岡県').filter((s) => s.district === '北部').map((s) => s.id));
    const late = ids(b).filter((id) => firstGame(b, id) >= 2);
    expect([late.length, late.filter((id) => north.has(id)).length]).toEqual([16, 8]);
    for (const m of b.matches[3]) expect(north.has(m.a!.id)).toBe(!north.has(m.b!.id));
    for (const r of [0, 1, 2]) for (const m of b.matches[r]) if (m.a && m.b) expect(north.has(m.a.id)).toBe(north.has(m.b.id));
  });

  it('愛知と東東京の夏は、春の上位校が3回戦から出る。ほかの県にはいない', () => {
    for (const p of ['愛知県', '東京都', '新潟県']) {
      const tops = topsOf(w, 'SPRING', p, 2026)!.slice(0, CUP_FORMATS[p].summer.seeds);
      const late = summerAreas(p).flatMap((a) => {
        const b = summerOf(w, a, 2026)!.bracket;
        return ids(b).filter((id) => firstGame(b, id) >= 2);
      });
      expect(late.sort(), p).toEqual(p === '新潟県' ? [] : tops.filter((id) => p === '愛知県' || schoolsOf(p).find((s) => s.id === id)!.district === '東東京').sort());
    }
  });

  it('県の上位が地区大会へ、地区の優勝10校が神宮へ、32校が選抜へ進む', () => {
    for (const r of REGION_NAMES) {
      const run = runCup(w, 'AUTUMN_AREA', r, 2026)!;
      expect(run.done, r).toBe(true);
      const field = ids(stage(run, 'MAIN')!.groups[0].sim.bracket);
      expect(field.length).toBe(regionPrefs(r, false).reduce((n, p) => n + berths(p, 2026, false), 0) + (r === '近畿' ? 2 : 0));
      if (r !== '北海道' && r !== '東京') for (const p of regionPrefs(r, false)) for (const id of topsOf(w, 'AUTUMN', p, 2026)!.slice(0, berths(p, 2026, false))) expect(field).toContain(id);
    }
    // 近畿の残り2枠は、4府県の3位どうしの決定戦
    const kinki = runCup(w, 'AUTUMN_AREA', '近畿', 2026)!;
    const decider = stage(kinki, 'DECIDER')!;
    expect(decider.groups.flatMap((g) => ids(g.sim.bracket)).sort()).toEqual(KINKI_DECIDER.map((p) => topsOf(w, 'AUTUMN', p, 2026)![2]).sort());

    const jingu = runCup(w, 'JINGU', '', 2026)!;
    expect(ids(stage(jingu, 'MAIN')!.groups[0].sim.bracket).sort()).toEqual(REGION_NAMES.map((r) => topsOf(w, 'AUTUMN_AREA', r, 2026)![0]).sort());
    const field = senbatsuField(w, 2026)!;
    expect(new Set(field).size).toBe(32);
    for (const r of REGION_NAMES) for (const id of topsOf(w, 'AUTUMN_AREA', r, 2026)!.slice(0, REGIONS[r].senbatsu)) expect(field).toContain(id);
    const senbatsu = runCup(w, 'SENBATSU', '', 2026)!;
    expect(ids(stage(senbatsu, 'MAIN')!.groups[0].sim.bracket).sort()).toEqual([...field].sort());
    expect(jingu.plan[0].dates.every((d) => d.month === 11) && senbatsu.plan[0].dates.every((d) => d.year === 2027 && d.month === 3)).toBe(true);
  });
}, 60_000);
