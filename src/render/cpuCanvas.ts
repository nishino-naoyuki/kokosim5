/**
 * 3Dに貼る絵を描くときの設定。絵をグラフィック側ではなく本体のメモリに置く。
 * グラフィック処理が落ちて復帰したときも、絵が残っているので元どおりに貼り直せる（置かないと真っ黒になる）
 */
export const CPU_CANVAS: CanvasRenderingContext2DSettings = { willReadFrequently: true };
