import { describe, expect, it } from 'vitest';
import { simulateBattedBall } from '../src/core/battedBallPhysics';
import { Rng } from '../src/core/rng';
import { spectatorEyePosition } from '../src/render/cameraViews';
import { groundProfileOf } from '../src/render/groundShape';
import { FUTURE_PARKS, isParkKind, MLB_PARKS, mlbPark, parkOf } from '../src/render/mlb';
import { FUKUOKA } from '../src/render/mlb/fukuoka';
import { chooseMatchStadium, computeStadiumBoundaryMetrics, fenceDistance, fenceHeightAt, fencePhis, foulWallAt, getAllStadiumCatalog, PRACTICE_STADIUMS, PREFECTURE_STADIUMS, STADIUMS } from '../src/render/stadium';
import { standFloorAt } from '../src/render/standShape';
import { getStadiumLook } from '../src/render/stadiumLook';
import { findStadiums } from '../src/render/stadiumTour';
import { VENUES } from '../src/render/stadiumVenues';

const rad = (deg: number) => (deg * Math.PI) / 180;
const catalog = getAllStadiumCatalog();
const { spec } = FUKUOKA;

describe('みずほPayPayドーム福岡（将来用の球場）', () => {
  it('一覧に将来用として1つだけ載り、大リーグの球場とは分かれる', () => {
    const entries = catalog.filter((e) => e.spec.kind === 'FUTURE');
    expect(entries.map((e) => e.spec.name)).toEqual(['みずほPayPayドーム福岡']);
    expect(entries[0].category).toBe('国内プロ（将来用）');
    expect(entries[0].roleLabel).toBe('将来用');
    expect(FUTURE_PARKS).toEqual([FUKUOKA]);
    expect(MLB_PARKS).not.toContain(FUKUOKA);
    expect(mlbPark(spec.name)).toBeUndefined();
    expect(parkOf(spec)).toBe(FUKUOKA);
    expect(catalog.filter((e) => isParkKind(e.spec)).length).toBe(31);
  });

  it('いまの名前でも、前の名前でも、英語の名前でも探せる', () => {
    for (const word of ['みずほPayPayドーム福岡', 'みずほPayPayドーム', '福岡PayPayドーム', 'ヤフオク', 'ヤフードーム', '福岡ドーム', 'Mizuho PayPay Dome']) {
      const found = findStadiums(catalog, '', word).map((i) => catalog[i].spec.name);
      expect(found, word).toContain(spec.name);
    }
  });

  it('どの試合の会場にも選ばれない', () => {
    const pool = [...Object.values(STADIUMS), ...Object.values(PRACTICE_STADIUMS), ...Object.values(PREFECTURE_STADIUMS).flatMap((p) => [p.main, p.sub]), ...VENUES.map((v) => v.spec)];
    expect(pool.filter((s) => s.kind === 'FUTURE' || s.name === spec.name)).toEqual([]);
    const rng = new Rng(1993);
    for (const kind of ['OFFICIAL', 'PRACTICE', 'KOSHIEN', 'DISTRICT', 'JINGU'] as const) for (const pref of [...Object.keys(PREFECTURE_STADIUMS), '国内プロ（将来用）', '']) for (const top of [false, true]) for (const early of [false, true]) for (let i = 0; i < (pref === '福岡県' ? 60 : 8); i++) {
      const s = chooseMatchStadium(kind, pref, top, rng, 'テスト高校', pref || undefined, early);
      expect(isParkKind(s), `${kind} ${pref}`).toBe(false);
    }
  });

  it('塀は公表値どおり（両翼100m・中堅122m・左右中間約110m・高さ4.2m）で、見た目の折れ目と判定が同じ点を通る', () => {
    expect(fenceDistance(spec, rad(-45))).toBeCloseTo(100, 6);
    expect(fenceDistance(spec, rad(45))).toBeCloseTo(100, 6);
    expect(fenceDistance(spec, 0)).toBeCloseTo(122, 6);
    for (const s of [-1, 1]) expect(Math.abs(fenceDistance(spec, rad(s * 22.5)) - 110)).toBeLessThanOrEqual(1);
    const m = computeStadiumBoundaryMetrics(spec);
    const phis = fencePhis(spec, m.outfieldMinPhi, m.outfieldMaxPhi, 72);
    for (const [deg, r] of spec.fenceLine!) {
      expect(fenceDistance(spec, rad(deg))).toBeCloseTo(r, 6);
      expect(fenceHeightAt(spec, rad(deg))).toBeCloseTo(4.2, 6);
      if (Math.abs(deg) < 45) expect(Math.min(...phis.map((f) => Math.abs(f - rad(deg))))).toBeLessThan(1e-6);
    }
    expect(spec.fenceSolid).toBe(2.7);
  });

  it('本塁打は、低い前の柵を越えたかどうかで決まる', () => {
    let over = 0;
    let wall = 0;
    for (const spray of [-41, -30, -22, -10, 0, 12, 22, 33, 40]) for (let speed = 134; speed <= 178; speed += 4) {
      const sim = simulateBattedBall({ exitVelocityKmh: speed, launchAngleDeg: 24, sprayAngleDeg: spray, stadium: spec });
      const far = fenceDistance(spec, rad(spray));
      const i = sim.samples.findIndex((q) => Math.hypot(q.x, q.z) >= far - 0.35);
      if (i < 0 || sim.samples.slice(0, i).some((q) => q.grounded || q.y < 0.1)) { expect(sim.clearedFenceHR, `${spray} ${speed}`).toBe(false); continue; }
      const gap = sim.samples[i].y - 4.2;
      if (Math.abs(gap) < 0.6) continue;
      expect(sim.clearedFenceHR, `${spray} ${speed} ${gap.toFixed(2)}`).toBe(gap > 0);
      if (gap > 0) over++; else wall++;
    }
    expect(over).toBeGreaterThan(15);
    expect(wall).toBeGreaterThan(3);
  });

  it('せり出した内野席の前の壁は、平面図で読んだ点を通り、先へ行くほどラインに近づく', () => {
    const m = computeStadiumBoundaryMetrics(spec);
    const drawn = groundProfileOf(spec)!.foul!.drawn!;
    for (const [i, side] of [[0, -1], [1, 1]] as const) {
      let last = Infinity;
      for (const [s, p] of drawn[i].slice(0, -1)) {
        expect(foulWallAt(m, side, s), `s=${s}`).toBeCloseTo(p, 1);
        expect(p).toBeLessThanOrEqual(last);
        last = p;
      }
    }
  });

  it('せり出した内野席の前の壁は、2026年の場内写真から求めた位置と1.6m以内で合う', () => {
    const m = computeStadiumBoundaryMetrics(spec);
    // 塁・マウンド・白線の写り方からカメラの位置を求め、壁の上端（高さ1.1m）を地面の座標へ直した値。
    // コーチスボックスの線（実寸4.57m）が5.05mに出るので、その比で縮めてある
    for (const [s, p] of [[37.6, 11.4], [41.7, 8.8], [49, 5.8], [56, 4.2], [62, 2.5], [71, 2.5]]) expect(Math.abs(foulWallAt(m, 1, s) - p), `s=${s}`).toBeLessThan(1.6);
  });

  it('ほかの球場には、客席を測ったときの折れ線の壁がない', () => {
    for (const e of catalog) if (e.spec !== spec) expect(computeStadiumBoundaryMetrics(e.spec).foulLine, e.spec.name).toBeUndefined();
  });

  it('ライト側・レフト側の席の目は客席の上にあり、広告に当たる文字を持たない', () => {
    for (const seat of ['RIGHT', 'LEFT'] as const) {
      const eye = spectatorEyePosition(spec, seat);
      const floor = standFloorAt(spec, 'OUT', eye.x, eye.z)!;
      expect(floor, seat).toBeGreaterThan(0);
      expect(eye.y - floor, seat).toBeGreaterThan(0.8);
    }
    expect(getStadiumLook(spec)).toBe(FUKUOKA.look);
    expect(FUKUOKA.marks.every(([, t]) => /^\d{3}$/.test(t))).toBe(true);
  });
});
