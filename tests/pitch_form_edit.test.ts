import { beforeEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { dragJoint, skeletonOf } from '../src/dev/pitchFormDrag';
import {
  cleanFormEdits, editAngles, editQuat, JOINT_IDS, jointsToVector, PITCHING_FORMS, setFormEdits, vectorToJoints, type JointId,
} from '../src/render/pitchFormEdit';
import { physicsReleaseLocal, PITCH_FRAME_PHASES, samplePitcherPose, type PitcherPose } from '../src/render/pitcherMotion';

const zero = () => vectorToJoints(jointsToVector({}));
const flat = (p: PitcherPose) => Object.values(p).flatMap((v) =>
  typeof v === 'number' ? [v] : typeof v === 'boolean' ? [Number(v)] : (v as THREE.Vector3 | THREE.Quaternion).toArray());
const same = (a: PitcherPose, b: PitcherPose, digits = 9) => flat(a).forEach((n, i) => expect(n).toBeCloseTo(flat(b)[i], digits));

// 基準のフォームが保存されていても、直しの無い状態から確かめる
beforeEach(() => setFormEdits({}));

describe('投球フォームの手直し', () => {
  it('手直しがなければ元のフォームのまま。差が全部 0 でも同じ', () => {
    for (const f of PITCHING_FORMS) for (let t = 0; t <= 1; t += 0.05) same(samplePitcherPose(f, t), samplePitcherPose(f, t, {}, zero()));
  });

  it('直したコマで値どおりに動き、隣のコマと別のフォームは変わらない。球の軌道の出発点も変わらない', () => {
    const before = physicsReleaseLocal('SIDEARM', 'R', new THREE.Vector3()).toArray();
    setFormEdits({ SIDEARM: [{ t: 0.24, joints: { ballElbow: [30], waist: [0, 0, 0, 0, -5, 0], neck: [10, 0, 0] } }] });
    const orig = samplePitcherPose('SIDEARM', 0.24, {}, null);
    const p = samplePitcherPose('SIDEARM', 0.24);
    expect(((orig.ballElbow - p.ballElbow) * 180) / Math.PI).toBeCloseTo(30, 5);
    expect(p.pelvisPos.y - orig.pelvisPos.y).toBeCloseTo(-0.05, 6);
    expect(editAngles(p.headQ)[0]).toBeCloseTo(10, 5);
    for (const t of [0.16, 0.32, 0.68]) same(samplePitcherPose('SIDEARM', t), samplePitcherPose('SIDEARM', t, {}, null));
    same(samplePitcherPose('SUBMARINE', 0.24), samplePitcherPose('SUBMARINE', 0.24, {}, null));
    expect(physicsReleaseLocal('SIDEARM', 'R', new THREE.Vector3()).toArray()).toEqual(before);
  });

  it('コマの間はなめらかで、直した値を行き過ぎない', () => {
    setFormEdits({ OVERHAND_HIGH: [{ t: 0.24, joints: { ballWrist: [40, 0, 0] } }, { t: 0.28, joints: { ballWrist: [40, 0, 0] } }] });
    let last = 0;
    for (let t = 0; t <= 1; t += 0.002) {
      const a = editAngles(samplePitcherPose('OVERHAND_HIGH', t).ballWristQ)[0];
      expect(a).toBeGreaterThan(-1e-6);
      expect(a).toBeLessThan(40 + 1e-6);
      expect(Math.abs(a - last)).toBeLessThan(3.05);
      last = a;
    }
  });

  it('腰を動かしても、足は元の場所に残る', () => {
    const ed = { ...zero(), waist: [5, 8, 0, 2, -6, 3] };
    const a = skeletonOf(samplePitcherPose('OVERHAND_HIGH', 0.6, {}, null)).points;
    const b = skeletonOf(samplePitcherPose('OVERHAND_HIGH', 0.6, {}, ed)).points;
    expect(a.strideAnkle.distanceTo(b.strideAnkle)).toBeLessThan(0.01);
    expect(a.waist.distanceTo(b.waist)).toBeCloseTo(0.07, 3);
  });

  const drags: JointId[] = ['waist', 'ballElbow', 'ballWrist', 'gloveElbow', 'gloveWrist', 'pivotAnkle', 'strideAnkle', 'ballShoulder'];
  it.each(drags)('%s をつかんで動かすと、その場所へ来る', (joint) => {
    for (const f of PITCHING_FORMS) for (const t of PITCH_FRAME_PHASES) {
      let ed = { ...zero(), waist: [3, -4, 2, 1, -2, 1] };
      const from = skeletonOf(samplePitcherPose(f, t, {}, ed)).points[joint];
      // 体の中心へ寄せるので、必ず届く
      const goal = from.clone().lerp(new THREE.Vector3(from.x, 1, from.z), 0.12);
      for (let i = 0; i < 2; i++) ed = { ...ed, ...dragJoint(f, t, ed, joint, goal) };
      const sk = skeletonOf(samplePitcherPose(f, t, {}, ed));
      const got = sk.points[joint];
      // 長さの決まった骨は、向きだけ合えばよい
      const root = joint.endsWith('Elbow') ? sk.points[joint.replace('Elbow', 'Shoulder') as JointId] : joint === 'ballShoulder' ? sk.spine : null;
      if (root) expect(got.clone().sub(root).angleTo(goal.clone().sub(root)), `${f} ${t}`).toBeLessThan(0.01);
      else expect(got.distanceTo(goal), `${f} ${t}`).toBeLessThan(0.012);
    }
  });

  it('着いている足のひざを動かしても、足は残る', () => {
    const ed = zero();
    const sk = skeletonOf(samplePitcherPose('OVERHAND_HIGH', 0.63, {}, ed));
    const next = { ...ed, ...dragJoint('OVERHAND_HIGH', 0.63, ed, 'strideKnee', sk.points.strideKnee.clone().add(new THREE.Vector3(0.1, 0, 0))) };
    const after = skeletonOf(samplePitcherPose('OVERHAND_HIGH', 0.63, {}, next));
    expect(after.points.strideKnee.x).toBeGreaterThan(sk.points.strideKnee.x + 0.04);
    expect(after.points.strideAnkle.distanceTo(sk.points.strideAnkle)).toBeLessThan(0.005);
  });

  it('壊れた読み込みは捨て、角度は回転と行き来できる', () => {
    expect(cleanFormEdits('x')).toEqual({});
    expect(cleanFormEdits({ SIDEARM: [{ t: 2, joints: {} }, null], NOPE: [] })).toEqual({});
    expect(cleanFormEdits({ SIDEARM: [{ t: 0.5, joints: { neck: [1, 2], torso: [400, 0, 0], waist: ['a'] } }] }))
      .toEqual({ SIDEARM: [{ t: 0.5, joints: { torso: [180, 0, 0] } }] });
    editAngles(editQuat([20, -35, 50])).forEach((v, i) => expect(v).toBeCloseTo([20, -35, 50][i], 6));
    expect(jointsToVector({}).length).toBe(jointsToVector(vectorToJoints(jointsToVector({}))).length);
    expect(JOINT_IDS.length).toBe(14);
  });
});
