import type { GroundProfile, InfieldShape } from './groundProfile';
import { FOUL_KNOTS, foulGroundOf } from './groundFoul';
import type { StadiumSpec } from './stadium';

/**
 * 地方球場のグラウンド。形は国土地理院の航空写真を全球場ぶん見て分類し、
 * 色はテレビ中継・観戦動画のコマで見えた範囲に収めた（動画のない球場は、航空写真の濃淡からの推定）。
 *
 * いちばん多いのは、投手のあたりを中心にした円い土で、ファウルゾーンは芝。
 */
type Shape =
  /** 円い土。まわりは芝 */
  | 'ROUND'
  /** 円い土が、ファウル側の壁まで続く */
  | 'FULL'
  /** 弧の形の土と、内側の四角い芝 */
  | 'SKIN'
  /** 塁のまわりだけ土 */
  | 'CUTOUT';

/** 乾いたときの土の色 */
const DIRT = {
  BLACK: 0x5b514b, DARK: 0x6c6058, MID: 0x82746a, BROWN: 0x8a7159, CLAY: 0x94806c, PALE: 0xa89786, LIGHT: 0xb9a796,
  RED: 0xb4604a, MAROON: 0x7f4b3d, ORANGE: 0xc8674a,
} as const;
type Tone = keyof typeof DIRT;

interface Regional {
  shape: Shape;
  tone: Tone;
  radius?: number;
  /** フェンスぎわの帯の色。省略時は内野と同じ土 */
  track?: number;
  /** 帯が、ファウル側と本塁の後ろまで一周する */
  ring?: boolean;
  turf?: number;
  foulTurf?: number;
  apron?: GroundProfile['apron'];
}

const BRICK = 0xa35a43;
const TAN = 0xb08c62;
const row = (shape: Shape, tone: Tone, names: string, o: Partial<Regional> = {}): [string, Regional][] =>
  names.split('/').map((n) => [n, { shape, tone, ...o }]);

const GRASS = 0x5f8743;
const ARTIFICIAL = 0x5a8f4e;

export const REGIONAL_GROUNDS: Record<string, Regional> = Object.fromEntries([
  // --- 円い土 ---
  ...row('ROUND', 'BLACK', '帯広の森野球場/オーシャンスタジアム/天童市スポーツセンター野球場/皆川球場/ヨークいわきスタジアム/笠間市民球場/しんきん諏訪湖スタジアム/あやべ球場/豊中ローズ球場/ウインク球場/レクザムボールパーク丸亀/明石トーカロ球場/ボールパーク高岡'),
  ...row('ROUND', 'BLACK', '沖縄セルラースタジアム那覇', { radius: 31 }),
  ...row('ROUND', 'DARK', '青森県営野球場/ヤマリョースタジアム山形/サーティーフォー保土ケ谷球場/石川県立野球場/マイネットスタジアム皇子山/さとやくスタジアム/紀三井寺公園野球場/ヤマタスポーツパーク野球場/ユーピーアールスタジアム/佐世保市総合グラウンド野球場/柏の葉公園野球場/上柚木公園野球場/相模原ギオンベースボールパーク/藤沢市八部野球場/福井フェニックススタジアム/住之江公園野球場/高砂市野球場/Balcom BMWスタジアム/アトムホームスタジアム宜野湾/エイジェックスタジアム/豊橋市民球場'),
  ...row('ROUND', 'DARK', 'J:COMスタジアム土浦/愛鷹球場', { track: BRICK, ring: true }),
  ...row('ROUND', 'DARK', '大垣市営北公園野球場', { track: BRICK }),
  ...row('ROUND', 'DARK', '高知県立春野運動公園野球場/ひなたアイビースタジアム', { track: BRICK, ring: true }),
  ...row('ROUND', 'DARK', '倉敷マスカットスタジアム', { radius: 28, foulTurf: 0x4f8a5c }),
  // 2026年11月に内野の天然芝をはがし、全面が土になった
  ...row('ROUND', 'DARK', 'ひなたサンマリンスタジアム宮崎', { radius: 29 }),
  ...row('ROUND', 'DARK', '坊っちゃんスタジアム', { radius: 29.5 }),
  ...row('ROUND', 'MID', 'こまちスタジアム/さきがけ八橋球場/スリーボンドスタジアム八王子/札幌市円山球場/津球場公園内野球場/四日市市営霞ヶ浦第一野球場/大和郡山市営球場/鶴岡ドリームスタジアム/高知市野球場/別大興産スタジアム/北見東陵公園野球場/札幌市麻生球場/岩手県営野球場/ひたちなか市民球場/名取市民球場/府中市民球場/中栄信金スタジアム秦野/小倉クラッチ・スタジアム/上毛新聞敷島球場'),
  ...row('ROUND', 'MID', '三条パール金属スタジアム', { track: BRICK, ring: true }),
  ...row('ROUND', 'MID', 'わかさスタジアム京都', { radius: 30 }),
  ...row('ROUND', 'BROWN', '静岡草薙球場/エイコンスタジアム/リブワーク藤崎台球場/森山総合公園野球場/ヨーク開成山スタジアム/春日井市民球場/ビジコム柳井スタジアム/オーヴィジョンスタジアム下関/ノーブルホームスタジアム水戸/越谷市民球場/むつみスタジアム/ぎふしん長良川球場'),
  ...row('ROUND', 'BROWN', 'レクザムスタジアム/小牧市民球場', { track: BRICK, ring: true }),
  ...row('ROUND', 'PALE', '旭川スタルヒン球場/高岡市営城光寺野球場/どらドラパーク米子市民球場/島根県立浜山公園野球場/深川市民球場/小田原球場/ちゅ〜るスタジアム清水/焼津球場/豊田市運動公園野球場/関市民球場'),
  ...row('ROUND', 'PALE', 'オーエンススタジアム江戸川', { track: TAN, ring: true }),
  ...row('ROUND', 'LIGHT', '平和リース球場/鴨池市民球場'),
  ...row('ROUND', 'CLAY', '埼玉県営大宮公園野球場', { radius: 30 }),
  ...row('ROUND', 'CLAY', '金沢市民野球場', { track: BRICK }),
  ...row('ROUND', 'DARK', '諫早市第1野球場', { track: BRICK, ring: true, turf: ARTIFICIAL }),
  // --- 土がファウル側の壁まで続く ---
  // 壁ぎわは幅5mほどの人工芝で、本塁の後ろに白い「KARATSU」の文字がある（航空写真）
  ...row('FULL', 'MID', '唐津市野球場', { radius: 28.5, foulTurf: 0x4f8a5c, apron: { w: 5.2, to: 27, text: 'KARATSU' } }),
  ...row('FULL', 'MID', '山日YBS球場/上尾市民球場/岡崎レッドダイヤモンドスタジアム/浜松球場/いわき市平野球場/千葉県総合スポーツセンター野球場/平成の森しおかぜ球場/エムデジ桜ケ丘球場/六戸メイプルスタジアム/新潟市鳥屋野運動公園野球場/長岡市悠久山野球場/新発田市五十公野公園野球場/松阪球場/稚内大沼球場/滝川市営球場/オセアンBC彦根球場/花巻球場/熱田愛知時計120スタジアム'),
  ...row('FULL', 'BROWN', '北九州市民球場/ナスパ・スタジアム'),
  ...row('FULL', 'PALE', 'さがみどりの森球場/コザしんきんスタジアム/蔵王球場'),
  ...row('FULL', 'DARK', 'ぶんちゃんしまなみ球場'),
  ...row('FULL', 'DARK', '大阪シティ信用金庫スタジアム', { radius: 31 }),
  // --- 弧の形の土と、四角い芝 ---
  ...row('SKIN', 'RED', '弘前市運動公園はるか夢球場', { track: BRICK, ring: true, turf: GRASS }),
  ...row('SKIN', 'MAROON', 'きたぎんボールパーク', { track: 0x7a4a3e, ring: true, turf: 0x7fa648 }),
  ...row('SKIN', 'RED', 'HARD OFF ECOスタジアム新潟', { track: BRICK, ring: true, turf: 0x628c4a }),
  ...row('SKIN', 'ORANGE', '富山市民球場アルペンスタジアム', { track: BRICK, turf: 0x5c8260 }),
  ...row('SKIN', 'RED', '長野オリンピックスタジアム', { track: BRICK, ring: true, turf: 0x5f9053 }),
  ...row('SKIN', 'RED', '大田スタジアム/横須賀スタジアム/セイホクパーク石巻（石巻市民球場）/利府町中央公園野球場/ダイムスタジアム伊勢/三次きんさいスタジアム/日立市池の川さくらスタジアム/ジャイアンツタウンスタジアム', { track: BRICK, turf: ARTIFICIAL }),
  ...row('SKIN', 'PALE', 'こうのとりスタジアム'),
  // --- 塁のまわりだけ土 ---
  ...row('CUTOUT', 'RED', '福島県営あづま球場/清原球場/ゼットエーボールパーク/ウインドヒルひがし北海道スタジアム', { track: BRICK, turf: ARTIFICIAL }),
  ...row('CUTOUT', 'ORANGE', '長崎ビッグNスタジアム', { track: BRICK, ring: true, turf: 0x4c8f5c }),
  ...row('CUTOUT', 'RED', '南港中央野球場', { turf: 0x4f8f55 }),
]);

const TONE_OF: Record<number, Tone> = {
  0x4b3b2f: 'BLACK', 0x5d4939: 'DARK', 0x7b5c3f: 'MID', 0x8a6847: 'CLAY', 0x916e4b: 'BROWN', 0x9b4d32: 'RED',
};

const INFIELD: Record<Shape, (r: number) => InfieldShape> = {
  ROUND: (radius) => ({ k: 'ROUND', radius }),
  FULL: (radius) => ({ k: 'FULL', radius, reach: 34 }),
  SKIN: (radius) => ({ k: 'SKIN', radius, apron: 2.4, path: 1.6, home: 4.5 }),
  CUTOUT: () => ({ k: 'CUTOUT', base: 3.6, home: 4.4 }),
};

/** 航空写真で、フェンスぎわの帯がれんが色に見えた球場。true は、ファウル側と本塁の後ろまで一周する。'SIDE' は、本塁の後ろだけ土 */
const BRICK_TRACKS: Record<string, boolean | 'SIDE'> = {
  ぶんちゃんしまなみ球場: 'SIDE', さがみどりの森球場: true, 津田恒実メモリアルスタジアム: true, マドンナスタジアム: true, 由利本荘市水林球場: true,
  明石トーカロ球場: false, 大阪シティ信用金庫スタジアム: false, 熱田愛知時計120スタジアム: false, 豊中ローズ球場: false, 川口市営球場: false,
};

/** 表にない球場は、球場データの内野の種類と土の色から決める */
export function regionalGround(spec: StadiumSpec): GroundProfile {
  const surface = spec.infieldSurface ?? 'DIRT';
  const r: Regional = REGIONAL_GROUNDS[spec.name] ?? {
    shape: surface === 'DIRT' ? 'ROUND' : surface === 'NATURAL_GRASS' ? 'SKIN' : 'CUTOUT',
    tone: TONE_OF[spec.dirtColor ?? 0x7b5c3f] ?? 'MID',
  };
  const dirt = DIRT[r.tone];
  const brick = BRICK_TRACKS[spec.name];
  const side = r.ring || brick ? 3 : 0;
  const { back, wide, flat, bow, sides, drawn, pens } = foulGroundOf(spec);
  return {
    foul: { back, wide, flat, bow, sides, drawn, bend: FOUL_KNOTS[0], pole: (sides[0][5] + sides[1][5]) / 2 },
    ...(pens ? { pens } : {}),
    infield: INFIELD[r.shape](r.radius ?? 29),
    dirt,
    turf: r.turf ?? (surface === 'ARTIFICIAL_TURF' ? ARTIFICIAL : GRASS),
    mow: surface === 'ARTIFICIAL_TURF' ? { k: 'NONE', w: 6, amp: 0 } : { k: 'ROWS', w: 6, amp: 0.05 },
    ...(r.foulTurf ? { foulTurf: r.foulTurf } : {}),
    ...(r.apron ? { apron: r.apron } : {}),
    track: { out: 3.8, side, back: brick === 'SIDE' ? 0 : side, color: r.track ?? (brick === undefined ? dirt : BRICK) },
    rail: 0xe3b325, pole: 0xf2c21c, dugout: 0x5d6b66,
  };
}
