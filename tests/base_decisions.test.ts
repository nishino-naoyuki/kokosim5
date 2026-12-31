import { describe, expect, it } from 'vitest';
import { createOpponentRoster } from '../src/core/opponents';
import { computeDefenseAlignmentPositions, resolvePhysicalBattedBall, samplePhysicalBattedBallLaunch } from '../src/core/fieldingPhysics';
import { Rng } from '../src/core/rng';
import { allSchools } from '../src/core/schools';
import { cpuShiftOf, manageCpuTactics } from '../src/match/cpuTactics';
import { createAverageBatter, createLiveMatch, shiftNow, stepPitch } from '../src/match/engine';
import { chooseInfieldThrow, runWeight, type ThrowMargins, type ThrowScene } from '../src/match/infieldChoice';
import type { LiveMatchState, PitchOutcome } from '../src/match/types';
import { planRunner, type PlayRunContext } from '../src/render/playDirector';
import { PRACTICE_STADIUMS, STADIUMS } from '../src/render/stadium';

const uniform = { capColor: '#000', shirtColor: '#fff', pantsColor: '#fff', underShirtColor: '#000' };
const ranked = allSchools().slice().sort((a, b) => b.total - a.total);
function newMatch(g: number, mine: 'A' | 'B' | null = null): LiveMatchState {
  const team = (id: 'A' | 'B', n: number) => {
    const s = ranked[n % 400];
    return { id: s.id, name: s.name, prefecture: s.prefecture, isPlayerTeam: mine === id, uniform, roster: createOpponentRoster('bd', s, 2026, 'SUMMER' as never, id) };
  };
  return createLiveMatch({ matchId: `bd${g}`, tournamentTitle: 't', roundName: 'r', stadium: g % 2 ? STADIUMS.koshien : PRACTICE_STADIUMS.practiceA, teamA: team('A', g * 2), teamB: team('B', g * 2 + 1) });
}

it('打者と投手の力がつり合っていても、強い打者ほどライナーが多く、凡フライが少なく、打球が速い', () => {
  const sample = (v: number) => {
    const base = createAverageBatter(3);
    const batter = { ...base, abilities: { ...base.abilities, contact: v, power: v } };
    const rng = new Rng('strong-bat');
    const balls = Array.from({ length: 12000 }, () => samplePhysicalBattedBallLaunch({ batter, pitcherStuff: v, pitchSpeedKmh: 135, zone: 'CENTER', tactic: 'NORMAL', rng }));
    const rate = (lo: number, hi: number) => balls.filter((b) => b.launchAngleDeg >= lo && b.launchAngleDeg < hi).length / balls.length;
    return { liner: rate(8.9, 21.5), popup: rate(41, 90), speed: balls.reduce((s, b) => s + b.exitVelocityKmh, 0) / balls.length };
  };
  const strong = sample(75);
  const weak = sample(45);
  expect(strong.liner - weak.liner).toBeGreaterThan(0.04);
  expect(weak.popup - strong.popup).toBeGreaterThan(0.015);
  expect(strong.speed - weak.speed).toBeGreaterThan(8);
});

describe('内野ゴロの投げ先', () => {
  const scene = (o: Partial<ThrowScene>): ThrowScene => ({ outs: 1, b1: false, b2: false, b3: true, b3Goes: true, inning: 3, isBottom: false, lead: 0, shift: 'NORMAL', ...o });
  // 本塁は五分より少しよい、一塁は確実
  const single: ThrowMargins = { first: 0.6, second: null, relay: null, home: 0.12, homeRelay: null };
  const corners: ThrowMargins = { first: 0.6, second: 0.6, relay: 0.3, home: 0.3, homeRelay: null };

  it('大差で勝っていれば1点を与えて一塁へ、終盤の接戦なら同じ打球でも本塁へ', () => {
    expect(chooseInfieldThrow(single, scene({ lead: 5, inning: 8 }))).toBe(1);
    expect(chooseInfieldThrow(single, scene({ lead: 0, inning: 8 }))).toBe(4);
    expect(chooseInfieldThrow(single, scene({ lead: 1, inning: 9 }))).toBe(4);
  });
  it('サヨナラの走者は、間に合う見込みがあるかぎり本塁へ。まったく間に合わなければ一塁へ', () => {
    const last = scene({ inning: 9, isBottom: true, lead: 0 });
    expect(chooseInfieldThrow({ ...single, home: -0.05 }, last)).toBe(4);
    expect(chooseInfieldThrow({ ...single, home: -1.5 }, scene({ inning: 8 }))).toBe(1);
  });
  it('一・三塁は、点差があれば併殺。打球が弱くて併殺にならなければ、終盤の同点は本塁', () => {
    expect(chooseInfieldThrow(corners, scene({ b1: true, lead: 4, outs: 0 }))).toBe(2);
    expect(chooseInfieldThrow(corners, scene({ b1: true, lead: 2 }))).toBe(2);
    expect(chooseInfieldThrow({ ...corners, relay: -0.5 }, scene({ b1: true, inning: 9 }))).toBe(4);
  });
  it('1点は、終盤の接戦ほど重い。前進守備なら重く、併殺シフトなら軽く見る', () => {
    const w = (o: Partial<ThrowScene>) => runWeight(scene(o));
    expect(w({ inning: 9 })).toBeGreaterThan(w({ inning: 2 }));
    expect(w({ inning: 9, lead: 5 })).toBeLessThan(w({ inning: 9, lead: 1 }));
    expect(w({ shift: 'FORWARD' })).toBeGreaterThan(w({}));
    expect(w({ shift: 'DOUBLE_PLAY' })).toBeLessThan(w({}));
  });
});

describe('守備隊形', () => {
  it('一塁走者がいて2死でなければ、指示がなくても中間守備。監督の指示があればそのまま', () => {
    const m = newMatch(0);
    expect(shiftNow(m)).toBe('NORMAL');
    m.bases.b1 = m.teamA.lineup[0];
    expect(shiftNow(m)).toBe('HALFWAY');
    m.defenseShift = 'FORWARD';
    expect(shiftNow(m)).toBe('FORWARD');
    Object.assign(m, { defenseShift: 'NORMAL', outs: 2 });
    expect(shiftNow(m)).toBe('NORMAL');
  });
  it('相手校だけが自分で隊形を変える。自校の守りは、自校の指示のまま', () => {
    const third = (m: LiveMatchState) => Object.assign(m, { inning: 9, isBottom: true, outs: 0, bases: { b1: null, b2: null, b3: m.teamB.lineup[0] } });
    expect(cpuShiftOf(third(newMatch(1)))).toBe('FORWARD');
    const mine = third(newMatch(1, 'A'));
    expect(cpuShiftOf(mine)).toBeUndefined();
    mine.defenseShift = 'DEEP_OUTFIELD';
    manageCpuTactics(mine, new Rng('x'));
    expect(shiftNow(mine)).toBe('DEEP_OUTFIELD');
  });
});

describe('長打になる打球', () => {
  const hit = (spray: number) => {
    const got: string[] = [];
    for (let i = 0; i < 40; i++) got.push(resolvePhysicalBattedBall({
      exitVelocityKmh: 145, launchAngleDeg: 4, sprayAngleDeg: spray, stadium: STADIUMS.koshien, batterSpeed: 60, batterAccel: 60, batterReaction: 60, batterBats: 'R',
      outs: 0, bases: { b1: false, b2: false, b3: false }, rng: new Rng(`line-${i}`),
    }).inPlayOutcome);
    return (o: RegExp) => got.filter((x) => o.test(x)).length / got.length;
  };
  it('三塁線ぎりぎりの痛烈なゴロは抜け、三塁手の正面ならほとんど捕られる', () => {
    expect(hit(-44)(/^[12]B$/)).toBeGreaterThan(0.8);
    // 痛烈なので、正面でも手を弾いて抜けることはある
    expect(hit(-37)(/^[12]B$/)).toBeLessThan(0.35);
  });
  it('一塁に走者がいて2死でなければ、一塁手はベースのそばにいる', () => {
    const at = (s: 'NORMAL' | 'HALFWAY') => { const [x, , z] = computeDefenseAlignmentPositions(STADIUMS.koshien, s)['1B']; return Math.hypot(x - 19.4, z + 19.4); };
    expect(at('HALFWAY')).toBeLessThan(at('NORMAL') - 1);
  });
});

describe('実際の時刻で決まる走塁と併殺', () => {
  const plays: { o: PitchOutcome; before: LiveMatchState['bases']; outs: number; koshien: boolean }[] = [];
  const cpu = { runAndHit: 0, ground: 0, forward: 0, double: 0 };
  for (let g = 0; g < 130; g++) {
    const m = newMatch(g);
    const rng = new Rng(`bd-${g}`);
    while (!m.isGameOver) {
      manageCpuTactics(m, rng);
      if (m.offenseTactic === 'HIT_AND_RUN') cpu.runAndHit++;
      if (m.bases.b3 && m.thirdRunner === 'GROUND_GO') cpu.ground++;
      if (m.cpuShift === 'FORWARD') cpu.forward++;
      if (m.cpuShift === 'DOUBLE_PLAY') cpu.double++;
      const before = { ...m.bases };
      const { outs } = m;
      const o = stepPitch(m, rng);
      if (o.ballResult === 'IN_PLAY') plays.push({ o, before, outs, koshien: m.stadium === STADIUMS.koshien });
    }
  }
  const moved = (o: PitchOutcome, from: number, to: number, out = false) => o.tracking.runnerMoves!.some((r) => r.from === from && r.to === to && r.out === out);

  it('単打で、一塁走者がときどき三塁へ、二塁走者は半分ほど本塁へ還り、めったに刺されない', () => {
    const one = plays.filter((p) => p.o.inPlayOutcome === '1B' && p.before.b1 && !p.before.b2);
    const two = plays.filter((p) => p.o.inPlayOutcome === '1B' && p.before.b2);
    const share = (list: typeof plays, from: number, to: number) => list.filter((p) => moved(p.o, from, to)).length / list.length;
    expect(one.length).toBeGreaterThan(200);
    expect(share(one, 1, 3)).toBeGreaterThan(0.13);
    expect(share(one, 1, 3)).toBeLessThan(0.38);
    // 強い学校どうしは返球も速いので、全体の平均（6割台）より低い
    expect(share(two, 2, 4)).toBeGreaterThan(0.42);
    expect(share(two, 2, 4)).toBeLessThan(0.68);
    const outs = two.filter((p) => moved(p.o, 2, 4, true)).length;
    expect(outs / (outs + two.filter((p) => moved(p.o, 2, 4)).length)).toBeLessThan(0.15);
  });
  it('二塁打の一塁走者は、二死なら無死より多く還る。無死で必ず還るほどではない', () => {
    const two = plays.filter((p) => p.o.inPlayOutcome === '2B' && p.before.b1 && !p.o.tracking.groundRule);
    const home = (list: typeof plays) => list.filter((p) => moved(p.o, 1, 4)).length / list.length;
    const [early, late] = [two.filter((p) => p.outs < 2), two.filter((p) => p.outs === 2)];
    expect(early.length).toBeGreaterThan(40);
    expect(late.length).toBeGreaterThan(20);
    expect(home(early)).toBeLessThan(0.65);
    expect(home(late)).toBeGreaterThan(home(early));
  });
  it('一塁走者は、頭を越えそうな大飛球でも、落ちると分かるまでは二塁の近くで待つ（二死なら打つと同時に走る）', () => {
    const at = (outsBefore: number, t: number) => {
      const ctx: PlayRunContext = { outcome: '2B', isFoul: false, bats: 'R', firstBaseArrivalSec: 4.4, interceptSec: 5.8, firstImpactSec: 4.1, hasInfieldThrow: false, ballAtBase: {}, outsBefore, isAirBall: true };
      const p = planRunner(ctx, { from: 1, to: 4, out: false, speed: 50, accel: 50, reaction: 50, jump: 'LEAD1' }).sample(t);
      return Math.hypot(p.x - 19.4, p.z + 19.4);
    };
    expect(at(0, 3.3)).toBeLessThan(18);
    expect(at(2, 3.3)).toBeGreaterThan(20);
  });
  it('安打の内訳は、甲子園の割合（単打79%・二塁打15%・三塁打4%・本塁打2%）から大きく外れない', () => {
    // 本塁打は球場の広さで大きく変わるので、甲子園の打球だけで比べる
    const n = (k: string) => plays.filter((p) => p.koshien && p.o.inPlayOutcome === k).length;
    const all = n('1B') + n('2B') + n('3B') + n('HR');
    expect(n('2B') / all).toBeGreaterThan(0.12);
    expect(n('2B') / all).toBeLessThan(0.23);
    // 三塁打は数が少なく揺れるので、大きくは見ない
    expect(n('3B') / all).toBeGreaterThan(0.003);
    expect(n('HR') / all).toBeLessThan(0.05);
  });
  it('二塁走者が、深い飛球でタッチアップして三塁へ進む。打者はアウトのまま', () => {
    const tags = plays.filter((p) => p.outs < 2 && p.before.b2 && /^(FLYOUT|SAC_FLY)$/.test(p.o.inPlayOutcome!) && (moved(p.o, 2, 3) || moved(p.o, 2, 3, true)));
    expect(tags.length).toBeGreaterThan(20);
    for (const { o } of tags) expect(moved(o, 0, 1, true)).toBe(true);
  });
  it('転送の球は、1つ目の送球を受けてから出る。併殺なら打者も走者もアウト、間に合わなければ打者は一塁に残る', () => {
    let dp = 0;
    let force = 0;
    for (const { o } of plays) {
      const t = o.tracking;
      if (!t.relayThrow || t.loose?.length) continue;
      expect(t.relayThrow.releaseSec).toBeGreaterThan(t.throwReleaseSec! + 0.3);
      const isDouble = o.inPlayOutcome === 'DOUBLE_PLAY';
      // 前の走者がアウトなら、打者もアウトのときだけ併殺。前の走者がセーフでも、打者だけをアウトにできることがある
      const leadOut = t.throwBase === 4 ? moved(o, 3, 4, true) : moved(o, 1, 2, true);
      if (leadOut) expect(moved(o, 0, 1, true)).toBe(isDouble);
      else expect(isDouble).toBe(false);
      if (isDouble) expect(o.outsAdded).toBe(2);
      isDouble ? dp++ : force++;
    }
    expect(dp).toBeGreaterThan(60);
    expect(force).toBeGreaterThan(60);
  });
  it('アウトの数と、走者の記録のアウトの数が合う', () => {
    const odd = plays.filter(({ o }) => o.inPlayOutcome !== 'ERROR' && !o.tracking.loose?.length && o.tracking.runnerMoves!.filter((r) => r.out).length !== o.outsAdded);
    expect(odd.map(({ o }) => `${o.inPlayOutcome} ${o.outsAdded} ${o.description}`)).toEqual([]);
  });
  it('相手校も、エンドラン・ゴロゴー・前進守備・併殺シフトを使う', () => {
    for (const n of Object.values(cpu)) expect(n).toBeGreaterThan(25);
  });
});
