import { describe, expect, it } from 'vitest';
import { createOpponentRoster } from '../src/core/opponents';
import { Rng } from '../src/core/rng';
import { schoolsOf } from '../src/core/schools';
import { buildLineup } from '../src/game/lineup';
import { BATTER_READ, looksStrike, pitchGap, USUAL_GAP } from '../src/match/batting';
import { messengerReason, sendCpuMessengers } from '../src/match/cpuMessenger';
import { createLiveMatch, stepPitch } from '../src/match/engine';
import { strikeoutScene } from '../src/match/strikeoutScene';
import type { LiveMatchState, PitchOutcome } from '../src/match/types';
import { PRACTICE_STADIUMS } from '../src/render/stadium';

const uniform = { capColor: '#000', shirtColor: '#fff', pantsColor: '#fff', underShirtColor: '#000' };
const schools = schoolsOf('福岡県');
function newMatch(i: number, mine: 'A' | 'B' | null = null, world = 'msg'): LiveMatchState {
  const team = (k: number, isPlayerTeam: boolean) => {
    const s = schools[k % schools.length];
    const roster = createOpponentRoster(world, s, 2026, 'SUMMER' as never);
    return { id: s.id, name: s.name, prefecture: s.prefecture, isPlayerTeam, uniform, roster, starters: buildLineup(roster) };
  };
  return createLiveMatch({ matchId: `m${i}`, tournamentTitle: 't', roundName: 'r', stadium: PRACTICE_STADIUMS.practiceA, teamA: team(i * 2, mine === 'A'), teamB: team(i * 2 + 1, mine === 'B') });
}
const man = {} as never;
const scene = (inning: number, attack: number, defense: number, on: string, isBottom = false) => ({
  inning, isBottom, scoreA: isBottom ? defense : attack, scoreB: isBottom ? attack : defense,
  bases: { b1: on.includes('1') ? man : null, b2: on.includes('2') ? man : null, b3: on.includes('3') ? man : null },
});

describe('相手校の伝令', () => {
  it('送りたくなる場面は、終盤の同点・逆転、中盤からの勝ち越し、0対0の中盤のチャンス', () => {
    for (const bottom of [false, true]) {
      expect(messengerReason(scene(8, 2, 3, '2', bottom))).toBe('COMEBACK');
      expect(messengerReason(scene(7, 1, 3, '23', bottom))).toBe('COMEBACK');
      expect(messengerReason(scene(5, 2, 2, '3', bottom))).toBe('GO_AHEAD');
      expect(messengerReason(scene(9, 0, 0, '2', bottom))).toBe('GO_AHEAD');
      expect(messengerReason(scene(5, 0, 0, '12', bottom))).toBe('DEADLOCK');
      // 一塁だけ、序盤、届かない点差、勝っている、中盤で負けている
      for (const s of [scene(8, 2, 2, '1', bottom), scene(2, 0, 0, '3', bottom), scene(8, 0, 3, '2', bottom), scene(8, 4, 2, '23', bottom), scene(5, 1, 2, '2', bottom)]) expect(messengerReason(s)).toBeNull();
    }
  });

  it('攻守とも使い、回数の範囲に収まり、自校の分は減らない', () => {
    const seen = { attack: 0, defense: 0 };
    for (let g = 0; g < 40; g++) {
      const m = newMatch(g, g % 2 ? 'A' : 'B');
      const rng = new Rng(`msg-${g}`);
      for (let i = 0; i < 1500 && !m.isGameOver; i++) {
        const sent = sendCpuMessengers(m);
        for (const s of sent) {
          expect(s.team.isPlayerTeam).toBe(false);
          expect(messengerReason(m)).toBe(s.reason);
          seen[s.attacking ? 'attack' : 'defense']++;
        }
        if (sent.length) expect(sendCpuMessengers(m)).toEqual([]);
        stepPitch(m, rng);
      }
      const [mine, foe] = g % 2 ? [m.teamA, m.teamB] : [m.teamB, m.teamA];
      // タイブレークに入ると、残りに関係なく1つの回に1回ずつになる
      for (const left of [mine.offenseMessagesLeft, mine.messagesLeft]) expect(m.inning >= 10 ? [3, 1] : [3]).toContain(left);
      expect(Math.min(foe.offenseMessagesLeft, foe.messagesLeft)).toBeGreaterThanOrEqual(0);
    }
    expect(seen.attack).toBeGreaterThan(10);
    expect(seen.defense).toBeGreaterThan(10);
  });
});

describe('変化球の見きわめと緩急', () => {
  it('ストライクから外れる変化球だけが、ストライクに見える', () => {
    const at = (pitchType: string, plateX: number, plateZ: number) => looksStrike({ pitchType, plateX, plateZ, breaking: 60, throws: 'R' });
    expect(at('フォーク', 0, 0.38)).toBeGreaterThan(0.9);
    expect(at('フォーク', 0, 0.38)).toBeGreaterThan(at('フォーク', 0.7, 0.38));
    expect(at('ストレート', 0, 0.38)).toBe(0);
  });

  it('追い込まれると、低めのボールになる変化球に4割前後 手が出る。その前は半分ほど', () => {
    const n = { two: [0, 0], early: [0, 0] };
    // 450試合・1万3千球の実測は38%。同じ顔ぶれが続くと35〜39%に揺れるので、10試合ごとに選手を替えて180試合を数える
    for (let g = 0; g < 180; g++) {
      const m = newMatch(g, null, `msg${Math.floor(g / 10)}`);
      const rng = new Rng(`chase-${g}`);
      for (let i = 0; i < 1500 && !m.isGameOver; i++) {
        const c = n[m.strikes === 2 ? 'two' : 'early'];
        const o = stepPitch(m, rng);
        const t = o.tracking;
        if (t.plateZ === undefined || t.inStrikeZone || t.pitchType === 'ストレート' || o.ballResult === 'DEADBALL' || t.isBunt) continue;
        c[0]++;
        if (['SWINGING_STRIKE', 'FOUL', 'IN_PLAY'].includes(o.ballResult)) c[1]++;
      }
    }
    const [two, early] = [n.two[1] / n.two[0], n.early[1] / n.early[0]];
    expect(two).toBeGreaterThan(0.36);
    expect(two).toBeLessThan(0.48);
    expect(early).toBeLessThan(two * 0.7);
  }, 60_000);

  it('球速の差とコースの差が大きいほど差が大きく、同じ球が続くと小さい。初球は影響なし', () => {
    const fast = { speedKmh: 142, plateX: -0.2, plateZ: 1 };
    const same = pitchGap(fast, fast);
    const slow = pitchGap(fast, { ...fast, speedKmh: 115 });
    const far = pitchGap(fast, { ...fast, plateX: 0.2, plateZ: 0.5 });
    expect(pitchGap(null, fast)).toBe(USUAL_GAP);
    expect(same).toBeLessThan(USUAL_GAP);
    for (const g of [slow, far]) expect(g).toBeGreaterThan(USUAL_GAP);
    expect(pitchGap(fast, { speedKmh: 115, plateX: 0.2, plateZ: 0.5 })).toBeGreaterThan(Math.max(slow, far));
    expect(BATTER_READ.gapMiss).toBeGreaterThan(0);
  });
});

describe('三振のあとのしぐさ', () => {
  const out = (o: Partial<PitchOutcome>, z = 0.8): PitchOutcome => ({ pitchType: 'ストレート', speedKmh: 140, ballResult: 'SWINGING_STRIKE', runsScored: 0, outsAdded: 1, description: '空振り三振！', tracking: { plateZ: z } as never, ...o });
  const calm = scene(3, 0, 0, '');
  it('打者がアウトになる三振だけで、ピンチをしのぐと大きなガッツポーズ', () => {
    expect(strikeoutScene(calm, out({ outsAdded: 0 }), false, () => 0)).toBeNull(); // 振り逃げ
    expect(strikeoutScene(calm, out({ outsAdded: 2 }), true, () => 0)).toBeNull(); // 三振ゲッツー
    expect(strikeoutScene(calm, out({ ballResult: 'IN_PLAY', description: '内野ゴロ' }), false, () => 0)).toBeNull();
    expect(strikeoutScene(scene(3, 0, 0, '2'), out({}), true, () => 0.9)?.pitcher).toBe('BIG');
    expect(strikeoutScene(scene(3, 0, 0, '2'), out({}), false, () => 0.9)?.pitcher).toBe('SMALL');
    expect(strikeoutScene(calm, out({}), true, () => 0.9)?.pitcher).toBe('SMALL');
    expect(strikeoutScene(calm, out({}), false, () => 0.9)?.pitcher).toBeNull();
  });
  it('腰砕けは、低めの変化球を空振りしたときだけ', () => {
    const kinds = (o: PitchOutcome) => new Set([0, 0.2, 0.4, 0.6, 0.8, 0.99].map((r) => strikeoutScene(calm, o, false, () => r)!.batter));
    expect(kinds(out({ pitchType: 'フォーク' }, 0.3))).toContain('BUCKLE');
    expect(kinds(out({}, 0.3))).not.toContain('BUCKLE');
    expect(kinds(out({ pitchType: 'フォーク', ballResult: 'CALLED_STRIKE' }, 0.45))).not.toContain('BUCKLE');
    // 場面に合うしぐさが、いろいろ出る（種類と出やすさは tests/strikeout_scene.test.ts）
    expect(kinds(out({})).size).toBeGreaterThanOrEqual(5);
    expect(kinds(out({}))).not.toContain('BUCKLE');
  });
});
