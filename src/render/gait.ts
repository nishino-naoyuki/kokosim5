/**
 * 足運び（歩く・走る・横や後ろへ動く）の共通モジュール。
 *
 * 選手や審判の「実際に動いた距離と向き」から左右の足の位置を決める。
 * 着いている足は、体が進んだ分だけ体から見て後ろへ下がるので、地面に対して止まって見える。
 * 捕球・送球・判定など、どんな姿勢の途中でも、体が動いている間は足が必ず動く。
 */
import type * as THREE from 'three';

const TWO_PI = Math.PI * 2;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const smooth = (v: number) => {
  const c = clamp(v, 0, 1);
  return c * c * (3 - 2 * c);
};

/** 前へ進むときの速さ (m/s) → 1歩の長さ (m) */
const STEP_TABLE: ReadonlyArray<readonly [number, number]> = [
  [0, 0.4], [1.5, 0.84], [2, 1.1], [3, 1.3], [5, 1.62], [8, 1.98], [10, 2.2],
];
/** これより遅い足の回転にはしない (rad/s)。低速では歩幅のほうを縮める */
const MIN_CADENCE = 5;
/** 踏んだ足が、想定の位置からずれてよい長さ (m)。超えたら引きずらずに寄せる */
const MAX_PLANT_OFFSET = 0.3;
/** 曲がりながら走るとき、体を内側へ倒す角度の上限 (rad) */
const MAX_BANK = 0.4;
/** 足首から母趾球までの長さ */
const FOOT_FORWARD = 0.11;

export interface LegGeometry {
  /** 股関節から足首までの長さ */
  legM: number;
  /** 足裏を着けたときの足首の高さ */
  ankleM: number;
}

export interface GaitShape {
  stepM: number;
  /** 1歩で、着いた足が体の下を通り過ぎる長さ */
  stanceM: number;
  /** 1周期のうち、足が着いている割合 */
  duty: number;
  /** 足の回転の速さ（左右1歩ずつで 2π） */
  omega: number;
}

/** 速さと向き（体から見た単位ベクトル。+Z が正面）から、歩幅と歩数を決める */
export function gaitShape(speedMps: number, dirX = 0, dirZ = 1, stepLenM?: number): GaitShape {
  const v = Math.max(0, speedMps);
  let i = 0;
  while (i < STEP_TABLE.length - 2 && v > STEP_TABLE[i + 1][0]) i++;
  const [v0, l0] = STEP_TABLE[i];
  const [v1, l1] = STEP_TABLE[i + 1];
  const forward = l0 + (l1 - l0) * clamp((v - v0) / (v1 - v0), 0, 1);
  // 横や後ろへは、足を交差させない小さな歩幅で動く
  const side = dirX * dirX;
  const back = dirZ < 0 ? dirZ * dirZ : 0;
  const ahead = Math.max(0, 1 - side - back);
  const natural = forward * (ahead + 0.7 * back + 0.56 * side);
  const stepM = Math.max(0.01, stepLenM ?? Math.min(natural, (Math.PI * v) / MIN_CADENCE));
  const stanceM = Math.min(0.86 * ahead + 0.58 * back + 0.38 * side, stepM * 1.24);
  return { stepM, stanceM, duty: stanceM / (2 * stepM), omega: Math.max(MIN_CADENCE, (Math.PI * v) / stepM) };
}

export interface FootTarget {
  /** 足首の位置（体の足元が原点。+Z が正面） */
  x: number;
  y: number;
  z: number;
  /** 足の傾き（正でつま先が下） */
  pitch: number;
  /** 足が地面を踏む点（体から見た位置） */
  ballX: number;
  ballZ: number;
  /** 着いていれば 0、浮いている間は踏み出しの進み具合 0〜1 */
  air: number;
}

export interface GaitPose {
  /** x が負の側の足と、正の側の足 */
  neg: FootTarget;
  pos: FootTarget;
  /** 着いた足に届くための股関節の高さ */
  hipY: number;
  /** 腕と腰の振りの位相。正の側の足がいちばん前のとき sin = 1 */
  swing: number;
}

/** cycle: 0〜1。0 で正の側の足が着地し、0.5 で負の側の足が着地する */
export function gaitPose(
  geo: LegGeometry, speedMps: number, dirX: number, dirZ: number, cycle: number, stepLenM?: number, minLiftM = 0,
): GaitPose {
  const g = gaitShape(speedMps, dirX, dirZ, stepLenM);
  const duty = Math.max(0.05, g.duty);
  const half = g.stanceM / 2;
  const side = Math.abs(dirX);
  const run = clamp((speedMps - 1.2) / 6, 0, 1);
  const front = Math.max(0, dirZ);
  const width = 0.085 + 0.115 * side;
  const lift = Math.max(minLiftM, Math.min((0.075 + 0.4 * Math.pow(run, 1.3)) * front + 0.075 * (1 - front), 0.03 + g.stepM * 0.3));
  const pushOff = (0.3 + 0.6 * run) * front * clamp(g.stanceM / 0.5, 0, 1);
  // 速く走るときは体の近くに着き、後ろへ長く押す。そのぶん腰を高く保てる
  const behind = 0.08 * run * front;
  // 蹴ったあと、かかとを尻へ引きつける
  const tuck = 0.55 * run * front;
  const heelLand = 0.16 * front * clamp(g.stanceM / 0.5, 0, 1);

  const foot = (u: number, sign: number): FootTarget => {
    let along: number;
    let ballY = 0;
    let pitch: number;
    let air = 0;
    if (u < duty) {
      const s = u / duty;
      along = half - g.stanceM * s;
      pitch = pushOff * smooth((s - 0.5) / 0.5) - heelLand * (1 - smooth(s / 0.25));
    } else {
      const s = (u - duty) / (1 - duty);
      air = Math.max(1e-6, s);
      // 後ろへ蹴ったあと前へ振り出し、着く直前は引き戻しながら下ろす
      const m = -Math.min(0.9, (g.stanceM / duty) * (1 - duty));
      const s2 = s * s;
      const s3 = s2 * s;
      along = -half * (2 * s3 - 3 * s2 + 1) + m * (s3 - 2 * s2 + s) + half * (-2 * s3 + 3 * s2) + m * (s3 - s2);
      ballY = lift * Math.sin(Math.PI * Math.pow(s, 0.8 - 0.12 * run * front));
      pitch = pushOff * (1 - smooth(s / 0.65)) + tuck * Math.sin(Math.PI * Math.min(1, s / 0.6)) ** 2 - heelLand * smooth((s - 0.5) / 0.5);
    }
    if (pitch < 0) ballY += (FOOT_FORWARD + 0.05) * Math.sin(-pitch);
    along -= behind;
    const c = Math.cos(pitch);
    const sn = Math.sin(pitch);
    return {
      x: sign * width + dirX * along,
      y: ballY + geo.ankleM * c + FOOT_FORWARD * sn,
      z: FOOT_FORWARD + 0.02 + dirZ * along + geo.ankleM * sn - FOOT_FORWARD * c,
      pitch,
      ballX: sign * width + dirX * along,
      ballZ: FOOT_FORWARD + 0.02 + dirZ * along,
      air,
    };
  };

  const u = ((cycle % 1) + 1) % 1;
  // 両足が浮いている間だけ、体が少し持ち上がる
  const air = ((u % 0.5) - duty) / Math.max(0.01, 0.5 - duty);
  const hop = duty < 0.5 && air > 0 ? 0.035 * run * Math.sin(Math.PI * air) : 0;
  const reach = geo.legM * 0.985;
  return {
    pos: foot(u, 1),
    neg: foot((u + 0.5) % 1, -1),
    hipY: geo.ankleM + Math.sqrt(Math.max(0.2, reach * reach - (half + 0.03 - behind) ** 2)) + hop,
    swing: (u - 0.92) * TWO_PI + Math.PI / 2,
  };
}

/** 1人分の足運び。毎フレーム、位置を動かしたあとに update を呼ぶ */
export class Footwork {
  private hasPrev = false;
  private px = 0;
  private pz = 0;
  private yaw = 0;
  private vx = 0;
  private vz = 0;
  private turn = 0;
  private cycle = Math.random();
  private stepLenM: number | undefined;
  /** 左右の足が踏んでいる地面の位置と、想定の位置からのずれ（体から見た向き） */
  private readonly plants = [0, 1].map(() => ({ on: false, x: 0, z: 0, dx: 0, dz: 0 }));
  private current: GaitPose | null = null;
  /** 足運びの効き具合 0〜1（止まっていれば 0） */
  weight = 0;
  speedMps = 0;
  /** 曲がる内側へ体を倒す角度 (rad)。+X 側へ倒れるとき正 */
  bank = 0;

  constructor(private readonly geo: LegGeometry) {}

  /** 瞬間移動や場面の切り替えのあとに呼ぶ */
  reset(): void {
    this.hasPrev = false;
    this.release();
    this.vx = this.vz = this.turn = this.weight = this.speedMps = this.bank = 0;
  }

  /**
   * @param body 体の足元（位置と向きを持つ）
   * @param mirror 左右を反転して描くリグなら -1
   * @param hintMps その場で走る動きを見せるときの速さ
   */
  update(body: THREE.Object3D, dtSec: number, mirror = 1, hintMps = 0, stepLenM?: number): void {
    body.updateWorldMatrix(true, false);
    const e = body.matrixWorld.elements;
    const [x, z] = [e[12], e[14]];
    const yaw = Math.atan2(e[8], e[10]);
    if (dtSec <= 0 || !this.hasPrev) {
      this.reset();
      this.hasPrev = true;
      this.px = x; this.pz = z; this.yaw = yaw;
      if (dtSec <= 0) return;
    }
    let wx = (x - this.px) / dtSec;
    let wz = (z - this.pz) / dtSec;
    if (Math.hypot(wx, wz) > 14) wx = wz = 0;
    const dYaw = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw));
    this.px = x; this.pz = z; this.yaw = yaw;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const lx = (wx * cos - wz * sin) * mirror;
    let lz = wx * sin + wz * cos;
    if (hintMps > 0.3 && Math.hypot(lx, lz) < 0.05) lz = hintMps;
    const k = 1 - Math.exp(-dtSec * 40);
    this.vx += (lx - this.vx) * k;
    this.vz += (lz - this.vz) * k;
    this.turn += (Math.min(12, Math.abs(dYaw) / dtSec) - this.turn) * (1 - Math.exp(-dtSec * 14));
    this.speedMps = Math.hypot(this.vx, this.vz);
    this.stepLenM = stepLenM;
    // 遠心力とつり合う分だけ、曲がる内側へ倒れる（遅い動きでは倒れない）
    const pull = this.vz > 2.5 ? Math.atan((this.vz * (dYaw / dtSec) * mirror) / 9.8) : 0;
    this.bank += (clamp(pull, -MAX_BANK, MAX_BANK) - this.bank) * (1 - Math.exp(-dtSec * 7));
    // その場で向きを変えるときも、足を踏み替える
    const want = Math.max(smooth((this.speedMps - 0.06) / 0.2), smooth((this.turn - 1.2) / 1.6));
    this.weight += (want - this.weight) * (1 - Math.exp(-dtSec * (want > this.weight ? 24 : 9)));
    if (this.weight < 0.01) {
      this.weight = 0;
      this.release();
      return;
    }
    const [dx, dz] = this.direction();
    const omega = Math.max(gaitShape(this.speedMps, dx, dz, stepLenM).omega, Math.min(10, this.turn * 2.2));
    this.cycle = (this.cycle + (omega * dtSec) / TWO_PI) % 1;
    this.current = this.nominal();
    [this.current.neg, this.current.pos].forEach((foot, i) => {
      const p = this.plants[i];
      if (foot.air === 0) {
        if (!p.on) {
          // 着地した場所を覚え、離れるまでそこを踏み続ける（体の向きが変わっても足は残る）
          const [bx, bz] = [(foot.ballX + p.dx) * mirror, foot.ballZ + p.dz];
          p.on = true;
          p.x = x + bx * cos + bz * sin;
          p.z = z - bx * sin + bz * cos;
        }
        const [ox, oz] = [p.x - x, p.z - z];
        p.dx = (ox * cos - oz * sin) * mirror - foot.ballX;
        p.dz = ox * sin + oz * cos - foot.ballZ;
        const off = Math.hypot(p.dx, p.dz);
        if (off > MAX_PLANT_OFFSET) {
          p.dx *= MAX_PLANT_OFFSET / off;
          p.dz *= MAX_PLANT_OFFSET / off;
        }
      } else {
        p.on = false;
        const fade = Math.exp(-dtSec * 14);
        p.dx *= fade;
        p.dz *= fade;
        // 体を内側へ倒しているときは、浮いた足もその傾きに沿って運ぶ
        foot.x += (foot.y - this.geo.ankleM) * Math.tan(this.bank) * smooth(foot.air * 4) * smooth((1 - foot.air) * 4);
      }
      foot.x += p.dx;
      foot.z += p.dz;
    });
  }

  private release(): void {
    for (const p of this.plants) {
      p.on = false;
      p.dx = p.dz = 0;
    }
    this.current = null;
  }

  private direction(): [number, number] {
    return this.speedMps > 0.02 ? [this.vx / this.speedMps, this.vz / this.speedMps] : [0, 1];
  }

  pose(): GaitPose {
    return this.current ?? this.nominal();
  }

  private nominal(): GaitPose {
    const [dx, dz] = this.direction();
    return gaitPose(this.geo, this.speedMps, dx, dz, this.cycle, this.stepLenM, 0.05 * smooth((this.turn - 1.2) / 1.6));
  }
}

/** 膝が前へ曲がる2本の骨で、足首を target へ届かせる角度（XYZ 順の回転） */
export function solveHipKnee(
  /** 股関節から足首へのベクトル（骨盤の座標） */
  x: number, y: number, z: number, thigh: number, shin: number,
): { hipX: number; hipZ: number; knee: number } {
  const d = clamp(Math.hypot(x, y, z), Math.abs(thigh - shin) + 0.12, (thigh + shin) * 0.999);
  const knee = Math.acos(clamp((d * d - thigh * thigh - shin * shin) / (2 * thigh * shin), -1, 1));
  const down = thigh + shin * Math.cos(knee);
  const hipZ = Math.asin(clamp(x / down, -0.9, 0.9));
  const turn = Math.atan2(z, y) - Math.atan2(-shin * Math.sin(knee), -down * Math.cos(hipZ));
  return {
    // 姿勢の角度と混ぜるので、必ず近い回り方の角度にする
    hipX: Math.atan2(Math.sin(turn), Math.cos(turn)),
    hipZ,
    knee,
  };
}
