import { describe, expect, it } from 'vitest';
import { battersOf, buildDhLineup, buildLineup, dhModeOf, putIntoSlot, swapSlots, TWO_WAY_BLOCK, validStarters, withDhMode, type LineupSlot } from '../src/core/lineup';
import { simulateGame } from '../src/core/matchSim';
import { createOpponentRoster } from '../src/core/opponents';
import { Rng } from '../src/core/rng';
import { schoolsOf } from '../src/core/schools';
import type { Player } from '../src/core/types';
import { gameResultOf } from '../src/match/book';
import { manageCpuTeams } from '../src/match/cpuManager';
import { autoRelieve, changePitcher, createLiveMatch, dhToField, isDhLocked, pinchHit, replaceFielder, stepPitch, swapFielders } from '../src/match/engine';
import type { LiveMatchState, LiveTeam } from '../src/match/types';
import { STADIUMS } from '../src/render/stadium';

const [home, away] = schoolsOf('福岡県');
const rosterOf = (s: typeof home) => createOpponentRoster('dh', s, 2026, 'SUMMER');
const uniform = home.uniform as never;
const match = (starters: (r: Player[]) => LineupSlot[] = buildDhLineup, mine = true): LiveMatchState => {
  const side = (s: typeof home, isPlayerTeam: boolean) => {
    const roster = rosterOf(s);
    return { id: s.id, name: s.name, prefecture: s.prefecture, isPlayerTeam, uniform, roster, starters: starters(roster) };
  };
  return createLiveMatch({ matchId: 'dh', tournamentTitle: 't', roundName: 'r', stadium: STADIUMS.koshien, teamA: side(away, false), teamB: side(home, mine) });
};
const dhOf = (t: LiveTeam) => t.lineup[t.lineupPositions.indexOf('DH')];
/** 9つの守備位置に1人ずついて、打順に同じ選手がいない */
const sound = (t: LiveTeam) => {
  expect(new Set(t.lineup.map((p) => p.id)).size).toBe(9);
  const dh = t.lineupPositions.includes('DH');
  expect([...t.lineupPositions].sort()).toEqual(['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', dh ? 'DH' : 'P'].sort());
  if (!dh) expect(t.lineup[t.lineupPositions.indexOf('P')].id).toBe(t.pitcher.player.id);
};
const half = (m: LiveMatchState, rng: Rng) => {
  const { inning, isBottom } = m;
  while (m.inning === inning && m.isBottom === isBottom && !m.isGameOver) stepPitch(m, rng);
};

describe('指名打者のオーダー', () => {
  it('打者9人と投手の10枠になり、使い方を変えても打順が残る', () => {
    const r = rosterOf(home);
    const dh = buildDhLineup(r);
    expect(validStarters(dh)).toBe(true);
    expect([dh.length, battersOf(dh).length, dh[9].pos, dh[9].order]).toEqual([10, 9, 'P', 10]);
    const plain = buildLineup(r);
    expect(validStarters(plain)).toBe(true);
    for (const mode of ['DH', 'TWO_WAY', 'NONE'] as const) {
      const next = withDhMode(r, plain, mode);
      expect(validStarters(next)).toBe(true);
      expect(dhModeOf(next)).toBe(mode);
      next.slice(0, 9).forEach((l, i) => { if (l.pos !== 'DH' && l.pos !== 'P') expect(l.playerId).toBe(plain[i].playerId); });
      expect(withDhMode(r, next, 'NONE')).toEqual(plain);
    }
    expect(validStarters(dh.map((l) => (l.pos === 'DH' ? { ...l, playerId: dh[0].pos === 'DH' ? dh[1].playerId : dh[0].playerId } : l)))).toBe(false);
  });
});

describe('オーダー画面での入れ替え', () => {
  it('どの2枠を入れ替えても、控えと代えても、正しいオーダーのまま', () => {
    const r = rosterOf(home);
    for (const mode of ['DH', 'TWO_WAY', 'NONE'] as const) {
      const base = withDhMode(r, buildLineup(r), mode);
      const spare = r.find((p) => !base.some((l) => l.playerId === p.id))!;
      base.forEach((_, a) => {
        const put = base.map((l) => ({ ...l }));
        putIntoSlot(put, a, spare.id);
        expect(validStarters(put)).toBe(true);
        base.forEach((__, b) => {
          if (a === b) return;
          for (const what of ['BAT', 'POS', 'BOTH'] as const) {
            const next = base.map((l) => ({ ...l }));
            const why = swapSlots(next, a, b, what);
            expect(validStarters(next)).toBe(true);
            expect(next.map((l) => l.order)).toEqual(base.map((l) => l.order));
            if (why) expect([why, mode, next]).toEqual([TWO_WAY_BLOCK, 'TWO_WAY', base]);
            else expect(next).not.toEqual(base);
          }
        });
      });
    }
  });
});

describe('試合中の指名打者', () => {
  it('投手は打席に立たず、投手が代わっても打順は変わらない。最後まで試合ができる', () => {
    const m = match(undefined, false);
    const starter = m.teamB.pitcher.player.id;
    expect(m.teamB.lineup.some((p) => p.id === starter)).toBe(dhModeOf(buildDhLineup(rosterOf(home))) === 'TWO_WAY');
    const rng = new Rng('full');
    while (!m.isGameOver) {
      manageCpuTeams(m);
      sound(m.teamA);
      sound(m.teamB);
      stepPitch(m, rng);
    }
    const g = gameResultOf(m);
    expect(g.boxB.pos!.slice(0, 9)).toContain('DH');
    expect(g.boxB.bat.reduce((n, [, b]) => n + b.pa, 0)).toBeGreaterThan(20);
  });

  it('試合開始の指名打者は、相手の先発に1打席立つまで代われない。相手の投手が代われば代われる', () => {
    const m = match();
    const t = m.teamB;
    const slot = t.lineupPositions.indexOf('DH');
    const sub = t.bench.find((p) => p.position !== 'P')!;
    expect(isDhLocked(m, t)).toBe(true);
    expect(pinchHit(m, t.id, slot, sub.id)).toBe(false);
    expect(changePitcher(m, m.teamA.id, m.teamA.bullpen[0].id)).toBe(true);
    expect(pinchHit(m, t.id, slot, sub.id)).toBe(true);
    // 代打は、そのまま新しい指名打者
    expect(dhOf(t).id).toBe(sub.id);
    sound(t);
  });

  it('指名打者が守りに就く・投げる、投手が代わりに打つと、指名打者はなくなる', () => {
    const ready = () => {
      const m = match((r) => withDhMode(r, buildLineup(r), 'DH'));
      m.teamB.batterHistory[dhOf(m.teamB).id] = ['K'];
      return m;
    };
    const a = ready();
    const dh = dhOf(a.teamB);
    const at = a.teamB.lineupPositions.indexOf('LF');
    expect(swapFielders(a, a.teamB.id, a.teamB.lineupPositions.indexOf('DH'), at)).toBe(false);
    expect(replaceFielder(a, a.teamB.id, a.teamB.lineupPositions.indexOf('DH'), a.teamB.bench[0].id)).toBe(false);
    expect(dhToField(a, a.teamB.id, at)).toBe(true);
    expect(a.teamB.lineup[at].id).toBe(a.teamB.pitcher.player.id);
    expect(a.teamB.lineupPositions[a.teamB.lineup.indexOf(dh)]).toBe('LF');
    sound(a.teamB);

    const b = ready();
    expect(changePitcher(b, b.teamB.id, dhOf(b.teamB).id)).toBe(true);
    expect(b.teamB.lineupPositions).not.toContain('DH');
    sound(b.teamB);

    const c = ready();
    expect(pinchHit(c, c.teamB.id, c.teamB.lineupPositions.indexOf('DH'), c.teamB.pitcher.player.id)).toBe(true);
    expect(c.teamB.lineupPositions).not.toContain('DH');
    sound(c.teamB);
  });

  it('先発投手が兼ねているときは、マウンドを降りても指名打者で残り、もう投げられない', () => {
    const m = match((r) => withDhMode(r, buildLineup(r), 'TWO_WAY'));
    const t = m.teamB;
    const two = t.pitcher.player;
    expect(dhOf(t).id).toBe(two.id);
    expect(changePitcher(m, t.id, t.bullpen[0].id)).toBe(true);
    expect(dhOf(t).id).toBe(two.id);
    expect(t.bench.some((p) => p.id === two.id)).toBe(false);
    expect(changePitcher(m, t.id, two.id)).toBe(false);
    sound(t);
  });
});

describe('投手に代打を出したあと', () => {
  it('自校は、次の投手が決まるのを待つ。代打がそのまま投げてもよい。相手校は自動で代える', () => {
    for (const pick of ['PH', 'RELIEF', 'AUTO'] as const) {
      const m = match(buildLineup);
      const rng = new Rng('ph');
      half(m, rng);
      const t = m.teamB;
      const slot = t.lineupPositions.indexOf('P');
      const old = t.pitcher.player.id;
      const sub = t.bench.find((p) => p.position !== 'P')!;
      expect(pinchHit(m, t.id, slot, sub.id)).toBe(true);
      half(m, rng);
      expect(t.needsPitcher).toBe(true);
      expect(t.pitcher.player.id).toBe(old);
      if (pick === 'AUTO') autoRelieve(m, t);
      else expect(changePitcher(m, t.id, pick === 'PH' ? sub.id : t.bullpen[0].id)).toBe(true);
      expect(t.needsPitcher).toBe(false);
      expect(t.pitcher.player.id === sub.id).toBe(pick === 'PH');
      expect(t.bench.some((p) => p.id === old)).toBe(false);
      sound(t);
    }
    const cpu = match(buildLineup, false);
    const rng = new Rng('ph');
    half(cpu, rng);
    const slot = cpu.teamB.lineupPositions.indexOf('P');
    pinchHit(cpu, cpu.teamB.id, slot, cpu.teamB.bench.find((p) => p.position !== 'P')!.id);
    half(cpu, rng);
    expect(cpu.teamB.needsPitcher).toBeFalsy();
    sound(cpu.teamB);
  });
});

describe('延長のタイブレーク', () => {
  it('10回から無死一・二塁で始まり、打順は続きから。伝令は1つの回に1回。置いた走者は自責点にならない', () => {
    let seen = 0;
    for (let i = 0; i < 40 && seen < 4; i++) {
      const m = match(undefined, false);
      const rng = new Rng(`tb${i}`);
      // 9回裏の途中まで進めて、同点にそろえる
      while (!m.isGameOver && !(m.inning === 9 && m.isBottom)) { half(m, rng); if (m.isGameOver) { m.isGameOver = false; break; } }
      if (m.inning !== 9) continue;
      m.scoreA = m.scoreB = 3;
      m.teamA.messagesLeft = m.teamB.offenseMessagesLeft = 0;
      half(m, rng);
      if (m.isGameOver) continue;
      seen++;
      expect([m.inning, m.isBottom, m.outs]).toEqual([10, false, 0]);
      for (let k = 0; k < 6 && !m.isGameOver; k++) {
        const t = m.isBottom ? m.teamB : m.teamA;
        const d = m.isBottom ? m.teamA : m.teamB;
        const n = t.currentBatterIndex;
        expect([m.bases.b1?.id, m.bases.b2?.id, m.bases.b3]).toEqual([t.lineup[(n + 8) % 9].id, t.lineup[(n + 7) % 9].id, null]);
        expect([t.offenseMessagesLeft, d.messagesLeft]).toEqual([1, 1]);
        const book = m.isBottom ? m.book.A : m.book.B;
        const before = { r: book.reduce((s, p) => s + p.line.r, 0), er: book.reduce((s, p) => s + p.line.er, 0) };
        const [scoreA, scoreB] = [m.scoreA, m.scoreB];
        half(m, rng);
        const runs = m.scoreA + m.scoreB - scoreA - scoreB;
        expect(book.reduce((s, p) => s + p.line.r, 0) - before.r).toBe(runs);
        // 置いた走者から先に還るので、2点までは自責点がつかない
        expect(book.reduce((s, p) => s + p.line.er, 0) - before.er).toBeLessThanOrEqual(Math.max(0, runs - Math.min(2, runs)) + 1);
        if (runs === 1) expect(book.reduce((s, p) => s + p.line.er, 0) - before.er).toBe(0);
      }
    }
    expect(seen).toBeGreaterThan(1);
  });

  it('他校どうしの試合も、指名打者を使って、必ず決着する', () => {
    const team = (s: typeof home) => {
      const roster = rosterOf(s);
      const slots = buildDhLineup(roster);
      const man = (id: string) => roster.find((p) => p.id === id)!;
      return { id: s.id, name: s.name, lineup: battersOf(slots).map((l) => man(l.playerId)), dh: slots.findIndex((l) => l.pos === 'DH'), pitchers: [man(slots[9].playerId)] };
    };
    for (let i = 0; i < 200; i++) {
      const g = simulateGame(team(away), team(home), new Rng(`q${i}`));
      expect(g.scoreA).not.toBe(g.scoreB);
      expect(g.boxA.bat.length).toBe(9);
    }
  });
});
