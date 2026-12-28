import { CPU_CANVAS } from './cpuCanvas';
import * as THREE from 'three';
import { fenceDistance, fenceHeightAt, type StadiumSpec } from './stadium';
import { fenceLookOf, outFrontY, type FenceLook } from './stadiumFence';
import { getStadiumLook } from './stadiumLook';

/** 外野フェンスのラバーの上の金網・支柱・上端のカバーと、内野の金網の材料 */

const css = (c: number, k = 1) => [16, 8, 0].map((b) => Math.round(((c >> b) & 255) * k)).join(', ');

/** 金網の絵。支柱と同じ色の細い針金。faint は、後ろの物をさえぎらない細い網 */
export function wireMaterial(color: number, mesh: FenceLook['mesh'], faint = false): THREE.MeshBasicMaterial {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d', CPU_CANVAS)!;
  // 遠くで針金が溶けても、うすい幕として見えるようにする
  if (!faint) {
    ctx.fillStyle = `rgba(${css(color, 0.7)}, 0.13)`;
    ctx.fillRect(0, 0, 256, 256);
  }
  ctx.strokeStyle = `rgba(${css(color, 0.75)}, ${faint ? 0.16 : 0.7})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  if (mesh === 'RECT') {
    for (let x = 0; x <= 256; x += 32) { ctx.moveTo(x, 0); ctx.lineTo(x, 256); }
    for (let y = 0; y <= 256; y += 64) { ctx.moveTo(0, y); ctx.lineTo(256, y); }
  } else for (let i = -8; i <= 16; i++) for (const dir of [1, -1]) {
    ctx.moveTo(i * 32, 0);
    ctx.lineTo(i * 32 + dir * 256, 256);
  }
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false });
}

/** 金網の絵1枚ぶんの大きさ m（本物の目は約5cm。遠くでも網と分かるよう、少し粗くする） */
export const WIRE_TILE_M = 0.6;

const SEG = 128;

/** 外野に沿った帯。高さは方角ごと、off は壁の線から外への距離 */
function strip(spec: StadiumSpec, from: number, to: number, y0: (phi: number) => number, y1: (phi: number) => number, off: number): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  let [run, px, pz] = [0, 0, 0];
  for (let i = 0; i <= SEG; i++) {
    const phi = from + ((to - from) * i) / SEG;
    const at = Math.max(-Math.PI / 4, Math.min(Math.PI / 4, phi));
    const r = fenceDistance(spec, at) + off;
    const [x, z] = [r * Math.sin(phi), -r * Math.cos(phi)];
    if (i) run += Math.hypot(x - px, z - pz);
    [px, pz] = [x, z];
    const [a, b] = [y0(at), y1(at)];
    pos.push(x, a, z, x, b, z);
    uv.push(run / WIRE_TILE_M, a / WIRE_TILE_M, run / WIRE_TILE_M, b / WIRE_TILE_M);
    if (i < SEG) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** 上端のカバーの太さ m */
const CAP_M = 0.12;

/** 黒い映像装置の絵。縦の継ぎ目と、うすい光の筋 */
function visionTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d', CPU_CANVAS)!;
  ctx.fillStyle = '#1b1f25';
  ctx.fillRect(0, 0, 128, 64);
  for (const [x, w, col] of [[14, 20, '#20252c'], [70, 30, '#22272f'], [106, 10, '#1f242a']] as const) {
    ctx.fillStyle = col;
    ctx.fillRect(x, 0, w, 64);
  }
  ctx.fillStyle = '#0d0f12';
  ctx.fillRect(0, 0, 2, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/** フェンスの上部の黒い映像装置。ない球場では null */
export function buildFenceVision(spec: StadiumSpec): THREE.Group | null {
  const v = fenceLookOf(spec)?.vision;
  if (!v) return null;
  const g = new THREE.Group();
  g.name = 'fenceVision';
  const screen = new THREE.MeshBasicMaterial({ map: visionTexture(), side: THREE.DoubleSide });
  const frame = new THREE.MeshBasicMaterial({ color: 0x0c0e11, side: THREE.DoubleSide });
  const top = (phi: number) => fenceHeightAt(spec, phi);
  const rad = Math.PI / 180;
  for (const [from, to] of [[-v.end, -v.gap], [v.gap, v.end]]) {
    // 壁の面のすぐ手前に、画面と、下の縁
    const face = new THREE.Mesh(strip(spec, from * rad, to * rad, () => v.y, top, -0.06), screen);
    face.name = 'screen';
    g.add(face, new THREE.Mesh(strip(spec, from * rad, to * rad, () => v.y - 0.04, () => v.y + 0.12, -0.08), frame));
  }
  return g;
}

/** 得点板と、打者の正面の壁が立つ方角の範囲（ラジアン）。重なる物は1つにまとめる */
export function boardSpans(spec: StadiumSpec): [number, number][] {
  const look = getStadiumLook(spec);
  if (!look || look.board.twin) return [];
  const { board, screen } = look;
  const items: [number, number][] = [[board.deg ?? 0, Math.max(board.width, board.foot?.w ?? 0)]];
  if (screen) items.push([screen.deg, screen.w]);
  const spans = items.map(([deg, w]): [number, number] => {
    const phi = (deg * Math.PI) / 180;
    const half = Math.atan((w / 2 + 1.5) / fenceDistance(spec, phi));
    return [phi - half, phi + half];
  }).sort((a, b) => a[0] - b[0]);
  return spans.reduce<[number, number][]>((all, s) => {
    const last = all[all.length - 1];
    if (last && s[0] <= last[1] + 0.03) last[1] = Math.max(last[1], s[1]);
    else all.push([...s]);
    return all;
  }, []);
}

/** ラバーの上の金網。金網のない球場では null */
export function buildOutfieldNet(spec: StadiumSpec, from: number, to: number, rail: number): THREE.Group | null {
  const solid = spec.fenceSolid;
  const look = fenceLookOf(spec);
  if (!solid || !look) return null;
  const g = new THREE.Group();
  g.name = 'outfieldNet';
  const top = (phi: number) => Math.max(solid, fenceHeightAt(spec, phi));
  const flat = (color: number) => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, name: string) => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    g.add(m);
  };
  // 得点板の前だけは、板が見えるよう、支柱を立てず細い網にする
  const spans = boardSpans(spec).map(([a, b]): [number, number] => [Math.max(from, a), Math.min(to, b)]).filter(([a, b]) => b > a);
  const wire = wireMaterial(look.steel, look.mesh);
  let at0 = from;
  for (const [a, b] of [...spans, [to, to]]) {
    if (a > at0) add(strip(spec, at0, a, () => solid, top, 0), wire, 'wire');
    at0 = b;
  }
  if (spans.length) {
    const faint = wireMaterial(look.steel, look.mesh, true);
    for (const [a, b] of spans) add(strip(spec, a, b, () => solid, top, 0), faint, 'wireFaint');
  }
  // 上端のカバー（上面と前後の面）。上の縁が、本塁打かどうかの境目
  const cap = flat(look.cap ?? rail);
  add(strip(spec, from, to, (p) => top(p) - CAP_M, top, -0.05), cap, 'cap');
  add(strip(spec, from, to, (p) => top(p) - CAP_M, top, 0.07), cap, 'cap');
  // ラバーの上端と、客席の前の壁とのすき間をふさぐ
  add(strip(spec, from, to, () => 0, () => outFrontY(spec), 0.33), flat(0x6f7880), 'back');

  const len = [0];
  const pts: [number, number, number][] = [];
  for (let i = 0; i <= 400; i++) {
    const phi = from + ((to - from) * i) / 400;
    const at = Math.max(-Math.PI / 4, Math.min(Math.PI / 4, phi));
    const r = fenceDistance(spec, at) + 0.06;
    pts.push([r * Math.sin(phi), -r * Math.cos(phi), top(at)]);
    if (i) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  const n = Math.round(len[400] / look.step);
  const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 6), new THREE.MeshLambertMaterial({ color: look.steel }), n + 1);
  posts.name = 'posts';
  const m = new THREE.Matrix4();
  let count = 0;
  for (let i = 0, k = 0; i <= n; i++) {
    while (k < 400 && len[k] < (len[400] * i) / n - 1e-6) k++;
    const [x, z, h] = pts[k];
    const phi = Math.atan2(x, -z);
    if (spans.some(([a, b]) => phi > a && phi < b)) continue;
    posts.setMatrixAt(count++, m.makeScale(1, h, 1).setPosition(x, h / 2, z));
  }
  posts.count = count;
  g.add(posts);
  return g;
}
