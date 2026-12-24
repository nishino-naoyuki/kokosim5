import { describe, expect, it } from 'vitest';
import {
  calcFullPitchSequencePhase,
  isRealisticPitchEasingActive,
  setRealisticPitchEasing,
} from '../src/render/match3d';
import { PITCH_RELEASE_MS, PITCH_TOTAL_MS, pitcherPhaseAtMs } from '../src/render/pitcherMotion';

describe('Pitch Animation Biomechanics Easing & Safety Toggle', () => {
  it('real-time clock runs from set, through release, to fielding stance monotonically', () => {
    expect(pitcherPhaseAtMs(0)).toBeCloseTo(0.0, 3);
    expect(pitcherPhaseAtMs(PITCH_RELEASE_MS)).toBeCloseTo(0.68, 3);
    expect(pitcherPhaseAtMs(PITCH_TOTAL_MS)).toBeCloseTo(1.0, 3);
    expect(pitcherPhaseAtMs(PITCH_TOTAL_MS + 500)).toBe(1);

    let prev = -1;
    for (let ms = 0; ms <= PITCH_TOTAL_MS; ms += 10) {
      const val = pitcherPhaseAtMs(ms);
      expect(val).toBeGreaterThan(prev);
      prev = val;
    }
  });

  it('full pitch sequence smoothly bridges windup and follow-through', () => {
    expect(calcFullPitchSequencePhase(0)).toBeCloseTo(0.0, 3);
    expect(calcFullPitchSequencePhase(PITCH_RELEASE_MS / PITCH_TOTAL_MS)).toBeCloseTo(0.68, 3);
    expect(calcFullPitchSequencePhase(1.0)).toBeCloseTo(1.0, 3);

    let prev = -1;
    for (let i = 0; i <= 100; i++) {
      const p = i / 100;
      const val = calcFullPitchSequencePhase(p);
      expect(val).toBeGreaterThanOrEqual(prev);
      prev = val;
    }
  });

  it('safety toggle enables switching realistic easing on and off', () => {
    setRealisticPitchEasing(false);
    expect(isRealisticPitchEasingActive).toBe(false);
    setRealisticPitchEasing(true);
    expect(isRealisticPitchEasingActive).toBe(true);
  });
});
