import { TextureSlot } from './lightTexture';
import { createCapMark } from './capMark';
import { createCoachGlasses, createCoachTufts } from './coachHead';
import { PlayerHead, type PlayerFace } from './playerHead';
import type { UniformPattern } from '../core/types';
import * as THREE from 'three';
import {
  CEL_LEATHER,
  CEL_SHOE,
  BRIM_V, CAP, createEarMaterial, HEAD_ON_NECK, PLAYER_FACE, createHeadMesh, createCelCollarGeometry, CEL_SKIN,
  NECK_CURL_RAD,
  TorsoCurl,
  createAnimeCelMaterial,
  createCapSeamTexture,
  createCelCrownGeometry,
  createCelEarsGeometry,
  createCelFistGeometry,
  createCelGloveGeometry,
  createCelHeadGeometry,
  createCelMesh,
  createCelShoeGeometry,
  createCelSoleGeometry,
  createCelTorsoGeometry,
  createCelTube,
  createCelVisorGeometry,
  createJerseyTorsoTexture,
  createPantsTexture,
  createSleeveTexture,
  createNeckMaterial,
  createSocksTexture,
} from './celStyle';
import { Footwork, gaitShape, solveHipKnee, type FootTarget } from './gait';
import { numToHex, type PlayerStyleOptions } from './matchPlayers';

export type FielderMotionMode =
  | 'READY'
  | 'RELAX'
  | 'SPRINT'
  | 'CATCH_GROUND'
  | 'CATCH_HIGH'
  /** 塁を踏んだまま、送球へ体を伸ばす。後ろ足は体の中心から STRETCH_BACK_M うしろ */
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
  | 'WATCH'
  /** 気をつけの姿勢から礼をする（actionP 0：気をつけ 〜 1：深く頭を下げる） */
  | 'BOW'
  | 'JOY'
  /** 投手が三振を奪った後の、小さく握る拳／大きなガッツポーズ（actionP は始めてからの秒） */
  | 'FIST_SMALL'
  | 'FIST_BIG';

export interface FielderMotionParams {
  mode: FielderMotionMode;
  /** 走行時の累積サイクル角 (rad) または READY/RELAX 時の呼吸位相 (rad) */
  cycleRad?: number;
  /** 現在の移動速度 (m/s) - SPRINT 時のストライド・前傾角制御に使用 */
  speedMps?: number;
  /** 送球モーション進捗 (0.0 .. 1.0) */
  throwProgress?: number;
  /** DIVE / JUMP_CATCH / TAG / BOW の進み具合 (0〜1) */
  actionP?: number;
  /** 顔だけを向ける左右の角度 (rad) */
  headYaw?: number;
  /** うなずく角度（正で下を向く rad） */
  nod?: number;
  /** 右手にボールを保持しているか */
  hasBall?: boolean;
  /** 1歩の長さを決めたいとき（ラダーなど）。省略すると速さから決める */
  stepLenM?: number;
  /** フレーム経過秒（指定時は関節角・骨盤位置に人間らしい慣性補間を適用） */
  dtSec?: number;
}

/** 前へ走る速さ (m/s) に合う、足の回転の速さ (rad/s)。歩幅は gait.ts の表に従う */
export function calcHumanRunCadenceRadPerSec(vMps: number): number {
  const v = Math.max(0, vMps);
  if (v < 0.08) return 0;
  return gaitShape(v).omega;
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
  /** 背中を丸める（0 = まっすぐ、1 = いちばん丸い） */
  curlBack?: (k: number) => void;
  legLens?: { hipDrop: number; thigh: number; shin: number; sole: number };
}

export interface AnimatedFielder3D {
  group: THREE.Group;
  role: string;
  bones: FielderRigBones;
  setMotion: (params: FielderMotionParams) => void;
  resetReady: () => void;
  setFace: (face: PlayerFace | undefined) => void;
  setJersey: (jersey: number) => void;
  /** グラブを target（ワールド座標）へ伸ばす。setMotion の後に呼ぶ */
  aimGlove: (target: THREE.Vector3, w: number) => void;
  /** 送球する手の位置（ワールド座標） */
  getThrowHandWorldPosition: (out: THREE.Vector3) => THREE.Vector3;
}

export interface FielderAssetPool {
  /** jersey を渡すと、守備位置の番号の代わりにその背番号にする */
  createFielder: (role: string, jersey?: number, face?: PlayerFace) => AnimatedFielder3D;
  setTeamColors: (opts: Partial<PlayerStyleOptions>) => void;
  dispose: () => void;
}

/** 伸びて捕るときの、体の中心から後ろ足（塁）まで・グラブまでの距離 */
export const STRETCH_BACK_M = 0.7;
export const STRETCH_REACH_M = 0.86;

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
  /** 背中の丸まり 0〜1 */
  curl: number;
  /** 走りの腕と腰の振りの効き具合 0〜1 */
  run: number;
}

/** 走りの1歩ごとの振り。遅れると足とずれるので、姿勢のならしを通さずに足す */
type RunSwing = Partial<Record<keyof TargetRigPose, number>>;

interface RigSmoothState {
  pose: TargetRigPose;
  lastMode: FielderMotionMode;
  /** 走る速さと、ならした加速度（前傾を決める） */
  speed: number;
  accel: number;
  swing: RunSwing;
}

const rigSmoothMap = new WeakMap<FielderRigBones, RigSmoothState>();
const footworkMap = new WeakMap<THREE.Object3D, Footwork>();
const _hipAt = new THREE.Vector3();
const _pelvisInv = new THREE.Quaternion();
const _bankQ = new THREE.Quaternion();
const _legInv = new THREE.Quaternion();
const _legQ = new THREE.Quaternion();
const _legE = new THREE.Euler();
const _forward = new THREE.Vector3(0, 0, 1);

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
  cur.curl = lb(cur.curl, tgt.curl);
  cur.run = lb(cur.run, tgt.run);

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
const _aimPole = new THREE.Vector3();
const _aimUp = new THREE.Vector3();
const _aimX = new THREE.Vector3();
const _aimY = new THREE.Vector3();
const _aimZ = new THREE.Vector3();
const _aimM = new THREE.Matrix4();
const _aimQ = new THREE.Quaternion();

/** 肩から見て、グラブの腕が無理なく届く向き（正面から外へ・内へ）(rad) */
const AIM_OUT_RAD = 1.5;
const AIM_IN_RAD = 0.85;
/** 腕で足りないときに、上体をひねる上限 (rad) */
const AIM_TWIST_RAD = 0.75;

/**
 * グラブの手を target（ワールド座標）へ伸ばす。applyFielderRigMotion の後に呼ぶ。
 * 届かない距離なら、その方向へ腕を伸ばし切る。w は効き具合 0〜1。
 * 横や後ろの球へは、まず上体をひねり、腕は肩の動く範囲までにする。ひじは必ず下か外へ張り、逆には曲がらない。
 */
export function aimGloveAt(bones: FielderRigBones, target: THREE.Vector3, w: number): void {
  const { lShoulderBone, lElbowBone } = bones;
  const torso = lShoulderBone.parent;
  if (w <= 0.001 || !torso) return;
  const upper = Math.max(0.1, Math.abs(lElbowBone.position.y));
  const fore = upper * 0.92 + 0.07; // 前腕＋グラブの捕球面まで
  const side = Math.sign(lShoulderBone.position.x) || -1;
  torso.updateWorldMatrix(true, false);
  torso.worldToLocal(_aimLocal.copy(target)).sub(lShoulderBone.position);
  // 外向きを正にした、水平の角度。真上や真下に近い球では向きの意味が薄いので、動く範囲を広げる
  const flat = Math.hypot(_aimLocal.x, _aimLocal.z);
  const len = Math.max(0.01, _aimLocal.length());
  const level = clampVal((flat / len - 0.12) / 0.3, 0, 1);
  const outMax = AIM_OUT_RAD + (Math.PI - AIM_OUT_RAD) * (1 - level);
  const inMax = AIM_IN_RAD + (Math.PI - AIM_IN_RAD) * (1 - level);
  let want = Math.atan2(_aimLocal.x * side, _aimLocal.z);
  // 真後ろの球は、グラブの側から取りにいく
  if (level > 0.5 && want < -2.4) want += Math.PI * 2;
  const over = want > outMax ? want - outMax : want < -inMax ? want + inMax : 0;
  const twist = clampVal(over, -AIM_TWIST_RAD, AIM_TWIST_RAD);
  if (twist !== 0) torso.rotateY(twist * side * w);
  const yaw = clampVal(want - twist, -inMax, outMax);
  _aimLocal.set(Math.sin(yaw) * side * flat, _aimLocal.y, Math.cos(yaw) * flat);

  const reach = clampVal(_aimLocal.length(), Math.abs(upper - fore) + 0.12, (upper + fore) * 0.985);
  _aimLocal.normalize();
  const bend = Math.PI - Math.acos(clampVal((upper * upper + fore * fore - reach * reach) / (2 * upper * fore), -1, 1));
  // ひじの出る向き：下と外。腕を上げるほど外、下ろすほど後ろへ
  _aimPole.set(side * (0.45 + 0.35 * _aimLocal.y), -1.0 + 0.6 * Math.abs(_aimLocal.y), -0.25 - 0.6 * Math.max(0, -_aimLocal.y));
  _aimPole.addScaledVector(_aimLocal, -_aimPole.dot(_aimLocal)).normalize();
  // 肩→ひじ
  const along = (upper * upper + reach * reach - fore * fore) / (2 * reach);
  const off = Math.sqrt(Math.max(0, upper * upper - along * along));
  _aimUp.copy(_aimLocal).multiplyScalar(along).addScaledVector(_aimPole, off).normalize();
  // 上腕の骨は -Y へ伸び、ひじは前腕を +Z 側へ折る
  _aimY.copy(_aimUp).negate();
  _aimZ.copy(_aimPole).negate().addScaledVector(_aimUp, _aimPole.dot(_aimUp)).normalize();
  _aimX.crossVectors(_aimY, _aimZ);
  _aimQ.setFromRotationMatrix(_aimM.makeBasis(_aimX, _aimY, _aimZ));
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
export const THROW_RELEASE_P = 0.55;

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

  const mode = params.mode;

  // 実際に動いた距離と向きから、足の運びを決める
  const lens = bones.legLens;
  let foot = footworkMap.get(rigRoot);
  if (!foot && lens) {
    foot = new Footwork({ legM: lens.thigh + lens.shin, ankleM: lens.sole });
    footworkMap.set(rigRoot, foot);
  }
  if (foot && rigRoot.parent) {
    rigRoot.parent.updateWorldMatrix(true, false);
    const mirror = Math.sign(rigRoot.parent.matrixWorld.determinant()) * Math.sign(rigRoot.scale.x);
    const dtFoot = params.dtSec !== undefined && params.dtSec < 0.25 ? params.dtSec : 0;
    foot.update(rigRoot.parent, dtFoot, mirror, mode === 'SPRINT' ? params.speedMps : 0, params.stepLenM);
  }
  const jumpP = params.actionP ?? 0.5;
  const airborne = mode === 'DIVE' || (mode === 'JUMP_CATCH' && jumpP > 0.15 && jumpP < 0.85);
  const stepW = foot && !airborne ? foot.weight : 0;
  const step = foot && stepW > 0 ? foot.pose() : null;

  rigRoot.scale.set(1, 1, 1);
  rigRoot.rotation.set(0, 0, 0);
  if (handBallMesh) {
    handBallMesh.visible = Boolean(params.hasBall);
  }

  // 走る・横や後ろへ動くときの上半身は、足に合わせて振る（グラブ側の足は x が負）
  const stepping = mode === 'SPRINT' || mode === 'SHUFFLE' || mode === 'BACKPEDAL';
  const phase = stepping && step ? step.swing + Math.PI : params.cycleRad ?? 0;

  const tgt: TargetRigPose = {
    px: 0, py: 0.82, pz: 0,
    prx: 0, pry: 0, prz: 0,
    srx: 0, sry: 0, srz: 0,
    hrx: 0, hry: 0, hrz: 0,
    lHipX: 0, lHipZ: -0.10, lKneeX: 0.3, lAnkX: -0.1,
    rHipX: 0, rHipZ: 0.10, rKneeX: 0.3, rAnkX: -0.1,
    lShX: -0.3, lShY: 0, lShZ: -0.12, lElX: -0.4,
    rShX: -0.3, rShY: 0, rShZ: 0.12, rElX: -0.4,
    shadowZ: 0, curl: 0, run: 0,
  };
  let swing: RunSwing | null = null;

  if (mode === 'SPRINT') {
    const speed = params.speedMps ?? 6.5;
    const vNorm = clampVal(speed / 8.2, 0.12, 1.15);
    const stride = clampVal(0.16 + 0.86 * vNorm, 0.16, 1.06);
    // 速いほど、また走り出しで加速しているほど前へ倒れ、止まるときは起き上がる
    const drive = Math.min(1.0, vNorm);
    const lean = 0.25 + 0.32 * drive + clampVal((rigSmoothMap.get(bones)?.accel ?? 0) * 0.05, -0.16, 0.24);

    const sL = Math.sin(phase);
    const bounce = Math.cos(phase * 2.0 - 0.35) * 0.026 * stride;

    tgt.px = 0;
    tgt.py = 0.895 - 0.02 * stride + bounce;
    tgt.pz = 0;
    tgt.prx = lean * 0.40;

    tgt.srx = lean * 0.60;
    tgt.curl = 0.6 + 0.4 * drive;
    // 顔は、丸めた背中と前へ出た首の分だけ起こして、行く先を見る
    tgt.hrx = 0.06 - lean - NECK_CURL_RAD * tgt.curl;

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

    // 腕：ひじを直角より少し深く曲げ、肩から前後に振る。後ろではひじが背中の後ろへ抜け、前では手があごの高さへ来る。後ろへ引くほどひじが開き、手は体の外へ抜ける
    const armAmp = 0.5 + 0.5 * drive;
    const hang = 0.2 - lean;
    tgt.rShX = hang; tgt.rShY = -0.18; tgt.rShZ = 0.18; tgt.rElX = -1.42;
    tgt.lShX = hang; tgt.lShY = 0.18; tgt.lShZ = -0.16; tgt.lElX = -1.32;
    tgt.run = 1;
    // 腰は前へ出る足について回り、肩はその逆へ回る。着いた足の側の腰が上がり、踏み切りで腰が反る
    const cL = Math.cos(phase);
    const amp = 0.45 + 0.55 * drive;
    const hipTurn = 0.26 * amp * sL;
    const hipRoll = 0.085 * amp * cL;
    const hipTilt = -0.07 * amp * Math.cos(phase * 2);
    swing = {
      pry: hipTurn, prz: hipRoll, prx: hipTilt,
      sry: -hipTurn - 0.24 * amp * sL, srz: -hipRoll * 1.25, srx: -hipTilt * 0.8,
      hry: 0.24 * amp * sL,
      rShX: -1.0 * armAmp * sL, rShY: -0.14 * sL, rShZ: -0.12 * sL, rElX: (-0.5 * sL - 0.12 * cL) * armAmp,
      // グラブは重いので、前は胸の高さまで
      lShX: (sL < 0 ? 0.66 : 0.95) * armAmp * sL, lShY: -0.14 * sL, lShZ: -0.1 * sL, lElX: (0.38 * sL + 0.12 * cL) * armAmp,
    };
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

    // 低い球では、両手とも胸から腰の高さへ下ろす（actionP は低さ 0〜1）
    const low = clampVal(params.actionP ?? 0, 0, 1);
    tgt.srx += 0.22 * low;
    tgt.lShX = -1.68 + 0.85 * low; tgt.lShY = 0.10; tgt.lShZ = -0.12; tgt.lElX = -0.48 - 0.1 * low;
    tgt.rShX = -1.36 + 0.75 * low; tgt.rShY = -0.15; tgt.rShZ = 0.14; tgt.rElX = -0.68 - 0.2 * low;
    tgt.shadowZ = 0;
  } else if (mode === 'STRETCH_1B') {
    // 投げる手側の足で塁を踏み、グラブ側の足を送球のほうへ大きく踏み出して、体ごと腕を伸ばす
    tgt.px = 0; tgt.py = 0.62; tgt.pz = 0;
    tgt.prx = 0.18; tgt.pry = -0.12;
    tgt.srx = 0.5; tgt.sry = -0.22;
    tgt.hrx = -0.56; tgt.hry = 0.26;

    tgt.lHipX = -1.27; tgt.lHipZ = -0.08; tgt.lKneeX = 0.36; tgt.lAnkX = 0.66;
    tgt.rHipX = 0.62; tgt.rHipZ = 0.1; tgt.rKneeX = 0.2; tgt.rAnkX = -0.25;

    tgt.lShX = -1.95; tgt.lShY = 0.08; tgt.lShZ = -0.06; tgt.lElX = -0.08;
    tgt.rShX = 0.55; tgt.rShY = 0; tgt.rShZ = 0.42; tgt.rElX = -0.5;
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
    tgt.prx = 0.16; tgt.srx = 0.32; tgt.curl = 0.7; tgt.hrx = -0.62;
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
  } else if (mode === 'JOY') {
    // 両腕を突き上げて喜ぶ。actionP は跳ぶ前のしゃがみ具合
    const e = clampVal(params.actionP ?? 0, 0, 1);
    tgt.py = 0.85 - 0.1 * e;
    tgt.prx = 0.04 + 0.12 * e; tgt.srx = -0.04 + 0.12 * e; tgt.hrx = -0.2;
    tgt.lHipX = -0.12 - 0.5 * e; tgt.lHipZ = -0.12; tgt.lKneeX = 0.26 + 0.85 * e; tgt.lAnkX = -0.12 - 0.3 * e;
    tgt.rHipX = -0.04 - 0.58 * e; tgt.rHipZ = 0.12; tgt.rKneeX = 0.3 + 0.8 * e; tgt.rAnkX = -0.12 - 0.3 * e;
    tgt.lShX = -2.75 + 0.35 * e; tgt.lShY = 0; tgt.lShZ = -0.28; tgt.lElX = -0.3 - 0.35 * e;
    tgt.rShX = -2.7 + 0.35 * e; tgt.rShY = 0; tgt.rShZ = 0.3; tgt.rElX = -0.35 - 0.35 * e;
  } else if (mode === 'FIST_SMALL') {
    // 腰の横で拳を握り、短く引く
    const sec = params.actionP ?? 0;
    const up = clampVal(sec / 0.3, 0, 1);
    const pump = Math.exp(-(((sec - 0.5) / 0.13) ** 2));
    tgt.py = 0.9 - 0.025 * pump;
    tgt.prx = 0.03; tgt.srx = 0.05 + 0.1 * pump; tgt.sry = 0.1 * up; tgt.hrx = 0.05 + 0.16 * pump;
    tgt.lHipX = -0.14; tgt.lHipZ = -0.1; tgt.lKneeX = 0.24; tgt.lAnkX = -0.11;
    tgt.rHipX = -0.1; tgt.rHipZ = 0.1; tgt.rKneeX = 0.22; tgt.rAnkX = -0.12;
    tgt.lShX = -0.2; tgt.lShZ = -0.14; tgt.lElX = -0.5;
    tgt.rShX = -0.1 - 0.42 * up + 0.55 * pump; tgt.rShZ = 0.16; tgt.rElX = -0.4 - 1.25 * up - 0.2 * pump;
  } else if (mode === 'FIST_BIG') {
    // 沈んでためる → 拳を突き上げる → 叫びながら腰の横へ強く引く。もう一度、小さく引く
    const sec = params.actionP ?? 0;
    const ease = (from: number, len: number) => { const u = clampVal((sec - from) / len, 0, 1); return u * u * (3 - 2 * u); };
    const coil = ease(0, 0.22) * (1 - ease(0.24, 0.16));
    const up = ease(0.24, 0.18) * (1 - ease(0.66, 0.16));
    const pull = ease(0.66, 0.16);
    const again = Math.exp(-(((sec - 1.4) / 0.14) ** 2));
    const crouch = Math.max(coil, pull * (1 - 0.45 * ease(1.05, 0.25)) + 0.35 * again);
    tgt.py = 0.89 - 0.15 * crouch;
    tgt.prx = 0.1 * crouch; tgt.srx = 0.42 * crouch - 0.16 * up; tgt.sry = -0.25 * coil + 0.3 * pull; tgt.hrx = 0.12 * coil - 0.34 * up - 0.3 * pull + 0.1 * again;
    tgt.lHipX = -0.24 - 0.42 * crouch; tgt.lHipZ = -0.24; tgt.lKneeX = 0.34 + 0.66 * crouch; tgt.lAnkX = -0.12 - 0.26 * crouch;
    tgt.rHipX = -0.1 - 0.42 * crouch; tgt.rHipZ = 0.24; tgt.rKneeX = 0.3 + 0.66 * crouch; tgt.rAnkX = -0.2 - 0.22 * crouch;
    tgt.lShX = -0.35 - 0.3 * up - 0.45 * pull; tgt.lShZ = -0.36; tgt.lElX = -0.75 - 0.75 * pull;
    tgt.rShX = 0.3 * coil - 2.6 * up - 0.42 * pull + 0.4 * again; tgt.rShZ = 0.24; tgt.rElX = -0.6 - 0.25 * up - 1.4 * pull - 0.2 * again;
  } else if (mode === 'BOW') {
    // 脚はまっすぐのまま、腰から折る。手は体の横に添える
    const e = clampVal(params.actionP ?? 0, 0, 1);
    tgt.pz = -0.1 * e;
    tgt.prx = 0.42 * e; tgt.srx = 0.02 + 0.5 * e; tgt.hrx = -0.02 + 0.18 * e;
    tgt.lHipX = -0.42 * e - 0.02; tgt.lHipZ = -0.04; tgt.lKneeX = 0.05; tgt.lAnkX = -0.03;
    tgt.rHipX = -0.42 * e - 0.02; tgt.rHipZ = 0.04; tgt.rKneeX = 0.05; tgt.rAnkX = -0.03;
    tgt.lShX = -0.02 - 0.5 * e; tgt.lShZ = -0.1; tgt.lElX = -0.12;
    tgt.rShX = -0.02 - 0.5 * e; tgt.rShZ = 0.1; tgt.rElX = -0.12;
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

  if (params.nod) tgt.hrx += params.nod;
  if (params.headYaw) tgt.hry += clampVal(params.headYaw, -1.2, 1.2);

  let outPose = tgt;
  const dt = params.dtSec;
  if (typeof dt === 'number' && dt > 0 && dt < 0.25) {
    const prev = rigSmoothMap.get(bones);
    if (!prev) {
      rigSmoothMap.set(bones, { pose: { ...tgt }, lastMode: mode, speed: params.speedMps ?? 0, accel: 0, swing: swing ?? {} });
    } else {
      const sameSprint = mode === 'SPRINT' && prev.lastMode === 'SPRINT';
      // 進み具合で動く動作（送球・飛びつき等）は遅れると形にならないので、追従を速くする
      const scripted = mode === 'THROW' || mode === 'DIVE' || mode === 'JUMP_CATCH' || mode === 'TAG' || mode === 'FIST_BIG' || mode === 'FIST_SMALL';
      const lowering = mode === 'CATCH_GROUND';
      const alphaBody = 1 - Math.exp(-dt * (sameSprint ? 13.0 : scripted ? 20.0 : 10.5));
      const alphaLimbs = 1 - Math.exp(-dt * (stepping && (sameSprint || mode !== 'SPRINT') ? 26.0 : scripted ? 24.0 : lowering ? 15.0 : 11.5));
      lerpPose(prev.pose, tgt, alphaBody, alphaLimbs);
      prev.lastMode = mode;
      const now = mode === 'SPRINT' ? params.speedMps ?? 0 : 0;
      prev.accel += (clampVal((now - prev.speed) / dt, -8, 8) - prev.accel) * (1 - Math.exp(-dt * 9));
      prev.speed = now;
      if (swing) prev.swing = swing;
      outPose = prev.pose;
    }
  } else {
    rigSmoothMap.set(bones, { pose: { ...tgt }, lastMode: mode, speed: params.speedMps ?? 0, accel: 0, swing: swing ?? {} });
  }

  const swinging = rigSmoothMap.get(bones)?.swing;
  if (swinging && outPose.run > 0.002) {
    outPose = { ...outPose };
    for (const k of Object.keys(swinging) as Array<keyof TargetRigPose>) outPose[k] += swinging[k]! * outPose.run;
  }

  let pelvisY = outPose.py;
  if (lens && mode !== 'DIVE') {
    // 足の裏の高さから腰の高さを決める（浮き・めり込みを防ぐ）
    const { hipDrop, thigh, shin, sole } = lens;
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
  if (step && lens) {
    const low = Math.min(outPose.py, step.hipY + lens.hipDrop);
    pelvisY += (low - pelvisY) * stepW;
  }
  pelvisBone.position.set(outPose.px, pelvisY, outPose.pz);
  pelvisBone.rotation.set(outPose.prx, outPose.pry, outPose.prz);
  spineBone.rotation.set(outPose.srx, outPose.sry, outPose.srz);
  headBone.rotation.set(outPose.hrx, outPose.hry, outPose.hrz);
  // 曲がりながら走るときは、着いた足を残して体ごと内側へ倒れる。顔は水平に近く保つ
  const bank = (foot?.bank ?? 0) * outPose.run * stepW;
  _bankQ.setFromAxisAngle(_forward, -bank);
  if (Math.abs(bank) > 0.002) {
    pelvisBone.position.applyAxisAngle(_forward, -bank);
    pelvisBone.quaternion.premultiply(_bankQ);
    headBone.rotation.z += bank * 0.6;
  }
  bones.curlBack?.(outPose.curl);

  _pelvisInv.copy(pelvisBone.quaternion).invert();
  const setLeg = (
    hip: THREE.Group, knee: THREE.Group, ankle: THREE.Group,
    hipX: number, hipZ: number, kneeX: number, ankX: number, target: FootTarget | undefined,
  ) => {
    hip.rotation.set(hipX, 0, hipZ);
    if (target && lens) {
      _hipAt.copy(hip.position).applyQuaternion(pelvisBone.quaternion).add(pelvisBone.position);
      _hipAt.set(target.x - _hipAt.x, target.y - _hipAt.y, target.z - _hipAt.z).applyQuaternion(_legInv.copy(_bankQ).invert());
      const ik = solveHipKnee(_hipAt.x, _hipAt.y, _hipAt.z, lens.thigh, lens.shin);
      const flat = target.pitch - (ik.hipX + ik.knee);
      // 腰が回っても、ひざは進む向きを向いたままにする
      _legQ.setFromEuler(_legE.set(ik.hipX, 0, ik.hipZ)).premultiply(_bankQ).premultiply(_pelvisInv);
      hip.quaternion.slerp(_legQ, stepW);
      kneeX += (ik.knee - kneeX) * stepW;
      ankX += (flat - ankX) * stepW;
    }
    knee.rotation.set(kneeX, 0, 0);
    ankle.rotation.set(ankX, 0, 0);
  };
  setLeg(lHipBone, lKneeBone, lAnkleBone, outPose.lHipX, outPose.lHipZ, outPose.lKneeX, outPose.lAnkX, step?.neg);
  setLeg(rHipBone, rKneeBone, rAnkleBone, outPose.rHipX, outPose.rHipZ, outPose.rKneeX, outPose.rAnkX, step?.pos);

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
  let curVisorColor = initialOpts.visorColor;
  let curSocksColor = initialOpts.socksColor;
  let curSocksLine = initialOpts.socksLine;
  let curPattern: UniformPattern =
    initialOpts.uniformPattern ?? 'ACCENT_LINE';

  const capHex = numToHex(curCapColor);
  const shirtHex = numToHex(curShirtColor);
  const pantsHex = numToHex(curPantsColor);
  const underHex = numToHex(curUndershirtColor);
  const lineHex = numToHex(curAccentColor);

  const capSeamSlot = new TextureSlot();
  const capSeamTex = capSeamSlot.use(createCapSeamTexture);
  const sleeveTexSlot = new TextureSlot();
  let sleeveTex = sleeveTexSlot.use(createSleeveTexture, shirtHex, lineHex, curPattern);
  const pantsTexSlot = new TextureSlot();
  let pantsTex = pantsTexSlot.use(createPantsTexture, pantsHex, lineHex, curPattern);
  const socksTexSlot = new TextureSlot();
  let socksTex = socksTexSlot.use(createSocksTexture, numToHex(curSocksColor ?? curUndershirtColor), curSocksLine);

  const capMat = createAnimeCelMaterial({ color: capHex, map: capSeamTex });
  const visorMat = createAnimeCelMaterial({ color: numToHex(curVisorColor ?? curCapColor) });
  const underMat = createAnimeCelMaterial({ color: underHex });
  const shirtPlainMat = createAnimeCelMaterial({ map: sleeveTex });
  const pantsMat = createAnimeCelMaterial({ map: pantsTex });
  const socksMat = createAnimeCelMaterial({ map: socksTex });
  /** 監督の眼鏡 */
  const extras: { dispose: () => void }[] = [];
  const heads: { head: PlayerHead; mats: THREE.ShaderMaterial[] }[] = [];
  const beltMat = createAnimeCelMaterial({ color: '#111827' });
  const gloveMat = createAnimeCelMaterial({ color: CEL_LEATHER });
  const cleatMat = createAnimeCelMaterial({ color: CEL_SHOE });
  const whiteMat = createAnimeCelMaterial({ color: '#ffffff' });
  const protectorMat = createAnimeCelMaterial({ color: capHex, gloss: true });
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x0f172a,
    transparent: true,
    opacity: 0.30,
    depthWrite: false,
  });

  const roleTorsoMats: Array<{ role: string; mat: THREE.ShaderMaterial; jersey: number; slot: TextureSlot }> = [];

  // 共有ジオメトリ（全野手で1セットのみ生成し VRAM・初期化時間を最小化）
  const pelvisGeo = createCelTube([[-0.13, 0.092], [-0.09, 0.132], [0, 0.146], [0.09, 0.136]], 18, 8);
  pelvisGeo.scale(1.08, 1.0, 0.86);

  const beltGeo = new THREE.CylinderGeometry(0.142, 0.142, 0.042, 16);
  beltGeo.scale(1.10, 1.0, 0.85);

  const torsoGeo = createCelTorsoGeometry(1, 22, 18);
  const torsoCurl = new TorsoCurl(torsoGeo);

  const chestProtectorGeo = new THREE.BoxGeometry(0.28, 0.36, 0.06);

  const collarGeo = createCelCollarGeometry(16);
  const neckGeo = new THREE.CylinderGeometry(0.052, 0.058, 0.085, 14);

  const HEAD_R = 0.106;
  const headGeo = createCelHeadGeometry(HEAD_R, 26, 22);
  const earsGeo = createCelEarsGeometry(HEAD_R);
  const crownGeo = createCelCrownGeometry(HEAD_R, CAP.height, 22);
  const visorGeo = createCelVisorGeometry(HEAD_R, CAP.visor);
  const capMark = createCapMark(HEAD_R, CAP.height);
  capMark.set(curPattern);

  // 球の関節は、絵の向きを筒の袖・パンツに合わせて90度回す（横の線がつながる）
  const shoulderCapGeo = new THREE.SphereGeometry(0.0615, 14, 12).rotateY(Math.PI / 2);
  const sleeveGeo = createCelTube([[-0.092, 0.066], [-0.03, 0.0635], [0.04, 0.0605], [0.08, 0.055]], 16, 6);
  const upperArmGeo = createCelTube([[-0.12, 0.043], [0.1, 0.05]], 14, 2);
  const elbowJointGeo = new THREE.SphereGeometry(0.040, 12, 10);
  const forearmGeo = createCelTube([[-0.12, 0.036], [-0.04, 0.040], [0.05, 0.046], [0.12, 0.041]], 14, 6);
  const handGeo = createCelFistGeometry();
  const ballGeo = new THREE.SphereGeometry(0.036, 10, 8);

  const gloveGeo = createCelGloveGeometry();

  const hipJointGeo = new THREE.SphereGeometry(0.086, 14, 12).rotateY(Math.PI / 2);
  const thighGeo = createCelTube([[-0.23, 0.070], [-0.1, 0.077], [0.08, 0.091], [0.23, 0.088]], 18, 8);
  const kneeJointGeo = new THREE.SphereGeometry(0.0695, 14, 12).rotateY(Math.PI / 2);
  const upperCalfGeo = createCelTube([[-0.1, 0.052], [-0.085, 0.066], [-0.045, 0.073], [0.04, 0.069], [0.1, 0.0685]], 18, 12);
  const sockGeo = createCelTube([[-0.135, 0.033], [-0.05, 0.039], [0.05, 0.051], [0.135, 0.05]], 16, 6);
  const shoeGeo = createCelShoeGeometry();
  const soleGeo = createCelSoleGeometry();
  const shadowGeo = new THREE.CircleGeometry(0.38, 16);

  const allGeos: THREE.BufferGeometry[] = [
    pelvisGeo,
    beltGeo,
    torsoGeo,
    chestProtectorGeo,
    collarGeo,
    neckGeo,
    headGeo,
    earsGeo,
    crownGeo,
    visorGeo,
    shoulderCapGeo,
    sleeveGeo,
    upperArmGeo,
    elbowJointGeo,
    forearmGeo,
    handGeo,
    ballGeo,
    gloveGeo,
    hipJointGeo,
    thighGeo,
    kneeJointGeo,
    upperCalfGeo,
    sockGeo,
    shoeGeo,
    soleGeo,
    shadowGeo,
  ];

  function createFielder(role: string, jersey?: number, face?: PlayerFace): AnimatedFielder3D {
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

    const pelvisMesh = createCelMesh(pelvisGeo, pantsMat);
    pelvisBone.add(pelvisMesh);

    const beltMesh = createCelMesh(beltGeo, beltMat);
    beltMesh.position.set(0, 0.082, 0);
    pelvisBone.add(beltMesh);

    const spineBone = new THREE.Group();
    spineBone.position.set(0, 0.09, 0);
    pelvisBone.add(spineBone);

    // 肌と顔は1人ずつ持つ（遠くに映る人数が多いので、絵は小さめ）
    const skinMat = createAnimeCelMaterial({ color: CEL_SKIN, skin: true });
    const head = new PlayerHead(skinMat, { scale: 1 });
    head.set(face);
    const headMat = createAnimeCelMaterial({ map: head.focus, ...PLAYER_FACE });
    const neckMat = createNeckMaterial(skinMat);
    const earMat = createEarMaterial(skinMat);
    heads.push({ head, mats: [skinMat, headMat, neckMat, earMat] });

    const jerseyNum = jersey ?? ROLE_JERSEY_NUMBER[role] ?? 6;
    // あとから作る選手（伝令など）も、いまのチームの服にする
    const slot = new TextureSlot();
    const tTex = slot.use(createJerseyTorsoTexture, numToHex(curShirtColor), numToHex(curAccentColor), curPattern, jerseyNum, true, 0.46, numToHex(curUndershirtColor));
    const tMat = createAnimeCelMaterial({ map: tTex });
    const torso = { role, mat: tMat, jersey: jerseyNum, slot };
    roleTorsoMats.push(torso);

    const torsoMesh = createCelMesh(torsoGeo, tMat);
    torsoMesh.position.set(0, 0.225, 0);
    spineBone.add(torsoMesh);

    if (role === 'C') {
      // 捕手用の立体チェストプロテクター（マスクを外してバックアップに走る球児捕手）
      const chestProt = createCelMesh(chestProtectorGeo, protectorMat);
      chestProt.position.set(0, 0.23, 0.115);
      spineBone.add(chestProt);
    }

    const rShoulderCap = createCelMesh(shoulderCapGeo, shirtPlainMat);
    rShoulderCap.position.set(0.160, 0.372, 0);
    const lShoulderCap = createCelMesh(shoulderCapGeo, shirtPlainMat);
    lShoulderCap.position.set(-0.160, 0.372, 0);
    spineBone.add(rShoulderCap, lShoulderCap);

    const collarMesh = createCelMesh(collarGeo, underMat);
    collarMesh.position.set(0, 0.44, 0);
    spineBone.add(collarMesh);

    const neckBone = new THREE.Group();
    neckBone.position.set(0, 0.45, 0);
    spineBone.add(neckBone);

    const neckMesh = createCelMesh(neckGeo, neckMat);
    neckMesh.position.set(0, 0.035, 0);
    neckBone.add(neckMesh);
    head.attachNeck(neckMesh, collarMesh);

    const headBone = new THREE.Group();
    headBone.position.set(0, HEAD_ON_NECK, 0);
    neckBone.add(headBone);

    const headMesh = createHeadMesh(head.attach(headGeo.clone()), headMat);
    headMesh.position.set(0, 0.062, 0);
    headBone.add(headMesh);
    if (face?.coach?.glasses) {
      const glasses = createCoachGlasses(face.coach, HEAD_R);
      headMesh.add(glasses.group);
      extras.push(glasses);
    }
    // 立てた髪の毛先は、帽子を取ったときだけ見える
    const tufts = face?.coach ? createCoachTufts(face.coach, HEAD_R) : null;
    if (tufts) {
      tufts.group.visible = false;
      headMesh.add(tufts.group);
      extras.push(tufts);
    }

    headBone.add(createCelMesh(earsGeo, earMat).translateY(0.062));

    const capGroup = new THREE.Group();
    capGroup.position.set(0, CAP.y, -0.004);
    capGroup.rotation.x = -0.09;
    // 捕手はつばを後ろ向きに被る
    if (role === 'C') capGroup.rotation.set(0.05, Math.PI, 0);
    capGroup.add(createCelMesh(crownGeo, capMat), createCelMesh(visorGeo, visorMat), capMark.mesh());
    headBone.add(capGroup);
    // 帽子の表示を切り替える場所は、式典などに散らばっている。どこで外しても、つばの影が消えて髪がふくらむようにする
    let capOn = true;
    Object.defineProperty(capGroup, 'visible', {
      get: () => capOn,
      set: (on: boolean) => {
        capOn = on;
        headMat.uniforms.uBrim.value = on ? BRIM_V : 2;
        head.setBare(!on);
        if (tufts) tufts.group.visible = !on;
      },
    });

    // 右腕（送球腕）
    const rShoulderBone = new THREE.Group();
    rShoulderBone.position.set(0.160, 0.38, 0);
    spineBone.add(rShoulderBone);

    const rSleeve = createCelMesh(sleeveGeo, shirtPlainMat);
    rSleeve.position.set(0, -0.075, 0);
    const rUpperArm = createCelMesh(upperArmGeo, underMat);
    rUpperArm.position.set(0, -0.105, 0);
    rShoulderBone.add(rSleeve, rUpperArm);

    const rElbowBone = new THREE.Group();
    rElbowBone.position.set(0, -0.225, 0);
    rShoulderBone.add(rElbowBone);

    const rElbowJoint = createCelMesh(elbowJointGeo, underMat);
    rElbowBone.add(rElbowJoint);

    const rForearm = createCelMesh(forearmGeo, underMat);
    rForearm.position.set(0, -0.12, 0);
    rElbowBone.add(rForearm);

    const rWristBone = new THREE.Group();
    rWristBone.position.set(0, -0.24, 0);
    rElbowBone.add(rWristBone);

    const rHand = createCelMesh(handGeo, skinMat);
    rWristBone.add(rHand);

    const handBallMesh = createCelMesh(ballGeo, whiteMat);
    handBallMesh.position.set(0, -0.025, 0.028);
    handBallMesh.visible = false;
    rWristBone.add(handBallMesh);

    // 左腕（グラブ腕）
    const lShoulderBone = new THREE.Group();
    lShoulderBone.position.set(-0.160, 0.38, 0);
    spineBone.add(lShoulderBone);

    const lSleeve = createCelMesh(sleeveGeo, shirtPlainMat);
    lSleeve.position.set(0, -0.075, 0);
    const lUpperArm = createCelMesh(upperArmGeo, underMat);
    lUpperArm.position.set(0, -0.105, 0);
    lShoulderBone.add(lSleeve, lUpperArm);

    const lElbowBone = new THREE.Group();
    lElbowBone.position.set(0, -0.225, 0);
    lShoulderBone.add(lElbowBone);

    const lElbowJoint = createCelMesh(elbowJointGeo, underMat);
    lElbowBone.add(lElbowJoint);

    const lForearm = createCelMesh(forearmGeo, underMat);
    lForearm.position.set(0, -0.12, 0);
    lElbowBone.add(lForearm);

    const lWristBone = new THREE.Group();
    lWristBone.position.set(0, -0.24, 0);
    lElbowBone.add(lWristBone);

    const gloveGroup = new THREE.Group();
    const palmScale = role === '1B' || role === 'C' ? 1.18 : 1.0;
    gloveGroup.add(createCelMesh(gloveGeo, gloveMat));
    gloveGroup.scale.setScalar(palmScale);
    lWristBone.add(gloveGroup);

    const buildLeg = (hipX: number) => {
      const hipBone = new THREE.Group();
      hipBone.position.set(hipX, -0.04, 0);
      pelvisBone.add(hipBone);

      const hipJoint = createCelMesh(hipJointGeo, pantsMat);
      hipBone.add(hipJoint);

      const thighMesh = createCelMesh(thighGeo, pantsMat);
      thighMesh.position.set(0, -0.22, 0);
      hipBone.add(thighMesh);

      const kneeBone = new THREE.Group();
      kneeBone.position.set(0, -0.45, 0);
      hipBone.add(kneeBone);

      const kneeJoint = createCelMesh(kneeJointGeo, role === 'C' ? protectorMat : pantsMat);
      kneeBone.add(kneeJoint);

      const calfPants = createCelMesh(upperCalfGeo, role === 'C' ? protectorMat : pantsMat);
      calfPants.position.set(0, -0.105, 0);
      kneeBone.add(calfPants);

      const sockMesh = createCelMesh(sockGeo, socksMat);
      sockMesh.position.set(0, -0.285, 0);
      kneeBone.add(sockMesh);

      const ankleBone = new THREE.Group();
      ankleBone.name = 'foot';
      ankleBone.position.set(0, -0.43, 0);
      kneeBone.add(ankleBone);

      const footMesh = createCelMesh(shoeGeo, cleatMat);
      footMesh.position.set(0, -0.025, 0.045);
      const soleMesh = new THREE.Mesh(soleGeo, whiteMat);
      soleMesh.position.copy(footMesh.position);
      ankleBone.add(footMesh, soleMesh);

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
      curlBack: (k) => {
        torsoCurl.apply(torsoMesh, k);
        neckBone.rotation.x = NECK_CURL_RAD * k;
      },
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
      setFace: (f) => head.set(f),
      setJersey: (no) => {
        torso.jersey = no;
        tMat.uniforms.uMap.value = slot.use(createJerseyTorsoTexture, numToHex(curShirtColor), numToHex(curAccentColor), curPattern, no, true, 0.46, numToHex(curUndershirtColor));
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
    capMark.set(curPattern);
    if ('visorColor' in opts) curVisorColor = opts.visorColor;
    if ('socksColor' in opts) curSocksColor = opts.socksColor;
    if ('socksLine' in opts) curSocksLine = opts.socksLine;

    const nextCapHex = numToHex(curCapColor);
    const nextShirtHex = numToHex(curShirtColor);
    const nextPantsHex = numToHex(curPantsColor);
    const nextUnderHex = numToHex(curUndershirtColor);
    const nextLineHex = numToHex(curAccentColor);

    capMat.uniforms.uColor.value.set(nextCapHex);
    visorMat.uniforms.uColor.value.set(numToHex(curVisorColor ?? curCapColor));
    protectorMat.uniforms.uColor.value.set(nextCapHex);
    underMat.uniforms.uColor.value.set(nextUnderHex);
    sleeveTex = sleeveTexSlot.use(createSleeveTexture, nextShirtHex, nextLineHex, curPattern);
    shirtPlainMat.uniforms.uMap.value = sleeveTex;

    pantsTex = pantsTexSlot.use(createPantsTexture, nextPantsHex, nextLineHex, curPattern);
    socksTex = socksTexSlot.use(createSocksTexture, numToHex(curSocksColor ?? curUndershirtColor), curSocksLine);
    pantsMat.uniforms.uMap.value = pantsTex;
    socksMat.uniforms.uMap.value = socksTex;

    for (const entry of roleTorsoMats) {
      entry.mat.uniforms.uMap.value = entry.slot.use(createJerseyTorsoTexture, nextShirtHex, nextLineHex, curPattern, entry.jersey, true, 0.46, nextUnderHex);
    }
  }

  function dispose() {
    for (const g of allGeos) g.dispose();
    torsoCurl.dispose();
    for (const e of extras) e.dispose();
    for (const h of heads) {
      h.head.dispose();
      for (const m of h.mats) m.dispose();
    }
    capSeamSlot.dispose();
    sleeveTexSlot.dispose();
    pantsTexSlot.dispose();
    socksTexSlot.dispose();
    for (const entry of roleTorsoMats) {
      entry.slot.dispose();
      entry.mat.dispose();
    }
    capMat.dispose();
    visorMat.dispose();
    capMark.dispose();
    underMat.dispose();
    shirtPlainMat.dispose();
    pantsMat.dispose();
    socksMat.dispose();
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
