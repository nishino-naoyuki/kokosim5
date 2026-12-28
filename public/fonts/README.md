# 試合画面の文字のフォント

`DelaGothicOne-callout.woff2` は、「Dela Gothic One」から、判定とホームランに使う文字だけを抜き出したもの（7KB）。

- 作者: The Dela Gothic Project Authors
- 入手元: Google Fonts（https://fonts.google.com/specimen/Dela+Gothic+One）。2026-12-28 に取得
- ライセンス: SIL Open Font License 1.1（`DelaGothicOne-OFL.txt`）。商用・同梱できる。フォントだけを売ることはできない

入っている文字:

> げしちりァアイウエォクゲサスセソタッツデトドナフホボムヨラリルロンー三二先制勝同塁打投振捕暴満点空越転逃逆逸！

判定の文字（`src/ui/playCallout.ts`・`src/ui/CalloutOverlay.ts`）に、ここにない字を使うときは、作り直す。
`https://fonts.googleapis.com/css2?family=Dela+Gothic+One&text=使う文字すべて` を開き、出てきた `url(…)` のファイルに置きかえる。
