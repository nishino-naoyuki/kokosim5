import { describe, expect, it } from 'vitest';
import { buildFielderMoveProfile, solveSprintTimeForDistance } from '../src/core/abilities';
import {
  calcFielderThrowMetrics,
  calcThrowScatterSigma,
  computeDefenseAlignmentPositions,
  DEFAULT_FIELDER_FULL_ATTRS,
  planOutfieldReturnThrow,
  resolvePhysicalBattedBall,
  samplePhysicalBattedBallLaunch,
  type DefenseRole,
  type FielderFullAttributes,
} from '../src/core/fieldingPhysics';
import { Rng } from '../src/core/rng';
import { createAverageBatter, simulateInnings } from '../src/match/engine';
import { computeInfieldFielderActions } from '../src/render/match3d';
import { STADIUMS } from '../src/render/stadium';

describe('物理主導インプレー打球＆全9野手捕球判定エンジン', () => {
  it('4000打球連続検証：捕っていないのにフライアウトになる矛盾・柵越えフライアウトが0件である', () => {
    const rng = new Rng('strict-physical-invariants-1000');
    // 1000打球では、少ない種類の打球の数が偶然で大きく揺れる
    const N = 4000;
    const stadium = STADIUMS.koshien;
    const batter = createAverageBatter(3);
    batter.abilities.power = 65;
    batter.abilities.contact = 65;
    const align = computeDefenseAlignmentPositions(stadium, 'NORMAL');

    let flyOuts = 0;
    let lineOuts = 0;
    let groundOuts = 0;
    let piercedWithDive = 0;
    let homeRuns = 0;

    for (let i = 0; i < N; i++) {
      const launch = samplePhysicalBattedBallLaunch({
        batter,
        pitcherStuff: 55,
        pitchSpeedKmh: 138,
        zone: 'CENTER',
        tactic: 'NORMAL',
        rng,
      });

      const res = resolvePhysicalBattedBall({
        ...launch,
        stadium,
        defenseShift: 'NORMAL',
        batterSpeed: 55,
        batterAccel: 55,
        batterReaction: 55,
        batterBats: batter.bats,
        outs: 0,
        bases: { b1: false, b2: false, b3: false },
        rng,
      });

      // 1) 柵越えしたフェア打球は100%必ずHR（絶対にFLYOUTにならない）
      if (res.sim.clearedFenceHR && !res.sim.isFoulDirection) {
        expect(res.inPlayOutcome).toBe('HR');
        homeRuns++;
      }

      // 2) フライアウト・ライナーアウトは必ず着弾前・壁衝突前・グラブ捕球高(y>=0.24m)で野手が物理到達している
      if (res.inPlayOutcome === 'FLYOUT' || res.inPlayOutcome === 'LINEOUT') {
        if (res.inPlayOutcome === 'FLYOUT') flyOuts++;
        else lineOuts++;

        expect(res.sim.clearedFenceHR).toBe(false);
        expect(res.interceptPos.y).toBeGreaterThanOrEqual(0.24);
        expect(res.interceptTimeSec).toBeLessThanOrEqual(res.sim.firstImpactTimeSec + 1e-6);
        expect(res.interceptTimeSec).toBeLessThanOrEqual(res.sim.firstWallOrStandTimeSec + 1e-6);

        const fPos = align[res.primaryFielderRole];
        const dist = Math.hypot(res.interceptPos.x - fPos[0], res.interceptPos.z - fPos[2]);
        const profile = buildFielderMoveProfile({ speed: 50, accel: 50, reaction: 50 }, 1.0, true);
        const arriveSec = solveSprintTimeForDistance(Math.max(0, dist - 0.85), profile);
        expect(arriveSec).toBeLessThanOrEqual(res.interceptTimeSec + 0.05);
      }

      if (res.inPlayOutcome === 'GROUNDOUT') {
        groundOuts++;
      }

      // 3) 内野を抜けたゴロ安打では最寄り内野手のダイブ／アプローチ目標 (diveFielderRole) が生成される
      if (res.inPlayOutcome === '1B' && !res.hasInfieldThrow && launch.launchAngleDeg < 8.0) {
        expect(res.diveFielderRole).toBeDefined();
        expect(res.divePos).toBeDefined();
        piercedWithDive++;
      }
    }

    expect(flyOuts / N).toBeGreaterThan(0.08);
    expect(lineOuts / N).toBeGreaterThan(0.015); // 長く測ると約2%
    expect(groundOuts / N).toBeGreaterThan(0.15);
    expect(piercedWithDive / N).toBeGreaterThan(0.02);
    // 甲子園の本塁打は、打球の約0.2%（1試合0.15〜0.29本の実際に合わせた）
    expect(homeRuns / N).toBeGreaterThan(0.0005);
  });

  it('一塁線ゴロで1B・マウンド前バントでP/Cが正しく捕球担当になり、捕球役がベースカバーに上書きされない', () => {
    const stadium = STADIUMS.koshien;
    const align = computeDefenseAlignmentPositions(stadium, 'NORMAL');

    // 1. 一塁線寄りのゴロ（spray +36°）→ 1B が捕球し、P が一塁ベースカバーへ走る
    const firstBaseGrounder = resolvePhysicalBattedBall({
      exitVelocityKmh: 108,
      launchAngleDeg: -4,
      sprayAngleDeg: 36,
      stadium,
      batterSpeed: 50,
      batterAccel: 50,
      batterReaction: 50,
      batterBats: 'R',
      outs: 0,
      bases: { b1: false, b2: false, b3: false },
    });
    expect(firstBaseGrounder.primaryFielderRole).toBe('1B');
    expect(firstBaseGrounder.inPlayOutcome).toBe('GROUNDOUT');

    const plans1B = computeInfieldFielderActions(
      {
        interceptPos: firstBaseGrounder.interceptPos,
        nearestFielderRole: firstBaseGrounder.primaryFielderRole,
        hasInfieldThrow: firstBaseGrounder.hasInfieldThrow,
        isDoublePlay: false,
        inPlayOutcome: firstBaseGrounder.inPlayOutcome,
        stadium,
      },
      align,
    );
    expect(plans1B['1B'].action).toBe('FIELDING');
    expect(plans1B['P'].action).toBe('BASE_COVER');

    // 2. マウンド手前のバント（初速44km/h、仰角-12°、中央寄り）→ P または C が前進捕球する
    const buntPlay = resolvePhysicalBattedBall({
      exitVelocityKmh: 44,
      launchAngleDeg: -12,
      sprayAngleDeg: 5,
      stadium,
      batterSpeed: 50,
      batterAccel: 50,
      batterReaction: 50,
      batterBats: 'R',
      outs: 0,
      bases: { b1: true, b2: false, b3: false },
      isBuntPlay: true,
    });
    expect(['P', 'C']).toContain(buntPlay.primaryFielderRole);

    // 3. 内野ポップフライや左中間CF捕球でも primaryFielderRole の FIELDING が絶対に上書きされない
    const cfLeftCenterPlans = computeInfieldFielderActions(
      {
        interceptPos: { x: -14.0, y: 1.5, z: -85.0 },
        nearestFielderRole: 'CF',
        hasInfieldThrow: false,
        isDoublePlay: false,
        inPlayOutcome: 'FLYOUT',
        stadium,
      },
      align,
    );
    expect(cfLeftCenterPlans['CF'].action).toBe('FIELDING');

    // 4. 三遊間を抜けたヒットで SS/3B が INTERCEPT_ATTEMPT アクションを取る
    const holeHit = resolvePhysicalBattedBall({
      exitVelocityKmh: 148,
      launchAngleDeg: 3,
      sprayAngleDeg: -27.5,
      stadium,
      batterSpeed: 55,
      batterAccel: 55,
      batterReaction: 55,
      batterBats: 'R',
      outs: 0,
      bases: { b1: false, b2: false, b3: false },
    });
    expect(holeHit.inPlayOutcome).toBe('1B');
    expect(holeHit.diveFielderRole).toBeDefined();
    const holePlans = computeInfieldFielderActions(
      {
        interceptPos: holeHit.interceptPos,
        nearestFielderRole: holeHit.primaryFielderRole,
        hasInfieldThrow: holeHit.hasInfieldThrow,
        isDoublePlay: false,
        inPlayOutcome: holeHit.inPlayOutcome,
        stadium,
        diveFielderRole: holeHit.diveFielderRole,
        divePos: holeHit.divePos,
      },
      align,
    );
    expect(holePlans[holeHit.diveFielderRole!].action).toBe('INTERCEPT_ATTEMPT');
  });

  it('高校野球9回シミュレーション統計バランス（平均チーム同士の安打・防御率・本塁打が適正範囲）', () => {
    const rng = new Rng('hs-baseball-balance-check');
    const N = 40;
    let totalHits = 0;
    let totalHR = 0;
    let total2B = 0;
    let totalRuns = 0;

    for (let i = 0; i < N; i++) {
      const r = simulateInnings(
        {
          arm: 50,
          form: 50,
          control: 50,
          breaking: 50,
          stamina: 70,
          guts: 50,
          condition: 0,
          throws: 'R',
        },
        9,
        rng,
      );
      totalHits += r.hits;
      totalHR += r.homeRuns;
      total2B += r.doubles;
      totalRuns += r.runs;
    }

    const avgHitsPer9 = totalHits / N;
    const avgHRPer9 = totalHR / N;
    const avg2BPer9 = total2B / N;
    const avgRunsPer9 = totalRuns / N;

    console.log('PHYSICAL BALANCE (ALL-50, per 9 inn):', {
      avgHitsPer9: Number(avgHitsPer9.toFixed(2)),
      avg2BPer9: Number(avg2BPer9.toFixed(2)),
      avgHRPer9: Number(avgHRPer9.toFixed(2)),
      avgRunsPer9: Number(avgRunsPer9.toFixed(2)),
    });

    // 高校野球9回あたりの標準安打数（約6.5〜11.5本、打率.210〜.320相当）、得点（約2.0〜6.0点）
    expect(avgHitsPer9).toBeGreaterThanOrEqual(6.0);
    expect(avgHitsPer9).toBeLessThanOrEqual(12.0);
    expect(avgRunsPer9).toBeGreaterThanOrEqual(1.8);
    expect(avgRunsPer9).toBeLessThanOrEqual(6.5);
    expect(avg2BPer9).toBeGreaterThanOrEqual(0.5);
  });

  it('守備のうまさ・反応速度に応じて捕球→送球時間が変わり、肩の強さに応じて送球速度と内野安打/アウト判定が変化する', () => {
    const lowM = calcFielderThrowMetrics({ reaction: 10, fielding: 10, arm: 10 });
    const midM = calcFielderThrowMetrics({ reaction: 50, fielding: 50, arm: 50 });
    const highM = calcFielderThrowMetrics({ reaction: 95, fielding: 95, arm: 95 });

    // 1. 捕球→送球リリース時間 (transferSec) が守備力＆反応速度で明確に短縮される
    expect(lowM.transferSec).toBeGreaterThan(1.25);
    expect(midM.transferSec).toBeGreaterThan(0.95);
    expect(midM.transferSec).toBeLessThan(1.08);
    expect(highM.transferSec).toBeLessThan(0.72);

    // 反応速度単独・守備力単独でもそれぞれ transferSec が短縮される
    const fastReact = calcFielderThrowMetrics({ reaction: 90, fielding: 50, arm: 50 });
    const skilledGlove = calcFielderThrowMetrics({ reaction: 50, fielding: 90, arm: 50 });
    expect(fastReact.transferSec).toBeLessThan(midM.transferSec);
    expect(skilledGlove.transferSec).toBeLessThan(midM.transferSec);

    // 2. 高校生基準の送球球速が肩の強さに応じて変化する（約76km/h 〜 平均100km/h 〜 約127km/h）
    expect(lowM.throwSpeedKmh).toBeLessThan(80);
    expect(midM.throwSpeedKmh).toBeGreaterThan(97);
    expect(midM.throwSpeedKmh).toBeLessThan(104);
    expect(highM.throwSpeedKmh).toBeGreaterThan(125);

    // 3. 同一の深い遊撃ゴロで「名手・強肩(92)」なら一塁アウト、「拙守・弱肩(10)」なら内野安打になる
    const stadium = STADIUMS.koshien;
    const makeUniformDef = (val: number): Partial<Record<DefenseRole, FielderFullAttributes>> => {
      const roles: DefenseRole[] = ['P', 'C', '1B', '2B', 'SS', '3B', 'LF', 'CF', 'RF'];
      const out: Partial<Record<DefenseRole, FielderFullAttributes>> = {};
      for (const r of roles) {
        out[r] = {
          speed: 55,
          accel: 55,
          reaction: val,
          judgment: 55,
          fielding: val,
          arm: val,
          control: val,
          guts: val,
        };
      }
      return out;
    };

    const playElite = resolvePhysicalBattedBall({
      exitVelocityKmh: 92,
      launchAngleDeg: -6,
      sprayAngleDeg: -21,
      stadium,
      defenseAttrs: makeUniformDef(92),
      batterSpeed: 65,
      batterAccel: 65,
      batterReaction: 65,
      batterBats: 'L',
      outs: 1,
      bases: { b1: false, b2: false, b3: false },
    });

    const playWeak = resolvePhysicalBattedBall({
      exitVelocityKmh: 92,
      launchAngleDeg: -6,
      sprayAngleDeg: -21,
      stadium,
      defenseAttrs: makeUniformDef(10),
      batterSpeed: 65,
      batterAccel: 65,
      batterReaction: 65,
      batterBats: 'L',
      outs: 1,
      bases: { b1: false, b2: false, b3: false },
    });

    expect(playElite.hasInfieldThrow).toBe(true);
    expect(playWeak.hasInfieldThrow).toBe(true);
    expect(playWeak.throwEndSec! - playElite.throwEndSec!).toBeGreaterThan(0.95);
    expect(playElite.inPlayOutcome).toBe('GROUNDOUT');
    expect(playWeak.inPlayOutcome).toBe('1B');
  });

  it('コントロールと冷静さ(度胸)に応じて送球ブレ幅と悪送球エラー発生率が大きく変化する', () => {
    // 1. コントロールによる基礎ブレ差、および冷静さ(guts)による高プレッシャー時のブレ増幅を検証
    const eliteCalm = calcThrowScatterSigma({ control: 90, guts: 90, pressureLevel: 0.85 });
    const avgNorm = calcThrowScatterSigma({ control: 50, guts: 50, pressureLevel: 0.40 });
    const goodCtrlPanic = calcThrowScatterSigma({ control: 75, guts: 10, pressureLevel: 0.90 });
    const goodCtrlCalm = calcThrowScatterSigma({ control: 75, guts: 90, pressureLevel: 0.90 });
    const wildPanic = calcThrowScatterSigma({ control: 10, guts: 10, pressureLevel: 0.85 });

    expect(eliteCalm.sigmaMetersAt27m).toBeLessThan(0.32);
    expect(avgNorm.sigmaMetersAt27m).toBeGreaterThan(0.75);
    expect(avgNorm.sigmaMetersAt27m).toBeLessThan(1.30);
    expect(goodCtrlPanic.sigmaMetersAt27m).toBeGreaterThan(goodCtrlCalm.sigmaMetersAt27m * 1.5);
    expect(wildPanic.sigmaMetersAt27m).toBeGreaterThan(2.20);

    // 2. 同一の内野ゴロ120試行で、制球10・冷静さ10は悪送球エラーが多発し、制球92・冷静さ92は悪送球0〜極少に抑えられる
    const stadium = STADIUMS.koshien;
    const makeDefWithCtrlGuts = (ctrl: number, guts: number): Partial<Record<DefenseRole, FielderFullAttributes>> => {
      const roles: DefenseRole[] = ['P', 'C', '1B', '2B', 'SS', '3B', 'LF', 'CF', 'RF'];
      const out: Partial<Record<DefenseRole, FielderFullAttributes>> = {};
      for (const r of roles) {
        out[r] = {
          speed: 55,
          accel: 55,
          reaction: 65,
          judgment: 60,
          fielding: 75, // 捕球は上手いのでファンブルはほぼ起きず、送球精度の差が純粋に出る
          arm: 70,
          control: ctrl,
          guts,
        };
      }
      return out;
    };

    const rngWild = new Rng('throw-scatter-wild-120');
    const rngPinpoint = new Rng('throw-scatter-pinpoint-120');
    let wildThrowErrors = 0;
    let pinpointThrowErrors = 0;

    for (let i = 0; i < 120; i++) {
      const rWild = resolvePhysicalBattedBall({
        exitVelocityKmh: 108,
        launchAngleDeg: -5,
        sprayAngleDeg: -18,
        stadium,
        defenseAttrs: makeDefWithCtrlGuts(10, 10),
        batterSpeed: 55,
        batterAccel: 55,
        batterReaction: 55,
        batterBats: 'R',
        outs: 1,
        bases: { b1: false, b2: true, b3: false },
        rng: rngWild,
      });
      if (rWild.inPlayOutcome === 'ERROR' && rWild.hasInfieldThrow && rWild.throwScatter?.isWildError) {
        wildThrowErrors++;
      }

      const rPinpoint = resolvePhysicalBattedBall({
        exitVelocityKmh: 108,
        launchAngleDeg: -5,
        sprayAngleDeg: -18,
        stadium,
        defenseAttrs: makeDefWithCtrlGuts(92, 92),
        batterSpeed: 55,
        batterAccel: 55,
        batterReaction: 55,
        batterBats: 'R',
        outs: 1,
        bases: { b1: false, b2: true, b3: false },
        rng: rngPinpoint,
      });
      if (rPinpoint.inPlayOutcome === 'ERROR' && rPinpoint.hasInfieldThrow) {
        pinpointThrowErrors++;
      }
    }

    expect(wildThrowErrors).toBeGreaterThan(25);
    expect(pinpointThrowErrors).toBeLessThanOrEqual(1);
  });

  it('右中間・左中間深部からの返球は直通レーザーにならず必ず2段階中継リレーになり、肩の強さで中継位置と到達時間が変化する', () => {
    const b2Pos = { x: 0.0, y: 1.15, z: -38.3 };
    const deepRightCenterPos = { x: 26.0, y: 0.05, z: -98.0 }; // 本塁から約101m・二塁から約65m

    const weakOf: FielderFullAttributes = { ...DEFAULT_FIELDER_FULL_ATTRS, arm: 15, control: 45, guts: 45 };
    const strongOf: FielderFullAttributes = { ...DEFAULT_FIELDER_FULL_ATTRS, arm: 90, control: 80, guts: 80 };
    const avgMid: FielderFullAttributes = { ...DEFAULT_FIELDER_FULL_ATTRS };

    const relayWeak = planOutfieldReturnThrow({
      retPos: deepRightCenterPos,
      targetBasePos: b2Pos,
      ofRole: 'RF',
      ofAttrs: weakOf,
      relaySSAttrs: avgMid,
      relay2BAttrs: avgMid,
      receiverFielding: 50,
      isDeepChase: true,
      pressureLevel: 0.6,
      rng: new Rng('relay-weak'),
    });

    const relayStrong = planOutfieldReturnThrow({
      retPos: deepRightCenterPos,
      targetBasePos: b2Pos,
      ofRole: 'RF',
      ofAttrs: strongOf,
      relaySSAttrs: avgMid,
      relay2BAttrs: avgMid,
      receiverFielding: 50,
      isDeepChase: true,
      pressureLevel: 0.6,
      rng: new Rng('relay-strong'),
    });

    // 右中間深部からは強肩(90)であってもイチローばりの直通はせず、必ず二塁手(2B)の中継が入る
    expect(relayWeak.useRelay).toBe(true);
    expect(relayStrong.useRelay).toBe(true);
    expect(relayWeak.relayRole).toBe('2B');
    expect(relayStrong.relayRole).toBe('2B');
    expect(relayWeak.leg2FlightSec).toBeGreaterThan(0.3);
    expect(relayStrong.leg2FlightSec).toBeGreaterThan(0.3);

    // 弱肩(15)の外野手のときほど、中継マン(2B)が外野手側へ深く迎えに行く（二塁からの距離が大きくなる）
    const distRelayFrom2BWeak = Math.hypot(relayWeak.relayPos.x - b2Pos.x, relayWeak.relayPos.z - b2Pos.z);
    const distRelayFrom2BStrong = Math.hypot(relayStrong.relayPos.x - b2Pos.x, relayStrong.relayPos.z - b2Pos.z);
    expect(distRelayFrom2BWeak).toBeGreaterThan(distRelayFrom2BStrong + 6.0);

    // トータル返球時間は強肩(90)の方が明確に速い
    expect(relayWeak.totalThrowAndRelaySec).toBeGreaterThan(relayStrong.totalThrowAndRelaySec + 0.45);
  });
});
