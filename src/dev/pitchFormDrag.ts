/** フォーム編集で、関節をつかんで動かした先から角度を求める。座標はすべてリグ座標（投球腕側が +X） */
import * as THREE from 'three';
import type { PitchingFormType } from '../render/matchPlayers';
import { editAngles, editQuat, type JointId, type JointValues } from '../render/pitchFormEdit';
import { FOREARM, limbQuat, samplePitcherPose, SHIN, THIGH, twoBone, UPPER_ARM, type PitcherPose } from '../render/pitcherMotion';
import { NECK_ROOT } from '../render/pitcherMotion';
import { NECK_TILT_MAX } from '../render/neckTilt';
import { solveDrag } from './solveDrag';

type Values = Record<JointId, number[]>;
const DEG = Math.PI / 180;
const X = new THREE.Vector3(1, 0, 0);
const rotX = (a: number) => new THREE.Quaternion().setFromAxisAngle(X, a);
const at = (o: THREE.Vector3, q: THREE.Quaternion, x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyQuaternion(q).add(o);
const round = (v: number[]) => v.map((n) => Math.round(n * 100) / 100);

export interface Skeleton {
  chestQ: THREE.Quaternion;
  spine: THREE.Vector3;
  points: Record<JointId, THREE.Vector3>;
  hips: { pivot: THREE.Vector3; stride: THREE.Vector3 };
  /** 足裏の、かかと側とつま先側の高さ（低いほう） */
  soles: { pivot: number; stride: number };
}

/** 頭の付け根。首は胴の NECK_ROOT の高さから傾く（matchPlayers の投手のリグと合わせる） */
function neckTop(p: PitcherPose, spine: THREE.Vector3, chestQ: THREE.Quaternion): THREE.Vector3 {
  const neck = new THREE.Vector3(0, 0.53 - NECK_ROOT + p.neckUp, 0).applyQuaternion(p.neckQ);
  return neck.add(new THREE.Vector3(0, NECK_ROOT, 0)).applyQuaternion(chestQ).add(spine);
}

export function skeletonOf(p: PitcherPose): Skeleton {
  const chestQ = p.pelvisQ.clone().multiply(p.spineQ);
  const spine = at(p.pelvisPos, p.pelvisQ, 0, 0.09, 0);
  const arm = (pos: THREE.Vector3, q: THREE.Quaternion, flex: number) => {
    const shoulder = at(spine, chestQ, pos.x, pos.y, pos.z);
    const upper = chestQ.clone().multiply(q);
    const elbow = at(shoulder, upper, 0, -UPPER_ARM, 0);
    return { shoulder, elbow, wrist: at(elbow, upper.multiply(rotX(flex)), 0, -FOREARM, 0) };
  };
  const leg = (side: number, q: THREE.Quaternion, flex: number, ankleQ: THREE.Quaternion) => {
    const hip = at(p.pelvisPos, p.pelvisQ, 0.084 * side, -0.04, 0);
    const thigh = p.pelvisQ.clone().multiply(q);
    const knee = at(hip, thigh, 0, -THIGH, 0);
    const shin = thigh.multiply(rotX(flex));
    const ankle = at(knee, shin, 0, -SHIN, 0);
    const foot = shin.multiply(ankleQ);
    return { hip, knee, ankle, sole: Math.min(at(ankle, foot, 0, -0.053, 0.11).y, at(ankle, foot, 0, -0.053, -0.05).y) };
  };
  const ball = arm(p.ballShoulderPos, p.ballShoulderQ, p.ballElbow);
  const glove = arm(p.gloveShoulderPos, p.gloveShoulderQ, p.gloveElbow);
  const pivot = leg(1, p.pivotHipQ, p.pivotKnee, p.pivotAnkleQ);
  const stride = leg(-1, p.strideHipQ, p.strideKnee, p.strideAnkleQ);
  return {
    chestQ, spine,
    points: {
      neckBase: neckTop(p, spine, chestQ), neck: at(spine, chestQ, 0, 0.66, 0), torso: at(spine, chestQ, 0, 0.24, 0), waist: p.pelvisPos.clone(),
      ballShoulder: ball.shoulder, ballElbow: ball.elbow, ballWrist: ball.wrist,
      gloveShoulder: glove.shoulder, gloveElbow: glove.elbow, gloveWrist: glove.wrist,
      pivotKnee: pivot.knee, pivotAnkle: pivot.ankle, strideKnee: stride.knee, strideAnkle: stride.ankle,
    },
    hips: { pivot: pivot.hip, stride: stride.hip },
    soles: { pivot: pivot.sole, stride: stride.sole },
  };
}

/** 骨の向きを from から to へ最短で回す */
const turn = (from: THREE.Vector3, to: THREE.Vector3) =>
  new THREE.Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize());
const diff = (base: THREE.Quaternion, want: THREE.Quaternion) => round(editAngles(base.clone().invert().multiply(want)));

/**
 * joint を target へ動かすときに変わる値。
 * - 腰：体ごと動く（足は残る）　- 肩：上体が傾く　- ひじ：腕を付け根から振る　- 手首：肩とひじで合わせる
 * - ひざ：足が地面にあれば足を残してひざの向きを、浮いていればももごと動かす　- 足首：ももとひざで合わせる
 */
export function dragJoint(
  form: PitchingFormType, t: number, now: Values, joint: JointId, target: THREE.Vector3,
): JointValues {
  const pose = samplePitcherPose(form, t, {}, now);
  const sk = skeletonOf(pose);
  const from = sk.points[joint];

  if (joint === 'waist') {
    const d = target.clone().sub(from).multiplyScalar(100);
    return { waist: round([now.waist[0], now.waist[1], now.waist[2], now.waist[3] + d.x, now.waist[4] + d.y, now.waist[5] + d.z]) };
  }
  if (joint === 'torso' || joint === 'ballShoulder' || joint === 'gloveShoulder') {
    const chest = turn(from.clone().sub(sk.spine), target.clone().sub(sk.spine)).multiply(sk.chestQ);
    const base = pose.spineQ.clone().multiply(editQuat(now.torso).invert());
    return { torso: diff(base, pose.pelvisQ.clone().invert().multiply(chest)) };
  }
  if (joint === 'neck') return {};
  if (joint === 'neckBase') {
    const point = (n: number[]) => skeletonOf(samplePitcherPose(form, t, {}, { ...now, neckBase: n })).points.neckBase;
    return { neckBase: solveDrag(point, now.neckBase, [0, 1], target, NECK_TILT_MAX) };
  }

  if (joint === 'ballElbow' || joint === 'gloveElbow' || joint === 'ballWrist' || joint === 'gloveWrist') {
    const side = joint.startsWith('ball') ? 'ball' : 'glove';
    const S = `${side}Shoulder` as const;
    const E = `${side}Elbow` as const;
    const q = side === 'ball' ? pose.ballShoulderQ : pose.gloveShoulderQ;
    const base = q.clone().multiply(editQuat(now[S]).invert());
    const inv = sk.chestQ.clone().invert();
    const elbow = sk.points[E].clone().sub(sk.points[S]).applyQuaternion(inv);
    const to = target.clone().sub(sk.points[S]).applyQuaternion(inv);
    if (joint === E) return { [S]: diff(base, turn(elbow, to).multiply(q)) };
    const { upper, lower } = twoBone(to, UPPER_ARM, FOREARM, elbow);
    const r = limbQuat(upper, lower, new THREE.Vector3(0, 0, 1), 1);
    const straight = samplePitcherPose(form, t, {}, { ...now, [E]: [0] });
    const flex = side === 'ball' ? straight.ballElbow : straight.gloveElbow;
    return { [S]: diff(base, r.q), [E]: round([(flex - r.flex) / DEG]) };
  }

  const side = joint.startsWith('pivot') ? 'pivot' : 'stride';
  const K = `${side}Knee` as const;
  const A = `${side}Ankle` as const;
  const base = samplePitcherPose(form, t, {}, { ...now, [K]: [0, 0, 0, 0], [A]: [0, 0, 0] });
  const of = (p: PitcherPose) => side === 'pivot'
    ? { hip: p.pivotHipQ, knee: p.pivotKnee, ankle: p.pivotAnkleQ }
    : { hip: p.strideHipQ, knee: p.strideKnee, ankle: p.strideAnkleQ };
  const cur = of(pose);
  const b = of(base);
  const hip = sk.hips[side];
  const thigh = pose.pelvisQ.clone().multiply(cur.hip);
  const kneeDir = sk.points[K].clone().sub(hip);
  const unpelvis = pose.pelvisQ.clone().invert();
  if (joint === K && sk.soles[side] > 0.06) {
    const want = turn(kneeDir, target.clone().sub(hip)).multiply(thigh);
    return { [K]: [...diff(b.hip, unpelvis.multiply(want)), now[K][3]] };
  }
  const ankle = (joint === A ? target : sk.points[A]).clone().sub(hip);
  const hint = joint === A ? kneeDir : target.clone().sub(hip);
  const { upper, lower } = twoBone(ankle, THIGH, SHIN, hint);
  const r = limbQuat(upper, lower, hint, -1);
  // 足の裏の向きは変えない
  const footQ = thigh.multiply(rotX(cur.knee)).multiply(cur.ankle);
  const shin = r.q.clone().multiply(rotX(r.flex));
  return {
    [K]: [...diff(b.hip, unpelvis.multiply(r.q)), ...round([(r.flex - b.knee) / DEG])],
    [A]: diff(b.ankle, shin.invert().multiply(footQ)),
  };
}
