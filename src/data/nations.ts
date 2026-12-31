/**
 * U-18の国際大会（アジア大会・世界大会）に出る国。
 * 強さの根拠と出典は doc/national_team_specification.md の3章。
 */

/** 出場枠の単位。アジアの組分けと、世界大会の代表の数に使う */
export type NationZone = 'ASIA' | 'AMERICAS' | 'EUROPE' | 'OCEANIA' | 'AFRICA';
export type NameStyle = 'KOREA' | 'TAIWAN' | 'CHINA' | 'HONGKONG' | 'SINGAPORE' | 'THAI' | 'PHILIPPINES' | 'SRILANKA' | 'ENGLISH' | 'SPANISH' | 'PORTUGUESE' | 'ITALIAN' | 'CZECH' | 'DUTCH' | 'GERMAN' | 'JAPAN';

export interface Nation {
  /** 国の記号（JPN など） */
  code: string;
  name: string;
  /** せまい表に出す名前 */
  short: string;
  zone: NationZone;
  /** 過去の得失点から求めた、日本と7回を戦ったときの点差（プラスは日本より強い）。能力の差は core/nationTeam.ts で決める */
  edge: number;
  /** 日本を基準にした得意・不得意。足して0くらいにする */
  style: { batting?: number; pitching?: number; defense?: number; running?: number };
  names: NameStyle;
  /** 肌の色の候補（faceParts.ts の skin の番号） */
  skin: readonly number[];
  /** 近年の戦績 */
  note: string;
}

const LIGHT = [0, 1, 2, 3] as const;
const ASIA_E = [1, 2, 3, 4, 5] as const;
const TAN = [3, 4, 5, 6, 7] as const;
const DARK = [5, 6, 7] as const;
const MIX = [1, 2, 3, 4, 5, 6, 7] as const;

export const NATIONS: readonly Nation[] = [
  { code: 'JPN', name: '日本', short: '日本', zone: 'ASIA', edge: 0, style: {}, names: 'JAPAN', skin: ASIA_E, note: '2023年の世界大会で初優勝。2025年は準優勝。アジア大会は5回優勝' },
  { code: 'USA', name: 'アメリカ', short: '米国', zone: 'AMERICAS', edge: 1.2, style: { batting: 1, pitching: 0.5, defense: -1, running: -0.5 }, names: 'ENGLISH', skin: MIX, note: '世界大会を11回優勝。2022年と2025年も優勝した' },
  { code: 'KOR', name: '韓国', short: '韓国', zone: 'ASIA', edge: 0, style: { batting: 0.5, running: -0.5 }, names: 'KOREA', skin: ASIA_E, note: '世界大会を5回、アジア大会を6回優勝。2026年のアジア大会の優勝国' },
  { code: 'TPE', name: 'チャイニーズ・タイペイ', short: '台湾', zone: 'ASIA', edge: -0.7, style: { pitching: 0.5, batting: -0.5 }, names: 'TAIWAN', skin: ASIA_E, note: '世界大会を3回優勝（最近は2019年）。2024年のアジア大会の優勝国' },
  { code: 'PHI', name: 'フィリピン', short: '比国', zone: 'ASIA', edge: -11.7, style: {}, names: 'PHILIPPINES', skin: TAN, note: '2024年と2026年のアジア大会で4位' },
  { code: 'HKG', name: '香港', short: '香港', zone: 'ASIA', edge: -18, style: {}, names: 'HONGKONG', skin: ASIA_E, note: '2026年のアジア大会で5位' },
  { code: 'SRI', name: 'スリランカ', short: 'ｽﾘﾗﾝｶ', zone: 'ASIA', edge: -21.8, style: {}, names: 'SRILANKA', skin: DARK, note: '2026年のアジア大会で7位' },
  { code: 'THA', name: 'タイ', short: 'タイ', zone: 'ASIA', edge: -13.9, style: {}, names: 'THAI', skin: TAN, note: '2026年のアジア大会で6位' },
  { code: 'SGP', name: 'シンガポール', short: '星国', zone: 'ASIA', edge: -17.2, style: {}, names: 'SINGAPORE', skin: [1, 2, 3, 4, 5, 6], note: '2026年のアジア大会で8位' },
  { code: 'CHN', name: '中国', short: '中国', zone: 'ASIA', edge: -11.5, style: {}, names: 'CHINA', skin: ASIA_E, note: '世界大会にはアジアの4番手として出ることが多い。2025年は11位' },
  { code: 'CUB', name: 'キューバ', short: 'ｷｭｰﾊﾞ', zone: 'AMERICAS', edge: -2.9, style: { running: 0.5, defense: -0.5 }, names: 'SPANISH', skin: DARK, note: '世界大会を11回優勝。2025年は7位' },
  { code: 'VEN', name: 'ベネズエラ', short: 'ﾍﾞﾈｽﾞｴﾗ', zone: 'AMERICAS', edge: -6.7, style: { batting: 0.5, pitching: -0.5 }, names: 'SPANISH', skin: TAN, note: '2023年の世界大会で11位' },
  { code: 'CAN', name: 'カナダ', short: 'ｶﾅﾀﾞ', zone: 'AMERICAS', edge: -3.6, style: {}, names: 'ENGLISH', skin: [0, 1, 2, 3, 4], note: '2017年の世界大会で4位。通算1回優勝' },
  { code: 'AUS', name: 'オーストラリア', short: '豪州', zone: 'OCEANIA', edge: -5.3, style: {}, names: 'ENGLISH', skin: LIGHT, note: 'オセアニアの代表として毎回出場。2019年は4位' },
  { code: 'MEX', name: 'メキシコ', short: 'ﾒｷｼｺ', zone: 'AMERICAS', edge: -4.2, style: {}, names: 'SPANISH', skin: TAN, note: '2022年の世界大会で6位' },
  { code: 'COL', name: 'コロンビア', short: 'ｺﾛﾝﾋﾞｱ', zone: 'AMERICAS', edge: -6.5, style: {}, names: 'SPANISH', skin: TAN, note: '近年の世界大会の成績は見つからず、同じ地域の国から推定' },
  { code: 'ITA', name: 'イタリア', short: 'ｲﾀﾘｱ', zone: 'EUROPE', edge: -8.4, style: {}, names: 'ITALIAN', skin: LIGHT, note: '2025年の世界大会で9位' },
  { code: 'CZE', name: 'チェコ', short: 'ﾁｪｺ', zone: 'EUROPE', edge: -7.1, style: {}, names: 'CZECH', skin: [0, 1, 2], note: '2023年の世界大会で9位' },
  { code: 'BRA', name: 'ブラジル', short: 'ﾌﾞﾗｼﾞﾙ', zone: 'AMERICAS', edge: -7.8, style: {}, names: 'PORTUGUESE', skin: MIX, note: '2022年の世界大会で7位' },
  { code: 'RSA', name: '南アフリカ', short: '南ア', zone: 'AFRICA', edge: -13, style: {}, names: 'ENGLISH', skin: MIX, note: 'アフリカの代表として出場。2025年は12位' },
  { code: 'NED', name: 'オランダ', short: '蘭国', zone: 'EUROPE', edge: -3.1, style: { defense: 0.5, batting: -0.5 }, names: 'DUTCH', skin: MIX, note: '2022年の世界大会で5位' },
  { code: 'NCA', name: 'ニカラグア', short: 'ﾆｶﾗｸﾞｱ', zone: 'AMERICAS', edge: -8.9, style: {}, names: 'SPANISH', skin: TAN, note: '2019年の世界大会で10位' },
  { code: 'ESP', name: 'スペイン', short: 'ｽﾍﾟｲﾝ', zone: 'EUROPE', edge: -5.3, style: {}, names: 'SPANISH', skin: [1, 2, 3, 4, 5], note: '2019年の世界大会で8位' },
  { code: 'PAN', name: 'パナマ', short: 'ﾊﾟﾅﾏ', zone: 'AMERICAS', edge: -3.1, style: {}, names: 'SPANISH', skin: DARK, note: '2025年の世界大会で6位' },
  { code: 'PUR', name: 'プエルトリコ', short: 'PR', zone: 'AMERICAS', edge: -4.6, style: {}, names: 'SPANISH', skin: TAN, note: '2023年と2025年の世界大会で5位' },
  { code: 'GER', name: 'ドイツ', short: 'ﾄﾞｲﾂ', zone: 'EUROPE', edge: -7.3, style: {}, names: 'GERMAN', skin: [0, 1, 2, 3], note: '2025年の世界大会で10位' },
  { code: 'DOM', name: 'ドミニカ共和国', short: 'ﾄﾞﾐﾆｶ', zone: 'AMERICAS', edge: -4, style: { batting: 0.5, defense: -0.5 }, names: 'SPANISH', skin: DARK, note: '近年の世界大会の成績は見つからず、同じ地域の国から推定' },
];

export const NATION: ReadonlyMap<string, Nation> = new Map(NATIONS.map((n) => [n.code, n]));

/** アジア大会の8か国。組は実際の2026年と同じ */
export const ASIA_GROUPS = [['JPN', 'PHI', 'HKG', 'SRI'], ['TPE', 'KOR', 'THA', 'SGP']] as const;
/** 世界大会の出場国の決め方。アジアは上位4か国、オセアニアとアフリカは1か国ずつで決まっていて、残りの6つを予選で争う */
export const WORLD_FIXED = ['JPN', 'KOR', 'TPE', 'CHN', 'AUS', 'RSA'] as const;
export const WORLD_BERTHS: Readonly<Partial<Record<NationZone, number>>> = { AMERICAS: 4, EUROPE: 2 };
