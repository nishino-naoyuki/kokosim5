import * as THREE from 'three';
import { computeStadiumBoundaryMetrics, fenceDistance, type StadiumBoundaryMetrics, type StadiumSpec } from './stadium';
import { spectatorEyePosition, SPECTATOR_SEATS } from './cameraViews';
import type { Backdrop, BoardShape, StadiumLook } from './stadiumLook';

/** 球場のスコアボードに出す、試合の実際の経過 */
export interface ScoreboardData {
  nameA: string;
  nameB: string;
  /** 回ごとの得点。null は空欄 */
  lineA: (string | null)[];
  lineB: (string | null)[];
  totalA: number;
  totalB: number;
  balls: number;
  strikes: number;
  outs: number;
}

const HALF = Math.SQRT1_2;
const DARK = 0x173326;

/** 球場名などから決まる乱数（同じ球場はいつ見ても同じ見た目になる） */
function seeded(text: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

type P3 = [number, number, number];

/** 色つきの面をためて、最後に1つのメッシュにまとめる（描画回数を増やさないため） */
class Mesher {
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

  build(map?: THREE.Texture): THREE.Mesh {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, map: map ?? null, side: THREE.DoubleSide }));
  }
}

function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** 上半分＝並んだ座席の背、下半分＝コンクリート。色は面ごとに掛ける */
function seatTexture(): THREE.CanvasTexture {
  const tex = canvasTexture(128, 128, (c) => {
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 128, 128);
    c.fillStyle = '#6f6f6f';
    c.fillRect(0, 0, 128, 60);
    for (let i = 0; i < 4; i++) {
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.roundRect(i * 32 + 3, 4, 26, 46, 7);
      c.fill();
      c.fillStyle = 'rgba(0,0,0,0.16)';
      c.fillRect(i * 32 + 3, 38, 26, 12);
    }
  });
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

// ---------------------------------------------------------------------------
// スタンドの形（u＝沿う方向 0〜1、d＝壁からの奥行き m）
// ---------------------------------------------------------------------------
interface Bowl {
  at: (u: number, d: number) => { x: number; z: number };
  y: (u: number, d: number) => number;
  /** おおよその長さ m */
  length: number;
}

const BERM_DEPTH = 15;
const bermRise = (spec: StadiumSpec, d: number) => spec.fenceHeight + 0.1 + (d - 0.35) * 0.17;

function backBowl(bm: StadiumBoundaryMetrics): Bowl {
  const half = (d: number) => {
    const r = bm.backstopRadius + d;
    const p = bm.foulWallOffset + d;
    const s = Math.sqrt(Math.max(0, r * r - p * p));
    return Math.atan2(s + p, -s + p);
  };
  return {
    at: (u, d) => {
      const a = (u * 2 - 1) * half(d);
      const r = bm.backstopRadius + d;
      return { x: r * Math.sin(a), z: r * Math.cos(a) };
    },
    y: (_u, d) => 3.45 + (d - 0.25) * 0.695,
    length: 2 * half(8) * (bm.backstopRadius + 8),
  };
}

function sideBowl(spec: StadiumSpec, bm: StadiumBoundaryMetrics, sign: -1 | 1, look: StadiumLook): Bowl & { uAt: (s: number) => number } {
  const line = sign < 0 ? bm.leftLineLen : bm.rightLineLen;
  const s0 = bm.sideWallStartS;
  const s1 = sign < 0 ? bm.leftSideWallEndS : bm.rightSideWallEndS;
  return {
    at: (u, d) => {
      const p = bm.foulWallOffset + d;
      const start = Math.sqrt(Math.max(0, (bm.backstopRadius + d) ** 2 - p * p));
      const end = Math.sqrt(Math.max((start + 4) ** 2, (line + d) ** 2 - p * p));
      const s = start + (end - start) * u;
      return { x: sign * (s + p) * HALF, z: (-s + p) * HALF };
    },
    y: (u, d) => {
      const near = Math.max(0, 1 - u / 0.1);
      const far = Math.max(0, (u - 0.78) / 0.22);
      const mid = 1.45 + d * 0.66;
      const back = 3.45 + (d - 0.25) * 0.695;
      const out = look.outfield === 'STAND' ? spec.fenceHeight + 0.15 + (d - 0.35) * 0.448 : bermRise(spec, d);
      return (mid * (1 - near) + back * near) * (1 - far) + out * far;
    },
    length: s1 - s0,
    uAt: (s) => (s - s0) / (s1 - s0),
  };
}

function outBowl(spec: StadiumSpec, bm: StadiumBoundaryMetrics, look: StadiumLook): Bowl {
  const join = (sign: -1 | 1, d: number) => {
    const p = bm.foulWallOffset + d;
    const s = Math.sqrt(Math.max(16, ((sign < 0 ? bm.leftLineLen : bm.rightLineLen) + d) ** 2 - p * p));
    return Math.atan2(sign * (s + p), s - p);
  };
  return {
    at: (u, d) => {
      const [a, b] = [join(-1, d), join(1, d)];
      const phi = a + (b - a) * u;
      const r = fenceDistance(spec, Math.max(-Math.PI / 4, Math.min(Math.PI / 4, phi))) + d;
      return { x: r * Math.sin(phi), z: -r * Math.cos(phi) };
    },
    y: (_u, d) => (look.outfield === 'STAND' ? spec.fenceHeight + 0.15 + (d - 0.35) * 0.448 : bermRise(spec, d)),
    length: spec.center * 1.65,
  };
}

interface Fan { x: number; y: number; z: number }

interface StandOptions {
  u0: number;
  u1: number;
  depth: number;
  /** 前端の奥行き（ダグアウトの上などで下がる） */
  front: (u: number) => number;
  color: (u: number, k: number, rows: number) => number;
  /** 打者の背景になる暗い区画 */
  dark?: (u: number) => boolean;
  wall: number;
  /** 曲がりのきつい区画は細かく分ける */
  fine?: boolean;
}

const lerpP = (a: P3, b: P3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** 段と通路のある客席。座れる場所を fans に積む */
function addStand(m: Mesher, bowl: Bowl, o: StandOptions, crowd: number, rnd: () => number, fans: Fan[]) {
  const len = bowl.length * (o.u1 - o.u0);
  const blocks = Math.max(1, Math.round(len / 9));
  const aisle = 1.1 / len;
  const cuts: { u0: number; u1: number; aisle: boolean }[] = [];
  for (let b = 0; b < blocks; b++) {
    const [a, z] = [b / blocks, (b + 1) / blocks];
    const n = o.fine ? 2 : 1;
    for (let i = 0; i < n; i++) cuts.push({ u0: a + ((z - aisle - a) * i) / n, u1: a + ((z - aisle - a) * (i + 1)) / n, aisle: false });
    cuts.push({ u0: z - aisle, u1: z, aisle: true });
  }
  const rows = Math.max(6, Math.round(o.depth / 0.86));
  const U = (t: number) => o.u0 + (o.u1 - o.u0) * t;
  const point = (u: number, k: number, yk: number): P3 => {
    const f = o.front(u);
    const g = bowl.at(u, f + ((o.depth - f) * k) / rows);
    const fy = f + ((o.depth - f) * Math.max(0, yk)) / rows;
    return [g.x, bowl.y(u, fy) + (f > 1 ? 0.12 : 0), g.z];
  };
  for (const cut of cuts) {
    const [ua, ub] = [U(cut.u0), U(cut.u1)];
    const isDark = o.dark?.((ua + ub) / 2) ?? false;
    const seats = Math.max(1, Math.round(((ub - ua) * bowl.length) / 0.58));
    for (let k = 0; k < rows; k++) {
      const concourse = rows > 20 && k === Math.floor(rows * 0.5);
      const tread = isDark ? DARK : cut.aisle ? 0xd0cdc4 : concourse ? 0xbfbcb3 : 0x8d8c88;
      // 踏み面
      const [a, b] = [point(ua, k, k), point(ub, k, k)];
      const [c, d] = [point(ub, k + 1, k), point(ua, k + 1, k)];
      m.quad(a, b, c, d, tread);
      if (k === rows - 1) continue;
      // 背もたれ兼、次の段の立ち上がり
      const [e, f] = [point(ub, k + 1, k + 1), point(ua, k + 1, k + 1)];
      const plain = isDark || cut.aisle || concourse;
      m.quad(d, c, e, f, plain ? tread : o.color((ua + ub) / 2, k, rows), plain ? undefined : [0, 0.52, seats / 4, 1]);
      if (plain) continue;
      for (let i = 0; i < seats; i++) {
        if (rnd() > crowd) continue;
        const t = (i + 0.5) / seats;
        const q = lerpP(lerpP(d, c, t), lerpP(a, b, t), 0.42);
        fans.push({ x: q[0], y: q[1] + 0.12, z: q[2] });
      }
    }
    // 外壁と最上段の手すり
    const [ta, tb] = [point(ua, rows, rows - 1), point(ub, rows, rows - 1)];
    m.quad([ta[0], 0, ta[2]], [tb[0], 0, tb[2]], [tb[0], tb[1] + 1.1, tb[2]], [ta[0], ta[1] + 1.1, ta[2]], o.wall);
  }
  // 端の側壁
  for (const u of [o.u0, o.u1]) {
    for (let k = 0; k < rows; k++) {
      const [a, b] = [point(u, k, k), point(u, k + 1, k)];
      m.quad([a[0], 0, a[2]], [b[0], 0, b[2]], b, a, o.wall);
    }
  }
}

/** 芝生席（土手） */
function addBerm(m: Mesher, bowl: Bowl, u0: number, u1: number, color: number, crowd: number, rnd: () => number, fans: Fan[], dark?: (u: number) => boolean) {
  const n = Math.max(2, Math.round((bowl.length * (u1 - u0)) / 5));
  const ds = [0.3, 5, 10, BERM_DEPTH];
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const [ua, ub] = [u0 + ((u1 - u0) * i) / n, u0 + ((u1 - u0) * (i + 1)) / n];
    const isDark = dark?.((ua + ub) / 2) ?? false;
    const pt = (u: number, d: number): P3 => {
      const g = bowl.at(u, d);
      return [g.x, bowl.y(u, d), g.z];
    };
    for (let k = 0; k < 3; k++) {
      const shade = c.set(isDark ? DARK : color).multiplyScalar(0.94 + rnd() * 0.12).getHex();
      m.quad(pt(ua, ds[k]), pt(ub, ds[k]), pt(ub, ds[k + 1]), pt(ua, ds[k + 1]), shade);
    }
    const ground = (u: number): P3 => {
      const g = bowl.at(u, BERM_DEPTH + 7);
      return [g.x, 0, g.z];
    };
    m.quad(pt(ua, BERM_DEPTH), pt(ub, BERM_DEPTH), ground(ub), ground(ua), color);
    if (isDark) continue;
    const people = Math.round(bowl.length * ((u1 - u0) / n) * crowd * 0.55);
    for (let q = 0; q < people; q++) {
      const g = pt(ua + (ub - ua) * rnd(), 0.8 + rnd() * (BERM_DEPTH - 2));
      fans.push({ x: g[0], y: g[1] - 0.12, z: g[2] });
    }
  }
}

// ---------------------------------------------------------------------------
// 観客
// ---------------------------------------------------------------------------
const SHIRTS = [0xf4f5f3, 0xf4f5f3, 0xffffff, 0xe6ebf0, 0xf4f5f3, 0xd8e4ef, 0x31425f, 0x23272d, 0x5f87b8, 0xb84a45, 0xe3c566, 0x6d9a78, 0x8b8f95, 0xe7b9b4];
const HATS = [0x2a211c, 0x2a211c, 0x35291f, 0x1d1b1a, 0xf1efe8, 0xf1efe8, 0x24365e, 0xd9cba6, 0x8c2f2b];

const CROWD_VERTEX = /* glsl */ `
  attribute vec3 aShirt; attribute vec3 aHat; attribute float aSeed;
  uniform float uTime;
  varying vec2 vP; varying vec3 vShirt; varying vec3 vHat;
  void main() {
    vec3 base = instanceMatrix[3].xyz;
    vec4 mv = viewMatrix * modelMatrix * vec4(base, 1.0);
    vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
    float s = 0.94 + 0.12 * fract(aSeed * 7.3);
    float bob = 0.02 * sin(uTime * (1.2 + fract(aSeed * 3.7)) + aSeed * 40.0);
    mv.xyz += vec3(position.x * 0.56 * s, 0.0, 0.0) + up * (position.y * 0.98 * s + bob);
    vP = position.xy; vShirt = aShirt; vHat = aHat;
    gl_Position = projectionMatrix * mv;
  }`;
const CROWD_FRAGMENT = /* glsl */ `
  varying vec2 vP; varying vec3 vShirt; varying vec3 vHat;
  void main() {
    vec2 h = vec2(vP.x * 0.56, (vP.y - 0.80) * 0.98);
    float head = length(h) - 0.115;
    float shoulder = mix(0.40, 0.30, smoothstep(0.45, 0.68, vP.y));
    float body = max(abs(vP.x) - shoulder, vP.y - 0.67 + 0.5 * max(0.0, abs(vP.x) - 0.14));
    float d = min(head, body * 0.56);
    float aa = max(fwidth(d), 0.0005);
    float a = 1.0 - smoothstep(-aa, aa, d);
    if (a < 0.02) discard;
    vec3 skin = vec3(0.70, 0.43, 0.29);
    vec3 col;
    if (head < body * 0.56) {
      float side = abs(h.x);
      bool hair = h.y > 0.03 - 0.25 * max(0.0, side - 0.06) * 6.0;
      col = hair ? vHat : skin;
      if (!hair) {
        if (length(vec2(side - 0.040, (h.y + 0.008) * 0.75)) < 0.0095) col = vec3(0.05);
        if (side < 0.022 && abs(h.y + 0.062) < 0.005) col = vec3(0.35, 0.13, 0.10);
      }
    } else {
      float side = abs(vP.x);
      col = vShirt * (0.72 + 0.32 * vP.y);
      // 首元、腕の境目、ひざに置いた手
      if (vP.y > 0.62 && side < 0.10 - (0.67 - vP.y)) col = skin * 0.85;
      if (abs(side - 0.245) < 0.010 && vP.y < 0.52) col *= 0.6;
      if (side > 0.245 && vP.y < 0.30) col = skin;
      if (vP.y < 0.14) col = vec3(0.045, 0.05, 0.07);
    }
    gl_FragColor = vec4(col, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

function buildCrowd(fans: Fan[], eyes: { x: number; y: number; z: number }[], rnd: () => number): THREE.InstancedMesh {
  // 観客席カメラの目の前だけは空けておく
  const list = fans.filter((f) => !eyes.some((e) => Math.hypot(f.x - e.x, f.z - e.z) < 2.4));
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.translate(0, 0.5, 0);
  const n = list.length;
  const shirt = new Float32Array(n * 3);
  const hat = new Float32Array(n * 3);
  const seed = new Float32Array(n);
  const c = new THREE.Color();
  const uniforms = { uTime: { value: 0 } };
  const mesh = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({ vertexShader: CROWD_VERTEX, fragmentShader: CROWD_FRAGMENT, uniforms, alphaToCoverage: true, side: THREE.DoubleSide }), n);
  const mat = new THREE.Matrix4();
  list.forEach((f, i) => {
    mesh.setMatrixAt(i, mat.makeTranslation(f.x, f.y, f.z));
    c.set(SHIRTS[Math.floor(rnd() * SHIRTS.length)]).multiplyScalar(0.8 + rnd() * 0.18).toArray(shirt, i * 3);
    c.set(HATS[Math.floor(rnd() * HATS.length)]).toArray(hat, i * 3);
    seed[i] = rnd();
  });
  geo.setAttribute('aShirt', new THREE.InstancedBufferAttribute(shirt, 3));
  geo.setAttribute('aHat', new THREE.InstancedBufferAttribute(hat, 3));
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 1));
  mesh.raycast = () => {};
  mesh.onBeforeRender = () => {
    uniforms.uTime.value = (performance.now() / 1000) % 1000;
  };
  return mesh;
}

// ---------------------------------------------------------------------------
// 屋根
// ---------------------------------------------------------------------------
function addRoof(m: Mesher, look: StadiumLook, back: Bowl, sides: ReturnType<typeof sideBowl>[]) {
  const r = look.roof;
  if (!r) return;
  const dOut = look.depth + 1.5;
  const dIn = look.depth * (r.kind === 'FLAT' ? 0.42 : 0.3);
  const base = 3.45 + look.depth * 0.695 + 4.2;
  const crown = r.kind === 'ARC' ? 3.2 : 0;
  // 左の端 → バックネット裏 → 右の端 を1本の帯として扱う
  const total = back.length + r.reach * 2;
  const at = (t: number, d: number) => {
    const s = t * total;
    if (s < r.reach) return sides[0].at(Math.max(0, (r.reach - s) / sides[0].length), d);
    if (s > r.reach + back.length) return sides[1].at((s - r.reach - back.length) / sides[1].length, d);
    return back.at((s - r.reach) / back.length, d);
  };
  const n = Math.max(24, Math.round(total / 3.4));
  const edge = (t: number) => Math.sin(Math.PI * t);
  const y = (t: number, d: number, i: number) => {
    const k = (d - dIn) / (dOut - dIn);
    const wave = r.kind === 'WAVE' ? (i % 2 === 0 ? 1.5 : 0) : 0;
    const arch = crown * edge(t) + (r.kind === 'ARC' ? 1.6 * Math.sin(Math.PI * Math.min(1, k * 1.15)) : 0);
    return base + arch + wave + (1 - k) * (r.kind === 'TRUSS' ? 2.6 : 1.1);
  };
  const thick = r.kind === 'WAVE' ? 0.15 : 0.55;
  const p = (i: number, d: number, dy = 0): P3 => {
    const t = i / n;
    const g = at(t, d);
    return [g.x, y(t, d, i) + dy, g.z];
  };
  const frame = new THREE.Color(r.color).multiplyScalar(0.55).getHex();
  const ds = [0, 0.33, 0.66, 1].map((k) => dIn + (dOut - dIn) * k);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      m.quad(p(i, ds[k], thick), p(i + 1, ds[k], thick), p(i + 1, ds[k + 1], thick), p(i, ds[k + 1], thick), r.color);
      m.quad(p(i, ds[k]), p(i, ds[k + 1]), p(i + 1, ds[k + 1]), p(i + 1, ds[k]), frame);
    }
    m.quad(p(i, dIn), p(i + 1, dIn), p(i + 1, dIn, thick), p(i, dIn, thick), r.color);
    m.quad(p(i, dOut), p(i + 1, dOut), p(i + 1, dOut, thick), p(i, dOut, thick), r.color);
    if (i % 2 === 0) {
      // 後ろの柱と、屋根を支える梁
      const top = p(i, dOut);
      m.beam([top[0], 0, top[2]], top, 0.5, frame);
      m.beam(p(i, dOut, -1.2), p(i, dIn, -0.15), 0.28, frame);
      if (r.kind === 'TRUSS') {
        m.beam(p(i, dOut, 3.2), p(i, dIn, thick + 0.1), 0.24, frame);
        m.beam(p(i, dOut, 3.2), p(i, dOut), 0.24, frame);
        m.beam(p(i, (dIn + dOut) / 2, 1.7), p(i, dOut), 0.18, frame);
      }
    }
  }
  for (const i of [0, n]) m.quad(p(i, dIn), p(i, dOut), p(i, dOut, thick), p(i, dIn, thick), r.color);
}

// ---------------------------------------------------------------------------
// 照明塔
// ---------------------------------------------------------------------------
function addLights(g: THREE.Group, m: Mesher, look: StadiumLook, sides: ReturnType<typeof sideBowl>[], out: Bowl) {
  const l = look.lights;
  if (!l) return;
  const spots: P3[] = [];
  const outD = (look.outfield === 'STAND' ? 20.5 : BERM_DEPTH + 8) + 2;
  const add = (b: Bowl, u: number, d: number) => {
    const q = b.at(u, d);
    spots.push([q.x, 0, q.z]);
  };
  for (const s of sides) add(s, 0.93, outD);
  if (l.count >= 6) for (const s of sides) add(s, 0.3, look.depth + 5);
  if (l.count >= 8) for (const s of sides) add(s, 0.62, look.depth + 5);
  add(out, 0.27, outD);
  add(out, 0.73, outD);

  const H = 33;
  const lamps = new THREE.MeshBasicMaterial({
    map: canvasTexture(256, 128, (c) => {
      c.fillStyle = '#20252b';
      c.fillRect(0, 0, 256, 128);
      for (let y = 0; y < 4; y++) {
        for (let x = 0; x < 8; x++) {
          const lamp = c.createRadialGradient(x * 32 + 16, y * 32 + 16, 2, x * 32 + 16, y * 32 + 16, 13);
          lamp.addColorStop(0, '#fbfcfd');
          lamp.addColorStop(0.75, '#c9d3da');
          lamp.addColorStop(1, '#5d676f');
          c.fillStyle = lamp;
          c.beginPath();
          c.arc(x * 32 + 16, y * 32 + 16, 13, 0, Math.PI * 2);
          c.fill();
        }
      }
    }),
    side: THREE.DoubleSide,
  });
  const panel = new THREE.PlaneGeometry(9, 4.6);
  for (const [x, , z] of spots) {
    const yaw = Math.atan2(-x, -30 - z);
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    const at = (lx: number, y: number, lz = 0): P3 => [x + lx * c + lz * s, y, z - lx * s + lz * c];
    if (l.style === 'POLE') {
      m.beam(at(0, 0), at(0, H), 0.95, l.color);
    } else if (l.style === 'TWIN') {
      for (const q of [-1.8, 1.8]) m.beam(at(q, 0), at(q, H), 0.6, l.color);
      for (const y of [9, 18, 27]) m.beam(at(-1.8, y), at(1.8, y), 0.35, l.color);
    } else {
      const width = (y: number) => (l.style === 'FAN' ? 0.9 + 3.2 * Math.max(0, y / H - 0.35) : 2.1 - 1.0 * (y / H));
      const steps = 8;
      for (let i = 0; i < steps; i++) {
        const [y0, y1] = [(H * i) / steps, (H * (i + 1)) / steps];
        const [w0, w1] = [width(y0), width(y1)];
        for (const lz of [-0.9, 0.9]) {
          m.beam(at(-w0, y0, lz), at(-w1, y1, lz), 0.26, l.color);
          m.beam(at(w0, y0, lz), at(w1, y1, lz), 0.26, l.color);
          m.beam(at(-w0, y0, lz), at(w1, y1, lz), 0.14, l.color);
          m.beam(at(w0, y0, lz), at(-w1, y1, lz), 0.14, l.color);
        }
      }
    }
    m.box(at(0, H - 0.4, -0.35), 9.4, 5, 0.5, yaw, 0x2b3036);
    const head = new THREE.Mesh(panel, lamps);
    head.position.set(...at(0, H + 2.1, 0.05));
    head.rotation.y = yaw;
    g.add(head);
  }
}

// ---------------------------------------------------------------------------
// スコアボード
// ---------------------------------------------------------------------------
export type ScoreboardPainter = (data: ScoreboardData | null) => void;

function buildBoard(g: THREE.Group, m: Mesher, spec: StadiumSpec, look: StadiumLook): ScoreboardPainter {
  const { shape, color, width: w } = look.board;
  const h = shape === 'TOWER' ? 13 : w > 30 ? 8.6 : 7.8;
  const z = -(spec.center + 3.2);
  const y0 = spec.fenceHeight + (shape === 'TOWER' ? 6.5 : 5.2);
  const front = z + 0.62;
  // 打者から見て球が見やすい暗い壁と、その上の得点板
  const screenW: Record<BoardShape, number> = { SLAB: w, WIDE: w * 0.8, TRAPEZOID: w * 0.62, TOP_HEAVY: w * 0.6, STEPPED: w * 0.9, TOWER: w * 1.05, CLOCK_TOWER: w };
  m.box([0, 0, z], screenW[shape], y0 + 0.4, 1.2, 0, DARK);
  if (shape === 'TRAPEZOID') {
    m.box([0, y0, z], w * 0.8, h + 0.6, 1.2, 0, color, w + 1);
  } else {
    m.box([0, y0, z], w + 0.8, h + 0.6, 1.2, 0, color);
  }
  if (shape === 'STEPPED') {
    m.box([0, y0 + h + 0.6, z], w * 0.55, 1.5, 1.1, 0, color);
    m.box([0, y0 + h + 2.1, z], w * 0.25, 1.1, 1.0, 0, color);
  }
  if (shape === 'CLOCK_TOWER') {
    m.box([0, y0 + h + 0.6, z], w * 0.42, 1.3, 1.2, 0, color);
    m.box([0, y0 + h + 1.9, z], 4.6, 4.2, 1.2, 0, color);
  }
  const top = y0 + h + (shape === 'CLOCK_TOWER' ? 1.9 : 0.6);
  for (const x of [-0.34, 0, 0.34]) m.beam([x * w, top, z], [x * w, top + 6.5, z], 0.12, 0xd9dcde);

  const clock = (c: CanvasRenderingContext2D, x: number, y: number, r: number) => {
    c.fillStyle = '#f3f4f1';
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#1b1f22';
    c.lineCap = 'round';
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      c.lineWidth = r * 0.06;
      c.beginPath();
      c.moveTo(x + Math.sin(a) * r * 0.82, y - Math.cos(a) * r * 0.82);
      c.lineTo(x + Math.sin(a) * r * 0.93, y - Math.cos(a) * r * 0.93);
      c.stroke();
    }
    for (const [a, len, lw] of [[(1.2 / 12) * Math.PI * 2, 0.5, 0.11], [(12 / 60) * Math.PI * 2, 0.76, 0.07]]) {
      c.lineWidth = r * lw;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + Math.sin(a) * r * len, y - Math.cos(a) * r * len);
      c.stroke();
    }
  };
  if (shape === 'CLOCK_TOWER') {
    const face = new THREE.Mesh(
      new THREE.CircleGeometry(1.75, 32),
      new THREE.MeshBasicMaterial({ map: canvasTexture(128, 128, (c) => clock(c, 64, 64, 63)) }),
    );
    face.position.set(0, y0 + h + 4, front + 0.04);
    g.add(face);
  }

  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = Math.round((1024 * h) / w);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const c = canvas.getContext('2d')!;
  const H = canvas.height;
  const css = `#${color.toString(16).padStart(6, '0')}`;
  const ink = new THREE.Color(color).getHSL({ h: 0, s: 0, l: 0 }).l > 0.5 ? '#1c2328' : '#f2f4ef';
  const paint: ScoreboardPainter = (d) => {
    c.fillStyle = css;
    c.fillRect(0, 0, 1024, H);
    c.textBaseline = 'middle';
    c.textAlign = 'center';
    const title = H * 0.17;
    c.fillStyle = ink;
    c.font = `bold ${Math.round(title * 0.62)}px sans-serif`;
    c.fillText(spec.name, 512, title * 0.56, 900);
    const row = (H - title - 10) / 4;
    const y = (i: number) => title + row * i + row / 2;
    const innings = Math.max(9, d?.lineA.length ?? 0, d?.lineB.length ?? 0);
    // 10回以降は最後の9回分を出す
    const from = innings - 9;
    const cell = 62;
    const x = (i: number) => 292 + i * cell;
    c.fillStyle = 'rgba(0,0,0,0.42)';
    c.fillRect(22, title + row, 980, row * 2);
    c.strokeStyle = 'rgba(255,255,255,0.24)';
    c.lineWidth = 2;
    for (let i = 0; i <= 10; i++) {
      c.beginPath();
      c.moveTo(x(i) - cell / 2, title + 4);
      c.lineTo(x(i) - cell / 2, title + row * 3);
      c.stroke();
    }
    c.beginPath();
    c.moveTo(22, title + row * 2);
    c.lineTo(1002, title + row * 2);
    c.stroke();
    c.font = `bold ${Math.round(Math.min(row * 0.72, 50))}px sans-serif`;
    c.fillStyle = ink;
    for (let i = 0; i < 9; i++) c.fillText(String(from + i + 1), x(i), y(0));
    c.fillText('計', 292 + 9.6 * cell + 34, y(0));
    c.fillStyle = '#ffffff';
    ([[d?.nameA, d?.lineA, d?.totalA], [d?.nameB, d?.lineB, d?.totalB]] as const).forEach(([name, line, total], r) => {
      if (name === undefined) return;
      c.fillStyle = '#ffffff';
      c.fillText(name, 140, y(r + 1), 220);
      for (let i = 0; i < 9; i++) c.fillText(line?.[from + i] ?? '', x(i), y(r + 1));
      c.fillStyle = '#ffd84d';
      c.fillText(String(total), 292 + 9.6 * cell + 34, y(r + 1));
    });
    const lamps: [string, number, number, string][] = [['B', d?.balls ?? 0, 3, '#4be07c'], ['S', d?.strikes ?? 0, 2, '#ffd23f'], ['O', d?.outs ?? 0, 2, '#ff5a4a']];
    let lx = 150;
    for (const [label, on, max, lit] of lamps) {
      c.fillStyle = ink;
      c.fillText(label, lx, y(3));
      for (let i = 0; i < max; i++) {
        c.fillStyle = i < on ? lit : 'rgba(0,0,0,0.5)';
        c.beginPath();
        c.arc(lx + 52 + i * 46, y(3), Math.min(17, row * 0.32), 0, Math.PI * 2);
        c.fill();
      }
      lx += 90 + max * 46;
    }
    if (shape !== 'CLOCK_TOWER') clock(c, 930, y(3), Math.min(row * 0.46, 34));
    tex.needsUpdate = true;
  };
  paint(null);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w * (shape === 'TRAPEZOID' ? 0.84 : 1), h), new THREE.MeshBasicMaterial({ map: tex }));
  face.position.set(0, y0 + 0.3 + h / 2, front + 0.03);
  g.add(face);
  return paint;
}

/** フェンスの距離表示（球場データの実寸） */
function addDistanceMarks(g: THREE.Group, spec: StadiumSpec) {
  const h = Math.min(1.5, spec.fenceHeight * 0.55);
  const marks: [number, number][] = [
    [-42.5, spec.leftFoulLine ?? spec.foulLine],
    [0, spec.center],
    [42.5, spec.rightFoulLine ?? spec.foulLine],
  ];
  for (const [deg, meters] of marks) {
    const phi = (deg * Math.PI) / 180;
    const eps = 0.004;
    const at = (a: number) => {
      const r = fenceDistance(spec, a) - 0.09;
      return new THREE.Vector3(r * Math.sin(a), 0, -r * Math.cos(a));
    };
    const t = at(phi + eps).sub(at(phi - eps));
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(h * 2.4, h),
      new THREE.MeshBasicMaterial({
        transparent: true,
        depthWrite: false,
        map: canvasTexture(256, 106, (c) => {
          c.font = 'bold 104px sans-serif';
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillStyle = '#f5f6f2';
          c.fillText(String(Math.round(meters)), 128, 58, 250);
        }),
      }),
    );
    mesh.position.copy(at(phi)).setY(spec.fenceHeight * 0.5);
    mesh.rotation.y = Math.atan2(-t.z, t.x);
    g.add(mesh);
  }
}

// ---------------------------------------------------------------------------
// 周りの景色
// ---------------------------------------------------------------------------
/** 壁・フェンスから外側へ何 m 離れているか（内側は負） */
export function distanceOutsideWall(spec: StadiumSpec, bm: StadiumBoundaryMetrics, x: number, z: number): number {
  const r = Math.hypot(x, z);
  const phi = Math.atan2(x, -z);
  if (Math.abs(phi) <= Math.PI / 4) return r - fenceDistance(spec, phi);
  const s = (Math.abs(x) - z) * HALF;
  const p = (Math.abs(x) + z) * HALF;
  if (s < bm.sideWallStartS) return r - bm.backstopRadius;
  return Math.max(p - bm.foulWallOffset, r - (x < 0 ? bm.leftLineLen : bm.rightLineLen));
}

function addBackdrop(g: THREE.Group, spec: StadiumSpec, look: StadiumLook, rnd: () => number) {
  const has = (b: Backdrop) => look.backdrop.includes(b);
  const clear = (look.outfield === 'STAND' ? 20.5 : BERM_DEPTH + 8) + 6;

  const ground = new THREE.Mesh(new THREE.CircleGeometry(460, 48), new THREE.MeshBasicMaterial({ color: has('CITY') ? 0x8d918b : 0x6f8a55 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.03;
  g.add(ground);

  /** 遠くの稜線。r＝距離、h＝高さの幅 */
  const ridge = (r: number, h0: number, h1: number, near: number, far: number, phase: number) => {
    const m = new Mesher();
    const n = 288;
    const height = (i: number) => {
      const a = (i / n) * Math.PI * 2 + phase;
      const v = 0.5 + 0.24 * Math.sin(a * 3) + 0.15 * Math.sin(a * 7 + 1.7) + 0.08 * Math.sin(a * 17 + 0.4) + 0.03 * Math.sin(a * 41);
      return h0 + (h1 - h0) * Math.max(0, v);
    };
    for (let i = 0; i < n; i++) {
      const pt = (k: number, y: number): P3 => {
        const a = (k / n) * Math.PI * 2;
        return [r * Math.sin(a), y, -r * Math.cos(a)];
      };
      const [ha, hb] = [height(i), height(i + 1)];
      m.quad(pt(i, -1), pt(i + 1, -1), pt(i + 1, hb * 0.55), pt(i, ha * 0.55), near);
      m.quad(pt(i, ha * 0.55), pt(i + 1, hb * 0.55), pt(i + 1, hb), pt(i, ha), far);
    }
    const mesh = m.build();
    (mesh.material as THREE.Material).dispose();
    mesh.material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    g.add(mesh);
  };
  if (has('MOUNTAINS')) ridge(430, 34, 92, 0x7f9bb0, 0x8fa9bd, 0.6);
  if (has('HILLS')) ridge(300, 20, 52, 0x4b6f45, 0x5c8053, 2.1);

  if (has('FUJI')) {
    const m = new Mesher();
    const rings: [number, number, number][] = [[150, -1, 0x7f97ad], [70, 48, 0x8aa1b6], [34, 86, 0xeef3f7], [11, 112, 0xffffff]];
    const at = (r: number, y: number, k: number): P3 => {
      const a = (k / 28) * Math.PI * 2;
      const wob = 1 + 0.05 * Math.sin(k * 2.4 + y);
      return [130 + r * wob * Math.sin(a), y, -390 + r * wob * 0.35 * Math.cos(a)];
    };
    for (let j = 0; j < 3; j++) for (let k = 0; k < 28; k++) {
      m.quad(at(rings[j][0], rings[j][1], k), at(rings[j][0], rings[j][1], k + 1), at(rings[j + 1][0], rings[j + 1][1], k + 1), at(rings[j + 1][0], rings[j + 1][1], k), rings[j][2]);
    }
    g.add(m.build());
  }

  if (has('CITY')) {
    const n = 90;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    geo.translate(0, 0.5, 0);
    const windows = canvasTexture(128, 128, (c) => {
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, 128, 128);
      c.fillStyle = '#a3aeb8';
      for (let y = 0; y < 8; y++) for (let x = 0; x < 6; x++) c.fillRect(x * 21 + 5, y * 16 + 4, 12, 8);
    });
    const city = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ map: windows }), n);
    const q = new THREE.Quaternion();
    const mat = new THREE.Matrix4();
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd() * 0.05;
      const r = spec.center + clear + 45 + rnd() * 110;
      const tall = rnd() < 0.1;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * Math.PI);
      mat.compose(new THREE.Vector3(r * Math.sin(a), -0.4, -r * Math.cos(a)), q, new THREE.Vector3(14 + rnd() * 16, tall ? 30 + rnd() * 20 : 8 + rnd() * 15, 12 + rnd() * 12));
      city.setMatrixAt(i, mat);
      city.setColorAt(i, c.setHSL(0.08 + rnd() * 0.06, 0.05 + rnd() * 0.1, 0.62 + rnd() * 0.24));
    }
    city.frustumCulled = false;
    g.add(city);
  }

  if (has('TREES')) {
    const n = 190;
    const bm = computeStadiumBoundaryMetrics(spec);
    const crown = new THREE.IcosahedronGeometry(1, 1);
    const v = crown.getAttribute('position');
    for (let i = 0; i < v.count; i++) {
      const k = 0.86 + 0.24 * Math.abs(Math.sin(v.getX(i) * 9 + v.getY(i) * 13 + v.getZ(i) * 7));
      v.setXYZ(i, v.getX(i) * k, v.getY(i) * k, v.getZ(i) * k);
    }
    crown.computeVertexNormals();
    const trees = new THREE.InstancedMesh(crown, new THREE.MeshLambertMaterial(), n);
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.25, 0.35, 1, 6).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ color: 0x5b4a3a }), n);
    const mat = new THREE.Matrix4();
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      // 外野の外側を厚く、残りを内野の後ろに散らす
      const outside = i < n * 0.72;
      const a = outside ? (rnd() * 2 - 1) * 0.86 : 0.86 + rnd() * (Math.PI * 2 - 1.72);
      const need = Math.max(clear, look.depth + 9);
      let edge = 40;
      while (distanceOutsideWall(spec, bm, edge * Math.sin(a), -edge * Math.cos(a)) < need) edge += 2;
      const r = edge + rnd() * 26;
      const w = 2.6 + rnd() * 2.6;
      const h = 3 + rnd() * 3.2;
      const trunk = 2.5 + rnd() * 3;
      const [x, z] = [r * Math.sin(a), -r * Math.cos(a)];
      trees.setMatrixAt(i, mat.makeScale(w, h, w).setPosition(x, trunk + h * 0.8, z));
      trunks.setMatrixAt(i, mat.makeScale(1, trunk + 1, 1).setPosition(x, -0.3, z));
      trees.setColorAt(i, c.setHSL(0.27 + rnd() * 0.06, 0.32 + rnd() * 0.16, 0.2 + rnd() * 0.1));
    }
    trees.frustumCulled = false;
    trunks.frustumCulled = false;
    g.add(trees, trunks);
  }

  if (has('GLASS_HALL')) {
    // 外野の後ろに立つ切妻のガラス壁
    const m = new Mesher();
    const z = -(spec.center + 34);
    const [W, side, peak] = [92, 26, 52];
    const top = (x: number) => side + (peak - side) * (1 - Math.abs(x) / W);
    for (let i = 0; i < 16; i++) {
      const [a, b] = [-W + (2 * W * i) / 16, -W + (2 * W * (i + 1)) / 16];
      for (let k = 0; k < 6; k++) {
        const tone = new THREE.Color(0x9cc4dc).multiplyScalar(0.86 + rnd() * 0.2).getHex();
        m.quad([a, (top(a) * k) / 6, z], [b, (top(b) * k) / 6, z], [b, (top(b) * (k + 1)) / 6, z], [a, (top(a) * (k + 1)) / 6, z], tone);
      }
      m.beam([a, 0, z + 0.4], [a, top(a), z + 0.4], 0.7, 0x25292e);
      m.beam([a, top(a), z + 0.4], [b, top(b), z + 0.4], 2.4, 0x25292e);
    }
    for (let k = 1; k < 6; k++) m.beam([-W, (side * k) / 6, z + 0.4], [W, (side * k) / 6, z + 0.4], 0.4, 0x25292e);
    for (const s of [-1, 1]) m.box([s * (W + 3), 0, z], 8, side + 2, 10, 0, 0x2a2e33);
    g.add(m.build());
  }
}

/** 壁とフェンスの内側だけを覆う芝生。幅の広い刈り跡と、細かなむらをつける */
export function buildTurf(spec: StadiumSpec, artificial: boolean, tint: number | undefined): THREE.Mesh {
  const bm = computeStadiumBoundaryMetrics(spec);
  const shape = new THREE.Shape();
  const line = (x: number, z: number, first = false) => (first ? shape.moveTo(x, -z) : shape.lineTo(x, -z));
  const N = 72;
  for (let i = 0; i <= N; i++) {
    const phi = bm.outfieldMinPhi + ((bm.outfieldMaxPhi - bm.outfieldMinPhi) * i) / N;
    const r = fenceDistance(spec, Math.max(-Math.PI / 4, Math.min(Math.PI / 4, phi))) + 0.35;
    line(r * Math.sin(phi), -r * Math.cos(phi), i === 0);
  }
  for (let i = 0; i <= N; i++) {
    const a = bm.backstopHalfArc * (1 - (2 * i) / N);
    line((bm.backstopRadius + 0.3) * Math.sin(a), (bm.backstopRadius + 0.3) * Math.cos(a));
  }
  // 1枚で 48m 四方。刈り跡は 6m 幅
  const base = new THREE.Color(tint ?? (artificial ? 0x35834c : 0x568a43));
  const rnd = seeded('turf');
  const tex = canvasTexture(1024, 1024, (c) => {
    const tone = new THREE.Color();
    for (let i = 0; i < 8; i++) {
      c.fillStyle = tone.copy(base).multiplyScalar(i % 2 === 0 ? 0.95 : 1.06).getStyle();
      c.fillRect(0, i * 128, 1024, 128);
    }
    for (let i = 0; i < 26000; i++) {
      c.fillStyle = tone.copy(base).multiplyScalar(0.72 + rnd() * 0.62).getStyle();
      c.globalAlpha = 0.34;
      c.fillRect(rnd() * 1024, rnd() * 1024, 2 + rnd() * 2, 3 + rnd() * 5);
    }
    if (!artificial) {
      // 天然芝の色むら
      for (let i = 0; i < 60; i++) {
        const [x, y, r] = [rnd() * 1024, rnd() * 1024, 40 + rnd() * 90];
        const rgb = i % 2 ? '170,165,80' : '30,70,25';
        c.globalAlpha = 1;
        // 端をまたぐむらは反対側にも描き、継ぎ目を出さない
        for (const ox of [-1024, 0, 1024]) for (const oy of [-1024, 0, 1024]) {
          const g = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
          g.addColorStop(0, `rgba(${rgb},0.13)`);
          g.addColorStop(1, `rgba(${rgb},0)`);
          c.fillStyle = g;
          c.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
        }
      }
    }
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1 / 48, 1 / 48);
  tex.anisotropy = 16;
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.002;
  return mesh;
}

/** 青空と薄い雲。最初に1度だけ画像にしておき、ほかの物に隠れない部分だけ描く */
export function buildSky(): THREE.Mesh {
  const [W, H] = [1024, 256];
  const hash = (x: number, y: number) => {
    const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const noise = (x: number, y: number) => {
    const [ix, iy] = [Math.floor(x), Math.floor(y)];
    const [fx, fy] = [x - ix, y - iy];
    const [ux, uy] = [fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)];
    const a = hash(ix, iy) * (1 - ux) + hash(ix + 1, iy) * ux;
    const b = hash(ix, iy + 1) * (1 - ux) + hash(ix + 1, iy + 1) * ux;
    return a * (1 - uy) + b * uy;
  };
  const step = (a: number, b: number, x: number) => THREE.MathUtils.smoothstep(x, a, b);
  const data = new Uint8Array(W * H * 4);
  const c = new THREE.Color();
  const zenith = new THREE.Color(0.035, 0.13, 0.38);
  const horizon = new THREE.Color(0.27, 0.47, 0.66);
  const white = new THREE.Color(0.72, 0.77, 0.82);
  for (let j = 0; j < H; j++) {
    const el = (j / (H - 1)) * (Math.PI / 2);
    const [y, r] = [Math.sin(el), Math.cos(el)];
    for (let i = 0; i < W; i++) {
      const a = (i / W) * Math.PI * 2;
      const k = 1.5 / (y + 0.16);
      const [qx, qz] = [r * Math.cos(a) * k + 40, r * Math.sin(a) * k + 40];
      const f = noise(qx, qz) * 0.5 + noise(qx * 2.1 + 3.7, qz * 2.1 + 3.7) * 0.27 + noise(qx * 4.3 + 9.1, qz * 4.3 + 9.1) * 0.15 + noise(qx * 8.7, qz * 8.7) * 0.08;
      c.lerpColors(horizon, zenith, step(0, 0.8, y) ** 0.55).lerp(white, step(0.5, 0.78, f) * step(0.03, 0.25, y) * 0.7).convertLinearToSRGB();
      data.set([c.r * 255, c.g * 255, c.b * 255, 255], (j * W + i) * 4);
    }
  }
  const tex = new THREE.DataTexture(data, W, H);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  // 上半球だけに貼り、地平線より下は地平線の色のまま伸ばす
  const geo = new THREE.SphereGeometry(540, 48, 32);
  const [pos, uv] = [geo.getAttribute('position'), geo.getAttribute('uv')];
  for (let i = 0; i < pos.count; i++) uv.setY(i, Math.max(0, Math.asin(Math.max(-1, Math.min(1, pos.getY(i) / 540))) / (Math.PI / 2)));
  const sky = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, depthWrite: false }));
  sky.renderOrder = 10;
  sky.frustumCulled = false;
  sky.raycast = () => {};
  return sky;
}

/**
 * 壁・フェンスより外側（客席、観客、屋根、照明、スコアボード、景色）を組み立てる。
 * 打球と選手が触れるものは含まない。
 */
export function buildStadiumSurroundings(spec: StadiumSpec, look: StadiumLook): THREE.Group {
  const g = new THREE.Group();
  const bm = computeStadiumBoundaryMetrics(spec);
  const rnd = seeded(spec.name);
  // 客席は区画ごとに別のメッシュにして、画面に入らない区画を描かずに済ませる
  const m = new Mesher();
  const zones = Array.from({ length: 4 }, () => ({ m: new Mesher(), fans: [] as Fan[] }));
  const [zBack, zLeft, zRight, zOut] = zones;
  const wall = look.wall ?? 0xa7a59d;
  const back = backBowl(bm);
  const sides = ([-1, 1] as const).map((s) => sideBowl(spec, bm, s, look));
  const out = outBowl(spec, bm, look);
  const pick = (k: number, rows: number) => look.seats[Math.min(look.seats.length - 1, Math.floor((k / rows) * look.seats.length))];
  const outer = look.outerSeats ?? look.seats[look.seats.length - 1];
  const berm = look.berm ?? 0x5f9148;

  addStand(zBack.m, back, { u0: 0, u1: 1, depth: look.depth, front: () => 0.25, color: (_u, k, r) => pick(k, r), wall, fine: true }, look.crowd, rnd, zBack.fans);
  sides.forEach((side, i) => {
    const { m: zm, fans } = i === 0 ? zLeft : zRight;
    const full = look.reach >= side.length - 6;
    const uEnd = full ? 1 : side.uAt(look.reach);
    // ダグアウトの屋根の上は一段下げて始める
    const front = (u: number) => {
      const s = bm.sideWallStartS + u * side.length;
      const k = Math.max(0, Math.min(1, (s - 9.2) / 1.4, (26.8 - s) / 1.4));
      return 0.25 + k * 2.75;
    };
    const depth = full ? Math.min(look.depth, 26) : look.depth;
    addStand(zm, side, {
      u0: 0, u1: full ? 0.72 : uEnd, depth, front, color: (_u, k, r) => pick(k, r), wall,
    }, look.crowd, rnd, fans);
    if (full) {
      // 内野席から外野席へ、奥行きをそろえながらつなぐ
      addStand(zm, side, { u0: 0.72, u1: 1, depth: Math.min(depth, 19), front: () => 0.35, color: () => outer, wall }, look.crowd * 0.92, rnd, fans);
    } else {
      addBerm(zm, side, uEnd, 1, berm, look.crowd * 0.5, rnd, fans);
    }
  });
  const dark = (u: number) => Math.abs(u - 0.5) * out.length < look.board.width / 2 + 1.5;
  if (look.outfield === 'STAND') {
    addStand(zOut.m, out, { u0: 0, u1: 1, depth: 19, front: () => 0.35, color: () => outer, dark, wall }, look.crowd * 0.85, rnd, zOut.fans);
  } else {
    addBerm(zOut.m, out, 0, 1, berm, look.crowd * 0.4, rnd, zOut.fans, dark);
  }
  addRoof(m, look, back, sides);
  addLights(g, m, look, sides, out);
  const paint = buildBoard(g, m, spec, look);
  g.add(m.build());
  const seats = seatTexture();
  const eyes = SPECTATOR_SEATS.map(({ id }) => spectatorEyePosition(spec, id));
  for (const z of zones) {
    g.add(z.m.build(seats));
    if (z.fans.length > 0) g.add(buildCrowd(z.fans, eyes, rnd));
  }
  addDistanceMarks(g, spec);
  addBackdrop(g, spec, look, rnd);
  g.userData.paintScoreboard = paint;
  return g;
}
