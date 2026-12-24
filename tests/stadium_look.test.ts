import { describe, expect, it } from 'vitest';
import { chooseMatchStadium, computeStadiumBoundaryMetrics, fenceDistance, getAllStadiumCatalog, foulWallAt, PREFECTURE_STADIUMS } from '../src/render/stadium';
import { getStadiumLook, STADIUM_LOOKS } from '../src/render/stadiumLook';
import { VENUES } from '../src/render/stadiumVenues';
import { groundProfileOf, isOnDirt } from '../src/render/groundShape';
import { REGIONAL_GROUNDS } from '../src/render/groundRegional';
import { standFloorAt } from '../src/render/standShape';
import { simulateBattedBall } from '../src/core/battedBallPhysics';
import { Rng } from '../src/core/rng';

const specs = getAllStadiumCatalog().map((e) => e.spec);

describe('球場の外観データ', () => {
  it('公式戦の球場にはすべて個別の外観があり、使われない名前が残っていない', () => {
    const official = specs.filter((s) => s.kind === 'OFFICIAL').map((s) => s.name);
    expect(official.filter((n) => !STADIUM_LOOKS[n])).toEqual([]);
    expect(Object.keys(STADIUM_LOOKS).filter((n) => !official.includes(n))).toEqual([]);
  });

  it('学校の球場とレア球場は従来の作りのまま', () => {
    for (const s of specs) {
      const old = Boolean(s.isSchoolGround) || s.kind === 'RARE';
      expect(getStadiumLook(s) === null, s.name).toBe(old);
    }
  });

  it('客席の奥行き・客の入り・得点板の幅が、組み立てられる範囲に収まる', () => {
    for (const s of specs) {
      const l = getStadiumLook(s);
      if (!l) continue;
      expect(l.seats.length, s.name).toBeGreaterThan(0);
      expect(l.depth, s.name).toBeGreaterThanOrEqual(6);
      expect(l.depth, s.name).toBeLessThanOrEqual(32);
      expect(l.reach, s.name).toBeGreaterThan(20);
      expect(l.crowd, s.name).toBeGreaterThan(0);
      expect(l.crowd, s.name).toBeLessThanOrEqual(1);
      // 高く掲げる大型ビジョンは、外野席の上に張り出すほど広い
      expect(l.board.width, s.name).toBeLessThanOrEqual(l.board.up || l.board.twin ? 56 : 36);
    }
  });
});

describe('予選で使われた球場', () => {
  it('47都道府県すべてにあり、名前が重ならず、収容人数を持つ', () => {
    const names = VENUES.map((v) => v.spec.name);
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
    for (const v of VENUES) {
      expect(PREFECTURE_STADIUMS[v.prefecture], v.spec.name).toBeDefined();
      expect(v.spec.capacity, v.spec.name).toBeGreaterThan(0);
      expect(v.spec.foulLine, v.spec.name).toBeGreaterThanOrEqual(85);
      expect(v.spec.center, v.spec.name).toBeGreaterThan(v.spec.foulLine);
    }
  });

  it('1〜4回戦では県内のどの球場にもなり、準決勝・決勝はメイン球場のまま', () => {
    const rng = new Rng(5);
    const want = new Set(['神奈川県'].flatMap((p) => [PREFECTURE_STADIUMS[p].sub.name, ...VENUES.filter((v) => v.prefecture === p).map((v) => v.spec.name)]));
    const got = new Set<string>();
    for (let i = 0; i < 600; i++) got.add(chooseMatchStadium('OFFICIAL', '神奈川県', false, rng, undefined, undefined, true).name);
    expect(got).toEqual(want);
    expect(chooseMatchStadium('OFFICIAL', '神奈川県', true, rng, undefined, undefined, true).name).toBe(PREFECTURE_STADIUMS['神奈川県'].main.name);
  });
});

describe('実測したフェンスの曲線', () => {
  it('両翼・中堅・測った点を必ず通り、途中で行き過ぎない', () => {
    const measured = specs.filter((s) => s.fenceCurve);
    expect(measured.length).toBeGreaterThan(8);
    for (const s of measured) {
      const at = (deg: number) => fenceDistance(s, (deg * Math.PI) / 180);
      const pts: [number, number][] = [[-45, s.leftFoulLine ?? s.foulLine], [0, s.center], [45, s.rightFoulLine ?? s.foulLine], ...s.fenceCurve!];
      for (const [deg, d] of pts) expect(at(deg), `${s.name} ${deg}`).toBeCloseTo(d, 6);
      const sorted = [...pts].sort((a, b) => a[0] - b[0]);
      for (let i = 1; i < sorted.length; i++) {
        const [lo, hi] = [Math.min(sorted[i - 1][1], sorted[i][1]), Math.max(sorted[i - 1][1], sorted[i][1])];
        for (let k = 0; k <= 8; k++) {
          const d = at(sorted[i - 1][0] + ((sorted[i][0] - sorted[i - 1][0]) * k) / 8);
          expect(d).toBeGreaterThanOrEqual(lo - 1e-6);
          expect(d).toBeLessThanOrEqual(hi + 1e-6);
        }
      }
    }
  });
});

describe('球場の形と判定の一致', () => {
  it('捕手の後ろの壁の高さは外観データと同じ', () => {
    for (const s of specs) {
      const l = getStadiumLook(s);
      if (l) expect(computeStadiumBoundaryMetrics(s).backstopWallHeight, s.name).toBeCloseTo(l.backstop.h, 6);
    }
  });

  it('外野席に落ちる高さはフェンス際から奥へ下がらず、スタンドの外は地面', () => {
    for (const s of specs) {
      const l = getStadiumLook(s);
      if (!l || l.outfield === 'NONE') continue;
      const phi = (20 * Math.PI) / 180;
      const at = (d: number) => {
        const r = fenceDistance(s, phi) + d;
        return standFloorAt(s, 'OUT', r * Math.sin(phi), -r * Math.cos(phi))!;
      };
      expect(at(6), s.name).toBeGreaterThanOrEqual(at(1) - 1e-6);
      expect(at(60), s.name).toBe(0);
    }
  });

  it('土と芝の境目は、実際の球場の形どおり', () => {
    const at = (spec: (typeof specs)[number], s: number, p: number) => isOnDirt(spec, (s + p) * Math.SQRT1_2, (-s + p) * Math.SQRT1_2);
    const byName = (n: string) => specs.find((s) => s.name.startsWith(n))!;
    const [koshien, jingu, nagoya, mazda] = ['阪神甲子園', '明治神宮', 'バンテリン', 'MAZDA'].map(byName);
    // 甲子園：土は本塁の後ろ12mまでと、ラインの外13mまで。その先は芝で、フェンスぎわは人工芝
    expect(isOnDirt(koshien, 0, 10)).toBe(true);
    expect(isOnDirt(koshien, 0, 14)).toBe(false);
    expect(at(koshien, 20, 11)).toBe(true);
    expect(at(koshien, 20, 15)).toBe(false);
    expect(isOnDirt(koshien, 0, -52)).toBe(true);
    expect(isOnDirt(koshien, 0, -115)).toBe(false);
    // 神宮：二塁の後ろは弧の形の土、投手と塁のあいだは芝
    expect(isOnDirt(jingu, 0, -44)).toBe(true);
    expect(isOnDirt(jingu, 8, -24)).toBe(false);
    // バンテリンドーム：塁のまわりだけ土
    expect(isOnDirt(nagoya, 0, -39)).toBe(true);
    expect(isOnDirt(nagoya, 0, -44)).toBe(false);
    // マツダ：フェンスぎわと、ファウル側の壁ぎわも土
    expect(isOnDirt(mazda, 0, -119)).toBe(true);
    expect(isOnDirt(mazda, 0, -100)).toBe(false);
    expect(at(mazda, 24, 10)).toBe(true);
  });

  it('地方球場の土は、投手を中心にした円。ファウルゾーンまで土の球場だけ、壁まで続く', () => {
    const at = (spec: (typeof specs)[number], s: number, p: number) => isOnDirt(spec, (s + p) * Math.SQRT1_2, (-s + p) * Math.SQRT1_2);
    const byName = (n: string) => specs.find((s) => s.name.startsWith(n))!;
    const [hachioji, maishima] = ['スリーボンドスタジアム八王子', '大阪シティ信用金庫'].map(byName);
    expect(isOnDirt(hachioji, 0, 9)).toBe(true);
    expect(isOnDirt(hachioji, 0, 13)).toBe(false);
    expect(isOnDirt(hachioji, 0, -46)).toBe(true);
    expect(isOnDirt(hachioji, 0, -49)).toBe(false);
    expect(at(hachioji, 32, 12)).toBe(false);
    expect(at(maishima, 32, 12)).toBe(true);
  });

  it('グラウンドの表の名前はすべて実在し、内野の種類と土の形が食い違わない', () => {
    const names = new Set(specs.map((s) => s.name));
    expect(Object.keys(REGIONAL_GROUNDS).filter((n) => !names.has(n))).toEqual([]);
    for (const s of specs) {
      const g = groundProfileOf(s);
      expect(Boolean(g), s.name).toBe(getStadiumLook(s) !== null);
      if (g) expect(['ROUND', 'FULL', 'EGG'].includes(g.infield.k), s.name).toBe((s.infieldSurface ?? 'DIRT') === 'DIRT');
    }
  });

  it('捕手の後ろの壁は、写真で確かめた球場を除いて、白くない', () => {
    const luma = (c: number) => 0.3 * ((c >> 16) & 255) + 0.59 * ((c >> 8) & 255) + 0.11 * (c & 255);
    for (const s of specs) {
      const b = getStadiumLook(s)?.backstop;
      if (b && !b.seen) expect(luma(b.color ?? s.fenceColor ?? 0xffffff), s.name).toBeLessThan(150);
    }
  });

  it('公式戦球場のファウルゾーンはポールへ向けて狭まり、学校の球場は平行のまま', () => {
    for (const s of specs) {
      const m = computeStadiumBoundaryMetrics(s);
      for (const sign of [-1, 1] as const) {
        const end = sign < 0 ? m.leftSideWallEndS : m.rightSideWallEndS;
        let before = Infinity;
        for (let k = 0; k <= 20; k++) {
          const p = foulWallAt(m, sign, m.sideWallStartS + ((end - m.sideWallStartS) * k) / 20);
          expect(p, s.name).toBeLessThanOrEqual(before + 1e-9);
          expect(p, s.name).toBeGreaterThan(1);
          before = p;
        }
        if (getStadiumLook(s)) expect(before, s.name).toBeLessThan(7);
        else expect(before, s.name).toBe(m.foulWallOffset);
      }
    }
  });

  it('狭まっていく壁に当たった打球は、壁の外へ抜けない', () => {
    for (const s of specs.filter((x) => getStadiumLook(x)).slice(0, 40)) {
      const m = computeStadiumBoundaryMetrics(s);
      for (const spray of [-56, -50, 48, 53, 60]) {
        const sim = simulateBattedBall({ exitVelocityKmh: 150, launchAngleDeg: 3, sprayAngleDeg: spray, stadium: s });
        for (const q of sim.samples) {
          const along = (Math.abs(q.x) - q.z) * Math.SQRT1_2;
          const p = (Math.abs(q.x) + q.z) * Math.SQRT1_2;
          if (along > m.sideWallStartS) expect(p, `${s.name} ${spray}`).toBeLessThanOrEqual(foulWallAt(m, q.x < 0 ? -1 : 1, along) + 0.05);
        }
      }
    }
  });

  it('上側が網のフェンスでは、網に当たった打球がラバーより手前に落ちる', () => {
    const jingu = specs.find((s) => s.name === '明治神宮野球場')!;
    expect(jingu.fenceSolid).toBeLessThan(jingu.fenceHeight);
    let seen = 0;
    for (let v = 120; v <= 165; v += 0.5) {
      for (const angle of [16, 19, 22, 25]) {
        const shot = { exitVelocityKmh: v, launchAngleDeg: angle, sprayAngleDeg: 0 };
        const net = simulateBattedBall({ ...shot, stadium: jingu });
        const pad = simulateBattedBall({ ...shot, stadium: { ...jingu, fenceSolid: undefined } });
        expect(net.clearedFenceHR).toBe(pad.clearedFenceHR);
        expect(net.hitFenceWall).toBe(pad.hitFenceWall);
        const back = (r: typeof net) => Math.hypot(r.samples.at(-1)!.x, r.samples.at(-1)!.z);
        if (Math.abs(back(net) - back(pad)) > 1) {
          seen++;
          expect(back(net)).toBeGreaterThan(back(pad));
        }
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
});
