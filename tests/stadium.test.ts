import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { VENUES } from '../src/render/stadiumVenues';
import { simulateBattedBall } from '../src/core/battedBallPhysics';
import {
  DISTRICT_PREFECTURES,
  FIELDER_CLEARANCE_BACKUP_M,
  FIELDER_CLEARANCE_CATCH_M,
  PRACTICE_STADIUMS,
  PREFECTURE_STADIUMS,
  STADIUMS,
  buildStadium,
  chooseMatchStadium,
  choosePracticeStadium,
  clampFieldPositionToWalls,
  computeStadiumBoundaryMetrics,
  fenceDistance,
  foulWallAt,
  getAllStadiumCatalog,
} from '../src/render/stadium';

describe('球場マスタ ＆ 練習試合・レア球場システム', () => {
  it('練習試合球場A・B・学校球場の基本スペックが仕様通り', () => {
    const a = PRACTICE_STADIUMS.practiceA;
    expect(a.foulLine).toBe(90.0);
    expect(a.center).toBe(120.0);
    expect(a.fenceHeight).toBe(2.0);

    const b = PRACTICE_STADIUMS.practiceB;
    expect(b.foulLine).toBe(85.0);
    expect(b.center).toBe(118.0);
    expect(b.fenceHeight).toBe(3.0);

    const s = PRACTICE_STADIUMS.schoolGround;
    expect(s.isSchoolGround).toBe(true);
    expect(s.fenceHeight).toBe(2.2);
  });

  it('レア球場4種（牢獄・縦長・ヘンテコ・長細）のスペックが仕様通り', () => {
    const prison = PRACTICE_STADIUMS.rarePrison;
    expect(prison.foulLine).toBe(70.0);
    expect(prison.center).toBe(100.0);
    expect(prison.fenceHeight).toBe(20.0);
    expect(prison.isPrison).toBe(true);

    const deep = PRACTICE_STADIUMS.rareDeep;
    expect(deep.foulLine).toBe(120.0);
    expect(deep.center).toBe(126.0);
    expect(deep.fenceHeight).toBe(1.5);

    const weird = PRACTICE_STADIUMS.rareWeird;
    expect(weird.leftFoulLine).toBe(100.0);
    expect(weird.center).toBe(115.0);
    expect(weird.rightFoulLine).toBe(70.0);
    expect(weird.fenceHeight).toBe(3.0);

    const needle = PRACTICE_STADIUMS.rareNeedle;
    expect(needle.foulLine).toBe(80.0);
    expect(needle.center).toBe(150.0);
    expect(needle.fenceHeight).toBe(2.0);
  });

  it('ヘンテコ球場の非対称フェンス距離計算（左100m、中115m、右70m）', () => {
    const weird = PRACTICE_STADIUMS.rareWeird;
    const leftDist = fenceDistance(weird, -Math.PI / 4);
    const centerDist = fenceDistance(weird, 0);
    const rightDist = fenceDistance(weird, Math.PI / 4);

    expect(leftDist).toBeCloseTo(100.0, 1);
    expect(centerDist).toBeCloseTo(115.0, 1);
    expect(rightDist).toBeCloseTo(70.0, 1);

    // 左右対称球場（甲子園：両翼95m・中堅118m）で左中間(-22.5°)と右中間(+22.5°)のフェンス距離が完全一致し110m超のふくらみを持つ
    const koshien = STADIUMS.koshien;
    const leftAlley = fenceDistance(koshien, -Math.PI / 8);
    const rightAlley = fenceDistance(koshien, Math.PI / 8);
    expect(leftAlley).toBeCloseTo(rightAlley, 5);
    expect(leftAlley).toBeGreaterThan(110.5);
  });

  it('練習試合球場抽選：レア球場（各1%）、通常3種（各32%）の確率分布', () => {
    const counts: Record<string, number> = {};
    const N = 10000;
    const rng = new Rng('test-stadium-distribution');

    for (let i = 0; i < N; i++) {
      const s = choosePracticeStadium(rng, '青雲高校');
      const key = s.isPrison
        ? 'PRISON'
        : s.name.includes('縦長')
          ? 'DEEP'
          : s.name.includes('ヘンテコ')
            ? 'WEIRD'
            : s.name.includes('長細')
              ? 'NEEDLE'
              : s.isSchoolGround
                ? 'SCHOOL'
                : s.name.includes('球場A')
                  ? 'PRACTICE_A'
                  : 'PRACTICE_B';
      counts[key] = (counts[key] ?? 0) + 1;
    }

    // レア球場はそれぞれ約1%（0.5%〜1.8%の範囲）
    expect(counts['PRISON'] / N).toBeGreaterThan(0.005);
    expect(counts['PRISON'] / N).toBeLessThan(0.018);
    expect(counts['DEEP'] / N).toBeGreaterThan(0.005);
    expect(counts['DEEP'] / N).toBeLessThan(0.018);
    expect(counts['WEIRD'] / N).toBeGreaterThan(0.005);
    expect(counts['WEIRD'] / N).toBeLessThan(0.018);
    expect(counts['NEEDLE'] / N).toBeGreaterThan(0.005);
    expect(counts['NEEDLE'] / N).toBeLessThan(0.018);

    // 通常球場はそれぞれ約32%（28%〜36%の範囲）
    expect(counts['PRACTICE_A'] / N).toBeGreaterThan(0.28);
    expect(counts['PRACTICE_A'] / N).toBeLessThan(0.36);
    expect(counts['PRACTICE_B'] / N).toBeGreaterThan(0.28);
    expect(counts['PRACTICE_B'] / N).toBeLessThan(0.36);
    expect(counts['SCHOOL'] / N).toBeGreaterThan(0.28);
    expect(counts['SCHOOL'] / N).toBeLessThan(0.36);
  });

  it('公式戦・甲子園・明治神宮・秋季地区大会持ち回りの球場選定が整合する', () => {
    const rng = new Rng('test-official');

    // 春・夏の全国大会：阪神甲子園球場
    const koshien = chooseMatchStadium('KOSHIEN', '福岡県', true, rng);
    expect(koshien.name).toBe('阪神甲子園球場');
    expect(koshien.foulLine).toBe(95.0);

    // 明治神宮野球大会：明治神宮野球場
    const jingu = chooseMatchStadium('JINGU', '東京都', true, rng);
    expect(jingu.name).toBe('明治神宮野球場');
    expect(jingu.center).toBe(120.0);

    // 春・夏・秋の県大会：決勝・準決勝はメイン球場、それ以外はサブ球場
    const fukuokaFinal = chooseMatchStadium('OFFICIAL', '福岡県', true, rng);
    expect(fukuokaFinal.name).toBe('北九州市民球場');

    const fukuokaPrelim = chooseMatchStadium('OFFICIAL', '福岡県', false, rng);
    expect(fukuokaPrelim.name).toBe('春日公園野球場');

    // 秋季地区大会：九州ブロック持ち回りで佐賀県が当番年の場合
    const kyushuDistrictFinal = chooseMatchStadium('DISTRICT', '福岡県', true, rng, undefined, '佐賀県');
    expect(kyushuDistrictFinal.name).toBe('さがみどりの森球場');

    const kyushuDistrictPrelim = chooseMatchStadium('DISTRICT', '福岡県', false, rng, undefined, '佐賀県');
    expect(kyushuDistrictPrelim.name).toBe('鳥栖市民球場');
  });

  it('Three.js球場オブジェクトのビルドが例外なく完了する（学校グラウンド・牢獄含む）', () => {
    const gNormal = buildStadium(PRACTICE_STADIUMS.practiceA);
    expect(gNormal.children.length).toBeGreaterThan(5);

    const gSchool = buildStadium(PRACTICE_STADIUMS.schoolGround);
    expect(gSchool.children.length).toBeGreaterThan(5);

    const gPrison = buildStadium(PRACTICE_STADIUMS.rarePrison);
    expect(gPrison.children.length).toBeGreaterThan(5);
  });

  it('全47都道府県がPREFECTURE_STADIUMSに網羅され、5属性（塀高/色/内野種別/ファウル/バックネット）を持つ', () => {
    const all47 = Object.values(DISTRICT_PREFECTURES).flat();
    expect(all47.length).toBe(47);

    for (const pref of all47) {
      const pair = PREFECTURE_STADIUMS[pref];
      expect(pair, `${pref} missing`).toBeDefined();
      for (const s of [pair.main, pair.sub]) {
        expect(s.fenceHeight).toBeGreaterThan(1.4);
        expect(typeof s.fenceColor).toBe('number');
        expect(['DIRT', 'NATURAL_GRASS', 'ARTIFICIAL_TURF']).toContain(s.infieldSurface);
        expect(['WIDE', 'NORMAL', 'NARROW']).toContain(s.foulTerritorySize);
        expect(['WIDE', 'NORMAL', 'NARROW']).toContain(s.backstopDepthSize);
        expect(s.backstopDistanceMeters).toBeGreaterThan(14);
      }
    }

    const catalog = getAllStadiumCatalog();
    // 練習・レア(7) + 全国(2) + 北北海道(1) + 47都道府県×2(94) = 104、ほかに予選で使われた球場
    expect(catalog.filter((e) => e.spec.kind !== 'MLB' && e.spec.kind !== 'FUTURE').length).toBe(104 + VENUES.length);
    // 球場ビューだけで見る、将来用の国内のプロ球場（福岡のドーム）
    expect(catalog.filter((e) => e.spec.kind === 'FUTURE').length).toBe(1);
    // 球場ビューだけで見る、大リーグの30球場
    expect(catalog.length).toBe(104 + VENUES.length + 30 + 1);
    expect(PREFECTURE_STADIUMS['神奈川県'].main.fenceHeight).toBe(5.0);
    expect(PREFECTURE_STADIUMS['北海道'].main.backstopDistanceMeters).toBe(15.18);
    expect(STADIUMS.koshien.fenceHeight).toBe(2.6);
    expect(STADIUMS.koshien.infieldSurface).toBe('DIRT');
    expect(PREFECTURE_STADIUMS['東京都'].main.infieldSurface).toBe('ARTIFICIAL_TURF');
  });

  it('内野サーフェス（土/人工芝/天然芝）および実測バックネットが物理シミュに影響する', () => {
    const jingu = STADIUMS.jingu; // 人工芝
    const escon = PREFECTURE_STADIUMS['北海道'].main; // 天然芝

    const simTurf = simulateBattedBall({
      exitVelocityKmh: 135,
      launchAngleDeg: 0,
      sprayAngleDeg: -14,
      stadium: jingu,
    });
    const simGrass = simulateBattedBall({
      exitVelocityKmh: 135,
      launchAngleDeg: 0,
      sprayAngleDeg: -14,
      stadium: escon,
    });

    // 人工芝の方が天然芝より減衰が小さく遠くへ転がる
    expect(simTurf.finalDistanceM).toBeGreaterThan(simGrass.finalDistanceM);
  });

  it('役割別クリアランス（捕球野手0.65m／バックアップ0.95m）と全境界の整合クランプが機能する', () => {
    const koshien = STADIUMS.koshien;
    const bm = computeStadiumBoundaryMetrics(koshien);

    // 1. センターフェンス奥（z = -125m, センター118m）→ 0.65m / 0.95m 手前で正確に停止
    const catchCenter = clampFieldPositionToWalls(0, -125, koshien, FIELDER_CLEARANCE_CATCH_M);
    const backupCenter = clampFieldPositionToWalls(0, -125, koshien, FIELDER_CLEARANCE_BACKUP_M);
    expect(catchCenter.clamped).toBe(true);
    expect(Math.hypot(catchCenter.x, catchCenter.z)).toBeCloseTo(koshien.center - 0.65, 2);
    expect(Math.hypot(backupCenter.x, backupCenter.z)).toBeCloseTo(koshien.center - 0.95, 2);

    // 2. 一塁側ファウルスタンド奥（s = 22m, p = 30m）→ 側壁手前 0.65m に直交投影
    const sTarget = 22.0;
    const pDeep = 30.0;
    const foulX = (sTarget + pDeep) * Math.SQRT1_2;
    const foulZ = (-sTarget + pDeep) * Math.SQRT1_2;
    const catchFoul = clampFieldPositionToWalls(foulX, foulZ, koshien, FIELDER_CLEARANCE_CATCH_M);
    expect(catchFoul.clamped).toBe(true);
    const clampedP = (Math.abs(catchFoul.x) + catchFoul.z) * Math.SQRT1_2;
    expect(clampedP).toBeCloseTo(foulWallAt(bm, 1, sTarget) - 0.65, 2);

    // 3. 本塁後方バックネット奥（x = 0, z = +28m）→ バックネット手前 0.65m で停止
    const catchBackstop = clampFieldPositionToWalls(0, 28, koshien, FIELDER_CLEARANCE_CATCH_M);
    expect(catchBackstop.clamped).toBe(true);
    expect(catchBackstop.z).toBeCloseTo(bm.backstopRadius - 0.65, 2);
  });

  it('打球3D衝突：学校球場の外野上部防球金網・ファウル側壁跳ね返り・客席斜面着地が機能する', () => {
    const school = PRACTICE_STADIUMS.schoolGround; // 両翼88m/中堅116m, ラバー塀2.2m + 上部防球金網5.5m (計7.7m)
    // 右翼線寄り（spray 38°、フェンス約90m）へラバー2.2m超・金網7.7m未満（高さ約4.5m）で到達する飛球
    const simNet = simulateBattedBall({
      exitVelocityKmh: 152,
      launchAngleDeg: 22,
      sprayAngleDeg: 38,
      stadium: school,
    });
    expect(simNet.hitFenceWall).toBe(true);
    expect(simNet.clearedFenceHR).toBe(false);
    const netEnd = simNet.samples[simNet.samples.length - 1];
    const fenceAt38 = fenceDistance(school, (38 * Math.PI) / 180);
    expect(Math.hypot(netEnd.x, netEnd.z)).toBeLessThanOrEqual(fenceAt38 + 0.05);

    // 一塁ファウル側壁への低いライナー／ゴロ（金網・側壁で跳ね返り、全フレームで側壁外へ貫通しない）
    const koshien = STADIUMS.koshien;
    const bmK = computeStadiumBoundaryMetrics(koshien);
    const simFoulWall = simulateBattedBall({
      exitVelocityKmh: 138,
      launchAngleDeg: 8,
      sprayAngleDeg: 72,
      stadium: koshien,
    });
    for (const s of simFoulWall.samples) {
      const p = (Math.abs(s.x) + s.z) * Math.SQRT1_2;
      expect(p).toBeLessThanOrEqual(bmK.foulWallOffset + 0.05);
    }
    // 法線方向速度が反転してフィールド側へ跳ね返っていることを確認
    const minOutwardVel = Math.min(
      ...simFoulWall.samples.map((s) => (s.vx + s.vz) * Math.SQRT1_2)
    );
    expect(minOutwardVel).toBeLessThan(0);

    // 特大ホームランは外野スタンド斜面に着地し、地面(y=0.0375)まで貫通落下しない
    const simHR = simulateBattedBall({
      exitVelocityKmh: 168,
      launchAngleDeg: 28,
      sprayAngleDeg: 0,
      stadium: koshien,
    });
    expect(simHR.clearedFenceHR).toBe(true);
    const hrEnd = simHR.samples[simHR.samples.length - 1];
    expect(hrEnd.y).toBeGreaterThan(koshien.fenceHeight);
  });
});
