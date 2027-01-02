import { TextureSlot } from './lightTexture';
import { GRIEF_NAMES, type BatterGrief } from '../match/strikeoutScene';
import { createCapMark } from './capMark';
import { PlayerHead } from './playerHead';
import type { UniformPattern } from '../core/types';
import * as THREE from 'three';
import { Footwork, gaitPose, type FootTarget, type GaitPose } from './gait';
import {
  CEL_SHOE,
  CEL_SKIN,
  TorsoCurl,
  createAnimeCelMaterial,
  createArmTexture,
  PLAYER_FACE,
  createHeadMesh,
  createCelCrownGeometry,
  createCelGripGeometry,
  createCelHeadGeometry,
  createCelOpenHandGeometry,
  createCelLoft,
  createCelMesh,
  createCelShoeGeometry,
  createCelSoleGeometry,
  createCelTube,
  createCelVisorGeometry,
  createJerseyTorsoTexture,
  createLegTexture,
  createOutlineMesh,
  createPantsTexture,
  createNeckMaterial,
} from './celStyle';
import { numToHex, type PlayerStyleOptions } from './matchPlayers';
import type { RunnerPosture } from './playDirector';
import { battingFrames, IMPACT_FRAME, type BattingFrame, type BattingJoint } from './battingMotion';
import { battingFormOf, type BattingFormId } from '../core/battingForm';
import type { BattingFormFrame } from './battingFormEdit';
import { keepGaze } from './neckTilt';
import { ownBatting } from './playerForms';
import { airborneWeight, applyRunnerEdit, NECK_ROOT_Y, runEditWeight, runnerFormOf, sampleRunnerEdit, type RunnerEditOptions, type RunnerEditValues, type RunnerFormId } from './runnerFormEdit';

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
  /** 走塁の編集画面用：姿勢 form の位置 t の形を求める（画面には出さない）。edit が null なら元の形 */
  runnerFormPose: (form: RunnerFormId, t: number, edit: RunnerEditValues | null, opt?: RunnerEditOptions) => BodyPose;
  showRunnerForm: (form: RunnerFormId, t: number) => void;
  /** バントの構え。w=0 で今の構えのまま、w=1 で構え切る（連続して呼ぶ） */
  setBuntPose: (w: number) => void;
  /** 今のバットの位置と向き（ワールド座標） */
  getBatWorldTransform: (pos: THREE.Vector3, quat: THREE.Quaternion) => void;
  setBatVisible: (visible: boolean) => void;
  /** 打った瞬間の光を出すか（ふだんは出す）。スロー再生では、当たる前から光って見えないよう、呼ぶ側で決める */
  setImpactGlow: (on: boolean) => void;
  setHandedness: (hands: 'R' | 'L') => void;
  /** 打撃フォームの型を変える */
  setBattingForm: (form: BattingFormId) => void;
  /** 選手ごとの型と直しにする。frames が無ければ、型ごとの直しに従う */
  setFormEdit: (form: BattingFormId, frames?: BattingFormFrame[]) => void;
  /** 見送ったあと、位相 from の姿勢から構えへ戻す（w = 0〜1） */
  setReturnToStance: (from: number, w: number) => void;
  /** ハーフスイング。位相 progress で止めたバットと、勢いで前へつんのめる量 lurch（0〜1）。打った瞬間の光は出さず、バットの軌跡は trail のときだけ出す */
  setCheckSwing: (progress: number, lurch: number, trail: boolean) => void;
  /** false にすると、打点へ手を寄せず、フォームそのままの形を出す（編集画面用） */
  setFollowsBall: (on: boolean) => void;
  setUniform: (opts: Partial<PlayerStyleOptions>) => void;
  /** いまの打者の顔を描き終えたか */
  isFaceReady: () => boolean;
  /** 次の打者の顔を、先に描いておく */
  prepareFace: (face: NonNullable<PlayerStyleOptions['face']>) => Promise<void>;
  getBatImpactWorldPosition: (targetVec: THREE.Vector3) => THREE.Vector3;
  dispose: () => void;
}

const RUNNER_LEG = { legM: 0.86, ankleM: 0.055 };

/** 両手を上げて跳ねる / 手を伸ばして出迎える / 拳を握る / 右手を高く合わせる（t=0 で手が合う） / 口に手を添えて耳打ちする */
export type CheerKind = 'JUMP' | 'REACH' | 'FIST' | 'CLAP' | 'WHISPER' | BatterGrief;

export interface RunnerMotion {
  posture: RunnerPosture;
  /** 右手にバットをさげて持つ */
  bat?: boolean;
  cycleRad: number;
  speedMps: number;
  slideP?: number;
  /** 顔を向ける方向（体の正面からの左右の角度 rad） */
  headYaw?: number;
  /** うなずく角度（立ち姿のとき。正で下を向く rad） */
  nod?: number;
  /** 走りながら右の拳を突き上げる強さ 0〜1 */
  fist?: number;
  /** 突き上げた腕の肘を曲げて、拳を振る割合 0〜1（0 は腕を伸ばしたまま） */
  pump?: number;
  /** 喜び方（姿勢 CHEER のとき）と、その中の時刻（秒） */
  cheer?: { kind: CheerKind; t: number; strong?: boolean };
  /** 0 を渡すと補間せずその姿勢にする */
  dtSec: number;
  /** 足運びとつなぎの計算だけを進め、体の形は書きかえない（確認画面で、離れた時刻まで早送りするとき） */
  skipBody?: boolean;
}

type Vec3Arr = [number, number, number];
const isGrief = (k: CheerKind): k is BatterGrief => k in GRIEF_NAMES;

/** 全身の関節位置と各パーツの向き（リグ座標） */
export interface BodyPose {
  pos: Record<
    | 'pelvis' | 'torso' | 'head'
    | 'rHip' | 'rKnee' | 'rAnkle' | 'lHip' | 'lKnee' | 'lAnkle'
    | 'rSh' | 'rEl' | 'rWr' | 'lSh' | 'lEl' | 'lWr'
    | 'rCleat' | 'lCleat',
    Vec3Arr
  >;
  rot: Record<'pelvis' | 'torso' | 'head' | 'rCleat' | 'lCleat', THREE.Quaternion>;
  /** 背中の丸まり 0〜1 */
  curl: number;
  /** 首の傾き（胴の座標）。無ければまっすぐ */
  neckQ?: THREE.Quaternion;
}
const DEG = Math.PI / 180;

/** 袖口・すその位置（付け根 0〜先端 1） */
const ARM_CUFF = 0.33;
const LEG_HEM = 0.76;
const NUMBER_ASPECT = 0.6;

/** 太さの変わり目を並べた表から、位置 u の太さを読む */
function radiusAt(table: Array<[number, number]>, u: number): number {
  let i = 0;
  while (i < table.length - 2 && table[i + 1][0] < u) i++;
  const [u0, r0] = table[i];
  const [u1, r1] = table[i + 1];
  const t = Math.max(0, Math.min(1, (u - u0) / (u1 - u0 || 1)));
  return r0 + (r1 - r0) * t;
}
const ARM_RADII: Array<[number, number]> = [
  [0, 0.061], [0.12, 0.063], [ARM_CUFF - 0.012, 0.068], [ARM_CUFF + 0.012, 0.047], [0.5, 0.044], [0.62, 0.046], [0.8, 0.041], [1, 0.036],
];
const LEG_RADII: Array<[number, number]> = [
  [0, 0.096], [0.2, 0.093], [0.42, 0.077], [0.5, 0.074], [0.62, 0.075], [0.7, 0.076], [LEG_HEM - 0.018, 0.066], [LEG_HEM + 0.008, 0.049], [0.85, 0.046], [0.94, 0.038], [1, 0.037],
];

/** 野球のユニフォームを着た胴体。u=0 が正面、上下は腰の下から首元まで */
function createBatterTorsoGeometry(): THREE.BufferGeometry {
  const r = (t: number, rx: number, rf: number, rb: number) => ({ y: (t - 0.35) * 0.56, rx, rf, rb });
  return createCelLoft([
    r(0.0, 0.142, 0.100, 0.106),
    r(0.16, 0.152, 0.108, 0.114),
    r(0.27, 0.156, 0.108, 0.112),
    r(0.42, 0.150, 0.102, 0.102),
    r(0.6, 0.168, 0.108, 0.106),
    r(0.76, 0.182, 0.112, 0.108),
    r(0.87, 0.186, 0.102, 0.100),
    r(0.94, 0.156, 0.086, 0.086),
    r(0.975, 0.106, 0.074, 0.074),
    r(1.0, 0.070, 0.066, 0.066),
  ], 36, 30);
}

/**
 * 腕・脚の1本化（連続スプライン・ダイナミックチューブメッシュ）
 */
function createDynamicContinuousLimb(
  radii: Array<[number, number]>,
  mat: THREE.Material,
  tubularSegments = 40,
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

  const outlineMesh = createOutlineMesh(geo, true);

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
      const r = radiusAt(radii, u);

      if (u < 0.46) {
        const t = u / 0.46;
        pt.lerpVectors(_vA, _vB, t);
        tan.copy(_tan1);
      } else if (u <= 0.54) {
        const t = (u - 0.46) / 0.08;
        // 関節部（膝・肘の屈曲点）
        pt.copy(_vB);
        tan.lerpVectors(_tan1, _tan2, t).normalize();
      } else {
        const t = (u - 0.54) / 0.46;
        pt.lerpVectors(_vB, _vC, t);
        tan.copy(_tan2);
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
      const angle = -(c / capSteps) * (Math.PI * 0.495);
      writeRing(frame0.pt, frame0.n, frame0.bn, frame0.tan, radii[0][1], angle);
    }

    for (let i = 0; i <= tubularSegments; i++) {
      const u = i / tubularSegments;
      const fr = getRingFrame(u);
      writeRing(fr.pt, fr.n, fr.bn, fr.tan, fr.r, 0.0);
    }

    const frame1 = getRingFrame(1);
    for (let c = 1; c <= capSteps; c++) {
      const angle = (c / capSteps) * (Math.PI * 0.495);
      writeRing(frame1.pt, frame1.n, frame1.bn, frame1.tan, radii[radii.length - 1][1], angle);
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
  let curHelmetColor = options.helmetColor;
  let curSocksColor = options.socksColor;
  let curSocksLine = options.socksLine;
  let curJerseyNumber = options.jerseyNumber ?? 4;
  let curUniformPattern: UniformPattern =
    options.uniformPattern ?? 'ACCENT_LINE';
  let isLefty = options.bats === 'L';

  const capHex = numToHex(curCapColor);
  const shirtHex = numToHex(curShirtColor);
  const pantsHex = numToHex(curPantsColor);
  const underHex = numToHex(curUndershirtColor);
  const lineHex = numToHex(curAccentColor);

  const skinMat = createAnimeCelMaterial({ color: CEL_SKIN, skin: true });
  // 顔は、ふだんと、打つ瞬間の食いしばりの2種
  const playerHead = new PlayerHead(skinMat, { clench: true, lookX: 1 });
  playerHead.set(options.face);
  const neckMat = createNeckMaterial(skinMat);

  const torsoTexRightSlot = new TextureSlot();
  let torsoTexRight = torsoTexRightSlot.use(createJerseyTorsoTexture, shirtHex, lineHex, curUniformPattern, curJerseyNumber, false, NUMBER_ASPECT, underHex);
  const torsoTexLeftSlot = new TextureSlot();
  let torsoTexLeft = torsoTexLeftSlot.use(createJerseyTorsoTexture, shirtHex, lineHex, curUniformPattern, curJerseyNumber, true, NUMBER_ASPECT, underHex);
  const armTexSlot = new TextureSlot();
  let armTex = armTexSlot.use(createArmTexture, shirtHex, lineHex, underHex, curUniformPattern, ARM_CUFF);
  const legTexSlot = new TextureSlot();
  let legTex = legTexSlot.use(createLegTexture, pantsHex, lineHex, numToHex(curSocksColor ?? curUndershirtColor), curUniformPattern, LEG_HEM, curSocksLine);

  // トゥーンセルシェーダーマテリアル
  const helmetMat = createAnimeCelMaterial({ color: numToHex(curHelmetColor ?? curCapColor), sheen: true });
  const underMat = createAnimeCelMaterial({ color: underHex });
  const pantsTexSlot = new TextureSlot();
  let pantsTex = pantsTexSlot.use(createPantsTexture, pantsHex, lineHex, curUniformPattern);
  const pantsMat = createAnimeCelMaterial({ map: pantsTex });
  const legMat = createAnimeCelMaterial({ map: legTex });
  const armMat = createAnimeCelMaterial({ map: armTex });
  const torsoMat = createAnimeCelMaterial({ color: 0xffffff, map: isLefty ? torsoTexLeft : torsoTexRight });
  const headMat = createAnimeCelMaterial({ map: playerHead.focus, ...PLAYER_FACE });
  const beltMat = createAnimeCelMaterial({ color: '#18181b' });
  const cleatMat = createAnimeCelMaterial({ color: CEL_SHOE });
  const soleMat = createAnimeCelMaterial({ color: '#f8fafc' });

  // バッティンググローブ・リストバンド・防具マテリアル
  const battingGloveWhiteMat = createAnimeCelMaterial({ color: '#ffffff' });
  const guardMat = createAnimeCelMaterial({ color: '#f1f3f7' }); // エルボーガード
  const legGuardMat = createAnimeCelMaterial({ color: capHex, gloss: true });
  const guardTrimMat = createAnimeCelMaterial({ color: '#3a3d48' });

  const batGoldMat = createAnimeCelMaterial({ color: '#d9b04a', gloss: true }); // 金属バット（ゴールド）
  const batGripMat = createAnimeCelMaterial({ color: '#2b2c34' }); // グリップテープ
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

  const torsoGeo = createBatterTorsoGeometry();
  const torsoMesh = createCelMesh(torsoGeo, torsoMat);
  torsoGroup.add(torsoMesh);
  const torsoCurl = new TorsoCurl(torsoGeo);
  let backCurl = 0;

  const neckGeo = createCelTube([[-0.06, 0.072], [0, 0.066], [0.05, 0.061]], 22, 6);
  const neckMesh = createCelMesh(neckGeo, underMat);
  neckMesh.position.set(0, 0.36, 0);
  const throatMesh = createCelMesh(createCelTube([[-0.05, 0.054], [0.05, 0.05]], 18, 2), neckMat);
  throatMesh.position.set(0, 0.43, 0);
  torsoGroup.add(neckMesh, throatMesh);
  /** 背中を丸め、首を頭の下へ合わせる */
  function curlBack(k: number) {
    if (k === backCurl) return;
    backCurl = k;
    torsoCurl.apply(torsoMesh, k);
    straightNeck();
  }
  function straightNeck() {
    const k = backCurl;
    neckMesh.position.set(0, 0.36, 0.012 * k);
    throatMesh.position.set(0, 0.43 - 0.012 * k, 0.034 * k);
    neckMesh.rotation.set(0.36 * k, 0, 0);
    throatMesh.rotation.set(0.36 * k, 0, 0);
  }
  const NO_TILT = new THREE.Quaternion();
  const neckQ = new THREE.Quaternion();
  const neckRoot = new THREE.Vector3(0, NECK_ROOT_Y, 0);
  let neckTilted = false;
  /** 頭に合わせて首を傾ける（胴の座標の回転）。背中を丸めたあとに呼ぶ */
  function tiltNeck(q: THREE.Quaternion | undefined) {
    if (neckTilted) straightNeck();
    neckTilted = false;
    neckQ.copy(q ?? NO_TILT);
    if (!q || q.angleTo(NO_TILT) < 1e-3) return;
    neckTilted = true;
    // 襟元は半分だけ傾けて、胴とのすき間を作らない
    for (const [mesh, w] of [[neckMesh, 0.5], [throatMesh, 1]] as const) {
      const part = NO_TILT.clone().slerp(q, w);
      mesh.position.sub(neckRoot).applyQuaternion(part).add(neckRoot);
      mesh.quaternion.premultiply(part);
    }
  }

  // 骨盤・ベルト・ヒップトランク（体幹と両脚の隙間を完全に埋める一体型野球パンツ骨盤メッシュ）
  const pelvisGroup = new THREE.Group();
  pelvisGroup.rotation.order = 'YXZ';
  rigRoot.add(pelvisGroup);

  const pelvisTrunkGeo = new THREE.CylinderGeometry(0.146, 0.136, 0.16, 32);
  pelvisTrunkGeo.scale(1.16, 1.0, 0.90);
  const pelvisTrunkMesh = createCelMesh(pelvisTrunkGeo, pantsMat);
  pelvisTrunkMesh.position.set(0, -0.055, -0.005);
  pelvisGroup.add(pelvisTrunkMesh);

  const pelvisSaddleGeo = new THREE.SphereGeometry(0.138, 24, 18);
  // 球は絵の向きが筒と90度ちがう。回しておかないと、横の線が股の正面に出る
  pelvisSaddleGeo.rotateY(Math.PI / 2);
  pelvisSaddleGeo.scale(1.22, 0.78, 0.90);
  const pelvisSaddleMesh = createCelMesh(pelvisSaddleGeo, pantsMat);
  pelvisSaddleMesh.position.set(0, -0.095, 0.0);
  pelvisGroup.add(pelvisSaddleMesh);

  const beltGeo = new THREE.CylinderGeometry(0.148, 0.148, 0.044, 32);
  beltGeo.scale(1.14, 1.0, 0.88);
  const beltMesh = createCelMesh(beltGeo, beltMat);
  beltMesh.position.set(0, 0.018, 0);
  const buckleGeo = new THREE.BoxGeometry(0.042, 0.038, 0.02);
  const buckleMesh = new THREE.Mesh(buckleGeo, buckleMat);
  buckleMesh.position.set(0, 0, 0.134);
  beltMesh.add(buckleMesh);
  pelvisGroup.add(beltMesh);

  // -------------------------------------------------------------------------
  // 3. 腕・脚の1本化（連続スプラインチューブメッシュ）
  // -------------------------------------------------------------------------
  const rArmHelper = createDynamicContinuousLimb(ARM_RADII, armMat);
  const lArmHelper = createDynamicContinuousLimb(ARM_RADII, armMat);
  rigRoot.add(rArmHelper.group);
  rigRoot.add(lArmHelper.group);

  const rLegHelper = createDynamicContinuousLimb(LEG_RADII, legMat);
  const lLegHelper = createDynamicContinuousLimb(LEG_RADII, legMat);
  rigRoot.add(rLegHelper.group);
  rigRoot.add(lLegHelper.group);

  // -------------------------------------------------------------------------
  // 4. アニメ調バッティンググローブ ＆ リストバンド
  // -------------------------------------------------------------------------
  const gripGeo = createCelGripGeometry();
  const createBattingHand = () => createCelMesh(gripGeo, battingGloveWhiteMat);

  const rHandGroup = createBattingHand();
  const lHandGroup = createBattingHand();
  rigRoot.add(rHandGroup);
  rigRoot.add(lHandGroup);
  // ハイタッチで開く手。ふだんは隠しておく
  const openHandGeo = createCelOpenHandGeometry();
  const rOpenHand = createCelMesh(openHandGeo, battingGloveWhiteMat);
  rOpenHand.visible = false;
  rigRoot.add(rOpenHand);
  const _forearm = new THREE.Vector3();
  /** 右手を開いて、指先を腕の先へ向ける。手が上がっていなければ、握ったままにする */
  function openRightHand(p: BodyPose, open: boolean): void {
    _forearm.set(p.pos.rWr[0] - p.pos.rEl[0], p.pos.rWr[1] - p.pos.rEl[1], p.pos.rWr[2] - p.pos.rEl[2]).normalize();
    rOpenHand.visible = open && _forearm.y > 0.1;
    rHandGroup.visible = !rOpenHand.visible;
    if (!rOpenHand.visible) return;
    // 手首を起こして、手のひらを相手へ向ける
    rOpenHand.quaternion.setFromUnitVectors(_upAxis, _forearm.setZ(_forearm.z * 0.35).normalize());
    rOpenHand.position.copy(rHandGroup.position);
  }

  // -------------------------------------------------------------------------
  // 5. アニメ調プロテクター（エルボーガード ＆ レッグガード）
  // -------------------------------------------------------------------------
  // エルボーガード（投手側の肘に装着：右打者は左肘、左打者は右肘）
  const elbowGuardGroup = new THREE.Group();
  const elbowGuardGeo = new THREE.SphereGeometry(0.066, 18, 14).scale(0.92, 1.05, 0.95);
  const elbowGuardMesh = createCelMesh(elbowGuardGeo, guardMat);
  elbowGuardGroup.add(elbowGuardMesh);
  // エルボーガードのベルト
  const elbowStrapGeo = new THREE.CylinderGeometry(0.058, 0.058, 0.016, 18);
  const elbowStrap = new THREE.Mesh(elbowStrapGeo, guardTrimMat);
  elbowStrap.position.set(0, -0.058, 0);
  elbowGuardGroup.add(elbowStrap);
  rigRoot.add(elbowGuardGroup);

  // レッグガード（投手側の前足すね〜足の甲に装着）
  const legGuardGroup = new THREE.Group();
  const shinGuardGeo = new THREE.CylinderGeometry(0.063, 0.052, 0.23, 18, 1, false, -Math.PI * 0.45, Math.PI * 0.9);
  const shinGuardMesh = createCelMesh(shinGuardGeo, legGuardMat);
  shinGuardMesh.position.set(0, 0.145, 0.006);
  legGuardGroup.add(shinGuardMesh);
  // 足の甲ガードフラップ
  const instepGeo = new THREE.BoxGeometry(0.066, 0.07, 0.014);
  const instepMesh = createCelMesh(instepGeo, legGuardMat);
  instepMesh.position.set(0, 0.022, 0.056);
  instepMesh.rotation.x = 0.52;
  legGuardGroup.add(instepMesh);
  rigRoot.add(legGuardGroup);

  // -------------------------------------------------------------------------
  // 6. スパイク（黒＋サイドホワイトライン＆白ソール）
  // -------------------------------------------------------------------------
  const shoeGeo = createCelShoeGeometry();
  shoeGeo.translate(0, -0.026, -0.03);
  const soleGeo = createCelSoleGeometry();
  soleGeo.translate(0, -0.026, -0.03);
  function createAnimeCleat() {
    const g = createCelMesh(shoeGeo, cleatMat);
    g.add(new THREE.Mesh(soleGeo, soleMat));
    return g;
  }
  const rCleatGroup = createAnimeCleat();
  const lCleatGroup = createAnimeCleat();
  rCleatGroup.name = lCleatGroup.name = 'foot';
  rigRoot.add(rCleatGroup);
  rigRoot.add(lCleatGroup);

  // -------------------------------------------------------------------------
  // 7. 頭部・ヘルメット（アニメハイライト ＆ 両耳イヤーガード ＆ 立体前髪）
  // -------------------------------------------------------------------------
  const headGroup = new THREE.Group();
  rigRoot.add(headGroup);

  // 顔（u=0.5 が +Z 正面）
  const HEAD_R = 0.110;
  const headGeo = playerHead.attach(createCelHeadGeometry(HEAD_R));
  headGroup.add(createHeadMesh(headGeo, headMat));

  // ヘルメット：眉のすぐ上まで被る
  const helmetGroup = new THREE.Group();
  helmetGroup.position.set(0, 0.034, -0.004);
  helmetGroup.rotation.x = -0.07;
  const crownGeo = createCelCrownGeometry(HEAD_R * 1.13, 0.122);
  const visorGeo = createCelVisorGeometry(HEAD_R * 1.13, 0.056, 0.012);
  helmetGroup.add(createCelMesh(crownGeo, helmetMat), createCelMesh(visorGeo, helmetMat));
  const capMark = createCapMark(HEAD_R * 1.13, 0.122);
  capMark.set(curUniformPattern);
  helmetGroup.add(capMark.mesh());
  // 顔の絵と同じく、頭の幅に沿わせる
  helmetGroup.scale.set(0.94, 1.07, 1);
  headGroup.add(helmetGroup);

  // 高校野球の規定どおり両耳を覆う耳当て（後頭部までつながる）
  const earflapGroup = new THREE.Group();
  const flapGeo = new THREE.SphereGeometry(1, 20, 16);
  flapGeo.scale(0.026, 0.074, 0.052);
  const napeGeo = createCelLoft([
    { y: -0.05, rx: 0.098, rf: 0.02, rb: 0.108 },
    { y: 0.01, rx: 0.114, rf: 0.02, rb: 0.124 },
    { y: 0.045, rx: 0.117, rf: 0.02, rb: 0.128 },
  ], 28, 5);
  earflapGroup.add(createCelMesh(napeGeo, helmetMat));
  for (const side of [-1, 1] as const) {
    const flap = createCelMesh(flapGeo, helmetMat);
    flap.position.set(side * 0.098, -0.012, -0.004);
    flap.rotation.set(0.1, side * 0.12, side * 0.1);
    earflapGroup.add(flap);
  }
  earflapGroup.scale.x = 0.94;
  headGroup.add(earflapGroup);

  // -------------------------------------------------------------------------
  // 8. 金属バット（ゴールドバレル ＋ アニメ光沢線 ＋ 白グリップテープ）
  // -------------------------------------------------------------------------
  const batGroup = new THREE.Group();
  rigRoot.add(batGroup);

  const batBarrelGeo = new THREE.CylinderGeometry(0.034, 0.018, 0.58, 24);
  const batBarrelMesh = createCelMesh(batBarrelGeo, batGoldMat);
  batBarrelMesh.position.set(0, 0.48, 0);
  batGroup.add(batBarrelMesh);

  // 金属バットのアニメハイライトライン（バレルに走る白いシャインライン）
  const batShineGeo = new THREE.CylinderGeometry(0.0345, 0.0185, 0.56, 4, 1, false, -0.15, 0.3);
  const batShineMesh = new THREE.Mesh(batShineGeo, highlightMat);
  batShineMesh.position.set(0, 0.48, 0);
  batGroup.add(batShineMesh);

  // バットトップキャップ
  const batTopGeo = new THREE.SphereGeometry(0.034, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5);
  const batTopMesh = createCelMesh(batTopGeo, batGoldMat);
  batTopMesh.position.set(0, 0.77, 0);
  batGroup.add(batTopMesh);

  // バットグリップ部
  const batGripGeo = new THREE.CylinderGeometry(0.017, 0.017, 0.28, 16);
  const batGripMesh = createCelMesh(batGripGeo, batGripMat);
  batGripMesh.position.set(0, 0.14, 0);
  batGroup.add(batGripMesh);

  // バットノブ
  const batKnobGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.028, 16);
  const batKnobMesh = createCelMesh(batKnobGeo, batGoldMat);
  batKnobMesh.position.set(0, 0.0, 0);
  batGroup.add(batKnobMesh);

  // -------------------------------------------------------------------------
  // 9. アニメ演出エフェクト：スイング軌跡 ＆ インパクト閃光
  // -------------------------------------------------------------------------
  const swingTrail = createBatSwingTrail();
  rigRoot.add(swingTrail.mesh);

  let impactGlow = true;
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
  let followsBall = true;
  /** 見送ったあと構え直す途中の姿勢。あるときは、フォームのコマの代わりに使う */
  let returnFrame: BattingFrame | null = null;
  const frames = (): readonly BattingFrame[] => (returnFrame ? [returnFrame] : battingFrames(battingForm, ownFrames));

  // フォームは選手ごとに決まる（監督が変えていなければ、顔の番号から）
  const formOf = (face: PlayerStyleOptions['face']): BattingFormId => ownBatting(face)?.form ?? (face ? battingFormOf(face.faceSeed) : 'STANDARD');
  let ownFrames = ownBatting(options.face)?.frames;
  let battingForm = formOf(options.face);

  /** つんのめる量（m）。足は動かさず、上の部分ほど大きく動かす */
  let lurchM = 0;
  let checking: 'NONE' | 'TRAIL' | 'PLAIN' = 'NONE';
  const lurchShare = (joint: BattingJoint): number =>
    /^(ankle|toe|heel)/.test(joint) ? 0 : joint.startsWith('knee') ? 0.35 : /^(pelvis|hip)/.test(joint) ? 0.55 : 1;

  function sampleRawJoint(frameFloat: number, joint: BattingJoint): Vec3Arr {
    const p = sampleFormJoint(frameFloat, joint);
    if (!lurchM) return p;
    const k = lurchM * lurchShare(joint);
    return [p[0] + k * 0.75, p[1] - k * 0.35, p[2] + k * 0.65];
  }

  function sampleFormJoint(frameFloat: number, joint: BattingJoint): Vec3Arr {
    const list = frames();
    const clampedF = Math.max(0, Math.min(95, frameFloat));
    const idx0 = Math.floor(clampedF);
    const idx1 = Math.min(list.length - 1, idx0 + 1);
    const a = clampedF - idx0;
    const p0 = list[idx0].joints[joint];
    const p1 = list[idx1].joints[joint];
    return [
      p0[0] + (p1[0] - p0[0]) * a,
      p0[1] + (p1[1] - p0[1]) * a,
      p0[2] + (p1[2] - p0[2]) * a,
    ];
  }

  const SWEET_SPOT = 0.56; // グリップ中心から芯までの距離
  const BAT_LEN = 0.80;

  /** コース対応の効き具合：振り出しで 0、インパクトで 1、フォローで 0 */
  function getCourseWeight(frameFloat: number): number {
    if (!followsBall || frameFloat <= 62 || frameFloat >= 87) return 0;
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
    const outside = Math.max(0, getAimSide() - 0.76);
    const low = Math.max(0, 0.78 - targetPlateY);
    return Math.min(0.32, outside * 0.62 + low * 0.25) * getCourseWeight(frameFloat);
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
      // 先っぽや根元ではなく、芯で当たる所まで手を寄せる
      const along = vLen - SWEET_SPOT;

      for (let i = 0; i < 3; i++) {
        const move = shift[i] + (v[i] / vLen) * along;
        g[i] += move * w;
        t[i] += (move + (v[i] / vLen - u0[i]) * BAT_LEN) * w;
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
    rOpenHand.visible = false;
    rHandGroup.visible = true;
    const f0 = frames()[frameIdx0];
    const f1 = frames()[frameIdx1] ?? f0;
    const currentFrameFloat = frameIdx0 + alpha;
    const joint = (name: BattingJoint) => sampleRawJoint(currentFrameFloat, name);
    const rot = (key: keyof BattingFrame['rot']) => f0.rot[key] + (f1.rot[key] - f0.rot[key]) * alpha;

    const lowPitchSinkY = getLowPitchSink(currentFrameFloat);
    const lowered = (name: BattingJoint): Vec3Arr => {
      const p = joint(name);
      p[1] -= lowPitchSinkY;
      return p;
    };

    const reachLean = getReachLean(currentFrameFloat);
    const upperBody = (name: BattingJoint): Vec3Arr => {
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
    // 首の角度の直し：付け根から頭への向きが背骨とずれていれば、首をその分だけ傾ける
    const spineDir = new THREE.Vector3(...spine).divideScalar(spineLen);
    const neckDir = new THREE.Vector3(...pelvis).addScaledVector(spineDir, 0.19 + NECK_ROOT_Y).sub(new THREE.Vector3(...head)).negate().normalize();
    const neckTurn = spineDir.angleTo(neckDir) > 2e-3 ? new THREE.Quaternion().setFromUnitVectors(spineDir, neckDir) : null;
    tiltNeck(neckTurn ? torsoGroup.quaternion.clone().invert().multiply(neckTurn).multiply(torsoGroup.quaternion) : undefined);

    // ② バットと両手（右手がヘッド寄り、左手がノブ寄り）
    const { grip, tip: batTip } = computeAdjustedBatEndpoints(currentFrameFloat, lowPitchSinkY);
    // 手が届かない分は先に引き戻し、そこからヘッドを打点へ向け直す
    const shMid = [0, 1, 2].map((i) => (shR[i] + shL[i]) * 0.5);
    const reach = Math.hypot(grip[0] - shMid[0], grip[1] - shMid[1], grip[2] - shMid[2]);
    const maxReach = 0.475;
    const courseW = getCourseWeight(currentFrameFloat);
    if (reach > maxReach && courseW > 0) {
      // 手を引き戻しても、芯があった所を通る向きにする
      const k = SWEET_SPOT / BAT_LEN;
      for (let i = 0; i < 3; i++) batTip[i] += (grip[i] + (batTip[i] - grip[i]) * k - batTip[i]) * courseW;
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
    if (neckTurn) headGroup.quaternion.copy(keepGaze(headGroup.quaternion, neckTurn));
    headMat.uniforms.uMap.value =
      currentFrameFloat >= 70 && currentFrameFloat <= 83 ? playerHead.clench : playerHead.focus;

    // ⑧ 足元落ち影（骨盤直下）
    shadowMesh.position.set(pelvis[0], 0.015, pelvis[2]);

    // ⑨ アニメ調スイング軌跡（コース連動後のバット軌道に完全一致させる）
    if (checking !== 'PLAIN' && currentFrameFloat >= 54 && currentFrameFloat <= 90) {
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
    if (impactGlow && checking === 'NONE' && currentFrameFloat >= 77 && currentFrameFloat <= 82.5) {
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
    curlBack(0);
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
   * @param step 足の運び（gait.ts）
   * @param leanRad 上体の前傾角度（ラジアン、全力疾走 ~0.55、流して走るとき ~0.35）
   * @param strideScale ストライド幅倍率（全力疾走 1.0〜1.08、ジョグ 0.55）
   */
  function computeRunPose(step: GaitPose, leanRad = 0.55, strideScale = 1.0, bank = 0): BodyPose {
    // 速く走るほど、深く倒れて背中も丸くなる
    const curl = Math.max(0, Math.min(1, leanRad / 0.45));
    // 腕・体幹の振り（左脚がいちばん前で +1）
    const sL = Math.sin(step.swing);

    const strideClamped = Math.max(0.0, Math.min(1.20, strideScale));
    const sinLean = Math.sin(leanRad);
    const cosLean = Math.cos(leanRad);

    // 骨盤は、着いた足に届く高さに置く
    const pelvisY = Math.min(0.9, step.hipY + 0.02);
    const torsoDx = 0;
    const chestZ = 0.40 * sinLean + 0.01;
    const chestY = pelvisY + 0.40 * cosLean;
    const neckZ = chestZ + 0.19 * sinLean;
    const neckY = chestY + 0.19 * cosLean;
    // 首は丸めた背中の先から、胴より前へ出る
    const headZ = neckZ + 0.17 * Math.sin(leanRad + 0.4 * curl);
    const headY = neckY + 0.17 * Math.cos(leanRad + 0.4 * curl);

    // 腰は前へ出る足について回り、肩はその逆へ回る。着いた足の側の腰が上がり、踏み切りで腰が反る
    const amp = 0.35 + 0.65 * Math.min(1, strideClamped);
    const cL = Math.cos(step.swing);
    const twist = sL * 0.24 * amp;
    const hipTurn = -sL * 0.26 * amp;
    const hipRoll = -cL * 0.085 * amp;
    const hipTilt = -0.07 * amp * Math.cos(step.swing * 2);


    const leg = (hipX: number, foot: FootTarget) => {
      const hip: Vec3Arr = [hipX * Math.cos(hipTurn), pelvisY - 0.02 + hipX * Math.sin(hipRoll), 0.01 - hipX * Math.sin(hipTurn)];
      const ankle: Vec3Arr = [foot.x, foot.y, foot.z];
      const knee = solveTwoBone(hip, ankle, [hipX, 0.6, 1.5], 0.43, 0.43);
      return { hip, knee, ankle, cleatRotX: foot.pitch };
    };

    const legL = leg(0.115, step.pos);
    const legR = leg(-0.115, step.neg);

    // 定長角度ベース腕振り計算（上腕 0.29m, 前腕 0.26m、後方にしっかり肘を引き、前方は胸前〜顎高さへ振り上げ）
    const upperLen = 0.29;
    const foreLen = 0.26;
    const calcArmByAngle = (swingSig: number, sideSign: number, forward: number) => {
      const shX = sideSign * (0.195 * Math.cos(twist));
      const shZ = chestZ + 0.03 - sideSign * 0.195 * Math.sin(twist);
      const shY = chestY + 0.08 - sideSign * 0.195 * Math.sin(hipRoll * 0.25);

      // ひじを直角より少し深く曲げ、後ろではひじを背中の後ろへ抜きながら開き、前では手をあごの高さへ上げる
      const sig = swingSig * (0.45 + 0.55 * Math.min(1, strideClamped));
      const upperPitch = -Math.PI * 0.5 - 0.16 + sig * (sig > 0 ? 0.88 : 1.02);
      const elX = shX + sideSign * (0.050 - sig * 0.036);
      const elY = shY + upperLen * Math.sin(upperPitch);
      const elZ = shZ + upperLen * Math.cos(upperPitch);

      const elbowBend = 1.5 + sig * (sig > 0 ? 0.32 : 0.6) + forward * 0.12;
      const forePitch = upperPitch + elbowBend;
      const wrX = elX - sideSign * (0.055 + sig * (sig > 0 ? 0.045 : 0.11));
      const wrY = elY + foreLen * Math.sin(forePitch);
      const wrZ = elZ + foreLen * Math.cos(forePitch);

      return {
        sh: [shX, shY, shZ] as Vec3Arr,
        el: [elX, elY, elZ] as Vec3Arr,
        wr: [wrX, wrY, wrZ] as Vec3Arr,
      };
    };

    // 左脚前(sL > 0)のとき右腕前(sL)、左腕後ろ(sR)
    const armR = calcArmByAngle(sL, -1, cL);
    const armL = calcArmByAngle(-sL, 1, -cL);
    const pose: BodyPose = {
      pos: {
        pelvis: [torsoDx, pelvisY, 0.01],
        torso: [torsoDx, (pelvisY + chestY) * 0.5, chestZ * 0.5 + 0.005],
        head: [0, headY - 0.075, headZ - 0.01],
        rHip: legR.hip, rKnee: legR.knee, rAnkle: legR.ankle,
        lHip: legL.hip, lKnee: legL.knee, lAnkle: legL.ankle,
        rSh: armR.sh, rEl: armR.el, rWr: armR.wr,
        lSh: armL.sh, lEl: armL.el, lWr: armL.wr,
        rCleat: cleatAt(legR.ankle, legR.cleatRotX, 0),
        lCleat: cleatAt(legL.ankle, legL.cleatRotX, 0),
      },
      rot: {
        pelvis: quatOf(leanRad * 0.42 + hipTilt, hipTurn, hipRoll),
        torso: quatOf(leanRad, twist, -hipRoll * 0.25),
        head: quatOf(0.07, twist * 0.18, 0),
        rCleat: quatOf(legR.cleatRotX, 0, 0),
        lCleat: quatOf(legL.cleatRotX, 0, 0),
      },
      curl,
    };
    if (Math.abs(bank) > 0.002) {
      // 塁を回るときは、着いた足を残して体ごと内側へ倒れる。顔は水平に近く保つ
      const axis = new THREE.Vector3(0, 0, 1);
      for (const k of Object.keys(pose.pos) as Array<keyof BodyPose['pos']>) {
        if (/Knee|Ankle|Cleat/.test(k)) continue;
        pose.pos[k] = new THREE.Vector3(...pose.pos[k]).applyAxisAngle(axis, -bank).toArray() as Vec3Arr;
      }
      for (const k of ['pelvis', 'torso', 'head'] as const) {
        pose.rot[k].premultiply(new THREE.Quaternion().setFromAxisAngle(axis, -bank * (k === 'head' ? 0.35 : 1)));
      }
      pose.pos.rKnee = solveTwoBone(pose.pos.rHip, pose.pos.rAnkle, [pose.pos.rHip[0], 0.6, 1.5], 0.43, 0.43);
      pose.pos.lKnee = solveTwoBone(pose.pos.lHip, pose.pos.lAnkle, [pose.pos.lHip[0], 0.6, 1.5], 0.43, 0.43);
    }
    return pose;
  }

  /** 足首の位置から、靴の位置を決める */
  function cleatAt(a: Vec3Arr, pitch: number, yaw: number): Vec3Arr {
    return [
      a[0] + Math.sin(yaw) * 0.05 * Math.cos(pitch),
      Math.max(0.042, a[1] - 0.018 - Math.sin(pitch) * 0.04),
      a[2] + Math.cos(yaw) * 0.05 * Math.cos(pitch),
    ];
  }

  function quatOf(x: number, y: number, z: number): THREE.Quaternion {
    return new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
  }

  interface PostureSpec {
    pelvis: Vec3Arr;
    /** 上体の前傾（負で後ろへ倒れる） */
    lean: number;
    roll?: number;
    curl?: number;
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

  /** 動いている間は、構えや立ち姿のままでも足を運ぶ */
  function walkInPosture(sp: PostureSpec, step: GaitPose, w: number) {
    const mix = (a: number, b: number) => a + (b - a) * w;
    const toward = (a: Vec3Arr, f: FootTarget): Vec3Arr => [mix(a[0], f.x), mix(a[1], f.y), mix(a[2], f.z)];
    sp.ankleR = toward(sp.ankleR, step.neg);
    sp.ankleL = toward(sp.ankleL, step.pos);
    sp.footR = [mix(sp.footR?.[0] ?? 0, step.neg.pitch), mix(sp.footR?.[1] ?? 0, 0)];
    sp.footL = [mix(sp.footL?.[0] ?? 0, step.pos.pitch), mix(sp.footL?.[1] ?? 0, 0)];
    sp.pelvis = [sp.pelvis[0], mix(sp.pelvis[1], Math.min(sp.pelvis[1], step.hipY + 0.02)), sp.pelvis[2]];
  }

  /** 手足の先の位置から全身を組み立てる（膝・肘は曲がる向きだけ指定） */
  function buildPosture(sp: PostureSpec, step: GaitPose | null = null, stepW = 0): BodyPose {
    if (step) walkInPosture(sp, step, stepW);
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
    return {
      pos: {
        pelvis: sp.pelvis, torso: at(0.2), head: at(0.7),
        rHip, rKnee, rAnkle, lHip, lKnee, lAnkle, rSh, rEl, rWr, lSh, lEl, lWr,
        rCleat: cleatAt(rAnkle, frP, frY), lCleat: cleatAt(lAnkle, flP, flY),
      },
      rot: {
        pelvis: quatOf(sp.pelvisPitch ?? sp.lean * 0.5, 0, roll * 0.5),
        torso: quatOf(sp.lean, 0, roll),
        head: quatOf(sp.headPitch ?? 0, sp.headYaw ?? 0, 0),
        rCleat: quatOf(frP, frY, 0),
        lCleat: quatOf(flP, flY, 0),
      },
      curl: sp.curl ?? 0,
    };
  }

  /** 走る姿のまま、右の拳を頭の上へ突き上げる */
  function raiseFist(p: BodyPose, w: number, pump = 0, t = 0): BodyPose {
    const [x, y, z] = p.pos.rSh;
    // 肘を肩の高さに張り、顔の横で拳を振り下ろす
    const shake = 0.13 * Math.abs(Math.sin(t * 5.2));
    const bent = [-0.27, 0.3 - shake, 0.17];
    const up = [-0.1, 0.5, 0.1].map((v, i) => [x, y, z][i] + v + (bent[i] - v) * pump) as Vec3Arr;
    p.pos.rWr = p.pos.rWr.map((v, i) => v + (up[i] - v) * w) as Vec3Arr;
    p.pos.rEl = solveTwoBone(p.pos.rSh, p.pos.rWr, [x - 0.4, y + 0.1, z + 0.3], 0.285, 0.258);
    return p;
  }

  /** 右打者なら 1、左打者なら -1 */
  const batSide = (): number => (isLefty ? -1 : 1);
  /** 頭にバットが当たっている度合い。2度たたく */
  const tapHit = (t: number): number => Math.max(0, 1 - Math.abs(t - 0.72) / 0.13, 1 - Math.abs(t - 1.22) / 0.13);
  /** 確かめの素振りの、体のまわりの角度。0 が構えた側、π/2 が体の前 */
  const practiceTurn = (t: number): number => { const u = Math.max(0, Math.min(1, (t - 0.6) / 0.95)); return 0.1 + 1.6 * u * u * (3 - 2 * u); };
  /** しぐさの間の、手に持ったバットの向き（握りから先へ。体の向きの座標）。ふだんは下へさげる */
  function griefBatDir(kind: BatterGrief, t: number, out: THREE.Vector3): THREE.Vector3 {
    const ease = (from: number, sec: number) => { const u = Math.max(0, Math.min(1, (t - from) / sec)); return u * u * (3 - 2 * u); };
    const toward = (x: number, y: number, z: number, w: number) => out.lerp(_batAim.set(x, y, z).normalize(), w).normalize();
    out.copy(_carryDir);
    if (kind === 'TAP') {
      const off = 0.34 * (1 - tapHit(t));
      return toward(0.13, 0.86 + off * 0.2, -0.42 + off, ease(0.1, 0.35) * (1 - ease(1.9, 0.5)));
    }
    if (kind === 'STARE') return toward(0.06, 0.98, 0.12, ease(0.1, 0.45));
    if (kind === 'PRACTICE') {
      const a = practiceTurn(t);
      return toward(-batSide() * Math.cos(a), 0.55 * (1 - Math.sin(a)) - 0.08, Math.sin(a) * 0.95 - 0.1 * Math.cos(a), ease(0.1, 0.35));
    }
    return out;
  }
  const _batAim = new THREE.Vector3();
  /** 点が入って喜ぶ姿。跳ねている間は、足も地面を離れる */
  /** 三振した打者。t=0 から崩れていき、そのまま止まる。バットは右手にさげる */
  function griefPosture(kind: BatterGrief, t: number, step: GaitPose | null, stepW: number): BodyPose {
    const ease = (from: number, sec: number) => { const u = Math.max(0, Math.min(1, (t - from) / sec)); return u * u * (3 - 2 * u); };
    const breath = Math.sin(t * 2.6) * 0.006;
    const side = batSide();
    if (kind === 'SKY') {
      // 空を見上げ、息を吐いて肩を落とす
      const up = ease(0.05, 0.6);
      const sigh = ease(1.3, 0.8);
      const y = 0.88 - 0.015 * sigh;
      return buildPosture({
        pelvis: [0, y, 0.03 * up], lean: 0.04 - 0.17 * up + 0.05 * sigh, headPitch: -0.62 * up + 0.08 * sigh,
        ankleR: [-0.17, 0.055, -0.05], ankleL: [0.17, 0.055, 0.07], kneeR: [-0.2, 0.5, 0.6], kneeL: [0.2, 0.5, 0.6],
        wristR: [-0.31, y - 0.03 + breath, 0.02], wristL: [0.31, y - 0.04 + breath, -0.02],
        elbowR: [-0.6, y + 0.1, -0.3], elbowL: [0.6, y + 0.1, -0.3], footR: [0, -0.25], footL: [0, 0.25],
      }, step, stepW);
    }
    if (kind === 'SLUMP') {
      // 首を落とし、背中を丸める
      const down = ease(0.05, 0.9);
      const y = 0.87 - 0.06 * down;
      return buildPosture({
        pelvis: [0, y, -0.1 * down], lean: 0.08 + 0.56 * down + breath, curl: down, pelvisPitch: 0.24 * down, headPitch: 0.1 + 0.6 * down,
        ankleR: [-0.16, 0.055, -0.03], ankleL: [0.16, 0.055, 0.05], kneeR: [-0.2, 0.5, 0.7], kneeL: [0.2, 0.5, 0.7],
        wristR: [-0.26, y - 0.14 * down, 0.1 + 0.2 * down], wristL: [0.24, y - 0.17 * down, 0.1 + 0.2 * down],
        elbowR: [-0.5, y + 0.1, -0.2], elbowL: [0.5, y + 0.1, -0.2], footR: [0, -0.15], footL: [0, 0.15],
      }, step, stepW);
    }
    if (kind === 'REGRET') {
      // ヘルメットに手をやり、首を振る
      const up = ease(0.1, 0.45);
      const shake = Math.sin(Math.max(0, t - 0.6) * 5.2) * 0.32 * ease(0.6, 0.3) * (1 - 0.6 * ease(2, 0.8));
      const y = 0.87;
      return buildPosture({
        pelvis: [0.02, y, 0], lean: 0.08 + 0.1 * up, headPitch: 0.05 + 0.2 * up, headYaw: shake,
        ankleR: [-0.19, 0.055, -0.06], ankleL: [0.17, 0.055, 0.08], kneeR: [-0.24, 0.5, 0.7], kneeL: [0.22, 0.5, 0.7],
        wristR: [-0.3, y - 0.02, 0.05], wristL: [0.3 - 0.17 * up, y + 0.86 * up, 0.06 + 0.17 * up],
        elbowR: [-0.6, y + 0.1, -0.2], elbowL: [0.8, y + 0.5, 0.2], footR: [0, -0.2], footL: [0, 0.2],
      }, step, stepW);
    }
    // ここからは、軽く足を開いて立ったまま、上半身だけを動かす
    const stand = (o: Pick<PostureSpec, 'lean' | 'wristR' | 'wristL'> & Partial<PostureSpec>): BodyPose => buildPosture({
      pelvis: [0, 0.875, 0], ankleR: [-0.18, 0.055, -0.05], ankleL: [0.17, 0.055, 0.07], kneeR: [-0.23, 0.5, 0.7], kneeL: [0.22, 0.5, 0.7],
      elbowR: [-0.42, 0.97, -0.5], elbowL: [0.42, 0.97, -0.5], footR: [0, -0.2], footL: [0, 0.2], ...o,
    }, step, stepW);
    const lerp = (a: Vec3Arr, b: Vec3Arr, w: number): Vec3Arr => [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w, a[2] + (b[2] - a[2]) * w];
    const [downR, downL]: Vec3Arr[] = [[-0.3, 0.84 + breath, 0.05], [0.3, 0.84 + breath, 0.03]];
    if (kind === 'NOD') {
      // 投手を見て、やられたというふうに2度、3度うなずく
      const nod = Math.max(0, Math.sin((t - 0.45) * 6.2)) * ease(0.4, 0.15) * (1 - ease(2, 0.4));
      return stand({ lean: 0.05 + 0.05 * nod, headPitch: -0.06 + 0.42 * nod, headYaw: 0, wristR: downR, wristL: downL });
    }
    if (kind === 'LEAVE') {
      // 首を少し落として、さっさと歩いて帰る。腕は歩みに合わせて振る
      const s = Math.sin(t * 7.2) * 0.13 * ease(0.1, 0.4);
      return stand({ lean: 0.1, headPitch: 0.22, wristR: [-0.29, 0.85, 0.06 - s * 0.5], wristL: [0.28, 0.85, 0.05 + s] });
    }
    if (kind === 'TAP') {
      // バットを体の前に立て、ヘルメットを軽く2度たたく
      const up = ease(0.1, 0.4) * (1 - ease(1.9, 0.5));
      return stand({
        lean: 0.05 + 0.04 * up, headPitch: 0.1 + 0.16 * up + 0.05 * tapHit(t), wristR: lerp(downR, [-0.1, 1.16, 0.37], up), wristL: lerp(downL, [0.02, 1.05, 0.38], up),
        elbowR: [-0.7, 0.7, 0], elbowL: [0.7, 0.7, 0],
      });
    }
    if (kind === 'STARE') {
      // バットを目の高さへ立てて、芯のあたりを見つめる。最後に首をかしげる
      const up = ease(0.1, 0.5);
      return stand({ lean: 0.04, headPitch: 0.02 - 0.07 * up, headYaw: -0.34 * up + 0.16 * ease(1.5, 0.4), wristR: lerp(downR, [-0.2, 1.12, 0.36], up), wristL: downL, elbowR: [-0.7, 0.7, 0] });
    }
    if (kind === 'BRIM') {
      // つばをつまんで深く下げ、顔を隠す
      const up = ease(0.1, 0.4);
      const pull = ease(0.6, 0.35);
      const off = ease(1.9, 0.5);
      return stand({ lean: 0.08 + 0.1 * pull, headPitch: 0.05 + 0.42 * pull, wristR: downR, wristL: lerp(downL, [0.07, 1.66 - 0.09 * pull, 0.29 + 0.03 * pull], up * (1 - off)), elbowL: [0.7, 1.2, 0.2] });
    }
    if (kind === 'PRACTICE') {
      // 両手で持って、ゆっくり振り、当たる所で止めて首をひねる
      const w = ease(0.1, 0.35);
      const a = practiceTurn(t);
      const hand: Vec3Arr = [-side * 0.24 * Math.cos(a), 1.1 - 0.06 * Math.sin(a), 0.16 + 0.26 * Math.sin(a)];
      const other: Vec3Arr = [hand[0] - side * 0.02, hand[1] - 0.05, hand[2] + 0.06];
      return stand({
        lean: 0.12 * w, headPitch: 0.24 * w, headYaw: side * 0.2 * ease(1.7, 0.3), wristR: lerp(downR, hand, w), wristL: lerp(downL, other, w),
        elbowR: [-0.7, 0.75, 0.1], elbowL: [0.7, 0.75, 0.1], ankleR: [-0.25, 0.055, -0.05], ankleL: [0.25, 0.055, 0.05],
      });
    }
    if (kind === 'THIGH') {
      // 左のこぶしで、太ももを2度、3度たたく
      const hit = Math.abs(Math.cos((t - 0.35) * 6.4));
      const on = ease(0.1, 0.25) * (1 - ease(1.75, 0.4));
      return stand({ lean: 0.16 + 0.1 * on * (1 - hit), headPitch: 0.34 * ease(0.1, 0.3), wristR: downR, wristL: lerp(downL, [0.24 + 0.1 * hit, 0.78 + 0.24 * hit, 0.13 + 0.1 * hit], on), elbowL: [0.9, 1.0, -0.1] });
    }
    // 腰砕け：泳いだ体を支えきれず、後ろの膝をつく。バットを杖にする
    const fall = ease(0, 0.5);
    const y = 0.8 - 0.33 * fall;
    const head = ease(0.7, 0.6);
    return buildPosture({
      pelvis: [0, y, -0.04], lean: 0.45 - 0.06 * fall, curl: 0.5 * fall, headPitch: -0.25 * fall + 0.6 * head,
      ankleR: [-0.17, 0.055 + 0.05 * fall, -0.2 - 0.24 * fall], ankleL: [0.18, 0.055, 0.3], kneeR: [-0.19, 0, 0.5], kneeL: [0.26, 0.6, 1],
      wristR: [-0.36, 0.76 - 0.14 * fall, 0.34], wristL: [0.22, 0.8 - 0.2 * fall, 0.36],
      elbowR: [-0.7, 0.8, -0.1], elbowL: [0.7, 0.8, 0], footR: [0.95 * fall, -0.1], footL: [0, 0.15],
    }, step, stepW);
  }

  function cheerPosture(kind: CheerKind, t: number, step: GaitPose | null, stepW: number, strong = false): BodyPose {
    if (kind === 'CLAP') {
      // 右手を引いてから高く出し、相手の手と合わせる。力強いときは大きく引いて、少し跳ぶ
      const ease = (v: number) => { const u = Math.max(0, Math.min(1, v)); return u * u * (3 - 2 * u); };
      const up = ease((t + 0.42) / 0.24) * (1 - ease((t - 0.1) / 0.3));
      const hit = ease((t + 0.14) / 0.14);
      const hop = strong ? 0.13 * Math.max(0, 1 - (t / 0.22) ** 2) : 0;
      const y = 0.875 + hop;
      const back = strong ? 0.22 : 0.1;
      const mix = (a: number, bb: number) => a + (bb - a) * up;
      return buildPosture({
        pelvis: [0, y, 0.02 * hit], lean: 0.04 + 0.1 * hit * up, headPitch: -0.14 * up,
        ankleR: [-0.17, 0.055 + hop, -0.08], ankleL: [0.17, 0.055 + hop, 0.1], kneeR: [-0.22, 0.5, 0.7], kneeL: [0.22, 0.5, 0.7],
        wristR: [mix(-0.26, -0.03), mix(y - 0.02, y + 0.82), mix(0.08, 0.41 * hit - back * (1 - hit))],
        wristL: [0.27, y + 0.02, 0.1], elbowR: [-0.6, y + 0.55, -0.2], elbowL: [0.6, y + 0.1, -0.3],
        footR: [0.2 * hop, -0.15], footL: [0.2 * hop, 0.15],
      }, step, stepW);
    }
    if (isGrief(kind)) return griefPosture(kind, t, step, stepW);
    if (kind === 'WHISPER') {
      const talk = Math.sin(t * 7) * 0.012;
      return buildPosture({
        pelvis: [0, 0.87, 0], lean: 0.2 + talk, headPitch: 0.06 + talk, headYaw: 0.18,
        ankleR: [-0.16, 0.055, -0.1], ankleL: [0.16, 0.055, 0.1], kneeR: [-0.2, 0.5, 0.7], kneeL: [0.2, 0.5, 0.7],
        wristR: [-0.09, 1.47, 0.3], wristL: [0.25, 1.0, 0.24], elbowR: [-0.5, 1.1, 0.2], elbowL: [0.6, 1.0, -0.1],
        footR: [0, -0.15], footL: [0, 0.15],
      }, step, stepW);
    }
    const wrap = (sec: number) => ((t / sec) % 1 + 1) % 1;
    if (kind === 'FIST') {
      // 胸の前で拳を握り、引き下ろす
      const pull = 0.5 - 0.5 * Math.cos(wrap(0.7) * Math.PI * 2);
      const y = 0.86 - 0.05 * pull;
      return buildPosture({
        pelvis: [0, y, 0], lean: 0.1 + 0.12 * pull, headPitch: -0.12,
        ankleR: [-0.22, 0.055, 0.04], ankleL: [0.22, 0.055, -0.04], kneeR: [-0.28, 0.5, 0.7], kneeL: [0.28, 0.5, 0.7],
        wristR: [-0.3, y + 0.74 - 0.34 * pull, 0.3], wristL: [0.3, y + 0.74 - 0.34 * pull, 0.3],
        elbowR: [-0.7, y + 0.1, -0.1], elbowL: [0.7, y + 0.1, -0.1], footR: [0, -0.25], footL: [0, 0.25],
      }, step, stepW);
    }
    const c = wrap(kind === 'JUMP' ? 0.68 : 0.8);
    const u = Math.min(1, c / 0.62);
    const air = 4 * u * (1 - u) * (kind === 'JUMP' ? 1 : 0.45);
    const dip = c > 0.62 ? Math.sin(((c - 0.62) / 0.38) * Math.PI) : 0;
    const lift = 0.28 * air;
    const y = 0.875 + lift - 0.11 * dip;
    const wave = Math.sin(t * 9) * 0.05;
    const reach = kind === 'REACH';
    return buildPosture({
      pelvis: [0, y, 0], lean: reach ? 0.16 : 0.03 + 0.08 * dip, headPitch: reach ? -0.05 : -0.22,
      ankleR: [-0.17, 0.055 + lift * 0.92, -0.07 * air], ankleL: [0.17, 0.055 + lift * 0.92, -0.12 * air],
      kneeR: [-0.24, 0.5, 0.8], kneeL: [0.24, 0.5, 0.8],
      wristR: [-0.3 - wave, y + (reach ? 0.8 : 0.93) - 0.1 * dip, reach ? 0.38 : 0.1], wristL: [0.3 - wave, y + (reach ? 0.8 : 0.93) - 0.1 * dip, reach ? 0.38 : 0.1],
      elbowR: [-0.7, y + 0.6, 0.2], elbowL: [0.7, y + 0.6, 0.2],
      footR: [0.45 * air, -0.15], footL: [0.45 * air, 0.15],
    }, step, stepW);
  }

  function computePosture(m: RunnerMotion): BodyPose {
    const headYaw = Math.max(-1.25, Math.min(1.25, m.headYaw ?? 0));
    const stepW = footwork.weight;
    const step = stepW > 0 ? footwork.pose() : null;
    if (m.posture === 'RUN') {
      const v = Math.max(0, m.speedMps);
      const stride = Math.min(1.06, 0.14 + (v / 8.4) * 0.9);
      // 加速中ほど深く、流して走るほど上体を起こす
      const pose = computeRunPose(step ?? footwork.pose(), 0.24 + 0.31 * Math.min(1, v / 8), stride, footwork.bank * stepW);
      return m.fist ? raiseFist(pose, m.fist, m.pump, m.cycleRad / 6) : pose;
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
    if (m.posture === 'HEAD_SLIDE') {
      // 頭からの滑り込み：前へ低く踏み切り、両手を伸ばして胸から着く。脚は後ろへ流れる
      const p = Math.max(0, Math.min(1, m.slideP ?? 1));
      const ease = (a: number, b: number) => { const u = Math.max(0, Math.min(1, (p - a) / (b - a))); return u * u * (3 - 2 * u); };
      const e = ease(0, 0.5);
      const low = ease(0.12, 0.8);
      const py = 0.8 - 0.62 * low;
      const lean = 0.6 + 0.82 * e;
      const [sy, sz] = [py + 0.46 * Math.cos(lean), 0.46 * Math.sin(lean)];
      const kick = Math.sin(Math.min(1, p / 0.85) * Math.PI);
      const hand = (x: number, up: number): Vec3Arr => [x, Math.max(0.09, sy + 0.1 * (1 - low) - 0.14 * low + up), sz + 0.22 + 0.3 * e];
      return buildPosture({
        pelvis: [0, py, 0], lean, pelvisPitch: 0.5 + 0.85 * e, headPitch: 0.1 + 0.3 * e - 0.1 * low, headYaw: 0,
        ankleR: [-0.13, 0.1 + 0.42 * e * (1 - low) + 0.2 * kick, -0.5 - 0.3 * e], kneeR: [-0.2, -1, 0.1],
        ankleL: [0.15, 0.1 + 0.3 * e * (1 - low) + 0.1 * kick, -0.42 - 0.38 * e], kneeL: [0.3, -1, 0.1],
        wristR: hand(-0.17, 0), wristL: hand(0.19, 0.03 * (1 - low)), elbowR: [-0.7, 0.1, 0.2], elbowL: [0.7, 0.1, 0.2],
        footR: [0.7 + 0.7 * e, -0.1], footL: [0.7 + 0.7 * e, 0.1],
      });
    }
    if (m.posture === 'LEAD' || m.posture === 'SHUFFLE') {
      // 膝を曲げて手を前に垂らす。横歩きの足は footwork が運ぶ
      const swing = m.posture === 'SHUFFLE' ? Math.sin(m.cycleRad) : 0;
      const sway = m.posture === 'LEAD' ? Math.sin(m.cycleRad * 0.8) * 0.02 : 0;
      return buildPosture({
        pelvis: [sway, 0.71, -0.1], lean: 0.62, curl: 0.8, pelvisPitch: 0.34, headPitch: 0.02, headYaw,
        ankleR: [-0.36, 0.055, 0], ankleL: [0.36, 0.055, 0],
        kneeR: [-0.45, 0.5, 0.9], kneeL: [0.45, 0.5, 0.9],
        wristR: [-0.24 - swing * 0.05, 0.6, 0.36], wristL: [0.24 + swing * 0.05, 0.6, 0.36],
        elbowR: [-0.6, 0.8, -0.1], elbowL: [0.6, 0.8, -0.1],
        footR: [0, -0.3], footL: [0, 0.3],
      }, step, stepW);
    }
    if (m.posture === 'CHEER') return cheerPosture(m.cheer?.kind ?? 'FIST', m.cheer?.t ?? 0, step, stepW, m.cheer?.strong);
    if (m.posture === 'TAG_UP') {
      // 塁に後ろ足を掛け、打球を肩越しに見る
      return buildPosture({
        pelvis: [0, 0.74, 0.08], lean: 0.56, curl: 0.7, pelvisPitch: 0.3, headPitch: -0.12, headYaw,
        ankleR: [-0.12, 0.12, -0.34], ankleL: [0.12, 0.055, 0.34],
        kneeR: [-0.14, 0.4, 0.8], kneeL: [0.14, 0.6, 1.2],
        wristR: [-0.3, 0.86, 0.36], wristL: [0.28, 0.78, -0.24],
        elbowR: [-0.5, 0.7, -0.1], elbowL: [0.5, 0.9, -0.6],
        footR: [0.55, -0.1], footL: [0, 0.05],
      }, step, stepW);
    }
    // STAND：腰に手を当てて息を整える
    const breath = Math.sin(m.cycleRad) * 0.006;
    return buildPosture({
      pelvis: [0.02, 0.885 + breath, 0], lean: 0.07, headPitch: -0.02 + (m.nod ?? 0), headYaw,
      ankleR: [-0.17, 0.055, 0.02], ankleL: [0.16, 0.055, -0.03],
      kneeR: [-0.2, 0.5, 0.6], kneeL: [0.2, 0.5, 0.6],
      wristR: [-0.21, 0.97 + breath, 0.05], wristL: [0.21, 0.97 + breath, 0.05],
      elbowR: [-0.75, 1.05, -0.25], elbowL: [0.75, 1.05, -0.25],
      footR: [0, -0.2], footL: [0, 0.2],
    }, step, stepW);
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
      curl: backCurl,
      neckQ: mirrored ? new THREE.Quaternion(neckQ.x, -neckQ.y, -neckQ.z, neckQ.w) : neckQ.clone(),
    };
  }

  /** 2つの姿勢の中間。手足は骨の長さを保つように膝・肘を解き直す */
  function mixBodyPose(a: BodyPose, b: BodyPose, w: number, footW = w): BodyPose {
    const pos = {} as BodyPose['pos'];
    for (const k of Object.keys(b.pos) as Array<keyof BodyPose['pos']>) {
      const kw = /Ankle|Cleat/.test(k) ? footW : w;
      pos[k] = [0, 1, 2].map((i) => a.pos[k][i] + (b.pos[k][i] - a.pos[k][i]) * kw) as Vec3Arr;
    }
    pos.rKnee = solveTwoBone(pos.rHip, pos.rAnkle, pos.rKnee, 0.43, 0.43);
    pos.lKnee = solveTwoBone(pos.lHip, pos.lAnkle, pos.lKnee, 0.43, 0.43);
    pos.rEl = solveTwoBone(pos.rSh, pos.rWr, pos.rEl, 0.285, 0.258);
    pos.lEl = solveTwoBone(pos.lSh, pos.lWr, pos.lEl, 0.285, 0.258);
    const rot = {} as BodyPose['rot'];
    for (const k of Object.keys(b.rot) as Array<keyof BodyPose['rot']>) rot[k] = a.rot[k].clone().slerp(b.rot[k], /Cleat/.test(k) ? footW : w);
    const neck = a.neckQ || b.neckQ ? (a.neckQ ?? NO_TILT).clone().slerp(b.neckQ ?? NO_TILT, w) : undefined;
    return { pos, rot, curl: a.curl + (b.curl - a.curl) * w, neckQ: neck };
  }

  function writeBodyPose(p: BodyPose) {
    enterRunningRig();
    const set = (o: THREE.Object3D, v: Vec3Arr) => o.position.set(v[0], v[1], v[2]);
    set(pelvisGroup, p.pos.pelvis);
    pelvisGroup.quaternion.copy(p.rot.pelvis);
    set(torsoGroup, p.pos.torso);
    torsoGroup.quaternion.copy(p.rot.torso);
    curlBack(p.curl);
    tiltNeck(p.neckQ);
    set(headGroup, p.pos.head);
    headGroup.quaternion.copy(p.rot.head);
    headMat.uniforms.uMap.value = playerHead.focus;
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
    openRightHand(p, palmOut);
    elbowGuardGroup.visible = false;
    legGuardGroup.visible = false;
    shadowMesh.position.set(p.pos.pelvis[0], 0.015, p.pos.pelvis[2]);
    batGroup.visible = false;
    swingTrail.update([], [], 0.0);
    impactFX.setIntensity(0, new THREE.Vector3());
  }

  const cycleOf = (step: GaitPose) => (step.swing - Math.PI / 2) / (Math.PI * 2) + 0.92;
  const feetOf = (step: GaitPose): [number, number] => [airborneWeight(step.neg.air), airborneWeight(step.pos.air)];

  /** 今の動きの姿勢に、走塁フォームの直しを加える */
  function editedPosture(m: RunnerMotion): BodyPose {
    const pose = computePosture(m);
    const form = runnerFormOf(m.posture);
    if (!form) return pose;
    if (form === 'RUN') {
      const step = footwork.pose();
      return applyRunnerEdit(pose, sampleRunnerEdit(form, cycleOf(step)), { weight: runEditWeight(m.speedMps), feet: feetOf(step) });
    }
    if (form === 'SLIDE') return applyRunnerEdit(pose, sampleRunnerEdit(form, Math.max(0, Math.min(1, m.slideP ?? 1))));
    // 歩いている間は、足は足運びに任せる
    const still = 1 - footwork.weight;
    return applyRunnerEdit(pose, sampleRunnerEdit(form, 0), { feet: [still, still] });
  }

  function runnerFormPose(form: RunnerFormId, t: number, edit: RunnerEditValues | null, opt: RunnerEditOptions = {}): BodyPose {
    if (form === 'RUN') {
      const step = gaitPose(RUNNER_LEG, 8, 0, 1, t);
      return applyRunnerEdit(computeRunPose(step, 0.55, 0.14 + (8 / 8.4) * 0.9), edit, { ...opt, feet: feetOf(step) });
    }
    return applyRunnerEdit(computePosture({ posture: form, cycleRad: 0, speedMps: 0, slideP: t, dtSec: 0 }), edit, opt);
  }

  function applyRunPose(cyclePhase: number, leanRad = 0.55, strideScale = 1.0) {
    lastPosture = null;
    // その場で見せるので、歩幅の割合から速さを逆算する
    const v = Math.max(0.3, ((strideScale - 0.14) / 0.9) * 8.4);
    const step = gaitPose(RUNNER_LEG, v, 0, 1, cyclePhase / (Math.PI * 2));
    writeBodyPose(applyRunnerEdit(computeRunPose(step, leanRad, strideScale), sampleRunnerEdit('RUN', cycleOf(step)), { weight: runEditWeight(v), feet: feetOf(step) }));
  }

  const footwork = new Footwork(RUNNER_LEG);
  let lastPosture: RunnerPosture | null = null;
  let blendFrom: BodyPose | null = null;
  let blendFromYaw = 0;
  let blendT = 0;
  let blendSec = 0.2;

  let carryFrom: THREE.Quaternion | null = null;
  const _carryDir = new THREE.Vector3(-0.12, -0.74, 0.66).normalize();
  const _batDirNow = new THREE.Vector3();
  let palmOut = false;
  function setRunnerMotion(m: RunnerMotion) {
    palmOut = m.posture === 'CHEER' && m.cheer?.kind === 'CLAP';
    const from = m.bat && !isRunningPose ? batGroup.getWorldQuaternion(new THREE.Quaternion()) : null;
    moveRunner(m);
    if (!m.bat || !isRunningPose) return;
    if (from) carryFrom = from.premultiply(rootGroup.getWorldQuaternion(new THREE.Quaternion()).invert());
    const grief = m.posture === 'CHEER' && m.cheer && isGrief(m.cheer.kind) ? m.cheer.kind : null;
    const q = batGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), grief ? griefBatDir(grief, m.cheer!.t, _batDirNow) : _carryDir);
    if (!blendFrom) carryFrom = null;
    // 振り終わりのバットの向きから、さげ持つ向きへ
    if (carryFrom) q.copy(carryFrom.clone().slerp(q.clone(), blendT * blendT * (3 - 2 * blendT)));
    batGroup.position.copy(rHandGroup.position).addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(q), -0.12);
    batGroup.visible = true;
  }
  function moveRunner(m: RunnerMotion) {
    if (m.posture === 'BATTING') return;
    footwork.update(rootGroup, m.dtSec);
    const target = editedPosture(m);
    if (m.dtSec <= 0) {
      lastPosture = m.posture;
      blendFrom = null;
      prevGroupYaw = rootGroup.rotation.y;
      writeBodyPose(target);
      return;
    }
    if (m.posture !== lastPosture) {
      // 打ち終わりから走り出すときは長めに、滑り込みは素早くつなぐ
      blendSec = !isRunningPose ? 0.34 : lastPosture === 'HEAD_SLIDE' ? 0.65 : m.posture === 'SLIDE' || m.posture === 'HEAD_SLIDE' ? 0.12 : 0.24;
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
        // 足は先に新しい運びへ移す（つなぎの間に滑って見えないように）
        const f = Math.min(1, blendT * 2.5);
        if (!m.skipBody) writeBodyPose(mixBodyPose(from, target, e, m.posture === 'SLIDE' || m.posture === 'HEAD_SLIDE' ? e : f * f * (3 - 2 * f)));
        prevGroupYaw = rootGroup.rotation.y;
        return;
      }
    }
    if (!m.skipBody) writeBodyPose(target);
    prevGroupYaw = rootGroup.rotation.y;
  }
  let prevGroupYaw = 0;

  let buntFrom: BodyPose | null = null;
  let buntBatFrom: THREE.Quaternion | null = null;
  /** バントの構え。体は投手へ半分だけ開き、ひざを内に絞って、バットの先を高く出す。高さはひざと股関節で合わせる */
  function setBuntPose(w: number) {
    if (!buntFrom) {
      buntFrom = captureBodyPose();
      buntBatFrom = batGroup.getWorldQuaternion(new THREE.Quaternion())
        .premultiply(rootGroup.getWorldQuaternion(new THREE.Quaternion()).invert());
    }
    /** ホームベースの側（右打者は +X） */
    const side = isLefty ? -1 : 1;
    const h = Math.max(0.42, Math.min(1.2, targetPlateY));
    const reach = 0.92 + Math.max(-0.3, Math.min(0.3, targetPlateX * side));
    const low = 0.85 - h;
    const open = 0.8; // 投手の方向から、体の正面までの角度
    const yaw = Math.PI - side * open;
    const [c, si] = [Math.cos(yaw), Math.sin(yaw)];
    /** 打席での位置（ベース側, 高さ, 捕手側）を、体の正面を +Z とみなした座標へ直す */
    const at = (toPlate: number, y: number, z: number): Vec3Arr => {
      const x = toPlate * side;
      return [x * c - z * si, y, x * si + z * c];
    };
    // バットは、球の当たる所から逆にたどって両手の位置を決める
    const dir = new THREE.Vector3(0.93 * side, 0.3, -0.12).normalize();
    const along = (d: number) => at(reach + dir.x * side * d, h + dir.y * d, -0.02 + dir.z * d);
    const top = along(-0.24);
    const bottom = along(-0.58);
    // 外の球には、体ごとベースへ寄る
    const shift = (reach - 0.92) * 0.6;
    const px = 0.16 + shift;
    const pelvis = at(px, Math.min(0.8, 0.73 - low * 0.5), 0.42);
    const front = at(-0.12, 0.055, 0.12);
    const back = at(0.24, 0.055, 0.68);
    const kneeFront = at(0.5, 0.5, -0.05);
    const kneeBack = at(0.75, 0.5, 0.2);
    const elbowFront = at(-0.1, 0.75, -0.3);
    const elbowBack = at(0.55, 0.45, 0.6);
    const [r, l] = isLefty ? ['front', 'back'] as const : ['back', 'front'] as const;
    const ankle = { front, back };
    const knee = { front: kneeFront, back: kneeBack };
    const wrist = { front: bottom, back: top };
    const elbow = { front: elbowFront, back: elbowBack };
    const foot = { front: [0, -side * 0.1] as [number, number], back: [0, -side * 0.25] as [number, number] };
    const target = rotateBodyPose(buildPosture({
      pelvis, lean: 0.46 + low * 1.0, pelvisPitch: 0.26, headPitch: 0.1 + low * 0.2, headYaw: side * open * 0.85,
      ankleR: ankle[r], ankleL: ankle[l], kneeR: knee[r], kneeL: knee[l],
      wristR: wrist[r], wristL: wrist[l], elbowR: elbow[r], elbowL: elbow[l], footR: foot[r], footL: foot[l],
    }), yaw);
    const e = w * w * (3 - 2 * w);
    writeBodyPose(mixBodyPose(buntFrom, target, e));
    lastPosture = null;
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    batGroup.quaternion.copy(buntBatFrom!).slerp(q, e);
    const lower = isLefty ? rHandGroup.position : lHandGroup.position;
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
    return { pos, rot, curl: p.curl, neckQ: p.neckQ };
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

  function setCheckSwing(progress: number, lurch: number, trail: boolean) {
    lurchM = lurch * 0.13;
    checking = trail ? 'TRAIL' : 'PLAIN';
    setPhase(progress);
    lurchM = 0;
    checking = 'NONE';
  }

  function setReturnToStance(from: number, w: number) {
    const list = battingFrames(battingForm, ownFrames);
    const [a, b] = [list[Math.round(from * 95)], list[0]];
    const mix = (x: number, y: number) => x + (y - x) * w;
    const joints = { ...a.joints };
    for (const k of Object.keys(joints) as BattingJoint[]) {
      joints[k] = [mix(a.joints[k][0], b.joints[k][0]), mix(a.joints[k][1], b.joints[k][1]), mix(a.joints[k][2], b.joints[k][2])];
    }
    const rot = { ...a.rot };
    for (const k of Object.keys(rot) as Array<keyof BattingFrame['rot']>) rot[k] = mix(a.rot[k], b.rot[k]);
    // 前足は、地面のすぐ上を通して戻す
    const lift = 0.05 * Math.sin(Math.PI * w);
    joints.ankle_L[1] += lift;
    joints.toe_L[1] += lift;
    returnFrame = { ...a, joints, rot };
    setPhase(0);
    returnFrame = null;
  }

  function setFormEdit(form: BattingFormId, frames?: BattingFormFrame[]) {
    if (form === battingForm && frames === ownFrames) return;
    battingForm = form;
    ownFrames = frames;
    if (!isRunningPose) setPhase(lastProgress);
  }

  function updateUniform(opts: Partial<PlayerStyleOptions>) {
    if ('face' in opts) {
      playerHead.set(opts.face);
      setFormEdit(formOf(opts.face), ownBatting(opts.face)?.frames);
    }
    if (opts.capColor !== undefined) curCapColor = opts.capColor;
    if (opts.shirtColor !== undefined) curShirtColor = opts.shirtColor;
    if (opts.pantsColor !== undefined) curPantsColor = opts.pantsColor;
    if (opts.undershirtColor !== undefined) curUndershirtColor = opts.undershirtColor;
    if (opts.accentColor !== undefined) curAccentColor = opts.accentColor;
    if (opts.jerseyNumber !== undefined) curJerseyNumber = opts.jerseyNumber;
    if (opts.uniformPattern !== undefined) curUniformPattern = opts.uniformPattern;
    capMark.set(curUniformPattern);
    if ('helmetColor' in opts) curHelmetColor = opts.helmetColor;
    if ('socksColor' in opts) curSocksColor = opts.socksColor;
    if ('socksLine' in opts) curSocksLine = opts.socksLine;

    const cHex = numToHex(curCapColor);
    const sHex = numToHex(curShirtColor);
    const pHex = numToHex(curPantsColor);
    const uHex = numToHex(curUndershirtColor);
    const lHex = numToHex(curAccentColor);

    helmetMat.uniforms.uColor.value.set(numToHex(curHelmetColor ?? curCapColor));
    legGuardMat.uniforms.uColor.value.set(cHex);
    underMat.uniforms.uColor.value.set(uHex);

    torsoTexRight = torsoTexRightSlot.use(createJerseyTorsoTexture, sHex, lHex, curUniformPattern, curJerseyNumber, false, NUMBER_ASPECT, uHex);
    torsoTexLeft = torsoTexLeftSlot.use(createJerseyTorsoTexture, sHex, lHex, curUniformPattern, curJerseyNumber, true, NUMBER_ASPECT, uHex);
    torsoMat.uniforms.uMap.value = isRunningPose ? torsoTexRight : (isLefty ? torsoTexLeft : torsoTexRight);

    armTex = armTexSlot.use(createArmTexture, sHex, lHex, uHex, curUniformPattern, ARM_CUFF);
    armMat.uniforms.uMap.value = armTex;

    pantsTex = pantsTexSlot.use(createPantsTexture, pHex, lHex, curUniformPattern);
    pantsMat.uniforms.uMap.value = pantsTex;

    legTex = legTexSlot.use(createLegTexture, pHex, lHex, numToHex(curSocksColor ?? curUndershirtColor), curUniformPattern, LEG_HEM, curSocksLine);
    legMat.uniforms.uMap.value = legTex;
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
    setRunCycle: (cyclePhase: number, leanRad = 0.55, strideScale = 1.0) => {
      applyRunPose(cyclePhase, leanRad, strideScale);
    },
    setRunnerMotion,
    runnerFormPose,
    showRunnerForm: (form, t) => {
      lastPosture = null;
      writeBodyPose(runnerFormPose(form, t, sampleRunnerEdit(form, t)));
    },
    setBuntPose,
    getBatWorldTransform: (pos: THREE.Vector3, quat: THREE.Quaternion) => {
      batGroup.updateWorldMatrix(true, false);
      batGroup.matrixWorld.decompose(pos, quat, new THREE.Vector3());
    },
    setImpactGlow: (on: boolean) => {
      impactGlow = on;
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
    setBattingForm: (form: BattingFormId) => setFormEdit(form),
    setFormEdit,
    setReturnToStance,
    setCheckSwing,
    setFollowsBall: (on: boolean) => {
      followsBall = on;
    },
    setUniform: updateUniform,
    isFaceReady: () => playerHead.ready,
    prepareFace: (face) => playerHead.prepare(face),
    getBatImpactWorldPosition: (targetVec: THREE.Vector3) => {
      return targetVec.set(targetPlateX, targetPlateY, 0.18);
    },
    dispose: () => {
      torsoCurl.dispose();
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
      crownGeo.dispose();
      visorGeo.dispose();
      flapGeo.dispose();
      napeGeo.dispose();
      gripGeo.dispose();
      openHandGeo.dispose();
      shoeGeo.dispose();
      soleGeo.dispose();
      for (const t of [playerHead, neckMat, torsoTexRightSlot, torsoTexLeftSlot, armTexSlot, legTexSlot, pantsTexSlot]) t.dispose();
      earflapGroup.clear();
      batBarrelGeo.dispose();
      batTopGeo.dispose();
      batGripGeo.dispose();
      batKnobGeo.dispose();
      shadowGeo.dispose();
      swingTrail.dispose();
      impactFX.dispose();

      helmetMat.dispose();
      capMark.dispose();
      underMat.dispose();
      pantsMat.dispose();
      armMat.dispose();
      legMat.dispose();
      legGuardMat.dispose();
      soleMat.dispose();
      torsoMat.dispose();
      headMat.dispose();
      skinMat.dispose();
      beltMat.dispose();
      cleatMat.dispose();
      battingGloveWhiteMat.dispose();
      guardMat.dispose();
      guardTrimMat.dispose();
      batGoldMat.dispose();
      batGripMat.dispose();
      buckleMat.dispose();
      highlightMat.dispose();
    },
  };
}
