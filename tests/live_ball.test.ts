import { paNote } from '../src/match/paNote';
import { createRealisticOfficial, SHOWY_STRIKES } from '../src/render/matchPlayers';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { coverReadySec, selfTouchFirst } from '../src/core/baseCover';
import { calcFielderThrowMetrics, calcThrowFlightTimeSec, computeDefenseAlignmentPositions, extractDefenseAttributesFromTeam, type DefenseRole } from '../src/core/fieldingPhysics';
import { createOpponentRoster } from '../src/core/opponents';
import { Rng } from '../src/core/rng';
import { allSchools } from '../src/core/schools';
import { createLiveMatch, stepPitch } from '../src/match/engine';
import { ballRollAt } from '../src/match/looseBall';
import { PITCH_INTERVAL_CHOICES, pitchIntervalOf } from '../src/match/pitchClock';
import type { LiveBases, LiveMatchState, PitchOutcome } from '../src/match/types';
import { GREET_SPOT, HR_GREET, homeFist, planGreetings, planHomerunWelcome } from '../src/render/celebration';
import { isForceAt, planRunner, THROW_SPOTS, type PlayRunContext } from '../src/render/playDirector';
import { paintBoardFace, type FaceStyle } from '../src/render/stadiumBoardFace';
import { PRACTICE_STADIUMS } from '../src/render/stadium';
import { playCall } from '../src/ui/playCallout';

const stadium = PRACTICE_STADIUMS.practiceA;
const uniform = { capColor: '#000', shirtColor: '#fff', pantsColor: '#fff', underShirtColor: '#000' };
const ranked = allSchools().slice().sort((a, b) => b.total - a.total);

interface Pitch { o: PitchOutcome; before: LiveBases; outs: number; bats: 'R' | 'L'; defense: ReturnType<typeof extractDefenseAttributesFromTeam> }
/** 実在の学校どうしで試合をして、1球ごとに調べる */
function playGames(level: 'top' | 'low', games: number, look: (p: Pitch) => void): void {
  const pool = level === 'top' ? ranked.slice(0, 49) : ranked.slice(-800);
  for (let g = 0; g < games; g++) {
    const pick = new Rng(`teams-${level}-${g}`);
    const team = (id: string) => {
      const s = pick.pick(pool);
      return { id, name: s.name, prefecture: '', isPlayerTeam: false, uniform, roster: createOpponentRoster(`w${g % 9}`, s, 2026, 'SUMMER', id) };
    };
    const m: LiveMatchState = createLiveMatch({ matchId: 'm', tournamentTitle: '', roundName: '', stadium, teamA: team('A'), teamB: team('B') });
    const rng = new Rng(`live-${level}-${g}`);
    while (!m.isGameOver) {
      const before = { ...m.bases };
      const outs = m.outs;
      const up = m.isBottom ? m.teamB : m.teamA;
      const bats = up.lineup[up.currentBatterIndex % up.lineup.length].bats === 'L' ? 'L' : 'R';
      const defense = extractDefenseAttributesFromTeam(m.isBottom ? m.teamA : m.teamB);
      look({ o: stepPitch(m, rng), before, outs, bats, defense });
    }
  }
}

describe('暴投・捕逸', () => {
  // 甲子園の大会通算（両軍1試合で 暴投 約1.6、捕逸 約0.18）が目安。力が下がるほど増える
  const count = (level: 'top' | 'low', games: number) => {
    const n = { wild: 0, passed: 0 };
    playGames(level, games, ({ o }) => {
      if (o.ballResult === 'IN_PLAY') return;
      const kind = o.tracking.loose?.[0]?.kind;
      if (kind === 'WILD_PITCH') n.wild++;
      if (kind === 'PASSED_BALL') n.passed++;
    });
    return { wild: n.wild / games, passed: n.passed / games };
  };
  it('強豪どうしでは、甲子園の実際の回数に近い', () => {
    // 捕逸は1試合に0.4回ほどと少ないので、偶然で外れないだけの試合数を行う
    const top = count('top', 200);
    expect(top.wild).toBeGreaterThan(0.9);
    expect(top.wild).toBeLessThan(2.3);
    expect(top.passed).toBeGreaterThan(0.03);
    expect(top.passed).toBeLessThan(0.5);
  }, 120000);
  it('力の低い学校どうしのほうが多い', () => {
    const low = count('low', 60);
    expect(low.wild).toBeGreaterThan(2.2);
    expect(low.wild).toBeLessThan(4.6);
    expect(low.passed).toBeGreaterThan(0.25);
    expect(low.passed).toBeLessThan(1.3);
  }, 60000);
});

describe('内野ゴロのアウト', () => {
  it('一塁も二塁も、野手が塁を踏んでからアウトになる（一塁手が捕ったときも）', () => {
    const early: string[] = [];
    const seen = { self: 0, cover: 0, dp: 0, force: 0 };
    playGames('top', 60, ({ o, defense }) => {
      const t = o.tracking;
      const start = computeDefenseAlignmentPositions(stadium, t.defenseShift);
      const role = t.primaryFielderRole as DefenseRole;
      if (!/^(GROUNDOUT|DOUBLE_PLAY)$/.test(o.inPlayOutcome ?? '') || !t.interceptPos || t.interceptTimeSec === undefined) return;
      if (t.throwEndSec === undefined) return;
      if (t.throwBase === 4) {
        // 本塁へ投げたアウトは、球が捕手に着いたあとで三塁走者がアウトになっている
        if (!t.runnerMoves?.some((r) => r.from === 3 && r.to === 4 && r.out) || t.throwEndSec <= t.throwReleaseSec!) early.push(`本塁 ${role}`);
        if (t.relayThrow && t.relayThrow.releaseSec < t.throwReleaseSec! + 0.3) early.push(`本塁からの転送 ${role}`);
        return;
      }
      if (t.throwBase === 3) {
        // 二塁走者が三塁を狙って、送球に負けた
        const out = t.runnerMoves?.find((r) => r.from === 2 && r.to === 3 && r.out);
        if (!out || t.throwEndSec <= t.throwReleaseSec!) early.push(`三塁 ${role}`);
        return;
      }
      if (t.selfTouchLeaveSec !== undefined) {
        seen.self++;
        const need = selfTouchFirst({ x: start['1B'][0], z: start['1B'][2] }, t.interceptPos, defense['1B']!);
        if (t.throwEndSec < t.interceptTimeSec + need.touchSec - 0.001) early.push(`自分で踏む ${t.throwEndSec}`);
        return;
      }
      const first = role === '1B' ? t.firstCover! : '1B';
      if (role === '1B' && first) seen.cover++;
      const firstSec = t.throwBase !== 2 ? t.throwEndSec : t.relayThrow && t.relayThrow.releaseSec + t.relayThrow.flightSec;
      if (firstSec !== undefined && firstSec < coverReadySec(first, start[first], defense[first]!, 1) - 0.001) early.push(`一塁 ${role}-${first}`);
      if (t.throwBase !== 2) return;
      seen[o.inPlayOutcome === 'DOUBLE_PLAY' ? 'dp' : 'force']++;
      if (t.relayThrow && t.relayThrow.releaseSec < t.throwReleaseSec! + 0.3) early.push(`受ける前の転送 ${role}`);
      const pivot = role === 'SS' || role === '3B' ? '2B' : 'SS';
      const flight = Math.max(0.3, calcThrowFlightTimeSec(
        Math.hypot(t.interceptPos.x - THROW_SPOTS[2].x, t.interceptPos.z - THROW_SPOTS[2].z), calcFielderThrowMetrics(defense[role]!).throwSpeedMps));
      if (t.throwReleaseSec! + flight < coverReadySec(pivot, start[pivot], defense[pivot]!, 2) - 0.02) early.push(`二塁 ${role}-${pivot}`);
    });
    expect(seen.self).toBeGreaterThan(20);
    expect(seen.cover).toBeGreaterThan(0);
    expect(seen.dp).toBeGreaterThan(30);
    expect(seen.force).toBeGreaterThan(30);
    expect(early).toEqual([]);
  }, 60000);
});

describe('インプレーの続き', () => {
  it('こぼれ球は、追った野手の所で拾われ、進んだ走者は送球より先に着いている', () => {
    const wrong: string[] = [];
    let seen = 0;
    playGames('low', 45, ({ o }) => {
      const loose = o.tracking.loose;
      if (!loose) return;
      seen++;
      loose.forEach((l, i) => {
        const at = ballRollAt(l, l.pickupSec - l.startSec, stadium);
        if (Math.hypot(at.x - l.pickupPos.x, at.z - l.pickupPos.z) > 0.05) wrong.push('拾う所が球とずれる');
        if (!(l.startSec < l.chaseSec && l.chaseSec < l.pickupSec)) wrong.push('時刻の順');
        if (i > 0 && l.kind !== 'WILD_THROW') wrong.push('続きが悪送球でない');
        if (l.next && l.next.scatter.isWildError !== i < loose.length - 1) wrong.push('逸れた送球に続きがない');
        if (!l.next) return;
        const ball = l.next.releaseSec + l.next.flightSec;
        for (const r of o.tracking.runnerMoves ?? []) {
          const step = r.steps?.find((s) => s.to === l.next!.base && s.goSec < l.pickupSec && s.goSec > l.startSec);
          if (step && !r.out && step.arriveSec > ball) wrong.push('球より遅いのにセーフ');
        }
      });
    });
    expect(seen).toBeGreaterThan(80);
    expect(wrong).toEqual([]);
  }, 60000);

  it('二塁打・三塁打の打者は、返球のタッチより先に塁へ着く', () => {
    let doubles = 0;
    const late: number[] = [];
    playGames('top', 60, ({ o, outs, bats }) => {
      const t = o.tracking;
      const batter = t.runnerMoves?.find((r) => r.from === 0);
      if (!/^[23]B$/.test(o.inPlayOutcome ?? '') || !batter || batter.steps || t.throwScatter?.isWildError || t.throwReleaseSec === undefined || !t.outfieldRelay || t.homeThrow) return;
      doubles++;
      const ctx: PlayRunContext = {
        outcome: o.inPlayOutcome as '2B' | '3B', isFoul: false, bats, firstBaseArrivalSec: 4.3, interceptSec: t.interceptTimeSec ?? 3,
        firstImpactSec: 1, hasInfieldThrow: false, ballAtBase: {}, outsBefore: outs, isAirBall: true,
      };
      const r = t.outfieldRelay;
      const ball = t.throwReleaseSec + r.leg1FlightSec + (r.useRelay ? r.relayTurnSec + r.leg2FlightSec : 0) + ((r.leg2Scatter ?? r.leg1Scatter).receiveDelaySec ?? 0) + 0.12;
      const gap = ball - planRunner(ctx, batter).arriveSec;
      if (gap < 0) late.push(gap);
    });
    expect(doubles).toBeGreaterThan(60);
    expect(late).toEqual([]);
  }, 60000);
});

describe('走者の進塁を、タイムで決める', () => {
  it('単打での二塁の封殺も、ゴロでの三塁への進塁も、球と走者の早いほうで決まる', () => {
    const wrong: string[] = [];
    const seen = { on: 0, forced: 0, stay: 0, go: 0, late: 0 };
    const look = (level: 'top' | 'low', n: number) => playGames(level, n, ({ o, outs, bats }) => {
      const t = o.tracking;
      const moves = t.runnerMoves ?? [];
      if (t.isBunt || moves.some((m) => m.steps) || t.interceptTimeSec === undefined) return;
      const ctx = (outcome: PlayRunContext['outcome']): PlayRunContext => ({
        outcome, isFoul: false, bats, firstBaseArrivalSec: t.firstBaseArrivalSec ?? 4.3, interceptSec: t.interceptTimeSec!, firstImpactSec: 99,
        hasInfieldThrow: Boolean(t.hasInfieldThrow), ballAtBase: {}, outsBefore: outs, isAirBall: false,
      });
      const first = moves.find((m) => m.from === 1 && m.to === 2);
      const r = t.outfieldRelay;
      if (first && r && !t.homeThrow && t.trajectoryType === 'GROUNDER' && /^(1B|FIELDERS_CHOICE)$/.test(o.inPlayOutcome ?? '')) {
        const last = r.leg2Scatter ?? r.leg1Scatter;
        const ball = last.isWildError ? Infinity : t.throwReleaseSec! + r.leg1FlightSec + (r.useRelay ? r.relayTurnSec + r.leg2FlightSec : 0) + (last.receiveDelaySec ?? 0);
        const run = planRunner({ ...ctx('1B'), ballAtBase: { 2: ball } }, { ...first, out: false }).arriveSec;
        seen.on++;
        if (first.out !== ball < run) wrong.push(`二塁 球${ball} 走者${run} ${first.out}`);
      }
      if (first?.out && r) seen.forced++;
      const second = moves.find((m) => m.from === 2);
      if (!second || moves.some((m) => m.from === 1) || !t.hasInfieldThrow || outs >= 2 || o.inPlayOutcome !== 'GROUNDOUT') return;
      if (second.to === 2) seen.stay++;
      else if (second.goSec !== undefined) {
        seen.late++;
        if (second.goSec < (t.selfTouchLeaveSec ?? t.throwReleaseSec!)) wrong.push('一塁へ投げる前に走った');
      } else seen.go++;
      if (t.throwBase === 3) {
        const run = planRunner({ ...ctx('GROUNDOUT'), ballAtBase: { 3: t.throwEndSec! } }, { ...second, out: false }).arriveSec;
        if (!second.out || t.throwEndSec! >= run) wrong.push(`三塁 球${t.throwEndSec} 走者${run}`);
      }
    });
    look('top', 70);
    look('low', 70);
    expect(wrong).toEqual([]);
    expect(seen.on).toBeGreaterThan(50);
    expect(seen.go).toBeGreaterThan(10);
    expect(seen.stay).toBeGreaterThan(30);
    expect(seen.go + seen.late).toBeLessThan(seen.stay * 4);
    console.log('進塁', seen);
  }, 60000);
});

describe('フォースプレーとタッチプレー', () => {
  const on = (b1: boolean, b2 = false) => ({ b1, b2 });
  it('後ろの塁が詰まっていて、次の塁へ行くときだけフォース', () => {
    expect(isForceAt({ from: 0, to: 1 }, on(false))).toBe(true);
    expect(isForceAt({ from: 1, to: 2 }, on(true))).toBe(true);
    expect(isForceAt({ from: 2, to: 3 }, on(true, true))).toBe(true);
    expect(isForceAt({ from: 2, to: 3 }, on(false, true))).toBe(false);
    expect(isForceAt({ from: 3, to: 4 }, on(true, true))).toBe(true);
    expect(isForceAt({ from: 3, to: 4 }, on(true, false))).toBe(false);
  });
  it('先の塁を狙ったとき、盗塁、打者がアウトになったあと、飛球の捕球後はタッチが要る', () => {
    expect(isForceAt({ from: 0, to: 2 }, on(false))).toBe(false);
    expect(isForceAt({ from: 1, to: 3 }, on(true))).toBe(false);
    expect(isForceAt({ from: 1, to: 2 }, on(true), { steal: true })).toBe(false);
    expect(isForceAt({ from: 1, to: 2 }, on(true), { batterOut: true })).toBe(false);
    expect(isForceAt({ from: 3, to: 4 }, on(true, true), { caughtInAir: true })).toBe(false);
  });
});

describe('得点のときの喜び方', () => {
  const homes = [{ from: { x: 0.4, z: 0.6 }, at: 10 }, { from: { x: 0.4, z: 0.6 }, at: 10.2 }];
  it('拳を上げて還るのは、先制と本塁打だけ', () => {
    expect((['PLAIN', 'FIRST', 'LEAD', 'HR', 'WALKOFF'] as const).filter((s) => homeFist(s, -0.5) > 0)).toEqual(['FIRST', 'HR']);
  });
  it('還った順に次の打者とハイタッチし、同点・勝ち越しは、その前に拳を握って力強く合わせる', () => {
    for (const style of ['PLAIN', 'FIRST', 'LEAD'] as const) {
      const g = planGreetings(style, homes);
      expect(g[1].clapSec).toBeGreaterThan(g[0].clapSec + 0.5);
      for (const x of g) {
        const p = x.sample(x.clapSec);
        expect(Math.hypot(p.x - GREET_SPOT.x, p.z - GREET_SPOT.z)).toBeCloseTo(0.94, 2);
        expect(x.cheerAt(x.clapSec)).toMatchObject({ kind: 'CLAP', strong: style === 'LEAD' });
        expect(x.cheerAt(x.clapSec - 0.8)?.kind).toBe(style === 'LEAD' ? 'FIST' : undefined);
      }
    }
  });
});

describe('本塁打の一周', () => {
  const homes = [12, 17, 21].map((at) => ({ from: { x: 0.1, z: 0.2 }, at }));
  it('還った順に次の打者と手を合わせ、最後の打者は、待っていた走者とも順に手を合わせる', () => {
    const g = planHomerunWelcome(homes);
    const near = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
    for (const [k, x] of g.entries()) {
      expect(x.greetSec!).toBeGreaterThan(homes[k].at);
      expect(near(x.sample(x.greetSec!), HR_GREET)).toBeCloseTo(0.94, 2);
      expect(x.cheerAt(x.greetSec!)?.kind).toBe('CLAP');
    }
    const [first, second, batter] = g;
    for (const [mate, sec] of [[second, batter.greetSec! + 1.4], [first, batter.greetSec! + 2.8]] as const) {
      expect(near(batter.sample(sec), mate.sample(sec))).toBeCloseTo(0.94, 2);
      expect([batter.cheerAt(sec)?.kind, mate.cheerAt(sec)?.kind]).toEqual(['CLAP', 'CLAP']);
    }
    expect(batter.clapSec).toBeCloseTo(batter.greetSec! + 2.8, 5);
  });
  it('出迎えの列では、だれも重ならず、瞬間移動もしない', () => {
    const g = planHomerunWelcome(homes);
    const seen = (k: number, t: number) => (t < homes[k].at ? null : g[k].sample(t));
    for (let t = 12; t < g[2].clapSec + 0.5; t += 0.05) {
      const men = [0, 1, 2].map((k) => seen(k, t)).filter((p) => p !== null);
      for (const [i, p] of men.entries()) {
        expect(Math.hypot(p.x - HR_GREET.x, p.z - HR_GREET.z)).toBeGreaterThan(0.6);
        for (const q of men.slice(i + 1)) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(0.6);
      }
      for (const k of [0, 1, 2]) {
        const [a, b] = [seen(k, t), seen(k, t + 0.05)];
        if (a && b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(0.25);
      }
    }
  });
});

describe('出迎えと審判と打撃成績', () => {
  it('三塁から駆け抜けた走者は、本塁のほうへ戻らずに次の打者と手を合わせる', () => {
    for (const past of [0, 1.5, 3, 4.2]) {
      const from = { x: past * Math.SQRT1_2, z: past * Math.SQRT1_2 };
      const g = planGreetings('PLAIN', [{ from, at: 10 }])[0];
      const along = (p: { x: number; z: number }) => (p.x + p.z) * Math.SQRT1_2;
      let prev = along(from);
      for (let t = 10; t <= g.clapSec; t += 0.05) {
        const now = along(g.sample(t));
        expect(now).toBeGreaterThanOrEqual(prev - 1e-6);
        prev = now;
      }
    }
  });
  it('打席の結果は、守備位置と結果の2文字で書く', () => {
    const at = (primaryFielderRole: string, sprayAngleDeg = 0) => ({ primaryFielderRole, sprayAngleDeg });
    expect(paNote('GROUNDOUT', at('1B'))).toBe('一ゴ');
    expect(paNote('FLYOUT', at('RF'))).toBe('右飛');
    expect(paNote('HIT', at('LF'))).toBe('左安');
    expect(paNote('ERR', at('SS'))).toBe('遊失');
    expect(paNote('BB')).toBe('四球');
    expect(paNote('HR', at('LF', 3))).toBe('中本');
    expect(paNote('2B', at('CF', 20))).toBe('右二');
    for (const k of ['HIT', 'OUT', 'BB', 'HBP', 'HR', '2B', '3B', 'ERR', 'K', 'GROUNDOUT', 'FLYOUT', 'LINEOUT', 'DOUBLE_PLAY', 'SAC_BUNT', 'SAC_FLY'] as const) {
      expect(paNote(k)).toHaveLength(2);
      expect(paNote(k, at('P', -30))).toHaveLength(2);
    }
  });
  it('ストライクで右腕を上げ、派手な動きも決まった時間で立ち姿に戻る', () => {
    const pen = new Proxy({}, { get: () => () => ({ addColorStop: () => undefined, width: 1 }), set: () => true });
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });
    vi.stubGlobal('Path2D', class { constructor() { return pen; } });
    const u = createRealisticOfficial('UMPIRE', { capColor: 0, shirtColor: 0, pantsColor: 0 });
    for (const pose of ['STRIKE', ...SHOWY_STRIKES] as const) {
      u.userData.resetPose();
      u.userData.setPose(pose);
      for (let i = 0; i < 40; i++) u.userData.update(1 / 60);
      expect(u.userData.getPose()).toBe(pose);
      for (let i = 0; i < 100; i++) u.userData.update(1 / 60);
      expect(u.userData.getPose()).toBe('STAND');
    }
    vi.unstubAllGlobals();
  });
});

describe('画面の表示', () => {
  it('得点板に、計・安打・失策を両チームぶん出す', () => {
    const drawn: string[] = [];
    const ctx = new Proxy({}, {
      get: (_, k) => k === 'measureText' ? () => ({ width: 10 }) : (...a: unknown[]) => { if (k === 'fillText') drawn.push(String(a[0])); },
      set: () => true,
    }) as unknown as CanvasRenderingContext2D;
    const style: FaceStyle = { face: { kind: 'FLIP' } as FaceStyle['face'], title: '', frame: '#114422', ink: '#ffffff', clock: () => {} };
    paintBoardFace(ctx, 1024, 512, style, {
      nameA: '甲高校', nameB: '乙高校', lineA: ['0'], lineB: ['0'], totalA: 41, totalB: 42, hitsA: 43, hitsB: 44, errorsA: 45, errorsB: 46, balls: 0, strikes: 0, outs: 0,
    } as Parameters<typeof paintBoardFace>[4]);
    for (const n of [41, 42, 43, 44, 45, 46]) expect(drawn).toContain(String(n));
  });
  it('投球の間隔は選んだ秒数になり、試合の速さに合わせて縮む', () => {
    expect(PITCH_INTERVAL_CHOICES).toContain(3);
    for (const sec of PITCH_INTERVAL_CHOICES) expect(pitchIntervalOf(1, sec * 1000)).toBe(sec * 1000);
    expect(pitchIntervalOf(8, 5000)).toBeLessThan(5000);
  });
  it('打球の揺れの演出は、画面の大きさ（transform）に触らない', () => {
    const css = readFileSync(new URL('../src/ui/app.css', import.meta.url), 'utf8');
    const shake = css.slice(css.indexOf('@keyframes stageImpactShake'), css.indexOf('.impact-shake'));
    expect(shake).toContain('translate:');
    expect(shake).not.toContain('transform');
  });
  it('暴投・捕逸・振り逃げ・アウトを言い分ける', () => {
    const say = (ballResult: string, tracking: object, extra: object = {}) =>
      playCall({ ballResult, runsScored: 0, outsAdded: 0, description: '', pitchType: 'ストレート', speedKmh: 130, tracking, ...extra } as unknown as PitchOutcome);
    expect(say('BALL', { loose: [{ kind: 'WILD_PITCH' }] })?.main).toBe('暴投');
    expect(say('BALL', { loose: [{ kind: 'PASSED_BALL' }] })?.main).toBe('捕逸');
    expect(say('SWINGING_STRIKE', { loose: [{ kind: 'WILD_PITCH' }], droppedThird: true })?.main).toBe('振り逃げ');
    const out = (moves: object[]) => say('IN_PLAY', { runnerMoves: moves }, { inPlayOutcome: 'GROUNDOUT', outsAdded: 1 })?.kind;
    expect(out([{ from: 1, to: 2, out: true }, { from: 0, to: 1, out: false }])).toBe('OUT');
    expect(out([{ from: 3, to: 4, out: true }, { from: 0, to: 1, out: false }])).toBe('OUT');
  });
  it('送球の行き先は4つの塁にある', () => {
    expect(Object.keys(THROW_SPOTS)).toEqual(['1', '2', '3', '4']);
  });
});
