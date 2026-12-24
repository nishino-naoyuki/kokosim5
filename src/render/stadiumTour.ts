import { fitPlacement, SPECTATOR_SEATS, spectatorPlacement, type CameraPlacement, type SpectatorSeat } from './cameraViews';
import { MOUND_DISTANCE, type StadiumSpec } from './stadium';

/** 「球場を見る」で選べる場所。AIR だけは球場のまわりを回り、ほかはその場で見回す */
export type TourView = 'AIR' | SpectatorSeat | 'HOME' | 'MOUND' | 'CENTER_FIELD';

export const TOUR_VIEWS: ReadonlyArray<{ id: TourView; label: string }> = [
  { id: 'AIR', label: '上空' },
  ...SPECTATOR_SEATS,
  { id: 'HOME', label: '打席' },
  { id: 'MOUND', label: 'マウンド' },
  { id: 'CENTER_FIELD', label: '外野の守備位置' },
];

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
}

export function startTour(spec: StadiumSpec, view: TourView, aspect: number): TourState {
  if (view === 'AIR') return { view, yaw: 0.45, pitch: 30 * DEG, fov: 48, dist: clamp(spec.center * 1.45, 130, 215) };
  const p = tourBase(spec, view, aspect);
  const [dx, dy, dz] = [p.lookAt.x - p.pos.x, p.lookAt.y - p.pos.y, p.lookAt.z - p.pos.z];
  return { view, yaw: Math.atan2(dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)), fov: p.fov, dist: 0 };
}

function tourBase(spec: StadiumSpec, view: Exclude<TourView, 'AIR'>, aspect: number): CameraPlacement {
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

/** 拡大（factor < 1 で近づく） */
export function zoomTour(s: TourState, factor: number): TourState {
  return s.view === 'AIR' ? { ...s, dist: clamp(s.dist * factor, 60, 240) } : { ...s, fov: clamp(s.fov * factor, 8, 80) };
}

export function tourPlacement(spec: StadiumSpec, s: TourState, aspect: number): CameraPlacement {
  if (s.view === 'AIR') {
    const c = { x: 0, y: 4, z: -spec.center * 0.42 };
    const h = Math.cos(s.pitch) * s.dist;
    return { pos: { x: c.x + Math.sin(s.yaw) * h, y: c.y + Math.sin(s.pitch) * s.dist, z: c.z + Math.cos(s.yaw) * h }, lookAt: c, fov: s.fov };
  }
  const { pos } = tourBase(spec, s.view, aspect);
  const cp = Math.cos(s.pitch) * 10;
  return { pos, lookAt: { x: pos.x + Math.sin(s.yaw) * cp, y: pos.y + Math.sin(s.pitch) * 10, z: pos.z - Math.cos(s.yaw) * cp }, fov: s.fov };
}
