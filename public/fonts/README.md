# 試合画面の文字のフォント

`DelaGothicOne-callout.woff2` は、「Dela Gothic One」から、判定とホームランに使う文字だけを抜き出したもの（7KB）。

- 作者: The Dela Gothic Project Authors
- 入手元: Google Fonts（https://fonts.google.com/specimen/Dela+Gothic+One）。2026-12-28 に取得
- ライセンス: SIL Open Font License 1.1（`DelaGothicOne-OFL.txt`）。商用・同梱できる。フォントだけを売ることはできない

入っている文字:

> げしちりァアイウエォクゲサスセソタッツデトドナフホボムヨラリルロンー三二先制勝同塁打投振捕暴満点空越転逃逆逸！

判定の文字（`src/ui/playCallout.ts`・`src/ui/CalloutOverlay.ts`）に、ここにない字を使うときは、作り直す。
`https://fonts.googleapis.com/css2?family=Dela+Gothic+One&text=使う文字すべて` を開き、出てきた `url(…)` のファイルに置きかえる。

# 毛筆の字（校歌の歌詞・題字と、「優勝！」「初優勝」「3年ぶり2回目」「春夏連覇」）

`brush-song.json` と `src/data/brushVictory.json` は、「玉ねぎ楷書「激」無料版 ver.7.00」の字を、線の絵（SVGの形）にしたもの。フォントのファイルではない。

- 作者: 玉点堂
- 利用条件（同梱の readme.txt）: 一部の文字を、フォントとして再利用できない範囲で使うなら、画像化・加工・変形は自由。商用も可。**フォント単体での再配布・譲渡は禁止**
- そのため、`.ttf` と、もとの zip は、リポジトリにもゲームにも入れない

入っているのは、かな・英数字・記号と、学校名と歌詞によく出る漢字（約1,250字）。ない字は、画面では明朝体で出る。
字を増やすときは `scripts/build_brush.mjs` の一覧に足し、`node scripts/build_brush.mjs 玉ねぎ楷書激無料版v7改.ttf` で作り直す。
