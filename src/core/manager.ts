import { MANAGER_GIVEN_NAME_TEXT } from '../data/managerNames';
import { dateKey, type GameDate } from './calendar';
import { pickSurname, readingOf } from './names';
import { schoolYearOf } from './opponents';
import { Rng } from './rng';
import type { Grade, PlayerName } from './types';

/**
 * 女子マネージャー。3年生の夏に引退し、次の日から1年生の新しいマネージャーに替わる。
 * 顔と名前は、学校と「何代目か」から決まるので、保存データには持たない。引退した日だけを保存する。
 */
export const MANAGER_OPTIONS = {
  outline: [
    '標準の卵形', 'やや丸い卵形', 'あごの細い卵形', 'ほっそりした卵形', '丸顔', 'ふっくらした丸顔', '短めの丸顔', 'あごの小さい逆三角形', 'ほおから細くなる形', 'やわらかい面長',
    'すっきりした面長', 'ほお骨が少し高い形', 'あご先の丸い逆三角形', 'あご先が平らな形', 'えらが少し張った形', 'やわらかい四角形', '小さめの顔', '下ぶくれの形', 'あごのとがった細い形', 'ひし形に近い形',
  ],
  eye: [
    '標準の大きな目', '丸くて大きな目', 'たて長の大きな目', '少したれた大きな目', '少しつり上がった大きな目', 'アーモンド形', '外側へ広がる目', 'まつ毛のはっきりした目', '瞳の大きい目', '二重のはっきりした目',
    '奥二重の目', '切れ長の目', '細めのやさしい目', 'はっきりしたたれ目', 'はっきりしたつり目', '少し眠そうな目', '小さめで丸い目', 'りりしい目', 'ねこのような目',
  ],
  brow: ['自然なアーチ', 'ゆるやかなアーチ', 'まっすぐ', '少し太め', '細め', '短め', 'りりしい', 'やさしい下がり眉', '角のある眉', '長め'],
  nose: ['小さな点', '短い線', '右側だけの影', '丸い鼻先', '上がった鼻先', '細い鼻筋', '長い鼻筋', '小さな鼻の穴', '横に広く丸い', 'とがった小さな鼻'],
  mouth: ['ほほえみ', '口角の上がったほほえみ', '小さい口', 'まっすぐ', '歯を見せた笑顔', '大きく開いた笑顔', '話している口', '驚いた口', '困った口', '心配そうな口'],
  hairFront: [
    'ぱっつん', '薄い前髪', '左へ流す', '右へ流す', '真ん中分け', '左寄りの七三', '右寄りの七三', '全部上げる', '丸い前髪', '短めの前髪',
    '左へ流し横長め', 'すき間のある前髪', '不ぞろいな前髪', 'くせ毛の前髪', '長めの真ん中分け', '片側を耳にかける', '両側を耳にかける', '三つ編みの前髪', '上げて毛を少し残す', '姫カット',
  ],
  hairBack: [
    'ショート', '軽いショート',
    '肩でそろえた髪', '内巻き', '外はね', 'ゆるい波', '段入り', 'ふんわりくせ毛',
    '長いストレート', '長く切りそろえ', '長いウェーブ', '毛先だけ巻いた長い髪', 'ハーフアップ', '長い段入り',
    '高く短い1つ結び', '高いポニーテール', '低い1つ結び（左）', '低い1つ結び（右）', '横結び', '1本の三つ編み',
    '低いツインテール', '高いツインテール', '短い2つ結び', '左右の三つ編み', '頭の上のお団子', '左右のお団子',
    'まっすぐなポニーテール', '波打つポニーテール', '横のポニーテール', '巻き髪のポニーテール', 'ふんわりポニーテール', '低いポニーテール',
    'まっすぐなツインテール', '波打つツインテール', '短いツインテール', '毛先巻きのツインテール', '低めのツインテール', '縦ロールのツインテール',
  ],
  glasses: ['なし', '黒の四角', 'こげ茶の丸', '赤の楕円', '紺の四角', '銀の丸', '上だけのふち'],
  accessory: ['なし', '赤いリボン', '紺のリボン', '白いリボン', '水色のリボン', '赤いヘアピン', '星のヘアピン', '野球ボールのヘアピン', '花のヘアピン', '紺のカチューシャ', '赤いカチューシャ', '水玉のシュシュ', '白いシュシュ'],
  skin: ['色白', '明るい', '標準', '健康的', '少し日焼け'],
  hairColor: ['黒', '青みの黒', 'こげ茶', '濃い茶', '茶', '明るい茶'],
  iris: ['こげ茶', '黒に近い茶', '明るい茶', '青みの灰', '深い緑', 'はしばみ色'],
  mark: ['なし', '目元のほくろ', '口元のほくろ', 'そばかす'],
} as const;

export type ManagerKey = keyof typeof MANAGER_OPTIONS;
export type ManagerParts = Record<ManagerKey, number>;
export const MANAGER_KEYS = Object.keys(MANAGER_OPTIONS) as ManagerKey[];

const span = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
/** 後ろ髪の種類。束ねた髪だけ、シュシュが付く */
export const TIED_BACKS: readonly number[] = span(14, 37);
/** 横の毛が肩まである前髪は、下ろした髪とだけ組み合わせる */
const LONG_SIDE_FRONTS = [12, 13, 19];
const SCRUNCHIES = [11, 12];
const HEADBANDS = [9, 10];
/** カチューシャと形がぶつかる前髪 */
const SWEPT_FRONTS = [7, 17, 18];

/** 出やすさ（書いていないものは1）。ふだんの顔なので、口は閉じたものだけにする */
const WEIGHT: Partial<Record<ManagerKey, Record<number, number>>> = {
  outline: { 5: 0.6, 13: 0.7, 14: 0.4, 15: 0.5, 17: 0.5 },
  eye: { 14: 0.5, 15: 0.5, 18: 0.6 },
  brow: { 0: 2, 1: 2, 6: 0.6, 8: 0.3 },
  nose: { 0: 2, 1: 2, 2: 2, 4: 0.6, 5: 0.4, 6: 0.1, 7: 0.6, 8: 0.15 },
  mouth: { 0: 3, 1: 2, 2: 1.5, 3: 0.4, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0 },
  hairFront: { 7: 0.5, 18: 0.5 },
  hairBack: { 37: 0.4 },
  glasses: { 0: 24 },
  accessory: { 0: 12, 1: 1.2 },
  hairColor: { 0: 3, 1: 1.5, 2: 3, 3: 2, 5: 0.5 },
  iris: { 0: 4, 1: 3, 2: 1.6, 3: 0.15, 4: 0.1, 5: 0.4 },
  mark: { 0: 10, 3: 0.6 },
};

/** 髪型と髪飾りの、合わない組み合わせか */
export function managerHairClash(p: Pick<ManagerParts, 'hairFront' | 'hairBack' | 'accessory'>): boolean {
  const tied = TIED_BACKS.includes(p.hairBack);
  return (tied && LONG_SIDE_FRONTS.includes(p.hairFront))
    || (!tied && SCRUNCHIES.includes(p.accessory))
    || (HEADBANDS.includes(p.accessory) && (SWEPT_FRONTS.includes(p.hairFront) || p.hairBack === 14 || p.hairBack === 24));
}

/** 顔の番号から、部品の組み合わせを決める */
export function managerPartsFromSeed(seed: string): ManagerParts {
  const root = new Rng(`manager:${seed}`);
  const parts = {} as ManagerParts;
  const pick = (key: ManagerKey, rng: Rng) => rng.weighted(MANAGER_OPTIONS[key].map((_, i) => [i, WEIGHT[key]?.[i] ?? 1] as const));
  for (const key of MANAGER_KEYS) parts[key] = pick(key, root.fork(key));
  const again = root.fork('again');
  while (managerHairClash(parts)) for (const key of ['hairFront', 'accessory'] as const) parts[key] = pick(key, again);
  return parts;
}

const GIVEN = MANAGER_GIVEN_NAME_TEXT.trim().split(/\s+/).map((word) => {
  const [, kanji, kana] = /^([^ぁ-ん]*)([ぁ-ん]+)$/.exec(word)!;
  return { given: kanji || kana, kana };
});

export interface Manager {
  /** 何代目か（0から） */
  generation: number;
  faceSeed: string;
  name: PlayerName;
  grade: Grade;
}


/** 前の代と、名字も名前も重ならないように選ぶ */
function nameOf(worldSeed: string, schoolId: string, prefecture: string, generation: number): PlayerName {
  let last: PlayerName | null = null;
  for (let g = 0; ; g++) {
    const rng = new Rng(`${worldSeed}/manager/${schoolId}/${g}`);
    let name: PlayerName;
    do {
      const given = rng.pick(GIVEN);
      const family = pickSurname(prefecture, rng);
      const familyKana = readingOf({ family, given: '健太' }, prefecture)?.split(' ')[0];
      name = { family, given: given.given, kana: familyKana ? `${familyKana} ${given.kana}` : undefined };
    } while (last && (last.family === name.family || last.given === name.given));
    if (g === generation) return name;
    last = name;
  }
}

/** 顔と名前を決めるもと。managerOut は、最後にマネージャーが引退した日（YYYY-MM-DD） */
export interface ManagerWorld {
  worldSeed: string;
  school: { id: string; prefecture: string };
  startYear: number;
  date: GameDate;
  managerOut?: string;
}

/** 引退式を行えなかった年に、マネージャーが引退する日 */
const LAST_DAY = { month: 9, day: 1 };

/** 何代目かのマネージャーが3年生になる年度。初代はゲームの1年目に入学し、2代目からは前の代が引退する年に入学する */
const lastYearOf = (startYear: number, generation: number): number => startYear + 2 + generation * 2;

/** その年度に、今のマネージャーが引退する日。3年生でなければ null */
export function managerLastDay(w: ManagerWorld): string | null {
  const year = schoolYearOf(w.date);
  if (year < lastYearOf(w.startYear, 0) || (year - w.startYear) % 2) return null;
  return w.managerOut?.startsWith(`${year}-`) ? w.managerOut : dateKey({ year, ...LAST_DAY });
}

/** その日のマネージャー。3年生の夏に引退した次の日から、新しい代に替わる */
export function managerOf(w: ManagerWorld): Manager {
  const years = Math.max(0, schoolYearOf(w.date) - w.startYear);
  const out = managerLastDay(w);
  const generation = Math.max(0, Math.ceil(years / 2) - 1) + (out && dateKey(w.date) > out ? 1 : 0);
  return managerAt(w, generation, (years - generation * 2 + 1) as Grade);
}

/** 何代目かのマネージャー */
export function managerAt(w: ManagerWorld, generation: number, grade: Grade): Manager {
  return {
    generation, grade,
    faceSeed: `${w.worldSeed}/${w.school.id}/${generation}`,
    name: nameOf(w.worldSeed, w.school.id, w.school.prefecture, generation),
  };
}

/** 引退の時期を変える前のセーブで、その日に務めていたマネージャーの代（3年ごとの入学式で替わっていた） */
export const oldGeneration = (w: ManagerWorld): number => Math.floor(Math.max(0, schoolYearOf(w.date) - w.startYear) / 3);
