/**
 * フォームの3Dを見るカメラ。まわりを回る・拡大する・拡大した所を動かす。
 * 2本の指の操作（ピンチ）も受け持つ。
 */
import * as THREE from 'three';

const NEAREST = 1.2;
const FARTHEST = 12;

export function createOrbit(camera: THREE.PerspectiveCamera, center: THREE.Vector3) {
  let yaw = 0;
  let pitch = 0;
  let dist = 5;
  /** 全身が入る距離。これより近いときだけ、見る所を動かせる */
  let home = 5;
  /** 見る所の、選手の中心からのずれ */
  const offset = new THREE.Vector3();
  /** 拡大しているときに追う、選手の今の位置（中心からのずれ）。全身が入る距離では追わない */
  const chase = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();

  const place = (): void => {
    camera.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(dist).add(aim.copy(center).add(offset).addScaledVector(chase, Math.max(0, 1 - (dist / home) ** 4)));
    camera.lookAt(aim);
    camera.updateMatrixWorld();
  };
  /** 画面の半分の高さが、見る所で何mか */
  const half = (d: number): number => Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * d;
  /** 画面の中の動き（-1〜1）の分だけ、見る所をずらす */
  const slide = (x: number, y: number, size: number): void => {
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    up.setFromMatrixColumn(camera.matrixWorld, 1);
    offset.addScaledVector(right, x * size * camera.aspect).addScaledVector(up, y * size);
  };
  /** 選手を見失わないよう、全身を映したときの枠の中にとどめる。全身が入る距離へ戻れば、ずれもなくなる */
  const keep = (): void => {
    offset.clampLength(0, half(Math.max(0, home - dist)) * Math.max(1, camera.aspect));
    place();
  };
  const reach = (k: number): number => Math.max(NEAREST, Math.min(FARTHEST, dist * k));

  return {
    place,
    look(y: number, p: number, d: number): void {
      [yaw, pitch, dist, home] = [y, p, d, d];
      offset.set(0, 0, 0);
      place();
    },
    /** 動いている選手を追う。point は選手の今の位置 */
    follow(point: THREE.Vector3): void { chase.copy(point).sub(center); },
    turn(dx: number, dy: number): void {
      yaw -= dx * 0.008;
      pitch = Math.max(-0.1, Math.min(1.55, pitch + dy * 0.008));
      place();
    },
    /** k倍の距離にする（1より小さいと拡大）。画面の (x, y)（-1〜1）にある物は、その場に残る */
    zoomAt(k: number, x = 0, y = 0): void {
      const next = reach(k);
      place();
      slide(x, y, half(dist) - half(next));
      dist = next;
      keep();
    },
    /** 2本の指で動かした分（画面の -1〜1）だけ、映す所を動かす */
    pan(dx: number, dy: number): void {
      place();
      slide(-dx, -dy, half(dist));
      keep();
    },
    /** その点を画面のまん中へ寄せながら拡大する */
    zoomTo(k: number, point: THREE.Vector3): void {
      dist = reach(k);
      offset.lerp(point.clone().sub(center), 0.6);
      keep();
    },
  };
}
export type Orbit = ReturnType<typeof createOrbit>;

/**
 * 2本の指の操作。1本目が関節をつかんでいても、2本目が触れたらピンチに切り替え、onStart で知らせる。
 * 指が全部離れるまで、1本の指の操作（回す・つかむ）には戻さない。
 */
export function attachPinch(view: HTMLElement, orbit: Pick<Orbit, 'zoomAt' | 'pan'>, onStart: () => void): void {
  const fingers = new Map<number, { x: number; y: number }>();
  let pinching = false;
  const spread = () => {
    const [a, b] = [...fingers.values()];
    const r = view.getBoundingClientRect();
    return {
      gap: Math.max(12, Math.hypot(a.x - b.x, a.y - b.y)),
      x: (((a.x + b.x) / 2 - r.left) / r.width) * 2 - 1,
      y: 1 - (((a.y + b.y) / 2 - r.top) / r.height) * 2,
    };
  };
  view.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || (e.target as HTMLElement).closest('.fe-zoom, #warn button')) return;
    // 1本目の指。前の指が離れたことを受け取れていなくても、ここで数え直す
    if (e.isPrimary) {
      fingers.clear();
      pinching = false;
    }
    if (fingers.size < 2) fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size < 2 && !pinching) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    if (pinching) return;
    pinching = true;
    onStart();
  }, { capture: true });
  view.addEventListener('pointermove', (e) => {
    const f = fingers.get(e.pointerId);
    if (!pinching) {
      if (f) [f.x, f.y] = [e.clientX, e.clientY];
      return;
    }
    e.stopImmediatePropagation();
    if (!f) return;
    if (fingers.size < 2) return;
    const was = spread();
    [f.x, f.y] = [e.clientX, e.clientY];
    const now = spread();
    orbit.pan(now.x - was.x, now.y - was.y);
    orbit.zoomAt(was.gap / now.gap, now.x, now.y);
  }, { capture: true });
  const lift = (e: PointerEvent) => {
    fingers.delete(e.pointerId);
    if (!fingers.size) pinching = false;
  };
  view.addEventListener('pointerup', lift, { capture: true });
  view.addEventListener('pointercancel', lift, { capture: true });
}

/** 3Dの右下に置く「＋」「－」。at があれば、その点を見ながら拡大する */
export function addZoomButtons(view: HTMLElement, orbit: Pick<Orbit, 'zoomAt' | 'zoomTo'>, at?: () => THREE.Vector3 | null): void {
  const box = document.createElement('div');
  box.className = 'fe-zoom';
  for (const [text, label, k] of [['＋', '拡大', 1 / 1.3], ['－', '縮小', 1.3]] as const) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.setAttribute('aria-label', label);
    b.onclick = () => {
      const point = k < 1 ? at?.() : null;
      if (point) orbit.zoomTo(k, point);
      else orbit.zoomAt(k);
    };
    box.append(b);
  }
  view.append(box);
}
