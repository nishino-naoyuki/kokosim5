/**
 * 打撃フォームの型ごとのキーポーズと、そこから 96 コマの骨格を作る計算。
 * 参考動画を目で見て分類・再現したもので、実測値ではない。
 *
 * 座標（右打者のローカル系）: +X = 投手側, +Y = 上, +Z = ホームベース側（構えで胸が向く方向）
 * 角度: yaw 0 = +Z を向く, 90 = 投手を向く
 * コマの割り当て（0 構え / 41 投球動作の終わり / 51 リリース / 60 踏み込み / 79.5 インパクト / 95 振り終わり）は
 * match3d.ts の進め方と合わせてあるので、どの型でも変えない。
 */
import * as THREE from 'three';
import type { BattingFormId } from '../core/battingForm';
import { makeTrack, onBattingEditsChange, sampleBattingEdit, sampleTrack, type BattingEditValues, type BattingFormFrame, type MotionTrack } from './battingFormEdit';
import { neckTilt } from './neckTilt';

export type V3 = [number, number, number];

/** 骨の長さ（m）。batterRig.ts のメッシュと走塁フォームの寸法に合わせる */
const LEN = { thigh: 0.43, shin: 0.43, upperArm: 0.275, foreArm: 0.255, bat: 0.8 };
const HIP_HALF = 0.095;
const SHOULDER_HALF = 0.17;
export const BATTING_FRAMES = 96;
export const IMPACT_FRAME = 79.5;

export interface BattingKey {
  f: number;
  name: string;
  /** 骨盤の中心 */
  P: V3;
  /** 骨盤・胸の向き（度） */
  pel: number;
  chest: number;
  /** 背骨の傾き [X, Z] */
  lean: [number, number];
  /** 足 [母趾球 X, 高さ, 母趾球 Z, つま先 yaw, 踵上げ角] */
  front: number[];
  rear: number[];
  /** 両手の位置（胸の座標系: 投手側の肩方向, 上, 胸の前） */
  grip: V3;
  /** バットの向き [方位, 仰角]。360 = ベース側, 450 = 投手側 */
  bat: [number, number];
  /** 顔 [yaw, 下向き角] */
  head: [number, number];
  /** 肘を張り出す向き（胸の座標系） */
  elL: V3;
  elR: V3;
  /** 膝を外へ開く角度 [前, 後]（度） */
  knee: [number, number];
}
type KeyPart = Partial<BattingKey> & { f: number };

const STANCE: BattingKey = {
  f: 0, name: '構え', P: [-0.07, 0.865, -0.05], pel: -4, chest: -10, lean: [-0.02, 0.2],
  front: [0.17, 0, 0.12, 12, 0], rear: [-0.31, 0, 0.12, 0, 0],
  grip: [-0.2, 0.03, 0.25], bat: [140, 58], head: [72, 4], elL: [0.1, -1, 0.2], elR: [-0.6, -1, -0.2], knee: [0, 0],
};
const LAND: KeyPart = {
  f: 52, name: '前足着地・割れ', P: [-0.045, 0.768, -0.06], pel: -4, chest: -25, lean: [-0.1, 0.2],
  front: [0.49, 0, 0.13, 32, 4], rear: [-0.31, 0, 0.12, 4, 4],
  grip: [-0.255, 0.05, 0.215], bat: [160, 46], head: [80, 8], elL: [0.1, -1, 0.2], elR: [-0.8, -0.9, -0.2], knee: [0, 0],
};
/** 着地から振り終わりまで。足の位置以外は、どの型でもほぼ同じ */
const SWING: KeyPart[] = [
  { f: 60, name: '腰が先に回る', P: [-0.015, 0.762, -0.055], pel: 18, chest: -14, lean: [-0.13, 0.2],
    front: [0.49, 0, 0.13, 34, 0], rear: [-0.305, 0, 0.12, 16, 14],
    grip: [-0.23, -0.01, 0.225], bat: [178, 38], head: [78, 12], elL: [0.2, -1, 0.1], elR: [-0.5, -1, 0] },
  { f: 68, name: '振り出し（肘を畳む）', P: [0.015, 0.768, -0.05], pel: 45, chest: 10, lean: [-0.17, 0.2],
    front: [0.49, 0, 0.13, 36, 0], rear: [-0.285, 0, 0.12, 36, 28],
    grip: [-0.15, -0.13, 0.25], bat: [222, 18], head: [70, 18], elL: [0.3, -1, 0], elR: [-0.3, -1, 0.1] },
  { f: 74, name: 'ヘッドを残して手が前へ', P: [0.035, 0.79, -0.045], pel: 66, chest: 36, lean: [-0.21, 0.19],
    front: [0.49, 0, 0.13, 38, 0], rear: [-0.26, 0, 0.115, 54, 38],
    grip: [-0.06, -0.22, 0.31], bat: [284, -6], head: [60, 23], elL: [0.4, -1, 0], elR: [-0.2, -1, 0.1] },
  { f: 79.5, name: 'インパクト', P: [0.045, 0.828, -0.04], pel: 82, chest: 60, lean: [-0.25, 0.18],
    front: [0.49, 0, 0.13, 40, 0], rear: [-0.23, 0, 0.11, 70, 50],
    grip: [0.02, -0.26, 0.37], bat: [354, -18], head: [50, 27], elL: [0.5, -0.8, 0], elR: [-0.2, -1, 0] },
  { f: 83, name: '両腕を伸ばす', P: [0.045, 0.848, -0.035], pel: 89, chest: 78, lean: [-0.27, 0.15],
    front: [0.49, 0, 0.13, 42, 0], rear: [-0.21, 0, 0.1, 76, 56],
    grip: [0.05, -0.16, 0.395], bat: [425, -4], head: [52, 24], elL: [0.6, -0.8, 0], elR: [-0.2, -1, 0] },
  { f: 87, name: 'フォロースルー', P: [0.05, 0.858, -0.03], pel: 94, chest: 94, lean: [-0.28, 0.1],
    front: [0.49, 0, 0.13, 45, 0], rear: [-0.195, 0, 0.09, 80, 61],
    grip: [0.12, 0.05, 0.37], bat: [495, 30], head: [62, 14], elL: [0.9, -0.6, 0.1], elR: [-0.1, -1, 0.3] },
  { f: 91, name: '振り抜き', P: [0.055, 0.86, -0.03], pel: 97, chest: 109, lean: [-0.27, 0.07],
    front: [0.49, 0, 0.13, 47, 0], rear: [-0.185, 0, 0.085, 83, 65],
    grip: [0.18, 0.16, 0.28], bat: [560, 22], head: [74, 6], elL: [1, -0.3, 0.2], elR: [0, -1, 0.5] },
  { f: 95, name: 'フィニッシュ', P: [0.06, 0.86, -0.03], pel: 99, chest: 117, lean: [-0.25, 0.05],
    front: [0.49, 0, 0.13, 48, 0], rear: [-0.18, 0, 0.08, 85, 67],
    grip: [0.21, 0.22, 0.19], bat: [622, -30], head: [80, 2], elL: [1, -0.1, 0.3], elR: [0, -1, 0.6] },
];

interface SwingStyle {
  /** 前足を着く位置（X） */
  land?: number;
  /** 後ろ足の位置（X） */
  rear?: number;
  /** 腰を落とす量 */
  low?: number;
  /** 後ろに体重を残して反る量 */
  back?: number;
  /** 振り終わりに体を回し切る量（度） */
  turn?: number;
  /** 振り終わりの手の高さ */
  high?: number;
}
/** 構えから着地までのキーに、共通の振りをつなぐ。書いていない項目は直前のキーを引き継ぐ */
function build(load: KeyPart[], style: SwingStyle = {}): BattingKey[] {
  const { land = 0.49, rear = -0.31, low = 0, back = 0, high = 0, turn = 0 } = style;
  const dF = land - 0.49;
  const dR = rear + 0.31;
  const shared = (load.some((k) => k.f === LAND.f) ? SWING : [LAND, ...SWING]).map((k): KeyPart => {
    const u = Math.max(0, Math.min(1, (k.f - 74) / 13));
    const end = Math.max(0, (k.f - 83) / 12);
    return {
      ...k,
      P: [k.P![0] + (dF + dR) / 2 - back * u * 0.5, k.P![1] - low, k.P![2]],
      chest: k.chest! + turn * end,
      lean: [k.lean![0] - back * u, k.lean![1]],
      front: [k.front![0] + dF, ...k.front!.slice(1)],
      rear: [k.rear![0] + dR, ...k.rear!.slice(1)],
      grip: [k.grip![0], k.grip![1] + high * end, k.grip![2]],
      knee: [0, 0],
    };
  });
  const out: BattingKey[] = [];
  let prev = STANCE;
  for (const k of [...load, ...shared]) {
    prev = { ...prev, ...k };
    out.push(prev);
  }
  return out;
}

export const BATTING_KEYS: Record<BattingFormId, BattingKey[]> = {
  // 軽く足を上げて踏み出す
  STANDARD: build([
    { f: 0 },
    { f: 3.3, bat: [146, 60], P: [-0.08, 0.862, -0.05] },
    { f: 14, name: '軸足へ荷重', P: [-0.12, 0.855, -0.055], pel: -9, chest: -15, front: [0.1, 0.04, 0.13, 8, 22], grip: [-0.21, 0.035, 0.245], bat: [143, 57], head: [75, 4] },
    { f: 28, name: '前足を上げる', P: [-0.15, 0.855, -0.055], pel: -14, chest: -20, lean: [0, 0.19], front: [0.04, 0.19, 0.15, 4, 24], grip: [-0.225, 0.04, 0.24], bat: [148, 56], head: [78, 4] },
    { f: 41, name: 'トップへ引きながら踏み出す', P: [-0.12, 0.835, -0.06], pel: -14, chest: -24, lean: [-0.03, 0.2], front: [0.22, 0.1, 0.15, 12, 14], grip: [-0.245, 0.05, 0.225], bat: [154, 52], head: [80, 5], elR: [-0.8, -0.9, -0.2] },
  ]),
  // 膝を腰の高さまで引き上げ、軸足一本で立ってから大きく踏み込む
  HIGH_LEG: build([
    { f: 0, P: [-0.07, 0.885, -0.05], front: [0.11, 0, 0.12, 14, 0], rear: [-0.27, 0, 0.12, 0, 0], grip: [-0.2, 0.06, 0.24], bat: [135, 72] },
    { f: 3.3, bat: [146, 66] },
    { f: 13, name: '軸足へ荷重', P: [-0.14, 0.88, -0.055], pel: -12, chest: -16, front: [0.02, 0.13, 0.15, 4, 30], bat: [142, 68], head: [75, 4] },
    { f: 26, name: '膝を腰まで上げる', P: [-0.18, 0.89, -0.06], pel: -24, chest: -28, lean: [0.02, 0.17], front: [-0.06, 0.45, 0.2, -4, 28], grip: [-0.225, 0.07, 0.23], bat: [148, 62], head: [80, 4] },
    { f: 34, name: '一本足で待つ', P: [-0.165, 0.885, -0.06], pel: -24, chest: -30, front: [-0.02, 0.43, 0.2, 0, 26], grip: [-0.24, 0.07, 0.225], bat: [152, 58] },
    { f: 44, name: '大きく踏み出す', P: [-0.09, 0.835, -0.06], pel: -14, chest: -28, lean: [-0.05, 0.2], front: [0.26, 0.17, 0.15, 14, 12], grip: [-0.255, 0.07, 0.215], bat: [157, 50], elR: [-0.8, -0.9, -0.2] },
  ], { land: 0.52, rear: -0.27, back: 0.04, high: 0.05, turn: 14 }),
  // 足をほとんど上げず、つま先を軽く着いてから踏む
  TOE_TAP: build([
    { f: 0, P: [-0.06, 0.8, -0.06], front: [0.3, 0, 0.12, 16, 0], rear: [-0.36, 0, 0.12, 0, 0], grip: [-0.225, 0.09, 0.22], bat: [150, 64], elR: [-0.9, -0.7, -0.2] },
    { f: 3.3, bat: [156, 58], P: [-0.07, 0.797, -0.06] },
    { f: 14, name: '軸足へ荷重', P: [-0.1, 0.795, -0.06], pel: -9, chest: -17, front: [0.28, 0, 0.13, 8, 24], head: [76, 4] },
    { f: 28, name: 'つま先を軽く着く', P: [-0.13, 0.795, -0.06], pel: -18, chest: -26, front: [0.22, 0.005, 0.14, -8, 48], grip: [-0.245, 0.1, 0.21], bat: [156, 58], head: [80, 4] },
    { f: 41, name: '踵を踏みにいく', P: [-0.1, 0.79, -0.06], pel: -12, chest: -28, front: [0.32, 0.015, 0.135, 12, 26], grip: [-0.255, 0.09, 0.21], bat: [160, 52] },
  ], { land: 0.45, rear: -0.36, back: 0.05, high: 0.04 }),
  // バットを肩に寝かせ、前足を軸足へ引き寄せてから地面を滑らせる
  SLIDE_STEP: build([
    { f: 0, P: [-0.08, 0.89, -0.04], lean: [-0.01, 0.13], front: [0.12, 0, 0.12, 14, 0], rear: [-0.3, 0, 0.12, 0, 0], grip: [-0.21, 0, 0.23], bat: [152, 24] },
    { f: 3.3, bat: [156, 29] },
    { f: 14, name: '前足を引き寄せる', P: [-0.13, 0.885, -0.045], pel: -10, chest: -14, front: [0, 0.012, 0.13, 6, 22], bat: [152, 26], head: [75, 4] },
    { f: 27, name: '軸足にそろえる', P: [-0.17, 0.875, -0.05], pel: -18, chest: -22, lean: [0.01, 0.15], front: [-0.1, 0.008, 0.14, -4, 40], grip: [-0.21, 0, 0.24], bat: [154, 32], head: [79, 4] },
    { f: 41, name: '地面すれすれに踏み出す', P: [-0.12, 0.835, -0.055], pel: -14, chest: -24, lean: [-0.03, 0.18], front: [0.2, 0.025, 0.14, 12, 14], grip: [-0.245, 0.03, 0.225], bat: [158, 40], elR: [-0.8, -0.9, -0.2] },
  ], { land: 0.47, rear: -0.3, turn: -6 }),
  // 前足をベースから離して構え、踏み込みながら閉じる
  OPEN: build([
    { f: 0, P: [-0.08, 0.86, -0.07], pel: 24, chest: 8, front: [0.17, 0, -0.1, 42, 0], rear: [-0.3, 0, 0.12, 4, 0], grip: [-0.2, 0.09, 0.25], bat: [132, 74], head: [66, 3] },
    { f: 3.3, bat: [146, 68], P: [-0.09, 0.855, -0.07] },
    { f: 14, name: '軸足へ荷重', P: [-0.13, 0.855, -0.065], pel: 12, chest: -2, front: [0.1, 0.07, -0.02, 28, 26], bat: [140, 70], head: [71, 4] },
    { f: 28, name: '前足を閉じながら上げる', P: [-0.16, 0.86, -0.06], pel: -14, chest: -20, lean: [0, 0.19], front: [0.01, 0.27, 0.13, 4, 26], rear: [-0.3, 0, 0.12, 0, 0], grip: [-0.225, 0.08, 0.235], bat: [148, 62], head: [78, 4] },
    { f: 41, name: 'ベース寄りへ踏み込む', P: [-0.12, 0.835, -0.06], pel: -15, chest: -25, lean: [-0.03, 0.2], front: [0.2, 0.13, 0.17, 10, 14], grip: [-0.245, 0.07, 0.225], bat: [155, 55], head: [80, 5], elR: [-0.8, -0.9, -0.2] },
  ], { rear: -0.3 }),

  // ---- 特殊フォーム ----
  // 膝を胸の近くまで抱え、軸足一本で長く静止する
  FLAMINGO: build([
    { f: 0, P: [-0.07, 0.895, -0.05], lean: [-0.01, 0.14], front: [0.06, 0, 0.12, 14, 0], rear: [-0.22, 0, 0.12, 0, 0], grip: [-0.15, 0.12, 0.22], bat: [125, 76] },
    { f: 3.3, bat: [140, 72] },
    { f: 11, name: '足を引き上げる', P: [-0.14, 0.895, -0.05], pel: -16, chest: -16, front: [-0.05, 0.3, 0.18, 0, 26], bat: [138, 72], head: [76, 4] },
    { f: 20, name: '一本足', P: [-0.17, 0.91, -0.055], pel: -30, chest: -26, lean: [0.03, 0.14], front: [-0.1, 0.6, 0.24, -8, 22], grip: [-0.18, 0.13, 0.22], bat: [142, 70], head: [80, 4] },
    { f: 38, name: '一本足で静止', P: [-0.165, 0.905, -0.055], pel: -32, chest: -30, front: [-0.09, 0.59, 0.24, -8, 22], grip: [-0.21, 0.11, 0.225], bat: [148, 64] },
    { f: 46, name: '踏み出す', P: [-0.07, 0.85, -0.06], pel: -16, chest: -28, lean: [-0.05, 0.19], front: [0.24, 0.2, 0.16, 10, 12], grip: [-0.25, 0.08, 0.215], bat: [156, 52] },
  ], { land: 0.52, rear: -0.22, turn: 14, back: 0.05, high: 0.04 }),
  // 体の正面にバットを立て、力を抜いて構える
  PRIEST: build([
    { f: 0, P: [-0.07, 0.895, -0.04], pel: 6, chest: 6, lean: [-0.02, 0.03], front: [0.1, 0, 0.1, 22, 0], rear: [-0.26, 0, 0.12, 0, 0], grip: [-0.02, -0.13, 0.42], bat: [120, 82], head: [70, 2], elL: [0.5, -1, 0], elR: [-0.5, -1, 0] },
    { f: 3.3, bat: [60, 80], P: [-0.075, 0.893, -0.04] },
    { f: 16, name: '構えのまま待つ', P: [-0.1, 0.89, -0.04], pel: 0, chest: 0, front: [0.08, 0.02, 0.11, 16, 20], grip: [-0.05, -0.1, 0.41], bat: [120, 78], head: [74, 3] },
    { f: 30, name: 'ゆっくり引く', P: [-0.15, 0.875, -0.05], pel: -14, chest: -18, lean: [0, 0.12], front: [0.02, 0.12, 0.14, 4, 26], grip: [-0.17, -0.01, 0.31], bat: [145, 66], head: [79, 4], elR: [-0.7, -1, -0.1] },
    { f: 42, name: '踏み出す', P: [-0.1, 0.835, -0.055], pel: -14, chest: -25, lean: [-0.04, 0.18], front: [0.22, 0.08, 0.14, 12, 14], grip: [-0.245, 0.04, 0.23], bat: [157, 52], elL: [0.1, -1, 0.2], elR: [-0.8, -0.9, -0.2] },
  ], { rear: -0.26, land: 0.51, back: 0.05 }),
  // 投手に正対し、手を腰の高さに下げて構える
  FACING: build([
    { f: 0, P: [-0.1, 0.85, -0.04], pel: 62, chest: 56, lean: [0.1, 0.06], front: [0.04, 0, -0.24, 78, 0], rear: [-0.24, 0, 0.1, 36, 0], grip: [-0.17, -0.2, 0.27], bat: [205, 62], head: [86, 4], elL: [0.4, -1, 0], elR: [-0.6, -1, -0.2] },
    { f: 3.3, bat: [215, 54], P: [-0.105, 0.842, -0.04] },
    { f: 15, name: '正対したまま待つ', P: [-0.12, 0.845, -0.045], pel: 54, chest: 46, front: [0.03, 0.03, -0.2, 70, 20], grip: [-0.18, -0.16, 0.27], bat: [200, 62] },
    { f: 30, name: '体を閉じながら引く', P: [-0.15, 0.85, -0.055], pel: 4, chest: -8, lean: [0, 0.16], front: [0.02, 0.2, 0.06, 20, 26], rear: [-0.28, 0, 0.12, 8, 0], grip: [-0.22, 0.01, 0.24], bat: [165, 58], head: [80, 4], elL: [0.1, -1, 0.2] },
    { f: 42, name: '踏み出す', P: [-0.1, 0.83, -0.06], pel: -12, chest: -24, lean: [-0.04, 0.2], front: [0.24, 0.1, 0.14, 14, 14], rear: [-0.3, 0, 0.12, 0, 0], grip: [-0.25, 0.05, 0.22], bat: [157, 51], elR: [-0.8, -0.9, -0.2] },
  ], { rear: -0.3 }),
  // 膝を外へ大きく割り、腰を落として構える
  WIDE_KNEES: build([
    { f: 0, P: [-0.06, 0.66, -0.06], pel: 24, chest: 16, lean: [0, 0.16], front: [0.26, 0, 0.0, 62, 0], rear: [-0.36, 0, 0.12, -38, 0], grip: [-0.1, -0.02, 0.33], bat: [130, 72], head: [66, 2], elL: [0.7, -0.8, 0], elR: [-0.8, -0.8, 0], knee: [12, 18] },
    { f: 3.3, P: [-0.06, 0.625, -0.06], bat: [150, 64], knee: [16, 22] },
    { f: 9, P: [-0.07, 0.66, -0.06], bat: [130, 72], knee: [12, 18] },
    { f: 15, name: '腰を揺らす', P: [-0.08, 0.63, -0.06], bat: [148, 66], knee: [14, 20] },
    { f: 29, name: '足を寄せて立つ', P: [-0.15, 0.8, -0.06], pel: -8, chest: -14, lean: [0, 0.18], front: [0.08, 0.1, 0.1, 14, 24], rear: [-0.33, 0, 0.12, -6, 0], grip: [-0.21, 0.04, 0.25], bat: [148, 58], head: [78, 4], elL: [0.1, -1, 0.2], elR: [-0.7, -1, -0.2], knee: [0, 0] },
    { f: 42, name: '踏み出す', P: [-0.1, 0.82, -0.06], pel: -13, chest: -24, lean: [-0.04, 0.2], front: [0.25, 0.08, 0.14, 14, 14], rear: [-0.31, 0, 0.12, 0, 0], grip: [-0.25, 0.05, 0.22], bat: [157, 51], elR: [-0.8, -0.9, -0.2] },
  ]),
  // 両手を頭上に掲げ、バットの先を投手へ向ける
  SKY_POINT: build([
    { f: 0, P: [-0.06, 0.875, -0.05], pel: 0, chest: -4, lean: [-0.02, 0.12], front: [0.18, 0, 0.1, 20, 0], rear: [-0.3, 0, 0.12, -4, 0], grip: [-0.05, 0.4, 0.13], bat: [78, 14], head: [74, 2], elL: [0.7, 0.1, 0.9], elR: [-1, 0.1, 0.2] },
    { f: 3.3, bat: [84, 6], P: [-0.07, 0.868, -0.05] },
    { f: 14, name: '頭上に掲げたまま引く', P: [-0.12, 0.865, -0.055], pel: -8, chest: -12, front: [0.12, 0.03, 0.12, 10, 24], grip: [-0.08, 0.38, 0.14], bat: [92, 26], head: [77, 3] },
    { f: 28, name: 'バットを起こす', P: [-0.15, 0.86, -0.055], pel: -16, chest: -22, lean: [0, 0.17], front: [0.04, 0.2, 0.15, 2, 26], grip: [-0.19, 0.22, 0.19], bat: [128, 60], head: [79, 4], elL: [0.3, -0.7, 0.5], elR: [-1, -0.4, -0.1] },
    { f: 42, name: '踏み出す', P: [-0.11, 0.83, -0.06], pel: -14, chest: -26, lean: [-0.04, 0.2], front: [0.23, 0.1, 0.15, 12, 14], grip: [-0.25, 0.09, 0.215], bat: [156, 54], elL: [0.1, -1, 0.2], elR: [-0.8, -0.8, -0.2] },
  ]),
  // 一度バットを後ろへ下ろし、斧のように担ぎ上げてから振る
  AXE: build([
    { f: 0, P: [-0.06, 0.86, -0.05], front: [0.2, 0, 0.12, 14, 0], rear: [-0.33, 0, 0.12, 0, 0], grip: [-0.18, 0.09, 0.25], bat: [135, 72] },
    { f: 3.3, bat: [150, 66] },
    { f: 13, name: 'バットを下ろし始める', P: [-0.1, 0.835, -0.05], pel: -10, chest: -18, front: [0.17, 0, 0.12, 12, 14], grip: [-0.24, -0.1, 0.24], bat: [205, 48], head: [76, 4], elR: [-0.5, -1, -0.3] },
    { f: 23, name: '後ろの膝まで下げる', P: [-0.14, 0.8, -0.05], pel: -16, chest: -28, lean: [0.02, 0.24], front: [0.12, 0.03, 0.13, 6, 26], grip: [-0.17, -0.34, 0.26], bat: [262, -34], head: [80, 5], elL: [0.4, -1, 0.3], elR: [-0.5, -0.6, -0.8] },
    { f: 36, name: '担ぎ上げる', P: [-0.15, 0.85, -0.055], pel: -18, chest: -28, lean: [0, 0.19], front: [0.06, 0.2, 0.15, 4, 24], grip: [-0.26, 0.05, 0.21], bat: [200, 34], elL: [0.1, -1, 0.2], elR: [-0.9, -0.7, -0.3] },
    { f: 45, name: '高く構え直す', P: [-0.1, 0.83, -0.06], pel: -12, chest: -27, lean: [-0.05, 0.2], front: [0.28, 0.1, 0.14, 16, 12], grip: [-0.245, 0.13, 0.2], bat: [160, 62], elR: [-0.9, -0.7, -0.2] },
  ], { rear: -0.33, high: 0.04 }),
  // 腕も膝も力を抜き、バットを大きくゆらゆらさせる
  NOODLE: build([
    { f: 0, P: [-0.04, 0.85, -0.04], pel: 8, chest: 10, lean: [0.03, 0.1], front: [0.14, 0, 0.1, 24, 0], rear: [-0.28, 0, 0.12, 0, 0], grip: [-0.05, -0.25, 0.36], bat: [100, 60], head: [68, 3], elL: [0.8, -0.8, 0], elR: [-0.8, -0.8, 0] },
    { f: 3.3, P: [-0.1, 0.835, -0.05], lean: [-0.05, 0.12], bat: [190, 48], grip: [-0.08, -0.23, 0.36] },
    { f: 9, P: [-0.05, 0.85, -0.04], lean: [0.04, 0.1], bat: [90, 58], grip: [-0.02, -0.27, 0.36] },
    { f: 16, name: 'ゆらゆらさせる', P: [-0.12, 0.835, -0.05], pel: 0, chest: 0, lean: [-0.05, 0.14], bat: [205, 44], grip: [-0.1, -0.2, 0.35], head: [74, 4] },
    { f: 23, P: [-0.09, 0.85, -0.05], lean: [0.02, 0.13], front: [0.11, 0.02, 0.11, 18, 18], bat: [118, 62], grip: [-0.09, -0.15, 0.33] },
    { f: 33, name: 'すっと引く', P: [-0.15, 0.85, -0.055], pel: -14, chest: -20, lean: [0, 0.18], front: [0.03, 0.16, 0.14, 4, 26], bat: [155, 56], grip: [-0.22, 0.02, 0.25], head: [79, 4], elL: [0.1, -1, 0.2], elR: [-0.7, -1, -0.2] },
    { f: 43, name: '踏み出す', P: [-0.1, 0.83, -0.06], pel: -13, chest: -25, lean: [-0.04, 0.2], front: [0.25, 0.09, 0.14, 14, 14], grip: [-0.25, 0.05, 0.22], bat: [158, 50], elR: [-0.8, -0.9, -0.2] },
  ], { rear: -0.28 }),
  // 深くしゃがみ、ベースの上へ上体をかぶせる
  CROUCH: build([
    { f: 0, P: [-0.08, 0.63, -0.2], pel: -2, chest: -6, lean: [0.02, 0.95], front: [0.24, 0, 0.1, 22, 0], rear: [-0.36, 0, 0.1, -10, 0], grip: [-0.13, 0.08, 0.24], bat: [172, 72], head: [82, -4], elL: [0.6, -0.8, 0.2], elR: [-1, -0.4, -0.1] },
    { f: 3.3, P: [-0.085, 0.61, -0.2], bat: [160, 64] },
    { f: 16, name: 'かがんだまま待つ', P: [-0.12, 0.64, -0.19], pel: -8, chest: -12, lean: [0.02, 0.88], front: [0.22, 0, 0.1, 14, 20], bat: [170, 70] },
    { f: 30, name: '起き上がりながら足を引く', P: [-0.14, 0.72, -0.13], pel: -14, chest: -20, lean: [0, 0.55], front: [0.12, 0.09, 0.13, 6, 26], rear: [-0.35, 0, 0.12, -4, 0], grip: [-0.2, 0.07, 0.235], bat: [160, 60], elR: [-0.9, -0.6, -0.2] },
    { f: 42, name: '踏み出す', P: [-0.1, 0.785, -0.08], pel: -14, chest: -25, lean: [-0.04, 0.3], front: [0.27, 0.07, 0.14, 14, 14], rear: [-0.35, 0, 0.12, 0, 0], grip: [-0.25, 0.06, 0.22], bat: [159, 52], elL: [0.1, -1, 0.2], elR: [-0.8, -0.9, -0.2], head: [80, 2] },
  ], { rear: -0.35, land: 0.45 }),
  // 後ろの膝を地面につけて待ち、立ち上がって振る
  KNEELING: build([
    { f: 0, P: [-0.12, 0.475, -0.06], pel: 6, chest: 2, lean: [-0.02, 0.12], front: [0.2, 0, 0.16, 40, 0], rear: [-0.27, 0, -0.42, 8, 82], grip: [-0.18, 0.07, 0.25], bat: [145, 68], head: [74, -3] },
    { f: 3.3, bat: [158, 60] },
    { f: 15, name: '膝をついて待つ', P: [-0.12, 0.475, -0.06], pel: 0, chest: -4, bat: [146, 66] },
    { f: 24, name: '立ち上がる', P: [-0.11, 0.64, -0.07], pel: -4, chest: -10, lean: [0, 0.3], front: [0.18, 0, 0.14, 26, 0], rear: [-0.33, 0.05, -0.1, 4, 50], bat: [150, 62], head: [77, 0] },
    { f: 33, name: '軸足で立つ', P: [-0.14, 0.81, -0.06], pel: -12, chest: -19, lean: [0, 0.22], front: [0.1, 0.09, 0.14, 8, 24], rear: [-0.31, 0, 0.12, 0, 0], grip: [-0.225, 0.06, 0.235], bat: [153, 57], head: [79, 3] },
    { f: 43, name: '踏み出す', P: [-0.1, 0.825, -0.06], pel: -13, chest: -25, lean: [-0.04, 0.2], front: [0.26, 0.08, 0.14, 14, 14], grip: [-0.25, 0.05, 0.22], bat: [158, 50], elR: [-0.8, -0.9, -0.2] },
  ]),
  // 頭の上でバットを一回りさせてから構える
  WHIRL: build([
    { f: 0, P: [-0.07, 0.87, -0.05], front: [0.14, 0, 0.1, 20, 0], rear: [-0.3, 0, 0.12, 0, 0], grip: [-0.07, 0.2, 0.3], bat: [-230, 46], head: [70, 2], elL: [0.8, -0.7, 0.2], elR: [-0.8, -0.7, 0.2] },
    { f: 3.3, bat: [-196, 42] },
    { f: 10, name: '頭上で回す', P: [-0.09, 0.865, -0.05], grip: [-0.05, 0.27, 0.28], bat: [-100, 38] },
    { f: 20, P: [-0.12, 0.865, -0.055], pel: -8, chest: -12, front: [0.12, 0.02, 0.12, 12, 22], grip: [-0.07, 0.29, 0.26], bat: [50, 40], head: [76, 3] },
    { f: 31, name: '肩へ収める', P: [-0.15, 0.86, -0.055], pel: -16, chest: -22, lean: [0, 0.19], front: [0.02, 0.22, 0.15, 2, 26], grip: [-0.215, 0.07, 0.24], bat: [146, 58], head: [79, 4], elL: [0.1, -1, 0.2], elR: [-0.7, -1, -0.2] },
    { f: 42, name: '踏み出す', P: [-0.1, 0.83, -0.06], pel: -13, chest: -25, lean: [-0.04, 0.2], front: [0.24, 0.1, 0.15, 13, 14], grip: [-0.25, 0.05, 0.22], bat: [157, 51], elR: [-0.8, -0.9, -0.2] },
  ], { rear: -0.3 }),
};

// ---- ベクトル ----
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
const nrm = (a: V3): V3 => mul(a, 1 / (len(a) || 1));
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const D = Math.PI / 180;
/** 軸 u のまわりに回す */
const spin = (v: V3, u: V3, rad: number): V3 =>
  add(add(mul(v, Math.cos(rad)), mul(cross(u, v), Math.sin(rad))), mul(u, dot(u, v) * (1 - Math.cos(rad))));

const FIELDS = ['P', 'pel', 'chest', 'lean', 'front', 'rear', 'grip', 'bat', 'head', 'elL', 'elR', 'knee'] as const;
const flatten = (k: BattingKey): number[] => FIELDS.flatMap((n) => k[n]);
type Params = Omit<BattingKey, 'f' | 'name'>;
function unflatten(v: number[]): Params {
  let o = 0;
  const out: Record<string, unknown> = {};
  for (const n of FIELDS) {
    const w = STANCE[n];
    if (typeof w === 'number') out[n] = v[o++];
    else out[n] = v.slice(o, (o += w.length));
  }
  return out as unknown as Params;
}

const tracks = new Map<BattingFormId, MotionTrack>();
function sampleKeys(form: BattingFormId, f: number): Params {
  let t = tracks.get(form);
  if (!t) tracks.set(form, (t = makeTrack(BATTING_KEYS[form].map((k) => k.f), BATTING_KEYS[form].map(flatten))));
  return unflatten(sampleTrack(t, f));
}

function basis(yawDeg: number, up: V3): { x: V3; y: V3; z: V3 } {
  const h: V3 = [Math.cos(yawDeg * D), 0, -Math.sin(yawDeg * D)];
  const x = nrm(sub(h, mul(up, dot(h, up))));
  return { x, y: up, z: cross(x, up) };
}
const toWorld = (b: { x: V3; y: V3; z: V3 }, v: V3): V3 => add(add(mul(b.x, v[0]), mul(b.y, v[1])), mul(b.z, v[2]));

function foot([bx, by, bz, yaw, pitch]: number[]): { h: V3; ankle: V3; toe: V3 } {
  const h: V3 = [Math.sin(yaw * D), 0, Math.cos(yaw * D)];
  const c = Math.cos(pitch * D);
  const s = Math.sin(pitch * D);
  const fwd: V3 = [h[0] * c, -s, h[2] * c];
  const n: V3 = [h[0] * s, c, h[2] * s];
  // かかとを上げたとき、つま先が地面へ沈まないように持ち上げる
  const ball: V3 = [bx, Math.max(by, 0.065 * s), bz];
  return { h, ankle: add(add(ball, mul(fwd, -0.13)), mul(n, 0.085)), toe: add(add(ball, mul(fwd, 0.06)), mul(n, 0.03)) };
}

export type BattingJoint =
  | 'pelvis' | 'neck' | 'head' | 'hip_L' | 'hip_R' | 'shoulder_L' | 'shoulder_R'
  | 'knee_L' | 'knee_R' | 'ankle_L' | 'ankle_R' | 'toe_L' | 'toe_R'
  | 'elbow_L' | 'elbow_R' | 'wrist_L' | 'wrist_R' | 'grip' | 'bat_tip';
export interface BattingFrame {
  joints: Record<BattingJoint, V3>;
  rot: { pelvis_open: number; chest_open: number; head_yaw: number; head_pitch: number };
  /** 骨の長さが足りず、手足を引き戻した所 */
  stretched: string[];
  /** 胸の座標軸（編集画面で手の動きを読み替える） */
  chest: { x: V3; y: V3; z: V3 };
}

/** 位相（コマ）f の骨格。edit を渡すと、その手直しを足す */
/** 骨盤から首の付け根まで（batterRig の胴の置き方と合わせる） */
const NECK_ROOT = 0.48;

export function solveBattingFrame(form: BattingFormId, f: number, edit: BattingEditValues | null = sampleBattingEdit(form, f)): BattingFrame {
  const p = sampleKeys(form, f);
  const e = edit;
  if (e) {
    p.P = [p.P[0] + e.waist[0] / 100, p.P[1] + e.waist[1] / 100, p.P[2] + e.waist[2] / 100];
    p.pel += e.waist[3];
    p.chest += e.torso[0];
    p.lean = [p.lean[0] + Math.tan(e.torso[1] * D), p.lean[1] + Math.tan(e.torso[2] * D)];
    p.head = [p.head[0] + e.neck[0], p.head[1] + e.neck[1]];
    p.grip = [p.grip[0] + e.hands[0] / 100, p.grip[1] + e.hands[1] / 100, p.grip[2] + e.hands[2] / 100];
    p.bat = [p.bat[0] + e.bat[0], p.bat[1] + e.bat[1]];
    for (const [key, v] of [['front', e.frontAnkle], ['rear', e.rearAnkle]] as const) {
      p[key] = p[key].map((n, i) => n + (i < 3 ? v[i] / 100 : v[i]));
      p[key][1] = Math.max(0, p[key][1]);
    }
  }
  const stretched: string[] = [];
  /** root→target を 2 本の骨で結ぶ中間の関節。swivel は root→target を軸にした回転（度） */
  const bend = (root: V3, target: V3, l1: number, l2: number, hint: V3, swivel: number, label: string): V3 => {
    const d = sub(target, root);
    let dl = len(d);
    if (dl > (l1 + l2) * 0.999) {
      if (dl > l1 + l2) stretched.push(label);
      dl = (l1 + l2) * 0.999;
    }
    const u = nrm(d);
    const a = (l1 * l1 - l2 * l2 + dl * dl) / (2 * dl);
    const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    const side = nrm(sub(hint, mul(u, dot(hint, u))));
    return add(add(root, mul(u, a)), mul(swivel ? spin(side, u, swivel * D) : side, h));
  };

  const up = nrm([p.lean[0], 1, p.lean[1]]);
  const pb = basis(p.pel, nrm([p.lean[0] * 0.4, 1, p.lean[1] * 0.4]));
  const cb = basis(p.chest, up);
  const P = p.P;
  // 首の付け根から頭まで。直しがあれば、付け根から傾ける
  let head = add(P, mul(up, 0.67));
  const tilt = e && neckTilt(e.neckBase);
  if (tilt) {
    const lean = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...up));
    const dir = new THREE.Vector3(0, 1, 0).applyQuaternion(tilt.q).applyQuaternion(lean);
    head = add(add(P, mul(up, NECK_ROOT)), mul(dir.toArray(), 0.67 - NECK_ROOT + tilt.up));
  }
  const sc = add(P, mul(up, 0.46));
  const hipL = add(P, add(mul(pb.x, HIP_HALF), [0, -0.03, 0]));
  const hipR = add(P, add(mul(pb.x, -HIP_HALF), [0, -0.03, 0]));
  const shL = add(sc, mul(cb.x, SHOULDER_HALF));
  const shR = add(sc, mul(cb.x, -SHOULDER_HALF));

  const fl = foot(p.front);
  const fr = foot(p.rear);
  const turn = (v: V3, deg: number): V3 => spin(v, [0, 1, 0], deg * D);
  // 膝は「つま先」と「骨盤の正面」の間へ曲がる（外へ開かせない＝ガニ股にしない）
  const kneeL = bend(hipL, fl.ankle, LEN.thigh, LEN.shin, turn(add(mul(fl.h, 0.65), mul(pb.z, 0.35)), p.knee[0]), e?.frontKnee[0] ?? 0, '前脚');
  const kneeR = bend(hipR, fr.ankle, LEN.thigh, LEN.shin, turn(add(mul(fr.h, 0.5), mul(pb.z, 0.5)), -p.knee[1]), e?.rearKnee[0] ?? 0, '後ろ脚');

  const [az, el] = p.bat;
  const dir: V3 = [Math.sin(az * D) * Math.cos(el * D), Math.sin(el * D), Math.cos(az * D) * Math.cos(el * D)];
  const grip = add(sc, toWorld(cb, p.grip));
  const wrR = add(grip, mul(dir, 0.042)); // 右手がヘッド寄り、左手がノブ寄り
  const wrL = add(grip, mul(dir, -0.038));
  return {
    joints: {
      pelvis: P, neck: add(P, mul(up, 0.53)), head,
      hip_L: hipL, hip_R: hipR, shoulder_L: shL, shoulder_R: shR,
      knee_L: kneeL, knee_R: kneeR, ankle_L: fl.ankle, ankle_R: fr.ankle, toe_L: fl.toe, toe_R: fr.toe,
      elbow_L: bend(shL, wrL, LEN.upperArm, LEN.foreArm, toWorld(cb, p.elL), e?.frontElbow[0] ?? 0, '前の腕'),
      elbow_R: bend(shR, wrR, LEN.upperArm, LEN.foreArm, toWorld(cb, p.elR), e?.rearElbow[0] ?? 0, '後ろの腕'),
      wrist_L: wrL, wrist_R: wrR, grip, bat_tip: add(grip, mul(dir, LEN.bat)),
    },
    rot: { pelvis_open: p.pel, chest_open: p.chest, head_yaw: p.head[0], head_pitch: p.head[1] },
    stretched,
    chest: cb,
  };
}

const frames = new Map<BattingFormId, BattingFrame[]>();
onBattingEditsChange(() => frames.clear());
const ownFrames = new WeakMap<BattingFormFrame[], BattingFrame[]>();
/** 型ごとの 96 コマ（手直し込み）。own は選手ごとの直し。一度作ったら使い回す */
export function battingFrames(form: BattingFormId, own?: BattingFormFrame[]): BattingFrame[] {
  let list = own ? ownFrames.get(own) : frames.get(form);
  if (!list) {
    list = Array.from({ length: BATTING_FRAMES }, (_, f) => solveBattingFrame(form, f, sampleBattingEdit(form, f, own)));
    if (own) ownFrames.set(own, list);
    else frames.set(form, list);
  }
  return list;
}
