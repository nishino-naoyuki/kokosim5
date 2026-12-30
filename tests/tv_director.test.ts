import { describe, expect, it } from 'vitest';
import { createOpponentRoster } from '../src/core/opponents';
import { Rng } from '../src/core/rng';
import { allSchools } from '../src/core/schools';
import { createLiveMatch, stepPitch } from '../src/match/engine';
import { isTense, tensionCuts, type TensionView } from '../src/match/tension';
import { PRACTICE_STADIUMS } from '../src/render/stadium';
import { computeBroadcastRigPositions, evaluateDynamicCamera, type BroadcastShotInput } from '../src/render/broadcastCamera';
import { FIRST_CALL_SEC, frameTvCut, pickLow, planTvCuts, tvCutAt, tvRigs, type TvLive, type TvPlay } from '../src/render/tvDirector';
import { PrayingFans } from '../src/render/tvTension';

const spec = PRACTICE_STADIUMS.practiceA;
const rigs = tvRigs(spec);
const zero = { x: 0, y: 0, z: 0 };
const base: TvPlay = {
  isFoul: false, isHR: false, batterSafe: true, caughtFly: false, infield: false, interceptSec: 3.8, throwSec: { from: 4.4, to: 7 }, homeThrow: null,
  scoreSecs: [], batterStopSec: 5, batterBase: 1, firstSec: null, throwsToFirst: false, settledSec: 5, resolveSec: 4, hrLandSec: 5, hrLandPos: zero, homeVisits: [], hasBench: false, cheer: null,
};
const live = (over: Partial<TvLive>): TvLive => ({
  t: 0, ball: zero, fielder: { x: 0, y: 0, z: -70 }, batter: zero, leadRunner: { x: -6, y: 0, z: -6 }, leg: null, loose: false, cheerSpot: { x: 4, y: 0, z: 4 }, pitcher: { x: 0, y: 0, z: -18 }, bench: null, low: rigs.low[0], ...over,
});
const dynamic: BroadcastShotInput = {
  simSec: 0, ballPos: zero, interceptPos: zero, ballInterceptSec: 4.5, firstImpactSec: 4, runnerPos: zero, primaryFielderPos: { x: 0, y: 0, z: -20 }, firstBasePos: zero, secondBasePos: zero, thirdBasePos: zero,
  isFoul: true, isHR: false, isExtraBase: false, isTriple: false, isOutOutcome: false, hasInfieldThrow: false, isDoublePlay: false, throwStartSec: 0, throwEndSec: 0, useCrucial1BCam: false, rigs: computeBroadcastRigPositions(spec, 19.4),
};
const kinds = (p: Partial<TvPlay>) => planTvCuts({ ...base, ...p }).map((c) => c.kind);

describe('TV中継のカット割り', () => {
  const home: Partial<TvPlay> = { homeThrow: { t0: 6.2, t1: 7 }, resolveSec: 7.3 };

  it('バックホームは、三塁を回る走者 → 外野手 → 返球を追って本塁、の順で見せる', () => {
    expect(kinds(home)).toEqual(['FOLLOW', 'LEAD_RUNNER', 'FOLLOW', 'BACKHOME']);
  });
  it('返球が手を離れてから判定が出るまで、主カメラのまま切り替えない', () => {
    for (const p of [home, { ...home, scoreSecs: [7.1], cheer: 'LEAD' as const }]) {
      const cuts = planTvCuts({ ...base, ...p });
      for (let t = 4.4; t < 7.3 + 1.4; t += 0.05) expect(cuts[tvCutAt(cuts, t)].kind).toBe('BACKHOME');
    }
  });
  it('球が届くころには、本塁が画面の中ほどに大きく写る', () => {
    const p = { ...base, ...home };
    const at = (t: number, ball: TvLive['ball']) => frameTvCut('BACKHOME', p, live({ t, ball }), rigs);
    const far = at(4.5, { x: 5, y: 2, z: -68 });
    const near = at(7, { x: 0, y: 1, z: 0 });
    expect(Math.hypot(near.lookAt.x, near.lookAt.z)).toBeLessThan(3);
    expect(far.lookAt.z).toBeLessThan(-40);
    const height = 2 * Math.tan((near.fov * Math.PI) / 360) * Math.hypot(near.camPos.x, near.camPos.y, near.camPos.z);
    expect(height).toBeLessThan(6.5);
  });
  it('ファウルは、野手がどこにいても、落ちたあとまで球だけを追う', () => {
    for (const land of [{ x: -44, y: 9, z: 12 }, { x: 48, y: 9, z: 10 }, { x: 30, y: 9, z: 40 }, { x: -9, y: 5, z: 24 }]) {
      const p = { ...base, isFoul: true, throwSec: null, interceptSec: 4.5, hrLandSec: 4, hrLandPos: land };
      for (const t of [0.5, 2, 3.9, 5]) {
        const w = Math.min(1, t / 4);
        const ball = { x: land.x * w, y: 1 + 60 * w * (1 - w) + land.y * w, z: land.z * w };
        const shot = frameTvCut('FOLLOW', p, live({ t, ball, fielder: { x: 0, y: 0, z: -20 } }), rigs);
        expect(shot.lookAt).toEqual(ball);
        expect(Math.hypot(shot.camPos.x - ball.x, shot.camPos.z - ball.z)).toBeGreaterThan(20);
        expect(evaluateDynamicCamera({ ...dynamic, simSec: t, ballPos: ball, interceptPos: land }).lookAt).toEqual(ball);
      }
    }
  });
  it('走者が還る内野安打は、一塁の判定が出るまで一塁を見せ、そのあとで本塁か打者へ移る', () => {
    for (const throwsToFirst of [true, false]) {
      for (const cheer of ['PLAIN', 'LEAD', 'WALKOFF'] as const) {
        const cuts = planTvCuts({ ...base, infield: true, interceptSec: 1.8, throwSec: throwsToFirst ? { from: 2.6, to: 4.5 } : null, scoreSecs: [3.7], firstSec: 4.4, throwsToFirst, cheer });
        for (let t = 3.5; t < 4.4 + FIRST_CALL_SEC; t += 0.05) expect(cuts[tvCutAt(cuts, t)].kind).toBe(throwsToFirst ? 'FOLLOW' : 'FIRST');
        expect(cuts[cuts.length - 1].kind).toBe(cheer === 'WALKOFF' ? 'CELEBRATE' : 'BATTER');
      }
    }
    const shot = frameTvCut('FIRST', base, live({ batter: { x: 18, y: 0, z: -18 } }), rigs);
    expect(Math.hypot(shot.lookAt.x - 19.4, shot.lookAt.z + 19.4)).toBeLessThan(2);
  });
  it('カットは時刻の順に並び、どれも一瞬では終わらない', () => {
    for (const p of [home, { scoreSecs: [4.6, 7.5], cheer: 'LEAD' as const }, { batterStopSec: 8, settledSec: 8, batterBase: 2 }, { isHR: true }]) {
      const cuts = planTvCuts({ ...base, ...p });
      for (let i = 1; i < cuts.length; i++) expect(cuts[i].from - cuts[i - 1].from).toBeGreaterThanOrEqual(0.4);
    }
  });
  it('本塁打は、スタンド・ベンチ・打者・投手・引き・本塁の順に見せ、走者の生還も1人ずつ写す', () => {
    const hr = { isHR: true, hasBench: true, hrLandSec: 5 };
    const solo = kinds({ ...hr, homeVisits: [{ from: 19, greetFrom: 22, to: 23.5 }] });
    expect(solo).toEqual(['FOLLOW', 'BENCH', 'BATTER_RUN', 'PITCHER', 'TROT', 'BATTER_RUN', 'CELEBRATE', 'GREET']);
    const visits = [7.6, 12.5, 17].map((at) => ({ from: at - 1.3, greetFrom: null, to: at + 1.9 }));
    const cuts = planTvCuts({ ...base, ...hr, homeVisits: [...visits, { from: 19, greetFrom: 22, to: 27 }] });
    for (const v of visits) expect(cuts[tvCutAt(cuts, v.to - 0.6)].kind).toBe('CELEBRATE');
    expect(cuts.map((c) => c.kind)).toContain('BATTER_RUN');
    for (let i = 1; i < cuts.length; i++) expect(cuts[i].from - cuts[i - 1].from).toBeGreaterThanOrEqual(0.9);
  });
  it('ゴロのアウトは、一つのカメラで最後まで追う', () => {
    expect(kinds({ infield: true, batterSafe: false, interceptSec: 1.8 })).toEqual(['FOLLOW']);
  });
  it('球がこぼれている間は、走者の寄りに切り替えない', () => {
    const cuts = planTvCuts({ ...base, infield: true, interceptSec: 1.8, settledSec: 10 });
    expect(cuts[1]).toEqual({ kind: 'BATTER', from: 10.5 });
  });
  it('手前に人が立つカメラは避ける', () => {
    const to = { x: 0, y: 0, z: -38.8 };
    expect(pickLow(rigs, [to], []).id).toBe('TV_LOW');
    const { pos } = rigs.low[0];
    expect(pickLow(rigs, [to], [{ x: (pos.x + to.x) / 2, y: 0, z: (pos.z + to.z) / 2 }]).id).not.toBe('TV_LOW');
  });
});

describe('緊迫の場面', () => {
  const man = {} as NonNullable<TensionView['bases']['b1']>;
  const view = (o: Partial<TensionView>): TensionView => ({ inning: 9, isBottom: true, outs: 2, balls: 0, strikes: 0, scoreA: 3, scoreB: 2, bases: { b1: null, b2: man, b3: null }, ...o });

  it('終盤の、1本で動く場面だけを選ぶ', () => {
    expect(isTense(view({}))).toBe(true);
    expect(isTense(view({ inning: 3 }))).toBe(false);
    expect(isTense(view({ scoreA: 9 }))).toBe(false);
    expect(isTense(view({ inning: 2, balls: 3, strikes: 2, bases: { b1: man, b2: man, b3: man } }))).toBe(true);
  });
  it('同じ打席で、同じ段階は1度しか見せない', () => {
    const shown = new Set<string>();
    const first = tensionCuts(view({}), shown)!;
    expect(first.cuts).toContain('PRAY_ATTACK');
    // 全国大会でなければ、祈る生徒だけを抜く
    expect(tensionCuts(view({ strikes: 2 }), new Set(), false)!.cuts).toEqual(['PITCHER', 'BATTER']);
    shown.add(first.stage);
    expect(tensionCuts(view({ balls: 1 }), shown)).toBeNull();
    expect(tensionCuts(view({ strikes: 2 }), shown)!.cuts).toEqual(['PITCHER', 'BATTER', 'PRAY_ATTACK']);
  });
  it('多すぎない：1試合の平均が2〜30カットに収まる', () => {
    const pool = allSchools().slice().sort((a, b) => b.total - a.total).slice(0, 49);
    const uniform = { capColor: '#000', shirtColor: '#fff', pantsColor: '#fff', underShirtColor: '#000' };
    let cuts = 0;
    const games = 90; // 1試合ごとの差が大きい（標準偏差は約24カット）ので、多めに平均する
    for (let g = 0; g < games; g++) {
      const rng = new Rng(`tense-${g}`);
      const team = (id: string) => {
        const s = rng.pick(pool);
        return { id, name: s.name, prefecture: '', isPlayerTeam: false, uniform, roster: createOpponentRoster(`w${g}`, s, 2026, 'SUMMER', id) };
      };
      const m = createLiveMatch({ matchId: 'm', tournamentTitle: '', roundName: '', stadium: spec, teamA: team('A'), teamB: team('B') });
      let key = '';
      let shown = new Set<string>();
      while (!m.isGameOver) {
        const now = `${m.inning}${m.isBottom}${(m.isBottom ? m.teamB : m.teamA).currentBatterIndex}`;
        if (now !== key) [key, shown] = [now, new Set()];
        const next = tensionCuts(m, shown);
        if (next) {
          shown.add(next.stage);
          cuts += next.cuts.length;
        }
        stepPitch(m, rng);
      }
    }
    console.log(`緊迫のカット 1試合平均 ${(cuts / games).toFixed(1)}`);
    expect(cuts / games).toBeGreaterThan(2);
    expect(cuts / games).toBeLessThan(30);
  });
  it('祈る生徒は、スタンドのある球場だけに置く', () => {
    expect(PrayingFans.spotOf({ ...spec, isSchoolGround: true }, 1)).toBeNull();
    expect(PrayingFans.spotOf({ ...spec, isSchoolGround: false }, -1)!.x).toBeLessThan(0);
  });
});
