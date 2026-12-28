import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import type { PitchOutcome } from '../src/match/types';
import { DEFAULT_DISPLAY, parseDisplay } from '../src/ui/matchDisplay';
import { homerunText, playCall } from '../src/ui/playCallout';

const make = (p: Partial<PitchOutcome>, tracking: Partial<PitchOutcome['tracking']> = {}): PitchOutcome => ({
  pitchType: 'ストレート', speedKmh: 140, ballResult: 'IN_PLAY', runsScored: 0, outsAdded: 0, description: '',
  ...p,
  tracking: { pitchType: 'ストレート', pitchSpeedKmh: 140, pitchZone: 'CENTER', ...tracking },
});
const hit = (inPlayOutcome: PitchOutcome['inPlayOutcome'], primaryFielderRole = 'CF') => playCall(make({ inPlayOutcome }, { primaryFielderRole }));

describe('判定の文字は、実際の処理と一致する', () => {
  it('打球で出すのは、アウト・セーフ・ホームランだけ', () => {
    expect(hit('1B')).toBeNull();
    expect(hit('2B')).toBeNull();
    expect(hit('3B')).toBeNull();
    expect(hit('1B', 'SS')?.kind).toBe('SAFE');
    expect(hit('ERROR', '3B')?.kind).toBe('SAFE');
    expect(hit('FIELDERS_CHOICE', 'P')?.kind).toBe('SAFE');
    expect(hit('HR')?.kind).toBe('HOMERUN');
    for (const x of ['GROUNDOUT', 'FLYOUT', 'LINEOUT', 'DOUBLE_PLAY', 'SAC_BUNT', 'SAC_FLY'] as const) expect(hit(x)?.kind, x).toBe('OUT');
    const nailed = make({ inPlayOutcome: '1B', outsAdded: 1 }, { primaryFielderRole: 'CF', runnerMoves: [{ from: 2, to: 4, out: true, speed: 50, accel: 50, reaction: 50 }] });
    expect(playCall(nailed)?.kind).toBe('OUT');
  });

  it('盗塁は成否を出し、ただのボールとしては扱わない', () => {
    expect(playCall(make({ ballResult: 'BALL' }, { steal: { from: 1, success: true } }))?.kind).toBe('SAFE');
    expect(playCall(make({ ballResult: 'BALL' }, { steal: { from: 2, success: false } }))?.kind).toBe('OUT');
    expect(playCall(make({ ballResult: 'BALL' }))?.kind).toBe('BALL');
    // 空振りしたスクイズの三塁走者
    expect(playCall(make({ ballResult: 'SWINGING_STRIKE', outsAdded: 1, description: 'バントは空振り！' }, { steal: { from: 3, success: false } }))?.kind).toBe('OUT');
  });

  it('投球の判定', () => {
    expect(playCall(make({ ballResult: 'SWINGING_STRIKE', outsAdded: 1, description: '空振り三振！' }))?.kind).toBe('STRIKEOUT');
    expect(playCall(make({ ballResult: 'BALL', description: '四球！' }))?.kind).toBe('WALK');
    expect(playCall(make({ ballResult: 'FOUL' }))?.kind).toBe('FOUL');
  });
});

describe('ホームランの文字', () => {
  it('打点ごとに変わり、ツーランとスリーランは改行する', () => {
    expect([1, 2, 3, 4].map((n) => homerunText(n))).toEqual(['ソロホームラン', 'ツーラン\nホームラン', 'スリーラン\nホームラン', '満塁ホームラン！']);
  });
  it('逆転と同点のときだけ、頭に付ける', () => {
    expect(homerunText(1, -1)).toBe('同点ソロホームラン');
    expect(homerunText(2, -1)).toBe('逆転ツーラン\nホームラン');
    expect(homerunText(3, -3)).toBe('同点スリーラン\nホームラン');
    expect(homerunText(4, -3)).toBe('逆転満塁ホームラン！');
    // まだ負けている・同点から・リードを広げる
    expect([homerunText(1, -2), homerunText(1, 0), homerunText(1, 3)]).toEqual(Array(3).fill('ソロホームラン'));
  });
  it('サヨナラのときは、同点からでも逆転でも、頭に「サヨナラ」を付ける', () => {
    expect([1, 2, 3, 4].map((n) => homerunText(n, 0, true))).toEqual(['サヨナラ\nソロホームラン', 'サヨナラツーラン\nホームラン', 'サヨナラスリーラン\nホームラン', 'サヨナラ\n満塁ホームラン！']);
    expect(homerunText(4, -3, true)).toBe('サヨナラ\n満塁ホームラン！');
    expect(playCall(make({ inPlayOutcome: 'HR', runsScored: 2 }), -1, true)?.main).toBe('サヨナラツーラン\nホームラン');
  });
  it('試合の1球では、打点と打つ前の点差から決める', () => {
    const o = make({ inPlayOutcome: 'HR', runsScored: 3 });
    expect(playCall(o, -2)?.main).toBe('逆転スリーラン\nホームラン');
    expect(playCall(o)?.main).toBe('スリーラン\nホームラン');
  });
  it('出す文字は、どれもフォントに入っている', () => {
    const listed = new Set(/^> (.+)$/m.exec(readFileSync('public/fonts/README.md', 'utf8'))![1]);
    const code = ['src/ui/playCallout.ts', 'src/ui/CalloutOverlay.ts'].map((f) => readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').replace(/includes\('[^']*'\)/g, '')).join('');
    const words = [...code.matchAll(/'([^'\n]*[ぁ-んァ-ヶ一-龠][^'\n]*)'/g)].map((x) => x[1].replaceAll('\\n', '')).filter((w) => !/[表裏攻]/.test(w));
    expect(words.length).toBeGreaterThan(15);
    for (const w of words) expect([...w].filter((c) => !listed.has(c)), w).toEqual([]);
  });
});

describe('表示の設定', () => {
  it('打球データは、はじめは出さない。判定の文字は小さい', () => {
    expect(DEFAULT_DISPLAY).toMatchObject({ tracking: false, size: 'S', playCalls: true });
    expect(parseDisplay(null)).toEqual(DEFAULT_DISPLAY);
  });
  it('選んだ設定を読み戻し、知らない値や壊れた値は既定にする', () => {
    expect(parseDisplay(JSON.stringify({ tracking: true, size: 'L', place: 'LEFT', homerun: false }))).toEqual({ ...DEFAULT_DISPLAY, tracking: true, size: 'L', place: 'LEFT', homerun: false });
    expect(parseDisplay('{"size":"XXL","place":3,"score":"no"}')).toEqual(DEFAULT_DISPLAY);
    expect(parseDisplay('{こわれた')).toEqual(DEFAULT_DISPLAY);
    expect(parseDisplay('null')).toEqual(DEFAULT_DISPLAY);
  });
});
