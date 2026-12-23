// 打撃フォームのキーポーズ（下の KEYS）から 96 コマの骨格を計算し、
// public/batting/pose_data_v6.json（正本）の姿勢を書き換える。
// 使い方: node scripts/build-batter-poses.mjs && node scripts/generate-batter-frames.mjs
//
// 座標（右打者のローカル系）: +X = 投手側, +Y = 上, +Z = ホームベース側（構えで胸が向く方向）
// 角度: yaw 0 = +Z を向く, 90 = 投手を向く
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const jsonPath = path.join(root, 'public', 'batting', 'pose_data_v6.json');

// 骨の長さ（m）。batterRig.ts の描画メッシュと走塁フォームの寸法に合わせる
const LEN = { thigh: 0.43, shin: 0.43, upperArm: 0.275, foreArm: 0.255, bat: 0.8 };
const HIP_HALF = 0.095;
const SHOULDER_HALF = 0.17;

// f     : コマ（0始まり。79.5 がインパクト）
// P     : 骨盤中心   pel / chest : 骨盤・胸の向き   lean : 背骨の傾き [X, Z]
// front / rear : 足 [母趾球X, 高さ, 母趾球Z, つま先yaw, 踵上げ角]
// grip  : 両手の位置（胸の座標系: 投手側肩方向, 上, 胸の前）
// bat   : バットの向き [方位, 仰角]。方位は振り出し方向へ単調に増える（360 = ベース側, 450 = 投手側）
// head  : [yaw, 下向き角]
// elL / elR : 肘を張り出す向き（胸の座標系）
const KEYS = [
  { f: 0, name: '構え', P: [-0.07, 0.865, -0.05], pel: -4, chest: -10, lean: [-0.02, 0.2],
    front: [0.17, 0, 0.12, 12, 0], rear: [-0.31, 0, 0.12, 0, 0],
    grip: [-0.2, 0.03, 0.25], bat: [140, 58], head: [72, 4], elL: [0.1, -1, 0.2], elR: [-0.6, -1, -0.2] },
  { f: 14, name: '軸足へ荷重', P: [-0.12, 0.855, -0.055], pel: -9, chest: -15, lean: [-0.01, 0.2],
    front: [0.1, 0.05, 0.13, 8, 22], rear: [-0.31, 0, 0.12, 0, 0],
    grip: [-0.21, 0.035, 0.245], bat: [143, 57], head: [75, 4], elL: [0.1, -1, 0.2], elR: [-0.6, -1, -0.2] },
  { f: 28, name: '前足を上げる', P: [-0.16, 0.86, -0.055], pel: -16, chest: -21, lean: [0.0, 0.19],
    front: [0.0, 0.3, 0.16, 2, 24], rear: [-0.31, 0, 0.12, 0, 0],
    grip: [-0.225, 0.04, 0.24], bat: [148, 56], head: [78, 4], elL: [0.1, -1, 0.2], elR: [-0.7, -1, -0.2] },
  { f: 41, name: 'トップへ引きながら踏み出す', P: [-0.12, 0.835, -0.06], pel: -14, chest: -24, lean: [-0.03, 0.2],
    front: [0.2, 0.15, 0.15, 12, 14], rear: [-0.31, 0, 0.12, 0, 0],
    grip: [-0.245, 0.05, 0.225], bat: [154, 52], head: [80, 5], elL: [0.1, -1, 0.2], elR: [-0.8, -0.9, -0.2] },
  { f: 52, name: '前足着地・割れ', P: [-0.05, 0.79, -0.06], pel: -4, chest: -25, lean: [-0.08, 0.2],
    front: [0.43, 0, 0.13, 32, 4], rear: [-0.31, 0, 0.12, 4, 4],
    grip: [-0.255, 0.05, 0.215], bat: [160, 46], head: [80, 8], elL: [0.1, -1, 0.2], elR: [-0.8, -0.9, -0.2] },
  { f: 60, name: '腰が先に回る', P: [-0.02, 0.785, -0.055], pel: 18, chest: -14, lean: [-0.1, 0.2],
    front: [0.43, 0, 0.13, 34, 0], rear: [-0.3, 0, 0.12, 16, 14],
    grip: [-0.23, -0.01, 0.225], bat: [178, 38], head: [78, 12], elL: [0.2, -1, 0.1], elR: [-0.5, -1, 0] },
  { f: 68, name: '振り出し（肘を畳む）', P: [0.01, 0.79, -0.05], pel: 45, chest: 10, lean: [-0.12, 0.2],
    front: [0.43, 0, 0.13, 36, 0], rear: [-0.28, 0, 0.12, 36, 28],
    grip: [-0.15, -0.13, 0.25], bat: [222, 18], head: [70, 18], elL: [0.3, -1, 0], elR: [-0.3, -1, 0.1] },
  { f: 74, name: 'ヘッドを残して手が前へ', P: [0.03, 0.815, -0.045], pel: 66, chest: 36, lean: [-0.15, 0.19],
    front: [0.43, 0, 0.13, 38, 0], rear: [-0.25, 0, 0.115, 54, 38],
    grip: [-0.06, -0.22, 0.31], bat: [284, -6], head: [60, 23], elL: [0.4, -1, 0], elR: [-0.2, -1, 0.1] },
  { f: 79.5, name: 'インパクト', P: [0.045, 0.85, -0.04], pel: 82, chest: 60, lean: [-0.18, 0.18],
    front: [0.43, 0, 0.13, 40, 0], rear: [-0.2, 0, 0.11, 70, 50],
    grip: [0.02, -0.26, 0.37], bat: [354, -18], head: [50, 27], elL: [0.5, -0.8, 0], elR: [-0.2, -1, 0] },
  { f: 83, name: '両腕を伸ばす', P: [0.05, 0.87, -0.035], pel: 89, chest: 78, lean: [-0.2, 0.15],
    front: [0.43, 0, 0.13, 42, 0], rear: [-0.17, 0, 0.1, 76, 56],
    grip: [0.05, -0.16, 0.395], bat: [425, -4], head: [52, 24], elL: [0.6, -0.8, 0], elR: [-0.2, -1, 0] },
  { f: 87, name: 'フォロースルー', P: [0.06, 0.88, -0.03], pel: 94, chest: 94, lean: [-0.21, 0.1],
    front: [0.43, 0, 0.13, 45, 0], rear: [-0.15, 0, 0.09, 80, 61],
    grip: [0.12, 0.05, 0.37], bat: [495, 30], head: [62, 14], elL: [0.9, -0.6, 0.1], elR: [-0.1, -1, 0.3] },
  { f: 91, name: '振り抜き', P: [0.07, 0.885, -0.03], pel: 97, chest: 104, lean: [-0.21, 0.07],
    front: [0.43, 0, 0.13, 47, 0], rear: [-0.135, 0, 0.085, 83, 65],
    grip: [0.18, 0.16, 0.28], bat: [560, 22], head: [74, 6], elL: [1, -0.3, 0.2], elR: [0, -1, 0.5] },
  { f: 95, name: 'フィニッシュ', P: [0.08, 0.888, -0.03], pel: 99, chest: 109, lean: [-0.2, 0.05],
    front: [0.43, 0, 0.13, 48, 0], rear: [-0.13, 0, 0.08, 85, 67],
    grip: [0.21, 0.22, 0.19], bat: [622, -30], head: [80, 2], elL: [1, -0.1, 0.3], elR: [0, -1, 0.6] },
];

// ---- ベクトル ----
const add = (a, b) => a.map((v, i) => v + b[i]);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const mul = (a, s) => a.map((v) => v * s);
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const len = (a) => Math.hypot(...a);
const nrm = (a) => mul(a, 1 / (len(a) || 1));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const D = Math.PI / 180;

/** root→target を2本の骨で結ぶ中間関節。届かない場合は例外（骨を伸ばして誤魔化さない） */
function joint(rootP, target, l1, l2, hint, label) {
  const d = sub(target, rootP);
  const dl = len(d);
  if (dl > l1 + l2) throw new Error(`${label}: 届かない ${dl.toFixed(3)} > ${(l1 + l2).toFixed(3)}`);
  const u = nrm(d);
  const a = (l1 * l1 - l2 * l2 + dl * dl) / (2 * dl);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  return add(add(rootP, mul(u, a)), mul(nrm(sub(hint, mul(u, dot(hint, u)))), h));
}

/** 単調3次補間（PCHIP）。キー間で行き過ぎず、速度も途切れない */
function pchip(xs, ys, x) {
  const n = xs.length;
  if (x <= xs[0]) return ys[0];
  if (x >= xs[n - 1]) return ys[n - 1];
  const h = [], s = [];
  for (let i = 0; i < n - 1; i++) { h.push(xs[i + 1] - xs[i]); s.push((ys[i + 1] - ys[i]) / h[i]); }
  const m = ys.map((_, i) => {
    if (i === 0 || i === n - 1) return 0;
    if (s[i - 1] * s[i] <= 0) return 0;
    const w1 = 2 * h[i] + h[i - 1], w2 = h[i] + 2 * h[i - 1];
    return (w1 + w2) / (w1 / s[i - 1] + w2 / s[i]);
  });
  let i = 0;
  while (x > xs[i + 1]) i++;
  const t = (x - xs[i]) / h[i], t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h[i] * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h[i] * m[i + 1];
}
const xs = KEYS.map((k) => k.f);
const at = (key, f) => {
  const first = KEYS[0][key];
  if (Array.isArray(first)) return first.map((_, i) => pchip(xs, KEYS.map((k) => k[key][i]), f));
  return pchip(xs, KEYS.map((k) => k[key]), f);
};

function basis(yawDeg, up) {
  const h = [Math.cos(yawDeg * D), 0, -Math.sin(yawDeg * D)];
  const x = nrm(sub(h, mul(up, dot(h, up))));
  return { x, y: up, z: cross(x, up) };
}
const toWorld = (b, v) => add(add(mul(b.x, v[0]), mul(b.y, v[1])), mul(b.z, v[2]));

function foot([bx, by, bz, yaw, pitch]) {
  const h = [Math.sin(yaw * D), 0, Math.cos(yaw * D)];
  const c = Math.cos(pitch * D), s = Math.sin(pitch * D);
  const fwd = [h[0] * c, -s, h[2] * c];
  const n = [h[0] * s, c, h[2] * s];
  const ball = [bx, by, bz];
  return { h, ankle: add(add(ball, mul(fwd, -0.13)), mul(n, 0.085)), toe: add(add(ball, mul(fwd, 0.06)), mul(n, 0.03)) };
}

function solve(f) {
  const P = at('P', f), pel = at('pel', f), chest = at('chest', f), lean = at('lean', f);
  const up = nrm([lean[0], 1, lean[1]]);
  const pb = basis(pel, nrm([lean[0] * 0.4, 1, lean[1] * 0.4]));
  const cb = basis(chest, up);
  const sc = add(P, mul(up, 0.46));
  const j = { pelvis: P, abdomen: add(P, mul(up, 0.19)), chest: add(P, mul(up, 0.36)), neck: add(P, mul(up, 0.53)), head: add(P, mul(up, 0.67)) };
  j.hip_L = add(P, add(mul(pb.x, HIP_HALF), [0, -0.03, 0]));
  j.hip_R = add(P, add(mul(pb.x, -HIP_HALF), [0, -0.03, 0]));
  j.shoulder_L = add(sc, mul(cb.x, SHOULDER_HALF));
  j.shoulder_R = add(sc, mul(cb.x, -SHOULDER_HALF));

  const fl = foot(at('front', f)), fr = foot(at('rear', f));
  // 膝は「つま先」と「骨盤の正面」の間へ曲がる（外へ開かせない＝ガニ股にしない）
  j.ankle_L = fl.ankle; j.toe_L = fl.toe; j.ankle_R = fr.ankle; j.toe_R = fr.toe;
  j.knee_L = joint(j.hip_L, j.ankle_L, LEN.thigh, LEN.shin, add(mul(fl.h, 0.65), mul(pb.z, 0.35)), `f${f} 前脚`);
  j.knee_R = joint(j.hip_R, j.ankle_R, LEN.thigh, LEN.shin, add(mul(fr.h, 0.5), mul(pb.z, 0.5)), `f${f} 後脚`);

  const [az, el] = at('bat', f);
  const dir = [Math.sin(az * D) * Math.cos(el * D), Math.sin(el * D), Math.cos(az * D) * Math.cos(el * D)];
  const grip = add(sc, toWorld(cb, at('grip', f)));
  j.grip = grip;
  j.bat_tip = add(grip, mul(dir, LEN.bat));
  j.wrist_R = add(grip, mul(dir, 0.042)); // 右手がヘッド寄り、左手がノブ寄り
  j.wrist_L = add(grip, mul(dir, -0.038));
  j.elbow_L = joint(j.shoulder_L, j.wrist_L, LEN.upperArm, LEN.foreArm, toWorld(cb, at('elL', f)), `f${f} 左腕`);
  j.elbow_R = joint(j.shoulder_R, j.wrist_R, LEN.upperArm, LEN.foreArm, toWorld(cb, at('elR', f)), `f${f} 右腕`);
  const head = at('head', f);
  return { j, dir, pel, chest, head };
}

const angle = (a, b, c) => Math.acos(Math.max(-1, Math.min(1, dot(nrm(sub(a, b)), nrm(sub(c, b)))))) / D;
const r = (v, n = 5) => Math.round(v * 10 ** n) / 10 ** n;

const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
if (data.frames?.length !== 96) throw new Error('frames は96コマであること');
const failures = [];
data.frames.forEach((fr, f) => {
  let s;
  try { s = solve(f); } catch (e) { failures.push(e.message); return; }
  const { j, dir } = s;
  const key = [...KEYS].reverse().find((k) => k.f <= f + 0.5);
  fr.phase = key.name;
  fr.action = key.name;
  fr.rotations_deg = {
    pelvis_open: r(s.pel, 3), chest_open: r(s.chest, 3), thorax_pelvis_separation: r(s.chest - s.pel, 3),
    head_look_change: r(s.head[0] - KEYS[0].head[0], 3), head_yaw: r(s.head[0], 3), head_pitch: r(s.head[1], 3),
  };
  fr.contact = {
    left_foot_lift_cm: r(at('front', f)[1] * 100, 1),
    right_heel_lift_cm: r((j.ankle_R[1] - 0.085) * 100, 1),
    description: '',
  };
  fr.bat.length_cm = LEN.bat * 100;
  fr.bat.direction_world_xyz = dir.map((v) => r(v));
  fr.bat.projected_length_px = r(Math.hypot(dir[0], dir[1]) * LEN.bat * 352, 2);
  fr.joint_angles_3d_deg = {
    elbow_L: r(angle(j.shoulder_L, j.elbow_L, j.wrist_L), 2), elbow_R: r(angle(j.shoulder_R, j.elbow_R, j.wrist_R), 2),
    knee_L: r(angle(j.hip_L, j.knee_L, j.ankle_L), 2), knee_R: r(angle(j.hip_R, j.knee_R, j.ankle_R), 2),
  };
  fr.joints_world_m = Object.fromEntries(Object.entries(j).map(([k, v]) => [k, v.map((n) => r(n))]));
  fr.joints_screen_px = Object.fromEntries(Object.entries(j).map(([k, v]) => [k, [r(352 * v[0] + 800, 2), r(821 - 352 * v[1], 2)]]));
});
if (failures.length) { console.error(failures.join('\n')); process.exit(1); }

data.metadata.impact_frame = 80;
data.metadata.source = 'scripts/build-batter-poses.mjs の KEYS（写真・動画を目視で参考にしたキーポーズ。実測値ではない）';
delete data.metadata.pose_source_note;
delete data.metadata.keyframes_v5;
data.segment_lengths_m = {
  upper_arm_L: LEN.upperArm, lower_arm_L: LEN.foreArm, upper_arm_R: LEN.upperArm, lower_arm_R: LEN.foreArm,
  thigh_L: LEN.thigh, shin_L: LEN.shin, thigh_R: LEN.thigh, shin_R: LEN.shin, bat: LEN.bat,
};
fs.writeFileSync(jsonPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
for (const k of KEYS) {
  const a = data.frames[Math.round(k.f)].joint_angles_3d_deg;
  console.log(String(k.f).padStart(5), k.name, `膝 前${a.knee_L.toFixed(0)} 後${a.knee_R.toFixed(0)} / 肘 左${a.elbow_L.toFixed(0)} 右${a.elbow_R.toFixed(0)}`);
}
