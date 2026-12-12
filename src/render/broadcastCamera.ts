import * as THREE from 'three';
import type { StadiumSpec } from './stadium';

export type InPlayCameraStyle = 'FIXED_WIDE' | 'TV_BROADCAST' | 'DYNAMIC';

export type BroadcastCamId = 'WIDE_NET' | 'HIGH_HOME' | 'DUGOUT_3B' | 'DUGOUT_1B';

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface BroadcastRigSet {
  wideNet: Vec3Like;
  highHome: Vec3Like;
  dugout3B: Vec3Like;
  dugout1B: Vec3Like;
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
    // 固定俯瞰用：バックネット裏上段全景ポジション
    wideNet: {
      x: 0,
      y: 14.5,
      z: Math.min(17.5, backstopR - 0.85),
    },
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
 * ① 固定俯瞰モード（FIXED_WIDE）
 * バックネット裏上段から画角固定（FOV 43°）のまま、打球に合わせて左右に小さく首を振るだけ。
 */
export function evaluateFixedWideCameraTarget(inp: BroadcastShotInput): BroadcastShotTarget {
  const camPos = inp.rigs.wideNet;
  const fov = 43.0;
  // 打球（または送球中のボール）のX座標に応じて左右に小さくパン（最大 ±7.2m 相当）
  const refX =
    inp.hasInfieldThrow && inp.simSec >= inp.throwStartSec
      ? inp.firstBasePos.x * 0.65
      : inp.ballPos.x;
  const panX = clampNum(refX * 0.20, -7.2, 7.2);
  const panZ = -21.0 + clampNum((inp.ballPos.z + 21.0) * 0.06, -3.0, 3.5);

  return {
    camId: 'WIDE_NET',
    camPos,
    lookAt: { x: panX, y: 0.85, z: panZ },
    fov,
    panSpeed: 4.5,
    zoomSpeed: 4.0,
    ballVisualScale: 3.35,
  };
}

/**
 * ② TV中継モード（TV_BROADCAST）
 * 基本的にバックネット裏からの画角で通し（他視点への画面スイッチなし）、
 * 打球や送球に合わせて左右へ滑らかに動き、外野へ飛んだ際は外野が少しアップ（中望遠）になる。
 */
export function evaluateTvBroadcastCameraTarget(inp: BroadcastShotInput): BroadcastShotTarget {
  const camPos = inp.rigs.highHome;
  const {
    simSec,
    ballPos,
    interceptPos,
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
    const focus: Vec3Like = {
      x: clampNum(ballPos.x * 0.72, -38, 38),
      y: Math.max(0.8, Math.min(11.0, ballPos.y * 0.65)),
      z: clampedZ,
    };
    const horizDist = Math.hypot(ballPos.x, ballPos.z);
    const zoomT = clampNum((horizDist - 28) / 55, 0, 1);
    const fov = 38.0 - zoomT * 9.5; // 38° 〜 28.5°（少しアップ）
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
        fov: 36.5,
        panSpeed: 7.2,
        zoomSpeed: 4.0,
        ballVisualScale: calcAdaptiveBallScale(camPos, ballPos, 36.5),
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
        fov: 34.5,
        panSpeed: 8.0,
        zoomSpeed: 4.2,
        ballVisualScale: calcAdaptiveBallScale(camPos, ballPos, 34.5),
      };
    }

    // 一塁送球〜決着：一塁側へ気持ちよくパンしつつ内野全体の流れも見える画角(35°)
    const focus: Vec3Like = {
      x: firstBasePos.x * 0.58 + runnerPos.x * 0.16,
      y: 0.9,
      z: -(Math.abs(firstBasePos.z) * 0.95),
    };
    return {
      camId: 'HIGH_HOME',
      camPos,
      lookAt: focus,
      fov: 35.0,
      panSpeed: 7.8,
      zoomSpeed: 4.0,
      ballVisualScale: calcAdaptiveBallScale(camPos, ballPos, 35.0),
    };
  }

  // 外野への打球（フライ・ライナー・外野安打・長打・HR）：
  // 外野へ行くほど少しアップ（38° ➔ 24〜27°）になり、返球後は内野・ランナーへスムーズに引き戻す
  const postCatchReturn = !isHR && !isOutOutcome && simSec > ballInterceptSec + 0.55;
  if (postCatchReturn) {
    // 安打・長打の返球フェーズ：カット切替せずバックネット裏のままズームを緩め、走者と中継陣を収める
    const focus = mixVec(
      { x: runnerPos.x * 0.72, y: 0.95, z: clampNum(runnerPos.z, -42, -14) },
      { x: interceptPos.x * 0.35, y: 0.9, z: -28.0 },
      0.40,
    );
    return {
      camId: 'HIGH_HOME',
      camPos,
      lookAt: focus,
      fov: 35.5,
      panSpeed: 6.2,
      zoomSpeed: 3.8,
      ballVisualScale: calcAdaptiveBallScale(camPos, ballPos, 35.5),
    };
  }

  const ballRadial = Math.hypot(ballPos.x, ballPos.z);
  const outfieldDepthRatio = clampNum((ballRadial - 34.0) / 68.0, 0, 1);
  // 内野付近は 38°、外野深部では 24.5° まで「少しアップ」に寄る
  const fov = 38.0 - outfieldDepthRatio * 13.5;

  const wFielder = !isHR && simSec > ballInterceptSec ? 0.65 : !isHR ? 0.22 : 0.0;
  const rawFocus: Vec3Like = {
    x: (ballPos.x * (1 - wFielder) + primaryFielderPos.x * wFielder) * 0.78,
    y: isHR ? Math.max(1.0, ballPos.y * 0.75) : Math.max(0.85, ballPos.y * 0.55),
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
 * ③ ダイナミックモード（DYNAMIC）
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

/**
 * 選択中のカメラスタイル（固定俯瞰 / TV中継 / ダイナミック）に応じてターゲットを評価する統合エントリ関数。
 */
export function evaluateInPlayCameraByStyle(
  style: InPlayCameraStyle,
  inp: BroadcastShotInput,
): BroadcastShotTarget {
  if (style === 'FIXED_WIDE') {
    return evaluateFixedWideCameraTarget(inp);
  }
  if (style === 'TV_BROADCAST') {
    return evaluateTvBroadcastCameraTarget(inp);
  }
  return evaluateBroadcastCameraTarget(inp);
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
