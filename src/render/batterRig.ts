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
import { CHATGPT_BATTER_96_FRAMES } from './batterBoneData';

export interface AnimatedBatter3D {
  group: THREE.Group;
  setFrame: (frameIndex: number) => void;
  setKeyframe: (keyframeIndex: number) => void;
  setPhase: (progress: number) => void;
  setSwingTarget: (plateX: number, plateY: number) => void;
  setRunCycle: (cyclePhase: number, leanRad?: number, strideScale?: number) => void;
  setBatVisible: (visible: boolean) => void;
  setHandedness: (hands: 'R' | 'L') => void;
  setUniform: (opts: Partial<PlayerStyleOptions>) => void;
  getBatImpactWorldPosition: (targetVec: THREE.Vector3) => THREE.Vector3;
  dispose: () => void;
}

type Vec3Arr = [number, number, number];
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

  function update(start: Vec3Arr, mid: Vec3Arr, end: Vec3Arr) {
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
  const prevBatQ = new THREE.Quaternion();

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

  /**
   * 投球コース（高低・内外角）と自然な外回りフォロースルー軌道を反映したグリップ＆バット先端座標を算出
   * - Frame 0..50: 構え〜トップ（元データの力強いトップ維持）
   * - Frame 52..84: コース高低・内外角に合わせてスイングプレーン（手元高さ・ヘッド傾き）を連動調整
   * - Frame 84..95: 胸を貫通せず前肩の外側から背中側へ豪快に巻き付く円弧フォロースルー
   */
  function computeAdjustedBatEndpoints(frameFloat: number, sinkY: number): { grip: Vec3Arr; tip: Vec3Arr } {
    const rawGrip = sampleRawJoint(frameFloat, 'grip');
    const rawTip = sampleRawJoint(frameFloat, 'bat_tip');

    if (frameFloat < 42) {
      const blend = Math.max(0, 1 - (frameFloat - 32) / 10);
      rawGrip[1] += 0.08 * blend;
      rawTip[1] += 0.10 * blend;
    }

    // 右打者(x=-0.92)基準で plateX < 0 が内角(+insideOffset)、plateX > 0 が外角(-insideOffset)
    // 左打者(x=+0.92, scale.x=-1)では plateX > 0 が内角(+insideOffset)
    const insideOffset = Math.max(-0.32, Math.min(0.32, isLefty ? targetPlateX : -targetPlateX));
    const clampedPlateY = Math.max(0.38, Math.min(1.12, targetPlateY));

    // スイング区間（Frame 52 ➔ インパクト Frame 79.5 ➔ フォロー Frame 85）のコース連動ブレンド
    let planeW = 0;
    if (frameFloat >= 52 && frameFloat <= 86) {
      if (frameFloat <= 79.5) {
        const u = (frameFloat - 52) / 27.5;
        planeW = u * u * (3 - 2 * u);
      } else {
        const u = (frameFloat - 79.5) / 6.5;
        planeW = 1 - u * u * (3 - 2 * u);
      }
    }

    const g: Vec3Arr = [rawGrip[0], rawGrip[1] - sinkY, rawGrip[2]];
    const t: Vec3Arr = [rawTip[0], rawTip[1] - sinkY, rawTip[2]];

    if (planeW > 0.001) {
      // 実打撃のグリップ高さはボールより約14〜18cm上（低めはヘッドが下がるゴルフスイング角、高めはレベル軌道）
      const idealGripY = Math.max(0.75, Math.min(1.06, clampedPlateY + 0.16));
      const idealTipY = Math.max(0.36, Math.min(1.08, clampedPlateY - 0.04));

      g[1] = g[1] + (idealGripY - g[1]) * planeW * 0.92;
      g[2] = g[2] - insideOffset * 0.16 * planeW + 0.05 * planeW;

      t[1] = t[1] + (idealTipY - t[1]) * planeW;
      t[2] = t[2] - insideOffset * 0.62 * planeW + 0.06 * planeW;
      // Frame 76..80 でのヘッド遅れを補正し、Frame 79.5 で確実にベース上へヘッドを走らせる
      const whipBoost = Math.sin(Math.max(0, Math.min(1, (frameFloat - 66) / 18)) * Math.PI);
      t[0] += 0.22 * whipBoost;
    }

    // Frame 83..95: 胸・首を絶対に貫通しない大回りハイフィニッシュ軌道（+X 前方伸展 ➜ 左肩外側 -Z ➜ 背中側へ巻き付き）
    if (frameFloat > 83) {
      const u = Math.min(1, (frameFloat - 83) / 12);
      const ease = u * u * (3 - 2 * u);
      const arcAngle = ease * Math.PI * 0.92; // 0 (前方+X/+Z) -> ~165° (左肩外側から背中後ろ -X/-Z)

      const finGripX = 0.34 * Math.cos(arcAngle * 0.65) + 0.04;
      const finGripY = 1.12 + 0.22 * Math.sin(ease * Math.PI * 0.75) - sinkY * 0.5;
      const finGripZ = 0.22 * Math.cos(arcAngle) - 0.14 * ease;

      const batLen = 0.80;
      const dirX = Math.cos(arcAngle + 0.28);
      const dirZ = Math.sin(arcAngle + 0.28) * -1.0 + 0.35 * (1 - ease);
      const dirY = 0.32 + 0.16 * Math.sin(ease * Math.PI);
      const dNorm = Math.hypot(dirX, dirY, dirZ) || 1;

      const finTipX = finGripX + (dirX / dNorm) * batLen;
      const finTipY = finGripY + (dirY / dNorm) * batLen;
      const finTipZ = finGripZ + (dirZ / dNorm) * batLen;

      g[0] = g[0] + (finGripX - g[0]) * ease;
      g[1] = g[1] + (finGripY - g[1]) * ease;
      g[2] = g[2] + (finGripZ - g[2]) * ease;

      t[0] = t[0] + (finTipX - t[0]) * ease;
      t[1] = t[1] + (finTipY - t[1]) * ease;
      t[2] = t[2] + (finTipZ - t[2]) * ease;
    }

    // バット長を常に 0.80m に正規化（伸縮歪み防止）
    const dx = t[0] - g[0];
    const dy = t[1] - g[1];
    const dz = t[2] - g[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    t[0] = g[0] + (dx / len) * 0.80;
    t[1] = g[1] + (dy / len) * 0.80;
    t[2] = g[2] + (dz / len) * 0.80;

    return { grip: g, tip: t };
  }

  /**
   * 肩から手首への2リンク腕IK（肘の自然な屈曲方向を維持し、腕伸び切り・肩跳ね上がりを防止）
   */
  function solveArmElbow(sh: Vec3Arr, wr: Vec3Arr, hintEl: Vec3Arr, upperLen = 0.275, foreLen = 0.255): Vec3Arr {
    const dx = wr[0] - sh[0];
    const dy = wr[1] - sh[1];
    const dz = wr[2] - sh[2];
    const maxR = upperLen + foreLen - 0.008;
    const rawD = Math.hypot(dx, dy, dz);
    if (rawD > maxR && rawD > 1e-5) {
      const s = maxR / rawD;
      wr[0] = sh[0] + dx * s;
      wr[1] = sh[1] + dy * s;
      wr[2] = sh[2] + dz * s;
    }
    const cdx = wr[0] - sh[0];
    const cdy = wr[1] - sh[1];
    const cdz = wr[2] - sh[2];
    const d = Math.max(0.12, Math.min(maxR, Math.hypot(cdx, cdy, cdz)));
    const ux = cdx / d;
    const uy = cdy / d;
    const uz = cdz / d;

    const a = (upperLen * upperLen - foreLen * foreLen + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, upperLen * upperLen - a * a));

    const midX = sh[0] + ux * a;
    const midY = sh[1] + uy * a;
    const midZ = sh[2] + uz * a;

    // 元データの肘方向ヒントから直交成分を抽出し、重力方向(-Y)バイアスで脇が自然に締まるようにする
    let bx = hintEl[0] - midX;
    let by = (hintEl[1] - midY) - 0.06;
    let bz = hintEl[2] - midZ;
    const dotU = bx * ux + by * uy + bz * uz;
    bx -= dotU * ux;
    by -= dotU * uy;
    bz -= dotU * uz;
    const bLen = Math.hypot(bx, by, bz);
    if (bLen > 1e-4) {
      bx /= bLen;
      by /= bLen;
      bz /= bLen;
    } else {
      bx = 0;
      by = -1;
      bz = 0;
    }

    const elY = Math.min(sh[1] - 0.04, midY + by * h);
    return [midX + bx * h, elY, midZ + bz * h];
  }

  function applyPose(frameIdx0: number, frameIdx1: number, alpha: number) {
    const f0 = CHATGPT_BATTER_96_FRAMES[frameIdx0];
    const f1 = CHATGPT_BATTER_96_FRAMES[frameIdx1];

    function interpJoint(joint: string): Vec3Arr {
      const p0 = f0.joints[joint] || [0, 0, 0];
      const p1 = f1.joints[joint] || p0;
      return [
        p0[0] + (p1[0] - p0[0]) * alpha,
        p0[1] + (p1[1] - p0[1]) * alpha,
        p0[2] + (p1[2] - p0[2]) * alpha,
      ];
    }

    const currentFrameFloat = frameIdx0 + alpha;

    // 低めコースへの膝沈み込み連動（Frame 52..86 で自然に腰を落として低めを拾う）
    const sinkBell =
      currentFrameFloat >= 50 && currentFrameFloat <= 90
        ? Math.sin(((currentFrameFloat - 50) / 40) * Math.PI)
        : 0;
    const lowPitchSinkY = Math.max(0, 0.78 - Math.max(0.38, targetPlateY)) * 0.22 * sinkBell;

    const pelvis = interpJoint('pelvis');
    const chest = interpJoint('chest');
    const neck = interpJoint('neck');
    const head = interpJoint('head');

    const shR = interpJoint('shoulder_R');
    const elRHint = interpJoint('elbow_R');
    const wrR = interpJoint('wrist_R');

    const shL = interpJoint('shoulder_L');
    const elLHint = interpJoint('elbow_L');
    const wrL = interpJoint('wrist_L');

    shR[1] += 0.11 - lowPitchSinkY;
    shL[1] += 0.11 - lowPitchSinkY;
    pelvis[1] -= lowPitchSinkY;
    chest[1] -= lowPitchSinkY;
    neck[1] -= lowPitchSinkY;
    head[1] -= lowPitchSinkY;

    const hipR = interpJoint('hip_R');
    const knR = interpJoint('knee_R');
    const akR = interpJoint('ankle_R');
    const toeR = interpJoint('toe_R');

    const hipL = interpJoint('hip_L');
    const knL = interpJoint('knee_L');
    const akL = interpJoint('ankle_L');
    const toeL = interpJoint('toe_L');

    // 股関節位置を骨盤トランク内部へ自然に収め、股間の隙間やお尻の突出を解消
    hipR[0] = pelvis[0] + (hipR[0] - pelvis[0]) * 0.82;
    hipL[0] = pelvis[0] + (hipL[0] - pelvis[0]) * 0.82;
    hipR[1] = pelvis[1] - 0.04;
    hipL[1] = pelvis[1] - 0.04;
    knR[1] -= lowPitchSinkY * 0.55;
    knL[1] -= lowPitchSinkY * 0.55;

    // ① 体幹・骨盤の回旋 ＋ 野球らしい前傾姿勢（スパインティルト）＆ 軸足側ショルダーディップ
    const pelvisOpenDeg = f0.rot.pelvis_open + (f1.rot.pelvis_open - f0.rot.pelvis_open) * alpha;
    const chestOpenDeg = f0.rot.chest_open + (f1.rot.chest_open - f0.rot.chest_open) * alpha;
    const chestYawRad = chestOpenDeg * DEG;

    // 構えでホームベース側(+Z)へ約12°前傾、スイング回転中は後ろ肩が下がる側屈(spineRoll)へ滑らかに移行
    const swingTiltPhase = Math.max(0, Math.min(1, (currentFrameFloat - 54) / 26));
    const finishRelax = Math.max(0, Math.min(1, (currentFrameFloat - 84) / 11));
    const plateForwardLean = (0.20 - 0.08 * finishRelax) + lowPitchSinkY * 0.45;
    const rearShoulderDip = Math.sin(swingTiltPhase * Math.PI * 0.85) * (0.22 + lowPitchSinkY * 0.35) * (1 - finishRelax * 0.65);

    pelvisGroup.position.set(pelvis[0], pelvis[1] - 0.01, pelvis[2]);
    pelvisGroup.rotation.order = 'YXZ';
    pelvisGroup.rotation.set(plateForwardLean * 0.45, pelvisOpenDeg * DEG, rearShoulderDip * 0.30);

    // 上体の前傾に合わせて胸・首・頭・両肩をベース側(+Z)へ自然に変位させ、腰と胴体・首を完全接続
    const leanShiftZ = Math.sin(plateForwardLean) * 0.16;
    const torsoMidY = (pelvis[1] + chest[1]) * 0.5 - 0.015;
    torsoGroup.position.set(
      (pelvis[0] + chest[0]) * 0.5,
      torsoMidY,
      (pelvis[2] + chest[2]) * 0.5 + leanShiftZ * 0.5,
    );
    torsoGroup.rotation.order = 'YXZ';
    torsoGroup.rotation.set(
      plateForwardLean * Math.cos(chestYawRad),
      chestYawRad,
      rearShoulderDip + plateForwardLean * Math.sin(chestYawRad) * 0.55,
    );

    shR[2] += leanShiftZ * 0.85;
    shL[2] += leanShiftZ * 0.85;
    shR[1] -= rearShoulderDip * 0.14;
    shL[1] += rearShoulderDip * 0.08;
    neck[2] += leanShiftZ * 0.95;
    head[2] += leanShiftZ * 1.05;
    head[1] -= (1 - Math.cos(plateForwardLean)) * 0.18;

    // ⑦ 金属バット ＆ 両手グリップ連動（投球コース対応スイングプレーン）
    const { grip, tip: batTip } = computeAdjustedBatEndpoints(currentFrameFloat, lowPitchSinkY);
    _batDir.set(batTip[0] - grip[0], batTip[1] - grip[1], batTip[2] - grip[2]);
    const batDist = _batDir.length();
    if (batDist > 0.01) {
      _batDir.normalize();
      _batQ.setFromUnitVectors(_upAxis, _batDir);

      if (prevBatQ.dot(_batQ) < 0) {
        _batQ.x = -_batQ.x;
        _batQ.y = -_batQ.y;
        _batQ.z = -_batQ.z;
        _batQ.w = -_batQ.w;
      }
      prevBatQ.copy(_batQ);
      batGroup.quaternion.copy(_batQ);

      // 右手（上グリップ +4cm）と左手（下グリップ -4cm）をバット軸上に密着配置
      wrR[0] = grip[0] + _batDir.x * 0.042;
      wrR[1] = grip[1] + _batDir.y * 0.042;
      wrR[2] = grip[2] + _batDir.z * 0.042;

      wrL[0] = grip[0] - _batDir.x * 0.038;
      wrL[1] = grip[1] - _batDir.y * 0.038;
      wrL[2] = grip[2] - _batDir.z * 0.038;
    }

    const elR = solveArmElbow(shR, wrR, elRHint, 0.275, 0.255);
    const elL = solveArmElbow(shL, wrL, elLHint, 0.275, 0.255);

    // 腕のクランプ後にグリップ位置を再同期して手とバットのズレをゼロにする
    const syncedGripX = (wrR[0] + wrL[0]) * 0.5;
    const syncedGripY = (wrR[1] + wrL[1]) * 0.5;
    const syncedGripZ = (wrR[2] + wrL[2]) * 0.5;
    batGroup.position.set(
      syncedGripX - _batDir.x * 0.10,
      syncedGripY - _batDir.y * 0.10,
      syncedGripZ - _batDir.z * 0.10,
    );

    // ② 腕・脚の1本化（連続スプラインチューブ更新）
    rArmHelper.update(shR, elR, wrR);
    lArmHelper.update(shL, elL, wrL);

    rLegHelper.update(hipR, knR, akR);
    lLegHelper.update(hipL, knL, akL);

    // ③ バッティング手袋・リストバンド位置＆回転更新（バット軸に沿って自然にグリップを握る）
    rHandGroup.position.set(wrR[0], wrR[1], wrR[2]);
    lHandGroup.position.set(wrL[0], wrL[1], wrL[2]);
    rHandGroup.quaternion.copy(_batQ);
    lHandGroup.quaternion.copy(_batQ);

    // ④ スパイク位置更新
    rCleatGroup.position.set(
      (akR[0] + toeR[0]) * 0.5,
      Math.max(0.04, (akR[1] + toeR[1]) * 0.5),
      (akR[2] + toeR[2]) * 0.5
    );
    lCleatGroup.position.set(
      (akL[0] + toeL[0]) * 0.5,
      Math.max(0.04, (akL[1] + toeL[1]) * 0.5),
      (akL[2] + toeL[2]) * 0.5
    );

    // ⑤ 防具（エルボーガード＆レッグガード：rigRoot.scale.x=-1 により左打者でも自動的に投手側である前腕・前足へ装着！）
    elbowGuardGroup.position.set(elL[0], elL[1], elL[2]);
    elbowGuardGroup.rotation.y = (chestOpenDeg + 90) * DEG;
    legGuardGroup.position.set(akL[0], akL[1], akL[2]);
    legGuardGroup.rotation.y = (pelvisOpenDeg + 45) * DEG;

    // ⑥ 頭部・ヘルメット
    // ★ 重要：左打者時は親の rigRoot.scale.x = -1 が回転も左右反転するため、baseLookAngle の符号は右打者と同じ正値 (+98.5°) に保つ！
    // これにより右打者・左打者ともに顔とツバ(+Z)が正確に投手マウンド(-Z)へ正対する！
    const headCenterY = neck[1] + (head[1] - neck[1]) * 0.50;
    headGroup.position.set(head[0], headCenterY, head[2]);
    headGroup.rotation.order = 'YXZ';

    const baseLookYaw = 98.5 * DEG; // +78° + 98.5° = +176.5° (マウンド方向 -Z に完全正対)
    if (currentFrameFloat < 64) {
      // 構え〜踏み込み：マウンド上の投手リリースポイントを真っ直ぐ凝視
      headGroup.rotation.set(0.06, baseLookYaw, -0.02);
      headMat.uniforms.uMap.value = headTexFocused;
    } else if (currentFrameFloat <= 83) {
      // スイング加速〜インパクト（Head Stay：頭を突っ込ませず、顎を引いてミートポイントの白球を睨み抜く！）
      const t = (currentFrameFloat - 64) / 19;
      const easeT = t * t * (3 - 2 * t);
      headGroup.rotation.set(
        0.06 + 0.14 * easeT,
        baseLookYaw - 0.34 * easeT,
        -0.02 - 0.06 * easeT,
      );
      headMat.uniforms.uMap.value = currentFrameFloat >= 70 ? headTexClenched : headTexFocused;
    } else {
      // フォロースルー〜フィニッシュ：打球方向（センター方向）へ顔を戻して見送る
      const t = Math.min(1.0, (currentFrameFloat - 83) / 12);
      const easeT = t * t * (3 - 2 * t);
      headGroup.rotation.set(
        0.20 * (1 - easeT) + 0.03 * easeT,
        (baseLookYaw - 0.34) + 0.32 * easeT,
        -0.08 * (1 - easeT),
      );
      headMat.uniforms.uMap.value = headTexFocused;
    }

    // ⑧ 足元落ち影（骨盤直下）
    shadowMesh.position.set(pelvis[0], 0.015, pelvis[2]);

    // ⑨ アニメ調スイング軌跡（コース連動後のバット軌道に完全一致させる）
    if (currentFrameFloat >= 54 && currentFrameFloat <= 90) {
      const stepFrames = 10;
      trailGripHistory.length = 0;
      trailTipHistory.length = 0;

      for (let f = 0; f <= stepFrames; f++) {
        const pastFrame = Math.max(54, currentFrameFloat - (stepFrames - f) * 1.6);
        const pastSink =
          pastFrame >= 50 && pastFrame <= 90
            ? Math.max(0, 0.78 - Math.max(0.38, targetPlateY)) * 0.22 * Math.sin(((pastFrame - 50) / 40) * Math.PI)
            : 0;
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
    torsoGroup.rotation.x = 0;
    torsoGroup.rotation.z = 0;
    pelvisGroup.rotation.x = 0;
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
  function applyRunPose(cyclePhase: number, leanRad = 0.30, strideScale = 1.0) {
    if (!isRunningPose) {
      isRunningPose = true;
      rigRoot.rotation.y = 0;
      rigRoot.scale.x = 1;
      torsoMat.uniforms.uMap.value = torsoTexRight;
      earflapGroup.position.x = 0;
    }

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

    pelvisGroup.position.set(torsoDx, pelvisY, 0.01);
    pelvisGroup.rotation.set(leanRad * 0.42, -twist * 0.65, 0);

    torsoGroup.position.set(torsoDx, (pelvisY + chestY) * 0.5, chestZ * 0.5);
    torsoGroup.rotation.set(leanRad, twist, 0);

    // 頭部・ヘルメット：進行方向(+Z)を真っ直ぐ睨む
    headGroup.position.set(0, headY - 0.02, headZ);
    headGroup.rotation.set(-0.04, twist * 0.18, 0);
    headMat.uniforms.uMap.value = headTexFocused;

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
    rLegHelper.update(legR.hip, legR.knee, legR.ankle);
    lLegHelper.update(legL.hip, legL.knee, legL.ankle);

    // スパイク靴の配置と傾き（符号修正済み：+X回転で爪先下＝後方蹴り）
    rCleatGroup.position.set(legR.ankle[0], Math.max(0.042, legR.ankle[1] - 0.018), legR.ankle[2] + 0.04);
    rCleatGroup.rotation.set(legR.cleatRotX, 0, 0);
    lCleatGroup.position.set(legL.ankle[0], Math.max(0.042, legL.ankle[1] - 0.018), legL.ankle[2] + 0.04);
    lCleatGroup.rotation.set(legL.cleatRotX, 0, 0);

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
    rArmHelper.update(armR.sh, armR.el, armR.wr);
    lArmHelper.update(armL.sh, armL.el, armL.wr);

    rHandGroup.position.set(armR.wr[0], armR.wr[1], armR.wr[2]);
    lHandGroup.position.set(armL.wr[0], armL.wr[1], armL.wr[2]);
    rHandGroup.rotation.set(0, 0, 0);
    lHandGroup.rotation.set(0, 0, 0);

    elbowGuardGroup.visible = false;
    legGuardGroup.visible = false;

    shadowMesh.position.set(0, 0.015, 0.04);
    batGroup.visible = false;
    swingTrail.update([], [], 0.0);
    impactFX.setIntensity(0, new THREE.Vector3());
  }

  updateHandedness();
  applyPose(0, 0, 0);

  function setPhase(progress: number) {
    if (isRunningPose) {
      updateHandedness();
    }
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
