import * as THREE from 'three';
import {
  physicsReleaseLocal,
  pitcherMsAtPhase,
  pitcherPhaseAtMs,
  samplePitcherPose,
  throwingArmPoints,
} from './pitcherMotion';

export type PitchingFormType =
  | 'OVERHAND_HIGH'
  | 'OVERHAND_LOW'
  | 'THREE_QUARTERS'
  | 'SIDEARM'
  | 'SUBMARINE';

export interface CustomFormModifiers {
  legLiftMod?: number;     // -0.5 .. +0.5 (足上げ高さ微調整)
  pelvisDropMod?: number;  // -0.3 .. +0.3 (沈み込み深さ微調整)
  armSlotModDeg?: number;  // -30 .. +30 (腕の振り出し角度微調整)
  torsoTiltModDeg?: number;// -20 .. +20 (上体の傾き微調整)
  legLiftHeight?: number;      // 0.2 .. 1.5 (1.0 = 標準)
  pelvisSinkDepth?: number;    // 0.5 .. 1.5 (1.0 = 標準)
  armSlotOffsetDeg?: number;   // -35 .. +35
  torsoTiltOffsetDeg?: number; // -25 .. +25
  strideLengthScale?: number;  // 0.7 .. 1.3
}

export type PitchFormModifiers = CustomFormModifiers;

export interface AnimatedPlayerBillboard {
  group: THREE.Group;
  setFrame: (frame: number) => void;
  /** 0.0 (①構え) 〜 1.0 (⑪フィニッシュ) の連続投球進捗を設定 */
  setPhase?: (progress: number) => void;
  setPitchingForm?: (form: PitchingFormType) => void;
  setThrows?: (throws: 'R' | 'L') => void;
  getThrows?: () => 'R' | 'L';
  setFormModifiers?: (mods: CustomFormModifiers) => void;
  setUniform?: (opts: Partial<PlayerStyleOptions>) => void;
  setViewAngle?: (angle: 'PITCH_VIEW' | 'SIDE_3B_VIEW' | 'FRONT_SUB_VIEW') => void;
  setColorMaskMode?: (enabled: boolean) => void;
  getReleaseWorldPosition?: (targetVec: THREE.Vector3) => THREE.Vector3;
  dispose: () => void;
}

export interface AnimatedPitcher3D extends AnimatedPlayerBillboard {
  setPhase: (progress: number) => void;
  setPitchingForm: (form: PitchingFormType) => void;
  setThrows: (throws: 'R' | 'L') => void;
  getThrows: () => 'R' | 'L';
  setFormModifiers: (mods: CustomFormModifiers) => void;
  setUniform: (opts: Partial<PlayerStyleOptions>) => void;
  setViewAngle?: (angle: 'PITCH_VIEW' | 'SIDE_3B_VIEW' | 'FRONT_SUB_VIEW') => void;
  setColorMaskMode?: (enabled: boolean) => void;
  /** 弾道計算に使う出発点（見た目の手の位置とは別に固定） */
  getReleaseWorldPosition: (targetVec: THREE.Vector3) => THREE.Vector3;
  /** いま手に見えている球の位置 */
  getHandBallWorldPosition: (targetVec: THREE.Vector3) => THREE.Vector3;
  /**
   * 守備動作（applyFielderRigMotion）がボーンを動かした直後に毎フレーム呼ぶ。
   * 利き腕の左右をそろえ、投球の終わりの姿勢から守備姿勢へなめらかに移す。
   */
  blendIntoFielding: (dtSec: number) => void;
  rigBones?: {
    rigRoot: THREE.Group;
    pelvisBone: THREE.Group;
    spineBone: THREE.Group;
    headBone: THREE.Group;
    rShoulderBone: THREE.Group;
    rElbowBone: THREE.Group;
    lShoulderBone: THREE.Group;
    lElbowBone: THREE.Group;
    rHipBone: THREE.Group;
    rKneeBone: THREE.Group;
    rAnkleBone: THREE.Group;
    lHipBone: THREE.Group;
    lKneeBone: THREE.Group;
    lAnkleBone: THREE.Group;
    handBallMesh?: THREE.Object3D;
    shadowMesh?: THREE.Object3D;
  };
}

export function numToHex(n: number): string {
  return '#' + (n & 0xffffff).toString(16).padStart(6, '0');
}

export interface PlayerStyleOptions {
  capColor: number;
  shirtColor: number;
  pantsColor: number;
  undershirtColor?: number;
  accentColor?: number;
  jerseyNumber?: number;
  uniformPattern?: 'NORMAL' | 'PINSTRIPE' | 'ACCENT_LINE';
  throws?: 'R' | 'L';
  bats?: 'R' | 'L';
  pitchingForm?: PitchingFormType;
}

// ===========================================================================
// 共通：本格スポーツアニメ調 GLSL 2階調セルシェーダー ＆ 外周シルエット黒主線シェーダー
// （ACESFilmicToneMapping による白飛び・色褪せを防ぎ、パキッとした2Dセル画の1影と主線を描画）
// ===========================================================================
export function createAnimeCelMaterial(options: {
  color?: THREE.Color | string | number;
  map?: THREE.Texture | null;
  shadowTint?: THREE.Vector3;
  isFlat?: boolean;
}): THREE.ShaderMaterial {
  const baseCol = new THREE.Color(options.color !== undefined ? options.color : 0xffffff);
  // 白ユニフォームが泥色・灰色ブロックにならないよう、アニメ本編に準拠した明るく清潔なソフトシャドウ
  const sTint = options.shadowTint || new THREE.Vector3(0.91, 0.93, 0.96);
  const isFlatVal = options.isFlat ? 1 : 0;

  return new THREE.ShaderMaterial({
    toneMapped: false,
    uniforms: {
      uColor: { value: baseCol },
      uMap: { value: options.map || null },
      uUseMap: { value: options.map ? 1 : 0 },
      uIsFlat: { value: isFlatVal },
      // カメラ前方斜め上（スタジアム照明・太陽光）から注ぐ自然なキーライト
      uLightDir: { value: new THREE.Vector3(-0.25, 0.78, 0.58).normalize() },
      uShadowTint: { value: sTint },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vNormal = normalize(normalMatrix * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform sampler2D uMap;
      uniform int uUseMap;
      uniform int uIsFlat;
      uniform vec3 uLightDir;
      uniform vec3 uShadowTint;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec2 vUv;
      void main() {
        vec4 texCol = (uUseMap == 1) ? texture2D(uMap, vUv) : vec4(1.0);
        vec3 base = uColor * texCol.rgb;

        // 完全フラットモード（胴体など、3D曲面陰影による「四角い箱」の錯覚を100%根絶するアニメセル純白）
        if (uIsFlat == 1) {
          gl_FragColor = vec4(base, texCol.a);
          return;
        }

        float ndotl = dot(normalize(vNormal), uLightDir);
        // 滑らかで自然なアニメセル陰影階調
        float shadeStep = smoothstep(-0.25, 0.28, ndotl);
        vec3 shaded = mix(base * uShadowTint, base * 1.01, shadeStep);
        // 輪郭際立ちのアニメ調リムハイライト
        float rim = 1.0 - max(0.0, dot(normalize(vNormal), normalize(vViewDir)));
        float rimStep = smoothstep(0.76, 0.84, rim) * shadeStep;
        vec3 finalCol = mix(shaded, min(vec3(1.0), base * 1.14 + vec3(0.06)), rimStep * 0.45);
        gl_FragColor = vec4(finalCol, texCol.a);
      }
    `,
  });
}

/**
 * 関節内部に黒い輪っかが出ない「外周シルエット専用・法線押し出し黒インク主線」マテリアル
 */
function createAnimeOutlineMaterial(thickness: number = 0.011): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    toneMapped: false,
    side: THREE.BackSide,
    uniforms: {
      uThickness: { value: thickness },
      uOutlineColor: { value: new THREE.Color(0x111827) },
    },
    vertexShader: `
      uniform float uThickness;
      void main() {
        // Y軸（長手方向）へのハミ出しを抑え、X/Z外周法線方向へ押し出すことで関節の継ぎ目黒線を消去
        vec3 n = normalize(vec3(normal.x, normal.y * 0.25, normal.z));
        vec3 extruded = position + n * uThickness;
        vec4 clipPos = projectionMatrix * modelViewMatrix * vec4(extruded, 1.0);
        // 深度バイアスをわずかに奥へ逃がし、隣接パーツ同士が重なる関節内部の黒線を隠す
        clipPos.z += 0.0022 * clipPos.w;
        gl_Position = clipPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uOutlineColor;
      void main() {
        gl_FragColor = vec4(uOutlineColor, 1.0);
      }
    `,
  });
}

export function createCelMesh(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  outlineScale: number = 1.04,
): THREE.Group {
  const grp = new THREE.Group();
  const mainMesh = new THREE.Mesh(geo, mat);
  grp.add(mainMesh);

  if (outlineScale > 1.0) {
    const thickness = Math.max(0.003, (outlineScale - 1.0) * 0.08);
    const outMesh = new THREE.Mesh(geo, createAnimeOutlineMaterial(thickness));
    grp.add(outMesh);
  }
  return grp;
}

/**
 * 2Dスポーツアニメ調の顔・表情・刈り上げ黒髪テクスチャ生成（『ダイヤのA』『MAJOR』風）
 * SphereGeometry の UV:
 *   正面 (+Z, キャッチャー方向) = u: 0.75 (x = 384) または rotateY(-Math.PI/2) 後に u: 0.5 (x = 256)
 *   ここでは headGeo.rotateY(-Math.PI / 2) を行い、u = 0.5 (x = 256) を顔正面 (+Z) に配置！
 */
export function createAnimeHeadTexture(skinHex: string = '#f1c29b', hairHex: string = '#1c1917'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // 1. 肌ベース色
  ctx.fillStyle = skinHex;
  ctx.fillRect(0, 0, 512, 512);

  // 2. 後頭部・側頭部の高校球児らしい刈り上げ・スポーツ刈り黒髪 (u=0..150, u=362..512, 上部 y=0..195)
  ctx.fillStyle = hairHex;
  ctx.fillRect(0, 0, 512, 188);
  // 後頭部〜襟足の深い刈り上げ（背面カメラからも自然な黒髪襟足に見えるよう y=400 までカバー）
  ctx.fillRect(0, 188, 150, 212);
  ctx.fillRect(362, 188, 150, 212);
  ctx.fillStyle = 'rgba(28, 25, 23, 0.55)';
  ctx.fillRect(0, 400, 146, 22);
  ctx.fillRect(366, 400, 146, 22);
  ctx.fillStyle = hairHex;
  // もみあげ（シャープなアニメ調エッジ）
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

  // 3. 帽子のツバ下のセルアニメ1影（額〜目元の上のシャープな影）
  ctx.fillStyle = 'rgba(168, 108, 74, 0.38)';
  ctx.fillRect(148, 175, 216, 48);

  // 4. 精悍なアニメ調の眉（太く力強い勝負師の眉）
  ctx.strokeStyle = '#18181b';
  ctx.lineWidth = 7.5;
  ctx.lineCap = 'round';
  // 右眉（向かって左 x=202..242）
  ctx.beginPath();
  ctx.moveTo(196, 224);
  ctx.lineTo(240, 234);
  ctx.stroke();
  // 左眉（向かって右 x=272..316）
  ctx.beginPath();
  ctx.moveTo(316, 224);
  ctx.lineTo(272, 234);
  ctx.stroke();

  // 5. アニメ調の鋭い瞳（白目＋黒目＋ハイライト）
  const drawAnimeEye = (cx: number, cy: number, dir: number) => {
    // 白目
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(cx - 20, cy + 2);
    ctx.quadraticCurveTo(cx, cy - 14, cx + 20, cy + 2);
    ctx.quadraticCurveTo(cx, cy + 13, cx - 20, cy + 2);
    ctx.closePath();
    ctx.fill();

    // 上まぶたの太い黒アイライン
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.moveTo(cx - 21, cy + 2);
    ctx.quadraticCurveTo(cx, cy - 14, cx + 21, cy + 2);
    ctx.stroke();

    // 虹彩・瞳孔
    ctx.fillStyle = '#1e1b18';
    ctx.beginPath();
    ctx.arc(cx + dir * 2, cy + 1, 9.5, 0, Math.PI * 2);
    ctx.fill();

    // 瞳の白ハイライト（アニメ特有の輝き）
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx - 3, cy - 3, 3.5, 0, Math.PI * 2);
    ctx.fill();
  };
  drawAnimeEye(218, 254, 1);
  drawAnimeEye(294, 254, -1);

  // 6. アニメ調の鼻筋と三角影
  ctx.fillStyle = 'rgba(155, 95, 62, 0.55)';
  ctx.beginPath();
  ctx.moveTo(256, 258);
  ctx.lineTo(246, 302);
  ctx.lineTo(258, 305);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(256, 262);
  ctx.lineTo(250, 302);
  ctx.stroke();

  // 7. 引き締まった口元（闘志を秘めた一文字）
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 4.2;
  ctx.beginPath();
  ctx.moveTo(234, 338);
  ctx.quadraticCurveTo(256, 333, 278, 338);
  ctx.stroke();

  // あご下のセル影
  ctx.fillStyle = 'rgba(155, 95, 62, 0.42)';
  ctx.beginPath();
  ctx.ellipse(256, 395, 65, 24, 0, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 3Dユニフォーム上着（背中・胸・背番号・縦じま・ライン・アニメ服シワ）の動的Canvasテクスチャ生成
 * CylinderGeometry のデフォルト UV:
 *   u = 0.5 (x = 256) が -Z（背面＝センターカメラ側）！
 *   u = 0.0 / 1.0 (x = 0, 512) が +Z（胸正面＝本塁側）！
 */
export function createJerseyTorsoTexture(
  shirtHex: string,
  lineHex: string,
  pattern: 'NORMAL' | 'PINSTRIPE' | 'ACCENT_LINE',
  _jerseyNumber: number,
  _withWhitePatch: boolean = false,
  _isLefty: boolean = false,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // 1. ベース生地色
  ctx.fillStyle = shirtHex;
  ctx.fillRect(0, 0, 512, 512);

  // 2. デザインパターン（縦じま / 中央＆肩ライン）
  if (pattern === 'PINSTRIPE') {
    ctx.strokeStyle = lineHex;
    ctx.lineWidth = 4.5;
    for (let x = 8; x < 512; x += 22) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 512);
      ctx.stroke();
    }
  }
  // ※ ACCENT_LINE の胸前立て縦ライン・ボタン列は、横向き打者の胸に縦長の「しかくい箱（灰色の帯）」として
  //   見えてしまうため胴体では描画しない（パンツ側のラインは維持）。

  // ※ 胴体テクスチャ上の幾何学的線画（背番号「4」の閉じた四角、ラグラン縫い目、ヨーク線、影ポリゴン）を
  // 100%完全撤廃。純白の無地生地にし、「四角い箱」に見える要素を完全に排除。

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.offset.x = 0.0;
  return tex;
}

/**
 * パンツ用テクスチャ（無地・縦じま・サイドライン ＋ アニメ調の膝・太ももシワ線）
 */
export function createPantsTexture(
  pantsHex: string,
  lineHex: string,
  pattern: 'NORMAL' | 'PINSTRIPE' | 'ACCENT_LINE',
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = pantsHex;
  ctx.fillRect(0, 0, 256, 256);

  if (pattern === 'PINSTRIPE') {
    ctx.strokeStyle = lineHex;
    ctx.lineWidth = 2.8;
    for (let x = 6; x < 256; x += 16) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
  } else if (pattern === 'ACCENT_LINE') {
    ctx.fillStyle = lineHex;
    ctx.fillRect(60, 0, 6, 256);
    ctx.fillRect(190, 0, 6, 256);
  }

  // アニメ調の太もも・膝裏シワ線
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.lineWidth = 3.0;
  ctx.beginPath();
  ctx.moveTo(95, 165);
  ctx.lineTo(155, 178);
  ctx.moveTo(105, 195);
  ctx.lineTo(148, 188);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

/**
 * ストッキング（ソックス）用テクスチャ（高校野球伝統の白2本ライン対応）
 */
export function createSocksTexture(underHex: string, shirtHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = underHex;
  ctx.fillRect(0, 0, 128, 128);

  // 白2本ライン
  ctx.fillStyle = shirtHex;
  ctx.fillRect(0, 32, 128, 10);
  ctx.fillRect(0, 50, 128, 10);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 半袖ユニフォーム袖用テクスチャ（無地・縦じま・袖口ライン ＋ アニメ調の袖シワ線）
 */
export function createSleeveTexture(
  shirtHex: string,
  lineHex: string,
  pattern: 'NORMAL' | 'PINSTRIPE' | 'ACCENT_LINE',
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = shirtHex;
  ctx.fillRect(0, 0, 128, 128);

  if (pattern === 'PINSTRIPE') {
    ctx.strokeStyle = lineHex;
    ctx.lineWidth = 2.5;
    for (let x = 6; x < 128; x += 14) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 128);
      ctx.stroke();
    }
  } else if (pattern === 'ACCENT_LINE') {
    // 袖口のトリムライン
    ctx.fillStyle = lineHex;
    ctx.fillRect(0, 104, 128, 11);
  }

  // アニメ調の袖シワ主線
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.42)';
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.moveTo(24, 52);
  ctx.lineTo(72, 66);
  ctx.moveTo(46, 80);
  ctx.lineTo(94, 72);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

// ===========================================================================
// 2. 案B：3D骨格ボーン ＋ セルアニメ調トゥーンシェーダー投手モデル
//    動きのデータと補間は pitcherMotion.ts
// ===========================================================================
export function createAnimatedPitcher(options: PlayerStyleOptions): AnimatedPitcher3D {
  return create3DPitcherRig(options);
}

export function create3DPitcherRig(options: PlayerStyleOptions): AnimatedPitcher3D {
  const rootGroup = new THREE.Group();
  let curCapColor = options.capColor;
  let curShirtColor = options.shirtColor ?? 0xf8fafc;
  let curPantsColor = options.pantsColor ?? 0xf8fafc;
  let curUndershirtColor = options.undershirtColor ?? curCapColor;
  let curAccentColor = options.accentColor ?? curCapColor;
  let curJerseyNumber = options.jerseyNumber ?? 1;
  let curUniformPattern: 'NORMAL' | 'PINSTRIPE' | 'ACCENT_LINE' =
    options.uniformPattern ?? 'ACCENT_LINE';

  let currentForm: PitchingFormType = options.pitchingForm || 'OVERHAND_HIGH';
  let currentThrows: 'R' | 'L' = options.throws || 'R';
  let lastProgress = 0.0;
  let formMods: CustomFormModifiers = {
    legLiftMod: 0,
    pelvisDropMod: 0,
    armSlotModDeg: 0,
    torsoTiltModDeg: 0,
  };

  const capHex = numToHex(curCapColor);
  const shirtHex = numToHex(curShirtColor);
  const pantsHex = numToHex(curPantsColor);
  const underHex = numToHex(curUndershirtColor);
  const lineHex = numToHex(curAccentColor);

  const headTex = createAnimeHeadTexture('#f1c29b', '#1c1917');
  let torsoTexRight = createJerseyTorsoTexture(shirtHex, lineHex, curUniformPattern, curJerseyNumber, false, false);
  let torsoTexLeft = createJerseyTorsoTexture(shirtHex, lineHex, curUniformPattern, curJerseyNumber, false, true);
  let sleeveTex = createSleeveTexture(shirtHex, lineHex, curUniformPattern);
  let pantsTex = createPantsTexture(pantsHex, lineHex, curUniformPattern);
  let socksTex = createSocksTexture(underHex, shirtHex);

  const capMat = createAnimeCelMaterial({ color: capHex });
  const underMat = createAnimeCelMaterial({ color: underHex });
  const pantsMat = createAnimeCelMaterial({ color: 0xffffff, map: pantsTex });
  const shirtPlainMat = createAnimeCelMaterial({ color: 0xffffff, map: sleeveTex });
  const torsoMat = createAnimeCelMaterial({ color: 0xffffff, map: currentThrows === 'L' ? torsoTexLeft : torsoTexRight });
  const socksMat = createAnimeCelMaterial({ color: 0xffffff, map: socksTex });
  const headMat = createAnimeCelMaterial({
    color: 0xffffff,
    map: headTex,
    shadowTint: new THREE.Vector3(0.82, 0.72, 0.68),
  });
  const skinMat = createAnimeCelMaterial({
    color: '#f1c29b',
    shadowTint: new THREE.Vector3(0.82, 0.72, 0.68),
  });
  const beltMat = createAnimeCelMaterial({ color: '#18181b' });
  const gloveMat = createAnimeCelMaterial({ color: '#854d0e' });
  const cleatMat = createAnimeCelMaterial({ color: '#0f172a' });
  const whiteMat = createAnimeCelMaterial({ color: '#ffffff' });

  // -------------------------------------------------------------------------
  // 骨格ボーン階層（Hierarchy）の構築（関節球補間により継ぎ目のない2Dセルアニメ造形）
  // -------------------------------------------------------------------------
  const rigRoot = new THREE.Group();
  rootGroup.add(rigRoot);

  // マウンド上の落ち影（足元に追従）
  const shadowMesh = new THREE.Mesh(
    new THREE.CircleGeometry(0.44, 32),
    new THREE.MeshBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.36 }),
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.set(0, 0.02, 0);
  rigRoot.add(shadowMesh);

  // 1. PelvisBone（骨盤・腰・ベルト：アスリートの引き締まった腰回り）
  const pelvisBone = new THREE.Group();
  rigRoot.add(pelvisBone);

  const pelvisGeo = new THREE.CylinderGeometry(0.140, 0.124, 0.18, 32);
  pelvisGeo.scale(1.10, 1.0, 0.84);
  const pelvisMesh = createCelMesh(pelvisGeo, pantsMat, 1.055);
  pelvisMesh.position.set(0, 0.0, 0);
  pelvisBone.add(pelvisMesh);

  // 黒革ベルト＋金色バックル（正面 +Z）
  const beltGeo = new THREE.CylinderGeometry(0.144, 0.144, 0.042, 32);
  beltGeo.scale(1.10, 1.0, 0.85);
  const beltMesh = createCelMesh(beltGeo, beltMat, 1.04);
  beltMesh.position.set(0, 0.082, 0);
  pelvisBone.add(beltMesh);

  // 2. SpineBone（逆三角形のアスリート体型上体・背番号キャンバス）
  const spineBone = new THREE.Group();
  spineBone.position.set(0, 0.09, 0);
  pelvisBone.add(spineBone);

  // CylinderGeometry はデフォルトで u = 0.5 (x = 256) が -Z（背面＝センターカメラ側）を向く！
  // ※ 32分割で滑らかにし、角張りを一掃
  const torsoGeo = new THREE.CylinderGeometry(0.165, 0.130, 0.44, 32, 10);
  torsoGeo.scale(1.12, 1.0, 0.76);
  const torsoMesh = createCelMesh(torsoGeo, torsoMat, 1.055);
  torsoMesh.position.set(0, 0.225, 0);
  spineBone.add(torsoMesh);

  // 胴体のしなり：下端は骨盤の向き、上端は胸の向きに合わせ、間を曲線でつなぐ
  const torsoRestPos = torsoGeo.attributes.position.clone();
  const torsoRestNormal = torsoGeo.attributes.normal.clone();
  const chestFront = new THREE.Group();
  spineBone.add(chestFront);
  let torsoBent = false;
  const bendRing = new THREE.Quaternion();
  const bendVec = new THREE.Vector3();
  const bendRise = new THREE.Vector3();

  function bendTorso(spineQ: THREE.Quaternion, arch: number) {
    const pelvisInChest = spineQ.clone().invert();
    const rise = bendRise.set(0, 1, 0).applyQuaternion(pelvisInChest);
    const pos = torsoGeo.attributes.position;
    const nor = torsoGeo.attributes.normal;
    const L = 0.44;
    for (let i = 0; i < pos.count; i++) {
      const h = Math.max(0, Math.min(1, (torsoRestPos.getY(i) + L / 2) / L));
      const g = (1 - h) * (1 - h);
      bendRing.identity().slerp(pelvisInChest, g);
      const m0 = (h * h * h - 2 * h * h + h) * L;
      const bulge = arch * 4 * h * (1 - h);
      // 中心線：下端の接線 = 骨盤の上方向、上端の接線 = 胸の上方向
      const cx = rise.x * m0;
      const cy = (3 * h * h - 2 * h * h * h) * L + rise.y * m0 + (h * h * h - h * h) * L - L / 2;
      const cz = rise.z * m0 + bulge;
      bendVec.set(torsoRestPos.getX(i), 0, torsoRestPos.getZ(i)).applyQuaternion(bendRing);
      pos.setXYZ(i, bendVec.x + cx, bendVec.y + cy, bendVec.z + cz);
      bendVec.fromBufferAttribute(torsoRestNormal, i).applyQuaternion(bendRing);
      nor.setXYZ(i, bendVec.x, bendVec.y, bendVec.z);
    }
    pos.needsUpdate = true;
    nor.needsUpdate = true;
    chestFront.position.z = arch * 0.8;
    torsoBent = true;
  }

  function relaxTorso() {
    if (!torsoBent) return;
    bendTorso(new THREE.Quaternion(), 0);
    torsoBent = false;
  }

  // ユニフォームの立体前立て＆アニメ胸ボタン（プロトタイプアニメパーツ）
  const placketGeo = new THREE.BoxGeometry(0.024, 0.20, 0.006);
  const placketMesh = createCelMesh(placketGeo, shirtPlainMat, 1.05);
  placketMesh.position.set(0, 0.31, 0.116);
  chestFront.add(placketMesh);

  const buttonGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.005, 12);
  buttonGeo.rotateX(Math.PI / 2);
  const buttonMat = createAnimeCelMaterial({ color: '#f8fafc', shadowTint: new THREE.Vector3(0.7, 0.7, 0.75) });
  const btn1 = createCelMesh(buttonGeo, buttonMat, 1.06);
  btn1.position.set(0, 0.36, 0.120);
  const btn2 = createCelMesh(buttonGeo, buttonMat, 1.06);
  btn2.position.set(0, 0.28, 0.120);
  chestFront.add(btn1, btn2);

  // 肩の丸み（ラグランショルダーのなだらかなライン：右 +X, 左 -X）
  const shoulderCapGeo = new THREE.SphereGeometry(0.062, 24, 20);
  const rShoulderCap = createCelMesh(shoulderCapGeo, shirtPlainMat, 1.05);
  rShoulderCap.position.set(0.160, 0.385, 0);
  const lShoulderCap = createCelMesh(shoulderCapGeo, shirtPlainMat, 1.05);
  lShoulderCap.position.set(-0.160, 0.385, 0);
  spineBone.add(rShoulderCap, lShoulderCap);

  // アンダーシャツのハイネック襟元
  const collarGeo = new THREE.CylinderGeometry(0.068, 0.076, 0.052, 32);
  const collarMesh = createCelMesh(collarGeo, underMat, 1.055);
  collarMesh.position.set(0, 0.44, 0);
  spineBone.add(collarMesh);

  // ユニフォームの立体Vネック襟パーツ（アンダーシャツに重なるアウター襟）
  const vCollarGeo = new THREE.CylinderGeometry(0.074, 0.082, 0.022, 28, 1, true, -Math.PI * 0.42, Math.PI * 0.84);
  const vCollarMesh = createCelMesh(vCollarGeo, shirtPlainMat, 1.06);
  vCollarMesh.position.set(0, 0.432, 0.008);
  vCollarMesh.rotation.x = 0.14;
  spineBone.add(vCollarMesh);

  // 3. Neck & HeadBone（2Dアニメ顔＆刈り上げ髪テクスチャ ＋ 野球帽 — 常に捕手へ LookAt ロック！）
  const neckBone = new THREE.Group();
  neckBone.position.set(0, 0.45, 0);
  spineBone.add(neckBone);

  const neckGeo = new THREE.CylinderGeometry(0.054, 0.060, 0.085, 24);
  const neckMesh = createCelMesh(neckGeo, skinMat, 1.06);
  neckMesh.position.set(0, 0.035, 0);
  neckBone.add(neckMesh);

  const headBone = new THREE.Group();
  headBone.position.set(0, 0.08, 0);
  neckBone.add(headBone);

  // 頭部（SphereGeometry は rotateY(-Math.PI/2) で u=0.5 が +Z 正面＝顔になる）
  const headGeo = new THREE.SphereGeometry(0.108, 28, 24);
  headGeo.rotateY(-Math.PI / 2);
  headGeo.scale(0.94, 1.07, 0.98);
  const headMesh = createCelMesh(headGeo, headMat, 1.06);
  headMesh.position.set(0, 0.062, 0);
  headBone.add(headMesh);

  // 両耳
  const earGeo = new THREE.SphereGeometry(0.024, 12, 12);
  earGeo.scale(0.55, 1.12, 0.8);
  const lEar = createCelMesh(earGeo, skinMat, 1.07);
  lEar.position.set(-0.098, 0.056, 0);
  const rEar = createCelMesh(earGeo, skinMat, 1.07);
  rEar.position.set(0.098, 0.056, 0);
  headBone.add(lEar, rEar);

  // 野球帽ドーム
  const capDomeGeo = new THREE.SphereGeometry(0.116, 28, 20, 0, Math.PI * 2, 0, Math.PI * 0.56);
  capDomeGeo.scale(0.96, 0.96, 1.04);
  const capDome = createCelMesh(capDomeGeo, capMat, 1.06);
  capDome.position.set(0, 0.084, 0);
  headBone.add(capDome);

  // 帽子の天ボタン（クラウントップ）
  const capBtnGeo = new THREE.SphereGeometry(0.012, 16, 12);
  const capBtn = createCelMesh(capBtnGeo, capMat, 1.05);
  capBtn.position.set(0, 0.178, 0.010);
  headBone.add(capBtn);

  // 帽子フロントの立体校章エンブレム
  const emblemGeo = new THREE.BoxGeometry(0.032, 0.034, 0.008);
  const emblemMat = createAnimeCelMaterial({ color: '#f59e0b', shadowTint: new THREE.Vector3(0.7, 0.5, 0.2) });
  const emblemMesh = createCelMesh(emblemGeo, emblemMat, 1.06);
  emblemMesh.position.set(0, 0.118, 0.112);
  emblemMesh.rotation.x = -0.15;
  headBone.add(emblemMesh);

  // 野球帽のツバ（正面 +Z 方向＝キャッチャー方向へシャープに突き出す）
  const visorGeo = new THREE.CylinderGeometry(0.110, 0.110, 0.016, 24, 1, false, -Math.PI * 0.42, Math.PI * 0.84);
  visorGeo.scale(0.94, 1.0, 1.38);
  const visorMesh = createCelMesh(visorGeo, capMat, 1.06);
  visorMesh.position.set(0, 0.082, 0.058);
  visorMesh.rotation.x = 0.14;
  headBone.add(visorMesh);

  // 【最重要】立体アニメ前髪パーツ（帽子のツバの下から額へ鋭く垂れるシャープな毛束）
  const bangsGroup = new THREE.Group();
  const hairMat = createAnimeCelMaterial({
    color: '#1c1917',
    shadowTint: new THREE.Vector3(0.5, 0.45, 0.5),
  });

  const bangCenterGeo = new THREE.ConeGeometry(0.018, 0.055, 4);
  bangCenterGeo.rotateX(Math.PI);
  bangCenterGeo.scale(1.0, 1.0, 0.45);
  const bangCenter = createCelMesh(bangCenterGeo, hairMat, 1.06);
  bangCenter.position.set(0, 0.076, 0.106);
  bangCenter.rotation.x = 0.18;
  bangsGroup.add(bangCenter);

  const bangLeftGeo = new THREE.ConeGeometry(0.015, 0.048, 4);
  bangLeftGeo.rotateX(Math.PI);
  bangLeftGeo.scale(1.0, 1.0, 0.4);
  const bangLeft = createCelMesh(bangLeftGeo, hairMat, 1.06);
  bangLeft.position.set(-0.032, 0.078, 0.102);
  bangLeft.rotation.x = 0.16;
  bangLeft.rotation.z = -0.22;
  bangsGroup.add(bangLeft);

  const bangRightGeo = new THREE.ConeGeometry(0.015, 0.048, 4);
  bangRightGeo.rotateX(Math.PI);
  bangRightGeo.scale(1.0, 1.0, 0.4);
  const bangRight = createCelMesh(bangRightGeo, hairMat, 1.06);
  bangRight.position.set(0.032, 0.078, 0.102);
  bangRight.rotation.x = 0.16;
  bangRight.rotation.z = 0.22;
  bangsGroup.add(bangRight);

  headBone.add(bangsGroup);

  // 4. 右腕（投球腕：右側 +X = +0.160、Shoulder_R -> Elbow_R -> Wrist_R + BallInHand）
  const rShoulderBone = new THREE.Group();
  rShoulderBone.position.set(0.160, 0.38, 0);
  spineBone.add(rShoulderBone);

  // ユニフォーム半袖（右上腕：筋肉の丸みを持つなだらかなテーパー造形）
  const sleeveGeo = new THREE.CylinderGeometry(0.052, 0.048, 0.23, 32, 1, true);
  const rSleeve = createCelMesh(sleeveGeo, shirtPlainMat, 1.06);
  rSleeve.position.set(0, -0.11, 0);
  rShoulderBone.add(rSleeve);

  const rElbowBone = new THREE.Group();
  rElbowBone.position.set(0, -0.225, 0);
  rShoulderBone.add(rElbowBone);

  // 肘関節球（曲げた時の隙間を完全に埋める）
  const elbowJointGeo = new THREE.SphereGeometry(0.042, 20, 16);
  const rElbowJoint = createCelMesh(elbowJointGeo, underMat, 1.05);
  rElbowBone.add(rElbowJoint);

  // アンダーシャツ長袖（右前腕：手首にかけて自然に絞り込まれる筋肉造形）
  const forearmGeo = new THREE.CylinderGeometry(0.044, 0.034, 0.24, 32, 1, true);
  const rForearm = createCelMesh(forearmGeo, underMat, 1.06);
  rForearm.position.set(0, -0.12, 0);
  rElbowBone.add(rForearm);

  const rWristBone = new THREE.Group();
  rWristBone.position.set(0, -0.24, 0);
  rElbowBone.add(rWristBone);

  const handGeo = new THREE.SphereGeometry(0.038, 16, 14);
  const rHand = createCelMesh(handGeo, skinMat, 1.065);
  rWristBone.add(rHand);

  const handBallMesh = createCelMesh(new THREE.SphereGeometry(0.036, 16, 14), whiteMat, 1.05);
  handBallMesh.position.set(0, -0.025, 0.026);
  rWristBone.add(handBallMesh);

  // 5. 左腕（グラブ腕：左側 -X = -0.160、Shoulder_L -> Elbow_L -> Wrist_L + FieldingGlove）
  const lShoulderBone = new THREE.Group();
  lShoulderBone.position.set(-0.160, 0.38, 0);
  spineBone.add(lShoulderBone);

  const lSleeve = createCelMesh(sleeveGeo, shirtPlainMat, 1.06);
  lSleeve.position.set(0, -0.11, 0);
  lShoulderBone.add(lSleeve);

  const lElbowBone = new THREE.Group();
  lElbowBone.position.set(0, -0.225, 0);
  lShoulderBone.add(lElbowBone);

  const lElbowJoint = createCelMesh(elbowJointGeo, underMat, 1.05);
  lElbowBone.add(lElbowJoint);

  const lForearm = createCelMesh(forearmGeo, underMat, 1.06);
  lForearm.position.set(0, -0.12, 0);
  lElbowBone.add(lForearm);

  const lWristBone = new THREE.Group();
  lWristBone.position.set(0, -0.24, 0);
  lElbowBone.add(lWristBone);

  // 立体的な高校野球アニメグローブ（ポケット＋親指＋4本指バック＋クロスウェブ網目＋革紐ステッチ）
  const gloveGroup = new THREE.Group();
  
  // 1. 捕球面ポケット
  const glovePalmGeo = new THREE.SphereGeometry(0.078, 20, 18);
  glovePalmGeo.scale(0.92, 1.20, 0.65);
  const glovePalm = createCelMesh(glovePalmGeo, gloveMat, 1.07);
  glovePalm.position.set(0, -0.045, 0.02);
  gloveGroup.add(glovePalm);

  // 2. 親指コア
  const gloveThumbGeo = new THREE.CylinderGeometry(0.022, 0.028, 0.095, 16);
  const gloveThumb = createCelMesh(gloveThumbGeo, gloveMat, 1.07);
  gloveThumb.position.set(0.048, -0.032, 0.040);
  gloveThumb.rotation.z = 0.35;
  gloveThumb.rotation.x = 0.15;
  gloveGroup.add(gloveThumb);

  // 3. 4本指バック（手の甲・指部シェル）
  const gloveFingersGeo = new THREE.CylinderGeometry(0.034, 0.046, 0.11, 16);
  gloveFingersGeo.scale(1.15, 1.0, 0.65);
  const gloveFingers = createCelMesh(gloveFingersGeo, gloveMat, 1.07);
  gloveFingers.position.set(-0.038, -0.035, 0.036);
  gloveFingers.rotation.z = -0.25;
  gloveGroup.add(gloveFingers);

  // 4. 特徴的なクロスウェブ（Tバー／Hウェブ網目パーツ）
  const webMat = createAnimeCelMaterial({ color: '#78350f', shadowTint: new THREE.Vector3(0.65, 0.45, 0.3) });
  const webBarGeo = new THREE.BoxGeometry(0.050, 0.016, 0.010);
  const webBar1 = createCelMesh(webBarGeo, webMat, 1.06);
  webBar1.position.set(0.008, 0.004, 0.058);
  const webBar2 = createCelMesh(webBarGeo, webMat, 1.06);
  webBar2.position.set(0.008, -0.022, 0.058);

  const webVerticalGeo = new THREE.BoxGeometry(0.014, 0.065, 0.010);
  const webVertical = createCelMesh(webVerticalGeo, webMat, 1.06);
  webVertical.position.set(0.008, -0.008, 0.058);
  gloveGroup.add(webBar1, webBar2, webVertical);

  // 5. 革紐ステッチアクセント（コントラストの効いた黄色レース紐）
  const laceMat = createAnimeCelMaterial({ color: '#fef08a' });
  const laceGeo = new THREE.CylinderGeometry(0.004, 0.004, 0.08, 8);
  laceGeo.rotateZ(Math.PI / 2);
  const laceMesh = createCelMesh(laceGeo, laceMat, 1.05);
  laceMesh.position.set(0.008, 0.026, 0.046);
  gloveGroup.add(laceMesh);

  lWristBone.add(gloveGroup);

  // 6. 両脚（引き締まった太もも＋膝球＋野球パンツの自然なブラウジング＋2本ラインソックス＋黒スパイク）
  const hipJointGeo = new THREE.SphereGeometry(0.078, 20, 18);
  const thighGeo = new THREE.CylinderGeometry(0.088, 0.066, 0.42, 32, 1, true);
  const kneeJointGeo = new THREE.SphereGeometry(0.066, 20, 16);
  // 膝下のダボっとした野球パンツのブラウジング形状
  const upperCalfGeo = new THREE.CylinderGeometry(0.072, 0.056, 0.20, 32, 1, true);
  const sockGeo = new THREE.CylinderGeometry(0.048, 0.035, 0.24, 32, 1, true);
  // スパイク（つま先・甲・かかとが流線型の本格野球スパイク造形）
  const cleatCyl = new THREE.CylinderGeometry(0.038, 0.046, 0.22, 32);
  cleatCyl.rotateX(Math.PI / 2);
  cleatCyl.scale(1.0, 0.60, 1.0);
  const shoeGeo = cleatCyl;

  function buildLegHierarchy(hipX: number) {
    const hipBone = new THREE.Group();
    hipBone.position.set(hipX, -0.04, 0);
    pelvisBone.add(hipBone);

    const hipJoint = createCelMesh(hipJointGeo, pantsMat, 1.05);
    hipBone.add(hipJoint);

    const thighMesh = createCelMesh(thighGeo, pantsMat, 1.06);
    thighMesh.position.set(0, -0.22, 0);
    thighMesh.scale.set(1.0, 1.12, 1.0);
    hipBone.add(thighMesh);

    const kneeBone = new THREE.Group();
    kneeBone.position.set(0, -0.46, 0);
    hipBone.add(kneeBone);

    const kneeJoint = createCelMesh(kneeJointGeo, pantsMat, 1.05);
    kneeBone.add(kneeJoint);

    // パンツの膝下ブラウジング部分
    const calfPants = createCelMesh(upperCalfGeo, pantsMat, 1.06);
    calfPants.position.set(0, -0.105, 0);
    kneeBone.add(calfPants);

    // ストッキング（高校野球の2本ライン入りソックス）
    const sockMesh = createCelMesh(sockGeo, socksMat, 1.06);
    sockMesh.position.set(0, -0.29, 0);
    sockMesh.scale.set(1.0, 1.12, 1.0);
    kneeBone.add(sockMesh);

    const ankleBone = new THREE.Group();
    ankleBone.position.set(0, -0.44, 0);
    kneeBone.add(ankleBone);

    const footMesh = createCelMesh(shoeGeo, cleatMat, 1.065);
    footMesh.position.set(0, -0.025, 0.045);
    ankleBone.add(footMesh);

    // スパイク側面の白いアニメ調ライン＆靴底スタッド表現
    const stripeGeo = new THREE.BoxGeometry(0.102, 0.016, 0.11);
    const stripeMesh = new THREE.Mesh(stripeGeo, whiteMat);
    stripeMesh.position.set(0, -0.02, 0.04);
    ankleBone.add(stripeMesh);

    return { hipBone, kneeBone, ankleBone };
  }

  // 右足（軸足：+X = +0.084）、左足（踏み出し足：-X = -0.084）
  const rLeg = buildLegHierarchy(0.084);
  const lLeg = buildLegHierarchy(-0.084);

  // -------------------------------------------------------------------------
  // ボーン姿勢の適用（連続補間 ＋ 首の捕手ミット LookAt ロック ＋ 左投げミラー対応）
  // -------------------------------------------------------------------------
  const catcherLookTarget = new THREE.Vector3();

  /**
   * リグは投球腕を +X に作ってある。本塁（+Z）を向いた人の右手は -X なので、右投げを左右反転する。
   */
  function applyHandedness() {
    rigRoot.scale.set(currentThrows === 'L' ? 1 : -1, 1, 1);
  }

  // 腕の振りの残像：直前 30ms に前腕が通った面を薄く塗る（再生中の振り抜きだけ）
  const SWOOSH_STEPS = 10;
  const swooshGeo = new THREE.BufferGeometry();
  const swooshPos = new THREE.BufferAttribute(new Float32Array((SWOOSH_STEPS + 1) * 6), 3);
  const swooshCol = new THREE.BufferAttribute(new Float32Array((SWOOSH_STEPS + 1) * 8), 4);
  const swooshIdx: number[] = [];
  for (let i = 0; i <= SWOOSH_STEPS; i++) {
    const a = Math.pow(1 - i / SWOOSH_STEPS, 1.4);
    swooshCol.setXYZW(i * 2, 1, 1, 1, a * 0.12);
    swooshCol.setXYZW(i * 2 + 1, 1, 1, 1, a * 0.6);
    if (i < SWOOSH_STEPS) swooshIdx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  swooshGeo.setIndex(swooshIdx);
  swooshGeo.setAttribute('position', swooshPos);
  swooshGeo.setAttribute('color', swooshCol);
  const swooshMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const swooshMesh = new THREE.Mesh(swooshGeo, swooshMat);
  swooshMesh.frustumCulled = false;
  swooshMesh.visible = false;
  rigRoot.add(swooshMesh);
  let lastPhaseAt = -1e9;

  function updateSwoosh(phase: number, playing: boolean) {
    swooshMesh.visible = playing && phase > 0.6 && phase < 0.79;
    if (!swooshMesh.visible) return;
    const ms = pitcherMsAtPhase(phase);
    for (let i = 0; i <= SWOOSH_STEPS; i++) {
      const { elbow, hand } = throwingArmPoints(
        samplePitcherPose(currentForm, pitcherPhaseAtMs(ms - i * 3), formMods),
      );
      swooshPos.setXYZ(i * 2, elbow.x, elbow.y, elbow.z);
      swooshPos.setXYZ(i * 2 + 1, hand.x, hand.y, hand.z);
    }
    swooshPos.needsUpdate = true;
  }

  /** 投球の終わりの姿勢。守備動作へ移るあいだだけ保持する */
  let handoverPose: { bone: THREE.Object3D; q: THREE.Quaternion }[] | null = null;
  let handoverPelvis = new THREE.Vector3();
  let fieldingBlend = 0;
  const lastThrowPose: { bone: THREE.Object3D; q: THREE.Quaternion }[] = [];
  const lastThrowPelvis = new THREE.Vector3();

  function rememberThrowPose() {
    if (lastThrowPose.length === 0) {
      for (const bone of [
        pelvisBone, spineBone, headBone, rShoulderBone, rElbowBone, lShoulderBone, lElbowBone,
        rLeg.hipBone, rLeg.kneeBone, rLeg.ankleBone, lLeg.hipBone, lLeg.kneeBone, lLeg.ankleBone,
      ]) {
        lastThrowPose.push({ bone, q: new THREE.Quaternion() });
      }
    }
    for (const e of lastThrowPose) e.q.copy(e.bone.quaternion);
    lastThrowPelvis.copy(pelvisBone.position);
  }

  function blendIntoFielding(dtSec: number) {
    swooshMesh.visible = false;
    applyHandedness();
    if (fieldingBlend >= 1) return;
    if (!handoverPose) {
      handoverPose = lastThrowPose;
      handoverPelvis = lastThrowPelvis.clone();
    }
    fieldingBlend = Math.min(1, fieldingBlend + Math.max(0, Math.min(0.1, dtSec)) / 0.45);
    const k = 1 - fieldingBlend * fieldingBlend * (3 - 2 * fieldingBlend);
    for (const { bone, q } of handoverPose) bone.quaternion.slerp(q, k);
    pelvisBone.position.lerp(handoverPelvis, k);
    if (fieldingBlend >= 1) {
      relaxTorso();
      for (const [bone, cap, x] of [[rShoulderBone, rShoulderCap, 0.16], [lShoulderBone, lShoulderCap, -0.16]] as const) {
        bone.position.set(x, 0.38, 0);
        cap.position.set(x, 0.385, 0);
      }
    } else {
      bendTorso(spineBone.quaternion, 0);
    }
  }

  function applyPhase(progress: number) {
    const clamped = Math.max(0, Math.min(1, progress));
    const now = performance.now();
    updateSwoosh(clamped, clamped > lastProgress && now - lastPhaseAt < 120);
    lastPhaseAt = now;
    lastProgress = clamped;
    const pose = samplePitcherPose(currentForm, clamped, formMods);

    rigRoot.rotation.set(0, 0, 0);
    applyHandedness();
    torsoMat.uniforms.uMap.value = currentThrows === 'L' ? torsoTexLeft : torsoTexRight;

    pelvisBone.position.copy(pose.pelvisPos);
    pelvisBone.quaternion.copy(pose.pelvisQ);
    shadowMesh.position.set(pose.pelvisPos.x, 0.02, pose.pelvisPos.z);
    spineBone.quaternion.copy(pose.spineQ);
    bendTorso(pose.spineQ, pose.arch);
    rShoulderBone.position.copy(pose.ballShoulderPos);
    rShoulderCap.position.copy(pose.ballShoulderPos);
    lShoulderBone.position.copy(pose.gloveShoulderPos);
    lShoulderCap.position.copy(pose.gloveShoulderPos);
    fieldingBlend = 0;
    handoverPose = null;

    rShoulderBone.quaternion.copy(pose.ballShoulderQ);
    rElbowBone.rotation.set(pose.ballElbow, 0, 0);
    handBallMesh.visible = pose.hasBall;
    lShoulderBone.quaternion.copy(pose.gloveShoulderQ);
    lElbowBone.rotation.set(pose.gloveElbow, 0, 0);

    rLeg.hipBone.quaternion.copy(pose.pivotHipQ);
    rLeg.kneeBone.rotation.set(pose.pivotKnee, 0, 0);
    rLeg.ankleBone.quaternion.copy(pose.pivotAnkleQ);
    lLeg.hipBone.quaternion.copy(pose.strideHipQ);
    lLeg.kneeBone.rotation.set(pose.strideKnee, 0, 0);
    lLeg.ankleBone.quaternion.copy(pose.strideAnkleQ);

    // 【超重要】首・頭部ボーンの「常にキャッチャーミットを見る（Head LookAt）」制約！
    // 反転時（rigRoot.scale.x = -1）は Object3D.lookAt() が負スケール行列で180°反転するため、
    // neckBone ローカル空間へターゲットを逆変換して正確なオイラー角（YXZ）を算出する！
    rootGroup.updateMatrixWorld(true);
    catcherLookTarget.set(0, 1.15, 1.2);
    const localHeadTarget = neckBone.worldToLocal(catcherLookTarget.clone()).sub(headBone.position);
    const headYaw = Math.atan2(localHeadTarget.x, localHeadTarget.z);
    const headHoriz = Math.hypot(localHeadTarget.x, localHeadTarget.z);
    const headPitch = -Math.atan2(localHeadTarget.y, Math.max(1e-4, headHoriz));
    headBone.rotation.order = 'YXZ';
    headBone.rotation.set(
      Math.max(-0.85, Math.min(0.6, headPitch)),
      Math.max(-1.6, Math.min(1.6, headYaw)),
      0,
    );
    headBone.rotation.x += pose.chin * (Math.PI / 180);
    rememberThrowPose();
  }

  /**
   * ユニフォーム色・デザインパターン（無地/縦じま/中央ライン）・背番号の動的リアルタイム更新
   */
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

    capMat.uniforms.uColor.value.set(cHex);
    underMat.uniforms.uColor.value.set(uHex);

    torsoTexRight.dispose();
    torsoTexLeft.dispose();
    torsoTexRight = createJerseyTorsoTexture(sHex, lHex, curUniformPattern, curJerseyNumber, false, false);
    torsoTexLeft = createJerseyTorsoTexture(sHex, lHex, curUniformPattern, curJerseyNumber, false, true);
    const isLefty = currentThrows === 'L';
    torsoMat.uniforms.uMap.value = isLefty ? torsoTexLeft : torsoTexRight;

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

  // 初期姿勢（① セット構え）
  applyPhase(0.0);

  // 従来の4フレーム呼び出し (0, 1, 2, 3) にも互換対応（構え、足上げ、放球、フォロースルー）
  const legacyFrameMap = [0.00, 0.24, 0.68, 0.88];

  return {
    group: rootGroup,
    rigBones: {
      rigRoot,
      pelvisBone,
      spineBone,
      headBone,
      rShoulderBone,
      rElbowBone,
      lShoulderBone,
      lElbowBone,
      rHipBone: rLeg.hipBone,
      rKneeBone: rLeg.kneeBone,
      rAnkleBone: rLeg.ankleBone,
      lHipBone: lLeg.hipBone,
      lKneeBone: lLeg.kneeBone,
      lAnkleBone: lLeg.ankleBone,
      handBallMesh,
      shadowMesh,
    },
    setFrame: (frame: number) => {
      const idx = Math.max(0, Math.min(legacyFrameMap.length - 1, Math.round(frame)));
      applyPhase(legacyFrameMap[idx]);
    },
    setPhase: (progress: number) => {
      applyPhase(progress);
    },
    setPitchingForm: (form: PitchingFormType) => {
      currentForm = form;
      applyPhase(lastProgress);
    },
    setThrows: (throws: 'R' | 'L') => {
      currentThrows = throws;
      applyPhase(lastProgress);
    },
    getThrows: () => currentThrows,
    setFormModifiers: (mods: CustomFormModifiers) => {
      formMods = { ...formMods, ...mods };
      applyPhase(lastProgress);
    },
    setUniform: (opts: Partial<PlayerStyleOptions>) => {
      updateUniform(opts);
    },
    setColorMaskMode: (enabled: boolean) => {
      if (enabled) {
        // uniform_and_number_proof.png 完全準拠の部位別5色カラーIDマスク
        capMat.uniforms.uColor.value.set('#FF3232');
        underMat.uniforms.uColor.value.set('#00DCFF');
        torsoMat.uniforms.uColor.value.set('#32E650');
        shirtPlainMat.uniforms.uColor.value.set('#32E650');
        pantsMat.uniforms.uColor.value.set('#3C6EFF');
        socksMat.uniforms.uColor.value.set('#F03CF0');
      } else {
        updateUniform({
          capColor: curCapColor,
          shirtColor: curShirtColor,
          pantsColor: curPantsColor,
          undershirtColor: curUndershirtColor,
          accentColor: curAccentColor,
          jerseyNumber: curJerseyNumber,
          uniformPattern: curUniformPattern,
        });
      }
    },
    setViewAngle: (_angle: 'PITCH_VIEW' | 'SIDE_3B_VIEW' | 'FRONT_SUB_VIEW') => {
      // 3Dボーン骨格モデルのため、カメラモードに応じてリアルタイム3D投影
    },
    getReleaseWorldPosition: (targetVec: THREE.Vector3) => {
      rootGroup.updateMatrixWorld(true);
      return rootGroup.localToWorld(physicsReleaseLocal(currentForm, currentThrows, targetVec));
    },
    getHandBallWorldPosition: (targetVec: THREE.Vector3) => {
      rootGroup.updateMatrixWorld(true);
      return handBallMesh.getWorldPosition(targetVec);
    },
    blendIntoFielding,
    dispose: () => {
      swooshGeo.dispose();
      swooshMat.dispose();
      headTex.dispose();
      torsoTexRight.dispose();
      torsoTexLeft.dispose();
      sleeveTex.dispose();
      pantsTex.dispose();
      socksTex.dispose();
      capMat.dispose();
      underMat.dispose();
      pantsMat.dispose();
      shirtPlainMat.dispose();
      torsoMat.dispose();
      socksMat.dispose();
      headMat.dispose();
      skinMat.dispose();
      beltMat.dispose();
      gloveMat.dispose();
      cleatMat.dispose();
      whiteMat.dispose();
    },
  };
}

// ===========================================================================
// 3. 球審（UMPIRE）＆ 捕手（CATCHER）：3Dセルアニメ骨格リグ（投手・打者・野手と完全統一造形）
// ===========================================================================
export type UmpirePose =
  | 'STAND'
  /** 球審が投球を見る低い構え */
  | 'CROUCH'
  /** 塁審の待機・きわどいプレーを見る中腰（膝に手） */
  | 'SET'
  | 'RUN'
  | 'STRIKE'
  | 'OUT'
  | 'SAFE'
  | 'FOUL'
  | 'FAIR'
  | 'HOMERUN';

/** 判定ジェスチャーを続ける秒数（過ぎたら自然に下ろす） */
const UMPIRE_SIGNAL_SEC: Partial<Record<UmpirePose, number>> = {
  STRIKE: 0.95,
  OUT: 1.15,
  SAFE: 1.2,
  FOUL: 1.3,
  FAIR: 1.0,
  HOMERUN: 2.6,
};

export function createRealisticOfficial(
  role: 'UMPIRE' | 'BASE_UMPIRE' | 'CATCHER',
  options: PlayerStyleOptions,
): THREE.Group {
  const g = new THREE.Group();
  let curCapColor = options.capColor;
  let curShirtColor = options.shirtColor ?? 0xf8fafc;
  let curPantsColor = options.pantsColor ?? 0xf8fafc;
  let curUndershirtColor = options.undershirtColor ?? curCapColor;

  if (role !== 'CATCHER') {
    const slacksMat = createAnimeCelMaterial({ color: '#374151', shadowTint: new THREE.Vector3(0.68, 0.70, 0.76) });
    const shirtMat = createAnimeCelMaterial({ color: '#7fa2ba', shadowTint: new THREE.Vector3(0.72, 0.76, 0.84) });
    const darkNavyMat = createAnimeCelMaterial({ color: '#111827' });
    const maskWireMat = createAnimeCelMaterial({ color: '#1e293b' });
    const skinMat = createAnimeCelMaterial({ color: '#ecc09b', shadowTint: new THREE.Vector3(0.82, 0.72, 0.68) });
    const umpHeadTex = createAnimeHeadTexture('#ecc09b', '#1c1917');
    const umpHeadMat = createAnimeCelMaterial({
      color: 0xffffff,
      map: umpHeadTex,
      shadowTint: new THREE.Vector3(0.82, 0.72, 0.68),
    });

    const shadowMesh = new THREE.Mesh(
      new THREE.CircleGeometry(0.42, 24),
      new THREE.MeshBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.34 }),
    );
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.set(0, 0.015, 0);
    g.add(shadowMesh);

    const pelvisBone = new THREE.Group();
    pelvisBone.position.set(0, 0.90, 0);
    g.add(pelvisBone);

    const pelvisGeo = new THREE.CylinderGeometry(0.158, 0.145, 0.18, 24);
    pelvisGeo.scale(1.12, 1.0, 0.88);
    pelvisBone.add(createCelMesh(pelvisGeo, slacksMat, 1.05));

    const beltGeo = new THREE.CylinderGeometry(0.162, 0.162, 0.038, 24);
    beltGeo.scale(1.12, 1.0, 0.89);
    const beltMesh = createCelMesh(beltGeo, darkNavyMat, 1.04);
    beltMesh.position.set(0, 0.08, 0);
    pelvisBone.add(beltMesh);

    const spineBone = new THREE.Group();
    spineBone.position.set(0, 0.09, 0);
    pelvisBone.add(spineBone);

    // インサイドプロテクターを着込んだ厚みのある球審ポロシャツ胴体
    const torsoGeo = new THREE.CylinderGeometry(0.192, 0.158, 0.45, 28);
    torsoGeo.scale(1.14, 1.0, 0.86);
    const torsoMesh = createCelMesh(torsoGeo, shirtMat, 1.055);
    torsoMesh.position.set(0, 0.22, 0);
    spineBone.add(torsoMesh);

    const collarGeo = new THREE.CylinderGeometry(0.078, 0.088, 0.048, 20);
    const collarMesh = createCelMesh(collarGeo, darkNavyMat, 1.05);
    collarMesh.position.set(0, 0.44, 0);
    spineBone.add(collarMesh);

    // 頭部 ＋ 黒キャップ ＋ 3D審判マスク
    const neckBone = new THREE.Group();
    neckBone.position.set(0, 0.45, 0);
    spineBone.add(neckBone);

    const neckMesh = createCelMesh(new THREE.CylinderGeometry(0.056, 0.062, 0.08, 18), skinMat, 1.05);
    neckMesh.position.set(0, 0.035, 0);
    neckBone.add(neckMesh);

    const headBone = new THREE.Group();
    headBone.position.set(0, 0.075, 0);
    neckBone.add(headBone);

    const headGeo = new THREE.SphereGeometry(0.108, 24, 20);
    headGeo.rotateY(-Math.PI / 2);
    headGeo.scale(0.95, 1.06, 0.98);
    const headMesh = createCelMesh(headGeo, umpHeadMat, 1.055);
    headMesh.position.set(0, 0.06, 0);
    headBone.add(headMesh);

    const capDomeGeo = new THREE.SphereGeometry(0.116, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.58);
    const capDome = createCelMesh(capDomeGeo, darkNavyMat, 1.055);
    capDome.position.set(0, 0.082, 0);
    headBone.add(capDome);

    const visorGeo = new THREE.CylinderGeometry(0.108, 0.108, 0.015, 20, 1, false, -Math.PI * 0.38, Math.PI * 0.76);
    visorGeo.scale(0.92, 1.0, 1.15);
    const visorMesh = createCelMesh(visorGeo, darkNavyMat, 1.05);
    visorMesh.position.set(0, 0.084, 0.052);
    visorMesh.rotation.x = 0.10;
    headBone.add(visorMesh);

    // 3Dワイヤーマスク＆チンパッド
    const maskGroup = new THREE.Group();
    const barHorizGeo = new THREE.TorusGeometry(0.106, 0.0055, 8, 18, Math.PI * 0.78);
    for (const by of [0.092, 0.060, 0.028, -0.002]) {
      const bar = new THREE.Mesh(barHorizGeo, maskWireMat);
      bar.rotation.x = Math.PI * 0.5;
      bar.rotation.z = -Math.PI * 0.39 + Math.PI * 0.5;
      bar.position.set(0, by, 0.022);
      maskGroup.add(bar);
    }
    const vBarGeo = new THREE.CylinderGeometry(0.005, 0.005, 0.11, 8);
    for (const vx of [-0.045, 0.045]) {
      const vBar = new THREE.Mesh(vBarGeo, maskWireMat);
      vBar.position.set(vx, 0.045, 0.112);
      maskGroup.add(vBar);
    }
    const padChin = createCelMesh(new THREE.BoxGeometry(0.072, 0.028, 0.024), darkNavyMat, 1.04);
    padChin.position.set(0, -0.008, 0.106);
    maskGroup.add(padChin);
    if (role === 'UMPIRE') headBone.add(maskGroup);

    // 両腕（+Z 正面基準：キャラクター右腕 = -X、左腕 = +X）
    const sleeveGeo = new THREE.CylinderGeometry(0.058, 0.052, 0.22, 20);
    const forearmGeo = new THREE.CylinderGeometry(0.045, 0.036, 0.23, 18);
    const fistGeo = new THREE.SphereGeometry(0.042, 14, 12);

    function buildUmpArm(xOff: number) {
      const sh = new THREE.Group();
      sh.position.set(xOff, 0.38, 0);
      spineBone.add(sh);
      const slv = createCelMesh(sleeveGeo, shirtMat, 1.055);
      slv.position.set(0, -0.105, 0);
      sh.add(slv);

      const el = new THREE.Group();
      el.position.set(0, -0.22, 0);
      sh.add(el);
      el.add(createCelMesh(new THREE.SphereGeometry(0.044, 14, 12), skinMat, 1.04));
      const fa = createCelMesh(forearmGeo, skinMat, 1.055);
      fa.position.set(0, -0.115, 0);
      el.add(fa);
      const fist = createCelMesh(fistGeo, skinMat, 1.055);
      fist.position.set(0, -0.235, 0);
      el.add(fist);
      return { sh, el };
    }
    const rArm = buildUmpArm(-0.205);
    const lArm = buildUmpArm(0.205);

    // 両脚（スラックス＋黒シューズ）
    const thighGeo = new THREE.CylinderGeometry(0.088, 0.074, 0.44, 20);
    const shinGeo = new THREE.CylinderGeometry(0.074, 0.062, 0.44, 20);
    const shoeGeo = new THREE.CapsuleGeometry(0.046, 0.11, 10, 14);
    shoeGeo.rotateX(Math.PI / 2);

    function buildUmpLeg(xOff: number) {
      const hip = new THREE.Group();
      hip.position.set(xOff, -0.04, 0);
      pelvisBone.add(hip);
      const th = createCelMesh(thighGeo, slacksMat, 1.055);
      th.position.set(0, -0.22, 0);
      hip.add(th);

      const knee = new THREE.Group();
      knee.position.set(0, -0.44, 0);
      hip.add(knee);
      knee.add(createCelMesh(new THREE.SphereGeometry(0.068, 14, 12), slacksMat, 1.04));
      const shn = createCelMesh(shinGeo, slacksMat, 1.055);
      shn.position.set(0, -0.22, 0);
      knee.add(shn);

      const shoe = createCelMesh(shoeGeo, darkNavyMat, 1.055);
      shoe.position.set(0, -0.43, 0.04);
      knee.add(shoe);
      return { hip, knee };
    }
    const rLeg = buildUmpLeg(-0.115);
    const lLeg = buildUmpLeg(0.115);

    type Joint = 'spine' | 'head' | 'rHip' | 'rKnee' | 'lHip' | 'lKnee' | 'rSh' | 'rEl' | 'lSh' | 'lEl';
    type UmpTarget = { y: number; z: number } & Record<Joint, [number, number, number]>;
    const jointObj: Record<Joint, THREE.Group> = {
      spine: spineBone, head: headBone,
      rHip: rLeg.hip, rKnee: rLeg.knee, lHip: lLeg.hip, lKnee: lLeg.knee,
      rSh: rArm.sh, rEl: rArm.el, lSh: lArm.sh, lEl: lArm.el,
    };
    const standing: UmpTarget = {
      y: 0.9, z: 0,
      spine: [0.05, 0, 0], head: [-0.04, 0, 0],
      rHip: [-0.04, 0, -0.06], rKnee: [0.08, 0, 0], lHip: [-0.04, 0, 0.06], lKnee: [0.08, 0, 0],
      rSh: [0.12, 0, -0.14], rEl: [-0.28, 0, 0], lSh: [0.12, 0, 0.14], lEl: [-0.28, 0, 0],
    };
    /** 膝を曲げて踏ん張った下半身 */
    const braced = {
      y: 0.8, z: -0.03,
      rHip: [-0.5, 0, -0.2], rKnee: [0.84, 0, 0], lHip: [-0.5, 0, 0.2], lKnee: [0.84, 0, 0],
    } as const;

    let pose: UmpirePose = 'STAND';
    let poseSec = 0;
    let runPhase = 0;
    const smooth01 = (v: number) => {
      const c = Math.max(0, Math.min(1, v));
      return c * c * (3 - 2 * c);
    };

    /** 姿勢と経過秒から、関節の目標角度を決める（腕は -Y 向き。右腕は Z を負、左腕は正に回すと横へ上がる） */
    function targetOf(p: UmpirePose, t: number): UmpTarget {
      const T: UmpTarget = JSON.parse(JSON.stringify(standing));
      const brace = () => Object.assign(T, JSON.parse(JSON.stringify(braced)));
      if (p === 'CROUCH') {
        Object.assign(T, {
          y: 0.68, z: -0.06, spine: [0.38, 0, 0], head: [-0.34, 0, 0],
          rHip: [-0.78, 0, -0.18], rKnee: [1.26, 0, 0], lHip: [-0.78, 0, 0.18], lKnee: [1.26, 0, 0],
          rSh: [-0.56, 0, -0.1], rEl: [-0.35, 0, 0], lSh: [-0.56, 0, 0.1], lEl: [-0.35, 0, 0],
        });
      } else if (p === 'SET') {
        brace();
        T.spine = [0.55, 0, 0];
        T.head = [-0.5, 0, 0];
        T.rSh = [-0.62, 0, -0.14]; T.rEl = [-0.2, 0, 0];
        T.lSh = [-0.62, 0, 0.14]; T.lEl = [-0.2, 0, 0];
      } else if (p === 'RUN') {
        const a = Math.sin(runPhase);
        const c = Math.cos(runPhase);
        T.y = 0.87 + Math.abs(c) * 0.03;
        T.spine = [0.16, -0.1 * a, 0];
        T.head = [-0.12, 0.08 * a, 0];
        T.rHip = [-0.18 - 0.62 * a, 0, -0.04]; T.rKnee = [0.3 + 0.85 * Math.max(0, c), 0, 0];
        T.lHip = [-0.18 + 0.62 * a, 0, 0.04]; T.lKnee = [0.3 + 0.85 * Math.max(0, -c), 0, 0];
        T.rSh = [0.62 * a, 0, -0.12]; T.rEl = [-1.25, 0, 0];
        T.lSh = [-0.62 * a, 0, 0.12]; T.lEl = [-1.25, 0, 0];
      } else if (p === 'STRIKE') {
        // 腰を落としたまま、右手を引いてから横へ力強く突き出す
        brace();
        const pull = smooth01(t / 0.16) * (1 - smooth01((t - 0.16) / 0.12));
        const hit = smooth01((t - 0.16) / 0.12);
        T.spine = [0.22, -0.3 * hit, 0.05 * hit];
        T.head = [-0.16, 0.3 * hit, 0];
        T.rSh = [-0.5 - 0.5 * pull, 0, -0.2 - 1.55 * hit];
        T.rEl = [-0.35 - 1.5 * pull - 0.95 * hit, 0, 0];
        T.lSh = [-0.45, 0, 0.12]; T.lEl = [-0.45, 0, 0];
      } else if (p === 'OUT') {
        // 右こぶしを肩の上へ振り上げ、前へ打ち下ろす
        brace();
        const up = smooth01(t / 0.2);
        const punch = smooth01((t - 0.24) / 0.12);
        T.y = 0.84;
        T.spine = [0.08 + 0.24 * punch, 0.35 * up - 0.75 * punch, 0];
        T.head = [-0.1, -0.2 * up + 0.4 * punch, 0];
        T.rSh = [-1.0 * up - 1.35 * punch, 0, -0.6 * up + 0.35 * punch];
        T.rEl = [-0.4 - 1.65 * up + 0.95 * punch, 0, 0];
        T.lSh = [-0.4, 0, 0.2]; T.lEl = [-1.2, 0, 0];
      } else if (p === 'SAFE') {
        // 腕を胸の前で交差させてから、左右へ水平に大きく開く
        brace();
        const cross = smooth01(t / 0.15) * (1 - smooth01((t - 0.17) / 0.14));
        const open = smooth01((t - 0.17) / 0.14);
        T.y = 0.78;
        T.spine = [0.3, 0, 0];
        T.head = [-0.26, 0, 0];
        T.rSh = [-1.2 * cross - 0.12 * open, 0, 0.5 * cross - 1.5 * open]; T.rEl = [-0.5 * cross, 0, 0];
        T.lSh = [-1.2 * cross - 0.12 * open, 0, -0.5 * cross + 1.5 * open]; T.lEl = [-0.5 * cross, 0, 0];
      } else if (p === 'FOUL') {
        // 両手を斜め上へ上げる
        const up = smooth01(t / 0.2);
        T.head = [-0.12, 0, 0];
        T.rSh = [-0.2 * up, 0, -0.14 - 2.35 * up]; T.rEl = [-0.28 * (1 - up), 0, 0];
        T.lSh = [-0.2 * up, 0, 0.14 + 2.35 * up]; T.lEl = [-0.28 * (1 - up), 0, 0];
      } else if (p === 'FAIR') {
        const up = smooth01(t / 0.18);
        brace();
        T.y = 0.84;
        T.spine = [0.12, 0.2 * up, 0];
        T.lSh = [-0.2, 0, 0.14 + 1.4 * up]; T.lEl = [-0.28 * (1 - up), 0, 0];
      } else if (p === 'HOMERUN') {
        // 右手を頭上に上げて回す
        const up = smooth01(t / 0.25);
        const w = t * 9;
        T.head = [-0.25, 0, 0];
        T.rSh = [-0.2 * up + 0.22 * Math.sin(w) * up, 0, -0.14 - (2.75 + 0.2 * Math.cos(w)) * up];
        T.rEl = [-0.2 * (1 - up), 0, 0];
      }
      return T;
    }

    const qT = new THREE.Quaternion();
    const eT = new THREE.Euler();
    function step(dtSec: number) {
      poseSec += dtSec;
      const lifetime = UMPIRE_SIGNAL_SEC[pose];
      if (lifetime !== undefined && poseSec > lifetime) {
        pose = 'STAND';
        poseSec = 0;
      }
      const T = targetOf(pose, poseSec);
      const isSignal = lifetime !== undefined;
      const k = dtSec <= 0 ? 1 : 1 - Math.exp(-dtSec * (isSignal || pose === 'RUN' ? 26 : 9));
      pelvisBone.position.y += (T.y - pelvisBone.position.y) * k;
      pelvisBone.position.z += (T.z - pelvisBone.position.z) * k;
      for (const name of Object.keys(jointObj) as Joint[]) {
        qT.setFromEuler(eT.set(T[name][0], T[name][1], T[name][2], name === 'rSh' || name === 'lSh' ? 'ZYX' : 'XYZ'));
        jointObj[name].quaternion.slerp(qT, k);
      }
    }
    step(0);

    g.userData = {
      head: headBone,
      /** 姿勢を変える。同じ姿勢を続けて指定しても動きは最初に戻らない */
      setPose: (next: UmpirePose) => {
        if (next === pose) return;
        pose = next;
        poseSec = 0;
      },
      getPose: () => pose,
      /** 補間なしで立ち姿に戻す */
      resetPose: () => {
        pose = 'STAND';
        poseSec = 0;
        step(0);
      },
      update: (dtSec: number, moveSpeedMps = 0) => {
        runPhase += (moveSpeedMps * Math.PI * dtSec) / (1 + 0.142 * moveSpeedMps);
        step(dtSec);
      },
    };
    return g;
  }

  // ===========================================================================
  // CATCHER：本格3Dセルアニメ捕手リグ（マスク・プロテクター・レガース・左腕接続3Dミット・コース追従フレーミング）
  // ===========================================================================
  const capHex = numToHex(curCapColor);
  const shirtHex = numToHex(curShirtColor);
  const pantsHex = numToHex(curPantsColor);
  const underHex = numToHex(curUndershirtColor);

  const gearBaseColor = new THREE.Color(capHex);
  const hsl = { h: 0, s: 0, l: 0 };
  gearBaseColor.getHSL(hsl);
  if (hsl.l > 0.55) {
    gearBaseColor.set('#1e3a8a');
  }
  const gearAccentColor = gearBaseColor.clone().offsetHSL(0, 0.05, 0.08);

  const gearMainMat = createAnimeCelMaterial({ color: gearBaseColor.getStyle(), shadowTint: new THREE.Vector3(0.60, 0.64, 0.74) });
  const gearPadMat = createAnimeCelMaterial({ color: gearAccentColor.getStyle(), shadowTint: new THREE.Vector3(0.64, 0.68, 0.78) });
  const gearStrapMat = createAnimeCelMaterial({ color: '#0f172a' });
  const gearTrimMat = createAnimeCelMaterial({ color: '#e2e8f0' });
  const shirtMat = createAnimeCelMaterial({ color: shirtHex });
  const pantsMat = createAnimeCelMaterial({ color: pantsHex });
  const underMat = createAnimeCelMaterial({ color: underHex });
  const skinMat = createAnimeCelMaterial({ color: '#f1c29b', shadowTint: new THREE.Vector3(0.82, 0.72, 0.68) });
  const cleatMat = createAnimeCelMaterial({ color: '#0f172a' });
  const mittLeatherMat = createAnimeCelMaterial({ color: '#9a3412', shadowTint: new THREE.Vector3(0.65, 0.42, 0.30) });
  const mittPocketMat = createAnimeCelMaterial({ color: '#5c1d0c', shadowTint: new THREE.Vector3(0.55, 0.35, 0.28) });
  const mittLaceMat = createAnimeCelMaterial({ color: '#fef08a' });

  const catcherHeadTex = createAnimeHeadTexture('#f1c29b', '#1c1917');
  const catcherHeadMat = createAnimeCelMaterial({
    color: 0xffffff,
    map: catcherHeadTex,
    shadowTint: new THREE.Vector3(0.82, 0.72, 0.68),
  });

  // 1. 地面落ち影
  const shadowMesh = new THREE.Mesh(
    new THREE.CircleGeometry(0.48, 28),
    new THREE.MeshBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.40 }),
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.set(0, 0.015, 0.04);
  g.add(shadowMesh);

  // 2. 骨盤（ディープスクワット低重心 Y=0.38m）
  const pelvisBone = new THREE.Group();
  pelvisBone.position.set(0, 0.38, -0.10);
  g.add(pelvisBone);

  const pelvisGeo = new THREE.CylinderGeometry(0.148, 0.136, 0.16, 24);
  pelvisGeo.scale(1.18, 1.0, 0.92);
  pelvisBone.add(createCelMesh(pelvisGeo, pantsMat, 1.05));

  const saddleGeo = new THREE.SphereGeometry(0.138, 20, 16);
  saddleGeo.scale(1.22, 0.78, 0.92);
  const saddleMesh = createCelMesh(saddleGeo, pantsMat, 1.045);
  saddleMesh.position.set(0, -0.05, 0.01);
  pelvisBone.add(saddleMesh);

  // 3. 左右のスクワット脚 ＋ 3Dレガース（膝カップ・すねプレート・足の甲ガード・スパイク）
  const thighGeo = new THREE.CylinderGeometry(0.088, 0.072, 0.38, 20);
  const calfGeo = new THREE.CylinderGeometry(0.070, 0.052, 0.38, 20);
  const kneeCupGeo = new THREE.SphereGeometry(0.074, 18, 14);
  kneeCupGeo.scale(1.02, 1.08, 0.92);
  const shinGuardGeo = new THREE.CylinderGeometry(0.072, 0.058, 0.33, 18, 1, false, -Math.PI * 0.46, Math.PI * 0.92);
  const cleatGeo = new THREE.CapsuleGeometry(0.046, 0.11, 10, 14);
  cleatGeo.rotateX(Math.PI / 2);

  function buildCatcherSquatLeg(side: -1 | 1) {
    const hipPos = new THREE.Vector3(side * 0.105, 0.36, -0.09);
    const kneePos = new THREE.Vector3(side * 0.255, 0.43, 0.22);
    const anklePos = new THREE.Vector3(side * 0.205, 0.085, -0.01);

    const legGroup = new THREE.Group();
    g.add(legGroup);

    const upAxis = new THREE.Vector3(0, 1, 0);
    const thighVec = new THREE.Vector3().subVectors(kneePos, hipPos);
    const thighMesh = createCelMesh(thighGeo, pantsMat, 1.055);
    thighMesh.position.copy(hipPos).addScaledVector(thighVec, 0.5);
    thighMesh.quaternion.setFromUnitVectors(upAxis, thighVec.clone().normalize());
    legGroup.add(thighMesh);

    const calfVec = new THREE.Vector3().subVectors(anklePos, kneePos);
    const calfMesh = createCelMesh(calfGeo, pantsMat, 1.05);
    calfMesh.position.copy(kneePos).addScaledVector(calfVec, 0.5);
    calfMesh.quaternion.setFromUnitVectors(upAxis, calfVec.clone().normalize());
    legGroup.add(calfMesh);

    const kneeCup = createCelMesh(kneeCupGeo, gearPadMat, 1.06);
    kneeCup.position.set(kneePos.x, kneePos.y + 0.01, kneePos.z + 0.03);
    legGroup.add(kneeCup);

    const shinGuard = createCelMesh(shinGuardGeo, gearMainMat, 1.06);
    const shinMid = kneePos.clone().lerp(anklePos, 0.52);
    shinGuard.position.set(shinMid.x, shinMid.y, shinMid.z + 0.032);
    shinGuard.rotation.x = -0.56;
    shinGuard.rotation.z = side * -0.14;
    legGroup.add(shinGuard);

    const cleat = createCelMesh(cleatGeo, cleatMat, 1.055);
    cleat.position.set(anklePos.x + side * 0.01, 0.044, anklePos.z + 0.065);
    cleat.rotation.y = side * 0.30;
    legGroup.add(cleat);

    const instepGuard = createCelMesh(new THREE.BoxGeometry(0.082, 0.032, 0.095), gearPadMat, 1.05);
    instepGuard.position.set(anklePos.x + side * 0.01, 0.072, anklePos.z + 0.075);
    instepGuard.rotation.set(0.28, side * 0.30, 0);
    legGroup.add(instepGuard);

    return legGroup;
  }
  buildCatcherSquatLeg(-1);
  buildCatcherSquatLeg(1);

  // 4. 上半身（前傾姿勢の体幹 ＋ ユニフォーム袖 ＋ 立体チェストプロテクター）
  const spineBone = new THREE.Group();
  spineBone.position.set(0, 0.41, -0.08);
  spineBone.rotation.order = 'YXZ';
  spineBone.rotation.set(0.34, 0, 0);
  g.add(spineBone);

  const torsoGeo = new THREE.CylinderGeometry(0.168, 0.138, 0.40, 28);
  torsoGeo.scale(1.12, 1.0, 0.80);
  const torsoMesh = createCelMesh(torsoGeo, shirtMat, 1.055);
  torsoMesh.position.set(0, 0.19, 0);
  spineBone.add(torsoMesh);

  const protectorGroup = new THREE.Group();
  const chestShellGeo = new THREE.CylinderGeometry(0.174, 0.146, 0.38, 24, 1, false, -Math.PI * 0.42, Math.PI * 0.84);
  chestShellGeo.scale(1.12, 1.0, 0.86);
  const chestShell = createCelMesh(chestShellGeo, gearMainMat, 1.06);
  chestShell.position.set(0, 0.185, 0.014);
  protectorGroup.add(chestShell);

  const topPad = createCelMesh(new THREE.BoxGeometry(0.21, 0.085, 0.032), gearPadMat, 1.05);
  topPad.position.set(0, 0.295, 0.138);
  protectorGroup.add(topPad);

  for (const rowY of [0.20, 0.11]) {
    for (const colX of [-0.056, 0.056]) {
      const ribPad = createCelMesh(new THREE.BoxGeometry(0.095, 0.076, 0.030), gearPadMat, 1.05);
      ribPad.position.set(colX, rowY, 0.132 - (0.20 - rowY) * 0.08);
      protectorGroup.add(ribPad);
    }
  }

  for (const s of [-1, 1] as const) {
    const shPad = createCelMesh(new THREE.BoxGeometry(0.082, 0.042, 0.12), gearPadMat, 1.055);
    shPad.position.set(s * 0.145, 0.375, 0.02);
    shPad.rotation.z = s * -0.22;
    protectorGroup.add(shPad);
  }
  const neckTrim = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.010, 8, 18, Math.PI), gearTrimMat);
  neckTrim.rotation.x = Math.PI * 0.55;
  neckTrim.position.set(0, 0.372, 0.055);
  protectorGroup.add(neckTrim);

  spineBone.add(protectorGroup);

  // 5. 首・頭部・キャッチャーヘルメット＆立体ワイヤーマスク＋スロートガード
  const headBone = new THREE.Group();
  headBone.position.set(0, 0.42, 0.02);
  headBone.rotation.order = 'YXZ';
  headBone.rotation.set(-0.30, 0, 0);
  spineBone.add(headBone);

  const neckMesh = createCelMesh(new THREE.CylinderGeometry(0.054, 0.060, 0.075, 18), skinMat, 1.05);
  neckMesh.position.set(0, -0.01, 0);
  headBone.add(neckMesh);

  const headGeo = new THREE.SphereGeometry(0.108, 26, 22);
  headGeo.rotateY(-Math.PI / 2);
  headGeo.scale(0.95, 1.06, 0.98);
  const headMesh = createCelMesh(headGeo, catcherHeadMat, 1.055);
  headMesh.position.set(0, 0.062, 0);
  headBone.add(headMesh);

  const helmetGeo = new THREE.SphereGeometry(0.118, 26, 18, 0, Math.PI * 2, 0, Math.PI * 0.64);
  const helmetMesh = createCelMesh(helmetGeo, gearMainMat, 1.055);
  helmetMesh.position.set(0, 0.074, -0.006);
  helmetMesh.rotation.x = -0.18;
  headBone.add(helmetMesh);

  const maskGroup = new THREE.Group();
  const cMaskBarGeo = new THREE.TorusGeometry(0.108, 0.006, 8, 20, Math.PI * 0.82);
  for (const my of [0.100, 0.066, 0.032, -0.002]) {
    const bar = new THREE.Mesh(cMaskBarGeo, gearStrapMat);
    bar.rotation.x = Math.PI * 0.5;
    bar.rotation.z = -Math.PI * 0.41 + Math.PI * 0.5;
    bar.position.set(0, my, 0.020);
    maskGroup.add(bar);
  }
  const cMaskVertGeo = new THREE.CylinderGeometry(0.0055, 0.0055, 0.115, 8);
  for (const mx of [-0.046, 0, 0.046]) {
    const vBar = new THREE.Mesh(cMaskVertGeo, gearStrapMat);
    vBar.position.set(mx, 0.048, mx === 0 ? 0.124 : 0.114);
    maskGroup.add(vBar);
  }
  const foreheadPad = createCelMesh(new THREE.BoxGeometry(0.096, 0.026, 0.026), gearPadMat, 1.04);
  foreheadPad.position.set(0, 0.112, 0.104);
  maskGroup.add(foreheadPad);

  const throatGuard = createCelMesh(new THREE.BoxGeometry(0.056, 0.078, 0.014), gearMainMat, 1.05);
  throatGuard.position.set(0, -0.048, 0.108);
  throatGuard.rotation.x = 0.16;
  maskGroup.add(throatGuard);

  headBone.add(maskGroup);

  // 6. 右腕（送球腕 -X：ファウルチップ保護のため右太もも〜腰の後ろに自然に添える）
  const cSleeveGeo = new THREE.CylinderGeometry(0.054, 0.048, 0.20, 20);
  const cForearmGeo = new THREE.CylinderGeometry(0.044, 0.035, 0.22, 20);

  const rShoulderBone = new THREE.Group();
  rShoulderBone.position.set(-0.175, 0.33, 0.01);
  spineBone.add(rShoulderBone);

  const rSleeve = createCelMesh(cSleeveGeo, shirtMat, 1.055);
  rSleeve.position.set(0, -0.095, 0);
  rShoulderBone.add(rSleeve);

  const rElbowBone = new THREE.Group();
  rElbowBone.position.set(0, -0.20, 0);
  rShoulderBone.add(rElbowBone);
  rElbowBone.add(createCelMesh(new THREE.SphereGeometry(0.042, 14, 12), underMat, 1.04));

  const rForearm = createCelMesh(cForearmGeo, underMat, 1.055);
  rForearm.position.set(0, -0.105, 0);
  rElbowBone.add(rForearm);

  const rHand = createCelMesh(new THREE.SphereGeometry(0.038, 14, 12), skinMat, 1.055);
  rHand.position.set(0, -0.22, 0);
  rElbowBone.add(rHand);

  rShoulderBone.rotation.set(0.32, 0.15, -0.28);
  rElbowBone.rotation.set(-0.92, 0, 0.45);

  // 7. 左腕（捕球ミット腕 +X：肩 ➜ 肘 ➜ 手首 ➜ 立体3Dキャッチャーミットが完全接続！）
  const lShoulderBone = new THREE.Group();
  lShoulderBone.position.set(0.175, 0.33, 0.03);
  spineBone.add(lShoulderBone);

  const lSleeve = createCelMesh(cSleeveGeo, shirtMat, 1.055);
  lSleeve.position.set(0, -0.095, 0);
  lShoulderBone.add(lSleeve);

  const lElbowBone = new THREE.Group();
  lElbowBone.position.set(0, -0.21, 0);
  lShoulderBone.add(lElbowBone);
  lElbowBone.add(createCelMesh(new THREE.SphereGeometry(0.042, 14, 12), underMat, 1.04));

  const lForearm = createCelMesh(cForearmGeo, underMat, 1.055);
  lForearm.position.set(0, -0.11, 0);
  lElbowBone.add(lForearm);

  const lWristBone = new THREE.Group();
  lWristBone.position.set(0, -0.22, 0);
  lElbowBone.add(lWristBone);

  // 立体3Dセルアニメ・キャッチャーミット
  const mittGroup = new THREE.Group();
  lWristBone.add(mittGroup);

  const mittRimGeo = new THREE.TorusGeometry(0.104, 0.040, 14, 24);
  mittRimGeo.scale(1.06, 1.12, 0.72);
  const mittRim = createCelMesh(mittRimGeo, mittLeatherMat, 1.065);
  mittGroup.add(mittRim);

  const mittBackGeo = new THREE.SphereGeometry(0.112, 20, 16);
  mittBackGeo.scale(1.02, 1.08, 0.42);
  const mittBack = createCelMesh(mittBackGeo, mittLeatherMat, 1.055);
  mittBack.position.set(0, 0, -0.018);
  mittGroup.add(mittBack);

  const mittPocketGeo = new THREE.SphereGeometry(0.094, 18, 14);
  mittPocketGeo.scale(0.98, 1.04, 0.28);
  const mittPocket = new THREE.Mesh(mittPocketGeo, mittPocketMat);
  mittPocket.position.set(0, 0, 0.014);
  mittGroup.add(mittPocket);

  const mittWebGeo = new THREE.BoxGeometry(0.072, 0.068, 0.026);
  const mittWeb = createCelMesh(mittWebGeo, mittLeatherMat, 1.05);
  mittWeb.position.set(-0.042, 0.056, 0.012);
  mittWeb.rotation.z = 0.48;
  mittGroup.add(mittWeb);

  const targetLaceGeo = new THREE.TorusGeometry(0.052, 0.0055, 8, 16, Math.PI * 1.4);
  const targetLace = new THREE.Mesh(targetLaceGeo, mittLaceMat);
  targetLace.position.set(0, 0.008, 0.032);
  targetLace.rotation.z = 0.4;
  mittGroup.add(targetLace);

  const _shWorld = new THREE.Vector3();
  const _targetWorld = new THREE.Vector3();
  const _localShToTarget = new THREE.Vector3();
  const _armDownAxis = new THREE.Vector3(0, -1, 0);
  const _upperDir = new THREE.Vector3();
  const _foreDir = new THREE.Vector3();
  const _mittForward = new THREE.Vector3();

  function applyCatcherTarget(worldPlateX: number, worldPlateY: number, blend: number) {
    const tx = 0.0 + (worldPlateX - 0.0) * blend;
    const ty = 0.68 + (Math.max(0.24, Math.min(1.22, worldPlateY)) - 0.68) * blend;

    const localShiftX = Math.max(-0.34, Math.min(0.34, 0.05 - tx));
    const heightDelta = ty - 0.68;

    pelvisBone.position.set(localShiftX * 0.28, 0.38 + Math.max(-0.04, heightDelta * 0.08), -0.10);
    spineBone.position.set(localShiftX * 0.32, 0.41 + Math.max(-0.04, heightDelta * 0.08), -0.08);
    spineBone.rotation.set(
      0.34 - heightDelta * 0.22,
      localShiftX * 0.16,
      -localShiftX * 0.22,
    );
    headBone.rotation.set(
      -(0.30 - heightDelta * 0.18),
      localShiftX * 0.12,
      localShiftX * 0.10,
    );

    g.updateMatrixWorld(true);
    lShoulderBone.getWorldPosition(_shWorld);

    _targetWorld.set(tx, ty, 0.86);
    _localShToTarget.copy(_targetWorld);
    spineBone.worldToLocal(_localShToTarget);
    _localShToTarget.sub(lShoulderBone.position);

    const upperLen = 0.21;
    const foreLen = 0.22;
    const maxReach = upperLen + foreLen - 0.012;
    const rawDist = _localShToTarget.length();
    if (rawDist > maxReach && rawDist > 1e-5) {
      _localShToTarget.multiplyScalar(maxReach / rawDist);
    }
    const d = Math.max(0.14, Math.min(maxReach, _localShToTarget.length()));
    const ux = _localShToTarget.x / d;
    const uy = _localShToTarget.y / d;
    const uz = _localShToTarget.z / d;

    const a = (upperLen * upperLen - foreLen * foreLen + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, upperLen * upperLen - a * a));

    let bx = 0.38;
    let by = -0.90;
    let bz = -0.18;
    const dotU = bx * ux + by * uy + bz * uz;
    bx -= dotU * ux;
    by -= dotU * uy;
    bz -= dotU * uz;
    const bLen = Math.hypot(bx, by, bz) || 1;
    bx /= bLen;
    by /= bLen;
    bz /= bLen;

    const elLocal = new THREE.Vector3(
      ux * a + bx * h,
      uy * a + by * h,
      uz * a + bz * h,
    );

    _upperDir.copy(elLocal).normalize();
    lShoulderBone.quaternion.setFromUnitVectors(_armDownAxis, _upperDir);

    _foreDir.copy(_localShToTarget).sub(elLocal).normalize();
    const invShQ = lShoulderBone.quaternion.clone().invert();
    _foreDir.applyQuaternion(invShQ);
    lElbowBone.quaternion.setFromUnitVectors(_armDownAxis, _foreDir);

    const invArmQ = lShoulderBone.quaternion.clone().multiply(lElbowBone.quaternion).invert();
    _mittForward.set(-localShiftX * 0.25, -heightDelta * 0.20 + 0.08, 1.0).normalize();
    _mittForward.applyQuaternion(invArmQ);
    mittGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), _mittForward);
  }

  applyCatcherTarget(0.0, 0.68, 0.0);

  g.userData = {
    head: headBone,
    setTarget: (worldPlateX: number, worldPlateY: number, blend = 1.0) => {
      applyCatcherTarget(worldPlateX, worldPlateY, Math.max(0, Math.min(1, blend)));
    },
    resetTarget: () => {
      applyCatcherTarget(0.0, 0.68, 0.0);
    },
    setUniform: (opts: Partial<PlayerStyleOptions>) => {
      if (opts.capColor !== undefined) curCapColor = opts.capColor;
      if (opts.shirtColor !== undefined) curShirtColor = opts.shirtColor;
      if (opts.pantsColor !== undefined) curPantsColor = opts.pantsColor;
      if (opts.undershirtColor !== undefined) curUndershirtColor = opts.undershirtColor;

      const cColor = new THREE.Color(numToHex(curCapColor));
      const cHsl = { h: 0, s: 0, l: 0 };
      cColor.getHSL(cHsl);
      if (cHsl.l > 0.55) cColor.set('#1e3a8a');
      const padCol = cColor.clone().offsetHSL(0, 0.05, 0.08);

      gearMainMat.uniforms.uColor.value.copy(cColor);
      gearPadMat.uniforms.uColor.value.copy(padCol);
      shirtMat.uniforms.uColor.value.set(numToHex(curShirtColor));
      pantsMat.uniforms.uColor.value.set(numToHex(curPantsColor));
      underMat.uniforms.uColor.value.set(numToHex(curUndershirtColor));
    },
  };

  return g;
}

// ===========================================================================
// 4. 打者（BATTER）：ChatGPT pose_data_v6.json 骨格準拠 3Dセルアニメトゥーンリグ
//    投手（create3DPitcherRig）と同等の高品質3Dアニメ造形
//    ChatGPTが作成した96コマのバイオメカニクス実測ボーン座標により、
//    すり足（2.9cm）・割れ・インパクト・ハイフィニッシュをリアルタイム3D駆動
// ===========================================================================
import { create3DBatterRig, type AnimatedBatter3D } from './batterRig';
export { create3DBatterRig, type AnimatedBatter3D };

export function createAnimatedBatter(options: PlayerStyleOptions): AnimatedBatter3D {
  return create3DBatterRig(options);
}

/**
 * 守備陣形用フィールド野手ビルボード（1B, 2B, SS, 3B, LF, CF, RF）
 * 守備前傾姿勢・グラブ構え・チームキャップ＆ユニフォームカラー
 */
export function createFielderBillboard(options: PlayerStyleOptions, _role?: string): THREE.Group {
  const g = new THREE.Group();
  const { capColor, shirtColor = 0xf8fafc, pantsColor = 0xf8fafc, undershirtColor = 0x1e3a8a } = options;
  const capHex = numToHex(capColor);
  const shirtHex = numToHex(shirtColor);
  const pantsHex = numToHex(pantsColor);
  const underHex = numToHex(undershirtColor);

  const canvas = document.createElement('canvas');
  canvas.width = 240;
  canvas.height = 340;
  const ctx = canvas.getContext('2d')!;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // シューズ
  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = '#020617';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(82, 325, 20, 9, -0.2, 0, Math.PI * 2);
  ctx.ellipse(158, 325, 20, 9, 0.2, 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();

  // 両脚（腰を落とした守備前傾スタンス）
  ctx.fillStyle = pantsHex;
  ctx.beginPath();
  ctx.moveTo(75, 175); ctx.lineTo(60, 245); ctx.lineTo(72, 320); ctx.lineTo(95, 320); ctx.lineTo(105, 245); ctx.lineTo(110, 195);
  ctx.closePath(); ctx.fill(); ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(165, 175); ctx.lineTo(180, 245); ctx.lineTo(168, 320); ctx.lineTo(145, 320); ctx.lineTo(135, 245); ctx.lineTo(130, 195);
  ctx.closePath(); ctx.fill(); ctx.stroke();

  // 胴体（ユニフォーム上着・前傾構え）
  ctx.fillStyle = shirtHex;
  ctx.beginPath();
  ctx.moveTo(70, 95); ctx.lineTo(170, 95);
  ctx.lineTo(185, 150); ctx.lineTo(160, 185); ctx.lineTo(80, 185); ctx.lineTo(55, 150);
  ctx.closePath(); ctx.fill(); ctx.stroke();

  // ベルト・アンダーシャツ襟
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(80, 180, 80, 8);
  ctx.fillStyle = underHex;
  ctx.beginPath();
  ctx.moveTo(105, 95); ctx.lineTo(120, 118); ctx.lineTo(135, 95);
  ctx.closePath(); ctx.fill();

  // 頭部・帽子
  ctx.fillStyle = '#fed7aa';
  ctx.beginPath();
  ctx.ellipse(120, 72, 22, 20, 0, 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();

  ctx.fillStyle = capHex;
  ctx.beginPath();
  ctx.arc(120, 68, 24, Math.PI, Math.PI * 2);
  ctx.fill(); ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(120, 68, 26, 7, 0, 0, Math.PI);
  ctx.fill(); ctx.stroke();

  // グラブ（左手）
  ctx.fillStyle = '#d97706';
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(78, 175, 18, 18, -0.3, 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const planeGeo = new THREE.PlaneGeometry(1.2, 1.7);
  const planeMat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    alphaTest: 0.08,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(planeGeo, planeMat);
  mesh.position.y = 0.85;
  g.add(mesh);

  return g;
}

