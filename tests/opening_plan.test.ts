import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { applyFielderRigMotion, type FielderRigBones } from '../src/render/fielderRig';
import { Footwork } from '../src/render/gait';
import { bowAmount, dugoutOf, fieldToLine, GATE_HALF_M, LINE_X_M, NET_POST_STEP_M, planOpening, type OpeningPlan, type Side } from '../src/render/openingPlan';
import { computeStadiumBoundaryMetrics, getAllStadiumCatalog, type StadiumSpec } from '../src/render/stadium';

/** 同じ寸法の球場は、1つだけ調べる */
const specs = [...new Map(getAllStadiumCatalog().map(({ spec }) => {
  const b = computeStadiumBoundaryMetrics(spec);
  return [[b.foulWallOffset, b.sideWallStartS, b.foulBendS, spec.center].map((v) => v.toFixed(1)).join('/'), spec] as [string, StadiumSpec];
})).values()];
const BODY_M = 0.25;

function each(plan: OpeningPlan, fn: (sec: number, at: { x: number; z: number; speedMps: number }[]) => void, stepSec = 1 / 30) {
  for (let t = 0; t <= plan.endSec; t += stepSec) fn(t, plan.actors.map((a) => a.sample(t)));
}

describe('試合開始の挨拶の段取り', () => {
  it('どの球場にもベンチがあり、扉は支柱に当たらない', () => {
    for (const spec of specs) for (const side of [-1, 1] as Side[]) {
      const d = dugoutOf(spec, side);
      expect(d, spec.name).not.toBeNull();
      expect(d!.gateS - GATE_HALF_M).toBeGreaterThan(d!.s0 + 0.2);
      expect(d!.gateS + GATE_HALF_M).toBeLessThan(d!.s1 - 0.2);
      const k = (d!.gateS - computeStadiumBoundaryMetrics(spec).sideWallStartS) / NET_POST_STEP_M;
      expect(Math.abs(k - Math.round(k)) * NET_POST_STEP_M).toBeGreaterThan(GATE_HALF_M + 0.2);
    }
  });

  it('両校ともベンチの前に横1列で並び、同時に走り出す。柵には触れない', () => {
    for (const spec of specs) for (const defending of ['A', 'B'] as const) {
      const plan = planOpening(spec, defending);
      for (const a of plan.actors) if (a.kind === 'PLAYER') expect(a.startSec - plan.dashSec).toBeLessThan(0.2);
      for (const team of ['A', 'B'] as const) {
        const done = plan.actors.filter((a) => a.team === team).map((a) => a.sample(plan.linedUpSec).speedMps);
        expect(Math.max(...done)).toBe(0);
      }
      expect(plan.linedUpSec - plan.dashSec).toBeLessThan(6.5);
      const dugouts = { A: dugoutOf(spec, -1)!, B: dugoutOf(spec, 1)! };
      let worst = { gap: 99, label: '' };
      each(plan, (t, at) => plan.actors.forEach((a, i) => {
        if (!a.team) return;
        const { s, p } = fieldToLine(a.team === 'B' ? 1 : -1, at[i]);
        const gap = dugouts[a.team].wallAt(s) - p;
        if (gap < worst.gap) worst = { gap, label: `${spec.name} ${a.team}${a.role} ${t.toFixed(2)}` };
      }), 0.1);
      expect(worst.gap, worst.label).toBeGreaterThan(BODY_M);
    }
  });

  it('選手・審判どうしが重ならない', () => {
    for (const spec of specs) for (const defending of ['A', 'B'] as const) {
      const plan = planOpening(spec, defending);
      let worst = { d: 99, label: '' };
      each(plan, (t, at) => {
        for (let i = 0; i < at.length; i++) for (let j = 0; j < i; j++) {
          const d = Math.hypot(at[i].x - at[j].x, at[i].z - at[j].z);
          if (d < worst.d) worst = { d, label: `${spec.name} 守備${defending} ${t.toFixed(2)}秒 ${plan.actors[i].team}${plan.actors[i].role}-${plan.actors[j].team}${plan.actors[j].role}` };
        }
      });
      expect(worst.d, worst.label).toBeGreaterThan(0.6);
    }
  });

  it('礼の間は、本塁をはさんで9人ずつ向かい合って並ぶ', () => {
    const plan = planOpening(specs[0]);
    expect(bowAmount(plan, plan.bowSec + 0.8)).toBeCloseTo(1);
    expect(bowAmount(plan, plan.leaveSec)).toBe(0);
    for (const team of ['A', 'B'] as const) {
      const men = plan.actors.filter((a) => a.team === team).map((a) => a.sample(plan.bowSec + 0.8));
      expect(men).toHaveLength(9);
      const side = team === 'B' ? 1 : -1;
      for (const m of men) {
        expect(m.speedMps).toBe(0);
        expect(m.x).toBeCloseTo(side * LINE_X_M);
        expect(m.dirX).toBeCloseTo(-side);
      }
      expect(Math.max(...men.map((m) => m.z))).toBeGreaterThan(0);
    }
    expect(plan.actors.filter((a) => a.kind === 'UMPIRE').every((a) => a.sample(plan.bowSec).z > 2)).toBe(true);
  });

  it('動きは途切れず、速さは人の走りの範囲に収まる', () => {
    for (const spec of specs.slice(0, 6)) {
      const plan = planOpening(spec);
      expect(plan.endSec).toBeLessThan(17);
      let prev: { x: number; z: number }[] | null = null;
      let top = 0;
      each(plan, (_, at) => {
        at.forEach((m, i) => {
          if (!prev) return;
          const v = Math.hypot(m.x - prev[i].x, m.z - prev[i].z) * 60;
          expect(v).toBeLessThan(8.2);
          top = Math.max(top, v);
        });
        prev = at;
      }, 1 / 60);
      expect(top).toBeGreaterThan(6.5);
    }
  });

  it('入場から守備位置へ散るまで、着いた足は地面を滑らない', () => {
    const [DT, ANKLE] = [1 / 60, 0.054];
    const plan = planOpening(specs[0]);
    for (const a of plan.actors.filter((x) => x.kind === 'PLAYER')) {
      const body = new THREE.Group();
      const foot = new Footwork({ legM: 0.88, ankleM: ANKLE });
      let yaw: number | null = null;
      let prev: { x: number; z: number; feet: { p: THREE.Vector3; on: boolean }[] } | null = null;
      let [moved, slipped] = [0, 0];
      for (let t = 0; t < plan.endSec; t += DT) {
        const m = a.sample(t);
        const want = Math.atan2(m.dirX, m.dirZ);
        // 場面の描画と同じ速さで、体の向きを変える
        yaw = yaw === null ? want : yaw + Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw)) * (1 - Math.exp(-DT * 11));
        body.position.set(m.x, 0, m.z);
        body.rotation.y = yaw;
        foot.update(body, prev ? DT : 0, 1, m.speedMps > 0.25 ? m.speedMps : 0);
        body.updateMatrixWorld(true);
        const pose = foot.pose();
        const feet = [pose.neg, pose.pos].map((f) => ({
          p: new THREE.Vector3(f.x, 0, f.z - ANKLE * Math.sin(f.pitch) + 0.11 * Math.cos(f.pitch)).applyMatrix4(body.matrixWorld),
          on: f.air === 0,
        }));
        if (prev && m.speedMps > 0.8) {
          const before = prev;
          moved += Math.hypot(m.x - before.x, m.z - before.z);
          slipped += Math.max(0, ...feet.map((f, i) => (f.on && before.feet[i].on ? f.p.distanceTo(before.feet[i].p) : 0)));
        }
        prev = { x: m.x, z: m.z, feet };
      }
      expect(slipped / moved, `${a.team}${a.role}`).toBeLessThan(0.08);
    }
  });

  it('礼では、足の位置を変えずに頭を下げる', () => {
    const group = (parent: THREE.Object3D | null, x: number, y: number) => {
      const g = new THREE.Group();
      g.position.set(x, y, 0);
      parent?.add(g);
      return g;
    };
    const rigRoot = group(group(null, 0, 0), 0, 0);
    const pelvisBone = group(rigRoot, 0, 0.9);
    const spineBone = group(pelvisBone, 0, 0.1);
    const headBone = group(spineBone, 0, 0.5);
    const arm = (x: number) => {
      const shoulder = group(spineBone, x, 0.4);
      return [shoulder, group(shoulder, 0, -0.28)];
    };
    const leg = (x: number) => {
      const hip = group(pelvisBone, x, -0.04);
      const knee = group(hip, 0, -0.45);
      return [hip, knee, group(knee, 0, -0.43)];
    };
    const [[rShoulderBone, rElbowBone], [lShoulderBone, lElbowBone]] = [arm(0.16), arm(-0.16)];
    const [[rHipBone, rKneeBone, rAnkleBone], [lHipBone, lKneeBone, lAnkleBone]] = [leg(0.09), leg(-0.09)];
    const bones: FielderRigBones = {
      rigRoot, pelvisBone, spineBone, headBone, rShoulderBone, rElbowBone, lShoulderBone, lElbowBone,
      rHipBone, rKneeBone, rAnkleBone, lHipBone, lKneeBone, lAnkleBone,
      legLens: { hipDrop: 0.04, thigh: 0.45, shin: 0.43, sole: 0.054 },
    };
    const at = (actionP: number) => {
      applyFielderRigMotion(bones, { mode: 'BOW', actionP });
      rigRoot.parent!.updateMatrixWorld(true);
      return [headBone, lAnkleBone, rAnkleBone].map((b) => b.getWorldPosition(new THREE.Vector3()));
    };
    const [head, left, right] = at(0);
    const [bowHead, bowLeft, bowRight] = at(1);
    expect(head.y - bowHead.y).toBeGreaterThan(0.12);
    expect(bowHead.z - head.z).toBeGreaterThan(0.25);
    for (const [a, b] of [[left, bowLeft], [right, bowRight]]) {
      expect(Math.abs(a.y - b.y)).toBeLessThan(0.02);
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(0.12);
    }
  });
});
