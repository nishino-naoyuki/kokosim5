import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getAllStadiumCatalog } from '../src/render/stadium';
import { getStadiumLook } from '../src/render/stadiumLook';
import { buildStadiumSurroundings, SCOREBOARD_FACE, type ScoreboardData, type ScoreboardPainter } from '../src/render/stadiumParts';
import { standFloorAt } from '../src/render/standShape';

const spec = getAllStadiumCatalog().find((e) => e.spec.name === '阪神甲子園球場')!.spec;

interface Mark { str: string; x: number; y: number; px: number }

/** 描いた文字の位置と大きさを、キャンバスごとに書き留める */
function build() {
  const canvases: { width: number; height: number; marks: Mark[] }[] = [];
  vi.stubGlobal('document', {
    createElement: () => {
      const cv = { width: 0, height: 0, marks: [] as Mark[] };
      canvases.push(cv);
      let at = [0, 0, 1];
      const stack: number[][] = [];
      const own: Record<string, unknown> = {
        font: '',
        save: () => stack.push([...at]),
        restore: () => { at = stack.pop()!; },
        translate: (x: number, y: number) => { at = [at[0] + x, at[1] + y * at[2], at[2]]; },
        scale: (_x: number, y: number) => { at[2] *= y; },
        fillText: (str: string, x: number, y: number) => cv.marks.push({ str, x: at[0] + x, y: at[1] + y * at[2], px: Number(/(\d+)px/.exec(own.font as string)?.[1]) }),
        measureText: () => ({ width: 1 }),
        createLinearGradient: () => ({ addColorStop: () => undefined }),
        createRadialGradient: () => ({ addColorStop: () => undefined }),
      };
      const pen = new Proxy(own, { get: (t, k) => t[k as string] ?? (() => undefined), set: (t, k, v) => { t[k as string] = v; return true; } });
      return Object.assign(cv, { getContext: () => pen });
    },
  });
  const g = buildStadiumSurroundings(spec, getStadiumLook(spec)!);
  g.updateMatrixWorld(true);
  return { g, canvases };
}

afterEach(() => vi.unstubAllGlobals());

const names = [...'甲乙丙丁戊己庚辛壬'];
const data: ScoreboardData = {
  nameA: '東浜高校', nameB: '南台高校', lineA: ['1'], lineB: ['0'], totalA: 1, totalB: 0, hitsA: 1, hitsB: 0, errorsA: 0, errorsB: 0, balls: 1, strikes: 1, outs: 1,
  lineupA: { batters: names.map((name, i) => ({ pos: String(i + 1), name })), current: 0 },
};

describe('甲子園の作り込み', () => {
  it('打順は左から一番。カウントは映像の面でなく、時計塔の小さな灯', () => {
    const { g, canvases } = build();
    const face = (g.getObjectByName(SCOREBOARD_FACE) as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>);
    const screen = face.material.map!.image as (typeof canvases)[number];
    canvases.forEach((c) => { c.marks.length = 0; });
    (g.userData.paintScoreboard as ScoreboardPainter)(data);
    const xs = names.map((n) => screen.marks.find((m) => m.str === n)!.x);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
    expect(Math.max(...xs)).toBeLessThan(screen.width * 0.45);
    // B・S・O の字は別の面にあり、高さは映像の面の1割もない
    for (const s of ['B', 'S', 'O']) expect(screen.marks.some((m) => m.str === s)).toBe(false);
    const tower = canvases.find((c) => c !== screen && c.marks.some((m) => m.str === 'O'))!;
    const meters = tower.marks.find((m) => m.str === 'O')!.px * (4 / tower.width);
    expect(meters).toBeLessThan(face.geometry.parameters.height * 0.1);
  });

  it('バックスクリーンの上に落ちる高さは、描いた箱・通路の高さと同じ', () => {
    const { g } = build();
    const solid: THREE.Object3D[] = [];
    g.traverse((o) => { if (o instanceof THREE.Mesh && !(o as unknown as THREE.InstancedMesh).isInstancedMesh && !(o.material as THREE.Material).transparent) solid.push(o); });
    for (const [x, d] of [[0, 1.5], [6, 1.5], [0, 6], [-6, 6], [0, 15], [9, 15], [-11, 22]]) {
      const z = -spec.center - d;
      const hit = new THREE.Raycaster(new THREE.Vector3(x, 12.5, z), new THREE.Vector3(0, -1, 0)).intersectObjects(solid)[0];
      expect(Math.abs(standFloorAt(spec, 'OUT', x, z)! - hit.point.y), `x=${x} d=${d}`).toBeLessThan(0.6);
    }
  });
});
