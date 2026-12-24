import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  PITCH_RELEASE_MS,
  PITCH_TOTAL_MS,
  physicsReleaseLocal,
  pitcherPhaseAtMs,
  samplePitcherPose,
  throwingArmPoints,
} from '../src/render/pitcherMotion';
import type { PitchingFormType } from '../src/render/matchPlayers';

const FORMS: PitchingFormType[] = ['OVERHAND_HIGH', 'OVERHAND_LOW', 'THREE_QUARTERS', 'SIDEARM', 'SUBMARINE'];

function at(origin: THREE.Vector3, q: THREE.Quaternion, x: number, y: number, z: number) {
  return new THREE.Vector3(x, y, z).applyQuaternion(q).add(origin);
}
const rotX = (a: number) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), a);

/** リグと同じ寸法で関節位置を求める */
function joints(form: PitchingFormType, t: number) {
  const p = samplePitcherPose(form, t);
  const { elbow, hand } = throwingArmPoints(p);
  const foot = (side: number, hipQ: THREE.Quaternion, knee: number, ankleQ: THREE.Quaternion) => {
    const hip = at(p.pelvisPos, p.pelvisQ, 0.084 * side, -0.04, 0);
    const thighQ = p.pelvisQ.clone().multiply(hipQ);
    const kneePos = at(hip, thighQ, 0, -0.46, 0);
    const shinQ = thighQ.clone().multiply(rotX(knee));
    const ankle = at(kneePos, shinQ, 0, -0.44, 0);
    return { knee: kneePos, ankle, ball: at(ankle, shinQ.clone().multiply(ankleQ), 0, -0.053, 0.11) };
  };
  return {
    elbow,
    hand,
    pivot: foot(1, p.pivotHipQ, p.pivotKnee, p.pivotAnkleQ),
    stride: foot(-1, p.strideHipQ, p.strideKnee, p.strideAnkleQ),
  };
}

describe('投手フォーム', () => {
  it('弾道計算のリリース位置は作り直し前の値のまま、左投げは左右対称', () => {
    const expected: Record<PitchingFormType, number[]> = {
      OVERHAND_HIGH: [0.0945, 0.7365, 2.1383],
      OVERHAND_LOW: [0.1228, 0.6947, 2.1319],
      THREE_QUARTERS: [0.2411, 0.6214, 2.0904],
      SIDEARM: [0.5479, 0.7727, 1.848],
      SUBMARINE: [0.4212, -0.0835, 1.6579],
    };
    for (const f of FORMS) {
      const [x, y, z] = expected[f];
      expect(physicsReleaseLocal(f, 'R', new THREE.Vector3()).toArray()).toEqual([x, y, z]);
      expect(physicsReleaseLocal(f, 'L', new THREE.Vector3()).toArray()).toEqual([-x, y, z]);
    }
  });

  it.each(FORMS)('%s: 踏み出し足は着地後に滑らず、軸足はリリースまで地面から離れない', (f) => {
    const land = joints(f, 0.52).stride.ball;
    for (let t = 0.52; t <= 1; t += 0.01) expect(joints(f, t).stride.ball.distanceTo(land)).toBeLessThan(0.03);
    const plate = joints(f, 0).pivot.ball;
    for (let t = 0; t <= 0.45; t += 0.01) expect(joints(f, t).pivot.ball.distanceTo(plate)).toBeLessThan(0.03);
    for (let t = 0; t <= 0.68; t += 0.01) expect(joints(f, t).pivot.ball.y).toBeLessThan(0.1);
  });

  it.each(FORMS)('%s: 膝・手・足が地面にめり込まず、動きが飛ばない', (f) => {
    let prev = joints(f, 0);
    for (let ms = 5; ms <= PITCH_TOTAL_MS; ms += 5) {
      const cur = joints(f, pitcherPhaseAtMs(ms));
      for (const y of [cur.hand.y, cur.pivot.knee.y, cur.stride.knee.y]) expect(y).toBeGreaterThan(0.04);
      expect(Math.min(cur.pivot.ball.y, cur.stride.ball.y)).toBeGreaterThan(-0.02);
      // 5ms あたりの移動量（m）。手は 28m/s、肘は 15m/s、膝は 14m/s まで
      expect(cur.hand.distanceTo(prev.hand)).toBeLessThan(0.14);
      expect(cur.elbow.distanceTo(prev.elbow)).toBeLessThan(0.075);
      expect(cur.pivot.knee.distanceTo(prev.pivot.knee)).toBeLessThan(0.07);
      expect(cur.stride.knee.distanceTo(prev.stride.knee)).toBeLessThan(0.07);
      prev = cur;
    }
  });

  it.each(FORMS)('%s: 途中で止まらず、腰 → 胸 → 手の順に速さの山が来て、手はリリース前後で最速になる', (f) => {
    const peak = { hip: [0, 0], chest: [0, 0], hand: [0, 0] };
    const state = (ms: number) => {
      const p = samplePitcherPose(f, pitcherPhaseAtMs(ms));
      return { p, chest: p.pelvisQ.clone().multiply(p.spineQ), hand: throwingArmPoints(p).hand };
    };
    let prev = state(0);
    for (let ms = 10; ms <= 1560; ms += 10) {
      const cur = state(ms);
      const v = {
        hip: cur.p.pelvisQ.angleTo(prev.p.pelvisQ),
        chest: cur.chest.angleTo(prev.chest),
        hand: cur.hand.distanceTo(prev.hand),
      };
      for (const k of ['hip', 'chest', 'hand'] as const) if (v[k] > peak[k][0]) peak[k] = [v[k], ms];
      // 足上げ頂点から着地まで、体が固まる瞬間がない（10ms で 1mm 以上は動く）
      if (ms > 600 && ms < 1312) expect(cur.p.pelvisPos.distanceTo(prev.p.pelvisPos)).toBeGreaterThan(0.001);
      prev = cur;
    }
    expect(peak.hip[1]).toBeLessThan(peak.chest[1]);
    expect(peak.chest[1]).toBeLessThan(peak.hand[1] + 30);
    expect(Math.abs(peak.hand[1] - PITCH_RELEASE_MS)).toBeLessThan(35);
  });

  it('リリースの手の高さは オーバー > スリークォーター > サイド > アンダー', () => {
    const h = (f: PitchingFormType) => joints(f, 0.68).hand.y;
    expect(h('OVERHAND_HIGH')).toBeGreaterThan(h('THREE_QUARTERS') + 0.05);
    expect(h('THREE_QUARTERS')).toBeGreaterThan(h('SIDEARM') + 0.1);
    expect(h('SIDEARM')).toBeGreaterThan(h('SUBMARINE') + 0.5);
    expect(h('SUBMARINE')).toBeLessThan(0.35);
  });
});
