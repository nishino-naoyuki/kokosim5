import { COACH_GIVEN_NAME_TEXT } from '../data/coachNames';
import type { GameDate } from './calendar';
import { FACE_OPTIONS } from './faceParts';
import { pickSurname, readingOf } from './names';
import { Rng } from './rng';
import type { PlayerName } from './types';

/**
 * 監督。どの高校にも1人いる（自校は、ゲームをしている人）。「マネージャー」は女子マネージャーのことなので、英語では coach と呼ぶ。
 * 相手校の監督の名前・顔・交代した年は、ゲームの種と学校から決まるので、保存データには持たない。
 * 決めごとは doc/coach_specification.md。
 */

/** 相手校の監督が、4月1日に交代する確率（平均で約33年に1度） */
export const COACH_CHANGE_RATE = 0.03;
/** 交代する日 */
export const COACH_CHANGE_DAY = { month: 4, day: 1 } as const;

/** 監督の代が変わる年度。4月1日から */
export const coachYearOf = (d: GameDate): number => (d.month >= COACH_CHANGE_DAY.month ? d.year : d.year - 1);

// ---------------------------------------------------------------------------
// 顔の部品
// ---------------------------------------------------------------------------
/** 輪郭・目・眉・鼻・口は選手と同じ絵を使い、髪・ひげ・しわ・眼鏡は監督だけのものを描く（render/coachPortrait.ts） */
export const COACH_OPTIONS = {
  hair: ['五厘刈り', '三分刈り', 'スポーツ刈り', '角刈り', '立てた短髪', '下ろした短髪', '横を刈り上げ', '七三分け', 'オールバック', '生え際が後退', '頭のてっぺんが薄い', '横だけ残る', 'スキンヘッド'],
  hairColor: ['黒', 'こげ茶', '横だけ白髪', '白髪まじり', 'グレー', '白'],
  wrinkle: ['なし', '目じり', 'ほうれい線', '目じりとほうれい線', '額と目じり', '額とほうれい線', '全体に深い'],
  beard: ['なし', 'そりあと', '無精ひげ', '口ひげ', 'あごひげ', '口ひげとあごひげ', '顔をおおうひげ'],
  glasses: ['なし', '黒ぶちの四角', '銀ぶちの四角', '銀ぶちの丸', '上だけのふち', '茶色の四角', '色つき'],
  outline: FACE_OPTIONS.outline,
  eye: FACE_OPTIONS.eye.slice(0, 36),
  brow: FACE_OPTIONS.brow,
  browAngle: FACE_OPTIONS.browAngle,
  nose: FACE_OPTIONS.nose,
  mouth: FACE_OPTIONS.mouth.slice(0, 11),
  skin: FACE_OPTIONS.skin,
  mark: ['なし', '目元のほくろ', '口元のほくろ', 'ほおのほくろ', 'ほおの傷'],
} as const satisfies Record<string, readonly string[]>;

export type CoachKey = keyof typeof COACH_OPTIONS;
export type CoachParts = Record<CoachKey, number>;
export const COACH_KEYS = Object.keys(COACH_OPTIONS) as CoachKey[];
export const COACH_LABELS: Readonly<Record<CoachKey, string>> = {
  hair: '髪型', hairColor: '髪の色', wrinkle: 'しわ', beard: 'ひげ', glasses: '眼鏡', outline: '輪郭', eye: '目', brow: '眉', browAngle: '眉の傾き', nose: '鼻', mouth: '口', skin: '肌の色', mark: 'ほくろ・傷',
};

type Weights = Partial<Record<CoachKey, Record<number, number>>>;
/** 出やすさ（書いていないものは1） */
const WEIGHT: Weights = {
  outline: { 4: 0.3, 7: 0.5, 8: 2, 9: 2, 10: 1.6, 11: 1.6, 12: 1.4, 16: 1.6, 20: 1.4, 21: 0.6 },
  eye: { 6: 0.5, 7: 0.5, 10: 0.5, 16: 0.5, 17: 0.1, 34: 0.3 },
  browAngle: { 0: 0.5, 2: 2, 4: 0.6 },
  nose: { 4: 0.4, 5: 0.5, 6: 1.3 },
  mouth: { 0: 3, 1: 3, 2: 1.5, 4: 1.6, 6: 0.5, 8: 0.3, 9: 0.05, 10: 0.2 },
  skin: { 0: 0.3, 1: 0.7, 4: 1.5, 5: 1.5, 7: 0.6 },
  beard: { 0: 10, 1: 3, 2: 1.4, 3: 1.2, 4: 0.6, 5: 0.9, 6: 0.3 },
  glasses: { 0: 16, 1: 1.4, 2: 1.6, 3: 0.5, 6: 0.3 },
  mark: { 0: 16 },
};
/** 年代ごとの、髪としわの出やすさ。30代後半・40代・50代・60代 */
const BY_AGE: readonly { rate: number; hair: readonly number[]; hairColor: readonly number[]; wrinkle: readonly number[] }[] = [
  { rate: 2, hair: [1, 2, 3, 1, 2, 2, 2, 2, 1, 0.5, 0, 0, 0.3], hairColor: [10, 3, 0.5, 0.5, 0, 0], wrinkle: [0, 4, 4, 3, 0, 0, 0] },
  { rate: 3, hair: [1, 2, 3, 1.4, 1, 1, 1.4, 3, 2, 2, 0.5, 0.2, 0.5], hairColor: [7, 2, 3, 3, 0.4, 0], wrinkle: [0, 1, 3, 4, 2, 2, 0] },
  { rate: 3, hair: [1.4, 2, 2, 1.4, 0.5, 0.4, 0.6, 3, 3, 3, 2, 1, 1], hairColor: [2, 1, 3, 5, 3, 0.5], wrinkle: [0, 0, 1, 3, 3, 4, 2] },
  { rate: 2, hair: [2, 2, 1.4, 1, 0, 0, 0, 3, 3, 3, 3, 2, 1.4], hairColor: [0.4, 0.2, 1, 3, 5, 5], wrinkle: [0, 0, 0, 1, 2, 4, 6] },
];

/** 顔の番号から、部品の組み合わせを決める */
export function coachPartsFromSeed(seed: string): CoachParts {
  const root = new Rng(`coach-face:${seed}`);
  const age = root.fork('age').weighted(BY_AGE.map((a) => [a, a.rate] as const));
  const weightOf = (key: CoachKey, i: number): number =>
    (key === 'hair' || key === 'hairColor' || key === 'wrinkle' ? age[key][i] : WEIGHT[key]?.[i] ?? 1);
  return Object.fromEntries(COACH_KEYS.map((key) => [key, root.fork(key).weighted(COACH_OPTIONS[key].map((_, i) => [i, weightOf(key, i)] as const))])) as CoachParts;
}

/** 保存データなどから来た部品を、使える番号にそろえる。足りない部品は seed の顔から取る */
export function validCoachParts(parts: Partial<CoachParts> | undefined, seed: string): CoachParts {
  const base = coachPartsFromSeed(seed);
  for (const key of COACH_KEYS) {
    const n = parts?.[key];
    if (Number.isInteger(n) && n! >= 0 && n! < COACH_OPTIONS[key].length) base[key] = n!;
  }
  return base;
}

// ---------------------------------------------------------------------------
// 名前と交代
// ---------------------------------------------------------------------------
const GIVEN = COACH_GIVEN_NAME_TEXT.trim().split(/\s+/).map((word) => {
  const [, given, kana] = /^([^ぁ-ん]+)([ぁ-ん]+)$/.exec(word)!;
  return { given, kana };
});

/** 監督らしい名前を1つ選ぶ */
export function pickCoachName(prefecture: string, rng: Rng): PlayerName {
  const { given, kana } = rng.pick(GIVEN);
  const family = pickSurname(prefecture, rng);
  const familyKana = readingOf({ family, given: '健太' }, prefecture)?.split(' ')[0];
  return { family, given, kana: familyKana ? `${familyKana} ${kana}` : undefined };
}

export interface CoachWorld {
  worldSeed: string;
  /** 交代が起きる最初の年。省くと、一度も交代していない */
  coachSince?: number;
}

/** その学校の監督が、その年の4月1日に交代するか（相手校だけ） */
export const coachTurnsOver = (w: CoachWorld, schoolId: string, year: number): boolean =>
  w.coachSince !== undefined && year >= w.coachSince && new Rng(`${w.worldSeed}/coach-turn/${schoolId}/${year}`).chance(COACH_CHANGE_RATE);

export interface CpuCoach {
  /** ゲームの中で何人目か（0から） */
  generation: number;
  name: PlayerName;
  faceSeed: string;
}

/** その年度（4月1日から）の、相手校の監督。交代のとき、前の監督と同じ名字や名前にはしない */
export function cpuCoach(w: CoachWorld, school: { id: string; prefecture: string }, coachYear: number): CpuCoach {
  let generation = 0;
  for (let y = w.coachSince ?? Infinity; y <= coachYear; y++) if (coachTurnsOver(w, school.id, y)) generation++;
  let name!: PlayerName;
  for (let g = 0; g <= generation; g++) {
    const last: PlayerName | undefined = name;
    const rng = new Rng(`${w.worldSeed}/coach/${school.id}/${g}`);
    do name = pickCoachName(school.prefecture, rng);
    while (last && (last.family === name.family || last.given === name.given));
  }
  return { generation, name, faceSeed: `${w.worldSeed}/${school.id}/${generation}` };
}
