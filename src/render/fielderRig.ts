import * as THREE from 'three';
import {
  createAnimeCelMaterial,
  createCelMesh,
  createAnimeHeadTexture,
  createJerseyTorsoTexture,
  createPantsTexture,
  createSocksTexture,
  numToHex,
  type PlayerStyleOptions,
} from './matchPlayers';

export type FielderMotionMode =
  | 'READY'
  | 'RELAX'
  | 'SPRINT'
  | 'CATCH_GROUND'
  | 'CATCH_HIGH'
  | 'STRETCH_1B'
  | 'THROW'
  | 'LOOK_UP_WALL'
  /** 打球へ横っ飛び（actionP 0〜1：踏み切り→着地→伏せる） */
  | 'DIVE'
  /** 体の正面を保ったまま横へ動く */
  | 'SHUFFLE'
  /** 打球を見ながら後ろへ下がる */
  | 'BACKPEDAL'
  /** 跳び上がって捕る */
  | 'JUMP_CATCH'
  /** 塁で走者にタッチする */
  | 'TAG'
  /** 膝に手をついて見守る */
  | 'WATCH';

export interface FielderMotionParams {
  mode: FielderMotionMode;
  /** 走行時の累積サイクル角 (rad) または READY/RELAX 時の呼吸位相 (rad) */
  cycleRad?: number;
  /** 現在の移動速度 (m/s) - SPRINT 時のストライド・前傾角制御に使用 */
  speedMps?: number;
  /** 送球モーション進捗 (0.0 .. 1.0) */
  throwProgress?: number;
  /** DIVE / JUMP_CATCH / TAG の進み具合 (0〜1) */
  actionP?: number;
  /** 顔だけを向ける左右の角度 (rad) */
  headYaw?: number;
  /** 右手にボールを保持しているか */
  hasBall?: boolean;
  /** フレーム経過秒（指定時は関節角・骨盤位置に人間らしい慣性補間を適用） */
  dtSec?: number;
}

/**
 * 実測移動速度 vMps (m/s) から、スパイクの接地歩幅と整合する人間らしい走行ピッチ角速度 ω (rad/s) を算出する。
 * - 2.0 m/s（軽いジョグ）：歩幅約 1.28m → 約 1.56 歩/秒（4.9 rad/s）
 * - 5.0 m/s（中速走行）：歩幅約 1.71m → 約 2.92 歩/秒（9.2 rad/s）
 * - 8.1 m/s（全力疾走）：歩幅約 2.15m → 約 3.77 歩/秒（11.8 rad/s）
 */
export function calcHumanRunCadenceRadPerSec(vMps: number): number {
  const v = Math.max(0, vMps);
  if (v < 0.08) return 0;
  const stepLenM = 1.00 + 0.142 * v;
  return (Math.PI * v) / stepLenM;
}

export interface FielderRigBones {
  rigRoot: THREE.Group;
  pelvisBone: THREE.Group;
  spineBone: THREE.Group;
  headBone: THREE.Group;
  rShoulderBone: THREE.Group;
  rElbowBone: THREE.Group;
  lShoulderBone: THREE.Group;
  lElbowBone: THREE.Group;
  rHipBone: THREE.Group;
  rKneeBone: THREE.Group;
  rAnkleBone: THREE.Group;
  lHipBone: THREE.Group;
  lKneeBone: THREE.Group;
  lAnkleBone: THREE.Group;
  handBallMesh?: THREE.Object3D;
  shadowMesh?: THREE.Object3D;
  /** 足の裏を地面に合わせるための脚の寸法（野手リグのみ） */
  legLens?: { hipDrop: number; thigh: number; shin: number; sole: number };
}

export interface AnimatedFielder3D {
  group: THREE.Group;
  role: string;
  bones: FielderRigBones;
  setMotion: (params: FielderMotionParams) => void;
  resetReady: () => void;
  /** グラブを target（ワールド座標）へ伸ばす。setMotion の後に呼ぶ */
  aimGlove: (target: THREE.Vector3, w: number) => void;
  /** 送球する手の位置（ワールド座標） */
  getThrowHandWorldPosition: (out: THREE.Vector3) => THREE.Vector3;
}

export interface FielderAssetPool {
  createFielder: (role: string) => AnimatedFielder3D;
  setTeamColors: (opts: Partial<PlayerStyleOptions>) => void;
  dispose: () => void;
}

function clampVal(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

interface TargetRigPose {
  px: number; py: number; pz: number;
  prx: number; pry: number; prz: number;
  srx: number; sry: number; srz: number;
  hrx: number; hry: number; hrz: number;
  lHipX: number; lHipZ: number; lKneeX: number; lAnkX: number;
  rHipX: number; rHipZ: number; rKneeX: number; rAnkX: number;
  lShX: number; lShY: number; lShZ: number; lElX: number;
  rShX: number; rShY: number; rShZ: number; rElX: number;
  shadowZ: number;
}

interface RigSmoothState {
  pose: TargetRigPose;
  lastMode: FielderMotionMode;
}

const rigSmoothMap = new WeakMap<FielderRigBones, RigSmoothState>();

function lerpPose(cur: TargetRigPose, tgt: TargetRigPose, alphaBody: number, alphaLimbs: number): void {
  const lb = (a: number, b: number) => a + (b - a) * alphaBody;
  const ll = (a: number, b: number) => a + (b - a) * alphaLimbs;

  cur.px = lb(cur.px, tgt.px);
  cur.py = lb(cur.py, tgt.py);
  cur.pz = lb(cur.pz, tgt.pz);
  cur.prx = lb(cur.prx, tgt.prx);
  cur.pry = lb(cur.pry, tgt.pry);
  cur.prz = lb(cur.prz, tgt.prz);
  cur.srx = lb(cur.srx, tgt.srx);
  cur.sry = lb(cur.sry, tgt.sry);
  cur.srz = lb(cur.srz, tgt.srz);
  cur.hrx = lb(cur.hrx, tgt.hrx);
  cur.hry = lb(cur.hry, tgt.hry);
  cur.hrz = lb(cur.hrz, tgt.hrz);
  cur.shadowZ = lb(cur.shadowZ, tgt.shadowZ);

  cur.lHipX = ll(cur.lHipX, tgt.lHipX);
  cur.lHipZ = ll(cur.lHipZ, tgt.lHipZ);
  cur.lKneeX = ll(cur.lKneeX, tgt.lKneeX);
  cur.lAnkX = ll(cur.lAnkX, tgt.lAnkX);
  cur.rHipX = ll(cur.rHipX, tgt.rHipX);
  cur.rHipZ = ll(cur.rHipZ, tgt.rHipZ);
  cur.rKneeX = ll(cur.rKneeX, tgt.rKneeX);
  cur.rAnkX = ll(cur.rAnkX, tgt.rAnkX);

  cur.lShX = ll(cur.lShX, tgt.lShX);
  cur.lShY = ll(cur.lShY, tgt.lShY);
  cur.lShZ = ll(cur.lShZ, tgt.lShZ);
  cur.lElX = ll(cur.lElX, tgt.lElX);
  cur.rShX = ll(cur.rShX, tgt.rShX);
  cur.rShY = ll(cur.rShY, tgt.rShY);
  cur.rShZ = ll(cur.rShZ, tgt.rShZ);
  cur.rElX = ll(cur.rElX, tgt.rElX);
}

const _aimLocal = new THREE.Vector3();
const _aimHand = new THREE.Vector3();
const _aimQ = new THREE.Quaternion();

/**
 * グラブの手を target（ワールド座標）へ伸ばす。applyFielderRigMotion の後に呼ぶ。
 * 届かない距離なら、その方向へ腕を伸ばし切る。w は効き具合 0〜1。
 */
export function aimGloveAt(bones: FielderRigBones, target: THREE.Vector3, w: number): void {
  const { lShoulderBone, lElbowBone } = bones;
  const torso = lShoulderBone.parent;
  if (w <= 0.001 || !torso) return;
  const upper = Math.max(0.1, Math.abs(lElbowBone.position.y));
  const fore = upper * 0.92 + 0.07; // 前腕＋グラブの捕球面まで
  torso.updateWorldMatrix(true, false);
  torso.worldToLocal(_aimLocal.copy(target)).sub(lShoulderBone.position);
  const reach = clampVal(_aimLocal.length(), Math.abs(upper - fore) + 0.12, (upper + fore) * 0.985);
  _aimLocal.normalize();
  const bend = Math.PI - Math.acos(clampVal((upper * upper + fore * fore - reach * reach) / (2 * upper * fore), -1, 1));
  _aimHand.set(0, -upper - fore * Math.cos(bend), fore * Math.sin(bend)).normalize();
  _aimQ.setFromUnitVectors(_aimHand, _aimLocal);
  lShoulderBone.quaternion.slerp(_aimQ, w);
  lElbowBone.rotation.x += (-bend - lElbowBone.rotation.x) * w;
}

type ThrowPose = Pick<
  TargetRigPose,
  | 'py' | 'pz' | 'prx' | 'pry' | 'srx' | 'sry' | 'hrx' | 'hry'
  | 'lHipX' | 'lHipZ' | 'lKneeX' | 'lAnkX' | 'rHipX' | 'rHipZ' | 'rKneeX' | 'rAnkX'
  | 'lShX' | 'lShY' | 'lShZ' | 'lElX' | 'rShX' | 'rShY' | 'rShZ' | 'rElX'
>;

/** 送球動作でボールが手を離れる進み具合 */
const THROW_RELEASE_P = 0.55;

/**
 * 送球の要点となる姿勢（r = 投げる手、l = グラブの手）。
 * 投げる腕は shZ を増やすと横へ上がり、shX を負にすると肘から先が前→上→後ろへ倒れる。
 */
const THROW_KEYS: Array<{ t: number; pose: ThrowPose }> = [
  { t: 0, pose: {
    py: 0.7, pz: 0, prx: 0.24, pry: 0, srx: 0.5, sry: 0.05, hrx: -0.45, hry: 0,
    lHipX: -0.85, lHipZ: -0.16, lKneeX: 1.15, lAnkX: -0.4, rHipX: -0.75, rHipZ: 0.16, rKneeX: 1.1, rAnkX: -0.4,
    lShX: -1.0, lShY: 0.1, lShZ: 0.1, lElX: -0.7, rShX: -0.95, rShY: -0.1, rShZ: -0.1, rElX: -0.75 } },
  // 胸の前で握り替える
  { t: 0.2, pose: {
    py: 0.82, pz: 0.02, prx: 0.1, pry: 0.3, srx: 0.18, sry: 0.3, hrx: -0.16, hry: -0.55,
    lHipX: -0.62, lHipZ: -0.08, lKneeX: 0.85, lAnkX: -0.2, rHipX: -0.2, rHipZ: 0.12, rKneeX: 0.45, rAnkX: -0.15,
    lShX: -0.95, lShY: 0.1, lShZ: 0.12, lElX: -1.35, rShX: -0.85, rShY: -0.1, rShZ: -0.05, rElX: -1.5 } },
  // 横を向いて踏み出し、両腕を割る
  { t: 0.36, pose: {
    py: 0.84, pz: 0.08, prx: 0.02, pry: 0.62, srx: 0.02, sry: 0.52, hrx: -0.02, hry: -1.05,
    lHipX: -0.72, lHipZ: -0.18, lKneeX: 0.5, lAnkX: -0.05, rHipX: 0.12, rHipZ: 0.16, rKneeX: 0.5, rAnkX: -0.1,
    lShX: -0.55, lShY: 0, lShZ: -1.3, lElX: -0.5, rShX: -0.75, rShY: 0.3, rShZ: 1.2, rElX: -1.15 } },
  // 前足が着き、肘が肩の高さ・手が頭の後ろ
  { t: 0.46, pose: {
    py: 0.82, pz: 0.14, prx: 0.06, pry: 0.12, srx: -0.04, sry: 0.4, hrx: 0, hry: -0.5,
    lHipX: -0.74, lHipZ: -0.08, lKneeX: 0.52, lAnkX: 0.1, rHipX: 0.42, rHipZ: 0.12, rKneeX: 0.5, rAnkX: 0.3,
    lShX: -0.8, lShY: 0, lShZ: -0.7, lElX: -1.2, rShX: -1.95, rShY: 0.25, rShZ: 1.55, rElX: -1.6 } },
  // 頭の横の高い位置で放す
  { t: THROW_RELEASE_P, pose: {
    py: 0.82, pz: 0.2, prx: 0.16, pry: -0.2, srx: 0.22, sry: -0.18, hrx: -0.2, hry: 0.32,
    lHipX: -0.72, lHipZ: -0.06, lKneeX: 0.42, lAnkX: 0.12, rHipX: 0.6, rHipZ: 0.1, rKneeX: 0.5, rAnkX: 0.45,
    lShX: -0.6, lShY: 0, lShZ: -0.3, lElX: -1.7, rShX: -1.3, rShY: -0.5, rShZ: 2.0, rElX: -0.4 } },
  { t: 0.72, pose: {
    py: 0.8, pz: 0.24, prx: 0.3, pry: -0.42, srx: 0.5, sry: -0.42, hrx: -0.5, hry: 0.72,
    lHipX: -0.78, lHipZ: -0.06, lKneeX: 0.45, lAnkX: 0.05, rHipX: 0.55, rHipZ: 0.1, rKneeX: 0.85, rAnkX: 0.5,
    lShX: -0.4, lShY: 0, lShZ: -0.25, lElX: -1.8, rShX: -1.1, rShY: -0.2, rShZ: 0.35, rElX: -0.3 } },
  { t: 1, pose: {
    py: 0.84, pz: 0.2, prx: 0.2, pry: -0.25, srx: 0.34, sry: -0.3, hrx: -0.35, hry: 0.5,
    lHipX: -0.55, lHipZ: -0.1, lKneeX: 0.5, lAnkX: -0.1, rHipX: -0.2, rHipZ: 0.12, rKneeX: 0.7, rAnkX: -0.1,
    lShX: -0.35, lShY: 0, lShZ: -0.2, lElX: -1.4, rShX: -0.7, rShY: 0, rShZ: -0.35, rElX: -0.5 } },
];

/**
 * 野手リグ・投手リグ共通の3D関節ボーンアニメーション適用関数。
 * 頂点バッファ再計算を行わず、純粋なオイラー回転＋関節慣性補間で60fps滑らかに動作する。
 * 座標規約: ローカル +Z = キャラクター正面、+Y = 上、腕・脚メッシュは各ボーン原点から -Y 方向へ伸長。
 */
export function applyFielderRigMotion(bones: FielderRigBones, params: FielderMotionParams): void {
  const {
    rigRoot,
    pelvisBone,
    spineBone,
    headBone,
    rShoulderBone,
    rElbowBone,
    lShoulderBone,
    lElbowBone,
    rHipBone,
    rKneeBone,
    rAnkleBone,
    lHipBone,
    lKneeBone,
    lAnkleBone,
    handBallMesh,
    shadowMesh,
  } = bones;

  rigRoot.scale.set(1, 1, 1);
  rigRoot.rotation.set(0, 0, 0);
  if (handBallMesh) {
    handBallMesh.visible = Boolean(params.hasBall);
  }

  const mode = params.mode;
  const phase = params.cycleRad ?? 0;

  const tgt: TargetRigPose = {
    px: 0, py: 0.82, pz: 0,
    prx: 0, pry: 0, prz: 0,
    srx: 0, sry: 0, srz: 0,
    hrx: 0, hry: 0, hrz: 0,
    lHipX: 0, lHipZ: -0.10, lKneeX: 0.3, lAnkX: -0.1,
    rHipX: 0, rHipZ: 0.10, rKneeX: 0.3, rAnkX: -0.1,
    lShX: -0.3, lShY: 0, lShZ: -0.12, lElX: -0.4,
    rShX: -0.3, rShY: 0, rShZ: 0.12, rElX: -0.4,
    shadowZ: 0,
  };

  if (mode === 'SPRINT') {
    const speed = params.speedMps ?? 6.5;
    const vNorm = clampVal(speed / 8.2, 0.12, 1.15);
    const stride = clampVal(0.16 + 0.86 * vNorm, 0.16, 1.06);
    const lean = 0.06 + 0.24 * Math.min(1.0, vNorm);

    const sL = Math.sin(phase);
    const bounce = Math.cos(phase * 2.0 - 0.35) * 0.026 * stride;

    tgt.px = 0;
    tgt.py = 0.895 - 0.02 * stride + bounce;
    tgt.pz = 0;
    tgt.prx = lean * 0.36;
    tgt.pry = -sL * 0.11 * stride;
    tgt.prz = sL * 0.025 * stride;

    tgt.srx = lean * 0.68;
    tgt.sry = sL * 0.17 * stride;
    tgt.hrx = -lean * 0.82;
    tgt.hry = -sL * 0.07 * stride;

    const calcRunLeg = (phi: number, sideSign: number) => {
      const sinP = Math.sin(phi);
      const cosP = Math.cos(phi);
      const driveWave = sinP + 0.14 * Math.sin(2.0 * phi);
      const hipPitch = (-0.08 - 0.72 * driveWave) * stride;
      const swingFold = Math.pow(Math.max(0, cosP), 1.25);
      const stanceCushion = Math.max(0, -cosP) * 0.12;
      const kneeFlex = 0.16 + (0.88 * swingFold + 0.28 * Math.max(0, sinP) + stanceCushion) * stride;
      const anklePitch = (sinP > 0 ? -0.16 * sinP : 0.30 * (-sinP)) * stride;
      return {
        hipX: hipPitch,
        hipZ: sideSign * 0.035,
        kneeX: kneeFlex,
        ankleX: anklePitch,
      };
    };

    const legL = calcRunLeg(phase, -1);
    const legR = calcRunLeg(phase + Math.PI, 1);
    tgt.lHipX = legL.hipX; tgt.lHipZ = legL.hipZ; tgt.lKneeX = legL.kneeX; tgt.lAnkX = legL.ankleX;
    tgt.rHipX = legR.hipX; tgt.rHipZ = legR.hipZ; tgt.rKneeX = legR.kneeX; tgt.rAnkX = legR.ankleX;

    const armAmp = 0.25 + 0.75 * stride;
    tgt.rShX = -0.10 - 0.64 * sL * armAmp;
    tgt.rShZ = 0.10;
    tgt.rElX = -1.18 - 0.26 * Math.max(0, sL) * armAmp;

    tgt.lShX = -0.12 + 0.58 * sL * armAmp;
    tgt.lShZ = -0.12;
    tgt.lElX = -1.12 - 0.24 * Math.max(0, -sL) * armAmp;
    tgt.shadowZ = 0.02;
  } else if (mode === 'CATCH_GROUND') {
    // 腰を落とし、両手を体の前の地面近くへ下ろす
    tgt.px = 0; tgt.py = 0.65; tgt.pz = -0.06;
    tgt.prx = 0.35;
    tgt.srx = 0.88;
    tgt.hrx = -0.85;

    tgt.lHipX = -1.72; tgt.lHipZ = -0.34; tgt.lKneeX = 1.86; tgt.lAnkX = -0.5;
    tgt.rHipX = -1.55; tgt.rHipZ = 0.34; tgt.rKneeX = 1.82; tgt.rAnkX = -0.55;

    tgt.lShX = -1.4; tgt.lShY = 0.05; tgt.lShZ = 0.12; tgt.lElX = -0.18;
    tgt.rShX = -1.42; tgt.rShY = -0.05; tgt.rShZ = -0.16; tgt.rElX = -0.35;
    tgt.shadowZ = 0.05;
  } else if (mode === 'CATCH_HIGH') {
    tgt.px = 0; tgt.py = 0.88; tgt.pz = 0;
    tgt.prx = 0.04;
    tgt.srx = -0.04;
    tgt.hrx = -0.12;

    tgt.lHipX = -0.30; tgt.lHipZ = -0.10; tgt.lKneeX = 0.50; tgt.lAnkX = -0.20;
    tgt.rHipX = -0.18; tgt.rHipZ = 0.10; tgt.rKneeX = 0.38; tgt.rAnkX = -0.18;

    tgt.lShX = -1.68; tgt.lShY = 0.10; tgt.lShZ = -0.12; tgt.lElX = -0.48;
    tgt.rShX = -1.36; tgt.rShY = -0.15; tgt.rShZ = 0.14; tgt.rElX = -0.68;
    tgt.shadowZ = 0;
  } else if (mode === 'STRETCH_1B') {
    tgt.px = 0; tgt.py = 0.74; tgt.pz = 0.18;
    tgt.prx = 0.18; tgt.pry = -0.16;
    tgt.srx = 0.34; tgt.sry = -0.18;
    tgt.hrx = -0.38; tgt.hry = 0.22;

    tgt.lHipX = -0.90; tgt.lHipZ = -0.08; tgt.lKneeX = 0.60; tgt.lAnkX = -0.18;
    tgt.rHipX = 0.44; tgt.rHipZ = 0.10; tgt.rKneeX = 0.32; tgt.rAnkX = 0.15;

    tgt.lShX = -1.40; tgt.lShY = 0.08; tgt.lShZ = -0.06; tgt.lElX = -0.16;
    tgt.rShX = 0.30; tgt.rShY = 0; tgt.rShZ = 0.24; tgt.rElX = -0.60;
    tgt.shadowZ = 0.16;
  } else if (mode === 'THROW') {
    // 握り替え → 肩を閉じて踏み出す → 肘を上げて割れを作る → 頭の横で放す → 振り切る
    const t = clampVal(params.throwProgress ?? 0.5, 0, 1);
    let k = 0;
    while (k < THROW_KEYS.length - 2 && t > THROW_KEYS[k + 1].t) k++;
    const a = THROW_KEYS[k];
    const b = THROW_KEYS[k + 1];
    const raw = clampVal((t - a.t) / (b.t - a.t), 0, 1);
    // 放す瞬間だけは減速させず、前後は滑らかにつなぐ
    const u = b.t === THROW_RELEASE_P ? raw * raw : a.t === THROW_RELEASE_P ? 1 - (1 - raw) * (1 - raw) : raw * raw * (3 - 2 * raw);
    for (const key of Object.keys(a.pose) as Array<keyof ThrowPose>) {
      tgt[key] = a.pose[key] + (b.pose[key] - a.pose[key]) * u;
    }
    tgt.shadowZ = 0.12;
  } else if (mode === 'LOOK_UP_WALL') {
    tgt.px = 0; tgt.py = 0.90; tgt.pz = 0;
    tgt.prx = -0.05;
    tgt.srx = -0.14;
    tgt.hrx = -0.60;

    tgt.lHipX = -0.18; tgt.lHipZ = -0.08; tgt.lKneeX = 0.28; tgt.lAnkX = -0.10;
    tgt.rHipX = 0.10; tgt.rHipZ = 0.08; tgt.rKneeX = 0.22; tgt.rAnkX = 0.06;

    tgt.lShX = -1.10; tgt.lShY = 0.08; tgt.lShZ = -0.14; tgt.lElX = -0.55;
    tgt.rShX = -0.18; tgt.rShY = 0; tgt.rShZ = 0.14; tgt.rElX = -0.35;
    tgt.shadowZ = 0;
  } else if (mode === 'RELAX') {
    const breath = Math.sin(phase) * 0.006;
    const shiftX = Math.sin(phase * 0.55) * 0.012;
    tgt.px = shiftX; tgt.py = 0.905 + breath; tgt.pz = 0;
    tgt.prx = 0.03;
    tgt.srx = 0.06;
    tgt.hrx = -0.07;

    tgt.lHipX = -0.12; tgt.lHipZ = -0.09; tgt.lKneeX = 0.22; tgt.lAnkX = -0.10;
    tgt.rHipX = -0.08; tgt.rHipZ = 0.09; tgt.rKneeX = 0.18; tgt.rAnkX = -0.10;

    tgt.lShX = -0.24; tgt.lShY = 0.08; tgt.lShZ = -0.13; tgt.lElX = -0.52;
    tgt.rShX = params.hasBall ? -0.38 : -0.18;
    tgt.rShY = params.hasBall ? -0.10 : -0.04;
    tgt.rShZ = 0.12;
    tgt.rElX = params.hasBall ? -0.78 : -0.36;
    tgt.shadowZ = 0;
  } else if (mode === 'DIVE') {
    // 横っ飛び：低く踏み切り、体を伸ばしてグラブから滑り込む
    const p = clampVal(params.actionP ?? 1, 0, 1);
    const fall = clampVal(p / 0.45, 0, 1);
    const e = fall * fall * (3 - 2 * fall);
    const arc = Math.sin(clampVal(p / 0.5, 0, 1) * Math.PI) * 0.16;
    tgt.py = 0.72 - 0.56 * e + arc; tgt.pz = 0.05;
    tgt.prx = 0.35 + 1.13 * e;
    tgt.srx = 0.30 - 0.36 * e;
    tgt.hrx = -0.35 - 0.5 * e;
    tgt.lHipX = -0.5 + 0.62 * e; tgt.lHipZ = -0.14; tgt.lKneeX = 0.9 - 0.6 * e; tgt.lAnkX = 0.5 * e;
    tgt.rHipX = -0.3 + 0.22 * e; tgt.rHipZ = 0.18; tgt.rKneeX = 0.8 - 0.1 * e; tgt.rAnkX = 0.5 * e;
    tgt.lShX = -1.2 - 1.75 * e; tgt.lShY = 0; tgt.lShZ = -0.16; tgt.lElX = -0.5 + 0.42 * e;
    tgt.rShX = -0.8 - 1.3 * e; tgt.rShY = 0; tgt.rShZ = 0.35; tgt.rElX = -0.7;
    tgt.shadowZ = 0.1;
  } else if (mode === 'SHUFFLE') {
    const sw = Math.sin(phase);
    const hop = Math.abs(Math.cos(phase)) * 0.035;
    tgt.px = sw * 0.03; tgt.py = 0.79 + hop;
    tgt.prx = 0.12; tgt.srx = 0.26; tgt.hrx = -0.3;
    const open = 0.30 + 0.20 * sw;
    tgt.lHipX = -0.46; tgt.lHipZ = -open; tgt.lKneeX = 0.78; tgt.lAnkX = -0.3;
    tgt.rHipX = -0.46; tgt.rHipZ = open; tgt.rKneeX = 0.78; tgt.rAnkX = -0.3;
    tgt.lShX = -0.62; tgt.lShY = 0.1; tgt.lShZ = -0.32 - 0.1 * sw; tgt.lElX = -0.7;
    tgt.rShX = -0.58; tgt.rShY = -0.1; tgt.rShZ = 0.32 + 0.1 * sw; tgt.rElX = -0.75;
  } else if (mode === 'BACKPEDAL') {
    const sw = Math.sin(phase);
    const cw = Math.cos(phase);
    tgt.py = 0.86 + Math.abs(cw) * 0.02;
    tgt.prx = -0.04; tgt.srx = 0.04; tgt.hrx = -0.34;
    tgt.lHipX = -0.16 + 0.42 * sw; tgt.lHipZ = -0.09; tgt.lKneeX = 0.34 + 0.62 * Math.max(0, cw); tgt.lAnkX = -0.1;
    tgt.rHipX = -0.16 - 0.42 * sw; tgt.rHipZ = 0.09; tgt.rKneeX = 0.34 + 0.62 * Math.max(0, -cw); tgt.rAnkX = -0.1;
    tgt.lShX = -0.5 - 0.3 * sw; tgt.lShZ = -0.2; tgt.lElX = -1.0;
    tgt.rShX = -0.4 + 0.3 * sw; tgt.rShZ = 0.2; tgt.rElX = -1.05;
  } else if (mode === 'JUMP_CATCH') {
    const p = clampVal(params.actionP ?? 0.5, 0, 1);
    const air = Math.sin(clampVal((p - 0.2) / 0.6, 0, 1) * Math.PI);
    const dip = p < 0.2 ? Math.sin((p / 0.2) * Math.PI) : p > 0.8 ? Math.sin(((p - 0.8) / 0.2) * Math.PI) : 0;
    tgt.py = 0.9 - 0.16 * dip + 0.42 * air;
    tgt.prx = 0.02; tgt.srx = -0.1 * air; tgt.hrx = -0.5;
    tgt.lHipX = -0.5 * dip + 0.12 * air; tgt.lKneeX = 0.2 + 0.8 * dip + 0.25 * air; tgt.lAnkX = 0.35 * air - 0.3 * dip;
    tgt.rHipX = -0.5 * dip - 0.25 * air; tgt.rKneeX = 0.2 + 0.8 * dip + 0.7 * air; tgt.rAnkX = 0.35 * air - 0.3 * dip;
    tgt.lShX = -2.0 - 1.0 * air; tgt.lShZ = -0.1; tgt.lElX = -0.35 + 0.2 * air;
    tgt.rShX = -0.7; tgt.rShZ = 0.45; tgt.rElX = -0.7;
  } else if (mode === 'TAG') {
    // 捕ってから、膝を折って塁の前へグラブを下ろす
    const p = clampVal(params.actionP ?? 1, 0, 1);
    const e = p * p * (3 - 2 * p);
    tgt.py = 0.82 - 0.28 * e; tgt.pz = 0.06;
    tgt.prx = 0.12 + 0.18 * e; tgt.srx = 0.2 + 0.5 * e; tgt.sry = -0.2 * e; tgt.hrx = -0.2 - 0.3 * e;
    tgt.lHipX = -0.5 - 0.7 * e; tgt.lHipZ = -0.22; tgt.lKneeX = 0.8 + 0.8 * e; tgt.lAnkX = -0.35;
    tgt.rHipX = -0.4 - 0.1 * e; tgt.rHipZ = 0.2; tgt.rKneeX = 0.8 + 0.9 * e; tgt.rAnkX = -0.2;
    tgt.lShX = -1.2 + 0.3 * e; tgt.lShY = 0.1; tgt.lShZ = -0.1; tgt.lElX = -0.5 + 0.4 * e;
    tgt.rShX = -1.0 + 0.2 * e; tgt.rShZ = 0.15; tgt.rElX = -0.7;
  } else if (mode === 'WATCH') {
    const breath = Math.sin(phase) * 0.006;
    tgt.py = 0.86 + breath;
    tgt.prx = 0.24; tgt.srx = 0.5; tgt.hrx = -0.62;
    tgt.lHipX = -0.42; tgt.lHipZ = -0.14; tgt.lKneeX = 0.42; tgt.lAnkX = -0.24;
    tgt.rHipX = -0.42; tgt.rHipZ = 0.14; tgt.rKneeX = 0.42; tgt.rAnkX = -0.24;
    tgt.lShX = -0.62; tgt.lShZ = -0.14; tgt.lElX = -0.22;
    tgt.rShX = -0.62; tgt.rShZ = 0.14; tgt.rElX = -0.22;
  } else {
    const swayY = Math.sin(phase) * 0.009;
    const swayX = Math.sin(phase * 0.5) * 0.015;
    tgt.px = swayX; tgt.py = 0.81 + swayY; tgt.pz = 0;
    tgt.prx = 0.13;
    tgt.srx = 0.28;
    tgt.hrx = -0.34;

    tgt.lHipX = -0.46; tgt.lHipZ = -0.14; tgt.lKneeX = 0.82; tgt.lAnkX = -0.36;
    tgt.rHipX = -0.46; tgt.rHipZ = 0.14; tgt.rKneeX = 0.82; tgt.rAnkX = -0.36;

    tgt.lShX = -0.58; tgt.lShY = 0.12; tgt.lShZ = -0.14; tgt.lElX = -0.66;
    tgt.rShX = -0.54; tgt.rShY = -0.12; tgt.rShZ = 0.14; tgt.rElX = -0.70;
    tgt.shadowZ = 0;
  }

  if (params.headYaw) tgt.hry += clampVal(params.headYaw, -1.2, 1.2);

  let outPose = tgt;
  const dt = params.dtSec;
  if (typeof dt === 'number' && dt > 0 && dt < 0.25) {
    const prev = rigSmoothMap.get(bones);
    if (!prev) {
      rigSmoothMap.set(bones, { pose: { ...tgt }, lastMode: mode });
    } else {
      const sameSprint = mode === 'SPRINT' && prev.lastMode === 'SPRINT';
      // 進み具合で動く動作（送球・飛びつき等）は遅れると形にならないので、追従を速くする
      const scripted = mode === 'THROW' || mode === 'DIVE' || mode === 'JUMP_CATCH' || mode === 'TAG';
      const lowering = mode === 'CATCH_GROUND';
      const stepping = mode === 'SHUFFLE' || mode === 'BACKPEDAL';
      const alphaBody = 1 - Math.exp(-dt * (sameSprint ? 13.0 : scripted ? 20.0 : 10.5));
      const alphaLimbs = 1 - Math.exp(-dt * (sameSprint || stepping ? 26.0 : scripted ? 24.0 : lowering ? 15.0 : 11.5));
      lerpPose(prev.pose, tgt, alphaBody, alphaLimbs);
      prev.lastMode = mode;
      outPose = prev.pose;
    }
  } else {
    rigSmoothMap.set(bones, { pose: { ...tgt }, lastMode: mode });
  }

  let pelvisY = outPose.py;
  if (bones.legLens && mode !== 'DIVE') {
    // 足の裏の高さから腰の高さを決める（浮き・めり込みを防ぐ）
    const { hipDrop, thigh, shin, sole } = bones.legLens;
    const legDown = (hipX: number, hipZ: number, kneeX: number) =>
      hipDrop * Math.cos(outPose.prx) +
      (thigh * Math.cos(outPose.prx + hipX) + shin * Math.cos(outPose.prx + hipX + kneeX)) * Math.cos(hipZ) + sole;
    const standing = Math.max(
      legDown(outPose.lHipX, outPose.lHipZ, outPose.lKneeX),
      legDown(outPose.rHipX, outPose.rHipZ, outPose.rKneeX),
    );
    if (mode === 'SPRINT' || mode === 'SHUFFLE' || mode === 'BACKPEDAL') {
      pelvisY = Math.max(standing, Math.min(pelvisY, standing + 0.05));
    } else if (mode === 'JUMP_CATCH') {
      pelvisY = Math.max(standing, pelvisY);
    } else {
      pelvisY = standing;
    }
  }
  pelvisBone.position.set(outPose.px, pelvisY, outPose.pz);
  pelvisBone.rotation.set(outPose.prx, outPose.pry, outPose.prz);
  spineBone.rotation.set(outPose.srx, outPose.sry, outPose.srz);
  headBone.rotation.set(outPose.hrx, outPose.hry, outPose.hrz);

  lHipBone.rotation.set(outPose.lHipX, 0, outPose.lHipZ);
  lKneeBone.rotation.set(outPose.lKneeX, 0, 0);
  lAnkleBone.rotation.set(outPose.lAnkX, 0, 0);

  rHipBone.rotation.set(outPose.rHipX, 0, outPose.rHipZ);
  rKneeBone.rotation.set(outPose.rKneeX, 0, 0);
  rAnkleBone.rotation.set(outPose.rAnkX, 0, 0);

  lShoulderBone.rotation.set(outPose.lShX, outPose.lShY, outPose.lShZ);
  lElbowBone.rotation.set(outPose.lElX, 0, 0);

  rShoulderBone.rotation.set(outPose.rShX, outPose.rShY, outPose.rShZ);
  rElbowBone.rotation.set(outPose.rElX, 0, 0);

  if (shadowMesh) shadowMesh.position.set(0, 0.02, outPose.shadowZ);
}

const ROLE_JERSEY_NUMBER: Record<string, number> = {
  P: 1,
  C: 2,
  '1B': 3,
  '2B': 4,
  '3B': 5,
  SS: 6,
  LF: 7,
  CF: 8,
  RF: 9,
};

/**
 * 全野手でジオメトリ・マテリアルを共有する超軽量3Dボーン野手アセットプール。
 */
export function createFielderAssetPool(initialOpts: PlayerStyleOptions): FielderAssetPool {
  let curCapColor = initialOpts.capColor;
  let curShirtColor = initialOpts.shirtColor ?? 0xf8fafc;
  let curPantsColor = initialOpts.pantsColor ?? 0xf8fafc;
  let curUndershirtColor = initialOpts.undershirtColor ?? curCapColor;
  let curAccentColor = initialOpts.accentColor ?? curCapColor;
  let curPattern: 'NORMAL' | 'PINSTRIPE' | 'ACCENT_LINE' =
    initialOpts.uniformPattern ?? 'ACCENT_LINE';

  const capHex = numToHex(curCapColor);
  const shirtHex = numToHex(curShirtColor);
  const pantsHex = numToHex(curPantsColor);
  const underHex = numToHex(curUndershirtColor);
  const lineHex = numToHex(curAccentColor);

  const headTex = createAnimeHeadTexture('#f1c29b', '#1c1917');
  let pantsTex = createPantsTexture(pantsHex, lineHex, curPattern);
  let socksTex = createSocksTexture(underHex, shirtHex);
  const roleTorsoTextures: THREE.CanvasTexture[] = [];

  const capMat = createAnimeCelMaterial({ color: capHex, shadowTint: new THREE.Vector3(0.45, 0.50, 0.65) });
  const underMat = createAnimeCelMaterial({ color: underHex, shadowTint: new THREE.Vector3(0.45, 0.50, 0.65) });
  const shirtPlainMat = createAnimeCelMaterial({ color: shirtHex, shadowTint: new THREE.Vector3(0.75, 0.79, 0.86) });
  const pantsMat = createAnimeCelMaterial({ map: pantsTex, shadowTint: new THREE.Vector3(0.75, 0.79, 0.86) });
  const socksMat = createAnimeCelMaterial({ map: socksTex, shadowTint: new THREE.Vector3(0.55, 0.60, 0.70) });
  const headMat = createAnimeCelMaterial({ map: headTex, shadowTint: new THREE.Vector3(0.84, 0.72, 0.68) });
  const skinMat = createAnimeCelMaterial({ color: '#f1c29b', shadowTint: new THREE.Vector3(0.84, 0.70, 0.65) });
  const beltMat = createAnimeCelMaterial({ color: '#111827', shadowTint: new THREE.Vector3(0.5, 0.5, 0.5) });
  const gloveMat = createAnimeCelMaterial({ color: '#b45309', shadowTint: new THREE.Vector3(0.68, 0.52, 0.38) });
  const cleatMat = createAnimeCelMaterial({ color: '#0f172a', shadowTint: new THREE.Vector3(0.5, 0.5, 0.5) });
  const whiteMat = createAnimeCelMaterial({ color: '#ffffff', shadowTint: new THREE.Vector3(0.8, 0.82, 0.88) });
  const protectorMat = createAnimeCelMaterial({ color: capHex, shadowTint: new THREE.Vector3(0.42, 0.48, 0.62) });
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x0f172a,
    transparent: true,
    opacity: 0.30,
    depthWrite: false,
  });

  const roleTorsoMats: Array<{ role: string; mat: THREE.ShaderMaterial; jersey: number }> = [];

  // 共有ジオメトリ（全野手で1セットのみ生成し VRAM・初期化時間を最小化）
  const pelvisGeo = new THREE.CylinderGeometry(0.138, 0.122, 0.18, 16);
  pelvisGeo.scale(1.10, 1.0, 0.84);

  const beltGeo = new THREE.CylinderGeometry(0.142, 0.142, 0.042, 16);
  beltGeo.scale(1.10, 1.0, 0.85);

  const torsoGeo = new THREE.CylinderGeometry(0.162, 0.128, 0.44, 20);
  torsoGeo.scale(1.12, 1.0, 0.76);

  const chestProtectorGeo = new THREE.BoxGeometry(0.28, 0.36, 0.06);

  const collarGeo = new THREE.CylinderGeometry(0.066, 0.074, 0.050, 16);
  const neckGeo = new THREE.CylinderGeometry(0.052, 0.058, 0.085, 14);

  const headGeo = new THREE.SphereGeometry(0.108, 18, 14);
  headGeo.rotateY(-Math.PI / 2);
  headGeo.scale(0.94, 1.07, 0.98);

  const capDomeGeo = new THREE.SphereGeometry(0.116, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56);
  capDomeGeo.scale(0.96, 0.96, 1.04);

  const visorGeo = new THREE.CylinderGeometry(0.110, 0.110, 0.016, 16, 1, false, -Math.PI * 0.42, Math.PI * 0.84);
  visorGeo.scale(0.94, 1.0, 1.38);

  const shoulderCapGeo = new THREE.SphereGeometry(0.060, 14, 12);
  const sleeveGeo = new THREE.CylinderGeometry(0.052, 0.048, 0.23, 14);
  const elbowJointGeo = new THREE.SphereGeometry(0.040, 12, 10);
  const forearmGeo = new THREE.CylinderGeometry(0.044, 0.034, 0.24, 14);
  const handGeo = new THREE.SphereGeometry(0.038, 12, 10);
  const ballGeo = new THREE.SphereGeometry(0.036, 10, 8);

  const glovePalmGeo = new THREE.SphereGeometry(0.082, 14, 12);
  glovePalmGeo.scale(0.95, 1.22, 0.68);
  const gloveFingersGeo = new THREE.CylinderGeometry(0.036, 0.048, 0.11, 12);
  gloveFingersGeo.scale(1.15, 1.0, 0.65);

  const hipJointGeo = new THREE.SphereGeometry(0.074, 12, 10);
  const thighGeo = new THREE.CylinderGeometry(0.084, 0.066, 0.44, 14);
  const kneeJointGeo = new THREE.SphereGeometry(0.058, 12, 10);
  const upperCalfGeo = new THREE.CylinderGeometry(0.064, 0.056, 0.21, 14);
  const sockGeo = new THREE.CylinderGeometry(0.052, 0.038, 0.24, 14);
  const shoeGeo = new THREE.BoxGeometry(0.096, 0.058, 0.20);
  const shadowGeo = new THREE.CircleGeometry(0.38, 16);

  const allGeos: THREE.BufferGeometry[] = [
    pelvisGeo,
    beltGeo,
    torsoGeo,
    chestProtectorGeo,
    collarGeo,
    neckGeo,
    headGeo,
    capDomeGeo,
    visorGeo,
    shoulderCapGeo,
    sleeveGeo,
    elbowJointGeo,
    forearmGeo,
    handGeo,
    ballGeo,
    glovePalmGeo,
    gloveFingersGeo,
    hipJointGeo,
    thighGeo,
    kneeJointGeo,
    upperCalfGeo,
    sockGeo,
    shoeGeo,
    shadowGeo,
  ];

  function createFielder(role: string): AnimatedFielder3D {
    const rootGroup = new THREE.Group();
    const rigRoot = new THREE.Group();
    // ボーン名の r/l は「送球する手／グラブの手」。リグは左投げの並びで組まれているので、
    // 丸ごと鏡映しにして右投げ（左手にグラブ）にする
    const handednessMirror = new THREE.Group();
    handednessMirror.scale.x = -1;
    rootGroup.add(handednessMirror);
    handednessMirror.add(rigRoot);

    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.set(0, 0.02, 0);
    rigRoot.add(shadowMesh);

    const pelvisBone = new THREE.Group();
    rigRoot.add(pelvisBone);

    const pelvisMesh = createCelMesh(pelvisGeo, pantsMat, 1.05);
    pelvisBone.add(pelvisMesh);

    const beltMesh = createCelMesh(beltGeo, beltMat, 1.04);
    beltMesh.position.set(0, 0.082, 0);
    pelvisBone.add(beltMesh);

    const spineBone = new THREE.Group();
    spineBone.position.set(0, 0.09, 0);
    pelvisBone.add(spineBone);

    const jerseyNum = ROLE_JERSEY_NUMBER[role] ?? 6;
    const tTex = createJerseyTorsoTexture(shirtHex, lineHex, curPattern, jerseyNum, false, true);
    roleTorsoTextures.push(tTex);
    const tMat = createAnimeCelMaterial({ map: tTex, shadowTint: new THREE.Vector3(0.75, 0.79, 0.86) });
    roleTorsoMats.push({ role, mat: tMat, jersey: jerseyNum });

    const torsoMesh = createCelMesh(torsoGeo, tMat, 1.05);
    torsoMesh.position.set(0, 0.225, 0);
    spineBone.add(torsoMesh);

    if (role === 'C') {
      // 捕手用の立体チェストプロテクター（マスクを外してバックアップに走る球児捕手）
      const chestProt = createCelMesh(chestProtectorGeo, protectorMat, 1.05);
      chestProt.position.set(0, 0.23, 0.115);
      spineBone.add(chestProt);
    }

    const rShoulderCap = createCelMesh(shoulderCapGeo, shirtPlainMat, 1.05);
    rShoulderCap.position.set(0.160, 0.385, 0);
    const lShoulderCap = createCelMesh(shoulderCapGeo, shirtPlainMat, 1.05);
    lShoulderCap.position.set(-0.160, 0.385, 0);
    spineBone.add(rShoulderCap, lShoulderCap);

    const collarMesh = createCelMesh(collarGeo, underMat, 1.05);
    collarMesh.position.set(0, 0.44, 0);
    spineBone.add(collarMesh);

    const neckBone = new THREE.Group();
    neckBone.position.set(0, 0.45, 0);
    spineBone.add(neckBone);

    const neckMesh = createCelMesh(neckGeo, skinMat, 1.05);
    neckMesh.position.set(0, 0.035, 0);
    neckBone.add(neckMesh);

    const headBone = new THREE.Group();
    headBone.position.set(0, 0.08, 0);
    neckBone.add(headBone);

    const headMesh = createCelMesh(headGeo, headMat, 1.055);
    headMesh.position.set(0, 0.062, 0);
    headBone.add(headMesh);

    const capDome = createCelMesh(capDomeGeo, capMat, 1.055);
    capDome.position.set(0, 0.084, 0);
    headBone.add(capDome);

    const visorMesh = createCelMesh(visorGeo, capMat, 1.055);
    visorMesh.position.set(0, 0.082, 0.058);
    visorMesh.rotation.x = 0.14;
    if (role === 'C') {
      // 捕手はヘルメット・後ろ被りスタイル（ツバを後ろ向き）
      visorMesh.position.set(0, 0.082, -0.058);
      visorMesh.rotation.y = Math.PI;
    }
    headBone.add(visorMesh);

    // 右腕（送球腕）
    const rShoulderBone = new THREE.Group();
    rShoulderBone.position.set(0.160, 0.38, 0);
    spineBone.add(rShoulderBone);

    const rSleeve = createCelMesh(sleeveGeo, shirtPlainMat, 1.055);
    rSleeve.position.set(0, -0.11, 0);
    rShoulderBone.add(rSleeve);

    const rElbowBone = new THREE.Group();
    rElbowBone.position.set(0, -0.225, 0);
    rShoulderBone.add(rElbowBone);

    const rElbowJoint = createCelMesh(elbowJointGeo, underMat, 1.05);
    rElbowBone.add(rElbowJoint);

    const rForearm = createCelMesh(forearmGeo, underMat, 1.055);
    rForearm.position.set(0, -0.12, 0);
    rElbowBone.add(rForearm);

    const rWristBone = new THREE.Group();
    rWristBone.position.set(0, -0.24, 0);
    rElbowBone.add(rWristBone);

    const rHand = createCelMesh(handGeo, skinMat, 1.06);
    rWristBone.add(rHand);

    const handBallMesh = createCelMesh(ballGeo, whiteMat, 1.04);
    handBallMesh.position.set(0, -0.025, 0.028);
    handBallMesh.visible = false;
    rWristBone.add(handBallMesh);

    // 左腕（グラブ腕）
    const lShoulderBone = new THREE.Group();
    lShoulderBone.position.set(-0.160, 0.38, 0);
    spineBone.add(lShoulderBone);

    const lSleeve = createCelMesh(sleeveGeo, shirtPlainMat, 1.055);
    lSleeve.position.set(0, -0.11, 0);
    lShoulderBone.add(lSleeve);

    const lElbowBone = new THREE.Group();
    lElbowBone.position.set(0, -0.225, 0);
    lShoulderBone.add(lElbowBone);

    const lElbowJoint = createCelMesh(elbowJointGeo, underMat, 1.05);
    lElbowBone.add(lElbowJoint);

    const lForearm = createCelMesh(forearmGeo, underMat, 1.055);
    lForearm.position.set(0, -0.12, 0);
    lElbowBone.add(lForearm);

    const lWristBone = new THREE.Group();
    lWristBone.position.set(0, -0.24, 0);
    lElbowBone.add(lWristBone);

    const gloveGroup = new THREE.Group();
    const palmScale = role === '1B' || role === 'C' ? 1.18 : 1.0;
    const glovePalm = createCelMesh(glovePalmGeo, gloveMat, 1.06);
    glovePalm.position.set(0, -0.045, 0.02);
    glovePalm.scale.setScalar(palmScale);
    gloveGroup.add(glovePalm);

    const gloveFingers = createCelMesh(gloveFingersGeo, gloveMat, 1.06);
    gloveFingers.position.set(-0.038, -0.035, 0.036);
    gloveFingers.rotation.z = -0.25;
    gloveFingers.scale.setScalar(palmScale);
    gloveGroup.add(gloveFingers);

    lWristBone.add(gloveGroup);

    const buildLeg = (hipX: number) => {
      const hipBone = new THREE.Group();
      hipBone.position.set(hipX, -0.04, 0);
      pelvisBone.add(hipBone);

      const hipJoint = createCelMesh(hipJointGeo, pantsMat, 1.05);
      hipBone.add(hipJoint);

      const thighMesh = createCelMesh(thighGeo, pantsMat, 1.055);
      thighMesh.position.set(0, -0.22, 0);
      thighMesh.scale.set(1.0, 1.10, 1.0);
      hipBone.add(thighMesh);

      const kneeBone = new THREE.Group();
      kneeBone.position.set(0, -0.45, 0);
      hipBone.add(kneeBone);

      const kneeJoint = createCelMesh(kneeJointGeo, role === 'C' ? protectorMat : pantsMat, 1.05);
      kneeBone.add(kneeJoint);

      const calfPants = createCelMesh(upperCalfGeo, role === 'C' ? protectorMat : pantsMat, 1.055);
      calfPants.position.set(0, -0.105, 0);
      kneeBone.add(calfPants);

      const sockMesh = createCelMesh(sockGeo, socksMat, 1.055);
      sockMesh.position.set(0, -0.285, 0);
      sockMesh.scale.set(1.0, 1.10, 1.0);
      kneeBone.add(sockMesh);

      const ankleBone = new THREE.Group();
      ankleBone.position.set(0, -0.43, 0);
      kneeBone.add(ankleBone);

      const footMesh = createCelMesh(shoeGeo, cleatMat, 1.06);
      footMesh.position.set(0, -0.025, 0.045);
      ankleBone.add(footMesh);

      return { hipBone, kneeBone, ankleBone };
    };

    const rLeg = buildLeg(0.084);
    const lLeg = buildLeg(-0.084);

    const bones: FielderRigBones = {
      rigRoot,
      pelvisBone,
      spineBone,
      headBone,
      rShoulderBone,
      rElbowBone,
      lShoulderBone,
      lElbowBone,
      rHipBone: rLeg.hipBone,
      rKneeBone: rLeg.kneeBone,
      rAnkleBone: rLeg.ankleBone,
      lHipBone: lLeg.hipBone,
      lKneeBone: lLeg.kneeBone,
      lAnkleBone: lLeg.ankleBone,
      handBallMesh,
      shadowMesh,
      legLens: { hipDrop: 0.04, thigh: 0.45, shin: 0.43, sole: 0.054 },
    };

    applyFielderRigMotion(bones, { mode: 'READY', cycleRad: 0 });

    return {
      group: rootGroup,
      role,
      bones,
      setMotion: (params: FielderMotionParams) => {
        applyFielderRigMotion(bones, params);
      },
      resetReady: () => {
        applyFielderRigMotion(bones, { mode: 'READY', cycleRad: 0, hasBall: false });
      },
      aimGlove: (target, w) => aimGloveAt(bones, target, w),
      getThrowHandWorldPosition: (out) => {
        rWristBone.updateWorldMatrix(true, false);
        return out.set(0, -0.03, 0.02).applyMatrix4(rWristBone.matrixWorld);
      },
    };
  }

  function setTeamColors(opts: Partial<PlayerStyleOptions>) {
    if (opts.capColor !== undefined) curCapColor = opts.capColor;
    if (opts.shirtColor !== undefined) curShirtColor = opts.shirtColor;
    if (opts.pantsColor !== undefined) curPantsColor = opts.pantsColor;
    if (opts.undershirtColor !== undefined) curUndershirtColor = opts.undershirtColor;
    if (opts.accentColor !== undefined) curAccentColor = opts.accentColor;
    if (opts.uniformPattern !== undefined) curPattern = opts.uniformPattern;

    const nextCapHex = numToHex(curCapColor);
    const nextShirtHex = numToHex(curShirtColor);
    const nextPantsHex = numToHex(curPantsColor);
    const nextUnderHex = numToHex(curUndershirtColor);
    const nextLineHex = numToHex(curAccentColor);

    capMat.uniforms.uColor.value.set(nextCapHex);
    protectorMat.uniforms.uColor.value.set(nextCapHex);
    underMat.uniforms.uColor.value.set(nextUnderHex);
    shirtPlainMat.uniforms.uColor.value.set(nextShirtHex);

    pantsTex.dispose();
    socksTex.dispose();
    pantsTex = createPantsTexture(nextPantsHex, nextLineHex, curPattern);
    socksTex = createSocksTexture(nextUnderHex, nextShirtHex);
    pantsMat.uniforms.uMap.value = pantsTex;
    socksMat.uniforms.uMap.value = socksTex;

    for (const entry of roleTorsoMats) {
      const oldTex = entry.mat.uniforms.uMap.value as THREE.Texture | null;
      if (oldTex) oldTex.dispose();
      const newTex = createJerseyTorsoTexture(nextShirtHex, nextLineHex, curPattern, entry.jersey, false, true);
      roleTorsoTextures.push(newTex);
      entry.mat.uniforms.uMap.value = newTex;
    }
  }

  function dispose() {
    for (const g of allGeos) g.dispose();
    headTex.dispose();
    pantsTex.dispose();
    socksTex.dispose();
    for (const t of roleTorsoTextures) t.dispose();
    for (const entry of roleTorsoMats) entry.mat.dispose();
    capMat.dispose();
    underMat.dispose();
    shirtPlainMat.dispose();
    pantsMat.dispose();
    socksMat.dispose();
    headMat.dispose();
    skinMat.dispose();
    beltMat.dispose();
    gloveMat.dispose();
    cleatMat.dispose();
    whiteMat.dispose();
    protectorMat.dispose();
    shadowMat.dispose();
  }

  return {
    createFielder,
    setTeamColors,
    dispose,
  };
}
