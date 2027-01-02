/**
 * 「ロード中・・・」の画面。跳ねるボールを、犬が右から左へ追いかける。動きは、走る・コケる・休む・ジャンプの4つから毎回選ぶ。
 * 重い準備で画面の処理が止まっていても走り続けるよう、動きは transform だけで作る（動きの表は loadingWalk.ts、見た目は loading.css）。
 */
import './loading.css';
import { COLS, nextWalk, RUN_HEIGHT, walkCss, WALKS, walkTimeline, type WalkName } from './loadingWalk';


/** いま選んでいる動き。次のロード画面で使う */
let walk: WalkName = nextWalk(null, Math.random());
const url = (name: WalkName): string => `${import.meta.env.BASE_URL}loading/${WALKS[name].file}`;
/** 読んだ絵を手元に残す。捨てると、ロード画面を出すときに読み直しになる */
let kept: { name: WalkName; img: HTMLImageElement; done: Promise<unknown> } | null = null;
/** 次に使う1枚だけを、先に読んでおく。読めなくても、文字だけで進む */
export function readyLoading(): Promise<unknown> {
  if (kept?.name !== walk) {
    const img = Object.assign(new Image(), { src: url(walk) });
    kept = { name: walk, img, done: img.decode().catch(() => { kept = null; }) };
  }
  return kept.done;
}
/** 次の動きを選んで読むまでの時間（ミリ秒）。いまの準備のじゃまをしないように、あとにする */
const NEXT_AFTER = 6000;
let waiting = 0;
function chooseNext(now: WalkName): void {
  clearTimeout(waiting);
  walk = nextWalk(now, Math.random());
  waiting = window.setTimeout(() => void readyLoading(), NEXT_AFTER);
}

/** 絵が届かないときに、あきらめて先へ進むまでの時間（ミリ秒） */
const PATIENCE = 4000;
/**
 * 画面に出したロード画面の、キャラクターの絵が描けるようになるまで待ってから、ボールと一緒に走らせる。
 * 先に読んだ絵とは別の部品なので、ここで待たないと、重い準備に入ったときに絵が間に合わず、ボールだけが走ることがある
 */
export async function startLoading(root: ParentNode): Promise<void> {
  const img = root.querySelector<HTMLImageElement>('.ld-frame img');
  if (!img) return;
  const ready = async (): Promise<boolean> => {
    for (let i = 0; i < 3; i++) {
      try {
        await img.decode();
        return true;
      } catch {
        await new Promise((r) => setTimeout(r, 200));
        img.src = img.src;
      }
    }
    return false;
  };
  // 待ち切れずに先へ進んでも、あとから絵が届けば走り出す
  const run = ready().then((ok) => { if (ok) img.closest('.ld-walk')?.classList.add('on'); });
  await Promise.race([run, new Promise((r) => setTimeout(r, PATIENCE))]);
  chooseNext(img.dataset.walk as WalkName);
}

/** 野球のボール */
const BALL = '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18.5" fill="#fffdf6" stroke="#3b2a20" stroke-width="2"/><g fill="none" stroke="#d3332f" stroke-width="2" stroke-linecap="round"><path d="M9 6.5c6.5 8 6.5 19 0 27M31 6.500c-6.5 8-6.5 19 0 27"/><path stroke-width="1.6" d="M10.5 12l4-1.500M12.3 17.500l4-.5M12.3 22.500l4 .5M10.5 28l4 1.500M29.5 12l-4-1.500M27.7 17.500l-4-.5M27.7 22.500l-4 .5M29.5 28l-4 1.5"/></g></svg>';

/** name を省くと、選んである動きを使う（name は確認用のページから） */
export const loadingHtml = (label = 'ロード中', name: WalkName = walk): string => {
  const { frames, cell: [w, h] } = WALKS[name];
  const [first, loop] = [walkTimeline(name, true), walkTimeline(name, false)];
  const time = `animation-duration:${first.sec}s,${loop.sec}s;animation-delay:0s,${first.sec}s;animation-iteration-count:1,infinite`;
  return `<div class="ld" role="status"><style>${walkCss(name)}</style><p>${label}<i>・</i><i>・</i><i>・</i></p>
    <div class="ld-road"><div class="ld-walk" style="animation-name:ld-${name}-go1,ld-${name}-go;${time}"><div class="ld-lead" style="animation-name:ld-${name}-ball1,ld-${name}-ball;${time}"><div class="ld-ball"><u></u><div><span>${BALL}</span></div></div></div><div class="ld-frame" style="width:${w}px;height:${h}px;margin-top:${RUN_HEIGHT - h}px">
      <img src="${url(name)}" alt="" decoding="sync" data-walk="${name}" style="width:${w * COLS}px;height:${h * Math.ceil(frames / COLS)}px;animation-name:ld-${name}-art1,ld-${name}-art;${time}"></div></div></div></div>`;
};
