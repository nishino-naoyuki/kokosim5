/**
 * 試合が終わったあとの場面の段取り。
 *   TOUCH ：マウンドの前に投手・捕手・内野手が集まり、1人ずつグラブを合わせて、最後に全員で合わせる
 *   GATHER：優勝。守っていた9人とベンチの仲間がマウンドに集まって跳ねる
 * 見た目だけのもので、試合の計算には関わらない。
 */
import type { P2 } from './playDirector';

export type GameSetKind = 'TOUCH' | 'GATHER';
export interface GameSetMan { id: string; from: P2; via?: P2 }
export interface GameSetStop {
  id: string;
  path: P2[];
  /** 立つ所 */
  to: P2;
  goSec: number;
  mps: number;
  arriveSec: number;
  /** 投手とグラブを合わせる時刻（TOUCH だけ） */
  touchSec?: number;
}
export interface GameSetPlan { center: P2; pitcher: GameSetStop; men: GameSetStop[]; allSec: number; totalSec: number }

const TOUCH_AT: P2 = { x: 0, z: -14.4 };
const RAMP_SEC = 0.35;
const lengthOf = (path: P2[]) => path.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - path[i].x, p.z - path[i].z), 0);

/** 道の上の、sec 秒後の位置。止まり際はゆるめる */
export function walkAlong(stop: Pick<GameSetStop, 'path' | 'goSec' | 'arriveSec'>, sec: number): { x: number; z: number; dx: number; dz: number; speed: number } {
  const { path } = stop;
  const d = lengthOf(path);
  const T = Math.max(1e-3, stop.arriveSec - stop.goSec);
  const u = Math.max(0, Math.min(T, sec - stop.goSec));
  const ramp = Math.min(RAMP_SEC, T / 2);
  const top = d / (T - ramp);
  const speed = u < ramp ? (top * u) / ramp : u > T - ramp ? (top * (T - u)) / ramp : top;
  let left = u < ramp ? (speed * u) / 2 : u > T - ramp ? d - (speed * (T - u)) / 2 : top * (u - ramp / 2);
  let i = 0;
  while (i < path.length - 2) {
    const len = Math.hypot(path[i + 1].x - path[i].x, path[i + 1].z - path[i].z);
    if (left <= len) break;
    left -= len;
    i++;
  }
  const [a, b] = [path[i], path[i + 1]];
  const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  return { x: a.x + ((b.x - a.x) * left) / len, z: a.z + ((b.z - a.z) * left) / len, dx: b.x - a.x, dz: b.z - a.z, speed };
}

const stopOf = (m: GameSetMan, to: P2, goSec: number, mps: number): GameSetStop => {
  const path = m.via ? [m.from, m.via, to] : [m.from, to];
  return { id: m.id, path, to, goSec, mps, arriveSec: goSec + lengthOf(path) / mps + RAMP_SEC };
};

/** 来る方向の順に、輪の空いている所へ割り当てる（すれ違わないように） */
function assign(men: GameSetMan[], center: P2, slots: number[], radius: number): P2[] {
  const angle = (p: P2) => Math.atan2(p.x - center.x, p.z - center.z);
  const order = men.map((_, i) => i).sort((a, b) => angle(men[a].via ?? men[a].from) - angle(men[b].via ?? men[b].from));
  const spots = [...slots].sort((a, b) => a - b);
  const out: P2[] = [];
  order.forEach((who, k) => {
    out[who] = { x: center.x + Math.sin(spots[k]) * radius, z: center.z + Math.cos(spots[k]) * radius };
  });
  return out;
}
/** 半径のそろった輪に n 人。shift で全体を回す */
const evenly = (n: number, shift = 0): number[] => Array.from({ length: n }, (_, i) => {
  const a = ((i + 0.5) / n) * Math.PI * 2 - Math.PI + shift;
  return Math.atan2(Math.sin(a), Math.cos(a));
});

export function planGameSet(kind: GameSetKind, pitcher: P2, inner: GameSetMan[], outer: GameSetMan[]): GameSetPlan {
  if (kind === 'TOUCH') {
    const center = TOUCH_AT;
    const spots = assign(inner, center, evenly(inner.length), 0.92);
    const men = inner.map((m, i) => stopOf(m, spots[i], 0.45, 5.4));
    let prev = -Infinity;
    for (const s of [...men].sort((a, b) => a.arriveSec - b.arriveSec)) prev = s.touchSec = Math.max(s.arriveSec + 0.2, prev + 0.62);
    const allSec = prev + 1.15;
    return { center, pitcher: stopOf({ id: 'P', from: pitcher }, center, 0.5, 1.9), men, allSec, totalSec: allSec + 1.7 };
  }
  const center = { x: pitcher.x, z: pitcher.z + 0.1 };
  const near = assign(inner, center, evenly(inner.length), 0.95);
  const far = assign(outer, center, evenly(outer.length, 0.2), 1.85);
  const men = [...inner.map((m, i) => stopOf(m, near[i], 0.25, 6)), ...outer.map((m, i) => stopOf(m, far[i], 0.3, 7.2))];
  const allSec = Math.max(...men.map((m) => m.arriveSec));
  return { center, pitcher: { id: 'P', path: [pitcher, pitcher], to: pitcher, goSec: 0, mps: 0, arriveSec: 0 }, men, allSec, totalSec: allSec + 4.2 };
}

/** 跳ねる高さ 0〜1 と、しゃがみ具合 0〜1。人ごとにずらす */
export function jumpAt(t: number, k: number): { air: number; dip: number } {
  const c = (((t / 0.62 + k * 0.37) % 1) + 1) % 1;
  if (c < 0.62) {
    const u = c / 0.62;
    return { air: 4 * u * (1 - u), dip: 0 };
  }
  return { air: 0, dip: Math.sin(((c - 0.62) / 0.38) * Math.PI) };
}
