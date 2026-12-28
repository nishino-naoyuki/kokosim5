/**
 * ストライクゾーンの枠（黄色）と、球が本塁を通った所の印。
 * 枠はホームベースの幅と、判定に使う高さそのもの。球が枠に少しでも触れて通ればストライクなので、
 * 枠は判定の範囲（球の中心の範囲）より、球の半径だけ内側になる。印の色は、判定と同じ関数で決める。
 */
import * as THREE from 'three';
import { isPointInStrikeZone, PITCH_BALL_RADIUS, STRIKE_ZONE_BOTTOM, STRIKE_ZONE_HALF_W, STRIKE_ZONE_TOP } from '../core/pitch';

/** 球の弾道が本塁に着いたとする面 (z) */
export const PLATE_PLANE_Z = 0.2;
const LINE_M = 0.02;

export const ZONE_FRAME = {
  halfW: STRIKE_ZONE_HALF_W - PITCH_BALL_RADIUS,
  bottom: STRIKE_ZONE_BOTTOM + PITCH_BALL_RADIUS,
  top: STRIKE_ZONE_TOP - PITCH_BALL_RADIUS,
};
export const ZONE_MARK_COLOR = { STRIKE: 0xffd60a, BALL: 0x4ade80 } as const;
/** 印の色。得点板のランプと同じく、ストライクは黄、ボールは緑 */
export const zoneMarkColor = (x: number, z: number): number => (isPointInStrikeZone(x, z) ? ZONE_MARK_COLOR.STRIKE : ZONE_MARK_COLOR.BALL);

export interface StrikeZoneFrame {
  group: THREE.Group;
  /** 設定で出すことになっているか */
  wanted: boolean;
  mark: (at: { x: number; z: number } | null) => void;
}

export function createStrikeZoneFrame(): StrikeZoneFrame {
  const group = new THREE.Group();
  group.name = 'strike-zone';
  group.position.z = PLATE_PLANE_Z;
  group.visible = false;
  const mat = new THREE.MeshBasicMaterial({ color: 0xffe000, transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false, fog: false, toneMapped: false });
  const { halfW, bottom, top } = ZONE_FRAME;
  const bar = (w: number, h: number, x: number, y: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, 0);
    group.add(m);
  };
  // 線の外側のふちが、枠の寸法になる
  for (const y of [bottom + LINE_M / 2, top - LINE_M / 2]) bar(halfW * 2, LINE_M, 0, y);
  for (const x of [-halfW + LINE_M / 2, halfW - LINE_M / 2]) bar(LINE_M, top - bottom - LINE_M * 2, x, (top + bottom) / 2);

  const dotMat = new THREE.MeshBasicMaterial({ color: ZONE_MARK_COLOR.STRIKE, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false, fog: false, toneMapped: false });
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, depthWrite: false, fog: false, toneMapped: false });
  const dot = new THREE.Group();
  dot.add(new THREE.Mesh(new THREE.CircleGeometry(PITCH_BALL_RADIUS, 24), dotMat), new THREE.Mesh(new THREE.RingGeometry(PITCH_BALL_RADIUS - 0.007, PITCH_BALL_RADIUS, 24), ringMat));
  dot.position.z = -0.002;
  dot.visible = false;
  group.add(dot);
  group.renderOrder = 5;
  return {
    group,
    wanted: true,
    mark(at) {
      dot.visible = at !== null;
      if (!at) return;
      dot.position.x = at.x;
      dot.position.y = at.z;
      const color = zoneMarkColor(at.x, at.z);
      dotMat.color.setHex(color);
      ringMat.color.setHex(color);
    },
  };
}
