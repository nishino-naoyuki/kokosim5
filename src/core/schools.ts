import { SCHOOL_AREAS } from '../data/schoolAreas';
import { RETIRED_SCHOOLS } from '../data/retiredSchools';
import { SCHOOL_DATA } from '../data/schoolData';
import { gameName } from './schoolNames';
import { powerRank, powerTotal, ratingFromTotal, stabilityFromSteadiness, type PowerRank, type SchoolPowers } from './schoolPower';
import type { SchoolMaster, UniformDesign } from './types';
import { kinStyle } from './uniformLines';

/**
 * 全国高校マスタ（47都道府県）。calendar_and_progression_specification.md 2章の加盟校数に準拠。
 */
export interface PrefectureInfo {
  name: string;
  block: string; // 地方ブロック（UIタブ）
  count: number; // 2026年夏の地方大会の参加チーム数
  districts: readonly string[]; // 県内地区（1つなら全県一斉）
  summer: string; // 夏季予選の方式（サマリ表示用）
}

const ALL = ['全県'] as const;

export const REGION_BLOCKS = ['北海道・東北', '関東', '北信越', '東海', '近畿', '中国', '四国', '九州・沖縄'] as const;

export const PREFECTURES: readonly PrefectureInfo[] = [
  { name: '北海道', block: '北海道・東北', count: 164, districts: ['北北海道', '南北海道'], summer: '1・2回戦は地区の中で対戦 ➜ ベスト32から南北海道大会（96チーム）／北北海道大会（68チーム）' },
  { name: '青森県', block: '北海道・東北', count: 45, districts: ALL, summer: '全県一斉トーナメント（45チーム）' },
  { name: '岩手県', block: '北海道・東北', count: 49, districts: ALL, summer: '全県一斉トーナメント（49チーム）' },
  { name: '秋田県', block: '北海道・東北', count: 35, districts: ALL, summer: '全県一斉トーナメント（35チーム）' },
  { name: '山形県', block: '北海道・東北', count: 37, districts: ALL, summer: '全県一斉トーナメント（37チーム）' },
  { name: '宮城県', block: '北海道・東北', count: 56, districts: ALL, summer: '全県一斉トーナメント（56チーム）' },
  { name: '福島県', block: '北海道・東北', count: 62, districts: ALL, summer: '全県一斉トーナメント（62チーム）' },
  { name: '茨城県', block: '関東', count: 84, districts: ALL, summer: '全県一斉トーナメント（84チーム）' },
  { name: '栃木県', block: '関東', count: 52, districts: ALL, summer: '全県一斉トーナメント（シード制）' },
  { name: '群馬県', block: '関東', count: 59, districts: ALL, summer: '全県一斉トーナメント（シード制）' },
  { name: '埼玉県', block: '関東', count: 139, districts: ALL, summer: '全県一斉トーナメント（139チーム）' },
  { name: '千葉県', block: '関東', count: 148, districts: ALL, summer: '全県一斉トーナメント（148チーム）' },
  { name: '東京都', block: '関東', count: 244, districts: ['東東京', '西東京'], summer: '東東京大会（126チーム）／西東京大会（118チーム）' },
  { name: '神奈川県', block: '関東', count: 172, districts: ALL, summer: '全県一斉トーナメント（172チーム・激戦区）' },
  { name: '山梨県', block: '関東', count: 32, districts: ALL, summer: '全県一斉トーナメント（シード制）' },
  { name: '新潟県', block: '北信越', count: 66, districts: ALL, summer: '全県一斉トーナメント（66チーム）' },
  { name: '長野県', block: '北信越', count: 69, districts: ALL, summer: '全県一斉トーナメント（69チーム）' },
  { name: '富山県', block: '北信越', count: 39, districts: ALL, summer: '全県一斉トーナメント（シード制）' },
  { name: '石川県', block: '北信越', count: 42, districts: ALL, summer: '全県一斉トーナメント（シード制）' },
  { name: '福井県', block: '北信越', count: 27, districts: ALL, summer: '全県一斉トーナメント（シード制）' },
  { name: '静岡県', block: '東海', count: 106, districts: ALL, summer: '全県一斉トーナメント（106チーム）' },
  { name: '愛知県', block: '東海', count: 174, districts: ALL, summer: '全県一斉トーナメント（174チーム・激戦区）' },
  { name: '岐阜県', block: '東海', count: 62, districts: ALL, summer: '全県一斉トーナメント（62チーム）' },
  { name: '三重県', block: '東海', count: 57, districts: ALL, summer: '全県一斉トーナメント（57チーム）' },
  { name: '滋賀県', block: '近畿', count: 47, districts: ALL, summer: '全県一斉トーナメント（シード制）' },
  { name: '京都府', block: '近畿', count: 71, districts: ALL, summer: '全府一斉トーナメント（71チーム）' },
  { name: '大阪府', block: '近畿', count: 153, districts: ALL, summer: '全府一斉トーナメント（シード制）' },
  { name: '兵庫県', block: '近畿', count: 149, districts: ALL, summer: '全県一斉トーナメント（149チーム）' },
  { name: '奈良県', block: '近畿', count: 33, districts: ALL, summer: '全県一斉トーナメント（シード制）' },
  { name: '和歌山県', block: '近畿', count: 36, districts: ALL, summer: '全県一斉トーナメント（36チーム）' },
  { name: '鳥取県', block: '中国', count: 21, districts: ALL, summer: '全県一斉トーナメント（21チーム・小規模）' },
  { name: '島根県', block: '中国', count: 37, districts: ALL, summer: '全県一斉トーナメント（シード制）' },
  { name: '岡山県', block: '中国', count: 54, districts: ALL, summer: '全県一斉トーナメント（54チーム）' },
  { name: '広島県', block: '中国', count: 85, districts: ALL, summer: '全県一斉トーナメント（85チーム）' },
  { name: '山口県', block: '中国', count: 50, districts: ALL, summer: '全県一斉トーナメント（50チーム）' },
  { name: '香川県', block: '四国', count: 35, districts: ALL, summer: '全県一斉トーナメント（シード制）' },
  { name: '徳島県', block: '四国', count: 29, districts: ALL, summer: '全県一斉トーナメント（シード制）' },
  { name: '愛媛県', block: '四国', count: 46, districts: ALL, summer: '全県一斉トーナメント（46チーム）' },
  { name: '高知県', block: '四国', count: 24, districts: ALL, summer: '全県一斉トーナメント（シード制）' },
  { name: '福岡県', block: '九州・沖縄', count: 131, districts: ['北部', '南部'], summer: '南北パート別抽選 ➜ 全県決勝（131チーム）' },
  { name: '佐賀県', block: '九州・沖縄', count: 36, districts: ALL, summer: '全県一斉トーナメント（シード制）' },
  { name: '長崎県', block: '九州・沖縄', count: 47, districts: ALL, summer: '全県一斉トーナメント（47チーム）' },
  { name: '熊本県', block: '九州・沖縄', count: 54, districts: ALL, summer: '全県一斉トーナメント（シード制）' },
  { name: '大分県', block: '九州・沖縄', count: 41, districts: ALL, summer: '全県一斉トーナメント（シード制）' },
  { name: '宮崎県', block: '九州・沖縄', count: 46, districts: ALL, summer: '全県一斉トーナメント（シード制）' },
  { name: '鹿児島県', block: '九州・沖縄', count: 62, districts: ALL, summer: '全県一斉トーナメント（62チーム）' },
  { name: '沖縄県', block: '九州・沖縄', count: 56, districts: ALL, summer: '全県一斉トーナメント（全国最速6月中旬開幕）' },
];

export function prefectureInfo(name: string): PrefectureInfo {
  const p = PREFECTURES.find((x) => x.name === name);
  if (!p) throw new Error(`unknown prefecture: ${name}`);
  return p;
}

// ---------------------------------------------------------------------------
// ユニフォーム
// ---------------------------------------------------------------------------

/** ユニフォームエディタ共通のカラーパレット（白・灰、青、緑、黄、赤、紫・茶の順）。code は学校データ（schoolData.ts）の1文字表記で、ない色は編集だけで使う */
export const UNIFORM_COLORS: readonly { code?: string; name: string; hex: string }[] = [
  { code: 'w', name: '純白', hex: '#ffffff' },
  { name: 'オフホワイト', hex: '#f8f5ec' },
  { code: 'i', name: 'アイボリー', hex: '#f4efdc' },
  { code: 'c', name: 'クリーム', hex: '#efdca6' },
  { name: 'ベージュ', hex: '#d8c197' },
  { name: 'ライトグレー', hex: '#d9dde3' },
  { code: 'g', name: 'グレー', hex: '#b3b9c4' },
  { name: '濃いグレー', hex: '#7b8494' },
  { name: 'チャコール', hex: '#454d5b' },
  { code: 'k', name: '黒', hex: '#111827' },
  { name: '水色', hex: '#c5e6f6' },
  { code: 's', name: 'サックスブルー', hex: '#8cc8ee' },
  { name: 'スカイブルー', hex: '#38a3e0' },
  { code: 'b', name: 'ブルーグレー', hex: '#a9bfd6' },
  { name: 'くすんだ青', hex: '#5b7fa6' },
  { code: 'l', name: 'ロイヤルブルー', hex: '#1d5fd1' },
  { name: 'コバルトブルー', hex: '#1645a8' },
  { code: 'r', name: 'ネイビー', hex: '#1e3a8a' },
  { code: 'n', name: '濃紺', hex: '#14213d' },
  { name: 'ミントグリーン', hex: '#a6dcc4' },
  { name: 'ターコイズ', hex: '#12a5a8' },
  { name: '青緑', hex: '#0e6670' },
  { name: '黄緑', hex: '#8fc640' },
  { code: 't', name: '明るい緑', hex: '#22a35a' },
  { code: 'e', name: '深緑', hex: '#166534' },
  { name: '濃い深緑', hex: '#0c3b2b' },
  { name: 'オリーブ', hex: '#5f6b2d' },
  { name: 'レモン', hex: '#f8e76b' },
  { code: 'y', name: 'イエロー', hex: '#f2c230' },
  { name: '山吹色', hex: '#f0a010' },
  { code: 'a', name: '金', hex: '#b8892b' },
  { code: 'o', name: 'オレンジ', hex: '#ea580c' },
  { name: '朱色', hex: '#e5431c' },
  { name: 'ピンク', hex: '#f5adc4' },
  { name: 'ローズ', hex: '#d6336c' },
  { code: 'd', name: '赤', hex: '#dc2626' },
  { code: 'x', name: '深紅', hex: '#b91c1c' },
  { code: 'm', name: 'エンジ', hex: '#7f1d1d' },
  { name: 'ワインレッド', hex: '#5a1030' },
  { name: '藤色', hex: '#bba6de' },
  { name: '江戸紫', hex: '#7d4199' },
  { code: 'p', name: '紫', hex: '#5b21b6' },
  { name: '濃い紫', hex: '#34174e' },
  { name: '茶色', hex: '#7b4a22' },
  { name: 'こげ茶', hex: '#402817' },
];

export function colorName(hex: string): string {
  return UNIFORM_COLORS.find((c) => c.hex === hex)?.name ?? '自由な色';
}

const HEX = Object.fromEntries(UNIFORM_COLORS.flatMap((c) => (c.code ? [[c.code, c.hex]] : [])));
const STYLES: Record<string, UniformDesign['style']> = {
  N: 'NORMAL', P: 'PINSTRIPE', W: 'WIDE_STRIPE', A: 'ACCENT_LINE', E: 'EDGE_LINE', H: 'SHOULDER_LINE', S: 'SIDE_LINE',
};
const SOCKS: Record<string, UniformDesign['socksType']> = { 0: 'PLAIN', 1: 'ONE_LINE', 2: 'TWO_LINE' };

/**
 * ユニフォームの短い表記を元に戻す。並びは
 * 柄・地の色・帽子・つば・アンダーシャツ・線の色・胸番号の色・ソックスの線の数・ソックスの色・ソックスの線の色
 * （例：Nwnnnnn2nw＝白無地に紺の帽子）。上着とパンツは必ず同じ色にする（高校野球の規則）。
 */
export function uniformFromCode(code: string): UniformDesign {
  const [style, shirt, cap, brim, under, line, num, sock, sockBase, sockLine] = [...code];
  return {
    style: STYLES[style], capColor: HEX[cap], capBrimColor: HEX[brim], helmetColor: HEX[cap], shirtColor: HEX[shirt], pantsColor: HEX[shirt],
    underShirtColor: HEX[under], accentLineColor: HEX[line], socksType: SOCKS[sock], socksBaseColor: HEX[sockBase], socksLineColor: HEX[sockLine], numberColor: HEX[num],
  };
}

/** 新規作成校の初期ユニフォーム（アイボリー×ネイビーの中央ライン） */
export const DEFAULT_NEW_UNIFORM: UniformDesign = uniformFromCode('Ainnnnn2nw');

// ---------------------------------------------------------------------------
// 学校エントリ（マスタ＋UI表示用の補助情報）
// ---------------------------------------------------------------------------

export interface SchoolEntry extends SchoolMaster {
  /** 県の中の地区。見せるためのもので、大会の組み合わせには district を使う。分からない学校は '' */
  area?: string;
  /** 備考（この10年の主な戦績など） */
  note: string;
  /** 4つの戦力（1〜20）と合計（4〜80） */
  powers: SchoolPowers;
  total: number;
  /** 安定度（1〜5）。高い成績を毎年のように出している学校ほど高い */
  steadiness: number;
  /** RECORD = 2017〜2026年の戦績から計算 / ESTIMATE = 上位の戦績が見つからず推定 / CUSTOM = 自分で作った高校 */
  basis: 'RECORD' | 'ESTIMATE' | 'CUSTOM';
  /** 自分で作った高校の難易度。前の版のセーブにはない */
  difficulty?: Difficulty;
  /** ユニフォームの配色を資料で確かめた学校 */
  uniformKnown: boolean;
}

export { powerRank };

let cache: SchoolEntry[] | null = null;
const byId = new Map<string, SchoolEntry>();
const byPref = new Map<string, SchoolEntry[]>();

/** 県ごとの、実名（* 付きは先頭の字）→ 地区 */
const areaTables = new Map<string, Map<string, string>>();
function areaOf(prefecture: string, real: string): string {
  let table = areaTables.get(prefecture);
  if (!table) {
    table = new Map(Object.entries(SCHOOL_AREAS[prefecture] ?? {}).flatMap(([area, names]) => names.split(' ').map((n) => [n, area] as const)));
    areaTables.set(prefecture, table);
  }
  const exact = table.get(real);
  if (exact) return exact;
  for (let n = real.length; n > 0; n--) {
    const area = table.get(`${real.slice(0, n)}*`);
    if (area) return area;
  }
  return '';
}
/** 県の地区の一覧（絞り込み用） */
export const areasOf = (prefecture: string): string[] => [...new Set([...Object.keys(SCHOOL_AREAS[prefecture] ?? {}), ...schoolsOf(prefecture).map((s) => s.area ?? '')])].filter((a) => a && schoolsOf(prefecture).some((s) => s.area === a));

/** データの1行：実名|公私|地区番号|打,守,投,走|安定度|R or E|ユニフォーム|K or -|備考 */
function parseLine(line: string, pref: PrefectureInfo, prefNo: number): SchoolEntry {
  const [name, pub, dist, pw, steady, basis, uni, known, note = ''] = line.split('|');
  const [batting, defense, pitching, running] = pw.split(',').map(Number);
  const powers = { batting, defense, pitching, running };
  const total = powerTotal(powers);
  const steadiness = Number(steady);
  const uniform = uniformFromCode(uni);
  const district = pref.districts[Number(dist)] ?? pref.districts[0];
  return {
    id: `s${String(prefNo + 1).padStart(2, '0')}_${name}`, // 戦力を見直して並びが変わっても、同じ学校は同じid
    name: gameName(name), prefecture: pref.name, district, area: areaOf(pref.name, name) || (pref.districts.length > 1 ? district : ''), isPublic: pub === '1',
    baseRating: ratingFromTotal(total), stability: stabilityFromSteadiness(steadiness),
    reputation: Math.max(8, Math.min(98, Math.round(ratingFromTotal(total) + (steadiness - 3) * 3))),
    uniform: known === 'K' ? uniform : { ...uniform, style: kinStyle(uniform.style, name) }, note, powers, total, steadiness, basis: basis === 'R' ? 'RECORD' : 'ESTIMATE', uniformKnown: known === 'K',
  };
}

export function allSchools(): SchoolEntry[] {
  if (!cache) {
    cache = PREFECTURES.flatMap((pref, p) => {
      const list = SCHOOL_DATA[pref.name].trim().split('\n').map((l) => parseLine(l, pref, p));
      byPref.set(pref.name, list);
      for (const s of list) byId.set(s.id, s);
      return list;
    });
  }
  return cache;
}

export function schoolsOf(prefecture: string): SchoolEntry[] {
  allSchools();
  return byPref.get(prefecture) ?? [];
}

let retired: Map<string, SchoolEntry> | null = null;
function retiredSchool(id: string): SchoolEntry | undefined {
  retired ??= new Map(PREFECTURES.flatMap((pref, p) => (RETIRED_SCHOOLS[pref.name]?.trim().split('\n') ?? []).map((l) => {
    const s = parseLine(l, pref, p);
    return [s.id, s] as const;
  })));
  return retired.get(id);
}

/** 学校を番号で探す。前の版にあって一覧から外した学校も、前のセーブを読むために返す */
export function findSchool(id: string): SchoolEntry | undefined {
  allSchools();
  return byId.get(id) ?? retiredSchool(id);
}

/** 学校の一覧にない学校か（自分で作った高校と、前の版にあって一覧から外した学校） */
export const isUnlisted = (id: string): boolean => {
  allSchools();
  return !byId.has(id);
};

/** 校名とユニフォームを直す前の、学校データの値（直しは schoolEdits.ts） */
const originals = new Map<string, Pick<SchoolEntry, 'name' | 'uniform'>>();
export function originalOf(s: SchoolEntry): Pick<SchoolEntry, 'name' | 'uniform'> {
  const known = originals.get(s.id);
  if (known) return known;
  const now = byId.get(s.id) ?? s;
  const base = { name: now.name, uniform: now.uniform };
  if (byId.has(s.id)) originals.set(s.id, base);
  return base;
}

/** 前の版の学校データや見本の記録で使っていた呼び名 → 今の学校データの呼び名 */
const OLD_NAMES: Record<string, string> = {
  旭川大高: '旭川志峯', 千葉経大付: '千葉経済大付', 早稲田実業: '早稲田実', 関東一: '関東第一', 慶應義塾: '慶応', 県立岐阜商: '県岐阜商', 福岡工大城東: '福岡工業大城東',
};

/** 実在の校名から学校を探す（見本の記録や、前の版のセーブデータの読み替えに使う） */
export function findByRealName(real: string, prefecture?: string): SchoolEntry | undefined {
  const n = gameName(OLD_NAMES[real] ?? real);
  return (prefecture ? schoolsOf(prefecture) : allSchools()).find((s) => (originals.get(s.id) ?? s).name === n);
}

/** 新規高校の難易度 */
export type Difficulty = 'HARD' | 'NORMAL' | 'EASY';

export interface DifficultyStart {
  label: string;
  funds: number;
  /** 1年生だけの10人で始める */
  freshmenOnly: boolean;
  rank: PowerRank;
  /** 始めるときの戦力の、初めの割り振り。合計が、自分で割り振れるポイントになる（合計で rank が決まる） */
  powers: SchoolPowers;
}

export const DIFFICULTIES: Record<Difficulty, DifficultyStart> = {
  HARD: { label: '難しい', funds: 500_000, freshmenOnly: true, rank: 'E', powers: { batting: 5, defense: 5, pitching: 5, running: 5 } },
  NORMAL: { label: '普通', funds: 1_000_000, freshmenOnly: false, rank: 'D', powers: { batting: 8, defense: 8, pitching: 7, running: 7 } },
  EASY: { label: '簡単', funds: 1_000_000, freshmenOnly: false, rank: 'C', powers: { batting: 10, defense: 10, pitching: 10, running: 10 } },
};

/**
 * 新規高校（オリジナル校）を参入させる。powers は、始めるときの部員の戦力（割り振ったもの）。
 * area は県内の地区（areasOf のどれか）。大会が地区で分かれる県では、その地区の大会に出る
 */
export function createCustomSchool(
  name: string, prefecture: string, isPublic: boolean, uniform: UniformDesign, area: string, difficulty: Difficulty = 'NORMAL', powers: SchoolPowers = DIFFICULTIES[difficulty].powers,
): SchoolEntry {
  const total = powerTotal(powers);
  const district = schoolsOf(prefecture).find((s) => s.area === area)?.district ?? prefectureInfo(prefecture).districts[0];
  return {
    id: 'custom', name, prefecture, district, area, isPublic,
    baseRating: ratingFromTotal(total), stability: 38, reputation: 25, uniform: { ...uniform },
    note: '', powers: { ...powers }, total, steadiness: 1, basis: 'CUSTOM', difficulty, uniformKnown: false,
  };
}
