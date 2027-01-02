/**
 * ロード画面の犬の動き。コマの番号と、そのコマを見せる時間、そのあいだに横へ進む速さの表から、CSS の動きを作る。
 *
 * 絵は public/loading/ の WebP。左向きのコマを8つずつ横に並べ、0〜7 が走り（scripts/build_loading_dogs.py が GIF から作る）。
 * 動きを増やすには、絵を置いて WALKS に足す。
 */
export const COLS = 8;
/** 走りの絵の、画面での高さ（px）。これより高い絵は、上へはみ出す分だけ重ねる */
export const RUN_HEIGHT = 120;
/** 横720pxの画面を、止まらずに右から左へ渡りきる時間（ミリ秒） */
const CROSS_MS = 4000;
/** 最初の1回は犬の全身が見える所から始まるので、走る距離が短い分だけ短くして、速さをそろえる */
const FIRST_RATE = 0.76;
const STEP_MS = 70;

/** [コマの番号, ミリ秒, 進む速さ（1 = ふつうに走る、0 = その場で止まる）] */
export type Beat = readonly [frame: number, ms: number, speed: number];
const run = (from: number, to: number): Beat[] => Array.from({ length: to - from + 1 }, (_, i) => [(from + i) % COLS, STEP_MS, 1]);
const each = (from: number, to: number, ms: number, speed: number): Beat[] => Array.from({ length: to - from + 1 }, (_, i) => [from + i, ms, speed]);

interface Walk {
  file: string;
  /** コマの数と、1コマの画面での大きさ（px） */
  frames: number;
  cell: readonly [w: number, h: number];
  /** 見せ場。走りのコマ 3 か 0 のあとに始まる */
  act: readonly Beat[];
  /** 見せ場の前のコマ（最初の1回・2回目から）。読み込みが短くても見えるよう、最初の1回はすぐに始める */
  before: readonly [first: readonly Beat[], loop: readonly Beat[]];
  /** 見せ場のあと、走りに戻るコマ */
  back: number;
}
export const WALKS = {
  run: { file: 'dog.webp', frames: 8, cell: [134, 120], act: [], before: [[], []], back: 0 },
  // コケる：前へつんのめり、少しすべって止まる。顔を上げて、起き上がる
  tumble: {
    file: 'dog_tumble.webp', frames: 19, cell: [142, 122], before: [run(4, 8), run(0, 16)], back: 5,
    act: [[8, 60, 1], [9, 60, 0.9], [10, 60, 0.7], [11, 70, 0.4], [12, 420, 0], [13, 130, 0], [14, 100, 0], [15, 360, 0], [16, 90, 0], [17, 90, 0.3], [18, 70, 0.8]],
  },
  // 休む：おすわりして息をつき、目をつぶって上を向き、また走る
  rest: {
    file: 'dog_rest.webp', frames: 23, cell: [136, 122], before: [run(4, 11), run(0, 19)], back: 4,
    act: [[8, 120, 0.4], [9, 120, 0], ...each(10, 15, 70, 0), ...each(10, 15, 70, 0), ...each(16, 21, 110, 0), ...each(16, 21, 110, 0), ...each(10, 15, 70, 0), [9, 90, 0], [22, 100, 0.5]],
  },
  // ジャンプ：止まらずに跳ぶ
  jump: {
    file: 'dog_jump.webp', frames: 26, cell: [136, 142], before: [run(4, 11), run(0, 19)], back: 5,
    act: [[8, 100, 1], [9, 60, 1], ...each(10, 22, 50, 1), [23, 60, 1], [24, 70, 1], [25, 60, 1]],
  },
} satisfies Record<string, Walk>;
export type WalkName = keyof typeof WALKS;
export const WALK_NAMES = Object.keys(WALKS) as WalkName[];

/** 並べ替え。dice は 0以上1未満を返す */
export function shuffled<T>(list: readonly T[], dice: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(dice() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
/**
 * 犬が現れる順番。first は最初の1匹で、そのあとは loop をくり返す。able は使える動き。
 * 同じものは続けて出さない（last は、前のロード画面の最初の1匹）
 */
export function pickLaps(able: readonly WalkName[], last: WalkName | null, dice: () => number): { first: WalkName; loop: WalkName[] } {
  const other = (now: WalkName | null): WalkName => {
    const list = able.filter((n) => n !== now);
    return list.length ? list[Math.floor(dice() * list.length)] : able[0];
  };
  const first = other(last);
  const second = other(first);
  return { first, loop: [second, ...shuffled(able.filter((n) => n !== second), dice)] };
}

export interface WalkTimeline {
  sec: number;
  /** コマが替わる時（全体を1とする）と、コマの番号 */
  art: { at: number; frame: number }[];
  /** 犬の進む速さが替わる時と、それまでに渡った割合。lead は、止まらないボールが余分に進んだ割合 */
  go: { at: number; moved: number; lead: number }[];
}
/** first … ロード画面が出て最初の1回。画面の中から始まる */
export function walkTimeline(name: WalkName, first: boolean): WalkTimeline {
  const w: Walk = WALKS[name];
  const way = CROSS_MS * (first ? FIRST_RATE : 1);
  const beats: Beat[] = [...w.before[first ? 0 : 1], ...w.act];
  let moved = beats.reduce((n, [, ms, v]) => n + ms * v, 0);
  // 渡りきるまで走る。最後のコマは、渡りきった所で切る
  for (let f = w.back; moved < way; f = (f + 1) % COLS) {
    const ms = Math.min(STEP_MS, way - moved);
    beats.push([f, ms, 1]);
    moved += ms;
  }
  const all = beats.reduce((n, [, ms]) => n + ms, 0);
  const art: WalkTimeline['art'] = [];
  const go: WalkTimeline['go'] = [{ at: 0, moved: 0, lead: 0 }];
  let [t, x] = [0, 0];
  beats.forEach(([frame, ms, v], i) => {
    art.push({ at: t / all, frame });
    t += ms;
    x += ms * v;
    if (v !== beats[i + 1]?.[2]) go.push({ at: t / all, moved: x / way, lead: (t - x) / way });
  });
  return { sec: +(all / 1000).toFixed(3), art, go };
}

/** ボールの幅と、ボールと犬のあいだ（px）。loading.css の .ld-ball と合わせる */
export const BALL_ROOM = 34 + 44;

const pct = (n: number): string => `${+(n * 100).toFixed(3)}%`;
/**
 * 犬が1回渡る動きの @keyframes。key-go は犬とボールの横への移動、key-ball は犬が止まる間もボールが先へ進む分、key-art はコマ。
 * total（秒）のくり返しのうち、start から渡り、その前は右の外、あとは左の外で待つ。total が 0 なら、画面の中から始まる最初の1回
 */
export function lapCss(name: WalkName, key: string, start: number, total: number): string {
  const { frames, cell } = WALKS[name];
  const rows = Math.ceil(frames / COLS);
  const first = total === 0;
  const { sec, art, go } = walkTimeline(name, first);
  const when = (p: number) => pct(first ? p : Math.min(1, (start + p * sec) / total));
  const x = (p: number) => (first ? `calc(${+(1 - p).toFixed(5)} * (100cqw - 12px) - 100%)` : `calc(${+(1 - p).toFixed(5)} * 100cqw - ${pct(p)})`);
  const ahead = (p: number) => `calc(${+(-p).toFixed(5)} * (100cqw ${first ? '- 12px' : `+ ${BALL_ROOM + cell[0]}px`}))`;
  const at = (f: number) => `translate(${pct(-(f % COLS) / COLS)},${pct(-Math.floor(f / COLS) / rows)})`;
  const frame = (id: string, rows: [string, string][]) => `@keyframes ${key}-${id}{0%{transform:${rows[0][1]}}${rows.map(([t, v]) => `${t}{transform:${v}}`).join('')}100%{transform:${rows[rows.length - 1][1]}}}`;
  // 番を待つ間は、左右に揺れるボールが画面にのぞかないよう、もっと外にいる
  const wait: [string, string][] = start > 0 ? ['0%', pct(start / total - 1e-5)].map((t) => [t, 'translateX(calc(100cqw + 60px))']) : [];
  return frame('go', [...wait, ...go.map((g): [string, string] => [when(g.at), `translateX(${x(g.moved)})`])])
    + frame('ball', go.map((g) => [when(g.at), `translateX(${ahead(g.lead)})`]))
    + frame('art', art.map((a) => [when(a.at), at(a.frame)]));
}
