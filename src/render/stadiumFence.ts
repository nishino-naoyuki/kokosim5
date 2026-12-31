import { isParkKind, parkOf } from './mlb';
import type { StadiumSpec } from './stadium';

/**
 * 公式戦の球場の、外野・内野のフェンスの作り（ラバーの上の金網）。
 *
 * 公表される「フェンスの高さ」は、多くの球場で上の金網を含む。下のラバーに当たればはね返り、金網に当たれば勢いを失って落ちる。
 * 描画も打球の判定も、ここで決めた値を使う。
 *
 * 根拠 src：DATA＝高さか内訳が公開資料にある、PHOTO＝写真で金網の有無・色・比を見た（高さの内訳は写真の比から）、
 * 表にない球場は、内訳が公表されている球場の比からの推定（EST）。
 */
export type FenceSource = 'DATA' | 'PHOTO' | 'EST';

export interface FenceLook {
  /** 支柱と金網の色 */
  steel: number;
  /** 外野の上端のカバーの色。省略時はグラウンドの表（groundProfile）の色 */
  cap?: number;
  /** 金網の目。RECT＝縦長の溶接金網、DIAMOND＝ひし形 */
  mesh: 'RECT' | 'DIAMOND';
  /** 外野の支柱の間隔 m */
  step: number;
  /** 内野の金網の上端 m と、ライン沿いに続く長さ m（Infinity＝ポールまで） */
  side: { top: number; reach: number; steel: number };
  /** ラバーの上に並ぶ黒い映像装置。y＝下端の高さ m、中堅の gap 度から end 度まで、左右とも */
  vision?: { y: number; gap: number; end: number };
  src: FenceSource;
}

interface Row {
  /** ラバーの高さ m。null＝全面ラバー（金網なし） */
  solid: number | null;
  /** 全体の高さ m。球場データの値と違うときだけ */
  h?: number;
  /** [左翼, 中堅, 右翼] */
  hs?: [number, number, number];
  /** ラバーの色 */
  pad?: number;
  steel?: number;
  cap?: number;
  mesh?: FenceLook['mesh'];
  step?: number;
  vision?: FenceLook['vision'];
  side?: Partial<FenceLook['side']>;
  src: FenceSource;
}

const GREEN = 0x2f6b4f;
const TEAL = 0x3f8f7c;
const BLACK = 0x23282b;
const BROWN = 0x4a3a32;
const GRAY = 0x8d979b;
const WHITE = 0xc9d0d2;
const BLUE = 0x2d5f9e;
const YELLOW = 0xf2c21c;
const ORANGE = 0xe08a2c;

const POLE = Infinity;
/** 内野の金網の標準。低い壁の上に、ポールまで続く */
const SIDE_TOP = 3.45;
/** 内野の金網が、ダグアウトの先で終わる球場（プロの本拠地に多い） */
const SHORT = { reach: 36 };

const D = (solid: number | null, o: Omit<Row, 'solid' | 'src'> = {}): Row => ({ solid, ...o, src: 'DATA' });
const P = (solid: number | null, o: Omit<Row, 'solid' | 'src'> = {}): Row => ({ solid, ...o, src: 'PHOTO' });

const ROWS: Record<string, Row> = {
  // 全国大会・プロ野球の本拠地
  阪神甲子園球場: D(1.8, { steel: 0x1f5445, side: { top: 5.1, reach: 54 } }),
  明治神宮野球場: D(1.8, { steel: BLACK, cap: BLACK, side: { top: 3.5, reach: 64 } }),
  エスコンフィールドHOKKAIDO: P(null, { steel: BLACK, side: SHORT }),
  楽天モバイルパーク宮城: D(null, { steel: BLACK, side: SHORT }),
  ベルーナドーム: D(3.2, { steel: BLACK, side: SHORT }),
  ZOZOマリンスタジアム: P(null, { steel: BLACK, side: SHORT }),
  東京ドーム: D(4, { h: 4.24, steel: BLACK, side: SHORT }),
  // 上の2mは金網ではなく、黒い映像装置（利用者の写真）。硬い板なので、打球ははね返る
  横浜スタジアム: D(null, { pad: 0x2056b4, steel: BLUE, vision: { y: 3, gap: 7, end: 40 }, side: SHORT }),
  'バンテリンドーム ナゴヤ': D(2.6, { steel: BLACK, side: SHORT }),
  京セラドーム大阪: P(null, { steel: BLACK, side: SHORT }),
  ほっともっとフィールド神戸: D(1.05, { h: 2.45, steel: GREEN, side: { top: 2.15, reach: POLE } }),
  'MAZDA Zoom-Zoom スタジアム': D(1.8, { hs: [3.6, 2.5, 3.4], steel: BLACK, side: { top: 1.75, reach: POLE } }),

  // 北海道・東北
  旭川スタルヒン球場: P(1.8, { steel: GREEN }),
  帯広の森野球場: D(1.5, { steel: BLACK, cap: YELLOW }),
  岩見沢市営球場: P(1.7, { steel: GREEN, mesh: 'RECT' }),
  ウインドヒルひがし北海道スタジアム: D(1.8, { pad: 0x26365a, steel: BLACK }),
  深川市民球場: D(1.2),
  札幌市円山球場: P(1.8, { steel: GREEN }),
  オーシャンスタジアム: P(1.7, { steel: BROWN, cap: YELLOW }),
  弘前市運動公園はるか夢球場: P(1.8, { pad: 0x7c2440, steel: GREEN, side: { steel: GREEN } }),
  青森県営野球場: P(1.8, { steel: TEAL, side: { steel: TEAL } }),
  岩手県営野球場: P(1.45, { steel: BLACK, cap: BLACK }),
  こまちスタジアム: P(2.05, { steel: BROWN, cap: ORANGE, side: { steel: BLACK } }),
  さきがけ八橋球場: P(1.9, { steel: GREEN, side: { steel: GREEN } }),
  ヤマリョースタジアム山形: D(2, { h: 3, hs: [3, 2, 3], steel: GREEN }),
  鶴岡ドリームスタジアム: P(1.9, { pad: 0x27437c, steel: BLACK }),
  利府町中央公園野球場: P(1.8, { pad: 0x2b3a58, steel: BLACK }),
  平成の森しおかぜ球場: D(1.75, { pad: 0x5aa3cf, steel: 0x5aa3cf }),
  ヨークいわきスタジアム: P(1.9, { pad: 0x2c6a5e, steel: TEAL }),
  ヨーク開成山スタジアム: P(1.6, { pad: 0x33383a, steel: BROWN, cap: YELLOW, step: 2, side: { steel: BROWN } }),
  仙台市民球場: P(1.55),
  きたぎんボールパーク: P(1.8, { steel: BLACK, side: { steel: BLACK } }),

  // 関東・東京
  ノーブルホームスタジアム水戸: P(1.9, { pad: 0x26365a, steel: BLACK, side: { steel: BLACK } }),
  'J:COMスタジアム土浦': P(1.9, { steel: GREEN, side: { steel: TEAL } }),
  笠間市民球場: P(1.6, { pad: 0x4f9a86, steel: BLACK, side: { steel: WHITE } }),
  エイジェックスタジアム: P(2, { steel: BLACK, side: { steel: BLACK } }),
  清原球場: P(2, { steel: GREEN, side: { steel: BLACK } }),
  上毛新聞敷島球場: P(2, { pad: 0x2b3448, steel: BLACK }),
  グレースイン前橋市民球場: P(null, { pad: 0x356f5e, steel: GREEN }),
  埼玉県営大宮公園野球場: P(3.2, { pad: 0x4e7a62, steel: GREEN, cap: YELLOW }),
  上尾市民球場: P(1.8, { steel: GRAY }),
  川越初雁球場: P(1.6, { pad: 0x3d74ae, steel: WHITE, cap: ORANGE, side: { steel: BLACK } }),
  レジデンシャルスタジアム大宮: D(1.25, { h: 2, pad: 0x2c5a6e, steel: BLACK }),
  所沢航空記念公園野球場: P(1.75, { steel: GREEN }),
  ケイアイスタジアム: P(1.75, { pad: 0x4a9a8c, steel: BLACK, cap: BLACK }),
  青葉の森スポーツプラザ野球場: P(1.7, { pad: 0x3f7f6e, steel: BLACK }),
  長生の森公園野球場: P(1.4, { pad: 0x2b55a0, steel: BLUE, cap: YELLOW, side: { steel: GRAY } }),
  鴨川市営球場: P(1.7, { steel: GREEN, side: { steel: TEAL } }),
  ジャイアンツタウンスタジアム: D(2.4, { pad: 0x26443c, steel: BLACK, side: { steel: BLACK } }),
  駒沢オリンピック公園硬式野球場: D(1.3, { h: 2, pad: 0x525c66, steel: BLACK, side: { steel: GRAY } }),
  大田スタジアム: P(1.8, { pad: 0x2a4038, steel: BLACK, side: { steel: GREEN } }),
  多摩市一本杉公園野球場: P(1.6, { steel: BLACK, cap: YELLOW }),
  上柚木公園野球場: P(1.6, { steel: GREEN, cap: YELLOW, mesh: 'RECT' }),
  サーティーフォー保土ケ谷球場: P(1.95, { pad: 0x4b6a5a, steel: BLACK, cap: ORANGE, mesh: 'RECT', side: { steel: BLACK } }),
  相模原ギオンベースボールパーク: P(1.6, { steel: GREEN, cap: YELLOW }),
  バッティングパレス相石スタジアムひらつか: P(1.7, { steel: GREEN, cap: YELLOW }),
  大和スタジアム: P(1.75, { pad: 0x2b3f38, steel: BLACK }),
  等々力球場: P(1.65, { pad: 0x5b635f, steel: TEAL, cap: ORANGE, side: { steel: BLACK } }),
  藤沢市八部野球場: P(1.75, { steel: GREEN, side: { steel: TEAL } }),

  アイル・スタジアム浦和: D(1.6, { h: 3, pad: 0x3f7a66, steel: GRAY, side: { steel: GRAY } }),
  日立市池の川さくらスタジアム: P(1.75, { pad: 0x24443a, steel: BLACK, side: { steel: TEAL } }),
  朝霞市営球場: D(1.75),
  越谷市民球場: D(1.25),
  飯能市民球場: D(null, { h: 1.5 }),
  船橋市民球場: D(null, { h: 1.8 }),
  柏の葉公園野球場: D(1.2, { pad: 0x9a9a90 }),
  成田市大谷津運動公園野球場: D(0.6, { pad: 0x9a9a90 }),
  'ナスパ・スタジアム': D(null, { h: 3 }),
  野田市総合公園野球場: D(1.3, { h: 2.1 }),
  オーエンススタジアム江戸川: D(null, { h: 2 }),

  // 北信越・東海
  'HARD OFF ECOスタジアム新潟': D(2, { steel: BLACK, side: { steel: BLACK } }),
  みどりと森の運動公園野球場: P(1.8, { pad: 0x2f7a6a, steel: WHITE, side: { steel: BLACK } }),
  ベーマガSTADIUM: P(null, { pad: 0x2b55a0, side: { steel: BROWN } }),
  長野オリンピックスタジアム: D(2.6, { h: 4, pad: 0x2c4238, steel: GRAY, cap: ORANGE }),
  富山市民球場アルペンスタジアム: D(2.3, { pad: 0x2f4f44, steel: BLACK }),
  ボールパーク高岡: P(1.75, { pad: 0x2b3f3c, steel: BLACK }),
  石川県立野球場: D(1.5, { pad: 0x26403a, steel: BLACK, side: { steel: WHITE } }),
  弁慶スタジアム: P(1.85, { pad: 0x24443a, steel: BLACK, side: { steel: BLACK } }),
  高田城址公園野球場: P(1.8, { steel: GREEN, side: { steel: BLACK } }),
  掛川いこいの広場野球場: P(1.75, { steel: GREEN, side: { steel: GRAY } }),
  'セーレン・ドリームスタジアム': P(1.85, { h: 2.9, pad: 0x1f5a55, steel: TEAL, cap: ORANGE }),
  敦賀市総合運動公園野球場: P(1.6, { steel: GREEN, cap: ORANGE, step: 2, side: { steel: GRAY } }),
  福井フェニックススタジアム: P(1.5, { pad: 0x2f7a5e, steel: 0x6d9a5a, cap: YELLOW, side: { steel: GREEN } }),
  静岡草薙球場: P(2, { steel: BLACK, side: { steel: GREEN } }),
  浜松球場: P(1.9, { pad: 0x24443a, steel: BLACK, side: { steel: BLACK } }),
  愛鷹球場: P(1.75, { steel: BLACK, side: { steel: GREEN } }),
  岡崎レッドダイヤモンドスタジアム: D(1.75, { pad: 0x2f5a4e, steel: BLACK, side: { steel: BROWN } }),
  熱田愛知時計120スタジアム: P(2, { steel: GREEN, side: { steel: TEAL } }),
  小牧市民球場: P(1.6, { pad: 0x3a7a68, steel: GREEN }),
  阿久比球場: P(1.45, { pad: 0x5d7a62, steel: WHITE }),
  豊橋市民球場: P(1.8, { steel: GREEN, cap: ORANGE, mesh: 'RECT', side: { steel: GREEN } }),
  豊田市運動公園野球場: P(1.75, { pad: 0x2b5a48, steel: BLACK }),
  春日井市民球場: P(1.6, { pad: 0x8a948a, steel: GREEN, cap: YELLOW, side: { steel: BROWN } }),
  夜明け前スタジアム: P(1.75, { pad: 0x3b74b4, steel: BLUE }),
  津球場公園内野球場: P(1.4, { pad: 0x3f8f78, steel: BROWN, cap: ORANGE }),
  四日市市営霞ヶ浦第一野球場: P(1.6, { pad: 0x2f7a62, steel: TEAL }),
  ダイムスタジアム伊勢: D(1.7, { steel: GREEN, cap: ORANGE, side: { steel: GREEN } }),
  くまのスタジアム: P(1.6, { steel: TEAL, cap: YELLOW }),

  // 近畿
  わかさスタジアム京都: D(1.7, { pad: 0x2a5548, steel: ORANGE, cap: ORANGE }),
  大阪シティ信用金庫スタジアム: P(2.1, { pad: 0x2a4c9c, steel: BLACK }),
  南港中央野球場: P(1.7, { pad: 0x2a3532, steel: GREEN, cap: YELLOW, side: { steel: TEAL } }),
  万博記念公園野球場: P(1.75, { pad: 0x2f5a4e, steel: GREEN, side: { steel: GREEN } }),
  豊中ローズ球場: P(1.4, { pad: 0x2b4a42, steel: TEAL, cap: TEAL, step: 2, side: { steel: TEAL } }),
  花園セントラルスタジアム: P(0.6, { steel: TEAL, cap: YELLOW, step: 1.8 }),
  明石トーカロ球場: P(1.6, { pad: 0x26302e, steel: BLACK, cap: BLACK, side: { steel: GREEN } }),
  ウインク球場: P(1.75, { steel: GREEN, side: { steel: BLACK } }),
  紀三井寺公園野球場: P(1.6, { pad: 0x2f6f5a }),
  太陽が丘球場: P(1.85, { steel: GREEN, side: { steel: BLUE } }),

  // 中国・四国
  どらドラパーク米子市民球場: D(1.7, { steel: GREEN, cap: YELLOW, step: 3, side: { steel: BLACK } }),
  倉敷マスカットスタジアム: D(2.9, { pad: 0x27325a, steel: BLACK, side: { steel: GREEN } }),
  エイコンスタジアム: P(1.8, { steel: TEAL, side: { steel: TEAL } }),
  倉敷市営球場: D(1.9, { pad: 0x2b3f58, steel: BLACK, side: { steel: GRAY } }),
  ぶんちゃんしまなみ球場: D(1.8, { pad: 0x2f7a5e, steel: GREEN, side: { steel: GREEN } }),
  三次きんさいスタジアム: P(1.6, { steel: GREEN, cap: ORANGE, side: { steel: GREEN } }),
  エブリイ福山市民球場: P(1.2, { steel: TEAL, cap: ORANGE, mesh: 'RECT', step: 2, side: { steel: TEAL } }),
  東広島アクアスタジアム: P(1.6, { steel: BLUE, cap: ORANGE, mesh: 'RECT' }),
  オーヴィジョンスタジアム下関: P(1.4, { pad: 0x24524e, steel: BROWN, cap: BROWN, step: 1.8 }),
  むつみスタジアム: P(1.85, { steel: BLACK, side: { steel: BLACK } }),
  オロナミンC球場: P(1.7, { steel: GREEN, cap: YELLOW, mesh: 'RECT', side: { steel: BLACK } }),
  レクザムスタジアム: D(1.6, { steel: GREEN, cap: ORANGE, side: { steel: WHITE } }),
  レクザムボールパーク丸亀: D(1.9, { h: 3.15, steel: GREEN }),
  坊っちゃんスタジアム: D(3.4, { steel: BLUE, cap: ORANGE, side: { steel: BLUE } }),
  宇和島市営丸山球場: D(2, { pad: 0x34474f, steel: GREEN }),
  西条市ひうち球場: P(1.75, { steel: GREEN, side: { steel: TEAL } }),
  高知県立春野運動公園野球場: D(2.2, { steel: GREEN, side: { steel: GREEN } }),
  高知市野球場: P(1.8, { pad: 0x2b5f4a, steel: GREEN, cap: YELLOW }),

  // 九州・沖縄
  北九州市民球場: D(2.7, { pad: 0x272c2c, steel: BLACK, cap: BLACK }),
  小郡市野球場: P(1.4, { pad: 0x3f7f72, steel: 0x6d8a4a, cap: YELLOW }),
  久留米市野球場: P(2.1, { steel: GREEN }),
  鳥栖市民球場: P(1.6, { steel: GREEN, cap: YELLOW }),
  唐津市野球場: P(null, { pad: 0x2a52b4, steel: BLACK, cap: 0x2a52b4, mesh: 'RECT' }),
  佐賀市立野球場: P(1.6, { steel: 0x5a7288, cap: YELLOW, mesh: 'RECT' }),
  長崎ビッグNスタジアム: D(2.75, { pad: 0x1b4a42, steel: BLACK, cap: ORANGE }),
  リブワーク藤崎台球場: P(1.8, { h: 3, pad: 0x565c5c, steel: GREEN, cap: YELLOW, mesh: 'RECT', step: 2 }),
  ひなたサンマリンスタジアム宮崎: P(2.2, { pad: 0x2a3634, steel: BLACK, cap: BLACK, side: { steel: WHITE } }),
  ひなたアイビースタジアム: P(1.85, { pad: 0x2b55a0, steel: BLACK, cap: ORANGE }),
  コザしんきんスタジアム: D(1.9, { steel: GREEN }),
  'ANA BALL PARK浦添': P(1.5, { pad: 0x5d6a72, steel: BLACK, cap: BLACK, side: { steel: BLACK } }),
  アトムホームスタジアム宜野湾: P(1.75, { pad: 0x27468c, steel: TEAL }),
};

/** これより低いフェンスは、写真で金網が見えない限り、全面ラバーとみなす */
const NET_FROM_M = 2.4;
/** 内訳が公表されている球場（帯広・深川・釧路・神宮・宇和島・新潟）の、ラバーの割合の中ほど */
const SOLID_SHARE = 0.62;

const official = (spec: StadiumSpec): boolean => spec.kind === 'OFFICIAL' && !spec.isSchoolGround;

/** 球場データに、フェンスの表の高さと色を入れる。学校とレア球場は変えない */
export function applyFence<T extends StadiumSpec>(spec: T): T {
  if (!official(spec)) return spec;
  const row = ROWS[spec.name];
  const s = spec as StadiumSpec;
  if (row) {
    if (row.h) s.fenceHeight = row.h;
    if (row.hs) s.fenceHeights = row.hs;
    if (row.pad !== undefined) s.fenceColor = row.pad;
    if (row.solid === null) delete s.fenceSolid;
    else s.fenceSolid = row.solid;
  } else if (s.fenceSolid === undefined && s.fenceHeight >= NET_FROM_M) {
    s.fenceSolid = Math.round(s.fenceHeight * SOLID_SHARE * 20) / 20;
  }
  return spec;
}

const looks = new Map<string, FenceLook>();

/** フェンスの色と内野の金網。学校とレア球場は従来の作りのままなので undefined */
export function fenceLookOf(spec: StadiumSpec): FenceLook | undefined {
  if (isParkKind(spec)) return parkOf(spec)?.net;
  if (!official(spec)) return undefined;
  let k = looks.get(spec.name);
  if (!k) {
    const row = ROWS[spec.name];
    const steel = row?.steel ?? GREEN;
    k = {
      steel, cap: row?.cap, mesh: row?.mesh ?? 'DIAMOND', vision: row?.vision, step: row?.step ?? 2.5,
      side: { top: SIDE_TOP, reach: POLE, steel, ...row?.side }, src: row?.src ?? 'EST',
    };
    looks.set(spec.name, k);
  }
  return k;
}

/** 内野の低い壁の上の金網。top＝上端の高さ m、reach＝ライン沿いに続く長さ m */
export function sideNetOf(spec: StadiumSpec): { top: number; reach: number } {
  return fenceLookOf(spec)?.side ?? { top: SIDE_TOP, reach: 36 };
}

/** 外野席（芝生席）のいちばん前の高さ。金網の奥では、ラバーの上端の高さから始まる */
export function outFrontY(spec: StadiumSpec): number {
  return Math.min(spec.fenceSolid ?? Infinity, spec.fenceHeight) + 0.15;
}

export const FENCE_NAMES = Object.keys(ROWS);
