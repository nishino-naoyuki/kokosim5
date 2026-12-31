import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  batterCloseUpPlacement, benchEyePosition, FIRST_PERSON_ROLES, resolveGaze, SPECTATOR_SEATS, spectatorGaze, spectatorPlacement, tvPitchPlacement, type CameraPlacement,
} from '../src/render/cameraViews';
import { dugoutOf, fieldToLine } from '../src/render/openingPlan';
import { computeStadiumBoundaryMetrics, fenceDistance, getAllStadiumCatalog } from '../src/render/stadium';

const project = (c: CameraPlacement, aspect: number, p: [number, number, number]) => {
  const cam = new THREE.PerspectiveCamera(c.fov, aspect, 0.5, 700);
  cam.position.set(c.pos.x, c.pos.y, c.pos.z);
  cam.lookAt(c.lookAt.x, c.lookAt.y, c.lookAt.z);
  cam.updateMatrixWorld(true);
  return new THREE.Vector3(...p).project(cam);
};
const specs = getAllStadiumCatalog().map((e) => e.spec);
const D = 27.431 / Math.SQRT2;

describe('試合画面の視点', () => {
  it('観客席はどの球場でもグラウンドの外にあり、本塁と全部の塁が画面に入る', () => {
    expect(specs.length).toBeGreaterThan(20);
    for (const spec of specs) {
      const bm = computeStadiumBoundaryMetrics(spec);
      for (const { id } of SPECTATOR_SEATS) {
        for (const aspect of [4 / 3, 16 / 9, 2.2]) {
          const c = spectatorPlacement(spec, id, aspect);
          const r = Math.hypot(c.pos.x, c.pos.z);
          if (id === 'BACKNET') expect(r).toBeGreaterThan(bm.backstopRadius);
          else if (id === 'FIRST_BASE' || id === 'THIRD_BASE') {
            expect((Math.abs(c.pos.x) + c.pos.z) / Math.SQRT2).toBeGreaterThan(bm.foulWallOffset);
          } else expect(r).toBeGreaterThan(fenceDistance(spec, Math.atan2(c.pos.x, -c.pos.z)));
          for (const p of [[0, 0, 0], [D, 0, -D], [0, 0, -2 * D], [-D, 0, -D]] as [number, number, number][]) {
            const s = project(c, aspect, p);
            expect(Math.abs(s.x), `${spec.name} ${id} x`).toBeLessThanOrEqual(1);
            expect(Math.abs(s.y), `${spec.name} ${id} y`).toBeLessThanOrEqual(1);
            expect(s.z).toBeLessThan(1);
          }
        }
      }
    }
  });

  it('一塁側の席は一塁側、ライト側の席はライト側にある', () => {
    const x = (id: Parameters<typeof spectatorPlacement>[1]) => spectatorPlacement(specs[0], id, 1.78).pos.x;
    expect(x('FIRST_BASE')).toBeGreaterThan(20);
    expect(x('THIRD_BASE')).toBeLessThan(-20);
    expect(x('RIGHT')).toBeGreaterThan(20);
    expect(x('LEFT')).toBeLessThan(-20);
  });

  it('ベンチの視点は一塁側・三塁側のベンチの中にあり、投手と打者が画面に入る', () => {
    expect(FIRST_PERSON_ROLES.filter((r) => r.group === 'ベンチ').map((r) => r.label)).toEqual(['1塁側ベンチ', '3塁側ベンチ']);
    for (const spec of specs) for (const side of [1, -1] as const) {
      const pos = benchEyePosition(spec, side);
      expect(Math.sign(pos.x), spec.name).toBe(side);
      const d = dugoutOf(spec, side);
      if (d) {
        const { s, p } = fieldToLine(side, pos);
        expect(s, spec.name).toBeGreaterThan(d.s0);
        // 開く扉には重ならない
        expect(s, spec.name).toBeLessThan(d.gateS - 1.2);
        expect(p, spec.name).toBeGreaterThan(d.wallAt(s));
        expect(p, spec.name).toBeLessThan(d.wallAt(s) + 2.8);
      }
      for (const p of [[0, 1, 0.5], [0, 1.5, -18.44]] as [number, number, number][]) {
        const q = project({ pos, lookAt: { x: 0, y: 1.2, z: -8 }, fov: 44 }, 16 / 9, p);
        expect(Math.abs(q.x), spec.name).toBeLessThan(0.95);
        expect(q.z).toBeLessThan(1);
      }
    }
  });

  it('観客席の首振りで、フェアの打球がどこへ飛んでも画面に入る', () => {
    for (const spec of specs) for (const { id } of SPECTATOR_SEATS) {
      const c = spectatorPlacement(spec, id, 16 / 9);
      for (const deg of [-40, -20, 0, 20, 40]) for (const r of [25, 60, 85]) {
        const a = (deg * Math.PI) / 180;
        const ball = { x: r * Math.sin(a), y: 2, z: -r * Math.cos(a) };
        if (Math.hypot(ball.x - c.pos.x, ball.z - c.pos.z) < 20) continue;
        const g = spectatorGaze(c, ball);
        const look = {
          x: c.pos.x + Math.sin(g.yaw) * Math.cos(g.pitch), y: c.pos.y + Math.sin(g.pitch), z: c.pos.z + Math.cos(g.yaw) * Math.cos(g.pitch),
        };
        const s = project({ ...c, lookAt: look }, 16 / 9, [ball.x, ball.y, ball.z]);
        expect(Math.max(Math.abs(s.x), Math.abs(s.y)), `${spec.name} ${id} ${deg} ${r}`).toBeLessThan(1);
        expect(s.z).toBeLessThan(1);
      }
    }
  });

  it('TV中継の投球画面は、投手が左・捕手が右で、ほぼ同じ大きさに写る', () => {
    for (const spec of specs) {
      const c = tvPitchPlacement(spec);
      const h = (x: number, z: number) => project(c, 16 / 9, [x, 1.8, z]).y - project(c, 16 / 9, [x, 0, z]).y;
      const pitcher = project(c, 16 / 9, [0, 1, -18.44]);
      const catcher = project(c, 16 / 9, [0, 1, 1.2]);
      expect(pitcher.x).toBeLessThan(-0.1);
      expect(pitcher.x).toBeGreaterThan(-0.6);
      expect(catcher.x).toBeGreaterThan(0.1);
      expect(catcher.x).toBeLessThan(0.6);
      expect(h(0, -18.44) / h(0, 1.2)).toBeLessThan(1.3);
    }
  });

  it('打者アップは、打席の左右に合わせて顔の側から撮る', () => {
    expect(batterCloseUpPlacement({ x: -0.9, y: 1.6, z: 0.2 }, 'R', 0).pos.x).toBeGreaterThan(5);
    expect(batterCloseUpPlacement({ x: 0.9, y: 1.6, z: 0.2 }, 'L', 0).pos.x).toBeLessThan(-5);
  });

  it('一人称の視線は首の回る範囲を超えない', () => {
    const eye = { x: 0, y: 1.6, z: 0 };
    expect(resolveGaze(eye, { x: 10, y: 1.6, z: 0 }, null, 0.7).yaw).toBeCloseTo(Math.PI / 2);
    expect(resolveGaze(eye, { x: 0, y: 1.6, z: -10 }, 0, 0.7).yaw).toBeCloseTo(0.7, 1);
    expect(resolveGaze(eye, { x: 0, y: 99, z: 1 }, null, 1).pitch).toBeLessThan(1.1);
  });
});
