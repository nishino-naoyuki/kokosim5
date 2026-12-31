import {
  backWallNear,
  backWallRadius,
  computeStadiumBoundaryMetrics,
  fenceDistance,
  fenceHeightAt,
  foulWallAt,
  foulWallNormal,
  getSideFenceTotalHeightAtS,
  type StadiumSpec,
} from '../render/stadium';
import { isOnDirt } from '../render/groundShape';
import { standFloorAt } from '../render/standShape';

export interface BattedBallSimInput {
  /** 打球初速 (km/h) */
  exitVelocityKmh: number;
  /** 打ち出し仰角 (deg: -20〜+70) */
  launchAngleDeg: number;
  /**
   * 打球方向角 (deg):
   * -45° = 三塁側左翼ポール, 0° = センター正面, +45° = 一塁側右翼ポール
   * （±45°超はファール方向）
   */
  sprayAngleDeg: number;
  /** 球場仕様（フェンス距離・高さ） */
  stadium: StadiumSpec;
  /** インパクト開始位置（Three.js座標） */
  startPos?: { x: number; y: number; z: number };
  /** 最長シミュレーション時間 (s) */
  maxSimTimeSec?: number;
}

export interface BattedBallSample {
  /** 経過時間 (s) */
  t: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  grounded: boolean;
}

export interface BattedBallBouncePoint {
  t: number;
  x: number;
  y: number;
  z: number;
  surface: 'DIRT' | 'GRASS';
}

export interface BattedBallSimResult {
  samples: BattedBallSample[];
  bounces: BattedBallBouncePoint[];
  /** 第一着弾（初バウンド）時刻・座標 */
  firstImpactTimeSec: number;
  firstImpactPos: { x: number; y: number; z: number };
  /** 最大到達高度 (m) */
  apexHeightM: number;
  /** 本塁からの最大水平到達距離 / 最終到達距離 (m) */
  carryDistanceM: number;
  finalDistanceM: number;
  /** ボール停止（またはHR終了）までの総時間 (s) */
  totalSimTimeSec: number;
  /** 判定補足 */
  isFoulDirection: boolean;
  clearedFenceHR: boolean;
  hitFenceWall: boolean;
  /** フェアの打球が、グラウンドで弾んでから外野フェンスを越えた（エンタイトル二塁打） */
  bouncedOverFence: boolean;
  /** 壁・防球金網・客席境界に最初に到達した時刻（未到達時は Infinity） */
  firstWallOrStandTimeSec: number;
}

const GRAVITY = 9.81;
const BALL_RADIUS = 0.0375;

/**
 * リアルな3D野球打球物理シミュレータ（重力・空気抵抗・マグヌス揚力・土/芝の反発摩擦・フェンス衝突）。
 * Three.js座標系: +X 一塁側, +Y 上空, -Z センター奥。
 */
export function simulateBattedBall(input: BattedBallSimInput): BattedBallSimResult {
  const dt = 1 / 120;
  const maxTime = input.maxSimTimeSec ?? 7.5;
  const v0 = Math.max(5, input.exitVelocityKmh) / 3.6;
  const elevRad = (input.launchAngleDeg * Math.PI) / 180;
  const phiRad = (input.sprayAngleDeg * Math.PI) / 180;

  let x = input.startPos?.x ?? 0;
  let y = input.startPos?.y ?? 0.90;
  let z = input.startPos?.z ?? 0.20;

  const vHoriz = v0 * Math.cos(elevRad);
  let vx = vHoriz * Math.sin(phiRad);
  let vy = v0 * Math.sin(elevRad);
  let vz = -vHoriz * Math.cos(phiRad);

  // 仰角に応じたバックスピン揚力係数 (高いフライほどバックスピンによるマグヌス揚力が働きやすい)
  // 25〜35度付近・150〜165km/hで飛距離約110〜125m、滞空約4.5〜5.2sになるよう流体力学パラメータを調整
  const backspinFactor =
    input.launchAngleDeg >= 10
      ? Math.min(1.0, (input.launchAngleDeg - 8) / 26)
      : 0.0;
  const kDrag = 0.0054; // 空気抗力係数 (1/m)
  const kMagnus = 0.0024 * backspinFactor; // バックスピン上向き揚力係数 (1/m)

  const samples: BattedBallSample[] = [
    { t: 0, x, y, z, vx, vy, vz, grounded: false },
  ];
  const bounces: BattedBallBouncePoint[] = [];

  let t = 0;
  let grounded = false;
  let rolling = false;
  let apexHeightM = y;
  let firstImpactTimeSec = -1;
  let firstImpactPos = { x, y, z };
  let carryDistanceM = 0;
  let clearedFenceHR = false;
  let hitFenceWall = false;
  let bouncedOverFence = false;
  let wallBouncedOnce = false;
  let firstWallOrStandTimeSec = Infinity;
  const isFoulDirection = Math.abs(input.sprayAngleDeg) > 45.0;
  const metrics = computeStadiumBoundaryMetrics(input.stadium);
  // 後ろの壁として判定する範囲。円い壁は、側壁との角を少し重ねる
  const backEndS = metrics.sideWallStartS + (metrics.back ? 0 : 1);

  let enteredOutfieldStands = false;
  let enteredFoulStands = false;
  let enteredBackstopStands = false;
  let standBounces = 0;

  while (t < maxTime) {
    const prevX = x;
    const prevY = y;
    const prevZ = z;
    t += dt;

    if (!rolling) {
      const speed = Math.hypot(vx, vy, vz);
      const horizSpeed = Math.hypot(vx, vz);

      // 空気抗力 + バックスピン揚力（垂直方向上向き＋進行逆向き成分）
      const axDrag = -kDrag * speed * vx;
      const azDrag = -kDrag * speed * vz;
      const ayDrag = -kDrag * speed * vy;

      const liftMag = kMagnus * speed * horizSpeed;
      const ay = -GRAVITY + ayDrag + liftMag;

      vx += axDrag * dt;
      vy += ay * dt;
      vz += azDrag * dt;

      x += vx * dt;
      y += vy * dt;
      z += vz * dt;

      if (y > apexHeightM) apexHeightM = y;

      const inAnyStands = clearedFenceHR || enteredOutfieldStands || enteredFoulStands || enteredBackstopStands;

      // -------------------------------------------------------------------
      // A. 外野フェンス ＆ 外野防球金網ネット衝突判定（フェア〜ポール脇接合角まで完全カバー）
      // -------------------------------------------------------------------
      const radialDist = Math.hypot(x, z);
      const prevRadial = Math.hypot(prevX, prevZ);
      const curPhi = Math.atan2(x, -z);
      if (
        z < 0 &&
        curPhi >= metrics.outfieldMinPhi - 0.02 &&
        curPhi <= metrics.outfieldMaxPhi + 0.02 &&
        !inAnyStands &&
        !wallBouncedOnce
      ) {
        const clampedPhi = Math.max(-Math.PI / 4, Math.min(Math.PI / 4, curPhi));
        const localFenceDist = fenceDistance(input.stadium, clampedPhi);
        if (radialDist >= localFenceDist) {
          const spanR = Math.max(1e-4, radialDist - prevRadial);
          const alpha = Math.max(0, Math.min(1, (localFenceDist - prevRadial) / spanR));
          const yAtFence = prevY + (y - prevY) * alpha;
          const localFenceH = fenceHeightAt(input.stadium, clampedPhi);
          const totalOutfieldWallH = input.stadium.isPrison ? Math.max(20.0, localFenceH) : localFenceH + metrics.outfieldNetHeight;
          const isFairPoleAngle = !isFoulDirection && Math.abs(curPhi) <= Math.PI / 4 + 0.018;

          if (yAtFence > totalOutfieldWallH) {
            // 本塁打は、一度も地面に触れずに越えたときだけ
            if (isFairPoleAngle && bounces.length === 0) {
              clearedFenceHR = true;
              if (firstImpactTimeSec < 0) carryDistanceM = localFenceDist;
            } else {
              enteredOutfieldStands = true;
              bouncedOverFence = isFairPoleAngle;
            }
          } else if (yAtFence > Math.min(localFenceH, input.stadium.fenceSolid ?? Infinity)) {
            // 外野フェンス上の防球金網ネット（またはフェンス上側の網）に直撃：網がたわんでエネルギーを吸収し手前へポトリと落下
            if (isFairPoleAngle) hitFenceWall = true;
            wallBouncedOnce = true;
            const nx = x / radialDist;
            const nz = z / radialDist;
            const dotOut = vx * nx + vz * nz;
            if (dotOut > 0) {
              vx -= 1.18 * dotOut * nx;
              vz -= 1.18 * dotOut * nz;
            }
            vx *= 0.30;
            vz *= 0.30;
            vy = Math.min(vy * 0.25, 0.8);
            x = nx * (localFenceDist - 0.22);
            z = nz * (localFenceDist - 0.22);
            y = yAtFence;
          } else {
            // 外野ラバー／パネルフェンス本体に直撃：クッションボール反射
            if (isFairPoleAngle) hitFenceWall = true;
            wallBouncedOnce = true;
            const nx = x / radialDist;
            const nz = z / radialDist;
            const dotOut = vx * nx + vz * nz;
            if (dotOut > 0) {
              vx -= 1.56 * dotOut * nx;
              vz -= 1.56 * dotOut * nz;
              vx *= 0.82;
              vz *= 0.82;
              vy *= 0.62;
              x = nx * (localFenceDist - 0.18);
              z = nz * (localFenceDist - 0.18);
              y = Math.max(BALL_RADIUS, yAtFence);
            }
          }
        }
      }

      // -------------------------------------------------------------------
      // B. 一・三塁ファウル側壁 ＆ 内野防球ネット衝突判定
      // -------------------------------------------------------------------
      const signX: -1 | 1 = x < 0 ? -1 : 1;
      const absX = Math.abs(x);
      const sLine = (absX - z) * Math.SQRT1_2;
      const pFoul = (absX + z) * Math.SQRT1_2;
      const sideEndS = signX < 0 ? metrics.leftSideWallEndS : metrics.rightSideWallEndS;

      if (
        !clearedFenceHR &&
        !enteredOutfieldStands &&
        !enteredFoulStands &&
        !enteredBackstopStands &&
        sLine >= metrics.sideWallStartS - 0.5 &&
        sLine <= sideEndS + 0.8 &&
        pFoul >= foulWallAt(metrics, signX, sLine)
      ) {
        // 壁からの距離（内側が負）が 0 になる瞬間を求める
        const prevGap = (Math.abs(prevX) + prevZ) * Math.SQRT1_2 - foulWallAt(metrics, signX, (Math.abs(prevX) - prevZ) * Math.SQRT1_2);
        const gap = pFoul - foulWallAt(metrics, signX, sLine);
        const alpha = Math.max(0, Math.min(1, -prevGap / Math.max(1e-4, gap - prevGap)));
        const yAtSide = prevY + (y - prevY) * alpha;
        const sAtSide = ((Math.abs(prevX) - prevZ) * Math.SQRT1_2) * (1 - alpha) + sLine * alpha;
        const sideH = getSideFenceTotalHeightAtS(input.stadium, sAtSide);

        if (yAtSide > sideH.totalHeight) {
          // 側壁・防球ネットを越えて一・三塁内野スタンド／アルプス席へ飛び込み！
          enteredFoulStands = true;
        } else {
          const { x: nx, z: nz } = foulWallNormal(metrics, signX, sAtSide);
          const dotOut = vx * nx + vz * nz;
          if (yAtSide > sideH.solidHeight) {
            // 内野防球金網ネットに直撃：勢いを吸収してファウルゾーンへ落下
            if (dotOut > 0) {
              vx -= 1.15 * dotOut * nx;
              vz -= 1.15 * dotOut * nz;
            }
            vx *= 0.32;
            vz *= 0.32;
            vy = Math.min(vy * 0.25, 0.6);
          } else {
            // 低いファウルラバー側壁に直撃：フィールド側へ反射
            if (dotOut > 0) {
              vx -= 1.52 * dotOut * nx;
              vz -= 1.52 * dotOut * nz;
            }
            vx *= 0.78;
            vz *= 0.78;
            vy *= 0.58;
          }
          const clampedP = foulWallAt(metrics, signX, sAtSide) - 0.18;
          x = signX * (sAtSide + clampedP) * Math.SQRT1_2;
          z = (-sAtSide + clampedP) * Math.SQRT1_2;
          y = Math.max(BALL_RADIUS, yAtSide);
          wallBouncedOnce = true;
        }
      }

      // -------------------------------------------------------------------
      // C. 円筒バックネット（パッド壁 3.4m ＋ 防球ワイヤーネット 15.4m）衝突判定
      // -------------------------------------------------------------------
      if (
        !clearedFenceHR &&
        !enteredOutfieldStands &&
        !enteredFoulStands &&
        !enteredBackstopStands &&
        z > -2.0 &&
        sLine < backEndS &&
        radialDist >= backWallRadius(metrics, x, z)
      ) {
        const wallR = backWallRadius(metrics, x, z);
        const alpha = Math.max(
          0,
          Math.min(1, (wallR - prevRadial) / Math.max(1e-4, radialDist - prevRadial))
        );
        const yAtBs = prevY + (y - prevY) * alpha;
        const bsTotalH = metrics.backstopWallHeight + metrics.backstopNetHeight;
        if (yAtBs > bsTotalH) {
          enteredBackstopStands = true;
        } else {
          const near = backWallNear(metrics, x, z);
          const { nx, nz } = near;
          const dotOut = vx * nx + vz * nz;
          if (yAtBs > metrics.backstopWallHeight) {
            // バックネット金網直撃：網目で減衰し真下へ落下
            if (dotOut > 0) {
              vx -= 1.12 * dotOut * nx;
              vz -= 1.12 * dotOut * nz;
            }
            vx *= 0.28;
            vz *= 0.28;
            vy *= 0.25;
          } else {
            // バックネット下部パッド壁直撃
            if (dotOut > 0) {
              vx -= 1.45 * dotOut * nx;
              vz -= 1.45 * dotOut * nz;
            }
            vx *= 0.55;
            vz *= 0.55;
            vy *= 0.50;
          }
          x = near.x - nx * 0.18;
          z = near.z - nz * 0.18;
          y = Math.max(BALL_RADIUS, yAtBs);
          wallBouncedOnce = true;
        }
      }

      // -------------------------------------------------------------------
      // D. 観客席スロープ面（HR・ファウルスタンドイン後）の着弾＆停止判定
      // -------------------------------------------------------------------
      if (
        (wallBouncedOnce ||
          clearedFenceHR ||
          enteredOutfieldStands ||
          enteredFoulStands ||
          enteredBackstopStands) &&
        firstWallOrStandTimeSec === Infinity
      ) {
        firstWallOrStandTimeSec = t;
      }

      if (clearedFenceHR || enteredOutfieldStands || enteredFoulStands || enteredBackstopStands) {
        let standFloorY = BALL_RADIUS;
        if (clearedFenceHR || enteredOutfieldStands) {
          const clampedPhi = Math.max(-Math.PI / 4, Math.min(Math.PI / 4, curPhi));
          const fDist = fenceDistance(input.stadium, clampedPhi);
          standFloorY = metrics.fenceHeight + 0.15 + Math.max(0, Math.min(22, radialDist - fDist)) * (8.4 / 18.5);
        } else if (enteredFoulStands) {
          const depthP = Math.max(0, pFoul - foulWallAt(metrics, signX, sLine));
          standFloorY = 1.45 + Math.min(26.0, depthP) * 0.65;
        } else if (enteredBackstopStands) {
          const depthBs = Math.max(0, radialDist - backWallRadius(metrics, x, z));
          standFloorY = 3.5 + Math.min(30.0, depthBs) * (3.6 / 4.4);
        }

        // 球場ごとの客席は、描いているのと同じ斜面に落とす
        const shownFloor = standFloorAt(
          input.stadium, clearedFenceHR || enteredOutfieldStands ? 'OUT' : enteredFoulStands ? 'SIDE' : 'BACK', x, z,
        );
        if (shownFloor !== null) standFloorY = shownFloor + BALL_RADIUS;

        if (y <= standFloorY && vy < 0) {
          y = standFloorY;
          if (firstImpactTimeSec < 0) {
            firstImpactTimeSec = t;
            firstImpactPos = { x, y, z };
            carryDistanceM = Math.hypot(x, z);
          }
          standBounces++;
          bounces.push({ t, x, y, z, surface: 'DIRT' });
          if (standBounces >= 2 || Math.abs(vy) < 2.2) {
            samples.push({ t, x, y, z, vx: 0, vy: 0, vz: 0, grounded: true });
            break;
          }
          vy = -vy * 0.30;
          vx *= 0.42;
          vz *= 0.42;
        }
      } else if (y <= BALL_RADIUS && vy < 0) {
        // 通常のフィールド内着地・バウンド判定
        y = BALL_RADIUS;
        const onDirt = isOnDirt(input.stadium, x, z);
        const onArtificialTurf = input.stadium.infieldSurface === 'ARTIFICIAL_TURF';
        const surface: 'DIRT' | 'GRASS' = onDirt ? 'DIRT' : 'GRASS';

        if (firstImpactTimeSec < 0) {
          firstImpactTimeSec = t;
          firstImpactPos = { x, y: BALL_RADIUS, z };
          carryDistanceM = Math.hypot(x, z);
        }

        bounces.push({ t, x, y: BALL_RADIUS, z, surface });

        const eY = onDirt ? 0.50 : onArtificialTurf ? 0.46 : 0.38;
        const horizRetention = onDirt ? 0.82 : onArtificialTurf ? 0.85 : 0.76;

        vy = -vy * eY;
        vx *= horizRetention;
        vz *= horizRetention;
        grounded = true;

        if (Math.abs(vy) < 0.72) {
          vy = 0;
          rolling = true;
        }
      }
    } else {
      // 転がりフェーズ（地面摩擦 ＋ 外野フェンス・ファウル側壁・バックネット壁での確実な反射）
      const onDirt = isOnDirt(input.stadium, x, z);
      const onArtificialTurf = input.stadium.infieldSurface === 'ARTIFICIAL_TURF';
      const decel = onDirt ? 3.8 : onArtificialTurf ? 3.3 : 4.6;
      const hSpeed = Math.hypot(vx, vz);
      if (hSpeed <= 0.45) {
        vx = 0;
        vz = 0;
        samples.push({ t, x, y: BALL_RADIUS, z, vx: 0, vy: 0, vz: 0, grounded: true });
        break;
      }
      const nextSpeed = Math.max(0, hSpeed - decel * dt);
      const ratio = nextSpeed / hSpeed;
      vx *= ratio;
      vz *= ratio;
      x += vx * dt;
      z += vz * dt;
      y = BALL_RADIUS;

      // 1) 転がり中の外野フェンス反射（フェア〜ポール脇まで）
      const radialDist = Math.hypot(x, z);
      const curPhi = Math.atan2(x, -z);
      if (z < 0 && curPhi >= metrics.outfieldMinPhi - 0.02 && curPhi <= metrics.outfieldMaxPhi + 0.02) {
        const clampedPhi = Math.max(-Math.PI / 4, Math.min(Math.PI / 4, curPhi));
        const localFenceDist = fenceDistance(input.stadium, clampedPhi);
        if (radialDist >= localFenceDist) {
          const nx = x / radialDist;
          const nz = z / radialDist;
          const dotOut = vx * nx + vz * nz;
          if (dotOut > 0) {
            vx -= 1.45 * dotOut * nx;
            vz -= 1.45 * dotOut * nz;
            vx *= 0.65;
            vz *= 0.65;
            if (!isFoulDirection) hitFenceWall = true;
          }
          x = nx * (localFenceDist - 0.16);
          z = nz * (localFenceDist - 0.16);
        }
      }

      // 2) 転がり中の一・三塁ファウル側壁反射
      const signX: -1 | 1 = x < 0 ? -1 : 1;
      const absX = Math.abs(x);
      const sLine = (absX - z) * Math.SQRT1_2;
      const pFoul = (absX + z) * Math.SQRT1_2;
      const sideEndS = signX < 0 ? metrics.leftSideWallEndS : metrics.rightSideWallEndS;
      if (sLine >= metrics.sideWallStartS - 0.5 && sLine <= sideEndS + 0.8 && pFoul >= foulWallAt(metrics, signX, sLine)) {
        const { x: nx, z: nz } = foulWallNormal(metrics, signX, sLine);
        const dotOut = vx * nx + vz * nz;
        if (dotOut > 0) {
          vx -= 1.45 * dotOut * nx;
          vz -= 1.45 * dotOut * nz;
          vx *= 0.65;
          vz *= 0.65;
        }
        const clampedP = foulWallAt(metrics, signX, sLine) - 0.16;
        x = signX * (sLine + clampedP) * Math.SQRT1_2;
        z = (-sLine + clampedP) * Math.SQRT1_2;
      }

      // 3) 転がり中のバックネット壁反射
      if (z > -2.0 && sLine < backEndS && radialDist >= backWallRadius(metrics, x, z)) {
        const near = backWallNear(metrics, x, z);
        const { nx, nz } = near;
        const dotOut = vx * nx + vz * nz;
        if (dotOut > 0) {
          vx -= 1.40 * dotOut * nx;
          vz -= 1.40 * dotOut * nz;
          vx *= 0.55;
          vz *= 0.55;
        }
        x = near.x - nx * 0.16;
        z = near.z - nz * 0.16;
      }
    }

    // 30Hz (4ステップに1回) でサンプル格納（十分な解像度かつ軽量）
    if (samples.length === 0 || t - samples[samples.length - 1].t >= 1 / 40) {
      samples.push({ t, x, y, z, vx, vy, vz, grounded });
    }
  }

  const last = samples[samples.length - 1];
  if (firstImpactTimeSec < 0) {
    firstImpactTimeSec = last.t;
    firstImpactPos = { x: last.x, y: last.y, z: last.z };
    carryDistanceM = Math.hypot(last.x, last.z);
  }

  return {
    samples,
    bounces,
    firstImpactTimeSec,
    firstImpactPos,
    apexHeightM,
    carryDistanceM,
    finalDistanceM: Math.hypot(last.x, last.z),
    totalSimTimeSec: last.t,
    isFoulDirection,
    clearedFenceHR,
    bouncedOverFence,
    hitFenceWall,
    firstWallOrStandTimeSec,
  };
}

/**
 * 事前計算された打球タイムラインの任意時刻 t (s) を線形補間でサンプリングする。
 */
export function sampleBattedBallAtTime(
  sim: BattedBallSimResult,
  tSec: number,
): BattedBallSample {
  const arr = sim.samples;
  if (arr.length === 0) {
    return { t: 0, x: 0, y: 0.9, z: 0.2, vx: 0, vy: 0, vz: 0, grounded: false };
  }
  if (tSec <= arr[0].t) return arr[0];
  const last = arr[arr.length - 1];
  if (tSec >= last.t) return last;

  let lo = 0;
  let hi = arr.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (arr[mid].t <= tSec) lo = mid;
    else hi = mid;
  }
  const a = arr[lo];
  const b = arr[hi];
  const span = Math.max(1e-6, b.t - a.t);
  const alpha = (tSec - a.t) / span;
  return {
    t: tSec,
    x: a.x + (b.x - a.x) * alpha,
    y: a.y + (b.y - a.y) * alpha,
    z: a.z + (b.z - a.z) * alpha,
    vx: a.vx + (b.vx - a.vx) * alpha,
    vy: a.vy + (b.vy - a.vy) * alpha,
    vz: a.vz + (b.vz - a.vz) * alpha,
    grounded: alpha < 0.5 ? a.grounded : b.grounded,
  };
}

/**
 * 打球の現在速度 (m/s) に応じたトレーサー尾長 (m) を算出する。
 * 速い打球ほど長く鋭く（最大 ~22m）、減速・遅いゴロほど短くなり（~0.4〜4m）、停止付近で 0 に収束する。
 */
export function calcSpeedScaledTrailLength(speedMps: number): number {
  if (speedMps <= 1.2) return 0;
  const speedNorm = Math.max(0, Math.min(1.25, speedMps / 44.0));
  return Math.max(
    0.25,
    Math.min(22.0, 20.0 * speedNorm * (0.42 + 0.58 * Math.min(1.0, speedNorm))),
  );
}

/**
 * 指定時刻 tSec における打球の現在位置と速度ベクトルから、
 * 現在速度に比例した尾長を持つポリライン点列（末尾側→先頭ボール側）を抽出する。
 * 捕球・停止時刻 interceptSec 以降は fadeSec にかけて尾がボール側へ吸い込まれるように消滅する。
 */
export function sampleSpeedScaledTrail(
  sim: BattedBallSimResult,
  tSec: number,
  interceptSec: number,
  fadeSec = 0.28,
): { x: number; y: number; z: number }[] {
  if (sim.samples.length === 0 || tSec <= 0.01) return [];
  const activeT = Math.min(tSec, interceptSec);
  const head = sampleBattedBallAtTime(sim, activeT);
  const speedMps = Math.hypot(head.vx, head.vy, head.vz);
  let targetLenM = calcSpeedScaledTrailLength(speedMps);

  if (tSec > interceptSec) {
    const post = tSec - interceptSec;
    if (post >= fadeSec) return [];
    targetLenM *= 1 - post / fadeSec;
  }
  if (targetLenM <= 0.12) return [];

  const reversed: { x: number; y: number; z: number }[] = [
    { x: head.x, y: head.y, z: head.z },
  ];
  let accumLen = 0;
  let prev = reversed[0];

  let idx = sim.samples.length - 1;
  while (idx >= 0 && sim.samples[idx].t >= activeT - 1e-5) {
    idx--;
  }

  for (let i = idx; i >= 0; i--) {
    const pt = sim.samples[i];
    const segLen = Math.hypot(prev.x - pt.x, prev.y - pt.y, prev.z - pt.z);
    if (segLen < 1e-5) continue;

    if (accumLen + segLen >= targetLenM) {
      const rem = targetLenM - accumLen;
      const frac = Math.max(0, Math.min(1, rem / segLen));
      reversed.push({
        x: prev.x + (pt.x - prev.x) * frac,
        y: prev.y + (pt.y - prev.y) * frac,
        z: prev.z + (pt.z - prev.z) * frac,
      });
      break;
    }

    reversed.push({ x: pt.x, y: pt.y, z: pt.z });
    accumLen += segLen;
    prev = pt;
  }

  if (reversed.length < 2) return [];
  reversed.reverse();
  return reversed;
}
