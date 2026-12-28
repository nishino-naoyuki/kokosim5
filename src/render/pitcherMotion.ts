/**
 * 投手の投球フォーム（キーポーズ → 補間 → IK → ボーン回転）
 *
 * 座標はリグ座標。+Z が本塁、+Y が上、**投球腕側が +X**（右投げは描画側で左右反転する）。
 * 位相 0.24 = 足上げ頂点、0.52 = 踏み出し足の着地、0.63 = 最大外旋、0.68 = リリース。
 *
 * 体の姿勢は「どちらを向き（yaw）、背骨がどちらへ倒れているか（up）」で書き、
 * 腕は「上腕の向き・前腕の向き」、足は「母指球の位置・つま先の向き・かかとの上がり」で書く。
 */
import * as THREE from 'three';
import { neckTilt } from './neckTilt';
import type { CustomFormModifiers, PitchingFormType } from './matchPlayers';
import { editQuat, sampleFormEdit, type FormFrame, type JointId } from './pitchFormEdit';

type V3 = [number, number, number];

/** 腕の指定。c = 胸の座標系、w = リグ座標系での [上腕の向き, 前腕の向き]、p = 胸の座標系での [手の位置, 肘を張る向き] */
type ArmKey = ['c' | 'w' | 'p', V3, V3];

interface LegKey {
  /** 母指球の位置 */
  ball: V3;
  /** つま先の向き（度、0 = 本塁、90 = 投球腕側） */
  toe: number;
  /** かかとの上がり（度） */
  heel: number;
  /** 膝が向く方向。省略時はつま先と骨盤の向きの中間 */
  knee?: V3;
}

interface Key {
  t: number;
  pelvis: V3;
  hipYaw: number;
  hipUp: V3;
  chestYaw: number;
  chestUp: V3;
  ballArm: ArmKey;
  gloveArm: ArmKey;
  pivot: LegKey;
  stride: LegKey;
  /** 1 = 両手がグラブの中で合わさっている */
  together: number;
  /** 胸の張り（m、正 = 胸を前へ突き出す、負 = 背中を丸める） */
  arch: number;
  /** あごの引き（度） */
  chin: number;
}

/** 胴の付け根から、首が傾く中心までの高さ (m) */
export const NECK_ROOT = 0.39;

export interface PitcherPose {
  pelvisPos: THREE.Vector3;
  pelvisQ: THREE.Quaternion;
  spineQ: THREE.Quaternion;
  ballShoulderQ: THREE.Quaternion;
  ballElbow: number;
  gloveShoulderQ: THREE.Quaternion;
  gloveElbow: number;
  pivotHipQ: THREE.Quaternion;
  pivotKnee: number;
  pivotAnkleQ: THREE.Quaternion;
  strideHipQ: THREE.Quaternion;
  strideKnee: number;
  strideAnkleQ: THREE.Quaternion;
  /** 手首と首（頭）に掛ける回転。フォームの手直しがなければ無回転 */
  ballWristQ: THREE.Quaternion;
  gloveWristQ: THREE.Quaternion;
  headQ: THREE.Quaternion;
  /** 首の角度の直し（胸の座標での傾きと、伸ばす長さ m）。直しがなければ無回転と 0 */
  neckQ: THREE.Quaternion;
  neckUp: number;
  /** 1 = 両手がグラブの中で合わさっている */
  together: number;
  /** 肩関節の位置（胸の座標系）。腕を伸ばす方向へ肩甲骨ごと動く */
  ballShoulderPos: THREE.Vector3;
  gloveShoulderPos: THREE.Vector3;
  arch: number;
  chin: number;
  hasBall: boolean;
}

const DEG = Math.PI / 180;
export const UPPER_ARM = 0.225;
export const FOREARM = 0.24;
export const THIGH = 0.46;
export const SHIN = 0.44;
const SHOULDER: V3 = [0.16, 0.38, 0];
const HIP: V3 = [0.084, -0.04, 0];
/** 足首から見た母指球 */
const BALL_OF_FOOT = new THREE.Vector3(0, -0.053, 0.11);
const RELEASE_PHASE = 0.68;

/**
 * 位相と実時間(ms)の対応。動画のコマから取った間合い：
 * 足上げ頂点→リリース 約0.75秒、着地→リリース 約0.13秒、リリース→軸足が上がり切る 約0.35秒、立ち直り 約1.2秒。
 */
const PHASE_MS: [number, number][] = [
  [0, 0], [0.08, 190], [0.16, 420], [0.24, 680], [0.32, 900], [0.38, 1050], [0.45, 1190], [0.52, 1312],
  [0.58, 1370], [0.63, 1410], [0.68, 1445], [0.74, 1490], [0.8, 1565], [0.88, 1790], [0.945, 2160], [1, 2560],
];
/** キーポーズのある位相（フォーム編集のコマ） */
export const PITCH_FRAME_PHASES = PHASE_MS.map(([t]) => t);
export const PITCH_RELEASE_MS = 1445;
export const PITCH_TOTAL_MS = 2560;

function remap(x: number, from: 0 | 1): number {
  const to = from === 0 ? 1 : 0;
  let i = 0;
  while (i < PHASE_MS.length - 2 && x > PHASE_MS[i + 1][from]) i++;
  const a = PHASE_MS[i];
  const b = PHASE_MS[i + 1];
  const k = Math.max(0, Math.min(1, (x - a[from]) / (b[from] - a[from])));
  return a[to] + (b[to] - a[to]) * k;
}

/** 位相 → 投球開始からの経過時間(ms) */
export function pitcherMsAtPhase(phase: number): number {
  return remap(phase, 0);
}

/** 投球開始からの経過時間(ms) → 位相 */
export function pitcherPhaseAtMs(ms: number): number {
  return remap(ms, 1);
}

// ---------------------------------------------------------------------------
// キーポーズ
// ---------------------------------------------------------------------------

function baseKeys(): Key[] {
  const planted: LegKey = { ball: [-0.03, 0, 1.5], toe: 8, heel: 0 };
  return [
    {
      // セット：投球腕側を向いて直立、両手はみぞおちの前
      t: 0,
      pelvis: [0.0, 0.982, 0.13], hipYaw: 88, hipUp: [0.02, 1, 0],
      chestYaw: 86, chestUp: [0.05, 1, 0],
      ballArm: ['p', [0.0, 0.17, 0.25], [1, -1, -0.2]],
      gloveArm: ['p', [-0.03, 0.17, 0.27], [-1, -1, -0.2]],
      pivot: { ball: [0.1, 0, 0.0], toe: 90, heel: 0 },
      stride: { ball: [0.1, 0, 0.3], toe: 82, heel: 0 },
      together: 1,
      arch: 0, chin: 0,
    },
    {
      // 軸足に乗る
      t: 0.08,
      pelvis: [0.0, 0.965, 0.045], hipYaw: 91, hipUp: [0.02, 1, -0.02],
      chestYaw: 88, chestUp: [0.05, 1, 0],
      ballArm: ['p', [0.0, 0.19, 0.25], [1, -1, -0.2]],
      gloveArm: ['p', [-0.03, 0.19, 0.27], [-1, -1, -0.2]],
      pivot: { ball: [0.1, 0, 0.0], toe: 90, heel: 0 },
      stride: { ball: [0.12, 0.05, 0.25], toe: 84, heel: 30 },
      together: 1,
      arch: 0, chin: 2,
    },
    {
      t: 0.16,
      pelvis: [-0.01, 0.978, 0.035], hipYaw: 97, hipUp: [-0.02, 1, -0.02],
      chestYaw: 93, chestUp: [0.03, 1, -0.01],
      ballArm: ['p', [0.0, 0.23, 0.25], [1, -1, -0.2]],
      gloveArm: ['p', [-0.03, 0.23, 0.27], [-1, -1, -0.2]],
      pivot: { ball: [0.1, 0, 0.0], toe: 90, heel: 0 },
      stride: { ball: [0.31, 0.38, 0.2], toe: 90, heel: 38, knee: [1, 0.55, 0] },
      together: 1,
      arch: -0.008, chin: 2,
    },
    {
      // 足上げの頂点：膝は腰より高く、骨盤は少し後ろへひねる
      t: 0.24,
      pelvis: [-0.03, 0.972, 0.06], hipYaw: 112, hipUp: [-0.16, 1, -0.03],
      chestYaw: 108, chestUp: [0.1, 1, -0.02],
      ballArm: ['p', [0.0, 0.33, 0.25], [1, -1, -0.2]],
      gloveArm: ['p', [-0.03, 0.33, 0.27], [-1, -1, -0.2]],
      pivot: { ball: [0.1, 0, 0.0], toe: 90, heel: 0 },
      stride: { ball: [0.4, 0.7, 0.1], toe: 100, heel: 34, knee: [0.9, 0.9, 0] },
      together: 1,
      arch: -0.03, chin: 4,
    },
    {
      // 足を下ろしながら尻から本塁へ、両手が割れ始める
      t: 0.32,
      pelvis: [-0.06, 0.875, 0.17], hipYaw: 104, hipUp: [0, 1, -0.12],
      chestYaw: 104, chestUp: [0.14, 1, -0.12],
      ballArm: ['c', [0.25, -0.95, 0.18], [0.1, -0.85, 0.5]],
      gloveArm: ['c', [-0.5, -0.75, 0.4], [-0.1, 0.25, 0.95]],
      pivot: { ball: [0.1, 0, 0.0], toe: 90, heel: 0 },
      stride: { ball: [0.36, 0.2, 0.42], toe: 90, heel: 5, knee: [1, 0.2, 0.2] },
      together: 0.2,
      arch: 0, chin: 0,
    },
    {
      // 軸足の膝を折って沈み、踏み出し足は低く前へ。球は腰の後ろ
      t: 0.38,
      pelvis: [-0.07, 0.765, 0.38], hipYaw: 94, hipUp: [0.08, 1, -0.14],
      chestYaw: 102, chestUp: [0.18, 1, -0.18],
      ballArm: ['c', [0.7, -0.7, -0.15], [0.68, -0.72, -0.12]],
      gloveArm: ['c', [-0.85, -0.3, 0.42], [-0.6, 0.3, 0.75]],
      pivot: { ball: [0.1, 0, 0.0], toe: 88, heel: 0 },
      stride: { ball: [0.24, 0.12, 0.88], toe: 74, heel: -5, knee: [0.9, 0.3, 0.4] },
      together: 0,
      arch: 0.01, chin: 0,
    },
    {
      // 肘から上がる
      t: 0.45,
      pelvis: [-0.05, 0.675, 0.65], hipYaw: 74, hipUp: [0.05, 1, -0.1],
      chestYaw: 98, chestUp: [0.12, 1, -0.18],
      ballArm: ['c', [0.96, -0.02, -0.28], [0.9, -0.12, -0.42]],
      gloveArm: ['c', [-0.96, -0.05, 0.28], [-0.75, 0.2, 0.62]],
      pivot: { ball: [0.1, 0, 0.0], toe: 82, heel: 12 },
      stride: { ball: [0.08, 0.07, 1.33], toe: 38, heel: -8, knee: [0.5, 0.5, 0.6] },
      together: 0,
      arch: 0.022, chin: -2,
    },
    {
      // 着地：骨盤は開き始め、胸はまだ横向き。球は頭の高さ
      t: 0.52,
      pelvis: [-0.03, 0.635, 0.86], hipYaw: 34, hipUp: [0, 1, -0.02],
      chestYaw: 80, chestUp: [0.02, 1, -0.14],
      ballArm: ['c', [0.97, 0.05, -0.25], [0.3, 0.92, -0.22]],
      gloveArm: ['c', [-0.93, -0.1, 0.35], [-0.35, 0.35, 0.86]],
      pivot: { ball: [0.1, 0.01, 0.04], toe: 66, heel: 42 },
      stride: planted,
      together: 0,
      arch: 0.04, chin: -4,
    },
    {
      // 胸が開き、前腕が後ろへ寝始める
      t: 0.58,
      pelvis: [-0.03, 0.645, 0.97], hipYaw: 4, hipUp: [-0.06, 1, 0.08],
      chestYaw: 40, chestUp: [-0.08, 1, -0.05],
      ballArm: ['c', [0.98, 0.14, -0.1], [0.12, 0.6, -0.78]],
      gloveArm: ['c', [-0.72, -0.6, 0.3], [0.05, 0.5, 0.86]],
      pivot: { ball: [0.1, 0.02, 0.13], toe: 36, heel: 60 },
      stride: planted,
      together: 0,
      arch: 0.056, chin: -4,
    },
    {
      // 最大外旋：胸を張り、前腕は背中側へ水平
      t: 0.63,
      pelvis: [-0.04, 0.7, 1.04], hipYaw: -8, hipUp: [-0.12, 1, 0.18],
      chestYaw: 0, chestUp: [-0.2, 1, 0.16],
      ballArm: ['c', [0.93, 0.28, 0.22], [0.12, 0.12, -0.98]],
      gloveArm: ['c', [-0.5, -0.85, 0.05], [0.4, 0.55, 0.72]],
      pivot: { ball: [0.12, 0.03, 0.26], toe: 16, heel: 74 },
      stride: planted,
      together: 0,
      arch: 0.062, chin: -2,
    },
    {
      // リリース：腕は伸び切り、体はグラブ側と前へ倒れる
      t: RELEASE_PHASE,
      pelvis: [-0.05, 0.785, 1.1], hipYaw: -14, hipUp: [-0.14, 1, 0.32],
      chestYaw: -22, chestUp: [-0.34, 1, 0.58],
      ballArm: ['w', [0.68, 0.62, 0.4], [0.42, 0.78, 0.46]],
      gloveArm: ['c', [-0.4, -0.9, -0.1], [0.45, 0.6, 0.66]],
      pivot: { ball: [0.14, 0.07, 0.44], toe: 8, heel: 86 },
      stride: planted,
      together: 0,
      arch: 0.0, chin: 6,
    },
    {
      // 腕が前へ抜け、軸足が地面を離れる
      t: 0.74,
      pelvis: [-0.06, 0.845, 1.16], hipYaw: -22, hipUp: [-0.16, 1, 0.52],
      chestYaw: -40, chestUp: [-0.34, 1, 0.92],
      ballArm: ['w', [0.35, -0.12, 0.93], [-0.1, -0.62, 0.78]],
      gloveArm: ['c', [-0.45, -0.88, -0.15], [0.4, 0.6, 0.7]],
      pivot: { ball: [0.2, 0.36, 0.44], toe: 4, heel: 106, knee: [0.2, -0.6, 0.8] },
      stride: planted,
      together: 0,
      arch: -0.04, chin: 20,
    },
    {
      // 腕は踏み出し足の外へ巻き、軸足は後ろへ跳ね上がる
      t: 0.8,
      pelvis: [-0.07, 0.885, 1.23], hipYaw: -34, hipUp: [-0.14, 1, 0.72],
      chestYaw: -62, chestUp: [-0.3, 1, 1.4],
      ballArm: ['w', [-0.1, -0.75, 0.65], [-0.62, -0.72, 0.3]],
      gloveArm: ['c', [-0.6, -0.75, -0.25], [0.2, 0.5, 0.84]],
      pivot: { ball: [0.28, 0.82, 0.44], toe: 0, heel: 124, knee: [0.3, -0.8, 0.5] },
      stride: planted,
      together: 0,
      arch: -0.05, chin: 26,
    },
    {
      // フォロースルー：前足一本で立ち、軸足は腰の高さ
      t: 0.88,
      pelvis: [-0.09, 0.9, 1.32], hipYaw: -44, hipUp: [-0.1, 1, 0.66],
      chestYaw: -66, chestUp: [-0.2, 1, 1.05],
      ballArm: ['w', [-0.28, -0.88, 0.38], [-0.7, -0.68, 0.1]],
      gloveArm: ['c', [-0.8, -0.55, -0.1], [-0.2, 0.3, 0.93]],
      pivot: { ball: [0.4, 1.05, 0.62], toe: -6, heel: 126, knee: [0.5, -0.8, 0.4] },
      stride: planted,
      together: 0,
      arch: -0.035, chin: 14,
    },
    {
      t: 0.945,
      pelvis: [-0.03, 0.855, 1.42], hipYaw: -20, hipUp: [0, 1, 0.3],
      chestYaw: -30, chestUp: [-0.06, 1, 0.55],
      ballArm: ['c', [0.25, -0.92, 0.3], [-0.25, -0.35, 0.9]],
      gloveArm: ['c', [-0.45, -0.85, 0.25], [0.1, 0.1, 0.98]],
      pivot: { ball: [0.36, 0.26, 1.28], toe: 2, heel: 40, knee: [0.2, 0, 1] },
      stride: planted,
      together: 0,
      arch: -0.012, chin: 2,
    },
    {
      // 守備の構え
      t: 1,
      pelvis: [0.1, 0.8, 1.38], hipYaw: 0, hipUp: [0, 1, 0.2],
      chestYaw: 0, chestUp: [0, 1, 0.42],
      ballArm: ['c', [0.25, -0.88, 0.35], [-0.3, -0.1, 0.94]],
      gloveArm: ['c', [-0.25, -0.88, 0.35], [0.25, -0.1, 0.94]],
      pivot: { ball: [0.28, 0, 1.5], toe: 10, heel: 4 },
      stride: planted,
      together: 0,
      arch: -0.006, chin: 0,
    },
  ];
}

type Patch = Partial<Omit<Key, 't' | 'pivot' | 'stride'>> & {
  pivot?: Partial<LegKey>;
  stride?: Partial<LegKey>;
};

/** 基本形（オーバースロー）との違いだけを書く */
const FORM_PATCHES: Record<PitchingFormType, Record<number, Patch>> = {
  OVERHAND_HIGH: {},

  // 足を高く上げず、すり足気味に出る
  OVERHAND_LOW: {
    0.16: { stride: { ball: [0.26, 0.16, 0.2], heel: 30 } },
    0.24: {
      hipYaw: 98, chestYaw: 95, hipUp: [-0.03, 1, -0.02], chestUp: [0.03, 1, -0.02], arch: -0.006,
      stride: { ball: [0.34, 0.27, 0.16], heel: 28, knee: [1, 0.3, 0] },
    },
    0.32: { stride: { ball: [0.3, 0.12, 0.44] } },
  },

  // 体の横倒しは浅く、腕は斜め 40 度
  THREE_QUARTERS: {
    // 足は腰の高さまで。両手はベルトの前に置き、上体を少しかがめて割る
    0: { ballArm: ['p', [0.0, 0.08, 0.24], [1, -1, -0.2]], gloveArm: ['p', [-0.03, 0.08, 0.26], [-1, -1, -0.2]] },
    0.08: { ballArm: ['p', [0.0, 0.09, 0.24], [1, -1, -0.2]], gloveArm: ['p', [-0.03, 0.09, 0.26], [-1, -1, -0.2]] },
    0.16: {
      ballArm: ['p', [0.0, 0.12, 0.25], [1, -1, -0.2]], gloveArm: ['p', [-0.03, 0.12, 0.27], [-1, -1, -0.2]],
      stride: { ball: [0.32, 0.26, 0.2], heel: 32, knee: [1, 0.3, 0] },
    },
    0.24: {
      hipYaw: 104, hipUp: [-0.08, 1, -0.03], chestYaw: 100, chestUp: [0.12, 1, -0.02],
      ballArm: ['p', [0.0, 0.16, 0.26], [1, -1, -0.2]], gloveArm: ['p', [-0.03, 0.16, 0.28], [-1, -1, -0.2]],
      stride: { ball: [0.4, 0.5, 0.14], heel: 30, knee: [1, 0.4, 0] },
    },
    0.38: { chestUp: [0.26, 1, -0.12], ballArm: ['c', [0.75, -0.62, -0.22], [0.72, -0.6, -0.34]] },
    0.45: { chestUp: [0.22, 1, -0.12], ballArm: ['c', [0.96, -0.1, -0.28], [0.9, -0.2, -0.4]] },
    0.52: { chestUp: [0.08, 1, -0.1], ballArm: ['c', [0.97, 0.0, -0.25], [0.42, 0.86, -0.28]] },
    0.63: { chestUp: [-0.1, 1, 0.16], ballArm: ['c', [0.95, 0.12, 0.22], [0.2, 0.08, -0.97]] },
    0.68: { chestUp: [-0.18, 1, 0.48], ballArm: ['w', [0.86, 0.3, 0.4], [0.72, 0.48, 0.5]] },
    0.74: { chestUp: [-0.2, 1, 0.78], ballArm: ['w', [0.35, -0.12, 0.93], [-0.2, -0.5, 0.84]] },
    0.8: { chestUp: [-0.18, 1, 1.05], ballArm: ['w', [-0.2, -0.6, 0.76], [-0.76, -0.56, 0.3]] },
  },

  // 上体は立てたまま、腕は肩の高さで横に振る。軸足は横から回り込む
  SIDEARM: {
    0.24: {
      hipYaw: 106, hipUp: [-0.06, 1, -0.03], chestYaw: 104, chestUp: [0.12, 1, -0.02],
      ballArm: ['p', [0.0, 0.26, 0.24], [1, -1, -0.2]], gloveArm: ['p', [-0.03, 0.26, 0.26], [-1, -1, -0.2]],
      stride: { ball: [0.42, 0.56, 0.12], heel: 30, knee: [1, 0.45, 0] },
    },
    0.32: { chestUp: [0.22, 1, -0.05] },
    0.38: { chestUp: [0.4, 1, -0.05] },
    0.45: {
      chestUp: [0.38, 1, -0.05],
      ballArm: ['c', [0.95, -0.15, -0.28], [0.88, -0.25, -0.4]],
    },
    0.52: {
      chestUp: [0.2, 1, -0.02],
      ballArm: ['c', [0.97, -0.02, -0.25], [0.5, 0.78, -0.36]],
    },
    0.58: { chestUp: [0.06, 1, 0.05], ballArm: ['c', [0.98, 0.02, -0.12], [0.3, 0.45, -0.84]] },
    0.63: { chestUp: [0, 1, 0.14], ballArm: ['c', [0.95, -0.02, 0.25], [0.3, 0.05, -0.95]] },
    0.68: { chestUp: [0.02, 1, 0.36], ballArm: ['w', [0.92, 0.0, 0.38], [0.88, 0.04, 0.47]] },
    0.74: {
      chestYaw: -36, chestUp: [0, 1, 0.5],
      ballArm: ['w', [0.35, -0.05, 0.93], [-0.35, -0.12, 0.93]],
      pivot: { ball: [0.34, 0.24, 0.52] },
    },
    0.8: {
      chestYaw: -54, chestUp: [-0.04, 1, 0.58],
      ballArm: ['w', [-0.25, -0.35, 0.9], [-0.9, -0.3, 0.3]],
      pivot: { ball: [0.52, 0.46, 0.66], heel: 104, knee: [0.6, -0.6, 0.5] },
    },
    0.88: {
      chestYaw: -58, chestUp: [-0.05, 1, 0.5],
      ballArm: ['w', [-0.4, -0.65, 0.6], [-0.95, -0.3, 0.05]],
      pivot: { ball: [0.66, 0.56, 0.98], heel: 86, knee: [0.7, -0.4, 0.6] },
    },
    0.945: { pivot: { ball: [0.5, 0.24, 1.36] } },
  },

  // 腰から深く折れ、腕を背中側の高い所から地面すれすれへ振り下ろす
  SUBMARINE: {
    0.24: {
      hipYaw: 106, hipUp: [-0.04, 1, -0.03], chestYaw: 104, chestUp: [0.2, 1, -0.02],
      ballArm: ['p', [0.0, 0.24, 0.24], [1, -1, -0.2]], gloveArm: ['p', [-0.03, 0.24, 0.26], [-1, -1, -0.2]],
      stride: { ball: [0.42, 0.5, 0.12], heel: 30, knee: [1, 0.4, 0] },
    },
    0.32: {
      hipUp: [0.2, 1, -0.04], chestUp: [0.5, 1, 0.02],
      ballArm: ['w', [0.05, -0.93, -0.35], [0.2, -0.9, -0.38]],
      gloveArm: ['c', [-0.35, -0.8, 0.45], [0.1, -0.5, 0.85]],
    },
    0.38: {
      pelvis: [-0.12, 0.76, 0.34], hipUp: [0.4, 1, 0], chestUp: [1.0, 0.75, 0.1],
      ballArm: ['w', [-0.05, -0.25, -0.96], [-0.08, -0.05, -0.99]],
      gloveArm: ['w', [0.3, -0.8, 0.5], [0.35, -0.6, 0.7]],
    },
    0.45: {
      pelvis: [-0.1, 0.65, 0.6], hipUp: [0.45, 1, 0.05], chestYaw: 88, chestUp: [1.0, 0.45, 0.25],
      ballArm: ['w', [-0.05, 0.5, -0.86], [0.12, 0.86, -0.48]],
      gloveArm: ['w', [0.25, -0.5, 0.82], [0.3, -0.2, 0.93]],
      pivot: { heel: 14, knee: [0.7, -0.1, 0.7] },
    },
    0.52: {
      pelvis: [-0.08, 0.55, 0.84], hipYaw: 36, hipUp: [0.35, 1, 0.05], chestYaw: 76, chestUp: [0.9, 0.55, 0.3],
      ballArm: ['w', [0.0, 0.62, -0.78], [0.1, 0.2, -0.97]],
      gloveArm: ['w', [0.2, -0.1, 0.97], [0.5, 0.2, 0.84]],
      pivot: { heel: 44, knee: [0.5, -0.5, 0.7] },
    },
    0.58: {
      pelvis: [-0.06, 0.49, 0.95], hipYaw: 4, hipUp: [0.25, 1, 0.12], chestYaw: 42, chestUp: [0.8, 0.62, 0.35],
      ballArm: ['c', [0.9, 0.02, -0.42], [0.55, 0.3, -0.78]],
      pivot: { ball: [0.14, 0.02, 0.12], heel: 62, knee: [0.2, -0.8, 0.6] },
    },
    0.63: {
      pelvis: [-0.06, 0.46, 1.02], hipYaw: -6, hipUp: [0.2, 1, 0.18], chestYaw: 10, chestUp: [0.76, 0.62, 0.46],
      ballArm: ['w', [0.45, -0.88, -0.05], [0.3, -0.25, -0.92]],
      pivot: { ball: [0.16, 0.03, 0.22], heel: 76, knee: [0.1, -0.9, 0.5] },
    },
    0.68: {
      pelvis: [-0.06, 0.45, 1.08], hipYaw: -12, hipUp: [0.2, 1, 0.26], chestYaw: -10, chestUp: [0.72, 0.62, 0.56],
      ballArm: ['w', [0.42, -0.84, 0.36], [0.5, -0.62, 0.6]],
      pivot: { ball: [0.18, 0.05, 0.34], heel: 86, knee: [0.1, -0.9, 0.5] },
    },
    0.74: {
      pelvis: [-0.06, 0.52, 1.14], hipUp: [0.08, 1, 0.3], chestYaw: -30, chestUp: [0.38, 0.95, 0.6],
      ballArm: ['w', [0.2, -0.2, 0.96], [-0.25, 0.25, 0.94]],
      pivot: { ball: [0.26, 0.14, 0.44], heel: 96, knee: [0.2, -0.8, 0.6] },
    },
    0.8: {
      pelvis: [-0.06, 0.62, 1.2], hipUp: [0, 1, 0.34], chestYaw: -46, chestUp: [0.05, 1, 0.55],
      ballArm: ['w', [-0.4, 0.2, 0.9], [-0.7, 0.55, 0.45]],
      pivot: { ball: [0.42, 0.34, 0.58], heel: 100, knee: [0.4, -0.7, 0.6] },
    },
    0.88: {
      pelvis: [-0.06, 0.76, 1.27], hipUp: [-0.02, 1, 0.3], chestYaw: -50, chestUp: [-0.05, 1, 0.45],
      ballArm: ['w', [-0.6, -0.2, 0.75], [-0.85, 0.4, 0.2]],
      pivot: { ball: [0.56, 0.44, 0.86], heel: 84, knee: [0.6, -0.4, 0.6] },
    },
    0.945: { pivot: { ball: [0.46, 0.2, 1.32] } },
  },
};

function keysFor(form: PitchingFormType): Key[] {
  const patches = FORM_PATCHES[form];
  return baseKeys().map((k) => {
    const p = patches[k.t];
    if (!p) return k;
    return { ...k, ...p, pivot: { ...k.pivot, ...p.pivot }, stride: { ...k.stride, ...p.stride } };
  });
}

// ---------------------------------------------------------------------------
// 補間（実時間で速度・加速度がつながる 3 次スプライン。接地が絡む足だけは行き過ぎない単調補間）
// ---------------------------------------------------------------------------

/** 向き yaw と背骨の方向 up から姿勢を作る */
function bodyQuat(yawDeg: number, up: THREE.Vector3): THREE.Quaternion {
  const y = up.clone().normalize();
  const f = new THREE.Vector3(Math.sin(yawDeg * DEG), 0, Math.cos(yawDeg * DEG));
  const x = new THREE.Vector3().crossVectors(y, f).normalize();
  const z = new THREE.Vector3().crossVectors(x, y);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

/** 根元 → 先端の 2 本骨を解き、上側の骨の向きと下側の骨の向きを返す */
export function twoBone(
  delta: THREE.Vector3,
  a: number,
  b: number,
  hint: THREE.Vector3,
): { upper: THREE.Vector3; lower: THREE.Vector3 } {
  const d = Math.min(a + b - 0.002, Math.max(Math.abs(a - b) + 0.02, delta.length()));
  const dir = delta.clone().normalize();
  const side = hint.clone().addScaledVector(dir, -hint.dot(dir));
  if (side.lengthSq() < 1e-6) side.set(dir.y, -dir.x, 0);
  side.normalize();
  const cosA = (a * a + d * d - b * b) / (2 * a * d);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const upper = dir.clone().multiplyScalar(cosA).addScaledVector(side, sinA);
  const lower = dir.clone().multiplyScalar(d).addScaledVector(upper, -a).normalize();
  return { upper, lower };
}

function toChestArm(arm: ArmKey, side: 1 | -1, chestQ: THREE.Quaternion): number[] {
  const [mode, p, q] = arm;
  const a = new THREE.Vector3(...p);
  const b = new THREE.Vector3(...q);
  if (mode === 'p') {
    a.sub(new THREE.Vector3(SHOULDER[0] * side, SHOULDER[1], SHOULDER[2]));
    const r = twoBone(a, UPPER_ARM, FOREARM, b);
    return [...r.upper.toArray(), ...r.lower.toArray()];
  }
  a.normalize();
  b.normalize();
  if (mode === 'w') {
    const inv = chestQ.clone().invert();
    a.applyQuaternion(inv);
    b.applyQuaternion(inv);
  }
  return [...a.toArray(), ...b.toArray()];
}

function kneeHint(leg: LegKey, hipYaw: number): V3 {
  if (leg.knee) return new THREE.Vector3(...leg.knee).normalize().toArray() as V3;
  const x = Math.sin(leg.toe * DEG) + 0.6 * Math.sin(hipYaw * DEG);
  const z = Math.cos(leg.toe * DEG) + 0.6 * Math.cos(hipYaw * DEG);
  return new THREE.Vector3(x, 0, z).normalize().toArray() as V3;
}

function flatten(k: Key): number[] {
  const chestQ = bodyQuat(k.chestYaw, new THREE.Vector3(...k.chestUp));
  return [
    ...k.pelvis, // 0
    k.hipYaw, // 3
    ...new THREE.Vector3(...k.hipUp).normalize().toArray(), // 4
    k.chestYaw, // 7
    ...new THREE.Vector3(...k.chestUp).normalize().toArray(), // 8
    ...toChestArm(k.ballArm, 1, chestQ), // 11
    ...toChestArm(k.gloveArm, -1, chestQ), // 17
    ...k.pivot.ball, k.pivot.toe, k.pivot.heel, ...kneeHint(k.pivot, k.hipYaw), // 23
    ...k.stride.ball, k.stride.toe, k.stride.heel, ...kneeHint(k.stride, k.hipYaw), // 31
    k.together, // 39
    k.arch, // 40
    k.chin, // 41
  ];
}

interface Track {
  times: number[];
  values: number[][];
  slopes: number[][];
}

/** 両端で静止する C2 スプラインの傾き（三重対角を前進消去で解く） */
function splineSlopes(t: number[], v: number[][], out: number[][], c: number): void {
  const n = t.length;
  const cp = new Array<number>(n).fill(0);
  const dp = new Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const h0 = t[i] - t[i - 1];
    const h1 = t[i + 1] - t[i];
    const rhs = 3 * ((h1 * (v[i][c] - v[i - 1][c])) / h0 + (h0 * (v[i + 1][c] - v[i][c])) / h1);
    const m = 2 * (h0 + h1) - h1 * cp[i - 1];
    cp[i] = h0 / m;
    dp[i] = (rhs - h1 * dp[i - 1]) / m;
  }
  for (let i = n - 2; i > 0; i--) out[i][c] = dp[i] - cp[i] * out[i + 1][c];
}

function buildTrack(form: PitchingFormType): Track {
  const keys = keysFor(form);
  const times = keys.map((k) => remap(k.t, 0));
  const values = keys.map(flatten);
  const n = times.length;
  const slopes = values.map((v) => v.map(() => 0));
  for (let c = 0; c < values[0].length; c++) {
    if (c < 23 || c > 39) {
      splineSlopes(times, values, slopes, c);
      continue;
    }
    for (let i = 1; i < n - 1; i++) {
      const h0 = times[i] - times[i - 1];
      const h1 = times[i + 1] - times[i];
      const d0 = (values[i][c] - values[i - 1][c]) / h0;
      const d1 = (values[i + 1][c] - values[i][c]) / h1;
      if (d0 * d1 <= 0) continue;
      const w0 = 2 * h1 + h0;
      const w1 = h1 + 2 * h0;
      slopes[i][c] = (w0 + w1) / (w0 / d0 + w1 / d1);
    }
  }
  return { times, values, slopes };
}

const trackCache = new Map<PitchingFormType, Track>();

function sampleTrack(form: PitchingFormType, phase: number): number[] {
  let track = trackCache.get(form);
  if (!track) {
    track = buildTrack(form);
    trackCache.set(form, track);
  }
  const { times, values, slopes } = track;
  const t = remap(phase, 0);
  let i = 0;
  while (i < times.length - 2 && t > times[i + 1]) i++;
  const h = times[i + 1] - times[i];
  const s = Math.max(0, Math.min(1, (t - times[i]) / h));
  const s2 = s * s;
  const s3 = s2 * s;
  return values[i].map(
    (v0, c) =>
      (2 * s3 - 3 * s2 + 1) * v0 +
      (s3 - 2 * s2 + s) * h * slopes[i][c] +
      (-2 * s3 + 3 * s2) * values[i + 1][c] +
      (s3 - s2) * h * slopes[i + 1][c],
  );
}

// ---------------------------------------------------------------------------
// ボーン回転への変換
// ---------------------------------------------------------------------------

/** 骨は -Y へ伸び、bend は「曲げた時に下側の骨が寄る側」を +Z / -Z のどちらに置くか */
export function limbQuat(upper: THREE.Vector3, lower: THREE.Vector3, hint: THREE.Vector3, bend: 1 | -1) {
  const dot = Math.max(-1, Math.min(1, upper.dot(lower)));
  const z = lower.clone().addScaledVector(upper, -dot).multiplyScalar(bend);
  if (z.lengthSq() < 1e-5) z.copy(hint).addScaledVector(upper, -hint.dot(upper));
  z.normalize();
  const y = upper.clone().negate();
  const x = new THREE.Vector3().crossVectors(y, z);
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  return { q, flex: Math.acos(dot) * -bend };
}

function solveLeg(
  v: number[],
  o: number,
  side: 1 | -1,
  pelvisPos: THREE.Vector3,
  pelvisQ: THREE.Quaternion,
  lift: number,
) {
  const footQ = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(v[o + 4] * DEG, v[o + 3] * DEG, 0, 'YXZ'),
  );
  const ankle = new THREE.Vector3(v[o], v[o + 1] + lift, v[o + 2]).sub(
    BALL_OF_FOOT.clone().applyQuaternion(footQ),
  );
  const hip = new THREE.Vector3(HIP[0] * side, HIP[1], HIP[2]).applyQuaternion(pelvisQ).add(pelvisPos);
  const hint = new THREE.Vector3(v[o + 5], v[o + 6], v[o + 7]).normalize();
  const { upper, lower } = twoBone(ankle.sub(hip), THIGH, SHIN, hint);
  const { q: thighQ, flex } = limbQuat(upper, lower, hint, -1);
  const shinQ = thighQ.clone().multiply(
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), flex),
  );
  return {
    hipQ: pelvisQ.clone().invert().multiply(thighQ),
    knee: flex,
    ankleQ: shinQ.invert().multiply(footQ),
  };
}

/** 位相での手直し。own は選手ごとの直し（省略時は、型ごとの直し） */
export const samplePitchEdit = (form: PitchingFormType, phase: number, own?: FormFrame[]): Record<JointId, number[]> | null =>
  sampleFormEdit(form, Math.max(0, Math.min(1, phase)), PHASE_MS, pitcherMsAtPhase, own);

export function samplePitcherPose(
  form: PitchingFormType,
  phase: number,
  mods: CustomFormModifiers = {},
  /** フォームの手直し（省略時は保存されているもの、null = 手直しなし） */
  edit?: Record<JointId, number[]> | null,
): PitcherPose {
  const t = Math.max(0, Math.min(1, phase));
  const ed = edit === undefined ? samplePitchEdit(form, t) : edit;
  const v = sampleTrack(form, t);
  const vec = (i: number) => new THREE.Vector3(v[i], v[i + 1], v[i + 2]);

  // フォームエディタの微調整
  const liftW = Math.max(0, 1 - Math.abs(t - 0.22) / 0.16);
  const throwW = Math.max(0, 1 - Math.abs(t - 0.62) / 0.24);
  const legMod = mods.legLiftHeight !== undefined ? mods.legLiftHeight - 1 : mods.legLiftMod || 0;
  const sinkMod = mods.pelvisSinkDepth !== undefined ? 1 - mods.pelvisSinkDepth : mods.pelvisDropMod || 0;
  const armDeg = mods.armSlotOffsetDeg ?? mods.armSlotModDeg ?? 0;
  const tiltDeg = mods.torsoTiltOffsetDeg ?? mods.torsoTiltModDeg ?? 0;
  const zAxis = new THREE.Vector3(0, 0, 1);

  const pelvisPos = vec(0);
  pelvisPos.y += sinkMod * 0.25 * throwW;
  const pelvisQ = bodyQuat(v[3], vec(4));
  const chestQ = bodyQuat(v[7], vec(8));
  if (tiltDeg) chestQ.multiply(new THREE.Quaternion().setFromAxisAngle(zAxis, tiltDeg * DEG * throwW));
  if (ed) {
    // 腰を動かすと上半身はついて来る。足は、このあと同じ場所へ解き直すので地面から離れない
    const spine = pelvisQ.clone().invert().multiply(chestQ).multiply(editQuat(ed.torso));
    pelvisQ.multiply(editQuat(ed.waist));
    pelvisPos.add(new THREE.Vector3(ed.waist[3], ed.waist[4], ed.waist[5]).multiplyScalar(0.01));
    chestQ.copy(pelvisQ).multiply(spine);
  }

  // グラブ腕
  const gU = vec(17).normalize();
  const gV = vec(20).normalize();
  const elbowHint = new THREE.Vector3(0, 0, 1);
  const glove = limbQuat(gU, gV, elbowHint, 1);

  // 投球腕
  const bU = vec(11).normalize();
  const bV = vec(14).normalize();
  const together = v[39];
  if (together > 0.001) {
    // 両手が合わさっている間は、球をグラブの中へ寄せる
    const shoulder = new THREE.Vector3(...SHOULDER);
    const pocket = new THREE.Vector3(-SHOULDER[0], SHOULDER[1], SHOULDER[2])
      .addScaledVector(gU, UPPER_ARM)
      .addScaledVector(gV, FOREARM + 0.02)
      .add(new THREE.Vector3(0.04, 0, 0));
    const r = twoBone(pocket.sub(shoulder), UPPER_ARM, FOREARM, new THREE.Vector3(1, -1, -0.2));
    bU.lerp(r.upper, together).normalize();
    bV.lerp(r.lower, together).normalize();
  }
  if (armDeg) {
    const slot = new THREE.Quaternion().setFromAxisAngle(zAxis, armDeg * DEG * throwW);
    bU.applyQuaternion(slot);
    bV.applyQuaternion(slot);
  }
  const ball = limbQuat(bU, bV, elbowHint, 1);
  const scapula = (side: 1 | -1, dir: THREE.Vector3) =>
    new THREE.Vector3(SHOULDER[0] * side, SHOULDER[1], SHOULDER[2]).add(
      new THREE.Vector3(dir.x * 0.012, Math.max(0, dir.y) * 0.035, dir.z * 0.04),
    );

  const pivot = solveLeg(v, 23, 1, pelvisPos, pelvisQ, 0);
  const stride = solveLeg(v, 31, -1, pelvisPos, pelvisQ, legMod * 0.35 * liftW);

  if (ed) {
    ball.q.multiply(editQuat(ed.ballShoulder));
    glove.q.multiply(editQuat(ed.gloveShoulder));
    // 直した関節だけ、逆向きに折れないところで止める
    if (ed.ballElbow[0]) ball.flex = Math.min(0, ball.flex - ed.ballElbow[0] * DEG);
    if (ed.gloveElbow[0]) glove.flex = Math.min(0, glove.flex - ed.gloveElbow[0] * DEG);
    for (const [leg, knee, ankle] of [[pivot, ed.pivotKnee, ed.pivotAnkle], [stride, ed.strideKnee, ed.strideAnkle]] as const) {
      leg.hipQ.multiply(editQuat(knee));
      if (knee[3]) leg.knee = Math.max(0, leg.knee + knee[3] * DEG);
      leg.ankleQ.multiply(editQuat(ankle));
    }
  }

  const neck = ed && neckTilt(ed.neckBase);
  return {
    pelvisPos,
    pelvisQ,
    spineQ: pelvisQ.clone().invert().multiply(chestQ),
    ballShoulderQ: ball.q,
    ballElbow: ball.flex,
    gloveShoulderQ: glove.q,
    gloveElbow: glove.flex,
    pivotHipQ: pivot.hipQ,
    pivotKnee: pivot.knee,
    pivotAnkleQ: pivot.ankleQ,
    strideHipQ: stride.hipQ,
    strideKnee: stride.knee,
    strideAnkleQ: stride.ankleQ,
    ballWristQ: ed ? editQuat(ed.ballWrist) : new THREE.Quaternion(),
    gloveWristQ: ed ? editQuat(ed.gloveWrist) : new THREE.Quaternion(),
    headQ: ed ? editQuat(ed.neck) : new THREE.Quaternion(),
    neckQ: neck?.q ?? new THREE.Quaternion(),
    neckUp: neck?.up ?? 0,
    together,
    ballShoulderPos: scapula(1, bU),
    gloveShoulderPos: scapula(-1, gU),
    arch: v[40],
    chin: v[41],
    hasBall: t <= RELEASE_PHASE + 1e-4,
  };
}

/** 投球腕の肘と手の位置（リグ座標） */
export function throwingArmPoints(pose: PitcherPose): { elbow: THREE.Vector3; hand: THREE.Vector3 } {
  const chestQ = pose.pelvisQ.clone().multiply(pose.spineQ);
  const upperQ = chestQ.clone().multiply(pose.ballShoulderQ);
  const foreQ = upperQ
    .clone()
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), pose.ballElbow));
  const elbow = new THREE.Vector3(0, 0.09, 0)
    .applyQuaternion(pose.pelvisQ)
    .add(pose.pelvisPos)
    .add(pose.ballShoulderPos.clone().applyQuaternion(chestQ))
    .add(new THREE.Vector3(0, -UPPER_ARM, 0).applyQuaternion(upperQ));
  const hand = new THREE.Vector3(0, -FOREARM, 0).applyQuaternion(foreQ).add(elbow);
  return { elbow, hand };
}

// ---------------------------------------------------------------------------
// 投球計算に渡すリリース位置
// ---------------------------------------------------------------------------

/**
 * 投球の弾道計算に使う出発点（投手グループ座標、右投げ）。
 * フォームの描き直しで弾道が変わらないよう、作り直す前のリグが返していた値を固定している。
 * 画面に見える手の位置とは一致しない（見た目の球は match3d 側で手から出す）。
 */
const PHYSICS_RELEASE: Record<PitchingFormType, V3> = {
  OVERHAND_HIGH: [0.0945, 0.7365, 2.1383],
  OVERHAND_LOW: [0.1228, 0.6947, 2.1319],
  THREE_QUARTERS: [0.2411, 0.6214, 2.0904],
  SIDEARM: [0.5479, 0.7727, 1.848],
  SUBMARINE: [0.4212, -0.0835, 1.6579],
};

export function physicsReleaseLocal(form: PitchingFormType, throws: 'R' | 'L', out: THREE.Vector3): THREE.Vector3 {
  const [x, y, z] = PHYSICS_RELEASE[form];
  return out.set(throws === 'L' ? -x : x, y, z);
}

