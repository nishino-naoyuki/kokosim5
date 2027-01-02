import { describe, expect, it } from 'vitest';
import { createAbilities, pitchVelocity, topSpeed, velocityScore } from '../src/core/abilities';
import { mixOf } from '../src/core/pitchCall';
import { changesThrow, FORM_EFFECTS, formEffectLines, formMatchup, payFormChange, pitchingFormOf, PITCHING_FORM_SHARE, type PitchingFormId } from '../src/core/pitchingForm';
import { pitchSkill } from '../src/core/pitchTypes';
import { injuryRate, pitchCost, quickSec } from '../src/core/traits';
import type { Player } from '../src/core/types';
import { atBatOf, createAverageBatter, createLiveMatch, createTestPitcher, stepPitch } from '../src/match/engine';
import { Rng } from '../src/core/rng';
import { STADIUMS } from '../src/render/stadium';

const pitcher = (form: PitchingFormId, level = 60): Player => ({
  ...createTestPitcher({ arm: level, form: level, control: level, breaking: level, stamina: 60, guts: 50, condition: 0, throws: 'R' }), forms: { pitching: { form, edits: {} } },
});
const over = pitcher('OVERHAND_HIGH');

describe('投球フォームごとの能力の補正', () => {
  it('オーバースローは補正なし。どのフォームも、球速はオーバーを超えない', () => {
    for (const level of [5, 40, 60, 97]) {
      const base = pitcher('OVERHAND_LOW', level);
      expect(topSpeed(base)).toBe(pitchVelocity(level, level));
      for (const [form] of PITCHING_FORM_SHARE) {
        const p = pitcher(form, level);
        expect(topSpeed(p) - topSpeed(base)).toBeCloseTo(FORM_EFFECTS[form].kmh);
        expect(topSpeed(p)).toBeLessThanOrEqual(topSpeed(base));
        expect(velocityScore(p)).toBeLessThanOrEqual(velocityScore(base));
      }
    }
    expect(formEffectLines('OVERHAND_HIGH')).toEqual([]);
  });

  it('球の打ちにくさは、同じ球速になる能力の投手と同じになる', () => {
    const side = pitcher('SIDEARM');
    const v = velocityScore(side);
    expect(pitchVelocity(v, v)).toBeCloseTo(topSpeed(side));
  });

  it('制球とキレは、球種ごとに決めた分だけ変わる', () => {
    for (const [form] of PITCHING_FORM_SHARE) for (const type of ['ストレート', 'スライダー', 'カーブ', 'フォーク', 'シンカー', 'チェンジアップ']) {
      const [a, b] = [pitchSkill(over, type), pitchSkill(pitcher(form), type)];
      expect(b.control - a.control).toBeCloseTo(FORM_EFFECTS[form].control);
      expect(b.sharp - a.sharp).toBeCloseTo(FORM_EFFECTS[form].sharp[type] ?? 0);
    }
  });

  it('打者の左右と、対戦の回数。両打ちは、いつも反対側', () => {
    const [side, sub] = [pitcher('SIDEARM'), pitcher('SUBMARINE')];
    expect([formMatchup(side, 'R', 1), formMatchup(side, 'L', 1), formMatchup(side, 'S', 1)]).toEqual([4, -4, -4]);
    expect(formMatchup({ ...side, throws: 'L' }, 'L', 1)).toBe(4);
    expect([1, 2, 3, 4].map((n) => formMatchup(sub, 'L', n))).toEqual([6, 3, 0, 0]);
    expect(formMatchup(over, 'R', 1)).toBe(0);
  });

  it('クイック・体力・けが。けがは投手だけ', () => {
    expect(quickSec(pitcher('SUBMARINE'))).toBeCloseTo(0.04);
    expect(pitchCost(pitcher('THREE_QUARTERS'))).toBeCloseTo(0.95);
    expect(injuryRate(pitcher('SIDEARM'))).toBeCloseTo(0.95);
    expect(injuryRate({ ...pitcher('SIDEARM'), position: 'CF' })).toBe(1);
  });

  it('同じ部員のフォームを変えると、他校どうしの計算で使う値もすぐ変わる', () => {
    const p = pitcher('OVERHAND_HIGH');
    const before = mixOf(p, 55).control;
    p.forms = { pitching: { form: 'THREE_QUARTERS', edits: {} } };
    expect(mixOf(p, 55).control).toBeCloseTo(before + 3, 0);
  });
});

describe('投げ方の変更', () => {
  it('投げ方が変わるときだけ、能力の「投球フォーム」を5下げる', () => {
    expect(changesThrow('OVERHAND_HIGH', 'OVERHAND_LOW')).toBe(false);
    expect(changesThrow('SIDEARM', 'SIDEARM')).toBe(false);
    expect(changesThrow('OVERHAND_HIGH', 'SIDEARM')).toBe(true);
    expect(changesThrow('SIDEARM', 'OVERHAND_LOW')).toBe(true);
    const p = { abilities: { ...createAbilities(50), form: 52.5 } };
    payFormChange(p);
    expect(p.abilities).toEqual({ ...createAbilities(50), form: 47.5 });
    p.abilities.form = 3;
    payFormChange(p);
    expect(p.abilities.form).toBe(1);
  });
  it('読めない型は、生まれつきの型になる', () => {
    expect(pitchingFormOf({ faceSeed: 's1', forms: { pitching: { form: 'NOPE', edits: {} } } })).toBe(pitchingFormOf({ faceSeed: 's1' }));
  });
});

describe('対戦の回数', () => {
  it('投手と打者の組み合わせごとに数え、投手が代わると1度目に戻る', () => {
    const roster = (id: string) => [
      { ...over, id: `${id}-p` }, ...Array.from({ length: 9 }, (_, i) => ({ ...createAverageBatter(i + 1), id: `${id}-${i}` })),
    ];
    const uniform = { capColor: '#000', shirtColor: '#fff', pantsColor: '#fff', underShirtColor: '#000' };
    const team = (id: string) => ({ id, name: id, prefecture: '福岡県', isPlayerTeam: false, uniform, roster: roster(id) });
    const m = createLiveMatch({ matchId: 'meet', tournamentTitle: '', roundName: '', stadium: { ...STADIUMS.koshien }, teamA: team('A'), teamB: team('B') });
    const rng = new Rng('meet');
    expect(atBatOf(m).meet).toBe(1);
    for (let i = 0; i < 1500 && !(m.teamA.currentBatterIndex === 0 && Object.keys(m.teamA.met ?? {}).length === 9 && !m.isBottom) && !m.isGameOver; i++) stepPitch(m, rng);
    expect(m.isGameOver).toBe(false);
    const at = atBatOf(m);
    expect(at.meet).toBe(at.turn);
    expect(at.meet).toBe(2);
    m.teamB.pitcher = { ...m.teamB.pitcher, player: { ...over, id: 'B-relief' } };
    expect(atBatOf(m).meet).toBe(1);
    expect(atBatOf(m).turn).toBe(2);
  });
});
