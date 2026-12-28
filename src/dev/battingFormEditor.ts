/**
 * 打撃フォームの編集画面の中身。コマを選び、関節をつかむか、つまみを動かして直す。
 * 引数なしなら型ごとの直し（開発サーバーの /batting-form-editor.html）、選手を渡すとその選手だけの直し（ゲームの中）。
 */
import * as THREE from 'three';
import { BATTING_FORM_NAMES, BATTING_FORMS, isSpecialBattingForm, type BattingFormId } from '../core/battingForm';
import {
  BATTING_EDIT_FRAMES, BATTING_JOINT_IDS, BATTING_JOINT_SIZE, cleanBattingEdits, getBattingEdits, sampleBattingEdit, saveBattingEdits,
  setBattingEdits, type BattingEdits, type BattingFormFrame, type BattingJointId,
} from '../render/battingFormEdit';
import { solveBattingFrame, type BattingJoint } from '../render/battingMotion';
import { create3DBatterRig, type PlayerStyleOptions } from '../render/matchPlayers';
import { battingHandles, dragBatting } from './battingFormDrag';
import type { FormEditorSpec, Hands, Slider } from './formEditor';

const FRAME_NAMES: Record<number, string> = {
  0: '構え', 7: '動き出し', 14: '軸足へ荷重', 21: '足を上げ始め', 28: '足上げ', 35: '足上げの終わり', 41: '踏み出し始め', 46: '踏み出し',
  52: '前足着地', 60: '腰が回る', 68: '振り出し', 74: '手が前へ', 80: '打つ瞬間', 83: '腕を伸ばす', 87: '振り抜き', 91: '巻き込み', 95: '振り終わり',
};
/** 試合での、コマと時刻（ms）の対応のめやす */
const TIME: [number, number][] = [[0, 0], [41, 1150], [51.3, 1420], [60, 1560], [79.5, 1860], [95, 2240]];
const along = (x: number, from: 0 | 1): number => {
  const i = Math.max(1, TIME.findIndex((k) => x <= k[from]));
  const [a, b] = [TIME[i - 1], TIME[i]];
  const to = from === 0 ? 1 : 0;
  return a[to] + ((x - a[from]) / (b[from] - a[from])) * (b[to] - a[to]);
};

const elbow = (out: 1 | -1): Slider[] => [['ひじを上げる', 0, out, 120, '°']];
const knee = (out: 1 | -1): Slider[] => [['ひざを外へ開く', 0, out, 90, '°']];
const ankle: Slider[] = [
  ['投手側へ', 0, 1, 60, 'cm'], ['上へ', 1, 1, 60, 'cm'], ['ベース側へ', 2, 1, 60, 'cm'], ['つま先を投手へ', 3, 1, 90, '°'], ['かかとを上げる', 4, 1, 80, '°'],
];
const JOINTS = {
  neckBase: { name: '首の角度', hint: 'つかんで動かすと、首の付け根から傾いて、頭の位置が動きます。顔を向ける先は変わりません。', sliders: [['投手側へ傾ける', 1, 1, 50, '°'], ['ベース側へ倒す', 0, 1, 50, '°'], ['上へ伸ばす', 2, 1, 5, 'cm']] },
  neck: { name: '顔の向き', hint: '顔の先をつかんで動かすと、顔の向きが変わります。', sliders: [['投手へ向く', 0, 1, 90, '°'], ['下を向く', 1, 1, 60, '°']] },
  torso: {
    name: '肩・上体', hint: 'つかんで動かすと、腰から上が傾きます。',
    sliders: [['投手へ回す', 0, 1, 120, '°'], ['投手側へ傾ける', 1, 1, 60, '°'], ['ベース側へかがむ', 2, 1, 60, '°']],
  },
  waist: {
    name: '腰', hint: 'つかんで動かすと、腰の位置が動きます。足は同じ場所に残ります。',
    sliders: [['投手側へ', 0, 1, 60, 'cm'], ['上へ', 1, 1, 60, 'cm'], ['ベース側へ', 2, 1, 60, 'cm'], ['投手へ回す', 3, 1, 120, '°']],
  },
  hands: {
    name: '両手', hint: 'つかんで動かすと、肩とひじが合わせて曲がります。両手は同じバットを握ったまま動きます。',
    sliders: [['投手側へ', 0, 1, 60, 'cm'], ['上へ', 1, 1, 60, 'cm'], ['体から離す', 2, 1, 60, 'cm']],
  },
  bat: { name: 'バット（手首）', hint: '先をつかんで動かすと、手首が返ってバットの向きが変わります。', sliders: [['振り出す向きへ', 0, 1, 180, '°'], ['先を上げる', 1, 1, 90, '°']] },
  frontElbow: { name: 'ひじ', hint: 'つかんで動かすと、手を残してひじの向きだけ変わります。', sliders: elbow(-1) },
  rearElbow: { name: 'ひじ', hint: 'つかんで動かすと、手を残してひじの向きだけ変わります。', sliders: elbow(1) },
  frontKnee: { name: 'ひざ', hint: 'つかんで動かすと、足を残してひざの向きだけ変わります。', sliders: knee(1) },
  rearKnee: { name: 'ひざ', hint: 'つかんで動かすと、足を残してひざの向きだけ変わります。', sliders: knee(-1) },
  frontAnkle: { name: '足首', hint: 'つかんで動かすと、ももとひざが合わせて曲がります。', sliders: ankle },
  rearAnkle: { name: '足首', hint: 'つかんで動かすと、ももとひざが合わせて曲がります。', sliders: ankle },
} satisfies Record<BattingJointId, { name: string; hint: string; sliders: Slider[] }>;

const sideName = (id: BattingJointId, bats: Hands): string => {
  const front = id.startsWith('front');
  if (!front && !id.startsWith('rear')) return '';
  const hand = (bats === 'R') === front ? '左' : '右';
  return `${front ? '投手側の' : '捕手側の'}${id.endsWith('Elbow') ? '腕' : '足'}（${hand}）`;
};

const PLAIN: PlayerStyleOptions = { capColor: 0x1e3a8a, shirtColor: 0xf8fafc, pantsColor: 0xf8fafc, undershirtColor: 0x1e3a8a, accentColor: 0x1e3a8a };
const NO_EDIT: BattingFormFrame[] = [];
const side = (h: Hands) => (h === 'R' ? 1 : -1);
const BONES: Partial<Record<BattingJointId, [BattingJoint, BattingJoint, BattingJoint]>> = {
  frontElbow: ['shoulder_L', 'elbow_L', 'wrist_L'], rearElbow: ['shoulder_R', 'elbow_R', 'wrist_R'],
  frontKnee: ['hip_L', 'knee_L', 'ankle_L'], rearKnee: ['hip_R', 'knee_R', 'ankle_R'],
};

/** 選手 1 人の編集。style はユニフォームと顔、edits はその選手の今の直し、forms は選べる型 */
export interface BattingPlayer { style: PlayerStyleOptions; edits: BattingEdits; forms: BattingFormId[] }

export function battingFormSpec(player?: BattingPlayer): FormEditorSpec<BattingFormId, BattingJointId> {
  const rig = create3DBatterRig(player?.style ?? PLAIN);
  rig.setFollowsBall(false);
  const BASE_Y = rig.group.position.y;
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.01, 0.43), new THREE.MeshBasicMaterial({ color: '#ffffff' }));

  /** 右打者のローカル系 ⇔ 画面。左打者は左右が逆になる */
  const flip = (p: THREE.Vector3, bats: Hands, dy: number) => p.set(bats === 'L' ? -p.x : p.x, p.y + dy, p.z);
  const toWorld = (p: THREE.Vector3, bats: Hands) => flip(p, bats, BASE_Y);
  const toLocal = (p: THREE.Vector3, bats: Hands) => flip(p.clone(), bats, -BASE_Y);

  // 選手の編集では、ほかの選手に効く「型ごとの直し」には触らず、この 3D の選手だけに直しを着せる
  let form: BattingFormId = BATTING_FORMS[0];
  let edits: BattingEdits = player?.edits ?? {};
  const own = (f: BattingFormId) => (player ? edits[f] ?? NO_EDIT : undefined);

  return {
    title: '打撃フォームの編集',
    fileName: 'battingFormEdits.json',
    checkKind: 'batting',
    handsLabel: ['打席', '右打ち', '左打ち'],
    forms: (player?.forms ?? BATTING_FORMS).map((f) => [f, `${isSpecialBattingForm(f) ? '特殊：' : ''}${BATTING_FORM_NAMES[f]}`]),
    frames: BATTING_EDIT_FRAMES.map((t) => [t, FRAME_NAMES[t]]),
    start: { t: 28, joint: 'hands' },
    toMs: (t) => along(t, 0),
    fromMs: (ms) => along(ms, 1),
    totalMs: 2240,
    snap: Math.round,
    jointIds: BATTING_JOINT_IDS,
    jointSize: BATTING_JOINT_SIZE,
    joints: JOINTS,
    sideName,
    pick: [['neckBase', 'neck', 'torso', 'waist', 'hands', 'bat'], ['frontElbow'], ['rearElbow'], ['frontKnee', 'frontAnkle'], ['rearKnee', 'rearAnkle']],
    getEdits: () => player?.edits ?? getBattingEdits(),
    setEdits: (e) => {
      edits = e;
      if (player) rig.setFormEdit(form, own(form));
      else setBattingEdits(e);
    },
    save: saveBattingEdits,
    clean: cleanBattingEdits,
    sampleEdit: (f, t) => sampleBattingEdit(f, t, own(f)),
    group: rig.group,
    scenery: [plate],
    center: new THREE.Vector3(0, 0.95, 0),
    thumbCenter: () => new THREE.Vector3(0, 1.02, 0),
    views: [
      ['ベース側', () => [0, 0.06, 1]], ['投手から', (h) => [side(h), 0.06, 0]], ['捕手側', (h) => [-side(h), 0.06, 0]], ['背中側', () => [0, 0.08, -1]],
      ['ななめ前', (h) => [side(h) * 0.7, 0.25, 0.8]], ['真上', () => [0.0001, 1, 0.02]],
    ],
    distance: () => 5.4,
    setForm: (f) => {
      form = f;
      rig.setFormEdit(f, own(f));
    },
    setHands: (h) => {
      rig.setHandedness(h);
      // 体の正面（ベース側）を、いつも画面の手前へ向ける
      rig.group.rotation.y = (-78 * Math.PI) / 180 * side(h);
      plate.position.set(side(h) * 0.19, 0, 0.9);
    },
    setPhase: (t) => rig.setPhase(t / 95),
    dispose: () => rig.dispose(),
    jointWorld: (form, bats, t, values, id) => toWorld(battingHandles(form, t, values)[id], bats),
    beginDrag: (form, bats, t, base, id) => (to) => dragBatting(form, t, base, id, toLocal(to, bats)),
    bend: (form, t, values, id) => {
      const bone = BONES[id];
      if (!bone) return undefined;
      const { joints } = solveBattingFrame(form, t, values);
      const [a, b, c] = bone.map((n) => new THREE.Vector3(...joints[n]));
      return 180 - (a.sub(b).angleTo(c.sub(b)) * 180) / Math.PI;
    },
    warnings: (form, bats, t, values) => solveBattingFrame(form, t, values).stretched.map((name) => {
      const id = ({ 前脚: 'frontAnkle', 後ろ脚: 'rearAnkle', 前の腕: 'frontElbow', 後ろの腕: 'rearElbow' } as const)[name]!;
      return { text: `${sideName(id, bats)}が伸びきって、届いていません。` };
    }),
  };
}
