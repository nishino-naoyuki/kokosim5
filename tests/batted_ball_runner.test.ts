import { describe, it, expect } from 'vitest';
import {
  calcFirstBaseArrivalSec,
  estimate50mTimeSec,
  buildFielderMoveProfile,
  evaluateFielderMovement,
} from '../src/core/abilities';
import {
  calcSpeedScaledTrailLength,
  sampleSpeedScaledTrail,
  simulateBattedBall,
} from '../src/core/battedBallPhysics';
import { PRACTICE_STADIUMS, STADIUMS } from '../src/render/stadium';

describe('Runner 1B arrival time model', () => {
  it('all-50 average player reaches 1B in realistic high-school/pro average range (R ~4.2-4.4s, L ~4.0-4.2s)', () => {
    const rTime = calcFirstBaseArrivalSec(50, 50, 50, 'R');
    const lTime = calcFirstBaseArrivalSec(50, 50, 50, 'L');
    const run50 = estimate50mTimeSec(50, 50);

    expect(rTime).toBeGreaterThanOrEqual(4.2);
    expect(rTime).toBeLessThanOrEqual(4.42);
    expect(lTime).toBeGreaterThanOrEqual(4.0);
    expect(lTime).toBeLessThanOrEqual(4.22);
    expect(rTime - lTime).toBeGreaterThanOrEqual(0.15);
    expect(run50).toBeGreaterThanOrEqual(6.4);
    expect(run50).toBeLessThanOrEqual(7.1);
  });

  it('scales properly from slow (20) to elite speedster (90)', () => {
    const slowR = calcFirstBaseArrivalSec(20, 20, 20, 'R');
    const fastR = calcFirstBaseArrivalSec(90, 90, 90, 'R');
    const fastL = calcFirstBaseArrivalSec(90, 90, 90, 'L');

    expect(slowR).toBeGreaterThan(4.6);
    expect(fastR).toBeLessThanOrEqual(3.98);
    expect(fastL).toBeLessThanOrEqual(3.82);
  });
});

describe('Realistic 3D batted ball physics', () => {
  const std = PRACTICE_STADIUMS.practiceA; // 90m / 120m

  it('launches a 162km/h 28deg drive to realistic deep/HR distance (~110-130m) and multi-second hang time', () => {
    const sim = simulateBattedBall({
      exitVelocityKmh: 162,
      launchAngleDeg: 28,
      sprayAngleDeg: 0,
      stadium: std,
    });
    expect(sim.carryDistanceM).toBeGreaterThan(108);
    expect(sim.carryDistanceM).toBeLessThan(135);
    expect(sim.firstImpactTimeSec).toBeGreaterThan(3.8);
    expect(sim.apexHeightM).toBeGreaterThan(22);
  });

  it('produces realistic infield grounder bounces on dirt and decelerates on grass', () => {
    const grounder = simulateBattedBall({
      exitVelocityKmh: 142,
      launchAngleDeg: -4,
      sprayAngleDeg: -16,
      stadium: std,
    });
    expect(grounder.bounces.length).toBeGreaterThanOrEqual(2);
    expect(grounder.bounces[0].surface).toBe('DIRT');
    expect(grounder.firstImpactTimeSec).toBeLessThan(0.5);
    expect(grounder.finalDistanceM).toBeGreaterThan(20);
    expect(grounder.finalDistanceM).toBeLessThan(70);
  });

  it('rebounds off outfield wall when below fenceHeight', () => {
    const lineDrive = simulateBattedBall({
      exitVelocityKmh: 158,
      launchAngleDeg: 13,
      sprayAngleDeg: 22,
      stadium: std,
    });
    expect(lineDrive.clearedFenceHR).toBe(false);
    expect(lineDrive.firstImpactTimeSec).toBeGreaterThan(1.5);
  });

  it('scales trajectory trail length proportionally to current velocity and clears after intercept', () => {
    expect(calcSpeedScaledTrailLength(46)).toBeGreaterThan(16);
    expect(calcSpeedScaledTrailLength(22)).toBeLessThan(8);
    expect(calcSpeedScaledTrailLength(0.8)).toBe(0);

    const fastSim = simulateBattedBall({
      exitVelocityKmh: 165,
      launchAngleDeg: 20,
      sprayAngleDeg: -10,
      stadium: std,
    });
    const slowSim = simulateBattedBall({
      exitVelocityKmh: 92,
      launchAngleDeg: -2,
      sprayAngleDeg: 14,
      stadium: std,
    });

    const polyLen = (pts: { x: number; y: number; z: number }[]) => {
      let len = 0;
      for (let i = 1; i < pts.length; i++) {
        len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y, pts[i].z - pts[i - 1].z);
      }
      return len;
    };

    const fastTrailLen = polyLen(sampleSpeedScaledTrail(fastSim, 0.7, 3.0));
    const slowEarlyLen = polyLen(sampleSpeedScaledTrail(slowSim, 0.35, 3.0));
    const slowLateLen = polyLen(sampleSpeedScaledTrail(slowSim, 2.2, 3.0));
    const vanishedAfterCatch = sampleSpeedScaledTrail(fastSim, 3.35, 3.0, 0.28);

    expect(fastTrailLen).toBeGreaterThan(12);
    expect(fastTrailLen).toBeGreaterThan(slowEarlyLen * 1.8);
    expect(slowLateLen).toBeLessThan(slowEarlyLen);
    expect(vanishedAfterCatch.length).toBe(0);
  });
});

import { shouldTriggerFirstBaseCrucialCamera, computeInfieldFielderActions } from '../src/render/match3d';

describe('1B crucial close-up camera trigger policy', () => {
  it('keeps routine groundouts and non-infield-throw plays on wide camera', () => {
    expect(
      shouldTriggerFirstBaseCrucialCamera({
        inPlayOutcome: 'GROUNDOUT',
        hasInfieldThrow: true,
        isDoublePlay: false,
        isFinalOut: false,
        closePlayMarginSec: 0.42,
      })
    ).toBe(false);

    expect(
      shouldTriggerFirstBaseCrucialCamera({
        inPlayOutcome: '1B',
        hasInfieldThrow: false,
        isDoublePlay: false,
        isFinalOut: true,
        closePlayMarginSec: 0.05,
      })
    ).toBe(false);
  });

  it('triggers 1B close-up for double plays, final crucial outs, and bang-bang close plays', () => {
    expect(
      shouldTriggerFirstBaseCrucialCamera({
        inPlayOutcome: 'DOUBLE_PLAY',
        hasInfieldThrow: true,
        isDoublePlay: true,
        isFinalOut: false,
        closePlayMarginSec: 0.35,
      })
    ).toBe(true);

    expect(
      shouldTriggerFirstBaseCrucialCamera({
        inPlayOutcome: 'GROUNDOUT',
        hasInfieldThrow: true,
        isDoublePlay: false,
        isFinalOut: true,
        closePlayMarginSec: 0.5,
      })
    ).toBe(true);

    expect(
      shouldTriggerFirstBaseCrucialCamera({
        inPlayOutcome: 'GROUNDOUT',
        hasInfieldThrow: true,
        isDoublePlay: false,
        isFinalOut: false,
        closePlayMarginSec: 0.11,
      })
    ).toBe(true);
  });
});

describe('Infield fielder off-the-ball movement coordination', () => {
  const dummyPositions: Record<string, [number, number, number]> = {
    P: [0.12, 0.25, -18.44],
    C: [0.05, 0.02, 1.22],
    '1B': [18.2, 0.02, -17.9],
    '2B': [8.8, 0.02, -32.2],
    SS: [-9.2, 0.02, -31.8],
    '3B': [-18.2, 0.02, -17.9],
    LF: [-44.0, 0.02, -78.0],
    CF: [0.0, 0.02, -88.0],
    RF: [44.0, 0.02, -78.0],
  };

  it('coordinates all 9 positions on a routine shortstop groundout (SS -> 1B)', () => {
    const plans = computeInfieldFielderActions(
      {
        interceptPos: { x: -8.5, y: 0.02, z: -30.0 },
        nearestFielderRole: 'SS',
        hasInfieldThrow: true,
        isDoublePlay: false,
      },
      dummyPositions
    );

    // 捕球野手（SS）
    expect(plans['SS'].action).toBe('FIELDING');
    expect(plans['SS'].targetPos.x).toBeCloseTo(-8.5);

    // 一塁手（1B）：一塁ベースカバー
    expect(plans['1B'].action).toBe('BASE_COVER');
    expect(plans['1B'].targetPos.x).toBeGreaterThan(18.0);
    expect(plans['1B'].targetPos.z).toBeLessThan(-18.0);

    // 二塁手（2B）：二塁ベースカバー
    expect(plans['2B'].action).toBe('BASE_COVER');
    expect(plans['2B'].targetPos.x).toBeCloseTo(0.0);
    expect(plans['2B'].targetPos.z).toBeLessThan(-35.0);

    // 投手（P）：一塁悪送球バックアップ（右ファウルゾーン方向）
    expect(plans['P'].action).toBe('THROW_BACKUP');
    expect(plans['P'].targetPos.x).toBeGreaterThan(25.0);

    // 捕手（C）：一塁追走バックアップ
    expect(plans['C'].action).toBe('THROW_BACKUP');
    expect(plans['C'].targetPos.x).toBeGreaterThan(5.0);
    expect(plans['C'].targetPos.z).toBeLessThan(0.0);

    // 右翼手（RF）：一塁後方バックアップ
    expect(plans['RF'].action).toBe('THROW_BACKUP');
    expect(plans['RF'].targetPos.x).toBeGreaterThan(30.0);

    // 中堅手（CF）・左翼手（LF）：打球後方カバー
    expect(plans['CF'].action).toBe('BALL_BACKUP');
    expect(plans['LF'].action).toBe('BALL_BACKUP');
  });

  it('triggers pitcher base-running cover (P base-run) when 1B fields grounder', () => {
    const plans = computeInfieldFielderActions(
      {
        interceptPos: { x: 17.5, y: 0.02, z: -20.0 },
        nearestFielderRole: '1B',
        hasInfieldThrow: true,
        isDoublePlay: false,
      },
      dummyPositions
    );

    expect(plans['1B'].action).toBe('FIELDING');
    // 投手が一塁ベースカバーへ走る
    expect(plans['P'].action).toBe('BASE_COVER');
    expect(plans['P'].targetPos.x).toBeGreaterThan(17.0);
    expect(plans['P'].targetPos.z).toBeLessThan(-17.0);
    // SSが二塁カバーへ走る
    expect(plans['SS'].action).toBe('BASE_COVER');
  });

  it('assigns pivot fielder to second base on double plays', () => {
    const plans = computeInfieldFielderActions(
      {
        interceptPos: { x: -6.0, y: 0.02, z: -29.0 },
        nearestFielderRole: 'SS',
        hasInfieldThrow: true,
        isDoublePlay: true,
      },
      dummyPositions
    );

    expect(plans['SS'].action).toBe('FIELDING');
    expect(plans['2B'].action).toBe('BASE_COVER');
    expect(plans['2B'].targetPos.x).toBeCloseTo(0.0);
    expect(plans['1B'].action).toBe('BASE_COVER');
  });

  it('coordinates cutoff relay, base covers, and pitcher 3B backup on extra-base hit to left (2B/3B)', () => {
    const plans = computeInfieldFielderActions(
      {
        interceptPos: { x: -35.0, y: 0.02, z: -65.0 },
        nearestFielderRole: 'LF',
        hasInfieldThrow: false,
        isDoublePlay: false,
        inPlayOutcome: '2B',
      },
      dummyPositions
    );

    // 捕球：LF
    expect(plans['LF'].action).toBe('FIELDING');

    // 遊撃手（SS）：カットマン（三塁方向ラインの中継）
    expect(plans['SS'].action).toBe('CUTOFF');
    expect(plans['SS'].targetPos.x).toBeLessThan(-15.0);
    expect(plans['SS'].targetPos.z).toBeLessThan(-15.0);

    // 二塁手（2B）：二塁ベースカバー
    expect(plans['2B'].action).toBe('BASE_COVER');
    expect(plans['2B'].targetPos.x).toBeCloseTo(0.0);

    // 三塁手（3B）：三塁ベースカバー
    expect(plans['3B'].action).toBe('BASE_COVER');
    expect(plans['3B'].targetPos.x).toBeLessThan(-18.0);

    // 中堅手（CF）：打球後逸カバー
    expect(plans['CF'].action).toBe('BALL_BACKUP');
    expect(plans['CF'].targetPos.x).toBeLessThan(0.0);

    // 投手（P）：三塁後方ファウルゾーンへバックアップ
    expect(plans['P'].action).toBe('THROW_BACKUP');
    expect(plans['P'].targetPos.x).toBeLessThan(-25.0);
  });

  it('coordinates 2B cutoff, SS 2B-cover, and 1B home-cutoff on hit to right', () => {
    const plans = computeInfieldFielderActions(
      {
        interceptPos: { x: 38.0, y: 0.02, z: -68.0 },
        nearestFielderRole: 'RF',
        hasInfieldThrow: false,
        isDoublePlay: false,
        inPlayOutcome: '2B',
      },
      dummyPositions
    );

    // 捕球：RF
    expect(plans['RF'].action).toBe('FIELDING');

    // 二塁手（2B）：第1中継カットマン
    expect(plans['2B'].action).toBe('CUTOFF');
    expect(plans['2B'].targetPos.x).toBeGreaterThan(10.0);

    // 遊撃手（SS）：二塁ベースカバー
    expect(plans['SS'].action).toBe('BASE_COVER');
    expect(plans['SS'].targetPos.x).toBeCloseTo(0.0);

    // 一塁手（1B）：本塁送球ラインでカットマン待機
    expect(plans['1B'].action).toBe('CUTOFF');
    expect(plans['1B'].targetPos.x).toBeGreaterThan(5.0);

    // 中堅手（CF）：打球後逸カバー
    expect(plans['CF'].action).toBe('BALL_BACKUP');
    expect(plans['CF'].targetPos.x).toBeGreaterThan(0.0);

    // 投手（P）：本塁後方バックアップへ走る
    expect(plans['P'].action).toBe('THROW_BACKUP');
    expect(plans['P'].targetPos.z).toBeGreaterThan(5.0);
  });
});

describe('Fielder movement kinematics (reaction, accel, speed)', () => {
  it('reflects reaction on first-step jump, accel on early burst, and speed on long chase', () => {
    const eliteJump = buildFielderMoveProfile({ speed: 50, accel: 50, reaction: 95 }, 1.0, true);
    const slowJump = buildFielderMoveProfile({ speed: 50, accel: 50, reaction: 15 }, 1.0, true);
    expect(eliteJump.tReact).toBeLessThan(slowJump.tReact - 0.12);

    // t = 0.31s 時点では高反応野手はすでに走り出しており、低反応野手はまだ反応遅延中
    const mElite = evaluateFielderMovement(0.31, 18.0, eliteJump);
    const mSlow = evaluateFielderMovement(0.31, 18.0, slowJump);
    expect(mElite.reacting).toBe(false);
    expect(mElite.dist).toBeGreaterThan(0.10);
    expect(mSlow.reacting).toBe(true);
    expect(mSlow.dist).toBe(0);

    // 加速（accel）差による初動 0.9s 時点の到達距離差
    const highAccel = buildFielderMoveProfile({ speed: 50, accel: 95, reaction: 50 }, 1.0, false);
    const lowAccel = buildFielderMoveProfile({ speed: 50, accel: 15, reaction: 50 }, 1.0, false);
    expect(evaluateFielderMovement(0.9, 25.0, highAccel).dist).toBeGreaterThan(
      evaluateFielderMovement(0.9, 25.0, lowAccel).dist + 0.35
    );

    // 走力（speed）差による外野カバー（22m）走破差
    const fastSpeed = buildFielderMoveProfile({ speed: 95, accel: 50, reaction: 50 }, 0.98, false);
    const slowSpeed = buildFielderMoveProfile({ speed: 15, accel: 50, reaction: 50 }, 0.98, false);
    const fAt28 = evaluateFielderMovement(2.8, 22.0, fastSpeed);
    const sAt28 = evaluateFielderMovement(2.8, 22.0, slowSpeed);
    expect(fAt28.dist).toBeGreaterThan(sAt28.dist + 2.5);
  });

  it('uses human stride-locked cadence (~1.6 steps/s jog, ~3.8 steps/s sprint) and inertial bone blending', async () => {
    const THREE = await import('three');
    const { calcHumanRunCadenceRadPerSec, applyFielderRigMotion } = await import('../src/render/fielderRig');

    // 1周期 (2π rad) = 左右2歩 → stepsPerSec = ω / π
    const jogStepsPerSec = calcHumanRunCadenceRadPerSec(2.0) / Math.PI;
    const sprintStepsPerSec = calcHumanRunCadenceRadPerSec(8.1) / Math.PI;
    expect(jogStepsPerSec).toBeGreaterThan(1.3);
    expect(jogStepsPerSec).toBeLessThan(1.9);
    expect(sprintStepsPerSec).toBeGreaterThan(3.4);
    expect(sprintStepsPerSec).toBeLessThan(4.2); // 旧仕様の 6.8 歩/秒のような早回しにならない

    // 関節慣性補間テスト：SPRINT → CATCH_GROUND への切替1フレーム目(1/60s)で瞬間ワープせず滑らかに沈み込む
    const mk = () => new THREE.Group();
    const dummyBones = {
      rigRoot: mk(),
      pelvisBone: mk(),
      spineBone: mk(),
      headBone: mk(),
      rShoulderBone: mk(),
      rElbowBone: mk(),
      lShoulderBone: mk(),
      lElbowBone: mk(),
      rHipBone: mk(),
      rKneeBone: mk(),
      rAnkleBone: mk(),
      lHipBone: mk(),
      lKneeBone: mk(),
      lAnkleBone: mk(),
    };
    applyFielderRigMotion(dummyBones, { mode: 'SPRINT', cycleRad: 0, speedMps: 7.5 });
    const sprintPelvisY = dummyBones.pelvisBone.position.y;
    expect(sprintPelvisY).toBeGreaterThan(0.85);

    applyFielderRigMotion(dummyBones, { mode: 'CATCH_GROUND', dtSec: 1 / 60 });
    const blendedPelvisY = dummyBones.pelvisBone.position.y;
    expect(blendedPelvisY).toBeLessThan(sprintPelvisY - 0.01);
    expect(blendedPelvisY).toBeGreaterThan(0.70); // 1フレームで 0.65m まで瞬間ワープしない
  });
});

import {
  computeBroadcastRigPositions,
  evaluateBroadcastCameraTarget,
  evaluateInPlayCameraByStyle,
} from '../src/render/broadcastCamera';

describe('TV broadcast camera director (foul tracking, zoom & cut switching)', () => {
  const BASE_DIAG = 27.431 / Math.SQRT2;
  const rigs = computeBroadcastRigPositions(PRACTICE_STADIUMS.practiceA, BASE_DIAG);
  const b1 = { x: BASE_DIAG, y: 0.02, z: -BASE_DIAG };
  const b2 = { x: 0, y: 0.02, z: -BASE_DIAG * 2 };
  const b3 = { x: -BASE_DIAG, y: 0.02, z: -BASE_DIAG };

  it('tracks side foul balls with HIGH_HOME pan/zoom and backstop fouls with dugout camera', () => {
    const sideFoulInput = {
      simSec: 1.1,
      ballPos: { x: 34.0, y: 8.5, z: -28.0 },
      interceptPos: { x: 42.0, y: 0.04, z: -34.0 },
      ballInterceptSec: 2.1,
      firstImpactSec: 2.1,
      runnerPos: { x: 4.0, y: 0.02, z: -3.0 },
      primaryFielderPos: { x: 26.0, y: 0.02, z: -24.0 },
      firstBasePos: b1,
      secondBasePos: b2,
      thirdBasePos: b3,
      isFoul: true,
      isHR: false,
      isExtraBase: false,
      isTriple: false,
      isOutOutcome: false,
      hasInfieldThrow: false,
      isDoublePlay: false,
      throwStartSec: 0,
      throwEndSec: 0,
      useCrucial1BCam: false,
      rigs,
    };
    const sideFoul = evaluateBroadcastCameraTarget(sideFoulInput);
    expect(sideFoul.camId).toBe('HIGH_HOME');
    expect(sideFoul.lookAt.x).toBeGreaterThan(25.0);
    expect(sideFoul.fov).toBeLessThan(32.0);

    const backstopFoul = evaluateBroadcastCameraTarget({
      ...sideFoulInput,
      simSec: 0.9,
      ballPos: { x: -4.5, y: 9.0, z: 10.5 },
      interceptPos: { x: -6.0, y: 0.04, z: 14.0 },
    });
    expect(backstopFoul.camId).toBe('DUGOUT_1B');
    expect(backstopFoul.lookAt.z).toBeGreaterThan(5.0);
  });

  it('zooms in on deep outfield gapper and switches to DUGOUT_1B for extra-base advancement', () => {
    const baseCtx = {
      ballPos: { x: 32.0, y: 2.5, z: -86.0 },
      interceptPos: { x: 36.0, y: 0.02, z: -92.0 },
      ballInterceptSec: 2.4,
      firstImpactSec: 1.9,
      runnerPos: { x: 18.0, y: 0.02, z: -22.0 },
      primaryFielderPos: { x: 35.0, y: 0.02, z: -88.0 },
      firstBasePos: b1,
      secondBasePos: b2,
      thirdBasePos: b3,
      isFoul: false,
      isHR: false,
      isExtraBase: true,
      isTriple: false,
      isOutOutcome: false,
      hasInfieldThrow: false,
      isDoublePlay: false,
      throwStartSec: 0,
      throwEndSec: 0,
      useCrucial1BCam: false,
      rigs,
    };

    const flightShot = evaluateBroadcastCameraTarget({ ...baseCtx, simSec: 1.8 });
    expect(flightShot.camId).toBe('HIGH_HOME');
    expect(flightShot.fov).toBeLessThan(22.0); // 100m先を望遠ズームで大きく捉える

    const relayShot = evaluateBroadcastCameraTarget({ ...baseCtx, simSec: 3.1 });
    expect(relayShot.camId).toBe('DUGOUT_1B'); // 返球時はランナー二塁突入カメラへカット切替

    // 3モード比較テスト（FIXED_WIDE / TV_BROADCAST / DYNAMIC）
    const fixedOutfield = evaluateInPlayCameraByStyle('FIXED_WIDE', { ...baseCtx, simSec: 1.8 });
    expect(fixedOutfield.camId).toBe('WIDE_NET');
    expect(fixedOutfield.fov).toBe(43.0);
    expect(Math.abs(fixedOutfield.lookAt.x)).toBeLessThanOrEqual(7.2); // 左右に小さく動くだけ

    const tvOutfield = evaluateInPlayCameraByStyle('TV_BROADCAST', { ...baseCtx, simSec: 1.8 });
    const tvRelay = evaluateInPlayCameraByStyle('TV_BROADCAST', { ...baseCtx, simSec: 3.2 });
    expect(tvOutfield.camId).toBe('HIGH_HOME');
    expect(tvRelay.camId).toBe('HIGH_HOME'); // TV中継モードは画面スイッチせずバックネット基準を維持
    expect(tvOutfield.fov).toBeLessThan(31.0); // 外野時は少しアップになる
    expect(tvOutfield.fov).toBeGreaterThan(flightShot.fov); // ダイナミックほど極端に寄らない
  });

  it('clamps primary and backup outfielders inside fence with role-specific clearances on deep wall/HR balls', () => {
    const dummyPos: Record<string, [number, number, number]> = {
      P: [0.12, 0.25, -18.44],
      C: [0.05, 0.02, 1.22],
      '1B': [18.2, 0.02, -17.9],
      '2B': [8.8, 0.02, -32.2],
      SS: [-9.2, 0.02, -31.8],
      '3B': [-18.2, 0.02, -17.9],
      LF: [-44.0, 0.02, -78.0],
      CF: [0.0, 0.02, -88.0],
      RF: [44.0, 0.02, -78.0],
    };
    const koshien = STADIUMS.koshien;
    const plans = computeInfieldFielderActions(
      {
        interceptPos: { x: 0.0, y: 0.02, z: -130.0 },
        nearestFielderRole: 'CF',
        hasInfieldThrow: false,
        isDoublePlay: false,
        inPlayOutcome: 'HR',
        stadium: koshien,
      },
      dummyPos
    );

    // 捕球野手（CF）はフェンス手前 0.65m 以内、カバー野手（LF/RF）は 0.95m 以内かつフェンス内側に留まる
    expect(Math.hypot(plans['CF'].targetPos.x, plans['CF'].targetPos.z)).toBeCloseTo(
      koshien.center - 0.65,
      2
    );
    expect(Math.hypot(plans['LF'].targetPos.x, plans['LF'].targetPos.z)).toBeLessThanOrEqual(
      koshien.center - 0.95
    );
    expect(Math.hypot(plans['RF'].targetPos.x, plans['RF'].targetPos.z)).toBeLessThanOrEqual(
      koshien.center - 0.95
    );
  });
});
