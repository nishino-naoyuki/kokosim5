import * as THREE from 'three';
import type { GroundProfile, Mow } from './groundProfile';
import { paintedDirtDistance } from './groundShape';
import { canvasTexture, seeded } from './meshKit';
import { backWallLength, backWallNear, backWallPoint, computeStadiumBoundaryMetrics, fenceDistance, fencePhis, foulWallAt, type StadiumBoundaryMetrics, type StadiumSpec } from './stadium';

/**
 * 公式戦球場の地面。芝 → 壁ぎわの帯 → 内野の土 の順に、同じ平面へ重ねて描く。
 * 土の形は groundShape.ts の式をそのまま塗るので、打球の判定とずれない。
 */
const HALF = Math.SQRT1_2;
type XZ = [number, number];

const clampPhi = (phi: number) => Math.max(-Math.PI / 4, Math.min(Math.PI / 4, phi));

/** 壁とフェンスの内側の縁。右のポールぎわから、本塁の後ろを回って左のポールぎわまで */
function foulEdge(bm: StadiumBoundaryMetrics, inset: number): XZ[] {
  const pts: XZ[] = [];
  const side = (sign: -1 | 1) => {
    const end = sign < 0 ? bm.leftSideWallEndS : bm.rightSideWallEndS;
    const row: XZ[] = [];
    const at = Array.from({ length: 25 }, (_, i) => end + ((bm.sideWallStartS - end) * i) / 24);
    const line = bm.sideLines?.[sign < 0 ? 0 : 1] ?? bm.foulLine;
    if (line) at.push(...line.map(([s]) => s).filter((s) => s > bm.sideWallStartS && s < end));
    for (const s of at.sort((a, b) => b - a)) {
      const p = foulWallAt(bm, sign, s) - inset;
      row.push([sign * (s + p) * HALF, (-s + p) * HALF]);
    }
    return row;
  };
  pts.push(...side(1));
  for (let i = 1; i < 48; i++) {
    const q = backWallPoint(bm, 1 - i / 48, -inset);
    pts.push([q.x, q.z]);
  }
  pts.push(...side(-1).reverse());
  return pts;
}

/** 地面に敷く面。奥行きを書かず順番だけで重ねるので、遠くから見てもちらつかない */
function lay(geo: THREE.BufferGeometry, mat: THREE.MeshBasicMaterial, order: number): THREE.Mesh {
  mat.side = THREE.DoubleSide;
  if (order > -4) {
    mat.depthWrite = false;
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = -1;
    mat.polygonOffsetUnits = -4;
  }
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.002 + (order + 4) * 0.002;
  mesh.renderOrder = order;
  return mesh;
}

const MOW_GLSL: Record<Mow, string> = {
  NONE: '0.0',
  ROWS: 'band(vGround.y)',
  COLUMNS: 'band(vGround.x)',
  DIAGONAL: 'band((vGround.x + vGround.y) * 0.7071)',
  CHEVRON: 'band((abs(vGround.x) * 0.5 - vGround.y * 0.86))',
  // 本塁から外野へ、縦横のしま
  PLAID: '0.5 * (band(vGround.x) + band(vGround.y))',
  // 本塁を中心にした弧
  ARCS: 'band(length(vGround))',
  CHECKER: '0.5 * (band((vGround.x + vGround.y) * 0.7071) + band((vGround.x - vGround.y) * 0.7071))',
};

/** 壁とフェンスの内側だけを覆う芝生 */
export function buildTurf(spec: StadiumSpec, profile: GroundProfile, artificial: boolean): THREE.Mesh {
  const bm = computeStadiumBoundaryMetrics(spec);
  const shape = new THREE.Shape();
  for (const [i, phi] of fencePhis(spec, bm.outfieldMinPhi, bm.outfieldMaxPhi, 72).entries()) {
    const r = fenceDistance(spec, clampPhi(phi)) + 0.35;
    if (i === 0) shape.moveTo(r * Math.sin(phi), r * Math.cos(phi));
    else shape.lineTo(r * Math.sin(phi), r * Math.cos(phi));
  }
  for (const [x, z] of foulEdge(bm, -0.3)) shape.lineTo(x, -z);

  const base = new THREE.Color(profile.turf);
  const rnd = seeded('turf');
  // 1枚で 24m 四方
  const tex = canvasTexture(1024, 1024, (c) => {
    const tone = new THREE.Color();
    c.fillStyle = base.getStyle();
    c.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 34000; i++) {
      c.fillStyle = tone.copy(base).multiplyScalar(artificial ? 0.8 + rnd() * 0.42 : 0.66 + rnd() * 0.72).getStyle();
      c.globalAlpha = 0.3;
      c.fillRect(rnd() * 1024, rnd() * 1024, 1.5 + rnd() * 1.5, 3 + rnd() * 5);
    }
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1 / 24, 1 / 24);
  tex.anisotropy = 16;
  const { mow, mowIn } = profile;
  const foul = new THREE.Color(profile.foulTurf ?? 0xffffff);
  const tintBy = profile.foulTurf ? new THREE.Vector3(foul.r / base.r, foul.g / base.g, foul.b / base.b) : new THREE.Vector3(1, 1, 1);
  // 動画から拾った色は、階調の変換をかけずにそのまま出す（ほかの面も同じ）
  const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uMow: { value: new THREE.Vector2(mow.w, mow.amp) }, uMowIn: { value: mowIn?.w ?? 1 }, uFoulTint: { value: tintBy }, uPatch: { value: artificial ? 0.025 : 0.085 } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = vec2(position.x, -position.y);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        varying vec2 vGround; uniform vec2 uMow; uniform float uMowIn; uniform vec3 uFoulTint; uniform float uPatch;
        float band(float v) {
          float t = v / uMow.x;
          float w = max(fwidth(t), 0.02);
          float d = abs(fract(t * 0.5) - 0.5) * 2.0;           // 0〜1 の三角波
          return mix(clamp((d - 0.5) / w + 0.5, 0.0, 1.0) * 2.0 - 1.0, 0.0, smoothstep(0.5, 1.5, w));
        }
        float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float soft(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
        }`)
      .replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
        float wear = soft(vGround * 0.09) * 0.6 + soft(vGround * 0.31 + 7.0) * 0.4 - 0.5;
        ${mowIn ? `bool inSquare = abs(-(vGround.x + vGround.y) * 0.7071 - 13.7) < 13.7 && abs(-(-vGround.x + vGround.y) * 0.7071 - 13.7) < 13.7;
        diffuseColor.rgb *= 1.0 + (inSquare ? ${mowIn.amp.toFixed(3)} * (${MOW_GLSL[mowIn.k].replaceAll('band(', 'band((1.0 / uMowIn) * uMow.x * ')}) : uMow.y * (${MOW_GLSL[mow.k]}));` : `diffuseColor.rgb *= 1.0 + uMow.y * (${MOW_GLSL[mow.k]});`}
        diffuseColor.rgb *= vec3(1.0 + uPatch * 1.6 * wear, 1.0 + uPatch * wear, 1.0 + uPatch * 0.5 * wear);
        float foulP = (abs(vGround.x) + vGround.y) * 0.7071;
        diffuseColor.rgb *= mix(vec3(1.0), uFoulTint, smoothstep(6.0, 13.0, foulP));`);
  };
  // 刈り跡の式は球場ごとに違うので、別のプログラムとして扱わせる
  mat.customProgramCacheKey = () => `turf-${mow.k}${mowIn ? `-${mowIn.k}-${mowIn.amp}` : ''}`;
  return lay(new THREE.ShapeGeometry(shape), mat, -4);
}

/** 細かな粒と、ならした跡のある土の模様。1枚で 12m 四方 */
function dirtTexture(color: number, grass: boolean): THREE.CanvasTexture {
  const base = new THREE.Color(color);
  const rnd = seeded(`dirt${color}`);
  const tex = canvasTexture(512, 512, (c) => {
    c.fillStyle = base.getStyle();
    c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 11000; i++) {
      c.fillStyle = base.clone().multiplyScalar(0.72 + rnd() * 0.6).getStyle();
      c.globalAlpha = 0.22;
      c.fillRect(rnd() * 512, rnd() * 512, 1.5, grass ? 4 : 1.5);
    }
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1 / 12, 1 / 12);
  tex.anisotropy = 8;
  return tex;
}

function strip(inner: XZ[], outer: XZ[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const index: number[] = [];
  inner.forEach((a, i) => {
    const b = outer[i];
    pos.push(a[0], -a[1], 0, b[0], -b[1], 0);
    if (i > 0) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(pos.filter((_, i) => i % 3 !== 2), 2));
  geo.setIndex(index);
  return geo;
}

/** 壁ぎわの帯（土、または甲子園の人工芝） */
export function buildTracks(spec: StadiumSpec, t: GroundProfile['track']): THREE.Group {
  const g = new THREE.Group();
  const bm = computeStadiumBoundaryMetrics(spec);
  const mat = new THREE.MeshBasicMaterial({ map: dirtTexture(t.color, Boolean(t.turf)), toneMapped: false });
  const arc = (inset: number): XZ[] => fencePhis(spec, bm.outfieldMinPhi, bm.outfieldMaxPhi, 96).map((phi) => {
    const r = fenceDistance(spec, clampPhi(phi)) - inset;
    return [r * Math.sin(phi), -r * Math.cos(phi)];
  });
  if (t.out > 0) g.add(lay(strip(arc(t.out), arc(-0.1)), mat, -3));
  if (t.turf && !t.noLine) g.add(lay(strip(arc(t.out + 0.1), arc(t.out)), new THREE.MeshBasicMaterial({ color: 0xe9ece6 }), -2));
  if (t.side > 0) {
    // ファウル側は本塁の後ろとで幅が違うので、壁の線から内側へ取る
    const edge = foulEdge(bm, -0.1);
    const inner = edge.map(([x, z]): XZ => {
      const s = (Math.abs(x) - z) * HALF;
      const w = s >= bm.sideWallStartS + 0.2 ? t.side : t.back;
      if (s >= bm.sideWallStartS + 0.2) {
        const p = foulWallAt(bm, x < 0 ? -1 : 1, s) - w;
        return [Math.sign(x) * (s + p) * HALF, (-s + p) * HALF];
      }
      const q = backWallNear(bm, x, z);
      return [q.x - q.nx * w, q.z - q.nz * w];
    });
    g.add(lay(strip(inner, edge), mat, -3));
  }
  return g;
}

/** 本塁の後ろの人工芝に入った、白い文字。客席から外野を向いて読める向き */
export function buildApronText(spec: StadiumSpec, text: string): THREE.Mesh {
  const bm = computeStadiumBoundaryMetrics(spec);
  const half = (text.length * 3.45) / 2 / backWallLength(bm);
  const row = (inset: number): XZ[] => Array.from({ length: 41 }, (_, i) => {
    const q = backWallPoint(bm, 0.5 + half * (i / 20 - 1), -inset);
    return [q.x, q.z];
  });
  const geo = strip(row(4.4), row(1));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: 41 }, (_, i) => [i / 40, 1, i / 40, 0]).flat(), 2));
  const map = canvasTexture(1024, 144, (c) => {
    c.fillStyle = '#f2f4ef';
    c.font = '900 150px Arial, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    [...text].forEach((ch, i) => c.fillText(ch, ((i + 0.5) / text.length) * 1024, 80));
  });
  return lay(geo, new THREE.MeshBasicMaterial({ map, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor }), 0);
}

/** 内野の土。境目までの距離の式を、1枚の絵に塗る */
export function buildInfieldDirt(spec: StadiumSpec, color: number): THREE.Mesh {
  const SIZE = 104;
  const [x0, z0] = [-SIZE / 2, -64];
  const W = 2048;
  const CELLS = 416;
  const px = SIZE / W;
  const dist = new Float32Array((CELLS + 1) ** 2);
  for (let j = 0; j <= CELLS; j++) for (let i = 0; i <= CELLS; i++) {
    dist[j * (CELLS + 1) + i] = paintedDirtDistance(spec, x0 + (SIZE * i) / CELLS, z0 + (SIZE * j) / CELLS);
  }
  const rnd = seeded('infield');
  const grain = Float32Array.from({ length: 256 * 256 }, () => 0.93 + rnd() * 0.14);
  const base = new THREE.Color(color).convertLinearToSRGB();
  const data = new Uint8Array(W * W * 4);
  const diag = 27.431 * HALF;
  for (let j = 0; j < W; j++) {
    const v = ((j + 0.5) / W) * CELLS;
    const [vj, fv] = [Math.floor(v), v - Math.floor(v)];
    const z = z0 + (j + 0.5) * px;
    for (let i = 0; i < W; i++) {
      const u = ((i + 0.5) / W) * CELLS;
      const [ui, fu] = [Math.floor(u), u - Math.floor(u)];
      const k = vj * (CELLS + 1) + ui;
      const d = (dist[k] * (1 - fu) + dist[k + 1] * fu) * (1 - fv) + (dist[k + CELLS + 1] * (1 - fu) + dist[k + CELLS + 2] * fu) * fv;
      if (d > 0.4) {
        // 縁の色がにじまないよう、透明な所も土の色にしておく
        const o = (j * W + i) * 4;
        data[o] = base.r * 255; data[o + 1] = base.g * 255; data[o + 2] = base.b * 255;
        continue;
      }
      const x = x0 + (i + 0.5) * px;
      // 弧に沿ってトンボでならした筋、踏まれて色の変わった打席と塁のまわり
      const ring = Math.hypot(x, z + 18.44);
      const rake = Math.sin(ring * 9 + Math.sin(x * 0.7) * 0.8) * 0.01 + (Math.sin(x * 0.31 + Math.sin(z * 0.23) * 1.7) + Math.sin(z * 0.27 + Math.sin(x * 0.19) * 2.1)) * 0.012;
      const trod = 0.07 * Math.exp(-(x * x + z * z) / 9) + 0.04 * Math.exp(-((Math.abs(x) - diag) ** 2 + (z + diag) ** 2) / 5);
      const tone = (grain[(j & 255) * 256 + (i & 255)] * 0.6 + grain[((j >> 2) & 255) * 256 + ((i >> 2) & 255)] * 0.4) * (1 + rake + trod);
      const o = (j * W + i) * 4;
      data[o] = Math.min(255, base.r * 255 * tone);
      data[o + 1] = Math.min(255, base.g * 255 * tone);
      data[o + 2] = Math.min(255, base.b * 255 * tone);
      data[o + 3] = Math.max(0, Math.min(1, 0.5 - d / 0.09)) * 255;
    }
  }
  const tex = new THREE.DataTexture(data, W, W);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 16;
  tex.needsUpdate = true;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE);
  // 画像の1行目が手前でなく外野側（z の小さい方）
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  geo.translate(0, -(z0 + SIZE / 2), 0);
  // 半透明として扱うと白線より後に描かれて隠してしまうので、不透明の順番のまま縁だけ混ぜる
  return lay(geo, new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor }), -1);
}
