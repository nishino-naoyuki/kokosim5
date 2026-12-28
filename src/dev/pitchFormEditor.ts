/**
 * 投球フォームの編集画面の中身。コマを選び、関節をつかむか、つまみを動かして直す。
 * 引数なしなら型ごとの直し（開発サーバーの /pitch-form-editor.html）、選手を渡すとその選手だけの直し（ゲームの中）。
 */
import * as THREE from 'three';
import { create3DPitcherRig, type PitchingFormType, type PlayerStyleOptions } from '../render/matchPlayers';
import {
  cleanFormEdits, editAngles, getFormEdits, JOINT_IDS, JOINT_SIZE, PITCHING_FORMS,
  saveFormEdits, setFormEdits, type FormEdits, type FormFrame, type JointId, type JointValues,
} from '../render/pitchFormEdit';
import { PITCH_FRAME_PHASES, PITCH_TOTAL_MS, pitcherMsAtPhase, pitcherPhaseAtMs, samplePitchEdit, samplePitcherPose } from '../render/pitcherMotion';
import { PITCHING_FORM_NAMES as FORM_NAMES } from '../render/playerForms';
import type { FormEditorSpec, Hands, Slider, Values } from './formEditor';
import { dragJoint, skeletonOf } from './pitchFormDrag';

const FRAME_NAMES: Record<number, string> = {
  0: 'セット', 0.08: '動き出し', 0.16: '足を上げる', 0.24: '足上げの頂点', 0.32: '足を下ろす', 0.38: '踏み出し始め', 0.45: '踏み出し',
  0.52: '着地', 0.58: '胸を張る', 0.63: '腕のしなり', 0.68: 'リリース', 0.74: '振り抜き', 0.8: '腕が下りる', 0.88: 'フォロースルー',
  0.945: '立ち直り', 1: '投げ終わり',
};

const bodySliders = (front: string): Slider[] => [
  [front, 0, 1, 90, '°'], ['投げる側へ向く', 1, 1, 90, '°'], ['グラブ側へ傾ける', 2, 1, 90, '°'],
];
const armSliders = (out: 1 | -1): Slider[] => [
  ['腕を前へ振る', 0, -1, 180, '°'], ['腕を横へ開く', 2, out, 180, '°'], ['腕をひねる', 1, 1, 180, '°'],
];
const wristSliders = (out: 1 | -1): Slider[] => [
  ['手を前へ曲げる', 0, -1, 90, '°'], ['手を外へ曲げる', 2, out, 90, '°'], ['手をひねる', 1, 1, 180, '°'],
];
const kneeSliders = (out: 1 | -1): Slider[] => [
  ['ひざを曲げる', 3, 1, 150, '°'], ['ももを上げる', 0, -1, 120, '°'], ['ももを外へ開く', 2, out, 90, '°'], ['ももを外へひねる', 1, out, 90, '°'],
];
const ankleSliders = (out: 1 | -1): Slider[] => [
  ['つま先を下げる', 0, 1, 90, '°'], ['つま先を外へ向ける', 1, out, 90, '°'], ['足の裏を傾ける', 2, 1, 90, '°'],
];
const ARM_HINT = 'つかんで動かすと、肩とひじが合わせて曲がります。';
const JOINTS: Record<JointId, { name: string; hint: string; sliders: Slider[] }> = {
  neckBase: { name: '首の角度', hint: 'つかんで動かすと、首の付け根から傾いて、頭の位置が動きます。顔を向ける先は変わりません。', sliders: [['前へ倒す', 0, 1, 50, '°'], ['投げる側へ傾ける', 1, 1, 50, '°'], ['上へ伸ばす', 2, 1, 5, 'cm']] },
  neck: { name: '顔の向き', hint: 'つかんで動かすと、顔の向きが変わります。首が回らない向きや、投げるときに捕手から大きく目を離す向きには、途中で止まります。', sliders: bodySliders('うつむく') },
  torso: { name: '上体', hint: 'つかんで動かすと、腰から上が傾きます。', sliders: bodySliders('前へ倒す') },
  waist: {
    name: '腰', hint: 'つかんで動かすと、腰の位置が動きます。足は同じ場所に残ります。',
    sliders: [...bodySliders('前へ倒す'), ['上下', 4, 1, 60, 'cm'], ['前（本塁側）へ', 5, 1, 60, 'cm'], ['投げる側へ', 3, 1, 60, 'cm']],
  },
  ballShoulder: { name: '肩', hint: '肩をつかんで動かすと、上体ごと傾きます。腕の向きは下のつまみで直します。', sliders: armSliders(1) },
  ballElbow: { name: 'ひじ', hint: 'つかんで動かすと、腕が肩から動きます。', sliders: [['ひじを曲げる', 0, 1, 150, '°']] },
  ballWrist: { name: '手首', hint: ARM_HINT, sliders: wristSliders(1) },
  gloveShoulder: { name: '肩', hint: '肩をつかんで動かすと、上体ごと傾きます。腕の向きは下のつまみで直します。', sliders: armSliders(-1) },
  gloveElbow: { name: 'ひじ', hint: 'つかんで動かすと、腕が肩から動きます。', sliders: [['ひじを曲げる', 0, 1, 150, '°']] },
  gloveWrist: { name: '手首', hint: ARM_HINT, sliders: wristSliders(-1) },
  pivotKnee: { name: 'ひざ', hint: '足が地面にあるときは、足を残してひざだけ動きます。', sliders: kneeSliders(1) },
  pivotAnkle: { name: '足首', hint: 'つかんで動かすと、ももとひざが合わせて曲がります。', sliders: ankleSliders(1) },
  strideKnee: { name: 'ひざ', hint: '足が地面にあるときは、足を残してひざだけ動きます。', sliders: kneeSliders(-1) },
  strideAnkle: { name: '足首', hint: 'つかんで動かすと、ももとひざが合わせて曲がります。', sliders: ankleSliders(-1) },
};
const sideName = (id: JointId, throws: Hands): string => {
  const right = throws === 'R';
  if (id.startsWith('ball')) return `投げる腕（${right ? '右' : '左'}）`;
  if (id.startsWith('glove')) return `グラブの腕（${right ? '左' : '右'}）`;
  if (id.startsWith('pivot')) return `軸足（${right ? '右' : '左'}）`;
  if (id.startsWith('stride')) return `踏み出す足（${right ? '左' : '右'}）`;
  return '';
};

const PLAIN: PlayerStyleOptions = { capColor: 0x1e3a8a, shirtColor: 0xf8fafc, pantsColor: 0xf8fafc, undershirtColor: 0x1e3a8a, accentColor: 0x1e3a8a };
const NO_EDIT: FormFrame[] = [];

/** 選手 1 人の編集。style はユニフォームと顔、edits はその選手の今の直し */
export interface PitchPlayer { style: PlayerStyleOptions; edits: FormEdits }

export function pitchFormSpec(player?: PitchPlayer): FormEditorSpec<PitchingFormType, JointId> {
  const rig = create3DPitcherRig(player?.style ?? PLAIN);
  const bones = rig.rigBones!;
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.61, 0.01, 0.15), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  plate.position.set(0, 0, 0.02);

  function tiltHead(form: PitchingFormType, t: number, base: Record<JointId, number[]>, headQ: THREE.Quaternion, from: THREE.Vector3, to: THREE.Vector3): JointValues {
    const { chestQ } = skeletonOf(samplePitcherPose(form, t, {}, base));
    const pivot = bones.rigRoot.worldToLocal(bones.headBone.getWorldPosition(new THREE.Vector3()));
    const inv = chestQ.clone().invert();
    const a = from.clone().sub(pivot).applyQuaternion(inv).normalize();
    // 頭の中心は首のすぐ上なので、そのままでは少しの動きで倒れすぎる。動きを 4 割に抑える
    const b = from.clone().lerp(to, 0.4).sub(pivot).applyQuaternion(inv).normalize();
    const want = new THREE.Quaternion().setFromUnitVectors(a, b).multiply(headQ);
    const plain = (bones.headBone.userData.gazeQ as THREE.Quaternion).clone();
    return { neck: editAngles(plain.invert().multiply(want)).map((v) => Math.round(v * 100) / 100) };
  }

  // 選手の編集では、ほかの選手に効く「型ごとの直し」には触らず、この 3D の選手だけに直しを着せる
  let form: PitchingFormType = PITCHING_FORMS[0];
  let edits: FormEdits = player?.edits ?? {};
  const own = (f: PitchingFormType) => (player ? edits[f] ?? NO_EDIT : undefined);

  return {
    title: '投球フォームの編集',
    fileName: 'pitchFormEdits.json',
    checkKind: 'pitching',
    handsLabel: ['投げる手', '右投げ', '左投げ'],
    forms: PITCHING_FORMS.map((f) => [f, FORM_NAMES[f]]),
    frames: PITCH_FRAME_PHASES.map((t) => [t, FRAME_NAMES[t]]),
    start: { t: 0.24, joint: 'ballElbow' },
    toMs: pitcherMsAtPhase,
    fromMs: pitcherPhaseAtMs,
    totalMs: PITCH_TOTAL_MS,
    snap: (t) => Math.round(t * 1000) / 1000,
    jointIds: JOINT_IDS,
    jointSize: JOINT_SIZE,
    joints: JOINTS,
    sideName,
    pick: [
      ['neckBase', 'neck', 'torso', 'waist'], ['ballShoulder', 'ballElbow', 'ballWrist'], ['gloveShoulder', 'gloveElbow', 'gloveWrist'],
      ['pivotKnee', 'pivotAnkle'], ['strideKnee', 'strideAnkle'],
    ],
    getEdits: () => player?.edits ?? getFormEdits(),
    setEdits: (e) => {
      edits = e;
      if (player) rig.setFormEdit(form, own(form));
      else setFormEdits(e);
    },
    save: saveFormEdits,
    clean: cleanFormEdits,
    sampleEdit: (f, t) => samplePitchEdit(f, t, own(f)),
    group: rig.group,
    scenery: [plate],
    center: new THREE.Vector3(0, 0.95, 0.62),
    // 踏み出して前へ出ても、体がコマの中央に来るようにする
    thumbCenter: () => new THREE.Vector3(0, 0.95, bones.pelvisBone.position.z + 0.08),
    views: [
      ['投げる腕の側', (h) => [h === 'R' ? -1 : 1, 0.06, 0]], ['グラブの側', (h) => [h === 'R' ? 1 : -1, 0.06, 0]],
      ['正面（本塁から）', () => [0, 0.06, 1]], ['後ろ', () => [0, 0.12, -1]], ['ななめ前', (h) => [h === 'R' ? -0.7 : 0.7, 0.25, 0.8]],
      ['真上', () => [0.0001, 1, -0.02]],
    ],
    // 前後から見るときは、踏み出した足が画面の下へはみ出さないよう引く
    distance: (d) => (Math.abs(d.z) > 0.5 ? 6 : 5),
    setForm: (f) => {
      form = f;
      rig.setFormEdit(f, own(f));
    },
    setHands: (h) => rig.setThrows(h),
    setPhase: (t) => rig.setPhase(t),
    dispose: () => rig.dispose(),
    jointWorld: (form, _hands, t, values, id) => (id === 'neck'
      ? bones.headBone.localToWorld(new THREE.Vector3(0, 0.1, 0))
      : bones.rigRoot.localToWorld(skeletonOf(samplePitcherPose(form, t, {}, values)).points[id])),
    beginDrag: (form, _hands, t, base, id, from) => {
      const start = bones.rigRoot.worldToLocal(from);
      const pose = samplePitcherPose(form, t, {}, base);
      const glove = skeletonOf(pose);
      const headQ = bones.headBone.quaternion.clone();
      return (to) => {
        const target = bones.rigRoot.worldToLocal(to);
        const change: Values<JointId> = id === 'neck' ? tiltHead(form, t, base, headQ, start, target) : dragJoint(form, t, base, id, target);
        if (pose.together <= 0.5 || id !== 'gloveWrist') return change;
        // 両手が合わさっているコマでは、球を持つ手もいっしょに動かす
        const d = target.clone().sub(start);
        return { ...change, ...dragJoint(form, t, { ...base, ...change }, 'ballWrist', glove.points.ballWrist.clone().add(d)) };
      };
    },
    bend: (form, t, values, id) => {
      if (id !== 'ballElbow' && id !== 'gloveElbow' && id !== 'pivotKnee' && id !== 'strideKnee') return undefined;
      return Math.abs((samplePitcherPose(form, t, {}, values)[id] * 180) / Math.PI);
    },
    warnings: (form, throws, t, now) => {
      const { soles, points } = skeletonOf(samplePitcherPose(form, t, {}, now));
      const { soles: plain } = skeletonOf(samplePitcherPose(form, t, {}, null));
      return (['pivot', 'stride'] as const).filter((side) => soles[side] <= -0.015 && soles[side] <= plain[side] - 0.01).map((side) => {
        const id = `${side}Ankle` as const;
        const up = points[id].clone().add(new THREE.Vector3(0, -soles[side], 0));
        return { text: `${sideName(id, throws)}が地面に${Math.round(-soles[side] * 100)}cmめり込んでいます。`, fix: dragJoint(form, t, now, id, up) };
      });
    },
  };
}
