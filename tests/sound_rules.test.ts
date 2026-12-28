import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { batQualityOf, catcherCaught, mittKeyOf } from '../src/audio/soundRules';

describe('効果音の使い分け', () => {
  it('捕球音は、99.9→100、139.9→140、149.9→150km/hで切り替わる', () => {
    expect([99.9, 100, 139.9, 140, 149.9, 150, 180].map(mittKeyOf)).toEqual(['mitt_lt100', 'mitt_100_139', 'mitt_100_139', 'mitt_140_149', 'mitt_140_149', 'mitt_150_179', 'mitt_150_179']);
    expect([NaN, Infinity, -1].map(mittKeyOf)).toEqual([null, null, null]);
  });
  it('145km/hの空振りは捕球音だけ、バントは球の速さに関係なくバントの音だけ', () => {
    const miss = { ballResult: 'SWINGING_STRIKE' } as const;
    expect([batQualityOf(miss), catcherCaught(miss), mittKeyOf(145)]).toEqual([null, true, 'mitt_140_149']);
    const bunt = { ballResult: 'IN_PLAY', inPlayOutcome: 'SAC_BUNT', tracking: { pitchSpeedKmh: 155, exitVelocityKmh: 60, isBunt: true } } as const;
    expect([batQualityOf(bunt), catcherCaught(bunt)]).toEqual(['WEAK', false]);
  });
  it('芯で捉えた打球は、アウトでも硬い音。当たり損ねと詰まった打球は弱い音', () => {
    const hit = (o: object, tracking: object) => batQualityOf({ ballResult: 'IN_PLAY', ...o, tracking });
    expect(hit({ inPlayOutcome: 'LINEOUT' }, { exitVelocityKmh: 158, trajectoryType: 'LINER' })).toBe('JUST');
    expect(hit({ inPlayOutcome: 'HR' }, { exitVelocityKmh: 144 })).toBe('JUST');
    expect(hit({}, { exitVelocityKmh: 150, trajectoryType: 'POPOUT' })).toBe('WEAK');
    expect(hit({}, { exitVelocityKmh: 110 })).toBe('WEAK');
    expect(hit({}, { exitVelocityKmh: 130 })).toBe('NORMAL');
  });
  it('死球・申告敬遠・後ろへそらした球では、捕球音を鳴らさない', () => {
    expect(catcherCaught({ ballResult: 'DEADBALL' })).toBe(false);
    expect(catcherCaught({ ballResult: 'INTENTIONAL_WALK' })).toBe(false);
    expect(catcherCaught({ ballResult: 'BALL', tracking: { loose: [{}] } as never })).toBe(false);
    expect(catcherCaught({ ballResult: 'BALL' })).toBe(true);
  });
  it('設定した10個の音声ファイルがある', () => {
    const files = Object.values(JSON.parse(readFileSync('public/sound/sound_config.json', 'utf8')) as Record<string, string>).filter(Boolean);
    expect(files).toHaveLength(10);
    for (const f of files) expect(existsSync(`public/sound/${f}`), f).toBe(true);
  });
});
