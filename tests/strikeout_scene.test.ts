import { describe, expect, it } from 'vitest';
import { GRIEF_NAMES, GRIEF_ODDS, strikeoutScene, type BatterGrief } from '../src/match/strikeoutScene';
import type { PitchOutcome } from '../src/match/types';
import { seeded } from '../src/render/meshKit';

const before = { inning: 3, scoreA: 0, scoreB: 0, bases: { b1: null, b2: null, b3: null } };
const out = (ballResult: 'CALLED_STRIKE' | 'SWINGING_STRIKE', pitchType = 'ストレート', plateZ = 0.8) => ({
  pitchType, speedKmh: 140, ballResult, runsScored: 0, outsAdded: 1, description: '三振', tracking: { pitchType, pitchSpeedKmh: 140, pitchZone: 'CENTER', plateX: 0, plateZ },
}) as PitchOutcome;
const seen = (o: PitchOutcome, last: BatterGrief | null = null) => {
  const rand = seeded('grief');
  return new Set(Array.from({ length: 600 }, () => strikeoutScene(before, o, false, rand, last)?.batter));
};

describe('三振した打者のしぐさ', () => {
  it('12種類とも、どこかの場面で出る', () => {
    const used = new Set(Object.values(GRIEF_ODDS).flatMap((o) => Object.keys(o)));
    expect([...used].sort()).toEqual(Object.keys(GRIEF_NAMES).sort());
    expect(used.size).toBe(12);
  });
  it('空振りでも見逃しでも、うなずく・すぐ帰る・頭をコツンが出る', () => {
    for (const r of ['CALLED_STRIKE', 'SWINGING_STRIKE'] as const) for (const k of ['NOD', 'LEAVE', 'DASH', 'TAP'] as const) expect(seen(out(r)).has(k)).toBe(true);
  });
  it('腰砕けは低めの変化球の空振りだけ。見逃しでは、バットを見つめたり振り直したりしない', () => {
    expect(seen(out('SWINGING_STRIKE', 'フォーク', 0.3)).has('BUCKLE')).toBe(true);
    expect(seen(out('SWINGING_STRIKE')).has('BUCKLE')).toBe(false);
    const called = seen(out('CALLED_STRIKE'));
    for (const k of ['BUCKLE', 'STARE', 'PRACTICE'] as const) expect(called.has(k)).toBe(false);
  });
  it('前の三振と同じしぐさは続かない', () => {
    for (const k of Object.keys(GRIEF_NAMES) as BatterGrief[]) expect(seen(out('SWINGING_STRIKE'), k).has(k)).toBe(false);
  });
});
