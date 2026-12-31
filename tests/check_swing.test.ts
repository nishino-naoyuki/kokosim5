import { describe, expect, it } from 'vitest';
import { directHomeRangeM, planOutfieldReturnThrow, STRONG_ARM, type FielderFullAttributes } from '../src/core/fieldingPhysics';
import { createOpponentRoster } from '../src/core/opponents';
import { schoolsOf } from '../src/core/schools';
import { Rng } from '../src/core/rng';
import { catcherCaught, swingHeard } from '../src/audio/soundRules';
import { appealCallText, appealText, batAngleAt, checkSwingPhaseAt, judgeCheckSwing, stopSwing, SWUNG_DEG, swingPhaseAt } from '../src/match/checkSwing';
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
    expect(half.length / GAMES).toBeLessThan(14);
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

  it('振ったかどうかは、バットが止まった所の角度だけで決まる', () => {
    for (const { tracking } of half) {
      const c = tracking.checkSwing!;
      expect(c.angleDeg).toBeCloseTo(batAngleAt(c.stop));
      expect(c.swung).toBe(c.angleDeg > SWUNG_DEG);
    }
  });

  it('塁審に確かめるのは、右打席なら一塁、左打席なら三塁', () => {
    const asked = half.filter((o) => o.tracking.checkSwing!.appeal);
    for (const side of ['R', 'L'] as const) {
      const mine = asked.filter((o) => o.tracking.batterSide === side);
      expect(mine.length).toBeGreaterThan(0);
      for (const o of mine) expect(o.tracking.checkSwing!.base).toBe(side === 'L' ? 3 : 1);
    }
    expect(asked.some((o) => o.tracking.checkSwing!.swung)).toBe(true);
    expect(asked.some((o) => !o.tracking.checkSwing!.swung)).toBe(true);
  });

  it('大きく振った球と、早くに止めた球は、塁審に確かめない', () => {
    expect(judgeCheckSwing(0.866, 0.02, 'R')).toMatchObject({ swung: true, appeal: false });
    expect(judgeCheckSwing(0.8, 0.02, 'R')).toMatchObject({ swung: false, appeal: false });
    expect(judgeCheckSwing(0.85, 0.02, 'L')).toMatchObject({ swung: true, appeal: true, base: 3 });
    expect(judgeCheckSwing(0.834, 0.02, 'R')).toMatchObject({ swung: false, appeal: true, base: 1 });
  });

  it('三振と四球になった1球にも、ハーフスイングの記録が残る', () => {
    const last = all.filter((o) => o.description.includes('ハーフスイング') && /三振|四球/.test(o.description));
    expect(last.length).toBeGreaterThan(0);
    for (const o of last) expect(o.tracking.checkSwing).toBeDefined();
  });

  it('球が逸れた球と、走者がスタートを切った球では起きない', () => {
    for (const o of half) {
      expect(o.tracking.loose?.length ?? 0).toBe(0);
      expect(o.tracking.earlyFrom?.length ?? 0).toBe(0);
    }
  });

  it('選球眼がよく力のある打者ほど、止められる', () => {
    const rate = (eye: number, power: number) => {
      const got = Array.from({ length: 3000 }, (_, i) => stopSwing({ speedKmh: 130, proximity: 0.5, eye, power, side: 'R', notice: 'EARLY', rng: new Rng(`s${i}`) })).filter((c) => c !== null);
      return got.filter((c) => c.swung).length / got.length;
    };
    expect(rate(90, 80)).toBeLessThan(rate(20, 30));
  });

  it('画面のバットは、計算で決まった所で止まる', () => {
    for (const { tracking } of half.slice(0, 30)) {
      const c = tracking.checkSwing!;
      const phases = Array.from({ length: 400 }, (_, i) => checkSwingPhaseAt(-0.3 + i * 0.001, c, 0.45).phase);
      expect(Math.max(...phases)).toBeCloseTo(c.stop, 3);
      for (let i = 1; i < phases.length; i++) expect(Math.abs(phases[i] - phases[i - 1])).toBeLessThan(0.006);
    }
    expect(swingPhaseAt(1)).toBeCloseTo(0.8368);
  });

  it('塁審が判定するまで、音と文字から結果が分からない', () => {
    for (const o of half) {
      expect(swingHeard(o)).toBe(true);
      expect(catcherCaught(o)).toBe(true);
    }
    for (const base of [1, 3] as const) {
      expect(appealText(base)).not.toMatch(/振った|振っていない|ボール|ストライク|三振|四球/);
      expect(appealCallText({ base, swung: true })).toContain(base === 1 ? '一塁塁審' : '三塁塁審');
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
