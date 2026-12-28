import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { dragJoint, skeletonOf } from '../src/dev/pitchFormDrag';
import { BATTING_JOINT_IDS, BATTING_JOINT_SIZE, type BattingEditValues } from '../src/render/battingFormEdit';
import { solveBattingFrame } from '../src/render/battingMotion';
import { keepGaze, neckTilt } from '../src/render/neckTilt';
import { JOINT_IDS, JOINT_SIZE, type JointId } from '../src/render/pitchFormEdit';
import { samplePitcherPose } from '../src/render/pitcherMotion';

const bat = (neckBase: number[]) => ({ ...Object.fromEntries(BATTING_JOINT_IDS.map((id) => [id, new Array(BATTING_JOINT_SIZE[id]).fill(0)])), neckBase }) as BattingEditValues;
const pit = (neckBase: number[]) => ({ ...Object.fromEntries(JOINT_IDS.map((id) => [id, new Array(JOINT_SIZE[id]).fill(0)])), neckBase }) as Record<JointId, number[]>;

describe('首の角度の直し', () => {
  it('直しが無ければ何もしない。傾けても、顔を向けている先は変わらない', () => {
    expect(neckTilt([0, 0, 0])).toBeNull();
    const head = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.2, 1.1, 0, 'YXZ'));
    const after = keepGaze(head, neckTilt([30, -20, 0])!.q);
    const z = new THREE.Vector3(0, 0, 1);
    expect(z.clone().applyQuaternion(after).distanceTo(z.clone().applyQuaternion(head))).toBeLessThan(1e-6);
    expect(after.angleTo(head)).toBeGreaterThan(0.05);
  });
  it('打者は、頭だけが動き、ほかの関節は動かない', () => {
    const plain = solveBattingFrame('STANDARD', 28, bat([0, 0, 0])).joints;
    const { head, ...rest } = solveBattingFrame('STANDARD', 28, bat([0, 30, 0])).joints;
    expect(head[0] - plain.head[0]).toBeGreaterThan(0.06);
    for (const [k, v] of Object.entries(rest)) expect(v, k).toEqual(plain[k as keyof typeof plain]);
    const up = solveBattingFrame('STANDARD', 28, bat([0, 0, 4])).joints.head;
    expect(Math.hypot(...up.map((n, i) => n - plain.head[i]))).toBeCloseTo(0.04, 4);
  });
  it('投手も、頭だけが動く', () => {
    const at = (n: number[]) => skeletonOf(samplePitcherPose('OVERHAND_HIGH', 0, {}, pit(n))).points;
    const { neckBase, ...rest } = at([30, 0, 0]);
    const { neckBase: base, ...plain } = at([0, 0, 0]);
    expect(neckBase.distanceTo(base)).toBeGreaterThan(0.06);
    expect(rest).toEqual(plain);
  });
  it('投手の首をつかんで動かすと、届く場所ならそこへ来る', () => {
    for (const t of [0, 0.24, 0.52, 0.68, 1]) {
      const at = (n: number[]) => skeletonOf(samplePitcherPose('SIDEARM', t, {}, pit(n))).points.neckBase;
      const target = at([-25, 30, 0]);
      const got = dragJoint('SIDEARM', t, pit([0, 0, 0]), 'neckBase', target).neckBase!;
      expect(at(got).distanceTo(target)).toBeLessThan(0.002);
    }
  });
});
