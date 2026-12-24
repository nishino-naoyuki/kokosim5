import { describe, it, expect } from 'vitest';
import type { PitchOutcome } from '../src/match/types';
import { describePlayCallout } from '../src/ui/playCallout';

const make = (p: Partial<PitchOutcome>, tracking: Partial<PitchOutcome['tracking']> = {}): PitchOutcome => ({
  pitchType: 'ストレート', speedKmh: 140, ballResult: 'IN_PLAY', runsScored: 0, outsAdded: 0, description: '',
  ...p,
  tracking: { pitchType: 'ストレート', pitchSpeedKmh: 140, pitchZone: 'CENTER', ...tracking },
});

describe('プレーのテロップは実際の処理内容と一致する', () => {
  it('併殺は処理した野手の番号で表示する', () => {
    const dp = (role: string) => describePlayCallout(make({ inPlayOutcome: 'DOUBLE_PLAY' }, { primaryFielderRole: role }))?.sub;
    expect(dp('SS')).toContain('6-4-3');
    expect(dp('2B')).toContain('4-6-3');
    expect(dp('3B')).toContain('5-4-3');
  });

  it('盗塁は成否と塁を表示し、ただのボールとしては扱わない', () => {
    expect(describePlayCallout(make({ ballResult: 'BALL' }, { steal: { from: 1, success: true } }))?.sub).toBe('二盗成功！');
    expect(describePlayCallout(make({ ballResult: 'BALL' }, { steal: { from: 2, success: false } }))?.kind).toBe('OUT');
    expect(describePlayCallout(make({ ballResult: 'BALL' }))).toBeNull();
  });

  it('長打は打球方向、凡打は捕った野手を表示する', () => {
    expect(describePlayCallout(make({ inPlayOutcome: '2B' }, { sprayAngleDeg: -15 }))?.sub).toContain('左中間');
    expect(describePlayCallout(make({ inPlayOutcome: 'FLYOUT' }, { primaryFielderRole: 'CF' }))?.sub).toBe('センターフライ');
  });
});
