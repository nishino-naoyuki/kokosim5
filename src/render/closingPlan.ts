/**
 * 試合終了の整列の段取り（いつ、だれが、どこにいるか）を決める純粋計算モジュール。Three.js には依存しない。
 *   並ぶ → 球審が「ゲーム」と告げる → 全員で礼 → 何組かだけが歩み寄って握手（ほかの選手は、そのままベンチへ）
 *   → 握手を終えた選手も引きあげ、投手どうしは残って言葉をかわす
 * サヨナラでは、その前に、勝った側の輪と、立ち上がれない負けた側を見せる。
 */
import type { P2 } from './playDirector';
import { LINE_ORDER, lineSlot, MIRROR, planWalk, roundedPath, sampleWalk, type MoveSample, type Side, type Walk } from './openingPlan';

export type ClosingTeam = 'A' | 'B';
export interface ClosingPlan {
  /** サヨナラの場面から、整列へ切り替える時刻（サヨナラでなければ 0） */
  introSec: number;
  linedUpSec: number;
  /** 球審が告げる・礼を始める・歩み寄る・手を握る・手を放す・終わる */
  callSec: number;
  bowSec: number;
  stepSec: number;
  shakeSec: number;
  releaseSec: number;
  /** 投手どうしが話し終える */
  talkEndSec: number;
  endSec: number;
  men: ClosingMan[];
}
export interface ClosingMan {
  team: ClosingTeam;
  won: boolean;
  role: string;
  /** 本塁に近いほうが 0 */
  slot: number;
  /** 手を握ってから放すまで。握手をしない選手は null */
  shake: { from: number; to: number } | null;
  /** 握手のあと、相手の投手と話す */
  talks: boolean;
  at: (sec: number) => MoveSample;
}

/** 礼の長さ（下げる・止める・上げる）。試合前より深く長い */
const BOW = { down: 0.55, hold: 1.5, up: 0.7 };
export const WALKOFF_SEC = 6.4;
/** 握手のときの、列の中心からの距離 */
export const SHAKE_X_M = 0.37;
/** 手を握る高さ */
export const SHAKE_Y_M = 0.98;
const ACCEL = 4.5;
/** 投手の並ぶ所。両校とも同じなので、向かい合う */
export const ACE_SLOT = LINE_ORDER.indexOf('P');
/** 握手をする組の、歩み寄る遅れと握っている長さ（秒）。全員ではなく何組かだけで、始まりも終わりもそろわない */
const SHAKERS: Partial<Record<number, { late: number; hold: number }>> = { 1: { late: 0.3, hold: 1.5 }, 2: { late: 0.95, hold: 1.2 }, [ACE_SLOT]: { late: 0, hold: 2.7 }, 6: { late: 0.25, hold: 1.4 }, 7: { late: 0.7, hold: 0.9 } };
/** 勝った側は、校歌に並ぶまで、列の少し後ろで待つ */
const WAIT_X_M = 3;
/** 話す間の、列の中心からの距離。勝った側の手が、相手の肩に届く */
const TALK_X_M = 0.34;

const ease = (v: number): number => {
  const c = Math.max(0, Math.min(1, v));
  return c * c * (3 - 2 * c);
};
export function closingBow(plan: ClosingPlan, sec: number): number {
  const t = sec - plan.bowSec;
  return ease(t / BOW.down) * (1 - ease((t - BOW.down - BOW.hold) / BOW.up));
}
/** 手を差し出している度合い 0〜1。握手をしない選手は、いつも 0 */
export const shakeAmount = ({ shake }: Pick<ClosingMan, 'shake'>, sec: number): number => (shake ? ease((sec - shake.from + 0.35) / 0.35) * (1 - ease((sec - shake.to) / 0.35)) : 0);

/** サヨナラのときに、負けた側の選手がいる所。外野手は遠いので出さない */
const LEFT_AT: Record<string, P2> = { P: { x: 0.2, z: -16.9 }, C: { x: 1.5, z: -3.6 }, '1B': { x: 9.5, z: -20 }, '2B': { x: 5.6, z: -26.5 }, SS: { x: -4.6, z: -25 }, '3B': { x: -8.5, z: -19 } };
/** 勝った側が本塁の前で跳ねる輪 */
const RING: P2 = { x: -0.6, z: -1.6 };

const still = (p: P2, to: P2): MoveSample => {
  const len = Math.hypot(to.x - p.x, to.z - p.z) || 1;
  return { ...p, dirX: (to.x - p.x) / len, dirZ: (to.z - p.z) / len, speedMps: 0 };
};

export function planClosing(winner: ClosingTeam, walkOff: boolean): ClosingPlan {
  const introSec = walkOff ? WALKOFF_SEC : 0;
  const line: { team: ClosingTeam; role: string; slot: number; side: Side; walk: Walk; start: number }[] = [];
  for (const team of ['B', 'A'] as const) {
    const side: Side = team === 'B' ? 1 : -1;
    const lost = team !== winner;
    LINE_ORDER.forEach((r, slot) => {
      const to = lineSlot(side, slot);
      const from = { x: to.x + side * 7.5, z: to.z - 1.2 };
      line.push({ team, side, slot, role: side > 0 ? r : MIRROR[r] ?? r, walk: planWalk(roundedPath([from, to], []), lost && walkOff ? 3 : 4.6, ACCEL), start: introSec + ((slot * 7) % 4) * 0.09 });
    });
  }
  const linedUpSec = Math.max(...line.map((l) => l.start + l.walk.durSec));
  const callSec = linedUpSec + 0.35;
  const bowSec = callSec + 1.25;
  const stepSec = bowSec + BOW.down + BOW.hold + BOW.up + 0.15;
  const shakeSec = stepSec + 1.55;
  const releaseSec = shakeSec + 2.7;
  const talkEndSec = releaseSec + 3.6;
  const endSec = talkEndSec + 0.5;
  const men = line.map((l, i): ClosingMan => {
    const won = l.team === winner;
    const home = lineSlot(l.side, l.slot);
    const meet = { x: l.side * SHAKE_X_M, z: home.z };
    const near = planWalk(roundedPath([home, meet], []), 1.5, 2.2);
    const pair = SHAKERS[l.slot];
    const shake = pair ? { from: shakeSec + pair.late, to: shakeSec + pair.late + pair.hold } : null;
    const talks = l.slot === ACE_SLOT;
    // 負けた側から引きあげる。握手をしない選手は礼のあと、した選手は手を放してから。列の端の選手は、先に走り出す
    const away = !won && l.slot === 8 ? { to: 11, mps: 4.2 } : { to: won ? WAIT_X_M : 9, mps: won ? 1.4 : 1.9 };
    const leave = planWalk(roundedPath([shake ? meet : home, { x: l.side * away.to, z: home.z }], []), away.mps, 2.4);
    const leaveSec = shake ? shake.to + 0.35 : stepSec + (l.slot === 8 ? 0.3 : 0.8 + ((l.slot * 5) % 4) * 0.55) + (won ? 0.5 : 0);
    // 勝った側は輪、負けた側は打球を見送った所
    const a = (l.slot / 9) * Math.PI * 2;
    const early: P2 | null = won ? { x: RING.x + Math.sin(a) * (1 + (i % 2) * 0.75), z: RING.z + Math.cos(a) * (1 + (i % 2) * 0.75) } : LEFT_AT[l.role] ?? null;
    // 捕手は、うずくまる投手のところへ歩いて行く
    const help = !won && l.role === 'C' && early ? planWalk(roundedPath([early, { x: 0.95, z: LEFT_AT.P.z + 0.25 }], []), 3.6, 3) : null;
    return {
      team: l.team, won, role: l.role, slot: l.slot, shake, talks,
      at(sec) {
        if (sec < introSec) {
          if (!early) return still({ x: l.side * 60, z: -70 }, RING);
          if (help) {
            const m = sampleWalk(help, sec - 0.4);
            return sec - 0.4 > help.durSec ? still(m, LEFT_AT.P) : m;
          }
          return still(early, won ? RING : { x: early.x * 0.4, z: 2 });
        }
        if (talks && sec >= releaseSec) return { x: l.side * (SHAKE_X_M + (TALK_X_M - SHAKE_X_M) * ease((sec - releaseSec) / 0.6)), z: home.z, dirX: -l.side, dirZ: 0, speedMps: 0 };
        if (!talks && sec >= leaveSec) {
          const m = sampleWalk(leave, sec - leaveSec);
          // 待つ所に着いたら、話している2人のほうを見る
          return sec - leaveSec < leave.durSec ? m : { ...still(m, { x: 0, z: lineSlot(1, ACE_SLOT).z }) };
        }
        if (!pair && sec >= stepSec) return { ...home, dirX: -l.side, dirZ: 0, speedMps: 0 };
        if (sec >= stepSec) {
          const u = sec - stepSec - pair!.late;
          const m = sampleWalk(near, u);
          return { ...m, dirX: -l.side, dirZ: 0, speedMps: u > 0 && u < near.durSec ? m.speedMps : 0 };
        }
        const m = sampleWalk(l.walk, sec - l.start);
        return sec - l.start < l.walk.durSec ? m : { ...m, dirX: -l.side, dirZ: 0, speedMps: 0 };
      },
    };
  });
  return { introSec, linedUpSec, callSec, bowSec, stepSec, shakeSec, releaseSec, talkEndSec, endSec, men };
}
