/**
 * TV中継の打球画面。実際の甲子園の中継と同じ流れでカットを割る。
 *
 * - 主カメラは一塁側スタンドの上段にあり、打球も送球もここから追う。広い画で始め、捕る人へ寄っていく。
 * - 間に、一塁側のグラウンドの高さのカメラで、走る選手の寄りを短くはさむ。
 * - バックホームは、投げた所から主カメラのまま球を追い、本塁へ一気に寄って判定まで動かさない。
 *
 * いつ・どのカメラかは planTvCuts、その瞬間の向きと画角は frameTvCut が決める。
 */
import * as THREE from 'three';
import { calcBroadcastZoomFov, type BroadcastShotTarget, type Vec3Like } from './broadcastCamera';
import { computeStadiumBoundaryMetrics, foulWallAt, type StadiumSpec } from './stadium';
import { towerSpots, towersInWay } from './stadiumScenery';
import { getStadiumLook } from './stadiumLook';
import { standFloorAt } from './standShape';

export type TvCutKind =
  /** 主カメラで、打球・野手・送球を追う */
  | 'FOLLOW'
  /** 三塁を回る走者の寄り */
  | 'LEAD_RUNNER'
  /** 主カメラで返球を追い、本塁へ寄る */
  | 'BACKHOME'
  /** 本塁へ還ってくる走者 */
  | 'SCORE'
  /** 主カメラで、一塁を駆け抜ける打者と判定 */
  | 'FIRST'
  /** 塁間を走っている、打った選手 */
  | 'BATTER_RUN'
  /** 塁に着いた、打った選手 */
  | 'BATTER'
  /** 塁を回っている、本塁打を打った選手を、低いカメラの広い画で */
  | 'TROT'
  /** 本塁打のあと、次の打者と手を合わせるところを、低いカメラで真横から */
  | 'GREET'
  /** 本塁打で沸く、攻撃側のベンチ */
  | 'BENCH'
  /** 打たれた投手の表情 */
  | 'PITCHER'
  /** 還ってきた選手と、出迎える仲間 */
  | 'CELEBRATE';

/** 走者が還る内野の打球で、一塁の判定を見せておく長さ（判定の文字が消えるまで） */
export const FIRST_CALL_SEC = 1.25;

export interface TvCut { from: number; kind: TvCutKind }

export interface TvPlay {
  isFoul: boolean;
  /** 捕られたファウルフライ */
  foulFly?: boolean;
  isHR: boolean;
  /** 打者走者が塁に生きたか */
  batterSafe: boolean;
  /** 飛球を直接捕った */
  caughtFly: boolean;
  /** 内野で捕った打球 */
  infield: boolean;
  interceptSec: number;
  /** 最初の送球が手を離れる時刻と、最後の送球が届く時刻（投げないときは null） */
  throwSec: { from: number; to: number } | null;
  /** 本塁への送球が手を離れる・届く時刻 */
  homeThrow: { t0: number; t1: number } | null;
  /** 本塁で受けた捕手が、一塁へ転送した時刻 */
  relaySec?: number;
  /** 走者が本塁を踏む時刻（早い順） */
  scoreSecs: number[];
  /** 打者走者が止まる時刻 */
  batterStopSec: number;
  /** 打者走者が止まる塁 */
  batterBase: number;
  /** 走者が還る内野の打球で、一塁の判定がつく時刻（ほかのプレーでは null） */
  firstSec: number | null;
  /** 内野手が捕って、一塁へ送球した（主カメラが送球を追って、一塁に寄る） */
  throwsToFirst: boolean;
  /** 走者が全員止まり、こぼれた球も収まる時刻 */
  settledSec: number;
  /** 判定が出る時刻 */
  resolveSec: number;
  /** 本塁打・ファウルが、スタンドや地面に落ちる時刻と場所 */
  hrLandSec: number;
  hrLandPos: Vec3Like;
  /** 本塁打で、走者が1人ずつ還って次の打者と手を合わせるまで（早い順。最後が打者） */
  /** ベンチの前で沸く仲間を写せるか */
  hasBench: boolean;
  homeVisits: { from: number; greetFrom: number | null; to: number }[];
  /** 点の重み。LEAD は先制・勝ち越し・逆転、WALKOFF はサヨナラ */
  cheer: 'PLAIN' | 'LEAD' | 'WALKOFF' | null;
}

export interface TvLive {
  t: number;
  ball: Vec3Like;
  fielder: Vec3Like;
  batter: Vec3Like;
  /** 本塁を狙う走者（いなければ打者） */
  leadRunner: Vec3Like;
  /** いま飛んでいる（なければ次か最後の）送球 */
  leg: { t0: number; t1: number; goal: Vec3Like } | null;
  /** 球がこぼれて、だれかが追っている（または、拾って投げ直した後） */
  loose: boolean;
  cheerSpot: Vec3Like;
  pitcher: Vec3Like;
  /** ベンチの前の仲間と、それを撮るカメラ */
  bench: { look: Vec3Like; eye: Vec3Like } | null;
  /** 低い所から走者を撮るカメラ（手前の人に隠れない所を、カットの初めに pickLow で選ぶ） */
  low: TvLowRig;
}

export interface TvLowRig { id: 'TV_LOW' | 'TV_LOW_LEFT' | 'TV_LOW_DEEP' | 'TV_LOW_HERO'; pos: Vec3Like }
export interface TvRigs { main: Vec3Like; /** 一塁側へのファウルを撮る、三塁側スタンドの上段 */ across: Vec3Like; home: Vec3Like; low: TvLowRig[]; /** 塁を回る本塁打の打者を、内野手に重ならずに正面から撮る、三塁側の本塁寄り */ hero: TvLowRig }

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const ease = (v: number): number => {
  const u = clamp(v, 0, 1);
  return u * u * (3 - 2 * u);
};
const lerp = (a: number, b: number, w: number): number => a + (b - a) * w;
const mix = (a: Vec3Like, b: Vec3Like, w: number): Vec3Like => ({ x: lerp(a.x, b.x, w), y: lerp(a.y, b.y, w), z: lerp(a.z, b.z, w) });

/** 一塁線に沿って本塁から s、一塁側のファウルへ off 離れた点 */
const besideFirstLine = (s: number, off: number) => ({ x: (s + off) * Math.SQRT1_2, z: (off - s) * Math.SQRT1_2 });

/** カメラから見えていてほしい場所 */
const SPOT = (x: number, y: number, z: number): Vec3Like => ({ x, y, z });
const [HOME, FIRST, SECOND, THIRD] = [SPOT(0, 1.2, 0), SPOT(19.4, 1.2, -19.4), SPOT(0, 1.2, -38.8), SPOT(-19.4, 1.2, -19.4)];
export const TV_SPOTS = {
  main: [HOME, FIRST, SECOND, THIRD, SPOT(-52, 1.2, -68), SPOT(0, 1.2, -95), SPOT(52, 1.2, -68), SPOT(0, 22, -70)],
  home: [HOME, THIRD],
  low: [FIRST, SECOND, THIRD],
};

/** 目の位置から、spots のうちいくつが、球場の建物（柱・屋根・壁）に隠れずに見えるか */
export type TvSight = (eye: Vec3Like, spots: readonly Vec3Like[]) => number;

export function tvSight(scene: THREE.Object3D): TvSight {
  scene.updateMatrixWorld(true);
  const solid: THREE.Mesh[] = [];
  scene.traverseVisible((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh && ![m.material].flat().some((v) => v.transparent)) solid.push(m);
  });
  const ray = new THREE.Raycaster();
  return (eye, spots) => {
    const from = new THREE.Vector3(eye.x, eye.y, eye.z);
    return spots.filter((s) => {
      const to = new THREE.Vector3(s.x, s.y, s.z).sub(from);
      [ray.near, ray.far] = [0.5, to.length() - 1.5];
      ray.set(from, to.normalize());
      return ray.intersectObjects(solid, false).length === 0;
    }).length;
  };
}

/** 中継カメラの置き場所。スタンドのある所に置き、奥行きのない球場では手前の高い台に置く。柱や屋根、照明塔にふさがれない席を選ぶ */
export function tvRigs(spec: StadiumSpec, see?: TvSight): TvRigs {
  const bm = computeStadiumBoundaryMetrics(spec);
  const look = getStadiumLook(spec);
  const towers = look ? towerSpots(spec, bm, look) : [];
  /** 照明塔が前に立つか。細い柱は、見えるかどうかの点の間をすり抜けることがあるので、別に調べる */
  const free = (eye: Vec3Like) => towersInWay(spec, towers, eye).length === 0;
  const seat = (s: number, deepest: number, sign: -1 | 1 = 1): Vec3Like => {
    const wall = foulWallAt(bm, sign, s);
    const beside = (off: number) => { const p = besideFirstLine(s, off); return { x: sign * p.x, z: p.z }; };
    for (let d = deepest; d >= 6; d -= 1.5) {
      const p = beside(wall + d);
      const floor = standFloorAt(spec, 'SIDE', p.x, p.z);
      if (floor && floor > 2) return { ...p, y: Math.max(floor + 2.6, 5.5 + d * 0.38) };
    }
    return { ...beside(wall + 9), y: 9.5 };
  };
  const best = (seats: [number, number][], spots: readonly Vec3Like[], sign: -1 | 1 = 1): Vec3Like => {
    let top = { at: seat(...seats[0], sign), n: -99 };
    for (const [s, d] of seats) {
      const at = seat(s, d, sign);
      const n = (see ? see(at, spots) : spots.length) - (free(at) ? 0 : spots.length);
      if (n > top.n) top = { at, n };
      if (n === spots.length) break;
    }
    return top.at;
  };
  const low = (id: TvLowRig['id'], sign: -1 | 1, s: number): TvLowRig => {
    const p = besideFirstLine(s, foulWallAt(bm, sign, s) - 1.3);
    return { id, pos: { x: sign * p.x, y: 1.75, z: p.z } };
  };
  // 学校のグラウンドは、バックネットの支柱が前に来ない、一塁側のやぐらから撮る
  const tower = (s: number, y: number): Vec3Like => ({ ...besideFirstLine(s, foulWallAt(bm, 1, s) + 3), y });
  const lows = [low('TV_LOW', 1, 25), low('TV_LOW_LEFT', -1, 25), low('TV_LOW_DEEP', 1, 38)];
  const upper: [number, number][] = [[10, 23], [7, 23], [13, 23], [10, 19], [7, 19], [14, 19], [10, 15], [6, 15], [15, 15], [10, 11], [5, 11], [16, 11], [10, 7]];
  return {
    main: spec.isSchoolGround ? tower(25, 10) : best(upper, TV_SPOTS.main),
    across: spec.isSchoolGround ? { ...tower(25, 10), x: -tower(25, 10).x } : best(upper, TV_SPOTS.main, -1),
    home: spec.isSchoolGround ? tower(22, 7) : best([[2, 13], [5, 13], [0, 11], [6, 10], [8, 8], [12, 8]], TV_SPOTS.home),
    hero: low('TV_LOW_HERO', -1, 13),
    low: lows.filter((l, i) => i === 0 || !see || see(l.pos, TV_SPOTS.low) === TV_SPOTS.low.length),
  };
}

/** 撮りたい人（これから走る先も含む）の手前に、ほかの人が立たないカメラを選ぶ */
export function pickLow(rigs: TvRigs, targets: readonly Vec3Like[], others: readonly Vec3Like[], needM = 1.3): TvLowRig {
  const clearance = ({ pos }: TvLowRig): number => {
    let gap = 9;
    for (const to of targets) {
      const [dx, dz] = [to.x - pos.x, to.z - pos.z];
      const len = Math.hypot(dx, dz) || 1;
      for (const o of others) {
        const along = ((o.x - pos.x) * dx + (o.z - pos.z) * dz) / len;
        if (along > 0 && along < len - 0.5) gap = Math.min(gap, Math.abs((o.x - pos.x) * dz - (o.z - pos.z) * dx) / len);
      }
    }
    return gap;
  };
  return rigs.low.find((r) => clearance(r) > needM) ?? rigs.low.reduce((a, b) => (clearance(b) > clearance(a) ? b : a));
}

/** プレーが始まる前に、いつどの画へ切り替えるかを決める */
export function planTvCuts(p: TvPlay): TvCut[] {
  const cuts: TvCut[] = [{ from: 0, kind: 'FOLLOW' }];
  const add = (from: number, kind: TvCutKind) => {
    const last = cuts[cuts.length - 1];
    if (last.kind !== kind) cuts.push({ from: Math.max(from, last.from + 0.4), kind });
  };
  if (p.isFoul) return cuts;
  if (p.isHR) {
    // 甲子園の中継と同じ順。スタンドを見せ、沸くベンチ、拳を上げて走る打者、投手の表情、引きの画から打者へ寄る
    const queue: [TvCutKind, number][] = [['BATTER_RUN', 3.1], ['PITCHER', 2.2], ['TROT', 2.4], ['BATTER_RUN', 99]];
    if (p.hasBench && p.homeVisits.length < 3) queue.unshift(['BENCH', 1.5]);
    // 走者が還るたびに本塁を見せ、その間は、塁を回る打者を寄りと引きで追う
    let free = p.hrLandSec + 2.3;
    for (const v of p.homeVisits) {
      for (let t = free; v.from - t > 1.3;) {
        const [kind, sec] = queue[0];
        add(t, kind);
        if (queue.length > 1) queue.shift();
        // 残りが短いときは、この画のまま本塁へつなぐ
        if (v.from - t < sec + 1.3) break;
        t += sec;
      }
      // 前の走者が手を合わせ終わるまでは切り替えない。すぐ次が来るなら、そのまま待つ
      const homeFrom = Math.max(v.from, free);
      if (v.greetFrom === null || v.greetFrom - homeFrom > 1) add(homeFrom, 'CELEBRATE');
      if (v.greetFrom !== null) add(v.greetFrom, 'GREET');
      free = v.to;
    }
    return cuts;
  }
  if (p.homeThrow) {
    const release = p.throwSec?.from ?? p.homeThrow.t0;
    // 外野へ転がる間に、三塁を回る走者を一瞬見せてから、捕って投げる外野手へ戻る
    if (!p.infield && !p.caughtFly && p.interceptSec > 3) {
      add(p.interceptSec - 1.1, 'LEAD_RUNNER');
      add(p.interceptSec - 0.3, 'FOLLOW');
    }
    add(p.infield ? p.interceptSec : release - 0.12, 'BACKHOME');
    if (p.relaySec !== undefined) add(p.relaySec, 'FIRST');
    if (p.scoreSecs.length > 0) {
      const at = Math.max(p.resolveSec, p.homeThrow.t1) + 1.5;
      add(at, 'CELEBRATE');
      if (p.cheer === 'LEAD' && p.batterSafe) add(at + 1.7, 'BATTER');
    }
    return cuts;
  }
  if (p.firstSec !== null && p.scoreSecs.length > 0) {
    // 走者が還っても本塁へは切り替えず、一塁のセーフ・アウトを見届けてから、本塁か打った選手へ
    if (!p.throwsToFirst) add(p.firstSec - 1, 'FIRST');
    const seen = p.firstSec + FIRST_CALL_SEC;
    const last = p.scoreSecs[p.scoreSecs.length - 1];
    const spilled = p.settledSec > seen + 1;
    const big = p.cheer === 'LEAD' || p.cheer === 'WALKOFF';
    if (last > seen) add(seen, 'SCORE');
    const next = Math.max(seen, last + 0.9);
    if (big) add(next, 'CELEBRATE');
    // まだ球がこぼれているときは、収まるまで追ってから
    if (spilled) add(next + (big ? 1.7 : 0), 'FOLLOW');
    if (p.batterSafe && p.cheer !== 'WALKOFF') add(Math.max(next + (big ? 1.7 : 0), spilled ? p.settledSec + 0.5 : 0), 'BATTER');
    return cuts;
  }
  const throwEnd = p.throwSec?.to ?? 0;
  // 外野が捕ったら、まだ走っている打者を短くはさんでから、返球へ戻る
  const runTo = p.interceptSec + 1.4;
  const spilled = p.settledSec > p.batterStopSec + 1;
  if (!p.infield && !spilled && p.batterSafe && p.batterStopSec > runTo && (p.scoreSecs[0] ?? Infinity) > runTo + 1) {
    add(p.interceptSec + 0.35, 'BATTER_RUN');
    add(runTo, 'FOLLOW');
  }
  if (p.scoreSecs.length > 0) {
    const [first, last] = [p.scoreSecs[0], p.scoreSecs[p.scoreSecs.length - 1]];
    add(Math.max(p.interceptSec + 0.3, first - 1.5), 'SCORE');
    if (p.cheer === 'LEAD' || p.cheer === 'WALKOFF' || p.batterBase === 4) add(last + 0.9, 'CELEBRATE');
    if (p.cheer === 'LEAD' && p.batterSafe && p.batterBase < 4) add(last + 2.6, 'BATTER');
    else if (p.cheer !== 'WALKOFF' && p.batterSafe && p.batterBase < 4) add(last + 1.1, 'BATTER');
    return cuts;
  }
  if (!p.batterSafe) return cuts;
  // 単打は捕ってすぐ、長打は塁に着いてから、打った選手へ
  const close = spilled || (!p.infield && p.batterStopSec > p.interceptSec + 1.4);
  const settled = Math.max(p.batterStopSec, spilled ? p.settledSec : 0, throwEnd < p.batterStopSec + 1 ? throwEnd : 0) + 0.5;
  // 深いところからの返球は長いので、二塁打・三塁打では球が返るまで追う
  const caught = p.batterBase >= 2 ? Math.max(p.interceptSec + 0.5, throwEnd + 0.3) : p.interceptSec + 0.5;
  add(p.infield || close ? settled : caught, 'BATTER');
  return cuts;
}

export const tvCutAt = (cuts: readonly TvCut[], t: number): number => cuts.reduce((at, c, i) => (t >= c.from ? i : at), 0);

/** pos から、target を中心に、縦 heightM が画面いっぱいに入る画 */
function frame(camId: BroadcastShotTarget['camId'], pos: Vec3Like, target: Vec3Like, heightM: number, panSpeed: number, zoomSpeed: number, minFov = 2.6): BroadcastShotTarget {
  return { camId, camPos: pos, lookAt: target, fov: calcBroadcastZoomFov(pos, target, heightM, minFov, 40), panSpeed, zoomSpeed };
}

function follow(p: TvPlay, l: TvLive, rigs: TvRigs): BroadcastShotTarget {
  const { ball, fielder, t } = l;
  const ground = (v: Vec3Like, y = 0.9): Vec3Like => ({ x: v.x, y, z: v.z });
  if (p.isHR) {
    // 打球を追ってスタンドまで。落ちた所で止めて、客席の様子を見せる
    const ball = t < p.hrLandSec ? l.ball : p.hrLandPos;
    const near = ease(t / Math.max(1, p.hrLandSec));
    const deep = Math.hypot(ball.x, ball.z);
    return frame('TV_MAIN', rigs.main, { x: ball.x, y: Math.max(lerp(1, 7, near), ball.y * lerp(0.5, 0.82, near)), z: Math.min(ball.z, -12 - deep * 0.1) }, lerp(34, 19, near), 7.5, 3.5);
  }
  if (p.isFoul) {
    // 捕る人はいないので、野手へは寄らず、落ちたあとまで球だけを追う
    // 主カメラのある一塁側へ飛ぶ球は、頭の上を越えたり手前の席に隠れたりするので、向かいの三塁側から撮る
    const right = p.hrLandPos.x > 0;
    return frame(right ? 'TV_ACROSS' : 'TV_MAIN', right ? rigs.across : rigs.main, { x: ball.x, y: Math.max(0.9, ball.y), z: ball.z }, lerp(30, 15, ease(t / Math.max(1, p.hrLandSec))), 9, 4);
  }
  // こぼれた球を追う
  if (l.loose) return frame('TV_MAIN', rigs.main, mix(ground(ball), ground(l.batter), 0.2), 14, 6, 3);
  if (t < p.interceptSec + (p.infield ? 0.1 : 0) || !p.throwSec || t < p.throwSec.from) {
    // 打球 → 捕る人
    const u = clamp(t / Math.max(0.4, p.interceptSec), 0, 1);
    const close = p.interceptSec === 0 ? 1 : ease((u - 0.3) / 0.7);
    const focus = mix(ground(ball), ground(fielder), lerp(p.infield ? 0.25 : 0.35, 0.85, close));
    // 高く上がった球は、落ちてくるまで画面の中に残す
    const up = Math.max(0, ball.y - 1) * (1 - ease((u - 0.72) / 0.28));
    focus.y = 0.9 + up * 0.34;
    const height = Math.max(lerp(p.infield ? 24 : 31, p.infield ? 13 : 10.5, close), up * 1.45);
    // 一塁側へ切れるファウルフライは、手前の席に隠れるので、向かいの三塁側から撮る
    const across = p.foulFly && p.hrLandPos.x > 6;
    return frame(across ? 'TV_ACROSS' : 'TV_MAIN', across ? rigs.across : rigs.main, focus, height, 7, 4);
  }
  // 送球 → 塁
  const leg = l.leg ?? { t0: p.throwSec.from, t1: p.throwSec.to, goal: ball };
  const w = clamp((t - leg.t0) / Math.max(0.25, leg.t1 - leg.t0), 0, 1);
  const far = Math.hypot(ball.x - leg.goal.x, ball.z - leg.goal.z);
  const at = p.infield ? mix(ground(leg.goal, 1.3), ground(l.batter, 1.3), 0.25) : ground(leg.goal);
  const focus = mix(ground(ball), at, lerp(p.infield ? 0.4 : 0.15, 0.95, ease(w)));
  return frame('TV_MAIN', rigs.main, focus, clamp(far * 0.42, p.infield ? 7.8 : 9.5, 24), 7.5, 4.5);
}

function backhome(p: TvPlay, l: TvLive, rigs: TvRigs): BroadcastShotTarget {
  const plate: Vec3Like = { x: 0, y: 0.85, z: 0 };
  const { t0, t1 } = p.homeThrow!;
  const start = p.throwSec?.from ?? t0;
  const w = clamp((l.t - start) / Math.max(0.3, t1 - start), 0, 1);
  // 走者が来るまでは、走者の側を少し空けておく
  const near = Math.hypot(l.leadRunner.x, l.leadRunner.z);
  const home = mix(plate, { ...l.leadRunner, y: 0.85 }, near < 14 ? 0.3 : 0.1);
  const ball: Vec3Like = { x: l.ball.x, y: Math.max(0.9, l.ball.y * 0.7), z: l.ball.z };
  const focus = mix(ball, home, l.t >= t1 ? 1 : ease((w - 0.3) / 0.5));
  // 投げる人の寄り → 引いて球を追う → 本塁へ一気に寄る
  const wide = Math.sin(Math.PI * clamp(w / 0.75, 0, 1)) * (p.infield ? 5 : 13);
  const height = lerp(11.5, 5.7, ease((w - 0.55) / 0.45)) + wide;
  return frame('TV_MAIN', rigs.main, focus, height, 8.5, 6.5);
}

/** その瞬間の画 */
export function frameTvCut(kind: TvCutKind, p: TvPlay, l: TvLive, rigs: TvRigs): BroadcastShotTarget {
  switch (kind) {
    case 'FOLLOW':
      return follow(p, l, rigs);
    case 'BACKHOME':
      return backhome(p, l, rigs);
    case 'FIRST':
      return frame('TV_MAIN', rigs.main, mix(FIRST, { x: l.batter.x, y: 1.2, z: l.batter.z }, 0.5), 8, 7, 4);
    case 'LEAD_RUNNER':
      return frame(l.low.id, l.low.pos, { x: l.leadRunner.x, y: 1.05, z: l.leadRunner.z }, 4.6, 12, 4);
    case 'BATTER':
      return frame(l.low.id, l.low.pos, { x: l.batter.x, y: 1.1, z: l.batter.z }, 3.6, 12, 2);
    case 'BATTER_RUN':
      // 本塁打の打者は、突き上げた拳まで入る大きさで、腰から上に寄る
      return p.isHR
        ? frame(l.low.id, l.low.pos, { x: l.batter.x, y: 1.52, z: l.batter.z }, 1.95, 14, 2.2, 1.2)
        : frame(l.low.id, l.low.pos, { x: l.batter.x, y: 1.1, z: l.batter.z }, 3.6, 12, 2);
    case 'TROT':
      return frame(l.low.id, l.low.pos, { x: l.batter.x, y: 1.9, z: l.batter.z }, 6.5, 12, 3);
    case 'GREET':
      return frame('TV_GREET', l.low.pos, { x: l.leadRunner.x - 0.15, y: 1.2, z: l.leadRunner.z + 0.4 }, 2.7, 8, 3, 1.2);
    case 'BENCH':
      return l.bench ? frame('TV_BENCH', l.bench.eye, { ...l.bench.look, y: 1.25 }, 3.1, 8, 3) : follow(p, l, rigs);
    case 'PITCHER':
      return frame('TV_FACE', l.low.pos, { x: l.pitcher.x, y: l.pitcher.y + 1.5, z: l.pitcher.z }, 1.0, 8, 3, 0.8);
    case 'SCORE':
      return frame('TV_HOME', rigs.home, mix({ x: 0.8, y: 0.95, z: 0.8 }, { x: l.leadRunner.x, y: 0.95, z: l.leadRunner.z }, 0.35), clamp(Math.hypot(l.leadRunner.x, l.leadRunner.z) * 0.75, 6.2, 14), 6, 3);
    case 'CELEBRATE': {
      const coming = p.isHR && l.leadRunner.z < 0.5;
      const at = coming ? { x: l.leadRunner.x, y: 1.1, z: l.leadRunner.z } : { ...l.cheerSpot, y: 1 };
      // 本塁打は、次の打者の待つ本塁ごと写し、走者が近づくほど寄る
      if (p.isHR && p.cheer !== 'WALKOFF') return frame('TV_HOME', rigs.home, mix(at, { x: 1.4, y: 1, z: 1.2 }, 0.5), clamp(3.4 + Math.hypot(at.x, at.z) * 0.5, 4.2, 9.5), 6, 2.5);
      return frame('TV_HOME', rigs.home, mix(at, { x: 0, y: 0.95, z: 0 }, 0.3), coming ? clamp(Math.hypot(at.x, at.z) * 0.6, 4.6, 9) : 5.2, 7, 2.5);
    }
  }
}
