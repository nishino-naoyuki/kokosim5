import { describe, expect, it } from 'vitest';
import { createOpponentRoster } from '../src/core/opponents';
import { allSchools } from '../src/core/schools';
import { flightOf, PITCH_LABELS, pitchReady, throwPitch, type PitchTest } from '../src/dev/ballLabLogic';
import { createLiveMatch } from '../src/match/engine';
import { STADIUMS } from '../src/render/stadium';

const uniform = { capColor: '#000', shirtColor: '#fff', pantsColor: '#fff', underShirtColor: '#000' };
const team = (id: string, i: number) => ({ id, name: id, prefecture: '', isPlayerTeam: false, roster: createOpponentRoster('lab', allSchools()[i], 2026, 'SUMMER', id), uniform });
const match = createLiveMatch({ matchId: 'lab', tournamentTitle: '', roundName: '', stadium: STADIUMS.koshien, teamA: team('A', 0), teamB: team('B', 1) });
const base: PitchTest = { form: 'OVERHAND_HIGH', throws: 'R', type: 'ストレート', bats: 'R', arm: 50, formSkill: 50, control: 50, breaking: 50 };
const many = (over: Partial<PitchTest>, n = 120) => {
  const t = { ...base, ...over };
  const ready = pitchReady(match, t);
  return Array.from({ length: n }, (_, i) => throwPitch(ready, t, `${i}`));
};
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

describe('投球のテスト', () => {
  it('選んだ球種を、選んだ左右の投手が投げる。打者は振らない', () => {
    for (const type of PITCH_LABELS) for (const breaking of [0, 90]) {
      const list = many({ type, breaking, throws: 'L' }, 6);
      expect(list.every((o) => o.pitchType === type && ['BALL', 'CALLED_STRIKE', 'DEADBALL'].includes(o.ballResult))).toBe(true);
    }
    expect(pitchReady(match, { ...base, throws: 'L' }).teamB.pitcher.player.throws).toBe('L');
  });
  it('肩とフォームで速くなり、制球でストライクが増える', () => {
    const speed = (over: Partial<PitchTest>) => mean(many(over).map((o) => o.speedKmh));
    expect(speed({ arm: 90 })).toBeGreaterThan(speed({}) + 5);
    expect(speed({ formSkill: 90 })).toBeGreaterThan(speed({}) + 3);
    const strikes = (control: number) => many({ control }, 400).filter((o) => o.ballResult === 'CALLED_STRIKE').length;
    expect(strikes(95)).toBeGreaterThan(strikes(5) + 30);
  });
  it('元の試合は変わらない', () => {
    const before = JSON.stringify(match);
    many({ type: 'フォーク' }, 3);
    expect(JSON.stringify(match)).toBe(before);
  });
});

describe('打球のテスト', () => {
  it('初速・仰角・方向で行き先が変わる', () => {
    const at = (exit: number, launch: number, spray: number) => flightOf({ exit, launch, spray, bats: 'R', speed: 50 }, STADIUMS.koshien);
    expect(at(172, 28, -20).result).toBe('本塁打');
    expect(at(150, 20, 60).result).toBe('ファウル');
    expect(at(120, -4, 0).result).toBe('グラウンドの中');
    expect(at(170, 15, -10).result).toBe('フェンスまで転がる');
    // 本塁打とフェンス手前の間には、直撃がある
    const wall = Array.from({ length: 60 }, (_, i) => at(140 + i / 2, 25, 0)).filter((f) => f.result === 'フェンス直撃');
    expect(wall.length).toBeGreaterThan(0);
    expect(wall.every((f) => f.carryM > 100)).toBe(true);
    expect(at(150, 25, 0).carryM).toBeGreaterThan(at(120, 25, 0).carryM + 15);
  });
});
