import { COACH_KEYS, type CoachParts } from '../core/coach';
import { facePartsFromSeed } from '../core/faceParts';
import { linesOf, type UniformPattern } from '../core/uniformLines';
import type { Personality, Position, UniformDesign } from '../core/types';
import { composeCoach } from '../render/coachPortrait';
import { composeFace, loadFaceSheets, PORTRAIT_SIZE, type Headwear } from '../render/facePortrait';

/**
 * 画面に出す選手の顔。文字列で画面を組み立てるので、先に空の画像を置き、
 * 描き終えた顔をあとから入れる。一度描いた顔は覚えておき、次からはすぐに出す。
 */
export interface FaceOwner {
  faceSeed: string;
  position?: Position;
  personality?: Personality;
}

interface Styled {
  style?: UniformPattern;
}
export interface FaceLook {
  /** 学校のユニフォームか、試合のチーム（柄は、その中の uniform にある） */
  size: number;
  uniform?: Pick<UniformDesign, 'capColor' | 'capBrimColor' | 'shirtColor' | 'underShirtColor' | 'helmetColor'> & Styled & { uniform?: Styled };
  headwear?: Headwear;
  insignia?: string;
}

interface Job {
  owner: FaceOwner;
  headwear: Headwear;
  cap: string;
  brim: string;
  shirt: string;
  under: string;
  insignia: string;
  /** 代表の帽子のマークの [色, ふち] */
  ink?: readonly [string, string];
  /** 'FACE' は顔のまわりだけ、'BUST' は肩まで、'HEAD' は服なしの頭だけ */
  crop: Crop;
}
type Crop = 'FACE' | 'BUST' | 'HEAD';

/** 切り取る範囲 [左, 上, 一辺]。顔の絵（512×512）の中の位置 */
export const FACE_CROP: Record<Crop, readonly [number, number, number]> = {
  FACE: [66, 62, 380],
  BUST: [0, 0, PORTRAIT_SIZE],
  HEAD: [0, 0, PORTRAIT_SIZE],
};
const STORED_PX: Record<Crop, number> = { FACE: 200, BUST: 300, HEAD: 400 };
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
/** 1コマの間に描く時間の上限。大勢が並ぶ画面でも、操作が止まらないようにする */
const FRAME_BUDGET_MS = 12;
const CACHE_MAX = 400;

const done = new Map<string, string>();
const waiting = new Map<string, Painter>();
let running = false;
type Sheets = Awaited<ReturnType<typeof loadFaceSheets>>;
/** 顔を描いて、画像の文字列にする */
type Painter = (sheets: Sheets) => string;

function draw(sheets: Sheets, j: Job): string {
  const face = composeFace(sheets, facePartsFromSeed(j.owner.faceSeed, j.owner), {
    headwear: j.headwear, capColor: j.cap, brimColor: j.brim, shirtColor: j.shirt, underColor: j.under, insignia: j.insignia, insigniaColor: j.ink?.[0], insigniaRim: j.ink?.[1], headOnly: j.crop === 'HEAD',
  });
  return cut(face, j.crop);
}

function cut(face: HTMLCanvasElement, crop: Crop): string {
  const [x, y, side] = FACE_CROP[crop];
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = STORED_PX[crop];
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(face, x, y, side, side, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/webp', 0.9);
}

function remember(key: string, url: string): void {
  if (done.size >= CACHE_MAX) done.delete(done.keys().next().value!);
  done.set(key, url);
}

const keyOf = (job: Job): string =>
  [job.owner.faceSeed, job.owner.position, job.owner.personality, job.headwear, job.cap, job.brim, job.shirt, job.under, job.insignia, job.ink, job.crop].join('|');

async function run(): Promise<void> {
  if (running) return;
  running = true;
  try {
    const sheets = await loadFaceSheets();
    while (waiting.size) {
      const start = performance.now();
      for (const [key, paint] of waiting) {
        waiting.delete(key);
        const targets = document.querySelectorAll(`[data-face="${CSS.escape(key)}"]`);
        // もう画面にない顔は描かない
        if (!targets.length) continue;
        const url = paint(sheets);
        remember(key, url);
        for (const el of targets) el.setAttribute(el instanceof HTMLImageElement ? 'src' : 'href', url);
        if (performance.now() - start > FRAME_BUDGET_MS) break;
      }
      if (waiting.size) await new Promise((r) => setTimeout(r, 0));
    }
  } catch (e) {
    waiting.clear();
    console.error(e);
  } finally {
    running = false;
  }
}

const request = (job: Job): [key: string, url: string] => requestKey(keyOf(job), (sheets) => draw(sheets, job));
function requestKey(key: string, paint: Painter): [key: string, url: string] {
  const hit = done.get(key);
  if (!hit) {
    waiting.set(key, paint);
    // 画面の文字列が差し込まれたあとに描く
    queueMicrotask(() => void run());
  }
  return [key, hit ?? BLANK];
}

const attr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

function jobOf(owner: FaceOwner, look: Omit<FaceLook, 'size'>, crop: Crop): Job {
  const { uniform: u, headwear = 'CAP', insignia = '' } = look;
  const style = u?.style ?? u?.uniform?.style;
  const kit = style && linesOf(style).kit;
  return {
    owner: { faceSeed: owner.faceSeed, position: owner.position, personality: owner.personality },
    headwear,
    cap: (headwear === 'HELMET' ? u?.helmetColor : undefined) ?? u?.capColor ?? '#1e3a8a',
    brim: u?.capBrimColor ?? u?.capColor ?? '#1e3a8a',
    shirt: u?.shirtColor ?? '#f8fafc',
    under: u?.underShirtColor ?? '#1e3a8a',
    insignia: kit ? kit.cap : insignia,
    ink: kit ? [kit.capColor, kit.capRim] : undefined,
    crop,
  };
}

/** 選手の顔。大きく出すときは肩まで、小さく出すときは顔だけを写す */
export function faceImg(owner: FaceOwner, look: FaceLook): string {
  const [key, url] = request(jobOf(owner, look, look.size >= 100 ? 'BUST' : 'FACE'));
  return `<img class="face" alt="" width="${look.size}" height="${look.size}" data-face="${attr(key)}" src="${url}">`;
}

/** 監督の顔。服は学校のユニフォームで、髪が見えるように帽子はかぶらない */
export function coachImg(parts: CoachParts, look: Pick<FaceLook, 'size' | 'uniform'>): string {
  const job = jobOf({ faceSeed: '' }, { ...look, headwear: 'NONE' }, look.size >= 100 ? 'BUST' : 'FACE');
  const [key, url] = requestKey(`coach|${COACH_KEYS.map((k) => parts[k]).join()}|${keyOf(job)}`,
    (sheets) => cut(composeCoach(sheets, parts, { shirtColor: job.shirt, underColor: job.under }), job.crop));
  return `<img class="face" alt="" width="${look.size}" height="${look.size}" data-face="${attr(key)}" src="${url}">`;
}

/** 全身の絵（SVG）に載せる頭。あご先を (cx, chinY) に合わせる */
export function faceHeadSvg(owner: FaceOwner, look: Omit<FaceLook, 'size'>, cx: number, chinY: number, side: number): string {
  const [key, url] = request(jobOf(owner, look, 'HEAD'));
  return `<image data-face="${attr(key)}" href="${url}" x="${cx - side / 2}" y="${chinY - (side * 412) / PORTRAIT_SIZE}" width="${side}" height="${side}"/>`;
}

/** これから出る選手の顔を、先にまとめて描いておく。試合の途中で描くと、画面が一瞬止まるため */
export function prepareFaces(list: readonly (readonly [FaceOwner, FaceLook])[]): void {
  void loadFaceSheets().then((sheets) => {
    for (const [owner, look] of list) {
      const job = jobOf(owner, look, look.size >= 100 ? 'BUST' : 'FACE');
      const key = keyOf(job);
      if (!done.has(key)) remember(key, draw(sheets, job));
    }
  }).catch((e) => console.error(e));
}

/** 使う前に部品の画像を読み込んでおく */
export function preloadFaces(): void {
  void loadFaceSheets().catch((e) => console.error(e));
}
