import * as THREE from 'three';
import { canvasTexture, Mesher } from '../meshKit';
import { createPeople, type Person } from './actors';

/** 記者会見の報道陣。+z の側に後ろ姿で3列に並び、カメラが光る。gap は、正面のカメラのために空けておく横の位置 */
export function createPressCorps(scene: THREE.Object3D, rnd: () => number, gap: number): { /** rate が大きいほどよく光る */ flash: (t: number, rate: number) => void } {
  const press: Person[] = [];
  const cams = new Mesher();
  const flashes: { m: THREE.Mesh; at: number; gap: number }[] = [];
  const glow = canvasTexture(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 1, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(235,244,255,.8)');
    g.addColorStop(1, 'rgba(220,235,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  });
  for (let row = 0; row < 3; row++) for (let i = 0; i < 9; i++) {
    const [x, z] = [-3.6 + i * 1.0 + (row % 2) * 0.45 + (rnd() - 0.5) * 0.16, 3.9 + row * 1.15];
    // 真ん中は、正面のカメラのために空ける
    if (Math.abs(x - gap) < 0.75) continue;
    const yaw = Math.PI - Math.atan2(x, z) * -1;
    const y = -0.28 + row * 0.14;
    press.push({ x, y, z, yaw, shirt: [0x2c3440, 0x4a5568, 0x1f2937, 0x6b7280, 0x8a8f9c][(i + row) % 5], pants: 0x20242d, cap: 0x1a1512, bare: true });
    if ((i + row) % 2) continue;
    const [fx, fz] = [x + Math.sin(yaw) * 0.3, z + Math.cos(yaw) * 0.3];
    cams.box([fx, y + 1.4, fz], 0.16, 0.12, 0.1, yaw, 0x14161b);
    cams.beam([fx, y + 1.46, fz], [fx + Math.sin(yaw) * 0.2, y + 1.46, fz + Math.cos(yaw) * 0.2], 0.085, 0x1c1f26);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ map: glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide }));
    m.position.set(fx + Math.sin(yaw) * 0.16, y + 1.56, fz + Math.cos(yaw) * 0.16);
    m.visible = false;
    scene.add(m);
    flashes.push({ m, at: rnd() * 2, gap: 0.9 + rnd() * 1.9 });
  }
  scene.add(createPeople(press).mesh, cams.build());
  return { flash: (t, rate) => flashes.forEach(({ m, at, gap: every }) => { m.visible = rate > 0 && ((t * rate + at) % every) < 0.06 * rate; }) };
}
