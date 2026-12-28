/** 走塁フォームの編集画面の中身（開発サーバーの /runner-form-editor.html）。関節をつかむか、つまみを動かして直す */
import * as THREE from 'three';
import { create3DBatterRig, type BodyPose } from '../render/batterRig';
import { gaitPose, gaitShape } from '../render/gait';
import {
  airborneWeight, canPlaceRunnerFrame, cleanRunnerEdits, getRunnerEdits, RUNNER_EDIT_FRAMES, RUNNER_FORM_NAMES, RUNNER_FORMS, RUNNER_JOINT_IDS,
  RUNNER_JOINT_SIZE, sampleRunnerEdit, saveRunnerEdits, setRunnerEdits, type RunnerEditValues, type RunnerFormId, type RunnerJointId,
} from '../render/runnerFormEdit';
import { NECK_TILT_MAX } from '../render/neckTilt';
import type { FormEditorSpec, Slider } from './formEditor';
import { solveDrag } from './solveDrag';

const FRAME_NAMES: Record<RunnerFormId, string[]> = {
  RUN: ['左足の着地', '左足で支える', '左足で蹴る', '両足が浮く', '右足を下ろす'],
  SLIDE: ['滑り始め', '腰を落とす', '尻が着く', '滑る', '塁に近づく', '塁に届く'],
  LEAD: ['構え'], TAG_UP: ['構え'], STAND: ['立ち姿'],
};
/** 再生1回の長さ。走るは全力疾走（8m/s）の1周期、滑り込みは試合と同じ時間 */
const TOTAL_MS: Record<RunnerFormId, number> = {
  RUN: ((Math.PI * 2) / gaitShape(8).omega) * 1000, SLIDE: 620, LEAD: 1000, TAG_UP: 1000, STAND: 1000,
};

const hand: Slider[] = [['外へ', 0, 1, 60, 'cm'], ['上へ', 1, 1, 60, 'cm'], ['前へ', 2, 1, 60, 'cm']];
const ankle: Slider[] = [...hand, ['つま先を外へ', 3, 1, 90, '°'], ['かかとを上げる', 4, 1, 80, '°']];
const HAND = { name: '手', hint: 'つかんで動かすと、肩とひじが合わせて曲がります。', sliders: hand };
const ELBOW = { name: 'ひじ', hint: 'つかんで動かすと、手を残してひじの向きだけ変わります。', sliders: [['ひじを外へ張る', 0, 1, 120, '°']] as Slider[] };
const KNEE = { name: 'ひざ', hint: 'つかんで動かすと、足を残してひざの向きだけ変わります。', sliders: [['ひざを外へ開く', 0, 1, 90, '°']] as Slider[] };
const ANKLE = { name: '足首', hint: 'つかんで動かすと、ももとひざが合わせて曲がります。', sliders: ankle };
const JOINTS: Record<RunnerJointId, { name: string; hint: string; sliders: Slider[] }> = {
  neckBase: { name: '首の角度', hint: 'つかんで動かすと、首の付け根から傾いて、頭の位置が動きます。顔を向ける先は変わりません。', sliders: [['前へ倒す', 0, 1, 50, '°'], ['左へ傾ける', 1, 1, 50, '°'], ['上へ伸ばす', 2, 1, 5, 'cm']] },
  neck: { name: '顔の向き', hint: '顔の先をつかんで動かすと、顔の向きが変わります。', sliders: [['左を向く', 0, 1, 90, '°'], ['下を向く', 1, 1, 60, '°']] },
  torso: { name: '肩・上体', hint: 'つかんで動かすと、腰から上が傾きます。', sliders: [['左へ回す', 0, 1, 90, '°'], ['右へ傾ける', 1, 1, 60, '°'], ['前へ倒す', 2, 1, 60, '°']] },
  waist: { name: '腰', hint: 'つかんで動かすと、腰の位置が動きます。足は同じ場所に残ります。', sliders: [['左へ', 0, 1, 60, 'cm'], ['上へ', 1, 1, 60, 'cm'], ['前へ', 2, 1, 60, 'cm']] },
  rightHand: HAND, leftHand: HAND, rightElbow: ELBOW, leftElbow: ELBOW, rightKnee: KNEE, leftKnee: KNEE, rightAnkle: ANKLE, leftAnkle: ANKLE,
};
/** つかんで動かしたときに変わる値の番号 */
const DRAG: Record<RunnerJointId, number[]> = {
  neckBase: [0, 1], neck: [0, 1], torso: [1, 2], waist: [0, 1, 2], rightHand: [0, 1, 2], leftHand: [0, 1, 2], rightElbow: [0], leftElbow: [0], rightKnee: [0], leftKnee: [0],
  rightAnkle: [0, 1, 2], leftAnkle: [0, 1, 2],
};
const POINT = {
  waist: 'pelvis', rightHand: 'rWr', leftHand: 'lWr', rightElbow: 'rEl', leftElbow: 'lEl', rightKnee: 'rKnee', leftKnee: 'lKnee', rightAnkle: 'rAnkle', leftAnkle: 'lAnkle',
} as const;
const BONES: Partial<Record<RunnerJointId, (keyof BodyPose['pos'])[]>> = {
  rightElbow: ['rSh', 'rEl', 'rWr'], leftElbow: ['lSh', 'lEl', 'lWr'], rightKnee: ['rHip', 'rKnee', 'rAnkle'], leftKnee: ['lHip', 'lKnee', 'lAnkle'],
};

/** つかむ点の位置（体の座標） */
export function runnerHandle(pose: BodyPose, id: RunnerJointId): THREE.Vector3 {
  const v = (k: keyof BodyPose['pos']) => new THREE.Vector3(...pose.pos[k]);
  if (id === 'neck') return v('head').add(new THREE.Vector3(0, 0.12, 0.16).applyQuaternion(pose.rot.head));
  if (id === 'neckBase') return v('head');
  if (id === 'torso') return v('rSh').add(v('lSh')).multiplyScalar(0.5);
  return v(POINT[id]);
}

/** つかむ点が target へ来る値を求める */
export function dragRunner(
  poseOf: (v: RunnerEditValues) => BodyPose, base: RunnerEditValues, id: RunnerJointId, target: THREE.Vector3,
): Partial<RunnerEditValues> {
  const at = (v: number[]) => runnerHandle(poseOf({ ...base, [id]: v }), id);
  return { [id]: solveDrag(at, base[id], DRAG[id], target, id === 'neckBase' ? NECK_TILT_MAX : 120) };
}

export function runnerFormSpec(): FormEditorSpec<RunnerFormId, RunnerJointId> {
  const rig = create3DBatterRig({ capColor: 0x1e3a8a, shirtColor: 0xf8fafc, pantsColor: 0xf8fafc, undershirtColor: 0x1e3a8a, accentColor: 0x1e3a8a, jerseyNumber: 8 });
  rig.setBatVisible(false);
  rig.group.position.set(0, 0, 0);
  let form: RunnerFormId = 'RUN';
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.05, 0.38), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  const placeBase = () => {
    base.visible = form === 'TAG_UP' || form === 'STAND';
    base.position.set(0, -0.01, form === 'TAG_UP' ? -0.4 : 0);
  };
  placeBase();
  const footWeight = (t: number, id: RunnerJointId) => {
    const step = gaitPose({ legM: 0.86, ankleM: 0.055 }, 8, 0, 1, t);
    return airborneWeight(id === 'rightAnkle' ? step.neg.air : step.pos.air);
  };

  return {
    title: '走塁フォームの編集',
    fileName: 'runnerFormEdits.json',
    checkKind: 'running',
    handsLabel: ['', '', ''],
    forms: RUNNER_FORMS.map((f) => [f, RUNNER_FORM_NAMES[f]]),
    // コマの数と長さは、選んでいる姿勢で変わる
    get frames(): [number, string][] { return RUNNER_EDIT_FRAMES[form].map((t, i) => [t, FRAME_NAMES[form][i]]); },
    get totalMs() { return TOTAL_MS[form]; },
    canAdd: (t) => canPlaceRunnerFrame(form, t) && RUNNER_EDIT_FRAMES[form].length > 1,
    start: { t: 0, joint: 'rightHand' },
    toMs: (t) => t * TOTAL_MS[form],
    fromMs: (ms) => Math.min(1, ms / TOTAL_MS[form]),
    snap: (t) => (RUNNER_EDIT_FRAMES[form].length > 1 ? Math.round(t * 1000) / 1000 : 0),
    jointIds: RUNNER_JOINT_IDS,
    jointSize: RUNNER_JOINT_SIZE,
    joints: JOINTS,
    sideName: (id) => (id.startsWith('right') ? '右' : id.startsWith('left') ? '左' : ''),
    pick: [['neckBase', 'neck', 'torso', 'waist'], ['rightHand', 'rightElbow', 'rightKnee', 'rightAnkle'], ['leftHand', 'leftElbow', 'leftKnee', 'leftAnkle']],
    getEdits: getRunnerEdits,
    setEdits: setRunnerEdits,
    save: saveRunnerEdits,
    clean: cleanRunnerEdits,
    sampleEdit: sampleRunnerEdit,
    group: rig.group,
    scenery: [base],
    center: new THREE.Vector3(0, 0.9, 0),
    thumbCenter: () => new THREE.Vector3(0, 0.95, 0),
    views: [
      ['右から', () => [-1, 0.06, 0]], ['左から', () => [1, 0.06, 0]], ['正面', () => [0, 0.06, 1]], ['後ろ', () => [0, 0.12, -1]],
      ['ななめ前', () => [0.7, 0.25, 0.8]], ['真上', () => [0.0001, 1, -0.02]],
    ],
    distance: () => 5.2,
    setForm: (f) => { form = f; placeBase(); },
    setHands: () => {},
    setPhase: (t) => rig.showRunnerForm(form, t),
    dispose: () => rig.dispose(),
    jointWorld: (f, _h, t, v, id) => rig.group.localToWorld(runnerHandle(rig.runnerFormPose(f, t, v), id)),
    beginDrag: (f, _h, t, start, id) => (to) => {
      // 着いている足は、滑って見えないように動かさない
      if (f === 'RUN' && id.endsWith('Ankle') && footWeight(t, id) < 0.05) return {};
      return dragRunner((v) => rig.runnerFormPose(f, t, v), start, id, rig.group.worldToLocal(to.clone()));
    },
    bend: (f, t, v, id) => {
      const bone = BONES[id];
      if (!bone) return undefined;
      const { pos } = rig.runnerFormPose(f, t, v);
      const [a, b, c] = bone.map((k) => new THREE.Vector3(...pos[k]));
      return 180 - (a.sub(b).angleTo(c.sub(b)) * 180) / Math.PI;
    },
    warnings: (f, _h, t, v) => {
      const stretched: string[] = [];
      rig.runnerFormPose(f, t, v, { stretched });
      const out = stretched.map((n) => ({ text: `${n}が伸びきって、届いていません。` }));
      if (f === 'RUN') {
        for (const [id, name] of [['rightAnkle', '右足'], ['leftAnkle', '左足']] as const) {
          if (v[id].some((n) => n !== 0) && footWeight(t, id) < 0.05) out.push({ text: `${name}は地面に着いているコマなので、足首の直しは効きません。` });
        }
      }
      return out;
    },
  };
}
