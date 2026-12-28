/**
 * 点が入ったあとの喜び方。喜びの大きさは、点の重みで変える。
 *   ふつうの得点：次の打者とハイタッチ
 *   先制　　　　：拳を上げながら還り、次の打者とハイタッチ
 *   同点・勝ち越し：還ってから何度も拳を握り、次の打者と力強くハイタッチ
 *   本塁打　　　：1人ずつ、拳を上げながら還り、次の打者と高く手を合わせる
 *   サヨナラ　　：ベンチの全員が出てきて、輪になって跳ねる
 * 見た目だけのもので、判定や得点には関わらない。
 */
import type { AnimatedBatter3D, CheerKind } from './batterRig';
import type { P2, RunnerSample } from './playDirector';
import type { PlayerFace } from './playerHead';

export type CheerStyle = 'PLAIN' | 'FIRST' | 'LEAD' | 'HR' | 'WALKOFF';
/** 点が入ってから、少なくともこれだけは見せる（秒） */
export const CHEER_SEC: Record<CheerStyle, number> = { PLAIN: 1.6, FIRST: 1.8, LEAD: 3, HR: 1.8, WALKOFF: 6 };
export interface CheerMate { face: PlayerFace; jerseyNumber?: number }
export interface CheerPlan {
  style: CheerStyle;
  /** 歓声の大きさ */
  level: 1 | 2 | 3;
  /** サヨナラでベンチから出てくる仲間 */
  mates: CheerMate[];
  /** 本塁のそばで出迎える、次の打者 */
  next?: CheerMate;
  /** 攻撃側のベンチ（1 が一塁側、-1 が三塁側）。本塁打のとき、その前で仲間が沸く */
  bench?: 1 | -1;
}
const MATES_MAX = 8;

/** 集まる場所（本塁の一塁側うしろ） */
export const CHEER_SPOT: P2 = { x: 2.7, z: 3.9 };
const HOME_ANGLE = Math.atan2(-CHEER_SPOT.z, -CHEER_SPOT.x);
const MATE_MPS = 5.4;
const JOIN_MPS = 3.6;

const toward = (from: P2, to: P2) => {
  const d = Math.hypot(to.x - from.x, to.z - from.z) || 1;
  return { d, dirX: (to.x - from.x) / d, dirZ: (to.z - from.z) / d };
};

/** 仲間 i の立つ所。走者が入ってくる本塁側は空けておく */
export function mateSlot(i: number, n: number): P2 {
  const a = HOME_ANGLE + Math.PI * (0.32 + (1.36 * (i + 0.5)) / n);
  const r = n > 5 && i % 2 ? 2.05 : 1.4;
  return { x: CHEER_SPOT.x + Math.cos(a) * r, z: CHEER_SPOT.z + Math.sin(a) * r };
}
/** 還ってきた k 番目の走者の立つ所 */
export function scorerSlot(k: number, n: number): P2 {
  const r = n > 1 ? 0.62 : 0;
  const a = HOME_ANGLE + (k * Math.PI * 2) / n;
  return { x: CHEER_SPOT.x + Math.cos(a) * r, z: CHEER_SPOT.z + Math.sin(a) * r };
}
/** 本塁を踏んだ走者が、輪の中へ向かう動き。from は向きを変えた所、sec はそこからの秒 */
export function joinCircle(from: P2, k: number, n: number, sec: number): RunnerSample {
  const to = scorerSlot(k, n);
  const { d, dirX, dirZ } = toward(from, to);
  const go = Math.min(d, sec * JOIN_MPS);
  const arrived = go >= d;
  // 着いたら、輪の外にいる仲間のほうを向く
  const out = n > 1 ? toward(CHEER_SPOT, to) : { dirX: 0.4, dirZ: 0.9 };
  return {
    x: from.x + dirX * go, z: from.z + dirZ * go, dirX: arrived ? out.dirX : dirX, dirZ: arrived ? out.dirZ : dirZ,
    speedMps: arrived ? 0 : JOIN_MPS, posture: arrived ? 'STAND' : 'RUN', slideP: 0,
  };
}

// ---------------------------------------------------------------------------
// 次の打者とのハイタッチ
// ---------------------------------------------------------------------------

/** 次の打者が待つ所。三塁から駆け抜けた走者が、戻らずにそのまま着ける、本塁の先 */
export const GREET_SPOT: P2 = { x: 4.4, z: 4.4 };
/** 手が合うときの、2人の間隔 (m) */
const CLAP_GAP_M = 0.94;
/** 手が合う前後の、腕を上げている時間 (s) */
const CLAP_LEAD_SEC = 0.42;
const CLAP_TAIL_SEC = 0.42;
/** 同点・勝ち越しで、ハイタッチの前に拳を握っている時間 (s) */
const PUMP_SEC = 1.5;

type Cheer = { kind: CheerKind; t: number; strong?: boolean };

export interface Greeting {
  /** 手を合わせ終わる時刻（何人とも合わせるときは、最後の人と） */
  clapSec: number;
  /** 次の打者と手を合わせる時刻（clapSec と違うときだけ） */
  greetSec?: number;
  spot: P2;
  sample: (t: number) => RunnerSample;
  cheerAt: (t: number) => Cheer | undefined;
}

/** 還ってきた順に、次の打者とハイタッチする段取り。at は本塁を踏んで向きを変える時刻、from はその位置 */
export function planGreetings(style: CheerStyle, homes: { from: P2; at: number }[]): Greeting[] {
  const strong = style === 'LEAD' || style === 'HR';
  const pumpSec = style === 'LEAD' ? PUMP_SEC : 0;
  let prev = -Infinity;
  let close = 0;
  return homes.map(({ from, at }, k) => {
    // 続けて還ってきたときだけ、手を合わせる所をずらす
    close = at < prev + 1 ? close + 1 : 0;
    const a = Math.atan2(-GREET_SPOT.z, -GREET_SPOT.x) - close * 0.8;
    const spot = { x: GREET_SPOT.x + Math.cos(a) * CLAP_GAP_M, z: GREET_SPOT.z + Math.sin(a) * CLAP_GAP_M };
    const { d, dirX, dirZ } = toward(from, spot);
    const arrive = at + d / JOIN_MPS;
    const clapSec = Math.max(arrive + CLAP_LEAD_SEC + pumpSec, prev + 0.8);
    prev = clapSec;
    const face = toward(spot, GREET_SPOT);
    // 出迎えの次の打者を通り抜けないよう、1人目は一塁側へ、後の走者は奥へ抜ける
    const away = k === 0 ? { x: 8, z: 2.6 } : { x: 1.8 + k * 0.8, z: 8 };
    const back = toward(spot, away);
    const leave = clapSec + CLAP_TAIL_SEC + (pumpSec > 0 ? 1.2 : 0.05);
    return {
      clapSec, spot,
      sample: (t) => {
        if (t < arrive) {
          const go = Math.max(0, t - at) * JOIN_MPS;
          return { x: from.x + dirX * go, z: from.z + dirZ * go, dirX, dirZ, speedMps: JOIN_MPS, posture: 'RUN', slideP: 0 };
        }
        const go = Math.min(back.d, Math.max(0, t - leave) * 2.6);
        if (go > 0 && go < back.d) return { x: spot.x + back.dirX * go, z: spot.z + back.dirZ * go, dirX: back.dirX, dirZ: back.dirZ, speedMps: 2.6, posture: 'RUN', slideP: 0 };
        const p = go > 0 ? away : spot;
        return { x: p.x, z: p.z, dirX: face.dirX, dirZ: face.dirZ, speedMps: 0, posture: 'STAND', slideP: 0 };
      },
      cheerAt: (t) => {
        if (t < arrive || t > leave) return undefined;
        const c = t - clapSec;
        if (c > -CLAP_LEAD_SEC && c < CLAP_TAIL_SEC) return { kind: 'CLAP', t: c, strong };
        return pumpSec > 0 ? { kind: 'FIST', t: t - arrive } : undefined;
      },
    };
  });
}

/** 本塁打のとき、次の打者が待つ所（本塁のすぐそば） */
export const HR_GREET: P2 = { x: 2.1, z: 2.3 };
/** 先に還った走者が、次の打者の横に並ぶ向きと、手を合わせに来る人が立つ側 */
const LINE_DIR: P2 = { x: 0.925, z: 0.38 };
const LINE_FRONT: P2 = { x: 0.38, z: -0.925 };
const HR_WALK_MPS = 2.6;

/**
 * 本塁打の出迎え。還った順に次の打者と手を合わせ、横に並んで打者を待つ。
 * 最後の打者は、次の打者のあと、待っていた走者とも順に手を合わせる。
 */
export function planHomerunWelcome(homes: { from: P2; at: number }[]): Greeting[] {
  const last = homes.length - 1;
  // 先に還った走者ほど遠くへ並ぶ。あとから来た走者が、前を横切らずに済む
  const wait = (k: number): P2 => {
    const m = 2.3 + 1.5 * (last - 1 - k);
    return { x: HR_GREET.x + LINE_DIR.x * m, z: HR_GREET.z + LINE_DIR.z * m };
  };
  const front = (p: P2): P2 => ({ x: p.x + LINE_FRONT.x * CLAP_GAP_M, z: p.z + LINE_FRONT.z * CLAP_GAP_M });
  const spot = front(HR_GREET);
  const claps: number[] = [];
  homes.forEach(({ from, at }, k) => claps.push(Math.max(at + toward(from, spot).d / JOIN_MPS + CLAP_LEAD_SEC, (claps[k - 1] ?? -Infinity) + 1.2)));
  /** 打者が、待っている走者 k と手を合わせる時刻 */
  const partnerClap = (k: number) => claps[last] + (last - k) * 1.4;
  const clapAt = (t: number, sec: number): Cheer | undefined => (t - sec > -CLAP_LEAD_SEC && t - sec < CLAP_TAIL_SEC ? { kind: 'CLAP', t: t - sec, strong: true } : undefined);
  return homes.map(({ from, at }, k) => {
    const isLast = k === last;
    const legs: { go: number; to: P2; mps: number }[] = [{ go: at, to: spot, mps: JOIN_MPS }];
    const touches = [claps[k]];
    if (isLast) {
      for (let j = last - 1; j >= 0; j--) {
        legs.push({ go: partnerClap(j + 1) + 0.34, to: front(wait(j)), mps: HR_WALK_MPS });
        touches.push(partnerClap(j));
      }
      const end = legs[legs.length - 1].to;
      legs.push({ go: touches[touches.length - 1] + 0.5, to: { x: end.x + 5, z: end.z + 1 }, mps: HR_WALK_MPS });
    } else {
      legs.push({ go: claps[k] + 0.4, to: wait(k), mps: HR_WALK_MPS });
      touches.push(partnerClap(k));
    }
    return {
      clapSec: touches[isLast ? touches.length - 1 : 0], greetSec: claps[k], spot,
      sample: (t) => {
        let p = from;
        for (const [i, l] of legs.entries()) {
          const next = legs[i + 1];
          if (next && t >= next.go) { p = l.to; continue; }
          const { d, dirX, dirZ } = toward(p, l.to);
          const go = Math.min(d, Math.max(0, t - l.go) * l.mps);
          const x = p.x + dirX * go;
          const z = p.z + dirZ * go;
          if (go < d) return { x, z, dirX, dirZ, speedMps: l.mps, posture: 'RUN', slideP: 0 };
          // 次の打者や待っている走者のほうを向く。待つ間は、本塁へ来る打者を見る
          const waiting = !isLast && i > 0;
          const look = !waiting ? { x: -LINE_FRONT.x, z: -LINE_FRONT.z } : t > partnerClap(k) - 0.8 ? LINE_FRONT : { x: -LINE_DIR.x, z: -LINE_DIR.z };
          return { x, z, dirX: look.x, dirZ: look.z, speedMps: 0, posture: 'STAND', slideP: 0 };
        }
        return { x: p.x, z: p.z, dirX: 0, dirZ: 1, speedMps: 0, posture: 'STAND', slideP: 0 };
      },
      cheerAt: (t) => {
        for (const s of touches) {
          const c = clapAt(t, s);
          if (c) return c;
        }
        // 打者が還ってくるのを、両手を上げて迎える
        const home = homes[last].at;
        if (!isLast && t > home - 1.6 && t < home + 0.3 && t > claps[k] + 0.4 + toward(spot, wait(k)).d / HR_WALK_MPS) return { kind: 'JUMP', t: t + k * 0.2 };
        return undefined;
      },
    };
  });
}

/** 走りながら本塁へ還るときに、拳を上げておく強さ */
export function homeFist(style: CheerStyle, sinceHomeSec: number): number {
  if (style !== 'FIRST' && style !== 'HR') return 0;
  return Math.max(0, Math.min(1, Math.min(sinceHomeSec + 1.8, 0.5 - sinceHomeSec) / 0.3));
}

/** 本塁打で、ベンチの前に出て沸く仲間の立つ所。at から until まで見せる */
export interface BenchParty { spots: P2[]; back: P2; look: P2; at: number; until: number }

export class CheerSquad {
  private readonly rigs: AnimatedBatter3D[] = [];
  private scoreSec = 0;
  private men: { rig: AnimatedBatter3D; from: P2; to: P2; look: P2; start: number; end: number; kind: CheerKind; cycle: number }[] = [];

  private greeter: { rig: AnimatedBatter3D; claps: Greeting[]; start: number; from: P2; post: P2 } | null = null;

  /** make は、攻撃側のユニフォームを着た、隠れている選手を1人作る */
  constructor(private readonly make: () => AnimatedBatter3D) {}

  /** 投球を待つ間に1人ずつ作っておく。打った瞬間にまとめて作ると、画面が一瞬止まるため */
  prepareOne(): void {
    if (this.rigs.length < MATES_MAX) this.rigs.push(this.make());
  }

  /** 1人目の仲間（伝令にも使う） */
  first(): AnimatedBatter3D {
    return (this.rigs[0] ??= this.make());
  }

  /** scoreSec は、走者が全員還って点が入る時刻。greetings と同じ時計で渡す */
  start(plan: CheerPlan, team: Parameters<AnimatedBatter3D['setUniform']>[0], greetings: Greeting[], scoreSec: number, bench?: BenchParty): void {
    this.hide();
    this.scoreSec = scoreSec;
    const { mates } = plan;
    if (plan.style !== 'WALKOFF') {
      const who = plan.next ?? mates[0];
      if (!who || greetings.length === 0) return;
      const rig = this.first();
      rig.setUniform({ ...team, ...who });
      const from = { x: 8.2, z: 5.6 };
      const hr = plan.style === 'HR';
      const post = hr ? HR_GREET : GREET_SPOT;
      this.greeter = { rig, claps: greetings, from, post, start: greetings[0].clapSec - (hr ? 3.4 : 1.9) - toward(from, post).d / 2.6 };
      if (!hr || !bench) return;
      // ベンチの前で、仲間が跳ねて沸く
      const crew = mates.filter((m) => m.jerseyNumber !== who.jerseyNumber).slice(0, bench.spots.length);
      this.men = crew.map((m, i) => {
        const man = (this.rigs[i + 1] ??= this.make());
        man.setUniform({ ...team, ...m });
        const to = bench.spots[i];
        return { rig: man, from: { x: to.x + bench.back.x, z: to.z + bench.back.z }, to, look: bench.look, start: bench.at - scoreSec - 0.5 + (i % 3) * 0.12, end: bench.until - scoreSec, kind: i % 3 === 2 ? 'FIST' : 'JUMP', cycle: i * 0.7 };
      });
      return;
    }
    const n = Math.min(MATES_MAX, mates.length);
    this.men = mates.slice(0, n).map((m, i) => {
      const rig = (this.rigs[i] ??= this.make());
      rig.setUniform({ ...team, ...m });
      const to = mateSlot(i, n);
      const from = { x: -3.5 + i * 0.9, z: 11.5 + (i % 3) * 0.8 };
      const start = -0.35 + i * 0.09 - toward(from, to).d / MATE_MPS;
      return { rig, from, to, look: CHEER_SPOT, start, end: Infinity, kind: i % 3 === 1 ? 'REACH' : 'JUMP', cycle: i * 0.7 };
    });
  }

  /** now は、start に渡したのと同じ時計 */
  update(now: number, dtSec: number): void {
    const t = now - this.scoreSec;
    if (this.greeter && now >= this.greeter.start) {
      const { rig, claps, from, post, start } = this.greeter;
      const { d, dirX, dirZ } = toward(from, post);
      const go = Math.min(d, (now - start) * 2.6);
      const running = go < d;
      const next = claps.find((c) => now < c.clapSec + CLAP_TAIL_SEC) ?? claps[claps.length - 1];
      const g = rig.group;
      const first = !g.visible;
      g.visible = true;
      g.position.set(from.x + dirX * go, 0.02, from.z + dirZ * go);
      const want = running ? Math.atan2(dirX, dirZ) : Math.atan2(next.spot.x - post.x, next.spot.z - post.z);
      const diff = Math.atan2(Math.sin(want - g.rotation.y), Math.cos(want - g.rotation.y));
      g.rotation.y = first ? want : g.rotation.y + diff * (1 - Math.exp(-dtSec * 10));
      const hit = claps.find((c) => Math.abs(now - (c.greetSec ?? c.clapSec)) < CLAP_LEAD_SEC);
      const cheer = running ? undefined : hit?.cheerAt(now);
      const clap = cheer?.kind === 'CLAP' ? cheer : undefined;
      rig.setRunnerMotion({
        posture: running ? 'RUN' : clap ? 'CHEER' : 'STAND', cheer: clap, cycleRad: now * 2, speedMps: running ? 2.6 : 0, dtSec: first ? 0 : dtSec,
      });
    }
    for (const [i, m] of this.men.entries()) {
      const g = m.rig.group;
      if (t < m.start) continue;
      if (t > m.end) {
        g.visible = false;
        continue;
      }
      const { d, dirX, dirZ } = toward(m.from, m.to);
      const go = Math.min(d, (t - m.start) * MATE_MPS);
      const running = go < d;
      const first = !g.visible;
      g.visible = true;
      g.position.set(m.from.x + dirX * go, 0.02, m.from.z + dirZ * go);
      const want = running ? Math.atan2(dirX, dirZ) : Math.atan2(m.look.x - m.to.x, m.look.z - m.to.z);
      const diff = Math.atan2(Math.sin(want - g.rotation.y), Math.cos(want - g.rotation.y));
      g.rotation.y = first ? want : g.rotation.y + diff * (1 - Math.exp(-dtSec * 10));
      m.rig.setRunnerMotion(running
        ? { posture: 'RUN', cycleRad: 0, speedMps: MATE_MPS, dtSec: first ? 0 : dtSec, fist: 0.9 }
        : { posture: 'CHEER', cheer: { kind: m.kind, t: t + i * 0.17 }, cycleRad: 0, speedMps: 0, dtSec });
    }
  }

  hide(): void {
    for (const r of this.rigs) r.group.visible = false;
    this.men = [];
    this.greeter = null;
  }
  dispose(): void {
    for (const r of this.rigs) r.dispose();
  }
}
