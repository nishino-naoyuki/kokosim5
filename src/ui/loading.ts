/**
 * 「ロード中・・・」の画面。跳ねるボールを、犬が右から左へ追いかける。動きは、走る・コケる・休む・ジャンプの4つから、現れるたびに替わる。
 * 重い準備で画面の処理が止まっていても走り続けるよう、動きは transform だけで作る（動きの表は loadingWalk.ts、見た目は loading.css）。
 */
import './loading.css';
import { COLS, lapCss, pickLaps, RUN_HEIGHT, shuffled, WALK_NAMES, WALKS, walkTimeline, type WalkName } from './loadingWalk';

const url = (name: WalkName): string => `${import.meta.env.BASE_URL}loading/${WALKS[name].file}`;
/** 読めた絵。手元に残す（捨てると、ロード画面を出すときに読み直しになる） */
const kept = new Map<WalkName, HTMLImageElement>();
let reading: Promise<void> | null = null;
/** 4つの絵を、1枚ずつ先に読んでおく。読めなかったものは使わず、次に呼ばれたときに読み直す */
export function readyLoading(): Promise<void> {
  reading ??= (async () => {
    for (const name of shuffled(WALK_NAMES.filter((n) => !kept.has(n)), Math.random)) {
      const img = Object.assign(new Image(), { src: url(name) });
      await img.decode().then(() => kept.set(name, img), () => undefined);
    }
    reading = null;
  })();
  return reading;
}
/** 読めなかった絵を読み直すまでの時間（ミリ秒）。いまの準備のじゃまをしないように、あとにする */
const AGAIN_AFTER = 6000;
/** 前のロード画面で、最初に出した動き */
let last: WalkName | null = null;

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
  // 2匹目からの絵は、もう読めているものだけ。描く用意だけを頼み、待たない
  root.querySelectorAll<HTMLImageElement>('.ld-frame img').forEach((el) => { if (el !== img) el.decode().catch(() => undefined); });
  // 待ち切れずに先へ進んでも、あとから絵が届けば走り出す
  const run = ready().then((ok) => { if (ok) img.closest('.ld-road')?.classList.add('on'); });
  await Promise.race([run, new Promise((r) => setTimeout(r, PATIENCE))]);
  if (kept.size < WALK_NAMES.length) setTimeout(() => void readyLoading(), AGAIN_AFTER);
}

/** 野球のボール */
const BALL = '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18.5" fill="#fffdf6" stroke="#3b2a20" stroke-width="2"/><g fill="none" stroke="#d3332f" stroke-width="2" stroke-linecap="round"><path d="M9 6.5c6.5 8 6.5 19 0 27M31 6.500c-6.5 8-6.5 19 0 27"/><path stroke-width="1.6" d="M10.5 12l4-1.500M12.3 17.500l4-.5M12.3 22.500l4 .5M10.5 28l4 1.500M29.5 12l-4-1.500M27.7 17.500l-4-.5M27.7 22.500l-4 .5M29.5 28l-4 1.5"/></g></svg>';

/** 画面ごとに、動きの名前を分けるための番号 */
let screens = 0;
/**
 * 準備の間は画面の処理が止まるので、あとから犬を選び直せない。出る順番は、ここで全部決めて CSS に書いておく。
 * 使うのは、もう読めている絵だけ（読めていない絵を混ぜると、ボールだけが走る回ができる）。まだ1枚もなければ、走る犬だけにする。
 * only を渡すと、その動きだけをくり返す（確認用のページから）
 */
export const loadingHtml = (label = 'ロード中', only?: WalkName): string => {
  const able = only ? [only] : kept.size ? [...kept.keys()] : ['run' as const];
  const { first, loop } = pickLaps(able, last, Math.random);
  last = first;
  const id = `ld${screens++}`;
  const lead = walkTimeline(first, true).sec;
  /** くり返しの最初に置く、ほんの少しの間（秒）。最初の1回が終わるまで、次の犬を画面の外で待たせるため */
  const PAUSE = 0.01;
  const total = loop.reduce((n, name) => n + walkTimeline(name, false).sec, PAUSE);
  let css = '';
  const lap = (name: WalkName, key: string, start: number, sum: number, time: string): string => {
    const { frames, cell: [w, h] } = WALKS[name];
    css += lapCss(name, key, start, sum);
    return `<div class="ld-walk" style="animation:${key}-go ${time}"><div class="ld-lead" style="animation:${key}-ball ${time}"><div class="ld-ball"><u></u><div><span>${BALL}</span></div></div></div><div class="ld-frame" style="width:${w}px;height:${h}px;margin-top:${RUN_HEIGHT - h}px">
      <img src="${url(name)}" alt="" decoding="sync" data-walk="${name}" style="width:${w * COLS}px;height:${h * Math.ceil(frames / COLS)}px;animation:${key}-art ${time.replace('linear', 'step-end')}"></div></div>`;
  };
  let at = PAUSE;
  const walks = [lap(first, `${id}-first`, 0, 0, `${lead}s linear both`), ...loop.map((name, i) => {
    const html = lap(name, `${id}-${i}`, at, total, `${total.toFixed(3)}s linear ${lead}s infinite both`);
    at += walkTimeline(name, false).sec;
    return html;
  })].join('');
  return `<div class="ld" role="status"><style>${css}</style><p>${label}<i>・</i><i>・</i><i>・</i></p><div class="ld-road">${walks}</div></div>`;
};
