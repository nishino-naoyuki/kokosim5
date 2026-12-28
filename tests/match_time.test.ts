import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import {
  changePitcher,
  createAverageBatter,
  createLiveMatch,
  issueIntentionalWalk,
  MESSENGER_MAX,
  messengerTarget,
  pinchHit,
  pinchRun,
  replaceFielder,
  sendBatterMessenger,
  sendMessenger,
  stepPitch,
  swapFielders,
} from '../src/match/engine';
import { gameResultOf } from '../src/match/book';
import { isHeld, PITCH_INTERVAL_MS, PitchClock, pitchIntervalMs, type PitchHolds } from '../src/match/pitchClock';
import type { LiveMatchState, OffenseTactic } from '../src/match/types';
import { PRACTICE_STADIUMS } from '../src/render/stadium';
import type { Player, Position } from '../src/core/types';

const uniform = { capColor: '#1e3a8a', shirtColor: '#fff', pantsColor: '#fff', underShirtColor: '#1e3a8a' };
const POS: Position[] = ['P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];

/** 能力がすべて50の選手14人（スタメン9人と控え5人） */
function team(id: string, isPlayerTeam: boolean) {
  const roster: Player[] = Array.from({ length: 14 }, (_, i) => ({
    ...createAverageBatter((i % 9) + 1), id: `${id}${i}`, name: { family: `${id}${i}`, given: '' }, position: i === 9 ? 'P' : POS[i % 9],
  }));
  return { id, name: id, prefecture: '福岡県', isPlayerTeam, uniform, roster, starters: POS.map((pos, i) => ({ playerId: `${id}${i}`, pos })) };
}
/** 先攻が相手の A、後攻が自校の B。1回表は、自校の守り */
const newMatch = (): LiveMatchState =>
  createLiveMatch({ matchId: 't', tournamentTitle: '', roundName: '', stadium: PRACTICE_STADIUMS.practiceA, teamA: team('A', false), teamB: team('B', true) });
const myAttack = (): LiveMatchState => Object.assign(newMatch(), { isBottom: true, lineScoreB: [0] });

/** いまの打者との対戦が終わるまで投げる */
function playOut(m: LiveMatchState, rng: Rng): void {
  const t = m.isBottom ? m.teamB : m.teamA;
  const at = t.currentBatterIndex;
  while (t.currentBatterIndex === at) stepPitch(m, rng);
}

describe('伝令', () => {
  it('攻撃と守備で、別々に3回まで使える', () => {
    const m = myAttack();
    const rng = new Rng('count');
    for (let i = 0; i < MESSENGER_MAX; i++) {
      expect(sendBatterMessenger(m)).toBe(true);
      playOut(m, rng);
      Object.assign(m, { isBottom: true, isGameOver: false, outs: 0 });
    }
    expect(sendBatterMessenger(m)).toBe(false);
    expect([m.teamB.offenseMessagesLeft, m.teamB.messagesLeft]).toEqual([0, 3]);

    m.isBottom = false;
    for (let i = 0; i < MESSENGER_MAX; i++) {
      expect(sendMessenger(m, 'B')).toBe(true);
      playOut(m, rng);
      Object.assign(m, { isBottom: false, isGameOver: false, outs: 0 });
    }
    expect(sendMessenger(m, 'B')).toBe(false);
    expect([m.teamB.offenseMessagesLeft, m.teamB.messagesLeft]).toEqual([0, 0]);
    expect([m.teamA.offenseMessagesLeft, m.teamA.messagesLeft]).toEqual([3, 3]);
  });

  it('効果は打席の途中では続き、対戦が終わると次の打者に残らない', () => {
    for (let seed = 0; seed < 40; seed++) {
      const m = myAttack();
      const rng = new Rng(`pa-${seed}`);
      const batter = m.teamB.lineup[0];
      sendBatterMessenger(m);
      sendMessenger(m, 'A');
      while (m.teamB.currentBatterIndex === 0) {
        expect(messengerTarget(m, m.teamB)?.id).toBe(batter.id);
        expect(messengerTarget(m, m.teamA)?.id).toBe(m.teamA.pitcher.player.id);
        stepPitch(m, rng);
      }
      expect([m.teamB.messengerTargetId, m.teamA.messengerTargetId]).toEqual([null, null]);
    }
  });

  it('効果中は重ねて使えず、回数も減らない', () => {
    const m = myAttack();
    sendBatterMessenger(m);
    expect(sendBatterMessenger(m)).toBe(false);
    expect(m.teamB.offenseMessagesLeft).toBe(2);
  });

  it('選手本人の能力は変わらず、申告敬遠や投手交代でも効果が残らない', () => {
    const m = newMatch();
    const before = JSON.stringify([m.teamA.lineup, m.teamB.pitcher.player]);
    sendMessenger(m, 'B');
    sendBatterMessenger(m);
    issueIntentionalWalk(m);
    expect(JSON.stringify([m.teamA.lineup, m.teamB.pitcher.player])).toBe(before);
    expect(m.teamB.messengerTargetId).toBeNull();
    sendMessenger(m, 'B');
    changePitcher(m, 'B', 'B9');
    expect(messengerTarget(m, m.teamB)).toBeNull();
  });

  it('攻撃は出塁を増やし、守備は出塁を減らす', () => {
    const onBase = (send: (m: LiveMatchState) => void) => {
      const rng = new Rng('effect');
      let n = 0;
      for (let i = 0; i < 1500; i++) {
        const m = myAttack();
        send(m);
        playOut(m, rng);
        if (m.outs === 0) n++;
      }
      return n / 1500;
    };
    const base = onBase(() => undefined);
    const attack = onBase((m) => sendBatterMessenger(m));
    const defense = onBase((m) => sendMessenger(m, 'A'));
    if (process.env.SHOW) console.log({ base, attack, defense });
    expect(attack).toBeGreaterThan(base + 0.015);
    expect(defense).toBeLessThan(base - 0.015);
  });
});

describe('タイム中の交代', () => {
  it('代走は、走者の塁と打順に入り、退いた選手は控えに戻らない', () => {
    const m = myAttack();
    m.bases.b2 = m.teamB.lineup[3];
    expect(pinchRun(m, 'B', 'b2', 'B12')).toBe(true);
    expect(m.bases.b2?.id).toBe('B12');
    expect(m.teamB.lineup[3].id).toBe('B12');
    expect(m.teamB.bench.map((p) => p.id)).not.toContain('B12');
    expect(m.teamB.bench.map((p) => p.id)).not.toContain('B3');
    expect(m.boxScoreB.B12.position).toBe('PR');
    expect(pinchRun(m, 'B', 'b1', 'B13')).toBe(false);
  });

  it('代走が還った失点は、元の走者を出した投手につく', () => {
    const m = myAttack();
    issueIntentionalWalk(m);
    pinchRun(m, 'B', 'b1', 'B12');
    const starter = m.teamA.pitcher.player.id;
    changePitcher(m, 'A', 'A9');
    for (let i = 0; i < 4; i++) issueIntentionalWalk(m);
    expect(m.scoreB).toBe(2);
    const pit = new Map(gameResultOf(m).boxA.pit);
    expect([pit.get(starter)?.r, pit.get('A9')?.r]).toEqual([1, 1]);
  });

  it('守備交代と守備位置の入れ替えでは、投手を動かせない', () => {
    const m = newMatch();
    expect(replaceFielder(m, 'B', 0, 'B12')).toBe(false);
    expect(swapFielders(m, 'B', 0, 1)).toBe(false);
    expect(replaceFielder(m, 'B', 5, 'B12')).toBe(true);
    expect(m.teamB.lineup[5].id).toBe('B12');
    expect(m.boxScoreB.B12.position).toBe('SS');
    expect(swapFielders(m, 'B', 5, 6)).toBe(true);
    expect(m.teamB.lineupPositions.slice(5, 7)).toEqual(['LF', 'SS']);
  });

  it('代打・代走・守備交代をしても、試合は最後まで進む', () => {
    const m = newMatch();
    const rng = new Rng('full');
    let ran = false;
    for (let i = 0; i < 900 && !m.isGameOver; i++) {
      if (m.isBottom && m.inning === 3) pinchHit(m, 'B', m.teamB.currentBatterIndex, 'B10');
      const base = (['b1', 'b2', 'b3'] as const).find((b) => m.bases[b]);
      if (m.isBottom && m.inning >= 5 && base && !ran) ran = pinchRun(m, 'B', base, 'B11');
      if (!m.isBottom && m.inning === 7) replaceFielder(m, 'B', 4, 'B13');
      stepPitch(m, rng);
    }
    expect([m.isGameOver, ran]).toEqual([true, true]);
    expect(new Set(m.teamB.lineup.map((p) => p.id)).size).toBe(9);
  });
});

describe('攻撃の作戦指示', () => {
  /** 指示を出して、いまの打者との対戦が終わるまで投げる。三振・四死球・打球のどれで終わったかを返す */
  function finish(seed: string, tactic: OffenseTactic): { m: LiveMatchState; end: string } {
    const m = Object.assign(myAttack(), { offenseTactic: tactic });
    const rng = new Rng(seed);
    for (;;) {
      const r = stepPitch(m, rng);
      if (m.teamB.currentBatterIndex !== 0) return { m, end: r.ballResult };
      expect(m.offenseTactic).toBe(tactic); // 打席の途中では消えない
    }
  }

  it('三振・四死球・打球のどれで終わっても、次の打者には残らない', () => {
    const ends = new Set<string>();
    for (const tactic of ['PATIENCE', 'POWER'] as const) {
      for (let i = 0; i < 80; i++) {
        const { m, end } = finish(`${tactic}${i}`, tactic);
        ends.add(end);
        expect([end, m.offenseTactic]).toEqual([end, 'NORMAL']);
      }
    }
    expect(ends.has('IN_PLAY')).toBe(true);
    expect(ends.size).toBeGreaterThanOrEqual(3);
  });

  it('最後のアウトが三振でも、相手校の攻撃には残らない', () => {
    const m = Object.assign(myAttack(), { offenseTactic: 'PATIENCE', outs: 2, strikes: 2 });
    const rng = new Rng('third-out');
    while (m.isBottom && m.teamB.currentBatterIndex === 0) stepPitch(m, rng);
    expect([m.isBottom, m.offenseTactic]).toEqual([false, 'NORMAL']);
  });

  it('申告敬遠のあとも残らない', () => {
    const m = Object.assign(myAttack(), { offenseTactic: 'CONTACT' });
    issueIntentionalWalk(m);
    expect(m.offenseTactic).toBe('NORMAL');
  });
});

describe('自動投球の時計', () => {
  const free: PitchHolds = { playing: false, changing: false, gameOver: false, time: false, tactics: false, away: false };
  /** from から to まで0.1秒ごとに時計を見て、投げた時刻を集める */
  const run = (clock: PitchClock, from: number, to: number, holds: PitchHolds, every = PITCH_INTERVAL_MS) => {
    const thrown: number[] = [];
    for (let t = from; t <= to; t += 100) if (clock.tick(t, !isHeld(holds), every)) thrown.push(t);
    return thrown;
  };

  it('3秒待って投げ、プレーが終わってからまた3秒待つ', () => {
    const clock = new PitchClock();
    expect(run(clock, 0, 3000, free)).toEqual([3000]);
    expect(run(clock, 3100, 9000, { ...free, playing: true })).toEqual([]);
    expect(run(clock, 9100, 12100, free)).toEqual([12100]);
  });

  it('タイムや作戦を開いている間は何分たっても投げず、戻ってから3秒を数え直す', () => {
    for (const hold of ['time', 'tactics'] as const) {
      const clock = new PitchClock();
      expect(run(clock, 0, 2900, free)).toEqual([]);
      expect(run(clock, 3000, 300_000, { ...free, [hold]: true })).toEqual([]);
      expect(clock.progress(300_000, PITCH_INTERVAL_MS)).toBe(0);
      expect(run(clock, 300_100, 303_100, free)).toEqual([303_100]);
    }
  });

  it('2倍までは3秒、4倍からは短くなる', () => {
    expect(([1, 2, 4, 8, 10] as const).map(pitchIntervalMs)).toEqual([3000, 3000, 1500, 750, 600]);
  });
});
