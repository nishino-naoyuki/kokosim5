/**
 * 記事に載せる「試合の写真」。試合に出る3Dの選手に、本人の顔・ユニフォーム・フォームを付けて、投球・打撃・守備の瞬間を撮る。
 * 画面は文字列で組み立てるので、先に空の画像を置き、撮れた写真をあとから入れる。一度撮った写真は覚えておく。
 */
import * as THREE from 'three';
import type { Player, UniformDesign } from '../core/types';
import { loadFaceSheets } from '../render/facePortrait';
import { createFielderAssetPool, type FielderMotionParams } from '../render/fielderRig';
import { create3DBatterRig, create3DPitcherRig, type PlayerStyleOptions } from '../render/matchPlayers';
import { currentBattingForm, pitchingFormOf } from '../render/playerForms';
import { playerStyle } from '../render/uniformStyle';

/** PITCH 投げる瞬間、RAISE 足を上げた所、SWING 打つ瞬間、FINISH 振り抜き、ほかは守備 */
export type Shot = 'PITCH' | 'RAISE' | 'SWING' | 'FINISH' | 'GROUND' | 'THROW' | 'DIVE' | 'RUN';
type Subject = Pick<Player, 'id' | 'faceSeed' | 'position' | 'personality' | 'throws' | 'bats' | 'forms'>;
interface Job { key: string; p: Subject; u: UniformDesign; shot: Shot; place: Place }

/** 撮る角度。yaw は体の向きから見た角度（度）、h はカメラの高さ、at は狙う高さ、d は距離 */
const CAMERA: Record<Shot, { yaw: number; h: number; at: number; d: number }> = {
  PITCH: { yaw: 26, h: 1.1, at: 0.94, d: 4.5 }, RAISE: { yaw: -48, h: 1.1, at: 1, d: 4.7 },
  SWING: { yaw: 84, h: 1.15, at: 0.95, d: 4.7 }, FINISH: { yaw: 130, h: 1.1, at: 0.98, d: 4.7 },
  GROUND: { yaw: 24, h: 0.8, at: 0.56, d: 3.6 }, THROW: { yaw: 26, h: 1.15, at: 0.98, d: 4.7 },
  DIVE: { yaw: 58, h: 0.6, at: 0.42, d: 4.3 }, RUN: { yaw: 30, h: 1.1, at: 0.95, d: 4.6 },
};
const FIELD: Partial<Record<Shot, FielderMotionParams>> = {
  GROUND: { mode: 'CATCH_GROUND' }, THROW: { mode: 'THROW', throwProgress: 0.42, hasBall: true }, DIVE: { mode: 'DIVE', actionP: 0.32 }, RUN: { mode: 'SPRINT', speedMps: 7.2, cycleRad: 1.2 },
};
/** 後ろに写す球場。写真の中の [左, 上, 幅]（割合）。もとの写真にいる選手が入らない所を使う */
export type Place = 'mound' | 'spring';
const CROP: Record<Place, readonly [number, number, number]> = { mound: [0, 0.24, 0.6], spring: [0.21, 0.31, 0.42] };
/** レギュラーの背番号 */
const NUMBER: Record<Player['position'], number> = { P: 1, C: 2, '1B': 3, '2B': 4, '3B': 5, SS: 6, LF: 7, CF: 8, RF: 9, DH: 10 };
const [W, H] = [720, 480];
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const KEPT = 40;
const done = new Map<string, string>();
const waiting = new Map<string, Job>();
let busy = false;

/** 1枚分の置き場所。place は後ろに写す球場の写真 */
export function actionPhoto(p: Subject, u: UniformDesign, shot: Shot, place: Place, alt: string): string {
  const key = [p.id, p.faceSeed, shot, place, JSON.stringify(u)].join('|');
  const id = `ph${hash(key)}`;
  if (!done.has(id)) {
    waiting.set(id, { key: id, p, u, shot, place });
    if (!busy) {
      busy = true;
      // 先に記事を画面へ出してから、撮り始める
      setTimeout(() => void work().catch((e) => {
        // 描画の道具が使えない端末では、写真の枠ごと隠す
        console.error(e);
        waiting.clear();
        for (const el of document.querySelectorAll('img[data-photo]:not(.ok)')) el.closest('figure')?.classList.add('none');
      }).finally(() => { busy = false; }), 60);
    }
  }
  return `<img class="gd-shot${done.has(id) ? ' ok' : ''}" alt="${alt}" width="${W}" height="${H}" data-photo="${id}" src="${done.get(id) ?? BLANK}">`;
}
const hash = (s: string): string => {
  let h = 5381;
  let k = 52711;
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h, 33) ^ s.charCodeAt(i);
    k = Math.imul(k, 31) + s.charCodeAt(i);
  }
  return `${(h >>> 0).toString(36)}${(k >>> 0).toString(36)}`;
};
const pause = (ms = 0) => new Promise((r) => setTimeout(r, ms));

const places = new Map<string, Promise<HTMLImageElement | null>>();
const placeImage = (url: string): Promise<HTMLImageElement | null> => {
  let job = places.get(url);
  if (!job) places.set(url, (job = new Promise((ok) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => ok(null);
    img.src = url;
  })));
  return job;
};

/** 待っている写真を全部撮る。撮り終えたら、描画の道具を片付ける（試合の画面の分を空けておくため） */
async function work(): Promise<void> {
  await loadFaceSheets().catch(() => undefined);
  const gl = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  gl.setPixelRatio(1);
  gl.setSize(W, H, false);
  try {
    for (let job = waiting.values().next().value; job; job = waiting.values().next().value) {
      waiting.delete(job.key);
      // 画面を閉じたあとの分は、撮らない
      if (!document.querySelector(`img[data-photo="${job.key}"]`)) continue;
      const url = await take(gl, job);
      if (done.size >= KEPT) done.delete(done.keys().next().value!);
      done.set(job.key, url);
      for (const el of document.querySelectorAll<HTMLImageElement>(`img[data-photo="${job.key}"]`)) {
        el.src = url;
        el.classList.add('ok');
      }
      await pause(16);
    }
  } finally {
    gl.dispose();
    gl.forceContextLoss();
  }
}

async function take(gl: THREE.WebGLRenderer, { p, u, shot, place }: Job): Promise<string> {
  const style: PlayerStyleOptions = { ...playerStyle(u), face: p, jerseyNumber: NUMBER[p.position], throws: p.throws === 'L' ? 'L' : 'R' };
  const scene = new THREE.Scene();
  scene.add(new THREE.DirectionalLight(0xfff7e8, 2.5), new THREE.HemisphereLight(0x90caf9, 0x4a3f36, 1.25));
  const cam = new THREE.PerspectiveCamera(24, W / H, 0.1, 60);
  const c = CAMERA[shot];
  let side = 1;
  let flip = false;
  let group: THREE.Group;
  let center: THREE.Object3D | null = null;
  let end: () => void;
  let pose: () => void;
  if (shot === 'PITCH' || shot === 'RAISE') {
    const rig = create3DPitcherRig(style);
    const left = p.throws === 'L';
    rig.setThrows(left ? 'L' : 'R');
    rig.setPitchingForm(pitchingFormOf(p));
    pose = () => rig.setPhase(shot === 'PITCH' ? 0.645 : 0.25);
    [group, center, end, side] = [rig.group, rig.rigBones?.pelvisBone ?? null, () => rig.dispose(), left ? -1 : 1];
  } else if (shot === 'SWING' || shot === 'FINISH') {
    const rig = create3DBatterRig(style);
    // 両打ちは、右投手を相手に左で打つ
    const left = p.bats !== 'R';
    rig.setHandedness(left ? 'L' : 'R');
    rig.setBattingForm(currentBattingForm(p));
    pose = () => rig.setPhase((shot === 'SWING' ? 76 : 90) / 95);
    [group, end, side] = [rig.group, () => rig.dispose(), left ? -1 : 1];
  } else {
    const pool = createFielderAssetPool(style);
    const rig = pool.createFielder(p.position === 'P' ? 'SS' : p.position, undefined, p);
    pose = () => { for (let i = 0; i < 40; i++) rig.setMotion({ dtSec: 0.05, ...FIELD[shot]! }); };
    // 野手の3Dは右投げの形なので、左投げは写真を裏返す
    [group, center, end, flip] = [rig.group, rig.bones.pelvisBone, () => pool.dispose(), p.throws === 'L'];
  }
  try {
    scene.add(group);
    // 顔の絵は、部品を読み終えてから描き込まれる
    await pause(30);
    pose();
    // 試合の演出用の、バットの残像は写さない
    group.traverse((o) => { if ((o as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>).material?.uniforms?.uOpacity) o.visible = false; });
    group.updateMatrixWorld(true);
    const at = center ? center.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3();
    const yaw = THREE.MathUtils.degToRad(c.yaw) * side;
    cam.position.set(at.x + Math.sin(yaw) * c.d, c.h, at.z + Math.cos(yaw) * c.d);
    cam.lookAt(at.x, c.at, at.z);
    gl.setClearColor(0, 0);
    gl.render(scene, cam);
    return await develop(gl.domElement, place, flip);
  } finally {
    end();
  }
}

/** 球場の写真を遠くにぼかして置き、その前に選手を重ねる */
async function develop(man: HTMLCanvasElement, place: Place, flip: boolean): Promise<string> {
  const out = document.createElement('canvas');
  [out.width, out.height] = [W, H];
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  const back = await placeImage(`/guide/koshien-${place}.webp`);
  if (back) {
    // 小さく描いてから引きのばすと、望遠で撮ったようにぼける
    const small = document.createElement('canvas');
    [small.width, small.height] = [90, 60];
    const s = small.getContext('2d')!;
    s.imageSmoothingQuality = 'high';
    const [x, y, w] = CROP[place];
    s.drawImage(back, back.width * x, back.height * y, back.width * w, back.width * w * (H / W), 0, 0, 90, 60);
    ctx.drawImage(small, 0, 0, W, H);
  } else {
    ctx.fillStyle = '#5d7f94';
    ctx.fillRect(0, 0, W, H);
  }
  if (flip) {
    ctx.translate(W, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(man, 0, 0);
  return out.toDataURL('image/webp', 0.88);
}
