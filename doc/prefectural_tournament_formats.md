# 都道府県大会の形式（秋季大会の県予選・夏の地方大会）

2024〜2026年の3年分を調べた結果と、ゲームでの再現のしかたの一覧です。ゲームが使う値は [cupFormats.ts](../src/data/cupFormats.ts) にあり、この資料と同じ内容です。方式を直すときは、両方を合わせて直してください。

- **確認済み**：方式と数を、出典の資料で確かめたもの。記事や検索結果の要約で確かめたものも含み、すべてを大会要項の原本で確かめたわけではありません。
- **推定**：資料が見つからない、または一部の数字だけ分からないもの。どこが推定かを、説明に書いています。
- 出典は、都道府県の高野連・新聞社・ウィキペディアなどです。方式は年によって変わります。

## 1. 秋季大会の県予選

「前のゲーム」は2026-12-30に直す前の作りです。違いがあった県は、同じ列に今の作りを書いています。組の数の「4＋3」は、予選を勝ち抜く4校と敗者復活の3校です。

| 都道府県 | 実際の方式（年度） | 前のゲーム | 違い | 県大会の校数 | シード | 地区大会の枠（2026年） | 確度 | 出典 |
|---|---|---|---|---|---|---|---|---|
| 北海道 | 10支部の予選から20校が全道大会へ（札幌7、函館・室蘭・旭川・十勝2、ほかの5支部は1。2026年） | ブロック20組 | **あり → 直した**：ブロック20組（札幌7・函館2・室蘭2・小樽1・空知1・旭川2・名寄1・北見1・十勝2・釧根1） | 20（本大会） | — | 20（本大会） | 確認済み | [1](https://www.hb-nippon.com/tournaments/1550) [2](https://www.hb-nippon.com/tournaments/1552) [3](https://www.doshinsports.com/article_detail/id=24766) [4](https://ja.wikipedia.org/wiki/%E5%85%A8%E5%9B%BD%E9%AB%98%E7%AD%89%E5%AD%A6%E6%A0%A1%E9%87%8E%E7%90%83%E9%81%B8%E6%89%8B%E6%A8%A9%E5%8D%97%E5%8C%97%E6%B5%B7%E9%81%93%E5%A4%A7%E4%BC%9A) [5](https://strike-web2.com/archives/315132) [6](https://www.doshinsports.com/article_detail/id=23195) [7](https://www.hb-nippon.com/tournaments/2019) |
| 青森県 | 地区ブロック大会の1位と2位がシードになり、全校が県大会に出る | シード決めのみ8組 | なし | 53 | 8 | 3 | 確認済み | [1](https://www.hb-nippon.com/articles/14137) [2](https://ja.wikipedia.org/wiki/%E7%A7%8B%E5%AD%A3%E6%9D%B1%E5%8C%97%E5%9C%B0%E5%8C%BA%E9%AB%98%E7%AD%89%E5%AD%A6%E6%A0%A1%E9%87%8E%E7%90%83%E5%A4%A7%E4%BC%9A) |
| 岩手県 | 5地区の予選と敗者復活から21校と、夏の優勝校で22校（2026年）。地区ごとの校数は実際と同じで、予選と敗者復活の内訳は推定 | ブロック15組、敗者復活6、予選免除1 | **あり → 直した**：ブロック15組（盛岡7・花北2＋2・県南2＋3・沿岸2＋1・県北2）、敗者復活6、予選免除1 | 22 | 8 | 3 | **一部未確認** | [1](https://www.hb-nippon.com/articles/14137) [2](https://www.iwate-np.co.jp/article/2026/9/2/196505) [3](https://www.hb-nippon.com/tournaments/1971) |
| 秋田県 | 2025年から全県8ブロックの一次予選と、敗者復活の二次予選で16校 | ブロック8組、敗者復活8 | なし | 16 | 8 | 3 | 確認済み | [1](https://www.hb-nippon.com/articles/14137) [2](https://news.yahoo.co.jp/articles/bdc9421139883675c92cbbc2b572c46ea430d333) |
| 山形県 | 2023年に地区予選を廃止。シード決定ブロック大会の1位7校と夏の優勝校がシード | シード決めのみ7組、予選免除1 | なし | 40 | 8 | 3 | 確認済み | [1](https://www.hb-nippon.com/articles/14137) [2](https://www7.targma.jp/yamatsu/2023/08/22/385/) |
| 宮城県 | 1次予選の16校と、敗者復活の2次予選の12校で28校（2026年）。シードは4校 | ブロック16組、敗者復活12 | なし | 28 | 4 | 3 | 確認済み | [1](https://www.hb-nippon.com/articles/14137) [2](https://news.yahoo.co.jp/articles/95c9f2889c1527e87d6136cd3934ae6ea1b01f4d) |
| 福島県 | 6支部の予選と敗者復活の31校に、夏の優勝校を加えて32校（2026年）。支部ごとの校数は実際と同じで、予選と敗者復活の内訳は推定 | ブロック21組、敗者復活10、予選免除1 | **あり → 直した**：ブロック21組（県北4＋3・県中4＋2・県南4＋2・会津4＋1・いわき4＋1・相双1＋1）、敗者復活10、予選免除1 | 32 | 8 | 3 | **一部未確認** | [1](https://www.hb-nippon.com/articles/14137) [2](https://www.minyu-net.com/news/detail/2026090708172354528) [3](https://www.minpo.jp/articles/-/51538) [4](https://www.hb-nippon.com/tournaments/1980) |
| 茨城県 | 4地区の一次予選で各4校、敗れた学校の二次予選で各4〜5校、合わせて34校（2026年） | ブロック24組、敗者復活10 | **あり → 直した**：ブロック16組（水戸4＋5・県北4＋4・県南4＋5・県西4＋4）、敗者復活18 | 34 | 8 | 2 | 確認済み | [1](https://www.hb-nippon.com/articles/14137) [2](https://ibarakinews.jp/) [3](https://www.hb-nippon.com/tournaments/1992) |
| 栃木県 | 7ブロックの交流戦の1位と夏の優勝校がシードになり、全校が県大会に出る | シード決めのみ7組、予選免除1 | なし | 63 | 8 | 2 | 確認済み | [1](https://www.hb-nippon.com/articles/14137) [2](https://www.shimotsuke.co.jp/articles/-/1406976) |
| 群馬県 | 全校のトーナメント（2026年に確認）。シードの数は未確認で、8校とした | 予選なし | なし | 64 | 8 | 3 | **一部未確認** | [1](https://www.hb-nippon.com/articles/14137) [2](https://ja.wikipedia.org/wiki/%E7%A7%8B%E5%AD%A3%E9%96%A2%E6%9D%B1%E5%9C%B0%E5%8C%BA%E9%AB%98%E7%AD%89%E5%AD%A6%E6%A0%A1%E9%87%8E%E7%90%83%E5%A4%A7%E4%BC%9A) [3](https://www.hb-nippon.com/tournaments/1916) |
| 埼玉県 | 4地区の予選から40校（東部10・西部11・南部11・北部8。2026年）。シードは夏の上位4校 | ブロック40組、予選免除1 | **あり → 直した**：ブロック40組（東部10・西部11・南部11・北部8） | 40 | 4 | 2 | 確認済み | [1](https://www.hb-nippon.com/articles/14137) [2](https://www.saitama-baseball.com/akichiku2026/) [3](https://www.hb-nippon.com/tournaments/1995) |
| 千葉県 | 地区予選28校・敗者復活19校・夏の優勝校で48校（2026年） | ブロック28組、敗者復活19、予選免除1 | なし | 48 | 8 | 2 | 確認済み | [1](https://www.hb-nippon.com/articles/14137) [2](https://www.chibanippo.co.jp/articles/1662728) |
| 東京都 | 9月に64ブロックの一次予選、10月に64校の本大会。夏の東西の8強を本大会で離して置く | ブロック64組 | なし | 64（本大会） | — | 64（本大会） | 確認済み | [1](https://www.hb-nippon.com/articles/14137) [2](https://ja.wikipedia.org/wiki/%E7%A7%8B%E5%AD%A3%E6%9D%B1%E4%BA%AC%E9%83%BD%E9%AB%98%E7%AD%89%E5%AD%A6%E6%A0%A1%E9%87%8E%E7%90%83%E5%A4%A7%E4%BC%9A) [3](https://ja.wikipedia.org/wiki/%E5%85%A8%E5%9B%BD%E9%AB%98%E7%AD%89%E5%AD%A6%E6%A0%A1%E9%87%8E%E7%90%83%E9%81%B8%E6%89%8B%E6%A8%A9%E6%9D%B1%E6%9D%B1%E4%BA%AC%E5%A4%A7%E4%BC%9A) |
| 神奈川県 | 4地区のリーグ戦の上位2校と、夏の優勝校で81校（2026年）。地区ごとのリーグの数は、ゲームの校数に合わせた推定 | リーグ戦39組、予選免除2 | **あり → 直した**：リーグ戦40組（川崎・横浜北11・横浜南・横須賀14・北相7・湘南・西湘8）、予選免除1 | 81 | 8 | 2 | **一部未確認** | [1](https://www.hb-nippon.com/articles/14137) [2](https://www.kanagawa-baseball.com/fall/2026/) [3](https://www.hb-nippon.com/tournaments/1948) |
| 山梨県 | 全校のトーナメント。夏の成績で8シード | 予選なし | なし | 35 | 8 | 2 | 確認済み | [1](https://www.hb-nippon.com/articles/14137) [2](https://ja.wikipedia.org/wiki/%E7%A7%8B%E5%AD%A3%E9%96%A2%E6%9D%B1%E5%9C%B0%E5%8C%BA%E9%AB%98%E7%AD%89%E5%AD%A6%E6%A0%A1%E9%87%8E%E7%90%83%E5%A4%A7%E4%BC%9A) |
| 新潟県 | 全校のトーナメント。夏の上位4校がシード | 予選なし | なし | 71 | 4 | 4 | 確認済み | [1](https://www.hb-nippon.com/articles/14137) [2](https://www.niigata-nippo.co.jp/articles/-/857171) [3](https://www.niigata-nippo.co.jp/articles/-/895800) |
| 長野県 | 4支部の予選から6校ずつ、24校（2026年）。実際の1次戦と2次戦は、ブロック予選と敗者復活で代用 | ブロック12組、敗者復活12 | **あり → 直した**：ブロック12組（北信3＋3・東信3＋3・中信3＋3・南信3＋3）、敗者復活12 | 24 | 8 | 3 | **一部未確認** | [1](https://www.nagano-hbf.jp/wp_hbf/wp-content/uploads/2026/06/108_youkou.pdf) [2](https://www.hb-nippon.com/articles/14137) [3](https://nagano-hbf.jp/news/16675/) [4](https://nagano-hbf.jp/news/15477/) [5](https://www.hb-nippon.com/tournaments/1993) |
| 富山県 | 全校のトーナメント。夏の上位4校がシード | 予選なし | なし | 42 | 4 | 3 | 確認済み | [1](https://www.hb-nippon.com/articles/14137) [2](https://ja.wikipedia.org/wiki/%E7%A7%8B%E5%AD%A3%E5%8C%97%E4%BF%A1%E8%B6%8A%E5%9C%B0%E5%8C%BA%E9%AB%98%E7%AD%89%E5%AD%A6%E6%A0%A1%E9%87%8E%E7%90%83%E5%A4%A7%E4%BC%9A) |
| 石川県 | 全校のトーナメント。夏の上位4校がシード | 予選なし | なし | 45 | 4 | 3 | 確認済み | [1](https://www.hb-nippon.com/articles/14137) [2](https://ishikawa-hbf.jp/) |
| 福井県 | 全校のトーナメント（2026年に確認）。シードの数は未確認で、4校とした | 予選なし | なし | 29 | 4 | 3 | **一部未確認** | [1](https://www.hb-nippon.com/articles/14137) [2](https://ja.wikipedia.org/wiki/%E7%A7%8B%E5%AD%A3%E5%8C%97%E4%BF%A1%E8%B6%8A%E5%9C%B0%E5%8C%BA%E9%AB%98%E7%AD%89%E5%AD%A6%E6%A0%A1%E9%87%8E%E7%90%83%E5%A4%A7%E4%BC%9A) [3](https://www.hb-nippon.com/tournaments/1935) |
| 静岡県 | 2023年から県で1つの予選。26ブロックの勝者・敗者復活13校・夏の優勝校で40校 | ブロック26組、敗者復活13、予選免除1 | なし | 40 | 8 | 3 | 確認済み | [1](https://www.hb-nippon.com/articles/14137) [2](https://www.at-s.com/news/article/shizuoka/1298285.html) |
| 愛知県 | 5地区の予選から49校と、夏の優勝校で50校（2026年）。地区ごとの校数は実際と同じ。東三河のリーグ戦などは、ブロック予選と敗者復活で代用 | ブロック40組、敗者復活8、予選免除1 | **あり → 直した**：ブロック32組（名古屋13＋4・尾張8＋2・知多3＋2・西三河4＋7・東三河4＋2）、敗者復活17、予選免除1 | 50 | 8 | 3 | **一部未確認** | [1](https://www.hb-nippon.com/articles/14137) [2](https://www.aichi-kouyaren.com/pastgame_autumn/entry-3770.html) [3](https://ja.wikipedia.org/wiki/%E5%85%A8%E5%9B%BD%E9%AB%98%E7%AD%89%E5%AD%A6%E6%A0%A1%E9%87%8E%E7%90%83%E9%81%B8%E6%89%8B%E6%A8%A9%E6%84%9B%E7%9F%A5%E5%A4%A7%E4%BC%9A) [4](https://www.hb-nippon.com/tournaments/1939) |
| 岐阜県 | 2025年から2段階。シード16校は二次から、残りは一次トーナメントで21校にしぼる | ブロック21組、予選免除16 | なし | 37 | 8 | 3 | 確認済み | [1](https://www.gifu-np.co.jp/articles/-/741994) [2](https://www.hb-nippon.com/articles/14137) [3](https://ghbf.asfsite.jp/news/entry-8164.html) |
| 三重県 | 3地区の予選の上位7校と夏の優勝校がシードになり、全校が県大会に出る（2026年） | 予選なし | **あり → 直した**：シード決めのみ7組（北2・中3・南2）、予選免除1 | 63 | 8 | 3 | 確認済み | [1](https://www.hb-nippon.com/articles/14137) [2](https://yomotto.jp/2025/03/07/2775373/) [3](https://www.isenp.co.jp/2026/08/26/152123/) [4](https://www.hb-nippon.com/tournaments/1899) |
| 滋賀県 | 全校のトーナメント。夏の上位4校がシード | 予選なし | なし | 51 | 4 | 2 | 確認済み | [1](https://www.hb-nippon.com/articles/14137) [2](https://takashi-baseball.com/aki-shiga-2026/) |
| 京都府 | 1次戦を勝ち抜いた16校と、そこから登場する16校で、32校の2次戦（2026年）。登場する16校の決め方は確認できず、夏の成績の順とした | ブロック10組、敗者復活6 | **あり → 直した**：ブロック16組、予選免除16 | 32 | 16 | 2 | **一部未確認** | [1](https://www.hb-nippon.com/articles/14137) [2](https://kyoto-hsbf.sakura.ne.jp/khsbf/tournament/r07/) [3](https://www.hb-nippon.com/tournaments/1877) |
| 大阪府 | 全校のトーナメント。4回戦から組み合わせを決め直すかどうかと、シードの有無は未確認で、どちらもなしとした | 予選なし | なし | 165 | — | 3 | **一部未確認** | [1](https://www.hb-nippon.com/articles/15052) [2](https://www.hb-nippon.com/tournaments/1676) [3](https://www.hb-nippon.com/articles/14137) [4](https://ja.wikipedia.org/wiki/%E5%85%A8%E5%9B%BD%E9%AB%98%E7%AD%89%E5%AD%A6%E6%A0%A1%E9%87%8E%E7%90%83%E9%81%B8%E6%89%8B%E6%A8%A9%E5%A4%A7%E9%98%AA%E5%A4%A7%E4%BC%9A) [5](https://takashi-baseball.com/aki-osaka-2026/) [6](https://www.hb-nippon.com/tournaments/2000) |
| 兵庫県 | 5地区の32ブロックの予選（2026年）と敗者復活に、夏の優勝校で57校（校数は2024年）。敗者復活の地区ごとの数は推定 | ブロック40組、敗者復活16、予選免除1 | **あり → 直した**：ブロック32組（阪神8＋6・神戸8＋6・播淡7＋5・西播5＋4・但丹4＋3）、敗者復活24、予選免除1 | 57 | 8 | 3 | **一部未確認** | [1](https://www.kobe-np.co.jp/news/sports/koya/news/202606/0020481171.shtml) [2](https://ja.wikipedia.org/wiki/%E5%85%A8%E5%9B%BD%E9%AB%98%E7%AD%89%E5%AD%A6%E6%A0%A1%E9%87%8E%E7%90%83%E9%81%B8%E6%89%8B%E6%A8%A9%E5%85%B5%E5%BA%AB%E5%A4%A7%E4%BC%9A) [3](https://www.hb-nippon.com/articles/14137) [4](https://note.com/shinno_g/n/nc5c3d99e9610) [5](https://www.hb-nippon.com/tournaments/1801) |
| 奈良県 | 全校のトーナメント。夏の優勝校がシード | 予選なし | なし | 43 | 1 | 2 | 確認済み | [1](https://www.hb-nippon.com/articles/14137) [2](http://www1.kcn.ne.jp/~nhsbbf/) |
| 和歌山県 | 新人戦の4強は2次予選から。残りが1次予選で4つの枠を争い、2次予選は8校。ゲームには新人戦がないので、夏の4強で代用 | ブロック4組、予選免除4 | なし | 8 | 4 | 2 | 確認済み | [1](https://www.hb-nippon.com/articles/13959) [2](https://www.hb-nippon.com/articles/14137) [3](https://wakayamashimpo.co.jp/2025/09/20250905_133537.html) |
| 鳥取県 | 地区トーナメントで4シードを決め、全校が県大会に出る | シード決めのみ4組 | なし | 23 | 4 | 4 | 確認済み | [1](https://www.hb-nippon.com/articles/14137) [2](https://ja.wikipedia.org/wiki/%E7%A7%8B%E5%AD%A3%E9%B3%A5%E5%8F%96%E7%9C%8C%E9%AB%98%E7%AD%89%E5%AD%A6%E6%A0%A1%E9%87%8E%E7%90%83%E5%A4%A7%E4%BC%9A) |
| 島根県 | 1次大会を勝った16校が2次大会へ（2026年に確認）。2次大会のシードの数は未確認で、8校とした | ブロック16組 | なし | 16 | 8 | 3 | **一部未確認** | [1](https://www.hb-nippon.com/articles/14137) [2](https://shimanehbf.sakura.ne.jp/result/koshiki/) [3](https://www.hb-nippon.com/tournaments/1949) |
| 岡山県 | 3地区のリーグ戦14組の1位と、2位どうしの代表決定戦の6校で、県大会は20校（東部9・西部8・北部3。2026年） | リーグ戦10組 | **あり → 直した**：リーグ戦14組（東部6＋3・西部6＋2・北部2＋1）、代表決定戦6 | 20 | 8 | 3 | 確認済み | [1](https://www.hb-nippon.com/articles/14137) [2](https://okayama-hbf.com/information/article/248) [3](https://town.kct.co.jp/local/011032.html) [4](https://www.hb-nippon.com/tournaments/1996) |
| 広島県 | 4地区の1位校決定戦の19校と、敗者復活の13校で32校（2026年） | ブロック20組、敗者復活12 | **あり → 直した**：ブロック19組（西部4＋3・北部4＋2・南部6＋4・東部5＋4）、敗者復活13 | 32 | 8 | 3 | 確認済み | [1](https://www.hb-nippon.com/articles/14137) [2](https://www.chugoku-np.co.jp/articles/-/890779) [3](https://hiroshima-hbf1950.com/img/file320.pdf) [4](https://www.hb-nippon.com/tournaments/1990) |
| 山口県 | シード8校を頭にした8ブロックの予選から、決勝大会の8校を決める | ブロック8組 | なし | 8 | — | 3 | 確認済み | [1](https://www.hb-nippon.com/articles/14137) [2](https://yama.minato-yamaguchi.co.jp/e-yama/articles/108259) |
| 香川県 | 全校のトーナメント。夏の8強がシード | 予選なし | なし | 38 | 8 | 3 | 確認済み | [1](https://www.hb-nippon.com/articles/14137) [2](https://www.shikoku-np.co.jp/feature/baseball/2026/autumn/) |
| 徳島県 | 全校のトーナメント（2026年に確認）。シードの数は未確認で、4校とした | 予選なし | なし | 31 | 4 | 3 | **一部未確認** | [1](https://www.hb-nippon.com/articles/14137) [2](https://takashi-baseball.com/aki-tokushima-2026/) [3](https://www.hb-nippon.com/tournaments/1972) |
| 愛媛県 | 東予5・中予6・南予5の地区予選から16校（2026年）。シードは4校 | ブロック16組 | **あり → 直した**：ブロック16組（東予5・中予6・南予5） | 16 | 4 | 3 | 確認済み | [1](https://www.hb-nippon.com/articles/14137) [2](https://www.ehime-np.co.jp/article/news202609240228) [3](https://ehimehbb.jp/kiyaku/taikai.pdf) [4](https://www.hb-nippon.com/tournaments/2007) |
| 高知県 | 全校のトーナメントで4シード | 予選なし | なし | 26 | 4 | 3 | 確認済み | [1](https://www.hb-nippon.com/articles/14137) [2](https://igosso-baseball-dataroom.ldblog.jp/) [3](https://takashi-baseball.com/aki-kochi-2026/) |
| 福岡県 | 北部と南部の予選から8校ずつ（2026年から。2025年までは4校ずつ） | ブロック16組 | なし | 16 | 8 | 2 | 確認済み | [1](https://www.hb-nippon.com/articles/14137) [2](https://fk-kokoyakyu.com/2026/08/22/1303/) [3](https://fk-kokoyakyu.com/2026/06/20/1334/) [4](https://fk-kokoyakyu.com/2026/07/16/0805/) [5](https://fk-kokoyakyu.com/2026/07/31/0903-2/) [6](https://ja.wikipedia.org/wiki/%E5%85%A8%E5%9B%BD%E9%AB%98%E7%AD%89%E5%AD%A6%E6%A0%A1%E9%87%8E%E7%90%83%E9%81%B8%E6%89%8B%E6%A8%A9%E7%A6%8F%E5%B2%A1%E5%A4%A7%E4%BC%9A) |
| 佐賀県 | 全校のトーナメント（2026年に確認）。シードの数は未確認で、4校とした | 予選なし | なし | 39 | 4 | 2 | **一部未確認** | [1](https://www.hb-nippon.com/articles/14137) [2](https://takashi-baseball.com/aki-saga-2026/) [3](https://www.hb-nippon.com/tournaments/1951) |
| 長崎県 | 全校のトーナメント（2026年に確認）。シードの数は未確認で、8校とした | 予選なし | なし | 51 | 8 | 2 | **一部未確認** | [1](https://www.hb-nippon.com/articles/14137) [2](https://takashi-baseball.com/aki-nagasaki-2026/) [3](https://www.hb-nippon.com/tournaments/1955) |
| 熊本県 | 全校のトーナメント（2026年に確認）。シードの数は未確認で、4校とした | 予選なし | なし | 60 | 4 | 2 | **一部未確認** | [1](https://www.hb-nippon.com/articles/14137) [2](https://takashi-baseball.com/aki-kumamoto-2026/) [3](https://www.hb-nippon.com/tournaments/1950) |
| 大分県 | 全校のトーナメント（2026年に確認）。シードの数は未確認で、8校とした | 予選なし | なし | 46 | 8 | 2 | **一部未確認** | [1](https://www.hb-nippon.com/articles/14137) [2](https://takashi-baseball.com/aki-oita-2026/) [3](https://www.hb-nippon.com/tournaments/1994) |
| 宮崎県 | 全校のトーナメントで8シード。新人大会の代わりに、夏の成績で決める | 予選なし | なし | 49 | 8 | 2 | 確認済み | [1](https://www.hb-nippon.com/articles/14137) [2](https://www.the-miyanichi.co.jp/miyaspo/gakusei/1081973.html) |
| 鹿児島県 | 全校のトーナメントで8シード。地区大会の代わりに、夏の成績で決める | 予選なし | なし | 67 | 8 | 2 | 確認済み | [1](https://www.hb-nippon.com/articles/14137) [2](https://373news.com/news/local/detail/220357/) [3](https://kagoshima-kouyaren.jp/) |
| 沖縄県 | 全校のトーナメントで4シード。新人中央大会の代わりに、夏の成績で決める | 予選なし | なし | 60 | 4 | 2 | 確認済み | [1](https://www.hb-nippon.com/articles/14137) [2](https://kouyaren-okinawa.jp/) [3](https://ryukyushimpo.jp/) |

### 予選の型

| 型 | 進め方 | 県の数 |
|---|---|---|
| ALL | 予選なし。全校が1つのトーナメントに出る | 19 |
| BLOCK | ブロックごとのトーナメントで県大会の出場校を決める。敗者復活戦のある県もある | 21 |
| LEAGUE | 総当たりのリーグ戦の上位が県大会へ（神奈川は2位まで、岡山は1位と代表決定戦を勝った2位） | 2 |
| SEEDING | 予選はシードを決めるだけで、負けても県大会に出られる | 5 |

### この3年で変わった県

| 県 | 変わったこと |
|---|---|
| 山形県 | 2023年に地区予選をやめ、シードを決めるブロック大会と全校のトーナメントに変えた |
| 静岡県 | 2023年から、地区別をやめて県で1つの予選に変えた |
| 秋田県 | 2025年から、全県8ブロックの一次予選と敗者復活の二次予選に変えた |
| 岐阜県 | 2025年から、一次・二次の2段階に変えた |
| 三重県 | 2025年に地区予選をやめ、全校のトーナメントに変えた。2026年は、3地区の予選でシードを決める |
| 福岡県 | 2026年から、北部・南部の代表を4校ずつから8校ずつに増やした |
| 岩手県 | 2025年に地区の分け方を5地区に直した |
| 宮城県 | 県大会の校数が変わっている（2023年29校、2025年34校、2026年28校） |

### 実際との主な違い（全県共通）

- 予選が地区で分かれる県は、地区ごとに実際の校数を割り当てます。地区の中のブロックやリーグの組は抽選で分けます。
- 新人戦でシードを決める県も、ゲームには新人戦がないので、夏の県大会の成績で決めます。
- 連合チームはなく、出場校数はゲームに入っている学校の数です。
- 敗者復活戦は、ブロックで勝ち残った順に2校ずつ組み、勝った学校が県大会に進む1試合にそろえています。
- 県の大会は9月中に終えます。実際は10月まで続く県があります。

## 2. 夏の地方大会

49大会すべてを、2026年（第108回）の実際のシード校の一覧と組み合わせに照らしました。シードは春季県大会の上位校です。登場の書いていない県は、シード校が2回戦から（空きの数だけ）出ます。

### 今のゲームの方式（49大会の一覧）

どの大会も、全校が出る1つの勝ち抜き戦です。校数はゲームの学校の数です。実際との比べ合わせと出典は、次の表にあります。シード校の登場する回は、空いている枠の数でも変わります（64校ちょうどの群馬は全校が1回戦から）。

| 大会 | 校数 | 抽選 | 開幕〜決勝 | シード | シード校の登場 | 地区の分け方 | 抽選のやり直し |
|---|---|---|---|---|---|---|---|
| 北北海道大会 | 78 | 6/11 | 6/25〜7/20 | なし（未確認） | — | 2回戦まで同じ地区 | — |
| 南北海道大会 | 99 | 6/10 | 6/20〜7/21 | なし（未確認） | — | 2回戦まで同じ地区 | — |
| 青森大会 | 53 | 6/25 | 7/13〜7/28 | 8 | 2回戦 | — | — |
| 岩手大会 | 53 | 6/25 | 7/13〜7/28 | 8 | 2回戦 | — | — |
| 秋田大会 | 38 | 6/25 | 7/13〜7/28 | 8 | 2回戦 | — | — |
| 山形大会 | 40 | 6/25 | 7/13〜7/28 | 8 | 2回戦 | — | — |
| 宮城大会 | 60 | 6/25 | 7/13〜7/28 | 8 | 2回戦（4校）・1回戦（4校） | — | — |
| 福島大会 | 67 | 6/25 | 7/13〜7/28 | 8 | 2回戦 | — | — |
| 茨城大会 | 91 | 6/25 | 7/13〜7/28 | 16 | 2回戦 | — | — |
| 栃木大会 | 63 | 6/25 | 7/13〜7/28 | 8 | 2回戦（1校）・1回戦（7校） | — | — |
| 群馬大会 | 64 | 6/25 | 7/13〜7/28 | 8 | 1回戦 | — | — |
| 埼玉大会 | 150 | 6/25 | 7/13〜7/28 | 16 | 2回戦 | — | — |
| 千葉大会 | 158 | 6/25 | 7/13〜7/28 | 16 | 2回戦 | — | — |
| 東東京大会 | 133 | 6/25 | 7/13〜7/28 | 8（東西で16） | 3回戦 | — | — |
| 西東京大会 | 131 | 6/25 | 7/13〜7/28 | 8（東西で16） | 2回戦 | — | — |
| 神奈川大会 | 186 | 6/25 | 7/13〜7/28 | 16 | 2回戦 | — | — |
| 山梨大会 | 35 | 6/25 | 7/13〜7/28 | 8 | 2回戦 | — | — |
| 新潟大会 | 71 | 6/25 | 7/13〜7/28 | 8 | 2回戦 | 2回戦まで同じ地区（3年に1度は全県。2026年がその年） | — |
| 長野大会 | 75 | 6/25 | 7/13〜7/28 | 8 | 2回戦 | 2回戦まで同じ支部を当てない | — |
| 富山大会 | 42 | 6/25 | 7/13〜7/28 | 8 | 2回戦 | — | — |
| 石川大会 | 45 | 6/25 | 7/13〜7/28 | 8 | 2回戦 | — | — |
| 福井大会 | 29 | 6/25 | 7/13〜7/28 | 4 | 2回戦（3校）・1回戦（1校） | — | — |
| 静岡大会 | 114 | 6/25 | 7/13〜7/28 | 16 | 2回戦（14校）・1回戦（2校） | — | — |
| 愛知大会 | 179 | 6/25 | 7/13〜7/28 | 8 | 3回戦 | — | 準々決勝 |
| 岐阜大会 | 70 | 6/25 | 7/13〜7/28 | 8 | 2回戦 | — | 準決勝 |
| 三重大会 | 63 | 6/25 | 7/13〜7/28 | 8 | 2回戦（1校）・1回戦（7校） | — | — |
| 滋賀大会 | 51 | 6/25 | 7/13〜7/28 | 4 | 2回戦 | — | — |
| 京都大会 | 74 | 6/25 | 7/13〜7/28 | 8 | 2回戦 | — | — |
| 大阪大会 | 165 | 6/25 | 7/13〜7/28 | 16 | 2回戦 | 3回戦まで同じ地区 | 4回戦 |
| 兵庫大会 | 161 | 6/25 | 7/13〜7/28 | 16＋第2シード16 | 2回戦 | — | 5回戦・準々決勝・準決勝 |
| 奈良大会 | 43 | 6/25 | 7/13〜7/28 | 4 | 2回戦 | — | — |
| 和歌山大会 | 39 | 6/25 | 7/13〜7/28 | 4 | 2回戦 | — | 準決勝 |
| 鳥取大会 | 23 | 6/25 | 7/13〜7/28 | 4 | 2回戦 | — | — |
| 島根大会 | 40 | 6/25 | 7/13〜7/28 | 4 | 2回戦 | — | — |
| 岡山大会 | 67 | 6/25 | 7/13〜7/28 | 8 | 2回戦 | — | — |
| 広島大会 | 92 | 6/25 | 7/13〜7/28 | 8 | 2回戦 | — | — |
| 山口大会 | 54 | 6/25 | 7/13〜7/28 | 8 | 2回戦 | — | — |
| 香川大会 | 38 | 6/25 | 7/13〜7/28 | 4 | 2回戦 | — | — |
| 徳島大会 | 31 | 6/25 | 7/13〜7/28 | 4 | 2回戦（1校）・1回戦（3校） | — | — |
| 愛媛大会 | 60 | 6/25 | 7/13〜7/28 | 4 | 2回戦 | — | — |
| 高知大会 | 26 | 6/25 | 7/13〜7/28 | 4 | 2回戦 | — | — |
| 福岡大会 | 135 | 6/25 | 7/13〜7/28 | 16（北部8・南部8） | 3回戦 | 3回戦まで北部と南部で別。4回戦は北部対南部 | — |
| 佐賀大会 | 39 | 6/25 | 7/13〜7/28 | 4 | 2回戦 | — | — |
| 長崎大会 | 51 | 6/25 | 7/13〜7/28 | 8 | 2回戦 | — | — |
| 熊本大会 | 60 | 6/25 | 7/13〜7/28 | 8 | 2回戦（4校）・1回戦（4校） | — | — |
| 大分大会 | 46 | 6/25 | 7/13〜7/28 | 8 | 2回戦 | — | — |
| 宮崎大会 | 49 | 6/25 | 7/13〜7/28 | 8 | 2回戦 | — | — |
| 鹿児島大会 | 67 | 6/25 | 7/13〜7/28 | 8 | 2回戦 | — | — |
| 沖縄大会 | 60 | 6/5 | 6/14〜6/29 | 4 | 2回戦 | — | — |

### 実際の方式との比べ合わせ

| 都道府県 | 実際の方式 | 前のゲーム | 違い | 確度 | 確かめた年度 | 出典 |
|---|---|---|---|---|---|---|
| 北海道 | 2026年から支部予選をやめ、南（96チーム）と北（68チーム）が、それぞれ1つのトーナメント。32校が決まる1・2回戦は同じ地区の中で戦う（3回戦へ、札幌16・函館6・室蘭6・小樽4／旭川8・空知6・十勝6・北見5・釧根5・名寄2）。2025年までは支部予選から各16校。シードの発表は見つからない | シード8 | **あり → 直した**：シードなし、2回戦まで地区内 | **一部未確認**（シードの有無） | 2026年 | [1](https://www.hb-nippon.com/tournaments/1550) [2](https://www.hb-nippon.com/tournaments/1552) [3](https://www.doshinsports.com/article_detail/id=24766) [4](https://ja.wikipedia.org/wiki/%E5%85%A8%E5%9B%BD%E9%AB%98%E7%AD%89%E5%AD%A6%E6%A0%A1%E9%87%8E%E7%90%83%E9%81%B8%E6%89%8B%E6%A8%A9%E5%8D%97%E5%8C%97%E6%B5%B7%E9%81%93%E5%A4%A7%E4%BC%9A) [5](https://strike-web2.com/archives/315132) [6](https://www.doshinsports.com/article_detail/id=23195) [7](https://www.hb-nippon.com/tournaments/2019) |
| 青森県 | 8シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード8 | なし | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://ja.wikipedia.org/wiki/%E7%A7%8B%E5%AD%A3%E6%9D%B1%E5%8C%97%E5%9C%B0%E5%8C%BA%E9%AB%98%E7%AD%89%E5%AD%A6%E6%A0%A1%E9%87%8E%E7%90%83%E5%A4%A7%E4%BC%9A) |
| 岩手県 | 8シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード8 | なし | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://www.iwate-np.co.jp/article/2026/9/2/196505) [3](https://www.hb-nippon.com/tournaments/1971) |
| 秋田県 | 8シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード8 | なし | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://news.yahoo.co.jp/articles/bdc9421139883675c92cbbc2b572c46ea430d333) |
| 山形県 | 8シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード8 | なし | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://www7.targma.jp/yamatsu/2023/08/22/385/) |
| 宮城県 | 8シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード8 | なし | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://news.yahoo.co.jp/articles/95c9f2889c1527e87d6136cd3934ae6ea1b01f4d) |
| 福島県 | 8シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード8 | なし | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://www.minyu-net.com/news/detail/2026090708172354528) [3](https://www.minpo.jp/articles/-/51538) [4](https://www.hb-nippon.com/tournaments/1980) |
| 茨城県 | 16シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード16 | なし | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://ibarakinews.jp/) [3](https://www.hb-nippon.com/tournaments/1992) |
| 栃木県 | 8シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード8 | なし | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://www.shimotsuke.co.jp/articles/-/1406976) |
| 群馬県 | 8シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード8 | なし | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://ja.wikipedia.org/wiki/%E7%A7%8B%E5%AD%A3%E9%96%A2%E6%9D%B1%E5%9C%B0%E5%8C%BA%E9%AB%98%E7%AD%89%E5%AD%A6%E6%A0%A1%E9%87%8E%E7%90%83%E5%A4%A7%E4%BC%9A) [3](https://www.hb-nippon.com/tournaments/1916) |
| 埼玉県 | 16シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード16 | なし | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://www.saitama-baseball.com/akichiku2026/) [3](https://www.hb-nippon.com/tournaments/1995) |
| 千葉県 | 16シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード16 | なし | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://www.chibanippo.co.jp/articles/1662728) |
| 東京都 | 東西合わせて16シード。東東京は3回戦から、西東京は2026年は2回戦から登場 | シード16（3回戦から） | **あり → 直した**：シード16（東東京は3回戦から） | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://ja.wikipedia.org/wiki/%E7%A7%8B%E5%AD%A3%E6%9D%B1%E4%BA%AC%E9%83%BD%E9%AB%98%E7%AD%89%E5%AD%A6%E6%A0%A1%E9%87%8E%E7%90%83%E5%A4%A7%E4%BC%9A) [3](https://ja.wikipedia.org/wiki/%E5%85%A8%E5%9B%BD%E9%AB%98%E7%AD%89%E5%AD%A6%E6%A0%A1%E9%87%8E%E7%90%83%E9%81%B8%E6%89%8B%E6%A8%A9%E6%9D%B1%E6%9D%B1%E4%BA%AC%E5%A4%A7%E4%BC%9A) |
| 神奈川県 | 16シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード16 | なし | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://www.kanagawa-baseball.com/fall/2026/) [3](https://www.hb-nippon.com/tournaments/1948) |
| 山梨県 | 8シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード8 | なし | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://ja.wikipedia.org/wiki/%E7%A7%8B%E5%AD%A3%E9%96%A2%E6%9D%B1%E5%9C%B0%E5%8C%BA%E9%AB%98%E7%AD%89%E5%AD%A6%E6%A0%A1%E9%87%8E%E7%90%83%E5%A4%A7%E4%BC%9A) |
| 新潟県 | 8シード。2回戦までは北支部と南支部の中で戦う。原則3年おきに全県一区で、2026年はその年 | シード8 | **あり → 直した**：シード8、2回戦まで地区内（3年に1度は全県） | 確認済み | 2026年・2025年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://www.niigata-nippo.co.jp/articles/-/857171) [3](https://www.niigata-nippo.co.jp/articles/-/895800) |
| 長野県 | 8シード（要項）。2025年・2026年とも、1・2回戦で同じ支部の対戦が1つもない（要項に記載はなく、実際の組み合わせから判断） | シード8 | **あり → 直した**：シード8、2回戦まで同支部を当てない | 確認済み | 2026年・2025年 | [1](https://www.nagano-hbf.jp/wp_hbf/wp-content/uploads/2026/06/108_youkou.pdf) [2](https://www.hb-nippon.com/articles/14137) [3](https://nagano-hbf.jp/news/16675/) [4](https://nagano-hbf.jp/news/15477/) [5](https://www.hb-nippon.com/tournaments/1993) |
| 富山県 | 8シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード8 | なし | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://ja.wikipedia.org/wiki/%E7%A7%8B%E5%AD%A3%E5%8C%97%E4%BF%A1%E8%B6%8A%E5%9C%B0%E5%8C%BA%E9%AB%98%E7%AD%89%E5%AD%A6%E6%A0%A1%E9%87%8E%E7%90%83%E5%A4%A7%E4%BC%9A) |
| 石川県 | 8シード。1・2回戦で同じ地区の対戦が多い（2回戦は2025年・2026年とも6割台）が、決まりがあるかは未確認 | シード8 | なし | 確認済み（地区の決まりは未確認） | 2026年・2025年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://ishikawa-hbf.jp/) |
| 福井県 | 4シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード4 | なし | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://ja.wikipedia.org/wiki/%E7%A7%8B%E5%AD%A3%E5%8C%97%E4%BF%A1%E8%B6%8A%E5%9C%B0%E5%8C%BA%E9%AB%98%E7%AD%89%E5%AD%A6%E6%A0%A1%E9%87%8E%E7%90%83%E5%A4%A7%E4%BC%9A) [3](https://www.hb-nippon.com/tournaments/1935) |
| 静岡県 | 16シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード16 | なし | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://www.at-s.com/news/article/shizuoka/1298285.html) |
| 愛知県 | 8シードが3回戦から。A〜Hのブロックで戦い、準々決勝で再抽選 | シード8（3回戦から） | **あり → 直した**：シード8（3回戦から）、再抽選（残り8校） | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://www.aichi-kouyaren.com/pastgame_autumn/entry-3770.html) [3](https://ja.wikipedia.org/wiki/%E5%85%A8%E5%9B%BD%E9%AB%98%E7%AD%89%E5%AD%A6%E6%A0%A1%E9%87%8E%E7%90%83%E9%81%B8%E6%89%8B%E6%A8%A9%E6%84%9B%E7%9F%A5%E5%A4%A7%E4%BC%9A) [4](https://www.hb-nippon.com/tournaments/1939) |
| 岐阜県 | 8シード。4ブロックで戦い、準決勝で再抽選（2026年7月に抽選） | シード8 | **あり → 直した**：シード8、再抽選（残り4校） | 確認済み | 2026年 | [1](https://www.gifu-np.co.jp/articles/-/741994) [2](https://www.hb-nippon.com/articles/14137) [3](https://ghbf.asfsite.jp/news/entry-8164.html) |
| 三重県 | 8シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード8 | なし | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://yomotto.jp/2025/03/07/2775373/) [3](https://www.isenp.co.jp/2026/08/26/152123/) [4](https://www.hb-nippon.com/tournaments/1899) |
| 滋賀県 | 4シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード8 | **あり → 直した**：シード4 | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://takashi-baseball.com/aki-shiga-2026/) |
| 京都府 | 8シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード8 | なし | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://kyoto-hsbf.sakura.ne.jp/khsbf/tournament/r07/) [3](https://www.hb-nippon.com/tournaments/1877) |
| 大阪府 | 16シードが2回戦から。3回戦までは北地区と南地区で各16校にしぼり、4回戦から再抽選（2024年から） | シード16 | **あり → 直した**：シード16、3回戦まで地区内、再抽選（残り32校） | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/15052) [2](https://www.hb-nippon.com/tournaments/1676) [3](https://www.hb-nippon.com/articles/14137) [4](https://ja.wikipedia.org/wiki/%E5%85%A8%E5%9B%BD%E9%AB%98%E7%AD%89%E5%AD%A6%E6%A0%A1%E9%87%8E%E7%90%83%E9%81%B8%E6%89%8B%E6%A8%A9%E5%A4%A7%E9%98%AA%E5%A4%A7%E4%BC%9A) [5](https://takashi-baseball.com/aki-osaka-2026/) [6](https://www.hb-nippon.com/tournaments/2000) |
| 兵庫県 | 第1シード16・第2シード16を16ブロックに分ける。5回戦・準々決勝・準決勝で再抽選。春の優勝校と準優勝校は決勝まで当てない | シード16 | **あり → 直した**：シード32、再抽選（残り16・8・4校） | 確認済み | 2026年 | [1](https://www.kobe-np.co.jp/news/sports/koya/news/202606/0020481171.shtml) [2](https://ja.wikipedia.org/wiki/%E5%85%A8%E5%9B%BD%E9%AB%98%E7%AD%89%E5%AD%A6%E6%A0%A1%E9%87%8E%E7%90%83%E9%81%B8%E6%89%8B%E6%A8%A9%E5%85%B5%E5%BA%AB%E5%A4%A7%E4%BC%9A) [3](https://www.hb-nippon.com/articles/14137) [4](https://note.com/shinno_g/n/nc5c3d99e9610) [5](https://www.hb-nippon.com/tournaments/1801) |
| 奈良県 | 4シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード8 | **あり → 直した**：シード4 | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](http://www1.kcn.ne.jp/~nhsbbf/) |
| 和歌山県 | 4シード。準決勝で再抽選 | シード8 | **あり → 直した**：シード4、再抽選（残り4校） | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/13959) [2](https://www.hb-nippon.com/articles/14137) [3](https://wakayamashimpo.co.jp/2025/09/20250905_133537.html) |
| 鳥取県 | 4シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード4 | なし | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://ja.wikipedia.org/wiki/%E7%A7%8B%E5%AD%A3%E9%B3%A5%E5%8F%96%E7%9C%8C%E9%AB%98%E7%AD%89%E5%AD%A6%E6%A0%A1%E9%87%8E%E7%90%83%E5%A4%A7%E4%BC%9A) |
| 島根県 | 4シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード8 | **あり → 直した**：シード4 | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://shimanehbf.sakura.ne.jp/result/koshiki/) [3](https://www.hb-nippon.com/tournaments/1949) |
| 岡山県 | 8シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード8 | なし | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://okayama-hbf.com/information/article/248) [3](https://town.kct.co.jp/local/011032.html) [4](https://www.hb-nippon.com/tournaments/1996) |
| 広島県 | 8シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード16 | **あり → 直した**：シード8 | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://www.chugoku-np.co.jp/articles/-/890779) [3](https://hiroshima-hbf1950.com/img/file320.pdf) [4](https://www.hb-nippon.com/tournaments/1990) |
| 山口県 | 8シード。1・2回戦で同じ地区の対戦が多い（2026年）が、決まりがあるかは未確認 | シード8 | なし | 確認済み（地区の決まりは未確認） | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://yama.minato-yamaguchi.co.jp/e-yama/articles/108259) |
| 香川県 | 4シード（春の4強が基本で、選抜出場校を優先） | シード4 | なし | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://www.shikoku-np.co.jp/feature/baseball/2026/autumn/) |
| 徳島県 | 4シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード8 | **あり → 直した**：シード4 | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://takashi-baseball.com/aki-tokushima-2026/) [3](https://www.hb-nippon.com/tournaments/1972) |
| 愛媛県 | 4シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード8 | **あり → 直した**：シード4 | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://www.ehime-np.co.jp/article/news202609240228) [3](https://ehimehbb.jp/kiyaku/taikai.pdf) [4](https://www.hb-nippon.com/tournaments/2007) |
| 高知県 | 4シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード4 | なし | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://igosso-baseball-dataroom.ldblog.jp/) [3](https://takashi-baseball.com/aki-kochi-2026/) |
| 福岡県 | 16シード（北部8・南部8）が3回戦から。3回戦までは北部と南部で別に戦い、4回戦は16試合すべてが北部対南部、5回戦からは同じ地区どうしも当たる（2025年・2026年の全試合で確認）。北部・南部が4回戦まで別だったのは2008年まで | シード16（3回戦から）、3回戦まで南北別 | なし | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://fk-kokoyakyu.com/2026/08/22/1303/) [3](https://fk-kokoyakyu.com/2026/06/20/1334/) [4](https://fk-kokoyakyu.com/2026/07/16/0805/) [5](https://fk-kokoyakyu.com/2026/07/31/0903-2/) [6](https://ja.wikipedia.org/wiki/%E5%85%A8%E5%9B%BD%E9%AB%98%E7%AD%89%E5%AD%A6%E6%A0%A1%E9%87%8E%E7%90%83%E9%81%B8%E6%89%8B%E6%A8%A9%E7%A6%8F%E5%B2%A1%E5%A4%A7%E4%BC%9A) |
| 佐賀県 | 4シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード8 | **あり → 直した**：シード4 | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://takashi-baseball.com/aki-saga-2026/) [3](https://www.hb-nippon.com/tournaments/1951) |
| 長崎県 | 8シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード8 | なし | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://takashi-baseball.com/aki-nagasaki-2026/) [3](https://www.hb-nippon.com/tournaments/1955) |
| 熊本県 | 8シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード8 | なし | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://takashi-baseball.com/aki-kumamoto-2026/) [3](https://www.hb-nippon.com/tournaments/1950) |
| 大分県 | 8シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード8 | なし | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://takashi-baseball.com/aki-oita-2026/) [3](https://www.hb-nippon.com/tournaments/1994) |
| 宮崎県 | 8シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード8 | なし | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://www.the-miyanichi.co.jp/miyaspo/gakusei/1081973.html) |
| 鹿児島県 | 8シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード8 | なし | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://373news.com/news/local/detail/220357/) [3](https://kagoshima-kouyaren.jp/) |
| 沖縄県 | 4シード。全校が1つのトーナメント。再抽選や地区内対戦の記載は見つからない | シード4 | なし | 確認済み | 2026年 | [1](https://www.hb-nippon.com/articles/14137) [2](https://kouyaren-okinawa.jp/) [3](https://ryukyushimpo.jp/) |

### 地区の中で戦う回と、抽選のやり直し

- 地区割りは [cupZones.ts](../src/data/cupZones.ts) にあります。実際に同じ地区の予選に出た学校の組み合わせから作りました。大阪市の学校のうち、実際の組み合わせに名前がなかったものは南に入れています。
- 北海道の地区ごとの数は、ゲームで1地区の校数が多すぎて収まらないとき、余裕のある地区から移します。今の学校データでは、10地区とも2026年の実際の数と同じです。
- 抽選のやり直しは、勝ち上がった学校と関係なく、ブロックの並びをくじで引き直す形です。どこが勝つかで変わることも、結果に合わせて直すこともありません。その回が来るまで、画面には並びを出しません。
- 兵庫の第2シード16校は、春の17位から後がゲームに残っていないため、戦力の順で決めます。

校数の少ない大会では、シードは出場校の4分の1までです。春季大会のない年（前からあるセーブの1年目など）は、同じ数を戦力の高い順に決めます。

## 3. 地区大会

| 地区 | 秋の出場校 | 春の出場校 | 2026年の開催 | 選抜の一般枠 |
|---|---|---|---|---|
| 北海道 | 20 | 20 | 北海道 | 1 |
| 東北 | 18 | 13 | 宮城県 | 3 |
| 関東 | 15 | 17（東京を含む） | 群馬県 | 4（東京と比べて1校追加） |
| 東京 | 64 | 関東に含む | 東京都 | 1 |
| 北信越 | 16 | 8 | 新潟県 | 2 |
| 東海 | 12 | 8 | 三重県 | 3 |
| 近畿 | 16（大阪・兵庫3、ほか2、3位どうしの決定戦2） | 8 | 京都府 | 6 |
| 中国 | 16 | 8 | 鳥取県 | 2 |
| 四国 | 12 | 8 | 香川県 | 2 |
| 九州 | 16 | 16 | 熊本県 | 4 |

- **開催県の「+1校」は、関東・北信越・中国だけ**です（日本高野連の2023年・2026年の発表）。東北・東海・四国は各県3校、九州は各県2校で、開催県も同じ数です。
- **日程**は地区ごとに違います。2026年の実際の日付を `src/data/cupFormats.ts` に持ち、ほかの年は同じ曜日のころへずらします（`sameWeekday`）。県大会が9月29日までかかるので、抽選は9月30日より早くしません。雨による順延はありません。
- **組み合わせ**（`src/core/cupDraw.ts` の `drawApart`）：各県の1位どうしは初戦で当たりません。同じ県の1位と2位は、左右の山に分けます。北信越と中国は、1位が3位・4位と初戦で当たります。
- **明治神宮大会**：10地区の優勝校だけが出ます。実際の抽選は10月に地区の名前で行いますが、ゲームでは優勝校がそろった11月10日ごろに引きます。優勝した地区は、翌春の選抜の枠が1つ増えます。
- 近畿の決定戦は2026年から（2025年までは、年ごとに2府県が3校）。
- 選抜は一般枠29校に、明治神宮大会で優勝した地区の1校と、21世紀枠の2校を加えた32校です。
- **推定・簡略**：2027年より後の開催県の順番。春の東北・北信越・近畿の枠の内訳。春の九州大会は、実際は選抜出場校と開催県の枠がありますが、各県2校にそろえています。

出典：[令和8年度秋季地区大会（日本高野連）](https://www.jhbf.or.jp/topics/detail/621)、[令和5年度秋季地区大会（日本高野連）](https://www.jhbf.or.jp/topics/detail/422)、[明治神宮野球大会](https://ja.wikipedia.org/wiki/%E6%98%8E%E6%B2%BB%E7%A5%9E%E5%AE%AE%E9%87%8E%E7%90%83%E5%A4%A7%E4%BC%9A)、[選抜高等学校野球大会](https://ja.wikipedia.org/wiki/%E9%81%B8%E6%8A%9C%E9%AB%98%E7%AD%89%E5%AD%A6%E6%A0%A1%E9%87%8E%E7%90%83%E5%A4%A7%E4%BC%9A)、[第98回選抜の地区別選出校数（日本高野連）](https://www.jhbf.or.jp/topics/detail/560)、[春季関東地区高等学校野球大会](https://ja.wikipedia.org/wiki/%E6%98%A5%E5%AD%A3%E9%96%A2%E6%9D%B1%E5%9C%B0%E5%8C%BA%E9%AB%98%E7%AD%89%E5%AD%A6%E6%A0%A1%E9%87%8E%E7%90%83%E5%A4%A7%E4%BC%9A)

## 4. 未確認が残っている県

- **夏（1道）**：北海道のシードの有無。発表が見つからないので、シードなしにしています。石川県と山口県は、1・2回戦で同じ地区を当てる決まりがあるかだけが未確認です。
- **秋の方式（16府県）**：岩手県・福島県・群馬県・神奈川県・長野県・福井県・愛知県・京都府・大阪府・兵庫県・島根県・徳島県・佐賀県・長崎県・熊本県・大分県。どこが未確認かは、1章の表の説明に書いています。
- **北海道の夏の日程**：2026年の実際に合わせました（2026-12-30）。南は6月10日抽選・6月20日開幕・7月21日決勝、北は6月11日抽選・6月25日開幕・7月20日決勝です。実際には1つの回を数日に分けますが、ゲームでは1つの回を1日で行います。出典：[南の組み合わせ](https://www.hb-nippon.com/articles/13800)・[北の組み合わせ](https://www.hokkaido-np.co.jp/article/1323710/)・[南の結果](https://www.hb-nippon.com/tournaments/1550)・[北の結果](https://www.hb-nippon.com/tournaments/1552)。
