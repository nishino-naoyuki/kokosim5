import { Rng } from './rng';
import type { Personality, Position } from './types';

/**
 * 部品の画像を重ねて作る顔の、部品の選び方。
 * 同じ顔の番号（faceSeed）と守備位置・性格からは、いつも同じ顔になる。
 */
export const FACE_OPTIONS = {
  outline: [
    'ほっそり卵形', 'ほっそり逆三角', 'ほっそり面長', 'ほおのこけた形', '小さく細い', '細長く平らなあご', '短く細いあご', '首の長いやせ形',
    '標準の卵形', '標準・少し角', 'ほお骨高め', '四角いあご', 'えら張り', '太く長いあご', '大きく角ばった顔', '筋肉質な太い首',
    '少しふっくら', '丸顔', 'ほおがふっくら', '横に広い丸顔', '軽い二重あご', '大きな二重あご', '下ぶくれ', '厚みのある大きな顔',
  ],
  eye: [
    '小さめ・アーモンド', '小さめ・丸', '小さめ・つり目', '小さめ・たれ目', '一重で細い', '切れ長', '糸目', '笑った目',
    '細い・目尻上がり', '細い・目尻下がり', '小さめ・黒目がち', '小さめ・二重',
    'りりしいアーモンド', '強いつり目', 'ゆるいつり目', '水平なまぶた', '三白眼', '見開いた目', 'くっきり二重', '奥二重',
    '目頭の深い形', '太いまぶた', 'まぶたが少しかぶる', 'ひし形',
    'なだらかな標準', 'ゆるいたれ目', '強いたれ目', '丸みのアーモンド', '丸みの二重', '丸みの一重', '半円のまぶた', '眠そうな目',
    'ふっくら下まぶた', 'まっすぐ下まぶた', '黒目がち', '目尻に線',
    '大きめ・アーモンド', '大きめ・丸', '大きめ・つり目', '大きめ・たれ目', '大きめ・二重', '大きめ・一重', '縦に大きい', '横に大きい',
    '大きな黒目', '小さめの黒目', '大きめ・太いまぶた', 'つやの多い目',
  ],
  eyeSize: ['小', '中', '大'],
  eyeGap: ['とても近い', '近い', '標準', '遠い', 'とても遠い'],
  eyeHeight: ['高い', '標準', '低い'],
  brow: ['標準', '太い直線', '剣のような眉', '細く上がる', '角のある山形', '弓形', '平らで短い', '下がり眉', '間が狭い', '薄い', 'ぼさぼさ', '外が細く長い'],
  browAngle: ['下げる', '少し下げる', '標準', '少し上げる', '上げる'],
  nose: ['標準', '高い鼻', '団子鼻', 'わし鼻', '小さく低い', '上向き', '横に広い', '縦に細長い'],
  mouth: ['真剣', '自然', 'ほほえみ', '不敵な笑み', 'への字', '厚いくちびる', '小さい', '横に大きい', '笑顔', '八重歯の笑顔', '少し開く', '食いしばり'],
  hair: ['五厘刈り', '三分刈り', '五分刈り', '角刈り', 'スポーツ刈り', '立てた短髪', '下ろした短髪', '斜めに流す', '横を刈り上げ', 'くせ毛', '硬い直毛', '真ん中分け'],
  skin: ['色白', '明るい', '標準1', '標準2', '健康的', '日焼け1', '日焼け2', 'こんがり'],
  hairColor: ['黒1', '黒2', 'こげ茶', '茶がかった黒', '青みの黒', '赤みの黒'],
  iris: ['黒', 'こげ茶', '青みの黒', '茶', '濃い灰', '明るい茶'],
  mark: ['なし', '目元のほくろ', '口元のほくろ', 'ほおのほくろ', 'そばかす', '鼻のばんそうこう', 'ほおのばんそうこう', 'ほおの傷'],
} as const;

export type FaceKey = keyof typeof FACE_OPTIONS;
export type FaceParts = Record<FaceKey, number>;
export const FACE_KEYS = Object.keys(FACE_OPTIONS) as FaceKey[];

/** 出やすさ（書いていないものは1）。いつも見せる顔なので、口を開けた顔や笑った目は少なめにする */
const WEIGHT: Partial<Record<FaceKey, Record<number, number>>> = {
  outline: { 8: 2, 9: 2, 10: 1.4, 11: 1.4, 16: 1.2, 19: 0.6, 20: 0.6, 21: 0.4, 22: 0.5, 23: 0.5 },
  eye: { 6: 0.3, 7: 0.2, 17: 0.4, 45: 0.5 },
  eyeSize: { 1: 2 },
  eyeGap: { 0: 0.4, 2: 2, 4: 0.4 },
  eyeHeight: { 1: 2 },
  browAngle: { 0: 0.5, 2: 2, 4: 0.5 },
  nose: { 0: 2, 1: 1.5, 3: 0.5, 6: 0.6 },
  // 食いしばりは、打つ瞬間の表情に使う
  mouth: { 0: 3, 1: 3, 2: 2, 5: 0.5, 8: 0.4, 9: 0.25, 10: 0.4, 11: 0 },
  hair: { 0: 1.5, 1: 2, 2: 2, 4: 2, 9: 0.6, 11: 0.4 },
  skin: { 0: 0.6, 7: 0.5 },
  mark: { 0: 14, 4: 0.7, 5: 0.5, 6: 0.5, 7: 0.4 },
};

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const SLIM = range(0, 7);
const STURDY = [11, 12, 13, 14, 15, ...range(16, 23)];

/** 守備位置と性格で、2倍出やすくする部品 */
const BY_POSITION: Partial<Record<Position, Partial<Record<FaceKey, number[]>>>> = {
  P: { outline: [...SLIM, 8, 9] },
  C: { outline: STURDY },
  '1B': { outline: STURDY },
  '2B': { outline: [...SLIM, 10] },
  SS: { outline: [...SLIM, 10] },
  CF: { outline: [...SLIM, 10] },
};
const BY_PERSONALITY: Partial<Record<Personality, Partial<Record<FaceKey, number[]>>>> = {
  HOTBLOODED: { brow: [1, 2, 10], eye: [13, 21, 38, 46], mouth: [4] },
  COMPETITIVE: { brow: [2, 4, 8], eye: [13, 14, 20, 38], mouth: [4] },
  COOL: { brow: [3, 11], eye: [4, 5, 8, 19], mouth: [0] },
  CRAFTSMAN: { brow: [0, 3], eye: [4, 5, 15, 19], mouth: [0] },
  MOODMAKER: { eye: [7, 30, 37], mouth: [2, 8, 9] },
  LEADER: { brow: [0, 2], eye: [12, 24], mouth: [1] },
  DILIGENT: { brow: [0], eye: [12, 24], mouth: [1] },
  MYPACE: { brow: [5, 7], eye: [25, 26, 31], mouth: [6] },
  SHY: { brow: [7, 9], eye: [25, 26, 39], mouth: [6] },
  GENIUS: { eye: [16, 22], mouth: [3] },
};

export interface FaceTraits {
  position?: Position;
  personality?: Personality;
}

/** 顔の番号から、部品の組み合わせを決める */
export function facePartsFromSeed(faceSeed: string, traits: FaceTraits = {}): FaceParts {
  const root = new Rng(`parts:${faceSeed}`);
  const favored = [traits.position && BY_POSITION[traits.position], traits.personality && BY_PERSONALITY[traits.personality]];
  const parts = {} as FaceParts;
  for (const key of FACE_KEYS) {
    parts[key] = root.fork(key).weighted(
      FACE_OPTIONS[key].map((_, i) => [i, (WEIGHT[key]?.[i] ?? 1) * (favored.some((f) => f && f[key]?.includes(i)) ? 2 : 1)] as const),
    );
  }
  return parts;
}
