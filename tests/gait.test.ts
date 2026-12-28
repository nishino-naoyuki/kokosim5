import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Footwork, gaitPose, gaitShape, solveHipKnee } from '../src/render/gait';

const LEG = { legM: 0.88, ankleM: 0.054 };
const DT = 1 / 60;

/** body を path に沿って動かし、着いている足が地面を滑った距離の割合を返す */
function slipRatio(path: (t: number) => { x: number; z: number; yaw: number }, sec: number) {
  const body = new THREE.Group();
  const fw = new Footwork(LEG);
  let moved = 0;
  let slipped = 0;
  let maxWeight = 0;
  let prev: { x: number; z: number; feet: Array<{ x: number; z: number; on: boolean }> } | null = null;
  for (let t = 0; t < sec; t += DT) {
    const p = path(t);
    body.position.set(p.x, 0, p.z);
    body.rotation.y = p.yaw;
    fw.update(body, prev ? DT : 0);
    maxWeight = Math.max(maxWeight, fw.weight);
    const pose = fw.pose();
    const feet = [pose.neg, pose.pos].map((f) => {
      const bx = f.ballX;
      const bz = f.ballZ;
      // 足の位置のずれ（踏み続ける補正）は x, z に入っている
      const c = Math.cos(f.pitch);
      const s = Math.sin(f.pitch);
      const gx = f.x;
      const gz = f.z - LEG.ankleM * s + 0.11 * c;
      expect(Math.hypot(gx - bx, gz - bz)).toBeLessThan(0.31);
      return { x: p.x + gx * Math.cos(p.yaw) + gz * Math.sin(p.yaw), z: p.z - gx * Math.sin(p.yaw) + gz * Math.cos(p.yaw), on: f.air === 0 };
    });
    if (prev && t > 0.4) {
      moved += Math.hypot(p.x - prev.x, p.z - prev.z);
      const planted = feet.map((f, i) => (f.on && prev!.feet[i].on ? Math.hypot(f.x - prev!.feet[i].x, f.z - prev!.feet[i].z) : null)).filter((v): v is number => v !== null);
      if (planted.length) slipped += Math.max(...planted);
    }
    prev = { x: p.x, z: p.z, feet };
  }
  return { ratio: slipped / Math.max(0.01, moved), maxWeight };
}

describe('足運び', () => {
  it('どの速さ・どの向きでも、着いた足は地面を滑らない', () => {
    for (const v of [0.6, 1.5, 3, 5, 8]) {
      for (const heading of [0, Math.PI / 2, Math.PI, -Math.PI / 4]) {
        const { ratio, maxWeight } = slipRatio((t) => ({ x: Math.sin(heading) * v * t, z: Math.cos(heading) * v * t, yaw: 0 }), 4);
        expect(maxWeight).toBeGreaterThan(0.95);
        expect(ratio, `${v}m/s 向き${heading}`).toBeLessThan(0.05);
      }
    }
  });

  it('体の向きを変えながら動いても、着いた足は残る', () => {
    const { ratio } = slipRatio((t) => ({ x: 0, z: 2 * t, yaw: 1.2 * Math.sin(t * 1.5) }), 5);
    expect(ratio).toBeLessThan(0.08);
  });

  it('止まっていれば足を動かさず、瞬間移動では走り出さない', () => {
    expect(slipRatio(() => ({ x: 3, z: 1, yaw: 0.4 }), 1).maxWeight).toBe(0);
    expect(slipRatio((t) => ({ x: t < 0.5 ? 0 : 20, z: 0, yaw: 0 }), 1).maxWeight).toBe(0);
  });

  it('歩幅と歩数が、人の走りの範囲に収まる', () => {
    const run = gaitShape(8);
    expect(run.omega / Math.PI).toBeGreaterThan(3.8);
    expect(run.omega / Math.PI).toBeLessThan(4.8);
    expect(run.duty).toBeLessThan(0.35); // 走りでは両足が浮く瞬間がある
    expect(gaitShape(1.4).duty).toBeGreaterThan(0.5); // 歩きでは必ずどちらかの足が着いている
  });

  it('膝は逆に曲がらず、足は狙った位置へ届く', () => {
    for (let u = 0; u < 1; u += 0.05) {
      const p = gaitPose(LEG, 7, 0, 1, u);
      for (const f of [p.neg, p.pos]) {
        const [x, y, z] = [f.x - Math.sign(f.x) * 0.084, f.y - p.hipY, f.z];
        const ik = solveHipKnee(x, y, z, 0.45, 0.43);
        expect(ik.knee).toBeGreaterThanOrEqual(0);
        expect(Math.abs(ik.hipX)).toBeLessThan(2);
        if (f.air > 0) continue;
        const ankle = new THREE.Vector3(0, -0.45 - 0.43 * Math.cos(ik.knee), -0.43 * Math.sin(ik.knee))
          .applyEuler(new THREE.Euler(ik.hipX, 0, ik.hipZ));
        expect(ankle.distanceTo(new THREE.Vector3(x, y, z))).toBeLessThan(0.03);
      }
    }
  });
});
