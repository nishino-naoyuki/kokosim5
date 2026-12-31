import { computeStadiumBoundaryMetrics, fenceDistance, foulWallAt, BASE_DISTANCE, MOUND_DISTANCE, type StadiumSpec } from './stadium';
import { isParkKind } from './mlb';
import { getStadiumLook } from './stadiumLook';
import { backStandY, outStandY, sideStandY, standFloorAt } from './standShape';
import { dugoutOf, GATE_HALF_M, lineToField, type Side } from './openingPlan';
import type { Vec3Like } from './broadcastCamera';

/**
 * 試合画面の視点のうち、「どこから・どちらを・どの画角で見るか」だけを決める計算。
 * 打球中のカット割り（TV中継・ダイナミック）は broadcastCamera.ts が受け持つ。
 */

/** 観客席モードの席 */
export type SpectatorSeat = 'BACKNET' | 'FIRST_BASE' | 'THIRD_BASE' | 'RIGHT' | 'CENTER' | 'LEFT';

export const SPECTATOR_SEATS: ReadonlyArray<{ id: SpectatorSeat; label: string }> = [
  { id: 'BACKNET', label: 'バックネット裏' },
  { id: 'FIRST_BASE', label: '一塁側' },
  { id: 'THIRD_BASE', label: '三塁側' },
  { id: 'RIGHT', label: 'ライト側' },
  { id: 'CENTER', label: 'センター側' },
  { id: 'LEFT', label: 'レフト側' },
];

/** 一人称モードで選べる人 */
export type FirstPersonRole =
  | 'BATTER' | 'RUNNER'
  | 'P' | 'C' | '1B' | '2B' | '3B' | 'SS' | 'LF' | 'CF' | 'RF'
  | 'UMP_HOME' | 'UMP_1B' | 'UMP_2B' | 'UMP_3B'
  | 'BENCH_1B' | 'BENCH_3B';

export const FIRST_PERSON_ROLES: ReadonlyArray<{ id: FirstPersonRole; label: string; group: '攻撃' | '守備' | '審判' | 'ベンチ' }> = [
  { id: 'BATTER', label: '打者', group: '攻撃' },
  { id: 'RUNNER', label: '走者（先頭）', group: '攻撃' },
  { id: 'P', label: '投手', group: '守備' },
  { id: 'C', label: '捕手', group: '守備' },
  { id: '1B', label: '一塁手', group: '守備' },
  { id: '2B', label: '二塁手', group: '守備' },
  { id: '3B', label: '三塁手', group: '守備' },
  { id: 'SS', label: '遊撃手', group: '守備' },
  { id: 'LF', label: '左翼手', group: '守備' },
  { id: 'CF', label: '中堅手', group: '守備' },
  { id: 'RF', label: '右翼手', group: '守備' },
  { id: 'UMP_HOME', label: '球審', group: '審判' },
  { id: 'UMP_1B', label: '一塁塁審', group: '審判' },
  { id: 'UMP_2B', label: '二塁塁審', group: '審判' },
  { id: 'UMP_3B', label: '三塁塁審', group: '審判' },
  { id: 'BENCH_1B', label: '1塁側ベンチ', group: 'ベンチ' },
  { id: 'BENCH_3B', label: '3塁側ベンチ', group: 'ベンチ' },
];

export interface CameraPlacement {
  pos: Vec3Like;
  lookAt: Vec3Like;
  fov: number;
}

const DEG = Math.PI / 180;
const DIAG = BASE_DISTANCE / Math.SQRT2;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** pos から見て points が全部入る向きと、縦の画角を求める */
export function fitPlacement(pos: Vec3Like, points: Vec3Like[], aspect: number, margin = 1.08): CameraPlacement {
  const dirs = points.map((p) => {
    const d = { x: p.x - pos.x, y: p.y - pos.y, z: p.z - pos.z };
    const l = Math.hypot(d.x, d.y, d.z) || 1;
    return { x: d.x / l, y: d.y / l, z: d.z / l };
  });
  let f = dirs.reduce((a, d) => ({ x: a.x + d.x, y: a.y + d.y, z: a.z + d.z }), { x: 0, y: 0, z: 0 });
  let halfW = 0;
  let halfH = 0;
  // 見えている範囲の中央へ向きを寄せていく
  for (let i = 0; i < 6; i++) {
    const l = Math.hypot(f.x, f.y, f.z) || 1;
    f = { x: f.x / l, y: f.y / l, z: f.z / l };
    const h = Math.hypot(f.x, f.z) || 1;
    const right = { x: -f.z / h, y: 0, z: f.x / h };
    const up = { x: -f.x * f.y / h, y: h, z: -f.z * f.y / h };
    let [minX, maxX, minY, maxY] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const d of dirs) {
      const depth = Math.max(0.05, d.x * f.x + d.y * f.y + d.z * f.z);
      const sx = (d.x * right.x + d.z * right.z) / depth;
      const sy = (d.x * up.x + d.y * up.y + d.z * up.z) / depth;
      minX = Math.min(minX, sx);
      maxX = Math.max(maxX, sx);
      minY = Math.min(minY, sy);
      maxY = Math.max(maxY, sy);
    }
    halfW = (maxX - minX) / 2;
    halfH = (maxY - minY) / 2;
    const cx = (maxX + minX) / 2;
    const cy = (maxY + minY) / 2;
    f = { x: f.x + right.x * cx + up.x * cy, y: f.y + up.y * cy, z: f.z + right.z * cx + up.z * cy };
  }
  const l = Math.hypot(f.x, f.y, f.z) || 1;
  const reach = 40;
  return {
    pos,
    lookAt: { x: pos.x + (f.x / l) * reach, y: pos.y + (f.y / l) * reach, z: pos.z + (f.z / l) * reach },
    fov: clamp((2 * Math.atan(Math.max(halfH, halfW / aspect) * margin)) / DEG, 10, 72),
  };
}

const EYE_ABOVE_SEAT_M = 1.35;

/** 中堅の席の方角。正面の壁と得点板を避け、ふつうは少しレフト寄り、得点板がレフト側にある球場はライト寄りに座る */
function centerSeatDeg(spec: StadiumSpec): number {
  const look = getStadiumLook(spec);
  if (!look || look.board.up || look.board.twin) return -10.5;
  const { board, screen } = look;
  const blocks = [[board.deg ?? 0, board.width / 2 + 2], ...(screen ? [[screen.deg, screen.w / 2 + 2]] : [])];
  const free = (deg: number) => blocks.every(([at, half]) => Math.tan(Math.abs(deg - at) * DEG) * spec.center > half);
  return [-10.5, 10.5, 14, -14, 17.5, -17.5].find(free) ?? -10.5;
}

/** 席の位置（スタンドの斜面の上に座った人の目の高さ） */
export function spectatorEyePosition(spec: StadiumSpec, seat: SpectatorSeat): Vec3Like {
  const eye = seatedEye(spec, seat);
  // 外周を実測した球場は、奥行きの目盛りが場所ごとに違うので、実際の床の高さから決める
  const measured = getStadiumLook(spec);
  if (measured?.outline || measured?.plan) {
    // 塀の上に数列しかない席（フェンウェイの左翼、オラクルの右翼）では、壁の裏へ出ないよう、席のある所まで前へ詰める
    if (isParkKind(spec) && (seat === 'RIGHT' || seat === 'LEFT')) {
      const r = Math.hypot(eye.x, eye.z);
      const on = (d: number) => standFloorAt(spec, 'OUT', eye.x * (1 + d / r), eye.z * (1 + d / r))! > 0;
      const step = [0, 1, 2, 3, 4, 5].find((k) => on(-k) && (k === 0 || on(-k - 0.6)));
      if (step) { const k = 1 - (step + 0.6) / r; eye.x *= k; eye.z *= k; }
      // 塀のすぐ裏が投球練習場や通りなら、その奥の最初の席まで下がる
      if (step === undefined) {
        const back = Array.from({ length: 88 }, (_, i) => 1 + i * 0.25).find((k) => on(k) && on(k + 0.5));
        if (back) { const k = 1 + (back + 0.3) / r; eye.x *= k; eye.z *= k; }
      }
    }
    const zone = seat === 'BACKNET' ? 'BACK' : seat === 'FIRST_BASE' || seat === 'THIRD_BASE' ? 'SIDE' : 'OUT';
    eye.y = Math.max(seat === 'BACKNET' ? 5.2 : zone === 'SIDE' ? 7.4 : 7.5, standFloorAt(spec, zone, eye.x, eye.z)! + EYE_ABOVE_SEAT_M);
  }
  return eye;
}

function seatedEye(spec: StadiumSpec, seat: SpectatorSeat): Vec3Like {
  const bm = computeStadiumBoundaryMetrics(spec);
  const look = getStadiumLook(spec);
  if (seat === 'BACKNET') {
    const d = 6.0;
    return { x: 0, y: (look ? backStandY(bm, look, d) : 3.45 + (d - 0.25) * 0.695) + EYE_ABOVE_SEAT_M, z: bm.backstopRadius + d };
  }
  if (seat === 'FIRST_BASE' || seat === 'THIRD_BASE') {
    const sign = seat === 'FIRST_BASE' ? 1 : -1;
    // ファウルグラウンドが狭い球場では、内野全体が見える高さまで上の段に座る
    const d = Math.min(spec.isSchoolGround ? 9.5 : 15, Math.max(8.5, 26 - bm.foulWallOffset));
    const s = 27;
    const p = foulWallAt(bm, sign, s) + d;
    const slopeY = look
      ? sideStandY(spec, bm, look, sign, (s - bm.sideWallStartS) / ((sign < 0 ? bm.leftSideWallEndS : bm.rightSideWallEndS) - bm.sideWallStartS), d)
      : spec.isSchoolGround ? 4.2 + (d - 2.8) * 0.34 : 1.45 + d * 0.64 + 0.55;
    return {
      x: (sign * (s + p)) / Math.SQRT2,
      y: Math.max(slopeY, 6.2) + EYE_ABOVE_SEAT_M,
      z: (-s + p) / Math.SQRT2,
    };
  }
  const phi = (seat === 'RIGHT' ? 27 : seat === 'LEFT' ? -27 : centerSeatDeg(spec)) * DEG;
  // 奥行きが深くなだらかな外野席では、中ほどの段に座る
  const d = look?.outSlope ? 17 : 6.0;
  const r = fenceDistance(spec, phi) + d;
  return {
    x: r * Math.sin(phi),
    y: Math.max(7.5, (look ? outStandY(spec, look, d) : spec.fenceHeight + 0.15 + (d - 0.35) * 0.448) + EYE_ABOVE_SEAT_M),
    z: -r * Math.cos(phi),
  };
}

/** ベンチの柵のすぐ後ろに立つ人の目の位置。扉より本塁寄りで、柵の上から身を乗り出して見る */
export function benchEyePosition(spec: StadiumSpec, side: Side): Vec3Like {
  const d = dugoutOf(spec, side);
  const at = d
    ? lineToField(side, (d.s0 + d.gateS - GATE_HALF_M) / 2, d.wallAt((d.s0 + d.gateS - GATE_HALF_M) / 2) + 0.45)
    // ベンチを作れない狭い球場では、側壁の前に立つ
    : lineToField(side, 14, foulWallAt(computeStadiumBoundaryMetrics(spec), side, 14) - 0.6);
  return { x: at.x, y: 1.66, z: at.z };
}

/** 観客席モードの、投球を待つ間の画。席と画角はこのまま固定で、打球中は spectatorGaze で首だけ振る */
export function spectatorPlacement(spec: StadiumSpec, seat: SpectatorSeat, aspect: number): CameraPlacement {
  const outfield = seat === 'RIGHT' || seat === 'CENTER' || seat === 'LEFT';
  return fitPlacement(
    spectatorEyePosition(spec, seat),
    [
      { x: 0, y: outfield ? 3 : 0, z: outfield ? 4 : 2.5 },
      { x: DIAG, y: 0, z: -DIAG },
      { x: 0, y: 1.8, z: -DIAG * 2 },
      { x: -DIAG, y: 0, z: -DIAG },
    ],
    aspect,
    1.12,
  );
}

/** 観客席の首振り：打球のほうへ向くが、少し手前で止めて内野も視界に残す。ball が null なら元の向き */
export function spectatorGaze(rest: CameraPlacement, ball: Vec3Like | null): { yaw: number; pitch: number } {
  const angles = (t: Vec3Like) => {
    const dx = t.x - rest.pos.x;
    const dz = t.z - rest.pos.z;
    return { yaw: Math.atan2(dx, dz), pitch: Math.atan2(t.y - rest.pos.y, Math.hypot(dx, dz)) };
  };
  const home = angles(rest.lookAt);
  if (!ball) return home;
  const to = angles(ball);
  // 手前で止める量は、球が画面から外れない範囲（画角の1/4）まで
  const slack = rest.fov * DEG * 0.25;
  const follow = (d: number, ratio: number) => d - clamp(d * ratio, -slack, slack);
  return {
    yaw: wrap(home.yaw + clamp(follow(wrap(to.yaw - home.yaw), 0.15), -1.75, 1.75)),
    pitch: clamp(home.pitch + follow(to.pitch - home.pitch, 0.3), -50 * DEG, 42 * DEG),
  };
}

/**
 * TV中継の投球画面：外野席からの超望遠。
 * 投手が左、打者・捕手・球審が右に、ほぼ同じ大きさで並ぶ。
 * スマホでも選手が大きく見えるよう、画面の縦に入るのは約4.3m。四隅の札に人が隠れない位置に置く。
 */
export function tvPitchPlacement(spec: StadiumSpec): CameraPlacement {
  const phi = -7.5 * DEG;
  const r = fenceDistance(spec, phi) - 1.5;
  const pos = { x: r * Math.sin(phi), y: 7.5, z: -r * Math.cos(phi) };
  const lookAt = { x: -0.15, y: 1.35, z: -MOUND_DISTANCE * 0.45 };
  const dist = Math.hypot(lookAt.x - pos.x, lookAt.y - pos.y, lookAt.z - pos.z);
  return { pos, lookAt, fov: (2 * Math.atan(2.15 / dist)) / DEG };
}

/** 打者アップの長さ（等速再生での秒） */
export const BATTER_INTRO_SEC = 3.4;

/** TV中継の打者アップ：打者が見ている側から望遠で狙い、胸から顔へゆっくり寄る */
export function batterCloseUpPlacement(head: Vec3Like, bats: 'R' | 'L', progress: number): CameraPlacement {
  const side = bats === 'R' ? 1 : -1;
  const dist = 11.5;
  const az = 28 * DEG;
  // 低い位置から見上げると、帽子のつばに隠れず、背景に観客席が入る
  const pos = { x: head.x + side * dist * Math.cos(az), y: Math.max(0.35, head.y - 1.3), z: head.z - dist * Math.sin(az) };
  const t = clamp(progress, 0, 1);
  const w = t * t * (3 - 2 * t);
  const frameH = 1.3 - 0.35 * w;
  return {
    pos,
    lookAt: { x: head.x, y: head.y - 0.2 + 0.1 * w, z: head.z },
    fov: (2 * Math.atan(frameH / 2 / dist)) / DEG,
  };
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * 一人称の視線。target を見るが、首が回る範囲と上下の限界を超えない。
 * 高い打球でも地面の手がかりが残るよう、見上げは控えめにする（球は画面の上寄りに写る）。
 * 向きは yaw（+Z が 0、+X が π/2）と pitch（上が正）で返す。
 */
export function resolveGaze(
  eye: Vec3Like,
  target: Vec3Like,
  /** 体の進行方向。止まっているときは null */
  bodyYaw: number | null,
  maxNeckRad: number,
): { yaw: number; pitch: number } {
  const dx = target.x - eye.x;
  const dy = target.y - eye.y;
  const dz = target.z - eye.z;
  let yaw = Math.atan2(dx, dz);
  if (bodyYaw !== null) yaw = bodyYaw + clamp(wrap(yaw - bodyYaw), -maxNeckRad, maxNeckRad);
  return { yaw: wrap(yaw), pitch: clamp(Math.atan2(dy, Math.hypot(dx, dz)), -38 * DEG, 42 * DEG) };
}

/** 角度を最短まわりで近づける */
export function approachAngle(cur: number, want: number, rate: number, dtSec: number): number {
  return wrap(cur + wrap(want - cur) * (1 - Math.exp(-rate * dtSec)));
}
