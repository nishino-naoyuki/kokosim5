import { describe, expect, it } from 'vitest';
import { directHomeRangeM, planOutfieldReturnThrow, STRONG_ARM, type FielderFullAttributes } from '../src/core/fieldingPhysics';
import { createOpponentRoster } from '../src/core/opponents';
import { schoolsOf } from '../src/core/schools';
import { Rng } from '../src/core/rng';
import { createLiveMatch, stepPitch } from '../src/match/engine';
import { PRACTICE_STADIUMS } from '../src/render/stadium';
import { playCall } from '../src/ui/playCallout';
import type { PitchOutcome } from '../src/match/types';

const uniform = { capColor: '#1e3a8a', shirtColor: '#fff', pantsColor: '#fff', underShirtColor: '#1e3a8a' };

describe('ハーフスイング', () => {
  const all: PitchOutcome[] = [];
  const GAMES = 12;
  for (let g = 0; g < GAMES; g++) {
    const rng = new Rng(`check-${g}`);
    const team = (id: 'A' | 'B') => ({ id, name: id, prefecture: '福岡県', isPlayerTeam: id === 'A', uniform, roster: createOpponentRoster('check', schoolsOf('福岡県')[g * 2 + (id === 'A' ? 0 : 1)], 2026) });
    const m = createLiveMatch({ matchId: `c${g}`, tournamentTitle: '練習試合', roundName: '練習試合', stadium: PRACTICE_STADIUMS.practiceA, teamA: team('A'), teamB: team('B') });
    for (let i = 0; i < 700 && !m.isGameOver; i++) all.push(stepPitch(m, rng));
  }
  const half = all.filter((o) => o.tracking.checkSwing);

  it('1試合に数回だけ起き、止めた場合も取られた場合もある', () => {
    expect(half.length / GAMES).toBeGreaterThan(1);
    expect(half.length / GAMES).toBeLessThan(12);
    expect(half.some((o) => o.tracking.checkSwing!.swung)).toBe(true);
    expect(half.some((o) => !o.tracking.checkSwing!.swung)).toBe(true);
  });

  it('ストライクゾーンを外れた球だけに起き、止めればボール、取られれば空振りになる', () => {
    for (const o of half) {
      expect(o.tracking.inStrikeZone).toBe(false);
      const { swung } = o.tracking.checkSwing!;
      expect(o.ballResult === 'SWINGING_STRIKE').toBe(swung);
      expect(o.description).toContain('ハーフスイング');
      if (!o.tracking.steal && !o.tracking.loose?.length) expect(playCall(o)?.kind).toMatch(swung ? /^(SWINGING_STRIKE|STRIKEOUT)$/ : /^(BALL|WALK)$/);
    }
  });
});

describe('強肩の外野手のバックホーム', () => {
  const plan = (arm: number, z: number, tagHome = true) => {
    const a = (v: number): FielderFullAttributes => ({ fielding: 60, reaction: 60, arm: v, control: 60, guts: 60, speed: 60, accel: 60 }) as FielderFullAttributes;
    return planOutfieldReturnThrow({
      retPos: { x: 10, y: 1, z }, targetBasePos: { x: 0, y: 1, z: 0.2 }, ofRole: 'RF', ofAttrs: a(arm), relaySSAttrs: a(60), relay2BAttrs: a(60),
      receiverFielding: 60, isDeepChase: false, pressureLevel: 0.6, tagHome,
    });
  };
  it('強肩なら、いつもは中継する距離でも直接投げ、中継より早く着く', () => {
    const [strong, usual] = [plan(85, -76), plan(STRONG_ARM - 1, -76)];
    expect(strong.useRelay).toBe(false);
    expect(usual.useRelay).toBe(true);
    expect(strong.totalThrowAndRelaySec).toBeLessThan(usual.totalThrowAndRelaySec);
  });
  it('遠すぎるときと、本塁以外への返球は、強肩でも中継する', () => {
    expect(plan(75, -105).useRelay).toBe(true);
    expect(plan(95, -80, false).useRelay).toBe(true);
    expect(directHomeRangeM(100)).toBeGreaterThan(directHomeRangeM(STRONG_ARM));
    expect(directHomeRangeM(STRONG_ARM - 1)).toBe(0);
  });
});
