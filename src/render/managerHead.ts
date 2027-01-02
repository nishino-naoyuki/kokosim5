import * as THREE from 'three';
import type { ManagerParts } from '../core/manager';
import { MANAGER_JAWS } from '../data/headShapes';
import {
  clothSampling, createAnimeCelMaterial, createCelEarsGeometry, createCelHeadGeometry, createCelMesh, createEarMaterial, createHeadMesh, drawSpreadHead, headShapeOf, PLAYER_FACE, shapeCelHead,
} from './celStyle';
import { faceReliefOf, paintReliefShade } from './faceRelief';
import { projectFront } from './headProjection';
import { paintCanvas } from './lightTexture';
import { drawManagerLayer, loadManagerSheets, MANAGER_HAIRS, MANAGER_SKINS, managerHeadMetrics, type ManagerMood } from './managerPortrait';

/**
 * マネージャーの3Dの頭。画面の立ち絵と同じ部品を使う。
 * 目鼻は頭の形に沿って、前髪と後ろ髪は頭を前後から包む2枚の丸い面に、どちらも正面から映す。だから正面からは立ち絵と同じに見える。
 */
export interface ManagerHead {
  group: THREE.Group;
  skin: string;
  dispose: () => void;
}

/** 髪の面に映す範囲（立ち絵の座標）。中心からの横幅と、あご先から下の長さ */
const HAIR_X = 360;
const HAIR_BELOW = 420;
const HAIR_ABOVE = 170;
const HAIR_PX = 0.8;

/** face は頭の大きさ、mood は表情 */
export function createManagerHead(p: ManagerParts, r: number, mood: ManagerMood = 'NORMAL'): ManagerHead {
  const group = new THREE.Group();
  const m = managerHeadMetrics(p);
  const skin = MANAGER_SKINS[p.skin];
  const hair = MANAGER_HAIRS[p.hairColor];
  // 男子の選手と同じ凹凸では、鼻とほおの影がきつい。高さをおさえて、やわらかい顔にする
  const rough = faceReliefOf(MANAGER_JAWS[p.outline], 0.5, 0);
  const soft = { ...rough, bumps: rough.bumps.map((b) => ({ ...b, a: b.a * (b.cast ? 0.38 : 0.55), form: b.form * 0.5 })) };
  const shape = { ...headShapeOf(MANAGER_JAWS[p.outline], m.half / m.toChin, soft), crown: 1.34 };
  const perUnit = m.toChin / shape.chin;
  const trash: { dispose: () => void }[] = [];
  const keep = <T extends { dispose: () => void }>(o: T): T => { trash.push(o); return o; };

  const skinMat = keep(createAnimeCelMaterial({ color: skin, skin: true }));
  const faceTex = keep(clothSampling(new THREE.CanvasTexture(paintCanvas(512, 512, (c) => drawSpreadHead(c, 1, 'FOCUS', 0, { skin, hair })))));
  const headGeo = keep(createCelHeadGeometry(r, 32, 26));
  shapeCelHead(headGeo, shape);
  group.add(createHeadMesh(headGeo, keep(createAnimeCelMaterial({ map: faceTex, ...PLAYER_FACE, shadeAt: -0.28, brim: false }))));
  group.add(createCelMesh(keep(createCelEarsGeometry(r)), keep(createEarMaterial(skinMat))));
  // 前後の2枚の面の間をうめる、立体の髪。横のつなぎ目の所だけ、面より外へ出して覆う
  const capTex = keep(clothSampling(new THREE.CanvasTexture(paintCanvas(512, 256, (c) => paintStrands(c, hair)))));
  group.add(createCelMesh(keep(hairCap(r, (m.hairHalf / perUnit) * 1.02, shape.eyeY, (m.eyeLine - m.crown) / perUnit + 0.12, p.accessory ? 0.13 : 0.27)), keep(createAnimeCelMaterial({ map: capTex }))));

  const top = m.crown - HAIR_ABOVE;
  const bottom = m.eyeLine + m.toChin + HAIR_BELOW;
  const shells = ([1, -1] as const).map((side) => {
    const geo = keep(hairShell(side, r, perUnit, shape.eyeY, m, top, bottom));
    const mat = keep(createAnimeCelMaterial({ shadeAt: -3, cutout: true }));
    mat.side = THREE.DoubleSide;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false;
    group.add(mesh);
    if (side < 0) {
      // 背中へ垂れた髪の、内側の層。横から見た厚みになる
      const inner = new THREE.Mesh(geo, mat);
      inner.scale.set(0.94, 1, 0.74);
      mesh.add(inner);
    }
    return { mesh, mat, side };
  });

  let gone = false;
  void loadManagerSheets(p, 'SUMMER').then((sheets) => {
    if (gone) return;
    const face = paintCanvas(512, 512, (c) => {
      drawSpreadHead(c, 1, 'FOCUS', 0, { skin, hair });
      projectFront(c, shape, { size: 512, cx: 256, eyeLine: 230, toChin: 190, top: 20, hair: false }, (ctx) => {
        ctx.translate(256, 230);
        ctx.scale(190 / m.toChin, 190 / m.toChin);
        ctx.translate(0, -m.eyeLine);
        paintReliefShade(ctx, shape.relief, { cx: 0, eyeLine: m.eyeLine, toChin: m.toChin }, skin);
        drawManagerLayer(ctx, sheets, p, 'FEATURES', mood);
      });
    });
    faceTex.image = face;
    faceTex.needsUpdate = true;
    for (const { mesh, mat, side } of shells) {
      const tex = keep(clothSampling(new THREE.CanvasTexture(paintCanvas(Math.round(HAIR_X * 2 * HAIR_PX), Math.round((bottom - top) * HAIR_PX), (c) => {
        c.imageSmoothingQuality = 'high';
        c.scale(HAIR_PX, HAIR_PX);
        c.translate(HAIR_X, -top);
        drawManagerLayer(c, sheets, p, side > 0 ? 'FRONT' : 'BACK', mood);
      }))));
      mat.uniforms.uMap.value = tex;
      mat.uniforms.uUseMap.value = 1;
      mesh.visible = true;
    }
  }).catch(() => { /* 読み込めないときは、目鼻のない頭のまま */ });

  return {
    group, skin,
    dispose() {
      gone = true;
      for (const t of trash) t.dispose();
    },
  };
}

/** 毛の流れ。つむじから下へ向かう、濃い筋と明るい筋 */
function paintStrands(c: CanvasRenderingContext2D, hair: string): void {
  const [W, H] = [c.canvas.width, c.canvas.height];
  c.fillStyle = hair;
  c.fillRect(0, 0, W, H);
  for (let i = 0; i < 64; i++) {
    const x = ((i * 0.618) % 1) * W;
    const from = H * (0.1 + 0.35 * ((i * 0.37) % 1));
    const to = from + H * (0.3 + 0.35 * ((i * 0.73) % 1));
    const w = 1.5 + 3 * ((i * 0.29) % 1);
    c.fillStyle = i % 3 ? 'rgba(12,8,14,.34)' : 'rgba(255,236,214,.16)';
    c.beginPath();
    c.moveTo(x, from);
    c.quadraticCurveTo(x + w, (from + to) / 2, x, to);
    c.quadraticCurveTo(x - w, (from + to) / 2, x, from);
    c.fill();
  }
}

/** cover は、横のつなぎ目を覆う幅（前後の長さ）。
 * 頭を包む立体の髪。耳の上から、えり足まで。顔の前は開けておく */
function hairCap(r: number, rx: number, eyeY: number, height: number, cover: number): THREE.BufferGeometry {
  const [cols, rows] = [56, 22];
  const [pos, uv, idx]: number[][] = [[], [], []];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const yaw = (i / cols) * Math.PI * 2 - Math.PI;
    const back = Math.max(0, Math.min(1, (Math.abs(yaw) - 1.5) / 0.5));
    const low = back * back * (3 - 2 * back);
    // 前は髪の生えぎわの上、横は耳の上、後ろはえり足まで
    const open = Math.max(0, Math.min(1, (1.35 - Math.abs(yaw)) / 0.5));
    const end = Math.PI * (0.43 + 0.3 * low - 0.24 * open * open * (3 - 2 * open));
    const polar = (j / rows) * end;
    const [sp, cp] = [Math.sin(polar), Math.cos(polar)];
    const z = Math.cos(yaw) * sp;
    const seam = Math.exp(-((z / cover) ** 6));
    const k = 0.93 + 0.11 * seam;
    // 上は、髪の面（hairShell）と同じふくらみ方
    const tall = cp > 0 ? height * cp ** -0.2 : 1.05;
    pos.push(Math.sin(yaw) * sp * rx * k * r, (eyeY + cp * tall * (0.955 + 0.07 * seam)) * r, z * (z > 0 ? 1.07 : 1.16) * k * r);
    uv.push(i / cols, 1 - j / rows);
    if (i < cols && j < rows) {
      const q = j * (cols + 1) + i;
      idx.push(q, q + cols + 1, q + 1, q + 1, q + cols + 1, q + cols + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** 頭を前（side=1）か後ろから包む面。u・v は、立ち絵の座標にまっすぐ対応する */
function hairShell(side: 1 | -1, r: number, perUnit: number, eyeY: number, m: { eyeLine: number; toChin: number; crown: number; hairHalf: number }, top: number, bottom: number): THREE.BufferGeometry {
  const [cols, rows] = [36, 36];
  const geo = new THREE.PlaneGeometry(1, 1, cols, rows);
  const [p, uv] = [geo.getAttribute('position'), geo.getAttribute('uv')];
  const rx = (m.hairHalf / perUnit) * 1.02;
  const height = (m.eyeLine - m.crown) / perUnit + 0.12;
  for (let i = 0; i < p.count; i++) {
    const x = ((uv.getX(i) - 0.5) * 2 * HAIR_X) / perUnit;
    const up = (m.eyeLine - (top + (1 - uv.getY(i)) * (bottom - top))) / perUnit;
    const round = Math.sqrt(Math.max(0, 1 - (x / rx) ** 2 - Math.max(0, up / height) ** 2.5));
    /** 0 … 顔の横、1 … あごより下 */
    const low = Math.max(0, Math.min(1, (-up * perUnit - m.toChin * 0.75) / (m.toChin * 0.6)));
    const drop = low * low * (3 - 2 * low);
    // 下へ垂れた髪は、前は胸の上、後ろは背中に沿わせる
    const hang = side > 0 ? 1.02 : Math.sqrt(Math.max(0, 1 - (x / (rx * 1.7)) ** 2));
    const z = side > 0 ? 1.07 * round + (hang - 1.07 * round) * drop : -(1.16 * round + (hang - 1.16 * round) * drop);
    p.setXYZ(i, x * r, (eyeY + up) * r, z * r);
  }
  geo.computeVertexNormals();
  return geo;
}
