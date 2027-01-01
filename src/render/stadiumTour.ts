import { stadiumLabel } from '../core/stadiumNames';
import { fitPlacement, SPECTATOR_SEATS, spectatorPlacement, type CameraPlacement, type SpectatorSeat } from './cameraViews';
import type { Vec3Like } from './broadcastCamera';
import { MOUND_DISTANCE, type StadiumCatalogEntry, type StadiumSpec } from './stadium';

/** 「球場を見る」で選べる場所。AIR だけは球場のまわりを回り、ほかはその場で見回す */
export type TourView = 'AIR' | SpectatorSeat | 'HOME' | 'MOUND' | 'CENTER_FIELD' | 'FEATURE';

export const TOUR_VIEWS: ReadonlyArray<{ id: TourView; label: string }> = [
  { id: 'AIR', label: '上空' },
  ...SPECTATOR_SEATS,
  { id: 'HOME', label: '打席' },
  { id: 'MOUND', label: 'マウンド' },
  { id: 'CENTER_FIELD', label: '外野の守備位置' },
];

/** その球場で選べる場所。見どころのある球場だけ、「上空」の次に加える */
export const tourViewsOf = (spec: StadiumSpec): ReadonlyArray<{ id: TourView; label: string }> =>
  spec.feature ? [TOUR_VIEWS[0], { id: 'FEATURE', label: spec.feature.label }, ...TOUR_VIEWS.slice(1)] : TOUR_VIEWS;

/** 絞り込み用の都道府県名（北海道は南北に分けない） */
export const tourPrefecture = (e: StadiumCatalogEntry): string => e.prefecture.replace(/\(.\)$/, '');

/** 全角と半角、大文字と小文字、カタカナとひらがな、空白・中黒・つなぎ棒の違いをなくす */
const searchKey = (s: string): string =>
  s.normalize('NFKC').toLowerCase().replace(/[\s・･\-‐－]/g, '').replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

/** 都道府県（空ならすべて）と言葉で絞った、一覧の番号。画面の名前か内部の名前に当たるものがなければ、説明文（旧名など）から探す */
export function findStadiums(list: readonly StadiumCatalogEntry[], prefecture: string, word: string): number[] {
  const key = searchKey(word);
  const inPref = list.map((_, i) => i).filter((i) => !prefecture || tourPrefecture(list[i]) === prefecture);
  if (!key) return inPref;
  const byName = inPref.filter((i) => [list[i].spec.name, stadiumLabel(list[i].spec.name)].some((n) => searchKey(n).includes(key)));
  return byName.length ? byName : inPref.filter((i) => searchKey(`${list[i].prefecture} ${list[i].spec.note ?? ''}`).includes(key));
}

const DEG = Math.PI / 180;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** 見ている状態。yaw は 0 が外野（-Z）向きで、右向きが正 */
export interface TourState {
  view: TourView;
  yaw: number;
  /** 上向きが正（AIR では見下ろす角度） */
  pitch: number;
  fov: number;
  /** AIR のときの、球場の中心からの距離 m */
  dist: number;
  /** 右ドラッグで、もとの視点（AIR では回る中心）から動かした量 m */
  move?: Vec3Like;
}

export function startTour(spec: StadiumSpec, wanted: TourView, aspect: number): TourState {
  const view = wanted === 'FEATURE' && !spec.feature ? 'AIR' : wanted;
  const [yaw, pitch] = spec.airView ?? [0.45 / DEG, 30];
  if (view === 'AIR') return { view, yaw: yaw * DEG, pitch: pitch * DEG, fov: 48, dist: clamp(spec.center * 1.45, 130, 215) };
  const p = tourBase(spec, view, aspect);
  const [dx, dy, dz] = [p.lookAt.x - p.pos.x, p.lookAt.y - p.pos.y, p.lookAt.z - p.pos.z];
  return { view, yaw: Math.atan2(dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)), fov: p.fov, dist: 0 };
}

function tourBase(spec: StadiumSpec, view: Exclude<TourView, 'AIR'>, aspect: number): CameraPlacement {
  if (view === 'FEATURE') {
    const { pos: [x, y, z], at: [ax, ay, az], fov } = spec.feature!;
    return { pos: { x, y, z }, lookAt: { x: ax, y: ay, z: az }, fov };
  }
  if (view === 'HOME') return { pos: { x: 0, y: 1.65, z: 0.2 }, lookAt: { x: 0, y: 5, z: -60 }, fov: 55 };
  if (view === 'MOUND') return { pos: { x: 1.5, y: 2.1, z: -MOUND_DISTANCE - 2.5 }, lookAt: { x: 0, y: 3, z: 8 }, fov: 55 };
  if (view === 'CENTER_FIELD') {
    const pos = { x: 0, y: 1.75, z: -spec.center * 0.86 };
    return { ...fitPlacement(pos, [{ x: 0, y: 6, z: 0 }], aspect), fov: 45 };
  }
  return spectatorPlacement(spec, view, aspect);
}

/** ドラッグ（画面の高さを1とした移動量）で向きを変える */
export function dragTour(s: TourState, dx: number, dy: number): TourState {
  if (s.view === 'AIR') return { ...s, yaw: s.yaw - dx * 2.6, pitch: clamp(s.pitch + dy * 1.8, 8 * DEG, 85 * DEG) };
  // つかんだ景色が指についてくる向き
  const k = s.fov * DEG;
  return { ...s, yaw: s.yaw - dx * k, pitch: clamp(s.pitch + dy * k, -80 * DEG, 80 * DEG) };
}

/** 視点（AIR では回る中心）を動かせる範囲。reach は球場の中心から水平に m */
const PAN_LIMIT = { AIR: { low: 0, high: 60, reach: 60 }, SPOT: { low: 0.5, high: 80, reach: 110 } };

const airCenter = (spec: StadiumSpec): Vec3Like => ({ x: 0, y: 4, z: -spec.center * 0.42 });

const moved = (p: Vec3Like, m?: Vec3Like): Vec3Like => (m ? { x: p.x + m.x, y: p.y + m.y, z: p.z + m.z } : p);

/**
 * 右ドラッグ（画面の高さを1とした移動量）で、向きを変えずに視点を動かす。
 * grab はつかんだ場所。そこまでの奥行きと画角から、つかんだ場所がマウスについてくる量を決める。
 * dolly なら前後の移動。上へ動かすと、見ている向きへ進む（上空では高さを変えず、地面に沿って進む）。
 */
export function panTour(spec: StadiumSpec, s: TourState, dx: number, dy: number, aspect: number, grab: Vec3Like, dolly = false): TourState {
  const air = s.view === 'AIR';
  const { pos, lookAt } = tourPlacement(spec, s, aspect);
  const pitch = air ? -s.pitch : s.pitch;
  const [sin, cos, sinYaw, cosYaw] = [Math.sin(pitch), Math.cos(pitch), Math.sin(s.yaw), Math.cos(s.yaw)];
  // 水平の前向き。AIR の yaw は、中心から見たカメラの方角
  const ahead = air ? { x: -sinYaw, z: -cosYaw } : { x: sinYaw, z: -cosYaw };
  const depth = (grab.x - pos.x) * ahead.x * cos + (grab.y - pos.y) * sin + (grab.z - pos.z) * ahead.z * cos;
  const metres = 2 * clamp(depth, 1, 400) * Math.tan((s.fov * DEG) / 2);
  const [right, up] = dolly ? [0, 0] : [-dx * metres, dy * metres];
  // つかんだ物に近いほどゆっくり進む。目の前まで来ても止まらず、通り抜けられる
  const go = dolly ? -dy * clamp(depth, 4, 150) * 1.5 : 0;

  const base = s.view === 'AIR' ? airCenter(spec) : tourBase(spec, s.view, aspect).pos;
  const from = air ? lookAt : pos;
  const limit = air ? PAN_LIMIT.AIR : PAN_LIMIT.SPOT;
  const y = clamp(from.y + up * cos + (air ? 0 : go * sin), limit.low, Math.max(limit.high, base.y));
  let forward = -up * sin + (air ? go : go * cos);
  // 上空から見下ろすときは、高さが限度に来ても地面に沿って動かし、景色がついてくるようにする
  if (air) forward += ((from.y + up * cos - y) * cos) / Math.max(0.25, -sin);
  let x = from.x - ahead.z * right + ahead.x * forward;
  let z = from.z + ahead.x * right + ahead.z * forward;

  const cz = airCenter(spec).z;
  const reach = Math.max(spec.center * 0.42 + limit.reach, Math.hypot(base.x, base.z - cz));
  const over = Math.hypot(x, z - cz) / reach;
  if (over > 1) [x, z] = [x / over, cz + (z - cz) / over];
  return { ...s, move: { x: x - base.x, y: y - base.y, z: z - base.z } };
}

/** 拡大（factor < 1 で近づく） */
export function zoomTour(s: TourState, factor: number): TourState {
  return s.view === 'AIR' ? { ...s, dist: clamp(s.dist * factor, 60, 240) } : { ...s, fov: clamp(s.fov * factor, 8, 80) };
}

export function tourPlacement(spec: StadiumSpec, s: TourState, aspect: number): CameraPlacement {
  if (s.view === 'AIR') {
    const c = moved(airCenter(spec), s.move);
    const h = Math.cos(s.pitch) * s.dist;
    return { pos: { x: c.x + Math.sin(s.yaw) * h, y: c.y + Math.sin(s.pitch) * s.dist, z: c.z + Math.cos(s.yaw) * h }, lookAt: c, fov: s.fov };
  }
  const pos = moved(tourBase(spec, s.view, aspect).pos, s.move);
  const cp = Math.cos(s.pitch) * 10;
  return { pos, lookAt: { x: pos.x + Math.sin(s.yaw) * cp, y: pos.y + Math.sin(s.pitch) * 10, z: pos.z - Math.cos(s.yaw) * cp }, fov: s.fov };
}
