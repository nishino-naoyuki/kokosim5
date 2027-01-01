/**
 * 「ロード中・・・」の画面。跳ねるボールを、キャラクターが右から左へ追いかける。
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

/** 野球のボール */
const BALL = '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18.5" fill="#fffdf6" stroke="#3b2a20" stroke-width="2"/><g fill="none" stroke="#d3332f" stroke-width="2" stroke-linecap="round"><path d="M9 6.5c6.5 8 6.5 19 0 27M31 6.500c-6.5 8-6.5 19 0 27"/><path stroke-width="1.6" d="M10.5 12l4-1.500M12.3 17.500l4-.5M12.3 22.500l4 .5M10.5 28l4 1.500M29.5 12l-4-1.500M27.7 17.500l-4-.5M27.7 22.500l-4 .5M29.5 28l-4 1.5"/></g></svg>';

export const loadingHtml = (label = 'ロード中'): string => {
  const { frames, width, height, stepSec, crossSec, flip } = walker;
  return `<div class="ld" role="status"><p>${label}<i>・</i><i>・</i><i>・</i></p>
    <div class="ld-road"><div class="ld-walk" style="animation-duration:${crossSec}s"><div class="ld-ball"><u></u><div><span>${BALL}</span></div></div><div class="ld-frame" style="width:${width}px;height:${height}px${flip ? ';transform:scaleX(-1)' : ''}">
      <img src="${url}" alt="" style="width:${width * frames}px;height:${height}px;animation-duration:${stepSec}s;animation-timing-function:steps(${frames})"></div></div></div></div>`;
};
