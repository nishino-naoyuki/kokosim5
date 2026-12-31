import type { BoardFace, BoardShape, StadiumLook } from './stadiumLookKit';
import { beside } from './stadiumLookKit';

/**
 * 公式戦の球場の得点板。表示の方式・並べ方・時計の位置と、箱の形・色・台座。
 *
 * 根拠 src：PHOTO＝写真で盤面か箱を見た、TEXT＝施設の説明・工事や助成の記録など文章で方式を確かめた、
 * EST＝手がかりがなく、同じ規模の球場に多い作りにした。
 * プロの本拠地級で、得点板を個別に作ってある球場（board.lineups と、甲子園・神宮・横浜など）は、ここでは扱わない。
 */
export type BoardSource = 'PHOTO' | 'TEXT' | 'EST';

interface Row extends BoardFace {
  src: BoardSource;
  /** 箱の色・縁の色 */
  c?: number;
  rim?: number;
  /** 幅・高さ・板の下端の高さ m */
  w?: number;
  h?: number;
  y?: number;
  deg?: number;
  shape?: BoardShape;
  /** 板の下の壁 [幅, 色]。0 は鉄骨の足 */
  foot?: [number, number] | 0;
  /** 打者の正面の壁の隣に、別に立つ形。[板の側, 壁の幅, 高さ, 色, すき間, 板の下端] */
  apart?: [1 | -1, number, number, number, number, number];
}

type Kind = BoardFace['kind'];
type Lay = BoardFace['lay'];
type Clock = NonNullable<BoardFace['clock']> | '-';
type Extra = Omit<Partial<Row>, 'kind' | 'lay' | 'clock' | 'src'>;
const row = (src: BoardSource) => (kind: Kind, lay: Lay = 'LOW', clock: Clock = 'L', o: Extra = {}): Row =>
  ({ kind, lay, ...(clock === '-' ? {} : { clock }), ...o, src });
const P = row('PHOTO');
const T = row('TEXT');
/** 方式は推定で、箱の大きさや位置だけ航空写真で測ったもの */
const E = row('EST');

const BLACK = 0x17191c;
const INK = 0x1c2a2e;

export const BOARD_ROWS: Record<string, Row> = {
  // 北海道
  旭川スタルヒン球場: P('FLIP', 'LOW', 'L', { c: 0x1d2b2b, w: 23, h: 6.2, y: 7, foot: [21, 0x1a2524] }),
  札幌市円山球場: T('LED', 'LOW', 'L'),
  帯広の森野球場: P('FLIP', 'LOW', 'L', { c: 0x24403a, w: 27, h: 6.8, y: 7.4, foot: [21.5, 0x1f332e] }),
  岩見沢市営球場: P('FLIP', 'LOW', 'R', { c: 0x1c2c36, foot: [18, 0x1a2a30] }),
  ウインドヒルひがし北海道スタジアム: P('LED', 'LOW', 'R', { c: 0x1b2a29 }),
  深川市民球場: T('FLIP', 'LOW', 'L', { w: 22, h: 7 }),
  芦別市民球場: T('FLIP', 'LOW', 'L', { w: 22 }),
  北見東陵公園野球場: T('LAMP'),
  エムデジ桜ケ丘球場: T('PANEL'),
  札幌市モエレ沼公園野球場: T('LAMP', 'LOW', 'L', { c: INK }),
  札幌市麻生球場: T('PANEL', 'LOW', '-', { kanji: true }),

  // 東北
  オーシャンスタジアム: T('LED', 'LOW', 'L', { w: 30, h: 8 }),
  弘前市運動公園はるか夢球場: P('FLIP', 'FLANK', 'TOP', { c: 0x2a3637, foot: [26, 0x2a3a38] }),
  青森県営野球場: T('LAMP', 'LOW', 'L'),
  青森市営野球場: T('LAMP', 'LOW', 'L', { w: 23, c: INK }),
  六戸メイプルスタジアム: T('LAMP'),
  八戸市長根公園野球場: T('LED', 'LOW', 'L', { w: 24, c: INK }),
  きたぎんボールパーク: P('LED', 'RIGHT', 'L', { c: 0x1d3644, shape: 'SLAB', foot: [25, 0x1a2f3b] }),
  花巻球場: T('LED', 'LOW', 'L', { c: INK, w: 21, deg: -7.5 }),
  岩手県営野球場: P('FLIP', 'LOW', 'L', { c: 0x1a1d1f, w: 25, h: 7.8, y: 8, shape: 'SLAB', foot: [22, 0x1b2622] }),
  森山総合公園野球場: T('LED', 'LOW', '-', { c: BLACK }),
  さきがけ八橋球場: P('FLIP', 'LOW', 'L', { c: 0x1f2f38, yellow: true, foot: [20, 0x26343a] }),
  山田久志サブマリンスタジアム: T('LED', 'LOW', 'L', { w: 23, c: INK }),
  ヤマリョースタジアム山形: T('LED', 'LOW', 'L', { c: 0x1c3330 }),
  鶴岡ドリームスタジアム: P('LAMP', 'LOW', '-', { c: 0x1d3064, h: 7, y: 9, names: 'LED', foot: [22, 0x1d3064] }),
  天童市スポーツセンター野球場: T('FLIP', 'LOW', 'L', { w: 28 }),
  皆川球場: T('LAMP', 'LOW', 'L', { w: 23, names: 'PANEL' }),
  新庄市民球場: T('LED', 'LOW', 'L', { w: 24, c: INK }),
  仙台市民球場: T('FLIP', 'LOW', 'L'),
  利府町中央公園野球場: P('LAMP', 'LOW', 'L', { c: 0x1a2022, names: 'FLIP', sbo: true, w: 23, h: 7, y: 7.5, foot: [22, 0x1a2022] }),
  'セイホクパーク石巻（石巻市民球場）': T('LED', 'LOW', 'L', { c: INK }),
  福島市信夫ケ丘球場: T('PANEL'),
  しらさわグリーンパーク野球場: T('LED', 'LOW', 'L', { c: INK }),
  名取市民球場: T('FLIP', 'LOW', 'L', { w: 21, names: 'PANEL' }),
  蔵王球場: T('FLIP', 'LOW', 'L', { names: 'PANEL' }),
  平成の森しおかぜ球場: T('FLIP', 'SCORE', 'L', { c: 0x27406a, w: 16, h: 5, foot: [16, 0x27406a] }),
  ヨークいわきスタジアム: P('LED', 'LOW', 'L', { c: 0x28202e, foot: [32, 0x24564a] }),
  福島県営あづま球場: P('LED', 'FLANK', 'MID'),
  ヨーク開成山スタジアム: P('LED', 'LOW', '-', { c: 0x232628, foot: [28, 0x232628] }),
  いわき市平野球場: T('PANEL', 'LOW', 'L'),
  白河グリーンスタジアム: T('PANEL'),
  あいづ球場: T('LAMP', 'LOW', 'L', { c: INK }),

  // 北関東
  ノーブルホームスタジアム水戸: P('LED', 'LOW', 'L', { c: 0x1b2536, foot: [25, 0x2a62b8] }),
  'J:COMスタジアム土浦': P('LED', 'LOW', 'L', { c: 0x24272a }),
  ひたちなか市民球場: T('LED', 'LOW', 'L', { w: 29 }),
  日立市池の川さくらスタジアム: P('LED', 'LOW', 'L', { c: 0x1c2024, w: 21, h: 7.6, y: 6.6, foot: [19, 0x1c2024] }),
  笠間市民球場: P('LED', 'LOW', 'L', { c: 0x1b2a33, w: 25, h: 5.6, y: 7, foot: [20, 0x1f3a34] }),
  エイジェックスタジアム: T('LED', 'LOW', 'L'),
  真岡ハイトラ運動公園野球場: T('LED', 'LOW', 'L', { c: INK }),
  県立堀原運動公園野球場: T('PANEL'),
  とちぎ木の花スタジアム: T('PANEL'),
  清原球場: T('LED', 'LOW', 'L'),
  上毛新聞敷島球場: T('LED', 'LOW', 'L', { c: 0x1d2536, foot: [24, 0x1d2536] }),
  '小倉クラッチ・スタジアム': T('LAMP', 'LOW', 'L', { c: INK }),
  高崎市城南球場: T('LAMP', 'LOW', 'L', { c: INK }),
  グレースイン前橋市民球場: P('FLIP', 'LOW', 'TOP', { c: 0x235244, foot: [20, 0x235244], h: 6 }),

  // 埼玉
  埼玉県営大宮公園野球場: P('LAMP', 'LOW', 'L', { c: 0x1f1f20, shape: 'SLAB', foot: [24, 0x5d8f58] }),
  上尾市民球場: P('LED', 'LOW', 'TOP', { c: 0x1f3a56, shape: 'SLAB', h: 7, y: 7.2, foot: [22, 0x3a7a56] }),
  レジデンシャルスタジアム大宮: P('FLIP', 'TOP', 'L', { c: 0x27493f, shape: 'SLAB', w: 26, h: 8.6, y: 4.6, foot: [26, 0x27493f] }),
  'アイル・スタジアム浦和': P('FLIP', 'LOW', 'L', { c: 0x3a5a4c, rim: 0xb9c4ba, shape: 'SLAB', yellow: true, w: 26, h: 8, y: 7.2, foot: [22, 0x274a42] }),
  朝霞市営球場: T('LAMP', 'LOW', 'L', { w: 22 }),
  越谷市民球場: P('FLIP', 'LOW', 'MID', { c: 0x2d5a48, w: 24, h: 7.4, y: 6.6, foot: [18, 0x2d5a48] }),
  川口市営球場: T('FLIP'),
  所沢航空記念公園野球場: P('FLIP', 'LOW', '-', { names: 'PANEL', kanji: true, c: 0x2c3a36 }),
  川越初雁球場: P('PANEL', 'LOW', '-', { c: 0x464d52, w: 18, h: 5.2, apart: [-1, 16, 9, 0x2f6b4f, 2.6, 1.4] }),
  ケイアイスタジアム: T('LAMP', 'LOW', 'L', { w: 22 }),
  ハレニワスタジアム熊谷: T('LAMP', 'LOW', 'L', { c: INK }),
  北本総合公園野球場: T('FLIP'),
  飯能市民球場: T('LAMP', 'LOW', 'L', { names: 'PANEL' }),

  // 千葉
  ゼットエーボールパーク: P('FLIP', 'LOW', 'L', { c: 0x2a5a9c, sbo: true, foot: [31, 0x2a5a9c] }),
  青葉の森スポーツプラザ野球場: P('LAMP', 'LOW', 'TOP', { c: 0x2c5a48, kanji: true, h: 5.6 }),
  千葉県総合スポーツセンター野球場: T('LED', 'LOW', 'L', { c: INK }),
  船橋市民球場: T('FLIP', 'LOW', 'L'),
  浦安市運動公園野球場: T('LAMP', 'LOW', 'L', { w: 24 }),
  'ナスパ・スタジアム': P('FLIP', 'LOW', 'L', { c: 0x2b5ba4, shape: 'SLAB', w: 25, h: 8.4, y: 7, foot: [22, 0x3f7fc0] }),
  長生の森公園野球場: P('FLIP', 'LOW', 'L', { c: 0x1d3238, yellow: true, w: 26, h: 7.4, y: 7.2, foot: [22, 0x3a6076] }),
  袖ケ浦市営球場: T('FLIP', 'LOW', 'L', { w: 21 }),
  第一カッター球場: T('LAMP', 'LOW', 'L', { c: INK }),
  柏の葉公園野球場: T('FLIP'),
  成田市大谷津運動公園野球場: T('PANEL'),
  佐倉市岩名球場: P('LAMP', 'LOW', 'L', { c: 0x23262f, w: 24, h: 8.2, y: 6.6, foot: [21.5, 0x2b2e36] }),
  鴨川市営球場: P('PANEL', 'LOW', '-', { c: 0x2f7a55, kanji: true, w: 15, h: 5 }),

  // 東京
  スリーボンドスタジアム八王子: T('LED', 'LOW', 'L', { c: INK }),
  ジャイアンツタウンスタジアム: T('LED', 'LOW', 'L'),
  駒沢オリンピック公園硬式野球場: P('LAMP', 'SCORE', 'MID', { c: 0x2a2c30, sbo: true, w: 13, h: 7, y: 4.4, foot: [12, 0x2a2c30] }),
  オーエンススタジアム江戸川: T('LAMP', 'LOW', 'L', { c: INK }),
  大田スタジアム: P('LAMP', 'LOW', '-', { c: 0x1e1e1f, shape: 'SLAB', w: 25, h: 6.4, y: 8, foot: [21, 0x1e1e1f] }),
  府中市民球場: P('LED', 'LOW', 'L', { c: 0x1c4438 }),
  多摩市一本杉公園野球場: T('PANEL', 'LOW', 'L'),
  上柚木公園野球場: T('LAMP', 'LOW', 'L', { c: INK }),
  明治神宮第二球場: P('LED', 'LOW', 'TOP', { c: 0x35483f, kanji: true, w: 18, h: 5.8 }),

  // 神奈川・山梨
  サーティーフォー保土ケ谷球場: P('LED', 'LOW', 'TOP', { c: 0x35504c, foot: [26, 0x2c4340] }),
  バッティングパレス相石スタジアムひらつか: P('LED', 'LOW', 'L', { c: 0x1d2742, rim: 0xe4e8ea, shape: 'SLAB', w: 30, h: 8.2, y: 8.6, foot: [18, 0x46536e] }),
  相模原ギオンベースボールパーク: P('LAMP', 'LOW', 'L', { c: 0x2c2b27, w: 23, h: 7, y: 8.2, foot: [17, 0x8b8064] }),
  横須賀スタジアム: P('LED', 'LOW', 'L', { c: 0x3f7fc0, shape: 'SLAB', w: 27, h: 8, y: 6.6, foot: [22, 0x3f7fc0] }),
  大和スタジアム: P('LAMP', 'LOW', 'L', { c: 0x16191c, w: 26, h: 7.2, y: 7.6, foot: [24, 0x16191c] }),
  等々力球場: P('LED', 'LOW', 'L', { c: 0x1b2528, shape: 'SLAB', w: 24, h: 8.2, y: 7.6, foot: [21, 0x3a5a4e] }),
  藤沢市八部野球場: T('LED', 'LOW', 'L', { c: INK }),
  中栄信金スタジアム秦野: P('FLIP', 'LOW', 'L', { c: 0x16191a, w: 24, h: 7.2, y: 7.4, foot: [21, 0x274238] }),
  小田原球場: T('FLIP', 'LOW', 'L', { w: 28 }),
  '俣野公園・横浜薬大スタジアム': P('FLIP', 'LOW', 'L', { c: 0x2b3f36, w: 18, h: 5.8, apart: [1, 16, 6.4, 0x79ae74, 8, 1.6] }),
  'いせはらサンシャイン・スタジアム': P('LED', 'LOW', 'L', { c: 0x1d1f22, foot: [20, 0x1d1f22] }),
  山日YBS球場: P('LAMP', 'LOW', 'L', { foot: [25, 0x5d6b5c] }),

  // 新潟・長野
  三条パール金属スタジアム: P('FLIP', 'LOW', 'L', { foot: [22, 0x17191a] }),
  新潟市鳥屋野運動公園野球場: P('LAMP', 'SCORE', 'L', { c: 0x1d3f36, w: 24, h: 3.6, y: 8.2, foot: [24, 0x1d3f36] }),
  新潟市小針野球場: T('FLIP', 'LOW', 'L', { foot: 0 }),
  みどりと森の運動公園野球場: P('LED', 'SCORE', 'L', { c: 0x1f4a3c, w: 25, h: 4.4, y: 6.6, foot: [25, 0x1f4a3c] }),
  新発田市五十公野公園野球場: T('FLIP', 'LOW', 'L', { names: 'PANEL' }),
  五泉市営野球場: T('PANEL', 'LOW', 'L'),
  長岡市悠久山野球場: T('FLIP', 'LOW', 'L', { w: 23 }),
  ベーマガSTADIUM: P('FLIP', 'LOW', 'L', { c: 0x34393c, rim: 0x15181a, w: 22, h: 8, y: 7.4, foot: [19, 0x4a5053] }),
  柏崎市佐藤池野球場: T('PANEL', 'LOW', 'L'),
  高田城址公園野球場: T('LED', 'LOW', 'L', { c: 0x1d1f21, w: 20, h: 6, y: 5.8, foot: [18, 0x1d1f21] }),
  セキスイハイム松本スタジアム: T('LAMP', 'LOW', 'L'),
  しんきん諏訪湖スタジアム: T('LAMP', 'LOW', 'L', { names: 'PANEL' }),
  見附運動公園野球場: T('PANEL'),
  糸魚川市美山球場: T('PANEL'),
  長野県営上田野球場: T('LED', 'LOW', 'L', { c: INK }),
  長野オリンピックスタジアム: P('FLIP', 'FLANK', 'L', { c: 0x56665a, h: 6.4, y: 13, yellow: true }),

  // 北陸
  富山市民球場アルペンスタジアム: P('LED', 'SIDE', 'MID', { shape: 'SLAB', foot: [20, 0x2f6b56] }),
  ボールパーク高岡: P('FLIP', 'LOW', '-', { c: 0x2c4460, w: 23, h: 7.4, y: 7.6, foot: [22, 0x2c4460] }),
  富山県営富山野球場: T('FLIP', 'LOW', 'L', { w: 25, c: INK }),
  魚津市桃山野球場: T('LAMP', 'LOW', 'L', { c: INK }),
  石川県立野球場: P('FLIP', 'LOW', 'L', { c: 0x22413a, foot: [26, 0x22413a] }),
  弁慶スタジアム: T('FLIP', 'LOW', 'L'),
  金沢市民野球場: T('LAMP', 'LOW', 'L', { names: 'PANEL' }),
  'セーレン・ドリームスタジアム': P('LED', 'LOW', 'TOP', { c: 0x23446a, shape: 'SLAB', foot: [20, 0x2b4a48] }),
  敦賀市総合運動公園野球場: P('FLIP', 'LOW', 'L', { foot: [22, 0x4b5038] }),
  福井フェニックススタジアム: P('FLIP', 'LOW', 'L', { c: 0x24413a, yellow: true, w: 25, h: 7.6, y: 6.6, foot: [24, 0x34564a] }),

  // 東海
  浜松球場: P('LED', 'LOW', 'L', { c: 0x1c1d22, foot: [19, 0x24262b] }),
  愛鷹球場: P('LED', 'LOW', 'L', { c: 0x2d3b38, foot: [21, 0x2f5a48] }),
  'ちゅ〜るスタジアム清水': P('FLIP', 'LOW', 'R', { c: 0x446a5c, rim: 0xa9c0b6, w: 24, h: 7.2, y: 8, foot: [21, 0x2f6b56] }),
  富士球場: T('FLIP', 'LOW', 'L', { names: 'PANEL' }),
  島田球場: T('PANEL', 'LOW', '-', { w: 17, h: 5.2 }),
  掛川いこいの広場野球場: T('PANEL'),
  岡崎レッドダイヤモンドスタジアム: P('LAMP', 'LOW', 'L', { foot: [22, 0x2c4a44] }),
  熱田愛知時計120スタジアム: T('LAMP', 'LOW', 'L', { names: 'PANEL' }),
  小牧市民球場: P('LED', 'LOW', 'L', { c: BLACK, w: 26, h: 9, y: 8, foot: [22, BLACK] }),
  阿久比球場: P('PANEL', 'LOW', 'MID', { c: 0x2a4c40, kanji: true, w: 16, h: 7 }),
  豊橋市民球場: T('LED', 'SCORE', 'L', { c: 0x8a985c, w: 14.7, h: 4.8, y: 7.4, deg: 14, foot: [14, 0x8a985c] }),
  豊田市運動公園野球場: P('LAMP', 'LOW', 'MID', { c: 0x25353f, w: 22, h: 8.8, y: 7.4, foot: [21, 0x25353f] }),
  刈谷球場: T('FLIP', 'LOW', 'L', { w: 24 }),
  春日井市民球場: P('FLIP', 'LOW', 'L', { c: 0x35443f, w: 22, h: 5.8, y: 6, sbo: true, foot: [16, 0x3f8f6a] }),
  ぎふしん長良川球場: T('LED', 'LOW', 'L'),
  大垣市営北公園野球場: T('FLIP', 'LOW', 'L', { names: 'LAMP', w: 23 }),
  カヤバスタジアム: T('LAMP', 'LOW', 'L', { c: INK }),
  関市民球場: T('LAMP', 'LOW', 'L', { w: 24 }),
  夜明け前スタジアム: T('FLIP', 'LOW', 'L', { w: 28 }),
  津球場公園内野球場: P('LED', 'SIDE', '-', { c: 0x1f4236, shape: 'SLAB', kanji: true, h: 9.6, y: 3.4, foot: [24, 0x1f4236] }),
  四日市市営霞ヶ浦第一野球場: P('LED', 'LOW', '-', { shape: 'SLAB', h: 5.4, y: 7.6, foot: [28, 0x2c5a48] }),
  ダイムスタジアム伊勢: T('LED', 'LOW', 'L', { w: 23, c: INK }),
  くまのスタジアム: P('FLIP', 'RIGHT', 'L', { c: 0x4a4754, names: 'PANEL', kanji: true, w: 21, h: 5.4 }),

  // 近畿
  マイネットスタジアム皇子山: P('LAMP', 'LOW', 'L', { c: 0x1a2130, foot: [20, 0x1e2a30] }),
  わかさスタジアム京都: P('LED', 'LOW', 'L', { c: 0x6a4a24, rim: 0x8c6a34 }),
  太陽が丘球場: P('FLIP', 'LOW', 'L', { c: 0x1a2024 }),
  あやべ球場: P('LED', 'LOW', 'L', { c: 0x223a34 }),
  大阪シティ信用金庫スタジアム: P('LAMP', 'FLANK', 'L', { shape: 'SLAB', h: 6.6, y: 9.4, foot: [19, 0x1b1d20] }),
  南港中央野球場: P('LAMP', 'LOW', 'L', { c: 0x1b1c26, foot: [24, 0x1b1c26] }),
  万博記念公園野球場: T('FLIP', 'LOW', 'L', { w: 23 }),
  住之江公園野球場: T('FLIP', 'LOW', 'L', { w: 21 }),
  豊中ローズ球場: T('LAMP', 'LOW', 'L', { c: 0x1d2a2f, w: 23, h: 7.4, y: 4, foot: [23, 0x1d2a2f] }),
  くら寿司スタジアム堺: T('LED', 'LOW', 'L', { c: INK }),
  花園セントラルスタジアム: P('FLIP', 'LOW', 'L', { c: 0x2f7a5a, w: 19, h: 7.4, y: 7.8, foot: [28, 0x1f5a40] }),
  明石トーカロ球場: P('LED', 'LOW', 'L', { c: 0x1b2740, foot: [26, 0x1b2740] }),
  淡路佐野運動公園第1野球場: T('FLIP'),
  ウインク球場: P('FLIP', 'LOW', 'TOP', { c: 0x24383c, shape: 'SLAB', w: 28, h: 7.8, y: 7.6, foot: [22, 0x33474c] }),
  高砂市野球場: T('PANEL', 'LOW', 'L', { w: 21 }),
  ベイコム野球場: P('FLIP', 'LOW', 'L', { c: 0x2c2f34, w: 24, h: 7, y: 5.6, foot: [23, 0x2c2f34] }),
  アメニスキッピースタジアム: T('FLIP', 'LOW', 'L', { w: 21 }),
  こうのとりスタジアム: T('LAMP', 'LOW', 'L', { c: INK }),
  さとやくスタジアム: T('FLIP', 'LOW', 'L'),
  大和郡山市営球場: T('LAMP', 'LOW', 'L'),
  上富田スポーツセンター野球場: T('PANEL', 'LOW', 'L'),
  紀三井寺公園野球場: P('FLIP', 'LOW', 'L'),

  // 中国
  どらドラパーク米子市民球場: P('LED', 'LOW', 'L', { c: 0x24443a, foot: [21, 0x2c5548] }),
  島根県立浜山公園野球場: T('LAMP', 'LOW', 'L', { names: 'PANEL', deg: 4.2 }),
  松江市営野球場: T('LED', 'LOW', 'L', { c: INK }),
  エイコンスタジアム: P('LAMP', 'LEFT', 'MID', { c: 0x1a1f2e }),
  倉敷市営球場: P('LAMP', 'LOW', 'MID', { c: 0x1c2a40, w: 24, h: 8, y: 6.8, foot: [21, 0x1c2a40] }),
  ぶんちゃんしまなみ球場: P('LED', 'LOW', 'L', { c: 0x1f4a3c, foot: [22, 0x1f4a3c] }),
  'Balcom BMWスタジアム': T('LAMP', 'LOW', 'L', { c: INK }),
  鶴岡一人記念球場: P('FLIP', 'LOW', '-', { c: 0x393b3e, w: 21, h: 6.6, y: 6.6, foot: [18, 0x2f5a48] }),
  三次きんさいスタジアム: P('FLIP', 'SIDE', 'L', { c: 0x1d2b3a, yellow: true, w: 27, h: 9.4, y: 4.4, foot: [23, 0x2c5a48] }),
  エブリイ福山市民球場: P('FLIP', 'LOW', 'L', { c: 0x22333b, yellow: true, w: 26, h: 8.6, y: 7.6, foot: [21, 0x1f4a3c] }),
  東広島アクアスタジアム: T('FLIP', 'LOW', 'L'),
  山口マツダ西京きずなスタジアム: T('LAMP', 'LOW', 'L'),
  ユーピーアールスタジアム: T('LED', 'LOW', 'L'),
  津田恒実メモリアルスタジアム: T('LED', 'LOW', '-', { w: 16, h: 6 }),
  オーヴィジョンスタジアム下関: P('FLIP', 'LOW', 'L', { c: 0x172740, shape: 'SLAB', w: 28, h: 9, y: 8, foot: [25, 0x172740] }),

  // 四国
  むつみスタジアム: P('FLIP', 'LOW', 'L', { c: 0x33443f, foot: [22, 0x55605a] }),
  オロナミンC球場: T('LED', 'LOW', 'L'),
  レクザムスタジアム: P('FLIP', 'LOW', 'L', { c: 0x453631, foot: [17, 0x6f7f78] }),
  レクザムボールパーク丸亀: P('LED', 'LOW', 'L', { c: 0x1a1c1e, foot: [22, 0x1a1c1e] }),
  マドンナスタジアム: T('FLIP'),
  今治市営球場: T('FLIP'),
  西条市ひうち球場: T('LED', 'LOW', 'L', { c: INK }),
  宇和島市営丸山球場: P('FLIP', 'SIDE', 'TOP', { c: 0x2c665a, kanji: true, sbo: true, w: 20, h: 8, y: 5, foot: [20, 0x2c665a] }),
  高知県立春野運動公園野球場: T('LAMP', 'LOW', 'L'),
  高知市野球場: P('FLIP', 'LOW', 'L', { c: 0x1d1f21, h: 5.8, y: 6.8, foot: [34, 0x1d1f21] }),

  // 九州・沖縄
  北九州市民球場: P('LAMP', 'LOW', 'TOP', { c: 0x1b2b38, shape: 'SLAB', foot: [16, 0x2f6b56] }),
  光陵グリーンスタジアム: T('LAMP', 'LOW', 'L'),
  筑豊緑地野球場: T('LAMP', 'LOW', 'L', { c: INK }),
  大牟田延命球場: T('LAMP'),
  春日公園野球場: T('FLIP', 'LOW', 'L', { names: 'PANEL' }),
  小郡市野球場: P('LAMP', 'LOW', 'L', { c: 0x3a7068, w: 23, h: 6.4, y: 7.6, foot: [20, 0x3a7068] }),
  久留米市野球場: P('LAMP', 'LOW', 'L', { c: 0x23405a, w: 24, h: 7.4, y: 7.2, foot: [21, 0x3a7a62] }),
  さがみどりの森球場: T('LED', 'LOW', 'L', { c: INK, w: 24, deg: -1.5 }),
  // 黒い横長の板の下に、同じ幅の黒い壁（打者の背景）
  唐津市野球場: P('LED', 'LOW', 'L', { c: 0x15191d, w: 20, h: 4.4, y: 7.6, foot: [20, 0x171b20] }),
  佐賀市立野球場: T('FLIP', 'LOW', 'L', { w: 23, names: 'PANEL' }),
  諫早市第1野球場: T('LED', 'LOW', 'L', { c: INK }),
  佐世保市総合グラウンド野球場: E('FLIP', 'LOW', 'L', { w: 19, h: 6.4, apart: [1, 28, 8.6, 0x2a6148, 1, 1.4] }),
  リブワーク藤崎台球場: P('LED', 'RIGHT', 'L', { kanji: true }),
  別大興産スタジアム: T('LED', 'LOW', 'L', { c: INK }),
  ひなたサンマリンスタジアム宮崎: P('LED', 'FLANK', 'L', { h: 7, y: 12, shape: 'SLAB', foot: [25, 0x1f3a34] }),
  ひなたアイビースタジアム: T('FLIP'),
  平和リース球場: T('LED', 'LOW', 'L'),
  鴨池市民球場: T('FLIP', 'LOW', 'L'),
  沖縄セルラースタジアム那覇: T('LED', 'LOW', 'L'),
  コザしんきんスタジアム: T('LED', 'LOW', 'L', { c: INK, deg: 2.2 }),
  Agreスタジアム北谷: T('LED', 'LOW', 'L', { c: INK }),
  'ANA BALL PARK浦添': P('LED', 'FLANK', 'MID', { c: 0x1f4a46, w: 33, h: 4.6, y: 8, foot: [24, 0x1f4a46] }),
  アトムホームスタジアム宜野湾: P('LED', 'LOW', 'MID', { c: 0x25335e, h: 5.6 }),
};

/** 手がかりのない球場。小さな球場は得点だけの板、ほかは磁気反転式で、選手名は得点の下 */
const guess = (width: number): Row => row('EST')(width <= 16 ? 'PANEL' : 'FLIP', width <= 16 ? 'SCORE' : 'LOW', 'L');

/** 個別に作り込んである得点板 */
const ownMade = (l: StadiumLook) => l.board.lineups !== undefined || l.board.twin !== undefined || ['KOSHIEN', 'JINGU', 'YOKOHAMA'].includes(l.board.shape);

/** 外観データの得点板に、この表の値を重ねる */
export function withBoard(name: string, l: StadiumLook): StadiumLook {
  if (ownMade(l)) return l;
  const { src: _src, c, rim, w, h, y, deg, shape, foot, apart, ...face } = BOARD_ROWS[name] ?? guess(l.board.width);
  const base = { ...l, board: { ...l.board, face } };
  const color = c ?? l.board.color;
  if (apart) {
    const [side, ww, wh, wc, gap, low] = apart;
    const at = beside(side, [ww, wh, wc], [color, w ?? l.board.width], { gap, low });
    return { ...base, screen: at.screen, board: { ...at.board, face, ...(h === undefined ? {} : { h }) } };
  }
  const width = w ?? l.board.width;
  return {
    ...base,
    board: {
      ...base.board, color, width,
      // 高さを測っていない板は、写真に多い「幅の3割」ほどにする
      h: h ?? l.board.h ?? Math.max(4.8, Math.min(8, width * 0.31)),
      ...(rim === undefined ? {} : { rim }), ...(y === undefined ? {} : { y }), ...(deg === undefined ? {} : { deg }), ...(shape ? { shape } : {}),
      ...(foot === undefined ? {} : foot === 0 ? { legs: true } : { foot: { w: foot[0], color: foot[1] } }),
    },
  };
}

export const boardSourceOf = (name: string): BoardSource => BOARD_ROWS[name]?.src ?? 'EST';
