import { managerAt, managerOf, managerPartsFromSeed, type Manager } from '../core/manager';
import { game } from '../game/state';
import { composeManager, loadManagerSheets, MANAGER_H, MANAGER_W, type ManagerMood, type ManagerOutfit } from '../render/managerPortrait';

/**
 * 画面に出すマネージャーの絵。先に空の画像（同じ人の絵があればそれ）を置き、描き終えた絵をあとから入れる。
 * 'UPPER' は頭から腰まで、'FACE' は丸い枠に入れる顔。
 */
export type ManagerCrop = 'UPPER' | 'FACE';
/** 切り取る範囲 [左, 上, 幅, 高さ] と、保存する幅 */
const CROPS: Record<ManagerCrop, readonly [number, number, number, number, number]> = {
  UPPER: [0, 0, MANAGER_W, MANAGER_H, MANAGER_W],
  FACE: [103, 58, 460, 460, 220],
};
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const CACHE_MAX = 40;
const done = new Map<string, string>();
/** 表情を替えるときに、描き終えるまで出しておく絵 */
const last = new Map<ManagerCrop, { who: string; url: string }>();
const running = new Set<string>();

/** 今のマネージャー */
export const currentManager = (): Manager => managerOf(game());
/** 1つ前の代のマネージャー。初代の間は null */
export function formerManager(): Manager | null {
  const { generation } = currentManager();
  return generation ? managerAt(game(), generation - 1, 3) : null;
}
export const managerTitle = (m = currentManager()): string => `マネージャー ${m.name.family} ${m.name.given}（${m.grade}年）`;

/** 制服は6月と10月に衣替えする */
export const uniformOf = (month: number): ManagerOutfit => (month >= 6 && month <= 9 ? 'SUMMER' : 'WINTER');

async function draw(key: string, seed: string, outfit: ManagerOutfit, mood: ManagerMood, crop: ManagerCrop): Promise<void> {
  if (running.has(key)) return;
  running.add(key);
  try {
    const parts = managerPartsFromSeed(seed);
    const image = composeManager(await loadManagerSheets(parts, outfit), parts, { outfit, mood });
    const [x, y, w, h, width] = CROPS[crop];
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = Math.round((width * h) / w);
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, x, y, w, h, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL('image/webp', 0.92);
    if (done.size >= CACHE_MAX) done.delete(done.keys().next().value!);
    done.set(key, url);
    last.set(crop, { who: seed, url });
    for (const el of document.querySelectorAll<HTMLImageElement>(`img[data-manager="${CSS.escape(key)}"]`)) el.src = url;
  } catch (e) {
    console.error(e);
  } finally {
    running.delete(key);
  }
}

export function managerImg(outfit: ManagerOutfit, mood: ManagerMood = 'NORMAL', crop: ManagerCrop = 'UPPER'): string {
  const m = currentManager();
  const key = [m.faceSeed, outfit, mood, crop].join('|');
  const hit = done.get(key);
  if (!hit) queueMicrotask(() => void draw(key, m.faceSeed, outfit, mood, crop));
  else last.set(crop, { who: m.faceSeed, url: hit });
  const before = last.get(crop);
  const src = hit ?? (before?.who === m.faceSeed ? before.url : BLANK);
  const attr = key.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  return `<img alt="マネージャー" data-manager="${attr}" src="${src}">`;
}
