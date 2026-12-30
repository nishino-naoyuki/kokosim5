import { describe, expect, it } from 'vitest';
import { schoolsOf } from '../src/core/schools';
import { createOpponentRoster } from '../src/core/opponents';
import { Rng } from '../src/core/rng';
import { buildLineup } from '../src/game/lineup';
import { buntSkill } from '../src/match/batting';
import { manageCpuTactics } from '../src/match/cpuTactics';
import { createLiveMatch, earlyStarters, stepPitch } from '../src/match/engine';
import type { LiveMatchState, OffenseTactic } from '../src/match/types';
import { STADIUMS } from '../src/render/stadium';

const [a, b] = schoolsOf('鳥取県');
const side = (s: typeof a, mine: boolean) => {
  const roster = createOpponentRoster('tactics', s, 2026);
  return { id: s.id, name: s.name, prefecture: s.prefecture, isPlayerTeam: mine, uniform: s.uniform, roster, starters: buildLineup(roster) };
};
/** 自校（先攻）の攻撃中 */
const setup = (over: Partial<LiveMatchState> = {}): LiveMatchState =>
  Object.assign(createLiveMatch({ matchId: 'x', tournamentTitle: '', roundName: '', stadium: { ...STADIUMS.koshien }, teamA: side(a, true), teamB: side(b, false) }), over);

/** 無死一塁から、この打者が打ち終えるまでバントを続け、走者が二塁へ進んだ割合 */
function buntRate(bunt: number, seed: string): number {
  const rng = new Rng(seed);
  let ok = 0;
  const N = 220;
  for (let i = 0; i < N; i++) {
    const m = setup();
    const batter = m.teamA.lineup[0];
    batter.abilities = { ...batter.abilities, bunt, guts: 55 };
    const runner = m.bases.b1 = m.teamA.lineup[7];
    for (let n = 0; n < 15 && !m.teamA.batterHistory[batter.id]?.length; n++) {
      m.offenseTactic = 'BUNT';
      stepPitch(m, rng);
    }
    // 打者も生きた（バント安打・守備の乱れ）ときも、走者は進んでいる
    if (m.bases.b2?.id === runner.id || m.bases.b3?.id === runner.id || m.scoreA > 0) ok++;
  }
  return ok / N;
}

describe('バント', () => {
  it('上手な選手はたいてい送れ、下手な選手はよく失敗する', () => {
    const [poor, fine] = [buntRate(20, 'bunt/poor'), buntRate(90, 'bunt/fine')];
    expect(poor).toBeLessThan(0.7);
    expect(fine).toBeGreaterThan(0.85);
    expect(fine - poor).toBeGreaterThan(0.25);
  });

  it('終盤の競った場面だけ、度胸がバントのうまさに効く', () => {
    const skill = (guts: number, over: { inning: number; scoreA: number; scoreB: number }) => buntSkill(over, { bunt: 55, guts });
    const early = { inning: 1, scoreA: 0, scoreB: 6 };
    const late = { inning: 9, scoreA: 2, scoreB: 2 };
    expect(Math.abs(skill(90, early) - skill(20, early))).toBeLessThan(3);
    expect(skill(90, late) - skill(20, late)).toBeGreaterThan(8);
  });

  it('当てられなかったスクイズでは、三塁走者が飛び出してアウトになり、次の球には作戦が残らない', () => {
    const rng = new Rng('squeeze');
    let seen = 0;
    for (let i = 0; i < 400 && seen < 3; i++) {
      const m = setup({ outs: 0, offenseTactic: 'SQUEEZE' });
      m.teamA.lineup[0].abilities = { ...m.teamA.lineup[0].abilities, bunt: 10 };
      m.bases.b3 = m.teamA.lineup[8];
      const out = stepPitch(m, rng);
      if (out.tracking.steal?.from !== 3) continue;
      seen++;
      expect(m.bases.b3).toBeNull();
      expect(m.outs).toBe(1);
      expect(m.offenseTactic).toBe('NORMAL');
    }
    expect(seen).toBeGreaterThan(0);
  });
});

describe('走者の作戦', () => {
  it('エンドランは一塁走者、スクイズは三塁走者が投球と同時に走り、セーフティスクイズでは走らない', () => {
    const m = setup();
    m.bases.b1 = m.teamA.lineup[7];
    const starters = (t: OffenseTactic) => earlyStarters(Object.assign(m, { offenseTactic: t }));
    expect(starters('HIT_AND_RUN')).toEqual([1]);
    expect(starters('NORMAL')).toEqual([]);
    m.bases.b1 = null;
    m.bases.b3 = m.teamA.lineup[7];
    expect(starters('SQUEEZE')).toEqual([3]);
    expect(starters('SAFETY_SQUEEZE')).toEqual([]);
  });

  it('ギャンブルスタートは慎重より還りやすく、ライナーで戻れないことがある', () => {
    const run = (thirdRunner: 'GAMBLE' | 'GROUND_GO' | 'CAREFUL', n = 1400) => {
      const rng = new Rng('third');
      // 三塁走者が還った内野ゴロ（野選も含む）の割合
      let [runs, grounders, doubled] = [0, 0, 0];
      for (let i = 0; i < n; i++) {
        const m = setup({ outs: 1, thirdRunner });
        m.bases.b3 = m.teamA.lineup[7];
        const out = stepPitch(m, rng);
        if (out.inPlayOutcome === 'GROUNDOUT' || out.inPlayOutcome === 'FIELDERS_CHOICE') { grounders++; runs += out.runsScored; }
        if (out.tracking.doubledOff) doubled++;
      }
      return { rate: runs / Math.max(1, grounders), doubled };
    };
    const [gamble, careful] = [run('GAMBLE', 5000), run('CAREFUL')];
    const go = run('GROUND_GO');
    expect(gamble.rate).toBeGreaterThan(go.rate);
    expect(go.rate).toBeGreaterThan(careful.rate + 0.12);
    expect(gamble.rate).toBeGreaterThan(0.5);
    expect(gamble.doubled).toBeGreaterThan(0);
    expect(careful.doubled).toBe(0);
  }, 60000);
});

describe('相手校の監督の作戦', () => {
  const orders = (mine: boolean) => {
    const rng = new Rng('cpu');
    const got = new Map<string, number>();
    for (let i = 0; i < 600; i++) {
      const m = setup();
      m.isBottom = !mine;
      const attack = mine ? m.teamA : m.teamB;
      attack.currentBatterIndex = i % 9;
      if (i % 2) m.bases.b1 = attack.lineup[(i + 5) % 9];
      else Object.assign(m, { inning: 8, outs: 1 }).bases.b3 = attack.lineup[(i + 5) % 9];
      manageCpuTactics(m, rng);
      got.set(m.offenseTactic, (got.get(m.offenseTactic) ?? 0) + 1);
    }
    return got;
  };
  it('送りバントもスクイズも使い、いつもではない', () => {
    const got = orders(false);
    expect(got.get('BUNT')!).toBeGreaterThan(60);
    expect(got.get('BUNT')!).toBeLessThan(280);
    expect((got.get('SQUEEZE') ?? 0) + (got.get('SAFETY_SQUEEZE') ?? 0)).toBeGreaterThan(10);
  });
  it('自校の攻撃の作戦には、手を出さない', () => {
    expect([...orders(true).keys()]).toEqual(['NORMAL']);
  });
});

describe('球数', () => {
  it('1打席に平均3.4〜4.2球を投げ、ミートと選球眼のよい打者ほど多く投げさせる', () => {
    const per = (level: number) => {
      const rng = new Rng(`pitches/${level}`);
      let [pitches, turns] = [0, 0];
      for (let i = 0; i < 700; i++) {
        const m = setup();
        const p = m.teamA.lineup[0];
        p.abilities = { ...p.abilities, contact: level, eye: level };
        for (let n = 0; n < 30 && !m.teamA.batterHistory[p.id]?.length; n++) { stepPitch(m, rng); pitches++; }
        turns++;
      }
      return pitches / turns;
    };
    const [good, plain, poor] = [per(85), per(52), per(25)];
    expect(plain).toBeGreaterThan(3.3);
    expect(plain).toBeLessThan(4.3);
    expect(good).toBeGreaterThan(poor + 0.3);
  });
});
