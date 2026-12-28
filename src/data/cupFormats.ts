import { addDays, type GameDate } from '../core/calendar';

/**
 * 都道府県ごとの、秋季大会の県予選の方式と、夏の地方大会のシード。
 * 2024〜2026年の実際の方式を調べて、ゲームで動かせる形に直したもの。
 * 実際の地区割りのデータは持っていないので、ブロックやリーグの分け方は抽選で決める。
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
const summer = (seeds: number, ok: boolean, from?: 2): SummerFormat => ({ seeds, ok, ...(from ? { from } : {}) });
const wiki = (title: string): string => `https://ja.wikipedia.org/wiki/${title}`;

export const CUP_FORMATS: Readonly<Record<string, PrefFormat>> = {
  北海道: { autumn: block(20, { split: [8, 12], seeds: 0, preOnly: true, ok: false, note: '10支部の予選から20校が全道大会へ。支部のデータがないので、北北海道8・南北海道12のブロックで代用' }), summer: summer(8, false), src: ['https://strike-web2.com/archives/315132', 'https://www.doshinsports.com/article_detail/id=23195'] },
  青森県: { autumn: seeding(8, 0, true, '地区ブロック大会の1位と2位がシードになり、全校が県大会に出る'), summer: summer(8, false), src: [wiki('秋季東北地区高等学校野球大会')] },
  岩手県: { autumn: block(15, { exempt: 1, revive: 6, ok: false, note: '5地区の予選と敗者復活から22校。夏の優勝校は県大会から。予選と敗者復活の内訳は推定' }), summer: summer(8, true), src: ['https://www.iwate-np.co.jp/article/2026/9/2/196505'] },
  宮城県: { autumn: block(16, { revive: 12, seeds: 4, ok: true, note: '1次予選の16校と、敗者復活の2次予選の12校で28校（2026年）。シードは4校' }), summer: summer(8, false), src: ['https://news.yahoo.co.jp/articles/95c9f2889c1527e87d6136cd3934ae6ea1b01f4d'] },
  秋田県: { autumn: block(8, { revive: 8, ok: true, note: '2025年から全県8ブロックの一次予選と、敗者復活の二次予選で16校' }), summer: summer(8, true), src: ['https://news.yahoo.co.jp/articles/bdc9421139883675c92cbbc2b572c46ea430d333'] },
  山形県: { autumn: seeding(7, 1, true, '2023年に地区予選を廃止。シード決定ブロック大会の1位7校と夏の優勝校がシード'), summer: summer(8, true), src: ['https://www7.targma.jp/yamatsu/2023/08/22/385/'] },
  福島県: { autumn: block(21, { exempt: 1, revive: 10, ok: false, note: '支部予選と敗者復活の31校に、夏の優勝校を加えて32校。予選と敗者復活の内訳は推定' }), summer: summer(8, true), src: ['https://www.minyu-net.com/news/detail/2026090708172354528', 'https://www.minpo.jp/articles/-/51538'] },
  茨城県: { autumn: block(24, { revive: 10, ok: false, note: '地区予選から34校。地区の優勝と準優勝がシード。予選と敗者復活の内訳は推定' }), summer: summer(16, false), src: ['https://ibarakinews.jp/'] },
  栃木県: { autumn: seeding(7, 1, true, '7ブロックの交流戦の1位と夏の優勝校がシードになり、全校が県大会に出る'), summer: summer(8, true), src: ['https://www.shimotsuke.co.jp/articles/-/1406976'] },
  群馬県: { autumn: all(8, false, '全校のトーナメントで8シード。シードの決め方（夏の8強）は推定'), summer: summer(8, true), src: [wiki('秋季関東地区高等学校野球大会')] },
  埼玉県: { autumn: block(40, { exempt: 1, seeds: 4, ok: false, note: '4地区の予選から41校（2024年）。シードは夏の上位4校。ブロックの数は推定' }), summer: summer(16, true), src: ['https://www.saitama-baseball.com/akichiku2026/'] },
  千葉県: { autumn: block(28, { exempt: 1, revive: 19, ok: true, note: '地区予選28校・敗者復活19校・夏の優勝校で48校（2026年）' }), summer: summer(16, true), src: ['https://www.chibanippo.co.jp/articles/1662728'] },
  東京都: { autumn: block(64, { seeds: 0, preOnly: true, ok: true, note: '9月に64ブロックの一次予選、10月に64校の本大会。夏の東西の8強を本大会で離して置く' }), summer: summer(16, true, 2), src: [wiki('秋季東京都高等学校野球大会'), wiki('全国高等学校野球選手権東東京大会')] },
  神奈川県: { autumn: { type: 'LEAGUE', blocks: 39, exempt: 2, seeds: 8, ok: false, note: '4地区のリーグ戦の上位2校が県大会へ、合わせて80校。夏の優勝校は予選免除。リーグの数は推定' }, summer: summer(16, true), src: ['https://www.kanagawa-baseball.com/fall/2026/'] },
  山梨県: { autumn: all(8, true, '全校のトーナメント。夏の成績で8シード'), summer: summer(8, false), src: [wiki('秋季関東地区高等学校野球大会')] },
  新潟県: { autumn: all(4, true, '全校のトーナメント。夏の上位4校がシード'), summer: summer(8, true), src: ['https://www.niigata-nippo.co.jp/articles/-/895800'] },
  長野県: { autumn: block(12, { revive: 12, ok: false, note: '4支部の予選から6校ずつ、24校。代表決定戦（敗者復活）の数は推定' }), summer: summer(8, true), src: ['https://nagano-hbf.jp/news/16675/', 'https://nagano-hbf.jp/news/15477/'] },
  富山県: { autumn: all(4, true, '全校のトーナメント。夏の上位4校がシード'), summer: summer(8, false), src: [wiki('秋季北信越地区高等学校野球大会')] },
  石川県: { autumn: all(4, true, '全校のトーナメント。夏の上位4校がシード'), summer: summer(8, false), src: ['https://ishikawa-hbf.jp/'] },
  福井県: { autumn: all(4, false, '全校のトーナメント。シードの数は推定'), summer: summer(4, false), src: [wiki('秋季北信越地区高等学校野球大会')] },
  静岡県: { autumn: block(26, { exempt: 1, revive: 13, ok: true, note: '2023年から県で1つの予選。26ブロックの勝者・敗者復活13校・夏の優勝校で40校' }), summer: summer(16, false), src: ['https://www.at-s.com/news/article/shizuoka/1298285.html'] },
  愛知県: { autumn: block(40, { exempt: 1, revive: 8, ok: false, note: '5地区の予選から48校と、夏の優勝校で49校。名古屋地区のリーグ戦は、ブロック予選と敗者復活で代用。実際のシードは12校だが、8校にそろえる' }), summer: summer(8, true, 2), src: ['https://www.aichi-kouyaren.com/pastgame_autumn/entry-3770.html', wiki('全国高等学校野球選手権愛知大会')] },
  岐阜県: { autumn: block(21, { exempt: 16, ok: true, note: '2025年から2段階。シード16校は二次から、残りは一次トーナメントで21校にしぼる' }), summer: summer(8, true), src: ['https://ghbf.asfsite.jp/news/entry-8164.html'] },
  三重県: { autumn: all(8, true, '2025年に地区予選を廃止。全校のトーナメントで8シード'), summer: summer(8, false), src: ['https://yomotto.jp/2025/03/07/2775373/', 'https://www.isenp.co.jp/2026/08/26/152123/'] },
  滋賀県: { autumn: all(4, true, '全校のトーナメント。夏の上位4校がシード'), summer: summer(8, false), src: ['https://takashi-baseball.com/aki-shiga-2026/'] },
  京都府: { autumn: block(10, { revive: 6, ok: false, note: '1次戦の10ブロックと敗者復活から2次戦へ。2次戦の16校は推定' }), summer: summer(8, false), src: ['https://kyoto-hsbf.sakura.ne.jp/khsbf/tournament/r07/'] },
  大阪府: { autumn: all(0, false, '約150校のトーナメント。シードはなしと推定'), summer: summer(16, true), src: [wiki('全国高等学校野球選手権大阪大会'), 'https://takashi-baseball.com/aki-osaka-2026/'] },
  兵庫県: { autumn: block(40, { exempt: 1, revive: 16, ok: false, note: '5地区のブロック予選と敗者復活の56校に、夏の優勝校で57校（2024年）。予選と敗者復活の内訳は推定' }), summer: summer(16, true), src: ['https://note.com/shinno_g/n/nc5c3d99e9610'] },
  奈良県: { autumn: all(1, true, '全校のトーナメント。夏の優勝校がシード'), summer: summer(8, false), src: ['http://www1.kcn.ne.jp/~nhsbbf/'] },
  和歌山県: { autumn: block(4, { exempt: 4, seeds: 4, ok: true, note: '新人戦の4強は2次予選から。残りが1次予選で4つの枠を争い、2次予選は8校。ゲームには新人戦がないので、夏の4強で代用' }), summer: summer(8, false), src: ['https://wakayamashimpo.co.jp/2025/09/20250905_133537.html'] },
  鳥取県: { autumn: seeding(4, 0, true, '地区トーナメントで4シードを決め、全校が県大会に出る'), summer: summer(4, true), src: [wiki('秋季鳥取県高等学校野球大会')] },
  島根県: { autumn: block(16, { ok: false, note: '1次大会を勝った学校が2次大会へ。16校は推定' }), summer: summer(8, false), src: ['https://shimanehbf.sakura.ne.jp/result/koshiki/'] },
  岡山県: { autumn: { type: 'LEAGUE', blocks: 10, seeds: 8, ok: true, note: '地区予選のリーグ戦10組の上位2校で、県大会は20校（2025年）' }, summer: summer(8, true), src: ['https://okayama-hbf.com/information/article/248', 'https://town.kct.co.jp/local/011032.html'] },
  広島県: { autumn: block(20, { revive: 12, ok: false, note: '4地区の変則トーナメントから32校。予選と敗者復活の内訳は推定' }), summer: summer(16, false), src: ['https://www.chugoku-np.co.jp/articles/-/890779', 'https://hiroshima-hbf1950.com/img/file320.pdf'] },
  山口県: { autumn: block(8, { seeds: 0, ok: true, note: 'シード8校を頭にした8ブロックの予選から、決勝大会の8校を決める' }), summer: summer(8, false), src: ['https://yama.minato-yamaguchi.co.jp/e-yama/articles/108259'] },
  香川県: { autumn: all(8, true, '全校のトーナメント。夏の8強がシード'), summer: summer(4, true), src: ['https://www.shikoku-np.co.jp/feature/baseball/2026/autumn/'] },
  徳島県: { autumn: all(4, false, '全校のトーナメントと推定'), summer: summer(8, false), src: ['https://takashi-baseball.com/aki-tokushima-2026/'] },
  愛媛県: { autumn: block(16, { seeds: 4, ok: true, note: '東予・中予・南予の地区予選から16校。シードは4校' }), summer: summer(8, false), src: ['https://www.ehime-np.co.jp/article/news202609240228', 'https://ehimehbb.jp/kiyaku/taikai.pdf'] },
  高知県: { autumn: all(4, true, '全校のトーナメントで4シード'), summer: summer(4, true), src: ['https://igosso-baseball-dataroom.ldblog.jp/', 'https://takashi-baseball.com/aki-kochi-2026/'] },
  福岡県: { autumn: block(16, { split: [8, 8], ok: true, note: '北部と南部の予選から8校ずつ（2026年から。2025年までは4校ずつ）' }), summer: { ...summer(16, true, 2), apart: true }, src: ['https://fk-kokoyakyu.com/2026/08/22/1303/', 'https://fk-kokoyakyu.com/2026/06/20/1334/', 'https://fk-kokoyakyu.com/2026/07/16/0805/', 'https://fk-kokoyakyu.com/2026/07/31/0903-2/', wiki('全国高等学校野球選手権福岡大会')] },
  佐賀県: { autumn: all(4, false, '全校のトーナメントと推定'), summer: summer(8, false), src: ['https://takashi-baseball.com/aki-saga-2026/'] },
  長崎県: { autumn: all(8, false, '全校のトーナメントと推定'), summer: summer(8, true), src: ['https://takashi-baseball.com/aki-nagasaki-2026/'] },
  熊本県: { autumn: all(4, false, '全校のトーナメント。シードの数は推定'), summer: summer(8, true), src: ['https://takashi-baseball.com/aki-kumamoto-2026/'] },
  大分県: { autumn: all(8, false, '全校のトーナメント。シードの数は推定'), summer: summer(8, false), src: ['https://takashi-baseball.com/aki-oita-2026/'] },
  宮崎県: { autumn: all(8, true, '全校のトーナメントで8シード。新人大会の代わりに、夏の成績で決める'), summer: summer(8, true), src: ['https://www.the-miyanichi.co.jp/miyaspo/gakusei/1081973.html'] },
  鹿児島県: { autumn: all(8, true, '全校のトーナメントで8シード。地区大会の代わりに、夏の成績で決める'), summer: summer(8, false), src: ['https://373news.com/news/local/detail/220357/', 'https://kagoshima-kouyaren.jp/'] },
  沖縄県: { autumn: all(4, true, '全校のトーナメントで4シード。新人中央大会の代わりに、夏の成績で決める'), summer: summer(4, false), src: ['https://kouyaren-okinawa.jp/', 'https://ryukyushimpo.jp/'] },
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
