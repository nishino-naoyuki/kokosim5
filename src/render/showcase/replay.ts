import { swingPhaseAt } from '../../match/checkSwing';

/** 打った瞬間のスロー再生。どこを何倍の遅さで見せるかと、その時刻の打者・球の位置を出す（Three.js には依存しない） */

/** 投球と打球の、実際の値 */
export interface ReplayHit {
  /** 投げてから当たるまでの秒 */
  flightSec: number;
  /** 当たる瞬間を 0 とした時刻の、投球の位置。x は一塁側が正、y は高さ、z は投手側が負 */
  pitchAt: (sec: number) => { x: number; y: number; z: number };
  exitKmh: number;
  launchDeg: number;
  /** 左翼側が負 */
  sprayDeg: number;
}

/** [ここまで（当たる瞬間が 0）, 速さ（1 で実際の速さ）]。当たる前後だけ、さらに遅くする */
const PACE: readonly (readonly [to: number, speed: number])[] = [[-0.05, 0.26], [0.025, 0.045], [0.4, 0.26]];
const FROM = -0.46;
/** 再生にかかる秒 */
export const REPLAY_SEC = PACE.reduce((a, [to, speed], i) => a + (to - (i ? PACE[i - 1][0] : FROM)) / speed, 0);
/** 再生を始めて t 秒後に映っている、実際の時刻（当たる瞬間が 0） */
export function replayAt(t: number): number {
  let [left, at] = [Math.max(0, t), FROM];
  for (const [to, speed] of PACE) {
    const need = (to - at) / speed;
    if (left <= need) return at + left * speed;
    left -= need;
    at = to;
  }
  return at;
}
/** 打者の動きの位置。当たるまでも、振り抜きも、試合の画面と同じ */
export const swingAt = (sec: number, flightSec: number): number =>
  (sec <= 0 ? swingPhaseAt(Math.max(0, 1 + sec / flightSec)) : 0.8368 + (1 - (1 - Math.min(1, sec / 0.38)) ** 2) * (1 - 0.8368));
/** 球の位置。当たったあとは、実際の打球の速さ・角度・方向で飛び出す。まだ投げていなければ null */
export function replayBall(h: ReplayHit, sec: number): { x: number; y: number; z: number } | null {
  if (sec < -h.flightSec) return null;
  if (sec <= 0) return h.pitchAt(sec);
  const from = h.pitchAt(0);
  const [v, up, side] = [h.exitKmh / 3.6, (h.launchDeg * Math.PI) / 180, (h.sprayDeg * Math.PI) / 180];
  const flat = v * Math.cos(up) * sec;
  return { x: from.x + flat * Math.sin(side), y: from.y + v * Math.sin(up) * sec - 4.9 * sec * sec, z: from.z - flat * Math.cos(side) };
}
/**
 * 球がバットの芯 spot に届くところを、当たる瞬間（0）に合わせる。
 * 計算上の到達点はホームベースの上で、バットが当たるのはその少し奥なので、球をその分だけ（100分の1秒ほど）長く飛ばす。左右と高さの残りは数cm
 */
export function meetBat(h: ReplayHit, spot: { x: number; y: number; z: number }): ReplayHit {
  const at = h.pitchAt(0);
  const more = (spot.z - at.z) / ((h.pitchAt(0.002).z - at.z) / 0.002);
  const end = h.pitchAt(more);
  const [dx, dy] = [spot.x - end.x, spot.y - end.y];
  const flightSec = h.flightSec + more;
  return { ...h, flightSec, pitchAt: (sec) => { const p = h.pitchAt(sec + more); const w = Math.max(0, 1 + sec / flightSec); return { x: p.x + dx * w, y: p.y + dy * w, z: p.z }; } };
}
/** 試合の1球がないとき（確認用のページ）の見本 */
export const SAMPLE_HIT: ReplayHit = { flightSec: 0.47, pitchAt: (sec) => ({ x: 0.05, y: 0.82 - sec * 1.9, z: -0.25 + sec * 36.5 }), exitKmh: 158, launchDeg: 28, sprayDeg: -14 };
