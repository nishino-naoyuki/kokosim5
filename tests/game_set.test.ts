import { describe, expect, it } from 'vitest';
import { isPointInStrikeZone, PITCH_BALL_RADIUS } from '../src/core/pitch';
import { jumpAt, planGameSet, walkAlong, type GameSetMan } from '../src/render/gameSet';
import { ZONE_FRAME, ZONE_MARK_COLOR, zoneMarkColor } from '../src/render/strikeZoneFrame';

describe('ストライクゾーンの枠', () => {
  it('球が枠の辺に触れればストライク、離れていればボール', () => {
    const { halfW, bottom, top } = ZONE_FRAME;
    const midZ = (bottom + top) / 2;
    const [touch, off] = [PITCH_BALL_RADIUS - 0.001, PITCH_BALL_RADIUS + 0.001];
    for (const s of [-1, 1]) {
      expect(isPointInStrikeZone(s * (halfW + touch), midZ)).toBe(true);
      expect(isPointInStrikeZone(s * (halfW + off), midZ)).toBe(false);
    }
    expect(isPointInStrikeZone(0, top + touch)).toBe(true);
    expect(isPointInStrikeZone(0, top + off)).toBe(false);
    expect(isPointInStrikeZone(0, bottom - touch)).toBe(true);
    expect(isPointInStrikeZone(0, bottom - off)).toBe(false);
  });

  it('印の色は、いつも判定と同じ', () => {
    for (let x = -0.5; x <= 0.5; x += 0.013) for (let z = 0.2; z <= 1.3; z += 0.017) {
      expect(zoneMarkColor(x, z)).toBe(isPointInStrikeZone(x, z) ? ZONE_MARK_COLOR.STRIKE : ZONE_MARK_COLOR.BALL);
    }
  });
});

describe('試合終了の場面の段取り', () => {
  const mound = { x: 0.12, z: -18.44 };
  const inner: GameSetMan[] = [
    { id: 'C', from: { x: 0.05, z: 1.22 } }, { id: '1B', from: { x: 17, z: -23 } }, { id: '2B', from: { x: 10, z: -35 } },
    { id: '3B', from: { x: -17, z: -23 } }, { id: 'SS', from: { x: -10, z: -35 } },
  ];
  const outer: GameSetMan[] = [
    ...['LF', 'CF', 'RF'].map((id, i) => ({ id, from: { x: -40 + i * 40, z: -75 } })),
    ...[0, 1, 2, 3, 4, 5].map((i) => ({ id: `mate${i}`, from: { x: 22, z: 2 + i }, via: { x: 18, z: 0 } })),
  ];

  it('グラブタッチは、全員が着いてから1人ずつ。最後に全員で合わせる', () => {
    const p = planGameSet('TOUCH', mound, inner, []);
    const touch = p.men.map((m) => m.touchSec!).sort((a, b) => a - b);
    p.men.forEach((m) => expect(m.touchSec!).toBeGreaterThan(m.arriveSec));
    touch.slice(1).forEach((t, i) => expect(t - touch[i]).toBeGreaterThan(0.6));
    expect(p.pitcher.arriveSec).toBeLessThan(touch[0]);
    expect(p.allSec).toBeGreaterThan(touch[touch.length - 1]);
    expect(p.totalSec).toBeLessThan(12);
  });

  it('優勝では全員がマウンドに着き、立つ所が重ならない', () => {
    const p = planGameSet('GATHER', mound, inner, outer);
    expect(p.men).toHaveLength(14);
    const spots = [p.pitcher.to, ...p.men.map((m) => m.to)];
    spots.forEach((a, i) => spots.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.6)));
    for (const m of p.men) {
      const end = walkAlong(m, p.allSec);
      expect(Math.hypot(end.x - m.to.x, end.z - m.to.z)).toBeLessThan(0.01);
      expect(Math.hypot(end.x - mound.x, end.z - mound.z)).toBeLessThan(2.2);
    }
    for (let t = 0; t < 2; t += 0.01) {
      const { air, dip } = jumpAt(t, 3);
      expect(air).toBeGreaterThanOrEqual(0);
      expect(air * dip).toBe(0);
    }
  });
});
