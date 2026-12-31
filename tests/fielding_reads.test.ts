import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { diveCatchProb, hardHitCatchProb, misreadProb, readBattedBall } from '../src/core/fielderRead';
import {
  ALL_DEFENSE_ROLES, computeDefenseAlignmentPositions, planOutfieldReturnThrow, resolvePhysicalBattedBall, samplePhysicalBattedBallLaunch,
  type FielderFullAttributes,
} from '../src/core/fieldingPhysics';
import { Rng } from '../src/core/rng';
import { createAverageBatter } from '../src/match/engine';
import { aimGloveAt, type FielderRigBones } from '../src/render/fielderRig';
import { STADIUMS } from '../src/render/stadium';

const attrs = (v: number, over: Partial<FielderFullAttributes> = {}): FielderFullAttributes => ({
  speed: 50, accel: 50, reaction: v, judgment: v, fielding: v, arm: 50, control: 37, guts: 50, ...over,
});
const stadium = STADIUMS.koshien;
const align = computeDefenseAlignmentPositions(stadium);

/** 同じ打球の並びを、守備力 v の9人で処理させる */
function play(v: number, n: number, over: Partial<FielderFullAttributes> = {}) {
  const launchRng = new Rng('reads-launch');
  const rng = new Rng(`reads-${v}`);
  const batter = createAverageBatter(3);
  const defenseAttrs = Object.fromEntries(ALL_DEFENSE_ROLES.map((r) => [r, attrs(v, over)]));
  return Array.from({ length: n }, () => {
    const launch = samplePhysicalBattedBallLaunch({ batter, pitcherStuff: 50, pitchSpeedKmh: 130, zone: 'CENTER', tactic: 'NORMAL', rng: launchRng });
    const res = resolvePhysicalBattedBall({
      ...launch, stadium, defenseAttrs, batterSpeed: 50, batterAccel: 50, batterReaction: 50, batterBats: 'R', outs: 1,
      bases: { b1: false, b2: false, b3: false }, rng,
    });
    return { launch, res };
  });
}

/** 外野手の頭上を越える飛球・ライナー */
const overhead = (list: ReturnType<typeof play>) => list.filter(({ launch, res }) => {
  const p = res.sim.firstImpactPos;
  const role = launch.sprayAngleDeg < -12 ? 'LF' : launch.sprayAngleDeg > 12 ? 'RF' : 'CF';
  return res.inPlayOutcome !== 'HR' && Math.hypot(p.x, p.z) > Math.hypot(align[role][0], align[role][2]) + 4;
});
const isOut = (o: string): boolean => o.endsWith('OUT');

describe('外野手の追い方', () => {
  it('判断力が低いほど、頭上の打球を読み違えやすく、走り出しも遅い', () => {
    const at = (judgment: number) => ({ judgment, reaction: 50, deeperM: 10, launchAngleDeg: 25 });
    expect(misreadProb(at(20))).toBeGreaterThan(misreadProb(at(50)) + 0.05);
    expect(misreadProb(at(50))).toBeGreaterThan(misreadProb(at(90)) + 0.05);
    expect(readBattedBall(at(20)).delaySec).toBeGreaterThan(readBattedBall(at(90)).delaySec + 0.1);
    // 読み違えると、いったん前（本塁側）へ出る
    const slips = Array.from({ length: 200 }, (_, i) => readBattedBall({ ...at(20), rng: new Rng(`slip-${i}`) })).filter((r) => r.falseM !== 0);
    expect(slips.length).toBeGreaterThan(20);
    expect(slips.every((r) => r.falseM > 0 && r.delaySec > 0.3)).toBe(true);
  });

  it('頭上の打球は、判断力で捕れる割合が変わり、弾んだ直後に追いつくことはほとんどない', () => {
    const [low, mid, high] = [20, 50, 85].map((j) => overhead(play(50, 9000, { judgment: j, reaction: j })));
    const rate = (l: typeof low) => l.filter(({ res }) => isOut(res.inPlayOutcome)).length / l.length;
    expect(rate(low)).toBeLessThan(rate(mid) - 0.03);
    expect(rate(mid)).toBeLessThan(rate(high) - 0.03);
    const hits = mid.filter(({ res }) => !isOut(res.inPlayOutcome) && !res.groundRule);
    const atOnce = hits.filter(({ res }) => res.interceptTimeSec - res.sim.firstImpactTimeSec < 0.5);
    expect(hits.length).toBeGreaterThan(200);
    expect(atOnce.length / hits.length).toBeLessThan(0.12);
  }, 60000);
});

describe('内野手の手の出し方', () => {
  it('飛びついて捕れる割合は守備で変わり、強い打球ほど下がる', () => {
    expect(diveCatchProb(attrs(20), 110)).toBeLessThan(0.45);
    expect(diveCatchProb(attrs(85), 110)).toBeGreaterThan(0.7);
    expect(diveCatchProb(attrs(50), 160)).toBeLessThan(diveCatchProb(attrs(50), 110));
    expect(hardHitCatchProb(attrs(50), 120)).toBe(1);
    expect(hardHitCatchProb(attrs(20), 165)).toBeLessThan(hardHitCatchProb(attrs(85), 165) - 0.05);
  });

  it('飛びつきの失敗と、はじいた打球が実際に起き、下手なチームほど多い', () => {
    const count = (v: number) => {
      const infield = play(v, 5000).map(({ res }) => res).filter((r) => !/F$/.test(r.primaryFielderRole) || (r.diveFielderRole && !/F$/.test(r.diveFielderRole)));
      const got = infield.filter((r) => r.dived && !r.deflected).length;
      const lost = infield.filter((r) => r.diveSec !== undefined || (r.dived && r.deflected)).length;
      return { rate: got / (got + lost), tries: got + lost, deflected: infield.filter((r) => r.deflected && r.primaryFielderRole !== 'P').length };
    };
    const [low, high] = [count(20), count(85)];
    expect(low.tries).toBeGreaterThan(40);
    expect(low.rate).toBeLessThan(0.55);
    expect(high.rate).toBeGreaterThan(low.rate + 0.15);
    expect(low.deflected).toBeGreaterThan(high.deflected);
    expect(high.deflected).toBeGreaterThan(0);
  }, 60000);
});

describe('本塁への返球', () => {
  it('守備の下手なチームほど、横へ大きくそれる（制球が同じでも差がつく）', () => {
    const off = (v: number) => {
      const a = attrs(v);
      const rng = new Rng(`home-${v}`);
      let sum = 0;
      for (let i = 0; i < 1500; i++) {
        const p = planOutfieldReturnThrow({
          retPos: { x: 20, y: 1, z: -62 }, targetBasePos: { x: 0, y: 1, z: 0.2 }, ofRole: 'CF', ofAttrs: a, relaySSAttrs: a, relay2BAttrs: a,
          receiverFielding: v, isDeepChase: false, pressureLevel: 0.78, tagHome: true, rng,
        });
        sum += Math.abs((p.leg2Scatter ?? p.leg1Scatter).sideM);
      }
      return sum / 1500;
    };
    const [low, mid, high] = [off(35), off(50), off(70)];
    expect(low).toBeGreaterThan(1.5);
    expect(low).toBeGreaterThan(mid + 0.3);
    expect(mid).toBeGreaterThan(high + 0.3);
  });
});

describe('グラブを球へ伸ばす腕', () => {
  const make = () => {
    const torso = new THREE.Group();
    const shoulder = new THREE.Group();
    const elbow = new THREE.Group();
    shoulder.position.set(-0.16, 0.38, 0);
    elbow.position.set(0, -0.26, 0);
    torso.add(shoulder);
    shoulder.add(elbow);
    return { torso, shoulder, elbow, bones: { lShoulderBone: shoulder, lElbowBone: elbow } as unknown as FielderRigBones };
  };
  const pose = (x: number, y: number, z: number) => {
    const r = make();
    aimGloveAt(r.bones, new THREE.Vector3(x, y, z), 1);
    r.torso.updateMatrixWorld(true);
    const at = (o: THREE.Object3D, v = new THREE.Vector3()) => o.localToWorld(v);
    return { ...r, s: at(r.shoulder), e: at(r.elbow), h: at(r.elbow, new THREE.Vector3(0, -0.26 * 0.92 - 0.07, 0)) };
  };

  it('届くところの球には、グラブが届く', () => {
    for (const p of [[-0.2, 0.7, 0.3], [-0.45, 0.4, 0.2], [0.05, 0.1, 0.35], [-0.2, 0.0, 0.25], [-0.25, 0.8, 0.1]]) {
      expect(pose(p[0], p[1], p[2]).h.distanceTo(new THREE.Vector3(p[0], p[1], p[2])), p.join()).toBeLessThan(0.02);
    }
  });

  it('ひじは逆へ曲がらず、体の後ろや真上の球でも、腕が裏返らない', () => {
    const rng = new Rng('arm');
    for (let i = 0; i < 2000; i++) {
      const [x, y, z] = [rng.float(-2, 2), rng.float(-0.6, 2.4), rng.float(-2, 2)];
      const { elbow, torso, s, e, h } = pose(x, y, z);
      expect(elbow.rotation.x).toBeLessThanOrEqual(1e-6);
      // 上体から見て、手は背中の後ろへ回らない
      expect(torso.worldToLocal(h.clone()).z).toBeGreaterThan(-0.2);
      // ひじは、肩と手を結ぶ線より上へは出ない（腕がほぼ真上・真下を向くときは、上も下もないので見ない）
      if (Math.hypot(h.x - s.x, h.z - s.z) < 0.5 * h.distanceTo(s)) continue;
      const u = e.clone().sub(s).dot(h.clone().sub(s)) / h.distanceToSquared(s);
      expect(e.y).toBeLessThan(s.y + (h.y - s.y) * u + 0.03);
    }
  });

  it('球が少し動いただけで、腕が急に向きを変えない', () => {
    for (const [x, z] of [[0, 0.3], [-0.5, 0.1], [0.3, 0.4], [-0.2, 0.15]]) {
      for (let y = -0.4; y < 1.8; y += 0.02) {
        expect(pose(x, y, z).e.distanceTo(pose(x, y + 0.02, z).e), `${x},${y},${z}`).toBeLessThan(0.06);
      }
    }
  });
});
