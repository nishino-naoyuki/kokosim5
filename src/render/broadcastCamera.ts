import * as THREE from 'three';
import type { StadiumSpec } from './stadium';

/** 試合画面のカメラモード。打球中にカットを割るのは TV_BROADCAST と DYNAMIC だけ */
export type InPlayCameraStyle = 'TV_BROADCAST' | 'DYNAMIC' | 'FIRST_PERSON' | 'SPECTATOR';

export type BroadcastCamId = 'HIGH_HOME' | 'DUGOUT_3B' | 'DUGOUT_1B' | 'HOME_LOW' | 'HOME_STAND';

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface BroadcastRigSet {
  highHome: Vec3Like;
  dugout3B: Vec3Like;
  dugout1B: Vec3Like;
  /** 一塁側スタンド下段。本塁と三塁線を一緒に収める */
  homeStand: Vec3Like;
}

export interface BroadcastShotInput {
  simSec: number;
  ballPos: Vec3Like;
  interceptPos: Vec3Like;
  ballInterceptSec: number;
  firstImpactSec: number;
  runnerPos: Vec3Like;
  primaryFielderPos: Vec3Like;
  firstBasePos: Vec3Like;
  secondBasePos: Vec3Like;
  thirdBasePos: Vec3Like;
  isFoul: boolean;
  isHR: boolean;
  isExtraBase: boolean;
  isTriple: boolean;
  isOutOutcome: boolean;
  hasInfieldThrow: boolean;
  isDoublePlay: boolean;
  throwStartSec: number;
  throwEndSec: number;
  useCrucial1BCam: boolean;
  rigs: BroadcastRigSet;
  /** 走者の生還を本塁近くのカメラで見せる（runnerPos に還ってくる走者を渡す） */
  homeShot?: boolean;
}

export interface BroadcastShotTarget {
  camId: BroadcastCamId;
  camPos: Vec3Like;
  lookAt: Vec3Like;
  fov: number;
  panSpeed: number;
  zoomSpeed: number;
  ballVisualScale: number;
}

function resolveBackstopRadiusLocal(spec: StadiumSpec): number {
  if (typeof spec.backstopDistanceMeters === 'number') return spec.backstopDistanceMeters;
  if (spec.backstopDepthSize === 'WIDE') return 21.0;
  if (spec.backstopDepthSize === 'NARROW') return 15.8;
  return 18.5;
}

function resolveFoulMarginLocal(spec: StadiumSpec): number {
  if (spec.foulTerritorySize === 'WIDE') return 20.5;
  if (spec.foulTerritorySize === 'NARROW') return 11.0;
  return 15.5;
}

function clampNum(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function mixVec(a: Vec3Like, b: Vec3Like, wB: number): Vec3Like {
  const wA = 1 - wB;
  return {
    x: a.x * wA + b.x * wB,
    y: a.y * wA + b.y * wB,
    z: a.z * wA + b.z * wB,
  };
}

/**
 * 球場のバックネット距離・ファウルグラウンド幅に合わせ、壁裏に埋まらない実在カメラ席座標を算出する。
 */
export function computeBroadcastRigPositions(spec: StadiumSpec, baseDiag: number): BroadcastRigSet {
  const backstopR = resolveBackstopRadiusLocal(spec);
  const foulMargin = resolveFoulMarginLocal(spec);
  const safeSideOffset = Math.max(5.2, Math.min(9.2, foulMargin - 1.4));

  return {
    // TV中継・ダイナミック用：バックネット裏放送席ポジション
    highHome: {
      x: 0,
      y: 12.4,
      z: Math.min(16.8, backstopR - 1.1),
    },
    // ダイナミック用：三塁側カメラマン席
    dugout3B: {
      x: -(baseDiag + safeSideOffset),
      y: 2.55,
      z: -(baseDiag - 7.2),
    },
    // ダイナミック用：一塁側カメラマン席
    dugout1B: {
      x: baseDiag + safeSideOffset,
      y: 2.65,
      z: -(baseDiag - 7.2),
    },
    // TV中継用：生還の場面（一塁側スタンド下段から本塁と三塁線を見る）
    homeStand: {
      x: (6 + foulMargin + 3) / Math.SQRT2,
      y: 7.6,
      z: (-6 + foulMargin + 3) / Math.SQRT2,
    },
  };
}

/**
 * カメラから被写体までの距離 D に応じて、目標の縦フレーム幅 desiredHeightM (m) が収まる光学望遠FOV(deg)を算出。
 */
export function calcBroadcastZoomFov(
  camPos: Vec3Like,
  lookAt: Vec3Like,
  desiredHeightM: number,
  minFov = 12.5,
  maxFov = 40.0,
): number {
  const dx = lookAt.x - camPos.x;
  const dy = lookAt.y - camPos.y;
  const dz = lookAt.z - camPos.z;
  const dist = Math.max(6.0, Math.hypot(dx, dy, dz));
  const rawFov = 2 * Math.atan(desiredHeightM / (2 * dist)) * (180 / Math.PI);
  return clampNum(rawFov, minFov, maxFov);
}

function calcAdaptiveBallScale(camPos: Vec3Like, ballPos: Vec3Like, fovDeg: number): number {
  const dist = Math.hypot(ballPos.x - camPos.x, ballPos.y - camPos.y, ballPos.z - camPos.z);
  const apparentWidth = dist * Math.tan((fovDeg * Math.PI) / 360) * 2;
  return clampNum(0.95 + apparentWidth * 0.085, 1.25, 3.45);
}

/**
 * TV中継モード（TV_BROADCAST）
 * 基本的にバックネット裏からの画角で通し（他視点への画面スイッチなし）、
 * 打球や送球に合わせて左右へ滑らかに動き、外野へ飛んだ際は外野が少しアップ（中望遠）になる。
 */
export function evaluateTvBroadcastCameraTarget(inp: BroadcastShotInput): BroadcastShotTarget {
  const camPos = inp.rigs.highHome;
  const {
    simSec,
    ballPos,
    ballInterceptSec,
    runnerPos,
    primaryFielderPos,
    firstBasePos,
    secondBasePos,
    isFoul,
    isHR,
    isOutOutcome,
    hasInfieldThrow,
    isDoublePlay,
    throwStartSec,
    throwEndSec,
  } = inp;

  // ファール時：バックネット裏から打球方向へ左右パンし、少し寄って着弾を見届ける
  if (isFoul) {
    const clampedZ = Math.min(4.5, ballPos.z); // 真後ろ過ぎる場合もカメラが裏返らないよう安全クランプ
    // 落ちてくるにつれて、追う野手と落下点へ視線を下ろしながら寄る
    const settle = ballInterceptSec > 0.4 ? clampNum(simSec / ballInterceptSec, 0, 1) : 1;
    const settleW = settle * settle * (3 - 2 * settle);
    const chase = settleW * 0.4;
    const focus: Vec3Like = {
      x: clampNum((ballPos.x * (1 - chase) + primaryFielderPos.x * chase) * 0.86, -46, 46),
      y: Math.max(0.8, Math.min(9.0, ballPos.y * (0.55 - settleW * 0.15))),
      z: Math.min(4.5, clampedZ * (1 - chase) + primaryFielderPos.z * chase),
    };
    const horizDist = Math.hypot(ballPos.x, ballPos.z);
    const zoomT = clampNum((horizDist - 20) / 55, 0, 1);
    // 高く上がっている間は引き、落下点が近づくほど寄る
    const heightRoom = clampNum(ballPos.y - 8, 0, 14) * 0.5;
    const fov = Math.min(34.0, 29.0 - zoomT * 5.0 - settleW * 6.0 + heightRoom);
    return {
      camId: 'HIGH_HOME',
      camPos,
      lookAt: focus,
      fov,
      panSpeed: 6.8,
      zoomSpeed: 4.2,
      ballVisualScale: calcAdaptiveBallScale(camPos, ballPos, fov),
    };
  }

  // 内野ゴロ・内野送球時：バックネット裏からゴロを左右に追い、送球時は一塁側へ自然にパン
  if (hasInfieldThrow) {
    if (simSec < throwStartSec + 0.05) {
      const focus = mixVec(
        { x: ballPos.x * 0.75, y: 0.85, z: clampNum(ballPos.z, -42, -12) },
        { x: primaryFielderPos.x * 0.75, y: 0.90, z: primaryFielderPos.z },
        0.35,
      );
      return {
        camId: 'HIGH_HOME',
        camPos,
        lookAt: focus,
        fov: 24.0,
        panSpeed: 7.2,
        zoomSpeed: 4.0,
        ballVisualScale: calcAdaptiveBallScale(camPos, ballPos, 24.0),
      };
    }

    const throwFlight = Math.max(0.2, throwEndSec - throwStartSec);
    if (isDoublePlay && simSec < throwStartSec + throwFlight * 0.46) {
      const focus: Vec3Like = {
        x: secondBasePos.x * 0.5 + ballPos.x * 0.3,
        y: 0.9,
        z: -30.0,
      };
      return {
        camId: 'HIGH_HOME',
        camPos,
        lookAt: focus,
        fov: 24.0,
        panSpeed: 8.0,
        zoomSpeed: 4.2,
        ballVisualScale: calcAdaptiveBallScale(camPos, ballPos, 24.0),
      };
    }

    // 一塁送球〜決着：一塁側へパンしつつ、捕った野手から一塁までが入る画角
    const focus: Vec3Like = {
      x: firstBasePos.x * 0.58 + runnerPos.x * 0.16,
      y: 0.9,
      z: -(Math.abs(firstBasePos.z) * 0.95),
    };
    return {
      camId: 'HIGH_HOME',
      camPos,
      lookAt: focus,
      fov: 25.0,
      panSpeed: 7.8,
      zoomSpeed: 4.0,
      ballVisualScale: calcAdaptiveBallScale(camPos, ballPos, 25.0),
    };
  }

  // 外野への打球（フライ・ライナー・外野安打・長打・HR）：
  // 外野へ行くほど少しアップ（38° ➔ 24〜27°）になり、返球後は内野・ランナーへスムーズに引き戻す
  const hasReturnThrow = throwEndSec > throwStartSec + 0.5 && simSec > throwStartSec + 0.4;
  const postCatchReturn = !isHR && (isOutOutcome ? hasReturnThrow : simSec > ballInterceptSec + 0.55);
  if (postCatchReturn) {
    // 安打・長打の返球フェーズ：カット切替せずバックネット裏のまま、走者と返ってくるボールを収める。
    // 両者が塁上で近づくほど走者へ寄り、際どいタイミングを大きく見せる
    const gap = Math.hypot(ballPos.x - runnerPos.x, ballPos.z - runnerPos.z);
    const near = 1 - clampNum((gap - 6) / 34, 0, 1);
    const focus = mixVec(
      { x: runnerPos.x * (0.72 + 0.2 * near), y: 0.95, z: clampNum(runnerPos.z, -42, -14) },
      { x: clampNum(ballPos.x, -22, 22) * 0.6, y: 0.9, z: clampNum(ballPos.z, -36, -14) },
      0.4 - 0.2 * near,
    );
    const fov = 28.0 - near * 6.0;
    return {
      camId: 'HIGH_HOME',
      camPos,
      lookAt: focus,
      fov,
      panSpeed: 6.2,
      zoomSpeed: 3.8,
      ballVisualScale: calcAdaptiveBallScale(camPos, ballPos, fov),
    };
  }

  const ballRadial = Math.hypot(ballPos.x, ballPos.z);
  const outfieldDepthRatio = clampNum((ballRadial - 34.0) / 68.0, 0, 1);
  // 内野付近は 30°、外野深部では 13.5° まで寄る（選手が豆粒にならない大きさを保つ）
  const wideFov = 30.0 - outfieldDepthRatio * 16.5;

  // 捕球が近づくにつれて、打球から野手のアップへ滑らかに寄る（打球画面の第2段階）
  const closeT = isHR ? 0 : clampNum((simSec - (ballInterceptSec - 1.5)) / 1.2, 0, 1) * clampNum((ballRadial - 30) / 25, 0, 1);
  const close = closeT * closeT * (3 - 2 * closeT);
  const wFielder = isHR ? 0.0 : Math.max(simSec > ballInterceptSec ? 0.65 : 0.22, 0.22 + 0.58 * close);
  const fov = wideFov + (Math.min(wideFov, isOutOutcome ? 9.5 : 13.6) - wideFov) * close;
  const rawFocus: Vec3Like = {
    x: (ballPos.x * (1 - wFielder) + primaryFielderPos.x * wFielder) * (0.78 + 0.22 * close),
    y: isHR ? Math.max(1.0, ballPos.y * 0.75) : Math.max(0.85, ballPos.y * (0.55 - 0.2 * close)),
    z: clampNum(ballPos.z * (1 - wFielder) + primaryFielderPos.z * wFielder, -115, -18),
  };

  return {
    camId: 'HIGH_HOME',
    camPos,
    lookAt: rawFocus,
    fov,
    panSpeed: 7.0,
    zoomSpeed: 4.5,
    ballVisualScale: calcAdaptiveBallScale(camPos, ballPos, fov),
  };
}

/**
 * ダイナミックモード（DYNAMIC）
 * 局面ごとにバックネット裏望遠・一塁側カメラ席・三塁側カメラ席をスイッチする迫力演出モード。
 */
export function evaluateBroadcastCameraTarget(inp: BroadcastShotInput): BroadcastShotTarget {
  const {
    simSec,
    ballPos,
    interceptPos,
    ballInterceptSec,
    firstImpactSec,
    runnerPos,
    primaryFielderPos,
    firstBasePos,
    secondBasePos,
    thirdBasePos,
    isFoul,
    isHR,
    isExtraBase,
    isTriple,
    isOutOutcome,
    hasInfieldThrow,
    isDoublePlay,
    throwStartSec,
    throwEndSec,
    useCrucial1BCam,
    rigs,
  } = inp;

  // 1. ファール打球
  if (isFoul) {
    const isBackstopFoul = interceptPos.z > 1.2 || (simSec > 0.12 && ballPos.z > 1.8);

    if (isBackstopFoul) {
      const camId: BroadcastCamId = interceptPos.x <= 0 ? 'DUGOUT_1B' : 'DUGOUT_3B';
      const camPos = camId === 'DUGOUT_1B' ? rigs.dugout1B : rigs.dugout3B;

      if (simSec <= ballInterceptSec + 0.95) {
        const focus: Vec3Like = {
          x: ballPos.x * 0.80,
          y: Math.max(0.85, ballPos.y * 0.82),
          z: ballPos.z * 0.82 + 0.2,
        };
        const fov = calcBroadcastZoomFov(camPos, focus, 15.5, 14.0, 34.0);
        return {
          camId,
          camPos,
          lookAt: focus,
          fov,
          panSpeed: 9.0,
          zoomSpeed: 5.5,
          ballVisualScale: calcAdaptiveBallScale(camPos, ballPos, fov),
        };
      } else {
        const focus: Vec3Like = { x: runnerPos.x * 0.6, y: 1.05, z: runnerPos.z * 0.6 };
        const fov = calcBroadcastZoomFov(camPos, focus, 11.5, 14.0, 28.0);
        return {
          camId,
          camPos,
          lookAt: focus,
          fov,
          panSpeed: 4.2,
          zoomSpeed: 3.5,
          ballVisualScale: 1.5,
        };
      }
    }

    const camPos = rigs.highHome;
    if (simSec <= ballInterceptSec + 1.05) {
      const fielderDist = Math.hypot(primaryFielderPos.x - ballPos.x, primaryFielderPos.z - ballPos.z);
      const fielderWeight = fielderDist < 22 ? 0.22 : 0.0;
      const focus: Vec3Like = {
        x: ballPos.x * (1 - fielderWeight) + primaryFielderPos.x * fielderWeight,
        y: Math.max(0.65, ballPos.y * 0.78),
        z: ballPos.z * (1 - fielderWeight) + primaryFielderPos.z * fielderWeight,
      };
      const fov = calcBroadcastZoomFov(camPos, focus, 17.5, 13.5, 36.0);
      return {
        camId: 'HIGH_HOME',
        camPos,
        lookAt: focus,
        fov,
        panSpeed: 8.8,
        zoomSpeed: 5.2,
        ballVisualScale: calcAdaptiveBallScale(camPos, ballPos, fov),
      };
    } else {
      const focus: Vec3Like = {
        x: interceptPos.x * 0.85,
        y: 0.9,
        z: interceptPos.z * 0.85,
      };
      const fov = calcBroadcastZoomFov(camPos, focus, 23.0, 16.0, 38.0);
      return {
        camId: 'HIGH_HOME',
        camPos,
        lookAt: focus,
        fov,
        panSpeed: 4.0,
        zoomSpeed: 3.2,
        ballVisualScale: calcAdaptiveBallScale(camPos, ballPos, fov),
      };
    }
  }

  // 2. ホームラン
  if (isHR) {
    const standLandSec = Math.max(2.2, firstImpactSec + 0.65);
    if (simSec <= standLandSec) {
      const camPos = rigs.highHome;
      const focus: Vec3Like = {
        x: ballPos.x,
        y: Math.max(1.2, ballPos.y * 0.88),
        z: ballPos.z,
      };
      const fov = calcBroadcastZoomFov(camPos, focus, 22.0, 13.5, 36.0);
      return {
        camId: 'HIGH_HOME',
        camPos,
        lookAt: focus,
        fov,
        panSpeed: 7.5,
        zoomSpeed: 4.8,
        ballVisualScale: calcAdaptiveBallScale(camPos, ballPos, fov),
      };
    } else {
      const camPos = rigs.dugout1B;
      const focus: Vec3Like = {
        x: runnerPos.x,
        y: 1.05,
        z: runnerPos.z,
      };
      const fov = calcBroadcastZoomFov(camPos, focus, 10.5, 13.0, 26.0);
      return {
        camId: 'DUGOUT_1B',
        camPos,
        lookAt: focus,
        fov,
        panSpeed: 6.5,
        zoomSpeed: 4.5,
        ballVisualScale: 1.6,
      };
    }
  }

  // 3. 内野ゴロ・内野送球プレー
  if (hasInfieldThrow) {
    const throwFlightSec = Math.max(0.2, throwEndSec - throwStartSec);
    const relaySwitchSec = isDoublePlay
      ? throwStartSec + throwFlightSec * 0.46
      : throwStartSec + 0.08;

    if (simSec < throwStartSec + 0.08) {
      const camPos = rigs.highHome;
      const wFielder = simSec < ballInterceptSec ? 0.35 : 0.75;
      const focus = mixVec(
        { x: ballPos.x, y: Math.max(0.55, ballPos.y), z: ballPos.z },
        { x: primaryFielderPos.x, y: 0.90, z: primaryFielderPos.z },
        wFielder,
      );
      const fov = calcBroadcastZoomFov(camPos, focus, 15.8, 18.0, 34.0);
      return {
        camId: 'HIGH_HOME',
        camPos,
        lookAt: focus,
        fov,
        panSpeed: 9.2,
        zoomSpeed: 5.5,
        ballVisualScale: calcAdaptiveBallScale(camPos, ballPos, fov),
      };
    }

    if (isDoublePlay && simSec < relaySwitchSec) {
      const camPos = rigs.highHome;
      const focus = mixVec(
        { x: ballPos.x, y: 1.0, z: ballPos.z },
        { x: secondBasePos.x, y: 0.95, z: secondBasePos.z },
        0.65,
      );
      const fov = calcBroadcastZoomFov(camPos, focus, 14.5, 16.0, 30.0);
      return {
        camId: 'HIGH_HOME',
        camPos,
        lookAt: focus,
        fov,
        panSpeed: 10.5,
        zoomSpeed: 6.0,
        ballVisualScale: calcAdaptiveBallScale(camPos, ballPos, fov),
      };
    }

    if (useCrucial1BCam) {
      const camPos = rigs.dugout3B;
      const runnerClamped: Vec3Like = {
        x: clampNum(runnerPos.x, firstBasePos.x - 7.5, firstBasePos.x + 3.5),
        y: 0.98,
        z: clampNum(runnerPos.z, firstBasePos.z - 3.5, firstBasePos.z + 7.5),
      };
      const focus = mixVec(
        { x: firstBasePos.x - 0.3, y: 0.98, z: firstBasePos.z - 0.3 },
        runnerClamped,
        0.32,
      );
      const fov = calcBroadcastZoomFov(camPos, focus, 8.2, 11.5, 20.0);
      return {
        camId: 'DUGOUT_3B',
        camPos,
        lookAt: focus,
        fov,
        panSpeed: 9.0,
        zoomSpeed: 6.0,
        ballVisualScale: 1.45,
      };
    } else {
      const camPos = rigs.dugout3B;
      // ダイナミックモードでは通常ゴロ送球も三塁側カメラ席から一塁決着へスイッチ！
      const baseAndRunner = mixVec(
        { x: firstBasePos.x, y: 0.95, z: firstBasePos.z },
        { x: runnerPos.x, y: 0.95, z: runnerPos.z },
        0.30,
      );
      const fov = calcBroadcastZoomFov(camPos, baseAndRunner, 12.5, 13.5, 24.0);
      return {
        camId: 'DUGOUT_3B',
        camPos,
        lookAt: baseAndRunner,
        fov,
        panSpeed: 8.8,
        zoomSpeed: 5.5,
        ballVisualScale: 1.65,
      };
    }
  }

  // 4. 外野フライ・外野単打・長打
  const switchToInfieldSec = ballInterceptSec + 0.38;

  if (simSec <= switchToInfieldSec || isOutOutcome) {
    const camPos = rigs.highHome;
    const postCatch = simSec > ballInterceptSec;
    const fielderWeight = postCatch ? 0.75 : 0.30;
    const focus: Vec3Like = {
      x: ballPos.x * (1 - fielderWeight) + primaryFielderPos.x * fielderWeight,
      y: postCatch ? 1.0 : Math.max(0.8, ballPos.y * 0.72),
      z: ballPos.z * (1 - fielderWeight) + primaryFielderPos.z * fielderWeight,
    };
    const desiredH = postCatch && isOutOutcome ? 22.0 : 18.5;
    const fov = calcBroadcastZoomFov(camPos, focus, desiredH, 13.0, 35.0);
    return {
      camId: 'HIGH_HOME',
      camPos,
      lookAt: focus,
      fov,
      panSpeed: 8.5,
      zoomSpeed: 5.2,
      ballVisualScale: calcAdaptiveBallScale(camPos, ballPos, fov),
    };
  }

  if (isExtraBase) {
    const camPos = rigs.dugout1B;
    const goalBase = isTriple ? thirdBasePos : secondBasePos;
    const focus = mixVec(
      { x: runnerPos.x, y: 1.0, z: runnerPos.z },
      { x: goalBase.x, y: 0.9, z: goalBase.z },
      0.35,
    );
    const fov = calcBroadcastZoomFov(camPos, focus, 15.5, 14.0, 28.0);
    return {
      camId: 'DUGOUT_1B',
      camPos,
      lookAt: focus,
      fov,
      panSpeed: 8.2,
      zoomSpeed: 5.0,
      ballVisualScale: 1.85,
    };
  }

  const camPos = rigs.dugout3B;
  const focus = mixVec(
    { x: runnerPos.x, y: 1.0, z: runnerPos.z },
    { x: (firstBasePos.x + secondBasePos.x) * 0.5, y: 0.95, z: (firstBasePos.z + secondBasePos.z) * 0.5 },
    0.32,
  );
  const fov = calcBroadcastZoomFov(camPos, focus, 15.5, 14.0, 27.0);
  return {
    camId: 'DUGOUT_3B',
    camPos,
    lookAt: focus,
    fov,
    panSpeed: 7.8,
    zoomSpeed: 4.8,
    ballVisualScale: 1.85,
  };
}

/** 一塁側ベンチ脇の低い位置から、三塁を回って還ってくる走者と本塁を収める */
function evaluateHomePlateCameraTarget(inp: BroadcastShotInput): BroadcastShotTarget {
  const camPos: Vec3Like = { x: 11.5, y: 2.5, z: 4.6 };
  const near = clampNum(1 - Math.hypot(inp.runnerPos.x, inp.runnerPos.z) / 26, 0, 1);
  const focus = mixVec({ x: inp.runnerPos.x, y: 0.95, z: inp.runnerPos.z }, { x: 0, y: 0.9, z: 0 }, 0.35);
  const fov = calcBroadcastZoomFov(camPos, focus, 6.4 - near * 1.6, 12.0, 34.0);
  return {
    camId: 'HOME_LOW',
    camPos,
    lookAt: focus,
    fov,
    panSpeed: 9.0,
    zoomSpeed: 3.5,
    ballVisualScale: 1.0,
  };
}

/** TV中継の生還シーン：一塁側スタンドから、三塁を回ってくる走者と本塁を望遠で収める */
function evaluateTvHomeShot(inp: BroadcastShotInput): BroadcastShotTarget {
  const camPos = inp.rigs.homeStand;
  const near = clampNum(1 - Math.hypot(inp.runnerPos.x, inp.runnerPos.z) / 26, 0, 1);
  const focus = mixVec({ x: inp.runnerPos.x, y: 1.0, z: inp.runnerPos.z }, { x: 0, y: 0.9, z: 0 }, 0.45);
  const fov = calcBroadcastZoomFov(camPos, focus, 9.5 - near * 3.4, 9.0, 34.0);
  return { camId: 'HOME_STAND', camPos, lookAt: focus, fov, panSpeed: 8.0, zoomSpeed: 3.0, ballVisualScale: 1.0 };
}

/** カットを割る2つのモード（TV中継 / ダイナミック）の、その瞬間の画 */
export function evaluateInPlayCameraByStyle(
  style: 'TV_BROADCAST' | 'DYNAMIC',
  inp: BroadcastShotInput,
): BroadcastShotTarget {
  if (style === 'TV_BROADCAST') {
    return inp.homeShot ? evaluateTvHomeShot(inp) : evaluateTvBroadcastCameraTarget(inp);
  }
  return inp.homeShot ? evaluateHomePlateCameraTarget(inp) : evaluateBroadcastCameraTarget(inp);
}

export function createBroadcastCameraController() {
  let activeCamId: BroadcastCamId | null = null;
  const curLookAt = new THREE.Vector3();
  let curFov = 36;

  return {
    reset() {
      activeCamId = null;
    },
    applyToCamera(
      camera: THREE.PerspectiveCamera,
      cameraTargetOut: THREE.Vector3,
      shot: BroadcastShotTarget,
      dtSec: number,
    ): { switched: boolean; camId: BroadcastCamId } {
      const switched = activeCamId !== shot.camId;
      camera.position.set(shot.camPos.x, shot.camPos.y, shot.camPos.z);

      if (switched || dtSec <= 0) {
        activeCamId = shot.camId;
        curLookAt.set(shot.lookAt.x, shot.lookAt.y, shot.lookAt.z);
        curFov = shot.fov;
      } else {
        const alphaPan = 1 - Math.exp(-shot.panSpeed * Math.min(0.1, dtSec));
        const alphaZoom = 1 - Math.exp(-shot.zoomSpeed * Math.min(0.1, dtSec));
        curLookAt.x += (shot.lookAt.x - curLookAt.x) * alphaPan;
        curLookAt.y += (shot.lookAt.y - curLookAt.y) * alphaPan;
        curLookAt.z += (shot.lookAt.z - curLookAt.z) * alphaPan;
        curFov += (shot.fov - curFov) * alphaZoom;
      }

      cameraTargetOut.copy(curLookAt);
      camera.fov = curFov;
      camera.updateProjectionMatrix();
      camera.lookAt(cameraTargetOut);

      return { switched, camId: shot.camId };
    },
  };
}
