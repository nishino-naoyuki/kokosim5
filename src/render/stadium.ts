import * as THREE from 'three';
import type { Rng } from '../core/rng';
import { BACK_WALL_JOIN_S, fromBackWall, makeBackWall, polarRadius, wallSampleAt, type BackWall } from './backWall';
import { FOUL_KNOTS } from './groundFoul';
import { FENCE_SHAPES } from './fenceShapes';
import { DEFAULT_FOUL_BEND, DEFAULT_POLE_GAP, groundProfileOf, proGroundOf } from './groundProfile';
import { applyFence, sideNetOf } from './stadiumFence';
import { getStadiumLook } from './stadiumLook';
import { FUTURE_PARKS, MLB_PARKS } from './mlb';
import { VENUES } from './stadiumVenues';

export type InfieldSurfaceType = 'DIRT' | 'NATURAL_GRASS' | 'ARTIFICIAL_TURF';
export type StadiumAreaSize = 'WIDE' | 'NORMAL' | 'NARROW';

/**
 * リアル球場寸法（設計書 4.1 / stadium_master_specification.md v1.1.0）。
 * メートル単位で実寸再現。
 * ゲーム座標(X一塁側, Y中堅方向, Z上) → Three.js座標(x=X, y=Z, z=-Y) に変換して描画する。
 */
export interface StadiumSpec {
  name: string;
  /** 両翼（ファウルライン端）までの距離 m（左右対称時） */
  foulLine: number;
  /** 中堅までの距離 m */
  center: number;
  /** 外野フェンス高 m */
  fenceHeight: number;
  /** 場所で高さが違うとき [左翼, 中堅, 右翼] m。fenceHeight はいちばん高い所 */
  fenceHeights?: [number, number, number];
  /** 上側が網になっているフェンスの、下のラバーの高さ m。省略時は全面ラバー */
  fenceSolid?: number;
  /** 左右非対称時の左翼距離 m */
  leftFoulLine?: number;
  /** 左右非対称時の右翼距離 m */
  rightFoulLine?: number;
  /** 自校グラウンドフラグ（奥に校舎が見える） */
  isSchoolGround?: boolean;
  /** 牢獄球場フラグ（20m鉄壁） */
  isPrison?: boolean;
  /** 球場種別 */
  /** 球場種別。MLB＝アメリカ大リーグの本拠地（球場ビューだけで使い、試合の会場には選ばない） */
  /** FUTURE＝将来用に作ってある国内のプロ球場（扱いは MLB と同じ） */
  kind?: 'OFFICIAL' | 'PRACTICE' | 'RARE' | 'MLB' | 'FUTURE';
  /** 球場ビューの「上空」の初めの向き [横（度）, 見下ろす角度（度）]。大きな屋根がグラウンドを隠す球場だけに書く */
  airView?: [number, number];
  /** この球場だけの見どころの眺め。試合前の球場の紹介の初めに映し、球場ビューでは label のボタンで見られる。pos＝目の位置、at＝見る先（本塁が原点、中堅が -z、一塁側が +x） */
  feature?: { label: string; pos: [number, number, number]; at: [number, number, number]; fov: number };
  /** 内野土・ウォーニングトラックの色 HEX */
  dirtColor?: number;
  /** 外野フェンス色 HEX */
  fenceColor?: number;
  /** 内野グラウンド種別（全面土 / 天然芝 / 人工芝） */
  infieldSurface?: InfieldSurfaceType;
  /** 内野地面・土色の仕様表記 */
  infieldSurfaceLabel?: string;
  /** ファウルグラウンドの広さ（広い / 普通 / 狭い） */
  foulTerritorySize?: StadiumAreaSize;
  /** キャッチャーからバックネット側の広さ（広い / 普通 / 狭い） */
  backstopDepthSize?: StadiumAreaSize;
  /** キャッチャー〜バックネットまでの基準距離 (m) */
  backstopDistanceMeters?: number;
  /**
   * 外野フェンスの曲線。[方角（度。左翼線 -45、中堅 0、右翼線 45）, 本塁からの距離 m] の並び。
   * 両翼と中堅は書かなくてよい。省略時は、両翼と中堅を通る円弧に近い標準の曲線
   */
  fenceCurve?: [number, number][];
  /**
   * まっすぐな壁が折れてつながる外野フェンス。[方角（度）, 本塁からの距離 m] の並び（-45 と 45 を含む）。
   * 点と点のあいだは平面の上で直線になる。fenceCurve より優先
   */
  fenceLine?: [number, number][];
  /** 外野フェンスの高さの変わり目 [方角（度）, 高さ m]。段差は、近い方角を2つ並べて書く。fenceHeights より優先 */
  fenceTops?: [number, number][];
  /** 収容人数 */
  capacity?: number;
  /** 特徴・解説メモ */
  note?: string;
}

export const BASE_DISTANCE = 27.431; // 塁間 90フィート
export const MOUND_DISTANCE = 18.44; // 投手板〜本塁
export const PITCHER_RELEASE_Y = 17.0;

/** ゲーム座標 → Three.js 座標 */
export function toThree(x: number, y: number, z: number): THREE.Vector3 {
  return new THREE.Vector3(x, z, -y);
}

/** 点の間を、行き過ぎのない3次曲線でつなぐための傾き（単調3次補間） */
function curveSlopes(p: [number, number][]): number[] {
  const n = p.length;
  const h = p.slice(1).map((q, i) => q[0] - p[i][0]);
  const d = p.slice(1).map((q, i) => (q[1] - p[i][1]) / h[i]);
  const m = new Array<number>(n).fill(0);
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) continue;
    const [a, b] = [2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]];
    m[i] = (a + b) / (a / d[i - 1] + b / d[i]);
  }
  return m;
}

const curveCache = new WeakMap<[number, number][], Map<string, { p: [number, number][]; m: number[] }>>();

function measuredFence(spec: StadiumSpec, curve: [number, number][], deg: number): number {
  const [left, right] = [spec.leftFoulLine ?? spec.foulLine, spec.rightFoulLine ?? spec.foulLine];
  const key = `${left}/${spec.center}/${right}`;
  let bySize = curveCache.get(curve);
  if (!bySize) curveCache.set(curve, (bySize = new Map()));
  let c = bySize.get(key);
  if (!c) {
    const p = ([[-45, left], [0, spec.center], [45, right], ...curve] as [number, number][]).sort((a, b) => a[0] - b[0]);
    bySize.set(key, (c = { p, m: curveSlopes(p) }));
  }
  const { p, m } = c;
  let i = 0;
  while (i < p.length - 2 && deg > p[i + 1][0]) i++;
  const h = p[i + 1][0] - p[i][0];
  const t = Math.max(0, Math.min(1, (deg - p[i][0]) / h));
  const [t2, t3] = [t * t, t * t * t];
  return (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * p[i + 1][1] + (t3 - t2) * h * m[i + 1];
}

/** 折れ線の、方角 deg がかかる区間の番号 */
function pieceAt(p: readonly [number, number][], deg: number): number {
  let i = 0;
  while (i < p.length - 2 && deg > p[i + 1][0]) i++;
  return i;
}

/** 平面の上で直線の壁までの距離 */
function straightFence(p: readonly [number, number][], deg: number): number {
  const i = pieceAt(p, deg);
  const [[a, ra], [b, rb]] = [p[i], p[i + 1]];
  const at = Math.max(a, Math.min(b, deg));
  const rad = Math.PI / 180;
  return (ra * rb * Math.sin((b - a) * rad)) / (ra * Math.sin((at - a) * rad) + rb * Math.sin((b - at) * rad));
}

/** 外野の壁を from から to まで描くときの方角。等分した n+1 か所に、壁の折れ目と高さの段を足す（折れ目のない球場は等分のまま） */
export function fencePhis(spec: StadiumSpec, from: number, to: number, n: number): number[] {
  const list = Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
  if (!spec.fenceLine && !spec.fenceTops) return list;
  const extra = [...(spec.fenceLine ?? []), ...(spec.fenceTops ?? [])].map(([deg]) => (deg * Math.PI) / 180).filter((phi) => phi > from && phi < to);
  return [...new Set([...list, ...extra])].sort((a, b) => a - b);
}

/**
 * フェアグラウンドの角度 φ（-45°〜+45°）におけるフェンスまでの距離。
 * 左中間・右中間のふくらみを測ってある球場はその曲線を、ほかは円弧に近い標準の曲線を使う。
 * 左右非対称球場（ヘンテコ球場など）にも完全対応。
 */
export function fenceDistance(spec: StadiumSpec, phiRad: number): number {
  if (spec.fenceLine) return straightFence(spec.fenceLine, (phiRad * 180) / Math.PI);
  const curve = spec.fenceCurve ?? FENCE_SHAPES[spec.name];
  if (curve) return measuredFence(spec, curve, (phiRad * 180) / Math.PI);
  const left = spec.leftFoulLine ?? spec.foulLine;
  const right = spec.rightFoulLine ?? spec.foulLine;
  // phiRad: -PI/4 (Left line) 〜 0 (Center) 〜 +PI/4 (Right line)
  // 左右対称かつ左右中間に自然なふくらみを持つ余弦カーブ（非対称球場では左右それぞれの翼距離へ滑らかに接続）
  const u = Math.min(1, Math.max(0, Math.abs(phiRad) / (Math.PI / 4)));
  const bulge = Math.pow(Math.cos((Math.PI / 2) * u), 0.90);
  const wing = phiRad < 0 ? left : right;
  return wing + (spec.center - wing) * bulge;
}

// ---------------------------------------------------------------------------
// 練習試合球場 ＆ レア球場 定義
// ---------------------------------------------------------------------------
export const PRACTICE_STADIUMS = {
  practiceA: {
    name: '練習試合用球場A（標準地方球場）',
    foulLine: 90.0,
    center: 120.0,
    fenceHeight: 2.0,
    kind: 'PRACTICE',
    dirtColor: 0x6b4f35,
    fenceColor: 0x1e3a8a,
    infieldSurface: 'DIRT',
    infieldSurfaceLabel: '土（茶系クレー）',
    foulTerritorySize: 'NORMAL',
    backstopDepthSize: 'NORMAL',
    backstopDistanceMeters: 18.5,
    note: '両翼90m・センター120m・フェンス2m。標準的な地方球場規格。',
  },
  practiceB: {
    name: '練習試合用球場B（狭小・高フェンス）',
    foulLine: 85.0,
    center: 118.0,
    fenceHeight: 3.0,
    kind: 'PRACTICE',
    dirtColor: 0x785338,
    fenceColor: 0x15803d,
    infieldSurface: 'DIRT',
    infieldSurfaceLabel: '土（赤茶クレー）',
    foulTerritorySize: 'NARROW',
    backstopDepthSize: 'NORMAL',
    backstopDistanceMeters: 18.0,
    note: '両翼85m・センター118m・フェンス3m。狭いがフェンスが高く直撃二塁打が頻発。',
  },
  schoolGround: {
    name: '学校の球場（校舎ビューグラウンド）',
    foulLine: 88.0,
    center: 116.0,
    fenceHeight: 2.2,
    isSchoolGround: true,
    kind: 'PRACTICE',
    dirtColor: 0x6b4f35,
    fenceColor: 0x334155,
    infieldSurface: 'DIRT',
    infieldSurfaceLabel: '土（外野まで全面）',
    foulTerritorySize: 'NARROW',
    backstopDepthSize: 'NARROW',
    backstopDistanceMeters: 16.0,
    note: '外野まで全面が土で、奥に校舎と防球ネットが見える学校グラウンド。',
  },
  rarePrison: {
    name: '牢獄球場（監獄スタジアム）',
    foulLine: 70.0,
    center: 100.0,
    fenceHeight: 20.0,
    isPrison: true,
    kind: 'RARE',
    dirtColor: 0x3e3835,
    fenceColor: 0x1e2124,
    infieldSurface: 'DIRT',
    infieldSurfaceLabel: '土（暗灰黒土）',
    foulTerritorySize: 'NARROW',
    backstopDepthSize: 'NARROW',
    backstopDistanceMeters: 15.0,
    note: '出現率1%！両翼70m・センター100mだがフェンス20mの超高壁要塞。',
  },
  rareDeep: {
    name: '縦長球場（オーバルスタジアム）',
    foulLine: 120.0,
    center: 126.0,
    fenceHeight: 1.5,
    kind: 'RARE',
    dirtColor: 0x5a4632,
    fenceColor: 0x1e3a8a,
    infieldSurface: 'DIRT',
    infieldSurfaceLabel: '土（暗茶クレー）',
    foulTerritorySize: 'WIDE',
    backstopDepthSize: 'WIDE',
    backstopDistanceMeters: 23.0,
    note: '出現率1%！両翼120m・センター126m・フェンス1.5m。ポール際本塁打はほぼ不可能。',
  },
  rareWeird: {
    name: 'ヘンテコ球場（極端左右非対称）',
    leftFoulLine: 100.0,
    center: 115.0,
    rightFoulLine: 70.0,
    foulLine: 85.0,
    fenceHeight: 3.0,
    kind: 'RARE',
    dirtColor: 0x6b4f35,
    fenceColor: 0xb45309,
    infieldSurface: 'DIRT',
    infieldSurfaceLabel: '土（茶クレー）',
    foulTerritorySize: 'NORMAL',
    backstopDepthSize: 'NORMAL',
    backstopDistanceMeters: 18.5,
    note: '出現率1%！左100m・センター115m・右70m。極端な左右非対称で左打者天国。',
  },
  rareNeedle: {
    name: '長細球場（ニードルスタジアム）',
    foulLine: 80.0,
    center: 150.0,
    fenceHeight: 2.0,
    kind: 'RARE',
    dirtColor: 0x5a4632,
    fenceColor: 0x1e3a8a,
    infieldSurface: 'DIRT',
    infieldSurfaceLabel: '土（暗茶クレー）',
    foulTerritorySize: 'NARROW',
    backstopDepthSize: 'NARROW',
    backstopDistanceMeters: 16.0,
    note: '出現率1%！両翼80m・センター150m。センターが超深遠な針状球場。',
  },
} as const satisfies Record<string, StadiumSpec>;

// ---------------------------------------------------------------------------
// 練習試合球場の抽選エンジン（レア球場 4種 各1%、通常3種 各32%）
// ---------------------------------------------------------------------------
export function choosePracticeStadium(rng: Rng, schoolName?: string): StadiumSpec {
  const roll = rng.float(0, 100);

  if (roll < 1.0) return { ...PRACTICE_STADIUMS.rarePrison };
  if (roll < 2.0) return { ...PRACTICE_STADIUMS.rareDeep };
  if (roll < 3.0) return { ...PRACTICE_STADIUMS.rareWeird };
  if (roll < 4.0) return { ...PRACTICE_STADIUMS.rareNeedle };

  if (roll < 36.0) return { ...PRACTICE_STADIUMS.practiceA };
  if (roll < 68.0) return { ...PRACTICE_STADIUMS.practiceB };

  const s: StadiumSpec = { ...PRACTICE_STADIUMS.schoolGround };
  if (schoolName) s.name = `${schoolName}グラウンド（校舎ビュー）`;
  return s;
}

// 土色・フェンス色パレット定数
const DIRT_BLACK_DEEP = 0x423328;   // 特製濃い黒土（甲子園・旭川等）
const DIRT_BLACK = 0x4b3b2f;        // 黒土
const DIRT_BLACK_MIX = 0x5d4939;    // 黒土混合・黒〜茶土
const DIRT_CLAY_BROWN = 0x7b5c3f;   // 茶系クレー
const DIRT_CLAY_LIGHT = 0x916e4b;   // 明茶クレー
const DIRT_ANTUCA = 0x9b4d32;       // 赤茶アンツーカー系土

const FENCE_GREEN_DEEP = 0x14532d;  // 濃緑（甲子園・ほっともっと等）
const FENCE_GREEN = 0x27573f;       // 標準グリーン
const FENCE_GREEN_DARK = 0x0f3d26;  // ダークグリーン（ZOZO等）
const FENCE_BLUE = 0x2b65a8;        // ブルー（神宮・横浜・こまち・水戸等）
const FENCE_BLUE_DARK = 0x2c4a84;   // 濃青（新潟ECO・沖縄那覇）
const FENCE_NAVY = 0x2b3a58;        // 濃紺（山日YBS）
const FENCE_PURPLE = 0x46304f;      // 南部紫（きたぎん）
const FENCE_GRAY = 0x64748b;        // コンクリート灰（津）

// ---------------------------------------------------------------------------
// 全国47都道府県 メイン球場 ＆ サブ球場マスタ（全47都道府県完全網羅）
// ---------------------------------------------------------------------------
export interface PrefStadiumPair {
  main: StadiumSpec;
  sub: StadiumSpec;
}

export const PREFECTURE_STADIUMS: Record<string, PrefStadiumPair> = {
  // === 北海道・東北 ===
  北海道: {
    main: {
      name: 'エスコンフィールドHOKKAIDO',
      capacity: 35000,
      foulLine: 97.0, center: 121.0, leftFoulLine: 97.0, rightFoulLine: 99.0, fenceHeight: 2.8,
      // 球団の座席図（縮尺の合った平面図）から読んだ折れ目。左中間は一段張り出し、中堅はまっすぐ、右翼は1本の長い直線
      fenceLine: [[-45, 97], [-41.3, 103.5], [-15.8, 118.5], [-9.8, 115.5], [-5.7, 121.6], [9.5, 122.7], [30, 104.1], [30.4, 102.6], [45, 99]], kind: 'OFFICIAL',
      fenceColor: 0x24282b, infieldSurface: 'NATURAL_GRASS', dirtColor: DIRT_ANTUCA,
      infieldSurfaceLabel: '天然芝（緑）＋赤褐色土', foulTerritorySize: 'NARROW', backstopDepthSize: 'NARROW', backstopDistanceMeters: 15.18,
      note: '天然芝＆約15.18mの極狭バックネット・左右非対称構造。',
    },
    sub: {
      name: '札幌市円山球場',
      capacity: 25000,
      foulLine: 98.0, center: 117.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK_MIX,
      infieldSurfaceLabel: '土（黒土混合）', foulTerritorySize: 'WIDE', backstopDepthSize: 'WIDE', backstopDistanceMeters: 20.0,
    },
  },
  青森県: {
    main: {
      name: '弘前市運動公園はるか夢球場',
      capacity: 15050,
      foulLine: 100.0, center: 122.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'ARTIFICIAL_TURF', dirtColor: DIRT_ANTUCA,
      infieldSurfaceLabel: '人工芝（緑・アンツーカー色）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
    sub: {
      name: '青森県営野球場',
      capacity: 21016,
      foulLine: 93, center: 121, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（クレー舗装・茶土）', foulTerritorySize: 'WIDE', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  岩手県: {
    main: {
      name: 'きたぎんボールパーク',
      capacity: 20000,
      foulLine: 100.0, center: 122.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_PURPLE, infieldSurface: 'ARTIFICIAL_TURF', dirtColor: DIRT_BLACK,
      infieldSurfaceLabel: '人工芝（緑）＋黒土混合土', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
      note: '南部紫グラデーションの外野フェンスが特徴。',
    },
    sub: {
      name: '花巻球場',
      capacity: 12000,
      foulLine: 92, center: 120, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK_MIX,
      infieldSurfaceLabel: '土（黒土混合）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  秋田県: {
    main: {
      name: 'こまちスタジアム',
      capacity: 25000,
      foulLine: 100, center: 122, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_BLUE, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_LIGHT,
      infieldSurfaceLabel: '土（クレー舗装・茶〜明茶）', foulTerritorySize: 'WIDE', backstopDepthSize: 'WIDE', backstopDistanceMeters: 20.0,
      note: '日本海ブルーの鮮やかな青フェンス。',
    },
    sub: {
      name: 'さきがけ八橋球場',
      capacity: 16421,
      foulLine: 100, center: 122, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（茶系クレー）', foulTerritorySize: 'WIDE', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  山形県: {
    main: {
      name: 'ヤマリョースタジアム山形',
      capacity: 25000,
      foulLine: 91.4, center: 120.0, fenceHeight: 2.5, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（クレー舗装・茶土）', foulTerritorySize: 'WIDE', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
      note: '両翼3.0m・中堅2.0mと部位によりフェンス高が異なる。',
    },
    sub: {
      name: '鶴岡ドリームスタジアム',
      foulLine: 97.6, center: 122, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（茶系クレー）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  宮城県: {
    main: {
      name: '楽天モバイルパーク宮城',
      capacity: 31272,
      foulLine: 100.1, center: 122.0, fenceHeight: 2.0, kind: 'OFFICIAL',
      fenceColor: 0x1c4a3e, infieldSurface: 'NATURAL_GRASS', dirtColor: DIRT_BLACK,
      infieldSurfaceLabel: '天然芝（緑）＋黒土', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.3,
      note: '2026年改修後2.0m（一部1.8m）フェンス・左中間110m／右中間112m。全面天然芝。',
      fenceCurve: [[-33, 104.5], [-22.5, 110], [-13, 117], [13, 118], [22.5, 112], [33, 105.5]],
    },
    sub: {
      name: '仙台市民球場',
      capacity: 10000,
      foulLine: 100.0, center: 122.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'ARTIFICIAL_TURF', dirtColor: DIRT_ANTUCA,
      infieldSurfaceLabel: '人工芝（緑）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  福島県: {
    main: {
      name: 'ヨークいわきスタジアム',
      capacity: 30000,
      foulLine: 100, center: 122, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_LIGHT,
      infieldSurfaceLabel: '土（クレー舗装・明茶）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 19.5,
    },
    sub: {
      name: '福島県営あづま球場',
      capacity: 30000,
      foulLine: 99.1, center: 122.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'ARTIFICIAL_TURF', dirtColor: DIRT_ANTUCA,
      infieldSurfaceLabel: '人工芝（赤土色の走路）', foulTerritorySize: 'WIDE', backstopDepthSize: 'WIDE', backstopDistanceMeters: 20.0,
    },
  },

  // === 関東・東京 ===
  茨城県: {
    main: {
      name: 'ノーブルホームスタジアム水戸',
      capacity: 20000,
      foulLine: 100.0, center: 122.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_BLUE, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK,
      infieldSurfaceLabel: '土（黒土・クレー）', foulTerritorySize: 'WIDE', backstopDepthSize: 'WIDE', backstopDistanceMeters: 20.0,
    },
    sub: {
      name: 'J:COMスタジアム土浦',
      capacity: 13240,
      foulLine: 99.1, center: 122.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（クレー茶土）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  栃木県: {
    main: {
      name: 'エイジェックスタジアム',
      capacity: 24000,
      foulLine: 95.0, center: 120.0, fenceHeight: 3.5, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（クレー舗装・茶土）', foulTerritorySize: 'WIDE', backstopDepthSize: 'WIDE', backstopDistanceMeters: 20.0,
    },
    sub: {
      name: '清原球場',
      capacity: 30000,
      foulLine: 98.0, center: 122.0, fenceHeight: 3.2, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'ARTIFICIAL_TURF', dirtColor: DIRT_ANTUCA,
      infieldSurfaceLabel: '人工芝（赤土色の走路）', foulTerritorySize: 'WIDE', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  群馬県: {
    main: {
      name: '上毛新聞敷島球場',
      capacity: 20934,
      foulLine: 98.6, center: 122.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK,
      infieldSurfaceLabel: '土（深めの黒土・クレー）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
    sub: {
      name: '高崎市城南球場',
      capacity: 12000,
      foulLine: 95.0, center: 120.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK_MIX,
      infieldSurfaceLabel: '土（黒土混合）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  埼玉県: {
    main: {
      name: '埼玉県営大宮公園野球場',
      capacity: 20500,
      foulLine: 99.0, center: 122.0, fenceHeight: 4.8, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK,
      infieldSurfaceLabel: '土（黒土・クレー）', foulTerritorySize: 'WIDE', backstopDepthSize: 'WIDE', backstopDistanceMeters: 20.0,
      note: '外野フェンス高4.8mの高壁地方球場。',
    },
    sub: {
      name: '上尾市民球場',
      capacity: 5500,
      foulLine: 95.0, center: 120.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（クレー茶土）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  千葉県: {
    main: {
      name: 'ZOZOマリンスタジアム',
      capacity: 29645,
      foulLine: 99.5, center: 122.0, fenceHeight: 3.3, kind: 'OFFICIAL',
      fenceColor: 0x1d3c6b, infieldSurface: 'ARTIFICIAL_TURF', dirtColor: DIRT_ANTUCA,
      infieldSurfaceLabel: '人工芝（緑・アンツーカー色）', foulTerritorySize: 'WIDE', backstopDepthSize: 'WIDE', backstopDistanceMeters: 19.0,
      fenceCurve: [[-22.5, 112.3], [22.5, 112.3]],
    },
    sub: {
      name: 'ゼットエーボールパーク',
      capacity: 9800,
      foulLine: 98.0, center: 122.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'ARTIFICIAL_TURF', dirtColor: DIRT_ANTUCA,
      infieldSurfaceLabel: '人工芝（赤土色の走路）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  東京都: {
    main: {
      name: '明治神宮野球場',
      capacity: 29943,
      foulLine: 97.5, center: 120.0, fenceHeight: 3.3, kind: 'OFFICIAL',
      fenceSolid: 1.8, fenceColor: 0x1d468c, infieldSurface: 'ARTIFICIAL_TURF', dirtColor: DIRT_ANTUCA,
      infieldSurfaceLabel: '人工芝（緑＋赤土アンツーカー色）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
      note: '東・西東京決勝＆明治神宮大会の舞台。ラバー1.8m＋網1.5m。',
      fenceCurve: [[-22.5, 112.3], [22.5, 112.3]],
    },
    sub: {
      name: 'スリーボンドスタジアム八王子',
      capacity: 11289,
      foulLine: 98.0, center: 122.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（茶系クレー）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  神奈川県: {
    main: {
      name: '横浜スタジアム',
      capacity: 35250,
      foulLine: 94.2, center: 118.0, fenceHeight: 5.0, kind: 'OFFICIAL',
      fenceSolid: 3, fenceColor: 0x1f3f80, infieldSurface: 'ARTIFICIAL_TURF', dirtColor: DIRT_ANTUCA,
      infieldSurfaceLabel: '人工芝（緑ストライプ＋アンツーカー）', foulTerritorySize: 'WIDE', backstopDepthSize: 'WIDE', backstopDistanceMeters: 23.8,
      note: '横浜ブルーの5.0mフェンス＆広いファウルグラウンド。',
      fenceCurve: [[-22.5, 111.4], [22.5, 111.4]],
    },
    sub: {
      name: 'サーティーフォー保土ケ谷球場',
      capacity: 14789,
      foulLine: 95.0, center: 120.0, fenceHeight: 3.2, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK_MIX,
      infieldSurfaceLabel: '土（黒土混合）', foulTerritorySize: 'WIDE', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 19.0,
    },
  },
  山梨県: {
    main: {
      name: '山日YBS球場',
      capacity: 19955,
      foulLine: 95.0, center: 122.0, fenceHeight: 2.5, kind: 'OFFICIAL',
      fenceColor: FENCE_NAVY, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（混合土・クレー茶土）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
    sub: {
      name: '富士北麓公園野球場',
      foulLine: 98.0, center: 122.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（黒〜茶クレー）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },

  // === 北信越・東海 ===
  新潟県: {
    main: {
      name: 'HARD OFF ECOスタジアム新潟',
      capacity: 30000,
      foulLine: 99.1, center: 122.0, fenceHeight: 3.1, kind: 'OFFICIAL',
      fenceColor: FENCE_BLUE_DARK, infieldSurface: 'ARTIFICIAL_TURF', dirtColor: DIRT_ANTUCA,
      infieldSurfaceLabel: '人工芝（緑・警告ゾーン赤）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
    sub: {
      name: '三条パール金属スタジアム',
      capacity: 14800,
      foulLine: 99.1, center: 122, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（クレー茶土）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  長野県: {
    main: {
      name: 'セキスイハイム松本スタジアム',
      capacity: 25000,
      foulLine: 99.1, center: 122.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（クレー舗装・茶土）', foulTerritorySize: 'WIDE', backstopDepthSize: 'WIDE', backstopDistanceMeters: 20.0,
    },
    sub: {
      name: '長野オリンピックスタジアム',
      capacity: 30000,
      foulLine: 99.1, center: 122.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'ARTIFICIAL_TURF', dirtColor: DIRT_ANTUCA,
      infieldSurfaceLabel: '人工芝（緑）', foulTerritorySize: 'WIDE', backstopDepthSize: 'WIDE', backstopDistanceMeters: 20.0,
    },
  },
  富山県: {
    main: {
      name: '富山市民球場アルペンスタジアム',
      capacity: 30003,
      foulLine: 99.1, center: 122.0, fenceHeight: 3.5, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'ARTIFICIAL_TURF', dirtColor: DIRT_ANTUCA,
      infieldSurfaceLabel: '人工芝（全面ロングパイル緑）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
    sub: {
      name: '高岡市営城光寺野球場',
      capacity: 8600,
      foulLine: 91, center: 122, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（クレー茶土）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  石川県: {
    main: {
      name: '石川県立野球場',
      capacity: 17126,
      foulLine: 91.4, center: 122.0, fenceHeight: 3.15, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK_MIX,
      infieldSurfaceLabel: '土（クレー舗装・黒土混合〜茶）', foulTerritorySize: 'WIDE', backstopDepthSize: 'WIDE', backstopDistanceMeters: 20.0,
    },
    sub: {
      name: '弁慶スタジアム',
      capacity: 6000,
      foulLine: 99.1, center: 122, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（クレー茶土）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  福井県: {
    main: {
      name: 'セーレン・ドリームスタジアム',
      capacity: 22000,
      foulLine: 100, center: 122, fenceHeight: 1.85, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（クレー舗装・茶土）', foulTerritorySize: 'WIDE', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
      note: 'フェンス1.85mと低めで長打が出やすい。',
    },
    sub: {
      name: '敦賀市総合運動公園野球場',
      foulLine: 98.0, center: 122.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（茶系クレー）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  静岡県: {
    main: {
      name: '静岡草薙球場',
      capacity: 21656,
      foulLine: 100, center: 122, fenceHeight: 3.2, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN_DARK, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK_MIX,
      infieldSurfaceLabel: '土（クレー舗装・黒土混合/茶）', foulTerritorySize: 'WIDE', backstopDepthSize: 'WIDE', backstopDistanceMeters: 21.0,
    },
    sub: {
      name: '浜松球場',
      capacity: 26000,
      foulLine: 99.1, center: 122, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（茶系クレー）', foulTerritorySize: 'WIDE', backstopDepthSize: 'WIDE', backstopDistanceMeters: 20.0,
    },
  },
  愛知県: {
    main: {
      name: '岡崎レッドダイヤモンドスタジアム',
      capacity: 20000,
      foulLine: 99.1, center: 126.0, fenceHeight: 2.8, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK_MIX,
      infieldSurfaceLabel: '土（黒土混合土）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
    sub: {
      name: '熱田愛知時計120スタジアム',
      capacity: 13000,
      foulLine: 91.4, center: 116.0, fenceHeight: 3.2, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（茶系クレー）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  岐阜県: {
    main: {
      name: 'ぎふしん長良川球場',
      capacity: 22030,
      foulLine: 97.6, center: 122.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK,
      infieldSurfaceLabel: '土（黒土）', foulTerritorySize: 'WIDE', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
    sub: {
      name: '大垣市営北公園野球場',
      capacity: 10000,
      foulLine: 92.0, center: 120.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（茶系クレー）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  三重県: {
    main: {
      name: '津球場公園内野球場',
      capacity: 8420,
      foulLine: 91.4, center: 120.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GRAY, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK,
      infieldSurfaceLabel: '土（黒土・クレー舗装）', foulTerritorySize: 'WIDE', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
    sub: {
      name: '四日市市営霞ヶ浦第一野球場',
      capacity: 7800,
      foulLine: 97.5, center: 120, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK_MIX,
      infieldSurfaceLabel: '土（黒土混合）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },

  // === 近畿 ===
  滋賀県: {
    main: {
      name: 'マイネットスタジアム皇子山',
      capacity: 15200,
      foulLine: 100, center: 122, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK_MIX,
      infieldSurfaceLabel: '土（黒土混合土）', foulTerritorySize: 'WIDE', backstopDepthSize: 'WIDE', backstopDistanceMeters: 20.0,
    },
    sub: {
      name: 'オセアンBC彦根球場',
      foulLine: 99.1, center: 122.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK_MIX,
      infieldSurfaceLabel: '土（黒土混合）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  京都府: {
    main: {
      name: 'わかさスタジアム京都',
      capacity: 20000,
      foulLine: 100, center: 117, fenceHeight: 4.4, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK_MIX,
      infieldSurfaceLabel: '土（クレー・黒土混合）', foulTerritorySize: 'WIDE', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 19.0,
    },
    sub: {
      name: '太陽が丘球場',
      capacity: 8000,
      foulLine: 91.4, center: 120.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（茶系クレー）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  大阪府: {
    main: {
      name: '大阪シティ信用金庫スタジアム',
      capacity: 10000,
      foulLine: 100, center: 122, fenceHeight: 3.2, kind: 'OFFICIAL',
      fenceColor: FENCE_NAVY, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK,
      infieldSurfaceLabel: '土（黒土）', foulTerritorySize: 'WIDE', backstopDepthSize: 'WIDE', backstopDistanceMeters: 20.0,
    },
    sub: {
      name: '南港中央野球場',
      capacity: 10000,
      foulLine: 98.0, center: 122.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'ARTIFICIAL_TURF', dirtColor: DIRT_ANTUCA,
      infieldSurfaceLabel: '人工芝（緑）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  兵庫県: {
    main: {
      name: 'ほっともっとフィールド神戸',
      capacity: 35000,
      foulLine: 99.1, center: 122.0, fenceHeight: 2.4, kind: 'OFFICIAL',
      fenceColor: 0x1e4f3c, infieldSurface: 'NATURAL_GRASS', dirtColor: DIRT_BLACK,
      infieldSurfaceLabel: '天然芝（緑）＋ベース黒土', foulTerritorySize: 'WIDE', backstopDepthSize: 'WIDE', backstopDistanceMeters: 21.0,
      note: '美しい全面天然芝＆広大なファウルグラウンド。',
    },
    sub: {
      name: '明石トーカロ球場',
      capacity: 12000,
      foulLine: 100, center: 122, fenceHeight: 3.2, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK,
      infieldSurfaceLabel: '土（黒土）', foulTerritorySize: 'WIDE', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  奈良県: {
    main: {
      name: 'さとやくスタジアム',
      capacity: 9347,
      foulLine: 93.0, center: 120.0, fenceHeight: 2.3, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK,
      infieldSurfaceLabel: '土（黒土・クレー）', foulTerritorySize: 'NARROW', backstopDepthSize: 'NARROW', backstopDistanceMeters: 16.5,
    },
    sub: {
      name: '大和郡山市営球場',
      capacity: 8310,
      foulLine: 91.4, center: 118.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（茶系クレー）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.0,
    },
  },
  和歌山県: {
    main: {
      name: '紀三井寺公園野球場',
      capacity: 15477,
      foulLine: 98.0, center: 120.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK_MIX,
      infieldSurfaceLabel: '土（黒土6:砂4混合土）', foulTerritorySize: 'WIDE', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
    sub: {
      name: '上富田スポーツセンター野球場',
      foulLine: 98.0, center: 122.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（クレー茶土）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },

  // === 中国・四国 ===
  鳥取県: {
    main: {
      name: 'ヤマタスポーツパーク野球場',
      capacity: 11000,
      foulLine: 98.0, center: 122.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（クレー舗装・茶土）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
    sub: {
      name: 'どらドラパーク米子市民球場',
      capacity: 14000,
      foulLine: 92, center: 120, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（茶系クレー）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  島根県: {
    main: {
      name: '島根県立浜山公園野球場',
      capacity: 12000,
      foulLine: 98, center: 122, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK_MIX,
      infieldSurfaceLabel: '土（黒土混合土）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
    sub: {
      name: '松江市営野球場',
      capacity: 14951,
      foulLine: 92.0, center: 120.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（茶系クレー）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  岡山県: {
    main: {
      name: '倉敷マスカットスタジアム',
      capacity: 30494,
      foulLine: 99.1, center: 122.0, fenceHeight: 4.4, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK_MIX,
      infieldSurfaceLabel: '土（黒土混合・クレー）', foulTerritorySize: 'WIDE', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
    sub: {
      name: 'エイコンスタジアム',
      foulLine: 91, center: 122, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（クレー茶土）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  広島県: {
    main: {
      name: 'MAZDA Zoom-Zoom スタジアム',
      capacity: 33000,
      foulLine: 101.0, center: 122.0, leftFoulLine: 101.0, rightFoulLine: 100.0, fenceHeight: 3.6, fenceHeights: [3.6, 2.5, 3.3], kind: 'OFFICIAL',
      fenceColor: 0x1f3a30, infieldSurface: 'NATURAL_GRASS', dirtColor: DIRT_ANTUCA,
      infieldSurfaceLabel: '天然芝（緑）＋赤茶アンツーカー', foulTerritorySize: 'NARROW', backstopDepthSize: 'NARROW', backstopDistanceMeters: 18.3,
      note: '天然芝＆極狭ファウル・バックネット近接・左3.6/中2.5/右3.3m壁。',
    },
    sub: {
      name: 'ぶんちゃんしまなみ球場',
      capacity: 16000,
      foulLine: 96, center: 120, fenceHeight: 3.2, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK_MIX,
      infieldSurfaceLabel: '土（黒土混合）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  山口県: {
    main: {
      name: '山口マツダ西京きずなスタジアム',
      capacity: 15000,
      foulLine: 100.0, center: 122.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK_MIX,
      infieldSurfaceLabel: '土（クレー舗装・黒〜茶土）', foulTerritorySize: 'WIDE', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
    sub: {
      name: 'ユーピーアールスタジアム',
      capacity: 13000,
      foulLine: 100, center: 122, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（クレー茶土）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  徳島県: {
    main: {
      name: 'むつみスタジアム',
      capacity: 15976,
      foulLine: 100.0, center: 116.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_BLUE_DARK, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（クレー舗装・茶土）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
    sub: {
      name: 'オロナミンC球場',
      capacity: 18600,
      foulLine: 99.1, center: 122.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（茶系クレー）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  香川県: {
    main: {
      name: 'レクザムスタジアム',
      capacity: 22000,
      foulLine: 96, center: 122, fenceHeight: 2.65, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN_DEEP, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK_MIX,
      infieldSurfaceLabel: '土（クレー舗装・黒〜茶土）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
      note: '条例により外野フェンスを緑色に固定（2.65m）。',
    },
    sub: {
      name: 'レクザムボールパーク丸亀',
      capacity: 10000,
      foulLine: 100.0, center: 122.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK_MIX,
      infieldSurfaceLabel: '土（黒土混合）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  愛媛県: {
    main: {
      name: '坊っちゃんスタジアム',
      foulLine: 99.1, center: 122.0, fenceHeight: 4.9, kind: 'OFFICIAL',
      fenceColor: FENCE_BLUE_DARK, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK_MIX,
      infieldSurfaceLabel: '土（黒土混合土）', foulTerritorySize: 'WIDE', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
      note: '高め4.9m外野フェンス＆スタンド青統一。',
    },
    sub: {
      name: 'マドンナスタジアム',
      foulLine: 99.1, center: 122, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（クレー茶土）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  高知県: {
    main: {
      name: '高知県立春野運動公園野球場',
      capacity: 15988,
      foulLine: 100, center: 122, fenceHeight: 3.7, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK_MIX,
      infieldSurfaceLabel: '土（黒土混合・クレー）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
    sub: {
      name: '高知市野球場',
      capacity: 6000,
      foulLine: 96.0, center: 121.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（茶系クレー）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },

  // === 九州・沖縄 ===
  福岡県: {
    main: {
      name: '北九州市民球場',
      capacity: 20000,
      foulLine: 92.0, center: 119.0, fenceHeight: 5.2, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK_MIX,
      infieldSurfaceLabel: '土（混合土・茶〜黒土）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
      note: '2014年嵩上げネット含め5.2mの超高フェンス。',
    },
    sub: {
      name: '春日公園野球場',
      capacity: 10000,
      foulLine: 93.0, center: 120.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（クレー茶土）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  佐賀県: {
    main: {
      name: 'さがみどりの森球場',
      capacity: 16532,
      foulLine: 99.1, center: 122, fenceHeight: 3.2, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_LIGHT,
      infieldSurfaceLabel: '土（プレミックスクレイ明茶）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
    sub: {
      name: '鳥栖市民球場',
      capacity: 5300,
      foulLine: 91.4, center: 120.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（クレー茶土）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  長崎県: {
    main: {
      name: '長崎ビッグNスタジアム',
      foulLine: 99.1, center: 122.0, fenceHeight: 3.9, kind: 'OFFICIAL',
      fenceColor: FENCE_NAVY, infieldSurface: 'ARTIFICIAL_TURF', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '人工芝（緑）＋一部クレー土', foulTerritorySize: 'WIDE', backstopDepthSize: 'WIDE', backstopDistanceMeters: 20.0,
    },
    sub: {
      name: '佐世保市総合グラウンド野球場',
      capacity: 12000,
      foulLine: 91.4, center: 120.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（茶系クレー）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  熊本県: {
    main: {
      name: 'リブワーク藤崎台球場',
      capacity: 24000,
      foulLine: 99.1, center: 122, fenceHeight: 1.8, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK_MIX,
      infieldSurfaceLabel: '土（クレー舗装・茶〜黒土）', foulTerritorySize: 'WIDE', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
      note: 'フェンス1.8m（バックスクリーン横大楠部2.2m）の低フェンス球場。',
    },
    sub: {
      name: '県南運動公園野球場',
      foulLine: 95.0, center: 120.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（茶系クレー）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  大分県: {
    main: {
      name: '別大興産スタジアム',
      capacity: 15500,
      foulLine: 99.1, center: 122.0, fenceHeight: 2.2, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_LIGHT,
      infieldSurfaceLabel: '土（クレー舗装・明茶〜茶土）', foulTerritorySize: 'WIDE', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
    sub: {
      name: '臼杵市民球場',
      foulLine: 92.0, center: 120.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（茶系クレー）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  宮崎県: {
    main: {
      name: 'ひなたサンマリンスタジアム宮崎',
      capacity: 30000,
      foulLine: 100.0, center: 122.0, fenceHeight: 3.4, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN_DEEP, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK_MIX,
      infieldSurfaceLabel: '土（混合土：黒土・クレー）', foulTerritorySize: 'WIDE', backstopDepthSize: 'WIDE', backstopDistanceMeters: 20.0,
    },
    sub: {
      name: 'ひなたアイビースタジアム',
      capacity: 11000,
      foulLine: 99.1, center: 122.0, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK_MIX,
      infieldSurfaceLabel: '土（黒土混合）', foulTerritorySize: 'WIDE', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 19.0,
    },
  },
  鹿児島県: {
    main: {
      name: '平和リース球場',
      // 一塁側の上から、三塁側の後ろの桜島を望む
      feature: { label: '桜島', pos: [84, 40, -30], at: [-334, 34, 58], fov: 34 },
      capacity: 21000,
      foulLine: 98.0, center: 122.0, fenceHeight: 3.2, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK_MIX,
      infieldSurfaceLabel: '土（黒土混合土）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
    sub: {
      name: '鴨池市民球場',
      capacity: 7000,
      foulLine: 93, center: 120, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_CLAY_BROWN,
      infieldSurfaceLabel: '土（茶系クレー）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
  沖縄県: {
    main: {
      name: '沖縄セルラースタジアム那覇',
      capacity: 30000,
      foulLine: 100.0, center: 122.0, fenceHeight: 3.2, kind: 'OFFICIAL',
      fenceColor: FENCE_BLUE_DARK, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK,
      infieldSurfaceLabel: '土（黒土7:砂3混合土）', foulTerritorySize: 'WIDE', backstopDepthSize: 'WIDE', backstopDistanceMeters: 20.0,
      note: 'ブルー系ラバーフェンス＆黒土7:砂3の柔らか内野。',
    },
    sub: {
      name: 'コザしんきんスタジアム',
      capacity: 15000,
      foulLine: 100, center: 122, fenceHeight: 3.0, kind: 'OFFICIAL',
      fenceColor: FENCE_GREEN, infieldSurface: 'DIRT', dirtColor: DIRT_BLACK_MIX,
      infieldSurfaceLabel: '土（黒土混合）', foulTerritorySize: 'NORMAL', backstopDepthSize: 'NORMAL', backstopDistanceMeters: 18.5,
    },
  },
};

export const STADIUMS = {
  koshien: {
    name: '阪神甲子園球場',
    capacity: 47400,
    foulLine: 95.0,
    center: 118.0,
    fenceHeight: 2.6,
    kind: 'OFFICIAL',
    dirtColor: DIRT_BLACK_DEEP,
    fenceColor: 0x17544a,
    infieldSurface: 'DIRT',
    infieldSurfaceLabel: '土（特製濃い黒土）',
    foulTerritorySize: 'WIDE',
    backstopDepthSize: 'WIDE',
    backstopDistanceMeters: 18.0,
    note: '春・夏の全国大会開催。特製濃い黒土・濃緑フェンス・伝統の浜風。',
    fenceCurve: [[-41.5, 103.3], [-38, 108.7], [-33, 113.5], [-28, 116.5], [-15, 118], [15, 118], [28, 116.5], [33, 113.5], [38, 108.7], [41.5, 103.3]],
  },
  jingu: {
    name: '明治神宮野球場',
    capacity: 29943,
    foulLine: 97.5,
    center: 120.0,
    fenceHeight: 3.3,
    kind: 'OFFICIAL',
    dirtColor: DIRT_ANTUCA,
    fenceSolid: 1.8,
    fenceColor: 0x1d468c,
    infieldSurface: 'ARTIFICIAL_TURF',
    infieldSurfaceLabel: '人工芝（緑＋赤土アンツーカー色）',
    foulTerritorySize: 'NORMAL',
    backstopDepthSize: 'NORMAL',
    backstopDistanceMeters: 18.5,
    note: '秋季明治神宮野球大会＆東京決勝の舞台。学生野球の聖地。',
    fenceCurve: [[-22.5, 112.3], [22.5, 112.3]],
  },
  asahikawa: {
    name: '旭川スタルヒン球場',
    capacity: 25000,
    foulLine: 95,
    center: 120.0,
    fenceHeight: 3.0,
    kind: 'OFFICIAL',
    dirtColor: DIRT_BLACK,
    fenceColor: FENCE_GREEN,
    infieldSurface: 'DIRT',
    infieldSurfaceLabel: '土（黒土）',
    foulTerritorySize: 'WIDE',
    backstopDepthSize: 'WIDE',
    backstopDistanceMeters: 20.0,
    note: '北北海道大会決勝メイン球場。',
  },
  localA: PRACTICE_STADIUMS.practiceA,
  localB: PRACTICE_STADIUMS.practiceB,
} as const satisfies Record<string, StadiumSpec>;

for (const s of [...Object.values(STADIUMS), ...Object.values(PREFECTURE_STADIUMS).flatMap((p) => [p.main, p.sub])]) applyFence(s);

export interface StadiumCatalogEntry {
  key: string;
  category: '国内プロ（将来用）' | '海外・MLB（ア・リーグ）' | '海外・MLB（ナ・リーグ）' | '練習・レア' | '全国聖地' | '北海道・東北' | '関東・東京' | '北信越・東海' | '近畿' | '中国・四国' | '九州・沖縄';
  prefecture: string;
  roleLabel: '練習' | 'レア' | '全国' | 'メイン' | 'サブ' | '予選' | 'MLB' | '将来用';
  spec: StadiumSpec;
}

/**
 * 全47都道府県（メイン・サブ）・全国聖地・練習試合＆レア球場の統合カタログ一覧を返す。
 * デバッグ画面からの全球場選択UIなどに利用。
 */
export function getAllStadiumCatalog(): StadiumCatalogEntry[] {
  const entries: StadiumCatalogEntry[] = [
    { key: 'practiceA', category: '練習・レア', prefecture: '練習試合', roleLabel: '練習', spec: PRACTICE_STADIUMS.practiceA },
    { key: 'practiceB', category: '練習・レア', prefecture: '練習試合', roleLabel: '練習', spec: PRACTICE_STADIUMS.practiceB },
    { key: 'schoolGround', category: '練習・レア', prefecture: '練習試合', roleLabel: '練習', spec: PRACTICE_STADIUMS.schoolGround },
    { key: 'rarePrison', category: '練習・レア', prefecture: 'レア球場', roleLabel: 'レア', spec: PRACTICE_STADIUMS.rarePrison },
    { key: 'rareDeep', category: '練習・レア', prefecture: 'レア球場', roleLabel: 'レア', spec: PRACTICE_STADIUMS.rareDeep },
    { key: 'rareWeird', category: '練習・レア', prefecture: 'レア球場', roleLabel: 'レア', spec: PRACTICE_STADIUMS.rareWeird },
    { key: 'rareNeedle', category: '練習・レア', prefecture: 'レア球場', roleLabel: 'レア', spec: PRACTICE_STADIUMS.rareNeedle },
    { key: 'koshien', category: '全国聖地', prefecture: '全国大会', roleLabel: '全国', spec: STADIUMS.koshien },
    { key: 'north_hokkaido_asahikawa', category: '北海道・東北', prefecture: '北海道(北)', roleLabel: 'メイン', spec: STADIUMS.asahikawa },
  ];

  const getRegionCat = (pref: string): StadiumCatalogEntry['category'] => {
    const d = getDistrictName(pref);
    if (d === '北海道' || d === '東北') return '北海道・東北';
    if (d === '関東' || d === '東京') return '関東・東京';
    if (d === '北信越' || d === '東海') return '北信越・東海';
    if (d === '近畿') return '近畿';
    if (d === '中国' || d === '四国') return '中国・四国';
    return '九州・沖縄';
  };

  for (const [pref, pair] of Object.entries(PREFECTURE_STADIUMS)) {
    const category = getRegionCat(pref);
    entries.push({
      key: `pref_${pref}_main`,
      category,
      prefecture: pref === '北海道' ? '北海道(南)' : pref,
      roleLabel: 'メイン',
      spec: pair.main,
    });
    entries.push({
      key: `pref_${pref}_sub`,
      category,
      prefecture: pref,
      roleLabel: 'サブ',
      spec: pair.sub,
    });
    for (const venue of VENUES) {
      if (venue.prefecture !== pref) continue;
      entries.push({ key: `venue_${venue.spec.name}`, category, prefecture: pref, roleLabel: '予選', spec: venue.spec });
    }
  }
  // 神宮は東京都のメイン球場（東・西東京大会の準決勝・決勝）でもある。名前でまとめる画面で東京都の側が残るよう、後に置く
  entries.push({ key: 'jingu', category: '全国聖地', prefecture: '全国大会', roleLabel: '全国', spec: STADIUMS.jingu });

  for (const park of FUTURE_PARKS) {
    entries.push({ key: `future_${park.id}`, category: '国内プロ（将来用）', prefecture: '国内プロ（将来用）', roleLabel: '将来用', spec: park.spec });
  }
  for (const park of MLB_PARKS) {
    const name = park.league === 'AL' ? 'ア・リーグ' : 'ナ・リーグ';
    entries.push({ key: `mlb_${park.id}`, category: `海外・MLB（${name}）`, prefecture: `MLB ${name}`, roleLabel: 'MLB', spec: park.spec });
  }
  return entries;
}

// ---------------------------------------------------------------------------
// 秋季地区大会 10ブロック ＆ 持ち回り当番県定義
// ---------------------------------------------------------------------------
export const DISTRICT_PREFECTURES: Record<string, string[]> = {
  北海道: ['北海道'],
  東北: ['青森県', '岩手県', '秋田県', '山形県', '宮城県', '福島県'],
  関東: ['茨城県', '栃木県', '群馬県', '埼玉県', '千葉県', '神奈川県', '山梨県'],
  東京: ['東京都'],
  北信越: ['新潟県', '長野県', '富山県', '石川県', '福井県'],
  東海: ['静岡県', '愛知県', '岐阜県', '三重県'],
  近畿: ['滋賀県', '京都府', '大阪府', '兵庫県', '奈良県', '和歌山県'],
  中国: ['鳥取県', '島根県', '岡山県', '広島県', '山口県'],
  四国: ['徳島県', '香川県', '愛媛県', '高知県'],
  九州: ['福岡県', '佐賀県', '長崎県', '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県'],
};

/** 所属都道府県から秋季地区ブロック名を取得 */
export function getDistrictName(prefecture: string): string {
  for (const [dist, prefs] of Object.entries(DISTRICT_PREFECTURES)) {
    if (prefs.includes(prefecture)) return dist;
  }
  return '九州';
}

export type MatchKind = 'OFFICIAL' | 'PRACTICE' | 'KOSHIEN' | 'DISTRICT' | 'JINGU';

/**
 * 試合タイプ・都道府県・ラウンドに応じた球場選定
 * - 春・夏・秋の県大会: その県のメイン球場（準決・決勝）またはサブ球場（1回戦〜準々決勝）。
 *   earlyRound を渡すと（1〜4回戦）、サブ球場と、過去10年に予選で使われた県内の球場から選ぶ
 * - 夏・春の全国大会: 阪神甲子園球場
 * - 秋季地区大会: 地区内の県で持ち回り。当番県のメイン球場（準決・決勝）またはサブ球場
 * - 明治神宮野球大会: 明治神宮野球場
 * - 練習試合: 通常3種（各32%）＋レア4種（各1%）
 */
export function chooseMatchStadium(
  kind: MatchKind,
  prefecture: string,
  isFinalOrSemi: boolean,
  rng: Rng,
  schoolName?: string,
  hostPrefecture?: string,
  earlyRound = false,
): StadiumSpec {
  if (kind === 'KOSHIEN') {
    return { ...STADIUMS.koshien };
  }
  if (kind === 'JINGU') {
    return { ...STADIUMS.jingu };
  }
  if (kind === 'DISTRICT') {
    const targetPref = hostPrefecture ?? prefecture;
    const pair = PREFECTURE_STADIUMS[targetPref] ?? PREFECTURE_STADIUMS['福岡県'];
    return isFinalOrSemi ? { ...pair.main } : { ...pair.sub };
  }
  if (kind === 'PRACTICE') {
    return choosePracticeStadium(rng, schoolName);
  }
  // OFFICIAL (地方予選)
  const pair = PREFECTURE_STADIUMS[prefecture] ?? PREFECTURE_STADIUMS['福岡県'];
  if (earlyRound && !isFinalOrSemi) {
    const pool = [pair.sub, ...VENUES.filter((v) => v.prefecture === prefecture).map((v) => v.spec)];
    return { ...pool[Math.min(pool.length - 1, Math.floor(rng.float(0, pool.length)))] };
  }
  return isFinalOrSemi ? { ...pair.main } : { ...pair.sub };
}

// ---------------------------------------------------------------------------
// 3D球場ビルダー（Three.js）
// ---------------------------------------------------------------------------
export function buildStadium(spec: StadiumSpec): THREE.Group {
  const group = new THREE.Group();

  // 外周の地面
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(500, 500),
    new THREE.MeshLambertMaterial({ color: 0x4a7a3a }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  group.add(ground);

  // 外野芝（扇形：原点→フェンス曲線）
  const N = 64;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  for (let i = 0; i <= N; i++) {
    const phi = -Math.PI / 4 + (Math.PI / 2) * (i / N);
    const r = fenceDistance(spec, phi);
    shape.lineTo(r * Math.sin(phi), r * Math.cos(phi));
  }
  shape.lineTo(0, 0);
  const grass = new THREE.Mesh(
    new THREE.ShapeGeometry(shape),
    new THREE.MeshLambertMaterial({ color: 0x3f8f3a, side: THREE.DoubleSide }),
  );
  grass.rotation.x = -Math.PI / 2;
  group.add(grass);

  // 内野土
  const dirtCol = spec.dirtColor ?? (spec.isPrison ? 0x3e3835 : 0x6b4f35);
  const dirtMat = new THREE.MeshLambertMaterial({ color: dirtCol });
  const infield = new THREE.Mesh(new THREE.CircleGeometry(28.5, 48, Math.PI / 4, Math.PI / 2), dirtMat);
  infield.rotation.x = -Math.PI / 2;
  infield.position.y = 0.01;
  group.add(infield);

  // 内野芝ダイヤモンド
  const diamondShape = new THREE.Shape();
  const b = BASE_DISTANCE;
  diamondShape.moveTo(0, 0.0);
  diamondShape.lineTo(b / Math.SQRT2, b / Math.SQRT2);
  diamondShape.lineTo(0, b * Math.SQRT2);
  diamondShape.lineTo(-b / Math.SQRT2, b / Math.SQRT2);
  diamondShape.lineTo(0, 0);
  const diamond = new THREE.Mesh(
    new THREE.ShapeGeometry(diamondShape),
    new THREE.MeshLambertMaterial({ color: 0x3f8f3a, side: THREE.DoubleSide }),
  );
  diamond.rotation.x = -Math.PI / 2;
  diamond.position.y = 0.02;
  group.add(diamond);

  // ベース
  const baseMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const bases: [number, number][] = [
    [b / Math.SQRT2, b / Math.SQRT2],
    [0, b * Math.SQRT2],
    [-b / Math.SQRT2, b / Math.SQRT2],
  ];
  for (const [x, y] of bases) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.1, 0.38), baseMat);
    m.position.copy(toThree(x, y, 0.06));
    group.add(m);
  }
  const home = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.1, 5), baseMat);
  home.position.copy(toThree(0, 0, 0.06));
  group.add(home);

  // マウンド
  const mound = new THREE.Mesh(
    new THREE.CylinderGeometry(2.74, 2.74, 0.25, 32),
    dirtMat,
  );
  mound.position.copy(toThree(0, MOUND_DISTANCE, 0.12));
  group.add(mound);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.05, 0.15), baseMat);
  plate.position.copy(toThree(0, MOUND_DISTANCE, 0.26));
  group.add(plate);

  // バッターボックス
  const boxMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const side of [-1, 1]) {
    const box = new THREE.Mesh(new THREE.PlaneGeometry(1.22, 1.83), boxMat);
    box.rotation.x = -Math.PI / 2;
    box.position.copy(toThree(side * 1.0, 0, 0.03));
    group.add(box);
    const inner = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.71), dirtMat);
    inner.rotation.x = -Math.PI / 2;
    inner.position.copy(toThree(side * 1.0, 0, 0.035));
    group.add(inner);
  }

  // 外野フェンス
  const positions: number[] = [];
  const indices: number[] = [];
  const hFence = spec.fenceHeight;

  for (let i = 0; i <= N; i++) {
    const phi = -Math.PI / 4 + (Math.PI / 2) * (i / N);
    const r = fenceDistance(spec, phi);
    const x = r * Math.sin(phi);
    const y = r * Math.cos(phi);
    const lo = toThree(x, y, 0);
    const hi = toThree(x, y, hFence);
    positions.push(lo.x, lo.y, lo.z, hi.x, hi.y, hi.z);
    if (i < N) {
      const k = i * 2;
      indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const fenceGeo = new THREE.BufferGeometry();
  fenceGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  fenceGeo.setIndex(indices);
  fenceGeo.computeVertexNormals();

  const fenceCol = spec.fenceColor ?? (spec.isPrison ? 0x22262c : 0x1e3a8a);
  const fence = new THREE.Mesh(
    fenceGeo,
    new THREE.MeshLambertMaterial({ color: fenceCol, side: THREE.DoubleSide }),
  );
  group.add(fence);

  // ファウルライン
  const lineMat = new THREE.LineBasicMaterial({ color: 0xffffff });
  for (const sign of [-1, 1]) {
    const end = fenceDistance(spec, (sign * Math.PI) / 4);
    const pts = [toThree(0, 0, 0.05), toThree(sign * end * Math.SQRT1_2, end * Math.SQRT1_2, 0.05)];
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMat));
  }

  // -------------------------------------------------------------
  // ギミックA：学校の球場（奥に3階建て校舎が見える）
  // -------------------------------------------------------------
  if (spec.isSchoolGround) {
    const schoolGroup = new THREE.Group();
    // 校舎本体（幅70m、高さ16m、奥行き12m）
    const bldgGeo = new THREE.BoxGeometry(70, 16, 12);
    const bldgMat = new THREE.MeshLambertMaterial({ color: 0xf3ede2 });
    const bldg = new THREE.Mesh(bldgGeo, bldgMat);
    bldg.position.set(0, 8, -(spec.center + 24));
    schoolGroup.add(bldg);

    // 校舎屋根
    const roofGeo = new THREE.BoxGeometry(72, 1.2, 14);
    const roofMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.set(0, 16.6, -(spec.center + 24));
    schoolGroup.add(roof);

    // 教室窓列
    const winMat = new THREE.MeshBasicMaterial({ color: 0x93c5fd });
    for (let floor = 0; floor < 3; floor++) {
      for (let col = -6; col <= 6; col++) {
        const win = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2.4), winMat);
        win.position.set(col * 5.0, 3.5 + floor * 4.8, -(spec.center + 17.9));
        schoolGroup.add(win);
      }
    }

    // 防球ネット（高さ12m）
    const netGeo = new THREE.PlaneGeometry(80, 12);
    const netMat = new THREE.MeshBasicMaterial({ color: 0x334155, wireframe: true });
    const net = new THREE.Mesh(netGeo, netMat);
    net.position.set(0, 6, -(spec.center + 4));
    schoolGroup.add(net);

    group.add(schoolGroup);
  }

  // -------------------------------------------------------------
  // ギミックB：牢獄球場（20m鉄格子・要塞支柱）
  // -------------------------------------------------------------
  if (spec.isPrison) {
    const prisonPillars = new THREE.Group();
    const pillarMat = new THREE.MeshLambertMaterial({ color: 0x181a1e });
    for (let i = 0; i <= 16; i++) {
      const phi = -Math.PI / 4 + (Math.PI / 2) * (i / 16);
      const r = fenceDistance(spec, phi);
      const x = r * Math.sin(phi);
      const y = r * Math.cos(phi);
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 21, 8), pillarMat);
      pillar.position.copy(toThree(x, y, 10.5));
      prisonPillars.add(pillar);
    }
    group.add(prisonPillars);
  }

  // ライティング
  group.add(new THREE.AmbientLight(0xffffff, 0.78));
  const sun = new THREE.DirectionalLight(0xffffff, 0.92);
  sun.position.set(-40, 80, 40);
  group.add(sun);

  return group;
}

// ===========================================================================
// 3D描画・打球物理・野手移動で完全共有するスタジアム壁・金網・スタンド幾何学関数
// ===========================================================================

/** 直接捕球・フェンス際ジャンピング／見送り野手の最小クリアランス（伸ばしたグラブ・足先が壁を貫通しない限界距離） */
export const FIELDER_CLEARANCE_CATCH_M = 0.65;

/** カバー・バックアップ野手のフェンス激突回避クリアランス */
export const FIELDER_CLEARANCE_BACKUP_M = 0.95;

export type SideLine = [number, number][];

/** ベンチの前のまん中の、ライン沿いの位置 m */
const DUGOUT_MID_S = 17.5;
const sideLines = new Map<string, SideLine>();

/** 折れ目から離れた所の壁がまっすぐになるよう、長い辺の両端の近くに点を足す */
function straightRuns(line: SideLine): SideLine {
  const near = 2.5;
  return line.flatMap(([s, p], i): SideLine => {
    const next = line[i + 1];
    const len = next ? next[0] - s : 0;
    if (len < near * 2.4) return [[s, p]];
    const on = (d: number): [number, number] => [s + d, p + ((next[1] - p) * d) / len];
    return [[s, p], on(near), on(len - near)];
  });
}

/**
 * 測った点（groundFoul.ts の sides）を通る側壁の線。
 * ベンチの前（s=26.5 まで）はまっすぐで、その先は、測った点の間を行き過ぎずになめらかにつなぐ
 */
function sideLine(wide: number, at: number[], lineLen: number, end: number, drawn?: SideLine): SideLine {
  const key = `${wide}/${at.join('/')}/${lineLen}/${drawn?.join('/') ?? ''}`;
  const known = sideLines.get(key);
  if (known) return known;
  const knots = drawn ? straightRuns([...drawn.filter(([s]) => s < end - 1), [end, at[5]]]) : FOUL_KNOTS.map((k, i) => [i === 5 ? end : k < 0 ? lineLen + k : k, at[i]] as [number, number])
    .filter(([s], i, all) => i === 0 || i === 5 || (s > all[i - 1][0] + 3 && s < end - 1));
  const h = knots.slice(1).map(([s], i) => s - knots[i][0]);
  const g = knots.slice(1).map(([, p], i) => (p - knots[i][1]) / h[i]);
  const first = (at[0] - wide) / (FOUL_KNOTS[0] - BACK_WALL_JOIN_S);
  const slope = knots.map((_, i) => {
    if (i === 0) return g[0] > 0 ? Math.min(Math.max(first, 0), 3 * g[0]) : Math.max(Math.min(first, 0), 3 * g[0]);
    if (i === knots.length - 1) return g[i - 1] * 1.3;
    if (g[i - 1] * g[i] <= 0) return 0;
    const [a, b] = [2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]];
    return (a + b) / (a / g[i - 1] + b / g[i]);
  });
  const out: SideLine = [[BACK_WALL_JOIN_S, wide], knots[0]];
  for (let i = 0; i < h.length; i++) {
    const n = Math.max(1, Math.ceil(h[i] / (i > h.length - 3 ? 1.2 : 3)));
    for (let j = 1; j <= n; j++) {
      const t = j / n;
      const [t2, t3] = [t * t, t * t * t];
      out.push([knots[i][0] + h[i] * t, (2 * t3 - 3 * t2 + 1) * knots[i][1] + (t3 - 2 * t2 + t) * h[i] * slope[i] + (3 * t2 - 2 * t3) * knots[i + 1][1] + (t3 - t2) * h[i] * slope[i + 1]]);
    }
  }
  sideLines.set(key, out);
  return out;
}

function lineAt(line: SideLine, s: number): number {
  let [lo, hi] = [0, line.length - 1];
  if (s <= line[0][0]) return line[0][1];
  if (s >= line[hi][0]) return line[hi][1];
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (line[mid][0] <= s) lo = mid;
    else hi = mid;
  }
  const [[a, pa], [b, pb]] = [line[lo], line[hi]];
  return pa + ((pb - pa) * (s - a)) / (b - a);
}

export interface StadiumBoundaryMetrics {
  backstopRadius: number;
  foulWallOffset: number;
  /** ポールの横での、ファウルラインから側壁までの距離 m */
  foulPoleGap: number;
  /** 左右（三塁側・一塁側）の、ポールの横での距離 m。左右を別々に測った球場だけ、値が違う */
  poleGaps: [number, number];
  /** 側壁がポールへ向けて狭まり始める位置（ライン沿い m） */
  foulBendS: number;
  /** 側壁を折れ線で測ってある球場の、折れ目 [ライン沿いの位置, ラインからの距離] m */
  foulLine?: [number, number][];
  /** 左右の側壁を別々に測った球場の、三塁側・一塁側の折れ線 [ライン沿いの位置, ラインからの距離] m */
  sideLines?: [SideLine, SideLine];
  leftLineLen: number;
  rightLineLen: number;
  /** バックネット円筒と一・三塁側壁がピタリ接合するライン進行距離 s */
  sideWallStartS: number;
  leftSideWallEndS: number;
  rightSideWallEndS: number;
  /** 外野フェンス円弧が一・三塁側壁と隙間なく接合する左右端の方位角 φ (rad) */
  outfieldMinPhi: number;
  outfieldMaxPhi: number;
  /** バックネット円筒が一・三塁側壁と隙間なく接合する半円弧角 (rad, +Z軸基準) */
  backstopHalfArc: number;
  /** 本塁の後ろから側壁までを、なめらかにつないだ壁（ファウルグラウンドの表がある球場）。なければ半径 backstopRadius の円 */
  back?: BackWall;
  /** 外野フェンス本体高 (m) / 上部防球金網追加高 (m) */
  fenceHeight: number;
  outfieldNetHeight: number;
  /** 一・三塁ファウル側壁ラバー高 (m) */
  sideWallHeight: number;
  /** バックネット下部パッド壁高 (m) / 上部防球ネット追加高 (m) */
  backstopWallHeight: number;
  backstopNetHeight: number;
}

export function getBackstopRadius(spec: StadiumSpec): number {
  // 航空写真で測った値（groundFoul.ts）があれば、それを使う
  const measured = groundProfileOf(spec)?.foul?.back;
  if (measured) return measured;
  if (typeof spec.backstopDistanceMeters === 'number') return spec.backstopDistanceMeters;
  if (spec.backstopDepthSize === 'WIDE') return 21.0;
  if (spec.backstopDepthSize === 'NARROW') return 15.8;
  return 18.5;
}

export function getFoulWallOffset(spec: StadiumSpec): number {
  const measured = groundProfileOf(spec)?.foul?.wide;
  if (measured) return measured;
  if (spec.foulTerritorySize === 'WIDE') return 20.5;
  if (spec.foulTerritorySize === 'NARROW') return 11.0;
  return 15.5;
}

/** 客席の図面を読み取ったときの壁。地方球場は区分だけで決めた壁、プロの本拠地は測り直す前の壁 */
export function draftBoundaryMetrics(spec: StadiumSpec): StadiumBoundaryMetrics {
  return boundaryMetrics(spec, true);
}

export function computeStadiumBoundaryMetrics(spec: StadiumSpec): StadiumBoundaryMetrics {
  return boundaryMetrics(spec, false);
}

function boundaryMetrics(spec: StadiumSpec, draft: boolean): StadiumBoundaryMetrics {
  const profile = draft ? proGroundOf(spec)?.foul : groundProfileOf(spec)?.foul;
  const rawBs = draft ? spec.backstopDistanceMeters ?? 18.5 : getBackstopRadius(spec);
  const foulW = draft ? profile?.wide ?? { NARROW: 11, NORMAL: 15.5, WIDE: 20.5 }[spec.foulTerritorySize ?? 'NORMAL'] : getFoulWallOffset(spec);
  const sides = profile?.back ? profile.sides : undefined;
  // ベンチの前の壁の傾き。捕手の後ろの壁は、左右の平均の傾きへつなぐ
  const lean = sides ? ((sides[0][0] + sides[1][0]) / 2 - foulW) / (FOUL_KNOTS[0] - BACK_WALL_JOIN_S) : 0;
  const back = profile?.back ? makeBackWall(rawBs, foulW, profile.flat ?? 0, lean, profile.bow) : undefined;
  // バックネット円筒と側壁が必ず滑らかに交差するよう R_bs >= foulW + 1.2 を保証
  const backstopRadius = back ? rawBs : Math.max(rawBs, (profile?.line?.[0][1] ?? foulW) + 1.2);
  const leftLineLen = spec.leftFoulLine ?? spec.foulLine;
  const rightLineLen = spec.rightFoulLine ?? spec.foulLine;

  const line = profile?.line;
  // 本塁の後ろの円い壁とのつなぎ目。折れ線で測った球場では、最初の点
  const joinP = line ? line[0][1] : foulW;
  const sideWallStartS = back ? BACK_WALL_JOIN_S : Math.sqrt(Math.max(0, backstopRadius * backstopRadius - joinP * joinP));
  // 公式戦球場の側壁は、内野の先からポールへ向けて狭まる。学校とレア球場（牢獄・縦長・ヘンテコ・長細）はラインと平行
  const foulPoleGap = spec.isSchoolGround || spec.kind === 'RARE' ? foulW : Math.min(foulW, profile?.pole ?? DEFAULT_POLE_GAP[spec.foulTerritorySize ?? 'NORMAL']);
  // 本塁の後ろをなめらかにつなぐ球場でも、ダグアウトの前（s=26 まで）はまっすぐ
  const poleGaps: [number, number] = sides ? [sides[0][5], sides[1][5]] : [foulPoleGap, foulPoleGap];
  const foulBendS = Math.max(profile?.bend ?? DEFAULT_FOUL_BEND, sideWallStartS + 1, back ? 26 : 0);
  const leftSideWallEndS = Math.sqrt(Math.max(25, leftLineLen * leftLineLen - poleGaps[0] ** 2));
  const rightSideWallEndS = Math.sqrt(Math.max(25, rightLineLen * rightLineLen - poleGaps[1] ** 2));

  // 交点座標: x = sign * (s + foulW) / √2, z = (-s + foulW) / √2
  const leftJoinX = -(leftSideWallEndS + poleGaps[0]) * Math.SQRT1_2;
  const leftJoinZ = (-leftSideWallEndS + poleGaps[0]) * Math.SQRT1_2;
  const rightJoinX = (rightSideWallEndS + poleGaps[1]) * Math.SQRT1_2;
  const rightJoinZ = (-rightSideWallEndS + poleGaps[1]) * Math.SQRT1_2;

  const outfieldMinPhi = Math.atan2(leftJoinX, -leftJoinZ);
  const outfieldMaxPhi = Math.atan2(rightJoinX, -rightJoinZ);

  const bsJoinX = (sideWallStartS + joinP) * Math.SQRT1_2;
  const bsJoinZ = (-sideWallStartS + joinP) * Math.SQRT1_2;
  // CylinderGeometry は +Z 正面が θ=0、±X 方向が ±π/2
  const backstopHalfArc = Math.atan2(bsJoinX, bsJoinZ);

  const fenceHeight = spec.fenceHeight;
  const outfieldNetHeight = spec.isSchoolGround ? 5.5 : 0.0;
  const sideWallHeight = 1.35;
  // 捕手の後ろの壁の高さは球場ごと。防球ネットの上端はどの球場も 15.4m
  const backstopWallHeight = getStadiumLook(spec)?.backstop.h ?? 3.4;
  const backstopNetHeight = 15.4 - backstopWallHeight;

  return {
    backstopRadius,
    // 内野の幅は、ベンチの前のまん中での値
    foulWallOffset: foulW + lean * (DUGOUT_MID_S - BACK_WALL_JOIN_S),
    foulPoleGap,
    poleGaps,
    foulBendS,
    ...(line ? { foulLine: [[sideWallStartS, joinP], ...line.slice(1)] as [number, number][] } : {}),
    ...(sides ? { sideLines: [sideLine(foulW, sides[0], leftLineLen, leftSideWallEndS, profile?.drawn?.[0]), sideLine(foulW, sides[1], rightLineLen, rightSideWallEndS, profile?.drawn?.[1])] as [SideLine, SideLine] } : {}),
    leftLineLen,
    rightLineLen,
    sideWallStartS,
    leftSideWallEndS,
    rightSideWallEndS,
    outfieldMinPhi,
    outfieldMaxPhi,
    backstopHalfArc,
    ...(back ? { back } : {}),
    fenceHeight,
    outfieldNetHeight,
    sideWallHeight,
    backstopWallHeight,
    backstopNetHeight,
  };
}

/** ライン沿いの位置 s での、ファウルラインから側壁までの距離 m */
export function foulWallAt(m: StadiumBoundaryMetrics, sign: -1 | 1, s: number): number {
  const end = sign < 0 ? m.leftSideWallEndS : m.rightSideWallEndS;
  if (m.sideLines) return lineAt(m.sideLines[sign < 0 ? 0 : 1], s);
  if (m.foulLine) {
    if (s <= m.foulLine[0][0]) return m.foulLine[0][1];
    if (s >= end) return m.foulPoleGap;
    const i = m.foulLine.findIndex(([at]) => at > s);
    const [a, pa] = m.foulLine[i < 0 ? m.foulLine.length - 1 : i - 1];
    const [b, pb] = i < 0 ? [end, m.foulPoleGap] : m.foulLine[i];
    return pa + ((pb - pa) * (s - a)) / (b - a);
  }
  if (s <= m.foulBendS || m.foulPoleGap === m.foulWallOffset) return m.foulWallOffset;
  if (s >= end) return m.foulPoleGap;
  // 折れ目の 12m はゆるやかに曲げ、その先はまっすぐ
  const run = (t: number) => (t < 12 ? (t * t) / 24 : t - 6);
  return m.foulWallOffset - (m.foulWallOffset - m.foulPoleGap) * (run(s - m.foulBendS) / run(end - m.foulBendS));
}

/** 本塁から (x, z) の向きに、後ろの壁まで何 m か */
export function backWallRadius(m: StadiumBoundaryMetrics, x: number, z: number): number {
  return m.back ? polarRadius(m.back, Math.atan2(x, z)) : m.backstopRadius;
}

/** 後ろの壁の、(x, z) にいちばん近い所と外向きの法線。d＝壁から外への距離（内側は負） */
export function backWallNear(m: StadiumBoundaryMetrics, x: number, z: number): { d: number; x: number; z: number; nx: number; nz: number } {
  if (m.back) {
    const { d, at } = fromBackWall(m.back, x, z);
    return { d, x: at.x, z: at.z, nx: at.nx, nz: at.nz };
  }
  const r = Math.max(1e-6, Math.hypot(x, z));
  return { d: r - m.backstopRadius, x: (x / r) * m.backstopRadius, z: (z / r) * m.backstopRadius, nx: x / r, nz: z / r };
}

/** 後ろの壁の上の点。u＝三塁側の端 0 から一塁側の端 1 まで、d＝壁から外へ m */
export function backWallPoint(m: StadiumBoundaryMetrics, u: number, d = 0): { x: number; z: number } {
  if (m.back) {
    const q = wallSampleAt(m.back, u);
    return { x: q.x + q.nx * d, z: q.z + q.nz * d };
  }
  const a = (u * 2 - 1) * m.backstopHalfArc;
  return { x: (m.backstopRadius + d) * Math.sin(a), z: (m.backstopRadius + d) * Math.cos(a) };
}

/** 後ろの壁に沿った長さ m */
export function backWallLength(m: StadiumBoundaryMetrics): number {
  if (!m.back) return m.backstopRadius * m.backstopHalfArc * 2;
  return m.back.pts.reduce((sum, q, i, all) => (i ? sum + Math.hypot(q.x - all[i - 1].x, q.z - all[i - 1].z) : 0), 0);
}

/** 側壁の外向きの法線 */
export function foulWallNormal(m: StadiumBoundaryMetrics, sign: -1 | 1, s: number): { x: number; z: number } {
  const slope = (foulWallAt(m, sign, s + 0.1) - foulWallAt(m, sign, s - 0.1)) / 0.2;
  const len = Math.hypot(1, slope) * Math.SQRT2;
  return { x: (sign * (1 - slope)) / len, z: (1 + slope) / len };
}

/** その方角の外野フェンスの高さ m */
export function fenceHeightAt(spec: StadiumSpec, phiRad: number): number {
  const tops = spec.fenceTops;
  if (tops) {
    const deg = (phiRad * 180) / Math.PI;
    const i = pieceAt(tops, deg);
    const [[a, ha], [b, hb]] = [tops[i], tops[i + 1]];
    return ha + (hb - ha) * Math.max(0, Math.min(1, (deg - a) / (b - a)));
  }
  const h = spec.fenceHeights;
  if (!h) return spec.fenceHeight;
  const deg = (Math.abs(phiRad) * 180) / Math.PI;
  const k = Math.max(0, Math.min(1, (deg - 14) / 6));
  return h[1] + (h[phiRad < 0 ? 0 : 2] - h[1]) * k * k * (3 - 2 * k);
}

/**
 * 一・三塁ファウル側壁における指定ライン進行距離 s (m) での総壁高さ（側壁＋防球ネット）を返す。
 */
export function getSideFenceTotalHeightAtS(spec: StadiumSpec, sMeters: number): {
  solidHeight: number;
  netHeight: number;
  totalHeight: number;
} {
  const solidHeight = 1.35;
  if (spec.isSchoolGround) {
    return { solidHeight, netHeight: 4.2, totalHeight: solidHeight + 4.2 };
  }
  // 一般球場：低い壁の上の金網が、多くはポールまで続く（球場ごとの表は stadiumFence.ts）
  const net = sideNetOf(spec);
  const netHeight = sMeters <= net.reach ? net.top - solidHeight : 0.0;
  return { solidHeight, netHeight, totalHeight: solidHeight + netHeight };
}

/**
 * 指定された (x, z) 座標を、外野フェンス・一三塁ファウル側壁・バックネット壁の内側（手前 clearanceM）へクランプする。
 */
export function clampFieldPositionToWalls(
  x: number,
  z: number,
  spec: StadiumSpec,
  clearanceM: number = FIELDER_CLEARANCE_BACKUP_M,
): { x: number; z: number; clamped: boolean } {
  const m = computeStadiumBoundaryMetrics(spec);
  let cx = x;
  let cz = z;
  let clamped = false;

  // 1. 一・三塁ファウル側壁クランプ: p = (|x| + z)/√2 <= foulWallOffset - clearanceM
  const signX = cx < 0 ? -1 : 1;
  const maxPAt = (s: number) => Math.max(0.5, foulWallAt(m, signX, s) - clearanceM);
  const clampSide = () => {
    const absX = Math.abs(cx);
    const sLine = (absX - cz) * Math.SQRT1_2;
    const maxP = maxPAt(sLine);
    if (sLine < m.sideWallStartS * (m.back ? 1 : 0.7) || (absX + cz) * Math.SQRT1_2 <= maxP) return;
    cx = signX * (sLine + maxP) * Math.SQRT1_2;
    cz = (-sLine + maxP) * Math.SQRT1_2;
    clamped = true;
  };
  clampSide();

  // 2. バックネット円筒クランプ（本塁後方領域）
  if (cz > -2.0) {
    const curS = (Math.abs(cx) - cz) * Math.SQRT1_2;
    if (m.back) {
      if (curS < m.sideWallStartS) {
        const q = backWallNear(m, cx, cz);
        const over = q.d + Math.min(clearanceM, m.backstopRadius - 3);
        if (over > 0) {
          cx -= q.nx * over;
          cz -= q.nz * over;
          clamped = true;
          // 平らな壁の角では、横へ押し出された先が側壁の外になることがある
          clampSide();
        }
      }
    } else if (curS < m.sideWallStartS + 1.5) {
      const maxBsR = Math.max(3.0, m.backstopRadius - clearanceM);
      const r = Math.hypot(cx, cz);
      if (r > maxBsR && r > 1e-5) {
        const scale = maxBsR / r;
        cx *= scale;
        cz *= scale;
        clamped = true;
      }
    }
  }

  // 3. 外野フェンス（フェア〜ポール脇ファウル延長まで）クランプ
  if (cz < 0) {
    const phi = Math.atan2(cx, -cz);
    const clampedPhi = Math.max(-Math.PI / 4, Math.min(Math.PI / 4, phi));
    const maxOutR = Math.max(15.0, fenceDistance(spec, clampedPhi) - clearanceM);
    const r = Math.hypot(cx, cz);
    if (r > maxOutR && r > 1e-5) {
      const scale = maxOutR / r;
      cx *= scale;
      cz *= scale;
      clamped = true;

      // ポール隅コーナーで側壁も同時に満たすよう再チェック
      const reAbsX = Math.abs(cx);
      const reS = (reAbsX - cz) * Math.SQRT1_2;
      const reP = (reAbsX + cz) * Math.SQRT1_2;
      const reMax = maxPAt(reS);
      if (reP > reMax) {
        const sgn = cx < 0 ? -1 : 1;
        cx = sgn * (reS + reMax) * Math.SQRT1_2;
        cz = (-reS + reMax) * Math.SQRT1_2;
      }
    }
  }

  return { x: cx, z: cz, clamped };
}
