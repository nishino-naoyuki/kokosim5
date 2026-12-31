import { describe, expect, it } from 'vitest';
import { createOpponentRoster } from '../src/core/opponents';
import { Rng } from '../src/core/rng';
import { schoolsOf } from '../src/core/schools';
import { manageCpuTactics } from '../src/match/cpuTactics';
import { extractDefenseAttributesFromTeam } from '../src/core/fieldingPhysics';
import { createLiveMatch, stepPitch } from '../src/match/engine';
import { planSteal, stealOdds } from '../src/match/homePlay';
import { planStealRunner } from '../src/render/playDirector';
import { STADIUMS } from '../src/render/stadium';

const [a, b] = schoolsOf('鳥取県');
const side = (s: typeof a) => ({ id: s.id, name: s.name, prefecture: s.prefecture, isPlayerTeam: false, uniform: s.uniform, roster: createOpponentRoster('steal', s, 2026) });

function attempts(speed: number, alert: boolean, from: 1 | 2 = 1, n = 250, sense = 50, mine = false) {
  const rng = new Rng(`steal-${from}`);
  let [tries, safe] = [0, 0];
  for (let i = 0; i < n; i++) {
    const m = createLiveMatch({ matchId: 's', tournamentTitle: '', roundName: '', stadium: { ...STADIUMS.koshien }, teamA: side(a), teamB: side(b) });
    const runner = { ...m.teamA.lineup[7] };
    runner.abilities = { ...runner.abilities, speed, accel: speed, guts: sense, judgment: sense };
    m.teamA.isPlayerTeam = mine;
    m.bases[`b${from}`] = runner;
    Object.assign(m, { offenseTactic: 'STEAL', defenseAlert: alert });
    const o = stepPitch(m, rng);
    expect(m.offenseTactic).toBe('NORMAL');
    const steal = o.tracking.steal;
    if (!steal) continue;
    tries++;
    const race = steal.race!;
    // 記録は、着いた時刻とタッチの時刻のとおり
    expect(steal.success).toBe(race.scatter.isWildError || race.arriveSec <= race.tagSec);
    // 映像の走者も、同じ時刻に着く
    const tl = planStealRunner({ from, to: (from + 1) as 2 | 3, out: !steal.success, ...race.legs }, race);
    expect(tl.arriveSec).toBeCloseTo(race.arriveSec, 6);
    // 投球のストライクとボールも数える
    expect(m.balls + m.strikes).toBe(1);
    expect(m.outs).toBe(steal.success ? 0 : 1);
    expect(m.bases[`b${from}`]).toBeNull();
    if (steal.success) safe++;
  }
  return safe / tries;
}

describe('盗塁の勝負', () => {
  it('成否は走者と送球の時刻で決まり、足が速いほど決まり、警戒されると決まりにくい', () => {
    const [slow, fast, watched] = [attempts(45, false), attempts(90, false), attempts(90, true)];
    expect(fast).toBeGreaterThan(slow + 0.3);
    expect(fast).toBeGreaterThan(watched + 0.2);
    attempts(80, false, 2, 80);
  });

  it('足が同じなら、度胸と読み（判断力）のある走者のほうが決まる', () => {
    expect(attempts(65, false, 1, 250, 85)).toBeGreaterThan(attempts(65, false, 1, 250, 15) + 0.1);
  });

  /** 能力をそろえた走者とバッテリーで、二盗を試す */
  const duel = (speed: number, skill: number, arm: number) => {
    const m = createLiveMatch({ matchId: 's', tournamentTitle: '', roundName: '', stadium: { ...STADIUMS.koshien }, teamA: side(a), teamB: side(b) });
    const base = m.teamA.lineup[7];
    const runner = { ...base, abilities: { ...base.abilities, speed, accel: speed, reaction: 50, guts: 50, judgment: 50 } };
    const pitcher = { ...m.teamB.pitcher.player, abilities: { ...m.teamB.pitcher.player.abilities, fielding: skill } };
    const defense = extractDefenseAttributesFromTeam(m.teamB, { fielding: skill, reaction: skill, arm, control: 40, guts: 60 });
    return { runner, from: 1 as const, pitcher, defense, alert: false, pitchKmh: 90 + arm * 0.5 };
  };

  it('始動・持ち替え・送球の時間が、実際の目安に収まる', () => {
    const [usual, strong] = [planSteal(duel(50, 45, 48)), planSteal(duel(50, 75, 80))];
    // 捕手が捕ってから塁まで：高校3年の平均は約2.2秒、甲子園の捕手は1.8〜2.0秒
    expect(usual.releaseSec + usual.flightSec).toBeGreaterThan(2.1);
    expect(usual.releaseSec + usual.flightSec).toBeLessThan(2.35);
    expect(strong.releaseSec + strong.flightSec).toBeGreaterThan(1.8);
    expect(strong.releaseSec + strong.flightSec).toBeLessThan(2.0);
  });

  it('監督の見込みは、実際に走らせたときの成功率と合う', () => {
    for (const d of [duel(50, 60, 65), duel(80, 75, 80), duel(65, 65, 70), duel(40, 45, 50)]) {
      const rng = new Rng('duel');
      let safe = 0;
      for (let n = 0; n < 600; n++) if (!planSteal({ ...d, hardPitch: 0.2, rng }).out) safe++;
      expect(Math.abs(stealOdds(d) - safe / 600)).toBeLessThan(0.15);
    }
  });

  it('自校の盗塁警戒は、自校が攻撃しているときには効かない', () => {
    expect(attempts(65, true, 1, 120, 50, true)).toBe(attempts(65, false, 1, 120, 50, true));
  });
});

describe('盗塁警戒', () => {
  const pitches = (alert: boolean) => {
    const rng = new Rng('alert');
    const c = { straight: 0, out: 0, contact: 0, swing: 0 };
    for (let i = 0; i < 1500; i++) {
      const m = createLiveMatch({ matchId: 'a', tournamentTitle: '', roundName: '', stadium: { ...STADIUMS.koshien }, teamA: side(a), teamB: side(b) });
      m.bases.b1 = m.teamA.lineup[7];
      m.defenseAlert = alert;
      // 弱い投手だと、警戒していなくてもほとんど当たってしまう
      const ace = m.teamB.pitcher.player;
      ace.abilities = { ...ace.abilities, breaking: 85, arm: 80, form: 80 };
      const o = stepPitch(m, rng);
      if (o.pitchType === 'ストレート') c.straight++;
      if (o.tracking.pitchOut) {
        c.out++;
        expect(['BALL', 'SWINGING_STRIKE']).toContain(o.ballResult);
      } else if (o.ballResult !== 'BALL' && o.ballResult !== 'CALLED_STRIKE' && o.ballResult !== 'DEADBALL') {
        c.swing++;
        if (o.ballResult !== 'SWINGING_STRIKE') c.contact++;
      }
    }
    return c;
  };
  it('大きく外す球と直球が増え、打者はバットに当てやすくなる', () => {
    const [usual, wary] = [pitches(false), pitches(true)];
    expect(usual.out).toBe(0);
    expect(wary.out).toBeGreaterThan(150);
    expect(wary.straight).toBeGreaterThan(usual.straight * 1.4);
    expect(wary.contact / wary.swing).toBeGreaterThan(usual.contact / usual.swing);
  });

  it('相手校も警戒するが、文では分からない。自校が守るときは、勝手に警戒しない', () => {
    const run = (mine: boolean) => {
      const rng = new Rng('cpu-alert');
      const c = { alert: 0, out: 0, told: 0 };
      for (let i = 0; i < 1200; i++) {
        const m = createLiveMatch({ matchId: `c${i}`, tournamentTitle: '', roundName: '', stadium: { ...STADIUMS.koshien }, teamA: side(a), teamB: side(b) });
        [m.teamA.isPlayerTeam, m.teamB.isPlayerTeam] = [mine, !mine];
        const runner = m.teamA.lineup[7];
        m.bases.b1 = { ...runner, abilities: { ...runner.abilities, speed: 85, accel: 85 } };
        manageCpuTactics(m, rng);
        if (m.cpuAlert) c.alert++;
        const o = stepPitch(m, rng);
        if (o.tracking.pitchOut) c.out++;
        if (/ウエスト|警戒/.test(o.description)) c.told++;
      }
      return c;
    };
    const [attacking, defending] = [run(true), run(false)];
    expect(attacking.alert).toBeGreaterThan(200);
    expect(attacking.alert).toBeLessThan(1000);
    expect(attacking.out).toBeGreaterThan(20);
    expect(attacking.told).toBe(0);
    expect(defending.alert).toBe(0);
    expect(defending.out).toBe(0);
  });
});
