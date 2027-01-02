import { describe, expect, it } from 'vitest';
import { meetBat, REPLAY_SEC, replayAt, replayBall, SAMPLE_HIT, swingAt } from '../src/render/showcase/replay';

describe('打った瞬間のVTR', () => {
  it('時刻は戻らず、当たる瞬間をはさむ', () => {
    let last = -Infinity;
    for (let t = 0; t <= REPLAY_SEC; t += 0.02) {
      const now = replayAt(t);
      expect(now).toBeGreaterThanOrEqual(last);
      last = now;
    }
    expect(replayAt(0)).toBeLessThan(-0.3);
    expect(replayAt(REPLAY_SEC)).toBeGreaterThan(0.2);
  });
  it('どこもスローで、当たる前後がいちばん遅い', () => {
    const speed = (t: number) => (replayAt(t + 0.01) - replayAt(t)) / 0.01;
    let hitT = 0;
    while (replayAt(hitT) < 0) hitT += 0.005;
    for (let t = 0; t < REPLAY_SEC - 0.02; t += 0.05) expect(speed(t)).toBeLessThan(0.5);
    expect(speed(hitT)).toBeLessThan(speed(0.1) / 3);
  });
  it('球は、当たる瞬間にバットの芯の位置にある', () => {
    const spot = { x: -0.1, y: 0.8, z: -0.35 };
    const ball = replayBall(meetBat(SAMPLE_HIT, spot), 0)!;
    expect(Math.hypot(ball.x - spot.x, ball.y - spot.y, ball.z - spot.z)).toBeLessThan(0.02);
  });
  it('バットは、当たる瞬間へ向けて振り進む', () => {
    expect(swingAt(-0.1, 0.45)).toBeLessThan(swingAt(0, 0.45));
    expect(swingAt(0, 0.45)).toBeLessThan(swingAt(0.1, 0.45));
  });
});
