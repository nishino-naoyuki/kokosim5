import * as THREE from 'three';
import {
  type PlayerStyleOptions,
  numToHex,
  createAnimeCelMaterial,
  createCelMesh,
  createJerseyTorsoTexture,
  createSleeveTexture,
  createPantsTexture,
  createSocksTexture,
} from './matchPlayers';
import type { RunnerPosture } from './playDirector';
import { CHATGPT_BATTER_96_FRAMES } from './batterBoneData';

export interface AnimatedBatter3D {
  group: THREE.Group;
  /** 頭（一人称視点の目の位置に使う） */
  headGroup: THREE.Group;
  setFrame: (frameIndex: number) => void;
  setKeyframe: (keyframeIndex: number) => void;
  setPhase: (progress: number) => void;
  setSwingTarget: (plateX: number, plateY: number) => void;
  setRunCycle: (cyclePhase: number, leanRad?: number, strideScale?: number) => void;
  /** 走者としての動き（走る・リード・滑り込み・塁上）。姿勢が変わるときは自動でなめらかにつなぐ */
  setRunnerMotion: (motion: RunnerMotion) => void;
  /** バントの構え。w=0 で今の構えのまま、w=1 で構え切る（連続して呼ぶ） */
  setBuntPose: (w: number) => void;
  /** 今のバットの位置と向き（ワールド座標） */
  getBatWorldTransform: (pos: THREE.Vector3, quat: THREE.Quaternion) => void;
  setBatVisible: (visible: boolean) => void;
  setHandedness: (hands: 'R' | 'L') => void;
  setUniform: (opts: Partial<PlayerStyleOptions>) => void;
  getBatImpactWorldPosition: (targetVec: THREE.Vector3) => THREE.Vector3;
  dispose: () => void;
}

export interface RunnerMotion {
  posture: RunnerPosture;
  cycleRad: number;
  speedMps: number;
  slideP?: number;
  /** 顔を向ける方向（体の正面からの左右の角度 rad） */
  headYaw?: number;
  /** 0 を渡すと補間せずその姿勢にする */
  dtSec: number;
}

type Vec3Arr = [number, number, number];

/** 全身の関節位置と各パーツの向き（リグ座標） */
interface BodyPose {
  pos: Record<
    | 'pelvis' | 'torso' | 'head'
    | 'rHip' | 'rKnee' | 'rAnkle' | 'lHip' | 'lKnee' | 'lAnkle'
    | 'rSh' | 'rEl' | 'rWr' | 'lSh' | 'lEl' | 'lWr'
    | 'rCleat' | 'lCleat',
    Vec3Arr
  >;
  rot: Record<'pelvis' | 'torso' | 'head' | 'rCleat' | 'lCleat', THREE.Quaternion>;
}
const DEG = Math.PI / 180;

/**
 * バッター専用の精悍なアニメ調フェイス・テクスチャ
 * @param isClenched スイング・インパクト時の歯を食いしばる気迫の表情
 */
function createAnimeBatterHeadTexture(skinHex = '#f1c29b', hairHex = '#1c1917', isClenched = false): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // 1. 肌ベース色
  ctx.fillStyle = skinHex;
  ctx.fillRect(0, 0, 512, 512);

  // 2. 側頭部・後頭部の精悍な刈り上げ
  ctx.fillStyle = hairHex;
  ctx.fillRect(0, 0, 512, 188);
  ctx.fillRect(0, 188, 150, 212);
  ctx.fillRect(362, 188, 150, 212);

  // もみあげ
  ctx.beginPath();
  ctx.moveTo(148, 180);
  ctx.lineTo(166, 285);
  ctx.lineTo(148, 295);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(364, 180);
  ctx.lineTo(346, 285);
  ctx.lineTo(364, 295);
  ctx.closePath();
  ctx.fill();

  // 3. ヘルメットのツバ下のシャープなセルアニメ影
  ctx.fillStyle = 'rgba(160, 100, 68, 0.42)';
  ctx.fillRect(148, 175, 216, 52);

  // 4. アニメ調の鋭いキリッとした眉（闘志・集中）
  ctx.strokeStyle = '#18181b';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';

  if (!isClenched) {
    // 集中したキリッとした眉
    ctx.beginPath();
    ctx.moveTo(194, 222);
    ctx.lineTo(242, 236);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(318, 222);
    ctx.lineTo(270, 236);
    ctx.stroke();
  } else {
    // インパクト時：力強くつり上がった気迫の眉
    ctx.beginPath();
    ctx.moveTo(192, 218);
    ctx.lineTo(244, 240);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(320, 218);
    ctx.lineTo(268, 240);
    ctx.stroke();

    // 眉間の力強いシワ
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(250, 228);
    ctx.lineTo(252, 244);
    ctx.moveTo(262, 228);
    ctx.lineTo(260, 244);
    ctx.stroke();
  }

  // 5. アニメ調の鋭い瞳（斜め前方のマウンド・白球を鋭く睨む瞳孔・ハイライト）
  const drawBatterEye = (cx: number, cy: number, lookLeft: boolean) => {
    // 白目
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(cx - 22, cy + 2);
    ctx.quadraticCurveTo(cx, cy - 16, cx + 22, cy + 2);
    ctx.quadraticCurveTo(cx, cy + 14, cx - 22, cy + 2);
    ctx.closePath();
    ctx.fill();

    // 上まぶたの太い黒アイライン（アニメ風）
    ctx.strokeStyle = '#090d16';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(cx - 23, cy + 2);
    ctx.quadraticCurveTo(cx, cy - 16, cx + 23, cy + 2);
    ctx.stroke();

    // 二重まぶたライン
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.65)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx - 16, cy - 12);
    ctx.quadraticCurveTo(cx, cy - 18, cx + 18, cy - 10);
    ctx.stroke();

    // 黒目（右打者は左肩越し＝画面右寄りへ視線を送り、左打者は scale.x=-1 反転で自動的に右肩越し＝マウンドを見据える）
    const eyeOffsetX = lookLeft ? 3 : 0;
    ctx.fillStyle = '#1e1b18';
    ctx.beginPath();
    ctx.arc(cx + eyeOffsetX, cy + 1, 10, 0, Math.PI * 2);
    ctx.fill();

    // 瞳のハイライト（大＋小でアニメ的な輝き）
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx + eyeOffsetX - 3, cy - 2, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + eyeOffsetX + 4, cy + 3, 1.8, 0, Math.PI * 2);
    ctx.fill();
  };

  drawBatterEye(218, 254, true);
  drawBatterEye(294, 254, true);

  // 6. アニメ調の鼻筋とセル影
  ctx.fillStyle = 'rgba(155, 95, 62, 0.6)';
  ctx.beginPath();
  ctx.moveTo(256, 258);
  ctx.lineTo(245, 302);
  ctx.lineTo(258, 305);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(256, 262);
  ctx.lineTo(248, 302);
  ctx.stroke();

  // 7. 口元
  if (!isClenched) {
    // 集中した一文字口
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(234, 338);
    ctx.quadraticCurveTo(256, 334, 278, 338);
    ctx.stroke();
  } else {
    // インパクト時：食いしばった白い歯と叫びの口
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(232, 330, 48, 16, 4);
    ctx.fill();
    ctx.stroke();

    // 歯の噛み合わせライン
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(234, 338);
    ctx.lineTo(278, 338);
    ctx.stroke();
    // 歯の縦筋
    ctx.beginPath();
    ctx.moveTo(246, 330); ctx.lineTo(246, 346);
    ctx.moveTo(256, 330); ctx.lineTo(256, 346);
    ctx.moveTo(266, 330); ctx.lineTo(266, 346);
    ctx.stroke();
  }

  // 頬の気迫の斜線（アニメ的演出）
  ctx.strokeStyle = 'rgba(180, 83, 9, 0.55)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(195, 290); ctx.lineTo(205, 300);
  ctx.moveTo(202, 288); ctx.lineTo(212, 298);
  ctx.moveTo(300, 290); ctx.lineTo(310, 300);
  ctx.moveTo(307, 288); ctx.lineTo(317, 298);
  ctx.stroke();

  // 顎下のセル影
  ctx.fillStyle = 'rgba(155, 95, 62, 0.45)';
  ctx.beginPath();
  ctx.ellipse(256, 395, 65, 24, 0, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 高校球児らしい引き締まった自然なプロポーションの体幹ジオメトリ
 */
function createHighSchoolAthleteTorsoGeometry(radialSegments = 32, heightSegments = 24): THREE.BufferGeometry {
  const profile = [
    { t: 0.00, rx: 0.134, fz: 0.088, bz: 0.108, cz: 0.008 },
    { t: 0.14, rx: 0.142, fz: 0.092, bz: 0.114, cz: 0.008 },
    { t: 0.24, rx: 0.138, fz: 0.088, bz: 0.102, cz: 0.006 },
    { t: 0.38, rx: 0.126, fz: 0.080, bz: 0.090, cz: -0.004 },
    { t: 0.54, rx: 0.142, fz: 0.096, bz: 0.094, cz: -0.008 },
    { t: 0.72, rx: 0.162, fz: 0.108, bz: 0.098, cz: -0.010 },
    { t: 0.88, rx: 0.166, fz: 0.096, bz: 0.088, cz: -0.005 },
    { t: 0.95, rx: 0.145, fz: 0.082, bz: 0.078, cz: 0.000 },
    { t: 1.00, rx: 0.095, fz: 0.072, bz: 0.070, cz: 0.004 },
  ];

  const totalHeight = 0.56;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  function getProfileAt(t: number) {
    if (t <= 0) return profile[0];
    if (t >= 1) return profile[profile.length - 1];
    let i = 0;
    while (i < profile.length - 1 && profile[i + 1].t < t) i++;
    const p0 = profile[i];
    const p1 = profile[i + 1];
    const alpha = (t - p0.t) / (p1.t - p0.t);
    const s = (1 - Math.cos(alpha * Math.PI)) * 0.5;
    return {
      rx: p0.rx + (p1.rx - p0.rx) * s,
      fz: p0.fz + (p1.fz - p0.fz) * s,
      bz: p0.bz + (p1.bz - p0.bz) * s,
      cz: p0.cz + (p1.cz - p0.cz) * s,
    };
  }

  for (let yIdx = 0; yIdx <= heightSegments; yIdx++) {
    const t = yIdx / heightSegments;
    const y = (t - 0.35) * totalHeight;
    const prof = getProfileAt(t);

    for (let xIdx = 0; xIdx <= radialSegments; xIdx++) {
      const u = xIdx / radialSegments;
      const angle = u * Math.PI * 2;
      const sinA = Math.sin(angle);
      const cosA = Math.cos(angle);

      const zRadius = sinA >= 0 ? prof.fz : prof.bz;
      const x = cosA * prof.rx;
      const z = sinA * zRadius + prof.cz;

      positions.push(x, y, z);
      uvs.push(u, t);
      normals.push(cosA, 0, sinA);
    }
  }

  for (let yIdx = 0; yIdx < heightSegments; yIdx++) {
    for (let xIdx = 0; xIdx < radialSegments; xIdx++) {
      const a = yIdx * (radialSegments + 1) + xIdx;
      const b = (yIdx + 1) * (radialSegments + 1) + xIdx;
      const c = (yIdx + 1) * (radialSegments + 1) + (xIdx + 1);
      const d = yIdx * (radialSegments + 1) + (xIdx + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  return geo;
}

/**
 * 腕・脚の1本化（連続スプライン・ダイナミックチューブメッシュ）
 */
function createDynamicContinuousLimb(
  rStart: number,
  rMid: number,
  rEnd: number,
  mat: THREE.Material,
  outlineScale = 1.055,
  tubularSegments = 24,
  radialSegments = 18
) {
  const capSteps = 3;
  const totalRings = capSteps + (tubularSegments + 1) + capSteps;
  const totalVerts = totalRings * (radialSegments + 1);

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices: number[] = [];

  let vIdx = 0;
  for (let i = 0; i < totalRings; i++) {
    const tubeU = Math.max(0, Math.min(1, (i - capSteps) / tubularSegments));
    for (let j = 0; j <= radialSegments; j++) {
      const radV = j / radialSegments;
      uvs[vIdx * 2 + 0] = radV;
      uvs[vIdx * 2 + 1] = tubeU;
      vIdx++;
    }
  }

  for (let i = 0; i < totalRings - 1; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * (radialSegments + 1) + j;
      const b = (i + 1) * (radialSegments + 1) + j;
      const c = (i + 1) * (radialSegments + 1) + (j + 1);
      const d = i * (radialSegments + 1) + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);

  const mainMesh = new THREE.Mesh(geo, mat);

  const outlineMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      uOutlineColor: { value: new THREE.Color(0x0f172a) },
      uOutlineWidth: { value: (outlineScale - 1.0) * 0.08 },
    },
    vertexShader: `
      uniform float uOutlineWidth;
      void main() {
        vec3 norm = normalize(normal);
        vec3 pos = position + norm * uOutlineWidth;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uOutlineColor;
      void main() {
        gl_FragColor = vec4(uOutlineColor, 1.0);
      }
    `,
  });
  const outlineMesh = new THREE.Mesh(geo, outlineMat);

  const meshGroup = new THREE.Group();
  meshGroup.add(mainMesh);
  meshGroup.add(outlineMesh);

  const _vA = new THREE.Vector3();
  const _vB = new THREE.Vector3();
  const _vC = new THREE.Vector3();
  const _bone1 = new THREE.Vector3();
  const _bone2 = new THREE.Vector3();
  const _tan1 = new THREE.Vector3();
  const _tan2 = new THREE.Vector3();

  /** 直近に描いた [付け根, 関節, 先端] */
  const last: [Vec3Arr, Vec3Arr, Vec3Arr] = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];

  function update(start: Vec3Arr, mid: Vec3Arr, end: Vec3Arr) {
    last[0] = [...start];
    last[1] = [...mid];
    last[2] = [...end];
    _vA.set(start[0], start[1], start[2]);
    _vB.set(mid[0], mid[1], mid[2]);
    _vC.set(end[0], end[1], end[2]);

    _bone1.subVectors(_vB, _vA);
    _bone2.subVectors(_vC, _vB);
    _tan1.copy(_bone1).normalize();
    _tan2.copy(_bone2).normalize();

    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    const normAttr = geo.attributes.normal as THREE.BufferAttribute;

    const getRingFrame = (u: number) => {
      const pt = new THREE.Vector3();
      const tan = new THREE.Vector3();
      let r: number;

      if (u < 0.46) {
        const t = u / 0.46;
        pt.lerpVectors(_vA, _vB, t);
        tan.copy(_tan1);
        r = rStart + (rMid - rStart) * t;
      } else if (u <= 0.54) {
        const t = (u - 0.46) / 0.08;
        // 関節部（膝・肘の屈曲点）
        pt.copy(_vB);
        tan.lerpVectors(_tan1, _tan2, t).normalize();
        r = rMid + Math.sin(t * Math.PI) * 0.005;
      } else {
        const t = (u - 0.54) / 0.46;
        pt.lerpVectors(_vB, _vC, t);
        tan.copy(_tan2);
        r = rMid + (rEnd - rMid) * t;
      }

      let nx = -tan.y, ny = tan.x, nz = 0;
      const nLen = Math.hypot(nx, ny, nz);
      const n = nLen > 0.01 ? new THREE.Vector3(nx / nLen, ny / nLen, 0) : new THREE.Vector3(1, 0, 0);
      const bn = new THREE.Vector3().crossVectors(tan, n).normalize();

      return { pt, tan, n, bn, r };
    };

    let writeIdx = 0;
    const writeRing = (
      center: THREE.Vector3,
      n: THREE.Vector3,
      bn: THREE.Vector3,
      tan: THREE.Vector3,
      radius: number,
      hemisphereAngle: number = 0
    ) => {
      const cosH = Math.cos(hemisphereAngle);
      const sinH = Math.sin(hemisphereAngle);
      const effRadius = radius * cosH;
      const offAlongTan = radius * sinH;

      for (let j = 0; j <= radialSegments; j++) {
        const v = (j / radialSegments) * Math.PI * 2;
        const cx = -Math.cos(v);
        const cy = Math.sin(v);

        const nx = cx * n.x + cy * bn.x;
        const ny = cx * n.y + cy * bn.y;
        const nz = cx * n.z + cy * bn.z;

        const px = center.x + nx * effRadius + tan.x * offAlongTan;
        const py = center.y + ny * effRadius + tan.y * offAlongTan;
        const pz = center.z + nz * effRadius + tan.z * offAlongTan;

        posAttr.setXYZ(writeIdx, px, py, pz);
        normAttr.setXYZ(writeIdx, nx * cosH + tan.x * sinH, ny * cosH + tan.y * sinH, nz * cosH + tan.z * sinH);
        writeIdx++;
      }
    };

    const frame0 = getRingFrame(0);
    for (let c = capSteps; c >= 1; c--) {
      const angle = -(c / (capSteps + 0.8)) * (Math.PI * 0.40);
      writeRing(frame0.pt, frame0.n, frame0.bn, frame0.tan, rStart, angle);
    }

    for (let i = 0; i <= tubularSegments; i++) {
      const u = i / tubularSegments;
      const fr = getRingFrame(u);
      writeRing(fr.pt, fr.n, fr.bn, fr.tan, fr.r, 0.0);
    }

    const frame1 = getRingFrame(1);
    for (let c = 1; c <= capSteps; c++) {
      const angle = (c / (capSteps + 0.8)) * (Math.PI * 0.40);
      writeRing(frame1.pt, frame1.n, frame1.bn, frame1.tan, rEnd, angle);
    }

    posAttr.needsUpdate = true;
    normAttr.needsUpdate = true;
  }

  return {
    group: meshGroup,
    geo,
    last,
    update,
    dispose: () => {
      geo.dispose();
      outlineMat.dispose();
    },
  };
}

/**
 * スイング軌跡（バットスウォッシュ / 残像エフェクト）メッシュ
 * スイングの通過した扇状の光の軌跡を白い半透明セル調で描画
 */
function createBatSwingTrail() {
  const maxSegments = 16;
  const positions = new Float32Array((maxSegments + 1) * 2 * 3);
  const uvs = new Float32Array((maxSegments + 1) * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i < maxSegments; i++) {
    const a = i * 2;
    const b = i * 2 + 1;
    const c = (i + 1) * 2;
    const d = (i + 1) * 2 + 1;
    indices.push(a, b, d);
    indices.push(a, d, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color('#ffffff') },
      uRimColor: { value: new THREE.Color('#38bdf8') },
      uOpacity: { value: 0.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec3 uRimColor;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        // vUv.x: 0 (バット根元) 〜 1 (バット先端)
        // vUv.y: 0 (軌跡の末尾・古い) 〜 1 (バット直近・最新)
        float trailFade = smoothstep(0.0, 1.0, vUv.y);
        float widthFade = smoothstep(0.1, 0.9, vUv.x);
        vec3 col = mix(uRimColor, uColor, vUv.x * 0.7 + 0.3);
        float alpha = trailFade * widthFade * uOpacity * 0.75;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.visible = false;

  return {
    mesh,
    geo,
    mat,
    update: (gripPoints: THREE.Vector3[], tipPoints: THREE.Vector3[], opacity: number) => {
      if (opacity <= 0.01 || gripPoints.length < 2) {
        mesh.visible = false;
        return;
      }
      mesh.visible = true;
      mat.uniforms.uOpacity.value = opacity;

      const posAttr = geo.attributes.position as THREE.BufferAttribute;
      const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
      const count = Math.min(gripPoints.length, maxSegments + 1);

      for (let i = 0; i < count; i++) {
        const u = i / (count - 1);
        const grip = gripPoints[i];
        const tip = tipPoints[i];

        // 根元
        posAttr.setXYZ(i * 2 + 0, grip.x, grip.y, grip.z);
        uvAttr.setXY(i * 2 + 0, 0.0, u);

        // 先端
        posAttr.setXYZ(i * 2 + 1, tip.x, tip.y, tip.z);
        uvAttr.setXY(i * 2 + 1, 1.0, u);
      }
      posAttr.needsUpdate = true;
      uvAttr.needsUpdate = true;
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

/**
 * インパクト瞬間のアニメ調スパーク＆衝撃波リング
 */
function createImpactFlashFX() {
  const group = new THREE.Group();

  // 1. 十字光彩（Cross Spark）
  const sparkGeo = new THREE.BufferGeometry();
  const sLen = 0.32;
  const sWidth = 0.038;
  const sparkVerts = new Float32Array([
    // 横ブレード
    -sLen, 0, 0,   sLen, 0, 0,   0, sWidth, 0,
    -sLen, 0, 0,   0, -sWidth, 0,  sLen, 0, 0,
    // 縦ブレード
    0, -sLen, 0,   0, sLen, 0,   sWidth, 0, 0,
    0, -sLen, 0,   -sWidth, 0, 0,  0, sLen, 0,
  ]);
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkVerts, 3));
  const sparkMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const sparkMesh = new THREE.Mesh(sparkGeo, sparkMat);
  group.add(sparkMesh);

  // 2. 衝撃波リング（Shockwave Ring）
  const ringGeo = new THREE.RingGeometry(0.04, 0.26, 32);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  group.add(ringMesh);

  group.visible = false;

  return {
    group,
    setIntensity: (intensity: number, pos: THREE.Vector3) => {
      if (intensity <= 0.01) {
        group.visible = false;
        return;
      }
      group.visible = true;
      group.position.copy(pos);
      sparkMat.opacity = Math.min(1.0, intensity * 1.5);
      sparkMesh.scale.setScalar(0.7 + intensity * 0.8);
      ringMat.opacity = Math.min(0.85, intensity);
      ringMesh.scale.setScalar(0.4 + (1.0 - intensity) * 1.6);
    },
    dispose: () => {
      sparkGeo.dispose();
      sparkMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
    },
  };
}

/**
 * アニメ調打者モデル（ChatGPT 96フレーム骨格完全同期）
 */
export function create3DBatterRig(options: PlayerStyleOptions): AnimatedBatter3D {
  const rootGroup = new THREE.Group();
  const rigRoot = new THREE.Group();
  rootGroup.add(rigRoot);

  let curCapColor = options.capColor;
  let curShirtColor = options.shirtColor ?? 0xf8fafc;
  let curPantsColor = options.pantsColor ?? 0xf8fafc;
  let curUndershirtColor = options.undershirtColor ?? curCapColor;
  let curAccentColor = options.accentColor ?? curCapColor;
  let curJerseyNumber = options.jerseyNumber ?? 4;
  let curUniformPattern: 'NORMAL' | 'PINSTRIPE' | 'ACCENT_LINE' =
    options.uniformPattern ?? 'ACCENT_LINE';
  let isLefty = options.bats === 'L';

  const capHex = numToHex(curCapColor);
  const shirtHex = numToHex(curShirtColor);
  const pantsHex = numToHex(curPantsColor);
  const underHex = numToHex(curUndershirtColor);
  const lineHex = numToHex(curAccentColor);

  // 高品質アニメテクスチャ（通常時＆食いしばり時の2種）
  const headTexFocused = createAnimeBatterHeadTexture('#f1c29b', '#1c1917', false);
  const headTexClenched = createAnimeBatterHeadTexture('#f1c29b', '#1c1917', true);

  let torsoTexRight = createJerseyTorsoTexture(shirtHex, lineHex, curUniformPattern, curJerseyNumber, false, false);
  let torsoTexLeft = createJerseyTorsoTexture(shirtHex, lineHex, curUniformPattern, curJerseyNumber, false, true);
  let sleeveTex = createSleeveTexture(shirtHex, lineHex, curUniformPattern);
  let pantsTex = createPantsTexture(pantsHex, lineHex, curUniformPattern);
  let socksTex = createSocksTexture(underHex, shirtHex);

  // トゥーンセルシェーダーマテリアル
  const helmetMat = createAnimeCelMaterial({ color: capHex });
  const underMat = createAnimeCelMaterial({ color: underHex });
  const pantsMat = createAnimeCelMaterial({ color: 0xffffff, map: pantsTex });
  const shirtPlainMat = createAnimeCelMaterial({ color: 0xffffff, map: sleeveTex });
  const torsoMat = createAnimeCelMaterial({ color: 0xffffff, map: isLefty ? torsoTexLeft : torsoTexRight });
  const socksMat = createAnimeCelMaterial({ color: 0xffffff, map: socksTex });
  const headMat = createAnimeCelMaterial({
    color: 0xffffff,
    map: headTexFocused,
    shadowTint: new THREE.Vector3(0.82, 0.72, 0.68),
  });
  const beltMat = createAnimeCelMaterial({ color: '#18181b' });
  const cleatMat = createAnimeCelMaterial({ color: '#0f172a' });

  // バッティンググローブ・リストバンド・防具マテリアル
  const battingGloveWhiteMat = createAnimeCelMaterial({ color: '#ffffff', shadowTint: new THREE.Vector3(0.85, 0.88, 0.92) });
  const battingGloveAccentMat = createAnimeCelMaterial({ color: '#1e3a8a', shadowTint: new THREE.Vector3(0.6, 0.6, 0.7) });
  const wristbandMat = createAnimeCelMaterial({ color: '#dc2626' }); // 情熱的な赤のリストバンド
  const guardMat = createAnimeCelMaterial({ color: '#1e293b', shadowTint: new THREE.Vector3(0.5, 0.55, 0.65) }); // エルボー＆レッグガード
  const guardTrimMat = createAnimeCelMaterial({ color: '#cbd5e1' });

  const batGoldMat = createAnimeCelMaterial({ color: '#f59e0b', shadowTint: new THREE.Vector3(0.75, 0.55, 0.25) }); // 金属バット（ゴールド）
  const batGripMat = createAnimeCelMaterial({ color: '#f8fafc' }); // 白グリップテープ
  const buckleMat = createAnimeCelMaterial({ color: '#cbd5e1' }); // 銀バックル
  const highlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.82 }); // アニメ光沢線

  // -------------------------------------------------------------------------
  // 1. 足元落ち影
  // -------------------------------------------------------------------------
  const shadowGeo = new THREE.CircleGeometry(0.52, 32);
  const shadowMesh = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.40 }),
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.set(0, 0.015, 0);
  rigRoot.add(shadowMesh);

  // -------------------------------------------------------------------------
  // 2. 体幹（高校球児アスリート曲線美ジオメトリ ＋ 首・前立て・ボタン・襟）
  // -------------------------------------------------------------------------
  const torsoGroup = new THREE.Group();
  torsoGroup.rotation.order = 'YXZ';
  rigRoot.add(torsoGroup);

  const torsoGeo = createHighSchoolAthleteTorsoGeometry(36, 28);
  const torsoMesh = createCelMesh(torsoGeo, torsoMat, 1.055);
  torsoGroup.add(torsoMesh);

  const neckGeo = new THREE.CylinderGeometry(0.068, 0.074, 0.18, 20);
  const neckMesh = createCelMesh(neckGeo, underMat, 1.055);
  neckMesh.position.set(0, 0.22, 0);
  torsoGroup.add(neckMesh);

  // 立体前立て＆立体ボタン
  const placketGeo = new THREE.BoxGeometry(0.026, 0.22, 0.008);
  const placketMesh = createCelMesh(placketGeo, shirtPlainMat, 1.055);
  placketMesh.position.set(0, 0.08, 0.108);
  torsoGroup.add(placketMesh);

  const buttonGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.006, 12);
  buttonGeo.rotateX(Math.PI / 2);
  const buttonMat = createAnimeCelMaterial({ color: '#f8fafc', shadowTint: new THREE.Vector3(0.7, 0.7, 0.75) });
  const btn1 = createCelMesh(buttonGeo, buttonMat, 1.06);
  btn1.position.set(0, 0.14, 0.112);
  const btn2 = createCelMesh(buttonGeo, buttonMat, 1.06);
  btn2.position.set(0, 0.05, 0.112);
  torsoGroup.add(btn1, btn2);

  // 立体Vネック襟
  const vCollarGeo = new THREE.CylinderGeometry(0.088, 0.096, 0.024, 28, 1, true, -Math.PI * 0.42, Math.PI * 0.84);
  const vCollarMesh = createCelMesh(vCollarGeo, shirtPlainMat, 1.06);
  vCollarMesh.position.set(0, 0.205, 0.012);
  vCollarMesh.rotation.x = 0.14;
  torsoGroup.add(vCollarMesh);

  // 骨盤・ベルト・ヒップトランク（体幹と両脚の隙間を完全に埋める一体型野球パンツ骨盤メッシュ）
  const pelvisGroup = new THREE.Group();
  pelvisGroup.rotation.order = 'YXZ';
  rigRoot.add(pelvisGroup);

  const pelvisTrunkGeo = new THREE.CylinderGeometry(0.146, 0.136, 0.16, 32);
  pelvisTrunkGeo.scale(1.16, 1.0, 0.90);
  const pelvisTrunkMesh = createCelMesh(pelvisTrunkGeo, pantsMat, 1.05);
  pelvisTrunkMesh.position.set(0, -0.055, -0.005);
  pelvisGroup.add(pelvisTrunkMesh);

  const pelvisSaddleGeo = new THREE.SphereGeometry(0.138, 24, 18);
  pelvisSaddleGeo.scale(1.22, 0.78, 0.90);
  const pelvisSaddleMesh = createCelMesh(pelvisSaddleGeo, pantsMat, 1.045);
  pelvisSaddleMesh.position.set(0, -0.095, 0.0);
  pelvisGroup.add(pelvisSaddleMesh);

  const beltGeo = new THREE.CylinderGeometry(0.148, 0.148, 0.044, 32);
  beltGeo.scale(1.14, 1.0, 0.88);
  const beltMesh = createCelMesh(beltGeo, beltMat, 1.055);
  beltMesh.position.set(0, 0.018, 0);
  const buckleGeo = new THREE.BoxGeometry(0.042, 0.038, 0.02);
  const buckleMesh = new THREE.Mesh(buckleGeo, buckleMat);
  buckleMesh.position.set(0, 0, 0.134);
  beltMesh.add(buckleMesh);
  pelvisGroup.add(beltMesh);

  // -------------------------------------------------------------------------
  // 3. 腕・脚の1本化（連続スプラインチューブメッシュ）
  // -------------------------------------------------------------------------
  const rArmHelper = createDynamicContinuousLimb(0.072, 0.055, 0.043, shirtPlainMat, 1.055);
  const lArmHelper = createDynamicContinuousLimb(0.072, 0.055, 0.043, shirtPlainMat, 1.055);
  rigRoot.add(rArmHelper.group);
  rigRoot.add(lArmHelper.group);

  const rLegHelper = createDynamicContinuousLimb(0.092, 0.076, 0.052, pantsMat, 1.055);
  const lLegHelper = createDynamicContinuousLimb(0.092, 0.076, 0.052, pantsMat, 1.055);
  rigRoot.add(rLegHelper.group);
  rigRoot.add(lLegHelper.group);

  // -------------------------------------------------------------------------
  // 4. アニメ調バッティンググローブ ＆ リストバンド
  // -------------------------------------------------------------------------
  function createBattingHand(isRight: boolean) {
    const g = new THREE.Group();

    // 手袋本体（白レザーベース）
    const handGeo = new THREE.BoxGeometry(0.068, 0.076, 0.042);
    const handMesh = createCelMesh(handGeo, battingGloveWhiteMat, 1.06);
    g.add(handMesh);

    // 手の甲のプロテクターガードプレート（アクセントカラー）
    const guardPlateGeo = new THREE.BoxGeometry(0.054, 0.052, 0.012);
    const guardPlate = createCelMesh(guardPlateGeo, battingGloveAccentMat, 1.06);
    guardPlate.position.set(0, 0, isRight ? 0.022 : -0.022);
    g.add(guardPlate);

    // 手首のリストバンド（赤：強打者スタイル）
    const wristbandGeo = new THREE.CylinderGeometry(0.048, 0.048, 0.038, 16);
    const wristbandMesh = createCelMesh(wristbandGeo, wristbandMat, 1.06);
    wristbandMesh.position.set(0, -0.045, 0);
    g.add(wristbandMesh);

    return g;
  }

  const rHandGroup = createBattingHand(true);
  const lHandGroup = createBattingHand(false);
  rigRoot.add(rHandGroup);
  rigRoot.add(lHandGroup);

  // -------------------------------------------------------------------------
  // 5. アニメ調プロテクター（エルボーガード ＆ レッグガード）
  // -------------------------------------------------------------------------
  // エルボーガード（投手側の肘に装着：右打者は左肘、左打者は右肘）
  const elbowGuardGroup = new THREE.Group();
  const elbowGuardGeo = new THREE.CylinderGeometry(0.068, 0.074, 0.12, 16, 1, false, -Math.PI * 0.45, Math.PI * 0.9);
  const elbowGuardMesh = createCelMesh(elbowGuardGeo, guardMat, 1.06);
  elbowGuardGroup.add(elbowGuardMesh);
  // エルボーガードのベルト
  const elbowStrapGeo = new THREE.CylinderGeometry(0.070, 0.076, 0.02, 16);
  const elbowStrap = new THREE.Mesh(elbowStrapGeo, guardTrimMat);
  elbowGuardGroup.add(elbowStrap);
  rigRoot.add(elbowGuardGroup);

  // レッグガード（投手側の前足すね〜足の甲に装着）
  const legGuardGroup = new THREE.Group();
  const shinGuardGeo = new THREE.CylinderGeometry(0.088, 0.072, 0.28, 16, 1, false, 0, Math.PI);
  const shinGuardMesh = createCelMesh(shinGuardGeo, guardMat, 1.06);
  shinGuardMesh.position.set(0, 0.14, 0.02);
  legGuardGroup.add(shinGuardMesh);
  // 足の甲ガードフラップ
  const instepGeo = new THREE.BoxGeometry(0.078, 0.095, 0.02);
  const instepMesh = createCelMesh(instepGeo, guardMat, 1.06);
  instepMesh.position.set(0, 0.015, 0.075);
  instepMesh.rotation.x = 0.52;
  legGuardGroup.add(instepMesh);
  rigRoot.add(legGuardGroup);

  // -------------------------------------------------------------------------
  // 6. スパイク（黒＋サイドホワイトライン＆白ソール）
  // -------------------------------------------------------------------------
  function createAnimeCleat() {
    const g = new THREE.Group();
    const cleatGeo = new THREE.CapsuleGeometry(0.052, 0.12, 12, 16);
    cleatGeo.rotateX(Math.PI / 2);
    const cleatMain = createCelMesh(cleatGeo, cleatMat, 1.055);
    g.add(cleatMain);

    // 白い靴底（ソール）
    const soleGeo = new THREE.BoxGeometry(0.108, 0.016, 0.21);
    const soleMat = createAnimeCelMaterial({ color: '#f8fafc' });
    const sole = new THREE.Mesh(soleGeo, soleMat);
    sole.position.set(0, -0.046, 0);
    g.add(sole);

    return g;
  }
  const rCleatGroup = createAnimeCleat();
  const lCleatGroup = createAnimeCleat();
  rigRoot.add(rCleatGroup);
  rigRoot.add(lCleatGroup);

  // -------------------------------------------------------------------------
  // 7. 頭部・ヘルメット（アニメハイライト ＆ 両耳イヤーガード ＆ 立体前髪）
  // -------------------------------------------------------------------------
  const headGroup = new THREE.Group();
  rigRoot.add(headGroup);

  // SphereGeometry は rotateY(-Math.PI/2) で u=0.5（目・眉・鼻・口）が +Z 正面（ツバ・前髪側）と完全一致する！
  const headGeo = new THREE.SphereGeometry(0.120, 32, 24);
  headGeo.rotateY(-Math.PI / 2);
  headGeo.scale(0.95, 1.05, 0.98);
  const headMesh = createCelMesh(headGeo, headMat, 1.055);
  headGroup.add(headMesh);

  // ヘルメットドーム（目元・眉がツバの下から精悍に覗く適切な被り深さ）
  const capDomeGeo = new THREE.SphereGeometry(0.131, 32, 18, 0, Math.PI * 2, 0, Math.PI * 0.58);
  const capDomeMesh = createCelMesh(capDomeGeo, helmetMat, 1.055);
  capDomeMesh.position.set(0, 0.038, -0.004);
  headGroup.add(capDomeMesh);

  // アニメ特有のヘルメット光沢ハイライト（頭頂部〜斜めに走る白い反射光ストライプ）
  const helmetHighlightGeo = new THREE.TorusGeometry(0.132, 0.007, 8, 24, Math.PI * 0.42);
  const helmetHighlightMesh = new THREE.Mesh(helmetHighlightGeo, highlightMat);
  helmetHighlightMesh.rotation.x = Math.PI * 0.45;
  helmetHighlightMesh.rotation.y = -Math.PI * 0.25;
  helmetHighlightMesh.position.set(0.01, 0.088, 0.03);
  headGroup.add(helmetHighlightMesh);

  // ヘルメットバイザー（ツバ）
  const visorGeo = new THREE.CylinderGeometry(0.136, 0.148, 0.020, 24, 1, false, 0, Math.PI * 0.65);
  const visorMesh = createCelMesh(visorGeo, helmetMat, 1.055);
  visorMesh.rotation.y = -Math.PI * 0.325;
  visorMesh.position.set(0, 0.062, 0.092);
  headGroup.add(visorMesh);

  // ツバのエッジの白いアニメ反射ライン
  const visorRimGeo = new THREE.TorusGeometry(0.149, 0.004, 6, 20, Math.PI * 0.62);
  const visorRimMesh = new THREE.Mesh(visorRimGeo, highlightMat);
  visorRimMesh.rotation.x = Math.PI * 0.5;
  visorRimMesh.rotation.z = -Math.PI * 0.31;
  visorRimMesh.position.set(0, 0.055, 0.095);
  headGroup.add(visorRimMesh);

  // ヘルメットの天ボタン
  const capBtnGeo = new THREE.SphereGeometry(0.014, 16, 12);
  const capBtn = createCelMesh(capBtnGeo, helmetMat, 1.055);
  capBtn.position.set(0, 0.166, 0.012);
  headGroup.add(capBtn);

  // ヘルメット正面の立体校章エンブレム
  const emblemGeo = new THREE.BoxGeometry(0.034, 0.036, 0.008);
  const emblemMat = createAnimeCelMaterial({ color: '#f59e0b', shadowTint: new THREE.Vector3(0.7, 0.5, 0.2) });
  const emblemMesh = createCelMesh(emblemGeo, emblemMat, 1.06);
  emblemMesh.position.set(0, 0.104, 0.124);
  emblemMesh.rotation.x = -0.15;
  headGroup.add(emblemMesh);

  // 【立体アニメ前髪パーツ】ヘルメットのツバ下から覗くシャープな毛束
  const bangsGroup = new THREE.Group();
  bangsGroup.position.set(0, 0.022, 0);
  const hairMat = createAnimeCelMaterial({
    color: '#1c1917',
    shadowTint: new THREE.Vector3(0.5, 0.45, 0.5),
  });

  const bangCenterGeo = new THREE.ConeGeometry(0.020, 0.065, 4);
  bangCenterGeo.rotateX(Math.PI);
  bangCenterGeo.scale(1.0, 1.0, 0.45);
  const bangCenter = createCelMesh(bangCenterGeo, hairMat, 1.06);
  bangCenter.position.set(0, 0.036, 0.118);
  bangCenter.rotation.x = 0.20;
  bangsGroup.add(bangCenter);

  const bangLeftGeo = new THREE.ConeGeometry(0.017, 0.055, 4);
  bangLeftGeo.rotateX(Math.PI);
  bangLeftGeo.scale(1.0, 1.0, 0.4);
  const bangLeft = createCelMesh(bangLeftGeo, hairMat, 1.06);
  bangLeft.position.set(-0.038, 0.038, 0.114);
  bangLeft.rotation.x = 0.18;
  bangLeft.rotation.z = -0.24;
  bangsGroup.add(bangLeft);

  const bangRightGeo = new THREE.ConeGeometry(0.017, 0.055, 4);
  bangRightGeo.rotateX(Math.PI);
  bangRightGeo.scale(1.0, 1.0, 0.4);
  const bangRight = createCelMesh(bangRightGeo, hairMat, 1.06);
  bangRight.position.set(0.038, 0.038, 0.114);
  bangRight.rotation.x = 0.18;
  bangRight.rotation.z = 0.24;
  bangsGroup.add(bangRight);

  headGroup.add(bangsGroup);

  // 高校野球規定準拠の両耳イヤーガード（左右対称の曲面耳当てで右打席・左打席どちらも自然な外観）
  const earflapGroup = new THREE.Group();
  for (const side of [-1, 1] as const) {
    const earSideGroup = new THREE.Group();
    const earUpperGeo = new THREE.CylinderGeometry(0.062, 0.072, 0.086, 16, 1, false, 0, Math.PI * 0.85);
    const earUpperMesh = createCelMesh(earUpperGeo, helmetMat, 1.055);
    earUpperMesh.rotation.z = side * Math.PI * 0.5;
    earUpperMesh.position.set(side * 0.074, -0.010, 0.010);
    earSideGroup.add(earUpperMesh);

    const earFlapLowerGeo = new THREE.BoxGeometry(0.022, 0.072, 0.066);
    const earFlapLowerMesh = createCelMesh(earFlapLowerGeo, helmetMat, 1.055);
    earFlapLowerMesh.position.set(side * 0.120, -0.034, 0.016);
    earSideGroup.add(earFlapLowerMesh);
    earflapGroup.add(earSideGroup);
  }
  headGroup.add(earflapGroup);

  // -------------------------------------------------------------------------
  // 8. 金属バット（ゴールドバレル ＋ アニメ光沢線 ＋ 白グリップテープ）
  // -------------------------------------------------------------------------
  const batGroup = new THREE.Group();
  rigRoot.add(batGroup);

  const batBarrelGeo = new THREE.CylinderGeometry(0.034, 0.018, 0.58, 24);
  const batBarrelMesh = createCelMesh(batBarrelGeo, batGoldMat, 1.055);
  batBarrelMesh.position.set(0, 0.48, 0);
  batGroup.add(batBarrelMesh);

  // 金属バットのアニメハイライトライン（バレルに走る白いシャインライン）
  const batShineGeo = new THREE.CylinderGeometry(0.0345, 0.0185, 0.56, 4, 1, false, -0.15, 0.3);
  const batShineMesh = new THREE.Mesh(batShineGeo, highlightMat);
  batShineMesh.position.set(0, 0.48, 0);
  batGroup.add(batShineMesh);

  // バットトップキャップ
  const batTopGeo = new THREE.SphereGeometry(0.034, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5);
  const batTopMesh = createCelMesh(batTopGeo, batGoldMat, 1.055);
  batTopMesh.position.set(0, 0.77, 0);
  batGroup.add(batTopMesh);

  // バットグリップ部
  const batGripGeo = new THREE.CylinderGeometry(0.017, 0.017, 0.28, 16);
  const batGripMesh = createCelMesh(batGripGeo, batGripMat, 1.055);
  batGripMesh.position.set(0, 0.14, 0);
  batGroup.add(batGripMesh);

  // バットノブ
  const batKnobGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.028, 16);
  const batKnobMesh = createCelMesh(batKnobGeo, batGoldMat, 1.055);
  batKnobMesh.position.set(0, 0.0, 0);
  batGroup.add(batKnobMesh);

  // -------------------------------------------------------------------------
  // 9. アニメ演出エフェクト：スイング軌跡 ＆ インパクト閃光
  // -------------------------------------------------------------------------
  const swingTrail = createBatSwingTrail();
  rigRoot.add(swingTrail.mesh);

  const impactFX = createImpactFlashFX();
  rigRoot.add(impactFX.group);

  const _upAxis = new THREE.Vector3(0, 1, 0);
  const _batDir = new THREE.Vector3();
  const _batQ = new THREE.Quaternion();

  // -------------------------------------------------------------------------
  // 10. フレーム適用ロジック（96フレーム完全補間 ＋ 表情・エフェクト連動）
  // -------------------------------------------------------------------------
  // スイング軌跡のサンプリング用履歴
  const trailGripHistory: THREE.Vector3[] = [];
  const trailTipHistory: THREE.Vector3[] = [];

  // 投球コース連動ターゲット（ワールド座標のホームベース通過位置: plateX ∈ [-0.45, +0.45], plateY ∈ [0.35, 1.15]）
  let targetPlateX = 0.0;
  let targetPlateY = 0.76;
  let lastProgress = 0.0;

  function sampleRawJoint(frameFloat: number, joint: string): Vec3Arr {
    const clampedF = Math.max(0, Math.min(95, frameFloat));
    const idx0 = Math.floor(clampedF);
    const idx1 = Math.min(95, idx0 + 1);
    const a = clampedF - idx0;
    const p0 = CHATGPT_BATTER_96_FRAMES[idx0].joints[joint] || [0, 0, 0];
    const p1 = CHATGPT_BATTER_96_FRAMES[idx1].joints[joint] || p0;
    return [
      p0[0] + (p1[0] - p0[0]) * a,
      p0[1] + (p1[1] - p0[1]) * a,
      p0[2] + (p1[2] - p0[2]) * a,
    ];
  }

  const IMPACT_FRAME = 79.5;
  const SWEET_SPOT = 0.56; // グリップ中心から芯までの距離
  const BAT_LEN = 0.80;

  /** コース対応の効き具合：振り出しで 0、インパクトで 1、フォローで 0 */
  function getCourseWeight(frameFloat: number): number {
    if (frameFloat <= 62 || frameFloat >= 87) return 0;
    const u = frameFloat <= IMPACT_FRAME
      ? (frameFloat - 62) / (IMPACT_FRAME - 62)
      : (87 - frameFloat) / (87 - IMPACT_FRAME);
    return u * u * (3 - 2 * u);
  }

  /** 低めの球で腰を落とす量 */
  function getLowPitchSink(frameFloat: number): number {
    return Math.max(0, 0.78 - Math.max(0.38, targetPlateY)) * 0.22 * getCourseWeight(frameFloat);
  }

  /** 打者からベース方向へ測った打点までの横距離（ベース中央で 0.92m） */
  function getAimSide(): number {
    return 0.92 + Math.max(-0.4, Math.min(0.4, isLefty ? -targetPlateX : targetPlateX));
  }

  /** 外角・低めに届かせるため、上体をベース側へ倒す量 */
  function getReachLean(frameFloat: number): number {
    const outside = Math.max(0, getAimSide() - 0.92);
    const low = Math.max(0, 0.78 - targetPlateY);
    return Math.min(0.24, outside * 0.6 + low * 0.3) * getCourseWeight(frameFloat);
  }

  /**
   * グリップとバット先端を求める。姿勢は骨格データのまま使い、
   * インパクト付近だけ芯が実際の打点（plateX, plateY）を通るように手とヘッドを寄せる。
   */
  function computeAdjustedBatEndpoints(frameFloat: number, sinkY: number): { grip: Vec3Arr; tip: Vec3Arr } {
    const g = sampleRawJoint(frameFloat, 'grip');
    const t = sampleRawJoint(frameFloat, 'bat_tip');
    const lean = getReachLean(frameFloat);
    for (const p of [g, t]) {
      p[1] -= sinkY + lean * 0.4;
      p[2] += lean;
    }

    const w = getCourseWeight(frameFloat);
    if (w > 0.001) {
      const g0 = sampleRawJoint(IMPACT_FRAME, 'grip');
      const t0 = sampleRawJoint(IMPACT_FRAME, 'bat_tip');
      const len0 = Math.hypot(t0[0] - g0[0], t0[1] - g0[1], t0[2] - g0[2]) || 1;
      const u0 = [(t0[0] - g0[0]) / len0, (t0[1] - g0[1]) / len0, (t0[2] - g0[2]) / len0];

      // 打点を打者ローカル座標へ（打者はベース中心から横 0.92m、リグは 78° 回転）
      const side = getAimSide();
      const aim = [
        side * Math.cos(78 * DEG),
        Math.max(0.3, Math.min(1.25, targetPlateY)) - 0.02,
        side * Math.sin(78 * DEG),
      ];
      const sinkImpact = getLowPitchSink(IMPACT_FRAME);
      const leanImpact = getReachLean(IMPACT_FRAME);
      const gi = [g0[0], g0[1] - sinkImpact - leanImpact * 0.4, g0[2] + leanImpact];
      const miss = [0, 1, 2].map((i) => aim[i] - (gi[i] + u0[i] * SWEET_SPOT));
      const shift = [miss[0] * 0.3, miss[1] * 0.45, miss[2] * 0.4];
      const v = [0, 1, 2].map((i) => aim[i] - gi[i] - shift[i]);
      const vLen = Math.hypot(v[0], v[1], v[2]) || 1;

      for (let i = 0; i < 3; i++) {
        g[i] += shift[i] * w;
        t[i] += (shift[i] + (v[i] / vLen - u0[i]) * BAT_LEN) * w;
      }
    }

    // バット長を常に一定に保つ
    const d = [t[0] - g[0], t[1] - g[1], t[2] - g[2]];
    const len = Math.hypot(d[0], d[1], d[2]) || 1;
    for (let i = 0; i < 3; i++) t[i] = g[i] + (d[i] / len) * BAT_LEN;
    return { grip: g, tip: t };
  }

  /**
   * 2リンクIK。hint は元データの関節位置で、曲がる向きだけを使う。
   * 届かない目標は end を引き戻して骨の長さを守る。
   */
  function solveTwoBone(start: Vec3Arr, end: Vec3Arr, hint: Vec3Arr, l1: number, l2: number): Vec3Arr {
    const maxR = l1 + l2 - 0.002;
    let d = Math.hypot(end[0] - start[0], end[1] - start[1], end[2] - start[2]) || 1e-5;
    if (d > maxR) {
      for (let i = 0; i < 3; i++) end[i] = start[i] + ((end[i] - start[i]) / d) * maxR;
      d = maxR;
    }
    const u = [0, 1, 2].map((i) => (end[i] - start[i]) / d);
    const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    const mid = [0, 1, 2].map((i) => start[i] + u[i] * a);
    const k = [0, 1, 2].map((i) => hint[i] - mid[i]);
    const dotU = k[0] * u[0] + k[1] * u[1] + k[2] * u[2];
    const p = [0, 1, 2].map((i) => k[i] - dotU * u[i]);
    const pLen = Math.hypot(p[0], p[1], p[2]) || 1;
    return [mid[0] + (p[0] / pLen) * h, mid[1] + (p[1] / pLen) * h, mid[2] + (p[2] / pLen) * h];
  }

  const _bx = new THREE.Vector3();
  const _by = new THREE.Vector3();
  const _bz = new THREE.Vector3();
  const _bm = new THREE.Matrix4();

  /** 左右方向（後ろ側→投手側）と上方向から向きを決める */
  function orient(obj: THREE.Object3D, from: Vec3Arr, to: Vec3Arr, up: Vec3Arr) {
    _by.set(up[0], up[1], up[2]).normalize();
    _bx.set(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    _bx.addScaledVector(_by, -_bx.dot(_by)).normalize();
    _bz.crossVectors(_bx, _by);
    obj.quaternion.setFromRotationMatrix(_bm.makeBasis(_bx, _by, _bz));
  }

  /** 棒状の防具を骨の向き（下→上）に沿わせ、正面を front へ向ける */
  function alignToBone(obj: THREE.Object3D, low: Vec3Arr, high: Vec3Arr, front: THREE.Vector3) {
    _by.set(high[0] - low[0], high[1] - low[1], high[2] - low[2]).normalize();
    _bz.copy(front).addScaledVector(_by, -front.dot(_by)).normalize();
    _bx.crossVectors(_by, _bz);
    obj.quaternion.setFromRotationMatrix(_bm.makeBasis(_bx, _by, _bz));
  }

  const SHOE_PITCH_OFFSET = Math.atan2(0.055, 0.19);
  const _shoeFwd = new THREE.Vector3();
  const _shoeUp = new THREE.Vector3();

  /** 足首→つま先の向きにスパイクを合わせる（軸足の回転・踵上げが見えるように） */
  function placeCleat(cleat: THREE.Group, ankle: Vec3Arr, toe: Vec3Arr) {
    const dx = toe[0] - ankle[0];
    const dz = toe[2] - ankle[2];
    const horiz = Math.hypot(dx, dz) || 1e-5;
    const pitch = Math.atan2(ankle[1] - toe[1], horiz) - SHOE_PITCH_OFFSET;
    const hx = dx / horiz;
    const hz = dz / horiz;
    _shoeFwd.set(hx * Math.cos(pitch), -Math.sin(pitch), hz * Math.cos(pitch));
    _shoeUp.set(hx * Math.sin(pitch), Math.cos(pitch), hz * Math.sin(pitch));
    _bx.crossVectors(_shoeUp, _shoeFwd);
    cleat.quaternion.setFromRotationMatrix(_bm.makeBasis(_bx, _shoeUp, _shoeFwd));
    cleat.position.set(ankle[0], ankle[1], ankle[2]).addScaledVector(_shoeFwd, 0.075).addScaledVector(_shoeUp, -0.031);
  }

  function applyPose(frameIdx0: number, frameIdx1: number, alpha: number) {
    const f0 = CHATGPT_BATTER_96_FRAMES[frameIdx0];
    const f1 = CHATGPT_BATTER_96_FRAMES[frameIdx1];
    const currentFrameFloat = frameIdx0 + alpha;
    const joint = (name: string) => sampleRawJoint(currentFrameFloat, name);
    const rot = (key: keyof typeof f0.rot) => f0.rot[key] + (f1.rot[key] - f0.rot[key]) * alpha;

    const lowPitchSinkY = getLowPitchSink(currentFrameFloat);
    const lowered = (name: string): Vec3Arr => {
      const p = joint(name);
      p[1] -= lowPitchSinkY;
      return p;
    };

    const reachLean = getReachLean(currentFrameFloat);
    const upperBody = (name: string): Vec3Arr => {
      const p = lowered(name);
      p[1] -= reachLean * 0.4;
      p[2] += reachLean;
      return p;
    };

    const pelvis = lowered('pelvis');
    const neck = upperBody('neck');
    const head = upperBody('head');
    const shR = upperBody('shoulder_R');
    const shL = upperBody('shoulder_L');
    const hipR = lowered('hip_R');
    const hipL = lowered('hip_L');
    const akR = joint('ankle_R');
    const akL = joint('ankle_L');
    const toeR = joint('toe_R');
    const toeL = joint('toe_L');

    // ① 骨盤は左右の股関節、胴体は左右の肩と背骨の向きに合わせる
    const spine: Vec3Arr = [neck[0] - pelvis[0], neck[1] - pelvis[1], neck[2] - pelvis[2]];
    const spineLen = Math.hypot(spine[0], spine[1], spine[2]) || 1;
    pelvisGroup.position.set(pelvis[0], pelvis[1] + 0.03, pelvis[2]);
    orient(pelvisGroup, hipR, hipL, [spine[0] * 0.5, spine[1], spine[2] * 0.5]);
    torsoGroup.position.set(
      pelvis[0] + (spine[0] / spineLen) * 0.19,
      pelvis[1] + (spine[1] / spineLen) * 0.19,
      pelvis[2] + (spine[2] / spineLen) * 0.19,
    );
    orient(torsoGroup, shR, shL, spine);

    // ② バットと両手（右手がヘッド寄り、左手がノブ寄り）
    const { grip, tip: batTip } = computeAdjustedBatEndpoints(currentFrameFloat, lowPitchSinkY);
    // 手が届かない分は先に引き戻し、そこからヘッドを打点へ向け直す
    const shMid = [0, 1, 2].map((i) => (shR[i] + shL[i]) * 0.5);
    const reach = Math.hypot(grip[0] - shMid[0], grip[1] - shMid[1], grip[2] - shMid[2]);
    const maxReach = 0.475;
    const courseW = getCourseWeight(currentFrameFloat);
    if (reach > maxReach && courseW > 0) {
      const pull = (1 - maxReach / reach) * courseW;
      for (let i = 0; i < 3; i++) grip[i] -= (grip[i] - shMid[i]) * pull;
    }
    _batDir.set(batTip[0] - grip[0], batTip[1] - grip[1], batTip[2] - grip[2]).normalize();
    _batQ.setFromUnitVectors(_upAxis, _batDir);
    batGroup.quaternion.copy(_batQ);
    const handOnBat = (offset: number): Vec3Arr => [
      grip[0] + _batDir.x * offset,
      grip[1] + _batDir.y * offset,
      grip[2] + _batDir.z * offset,
    ];
    const wrR = handOnBat(0.042);
    const wrL = handOnBat(-0.038);
    const elR = solveTwoBone(shR, wrR, upperBody('elbow_R'), 0.275, 0.255);
    const elL = solveTwoBone(shL, wrL, upperBody('elbow_L'), 0.275, 0.255);

    // 腕の長さで手が引き戻された場合も、バットを手から離さない
    const syncedGripX = (wrR[0] + wrL[0]) * 0.5;
    const syncedGripY = (wrR[1] + wrL[1]) * 0.5;
    const syncedGripZ = (wrR[2] + wrL[2]) * 0.5;
    batGroup.position.set(
      syncedGripX - _batDir.x * 0.10,
      syncedGripY - _batDir.y * 0.10,
      syncedGripZ - _batDir.z * 0.10,
    );
    rHandGroup.position.set(wrR[0], wrR[1], wrR[2]);
    lHandGroup.position.set(wrL[0], wrL[1], wrL[2]);
    rHandGroup.quaternion.copy(_batQ);
    lHandGroup.quaternion.copy(_batQ);

    // ③ 腕・脚
    const knR = solveTwoBone(hipR, akR, joint('knee_R'), 0.43, 0.43);
    const knL = solveTwoBone(hipL, akL, joint('knee_L'), 0.43, 0.43);
    rArmHelper.update(shR, elR, wrR);
    lArmHelper.update(shL, elL, wrL);
    rLegHelper.update(hipR, knR, akR);
    lLegHelper.update(hipL, knL, akL);

    // ④ スパイク
    placeCleat(rCleatGroup, akR, toeR);
    placeCleat(lCleatGroup, akL, toeL);

    // ⑤ 防具（投手側の肘と前足のすね）
    const front = new THREE.Vector3(elL[0] - (shL[0] + wrL[0]) / 2, elL[1] - (shL[1] + wrL[1]) / 2, elL[2] - (shL[2] + wrL[2]) / 2);
    elbowGuardGroup.position.set(elL[0], elL[1], elL[2]);
    alignToBone(elbowGuardGroup, shL, wrL, front);
    legGuardGroup.position.set(akL[0], akL[1], akL[2]);
    front.set(toeL[0] - akL[0], 0, toeL[2] - akL[2]);
    alignToBone(legGuardGroup, akL, knL, front);

    // ⑥ 頭部：構えは投手を見て、インパクトでは打点を見る
    headGroup.position.set(head[0], head[1], head[2]);
    headGroup.rotation.order = 'YXZ';
    headGroup.rotation.set(rot('head_pitch') * DEG, rot('head_yaw') * DEG, 0);
    headMat.uniforms.uMap.value =
      currentFrameFloat >= 70 && currentFrameFloat <= 83 ? headTexClenched : headTexFocused;

    // ⑧ 足元落ち影（骨盤直下）
    shadowMesh.position.set(pelvis[0], 0.015, pelvis[2]);

    // ⑨ アニメ調スイング軌跡（コース連動後のバット軌道に完全一致させる）
    if (currentFrameFloat >= 54 && currentFrameFloat <= 90) {
      const stepFrames = 10;
      trailGripHistory.length = 0;
      trailTipHistory.length = 0;

      for (let f = 0; f <= stepFrames; f++) {
        const pastFrame = Math.max(54, currentFrameFloat - (stepFrames - f) * 1.6);
        const pastSink = getLowPitchSink(pastFrame);
        const pastPts = computeAdjustedBatEndpoints(pastFrame, pastSink);
        trailGripHistory.push(new THREE.Vector3(pastPts.grip[0], pastPts.grip[1], pastPts.grip[2]));
        trailTipHistory.push(new THREE.Vector3(pastPts.tip[0], pastPts.tip[1], pastPts.tip[2]));
      }

      let op = 0;
      if (currentFrameFloat < 79.5) {
        op = (currentFrameFloat - 54) / 25.5;
      } else {
        op = 1.0 - (currentFrameFloat - 79.5) / 10.5;
      }
      swingTrail.update(trailGripHistory, trailTipHistory, Math.max(0, op) * 0.88);
    } else {
      swingTrail.update([], [], 0.0);
    }

    // ⑩ インパクト時の閃光＆衝撃波リング (真のインパクト Frame 79.5 を中心に発光)
    if (currentFrameFloat >= 77 && currentFrameFloat <= 82.5) {
      const impDist = Math.abs(currentFrameFloat - 79.5);
      const intensity = Math.max(0, 1.0 - impDist / 2.8);
      const sweetSpot = new THREE.Vector3(
        syncedGripX + _batDir.x * 0.56,
        syncedGripY + _batDir.y * 0.56,
        syncedGripZ + _batDir.z * 0.56,
      );
      impactFX.setIntensity(intensity, sweetSpot);
    } else {
      impactFX.setIntensity(0, new THREE.Vector3());
    }
  }

  let batVisibleFlag = true;
  let isRunningPose = false;

  // 左右打席の向き調整（自然なオープンスタンス角度：78度）
  function updateHandedness() {
    isRunningPose = false;
    if (isLefty) {
      rigRoot.rotation.y = -78 * DEG;
      rigRoot.scale.x = -1;
      torsoMat.uniforms.uMap.value = torsoTexLeft;
      earflapGroup.position.x = -0.01;
    } else {
      rigRoot.rotation.y = 78 * DEG;
      rigRoot.scale.x = 1;
      torsoMat.uniforms.uMap.value = torsoTexRight;
      earflapGroup.position.x = 0;
    }
    rCleatGroup.rotation.set(0, 0, 0);
    lCleatGroup.rotation.set(0, 0, 0);
    elbowGuardGroup.visible = true;
    legGuardGroup.visible = true;
    batGroup.visible = batVisibleFlag;
  }

  /**
   * 3D全力疾走ランニングフォーム（2リンク定長IK ＋ 非対称スプリント軌道 ＋ 角度ベース腕振り）
   * 進行方向 = rootGroup ローカル +Z
   * @param cyclePhase 連続走行サイクル（ラジアン、2πで左右1歩ずつ）
   * @param leanRad 上体の前傾角度（ラジアン、全力疾走標準 ~0.30、減速ジョグ ~0.12）
   * @param strideScale ストライド幅倍率（全力疾走 1.0〜1.08、ジョグ 0.55）
   */
  function computeRunPose(cyclePhase: number, leanRad = 0.30, strideScale = 1.0): BodyPose {
    const TWO_PI = Math.PI * 2;
    const rawU = ((cyclePhase % TWO_PI) + TWO_PI) % TWO_PI;
    const uL = rawU / TWO_PI; // 0..1
    const uR = (uL + 0.5) % 1.0;

    // 脚リード量に基づく腕・体幹回旋信号（左脚前最遠付近 u≈0.89 で +1、後ろ蹴り出し付近 u≈0.39 で -1）
    const sL = -Math.sin((uL - 0.14) * TWO_PI);

    // 骨盤高さ：片脚ミッドスタンス(u=0.16, 0.66付近)で加重沈み、離地〜滞空(u=0.40, 0.90付近)でわずかに上昇
    const strideClamped = Math.max(0.0, Math.min(1.20, strideScale));
    const bounce = Math.cos((uL - 0.40) * Math.PI * 4) * (0.028 * strideClamped);
    const sinLean = Math.sin(leanRad);
    const cosLean = Math.cos(leanRad);

    // 体幹・骨盤・頭部の配置（停止 stride=0 では自然な直立高 0.90m、疾走時は重心を沈める）
    const pelvisY = 0.90 - 0.025 * Math.min(1.0, strideClamped) + bounce;
    const torsoDx = 0;
    const chestZ = 0.25 * sinLean + 0.02;
    const chestY = pelvisY + 0.40 * cosLean;
    const neckZ = chestZ + 0.19 * sinLean;
    const neckY = chestY + 0.19 * cosLean;
    const headZ = neckZ + 0.14 * sinLean;
    const headY = neckY + 0.17 * cosLean;

    const twist = sL * 0.16 * Math.min(1.0, strideClamped);


    // 非対称スプリント足首ターゲットキーフレーム (u: 0..1)
    // 0.00-0.36: 接地・支持・後方蹴り出し期 / 0.36-1.00: 跳ね上げ・折り畳み通過・膝ドライブ・前伸ばし
    const footKeys: Array<[number, number, number, number]> = [
      // [u, zOffset, ankleY, cleatRotX (+が爪先下 / -が爪先上)]
      [0.00,  0.34, 0.062, -0.18], // Front Strike: 接地瞬間
      [0.16,  0.02, 0.052,  0.02], // Mid Stance: 重心真下で地面を捉える
      [0.34, -0.44, 0.090,  0.65], // Toe-Off: つま先で地面を後ろへ蹴り出す
      [0.46, -0.52, 0.345,  0.96], // Kick-Back: 蹴り上げ頂点（スパイク甲が後ろに流れる）
      [0.64, -0.10, 0.440,  0.34], // Swing Pass: 踵を高く畳んで支持脚の横を通過
      [0.80,  0.32, 0.325, -0.04], // Knee Drive: 膝を高く前へ突き出す
      [0.92,  0.43, 0.145, -0.22], // Reach: 次の接地へ向けて前へ伸びる
      [1.00,  0.34, 0.062, -0.18],
    ];

    const sampleFootTarget = (uPhase: number) => {
      const u = ((uPhase % 1) + 1) % 1;
      for (let i = 0; i < footKeys.length - 1; i++) {
        const k0 = footKeys[i];
        const k1 = footKeys[i + 1];
        if (u >= k0[0] && u <= k1[0]) {
          const span = Math.max(1e-5, k1[0] - k0[0]);
          const t = (u - k0[0]) / span;
          const s = 0.5 - 0.5 * Math.cos(t * Math.PI);
          return {
            z: (k0[1] + (k1[1] - k0[1]) * s) * strideClamped,
            y: 0.052 + (k0[2] - 0.052 + (k1[2] - 0.052 - (k0[2] - 0.052)) * s) * strideClamped,
            cleatRotX: (k0[3] + (k1[3] - k0[3]) * s) * strideClamped,
          };
        }
      }
      return { z: 0.34 * strideClamped, y: 0.062, cleatRotX: -0.18 };
    };

    // 定長2リンク解析IK（大腿 L1=0.43m, 下腿 L2=0.43m、膝を常に前方 +Z へ曲げる）
    const L1 = 0.43;
    const L2 = 0.43;
    const solveLegIK = (uPhase: number, hipX: number) => {
      const hipY = pelvisY - 0.02;
      const hipZ = 0.01;
      const foot = sampleFootTarget(uPhase);

      const dz = foot.z - hipZ;
      const dy = foot.y - hipY;
      const rawDist = Math.hypot(dz, dy);
      const maxReach = L1 + L2 - 0.012;
      const minReach = 0.22;
      const d = Math.max(minReach, Math.min(maxReach, rawDist));

      const scale = rawDist > 1e-5 ? d / rawDist : 1.0;
      const ankleZ = hipZ + dz * scale;
      const ankleY = Math.max(0.05, hipY + dy * scale);
      const adjDz = ankleZ - hipZ;
      const adjDy = ankleY - hipY;
      const adjD = Math.max(minReach, Math.min(maxReach, Math.hypot(adjDz, adjDy)));

      const baseAng = Math.atan2(adjDy, adjDz);
      const cosKnee = Math.max(-1, Math.min(1, (adjD * adjD + L1 * L1 - L2 * L2) / (2 * adjD * L1)));
      const kneeAngle = baseAng + Math.acos(cosKnee);

      const kneeZ = hipZ + L1 * Math.cos(kneeAngle);
      const kneeY = hipY + L1 * Math.sin(kneeAngle);
      const kneeX = hipX * 0.94;
      const ankleX = hipX * 0.90;

      return {
        hip: [hipX, hipY, hipZ] as Vec3Arr,
        knee: [kneeX, kneeY, kneeZ] as Vec3Arr,
        ankle: [ankleX, ankleY, ankleZ] as Vec3Arr,
        cleatRotX: foot.cleatRotX,
      };
    };

    const legL = solveLegIK(uL, 0.125);
    const legR = solveLegIK(uR, -0.125);

    // 定長角度ベース腕振り計算（上腕 0.29m, 前腕 0.26m、後方にしっかり肘を引き、前方は胸前〜顎高さへ振り上げ）
    const upperLen = 0.29;
    const foreLen = 0.26;
    const calcArmByAngle = (swingSig: number, sideSign: number) => {
      const shX = sideSign * (0.195 * Math.cos(twist));
      const shZ = chestZ + 0.03 - sideSign * 0.16 * Math.sin(twist);
      const shY = chestY + 0.08;

      const sig = swingSig * Math.min(1.05, strideClamped);
      const upperPitch = -Math.PI * 0.5 + sig * 0.92;
      const elX = shX + sideSign * (0.050 - sig * 0.036);
      const elY = shY + upperLen * Math.sin(upperPitch);
      const elZ = shZ + upperLen * Math.cos(upperPitch);

      const elbowBend = 0.45 + 1.02 * Math.min(1.0, strideClamped) + sig * 0.32;
      const forePitch = upperPitch + elbowBend;
      const wrX = elX - sideSign * (0.055 + Math.max(0, sig) * 0.045);
      const wrY = elY + foreLen * Math.sin(forePitch);
      const wrZ = elZ + foreLen * Math.cos(forePitch);

      return {
        sh: [shX, shY, shZ] as Vec3Arr,
        el: [elX, elY, elZ] as Vec3Arr,
        wr: [wrX, wrY, wrZ] as Vec3Arr,
      };
    };

    // 左脚前(sL > 0)のとき右腕前(sL)、左腕後ろ(sR)
    const armR = calcArmByAngle(sL, -1);
    const armL = calcArmByAngle(-sL, 1);
    return {
      pos: {
        pelvis: [torsoDx, pelvisY, 0.01],
        torso: [torsoDx, (pelvisY + chestY) * 0.5, chestZ * 0.5],
        head: [0, headY - 0.075, headZ - 0.01],
        rHip: legR.hip, rKnee: legR.knee, rAnkle: legR.ankle,
        lHip: legL.hip, lKnee: legL.knee, lAnkle: legL.ankle,
        rSh: armR.sh, rEl: armR.el, rWr: armR.wr,
        lSh: armL.sh, lEl: armL.el, lWr: armL.wr,
        rCleat: [legR.ankle[0], Math.max(0.042, legR.ankle[1] - 0.018), legR.ankle[2] + 0.04],
        lCleat: [legL.ankle[0], Math.max(0.042, legL.ankle[1] - 0.018), legL.ankle[2] + 0.04],
      },
      rot: {
        pelvis: quatOf(leanRad * 0.42, -twist * 0.65, 0),
        torso: quatOf(leanRad, twist, 0),
        head: quatOf(-0.04, twist * 0.18, 0),
        rCleat: quatOf(legR.cleatRotX, 0, 0),
        lCleat: quatOf(legL.cleatRotX, 0, 0),
      },
    };
  }

  function quatOf(x: number, y: number, z: number): THREE.Quaternion {
    return new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
  }

  interface PostureSpec {
    pelvis: Vec3Arr;
    /** 上体の前傾（負で後ろへ倒れる） */
    lean: number;
    roll?: number;
    pelvisPitch?: number;
    headPitch?: number;
    headYaw?: number;
    ankleR: Vec3Arr;
    ankleL: Vec3Arr;
    kneeR: Vec3Arr;
    kneeL: Vec3Arr;
    wristR: Vec3Arr;
    wristL: Vec3Arr;
    elbowR: Vec3Arr;
    elbowL: Vec3Arr;
    footR?: [number, number];
    footL?: [number, number];
  }

  /** 手足の先の位置から全身を組み立てる（膝・肘は曲がる向きだけ指定） */
  function buildPosture(sp: PostureSpec): BodyPose {
    const roll = sp.roll ?? 0;
    const up = new THREE.Vector3(-Math.sin(roll), Math.cos(sp.lean) * Math.cos(roll), Math.sin(sp.lean)).normalize();
    const at = (d: number): Vec3Arr => [sp.pelvis[0] + up.x * d, sp.pelvis[1] + up.y * d, sp.pelvis[2] + up.z * d];
    const chest = at(0.46);
    const sideX = Math.cos(roll);
    const sideY = Math.sin(roll);
    const rSh: Vec3Arr = [chest[0] - 0.195 * sideX, chest[1] - 0.195 * sideY, chest[2]];
    const lSh: Vec3Arr = [chest[0] + 0.195 * sideX, chest[1] + 0.195 * sideY, chest[2]];
    const rHip: Vec3Arr = [sp.pelvis[0] - 0.115, sp.pelvis[1] - 0.02, sp.pelvis[2]];
    const lHip: Vec3Arr = [sp.pelvis[0] + 0.115, sp.pelvis[1] - 0.02, sp.pelvis[2]];
    const rAnkle: Vec3Arr = [...sp.ankleR];
    const lAnkle: Vec3Arr = [...sp.ankleL];
    const rWr: Vec3Arr = [...sp.wristR];
    const lWr: Vec3Arr = [...sp.wristL];
    const rKnee = solveTwoBone(rHip, rAnkle, sp.kneeR, 0.43, 0.43);
    const lKnee = solveTwoBone(lHip, lAnkle, sp.kneeL, 0.43, 0.43);
    const rEl = solveTwoBone(rSh, rWr, sp.elbowR, 0.29, 0.26);
    const lEl = solveTwoBone(lSh, lWr, sp.elbowL, 0.29, 0.26);
    const [frP, frY] = sp.footR ?? [0, 0];
    const [flP, flY] = sp.footL ?? [0, 0];
    const cleat = (a: Vec3Arr, pitch: number, yaw: number): Vec3Arr => [
      a[0] + Math.sin(yaw) * 0.05 * Math.cos(pitch),
      Math.max(0.042, a[1] - 0.018 - Math.sin(pitch) * 0.04),
      a[2] + Math.cos(yaw) * 0.05 * Math.cos(pitch),
    ];
    return {
      pos: {
        pelvis: sp.pelvis, torso: at(0.2), head: at(0.7),
        rHip, rKnee, rAnkle, lHip, lKnee, lAnkle, rSh, rEl, rWr, lSh, lEl, lWr,
        rCleat: cleat(rAnkle, frP, frY), lCleat: cleat(lAnkle, flP, flY),
      },
      rot: {
        pelvis: quatOf(sp.pelvisPitch ?? sp.lean * 0.5, 0, roll * 0.5),
        torso: quatOf(sp.lean, 0, roll),
        head: quatOf(sp.headPitch ?? 0, sp.headYaw ?? 0, 0),
        rCleat: quatOf(frP, frY, 0),
        lCleat: quatOf(flP, flY, 0),
      },
    };
  }

  function computePosture(m: RunnerMotion): BodyPose {
    const headYaw = Math.max(-1.25, Math.min(1.25, m.headYaw ?? 0));
    if (m.posture === 'RUN') {
      const v = Math.max(0, m.speedMps);
      const stride = Math.min(1.06, 0.14 + (v / 8.4) * 0.9);
      // 加速中ほど深く、流して走るほど上体を起こす
      return computeRunPose(m.cycleRad, 0.05 + 0.25 * Math.min(1, v / 8), stride);
    }
    if (m.posture === 'SLIDE') {
      // 足からの滑り込み：右足を塁へ伸ばし、左足は折って尻の下、両手は上げる
      const p = Math.max(0, Math.min(1, m.slideP ?? 1));
      const down = Math.min(1, p / 0.34);
      const e = down * down * (3 - 2 * down);
      const py = 0.74 - 0.56 * e;
      return buildPosture({
        pelvis: [0, py, -0.06 * e], lean: 0.1 - 1.02 * e, roll: 0.1 * e, pelvisPitch: -0.62 * e,
        headPitch: 0.1 + 0.2 * e, headYaw: 0,
        ankleR: [-0.1, 0.12 + 0.06 * Math.sin(p * Math.PI), 0.42 + 0.36 * e], kneeR: [-0.12, 1.0, 0.4],
        ankleL: [-0.14 * e + 0.1 * (1 - e), 0.09, 0.2 + 0.12 * e], kneeL: [0.9, 0.2, 0.45],
        wristR: [-0.62, py + 0.4 + 0.12 * e, -0.3], elbowR: [-0.7, py, -0.5],
        wristL: [0.52, py + 0.3 + 0.2 * e, -0.3], elbowL: [0.6, py, -0.5],
        footR: [-0.75 * e, 0], footL: [0.5 * e, 1.1 * e],
      });
    }
    if (m.posture === 'LEAD' || m.posture === 'SHUFFLE') {
      // 膝を曲げて手を前に垂らす。横歩きでは左右の足を交互に寄せて開く
      const step = m.posture === 'SHUFFLE' ? Math.sin(m.cycleRad) : 0;
      const sway = m.posture === 'LEAD' ? Math.sin(m.cycleRad * 0.8) * 0.02 : 0;
      const open = 0.36 + step * 0.13;
      const hop = m.posture === 'SHUFFLE' ? Math.max(0, Math.cos(m.cycleRad)) * 0.05 : 0;
      return buildPosture({
        pelvis: [sway, 0.71 + hop * 0.5, -0.1], lean: 0.62, pelvisPitch: 0.34, headPitch: 0.02, headYaw,
        ankleR: [-open, 0.055 + hop, 0], ankleL: [open, 0.055 + hop * 0.4, 0],
        kneeR: [-0.45, 0.5, 0.9], kneeL: [0.45, 0.5, 0.9],
        wristR: [-0.24 - step * 0.05, 0.6, 0.36], wristL: [0.24 + step * 0.05, 0.6, 0.36],
        elbowR: [-0.6, 0.8, -0.1], elbowL: [0.6, 0.8, -0.1],
        footR: [0, -0.3], footL: [0, 0.3],
      });
    }
    if (m.posture === 'TAG_UP') {
      // 塁に後ろ足を掛け、打球を肩越しに見る
      return buildPosture({
        pelvis: [0, 0.74, 0.08], lean: 0.56, pelvisPitch: 0.3, headPitch: -0.12, headYaw,
        ankleR: [-0.12, 0.12, -0.34], ankleL: [0.12, 0.055, 0.34],
        kneeR: [-0.14, 0.4, 0.8], kneeL: [0.14, 0.6, 1.2],
        wristR: [-0.3, 0.86, 0.36], wristL: [0.28, 0.78, -0.24],
        elbowR: [-0.5, 0.7, -0.1], elbowL: [0.5, 0.9, -0.6],
        footR: [0.55, -0.1], footL: [0, 0.05],
      });
    }
    // STAND：腰に手を当てて息を整える
    const breath = Math.sin(m.cycleRad) * 0.006;
    return buildPosture({
      pelvis: [0.02, 0.885 + breath, 0], lean: 0.07, headPitch: -0.02, headYaw,
      ankleR: [-0.17, 0.055, 0.02], ankleL: [0.16, 0.055, -0.03],
      kneeR: [-0.2, 0.5, 0.6], kneeL: [0.2, 0.5, 0.6],
      wristR: [-0.21, 0.97 + breath, 0.05], wristL: [0.21, 0.97 + breath, 0.05],
      elbowR: [-0.75, 1.05, -0.25], elbowL: [0.75, 1.05, -0.25],
      footR: [0, -0.2], footL: [0, 0.2],
    });
  }

  function enterRunningRig() {
    if (isRunningPose) return;
    isRunningPose = true;
    rigRoot.rotation.y = 0;
    rigRoot.scale.x = 1;
    torsoMat.uniforms.uMap.value = torsoTexRight;
    earflapGroup.position.x = 0;
  }

  /** いま画面に出ている姿勢を、走者用の座標系（group 直下）で写し取る */
  function captureBodyPose(): BodyPose {
    const m = rigRoot.matrix.compose(rigRoot.position, rigRoot.quaternion, rigRoot.scale);
    const mirrored = rigRoot.scale.x < 0;
    const pt = (v: Vec3Arr): Vec3Arr => {
      const q = new THREE.Vector3(v[0], v[1], v[2]).applyMatrix4(m);
      return [q.x, q.y, q.z];
    };
    const qt = (q: THREE.Quaternion): THREE.Quaternion => {
      const local = mirrored ? new THREE.Quaternion(q.x, -q.y, -q.z, q.w) : q.clone();
      return local.premultiply(rigRoot.quaternion);
    };
    const v3 = (o: THREE.Object3D): Vec3Arr => [o.position.x, o.position.y, o.position.z];
    // 左打席は鏡映しなので、左右の手足を入れ替えて読む
    const [ra, la] = mirrored ? [lArmHelper, rArmHelper] : [rArmHelper, lArmHelper];
    const [rl, ll] = mirrored ? [lLegHelper, rLegHelper] : [rLegHelper, lLegHelper];
    const [rc, lc] = mirrored ? [lCleatGroup, rCleatGroup] : [rCleatGroup, lCleatGroup];
    return {
      pos: {
        pelvis: pt(v3(pelvisGroup)), torso: pt(v3(torsoGroup)), head: pt(v3(headGroup)),
        rHip: pt(rl.last[0]), rKnee: pt(rl.last[1]), rAnkle: pt(rl.last[2]),
        lHip: pt(ll.last[0]), lKnee: pt(ll.last[1]), lAnkle: pt(ll.last[2]),
        rSh: pt(ra.last[0]), rEl: pt(ra.last[1]), rWr: pt(ra.last[2]),
        lSh: pt(la.last[0]), lEl: pt(la.last[1]), lWr: pt(la.last[2]),
        rCleat: pt(v3(rc)), lCleat: pt(v3(lc)),
      },
      rot: {
        pelvis: qt(pelvisGroup.quaternion), torso: qt(torsoGroup.quaternion), head: qt(headGroup.quaternion),
        rCleat: qt(rc.quaternion), lCleat: qt(lc.quaternion),
      },
    };
  }

  /** 2つの姿勢の中間。手足は骨の長さを保つように膝・肘を解き直す */
  function mixBodyPose(a: BodyPose, b: BodyPose, w: number): BodyPose {
    const pos = {} as BodyPose['pos'];
    for (const k of Object.keys(b.pos) as Array<keyof BodyPose['pos']>) {
      pos[k] = [0, 1, 2].map((i) => a.pos[k][i] + (b.pos[k][i] - a.pos[k][i]) * w) as Vec3Arr;
    }
    pos.rKnee = solveTwoBone(pos.rHip, pos.rAnkle, pos.rKnee, 0.43, 0.43);
    pos.lKnee = solveTwoBone(pos.lHip, pos.lAnkle, pos.lKnee, 0.43, 0.43);
    pos.rEl = solveTwoBone(pos.rSh, pos.rWr, pos.rEl, 0.285, 0.258);
    pos.lEl = solveTwoBone(pos.lSh, pos.lWr, pos.lEl, 0.285, 0.258);
    const rot = {} as BodyPose['rot'];
    for (const k of Object.keys(b.rot) as Array<keyof BodyPose['rot']>) rot[k] = a.rot[k].clone().slerp(b.rot[k], w);
    return { pos, rot };
  }

  function writeBodyPose(p: BodyPose) {
    enterRunningRig();
    const set = (o: THREE.Object3D, v: Vec3Arr) => o.position.set(v[0], v[1], v[2]);
    set(pelvisGroup, p.pos.pelvis);
    pelvisGroup.quaternion.copy(p.rot.pelvis);
    set(torsoGroup, p.pos.torso);
    torsoGroup.quaternion.copy(p.rot.torso);
    set(headGroup, p.pos.head);
    headGroup.quaternion.copy(p.rot.head);
    headMat.uniforms.uMap.value = headTexFocused;
    rLegHelper.update(p.pos.rHip, p.pos.rKnee, p.pos.rAnkle);
    lLegHelper.update(p.pos.lHip, p.pos.lKnee, p.pos.lAnkle);
    rArmHelper.update(p.pos.rSh, p.pos.rEl, p.pos.rWr);
    lArmHelper.update(p.pos.lSh, p.pos.lEl, p.pos.lWr);
    set(rCleatGroup, p.pos.rCleat);
    rCleatGroup.quaternion.copy(p.rot.rCleat);
    set(lCleatGroup, p.pos.lCleat);
    lCleatGroup.quaternion.copy(p.rot.lCleat);
    set(rHandGroup, p.pos.rWr);
    set(lHandGroup, p.pos.lWr);
    rHandGroup.rotation.set(0, 0, 0);
    lHandGroup.rotation.set(0, 0, 0);
    elbowGuardGroup.visible = false;
    legGuardGroup.visible = false;
    shadowMesh.position.set(p.pos.pelvis[0], 0.015, p.pos.pelvis[2]);
    batGroup.visible = false;
    swingTrail.update([], [], 0.0);
    impactFX.setIntensity(0, new THREE.Vector3());
  }

  function applyRunPose(cyclePhase: number, leanRad = 0.30, strideScale = 1.0) {
    lastPosture = null;
    writeBodyPose(computeRunPose(cyclePhase, leanRad, strideScale));
  }

  let lastPosture: RunnerPosture | null = null;
  let blendFrom: BodyPose | null = null;
  let blendFromYaw = 0;
  let blendT = 0;
  let blendSec = 0.2;

  function setRunnerMotion(m: RunnerMotion) {
    if (m.posture === 'BATTING') return;
    const target = computePosture(m);
    if (m.dtSec <= 0) {
      lastPosture = m.posture;
      blendFrom = null;
      prevGroupYaw = rootGroup.rotation.y;
      writeBodyPose(target);
      return;
    }
    if (m.posture !== lastPosture) {
      // 打ち終わりから走り出すときは長めに、滑り込みは素早くつなぐ
      blendSec = !isRunningPose ? 0.34 : m.posture === 'SLIDE' ? 0.12 : 0.24;
      blendFrom = captureBodyPose();
      blendFromYaw = prevGroupYaw;
      blendT = 0;
      lastPosture = m.posture;
    }
    if (blendFrom) {
      blendT += m.dtSec / blendSec;
      if (blendT >= 1) {
        blendFrom = null;
      } else {
        const e = blendT * blendT * (3 - 2 * blendT);
        // 体の向きが変わっていく間も、写し取った姿勢は元の向きのまま残す
        const from = rotateBodyPose(blendFrom, blendFromYaw - rootGroup.rotation.y);
        writeBodyPose(mixBodyPose(from, target, e));
        prevGroupYaw = rootGroup.rotation.y;
        return;
      }
    }
    writeBodyPose(target);
    prevGroupYaw = rootGroup.rotation.y;
  }
  let prevGroupYaw = 0;

  let buntFrom: BodyPose | null = null;
  let buntBatFrom: THREE.Quaternion | null = null;
  /** 投手に正対し、バットを寝かせて打点の高さに出す */
  function setBuntPose(w: number) {
    if (!buntFrom) {
      buntFrom = captureBodyPose();
      buntBatFrom = batGroup.getWorldQuaternion(new THREE.Quaternion())
        .premultiply(rootGroup.getWorldQuaternion(new THREE.Quaternion()).invert());
    }
    const boxX = isLefty ? 0.92 : -0.92;
    // 体の正面（投手方向 -Z）を +Z とみなした座標で組み立て、最後に半回転させる
    const sideOut = isLefty ? 1 : -1;
    const h = Math.max(0.55, Math.min(1.15, targetPlateY));
    const px = -(boxX * 0.18);
    const barrel: Vec3Arr = [-(targetPlateX - boxX), h, 0.5];
    const grip: Vec3Arr = [barrel[0] - sideOut * 0.62, h - 0.05, 0.36];
    const mid: Vec3Arr = [barrel[0] - sideOut * 0.26, h - 0.03, 0.43];
    const rightIsTop = !isLefty;
    const target = rotateBodyPose(buildPosture({
      pelvis: [px, 0.7, -0.06], lean: 0.42 + (0.85 - h) * 0.5, pelvisPitch: 0.2, headPitch: 0.12, headYaw: 0,
      ankleR: [px - 0.27, 0.055, rightIsTop ? 0.02 : 0.12], ankleL: [px + 0.27, 0.055, rightIsTop ? 0.12 : 0.02],
      kneeR: [px - 0.35, 0.5, 0.9], kneeL: [px + 0.35, 0.5, 0.9],
      wristR: rightIsTop ? mid : grip, wristL: rightIsTop ? grip : mid,
      elbowR: [px - 0.6, 0.7, 0.0], elbowL: [px + 0.6, 0.7, 0.0],
      footR: [0, -0.15], footL: [0, 0.15],
    }), Math.PI);
    const e = w * w * (3 - 2 * w);
    writeBodyPose(mixBodyPose(buntFrom, target, e));
    lastPosture = null;
    const dir = new THREE.Vector3(-(barrel[0] - grip[0]), barrel[1] - grip[1], -(barrel[2] - grip[2])).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    batGroup.quaternion.copy(buntBatFrom!).slerp(q, e);
    const lower = rightIsTop ? lHandGroup.position : rHandGroup.position;
    batGroup.position.copy(lower).addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(batGroup.quaternion), -0.1);
    batGroup.visible = batVisibleFlag;
    prevGroupYaw = rootGroup.rotation.y;
  }

  function rotateBodyPose(p: BodyPose, yaw: number): BodyPose {
    const c = Math.cos(yaw);
    const si = Math.sin(yaw);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const pos = {} as BodyPose['pos'];
    for (const k of Object.keys(p.pos) as Array<keyof BodyPose['pos']>) {
      const [x, y, z] = p.pos[k];
      pos[k] = [x * c + z * si, y, -x * si + z * c];
    }
    const rot = {} as BodyPose['rot'];
    for (const k of Object.keys(p.rot) as Array<keyof BodyPose['rot']>) rot[k] = p.rot[k].clone().premultiply(q);
    return { pos, rot };
  }

  updateHandedness();
  applyPose(0, 0, 0);

  function setPhase(progress: number) {
    if (isRunningPose) {
      updateHandedness();
    }
    lastPosture = null;
    blendFrom = null;
    buntFrom = null;
    prevGroupYaw = rootGroup.rotation.y;
    batGroup.visible = batVisibleFlag;
    const clamped = Math.max(0, Math.min(1.0, progress));
    lastProgress = clamped;
    const frameFloat = clamped * 95;
    const f0 = Math.floor(frameFloat);
    const f1 = Math.min(95, f0 + 1);
    const alpha = frameFloat - f0;
    applyPose(f0, f1, alpha);
  }

  function updateUniform(opts: Partial<PlayerStyleOptions>) {
    if (opts.capColor !== undefined) curCapColor = opts.capColor;
    if (opts.shirtColor !== undefined) curShirtColor = opts.shirtColor;
    if (opts.pantsColor !== undefined) curPantsColor = opts.pantsColor;
    if (opts.undershirtColor !== undefined) curUndershirtColor = opts.undershirtColor;
    if (opts.accentColor !== undefined) curAccentColor = opts.accentColor;
    if (opts.jerseyNumber !== undefined) curJerseyNumber = opts.jerseyNumber;
    if (opts.uniformPattern !== undefined) curUniformPattern = opts.uniformPattern;

    const cHex = numToHex(curCapColor);
    const sHex = numToHex(curShirtColor);
    const pHex = numToHex(curPantsColor);
    const uHex = numToHex(curUndershirtColor);
    const lHex = numToHex(curAccentColor);

    helmetMat.uniforms.uColor.value.set(cHex);
    underMat.uniforms.uColor.value.set(uHex);
    battingGloveAccentMat.uniforms.uColor.value.set(cHex);

    torsoTexRight.dispose();
    torsoTexLeft.dispose();
    torsoTexRight = createJerseyTorsoTexture(sHex, lHex, curUniformPattern, curJerseyNumber, false, false);
    torsoTexLeft = createJerseyTorsoTexture(sHex, lHex, curUniformPattern, curJerseyNumber, false, true);
    torsoMat.uniforms.uMap.value = isRunningPose ? torsoTexRight : (isLefty ? torsoTexLeft : torsoTexRight);

    sleeveTex.dispose();
    sleeveTex = createSleeveTexture(sHex, lHex, curUniformPattern);
    shirtPlainMat.uniforms.uMap.value = sleeveTex;

    pantsTex.dispose();
    pantsTex = createPantsTexture(pHex, lHex, curUniformPattern);
    pantsMat.uniforms.uMap.value = pantsTex;

    socksTex.dispose();
    socksTex = createSocksTexture(uHex, sHex);
    socksMat.uniforms.uMap.value = socksTex;
  }

  return {
    group: rootGroup,
    headGroup,
    setFrame: (frameIndex: number) => {
      if (isRunningPose) {
        updateHandedness();
      }
      batGroup.visible = batVisibleFlag;
      const idx = Math.max(0, Math.min(95, frameIndex));
      lastProgress = idx / 95;
      applyPose(idx, idx, 0);
    },
    setKeyframe: (k: number) => {
      setPhase(k / 10);
    },
    setPhase,
    setSwingTarget: (plateX: number, plateY: number) => {
      targetPlateX = plateX;
      targetPlateY = plateY;
      if (!isRunningPose) {
        setPhase(lastProgress);
      }
    },
    setRunCycle: (cyclePhase: number, leanRad = 0.30, strideScale = 1.0) => {
      applyRunPose(cyclePhase, leanRad, strideScale);
    },
    setRunnerMotion,
    setBuntPose,
    getBatWorldTransform: (pos: THREE.Vector3, quat: THREE.Quaternion) => {
      batGroup.updateWorldMatrix(true, false);
      batGroup.matrixWorld.decompose(pos, quat, new THREE.Vector3());
    },
    setBatVisible: (visible: boolean) => {
      batVisibleFlag = visible;
      if (!isRunningPose) {
        batGroup.visible = visible;
      }
    },
    setHandedness: (hands: 'R' | 'L') => {
      isLefty = hands === 'L';
      updateHandedness();
      setPhase(0);
    },
    setUniform: updateUniform,
    getBatImpactWorldPosition: (targetVec: THREE.Vector3) => {
      return targetVec.set(targetPlateX, targetPlateY, 0.18);
    },
    dispose: () => {
      torsoGeo.dispose();
      pelvisTrunkGeo.dispose();
      pelvisSaddleGeo.dispose();
      neckGeo.dispose();
      beltGeo.dispose();
      buckleGeo.dispose();
      rArmHelper.dispose();
      lArmHelper.dispose();
      rLegHelper.dispose();
      lLegHelper.dispose();
      rCleatGroup.clear();
      lCleatGroup.clear();
      rHandGroup.clear();
      lHandGroup.clear();
      elbowGuardGroup.clear();
      legGuardGroup.clear();
      headGeo.dispose();
      capDomeGeo.dispose();
      visorGeo.dispose();
      earflapGroup.clear();
      batBarrelGeo.dispose();
      batTopGeo.dispose();
      batGripGeo.dispose();
      batKnobGeo.dispose();
      shadowGeo.dispose();
      swingTrail.dispose();
      impactFX.dispose();

      helmetMat.dispose();
      underMat.dispose();
      pantsMat.dispose();
      shirtPlainMat.dispose();
      torsoMat.dispose();
      socksMat.dispose();
      headMat.dispose();
      beltMat.dispose();
      cleatMat.dispose();
      battingGloveWhiteMat.dispose();
      battingGloveAccentMat.dispose();
      wristbandMat.dispose();
      guardMat.dispose();
      guardTrimMat.dispose();
      batGoldMat.dispose();
      batGripMat.dispose();
      buckleMat.dispose();
      highlightMat.dispose();
    },
  };
}
