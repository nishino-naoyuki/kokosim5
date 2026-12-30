import { describe, expect, it } from 'vitest';
import { postureChanges, RUN_CLIP_NAMES, runClip, type RunClipId } from '../src/dev/runClips';

const flow = (id: RunClipId, ability = 60) => postureChanges(runClip(id, ability, 'R')).map((c) => c.posture);

describe('走塁の確認画面の動き', () => {
  it('どの動きも、走力や打席を変えても最後まで再生できる', () => {
    for (const id of Object.keys(RUN_CLIP_NAMES) as RunClipId[]) for (const ability of [25, 60, 95]) for (const bats of ['R', 'L'] as const) {
      const c = runClip(id, ability, bats);
      expect(c.endSec - c.startSec, id).toBeGreaterThan(1);
      expect(c.endSec - c.startSec, id).toBeLessThan(40);
      for (let t = c.startSec; t <= c.endSec; t += 0.05) {
        const s = c.timeline.sample(t);
        expect([s.x, s.z, s.dirX, s.dirZ, s.speedMps, s.slideP].every(Number.isFinite), id).toBe(true);
      }
    }
  });
  it('姿勢が、試合と同じ順に出る', () => {
    expect(flow('STEAL')).toEqual(['LEAD', 'SHUFFLE', 'RUN', 'SLIDE', 'STAND']);
    expect(flow('FIRST').slice(0, 2)).toEqual(['BATTING', 'RUN']);
    expect(flow('DOUBLE')).toEqual(['BATTING', 'RUN', 'SLIDE', 'STAND']);
    expect(flow('TAG')).toEqual(expect.arrayContaining(['TAG_UP', 'RUN', 'SLIDE']));
  });
});
