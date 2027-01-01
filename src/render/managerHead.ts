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
  const shape = { ...headShapeOf(MANAGER_JAWS[p.outline], m.half / m.toChin, faceReliefOf(MANAGER_JAWS[p.outline], 0.62, 0)), crown: 1.34 };
  const perUnit = m.toChin / shape.chin;
  const trash: { dispose: () => void }[] = [];
  const keep = <T extends { dispose: () => void }>(o: T): T => { trash.push(o); return o; };

  const skinMat = keep(createAnimeCelMaterial({ color: skin, skin: true }));
  const faceTex = keep(clothSampling(new THREE.CanvasTexture(paintCanvas(512, 512, (c) => drawSpreadHead(c, 1, 'FOCUS', 0, { skin, hair })))));
  const headGeo = keep(createCelHeadGeometry(r, 32, 26));
  shapeCelHead(headGeo, shape);
  group.add(createHeadMesh(headGeo, keep(createAnimeCelMaterial({ map: faceTex, ...PLAYER_FACE, brim: false }))));
  group.add(createCelMesh(keep(createCelEarsGeometry(r)), keep(createEarMaterial(skinMat))));
  // 髪の面の内側をうめる、頭の後ろ半分
  const skull = keep(createCelHeadGeometry(r * 1.05, 24, 18));
  skull.scale(1, 1.24, 1);
  skull.translate(0, 0.02 * r, -0.2 * r);
  group.add(createCelMesh(skull, keep(createAnimeCelMaterial({ color: hair }))));

  const top = m.crown - HAIR_ABOVE;
  const bottom = m.eyeLine + m.toChin + HAIR_BELOW;
  const shells = ([1, -1] as const).map((side) => {
    const geo = keep(hairShell(side, r, perUnit, shape.eyeY, m, top, bottom));
    const mat = keep(createAnimeCelMaterial({ shadeAt: -3, cutout: true }));
    mat.side = THREE.DoubleSide;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false;
    group.add(mesh);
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
