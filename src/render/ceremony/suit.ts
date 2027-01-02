import * as THREE from 'three';
import { CEL_INK, createAnimeCelMaterial, createCelMesh, createCelTube } from '../celStyle';
import type { AnimatedFielder3D } from '../fielderRig';

// スーツの前：白いシャツ・ネクタイ・上着のえり・ボタン。SUIT の体の上に、布を重ねて着せる

/** 胴体の前の面の、高さごとの [高さ, 左右の半径, 前の半径]（createCelTorsoGeometry と同じ形） */
const CHEST = [[0.005, 0.146, 0.104], [0.045, 0.16, 0.117], [0.146, 0.151, 0.11], [0.269, 0.172, 0.124], [0.339, 0.186, 0.126], [0.388, 0.194, 0.112], [0.421, 0.166, 0.094], [0.436, 0.112, 0.078], [0.445, 0.076, 0.066]];
export function chestZ(x: number, y: number): number {
  let i = 0;
  while (i < CHEST.length - 2 && CHEST[i + 1][0] < y) i++;
  const [a, b] = [CHEST[i], CHEST[i + 1]];
  const t = Math.max(0, Math.min(1, (y - a[0]) / (b[0] - a[0])));
  const [rx, rf] = [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  return rf * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2));
}
/** 胸に沿った布。rows は上から [高さ, 左の端, 右の端] */
export function cloth(rows: readonly (readonly [number, number, number])[], ahead: number): THREE.BufferGeometry {
  const [N, M] = [6, 5];
  const pos: number[] = [];
  const idx: number[] = [];
  const fine: [number, number, number][] = [];
  rows.forEach((r, i) => {
    const q = rows[i + 1];
    for (let k = 0; k < (q ? M : 1); k++) fine.push(q ? [0, 1, 2].map((c) => r[c] + ((q[c] - r[c]) * k) / M) as [number, number, number] : [...r]);
  });
  fine.forEach(([y, x0, x1], j) => {
    for (let i = 0; i <= N; i++) {
      const x = x0 + ((x1 - x0) * i) / N;
      // 首の近くでは、胴体が細くなるぶんだけ布を前に残す
      pos.push(x, y, Math.max(chestZ(x, y), y > 0.4 ? 0.07 : 0) + ahead);
      if (i < N && j < fine.length - 1) {
        const k = j * (N + 1) + i;
        idx.push(k, k + N + 1, k + 1, k + 1, k + N + 1, k + N + 2);
      }
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** 上着の下に、白いシャツとネクタイを着せる。返した関数で捨てる */
export function dressSuit(f: AnimatedFielder3D, jacket = '#26324a', tie = '#8c1d2b'): () => void {
  const spine = f.bones.spineBone;
  const neck = f.bones.headBone.parent!;
  const trash: { dispose: () => void }[] = [];
  const keep = <T extends { dispose: () => void }>(o: T): T => { trash.push(o); return o; };
  const flat = (color: string) => { const m = keep(createAnimeCelMaterial({ color, shadeAt: -0.1 })); m.side = THREE.DoubleSide; return m; };
  const [white, silk, wool, dark, ink] = [flat('#fbfbfc'), flat(tie), flat(jacket), flat('#151c2c'), keep(new THREE.MeshBasicMaterial({ color: CEL_INK, side: THREE.DoubleSide, toneMapped: false }))];
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material) => { const m = new THREE.Mesh(keep(geo), mat); spine.add(m); return m; };
  // 首もとの輪は、シャツのえりの中に隠す
  spine.children[spine.children.indexOf(neck) - 1].visible = false;
  // V の字の開き。黒い縁を、少し大きい布で先に置く
  const V = [[0.452, 0.07], [0.42, 0.066], [0.36, 0.05], [0.28, 0.026], [0.205, 0.002]] as const;
  add(cloth(V.map(([y, w]) => [y, -w, w]), 0.002), white);
  add(cloth([[0.425, -0.012, 0.012], [0.4, -0.0135, 0.0135], [0.3, -0.021, 0.021], [0.2, -0.025, 0.025]], 0.0065), ink);
  add(cloth([[0.425, -0.0105, 0.0105], [0.4, -0.012, 0.012], [0.3, -0.0192, 0.0192], [0.2, -0.0232, 0.0232]], 0.0078), silk);
  for (let i = 0; i < 4; i++) add(cloth([[0.375 - i * 0.045, -0.011 - i * 0.0026, -0.006], [0.369 - i * 0.045, -0.011 - i * 0.0026, 0.0], [0.345 - i * 0.045, 0.004, 0.0125 + i * 0.0026], [0.34 - i * 0.045, 0.009, 0.0125 + i * 0.0026]], 0.0086), white);
  // 結び目
  const knot = keep(createCelTube([[-0.018, 0.0085], [0.014, 0.0165], [0.018, 0.013]], 12, 3));
  knot.scale(1, 1, 0.62);
  const k = createCelMesh(knot, silk);
  k.position.set(0, 0.427, 0.079);
  k.rotation.x = -0.2;
  spine.add(k);
  for (const s of [-1, 1]) {
    // えり：上えりと下えりの間に切れ込み
    const edge: [number, number, number][] = [[0.446, 0.07, 0.086], [0.42, 0.066, 0.1], [0.388, 0.058, 0.108], [0.378, 0.055, 0.086], [0.368, 0.052, 0.112], [0.34, 0.044, 0.108], [0.27, 0.023, 0.07], [0.2, 0.0, 0.006]];
    const side = (d: number): [number, number, number][] => edge.map(([y, a, b]) => (s > 0 ? [y, a - d, b + d] : [y, -b - d, -a + d]));
    add(cloth(side(0.0022), 0.0045), ink);
    add(cloth(side(0), 0.006), wool);
  }
  // 合わせ目とボタン、胸のポケット
  add(cloth([[0.2, 0.001, 0.003], [0.03, 0.013, 0.015]], 0.003), ink);
  add(cloth([[0.318, 0.088, 0.127], [0.309, 0.088, 0.127]], 0.0035), dark);
  for (const y of [0.175, 0.105]) {
    const b = add(new THREE.CircleGeometry(0.0068, 12), dark);
    b.position.set(-0.006, y, chestZ(0, y) + 0.005);
  }
  // シャツのえり。立てた輪と、前へ折れた左右の三角
  const ring = createCelMesh(keep(new THREE.LatheGeometry([[0.083, -0.022], [0.0765, 0.006], [0.069, 0.027], [0.066, 0.02]].map(([r, y]) => new THREE.Vector2(r, y)), 28, 0.35, Math.PI * 2 - 0.7)), white);
  ring.position.set(0, 0.448, 0.002);
  ring.rotation.x = 0.1;
  spine.add(ring);
  // 上着の後ろえり。首の後ろから肩の前まで回り、下えりへつながる
  const open = 0.95;
  // 太い首では、えりも広げる
  const wide = Math.max(1, neck.children[0].scale.x / 1.2);
  ring.scale.set(wide, 1, (1 + wide) / 2);
  const back = createCelMesh(keep(new THREE.LatheGeometry([[0.118, -0.03], [0.1, -0.006], [0.0885, 0.012], [0.083, 0.008]].map(([r0, y]) => new THREE.Vector2(r0, y)), 28, open, Math.PI * 2 - open * 2)), wool);
  back.position.set(0, 0.446, -0.004);
  back.rotation.x = 0.1;
  back.scale.set(1.02 * wide, 1, 0.9 * wide);
  spine.add(back);
  // そでは手首まで同じ太さ。半そでの口は隠す
  for (const [shoulder, elbow] of [[f.bones.rShoulderBone, f.bones.rElbowBone], [f.bones.lShoulderBone, f.bones.lElbowBone]]) {
    shoulder.children[0].scale.set(0.86, 1, 0.86);
    shoulder.children[1].scale.set(1.3, 1, 1.3);
    elbow.children[0].scale.setScalar(1.22);
    elbow.children[1].scale.set(1.26, 1, 1.26);
    // 手首に、シャツのそで口を少し見せる
    const cuff = createCelMesh(keep(createCelTube([[-0.011, 0.029], [0.012, 0.031]], 14, 2)), white);
    cuff.position.y = -0.222;
    elbow.add(cuff);
  }
  for (const s of [-1, 1]) {
    const tri = new THREE.BufferGeometry();
    const P = [[0.006, 0.452, 0.079], [0.058, 0.474, 0.046], [0.064, 0.432, 0.076], [0.034, 0.402, 0.098]].map(([x, y, z]) => [x * s * (y > 0.43 ? wide : 1), y, z]);
    tri.setAttribute('position', new THREE.Float32BufferAttribute(P.flat(), 3));
    tri.setIndex(s > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]);
    tri.computeVertexNormals();
    add(tri, white);
    const line = new THREE.Line(keep(new THREE.BufferGeometry().setFromPoints([P[0], P[3], P[2]].map(([x, y, z]) => new THREE.Vector3(x, y, z + 0.0012)))), keep(new THREE.LineBasicMaterial({ color: 0x6b7280, toneMapped: false })));
    spine.add(line);
  }
  return () => trash.forEach((t) => t.dispose());
}
