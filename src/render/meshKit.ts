import { CPU_CANVAS } from './cpuCanvas';
import { paintCanvas, stillTexture } from './lightTexture';
import * as THREE from 'three';

/** 球場名などから決まる乱数（同じ球場はいつ見ても同じ見た目になる） */
export function seeded(text: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

export type P3 = [number, number, number];

/** 色つきの面をためて、最後に1つのメッシュにまとめる（描画回数を増やさないため） */
export class Mesher {
  private pos: number[] = [];
  private col: number[] = [];
  private uv: number[] = [];
  private c = new THREE.Color();

  quad(a: P3, b: P3, c: P3, d: P3, color: number, uv?: [number, number, number, number]) {
    this.pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    this.c.set(color);
    for (let i = 0; i < 6; i++) this.col.push(this.c.r, this.c.g, this.c.b);
    const [u0, v0, u1, v1] = uv ?? [0.1, 0.2, 0.1, 0.2];
    this.uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
  }

  /** p から q への角材 */
  beam(p: P3, q: P3, w: number, color: number) {
    const dir = new THREE.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]).normalize();
    const side = new THREE.Vector3().crossVectors(dir, Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize().multiplyScalar(w / 2);
    const up = new THREE.Vector3().crossVectors(side, dir).normalize().multiplyScalar(w / 2);
    const at = (o: P3, i: number): P3 => {
      const s = i === 0 || i === 3 ? 1 : -1;
      const u = i < 2 ? 1 : -1;
      return [o[0] + side.x * s + up.x * u, o[1] + side.y * s + up.y * u, o[2] + side.z * s + up.z * u];
    };
    for (let i = 0; i < 4; i++) this.quad(at(p, i), at(p, (i + 1) % 4), at(q, (i + 1) % 4), at(q, i), color);
  }

  /** 向き yaw の直方体（center は底面の中心） */
  box(center: P3, w: number, h: number, d: number, yaw: number, color: number, topW = w) {
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    const at = (x: number, y: number, z: number): P3 => [center[0] + x * c + z * s, center[1] + y, center[2] - x * s + z * c];
    const [a, b, t] = [w / 2, d / 2, topW / 2];
    const lo = [at(-a, 0, b), at(a, 0, b), at(a, 0, -b), at(-a, 0, -b)];
    const hi = [at(-t, h, b), at(t, h, b), at(t, h, -b), at(-t, h, -b)];
    for (let i = 0; i < 4; i++) this.quad(lo[i], lo[(i + 1) % 4], hi[(i + 1) % 4], hi[i], color);
    this.quad(hi[0], hi[1], hi[2], hi[3], color);
    this.quad(lo[3], lo[2], lo[1], lo[0], color);
  }

  /** basic＝光を当てない（遠くの景色など） */
  build(map?: THREE.Texture, basic = false): THREE.Mesh {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geo.computeVertexNormals();
    const o = { vertexColors: true, map: map ?? null, side: THREE.DoubleSide };
    return new THREE.Mesh(geo, basic ? new THREE.MeshBasicMaterial(o) : new THREE.MeshLambertMaterial(o));
  }
}

/** live は、あとから描き足す絵（canvas を持ったままにする） */
export function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, live = false): THREE.CanvasTexture {
  const tex = live ? new THREE.CanvasTexture(paintCanvas(w, h, draw)) : stillTexture(w, h, draw);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** 網の模様1枚の大きさ m（網目は約 4cm） */
export const NET_TILE_M = 0.45;

/** 細い糸の網。離れて見ると薄い灰色の膜に見える */
export function meshNetMaterial(rgb = '22, 30, 30', alpha = 0.36): THREE.MeshBasicMaterial {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d', CPU_CANVAS)!;
  ctx.strokeStyle = `rgba(${rgb}, ${alpha})`;
  ctx.lineWidth = 1.7;
  for (let i = -8; i <= 16; i++) {
    for (const dir of [1, -1]) {
      ctx.beginPath();
      ctx.moveTo(i * 32, 0);
      ctx.lineTo(i * 32 + dir * 256, 256);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false });
}
