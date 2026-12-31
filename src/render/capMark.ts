import * as THREE from 'three';
import { linesOf, type UniformPattern } from '../core/uniformLines';
import { paintMark } from './kitMark';

/**
 * 帽子・ヘルメットの正面のマーク（代表のユニフォームだけ）。createCelCrownGeometry の前の面に沿わせて貼る。
 * r と height は、その帽子の丸い部分と同じ値を渡す
 */
export interface CapMark {
  mesh(): THREE.Mesh;
  set(pattern: UniformPattern): void;
  dispose(): void;
}

function markGeometry(r: number, height: number): THREE.BufferGeometry {
  const [cols, rows, half, low, high] = [10, 10, 0.4, 0.14, 0.84];
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= rows; j++) {
    const t = low + ((high - low) * j) / rows;
    const k = Math.pow(Math.cos(Math.asin(t)), 0.62);
    for (let i = 0; i <= cols; i++) {
      const a = -half + (half * 2 * i) / cols;
      pos.push(Math.sin(a) * (0.95 * r * k + 0.0025), height * t, Math.cos(a) * (1.06 * r * Math.pow(k, 0.86) + 0.0025));
      uv.push(i / cols, j / rows);
      if (i < cols && j < rows) {
        const n = j * (cols + 1) + i;
        idx.push(n, n + 1, n + cols + 1, n + 1, n + cols + 2, n + cols + 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function markTexture(text: string, color: string, rim: string, flip: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.translate(64, 66);
  if (flip) ctx.scale(-1, 1);
  paintMark(ctx, text, color, rim, 108);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createCapMark(r: number, height: number): CapMark {
  const geo = markGeometry(r, height);
  const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, visible: false });
  let faces: [normal: THREE.Texture, flipped: THREE.Texture] | null = null;
  let shown = '';
  const drop = () => {
    faces?.forEach((t) => t.dispose());
    faces = null;
  };
  return {
    mesh() {
      const mesh = new THREE.Mesh(geo, mat);
      // 左右を裏返して使う選手では、文字が裏返らないように逆向きの絵を貼る
      mesh.onBeforeRender = () => {
        if (faces) mat.map = faces[mesh.matrixWorld.determinant() < 0 ? 1 : 0];
      };
      return mesh;
    },
    set(pattern) {
      const kit = linesOf(pattern).kit;
      const key = kit ? `${kit.cap}${kit.capColor}${kit.capRim}` : '';
      if (key === shown) return;
      shown = key;
      drop();
      if (kit) {
        faces = [markTexture(kit.cap, kit.capColor, kit.capRim, false), markTexture(kit.cap, kit.capColor, kit.capRim, true)];
        mat.map = faces[0];
        mat.needsUpdate = true;
      }
      mat.visible = !!kit;
    },
    dispose() {
      drop();
      geo.dispose();
      mat.dispose();
    },
  };
}
