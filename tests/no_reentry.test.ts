import { describe, expect, it } from 'vitest';
import { buildLineup, dhModeOf, withDhMode, type LineupSlot } from '../src/core/lineup';
import { createOpponentRoster } from '../src/core/opponents';
import { Rng } from '../src/core/rng';
import { schoolsOf } from '../src/core/schools';
import type { Player } from '../src/core/types';
import { manageCpuTeams } from '../src/match/cpuManager';
import { autoRelieve, changePitcher, coverersOf, createLiveMatch, dhToField, fielderToMound, pinchHit, pinchRun, replaceFielder, sendMessenger, stepPitch, swapFielders } from '../src/match/engine';
import type { LiveMatchState, LiveTeam } from '../src/match/types';
import { STADIUMS } from '../src/render/stadium';

const [home, away] = schoolsOf('福岡県');
type Mode = 'DH' | 'TWO_WAY' | 'NONE';
const MODES: Mode[] = ['DH', 'TWO_WAY', 'NONE'];

/** 先攻が相手校、後攻が自校（mine=false なら両方とも相手校）。squad を渡すと、その人数に絞る */
function match(mode: Mode, { mine = true, squad = 99 } = {}): LiveMatchState {
  const side = (s: typeof home, isPlayerTeam: boolean) => {
    const all = createOpponentRoster('reentry', s, 2026, 'SUMMER');
    const starters: LineupSlot[] = withDhMode(all, buildLineup(all), mode);
    expect(dhModeOf(starters)).toBe(mode);
    const first = all.filter((p) => starters.some((l) => l.playerId === p.id));
    const roster = [...first, ...all.filter((p) => !first.includes(p))].slice(0, Math.max(first.length, squad));
    return { id: s.id, name: s.name, prefecture: s.prefecture, isPlayerTeam, uniform: home.uniform as never, roster, starters };
  };
  return createLiveMatch({ matchId: 're', tournamentTitle: 't', roundName: 'r', stadium: STADIUMS.koshien, teamA: side(away, false), teamB: side(home, mine) });
}

/** 試合に出ている選手。投手の打順に代打・代走が出ていれば、その投手はもう退いている */
function playing(t: LiveTeam): Set<string> {
  const out = new Set(t.lineup.map((p) => p.id));
  if (!t.lineupPositions.includes('P')) out.add(t.pitcher.player.id);
  return out;
}

/** 退いた選手を外から数え、もう一度出ていないかを見張る */
class Watch {
  gone = new Set<string>();
  private last: Set<string>;
  constructor(private t: LiveTeam) {
    this.last = playing(t);
  }
  check(): void {
    const now = playing(this.t);
    for (const id of this.last) if (!now.has(id)) this.gone.add(id);
    expect([...now].filter((id) => this.gone.has(id)), '退いた選手が出ている').toEqual([]);
    expect([...this.t.bench, ...this.t.bullpen].filter((p) => this.gone.has(p.id) || now.has(p.id)), '出た選手が控えにいる').toEqual([]);
    expect(new Set(this.t.lineup.map((p) => p.id)).size).toBe(9);
    this.last = now;
  }
}

/** その選手を、考えられるすべての方法で出そうとする。どれも断られ、試合の状態も変わらない */
function refusesAll(m: LiveMatchState, t: LiveTeam, id: string): void {
  const before = JSON.stringify([t, m.bases]);
  const attack = t === (m.isBottom ? m.teamB : m.teamA);
  const tries = [changePitcher(m, t.id, id), ...t.lineup.flatMap((_, i) => [pinchHit(m, t.id, i, id), replaceFielder(m, t.id, i, id)])];
  if (attack) tries.push(...(['b1', 'b2', 'b3'] as const).map((b) => pinchRun(m, t.id, b, id)));
  expect(tries.some(Boolean)).toBe(false);
  expect(t.lineup.some((_, i) => fielderToMound(m, t.id, i, id))).toBe(false);
  expect(JSON.stringify([t, m.bases])).toBe(before);
}

const hitter = (t: LiveTeam): Player => t.bench.find((p) => p.position !== 'P')!;
const dhSlot = (t: LiveTeam) => t.lineupPositions.indexOf('DH');
/** 指名打者を代えられる場面にする（1打席立ったことにする） */
const batted = (t: LiveTeam) => { t.batterHistory[t.lineup[dhSlot(t)].id] = ['K']; };

describe('いちど退いた選手は、もう試合に出られない', () => {
  it.each(['DH', 'NONE'] as const)('継投で降りた投手は、どの役でも戻れない（%s）', (mode) => {
    for (const side of ['teamA', 'teamB'] as const) {
      const m = match(mode);
      const t = m[side];
      const w = new Watch(t);
      const old = t.pitcher.player;
      expect(changePitcher(m, t.id, t.bullpen[0].id)).toBe(true);
      w.check();
      expect([...w.gone]).toEqual([old.id]);
      m.isBottom = side === 'teamB';
      m.bases.b1 = t.lineup[3];
      if (mode === 'DH') batted(t);
      refusesAll(m, t, old.id);
      // 次の投手も同じ
      const second = t.pitcher.player;
      expect(changePitcher(m, t.id, t.bullpen[0].id)).toBe(true);
      w.check();
      refusesAll(m, t, second.id);
      refusesAll(m, t, old.id);
    }
  });

  it('控えの一覧に古い情報が残っていても、交代を実行する側で断る', () => {
    const m = match('NONE');
    const t = m.teamB;
    const old = t.pitcher.player;
    changePitcher(m, t.id, t.bullpen[0].id);
    const fielder = t.lineup[t.lineupPositions.indexOf('CF')];
    replaceFielder(m, t.id, t.lineupPositions.indexOf('CF'), hitter(t).id);
    for (const p of [old, fielder]) {
      t.bench.push(p);
      t.bullpen.push(p);
    }
    refusesAll(m, t, old.id);
    refusesAll(m, t, fielder.id);
  });

  it('代打・代走を出された投手は、次の投手が決まる前も後も戻れない', () => {
    for (const how of ['PH', 'PR'] as const) {
      const m = match('NONE');
      const t = m.teamB;
      const w = new Watch(t);
      const old = t.pitcher.player;
      const slot = t.lineupPositions.indexOf('P');
      m.isBottom = true;
      m.bases.b1 = old;
      const sub = hitter(t);
      expect(how === 'PH' ? pinchHit(m, t.id, slot, sub.id) : pinchRun(m, t.id, 'b1', sub.id)).toBe(true);
      w.check();
      refusesAll(m, t, old.id);
      expect(changePitcher(m, t.id, t.bullpen[0].id)).toBe(true);
      w.check();
      expect([...w.gone].sort()).toEqual([old.id, sub.id].sort());
      for (const id of w.gone) refusesAll(m, t, id);
    }
  });

  it('代打・代走・守備交代で退いた野手と、指名打者の解除で退いた選手も戻れない', () => {
    const m = match('DH');
    const t = m.teamB;
    const w = new Watch(t);
    m.isBottom = true;
    pinchHit(m, t.id, t.lineupPositions.indexOf('SS'), hitter(t).id);
    w.check();
    m.bases.b2 = t.lineup[t.lineupPositions.indexOf('C')];
    pinchRun(m, t.id, 'b2', hitter(t).id);
    w.check();
    replaceFielder(m, t.id, t.lineupPositions.indexOf('RF'), hitter(t).id);
    w.check();
    batted(t);
    expect(dhToField(m, t.id, t.lineupPositions.indexOf('LF'))).toBe(true);
    w.check();
    expect(w.gone.size).toBe(4);
    // 指名打者を解いて打順に入った投手も、降りれば終わり
    changePitcher(m, t.id, t.bullpen[0].id);
    w.check();
    expect(w.gone.size).toBe(5);
    for (const id of w.gone) refusesAll(m, t, id);
  });

  it('指名打者が登板したり、投手が指名打者の代わりに打ったりしても、退いた側は戻れない', () => {
    const a = match('DH');
    const wa = new Watch(a.teamB);
    batted(a.teamB);
    const old = a.teamB.pitcher.player.id;
    expect(changePitcher(a, a.teamB.id, a.teamB.lineup[dhSlot(a.teamB)].id)).toBe(true);
    wa.check();
    expect([...wa.gone]).toEqual([old]);
    refusesAll(a, a.teamB, old);

    const b = match('DH');
    const wb = new Watch(b.teamB);
    batted(b.teamB);
    const dh = b.teamB.lineup[dhSlot(b.teamB)].id;
    expect(pinchHit(b, b.teamB.id, dhSlot(b.teamB), b.teamB.pitcher.player.id)).toBe(true);
    wb.check();
    expect([...wb.gone]).toEqual([dh]);
    refusesAll(b, b.teamB, dh);
  });
});

describe('投手が指名打者を兼ねるとき', () => {
  it('マウンドを降りても指名打者で残り、そこにも代打が出たら戻れない', () => {
    const m = match('TWO_WAY');
    const t = m.teamB;
    const w = new Watch(t);
    const two = t.pitcher.player.id;
    changePitcher(m, t.id, t.bullpen[0].id);
    w.check();
    expect(playing(t).has(two)).toBe(true);
    batted(t);
    expect(pinchHit(m, t.id, dhSlot(t), hitter(t).id)).toBe(true);
    w.check();
    expect([...w.gone]).toEqual([two]);
    refusesAll(m, t, two);
  });

  it('指名打者に代打が出ても投手は続けられるが、打順には戻れない', () => {
    const m = match('TWO_WAY');
    const t = m.teamB;
    const two = t.pitcher.player.id;
    batted(t);
    expect(pinchHit(m, t.id, dhSlot(t), hitter(t).id)).toBe(true);
    expect([t.pitcher.player.id, playing(t).has(two)]).toEqual([two, true]);
    refusesAll(m, t, two);
    m.isBottom = true;
    m.bases.b1 = t.lineup[dhSlot(t)];
    refusesAll(m, t, two);
    expect(dhToField(m, t.id, t.lineupPositions.indexOf('LF'))).toBe(false);
    expect(t.lineupPositions).toContain('DH');
    changePitcher(m, t.id, t.bullpen[0].id);
    refusesAll(m, t, two);
  });
});

describe('退いていない選手は、そのまま出られる', () => {
  it('守備位置を移っただけの選手、出ていない控え、伝令の間の投手は、退いた扱いにしない', () => {
    const m = match('NONE');
    const t = m.teamB;
    const w = new Watch(t);
    const free = t.bench.map((p) => p.id);
    const [ss, lf] = ['SS', 'LF'].map((p) => t.lineupPositions.indexOf(p));
    expect(swapFielders(m, t.id, ss, lf)).toBe(true);
    expect(sendMessenger(m, t.id)).toBe(true);
    expect(swapFielders(m, t.id, ss, lf)).toBe(true);
    w.check();
    expect([w.gone.size, t.bench.map((p) => p.id)]).toEqual([0, free]);
    expect(replaceFielder(m, t.id, ss, hitter(t).id)).toBe(true);
  });
});

describe('野手の登板', () => {
  const at = (t: LiveTeam, pos: string) => t.lineupPositions.indexOf(pos);
  /** 9つの守備位置に1人ずついる */
  const sound = (t: LiveTeam) => {
    expect([...t.lineupPositions].sort()).toEqual(['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', t.lineupPositions.includes('DH') ? 'DH' : 'P'].sort());
    if (!t.lineupPositions.includes('DH')) expect(t.lineup[at(t, 'P')].id).toBe(t.pitcher.player.id);
  };

  it.each(['DH', 'NONE'] as const)('控えの野手が登板でき、降りた投手は戻れない（%s）', (mode) => {
    const m = match(mode);
    const t = m.teamB;
    const w = new Watch(t);
    const [old, sub] = [t.pitcher.player.id, hitter(t)];
    expect(changePitcher(m, t.id, sub.id)).toBe(true);
    w.check();
    sound(t);
    expect([t.pitcher.player.id, [...w.gone]]).toEqual([sub.id, [old]]);
    refusesAll(m, t, old);
    for (let i = 0; i < 20; i++) stepPitch(m, new Rng(`f${i}`));
    expect(m.pitcherBoxB[sub.id].pitches).toBeGreaterThan(0);
  });

  it('守備の野手と投手が入れ替わっても2人とも試合に残り、また投げるときは体力と球数を引き継ぐ', () => {
    const m = match('NONE');
    const t = m.teamB;
    const w = new Watch(t);
    const rng = new Rng('swap');
    for (let i = 0; i < 6; i++) stepPitch(m, rng);
    const [a, lf] = [t.pitcher.player, t.lineup[at(t, 'LF')]];
    const [stamina, pitches] = [t.pitcher.stamina, t.pitcher.pitches];
    expect(pitches).toBeGreaterThan(0);
    expect(fielderToMound(m, t.id, at(t, 'LF'), a.id)).toBe(true);
    w.check();
    sound(t);
    expect([t.pitcher.player.id, t.pitcher.pitches, t.lineup[at(t, 'LF')].id, w.gone.size]).toEqual([lf.id, 0, a.id, 0]);
    expect(fielderToMound(m, t.id, at(t, 'LF'), lf.id)).toBe(true);
    w.check();
    sound(t);
    expect([t.pitcher.player.id, t.pitcher.stamina, t.pitcher.pitches, w.gone.size]).toEqual([a.id, stamina, pitches, 0]);
  });

  it('空いた守備に控えが入れば、降りた投手は退く。退いた選手を守備に入れることはできない', () => {
    const m = match('NONE');
    const t = m.teamB;
    const w = new Watch(t);
    const [old, sub, ss] = [t.pitcher.player.id, hitter(t).id, t.lineup[at(t, 'SS')].id];
    expect(fielderToMound(m, t.id, at(t, 'SS'), sub)).toBe(true);
    w.check();
    sound(t);
    expect([t.pitcher.player.id, t.lineup[at(t, 'SS')].id, [...w.gone]]).toEqual([ss, sub, [old]]);
    expect(coverersOf(m, t).some((p) => p.id === old)).toBe(false);
    refusesAll(m, t, old);
  });

  it('指名打者を使う試合では指名打者がなくなり、指名打者・投手・控えのだれでも空いた守備に入れる', () => {
    for (const who of ['DH', 'PITCHER', 'BENCH'] as const) {
      const m = match('DH');
      const t = m.teamB;
      const [old, dh] = [t.pitcher.player.id, t.lineup[dhSlot(t)].id];
      const cover = who === 'DH' ? dh : who === 'PITCHER' ? old : hitter(t).id;
      expect(fielderToMound(m, t.id, at(t, 'RF'), cover)).toBe(false); // まだ1打席立っていない
      batted(t);
      const w = new Watch(t);
      expect(fielderToMound(m, t.id, at(t, 'RF'), cover)).toBe(true);
      w.check();
      sound(t);
      expect(t.lineupPositions).not.toContain('DH');
      expect(t.lineup[at(t, 'RF')].id).toBe(cover);
      expect([...w.gone].sort()).toEqual([old, dh].filter((id) => id !== cover).sort());
      for (const id of w.gone) refusesAll(m, t, id);
    }
  });

  it('投手に代打を出したあとは、代打の選手が空いた守備に入れるが、退いた投手は入れない', () => {
    const m = match('NONE');
    const t = m.teamB;
    const w = new Watch(t);
    const [old, sub] = [t.pitcher.player.id, hitter(t).id];
    pinchHit(m, t.id, at(t, 'P'), sub);
    t.needsPitcher = true;
    expect(fielderToMound(m, t.id, at(t, 'CF'), old)).toBe(false);
    expect(fielderToMound(m, t.id, at(t, 'CF'), sub)).toBe(true);
    w.check();
    sound(t);
    expect([t.needsPitcher, [...w.gone]]).toEqual([false, [old]]);
  });
});

describe('控えの投手がいなくても、試合は止まらない', () => {
  it('投手に代打を出して控えが1人もいなければ、代打の選手がそのまま投げる', () => {
    for (const mine of [true, false]) {
      const m = match('NONE', { mine, squad: 10 });
      const t = m.teamB;
      const w = new Watch(t);
      const old = t.pitcher.player.id;
      const sub = t.bench[0].id;
      expect([t.bench.length, pinchHit(m, t.id, t.lineupPositions.indexOf('P'), sub)]).toEqual([1, true]);
      w.check();
      autoRelieve(m, t);
      expect([t.pitcher.player.id, t.needsPitcher]).toEqual([sub, false]);
      w.check();
      refusesAll(m, t, old);
      const rng = new Rng('short');
      for (let i = 0; i < 6000 && !m.isGameOver; i++) stepPitch(m, rng);
      expect(m.isGameOver).toBe(true);
    }
  });

  it('控えのいない9人でも、最後まで続けられる', () => {
    const m = match('NONE', { squad: 9 });
    const [a, b] = [new Watch(m.teamA), new Watch(m.teamB)];
    const rng = new Rng('nine');
    for (let i = 0; i < 6000 && !m.isGameOver; i++) {
      manageCpuTeams(m);
      autoRelieve(m, m.teamB);
      stepPitch(m, rng);
    }
    a.check();
    b.check();
    expect([m.isGameOver, a.gone.size, b.gone.size]).toEqual([true, 0, 0]);
  });
});

describe('でたらめに代え続けても、退いた選手は出てこない', () => {
  it.each(MODES)('試合の終わりまで、全員をあらゆる方法で出そうとする（%s）', (mode) => {
    let late = 0;
    let left = 0;
    for (let g = 0; g < 12; g++) {
      const rng = new Rng(`fuzz-${mode}-${g}`);
      const m = match(mode, { mine: g % 2 === 0 });
      const teams = [m.teamA, m.teamB].map((t) => ({ t, w: new Watch(t), all: [...new Set([...t.lineup, t.pitcher.player, ...t.bench])] }));
      // 半分の試合は延長（タイブレーク）から始める
      if (g % 4 > 1) Object.assign(m, { inning: 9, lineScoreA: Array(9).fill(0), lineScoreB: Array(8).fill(0) });
      for (let i = 0; i < 6000 && !m.isGameOver; i++) {
        manageCpuTeams(m);
        teams.forEach((x) => x.w.check());
        if (rng.chance(0.06)) {
          const { t, w, all } = rng.pick(teams);
          const id = rng.pick(all).id;
          const slot = rng.int(0, 8);
          const attack = t === (m.isBottom ? m.teamB : m.teamA);
          const base = rng.pick(['b1', 'b2', 'b3'] as const);
          const onBase = Object.values(m.bases).some((p) => p?.id === t.lineup[slot].id);
          const act = rng.int(0, 6);
          if (act === 0 && !attack) changePitcher(m, t.id, id);
          else if (act === 1 && attack) pinchHit(m, t.id, t.currentBatterIndex % 9, id);
          else if (act === 2 && attack) pinchRun(m, t.id, base, id);
          else if (act === 3 && !attack && !onBase) replaceFielder(m, t.id, slot, id);
          else if (act === 4 && !attack) dhToField(m, t.id, slot);
          else if (act === 5 && !attack) autoRelieve(m, t);
          else if (act === 6 && !attack) fielderToMound(m, t.id, slot, id);
          w.check();
        }
        stepPitch(m, rng);
        teams.forEach((x) => x.w.check());
      }
      expect(m.isGameOver).toBe(true);
      if (m.inning >= 10) late++;
      left += teams[0].w.gone.size + teams[1].w.gone.size;
    }
    expect(late).toBeGreaterThan(0);
    expect(left).toBeGreaterThan(20);
  });
});
