/** ドラフト会議に出るプロ野球の12球団。どれも架空の名前で、実在の球団とは関係ない */
export interface ProClub { name: string; color: string; ink: string }
export const PRO_CLUBS: readonly ProClub[] = [
  { name: '札幌ベアーズ', color: '#1c4f9c', ink: '#ffffff' }, { name: '仙台グリフォンズ', color: '#7a1330', ink: '#ffffff' },
  { name: '埼玉ファルコンズ', color: '#0f6b8f', ink: '#ffffff' }, { name: '千葉オルカス', color: '#2b2f38', ink: '#ffffff' },
  { name: '東京ロイヤルズ', color: '#e2741c', ink: '#1a1206' }, { name: '武蔵野オウルズ', color: '#1f7a45', ink: '#ffffff' },
  { name: '横浜アンカーズ', color: '#1767c4', ink: '#ffffff' }, { name: '名古屋シャチホコーズ', color: '#14336b', ink: '#ffe08a' },
  { name: '京阪ウルブズ', color: '#f0c419', ink: '#15161c' }, { name: '神戸コメッツ', color: '#16213f', ink: '#e9c65a' },
  { name: '広島フェニックス', color: '#b91c2e', ink: '#ffffff' }, { name: '博多サンダース', color: '#f4d21f', ink: '#1a1206' },
];

/**
 * 大学と社会人のチーム。ドラフト会議の候補の所属と、卒業生の進路に使う。
 * 実在の大学・企業の名前は使わない（tests/pro_draft.test.ts が、よく知られた実名が無いことを確かめる）
 */
export const UNIVERSITIES: readonly string[] = ['青嶺大', '東都暁星大', '武蔵凌雲大', '北斗清流大', '湘南潮風大', '京洛朱雀大', '難波浪華大', '瀬戸凪大', '筑紫飛梅大', '奥州白嶺大', '尾張金鯱大', '相模若葉大'];
export const COMPANIES: readonly string[] = ['北陵白銀製鉄', '暁星モーター', '潮見ガス', '日輪ひまわり生命', '瑞雲通運', '黒潮重工', '雷鳥電機', '夕凪製紙'];
/** 卒業生が勤めるスポーツ用品店 */
export const SPORTS_SHOP = '白球堂スポーツ';
