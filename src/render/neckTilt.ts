/** 首の角度の直し。首の付け根から傾けて、頭の位置ごと動かす。投球・打撃・走塁で共通 */
import * as THREE from 'three';

const DEG = Math.PI / 180;
/** 傾けられる角度（度）と、首を伸び縮みさせられる長さ（cm） */
export const NECK_TILT_MAX = 50;
export const NECK_UP_MAX = 5;
const clamp = (n: number, max: number) => Math.max(-max, Math.min(max, n));

/** [前へ, 横（+X の側）へ, 上へ cm] から、傾きと伸び (m) を求める。直しが無ければ null */
export function neckTilt(v: number[]): { q: THREE.Quaternion; up: number } | null {
  if (v.every((n) => Math.abs(n) < 1e-6)) return null;
  const [ahead, side] = [clamp(v[0], NECK_TILT_MAX) * DEG, clamp(v[1], NECK_TILT_MAX) * DEG];
  const dir = new THREE.Vector3(Math.tan(side), 1, Math.tan(ahead)).normalize();
  return { q: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir), up: clamp(v[2], NECK_UP_MAX) / 100 };
}

/** 首を turn だけ傾けたあとの頭の向き。頭もいっしょに傾くが、顔を向けている先は変えない */
export function keepGaze(head: THREE.Quaternion, turn: THREE.Quaternion): THREE.Quaternion {
  const gaze = new THREE.Vector3(0, 0, 1).applyQuaternion(head);
  const back = new THREE.Quaternion().setFromUnitVectors(gaze.clone().applyQuaternion(turn), gaze);
  return back.multiply(turn).multiply(head);
}

/** 投手の立つ所（本塁へ向かって +Z）から見た、捕手のミットの場所。試合のマウンドの位置（0.12, 0.25, -18.44）に合わせてある */
export const CATCHER_FROM_PITCHER: Readonly<THREE.Vector3> = new THREE.Vector3(-0.12, 0.9, 18.44 + 1.2);

/** 体に対して顔を横へ向けられる限界（度）。上体のひねりも含む */
export const HEAD_TURN_MAX = 95;
/** 投手の「顔の向き」の直しで、捕手から目を離してよい角度（度）。構えでは大きく、前足が着いてからは小さい */
export const GAZE_OFF_MAX = { SET: 75, THROW: 35 } as const;
const smooth = (x: number) => { const u = Math.max(0, Math.min(1, x)); return u * u * (3 - 2 * u); };

/** 顔が体の正面から左右に何度それているか */
export const headTurnDeg = (head: THREE.Quaternion, neck: THREE.Quaternion): number => {
  const z = new THREE.Vector3(0, 0, 1).applyQuaternion(head).applyQuaternion(neck);
  return Math.atan2(z.x, z.z) / DEG;
};

/**
 * 投手の頭の向き。捕手を見る向き gaze に「顔の向き」の直し edit を足す。
 * 直しは、首が回る範囲と、捕手から目を離しすぎない範囲に収まるところまで弱める。
 */
export function pitcherHead(gaze: THREE.Quaternion, edit: THREE.Quaternion, neck: THREE.Quaternion, phase: number): THREE.Quaternion {
  const angle = new THREE.Quaternion().angleTo(edit) / DEG;
  if (angle < 1e-6) return gaze.clone();
  const max = GAZE_OFF_MAX.SET + (GAZE_OFF_MAX.THROW - GAZE_OFF_MAX.SET) * smooth((phase - 0.5) / 0.13);
  const at = (k: number) => gaze.clone().multiply(new THREE.Quaternion().slerp(edit, k));
  const fits = (k: number) => Math.abs(headTurnDeg(at(k), neck)) <= HEAD_TURN_MAX;
  const top = Math.min(1, max / angle);
  if (fits(top)) return at(top);
  let [lo, hi] = [0, top];
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) lo = mid;
    else hi = mid;
  }
  return at(lo);
}
