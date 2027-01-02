import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createCelLoft, type Ring } from '../celStyle';
import { paintCanvas } from '../lightTexture';

// 女子生徒の制服と体の部品。形は、画面の立ち絵（public/manager の body）の夏服に合わせる。原点は腰

const ring = (y: number, rx: number, rf: number, rb = rf): Ring => ({ y, rx, rf, rb });

/** ブラウスの胴。すそをスカートに入れて、腰の上で布が少したるむ */
export const blouseGeometry = (): THREE.BufferGeometry => createCelLoft([
  ring(0.01, 0.106, 0.082, 0.078), ring(0.045, 0.124, 0.097, 0.09), ring(0.1, 0.12, 0.094, 0.085), ring(0.18, 0.122, 0.097, 0.084), ring(0.27, 0.131, 0.102, 0.087),
  ring(0.33, 0.134, 0.096, 0.088), ring(0.375, 0.12, 0.08, 0.08), ring(0.412, 0.08, 0.06, 0.064), ring(0.44, 0.046, 0.044, 0.046),
], 40, 30);

/** ブラウスの絵：前の合わせ・ボタン・布のしわ。front は、体の前の真ん中の u */
export const blouseTexture = (color: string, skin: string): HTMLCanvasElement => paintCanvas(1024, 512, (c) => {
  c.fillStyle = color;
  c.fillRect(0, 0, 1024, 512);
  const Y = (y: number) => 512 * (1 - (y - 0.01) / 0.43);
  const shade = 'rgba(150,170,196,.5)';
  for (const mid of [0, 1024]) {
    const X = (x: number) => mid + x;
    // えりの間の、首もとの肌
    c.fillStyle = skin;
    c.beginPath();
    c.moveTo(X(-74), 0);
    c.lineTo(X(0), Y(0.382));
    c.lineTo(X(74), 0);
    c.fill();
    // 合わせの帯とボタン
    c.strokeStyle = 'rgba(40,52,76,.75)';
    c.lineWidth = 2.6;
    for (const x of [-17, 17]) {
      c.beginPath();
      c.moveTo(X(x), Y(0.375));
      c.lineTo(X(x), Y(0.01));
      c.stroke();
    }
    for (const y of [0.325, 0.25, 0.175, 0.1]) {
      c.fillStyle = '#ffffff';
      c.lineWidth = 2.4;
      c.beginPath();
      c.ellipse(X(0), Y(y), 7.5, 8, 0, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }
    // わきから斜めに入るしわと、腰のたるみ
    c.fillStyle = shade;
    for (const s of [-1, 1]) {
      for (const [x0, y0, x1, y1, w] of [[205, 0.27, 110, 0.13, 13], [215, 0.2, 140, 0.1, 10], [70, 0.016, 130, 0.075, 12], [150, 0.014, 190, 0.07, 11]]) {
        c.beginPath();
        c.moveTo(X(s * x0), Y(y0));
        c.quadraticCurveTo(X(s * ((x0 + x1) / 2 + w)), Y((y0 + y1) / 2), X(s * x1), Y(y1));
        c.quadraticCurveTo(X(s * ((x0 + x1) / 2 - w)), Y((y0 + y1) / 2 - 0.012), X(s * x0), Y(y0));
        c.fill();
      }
    }
  }
  // 背中の真ん中の折り目
  c.fillStyle = shade;
  for (const x of [470, 512, 554]) c.fillRect(x - 2, Y(0.06), 4, 200);
});

/** 折り返したえり。前の左右がとがる。edge は、ふちの線 */
export function collarGeometry(): { cloth: THREE.BufferGeometry; edge: THREE.BufferGeometry } {
  const edges: THREE.BufferGeometry[] = [];
  const pos: number[] = [];
  const idx: number[] = [];
  const N = 16;
  for (const s of [-1, 1]) {
    const base = pos.length / 3;
    const rim: THREE.Vector3[] = [];
    const open: THREE.Vector3[] = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const a = s * (0.34 + (Math.PI - 0.34) * u);
      const front = (1 - u) ** 2.4;
      const [x, z] = [Math.sin(a), Math.cos(a)];
      // 首に沿う内側・折り山・外へ下りたふち
      for (const [rx, rz, y] of [[0.041, 0.041, 0.425 - 0.012 * front], [0.0435, 0.0445, 0.462 - 0.03 * front], [0.05, 0.053, 0.464 - 0.03 * front], [0.088, 0.083 + 0.014 * front, 0.418 - 0.052 * front]]) {
        const outer = rx > 0.08;
        const p = [x * rx + (outer ? s * front * 0.008 : -s * front * 0.006), y, z * rz] as const;
        pos.push(...p);
        if (outer) rim.push(new THREE.Vector3(...p));
        if (!i && rx > 0.042) open.push(new THREE.Vector3(...p));
      }
      if (i < N) for (let k = 0; k < 3; k++) {
        const q = base + i * 4 + k;
        idx.push(...(s > 0 ? [q, q + 1, q + 4, q + 1, q + 5, q + 4] : [q, q + 4, q + 1, q + 1, q + 4, q + 5]));
      }
    }
    for (const line of [rim, open]) edges.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line), 24, 0.0013, 5));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return { cloth: geo, edge: mergeGeometries(edges) };
}

/** 立ち絵と同じ、ちょう結びの細いリボン。原点は結び目 */
export function bowGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [new THREE.SphereGeometry(0.0095, 10, 8)];
  for (const s of [-1, 1]) {
    const wing = new THREE.SphereGeometry(1, 12, 8);
    const p = wing.getAttribute('position');
    // 結び目の側を細くした輪
    for (let i = 0; i < p.count; i++) {
      const t = (p.getX(i) + 1) / 2;
      p.setXYZ(i, p.getX(i) * 0.023, p.getY(i) * (0.006 + 0.014 * t), p.getZ(i) * (0.004 + 0.006 * t));
    }
    wing.rotateZ(-0.22);
    wing.translate(0.027, -0.003, 0);
    const end = new THREE.BoxGeometry(0.013, 0.062, 0.0035, 1, 3);
    end.translate(0, -0.033, 0);
    end.rotateZ(0.3);
    for (const g of [wing, end]) {
      if (s < 0) g.rotateY(Math.PI);
      parts.push(g);
    }
  }
  const geo = mergeGeometries(parts);
  geo.computeVertexNormals();
  return geo;
}

/** 前から見て、片側へ折ったプリーツ。fold は、折り目の線だけの細い面 */
export function skirtGeometry(): { cloth: THREE.BufferGeometry; fold: THREE.BufferGeometry } {
  const N = 22;
  const rows = [[0.0, 0.11, 0.086, 0], [-0.06, 0.138, 0.112, 0.25], [-0.14, 0.162, 0.137, 0.6], [-0.26, 0.186, 0.162, 0.9], [-0.385, 0.206, 0.182, 1]];
  const at = (turn: number, row: number, out: number): [number, number, number] => {
    const [y, rx, rz, open] = rows[row];
    const a = turn * Math.PI * 2;
    const k = 1 + out * open;
    return [Math.sin(a) * rx * k, y, Math.cos(a) * rz * k];
  };
  const face = (list: number[], p: number[], q: number[], r: number[], t: number[]) => list.push(...p, ...q, ...r, ...p, ...r, ...t);
  const [cloth, fold]: number[][] = [[], []];
  for (let i = 0; i < N; i++) for (let r = 0; r < rows.length - 1; r++) {
    const [a, b, e] = [i / N, (i + 0.8) / N, (i + 1) / N];
    // 広い表の面は外へ出ていき、せまい裏の面で内へ戻る
    face(cloth, at(a, r + 1, -0.03), at(b, r + 1, 0.035), at(b, r, 0.035), at(a, r, -0.03));
    face(cloth, at(b, r + 1, 0.035), at(e, r + 1, -0.03), at(e, r, -0.03), at(b, r, 0.035));
    face(fold, at(b, r + 1, 0.038), at(b + 0.0035, r + 1, 0.034), at(b + 0.0035, r, 0.034), at(b, r, 0.038));
  }
  const build = (list: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
    g.computeVertexNormals();
    return g;
  };
  return { cloth: build(cloth), fold: build(fold) };
}
export const waistGeometry = (): THREE.BufferGeometry => createCelLoft([ring(-0.008, 0.113, 0.089, 0.087), ring(0.012, 0.113, 0.089, 0.086), ring(0.03, 0.111, 0.088, 0.084)], 32, 4);

/** ひじを軽く曲げた、力の抜けた手。手首が原点で -Y へ伸び、手のひらは体の側（side の反対）を向く */
export function girlHandGeometry(side: number): THREE.BufferGeometry {
  const palm = new THREE.SphereGeometry(1, 14, 10);
  palm.scale(0.0125, 0.034, 0.0235);
  palm.translate(0, -0.03, 0.002);
  const parts: THREE.BufferGeometry[] = [palm];
  for (let i = 0; i < 4; i++) {
    const long = [0.036, 0.042, 0.039, 0.03][i];
    const f = new THREE.CapsuleGeometry(0.0062, long, 4, 8);
    f.translate(0, -long / 2, 0);
    f.rotateZ(-side * (0.16 + i * 0.05));
    f.translate(-side * 0.001, -0.052 + Math.abs(i - 1.3) * 0.002, 0.0185 - i * 0.0113);
    parts.push(f);
  }
  const thumb = new THREE.CapsuleGeometry(0.0066, 0.03, 4, 8);
  thumb.translate(0, -0.015, 0);
  thumb.rotateX(-0.5);
  thumb.translate(-side * 0.006, -0.018, 0.02);
  parts.push(thumb);
  return mergeGeometries(parts);
}

/** ひざから足首まで。ふくらはぎは後ろへふくらみ、足首で細くなる。grow は、くつ下の厚み */
export const calfGeometry = (from: number, to: number, grow = 0): THREE.BufferGeometry => {
  const all = [[-0.362, 0.0235, 0.024, 0.027], [-0.31, 0.0235, 0.0235, 0.028], [-0.22, 0.032, 0.029, 0.039], [-0.14, 0.0385, 0.034, 0.047], [-0.07, 0.0385, 0.037, 0.042], [0, 0.0395, 0.041, 0.0385], [0.02, 0.04, 0.042, 0.039]];
  const at = (y: number) => {
    const i = Math.max(1, all.findIndex((r) => r[0] >= y));
    const [a, b] = [all[i - 1], all[i]];
    const t = (y - a[0]) / (b[0] - a[0]);
    return ring(y, ...([1, 2, 3].map((k) => a[k] + (b[k] - a[k]) * t + grow) as [number, number, number]));
  };
  return createCelLoft([at(from), ...all.filter((r) => r[0] > from + 0.01 && r[0] < to - 0.01).map((r) => at(r[0])), at(to)], 20, 14);
};
export const thighGeometry = (): THREE.BufferGeometry => createCelLoft([ring(-0.38, 0.04, 0.042, 0.039), ring(-0.3, 0.043, 0.046, 0.045), ring(-0.1, 0.058, 0.06, 0.06)], 20, 8);

/** ローファー。足首の真下が原点の少し後ろ。底は床で平ら */
export function loaferGeometry(floor: number): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 22, 14);
  const p = geo.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i);
    const toe = Math.max(0, z);
    p.setXYZ(i, p.getX(i) * (0.034 + 0.003 * toe), Math.max(floor, floor + 0.022 + p.getY(i) * (0.032 - 0.012 * toe)), 0.03 + z * 0.088);
  }
  geo.computeVertexNormals();
  return geo;
}
