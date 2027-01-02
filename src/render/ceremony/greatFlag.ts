import * as THREE from 'three';
import { canvasTexture } from '../meshKit';

/** 大優勝旗。竿を両手の間に置くと、布は竿から自分の重みで垂れる */
export interface GreatFlag {
  group: THREE.Group;
  /** base は竿の下の端、dir は竿の向き、side は布が流れる向き（見る人の右）、t は風の時刻 */
  put: (base: THREE.Vector3, dir: THREE.Vector3, side: THREE.Vector3, t: number) => void;
  /** 竿の下の端から d の所 */
  at: (d: number) => THREE.Vector3;
}
export const POLE_M = 2.7;
const [CLOTH_W, CLOTH_H] = [1.5, 1.08];
const [NX, NY] = [18, 12];
const MINCHO = '"Yu Mincho", "Hiragino Mincho ProN", serif';

export function createGreatFlag(title: string, color: string, fringe: string): GreatFlag {
  const group = new THREE.Group();
  const pole = new THREE.Group();
  const part = (geo: THREE.BufferGeometry, c: number, y: number) => {
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: c }));
    m.position.y = y;
    pole.add(m);
  };
  part(new THREE.CylinderGeometry(0.019, 0.019, POLE_M, 12), 0x3a1a14, POLE_M / 2);
  part(new THREE.CylinderGeometry(0.024, 0.024, 0.08, 12), 0xe0b23a, 0.04);
  part(new THREE.CylinderGeometry(0.026, 0.026, 0.05, 12), 0xe0b23a, POLE_M - 0.03);
  const spear = new THREE.ConeGeometry(0.045, 0.2, 4);
  spear.scale(1, 1, 0.35);
  part(spear, 0xf1cb55, POLE_M + 0.1);
  const tex = canvasTexture(1024, 738, (c) => {
    const [W, H] = [1024, 738];
    c.fillStyle = color;
    c.fillRect(0, 0, W, H);
    // 織りのもよう
    c.globalAlpha = 0.1;
    c.fillStyle = '#ffffff';
    for (let y = 0; y < H; y += 6) c.fillRect(0, y, W, 2);
    c.globalAlpha = 1;
    // ふさ
    for (let x = 0; x < W; x += 9) { c.fillStyle = x % 18 ? fringe : '#e6bd4f'; c.fillRect(x, H - 46, 8, 46); c.fillRect(x, 0, 8, 20); }
    for (let y = 0; y < H; y += 9) { c.fillStyle = y % 18 ? fringe : '#e6bd4f'; c.fillRect(W - 46, y, 46, 8); }
    c.strokeStyle = '#e6bd4f';
    c.lineWidth = 9;
    c.strokeRect(34, 42, W - 104, H - 112);
    c.fillStyle = '#f7dc8a';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `900 262px ${MINCHO}`;
    c.fillText('優勝', 482, 400, 800);
    c.font = `800 62px ${MINCHO}`;
    c.fillText(title, 482, 150, 800);
    c.fillText('優勝旗', 482, 606, 800);
  });
  tex.anisotropy = 4;
  const geo = new THREE.PlaneGeometry(1, 1, NX, NY);
  const cloth = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide, emissive: new THREE.Color(color).multiplyScalar(0.18) }));
  cloth.frustumCulled = false;
  group.add(pole, cloth);
  const [from, along, flow, hang, step, fold, p] = Array.from({ length: 7 }, () => new THREE.Vector3());
  const up = new THREE.Vector3(0, 1, 0);
  return {
    group,
    at: (d) => from.clone().addScaledVector(along, d),
    put(base, dir, side, t) {
      from.copy(base);
      along.copy(dir).normalize();
      pole.position.copy(from);
      pole.quaternion.setFromUnitVectors(up, along);
      // 竿に直角な向きのうち、真下にいちばん近いもの。竿が立つほど短くなる
      hang.set(0, -1, 0).addScaledVector(along, along.y);
      const tilt = hang.length();
      flow.copy(side).addScaledVector(along, -side.dot(along)).normalize();
      const pos = geo.getAttribute('position') as THREE.BufferAttribute;
      for (let j = 0; j <= NY; j++) {
        const v = j / NY;
        p.copy(from).addScaledVector(along, POLE_M - 0.06 - CLOTH_H * v);
        for (let i = 0; i <= NX; i++) {
          const u = i / NX;
          if (i) {
            step.copy(hang).multiplyScalar(1.5).addScaledVector(flow, 0.3 + 0.75 * (1 - tilt) - 0.2 * u);
            step.y -= 0.34 + 0.34 * u;
            p.addScaledVector(step.normalize(), CLOTH_W / NX);
          }
          fold.crossVectors(along, flow).normalize().multiplyScalar(0.07 * Math.sqrt(u) * Math.sin(u * 9 + v * 1.6 - t * 2.1) + 0.03 * u * Math.sin(t * 3.3 + v * 5));
          pos.setXYZ(j * (NX + 1) + i, p.x + fold.x, p.y + fold.y, p.z + fold.z);
        }
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
    },
  };
}
