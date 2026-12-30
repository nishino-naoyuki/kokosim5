/** 3Dの画質。描くのが追いつかない端末で下げる。この端末に残す */
export type GraphicsLevel = 'HIGH' | 'MIDDLE' | 'LOW';

export interface GraphicsSpec {
  label: string;
  note: string;
  /** 画面の1点を、縦横それぞれ最大何個の画素で描くか */
  maxPixelRatio: number;
  /** 観客を描く割合。1人ずつ描くので、試合の描画でいちばん重い */
  crowd: number;
  /** 1秒に描く回数の上限（0＝端末に任せる） */
  maxFps: number;
}

export const GRAPHICS: Readonly<Record<GraphicsLevel, GraphicsSpec>> = {
  HIGH: { label: 'きれい', note: 'いちばん細かく描く', maxPixelRatio: Infinity, crowd: 1, maxFps: 0 },
  MIDDLE: { label: 'ふつう', note: '少し粗く、観客を7割に', maxPixelRatio: 1.5, crowd: 0.7, maxFps: 0 },
  LOW: { label: '軽い', note: '粗く、観客を4割に。動きは1秒30コマ', maxPixelRatio: 1, crowd: 0.4, maxFps: 30 },
};
export const GRAPHICS_LEVELS = Object.keys(GRAPHICS) as GraphicsLevel[];
/** 画質が変わったことを、動いている3Dへ知らせる */
export const GRAPHICS_EVENT = 'kokosim5:graphics';

const KEY = 'kokosim5.graphics.v1';
export const parseGraphics = (text: string | null): GraphicsLevel => GRAPHICS_LEVELS.find((l) => l === text) ?? 'HIGH';

let level: GraphicsLevel = 'HIGH';
try {
  level = parseGraphics(localStorage.getItem(KEY));
} catch {
  // 保存を読めない環境では、いちばんきれいに描く
}
export const graphicsLevel = (): GraphicsLevel => level;
export const graphics = (): GraphicsSpec => GRAPHICS[level];

export function setGraphicsLevel(next: GraphicsLevel): void {
  level = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // 保存できない環境では、その場の設定だけ使う
  }
  window.dispatchEvent(new Event(GRAPHICS_EVENT));
}
