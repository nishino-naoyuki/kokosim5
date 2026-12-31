import { describe, expect, it } from 'vitest';
import { simulateBattedBall } from '../src/core/battedBallPhysics';
import { Rng } from '../src/core/rng';
import { spectatorEyePosition } from '../src/render/cameraViews';
import { groundProfileOf } from '../src/render/groundShape';
import { MLB_PARKS, mlbPark } from '../src/render/mlb';
import { chooseMatchStadium, computeStadiumBoundaryMetrics, fenceDistance, fenceHeightAt, fencePhis, getAllStadiumCatalog, PRACTICE_STADIUMS, PREFECTURE_STADIUMS, STADIUMS } from '../src/render/stadium';
import { standFloorAt } from '../src/render/standShape';
import { getStadiumLook } from '../src/render/stadiumLook';
import { findStadiums } from '../src/render/stadiumTour';
import { VENUES } from '../src/render/stadiumVenues';

const FT = 0.3048;
const rad = (deg: number) => (deg * Math.PI) / 180;
const catalog = getAllStadiumCatalog();

/** 塀に書いてある距離（フィート）の、公表値の両翼と中堅 [左翼, 中堅, 右翼]。中堅は、いちばん深い所ではなく正面 */
const PUBLISHED: Record<string, [number, number]> = {
  cam: [333, 318], fen: [310, 302], nyy: [318, 314], tb: [315, 322], tor: [328, 328],
  cws: [330, 335], cle: [325, 325], det: [342, 330], kc: [330, 330], min: [339, 328],
  hou: [315, 326], laa: [330, 330], ath: [330, 325], sea: [331, 326], tex: [329, 326],
  atl: [335, 325], mia: [344, 335], nym: [335, 330], phi: [329, 330], was: [337, 335],
  wri: [355, 353], cin: [328, 325], mil: [342, 345], pit: [325, 320], stl: [336, 335],
  ari: [330, 334], col: [347, 350], lad: [330, 330], sd: [336, 322], ora: [339, 309],
};

/** 塀のすぐ裏が投球練習場・通り・斜面で、客席のない所。塀より高い 7.5m から見る */
const NO_SEATS = ['nym RIGHT', 'kc RIGHT'];

describe('大リーグの球場', () => {
  it('30球場がそろい、名前が重ならず、一覧ではリーグごとに日本の球場と分かれる', () => {
    expect(MLB_PARKS.length).toBe(30);
    expect(new Set(MLB_PARKS.map((p) => p.id)).size).toBe(30);
    const entries = catalog.filter((e) => e.spec.kind === 'MLB');
    expect(entries.length).toBe(30);
    for (const league of ['ア・リーグ', 'ナ・リーグ']) {
      const own = entries.filter((e) => e.category === `海外・MLB（${league}）`);
      expect(own.length, league).toBe(15);
      expect(own.every((e) => e.prefecture === `MLB ${league}` && e.roleLabel === 'MLB')).toBe(true);
    }
    const others = catalog.filter((e) => e.spec.kind !== 'MLB');
    expect(others.some((e) => e.category.includes('MLB') || e.prefecture.includes('MLB'))).toBe(false);
    expect(others.map((e) => e.spec.name).filter((n) => mlbPark(n))).toEqual([]);
  });

  it('日本語の名前でも、英語の名前・街・球団の名前でも探せる', () => {
    const find = (word: string, area = '') => findStadiums(catalog, area, word).map((i) => catalog[i].spec.name);
    for (const p of MLB_PARKS) {
      expect(find(p.spec.name), p.id).toEqual([p.spec.name]);
      expect(find(p.spec.name.replace(/[・･]/g, '')), p.id).toEqual([p.spec.name]);
      const english = p.spec.note!.split('（')[0];
      expect(find(english), english).toEqual([p.spec.name]);
    }
    expect(find('ドジャース')).toEqual([mlbPark('ドジャー・スタジアム')!.spec.name]);
    expect(find('', 'MLB ア・リーグ').length).toBe(15);
    expect(find('', 'MLB ナ・リーグ').length).toBe(15);
  });

  it('どの試合の会場にも選ばれない', () => {
    const pool = [...Object.values(STADIUMS), ...Object.values(PRACTICE_STADIUMS), ...Object.values(PREFECTURE_STADIUMS).flatMap((p) => [p.main, p.sub]), ...VENUES.map((v) => v.spec)];
    expect(pool.filter((s) => s.kind === 'MLB' || mlbPark(s.name))).toEqual([]);
    const rng = new Rng(2026);
    const prefectures = [...Object.keys(PREFECTURE_STADIUMS), 'MLB ア・リーグ', 'MLB ナ・リーグ', ''];
    for (const kind of ['OFFICIAL', 'PRACTICE', 'KOSHIEN', 'DISTRICT', 'JINGU'] as const) for (const pref of prefectures) for (const top of [false, true]) for (const early of [false, true]) for (let i = 0; i < 12; i++) {
      const s = chooseMatchStadium(kind, pref, top, rng, 'テスト高校', pref || undefined, early);
      expect(s.kind, `${kind} ${pref}`).not.toBe('MLB');
      expect(mlbPark(s.name)).toBeUndefined();
    }
  });

  it('両翼の距離は公表値どおりで、塀の数字は、その場所までの距離と合う', () => {
    for (const p of MLB_PARKS) {
      const [left, right] = PUBLISHED[p.id];
      expect(fenceDistance(p.spec, rad(-45)), p.id).toBeCloseTo(left * FT, 1);
      expect(fenceDistance(p.spec, rad(45)), p.id).toBeCloseTo(right * FT, 1);
      expect(fenceDistance(p.spec, 0), p.id).toBeCloseTo(p.spec.center, 1);
      for (const [deg, text] of p.marks) {
        // 数字を書く場所は、折れ目や手動の得点板をよけて少しずらすことがある
        const near = Math.min(...Array.from({ length: 61 }, (_, i) => (i - 30) / 5).map((d) => Math.abs(fenceDistance(p.spec, rad(Math.max(-45, Math.min(45, deg + d)))) - Number(text) * FT)));
        expect(near, `${p.id} ${text}`).toBeLessThan(1);
      }
    }
  });

  it('描く塀の折れ目と高さは、打球の判定に使う距離・高さと同じ点を通る', () => {
    for (const p of MLB_PARKS) {
      const m = computeStadiumBoundaryMetrics(p.spec);
      const phis = fencePhis(p.spec, m.outfieldMinPhi, m.outfieldMaxPhi, 72);
      for (const [deg, r] of p.spec.fenceLine!) {
        expect(fenceDistance(p.spec, rad(deg)), `${p.id} ${deg}`).toBeCloseTo(r, 6);
        if (Math.abs(deg) < 45) expect(Math.min(...phis.map((f) => Math.abs(f - rad(deg)))), `${p.id} ${deg}`).toBeLessThan(1e-6);
      }
      for (const [deg, h] of p.spec.fenceTops!) {
        expect(fenceHeightAt(p.spec, rad(deg)), `${p.id} ${deg}`).toBeCloseTo(h, 6);
        if (Math.abs(deg) < 45) expect(Math.min(...phis.map((f) => Math.abs(f - rad(deg)))), `${p.id} ${deg}`).toBeLessThan(1e-6);
      }
    }
  });

  it('塀のところで塀より高く飛んでいた打球だけが、本塁打になる', () => {
    let over = 0;
    let wall = 0;
    for (const p of MLB_PARKS) for (const spray of [-41, -30, -18, -7, 4, 16, 28, 40]) for (const speed of [138, 146, 154, 162, 170, 178]) {
      const sim = simulateBattedBall({ exitVelocityKmh: speed, launchAngleDeg: 24, sprayAngleDeg: spray, stadium: p.spec });
      const far = fenceDistance(p.spec, rad(spray));
      const i = sim.samples.findIndex((q) => Math.hypot(q.x, q.z) >= far - 0.35);
      if (i < 0 || sim.samples.slice(0, i).some((q) => q.grounded || q.y < 0.1)) { expect(sim.clearedFenceHR, `${p.id} ${spray} ${speed}`).toBe(false); continue; }
      const gap = sim.samples[i].y - fenceHeightAt(p.spec, rad(spray));
      if (Math.abs(gap) < 0.6) continue;
      expect(sim.clearedFenceHR, `${p.id} ${spray} ${speed} ${gap.toFixed(2)}`).toBe(gap > 0);
      if (gap > 0) over++; else wall++;
    }
    expect(over).toBeGreaterThan(150);
    expect(wall).toBeGreaterThan(30);
  });

  it('ライト側・レフト側の席の目は、壁の裏ではなく客席の上にある', () => {
    for (const p of MLB_PARKS) for (const seat of ['RIGHT', 'LEFT'] as const) {
      const eye = spectatorEyePosition(p.spec, seat);
      const floor = standFloorAt(p.spec, 'OUT', eye.x, eye.z)!;
      if (NO_SEATS.includes(`${p.id} ${seat}`)) { expect(floor, `${p.id} ${seat}`).toBe(0); expect(eye.y).toBeGreaterThan(fenceHeightAt(p.spec, Math.atan2(eye.x, -eye.z)) + 1); continue; }
      expect(floor, `${p.id} ${seat}`).toBeGreaterThan(0);
      expect(eye.y - floor, `${p.id} ${seat}`).toBeGreaterThan(0.8);
    }
  });

  it('得点板・客席・グラウンドの表がそろい、広告に当たる文字を持たない', () => {
    for (const p of MLB_PARKS) {
      const look = getStadiumLook(p.spec)!;
      expect(look, p.id).toBe(p.look);
      // 段が3つ以上あり、足し合わせるとグラウンドを1周より多く囲む。測量の表は、実際の段を1つずつにまとめている
      expect(look.plan!.stands.length, p.id).toBeGreaterThan(3);
      expect(look.plan!.stands.reduce((sum, st) => sum + st.to - st.from, 0), p.id).toBeGreaterThan(360);
      expect(p.build, p.id).toBeTypeOf('function');
      // ファウルグラウンドだけは、写真で測った値（groundPro.ts）に置きかわる
      expect({ ...groundProfileOf(p.spec), foul: 0 }, p.id).toEqual({ ...p.ground, foul: 0 });
      expect(p.marks.every(([, t]) => /^\d{3}$/.test(t)), p.id).toBe(true);
    }
  });
});
