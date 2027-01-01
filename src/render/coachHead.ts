import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { CoachParts } from '../core/coach';
import { createAnimeCelMaterial, createCelMesh, drawSpreadHead, headPoint, type HeadShape } from './celStyle';
import { BASE_HAIR, BROW_TONES, drawAge, drawCoachHair, drawMole, faceOf, glassesSpec, HAIR_TONES } from './coachPortrait';
import { drawHeadFeatures, hairTone, headLayout, headShapeFor, loadFaceSheets, SKINS, type HeadDrawing } from './facePortrait';

/**
 * 監督の3Dの頭。顔の絵（coachPortrait.ts）と同じ部品と線を、頭の形に沿って正面から映す。
 * 髪のふくらみは髪型の形に合わせ、眼鏡は絵ではなく、顔の前に立体で掛ける。直した記録は doc/coach_face_3d_log.md。
 */
type Sheets = Awaited<ReturnType<typeof loadFaceSheets>>;

/** 髪型ごとの、帽子を取ったときの髪のてっぺん（絵の座標。0 が頭のてっぺん）と、横の広がり。BASE_HAIR のものは、選手の絵から決まる */
const BULK: Readonly<Record<number, { top: number; side: number }>> = {
  7: { top: -0.2, side: 1.06 }, 8: { top: -0.17, side: 1.06 }, 9: { top: -0.09, side: 1.05 },
  10: { top: 0, side: 1.05 }, 11: { top: 0, side: 1.04 }, 12: { top: 0, side: 1 },
};
/** 後ろ髪の生え際の高さ（頭の絵の縦）。null は髪なし、省くと、てっぺんまで髪 */
const BACK_TOP: Readonly<Record<number, number | null>> = { 10: 128, 11: 172, 12: null };
/** 角刈り */
const FLAT_TOP = 3;
const isBald = (hair: number): boolean => hair >= 10;

export function coachHeadShape(p: CoachParts, bare: boolean): HeadShape {
  const base = headShapeFor(p.outline, bare && BASE_HAIR[p.hair] !== null ? BASE_HAIR[p.hair]! : undefined, p.nose);
  const bulk = BULK[p.hair];
  if (bare && p.hair === FLAT_TOP) return { ...base, hair: { ...base.hair!, box: 1 } };
  if (!bare || !bulk) return base;
  const at = headLayout(faceOf(p));
  const above = (at.chinY - at.toChin - at.crownY) * (1 - bulk.top);
  return { ...base, hair: { half: base.half * bulk.side, crown: base.eyeY + (above * base.chin) / at.toChin, rough: 0 } };
}

const blend = (a: string, b: string, t: number): string => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('')}`;
/** 後ろ髪の毛の流れ。白髪まじりは白い筋、明るい髪は暗い筋 */
const FLOW = ['rgba(190,198,214,.16)', 'rgba(214,190,170,.16)', 'rgba(222,225,230,.28)', 'rgba(222,225,230,.6)', 'rgba(40,43,52,.4)', 'rgba(70,74,86,.4)'];
const GREY = '#c4c8ce';

/** ctx は 512×512 の scale 倍 */
export function drawCoachHead(ctx: CanvasRenderingContext2D, scale: number, p: CoachParts, sheets: Sheets, drawing: HeadDrawing): void {
  const parts = faceOf(p);
  const skin = SKINS[p.skin];
  const tone = HAIR_TONES[p.hairColor];
  const hair = BASE_HAIR[p.hair] === null ? tone : hairTone(sheets, parts, tone);
  drawSpreadHead(ctx, scale, 'FOCUS', 0, { skin, hair, adult: true, flow: FLOW[p.hairColor], low: p.hairColor === 2 ? blend(tone, GREY, 0.55) : undefined, top: BACK_TOP[p.hair] });
  drawHeadFeatures(ctx, sheets, parts, drawing, {
    hairColor: BROW_TONES[p.hairColor], shape: coachHeadShape(p, !!drawing.bare), bald: isBald(p.hair),
    skin(c, at) {
      if (p.beard) {
        // ひげは肌の上にだけ描くので、先に、ほおから下を肌の色でうめる
        const layer = document.createElement('canvas');
        layer.width = layer.height = 512;
        const l = layer.getContext('2d')!;
        l.fillStyle = skin;
        l.fillRect(at.cx - at.w * 0.5, at.noseY - 12 * at.S, at.w, at.chinY - at.noseY + 30 * at.S);
        l.globalCompositeOperation = 'source-over';
        drawAge(l, at, p);
        // 肌の色は捨て、ひげとしわだけを残す
        const img = l.getImageData(0, 0, 512, 512);
        const d = img.data;
        const base = [1, 3, 5].map((i) => parseInt(skin.slice(i, i + 2), 16));
        for (let i = 0; i < d.length; i += 4) if (d[i] === base[0] && d[i + 1] === base[1] && d[i + 2] === base[2]) d[i + 3] = 0;
        l.putImageData(img, 0, 0);
        c.drawImage(layer, 0, 0);
      } else drawAge(c, at, p);
      drawMole(c, at, p.mark);
    },
    hair: (c, at, base) => drawCoachHair(c, at, p, base, true),
  });
}

/** 顔の前に掛ける、立体の眼鏡。原点は頭の中心、r は頭の半径 */
export function createCoachGlasses(p: CoachParts, r: number): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const trash: { dispose: () => void }[] = [];
  const keep = <T extends { dispose: () => void }>(o: T): T => { trash.push(o); return o; };
  const at = headLayout(faceOf(p));
  const shape = coachHeadShape(p, false);
  const spec = glassesSpec(p.glasses);
  const unit = shape.chin / at.toChin;
  const eyeLine = at.chinY - at.toChin;
  const S = at.S;
  // 目の前の、頭の面の奥行き。ほおとまつげに当たらないよう、少し離す
  const front = headPoint(shape, 0.28, Math.acos(-0.017))[2] + 0.1;
  const y0 = shape.eyeY + (eyeLine - at.eyeY - 3 * S) * unit;
  const x0 = (at.gap / 2 + 2 * S) * unit;
  const [hw, hh] = [spec.hw * S * unit, spec.hh * S * unit];
  /** レンズは顔に沿って、外側ほど奥へ引く */
  const depth = (x: number) => front - 0.16 * x * x;
  const v = (x: number, y: number, z = depth(x)) => new THREE.Vector3(x * r, y * r, z * r);
  const mat = keep(createAnimeCelMaterial({ color: spec.color, gloss: true }));
  const thick = Math.max(0.019, spec.thick * S * unit * 0.5);
  const bar = (points: THREE.Vector3[], k = 1, closed = false) => group.add(createCelMesh(keep(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed, 'centripetal'), closed ? 48 : 14, thick * k * r, 7, closed)), mat));
  /** レンズのふち。0〜1で1周 */
  const rim = (t: number): [number, number] => {
    const a = t * Math.PI * 2;
    if (spec.round) return [Math.cos(a) * hw, Math.sin(a) * hh];
    const pow = (c: number) => Math.sign(c) * Math.abs(c) ** 0.42;
    return [pow(Math.cos(a)) * hw, pow(Math.sin(a)) * hh];
  };
  const glass = keep(new THREE.MeshBasicMaterial({ color: p.glasses === 6 ? 0x4a2e18 : 0xe1f0ff, transparent: true, opacity: p.glasses === 6 ? 0.62 : 0.05, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  const shine = keep(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.24, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  const fan = (pts: [number, number][], ahead: number, m: THREE.Material) => {
    const geo = keep(new THREE.BufferGeometry());
    const c = pts.reduce((s, q) => [s[0] + q[0] / pts.length, s[1] + q[1] / pts.length], [0, 0]);
    geo.setFromPoints([v(c[0], c[1], depth(c[0]) + ahead), ...pts.map(([x, y]) => v(x, y, depth(x) + ahead))]);
    geo.setIndex(pts.flatMap((_, i) => [0, i + 1, ((i + 1) % pts.length) + 1]));
    const mesh = new THREE.Mesh(geo, m);
    mesh.renderOrder = 2;
    group.add(mesh);
  };
  for (const s of [-1, 1]) {
    const edge = Array.from({ length: 32 }, (_, i) => rim(i / 32)).map(([x, y]): [number, number] => [s * x0 + x, y0 + y]);
    if (p.glasses === 4) {
      bar(edge.filter((q) => q[1] > y0 + hh * 0.1).sort((a, b) => a[0] - b[0]).map(([x, y]) => v(x, y)));
      bar(edge.map(([x, y]) => v(x, y)), 0.3, true);
    } else bar(edge.map(([x, y]) => v(x, y)), 1, true);
    fan(edge, 0, glass);
    const [gx, w] = [s * x0 - hw * 0.5, hw * 0.13];
    fan([[gx - w * 1.2, y0 + hh * 0.18], [gx, y0 + hh * 0.18], [gx + w * 2.2, y0 + hh * 0.84], [gx + w, y0 + hh * 0.84]], 0.006, shine);
    // つる。耳の上へ掛かる
    const ex = s * (x0 + hw);
    bar([v(ex, y0 + hh * 0.5), v(s * shape.half * 1.0, y0 + hh * 0.56, depth(ex) - 0.16), v(s * shape.half * 1.03, y0 + hh * 0.5, 0.25), v(s * 0.97, y0 + hh * 0.3, -0.12)], 0.85);
  }
  const inner = x0 - hw;
  bar([v(-inner, y0 + hh * 0.35), v(0, y0 + hh * 0.6), v(inner, y0 + hh * 0.35)]);
  return { group, dispose: () => trash.forEach((t) => t.dispose()) };
}

/** 毛先の立つ髪型と、毛の長さ（頭の半径を1とする） */
const TUFTS: Readonly<Record<number, number>> = { 2: 0.13, 4: 0.2, 6: 0.16 };

/** 立てた髪の毛先。頭の丸い線から、束になって飛び出す。毛先の立たない髪型では null */
export function createCoachTufts(p: CoachParts, r: number): { group: THREE.Group; dispose: () => void } | null {
  const long = TUFTS[p.hair];
  if (!long) return null;
  const shape = coachHeadShape(p, true);
  const up = new THREE.Vector3(0, 1, 0);
  const geos: THREE.BufferGeometry[] = [];
  const rows = [[0.14, 5], [0.38, 9], [0.62, 13]];
  rows.forEach(([polar, n], row) => {
    for (let i = 0; i < n; i++) {
      const k = Math.sin(i * 12.9898 + row * 78.233) * 43758.5453;
      const wob = k - Math.floor(k);
      const yaw = ((i + (row % 2) * 0.5 + (wob - 0.5) * 0.5) / n) * Math.PI * 2 - Math.PI;
      // 額の前では、絵の生え際に任せる
      if (polar > 0.5 && Math.abs(yaw) < 1.05) continue;
      const at = new THREE.Vector3(...headPoint(shape, yaw, polar)).multiplyScalar(r);
      const out = at.clone().normalize();
      // 上へ立ち、少し前か横へ流れる
      const dir = out.clone().multiplyScalar(0.7).add(new THREE.Vector3(out.x * 0.7 + 0.3 * (wob - 0.4), 0.35, 0.1)).normalize();
      const h = long * r * (0.75 + 0.5 * wob);
      const cone = new THREE.ConeGeometry(0.17 * r, h * 1.7, 5, 1, true);
      cone.scale(1, 1, 0.6);
      cone.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, dir));
      cone.translate(at.x + dir.x * h * 0.12, at.y + dir.y * h * 0.12, at.z + dir.z * h * 0.12);
      geos.push(cone);
    }
  });
  const geo = mergeGeometries(geos)!;
  geos.forEach((g) => g.dispose());
  const mat = createAnimeCelMaterial({ color: HAIR_TONES[p.hairColor] });
  // 髪の絵の色に合わせる
  void loadFaceSheets().then((sheets) => (mat.uniforms.uColor.value as THREE.Color).set(hairTone(sheets, faceOf(p), HAIR_TONES[p.hairColor]))).catch(() => undefined);
  const group = createCelMesh(geo, mat);
  return { group, dispose: () => { geo.dispose(); mat.dispose(); } };
}
