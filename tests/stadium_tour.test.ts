import { describe, expect, it } from 'vitest';
import { getAllStadiumCatalog } from '../src/render/stadium';
import { dragTour, startTour, TOUR_VIEWS, tourPlacement, zoomTour } from '../src/render/stadiumTour';

const specs = getAllStadiumCatalog().map((e) => e.spec);
const finite = (o: object) => Object.values(o).every(Number.isFinite);

describe('球場を見るモードの視点', () => {
  it('どの球場・場所でも、地面より上から有効な向きで見る', () => {
    for (const spec of specs) for (const { id } of TOUR_VIEWS) {
      const p = tourPlacement(spec, startTour(spec, id, 16 / 9), 16 / 9);
      expect(finite(p.pos) && finite(p.lookAt), `${spec.name} ${id}`).toBe(true);
      expect(p.pos.y).toBeGreaterThan(1.5);
      expect(p.fov).toBeGreaterThan(5);
      expect(p.fov).toBeLessThan(90);
    }
  });

  it('右へドラッグすると左を向き、いくら動かしても裏返らない', () => {
    const s = startTour(specs[0], 'BACKNET', 16 / 9);
    expect(dragTour(s, 0.3, 0).yaw).toBeLessThan(s.yaw);
    expect(Math.abs(dragTour(s, 0, 99).pitch)).toBeLessThan(Math.PI / 2);
    const air = startTour(specs[0], 'AIR', 16 / 9);
    for (const dy of [-99, 99]) {
      const p = tourPlacement(specs[0], dragTour(air, 0, dy), 16 / 9);
      expect(p.pos.y).toBeGreaterThan(5);
    }
  });

  it('拡大・縮小は決まった範囲で止まる', () => {
    for (const view of ['AIR', 'HOME'] as const) {
      const s = startTour(specs[0], view, 16 / 9);
      expect(zoomTour(s, 1e-6)).toEqual(zoomTour(s, 1e-9));
      expect(zoomTour(s, 1e6)).toEqual(zoomTour(s, 1e9));
    }
  });
});
