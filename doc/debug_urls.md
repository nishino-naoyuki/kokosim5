# デバッグ用URLのまとめ

開発中の確認や調整に使うページの一覧です（2026年12月26日時点）。

**まず開くページ: [デバッグ用ポータル](http://localhost:5173/debug.html)**。下のページや場面を、左の一覧から選んで右で見られます。

## 1. 開き方

プロジェクトのフォルダで開発サーバーを起動してから、下のURLをブラウザで開きます。

いちばん簡単なのは、プロジェクトのフォルダにある `ゲーム起動.bat` のダブルクリック（サーバーを起動してブラウザで開く。もう動いていれば、開くだけ）。コマンドで起動するなら、次のとおり。

```powershell
npx vite --port 5173
```

- 「localhost」のURLなので、開けるのは起動したパソコンだけです。
- 2章の確認ページは開発サーバー専用で、`npm run build` で作る公開用のゲームには入りません。
- セーブデータはブラウザごとに別です。
- `自動更新の設定.bat` を一度ダブルクリックして 1 を押すと、GitHub の `main` の新しいものを5分ごとに自動で取り込みます（ゲームのサーバーが動いている間は取り込みません）。`ゲーム起動.bat` も、起動の前に取り込みます。

## 2. 確認・調整ページ

| ページ | URL | できること |
|---|---|---|
| **デバッグ用ポータル** | <http://localhost:5173/debug.html> | すべての確認ページと場面を、一覧から選んで見る。名前で探す、URLのコピー、別のタブで開く |
| ゲーム本体 | <http://localhost:5173/> | ふだんの遊び方と同じ |
| 選手の顔ジェネレータ | <http://localhost:5173/face-generator.html> | 部品を選んで選手の顔を作る。全種類の一覧、位置と大きさの調整、画像の保存 |
| マネージャーの顔ジェネレータ | <http://localhost:5173/manager-generator.html> | 部品・服装・表情を選んでマネージャーを作る。全表情の一覧、位置と大きさの調整、画像の保存 |
| 球場を見る | <http://localhost:5173/stadium-view.html> | 試合を始めずに、全球場を見て回る。大リーグ30球団の本拠地もここだけで見られる（絞り込みの「MLB ア・リーグ」「MLB ナ・リーグ」）。将来用のみずほPayPayドーム福岡は、絞り込みの「国内プロ（将来用）」 |
| TV中継を見る | <http://localhost:5173/tv-view.html> | バックホーム・長打・本塁打などの打球画面と、緊迫の場面の寄り、試合終了の場面（ハイタッチ・マウンドに集まる）を再生する |
| 打球のテスト | <http://localhost:5173/ball-lab.html?mode=bat> | 初速・方向・仰角と打者の走力を入れて打つ。飛距離と、守備をつけた判定が出る |
| 投球のテスト | <http://localhost:5173/ball-lab.html?mode=pitch> | 投げ方・左右・球種と能力（肩・フォーム・制球・変化球）を入れて投げる。60球分の球速とコースの散らばりも出る |
| 特性・球種・リードのテスト | <http://localhost:5173/trait-lab.html> | 特性・キレ・リードを変えて、試合と同じ計算の打席をくり返し、もとの値と比べる。`bat=PULL`・`pit=HEAVY`・`lead=90`・`sharp=85`・`control=80`・`n=6000`（打席の数） |
| フォームの確認 | <http://localhost:5173/form-check.html> | 投球・打撃・走塁の動きを見比べる |
| 投球フォームの編集 | <http://localhost:5173/pitch-form-editor.html> | 投げ方ごとに、コマの姿勢を直す |
| 打撃フォームの編集 | <http://localhost:5173/batting-form-editor.html> | 打ち方ごとに、コマの姿勢を直す |
| 走塁フォームの編集 | <http://localhost:5173/runner-form-editor.html> | 走る・滑り込みなどの姿勢を直す |
| 抽選会の映像 | <http://localhost:5173/ceremony-view.html?scene=draw> | 甲子園の組み合わせ抽選会を見る |
| 開会式の映像 | <http://localhost:5173/ceremony-view.html?scene=opening> | 甲子園の開会式を見る |
| 背番号渡しの映像 | <http://localhost:5173/ceremony-view.html?scene=number> | 夏の予選前の背番号渡しを見る |
| 試合前の円陣 | <http://localhost:5173/ceremony-view.html?scene=huddle> | `pattern=SHOULDER`・`CLAP`・`CAPS`・`GROUND` で形、`reason=KOSHIEN`・`SENBATSU`・`FIRST`・`FINAL` で試合、`name=球場名の一部` で球場が変わる |
| 監督の顔 | <http://localhost:5173/coach-view.html> | いろいろな監督の顔を並べる。`#list=hair` などで部品ごとの全種類、`#seed=文字` でもとの顔を変える |
| 監督の顔（絵と3D） | <http://localhost:5173/coach-view.html#solid=1&n=8> | 顔の絵と、3Dの正面・斜め・後ろを並べる。`side=1` で真横、`cap=1` で帽子、`far=1` で胸まで、`from=`・`n=` で範囲（[直した記録](./coach_face_3d_log.md)） |
| 遊び方（チュートリアル） | <http://localhost:5173/?debug=screen&tut=ASK> | 始めた直後の問いかけ。`tut=ALL` で最初から、`GOAL`・`YEAR`・`TRAIN`・`PRACTICE`・`GAME`・`RECORD`・`JAPAN`・`TIPS` でその章、`page=` でページ |
| 校歌作成 | <http://localhost:5173/?debug=screen#/anthem> | 校歌を作り、試聴・決定まで試す。本当のセーブは変わらない |
| 勝ったあとの校歌 | <http://localhost:5173/ceremony-view.html?scene=anthem> | `final=1` で決勝（泣く選手あり）、`name=球場名の一部` で球場 |
| 校歌のあと、アルプスへ走る | <http://localhost:5173/ceremony-view.html?scene=anthem&final=1&alps=1> | 甲子園で優勝したときだけの続き。`alps=1` で一塁側、`alps=3` で三塁側 |
| 公式戦の途中から校歌まで | <http://localhost:5173/?debug=suspend&official=1&reset=1&anthem=1&school=0&pitches=90> | `anthem=1` は、どの確認ページにも足せる（見本の校歌を登録する） |
| ヒーローインタビュー | <http://localhost:5173/ceremony-view.html?scene=interview> | `hero=pit` で投手、`final=1` で優勝した決勝（屋外）、`final=1&feat=春夏連覇` で続けて優勝したとき、`joke=1` でお調子者。`n=1`・`2`… で別の言葉になる |
| 優勝した甲子園の閉会式 | <http://localhost:5173/ceremony-view.html?scene=closing> | 優勝旗・優勝盾・メダルの授与から、両校がまざった記念写真まで。`cup=SENBATSU` で春（紫紺の旗）、`foe=県名` で相手校 |
| ドラフト会議 | <http://localhost:5173/ceremony-view.html?scene=draft> | `pick=LOT`（1位・くじ引き）・`TOP`（1位・単独）・`MID`（2位より下）・`FARM`（育成）・`THREE`（3人）・`MISS`（指名なし）・`NONE`（志望届なし） |
| ドラフト指名の記者会見 | <http://localhost:5173/ceremony-view.html?scene=draftpress> | `pick=` は上と同じ。`THREE` で3人が並ぶ |
| 甲子園の砂 | <http://localhost:5173/ceremony-view.html?scene=sand> | `cup=SENBATSU` で春、`final=1` で準優勝 |
| 日本代表の監督の記者会見 | <http://localhost:5173/ceremony-view.html?scene=press> | 就任のあいさつ、20人の読み上げ、質問、礼。`face=文字` で監督の顔、`n=1` などで別の言葉 |
| ロード画面の犬 | <http://localhost:5173/ceremony-view.html?scene=loading> | `walk=run`（走る）・`tumble`（コケる）・`rest`（休む）・`jump`（ジャンプ）だけをくり返す。省くと、現れるたびに替わる。`t=秒` で止める |
| 3年生の引退式 | <http://localhost:5173/ceremony-view.html?scene=retire> | 最後の夏のあとの引退式を見る |
| 入学式の自己紹介 | <http://localhost:5173/ceremony-view.html?scene=freshmen> | 新入生が1人ずつ名のる。`n=1`・`2`… で別の言葉になる |
| ヘッドスライディング | <http://localhost:5173/tv-view.html?play=headOut> | 9回二死の内野ゴロ。`play=headSafe` でセーフ。形だけなら「フォームの確認」の走塁 |

### 2.1 アドレスで場面を指定する

顔ジェネレータと球場のページは、操作するとアドレスが変わります。そのアドレスを控えておけば、同じ状態をもう一度開けます。

| ページ | 指定のしかた | 例 |
|---|---|---|
| 選手の顔 | `#seed=顔の番号&headwear=かぶり物` | <http://localhost:5173/face-generator.html#seed=a1&headwear=NONE> |
| マネージャーの顔 | `#seed=顔の番号&outfit=服装&mood=表情` | <http://localhost:5173/manager-generator.html#seed=a1&outfit=WINTER&mood=JOY> |
| 球場を見る | `?name=球場名の一部&view=見る場所&crowd=観客の入り`（0〜1。省くと球場のふだんの入り） | <http://localhost:5173/stadium-view.html?name=甲子園&view=BACKNET>、<http://localhost:5173/stadium-view.html?name=リグレー&view=AIR>、<http://localhost:5173/stadium-view.html?name=福岡PayPayドーム&view=AIR> |
| フォームの確認 | `#pitching`・`#batting`・`#running` | <http://localhost:5173/form-check.html#batting> |
| フォームの編集 | `#型の名前` | <http://localhost:5173/runner-form-editor.html#SLIDE> |

**式典の映像**: `cut=場面の番号（0から）&t=秒` を足すと、その場面で止まる。`sheet=0.6` で全場面の一覧。`own=1` で自校の主将が選手宣誓、`left=1` で自校が最後に入場、`pref=県名&school=番号` で学校、`seed=文字` で組み合わせが変わる。例: <http://localhost:5173/ceremony-view.html?scene=opening&own=1&cut=11&t=2>

**ゲーム本体を確認用に開く**: `/?debug=…` を付けると、作りたてのチームで途中から始まる。セーブデータは読まず、変えもしない（開発サーバーだけ）。`name=球場名の一部`・`speed=1`（1・2・4・8・10倍）・`school=番号` を足せる。

**行事の映像を、ゲームの流れの中で確かめる**: 画面を確認用に開くと、入学式の映像は流れない。`film=1` で入学式、`film=RETIRE`・`SAND`・`INTERVIEW`・`CLOSING`・`DRAFT`（`pick=` も使える）で控えてある映像が、その画面で流れる。例: <http://localhost:5173/?debug=screen&film=1#/entrance>、<http://localhost:5173/?debug=screen&film=RETIRE#/main>

| 指定 | 開くもの |
|---|---|
| `?debug=screen#/main` | 各画面（`#/players`・`#/order` など）。`&date=2026-11-28` でその日から、`&tour=AUTUMN_AREA&area=九州` で記録室の大会を選ぶ。`&date=2026-07-14#/match` で大会の期間中の試合画面、`&bench=1` で背番号を決めたあと |
| `?debug=screen&date=2027-03-20&guide=SENBATSU#/records` | 大会ガイド。`guide` は `SPRING`・`SPRING_AREA`・`SUMMER`・`KOSHIEN`・`AUTUMN`・`AUTUMN_AREA`・`JINGU`・`SENBATSU`。`&area=大阪府` で県や地区（省くと自校の所）、`&stage=PRE`／`MAIN` で秋の予選か県大会、`&page=BLOCK`・`BIG`（特集のある年だけ）・`MEN`・`SCHOOLS` で最初に開くページ。組み合わせが決まる前の `date` なら「準備中」の表示 |
| `?debug=match`・`?debug=opening` | 練習試合を、投球画面から・開始の場面から。`&crowd=0.5` で客の入り（0〜1）を決める。省くと球場のふだんの入り。`&first=1` で自校が先攻。開始の場面は、両校がベンチ前から同時にダッシュし、「〇〇対〇〇」が出る（`&practice=1` の練習試合では、整列しない） |
| `?debug=friendly&name=球場名&view=戻る場所#/match` | 球場ビューの「試合をする」。両校のオーダーから、練習試合を通しで行う。`&crowd=0.5` で客の入り、`&seed=文字` で選手の顔ぶれを固定（省くと毎回ちがう） |
| `?debug=national&records=1&cpu=1&year=2028&day=5-1` | 記録室の「日本代表」。`year` の前の年までの大会を計算しておく（奇数の年は自分が監督）。`&day=8-31` で大会の途中、`&old=1` で最初の年の控えを消し、「記録なし」の出方を見る。`&fame=1` で「名声度」を開く（`&year=2026&day=8-31` で夏8強の監督の順位も出る） |
| `?debug=coach` | 記録室の、監督の名声度のランキング（[仕様書](./coach_specification.md)）。点は戦力の順に付けた見本で、大会は計算しない。`&news=1` で4月1日の交代のお知らせ（数字は人数の上限）、`&school=番号` で自校を変える |
| `?debug=national` | 日本代表の画面（[仕様書](./national_team_specification.md)）。`&year=2026` でアジア大会、`2027` で世界大会。`&stage=OFFER` で監督の依頼、`PICK` で20人の選考、省くと大会。`&day=8-31` でその日から（それまでの試合は計算ずみ。日本の試合の日なら、そのまま戦える）、`&tab=GAMES`・`TABLE`・`TEAM`・`RULES`（大会の決まり）・`PAST`、`&cpu=1` で別の監督の年、`&wear=AWAY` で日本がビジターのユニフォーム |
| `?debug=nation&code=USA` | 外国の代表との練習試合。日本代表は自動で選ぶ。`code` は国の記号（`USA`・`KOR`・`TPE`・`CUB`・`PHI` など。`src/data/nations.ts`）、`&name=球場名`（省くと東京ドーム）、`&year=2027` で世界大会の規則、`&wear=AWAY` で日本がビジター・相手がホームのユニフォーム |
| `?debug=trigger-demo&pitch=FOUR_SEAM&hit=false&umpire=STRIKE_BOW` | 球審の動き（`STRIKE`・`STRIKE_MANJI` 卍・`STRIKE_PUNCH` 正拳突き・`STRIKE_BOW` 弓引き）。`umpire` を外すと、球種（`pitch`）と打球（`hit`）だけ |
| `?debug=trigger-demo-check-swing&swung=1&ask=1` | ハーフスイング（`swung`: 1で空振り・0で止めた、`ask=1` で塁審に聞く、`side=L` で左打者・三塁塁審、`out=1` で三振） |
| `?debug=test-tactic&want=appeal&swung=1&strikes=2` | 塁審に確かめるハーフスイングを、試合の計算から探して再生（`swung`・`side` は上と同じ。`strikes=2` で三振、`swung=0&balls=3` で四球） |
| `?debug=suspend` | 試合を60球（`pitches`）進めて中断した所から。`&official=1` で公式戦。読み込み直しても続きが残る（本当のセーブとは別の場所）。`&title=1` でタイトルから（「つづきから」でたずねる）、`&reset=1` で作り直し、`&broken=1` で壊れたデータ、`&old=1` で前の版のデータ |
| `?debug=video` | 試合を最後まで計算して録画を2本（`count`、5まで）作り、記録室の「録画」を開く。`&official=1` で公式戦（整列・校歌の場面から）。本当の録画とは別の場所に置き、開くたびに作り直す |
| `?debug=screen&traits=ALL#/players` | 自校の部員の特性・能力を変えて開く。`traits=記号,記号`（全員。`ALL` で1人ずつ違う特性）、`lead=` 捕手のリード、`sharp=` 投手の変化球、`control=` 投手の制球。`?debug=match` など、ほかの指定にも足せる。記号は[特性の仕様書](./trait_and_pitch_specification.md) |
| `?debug=happening&id=DEED_CLUTCH` | 特性が付くできごと。`id=TRAIT_WORK`（弱点の相談。`&choice=COACH` で結果から）・`TRAIT_BODY`・`TRAIT_KNACK`・`RICH_GIFT`（金持ちの寄付） |
| `?debug=trigger-demo-foul-back` | 後ろへのファウル |
| `?debug=test-callout&kind=STRIKEOUT` | 判定の文字。`&kind=HOMERUN&runs=3&lead=-1` でホームランの文字（`runs` 打点、`lead` 打つ前の点差、`walkoff=1` サヨナラ） |
| `?debug=test-tactic&strikes=2&want=kSwing` | 判定の文字を、実際の投球・打球から見る。`want` は `strike` 見逃し・`miss` 空振り・`ball`・`foul`・`kSwing`／`kLook` 三振（`&strikes=2`）・`walk`（`&balls=3`）・`hbp` 死球・`out` 内野ゴロ・`fly`・`liner`・`infieldHit` 内野安打。打球の音は `justOut` 会心で好捕・`justHit` 会心でヒット・`normalHit` 普通。盗塁は `&tactic=STEAL&bases=1&want=stolen`／`caught` |
| `?debug=test-tactic&want=homer&bases=12&lead=-2` | ホームランを打球から再生（`bases` 走者、`lead` 打つ前の点差。負けていればマイナス、`walkoff=1` で9回裏のサヨナラ） |
| `?debug=test-game-set&kind=final` | 試合終了（`touch`・`final`・`walkoff`）。`&flow=1` で、続けて整列・礼・握手まで。`&wins=2018,2027&year=2030` で「3年ぶり3回目」（`wins` は同じ大会で前に優勝した年。省くと初優勝）。`&other=2030` はもう一方の甲子園で優勝した年（春夏連覇）、`&cup=SENBATSU` で春の決勝 |
| `?debug=test-closing&kind=normal` | 試合終了の整列・礼・握手と、大きな結果（`normal`・`walkoff`・`final`）。`&lose=1` で自校の負け、`&win=`・`&lost=` で点、`&innings=10` で延長 |
| `?debug=test-show&event=SCORE&nth=0` | プレーのあとの見せ方（`SCORE` 得点・`HOMERUN` 本塁打・`TAG_OUT` 本塁タッチアウト・`VICTORY` 優勝）。`nth` で何番目の見せ方か、`&local=1` で地方大会、`&cuts=STAND_DAN,BENCH_FIVE` で好きなカットだけ。得点板は `&runs=3&inning=7&side=B` で、入った点・回・打った側（記号は `src/match/showcase.ts`） |
| `?debug=test-cheer&scene=hr` | 打球から続けて、あとの見せ方まで（`scene` は `play` と同じ）。`&nth=` と `&local=1` も使える |
| `?debug=test-tension&cuts=DUEL` | 緊迫の場面（`DUEL` 左右割り・`WIDE` ネット裏・`FIELDERS` 内野手・`BENCH_ATTACK`・`BENCH_DEFENSE` ベンチ・`CHANT_ATTACK`・`CHANT_DEFENSE` 応援団 など。カンマで続けて見る） |
| `?debug=set-shift&val=FORWARD` | 守備の位置取り |
| `?debug=test-tactic&tactic=SQUEEZE&bases=3&want=run` | 作戦を、結果を決めて再生（`tactic` 作戦、`third` 三塁走者への指示、`bases` 走者、`want` 結果）。`&want=ground` でエンタイトル二塁打。`&inning=9&outs=2&want=out` でタイブレークへ、`&pinch=1&outs=2&want=out` で投手に代打を出したあとの投手選び（どちらもそのまま自動で進む） |
| `?debug=test-messenger&kind=OFFENSE` | 伝令（`OFFENSE`・`DEFENSE`）。`&style=` で見せ方（守備 `SALUTE`・`LAUGH`・`SHOULDERS`・`SWEAT`、攻撃 `CLAP`・`FIST`）。`&foe=1` を付けると相手校の伝令（8回・同点・二塁） |
| `?debug=test-strikeout&batter=SLUMP&pitcher=BIG` | 三振のあとのしぐさ。`batter`＝`SKY` 天を仰ぐ・`SLUMP` うなだれる・`REGRET` 残念がる・`BUCKLE` 腰砕け・`NOD` うなずく・`LEAVE` 歩いて帰る・`DASH` 走って帰る・`TAP` バットで頭をコツン・`STARE` バットを見つめる・`BRIM` つばを下げる・`PRACTICE` 振って確かめる・`THIGH` 太ももをたたく（`side=A` で三塁側のベンチへ帰る）、`pitcher`＝`SMALL`・`BIG`（省くと動かない）、`called=1` で見逃し、`x`・`z` で球の来る所 (m) |
| `?debug=panel&tab=PHYSICS_LAB` | 試合画面の「開発用」パネル（`SIMULATION`・`FORM_EDITOR`・`BATTER_EDITOR`・`PHYSICS_LAB`・`EFFECTS_TEST`） |

**連続写真にする**: 場面を再生するURLに `&shots=20&from=1&to=8&cols=5` を足すと、1〜8秒の20枚を1画面に並べる。

ポータルに場面を足すときは、`src/dev/debugPages.ts` の一覧に1行足す。

**守備の場面**: `/tv-view.html?play=場面`（`overhead` 頭上を越す、`gap` 左右中間、`runCatch` 走りながら捕る、`ofDive`・`ofMiss` 外野の飛びつき、`ifDive`・`ifMiss` 内野の飛びつき、`ifDeflect` はじく、`homeWide` それた返球）。`&sheet=0.08&near=4.5` で、捕る瞬間だけを近くから並べる。

**TV中継**: `play=場面`（`homeOut` 本塁アウト、`homeSafe` 本塁セーフ、`hit` 逆転打、`double` 二塁打、`hr` 本塁打、`walkoff` サヨナラ、`grounder` 内野ゴロ、`foulC`・`foul1b`・`foul3b`・`foulOf` ファウルフライ など。ページのボタンでも選べる）、`seed=数字` で別の打球、`name=球場名の一部` で球場、`style=DYNAMIC` でダイナミック。`tense=PITCHER,BATTER,RUNNER,PITCHER_BACK,PRAY_ATTACK,PRAY_DEFENSE` で緊迫の場面だけ。`end=touch` で試合終了のハイタッチ、`end=gather` で優勝してマウンドに集まる場面（`win=A` で先攻が勝つ）。`sheet=0.4&cols=5` で、0.4秒おきの連続写真（`from`・`to` で秒の範囲）。`eye=x,y,z&look=x,y,z&fov=34` でカメラを固定。例: <http://localhost:5173/tv-view.html?play=homeOut&sheet=0.4>

**マネージャーの服装（outfit）**: `SUMMER` 夏の制服、`WINTER` 冬の制服、`JERSEY` ジャージ

**マネージャーの表情（mood）**: `NORMAL` ふだん、`SMILE` 笑顔、`JOY` 大喜び、`GLAD` うれしい、`CALM` 目を閉じる、`WORRY` 心配、`SAD` しょんぼり、`SURPRISE` 驚き、`SERIOUS` 真剣、`TEARS` 涙、`WINK` ウインク

**球場を見る場所（view）**: `AIR` 上空、`BACKNET` バックネット裏、`FIRST_BASE` 一塁側、`THIRD_BASE` 三塁側、`RIGHT` ライト側、`CENTER` センター側、`LEFT` レフト側、`HOME` 打席、`MOUND` マウンド、`CENTER_FIELD` 外野の守備位置

**型の名前**:

- 投球: `OVERHAND_HIGH` オーバースロー（足を高く上げる）、`OVERHAND_LOW` オーバースロー（すり足）、`THREE_QUARTERS` スリークォーター、`SIDEARM` サイドスロー、`SUBMARINE` アンダースロー
- 打撃: `STANDARD` 標準、`HIGH_LEG` 足を高く上げる、`TOE_TAP` ノーステップ、`SLIDE_STEP` すり足、`OPEN` オープンスタンス、`FLAMINGO` 一本足、`PRIEST` 神主、`FACING` 正面向き、`WIDE_KNEES` ガニ股、`SKY_POINT` 天つき、`AXE` まさかり、`NOODLE` こんにゃく、`CROUCH` 前かがみ、`KNEELING` 片ひざ、`WHIRL` 大回し
- 走塁: `RUN` 走る、`SLIDE` 滑り込み、`LEAD` リード・横歩き、`TAG_UP` タッチアップの構え、`STAND` 塁上で立つ

## 3. ゲーム画面を直接開く

セーブデータがあるときは、次のURLで画面を直接開けます。セーブデータがないときは、監督の名前と顔を決める画面になります。

| 画面 | URL | 画面 | URL |
|---|---|---|---|
| タイトル | <http://localhost:5173/#/title> | オーダー | <http://localhost:5173/#/order> |
| 学校の編集 | <http://localhost:5173/#/schools> | 練習試合の見せ方 | <http://localhost:5173/?debug=match&practice=1> |
| 球場の編集 | <http://localhost:5173/#/stadiums> | 球場の編集（確認用） | <http://localhost:5173/?debug=screen#/stadiums> |
| 監督の名前と顔（はじめから） | <http://localhost:5173/#/coach> | 監督の名前と顔を変える | <http://localhost:5173/#/profile> |
| 高校を選ぶ | <http://localhost:5173/#/setup> | 部費・設備 | <http://localhost:5173/#/facility> |
| メイン | <http://localhost:5173/#/main> | 記録室 | <http://localhost:5173/#/records> |
| 選手一覧 | <http://localhost:5173/#/players> | 試合 | <http://localhost:5173/#/match> |
| 練習指示 | <http://localhost:5173/#/training> | 大会 | <http://localhost:5173/#/cup> |
| ベンチ入り（大会の前だけ） | <http://localhost:5173/#/bench> | | |
| 入部式 | <http://localhost:5173/#/entrance> | 卒業式 | <http://localhost:5173/#/graduation> |

試合画面の「🛠️ 開発用」ボタンはなくした。`?debug=panel` で同じパネルが開き、球種・打球の指定、球審の動きの確認（「演出」タブのいちばん上）、試合終了・優勝・バックホーム・緊迫の場面などの再生（「演出」タブ）、球場を見る、フォームの確認と編集を開けます。

### 3.0 ライバル監督

同じ年度に3度対戦した監督との話です。`seed=` を変えると、監督の性格と言葉が変わります。

| 場面 | 番地 |
| :--- | :--- |
| 3度目の試合の前 | <http://localhost:5173/?debug=rival&when=before> |
| 試合のあと（勝ち・負け） | <http://localhost:5173/?debug=rival&when=after>（`&win=0` で負け） |
| 正月のあいさつ | <http://localhost:5173/?debug=rival&when=newyear>（`&choice=BAT` で結果から） |

### 3.1 日程の中で起きるできごと

デバッグ画面の「合宿」「できごと」の組に、全部のボタンがあります。保存しているゲームには影響しません。

| 見るもの | URL |
|---|---|
| 宝くじ | <http://localhost:5173/?debug=happening&id=LOTTERY> |
| 宝くじの抽選（100枚） | <http://localhost:5173/?debug=happening&id=LOTTERY_DRAW> |
| 投手のOB | <http://localhost:5173/?debug=happening&id=OB_PITCHER> |
| 合宿の予定えらび | <http://localhost:5173/?debug=happening&id=CAMP_WINTER> |
| 夏の合宿の2日目 | <http://localhost:5173/?debug=happening&camp=SUMMER> |
| 冬の合宿の2日目 | <http://localhost:5173/?debug=happening&camp=WINTER&course=RUN&load=HARD> |
| 夏の甲子園の抽選会（「進める」を押す） | <http://localhost:5173/?debug=screen&date=2026-08-01&champ=1&bench=1#/main> |
| 練習の虫の誘い | <http://localhost:5173/?debug=happening&id=BUG_INVITE> |
| 特性の一覧（見出しの「特性」を押す） | <http://localhost:5173/?debug=screen&traits=ALL#/players> |
| 小さなできごとのまとめ | <http://localhost:5173/?debug=happening&id=TIRE,STARS,YAKIIMO> |

- `id=` … できごとの記号。一覧は [random_events_specification.md](random_events_specification.md) の0.4。
- `choice=` … 選んだあとの結果から見る（例：`id=OB_PITCHER&choice=FORM`）。
- `seed=` … 変えると、出る部員・言葉・結果が変わる。`school=` … 学校（強い順の番号）。
- 合宿は `course=RUN・BAT・DEF・ALL`、`load=LIGHT・NORMAL・HARD`。

## 4. 以前の資料ページ

打撃フォームを作り直す前の試作や、画面の見本です。**今のゲームの表示とは一致しません。**

| ページ | URL | 内容 |
|---|---|---|
| 96コマ打撃アニメーション | <http://localhost:5173/batting_player_96f.html> | 骨組みの打撃の試作を再生する |
| 打撃の絵コンテ | <http://localhost:5173/batting_storyboard.html> | 絵コンテの画像 |
| 打撃の3D原画シート | <http://localhost:5173/batting_storyboard_3d.html> | 今は絵が表示されない（枠と説明文だけ） |
| スプライトの切り抜き | <http://localhost:5173/sprite_viewer.html> | 投手・打者の絵を切り抜いた試作 |
| 画面の見本 | <http://localhost:5173/doc/order_screen_viewer.html> | オーダー画面 |
| | <http://localhost:5173/doc/training_screen_viewer.html> | 練習指示画面 |
| | <http://localhost:5173/doc/facility_screen_viewer.html> | 部費・設備画面 |
| | <http://localhost:5173/doc/record_screen_viewer.html> | 記録室画面 |
| | <http://localhost:5173/doc/player_detail_mockup.html> | 選手の詳細 |
| | <http://localhost:5173/doc/tournament_guide_sample.html> | 大会の案内 |

ゲームを開いたときの断り書き（「このゲームはフィクションです。実在する団体・企業・球場・人物とは関係ありません。…」）は、`?debug` を付けない <http://localhost:5173/> で出る。
