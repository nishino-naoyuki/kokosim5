import * as THREE from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  BATTING_FORM_NAMES, BATTING_FORMS, battingFormOf, isSpecialBattingForm, NORMAL_BATTING_FORMS, SPECIAL_BATTING_FORMS,
} from '../src/core/battingForm';
import { battingHandles, dragBatting } from '../src/dev/battingFormDrag';
import {
  BATTING_EDIT_FRAMES, BATTING_JOINT_IDS, BATTING_JOINT_SIZE, battingJointsToVector, battingVectorToJoints, cleanBattingEdits,
  sampleBattingEdit, setBattingEdits, type BattingEditValues,
} from '../src/render/battingFormEdit';
import { battingFrames, solveBattingFrame } from '../src/render/battingMotion';

const none = (): BattingEditValues => battingVectorToJoints(battingJointsToVector({}));

describe('打撃フォームの型', () => {
  it.each(BATTING_FORMS)('%s は、手足の長さが足りている', (form) => {
    const bad: string[] = [];
    for (let f = 0; f <= 95; f++) for (const s of solveBattingFrame(form, f, null).stretched) bad.push(`${f}:${s}`);
    expect(bad).toEqual([]);
  });
  it.each(BATTING_FORMS)('%s は、動きが飛ばず、足が地面にめり込まない', (form) => {
    const frames = battingFrames(form);
    for (let f = 1; f < 96; f++) {
      for (const k of ['pelvis', 'head', 'ankle_L', 'ankle_R'] as const) {
        const [a, b] = [frames[f - 1].joints[k], frames[f].joints[k]];
        expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), `${f} ${k}`).toBeLessThan(0.12);
      }
      expect(Math.min(frames[f].joints.toe_L[1], frames[f].joints.toe_R[1]), `${f}`).toBeGreaterThan(0);
    }
  });
});

describe('選手への割り当て', () => {
  const N = 60000;
  const count = new Map<string, number>();
  for (let i = 0; i < N; i++) {
    const f = battingFormOf(`seed-${i}`);
    count.set(f, (count.get(f) ?? 0) + 1);
  }
  it('同じ選手はいつも同じフォームになる', () => {
    expect(battingFormOf('abc')).toBe(battingFormOf('abc'));
  });
  it('普通の型は、ほぼ同じ割合になる', () => {
    for (const f of NORMAL_BATTING_FORMS) expect(count.get(f)! / N, f).toBeCloseTo(0.99 / 7, 2);
    expect(NORMAL_BATTING_FORMS).toHaveLength(7);
    expect([isSpecialBattingForm('SKY_POINT'), isSpecialBattingForm('WHIRL')]).toEqual([false, false]);
  });
  it('特殊な型は 100 人に 1 人くらいで、どの型も出る', () => {
    const special = SPECIAL_BATTING_FORMS.reduce((n, f) => n + (count.get(f) ?? 0), 0);
    expect(N / special).toBeGreaterThan(88);
    expect(N / special).toBeLessThan(114);
    for (const f of SPECIAL_BATTING_FORMS) expect(count.get(f) ?? 0, f).toBeGreaterThan(0);
  });
  it('名前が重ならない', () => {
    expect(new Set(BATTING_FORMS.map((f) => BATTING_FORM_NAMES[f])).size).toBe(BATTING_FORMS.length);
    expect(BATTING_FORMS.filter(isSpecialBattingForm)).toHaveLength(SPECIAL_BATTING_FORMS.length);
  });
});

describe('打撃フォームの手直し', () => {
  // 基準のフォームが保存されていても、直しの無い状態から確かめる
  beforeEach(() => setBattingEdits({}));

  it('壊れた値は捨て、使える値だけ残す', () => {
    expect(cleanBattingEdits(null)).toEqual({});
    expect(cleanBattingEdits({
      STANDARD: [{ t: 28, joints: { bat: [10, 999], neck: [1], hands: [0, 0, 0] } }, { t: 200, joints: {} }, { t: 28, joints: {} }], NOPE: [],
    })).toEqual({ STANDARD: [{ t: 28, joints: { bat: [10, 180] } }] });
  });
  it('直したコマだけが変わり、となりのコマとほかのフォームは元のまま', () => {
    const plain = battingFrames('STANDARD').map((f) => f.joints.pelvis[1]);
    setBattingEdits({ STANDARD: [{ t: 28, joints: { waist: [0, -5, 0, 0] } }] });
    const now = battingFrames('STANDARD').map((f) => f.joints.pelvis[1]);
    expect(now[28] - plain[28]).toBeCloseTo(-0.05, 3);
    expect(now[24]).toBeLessThan(plain[24]);
    for (const f of BATTING_EDIT_FRAMES.filter((x) => x !== 28)) expect(now[f], `${f}`).toBeCloseTo(plain[f], 6);
    expect(sampleBattingEdit('OPEN', 28)).toBeNull();
  });
  it.each(BATTING_JOINT_IDS)('%s をつかんで動かすと、動かした先へ近づく', (id) => {
    const base = none();
    const from = battingHandles('STANDARD', 28, base)[id];
    const target = from.clone();
    // ひじとひざは、付け根と先を結ぶ線のまわりの円の上だけを動く
    if (BATTING_JOINT_SIZE[id] === 1) target.copy(battingHandles('STANDARD', 28, { ...base, [id]: [20] })[id]);
    else target.add(id === 'neck' ? new THREE.Vector3(0, 0.02, 0.02) : new THREE.Vector3(0.03, 0.02, 0));
    const change = dragBatting('STANDARD', 28, base, id, target);
    const after = battingHandles('STANDARD', 28, { ...base, ...change })[id];
    expect(after.distanceTo(target)).toBeLessThan(from.distanceTo(target) * 0.75);
  });
});
