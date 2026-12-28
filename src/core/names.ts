import { GIVEN_NAME_TEXT, NATIONAL_SURNAME_TEXT, PREFECTURE_SURNAME_TEXT } from '../data/nameData';
import type { Rng } from './rng';
import type { PlayerName } from './types';

/** 漢字 → 読みがな。並びは、多い順 */
type NameTable = ReadonlyMap<string, string>;

function parseNames(text: string, fallback?: NameTable): NameTable {
  const table = new Map<string, string>();
  for (const word of text.trim().split(/\s+/)) {
    const [, kanji, kana] = /^([^ぁ-んー]+)([ぁ-んー]*)$/.exec(word) ?? [];
    const reading = kana || fallback?.get(kanji);
    if (!reading) throw new Error(`名前の一覧に読みがありません: ${word}`);
    table.set(kanji, reading);
  }
  return table;
}

/** 全国の名字 */
export const NATIONAL_SURNAMES: NameTable = parseNames(NATIONAL_SURNAME_TEXT);

/** 都道府県ごとの、多い名字と土地らしい名字 */
export const PREFECTURE_SURNAMES: Readonly<Record<string, NameTable>> = Object.fromEntries(
  Object.entries(PREFECTURE_SURNAME_TEXT).map(([prefecture, text]) => [prefecture, parseNames(text, NATIONAL_SURNAMES)]),
);

/** 下の名前 */
export const GIVEN_NAMES: NameTable = parseNames(GIVEN_NAME_TEXT);

/** 地元の名字を使う比率（設計書：70% 地元 / 30% 全国） */
export const REGIONAL_SURNAME_RATIO = 0.7;
/** 同じ学校に同じ名字がいるとき、そのまま2人目にする確率と、同じ名字の上限 */
const SAME_SURNAME_CHANCE = 0.35;
const SAME_SURNAME_MAX = 2;

/** 前にあるほど出やすい重み。flat が大きいほど、前と後ろの差が小さい */
const byRank = (table: NameTable, flat: number): [string, number][] => [...table.keys()].map((name, i) => [name, 1 / (i + flat)]);
const NATIONAL_WEIGHTS = byRank(NATIONAL_SURNAMES, 16);
const PREFECTURE_WEIGHTS = Object.fromEntries(Object.entries(PREFECTURE_SURNAMES).map(([k, table]) => [k, byRank(table, 16)]));
const GIVEN_WEIGHTS = byRank(GIVEN_NAMES, 120);
const GIVEN_THIRDS = [0, 1, 2].map((third) => GIVEN_WEIGHTS.filter((_, i) => i % 3 === third));

export function pickSurname(prefecture: string, rng: Rng): string {
  const local = PREFECTURE_SURNAMES[prefecture];
  if (local && rng.chance(REGIONAL_SURNAME_RATIO)) return rng.weighted(PREFECTURE_WEIGHTS[prefecture]);
  for (;;) {
    const family = rng.weighted(NATIONAL_WEIGHTS);
    if (!local?.has(family)) return family;
  }
}

export function fullName(n: PlayerName): string {
  return `${n.family}${n.given}`;
}

/** 名前の読みがな（「さとう けんたろう」）。一覧にない名前は undefined */
export function readingOf(n: Pick<PlayerName, 'family' | 'given'>, prefecture: string): string | undefined {
  const family =
    PREFECTURE_SURNAMES[prefecture]?.get(n.family) ??
    NATIONAL_SURNAMES.get(n.family) ??
    Object.values(PREFECTURE_SURNAMES).find((table) => table.has(n.family))?.get(n.family);
  const given = GIVEN_NAMES.get(n.given);
  return family && given ? `${family} ${given}` : undefined;
}

/**
 * 同一校内で同姓同名にならない名前を生成する。同じ名字は2人までにする。
 * `taken` に「姓+名」を登録しながら使う。`givenThird` を渡すと、下の名前を一覧の3分の1から選ぶ。
 */
export function generateUniqueName(prefecture: string, taken: Set<string>, rng: Rng, givenThird?: number): PlayerName {
  const givens = givenThird === undefined ? GIVEN_WEIGHTS : GIVEN_THIRDS[givenThird];
  const sameSurname = (family: string) => [...taken].filter((x) => x.startsWith(family) && GIVEN_NAMES.has(x.slice(family.length))).length;
  for (let i = 0; ; i++) {
    const name: PlayerName = { family: pickSurname(prefecture, rng), given: rng.weighted(givens) };
    const same = sameSurname(name.family);
    // 引き直しが続くときは、名字の重なりだけは許す
    if (i < 200 && (same >= SAME_SURNAME_MAX || (same > 0 && !rng.chance(SAME_SURNAME_CHANCE)))) continue;
    if (taken.has(fullName(name))) continue;
    taken.add(fullName(name));
    name.kana = readingOf(name, prefecture);
    return name;
  }
}

/**
 * スコアボード表示用の識別名。同姓がいる場合「宮本健」のように名の頭1文字を付ける。
 */
export function scoreboardNames(roster: readonly PlayerName[]): string[] {
  const familyCount = new Map<string, number>();
  for (const n of roster) familyCount.set(n.family, (familyCount.get(n.family) ?? 0) + 1);
  return roster.map((n) => ((familyCount.get(n.family) ?? 0) > 1 ? `${n.family}${n.given[0]}` : n.family));
}
