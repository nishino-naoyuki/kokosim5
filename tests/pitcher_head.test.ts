import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CATCHER_FROM_PITCHER, GAZE_OFF_MAX, HEAD_TURN_MAX, headTurnDeg, pitcherHead } from '../src/render/neckTilt';
import { dropRetiredNeck, editQuat, PITCHING_FORMS } from '../src/render/pitchFormEdit';
import { samplePitcherPose } from '../src/render/pitcherMotion';

const DEG = Math.PI / 180;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** 本塁を見る向き（matchPlayers と同じ式）と、直しを足した頭の向き */
function headAt(form: (typeof PITCHING_FORMS)[number], t: number, edit?: number[]) {
  const p = edit ? samplePitcherPose(form, t, {}, null) : samplePitcherPose(form, t);
  const chest = p.pelvisQ.clone().multiply(p.spineQ);
  const neck = chest.clone().multiply(p.neckQ);
  const at = new THREE.Vector3(0, 0.45, 0).applyQuaternion(chest).add(p.pelvisPos);
  const to = CATCHER_FROM_PITCHER.clone().sub(at).applyQuaternion(neck.clone().invert());
  const gaze = new THREE.Quaternion().setFromEuler(new THREE.Euler(
    clamp(-Math.atan2(to.y, Math.hypot(to.x, to.z)), -0.85, 0.6) + p.chin * DEG, clamp(Math.atan2(to.x, to.z), -1.6, 1.6), 0, 'YXZ'));
  const head = pitcherHead(gaze, edit ? editQuat(edit) : p.headQ, p.neckQ, t);
  const face = new THREE.Vector3(0, 0, 1).applyQuaternion(neck.multiply(head));
  return { turn: Math.abs(headTurnDeg(head, p.neckQ)), off: face.angleTo(new THREE.Vector3(0, 0, 1)) / DEG, gaze, head };
}

describe('投手の首', () => {
  it('ゲームに入っているどのフォームでも、首は回る範囲にあり、投げてからは捕手のほうを向く', () => {
    for (const f of PITCHING_FORMS) for (let t = 0; t <= 1.0001; t += 0.005) {
      const h = headAt(f, Math.min(1, t));
      expect(h.turn, `${f} ${t}`).toBeLessThanOrEqual(HEAD_TURN_MAX + 0.1);
      if (t > 0.63) expect(h.off, `${f} ${t}`).toBeLessThan(45);
    }
  });
  it('どんな値に編集しても、後ろを向かない', () => {
    for (const f of PITCHING_FORMS) for (let t = 0; t <= 1; t += 0.02) for (const x of [-90, -45, 0, 60]) for (const y of [-180, -90, 90, 150, 180]) for (const z of [-60, 0, 90]) {
      const h = headAt(f, t, [x, y, z]);
      expect(h.turn).toBeLessThanOrEqual(HEAD_TURN_MAX + 0.1);
      if (t > 0.63) expect(h.off).toBeLessThan(75);
      expect(h.head.angleTo(h.gaze) / DEG).toBeLessThanOrEqual(GAZE_OFF_MAX.SET + 0.1);
    }
  });
  it('小さな直しは、そのまま効く', () => {
    const h = headAt('SIDEARM', 0.1, [10, 15, 0]);
    expect(h.head.angleTo(h.gaze.clone().multiply(editQuat([10, 15, 0])))).toBeLessThan(1e-6);
  });
  it('取り消した以前の顔の向きだけを外し、ほかの直しは残す', () => {
    expect(dropRetiredNeck({ OVERHAND_HIGH: [{ t: 0.74, joints: { neck: [-47, 90, 0] } }] })).toEqual({});
    const mine = { t: 0.8, joints: { neck: [5, 5, 0] } };
    expect(dropRetiredNeck({ OVERHAND_HIGH: [{ t: 0.74, joints: { neck: [-47, 90, 0], ballElbow: [9] } }, mine], SIDEARM: [mine] }))
      .toEqual({ OVERHAND_HIGH: [{ t: 0.74, joints: { ballElbow: [9] } }, mine], SIDEARM: [mine] });
  });
  it('顔の向きは、コマの間で急に跳ばない', () => {
    // 位相 0.002 は約 3〜5 ミリ秒。直しの分（捕手を見る向きとの差）だけを見る
    for (const f of PITCHING_FORMS) {
      let last: THREE.Quaternion | null = null;
      for (let t = 0; t <= 1; t += 0.002) {
        const h = headAt(f, t);
        const q = h.gaze.clone().invert().multiply(h.head);
        if (last) expect(q.angleTo(last) / DEG, `${f} ${t}`).toBeLessThan(12);
        last = q;
      }
    }
  });
});
