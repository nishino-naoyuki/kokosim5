import { addDays, type GameDate } from '../core/calendar';

/**
 * 都道府県ごとの、秋季大会の県予選の方式と、夏の地方大会のシード。
 * 2024〜2026年の実際の方式を調べて、ゲームで動かせる形に直したもの。
 * 地区割りは cupZones.ts。地区の中のブロックやリーグの分け方は、抽選で決める。
 * 実際との違いと出典の一覧は doc/prefectural_tournament_formats.md
 *
 * ok … 方式と数の両方を資料で確かめた。false は、少なくとも一部の数字が推定（note に、どこが推定かを書く）
 */

/**
 * ALL     … 予選なし。全校が1つのトーナメントに出る
 * BLOCK   … ブロックごとの予選トーナメントで、県大会に出る学校を決める（敗者復活のある県もある）
 * LEAGUE  … 総当たりのリーグ戦の上位が、県大会へ進む
 * SEEDING … 予選はシードを決めるだけ。負けても県大会に出られる
 */
export type AutumnType = 'ALL' | 'BLOCK' | 'LEAGUE' | 'SEEDING';

export interface AutumnFormat {
  type: AutumnType;
  /** 予選を免除されて、県大会から出る学校の数（夏の成績の順） */
  exempt?: number;
  /** 予選のブロック（リーグ）の数 */
  blocks?: number;
  /** 敗者復活戦で県大会に進む学校の数 */
  revive?: number;
  /** 地区（schools.ts の districts）ごとのブロックの数。順番は districts と同じ */
  split?: readonly number[];
  /** 予選の地区（AUTUMN_ZONES）ごとの、ブロック（リーグ）の数と、敗者復活で進む数。blocks と revive は、その合計 */
  zones?: Readonly<Record<string, readonly [blocks: number, revive: number]>>;
  /** リーグ戦で、そのまま県大会に進む順位。省くと2位まで。1 なら、2位は敗者復活（代表決定戦）に回る */
  take?: 1;
  /** 県大会のシードの数 */
  seeds: number;
  /** 予選で終わりの都道（続きは地区大会にあたる本大会で行う） */
  preOnly?: true;
  ok: boolean;
  note: string;
}

export interface SummerFormat {
  seeds: number;
  /** シード校が登場する回（0始まり）。2 は「3回戦から」のスーパーシード */
  from?: 2;
  /** 県の2つの地区（schools.ts の districts）が、4回戦で初めて当たる。シードは地区ごとに半分ずつ */
  apart?: true;
  /** from の回から登場するのは、この地区（schools.ts の districts）だけ。ほかの地区は、ふつうのシード */
  fromIn?: string;
  /** 第2シードの数。第1シードとは、ブロックの決勝まで当たらない */
  second?: number;
  /** 抽選をやり直す回。その回に残っている校数で書く（8 なら準々決勝） */
  redraw?: readonly number[];
  /** はじめの rounds 回は、同じ地区（SUMMER_ZONES）の中で戦う。pods は、そこを勝ち抜ける地区ごとの数 */
  zones?: {
    rounds: number;
    pods: Readonly<Record<string, number>>;
    /** 県を分けずに抽選する年（2026年から何年おきか） */
    wholeEvery?: number;
  };
  /** はじめの何回かは、同じ地区（SUMMER_ZONES）どうしを当てない */
  avoid?: number;
  /** 画面に出す説明（シードの数と、登場する回のほかに） */
  note?: string;
  ok: boolean;
}

export interface PrefFormat {
  autumn: AutumnFormat;
  summer: SummerFormat;
  /** 出典 */
  src: readonly string[];
}

const all = (seeds: number, ok: boolean, note: string): AutumnFormat => ({ type: 'ALL', seeds, ok, note });
const block = (blocks: number, o: Partial<AutumnFormat> & Pick<AutumnFormat, 'ok' | 'note'>): AutumnFormat => ({ type: 'BLOCK', blocks, seeds: 8, ...o });
const seeding = (blocks: number, exempt: number, ok: boolean, note: string): AutumnFormat => ({ type: 'SEEDING', blocks, exempt, seeds: blocks + exempt, ok, note });
/** 地区ごとの予選。数の合計は、ここで足す */
const zoned = (type: AutumnType, zones: NonNullable<AutumnFormat['zones']>, o: Partial<AutumnFormat> & Pick<AutumnFormat, 'ok' | 'note'>): AutumnFormat => {
  const sum = (k: 0 | 1) => Object.values(zones).reduce((n, z) => n + z[k], 0);
  return { type, zones, blocks: sum(0), ...(sum(1) ? { revive: sum(1) } : {}), seeds: 8, ...o };
};
const summer = (seeds: number, ok: boolean, from?: 2, o: Partial<SummerFormat> = {}): SummerFormat => ({ seeds, ok, ...(from ? { from } : {}), ...o });
/** 夏の全国のシード校の一覧（2026年） */
const HBN = 'https://www.hb-nippon.com/articles/14137';
/** 実際の組み合わせと結果 */
const game = (id: number): string => `https://www.hb-nippon.com/tournaments/${id}`;
const wiki = (title: string): string => `https://ja.wikipedia.org/wiki/${title}`;

export const CUP_FORMATS: Readonly<Record<string, PrefFormat>> = {
  北海道: { autumn: zoned('BLOCK', { 札幌: [7, 0], 函館: [2, 0], 室蘭: [2, 0], 小樽: [1, 0], 空知: [1, 0], 旭川: [2, 0], 名寄: [1, 0], 北見: [1, 0], 十勝: [2, 0], 釧根: [1, 0] }, { seeds: 0, preOnly: true, ok: true, note: '10支部の予選から20校が全道大会へ（札幌7、函館・室蘭・旭川・十勝2、ほかの5支部は1。2026年）' }), summer: summer(0, false, undefined, { zones: { rounds: 2, pods: { 札幌: 16, 函館: 6, 室蘭: 6, 小樽: 4, 旭川: 8, 名寄: 2, 空知: 6, 十勝: 6, 釧根: 5, 北見: 5 } }, note: '2026年から支部予選を廃止。南北それぞれの大会で、1・2回戦は同じ地区の中で戦い、勝ち抜いた32校が地区をこえて優勝を争う。シードの有無は未確認で、なしとした' }), src: [game(1550), game(1552), 'https://www.doshinsports.com/article_detail/id=24766', 'https://ja.wikipedia.org/wiki/全国高等学校野球選手権南北海道大会', 'https://strike-web2.com/archives/315132', 'https://www.doshinsports.com/article_detail/id=23195', game(2019)] },
  青森県: { autumn: seeding(8, 0, true, '地区ブロック大会の1位と2位がシードになり、全校が県大会に出る'), summer: summer(8, true), src: [HBN, wiki('秋季東北地区高等学校野球大会')] },
  岩手県: { autumn: zoned('BLOCK', { 盛岡: [7, 0], 花北: [2, 2], 県南: [2, 3], 沿岸: [2, 1], 県北: [2, 0] }, { exempt: 1, ok: false, note: '5地区の予選と敗者復活から21校と、夏の優勝校で22校（2026年）。地区ごとの校数は実際と同じで、予選と敗者復活の内訳は推定' }), summer: summer(8, true), src: [HBN, 'https://www.iwate-np.co.jp/article/2026/9/2/196505', game(1971)] },
  宮城県: { autumn: block(16, { revive: 12, seeds: 4, ok: true, note: '1次予選の16校と、敗者復活の2次予選の12校で28校（2026年）。シードは4校' }), summer: summer(8, true), src: [HBN, 'https://news.yahoo.co.jp/articles/95c9f2889c1527e87d6136cd3934ae6ea1b01f4d'] },
  秋田県: { autumn: block(8, { revive: 8, ok: true, note: '2025年から全県8ブロックの一次予選と、敗者復活の二次予選で16校' }), summer: summer(8, true), src: [HBN, 'https://news.yahoo.co.jp/articles/bdc9421139883675c92cbbc2b572c46ea430d333'] },
  山形県: { autumn: seeding(7, 1, true, '2023年に地区予選を廃止。シード決定ブロック大会の1位7校と夏の優勝校がシード'), summer: summer(8, true), src: [HBN, 'https://www7.targma.jp/yamatsu/2023/08/22/385/'] },
  福島県: { autumn: zoned('BLOCK', { 県北: [4, 3], 県中: [4, 2], 県南: [4, 2], 会津: [4, 1], いわき: [4, 1], 相双: [1, 1] }, { exempt: 1, ok: false, note: '6支部の予選と敗者復活の31校に、夏の優勝校を加えて32校（2026年）。支部ごとの校数は実際と同じで、予選と敗者復活の内訳は推定' }), summer: summer(8, true), src: [HBN, 'https://www.minyu-net.com/news/detail/2026090708172354528', 'https://www.minpo.jp/articles/-/51538', game(1980)] },
  茨城県: { autumn: zoned('BLOCK', { 水戸: [4, 5], 県北: [4, 4], 県南: [4, 5], 県西: [4, 4] }, { ok: true, note: '4地区の一次予選で各4校、敗れた学校の二次予選で各4〜5校、合わせて34校（2026年）' }), summer: summer(16, true), src: [HBN, 'https://ibarakinews.jp/', game(1992)] },
  栃木県: { autumn: seeding(7, 1, true, '7ブロックの交流戦の1位と夏の優勝校がシードになり、全校が県大会に出る'), summer: summer(8, true), src: [HBN, 'https://www.shimotsuke.co.jp/articles/-/1406976'] },
  群馬県: { autumn: all(8, false, '全校のトーナメント（2026年に確認）。シードの数は未確認で、8校とした'), summer: summer(8, true), src: [HBN, wiki('秋季関東地区高等学校野球大会'), game(1916)] },
  埼玉県: { autumn: zoned('BLOCK', { 東部: [10, 0], 西部: [11, 0], 南部: [11, 0], 北部: [8, 0] }, { seeds: 4, ok: true, note: '4地区の予選から40校（東部10・西部11・南部11・北部8。2026年）。シードは夏の上位4校' }), summer: summer(16, true), src: [HBN, 'https://www.saitama-baseball.com/akichiku2026/', game(1995)] },
  千葉県: { autumn: block(28, { exempt: 1, revive: 19, ok: true, note: '地区予選28校・敗者復活19校・夏の優勝校で48校（2026年）' }), summer: summer(16, true), src: [HBN, 'https://www.chibanippo.co.jp/articles/1662728'] },
  東京都: { autumn: block(64, { seeds: 0, preOnly: true, ok: true, note: '9月に64ブロックの一次予選、10月に64校の本大会。夏の東西の8強を本大会で離して置く' }), summer: summer(16, true, 2, { fromIn: '東東京', note: '東東京と西東京の2つの大会で、シードは合わせて16校。西東京のシードは2回戦から登場する（2026年）' }), src: [HBN, wiki('秋季東京都高等学校野球大会'), wiki('全国高等学校野球選手権東東京大会')] },
  神奈川県: { autumn: zoned('LEAGUE', { '川崎・横浜北': [11, 0], '横浜南・横須賀': [14, 0], 北相: [7, 0], '湘南・西湘': [8, 0] }, { exempt: 1, ok: false, note: '4地区のリーグ戦の上位2校と、夏の優勝校で81校（2026年）。地区ごとのリーグの数は、ゲームの校数に合わせた推定' }), summer: summer(16, true), src: [HBN, 'https://www.kanagawa-baseball.com/fall/2026/', game(1948)] },
  山梨県: { autumn: all(8, true, '全校のトーナメント。夏の成績で8シード'), summer: summer(8, true), src: [HBN, wiki('秋季関東地区高等学校野球大会')] },
  新潟県: { autumn: all(4, true, '全校のトーナメント。夏の上位4校がシード'), summer: summer(8, true, undefined, { zones: { rounds: 2, pods: { 北: 16, 南: 16 }, wholeEvery: 3 }, note: '2回戦までは北と南に分かれて戦い、3回戦から混ざる。3年に1度（2026年など）は、はじめから全県で抽選する' }), src: [HBN, 'https://www.niigata-nippo.co.jp/articles/-/857171', 'https://www.niigata-nippo.co.jp/articles/-/895800'] },
  長野県: { autumn: zoned('BLOCK', { 北信: [3, 3], 東信: [3, 3], 中信: [3, 3], 南信: [3, 3] }, { ok: false, note: '4支部の予選から6校ずつ、24校（2026年）。実際の1次戦と2次戦は、ブロック予選と敗者復活で代用' }), summer: summer(8, true, undefined, { avoid: 2, note: '1・2回戦では、同じ支部（北信・東信・中信・南信）の学校が当たらない' }), src: ['https://www.nagano-hbf.jp/wp_hbf/wp-content/uploads/2026/06/108_youkou.pdf', HBN, 'https://nagano-hbf.jp/news/16675/', 'https://nagano-hbf.jp/news/15477/', game(1993)] },
  富山県: { autumn: all(4, true, '全校のトーナメント。夏の上位4校がシード'), summer: summer(8, true), src: [HBN, wiki('秋季北信越地区高等学校野球大会')] },
  石川県: { autumn: all(4, true, '全校のトーナメント。夏の上位4校がシード'), summer: summer(8, true, undefined, { note: '1・2回戦で同じ地区どうしの対戦が多いが、決まりがあるかは未確認' }), src: [HBN, 'https://ishikawa-hbf.jp/'] },
  福井県: { autumn: all(4, false, '全校のトーナメント（2026年に確認）。シードの数は未確認で、4校とした'), summer: summer(4, true), src: [HBN, wiki('秋季北信越地区高等学校野球大会'), game(1935)] },
  静岡県: { autumn: block(26, { exempt: 1, revive: 13, ok: true, note: '2023年から県で1つの予選。26ブロックの勝者・敗者復活13校・夏の優勝校で40校' }), summer: summer(16, true), src: [HBN, 'https://www.at-s.com/news/article/shizuoka/1298285.html'] },
  愛知県: { autumn: zoned('BLOCK', { 名古屋: [13, 4], 尾張: [8, 2], 知多: [3, 2], 西三河: [4, 7], 東三河: [4, 2] }, { exempt: 1, ok: false, note: '5地区の予選から49校と、夏の優勝校で50校（2026年）。地区ごとの校数は実際と同じ。東三河のリーグ戦などは、ブロック予選と敗者復活で代用' }), summer: summer(8, true, 2, { redraw: [8], note: '8つのブロックに分かれて戦い、準々決勝の前に抽選をやり直す' }), src: [HBN, 'https://www.aichi-kouyaren.com/pastgame_autumn/entry-3770.html', wiki('全国高等学校野球選手権愛知大会'), game(1939)] },
  岐阜県: { autumn: block(21, { exempt: 16, ok: true, note: '2025年から2段階。シード16校は二次から、残りは一次トーナメントで21校にしぼる' }), summer: summer(8, true, undefined, { redraw: [4], note: '4つのブロックに分かれて戦い、準決勝の前に抽選をやり直す' }), src: ['https://www.gifu-np.co.jp/articles/-/741994', HBN, 'https://ghbf.asfsite.jp/news/entry-8164.html'] },
  三重県: { autumn: zoned('SEEDING', { 北: [2, 0], 中: [3, 0], 南: [2, 0] }, { exempt: 1, ok: true, note: '3地区の予選の上位7校と夏の優勝校がシードになり、全校が県大会に出る（2026年）' }), summer: summer(8, true), src: [HBN, 'https://yomotto.jp/2025/03/07/2775373/', 'https://www.isenp.co.jp/2026/08/26/152123/', game(1899)] },
  滋賀県: { autumn: all(4, true, '全校のトーナメント。夏の上位4校がシード'), summer: summer(4, true), src: [HBN, 'https://takashi-baseball.com/aki-shiga-2026/'] },
  京都府: { autumn: block(16, { exempt: 16, seeds: 16, ok: false, note: '1次戦を勝ち抜いた16校と、そこから登場する16校で、32校の2次戦（2026年）。登場する16校の決め方は確認できず、夏の成績の順とした' }), summer: summer(8, true), src: [HBN, 'https://kyoto-hsbf.sakura.ne.jp/khsbf/tournament/r07/', game(1877)] },
  大阪府: { autumn: all(0, false, '全校のトーナメント。4回戦から組み合わせを決め直すかどうかと、シードの有無は未確認で、どちらもなしとした'), summer: summer(16, true, undefined, { zones: { rounds: 3, pods: { 北: 16, 南: 16 } }, redraw: [32], note: '3回戦までは北地区と南地区に分かれて戦い、勝ち残った32校で、4回戦からの抽選をやり直す' }), src: ['https://www.hb-nippon.com/articles/15052', game(1676), HBN, wiki('全国高等学校野球選手権大阪大会'), 'https://takashi-baseball.com/aki-osaka-2026/', game(2000)] },
  兵庫県: { autumn: zoned('BLOCK', { 阪神: [8, 6], 神戸: [8, 6], 播淡: [7, 5], 西播: [5, 4], 但丹: [4, 3] }, { exempt: 1, ok: false, note: '5地区の32ブロックの予選（2026年）と敗者復活に、夏の優勝校で57校（校数は2024年）。敗者復活の地区ごとの数は推定' }), summer: summer(16, true, undefined, { second: 16, redraw: [16, 8, 4], note: '第1シード16校と第2シード16校を16のブロックに分け、5回戦・準々決勝・準決勝の前に抽選をやり直す。春の優勝校と準優勝校は、決勝まで当たらない' }), src: ['https://www.kobe-np.co.jp/news/sports/koya/news/202606/0020481171.shtml', wiki('全国高等学校野球選手権兵庫大会'), HBN, 'https://note.com/shinno_g/n/nc5c3d99e9610', game(1801)] },
  奈良県: { autumn: all(1, true, '全校のトーナメント。夏の優勝校がシード'), summer: summer(4, true), src: [HBN, 'http://www1.kcn.ne.jp/~nhsbbf/'] },
  和歌山県: { autumn: block(4, { exempt: 4, seeds: 4, ok: true, note: '新人戦の4強は2次予選から。残りが1次予選で4つの枠を争い、2次予選は8校。ゲームには新人戦がないので、夏の4強で代用' }), summer: summer(4, true, undefined, { redraw: [4], note: '準決勝の前に抽選をやり直す' }), src: ['https://www.hb-nippon.com/articles/13959', HBN, 'https://wakayamashimpo.co.jp/2025/09/20250905_133537.html'] },
  鳥取県: { autumn: seeding(4, 0, true, '地区トーナメントで4シードを決め、全校が県大会に出る'), summer: summer(4, true), src: [HBN, wiki('秋季鳥取県高等学校野球大会')] },
  島根県: { autumn: block(16, { ok: false, note: '1次大会を勝った16校が2次大会へ（2026年に確認）。2次大会のシードの数は未確認で、8校とした' }), summer: summer(4, true), src: [HBN, 'https://shimanehbf.sakura.ne.jp/result/koshiki/', game(1949)] },
  岡山県: { autumn: zoned('LEAGUE', { 東部: [6, 3], 西部: [6, 2], 北部: [2, 1] }, { take: 1, ok: true, note: '3地区のリーグ戦14組の1位と、2位どうしの代表決定戦の6校で、県大会は20校（東部9・西部8・北部3。2026年）' }), summer: summer(8, true), src: [HBN, 'https://okayama-hbf.com/information/article/248', 'https://town.kct.co.jp/local/011032.html', game(1996)] },
  広島県: { autumn: zoned('BLOCK', { 西部: [4, 3], 北部: [4, 2], 南部: [6, 4], 東部: [5, 4] }, { ok: true, note: '4地区の1位校決定戦の19校と、敗者復活の13校で32校（2026年）' }), summer: summer(8, true), src: [HBN, 'https://www.chugoku-np.co.jp/articles/-/890779', 'https://hiroshima-hbf1950.com/img/file320.pdf', game(1990)] },
  山口県: { autumn: block(8, { seeds: 0, ok: true, note: 'シード8校を頭にした8ブロックの予選から、決勝大会の8校を決める' }), summer: summer(8, true, undefined, { note: '1・2回戦で同じ地区どうしの対戦が多いが、決まりがあるかは未確認' }), src: [HBN, 'https://yama.minato-yamaguchi.co.jp/e-yama/articles/108259'] },
  香川県: { autumn: all(8, true, '全校のトーナメント。夏の8強がシード'), summer: summer(4, true), src: [HBN, 'https://www.shikoku-np.co.jp/feature/baseball/2026/autumn/'] },
  徳島県: { autumn: all(4, false, '全校のトーナメント（2026年に確認）。シードの数は未確認で、4校とした'), summer: summer(4, true), src: [HBN, 'https://takashi-baseball.com/aki-tokushima-2026/', game(1972)] },
  愛媛県: { autumn: zoned('BLOCK', { 東予: [5, 0], 中予: [6, 0], 南予: [5, 0] }, { seeds: 4, ok: true, note: '東予5・中予6・南予5の地区予選から16校（2026年）。シードは4校' }), summer: summer(4, true), src: [HBN, 'https://www.ehime-np.co.jp/article/news202609240228', 'https://ehimehbb.jp/kiyaku/taikai.pdf', game(2007)] },
  高知県: { autumn: all(4, true, '全校のトーナメントで4シード'), summer: summer(4, true), src: [HBN, 'https://igosso-baseball-dataroom.ldblog.jp/', 'https://takashi-baseball.com/aki-kochi-2026/'] },
  福岡県: { autumn: block(16, { split: [8, 8], ok: true, note: '北部と南部の予選から8校ずつ（2026年から。2025年までは4校ずつ）' }), summer: { ...summer(16, true, 2), apart: true }, src: [HBN, 'https://fk-kokoyakyu.com/2026/08/22/1303/', 'https://fk-kokoyakyu.com/2026/06/20/1334/', 'https://fk-kokoyakyu.com/2026/07/16/0805/', 'https://fk-kokoyakyu.com/2026/07/31/0903-2/', wiki('全国高等学校野球選手権福岡大会')] },
  佐賀県: { autumn: all(4, false, '全校のトーナメント（2026年に確認）。シードの数は未確認で、4校とした'), summer: summer(4, true), src: [HBN, 'https://takashi-baseball.com/aki-saga-2026/', game(1951)] },
  長崎県: { autumn: all(8, false, '全校のトーナメント（2026年に確認）。シードの数は未確認で、8校とした'), summer: summer(8, true), src: [HBN, 'https://takashi-baseball.com/aki-nagasaki-2026/', game(1955)] },
  熊本県: { autumn: all(4, false, '全校のトーナメント（2026年に確認）。シードの数は未確認で、4校とした'), summer: summer(8, true), src: [HBN, 'https://takashi-baseball.com/aki-kumamoto-2026/', game(1950)] },
  大分県: { autumn: all(8, false, '全校のトーナメント（2026年に確認）。シードの数は未確認で、8校とした'), summer: summer(8, true), src: [HBN, 'https://takashi-baseball.com/aki-oita-2026/', game(1994)] },
  宮崎県: { autumn: all(8, true, '全校のトーナメントで8シード。新人大会の代わりに、夏の成績で決める'), summer: summer(8, true), src: [HBN, 'https://www.the-miyanichi.co.jp/miyaspo/gakusei/1081973.html'] },
  鹿児島県: { autumn: all(8, true, '全校のトーナメントで8シード。地区大会の代わりに、夏の成績で決める'), summer: summer(8, true), src: [HBN, 'https://373news.com/news/local/detail/220357/', 'https://kagoshima-kouyaren.jp/'] },
  沖縄県: { autumn: all(4, true, '全校のトーナメントで4シード。新人中央大会の代わりに、夏の成績で決める'), summer: summer(4, true), src: [HBN, 'https://kouyaren-okinawa.jp/', 'https://ryukyushimpo.jp/'] },
};

/**
 * 地区割りを入れる前の、秋（北海道は春も）の予選の方式。前の版のセーブで、もう始まっている自校の大会は、これで最後まで続ける
 */
export const AUTUMN_BEFORE_ZONES: Readonly<Record<string, AutumnFormat>> = {
  北海道: block(20, { split: [8, 12], seeds: 0, preOnly: true, ok: false, note: '10支部の予選から20校が全道大会へ。支部のデータがないので、北北海道8・南北海道12のブロックで代用' }),
  岩手県: block(15, { exempt: 1, revive: 6, ok: false, note: '5地区の予選と敗者復活から22校。夏の優勝校は県大会から。予選と敗者復活の内訳は推定' }),
  福島県: block(21, { exempt: 1, revive: 10, ok: false, note: '支部予選と敗者復活の31校に、夏の優勝校を加えて32校。予選と敗者復活の内訳は推定' }),
  茨城県: block(24, { revive: 10, ok: false, note: '地区予選から34校。地区の優勝と準優勝がシード。予選と敗者復活の内訳は推定' }),
  埼玉県: block(40, { exempt: 1, seeds: 4, ok: false, note: '4地区の予選から41校（2024年）。シードは夏の上位4校。ブロックの数は推定' }),
  神奈川県: { type: 'LEAGUE', blocks: 39, exempt: 2, seeds: 8, ok: false, note: '4地区のリーグ戦の上位2校が県大会へ、合わせて80校。夏の優勝校は予選免除。リーグの数は推定' },
  長野県: block(12, { revive: 12, ok: false, note: '4支部の予選から6校ずつ、24校。代表決定戦（敗者復活）の数は推定' }),
  愛知県: block(40, { exempt: 1, revive: 8, ok: false, note: '5地区の予選から48校と、夏の優勝校で49校。名古屋地区のリーグ戦は、ブロック予選と敗者復活で代用。実際のシードは12校だが、8校にそろえる' }),
  三重県: all(8, true, '2025年に地区予選を廃止。全校のトーナメントで8シード'),
  京都府: block(10, { revive: 6, ok: false, note: '1次戦の10ブロックと敗者復活から2次戦へ。2次戦の16校は推定' }),
  兵庫県: block(40, { exempt: 1, revive: 16, ok: false, note: '5地区のブロック予選と敗者復活の56校に、夏の優勝校で57校（2024年）。予選と敗者復活の内訳は推定' }),
  岡山県: { type: 'LEAGUE', blocks: 10, seeds: 8, ok: true, note: '地区予選のリーグ戦10組の上位2校で、県大会は20校（2025年）' },
  広島県: block(20, { revive: 12, ok: false, note: '4地区の変則トーナメントから32校。予選と敗者復活の内訳は推定' }),
  愛媛県: block(16, { seeds: 4, ok: true, note: '東予・中予・南予の地区予選から16校。シードは4校' }),
};

// ---------------------------------------------------------------------------
// 地区大会
// ---------------------------------------------------------------------------
export type Region = '北海道' | '東北' | '関東' | '東京' | '北信越' | '東海' | '近畿' | '中国' | '四国' | '九州';

interface RegionInfo {
  prefs: readonly string[];
  /** 秋の、各県の出場枠と、開催県の出場枠 */
  autumn: readonly [each: number, host: number];
  /** 春の、各県の出場枠と、開催県の出場枠。春の地区大会がない（別の地区に入る）ときは null */
  spring: readonly [each: number, host: number] | null;
  /** 秋の開催県の順番。2026年が0番目。2015年からの実際の順番をくり返す（分かっている年より先は推定） */
  hosts: readonly string[];
  /** 春の開催県の順番。省くと秋と同じ */
  springHosts?: readonly string[];
  /** 秋の抽選の日と、1回戦から決勝までの日（2026年の実際の日程。1つの回を何日かに分ける所は、主な日） */
  draw: string;
  days: string;
  /** 選抜の一般枠 */
  senbatsu: number;
}

export const REGIONS: Readonly<Record<Region, RegionInfo>> = {
  北海道: { prefs: ['北海道'], autumn: [20, 20], spring: [20, 20], hosts: ['北海道'], draw: '9/30', days: '10/7 10/9 10/11 10/14 10/15', senbatsu: 1 },
  東北: { prefs: ['青森県', '岩手県', '秋田県', '山形県', '宮城県', '福島県'], autumn: [3, 3], spring: [2, 3], hosts: ['宮城県', '青森県', '山形県', '秋田県', '福島県', '岩手県'], springHosts: ['青森県', '秋田県', '福島県', '岩手県', '宮城県', '山形県'], draw: '9/30', days: '10/12 10/14 10/16 10/17 10/19', senbatsu: 3 },
  関東: { prefs: ['茨城県', '栃木県', '群馬県', '埼玉県', '千葉県', '神奈川県', '山梨県'], autumn: [2, 3], spring: [2, 3], hosts: ['群馬県', '千葉県', '茨城県', '埼玉県', '栃木県', '神奈川県', '山梨県'], springHosts: ['千葉県', '埼玉県', '山梨県', '栃木県', '神奈川県', '群馬県', '茨城県'], draw: '10/8', days: '10/17 10/19 10/24 10/25', senbatsu: 4 },
  東京: { prefs: ['東京都'], autumn: [64, 64], spring: null, hosts: ['東京都'], draw: '9/28', days: '10/3 10/10 10/17 10/24 11/1 11/5', senbatsu: 1 },
  北信越: { prefs: ['新潟県', '長野県', '富山県', '石川県', '福井県'], autumn: [3, 4], spring: [1, 4], hosts: ['新潟県', '長野県', '福井県', '石川県', '富山県'], springHosts: ['長野県', '福井県', '石川県', '富山県', '新潟県'], draw: '9/30', days: '10/10 10/11 10/17 10/18', senbatsu: 2 },
  東海: { prefs: ['静岡県', '愛知県', '岐阜県', '三重県'], autumn: [3, 3], spring: [2, 2], hosts: ['三重県', '岐阜県', '静岡県', '愛知県'], springHosts: ['愛知県', '静岡県', '岐阜県', '三重県'], draw: '10/6', days: '10/17 10/18 10/24 10/25', senbatsu: 3 },
  近畿: { prefs: ['滋賀県', '京都府', '大阪府', '兵庫県', '奈良県', '和歌山県'], autumn: [2, 2], spring: [1, 3], hosts: ['京都府', '滋賀県', '和歌山県', '大阪府', '兵庫県', '奈良県'], springHosts: ['京都府', '滋賀県', '和歌山県', '大阪府', '兵庫県', '奈良県'], draw: '10/13', days: '10/17 10/25 10/31 11/1', senbatsu: 6 },
  中国: { prefs: ['鳥取県', '島根県', '岡山県', '広島県', '山口県'], autumn: [3, 4], spring: [1, 4], hosts: ['鳥取県', '広島県', '岡山県', '島根県', '山口県'], springHosts: ['島根県', '山口県', '広島県', '岡山県', '鳥取県'], draw: '10/12', days: '10/23 10/25 10/31 11/1', senbatsu: 2 },
  四国: { prefs: ['徳島県', '香川県', '愛媛県', '高知県'], autumn: [3, 3], spring: [2, 2], hosts: ['香川県', '徳島県', '高知県', '愛媛県'], springHosts: ['徳島県', '高知県', '愛媛県', '香川県'], draw: '10/20', days: '10/24 10/25 10/31 11/1', senbatsu: 2 },
  九州: { prefs: ['福岡県', '佐賀県', '長崎県', '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県'], autumn: [2, 2], spring: [2, 2], hosts: ['熊本県', '佐賀県', '長崎県', '鹿児島県', '沖縄県', '福岡県', '大分県', '宮崎県'], springHosts: ['鹿児島県', '沖縄県', '福岡県', '大分県', '宮崎県', '熊本県', '佐賀県', '長崎県'], draw: '10/16', days: '10/24 10/27 10/30 11/1', senbatsu: 4 },
};
export const REGION_NAMES = Object.keys(REGIONS) as Region[];

/** 近畿は、大阪と兵庫が3校。ほかの4府県は2校と、3位どうしの出場校決定戦の勝者2校（2026年から） */
const KINKI_THREE: readonly string[] = ['大阪府', '兵庫県'];
export const KINKI_DECIDER: readonly string[] = ['滋賀県', '京都府', '奈良県', '和歌山県'];

export const autumnRegion = (prefecture: string): Region => REGION_NAMES.find((r) => REGIONS[r].prefs.includes(prefecture))!;
/** 春は、東京が関東大会に加わる */
export const springRegion = (prefecture: string): Region => (prefecture === '東京都' ? '関東' : autumnRegion(prefecture));
export const regionPrefs = (r: Region, spring: boolean): readonly string[] => (spring && r === '関東' ? [...REGIONS.関東.prefs, '東京都'] : REGIONS[r].prefs);

export const hostOf = (r: Region, year: number, spring = false): string => {
  const hosts = (spring && REGIONS[r].springHosts) || REGIONS[r].hosts;
  return hosts[(((year - 2026) % hosts.length) + hosts.length) % hosts.length];
};

/** 地区大会に出られる、県の順位の数 */
export function berths(prefecture: string, year: number, spring: boolean): number {
  const r = spring ? springRegion(prefecture) : autumnRegion(prefecture);
  if (!spring && KINKI_THREE.includes(prefecture)) return 3;
  const [each, host] = (spring ? REGIONS[r].spring : REGIONS[r].autumn)!;
  return hostOf(r, year, spring) === prefecture ? host : each;
}

/** 2026年の日付を、その年の同じ曜日のころに直す。2日早い日から4日遅い日までに収まる */
export function sameWeekday(year: number, text: string): GameDate {
  const [month, day] = text.split('/').map(Number);
  // 2026年10月3日は土曜日
  const ahead = (new Date(Date.UTC(year, 9, 3)).getUTCDay() + 1) % 7;
  return addDays({ year, month, day }, ahead <= 2 ? -ahead : 7 - ahead);
}
/** 明治神宮大会の抽選と、1回戦から決勝までの日。実際の抽選は10月に地区の名前で行うが、ゲームでは10地区の優勝校がそろってから引く */
export const jinguDates = (year: number): { draw: GameDate; days: GameDate[] } => ({ draw: sameWeekday(year, '11/10'), days: ['11/19', '11/21', '11/23', '11/24'].map((d) => sameWeekday(year, d)) });
/** 秋季地区大会の抽選の日と、1回戦から決勝までの日。県大会が9月29日までかかるので、抽選は9月30日より早くしない */
export function autumnDates(r: Region, year: number): { draw: GameDate; days: GameDate[] } {
  const draw = sameWeekday(year, REGIONS[r].draw);
  return { draw: draw.month < 10 ? { year, month: 9, day: 30 } : draw, days: REGIONS[r].days.split(' ').map((d) => sameWeekday(year, d)) };
}
