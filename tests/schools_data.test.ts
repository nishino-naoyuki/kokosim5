import { opponentPowers } from '../src/core/opponents';
import { powerTotal, RANK_FLOOR, rankAtLeast } from '../src/core/schoolPower';
import { seasonStrength } from '../src/game/strength';
import { describe, expect, it } from 'vitest';
import { SCHOOL_DATA } from '../src/data/schoolData';
import { gameName, swapHead } from '../src/core/schoolNames';
import { PREFECTURES, allSchools, findByRealName, powerRank, schoolsOf, uniformFromCode } from '../src/core/schools';
import { simulateTournament, matchKey } from '../src/core/tournamentSim';
import { champion } from '../src/core/tournament';
import { bracketPageSvg, bracketPages, pageOfTeam } from '../src/ui/bracketView';

const WORLD = { worldSeed: 'w', schoolYear: 2026 };

describe('校名の決め方', () => {
  it('1文字目と2文字目を入れ替え、1文字の校名には「田」をつける', () => {
    expect(gameName('横浜')).toBe('浜横');
    expect(gameName('大阪桐蔭')).toBe('阪大桐蔭');
    expect(gameName('関')).toBe('関田');
    expect(swapHead(gameName('仙台育英'))).toBe('仙台育英');
  });
});

describe('全国の学校データ', () => {
  const all = allSchools();

  it('47都道府県すべてにあり、参加チーム数より少なくない', () => {
    for (const p of PREFECTURES) expect(schoolsOf(p.name).length, p.name).toBeGreaterThanOrEqual(p.count);
    expect(Object.keys(SCHOOL_DATA)).toHaveLength(47);
  });

  it('同じ都道府県に同じ校名がない', () => {
    for (const p of PREFECTURES) {
      const names = schoolsOf(p.name).map((s) => s.name);
      expect(new Set(names).size, p.name).toBe(names.length);
    }
  });

  it('戦力は1〜20、安定度は1〜5、地区とユニフォームが正しい', () => {
    for (const [pref, text] of Object.entries(SCHOOL_DATA)) {
      for (const line of text.trim().split('\n')) expect(line, pref).toMatch(/^[^|]+\|[01]\|[01]\|\d+,\d+,\d+,\d+\|[1-5]\|[RE]\|[NPWAEHS][wicygbsnrlkdxmetpoa]{6}[012][wicygbsnrlkdxmetpoa]{2}\|[K-]\|[^|]*$/);
    }
    for (const s of all) {
      for (const v of Object.values(s.powers)) expect(v >= 1 && v <= 20 && Number.isInteger(v)).toBe(true);
      expect(Object.values(s.uniform).every(Boolean), s.name).toBe(true);
      expect(s.uniform.shirtColor).toBe(s.uniform.pantsColor);
      expect(PREFECTURES.find((p) => p.name === s.prefecture)!.districts).toContain(s.district);
    }
    expect(uniformFromCode('Nwnnnnn2nw').capColor).toBe('#14213d');
  });

  it('S は全国優勝を狙える一握りの学校だけで、C が一番多い', () => {
    const n: Record<string, number> = {};
    for (const s of all) n[powerRank(s.total)] = (n[powerRank(s.total)] ?? 0) + 1;
    expect(n.S / all.length).toBeGreaterThan(0.005);
    expect(n.S / all.length).toBeLessThan(0.02);
    expect(n.C).toBe(Math.max(...Object.values(n)));
  });

  it('ランクはCを真ん中にした釣り鐘の形で、D以下がやや多い', () => {
    const order = RANK_FLOOR.map(([r]) => r);
    for (const term of ['SUMMER', 'AUTUMN'] as const) {
      const n = Object.fromEntries(order.map((r) => [r, 0]));
      for (const s of all) n[seasonStrength('bell', s, { schoolYear: 2028, term }).rank]++;
      const count = order.map((r) => n[r]);
      const mid = order.indexOf('C');
      // C から離れるほど減る
      for (let i = 0; i < mid; i++) expect(count[i], order[i]).toBeLessThan(count[i + 1]);
      for (let i = mid; i + 1 < count.length; i++) expect(count[i + 1], order[i + 1]).toBeLessThan(count[i]);
      const share = (from: number, to: number) => count.slice(from, to).reduce((a, b) => a + b, 0) / all.length;
      expect(share(mid, mid + 1)).toBeGreaterThan(0.38);
      const [high, low] = [share(0, mid), share(mid + 1, 9)];
      expect(low).toBeGreaterThan(high);
      expect(low - high).toBeLessThan(0.12);
    }
  });

  it('この10年の甲子園優勝校はすべてS。佐賀・鳥取・宮崎のように全国で勝てていない県にSはない', () => {
    for (const name of ['花咲徳栄', '大阪桐蔭', '履正社', '智弁和歌山', '仙台育英', '慶応', '京都国際', '沖縄尚学', '東邦', '東海大相模', '山梨学院', '健大高崎', '横浜']) {
      expect(powerRank(findByRealName(name)!.total), name).toBe('S');
    }
    for (const pref of ['佐賀県', '鳥取県', '宮崎県', '長野県']) expect(schoolsOf(pref).filter((s) => powerRank(s.total) === 'S'), pref).toHaveLength(0);
  });

  it('毎年勝っている学校は、強くて安定度も高い', () => {
    for (const [name, pref] of [['大阪桐蔭', '大阪府'], ['仙台育英', '宮城県'], ['横浜', '神奈川県'], ['智弁和歌山', '和歌山県']]) {
      const s = findByRealName(name, pref)!;
      expect(powerRank(s.total), name).toBe('S');
      expect(s.steadiness, name).toBe(5);
      expect(s.basis).toBe('RECORD');
    }
    for (const old of ['旭川大高', '千葉経大付', '早稲田実業', '関東一', '慶應義塾', '県立岐阜商', '福岡工大城東']) expect(findByRealName(old), old).toBeTruthy();
  });
});

describe('大会の計算とトーナメント表', () => {
  it('校数が多い県も少ない県も最後まで決まり、同じ種なら同じ結果になる', () => {
    for (const pref of ['神奈川県', '鳥取県']) {
      const list = schoolsOf(pref);
      const t = simulateTournament(list, 'test', WORLD);
      expect(champion(t.bracket)).toBeTruthy();
      expect(t.results.size).toBe(list.length - 1);
      expect(champion(simulateTournament(list, 'test', WORLD).bracket)!.id).toBe(champion(t.bracket)!.id);
      for (const m of t.bracket.matches.flat()) if (t.results.has(matchKey(m))) expect(m.winner).toBeTruthy();
    }
  });

  it('1枚には最大16校まで。全校がどこかのブロックに1回だけ出る', () => {
    const list = schoolsOf('神奈川県');
    const t = simulateTournament(list, 'test', WORLD);
    const pages = bracketPages(t.bracket);
    const seen = new Map<string, number>();
    for (const p of pages) {
      expect(p.count).toBeLessThanOrEqual(16);
      const svg = bracketPageSvg({ bracket: t.bracket, results: t.results, pageKey: p.key, mineId: null, activeKey: null, label: (x) => x.id, prize: '優勝' });
      expect(svg).not.toMatch(/NaN|undefined/);
      if (p.key !== 'ALL') for (const s of list) if (svg.includes(`>${s.id}<`)) seen.set(s.id, (seen.get(s.id) ?? 0) + (pageOfTeam(t.bracket, s.id) === p.key ? 1 : 100));
    }
    expect(seen.size).toBe(list.length);
    // ブロック勝者の欄にも同じ名前が出るが、出るページは必ず自分のブロックだけ
    expect([...seen.values()].every((n) => n === 1)).toBe(true);
  });

  it('大阪の大会を制するのは、ほとんどがSかAの学校（BやCの優勝は100大会に1回ほど）。途中の試合には、波乱がある', () => {
    const list = schoolsOf('大阪府');
    const far = { games: 0, upsets: 0 };
    const ranks = Array.from({ length: 40 }, (_, i) => {
      const worldSeed = `rank${i}`;
      const total = (s: { id: string }) => powerTotal(opponentPowers(worldSeed, list.find((x) => x.id === s.id)!, { schoolYear: 2026, term: 'SUMMER' }));
      const { bracket } = simulateTournament(list, `r${i}`, { ...WORLD, worldSeed }, 8, total, true);
      for (const m of bracket.matches.flat()) {
        if (!m.a || !m.b || !m.winner) continue;
        const gap = total(m.a) - total(m.b);
        if (Math.abs(gap) < 10) continue;
        far.games++;
        far.upsets += Number((gap > 0) !== (m.winner.id === m.a.id));
      }
      return powerRank(total(champion(bracket)!));
    });
    const top = ranks.filter((r) => rankAtLeast(r, 'A')).length / ranks.length;
    expect(top).toBeGreaterThan(0.75);
    // 総合が10以上ちがう試合での番狂わせ
    expect(far.upsets / far.games).toBeGreaterThan(0.03);
    expect(far.upsets / far.games).toBeLessThan(0.2);
  }, 60000);

  it('強い学校ほど勝ちやすいが、いつも同じ学校が優勝するわけではない', () => {
    const list = schoolsOf('大阪府');
    const champs = Array.from({ length: 12 }, (_, i) => champion(simulateTournament(list, `y${i}`, { ...WORLD, worldSeed: `w${i}` }).bracket)!.id);
    const total = (id: string) => list.find((s) => s.id === id)!.total;
    expect(new Set(champs).size).toBeGreaterThan(1);
    expect(champs.reduce((a, id) => a + total(id), 0) / champs.length).toBeGreaterThan(50);
  });
});
