/**
 * 「ロード中・・・」の画面。キャラクターが右から左へ走る。
 * 重い準備で画面の処理が止まっていても走り続けるよう、動きは transform だけで作る（loading.css）。
 *
 * キャラクターを変えるには、public/loading/ に「左向きのコマを横1列に並べた絵」（png・webp・svg）を置き、
 * WALKERS に足して、WALKER をその名前にする。絵が右向きなら flip を付ける。
 */
import './loading.css';

interface Walker {
  /** public/ から見た場所 */
  src: string;
  /** 横に並んだコマの数 */
  frames: number;
  /** 画面に出す1コマの大きさ（px） */
  width: number;
  height: number;
  /** ひと回り（全部のコマ）の秒 */
  stepSec: number;
  /** 画面を右から左へ渡りきる秒 */
  crossSec: number;
  /** 絵が右向き */
  flip?: boolean;
}
const WALKERS = {
  dog: { src: 'loading/dog.webp', frames: 8, width: 134, height: 120, stepSec: 0.56, crossSec: 4 },
} satisfies Record<string, Walker>;
/** いま走らせるキャラクター */
const WALKER: keyof typeof WALKERS = 'dog';

const walker: Walker = WALKERS[WALKER];
const url = `${import.meta.env.BASE_URL}${walker.src}`;
let art: Promise<unknown> | null = null;
/** 絵を先に読んでおく。読めなくても、文字だけで進む */
export function readyLoading(): Promise<unknown> {
  art ??= Object.assign(new Image(), { src: url }).decode().catch(() => { art = null; });
  return art;
}

export const loadingHtml = (): string => {
  const { frames, width, height, stepSec, crossSec, flip } = walker;
  return `<div class="ld" role="status"><p>ロード中<i>・</i><i>・</i><i>・</i></p>
    <div class="ld-road"><div class="ld-walk" style="animation-duration:${crossSec}s"><div class="ld-frame" style="width:${width}px;height:${height}px${flip ? ';transform:scaleX(-1)' : ''}">
      <img src="${url}" alt="" style="width:${width * frames}px;height:${height}px;animation-duration:${stepSec}s;animation-timing-function:steps(${frames})"></div></div></div></div>`;
};
