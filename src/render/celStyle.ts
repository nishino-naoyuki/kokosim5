/**
 * 選手・審判の「セル画」の見た目をまとめたもの（塗り・主線・顔や服の絵・体の部品の形）。
 * 色はすべて画面に出る色（sRGB）で考える。影は境目のはっきりした2段階で、主線は画面上の太さをほぼ一定に保つ。
 */
import { paintCanvas, stillTexture } from './lightTexture';
import * as THREE from 'three';
import type { JawLine } from '../data/headShapes';
import { faceReliefOf, reliefAt, type FaceRelief } from './faceRelief';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

import type { UniformPattern } from '../core/types';
import { sockBands, type SockType } from '../core/socks';
import { bands, linesOf, type StripeKind, type UniformKit } from '../core/uniformLines';
export type { UniformPattern };

export const CEL_SKIN = '#efbb92';
export const CEL_HAIR = '#1d1a1c';
export const CEL_INK = '#15161f';
export const CEL_LEATHER = '#a0602f';
export const CEL_SHOE = '#23242b';

const SKIN_SHADE = '#d0936c';

// ===========================================================================
// 塗り
// ===========================================================================
export interface CelMaterialOptions {
  color?: THREE.Color | string | number;
  map?: THREE.Texture | null;
  /** 肌（影が赤みを帯びる） */
  skin?: boolean;
  /** 顔。影を狭くして表情を見せる */
  face?: boolean;
  /** 顔に、つばの影を落とす */
  brim?: boolean;
  /** 影になり始める、光の向きとの内積 */
  shadeAt?: number;
  /** 白く光らせず、明るい面だけを入れる */
  sheen?: boolean;
  /** 絵の透明な所を切り抜く */
  cutout?: boolean;
  /** ヘルメットなどのつや */
  gloss?: boolean;
}

/** 頭の絵の、つばの影が始まる高さ（目の少し上） */
export const BRIM_V = 0.532;

/** PlayerHead の頭に使う塗り。影は、顔の絵と同じ右端の帯にする */
export const PLAYER_FACE = { face: true, brim: true, shadeAt: 0.02 } satisfies CelMaterialOptions;

const CEL_VERTEX = `
  varying vec3 vN;
  varying vec3 vV;
  varying vec2 vUv;
  uniform float uFace;
  void main() {
    vUv = uv;
    // 左右を裏返して使う体（右投げの野手・左打者など）でも、顔は絵と同じ向きにする
    if (uFace > 0.5 && determinant(mat3(modelMatrix)) < 0.0) vUv.x = 1.0 - vUv.x;
    vN = normalMatrix * normal;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vV = -mv.xyz;
    #ifdef NECK
    // 見える位置は変えずに奥へずらし、あごの主線が首に埋もれないようにする
    mv.xyz *= 1.0 + 0.05 / length(mv.xyz);
    #endif
    gl_Position = projectionMatrix * mv;
  }
`;

const CEL_FRAGMENT = `
  uniform vec3 uColor;
  uniform sampler2D uMap;
  uniform float uUseMap;
  uniform float uSkin;
  uniform float uShadeAt;
  uniform float uGloss;
  uniform float uBrim;
  varying vec3 vN;
  varying vec3 vV;
  varying vec2 vUv;

  float edge(float at, float v) {
    float w = max(fwidth(v) * 0.75, 0.004);
    return smoothstep(at - w, at + w, v);
  }
  void main() {
    vec4 tex = uUseMap > 0.5 ? texture2D(uMap, vUv) : vec4(1.0);
    #ifdef CUTOUT
    if (tex.a < 0.5) discard;
    tex.a = 1.0;
    #endif
    vec3 lin = uColor * tex.rgb;
    vec3 base = mix(lin * 12.92, 1.055 * pow(max(lin, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, lin));

    // 帽子のつばが、ひたいに落とす影。こめかみより後ろの髪にはかからない
    if (vUv.y > uBrim + max(0.0, abs(vUv.x - 0.5) - 0.2) * 1.2 && abs(vUv.x - 0.5) < 0.25) base *= vec3(0.80, 0.735, 0.73);

    vec3 n = normalize(vN);
    vec3 v = normalize(vV);
    // 光は画面の左上手前から（どのカメラでも顔と胸が明るく、右下が影になる）
    vec3 l = normalize(vec3(-0.40, 0.74, 0.54));
    float d = dot(n, l);

    // 明るい布は青みのある薄い影、濃い色は深い影
    float lum = dot(base, vec3(0.299, 0.587, 0.114));
    vec3 tint = mix(vec3(0.56, 0.58, 0.68), vec3(0.79, 0.815, 0.875), smoothstep(0.12, 0.72, lum));
    tint = mix(tint, vec3(0.865, 0.770, 0.725), uSkin);
    vec3 lit = base + (1.0 - smoothstep(0.05, 0.4, lum)) * vec3(0.035, 0.04, 0.055);
    vec3 col = mix(base * tint, lit, edge(uShadeAt, d));
    col *= mix(0.90, 1.0, edge(-0.55, d));

    // つや：細い白い光を1本
    float h = dot(n, normalize(l + v));
    col = mix(col, mix(col, vec3(1.0), 0.62), edge(0.978, h) * step(0.9, uGloss));
    // ヘルメットの面に入る、ひとまわり明るい色
    col += edge(0.86, h) * step(uGloss, 0.9) * uGloss * vec3(0.1, 0.11, 0.13);
    gl_FragColor = vec4(col, tex.a);
  }
`;

export function createAnimeCelMaterial(options: CelMaterialOptions): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    toneMapped: false,
    uniforms: {
      uColor: { value: new THREE.Color(options.color ?? 0xffffff) },
      uMap: { value: options.map ?? null },
      uUseMap: { value: options.map ? 1 : 0 },
      uSkin: { value: options.skin || options.face ? 1 : 0 },
      uShadeAt: { value: options.shadeAt ?? (options.face ? -0.34 : 0.1) },
      uFace: { value: options.face ? 1 : 0 },
      uBrim: { value: options.brim ? BRIM_V : 2 },
      uGloss: { value: options.gloss ? 1 : options.sheen ? 0.5 : 0 },
    },
    defines: options.cutout ? { CUTOUT: '' } : {},
    vertexShader: CEL_VERTEX,
    fragmentShader: CEL_FRAGMENT,
  });
}

/** 首の材質。肌の色は skin と共有し、いつも影の色にする（顔の絵と同じく、あごの線が首に溶けない） */
export function createNeckMaterial(skin: THREE.ShaderMaterial): THREE.ShaderMaterial {
  const mat = createAnimeCelMaterial({ skin: true });
  mat.uniforms.uColor = skin.uniforms.uColor;
  mat.uniforms.uShadeAt.value = 2;
  mat.defines = { NECK: '' };
  return mat;
}

// ===========================================================================
// 主線（裏返した面を外へ押し出す）
// ===========================================================================
function outlineMaterial(normalExpr: string, decl: string, behind = 0.03, bold = 1): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    toneMapped: false,
    side: THREE.BackSide,
    uniforms: { uInk: { value: new THREE.Color().setStyle(CEL_INK, THREE.LinearSRGBColorSpace) } },
    vertexShader: `
      ${decl}
      void main() {
        vec3 o = ${normalExpr};
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float amount = length(o);
        vec3 n = normalize(normalMatrix * (amount > 0.0 ? o : normal));
        // 画面の高さの約0.26%。近づいても太りすぎず、遠くでは体をつぶさない
        float w = clamp(0.0052 * -mv.z / projectionMatrix[1][1], 0.0024, 0.014) * amount * ${bold.toFixed(2)};
        mv.xyz += n * w;
        gl_Position = projectionMatrix * mv;
        // 少し奥へずらし、つながった部品どうしの境目には線を出さない
        vec4 back = projectionMatrix * (mv + vec4(0.0, 0.0, -${behind.toFixed(4)}, 0.0));
        gl_Position.z = back.z / back.w * gl_Position.w;
      }
    `,
    fragmentShader: `
      uniform vec3 uInk;
      void main() { gl_FragColor = vec4(uInk, 1.0); }
    `,
  });
}

/** 全員で使い回す（破棄しない） */
const STATIC_OUTLINE = outlineMaterial('aOut', 'attribute vec3 aOut;');
/** 頭。首の前に出るあごの線を残す */
const HEAD_OUTLINE = outlineMaterial('aOut', 'attribute vec3 aOut;', 0.004, 1.25);
const DYNAMIC_OUTLINE = outlineMaterial('normal', '');

/** 角で法線が割れている形でも線が途切れないよう、同じ位置の頂点の法線をならす。小さい部品ほど線を細くする */
function addOutlineNormals(geo: THREE.BufferGeometry, weight: number) {
  if (geo.getAttribute('aOut')) return;
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  geo.computeBoundingSphere();
  const amount = Math.max(0.22, Math.min(1, (geo.boundingSphere?.radius ?? 1) / 0.055)) * weight;
  const sums = new Map<string, THREE.Vector3>();
  const keys: string[] = [];
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
    keys.push(key);
    v.fromBufferAttribute(nor, i);
    const s = sums.get(key);
    if (s) s.add(v);
    else sums.set(key, v.clone());
  }
  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    v.copy(sums.get(keys[i])!);
    if (v.lengthSq() < 1e-6) v.fromBufferAttribute(nor, i);
    v.normalize().multiplyScalar(amount);
    out.set([v.x, v.y, v.z], i * 3);
  }
  geo.setAttribute('aOut', new THREE.BufferAttribute(out, 3));
}

export function createOutlineMesh(geo: THREE.BufferGeometry, dynamic = false, weight = 1): THREE.Mesh {
  if (!dynamic) addOutlineNormals(geo, weight);
  return new THREE.Mesh(geo, dynamic ? DYNAMIC_OUTLINE : STATIC_OUTLINE);
}

/** PlayerHead の頭 */
export function createHeadMesh(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Group {
  const grp = createCelMesh(geo, mat);
  (grp.children[1] as THREE.Mesh).material = HEAD_OUTLINE;
  return grp;
}

/** 塗りと主線を重ねた部品。dynamic は毎フレーム形を変えるもの */
export function createCelMesh(geo: THREE.BufferGeometry, mat: THREE.Material, dynamic = false): THREE.Group {
  const grp = new THREE.Group();
  grp.add(new THREE.Mesh(geo, mat), createOutlineMesh(geo, dynamic));
  return grp;
}

// ===========================================================================
// 体の部品の形
// ===========================================================================
export interface Ring {
  y: number;
  /** 左右の半径 */
  rx: number;
  /** 前（+Z）の半径 */
  rf: number;
  /** 後ろの半径 */
  rb: number;
}

/**
 * 輪を下から上へ重ねた形。u=0 が正面（+Z）、u=0.25 が +X、u=0.5 が背中。v は下が 0、上が 1。
 * 輪の間は曲線でつなぐ（exact は渡した輪をそのまま使う）。
 */
export function createCelLoft(rings: Ring[], radial = 28, steps = 24, exact = false): THREE.BufferGeometry {
  const y0 = rings[0].y;
  const y1 = rings[rings.length - 1].y;
  // 輪ごとの傾きを前後の輪から決めて、なめらかにつなぐ
  const slopeOf = (key: 'rx' | 'rf' | 'rb', i: number) => {
    const a = rings[Math.max(0, i - 1)];
    const b = rings[Math.min(rings.length - 1, i + 1)];
    return (b[key] - a[key]) / (b.y - a.y || 1);
  };
  const at = (y: number): Ring => {
    let i = 0;
    while (i < rings.length - 2 && rings[i + 1].y < y) i++;
    const a = rings[i];
    const b = rings[i + 1];
    const h = b.y - a.y || 1;
    const t = Math.max(0, Math.min(1, (y - a.y) / h));
    const mix = (key: 'rx' | 'rf' | 'rb') =>
      a[key] * (2 * t * t * t - 3 * t * t + 1) + slopeOf(key, i) * h * (t * t * t - 2 * t * t + t) +
      b[key] * (3 * t * t - 2 * t * t * t) + slopeOf(key, i + 1) * h * (t * t * t - t * t);
    return { y, rx: mix('rx'), rf: mix('rf'), rb: mix('rb') };
  };
  const rows = exact ? rings.length - 1 : steps;
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const e = (y1 - y0) / steps / 2;
  const point = (r: Ring, a: number) => {
    const c = Math.cos(a);
    return [Math.sin(a) * r.rx, c * (c >= 0 ? r.rf : r.rb)];
  };
  for (let j = 0; j <= rows; j++) {
    const y = exact ? rings[j].y : y0 + ((y1 - y0) * j) / rows;
    const r = exact ? rings[j] : at(y);
    const lo = exact ? rings[Math.max(0, j - 1)] : at(Math.max(y0, y - e));
    const hi = exact ? rings[Math.min(rows, j + 1)] : at(Math.min(y1, y + e));
    for (let i = 0; i <= radial; i++) {
      const a = (i / radial) * Math.PI * 2;
      const [x, z] = point(r, a);
      const [xl, zl] = point(lo, a);
      const [xh, zh] = point(hi, a);
      const rad = Math.cos(a) >= 0 ? r.rf : r.rb;
      const n = new THREE.Vector3(Math.sin(a) * rad, 0, Math.cos(a) * r.rx).normalize();
      const slope = ((xh - xl) * n.x + (zh - zl) * n.z) / (hi.y - lo.y);
      n.y = -slope;
      n.normalize();
      pos.push(x, y, z);
      nor.push(n.x, n.y, n.z);
      uv.push(i / radial, j / rows);
      if (i < radial && j < rows) {
        const k = j * (radial + 1) + i;
        idx.push(k, k + 1, k + radial + 1, k + 1, k + radial + 2, k + radial + 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

/** 円い断面だけの簡単な形（袖・すそ・靴下など） */
export function createCelTube(profile: Array<[y: number, r: number]>, radial = 24, steps = 12): THREE.BufferGeometry {
  return createCelLoft(profile.map(([y, r]) => ({ y, rx: r, rf: r, rb: r })), radial, steps);
}

/** ユニフォームの胴体。ベルトの上で少しふくらみ、肩へ広がって首元で閉じる。高さ 0.44、中心が原点 */
export function createCelTorsoGeometry(k = 1, radial = 32, steps = 28): THREE.BufferGeometry {
  const r = (h: number, rx: number, rf: number, rb: number): Ring => ({ y: -0.22 + 0.44 * h, rx: rx * k, rf: rf * k, rb: rb * k });
  return createCelLoft([
    r(0.0, 0.146, 0.104, 0.108),
    r(0.09, 0.160, 0.117, 0.122),
    r(0.32, 0.151, 0.110, 0.108),
    r(0.6, 0.172, 0.124, 0.114),
    r(0.76, 0.186, 0.126, 0.118),
    r(0.87, 0.194, 0.112, 0.108),
    r(0.945, 0.166, 0.094, 0.094),
    r(0.98, 0.112, 0.078, 0.080),
    r(1.0, 0.076, 0.066, 0.068),
  ], radial, steps);
}

/** 背中をいちばん丸めたとき、背中の中ほどが後ろへふくらむ長さ (m) と、首が前へ倒れる角度 (rad) */
export const TORSO_CURL_M = 0.034;
export const NECK_CURL_RAD = 0.36;

/**
 * 背中の丸まり。胴体の上下の端は動かさず、間を後ろへふくらませ、胸を前へ倒した形を段階ごとに用意しておく。
 * 毎フレーム頂点を動かさずに、丸まり k（0〜1）に近い形へ差し替える。
 */
export class TorsoCurl {
  private readonly shapes: THREE.BufferGeometry[];

  constructor(straight: THREE.BufferGeometry, levels = 8) {
    straight.computeBoundingBox();
    const { min, max } = straight.boundingBox!;
    const len = max.y - min.y;
    this.shapes = [straight];
    for (let l = 1; l <= levels; l++) {
      const back = (TORSO_CURL_M * l) / levels;
      const geo = straight.clone();
      geo.deleteAttribute('aOut');
      const pos = geo.getAttribute('position');
      const nor = geo.getAttribute('normal');
      for (let i = 0; i < pos.count; i++) {
        const h = (pos.getY(i) - min.y) / len;
        const tilt = Math.atan((-4 * back * (1 - 2 * h)) / len);
        const [c, s] = [Math.cos(tilt), Math.sin(tilt)];
        const z = pos.getZ(i);
        pos.setY(i, pos.getY(i) - z * s);
        pos.setZ(i, z * c - back * 4 * h * (1 - h));
        const [ny, nz] = [nor.getY(i), nor.getZ(i)];
        nor.setY(i, ny * c - nz * s);
        nor.setZ(i, ny * s + nz * c);
      }
      addOutlineNormals(geo, 1);
      this.shapes.push(geo);
    }
  }

  /** body は createCelMesh で作った胴体 */
  apply(body: THREE.Group, k: number): void {
    const last = this.shapes.length - 1;
    const geo = this.shapes[Math.round(Math.max(0, Math.min(1, k)) * last)];
    for (const m of body.children as THREE.Mesh[]) m.geometry = geo;
  }

  dispose(): void {
    for (const g of this.shapes) g.dispose();
  }
}

/** 球の上の点を、標準の卵形の頭へ動かす。長さの単位は頭の半径 */
function eggPoint(sx: number, sy: number, sz: number): [number, number, number] {
  const down = Math.max(0, -sy);
  // 下半分は球より張らせてから、あご先へ絞る
  const ring = Math.sqrt(Math.max(1e-6, 1 - sy * sy));
  const jaw = sy < 0 ? Math.pow(Math.max(0, 1 - Math.pow(down, 2.7)), 1 / 2.7) / ring : 1;
  const x = sx * jaw * (1 - 0.5 * Math.pow(down, 1.35)) * 0.9;
  let z = sz * jaw * (sz < 0 ? 1 - 0.42 * Math.pow(down, 1.3) : 1 - 0.1 * down);
  if (z > 0.86) z = 0.86 + (z - 0.86) * 0.55;
  // 鼻
  const nose = Math.exp(-Math.pow(x / 0.12, 2)) * (sy > -0.36 ? Math.exp(-Math.pow((sy + 0.36) / 0.26, 2)) : Math.exp(-Math.pow((sy + 0.36) / 0.07, 2)));
  if (z > 0) z += 0.17 * nose;
  return [x, sy * 1.1, z];
}

/** 頭。塗りは球の法線を使い、顔に余計な影を落とさない。u=0.5 が顔の正面 */
export function createCelHeadGeometry(r: number, w = 40, h = 32): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(r, w, h);
  geo.rotateY(-Math.PI / 2);
  const p = geo.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...(eggPoint(p.getX(i) / r, p.getY(i) / r, p.getZ(i) / r).map((v) => v * r) as [number, number, number]));
  geo.userData.headR = r;
  return geo;
}

/** 顔の絵に合わせた頭の形。half … 目の高さから上の、頭の半分の幅。chin … 目からあご先まで。長さの単位は頭の半径 */
export interface HeadShape {
  jaw: JawLine; half: number; chin: number; eyeY: number; crown: number;
  /** 帽子を取ったときの、髪のふくらみ。頭のてっぺんの高さと、左右の半分の幅 */
  hair?: { crown: number; half: number; rough: number; /** 角刈りのように、上を平らに角ばらせる割合（0〜1） */ box?: number };
  relief: FaceRelief;
}

/** 顔の絵の輪郭から、頭の形を決める。half は、目からあごまでを1とした頭の半分の幅 */
export function headShapeOf(jaw: JawLine, half: number, relief = faceReliefOf(jaw)): HeadShape {
  // 幅と長さの比は絵のとおりにし、頭の大きさは選手どうしで近づける
  const chin = HEAD_FIT_3D.chin * Math.sqrt(HEAD_FIT_3D.ratio / half);
  return { jaw, half: half * chin, chin, eyeY: HEAD_FIT_3D.eyeY, crown: HEAD_FIT_3D.crown, relief };
}
export const HEAD_FIT_3D = { chin: 1.17, ratio: 0.745, eyeY: -0.02, crown: 1.13 };

/** 球の下から、あごの裏に使う分 */
const CHIN_EDGE = 0.988;

/** u（横の向き -PI〜PI。0 が正面）と、球の縦の角度（0 が頭のてっぺん）から、絵に合わせた頭の表面の点を求める。slope には、顔の凹凸の横と縦の傾きを入れる */
export function headPoint(shape: HeadShape, yaw: number, polar: number, slope?: [number, number]): [number, number, number] {
  const sy = Math.cos(polar);
  const ring = Math.sin(polar);
  let z = eggPoint(Math.sin(yaw) * ring, sy, Math.cos(yaw) * ring)[2];
  const low = shape.eyeY - shape.chin;
  // あごの裏（球の下の端）は、あご先から首へ向かって上げる。こうすると、あご先に主線が出る。太った顔は、肉が下がる
  const under = Math.max(0, (-sy - CHIN_EDGE) / (1 - CHIN_EDGE));
  const y = sy < 0 ? Math.min(1, -sy / CHIN_EDGE) * low + under * 0.3 - shape.relief.fat * 0.09 * Math.sin(Math.PI * Math.sqrt(under)) : sy * (shape.hair?.crown ?? shape.crown);
  const t = under > 0 ? 1 : (shape.eyeY - y) / shape.chin;
  let w: number;
  if (t <= 0) {
    const rise = Math.max(0, Math.min(1, (sy + 0.1) / 0.55));
    const puff = shape.hair ? 1 + (shape.hair.half / shape.half - 1) * rise * rise * (3 - 2 * rise) : 1;
    const e = 2.5 + 4.5 * (shape.hair?.box ?? 0);
    w = Math.pow(1 - Math.pow(Math.max(0, sy), e), 1 / e) * shape.half * puff;
    z *= puff;
    if (e > 2.5 && sy > 0) z *= Math.pow(1 - Math.pow(sy, e), 1 / e) / Math.max(0.02, ring);
  }
  else {
    const at = Math.min(11.999, t * 12);
    const i = Math.floor(at);
    w = (shape.jaw[i] + (shape.jaw[i + 1] - shape.jaw[i]) * (at - i)) * shape.chin;
    // 目のすぐ下は、上の幅からなめらかにつなぐ。あご先は丸く閉じる
    w += (shape.half - shape.jaw[0] * shape.chin) * Math.max(0, 1 - t / 0.3) ** 2;
    const close = 1 - under;
    w *= close * (t > 0.92 ? Math.sqrt(1 - 0.9 * ((t - 0.92) / 0.08) ** 2) : 1);
    const front = Math.cos(yaw);
    // あごの横の線を首より前へ出し、正面から見て、あごの輪郭が首の上に見えるようにする
    const k = Math.max(0, Math.min(1, (t - 0.35) / 0.45));
    const jawZ = 0.42 * k * k * (3 - 2 * k);
    if (front > 0) {
      const face = jawZ + ((front > 0.86 ? 0.86 + (front - 0.86) * 0.55 : front) * (0.94 - 0.06 * t - jawZ)) / 0.937;
      z += (face - z) * Math.min(1, t / 0.15);
    } else z += jawZ * (1 + front);
    z = jawZ + (z - jawZ) * close;
  }
  const front = Math.cos(yaw);
  if (front > 0.01 && t > -0.6) {
    const [h, dx, dt] = reliefAt(shape.relief, (Math.sin(yaw) * w) / shape.chin, t);
    const k = (1 - under) * Math.min(1, front * 2);
    z += h * shape.chin * k;
    if (slope) {
      slope[0] = dx * k;
      slope[1] = dt * k;
    }
  }
  return [Math.sin(yaw) * w, y, z];
}

/** 顔の正面に絵の画素を多く使うための、横の割り当て。頭の向き（0〜1。0 が正面、1 が真後ろ）と、絵の中央からの距離の関係 */
const FRONT = { turn: 5 / 13, width: 0.62 };
const toSheet = (q: number): number => (q < FRONT.turn ? (q / FRONT.turn) * FRONT.width : FRONT.width + ((q - FRONT.turn) / (1 - FRONT.turn)) * (1 - FRONT.width));
/** 絵の横の位置（0〜1）から、頭の横の向き（-PI〜PI） */
export function sheetYaw(u: number): number {
  const d = Math.abs(u - 0.5) * 2;
  const q = d < FRONT.width ? (d / FRONT.width) * FRONT.turn : FRONT.turn + ((d - FRONT.width) / (1 - FRONT.width)) * (1 - FRONT.turn);
  return Math.sign(u - 0.5) * q * Math.PI;
}
/** 横に等しい間隔で描いた頭の絵を、割り当てに合わせて描き直す */
export function spreadFront(target: CanvasRenderingContext2D, flat: HTMLCanvasElement, size: number): void {
  const k = flat.width;
  const [a, b] = [0.5 - FRONT.turn / 2, 0.5 - FRONT.width / 2];
  for (const [from, to, at, until] of [[0, a, 0, b], [a, 1 - a, b, 1 - b], [1 - a, 1, 1 - b, 1]]) {
    target.drawImage(flat, from * k, 0, (to - from) * k, k, at * size, 0, (until - at) * size, size);
  }
}

/** 割り当てを変える前の、頭の頂点の番号（横・縦とも 0〜1）。userData は複製した形どうしで共有されるので、使わない */
const flatUvs = new WeakMap<THREE.BufferGeometry, Float32Array>();

/** 頂点の数を変えずに顔の凹凸を出すため、列を顔の正面に、行を目からあごに集める */
const gatherYaw = (s: number): number => Math.PI * (s - (0.55 * Math.sin(Math.PI * s)) / Math.PI);
const [CROWN_ROWS, FACE_ROWS] = [0.37, 0.87];
function gatherPolar(q: number): number {
  const eye = Math.acos(-0.017);
  if (q <= CROWN_ROWS) return (eye * q) / CROWN_ROWS;
  if (q < FACE_ROWS) return Math.acos(-0.017 - (CHIN_EDGE - 0.017) * ((q - CROWN_ROWS) / (FACE_ROWS - CROWN_ROWS)));
  const edge = Math.acos(-CHIN_EDGE);
  return edge + ((Math.PI - edge) * (q - FACE_ROWS)) / (1 - FACE_ROWS);
}

/** 凹凸の影の強さ。横の傾きと、縦の傾き */
const RELIEF_SHADE = [1.3, 0.5];

/** createCelHeadGeometry で作った頭を、絵の輪郭に合わせて作り直す（null で標準の卵形） */
export function shapeCelHead(geo: THREE.BufferGeometry, shape: HeadShape | null): void {
  const p = geo.getAttribute('position') as THREE.BufferAttribute;
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  const n = geo.getAttribute('normal') as THREE.BufferAttribute;
  const r = geo.userData.headR as number;
  let flat = flatUvs.get(geo);
  if (!flat) {
    flatUvs.set(geo, flat = new Float32Array(uv.array));
    addOutlineNormals(geo, 1);
  }
  const ink = geo.getAttribute('aOut') as THREE.BufferAttribute;
  const bold = Math.hypot(ink.getX(0), ink.getY(0), ink.getZ(0));
  const slope: [number, number] = [0, 0];
  for (let i = 0; i < p.count; i++) {
    const s = (Math.max(0, Math.min(1, flat[i * 2])) - 0.5) * 2;
    const yaw = gatherYaw(s);
    const polar = gatherPolar(1 - flat[i * 2 + 1]);
    const ring = Math.sin(polar);
    const sx = Math.sin(yaw) * ring;
    const sy = Math.cos(polar);
    const sz = Math.cos(yaw) * ring;
    slope[0] = slope[1] = 0;
    const at = shape ? headPoint(shape, yaw, polar, slope) : eggPoint(sx, sy, sz);
    // くせ毛や立てた髪は、外側の線を波打たせる
    const wave = shape?.hair && polar < 1.45 ? 1 + shape.hair.rough * Math.min(1, (1.45 - polar) * 3, polar * 2) * Math.sin(yaw * 7 + polar * 3) * Math.cos(polar * 8 + yaw * 2) : 1;
    p.setXYZ(i, at[0] * r * wave, at[1] * r * wave, at[2] * r * wave);
    uv.setXY(i, 0.5 + (Math.sign(s) * toSheet(Math.abs(s === 0 ? 0 : yaw / Math.PI))) / 2, 1 - polar / Math.PI);
    // 主線のふくらむ向きは球のまま
    ink.setXYZ(i, sx * bold, sy * bold, sz * bold);
    // 塗りの向きは縦の傾きを抑え、あごの下まで明るく、影を右端の帯にする。そこへ、凹凸の傾きを足す
    let [nx, ny, nz] = [sx, Math.abs(sy) < 0.999 ? sy * 0.25 : sy, sz];
    if (slope[0] || slope[1]) {
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx = nx / len - slope[0] * RELIEF_SHADE[0];
      ny = ny / len + slope[1] * RELIEF_SHADE[1];
      nz /= len;
    }
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
    n.setXYZ(i, nx / len, ny / len, nz / len);
  }
  for (const a of [p, uv, n, ink]) a.needsUpdate = true;
}

/** 選手の帽子。ふちは眉の上、つばは前へ下がり、正面からも帯に見える */
export const CAP = { y: 0.103, height: 0.112, visor: 0.072 };
/** 首の上に頭を載せる高さ。あごと、えりの間に首が見える長さにする */
export const HEAD_ON_NECK = 0.096;
/** アンダーシャツのえり。低くして、首を見せる */
export const createCelCollarGeometry = (radial: number): THREE.BufferGeometry => createCelTube([[-0.04, 0.074], [-0.012, 0.0655], [0.013, 0.0625]], radial, 4);

/** 耳（左右一組） */
export function createCelEarsGeometry(r: number): THREE.BufferGeometry {
  const parts = [-1, 1].map((s) => {
    const g = new THREE.SphereGeometry(1, 14, 12);
    const [p, uv] = [g.getAttribute('position'), g.getAttribute('uv')];
    // 絵は、耳を真横から見た向きで貼る。u=1 が顔の前側
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getZ(i) * 0.5 + 0.5, p.getY(i) * 0.5 + 0.5);
    g.scale(0.11 * r, 0.3 * r, 0.215 * r);
    // 前からも中が見えるように開き、上を外へ倒す
    g.rotateY(s * -0.72);
    g.rotateZ(s * -0.14);
    g.translate(s * 0.9 * r, -0.17 * r, -0.02 * r);
    return g;
  });
  return mergeGeometries(parts);
}

let earMap: THREE.CanvasTexture | null = null;
/** 耳の中のくぼみと線。全員で1枚を使い、肌の色を掛ける */
const earTexture = (): THREE.CanvasTexture => (earMap ??= paint(64, 64, 2, (ctx) => {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 64, 64);
  const hollow = new Path2D('M 50 14 Q 30 6 20 18 Q 12 32 22 46 Q 30 56 40 52 Q 34 44 42 38 Q 50 30 50 14 Z');
  ctx.fillStyle = '#d9a58f';
  ctx.fill(hollow);
  ctx.fillStyle = '#b9826c';
  ctx.fill(new Path2D('M 44 24 Q 32 20 28 30 Q 28 42 38 46 Q 36 40 42 34 Q 46 30 44 24 Z'));
  ctx.strokeStyle = '#3a2420';
  ctx.lineWidth = 2;
  ctx.stroke(new Path2D('M 50 14 Q 30 6 20 18 Q 12 32 22 46'));
  ctx.stroke(new Path2D('M 44 24 Q 32 20 28 30 Q 28 42 38 46'));
}));
export function createEarMaterial(skin: THREE.ShaderMaterial): THREE.ShaderMaterial {
  const mat = createAnimeCelMaterial({ skin: true, map: earTexture(), shadeAt: -0.15 });
  mat.uniforms.uColor = skin.uniforms.uColor;
  return mat;
}

/** 帽子・ヘルメットの丸い部分。原点はふちの高さ */
export function createCelCrownGeometry(r: number, height: number, radial = 32): THREE.BufferGeometry {
  const rings: Ring[] = [];
  for (let i = 0; i <= 14; i++) {
    const a = (i / 14) * Math.PI * 0.5;
    const k = Math.max(0.002, Math.pow(Math.cos(a), 0.62));
    // 前の面は立ち上がりを高く保つ
    rings.push({ y: height * Math.sin(a), rx: 0.95 * r * k, rf: 1.06 * r * Math.pow(k, 0.86), rb: 1.06 * r * k });
  }
  return createCelLoft(rings, radial, 0, true);
}

/** つば。付け根は帽子のふちに沿い、前へ伸びた分だけ左右が下がる。両端は細くなって、ふちに消える。原点は帽子のふちの高さ */
export function createCelVisorGeometry(r: number, length: number, drop = 0.018): THREE.BufferGeometry {
  const A = 20;
  const T = 6;
  const half = Math.PI * 0.4;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (const side of [1, -1]) {
    for (let j = 0; j <= T; j++) {
      for (let i = 0; i <= A; i++) {
        const a = -half + (i / A) * half * 2;
        const t = j / T;
        const reach = length * Math.pow(Math.max(0, Math.cos((a / half) * Math.PI * 0.5)), 0.72);
        const out = reach / length;
        const x = Math.sin(a) * (0.95 + 0.2 * out * t) * r;
        const z = Math.cos(a) * 1.05 * r + reach * t;
        const y = -drop * 2.2 * Math.pow(Math.sin(a) / Math.sin(half), 2) * Math.sqrt(out) * t - 0.36 * reach * t + side * 0.0035 * (0.35 + 0.65 * Math.sqrt(out));
        pos.push(x, y, z);
        uv.push(i / A, t);
      }
    }
  }
  const n = (T + 1) * (A + 1);
  for (let j = 0; j < T; j++) {
    for (let i = 0; i < A; i++) {
      const k = j * (A + 1) + i;
      idx.push(k, k + A + 1, k + 1, k + 1, k + A + 1, k + A + 2);
      idx.push(n + k, n + k + 1, n + k + A + 1, n + k + 1, n + k + A + 2, n + k + A + 1);
    }
  }
  for (let i = 0; i < A; i++) {
    const k = T * (A + 1) + i;
    idx.push(k, n + k, k + 1, k + 1, n + k, n + k + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** スパイク。原点は足首の少し前、底は y=-0.028、つま先が +Z */
export function createCelShoeGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 22, 16);
  const p = geo.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const toe = (z + 1) / 2;
    const top = 0.066 - 0.036 * toe * toe * (3 - 2 * toe);
    p.setXYZ(i, x * (0.036 + 0.012 * Math.sin(toe * 2.4)), y > 0 ? -0.012 + y * top : -0.012 + Math.max(-1, y * 2) * 0.016, z * 0.13 + 0.028);
  }
  geo.computeVertexNormals();
  return geo;
}

/** 靴底の白いふち */
export function createCelSoleGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 22, 8);
  const p = geo.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const toe = (p.getZ(i) + 1) / 2;
    p.setXYZ(i, p.getX(i) * (0.0385 + 0.0125 * Math.sin(toe * 2.4)), -0.021 + p.getY(i) * 0.008, p.getZ(i) * 0.133 + 0.028);
  }
  geo.computeVertexNormals();
  return geo;
}

/** 握った手。手首が原点で、-Y へ伸び、指は +Z 側へ曲がる */
export function createCelFistGeometry(k = 1.3): THREE.BufferGeometry {
  const palm = new THREE.SphereGeometry(1, 16, 12);
  palm.scale(0.034, 0.044, 0.024);
  palm.translate(0, -0.03, 0);
  const parts: THREE.BufferGeometry[] = [palm];
  for (let i = 0; i < 4; i++) {
    const f = new THREE.CapsuleGeometry(0.0108, 0.026, 4, 8);
    f.rotateX(0.35);
    f.translate(-0.026 + i * 0.0175, -0.05 + Math.abs(i - 1.4) * 0.003, 0.02);
    parts.push(f);
  }
  const thumb = new THREE.CapsuleGeometry(0.0115, 0.03, 4, 8);
  thumb.rotateZ(0.75);
  thumb.translate(0.03, -0.022, 0.018);
  parts.push(thumb);
  const geo = mergeGeometries(parts);
  geo.scale(k, k, k);
  return geo;
}

/** 人さし指だけを伸ばした手。向きは握りこぶしと同じ（手首が原点で -Y へ伸び、手のひらと親指は +Z・+X 側） */
export function createCelPointGeometry(k = 1.3): THREE.BufferGeometry {
  const palm = new THREE.SphereGeometry(1, 16, 12);
  palm.scale(0.034, 0.042, 0.022);
  palm.translate(0, -0.03, 0);
  const parts: THREE.BufferGeometry[] = [palm];
  const rod = (r: number, a: [number, number, number], b: [number, number, number]) => {
    const [p, q] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
    const g = new THREE.CapsuleGeometry(r, p.distanceTo(q), 4, 10);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.clone().sub(p).normalize()));
    g.translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2);
    parts.push(g);
  };
  // 小指・薬指・中指は、付け根から折って手のひらへ巻く
  for (let i = 0; i < 3; i++) {
    const x = -0.027 + i * 0.0172;
    rod(0.0105, [x, -0.056, 0.004], [x, -0.064, 0.02]);
    rod(0.0105, [x, -0.06, 0.024], [x + 0.002, -0.034, 0.027]);
  }
  // 人さし指は、いちばん親指に近い側から、まっすぐ長く
  rod(0.0112, [0.0245, -0.045, 0.004], [0.028, -0.128, 0.002]);
  // 親指は、折った中指を上から押さえる
  rod(0.0118, [0.034, -0.02, 0.014], [0.006, -0.046, 0.038]);
  const geo = mergeGeometries(parts);
  geo.scale(k, k, k);
  return geo;
}

/** 開いた手。手首が原点で、指は +Y へ伸び、手のひらは +Z、親指は +X 側（右手。左手は X を反転して使う） */
export function createCelOpenHandGeometry(): THREE.BufferGeometry {
  const palm = new THREE.SphereGeometry(1, 16, 12);
  palm.scale(0.041, 0.05, 0.016);
  palm.translate(0, 0.045, 0);
  const parts: THREE.BufferGeometry[] = [palm];
  for (let i = 0; i < 4; i++) {
    const f = new THREE.CapsuleGeometry(0.0098, [0.046, 0.056, 0.06, 0.05][i], 4, 8);
    f.translate(0, 0.036, 0);
    f.rotateZ(0.2 - i * 0.13);
    f.translate(-0.03 + i * 0.02, 0.076, 0.002);
    parts.push(f);
  }
  const thumb = new THREE.CapsuleGeometry(0.0112, 0.036, 4, 8);
  thumb.translate(0, 0.024, 0);
  thumb.rotateZ(-0.85);
  thumb.translate(0.028, 0.026, 0.006);
  parts.push(thumb);
  const geo = mergeGeometries(parts);
  geo.scale(1.25, 1.2, 1.25);
  return geo;
}

/** バットを握った手。バットは Y 軸に沿って手の中を通り、指は +Z 側から巻く */
export function createCelGripGeometry(): THREE.BufferGeometry {
  const palm = new THREE.SphereGeometry(1, 16, 12);
  palm.scale(0.036, 0.045, 0.031);
  palm.translate(0, 0, -0.006);
  const parts: THREE.BufferGeometry[] = [palm];
  for (let i = 0; i < 4; i++) {
    const f = new THREE.CapsuleGeometry(0.0112, 0.036, 4, 8);
    f.rotateZ(Math.PI / 2);
    f.translate(0, -0.031 + i * 0.0205, 0.023);
    parts.push(f);
  }
  const geo = mergeGeometries(parts);
  geo.scale(1.3, 1.12, 1.25);
  return geo;
}

const GLOVE_SCALE = 1.22;

/** グラブ（革の部分）。手首が原点で、-Y へ伸び、捕る面は +Z、親指は +X 側 */
export function createCelGloveGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const palm = new THREE.SphereGeometry(1, 20, 14);
  palm.scale(0.066, 0.066, 0.036);
  palm.translate(0, -0.056, 0.004);
  parts.push(palm);
  const finger = (x: number, y: number, len: number, tilt: number, r: number) => {
    const g = new THREE.CapsuleGeometry(r, len, 5, 10);
    g.scale(1, 1, 0.85);
    g.rotateX(-0.28);
    g.rotateZ(tilt);
    g.translate(x, y, 0.02);
    parts.push(g);
  };
  finger(-0.058, -0.098, 0.058, -0.34, 0.0175);
  finger(-0.032, -0.116, 0.066, -0.16, 0.0185);
  finger(-0.003, -0.121, 0.066, 0.0, 0.0185);
  finger(0.025, -0.113, 0.056, 0.14, 0.0175);
  finger(0.072, -0.074, 0.056, 0.62, 0.021);
  const geo = mergeGeometries(parts);
  geo.scale(GLOVE_SCALE, GLOVE_SCALE, GLOVE_SCALE);
  return geo;
}

/** グラブの網 */
export function createCelWebGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const [y, w] of [[-0.098, 0.046], [-0.116, 0.052], [-0.134, 0.048]]) {
    const b = new THREE.BoxGeometry(w, 0.009, 0.009);
    b.translate(0.058, y, 0.026);
    parts.push(b);
  }
  for (const x of [0.046, 0.066]) {
    const b = new THREE.BoxGeometry(0.008, 0.052, 0.008);
    b.translate(x, -0.114, 0.026);
    parts.push(b);
  }
  const geo = mergeGeometries(parts);
  geo.scale(GLOVE_SCALE, GLOVE_SCALE, GLOVE_SCALE);
  return geo;
}

// ===========================================================================
// 絵（顔・服）
// ===========================================================================
function paint(w: number, h: number, scale: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  return clothSampling(stillTexture(w * scale, h * scale, scaled(scale, draw)));
}

const scaled = (scale: number, draw: (ctx: CanvasRenderingContext2D) => void) => (ctx: CanvasRenderingContext2D) => {
  ctx.scale(scale, scale);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  draw(ctx);
};

export function clothSampling<T extends THREE.Texture>(tex: T): T {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

type Pt = [number, number];
function shape(ctx: CanvasRenderingContext2D, color: string | CanvasGradient, pts: Pt[]) {
  ctx.fillStyle = color;
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fill();
}

export type FaceMood = 'FOCUS' | 'CLENCH';

/** 顔と髪の絵。u=0.5（x=256）が顔の正面、目の高さは頭の中心の少し下 */
export function createAnimeHeadTexture(mood: FaceMood = 'FOCUS', lookX = 0, scale = 2): THREE.CanvasTexture {
  return paint(512, 512, scale, (ctx) => drawAnimeHead(ctx, mood, lookX));
}

/** 頭の絵の canvas（512×512 の scale 倍） */
export const paintHeadCanvas = (scale: number, draw: (ctx: CanvasRenderingContext2D) => void): HTMLCanvasElement => paintCanvas(512 * scale, 512 * scale, scaled(scale, draw));
/** 頭の絵を、決まった描き方で作る */
export const createHeadTexture = (scale: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture => paint(512, 512, scale, draw);

/** 後ろ髪の、毛の流れ */
function hairFlow(ctx: CanvasRenderingContext2D, X: (dx: number) => number): void {
  ctx.strokeStyle = '#4a454c';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (const [a, b] of [[160, 250], [178, 262], [198, 254], [220, 266], [240, 258]]) {
    ctx.moveTo(X(a), b);
    ctx.lineTo(X(a - 5), b + 44);
  }
  ctx.stroke();
}

/** drawAnimeHead を、shapeCelHead で整えた頭に貼る割り当て（正面を広く取る）で描く */
/** flow は毛の流れの色。top は後ろ髪の生え際の高さ（頭の絵の縦。0 がてっぺん、null は髪なし） */
/** adult は監督の頭。耳の後ろまで髪を下ろし、毛の流れを全体に入れる */
export interface HeadBase { skin: string; hair: string; adult?: boolean; /** えり足のほうの色（白髪） */ low?: string; flow?: string; top?: number | null }
/** 監督の後ろ髪の、毛の流れ。てっぺんから、えり足へ */
function adultFlow(ctx: CanvasRenderingContext2D, X: (dx: number) => number, color = '#4a454c', top = 0): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i < 46; i++) {
    const [x, y] = [100 + ((i * 0.7549) % 1) * 154, top + 14 + ((i * 0.5698) % 1) * (336 - top)];
    if (x < 138 && y > 236) continue;
    ctx.moveTo(X(x), y);
    ctx.lineTo(X(x - 2 - (y / 340) * 3), Math.min(364, y + 22 + (i % 4) * 5));
  }
  ctx.stroke();
}

export function drawSpreadHead(ctx: CanvasRenderingContext2D, scale: number, mood: FaceMood, lookX = 0, own?: HeadBase): void {
  const flat = paintHeadCanvas(scale, (c) => drawAnimeHead(c, mood, lookX, own));
  spreadFront(ctx, flat, 512);
  flat.width = flat.height = 0;
}

/** own を渡すと、その肌と髪の色で、目・鼻・口のない頭を描く（目鼻は faceParts の部品を重ねる） */
export function drawAnimeHead(ctx: CanvasRenderingContext2D, mood: FaceMood = 'FOCUS', lookX = 0, own?: HeadBase): void {
  const skinHex = own?.skin ?? CEL_SKIN;
  const hairHex = own?.hair ?? CEL_HAIR;
  ctx.fillStyle = skinHex;
  ctx.fillRect(0, 0, 512, 512);

  if (own) {
    // 前髪ともみあげは、あとで顔の絵から映す。ここでは、耳から後ろの髪だけを描く
    const top = own.top ?? 0;
    let back: string | CanvasGradient = hairHex;
    if (own.low) {
      back = ctx.createLinearGradient(0, 110, 0, 300);
      back.addColorStop(0, hairHex);
      back.addColorStop(1, own.low);
    }
    for (const t of own.top === null ? [] : [-1, 1]) {
      const X = (dx: number) => 256 + t * dx;
      shape(ctx, back, own.adult ? [[X(top ? 99 : 84), top && top + 2], [X(top ? 99 : 90), 232], [X(96), 240], [X(100), 270], [X(107), 298], [X(117), 272], [X(134), 266], [X(139), 322], [X(145), 352], [X(160), 366], [X(200), 374], [X(256), 380], [X(256), top && top + 2], [X(226), top && top + 9], [X(200), top && top + 1], [X(170), top && top + 5], [X(140), top && top - 5], [X(112), top && top - 6]] : [[X(96), 0], [X(95), 232], [X(100), 270], [X(107), 298], [X(117), 272], [X(138), 266], [X(146), 320], [X(158), 344], [X(180), 352], [X(210), 362], [X(256), 366], [X(256), 0]]);
      if (own.adult) adultFlow(ctx, X, own.flow, top);
      else hairFlow(ctx, X);
    }
    return;
  }

  // つばの影（ひたいから眉まで、境目をはっきり）
  ctx.fillStyle = SKIN_SHADE;
  ctx.beginPath();
  ctx.moveTo(120, 150);
  ctx.lineTo(392, 150);
  ctx.lineTo(392, 250);
  ctx.quadraticCurveTo(256, 236, 120, 250);
  ctx.fill();

  // 髪：後頭部と、耳の前のもみあげ
  ctx.fillStyle = hairHex;
  ctx.fillRect(0, 0, 512, 200);
  for (const s of [-1, 1]) {
    const X = (dx: number) => 256 + s * dx;
    shape(ctx, hairHex, [
      [X(84), 190], [X(92), 232], [X(101), 262], [X(106), 298], [X(119), 268], [X(138), 262], [X(146), 320],
      [X(158), 344], [X(180), 352], [X(210), 362], [X(256), 366], [X(256), 180],
    ]);
    hairFlow(ctx, X);
  }

  for (const s of [-1, 1]) {
    ctx.save();
    ctx.translate(256, 0);
    ctx.scale(s, 1);
    ctx.save();
    ctx.translate(31, 268);
    ctx.scale(1.12, 1.02);
    ctx.translate(-31, -268);
    // 白目
    const eye = new Path2D('M 13 271 Q 22 257 37 257 Q 45 258 49 264 Q 42 276 29 277 Q 18 276 13 271 Z');
    ctx.fillStyle = '#ffffff';
    ctx.fill(eye);
    ctx.save();
    ctx.clip(eye);
    ctx.fillStyle = 'rgba(90, 80, 110, 0.35)';
    ctx.fillRect(10, 254, 44, 7);
    const ix = 30 + lookX * s * 4;
    const disc = (c: string, x: number, y: number, r: number) => {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.ellipse(x, y, r * 0.86, r, 0, 0, Math.PI * 2);
      ctx.fill();
    };
    disc('#2a1c16', ix, 266, 10);
    disc('#5a3826', ix, 269.5, 5.8);
    disc('#120c0b', ix, 266, 4.6);
    disc('#ffffff', ix - 3.4 * s, 262, 2.6);
    ctx.restore();
    // 上まぶた（目尻へ太く）・下まぶた・二重
    shape(ctx, CEL_INK, [[10, 272.5], [20, 258], [34, 253.5], [46, 257], [54, 264.5], [47, 263], [36, 259], [24, 261.5]]);
    ctx.strokeStyle = CEL_INK;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(24, 278);
    ctx.quadraticCurveTo(36, 279, 45, 270);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(94, 48, 34, 0.8)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(20, 252.5);
    ctx.quadraticCurveTo(34, 248, 47, 252.5);
    ctx.stroke();
    ctx.restore();
    // 眉（眉間へ下がる）
    const low = mood === 'CLENCH' ? 4 : 0;
    shape(ctx, hairHex, [[7, 246 + low], [9, 256 + low], [33, 248 + low * 0.5], [58, 241], [35, 236.5]]);
    if (mood === 'CLENCH') {
      ctx.strokeStyle = 'rgba(94, 48, 34, 0.9)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(4, 240);
      ctx.lineTo(5, 252);
      ctx.moveTo(24, 303);
      ctx.quadraticCurveTo(33, 322, 31, 340);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 鼻：片側の影と短い線
  shape(ctx, SKIN_SHADE, [[257, 288], [268, 318], [257, 323]]);
  ctx.strokeStyle = '#6d3b29';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(250, 318);
  ctx.quadraticCurveTo(256, 325, 265, 319);
  ctx.stroke();

  if (mood === 'FOCUS') {
    ctx.lineWidth = 2.8;
    ctx.strokeStyle = '#532a20';
    ctx.beginPath();
    ctx.moveTo(233, 356);
    ctx.quadraticCurveTo(256, 351.5, 280, 357);
    ctx.stroke();
    ctx.strokeStyle = SKIN_SHADE;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(246, 371);
    ctx.lineTo(267, 371);
    ctx.stroke();
  } else {
    // 歯を食いしばる
    const mouth = new Path2D('M 229 348 Q 256 341 284 348 Q 283 366 256 368 Q 229 366 229 348 Z');
    ctx.fillStyle = '#ffffff';
    ctx.fill(mouth);
    ctx.strokeStyle = '#b9b3bd';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(230, 357);
    ctx.lineTo(283, 357);
    for (const x of [240, 251, 262, 273]) {
      ctx.moveTo(x, 345);
      ctx.lineTo(x, 367);
    }
    ctx.stroke();
    ctx.strokeStyle = '#532a20';
    ctx.lineWidth = 2.6;
    ctx.stroke(mouth);
  }
}

/** 布のしわ：影の形と、短い主線 */
const FOLD_SHADE = 'rgba(52, 62, 98, 0.17)';
const FOLD_INK = 'rgba(28, 32, 52, 0.62)';
function fold(ctx: CanvasRenderingContext2D, a: Pt, b: Pt, bend: number, width: number, ink = true) {
  const mx = (a[0] + b[0]) / 2;
  const my = (a[1] + b[1]) / 2;
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const nx = -(b[1] - a[1]) / L;
  const ny = (b[0] - a[0]) / L;
  ctx.fillStyle = FOLD_SHADE;
  ctx.beginPath();
  ctx.moveTo(...a);
  ctx.quadraticCurveTo(mx + nx * bend, my + ny * bend, ...b);
  ctx.quadraticCurveTo(mx + nx * (bend + width), my + ny * (bend + width), ...a);
  ctx.fill();
  if (!ink) return;
  ctx.strokeStyle = FOLD_INK;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(...a);
  ctx.quadraticCurveTo(mx + nx * bend, my + ny * bend, a[0] + (b[0] - a[0]) * 0.8 + nx * bend * 0.6, a[1] + (b[1] - a[1]) * 0.8 + ny * bend * 0.6);
  ctx.stroke();
}

function pinstripes(ctx: CanvasRenderingContext2D, color: string, w: number, h: number, count: number, width: number) {
  ctx.fillStyle = color;
  for (let i = 0; i < count; i++) ctx.fillRect(((i + 0.5) * w) / count - width / 2, 0, width, h);
}

function vertical(ctx: CanvasRenderingContext2D, x: number, w: number, y0: number, y1: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(x - w / 2, y0, w, y1 - y0);
}

/** 縦じまの布。fine と wide は、細いしま・太いしまの本数と幅 */
function stripeCloth(ctx: CanvasRenderingContext2D, kind: StripeKind, color: string, w: number, h: number, fine: number, fineW: number, wide: number, wideW: number, twin = color) {
  if (kind === 'PIN') pinstripes(ctx, color, w, h, fine, fineW);
  if (kind === 'WIDE') pinstripes(ctx, color, w, h, wide, wideW);
  if (kind === 'PAIR') {
    // 2本1組。組と組の間は、組の中の間の約4倍
    const n = Math.round(wide * 1.1);
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) vertical(ctx, ((i + 0.5) * w) / n + s * fineW * (twin === color ? 1.5 : 0.65), fineW, 0, h, s < 0 ? color : twin);
  }
  if (kind === 'SHADOW') {
    // 織り方の違いで見える、地の色より少し濃い帯
    ctx.fillStyle = 'rgba(40, 50, 84, 0.1)';
    const n = Math.round(fine * 0.8);
    for (let i = 0; i < n; i++) ctx.fillRect((i * w) / n, 0, w / n / 2, h);
  }
}

/** 胴体の絵の細かさ（1 で 512×512）。背番号ごとに1枚いるので小さくする。倍にしても、アップの背番号と胸で見分けがつかない */
const JERSEY_SCALE = 1;

/**
 * ユニフォームの胴体（createCelTorsoGeometry 用）。x=0/512 が胸の正面、x=256 が背中。
 * @param mirrored 左右反転したリグに貼るとき、背番号が裏返らないように逆向きに描く
 * @param underHex アンダーシャツの色。えりの合わせ目からV字に見せる
 */
export function createJerseyTorsoTexture(
  shirtHex: string,
  lineHex: string,
  pattern: UniformPattern,
  jerseyNumber: number,
  mirrored: boolean,
  numberAspect = 0.46,
  underHex?: string,
): THREE.CanvasTexture {
  return paint(512, 512, JERSEY_SCALE, (ctx) => {
    ctx.fillStyle = shirtHex;
    ctx.fillRect(0, 0, 512, 512);
    const l = linesOf(pattern);
    stripeCloth(ctx, l.stripe, lineHex, 512, 512, 26, 2.1, 16, 5, l.kit?.twin || undefined);
    if (l.kit?.sash) paintSash(ctx, l.kit.sash, mirrored ? -1 : 1);
    const edgeHex = l.kit?.edge ?? lineHex;
    // 首から肩の頂点を通って袖へ続く線と、わきの下からすそへ下りる線（x=128と384が肩とわき）
    for (const x of [128, 384]) {
      for (const b of bands(l.shoulder, lineHex, l.trim, 7, 30, 6)) vertical(ctx, x + b.at, b.w, 0, 150, b.color);
      for (const b of bands(l.side, lineHex, l.trim, 6, l.kit ? 84 : 24, 5)) vertical(ctx, x + b.at, b.w, 170, 512, b.color);
    }
    // 袖の付け根の縫い目に沿う線
    if (l.arm !== '0') {
      ctx.strokeStyle = lineHex;
      ctx.lineWidth = 6;
      for (const s of [-1, 1]) {
        const X = (x: number) => (s > 0 ? x : 512 - x);
        ctx.beginPath();
        ctx.moveTo(X(52), 20);
        ctx.quadraticCurveTo(X(66), 90, X(104), 170);
        if (l.arm === 'B') {
          ctx.moveTo(X(206), 20);
          ctx.quadraticCurveTo(X(190), 90, X(152), 170);
        }
        ctx.stroke();
      }
    }

    // しわ：わきの下と、ベルトの上のたるみ
    for (const s of [-1, 1]) {
      const X = (x: number) => (s > 0 ? x : 512 - x);
      fold(ctx, [X(112), 176], [X(66), 214], 8 * s, 15 * s);
      fold(ctx, [X(118), 214], [X(82), 268], 7 * s, 13 * s);
      fold(ctx, [X(146), 172], [X(188), 206], -8 * s, -14 * s);
      fold(ctx, [X(122), 430], [X(70), 398], 9 * s, 17 * s);
      fold(ctx, [X(96), 476], [X(40), 446], 9 * s, 15 * s);
      fold(ctx, [X(150), 470], [X(196), 430], 9 * s, 16 * s);
      fold(ctx, [X(222), 482], [X(242), 440], 5 * s, 10 * s, false);
      // 肩から首への縫い目
      ctx.strokeStyle = 'rgba(28, 32, 52, 0.4)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(X(52), 26);
      ctx.quadraticCurveTo(X(66), 90, X(104), 168);
      ctx.moveTo(X(206), 26);
      ctx.quadraticCurveTo(X(190), 90, X(152), 168);
      ctx.stroke();
    }
    ctx.fillStyle = FOLD_SHADE;
    ctx.fillRect(0, 499, 512, 13);

    // 前立てとボタン
    ctx.strokeStyle = 'rgba(28, 32, 52, 0.55)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(9, 0);
    ctx.lineTo(9, 512);
    ctx.stroke();
    // 前立ての両わきの線。太い1本は、ボタンの下を通る帯
    const down = l.front === 'H' ? 214 : 512;
    if (l.front === 'T') {
      const [edge, core] = l.trim ? [l.trim, lineHex] : [lineHex, lineHex];
      for (const [x, w] of [[0, 17], [495, 17]]) vertical(ctx, x + w / 2, w, 0, 512, edge);
      for (const [x, w] of [[0, 11], [501, 11]]) vertical(ctx, x + w / 2, w, 0, 512, core);
    } else {
      const second = l.trim ?? lineHex;
      const cols = l.front === '0' ? [] : l.front === '2' ? [lineHex, second] : l.front === '3' ? [lineHex, second, lineHex] : [lineHex];
      cols.forEach((color, i) => {
        for (const x of [15.5 + i * 9, 496.5 - i * 9]) vertical(ctx, x, 5, 0, down, color);
      });
    }
    // 襟ぐり
    const [thin, mid] = l.collar === '1' ? [11, 17.5] : [7, 20];
    for (const b of bands(l.collar, edgeHex, l.trim, thin, 24, 6)) {
      ctx.fillStyle = b.color;
      ctx.fillRect(0, mid + (l.collar === '3' ? 6 : 0) + b.at - b.w / 2, 512, b.w);
    }
    if (underHex) {
      for (const x of [0, 512]) {
        ctx.beginPath();
        // 布は肩へ向かって急に広がるので、まっすぐなV字に見えるように、下ほど強く細める
        [[-81, -2], [-53, 5], [-37, 10], [-21, 19], [-12, 28], [0, 44], [12, 28], [21, 19], [37, 10], [53, 5], [81, -2]].forEach(([dx, y], k) => (k ? ctx.lineTo(x + dx, y) : ctx.moveTo(x + dx, y)));
        ctx.fillStyle = underHex;
        ctx.fill();
        ctx.strokeStyle = CEL_INK;
        ctx.lineWidth = 2.4;
        ctx.stroke();
      }
    }
    for (const y of [92, 172, 252, 332, 412]) {
      for (const x of [0, 512]) {
        ctx.beginPath();
        ctx.ellipse(x, y, 3.6, 7.6, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = 'rgba(28, 32, 52, 0.7)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }

    // 背番号：白布に濃い数字（体に貼ったとき正しい形になるよう、横を縮めて描く）
    if (l.kit) paintKitLetters(ctx, l.kit, jerseyNumber, mirrored ? -numberAspect : numberAspect);
    else if (jerseyNumber > 0) {
      ctx.save();
      ctx.translate(256, 222);
      ctx.scale(mirrored ? -numberAspect : numberAspect, 1);
      ctx.fillStyle = '#fdfdfd';
      ctx.fillRect(-106, -100, 212, 200);
      ctx.strokeStyle = 'rgba(28, 32, 52, 0.55)';
      ctx.lineWidth = 2.2;
      ctx.strokeRect(-106, -100, 212, 200);
      ctx.fillStyle = '#16171d';
      ctx.font = `900 ${jerseyNumber > 9 ? 168 : 186}px "Arial Black", "Helvetica Neue", Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(jerseyNumber), 0, 10, 188);
      ctx.restore();
    }
  });
}

/** 代表の胸の文字・胸番号・背番号。布を付けず、ふちのある文字を直に描く。sx は横の縮め方（裏返して貼るときは負） */
function paintKitLetters(ctx: CanvasRenderingContext2D, kit: UniformKit, no: number, sx: number) {
  const font = (size: number, slant: boolean) => `${slant ? 'italic ' : ''}900 ${size}px ${slant ? '' : 'Rockwell, "Roboto Slab", '}Georgia, serif`;
  const letter = (text: string, x: number, y: number, size: number, turn: number, ink: string, rim: string, slant = false) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.font = font(size, slant);
    ctx.strokeStyle = rim;
    ctx.lineWidth = size * 0.21;
    ctx.strokeText(text, 0, 0);
    ctx.strokeStyle = ctx.fillStyle = ink;
    ctx.lineWidth = size * 0.05;
    ctx.strokeText(text, 0, 0);
    ctx.fillText(text, 0, 0);
    ctx.restore();
  };
  /** 決めた幅に収まる文字の大きさ */
  const fit = (text: string, size: number, slant: boolean) => {
    ctx.font = font(size, slant);
    return size * Math.min(1, 292 / ctx.measureText(text).width);
  };
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  // 胸は絵の左右の端にまたがるので、両方に描く
  for (const x of [0, 512]) {
    ctx.save();
    ctx.translate(x, 0);
    // 文字が、正面から見て脇へ回りこまない幅にする
    ctx.scale(Math.sign(sx) * Math.min(0.46, Math.abs(sx)), 1);
    if (kit.font === 'S') letter(kit.chest, 0, 158, fit(kit.chest, 92, true), -0.1, kit.ink, kit.rim, true);
    else if (kit.font === 'L') letter(kit.chest, 84, 150, 84, 0, kit.ink, kit.rim, true);
    else {
      const size = fit(kit.chest, 76, false);
      ctx.font = font(size, false);
      const all = ctx.measureText(kit.chest).width;
      let at = -all / 2;
      for (const ch of kit.chest) {
        const w = ctx.measureText(ch).width;
        const k = (at + w / 2) / 60;
        letter(ch, at + w / 2, 146 + 5 * k * k, size, k * 0.1, kit.ink, kit.rim);
        ctx.font = font(size, false);
        at += w;
      }
    }
    if (no > 0) letter(String(no), kit.font === 'L' ? -84 : 84, 244, 70, 0, kit.num, kit.numRim);
    ctx.restore();
  }
  ctx.translate(256, 222);
  ctx.scale(sx, 1);
  if (no > 0) letter(String(no), 0, 0, no > 9 ? 172 : 190, 0, kit.num, kit.numRim);
  ctx.restore();
}

/** 選手の右肩と左の脇腹に入る、ぼかした帯。dir は、裏返して貼るとき -1 */
function paintSash(ctx: CanvasRenderingContext2D, color: string, dir: number) {
  for (const x of [0, 512]) {
    ctx.save();
    ctx.translate(x, 0);
    ctx.scale(dir, 1);
    ctx.fillStyle = ctx.shadowColor = color;
    ctx.shadowBlur = 26;
    ctx.beginPath();
    ctx.moveTo(-128, 0);
    ctx.lineTo(-58, 0);
    ctx.quadraticCurveTo(-76, 62, -128, 104);
    ctx.closePath();
    ctx.moveTo(128, 236);
    ctx.quadraticCurveTo(106, 390, 26, 512);
    ctx.lineTo(74, 512);
    ctx.quadraticCurveTo(118, 440, 128, 372);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

/** 半袖。上が肩、下が袖口 */
export function createSleeveTexture(shirtHex: string, lineHex: string, pattern: UniformPattern): THREE.CanvasTexture {
  return paint(256, 256, 1, (ctx) => {
    ctx.fillStyle = shirtHex;
    ctx.fillRect(0, 0, 256, 256);
    paintSleeve(ctx, lineHex, pattern, 0, 256, 1);
  });
}

function paintSleeve(ctx: CanvasRenderingContext2D, lineHex: string, pattern: UniformPattern, y0: number, y1: number, dir: 1 | -1) {
  // dir=1：上が肩
  const Y = (t: number) => (dir > 0 ? y0 + (y1 - y0) * t : y1 - (y1 - y0) * t);
  const l = linesOf(pattern);
  ctx.save();
  ctx.translate(0, y0);
  stripeCloth(ctx, l.stripe, lineHex, 256, y1 - y0, 10, 2.6, 6, 6, l.kit?.twin || undefined);
  ctx.restore();
  for (const x of [64, 192]) for (const b of bands(l.shoulder, lineHex, l.trim, 8, 32, 7)) vertical(ctx, x + b.at, b.w, y0, y1, b.color);
  for (const x of [20, 148]) {
    fold(ctx, [x, Y(0.42)], [x + 62, Y(0.6)], 6, 14);
    fold(ctx, [x + 86, Y(0.66)], [x + 30, Y(0.8)], -6, -12);
  }
  // 袖口の線。t は肩0〜袖口1
  const [thin, mid] = l.sleeve === '1' ? [0.07, 0.895] : l.sleeve === '3' ? [0.05, 0.81] : [0.05, l.sleeve === 'T' ? 0.845 : 0.84];
  for (const s of bands(l.sleeve, l.kit?.edge ?? lineHex, l.trim, thin, 0.17, 0.06)) {
    const [a, b] = [Y(mid + s.at - s.w / 2), Y(mid + s.at + s.w / 2)];
    ctx.fillStyle = s.color;
    ctx.fillRect(0, Math.min(a, b), 256, Math.abs(b - a));
  }
  ctx.fillStyle = 'rgba(28, 32, 52, 0.8)';
  const c = Y(0.985);
  ctx.fillRect(0, Math.min(c, Y(1)), 256, Math.abs(Y(1) - c));
}

/** 1本の筒で作る腕（打者）。上から順に半袖 → アンダーシャツ。cuff は袖口の位置（肩0〜手首1） */
export function createArmTexture(shirtHex: string, lineHex: string, underHex: string, pattern: UniformPattern, cuff: number): THREE.CanvasTexture {
  return paint(256, 512, 1, (ctx) => {
    // 筒の v は肩が 0 なので、絵の下端が肩
    const c = 512 * (1 - cuff);
    ctx.fillStyle = underHex;
    ctx.fillRect(0, 0, 256, 512);
    ctx.fillStyle = shirtHex;
    ctx.fillRect(0, c, 256, 512 - c);
    paintSleeve(ctx, lineHex, pattern, c, 512, -1);
  });
}

function paintPants(ctx: CanvasRenderingContext2D, lineHex: string, pattern: UniformPattern, h: number, sides: number[]) {
  const l = linesOf(pattern);
  stripeCloth(ctx, l.stripe, lineHex, 256, h, 12, 2.4, 8, 5.5, l.kit?.twin || undefined);
  for (const u of sides) {
    for (const b of bands(l.pants, lineHex, l.trim, l.pants === '1' ? 7 : 6, 20, 5)) {
      vertical(ctx, u * 256 + b.at, b.w, 0, h, b.color);
      if (u === 0) vertical(ctx, 256 + b.at, b.w, 0, h, b.color);
    }
  }
}

/** パンツ（太もも・ひざ下で共用）。上が腰側 */
export function createPantsTexture(pantsHex: string, lineHex: string, pattern: UniformPattern): THREE.CanvasTexture {
  return paint(256, 256, 2, (ctx) => {
    ctx.fillStyle = pantsHex;
    ctx.fillRect(0, 0, 256, 256);
    paintPants(ctx, lineHex, pattern, 256, [0.25, 0.75]);
    for (const [x, s] of [[20, 1], [150, 1], [236, -1], [108, -1]] as const) {
      fold(ctx, [x, 22], [x + 34 * s, 62], 5 * s, 11 * s);
      fold(ctx, [x + 6 * s, 196], [x + 46 * s, 178], 6, 11);
      fold(ctx, [x, 236], [x + 40 * s, 222], 5, 9, false);
    }
  });
}

export interface SockLine {
  type: SockType;
  color: string;
  /** 2色目の線 */
  trim?: string;
}
const DEFAULT_SOCK_LINE: SockLine = { type: 'TWO_LINE', color: '#fbfbfd' };

/** ソックスの柄。y0 はパンツのすそ、y1 はくつの上（足首へ向かう向き）。front は、絵の中で正面と真後ろにあたる横の位置（0〜1） */
function paintSock(ctx: CanvasRenderingContext2D, line: SockLine, w: number, y0: number, y1: number, front: readonly number[]) {
  const len = y1 - y0;
  for (const b of sockBands(line.type, line.color, line.trim)) {
    const [a, z] = [y0 + len * b.from, y0 + len * b.to];
    ctx.fillStyle = b.color;
    ctx.fillRect(0, Math.min(a, z), w, Math.abs(z - a));
  }
  ctx.fillStyle = line.color;
  if (line.type === 'SIDE_LINE') {
    for (const u of front) for (const k of [-1, 0, 1]) ctx.fillRect((u + 0.25 + k) * w - w * 0.035, Math.min(y0, y0 + len * 1.6), w * 0.07, Math.abs(len) * 1.6);
  }
  if (line.type === 'STIRRUP') {
    // 足の裏にかけるストッキング。前と後ろが切れこんで、下にはいたソックスが見える
    for (const u of front) {
      for (const k of [-1, 0, 1]) {
        ctx.beginPath();
        ctx.ellipse((u + k) * w, y0 + len * 1.3, w * 0.17, Math.abs(len) * 0.92, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

/** 1本の筒で作る脚（打者）。hem はすその位置（股0〜足首1）、その下はソックス */
export function createLegTexture(pantsHex: string, lineHex: string, sockHex: string, pattern: UniformPattern, hem: number, sockLine: SockLine = DEFAULT_SOCK_LINE): THREE.CanvasTexture {
  return paint(256, 512, 2, (ctx) => {
    const Y = (u: number) => 512 * (1 - u);
    ctx.fillStyle = pantsHex;
    ctx.fillRect(0, 0, 256, 512);
    paintPants(ctx, lineHex, pattern, 512, [0, 0.5]);
    for (const [x, s] of [[18, 1], [146, 1], [238, -1], [110, -1]] as const) {
      fold(ctx, [x, Y(0.05)], [x + 34 * s, Y(0.15)], -5 * s, -11 * s);
      fold(ctx, [x + 4 * s, Y(0.42)], [x + 48 * s, Y(0.46)], -6, -12);
      fold(ctx, [x + 40 * s, Y(0.52)], [x, Y(0.56)], 6, 12);
      fold(ctx, [x, Y(hem - 0.1)], [x + 26 * s, Y(hem - 0.02)], -4 * s, -10 * s);
    }
    ctx.fillStyle = sockHex;
    ctx.fillRect(0, 0, 256, Y(hem));
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, 256, Y(hem));
    ctx.clip();
    paintSock(ctx, sockLine, 256, Y(hem), Y(hem + 0.2), [0.25, 0.75]);
    ctx.restore();
    ctx.fillStyle = 'rgba(20, 22, 34, 0.85)';
    ctx.fillRect(0, Y(hem) - 2, 256, 4);
  });
}

/** ソックス */
export function createSocksTexture(sockHex: string, line: SockLine = DEFAULT_SOCK_LINE): THREE.CanvasTexture {
  return paint(128, 128, 2, (ctx) => {
    ctx.fillStyle = sockHex;
    ctx.fillRect(0, 0, 128, 128);
    paintSock(ctx, line, 128, 22, 104, [0, 0.5]);
    ctx.fillStyle = 'rgba(20, 22, 34, 0.5)';
    ctx.fillRect(0, 22, 128, 5);
  });
}

/** 帽子の縫い目（色に掛け合わせる） */
export function createCapSeamTexture(): THREE.CanvasTexture {
  return paint(384, 128, 2, (ctx) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 384, 128);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i <= 6; i++) {
      ctx.moveTo(i * 64, 0);
      ctx.lineTo(i * 64, 128);
    }
    ctx.moveTo(0, 122);
    ctx.lineTo(384, 122);
    ctx.stroke();
    // つばの付け根の主線と、前の空気穴（正面は左右の端）
    ctx.fillStyle = 'rgba(0, 0, 0, 0.82)';
    for (const s of [-1, 1]) {
      const X = (x: number) => (s > 0 ? x : 384 - x);
      ctx.beginPath();
      ctx.moveTo(X(0), 123.5);
      ctx.lineTo(X(62), 123.5);
      ctx.lineTo(X(74), 128);
      ctx.lineTo(X(0), 128);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(X(31), 52, 2.6, 2.6, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  });
}

/** 審判のシャツ。前立て・胸ポケット */
export function createUmpireShirtTexture(shirtHex: string): THREE.CanvasTexture {
  return paint(512, 512, 2, (ctx) => {
    ctx.fillStyle = shirtHex;
    ctx.fillRect(0, 0, 512, 512);
    for (const s of [-1, 1]) {
      const X = (x: number) => (s > 0 ? x : 512 - x);
      fold(ctx, [X(112), 176], [X(70), 214], 8 * s, 15 * s);
      fold(ctx, [X(120), 440], [X(70), 404], 9 * s, 17 * s);
      fold(ctx, [X(150), 470], [X(196), 430], 9 * s, 16 * s);
    }
    ctx.strokeStyle = 'rgba(28, 32, 52, 0.6)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(9, 0);
    ctx.lineTo(9, 190);
    ctx.lineTo(0, 190);
    ctx.stroke();
    ctx.strokeRect(38, 168, 40, 92);
    ctx.beginPath();
    ctx.moveTo(38, 186);
    ctx.lineTo(78, 186);
    ctx.stroke();
  });
}
