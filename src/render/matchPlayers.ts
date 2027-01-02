import { TextureSlot } from './lightTexture';
import { createCapMark } from './capMark';
import { CPU_CANVAS } from './cpuCanvas';
import { createCatcherMitt } from './catcherMitt';
import { CATCHER_FROM_PITCHER, pitcherHead } from './neckTilt';
import { PlayerHead, type PlayerFace } from './playerHead';
import type { UniformPattern } from '../core/types';
import type { SockLine } from './celStyle';
import * as THREE from 'three';
import { Footwork, solveHipKnee } from './gait';
import {
  physicsReleaseLocal,
  pitcherMsAtPhase,
  pitcherPhaseAtMs,
  samplePitchEdit,
  samplePitcherPose,
  throwingArmPoints,
  NECK_ROOT,
} from './pitcherMotion';
import type { FormFrame } from './pitchFormEdit';
import { shownPitching } from './playerForms';
import {
  CEL_LEATHER,
  CEL_SHOE,
  CAP, createEarMaterial, HEAD_ON_NECK, PLAYER_FACE, createHeadMesh, createCelCollarGeometry, CEL_SKIN,
  NECK_CURL_RAD,
  TORSO_CURL_M,
  createAnimeCelMaterial,
  createAnimeHeadTexture,
  createCapSeamTexture,
  createCelCrownGeometry,
  createCelEarsGeometry,
  createCelFistGeometry,
  createCelGloveGeometry,
  createCelHeadGeometry,
  createCelMesh,
  createCelPointGeometry,
  createCelShoeGeometry,
  createCelSoleGeometry,
  createCelTorsoGeometry,
  createCelTube,
  createCelVisorGeometry,
  createCelWebGeometry,
  createJerseyTorsoTexture,
  createPantsTexture,
  createSleeveTexture,
  createNeckMaterial,
  createSocksTexture,
  createUmpireShirtTexture,
} from './celStyle';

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
  /** フォームの型を変える（球の出発点の計算も、その型のものにする） */
  setPitchingForm: (form: PitchingFormType) => void;
  /** 見た目だけを、選手ごとの型と直しにする。frames が無ければ、型ごとの直しに従う */
  setFormEdit: (form: PitchingFormType, frames?: FormFrame[]) => void;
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
  /** 投げ終わって立っている場所（プレートからのずれ。ワールドの向き） */
  getLandingOffset: () => { x: number; z: number };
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
    curlBack?: (k: number) => void;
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
  uniformPattern?: UniformPattern;
  /** 帽子のつば・ヘルメットの色（無ければ帽子と同じ） */
  visorColor?: number;
  helmetColor?: number;
  /** ソックスの地の色（無ければアンダーシャツと同じ）と線 */
  socksColor?: number;
  socksLine?: SockLine;
  throws?: 'R' | 'L';
  bats?: 'R' | 'L';
  pitchingForm?: PitchingFormType;
  /** 選手の顔と肌の色（無ければ共通の顔） */
  face?: PlayerFace;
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
  let curVisorColor = options.visorColor;
  let curSocksColor = options.socksColor;
  let curSocksLine = options.socksLine;
  let curJerseyNumber = options.jerseyNumber ?? 1;
  let curUniformPattern: UniformPattern =
    options.uniformPattern ?? 'ACCENT_LINE';

  /** 球の出発点の計算に使う型。選手ごとのフォームは見た目だけなので、ここは変えない */
  let physicsForm: PitchingFormType = options.pitchingForm || 'OVERHAND_HIGH';
  let own = shownPitching(options.face);
  let currentForm: PitchingFormType = own?.form ?? physicsForm;
  let ownFrames = own?.frames;
  const poseAt = (phase: number) =>
    samplePitcherPose(currentForm, phase, formMods, ownFrames && samplePitchEdit(currentForm, phase, ownFrames));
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

  const torsoTexRightSlot = new TextureSlot();
  let torsoTexRight = torsoTexRightSlot.use(createJerseyTorsoTexture, shirtHex, lineHex, curUniformPattern, curJerseyNumber, true, 0.46, underHex);
  const torsoTexLeftSlot = new TextureSlot();
  let torsoTexLeft = torsoTexLeftSlot.use(createJerseyTorsoTexture, shirtHex, lineHex, curUniformPattern, curJerseyNumber, false, 0.46, underHex);
  const sleeveTexSlot = new TextureSlot();
  let sleeveTex = sleeveTexSlot.use(createSleeveTexture, shirtHex, lineHex, curUniformPattern);
  const pantsTexSlot = new TextureSlot();
  let pantsTex = pantsTexSlot.use(createPantsTexture, pantsHex, lineHex, curUniformPattern);
  const socksTexSlot = new TextureSlot();
  let socksTex = socksTexSlot.use(createSocksTexture, numToHex(curSocksColor ?? curUndershirtColor), curSocksLine);

  const capSeamSlot = new TextureSlot();
  const capSeamTex = capSeamSlot.use(createCapSeamTexture);
  const capMat = createAnimeCelMaterial({ color: capHex, map: capSeamTex });
  const visorMat = createAnimeCelMaterial({ color: numToHex(curVisorColor ?? curCapColor) });
  const underMat = createAnimeCelMaterial({ color: underHex });
  const pantsMat = createAnimeCelMaterial({ color: 0xffffff, map: pantsTex });
  const shirtPlainMat = createAnimeCelMaterial({ color: 0xffffff, map: sleeveTex });
  const torsoMat = createAnimeCelMaterial({ color: 0xffffff, map: currentThrows === 'L' ? torsoTexLeft : torsoTexRight });
  const socksMat = createAnimeCelMaterial({ color: 0xffffff, map: socksTex });
  const skinMat = createAnimeCelMaterial({ color: CEL_SKIN, skin: true });
  const head = new PlayerHead(skinMat);
  head.set(options.face);
  const neckMat = createNeckMaterial(skinMat);
  const headMat = createAnimeCelMaterial({ map: head.focus, ...PLAYER_FACE });
  const beltMat = createAnimeCelMaterial({ color: '#18181b' });
  const gloveMat = createAnimeCelMaterial({ color: CEL_LEATHER });
  const cleatMat = createAnimeCelMaterial({ color: CEL_SHOE });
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

  const pelvisGeo = createCelTube([[-0.13, 0.092], [-0.09, 0.132], [0, 0.146], [0.09, 0.136]], 28, 10);
  pelvisGeo.scale(1.08, 1.0, 0.86);
  const pelvisMesh = createCelMesh(pelvisGeo, pantsMat);
  pelvisMesh.position.set(0, 0.0, 0);
  pelvisBone.add(pelvisMesh);

  // 黒革ベルト＋金色バックル（正面 +Z）
  const beltGeo = new THREE.CylinderGeometry(0.144, 0.144, 0.042, 32);
  beltGeo.scale(1.10, 1.0, 0.85);
  const beltMesh = createCelMesh(beltGeo, beltMat);
  beltMesh.position.set(0, 0.082, 0);
  pelvisBone.add(beltMesh);

  // 2. SpineBone（逆三角形のアスリート体型上体・背番号キャンバス）
  const spineBone = new THREE.Group();
  spineBone.position.set(0, 0.09, 0);
  pelvisBone.add(spineBone);

  const torsoGeo = createCelTorsoGeometry();
  const torsoMesh = createCelMesh(torsoGeo, torsoMat, true);
  torsoMesh.position.set(0, 0.225, 0);
  spineBone.add(torsoMesh);

  // 胴体のしなり：下端は骨盤の向き、上端は胸の向きに合わせ、間を曲線でつなぐ
  const torsoRestPos = torsoGeo.attributes.position.clone();
  const torsoRestNormal = torsoGeo.attributes.normal.clone();
  let torsoBent = false;
  /** 守備で走るときの背中の丸まり 0〜1 */
  let fieldingCurl = 0;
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
    torsoBent = true;
  }

  function relaxTorso() {
    if (!torsoBent) return;
    bendTorso(new THREE.Quaternion(), 0);
    torsoBent = false;
  }

  // 肩の丸み（ラグランショルダーのなだらかなライン：右 +X, 左 -X）
  // 球の関節は、絵の向きを筒の袖・パンツに合わせて90度回す（横の線がつながる）
  const shoulderCapGeo = new THREE.SphereGeometry(0.0615, 24, 18).rotateY(Math.PI / 2);
  const rShoulderCap = createCelMesh(shoulderCapGeo, shirtPlainMat);
  rShoulderCap.position.set(0.160, 0.372, 0);
  const lShoulderCap = createCelMesh(shoulderCapGeo, shirtPlainMat);
  lShoulderCap.position.set(-0.160, 0.372, 0);
  spineBone.add(rShoulderCap, lShoulderCap);

  // アンダーシャツのハイネック襟元
  const collarGeo = createCelCollarGeometry(24);
  const collarMesh = createCelMesh(collarGeo, underMat);
  collarMesh.position.set(0, 0.44, 0);
  spineBone.add(collarMesh);

  // 3. Neck & HeadBone（2Dアニメ顔＆刈り上げ髪テクスチャ ＋ 野球帽 — 常に捕手へ LookAt ロック！）
  const neckBone = new THREE.Group();
  neckBone.position.set(0, 0.45, 0);
  spineBone.add(neckBone);
  const NO_TILT = new THREE.Quaternion();
  /** 首の角度の直しを着せる（付け根から tilt だけ傾け、up だけ伸ばす） */
  function tiltNeck(tilt: THREE.Quaternion, up: number, curlRad: number): void {
    neckBone.rotation.set(curlRad, 0, 0);
    headBone.position.set(0, HEAD_ON_NECK + up, 0);
    neckBone.position.set(0, 0.45 - NECK_ROOT, 0).applyQuaternion(tilt).y += NECK_ROOT;
    neckBone.quaternion.premultiply(tilt);
  }

  const neckGeo = createCelTube([[-0.04, 0.056], [0.05, 0.05]], 20, 3);
  const neckMesh = createCelMesh(neckGeo, neckMat);
  neckMesh.position.set(0, 0.035, 0);
  neckBone.add(neckMesh);
  head.attachNeck(neckMesh, collarMesh);

  const headBone = new THREE.Group();
  headBone.position.set(0, HEAD_ON_NECK, 0);
  neckBone.add(headBone);

  // 頭部（u=0.5 が +Z 正面＝顔）
  const HEAD_R = 0.106;
  const headGeo = head.attach(createCelHeadGeometry(HEAD_R));
  const headMesh = createHeadMesh(headGeo, headMat);
  headMesh.position.set(0, 0.062, 0);
  headBone.add(headMesh);
  const ears = createCelMesh(createCelEarsGeometry(HEAD_R), createEarMaterial(skinMat));
  ears.position.copy(headMesh.position);
  headBone.add(ears);

  // 野球帽：眉のすぐ上まで被り、後ろを少し下げる
  const capGroup = new THREE.Group();
  capGroup.position.set(0, CAP.y, -0.004);
  capGroup.rotation.x = -0.09;
  const crownMesh = createCelMesh(createCelCrownGeometry(HEAD_R, CAP.height), capMat);
  const visorMesh = createCelMesh(createCelVisorGeometry(HEAD_R, CAP.visor), visorMat);
  const capBtn = createCelMesh(new THREE.SphereGeometry(0.010, 12, 8), visorMat);
  capBtn.position.set(0, CAP.height, 0);
  const capMark = createCapMark(HEAD_R, CAP.height);
  capMark.set(curUniformPattern);
  capGroup.add(crownMesh, visorMesh, capBtn, capMark.mesh());
  headBone.add(capGroup);

  // 4. 右腕（投球腕：右側 +X = +0.160、Shoulder_R -> Elbow_R -> Wrist_R + BallInHand）
  const rShoulderBone = new THREE.Group();
  rShoulderBone.position.set(0.160, 0.38, 0);
  spineBone.add(rShoulderBone);

  // ユニフォーム半袖（右上腕：筋肉の丸みを持つなだらかなテーパー造形）
  const sleeveGeo = createCelTube([[-0.092, 0.066], [-0.03, 0.0635], [0.04, 0.0605], [0.08, 0.055]], 24, 8);
  const upperArmGeo = createCelTube([[-0.12, 0.043], [0.1, 0.05]], 20, 3);
  const rSleeve = createCelMesh(sleeveGeo, shirtPlainMat);
  rSleeve.position.set(0, -0.075, 0);
  const rUpperArm = createCelMesh(upperArmGeo, underMat);
  rUpperArm.position.set(0, -0.105, 0);
  rShoulderBone.add(rSleeve, rUpperArm);

  const rElbowBone = new THREE.Group();
  rElbowBone.position.set(0, -0.225, 0);
  rShoulderBone.add(rElbowBone);

  // 肘関節球（曲げた時の隙間を完全に埋める）
  const elbowJointGeo = new THREE.SphereGeometry(0.042, 20, 16);
  const rElbowJoint = createCelMesh(elbowJointGeo, underMat);
  rElbowBone.add(rElbowJoint);

  // アンダーシャツ長袖（右前腕：手首にかけて自然に絞り込まれる筋肉造形）
  const forearmGeo = createCelTube([[-0.12, 0.036], [-0.04, 0.040], [0.05, 0.046], [0.12, 0.041]], 24, 8);
  const rForearm = createCelMesh(forearmGeo, underMat);
  rForearm.position.set(0, -0.12, 0);
  rElbowBone.add(rForearm);

  const rWristBone = new THREE.Group();
  rWristBone.position.set(0, -0.24, 0);
  rElbowBone.add(rWristBone);

  const handGeo = createCelFistGeometry();
  const rHand = createCelMesh(handGeo, skinMat);
  rWristBone.add(rHand);

  const handBallMesh = createCelMesh(new THREE.SphereGeometry(0.036, 16, 14), whiteMat);
  handBallMesh.position.set(0, -0.025, 0.026);
  rWristBone.add(handBallMesh);

  // 5. 左腕（グラブ腕：左側 -X = -0.160、Shoulder_L -> Elbow_L -> Wrist_L + FieldingGlove）
  const lShoulderBone = new THREE.Group();
  lShoulderBone.position.set(-0.160, 0.38, 0);
  spineBone.add(lShoulderBone);

  const lSleeve = createCelMesh(sleeveGeo, shirtPlainMat);
  lSleeve.position.set(0, -0.075, 0);
  const lUpperArm = createCelMesh(upperArmGeo, underMat);
  lUpperArm.position.set(0, -0.105, 0);
  lShoulderBone.add(lSleeve, lUpperArm);

  const lElbowBone = new THREE.Group();
  lElbowBone.position.set(0, -0.225, 0);
  lShoulderBone.add(lElbowBone);

  const lElbowJoint = createCelMesh(elbowJointGeo, underMat);
  lElbowBone.add(lElbowJoint);

  const lForearm = createCelMesh(forearmGeo, underMat);
  lForearm.position.set(0, -0.12, 0);
  lElbowBone.add(lForearm);

  const lWristBone = new THREE.Group();
  lWristBone.position.set(0, -0.24, 0);
  lElbowBone.add(lWristBone);

  // 立体的な高校野球アニメグローブ（ポケット＋親指＋4本指バック＋クロスウェブ網目＋革紐ステッチ）
  const gloveGroup = new THREE.Group();
  
  gloveGroup.add(
    createCelMesh(createCelGloveGeometry(), gloveMat),
    createCelMesh(createCelWebGeometry(), createAnimeCelMaterial({ color: '#7a4420' })),
  );
  lWristBone.add(gloveGroup);

  // 6. 両脚（引き締まった太もも＋膝球＋野球パンツの自然なブラウジング＋2本ラインソックス＋黒スパイク）
  const hipJointGeo = new THREE.SphereGeometry(0.086, 20, 18).rotateY(Math.PI / 2);
  const thighGeo = createCelTube([[-0.235, 0.070], [-0.1, 0.077], [0.08, 0.091], [0.235, 0.088]], 26, 12);
  const kneeJointGeo = new THREE.SphereGeometry(0.0695, 20, 16).rotateY(Math.PI / 2);
  // ひざ下はすそへ向かってふくらみ、ゴムで絞る
  const upperCalfGeo = createCelTube([[-0.1, 0.052], [-0.085, 0.066], [-0.045, 0.073], [0.04, 0.069], [0.1, 0.0685]], 26, 14);
  const sockGeo = createCelTube([[-0.135, 0.033], [-0.05, 0.039], [0.05, 0.051], [0.135, 0.05]], 24, 8);
  const shoeGeo = createCelShoeGeometry();
  const soleGeo = createCelSoleGeometry();

  function buildLegHierarchy(hipX: number) {
    const hipBone = new THREE.Group();
    hipBone.position.set(hipX, -0.04, 0);
    pelvisBone.add(hipBone);

    const hipJoint = createCelMesh(hipJointGeo, pantsMat);
    hipBone.add(hipJoint);

    const thighMesh = createCelMesh(thighGeo, pantsMat);
    thighMesh.position.set(0, -0.22, 0);
    hipBone.add(thighMesh);

    const kneeBone = new THREE.Group();
    kneeBone.position.set(0, -0.46, 0);
    hipBone.add(kneeBone);

    const kneeJoint = createCelMesh(kneeJointGeo, pantsMat);
    kneeBone.add(kneeJoint);

    // パンツの膝下ブラウジング部分
    const calfPants = createCelMesh(upperCalfGeo, pantsMat);
    calfPants.position.set(0, -0.105, 0);
    kneeBone.add(calfPants);

    // ストッキング（高校野球の2本ライン入りソックス）
    const sockMesh = createCelMesh(sockGeo, socksMat);
    sockMesh.position.set(0, -0.29, 0);
    kneeBone.add(sockMesh);

    const ankleBone = new THREE.Group();
    ankleBone.name = 'foot';
    ankleBone.position.set(0, -0.44, 0);
    kneeBone.add(ankleBone);

    const footMesh = createCelMesh(shoeGeo, cleatMat);
    footMesh.position.set(0, -0.025, 0.045);
    ankleBone.add(footMesh);

    const soleMesh = new THREE.Mesh(soleGeo, whiteMat);
    soleMesh.position.copy(footMesh.position);
    ankleBone.add(soleMesh);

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
        poseAt(pitcherPhaseAtMs(ms - i * 3)),
      );
      swooshPos.setXYZ(i * 2, elbow.x, elbow.y, elbow.z);
      swooshPos.setXYZ(i * 2 + 1, hand.x, hand.y, hand.z);
    }
    swooshPos.needsUpdate = true;
  }

  /** 投球の終わりの姿勢。守備動作へ移るあいだだけ保持する */
  let handoverPose: { bone: THREE.Object3D; q: THREE.Quaternion }[] | null = null;
  const handoverPelvis = new THREE.Vector3();
  let fieldingBlend = 0;
  const lastThrowPose: { bone: THREE.Object3D; q: THREE.Quaternion }[] = [];
  const lastThrowPelvis = new THREE.Vector3();

  function rememberThrowPose() {
    if (lastThrowPose.length === 0) {
      for (const bone of [
        pelvisBone, spineBone, headBone, rShoulderBone, rElbowBone, rWristBone, lShoulderBone, lElbowBone, lWristBone,
        rLeg.hipBone, rLeg.kneeBone, rLeg.ankleBone, lLeg.hipBone, lLeg.kneeBone, lLeg.ankleBone,
      ]) {
        lastThrowPose.push({ bone, q: new THREE.Quaternion() });
      }
    }
    for (const e of lastThrowPose) e.q.copy(e.bone.quaternion);
    lastThrowPelvis.copy(pelvisBone.position);
  }

  const handoverLegs = new Set<THREE.Object3D>([
    pelvisBone, rLeg.hipBone, rLeg.kneeBone, rLeg.ankleBone, lLeg.hipBone, lLeg.kneeBone, lLeg.ankleBone,
  ]);
  function blendIntoFielding(dtSec: number) {
    swooshMesh.visible = false;
    applyHandedness();
    rWristBone.quaternion.identity();
    lWristBone.quaternion.identity();
    if (fieldingBlend >= 1) {
      if (fieldingCurl > 0.01) bendTorso(new THREE.Quaternion(), -TORSO_CURL_M * fieldingCurl);
      else relaxTorso();
      return;
    }
    if (!handoverPose) {
      handoverPose = lastThrowPose;
      // 踏み出した分は、呼び出し側が体ごと動かして受け持つ
      handoverPelvis.set(0, lastThrowPelvis.y, 0);
    }
    fieldingBlend = Math.min(1, fieldingBlend + Math.max(0, Math.min(0.1, dtSec)) / 0.45);
    const k = 1 - fieldingBlend * fieldingBlend * (3 - 2 * fieldingBlend);
    // 足と腰の高さは先に新しい足運びへ移す（投げ終わりの足のまま滑らないように）
    const f = Math.min(1, fieldingBlend * 2.8);
    const kLeg = 1 - f * f * (3 - 2 * f);
    for (const { bone, q } of handoverPose) bone.quaternion.slerp(q, handoverLegs.has(bone) ? kLeg : k);
    pelvisBone.position.lerp(handoverPelvis, kLeg);
    if (fieldingBlend >= 1) {
      relaxTorso();
      for (const [bone, cap, x] of [[rShoulderBone, rShoulderCap, 0.16], [lShoulderBone, lShoulderCap, -0.16]] as const) {
        bone.position.set(x, 0.38, 0);
        cap.position.set(x, 0.372, 0);
      }
    } else {
      bendTorso(spineBone.quaternion, -TORSO_CURL_M * fieldingCurl * fieldingBlend);
    }
  }

  function applyPhase(progress: number) {
    const clamped = Math.max(0, Math.min(1, progress));
    const now = performance.now();
    updateSwoosh(clamped, clamped > lastProgress && now - lastPhaseAt < 120);
    lastPhaseAt = now;
    lastProgress = clamped;
    const pose = poseAt(clamped);

    rigRoot.rotation.set(0, 0, 0);
    applyHandedness();
    torsoMat.uniforms.uMap.value = currentThrows === 'L' ? torsoTexLeft : torsoTexRight;

    pelvisBone.position.copy(pose.pelvisPos);
    pelvisBone.quaternion.copy(pose.pelvisQ);
    shadowMesh.position.set(pose.pelvisPos.x, 0.02, pose.pelvisPos.z);
    spineBone.quaternion.copy(pose.spineQ);
    bendTorso(pose.spineQ, pose.arch);
    tiltNeck(pose.neckQ, pose.neckUp, 0);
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
    rWristBone.quaternion.copy(pose.ballWristQ);
    lWristBone.quaternion.copy(pose.gloveWristQ);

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
    // 捕手は「投手から見て 18m 先」。画面の決まった 1 点にすると、マウンド以外に立つ画面で、体が追い越して振り返ってしまう
    rootGroup.localToWorld(catcherLookTarget.copy(CATCHER_FROM_PITCHER));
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
    // 編集画面が直しを計算し直せるように、直しを足す前の向きも残す
    headBone.userData.gazeQ = headBone.quaternion.clone();
    headBone.quaternion.copy(pitcherHead(headBone.userData.gazeQ, pose.headQ, pose.neckQ, clamped));
    rememberThrowPose();
  }

  function setFormEdit(form: PitchingFormType, frames?: FormFrame[]) {
    if (form === currentForm && frames === ownFrames) return;
    currentForm = form;
    ownFrames = frames;
    applyPhase(lastProgress);
  }

  /**
   * ユニフォーム色・デザインパターン（無地/縦じま/中央ライン）・背番号の動的リアルタイム更新
   */
  function updateUniform(opts: Partial<PlayerStyleOptions>) {
    if ('face' in opts) {
      head.set(opts.face);
      const next = shownPitching(opts.face);
      if (next !== own) {
        own = next;
        setFormEdit(own?.form ?? physicsForm, own?.frames);
      }
    }
    if (opts.capColor !== undefined) curCapColor = opts.capColor;
    if (opts.shirtColor !== undefined) curShirtColor = opts.shirtColor;
    if (opts.pantsColor !== undefined) curPantsColor = opts.pantsColor;
    if (opts.undershirtColor !== undefined) curUndershirtColor = opts.undershirtColor;
    if (opts.accentColor !== undefined) curAccentColor = opts.accentColor;
    if (opts.jerseyNumber !== undefined) curJerseyNumber = opts.jerseyNumber;
    if (opts.uniformPattern !== undefined) curUniformPattern = opts.uniformPattern;
    capMark.set(curUniformPattern);
    if ('visorColor' in opts) curVisorColor = opts.visorColor;
    if ('socksColor' in opts) curSocksColor = opts.socksColor;
    if ('socksLine' in opts) curSocksLine = opts.socksLine;

    const cHex = numToHex(curCapColor);
    const sHex = numToHex(curShirtColor);
    const pHex = numToHex(curPantsColor);
    const uHex = numToHex(curUndershirtColor);
    const lHex = numToHex(curAccentColor);

    capMat.uniforms.uColor.value.set(cHex);
    visorMat.uniforms.uColor.value.set(numToHex(curVisorColor ?? curCapColor));
    underMat.uniforms.uColor.value.set(uHex);

    torsoTexRight = torsoTexRightSlot.use(createJerseyTorsoTexture, sHex, lHex, curUniformPattern, curJerseyNumber, true, 0.46, uHex);
    torsoTexLeft = torsoTexLeftSlot.use(createJerseyTorsoTexture, sHex, lHex, curUniformPattern, curJerseyNumber, false, 0.46, uHex);
    const isLefty = currentThrows === 'L';
    torsoMat.uniforms.uMap.value = isLefty ? torsoTexLeft : torsoTexRight;

    sleeveTex = sleeveTexSlot.use(createSleeveTexture, sHex, lHex, curUniformPattern);
    shirtPlainMat.uniforms.uMap.value = sleeveTex;

    pantsTex = pantsTexSlot.use(createPantsTexture, pHex, lHex, curUniformPattern);
    pantsMat.uniforms.uMap.value = pantsTex;

    socksTex = socksTexSlot.use(createSocksTexture, numToHex(curSocksColor ?? curUndershirtColor), curSocksLine);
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
      curlBack: (k: number) => {
        fieldingCurl = k;
        tiltNeck(NO_TILT, 0, NECK_CURL_RAD * k);
      },
    },
    setFrame: (frame: number) => {
      const idx = Math.max(0, Math.min(legacyFrameMap.length - 1, Math.round(frame)));
      applyPhase(legacyFrameMap[idx]);
    },
    setPhase: (progress: number) => {
      applyPhase(progress);
    },
    setPitchingForm: (form: PitchingFormType) => {
      physicsForm = form;
      setFormEdit(form);
    },
    setFormEdit,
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
        visorMat.uniforms.uColor.value.set('#FF3232');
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
      return rootGroup.localToWorld(physicsReleaseLocal(physicsForm, currentThrows, targetVec));
    },
    getHandBallWorldPosition: (targetVec: THREE.Vector3) => {
      rootGroup.updateMatrixWorld(true);
      return handBallMesh.getWorldPosition(targetVec);
    },
    blendIntoFielding,
    getLandingOffset: () => {
      rootGroup.updateWorldMatrix(true, true);
      const at = pelvisBone.getWorldPosition(new THREE.Vector3());
      return { x: at.x - rootGroup.position.x, z: at.z - rootGroup.position.z };
    },
    dispose: () => {
      swooshGeo.dispose();
      swooshMat.dispose();
      head.dispose();
      neckMat.dispose();
      for (const slot of [torsoTexRightSlot, torsoTexLeftSlot, sleeveTexSlot, pantsTexSlot, socksTexSlot, capSeamSlot]) slot.dispose();
      capMat.dispose();
      visorMat.dispose();
      capMark.dispose();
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
  /** 試合前の礼（別の姿勢を指定するまで、頭を下げ続ける） */
  | 'BOW'
  | 'STRIKE'
  /** 派手なストライク：片足で立つ卍の形 / 引いて正面へ突く / 大きく踏み込んで弓を引く */
  | 'STRIKE_MANJI'
  | 'STRIKE_PUNCH'
  | 'STRIKE_BOW'
  | 'OUT'
  | 'SAFE'
  | 'FOUL'
  | 'FAIR'
  | 'HOMERUN';

/** ごくまれに出る、派手なストライクの形 */
export const SHOWY_STRIKES = ['STRIKE_MANJI', 'STRIKE_PUNCH', 'STRIKE_BOW'] as const;
export type ShowyStrike = (typeof SHOWY_STRIKES)[number];

/** 判定ジェスチャーを続ける秒数（過ぎたら自然に下ろす） */
const UMPIRE_SIGNAL_SEC: Partial<Record<UmpirePose, number>> = {
  STRIKE: 0.95,
  STRIKE_MANJI: 1.9,
  STRIKE_PUNCH: 1.9,
  STRIKE_BOW: 1.9,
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
    const slacksMat = createAnimeCelMaterial({ color: '#5b5e66' });
    const shirtMat = createAnimeCelMaterial({ color: '#b3cbea' });
    const shirtTorsoMat = createAnimeCelMaterial({ map: new TextureSlot().use(createUmpireShirtTexture, '#b3cbea') });
    const darkNavyMat = createAnimeCelMaterial({ color: '#24252d' });
    const maskWireMat = createAnimeCelMaterial({ color: '#1b1c23' });
    const skinMat = createAnimeCelMaterial({ color: CEL_SKIN, skin: true });
    const umpHeadTex = new TextureSlot().use(createAnimeHeadTexture);
    const umpHeadMat = createAnimeCelMaterial({ map: umpHeadTex, face: true });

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
    pelvisBone.add(createCelMesh(pelvisGeo, slacksMat));

    const beltGeo = new THREE.CylinderGeometry(0.162, 0.162, 0.038, 24);
    beltGeo.scale(1.12, 1.0, 0.89);
    const beltMesh = createCelMesh(beltGeo, darkNavyMat);
    beltMesh.position.set(0, 0.08, 0);
    pelvisBone.add(beltMesh);

    const spineBone = new THREE.Group();
    spineBone.position.set(0, 0.09, 0);
    pelvisBone.add(spineBone);

    // インサイドプロテクターを着込んだ厚みのある球審ポロシャツ胴体
    const torsoGeo = createCelTorsoGeometry(1.14);
    const torsoMesh = createCelMesh(torsoGeo, shirtTorsoMat);
    torsoMesh.position.set(0, 0.22, 0);
    spineBone.add(torsoMesh);

    const collarGeo = new THREE.CylinderGeometry(0.078, 0.088, 0.048, 20);
    const collarMesh = createCelMesh(collarGeo, shirtMat);
    collarMesh.position.set(0, 0.44, 0);
    spineBone.add(collarMesh);

    // 頭部 ＋ 黒キャップ ＋ 3D審判マスク
    const neckBone = new THREE.Group();
    neckBone.position.set(0, 0.45, 0);
    spineBone.add(neckBone);

    const neckMesh = createCelMesh(new THREE.CylinderGeometry(0.056, 0.062, 0.08, 18), skinMat);
    neckMesh.position.set(0, 0.035, 0);
    neckBone.add(neckMesh);

    const headBone = new THREE.Group();
    headBone.position.set(0, 0.075, 0);
    neckBone.add(headBone);

    const HEAD_R = 0.106;
    const headMesh = createCelMesh(createCelHeadGeometry(HEAD_R), umpHeadMat);
    const ears = createCelMesh(createCelEarsGeometry(HEAD_R), createEarMaterial(skinMat));
    ears.position.set(0, 0.06, 0);
    headBone.add(ears);
    headMesh.position.set(0, 0.06, 0);
    headBone.add(headMesh);

    const capGroup = new THREE.Group();
    capGroup.position.set(0, 0.092, -0.004);
    capGroup.rotation.x = -0.09;
    capGroup.add(
      createCelMesh(createCelCrownGeometry(HEAD_R, 0.104), darkNavyMat),
      createCelMesh(createCelVisorGeometry(HEAD_R, role === 'UMPIRE' ? 0.03 : 0.07), darkNavyMat),
    );
    headBone.add(capGroup);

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
    const padChin = createCelMesh(new THREE.BoxGeometry(0.072, 0.028, 0.024), darkNavyMat);
    padChin.position.set(0, -0.008, 0.106);
    maskGroup.add(padChin);
    if (role === 'UMPIRE') headBone.add(maskGroup);

    // 両腕（+Z 正面基準：キャラクター右腕 = -X、左腕 = +X）
    const sleeveGeo = createCelTube([[-0.085, 0.069], [0.0, 0.066], [0.07, 0.063]], 20, 6);
    const forearmGeo = createCelTube([[-0.115, 0.035], [-0.02, 0.041], [0.05, 0.046], [0.115, 0.043]], 20, 6);
    const fistGeo = createCelFistGeometry();
    const umpUpperArmGeo = createCelTube([[-0.05, 0.044], [0.05, 0.05]], 18, 2);

    function buildUmpArm(xOff: number) {
      const sh = new THREE.Group();
      sh.position.set(xOff, 0.365, 0);
      spineBone.add(sh);
      const slv = createCelMesh(sleeveGeo, shirtMat);
      slv.position.set(0, -0.075, 0);
      const ua = createCelMesh(umpUpperArmGeo, skinMat);
      ua.position.set(0, -0.17, 0);
      const cap = createCelMesh(new THREE.SphereGeometry(0.064, 18, 14), shirtMat);
      cap.position.set(0, -0.006, 0);
      sh.add(slv, ua, cap);

      const el = new THREE.Group();
      el.position.set(0, -0.22, 0);
      sh.add(el);
      el.add(createCelMesh(new THREE.SphereGeometry(0.044, 14, 12), skinMat));
      const fa = createCelMesh(forearmGeo, skinMat);
      fa.position.set(0, -0.115, 0);
      el.add(fa);
      const fist = createCelMesh(fistGeo, skinMat);
      fist.position.set(0, -0.225, 0);
      el.add(fist);
      return { sh, el };
    }
    const rArm = buildUmpArm(-0.19);
    const lArm = buildUmpArm(0.19);

    // 両脚（スラックス＋黒シューズ）
    const thighGeo = createCelTube([[-0.22, 0.080], [0.05, 0.096], [0.22, 0.096]], 22, 8);
    const shinGeo = createCelTube([[-0.23, 0.072], [0, 0.074], [0.22, 0.079]], 22, 8);
    const shoeGeo = createCelShoeGeometry();
    shoeGeo.translate(0, -0.012, -0.01);

    const UMP_LEG = { drop: 0.04, thigh: 0.44, shin: 0.405, ankle: 0.066 };
    function buildUmpLeg(xOff: number) {
      const hip = new THREE.Group();
      hip.position.set(xOff, -0.04, 0);
      pelvisBone.add(hip);
      const th = createCelMesh(thighGeo, slacksMat);
      th.position.set(0, -0.22, 0);
      hip.add(th);

      const knee = new THREE.Group();
      knee.position.set(0, -0.44, 0);
      hip.add(knee);
      knee.add(createCelMesh(new THREE.SphereGeometry(0.0795, 16, 14), slacksMat));
      const shn = createCelMesh(shinGeo, slacksMat);
      shn.position.set(0, -0.22, 0);
      knee.add(shn);

      const ankle = new THREE.Group();
      ankle.name = 'foot';
      ankle.position.set(0, -UMP_LEG.shin, 0);
      knee.add(ankle);
      const shoe = createCelMesh(shoeGeo, darkNavyMat);
      shoe.position.set(0, -0.025, 0.04);
      ankle.add(shoe);
      return { hip, knee, ankle };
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
    const footwork = new Footwork({ legM: UMP_LEG.thigh + UMP_LEG.shin, ankleM: UMP_LEG.ankle });
    /** 足運びを重ねる前の、姿勢だけの状態 */
    const poseQ = Object.fromEntries((Object.keys(jointObj) as Joint[]).map((n) => [n, new THREE.Quaternion()])) as Record<Joint, THREE.Quaternion>;
    let poseY = 0.9;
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
        // 足は placeLegs が運ぶので、ここは上半身の振りだけ
        const a = Math.sin(runPhase);
        T.y = 0.9;
        T.spine = [0.38, -0.2 * a, 0];
        T.head = [-0.3, 0.08 * a, 0];
        T.rSh = [-0.18 + 0.75 * a, 0, -0.12]; T.rEl = [-1.6 + 0.15 * a, 0, 0];
        T.lSh = [-0.18 - 0.75 * a, 0, 0.12]; T.lEl = [-1.6 - 0.15 * a, 0, 0];
      } else if (p === 'BOW') {
        T.spine = [0.85, 0, 0];
        T.head = [0.14, 0, 0];
        T.rSh = [-0.5, 0, -0.1]; T.rEl = [-0.15, 0, 0];
        T.lSh = [-0.5, 0, 0.1]; T.lEl = [-0.15, 0, 0];
      } else if (p === 'STRIKE') {
        // 立ち上がりながら右腕を上げる。肘は肩の高さで直角に曲げ、こぶしは頭の横
        const up = smooth01(t / 0.2);
        T.y = 0.88;
        T.spine = [0.06, 0.06 * up, 0];
        T.head = [-0.06, 0, 0];
        T.rSh = [-0.35 * up * (1 - up) * 4, -1.45 * up, -0.14 - 1.45 * up];
        T.rEl = [-0.28 - 1.35 * up, 0, 0];
        T.lSh = [-0.25, 0, 0.16]; T.lEl = [-0.75, 0, 0];
      } else if (p === 'STRIKE_MANJI') {
        // 右腕を振り上げて反り、片足で立って両腕を卍に決める
        const wind = smooth01(t / 0.28) * (1 - smooth01((t - 0.36) / 0.16));
        const set = smooth01((t - 0.36) / 0.16);
        T.spine = [0.1 - 0.25 * wind, 0.5 * wind, -0.16 * set];
        T.head = [-0.06, -0.3 * wind, 0.1 * set];
        T.rSh = [-2.4 * wind, -1.57 * set, -0.14 - 0.3 * wind - 1.43 * set];
        T.rEl = [-0.4 - 0.5 * wind - 1.17 * set, 0, 0];
        T.lSh = [-0.3 * wind, -1.57 * set, 0.14 + 1.43 * set];
        T.lEl = [-0.4 - 1.17 * set, 0, 0];
        T.rHip = [-0.25 * wind - 0.75 * set, 0, -0.06 - 0.85 * set]; T.rKnee = [0.08 + 1.75 * set, 0, 0];
        T.lHip = [-0.04 - 0.2 * set, 0, 0.06 - 0.05 * set]; T.lKnee = [0.08 + 0.32 * set, 0, 0];
      } else if (p === 'STRIKE_PUNCH') {
        // こぶしを耳の横へ引いて、ひと呼吸おき、正面へまっすぐ突く
        const pull = smooth01(t / 0.25);
        const hit = smooth01((t - 0.62) / 0.1);
        const back = pull * (1 - hit);
        T.spine = [0.05 + 0.13 * hit, -0.65 * back + 0.5 * hit, 0];
        T.head = [-0.06, 0.55 * back - 0.45 * hit, 0];
        T.rSh = [0.12 - 0.5 * back - 1.7 * hit, -0.5 * back, -0.14 - 1.2 * back];
        T.rEl = [-0.28 - 2.0 * back + 0.24 * hit, 0, 0];
        T.lSh = [-1.35 * back + 0.35 * hit, 0, 0.14 + 0.1 * hit]; T.lEl = [-0.28 - 0.3 * back - 1.7 * hit, 0, 0];
        T.lHip = [-0.12 * pull - 0.75 * hit, 0, 0.2 * pull]; T.lKnee = [0.2 * pull + 0.95 * hit, 0, 0];
        T.rHip = [-0.12 * pull + 0.45 * hit, 0, -0.2 * pull]; T.rKnee = [0.2 * pull + 0.1 * hit, 0, 0];
      } else if (p === 'STRIKE_BOW') {
        // 両腕を前で交差させ、右へ深く踏み込んで、右手は横へ突き出し、左の肘を大きく引く
        const cross = smooth01(t / 0.24) * (1 - smooth01((t - 0.34) / 0.16));
        const set = smooth01((t - 0.34) / 0.16);
        T.spine = [0.12 + 0.1 * cross, 0.35 * cross - 0.25 * set, 0.2 * set];
        T.head = [-0.08, -0.75 * set, 0];
        T.rSh = [-1.35 * cross, 0, -0.14 + 0.6 * cross - 1.5 * set]; T.rEl = [-0.9 * cross - 0.05 * set, 0, 0];
        T.lSh = [-1.35 * cross, -0.2 * set, 0.14 - 0.6 * cross + 1.35 * set]; T.lEl = [-0.9 * cross - 2.3 * set, 0, 0];
        T.rHip = [-0.75 * set, 0, -0.06 - 0.75 * set]; T.rKnee = [0.08 + 1.15 * set, 0, 0];
        T.lHip = [-0.04, 0, 0.06 + 0.62 * set]; T.lKnee = [0.08, 0, 0];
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
    const vT = new THREE.Vector3();

    /** 動いている間は、どの姿勢でも足を運ぶ。止まっていれば、足裏が地面に着く高さに腰を置く */
    function placeLegs() {
      const { drop, thigh, shin, ankle } = UMP_LEG;
      const legs = [
        { leg: rLeg, sign: -1, hip: poseQ.rHip, knee: poseQ.rKnee },
        { leg: lLeg, sign: 1, hip: poseQ.lHip, knee: poseQ.lKnee },
      ];
      const pitches = legs.map(({ hip, knee }) => {
        const h = eT.setFromQuaternion(hip, 'XYZ');
        const [hx, hz] = [h.x, h.z];
        return { hx, hz, kx: eT.setFromQuaternion(knee, 'XYZ').x };
      });
      const standing = drop + ankle + Math.max(
        ...pitches.map((p) => thigh * Math.cos(p.hx) * Math.cos(p.hz) + shin * Math.cos(p.hx + p.kx) * Math.cos(p.hz)));
      const w = footwork.weight;
      const step = w > 0 ? footwork.pose() : null;
      pelvisBone.position.y = step ? standing + (Math.min(poseY + 0.04, step.hipY + drop) - standing) * w : standing;
      legs.forEach(({ leg, sign }, i) => {
        const p = pitches[i];
        let foot = 0;
        if (step) {
          const target = sign < 0 ? step.neg : step.pos;
          vT.set(target.x, target.y, target.z).sub(pelvisBone.position).sub(leg.hip.position);
          const ik = solveHipKnee(vT.x, vT.y, vT.z, thigh, shin);
          p.hx += (ik.hipX - p.hx) * w;
          p.hz += (ik.hipZ - p.hz) * w;
          p.kx += (ik.knee - p.kx) * w;
          foot = target.pitch * w;
          leg.hip.rotation.set(p.hx, 0, p.hz);
          leg.knee.rotation.set(p.kx, 0, 0);
        }
        leg.ankle.rotation.set(foot - p.hx - p.kx, 0, 0);
      });
    }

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
      poseY += (T.y - poseY) * k;
      pelvisBone.position.z += (T.z - pelvisBone.position.z) * k;
      for (const name of Object.keys(jointObj) as Joint[]) {
        qT.setFromEuler(eT.set(T[name][0], T[name][1], T[name][2], name === 'rSh' || name === 'lSh' ? 'ZYX' : 'XYZ'));
        jointObj[name].quaternion.copy(poseQ[name].slerp(qT, k));
      }
      placeLegs();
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
        footwork.reset();
        step(0);
      },
      update: (dtSec: number) => {
        if (dtSec > 0) footwork.update(g, dtSec);
        // 右足が前のとき a = 1（右腕は後ろ）
        if (footwork.weight > 0) runPhase = footwork.pose().swing + Math.PI;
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

  const gearMainMat = createAnimeCelMaterial({ color: gearBaseColor.getStyle(), gloss: true });
  const gearPadMat = createAnimeCelMaterial({ color: gearAccentColor.getStyle() });
  const gearStrapMat = createAnimeCelMaterial({ color: CEL_SHOE });
  const gearTrimMat = createAnimeCelMaterial({ color: '#e2e8f0' });
  const shirtMat = createAnimeCelMaterial({ color: shirtHex });
  const pantsMat = createAnimeCelMaterial({ color: pantsHex });
  const underMat = createAnimeCelMaterial({ color: underHex });
  const skinMat = createAnimeCelMaterial({ color: CEL_SKIN, skin: true });
  const cleatMat = createAnimeCelMaterial({ color: CEL_SHOE });

  const catcherHead = new PlayerHead(skinMat);
  const catcherHeadMat = createAnimeCelMaterial({ map: catcherHead.focus, ...PLAYER_FACE });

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
  pelvisBone.add(createCelMesh(pelvisGeo, pantsMat));

  const saddleGeo = new THREE.SphereGeometry(0.138, 20, 16);
  saddleGeo.scale(1.22, 0.78, 0.92);
  const saddleMesh = createCelMesh(saddleGeo, pantsMat);
  saddleMesh.position.set(0, -0.05, 0.01);
  pelvisBone.add(saddleMesh);

  // 3. 左右のスクワット脚 ＋ 3Dレガース（膝カップ・すねプレート・足の甲ガード・スパイク）
  const thighGeo = createCelTube([[-0.19, 0.092], [0, 0.092], [0.19, 0.078]], 22, 6);
  const calfGeo = new THREE.CylinderGeometry(0.070, 0.052, 0.38, 20);
  const kneeCupGeo = new THREE.SphereGeometry(0.074, 18, 14);
  kneeCupGeo.scale(1.02, 1.08, 0.92);
  const shinGuardGeo = new THREE.CylinderGeometry(0.081, 0.064, 0.32, 18, 1, false, -Math.PI * 0.46, Math.PI * 0.92);
  const cleatGeo = createCelShoeGeometry();
  cleatGeo.translate(0, -0.014, -0.03);

  function buildCatcherSquatLeg(side: -1 | 1) {
    const hipPos = new THREE.Vector3(side * 0.105, 0.36, -0.09);
    const kneePos = new THREE.Vector3(side * 0.255, 0.43, 0.22);
    const anklePos = new THREE.Vector3(side * 0.205, 0.085, -0.01);

    const legGroup = new THREE.Group();
    g.add(legGroup);

    const upAxis = new THREE.Vector3(0, 1, 0);
    const thighVec = new THREE.Vector3().subVectors(kneePos, hipPos);
    const thighMesh = createCelMesh(thighGeo, pantsMat);
    thighMesh.position.copy(hipPos).addScaledVector(thighVec, 0.5);
    thighMesh.quaternion.setFromUnitVectors(upAxis, thighVec.clone().normalize());
    legGroup.add(thighMesh);

    const calfVec = new THREE.Vector3().subVectors(anklePos, kneePos);
    const calfMesh = createCelMesh(calfGeo, pantsMat);
    calfMesh.position.copy(kneePos).addScaledVector(calfVec, 0.5);
    calfMesh.quaternion.setFromUnitVectors(upAxis, calfVec.clone().normalize());
    legGroup.add(calfMesh);

    const kneeCup = createCelMesh(kneeCupGeo, gearPadMat);
    kneeCup.position.set(kneePos.x, kneePos.y + 0.01, kneePos.z + 0.03);
    legGroup.add(kneeCup);

    const shinGuard = createCelMesh(shinGuardGeo, gearMainMat);
    const shinMid = kneePos.clone().lerp(anklePos, 0.52);
    shinGuard.position.copy(shinMid);
    shinGuard.quaternion.setFromUnitVectors(upAxis, calfVec.clone().normalize().negate());
    legGroup.add(shinGuard);

    const cleat = createCelMesh(cleatGeo, cleatMat);
    cleat.position.set(anklePos.x + side * 0.01, 0.044, anklePos.z + 0.065);
    cleat.rotation.y = side * 0.30;
    legGroup.add(cleat);

    const instepGuard = createCelMesh(new THREE.BoxGeometry(0.082, 0.032, 0.095), gearPadMat);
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

  const torsoGeo = createCelTorsoGeometry(0.98);
  torsoGeo.scale(1, 0.91, 1);
  const torsoMesh = createCelMesh(torsoGeo, shirtMat);
  torsoMesh.position.set(0, 0.19, 0);
  spineBone.add(torsoMesh);

  const protectorGroup = new THREE.Group();
  const chestShellGeo = new THREE.CylinderGeometry(0.174, 0.146, 0.38, 24, 1, false, -Math.PI * 0.42, Math.PI * 0.84);
  chestShellGeo.scale(1.12, 1.0, 0.86);
  const chestShell = createCelMesh(chestShellGeo, gearMainMat);
  chestShell.position.set(0, 0.185, 0.014);
  protectorGroup.add(chestShell);

  const topPad = createCelMesh(new THREE.BoxGeometry(0.21, 0.085, 0.032), gearPadMat);
  topPad.position.set(0, 0.295, 0.138);
  protectorGroup.add(topPad);

  for (const rowY of [0.20, 0.11]) {
    for (const colX of [-0.056, 0.056]) {
      const ribPad = createCelMesh(new THREE.BoxGeometry(0.095, 0.076, 0.030), gearPadMat);
      ribPad.position.set(colX, rowY, 0.132 - (0.20 - rowY) * 0.08);
      protectorGroup.add(ribPad);
    }
  }

  for (const s of [-1, 1] as const) {
    const shPad = createCelMesh(new THREE.BoxGeometry(0.082, 0.042, 0.12), gearPadMat);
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

  const neckMesh = createCelMesh(new THREE.CylinderGeometry(0.054, 0.060, 0.075, 18), skinMat);
  neckMesh.position.set(0, -0.01, 0);
  headBone.add(neckMesh);

  const HEAD_R = 0.106;
  const headMesh = createHeadMesh(catcherHead.attach(createCelHeadGeometry(HEAD_R)), catcherHeadMat);
  const ears = createCelMesh(createCelEarsGeometry(HEAD_R), createEarMaterial(skinMat));
  ears.position.set(0, 0.062, 0);
  headBone.add(ears);
  headMesh.position.set(0, 0.062, 0);
  headBone.add(headMesh);

  const helmetGeo = new THREE.SphereGeometry(0.118, 26, 18, 0, Math.PI * 2, 0, Math.PI * 0.64);
  const helmetMesh = createCelMesh(helmetGeo, gearMainMat);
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
  const foreheadPad = createCelMesh(new THREE.BoxGeometry(0.096, 0.026, 0.026), gearPadMat);
  foreheadPad.position.set(0, 0.112, 0.104);
  maskGroup.add(foreheadPad);

  const throatGuard = createCelMesh(new THREE.BoxGeometry(0.056, 0.078, 0.014), gearMainMat);
  throatGuard.position.set(0, -0.048, 0.108);
  throatGuard.rotation.x = 0.16;
  maskGroup.add(throatGuard);

  headBone.add(maskGroup);

  // 6. 右腕（送球腕 -X：ファウルチップ保護のため右太もも〜腰の後ろに自然に添える）
  const cSleeveGeo = createCelTube([[-0.085, 0.066], [0.03, 0.064], [0.1, 0.054]], 22, 6);
  const cForearmGeo = createCelTube([[-0.11, 0.036], [-0.02, 0.041], [0.05, 0.045], [0.11, 0.041]], 22, 6);

  const rShoulderBone = new THREE.Group();
  rShoulderBone.position.set(-0.175, 0.33, 0.01);
  spineBone.add(rShoulderBone);

  const rSleeve = createCelMesh(cSleeveGeo, shirtMat);
  rSleeve.position.set(0, -0.095, 0);
  rShoulderBone.add(rSleeve);

  const rElbowBone = new THREE.Group();
  rElbowBone.position.set(0, -0.20, 0);
  rShoulderBone.add(rElbowBone);
  rElbowBone.add(createCelMesh(new THREE.SphereGeometry(0.042, 14, 12), underMat));

  const rForearm = createCelMesh(cForearmGeo, underMat);
  rForearm.position.set(0, -0.105, 0);
  rElbowBone.add(rForearm);

  const rHand = createCelMesh(createCelFistGeometry(), skinMat);
  rHand.position.set(0, -0.21, 0);
  rElbowBone.add(rHand);

  // 塁審を指すときだけ、握りこぶしの代わりに出す、人さし指を伸ばした手
  const pointer = createCelMesh(createCelPointGeometry().rotateY(Math.PI), skinMat);
  pointer.scale.x = -1;
  pointer.position.copy(rHand.position);
  pointer.visible = false;
  rElbowBone.add(pointer);

  function restRightArm() {
    pointer.visible = false;
    rHand.visible = true;
    rShoulderBone.rotation.set(0.32, 0.15, -0.28);
    rElbowBone.rotation.set(-0.92, 0, 0.45);
  }
  restRightArm();

  // 7. 左腕（捕球ミット腕 +X：肩 ➜ 肘 ➜ 手首 ➜ 立体3Dキャッチャーミットが完全接続！）
  const lShoulderBone = new THREE.Group();
  lShoulderBone.position.set(0.175, 0.33, 0.03);
  spineBone.add(lShoulderBone);

  const lSleeve = createCelMesh(cSleeveGeo, shirtMat);
  lSleeve.position.set(0, -0.095, 0);
  lShoulderBone.add(lSleeve);

  const lElbowBone = new THREE.Group();
  lElbowBone.position.set(0, -0.21, 0);
  lShoulderBone.add(lElbowBone);
  lElbowBone.add(createCelMesh(new THREE.SphereGeometry(0.042, 14, 12), underMat));

  const lForearm = createCelMesh(cForearmGeo, underMat);
  lForearm.position.set(0, -0.11, 0);
  lElbowBone.add(lForearm);

  const lWristBone = new THREE.Group();
  lWristBone.position.set(0, -0.22, 0);
  lElbowBone.add(lWristBone);

  const mitt = createCatcherMitt();
  const mittGroup = mitt.group;
  lWristBone.add(mittGroup);

  const _shWorld = new THREE.Vector3();
  const _targetWorld = new THREE.Vector3();
  const _localShToTarget = new THREE.Vector3();
  const _armDownAxis = new THREE.Vector3(0, -1, 0);
  const _upperDir = new THREE.Vector3();
  const _foreDir = new THREE.Vector3();
  const _mittForward = new THREE.Vector3();

  /** 構える所の左右の位置 */
  const CATCHER_X = 0.05;
  /** 捕った勢いで、ミットが後ろへ押される長さ (m) */
  let kickM = 0;
  function applyCatcherTarget(worldPlateX: number, worldPlateY: number, blend: number) {
    const tx = 0.0 + (worldPlateX - 0.0) * blend;
    const ty = 0.68 + (Math.max(0.13, Math.min(1.4, worldPlateY)) - 0.68) * blend;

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

    // 腕だけで届かない球は、体ごと寄せて捕る
    g.position.x = CATCHER_X;
    g.updateMatrixWorld(true);
    lShoulderBone.getWorldPosition(_shWorld);
    const [reachY, reachZ] = [ty - _shWorld.y, 0.86 - _shWorld.z];
    const side = Math.sqrt(Math.max(0.004, 0.4 ** 2 - reachY * reachY - reachZ * reachZ));
    const over = tx - _shWorld.x;
    g.position.x += over - Math.max(-side, Math.min(side, over));
    // 高い球は伸び上がり、低い球は前へ沈む
    spineBone.position.y += Math.max(-0.1, Math.min(0.3, (Math.abs(reachY) - 0.3) * Math.sign(reachY))) * (Math.abs(reachY) > 0.3 ? 1 : 0);
    pelvisBone.position.y = spineBone.position.y - 0.03;
    g.updateMatrixWorld(true);

    _targetWorld.set(tx, ty - kickM * 0.25, 0.86 + kickM);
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

  const _pointQ = new THREE.Quaternion();
  const _pointDir = new THREE.Vector3();
  const _straight = new THREE.Quaternion();

  g.userData = {
    head: headBone,
    setTarget: (worldPlateX: number, worldPlateY: number, blend = 1.0) => {
      applyCatcherTarget(worldPlateX, worldPlateY, Math.max(0, Math.min(1, blend)));
    },
    resetTarget: () => {
      kickM = 0;
      restRightArm();
      mitt.setClosed(0);
      applyCatcherTarget(0.0, 0.68, 0.0);
    },
    /** 捕ってからの秒（0 が捕った瞬間）に合わせてミットを閉じ、球の収まる所を ball に入れる */
    catchBall: (worldPlateX: number, worldPlateY: number, sec: number, ball: THREE.Vector3) => {
      // ミットは勢いで後ろへ押され、すぐ元の位置で止まる
      kickM = 0.075 * Math.min(1, sec / 0.035) * Math.exp(-Math.max(0, sec - 0.035) * 11);
      mitt.setClosed(1 - (1 - Math.min(1, sec / 0.07)) ** 2);
      applyCatcherTarget(worldPlateX, worldPlateY, 1);
      g.updateMatrixWorld(true);
      return mitt.seat(ball);
    },
    /** 塁審に確かめる。体と顔を spot（ワールド座標）へ向け、右手で指す。w は 0〜1 で、catchBall のあとに続けて呼ぶ */
    pointAt: (spot: { x: number; z: number }, w: number, ball: THREE.Vector3) => {
      if (w <= 0) return restRightArm();
      const u = Math.min(1, w);
      restRightArm();
      _pointDir.set(spot.x, 1.7, spot.z);
      g.worldToLocal(_pointDir);
      const yaw = Math.atan2(_pointDir.x, _pointDir.z);
      // 左を指すときは、右腕が顔の前をふさがないように、体を大きく回す
      spineBone.rotation.y += (yaw * (yaw > 0 ? 0.95 : 0.55) - spineBone.rotation.y) * u;
      spineBone.rotation.x += (0.1 - spineBone.rotation.x) * u;
      spineBone.position.y += 0.05 * u;
      headBone.rotation.y += (yaw * (yaw > 0 ? 0.1 : 0.42) - headBone.rotation.y) * u;
      headBone.rotation.x += (-0.1 - headBone.rotation.x) * u;
      g.updateMatrixWorld(true);
      _pointDir.set(spot.x, 1.7, spot.z);
      spineBone.worldToLocal(_pointDir).sub(rShoulderBone.position).normalize();
      rShoulderBone.quaternion.slerp(_pointQ.setFromUnitVectors(_armDownAxis, _pointDir), u);
      rElbowBone.quaternion.slerp(_straight, u);
      pointer.visible = u > 0.5;
      rHand.visible = !pointer.visible;
      g.updateMatrixWorld(true);
      return mitt.seat(ball);
    },
    setUniform: (opts: Partial<PlayerStyleOptions>) => {
      if ('face' in opts) catcherHead.set(opts.face);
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
  const ctx = canvas.getContext('2d', CPU_CANVAS)!;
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

