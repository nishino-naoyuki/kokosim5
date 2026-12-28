/**
 * 捕手のミット。手のひら（+Z）を投手に向けて開いた皿の形で、捕ると左右が閉じて球を包む。
 * 中心は手首。大きさの単位はメートル。
 */
import * as THREE from 'three';
import { createAnimeCelMaterial, createCelMesh } from './celStyle';

/** 縦の長さの、横に対する割合 */
const TALL = 1.14;
/** 閉じ切ったときの、片側の角度 (rad) */
const CLOSE_RAD = 0.72;
/** 球の中心が収まる深さ */
const SEAT_Z = 0.052;

/** 中心から縁までの断面（半径, 奥行き）を半周だけ回した、片側の皿 */
function halfBowl(side: -1 | 1, profile: [number, number][]): THREE.BufferGeometry {
  const geo = new THREE.LatheGeometry(profile.map(([r, z]) => new THREE.Vector2(Math.max(r, 1e-4), z)), 22, side > 0 ? 0 : Math.PI, Math.PI);
  // 回転の軸を +Z に向ける
  geo.rotateX(Math.PI / 2);
  geo.scale(1, TALL, 1);
  geo.computeVertexNormals();
  return geo;
}

export interface CatcherMitt {
  group: THREE.Group;
  /** 閉じ具合 0〜1 */
  setClosed: (w: number) => void;
  /** 球の中心が収まる所（ワールド座標） */
  seat: (out: THREE.Vector3) => THREE.Vector3;
}

export function createCatcherMitt(): CatcherMitt {
  const leather = createAnimeCelMaterial({ color: '#a0561f' });
  const pocket = createAnimeCelMaterial({ color: '#6f3514' });
  const lace = createAnimeCelMaterial({ color: '#e0b071' });
  leather.side = pocket.side = THREE.DoubleSide;

  const group = new THREE.Group();
  const hinges = ([-1, 1] as const).map((side) => {
    const hinge = new THREE.Group();
    // 外側の厚い革。縁はふくらませる
    hinge.add(createCelMesh(halfBowl(side, [[0, -0.034], [0.06, -0.032], [0.108, -0.012], [0.138, 0.026], [0.142, 0.052], [0.128, 0.068], [0.108, 0.062], [0.092, 0.036]]), leather));
    // 手のひら側のくぼみ
    hinge.add(new THREE.Mesh(halfBowl(side, [[0, 0.004], [0.05, 0.012], [0.078, 0.026], [0.096, 0.044]]), pocket));
    // 縁を編んだひも
    const rim = new THREE.TorusGeometry(0.117, 0.0045, 6, 20, Math.PI * 0.86);
    rim.rotateZ(side > 0 ? -Math.PI * 0.43 : Math.PI * 0.57);
    rim.scale(1, TALL, 1);
    const rimMesh = new THREE.Mesh(rim, lace);
    rimMesh.position.z = 0.068;
    hinge.add(rimMesh);
    // 甲の縫い目
    for (const a of [0.35, 0.95]) {
      const seam = new THREE.Mesh(new THREE.BoxGeometry(0.0045, 0.1, 0.006), lace);
      const dir = Math.PI / 2 - side * a;
      seam.position.set(Math.cos(dir) * 0.082, Math.sin(dir) * 0.082 * TALL, -0.024);
      seam.rotation.set(0, 0, -side * a);
      hinge.add(seam);
    }
    group.add(hinge);
    return { hinge, side };
  });
  // 親指と人さし指の間の網
  const web = new THREE.Group();
  for (const [x, y, w, h] of [[0, 0, 0.074, 0.01], [0, 0.026, 0.066, 0.01], [-0.02, 0.012, 0.01, 0.05], [0.02, 0.012, 0.01, 0.05]] as const) {
    const bar = createCelMesh(new THREE.BoxGeometry(w, h, 0.014), leather);
    bar.position.set(x, y, 0);
    web.add(bar);
  }
  web.position.set(0, 0.148, 0.05);
  web.rotation.x = 0.35;
  group.add(web);

  return {
    group,
    setClosed: (w) => {
      for (const { hinge, side } of hinges) hinge.rotation.y = -side * CLOSE_RAD * w;
    },
    seat: (out) => group.localToWorld(out.set(0, 0.004, SEAT_Z)),
  };
}
