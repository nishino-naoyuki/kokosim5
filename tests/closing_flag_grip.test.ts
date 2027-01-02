import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { grab } from '../src/render/ceremony/closingCeremonyWorld';
import type { AnimatedFielder3D } from '../src/render/fielderRig';

/** 腕の骨だけの人。手首は、ひじの3つ目の子（practiceItems の wrist と同じ） */
function body() {
  const joint = (parent: THREE.Object3D, x: number, y: number) => { const g = new THREE.Group(); g.position.set(x, y, 0); parent.add(g); return g; };
  const group = new THREE.Group();
  const chest = joint(group, 0, 1.1);
  const arm = (x: number) => { const s = joint(chest, x, 0.3); const e = joint(s, 0, -0.28); joint(e, 0, 0); joint(e, 0, 0); return [s, e, joint(e, 0, -0.26)]; };
  const [[rShoulderBone, rElbowBone, rWristBone], [lShoulderBone, lElbowBone, lWristBone]] = [arm(-0.2), arm(0.2)];
  return { rig: { group, bones: { rShoulderBone, rElbowBone, rWristBone, lShoulderBone, lElbowBone, lWristBone } } as unknown as AnimatedFielder3D, wrists: [rWristBone, lWristBone] };
}

describe('優勝旗の握りかた', () => {
  it('真っすぐ立てた竿を持って歩いても、左右の手が入れ替わらない', () => {
    const { rig, wrists } = body();
    for (let i = 0; i < 240; i++) {
      const yaw = 2.4 + i * 0.004;
      rig.group.position.set(Math.sin(yaw) * i * 0.02, 0.01 * Math.sin(i * 0.4), Math.cos(yaw) * i * 0.02);
      rig.group.rotation.y = yaw;
      // 竿は体の真ん中。わずかに左右へ揺れる（ここで、前は手を選び直していた）
      const at = (y: number) => rig.group.localToWorld(new THREE.Vector3(0.004 * Math.sin(i * 1.7), y, 0.25));
      rig.group.updateWorldMatrix(true, true);
      grab(rig, at(1.1), at(1.4));
      rig.group.updateWorldMatrix(true, true);
      const [low, top] = wrists.map((w) => rig.group.worldToLocal(w.getWorldPosition(new THREE.Vector3())).y);
      expect(low).toBeCloseTo(1.1, 2);
      expect(top).toBeCloseTo(1.4, 2);
    }
  });
});
